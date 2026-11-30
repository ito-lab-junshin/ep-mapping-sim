import type { BiatrialModel } from './parametric/atria';
import { loadGltfModel } from './gltf/GltfLoader';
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

let model: BiatrialModel | null = null;

export function realAnatomyModel(): BiatrialModel | null { return model; }

/** GLB とラベル JSON から作る（テスト・研究用はファイルを読んで、アプリは fetch して渡す） */
export function setRealAnatomy(glb: ArrayBuffer | Uint8Array, labels: LabelFile): BiatrialModel {
  model = loadGltfModel(glb, labels, { name: REAL_ANATOMY.id }).model;
  return model;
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
 * 実形状で確かめた症例（誘発・標準の通電・根治判定）。それ以外は実形状を選んでもパラメトリックの形で開く：
 *  - 通常型 AFL（2 型）：健康成人の右房（拡大していない、CTI 約 16 mm）では粗動が続かない
 *  - AF の SVC トリガー：このデータの SVC の管が短く、SVC のスリーブ・隔離を置けない
 */
export function realAnatomySupports(id: ArrhythmiaId, options: CaseOptions = {}): boolean {
  if (id === 'afl_cti' || id === 'afl_cti_cw') return false;
  if (id === 'af' && options.afType === 'pvSvc') return false;
  return true;
}
