import { Canvas, useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { ChamberMesh } from './ChamberMesh';
import { CatheterMarkers } from './CatheterMarkers';
import { PointMarkers } from './PointMarkers';
import { AblationDevices } from './AblationDevices';
import { INITIAL_CAMERA, ViewControls } from './ViewControls';
import { TargetMarkers } from './TargetMarkers';
import { FullscreenButton } from '../ui/FullscreenButton';
import { GapMarkers } from './GapMarkers';
import { VIEW_PRESETS, VIEW_PRESET_NAMES, type ViewPresetName } from '../state/viewPresets';
import { MapLegend } from '../ui/MapLegend';
import { referenceBeats } from '../core/mapping/annotation';
import type { SystemTheme } from '../systems';
import { SYSTEMS } from '../systems';
import { useSim } from '../state/store';
import { acquireNow, getAcquisition, updateGoals, updateProtocol, useEngine } from '../state/engine';
import { SCENARIOS } from '../core/arrhythmia';
import type { SimulationEngine } from '../core/sim/SimulationEngine';

/**
 * 実時間 1 s = シミュレーション 1 s でエンジンを進める（1 フレーム最大 50 ms）。
 * 刺激プロトコルを進め、調律の状態を 250 ms ごとに UI へ知らせる。
 * 計算が追いつかずフレームが 50 ms を超えると、シミュレーションは実時間より遅れる。その割合（直近 約 2 秒）も知らせる。
 */
function EngineClock({ engine, running }: { engine: SimulationEngine; running: boolean }) {
  const last = useRef(-Infinity);
  const speed = useRef<{ wall: number; sim: number }[]>([]);
  useFrame((_, delta) => {
    if (!running) { speed.current = []; return; }
    engine.tick(Math.min(delta * 1000, 50));
    const q = speed.current, now = performance.now();
    if (q.length && engine.time < q[q.length - 1].sim) q.length = 0; // 症例を作り直した
    q.push({ wall: now, sim: engine.time });
    while (q.length > 2 && now - q[0].wall > 2000) q.shift();
    if (now - q[0].wall >= 1000) useSim.getState().setSimSpeed((q[q.length - 1].sim - q[0].sim) / (now - q[0].wall));
    updateProtocol();
    if (engine.time - last.current >= 250) {
      last.current = engine.time;
      updateGoals(engine, useSim.getState().arrhythmia);
      const st = engine.rhythm.state;
      useSim.getState().setRhythm(st, st === 'tachycardia' || st === 'pacing' ? engine.rhythm.currentCycleLength(engine.time) : null);
    }
  });
  return null;
}

/**
 * 収集モード（FAM 風）：カテーテルが動いたら電極の位置を記録し、形が増えたら表示を作り直す（100 ms ごと）。
 */
function GeometryCollector({ engine }: { engine: SimulationEngine }) {
  const last = useRef({ at: -Infinity, version: -1 });
  useFrame((state) => {
    const s = useSim.getState();
    if (s.geometryMode !== 'acquire') return;
    const now = state.clock.elapsedTime * 1000;
    if (now - last.current.at < 100 || engine.placementVersion === last.current.version) return;
    last.current = { at: now, version: engine.placementVersion };
    // マッピングに使う自由配置のカテーテル（ABL・環状・多極）だけ。CS・His・HRA は収集に使わない
    const cats = engine.specs.filter((sp) => sp.mode === 'free').map((sp) => sp.catheter);
    if (getAcquisition(engine).collect(cats)) s.bumpGeometry();
  });
  return null;
}

/**
 * 自動取得：多極カテーテルで、基準チャンネルに新しい拍が来て WOI の記録が終わるたびに取得する。
 * 調べるのは 200 ms ごと。
 */
function AutoAcquire({ engine, theme }: { engine: SimulationEngine; theme: SystemTheme }) {
  const last = useRef({ checkedAt: -Infinity, beat: -Infinity });
  useFrame(() => {
    const s = useSim.getState();
    if (!s.autoAcquire || engine.time - last.current.checkedAt < 200) return;
    last.current.checkedAt = engine.time;
    const ref = engine.channels.find((c) => c.id === s.mapSettings.referenceChannel);
    if (!ref) return;
    const beats = referenceBeats(ref.buffer, engine.time, engine.sampleMs);
    const ready = beats.find((t) => t + s.mapSettings.woiAfterMs <= engine.time);
    if (ready === undefined || ready <= last.current.beat) return;
    last.current.beat = ready;
    acquireNow(engine, theme, true);
  });
  return null;
}

/**
 * 3D マッピングビュー（前方から見た両心房。+x = 患者の左）。
 * カテーテルを選んでいる間は、左ドラッグで配置、ホイールで押し込み、Shift+ホイールで回転。
 * 選択していないときは通常の視点操作（回転・ズーム）。
 */
export interface SceneProps {
  /**
   * 2 面表示の 2 枚目：エンジンの時計・自動取得・収集はここでは動かさず（1 枚目が担う）、
   * 視点はこの向きで固定して始め（視点ボタンは 1 枚目だけに効く）、カラーバー・視点ボタン・ヒントも出さない。
   */
  secondary?: ViewPresetName;
  /** マップの地の色（レイアウトが指定するとき。既定はテーマの background） */
  background?: string;
  /** カラーバー・視点ボタン・ヒントを出さない（レイアウト側が自前の表示を重ねるとき） */
  hideOverlays?: boolean;
}

export function Scene({ secondary, background, hideOverlays = false }: SceneProps = {}) {
  const system = useSim((s) => s.system);
  const running = useSim((s) => s.running);
  const view = useSim((s) => s.mapType);
  const active = useSim((s) => s.activeCatheter);
  const hovered = useSim((s) => s.hoveredRegion);
  const focus = useSim((s) => SCENARIOS[s.arrhythmia].chambers[0]);
  const theme = SYSTEMS[system];
  const surface = useSim((s) => s.surfaceStyle);
  const engine = useEngine();
  const setActive = useSim((s) => s.setActiveCatheter);
  // 「全体」用：焦点の心房の外接球（重心と最遠の頂点）
  const fitTo = useMemo(() => {
    const part = engine.mesh.parts?.find((p) => p.chamber === focus) ?? engine.mesh.parts?.[0];
    const P = engine.mesh.positions, s = part?.vertexStart ?? 0, n = part?.vertexCount ?? P.length / 3;
    let cx = 0, cy = 0, cz = 0;
    for (let v = s; v < s + n; v++) { cx += P[3 * v]; cy += P[3 * v + 1]; cz += P[3 * v + 2]; }
    cx /= n; cy /= n; cz /= n;
    let r2 = 0;
    for (let v = s; v < s + n; v++) r2 = Math.max(r2, (P[3 * v] - cx) ** 2 + (P[3 * v + 1] - cy) ** 2 + (P[3 * v + 2] - cz) ** 2);
    return { center: [cx, cy, cz] as [number, number, number], radius: Math.sqrt(r2) };
  }, [engine, focus]);

  useEffect(() => {
    const up = () => useSim.getState().setDragging(false);
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, []);
  // キー：F で全体、R で元に戻す、Esc でカテーテルの選択を解除（入力欄の中では効かない）
  useEffect(() => {
    if (secondary) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
      if (e.key === 'f' || e.key === 'F') useSim.getState().requestFit('fit');
      else if (e.key === 'r' || e.key === 'R') useSim.getState().requestFit('reset');
      else if (e.key === 'Escape') useSim.getState().setActiveCatheter(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [secondary]);

  return (
    <>
      <Canvas camera={{ position: INITIAL_CAMERA, fov: 45 }} style={{ background: background ?? theme.colors.background }}>
        {!secondary && <EngineClock engine={engine} running={running} />}
        <ambientLight intensity={surface === 'real' ? 0.35 : 0.55} />
        {surface === 'real' && <hemisphereLight args={['#ffffff', '#30343c', 0.55]} />}
        <directionalLight position={[40, 60, 80]} intensity={1.1} />
        <directionalLight position={[-40, -20, -60]} intensity={0.35} />
        <ChamberMesh key={engine.model.dimensions.id} engine={engine} theme={theme} view={view} focus={focus} />
        <CatheterMarkers key={`m-${engine.model.dimensions.id}`} engine={engine} theme={theme} />
        <PointMarkers key={`p-${engine.model.dimensions.id}`} engine={engine} theme={theme} />
        <AblationDevices key={`a-${engine.model.dimensions.id}`} engine={engine} theme={theme} />
        {!secondary && <AutoAcquire engine={engine} theme={theme} />}
        {!secondary && <GeometryCollector engine={engine} />}
        <GapMarkers engine={engine} theme={theme} />
        {!secondary && <TargetMarkers engine={engine} theme={theme} />}
        <ViewControls enabled fixed={secondary} fitTo={fitTo} />
      </Canvas>
      {(secondary || hideOverlays) ? null : <>
      <MapLegend />
      <div className={active ? 'view-mode active' : 'view-mode'} style={{ borderColor: theme.colors.accent }} data-testid="view-mode">
        {active ? (
          <>
            <span><b>操作中：{engine.spec(active)?.catheter.label ?? active}</b>　心房の上をドラッグで動かす・ホイールで押し込み</span>
            <button type="button" onClick={() => setActive(null)}>選択を解除（視点の操作に戻る）</button>
          </>
        ) : (
          <span>視点の操作中　— カテーテル欄で選ぶと、そのカテーテルを 3D で動かせます</span>
        )}
        {/* 作業中（カテーテルの操作中・通電中）でも、いつでも全体を見る・元に戻す（キー：F・R でも） */}
        <span className="view-mode-fit">
          <button type="button" title="心房全体が収まる大きさに（F）" onClick={() => useSim.getState().requestFit('fit')}>全体</button>
          <button type="button" title="最初の視点に戻す（R）" onClick={() => useSim.getState().requestFit('reset')}>元に戻す</button>
          <FullscreenButton />
        </span>
      </div>
      <div className="view-presets" aria-label="視点">
        {VIEW_PRESET_NAMES.map((n) => (
          <button key={n} title={`視点：${VIEW_PRESETS[n].label}`} onClick={() => useSim.getState().requestView(n)}>{VIEW_PRESETS[n].label}</button>
        ))}
        <button title="拡大" aria-label="拡大" onClick={() => useSim.getState().requestZoom(1.25)}>＋</button>
        <button title="縮小" aria-label="縮小" onClick={() => useSim.getState().requestZoom(0.8)}>−</button>
        <button title="心房全体が収まる大きさにする" onClick={() => useSim.getState().requestFit('fit')}>全体</button>
        <button title="最初の視点に戻す" onClick={() => useSim.getState().requestFit('reset')}>元に戻す</button>
      </div>
      <div className="view-hint" style={{ color: theme.colors.text }}>
        {hovered && <div className="view-region">{hovered}</div>}
        <div>{active
          ? 'Shift+ホイール：カテーテルの回転　／　背景でドラッグ：視点の回転　背景でホイール・＋−：拡大縮小'
          : 'ドラッグ：視点の回転　ホイール・＋−：拡大縮小　右ドラッグ：平行移動'}</div>
        <div className="view-orient">前面像（+x = 患者の左）・{engine.model.dimensions.label}</div>
      </div>
      </>}
    </>
  );
}
