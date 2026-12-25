/**
 * Визуализатор открыт только этой машине: он отдаёт исходники проекта, строки тестовой
 * БД и профили входа. Сервер слушает все интерфейсы (localhost бывает и ::1, и 127.0.0.1),
 * поэтому чужие адреса отсекаются здесь, раньше остальных обработчиков.
 */
import type { Plugin, PreviewServer } from 'vite';
import { sendError, type DevMiddleware } from './dev-http';

/**
 * Адрес этой машины: 127.0.0.0/8, ::1 и IPv4 внутри IPv6.
 *
 * @param address - remoteAddress сокета
 */
export function isLoopback(address: string | undefined): boolean {
  return address !== undefined && /^(::1|(::ffff:)?127(\.\d{1,3}){3})$/.test(address);
}

/** Отказ запросам не с этой машины. */
export const loopbackOnlyMiddleware: DevMiddleware = (req, res, next) => {
  if (isLoopback(req.socket.remoteAddress)) {
    next();
    return;
  }
  sendError(res, 403, 'визуализатор доступен только с этой машины: откройте http://localhost с тем же портом');
};

/** Плагин vite: доступ только с этой машины; ставится первым. */
export function loopbackOnlyPlugin(): Plugin {
  const mount = (server: Pick<PreviewServer, 'middlewares'>): void => {
    server.middlewares.use(loopbackOnlyMiddleware);
  };
  return { name: 'lam-loopback-only', enforce: 'pre', configureServer: mount, configurePreviewServer: mount };
}
