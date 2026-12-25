/**
 * Формат отчёта проверки экранов. Экран проверяется под каждой ролью отдельно:
 * одна строка отчёта — экран (или его состояние) × профиль входа.
 */
import { appMapStateStepSchema } from '@live-app-map/schema';
import { z } from 'zod';

/** Важность: ошибка — экран не работает; предупреждение — работает плохо; заметка — стоит взглянуть. */
export type CheckSeverity = 'error' | 'warning' | 'notice';

/** Правила: важность и заголовок живут здесь, в отчёте — только id правила. */
export const CHECK_RULES = {
  'page-failed': { severity: 'error', title: 'Экран не открылся' },
  'app-crashed': { severity: 'error', title: 'Приложение показало экран ошибки' },
  'js-exception': { severity: 'error', title: 'Ошибка JavaScript' },
  'stuck-loading': { severity: 'error', title: 'Экран не дождался ответа сервера' },
  'blank-screen': { severity: 'error', title: 'Пустой экран' },
  'same-screen': { severity: 'error', title: 'Разные экраны показывают одно и то же' },
  'not-authorized': { severity: 'error', title: 'Нет доступа под этой ролью' },
  'server-error': { severity: 'error', title: 'Сервер ответил ошибкой' },
  'network-failed': { severity: 'error', title: 'Запрос не дошёл' },
  'step-failed': { severity: 'error', title: 'Состояние не открылось' },
  'request-rejected': { severity: 'warning', title: 'Запрос отклонён' },
  'unexpected-error': { severity: 'error', title: 'Вместо содержимого — экран ошибки' },
  'state-not-applied': { severity: 'warning', title: 'Состояние не отличается от экрана' },
  'console-error': { severity: 'warning', title: 'Ошибка в консоли' },
  'overflow-x': { severity: 'warning', title: 'Экран шире окна' },
  'broken-image': { severity: 'warning', title: 'Картинка не загрузилась' },
  'low-contrast': { severity: 'warning', title: 'Текст почти не виден' },
  'unlabeled-control': { severity: 'warning', title: 'Кнопка или поле без подписи' },
  'slow-screen': { severity: 'warning', title: 'Экран долго открывается' },
  'slow-request': { severity: 'warning', title: 'Медленный запрос' },
  flaky: { severity: 'notice', title: 'Ошибка не повторилась' },
  'role-no-access': { severity: 'notice', title: 'Экран закрыт для роли' },
  redirected: { severity: 'notice', title: 'Экран перенаправляет на другой' },
  'no-real-id': { severity: 'notice', title: 'Экран открыт с выдуманным id' },
  'image-no-alt': { severity: 'notice', title: 'Картинка без описания' },
  'duplicate-id': { severity: 'notice', title: 'Повтор id на странице' },
  'visual-change': { severity: 'notice', title: 'Вид изменился с прошлой проверки' },
} satisfies Readonly<Record<string, { readonly severity: CheckSeverity; readonly title: string }>>;

/** id правила. */
export type CheckRule = keyof typeof CHECK_RULES;

function isRule(v: unknown): v is CheckRule {
  return typeof v === 'string' && Object.hasOwn(CHECK_RULES, v);
}

/** Что проверять: экран карты под одним профилем входа. */
export const checkTargetSchema = z.object({
  /** Уникален в отчёте: `<id узла>#<профиль>`. */
  key: z.string().min(1),
  /** id узла карты (экран или узел-состояние). */
  nodeId: z.string().min(1),
  /** id экрана: у состояния — его экран, иначе равен nodeId. */
  screenId: z.string().min(1),
  title: z.string(),
  path: z.string(),
  /** Origin приложения. */
  app: z.string(),
  profile: z.string(),
  url: z.string().url(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  steps: z.array(appMapStateStepSchema),
  /** Вид состояния из states.ts (data, empty, error, …); у экрана его нет. */
  stateKind: z.string().optional(),
  /** Файл экрана в проекте; null — в карте его нет. */
  source: z.string().nullable(),
  /** Реального id для параметра маршрута не нашлось: в адресе подставлен пример. */
  placeholderId: z.boolean(),
});
/** Что проверять. */
export type CheckTarget = z.infer<typeof checkTargetSchema>;

const findingSchema = z.object({
  rule: z.custom<CheckRule>(isRule, 'неизвестное правило'),
  message: z.string(),
  detail: z.array(z.string()),
  /** Одинаковая у одной и той же проблемы на разных экранах и в разных проверках. */
  signature: z.string(),
});
/** Одна находка на экране. */
export type CheckFinding = z.infer<typeof findingSchema>;

const screenResultSchema = z.object({
  target: checkTargetSchema,
  checkedAt: z.string(),
  /** Находки этого экрана; межэкранные считаются по всему отчёту (cross-rules). */
  findings: z.array(findingSchema),
  /** Отпечаток видимого текста; пусто — текста нет. */
  fingerprint: z.string(),
  excerpt: z.string(),
  finalUrl: z.string(),
  /** Когда появилось главное содержимое, мс; null — браузер не сообщил. */
  lcpMs: z.number().nullable(),
  requests: z.number(),
  /** Файл снимка относительно папки карты; null — снимка нет. */
  shot: z.string().nullable(),
  /** Прошлый снимок, если вид изменился. */
  previousShot: z.string().nullable(),
});
/** Результат по экрану. */
export type ScreenResult = z.infer<typeof screenResultSchema>;

/** Отчёт проверки. */
export const checkReportSchema = z.object({
  version: z.literal(1),
  id: z.string().min(1),
  mapName: z.string().min(1),
  startedAt: z.string(),
  finishedAt: z.string(),
  /** Дополнительные ширины окна, на которых искали выход за край. */
  widths: z.array(z.number().int().positive()),
  /** Сообщения о самой проверке: не удался вход роли, не прочитаны параметры. */
  notes: z.array(z.string()),
  screens: z.array(screenResultSchema),
});
/** Отчёт проверки. */
export type CheckReport = z.infer<typeof checkReportSchema>;
