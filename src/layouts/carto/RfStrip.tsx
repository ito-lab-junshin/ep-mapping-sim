import { SYSTEMS } from '../../systems';
import { useSim } from '../../state/store';
import { ABLATION } from '../../core/params';
import { useLive } from '../shared/useLive';

const fmt = (x: number | undefined | null, d = 0) => (x == null || !Number.isFinite(x) ? '—' : x.toFixed(d));

/**
 * 左の細い縦列（docs/SYSTEM_LAYOUTS.md §1 の③）：発生装置の数値の縦帯グラフ、接触圧ダイヤル、取得点・病変のカウンタ。
 * 値は通電中の指標（AblationMetrics）。直近の通電の値は薄く残す。温度は再現していないので出さない（§7：合併症・温度は対象外）。
 */
export function RfStrip() {
  const theme = SYSTEMS[useSim((s) => s.system)];
  const { metrics: m, active, lesions, points } = useLive();
  const rf = m && m.energy === 'rf' ? m : null;
  const f = theme.features;
  const bars: { label: string; value: number | undefined; max: number; unit: string; color: string }[] = [
    { label: 'W', value: rf?.powerW, max: ABLATION.rf.powerRangeW[1], unit: 'W', color: '#f5c542' },
    { label: 'Ω', value: rf?.localImpedanceOhm, max: 200, unit: 'Ω', color: '#6aa9ff' },
    ...(f.contactForce ? [{ label: 'g', value: rf?.contactForceG, max: 50, unit: 'g', color: '#5fd38d' }] : []),
    ...(f.ablationIndex ? [{ label: 'Idx', value: rf?.lesionIndexPct, max: 150, unit: '%', color: '#ff7a59' }] : []),
  ];
  const force = rf?.contactForceG;
  const dial = force == null ? 0 : Math.min(1, force / 40);
  const R = 26, C = 2 * Math.PI * R;
  return (
    <div className={active ? 'rf-strip active' : 'rf-strip'}>
      <div className="rf-bars" aria-label="発生装置の数値">
        {bars.map((b) => (
          <div key={b.label} className="rf-bar" title={`${b.label}: ${fmt(b.value)} ${b.unit}`}>
            <div className="rf-bar-track"><div className="rf-bar-fill" style={{ height: `${b.value == null ? 0 : Math.min(100, (b.value / b.max) * 100)}%`, background: b.color }} /></div>
            <span className="rf-bar-label">{b.label}</span>
            <span className="rf-bar-value">{fmt(b.value)}</span>
          </div>
        ))}
      </div>
      {f.contactForce && (
        <div className="rf-dial" aria-label="接触圧">
          <svg viewBox="0 0 64 64" width="64" height="64">
            <circle cx="32" cy="32" r={R} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="6" />
            <circle cx="32" cy="32" r={R} fill="none" stroke={force == null ? '#555' : force < 5 ? '#ff5a5a' : force > 30 ? '#ffb84d' : '#5fd38d'} strokeWidth="6"
              strokeDasharray={`${C * dial} ${C}`} strokeLinecap="round" transform="rotate(-90 32 32)" />
            <text x="32" y="36" textAnchor="middle" fontSize="16" fontWeight="700" fill="currentColor">{fmt(force)}</text>
            <text x="32" y="48" textAnchor="middle" fontSize="8" fill="currentColor" opacity="0.7">g</text>
          </svg>
          <span className="rf-caption">接触圧</span>
        </div>
      )}
      <div className="rf-counter" title={theme.terms.mapPoint}><b>{points}</b><span>{theme.terms.mapPoint}</span></div>
      <div className="rf-counter" title={theme.terms.lesionTag}><b>{lesions}</b><span>タグ</span></div>
    </div>
  );
}
