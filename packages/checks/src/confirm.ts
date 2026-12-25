/**
 * Подтверждение ошибок: экран с ошибкой открывается второй раз. Повторилось — ошибка,
 * нет — заметка: случайный сбой виден, но не роняет проверку.
 */
import { finding } from './rules';
import { CHECK_RULES, type CheckFinding, type ScreenResult } from './schema';

function isError(f: CheckFinding): boolean {
  return CHECK_RULES[f.rule].severity === 'error';
}

/**
 * Нужно ли открыть экран ещё раз.
 *
 * @param screen - результат первого открытия
 */
export function needsConfirmation(screen: ScreenResult): boolean {
  return screen.findings.some(isError);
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
