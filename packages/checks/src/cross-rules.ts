/**
 * Правила по всему отчёту: то, чего не видно на одном экране. Считаются при
 * чтении — перепроверка части экранов не оставляет в отчёте устаревших выводов.
 */
import { finding } from './rules';
import type { CheckFinding, ScreenResult } from './schema';

/** Со скольких разных экранов одинаковое содержимое — уже не совпадение. */
export const SAME_SCREEN_MIN = 3;

const isBroken = (s: ScreenResult): boolean => s.findings.some((f) => f.rule === 'page-failed' || f.rule === 'app-crashed');

/** Открывшиеся экраны одного приложения и роли с одинаковым текстом. */
function sameContentGroups(screens: readonly ScreenResult[]): ScreenResult[][] {
  const groups = new Map<string, ScreenResult[]>();
  for (const s of screens) {
    if (s.fingerprint === '' || isBroken(s)) {
      continue;
    }
    const key = `${s.target.app}|${s.target.profile}|${s.fingerprint}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return [...groups.values()];
}

const distinctScreens = (group: readonly ScreenResult[]): number => new Set(group.map((s) => s.target.screenId)).size;

/** Находка для каждого экрана группы: приложение не пускает дальше одного и того же экрана. */
function sameScreenFinding(group: readonly ScreenResult[], count: number): CheckFinding {
  const [first] = group;
  return finding(
    'same-screen',
    `Одно и то же содержимое у ${count} экранов под ролью «${first?.target.profile ?? ''}»`,
    [`На экране: «${first?.excerpt ?? ''}»`, 'Похоже, приложение не пускает дальше: не пройдена регистрация, нет согласия, нет данных или прав.'],
    `${first?.target.app ?? ''} ${first?.target.profile ?? ''} ${first?.excerpt ?? ''}`,
  );
}

const appRole = (s: ScreenResult): string => `${s.target.app}|${s.target.profile}`;

/**
 * Экран группы, на который приложение само перевело остальные: его адрес — их конечный адрес.
 * Роль нигде больше не бывает (слетел вход, не пройдена регистрация) — это не перенаправление, а тупик.
 */
function redirectTarget(group: readonly ScreenResult[], screens: readonly ScreenResult[]): ScreenResult | null {
  const [first] = group;
  const home = group.find((s) => s.target.url === s.finalUrl && s.target.steps.length === 0);
  if (first === undefined || home === undefined) {
    return null;
  }
  const keys = new Set(group.map((s) => s.target.key));
  const goesElsewhere = screens.some((s) => appRole(s) === appRole(first) && !keys.has(s.target.key) && !isBroken(s));
  return goesElsewhere ? home : null;
}

/** Экраны, до которых роль не добралась: чужое содержимое или отказ в доступе. */
function blockedKeys(screens: readonly ScreenResult[], repeated: ReadonlySet<string>): ReadonlySet<string> {
  return new Set(screens.filter((s) => repeated.has(s.target.key) || isBroken(s) || s.findings.some((f) => f.rule === 'not-authorized')).map((s) => s.target.key));
}

/** Узлы, которые хотя бы под одной ролью открылись как надо. */
function openedNodes(screens: readonly ScreenResult[], blocked: ReadonlySet<string>): ReadonlySet<string> {
  return new Set(screens.filter((s) => !blocked.has(s.target.key)).map((s) => s.target.nodeId));
}

/** Состояния, которые выглядят как их экран: подмена данных или шаги не сработали. */
function unappliedStates(group: readonly ScreenResult[]): ScreenResult[] {
  const bases = new Set(group.filter((s) => s.target.nodeId === s.target.screenId).map((s) => s.target.screenId));
  return group.filter((s) => s.target.nodeId !== s.target.screenId && bases.has(s.target.screenId));
}

/**
 * Находки каждого экрана вместе с межэкранными.
 *
 * @param screens - экраны отчёта
 * @returns ключ экрана → находки
 */
export function allFindings(screens: readonly ScreenResult[]): ReadonlyMap<string, readonly CheckFinding[]> {
  const out = new Map<string, readonly CheckFinding[]>(screens.map((s) => [s.target.key, s.findings]));
  const add = (s: ScreenResult, f: CheckFinding): void => {
    out.set(s.target.key, [f, ...(out.get(s.target.key) ?? [])]);
  };
  const groups = sameContentGroups(screens);
  const repeated = groups.filter((g) => distinctScreens(g) >= SAME_SCREEN_MIN);
  const blocked = blockedKeys(screens, new Set(repeated.flat().map((s) => s.target.key)));
  const opened = openedNodes(screens, blocked);
  // Под другой ролью экран открывается — этой роли он просто не положен
  const closedForRole = (s: ScreenResult): boolean => blocked.has(s.target.key) && !isBroken(s) && opened.has(s.target.nodeId);
  for (const group of repeated) {
    const home = redirectTarget(group, screens);
    const moved = home === null ? [] : group.filter((s) => s !== home && s.finalUrl === home.target.url);
    moved.filter((s) => !closedForRole(s)).forEach((s) => add(s, finding('redirected', `Роль «${s.target.profile}» попадает на ${home?.target.path ?? ''}`)));
    const stuck = group.filter((s) => !closedForRole(s) && !moved.includes(s));
    const count = distinctScreens(stuck);
    if (count >= SAME_SCREEN_MIN) {
      const f = sameScreenFinding(stuck, count);
      stuck.forEach((s) => add(s, f));
    }
  }
  for (const group of groups.filter((g) => !repeated.includes(g))) {
    unappliedStates(group).forEach((s) => add(s, finding('state-not-applied', `${s.target.title}: тот же текст, что у экрана без состояния`, [], s.target.nodeId)));
  }
  for (const s of screens.filter(closedForRole)) {
    const kept = (out.get(s.target.key) ?? []).filter((f) => f.rule !== 'not-authorized');
    out.set(s.target.key, [finding('role-no-access', `Роль «${s.target.profile}» не видит экраны, которые открыты другим ролям`), ...kept]);
  }
  return out;
}
