/**
 * Проблемы отчёта: одинаковые находки разных экранов — одна проблема.
 */
import { allFindings } from './cross-rules';
import { CHECK_RULES, type CheckReport, type CheckRule, type CheckSeverity } from './schema';

/** Проблема и экраны, где она есть. */
export type CheckProblem = {
  readonly signature: string;
  readonly rule: CheckRule;
  readonly severity: CheckSeverity;
  readonly title: string;
  readonly message: string;
  readonly detail: readonly string[];
  /** Ключи экранов отчёта. */
  readonly screens: readonly string[];
  /** Не было в прошлой проверке. */
  readonly isNew: boolean;
  /** Скрыта пользователем: не считается и не роняет CI. */
  readonly ignored: boolean;
};

/** С чем сравнивать отчёт. */
export type ProblemContext = {
  readonly previous: CheckReport | null;
  readonly ignored: ReadonlySet<string>;
};

/** Сколько проблем каждой важности (без скрытых). */
export type ProblemCounts = Readonly<Record<CheckSeverity, number>>;

const ORDER: Readonly<Record<CheckSeverity, number>> = { error: 0, warning: 1, notice: 2 };
const DETAIL_MAX = 12;

type Draft = { rule: CheckRule; message: string; detail: Set<string>; screens: string[] };

function draftsOf(report: CheckReport): Map<string, Draft> {
  const drafts = new Map<string, Draft>();
  for (const [key, findings] of allFindings(report.screens)) {
    for (const f of findings) {
      const d = drafts.get(f.signature) ?? { rule: f.rule, message: f.message, detail: new Set<string>(), screens: [] };
      f.detail.forEach((x) => d.detail.add(x));
      d.screens.push(key);
      drafts.set(f.signature, d);
    }
  }
  return drafts;
}

/**
 * Проблемы отчёта: сначала ошибки, внутри — что задело больше экранов; скрытые в конце.
 *
 * @param report - отчёт
 * @param ctx - прошлый отчёт и скрытые подписи
 */
export function problemsOf(report: CheckReport, ctx: ProblemContext): CheckProblem[] {
  const before = ctx.previous === null ? null : new Set(draftsOf(ctx.previous).keys());
  return [...draftsOf(report)]
    .map(([signature, d]): CheckProblem => ({
      signature,
      rule: d.rule,
      severity: CHECK_RULES[d.rule].severity,
      title: CHECK_RULES[d.rule].title,
      message: d.message,
      detail: [...d.detail].slice(0, DETAIL_MAX),
      screens: d.screens,
      isNew: before !== null && !before.has(signature),
      ignored: ctx.ignored.has(signature),
    }))
    .sort((a, b) => Number(a.ignored) - Number(b.ignored) || ORDER[a.severity] - ORDER[b.severity] || b.screens.length - a.screens.length || a.signature.localeCompare(b.signature));
}

/**
 * Подписи проблем прошлой проверки, которых больше нет, — на экранах, проверенных в обоих отчётах.
 *
 * @param report - отчёт
 * @param previous - прошлый отчёт
 */
export function fixedProblems(report: CheckReport, previous: CheckReport | null): CheckProblem[] {
  if (previous === null) {
    return [];
  }
  const now = draftsOf(report);
  const checked = new Set(report.screens.map((s) => s.target.key));
  return problemsOf(previous, { previous: null, ignored: new Set() }).filter((p) => !now.has(p.signature) && p.rule !== 'visual-change' && p.screens.some((k) => checked.has(k)));
}

/**
 * Число проблем по важности без скрытых.
 *
 * @param problems - проблемы
 */
export function countProblems(problems: readonly CheckProblem[]): ProblemCounts {
  const n = (s: CheckSeverity): number => problems.filter((p) => !p.ignored && p.severity === s).length;
  return { error: n('error'), warning: n('warning'), notice: n('notice') };
}

/**
 * Новый отчёт поверх прежнего: перепроверенные экраны заменены, остальные остались.
 *
 * @param base - прежний отчёт
 * @param part - отчёт по части экранов
 */
export function mergeReports(base: CheckReport, part: CheckReport): CheckReport {
  const fresh = new Map(part.screens.map((s) => [s.target.key, s]));
  const kept = base.screens.map((s) => fresh.get(s.target.key) ?? s);
  const known = new Set(base.screens.map((s) => s.target.key));
  return { ...part, screens: [...kept, ...part.screens.filter((s) => !known.has(s.target.key))] };
}
