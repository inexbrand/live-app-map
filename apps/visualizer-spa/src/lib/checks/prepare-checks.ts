/**
 * Подготовка проверки: карта с состояниями проекта, вход под всеми ролями,
 * реальные параметры маршрутов — и из этого список экранов.
 */
import type { AppMapDocument } from '@live-app-map/schema';
import type { CheckTarget } from '@live-app-map/checks';
import { withBaseUrl } from '../../store/app/base-url';
import { gatewayDevAuthClient, syncDevAuth } from '../gateway/dev-auth-sync';
import type { BearerSource } from '../gateway/korbor-dogfood';
import { mapOrigins } from '../gateway/map-origins';
import { summarize, type SessionStore } from '../gateway/session-store';
import { readProfileSamples } from '../gateway/sessions-middleware';
import { parseAnyMap } from '../parse-map';
import { parseProjectStates } from '../project-states-parse';
import { nodeSampleLists } from '../route-samples';
import { expandStateNodes, mergeProjectStates } from '../state-nodes';
import { checkTargets } from './check-targets';

/** Шлюз, через который открываются экраны. */
export type CheckGateway = { readonly port: number; readonly store: SessionStore; readonly bearer: BearerSource };

/** Карта и состояния проекта как есть; notes — что не так с самой картой. */
export type CheckSource = { readonly map: unknown; readonly states: unknown; readonly notes?: readonly string[] };

/** Готовый список экранов и что не удалось при подготовке. */
export type PreparedChecks = { readonly targets: readonly CheckTarget[]; readonly notes: readonly string[] };

/** Карта с base и узлами-состояниями — как на холсте. */
function documentOf(source: CheckSource): AppMapDocument {
  const parsed = parseAnyMap(source.map);
  if (!parsed.ok) {
    throw new Error(parsed.message);
  }
  const doc = parsed.document.baseUrl === null || parsed.document.baseUrl === undefined ? parsed.document : withBaseUrl(parsed.document, parsed.document.baseUrl).document;
  const states = parseProjectStates(200, source.states);
  if (states.kind === 'error') {
    throw new Error(states.message);
  }
  return expandStateNodes(mergeProjectStates(doc, states.kind === 'ok' ? states.states : null), true);
}

/** Вход под ролями приложений карты — всегда новый: на отозванной сессии все экраны роли были бы «нет доступа». Сбои — в заметки отчёта. */
async function login(store: SessionStore, doc: AppMapDocument): Promise<string[]> {
  const report = await syncDevAuth(store, mapOrigins(doc.nodes), gatewayDevAuthClient(), { force: true });
  return [
    ...report.sources.filter((s) => s.state === 'error').map((s) => `${s.origin}: роли входа не получены — ${s.error ?? 'нет ответа'}`),
    ...report.profiles.filter((p) => p.state === 'error').map((p) => `Роль «${p.label}»: вход не выдан — ${p.error ?? 'нет ответа'}`),
  ];
}

/** Первые id списков под каждым профилем каждого приложения. */
async function samplesFor(gateway: CheckGateway, doc: AppMapDocument): Promise<Map<string, Map<string, string | null>>> {
  const lists = [...new Set(doc.nodes.flatMap((n) => nodeSampleLists(doc, n)))];
  const out = new Map<string, Map<string, string | null>>();
  const origins = new Set(mapOrigins(doc.nodes));
  const pairs = gateway.store.list().flatMap((p) => summarize(p).origins.filter((o) => origins.has(o.origin)).map((o) => ({ profileId: p.id, origin: o.origin })));
  const answers = await Promise.all(pairs.map(async (p) => ({ p, r: await readProfileSamples(gateway.store, gateway.bearer, { ...p, lists }) })));
  for (const { p, r } of answers) {
    const known = out.get(p.profileId) ?? new Map<string, string | null>();
    for (const [list, id] of r.ok ? Object.entries(r.values) : []) {
      known.set(list, known.get(list) ?? id);
    }
    out.set(p.profileId, known);
  }
  return out;
}

/**
 * Подготовить проверку карты.
 *
 * @param gateway - шлюз
 * @param source - карта и состояния проекта
 */
export async function prepareChecks(gateway: CheckGateway, source: CheckSource): Promise<PreparedChecks> {
  const doc = documentOf(source);
  const notes = [...(source.notes ?? []), ...(await login(gateway.store, doc))];
  const samples = await samplesFor(gateway, doc);
  return { targets: checkTargets(doc, { port: gateway.port, profiles: gateway.store.list().map(summarize), samples }), notes };
}
