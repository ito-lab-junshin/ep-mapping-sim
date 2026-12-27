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

/**
 * CARTO 風の画面（docs/SYSTEM_LAYOUTS.md §1、docs/wireframes/CARTO_layout_wireframe.png）。
 * 上：メニューバー＋作業タブ。左：発生装置の縦帯グラフと接触圧ダイヤル。中央：黒地の 3D。
 * 右：数値ボックス＋リアルタイム EGM＋作業タブの中身。下：EGM レビューと状態バー。
 * 部品は共通のもの（Scene・EgmPanel・各パネル）で、ここは配置と枠の見た目だけを担当する。
 */
export function CartoLayout() {
  const theme = SYSTEMS[useSim((s) => s.system)];
  const arrhythmia = useSim((s) => s.arrhythmia);
  const reference = useSim((s) => s.mapSettings.referenceChannel);
  const tutorialStep = useSim((s) => s.tutorialStep);
  const tutorialId = useSim((s) => s.tutorialId);
  const [tab, setTab] = useState<Tab>('setup');

  // チュートリアルの手順が進んだら、その操作欄のあるタブへ
  useEffect(() => {
    if (tutorialStep === null) return;
    const t = TUTORIALS.find((x) => x.id === tutorialId) ?? TUTORIALS[0];
    const step = t.steps[tutorialStep];
    if (step) setTab(TAB_OF_TARGET[step.target]);
  }, [tutorialStep, tutorialId]);

  const c = theme.colors;
  const style = {
    '--chrome': c.chrome, '--chrome-text': c.chromeText, '--tab-active': c.tabActive,
    '--panel': c.panel, '--text': c.text, '--accent': c.accent, '--grid': c.egmGrid, '--map-bg': c.background,
  } as React.CSSProperties;

  return (
    <div className="carto" style={style} data-layout="carto">
      <header className="carto-top">
        <div className="carto-menu">
          <span className="carto-brand">EP Mapping Simulator</span>
          <span>Study</span><span>Map</span><span>Point</span><span>Catheter</span><span>ECG</span><span>Display</span><span>Window</span><span>Help</span>
        </div>
        <div className="carto-tabs" role="tablist" aria-label="作業タブ">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
          <span className="carto-routed">Routed: {reference}</span>
          <span className="carto-mapname">1-{arrhythmia.toUpperCase()}</span>
        </div>
      </header>

      <aside className="carto-left"><RfStrip /></aside>

      <main className="carto-map view">
        <Scene />
        <AblationOverlay />
      </main>

      <aside className="carto-right">
        <NumbersBox />
        <div className="carto-live"><EgmPanel compact sweep={200} groups={['ecg', 'cs', 'map', 'abl']} /></div>
        <div className="carto-work panel" data-tab={tab}>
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
            <section data-tutorial="ablation"><h2>通電（ablation）</h2><AblationConsole /></section>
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
      </aside>

      <section className="carto-bottom"><EgmPanel /></section>

      <footer className="carto-status">
        <span>— Respiration</span><span>+ Point</span><span>▭ Ablation</span><span>◎ {theme.terms.lesionTag}</span><span>▭ Pacing</span>
        <StatusNumbers />
      </footer>
    </div>
  );
}
