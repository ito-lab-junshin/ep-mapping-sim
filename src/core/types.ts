import type { SimulationEngine, PacingSite } from './sim/SimulationEngine';
import type { AfType, ApSite } from './params';

/**
 * シミュレータ全体で共有する型定義。
 * ここを変更するときは docs/DESIGN.md の「データモデル」も更新すること。
 */

/** 3D マッピングシステム（UI テーマ＋固有機能の切り替え単位） */
export type MappingSystemId = 'carto' | 'ensite' | 'opal';

/** 不整脈シナリオ */
export type ArrhythmiaId = 'af' | 'afl_cti' | 'afl_cti_cw' | 'avnrt' | 'wpw' | 'at';

/** 心腔（BIATRIAL = LA と RA を連結した 1 つのメッシュ） */
export type ChamberId = 'LA' | 'RA' | 'LV' | 'RV' | 'CS' | 'BIATRIAL';

/** アブレーションのエネルギー */
export type EnergyId = 'rf' | 'cryo' | 'pfa';

/** ジオメトリー作成モード */
export type GeometryMode = 'acquire' | 'preset';

export interface Vec3 { x: number; y: number; z: number }

/** EGM パネルのチャンネル群（並び順・配色の単位） */
export type ChannelGroup = 'ecg' | 'hra' | 'his' | 'cs' | 'halo' | 'map' | 'abl' | 'rv';

/** 体表 ECG の誘導数（12 誘導は Phase 7） */
export type EcgLeadCount = 1 | 3 | 12;

/** 体表 ECG の誘導（Phase 1 は I・II・V1） */
export type EcgLead = 'I' | 'II' | 'III' | 'aVR' | 'aVL' | 'aVF' | 'V1' | 'V2' | 'V3' | 'V4' | 'V5' | 'V6';

/**
 * 心臓表面メッシュ。頂点ごとに電気生理パラメータを持ち、
 * セルオートマトンの「セル」= 頂点 として扱う。
 */
export interface SurfaceMesh {
  chamber: ChamberId;
  positions: Float32Array;   // [x0,y0,z0, x1,y1,z1, ...] 単位 mm
  indices: Uint32Array;      // 三角形インデックス
  neighbors: Int32Array[];   // 頂点ごとの隣接頂点リスト（伝播計算用）
  /** 解剖ラベル（PV 口、CTI、Koch 三角、弁輪など）。頂点 → ラベル ID */
  regionOfVertex: Uint8Array;
  regionNames: string[];
  /** 複数の心腔をまとめたメッシュの内訳（頂点・三角形の範囲） */
  parts?: MeshPart[];
  /** 心房間の連結（三角形をもたない隣接辺。伝播にだけ効く） */
  bridges?: InterAtrialBridge[];
}

export interface MeshPart {
  chamber: ChamberId;
  vertexStart: number;
  vertexCount: number;
  /** indices 配列内の開始位置と長さ（三角形数 × 3） */
  indexStart: number;
  indexCount: number;
}

export interface InterAtrialBridge {
  name: 'bachmann' | 'fossa_rim' | 'cs_musculature';
  /** [RA の頂点, LA の頂点] の組 */
  pairs: [number, number][];
  /** 連結の伝導速度 mm/ms（遅延 = 頂点間距離 / この値。crossingMs があればそちらを使う） */
  cvMmPerMs: number;
  /** 連結を渡る時間 ms（頂点間の距離によらない。AFL の基質で使う。Phase 7 の追補） */
  crossingMs?: number;
}

/** 頂点ごとの電気生理状態（セルオートマトン） */
export interface TissueState {
  /** 0=静止, 1=興奮(絶対不応), 2=相対不応 */
  phase: Uint8Array;
  /** 現 phase に入ってからの経過時間 ms */
  timer: Float32Array;
  /** 最新の活性化時刻 ms（活性化マップ用） */
  lastActivation: Float32Array;
  /** 伝導速度 mm/ms（部位・線維化・病変で変化） */
  conductionVelocity: Float32Array;
  /** 有効不応期 ms */
  erp: Float32Array;
  /**
   * 線維方向（頂点ごとの単位ベクトル [x,y,z]、長さ 3n）。0 ベクトルは等方性。
   * 優先伝導路（分界稜・Bachmann 束）で使う
   */
  fiber: Float32Array;
  /** 線維方向（長軸方向）の伝導速度 mm/ms。0 は等方性（conductionVelocity のみ） */
  cvLongitudinal: Float32Array;
  /** 組織の生存度 0〜1（0 = 完全病変、伝導しない） */
  viability: Float32Array;
  /** 双極電位の振幅スケール mV（ボルテージマップ用） */
  voltage: Float32Array;
}

/** カテーテルの種類 */
export type CatheterKind =
  | 'cs_decapolar'      // CS 10 極
  | 'his_quadripolar'   // His 4 極
  | 'rv_quadripolar'    // RV 4 極
  | 'hra_quadripolar'   // 高位右房 4 極
  | 'halo_20'           // ヘイロー 20 極（三尖弁輪）
  | 'circular_mapping'  // 環状マッピング（ Lasso）
  | 'multispline'       // 多極（PentaRay 風）
  | 'grid'              // グリッド型（HD Grid 風）
  | 'ablation_tip'      // アブレーション先端（RF）
  | 'cryo_balloon'      // クライオバルーン
  | 'pfa_basket';       // PFA バスケット／フラワー

export interface Electrode {
  id: string;
  position: Vec3;
  /** 接触している頂点 index（-1 = 非接触、血中） */
  contactVertex: number;
  /** 心内膜面からの距離 mm（≦ 2 mm で接触とみなす） */
  heightMm: number;
}

/**
 * カテーテルの信号源。
 *  - mesh: 心房メッシュ上に置かれ、φ モデルで EGM を計算する（His は H・V を合成で加える）
 *  - synthetic: 房室伝導モデルのタイミングからテンプレート合成（RV。心室はメッシュを持たない）
 */
export type CatheterSource = 'mesh' | 'synthetic';

export interface Catheter {
  id: string;
  kind: CatheterKind;
  label: string;
  electrodes: Electrode[];
  /** 対になる双極チャンネル（電極 index の組） */
  bipoles: [number, number][];
  source: CatheterSource;
  /** 置かれているか（自由配置のカテーテルは置くまで EGM を出さない） */
  placed: boolean;
}

/** 固定長リングバッファ（実装は core/egm/RingBuffer.ts） */
export interface SampleBuffer {
  readonly capacity: number;
  readonly length: number;
  push(x: number): void;
  /** 古い順の i 番目（0 = 最古） */
  at(i: number): number;
  clear(): void;
}

/** 心内心電図 1 チャンネル（体表 ECG もここに含める） */
export interface EgmChannel {
  id: string;         // 例: "CS 9-10", "ABL d", "HIS p", "II"
  /** 体表 ECG は 'ecg' */
  catheterId: string;
  group: ChannelGroup;
  mode: 'bipolar' | 'unipolar' | 'surface';
  /** 直近 N サンプル（mV）。サンプル間隔は SimulationEngine.sampleMs */
  buffer: SampleBuffer;
  /** チャンネル固有の倍率（表示ゲインに掛ける） */
  gain: number;
}

/** 病変（アブレーションの結果） */
export interface Lesion {
  id: string;
  energy: EnergyId;
  centerVertex: number;
  /** 影響半径 mm（RF: 出力・時間・接触で決定、PFA: デバイス形状で決定） */
  radiusMm: number;
  /** 貫壁性の推定 0〜1 */
  transmurality: number;
  createdAt: number;
  /** システム固有の表示用指標（Visitag 風タグ、局所インピーダンス低下など） */
  tags: Record<string, number>;
}

/** 頻拍の状態 */
export type TachycardiaState =
  | 'sinus'
  | 'pacing'
  | 'tachycardia'
  | 'terminated'
  | 'noninducible';

/** 解剖寸法のセット（core/geometry/parametric/dimensions.ts） */
export type AnatomyDimensionSet = 'normal' | 'afRemodeled' | 'aflRemodeled';

/** 根治判定の基準 1 つ分の結果 */
export interface CureCheck {
  id: string;
  label: string;
  ok: boolean;
}

/** シナリオの誘発法（spontaneous = 基質だけで自然に始まる。例：AF の PV トリガー） */
export interface InductionMethod {
  kind: 'extrastimulus' | 'burst' | 'spontaneous';
  site: PacingSite;
}

/** 症例の選択肢（URL・CaseState・一括実行で指定する。いまは WPW の副伝導路の部位だけ） */
export interface CaseOptions {
  apSite?: ApSite;
  /** 副伝導路の部位を伏せる（体表 ECG から部位を推定する設問を出す） */
  apHidden?: boolean;
  /** AF の型（§5.1）。既定は pv（PV トリガーだけ） */
  afType?: AfType;
}

/** シナリオ（不整脈ごとの基質定義と判定ロジック、docs/DESIGN.md §5） */
/**
 * 隙間のヒント（教育用の補助。実機の機能ではない）の 1 項目：PV 1 本、CTI の線など。
 * 完成していなければ、覆っている割合 coverage（PV は一周の区画、CTI は線の長さの区画）と、
 * 半分以上を覆ったときは最短の通り道が病変のそばを抜ける所（clusters）を示す
 */
export interface GapHint {
  name: string;
  complete: boolean;
  /** 例：隔離／完成 */
  completeLabel: string;
  /** 例：未隔離／未完成 */
  incompleteLabel: string;
  /** coverage の説明（例：一周／線の長さ） */
  coverageLabel: string;
  coverage: number;
  /** 隙間の印を出す */
  showGaps: boolean;
  clusters: { center: Vec3; size: number }[];
}

export interface ArrhythmiaScenario {
  id: ArrhythmiaId;
  label: string;
  /** 主に表示する心腔（シミュレーションは常に両心房） */
  chambers: ChamberId[];
  /** 使う解剖寸法（AF は afRemodeled、それ以外は normal） */
  anatomy: AnatomyDimensionSet;
  /** 推奨の誘発法（§5.6 の刺激部位） */
  induction: InductionMethod;
  /** 選択肢で変わる推奨の誘発法（WPW は副伝導路の部位で刺激部位が変わる）。ないときは induction */
  inductionFor?(options: CaseOptions): InductionMethod;
  /** エンジンに基質（遅伝導路、副伝導路、PV トリガー、CTI など）を設定する */
  setupSubstrate(engine: SimulationEngine, options?: CaseOptions): void;
  /**
   * 構造的な根治の基準（病変の配置から判定できるもの）。
   * 「同じプロトコルで非誘発」は、刺激プロトコルの結果で別に判定する（common.ts の verifyCure）。
   */
  structuralChecks(engine: SimulationEngine): CureCheck[];
  /** 学習ゴール（達成の判定つき。src/core/learning） */
  goals: LearningGoal[];
  /** 使えるエネルギー（クライオバルーン・PFA は PV 隔離の AF だけ） */
  energies: EnergyId[];
  /** 使える電気生理の手技（para-Hisian 刺激・頻拍中の心室刺激（エントレインメント））。刺激パネルに出す */
  maneuvers?: ('paraHisian' | 'entrainment')[];
  /** 隙間のヒント（教育用の補助）の一覧。ない症例では通電の欄に出さない（AF：PV 4 本、AFL：CTI の線） */
  gapHints?(engine: SimulationEngine): GapHint[];
}

/** 3D ビューの表示モード */
export type MapType = 'live' | 'lat' | 'voltage' | 'propagation' | 'regions';

/** LAT の取り方：双極の最大振幅／単極の最大下降点（−dV/dt 最大） */
export type LatMethod = 'bipolarPeak' | 'unipolarDvdt';

/** マップの設定（docs/DESIGN.md §6） */
export interface MapSettings {
  /** 関心窓（WOI）：基準チャンネルの興奮からの範囲 ms */
  woiBeforeMs: number;
  woiAfterMs: number;
  /** true：ユーザーが WOI を手動で決めた（頻拍時の自動切り替えをしない） */
  woiManual: boolean;
  referenceChannel: string;
  latMethod: LatMethod;
  /** 補間の到達距離（fill threshold 相当）mm */
  fillThresholdMm: number;
  /** ボルテージ閾値 mV（これ未満 = 瘢痕、これ超 = 正常） */
  voltageScarMv: number;
  voltageNormalMv: number;
}

/** マップの取得点 */
export interface MapPoint {
  id: number;
  /** 表面上の位置と最寄り頂点 */
  position: Vec3;
  vertex: number;
  /** 基準チャンネルの興奮からの局所活性化時刻 ms（WOI 内に興奮がなければ null） */
  latMs: number | null;
  /** 電位 mV（双極または方向非依存の peak-to-peak） */
  voltageMv: number;
  catheterId: string;
  /** 'bipolar'：隣り合う 2 電極、'omnipolar'：3 電極の方向非依存 */
  signal: 'bipolar' | 'omnipolar';
  /** 取得した拍の基準時刻（シミュレーション時刻 ms） */
  referenceTime: number;
}

// ───────────── 学習ゴール（Phase 6、src/core/learning） ─────────────

/** 学習の出来事（UI が記録する）：刺激プロトコルの終了、設問への回答 */
export type LearningEvent =
  | {
    kind: 'protocol'; time: number; site: PacingSite; status: 'induced' | 'noninducible' | 'stopped';
    /** 列ごとの結果（捕捉・AH） */
    results: { couplingMs: number; captured: boolean; ahMs: number | null }[];
    /** 刺激を始めたときの病変の数（「最後の通電より後」の判定用） */
    lesionCount: number;
    /** 刺激した電極が壁に接触していたか */
    contact: boolean;
    /** Lasso カテーテルが入っていた PV（なければ null） */
    circPv: string | null;
    /** そのとき Lasso カテーテルの PV が隔離されていたか */
    circPvIsolated: boolean;
  }
  | { kind: 'answer'; time: number; question: 'afl-direction'; value: 'ccw' | 'cw'; correct: boolean }
  | { kind: 'answer'; time: number; question: 'ap-site'; value: ApSite; correct: boolean }
  | { kind: 'answer'; time: number; question: 'para-hisian'; value: 'node' | 'ap'; correct: boolean }
  | { kind: 'answer'; time: number; question: 'entrainment'; value: 'avnrt' | 'avrt' | 'at'; correct: boolean }
  /** 再伝導の確認（浮腫・再伝導）：待機時間（分）またはアデノシン負荷。lesionCount はそのときの病変の数 */
  | { kind: 'wait'; time: number; minutes: number; lesionCount: number }
  | { kind: 'adenosine'; time: number; lesionCount: number };

/** ゴールの判定に渡す材料 */
export interface GoalContext {
  engine: SimulationEngine;
  /** 取得したマップの点 */
  points: readonly MapPoint[];
  events: readonly LearningEvent[];
}

/** ゴールの中の項目 */
export interface GoalItem { id: string; label: string; ok: boolean }

/** 学習ゴール：一度達成したら達成のまま（GoalTracker） */
export interface LearningGoal {
  id: string;
  label: string;
  /** 次に何をすればよいかの手がかり */
  hint: string;
  /** 達成の判定（items をもつゴールは、すべての項目が一度ずつ確認されたら達成） */
  achieved?(ctx: GoalContext): boolean;
  /** 1 つずつ確認する項目（例：PV ごとの entrance block）。一度 ok になった項目は確認済みのまま */
  items?(ctx: GoalContext): GoalItem[];
  /** 途中経過（例："2/4 本"） */
  progress?(ctx: GoalContext): string | null;
  /** この症例の設定で扱うゴールか（例：副伝導路の部位を伏せたときだけの設問）。省略すると常に扱う */
  applies?(ctx: GoalContext): boolean;
}
