/** Аргументы и код выхода команды check. */
import { describe, expect, test } from 'bun:test';
import { isFailed, parseCheckArgs } from './check-cli';

describe('parseCheckArgs', () => {
  test('умолчания и все флаги', () => {
    expect(parseCheckArgs(['--project', '../shop'], {})).toEqual({ project: '../shop', widths: [390], failOn: 'error', json: null });
    expect(parseCheckArgs(['--widths', '390,768', '--fail-on', 'none', '--json', 'r.json'], { LAM_PROJECT: '../shop' })).toEqual({ project: '../shop', widths: [390, 768], failOn: 'none', json: 'r.json' });
  });

  test('неверное — ошибка с подсказкой', () => {
    expect(() => parseCheckArgs([], {})).toThrow('--project обязателен');
    expect(() => parseCheckArgs(['--project', '--json'], {})).toThrow('--project: укажите значение');
    expect(() => parseCheckArgs(['--project', 'x', '--widths', '390,abc'], {})).toThrow('--widths');
    expect(() => parseCheckArgs(['--project', 'x', '--fail-on', 'all'], {})).toThrow('--fail-on');
  });
});

describe('isFailed', () => {
  test('порог важности решает, падать ли', () => {
    const warn = { error: 0, warning: 2, notice: 5 };
    expect([isFailed(warn, 'error'), isFailed(warn, 'warning'), isFailed({ ...warn, error: 1 }, 'none'), isFailed({ ...warn, error: 1 }, 'error')]).toEqual([false, true, false, true]);
  });
});
