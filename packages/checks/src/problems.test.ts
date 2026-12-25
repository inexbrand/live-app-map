/** Проблемы отчёта: группы, сравнение с прошлой проверкой, текст. */
import { describe, expect, test } from 'bun:test';
import { report, screen } from './fixtures.test-helpers';
import { problemPrompt, plural, reportText } from './format';
import { countProblems, fixedProblems, mergeReports, problemsOf } from './problems';
import { finding } from './rules';

const NONE = { previous: null, ignored: new Set<string>() };
const boom = finding('js-exception', 'boom');
const warn = finding('console-error', 'warn');

describe('problemsOf', () => {
  test('одинаковые находки экранов — одна проблема; ошибки раньше предупреждений', () => {
    const r = report([screen('a', { findings: [warn, boom] }), screen('b', { findings: [warn] }), screen('c')]);
    expect(problemsOf(r, NONE).map((p) => [p.rule, p.screens])).toEqual([
      ['js-exception', ['a#recruiter']],
      ['console-error', ['a#recruiter', 'b#recruiter']],
    ]);
  });

  test('три разных экрана с одним текстом — ошибка у каждого; два — совпадение; другая роль не в счёт', () => {
    const same = (id: string, profile = 'recruiter') => screen(id, { fingerprint: 'x', excerpt: 'Согласие', target: { profile } });
    expect(problemsOf(report([same('a'), same('b')]), NONE)).toEqual([]);
    expect(problemsOf(report([same('a'), same('b'), same('c', 'employer')]), NONE)).toEqual([]);
    const [p] = problemsOf(report([same('a'), same('b'), same('c')]), NONE);
    expect([p?.rule, p?.screens.length]).toEqual(['same-screen', 3]);
    expect(p?.detail[0]).toContain('Согласие');
  });

  test('перенаправление на открытый экран — заметка; если роль везде попадает на один экран (слетел вход) — ошибка', () => {
    const at = (id: string, to: string) => screen(id, { fingerprint: `fp-${to}`, excerpt: `Текст ${to}`, finalUrl: `http://localhost:1/${to}` });
    const moved = ['a', 'b', 'c'].map((id) => at(id, 'feed'));
    const home = [...moved, at('feed', 'feed'), at('chats', 'chats')];
    expect(problemsOf(report(home), NONE).map((p) => [p.rule, p.severity, p.screens.length])).toEqual([['redirected', 'notice', 3]]);
    const lost = [...moved, at('feed', 'feed')];
    expect(problemsOf(report(lost), NONE).map((p) => [p.rule, p.screens.length])).toEqual([['same-screen', 4]]);
  });

  test('экран или состояние с текстом состояния «ошибка» — ошибка; похожее начало и другой экран — нет', () => {
    const st = (id: string, kind: string, excerpt: string, screenId = 'a') => screen(`${screenId}@state:${id}`, { excerpt, target: { screenId, stateKind: kind } });
    const r = report([
      screen('a', { excerpt: 'Заявки Взято Собеседование' }),
      st('error', 'error', 'Заявки Что-то пошло не так Повторить req-1'),
      st('closed', 'data', 'Заявки Что-то пошло не так Повторить'),
      st('empty', 'empty', 'Заявки'),
      st('data', 'data', 'Заявки Что-то пошло не так Повторить', 'b'),
    ]);
    expect(problemsOf(r, NONE).map((p) => [p.rule, p.severity, p.screens])).toEqual([['unexpected-error', 'error', ['a@state:closed#recruiter']]]);
  });

  test('экран открыт другой роли — это закрытый доступ, а не ошибка; закрыт всем — ошибка', () => {
    const denied = finding('not-authorized', 'GET /api/x — 403');
    const by = (id: string, profile: string, over = {}) => screen(id, { ...over, target: { profile } });
    const one = report([by('a', 'recruiter', { findings: [denied] }), by('a', 'employer')]);
    expect(problemsOf(one, NONE).map((p) => [p.rule, p.screens])).toEqual([['role-no-access', ['a#recruiter']]]);
    const all = report([by('a', 'recruiter', { findings: [denied] }), by('a', 'employer', { findings: [denied] })]);
    expect(problemsOf(all, NONE).map((p) => p.rule)).toEqual(['not-authorized']);
    const home = { fingerprint: 'home' };
    const moved = report(['a', 'b', 'c'].flatMap((id) => [by(id, 'recruiter', home), by(id, 'employer')]));
    expect(problemsOf(moved, NONE).map((p) => [p.rule, p.screens.length])).toEqual([['role-no-access', 3]]);
  });

  test('не открывшиеся экраны не считаются одинаковыми', () => {
    const dead = (id: string) => screen(id, { fingerprint: 'x', findings: [finding('page-failed', 'Сервер ответил 500')] });
    expect(problemsOf(report([dead('a'), dead('b'), dead('c')]), NONE).map((p) => p.rule)).toEqual(['page-failed']);
  });

  test('состояние с текстом своего экрана — не применилось', () => {
    const state = screen('a@state:empty', { fingerprint: 'fp-a', target: { screenId: 'a' } });
    expect(problemsOf(report([screen('a'), state]), NONE).map((p) => [p.rule, p.screens])).toEqual([['state-not-applied', ['a@state:empty#recruiter']]]);
  });

  test('новая против прошлой проверки; скрытая — в конце и не в счёте', () => {
    const r = report([screen('a', { findings: [boom, warn] })]);
    const list = problemsOf(r, { previous: report([screen('a', { findings: [warn] })]), ignored: new Set([boom.signature]) });
    expect(list.map((p) => [p.rule, p.isNew, p.ignored])).toEqual([['console-error', false, false], ['js-exception', true, true]]);
    expect(countProblems(list)).toEqual({ error: 0, warning: 1, notice: 0 });
  });
});

describe('fixedProblems и mergeReports', () => {
  test('исправлено — было, стало нет, экран проверен; непроверенный экран не в счёт', () => {
    const before = report([screen('a', { findings: [boom] }), screen('b', { findings: [warn] })]);
    expect(fixedProblems(report([screen('a')]), before).map((p) => p.rule)).toEqual(['js-exception']);
    expect(fixedProblems(report([screen('a')]), null)).toEqual([]);
  });

  test('перепроверка части экранов заменяет их и сохраняет остальные', () => {
    const merged = mergeReports(report([screen('a', { findings: [boom] }), screen('b', { findings: [warn] })]), report([screen('a'), screen('c')], { id: 'n' }));
    expect(merged.id).toBe('n');
    expect(merged.screens.map((s) => [s.target.nodeId, s.findings.length])).toEqual([['a', 0], ['b', 1], ['c', 0]]);
  });
});

describe('текст', () => {
  test('задача агенту: проблема, экраны, файлы', () => {
    const r = report([screen('a', { findings: [boom], target: { source: 'src/A.tsx' } })]);
    const [p] = problemsOf(r, NONE);
    const text = p === undefined ? '' : problemPrompt(p, r);
    expect(text).toContain('Ошибка JavaScript (ошибка): boom');
    expect(text).toContain('файл src/A.tsx');
    expect(text).toContain('1 экран)');
  });

  test('сводка: счёт, пометка новой, без скрытых', () => {
    const r = report([screen('a', { findings: [boom, warn] })], { notes: ['роль admin: нет входа'] });
    const text = reportText(r, problemsOf(r, { previous: report([screen('a')]), ignored: new Set([warn.signature]) }));
    expect(text).toContain('1 экран, 1 ошибка, 0 предупреждений');
    expect(text).toContain('[ошибка] [новая] Ошибка JavaScript: boom');
    expect(text).toContain('! роль admin: нет входа');
    expect(text).not.toContain('warn');
  });

  test('склонение', () => {
    expect([1, 2, 5, 11, 12, 21, 22, 111].map((n) => plural(n, 'экран', 'экрана', 'экранов'))).toEqual(['1 экран', '2 экрана', '5 экранов', '11 экранов', '12 экранов', '21 экран', '22 экрана', '111 экранов']);
  });
});
