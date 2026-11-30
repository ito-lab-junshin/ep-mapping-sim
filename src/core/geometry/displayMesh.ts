import type { SurfaceMesh } from '../types';

/**
 * 表示用のなめらかなメッシュ（C-1：見た目だけをリアルにする。電気生理の計算のメッシュは変えない）。
 *  1. 計算用のメッシュの各三角形を 4 分割する（辺の中点を足す）
 *  2. Taubin 平滑化（縮まない平滑化）で角ばりを消す。穴の縁（弁輪・静脈の口）の頂点は、縁に沿った隣どうしだけで
 *     平滑化する（格子の階段状のギザギザを消し、口の形は保つ）
 *  3. 心内膜のような、規則的でないわずかな起伏を法線方向に付ける（決まった乱数で毎回同じ形）
 * 表示用の頂点は、計算用の頂点 a・b の平均（元の頂点は a = b）として色を補間する。
 * カテーテルの位置・点の取得・通電の判定は計算用のメッシュのまま。
 */
export interface DisplayMesh {
  positions: Float32Array;
  indices: Uint32Array;
  /** 表示用の頂点 i の色 = 計算用の頂点 srcA[i] と srcB[i] の平均 */
  srcA: Uint32Array;
  srcB: Uint32Array;
  /** 心房ごとの三角形の範囲（indices の位置と長さ） */
  parts: { chamber: string; indexStart: number; indexCount: number }[];
}

export interface DisplayMeshOptions {
  /** 平滑化の回数（Taubin の 1 往復を 1 回） */
  smoothIterations?: number;
  /** 起伏の大きさ mm（片振幅の上限）。0 で起伏なし */
  bumpMm?: number;
  /** 起伏の波長 mm（おおよそ） */
  bumpWavelengthMm?: number;
  seed?: number;
}

/** 表示の既定（教育用の見た目の調整値。電気生理には影響しない） */
export const DISPLAY_MESH_DEFAULTS: Required<DisplayMeshOptions> = { smoothIterations: 8, bumpMm: 0.18, bumpWavelengthMm: 11, seed: 11 };

/** 決まった乱数（mulberry32） */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** なめらかな 3D の起伏：向きと位相がばらばらな正弦波の和を −1〜1 に正規化 */
export function bumpField(wavelengthMm: number, seed: number, waves = 9): (x: number, y: number, z: number) => number {
  const r = rng(seed);
  const ws = Array.from({ length: waves }, () => {
    const u = r() * 2 - 1, th = r() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    const k = (2 * Math.PI) / (wavelengthMm * (0.7 + 0.6 * r()));
    return { kx: s * Math.cos(th) * k, ky: s * Math.sin(th) * k, kz: u * k, ph: r() * Math.PI * 2 };
  });
  return (x, y, z) => {
    let s = 0;
    for (const w of ws) s += Math.sin(w.kx * x + w.ky * y + w.kz * z + w.ph);
    return Math.max(-1, Math.min(1, (s / waves) * 2.2));
  };
}

export function buildDisplayMesh(mesh: SurfaceMesh, opts: DisplayMeshOptions = {}): DisplayMesh {
  const o = { ...DISPLAY_MESH_DEFAULTS, ...opts };
  const nV = mesh.positions.length / 3;
  const parts = mesh.parts?.length ? mesh.parts : [{ chamber: mesh.chamber, indexStart: 0, indexCount: mesh.indices.length } as const];

  // 1. 4 分割（辺ごとに中点を 1 つ）
  const pos: number[] = Array.from(mesh.positions);
  const srcA: number[] = [], srcB: number[] = [];
  for (let v = 0; v < nV; v++) { srcA.push(v); srcB.push(v); }
  const mid = new Map<number, number>();
  const edgeUse = new Map<number, number>();
  const key = (a: number, b: number) => (a < b ? a * nV + b : b * nV + a);
  const midpoint = (a: number, b: number) => {
    const k = key(a, b);
    let m = mid.get(k);
    if (m === undefined) {
      m = srcA.length;
      pos.push((pos[3 * a] + pos[3 * b]) / 2, (pos[3 * a + 1] + pos[3 * b + 1]) / 2, (pos[3 * a + 2] + pos[3 * b + 2]) / 2);
      srcA.push(a); srcB.push(b);
      mid.set(k, m);
    }
    return m;
  };
  const idx: number[] = [];
  const outParts: DisplayMesh['parts'] = [];
  for (const p of parts) {
    const start = idx.length;
    for (let t = p.indexStart; t < p.indexStart + p.indexCount; t += 3) {
      const a = mesh.indices[t], b = mesh.indices[t + 1], c = mesh.indices[t + 2];
      for (const [x, y] of [[a, b], [b, c], [c, a]]) { const k = key(x, y); edgeUse.set(k, (edgeUse.get(k) ?? 0) + 1); }
      const ab = midpoint(a, b), bc = midpoint(b, c), ca = midpoint(c, a);
      idx.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    }
    outParts.push({ chamber: p.chamber, indexStart: start, indexCount: idx.length - start });
  }
  const n = srcA.length;

  // 穴の縁：1 つの三角形にしか使われない辺の頂点（とその中点）は固定する
  const fixed = new Uint8Array(n);
  for (const [k, c] of edgeUse) {
    if (c !== 1) continue;
    const a = Math.floor(k / nV), b = k % nV;
    fixed[a] = 1; fixed[b] = 1;
    const m = mid.get(k);
    if (m !== undefined) fixed[m] = 1;
  }

  // 隣接（表示用の三角形から）。縁の頂点は、縁の辺（1 つの三角形にしか使われない辺）でつながる隣だけ
  const nb: Set<number>[] = Array.from({ length: n }, () => new Set<number>());
  const dEdge = new Map<number, number>();
  const dKey = (a: number, b: number) => (a < b ? a * n + b : b * n + a);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    nb[a].add(b); nb[a].add(c); nb[b].add(a); nb[b].add(c); nb[c].add(a); nb[c].add(b);
    for (const [x, y] of [[a, b], [b, c], [c, a]]) { const k = dKey(x, y); dEdge.set(k, (dEdge.get(k) ?? 0) + 1); }
  }
  const rimNb: number[][] = Array.from({ length: n }, () => []);
  for (const [k, c] of dEdge) {
    if (c !== 1) continue;
    const a = Math.floor(k / n), b = k % n;
    rimNb[a].push(b); rimNb[b].push(a);
  }
  const nbArr = nb.map((s, v) => (fixed[v] ? Int32Array.from(rimNb[v]) : Int32Array.from(s)));

  // 2. Taubin 平滑化（λ = 0.5、μ = −0.53）
  const P = Float64Array.from(pos);
  const tmp = new Float64Array(P.length);
  const pass = (f: number) => {
    for (let v = 0; v < n; v++) {
      const ns = nbArr[v];
      if (!ns.length) { tmp[3 * v] = P[3 * v]; tmp[3 * v + 1] = P[3 * v + 1]; tmp[3 * v + 2] = P[3 * v + 2]; continue; }
      let x = 0, y = 0, z = 0;
      for (const u of ns) { x += P[3 * u]; y += P[3 * u + 1]; z += P[3 * u + 2]; }
      x /= ns.length; y /= ns.length; z /= ns.length;
      tmp[3 * v] = P[3 * v] + f * (x - P[3 * v]);
      tmp[3 * v + 1] = P[3 * v + 1] + f * (y - P[3 * v + 1]);
      tmp[3 * v + 2] = P[3 * v + 2] + f * (z - P[3 * v + 2]);
    }
    P.set(tmp);
  };
  for (let i = 0; i < o.smoothIterations; i++) { pass(0.5); pass(-0.53); }
  // 縁はもう少しなめらかに（縁の上だけを追加で平滑化）
  const interior = Uint8Array.from(fixed, (f) => (f ? 0 : 1));
  const rimPass = (f: number) => {
    for (let v = 0; v < n; v++) {
      const ns = nbArr[v];
      if (interior[v] || ns.length < 2) { tmp[3 * v] = P[3 * v]; tmp[3 * v + 1] = P[3 * v + 1]; tmp[3 * v + 2] = P[3 * v + 2]; continue; }
      let x = 0, y = 0, z = 0;
      for (const u of ns) { x += P[3 * u]; y += P[3 * u + 1]; z += P[3 * u + 2]; }
      x /= ns.length; y /= ns.length; z /= ns.length;
      tmp[3 * v] = P[3 * v] + f * (x - P[3 * v]); tmp[3 * v + 1] = P[3 * v + 1] + f * (y - P[3 * v + 1]); tmp[3 * v + 2] = P[3 * v + 2] + f * (z - P[3 * v + 2]);
    }
    P.set(tmp);
  };
  for (let i = 0; i < 2 * o.smoothIterations; i++) { rimPass(0.5); rimPass(-0.53); }

  // 3. 法線方向の起伏（縁は動かさない。縁の近くは小さく）
  if (o.bumpMm > 0) {
    const normals = vertexNormals(P, idx, n);
    const field = bumpField(o.bumpWavelengthMm, o.seed);
    for (let v = 0; v < n; v++) {
      if (fixed[v]) continue;
      const nearRim = nbArr[v].some((u) => fixed[u]) ? 0.4 : 1;
      const h = o.bumpMm * nearRim * field(P[3 * v], P[3 * v + 1], P[3 * v + 2]);
      P[3 * v] += normals[3 * v] * h; P[3 * v + 1] += normals[3 * v + 1] * h; P[3 * v + 2] += normals[3 * v + 2] * h;
    }
  }

  return {
    positions: Float32Array.from(P), indices: Uint32Array.from(idx),
    srcA: Uint32Array.from(srcA), srcB: Uint32Array.from(srcB), parts: outParts,
  };
}

/** 計算用のメッシュをそのまま使う表示（「表面：シンプル」）：表示用の頂点 = 計算用の頂点 */
export function identityDisplayMesh(mesh: SurfaceMesh): DisplayMesh {
  const n = mesh.positions.length / 3;
  const src = Uint32Array.from({ length: n }, (_, i) => i);
  const parts = mesh.parts?.length ? mesh.parts : [{ chamber: mesh.chamber, indexStart: 0, indexCount: mesh.indices.length }];
  return { positions: mesh.positions, indices: mesh.indices, srcA: src, srcB: src, parts: parts.map((p) => ({ chamber: p.chamber, indexStart: p.indexStart, indexCount: p.indexCount })) };
}

/** 頂点法線（面積で重みづけ） */
export function vertexNormals(P: ArrayLike<number>, idx: ArrayLike<number>, n: number): Float64Array {
  const N = new Float64Array(3 * n);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const ux = P[3 * b] - P[3 * a], uy = P[3 * b + 1] - P[3 * a + 1], uz = P[3 * b + 2] - P[3 * a + 2];
    const vx = P[3 * c] - P[3 * a], vy = P[3 * c + 1] - P[3 * a + 1], vz = P[3 * c + 2] - P[3 * a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const v of [a, b, c]) { N[3 * v] += nx; N[3 * v + 1] += ny; N[3 * v + 2] += nz; }
  }
  for (let v = 0; v < n; v++) {
    const l = Math.hypot(N[3 * v], N[3 * v + 1], N[3 * v + 2]) || 1;
    N[3 * v] /= l; N[3 * v + 1] /= l; N[3 * v + 2] /= l;
  }
  return N;
}

/** 収集モード：計算用の頂点がすべて収集済みの、表示用の三角形だけを返す（part の範囲） */
export function displayRevealedIndices(dm: DisplayMesh, revealed: Uint8Array, part: { indexStart: number; indexCount: number }): Uint32Array {
  const out: number[] = [];
  const ok = (v: number) => revealed[dm.srcA[v]] && revealed[dm.srcB[v]];
  for (let t = part.indexStart; t < part.indexStart + part.indexCount; t += 3) {
    const a = dm.indices[t], b = dm.indices[t + 1], c = dm.indices[t + 2];
    if (ok(a) && ok(b) && ok(c)) out.push(a, b, c);
  }
  return Uint32Array.from(out);
}
