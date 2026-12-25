/**
 * Проверка экранов в интерфейсе: последний отчёт открытой карты, ход прогона,
 * выбранная проблема. Пока прогон идёт, ход опрашивается раз в секунду.
 */
import { create } from 'zustand';
import type { AppMapDocument } from '@live-app-map/schema';
import { requestJson } from '../lib/dev-api';
import { CHECKS_PATH, checksProgressSchema, checksStateSchema, type ChecksState } from '../lib/checks/checks-contract';

/** Пауза между опросами хода, мс. */
const POLL_MS = 1000;

/** Какую карту проверять: document — для карты не из открытого проекта. */
export type CheckedMap = { readonly name: string; readonly document: AppMapDocument | null };

type ChecksStore = {
  readonly mapName: string | null;
  readonly data: ChecksState | null;
  /** Ошибка запроса или прогона. */
  readonly error: string | null;
  /** Подпись выбранной проблемы; null — первая в списке. */
  readonly selected: string | null;
  /** Дополнительные ширины окна для проверки. */
  readonly widths: readonly number[];
  readonly setWidths: (widths: readonly number[]) => void;
  readonly select: (signature: string | null) => void;
  /** Прочитать отчёты карты; идёт прогон — следить за ним. */
  readonly load: (mapName: string) => Promise<void>;
  /** Проверить экраны: keys null — все. */
  readonly run: (map: CheckedMap, keys: readonly string[] | null) => Promise<void>;
  readonly stop: () => Promise<void>;
  readonly setIgnored: (signature: string, ignored: boolean) => Promise<void>;
};

/** Ширина телефона проверяется по умолчанию. */
export const DEFAULT_CHECK_WIDTHS: readonly number[] = [390];

/** Store проверки. */
export const useChecksStore = create<ChecksStore>((set, get) => {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const poll = async (): Promise<void> => {
    timer = null;
    const mapName = get().mapName;
    const data = get().data;
    const r = await requestJson(`${CHECKS_PATH}/progress`);
    const parsed = checksProgressSchema.safeParse(r.ok ? r.value : null);
    if (mapName === null || data === null || get().mapName !== mapName) {
      return;
    }
    if (!parsed.success) {
      set({ error: r.ok ? 'неверный ответ сервера проверки' : `нет связи с сервером проверки: ${r.error}` });
      follow();
    } else if (parsed.data.progress === null) {
      await get().load(mapName);
    } else {
      set({ data: { ...data, progress: parsed.data.progress }, error: null });
      follow();
    }
  };
  /** Следующий опрос — один в полёте. */
  const follow = (): void => {
    timer ??= setTimeout(() => void poll(), POLL_MS);
  };
  const post = async (action: string, json: unknown): Promise<boolean> => {
    const r = await requestJson(`${CHECKS_PATH}/${action}`, { method: 'POST', json });
    set({ error: r.ok ? null : r.error });
    return r.ok;
  };

  return {
    mapName: null,
    data: null,
    error: null,
    selected: null,
    widths: DEFAULT_CHECK_WIDTHS,
    setWidths: (widths) => set({ widths }),
    select: (selected) => set({ selected }),
    load: async (mapName) => {
      if (get().mapName !== mapName) {
        set({ mapName, data: null, selected: null, error: null });
      }
      const r = await requestJson(`${CHECKS_PATH}?${new URLSearchParams({ map: mapName }).toString()}`);
      if (get().mapName !== mapName) {
        return;
      }
      const parsed = checksStateSchema.safeParse(r.ok ? r.value : null);
      if (!parsed.success) {
        set({ error: r.ok ? 'неверный ответ сервера проверки' : r.error });
        return;
      }
      set({ data: parsed.data, error: parsed.data.error });
      if (parsed.data.progress !== null) {
        follow();
      }
    },
    run: async (map, keys) => {
      if (await post('run', { map: map.name, widths: get().widths, keys, document: map.document })) {
        await get().load(map.name);
      }
    },
    stop: async () => {
      if (await post('stop', {})) {
        follow();
      }
    },
    setIgnored: async (signature, ignored) => {
      const mapName = get().mapName;
      if (mapName !== null && (await post('ignore', { map: mapName, signature, ignored }))) {
        await get().load(mapName);
      }
    },
  };
});
