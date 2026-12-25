/**
 * Проверка карты: один прогон за раз, ход прогона, сохранение отчёта.
 */
import { createHash } from 'node:crypto';
import type { Browser } from '@playwright/test';
import { mergeReports, type CheckReport, type ScreenResult } from '@live-app-map/checks';
import { CheckStore, reportId } from '@live-app-map/checks/store';
import { runChecks } from './check-runner';
import type { ShotStore } from './check-screen';
import type { PreparedChecks } from './prepare-checks';

/** Ход прогона. */
export type CheckProgress = { readonly mapName: string; readonly done: number; readonly total: number; readonly stopping: boolean };

/** Запрос прогона. */
export type CheckRequest = {
  readonly mapName: string;
  readonly prepare: () => Promise<PreparedChecks>;
  readonly widths: readonly number[];
  /** Ключи экранов; null — все. Часть экранов обновляет последний отчёт. */
  readonly keys: readonly string[] | null;
};

/** Снимки: прошлый — из последнего отчёта, новый — под именем прогона. */
function shotsOf(store: CheckStore, id: string, last: CheckReport | null): ShotStore {
  const before = new Map(last?.screens.map((s) => [s.target.key, s.shot]));
  return {
    before: (key) => {
      const rel = before.get(key) ?? null;
      const jpeg = rel === null ? null : store.readShot(rel);
      return rel === null || jpeg === null ? null : { rel, jpeg };
    },
    write: (key, jpeg) => store.writeShot(`${createHash('sha1').update(key).digest('hex').slice(0, 16)}-${id}`, jpeg),
  };
}

/** Сервис проверок. */
export class CheckService {
  private current: { progress: CheckProgress; readonly abort: AbortController } | null = null;
  private failure: { readonly mapName: string; readonly error: string } | null = null;

  /**
   * @param root - папка отчётов
   * @param launch - запуск headless-браузера
   */
  constructor(private readonly root: string, private readonly launch: () => Promise<Browser>) {}

  /** Хранилище отчётов карты. */
  store(mapName: string): CheckStore {
    return new CheckStore(this.root, mapName);
  }

  /** Ход прогона; null — ничего не идёт. */
  progress(): CheckProgress | null {
    return this.current?.progress ?? null;
  }

  /** Почему сорвался последний прогон этой карты; null — не срывался. */
  lastError(mapName: string): string | null {
    return this.failure?.mapName === mapName ? this.failure.error : null;
  }

  /** Остановить прогон: готовые экраны попадут в отчёт. */
  stop(): void {
    if (this.current !== null) {
      this.current.progress = { ...this.current.progress, stopping: true };
      this.current.abort.abort();
    }
  }

  /**
   * Проверить экраны и сохранить отчёт.
   *
   * @param req - карта, экраны, ширины
   * @throws Error — прогон уже идёт, экранов нет или браузер не запустился
   */
  async run(req: CheckRequest): Promise<CheckReport> {
    if (this.current !== null) {
      throw new Error(`проверка «${this.current.progress.mapName}» уже идёт`);
    }
    const run = { progress: { mapName: req.mapName, done: 0, total: 0, stopping: false }, abort: new AbortController() };
    this.current = run;
    this.failure = null;
    try {
      return await this.execute(req, run);
    } catch (err) {
      this.failure = { mapName: req.mapName, error: err instanceof Error ? err.message : String(err) };
      throw err;
    } finally {
      this.current = null;
    }
  }

  private async execute(req: CheckRequest, run: { progress: CheckProgress; readonly abort: AbortController }): Promise<CheckReport> {
    const startedAt = new Date();
    const store = this.store(req.mapName);
    const [last = null] = store.latest(1);
    const prepared = await req.prepare();
    const wanted = req.keys === null ? null : new Set(req.keys);
    const targets = prepared.targets.filter((t) => wanted === null || wanted.has(t.key));
    if (targets.length === 0) {
      throw new Error('на карте нет экранов с адресом: проверьте baseUrl приложений в .live-app-map/config.ts');
    }
    run.progress = { ...run.progress, total: targets.length };
    const id = reportId(startedAt);
    const screens: ScreenResult[] = await runChecks({
      launch: this.launch,
      targets,
      widths: req.widths,
      shots: shotsOf(store, id, last),
      signal: run.abort.signal,
      onResult: () => {
        run.progress = { ...run.progress, done: run.progress.done + 1 };
      },
    });
    const fresh: CheckReport = { version: 1, id, mapName: req.mapName, startedAt: startedAt.toISOString(), finishedAt: new Date().toISOString(), widths: [...req.widths], notes: [...prepared.notes], screens };
    // Часть экранов (перепроверка или остановка) дополняет прошлый отчёт, полный прогон заменяет его
    const partial = wanted !== null || run.abort.signal.aborted;
    const report = partial && last !== null ? mergeReports(last, fresh) : fresh;
    if (screens.length > 0) {
      store.save(report);
    }
    return report;
  }
}
