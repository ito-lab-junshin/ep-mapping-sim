import { useEffect, useMemo, useRef, type ElementRef } from 'react';
import { useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { useSim } from '../state/store';
import { VIEW_PRESETS, type ViewPresetName } from '../state/viewPresets';

const TARGET: [number, number, number] = [2, 0, -2];

/**
 * 視点の操作（OrbitControls）と、視点のプリセット（AP・PA・LAO・RAO・LL・RL・上）・拡大縮小の要求に応じたカメラの移動。
 * プリセットは注視点からの距離を保ったまま向きだけ変える。
 * カテーテルを選んでいても視点は回せる：心房の上のドラッグ・ホイールはカテーテルの操作（ChamberMesh が OrbitControls に届く前に止める）、
 * 背景のドラッグは回転、背景のホイールは拡大縮小、右ドラッグは平行移動。ボタン（＋／−）でも拡大縮小できる
 */
export function ViewControls({ enabled, fixed }: { enabled: boolean; fixed?: ViewPresetName }) {
  const ref = useRef<ElementRef<typeof OrbitControls>>(null);
  const camera = useThree((s) => s.camera);
  const requested = useSim((s) => s.viewPreset);
  // fixed が指定されたビュー（2 面表示の 2 枚目）は、画面の視点ボタンには従わず、最初にその向きを向く
  const fixedPreset = useMemo(() => (fixed ? { name: fixed } : null), [fixed]);
  const preset = fixedPreset ?? requested;
  const zoom = useSim((s) => s.viewZoom);
  useEffect(() => {
    const c = ref.current;
    if (!zoom || !c || fixed) return;
    const d = camera.position.clone().sub(c.target);
    const len = Math.min(400, Math.max(40, d.length() / zoom.factor));
    camera.position.copy(c.target).addScaledVector(d.normalize(), len);
    c.update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom]);
  useEffect(() => {
    const c = ref.current;
    if (!preset || !c) return;
    const d = camera.position.distanceTo(c.target);
    const [x, y, z] = VIEW_PRESETS[preset.name].dir;
    const n = Math.hypot(x, y, z);
    camera.position.set(c.target.x + (x / n) * d, c.target.y + (y / n) * d, c.target.z + (z / n) * d);
    camera.up.set(0, 1, 0);
    camera.lookAt(c.target);
    c.update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, camera]);
  // enabled=false は 2 面目など視点を固定するときだけ。カテーテルの選択中でも回転・拡大縮小はできる
  return <OrbitControls ref={ref} enableDamping target={TARGET} enableRotate={enabled} enableZoom={enabled} enablePan={enabled} />;
}
