/** Хранение отчётов на диске. */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { report, screen } from './fixtures.test-helpers';
import { CheckStore, KEEP_REPORTS, reportId, resolveChecksDir } from './store';

let root = '';
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'lam-checks-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const idAt = (n: number): string => reportId(new Date(Date.UTC(2026, 0, 1, 0, 0, n)));

describe('CheckStore', () => {
  test('сохранённый отчёт читается; свежий первым; повреждённый пропускается', () => {
    const store = new CheckStore(root, 'Мой магазин');
    store.save(report([screen('a')], { id: idAt(1) }));
    store.save(report([], { id: idAt(2) }));
    writeFileSync(path.join(root, 'Мой-магазин', `${idAt(3)}.json`), '{');
    expect(store.latest(5).map((r) => r.id)).toEqual([idAt(2), idAt(1)]);
    expect(new CheckStore(root, 'другая').latest(1)).toEqual([]);
  });

  test('хранит последние отчёты; снимки без ссылок удаляются', () => {
    const store = new CheckStore(root, 'shop');
    for (let i = 0; i < KEEP_REPORTS + 1; i++) {
      const shot = store.writeShot(`s-${i}`, new Uint8Array([i]));
      store.save(report([screen('a', { shot })], { id: idAt(i) }));
    }
    expect(store.latest(99)).toHaveLength(KEEP_REPORTS);
    expect(readdirSync(path.join(root, 'shop', 'shots'))).not.toContain('s-0.jpg');
    expect(store.readShot('shots/s-1.jpg')).toEqual(Buffer.from([1]));
  });

  test('снимок вне папки не отдаётся; имя карты не выходит из папки', () => {
    const store = new CheckStore(root, 'shop');
    store.save(report([], { id: idAt(1) }));
    expect(store.readShot(`${idAt(1)}.json`)).toBeNull();
    expect(store.readShot('shots/../../x.jpg')).toBeNull();
    expect(() => new CheckStore(root, '..')).toThrow('имя карты обязательно');
  });

  test('скрытие проблемы переживает перечитывание и снимается', () => {
    new CheckStore(root, 'shop').setIgnored('a|b', true);
    expect([...new CheckStore(root, 'shop').ignored()]).toEqual(['a|b']);
    new CheckStore(root, 'shop').setIgnored('a|b', false);
    expect(new CheckStore(root, 'shop').ignored().size).toBe(0);
  });

  test('папка отчётов — рядом с папкой обмена', () => {
    expect(resolveChecksDir(path.join(root, '.lam-feedback'))).toBe(path.join(root, '.lam-checks'));
  });
});
