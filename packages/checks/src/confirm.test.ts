/** Ошибка считается ошибкой, только если повторилась. */
import { expect, test } from 'bun:test';
import { confirmScreen, needsConfirmation } from './confirm';
import { finding } from './rules';
import type { CheckFinding, ScreenResult } from './schema';

const screen = (excerpt: string, findings: readonly CheckFinding[]): ScreenResult => ({
  target: { key: 'a#hr', nodeId: 'a', screenId: 'a', title: 'a', path: '/a', app: '', profile: 'hr', url: '', width: 1, height: 1, steps: [], source: null, placeholderId: false },
  checkedAt: '', findings: [...findings], fingerprint: '', excerpt, finalUrl: '', lcpMs: null, requests: 0, shot: null, previousShot: null,
});
const boom = finding('js-exception', 'x is null');
const gate = finding('server-error', 'GET /a — 502', ['тело']);
const warn = finding('console-error', 'ключ');

test('перепроверяются экраны с ошибками и медленные', () => {
  expect([needsConfirmation(screen('', [warn, boom])), needsConfirmation(screen('', [warn])), needsConfirmation(screen('', [])), needsConfirmation(screen('', [finding('slow-request', 'GET /a')]))]).toEqual([true, false, false, true]);
});

test('повторилась — ошибка, не повторилась — заметка; остальное из второго открытия', () => {
  const r = confirmScreen(screen('было', [boom, gate, warn, finding('slow-request', 'GET /a')]), screen('стало', [boom]));
  expect(r.excerpt).toBe('стало');
  expect(r.findings.map((f) => [f.rule, f.message])).toEqual([['js-exception', 'x is null'], ['flaky', 'Сервер ответил ошибкой: GET /a — 502']]);
});
