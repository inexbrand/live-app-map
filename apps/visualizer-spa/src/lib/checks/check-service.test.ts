/**
 * Проверка на настоящем headless-браузере: страницы с известными поломками на
 * Bun.serve, отчёт на диске, перепроверка, остановка.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Server } from 'bun';
import { decode } from 'jpeg-js';
import type { CheckReport, CheckRule, CheckTarget } from '@live-app-map/checks';
import { launchSnapshotBrowser } from '../gateway/snapshot-browser';
import { CheckService } from './check-service';

const html = (body: string): string => `<!doctype html><html lang="ru"><head><title>t</title></head><body style="margin:0;background:#fff;color:#111">${body}</body></html>`;

/** Страница → разметка; что должно найтись — в тестах ниже. */
const PAGES: Record<string, string> = {
  '/ok': html('<h1>Всё хорошо</h1><button>Сохранить</button><input aria-label="Имя">'),
  '/boom': html('<p>Текст</p><script>console.error("Плохой ключ"); throw new Error("нет данных 42")</script>'),
  '/blank': html('<div></div>'),
  '/wide': html('<p>Таблица</p><table class="report" style="width:900px"><tr><td>Очень широкая таблица</td></tr></table>'),
  '/sloppy': html('<p id="x" style="color:#eee">Бледный текст</p><p id="x">Второй</p><button class="close"></button><img src="/missing.png" width="80" height="80">'),
  '/api': html('<p>Список</p><script>fetch("/data/500");fetch("/data/404");fetch("/data/401").then(function(){fetch("/data/401?again=1")})</script>'),
  '/wait': html('<div id="r"></div><script>fetch("/data/never").then(function(){document.getElementById("r").textContent="готово"})</script>'),
  '/chart': html('<p>График</p><div id="c" style="height:0;background:#0a0"></div><script>var h=0;var t=setInterval(function(){h+=70;document.getElementById("c").style.height=h+"px";if(h>=700)clearInterval(t)},100)</script>'),
  '/modal': html('<button onclick="document.body.append(\'Открыто\')">Открыть</button>'),
};

let app: Server<undefined>;
let root = '';
let service: CheckService;
/** Браузер теста «закрыл вкладку» и закрывалась ли она уже. */
let opened: Awaited<ReturnType<typeof launchSnapshotBrowser>> | null = null;
let tabClosed = false;
let browserKilled = false;
/** Цвет страницы /paint: меняется между прогонами. */
let paint = '#0a0';

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), 'lam-check-'));
  let auth = 0;
  let shaky = 0;
  app = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    idleTimeout: 60,
    fetch: async (req) => {
      const p = new URL(req.url).pathname;
      if (p === '/data/never') {
        await Bun.sleep(30_000);
      }
      if (p === '/kills-browser') {
        if (!browserKilled) {
          browserKilled = true;
          const cdp = await opened?.newBrowserCDPSession();
          cdp?.send('Browser.crash').catch(() => undefined);
        }
        return new Response(html('<p>Открылась</p>'), { headers: { 'content-type': 'text/html; charset=utf-8' } });
      }
      if (p === '/closes-tab') {
        if (!tabClosed) {
          tabClosed = true;
          await Promise.all((opened?.contexts() ?? []).flatMap((c) => c.pages()).map((tab) => tab.close()));
        }
        return new Response(html('<p>Открылась</p>'), { headers: { 'content-type': 'text/html; charset=utf-8' } });
      }
      if (p === '/shaky') {
        // Сбой один раз: при втором открытии экран работает
        return new Response(html('<p>Жив</p>'), { status: shaky++ === 0 ? 502 : 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
      }
      if (p === '/data/401') {
        // Первый отказ, затем вход обновился — это не проблема
        return new Response('{}', { status: auth++ === 0 ? 401 : 200 });
      }
      if (p.startsWith('/data/')) {
        return new Response('{}', { status: Number(p.slice(6)) });
      }
      const page = p === '/paint' ? html(`<p>Цвет</p><div style="height:300px;background:${paint}"></div>`) : PAGES[p];
      return page === undefined ? new Response('нет', { status: p === '/dead' ? 503 : 404 }) : new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    },
  });
  service = new CheckService(root, launchSnapshotBrowser);
});

afterAll(() => {
  void app.stop(true);
  rmSync(root, { recursive: true, force: true });
});

function target(p: string, over: Partial<CheckTarget> = {}): CheckTarget {
  return { key: `${p}#anon`, nodeId: p, screenId: p, title: p, path: p, app: `http://127.0.0.1:${app.port}`, profile: 'anon', url: `http://127.0.0.1:${app.port}${p}`, width: 1000, height: 700, steps: [], source: null, placeholderId: false, ...over };
}

function run(mapName: string, targets: readonly CheckTarget[], keys: readonly string[] | null = null): Promise<CheckReport> {
  return service.run({ mapName, widths: [390], keys, prepare: async () => ({ targets, notes: [] }) });
}

const rulesOf = (r: CheckReport, p: string): CheckRule[] => r.screens.find((s) => s.target.path === p)?.findings.map((f) => f.rule) ?? [];

describe('проверка экранов в браузере', () => {
  test('каждая поломка найдена, исправная страница чиста', async () => {
    const paths = ['/ok', '/boom', '/blank', '/wide', '/sloppy', '/api', '/dead', '/wait', '/shaky'];
    const r = await run('all', [...paths.map((p) => target(p)), target('/modal', { steps: [{ click: 'text=Нет такой' }] })]);
    expect(Object.fromEntries([...paths, '/modal'].map((p) => [p, rulesOf(r, p)]))).toEqual({
      '/ok': [],
      '/boom': ['js-exception', 'console-error'],
      '/blank': ['blank-screen'],
      '/wide': ['overflow-x'],
      '/sloppy': ['broken-image', 'low-contrast', 'unlabeled-control', 'image-no-alt', 'duplicate-id'],
      '/api': ['server-error', 'request-rejected'],
      '/dead': ['page-failed'],
      '/wait': ['stuck-loading'],
      '/shaky': ['flaky'],
      '/modal': ['step-failed'],
    });
    const wide = r.screens.find((s) => s.target.path === '/wide')?.findings[0];
    expect(wide?.message).toContain('390');
    expect(wide?.detail).toContain('table.report');
    expect(service.store('all').latest(1)[0]?.id).toBe(r.id);
    expect(service.store('all').readShot(r.screens[0]?.shot ?? '')?.length ?? 0).toBeGreaterThan(1000);
  }, 90_000);

  test('вид изменился — заметка и прошлый снимок рядом; не изменился — тихо', async () => {
    await run('paint', [target('/paint')]);
    expect(rulesOf(await run('paint', [target('/paint')]), '/paint')).toEqual([]);
    paint = '#a00';
    const r = await run('paint', [target('/paint')]);
    expect(rulesOf(r, '/paint')).toEqual(['visual-change']);
    expect(service.store('paint').readShot(r.screens[0]?.previousShot ?? '')).not.toBeNull();
  }, 60_000);

  test('график дорисовался после загрузки — на снимке готовый вид', async () => {
    const r = await run('chart', [target('/chart')]);
    const img = decode(service.store('chart').readShot(r.screens[0]?.shot ?? '') ?? new Uint8Array(), { useTArray: true });
    const at = (650 * img.width + 500) * 4;
    expect((img.data[at + 1] ?? 0) > 120 && (img.data[at] ?? 255) < 80).toBe(true);
  }, 30_000);

  test('перепроверка одного экрана обновляет его и сохраняет остальные', async () => {
    const all = [target('/ok'), target('/blank')];
    await run('part', all);
    const r = await run('part', all, ['/ok#anon']);
    expect(r.screens.map((s) => s.target.path)).toEqual(['/ok', '/blank']);
    expect(rulesOf(r, '/blank')).toEqual(['blank-screen']);
  }, 60_000);

  test('браузер закрыл вкладку посреди открытия — экран открывается заново, приложение не виновато', async () => {
    const own = new CheckService(path.join(root, 'closed'), async () => (opened = await launchSnapshotBrowser()));
    const r = await own.run({ mapName: 'closed', widths: [], keys: null, prepare: async () => ({ targets: [target('/closes-tab')], notes: [] }) });
    expect(rulesOf(r, '/closes-tab')).toEqual([]);
  }, 60_000);

  test('браузер упал посреди прогона — запускается новый, все экраны проверены', async () => {
    let launches = 0;
    const own = new CheckService(path.join(root, 'crash'), async () => {
      launches++;
      return (opened = await launchSnapshotBrowser());
    });
    const targets = [target('/ok'), target('/kills-browser'), target('/modal'), target('/ok', { key: 'ok-2' }), target('/modal', { key: 'modal-2' }), target('/ok', { key: 'ok-3' })];
    const r = await own.run({ mapName: 'crash', widths: [], keys: null, prepare: async () => ({ targets, notes: [] }) });
    expect(r.screens.map((x) => x.findings.map((f) => f.message))).toEqual(targets.map(() => []));
    expect(launches).toBe(2);
  }, 60_000);

  test('второй прогон во время первого — отказ; остановка завершает прогон', async () => {
    const first = run('stop', Array.from({ length: 12 }, (_, i) => target('/ok', { key: `k${i}` })));
    await expect(run('stop', [target('/ok')])).rejects.toThrow('уже идёт');
    service.stop();
    const r = await first;
    expect(r.screens.length).toBeLessThan(12);
    expect(service.progress()).toBeNull();
  }, 60_000);

  test('нет экранов — понятная ошибка, она видна и после прогона', async () => {
    await expect(run('none', [])).rejects.toThrow('нет экранов с адресом');
    expect(service.lastError('none')).toContain('нет экранов');
    expect(service.lastError('all')).toBeNull();
  });
});
