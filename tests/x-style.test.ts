import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import {
  installXStyle, isXHost, xPageKind, isXOverlayRoute, isXStyle, readCachedXStyle,
  X_PAGE_ATTR, X_STYLE_ATTR, X_STYLE_CACHE_KEY, X_STYLE_CSS, X_STYLE_OPTIONS, X_STYLES,
} from '../utils/x-style.ts';

let win: Window;

beforeEach(() => {
  win = new Window({ url: 'https://x.com/home' });
  for (const name of ['window', 'document', 'location', 'localStorage', 'Element', 'getComputedStyle']) {
    Object.defineProperty(globalThis, name, { configurable: true, value: name === 'window' ? win : name === 'getComputedStyle' ? win.getComputedStyle.bind(win) : (win as any)[name] });
  }
});
afterEach(async () => { await win.happyDOM.close(); });

const root = () => document.documentElement;

test('recognizes X hosts and style values', () => {
  for (const host of ['x.com', 'mobile.x.com', 'twitter.com', 'www.twitter.com']) assert.ok(isXHost(host), host);
  for (const host of ['notx.com', 'x.com.evil.test', 'example.com', undefined]) assert.ok(!isXHost(host), String(host));
  assert.deepEqual(X_STYLES.map(value => X_STYLE_OPTIONS.zh[value].label), ['原版', '简洁', '三栏', '阅读']);
  assert.deepEqual(X_STYLES.map(value => X_STYLE_OPTIONS.en[value].label), ['Original', 'Clean', 'Columns', 'Reading']);
  assert.ok(isXStyle('reading'));
  assert.ok(!isXStyle('style3'));
});

test('applies the cached style once and switches without duplicating the stylesheet', () => {
  localStorage.setItem(X_STYLE_CACHE_KEY, 'reading');
  assert.equal(readCachedXStyle(), 'reading');
  const xStyle = installXStyle();
  assert.equal(root().getAttribute(X_STYLE_ATTR), 'reading');
  assert.equal(root().getAttribute(X_PAGE_ATTR), 'home');
  const second = installXStyle('clean');
  assert.equal(document.querySelectorAll('#site-enhancer-x-style').length, 1);
  assert.equal(root().getAttribute(X_STYLE_ATTR), 'clean');

  xStyle.setStyle('original');
  assert.equal(root().hasAttribute(X_STYLE_ATTR), false);
  assert.equal(localStorage.getItem(X_STYLE_CACHE_KEY), 'original');

  xStyle.setPage('/someone/status/1');
  assert.equal(root().getAttribute(X_PAGE_ATTR), 'status');
  xStyle.setPage('/someone');
  assert.equal(root().hasAttribute(X_PAGE_ATTR), false);
  // The superseded instance must not undo the state owned by the newer one.
  xStyle.remove();
  assert.ok(document.getElementById('site-enhancer-x-style'));
  second.setStyle('clean');
  assert.equal(root().getAttribute(X_STYLE_ATTR), 'clean');
  second.remove();
  assert.equal(document.getElementById('site-enhancer-x-style'), null);
});

test('ignores an invalid cached value', () => {
  localStorage.setItem(X_STYLE_CACHE_KEY, 'bogus');
  assert.equal(readCachedXStyle(), 'original');
});

test('layout styles leave the original page untouched, set no colors and scope home-only rules', () => {
  assert.ok(!X_STYLE_CSS.includes('"original"'));
  assert.ok(!/(?:^|[;{\s])(?:color|background(?:-color)?)\s*:/m.test(X_STYLE_CSS), 'colors belong to themes');
  for (const line of X_STYLE_CSS.split('\n').filter(line => line.includes('UserCell'))) {
    assert.ok(line.includes(`[${X_PAGE_ATTR}="home"]`), line);
  }
  // Every selector in the shared block must be valid CSS for the browser to apply the rule.
  const sheet = new win.CSSStyleSheet();
  assert.doesNotThrow(() => sheet.replaceSync(X_STYLE_CSS));
});

test('clean styles hide profile upsells without hiding profile details or posts', () => {
  // X places an analytics upsell three divs below the wrapper containing the entire profile.
  document.body.innerHTML = `<div data-testid="primaryColumn">
    <div id="profile"><div><a href="/someone/header_photo">Cover</a><div>
      <div data-testid="UserName">Someone</div>
      <div data-testid="analytics-preview"><div>Only visible to you</div><div>
        <div>Post impressions</div><a href="/i/premium_sign_up">Unlock analytics</a>
      </div></div>
    </div></div><div role="tablist">Posts Replies</div>
    <section><article data-testid="tweet"><time>Now</time>Profile post</article></section></div>
    <div id="verification"><div><div><div><a href="/i/premium_sign_up">Get verified</a></div></div></div></div>
  </div>`;
  const style = installXStyle('columns');
  style.setPage('/someone');
  for (const mode of ['clean', 'columns', 'reading'] as const) {
    style.setStyle(mode);
    for (const selector of ['#profile', '[data-testid="UserName"]', '[role="tablist"]', 'article']) {
      let element: Element | null = document.querySelector(selector);
      while (element) {
        assert.notEqual(getComputedStyle(element).display, 'none', `${mode}: ${selector} has a hidden ancestor`);
        element = element.parentElement;
      }
    }
    assert.equal(getComputedStyle(document.querySelector('[data-testid="analytics-preview"]')!).display, 'none');
    assert.equal(getComputedStyle(document.querySelector('#verification a')!).display, 'none');
  }
  style.remove();
});

test('compose routes and open modal dialogs count as overlays over the current page', () => {
  assert.equal(isXOverlayRoute('/compose/post'), true);
  assert.equal(isXOverlayRoute('/home'), false);
  assert.equal(isXOverlayRoute('/composer'), false);
  document.body.innerHTML = '<div id="layers"><div role="menu"></div></div>';
  assert.equal(isXOverlayRoute('/alice/status/1/likes'), false);
  document.getElementById('layers')!.innerHTML = '<div role="alertdialog"></div>';
  assert.equal(isXOverlayRoute('/home'), true);
  document.getElementById('layers')!.innerHTML = '';
  document.getElementById('layers')!.insertAdjacentHTML('beforeend', '<div role="dialog" aria-modal="true"></div>');
  assert.equal(isXOverlayRoute('/alice/status/1/likes'), true);
});

test('columns sidebar keeps search and trends visible while hiding promotions and recommendations', () => {
  document.body.innerHTML = `<div data-testid="sidebarColumn"><form role="search"></form>
    <section id="trends"><div id="regular" data-testid="trend"><svg><path d="M1"></path></svg></div>
    <div id="promoted" data-testid="trend"><svg><path d="M19.498 3h-15c-1"></path></svg></div></section><section id="follow"></section>
    <aside></aside><div data-testid="placementTracking"></div><nav></nav></div>`;
  const style = installXStyle('columns');
  root().setAttribute('data-site-enhancer-columns', '');
  for (const selector of ['form', '#trends', '#regular']) assert.notEqual(getComputedStyle(document.querySelector(selector)!).display, 'none', selector);
  for (const selector of ['#promoted', '#follow', 'aside', '[data-testid="placementTracking"]', 'nav']) {
    assert.equal(getComputedStyle(document.querySelector(selector)!).display, 'none', selector);
  }
  style.remove();
});

test('page kinds cover Home and complete post routes only', () => {
  assert.equal(xPageKind('/home'), 'home');
  for (const path of ['/alice/status/1', '/alice/status/1/', '/i/web/status/1']) assert.equal(xPageKind(path), 'status', path);
  for (const path of ['/alice', '/alice/status/1/photo/1', '/alice/status/1/likes', '/explore', '/home/x']) assert.equal(xPageKind(path), undefined, path);
});

test('post pages end at the conversation and hide the Discover more recommendations', () => {
  document.body.innerHTML = `<div data-testid="primaryColumn">
    <div data-testid="cellInnerDiv" id="focal"><article data-testid="tweet"><time>Now</time><h2>Article heading</h2></article></div>
    <div data-testid="cellInnerDiv" id="reply"><article data-testid="tweet"><time>Now</time>Reply</article></div>
    <div data-testid="cellInnerDiv" id="heading"><div><h2>Discover more</h2></div></div>
    <div data-testid="cellInnerDiv" id="recommended"><article data-testid="tweet"><time>Now</time>Unrelated</article></div>
    <div data-testid="cellInnerDiv" id="spam"><button>Show probable spam</button></div>
  </div>`;
  const style = installXStyle('clean');
  // happy-dom caches computed styles across root attribute changes, so each state reads fresh nodes.
  const html = document.body.innerHTML;
  const display = (id: string) => getComputedStyle(document.getElementById(id)!).display;
  const check = (path: string, hidden: string[]) => {
    style.setPage(path);
    document.body.innerHTML = html;
    for (const id of ['focal', 'reply', 'heading', 'recommended', 'spam']) {
      assert.equal(display(id) === 'none', hidden.includes(id), `${path}: ${id}`);
    }
  };
  check('/alice', []);
  check('/alice/status/1', ['heading', 'recommended']);
  style.setStyle('original');
  check('/alice/status/1', []);
  style.remove();
});
