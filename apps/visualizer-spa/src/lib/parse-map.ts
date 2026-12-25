/**
 * Разбор JSON карты — один для интерфейса и для проверки экранов на сервере.
 */
import { liveAppMapToAppMap, parseAppMapDocument, parseLiveAppMapDocument, type AppMapDocument, type Diagnostic } from '@live-app-map/schema';

/**
 * JSON карты: внутренний формат AppMap, иначе Live App Map; не разобрался — текст ошибки.
 *
 * @param raw - содержимое файла карты
 */
export function parseAnyMap(raw: unknown): { readonly ok: true; readonly document: AppMapDocument; readonly warnings: readonly Diagnostic[] } | { readonly ok: false; readonly message: string } {
  const asApp = parseAppMapDocument(raw);
  if (asApp.ok) {
    return { ok: true, document: asApp.document, warnings: asApp.warnings };
  }
  const asLive = parseLiveAppMapDocument(raw);
  if (asLive.ok) {
    return { ok: true, document: liveAppMapToAppMap(asLive.document), warnings: asLive.warnings };
  }
  return { ok: false, message: `Не удалось разобрать JSON: ${asLive.errors[0]?.message ?? asApp.errors[0]?.message ?? 'неизвестная ошибка'}` };
}
