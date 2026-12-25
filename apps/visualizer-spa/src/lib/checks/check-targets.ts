/**
 * Что проверять: каждый экран карты под каждой ролью его приложения и каждое
 * состояние из states.ts под своей ролью.
 */
import type { AppMapDocument, AppMapNode, AppMapPageState } from '@live-app-map/schema';
import type { CheckTarget } from '@live-app-map/checks';
import { ANON_PROFILE, parseGatewayHost } from '../gateway/gateway-host';
import type { ProfileSummary } from '../gateway/session-store';
import { sampledPath, screenPattern } from '../route-samples';
import { baseUrlOf, gatewayUrl, urlWithState, type GatewayContext } from '../screen-url';
import { stateNodeInfo } from '../state-nodes';
import { resolveNodeViewport } from '../viewport';

/** Вид экрана под ролью: стейт карты и имя роли. */
type Variant = { readonly stateName: string | undefined; readonly state: AppMapPageState | undefined; readonly role: string };

const roleOf = (p: ProfileSummary): string => p.role ?? p.id;

/** Стейт-роль экрана (старый вид, без id) для роли профиля. */
function roleState(node: AppMapNode, role: string): AppMapPageState | undefined {
  return node.states?.find((st) => st.id === undefined && (st.role ?? st.inject?.role ?? st.name) === role);
}

/** Под кем открывать экран: состояние — под своей ролью, экран — под каждой ролью приложения. */
function variantsOf(node: AppMapNode, appOrigin: string, profiles: readonly ProfileSummary[]): Variant[] {
  const own = stateNodeInfo(node);
  if (own !== null) {
    return [{ stateName: own.role, state: node.states?.[0], role: '' }];
  }
  const roles = [...new Set(profiles.filter((p) => p.origins.some((o) => o.origin === appOrigin)).map(roleOf))];
  return roles.length === 0
    ? [{ stateName: undefined, state: undefined, role: '' }]
    : roles.map((role) => ({ stateName: role, state: roleState(node, role), role }));
}

function originOf(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.origin : null;
  } catch {
    return null;
  }
}

function targetOf(node: AppMapNode, doc: AppMapDocument, base: string, app: string, v: Variant, gateway: GatewayContext): CheckTarget {
  const url = gatewayUrl(urlWithState(base, v.state, v.role), node, doc, { ...gateway, stateName: v.stateName, globalRole: v.role });
  const profile = parseGatewayHost(new URL(url).host)?.profile ?? ANON_PROFILE;
  const state = stateNodeInfo(node);
  const viewport = resolveNodeViewport({ nodeViewport: node.viewport, override: undefined, layout: doc.layout, measuredHeight: undefined });
  return {
    key: `${node.id}#${profile}`,
    nodeId: node.id,
    screenId: state?.screenId ?? node.id,
    title: node.title,
    path: node.pathPattern,
    app,
    profile,
    url,
    width: Math.round(viewport.width),
    height: Math.round(viewport.height),
    steps: [...(state?.steps ?? [])],
    ...(state === null ? {} : { stateKind: state.kind }),
    source: node.source?.file ?? null,
    placeholderId: screenPattern(node).includes('[') && sampledPath(doc, node, gateway.samples.get(profile)) === null,
  };
}

/**
 * Экраны для проверки, без повторов.
 *
 * @param doc - карта с узлами-состояниями
 * @param gateway - порт, профили и параметры маршрутов
 */
export function checkTargets(doc: AppMapDocument, gateway: GatewayContext): CheckTarget[] {
  const out = new Map<string, CheckTarget>();
  for (const node of doc.nodes) {
    const base = node.kind === 'service' ? null : baseUrlOf(node, doc.baseUrl);
    const app = base === null ? null : originOf(base);
    if (base === null || app === null) {
      continue;
    }
    for (const v of variantsOf(node, app, gateway.profiles)) {
      const t = targetOf(node, doc, base, app, v, gateway);
      out.set(t.key, out.get(t.key) ?? t);
    }
  }
  return [...out.values()];
}
