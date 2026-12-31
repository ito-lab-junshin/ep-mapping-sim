import { Canvas, useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { ChamberMesh } from './ChamberMesh';
import { CatheterMarkers } from './CatheterMarkers';
import { PointMarkers } from './PointMarkers';
import { AblationDevices } from './AblationDevices';
import { ViewControls } from './ViewControls';
import { TargetMarkers } from './TargetMarkers';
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

  useEffect(() => {
    const up = () => useSim.getState().setDragging(false);
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, []);

  return (
    <>
      <Canvas camera={{ position: [0, 25, 150], fov: 45 }} style={{ background: background ?? theme.colors.background }}>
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
        <ViewControls enabled fixed={secondary} />
      </Canvas>
      {(secondary || hideOverlays) ? null : <>
      <MapLegend />
      <div className="view-presets" aria-label="視点">
        {VIEW_PRESET_NAMES.map((n) => (
          <button key={n} title={`視点：${VIEW_PRESETS[n].label}`} onClick={() => useSim.getState().requestView(n)}>{VIEW_PRESETS[n].label}</button>
        ))}
        <button title="拡大" aria-label="拡大" onClick={() => useSim.getState().requestZoom(1.25)}>＋</button>
        <button title="縮小" aria-label="縮小" onClick={() => useSim.getState().requestZoom(0.8)}>−</button>
      </div>
      <div className="view-hint" style={{ color: theme.colors.text }}>
        {hovered && <div className="view-region">{hovered}</div>}
        <div>{active
          ? '心房の上でドラッグ：配置・移動　ホイール：押し込み／引き戻し　Shift+ホイール：回転　／　背景でドラッグ：視点の回転　背景でホイール・＋−：拡大縮小'
          : 'ドラッグ：視点の回転　ホイール・＋−：拡大縮小　右ドラッグ：平行移動'}</div>
        <div className="view-orient">前面像（+x = 患者の左）・{engine.model.dimensions.label}</div>
      </div>
      </>}
    </>
  );
}
