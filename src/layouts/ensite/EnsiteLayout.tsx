import { useEffect, useState } from 'react';
import { Scene } from '../../three/Scene';
import { EgmPanel } from '../../ui/EgmPanel';
import { SYSTEMS } from '../../systems';
import { useSim } from '../../state/store';
import { getPoints, useEngine } from '../../state/engine';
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
import './ensite.css';

/**
 * 右端の縦タブ（EnSite X の実機は Model／Map／Points／Lesions／Review が右端に縦に並ぶ）。
 * Setup はこのシミュレータの準備の欄（症例・システム・ECG）で、実機のメニューにあたる。
 */
type Tab = 'setup' | 'model' | 'map' | 'points' | 'lesions' | 'review';
const TABS: { id: Tab; label: string }[] = [
  { id: 'setup', label: 'Setup' }, { id: 'model', label: 'Model' }, { id: 'map', label: 'Map' },
  { id: 'points', label: 'Points' }, { id: 'lesions', label: 'Lesions' }, { id: 'review', label: 'Review' },
];
const TAB_OF_TARGET: Record<TutorialTarget, Tab> = {
  scenario: 'setup', geometry: 'model', catheters: 'map', map: 'map',
  ablation: 'lesions', stimulation: 'review', cure: 'review', goals: 'review',
};
const MAP_BG = '#000000';
const fmt = (x: number | null | undefined, d = 0) => (x == null || !Number.isFinite(x) ? 'N/A' : x.toFixed(d));

/** 縦長カラーバーの目盛り（100 ms 刻み、範囲は取得点の LAT から。点がないときは −200〜200 ms） */
function ticks(min: number, max: number, stepMs: number): number[] {
  const out: number[] = [];
  for (let v = Math.ceil(min / stepMs) * stepMs; v <= max; v += stepMs) out.push(v);
  return out;
}

/**
 * EnSite X 風の画面（docs/SYSTEM_LAYOUTS.md §2、先生提供の実機写真に合わせた追補）。
 * 上：黒いメニューバー（左に名前、右にツールの記号）と、その下の **ブロンズ色の帯**（症例名・マップ名）。
 * 左端：縦長の LAT／Bi カラーバー（上が遅い＝紫、下が早い＝白、ms の目盛りと ▶ ◀ の印）。
 * 中央：黒地に 2 視点（View 1 は操作でき、View 2 は LAO 固定）。各視点の右上に胴体、四隅に緑の鉤括弧。
 *   通電中は上中央に赤枠の数値帯（Power／Imp／Time／Force／Index）と、右下に Score／CL／Force／LAT の箱。
 * 右端：縦書きのタブ（Setup／Model／Map／Points／Lesions／Review）。押すと設定パネルが開き、もう一度押すと閉じる。
 * 下：Traces（波形）。最下段：ブロンズ色の帯に「REF CS 9-10  CL 222 ms」（CL は琥珀の大きな数字）。
 * 部品は共通のもので、ここは配置と枠の見た目だけ。2 枚目の 3D はエンジンを進めない（Scene の secondary）。
 */
export function EnsiteLayout() {
  const theme = SYSTEMS[useSim((s) => s.system)];
  const arrhythmia = useSim((s) => s.arrhythmia);
  const cl = useSim((s) => s.cycleLengthMs);
  const view = useSim((s) => s.mapType);
  const settings = useSim((s) => s.mapSettings);
  const tutorialStep = useSim((s) => s.tutorialStep);
  const tutorialId = useSim((s) => s.tutorialId);
  const setMapType = useSim((s) => s.setMapType);
  useSim((s) => s.mapVersion);
  const engine = useEngine();
  const points = getPoints(engine).points;
  const { metrics: m, active, lesions, lastPoint } = useLive();
  const [tab, setTab] = useState<Tab>('setup');
  const [open, setOpen] = useState(true);
  const [twoViews, setTwoViews] = useState(true);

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
  // 縦のカラーバー：上が「遅い／高い」、下が「早い／低い」。activationRamp は早い → 遅い の順なので上下を返す
  const ramp = [...(isV ? c.voltageRamp : c.activationRamp)].reverse();
  const latRange = finiteRange(points.map((p) => p.latMs ?? Number.NaN));
  const lo = isV ? 0 : latRange ? Math.floor(latRange.min / 50) * 50 - 50 : -200;
  const hi = isV ? 1.5 : latRange ? Math.ceil(latRange.max / 50) * 50 + 50 : 200;
  const barTicks = isV ? [1.5, 1.0, 0.5, 0.0] : ticks(lo, hi, 100).reverse();
  const pct = (v: number) => `${((hi - v) / (hi - lo)) * 100}%`;
  const rf = m && m.energy === 'rf' ? m : null;
  const force = rf?.contactForceG;
  const tabLabel = TABS.find((t) => t.id === tab)?.label;

  return (
    <div className="ensite" style={style} data-layout="ensite">
      <header className="ensite-top">
        <span className="ensite-brand">EP Mapping Simulator <small>｜ {theme.name}</small></span>
        <span className="ensite-icons" aria-hidden="true">⌕ ▣ ▤ ▥ ◫ ⟲ ✦ ◉ ⊕</span>
      </header>
      <div className="ensite-band">
        <span>{SCENARIOS[arrhythmia].label}</span>
        <span>Map 1 · {theme.terms.mapPoint} {points.length} · {theme.terms.lesionTag} {lesions}</span>
        <span className="ensite-gen" aria-label="発生装置">
          <span className="ensite-gen-label">{active && rf ? '通電中' : '発生装置：待機'}</span>
          <b className="w">{fmt(rf?.powerW)}<small>W</small></b>
          <b className="ohm">{fmt(rf?.localImpedanceOhm)}<small>Ω</small></b>
          <b className="g">{fmt(rf?.contactForceG)}<small>g</small></b>
          <b className="s">{fmt(rf?.elapsedS)}<small>s</small></b>
        </span>
        <button className="ensite-viewtoggle" onClick={() => setTwoViews((v) => !v)}>{twoViews ? '1 面にする' : '2 面にする'}</button>
      </div>

      <aside className="ensite-rail" aria-label="カラーバー">
        <div className="ensite-vbar">
          <div className="ensite-vbar-ramp" style={{ background: `linear-gradient(to bottom, ${ramp.join(', ')})` }} />
          {barTicks.map((v) => (
            <span key={v} className="ensite-tick" style={{ top: pct(v) }}>{isV ? `${v.toFixed(3)} mV` : `${v} ms`}</span>
          ))}
          {!isV && latRange && <>
            <span className="ensite-mark hi" style={{ top: pct(latRange.max) }}>▶</span>
            <span className="ensite-mark lo" style={{ top: pct(latRange.min) }}>▶</span>
          </>}
        </div>
      </aside>

      <main className="ensite-center">
        <div className={twoViews ? 'ensite-views two' : 'ensite-views'}>
          <div className="ensite-view view" data-spot="view.3d">
            <Scene background={MAP_BG} />
            <Torso /><Corners />
            <span className="ensite-viewlabel">View 1</span>
          </div>
          {twoViews && (
            <div className="ensite-view view">
              <SecondView background={MAP_BG} initial="LAO"><Torso /><Corners /><span className="ensite-viewlabel">View 2</span></SecondView>
            </div>
          )}
        </div>
        <div className="ensite-ablrow">
          <div className="ensite-abltimers">
            <div><span>通電</span><b>{fmt(rf?.elapsedS)}</b><small>s</small></div>
            <div><span>Index</span><b>{fmt(rf?.lesionIndexPct)}</b><small>%</small></div>
            <div><span>貫壁性</span><b>{fmt(rf?.transmuralityPct)}</b><small>%</small></div>
            <div><span>{theme.terms.lesionTag}</span><b>{lesions}</b></div>
          </div>
          <AblationGraph metrics={m} active={active} height={64} showForce={theme.features.contactForce} />
        </div>
        {active && rf && (
          <div className="ensite-rfstrip" aria-live="polite">
            <div><b className="g">{fmt(rf.powerW)}</b><span>Power (W)</span></div>
            <div><b className="o">{fmt(rf.localImpedanceOhm)}</b><span>Imp (Ω)</span></div>
            <div><b>{fmt(rf.elapsedS)}</b><span>Time (s)</span></div>
            <div><b>{fmt(rf.contactForceG)}</b><span>Force (g)</span></div>
            <div><b>{fmt(rf.transmuralityPct)}</b><span>貫壁性 (%)</span></div>
          </div>
        )}
        <div className="ensite-scorebox">
          <div><span>CL</span><b>{fmt(cl)}</b><small>ms</small></div>
          <div><span>Force</span><b>{fmt(force)}</b><small>g</small></div>
          <div><span>LAT</span><b>{fmt(lastPoint?.latMs)}</b><small>ms</small></div>
          <div><span>Bi</span><b>{lastPoint ? lastPoint.voltageMv.toFixed(2) : 'N/A'}</b><small>mV</small></div>
        </div>
      </main>

      {open && (
        <aside className="ensite-side" role="dialog" aria-label={tabLabel} data-tab={tab}>
          <div className="ensite-sidehead"><span>{tabLabel}</span><button type="button" aria-label="閉じる" onClick={() => setOpen(false)}>×</button></div>
          <div className="ensite-sidebody carto-work">
            <TutorialPanel />
            {tab === 'setup' && (<>
              <DisclaimerBar /><SystemSelect /><CaseSelect /><EcgLeadSelect /><RunToggle />
              <h2>研究用（JSON）</h2><ResearchPanel />
            </>)}
            {tab === 'model' && (<>
              <div data-tutorial="geometry"><h2>{theme.terms.geometryAcquire}</h2><GeometryControls /></div>
              <h2>3D 表示</h2><DisplaySettings />
            </>)}
            {tab === 'map' && (<>
              <section data-tutorial="catheters"><h2>カテーテル</h2><CatheterTray /></section>
              <section data-tutorial="map"><h2>マップ（mapping）</h2><MapControls /></section>
            </>)}
            {tab === 'points' && <PointsTable />}
            {tab === 'lesions' && <><section data-tutorial="ablation"><h2>通電（lesions）</h2><AblationConsole /></section><section><h2>カテーテル</h2><CatheterTray /></section></>}
            {tab === 'review' && (<>
              <section data-tutorial="stimulation"><h2>刺激（pacing）</h2><StimulationPanel /></section>
              <section data-tutorial="cure"><h2>根治判定</h2><CurePanel /></section>
              <section data-tutorial="goals"><h2>この症例のゴール</h2><GoalList /></section>
            </>)}
            <h2>調律</h2><RhythmStatus />
          </div>
          <div className="ensite-sidefoot">Points: {points.filter((p) => p.latMs != null).length} used / {points.length} total</div>
        </aside>
      )}

      <nav className="ensite-vtabs" role="tablist" aria-label="作業タブ">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={open && tab === t.id} className={open && tab === t.id ? 'active' : ''}
            onClick={() => { if (open && tab === t.id) setOpen(false); else { setTab(t.id); setOpen(true); } }}>{t.label}</button>
        ))}
      </nav>

      <section className="ensite-traces">
        <EgmPanel background={MAP_BG} />
      </section>

      <footer className="ensite-status">
        <span className="ensite-ref">REF {settings.referenceChannel}</span>
        <span className="ensite-cl">CL <b>{fmt(cl)}</b> <small>ms</small></span>
        <span className="ensite-status-right">教育用の非公式シミュレータ（{theme.vendorNote}）</span>
      </footer>
    </div>
  );
}

/** 各視点の右上の胴体（患者の向き）。実機は肌色の上半身の模型 */
function Torso() {
  return (
    <svg className="ensite-torso" viewBox="0 0 40 60" width="30" height="45" aria-label="患者の向き">
      <circle cx="20" cy="8" r="6.5" fill="#d9a877" />
      <path d="M7 21 Q20 15 33 21 L35 44 Q20 50 5 44 Z" fill="#d9a877" />
      <path d="M20 0 V6 M20 14 H40" stroke="#39ff5a" strokeWidth="1" fill="none" />
    </svg>
  );
}
/** 視点の四隅の緑の鉤括弧（実機の表示） */
function Corners() {
  return <><i className="ensite-corner tl" /><i className="ensite-corner tr" /><i className="ensite-corner bl" /><i className="ensite-corner br" /></>;
}
