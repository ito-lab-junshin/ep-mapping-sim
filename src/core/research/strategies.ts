import { afTypeOf } from '../arrhythmia/af';
import { atFocusVertex } from '../arrhythmia/at';
import { svcRingPoints } from '../arrhythmia/svc';
import { channelCutPoints } from '../arrhythmia/persistent';
import type { ArrhythmiaId, Vec3 } from '../types';
import type { SimulationEngine } from '../sim/SimulationEngine';
import { PV_NAMES, REGIONS, type PvName } from '../geometry/regions';
import { REGION_ID } from '../geometry/regions';
import type { PfaShape } from '../ablation/pfa';

/** 一括実行の通電の条件（症例ごとの標準の通電の仕方で行う） */
export interface AblationPlan {
  energy: 'rf' | 'cryo' | 'pfa';
  /** RF：出力 W・時間 s・先端の壁からの距離 mm（接触圧はここから。既定 1 mm）・点の間隔 mm */
  powerW?: number;
  durationS?: number;
  heightMm?: number;
  spacingMm?: number;
  /** クライオ：押し付け 0〜1・軸のずれ deg・時間 s */
  push01?: number;
  misalignDeg?: number;
  /** PFA：形と、PV ごとの回数 */
  shape?: PfaShape;
  applications?: number;
}

const finish = (e: SimulationEngine) => { e.ablation.speed = 1000; while (e.ablation.active) e.ablation.step(e.sampleMs); };

function rfAt(e: SimulationEngine, point: Vec3, p: AblationPlan) {
  e.setPlacement('abl', { kind: 'free', point, heightMm: p.heightMm ?? 1, rotationDeg: 0 });
  e.ablation.rf = { powerW: p.powerW ?? 30, durationS: p.durationS ?? 30 };
  if (e.ablation.start('rf') === null) finish(e);
}

/**
 * PV 口の前庭部を一周する点。パラメトリックの形：口から LA 側 2 mm、口の半径 + 3 mm の輪。
 * glTF の形（実形状）：PV の口の長さ・太さがまちまちなので、その PV の領域（口・スリーブ）から LA 側へ 3〜5 mm 離れた
 * LA の頂点を、PV の軸のまわりの角度の順に並べ、spacingMm ごとに選ぶ（ほかの PV のほうが近い頂点は除く）
 */
export function pvRingPoints(e: SimulationEngine, pv: (typeof PV_NAMES)[number], spacingMm = 5): Vec3[] {
  if (e.model.source === 'gltf') return pvAntrumRing(e, pv, spacingMm);
  const info = e.model.anatomy.la.pvs.find((x) => x.name === pv)!, f = info.frame, R = info.radius + 3;
  const n = Math.ceil((2 * Math.PI * R) / spacingMm);
  return Array.from({ length: n }, (_, k) => {
    const a = (2 * Math.PI * k) / n, c = Math.cos(a) * R, s = Math.sin(a) * R;
    return e.query.closestPoint({
      x: info.ostium.x + f.u.x * c + f.v.x * s - f.axis.x * 2,
      y: info.ostium.y + f.u.y * c + f.v.y * s - f.axis.y * 2,
      z: info.ostium.z + f.u.z * c + f.v.z * s - f.axis.z * 2,
    }).point;
  });
}

/** 拡大隔離（WACA）の輪の外側の余裕 mm：同側 2 本の PV の口を囲む線を、口の縁からこれだけ外（前庭部）に引く。仮定値（教育用近似） */
export const WACA_MARGIN_MM = 6;

export type PvSide = 'left' | 'right';
export const PV_PAIR: Record<PvSide, [PvName, PvName]> = { left: ['LSPV', 'LIPV'], right: ['RSPV', 'RIPV'] };

/**
 * 拡大隔離（wide-area circumferential ablation）の輪：同側の上下 2 本の PV をまとめて囲む、前庭部の 1 本の線。
 * 2 本の口（円）の支持関数の最大値に余裕を足した「カプセル」形を、LA 本体の表面に投影する。
 * 実際の臨床の PVI はこの形（PV ごとの輪ではない。先生の指摘）。
 */
export function wacaRingPoints(e: SimulationEngine, side: PvSide, spacingMm = 5, marginMm = WACA_MARGIN_MM): Vec3[] {
  const infos = PV_PAIR[side].map((n) => e.model.anatomy.la.pvs.find((x) => x.name === n)!);
  const c = { x: (infos[0].ostium.x + infos[1].ostium.x) / 2, y: (infos[0].ostium.y + infos[1].ostium.y) / 2, z: (infos[0].ostium.z + infos[1].ostium.z) / 2 };
  const nrm = (v: Vec3) => { const l = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; };
  const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
  const axis = nrm({ x: infos[0].frame.axis.x + infos[1].frame.axis.x, y: infos[0].frame.axis.y + infos[1].frame.axis.y, z: infos[0].frame.axis.z + infos[1].frame.axis.z });
  // u：2 本の口を結ぶ向き（軸に直交させる）、v：軸 × u
  let u = { x: infos[0].ostium.x - infos[1].ostium.x, y: infos[0].ostium.y - infos[1].ostium.y, z: infos[0].ostium.z - infos[1].ostium.z };
  const k = dot(u, axis); u = nrm({ x: u.x - axis.x * k, y: u.y - axis.y * k, z: u.z - axis.z * k });
  const v = { x: axis.y * u.z - axis.z * u.y, y: axis.z * u.x - axis.x * u.z, z: axis.x * u.y - axis.y * u.x };
  const body = laBodyVertices(e);
  // 反対側の PV の対：後壁が狭い形（パラメトリックは左右の PV の間が数 mm）では、線が反対側の口に入らないように、左右の中間の面で止める
  const others = PV_PAIR[side === 'left' ? 'right' : 'left'].map((n) => e.model.anatomy.la.pvs.find((x) => x.name === n)!);
  const c2 = { x: (others[0].ostium.x + others[1].ostium.x) / 2, y: (others[0].ostium.y + others[1].ostium.y) / 2, z: (others[0].ostium.z + others[1].ostium.z) / 2 };
  const toOther = { x: c2.x - c.x, y: c2.y - c.y, z: c2.z - c.z };
  const half = Math.hypot(toOther.x, toOther.y, toOther.z) / 2, m = nrm(toOther);
  // 周の長さの見積もり → 点の数
  const sep = Math.hypot(infos[0].ostium.x - infos[1].ostium.x, infos[0].ostium.y - infos[1].ostium.y, infos[0].ostium.z - infos[1].ostium.z);
  const rMax = Math.max(infos[0].radius, infos[1].radius) + marginMm;
  const n = Math.max(12, Math.ceil((2 * Math.PI * rMax + 2 * sep) / spacingMm));
  const out: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n, d = { x: u.x * Math.cos(a) + v.x * Math.sin(a), y: u.y * Math.cos(a) + v.y * Math.sin(a), z: u.z * Math.cos(a) + v.z * Math.sin(a) };
    // 支持関数：各 PV の口（円）を方向 d に押し出した距離の最大 + 余裕
    let R = Math.max(...infos.map((pv) => dot({ x: pv.ostium.x - c.x, y: pv.ostium.y - c.y, z: pv.ostium.z - c.z }, d) + pv.radius)) + marginMm;
    const toward = dot(d, m);
    if (toward > 0.2) R = Math.min(R, half / toward);
    const q = { x: c.x + d.x * R - axis.x * 3, y: c.y + d.y * R - axis.y * 3, z: c.z + d.z * R - axis.z * 3 };
    out.push(e.query.closestPoint(q, body).point);
  }
  return out;
}

/** LA 本体（PV のスリーブ・口以外）の頂点 */
function laBodyVertices(e: SimulationEngine): number[] {
  const la = e.mesh.parts![0], out: number[] = [];
  for (let v = la.vertexStart; v < la.vertexStart + la.vertexCount; v++) {
    const r = REGIONS[e.mesh.regionOfVertex[v]];
    if (!r.endsWith('_sleeve') && !r.endsWith('_ostium')) out.push(v);
  }
  return out;
}

/** CTI の線の点（三尖弁輪 → IVC の口、その先 IVC の中まで） */
export function ctiLinePoints(e: SimulationEngine, spacingMm = 4): Vec3[] {
  const chord = ctiChordPoints(e, spacingMm);
  if (e.model.source !== 'gltf') return chord;
  // 実形状：CTI の上で点が跳ぶ（間隔の 1.8 倍を超える）ときは、表面の最短経路をたどる
  const jump = chord.slice(1).some((p, i) => Math.hypot(p.x - chord[i].x, p.y - chord[i].y, p.z - chord[i].z) > spacingMm * 1.8);
  return jump ? ctiPathPoints(e, spacingMm) : chord;
}

function ctiChordPoints(e: SimulationEngine, spacingMm: number): Vec3[] {
  const a = e.model.anatomy.anchors, p = a.ctiTv.point, q = a.ctiIvc.point;
  const cti: number[] = [];
  e.mesh.regionOfVertex.forEach((r, v) => { if (r === REGION_ID.cti) cti.push(v); });
  const n = Math.ceil(Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) / spacingMm);
  const out: Vec3[] = [];
  for (let k = 0; k <= n + 2; k++) {
    const t = k / n, chord = { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t };
    out.push((t <= 1 ? e.query.closestPoint(chord, cti) : e.query.closestPoint(chord)).point);
  }
  return out;
}

/**
 * 症例ごとの標準の通電：AF = 4 本の PVI（RF は前庭部を一周、クライオ・PFA は PV ごと）、
 * AFL = CTI の線、AVNRT = 遅伝導路の部位、WPW = 副伝導路の部位。クライオ・PFA は AF だけ。
 * AF の型 pvSvc では、PVI の後に SVC–RA 接合部の少し上を RF で一周する（SVC 隔離）。
 * AF の型 persistent では、PVI の後に天蓋の低電位領域の channel を横切る線を RF で焼く。
 * どちらもクライオ・PFA の計画でも RF（出力・時間は計画の RF の値か 30 W・30 秒）
 */
export function applyStandardAblation(e: SimulationEngine, scenario: ArrhythmiaId, plan: AblationPlan) {
  applyPvOrOther(e, scenario, plan);
  if (scenario !== 'af') return;
  const extra: AblationPlan = plan.energy === 'rf' ? plan : { energy: 'rf', powerW: 30, durationS: 30 };
  const type = afTypeOf(e.caseOptions);
  if (type === 'pvSvc') for (const p of svcRingPoints(e, plan.energy === 'rf' ? plan.spacingMm ?? 4 : 4)) rfAt(e, p, extra);
  if (type === 'persistent') for (const p of channelCutPoints(e)) rfAt(e, p, extra);
}

function applyPvOrOther(e: SimulationEngine, scenario: ArrhythmiaId, plan: AblationPlan) {
  if (plan.energy !== 'rf' && scenario !== 'af') throw new Error(`${plan.energy} は AF の症例だけで使えます`);
  if (plan.energy === 'cryo') {
    for (const pv of PV_NAMES) {
      e.ablation.cryo = { ...e.ablation.cryo, pv, push01: plan.push01 ?? 1, misalignDeg: plan.misalignDeg ?? 0, durationS: plan.durationS ?? e.ablation.cryo.durationS };
      e.ablation.start('cryo');
      finish(e);
    }
    return;
  }
  if (plan.energy === 'pfa') {
    for (const pv of PV_NAMES) {
      e.ablation.pfa = { pv, shape: plan.shape ?? 'basket' };
      for (let k = 0; k < (plan.applications ?? 2); k++) e.ablation.applyPfa();
    }
    return;
  }
  const anchors = e.model.anatomy.anchors;
  switch (scenario) {
    case 'af': for (const pv of PV_NAMES) for (const p of pvRingPoints(e, pv, plan.spacingMm ?? 5)) rfAt(e, p, plan); break;
    case 'afl_cti': case 'afl_cti_cw': for (const p of ctiLinePoints(e, plan.spacingMm ?? 4)) rfAt(e, p, plan); break;
    case 'avnrt': rfAt(e, anchors.slowPathway.point, plan); break;
    case 'at': rfAt(e, e.query.position(atFocusVertex(e)), plan); break;
    case 'wpw': {
      const ap = e.conduction.ap!.vertices;
      rfAt(e, e.query.position(ap[Math.floor(ap.length / 2)]), plan);
      break;
    }
  }
}

function pvAntrumRing(e: SimulationEngine, pv: (typeof PV_NAMES)[number], spacingMmIn: number): Vec3[] {
  // 実形状の境目は曲がりくねるので、点の間隔を少し細かくする
  const spacingMm = spacingMmIn * 0.75;
  const P = e.mesh.positions, la = e.mesh.parts![0], nb = e.mesh.neighbors;
  // PV の領域（付け根 + 2 mm まで）と LA 本体の境目：PV の領域に隣り合う、LA 本体の頂点（閉じた線になる）。
  // 隣の PV との境（PV どうしの間の稜）は、この PV の側の頂点を含める → PV を 1 本ずつ隔離する輪になる
  // 領域ラベル（隔離の判定と同じ）で決める：PV の口・スリーブのラベルが PV、それ以外（左心耳の口なども）が LA 本体
  const names = e.mesh.regionNames, reg = e.mesh.regionOfVertex;
  const pvOfLabel = (v: number) => { const r = names[reg[v]]; return r.endsWith('_sleeve') || r.endsWith('_ostium') ? r.slice(0, 4).toUpperCase() : null; };
  const pts: Vec3[] = [];
  for (let v = la.vertexStart; v < la.vertexStart + la.vertexCount; v++) {
    const own = pvOfLabel(v);
    let touch = false;
    if (!own) { for (const u of nb[v]) if (pvOfLabel(u) === pv) { touch = true; break; } }
    // 隣の PV との間の稜：この PV の領域のうち、隣の PV の領域に接する頂点（1 本ずつ隔離できるように）
    else if (own === pv) { for (const u of nb[v]) { const o = pvOfLabel(u); if (o && o !== pv) { touch = true; break; } } }
    if (touch) pts.push({ x: P[3 * v], y: P[3 * v + 1], z: P[3 * v + 2] });
  }
  // 帯の頂点をすべて覆うように、spacingMm ごとに選ぶ（並べ方に頼らない）。選んだ点は、帯の中で隣どうしが近い順にたどる
  const out: Vec3[] = [];
  const left = [...pts];
  let cur = left.shift()!;
  out.push(cur);
  while (left.length) {
    for (let i = left.length - 1; i >= 0; i--) if (Math.hypot(left[i].x - cur.x, left[i].y - cur.y, left[i].z - cur.z) < spacingMm) left.splice(i, 1);
    if (!left.length) break;
    let bi = 0, bd = Infinity;
    left.forEach((p, i) => { const d = Math.hypot(p.x - cur.x, p.y - cur.y, p.z - cur.z); if (d < bd) { bd = d; bi = i; } });
    cur = left.splice(bi, 1)[0];
    out.push(cur);
  }
  return out;
}

/**
 * 実形状の CTI の線：三尖弁輪の端（ctiTv）から IVC の口（ctiIvc）まで、RA の表面に沿った最短経路（Dijkstra）を
 * spacingMm ごとに区切る。最後に IVC の領域の最寄りの頂点を足す（線の端を IVC まで届かせる）。
 * 直線を CTI の領域へ近づける方法では、くぼんだ CTI の上で点が 8 mm 跳び、浮腫が引くと隙間が残った
 */
function ctiPathPoints(e: SimulationEngine, spacingMm: number): Vec3[] {
  const m = e.mesh, P = m.positions, nb = m.neighbors, ra = m.parts![1];
  const a = e.model.anatomy.anchors, src = a.ctiTv.vertex, dst = a.ctiIvc.vertex;
  const n = P.length / 3, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1);
  const inRa = (v: number) => v >= ra.vertexStart && v < ra.vertexStart + ra.vertexCount;
  const len = (u: number, v: number) => Math.hypot(P[3 * u] - P[3 * v], P[3 * u + 1] - P[3 * v + 1], P[3 * u + 2] - P[3 * v + 2]);
  dist[src] = 0;
  const open = new Set<number>([src]);
  while (open.size) {
    let v = -1, best = Infinity;
    for (const u of open) if (dist[u] < best) { best = dist[u]; v = u; }
    open.delete(v);
    if (v === dst) break;
    for (const u of nb[v]) {
      if (!inRa(u)) continue;
      const d = dist[v] + len(v, u);
      if (d < dist[u]) { dist[u] = d; prev[u] = v; open.add(u); }
    }
  }
  const path: number[] = [];
  for (let v = dst; v >= 0; v = prev[v]) path.unshift(v);
  const pt = (v: number): Vec3 => ({ x: P[3 * v], y: P[3 * v + 1], z: P[3 * v + 2] });
  const out: Vec3[] = [pt(path[0])];
  // 間隔が spacingMm を越えないように、越える手前の頂点で区切る（越えた頂点で区切ると、辺の長さ（約 2 mm）だけ間隔が広がり、
  // 浮腫が引いた後に三尖弁輪の側（壁が厚い）で隙間が残った）
  let acc = 0;
  for (let i = 1; i < path.length; i++) {
    const step = len(path[i - 1], path[i]);
    if (acc > 0 && acc + step > spacingMm) { out.push(pt(path[i - 1])); acc = 0; }
    acc += step;
    if (i === path.length - 1) out.push(pt(path[i]));
  }
  // IVC の領域の最寄りの頂点
  let iv = -1, bd = Infinity;
  for (let v = ra.vertexStart; v < ra.vertexStart + ra.vertexCount; v++) {
    if (m.regionOfVertex[v] !== REGION_ID.ivc) continue;
    const d = len(v, dst);
    if (d < bd) { bd = d; iv = v; }
  }
  if (iv >= 0) out.push(pt(iv));
  return out;
}
