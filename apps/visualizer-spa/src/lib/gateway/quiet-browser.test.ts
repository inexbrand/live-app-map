/**
 * Служебный браузер не вмешивается в приложение: настоящий headless Helium со встроенным блокировщиком.
 */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { Server } from 'bun';
import type { Browser } from '@playwright/test';
import { launchSnapshotBrowser } from './snapshot-browser';

let app: Server<undefined>;
let browser: Browser;
let hits = 0;

beforeAll(async () => {
  app = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: (req) => {
      hits += new URL(req.url).pathname === '/screen' ? 1 : 0;
      return new Response('<!doctype html><h1>Экран</h1>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
    },
  });
  browser = await launchSnapshotBrowser();
});

afterAll(async () => {
  await browser.close();
  void app.stop(true);
});

test('вкладка не перезагружается сама, расширений нет и в новом контексте', async () => {
  const cdp = await browser.newBrowserCDPSession();
  for (let i = 0; i < 2; i++) {
    const context = await browser.newContext();
    const page = await context.newPage();
    hits = 0;
    await page.goto(`http://127.0.0.1:${app.port}/screen`);
    await page.waitForTimeout(5000);
    expect(hits).toBe(1);
    const { targetInfos } = await cdp.send('Target.getTargets');
    expect(targetInfos.filter((t) => t.type === 'background_page')).toEqual([]);
    await context.close();
  }
}, 30_000);
