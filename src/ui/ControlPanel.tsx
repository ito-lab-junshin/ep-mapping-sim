import { SYSTEMS } from '../systems';
import { useSim } from '../state/store';
import { MapControls } from './MapControls';
import { StimulationPanel } from './StimulationPanel';
import { CurePanel } from './CurePanel';
import { CatheterTray } from './CatheterTray';
import { AblationConsole } from './AblationConsole';
import { GeometryControls } from './GeometryControls';
import { GoalList } from './GoalList';
import { TutorialPanel } from './TutorialPanel';
import { DisclaimerBar } from './AboutPanel';
import { ResearchPanel } from './ResearchPanel';
import { CaseSelect, DisplaySettings, EcgLeadSelect, RhythmStatus, RunToggle, SystemSelect } from './sections';

/** 従来の操作パネル（クラシックのレイアウト）。部品は sections.tsx と各パネルを順に並べる */
export function ControlPanel() {
  const theme = SYSTEMS[useSim((s) => s.system)];
  return (
    <aside className="panel" style={{ background: theme.colors.panel, color: theme.colors.text }}>
      <h1>EP Mapping Simulator</h1>
      <DisclaimerBar />

      <TutorialPanel />

      <SystemSelect />
      <CaseSelect />

      <div data-tutorial="geometry"><GeometryControls /></div>

      <EcgLeadSelect />

      <section data-tutorial="stimulation">
        <h2>刺激（pacing）</h2>
        <StimulationPanel />
      </section>

      <section data-tutorial="ablation">
        <h2>通電（ablation）</h2>
        <AblationConsole />
      </section>

      <section data-tutorial="cure">
        <h2>根治判定</h2>
        <CurePanel />
      </section>

      <section data-tutorial="map">
        <h2>マップ（mapping）</h2>
        <MapControls />
      </section>

      <h2>3D 表示</h2>
      <DisplaySettings />

      <section data-tutorial="catheters">
        <h2>カテーテル</h2>
        <CatheterTray />
      </section>

      <RunToggle />

      <h2>研究用（JSON）</h2>
      <ResearchPanel />

      <section data-tutorial="goals">
        <h2>この症例のゴール</h2>
        <GoalList />
      </section>

      <h2>調律</h2>
      <RhythmStatus />
    </aside>
  );
}
