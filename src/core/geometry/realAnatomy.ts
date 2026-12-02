import type { BiatrialModel } from './parametric/atria';
import { loadGltfModel } from './gltf/GltfLoader';
import { parseGltf, writeGlb } from './gltf/gltf';
import type { LabelFile } from './gltf/labels';
import type { CaseOptions } from '../types';

/**
 * 実形状の解剖モデル（解剖をリアルにする計画の A）。公開データから作った GLB とラベル JSON（public/models）を読み込む。
 * 出典・ライセンス・加工は docs/ASSETS.md。どの症例にも同じ形を使う（寸法セットは使わない）。
 */
export const REAL_ANATOMY = {
  id: 'ct_average',
  label: '実形状（CT・健康成人 20 例の平均の形）',
  files: { glb: 'models/ct_average.glb', labels: 'models/ct_average.labels.json' },
  attribution: 'Rodero C ら、PLoS Comput Biol 2021;17:e1008851。データ：Virtual cohort of extreme and average four-chamber heart meshes from statistical shape model（Zenodo、doi:10.5281/zenodo.4593739、CC BY 4.0）の average.vtk から心房の内腔の表面を作成（加工あり）',
};

/**
 * AFL の症例の実形状：右房を拡大した形（パラメトリックの aflRemodeled＝拡大した右房に相当）。
 * 右房の頂点を右房の重心から raScale 倍し、中隔側の面が元の位置に残るよう右（−x）へずらす（LA と重ならない）。仮定値（教育用近似）
 */
export const REAL_AFL_RA = { raScale: 1.35 };

/**
 * SVC トリガーの AF の症例の実形状：このデータの SVC は心房のすぐ上で切られていて（領域の長さ 約 6 mm）、トリガーを置く遠位と
 * 隔離の輪を置く接合部を分けられない。SVC の口から管を extendMm 延ばす（合計 約 20 mm。パラメトリックの afRemodeled の SVC と同じ長さ）。仮定値
 */
export const REAL_SVC_EXTENSION = { extendMm: 16, stepMm: 2 };

/**
 * 持続性 AF の症例の実形状：左房を拡大した形（パラメトリックの afRemodeled＝拡大した左房に相当）。
 * このデータは健康成人の平均の形で左房が小さく、天蓋の低電位領域（中心から 15.5 mm）の外縁が上の PV の前庭部にかかり、
 * PVI の輪だけで旋回が止まった。左房を laScale 倍すると、天蓋の中心から PV までが離れる（実形状のチュートリアルの通し確認で発見）。仮定値（教育用近似）
 */
export const REAL_PERSISTENT_LA = { laScale: 1.3 };

let source: { glb: Uint8Array; labels: LabelFile } | null = null;
let model: BiatrialModel | null = null;
let aflModel: BiatrialModel | null = null;
let svcModel: BiatrialModel | null = null;
let laModel: BiatrialModel | null = null;

/** 実形状の型：base = 元の形、afl = 右房を拡大（AFL）、svc = SVC を延ばす（SVC トリガーの AF）、la = 左房を拡大（持続性 AF） */
export type RealAnatomyVariant = 'base' | 'afl' | 'svc' | 'la';

/** 実形状のモデル。variant は RealAnatomyVariant */
export function realAnatomyModel(variant: RealAnatomyVariant = 'base'): BiatrialModel | null {
  if (variant === 'base' || !source) return model;
  if (variant === 'la') return (laModel ??= loadGltfModel(enlargeLa(source.glb, REAL_PERSISTENT_LA.laScale), source.labels, { name: `${REAL_ANATOMY.id}_la` }).model);
  if (variant === 'svc') return (svcModel ??= loadGltfModel(extendSvc(source.glb, REAL_SVC_EXTENSION.extendMm, REAL_SVC_EXTENSION.stepMm), source.labels, { name: `${REAL_ANATOMY.id}_svc` }).model);
  return (aflModel ??= loadGltfModel(enlargeRa(source.glb, REAL_AFL_RA.raScale), source.labels, { name: `${REAL_ANATOMY.id}_afl` }).model);
}

/** GLB とラベル JSON から作る（テスト・研究用はファイルを読んで、アプリは fetch して渡す） */
export function setRealAnatomy(glb: ArrayBuffer | Uint8Array, labels: LabelFile): BiatrialModel {
  source = { glb: glb instanceof Uint8Array ? glb : new Uint8Array(glb), labels };
  aflModel = null;
  svcModel = null;
  laModel = null;
  model = loadGltfModel(glb, labels, { name: REAL_ANATOMY.id }).model;
  return model;
}

/** GLB の RA のメッシュを、重心から scale 倍して中隔側（+x の端）を元の位置に戻す。LA はそのまま */
export function enlargeRa(glb: Uint8Array, scale: number): Uint8Array {
  return enlargeChamber(glb, 'RA', scale);
}

/** GLB の LA のメッシュを、重心から scale 倍して中隔側（−x の端）を元の位置に戻す。RA はそのまま */
export function enlargeLa(glb: Uint8Array, scale: number): Uint8Array {
  return enlargeChamber(glb, 'LA', scale);
}

function enlargeChamber(glb: Uint8Array, chamber: 'LA' | 'RA', scale: number): Uint8Array {
  const prims = parseGltf(glb);
  const meshes = prims.map((p) => {
    const mm = Float32Array.from(p.positions, (x) => x * 1000); // GLB はメートル
    if (p.name === chamber) {
      const n = mm.length / 3;
      let cx = 0, cy = 0, cz = 0, maxX = -Infinity, minX = Infinity;
      for (let i = 0; i < n; i++) { cx += mm[3 * i]; cy += mm[3 * i + 1]; cz += mm[3 * i + 2]; maxX = Math.max(maxX, mm[3 * i]); minX = Math.min(minX, mm[3 * i]); }
      cx /= n; cy /= n; cz /= n;
      // 中隔側の面（RA は +x の端、LA は −x の端）が元の位置に残るようにずらす
      const shift = chamber === 'RA' ? -(scale - 1) * (maxX - cx) : (scale - 1) * (cx - minX);
      for (let i = 0; i < n; i++) {
        mm[3 * i] = cx + (mm[3 * i] - cx) * scale + shift;
        mm[3 * i + 1] = cy + (mm[3 * i + 1] - cy) * scale;
        mm[3 * i + 2] = cz + (mm[3 * i + 2] - cz) * scale;
      }
    }
    return { name: p.name, positionsMm: mm, indices: p.indices };
  });
  return writeGlb(meshes);
}

/** アプリ：public/models から読み込む（一度だけ） */
export async function loadRealAnatomy(baseUrl: string): Promise<BiatrialModel> {
  if (model) return model;
  const [g, l] = await Promise.all([
    fetch(baseUrl + REAL_ANATOMY.files.glb).then((r) => { if (!r.ok) throw new Error(`実形状のモデルを読み込めません（${r.status}）`); return r.arrayBuffer(); }),
    fetch(baseUrl + REAL_ANATOMY.files.labels).then((r) => r.json() as Promise<LabelFile>),
  ]);
  return setRealAnatomy(g, l);
}

/** 症例に使う実形状の型：AFL は右房を拡大した形、SVC トリガーの AF は SVC を延ばした形、持続性 AF は左房を拡大した形、ほかは元の形 */
export function realAnatomyVariant(anatomy: string, options: CaseOptions = {}): RealAnatomyVariant {
  if (anatomy === 'aflRemodeled') return 'afl';
  if (options.afType === 'pvSvc') return 'svc';
  if (options.afType === 'persistent') return 'la';
  return 'base';
}

/**
 * GLB の RA のメッシュの SVC の口（最も頭側の開口）から、口の形のまま管を軸の向きに extendMm 延ばす（stepMm ごとの輪）。
 * 新しい三角形の向きは、口の縁の三角形と揃える。LA と RA のほかの部分はそのまま
 */
export function extendSvc(glb: Uint8Array, extendMm: number, stepMm: number): Uint8Array {
  const prims = parseGltf(glb);
  const meshes = prims.map((p) => {
    let mm = Float32Array.from(p.positions, (x) => x * 1000);
    let idx = p.indices;
    if (p.name === 'RA') {
      const n = mm.length / 3;
      // 縁の辺（1 つの三角形にしか使われない辺）を、三角形の中の向きのまま集める
      const count = new Map<string, number>(), dir = new Map<string, [number, number]>();
      for (let t = 0; t < idx.length; t += 3) for (const [a, b] of [[idx[t], idx[t + 1]], [idx[t + 1], idx[t + 2]], [idx[t + 2], idx[t]]]) {
        const k = a < b ? `${a},${b}` : `${b},${a}`;
        count.set(k, (count.get(k) ?? 0) + 1); dir.set(k, [a, b]);
      }
      const edges = [...count.entries()].filter(([, c]) => c === 1).map(([k]) => dir.get(k)!);
      // 縁を輪に分け、重心が最も頭側（+y）の輪を SVC とする
      const adj = new Map<number, number[]>();
      for (const [a, b] of edges) { (adj.get(a) ?? adj.set(a, []).get(a)!).push(b); (adj.get(b) ?? adj.set(b, []).get(b)!).push(a); }
      const seen = new Set<number>(), loops: number[][] = [];
      for (const v of adj.keys()) {
        if (seen.has(v)) continue;
        const stack = [v], comp: number[] = [];
        while (stack.length) { const x = stack.pop()!; if (seen.has(x)) continue; seen.add(x); comp.push(x); stack.push(...adj.get(x)!); }
        loops.push(comp);
      }
      const centroid = (vs: number[]) => { let x = 0, y = 0, z = 0; for (const v of vs) { x += mm[3 * v]; y += mm[3 * v + 1]; z += mm[3 * v + 2]; } return { x: x / vs.length, y: y / vs.length, z: z / vs.length }; };
      const svcLoop = loops.reduce((a, b) => (centroid(b).y > centroid(a).y ? b : a));
      const inLoop = new Set(svcLoop);
      const c = centroid(svcLoop), raC = centroid(Array.from({ length: n }, (_, i) => i));
      let ax = { x: c.x - raC.x, y: c.y - raC.y, z: c.z - raC.z };
      const l = Math.hypot(ax.x, ax.y, ax.z); ax = { x: ax.x / l, y: ax.y / l, z: ax.z / l };
      const steps = Math.max(1, Math.round(extendMm / stepMm));
      const loopEdges = edges.filter(([a, b]) => inLoop.has(a) && inLoop.has(b));
      const newPos: number[] = Array.from(mm), newIdx: number[] = Array.from(idx);
      let prev = new Map<number, number>(svcLoop.map((v) => [v, v]));
      for (let k = 1; k <= steps; k++) {
        const cur = new Map<number, number>();
        for (const v of svcLoop) {
          cur.set(v, newPos.length / 3);
          newPos.push(mm[3 * v] + ax.x * stepMm * k, mm[3 * v + 1] + ax.y * stepMm * k, mm[3 * v + 2] + ax.z * stepMm * k);
        }
        // 縁の辺 (a, b) は既存の三角形で a → b。新しい四角形は b → a の向きで（向きを揃える）
        for (const [a, b] of loopEdges) {
          const a0 = prev.get(a)!, b0 = prev.get(b)!, a1 = cur.get(a)!, b1 = cur.get(b)!;
          newIdx.push(b0, a0, a1, b0, a1, b1);
        }
        prev = cur;
      }
      mm = Float32Array.from(newPos); idx = Uint32Array.from(newIdx);
    }
    return { name: p.name, positionsMm: mm, indices: idx };
  });
  return writeGlb(meshes);
}
