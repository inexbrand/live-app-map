/**
 * Соединения к визуализатору живут дольше, чем у Node по умолчанию (5 с простоя): агент
 * вызывает /mcp с паузами в несколько секунд, и запрос, отправленный в миг закрытия,
 * обрывался с ECONNRESET.
 */
import type { Plugin, PreviewServer, ViteDevServer } from 'vite';

/** Простой соединения до закрытия, мс: дольше обычных пулов HTTP-клиентов. */
export const KEEP_ALIVE_MS = 65_000;

/** Плагин vite: срок простоя соединений у dev и собранного визуализатора. */
export function keepAlivePlugin(): Plugin {
  const extend = ({ httpServer }: Pick<ViteDevServer | PreviewServer, 'httpServer'>): void => {
    if (httpServer !== null && 'keepAliveTimeout' in httpServer) {
      httpServer.keepAliveTimeout = KEEP_ALIVE_MS;
    }
  };
  return { name: 'lam-keep-alive', configureServer: extend, configurePreviewServer: extend };
}
