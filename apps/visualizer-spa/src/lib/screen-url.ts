/**
 * Адрес экрана: base, стейт, роль, профиль шлюза и реальные параметры маршрута.
 * Чистая логика — одна для карты в браузере и для проверки экранов на сервере.
 */
import { applyStateToUrl, resolveNodeUrl } from '@live-app-map/graph';
import type { AppMapDocument, AppMapNode, AppMapPageState } from '@live-app-map/schema';
import { ensureMiniappHashRoute } from './dogfood-url';
import { toGatewayUrl } from './gateway/gateway-host';
import { pickNodeProfile } from './gateway/profile-pick';
import type { ProfileSummary } from './gateway/session-store';
import { sampledPath, withPathname } from './route-samples';

/** Что шлюз знает о входе и параметрах. */
export type GatewayContext = {
  readonly port: number;
  readonly profiles: readonly ProfileSummary[];
  /** Профиль → список API → первый id. */
  readonly samples: ReadonlyMap<string, ReadonlyMap<string, string | null>>;
};

/** Роль для URL: роль стейта, иначе общая; пусто — без роли. */
function stateRole(pageState: AppMapPageState | undefined, globalRole: string): string | undefined {
  const own = pageState?.role ?? pageState?.inject?.role;
  if (own !== undefined && own !== '') {
    return own;
  }
  return globalRole !== '' ? globalRole : undefined;
}

/** URL с выбранным стейтом: его адрес (или base), роль, query и hash стейта. */
export function urlWithState(base: string, pageState: AppMapPageState | undefined, globalRole: string): string {
  const roleQuery: Record<string, string> = globalRole !== '' ? { lam_role: globalRole } : {};
  return applyStateToUrl(pageState?.url || base, {
    role: stateRole(pageState, globalRole),
    query: { ...roleQuery, ...pageState?.inject?.query },
    hash: pageState?.inject?.hash,
  });
}

/**
 * Шлюз: сессия профиля вместо query-токенов и TLS-прокси. Origin — общий у всех
 * экранов одного профиля и приложения (без ячейки ноды): у каждого экрана своя
 * вкладка браузера трансляции, общий sessionStorage iframe больше не мешает,
 * а общий origin даёт общий HTTP-кэш и кэш кода (8 страниц админки: 28–34 МБ
 * против 270–419 МБ с ячейками).
 */
export function gatewayUrl(withState: string, node: AppMapNode, doc: AppMapDocument, ctx: GatewayContext & { readonly stateName: string | undefined; readonly globalRole: string }): string {
  const hashed = ensureMiniappHashRoute(withState);
  let appOrigin = '';
  try {
    appOrigin = new URL(hashed).origin;
  } catch {
    return hashed;
  }
  const profile = pickNodeProfile(node, { profiles: ctx.profiles, appOrigin, stateName: ctx.stateName, globalRole: ctx.globalRole });
  // Параметры маршрута — реальные id из API под этим профилем, если уже прочитаны.
  const real = sampledPath(doc, node, ctx.samples.get(profile));
  const target = real === null ? hashed : ensureMiniappHashRoute(withPathname(withState, real));
  return toGatewayUrl(target, profile, ctx.port) ?? target;
}

/** Адрес экрана без стейта: по шаблону и base, иначе свой url ноды; пусто — нет. */
export function baseUrlOf(node: AppMapNode, baseUrl: string | null | undefined): string | null {
  return resolveNodeUrl(node, baseUrl ?? null) || node.url || null;
}
