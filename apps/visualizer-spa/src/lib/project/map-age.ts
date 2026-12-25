/**
 * Карта проекта старше его кода: новых экранов на ней нет, и проверка их не откроет.
 */
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';

/** Исходники, из которых сканер берёт экраны. */
const SOURCE = /\.(tsx?|jsx?|mjs|vue|svelte)$/;
/** Тесты не меняют карту. */
const TEST = /\.(test|spec)\.|\.d\.ts$/;
const SKIP: ReadonlySet<string> = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', '__tests__']);

/** Есть ли под папкой исходник новее момента. */
function hasNewer(dir: string, than: number): boolean {
  return readdirSync(dir, { withFileTypes: true }).some((e) => {
    if (e.isDirectory()) {
      return !SKIP.has(e.name) && !e.name.startsWith('.') && hasNewer(path.join(dir, e.name), than);
    }
    return SOURCE.test(e.name) && !TEST.test(e.name) && statSync(path.join(dir, e.name)).mtimeMs > than;
  });
}

/**
 * Предупреждение об устаревшей карте.
 *
 * @param root - корень проекта
 * @param mapFile - карта проекта
 * @param dirs - папки приложений из config.ts
 * @returns текст с командой скана или null — карта свежая
 */
export function staleMapNote(root: string, mapFile: string, dirs: readonly string[]): string | null {
  const taken = statSync(mapFile).mtime;
  const changed = dirs.filter((d) => hasNewer(path.join(root, d), taken.getTime()));
  if (changed.length === 0) {
    return null;
  }
  return `Карта снята ${taken.toLocaleDateString('ru-RU')}, а код новее (${changed.join(', ')}): новые экраны не проверены. Обновите карту: bun run scan -- --project ${root}`;
}
