import { test, expect } from '@playwright/test';
import { expectNoErrors, open, select } from './helpers';

/**
 * ガイド付き練習（docs/DESIGN.md §11.3）：チュートリアル中に「操作の 1 行」「光らせる操作」「進捗」「詳しい設定の折りたたみ」が出る。
 * 通しの操作は tutorials.spec.ts、ここは導線の表示だけを確かめる。
 */
test('ガイド付き練習：操作の 1 行・光る操作・進捗・折りたたみ（通常型 AFL）', async ({ page }) => {
  const o = await open(page, 'case=afl_cti');
  await select(page, 'チュートリアル').selectOption({ label: '通常型 AFL（反時計回り）' });
  await page.getByRole('button', { name: 'チュートリアルを始める' }).click();
  // 手順 1：操作の 1 行と、画面の上の帯。「この症例で始める」が光る
  await expect(page.locator('.tutorial .guide-action')).toContainText('この症例で始める');
  await expect(page.getByTestId('guide-overlay')).toContainText('症例を選ぶ');
  const start = page.locator('.tutorial').getByRole('button', { name: 'この症例で始める' });
  await expect(start).toHaveClass(/spot-target/);
  await start.click();
  // 手順 2（誘発）：刺激欄の「方法」「部位」「刺激を開始」が光り、刺激の細かい設定は畳まれる。✓ の帯が出る
  await expect(page.locator('.tutorial-title')).toHaveText('粗動を誘発する');
  await expect(page.getByTestId('guide-overlay')).toContainText('✓ 症例を選ぶ');
  await expect(page.locator('[data-spot="stim.kind"]')).toHaveClass(/spot-target/);
  await expect(page.locator('[data-spot="stim.start"]')).toHaveClass(/spot-target/);
  await expect(page.locator('.stim details.adv')).not.toHaveAttribute('open', '');
  // 帯は 2.5 秒で「次はこれ」に戻る
  await expect(page.getByTestId('guide-overlay')).toContainText('刺激を開始', { timeout: 6000 });
  // 手順 4（任意：RA の形）：進捗バーに被覆率が出て、壁の目安（答え合わせの線）が自動でオンになる
  await page.locator('.tutorial').getByRole('button', { name: 'この手順をとばす' }).click();
  await page.locator('.tutorial').getByRole('button', { name: 'この手順をとばす' }).click();
  await expect(page.locator('.tutorial-title')).toContainText('RA の形を作る');
  await expect(page.locator('.tutorial .guide-progress')).toContainText('RA の被覆率');
  await expect(page.locator('[data-spot="geometry.mode"]')).toHaveClass(/spot-target/);
  expect(await page.evaluate(() => (window as any).__ep.state().showTruth)).toBe(true);
  // ガイドを切ると、光る操作と帯が消え、詳しい設定が開く
  await page.locator('.tutorial-foot label', { hasText: 'ガイド' }).locator('input').uncheck();
  await expect(page.locator('.spot-target')).toHaveCount(0);
  await expect(page.getByTestId('guide-overlay')).toHaveCount(0);
  await expect(page.locator('.map-controls details.adv')).toHaveAttribute('open', '');
  expectNoErrors(o);
});
