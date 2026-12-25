/**
 * Проверка набора экранов: несколько вкладок одного headless-браузера.
 */
import type { Browser, BrowserContext } from '@playwright/test';
import { confirmScreen, needsConfirmation, type CheckTarget, type ScreenResult } from '@live-app-map/checks';
import { checkScreen, failedScreen, SCREEN_TIMEOUT_MS, type ShotStore } from './check-screen';

/** Параметры прогона. */
export type RunnerOptions = {
  readonly launch: () => Promise<Browser>;
  readonly targets: readonly CheckTarget[];
  readonly widths: readonly number[];
  readonly shots: ShotStore;
  readonly signal: AbortSignal;
  readonly onResult: (r: ScreenResult) => void;
  /** Вкладок одновременно. */
  readonly concurrency?: number;
};

/** 4 вкладки: больше — страницы мешают друг другу, и время загрузки ничего не значит. */
const DEFAULT_CONCURRENCY = 4;

/** Экран с пределом времени; сбой браузера — строка отчёта, а не конец проверки. */
async function guarded(ctx: BrowserContext, target: CheckTarget, opts: RunnerOptions): Promise<ScreenResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<ScreenResult>((resolve) => {
    timer = setTimeout(() => resolve(failedScreen(target, `Экран не ответил за ${SCREEN_TIMEOUT_MS / 1000} с`)), SCREEN_TIMEOUT_MS);
  });
  try {
    return await Promise.race([checkScreen(ctx, target, opts.widths, opts.shots), late]);
  } catch (err) {
    return failedScreen(target, `Проверка сорвалась: ${err instanceof Error ? (err.message.split('\n')[0] ?? '') : String(err)}`);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Проверить экраны; экраны с ошибками открываются второй раз (см. confirmScreen).
 * Остановка по signal отдаёт уже готовые.
 *
 * @param opts - экраны, браузер, снимки
 * @returns результаты в порядке targets
 */
export async function runChecks(opts: RunnerOptions): Promise<ScreenResult[]> {
  const browser = await opts.launch();
  const results = new Map<string, ScreenResult>();
  try {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, deviceScaleFactor: 1, locale: 'ru-RU' });
    const pass = async (targets: readonly CheckTarget[], onScreen: (r: ScreenResult) => void): Promise<void> => {
      const queue = [...targets];
      const worker = async (): Promise<void> => {
        for (let t = queue.shift(); t !== undefined && !opts.signal.aborted; t = queue.shift()) {
          const r = await guarded(ctx, t, opts);
          if (!opts.signal.aborted) {
            onScreen(r);
          }
        }
      };
      await Promise.all(Array.from({ length: opts.concurrency ?? DEFAULT_CONCURRENCY }, worker));
    };
    await pass(opts.targets, (r) => {
      results.set(r.target.key, r);
      opts.onResult(r);
    });
    const doubtful = [...results.values()].filter(needsConfirmation);
    await pass(doubtful.map((r) => r.target), (r) => {
      const first = results.get(r.target.key);
      results.set(r.target.key, first === undefined ? r : confirmScreen(first, r));
    });
  } finally {
    await browser.close().catch(() => undefined);
  }
  return opts.targets.map((t) => results.get(t.key)).filter((r) => r !== undefined);
}
