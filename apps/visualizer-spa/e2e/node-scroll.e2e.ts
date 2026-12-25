/**
 * Прокрутка живого экрана в ноде (живой korbor через шлюз): колесо над экраном
 * в режиме «окно» прокручивает страницу, а не холст; вне экрана — холст;
 * Ctrl+колесо — всегда зум холста. «Целиком» — нода во всю высоту страницы:
 * внутри нечего прокручивать, метки «обрезано» нет. Нужны админка :16002,
 * API :16000 и вход роли admin (автовход).
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { hiddenHeight, scrolledTop } from './probes';
import { WIDE_VIEWPORT, PROJECT_MAP } from './helpers';
import { screenPage } from './stream-page';

/** Экран длиннее окна: метрики админки. */
const NODE = 'admin:route:/';

function transform(page: Page): Promise<string> {
  return page.evaluate(() => getComputedStyle(document.querySelector('.react-flow__viewport') ?? document.body).transform);
}

async function center(l: Locator): Promise<{ x: number; y: number }> {
  const b = await l.boundingBox();
  if (!b) {
    throw new Error('нет коробки');
  }
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

test('колесо: над экраном в «окне» — страница, вне — холст, «целиком» — без обрезки', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(WIDE_VIEWPORT);
  // Экран выбран адресом: холст рисует только видимые ноды, а админка ниже кабинета
  await page.goto(`/?map=${PROJECT_MAP}&screen=${encodeURIComponent(NODE)}`);
  const node = page.locator(`[data-lam-node="${NODE}"]`);
  const frame = await screenPage(node);
  // «Окно»: страница длиннее окна — метка «обрезано».
  await expect(node.locator('[data-lam-cropped]')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => frame.evaluate(hiddenHeight), { timeout: 20_000 }).toBeGreaterThan(100);

  const at = await center(node.locator('[data-lam-preview-body]'));
  await page.mouse.move(at.x, at.y);
  // Камера доехала до выбранного экрана
  let before = '';
  await expect
    .poll(async () => {
      const last = before;
      before = await transform(page);
      return before === last;
    })
    .toBe(true);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => frame.evaluate(scrolledTop), { timeout: 5_000 }).toBeGreaterThan(50);
  expect(await transform(page)).toBe(before);

  // Ctrl+колесо над экраном — зум холста.
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, 100);
  await page.keyboard.up('Control');
  await expect.poll(() => transform(page), { timeout: 3_000 }).not.toBe(before);

  // Вне экрана (шапка ноды) — холст.
  const zoomed = await transform(page);
  const head = await center(node.locator('.page-node__header'));
  await page.mouse.move(head.x, head.y);
  await page.mouse.wheel(0, -200);
  await expect.poll(() => transform(page), { timeout: 3_000 }).not.toBe(zoomed);

  // «Целиком»: окно страницы = её высота — холст выше «окна» (высота зависит от данных korbor, числа не зашиваем).
  const canvas = node.locator('canvas[data-lam-screen]');
  const windowHeight = Number(await canvas.getAttribute('height'));
  await node.locator('[data-lam-full-height]').click();
  await expect.poll(async () => Number(await canvas.getAttribute('height')), { timeout: 20_000 }).toBeGreaterThan(windowHeight);
  const full = await screenPage(node);
  await expect.poll(() => full.evaluate(hiddenHeight), { timeout: 20_000 }).toBeLessThanOrEqual(8);
  await expect(node.locator('[data-lam-cropped]')).toHaveCount(0);
});
