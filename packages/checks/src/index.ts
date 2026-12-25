/**
 * Проверка экранов: формат отчёта, правила, группировка проблем (без Node и DOM).
 * Хранение отчётов на диске — `@live-app-map/checks/store`.
 */
export * from './schema';
export * from './rules';
export * from './cross-rules';
export * from './problems';
export * from './format';
export { confirmScreen, needsConfirmation } from './confirm';
