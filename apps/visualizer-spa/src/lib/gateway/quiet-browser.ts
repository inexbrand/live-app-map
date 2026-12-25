/**
 * Служебный браузер без фоновых расширений. В Helium встроен uBlock Origin: через
 * несколько секунд после запуска он перезагружает открытые вкладки, а до готовности
 * держит их переходы и дальше режет часть запросов приложения. Проверка и снимки
 * должны видеть приложение как есть. Меняется только запущенный нами процесс:
 * браузер пользователя и его настройки не трогаются.
 */
import type { Browser } from '@playwright/test';

/** Тип цели CDP у фоновой страницы расширения. */
const EXTENSION_PAGE = 'background_page';

/**
 * Закрывает фоновые страницы расширений — уже открытые и те, что появятся с новыми контекстами.
 *
 * @param browser - запущенный нами браузер
 * @returns тот же браузер
 */
export async function withoutExtensions(browser: Browser): Promise<Browser> {
  const cdp = await browser.newBrowserCDPSession();
  const close = async (targetId: string): Promise<void> => {
    // Страница могла закрыться сама вместе с контекстом
    await cdp.send('Target.closeTarget', { targetId }).catch(() => undefined);
  };
  const onTarget = ({ targetInfo }: { readonly targetInfo: { readonly type: string; readonly targetId: string } }): void => {
    if (targetInfo.type === EXTENSION_PAGE) {
      void close(targetInfo.targetId);
    }
  };
  cdp.on('Target.targetCreated', onTarget);
  // Тип цели бывает известен не сразу
  cdp.on('Target.targetInfoChanged', onTarget);
  await cdp.send('Target.setDiscoverTargets', { discover: true });
  const { targetInfos } = await cdp.send('Target.getTargets');
  await Promise.all(targetInfos.filter((t) => t.type === EXTENSION_PAGE).map((t) => close(t.targetId)));
  return browser;
}
