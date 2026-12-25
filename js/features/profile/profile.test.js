// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../core/relay.js', () => ({
  profileIndexerRelays: ['wss://profile.example', 'wss://profile2.example']
}));
vi.mock('../../utils/utils.js', () => ({
  truncateName: vi.fn((value) => value),
  escapeHtml: vi.fn((value) => value),
  replaceBadgeEmoji: vi.fn((value) => value)
}));
vi.mock('../../core/nostr-compat.js', () => ({
  getNip19: vi.fn(() => ({ npubEncode: vi.fn((pk) => pk) }))
}));
vi.mock('../../ui/renderers/render-helpers.js', () => ({
  evaluateMuteState: vi.fn(),
  applyMutedToneToEvent: vi.fn(),
  updateEventMuteDom: vi.fn()
}));

import { updateAvatarDom, updateNameDom, updateZapButtonDom, getProfileLightningAddress, loadProfile, renderProfileEmojiText, renderDisplayNameHtml, displayName, displayNameWithUsername, isPetnameDisplayEnabled } from './profile.js';

describe('updateAvatarDom and updateNameDom', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
  });

  it('inserts avatar image into .event-name when none exists', () => {
    document.body.innerHTML = `
      <div class="event" data-kind="1" data-pubkey="pk1">
        <div class="event-name">
          <div class="event-name-text">
            <div class="event-name-primary">
              <span class="name" data-pubkey="pk1">User 1</span>
            </div>
          </div>
        </div>
      </div>
    `;

    const state = {
      profiles: new Map([
        ['pk1', { name: 'User 1', picture: 'https://example.com/pic.png', loaded: true }]
      ])
    };

    updateAvatarDom(state, 'pk1');

    const avatar = document.querySelector('.event-name .avatar');
    expect(avatar).not.toBeNull();
    expect(avatar.tagName).toBe('IMG');
    expect(avatar.src).toBe('https://example.com/pic.png');
    expect(avatar.loading).toBe('lazy');
  });

  it('updates existing avatar image src and unhides it', () => {
    document.body.innerHTML = `
      <div class="event" data-kind="1" data-pubkey="pk1">
        <div class="event-name">
          <img src="https://example.com/old.png" alt="avatar" class="avatar d-none">
          <div class="event-name-text">
            <div class="event-name-primary">
              <span class="name" data-pubkey="pk1">User 1</span>
            </div>
          </div>
        </div>
      </div>
    `;

    const state = {
      profiles: new Map([
        ['pk1', { name: 'User 1', picture: 'https://example.com/new.png', loaded: true }]
      ])
    };

    updateAvatarDom(state, 'pk1');

    const avatar = document.querySelector('.event-name .avatar');
    expect(avatar.src).toBe('https://example.com/new.png');
    expect(avatar.classList.contains('d-none')).toBe(false);
  });

  it('skips kind 20000 events', () => {
    document.body.innerHTML = `
      <div class="event" data-kind="20000" data-pubkey="pk1">
        <div class="event-name">
          <div class="event-name-text">
            <div class="event-name-primary">
              <span class="name" data-pubkey="pk1">#1234</span>
            </div>
          </div>
        </div>
      </div>
    `;

    const state = {
      profiles: new Map([
        ['pk1', { name: 'User 1', picture: 'https://example.com/pic.png', loaded: true }]
      ])
    };

    updateAvatarDom(state, 'pk1');

    const avatar = document.querySelector('.event-name .avatar');
    expect(avatar).toBeNull();
  });

  it('does not insert avatar when showAvatars is false in settings', () => {
    localStorage.setItem('appSettings', JSON.stringify({ showAvatars: false }));

    document.body.innerHTML = `
      <div class="event" data-kind="1" data-pubkey="pk1">
        <div class="event-name">
          <div class="event-name-text">
            <div class="event-name-primary">
              <span class="name" data-pubkey="pk1">User 1</span>
            </div>
          </div>
        </div>
      </div>
    `;

    const state = {
      profiles: new Map([
        ['pk1', { name: 'User 1', picture: 'https://example.com/pic.png', loaded: true }]
      ])
    };

    updateAvatarDom(state, 'pk1');

    const avatar = document.querySelector('.event-name .avatar');
    expect(avatar).toBeNull();
  });

  it('updateNameDom triggers updateAvatarDom', () => {
    document.body.innerHTML = `
      <div class="event" data-kind="1" data-pubkey="pk1">
        <div class="event-name">
          <div class="event-name-text">
            <div class="event-name-primary">
              <span class="name" data-pubkey="pk1">npub1...</span>
            </div>
          </div>
        </div>
      </div>
    `;

    const state = {
      profiles: new Map([
        ['pk1', { display_name: 'Alice', picture: 'https://example.com/alice.png', loaded: true }]
      ])
    };

    updateNameDom(state, 'pk1', { npubEncode: (pk) => pk });

    const nameSpan = document.querySelector('.name');
    expect(nameSpan.textContent).toBe('Alice');

    const avatar = document.querySelector('.event-name .avatar');
    expect(avatar).not.toBeNull();
    expect(avatar.src).toBe('https://example.com/alice.png');
  });

  it('updateNameDom updates .reply-to-author and .event-quote-label elements with fetched name', () => {
    document.body.innerHTML = `
      <div class="event" data-kind="6" data-pubkey="reposter">
        <div class="reply-to repost">
          <span class="reply-to-author" data-pubkey="pk_author"><span>npub1... をリポスト</span></span>
        </div>
      </div>
      <div class="event" data-kind="1" data-pubkey="quoter">
        <div class="event-quote">
          <span class="event-quote-label" data-pubkey="pk_author">npub1... を引用</span>
        </div>
      </div>
      <div class="event" data-kind="1" data-pubkey="article_quoter">
        <div class="event-quote article-quote">
          <span class="event-quote-label" data-pubkey="pk_author">記事 by npub1...</span>
        </div>
      </div>
      <div class="event" data-kind="1" data-pubkey="song_quoter">
        <div class="event-quote sfx-song-quote">
          <span class="event-quote-label" data-pubkey="pk_author">sfx-song by npub1...</span>
        </div>
      </div>
      <div class="event" data-kind="1" data-pubkey="pack_quoter">
        <div class="event-quote sfx-pack-quote">
          <span class="event-quote-label" data-pubkey="pk_author">sfx-pack by npub1...</span>
        </div>
      </div>
    `;

    const state = {
      profiles: new Map([
        ['pk_author', { display_name: 'Bob', loaded: true }]
      ])
    };

    updateNameDom(state, 'pk_author', { npubEncode: (pk) => pk });

    const repostAuthor = document.querySelector('.reply-to-author[data-pubkey="pk_author"]');
    expect(repostAuthor.textContent).toContain('Bob');

    const quoteLabel = document.querySelector('.event-quote:not(.article-quote) .event-quote-label[data-pubkey="pk_author"]');
    expect(quoteLabel.textContent).toContain('Bob');

    const articleQuoteLabel = document.querySelector('.article-quote .event-quote-label[data-pubkey="pk_author"]');
    expect(articleQuoteLabel.textContent).toContain('Bob');

    const songQuoteLabel = document.querySelector('.sfx-song-quote .event-quote-label[data-pubkey="pk_author"]');
    expect(songQuoteLabel.textContent).toContain('sfx-song');
    expect(songQuoteLabel.textContent).toContain('Bob');

    const packQuoteLabel = document.querySelector('.sfx-pack-quote .event-quote-label[data-pubkey="pk_author"]');
    expect(packQuoteLabel.textContent).toContain('sfx-pack');
    expect(packQuoteLabel.textContent).toContain('Bob');
  });

  it('updateNameDom preserves .profile-reaction label distinct from regular .reaction label', () => {
    document.body.innerHTML = `
      <div class="event" data-kind="7" data-pubkey="reactor1">
        <div class="reply-to reaction profile-reaction">
          <span class="reply-marker">🤙</span>
          <span class="reply-to-author" data-pubkey="pk_target"><span>npub1... のプロフィールにリアクション</span></span>
        </div>
      </div>
      <div class="event" data-kind="7" data-pubkey="reactor2">
        <div class="reply-to reaction">
          <span class="reply-marker">⭐</span>
          <span class="reply-to-author" data-pubkey="pk_target"><span>npub1... にリアクション</span></span>
        </div>
      </div>
    `;

    const state = {
      profiles: new Map([
        ['pk_target', { display_name: 'Alice', loaded: true }]
      ])
    };

    updateNameDom(state, 'pk_target', { npubEncode: (pk) => pk });

    const profileReactionAuthor = document.querySelector('.reply-to.profile-reaction .reply-to-author[data-pubkey="pk_target"]');
    expect(profileReactionAuthor.textContent).toBe('Alice のプロフィールにリアクション');

    const regularReactionAuthor = document.querySelector('.reply-to.reaction:not(.profile-reaction) .reply-to-author[data-pubkey="pk_target"]');
    expect(regularReactionAuthor.textContent).toBe('Alice にリアクション');
  });

  it('updateNameDom preserves .yo-reaction label distinct from .profile-reaction label', () => {
    document.body.innerHTML = `
      <div class="event" data-kind="7" data-pubkey="sender1">
        <div class="reply-to reaction profile-reaction yo-reaction">
          <span class="reply-marker">:yo:</span>
          <span class="reply-to-author" data-pubkey="pk_yo_target"><span>npub1... に Yo!</span></span>
        </div>
      </div>
      <div class="event" data-kind="7" data-pubkey="sender2">
        <div class="reply-to reaction profile-reaction">
          <span class="reply-marker">🤙</span>
          <span class="reply-to-author" data-pubkey="pk_yo_target"><span>npub1... のプロフィールにリアクション</span></span>
        </div>
      </div>
    `;

    const state = {
      profiles: new Map([
        ['pk_yo_target', { display_name: 'Carol', loaded: true }]
      ])
    };

    updateNameDom(state, 'pk_yo_target', { npubEncode: (pk) => pk });

    const yoAuthor = document.querySelector('.reply-to.yo-reaction .reply-to-author[data-pubkey="pk_yo_target"]');
    expect(yoAuthor.textContent).toBe('Carol に Yo!');

    const profileReactionAuthor = document.querySelector('.reply-to.profile-reaction:not(.yo-reaction) .reply-to-author[data-pubkey="pk_yo_target"]');
    expect(profileReactionAuthor.textContent).toBe('Carol のプロフィールにリアクション');
  });
});

describe('getProfileLightningAddress', () => {
  it('trims lud16 and ignores empty strings', () => {
    expect(getProfileLightningAddress({ lud16: '  a@b.com  ' })).toBe('a@b.com');
    expect(getProfileLightningAddress({ lud16: '  ', lud06: 'lnurl1abc' })).toBe('lnurl1abc');
    expect(getProfileLightningAddress({ lud16: '', lud06: '' })).toBe('');
    expect(getProfileLightningAddress(null)).toBe('');
  });
});

describe('updateZapButtonDom', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('shows zap button only on posts authored by the pubkey with lightning', () => {
    document.body.innerHTML = `
      <div class="event" data-kind="1" data-pubkey="alice">
        <div class="event-top-row">
          <span class="name" data-pubkey="alice">Alice</span>
          <button class="btn-zap d-none"></button>
        </div>
        <div class="content">
          <a class="nostr-link nostr-npub name" data-pubkey="bob">@bob</a>
        </div>
      </div>
      <div class="event" data-kind="1" data-pubkey="bob">
        <div class="event-top-row">
          <span class="name" data-pubkey="bob">Bob</span>
          <button class="btn-zap d-none"></button>
        </div>
      </div>
    `;

    const state = {
      profiles: new Map([
        ['alice', { name: 'Alice', loaded: true }],
        ['bob', { name: 'Bob', lud16: 'bob@coinos.io', loaded: true }]
      ])
    };

    updateZapButtonDom(state, 'bob');

    expect(document.querySelector('.event[data-pubkey="alice"] .btn-zap').classList.contains('d-none')).toBe(true);
    expect(document.querySelector('.event[data-pubkey="bob"] .btn-zap').classList.contains('d-none')).toBe(false);
  });

  it('shows zap buttons without NWC when the author has a lightning address', () => {
    document.body.innerHTML = `
      <div class="event" data-kind="1" data-pubkey="bob">
        <div class="event-top-row">
          <button class="btn-zap d-none"></button>
        </div>
      </div>
    `;
    const state = {
      profiles: new Map([
        ['bob', { name: 'Bob', lud16: 'bob@coinos.io', loaded: true }]
      ])
    };
    updateZapButtonDom(state, 'bob');
    expect(document.querySelector('.btn-zap').classList.contains('d-none')).toBe(false);
  });
});

describe('profile cache optimization', () => {
  it('sanitizeProfileForCache strips heavy fields like about and banner', async () => {
    const { sanitizeProfileForCache } = await import('./profile.js');
    const heavyProfile = {
      name: 'alice',
      display_name: 'Alice',
      picture: 'https://example.com/pic.png',
      nip05: 'alice@example.com',
      lud16: 'alice@coinos.io',
      about: 'A'.repeat(50000), // Huge about string
      banner: 'https://example.com/huge-banner.jpg',
      extraField: 'should be stripped'
    };

    const sanitized = sanitizeProfileForCache(heavyProfile, 123456789);
    expect(sanitized).toEqual({
      name: 'alice',
      display_name: 'Alice',
      picture: 'https://example.com/pic.png',
      nip05: 'alice@example.com',
      lud16: 'alice@coinos.io',
      cachedAt: 123456789
    });
    expect(sanitized.about).toBeUndefined();
    expect(sanitized.banner).toBeUndefined();
    expect(sanitized.extraField).toBeUndefined();
  });

  it('saveProfilesBatchToCache and flushProfilesCacheToStorage write sanitized data to localStorage', async () => {
    const { saveProfilesBatchToCache, flushProfilesCacheToStorage } = await import('./profile.js');
    localStorage.clear();

    saveProfilesBatchToCache([
      {
        pubkey: 'pk_heavy_user',
        profile: {
          name: 'HeavyUser',
          about: 'Huge about text '.repeat(1000),
          picture: 'https://example.com/p.jpg'
        }
      }
    ]);

    // Flush immediately to test storage content
    flushProfilesCacheToStorage();

    const stored = JSON.parse(localStorage.getItem('nostr_profiles_cache') || '{}');
    expect(stored.pk_heavy_user).toBeDefined();
    expect(stored.pk_heavy_user.name).toBe('HeavyUser');
    expect(stored.pk_heavy_user.picture).toBe('https://example.com/p.jpg');
    expect(stored.pk_heavy_user.about).toBeUndefined();
  });

  it('updates open #profileModal, #replyContextContent .reply-author, and channel creator avatar dynamically', () => {
    const pkUpper = 'ABCDEF123456';
    const pkLower = pkUpper.toLowerCase();
    document.body.innerHTML = `
      <div id="profileModal" data-pubkey="${pkUpper}">
        <div id="profileDisplayName">Unknown</div>
        <div id="profileUsername" class="d-none"></div>
        <img id="profilePicture" class="d-none">
      </div>
      <div id="replyContextContent">
        <span class="reply-author" data-pubkey="${pkLower}">npub1...</span>: hello
      </div>
      <div class="channel-info-creator-row" data-pubkey="${pkLower}">
        <div class="channel-info-creator-avatar">👤</div>
      </div>
    `;

    const state = {
      profiles: new Map([
        [pkLower, { display_name: 'Alice Wonder', name: 'alice', picture: 'https://example.com/alice.png', loaded: true }]
      ]),
      followPetnames: new Map()
    };

    updateNameDom(state, pkUpper, {});

    expect(document.getElementById('profileDisplayName').textContent).toBe('Alice Wonder');
    expect(document.getElementById('profileUsername').textContent).toBe('@alice');
    expect(document.getElementById('profileUsername').classList.contains('d-none')).toBe(false);
    expect(document.getElementById('profilePicture').src).toBe('https://example.com/alice.png');
    expect(document.getElementById('profilePicture').classList.contains('d-none')).toBe(false);
    expect(document.querySelector('#replyContextContent .reply-author').textContent).toBe('Alice Wonder');
    const creatorAvatar = document.querySelector('.channel-info-creator-avatar');
    expect(creatorAvatar.tagName).toBe('IMG');
    expect(creatorAvatar.src).toBe('https://example.com/alice.png');
  });

  it('stores _tags and created_at in loadProfile and breaks created_at ties by smallest id (NIP-01)', async () => {
    const pk = 'c'.repeat(64);
    const state = {
      profiles: new Map(),
      pool: {
        querySync: vi.fn(async () => ([
          { id: 'bbbb', kind: 0, pubkey: pk, created_at: 200, tags: [['t', 'second']], content: JSON.stringify({ name: 'Second' }) },
          { id: 'aaaa', kind: 0, pubkey: pk, created_at: 200, tags: [['emoji', 'hi', 'https://example.com/hi.png']], content: JSON.stringify({ name: 'First :hi:' }) }
        ]))
      }
    };

    const loaded = await loadProfile(state, pk);
    expect(loaded.name).toBe('First :hi:');
    expect(loaded.created_at).toBe(200);
    expect(loaded._tags).toEqual([['emoji', 'hi', 'https://example.com/hi.png']]);

    const html = renderProfileEmojiText('Hello :hi:', loaded._tags);
    expect(html).toContain('<img class="custom-emoji profile-inline-emoji" src="https://example.com/hi.png"');
    localStorage.setItem('showCustomEmoji', '0');
    expect(renderProfileEmojiText('Hello :hi:', loaded._tags)).toBe('Hello :hi:');
  });

  it('renderDisplayNameHtml renders kind:0 emoji tags in display names, with text fallback', () => {
    localStorage.removeItem('showCustomEmoji');
    const pk = 'd'.repeat(64);
    const state = {
      profiles: new Map([
        [pk, { display_name: 'べったん:uro:', loaded: true, _tags: [['emoji', 'uro', 'https://nokakoi.com/media/urocoin.png']] }]
      ])
    };
    const html = renderDisplayNameHtml(state, pk, 'べったん:uro:');
    expect(html).toContain('べったん<img class="custom-emoji profile-inline-emoji" src="https://nokakoi.com/media/urocoin.png"');
    // emojiタグが無い人はテキストのまま
    expect(renderDisplayNameHtml(state, 'e'.repeat(64), 'べったん:uro:')).toBe('べったん:uro:');
    // URL不正（javascript:）はテキストのまま
    const badState = {
      profiles: new Map([
        [pk, { display_name: 'x:uro:', loaded: true, _tags: [['emoji', 'uro', 'javascript:alert(1)']] }]
      ])
    };
    expect(renderDisplayNameHtml(badState, pk, 'x:uro:')).toBe('x:uro:');
    // petname は絵文字化しない
    expect(renderDisplayNameHtml(state, pk, '\u200B📛べったん:uro:')).toBe('\u200B📛べったん:uro:');
  });

  it('updateNameDom renders custom emoji in .name, .username, reply-to-author and quote label', () => {
    localStorage.removeItem('showCustomEmoji');
    document.body.innerHTML = `
      <div class="event" data-kind="1" data-pubkey="pk_emoji">
        <span class="name" data-pubkey="pk_emoji">npub1...</span>
        <div class="reply-to">
          <span class="reply-to-author" data-pubkey="pk_emoji"><span>npub1... に返信</span></span>
        </div>
        <div class="event-quote">
          <span class="event-quote-label" data-pubkey="pk_emoji">npub1... を引用</span>
        </div>
      </div>
    `;
    const state = {
      profiles: new Map([
        ['pk_emoji', {
          display_name: 'べったん:uro:',
          name: 'betoneto:uro:',
          loaded: true,
          _tags: [['emoji', 'uro', 'https://nokakoi.com/media/urocoin.png']]
        }]
      ]),
      followPetnames: new Map()
    };

    updateNameDom(state, 'pk_emoji', { npubEncode: (pk) => pk });

    const nameImg = document.querySelector('.name[data-pubkey="pk_emoji"] img.profile-inline-emoji');
    expect(nameImg).not.toBeNull();
    expect(nameImg.src).toBe('https://nokakoi.com/media/urocoin.png');
    expect(document.querySelector('.username img.profile-inline-emoji')).not.toBeNull();
    expect(document.querySelector('.reply-to-author img.profile-inline-emoji')).not.toBeNull();
    expect(document.querySelector('.event-quote-label img.profile-inline-emoji')).not.toBeNull();
  });

  it('petname display setting: on by default, off shows the real display name everywhere', () => {
    localStorage.removeItem('showCustomEmoji');
    document.body.innerHTML = `
      <div class="event" data-kind="1" data-pubkey="pk_pet">
        <span class="name" data-pubkey="pk_pet">npub1...</span>
        <div class="reply-to">
          <span class="reply-to-author" data-pubkey="pk_pet"><span>npub1... に返信</span></span>
        </div>
      </div>
    `;
    const state = {
      profiles: new Map([
        ['pk_pet', {
          display_name: 'べったん:uro:',
          name: 'betoneto',
          loaded: true,
          _tags: [['emoji', 'uro', 'https://nokakoi.com/media/urocoin.png']]
        }]
      ]),
      followPetnames: new Map([['pk_pet', 'ぺっと']])
    };
    const nip19 = { npubEncode: (pk) => pk };

    // 既定（未設定）はオン＝現状維持
    localStorage.removeItem('appSettings');
    expect(isPetnameDisplayEnabled()).toBe(true);
    expect(displayName(state, 'pk_pet', nip19)).toBe('\u200B📛ぺっと');
    expect(displayNameWithUsername(state, 'pk_pet', nip19, { noTruncate: true }).main).toBe('\u200B📛ぺっと');

    // オフでは本来の表示名（カスタム絵文字描画込み）
    localStorage.setItem('appSettings', JSON.stringify({ showPetnames: false }));
    try {
      expect(isPetnameDisplayEnabled()).toBe(false);
      expect(displayName(state, 'pk_pet', nip19)).toBe('べったん:uro:');
      const names = displayNameWithUsername(state, 'pk_pet', nip19, { noTruncate: true });
      expect(names.main).toBe('べったん:uro:');
      expect(names.sub).toBe('betoneto');

      updateNameDom(state, 'pk_pet', nip19);
      const nameEl = document.querySelector('.name[data-pubkey="pk_pet"]');
      expect(nameEl.textContent).toContain('べったん');
      expect(nameEl.textContent).not.toContain('ぺっと');
      expect(nameEl.querySelector('img.profile-inline-emoji')).not.toBeNull();
      const replyAuthor = document.querySelector('.reply-to-author[data-pubkey="pk_pet"]');
      expect(replyAuthor.textContent).not.toContain('ぺっと');
      expect(replyAuthor.querySelector('img.profile-inline-emoji')).not.toBeNull();
    } finally {
      localStorage.removeItem('appSettings');
    }
  });

  it('supports + in emoji shortcodes and truncates display names without splitting shortcodes', async () => {
    const { truncateNameWithEmoji } = await import('./profile.js');
    localStorage.removeItem('showCustomEmoji');
    const tags = [
      ['emoji', 'betamyu', 'https://example.com/betamyu.png'],
      ['emoji', '+1', 'https://example.com/plus1.png']
    ];
    expect(truncateNameWithEmoji('べったん:betamyu:', tags)).toBe('べったん:betamyu:');
    expect(truncateNameWithEmoji('べったん:+1:', tags)).toBe('べったん:+1:');
    expect(renderProfileEmojiText('good:+1:', tags)).toContain('src="https://example.com/plus1.png"');

    const state = {
      profiles: new Map([
        ['pk_plus', {
          display_name: 'べったん:+1:',
          name: 'bettan',
          loaded: true,
          _tags: tags
        }]
      ]),
      followPetnames: new Map()
    };
    const names = displayNameWithUsername(state, 'pk_plus', { npubEncode: (pk) => pk });
    expect(names.main).toBe('べったん:+1:');
  });
});

