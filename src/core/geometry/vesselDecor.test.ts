import { describe, it, expect } from 'vitest';
import { loadParametricSync } from './ChamberLoader';
import { SimulationEngine } from '../sim/SimulationEngine';
import { buildVesselDecor, sweepTube, VESSEL_DECOR } from './vesselDecor';
import { v3 } from './parametric/sdf';

describe('飾りの血管（表示だけ。計算には入らない）', () => {
  it('管：断面ごとに sides 点、三角形は (断面数 − 1) × sides × 2', () => {
    const t = sweepTube([v3(0, 0, 0), v3(0, 0, 5), v3(0, 0, 10)], 3, 2, v3(1, 0, 0), 12);
    expect(t.positions.length / 3).toBe(36);
    expect(t.indices.length / 3).toBe(2 * 12 * 2);
  });

  it('LA は PV 4 本（幹と 2 本の枝）、RA は SVC・IVC・CS。管は口から外へ伸び、心房の中心から口より遠い', () => {
    const model = loadParametricSync('afRemodeled');
    const e = new SimulationEngine(model);
    const [la, ra] = buildVesselDecor(model, e.paths.cs.points);
    expect(la.chamber).toBe('LA');
    expect(ra.chamber).toBe('RA');
    for (const d of [la, ra]) {
      expect(d.positions.every(Number.isFinite)).toBe(true);
      expect(d.indices.length).toBeGreaterThan(0);
      expect(Math.max(...d.indices)).toBeLessThan(d.positions.length / 3);
    }
    // PV の枝の先は、口より LA の中心から遠い
    const c = model.anatomy.la.center;
    const far = Math.max(...Array.from({ length: la.positions.length / 3 }, (_, i) => Math.hypot(la.positions[3 * i] - c.x, la.positions[3 * i + 1] - c.y, la.positions[3 * i + 2] - c.z)));
    const ost = Math.max(...model.anatomy.la.pvs.map((p) => Math.hypot(p.frame.b.x - c.x, p.frame.b.y - c.y, p.frame.b.z - c.z)));
    expect(far).toBeGreaterThan(ost + VESSEL_DECOR.pvTrunkMm);
  });
});
