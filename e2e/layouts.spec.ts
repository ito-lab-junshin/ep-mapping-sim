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

  // 2 面にすると 2 枚目の 3D と自分の視点ボタンが出る
  await page.getByRole('button', { name: '2 面', exact: true }).click();
  await expect(page.locator('.carto-view canvas')).toHaveCount(2);
  await page.locator('.view-presets.second button', { hasText: 'RAO' }).click();
  await expect(page.locator('.view-presets.second button.active')).toHaveText('RAO');
  await page.getByRole('button', { name: '1 面', exact: true }).click();
  await expect(page.locator('.carto-view canvas')).toHaveCount(1);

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

test('EnSite X 風：ブロンズの帯・縦長カラーバー・2 視点・右端の縦タブが出て、通電中に赤枠の数値帯が出る', async ({ page }) => {
  const o = await open(page, 'system=ensite&case=af&layout=auto');
  await expect(page.locator('[data-layout="ensite"]')).toBeVisible();
  await expect(page.locator('.ensite-band')).toContainText('Map 1');
  await expect(page.locator('.ensite-vbar-ramp')).toBeVisible();
  await expect(page.locator('.ensite-view canvas')).toHaveCount(2);
  await expect(page.getByRole('tab', { name: 'Setup' })).toHaveAttribute('aria-selected', 'true');

  // 縦タブ Lesions → 通電の欄。通電を始めると赤枠の数値帯が出て、止めると消える
  await page.getByRole('tab', { name: 'Lesions' }).click();
  await expect(page.locator('[data-tutorial="ablation"]')).toBeVisible();
  await page.evaluate(() => {
    const ep = (window as any).__ep; const e = ep.engine(); const pt = ep.points.pvRing('LSPV', 5)[0];
    e.setPlacement('abl', { kind: 'free', point: pt, heightMm: 1, rotationDeg: 0 });
    e.ablation.rf = { powerW: 30, durationS: 30 }; e.ablation.start('rf');
  });
  await advance(page, 2000);
  await expect(page.locator('.ensite-rfstrip')).toContainText('Power');
  await page.evaluate(() => (window as any).__ep.engine().ablation.stop());
  await advance(page, 500);
  await expect(page.locator('.ensite-rfstrip')).toHaveCount(0);

  // 同じタブをもう一度押すとパネルが閉じ、1 面にすると 3D は 1 つ
  await page.getByRole('tab', { name: 'Lesions' }).click();
  await expect(page.locator('.ensite-side')).toHaveCount(0);
  // 2 面目は自分の視点ボタンを持つ。1 面にすると 3D は 1 つ
  await page.locator('.view-presets.second button', { hasText: 'PA' }).click();
  await expect(page.locator('.view-presets.second button.active')).toHaveText('PA');
  await page.getByRole('button', { name: '1 面にする' }).click();
  await expect(page.locator('.ensite-view canvas')).toHaveCount(1);

  // チュートリアルを始めると手順の対象のタブへ（手順 1 は症例 → Setup）
  await page.getByRole('tab', { name: 'Review' }).click();
  await page.getByRole('button', { name: 'チュートリアルを始める' }).click();
  await expect(page.getByRole('tab', { name: 'Setup' })).toHaveAttribute('aria-selected', 'true');
  expectNoErrors(o);
});

test('OPAL HDx 風：CL の大きな表示・拍受け入れパネル・2 面・Accept で 1 拍を取得・通電の帯', async ({ page }) => {
  const o = await open(page, 'system=opal&case=af&layout=auto');
  await expect(page.locator('[data-layout="opal"]')).toBeVisible();
  await expect(page.locator('.opal-cl b')).not.toHaveText('—');
  await expect(page.locator('.opal-beat')).toContainText('Beat Acceptance');
  await expect(page.locator('.opal-view canvas')).toHaveCount(2);
  await expect(page.locator('.opal-dial')).toHaveCount(1);

  // ABL を LA の壁に当てて Accept → ビートが 1 つ増える
  await page.evaluate(() => { const ep = (window as any).__ep; ep.place('abl', { vertex: ep.points.laWall(8)[0] }); ep.advance(800); });
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect.poll(async () => (await state(page)).points).toBeGreaterThan(0);
  await expect(page.locator('.opal-accepted')).toContainText('取得');

  // Ablation タブ（琥珀）→ 通電で下の帯（DirectSense 風・低下・貫壁性）とグラフが出る
  await page.getByRole('tab', { name: 'Ablation' }).click();
  await expect(page.locator('[data-tutorial="ablation"]')).toBeVisible();
  await page.evaluate(() => {
    const ep = (window as any).__ep; const e = ep.engine(); const pt = ep.points.pvRing('LSPV', 5)[0];
    e.setPlacement('abl', { kind: 'free', point: pt, heightMm: 1, rotationDeg: 0 });
    e.ablation.rf = { powerW: 30, durationS: 30 }; e.ablation.start('rf');
  });
  await advance(page, 2000);
  await expect(page.locator('.opal-ablrow')).toContainText('低下');
  await expect(page.locator('.opal-ablrow canvas.abl-graph')).toBeVisible();
  await page.evaluate(() => (window as any).__ep.engine().ablation.stop());

  // チュートリアルを始めると手順の対象のタブへ（手順 1 は症例 → Study）
  await page.getByRole('button', { name: 'チュートリアルを始める' }).click();
  await expect(page.getByRole('tab', { name: 'Study' })).toHaveAttribute('aria-selected', 'true');
  expectNoErrors(o);
});
