import { POST } from './x-dom.ts';
import { resolveLocale, type Locale } from './i18n.ts';

const REQUEST = 'site-enhancer-read-views';
const RESPONSE = 'site-enhancer-views-data';
const STYLE_ID = 'site-enhancer-x-views-style';
const VIEWS_ATTR = 'data-site-enhancer-views';
const VIEWS_ID_ATTR = 'data-se-views-id';
const VIEWS_COUNT_ATTR = 'data-se-views-count';
const ANALYTICS_ICON = 'M8.75 21V3h2v18h-2zM18 21V8.5h2V21h-2zM4 21l.004-10h2L6 21H4zm9.248 0v-7h2v7h-2z';

const VIEWS_CSS = `
.se-x-views {
  display: flex;
  align-items: center;
  flex: 1 1 0%;
  min-width: 0;
  justify-content: flex-start;
}
.se-x-views-inner {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 20px;
  color: var(--se-x-muted, var(--se-x-views-color, rgb(83, 100, 113)));
  font-family: TwitterChirp, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 13px;
  line-height: 16px;
  white-space: nowrap;
  user-select: none;
}
.se-x-views-icon {
  width: 18.75px;
  height: 18.75px;
  fill: currentColor;
  flex-shrink: 0;
}
`;

export type TweetViews = {
  id: string;
  count: number;
};

type TweetViewsLike = {
  count?: unknown;
  state?: unknown;
};

type TweetFiberProps = {
  tweet?: {
    id_str?: unknown;
    rest_id?: unknown;
    views?: TweetViewsLike;
  };
};

type Fiber = {
  memoizedProps?: TweetFiberProps;
  return?: Fiber;
};

export function parseViewCount(views: unknown): number | undefined {
  if (!views || typeof views !== 'object') return;
  const raw = (views as TweetViewsLike).count;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return Math.floor(raw);
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    const parsed = Number(raw.trim());
    if (Number.isSafeInteger(parsed) && parsed >= 0) return parsed;
  }
}

/**
 * Install the MAIN-world React fiber reader for tweet view counts.
 * Runs synchronously on demand when the isolated content script dispatches REQUEST.
 */
export function installViewsResolver(doc: Document) {
  const view = doc.defaultView!;
  const resolve = (event: Event) => {
    const post = event.target;
    if (!(post instanceof view.Element) || !post.matches('article')) return;
    const key = Object.keys(post).find(name => name.startsWith('__reactFiber$'));
    if (!key) return;
    let fiber: Fiber | undefined = (post as unknown as Record<string, Fiber>)[key];
    for (let depth = 0; fiber && depth < 40; depth++, fiber = fiber.return) {
      const tweet = fiber.memoizedProps?.tweet;
      if (!tweet) continue;
      const count = parseViewCount(tweet.views);
      if (count !== undefined) {
        const id = typeof tweet.id_str === 'string'
          ? tweet.id_str
          : typeof tweet.rest_id === 'string' ? tweet.rest_id : '';
        post.dispatchEvent(new view.CustomEvent(RESPONSE, { detail: `${id}/${count}` }));
      }
      return;
    }
  };
  doc.addEventListener(REQUEST, resolve);
  return () => doc.removeEventListener(REQUEST, resolve);
}

/** Read a post's view count from X's React tree via the MAIN-world bridge. */
export function readTweetViews(post: Element): TweetViews | undefined {
  let result: TweetViews | undefined;
  const receive = (event: Event) => {
    const detail = (event as CustomEvent<unknown>).detail;
    if (typeof detail !== 'string') return;
    const sep = detail.lastIndexOf('/');
    if (sep < 0) return;
    const id = detail.slice(0, sep);
    const rawCount = detail.slice(sep + 1);
    if (!/^\d+$/.test(rawCount)) return;
    const count = Number(rawCount);
    if (Number.isSafeInteger(count) && count >= 0) result = { id, count };
  };
  post.addEventListener(RESPONSE, receive);
  try {
    post.dispatchEvent(new post.ownerDocument.defaultView!.Event(REQUEST, { bubbles: true }));
  } finally {
    post.removeEventListener(RESPONSE, receive);
  }
  return result;
}

function formatCompact(value: number, suffix: string): string {
  if (value >= 100) return `${Math.floor(value)}${suffix}`;
  const truncated = Math.floor(value * 10) / 10;
  return `${Number.isInteger(truncated) ? truncated.toFixed(0) : truncated.toFixed(1)}${suffix}`;
}

export function formatViewCount(count: number, locale: Locale): string {
  const safe = Math.max(0, Math.floor(count));
  if (locale === 'zh') {
    if (safe < 10_000) return safe.toLocaleString('en-US');
    if (safe < 100_000_000) return formatCompact(safe / 10_000, '万');
    return formatCompact(safe / 100_000_000, '亿');
  }
  if (safe < 1_000) return String(safe);
  if (safe < 1_000_000) return formatCompact(safe / 1_000, 'K');
  if (safe < 1_000_000_000) return formatCompact(safe / 1_000_000, 'M');
  return formatCompact(safe / 1_000_000_000, 'B');
}

export function formatViewTitle(count: number, locale: Locale): string {
  const exact = Math.max(0, Math.floor(count)).toLocaleString('en-US');
  return locale === 'zh' ? `${exact} 次查看` : `${exact} Views`;
}

function hasNativeAnalytics(post: Element): boolean {
  const links = post.querySelectorAll('a[href*="/analytics"]');
  for (const link of links) {
    if (link.closest(POST) === post) return true;
  }
  return false;
}

function findActionBar(post: Element): HTMLElement | undefined {
  const groups = post.querySelectorAll<HTMLElement>('[role="group"]');
  for (const group of groups) {
    if (group.closest(POST) !== post) continue;
    if (group.querySelector('[data-testid="reply"], [data-testid="like"], [data-testid="unlike"], [data-testid="retweet"], [data-testid="unretweet"]')) {
      return group;
    }
  }
}

function findInsertAnchor(group: HTMLElement): Element | undefined {
  for (const selector of [
    '[data-testid="like"], [data-testid="unlike"]',
    '[data-testid="retweet"], [data-testid="unretweet"]',
    '[data-testid="reply"]',
  ]) {
    const control = group.querySelector(selector);
    if (!control) continue;
    let slot: Element | null = control;
    while (slot && slot.parentElement !== group) slot = slot.parentElement;
    if (slot) return slot;
  }
}

function readMutedActionColor(group: HTMLElement): string | undefined {
  const reply = group.querySelector<HTMLElement>('[data-testid="reply"]');
  const inner = reply?.firstElementChild;
  if (!(inner instanceof group.ownerDocument.defaultView!.HTMLElement)) return;
  const inline = inner.style.color;
  if (inline) return inline;
  const computed = group.ownerDocument.defaultView!.getComputedStyle(inner).color;
  return computed || undefined;
}

function createViewsNode(doc: Document, data: TweetViews, locale: Locale, color?: string): HTMLElement {
  const wrapper = doc.createElement('div');
  wrapper.className = 'se-x-views';
  wrapper.setAttribute(VIEWS_ATTR, 'true');
  wrapper.setAttribute(VIEWS_ID_ATTR, data.id);
  wrapper.setAttribute(VIEWS_COUNT_ATTR, String(data.count));
  if (color) wrapper.style.setProperty('--se-x-views-color', color);

  const inner = doc.createElement('span');
  inner.className = 'se-x-views-inner';
  const title = formatViewTitle(data.count, locale);
  inner.title = title;
  inner.setAttribute('aria-label', title);

  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'se-x-views-icon');
  const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ANALYTICS_ICON);
  svg.append(path);

  const text = doc.createElement('span');
  text.className = 'se-x-views-count';
  text.textContent = formatViewCount(data.count, locale);

  inner.append(svg, text);
  wrapper.append(inner);
  return wrapper;
}

function isOwnMutation(records: MutationRecord[], ElementCtor: typeof Element): boolean {
  for (const record of records) {
    for (const node of record.addedNodes) {
      if (!(node instanceof ElementCtor) || (!node.hasAttribute(VIEWS_ATTR) && node.id !== STYLE_ID)) return false;
    }
    for (const node of record.removedNodes) {
      if (!(node instanceof ElementCtor) || (!node.hasAttribute(VIEWS_ATTR) && node.id !== STYLE_ID)) return false;
    }
  }
  return true;
}

/**
 * Restore view counts in X's post action bar for posts where X hides them.
 */
export function installXViews(doc: Document = document) {
  const view = doc.defaultView!;
  let enabled = false;
  let observer: MutationObserver | undefined;
  let scheduled = false;
  let frameId: number | ReturnType<typeof setTimeout> | undefined;

  function ensureStyle() {
    if (doc.getElementById(STYLE_ID)) return;
    const style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = VIEWS_CSS;
    (doc.head ?? doc.documentElement)?.append(style);
  }

  function clearAll() {
    doc.querySelectorAll(`[${VIEWS_ATTR}]`).forEach(node => node.remove());
    doc.getElementById(STYLE_ID)?.remove();
  }

  function syncPost(post: Element) {
    const existing = post.querySelector<HTMLElement>(`[${VIEWS_ATTR}]`);
    if (hasNativeAnalytics(post)) {
      existing?.remove();
      return;
    }
    const group = findActionBar(post);
    if (!group) {
      existing?.remove();
      return;
    }
    const data = readTweetViews(post);
    if (!data) {
      existing?.remove();
      return;
    }
    const locale = resolveLocale(doc.documentElement.lang || view.navigator?.language);
    const countStr = String(data.count);
    if (
      existing &&
      existing.parentElement === group &&
      existing.getAttribute(VIEWS_ID_ATTR) === data.id &&
      existing.getAttribute(VIEWS_COUNT_ATTR) === countStr
    ) {
      return;
    }
    const color = readMutedActionColor(group);
    if (existing && existing.parentElement === group) {
      existing.setAttribute(VIEWS_ID_ATTR, data.id);
      existing.setAttribute(VIEWS_COUNT_ATTR, countStr);
      if (color) existing.style.setProperty('--se-x-views-color', color);
      const inner = existing.querySelector<HTMLElement>('.se-x-views-inner');
      const countEl = existing.querySelector<HTMLElement>('.se-x-views-count');
      const title = formatViewTitle(data.count, locale);
      if (inner) {
        inner.title = title;
        inner.setAttribute('aria-label', title);
      }
      if (countEl) countEl.textContent = formatViewCount(data.count, locale);
      return;
    }
    existing?.remove();
    const anchor = findInsertAnchor(group);
    const node = createViewsNode(doc, data, locale, color);
    if (anchor) anchor.insertAdjacentElement('afterend', node);
    else group.append(node);
  }

  function scan() {
    scheduled = false;
    frameId = undefined;
    if (!enabled) return;
    ensureStyle();
    doc.querySelectorAll(POST).forEach(syncPost);
  }

  function scheduleScan() {
    if (!enabled || scheduled) return;
    scheduled = true;
    if (typeof view.requestAnimationFrame === 'function') {
      frameId = view.requestAnimationFrame(scan);
    } else {
      frameId = setTimeout(scan, 0);
    }
  }

  function cancelScheduled() {
    if (!scheduled) return;
    scheduled = false;
    if (frameId !== undefined) {
      if (typeof view.cancelAnimationFrame === 'function') {
        view.cancelAnimationFrame(frameId as number);
      } else {
        clearTimeout(frameId);
      }
      frameId = undefined;
    }
  }

  function stopObserving() {
    cancelScheduled();
    observer?.disconnect();
    observer = undefined;
  }

  function startObserving() {
    if (observer || !doc.documentElement) return;
    observer = new view.MutationObserver(records => {
      if (!enabled || isOwnMutation(records, view.Element)) return;
      scheduleScan();
    });
    observer.observe(doc.documentElement, { childList: true, subtree: true });
  }

  return {
    setEnabled(value: boolean) {
      if (enabled === value) return;
      enabled = value;
      if (enabled) {
        ensureStyle();
        scan();
        startObserving();
      } else {
        stopObserving();
        clearAll();
      }
    },
    refresh() {
      if (enabled) scan();
    },
    remove() {
      enabled = false;
      stopObserving();
      clearAll();
    },
  };
}
