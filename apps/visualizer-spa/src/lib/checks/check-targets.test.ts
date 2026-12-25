/** Что проверяется: экран × роль, состояния, выдуманные id. */
import { describe, expect, test } from 'bun:test';
import type { AppMapDocument } from '@live-app-map/schema';
import { appMap } from '../../test/fixtures';
import type { ProfileSummary } from '../gateway/session-store';
import { expandStateNodes, mergeProjectStates } from '../state-nodes';
import { checkTargets } from './check-targets';

const doc: AppMapDocument = appMap('korbor-miniapp');
const origin = new URL(doc.baseUrl ?? '').origin;
const profile = (id: string, at = origin): ProfileSummary => ({ id, label: id, role: id, origins: [{ origin: at, cookies: ['s'], storageKeys: [] }], updatedAt: '' });
const gateway = { port: 4320, profiles: [profile('recruiter'), profile('employer'), profile('admin', 'http://localhost:16002')], samples: new Map() };

describe('checkTargets', () => {
  test('каждый экран — под каждой ролью своего приложения, чужие роли не берутся', () => {
    const targets = checkTargets(doc, gateway);
    const feed = targets.filter((t) => t.path === '/feed');
    expect(feed.map((t) => t.profile).sort()).toEqual(['employer', 'recruiter']);
    expect(feed.every((t) => new URL(t.url).host.startsWith(`${t.profile}--`))).toBe(true);
    expect(new Set(targets.map((t) => t.key)).size).toBe(targets.length);
  });

  test('профилей нет — экран проверяется без входа', () => {
    const targets = checkTargets(doc, { ...gateway, profiles: [] });
    expect(new Set(targets.map((t) => t.profile))).toEqual(new Set(['anon']));
  });

  test('состояние — под своей ролью, со своими шагами и ссылкой на экран', () => {
    const feed = doc.nodes.find((n) => n.pathPattern === '/feed');
    const id = feed?.id ?? '';
    const states = new Map([[id, [{ id: 'open', name: 'open', label: 'Открыты', role: 'recruiter', steps: [{ click: 'text=Фильтры' }] }]]]);
    const own = checkTargets(expandStateNodes(mergeProjectStates(doc, states), true), gateway).filter((t) => t.screenId === id && t.nodeId !== id);
    expect(own.map((t) => [t.profile, t.steps])).toEqual([['recruiter', [{ click: 'text=Фильтры' }]]]);
    expect(own[0]?.url).toContain('lam_state=');
  });

  test('id из списка API подставлен; не нашёлся — экран помечен', () => {
    const vacancy = (samples: Map<string, Map<string, string | null>>) => checkTargets(doc, { ...gateway, samples }).find((t) => t.nodeId.endsWith('/vacancies/[id]') && t.profile === 'recruiter');
    expect(vacancy(new Map())?.placeholderId).toBe(true);
    const lists = new Map((doc.code?.routes ?? []).map((r): [string, string] => [r.path, 'id-7']));
    const real = vacancy(new Map([['recruiter', lists]]));
    expect([real?.placeholderId, real?.url.includes('/vacancies/id-7')]).toEqual([false, true]);
  });
});
