/**
 * Виды «API» и «Документация» на настоящих картах korbor-all и live-app-map:
 * фильтры, переходы роут → таблица → роут → экран, эпохи с готовностью,
 * ссылки из документа на роут, скриншоты эпохи через dev-эндпоинт.
 * Скриншоты пишутся в папку эпохи (LAM_SHOTS_DIR), если она задана.
 */
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { pinUndocumentedRoutes } from './api-fixture';
import { OPEN_EPOCH, pinKorborDocs } from './docs-fixture';
import { collectPageErrors, openMap, projectMapFile, shot, PROJECT_MAP, SELF_MAP } from './helpers';

/** Число роутов в карте проекта на диске: список вида «API» показывает все. */
function projectRouteCount(): number {
  const doc = JSON.parse(readFileSync(projectMapFile(), 'utf8')) as { readonly code?: { readonly routes?: readonly unknown[] } };
  return doc.code?.routes?.length ?? 0;
}


test.describe('вид «API» на korbor', () => {
  test('дерево, фильтры, карточка, переходы к таблице, обратно к роуту и к экрану', async ({ page }) => {
    const errors = collectPageErrors(page);
    await openMap(page, PROJECT_MAP);
    await page.getByTestId('view-api').click();
    const total = projectRouteCount();
    expect(total).toBeGreaterThan(100);
    const rows = page.getByTestId('api-route-row');
    await expect(rows).toHaveCount(total);
    await expect(page.getByTestId('api-coverage-box')).toContainText(`из ${total}`);

    // Домен слева сужает список до своих роутов; «Все роуты» возвращает всё.
    const domain = page.getByTestId('api-domain').first();
    const domainCount = Number(await domain.locator('span').last().textContent());
    expect(domainCount).toBeGreaterThan(0);
    expect(domainCount).toBeLessThan(total);
    await domain.click();
    await expect(rows).toHaveCount(domainCount);
    await page.getByRole('button', { name: /^Все роуты/ }).click();
    await expect(rows).toHaveCount(total);

    // Метод + таблица.
    await page.getByTestId('api-method-PATCH').click();
    const patchCount = await rows.count();
    await page.locator('#api-table').fill('vacancies');
    await expect.poll(async () => rows.count()).toBeLessThan(patchCount);
    for (const text of await rows.allInnerTexts()) {
      expect(text.startsWith('PATCH')).toBe(true);
    }
    await rows.first().click();
    const card = page.getByTestId('api-route-card');
    await expect(card.getByTestId('api-db')).toBeVisible();
    await shot(page, 'api-korbor-filter.png');

    // Роут → таблица в «Базе данных» → роут обратно.
    await card.getByTestId('api-table-link').filter({ hasText: /^vacancies/ }).first().click();
    await expect(page.getByTestId('db-table')).toBeVisible();
    await expect(page.getByTestId('db-table').locator('h2')).toHaveText('vacancies');
    // Возврат к роуту: фильтры вида «API» сохранились.
    await page.getByTestId('db-route-link').first().click();
    await expect(page.getByTestId('api-route-card')).toBeVisible();
    await expect(page.getByTestId('api-method-PATCH')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#api-table')).toHaveValue('vacancies');

    // Сброс, поиск роута с экраном, вход и доступ в карточке, переход к экрану.
    await page.getByRole('button', { name: /^Сбросить/ }).click();
    await page.locator('#api-search').fill('/api/v1/recruiter/vacancies/:vacancyId/applications');
    await rows.filter({ hasText: 'POST' }).first().click();
    await expect(card.getByTestId('api-input').first()).toBeVisible();
    await expect(card.getByTestId('api-access')).toContainText('Нужен вход');
    await shot(page, 'api-korbor-card.png');
    await card.getByTestId('api-screen-link').first().click();
    await expect(page.locator('.react-flow')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('«без описания» оставляет роуты без авторского описания, у каждого — описание из кода', async ({ page }) => {
    const undocumentedInMap = await pinUndocumentedRoutes(page);
    await openMap(page, PROJECT_MAP);
    await page.getByTestId('view-api').click();
    const rows = page.getByTestId('api-route-row');
    await expect(rows).not.toHaveCount(0);
    // Фильтр оставляет ровно роуты без авторского описания (их задаёт фикстура).
    const autoDocs = page.locator('[data-testid=api-row-doc][data-auto=true]');
    const undocumented = undocumentedInMap();
    expect(undocumented).toBeGreaterThan(0);
    await expect(autoDocs).toHaveCount(undocumented);
    await page.getByTestId('api-undocumented').click();
    await expect(rows).toHaveCount(undocumented);
    await expect(page.locator('[data-testid=api-row-doc]:not([data-auto])')).toHaveCount(0);
    await expect(autoDocs).toHaveCount(await rows.count());
    await shot(page, 'api-korbor-undocumented.png');
  });

  test('карточка: описание из кода, экран админки; «без экранов» — с причиной', async ({ page }) => {
    await openMap(page, PROJECT_MAP);
    await page.getByTestId('view-api').click();
    const rows = page.getByTestId('api-route-row');
    await page.locator('#api-search').fill('/api/v1/admin/vacancies');
    await page.getByTestId('api-method-GET').click();
    await page.locator('[data-route-id="api:@korbor/api GET /api/v1/admin/vacancies"]').click();
    const card = page.getByTestId('api-route-card');
    await expect(card.getByTestId('api-auto-doc')).toContainText('описание собрано из кода');
    await expect(card.getByTestId('api-auto-doc')).toContainText('Чтение «vacancies»');
    await expect(card.getByTestId('api-screen-link').first()).toBeVisible();
    await shot(page, 'api-after-card.png');

    await page.getByRole('button', { name: /^Сбросить/ }).click();
    await page.getByTestId('api-no-screens').click();
    const left = await rows.count();
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThan(projectRouteCount());
    await rows.first().click();
    await expect(card.getByTestId('api-screen-gap')).toContainText('Экраны карты не вызывают');
    await shot(page, 'api-after-no-screens.png');
  });
});

test.describe('вид «Документация»', () => {
  test('korbor: эпохи с готовностью, открытые пункты, ссылка из текста на роут', async ({ page }) => {
    // Снимок карты с тестовой незакрытой эпохой; чтение диска отключено — виден снимок и причина.
    const docs = await pinKorborDocs(page, 'off');
    await openMap(page, PROJECT_MAP);
    await page.getByTestId('view-docs').click();
    const total = docs().epochs.length;
    await expect(page.getByTestId('docs-epoch-row')).toHaveCount(total);
    await expect(page.getByTestId('docs-source')).toContainText(`Показан снимок из карты (эпох: ${total}). С диска не прочитать: диск отключён в тесте`);
    await page.getByRole('button', { name: /^Не готово/ }).click();
    const notReady = page.getByTestId('docs-epoch-row');
    await expect(notReady).toHaveCount(docs().epochs.filter((e) => e.readiness === 'not-ready').length);
    await notReady.filter({ hasText: OPEN_EPOCH.slug }).click();
    await expect(page.getByTestId('docs-open-bugs')).toContainText(OPEN_EPOCH.bug);
    await page.getByRole('button', { name: 'Баги', exact: true }).click();
    // Вкладка «Баги» — один список «Пункты», текст файла свёрнут
    await expect(page.getByTestId('docs-bug-marks')).toContainText(OPEN_EPOCH.bug);
    await expect(page.getByTestId('docs-open-bugs')).toHaveCount(0);
    await shot(page, 'docs-korbor-not-ready.png');

    await page.getByRole('button', { name: /^Все$/ }).click();
    await page.locator('#docs-search').fill('незакрытая задача — проверить');
    await page.getByTestId('docs-hit').first().click();
    const ref = page.getByTestId('doc-ref').filter({ hasText: OPEN_EPOCH.route }).first();
    await expect(ref).toBeVisible();
    await ref.click();
    await expect(page.getByTestId('api-route-card')).toContainText('/api/v1/auth/web/telegram-login');
  });

  test('live-app-map: свои эпохи видны, скриншоты эпохи грузятся', async ({ page }) => {
    await openMap(page, SELF_MAP);
    await page.getByTestId('view-docs').click();
    await expect(page.getByTestId('docs-epoch-row').filter({ hasText: 'api-docs-views' })).toBeVisible();
    await page.getByTestId('docs-epoch-row').filter({ hasText: 'live-korbor-e2e' }).click();
    await page.getByTestId('docs-doc').getByRole('button', { name: 'Проверка', exact: true }).click();
    await expect(page.getByTestId('doc-markdown')).toContainText('Живая проверка');
    const gallery = page.getByTestId('docs-gallery');
    await expect(gallery).toBeVisible();
    const first = gallery.locator('img').first();
    await first.scrollIntoViewIfNeeded();
    await expect.poll(async () => first.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await shot(page, 'docs-lam-epoch.png');
    await gallery.locator('img').first().click();
    await expect(page.locator('.docs-zoom img')).toBeVisible();
    await shot(page, 'docs-lam-zoom.png');
  });
});
