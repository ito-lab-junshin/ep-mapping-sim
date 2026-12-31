import { SYSTEMS } from '../systems';
import { useSim } from '../state/store';
import { clearAcquisition, getAcquisition, useEngine } from '../state/engine';

/**
 * ジオメトリー（§9）：プリセット／収集モード（FAM 風）。
 * 実機の流れに合わせる：「新しいマップを作る（収集を始める）」→ カテーテルが壁に触れた所が形になる → 収集の ON／OFF → 消去。
 * 収集モードでは、ABL・Lasso・多極カテーテルが壁の近くを通った部分だけが形として現れる（未収集は穴）。
 */
export function GeometryControls() {
  const theme = SYSTEMS[useSim((s) => s.system)];
  const mode = useSim((s) => s.geometryMode);
  const setMode = useSim((s) => s.setGeometryMode);
  const paused = useSim((s) => s.acquirePaused);
  const setPaused = useSim((s) => s.setAcquirePaused);
  const showTruth = useSim((s) => s.showTruth);
  const setShowTruth = useSim((s) => s.setShowTruth);
  useSim((s) => s.geometryVersion);
  const engine = useEngine();
  const acq = getAcquisition(engine);
  const parts = engine.mesh.parts ?? [];
  const term = theme.terms.geometryAcquire;
  const start = () => { clearAcquisition(engine); setPaused(false); setMode('acquire'); };
  if (mode !== 'acquire') {
    return (
      <div className="geometry">
        <p className="note">いまはプリセットの形（心房全体が見えている）です。実機のように、カテーテルでなぞって形を作るには収集を始めます。</p>
        <button data-spot="geometry.mode" style={{ borderColor: theme.colors.accent }} onClick={start}>新しいマップを作る（{term}で収集を始める）</button>
      </div>
    );
  }
  return (
    <div className="geometry">
      <p className="geometry-status" style={{ color: paused ? undefined : theme.colors.accent }}>
        {paused ? `■ ${term}：収集を止めています` : `● ${term}：収集中`}
      </p>
      <p className="note">
        ABL・Lasso・多極カテーテルを選び、3D 上でドラッグして心房の壁をなぞると、触れた所が形になります（未収集の場所は穴）。
        電気生理の計算は真の解剖で行うので、形が粗くても伝導・電位は正しく出ます。
      </p>
      <p className="coverage">
        {parts.map((p) => (
          <span key={p.chamber}>{p.chamber} {Math.round(acq.coveragePct(p.vertexStart, p.vertexCount))} %</span>
        ))}
        <span className="note">（収集点 {acq.points.length}）</span>
      </p>
      <div className="row">
        <button data-spot="geometry.mode" onClick={() => setPaused(!paused)}>{paused ? '収集を再開' : '収集を止める'}</button>
        <button onClick={() => clearAcquisition(engine)}>消去してやり直す</button>
        <button onClick={() => { setMode('preset'); setPaused(false); }}>プリセットの形に戻す</button>
      </div>
      <label className="check">
        <input type="checkbox" data-spot="geometry.truth" checked={showTruth} onChange={(e) => setShowTruth(e.target.checked)} />
        壁の目安（真の解剖を線で重ねる・答え合わせ）
      </label>
    </div>
  );
}
