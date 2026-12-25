/**
 * Эндпоинты проверки целиком: настоящий шлюз, headless-браузер и приложение на Bun.serve.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Server } from 'bun';
import { serveMiddleware, type TestServer } from '../dev-http.test-helpers';
import { startGateway } from '../gateway/gateway-server';
import { createBearerCache } from '../gateway/korbor-dogfood';
import { SessionStore } from '../gateway/session-store';
import { launchSnapshotBrowser } from '../gateway/snapshot-browser';
import { CheckService } from './check-service';
import { CHECKS_PATH, checksStateSchema, shotUrl, type ChecksState } from './checks-contract';
import { createChecksMiddleware } from './checks-middleware';

let app: Server<undefined>;
let gateway: ReturnType<typeof startGateway>;
let api: TestServer;
let root = '';

beforeAll(async () => {
  root = mkdtempSync(path.join(tmpdir(), 'lam-checks-api-'));
  app = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: (req) => (new URL(req.url).pathname === '/home' ? new Response('<!doctype html><html lang="ru"><body><h1>Дом</h1></body></html>', { headers: { 'content-type': 'text/html; charset=utf-8' } }) : new Response('сломано', { status: 500 })),
  });
  const store = new SessionStore(path.join(root, 'sessions'));
  gateway = startGateway({ port: 0, store });
  const service = new CheckService(path.join(root, 'checks'), launchSnapshotBrowser);
  api = await serveMiddleware(createChecksMiddleware({ service, gateway: { port: gateway.port ?? 0, store, bearer: createBearerCache() }, project: null }));
});

afterAll(async () => {
  await api.close();
  void gateway.stop(true);
  void app.stop(true);
  rmSync(root, { recursive: true, force: true });
});

const post = (action: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> => fetch(`${api.url}${CHECKS_PATH}/${action}`, { method: 'POST', body: JSON.stringify(body), headers });

async function state(): Promise<ChecksState> {
  return checksStateSchema.parse(await (await fetch(`${api.url}${CHECKS_PATH}?map=shop`)).json());
}

function map(): unknown {
  const baseUrl = `http://localhost:${app.port}`;
  const page = (id: string, p: string): unknown => ({ id, title: id, path: p, url: `${baseUrl}${p}` });
  return { version: 1, baseUrl, app: { name: 'shop' }, pages: [page('home', '/home'), page('bad', '/bad')], edges: [] };
}

describe('эндпоинты проверки', () => {
  test('запуск, ход, отчёт, снимок, скрытие проблемы', async () => {
    expect(await state()).toMatchObject({ progress: null, report: null });
    const started = await post('run', { map: 'shop', widths: [], keys: null, document: map() });
    expect([started.status, await started.text()]).toEqual([202, '{"ok":true}']);
    expect((await post('run', { map: 'shop', widths: [], keys: null, document: map() })).status).toBe(409);
    let s = await state();
    for (let i = 0; i < 200 && s.progress !== null; i++) {
      await Bun.sleep(200);
      s = await state();
    }
    expect(s.error).toBeNull();
    expect(s.report?.screens.map((x) => [x.target.nodeId, x.findings.map((f) => f.rule)])).toEqual([['home', []], ['bad', ['page-failed']]]);
    const shot = await fetch(`${api.url}${shotUrl('shop', s.report?.screens[0]?.shot ?? '')}`);
    expect([shot.status, shot.headers.get('content-type')]).toEqual([200, 'image/jpeg']);
    const signature = s.report?.screens[1]?.findings[0]?.signature ?? '';
    expect((await post('ignore', { map: 'shop', signature, ignored: true })).status).toBe(200);
    expect((await state()).ignored).toEqual([signature]);
  }, 60_000);

  test('неверный запрос — отказ с понятным текстом', async () => {
    const noDoc = await post('run', { map: 'other', widths: [], keys: null, document: null });
    expect([noDoc.status, await noDoc.text()]).toEqual([400, expect.stringContaining('document обязателен')]);
    expect((await post('run', { map: 'shop', widths: [10], keys: null, document: {} })).status).toBe(400);
    expect((await fetch(`${api.url}${CHECKS_PATH}?map=`)).status).toBe(400);
    expect((await fetch(`${api.url}${CHECKS_PATH}/shot?map=shop&file=../x`)).status).toBe(404);
    expect((await post('stop', {}, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await post('nope', {})).status).toBe(404);
  });

  test('карта не разобралась — ошибка прогона видна в состоянии', async () => {
    expect((await post('run', { map: 'shop', widths: [], keys: null, document: { bad: 1 } })).status).toBe(202);
    await Bun.sleep(300);
    expect((await state()).error).toContain('Не удалось разобрать JSON');
  });
});
