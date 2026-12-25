/**
 * Отчёты проверок на диске: `<папка>/<карта>/<id>.json`, снимки — `shots/`,
 * скрытые проблемы — `ignored.json`. Пишет один процесс (dev-сервер или команда check).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { checkReportSchema, type CheckReport } from './schema';

/** Сколько последних отчётов хранить. */
export const KEEP_REPORTS = 10;
const SHOTS = 'shots';
const IGNORED = 'ignored.json';
const REPORT_FILE = /^\d{8}-\d{6}-\d{3}\.json$/;
const SHOT_FILE = /^shots\/[a-z0-9-]+\.jpg$/;

/**
 * Папка отчётов: рядом с папкой обмена, вне git.
 *
 * @param lamDir - .lam-feedback в корне Live App Map
 */
export function resolveChecksDir(lamDir: string): string {
  return path.join(path.dirname(lamDir), '.lam-checks');
}

/** Имя папки карты: буквы, цифры, дефис; точки и разделители пути невозможны. */
function mapSlug(mapName: string): string {
  const slug = mapName.replace(/[^\p{L}\p{N}_-]+/gu, '-');
  if (slug.replace(/-/g, '') === '') {
    throw new Error('имя карты обязательно: например korbor');
  }
  return slug;
}

/** id отчёта по времени: сортируется как строка. */
export function reportId(at: Date): string {
  const iso = at.toISOString();
  return `${iso.slice(0, 10).replace(/-/g, '')}-${iso.slice(11, 19).replace(/:/g, '')}-${iso.slice(20, 23)}`;
}

/** Хранилище отчётов одной карты. */
export class CheckStore {
  private readonly dir: string;

  /**
   * @param root - папка всех отчётов
   * @param mapName - имя карты
   */
  constructor(root: string, mapName: string) {
    this.dir = path.join(root, mapSlug(mapName));
  }

  /** Имена файлов отчётов, свежие первыми. */
  private files(): string[] {
    return existsSync(this.dir) ? readdirSync(this.dir).filter((f) => REPORT_FILE.test(f)).sort().reverse() : [];
  }

  private read(file: string): CheckReport | null {
    try {
      const parsed = checkReportSchema.safeParse(JSON.parse(readFileSync(path.join(this.dir, file), 'utf8')));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  /**
   * Последние отчёты, свежий первым; повреждённые пропускаются.
   *
   * @param count - сколько
   */
  latest(count: number): CheckReport[] {
    const out: CheckReport[] = [];
    for (const f of this.files()) {
      const r = out.length < count ? this.read(f) : null;
      if (r !== null) {
        out.push(r);
      }
    }
    return out;
  }

  /**
   * Сохранить отчёт (через временный файл) и убрать старые отчёты со снимками.
   *
   * @param report - отчёт
   */
  save(report: CheckReport): void {
    mkdirSync(this.dir, { recursive: true });
    this.writeJson(`${report.id}.json`, report);
    this.files().slice(KEEP_REPORTS).forEach((f) => rmSync(path.join(this.dir, f), { force: true }));
    this.pruneShots();
  }

  private writeJson(name: string, value: unknown): void {
    const file = path.join(this.dir, name);
    writeFileSync(`${file}.tmp`, JSON.stringify(value));
    renameSync(`${file}.tmp`, file);
  }

  /** Снимки, на которые не ссылается ни один отчёт, — удалить. */
  private pruneShots(): void {
    const used = new Set(this.latest(KEEP_REPORTS).flatMap((r) => r.screens.flatMap((s) => [s.shot, s.previousShot])));
    const dir = path.join(this.dir, SHOTS);
    if (!existsSync(dir)) {
      return;
    }
    readdirSync(dir).filter((f) => !used.has(`${SHOTS}/${f}`)).forEach((f) => rmSync(path.join(dir, f), { force: true }));
  }

  /**
   * Записать снимок экрана.
   *
   * @param name - имя без расширения: строчные латинские буквы, цифры, дефис
   * @param jpeg - картинка
   * @returns путь для отчёта
   */
  writeShot(name: string, jpeg: Uint8Array): string {
    const rel = `${SHOTS}/${name}.jpg`;
    mkdirSync(path.join(this.dir, SHOTS), { recursive: true });
    writeFileSync(path.join(this.dir, rel), jpeg);
    return rel;
  }

  /**
   * Прочитать снимок; чужой путь или нет файла — null.
   *
   * @param rel - путь из отчёта
   */
  readShot(rel: string): Uint8Array | null {
    const file = path.join(this.dir, rel);
    return SHOT_FILE.test(rel) && existsSync(file) ? readFileSync(file) : null;
  }

  /** Подписи скрытых проблем. */
  ignored(): Set<string> {
    try {
      const v: unknown = JSON.parse(readFileSync(path.join(this.dir, IGNORED), 'utf8'));
      return new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
    } catch {
      return new Set();
    }
  }

  /**
   * Скрыть проблему или вернуть её.
   *
   * @param signature - подпись
   * @param ignored - скрыть
   */
  setIgnored(signature: string, ignored: boolean): void {
    const set = this.ignored();
    if (ignored) {
      set.add(signature);
    } else {
      set.delete(signature);
    }
    mkdirSync(this.dir, { recursive: true });
    this.writeJson(IGNORED, [...set]);
  }
}
