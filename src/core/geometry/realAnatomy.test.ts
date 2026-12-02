import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { setRealAnatomy, realAnatomyModel, realAnatomyVariant, REAL_ANATOMY } from './realAnatomy';
import { pvRingPoints } from '../research/strategies';
import { svcIsolated, svcLengthMm, svcRingPoints } from '../arrhythmia/svc';
import { PV_NAMES } from './regions';
import { flutterDirection } from '../learning/flutter';
import { SimulationEngine } from '../sim/SimulationEngine';
import { SCENARIOS } from '../arrhythmia';
import { tryInduce, verifyCure } from '../arrhythmia/common';
import { applyStandardAblation } from '../research/strategies';
import { isolatedPvs } from '../arrhythmia/pv';

/** 実形状（CT・健康成人 20 例の平均の形、Rodero ら 2021、CC BY 4.0）：public/models の GLB とラベル JSON */
const model = setRealAnatomy(readFileSync(`public/${REAL_ANATOMY.files.glb}`), JSON.parse(readFileSync(`public/${REAL_ANATOMY.files.labels}`, 'utf8')));

describe('実形状の解剖モデル（試験版）', () => {
  it('読み込める：LA・RA、開口は LA 5（僧帽弁輪・PV 4 本）・RA 4（三尖弁輪・SVC・IVC・CS 口）。洞調律の興奮が両心房の全体に届く', () => {
    expect(model.source).toBe('gltf');
    expect(model.mesh.parts!.map((p) => p.chamber)).toEqual(['LA', 'RA']);
    expect(model.anatomy.la.pvs).toHaveLength(4);
    expect(model.anatomy.ra.openings.length).toBe(4);
    const e = new SimulationEngine(model);
    e.sinusEnabled = false;
    const t0 = e.time;
    e.ca.stimulate(e.sinusVertex);
    e.tick(400);
    expect(Array.from(e.ca.tissue.lastActivation).every((t) => t >= t0)).toBe(true);
  });

  it('症例ごとの形：AFL は右房を拡大した形、SVC トリガーの AF は SVC を延ばした形、ほかは元の形', () => {
    expect(realAnatomyVariant('normal')).toBe('base');
    expect(realAnatomyVariant('afRemodeled', { afType: 'pv' })).toBe('base');
    expect(realAnatomyVariant('afRemodeled', { afType: 'pvSvc' })).toBe('svc');
    expect(realAnatomyVariant('aflRemodeled')).toBe('afl');
  });

  it('AF（SVC トリガー）：SVC を延ばした形で SVC は 20 mm 以上。PVI だけでは AF が続き、SVC の隔離（SVC と右房本体の境目）で止まる。洞結節は焼けない', () => {
    const m = realAnatomyModel('svc')!;
    const e = new SimulationEngine(m);
    SCENARIOS.af.setupSubstrate(e, { afType: 'pvSvc' }); e.caseOptions = { afType: 'pvSvc' };
    expect(svcLengthMm(e)).toBeGreaterThan(20);
    const rf = (pts: { x: number; y: number; z: number }[]) => { for (const p of pts) { e.setPlacement('abl', { kind: 'free', point: p, heightMm: 1, rotationDeg: 0 }); e.ablation.rf = { powerW: 35, durationS: 30 }; if (e.ablation.start('rf') === null) { e.ablation.speed = 250; while (e.ablation.active) e.ablation.step(e.sampleMs); } } };
    e.tick(6000);
    rf(PV_NAMES.flatMap((pv) => pvRingPoints(e, pv, 4)));
    e.tick(8000);
    expect(e.rhythm.state).toBe('tachycardia');
    rf(svcRingPoints(e, 4));
    expect(svcIsolated(e)).toBe(true);
    e.tick(8000);
    expect(e.rhythm.state).not.toBe('tachycardia');
    expect(e.ca.tissue.viability[e.sinusVertex]).toBeGreaterThan(0);
  }, 300_000);

  it('通常型 AFL（反時計回り）：右房を拡大した形で CTI は 20 mm 以上。CS 口からのバーストで反時計回りの粗動（周期 220〜270 ms）、CTI の線で根治', () => {
    const m = realAnatomyModel('afl')!;
    expect(m.anatomy.ctiLengthMm).toBeGreaterThan(20);
    const sc = SCENARIOS.afl_cti;
    const e0 = new SimulationEngine(m); sc.setupSubstrate(e0);
    const r = tryInduce(e0, sc, { observeMs: 1000 });
    expect(r.induced).toBe(true);
    const cl = r.engine.rhythm.currentCycleLength(r.engine.time)!;
    expect(cl).toBeGreaterThan(220); expect(cl).toBeLessThan(270);
    expect(flutterDirection(r.engine)).toBe('ccw');
    const e = new SimulationEngine(m); sc.setupSubstrate(e);
    applyStandardAblation(e, 'afl_cti', { energy: 'rf', powerW: 40, durationS: 45, spacingMm: 4 });
    expect(verifyCure(e, sc, { observeMs: 1000 }).every((c) => c.ok)).toBe(true);
  }, 300_000);

  it('AF（PV トリガー）：標準の PVI（PV の領域と LA 本体の境目を焼く）で 4 本とも隔離される', () => {
    const e = new SimulationEngine(model);
    SCENARIOS.af.setupSubstrate(e, { afType: 'pv' });
    applyStandardAblation(e, 'af', { energy: 'rf', powerW: 35, durationS: 30, spacingMm: 4 });
    expect(isolatedPvs(e).sort()).toEqual(['LIPV', 'LSPV', 'RIPV', 'RSPV']);
  }, 120_000);

  it('通常型 AFL（時計回り）：低位外側 RA からのバーストで時計回りの粗動、CTI の線で根治', () => {
    const m = realAnatomyModel('afl')!;
    const sc = SCENARIOS.afl_cti_cw;
    const e0 = new SimulationEngine(m); sc.setupSubstrate(e0);
    const r = tryInduce(e0, sc, { observeMs: 1000 });
    expect(r.induced).toBe(true);
    expect(flutterDirection(r.engine)).toBe('cw');
    const e = new SimulationEngine(m); sc.setupSubstrate(e);
    applyStandardAblation(e, 'afl_cti_cw', { energy: 'rf', powerW: 40, durationS: 45, spacingMm: 4 });
    expect(verifyCure(e, sc, { observeMs: 1000 }).every((c) => c.ok)).toBe(true);
  }, 300_000);

  it('AVNRT：誘発でき、遅伝導路の通電で根治する', () => {
    const sc = SCENARIOS.avnrt;
    const e0 = new SimulationEngine(model); sc.setupSubstrate(e0);
    expect(tryInduce(e0, sc, { s1Beats: 4, s2StartMs: 360, observeMs: 1200 }).induced).toBe(true);
    const e = new SimulationEngine(model); sc.setupSubstrate(e);
    applyStandardAblation(e, 'avnrt', { energy: 'rf', powerW: 35, durationS: 30 });
    e.tick(2000);
    expect(verifyCure(e, sc, { s1Beats: 4, s2StartMs: 360, observeMs: 1200 }).every((c) => c.ok)).toBe(true);
  }, 300_000);
});
