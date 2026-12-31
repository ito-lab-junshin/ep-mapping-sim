import { describe, it, expect } from 'vitest';
import { loadParametricSync } from '../geometry/ChamberLoader';
import { SimulationEngine } from '../sim/SimulationEngine';
import { SCENARIOS } from '../arrhythmia';
import { ablationTargets, coveredFlags, targetProgress } from './targets';
import { applyStandardAblation } from '../research/strategies';
import { isolatedPvs } from '../arrhythmia/pv';
import { REGIONS } from '../geometry/regions';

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

  it('PVI（RF）：拡大隔離の線は左右 2 本。左の線をそのまま焼くと LSPV と LIPV が隔離され、右の線は手つかずのまま', () => {
    const e = new SimulationEngine(loadParametricSync('afRemodeled'));
    SCENARIOS.af.setupSubstrate(e);
    const left = ablationTargets(e, 'af', 'ablate-left')!, right = ablationTargets(e, 'af', 'ablate-right')!;
    expect(left.map((t) => t.label)).toEqual(['左側 PV の拡大隔離の線']);
    expect(right).toHaveLength(1);
    expect(left[0].points.length).toBeGreaterThan(12);
    // 線の点はスリーブの中には入らず、2 本の口の縁から外側（前庭部）にある
    const pvs = e.model.anatomy.la.pvs;
    for (const pt of left[0].points) {
      const r = REGIONS[e.mesh.regionOfVertex[e.query.closestPoint(pt).vertex]];
      expect(r.endsWith('_sleeve'), r).toBe(false);
      for (const n of ['LSPV', 'LIPV'] as const) {
        const pv = pvs.find((p) => p.name === n)!;
        expect(Math.hypot(pt.x - pv.ostium.x, pt.y - pv.ostium.y, pt.z - pv.ostium.z)).toBeGreaterThan(pv.radius + 2);
      }
    }
    for (const pt of left[0].points) {
      e.setPlacement('abl', { kind: 'free', point: pt, heightMm: 1, rotationDeg: 0 });
      e.ablation.rf = { powerW: 30, durationS: 30 };
      expect(e.ablation.start('rf')).toBeNull();
      e.ablation.speed = 1000;
      while (e.ablation.active) e.ablation.step(e.sampleMs);
    }
    expect(coveredFlags(e, left[0].points).every(Boolean)).toBe(true);
    const iso = isolatedPvs(e);
    expect(iso).toContain('LSPV');
    expect(iso).toContain('LIPV');
    expect(iso).not.toContain('RSPV');
    // 左右の線は後壁の中間で接するので、その部分だけは右の線も埋まる
    const r = targetProgress(e, right); expect(r.done).toBeLessThan(r.total / 2);
  });

  it('目標のない手順は null', () => {
    const e = new SimulationEngine(loadParametricSync('normal'));
    expect(ablationTargets(e, 'avnrt', 'junctional')).toBeNull();
    expect(ablationTargets(e, 'avnrt', 'cti-line')).toBeNull();
  });
});
