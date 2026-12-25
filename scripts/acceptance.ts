/**
 * 合格条件表（臨床の確認）を、エンジンを動かして測り直し、実測値つきの表にして出す。
 *
 *   npm run accept                      画面に表を出す（全 14 件。数分かかる）
 *   npm run accept -- --out 結果.md     ファイルにも書く
 *   npm run accept -- --only E-05       番号を指定して 1 件だけ動かす
 *
 * 条件の一覧と、臨床としての意味は docs/ACCEPTANCE.md を正とする。ここは「どう測るか」だけを書く。
 *
 * 単体テスト（npm run test）との違い：
 *   npm run test … 電気生理モデル・病変モデル・内部の約束が守られているか（開発者が読む）
 *   これ         … 臨床として起こるべきことが起きるか（伊藤先生、不整脈専門医・CE のレビュアーが読む）
 * 同じエンジンを使うが、この表は実測値を必ず並べて出す。合格・不合格だけにしない。
 */
import { writeFileSync } from 'node:fs';
import { SimulationEngine } from '../src/core/sim/SimulationEngine';
import { loadParametricSync } from '../src/core/geometry/ChamberLoader';
import { avnrtScenario } from '../src/core/arrhythmia/avnrt';
import { wpwScenario } from '../src/core/arrhythmia/wpw';
import { aflCtiScenario } from '../src/core/arrhythmia/aflCti';
import { afScenario } from '../src/core/arrhythmia/af';
import { atScenario } from '../src/core/arrhythmia/at';
import { tryInduce, verifyCure } from '../src/core/arrhythmia/common';
import { applyStandardAblation } from '../src/core/research/strategies';
import { totalActivationMs } from '../src/core/research/batch';
import { ablateAt } from '../src/core/ablation/simpleAblation';
import { runEntrainment, ENTRAINMENT_CRITERIA } from '../src/core/pacing/entrainment';
import { paraHisianResponse } from '../src/core/pacing/paraHisian';
import { rfDoseRate, rfDepthFromDose, lesionIndexPct } from '../src/core/ablation/rf';
import { PV_NAMES, PV_OSTIUM, REGION_ID, type PvName } from '../src/core/geometry/regions';
import { AF_TRIGGER_PVS } from '../src/core/arrhythmia/af';
import { ABLATION, AV_NODE } from '../src/core/params';
import type { ArrhythmiaScenario, CureCheck } from '../src/core/types';

// ---------------------------------------------------------------- 測るための道具

/** 症例を作る（解剖の寸法セットはシナリオの指定どおり） */
function make(sc: ArrhythmiaScenario, options?: Record<string, unknown>): SimulationEngine {
  const e = new SimulationEngine(loadParametricSync(sc.anatomy));
  sc.setupSubstrate(e, options as never);
  return e;
}

/** テストと同じ短い刺激プロトコル（結果は既定値と変わらないことを単体テストで確認済み） */
const FAST = { s1Beats: 4, s2StartMs: 360, observeMs: 1200 };
const FAST_AP = { s1Beats: 4, s2StartMs: 300, observeMs: 1200 };
const BURST = { observeMs: 1000 };

/** 誘発して、頻拍になったエンジンを返す */
function induced(sc: ArrhythmiaScenario, overrides: object, options?: Record<string, unknown>) {
  const r = tryInduce(make(sc, options), sc, overrides);
  if (!r.induced) throw new Error('誘発できなかった');
  r.engine.tick(2000);
  return r.engine;
}

/** 根治の判定の結果を 1 行の文にする（×が付いた項目だけ名前を出す） */
const cureSummary = (checks: CureCheck[]) => {
  const ng = checks.filter((c) => !c.ok);
  return ng.length ? `${checks.length - ng.length}／${checks.length} 項目（×：${ng.map((c) => c.id).join('、')}）` : `${checks.length}／${checks.length} 項目すべて ○`;
};

/** PV の口の帯をすべて焼いて隔離する（単体テストと同じやり方） */
function isolatePv(e: SimulationEngine, pv: PvName) {
  const id = REGION_ID[PV_OSTIUM[pv]];
  e.mesh.regionOfVertex.forEach((r, v) => { if (r === id) ablateAt(e, e.query.position(v)); });
}

/**
 * 画面と同じ RF（既定 40 W・45 秒）で、三尖弁輪の目印から CTI に沿って約 4 mm ごとに焼く。
 * stopShortMm だけ IVC の口の手前で止めると、線の端に隙間が残る
 */
function rfCtiLine(e: SimulationEngine, { stopShortMm = 0, powerW = 40, durationS = 45 } = {}) {
  const a = e.model.anatomy.anchors, p = a.ctiTv.point, q = a.ctiIvc.point;
  const len = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z), end = (len - stopShortMm) / len;
  const cti: number[] = [];
  e.mesh.regionOfVertex.forEach((r, v) => { if (r === REGION_ID.cti || r === REGION_ID.ivc) cti.push(v); });
  const n = Math.ceil((len - stopShortMm) / 4);
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * end;
    const point = e.query.closestPoint({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t }, cti).point;
    e.setPlacement('abl', { kind: 'free', point, heightMm: 1, rotationDeg: 0 });
    e.ablation.rf = { powerW, durationS };
    if (e.ablation.start('rf') !== null) throw new Error('通電を始められなかった');
    e.ablation.speed = 250;
    while (e.ablation.active) e.ablation.step(e.sampleMs);
  }
}

const fix = (x: number | null | undefined, d = 0) => (x == null ? '—' : x.toFixed(d));

// ---------------------------------------------------------------- 合格条件

// 各項目：
//   id       番号（docs/ACCEPTANCE.md と対応させる）
//   title    何を確かめるか（臨床の言葉で書く）
//   expect   合格条件（この文のとおりに判定する）
//   basis    根拠の種類。'電気生理' = 教科書的な電気生理／'モデル' = 教育用近似（仮定値）／'手技' = 手技の約束
interface Check {
  id: string;
  title: string;
  expect: string;
  basis: '電気生理' | 'モデル' | '手技';
  measure: () => { ok: boolean; value: string };
}

const CHECKS: Check[] = [
  {
    id: 'E-01',
    title: '洞調律の心房の興奮が、正常な速さで広がる',
    expect: '正常な解剖・伝導の症例で、洞結節から両心房のすべてが興奮し終わるまでが 130 ms 未満（P 波幅の正常上限 120 ms に、PV・心耳の先端まで含めた分を足した目安）',
    basis: '電気生理',
    measure() {
      const normal = totalActivationMs(make(avnrtScenario));
      // AF の症例は PV スリーブの伝導をわざと遅くしてある（0.5 mm/ms）ので、この値では判定しない（参考）
      const af = totalActivationMs(make(afScenario));
      return { ok: normal < 130, value: `総興奮時間 正常 ${fix(normal)} ms（参考：AF の症例は PV スリーブが遅いため ${fix(af)} ms）` };
    },
  },
  {
    id: 'E-02',
    title: 'AVNRT は、二重伝導路の飛び（jump）をきっかけに始まる',
    expect: '期外刺激の連結期を縮めていくと AH が 50 ms 以上飛び、そのあとエコーから頻拍が始まる。頻拍周期は 220〜400 ms で、心房と心室がほぼ同時に興奮する（25 ms 以内）',
    basis: '電気生理',
    measure() {
      const r = tryInduce(make(avnrtScenario), avnrtScenario, FAST);
      if (!r.induced) return { ok: false, value: '誘発できなかった' };
      const ah = r.session!.results.map((x) => x.ahMs).filter((x): x is number => x !== null);
      const jump = Math.max(...ah.slice(1).map((x, i) => x - ah[i]));
      const e = r.engine;
      const cl = e.rhythm.currentCycleLength(e.time)!;
      const v = e.conduction.vTimes[e.conduction.vTimes.length - 1];
      const a = e.conduction.exitLog.filter((x) => x.via === 'fast').map((x) => x.time);
      const gap = Math.abs(a.reduce((m, t) => (Math.abs(t - v) < Math.abs(m - v) ? t : m), Infinity) - v);
      const ok = jump >= 50 && cl > 220 && cl < 400 && gap < 25;
      return { ok, value: `AH の飛び ${fix(jump)} ms、頻拍周期 ${fix(cl)} ms、A と V の差 ${fix(gap)} ms` };
    },
  },
  {
    id: 'E-03',
    title: '遅伝導路だけを焼けば治り、房室伝導は残る',
    expect: '遅伝導路の部位を RF（30 W・30 秒）で焼くと根治の基準をすべて満たし、そのあとも洞調律が His 束を通って心室に伝わる（房室ブロックにしない）',
    basis: '手技',
    measure() {
      const e = make(avnrtScenario);
      applyStandardAblation(e, 'avnrt', { energy: 'rf', powerW: 30, durationS: 30 });
      const checks = verifyCure(e, avnrtScenario, FAST);
      e.tick(4000);
      const beats = e.conduction.vBeats.filter((b) => b.time > e.time - 3000);
      const conducted = beats.length > 0 && beats.every((b) => b.source === 'his');
      const ok = checks.every((c) => c.ok) && conducted;
      return { ok, value: `根治の判定 ${cureSummary(checks)}。通電後の心室の拍 ${beats.length} 拍（すべて His 経由：${conducted ? 'はい' : 'いいえ'}）` };
    },
  },
  {
    id: 'E-04',
    title: 'WPW はデルタ波で分かり、副伝導路を焼くと消える',
    expect: '洞調律で心室が副伝導路から先に興奮し PR が 120 ms 未満。副伝導路を焼くとデルタ波が消え（心室の拍がすべて His 経由になり）、同じ刺激で誘発されない',
    basis: '電気生理',
    measure() {
      const before = make(wpwScenario);
      before.tick(2000);
      const beat = before.conduction.vBeats.filter((b) => b.time > 800)[0];
      const pr = beat.time - 800;
      const preexcited = beat.source === 'ap';
      const e = make(wpwScenario);
      for (const v of e.conduction.ap!.vertices) ablateAt(e, e.query.position(v));
      e.tick(2500);
      const checks = verifyCure(e, wpwScenario, FAST_AP);
      const after = e.conduction.vBeats.filter((b) => b.time > e.time - 2000);
      const gone = after.length > 0 && after.every((b) => b.source === 'his');
      const ok = preexcited && pr < 120 && gone && checks.every((c) => c.ok);
      return { ok, value: `PR ${fix(pr)} ms（副伝導路から先に興奮：${preexcited ? 'はい' : 'いいえ'}）、通電後にデルタ波消失：${gone ? 'はい' : 'いいえ'}、根治の判定 ${cureSummary(checks)}` };
    },
  },
  {
    id: 'E-05',
    title: '通常型心房粗動は、CTI の線を完成させると止まる',
    expect: '粗動周期が 220〜260 ms。三尖弁輪から IVC の口まで RF（40 W・45 秒）の線を引くと、両方向性ブロックと非誘発を含む根治の基準をすべて満たす',
    basis: '手技',
    measure() {
      const t = induced(aflCtiScenario, BURST);
      const cl = t.rhythm.currentCycleLength(t.time)!;
      const e = make(aflCtiScenario);
      rfCtiLine(e);
      const checks = verifyCure(e, aflCtiScenario, BURST);
      const ok = cl > 220 && cl < 260 && checks.every((c) => c.ok);
      return { ok, value: `粗動周期 ${fix(cl)} ms、根治の判定 ${cureSummary(checks)}` };
    },
  },
  {
    id: 'E-06',
    title: '線が IVC まで届いていないと、粗動は止まらない',
    expect: 'RF の線を IVC の口の 8 mm 手前で止めると、線は未完成と判定され、同じ刺激で粗動がまた誘発される',
    basis: '手技',
    measure() {
      const e = make(aflCtiScenario);
      rfCtiLine(e, { stopShortMm: 8 });
      const line = aflCtiScenario.structuralChecks(e).find((c) => c.id === 'cti-line')!.ok;
      const again = tryInduce(e, aflCtiScenario, BURST).induced;
      const ok = !line && again;
      return { ok, value: `線の完成 ${line ? '○（隙間を見逃している）' : '×（未完成と判定）'}、粗動の再誘発 ${again ? 'あり' : 'なし'}` };
    },
  },
  {
    id: 'E-07',
    title: '心房細動は、4 本すべての肺静脈を隔離してはじめて根治の基準を満たす',
    expect: 'トリガーのある肺静脈だけを隔離すると細動は止まるが根治の基準は満たさず、4 本すべてを隔離すると entrance block・exit block・非誘発がすべて成立する',
    basis: '手技',
    measure() {
      const one = make(afScenario);
      for (const pv of AF_TRIGGER_PVS) isolatePv(one, pv);
      const partial = verifyCure(one, afScenario, {});
      const all = make(afScenario);
      for (const pv of PV_NAMES) isolatePv(all, pv);
      const full = verifyCure(all, afScenario, {});
      const stopped = partial.find((c) => c.id === 'noninducible')!.ok;
      const ok = stopped && !partial.every((c) => c.ok) && full.every((c) => c.ok);
      return { ok, value: `1 本だけ：非誘発 ${stopped ? '○' : '×'}・根治の判定 ${cureSummary(partial)}／4 本すべて：${cureSummary(full)}` };
    },
  },
  {
    id: 'E-08',
    title: '浅い通電は、待つと伝導が戻る（浮腫で止まって見えているだけ）',
    expect: 'CTI に弱めの RF（30 W・30 秒。E-05 の 40 W・45 秒より浅い）の線を引くと、通電の直後は線の完成と両方向性ブロックを満たすのに、浮腫が引いた状態（待機・アデノシン負荷に相当）では満たさない',
    basis: 'モデル',
    measure() {
      const e = make(aflCtiScenario);
      rfCtiLine(e, { powerW: 30, durationS: 30 });
      const acute = aflCtiScenario.structuralChecks(e).every((c) => c.ok);
      const late = e.ablation.field.withoutEdema(() => aflCtiScenario.structuralChecks(e).every((c) => c.ok));
      const depth = e.lesions.map((l) => l.transmurality * 100);
      const ok = acute && !late;
      return {
        ok,
        value: `通電の直後 ${acute ? '○' : '×'} → 浮腫が引いた後 ${late ? '○' : '×'}（貫壁性 最小 ${fix(Math.min(...depth))} %・平均 ${fix(depth.reduce((a, b) => a + b, 0) / depth.length)} %）`,
      };
    },
  },
  {
    id: 'E-09',
    title: '同じ通電でも、壁が厚い部位は貫壁にならない',
    expect: '30 W・20 g の 30 秒（病変指標が 100 % になる通電）で、左房後壁（壁厚 2 mm）は貫壁するが、CTI の三尖弁輪側（壁厚 5 mm）は貫壁性 70 % 以下にとどまる',
    basis: 'モデル',
    measure() {
      const wall = ABLATION.wallThicknessMm;
      const dose = (s: number) => rfDoseRate(30, 20) * s;
      const depth = rfDepthFromDose(dose(30));
      const la = depth / wall.la;
      const cti = depth / wall.ctiTv;
      const index = lesionIndexPct(dose(30), 'posterior');
      // 60 秒まで延ばせば CTI 弁輪側もほぼ貫壁する（99 %）。境目が近いので判定には使わず、参考として出す
      const cti60 = rfDepthFromDose(dose(60)) / wall.ctiTv;
      const ok = la >= 1 && cti <= 0.7;
      return {
        ok,
        value: `30 秒（病変指標 ${fix(index)} %、深さ ${fix(depth, 1)} mm）：左房後壁（${wall.la} mm）${fix(Math.min(1, la) * 100)} %、CTI 弁輪側（${wall.ctiTv} mm）${fix(cti * 100)} %（参考：60 秒まで延ばすと CTI 弁輪側も ${fix(Math.min(1, cti60) * 100)} %）`,
      };
    },
  },
  {
    id: 'E-10',
    title: 'エントレインメントで AVNRT と副伝導路の頻拍を見分けられる',
    expect: '頻拍周期 − 20 ms の右室刺激で、AVNRT は PPI − TCL と SA − VA がどちらも目安を超え、自由壁の副伝導路による AVRT はどちらも目安を下回る',
    basis: '電気生理',
    measure() {
      const a = runEntrainment(induced(avnrtScenario, FAST), 20);
      const w = runEntrainment(induced(wpwScenario, FAST_AP, { apSite: 'leftFreeWall' }), 20);
      const ok = a.entrained && w.entrained
        && a.ppiMinusTclMs! > ENTRAINMENT_CRITERIA.ppiMinusTclMs && a.saMinusVaMs! > ENTRAINMENT_CRITERIA.saMinusVaMs
        && w.ppiMinusTclMs! < ENTRAINMENT_CRITERIA.ppiMinusTclMs && w.saMinusVaMs! < ENTRAINMENT_CRITERIA.saMinusVaMs;
      return {
        ok,
        value: `AVNRT：PPI−TCL ${fix(a.ppiMinusTclMs)}・SA−VA ${fix(a.saMinusVaMs)} ms／AVRT（左側自由壁）：${fix(w.ppiMinusTclMs)}・${fix(w.saMinusVaMs)} ms（目安 ${ENTRAINMENT_CRITERIA.ppiMinusTclMs}・${ENTRAINMENT_CRITERIA.saMinusVaMs} ms）`,
      };
    },
  },
  {
    id: 'E-11',
    title: 'para-Hisian 刺激で、逆行の通り道を見分けられる',
    expect: '房室結節だけのとき（AVNRT）は、出力を下げると S-A が延びる。中隔の副伝導路があるときは、出力を下げても S-A が変わらない（5 ms 以内）',
    basis: '電気生理',
    measure() {
      const node = paraHisianResponse(make(avnrtScenario), avnrtScenario);
      const ap = paraHisianResponse(make(wpwScenario, { apSite: 'posteroseptal' }), wpwScenario);
      const dNode = node.low.saHisMs! - node.high.saHisMs!;
      const dAp = Math.abs(ap.low.saHisMs! - ap.high.saHisMs!);
      const ok = dNode >= 20 && dAp <= 5 && node.low.route === 'node' && ap.low.route === 'ap';
      return { ok, value: `S-A の延び 房室結節のみ +${fix(dNode)} ms／中隔副伝導路 ${fix(dAp)} ms（判定：${node.low.route === 'node' ? '房室結節' : '?'}／${ap.low.route === 'ap' ? '副伝導路' : '?'}）` };
    },
  },
  {
    id: 'E-12',
    title: 'アデノシンの効き方で、頻拍の種類が分かれる',
    expect: 'アデノシン負荷（房室結節を 6 秒止める）で、AVNRT は停止するが、巣状心房頻拍は心室への伝導だけが途切れて頻拍は続く',
    basis: '電気生理',
    measure() {
      const n = induced(avnrtScenario, FAST);
      n.ablation.giveAdenosine();
      n.tick(AV_NODE.adenosine.blockMs + 6000);
      const avnrtStopped = n.rhythm.state !== 'tachycardia';
      const a = induced(atScenario, {});
      const t0 = a.time;
      a.ablation.giveAdenosine();
      a.tick(AV_NODE.adenosine.blockMs - 500);
      const blocked = a.conduction.vBeats.filter((b) => b.time > t0 + 1000 && b.time < a.time).length === 0;
      a.tick(6000);
      const atContinues = a.rhythm.state === 'tachycardia';
      const ok = avnrtStopped && blocked && atContinues;
      return { ok, value: `AVNRT：${avnrtStopped ? '停止' : '続く'}／巣状 AT：ブロック中の心室の拍 ${blocked ? 'なし' : 'あり'}・頻拍は ${atContinues ? '続く' : '停止'}` };
    },
  },
  {
    id: 'E-13',
    title: 'His 束の近くを焼こうとすると注意が出る',
    expect: 'His 部位から 5 mm 以内に ABL の先端を置いて通電すると、画面に His 部位が近いことの注意が出る',
    basis: '手技',
    measure() {
      const e = make(avnrtScenario);
      e.setPlacement('abl', { kind: 'free', point: e.model.anatomy.anchors.his.point, heightMm: 1, rotationDeg: 0 });
      e.ablation.rf = { powerW: 30, durationS: 5 };
      if (e.ablation.start('rf') !== null) return { ok: false, value: '通電を始められなかった' };
      e.ablation.speed = 250;
      let message: string | undefined;
      while (e.ablation.active) { e.ablation.step(e.sampleMs); message ??= e.ablation.metrics()?.message; }
      const d = e.ablation.metrics()?.hisDistanceMm;
      const ok = !!message?.includes('His') && (d ?? 99) < ABLATION.hisWarningMm;
      return { ok, value: `His 部位までの距離 ${fix(d, 1)} mm、注意の文：${message ? `「${message.split('／')[0]}」` : 'なし'}` };
    },
  },
  {
    id: 'E-14',
    title: '同じ症例をくり返すと、同じ結果になる',
    expect: 'AVNRT を同じ手順で 2 回たどると、誘発の成否・頻拍周期・通電後の判定が完全に一致する（学生全員に同じ症例を見せられる）',
    basis: 'モデル',
    measure() {
      const once = () => {
        const r = tryInduce(make(avnrtScenario), avnrtScenario, FAST);
        const cl = r.engine.rhythm.currentCycleLength(r.engine.time);
        const e = make(avnrtScenario);
        applyStandardAblation(e, 'avnrt', { energy: 'rf', powerW: 30, durationS: 30 });
        return JSON.stringify({ induced: r.induced, cl, checks: verifyCure(e, avnrtScenario, FAST).map((c) => [c.id, c.ok]) });
      };
      const [a, b] = [once(), once()];
      return { ok: a === b, value: a === b ? '2 回の結果が完全に一致' : '2 回の結果が食い違う' };
    },
  },
];

// ---------------------------------------------------------------- 実行して表にする

function main() {
  const args = process.argv.slice(2).filter((a) => a !== '--');
  const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;
  const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
  const checks = only ? CHECKS.filter((c) => c.id === only) : CHECKS;
  if (!checks.length) {
    console.error(`番号 ${only} の条件がありません。番号：${CHECKS.map((c) => c.id).join(', ')}`);
    process.exit(2);
  }

  const rows: (Check & { ok: boolean; value: string; sec: number })[] = [];
  for (const c of checks) {
    const t0 = Date.now();
    let r: { ok: boolean; value: string };
    try {
      r = c.measure();
    } catch (err) {
      r = { ok: false, value: `計算できなかった：${(err as Error).message}` };
    }
    const sec = (Date.now() - t0) / 1000;
    rows.push({ ...c, ...r, sec });
    console.error(`${c.id} ${r.ok ? '○' : '×'} ${c.title}（${sec.toFixed(1)} 秒）`);
  }

  const failed = rows.filter((r) => !r.ok);
  const md = [
    '# 合格条件の確認結果',
    '',
    `実行：${new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}（日本時間）　合格 ${rows.length - failed.length} ／ ${rows.length} 件`,
    '',
    'この表はエンジンを動かして測り直した結果で、前の実行の記録は使っていない。',
    '条件の文と臨床としての意味は docs/ACCEPTANCE.md を参照。',
    '',
    '| 番号 | 確かめること | 合格条件 | 実測値 | 判定 | 根拠 |',
    '|---|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.id} | ${r.title} | ${r.expect} | ${r.value} | ${r.ok ? '○' : '**×**'} | ${r.basis} |`),
    '',
    '根拠の種類：電気生理 = 教科書的な電気生理／モデル = 教育用近似（仮定値。臨床の基準値ではない）／手技 = 手技の約束',
    '',
  ].join('\n');

  console.log(md);
  if (out) { writeFileSync(out, md); console.error(`書き出し：${out}`); }
  process.exitCode = failed.length ? 1 : 0;
}

main();
