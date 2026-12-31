import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import type { SimulationEngine } from '../core/sim/SimulationEngine';
import type { SystemTheme } from '../systems';
import { useSim } from '../state/store';
import { TUTORIALS } from '../core/learning/tutorials';
import { ablationTargets, coveredFlags } from '../core/learning/targets';

/**
 * 通電の目標の点線（ガイド付き練習、教育用の補助。実機の機能ではない）。
 * チュートリアルの通電の手順で、焼く場所（PV の輪・CTI の線・SVC の輪・天蓋の線）を小さな球の列で出す。
 * 病変で覆った点は小さく暗くなり、残りが黄色く残る。「目標の点線を表示」で消せる。
 */
export function TargetMarkers({ engine, theme }: { engine: SimulationEngine; theme: SystemTheme }) {
  const on = useSim((s) => s.guided && s.targetHint);
  const arrhythmia = useSim((s) => s.arrhythmia);
  const step = useSim((s) => s.tutorialStep);
  const tutorialId = useSim((s) => s.tutorialId);
  const stepId = step === null ? null : (TUTORIALS.find((t) => t.id === tutorialId) ?? TUTORIALS[0]).steps[step]?.id ?? null;
  const targets = useMemo(() => (on && stepId ? ablationTargets(engine, arrhythmia, stepId) : null), [on, stepId, engine, arrhythmia]);
  const points = useMemo(() => targets?.flatMap((t) => t.points) ?? [], [targets]);
  const [covered, setCovered] = useState<boolean[]>([]);
  useEffect(() => {
    if (!points.length) { setCovered([]); return; }
    const update = () => setCovered(coveredFlags(engine, points));
    update();
    const id = setInterval(update, 700);
    return () => clearInterval(id);
  }, [points, engine]);
  // 控えめに：小さく・半透明・少し白を混ぜた色（目立ちすぎると地図より目印を見てしまう。先生の指摘）
  const todo = useMemo(() => new THREE.Color(theme.colors.accent).lerp(new THREE.Color('#ffffff'), 0.35), [theme]);
  if (!points.length) return null;
  return (
    <group>
      {points.map((p, i) => covered[i] ? null : (
        <mesh key={i} position={[p.x, p.y, p.z]} raycast={() => null} renderOrder={3}>
          <sphereGeometry args={[0.45, 10, 10]} />
          {/* 残っている点は壁を透かして見せる（裏側の点が「どこにあるか分からない」とならないように。教育用の補助） */}
          <meshBasicMaterial color={todo} transparent opacity={0.38} depthWrite={false} depthTest={false} />
        </mesh>
      ))}
    </group>
  );
}
