import { useEffect, useState } from 'react';
import { Scene } from '../../three/Scene';
import { EgmPanel } from '../../ui/EgmPanel';
import { SYSTEMS } from '../../systems';
import { useSim } from '../../state/store';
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
import { RfStrip } from './RfStrip';
import { NumbersBox, StatusNumbers } from './NumbersBox';
import { AblationOverlay } from './AblationOverlay';
import { MapHud } from './MapHud';
import { PointsTable } from '../shared/PointsTable';
import { SecondView } from '../shared/SecondView';
import './carto.css';

/** 作業タブ（docs/SYSTEM_LAYOUTS.md §1 の②）。Setup は実機のメニューにあたる準備の欄 */
type Tab = 'setup' | 'mapping' | 'ablation' | 'verification';
const TABS: { id: Tab; label: string }[] = [
  { id: 'setup', label: 'Setup' },
  { id: 'mapping', label: 'Mapping' },
  { id: 'ablation', label: 'Ablation' },
  { id: 'verification', label: 'Verification' },
];
/** チュートリアルの対象の操作欄 → それがあるタブ（手順が進んだら自動で切り替える） */
const TAB_OF_TARGET: Record<TutorialTarget, Tab> = {
  scenario: 'setup', geometry: 'mapping', catheters: 'mapping', map: 'mapping',
  ablation: 'ablation', stimulation: 'verification', cure: 'verification', goals: 'verification',
};
const MAP_BG = '#050607';

/**
 * CARTO 風の画面（docs/SYSTEM_LAYOUTS.md §1、docs/wireframes/CARTO_layout_wireframe.png）。
 * 上：メニューバー＋作業タブ。左：発生装置の縦帯グラフと接触圧ダイヤル。中央：黒地の 3D（マップ名・カラーバー・視点ボタンを重ねる）。
 * 右：数値ボックス＋リアルタイム EGM（列いっぱい）。下：EGM レビューと状態バー。
 * 操作の欄（症例・カテーテル・通電…）は実機のダイアログのように、マップの上に浮かぶ小窓に出す（タブで中身を選ぶ、× で閉じる）。
 * 部品は共通のもの（Scene・EgmPanel・各パネル）で、ここは配置と枠の見た目だけを担当する。
 */
export function CartoLayout() {
  const theme = SYSTEMS[useSim((s) => s.system)];
  const reference = useSim((s) => s.mapSettings.referenceChannel);
  const tutorialStep = useSim((s) => s.tutorialStep);
  const tutorialId = useSim((s) => s.tutorialId);
  const [tab, setTab] = useState<Tab>('setup');
  const [dialogOpen, setDialogOpen] = useState(true);
  const [bottom, setBottom] = useState<'egm' | 'points'>('egm');
  const [twoViews, setTwoViews] = useState(false);
  const mapType = useSim((s) => s.mapType);
  const setMapType = useSim((s) => s.setMapType);

  // CARTO 風の初期表示：全体を興奮で塗る「ライブ」ではなく、取得点から塗る LAT マップ（点がない所は灰色の形）
  useEffect(() => { if (mapType === 'live') setMapType('lat'); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // チュートリアルの手順が進んだら、その操作欄のあるタブへ（小窓も開く）
  useEffect(() => {
    if (tutorialStep === null) return;
    const t = TUTORIALS.find((x) => x.id === tutorialId) ?? TUTORIALS[0];
    const step = t.steps[tutorialStep];
    if (step) { setTab(TAB_OF_TARGET[step.target]); setDialogOpen(true); }
  }, [tutorialStep, tutorialId]);

  const c = theme.colors;
  const style = {
    '--chrome': c.chrome, '--chrome-text': c.chromeText, '--tab-active': c.tabActive,
    '--panel': c.panel, '--text': c.text, '--accent': c.accent, '--grid': c.egmGrid, '--map-bg': MAP_BG,
  } as React.CSSProperties;

  return (
    <div className="carto" style={style} data-layout="carto">
      <header className="carto-top">
        <div className="carto-menu">
          <span className="carto-brand">EP Mapping Simulator</span>
          <span>Study</span><span>Map</span><span>Point</span><span>Catheter</span><span>ECG</span><span>Display</span><span>Imaging</span><span>Window</span><span>Tools</span><span>Help</span>
        </div>
        <div className="carto-tabs" role="tablist" aria-label="作業タブ">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id && dialogOpen} className={tab === t.id && dialogOpen ? 'active' : ''}
              onClick={() => { if (tab === t.id && dialogOpen) setDialogOpen(false); else { setTab(t.id); setDialogOpen(true); } }}>{t.label}</button>
          ))}
          <span className="carto-routed">Routed: {reference}</span>
        </div>
      </header>

      <aside className="carto-left"><RfStrip /></aside>

      <main className={twoViews ? 'carto-map two' : 'carto-map'}>
        <div className="carto-view view" data-spot="view.3d"><Scene /></div>
        {twoViews && <div className="carto-view view"><SecondView background={MAP_BG} initial="LAO" /></div>}
        <MapHud />
        <button className="carto-viewtoggle" onClick={() => setTwoViews((v) => !v)}>{twoViews ? '1 面' : '2 面'}</button>
        <AblationOverlay />
        {dialogOpen && (
          <div className="carto-dialog" role="dialog" aria-label={TABS.find((t) => t.id === tab)?.label} data-tab={tab}>
            <div className="carto-dialog-title">
              <span>{TABS.find((t) => t.id === tab)?.label}</span>
              <button type="button" aria-label="閉じる" onClick={() => setDialogOpen(false)}>×</button>
            </div>
            <div className="carto-dialog-body carto-work">
              <TutorialPanel />
              {tab === 'setup' && (
                <>
                  <DisclaimerBar />
                  <SystemSelect />
                  <CaseSelect />
                  <EcgLeadSelect />
                  <h2>3D 表示</h2>
                  <DisplaySettings />
                  <RunToggle />
                  <h2>研究用（JSON）</h2>
                  <ResearchPanel />
                </>
              )}
              {tab === 'mapping' && (
                <>
                  <div data-tutorial="geometry"><h2>{theme.terms.geometryAcquire}</h2><GeometryControls /></div>
                  <section data-tutorial="catheters"><h2>カテーテル</h2><CatheterTray /></section>
                  <section data-tutorial="map"><h2>マップ（mapping）</h2><MapControls /></section>
                </>
              )}
              {tab === 'ablation' && (
                <>
                  <section data-tutorial="ablation"><h2>通電（ablation）</h2><AblationConsole /></section>
                  {/* 通電に使うカテーテルをここからも選べる（ABL を持たずに通電の欄だけ見て迷わないように） */}
                  <section><h2>カテーテル</h2><CatheterTray /></section>
                </>
              )}
              {tab === 'verification' && (
                <>
                  <section data-tutorial="stimulation"><h2>刺激（pacing）</h2><StimulationPanel /></section>
                  <section data-tutorial="cure"><h2>根治判定</h2><CurePanel /></section>
                  <section data-tutorial="goals"><h2>この症例のゴール</h2><GoalList /></section>
                </>
              )}
              <h2>調律</h2>
              <RhythmStatus />
            </div>
          </div>
        )}
      </main>

      <aside className="carto-right">
        <NumbersBox />
        <div className="carto-live">
          <EgmPanel compact sweep={200} background={MAP_BG} groups={['ecg', 'cs', 'map', 'abl', 'halo', 'hra', 'his']} />
        </div>
      </aside>

      <section className="carto-bottom">
        <div className="carto-bottom-tabs" role="tablist" aria-label="下の表示">
          <button role="tab" aria-selected={bottom === 'egm'} className={bottom === 'egm' ? 'active' : ''} onClick={() => setBottom('egm')}>Timeline</button>
          <button role="tab" aria-selected={bottom === 'points'} className={bottom === 'points' ? 'active' : ''} onClick={() => setBottom('points')}>Points</button>
        </div>
        {bottom === 'egm' ? <EgmPanel background={MAP_BG} /> : <PointsTable />}
      </section>

      <footer className="carto-status">
        <span>— Respiration</span><span>+ Point</span><span>▭ Ablation</span><span>◎ {theme.terms.lesionTag}</span><span>▭ Pacing</span>
        <StatusNumbers />
      </footer>
    </div>
  );
}
