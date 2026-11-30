import type { Vec3 } from '../types';
import type { BiatrialModel } from './parametric/atria';
import { add, cross, dot, len, norm, scale, sub, v3 } from './parametric/sdf';

/**
 * 飾りの血管（解剖をリアルにする計画の C-2 の第 1 段。表示だけで、電気生理の計算には入らない）。
 * 実際の CT では PV・大静脈・CS は心房の外へ長く伸びるので、計算用のメッシュで切った口の先に管を描き足す：
 *  - PV：口から外へ 14 mm 伸び、上下に 2 本へ枝分かれして 12 mm
 *  - SVC：上へ 22 mm、IVC：下へ 16 mm
 *  - CS：CS カテーテルの通り道（僧帽弁輪の後ろの心外膜側）に沿った管
 * 寸法は見た目の調整値（教育用近似）。
 */
export interface DecorMesh { chamber: 'LA' | 'RA'; positions: Float32Array; indices: Uint32Array }

/** 中心線 pts に沿った管（断面は楕円：u 方向 ru・それに直交する方向 rv、末端で taper 倍に細くなる） */
export function sweepTube(pts: Vec3[], ru: number, rv: number, up: Vec3, sides = 18, taper = 1): { positions: number[]; indices: number[] } {
  const positions: number[] = [], indices: number[] = [];
  let prevU: Vec3 | null = null;
  pts.forEach((p, i) => {
    const t = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
    // 断面の向きは前の断面から連続に（ねじれを防ぐ）
    const ref = prevU ?? up;
    let u = sub(ref, scale(t, dot(ref, t)));
    if (len(u) < 1e-6) u = cross(t, v3(1, 0, 0));
    u = norm(u);
    prevU = u;
    const w = cross(t, u);
    const k = 1 - (1 - taper) * (i / Math.max(1, pts.length - 1));
    for (let j = 0; j < sides; j++) {
      const a = (2 * Math.PI * j) / sides;
      const q = add(p, add(scale(u, Math.cos(a) * ru * k), scale(w, Math.sin(a) * rv * k)));
      positions.push(q.x, q.y, q.z);
    }
  });
  for (let i = 0; i < pts.length - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j, b = i * sides + ((j + 1) % sides), c = a + sides, d = b + sides;
      indices.push(a, c, b, b, c, d);
    }
  }
  return { positions, indices };
}

/** 2 次ベジェの中心線（p0 から向き d0 で出て、p2 へ） */
function curve(p0: Vec3, d0: Vec3, p2: Vec3, n = 10): Vec3[] {
  const p1 = add(p0, scale(d0, len(sub(p2, p0)) * 0.5));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, s = 1 - t;
    return add(add(scale(p0, s * s), scale(p1, 2 * s * t)), scale(p2, t * t));
  });
}

function merge(parts: { positions: number[]; indices: number[] }[]): { positions: Float32Array; indices: Uint32Array } {
  const P: number[] = [], I: number[] = [];
  for (const m of parts) {
    const off = P.length / 3;
    P.push(...m.positions);
    for (const i of m.indices) I.push(i + off);
  }
  return { positions: Float32Array.from(P), indices: Uint32Array.from(I) };
}

export const VESSEL_DECOR = { pvTrunkMm: 14, pvBranchMm: 12, pvBranchAngleDeg: 28, svcMm: 22, ivcMm: 16, csRadiusMm: 4 };

export function buildVesselDecor(model: BiatrialModel, csPath?: Vec3[]): DecorMesh[] {
  const { la, ra } = model.anatomy;
  const D = VESSEL_DECOR;
  const laParts: { positions: number[]; indices: number[] }[] = [];
  for (const pv of la.pvs) {
    const f = pv.frame;
    // 口（スリーブの先、計算用メッシュの切り口）から外へ。断面は口と同じ楕円で始め、少し細くする
    const start = f.b;
    const trunkEnd = add(start, scale(f.axis, D.pvTrunkMm));
    const trunk = curve(start, f.axis, trunkEnd, 6);
    laParts.push(sweepTube(trunk, f.ru, f.rv, f.u, 18, 0.85));
    // 枝の向きと長さを PV ごとに変える（上の PV は上下、下の PV は前後に分かれ、片方を短く）
    const sup = pv.name === 'LSPV' || pv.name === 'RSPV';
    const plane = sup ? f.u : f.v;
    const a = ((D.pvBranchAngleDeg + (sup ? 4 : -4)) * Math.PI) / 180;
    for (const [sgn, k] of [[1, 1.15], [-1, 0.8]] as const) {
      const dir = norm(add(scale(f.axis, Math.cos(a)), scale(plane, sgn * Math.sin(a))));
      const pts = curve(trunkEnd, f.axis, add(trunkEnd, scale(dir, (D.pvBranchMm + 4) * k)), 8);
      laParts.push(sweepTube(pts, f.ru * (k > 1 ? 0.66 : 0.56), f.rv * (k > 1 ? 0.66 : 0.56), f.u, 14, 0.7));
    }
  }
  const raParts: { positions: number[]; indices: number[] }[] = [];
  for (const [o, mm] of [[ra.svc, D.svcMm], [ra.ivc, D.ivcMm]] as const) {
    const pts = curve(o.center, o.axis, add(o.center, scale(o.axis, mm)), 6);
    raParts.push(sweepTube(pts, o.radius, o.radius, v3(1, 0, 0), 22, 0.95));
  }
  if (csPath && csPath.length > 2) {
    // CS：通り道の 2 点目（CS 口）から先。通り道は心外膜側なので、そのまま中心線にする
    raParts.push(sweepTube(csPath.slice(1), D.csRadiusMm, D.csRadiusMm, v3(0, 1, 0), 12, 0.6));
  }
  return [{ chamber: 'LA', ...merge(laParts) }, { chamber: 'RA', ...merge(raParts) }];
}
