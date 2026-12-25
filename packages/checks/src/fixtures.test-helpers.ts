/** Заготовки отчётов для тестов. */
import type { Observation, SeenPage } from './rules';
import type { CheckReport, CheckTarget, ScreenResult } from './schema';

/** Страница с текстом и без проблем. */
export function seenPage(over: Partial<SeenPage> = {}): SeenPage {
  return { text: 'Вакансии', media: 0, crash: null, brokenImages: [], unlabeled: [], lowContrast: [], noAlt: [], duplicateIds: [], ...over };
}

/** Экран, который открылся без проблем. */
export function observation(over: Partial<Observation> = {}): Observation {
  return { status: 200, navError: null, stepError: null, lcpMs: 300, requests: [], pending: [], placeholderId: false, exceptions: [], consoleErrors: [], page: seenPage(), overflow: [], changed: null, ...over };
}

/** Результат экрана. */
export function screen(id: string, over: Partial<Omit<ScreenResult, 'target'>> & { readonly target?: Partial<CheckTarget> } = {}): ScreenResult {
  const { target, ...rest } = over;
  const profile = target?.profile ?? 'recruiter';
  return {
    checkedAt: '2026-12-25T10:00:00.000Z',
    findings: [],
    fingerprint: `fp-${id}`,
    excerpt: `Текст ${id}`,
    finalUrl: `http://localhost:1/${id}`,
    lcpMs: 300,
    requests: 3,
    shot: null,
    previousShot: null,
    ...rest,
    target: { key: `${id}#${profile}`, nodeId: id, screenId: id, title: id, path: `/${id}`, app: 'http://localhost:1', profile, url: `http://localhost:1/${id}`, width: 1440, height: 900, steps: [], source: null, placeholderId: false, ...target },
  };
}

/** Отчёт. */
export function report(screens: ScreenResult[], over: Partial<CheckReport> = {}): CheckReport {
  return { version: 1, id: '20261225-100000-000', mapName: 'shop', startedAt: '2026-12-25T10:00:00.000Z', finishedAt: '2026-12-25T10:01:00.000Z', widths: [390], notes: [], screens, ...over };
}
