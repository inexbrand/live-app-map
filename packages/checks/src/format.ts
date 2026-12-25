/**
 * Отчёт текстом: задача для ИИ-агента по одной проблеме и сводка для терминала.
 */
import { countProblems, type CheckProblem } from './problems';
import type { CheckReport, CheckSeverity, ScreenResult } from './schema';

const SEVERITY_WORD: Readonly<Record<CheckSeverity, string>> = { error: 'ошибка', warning: 'предупреждение', notice: 'заметка' };
const PROMPT_SCREENS = 15;

/** Форма слова по числу: 1 экран, 2 экрана, 5 экранов. */
export function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10;
  const h = n % 100;
  const word = d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
  return `${n} ${word}`;
}

function screenLine(s: ScreenResult): string {
  const source = s.target.source === null ? '' : `, файл ${s.target.source}`;
  return `- ${s.target.title} (${s.target.path}), роль ${s.target.profile}${source}\n  ${s.target.url}`;
}

/**
 * Задача для агента: что сломано, где видно, как проверить исправление.
 *
 * @param problem - проблема
 * @param report - отчёт, из которого она
 */
export function problemPrompt(problem: CheckProblem, report: CheckReport): string {
  const byKey = new Map(report.screens.map((s) => [s.target.key, s]));
  const screens = problem.screens.map((k) => byKey.get(k)).filter((s) => s !== undefined);
  const more = screens.length - PROMPT_SCREENS;
  return [
    `Исправь проблему в проекте «${report.mapName}», найденную проверкой экранов Live App Map.`,
    '',
    `${problem.title} (${SEVERITY_WORD[problem.severity]}): ${problem.message}`,
    ...problem.detail.map((d) => `- ${d}`),
    '',
    `Где видно (${plural(screens.length, 'экран', 'экрана', 'экранов')}):`,
    ...screens.slice(0, PROMPT_SCREENS).map(screenLine),
    ...(more > 0 ? [`и ещё ${more}`] : []),
    '',
    'Найди причину, а не прячь симптом. После правки перепроверь эти экраны в виде «Проверка».',
  ].join('\n');
}

/**
 * Сводка для терминала и CI.
 *
 * @param report - отчёт
 * @param problems - его проблемы
 */
export function reportText(report: CheckReport, problems: readonly CheckProblem[]): string {
  const c = countProblems(problems);
  const shown = problems.filter((p) => !p.ignored);
  const head = `${report.mapName}: ${plural(report.screens.length, 'экран', 'экрана', 'экранов')}, ${plural(c.error, 'ошибка', 'ошибки', 'ошибок')}, ${plural(c.warning, 'предупреждение', 'предупреждения', 'предупреждений')}, ${plural(c.notice, 'заметка', 'заметки', 'заметок')}`;
  const byKey = new Map(report.screens.map((s) => [s.target.key, s.target]));
  const lines = shown.map((p) => {
    const where = p.screens.slice(0, 4).map((k) => byKey.get(k)?.path ?? k).join(', ');
    const rest = p.screens.length > 4 ? ` и ещё ${p.screens.length - 4}` : '';
    return `[${SEVERITY_WORD[p.severity]}]${p.isNew ? ' [новая]' : ''} ${p.title}: ${p.message}\n    ${where}${rest}`;
  });
  return [head, ...report.notes.map((n) => `! ${n}`), ...lines].join('\n');
}
