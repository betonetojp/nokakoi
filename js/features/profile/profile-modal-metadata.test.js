// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  linkifyText: vi.fn((s) => s),
  fitCustomEmoji: vi.fn(),
  updateNostrNoteLinks: vi.fn(),
  showJsonModal: vi.fn(),
  verifyNip05: vi.fn(async () => ({ valid: true }))
}));

vi.mock('../../core/relay.js', () => ({
  subOnce: vi.fn(() => vi.fn()),
  getReadRelays: vi.fn((relays) => Array.isArray(relays) ? relays : []),
  relayConnect: vi.fn(),
  profileIndexerRelays: []
}));

vi.mock('../../ui/renderer.js', () => ({
  renderEvent: vi.fn(() => document.createElement('div'))
}));

vi.mock('../../utils/i18n.js', () => ({
  t: (k, params) => {
    if (k === 'profile.relays_count' && params && params.n !== undefined) {
      return `profile.relays_count (${params.n})`;
    }
    if (params && typeof params === 'object') {
      return Object.entries(params).reduce((acc, [key, val]) => acc.replace(`{${key}}`, String(val)), k);
    }
    return k;
  },
  applyTranslations: vi.fn()
}));

vi.mock('../../utils/url-parser.js', () => ({
  setupMediaLinkHandlers: vi.fn(),
  linkifyText: mocks.linkifyText,
  fitCustomEmoji: mocks.fitCustomEmoji,
  updateNostrNoteLinks: mocks.updateNostrNoteLinks
}));

vi.mock('../../ui/modals/json-modal.js', () => ({
  showJsonModal: mocks.showJsonModal
}));

vi.mock('../../core/nip05-verifier.js', () => ({
  verifyNip05: mocks.verifyNip05
}));

vi.mock('./follow-editor.js', () => ({
  updateFollowButtonState: vi.fn(),
  toggleFollowUser: vi.fn()
}));

vi.mock('../mute/mute-editor.js', () => ({
  updateMuteButtonState: vi.fn(),
  toggleMuteUser: vi.fn()
}));

import {
  formatProfileBirthday,
  parseNip39IdentityTag,
  parseNip65RelayList,
  showProfileModal,
  cleanupProfileModalUnsubs
} from './profile-modal.js';

function flush() {
  return new Promise((resolve) => setTimeout(resolve, 10));
}

describe('profile-modal NIP pure helpers', () => {
  it('formats NIP-24 birthday objects and ignores invalid values', () => {
    expect(formatProfileBirthday({ year: 1995, month: 4, day: 7 })).toBe('1995/04/07');
    expect(formatProfileBirthday({ month: 12, day: 25 })).toBe('12/25');
    expect(formatProfileBirthday({ year: 2000, month: 3 })).toBe('2000/03');
    expect(formatProfileBirthday({ year: 1990 })).toBe('1990');
    expect(formatProfileBirthday({ month: 5 })).toBe('05');
    expect(formatProfileBirthday({ day: 15 })).toBe('');
    expect(formatProfileBirthday({ month: 13 })).toBe('');
    expect(formatProfileBirthday(null)).toBe('');
  });

  it('parses NIP-39 identity tags with safe URLs and rejects unsafe inputs', () => {
    expect(parseNip39IdentityTag(['i', 'github:alice', 'gist123'])).toEqual({
      platform: 'github',
      identity: 'alice',
      proof: 'gist123',
      profileUrl: 'https://github.com/alice',
      proofUrl: 'https://gist.github.com/alice/gist123'
    });
    expect(parseNip39IdentityTag(['i', 'twitter:alice_jp', '999'])).toEqual({
      platform: 'twitter',
      identity: 'alice_jp',
      proof: '999',
      profileUrl: 'https://x.com/alice_jp',
      proofUrl: 'https://x.com/alice_jp/status/999'
    });
    expect(parseNip39IdentityTag(['i', 'mastodon:example.social/@alice', '12345'])).toEqual({
      platform: 'mastodon',
      identity: 'example.social/@alice',
      proof: '12345',
      profileUrl: 'https://example.social/@alice',
      proofUrl: 'https://example.social/@alice/12345'
    });
    expect(parseNip39IdentityTag(['i', 'mastodon:javascript:alert(1)', '1'])).toEqual({
      platform: 'mastodon',
      identity: 'javascript:alert(1)',
      proof: '1',
      profileUrl: '',
      proofUrl: ''
    });
    expect(parseNip39IdentityTag(['i', 'bluesky:alice.bsky.social', 'abc'])).toEqual({
      platform: 'bluesky',
      identity: 'alice.bsky.social',
      proof: 'abc',
      profileUrl: 'https://bsky.app/profile/alice.bsky.social',
      proofUrl: 'https://bsky.app/profile/alice.bsky.social/post/abc'
    });
    expect(parseNip39IdentityTag(['i', 'telegram:12345', 'chan/42']).proofUrl).toBe('https://t.me/chan/42');
    expect(parseNip39IdentityTag(['i', 'discord:alice', '1/2/3']).proofUrl).toBe('https://discord.com/channels/1/2/3');
    expect(parseNip39IdentityTag(['i', 'custom:user', 'proof'])).toEqual({
      platform: 'custom',
      identity: 'user',
      proof: 'proof',
      profileUrl: '',
      proofUrl: ''
    });
    expect(parseNip39IdentityTag(['i', 'invalid'])).toBeNull();
  });

  it('parses and deduplicates NIP-65 kind:10002 relay lists', () => {
    const parsed = parseNip65RelayList({
      kind: 10002,
      tags: [
        ['r', 'wss://both.example'],
        ['r', 'wss://read.example/', 'read'],
        ['r', 'wss://read.example', 'write'],
        ['r', 'wss://write.example/', 'write'],
        ['r', 'https://invalid.example'],
        ['r', 'wss://ignored.example', 'unknown']
      ]
    });
    expect(parsed).toEqual([
      { url: 'wss://both.example', read: true, write: true },
      { url: 'wss://read.example/', read: true, write: true },
      { url: 'wss://write.example/', read: false, write: true }
    ]);
  });
});

describe('showProfileModal NIP-24/30/38/39/65 rendering and lazy relays', () => {
  const pk = 'a'.repeat(64);

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    document.body.innerHTML = `
      <div id="profileModal" hidden>
        <button id="profileClose" type="button"></button>
        <div id="profileContent">
          <div id="profileBannerContainer" class="d-none">
            <img id="profileBanner" class="d-none" src="">
          </div>
          <div class="profile-info-row">
            <img id="profilePicture" class="d-none">
            <div class="profile-info-text">
              <div id="profileDisplayName"></div>
              <div id="profileUsername"></div>
              <div id="profileNpub"></div>
              <div id="profileUserStatus" class="d-none"></div>
            </div>
          </div>
          <div class="profile-action-group"></div>
          <div id="profileScrollArea">
            <details id="profileAboutDetails" class="d-none">
              <div id="profileAbout"></div>
            </details>
            <details id="profileMetadataDetails" class="d-none">
              <div id="profileMetadata"></div>
            </details>
            <details id="profileRelaysDetails">
              <summary><span id="profileRelaysSummary">profile.relays</span></summary>
              <div id="profileRelays"></div>
            </details>
            <div id="profileStats"></div>
            <div id="profileEvents"></div>
          </div>
        </div>
      </div>
    `;
  });

  afterEach(async () => {
    cleanupProfileModalUnsubs();
    await flush();
  });

  it('renders bot badge, birthday, NIP-30 emojis, NIP-39 i tags, r/t tags, music status, and hides bot:false/username', async () => {
    const emojiTags = [
      ['emoji', 'cat', 'https://example.com/cat.png'],
      ['i', 'github:alice', 'gist1'],
      ['r', 'https://alice.example/'],
      ['r', 'https://blog.example/'],
      ['t', 'nostr'],
      ['t', 'Nostr'],
      ['t', 'coffee']
    ];
    const state = {
      pubkey: pk,
      relays: ['wss://relay.example'],
      profiles: new Map([[pk, {
        display_name: 'Alice :cat:',
        name: 'alice_name :cat:',
        username: 'deprecated_username',
        about: 'Hi :cat:',
        website: 'https://alice.example',
        bot: true,
        birthday: { month: 5, day: 12 },
        nip05: 'alice@example.com',
        _tags: emojiTags,
        created_at: 100
      }]]),
      userStatuses: new Map([[pk, { content: 'Now Playing - Song' }]]),
      pool: {
        get: vi.fn(async () => null),
        querySync: vi.fn(async () => [])
      }
    };

    showProfileModal(state, pk, null, {}, null);
    await flush();

    expect(document.querySelector('#profileDisplayName .profile-bot-badge')).not.toBeNull();
    expect(document.querySelector('#profileDisplayName img[src="https://example.com/cat.png"]')).not.toBeNull();
    expect(document.querySelector('#profileUsername img[src="https://example.com/cat.png"]')).not.toBeNull();
    expect(document.getElementById('profileUserStatus').textContent).toBe('♫ Now Playing - Song');
    expect(document.getElementById('profileUserStatus').classList.contains('d-none')).toBe(false);

    expect(mocks.linkifyText).toHaveBeenCalledWith('Hi :cat:', emojiTags, { inlineMedia: false });
    await vi.waitFor(() => {
      expect(mocks.updateNostrNoteLinks).toHaveBeenCalled();
    });

    const metaText = document.getElementById('profileMetadata').textContent;
    expect(metaText).toContain('05/12');
    expect(metaText).toContain('github:');
    expect(metaText).toContain('alice');
    expect(metaText).toContain('https://blog.example/');
    expect(metaText).toContain('#nostr');
    expect(metaText).toContain('#coffee');
    expect(metaText).not.toContain('deprecated_username');
    expect(metaText).not.toContain('bot:');
    expect(document.querySelectorAll('#profileMetadata .profile-links-list a')).toHaveLength(1);
    expect(document.querySelectorAll('#profileMetadata .profile-tag-chip')).toHaveLength(2);

    // bot: false hides both badge and metadata row
    state.profiles.set(pk, { name: 'human', bot: false, _tags: [] });
    showProfileModal(state, pk, null, {}, null);
    await flush();
    expect(document.querySelector('#profileDisplayName .profile-bot-badge')).toBeNull();
    expect(document.getElementById('profileMetadata').textContent).not.toContain('bot');
  });

  it('refreshes UI from fetched latest kind:0 and reuses event for k:0 JSON modal', async () => {
    const latestKind0 = {
      id: '1'.repeat(64),
      kind: 0,
      pubkey: pk,
      created_at: 1700000000,
      tags: [['t', 'art']],
      content: JSON.stringify({
        display_name: 'Alice Updated',
        name: 'alice',
        about: 'Fresh bio',
        birthday: { year: 1999, month: 1, day: 2 }
      })
    };
    const state = {
      pubkey: pk,
      relays: ['wss://relay.example'],
      profiles: new Map([[pk, { display_name: 'Alice Cached', fromCache: true }]]),
      pool: {
        get: vi.fn(async () => null),
        querySync: vi.fn(async (_relays, filters) => {
          if (filters.kinds.includes(0)) return [latestKind0];
          return [];
        })
      }
    };

    showProfileModal(state, pk, null, {}, null);
    await vi.waitFor(() => {
      expect(document.getElementById('profileAbout').textContent).toBe('Fresh bio');
    });
    expect(document.getElementById('profileDisplayName').textContent).toContain('Alice Updated');
    expect(document.getElementById('profileMetadata').textContent).toContain('1999/01/02');
    expect(document.getElementById('profileMetadata').textContent).toContain('#art');

    const k0Btn = document.querySelector('#profileStats .btn-json');
    const callsBefore = state.pool.querySync.mock.calls.length;
    await k0Btn.onclick();
    expect(mocks.showJsonModal).toHaveBeenCalledWith(latestKind0);
    expect(state.pool.querySync.mock.calls.length).toBe(callsBefore);
  });

  it('lazy-loads NIP-65 kind:10002 relays only when the accordion is opened', async () => {
    const relayEv = {
      id: '2'.repeat(64),
      kind: 10002,
      pubkey: pk,
      created_at: 200,
      tags: [
        ['r', 'wss://both.example'],
        ['r', 'wss://r-only.example', 'read'],
        ['r', 'wss://w-only.example', 'write']
      ]
    };
    const querySync = vi.fn(async (_relays, filters) => {
      if (filters.kinds.includes(10002)) return [relayEv];
      return [];
    });
    const state = {
      pubkey: pk,
      relays: ['wss://relay.example'],
      profiles: new Map([[pk, { name: 'alice' }]]),
      pool: { get: vi.fn(async () => null), querySync }
    };

    showProfileModal(state, pk, null, {}, null);
    await flush();
    expect(querySync.mock.calls.some(([, f]) => f.kinds.includes(10002))).toBe(false);

    const details = document.getElementById('profileRelaysDetails');
    details.open = true;
    details.dispatchEvent(new Event('toggle'));

    await vi.waitFor(() => {
      expect(document.querySelectorAll('#profileRelays .profile-relay-item')).toHaveLength(3);
    });
    expect(document.getElementById('profileRelaysSummary').textContent).toContain('3');
    expect(document.getElementById('profileRelays').textContent).toContain('wss://r-only.example');
    expect(document.getElementById('profileRelays').textContent).toContain('wss://w-only.example');

    // Empty kind:10002 case
    querySync.mockResolvedValue([]);
    showProfileModal(state, pk, null, {}, null);
    await flush();
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    await vi.waitFor(() => {
      expect(document.getElementById('profileRelays').textContent).toContain('profile.relays.empty');
    });
  });

  it('copies the Lightning address on click like the npub', async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true
    });

    const state = {
      pubkey: pk,
      relays: ['wss://relay.example'],
      profiles: new Map([[pk, {
        name: 'alice',
        lud16: 'alice@wallet.example',
        _tags: [],
        created_at: 100
      }]]),
      pool: { get: vi.fn(async () => null), querySync: vi.fn(async () => []) }
    };

    showProfileModal(state, pk, null, {}, null);
    await flush();

    const copyable = document.querySelector('#profileMetadata .profile-copyable-value');
    expect(copyable).not.toBeNull();
    expect(copyable.textContent).toContain('alice@wallet.example');
    expect(copyable.title).toBe('profile.copy_lightning');

    copyable.click();
    await flush();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith('alice@wallet.example');
  });

  it('shows ok/restricted/ng relay dots and cancels active probe on cleanupProfileModalUnsubs', async () => {
    const sockets = [];
    const origWebSocket = globalThis.WebSocket;
    class MockWS {
      constructor(url) {
        this.url = url;
        this.readyState = 0;
        this.closed = false;
        this.sent = [];
        sockets.push(this);
      }
      send(data) { this.sent.push(data); }
      close() {
        this.closed = true;
        this.readyState = 3;
        if (this.onclose) this.onclose();
      }
      open() {
        this.readyState = 1;
        if (this.onopen) this.onopen();
      }
      message(msg) {
        if (this.onmessage) this.onmessage({ data: JSON.stringify(msg) });
      }
      fail() {
        if (this.onerror) this.onerror(new Error('fail'));
      }
    }
    globalThis.WebSocket = MockWS;

    try {
      const state = {
        pubkey: pk,
        relays: ['wss://relay.example'],
        profiles: new Map([[pk, { name: 'alice', _tags: [], created_at: 100 }]]),
        pool: {
          get: vi.fn(async () => null),
          querySync: vi.fn(async (_relays, filters) => {
            if (filters && Array.isArray(filters.kinds) && filters.kinds.includes(10002)) {
              return [{
                id: '3'.repeat(64),
                pubkey: pk,
                kind: 10002,
                created_at: 200,
                tags: [
                  ['r', 'wss://ok.example'],
                  ['r', 'wss://restricted.example'],
                  ['r', 'wss://ng.example']
                ]
              }];
            }
            return [];
          })
        }
      };

      showProfileModal(state, pk, null, {}, null);
      await flush();

      const details = document.getElementById('profileRelaysDetails');
      details.open = true;
      details.dispatchEvent(new Event('toggle'));
      await vi.waitFor(() => {
        expect(document.querySelectorAll('#profileRelays .profile-relay-item')).toHaveLength(3);
      });

      const checkBtn = document.querySelector('#profileRelays .btn-relay-check');
      checkBtn.click();
      expect(sockets).toHaveLength(3);

      sockets[0].open();
      sockets[0].message(['EOSE', JSON.parse(sockets[0].sent[0])[1]]);
      sockets[1].open();
      sockets[1].message(['CLOSED', JSON.parse(sockets[1].sent[0])[1], 'auth-required']);
      sockets[2].fail();
      await flush();

      const dots = document.querySelectorAll('#profileRelays .profile-relay-dot');
      expect(dots[0].classList.contains('profile-relay-dot--ok')).toBe(true);
      expect(dots[1].classList.contains('profile-relay-dot--restricted')).toBe(true);
      expect(dots[1].title).toBe('profile.relays.restricted');
      expect(dots[2].classList.contains('profile-relay-dot--ng')).toBe(true);

      // 再チェック中に cleanupProfileModalUnsubs を呼ぶと進行中ソケットが閉じる
      checkBtn.click();
      expect(sockets).toHaveLength(6);
      cleanupProfileModalUnsubs();
      expect(sockets.slice(3).every((ws) => ws.closed)).toBe(true);
    } finally {
      globalThis.WebSocket = origWebSocket;
    }
  });
});
