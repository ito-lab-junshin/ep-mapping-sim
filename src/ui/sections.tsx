import { useEffect, useState } from 'react';
import { setAnatomySource } from '../state/engine';
import { REAL_AFL_RA, REAL_ANATOMY, REAL_PERSISTENT_LA, REAL_SVC_EXTENSION } from '../core/geometry/realAnatomy';
import { SYSTEMS } from '../systems';
import { SCENARIOS } from '../core/arrhythmia';
import { useSim } from '../state/store';
import { CaseOptionsPanel } from './CaseOptionsPanel';
import { ECG_LEAD_OPTIONS } from '../core/ecg/SurfaceEcg';
import type { ArrhythmiaId, EcgLeadCount, MappingSystemId } from '../core/types';

/**
 * 操作パネルの小さな部品（docs/SYSTEM_LAYOUTS.md §0）。
 * 従来の ControlPanel と各社風レイアウトの両方から同じ部品を置く。文言・data-tutorial は変えない。
 */

export const RHYTHM_LABEL: Record<string, string> = {
  sinus: '洞調律（sinus）', pacing: '刺激中・判定中（pacing）', tachycardia: '頻拍（tachycardia）',
  terminated: '頻拍が停止（terminated）', noninducible: '非誘発（noninducible）',
};

export function SystemSelect() {
  const system = useSim((s) => s.system);
  const setSystem = useSim((s) => s.setSystem);
  const layoutOverride = useSim((s) => s.layoutOverride);
  const setLayoutOverride = useSim((s) => s.setLayoutOverride);
  const theme = SYSTEMS[system];
  return (
    <>
      <label>マッピングシステム
        <select value={system} onChange={(e) => setSystem(e.target.value as MappingSystemId)}>
          {Object.values(SYSTEMS).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>
      <p className="note">{theme.vendorNote}</p>
      {theme.layout !== 'classic' && (
        <label>画面構成
          <select value={layoutOverride} onChange={(e) => setLayoutOverride(e.target.value as 'auto' | 'classic')}>
            <option value="auto">{theme.name}の画面構成</option>
            <option value="classic">クラシック（操作パネル・3D・EGM の 3 区画）</option>
          </select>
        </label>
      )}
    </>
  );
}

export function CaseSelect() {
  const arrhythmia = useSim((s) => s.arrhythmia);
  const setArrhythmia = useSim((s) => s.setArrhythmia);
  return (
    <>
      <label data-tutorial="scenario">不整脈
        <select data-spot="scenario.select" value={arrhythmia} onChange={(e) => setArrhythmia(e.target.value as ArrhythmiaId)}>
          {Object.values(SCENARIOS).map((sc) => <option key={sc.id} value={sc.id}>{sc.label}</option>)}
        </select>
      </label>
      <CaseOptionsPanel />
    </>
  );
}

export function EcgLeadSelect() {
  const ecgLeadCount = useSim((s) => s.ecgLeadCount);
  const setEcgLeadCount = useSim((s) => s.setEcgLeadCount);
  return (
    <label>体表 ECG
      <select value={ecgLeadCount} onChange={(e) => setEcgLeadCount(Number(e.target.value) as EcgLeadCount)}>
        {ECG_LEAD_OPTIONS.map((o) => <option key={o.count} value={o.count} disabled={!o.available}>{o.label}</option>)}
      </select>
    </label>
  );
}

/** 3D 表示の設定（もう一方の心房・解剖モデル・表面） */
export function DisplaySettings() {
  const s = useSim();
  return (
    <>
      <label>もう一方の心房
        <select value={s.otherAtrium} onChange={(e) => s.setOtherAtrium(e.target.value as 'translucent' | 'hidden')}>
          <option value="translucent">半透明で表示</option>
          <option value="hidden">表示しない</option>
        </select>
      </label>
      <label>解剖モデル
        <select value={s.anatomySource} onChange={(e) => { void setAnatomySource(e.target.value as 'parametric' | 'ct').catch((err) => alert(String(err))); }}>
          <option value="parametric">パラメトリック（数式で作った形・既定）</option>
          <option value="ct">実形状（CT・健康成人の平均の形・試験版）</option>
        </select>
      </label>
      {s.anatomySource === 'ct' && (
        <p className="note">
          {REAL_ANATOMY.attribution}。試験版：CS 口は形から推定して開けた穴、左心耳は口で閉じています。AFL は右房を {REAL_AFL_RA.raScale} 倍に、持続性 AF は左房を {REAL_PERSISTENT_LA.laScale} 倍にした形、SVC トリガーの AF は SVC を {REAL_SVC_EXTENSION.extendMm} mm 延ばした形です。
        </p>
      )}
      <label>表面
        <select value={s.surfaceStyle} onChange={(e) => s.setSurfaceStyle(e.target.value as 'real' | 'simple')}>
          <option value="real">リアル（なめらか・陰影）</option>
          <option value="simple">シンプル（計算用のメッシュのまま・軽い）</option>
        </select>
      </label>
    </>
  );
}

/**
 * 詳しい設定の折りたたみ（ガイド付き練習）：チュートリアル中でガイドがオンのときは畳んで、いま使う操作だけを見せる。
 * それ以外では開いたまま（従来どおり）。
 */
export function Adv(props: { title?: string; children: React.ReactNode }) {
  const guided = useSim((s) => s.guided);
  const active = useSim((s) => s.tutorialStep) !== null;
  const collapsed = guided && active;
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => { setOpen(null); }, [collapsed]);
  const isOpen = open ?? !collapsed;
  return (
    <details className="adv" open={isOpen} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>{props.title ?? '詳しい設定'}</summary>
      {props.children}
    </details>
  );
}

export function RunToggle() {
  const running = useSim((s) => s.running);
  const toggleRunning = useSim((s) => s.toggleRunning);
  const theme = SYSTEMS[useSim((s) => s.system)];
  return (
    <button onClick={toggleRunning} style={{ borderColor: theme.colors.accent }}>
      {running ? '一時停止' : '再開'}
    </button>
  );
}

export function RhythmStatus() {
  const s = useSim();
  const theme = SYSTEMS[s.system];
  return (
    <>
      <p className="rhythm" style={{ color: s.tachycardia === 'tachycardia' ? theme.colors.accent : undefined }}>
        {RHYTHM_LABEL[s.tachycardia]}{s.cycleLengthMs ? `（周期長 ${Math.round(s.cycleLengthMs)} ms）` : ''}
      </p>
      {s.running && s.simSpeed < 0.9 && (
        <p className="warn">計算が追いつかず、実時間の {s.simSpeed.toFixed(1)} 倍で動いています（EGM・ECG・周期長の時間はシミュレーション時間で、正しいままです）。</p>
      )}
    </>
  );
}
