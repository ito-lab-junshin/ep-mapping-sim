import type { ArrhythmiaId, Vec3 } from '../types';
import type { SimulationEngine } from '../sim/SimulationEngine';
import { ctiLinePoints, pvRingPoints } from '../research/strategies';
import { svcRingPoints } from '../arrhythmia/svc';
import { channelCutPoints } from '../arrhythmia/persistent';
import { PV_NAMES, type PvName } from '../geometry/regions';

/**
 * 通電の目標の点（ガイド付き練習、docs/DESIGN.md §11.3。教育用の補助で実機の機能ではない）。
 * 「LSPV 口の前庭部に当てて一周」のような言葉だけでは場所が分からないので、焼く場所を点線の輪・線として 3D に出す。
 * 点は研究用の「標準の通電」と同じ（strategies.ts・svc.ts・persistent.ts）。
 */

export interface AblationTarget {
  /** 表示名（例：LSPV の輪） */
  label: string;
  /** 焼く場所（この順に並べると線・輪になる） */
  points: Vec3[];
}

/** 病変が目標の点を覆っているとみなす距離 mm（病変の半径に足す余裕。仮定値） */
export const TARGET_COVER_SLACK_MM = 1.5;

/** チュートリアルの手順 id → 目標。症例の設定に合わないときや、目標のない手順は null */
export function ablationTargets(engine: SimulationEngine, scenario: ArrhythmiaId, stepId: string): AblationTarget[] | null {
  const pvRing = (pv: PvName): AblationTarget => ({ label: `${pv} の輪`, points: pvRingPoints(engine, pv) });
  switch (stepId) {
    case 'ablate-lspv': return [pvRing('LSPV')];
    case 'all-pvs': return PV_NAMES.filter((p) => p !== 'LSPV').map(pvRing);
    case 'pvi': return PV_NAMES.map(pvRing);
    case 'cti-line': return scenario.startsWith('afl') ? [{ label: 'CTI の線', points: ctiLinePoints(engine) }] : null;
    case 'svc-isolation': return [{ label: 'SVC の輪', points: svcRingPoints(engine) }];
    case 'roof-driver': return [{ label: '天蓋の channel を横切る線', points: channelCutPoints(engine) }];
    default: return null;
  }
}

/** 各目標の点が病変に覆われているか（病変の中心から半径 + 余裕の中） */
export function coveredFlags(engine: SimulationEngine, points: readonly Vec3[]): boolean[] {
  const P = engine.mesh.positions;
  const lesions = engine.lesions.map((l) => ({ x: P[3 * l.centerVertex], y: P[3 * l.centerVertex + 1], z: P[3 * l.centerVertex + 2], r: l.radiusMm + TARGET_COVER_SLACK_MM }));
  return points.map((p) => lesions.some((l) => (p.x - l.x) ** 2 + (p.y - l.y) ** 2 + (p.z - l.z) ** 2 <= l.r * l.r));
}

/** 進捗：覆われた点の数 / 全部 */
export function targetProgress(engine: SimulationEngine, targets: readonly AblationTarget[]): { done: number; total: number } {
  let done = 0, total = 0;
  for (const t of targets) { const f = coveredFlags(engine, t.points); total += f.length; done += f.filter(Boolean).length; }
  return { done, total };
}
