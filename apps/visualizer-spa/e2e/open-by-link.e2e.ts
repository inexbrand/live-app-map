/**
 * Экран по ссылке ?screen=: камера стоит на нём, даже когда состояния проекта пришли
 * позже карты и раскладка сдвинула экран вниз.
 */
import { expect, test } from '@playwright/test';
import { PROJECT_MAP, WIDE_VIEWPORT } from './helpers';

const NODE = 'admin:route:/';

test('состояния загрузились после карты — выбранный экран остаётся в кадре', async ({ page }) => {
  await page.setViewportSize(WIDE_VIEWPORT);
  await page.route('**/__lam_project/states*', async (route) => {
    // Камера успевает доехать до экрана по раскладке без состояний
    await new Promise((r) => setTimeout(r, 4_000));
    await route.continue();
  });
  const states = page.waitForResponse('**/__lam_project/states*');
  await page.goto(`/?map=${PROJECT_MAP}&screen=${encodeURIComponent(NODE)}`);
  const node = page.locator(`[data-lam-node="${NODE}"]`);
  await expect(node).toBeInViewport({ ratio: 0.5 });
  await states;
  // Узлы-состояния добавились в мини-карту — раскладка новая
  await page.waitForTimeout(1_500);
  await expect(node).toBeInViewport({ ratio: 0.5 });
});
