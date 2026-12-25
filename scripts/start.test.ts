/** Когда интерфейс пересобирается. */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { isBuildStale } from './start';

let root = '';
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'lam-start-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function put(rel: string, at: number): void {
  const file = path.join(root, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, '');
  utimesSync(file, at, at);
}

test('сборки нет или исходник новее — пересобрать; node_modules и dist пакетов не считаются', () => {
  put('apps/visualizer-spa/src/lib/deep/a.ts', 100);
  expect(isBuildStale(root)).toBe(true);
  put('apps/visualizer-spa/dist/index.html', 200);
  put('packages/x/node_modules/y/i.js', 300);
  put('packages/x/dist/i.js', 300);
  expect(isBuildStale(root)).toBe(false);
  put('packages/x/src/i.ts', 300);
  expect(isBuildStale(root)).toBe(true);
});
