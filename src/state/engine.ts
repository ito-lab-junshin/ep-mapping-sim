import { PARA_HISIAN_QUESTION, retrogradeRoute } from '../core/pacing/paraHisian';
import { ENTRAINMENT_QUESTION, EntrainmentSession, tachycardiaMechanism } from '../core/pacing/entrainment';
import { ProtocolSession, type ProtocolConfig } from '../core/pacing/ProtocolSession';
import type { ArrhythmiaId, CaseOptions, CureCheck } from '../core/types';
import type { ApSite } from '../core/params';
import { AP_SITE_QUESTION } from '../core/arrhythmia/wpw';
import { SimulationEngine } from '../core/sim/SimulationEngine';
import { loadParametricSync } from '../core/geometry/ChamberLoader';
import { loadRealAnatomy, realAnatomyModel, realAnatomySupports } from '../core/geometry/realAnatomy';
import type { Placement } from '../core/catheter/placement';
import type { CatheterSpec } from '../core/catheter/catalog';
import type { SystemTheme } from '../systems';
import { SCENARIOS } from '../core/arrhythmia';
import { reconnectionCheck } from '../core/arrhythmia/common';
import { useSim } from './store';
import { PointCollection } from '../core/mapping/PointCollection';
import { acquirePoints } from '../core/mapping/acquire';
import { catheterGroup } from '../core/catheter/catalog';
import { MAP_DEFAULTS } from '../core/params';
import { GeometryAcquisition } from '../core/geometry/acquisition';
import { GoalTracker } from '../core/learning/GoalTracker';
import { protocolEvent, protocolStartState } from '../core/learning/events';
import { flutterDirection } from '../core/learning/flutter';
import type { LearningEvent } from '../core/types';

/**
 * シナリオ（症例）ごとに 1 つのシミュレーションエンジンを保持する（React の再描画とは独立）。
 * 解剖はシナリオの anatomy（AF = afRemodeled、AFL = aflRemodeled、それ以外 = normal）、
 * 作るときにシナリオの基質を設定する。
 * 3D ビューが tick() で進め、EGM パネルが同じインスタンスのバッファを読む。
 */
const engines = new Map<ArrhythmiaId, SimulationEngine>();

export function getEngine(id: ArrhythmiaId): SimulationEngine {
  let e = engines.get(id);
  if (!e) {
    const scenario = SCENARIOS[id];
    const st = useSim.getState();
    const real = st.anatomySource === 'ct' && realAnatomySupports(id, st.caseOptions[id]) ? realAnatomyModel(scenario.anatomy === 'aflRemodeled' ? 'afl' : 'base') : null;
    e = new SimulationEngine(real ?? loadParametricSync(scenario.anatomy));
    scenario.setupSubstrate(e, useSim.getState().caseOptions[id]);
    engines.set(id, e);
  }
  return e;
}

/**
 * 選択中の症例のエンジン。症例を作り直したとき（リセット・選択肢の変更・JSON の読み込み）にも新しいエンジンに切り替わるよう、
 * caseVersion を購読する（購読しないと、3D の時計が古いエンジンを進め続け、EGM が止まって見える。E2E で見つかった不具合）
 */
export function useEngine(): SimulationEngine {
  useSim((s) => s.caseVersion);
  return getEngine(useSim((s) => s.arrhythmia));
}

/**
 * 解剖モデルを切り替える（実形状は初回に public/models から読み込む）。全症例を作り直す（病変・取得点・刺激・ゴールは消える）
 */
export async function setAnatomySource(src: 'parametric' | 'ct') {
  if (src === 'ct') await loadRealAnatomy(import.meta.env.BASE_URL);
  stopProtocol();
  engines.clear();
  const s = useSim.getState();
  s.setAnatomySourceRaw(src);
  s.bumpCase(); s.bumpGeometry(); s.bumpPlacement(); s.bumpMap(src === 'ct' ? '実形状の解剖モデルに切り替えました' : 'パラメトリックの解剖モデルに切り替えました');
  s.setCureChecks(null);
}

/** 症例を最初の状態に戻す（病変・取得点・刺激を消す） */
export function resetCase(id: ArrhythmiaId) {
  engines.delete(id);
  const e = getEngine(id);
  pointSets.delete(e);
  stopProtocol();
  const s = useSim.getState();
  s.bumpCase();
  s.bumpGeometry();
  s.bumpPlacement();
  s.bumpMap('症例を最初の状態に戻しました');
  s.setCureChecks(null);
}

/** 症例の選択肢を変えて、その症例を作り直す（病変・取得点・刺激・ゴールは消える） */
export function setCaseOptions(id: ArrhythmiaId, o: CaseOptions) {
  useSim.getState().setCaseOptionsRaw(id, o);
  resetCase(id);
}

/** カテーテルを置き直し、UI に知らせる */
export function placeCatheter(engine: SimulationEngine, id: string, placement: Placement | null) {
  engine.setPlacement(id, placement);
  useSim.getState().bumpPlacement();
}

/** テーマの機能フラグで使えるカテーテルか（多極スプライン／グリッド） */
export function catheterAvailable(spec: CatheterSpec, theme: SystemTheme): boolean {
  return !spec.requires || theme.features[spec.requires];
}

/** エンジン（症例）ごとの取得点。テーマを切り替えても残る（同じ症例を見比べるため） */
const pointSets = new Map<SimulationEngine, PointCollection>();

/** エンジン（症例）ごとの収集モードの形（FAM 風）。症例をリセットすると消える */
const acquisitions = new Map<SimulationEngine, GeometryAcquisition>();

export function getAcquisition(engine: SimulationEngine): GeometryAcquisition {
  let a = acquisitions.get(engine);
  if (!a) { a = new GeometryAcquisition(engine.mesh); acquisitions.set(engine, a); }
  return a;
}

export function clearAcquisition(engine: SimulationEngine) {
  getAcquisition(engine).clear();
  useSim.getState().bumpGeometry();
}

export function getPoints(engine: SimulationEngine): PointCollection {
  let p = pointSets.get(engine);
  if (!p) { p = new PointCollection(engine.mesh); pointSets.set(engine, p); }
  return p;
}

/** マッピングに使えるカテーテル（環状・多極・ABL）のうち、置かれていてテーマで使えるもの */
export function mappingCatheters(engine: SimulationEngine, theme: SystemTheme): CatheterSpec[] {
  return engine.specs.filter((s) => s.catheter.placed && catheterAvailable(s, theme)
    && (catheterGroup(s.catheter.kind) === 'map' || s.catheter.kind === 'ablation_tip'));
}

const REASON: Record<string, string> = {
  'no-reference': '基準チャンネルの興奮が見つからないか、WOI の記録が終わっていません',
  'no-contact': '接触している電極の組がありません（押し込んでください）',
  'not-placed': 'マッピングカテーテルが置かれていません',
  settling: 'カテーテルを動かした後の拍を待っています（動かさずに 1 拍ほど待ってから取得してください）',
};

/**
 * 置かれているマッピングカテーテルから点を取得する。
 * auto = true（自動取得）は多極カテーテルだけを使い、既存の点の近くは取り直さない。
 * 戻り値：取得できた点の数
 */
export function acquireNow(engine: SimulationEngine, theme: SystemTheme, auto = false): number {
  const s = useSim.getState();
  const pc = getPoints(engine);
  let added = 0;
  let reason = '';
  let woiNote = '';
  const cats = mappingCatheters(engine, theme).filter((c) => !auto || catheterGroup(c.catheter.kind) === 'map');
  if (!cats.length) reason = REASON['not-placed'];
  for (const spec of cats) {
    const r = acquirePoints(engine, spec.catheter.id, s.mapSettings, {
      omnipolar: theme.features.omnipolarEgm && spec.catheter.kind === 'grid', rhythm: s.tachycardia,
    });
    if (r.woi?.auto) woiNote = `（頻拍のため WOI を ${r.woi.beforeMs}〜+${r.woi.afterMs} ms に自動調整）`;
    if (!r.points.length) { reason = REASON[r.reason ?? 'no-contact']; continue; }
    for (const p of r.points) {
      if (auto && pc.hasNear(p.position, MAP_DEFAULTS.autoMinSpacingMm)) continue;
      pc.add(p);
      added++;
    }
  }
  if (added || !auto) {
    s.bumpMap(added ? `${added} 点を取得（合計 ${pc.points.length} 点）${woiNote}` : `取得できませんでした：${reason}`);
  }
  return added;
}

export function clearPoints(engine: SimulationEngine) {
  getPoints(engine).clear();
  useSim.getState().bumpMap('取得点を消去しました');
}

// ───────────── 刺激プロトコル・通電・根治判定（Phase 4） ─────────────


let session: ProtocolSession | null = null;
/** プロトコルを始めたときの電極の状態（学習の出来事に使う） */
let sessionStart: ReturnType<typeof protocolStartState> | null = null;
let sessionEngine: SimulationEngine | null = null;
let sessionRecorded = false;
/** プロトコルを始めた時点の病変の数（「最後の通電より後の非誘発」かどうかの判定用） */
let sessionLesionCount = 0;

export function currentSession(): ProtocolSession | null { return session; }

export function startProtocol(engine: SimulationEngine, config: ProtocolConfig) {
  stopProtocol();
  sessionStart = protocolStartState(engine, config.site);
  session = new ProtocolSession(engine, config);
  sessionEngine = engine;
  sessionRecorded = false;
  sessionLesionCount = engine.lesions.length;
  useSim.getState().bumpProtocol();
}

export function stopProtocol() {
  if (session && !session.done) session.stop();
  recordSessionIfDone();
  useSim.getState().bumpProtocol();
}

/** 毎フレーム呼ぶ（Scene） */
export function updateProtocol() {
  updateEntrainment();
  if (!session || session.done) return;
  const before = session.results.length + session.status;
  session.update();
  if (session.results.length + session.status !== before) useSim.getState().bumpProtocol();
  recordSessionIfDone();
}

/**
 * 根治の判定：シナリオの構造的な基準 ＋「最後の通電より後に行った刺激プロトコルで非誘発」。
 * 非誘発の確認は、表示中のエンジンで刺激パネルから行う（複製で走らせると画面が止まるため）。
 */
export function checkCure(engine: SimulationEngine, id: ArrhythmiaId): CureCheck[] {
  const checks = SCENARIOS[id].structuralChecks(engine);
  checks.push(reconnectionCheck(engine, SCENARIOS[id]));
  const spontaneous = SCENARIOS[id].induction.kind === 'spontaneous';
  const afterLastLesion = !!session && session.done && sessionLesionCount === engine.lesions.length && engine.lesions.length > 0;
  const noninducible = spontaneous
    ? engine.lesions.length > 0 && engine.rhythm.state !== 'tachycardia' && engine.rhythm.state !== 'pacing'
    : afterLastLesion && session!.status === 'noninducible';
  checks.push({
    id: 'noninducible',
    label: spontaneous ? 'AF が止まり、再発していない' : '最後の通電の後に、刺激プロトコルで非誘発を確認した',
    ok: noninducible,
  });
  useSim.getState().setCureChecks(checks);
  return checks;
}

// ───────────── 頻拍中の心室刺激（エントレインメント、4-B） ─────────────

let entrainment: EntrainmentSession | null = null;

export function currentEntrainment(): EntrainmentSession | null { return entrainment; }

/** 頻拍中に、表示中のエンジンで右室から「頻拍周期 − offsetMs」で刺激する（画面で刺激と心内電位が見える） */
export function startEntrainment(engine: SimulationEngine, offsetMs: number) {
  entrainment = new EntrainmentSession(engine, offsetMs);
  useSim.getState().bumpProtocol();
}

function updateEntrainment() {
  if (!entrainment || entrainment.done) return;
  entrainment.step();
  if (entrainment.done) useSim.getState().bumpProtocol();
}

/** エントレインメントの設問：AVNRT・AVRT・AT のどれかを答える */
export function answerEntrainment(engine: SimulationEngine, id: ArrhythmiaId, value: 'avnrt' | 'avrt' | 'at'): boolean {
  const correct = value === tachycardiaMechanism(id);
  recordLearningEvent(engine, id, { kind: 'answer', time: engine.time, question: ENTRAINMENT_QUESTION, value, correct });
  return correct;
}

// ───────────── 学習ゴール（Phase 6） ─────────────

/** エンジン（症例）ごとのゴールの達成状況。症例をリセットすると消える */
const trackers = new Map<SimulationEngine, GoalTracker>();

export function getGoalTracker(engine: SimulationEngine, id: ArrhythmiaId): GoalTracker {
  let t = trackers.get(engine);
  if (!t) { t = new GoalTracker(SCENARIOS[id].goals); trackers.set(engine, t); }
  return t;
}

/** 終わった刺激プロトコルを、その症例の学習の出来事として 1 回だけ記録する */
function recordSessionIfDone() {
  if (!session || !session.done || sessionRecorded || !sessionEngine || !sessionStart) return;
  sessionRecorded = true;
  const t = trackers.get(sessionEngine);
  t?.record(protocolEvent(sessionEngine, session, sessionLesionCount, sessionStart));
}

/** 学習の出来事を記録する（設問への回答など） */
export function recordLearningEvent(engine: SimulationEngine, id: ArrhythmiaId, e: LearningEvent) {
  getGoalTracker(engine, id).record(e);
  useSim.getState().bumpGoals();
}

/** AFL の旋回方向の設問に答える。正解なら true、頻拍中でない・読めないときは null */
export function answerFlutterDirection(engine: SimulationEngine, id: ArrhythmiaId, value: 'ccw' | 'cw'): boolean | null {
  const actual = flutterDirection(engine);
  if (!actual) return null;
  recordLearningEvent(engine, id, { kind: 'answer', time: engine.time, question: 'afl-direction', value, correct: value === actual });
  return value === actual;
}

/** 待機時間（分）：浮腫の回復だけを進め（伝播は計算しない）、学習の出来事として記録する（再伝導の確認） */
export function waitProcedure(engine: SimulationEngine, id: ArrhythmiaId, minutes: number) {
  engine.ablation.wait(minutes);
  recordLearningEvent(engine, id, { kind: 'wait', time: engine.time, minutes, lesionCount: engine.lesions.length });
  const s = useSim.getState();
  s.setCureChecks(null);
  s.bumpPlacement();
}

/** アデノシン負荷（浮腫の効果を 20 秒消す）を記録する（再伝導の確認） */
export function giveAdenosine(engine: SimulationEngine, id: ArrhythmiaId) {
  engine.ablation.giveAdenosine();
  recordLearningEvent(engine, id, { kind: 'adenosine', time: engine.time, lesionCount: engine.lesions.length });
  useSim.getState().setCureChecks(null);
}

/** 副伝導路の部位の設問に答える（部位を伏せた WPW）。正解なら true、副伝導路がなければ null */
export function answerApSite(engine: SimulationEngine, id: ArrhythmiaId, value: ApSite): boolean | null {
  const actual = engine.conduction.ap?.site;
  if (!actual) return null;
  recordLearningEvent(engine, id, { kind: 'answer', time: engine.time, question: AP_SITE_QUESTION, value, correct: value === actual });
  return value === actual;
}

/** para-Hisian 刺激の設問：逆行性伝導の経路（房室結節か副伝導路か）を答える */
export function answerParaHisian(engine: SimulationEngine, id: ArrhythmiaId, value: 'node' | 'ap'): boolean {
  const correct = value === retrogradeRoute(engine);
  recordLearningEvent(engine, id, { kind: 'answer', time: engine.time, question: PARA_HISIAN_QUESTION, value, correct });
  return correct;
}

/** 定期的に呼ぶ（Scene）：ゴールを判定し、新しく達成したら UI に知らせる */
export function updateGoals(engine: SimulationEngine, id: ArrhythmiaId) {
  const done = getGoalTracker(engine, id).update(engine, getPoints(engine).points);
  if (done.length) useSim.getState().bumpGoals();
}
