/** Tools проверки: агент читает настоящий отчёт с диска. */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { finding, type CheckReport } from '@live-app-map/checks';
import { CheckStore, resolveChecksDir } from '@live-app-map/checks/store';
import { callTool } from './tools';

let root = '';
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'lam-mcp-checks-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const call = (name: string, args: Record<string, unknown>): { readonly error: boolean; readonly text: string } => {
  const r = callTool(name, args, { lamDir: path.join(root, '.lam-feedback') });
  return { error: r.isError === true, text: r.content[0]?.text ?? '' };
};

function save(): void {
  const target = { key: 'feed#hr', nodeId: 'feed', screenId: 'feed', title: 'Лента', path: '/feed', app: 'http://localhost:1', profile: 'hr', url: 'http://localhost:1/feed', width: 1440, height: 900, steps: [], source: 'src/Feed.tsx', placeholderId: false };
  const findings = [finding('js-exception', 'x is null'), finding('image-no-alt', 'a.png')];
  const report: CheckReport = {
    version: 1, id: '20261225-100000-000', mapName: 'shop', startedAt: '', finishedAt: '2026-12-25T10:00:00.000Z', widths: [], notes: [],
    screens: [{ target, checkedAt: '', findings, fingerprint: 'f', excerpt: 'Лента вакансий', finalUrl: target.url, lcpMs: 1, requests: 1, shot: null, previousShot: null }],
  };
  new CheckStore(resolveChecksDir(path.join(root, '.lam-feedback')), 'shop').save(report);
}

describe('tools проверки', () => {
  test('список проблем с фильтром по важности, затем проблема целиком', () => {
    save();
    const list = JSON.parse(call('list_check_problems', { mapName: 'shop', severity: 'error' }).text);
    expect(list).toMatchObject({ screens: 1, counts: { error: 1, notice: 1 }, problems: [{ title: 'Ошибка JavaScript', message: 'x is null' }] });
    expect(list.problems).toHaveLength(1);
    const one = JSON.parse(call('get_check_problem', { mapName: 'shop', signature: list.problems[0].signature }).text);
    expect(one.screens).toEqual([{ nodeId: 'feed', title: 'Лента', path: '/feed', role: 'hr', source: 'src/Feed.tsx', finalUrl: 'http://localhost:1/feed', text: 'Лента вакансий' }]);
    expect(one.task).toContain('файл src/Feed.tsx');
  });

  test('нет отчёта, нет проблемы, нет имени карты — понятный отказ', () => {
    expect(call('list_check_problems', { mapName: 'shop' })).toMatchObject({ error: true, text: expect.stringContaining('bun run check') });
    expect(call('list_check_problems', {})).toMatchObject({ error: true, text: expect.stringContaining('mapName обязателен') });
    save();
    expect(call('get_check_problem', { mapName: 'shop', signature: 'нет' })).toMatchObject({ error: true, text: expect.stringContaining('нет в последнем отчёте') });
  });
});
