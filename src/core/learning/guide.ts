import type { TutorialContext, TutorialStep, TutorialTarget } from './tutorials';
import { ablationTargets, targetProgress } from './targets';

/**
 * ガイド付き練習（docs/DESIGN.md §11.3）：チュートリアルの各手順に「操作の 1 行」「光らせる操作」「進捗」を添える。
 * 医師の指示（アーティファクトの doctor.js）は何をするかを言うが、どの機器をどう動かしてどのボタンを押すかは言わないため、
 * 学習者が画面の操作に翻訳できるように、ここで機器名＋動作＋ボタン名の形にする。
 */

/** 光らせる操作の印（UI の data-spot と同じ文字列。UI にない印は無視される） */
export type SpotId =
  | 'scenario.select' | 'scenario.start'
  | 'geometry.mode' | 'geometry.truth'
  | 'catheter.ABL' | 'catheter.CIRC' | 'catheter.HIS' | 'catheter.MULTI' | 'catheter.HALO'
  | 'map.type' | 'map.acquire' | 'map.auto'
  | 'ablation.energy' | 'ablation.power' | 'ablation.start' | 'ablation.wait' | 'ablation.adenosine' | 'ablation.pfa' | 'ablation.pv'
  | 'stim.kind' | 'stim.site' | 'stim.start' | 'stim.parahis' | 'stim.entrain'
  | 'cure.check'
  | 'goals.direction' | 'goals.site'
  | 'view.3d' | 'view.egm'
  /** 「確認した」などの、手順を終えるボタン */
  | 'confirm';

/** 進捗（進捗バーに出す。value / target、unit は表示用） */
export interface GuideProgress { label: string; value: number; target: number; unit?: string }

export interface StepGuide {
  /** 操作の 1 行：機器名＋動作＋ボタン名（例：「ABL を選び、3D で RA の壁をドラッグ → 被覆率 70 % まで」） */
  action: string;
  /** 光らせる操作 */
  spots: SpotId[];
  /** 進捗（あれば進捗バーを出す） */
  progress?(ctx: TutorialContext): GuideProgress | null;
  /** この手順に入ったとき、形を作る補助（壁の目安の線）を自動で出す */
  wallHint?: boolean;
  /** この手順に入ったとき、このカテーテルを選んだ状態にする（カテーテルの id。学習者が「どれを持つか」で迷わないように） */
  catheter?: 'abl' | 'circ' | 'his' | 'ms' | 'halo';
  /** この手順に入ったとき、3D の視点をこのプリセットに向ける（src/state/viewPresets.ts の名前） */
  view?: 'AP' | 'PA' | 'LAO' | 'RAO' | 'LL' | 'RL' | 'SUP';
}

/** 操作欄ごとの既定の 1 行（手順に guide がないとき） */
const DEFAULT_BY_TARGET: Record<TutorialTarget, StepGuide> = {
  scenario: { action: '「不整脈」の選択肢で症例を選び、「この症例で始める」を押す', spots: ['scenario.select', 'scenario.start'] },
  geometry: { action: 'ジオメトリーの欄で「新しいマップを作る（収集を始める）」を押し、カテーテルで壁をなぞる', spots: ['geometry.mode'], wallHint: true },
  catheters: { action: 'カテーテル欄でカテーテルを選び、3D 上でドラッグして置く（ホイールで押し込み）', spots: ['view.3d'] },
  map: { action: 'マップ欄の「表示モード」を選び、「取得」で点を取る', spots: ['map.type', 'map.acquire'] },
  ablation: { action: '通電欄で「エネルギー」を選び、ABL を当てて「通電開始」', spots: ['ablation.energy', 'ablation.start'] },
  stimulation: { action: '刺激欄で「方法」「部位」を選び、「刺激を開始」', spots: ['stim.kind', 'stim.site', 'stim.start'] },
  cure: { action: '根治判定の「根治を判定」を押す', spots: ['cure.check'] },
  goals: { action: 'EGM と 3D を見て、ゴール一覧の設問に答える（または「確認した」）', spots: ['view.egm'] },
};

/** 手順のガイド（手順に書かれたものが優先。なければ操作欄の既定） */
export function guideOf(step: TutorialStep): StepGuide {
  const base = DEFAULT_BY_TARGET[step.target];
  const g = step.guide ?? {};
  const spots = [...(g.spots ?? base.spots)];
  if (step.confirmLabel && !spots.includes('scenario.start') && !spots.includes('confirm')) spots.push('confirm');
  return { ...base, ...g, spots };
}

/** 被覆率の進捗 */
export const coverageProgress = (chamber: 'LA' | 'RA') => (c: TutorialContext): GuideProgress => ({
  label: `${chamber} の被覆率`, value: Math.round(c.ui.coveragePct[chamber]), target: c.ui.coverageTargetPct, unit: '%',
});

/** 取得点の数の進捗 */
export const pointsProgress = (target: number) => (c: TutorialContext): GuideProgress => ({
  label: '取得点', value: Math.min(target, c.points.length), target, unit: '点',
});

/** 通電の目標の点（3D の点線）のうち、病変で覆った数の進捗 */
export const targetsProgress = (stepId: string, label: string) => (c: TutorialContext): GuideProgress | null => {
  const t = ablationTargets(c.engine, c.ui.arrhythmia, stepId);
  if (!t) return null;
  const p = targetProgress(c.engine, t);
  return { label, value: p.done, target: p.total, unit: '点' };
};

/** 進捗の割合 0..1 */
export function progressRatio(p: GuideProgress): number {
  return p.target > 0 ? Math.max(0, Math.min(1, p.value / p.target)) : 0;
}
