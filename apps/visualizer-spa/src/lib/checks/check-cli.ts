#!/usr/bin/env bun
/**
 * Проверка всех экранов проекта из терминала и CI:
 * `bun run check -- --project <каталог> [--widths 390,768] [--fail-on error|warning|none] [--json <файл>]`.
 * Визуализатор не нужен: команда сама поднимает шлюз входа и headless-браузер.
 * Приложения проекта должны быть запущены. Код выхода 1 — нашлись проблемы
 * важности --fail-on и выше, 2 — проверка не состоялась.
 */
import { countProblems, problemsOf, reportText, type CheckReport, type ProblemCounts } from '@live-app-map/checks';
import { resolveChecksDir } from '@live-app-map/checks/store';
import { resolveLamDir } from '@live-app-map/mcp-server';
import { CheckService } from './check-service';
import { projectSource } from './checks-middleware';
import { prepareChecks } from './prepare-checks';
import { startGateway } from '../gateway/gateway-server';
import { createBearerCache } from '../gateway/korbor-dogfood';
import { resolveSessionsDir, SessionStore } from '../gateway/session-store';
import { launchSnapshotBrowser } from '../gateway/snapshot-browser';
import { openProject } from '../project/project-server';

/** С какой важности проблемы роняют команду. */
export type FailOn = 'error' | 'warning' | 'none';

/** Аргументы команды. */
export type CheckArgs = { readonly project: string; readonly widths: readonly number[]; readonly failOn: FailOn; readonly json: string | null };

function valueOf(argv: readonly string[], flag: string): string | null {
  const i = argv.indexOf(flag);
  if (i === -1) {
    return null;
  }
  const v = argv[i + 1];
  if (v === undefined || v.startsWith('--')) {
    throw new Error(`${flag}: укажите значение`);
  }
  return v;
}

function widthsOf(raw: string | null): number[] {
  const widths = (raw ?? '390').split(',').map(Number);
  if (!widths.every((w) => Number.isInteger(w) && w >= 200 && w <= 2560)) {
    throw new Error('--widths: целые от 200 до 2560 через запятую, например 390,768');
  }
  return widths;
}

function failOnOf(raw: string | null): FailOn {
  if (raw === null || raw === 'error' || raw === 'warning' || raw === 'none') {
    return raw ?? 'error';
  }
  throw new Error('--fail-on: error, warning или none');
}

/**
 * Разбор аргументов.
 *
 * @param argv - аргументы после имени скрипта
 * @param env - окружение (LAM_PROJECT, если --project не задан)
 * @throws Error — нет проекта или неверное значение
 */
export function parseCheckArgs(argv: readonly string[], env: Readonly<Record<string, string | undefined>>): CheckArgs {
  const project = valueOf(argv, '--project') ?? env['LAM_PROJECT'] ?? '';
  if (project.trim() === '') {
    throw new Error('--project обязателен: каталог проекта с папкой .live-app-map, например ../korbor');
  }
  return { project, widths: widthsOf(valueOf(argv, '--widths')), failOn: failOnOf(valueOf(argv, '--fail-on')), json: valueOf(argv, '--json') };
}

/** Нашлись ли проблемы, из-за которых команда падает. */
export function isFailed(counts: ProblemCounts, failOn: FailOn): boolean {
  return failOn !== 'none' && (counts.error > 0 || (failOn === 'warning' && counts.warning > 0));
}

/** Прогон: свой шлюз на свободном порту, отчёт — в общую папку визуализатора. */
async function check(args: CheckArgs): Promise<{ readonly report: CheckReport; readonly service: CheckService }> {
  const project = await openProject({ LAM_PROJECT: args.project }, process.cwd());
  if (project === null) {
    throw new Error('проект не открыт');
  }
  const lamDir = resolveLamDir(import.meta.dir);
  const store = new SessionStore(resolveSessionsDir(lamDir));
  const gateway = startGateway({ port: 0, store });
  const service = new CheckService(resolveChecksDir(lamDir), launchSnapshotBrowser);
  const timer = setInterval(() => {
    const p = service.progress();
    if (p !== null && p.total > 0) {
      console.error(`  ${p.done} из ${p.total}`);
    }
  }, 5000);
  try {
    const port = gateway.port;
    if (port === undefined) {
      throw new Error('шлюз не получил порт');
    }
    const prepare = async (): ReturnType<typeof prepareChecks> => prepareChecks({ port, store, bearer: createBearerCache() }, await projectSource(project));
    return { report: await service.run({ mapName: project.name, widths: args.widths, keys: null, prepare }), service };
  } finally {
    clearInterval(timer);
    void gateway.stop(true);
  }
}

async function main(): Promise<number> {
  const args = parseCheckArgs(process.argv.slice(2), process.env);
  const { report, service } = await check(args);
  const store = service.store(report.mapName);
  const problems = problemsOf(report, { previous: store.latest(2)[1] ?? null, ignored: store.ignored() });
  console.log(reportText(report, problems));
  if (args.json !== null) {
    await Bun.write(args.json, JSON.stringify({ report, problems }, null, 2));
  }
  return isFailed(countProblems(problems), args.failOn) ? 1 : 0;
}

if (import.meta.main) {
  process.exit(
    await main().catch((err: unknown) => {
      console.error(`check: ${err instanceof Error ? err.message : String(err)}`);
      return 2;
    }),
  );
}
