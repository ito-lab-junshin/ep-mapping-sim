import type { BiatrialModel } from './parametric/atria';
import { loadGltfModel } from './gltf/GltfLoader';
import { parseGltf, writeGlb } from './gltf/gltf';
import type { LabelFile } from './gltf/labels';
import type { ArrhythmiaId, CaseOptions } from '../types';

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

let source: { glb: Uint8Array; labels: LabelFile } | null = null;
let model: BiatrialModel | null = null;
let aflModel: BiatrialModel | null = null;

/** 実形状のモデル。variant 'afl' は右房を拡大した形（AFL の症例） */
export function realAnatomyModel(variant: 'base' | 'afl' = 'base'): BiatrialModel | null {
  if (variant === 'base' || !source) return model;
  return (aflModel ??= loadGltfModel(enlargeRa(source.glb, REAL_AFL_RA.raScale), source.labels, { name: `${REAL_ANATOMY.id}_afl` }).model);
}

/** GLB とラベル JSON から作る（テスト・研究用はファイルを読んで、アプリは fetch して渡す） */
export function setRealAnatomy(glb: ArrayBuffer | Uint8Array, labels: LabelFile): BiatrialModel {
  source = { glb: glb instanceof Uint8Array ? glb : new Uint8Array(glb), labels };
  aflModel = null;
  model = loadGltfModel(glb, labels, { name: REAL_ANATOMY.id }).model;
  return model;
}

/** GLB の RA のメッシュを、重心から scale 倍して中隔側（+x の端）を元の位置に戻す。LA はそのまま */
export function enlargeRa(glb: Uint8Array, scale: number): Uint8Array {
  const prims = parseGltf(glb);
  const meshes = prims.map((p) => {
    const mm = Float32Array.from(p.positions, (x) => x * 1000); // GLB はメートル
    if (p.name === 'RA') {
      const n = mm.length / 3;
      let cx = 0, cy = 0, cz = 0, maxX = -Infinity;
      for (let i = 0; i < n; i++) { cx += mm[3 * i]; cy += mm[3 * i + 1]; cz += mm[3 * i + 2]; maxX = Math.max(maxX, mm[3 * i]); }
      cx /= n; cy /= n; cz /= n;
      const shift = -(scale - 1) * (maxX - cx);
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

/**
 * 実形状で確かめた症例（誘発・標準の通電・根治判定）。通常型 AFL（反時計回り）は右房を拡大した形（REAL_AFL_RA）で使う。
 * それ以外は実形状を選んでもパラメトリックの形で開く：
 *  - 通常型 AFL の時計回り：低位外側 RA からのバーストで誘発されない（推定した Eustachian 稜の領域が小さく、IVC の後ろを回る道が残る）
 *  - AF の SVC トリガー：このデータの SVC の管が短く、SVC のスリーブ・隔離を置けない
 */
export function realAnatomySupports(id: ArrhythmiaId, options: CaseOptions = {}): boolean {
  if (id === 'afl_cti_cw') return false;
  if (id === 'af' && options.afType === 'pvSvc') return false;
  return true;
}
