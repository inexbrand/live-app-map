/**
 * Данные вида «Проверка»: проблемы, счёт, фильтры, ошибки по экранам карты.
 */
import { countProblems, fixedProblems, problemsOf, type CheckProblem, type CheckSeverity, type ProblemCounts, type ScreenResult } from '@live-app-map/checks';
import type { ChecksState } from './checks-contract';

/** Что показать в списке. */
export type ProblemFilter = 'all' | CheckSeverity | 'new' | 'ignored';

/** Готовое к показу состояние проверки. */
export type ChecksModel = {
  readonly problems: readonly CheckProblem[];
  readonly counts: ProblemCounts;
  readonly fixed: number;
  readonly screens: ReadonlyMap<string, ScreenResult>;
  /** Узел карты → его проблемы-ошибки. */
  readonly errorsByNode: ReadonlyMap<string, readonly CheckProblem[]>;
};

const EMPTY: ChecksModel = { problems: [], counts: { error: 0, warning: 0, notice: 0 }, fixed: 0, screens: new Map(), errorsByNode: new Map() };

function errorsByNode(problems: readonly CheckProblem[], screens: ReadonlyMap<string, ScreenResult>): Map<string, CheckProblem[]> {
  const out = new Map<string, CheckProblem[]>();
  for (const p of problems.filter((x) => x.severity === 'error' && !x.ignored)) {
    for (const nodeId of new Set(p.screens.map((k) => screens.get(k)?.target.nodeId))) {
      if (nodeId !== undefined) {
        out.set(nodeId, [...(out.get(nodeId) ?? []), p]);
      }
    }
  }
  return out;
}

function buildModel(data: ChecksState): ChecksModel {
  if (data.report === null) {
    return EMPTY;
  }
  const problems = problemsOf(data.report, { previous: data.previous, ignored: new Set(data.ignored) });
  const screens = new Map(data.report.screens.map((s) => [s.target.key, s]));
  return { problems, counts: countProblems(problems), fixed: fixedProblems(data.report, data.previous).length, screens, errorsByNode: errorsByNode(problems, screens) };
}

/** Модель последнего отчёта: её читает каждая нода карты, считать заново на каждую нельзя. */
let cache: { readonly report: ChecksState['report']; readonly ignored: ChecksState['ignored']; readonly model: ChecksModel } | null = null;

/**
 * Модель по состоянию проверки.
 *
 * @param data - ответ сервера; null — ещё не прочитан
 */
export function checksModel(data: ChecksState | null): ChecksModel {
  if (data === null) {
    return EMPTY;
  }
  if (cache === null || cache.report !== data.report || cache.ignored !== data.ignored) {
    cache = { report: data.report, ignored: data.ignored, model: buildModel(data) };
  }
  return cache.model;
}

/**
 * Проблемы под фильтром; скрытые видны только в своём.
 *
 * @param problems - все проблемы
 * @param filter - фильтр
 */
export function filterProblems(problems: readonly CheckProblem[], filter: ProblemFilter): readonly CheckProblem[] {
  if (filter === 'ignored') {
    return problems.filter((p) => p.ignored);
  }
  const shown = problems.filter((p) => !p.ignored);
  if (filter === 'all') {
    return shown;
  }
  return shown.filter((p) => (filter === 'new' ? p.isNew : p.severity === filter));
}

/**
 * Адрес экрана через шлюз этого визуализатора: в отчёте команды check порт был временный.
 *
 * @param url - адрес из отчёта
 * @param port - порт шлюза; null — шлюза нет
 */
export function openableUrl(url: string, port: number | null): string {
  const u = new URL(url);
  if (port !== null && /^[a-z0-9-]+--[a-z0-9-]+\.localhost$/.test(u.hostname)) {
    u.port = String(port);
  }
  return u.href;
}
