#!/usr/bin/env bun
/**
 * Визуализатор для работы: `bun run start [-- --project <каталог>] [--port <порт>]`.
 * Открывает собранный интерфейс — он быстрее dev-сервера; сборка повторяется,
 * только если исходники новее неё. Править сам визуализатор — `bun run dev`.
 */
import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { parseDevArgs } from './dev';

/** Папки и файлы, из которых собирается интерфейс, от корня репозитория. */
const SOURCES: readonly string[] = ['apps/visualizer-spa/src', 'apps/visualizer-spa/public/fonts', 'apps/visualizer-spa/index.html', 'apps/visualizer-spa/vite.config.ts', 'apps/visualizer-spa/package.json', 'packages', 'bun.lock'];

/** Внутри пакетов — не исходники. */
const SKIP: ReadonlySet<string> = new Set(['node_modules', 'dist', '.metrics']);

/** Время самой новой правки под путём, мс; пути нет — 0. */
function newestMtime(target: string): number {
  if (!existsSync(target)) {
    return 0;
  }
  const st = statSync(target);
  if (!st.isDirectory()) {
    return st.mtimeMs;
  }
  const inside = readdirSync(target).filter((n) => !SKIP.has(n)).map((n) => newestMtime(path.join(target, n)));
  return inside.reduce((a, b) => Math.max(a, b), 0);
}

/**
 * Нужна ли сборка: её нет или исходники новее.
 *
 * @param root - корень репозитория
 */
export function isBuildStale(root: string): boolean {
  const built = path.join(root, 'apps/visualizer-spa/dist/index.html');
  if (!existsSync(built)) {
    return true;
  }
  const at = statSync(built).mtimeMs;
  return SOURCES.some((s) => newestMtime(path.join(root, s)) > at);
}

if (import.meta.main) {
  const args = parseDevArgs(process.argv.slice(2), process.env, process.cwd());
  const root = path.join(import.meta.dir, '..');
  const run = (vite: readonly string[]): Promise<number> =>
    Bun.spawn(['bun', '--bun', 'vite', ...vite], {
      cwd: path.join(root, 'apps/visualizer-spa'),
      env: { ...process.env, ...(args.project === null ? {} : { LAM_PROJECT: args.project }) },
      stdio: ['inherit', 'inherit', 'inherit'],
    }).exited;
  if (isBuildStale(root)) {
    console.log('Собираю интерфейс, около 10 с…');
    const code = await run(['build', '--logLevel', 'warn']);
    if (code !== 0) {
      process.exit(code);
    }
  }
  process.exit(await run(['preview', ...args.vite]));
}
