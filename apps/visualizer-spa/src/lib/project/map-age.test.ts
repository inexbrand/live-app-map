/** Устаревшая карта проекта: настоящие файлы во временной папке. */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { staleMapNote } from './map-age';

let root = '';
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'lam-age-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function put(rel: string, at: number): string {
  const file = path.join(root, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, '');
  utimesSync(file, at, at);
  return file;
}

test('код новее карты — предупреждение с папкой и командой; тесты, зависимости и сборка не в счёт', () => {
  const map = put('.live-app-map/map.json', 1000);
  put('apps/web/src/pages/Home.tsx', 900);
  put('apps/web/src/Home.test.tsx', 2000);
  put('apps/web/node_modules/x/i.js', 2000);
  put('apps/web/.next/i.js', 2000);
  put('apps/admin/src/App.tsx', 900);
  expect(staleMapNote(root, map, ['apps/web', 'apps/admin'])).toBeNull();
  put('apps/web/src/pages/New.tsx', 2000);
  const note = staleMapNote(root, map, ['apps/web', 'apps/admin']) ?? '';
  expect(note).toContain('(apps/web)');
  expect(note).toContain('bun run scan -- --project');
});
