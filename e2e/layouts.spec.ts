import { test, expect } from '@playwright/test';
import { advance, expectNoErrors, open, state } from './helpers';

/**
 * 各社風の画面構成（docs/SYSTEM_LAYOUTS.md）。
 * ほかの E2E は layout=classic で従来の 3 区画を使う（helpers.open）。ここでは各レイアウトで
 * 3D・EGM が出ること、タブの切り替え、API からの誘発 → 通電 → 停止が通ることを確かめる。
 */

test('CARTO 風：タブ・左の縦帯・数値ボックス・下の EGM が出て、通電中に数値帯が出る', async ({ page }) => {
  const o = await open(page, 'system=carto&case=af&layout=auto');
  await expect(page.locator('[data-layout="carto"]')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Setup' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.rf-strip')).toBeVisible();
  await expect(page.locator('.carto-numbers')).toContainText('CL');
  await expect(page.locator('[data-testid="egm-canvas-live"]')).toBeVisible();
  await expect(page.locator('.carto-bottom canvas')).toBeVisible();

  await page.getByRole('tab', { name: 'Ablation' }).click();
  await expect(page.locator('[data-tutorial="ablation"]')).toBeVisible();
  await expect(page.getByRole('button', { name: '通電開始' })).toBeVisible();

  // PV の輪の 1 点で通電を始めると、マップ上に数値帯が出て、止めると消える
  await page.evaluate(() => {
    const ep = (window as any).__ep; const e = ep.engine(); const pt = ep.points.pvRing('LSPV', 5)[0];
    e.setPlacement('abl', { kind: 'free', point: pt, heightMm: 1, rotationDeg: 0 });
    e.ablation.rf = { powerW: 30, durationS: 30 }; e.ablation.start('rf');
  });
  await advance(page, 2000);
  await expect(page.locator('.carto-abl-overlay')).toContainText('Power');
  await expect(page.locator('.rf-strip.active')).toBeVisible();
  await page.evaluate(() => (window as any).__ep.engine().ablation.stop());
  await advance(page, 500);
  await expect(page.locator('.carto-abl-overlay')).toHaveCount(0);

  // 4 本の PV を隔離すると、左のタグ数が増える
  await page.evaluate(() => { const ep = (window as any).__ep; ep.ablateRf(ep.points.allPvRings(5), 30, 30); });
  await expect.poll(async () => (await state(page)).lesions).toBeGreaterThan(40);
  await expect(page.locator('.rf-counter').nth(1)).not.toContainText(/^0/);

  // チュートリアルを始めると手順の対象のタブへ自動で切り替わる（手順 1 は症例 → Setup）
  await page.getByRole('tab', { name: 'Verification' }).click();
  await page.getByRole('button', { name: 'チュートリアルを始める' }).click();
  await expect(page.getByRole('tab', { name: 'Setup' })).toHaveAttribute('aria-selected', 'true');
  expectNoErrors(o);
});

test('画面構成：CARTO 風でも「クラシック」を選ぶと従来の 3 区画に戻り、URL に layout=classic が付く', async ({ page }) => {
  const o = await open(page, 'system=carto&layout=auto');
  await expect(page.locator('[data-layout="carto"]')).toBeVisible();
  await page.locator('label', { hasText: '画面構成' }).locator('select').selectOption('classic');
  await expect(page.locator('.layout')).toBeVisible();
  await expect(page.locator('[data-layout="carto"]')).toHaveCount(0);
  await expect.poll(() => page.url()).toContain('layout=classic');
  expectNoErrors(o);
});

test('EnSite 風・OPAL HDx 風：現時点では従来の 3 区画（Phase 9-2・9-3 で差し替え）', async ({ page }) => {
  for (const sys of ['ensite', 'opal']) {
    const o = await open(page, `system=${sys}&layout=auto`);
    await expect(page.locator('.layout')).toBeVisible();
    expectNoErrors(o);
  }
});
