/** Правила одного экрана. */
import { describe, expect, test } from 'bun:test';
import { observation, seenPage } from './fixtures.test-helpers';
import { screenFindings, textFingerprint, type SeenRequest } from './rules';

const rules = (o: Parameters<typeof observation>[0]): string[] => screenFindings(observation(o)).map((f) => f.rule);
const req = (url: string, status: number | null, over: Partial<SeenRequest> = {}): SeenRequest => ({ method: 'GET', url, status, error: null, ms: 20, ...over });

describe('screenFindings', () => {
  test('исправный экран — без находок', () => {
    expect(rules({ requests: [req('/api/a', 200)] })).toEqual([]);
  });

  test('документ не открылся — одна находка, следствия не перечисляются', () => {
    expect(rules({ navError: 'нет ответа', exceptions: ['x'] })).toEqual(['page-failed']);
    expect(rules({ status: 500, consoleErrors: ['x'], requests: [req('/', 500)] })).toEqual(['page-failed']);
  });

  test('пустой экран и экран ошибки фреймворка', () => {
    expect(rules({ page: seenPage({ text: '  ' }) })).toEqual(['blank-screen']);
    expect(rules({ page: seenPage({ text: '', media: 1 }) })).toEqual([]);
    expect(rules({ page: seenPage({ crash: 'Build Error', unlabeled: ['button'] }) })).toEqual(['app-crashed']);
  });

  test('запросы: 5xx, 4xx, нет входа, обрыв, медленный', () => {
    expect(rules({ requests: [req('/a', 503), req('/b', 404), req('/c', 401), req('/d', null, { error: 'ERR_REFUSED' }), req('/e', 200, { ms: 1500 })] })).toEqual([
      'server-error',
      'request-rejected',
      'not-authorized',
      'network-failed',
      'slow-request',
    ]);
  });

  test('сбой, за которым тот же запрос удался, — не проблема', () => {
    expect(rules({ requests: [req('/api/me?x=1', 401), req('/api/me?x=2', 200)] })).toEqual([]);
    expect(rules({ requests: [req('/api/me', 200), req('/api/me', 500)] })).toEqual(['server-error']);
  });

  test('пустой экран с запросом без ответа — виноват сервер, а не вёрстка', () => {
    const [f, ...rest] = screenFindings(observation({ page: seenPage({ text: '' }), pending: ['GET /api/me'] }));
    expect([f?.rule, f?.detail, rest.length]).toEqual(['stuck-loading', ['GET /api/me'], 0]);
  });

  test('выдуманный id: 404 — заметка, а не отказ; 500 остаётся ошибкой', () => {
    expect(rules({ placeholderId: true, requests: [req('/api/users/demo', 404), req('/api/x', 500)] })).toEqual(['server-error', 'no-real-id']);
  });

  test('ширина, скорость, шаги, консоль, вид', () => {
    expect(rules({ overflow: [{ width: 1440, extra: 0, culprits: [] }, { width: 390, extra: 40, culprits: ['table.list'] }] })).toEqual(['overflow-x']);
    expect(rules({ lcpMs: 4000 })).toEqual(['slow-screen']);
    expect(rules({ lcpMs: 3999 })).toEqual([]);
    expect(rules({ stepError: 'шаг 1 не выполнен', consoleErrors: ['Warning'] })).toEqual(['step-failed', 'console-error']);
    expect(rules({ changed: 0.004 })).toEqual([]);
    expect(rules({ changed: 0.2 })).toEqual(['visual-change']);
  });

  test('одна ошибка с разными id — одна подпись и одна находка', () => {
    const f = screenFindings(observation({ exceptions: ['Нет вакансии 12', 'Нет вакансии 99', 'Нет чата 1'] }));
    expect(f.map((x) => x.message)).toEqual(['Нет вакансии 99', 'Нет чата 1']);
  });
});

describe('textFingerprint', () => {
  test('числа, регистр и пробелы не важны; пустой текст — пусто', () => {
    expect(textFingerprint('Откликов 5\n Сегодня')).toBe(textFingerprint('откликов 17 сегодня'));
    expect(textFingerprint('Лента')).not.toBe(textFingerprint('Чаты'));
    expect(textFingerprint(' 12 ')).toBe('');
  });
});
