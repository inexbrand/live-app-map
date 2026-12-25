/**
 * Контракт эндпоинтов проверки: общий для dev-сервера и интерфейса.
 */
import { checkReportSchema } from '@live-app-map/checks';
import { z } from 'zod';

/** Корень эндпоинтов проверки. */
export const CHECKS_PATH = '/__lam_checks';

const progressSchema = z.object({ mapName: z.string(), done: z.number(), total: z.number(), stopping: z.boolean() }).nullable();

/** Только ход прогона: `GET /__lam_checks/progress` — его опрашивают раз в секунду. */
export const checksProgressSchema = z.object({ ok: z.literal(true), progress: progressSchema });

/** Состояние проверки карты: `GET /__lam_checks?map=`. */
export const checksStateSchema = z.object({
  ok: z.literal(true),
  progress: progressSchema,
  /** Почему сорвался последний прогон. */
  error: z.string().nullable(),
  report: checkReportSchema.nullable(),
  previous: checkReportSchema.nullable(),
  ignored: z.array(z.string()),
});
/** Состояние проверки карты. */
export type ChecksState = z.infer<typeof checksStateSchema>;

/** Тело `POST /__lam_checks/run`. */
export const runBodySchema = z.object({
  map: z.string().min(1),
  widths: z.array(z.number().int().min(200).max(2560)).max(4),
  keys: z.array(z.string()).min(1).nullable(),
  /** Карта не из открытого проекта — целиком; null — карта проекта с диска. */
  document: z.unknown(),
});

/** Тело `POST /__lam_checks/ignore`. */
export const ignoreBodySchema = z.object({ map: z.string().min(1), signature: z.string().min(1), ignored: z.boolean() });

/**
 * Адрес снимка из отчёта.
 *
 * @param mapName - карта
 * @param shot - путь снимка в отчёте
 */
export function shotUrl(mapName: string, shot: string): string {
  return `${CHECKS_PATH}/shot?${new URLSearchParams({ map: mapName, file: shot }).toString()}`;
}
