import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import {
  formatViewCount,
  formatViewTitle,
  installViewsResolver,
  installXViews,
  parseViewCount,
  readTweetViews,
} from '../utils/x-views.ts';

let win: Window;

beforeEach(() => {
  win = new Window({ url: 'https://x.com/home' });
  win.document.documentElement.lang = 'zh-CN';
  for (const name of ['window', 'document', 'location', 'MutationObserver', 'Element', 'HTMLElement']) {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      value: name === 'window' ? win : (win as unknown as Record<string, unknown>)[name],
    });
  }
});

afterEach(async () => { await win.happyDOM.close(); });

function attachTweetFiber(article: Element, tweet: Record<string, unknown>) {
  (article as unknown as Record<string, unknown>).__reactFiber$test = {
    return: {
      memoizedProps: { tweet },
    },
  };
}

function createPostHtml({
  id = '101',
  withAnalytics = false,
  replyColor = 'rgb(83, 100, 113)',
}: { id?: string; withAnalytics?: boolean; replyColor?: string } = {}) {
  return `
    <article data-testid="tweet">
      <div data-testid="tweetText">Hello X</div>
      ${withAnalytics ? `<a href="/author/status/${id}/analytics">4,522 查看</a>` : ''}
      <div role="group">
        <div><button data-testid="reply"><div style="color: ${replyColor}">11</div></button></div>
        <div><button data-testid="retweet"><div>1</div></button></div>
        <div><button data-testid="like"><div>9</div></button></div>
        <div><button data-testid="bookmark"><div></div></button></div>
      </div>
    </article>
  `;
}

test('parseViewCount handles numbers, numeric strings and invalid inputs', () => {
  assert.equal(parseViewCount({ count: 4521, state: 'EnabledWithCount' }), 4521);
  assert.equal(parseViewCount({ count: '7220107', state: 'EnabledWithCount' }), 7220107);
  assert.equal(parseViewCount({ count: 0 }), 0);
  assert.equal(parseViewCount({ count: ' 42 ' }), 42);
  assert.equal(parseViewCount({ state: 'Enabled' }), undefined);
  assert.equal(parseViewCount({ count: -1 }), undefined);
  assert.equal(parseViewCount({ count: 'abc' }), undefined);
  assert.equal(parseViewCount(null), undefined);
});

test('formatViewCount formats compact counts for zh and en', () => {
  assert.equal(formatViewCount(0, 'zh'), '0');
  assert.equal(formatViewCount(397, 'zh'), '397');
  assert.equal(formatViewCount(4521, 'zh'), '4,521');
  assert.equal(formatViewCount(10_000, 'zh'), '1万');
  assert.equal(formatViewCount(15_200, 'zh'), '1.5万');
  assert.equal(formatViewCount(999_999, 'zh'), '99.9万');
  assert.equal(formatViewCount(7_220_107, 'zh'), '722万');
  assert.equal(formatViewCount(120_000_000, 'zh'), '1.2亿');

  assert.equal(formatViewCount(0, 'en'), '0');
  assert.equal(formatViewCount(999, 'en'), '999');
  assert.equal(formatViewCount(1_000, 'en'), '1K');
  assert.equal(formatViewCount(4_521, 'en'), '4.5K');
  assert.equal(formatViewCount(123_456, 'en'), '123K');
  assert.equal(formatViewCount(7_220_107, 'en'), '7.2M');
  assert.equal(formatViewCount(1_500_000_000, 'en'), '1.5B');
});

test('formatViewTitle formats exact counts with locale label', () => {
  assert.equal(formatViewTitle(4521, 'zh'), '4,521 次查看');
  assert.equal(formatViewTitle(4521, 'en'), '4,521 Views');
});

test('installViewsResolver reads views from React fiber via CustomEvent bridge', () => {
  document.body.innerHTML = createPostHtml();
  const article = document.querySelector('article')!;
  attachTweetFiber(article, { id_str: '2135300837056680435', views: { count: 4521, state: 'EnabledWithCount' } });

  const stop = installViewsResolver(document);
  assert.deepEqual(readTweetViews(article), { id: '2135300837056680435', count: 4521 });
  stop();
  assert.equal(readTweetViews(article), undefined);
});

test('installXViews injects view count after Like, skips native analytics, updates on recycle and cleans up', () => {
  document.body.innerHTML = `
    <div id="timeline">
      ${createPostHtml({ id: '1', replyColor: 'rgb(113, 118, 123)' })}
      ${createPostHtml({ id: '2', withAnalytics: true })}
    </div>
  `;
  const [timelinePost, focalPost] = Array.from(document.querySelectorAll('article'));
  attachTweetFiber(timelinePost, { id_str: '1', views: { count: 15_200, state: 'EnabledWithCount' } });
  attachTweetFiber(focalPost, { id_str: '2', views: { count: 4_522, state: 'EnabledWithCount' } });

  const stopResolver = installViewsResolver(document);
  const views = installXViews(document);
  views.setEnabled(true);

  const injected = timelinePost.querySelector<HTMLElement>('[data-site-enhancer-views]');
  assert.ok(injected, 'should inject view count on timeline post');
  assert.equal(injected.textContent, '1.5万');
  assert.equal(injected.querySelector('.se-x-views-inner')?.getAttribute('title'), '15,200 次查看');
  assert.equal(injected.style.getPropertyValue('--se-x-views-color'), 'rgb(113, 118, 123)');

  // Inserted right after Like and before Bookmark.
  const groupChildren = Array.from(timelinePost.querySelector('[role="group"]')!.children);
  const likeIdx = groupChildren.findIndex(el => el.querySelector('[data-testid="like"]'));
  const viewsIdx = groupChildren.indexOf(injected);
  const bookmarkIdx = groupChildren.findIndex(el => el.querySelector('[data-testid="bookmark"]'));
  assert.equal(viewsIdx, likeIdx + 1);
  assert.equal(bookmarkIdx, viewsIdx + 1);

  // Focal post already has native analytics link, so nothing is injected there.
  assert.equal(focalPost.querySelector('[data-site-enhancer-views]'), null);

  // Recycled article with a new tweet updates the displayed view count.
  attachTweetFiber(timelinePost, { id_str: '3', views: { count: 7_220_107, state: 'EnabledWithCount' } });
  views.refresh();
  assert.equal(timelinePost.querySelector('[data-site-enhancer-views]')?.textContent, '722万');

  // Disabling removes injected elements and style.
  views.setEnabled(false);
  assert.equal(document.querySelector('[data-site-enhancer-views]'), null);
  assert.equal(document.getElementById('site-enhancer-x-views-style'), null);

  views.remove();
  stopResolver();
});
