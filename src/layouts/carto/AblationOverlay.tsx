import { SYSTEMS } from '../../systems';
import { useSim } from '../../state/store';
import { useLive } from '../shared/useLive';

const fmt = (x: number | undefined | null, d = 0) => (x == null || !Number.isFinite(x) ? '—' : x.toFixed(d));

/** 通電中にマップの下部へ出す半透明の数値帯（§1 の⑥）：Sec／Power／Imp／Force／Index／貫壁性 */
export function AblationOverlay() {
  const theme = SYSTEMS[useSim((s) => s.system)];
  const { metrics: m, active } = useLive();
  if (!active || !m) return null;
  const f = theme.features;
  const cells: [string, string][] = [
    ['Sec', fmt(m.elapsedS)],
    ...(m.energy === 'rf' ? [
      ['Power', fmt(m.powerW)] as [string, string],
      ...(f.localImpedance ? [['Imp', fmt(m.localImpedanceOhm)] as [string, string]] : []),
      ...(f.contactForce ? [['Force', fmt(m.contactForceG)] as [string, string]] : []),
      ...(f.ablationIndex ? [['Index', `${fmt(m.lesionIndexPct)} %`] as [string, string]] : []),
      ['貫壁性', `${fmt(m.transmuralityPct)} %`] as [string, string],
    ] : [
      ['閉塞', `${fmt(m.occlusion && m.occlusion * 100)} %`] as [string, string],
      ['温度', `${fmt(m.tempC)} ℃`] as [string, string],
    ]),
  ];
  return (
    <div className="carto-abl-overlay" style={{ borderColor: theme.colors.lesion }} aria-live="polite">
      {cells.map(([k, v]) => (<div key={k}><span>{k}</span><b>{v}</b></div>))}
      {m.message && <div className="msg">{m.message}</div>}
    </div>
  );
}
