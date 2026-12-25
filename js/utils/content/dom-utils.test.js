// @vitest-environment jsdom

import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../i18n.js', () => ({
  t: (key, params) => {
    if (params && typeof params === 'object') {
      return Object.entries(params).reduce((acc, [k, v]) => acc.replace(`{${k}}`, v), key === 'quote.label' ? '{author}' : key);
    }
    return key;
  },
  initI18n: () => Promise.resolve(),
  applyTranslations: () => Promise.resolve(),
}));

import { resetAppContextForTests } from '../../core/app-context.js';
import { updateNostrNpubLinks, renderChannelQuote, renderEmojiPackQuote, renderArticleQuote, resolveAndRenderQuote, fitCustomEmoji } from './dom-utils.js';
import { nip19 } from 'nostr-tools';

describe('updateNostrNpubLinks', () => {
  beforeEach(() => {
    delete window.__nostrState;
  });

  it('updates npub link with petname when available', async () => {
    window.__nostrState = {
      profiles: new Map([['pk1', { display_name: 'Alice' }]]),
      followPetnames: new Map([['pk1', 'お気に入り']])
    };

    const container = document.createElement('div');
    container.innerHTML = '<a class="nostr-link nostr-npub name" data-pubkey="pk1">@npub1...</a>';

    await updateNostrNpubLinks(container);

    expect(container.innerHTML).toContain('petname-badge');
    expect(container.innerHTML).toContain('お気に入り');
  });

  it('updates npub link with profile display_name when no petname', async () => {
    window.__nostrState = {
      profiles: new Map([['pk2', { display_name: 'Bob' }]]),
      followPetnames: new Map()
    };

    const container = document.createElement('div');
    container.innerHTML = '<a class="nostr-link nostr-npub name" data-pubkey="pk2">@npub1...</a>';

    await updateNostrNpubLinks(container);

    expect(container.textContent).toBe('@Bob');
  });

  it('triggers background loadProfile when cached profile has fromCache: true', async () => {
    const pool = { querySync: vi.fn(async () => []) };
    window.__nostrState = {
      pool,
      relays: ['wss://relay.example'],
      profiles: new Map([['pk3', { display_name: 'Carol :cat:', fromCache: true, lastAttempt: 0 }]]),
      followPetnames: new Map()
    };

    const container = document.createElement('div');
    container.innerHTML = '<a class="nostr-link nostr-npub name" data-pubkey="pk3">@npub1...</a>';

    await updateNostrNpubLinks(container);

    expect(container.textContent).toBe('@Carol :cat:');
    expect(window.__nostrState.profiles.get('pk3').loading).toBe(true);
  });
});

import { renderChannelQuote, renderEmojiPackQuote, resolveAndRenderQuote } from './dom-utils.js';

describe('renderChannelQuote', () => {
  it('renders kind:40 channel creation event as channel quote card', async () => {
    const ev = {
      id: 'channel-root-id',
      pubkey: 'creator-pk',
      kind: 40,
      content: JSON.stringify({
        name: '開発チャンネル',
        about: 'Nokakoi開発の部屋です',
        picture: 'https://example.com/icon.png'
      }),
      tags: []
    };

    const html = await renderChannelQuote({ profiles: new Map() }, ev, {});
    expect(html).toContain('channel-quote');
    expect(html).toContain('開発チャンネル');
    expect(html).toContain('Nokakoi開発の部屋です');
    expect(html).toContain('https://example.com/icon.png');
    expect(html).toContain('data-channel-id="channel-root-id"');
    expect(html).toContain('channel-quote-open-btn');
    expect(html).toContain('チャンネル');
  });

  it('renders kind:41 metadata event resolving rootId from e tag', async () => {
    const ev = {
      id: 'meta-event-id',
      pubkey: 'creator-pk',
      kind: 41,
      content: JSON.stringify({
        name: '更新された部屋名',
        about: '更新された説明文'
      }),
      tags: [['e', 'original-root-id']]
    };

    const html = await renderChannelQuote({ profiles: new Map() }, ev, {});
    expect(html).toContain('channel-quote');
    expect(html).toContain('更新された部屋名');
    expect(html).toContain('data-channel-id="original-root-id"');
  });
});

describe('renderEmojiPackQuote', () => {
  it('renders kind:30030 custom emoji pack event with emoji grid', async () => {
    const ev = {
      id: 'emoji-pack-id',
      pubkey: 'author-pk',
      kind: 30030,
      content: '',
      tags: [
        ['d', 'pepe-pack'],
        ['title', 'Pepe Stickers'],
        ['description', 'Cute frog stickers'],
        ['emoji', 'pepe_smile', 'https://example.com/pepe_smile.png'],
        ['emoji', 'pepe_cry', 'https://example.com/pepe_cry.png']
      ]
    };

    const html = await renderEmojiPackQuote({ profiles: new Map() }, ev, {});
    expect(html).toContain('emoji-pack-quote');
    expect(html).toContain('Pepe Stickers');
    expect(html).toContain('Cute frog stickers');
    expect(html).toContain('https://example.com/pepe_smile.png');
    expect(html).toContain(':pepe_smile:');
    expect(html).toContain('https://example.com/pepe_cry.png');
    expect(html).toContain(':pepe_cry:');
  });
});

describe('resolveAndRenderQuote kind routing', () => {
  it('renders kind:20000 omochat as event-quote card', async () => {
    const container = document.createElement('div');
    const quoteEl = document.createElement('span');
    quoteEl.className = 'nostr-quote';
    quoteEl.dataset.eventId = 'omochat-ev-1';
    container.appendChild(quoteEl);

    const state = {
      eventCache: new Map([
        ['omochat-ev-1', {
          id: 'omochat-ev-1',
          pubkey: '1234567890abcdef',
          kind: 20000,
          content: 'こんにちはオモチャット',
          tags: [['n', '名無し']]
        }]
      ]),
      profiles: new Map()
    };

    const result = await resolveAndRenderQuote(quoteEl, container, null, state, {}, null, null, null, {}, {}, 0, 2);
    expect(result).toBe(true);
    const quoteDiv = container.querySelector('.event-quote');
    expect(quoteDiv).not.toBeNull();
    expect(quoteDiv.textContent).toContain('こんにちはオモチャット');
    expect(quoteDiv.textContent).toContain('名無し');
  });

  it('renders kind:40 as channel-quote card and binds open button', async () => {
    const container = document.createElement('div');
    const quoteEl = document.createElement('span');
    quoteEl.className = 'nostr-quote';
    quoteEl.dataset.eventId = 'chan-ev-1';
    container.appendChild(quoteEl);

    const state = {
      eventCache: new Map([
        ['chan-ev-1', {
          id: 'chan-ev-1',
          pubkey: 'pk1',
          kind: 40,
          content: JSON.stringify({ name: 'テスト部屋' }),
          tags: []
        }]
      ]),
      profiles: new Map()
    };

    const result = await resolveAndRenderQuote(quoteEl, container, null, state, {}, null, null, null, {}, {}, 0, 2);
    expect(result).toBe(true);
    const card = container.querySelector('.channel-quote');
    expect(card).not.toBeNull();
    expect(card.textContent).toContain('テスト部屋');
    expect(card.querySelector('.channel-quote-open-btn')).not.toBeNull();
  });

  it('renders kind:30030 as emoji-pack-quote card', async () => {
    const container = document.createElement('div');
    const quoteEl = document.createElement('span');
    quoteEl.className = 'nostr-quote';
    quoteEl.dataset.eventId = 'emoji-ev-1';
    container.appendChild(quoteEl);

    const state = {
      eventCache: new Map([
        ['emoji-ev-1', {
          id: 'emoji-ev-1',
          pubkey: 'pk1',
          kind: 30030,
          content: '',
          tags: [
            ['title', 'Gyouza Set'],
            ['emoji', 'gyouza', 'https://example.com/gyouza.png']
          ]
        }]
      ]),
      profiles: new Map()
    };

    const result = await resolveAndRenderQuote(quoteEl, container, null, state, {}, null, null, null, {}, {}, 0, 2);
    expect(result).toBe(true);
    const card = container.querySelector('.emoji-pack-quote');
    expect(card).not.toBeNull();
    expect(card.textContent).toContain('Gyouza Set');
    expect(card.querySelector('.emoji-pack-item img').getAttribute('src')).toBe('https://example.com/gyouza.png');
  });

  it('renders kind:30023 as article-quote card', async () => {
    const container = document.createElement('div');
    const quoteEl = document.createElement('span');
    quoteEl.className = 'nostr-quote';
    quoteEl.dataset.eventId = 'article-ev-1';
    container.appendChild(quoteEl);

    const state = {
      eventCache: new Map([
        ['article-ev-1', {
          id: 'article-ev-1',
          pubkey: 'pk1',
          kind: 30023,
          content: '# はじめに\n\nNostrについての記事です。',
          tags: [
            ['title', 'Nostr入門ガイド'],
            ['summary', 'Nostrの基礎をわかりやすく解説します。'],
            ['image', 'https://example.com/cover.png']
          ]
        }]
      ]),
      profiles: new Map()
    };

    const result = await resolveAndRenderQuote(quoteEl, container, null, state, {}, null, null, null, {}, {}, 0, 2);
    expect(result).toBe(true);
    const card = container.querySelector('.article-quote');
    expect(card).not.toBeNull();
    expect(card.textContent).toContain('Nostr入門ガイド');
    expect(card.textContent).toContain('Nostrの基礎をわかりやすく解説します。');
    expect(card.querySelector('.article-quote-image').getAttribute('src')).toBe('https://example.com/cover.png');
  });

  it('renders kind:30078 sfx-song as a playable song card instead of raw JSON', async () => {
    const container = document.createElement('div');
    const quoteEl = document.createElement('span');
    quoteEl.className = 'nostr-quote';
    quoteEl.dataset.eventId = 'song-ev-1';
    quoteEl.dataset.naddrKind = '30078';
    quoteEl.dataset.naddrPubkey = 'pk1';
    quoteEl.dataset.naddrIdentifier = 'sfx-song/test-song';
    container.appendChild(quoteEl);

    const state = {
      eventCache: new Map([
        ['song-ev-1', {
          id: 'song-ev-1',
          pubkey: 'pk1',
          kind: 30078,
          content: JSON.stringify({
            version: 1,
            title: 'テスト曲',
            bpm: 160,
            loop: true,
            tracks: [{ wave: 'square', volume: 0.12, steps: [[523.25, 1]] }]
          }),
          tags: [['d', 'sfx-song/test-song']]
        }]
      ]),
      profiles: new Map([['pk1', { display_name: 'Alice' }]])
    };

    const result = await resolveAndRenderQuote(quoteEl, container, null, state, {}, null, null, null, {}, {}, 0, 2);
    expect(result).toBe(true);
    const card = container.querySelector('.sfx-song-quote');
    expect(card).not.toBeNull();
    expect(card.textContent).toContain('sfx-song');
    expect(card.textContent).toContain('テスト曲');
    expect(card.textContent).toContain('Alice');
    expect(card.textContent).not.toContain('"tracks"');
    expect(card.querySelector('.sfx-song-play')).not.toBeNull();
    expect(card.querySelector('.sfx-song-play').disabled).toBe(false);
    expect(card.querySelector('.sfx-song-roll')).not.toBeNull();
    expect(card.querySelector('.sfx-gallery-link')).toBeNull();
  });

  it('renders kind:30078 sfx-pack as an auditionable pack card instead of raw JSON', async () => {
    const container = document.createElement('div');
    const quoteEl = document.createElement('span');
    quoteEl.className = 'nostr-quote';
    quoteEl.dataset.eventId = 'pack-ev-1';
    quoteEl.dataset.naddrKind = '30078';
    quoteEl.dataset.naddrPubkey = 'pk1';
    quoteEl.dataset.naddrIdentifier = 'sfx-pack/test-pack';
    container.appendChild(quoteEl);

    const state = {
      eventCache: new Map([
        ['pack-ev-1', {
          id: 'pack-ev-1',
          pubkey: 'pk1',
          kind: 30078,
          content: JSON.stringify({
            version: 1,
            title: 'テストパック',
            wave: 'square',
            volume: 0.1,
            sounds: { tab: [[523.25, 0.04]], zap: [[1318.51, 0.06]] }
          }),
          tags: [['d', 'sfx-pack/test-pack']]
        }]
      ]),
      profiles: new Map([['pk1', { display_name: 'Alice' }]])
    };

    const result = await resolveAndRenderQuote(quoteEl, container, null, state, {}, null, null, null, {}, {}, 0, 2);
    expect(result).toBe(true);
    const card = container.querySelector('.sfx-pack-quote');
    expect(card).not.toBeNull();
    expect(card.textContent).toContain('sfx-pack');
    expect(card.textContent).toContain('テストパック');
    expect(card.textContent).toContain('Alice');
    expect(card.textContent).not.toContain('"sounds"');
    expect(card.querySelectorAll('.sfx-pack-sound')).toHaveLength(2);
    expect(card.querySelector('.sfx-pack-apply')).not.toBeNull();
    expect(card.querySelector('.sfx-gallery-link')).toBeNull();
  });

  it('renders gallery links in quote headers for 64-hex pubkey events and does not open modal when clicked', async () => {
    const pubkeyA = 'a'.repeat(64);
    const pubkeyB = 'b'.repeat(64);
    const container = document.createElement('div');
    const songQuote = document.createElement('span');
    songQuote.className = 'nostr-quote';
    songQuote.dataset.eventId = 'song-hex-1';
    container.appendChild(songQuote);

    const packQuote = document.createElement('span');
    packQuote.className = 'nostr-quote';
    packQuote.dataset.eventId = 'pack-hex-1';
    container.appendChild(packQuote);

    const withdrawnQuote = document.createElement('span');
    withdrawnQuote.className = 'nostr-quote';
    withdrawnQuote.dataset.eventId = 'song-withdrawn-1';
    container.appendChild(withdrawnQuote);

    const showEventModalSpy = vi.fn();
    const state = {
      eventCache: new Map([
        ['song-hex-1', {
          id: 'song-hex-1',
          pubkey: pubkeyA,
          kind: 30078,
          content: JSON.stringify({
            version: 1,
            title: 'タイムライン曲',
            bpm: 120,
            tracks: [{ wave: 'square', volume: 0.1, steps: [[523.25, 1]] }]
          }),
          tags: [['d', 'sfx-song/timeline-song']]
        }],
        ['pack-hex-1', {
          id: 'pack-hex-1',
          pubkey: pubkeyB,
          kind: 30078,
          content: JSON.stringify({
            version: 1,
            title: 'タイムラインパック',
            wave: 'square',
            volume: 0.1,
            sounds: { tab: [[523.25, 0.04]] }
          }),
          tags: [['d', 'sfx-pack/timeline-pack']]
        }],
        ['song-withdrawn-1', {
          id: 'song-withdrawn-1',
          pubkey: pubkeyA,
          kind: 30078,
          content: JSON.stringify({ version: 1, title: '取り下げ曲', tracks: [] }),
          tags: [['d', 'sfx-song/withdrawn-song']]
        }]
      ]),
      profiles: new Map([[pubkeyA, { display_name: 'ComposerA' }], [pubkeyB, { display_name: 'ComposerB' }]])
    };

    expect(await resolveAndRenderQuote(songQuote, container, showEventModalSpy, state, {}, null, null, null, {}, {}, 0, 2)).toBe(true);
    expect(await resolveAndRenderQuote(packQuote, container, showEventModalSpy, state, {}, null, null, null, {}, {}, 0, 2)).toBe(true);
    expect(await resolveAndRenderQuote(withdrawnQuote, container, showEventModalSpy, state, {}, null, null, null, {}, {}, 0, 2)).toBe(true);

    const songCard = container.querySelector('.sfx-song-quote');
    const songLink = songCard.querySelector('.event-quote-header .sfx-gallery-link');
    expect(songLink).not.toBeNull();
    expect(songCard.querySelector('.sfx-song-body .sfx-gallery-link')).toBeNull();
    expect(songLink.getAttribute('href').startsWith('https://nokakoi.com/docs/sfx/gallery/?song=naddr1')).toBe(true);
    expect(nip19.decode(songLink.getAttribute('href').split('song=')[1]).data).toEqual({
      kind: 30078,
      pubkey: pubkeyA,
      identifier: 'sfx-song/timeline-song',
      relays: []
    });

    songLink.click();
    expect(showEventModalSpy).not.toHaveBeenCalled();

    const packCards = container.querySelectorAll('.sfx-pack-quote');
    const packCard = packCards[0];
    const packLink = packCard.querySelector('.event-quote-header .sfx-gallery-link');
    expect(packLink).not.toBeNull();
    expect(packCard.querySelector('.sfx-pack-card-body .sfx-gallery-link')).toBeNull();
    expect(packLink.getAttribute('href').startsWith('https://nokakoi.com/docs/sfx/gallery/?pack=naddr1')).toBe(true);
    expect(nip19.decode(packLink.getAttribute('href').split('pack=')[1]).data).toEqual({
      kind: 30078,
      pubkey: pubkeyB,
      identifier: 'sfx-pack/timeline-pack',
      relays: []
    });

    packLink.click();
    expect(showEventModalSpy).not.toHaveBeenCalled();

    const quotes = container.querySelectorAll('.sfx-song-quote');
    expect(quotes[1].querySelector('.sfx-gallery-link')).toBeNull();
  });

  it('renders quoted kind:7 profile reaction and opens profile modal on click', async () => {
    const container = document.createElement('div');
    const quoteEl = document.createElement('span');
    quoteEl.className = 'nostr-quote';
    quoteEl.dataset.eventId = 'profile-react-ev-1';
    container.appendChild(quoteEl);

    const profileModalSpy = vi.fn();
    window.showProfileModalProxy = profileModalSpy;

    try {
      const state = {
        eventCache: new Map([
          ['profile-react-ev-1', {
            id: 'profile-react-ev-1',
            pubkey: 'reactor-pk',
            kind: 7,
            content: '🤙',
            tags: [
              ['e', 'old-kind0-id'],
              ['p', 'target-user-pk'],
              ['k', '0']
            ]
          }]
        ]),
        profiles: new Map([['target-user-pk', { display_name: 'Alice' }]])
      };

      const result = await resolveAndRenderQuote(quoteEl, container, null, state, {}, null, null, null, {}, {}, 0, 2);
      expect(result).toBe(true);

      const card = container.querySelector('.reply-to.reaction.profile-reaction');
      expect(card).not.toBeNull();
      expect(card.querySelector('.reply-to-content')).toBeNull();

      const authorEl = card.querySelector('.reply-to-author[data-pubkey="target-user-pk"]');
      expect(authorEl).not.toBeNull();
      expect(authorEl.hasAttribute('data-event-id')).toBe(false);

      authorEl.click();
      expect(profileModalSpy).toHaveBeenCalledWith('target-user-pk');
    } finally {
      delete window.showProfileModalProxy;
    }
  });
});

describe('renderArticleQuote', () => {
  it('renders kind:30023 article event with title, summary and cover image', async () => {
    const ev = {
      id: 'article-1',
      pubkey: 'author-pk',
      kind: 30023,
      content: '記事本文がここに入ります。',
      tags: [
        ['title', 'テスト記事タイトル'],
        ['summary', '記事の概要文です'],
        ['image', 'https://example.com/thumb.jpg']
      ]
    };

    const html = await renderArticleQuote({ profiles: new Map() }, ev, {});
    expect(html).toContain('article-quote');
    expect(html).toContain('テスト記事タイトル');
    expect(html).toContain('記事の概要文です');
    expect(html).toContain('https://example.com/thumb.jpg');
    expect(html).toContain('icon/note.png');
  });

  it('falls back to content heading if title tag is absent', async () => {
    const ev = {
      id: 'article-2',
      pubkey: 'author-pk',
      kind: 30023,
      content: '# 自動抽出見出し\n\n本文テキストです。',
      tags: []
    };

    const html = await renderArticleQuote({ profiles: new Map() }, ev, {});
    expect(html).toContain('article-quote');
    expect(html).toContain('自動抽出見出し');
    expect(html).toContain('本文テキストです。');
  });

  it('renders mini markdown preview with custom emojis and inline images (Option B)', async () => {
    const ev = {
      id: 'article-3',
      pubkey: 'author-pk',
      kind: 30023,
      content: '- 1:nan:\n  - **2**\n\n|1|2|\n|:--|:--|\n|test| :nan: |\n![img](https://example.com/photo.webp)\n\n### :nan: **:nan:**',
      tags: [
        ['d', 'test'],
        ['title', 'test'],
        ['summary', ''],
        ['image', ''],
        ['emoji', 'nan', 'https://example.com/nan.webp']
      ]
    };

    const html = await renderArticleQuote({ profiles: new Map() }, ev, {});
    expect(html).toContain('article-quote-preview');
    expect(html).toContain('article-quote-markdown');
    expect(html).toContain('article-quote-fade');
    expect(html).toContain('article-quote-read-more');
    expect(html).toContain('class="custom-emoji"');
    expect(html).toContain('src="https://example.com/nan.webp"');
    expect(html).toContain('src="https://example.com/photo.webp"');
    expect(html).toContain('<table>');
  });

  it('hides cover image and converts preview images to fallback links when showTimelineMedia is false', async () => {
    const ev = {
      id: 'article-4',
      pubkey: 'author-pk',
      kind: 30023,
      content: '# Article with Images\n\n![diagram](https://example.com/diagram.png)\n\n:nan: emoji',
      tags: [
        ['title', 'メディア非表示テスト'],
        ['image', 'https://example.com/cover.jpg'],
        ['emoji', 'nan', 'https://example.com/nan.webp']
      ]
    };

    const settings = { showTimelineMedia: false };
    const html = await renderArticleQuote({ profiles: new Map() }, ev, {}, settings);

    // サムネイル画像は非表示
    expect(html).not.toContain('<img src="https://example.com/cover.jpg"');
    // 本文画像は fallback link に変換
    expect(html).not.toContain('<img src="https://example.com/diagram.png"');
    expect(html).toContain('class="article-image-fallback"');
    expect(html).toContain('href="https://example.com/diagram.png"');
    // カスタム絵文字は表示される
    expect(html).toContain('class="custom-emoji"');
    expect(html).toContain('src="https://example.com/nan.webp"');
  });
});

describe('fitCustomEmoji', () => {
  it('does not call getBoundingClientRect or collapse emoji-wrap height to 0px when offscreen/unloaded', () => {
    vi.useFakeTimers();
    try {
      const container = document.createElement('div');
      container.innerHTML = [
        '<div class="emoji-line"><span class="emoji-wrap"><img class="custom-emoji" src="https://example.com/a.webp" /></span></div>',
        '<p><span class="emoji-wrap"><img class="custom-emoji" src="https://example.com/b.webp" /></span></p>'
      ].join('');

      const imgs = Array.from(container.querySelectorAll('img.custom-emoji'));
      const rectSpies = imgs.map(img => vi.spyOn(img, 'getBoundingClientRect'));

      fitCustomEmoji(container, 28);
      vi.advanceTimersByTime(350);

      for (const spy of rectSpies) {
        expect(spy).not.toHaveBeenCalled();
      }

      const wraps = Array.from(container.querySelectorAll('.emoji-wrap'));
      for (const wrap of wraps) {
        expect(wrap.style.height).toBe('');
        expect(wrap.style.display).toBe('inline-block');
      }
      expect(imgs[0].style.maxHeight).toBe('28px');
      expect(imgs[1].style.maxHeight).toBe('28px');

      // 画像ロード完了後（縦長: naturalWidth <= naturalHeight）も getBoundingClientRect なしでサイズ反映される
      Object.defineProperty(imgs[0], 'naturalWidth', { value: 64, configurable: true });
      Object.defineProperty(imgs[0], 'naturalHeight', { value: 96, configurable: true });
      imgs[0].dispatchEvent(new Event('load'));

      expect(rectSpies[0]).not.toHaveBeenCalled();
      expect(imgs[0].style.width).toBe('28px');
      expect(imgs[0].style.maxHeight).toBe('');
      expect(wraps[0].style.height).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves profile-inline-emoji in author names untouched (no display:block wrap)', () => {
    vi.useFakeTimers();
    try {
      const container = document.createElement('div');
      container.innerHTML = [
        '<div class="event-name-primary"><span class="name">べったん<img class="custom-emoji profile-inline-emoji" src="https://example.com/plush.png" alt=":betamyu:"></span></div>',
        '<p><img class="custom-emoji" src="https://example.com/body.webp" /></p>'
      ].join('');

      fitCustomEmoji(container, 28);
      vi.advanceTimersByTime(350);

      const nameImg = container.querySelector('.name img.profile-inline-emoji');
      // 名前内絵文字にはインラインstyleを付けない（CSSのinline-block配置のまま）
      expect(nameImg.style.display).toBe('');
      expect(nameImg.style.height).toBe('');
      expect(nameImg.style.maxHeight).toBe('');

      // 本文の通常カスタム絵文字は従来通りサイズ調整される
      const bodyImg = container.querySelector('p img.custom-emoji');
      expect(bodyImg.style.display).toBe('block');
      expect(bodyImg.style.maxHeight).toBe('28px');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Content Warning preservation in quote cards', () => {
  it('folds CW-tagged quoted note until expand button is clicked without opening event modal', async () => {
    resetAppContextForTests();
    const cwNote = {
      id: 'cw-quoted-note-1',
      pubkey: 'pk-cw',
      kind: 1,
      content: '引用先のネタバレ本文',
      tags: [['content-warning', '重大ネタバレ']]
    };
    const state = {
      profiles: new Map([['pk-cw', { display_name: 'CW投稿者' }]]),
      eventCache: new Map([['cw-quoted-note-1', cwNote]]),
      feeds: {}
    };

    const container = document.createElement('div');
    const quoteEl = document.createElement('span');
    quoteEl.className = 'nostr-quote';
    quoteEl.dataset.eventId = 'cw-quoted-note-1';
    container.appendChild(quoteEl);

    const showEventModalSpy = vi.fn();
    const ok = await resolveAndRenderQuote(
      quoteEl, container, showEventModalSpy, state, {}, null, null, null, {}, null, 0, 2
    );
    expect(ok).toBe(true);

    const foldBar = container.querySelector('.cw-embedded-fold-bar');
    const bodyEl = container.querySelector('.cw-embedded-body');
    expect(foldBar).not.toBeNull();
    expect(foldBar.textContent).toContain('重大ネタバレ');
    expect(bodyEl.classList.contains('d-none')).toBe(true);

    // Clicking the CW expand button reveals quote text without opening #eventModal
    container.querySelector('.cw-embedded-expand-btn').click();
    expect(showEventModalSpy).not.toHaveBeenCalled();
    expect(container.querySelector('.cw-embedded-fold-bar')).toBeNull();
    expect(bodyEl.classList.contains('d-none')).toBe(false);
    expect(bodyEl.textContent).toContain('引用先のネタバレ本文');

    resetAppContextForTests();
  });
});


