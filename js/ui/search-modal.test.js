// @vitest-environment jsdom

import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('./renderers/post-renderer.js', () => ({
  renderEvent: (state, ev) => {
    const div = document.createElement('div');
    div.className = 'event';
    div.dataset.eventId = ev.id;
    div.textContent = ev.content;
    return div;
  }
}));
vi.mock('../features/profile/profile.js', () => ({
  loadProfile: vi.fn(async () => null)
}));
vi.mock('./setup/modal-helper.js', () => ({
  bringModalToFront: vi.fn()
}));
vi.mock('../utils/i18n.js', () => ({
  t: (key, params = {}) => {
    const dict = {
      'search.searching': '検索中…',
      'search.no_results': '見つかりませんでした',
      'search.results_count': '{count}件',
      'search.results_count_more': '{count}件・続きあり',
      'search.results_count_total': '{count}件（約{total}件中）',
      'search.results_count_total_more': '{count}件（約{total}件中）続きあり',
      'search.live_receiving': '{count}件・新着受信中',
      'search.live_receiving_total': '{count}件（約{total}件中）・新着受信中',
      'search.live_stopped': '{count}件・新着は止まりました',
      'search.load_more': '続きを読む',
      'search.loading_more': '読み込み中…',
      'search.load_more_retry': '続きをもう一度読む'
    };
    let text = dict[key] || key;
    for (const [name, value] of Object.entries(params)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
    return text;
  }
}));

import {
  buildSearchFilter,
  buildCountFilter,
  composeAdvancedQuery,
  buildSearchExternalUrl,
  searchArgus,
  countArgus,
  startArgusSearch,
  setupSearchModal,
  openSearchModal,
  closeSearchModal,
  isSearchModalOpen
} from './search-modal.js';

class FakeWebSocket {
  static instances = [];
  constructor(url) {
    this.url = url;
    this.sent = [];
    FakeWebSocket.instances.push(this);
    queueMicrotask(() => this.onopen && this.onopen());
  }
  send(data) { this.sent.push(JSON.parse(data)); }
  close() { this.closed = true; }
  emit(data) { this.onmessage && this.onmessage({ data: JSON.stringify(data) }); }
}

const ev = (id, created_at) => ({ id, pubkey: 'pk-' + id, kind: 1, created_at, content: 'note ' + id, tags: [], sig: 'x' });

describe('buildSearchFilter', () => {
  it('builds a NIP-50 filter with search and kinds', () => {
    expect(buildSearchFilter('  猫 写真 ')).toEqual({ search: '猫 写真 sort:newest', kinds: [1], limit: 20 });
  });
  it('returns null for empty query', () => {
    expect(buildSearchFilter('')).toBeNull();
    expect(buildSearchFilter('   ')).toBeNull();
    expect(buildSearchFilter(null)).toBeNull();
  });
  it('appends Argus sort grammar and overrides sort: in the query', () => {
    expect(buildSearchFilter('猫', 50, 'relevance').search).toBe('猫 sort:relevance');
    expect(buildSearchFilter('猫 sort:hot', 50, 'top').search).toBe('猫 sort:top');
    expect(buildSearchFilter('sort:hot')).toBeNull();
    expect(buildSearchFilter('猫', 50, 'bogus').search).toBe('猫 sort:newest');
  });
  it('clamps limit to 1..100', () => {
    expect(buildSearchFilter('a', 500).limit).toBe(100);
    expect(buildSearchFilter('a', 0).limit).toBe(20);
  });
});

describe('searchArgus', () => {
  beforeEach(() => { FakeWebSocket.instances = []; });

  it('sends REQ with search filter and resolves sorted events on EOSE', async () => {
    const promise = searchArgus('うろずもう', { WebSocketImpl: FakeWebSocket });
    await Promise.resolve();
    const ws = FakeWebSocket.instances[0];
    expect(ws.url).toBe('wss://search.yabu.me/');
    const [type, subId, filter] = ws.sent[0];
    expect(type).toBe('REQ');
    expect(filter).toEqual({ search: 'うろずもう sort:newest', kinds: [1], limit: 20 });
    ws.emit(['EVENT', subId, ev('a', 100)]);
    ws.emit(['EVENT', subId, ev('b', 200)]);
    ws.emit(['EVENT', subId, ev('a', 100)]); // 重複は除く
    ws.emit(['EOSE', subId]);
    const { events, closedMessage } = await promise;
    expect(events.map(e => e.id)).toEqual(['b', 'a']);
    expect(closedMessage).toBeNull();
    expect(ws.sent.some(m => m[0] === 'CLOSE')).toBe(true);
    expect(ws.closed).toBe(true);
  });

  it('resolves with closedMessage on CLOSED (rate limit)', async () => {
    const promise = searchArgus('猫', { WebSocketImpl: FakeWebSocket });
    await Promise.resolve();
    const ws = FakeWebSocket.instances[0];
    const subId = ws.sent[0][1];
    ws.emit(['CLOSED', subId, 'rate-limited: retry later']);
    const { events, closedMessage } = await promise;
    expect(events).toEqual([]);
    expect(closedMessage).toContain('rate-limited');
  });

  it('rejects on timeout with no results', async () => {
    const promise = searchArgus('猫', { WebSocketImpl: FakeWebSocket, timeoutMs: 20 });
    await expect(promise).rejects.toThrow('search_timeout');
  });
});

describe('search modal UI', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <button id="searchToggleBtn" aria-expanded="false"></button>
      <div id="searchModal" class="modal" hidden>
        <form id="searchModalForm">
          <input type="search" id="searchModalInput">
          <button type="submit" id="searchModalSubmit">検索</button>
        </form>
        <div id="searchModalStatus"></div>
        <div id="searchModalResults"></div>
        <button type="button" id="searchModalClose">✕</button>
      </div>`;
    setupSearchModal({
      state: { profiles: new Map() },
      nip19: {},
      getSettings: () => ({}),
      settingsManager: null,
      reactToEvent: () => {},
      replyToEvent: () => {},
      repostEvent: () => {}
    });
  });

  it('search icon opens and closes the modal', () => {
    const btn = document.getElementById('searchToggleBtn');
    btn.click();
    expect(isSearchModalOpen()).toBe(true);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    btn.click();
    expect(isSearchModalOpen()).toBe(false);
    expect(btn.getAttribute('aria-expanded')).toBe('false');
  });


  it('close button closes the modal', () => {
    openSearchModal();
    document.getElementById('searchModalClose').click();
    expect(isSearchModalOpen()).toBe(false);
    closeSearchModal();
  });
});

describe('searchArgus sort order', () => {
  beforeEach(() => { FakeWebSocket.instances = []; });
  it('keeps server order for relevance/top instead of date order', async () => {
    const promise = searchArgus('猫', { WebSocketImpl: FakeWebSocket, sort: 'top' });
    await Promise.resolve();
    const ws = FakeWebSocket.instances[0];
    const [, subId, filter] = ws.sent[0];
    expect(filter.search).toBe('猫 sort:top');
    ws.emit(['EVENT', subId, ev('old-popular', 100)]);
    ws.emit(['EVENT', subId, ev('new', 999)]);
    ws.emit(['CLOSED', subId, 'done']);
    const { events } = await promise;
    expect(events.map(e => e.id)).toEqual(['old-popular', 'new']);
  });
});

describe('composeAdvancedQuery', () => {
  it('composes Argus grammar from advanced filters', () => {
    expect(composeAdvancedQuery('猫', {
      exclude: '犬 -鳥', tag: 'nostr #uro', since: '2026-12-01', until: '2026-12-30',
      image: true, video: true, url: true, noBot: true, likes: '5'
    })).toBe('猫 -犬 -鳥 #nostr #uro since:2026-12-01 until:2026-12-30 has:image has:video has:url -is:bot likes:>=5');
  });
  it('allows advanced-only search and ignores invalid values', () => {
    expect(composeAdvancedQuery('', { image: true })).toBe('has:image');
    expect(composeAdvancedQuery('猫', { since: '2026/12/01', likes: '0' })).toBe('猫');
    expect(composeAdvancedQuery('', {})).toBe('');
  });
});

describe('buildSearchExternalUrl', () => {
  it('links to the site top when there is no query', () => {
    expect(buildSearchExternalUrl('')).toBe('https://search.yabu.me/');
    expect(buildSearchExternalUrl('  ')).toBe('https://search.yabu.me/');
  });
  it('carries the query and sort in #q=', () => {
    expect(buildSearchExternalUrl('猫 has:image', 'top'))
      .toBe('https://search.yabu.me/#q=' + encodeURIComponent('猫 has:image sort:top'));
    // 検索文中の sort:/offset: は UI 側の指定で上書きする
    expect(buildSearchExternalUrl('猫 sort:hot offset:40', 'newest'))
      .toBe('https://search.yabu.me/#q=' + encodeURIComponent('猫 sort:newest'));
  });
});

describe('advanced search UI', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <button id="searchToggleBtn" aria-expanded="false"></button>
      <div id="searchModal" class="modal" hidden>
        <form id="searchModalForm"><input type="search" id="searchModalInput"></form>
        <button type="button" id="searchAdvToggle" aria-expanded="false">詳細</button>
        <div id="searchAdvPanel" hidden>
          <input id="searchAdvExclude"><input id="searchAdvTag">
          <input type="date" id="searchAdvSince"><input type="date" id="searchAdvUntil">
          <input type="number" id="searchAdvLikes">
          <input type="checkbox" id="searchAdvImage"><input type="checkbox" id="searchAdvVideo">
          <input type="checkbox" id="searchAdvUrl"><input type="checkbox" id="searchAdvNoBot">
          <button type="button" id="searchAdvClear">クリア</button>
          <a id="searchAdvExternal" href="https://search.yabu.me/" target="_blank" rel="noopener noreferrer">search.yabu.meで開く ↗</a>
        </div>
        <div id="searchModalStatus"></div><div id="searchModalResults"></div>
        <button type="button" id="searchModalClose">✕</button>
      </div>`;
    setupSearchModal({ state: { profiles: new Map() }, nip19: {}, getSettings: () => ({}), settingsManager: null, reactToEvent: () => {}, replyToEvent: () => {}, repostEvent: () => {} });
  });
  it('toggle opens panel and clear resets filters', () => {
    const toggle = document.getElementById('searchAdvToggle');
    toggle.click();
    expect(document.getElementById('searchAdvPanel').hidden).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const input = document.getElementById('searchModalInput');
    const external = document.getElementById('searchAdvExternal');
    expect(external.getAttribute('href')).toBe('https://search.yabu.me/');
    input.value = '猫'; input.dispatchEvent(new Event('input', { bubbles: true }));
    const img = document.getElementById('searchAdvImage');
    img.checked = true; img.dispatchEvent(new Event('change', { bubbles: true }));
    // 詳細パネル下部の本家リンクは入力中の条件に追従する
    expect(external.getAttribute('href'))
      .toBe('https://search.yabu.me/#q=' + encodeURIComponent('猫 has:image sort:newest'));
    document.getElementById('searchAdvClear').click();
    expect(img.checked).toBe(false);
    expect(external.getAttribute('href'))
      .toBe('https://search.yabu.me/#q=' + encodeURIComponent('猫 sort:newest'));
  });
});

describe('startArgusSearch live', () => {
  beforeEach(() => { FakeWebSocket.instances = []; });

  it('keeps subscription after EOSE, forwards new events deduped, stop disconnects', async () => {
    const received = [];
    const handle = startArgusSearch('猫', {
      WebSocketImpl: FakeWebSocket, live: true, onEvent: (e) => received.push(e.id)
    });
    await Promise.resolve();
    const ws = FakeWebSocket.instances[0];
    const subId = ws.sent[0][1];
    ws.emit(['EVENT', subId, ev('a', 100)]);
    ws.emit(['EOSE', subId]);
    const outcome = await handle.promise;
    expect(outcome.live).toBe(true);
    expect(outcome.events.map(e => e.id)).toEqual(['a']);
    expect(ws.closed).toBeFalsy();
    expect(ws.sent.some(m => m[0] === 'CLOSE')).toBe(false);
    ws.emit(['EVENT', subId, ev('b', 200)]);
    ws.emit(['EVENT', subId, ev('b', 200)]); // 重複は渡さない
    ws.emit(['EVENT', subId, ev('a', 100)]);
    expect(received).toEqual(['b']);
    handle.stop();
    expect(ws.sent.some(m => m[0] === 'CLOSE' && m[1] === subId)).toBe(true);
    expect(ws.closed).toBe(true);
    ws.emit(['EVENT', subId, ev('c', 300)]);
    expect(received).toEqual(['b']);
  });

  it('does not keep subscription for non-newest sort', async () => {
    const handle = startArgusSearch('猫', { WebSocketImpl: FakeWebSocket, live: true, sort: 'top' });
    await Promise.resolve();
    const ws = FakeWebSocket.instances[0];
    const subId = ws.sent[0][1];
    ws.emit(['EVENT', subId, ev('a', 100)]);
    ws.emit(['EOSE', subId]);
    const outcome = await handle.promise;
    expect(outcome.live).toBe(false);
    expect(ws.closed).toBe(true);
  });

  it('notifies onLiveClosed when server closes after EOSE', async () => {
    const closed = [];
    const handle = startArgusSearch('猫', {
      WebSocketImpl: FakeWebSocket, live: true, onLiveClosed: (m) => closed.push(m)
    });
    await Promise.resolve();
    const ws = FakeWebSocket.instances[0];
    const subId = ws.sent[0][1];
    ws.emit(['EOSE', subId]);
    await handle.promise;
    ws.emit(['CLOSED', subId, 'live updates unavailable']);
    expect(closed).toEqual(['live updates unavailable']);
    expect(ws.closed).toBe(true);
  });
});

describe('live toggle UI', () => {
  const flush = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
  beforeEach(() => {
    FakeWebSocket.instances = [];
    globalThis.WebSocket = FakeWebSocket;
    document.body.innerHTML = `
      <button id="searchToggleBtn" aria-expanded="false"></button>
      <div id="searchModal" class="modal" hidden>
        <form id="searchModalForm"><input type="search" id="searchModalInput"></form>
        <button type="button" class="search-modal-sort-btn" data-sort="newest">新しい順</button>
        <button type="button" class="search-modal-sort-btn" data-sort="top">反応順</button>
        <label class="search-modal-live"><input type="checkbox" id="searchLiveToggle" role="switch"> 新着</label>
        <div id="searchModalStatus"></div><div id="searchModalResults"></div>
        <button type="button" id="searchModalClose">✕</button>
      </div>`;
    setupSearchModal({ state: { profiles: new Map() }, nip19: {}, getSettings: () => ({}), settingsManager: null, reactToEvent: () => {}, replyToEvent: () => {}, repostEvent: () => {} });
    // 前のテストで並びが変わっていても新しい順へ戻す
    document.querySelector('[data-sort="newest"]').click();
    // 記憶した新着設定もテストごとに OFF へ戻す
    const t0 = document.getElementById('searchLiveToggle');
    if (t0.checked) { t0.checked = false; t0.dispatchEvent(new Event('change')); }
  });

  it('ON keeps subscription, new event prepends, OFF and close disconnect', async () => {
    openSearchModal();
    const input = document.getElementById('searchModalInput');
    input.value = '猫';
    const toggle = document.getElementById('searchLiveToggle');
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    await flush();
    const ws = FakeWebSocket.instances.at(-1);
    const subId = ws.sent[0][1];
    ws.emit(['EVENT', subId, ev('a', 100)]);
    ws.emit(['EOSE', subId]);
    await flush();
    expect(ws.closed).toBeFalsy();
    ws.emit(['EVENT', subId, ev('b', 200)]);
    ws.emit(['EVENT', subId, ev('b', 200)]);
    const ids = () => Array.from(document.querySelectorAll('#searchModalResults .event')).map(n => n.dataset.eventId);
    expect(ids()).toEqual(['b', 'a']);
    // OFF で切断、結果は残る
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    expect(ws.closed).toBe(true);
    expect(ids()).toEqual(['b', 'a']);
    // 再度 ON → 探し直して購読、閉じると切断するが設定は記憶したまま
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    await flush();
    const ws2 = FakeWebSocket.instances.at(-1);
    expect(ws2).not.toBe(ws);
    const subId2 = ws2.sent[0][1];
    ws2.emit(['EVENT', subId2, ev('a', 100)]);
    ws2.emit(['EOSE', subId2]);
    await flush();
    closeSearchModal();
    expect(ws2.closed).toBe(true);
    expect(toggle.checked).toBe(true); // 設定は記憶
    expect(localStorage.getItem('nokakoi.searchLive')).toBe('1');
    openSearchModal();
    expect(toggle.checked).toBe(true); // 開き直しても ON のまま
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    expect(localStorage.getItem('nokakoi.searchLive')).toBe('0');
    closeSearchModal();
  });

  it('switch is disabled but remembered when sort is not newest', async () => {
    openSearchModal();
    const toggle = document.getElementById('searchLiveToggle');
    expect(toggle.disabled).toBe(false);
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    expect(localStorage.getItem('nokakoi.searchLive')).toBe('1');
    document.querySelector('[data-sort="top"]').click();
    expect(toggle.disabled).toBe(true);
    expect(toggle.checked).toBe(true); // 無効化されても設定は残る
    document.querySelector('[data-sort="newest"]').click();
    expect(toggle.disabled).toBe(false);
    expect(toggle.checked).toBe(true); // 新しい順へ戻ると ON のまま使える
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    closeSearchModal();
  });
});

describe('pagination filter / count', () => {
  beforeEach(() => { FakeWebSocket.instances = []; });

  it('appends offset grammar and overrides offset: in the query', () => {
    expect(buildSearchFilter('猫', 20, 'newest', 20).search).toBe('猫 sort:newest offset:20');
    expect(buildSearchFilter('猫 offset:99', 20, 'top', 40).search).toBe('猫 sort:top offset:40');
    expect(buildSearchFilter('猫', 20, 'newest', 0).search).toBe('猫 sort:newest');
    expect(buildCountFilter('猫 sort:top offset:20')).toEqual({ search: '猫', kinds: [1] });
    expect(buildCountFilter('  ')).toBeNull();
  });

  it('countArgus sends COUNT and resolves the approximate total', async () => {
    const promise = countArgus('うろうろ', { WebSocketImpl: FakeWebSocket });
    await Promise.resolve();
    const ws = FakeWebSocket.instances[0];
    const [type, countId, filter] = ws.sent[0];
    expect(type).toBe('COUNT');
    expect(filter).toEqual({ search: 'うろうろ', kinds: [1] });
    ws.emit(['COUNT', countId, { count: 8162, approximate: true }]);
    await expect(promise).resolves.toBe(8162);
    expect(ws.closed).toBe(true);
  });

  it('countArgus resolves null on CLOSED', async () => {
    const promise = countArgus('猫', { WebSocketImpl: FakeWebSocket });
    await Promise.resolve();
    const ws = FakeWebSocket.instances[0];
    ws.emit(['CLOSED', ws.sent[0][1], 'rate-limited: retry later']);
    await expect(promise).resolves.toBeNull();
  });
});

describe('pagination UI', () => {
  const flush = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
  const pageEvents = (prefix, n, base) => Array.from({ length: n }, (_, i) => ev(prefix + i, base - i));
  beforeEach(() => {
    FakeWebSocket.instances = [];
    globalThis.WebSocket = FakeWebSocket;
    document.body.innerHTML = `
      <button id="searchToggleBtn" aria-expanded="false"></button>
      <div id="searchModal" class="modal" hidden>
        <form id="searchModalForm"><input type="search" id="searchModalInput"></form>
        <button type="button" class="search-modal-sort-btn" data-sort="newest">新しい順</button>
        <button type="button" class="search-modal-sort-btn" data-sort="top">反応順</button>
        <label class="search-modal-live"><input type="checkbox" id="searchLiveToggle" role="switch"> 新着</label>
        <div id="searchModalStatus"></div><div id="searchModalResults"></div>
        <button type="button" id="searchModalClose">✕</button>
      </div>`;
    setupSearchModal({ state: { profiles: new Map() }, nip19: {}, getSettings: () => ({}), settingsManager: null, reactToEvent: () => {}, replyToEvent: () => {}, repostEvent: () => {} });
    document.querySelector('[data-sort="newest"]').click();
    openSearchModal();
    document.getElementById('searchModalInput').value = '猫';
  });
  const ids = () => Array.from(document.querySelectorAll('#searchModalResults .event')).map(n => n.dataset.eventId);
  async function firstPage(total = 8162) {
    document.getElementById('searchModalForm').dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    const countWs = FakeWebSocket.instances.at(-2);
    const reqWs = FakeWebSocket.instances.at(-1);
    expect(countWs.sent[0][0]).toBe('COUNT');
    countWs.emit(['COUNT', countWs.sent[0][1], { count: total, approximate: true }]);
    const subId = reqWs.sent[0][1];
    for (const e of pageEvents('e', 20, 1000)) reqWs.emit(['EVENT', subId, e]);
    reqWs.emit(['EOSE', subId]);
    await flush();
    return reqWs;
  }

  it('shows total, loads next 20 by button with offset, dedupes and ends', async () => {
    await firstPage();
    expect(ids()).toHaveLength(20);
    expect(document.getElementById('searchModalStatus').textContent).toContain('8,162');
    const btn = document.querySelector('.search-modal-more-btn');
    expect(btn).toBeTruthy();
    btn.click();
    await flush();
    const ws = FakeWebSocket.instances.at(-1);
    const [, subId, filter] = ws.sent[0];
    expect(filter).toEqual({ search: '猫 sort:newest offset:20', kinds: [1], limit: 20 });
    ws.emit(['EVENT', subId, ev('e19', 981)]); // 重複は足さない
    ws.emit(['EVENT', subId, ev('f1', 900)]);
    ws.emit(['EVENT', subId, ev('f2', 800)]);
    ws.emit(['CLOSED', subId, 'done']); // offset ページは一度きり
    await flush();
    expect(ids()).toHaveLength(22);
    expect(ids().at(-1)).toBe('f2');
    expect(document.querySelector('.search-modal-more')).toBeNull(); // 20件未満で終わり
    closeSearchModal();
  });

  it('scroll near bottom loads the next page', async () => {
    await firstPage(100);
    const results = document.getElementById('searchModalResults');
    Object.defineProperty(results, 'scrollHeight', { value: 2000, configurable: true });
    Object.defineProperty(results, 'clientHeight', { value: 500, configurable: true });
    results.scrollTop = 1400;
    const before = FakeWebSocket.instances.length;
    results.dispatchEvent(new Event('scroll'));
    await flush();
    expect(FakeWebSocket.instances.length).toBe(before + 1);
    expect(FakeWebSocket.instances.at(-1).sent[0][2].search).toContain('offset:20');
    closeSearchModal();
  });

  it('closing during load-more stops it and reopening can load again', async () => {
    const toggle = document.getElementById('searchLiveToggle');
    if (toggle.checked) { toggle.checked = false; toggle.dispatchEvent(new Event('change')); }
    await firstPage(100);
    document.querySelector('.search-modal-more-btn').click();
    await flush();
    const pendingWs = FakeWebSocket.instances.at(-1);
    expect(document.querySelector('.search-modal-more-btn').disabled).toBe(true);
    closeSearchModal();
    expect(pendingWs.closed).toBe(true); // 旧接続を残さない
    await flush();
    openSearchModal();
    const btn = document.querySelector('.search-modal-more-btn');
    expect(btn.disabled).toBe(false); // 「読み込み中…」のまま固まらない
    expect(btn.textContent).toBe('続きを読む');
    btn.click();
    await flush();
    const ws = FakeWebSocket.instances.at(-1);
    expect(ws).not.toBe(pendingWs);
    expect(ws.sent[0][2].search).toBe('猫 sort:newest offset:20');
    ws.emit(['EVENT', ws.sent[0][1], ev('f1', 900)]);
    ws.emit(['CLOSED', ws.sent[0][1], 'done']);
    await flush();
    expect(ids()).toHaveLength(21);
    expect(ids().at(-1)).toBe('f1');
    closeSearchModal();
  });

  it('closing or re-searching stops a non-live search connection', async () => {
    const toggle = document.getElementById('searchLiveToggle');
    if (toggle.checked) { toggle.checked = false; toggle.dispatchEvent(new Event('change')); }
    document.getElementById('searchModalForm').dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    const countWs = FakeWebSocket.instances.at(-2);
    const reqWs = FakeWebSocket.instances.at(-1);
    // 再検索で旧接続（総数・本体とも）を止める
    document.getElementById('searchModalForm').dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(countWs.closed).toBe(true);
    expect(reqWs.closed).toBe(true);
    const countWs2 = FakeWebSocket.instances.at(-2);
    const reqWs2 = FakeWebSocket.instances.at(-1);
    closeSearchModal();
    expect(countWs2.closed).toBe(true);
    expect(reqWs2.closed).toBe(true);
    await flush();
  });

  it('early COUNT on re-search does not overwrite searching status with old count', async () => {
    const toggle = document.getElementById('searchLiveToggle');
    if (toggle.checked) { toggle.checked = false; toggle.dispatchEvent(new Event('change')); }
    await firstPage(100);
    const status = document.getElementById('searchModalStatus');
    expect(status.textContent).toContain('20件');
    document.getElementById('searchModalInput').value = '犬';
    document.getElementById('searchModalForm').dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(status.textContent).toBe('検索中…');
    const countWs = FakeWebSocket.instances.at(-2);
    const reqWs = FakeWebSocket.instances.at(-1);
    countWs.emit(['COUNT', countWs.sent[0][1], { count: 999, approximate: true }]);
    await flush();
    expect(status.textContent).toBe('検索中…'); // 前回20件 / 新総数999 で上書きしない
    const subId = reqWs.sent[0][1];
    reqWs.emit(['EVENT', subId, ev('dog1', 1000)]);
    reqWs.emit(['EOSE', subId]);
    await flush();
    expect(status.textContent).toContain('1件（約999件中）');
    closeSearchModal();
  });

  it('load-more after live subscription ended does not restore live status', async () => {
    const toggle = document.getElementById('searchLiveToggle');
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    await flush();
    const countWs = FakeWebSocket.instances.at(-2);
    const reqWs = FakeWebSocket.instances.at(-1);
    countWs.emit(['COUNT', countWs.sent[0][1], { count: 100, approximate: true }]);
    const subId = reqWs.sent[0][1];
    for (const e of pageEvents('e', 20, 1000)) reqWs.emit(['EVENT', subId, e]);
    reqWs.emit(['EOSE', subId]);
    await flush();
    const status = document.getElementById('searchModalStatus');
    expect(status.textContent).toContain('新着受信中');
    // サーバ側で新着購読が止まる
    reqWs.emit(['CLOSED', subId, 'live updates unavailable']);
    await flush();
    expect(status.textContent).toContain('新着は止まりました');
    document.querySelector('.search-modal-more-btn').click();
    await flush();
    const ws = FakeWebSocket.instances.at(-1);
    ws.emit(['EVENT', ws.sent[0][1], ev('f1', 900)]);
    ws.emit(['CLOSED', ws.sent[0][1], 'done']);
    await flush();
    expect(ids()).toHaveLength(21);
    expect(status.textContent).not.toContain('新着受信中');
    expect(status.textContent).toContain('21件');
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    closeSearchModal();
  });

  it('live prepend does not shift offset and load-more keeps subscription', async () => {
    const toggle = document.getElementById('searchLiveToggle');
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    await flush();
    const countWs = FakeWebSocket.instances.at(-2);
    const reqWs = FakeWebSocket.instances.at(-1);
    countWs.emit(['COUNT', countWs.sent[0][1], { count: 100, approximate: true }]);
    const subId = reqWs.sent[0][1];
    for (const e of pageEvents('e', 20, 1000)) reqWs.emit(['EVENT', subId, e]);
    reqWs.emit(['EOSE', subId]);
    await flush();
    reqWs.emit(['EVENT', subId, ev('live1', 2000)]);
    expect(ids()[0]).toBe('live1');
    expect(ids()).toHaveLength(21);
    document.querySelector('.search-modal-more-btn').click();
    await flush();
    const ws = FakeWebSocket.instances.at(-1);
    expect(ws).not.toBe(reqWs);
    expect(ws.sent[0][2].search).toBe('猫 sort:newest offset:20'); // 新着分でずれない
    ws.emit(['EVENT', ws.sent[0][1], ev('f1', 900)]);
    ws.emit(['CLOSED', ws.sent[0][1], 'done']);
    await flush();
    expect(ids().at(-1)).toBe('f1');
    expect(reqWs.closed).toBeFalsy(); // 新着購読は維持
    closeSearchModal();
    expect(reqWs.closed).toBe(true);
  });
});

describe('live toggle persistence across reload', () => {
  it('restores ON from localStorage on fresh module load', async () => {
    localStorage.setItem('nokakoi.searchLive', '1');
    localStorage.setItem('nokakoi.searchSort', 'newest');
    vi.resetModules();
    const mod = await import('./search-modal.js');
    document.body.innerHTML = `
      <button id="searchToggleBtn" aria-expanded="false"></button>
      <div id="searchModal" class="modal" hidden>
        <form id="searchModalForm"><input type="search" id="searchModalInput"></form>
        <button type="button" class="search-modal-sort-btn" data-sort="newest">新しい順</button>
        <label class="search-modal-live"><input type="checkbox" id="searchLiveToggle" role="switch"> 新着</label>
        <div id="searchModalStatus"></div><div id="searchModalResults"></div>
      </div>`;
    mod.setupSearchModal({ state: { profiles: new Map() }, nip19: {}, getSettings: () => ({}), settingsManager: null, reactToEvent: () => {}, replyToEvent: () => {}, repostEvent: () => {} });
    expect(mod.getSearchLive()).toBe(true);
    expect(document.getElementById('searchLiveToggle').checked).toBe(true);
    localStorage.removeItem('nokakoi.searchLive');
  });
});
