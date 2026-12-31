import { useEffect, useState } from 'react';
import { Scene } from '../../three/Scene';
import { EgmPanel } from '../../ui/EgmPanel';
import { SYSTEMS } from '../../systems';
import { useSim } from '../../state/store';
import { acquireNow, getPoints, useEngine } from '../../state/engine';
import { SCENARIOS } from '../../core/arrhythmia';
import { finiteRange } from '../../core/mapping/colorScale';
import { TUTORIALS, type TutorialTarget } from '../../core/learning/tutorials';
import { MapControls } from '../../ui/MapControls';
import { StimulationPanel } from '../../ui/StimulationPanel';
import { CurePanel } from '../../ui/CurePanel';
import { CatheterTray } from '../../ui/CatheterTray';
import { AblationConsole } from '../../ui/AblationConsole';
import { GeometryControls } from '../../ui/GeometryControls';
import { GoalList } from '../../ui/GoalList';
import { TutorialPanel } from '../../ui/TutorialPanel';
import { DisclaimerBar } from '../../ui/AboutPanel';
import { ResearchPanel } from '../../ui/ResearchPanel';
import { CaseSelect, DisplaySettings, EcgLeadSelect, RhythmStatus, RunToggle, SystemSelect } from '../../ui/sections';
import { useLive } from '../shared/useLive';
import { PointsTable } from '../shared/PointsTable';
import { SecondView } from '../shared/SecondView';
import { AblationGraph } from '../shared/AblationGraph';
import './opal.css';

/** 上の作業タブ（docs/SYSTEM_LAYOUTS.md §3：Study／Map／Ablation の切替。Ablation は琥珀） */
type Tab = 'study' | 'map' | 'ablation' | 'review';
const TABS: { id: Tab; label: string }[] = [
  { id: 'study', label: 'Study' }, { id: 'map', label: 'Map' }, { id: 'ablation', label: 'Ablation' }, { id: 'review', label: 'Review' },
];
const TAB_OF_TARGET: Record<TutorialTarget, Tab> = {
  scenario: 'study', geometry: 'map', catheters: 'map', map: 'map',
  ablation: 'ablation', stimulation: 'review', cure: 'review', goals: 'review',
};
const MAP_BG = '#0a0b0d';
const fmt = (x: number | null | undefined, d = 0) => (x == null || !Number.isFinite(x) ? '—' : x.toFixed(d));

/**
 * OPAL HDx 風の画面（docs/SYSTEM_LAYOUTS.md §3 と、先生提供の実機写真に合わせた）。
 * 上：暗い帯。左端に CL（大きな数字）と拍数、Study／Map／Ablation／Review の切替、マップ名、右端に時刻。
 * 左 1/4：拍受け入れ（Beat Acceptance）パネル：横の LAT カラーバー、黒地の波形（基準・CS・多極の各チャンネル）、
 *   受け入れ基準（基準チャンネル・WOI・周期長）、自動取得の切替、最下段に Reject（灰）／Accept（緑＝1 拍を取得）。
 * 中央：黒地のマップ 2 面（1 面にもできる）。各面に見出し（1 LA・● Ready）、右上に小さな縦カラーバー、
 *   LAT の円形ダイヤル（リングは色相、中央に周期長と上下限）、左下に胴体、右下に Time／Beats／EGMs。
 * 右：設定パネル（上のタブで中身が変わる。× で閉じる）。下：波形（Resp の欄・ECG・各チャンネル）。
 * 部品は共通のもので、ここは配置と枠の見た目だけ。
 */
export function OpalLayout() {
  const theme = SYSTEMS[useSim((s) => s.system)];
  const arrhythmia = useSim((s) => s.arrhythmia);
  const cl = useSim((s) => s.cycleLengthMs);
  const view = useSim((s) => s.mapType);
  const settings = useSim((s) => s.mapSettings);
  const autoAcquire = useSim((s) => s.autoAcquire);
  const setAutoAcquire = useSim((s) => s.setAutoAcquire);
  const tutorialStep = useSim((s) => s.tutorialStep);
  const tutorialId = useSim((s) => s.tutorialId);
  const setMapType = useSim((s) => s.setMapType);
  const bump = useSim((s) => s.bumpMap);
  useSim((s) => s.mapVersion);
  const engine = useEngine();
  const points = getPoints(engine).points;
  const { metrics: m, active, lesions, lastPoint, procedureMin } = useLive();
  const [tab, setTab] = useState<Tab>('study');
  const [open, setOpen] = useState(true);
  const [twoViews, setTwoViews] = useState(true);
  const [accepted, setAccepted] = useState<string | null>(null);

  useEffect(() => { if (useSim.getState().mapType === 'live') setMapType('lat'); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (tutorialStep === null) return;
    const t = TUTORIALS.find((x) => x.id === tutorialId) ?? TUTORIALS[0];
    const st = t.steps[tutorialStep];
    if (st) { setTab(TAB_OF_TARGET[st.target]); setOpen(true); }
  }, [tutorialStep, tutorialId]);

  const c = theme.colors;
  const style = { '--panel': c.panel, '--text': c.text, '--accent': c.accent, '--tab-active': c.tabActive, '--map-bg': MAP_BG } as React.CSSProperties;
  const isV = view === 'voltage';
  const ramp = isV ? c.voltageRamp : c.activationRamp;
  const latRange = finiteRange(points.map((p) => p.latMs ?? Number.NaN));
  const lo = isV ? `${settings.voltageScarMv} mV` : latRange ? `${Math.round(latRange.min)} ms` : '— ms';
  const hi = isV ? `${settings.voltageNormalMv} mV` : latRange ? `${Math.round(latRange.max)} ms` : '— ms';
  const chamber = SCENARIOS[arrhythmia].chambers[0].toUpperCase();
  const rf = m && m.energy === 'rf' ? m : null;
  const tabLabel = TABS.find((t) => t.id === tab)?.label;

  const accept = () => {
    const n = acquireNow(engine, theme);
    bump();
    setAccepted(n > 0 ? `${n} 点を取得` : '取得できる拍がありません（マップ用のカテーテルを接触させてください）');
    window.setTimeout(() => setAccepted(null), 2500);
  };

  const dial = (
    <div className="opal-dial" aria-label="LAT ダイヤル" style={{ background: `conic-gradient(${[...ramp, ramp[0]].join(', ')})` }}>
      <div>
        <small>{hi}</small>
        <b>{fmt(cl)} ms</b>
        <small>{lo}</small>
      </div>
    </div>
  );
  const corner = (label: string) => (
    <>
      <div className="opal-maphead"><span>1 {chamber}</span><span className={autoAcquire ? 'opal-pill on' : 'opal-pill'}>● {autoAcquire ? '取得中' : 'Ready'}</span><span>{label}</span></div>
      <div className="opal-vbar"><span>{hi}</span><div style={{ background: `linear-gradient(to bottom, ${[...ramp].reverse().join(', ')})` }} /><span>{lo}</span></div>
      <svg className="opal-torso" viewBox="0 0 40 60" width="26" height="39" aria-label="患者の向き"><circle cx="20" cy="8" r="6.5" fill="#6f7fd8" /><path d="M7 21 Q20 15 33 21 L35 44 Q20 50 5 44 Z" fill="#6f7fd8" /></svg>
      <div className="opal-mapfoot">
        <span>Time <b>{procedureMin.toFixed(1)}</b> 分</span>
        <span>Beats <b>{points.length}</b></span>
        <span>EGMs <b>{points.length * 2}</b></span>
        <span>{theme.terms.lesionTag} <b>{lesions}</b></span>
      </div>
    </>
  );

  return (
    <div className="opal" style={style} data-layout="opal">
      <header className="opal-top">
        <div className="opal-cl"><small>Study</small><b>{fmt(cl)}</b><span>ms</span><em>{points.length}</em></div>
        <nav className="opal-tabs" role="tablist" aria-label="作業タブ">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={open && tab === t.id} className={(open && tab === t.id ? 'active ' : '') + t.id}
              onClick={() => { if (open && tab === t.id) setOpen(false); else { setTab(t.id); setOpen(true); } }}>{t.label}</button>
          ))}
        </nav>
        <span className="opal-mapname">{SCENARIOS[arrhythmia].label} · Map 1</span>
        <span className="opal-gen">
          <span>{active && rf ? '通電中' : '発生装置：待機'}</span>
          <b>{fmt(rf?.powerW)}<small>W</small></b><b>{fmt(rf?.localImpedanceOhm)}<small>Ω</small></b><b>{fmt(rf?.liDropOhm)}<small>ΔΩ</small></b><b>{fmt(rf?.elapsedS)}<small>s</small></b>
        </span>
        <button className="opal-viewtoggle" onClick={() => setTwoViews((v) => !v)}>{twoViews ? '1 面' : '2 面'}</button>
        <span className="opal-brand">EP Mapping Simulator ｜ {theme.name}</span>
      </header>

      <aside className="opal-beat" aria-label="拍受け入れ">
        <div className="opal-hbar"><span>{lo}</span><div style={{ background: `linear-gradient(to right, ${ramp.join(', ')})` }} /><span>{hi}</span></div>
        <div className="opal-beat-egm"><EgmPanel compact sweep={100} background={MAP_BG} groups={['ecg', 'cs', 'map', 'abl']} /></div>
        <div className="opal-criteria">
          <h3>Beat Acceptance</h3>
          <div><span>基準</span><b>{settings.referenceChannel}</b></div>
          <div><span>WOI</span><b>−{Math.abs(settings.woiBeforeMs)} / +{settings.woiAfterMs} ms</b></div>
          <div><span>CL</span><b>{fmt(cl)} ms</b></div>
          <div><span>直近</span><b>{lastPoint ? `LAT ${fmt(lastPoint.latMs)} ms · ${lastPoint.voltageMv.toFixed(2)} mV` : '—'}</b></div>
          <label className="opal-auto"><input type="checkbox" checked={autoAcquire} onChange={(e) => setAutoAcquire(e.target.checked)} /> 自動取得（多極カテーテル）</label>
        </div>
        {accepted && <div className="opal-accepted">{accepted}</div>}
        <div className="opal-acceptrow">
          <button type="button" className="reject" disabled title="この拍を捨てる（自動取得の拍は捨てられません）">Reject</button>
          <button type="button" className="accept" onClick={accept}>Accept</button>
        </div>
      </aside>

      <main className="opal-center">
        <div className={twoViews ? 'opal-views two' : 'opal-views'}>
          <div className="opal-view view" data-spot="view.3d"><Scene background={MAP_BG} />{corner('View 1')}{dial}</div>
          {twoViews && <div className="opal-view view"><SecondView background={MAP_BG} initial="PA">{corner('View 2')}</SecondView></div>}
        </div>
        {(active || rf) && (
          <div className="opal-ablrow">
            <div className="opal-abltimers">
              <div><span>通電</span><b>{fmt(rf?.elapsedS)}</b><small>s</small></div>
              <div><span>{theme.terms.localImpedance?.split(' ')[0] ?? 'Imp'}</span><b>{fmt(rf?.localImpedanceOhm)}</b><small>Ω</small></div>
              <div><span>低下</span><b>{fmt(rf?.liDropOhm)}</b><small>Ω</small></div>
              <div><span>貫壁性</span><b>{fmt(rf?.transmuralityPct)}</b><small>%</small></div>
            </div>
            <AblationGraph metrics={m} active={active} height={56} showForce={theme.features.contactForce} />
          </div>
        )}
      </main>

      {open && (
        <aside className="opal-side" role="dialog" aria-label={tabLabel} data-tab={tab}>
          <div className="opal-sidehead"><span>{tabLabel}</span><button type="button" aria-label="閉じる" onClick={() => setOpen(false)}>×</button></div>
          <div className="opal-sidebody carto-work">
            <TutorialPanel />
            {tab === 'study' && (<>
              <DisclaimerBar /><SystemSelect /><CaseSelect /><EcgLeadSelect />
              <h2>3D 表示</h2><DisplaySettings /><RunToggle />
              <h2>研究用（JSON）</h2><ResearchPanel />
            </>)}
            {tab === 'map' && (<>
              <div data-tutorial="geometry"><h2>{theme.terms.geometryAcquire}</h2><GeometryControls /></div>
              <section data-tutorial="catheters"><h2>カテーテル</h2><CatheterTray /></section>
              <section data-tutorial="map"><h2>マップ（map）</h2><MapControls /></section>
              <h2>ビートの一覧</h2><PointsTable />
            </>)}
            {tab === 'ablation' && <><section data-tutorial="ablation"><h2>通電（ablation）</h2><AblationConsole /></section><section><h2>カテーテル</h2><CatheterTray /></section></>}
            {tab === 'review' && (<>
              <section data-tutorial="stimulation"><h2>刺激（pacing）</h2><StimulationPanel /></section>
              <section data-tutorial="cure"><h2>根治判定</h2><CurePanel /></section>
              <section data-tutorial="goals"><h2>この症例のゴール</h2><GoalList /></section>
            </>)}
            <h2>調律</h2><RhythmStatus />
          </div>
        </aside>
      )}

      <section className="opal-traces">
        <div className="opal-resp"><span>Resp</span><div className="opal-resp-wave" /></div>
        <EgmPanel background={MAP_BG} />
      </section>
    </div>
  );
}
