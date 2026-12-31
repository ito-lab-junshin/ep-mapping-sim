import { describe, it, expect } from 'vitest';
import { loadParametricSync } from '../geometry/ChamberLoader';
import { SimulationEngine } from '../sim/SimulationEngine';
import { SCENARIOS } from '../arrhythmia';
import { ablationTargets, coveredFlags, targetProgress } from './targets';
import { applyStandardAblation } from '../research/strategies';

describe('通電の目標の点（ガイド付き練習）', () => {
  it('AFL の CTI の線：最初は 0 点、標準の通電で全部覆われる', () => {
    const e = new SimulationEngine(loadParametricSync('normal'));
    SCENARIOS.afl_cti.setupSubstrate(e);
    const t = ablationTargets(e, 'afl_cti', 'cti-line')!;
    expect(t).toHaveLength(1);
    expect(t[0].points.length).toBeGreaterThan(5);
    expect(targetProgress(e, t)).toMatchObject({ done: 0 });
    applyStandardAblation(e, 'afl_cti', { energy: 'rf', powerW: 40, durationS: 30 });
    const p = targetProgress(e, t);
    expect(p.done).toBe(p.total);
  });

  it('PVI：LSPV の輪は 1 本、残りは 3 本。LSPV だけ焼くと LSPV の輪だけが埋まる', () => {
    const e = new SimulationEngine(loadParametricSync('afRemodeled'));
    SCENARIOS.af.setupSubstrate(e);
    const one = ablationTargets(e, 'af', 'ablate-lspv')!, rest = ablationTargets(e, 'af', 'all-pvs')!;
    expect(one.map((t) => t.label)).toEqual(['LSPV の輪']);
    expect(rest).toHaveLength(3);
    // LSPV の輪の点をそのまま焼く
    for (const pt of one[0].points) {
      e.setPlacement('abl', { kind: 'free', point: pt, heightMm: 1, rotationDeg: 0 });
      e.ablation.rf = { powerW: 30, durationS: 30 };
      expect(e.ablation.start('rf')).toBeNull();
      e.ablation.speed = 1000;
      while (e.ablation.active) e.ablation.step(e.sampleMs);
    }
    expect(coveredFlags(e, one[0].points).every(Boolean)).toBe(true);
    // LIPV の輪は LSPV の輪と接している（carina）ので少し埋まるが、大半は残る
    const r = targetProgress(e, rest); expect(r.done).toBeLessThan(r.total / 3);
  });

  it('目標のない手順は null', () => {
    const e = new SimulationEngine(loadParametricSync('normal'));
    expect(ablationTargets(e, 'avnrt', 'junctional')).toBeNull();
    expect(ablationTargets(e, 'avnrt', 'cti-line')).toBeNull();
  });
});
