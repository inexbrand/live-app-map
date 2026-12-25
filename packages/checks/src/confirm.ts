/**
 * Подтверждение ошибок: экран с ошибкой открывается второй раз. Повторилось — ошибка,
 * нет — заметка: случайный сбой виден, но не роняет проверку. Медленное открывается
 * второй раз по той же причине: в общем потоке экраны мешают друг другу.
 */
import { finding } from './rules';
import { CHECK_RULES, type CheckFinding, type CheckRule, type ScreenResult } from './schema';

const SLOW: ReadonlySet<CheckRule> = new Set(['slow-screen', 'slow-request']);

function isError(f: CheckFinding): boolean {
  return CHECK_RULES[f.rule].severity === 'error';
}

/**
 * Нужно ли открыть экран ещё раз.
 *
 * @param screen - результат первого открытия
 */
export function needsConfirmation(screen: ScreenResult): boolean {
  return screen.findings.some((f) => isError(f) || SLOW.has(f.rule));
}

/**
 * Итог двух открытий экрана: второе целиком и заметки об ошибках, которые не повторились.
 *
 * @param first - первое открытие
 * @param second - второе
 */
export function confirmScreen(first: ScreenResult, second: ScreenResult): ScreenResult {
  const again = new Set(second.findings.map((f) => f.signature));
  const gone = first.findings.filter((f) => isError(f) && !again.has(f.signature));
  return { ...second, findings: [...second.findings, ...gone.map((f) => finding('flaky', `${CHECK_RULES[f.rule].title}: ${f.message}`, f.detail))] };
}
