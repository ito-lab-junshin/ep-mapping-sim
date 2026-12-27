import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { SimulationEngine } from '../core/sim/SimulationEngine';
import { catheterGroup } from '../core/catheter/catalog';
import type { SystemTheme } from '../systems';
import { useSim } from '../state/store';
import { catheterAvailable } from '../state/engine';

/**
 * カテーテル電極を小球で示す。接触している電極は不透明、非接触は半透明。
 * 選択中のカテーテルは少し大きく描く。
 */
export function CatheterMarkers({ engine, theme }: { engine: SimulationEngine; theme: SystemTheme }) {
  useSim((s) => s.placementTick);
  const active = useSim((s) => s.activeCatheter);
  const specs = engine.specs.filter((s) => s.catheter.source === 'mesh' && catheterAvailable(s, theme));
  const refs = useRef<Record<string, THREE.Mesh | null>>({});

  useFrame(() => {
    for (const spec of specs) {
      const cath = spec.catheter;
      cath.electrodes.forEach((e, i) => {
        const m = refs.current[`${cath.id}-${i}`];
        if (!m) return;
        m.visible = cath.placed;
        m.position.set(e.position.x, e.position.y, e.position.z);
        (m.material as THREE.MeshStandardMaterial).opacity = e.contactVertex >= 0 ? 1 : 0.4;
      });
    }
  });

  return (
    <group>
      {specs.map(({ catheter: cath }) => <CatheterShaft key={`shaft-${cath.id}`} cath={cath} />)}
      {specs.flatMap(({ catheter: cath }) => cath.electrodes.map((_, i) => {
        const c = theme.colors.egmTrace[catheterGroup(cath.kind)];
        const r = (i === 0 && cath.kind === 'ablation_tip' ? 1.4 : 0.8) * (active === cath.id ? 1.35 : 1);
        return (
          <mesh key={`${engine.mesh.parts?.[0].vertexCount}-${cath.id}-${i}`} ref={(m) => { refs.current[`${cath.id}-${i}`] = m; }} renderOrder={3}>
            <sphereGeometry args={[r, 12, 12]} />
            <meshStandardMaterial color={c} emissive={c} emissiveIntensity={0.45} transparent depthTest={false} />
          </mesh>
        );
      }))}
    </group>
  );
}

/** 軸を描くカテーテル：電極を順につないだ管。多極スプライン・グリッド・バルーン・バスケットは描かない */
const SHAFT_KINDS = new Set(['cs_decapolar', 'his_quadripolar', 'rv_quadripolar', 'hra_quadripolar', 'halo_20', 'circular_mapping', 'ablation_tip']);
const RING_KINDS = new Set(['halo_20', 'circular_mapping']);
const TAIL_MM = 22;      // 近位側へ伸ばす軸の長さ（見た目だけ）
const SHAFT_R = 0.55;    // 軸の半径 mm（7 Fr 相当 ≒ 1.2 mm 径）

/**
 * カテーテルの軸（見た目だけ、計算には関係しない）。電極位置が変わったときだけ管を作り直す。
 * 軸の色は明るい灰色で、電極は CatheterMarkers の小球がそのまま乗る。
 */
function CatheterShaft({ cath }: { cath: SimulationEngine['specs'][number]['catheter'] }) {
  const ref = useRef<THREE.Mesh>(null);
  const sig = useRef('');
  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    const ok = SHAFT_KINDS.has(cath.kind) && cath.placed && cath.electrodes.length >= 2;
    m.visible = ok;
    if (!ok) return;
    const e = cath.electrodes;
    const first = e[0].position, last = e[e.length - 1].position;
    const key = `${first.x.toFixed(2)},${first.y.toFixed(2)},${first.z.toFixed(2)}|${last.x.toFixed(2)},${last.y.toFixed(2)},${last.z.toFixed(2)}|${e.length}`;
    if (key === sig.current) return;
    sig.current = key;
    const pts = e.map((x) => new THREE.Vector3(x.position.x, x.position.y, x.position.z));
    if (!RING_KINDS.has(cath.kind)) {
      const dir = pts[pts.length - 1].clone().sub(pts[Math.max(0, pts.length - 2)]).normalize();
      pts.push(pts[pts.length - 1].clone().addScaledVector(dir, TAIL_MM));
    }
    const curve = new THREE.CatmullRomCurve3(pts, RING_KINDS.has(cath.kind), 'centripetal', 0.5);
    const g = new THREE.TubeGeometry(curve, Math.max(16, pts.length * 6), SHAFT_R, 8, RING_KINDS.has(cath.kind));
    m.geometry.dispose();
    m.geometry = g;
  });
  return (
    <mesh ref={ref} renderOrder={2} visible={false}>
      <bufferGeometry />
      <meshStandardMaterial color="#d9dbe0" emissive="#6a6c70" emissiveIntensity={0.25} roughness={0.5} transparent opacity={0.95} depthTest={false} />
    </mesh>
  );
}
