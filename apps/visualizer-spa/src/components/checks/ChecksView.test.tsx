/**
 * Вид «Проверка» как у пользователя: запуск, проблемы, фильтры, задача для ИИ,
 * перепроверка, скрытие, переход на карту; значок ошибок на ноде.
 */
import { useDom } from '../../test/dom';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, render, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { finding, type CheckReport, type ScreenResult } from '@live-app-map/checks';
import { useAppStore } from '../../store/app-store';
import { useChecksStore } from '../../store/checks-store';
import { useMapSourceStore } from '../../store/map-source-store';
import { useViewStore } from '../../store/view-store';
import { CheckBadge } from '../../flow/page-node/CheckBadge';
import { jsonResponse, openMap, resetStores, stubFetch } from '../../test/fixtures';
import { ChecksView } from './ChecksView';

useDom();

const boom = finding('js-exception', 'x is null', ['Feed.tsx']);
const warn = finding('console-error', 'Плохой ключ');

function screen(nodeId: string, findings: ScreenResult['findings']): ScreenResult {
  return {
    target: { key: `${nodeId}#hr`, nodeId, screenId: nodeId, title: `Экран ${nodeId}`, path: '/p', app: 'http://localhost:1', profile: 'hr', url: 'http://hr--h1.localhost:9/p', width: 1440, height: 900, steps: [], source: null, placeholderId: false },
    checkedAt: '', findings, fingerprint: nodeId, excerpt: nodeId, finalUrl: '', lcpMs: 1, requests: 1, shot: 'shots/a.jpg', previousShot: null,
  };
}

let net: ReturnType<typeof stubFetch> | null = null;
let ignored: string[] = [];
let report: CheckReport | null = null;
let mapName = '';
let firstNode = '';

beforeEach(() => {
  resetStores();
  const doc = openMap('korbor-miniapp');
  mapName = doc.project.name ?? 'мини-апп';
  useMapSourceStore.getState().setSource({ kind: 'catalog', id: mapName, label: mapName, path: '/__lam_project/map.json' });
  firstNode = doc.nodes[0]?.id ?? '';
  ignored = [];
  report = { version: 1, id: 'r', mapName, startedAt: '', finishedAt: '2026-12-25T10:00:00.000Z', widths: [390], notes: ['Роль «Админ»: вход не выдан'], screens: [screen(firstNode, [boom, warn]), screen('b', [warn])] };
  net = stubFetch((url, init) => {
    if (url.startsWith('/__lam_checks?')) {
      return jsonResponse({ ok: true, progress: null, error: null, report, previous: null, ignored });
    }
    if (url.endsWith('/ignore')) {
      ignored = [JSON.parse(String(init?.body)).signature];
    }
    return url.startsWith('/__lam_checks/') ? jsonResponse({ ok: true }, url.endsWith('/run') ? 202 : 200) : undefined;
  });
});
afterEach(() => net?.restore());

async function view() {
  const user = userEvent.setup({ document });
  const r = render(<ChecksView />);
  await act(() => useChecksStore.getState().load(mapName));
  return { user, ui: within(r.container) };
}

const titles = (ui: Awaited<ReturnType<typeof view>>['ui']): string[] => ui.queryAllByTestId('check-problem').map((b: HTMLElement) => b.getAttribute('data-rule') ?? '');
const posted = (action: string): unknown => JSON.parse(net?.calls.find((c) => c.url === `/__lam_checks/${action}`)?.body ?? 'null');

describe('вид «Проверка»', () => {
  test('без отчёта — что сделает проверка; кнопка запускает её для карты проекта с диска', async () => {
    report = null;
    const { user, ui } = await view();
    expect(ui.getByText(/откроет каждый экран/)).toBeTruthy();
    await user.click(ui.getByRole('button', { name: 'Планшет 768' }));
    await user.click(ui.getByTestId('checks-run'));
    await waitFor(() => expect(posted('run')).toEqual({ map: mapName, widths: [390, 768], keys: null, document: null }));
  });

  test('проблемы от ошибок к предупреждениям, заметка о входе, фильтр', async () => {
    const { user, ui } = await view();
    expect(titles(ui)).toEqual(['js-exception', 'console-error']);
    expect(ui.getByText('Роль «Админ»: вход не выдан')).toBeTruthy();
    await user.click(ui.getByRole('button', { name: /Предупреждения/ }));
    expect(titles(ui)).toEqual(['console-error']);
    expect(within(ui.getByTestId('check-detail')).getAllByRole('img')).toHaveLength(2);
  });

  test('перепроверка шлёт ключи экранов проблемы; скрытая уходит из списка', async () => {
    const { user, ui } = await view();
    await user.click(ui.getByRole('button', { name: 'Перепроверить 1 экран' }));
    await waitFor(() => expect(posted('run')).toMatchObject({ keys: [`${firstNode}#hr`] }));
    await user.click(ui.getByRole('button', { name: 'Скрыть' }));
    await waitFor(() => expect(titles(ui)).toEqual(['console-error']));
    await user.click(ui.getByRole('button', { name: /Скрытые/ }));
    expect(titles(ui)).toEqual(['js-exception']);
  });

  test('снимок ведёт на холст к этому экрану', async () => {
    const { user, ui } = await view();
    await user.click(ui.getByTitle('Показать на карте'));
    expect([useViewStore.getState().view, useAppStore.getState().selectedPageId]).toEqual(['screens', firstNode]);
  });

  test('сервер отказал — текст отказа на экране', async () => {
    const { user, ui } = await view();
    net?.restore();
    net = stubFetch(() => jsonResponse({ ok: false, error: 'проверка уже идёт' }, 409));
    await user.click(ui.getByTestId('checks-run'));
    await waitFor(() => expect(ui.getByRole('alert').textContent).toBe('проверка уже идёт'));
  });
});

describe('значок ошибок на ноде', () => {
  test('считает только ошибки; клик открывает проблему в проверке', async () => {
    const user = userEvent.setup({ document });
    const r = render(<><CheckBadge nodeId={firstNode} /><CheckBadge nodeId="b" /></>);
    await act(() => useChecksStore.getState().load(mapName));
    const [badge, ...rest] = within(r.container).getAllByRole('button');
    expect([badge?.textContent, rest.length]).toEqual(['1 ошибка', 0]);
    if (badge !== undefined) {
      await user.click(badge);
    }
    expect([useViewStore.getState().view, useChecksStore.getState().selected]).toEqual(['checks', boom.signature]);
  });
});
