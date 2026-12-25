/**
 * Запись в профиль входа: проверка и слияние данных одного origin с прежними.
 */
import type { StoredCookie } from './cookie-jar';
import type { DevAuthLink } from './dev-auth-sync';
import { isValidProfileId } from './gateway-host';
import type { KorborRenewal } from './korbor-dogfood';
import type { SessionProfile } from './session-store';

/** Что записать в профиль: подпись, роль и данные одного origin. */
export type ProfileInput = {
  readonly id: string;
  readonly label: string;
  readonly role?: string;
  readonly origin?: string;
  readonly cookies?: readonly StoredCookie[];
  readonly storage?: Readonly<Record<string, string>>;
  readonly renewal?: KorborRenewal;
  readonly devAuth?: DevAuthLink;
};

/**
 * Проверяет id и подпись.
 *
 * @param input - что записать
 * @throws Error — плохой id или пустая подпись
 */
export function checkProfileInput(input: ProfileInput): void {
  if (!isValidProfileId(input.id)) {
    throw new Error('id профиля: строчные латинские буквы, цифры и дефис, например recruiter');
  }
  if (input.label.trim() === '') {
    throw new Error('label профиля обязателен: например «Рекрутер»');
  }
}

/**
 * Куки, storage и продление прежнего профиля с данными нового origin поверх.
 *
 * @param prev - прежний профиль
 * @param input - что записать
 */
export function mergeOrigin(prev: SessionProfile | undefined, input: ProfileInput): Pick<SessionProfile, 'cookies' | 'storage'> & { renewals: Record<string, KorborRenewal>; devAuth: Record<string, DevAuthLink> } {
  const cookies = { ...(prev?.cookies ?? {}) };
  const storage = { ...(prev?.storage ?? {}) };
  const renewals = { ...(prev?.renewals ?? {}) };
  const devAuth = { ...(prev?.devAuth ?? {}) };
  if (input.origin !== undefined) {
    putOrigin(input, input.origin, { cookies, storage, renewals });
    if (input.devAuth !== undefined) {
      devAuth[input.origin] = input.devAuth;
    }
  }
  return { cookies, storage, renewals, devAuth };
}

/** Данные одного origin поверх прежних: продление и куки заменяются, storage дополняется. */
function putOrigin(input: ProfileInput, origin: string, into: { cookies: Record<string, readonly StoredCookie[]>; storage: Record<string, Readonly<Record<string, string>>>; renewals: Record<string, KorborRenewal> }): void {
  if (input.renewal !== undefined) {
    into.renewals[origin] = input.renewal;
  }
  if (input.cookies !== undefined) {
    into.cookies[origin] = input.cookies;
  }
  if (input.storage !== undefined) {
    into.storage[origin] = { ...into.storage[origin], ...input.storage };
  }
}
