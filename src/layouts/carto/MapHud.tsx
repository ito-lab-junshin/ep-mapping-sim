import { SYSTEMS } from '../../systems';
import { useSim } from '../../state/store';
import { getPoints, useEngine } from '../../state/engine';
import { finiteRange } from '../../core/mapping/colorScale';

/**
 * マップの上に重ねる表示（docs/SYSTEM_LAYOUTS.md §1 の④）：
 * 左上にマップ名の小箱、上中央に患者の向きの「顔」、右上に横長のカラーバー（Bi は 0.05–0.50 mV、LAT は最早〜最遅 ms）と Tag.Idx の帯。
 * 既定の縦のカラーバー（MapLegend）は CARTO 風では CSS で隠す。
 */
export function MapHud() {
  const theme = SYSTEMS[useSim((s) => s.system)];
  const arrhythmia = useSim((s) => s.arrhythmia);
  const view = useSim((s) => s.mapType);
  const settings = useSim((s) => s.mapSettings);
  useSim((s) => s.mapVersion);
  const engine = useEngine();
  const points = getPoints(engine).points;
  const latRange = finiteRange(points.map((p) => p.latMs ?? Number.NaN));
  const isV = view === 'voltage';
  const ramp = isV ? theme.colors.voltageRamp : theme.colors.activationRamp;
  const showBar = view === 'lat' || view === 'voltage' || view === 'propagation';
  const left = isV ? `${settings.voltageScarMv} mV` : latRange ? `${Math.round(latRange.min)} ms` : '— ms';
  const right = isV ? `${settings.voltageNormalMv} mV` : latRange ? `${Math.round(latRange.max)} ms` : '— ms';
  const title = isV ? 'Bi' : 'LAT';

  return (
    <>
      <div className="carto-mapname-box">1-{arrhythmia.toUpperCase()} ({points.length}) Resp ▾</div>
      <svg className="carto-face" viewBox="0 0 40 40" width="40" height="40" aria-label="患者の向き（上＝頭側）">
        <circle cx="20" cy="20" r="18" fill="#7d8187" />
        <circle cx="13" cy="17" r="2.6" fill="#3cd13c" /><circle cx="27" cy="17" r="2.6" fill="#3cd13c" />
      </svg>
      {showBar && (
        <div className="carto-colorbar">
          <div className="carto-colorbar-labels"><span>{left}</span><b>{title}</b><span>{right}</span></div>
          <div className="carto-colorbar-ramp" style={{ background: `linear-gradient(to right, ${ramp.join(', ')})` }} />
          {theme.features.ablationIndex && (
            <div className="carto-colorbar-tag">
              <span>Tag.Idx</span>
              <div style={{ background: `linear-gradient(to right, ${theme.lesionTag.pale}, ${theme.colors.lesion})` }} />
            </div>
          )}
        </div>
      )}
    </>
  );
}
