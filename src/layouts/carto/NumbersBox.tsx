import { SYSTEMS } from '../../systems';
import { useSim } from '../../state/store';
import { useLive } from '../shared/useLive';

const fmt = (x: number | undefined | null, d = 0) => (x == null || !Number.isFinite(x) ? 'N/A' : x.toFixed(d));

/** 右上の数値ボックス（§1 の④）：CL／LAT／Bi／Imp／g。LAT・Bi は直近に取った点、Imp・g は通電中の指標 */
export function NumbersBox() {
  const theme = SYSTEMS[useSim((s) => s.system)];
  const cl = useSim((s) => s.cycleLengthMs);
  const { metrics: m, lastPoint } = useLive();
  const rf = m && m.energy === 'rf' ? m : null;
  const items: [string, string][] = [
    ['CL', `${fmt(cl)}`],
    ['LAT', `${fmt(lastPoint?.latMs)}`],
    ['Bi', `${lastPoint ? lastPoint.voltageMv.toFixed(2) : 'N/A'}`],
    ...(theme.features.localImpedance ? [['Imp', fmt(rf?.localImpedanceOhm)] as [string, string]] : []),
    ...(theme.features.contactForce ? [['g', fmt(rf?.contactForceG)] as [string, string]] : []),
  ];
  return (
    <dl className="carto-numbers" aria-label="数値">
      {items.map(([k, v]) => (<div key={k}><dd>{v}</dd><dt>{k}</dt></div>))}
    </dl>
  );
}

/** 最下段の数値（§1 の⑤） */
export function StatusNumbers() {
  const cl = useSim((s) => s.cycleLengthMs);
  const { metrics: m, lastPoint, procedureMin } = useLive();
  const rf = m && m.energy === 'rf' ? m : null;
  return (
    <span className="carto-status-numbers">
      <span>CL <b>{fmt(cl)}</b></span>
      <span>LAT <b>{fmt(lastPoint?.latMs)}</b></span>
      <span>Bi <b>{lastPoint ? lastPoint.voltageMv.toFixed(2) : 'N/A'}</b></span>
      <span>g <b>{fmt(rf?.contactForceG)}</b></span>
      <span>処置 <b>{procedureMin.toFixed(1)}</b> 分</span>
    </span>
  );
}
