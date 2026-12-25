/**
 * Проверка одного экрана в headless-браузере: открыть, дождаться, выполнить шаги
 * состояния, осмотреть, проверить ширины, снять и сравнить с прошлым снимком.
 */
import type { BrowserContext, Page } from '@playwright/test';
import { EXCERPT_MAX, screenFindings, textFingerprint, type CheckTarget, type Observation, type ScreenResult, type SeenOverflow, type SeenPage } from '@live-app-map/checks';
import { gotoLoaded, settleLoaded } from '../gateway/page-settle';
import { runStateSteps } from '../stream/state-steps';
import { compareShots, LCP_SCRIPT, probeOverflow, probePage, readLcp } from './page-probe';
import { recordRequests } from './request-log';

/** Снимки экранов: прошлый — прочитать, новый — записать. */
export type ShotStore = {
  readonly before: (key: string) => { readonly rel: string; readonly jpeg: Uint8Array } | null;
  readonly write: (key: string, jpeg: Uint8Array) => string;
};

/** Предел на экран целиком: зависшая страница не держит всю проверку, мс. */
export const SCREEN_TIMEOUT_MS = 60_000;
/** Пауза на перестройку вёрстки после смены ширины, мс. */
const REFLOW_MS = 250;
/** Пауза между снимками и сколько раз ждать, пока картинка замрёт: вечная анимация не держит проверку. */
const STEADY_MS = 150;
const STEADY_TRIES = 12;

/** Первая строка ошибки перехода понятными словами. */
function navErrorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/Timeout \d+ms/.test(raw)) {
    return 'Страница не загрузилась за 20 с';
  }
  const code = /net::(ERR_[A-Z_]+)/.exec(raw)?.[1];
  return code === undefined ? (raw.split('\n')[0] ?? raw) : `Адрес не открылся: ${code}`;
}

async function overflowAt(page: Page, target: CheckTarget, widths: readonly number[]): Promise<SeenOverflow[]> {
  const out = [await page.evaluate(probeOverflow)];
  for (const width of widths.filter((w) => w !== target.width)) {
    await page.setViewportSize({ width, height: target.height });
    await page.waitForTimeout(REFLOW_MS);
    out.push(await page.evaluate(probeOverflow));
  }
  return out;
}

/**
 * Снимок, когда картинка замерла: графики рисуют себя скриптом уже после загрузки, и снимок
 * посреди этого в следующей проверке выглядел бы изменением вида.
 */
async function steadyShot(page: Page): Promise<Uint8Array> {
  const take = (): Promise<Buffer> => page.screenshot({ type: 'jpeg', quality: 72, animations: 'disabled', caret: 'hide' });
  let last = await take();
  for (let i = 0; i < STEADY_TRIES; i++) {
    await page.waitForTimeout(STEADY_MS);
    const next = await take();
    if (next.equals(last)) {
      return next;
    }
    last = next;
  }
  return last;
}

/** Доля изменений против прошлого снимка — на чистой вкладке, чтобы страница не мешала. */
async function changedShare(ctx: BrowserContext, before: Uint8Array | null, after: Uint8Array): Promise<number | null> {
  if (before === null) {
    return null;
  }
  const page = await ctx.newPage();
  try {
    return await page.evaluate(compareShots, { before: Buffer.from(before).toString('base64'), after: Buffer.from(after).toString('base64') });
  } finally {
    await page.close().catch(() => undefined);
  }
}

/** Открытый экран: статус документа или ошибка перехода. */
async function open(page: Page, url: string): Promise<{ readonly status: number | null; readonly navError: string | null }> {
  let status: number | null = null;
  page.on('response', (r) => {
    if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) {
      status = r.status();
    }
  });
  try {
    await gotoLoaded(page, url);
    await settleLoaded(page);
    return { status, navError: null };
  } catch (err) {
    if (page.isClosed()) {
      // Вкладку закрыл сам браузер: про приложение это ничего не говорит, экран откроют заново
      throw err;
    }
    return { status, navError: navErrorText(err) };
  }
}

/**
 * Проверить экран.
 *
 * @param ctx - контекст браузера (общий кэш на всю проверку)
 * @param target - экран
 * @param widths - дополнительные ширины для поиска выхода за край
 * @param shots - снимки
 */
export async function checkScreen(ctx: BrowserContext, target: CheckTarget, widths: readonly number[], shots: ShotStore): Promise<ScreenResult> {
  const page = await ctx.newPage();
  const exceptions: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (e) => exceptions.push(e.message));
  page.on('console', (m) => {
    // «Failed to load resource» — те же сбои, что уже видны по запросам
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) {
      consoleErrors.push(m.text());
    }
  });
  const requests = recordRequests(page);
  try {
    await page.setViewportSize({ width: target.width, height: target.height });
    await page.addInitScript(LCP_SCRIPT);
    const nav = await open(page, target.url);
    const base: Observation = { ...nav, stepError: null, lcpMs: null, requests: [], pending: [], placeholderId: target.placeholderId, exceptions, consoleErrors, page: null, overflow: [], changed: null };
    if (nav.navError !== null) {
      return result(target, base, { requests: requests.total(), finalUrl: page.url(), shot: null, previousShot: null });
    }
    const lcpMs = await page.evaluate(readLcp);
    const stepError = await runStateSteps(page, target.steps);
    const pending = requests.pending();
    const seen: SeenPage = await page.evaluate(probePage);
    const jpeg = await steadyShot(page);
    const before = shots.before(target.key);
    const changed = await changedShare(ctx, before?.jpeg ?? null, jpeg);
    const finalUrl = page.url();
    const overflow = await overflowAt(page, target, widths);
    return result(target, { ...base, stepError, lcpMs, requests: requests.seen, pending, page: seen, overflow, changed }, { requests: requests.total(), finalUrl, shot: shots.write(target.key, jpeg), previousShot: before?.rel ?? null });
  } finally {
    await page.close().catch(() => undefined);
  }
}

/** Строка отчёта по наблюдениям. */
function result(target: CheckTarget, seen: Observation, rest: Pick<ScreenResult, 'requests' | 'finalUrl' | 'shot' | 'previousShot'>): ScreenResult {
  const text = seen.page?.text ?? '';
  const findings = screenFindings(seen);
  return {
    target,
    checkedAt: new Date().toISOString(),
    findings,
    fingerprint: textFingerprint(text),
    excerpt: text.replace(/\s+/g, ' ').trim().slice(0, EXCERPT_MAX),
    lcpMs: seen.lcpMs,
    ...rest,
    previousShot: findings.some((f) => f.rule === 'visual-change') ? rest.previousShot : null,
  };
}

/**
 * Строка отчёта для экрана, проверка которого сорвалась.
 *
 * @param target - экран
 * @param reason - что случилось
 */
export function failedScreen(target: CheckTarget, reason: string): ScreenResult {
  const seen: Observation = { status: null, navError: reason, stepError: null, lcpMs: null, requests: [], pending: [], placeholderId: false, exceptions: [], consoleErrors: [], page: null, overflow: [], changed: null };
  return result(target, seen, { requests: 0, finalUrl: target.url, shot: null, previousShot: null });
}
