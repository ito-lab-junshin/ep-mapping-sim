import { useSim } from '../../state/store';
import { getPoints, useEngine } from '../../state/engine';
import { REGIONS, REGION_LABEL_JA } from '../../core/geometry/regions';

/** 取得点の一覧（実機の Points リスト風：#・LAT・電極・Bi・部位・時刻）。新しい点が上 */
export function PointsTable() {
  useSim((s) => s.mapVersion);
  const engine = useEngine();
  const points = getPoints(engine).points;
  const ref = useSim((s) => s.mapSettings.referenceChannel);
  const rows = [...points].reverse().slice(0, 200);
  return (
    <div className="carto-points">
      <table>
        <thead><tr><th>#</th><th>LAT</th><th>Elect.</th><th>Bi</th><th>部位</th><th>Time</th></tr></thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id}>
              <td>{String(p.id).padStart(3, '0')}</td>
              <td>{p.latMs == null ? '—' : Math.round(p.latMs)}</td>
              <td>{p.catheterId.toUpperCase()}</td>
              <td>{p.voltageMv.toFixed(2)}</td>
              <td>{REGION_LABEL_JA[REGIONS[engine.mesh.regionOfVertex[p.vertex]]] ?? '—'}</td>
              <td>{(p.referenceTime / 1000).toFixed(1)} s</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={6} className="empty">取得点はまだありません（LAT は基準 {ref} からの時間）</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
