/**
 * Осмотр страницы изнутри. Функции уходят в браузер текстом (page.evaluate):
 * без импортов и замыканий, всё нужное — внутри.
 */
import type { SeenOverflow, SeenPage } from '@live-app-map/checks';

/** Скрипт до загрузки страницы: запоминает, когда появилось главное содержимое. */
export const LCP_SCRIPT = `(function(){try{new PerformanceObserver(function(l){var e=l.getEntries();window.__lamLcp=e[e.length-1].startTime;}).observe({type:'largest-contentful-paint',buffered:true});}catch(e){}})();`;

/** Осмотр страницы: текст, экран ошибки, картинки, подписи, контраст, id. */
export function probePage(): SeenPage {
  const MAX_ELEMENTS = 5000;
  const MAX_ITEMS = 10;
  const name = (el: Element): string => {
    const testId = el.getAttribute('data-testid');
    const tag = el.tagName.toLowerCase();
    if (el.id !== '') {
      return `${tag}#${el.id}`;
    }
    if (testId !== null) {
      return `${tag}[data-testid=${testId}]`;
    }
    return [tag, ...[...el.classList].slice(0, 2)].join('.');
  };
  const visible = (el: Element): boolean => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const all = [...document.body.querySelectorAll('*')].slice(0, MAX_ELEMENTS).filter((el) => !el.closest('svg') || el.tagName.toLowerCase() === 'svg');
  const shown = all.filter(visible);

  const crashText = (): string | null => {
    const overlay = document.querySelector('vite-error-overlay')?.shadowRoot?.querySelector('.message')?.textContent;
    const next = document.querySelector('nextjs-portal')?.shadowRoot?.querySelector('[data-nextjs-dialog]')?.textContent;
    const body = document.body.innerText;
    const known = ['Unexpected Application Error!', 'Application error: a client-side exception has occurred'].find((t) => body.includes(t));
    const text = overlay ?? next ?? (known === undefined ? null : body.slice(body.indexOf(known)));
    return text === null ? null : text.trim().replace(/\s+/g, ' ').slice(0, 300);
  };

  const labelled = (el: Element): boolean => {
    const attr = (k: string): boolean => (el.getAttribute(k) ?? '').trim() !== '';
    if (attr('aria-label') || attr('aria-labelledby') || attr('title') || attr('placeholder')) {
      return true;
    }
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
      return (el.labels?.length ?? 0) > 0 || (el instanceof HTMLInputElement && ['submit', 'button', 'reset', 'hidden'].includes(el.type));
    }
    return (el.textContent ?? '').trim() !== '' || el.querySelector('img[alt]:not([alt=""]), svg title, [aria-label]') !== null;
  };
  const controls = shown.filter((el) => el.matches('button, a[href], input:not([type=hidden]), textarea, select, [role=button]') && el.closest('[aria-hidden=true]') === null);

  // Цвет любого формата (oklch, color()) — в rgb через холст
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const cache = new Map<string, readonly number[]>();
  const rgba = (color: string): readonly number[] => {
    const hit = cache.get(color);
    if (hit !== undefined || ctx === null) {
      return hit ?? [0, 0, 0, 0];
    }
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const v = [...ctx.getImageData(0, 0, 1, 1).data];
    cache.set(color, v);
    return v;
  };
  const luminance = (c: readonly number[]): number => {
    const [r = 0, g = 0, b = 0] = c.slice(0, 3).map((x) => (x / 255 <= 0.03928 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  /** Сплошной фон под элементом; картинка, градиент или полупрозрачность — неизвестно (null). */
  const backdrop = (el: Element): readonly number[] | null => {
    for (let e: Element | null = el; e !== null; e = e.parentElement) {
      const st = getComputedStyle(e);
      if (st.backgroundImage !== 'none' || Number(st.opacity) < 1 || st.position === 'absolute' || st.position === 'fixed') {
        return null;
      }
      const c = rgba(st.backgroundColor);
      if ((c[3] ?? 0) === 255) {
        return c;
      }
      if ((c[3] ?? 0) > 0) {
        return null;
      }
    }
    return [255, 255, 255, 255];
  };
  const faint = (el: Element): string | null => {
    const own = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => (n.textContent ?? '').trim()).join(' ').trim();
    if (own === '' || el.closest('[disabled], [aria-disabled=true], [aria-hidden=true]') !== null) {
      return null;
    }
    const fg = rgba(getComputedStyle(el).color);
    const bg = backdrop(el);
    if (bg === null || (fg[3] ?? 0) < 255) {
      return null;
    }
    const [hi = 0, lo = 0] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
    const ratio = (hi + 0.05) / (lo + 0.05);
    return ratio < 2.5 ? `«${own.slice(0, 60)}» — контраст ${ratio.toFixed(1)} : 1 (${name(el)})` : null;
  };

  const images = [...document.images];
  const ids = [...document.querySelectorAll('[id]')].map((el) => el.id).filter((id) => id !== '');
  const src = (img: HTMLImageElement): string => (img.currentSrc || img.src).replace(location.origin, '').split('?')[0]?.slice(0, 160) ?? '';
  return {
    text: document.body.innerText,
    media: shown.filter((el) => el.matches('img, canvas, video, svg') && el.getBoundingClientRect().width > 48).length,
    crash: crashText(),
    brokenImages: images.filter((i) => i.complete && i.naturalWidth === 0 && (i.currentSrc || i.src) !== '' && visible(i)).map(src).slice(0, MAX_ITEMS),
    unlabeled: controls.filter((el) => !labelled(el)).map(name).slice(0, MAX_ITEMS),
    lowContrast: shown.map(faint).filter((x) => x !== null).slice(0, MAX_ITEMS),
    noAlt: images.filter((i) => !i.hasAttribute('alt') && visible(i)).map(src).slice(0, MAX_ITEMS),
    duplicateIds: [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))].slice(0, MAX_ITEMS),
  };
}

/** Выход содержимого за правый край окна и что именно вылезло. */
export function probeOverflow(): SeenOverflow {
  const width = window.innerWidth;
  const extra = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - width;
  if (extra <= 1) {
    return { width, extra: 0, culprits: [] };
  }
  /** Вылезшее внутри прокручиваемой или обрезающей коробки окно не расширяет. */
  const contained = (el: Element): boolean => {
    for (let p = el.parentElement; p !== null && p !== document.body; p = p.parentElement) {
      if (getComputedStyle(p).overflowX !== 'visible') {
        return true;
      }
    }
    return false;
  };
  const wide = [...document.body.querySelectorAll('*')].slice(0, 5000).filter((el) => el.getBoundingClientRect().right > width + 1 && !contained(el));
  // Внешний элемент — что вылезло из вёрстки, самый глубокий — что его растянуло
  const outer = wide.filter((el) => !wide.some((o) => o !== el && o.contains(el)));
  const deepest = wide.filter((el) => !wide.some((o) => o !== el && el.contains(o)));
  const describe = (el: Element): string => {
    const id = el.id === '' ? [...el.classList].slice(0, 2).map((c) => `.${c}`).join('') : `#${el.id}`;
    return `${el.tagName.toLowerCase()}${id}`;
  };
  return { width, extra: Math.round(extra), culprits: [...new Set([...outer, ...deepest].map(describe))].slice(0, 5) };
}

/** Момент главного содержимого, мс; браузер не сообщил — null. */
export function readLcp(): number | null {
  const v: unknown = Reflect.get(window, '__lamLcp');
  return typeof v === 'number' ? Math.round(v) : null;
}

/**
 * Доля площади, которая отличается у двух снимков (JPEG base64); размеры разные — 1.
 *
 * @param shots - прошлый и новый снимок
 */
export async function compareShots(shots: { readonly before: string; readonly after: string }): Promise<number> {
  const W = 480;
  /** Разница канала, которую ещё даёт сжатие JPEG и сглаживание. */
  const NOISE = 40;
  const load = async (b64: string): Promise<ImageBitmap> => createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b64}`)).blob());
  const [a, b] = await Promise.all([load(shots.before), load(shots.after)]);
  if (a.width !== b.width || a.height !== b.height) {
    return 1;
  }
  const h = Math.max(1, Math.round((a.height * W) / a.width));
  const pixels = (img: ImageBitmap): Uint8ClampedArray => {
    const ctx = new OffscreenCanvas(W, h).getContext('2d');
    if (ctx === null) {
      throw new Error('нет 2d-холста для сравнения снимков');
    }
    ctx.drawImage(img, 0, 0, W, h);
    return ctx.getImageData(0, 0, W, h).data;
  };
  const pa = pixels(a);
  const pb = pixels(b);
  let diff = 0;
  for (let i = 0; i < pa.length; i += 4) {
    if (Math.max(Math.abs((pa[i] ?? 0) - (pb[i] ?? 0)), Math.abs((pa[i + 1] ?? 0) - (pb[i + 1] ?? 0)), Math.abs((pa[i + 2] ?? 0) - (pb[i + 2] ?? 0))) > NOISE) {
      diff++;
    }
  }
  return diff / (W * h);
}
