import { useState } from 'react';
import { Scene } from '../../three/Scene';
import { VIEW_PRESETS, VIEW_PRESET_NAMES, type ViewPresetName } from '../../state/viewPresets';

/**
 * 2 面表示の 2 枚目（各社風の画面で共用）。エンジンは進めず（Scene の secondary）、
 * 自分用の視点ボタン（AP／PA／LAO／RAO／LL／RL／上）を持つ。マウスでの回転・拡大もできる。
 */
export function SecondView({ background, initial = 'LAO', children }: { background: string; initial?: ViewPresetName; children?: React.ReactNode }) {
  const [preset, setPreset] = useState<ViewPresetName>(initial);
  return (
    <>
      <Scene background={background} secondary={preset} />
      {children}
      <div className="view-presets second" aria-label="2 面目の視点">
        {VIEW_PRESET_NAMES.map((n) => (
          <button key={n} className={n === preset ? 'active' : ''} title={`2 面目の視点：${VIEW_PRESETS[n].label}`} onClick={() => setPreset(n)}>{VIEW_PRESETS[n].label}</button>
        ))}
      </div>
    </>
  );
}
