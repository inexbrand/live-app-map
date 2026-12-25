/**
 * Правила одного экрана: наблюдения браузера → находки. Чистая логика.
 */
import type { CheckFinding, CheckRule } from './schema';

/** Ответ или обрыв запроса страницы. */
export type SeenRequest = {
  readonly method: string;
  /** Путь для своего origin, полный адрес для чужого. */
  readonly url: string;
  /** null — ответа нет. */
  readonly status: number | null;
  readonly error: string | null;
  readonly ms: number | null;
};

/** Что скрипт увидел внутри страницы. */
export type SeenPage = {
  readonly text: string;
  /** Видимых картинок, canvas, video, svg крупнее значка. */
  readonly media: number;
  /** Текст экрана ошибки сборщика или фреймворка. */
  readonly crash: string | null;
  readonly brokenImages: readonly string[];
  readonly unlabeled: readonly string[];
  readonly lowContrast: readonly string[];
  readonly noAlt: readonly string[];
  readonly duplicateIds: readonly string[];
};

/** Выход за край окна на одной ширине. */
export type SeenOverflow = { readonly width: number; readonly extra: number; readonly culprits: readonly string[] };

/** Всё, что браузер увидел на экране. */
export type Observation = {
  /** Статус документа; null — не открылся. */
  readonly status: number | null;
  readonly navError: string | null;
  readonly stepError: string | null;
  readonly lcpMs: number | null;
  readonly requests: readonly SeenRequest[];
  /** Запросы данных без ответа к моменту осмотра: «GET /api/x». */
  readonly pending: readonly string[];
  /** Адрес с выдуманным id: «не найдено» на нём — не ошибка приложения. */
  readonly placeholderId: boolean;
  readonly exceptions: readonly string[];
  readonly consoleErrors: readonly string[];
  readonly page: SeenPage | null;
  readonly overflow: readonly SeenOverflow[];
  /** Доля изменившейся площади снимка, 0–1; null — сравнивать не с чем. */
  readonly changed: number | null;
};

/** Порог «долго открывается»: граница «хорошо» для LCP — 2,5 с, «плохо» — 4 с. */
export const SLOW_SCREEN_MS = 4000;
/** Порог медленного запроса, мс. */
export const SLOW_REQUEST_MS = 1000;
/** Доля площади снимка, с которой вид считается изменившимся. */
export const VISUAL_CHANGE_SHARE = 0.005;

const DETAIL_MAX = 12;
const MESSAGE_MAX = 300;

/** Сообщение без id, чисел и хэшей: одна проблема на разных экранах — одна подпись. */
export function normalizeMessage(message: string): string {
  return message
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '#')
    .replace(/https?:\/\/[^\s/]+/g, '')
    .replace(/\b[0-9a-f]{12,}\b/gi, '#')
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

/**
 * Находка с подписью.
 *
 * @param rule - правило
 * @param message - что случилось
 * @param detail - подробности
 * @param key - что отличает проблему от других того же правила; по умолчанию — сообщение
 */
export function finding(rule: CheckRule, message: string, detail: readonly string[] = [], key: string = message): CheckFinding {
  return { rule, message: message.slice(0, MESSAGE_MAX), detail: [...new Set(detail)].slice(0, DETAIL_MAX), signature: `${rule}|${normalizeMessage(key)}` };
}

/** Метод и путь без query — ключ запроса. */
function requestKey(r: SeenRequest): string {
  return `${r.method} ${r.url.split('?')[0] ?? r.url}`;
}

/** Запросы, которые так и не удались: повтор с успехом (обновили вход, ретрай) снимает сбой. */
function lastingFailures(requests: readonly SeenRequest[]): SeenRequest[] {
  const last = new Map<string, SeenRequest>();
  for (const r of requests) {
    last.set(requestKey(r), r);
  }
  // 429 вызывает темп самой проверки: сотня экранов за минуту с одного адреса
  return [...last.values()].filter((r) => r.status === null || (r.status >= 400 && r.status !== 429));
}

function requestRule(r: SeenRequest): CheckRule {
  if (r.status === null) {
    return 'network-failed';
  }
  if (r.status >= 500) {
    return 'server-error';
  }
  return r.status === 401 || r.status === 403 ? 'not-authorized' : 'request-rejected';
}

function requestFindings({ requests, placeholderId }: Observation): CheckFinding[] {
  const failed = lastingFailures(requests).filter((r) => !(placeholderId && r.status === 404)).map((r) => finding(requestRule(r), `${requestKey(r)} — ${r.status ?? r.error ?? 'нет ответа'}`));
  const slow = requests
    .filter((r) => r.status !== null && r.status < 400 && r.ms !== null && r.ms >= SLOW_REQUEST_MS)
    .map((r) => finding('slow-request', `${requestKey(r)} отвечает дольше ${SLOW_REQUEST_MS / 1000} с`, [`${((r.ms ?? 0) / 1000).toFixed(1)} с`]));
  return [...failed, ...slow];
}

/** Страница видна, но на ней ничего нет. */
function isBlank(page: SeenPage): boolean {
  return page.text.trim() === '' && page.media === 0;
}

/** Каждый элемент списка — своя находка: на других экранах она сложится с такой же. */
function listFinding(rule: CheckRule, items: readonly string[]): CheckFinding[] {
  return items.map((item) => finding(rule, item));
}

function pageFindings(page: SeenPage, pending: readonly string[]): CheckFinding[] {
  if (page.crash !== null) {
    return [finding('app-crashed', page.crash)];
  }
  if (isBlank(page) && pending.length > 0) {
    return [finding('stuck-loading', 'Экран пуст: приложение ждёт ответа сервера', pending, 'stuck')];
  }
  if (isBlank(page)) {
    return [finding('blank-screen', 'На экране нет ни текста, ни картинок', [], 'blank')];
  }
  return [
    ...listFinding('broken-image', page.brokenImages),
    ...listFinding('low-contrast', page.lowContrast),
    ...listFinding('unlabeled-control', page.unlabeled),
    ...listFinding('image-no-alt', page.noAlt),
    ...listFinding('duplicate-id', page.duplicateIds),
  ];
}

function overflowFindings(overflow: readonly SeenOverflow[]): CheckFinding[] {
  return overflow
    .filter((o) => o.extra > 0)
    .map((o) => finding('overflow-x', `При ширине ${o.width} px содержимое выходит за край`, [`лишние ${o.extra} px`, ...o.culprits], `${o.culprits[0] ?? ''}`));
}

/** Документ не открылся: остальные находки были бы её следствием. */
function navigationFinding(o: Observation): CheckFinding | null {
  if (o.navError !== null) {
    return finding('page-failed', o.navError);
  }
  if (o.status !== null && o.status >= 400) {
    return finding('page-failed', `Сервер ответил ${o.status}`, o.page === null ? [] : [o.page.text.slice(0, 200)], `статус ${o.status >= 500 ? 'сервера' : 'клиента'}`);
  }
  return null;
}

/**
 * Находки экрана по наблюдениям браузера, без повторов.
 *
 * @param o - наблюдения
 */
export function screenFindings(o: Observation): CheckFinding[] {
  const nav = navigationFinding(o);
  if (nav !== null) {
    return [nav];
  }
  const found = [
    ...o.exceptions.map((e) => finding('js-exception', e)),
    ...(o.page === null ? [] : pageFindings(o.page, o.pending)),
    ...requestFindings(o),
    ...(o.placeholderId ? [finding('no-real-id', 'Список API не дал id для параметра адреса: экран открыт с примером и может показывать «не найдено»', [], 'placeholder')] : []),
    ...(o.stepError === null ? [] : [finding('step-failed', o.stepError)]),
    ...o.consoleErrors.map((e) => finding('console-error', e.split('\n')[0] ?? e)),
    ...overflowFindings(o.overflow),
    ...(o.lcpMs !== null && o.lcpMs >= SLOW_SCREEN_MS ? [finding('slow-screen', `Главное содержимое появляется дольше ${SLOW_SCREEN_MS / 1000} с`, [`${(o.lcpMs / 1000).toFixed(1)} с`])] : []),
    ...(o.changed !== null && o.changed >= VISUAL_CHANGE_SHARE ? [finding('visual-change', `Изменилось ${Math.max(1, Math.round(o.changed * 100))} % площади`, [], 'visual')] : []),
  ];
  return [...new Map(found.map((f) => [f.signature, f])).values()];
}

/**
 * Отпечаток видимого текста: без чисел (счётчики, даты), регистра и пробелов.
 *
 * @param text - видимый текст страницы
 * @returns пусто — текста нет
 */
export function textFingerprint(text: string): string {
  const t = text.toLowerCase().replace(/\d+/g, '').replace(/\s+/g, ' ').trim();
  if (t === '') {
    return '';
  }
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) {
    h = Math.imul(h ^ t.charCodeAt(i), 0x01000193) >>> 0;
  }
  return `${h.toString(36)}-${t.length}`;
}
