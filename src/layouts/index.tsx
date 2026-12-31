import type { ComponentType } from 'react';
import { Scene } from '../three/Scene';
import { ControlPanel } from '../ui/ControlPanel';
import { EgmPanel } from '../ui/EgmPanel';
import { SYSTEMS, type LayoutId } from '../systems';
import { useSim } from '../state/store';
import { CartoLayout } from './carto/CartoLayout';
import { EnsiteLayout } from './ensite/EnsiteLayout';
import { OpalLayout } from './opal/OpalLayout';

/** 従来の 3 区画（操作パネル・3D・EGM）。E2E と「画面構成：クラシック」はこちら */
export function ClassicLayout() {
  return (
    <div className="layout">
      <ControlPanel />
      <main className="view" data-spot="view.3d"><Scene /></main>
      <EgmPanel />
    </div>
  );
}

/**
 * 画面レイアウトの一覧（docs/SYSTEM_LAYOUTS.md）。
 * テーマの layout がここで部品の配置に変わる。各社風の差はここと src/layouts/<id>/ に閉じ込め、
 * 部品（Scene・EgmPanel・各パネル）は共通のものを置くだけにする。
 */
export const LAYOUTS: Record<LayoutId, ComponentType> = {
  classic: ClassicLayout,
  carto: CartoLayout,
  ensite: EnsiteLayout,
  opal: OpalLayout,
};

/** 今の画面レイアウト：テーマの layout を、設定（画面構成：クラシック）で上書きできる */
export function useLayout(): ComponentType {
  const system = useSim((s) => s.system);
  const override = useSim((s) => s.layoutOverride);
  const id: LayoutId = override === 'classic' ? 'classic' : SYSTEMS[system].layout;
  return LAYOUTS[id];
}
