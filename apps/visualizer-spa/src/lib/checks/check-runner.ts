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

/** Сколько раз открыть экран, если браузер закрывает его вкладку или падает. */
const TAB_ATTEMPTS = 3;
/** Событие обрыва приходит чуть позже ошибки вкладки: сразу мёртвый браузер выглядит живым, мс. */
const CRASH_NOTICE_MS = 300;

const CLOSED = 'has been closed';
const isClosed = (err: unknown): boolean => err instanceof Error && err.message.includes(CLOSED);

/** Запущенный браузер: контекст прогона и сигнал, что браузер упал. */
type Live = { readonly browser: Browser; readonly ctx: BrowserContext; readonly lost: Promise<never> };

async function start(launch: () => Promise<Browser>): Promise<Live> {
  const browser = await launch();
  const lost = new Promise<never>((_, reject) => {
    browser.once('disconnected', () => reject(new Error(`browser ${CLOSED}`)));
  });
  // Браузер закроется и сам, в конце прогона, когда сигнал уже никто не ждёт
  lost.catch(() => undefined);
  return { browser, ctx: await browser.newContext({ ignoreHTTPSErrors: true, deviceScaleFactor: 1, locale: 'ru-RU' }), lost };
}

/** Браузер прогона: упал — следующий экран получает новый, остальные вкладки ждут его же. */
class RunBrowser {
  private current: Promise<Live>;

  constructor(private readonly launch: () => Promise<Browser>) {
    this.current = start(launch);
  }

  /** Живой браузер (общий кэш на всю проверку). */
  async live(): Promise<Live> {
    const seen = this.current;
    // Пока ждали, браузер мог перезапустить другой экран
    if (!(await seen).browser.isConnected() && seen === this.current) {
      this.current = start(this.launch);
    }
    return this.current;
  }

  async close(): Promise<void> {
    await this.current.then(({ browser }) => browser.close()).catch(() => undefined);
  }
}

/** Экран в новой вкладке; вкладку закрыл или уронил браузер — ещё раз: приложение тут ни при чём. */
async function inFreshTab(browser: RunBrowser, target: CheckTarget, opts: RunnerOptions): Promise<ScreenResult> {
  for (let attempt = 1; ; attempt++) {
    try {
      const { ctx, lost } = await browser.live();
      // Вызов, начатый в миг падения, сам не завершается никогда
      return await Promise.race([checkScreen(ctx, target, opts.widths, opts.shots), lost]);
    } catch (err) {
      if (attempt >= TAB_ATTEMPTS || opts.signal.aborted || !isClosed(err)) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, CRASH_NOTICE_MS));
    }
  }
}

/** Экран с пределом времени; сбой браузера — строка отчёта, а не конец проверки. */
async function guarded(browser: RunBrowser, target: CheckTarget, opts: RunnerOptions): Promise<ScreenResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<ScreenResult>((resolve) => {
    timer = setTimeout(() => resolve(failedScreen(target, `Экран не ответил за ${SCREEN_TIMEOUT_MS / 1000} с`)), SCREEN_TIMEOUT_MS);
  });
  try {
    return await Promise.race([inFreshTab(browser, target, opts), late]);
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
  const browser = new RunBrowser(opts.launch);
  const results = new Map<string, ScreenResult>();
  try {
    // Браузер не запустился — ошибка прогона, а не каждого экрана
    await browser.live();
    const pass = async (targets: readonly CheckTarget[], onScreen: (r: ScreenResult) => void): Promise<void> => {
      const queue = [...targets];
      const worker = async (): Promise<void> => {
        for (let t = queue.shift(); t !== undefined && !opts.signal.aborted; t = queue.shift()) {
          const r = await guarded(browser, t, opts);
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
    await browser.close();
  }
  return opts.targets.map((t) => results.get(t.key)).filter((r) => r !== undefined);
}
