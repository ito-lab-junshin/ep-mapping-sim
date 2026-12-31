import { create } from 'zustand';
import type { ViewPresetName } from './viewPresets';
import { TUTORIAL_LA_COVERAGE_PCT } from '../core/learning/tutorials';
import type { ArrhythmiaId, CaseOptions, CureCheck, EcgLeadCount, EnergyId, GeometryMode, MapSettings, MapType, MappingSystemId, TachycardiaState } from '../core/types';
import type { ProtocolConfig } from '../core/pacing/ProtocolSession';
import { MAP_DEFAULTS } from '../core/params';
import type { SweepSpeed } from '../core/egm/display';

export const DEFAULT_MAP_SETTINGS: MapSettings = {
  woiBeforeMs: MAP_DEFAULTS.woiBeforeMs,
  woiAfterMs: MAP_DEFAULTS.woiAfterMs,
  woiManual: false,
  referenceChannel: MAP_DEFAULTS.referenceChannel,
  latMethod: 'bipolarPeak',
  fillThresholdMm: MAP_DEFAULTS.fillThresholdMm,
  voltageScarMv: MAP_DEFAULTS.voltageScarMv,
  voltageNormalMv: MAP_DEFAULTS.voltageNormalMv,
};

interface SimState {
  system: MappingSystemId;
  /** 画面レイアウトの上書き：auto はテーマの layout、classic は従来の 3 区画（URL の layout=classic、E2E はこちら） */
  layoutOverride: 'auto' | 'classic';
  arrhythmia: ArrhythmiaId;
  /** 症例ごとの選択肢（WPW の副伝導路の部位・部位を伏せるか）。変えると症例を作り直す（state/engine.ts の setCaseOptions） */
  caseOptions: Partial<Record<ArrhythmiaId, CaseOptions>>;
  /** 症例のエンジンを作り直すたびに増える（useEngine が購読して、3D・EGM・操作パネルが新しいエンジンに切り替わる） */
  caseVersion: number;
  bumpCase: () => void;
  energy: EnergyId;
  geometryMode: GeometryMode;
  tachycardia: TachycardiaState;
  running: boolean;
  /** 体表 ECG の誘導数 */
  ecgLeadCount: EcgLeadCount;
  /** EGM スイープ速度 mm/s */
  sweepSpeed: SweepSpeed;
  /** EGM 表示ゲイン（倍率） */
  gain: number;
  /** EGM フリーズ（計測用。シミュレーションは止めない） */
  frozen: boolean;
  /** 操作対象のカテーテル（3D 上のクリック・ドラッグ・ホイールが効く） */
  activeCatheter: string | null;
  /** 3D ビューでドラッグ中か */
  dragging: boolean;
  /** 症例の主な心房でない方の表示 */
  otherAtrium: 'translucent' | 'hidden';
  /** 3D の表面：リアル（なめらかな表示用メッシュ・グレー・陰影）かシンプル（計算用のメッシュのまま） */
  surfaceStyle: 'real' | 'simple';
  /** 解剖モデル：パラメトリック（既定）か実形状（CT 由来、src/core/geometry/realAnatomy.ts） */
  anatomySource: 'parametric' | 'ct';
  /** 収集モードで真の解剖を重ねて表示する（答え合わせ） */
  showTruth: boolean;
  /** 収集モードの形が変わるたびに増える */
  geometryVersion: number;
  /** 学習ゴールの達成・出来事が変わるたびに増える */
  goalVersion: number;
  /** 実行中のチュートリアルの手順 index（null = 実行していない） */
  tutorialStep: number | null;
  /** 選んでいるチュートリアル */
  tutorialId: string;
  /** 「確認した」を押した手順 */
  tutorialConfirmed: string[];
  /** チュートリアルで LA の形を作る目安の被覆率 % */
  tutorialCoveragePct: number;
  /** 隙間のヒントを表示する（教育用の補助、既定オフ。AF の PV・AFL の CTI の線。通電の欄とチュートリアルで共有） */
  gapHint: boolean;
  /** ガイド付き練習（チュートリアル中：操作の 1 行・光らせる操作・詳しい設定を畳む・進捗。既定オン） */
  guided: boolean;
  /** 手順が済んだときの短い音（既定オン） */
  guideSound: boolean;
  /** 通電の目標の点線を 3D に出す（ガイド中、既定オン。教育用の補助） */
  targetHint: boolean;
  /** 収集モードの一時停止（実機の FAM の収集の ON／OFF に相当） */
  acquirePaused: boolean;
  /** 通電中の音（既定オン） */
  ablationSound: boolean;
  /** 視点のプリセットの要求（押すたびに n が増える） */
  viewPreset: { name: ViewPresetName; n: number } | null;
  /** 拡大縮小の要求（倍率。押すたびに n が増える） */
  viewZoom: { factor: number; n: number } | null;
  /** 「全体」（焦点の心房が収まる距離に）／「元に戻す」（最初の視点）の要求 */
  viewFit: { kind: 'fit' | 'reset'; n: number } | null;
  /** 3D ビューの表示モード */
  mapType: MapType;
  mapSettings: MapSettings;
  /** 多極カテーテルの 1 拍ごとの自動取得 */
  autoAcquire: boolean;
  showPoints: boolean;
  /** 取得点が変わるたびに増える（補間の再計算用） */
  mapVersion: number;
  /** 直近の取得の結果（表示用） */
  acquireMessage: string;
  /** 刺激プロトコルの設定（URL パラメータで共有、§5.6） */
  protocol: ProtocolConfig | null;
  /** 刺激プロトコルの進み具合が変わるたびに増える（UI の再描画用） */
  protocolTick: number;
  /** 根治判定の結果（未判定は null） */
  cureChecks: CureCheck[] | null;
  /** 調律の周期長 ms（頻拍中） */
  cycleLengthMs: number | null;
  /** マウスを乗せている領域（表示用） */
  hoveredRegion: string | null;
  /** カテーテル配置が変わるたびに増える（UI の再描画用） */
  placementTick: number;
  setSystem: (s: MappingSystemId) => void;
  setLayoutOverride: (l: 'auto' | 'classic') => void;
  setArrhythmia: (a: ArrhythmiaId) => void;
  setCaseOptionsRaw: (id: ArrhythmiaId, o: CaseOptions) => void;
  setEnergy: (e: EnergyId) => void;
  setGeometryMode: (m: GeometryMode) => void;
  setTachycardia: (t: TachycardiaState) => void;
  toggleRunning: () => void;
  setEcgLeadCount: (n: EcgLeadCount) => void;
  setSweepSpeed: (s: SweepSpeed) => void;
  setGain: (g: number) => void;
  setFrozen: (f: boolean) => void;
  setActiveCatheter: (id: string | null) => void;
  setDragging: (d: boolean) => void;
  setOtherAtrium: (o: 'translucent' | 'hidden') => void;
  setSurfaceStyle: (s: 'real' | 'simple') => void;
  setAnatomySourceRaw: (s: 'parametric' | 'ct') => void;
  setGapHint: (on: boolean) => void;
  requestView: (name: ViewPresetName) => void;
  requestZoom: (factor: number) => void;
  requestFit: (kind: 'fit' | 'reset') => void;
  setMapType: (t: MapType) => void;
  setMapSettings: (p: Partial<MapSettings>) => void;
  setAutoAcquire: (a: boolean) => void;
  setShowPoints: (s: boolean) => void;
  bumpMap: (message?: string) => void;
  setShowTruth: (v: boolean) => void;
  bumpGeometry: () => void;
  bumpGoals: () => void;
  setTutorialStep: (i: number | null) => void;
  setTutorialId: (id: string) => void;
  confirmTutorialStep: (id: string) => void;
  setTutorialCoveragePct: (v: number) => void;
  setGuided: (v: boolean) => void;
  setGuideSound: (v: boolean) => void;
  setTargetHint: (v: boolean) => void;
  setAcquirePaused: (v: boolean) => void;
  setAblationSound: (v: boolean) => void;
  setProtocol: (p: ProtocolConfig | null) => void;
  bumpProtocol: () => void;
  setCureChecks: (c: CureCheck[] | null) => void;
  setRhythm: (t: TachycardiaState, cl: number | null) => void;
  /** シミュレーションの進み / 実時間（直近 約 2 秒。計算が追いつかないと 1 未満） */
  simSpeed: number;
  setSimSpeed: (x: number) => void;
  setHoveredRegion: (r: string | null) => void;
  bumpPlacement: () => void;
}

export const useSim = create<SimState>((set) => ({
  system: 'carto',
  layoutOverride: 'auto',
  arrhythmia: 'af',
  caseOptions: {},
  caseVersion: 0,
  bumpCase: () => set((s) => ({ caseVersion: s.caseVersion + 1 })),
  energy: 'rf',
  geometryMode: 'preset',
  tachycardia: 'sinus',
  running: true,
  ecgLeadCount: 3,
  sweepSpeed: 100,
  gain: 1,
  frozen: false,
  activeCatheter: null,
  dragging: false,
  otherAtrium: 'translucent',
  surfaceStyle: 'real',
  anatomySource: 'parametric',
  showTruth: false,
  geometryVersion: 0,
  goalVersion: 0,
  tutorialStep: null,
  tutorialId: 'pvi-rf',
  tutorialConfirmed: [],
  tutorialCoveragePct: TUTORIAL_LA_COVERAGE_PCT,
  gapHint: false,
  guided: true,
  guideSound: true,
  targetHint: true,
  acquirePaused: false,
  ablationSound: true,
  viewPreset: null,
  viewZoom: null,
  viewFit: null,
  mapType: 'live',
  mapSettings: DEFAULT_MAP_SETTINGS,
  autoAcquire: false,
  showPoints: true,
  mapVersion: 0,
  acquireMessage: '',
  protocol: null,
  protocolTick: 0,
  cureChecks: null,
  cycleLengthMs: null,
  hoveredRegion: null,
  placementTick: 0,
  setSystem: (system) => set({ system }),
  setLayoutOverride: (layoutOverride) => set({ layoutOverride }),
  setArrhythmia: (arrhythmia) => set({ arrhythmia, tachycardia: 'sinus', activeCatheter: null, protocol: null, cureChecks: null }),
  setCaseOptionsRaw: (id, o) => set((s) => ({ caseOptions: { ...s.caseOptions, [id]: o }, protocol: s.arrhythmia === id ? null : s.protocol })),
  setEnergy: (energy) => set({ energy }),
  setGeometryMode: (geometryMode) => set({ geometryMode }),
  setTachycardia: (tachycardia) => set({ tachycardia }),
  toggleRunning: () => set((s) => ({ running: !s.running })),
  setEcgLeadCount: (ecgLeadCount) => set({ ecgLeadCount }),
  setSweepSpeed: (sweepSpeed) => set({ sweepSpeed }),
  setGain: (gain) => set({ gain }),
  setFrozen: (frozen) => set({ frozen }),
  setActiveCatheter: (activeCatheter) => set({ activeCatheter }),
  setDragging: (dragging) => set({ dragging }),
  setOtherAtrium: (otherAtrium) => set({ otherAtrium }),
  setSurfaceStyle: (surfaceStyle) => set({ surfaceStyle }),
  setAnatomySourceRaw: (anatomySource) => set({ anatomySource }),
  setGapHint: (gapHint) => set({ gapHint }),
  requestView: (name) => set((s) => ({ viewPreset: { name, n: (s.viewPreset?.n ?? 0) + 1 } })),
  requestZoom: (factor) => set((s) => ({ viewZoom: { factor, n: (s.viewZoom?.n ?? 0) + 1 } })),
  requestFit: (kind) => set((s) => ({ viewFit: { kind, n: (s.viewFit?.n ?? 0) + 1 } })),
  setMapType: (mapType) => set({ mapType }),
  setMapSettings: (p) => set((s) => ({ mapSettings: { ...s.mapSettings, ...p } })),
  setAutoAcquire: (autoAcquire) => set({ autoAcquire }),
  setShowPoints: (showPoints) => set({ showPoints }),
  setProtocol: (protocol) => set({ protocol }),
  bumpProtocol: () => set((s) => ({ protocolTick: s.protocolTick + 1 })),
  setCureChecks: (cureChecks) => set({ cureChecks }),
  simSpeed: 1,
  setSimSpeed: (simSpeed) => set((s) => (Math.abs(s.simSpeed - simSpeed) < 0.05 ? s : { simSpeed })),
  setRhythm: (tachycardia, cycleLengthMs) => set((s) => (s.tachycardia === tachycardia && s.cycleLengthMs === cycleLengthMs ? s : { tachycardia, cycleLengthMs })),
  setShowTruth: (showTruth) => set({ showTruth }),
  setTutorialStep: (tutorialStep) => set(tutorialStep === 0 ? { tutorialStep, tutorialConfirmed: [] } : { tutorialStep }),
  setTutorialId: (tutorialId) => set({ tutorialId, tutorialStep: null, tutorialConfirmed: [] }),
  confirmTutorialStep: (id) => set((s) => ({ tutorialConfirmed: [...s.tutorialConfirmed, id] })),
  setTutorialCoveragePct: (tutorialCoveragePct) => set({ tutorialCoveragePct }),
  setGuided: (guided) => set({ guided }),
  setGuideSound: (guideSound) => set({ guideSound }),
  setTargetHint: (targetHint) => set({ targetHint }),
  setAcquirePaused: (acquirePaused) => set({ acquirePaused }),
  setAblationSound: (ablationSound) => set({ ablationSound }),
  bumpGoals: () => set((s) => ({ goalVersion: s.goalVersion + 1 })),
  bumpGeometry: () => set((s) => ({ geometryVersion: s.geometryVersion + 1 })),
  bumpMap: (message) => set((s) => ({ mapVersion: s.mapVersion + 1, acquireMessage: message ?? s.acquireMessage })),
  setHoveredRegion: (hoveredRegion) => set((s) => (s.hoveredRegion === hoveredRegion ? s : { hoveredRegion })),
  bumpPlacement: () => set((s) => ({ placementTick: s.placementTick + 1 })),
}));
