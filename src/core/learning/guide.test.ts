import { describe, it, expect } from 'vitest';
import { loadParametricSync } from '../geometry/ChamberLoader';
import { SimulationEngine } from '../sim/SimulationEngine';
import { SCENARIOS } from '../arrhythmia';
import { GoalTracker } from './GoalTracker';
import { TUTORIALS, type TutorialContext } from './tutorials';
import { guideOf, progressRatio, type SpotId } from './guide';

/** UI の data-spot に実在する印（src/ui と各レイアウト）。ここにない印を手順に書いても光らないので、テストで守る */
const SPOTS_IN_UI: SpotId[] = [
  'scenario.select', 'scenario.start', 'geometry.mode', 'geometry.truth',
  'catheter.ABL', 'catheter.CIRC', 'catheter.HIS', 'catheter.MULTI', 'catheter.HALO',
  'map.type', 'map.acquire', 'map.auto',
  'ablation.energy', 'ablation.power', 'ablation.start', 'ablation.wait', 'ablation.adenosine', 'ablation.pfa', 'ablation.pv',
  'stim.kind', 'stim.site', 'stim.start', 'stim.parahis', 'stim.entrain',
  'cure.check', 'goals.direction', 'goals.site', 'view.3d', 'view.egm', 'confirm',
];

describe('ガイド付き練習：操作の 1 行・光らせる操作・進捗', () => {
  it('すべてのチュートリアルの手順に、機器名かボタン名を含む操作の 1 行と、UI にある印がある', () => {
    for (const t of TUTORIALS) {
      for (const s of t.steps) {
        const g = guideOf(s);
        expect(g.action.length, `${t.id}/${s.id}`).toBeGreaterThan(8);
        // 「〜欄」「カテーテル」「3D」「EGM」「押す」のどれか：学習者が画面のどこを操作するか分かる形
        expect(/欄|カテーテル|3D|EGM|押す|選ぶ|選び|待つ|「/.test(g.action), `${t.id}/${s.id}: ${g.action}`).toBe(true);
        expect(g.spots.length, `${t.id}/${s.id}`).toBeGreaterThan(0);
        for (const sp of g.spots) expect(SPOTS_IN_UI, `${t.id}/${s.id}: ${sp}`).toContain(sp);
        // 「確認した」で終える手順は、そのボタンが光る
        if (s.confirmLabel) expect(g.spots.some((x) => x === 'confirm' || x === 'scenario.start')).toBe(true);
      }
    }
  });

  it('進捗は 0 から始まり、目標に対する割合が 0〜1 に収まる（AFL：被覆率・取得点・CTI の線）', () => {
    const e = new SimulationEngine(loadParametricSync('normal'));
    SCENARIOS.afl_cti.setupSubstrate(e);
    const goals = new GoalTracker(SCENARIOS.afl_cti.goals);
    const ctx: TutorialContext = {
      engine: e, goals, points: [],
      ui: { arrhythmia: 'afl_cti', geometryMode: 'acquire', energy: 'rf', coveragePct: { LA: 0, RA: 12 }, coverageTargetPct: 70, cureOk: false, confirmed: new Set() },
    };
    const afl = TUTORIALS.find((t) => t.id === 'afl-ccw')!;
    const withProgress = afl.steps.filter((s) => guideOf(s).progress);
    expect(withProgress.map((s) => s.id)).toEqual(['build-ra', 'lat-map', 'cti-line']);
    for (const s of withProgress) {
      const p = guideOf(s).progress!(ctx)!;
      expect(p).not.toBeNull();
      expect(p.target).toBeGreaterThan(0);
      const r = progressRatio(p);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(1);
    }
    // 被覆率は UI の値をそのまま出す
    expect(guideOf(withProgress[0]).progress!(ctx)).toMatchObject({ value: 12, target: 70, unit: '%' });
    // 通電していなければ CTI の線は 0 %
    expect(guideOf(withProgress[2]).progress!(ctx)).toMatchObject({ value: 0, target: 100 });
  });

  it('手順に guide がなければ、操作欄ごとの既定の 1 行になる', () => {
    const g = guideOf({ id: 'x', title: 'x', instruction: '', hint: '', target: 'cure', done: () => false });
    expect(g.action).toContain('根治を判定');
    expect(g.spots).toEqual(['cure.check']);
  });
});
