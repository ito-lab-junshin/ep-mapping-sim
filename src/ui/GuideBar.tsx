import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SYSTEMS } from '../systems';
import { useSim } from '../state/store';
import type { TutorialContext, TutorialStep } from '../core/learning/tutorials';
import { guideOf, progressRatio, type GuideProgress } from '../core/learning/guide';
import { ablationTargets } from '../core/learning/targets';

/**
 * ガイド付き練習（docs/DESIGN.md §11.3）の表示部品。
 *  - GuideLine：操作の 1 行と進捗バー（チュートリアルの欄の中）
 *  - GuideOverlay：画面の上に固定して出す「次はこれ」の帯と、手順が済んだときの ✓（どのレイアウトでも、小窓を閉じていても見える）
 *  - useSpotlight：いま押すべき操作（data-spot）だけを光らせる
 *  - chime：手順が済んだときの短い音（設定で消せる）
 * ep-doctor.js（アーティファクトの医師の声）は .tutorial の見出しと .tutorial-title を見ているので、ここでは新しいクラス名だけを使う。
 */

export function GuideLine(props: { step: TutorialStep; ctx: TutorialContext | null }) {
  const theme = SYSTEMS[useSim((s) => s.system)];
  const g = guideOf(props.step);
  const p = props.ctx && g.progress ? g.progress(props.ctx) : null;
  const targetHint = useSim((s) => s.targetHint);
  const setTargetHint = useSim((s) => s.setTargetHint);
  const engine = props.ctx?.engine ?? null, arr = props.ctx?.ui.arrhythmia ?? null;
  const hasTargets = useMemo(() => !!engine && !!arr && !!ablationTargets(engine, arr, props.step.id), [engine, arr, props.step.id]);
  return (
    <div className="guide-line">
      <p className="guide-action"><span className="guide-arrow" style={{ color: theme.colors.accent }}>▶</span> {g.action}</p>
      {p && <Progress p={p} color={theme.colors.accent} />}
      {hasTargets && (
        <label className="check guide-target"><input type="checkbox" checked={targetHint} onChange={(e) => setTargetHint(e.target.checked)} /> 3D に目標の点線（黄色）を出す（教育用の補助）</label>
      )}
    </div>
  );
}

function Progress({ p, color }: { p: GuideProgress; color: string }) {
  const r = progressRatio(p);
  return (
    <div className="guide-progress" role="progressbar" aria-valuemin={0} aria-valuemax={p.target} aria-valuenow={p.value} aria-label={p.label}>
      <span className="guide-progress-label">{p.label} {p.value}{p.unit ? ` ${p.unit}` : ''} / {p.target}{p.unit ? ` ${p.unit}` : ''}</span>
      <span className="guide-progress-bar"><span style={{ width: `${Math.round(r * 100)}%`, background: color }} /></span>
    </div>
  );
}

/** いま押すべき操作だけを光らせる（data-spot が手順の spots に含まれる要素） */
export function useSpotlight(step: TutorialStep | null, enabled: boolean) {
  const spots = step && enabled ? guideOf(step).spots.join(',') : '';
  useEffect(() => {
    const want = new Set(spots ? spots.split(',') : []);
    const apply = () => {
      document.querySelectorAll<HTMLElement>('[data-spot]').forEach((el) => {
        el.classList.toggle('spot-target', want.has(el.dataset.spot ?? ''));
      });
    };
    apply();
    // レイアウトの小窓やタブが切り替わって要素が後から現れることがあるので、しばらく繰り返す
    const id = setInterval(apply, 700);
    return () => {
      clearInterval(id);
      document.querySelectorAll<HTMLElement>('.spot-target').forEach((el) => el.classList.remove('spot-target'));
    };
  }, [spots]);
}

/** 手順が済んだときの短い音（2 音。WebAudio、失敗しても何もしない） */
export function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ac = new Ctx();
    const t0 = ac.currentTime;
    [[880, 0], [1320, 0.12]].forEach(([f, dt]) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + dt); g.gain.exponentialRampToValueAtTime(0.12, t0 + dt + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.25);
      o.connect(g).connect(ac.destination); o.start(t0 + dt); o.stop(t0 + dt + 0.3);
    });
    setTimeout(() => { void ac.close(); }, 800);
  } catch { /* 音が出せない環境では何もしない */ }
}

/**
 * 画面の上に固定する帯：「手順 n / N ▶ 操作の 1 行」と進捗。手順が済んだ直後は「✓ 手順名」を 2.5 秒出す。
 * 帯を押すと、対象の操作欄までスクロールする。
 */
export function GuideOverlay(props: { title: string; index: number; total: number; step: TutorialStep | null; ctx: TutorialContext | null; justDone: string | null }) {
  const theme = SYSTEMS[useSim((s) => s.system)];
  const [hidden, setHidden] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const lastDone = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    // 手順が済んだ直後だけ ✓ を出す（とばしたときは justDone が null になるが、出している ✓ は 2.5 秒で消えるまで残す）
    if (!props.justDone || props.justDone === lastDone.current) return;
    lastDone.current = props.justDone;
    setFlash(props.justDone);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setFlash(null), 2500);
  }, [props.justDone]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  if (typeof document === 'undefined') return null;
  const g = props.step ? guideOf(props.step) : null;
  const p = props.ctx && g?.progress ? g.progress(props.ctx) : null;
  const scrollToTarget = () => {
    const el = document.querySelector<HTMLElement>('.spot-target') ?? document.querySelector<HTMLElement>('.tutorial-target');
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const body = hidden ? (
    <button type="button" className="guide-chip" style={{ borderColor: theme.colors.accent }} onClick={() => setHidden(false)} aria-label="ガイドを開く">
      ▶ {props.index + 1}/{props.total}
    </button>
  ) : (
    <div className={flash ? 'guide-overlay done' : 'guide-overlay'} style={{ borderColor: theme.colors.accent }} data-testid="guide-overlay">
      {flash ? (
        <p className="guide-flash">✓ {flash}</p>
      ) : props.step ? (
        <>
          <button type="button" className="guide-body" onClick={scrollToTarget} aria-label="ガイド：対象の操作欄へ" title="対象の操作欄へ">
            <span className="guide-count">{props.index + 1}/{props.total}</span>
            <span className="guide-step">{props.step.title}</span>
            <span className="guide-action">▶ {g!.action}</span>
          </button>
          {p && <Progress p={p} color={theme.colors.accent} />}
        </>
      ) : (
        <p className="guide-flash">✓ {props.title} を完了</p>
      )}
      <button type="button" className="guide-hide" aria-label="ガイドをたたむ" onClick={() => setHidden(true)}>—</button>
    </div>
  );
  return createPortal(body, document.body);
}
