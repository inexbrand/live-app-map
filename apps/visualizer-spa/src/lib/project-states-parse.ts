/**
 * Разбор состояний проекта (`{ screens }` из states.ts) — для интерфейса и для
 * проверки экранов на сервере: без React и store.
 */
import { appMapPageStateSchema } from '@live-app-map/schema';
import { z } from 'zod';
import type { ProjectScreenStates } from './state-nodes';

const bodySchema = z.object({ screens: z.record(z.array(appMapPageStateSchema)) });

/** Итог чтения: состояния, «проекта нет» или текст ошибки. */
export type ProjectStatesResult =
  | { readonly kind: 'ok'; readonly states: ProjectScreenStates }
  | { readonly kind: 'none' }
  | { readonly kind: 'error'; readonly message: string };

/**
 * Разбор ответа эндпоинта.
 *
 * @param status - HTTP-статус
 * @param body - JSON ответа
 */
export function parseProjectStates(status: number, body: unknown): ProjectStatesResult {
  if (status === 404) {
    return { kind: 'none' };
  }
  const errorText = typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string' ? body.error : null;
  if (status !== 200) {
    return { kind: 'error', message: `states.ts проекта не прочитан (${status})${errorText === null ? '' : `: ${errorText}`}` };
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { kind: 'error', message: `states.ts проекта: ${issue === undefined ? 'неверный формат' : `${issue.path.join('.')} — ${issue.message}`}` };
  }
  return { kind: 'ok', states: new Map(Object.entries(parsed.data.screens)) };
}
