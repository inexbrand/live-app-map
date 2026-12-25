/**
 * Какой браузер снимает экраны. Браузеры Playwright на машине не держим:
 * берём путь из LAM_BROWSER_PATH, иначе установленный Helium.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Browser } from '@playwright/test';
import { withoutExtensions } from './quiet-browser';

/**
 * Путь к исполняемому файлу браузера для снимков.
 *
 * @param env - переменные окружения
 * @param exists - проверка, что файл есть
 * @returns путь или undefined — тогда Playwright берёт свой Chromium
 */
export function resolveSnapshotBrowserPath(env: Readonly<Record<string, string | undefined>>, exists: (p: string) => boolean): string | undefined {
  const explicit = env['LAM_BROWSER_PATH'];
  if (explicit !== undefined && explicit !== '') {
    return explicit;
  }
  const localAppData = env['LOCALAPPDATA'];
  if (localAppData === undefined || localAppData === '') {
    return undefined;
  }
  const helium = path.join(localAppData, 'imput', 'Helium', 'Application', 'chrome.exe');
  return exists(helium) ? helium : undefined;
}

/** Запускает headless-браузер для снимков. */
export async function launchSnapshotBrowser(): Promise<Browser> {
  return withoutExtensions(await chromium.launch({ executablePath: resolveSnapshotBrowserPath(process.env, existsSync) }));
}
