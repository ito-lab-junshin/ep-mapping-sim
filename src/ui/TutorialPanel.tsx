import { useEffect, useRef, useState } from 'react';
import { SYSTEMS } from '../systems';
import { useSim } from '../state/store';
import { getAcquisition, getGoalTracker, getPoints, useEngine } from '../state/engine';
import { TUTORIALS, TUTORIAL_COVERAGE_RANGE_PCT, advanceTutorial, type TutorialContext } from '../core/learning/tutorials';
import { Slider } from './CatheterTray';
import { GapHintPanel } from './GapHintPanel';
import { GuideLine, GuideOverlay, chime, useSpotlight } from './GuideBar';
import { guideOf } from '../core/learning/guide';

/**
 * チュートリアル（PVI（RF）・通常型 AFL（反時計回り／時計回り）・AVNRT・WPW）。操作パネルの上に今の手順を出し、完了すると自動で次へ進む。
 * 対象の操作欄（data-tutorial）を枠で強調し、そこまでスクロールする。
 */
export function TutorialPanel() {
  const theme = SYSTEMS[useSim((s) => s.system)];
  const step = useSim((s) => s.tutorialStep);
  const setStep = useSim((s) => s.setTutorialStep);
  const engine = useEngine();
  const [showHint, setShowHint] = useState(false);
  /** 自動で完了して進んだ直前の手順（進んだことがわかるように 1 行出す） */
  const [prevDone, setPrevDone] = useState<string | null>(null);
  const coverageTarget = useSim((s) => s.tutorialCoveragePct);
  const setCoverageTarget = useSim((s) => s.setTutorialCoveragePct);
  const [, force] = useState(0);
  const tutorialId = useSim((s) => s.tutorialId);
  const setTutorialId = useSim((s) => s.setTutorialId);
  const confirmStep = useSim((s) => s.confirmTutorialStep);
  const guided = useSim((s) => s.guided);
  const setGuided = useSim((s) => s.setGuided);
  const guideSound = useSim((s) => s.guideSound);
  const setGuideSound = useSim((s) => s.setGuideSound);
  const setShowTruth = useSim((s) => s.setShowTruth);
  const T = TUTORIALS.find((t) => t.id === tutorialId) ?? TUTORIALS[0];

  // 500 ms ごとに完了を判定して進める（一時停止中も判定する）
  useEffect(() => {
    if (step === null) return;
    const id = setInterval(() => {
      const s = useSim.getState();
      if (s.tutorialStep === null) return;
      const tracker = getGoalTracker(engine, s.arrhythmia);
      const points = getPoints(engine).points;
      // ここで新しく達成したゴールは、Scene の定期更新では「新しく」ならないので、ゴール一覧を描き直す合図をここで出す
      if (tracker.update(engine, points).length) s.bumpGoals();
      const acq = getAcquisition(engine);
      const cov = (i: number) => { const p = engine.mesh.parts![i]; return acq.coveragePct(p.vertexStart, p.vertexCount); };
      const ctx: TutorialContext = {
        engine, goals: tracker, points,
        ui: {
          arrhythmia: s.arrhythmia, geometryMode: s.geometryMode, energy: s.energy,
          coveragePct: { LA: cov(0), RA: cov(1) },
          coverageTargetPct: s.tutorialCoveragePct,
          cureOk: !!s.cureChecks && s.cureChecks.every((c) => c.ok),
          confirmed: new Set(s.tutorialConfirmed),
        },
      };
      const next = advanceTutorial(T, s.tutorialStep, ctx);
      if (next !== s.tutorialStep) {
        setPrevDone(T.steps[next - 1]?.title ?? null); setStep(next); setShowHint(false);
        if (s.guided && s.guideSound) chime();
      }
      ctxRef.current = ctx;
      force((x) => x + 1);
    }, 500);
    return () => clearInterval(id);
  }, [step, engine, setStep, T]);

  // 項目のチェック（PV ごとの entrance block など）の表示用に、直近の判定材料を残す
  const ctxRef = useRef<TutorialContext | null>(null);

  // ガイド付き練習：いま押すべき操作を光らせ、形を作る手順では壁の目安（答え合わせの線）を自動で出す
  const curStep = step !== null && step < T.steps.length ? T.steps[step] : null;
  useSpotlight(curStep, guided);
  useEffect(() => {
    if (!guided || !curStep) return;
    const g = guideOf(curStep);
    if (g.wallHint) setShowTruth(true);
    if (g.view) useSim.getState().requestView(g.view);
    if (g.catheter && engine.spec(g.catheter)) useSim.getState().setActiveCatheter(g.catheter);
  }, [guided, curStep, setShowTruth, engine]);

  // 対象の操作欄を強調する
  const target = curStep?.target ?? null;
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>('[data-tutorial]'));
    els.forEach((el) => el.classList.toggle('tutorial-target', el.dataset.tutorial === target));
    const el = els.find((x) => x.dataset.tutorial === target);
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    document.documentElement.style.setProperty('--tutorial-accent', theme.colors.accent);
    return () => els.forEach((x) => x.classList.remove('tutorial-target'));
  }, [target, theme]);

  if (step === null) {
    return (
      <div className="tutorial idle">
        <label>チュートリアル
          <select value={tutorialId} onChange={(e) => setTutorialId(e.target.value)}>
            {TUTORIALS.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
        </label>
        <button style={{ borderColor: theme.colors.accent }} onClick={() => { setStep(0); setShowHint(false); setPrevDone(null); }}>
          チュートリアルを始める
        </button>
        <label className="check"><input type="checkbox" checked={guided} onChange={(e) => setGuided(e.target.checked)} /> 操作のガイド（押す所を光らせ、詳しい設定を畳み、進捗を出す）</label>
      </div>
    );
  }

  const done = step >= T.steps.length;
  const cur = done ? null : T.steps[step];
  return (
    <div className="tutorial" style={{ borderColor: theme.colors.accent }}>
      <div className="tutorial-head">
        <b>チュートリアル：{T.title}</b>
        <span>{done ? '完了' : `${step + 1} / ${T.steps.length}`}</span>
      </div>
      {guided && <GuideOverlay title={T.title} index={Math.min(step, T.steps.length - 1)} total={T.steps.length} step={cur} ctx={ctxRef.current} justDone={prevDone} />}
      {prevDone && <p className="tutorial-prev">前の手順：{prevDone} ✓</p>}
      {cur ? (
        <>
          <p className="tutorial-title" style={{ color: theme.colors.accent }}>{cur.title}</p>
          {guided && <GuideLine step={cur} ctx={ctxRef.current} />}
          <p>{cur.instruction}</p>
          {cur.coverage && (
            <Slider label={`${cur.coverage} の被覆率の目安（設定）`} value={coverageTarget} min={TUTORIAL_COVERAGE_RANGE_PCT[0]} max={TUTORIAL_COVERAGE_RANGE_PCT[1]}
              step={5} unit="%" onChange={setCoverageTarget} />
          )}
          {cur.items && ctxRef.current && (
            <ul className="tutorial-items">
              {cur.items(ctxRef.current).map((it) => <li key={it.label} className={it.done ? 'ok' : ''}>{it.done ? '✓' : '・'} {it.label}</li>)}
            </ul>
          )}
          {cur.gapHint && <GapHintPanel />}
          {showHint && <p className="note">{cur.hint}</p>}
          {cur.confirmLabel && (!cur.ready || (ctxRef.current && cur.ready(ctxRef.current))) && (
            <button data-spot={cur.id === 'scenario' ? 'scenario.start' : 'confirm'} style={{ borderColor: theme.colors.accent }} onClick={() => confirmStep(cur.id)}>{cur.confirmLabel}</button>
          )}
          <div className="row">
            <button onClick={() => setShowHint(!showHint)}>{showHint ? 'ヒントを隠す' : 'ヒント'}</button>
            <button onClick={() => { setStep(step + 1); setShowHint(false); setPrevDone(null); }}>{cur.optional ? 'とばす（任意）' : 'この手順をとばす'}</button>
          </div>
        </>
      ) : (
        <p>{T.title} のチュートリアルを完了しました。{T.id === 'pvi-rf' ? 'ほかのエネルギー（クライオバルーン・PFA）にも挑戦してください。' : ''}{T.id.startsWith('afl') ? '反対向きの粗動の症例と見比べてください。' : ''}</p>
      )}
      <div className="row tutorial-foot">
        <label className="check"><input type="checkbox" checked={guided} onChange={(e) => setGuided(e.target.checked)} /> ガイド</label>
        {guided && <label className="check"><input type="checkbox" checked={guideSound} onChange={(e) => setGuideSound(e.target.checked)} /> 音</label>}
        <button className="tutorial-quit" onClick={() => setStep(null)}>{done ? '閉じる' : 'チュートリアルをやめる'}</button>
      </div>
    </div>
  );
}
