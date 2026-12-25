/**
 * Запросы страницы для правил проверки: что ответило, что оборвалось, сколько шло.
 */
import type { Page, Request } from '@playwright/test';
import type { SeenRequest } from '@live-app-map/checks';

/** Типы запросов, сбой которых ломает экран; картинки проверяются по самим img. */
const WATCHED: ReadonlySet<string> = new Set(['document', 'script', 'stylesheet', 'font', 'fetch', 'xhr']);
/** Обрывы, которые делает сама страница (уход, отмена) или блокировщик браузера. */
const NOT_FAILURES = /ERR_ABORTED|ERR_BLOCKED_BY_CLIENT/;

function isWatched(req: Request): boolean {
  const main = req.isNavigationRequest() && req.frame().parentFrame() === null;
  return !main && WATCHED.has(req.resourceType()) && !/\/@lam\/|\/favicon\.ico|\.map(\?|$)/.test(req.url());
}

/** Скорость важна у данных: скрипты и стили у dev-сборки заведомо тяжелее. */
function isData(req: Request): boolean {
  return req.resourceType() === 'fetch' || req.resourceType() === 'xhr';
}

/**
 * Начать запись запросов вкладки.
 *
 * @param page - вкладка до перехода
 * @returns записи в порядке ответа, запросы данных без ответа и общее число запросов
 */
export function recordRequests(page: Page): { readonly seen: SeenRequest[]; readonly pending: () => string[]; readonly total: () => number } {
  const waiting = new Set<Request>();
  const seen: SeenRequest[] = [];
  const started = new WeakMap<Request, number>();
  let total = 0;
  const pathOf = (url: string): string => {
    const u = new URL(url);
    return page.url().startsWith(u.origin) ? `${u.pathname}${u.search}` : url;
  };
  page.on('request', (r) => {
    total++;
    started.set(r, Date.now());
    if (isWatched(r) && isData(r)) {
      waiting.add(r);
    }
  });
  page.on('response', (res) => {
    const r = res.request();
    const at = started.get(r);
    waiting.delete(r);
    if (isWatched(r)) {
      seen.push({ method: r.method(), url: pathOf(r.url()), status: res.status(), error: null, ms: isData(r) && at !== undefined ? Date.now() - at : null });
    }
  });
  page.on('requestfailed', (r) => {
    waiting.delete(r);
    const error = r.failure()?.errorText ?? 'нет ответа';
    if (isWatched(r) && !NOT_FAILURES.test(error)) {
      seen.push({ method: r.method(), url: pathOf(r.url()), status: null, error, ms: null });
    }
  });
  return { seen, pending: () => [...waiting].map((r) => `${r.method()} ${pathOf(r.url())}`), total: () => total };
}
