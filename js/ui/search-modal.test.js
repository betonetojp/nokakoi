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
  searchArgus,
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
