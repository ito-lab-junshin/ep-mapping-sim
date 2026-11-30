import type { Vec3 } from '../../types';
import { buildNeighbors } from '../buildNeighbors';
import { pca } from './meshTopology';

/**
 * PV の付け根の推定（実形状用）：各 PV の口の縁から、表面に沿った距離（測地距離、メッシュの辺でたどる Dijkstra）を測る。
 *  - 各頂点は、測地距離が最も短い PV に属する（PV どうしの境目は、口の縁から等距離の線）
 *  - 付け根（ostium）：口の縁から距離 t の帯（幅 2 mm）の広がり（帯の点の重心からの平均距離）が、
 *    口の半径の flare 倍を超えた最初の t。管がまっすぐでも曲がっていても、太さが急に増える所で決まる
 * パラメトリックの形（まっすぐな管）では、軸からの距離で決める従来の推定とほぼ同じ結果になる。
 */
export interface PvRim { name: string; vertices: number[]; radius: number }
export interface PvGeodesic {
  /** 頂点ごとの所属（rims の番号、−1 = どの PV からも遠い） */
  owner: Int8Array;
  /** 頂点ごとの、所属する PV の口の縁からの測地距離 mm */
  dist: Float32Array;
  /** PV ごとの付け根の深さ mm（口の縁からの測地距離） */
  ostiumDepth: number[];
  /** PV ごとの付け根の帯の重心 */
  ostiumCenter: Vec3[];
}

/** flare：付け根とみなす帯の広がり（口の半径の倍）。maxOstiumMm：付け根の深さの上限（太さが増えない長い管でも、天蓋などへ広がらないように）。仮定値 */
export const PV_GEODESIC = { flare: 1.45, bandMm: 2, maxMm: 60, maxOstiumMm: 20 };

export function pvGeodesic(positions: ArrayLike<number>, indices: ArrayLike<number>, laVertices: number[], rims: PvRim[]): PvGeodesic {
  const n = positions.length / 3;
  const inLa = new Uint8Array(n);
  for (const v of laVertices) inLa[v] = 1;
  const nb = buildNeighbors(n, indices as Uint32Array);
  const pt = (v: number): Vec3 => ({ x: positions[3 * v], y: positions[3 * v + 1], z: positions[3 * v + 2] });
  const len = (a: number, b: number) => Math.hypot(positions[3 * a] - positions[3 * b], positions[3 * a + 1] - positions[3 * b + 1], positions[3 * a + 2] - positions[3 * b + 2]);
  const per = rims.map((rim) => {
    const d = new Float32Array(n).fill(Infinity);
    // 単純な二分ヒープの Dijkstra
    const heap: [number, number][] = [];
    const push = (x: [number, number]) => { heap.push(x); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    for (const v of rim.vertices) { d[v] = 0; push([0, v]); }
    while (heap.length) {
      const [dv, v] = pop();
      if (dv > d[v] || dv > PV_GEODESIC.maxMm) continue;
      for (const u of nb[v]) {
        if (!inLa[u]) continue;
        const nd = dv + len(v, u);
        if (nd < d[u]) { d[u] = nd; push([nd, u]); }
      }
    }
    return d;
  });
  const owner = new Int8Array(n).fill(-1);
  const dist = new Float32Array(n).fill(Infinity);
  for (const v of laVertices) {
    per.forEach((d, k) => { if (d[v] < dist[v]) { dist[v] = d[v]; owner[v] = k; } });
  }
  const ostiumDepth: number[] = [], ostiumCenter: Vec3[] = [];
  rims.forEach((rim, k) => {
    let found = PV_GEODESIC.maxOstiumMm, center = pca(rim.vertices.map(pt)).center;
    for (let t = 1; t <= PV_GEODESIC.maxOstiumMm; t += 1) {
      if (t === PV_GEODESIC.maxOstiumMm) { found = t; break; }
      const band: Vec3[] = [];
      for (const v of laVertices) if (owner[v] === k && dist[v] >= t && dist[v] < t + PV_GEODESIC.bandMm) band.push(pt(v));
      if (band.length < 4) { found = t; break; }
      const c = pca(band).center;
      const spread = band.reduce((s, p) => s + Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z), 0) / band.length;
      center = c;
      if (spread > rim.radius * PV_GEODESIC.flare) { found = t; break; }
    }
    ostiumDepth.push(found);
    ostiumCenter.push(center);
  });
  return { owner, dist, ostiumDepth, ostiumCenter };
}
