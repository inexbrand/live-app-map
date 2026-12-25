/**
 * MCP tools проверки экранов: агент видит найденные проблемы и берёт их в работу.
 * Отчёты пишут вид «Проверка» визуализатора и команда `bun run check`.
 */
import { countProblems, problemPrompt, problemsOf, type CheckProblem, type CheckReport } from '@live-app-map/checks';
import { CheckStore, resolveChecksDir } from '@live-app-map/checks/store';
import { fail, ok, requiredStr, str, stringProp, type Tool, type ToolArgs, type ToolContext, type ToolResult } from './tool-kit';

const mapProp = stringProp('имя карты (поле name в .live-app-map/config.ts), например korbor');

/** Последний отчёт карты и его проблемы; проверки ещё не было — null. */
function latest(args: ToolArgs, ctx: ToolContext): { readonly report: CheckReport; readonly problems: readonly CheckProblem[] } | null {
  const store = new CheckStore(resolveChecksDir(ctx.lamDir), requiredStr(args, 'mapName', 'например korbor'));
  const [report, previous = null] = store.latest(2);
  return report === undefined ? null : { report, problems: problemsOf(report, { previous, ignored: store.ignored() }) };
}

const NO_REPORT = 'проверки этой карты ещё не было: запустите bun run check -- --project <каталог> в Live App Map или кнопку «Проверить все экраны»';

function listProblems(args: ToolArgs, ctx: ToolContext): ToolResult {
  const found = latest(args, ctx);
  if (found === null) {
    return fail(NO_REPORT);
  }
  const severity = str(args, 'severity');
  const shown = found.problems.filter((p) => !p.ignored && (severity === '' || p.severity === severity));
  return ok({
    ok: true,
    checkedAt: found.report.finishedAt,
    screens: found.report.screens.length,
    counts: countProblems(found.problems),
    notes: found.report.notes,
    problems: shown.map((p) => ({ signature: p.signature, severity: p.severity, title: p.title, message: p.message, screens: p.screens.length, isNew: p.isNew })),
  });
}

function getProblem(args: ToolArgs, ctx: ToolContext): ToolResult {
  const found = latest(args, ctx);
  if (found === null) {
    return fail(NO_REPORT);
  }
  const signature = requiredStr(args, 'signature', 'подпись проблемы из list_check_problems');
  const problem = found.problems.find((p) => p.signature === signature);
  if (problem === undefined) {
    return fail(`проблемы «${signature}» нет в последнем отчёте: возможно, она уже исправлена`);
  }
  const keys = new Set(problem.screens);
  const screens = found.report.screens
    .filter((s) => keys.has(s.target.key))
    .map(({ target, finalUrl, excerpt }) => ({ nodeId: target.nodeId, title: target.title, path: target.path, role: target.profile, source: target.source, finalUrl, text: excerpt }));
  return ok({ ok: true, task: problemPrompt(problem, found.report), detail: problem.detail, screens });
}

/** Каталог tools проверки. */
export const CHECK_TOOLS: readonly Tool[] = [
  {
    name: 'list_check_problems',
    handler: listProblems,
    description:
      'Проблемы экранов из последней проверки карты: ошибки JS и запросов, пустые и одинаковые экраны, вёрстка, доступность, скорость. Запуск проверки — команда bun run check -- --project <каталог> в каталоге Live App Map.',
    inputSchema: {
      type: 'object',
      required: ['mapName'],
      properties: { mapName: mapProp, severity: { type: 'string', enum: ['error', 'warning', 'notice'], description: 'только этой важности' } },
    },
  },
  {
    name: 'get_check_problem',
    handler: getProblem,
    description: 'Проблема целиком: задача на исправление, подробности, все экраны с ролью, файлом и текстом страницы',
    inputSchema: { type: 'object', required: ['mapName', 'signature'], properties: { mapName: mapProp, signature: stringProp('подпись из list_check_problems') } },
  },
];
