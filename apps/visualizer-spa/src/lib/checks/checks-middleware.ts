/**
 * Проверка экранов на dev-сервере визуализатора:
 * - `GET  /__lam_checks?map=` — ход прогона, последний и прошлый отчёт;
 * - `GET  /__lam_checks/progress` — только ход прогона;
 * - `POST /__lam_checks/run` — начать (202, ход — опросом GET);
 * - `POST /__lam_checks/stop` — остановить, готовое сохраняется;
 * - `POST /__lam_checks/ignore` — скрыть проблему или вернуть;
 * - `GET  /__lam_checks/shot?map=&file=` — снимок экрана.
 */
import { existsSync, readFileSync } from 'node:fs';
import { localEndpointMiddleware, readValidJson, sendError, sendJson, underPath, type DevMiddleware } from '../dev-http';
import { loadProjectConfig } from '@live-app-map/cli/project-config';
import { staleMapNote } from '../project/map-age';
import { readProjectStates, type OpenProject } from '../project/project-server';
import type { CheckService } from './check-service';
import { CHECKS_PATH, ignoreBodySchema, runBodySchema, type ChecksState } from './checks-contract';
import { prepareChecks, type CheckGateway, type CheckSource } from './prepare-checks';

type Req = Parameters<DevMiddleware>[0];
type Res = Parameters<DevMiddleware>[1];

/** Предел тела: карта большого проекта — единицы мегабайт. */
const MAX_BODY = 64 * 1024 * 1024;

/** Окружение эндпоинтов. */
export type ChecksDeps = { readonly service: CheckService; readonly gateway: CheckGateway; readonly project: OpenProject | null };

/**
 * Карта и состояния открытого проекта с диска.
 *
 * @param project - проект
 * @throws Error — карты ещё нет
 */
export async function projectSource(project: OpenProject): Promise<CheckSource> {
  if (!existsSync(project.mapFile)) {
    throw new Error(`нет карты проекта — запустите bun run scan -- --project ${project.root}`);
  }
  const config = await loadProjectConfig(project.root);
  const stale = staleMapNote(project.root, project.mapFile, config.apps.map((a) => a.dir));
  return { map: JSON.parse(readFileSync(project.mapFile, 'utf8')), states: await readProjectStates(project.statesFile), notes: stale === null ? [] : [stale] };
}

function stateOf(service: CheckService, mapName: string): ChecksState {
  const store = service.store(mapName);
  const [report = null, previous = null] = store.latest(2);
  return { ok: true, progress: service.progress(), error: service.lastError(mapName), report, previous, ignored: [...store.ignored()] };
}

async function start(req: Req, res: Res, deps: ChecksDeps): Promise<void> {
  const body = await readValidJson(req, res, runBodySchema, MAX_BODY);
  if (body === null) {
    return;
  }
  const { service, project, gateway } = deps;
  const own = project !== null && project.name === body.map ? project : null;
  if (own === null && (body.document === null || body.document === undefined)) {
    sendError(res, 400, `document обязателен: карта «${body.map}» не из открытого проекта`);
    return;
  }
  if (service.progress() !== null) {
    sendError(res, 409, 'проверка уже идёт: дождитесь конца или остановите её');
    return;
  }
  const source = async (): Promise<CheckSource> => (own === null ? { map: body.document, states: { screens: {} } } : projectSource(own));
  // Ошибку прогона отдаёт GET (lastError): ответ на запуск уже ушёл
  service.run({ mapName: body.map, widths: body.widths, keys: body.keys, prepare: async () => prepareChecks(gateway, await source()) }).catch(() => undefined);
  sendJson(res, 202, { ok: true });
}

async function ignore(req: Req, res: Res, service: CheckService): Promise<void> {
  const body = await readValidJson(req, res, ignoreBodySchema, 16 * 1024);
  if (body !== null) {
    service.store(body.map).setIgnored(body.signature, body.ignored);
    sendJson(res, 200, { ok: true });
  }
}

function sendShot(res: Res, service: CheckService, query: URLSearchParams): void {
  const jpeg = service.store(query.get('map') ?? '').readShot(query.get('file') ?? '');
  if (jpeg === null) {
    sendError(res, 404, 'снимка нет');
    return;
  }
  res.statusCode = 200;
  res.setHeader('content-type', 'image/jpeg');
  res.setHeader('cache-control', 'private, max-age=31536000, immutable');
  res.end(jpeg);
}

async function handle(req: Req, res: Res, deps: ChecksDeps): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://local');
  const route = `${req.method ?? ''} ${url.pathname.slice(CHECKS_PATH.length)}`;
  switch (route) {
    case 'GET ':
      sendJson(res, 200, stateOf(deps.service, url.searchParams.get('map') ?? ''));
      return;
    case 'GET /progress':
      sendJson(res, 200, { ok: true, progress: deps.service.progress() });
      return;
    case 'GET /shot':
      sendShot(res, deps.service, url.searchParams);
      return;
    case 'POST /run':
      await start(req, res, deps);
      return;
    case 'POST /stop':
      deps.service.stop();
      sendJson(res, 200, { ok: true });
      return;
    case 'POST /ignore':
      await ignore(req, res, deps.service);
      return;
    default:
      sendError(res, 404, `нет такого действия: ${route}`);
  }
}

/**
 * Middleware проверки экранов.
 *
 * @param deps - сервис, шлюз и открытый проект
 */
export function createChecksMiddleware(deps: ChecksDeps): DevMiddleware {
  // Ошибки здесь — неверный запрос: пустое имя карты, битое тело
  return localEndpointMiddleware({ matches: underPath(CHECKS_PATH), errorStatus: 400, handle: (req, res) => handle(req, res, deps) });
}
