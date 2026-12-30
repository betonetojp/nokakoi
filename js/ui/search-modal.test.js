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

import {
  buildSearchFilter,
  composeAdvancedQuery,
  buildExternalSearchUrl,
  searchArgus,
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
    expect(buildSearchFilter('  猫 写真 ')).toEqual({ search: '猫 写真 sort:newest', kinds: [1], limit: 50 });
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
    expect(buildSearchFilter('a', 0).limit).toBe(50);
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
    expect(filter).toEqual({ search: 'うろずもう sort:newest', kinds: [1], limit: 50 });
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
  it('builds external search.yabu.me url', () => {
    expect(buildExternalSearchUrl('')).toBe('https://search.yabu.me/');
    expect(buildExternalSearchUrl('猫 has:image')).toBe('https://search.yabu.me/#q=' + encodeURIComponent('猫 has:image'));
  });
});

describe('advanced search UI', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <button id="searchToggleBtn" aria-expanded="false"></button>
      <div id="searchModal" class="modal" hidden>
        <form id="searchModalForm"><input type="search" id="searchModalInput"></form>
        <button type="button" id="searchAdvToggle" aria-expanded="false">詳細</button>
        <a id="searchExternalLink" href="https://search.yabu.me/">search.yabu.me ↗</a>
        <div id="searchAdvPanel" hidden>
          <input id="searchAdvExclude"><input id="searchAdvTag">
          <input type="date" id="searchAdvSince"><input type="date" id="searchAdvUntil">
          <input type="number" id="searchAdvLikes">
          <input type="checkbox" id="searchAdvImage"><input type="checkbox" id="searchAdvVideo">
          <input type="checkbox" id="searchAdvUrl"><input type="checkbox" id="searchAdvNoBot">
          <button type="button" id="searchAdvClear">クリア</button>
        </div>
        <div id="searchModalStatus"></div><div id="searchModalResults"></div>
        <button type="button" id="searchModalClose">✕</button>
      </div>`;
    setupSearchModal({ state: { profiles: new Map() }, nip19: {}, getSettings: () => ({}), settingsManager: null, reactToEvent: () => {}, replyToEvent: () => {}, repostEvent: () => {} });
  });
  it('toggle opens panel and external link follows query', () => {
    const toggle = document.getElementById('searchAdvToggle');
    toggle.click();
    expect(document.getElementById('searchAdvPanel').hidden).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const input = document.getElementById('searchModalInput');
    input.value = '猫'; input.dispatchEvent(new Event('input'));
    const img = document.getElementById('searchAdvImage');
    img.checked = true; img.dispatchEvent(new Event('change'));
    expect(document.getElementById('searchExternalLink').href)
      .toBe('https://search.yabu.me/#q=' + encodeURIComponent('猫 has:image'));
    document.getElementById('searchAdvClear').click();
    expect(img.checked).toBe(false);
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
    // 再度 ON → 探し直して購読、閉じると切断＋スイッチ OFF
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
    expect(toggle.checked).toBe(false);
  });

  it('switch is disabled and turned off when sort is not newest', async () => {
    openSearchModal();
    const toggle = document.getElementById('searchLiveToggle');
    expect(toggle.disabled).toBe(false);
    toggle.checked = true;
    document.querySelector('[data-sort="top"]').click();
    expect(toggle.disabled).toBe(true);
    expect(toggle.checked).toBe(false);
    document.querySelector('[data-sort="newest"]').click();
    expect(toggle.disabled).toBe(false);
    closeSearchModal();
  });
});
