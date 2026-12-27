import { useEffect, useState } from 'react';
import { getPoints, useEngine } from '../../state/engine';
import type { AblationMetrics } from '../../core/ablation/AblationController';
import type { MapPoint } from '../../core/types';

export interface LiveNumbers {
  metrics: AblationMetrics | null;
  active: boolean;
  lesions: number;
  points: number;
  /** 直近に取った点（LAT・電位の表示用） */
  lastPoint: MapPoint | null;
  procedureMin: number;
}

/**
 * 各社風レイアウトの数値表示用に、エンジンの通電指標・病変数・取得点を 200 ms ごとに読む。
 * （AblationConsole と同じ間隔。React の再描画はこの間隔だけ）
 */
export function useLive(): LiveNumbers {
  const engine = useEngine();
  const [v, setV] = useState<LiveNumbers>(() => read());
  function read(): LiveNumbers {
    const ctl = engine.ablation;
    const pts = getPoints(engine).points;
    return {
      metrics: ctl.metrics(), active: !!ctl.active, lesions: engine.lesions.length, points: pts.length,
      lastPoint: pts.length ? pts[pts.length - 1] : null, procedureMin: ctl.field.procedureMin,
    };
  }
  useEffect(() => {
    const id = setInterval(() => setV(read()), 200);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine]);
  return v;
}
