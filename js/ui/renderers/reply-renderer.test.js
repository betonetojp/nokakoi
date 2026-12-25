// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';

const yoActionMocks = vi.hoisted(() => ({
  replyWithNostrYo: vi.fn()
}));

vi.mock('../../features/post/actions.js', () => ({
  replyWithNostrYo: yoActionMocks.replyWithNostrYo
}));

vi.mock('../../features/profile/profile.js', () => ({
  displayName: (_state, pk) => {
    if (pk === 'sender') return 'べったん';
    if (pk === 'emoji-sender') return 'べったん:uro:';
    if (pk === 'recipient') return 'アリス';
    if (pk === '1'.repeat(64)) return '自分';
    if (pk === '2'.repeat(64)) return 'ボブ';
    if (pk === '3'.repeat(64)) return 'キャロル';
    if (pk === 'eadef7c9066f48df0f96f7a07778bc024c0f7f7332e98d6cad0d550b2ed2623a') return '\u200B📛お気に入り';
    return pk || '';
  },
  npubShort: (pk) => (pk && pk.length > 12 ? pk.slice(0, 12) + '…' : pk || ''),
  isPetnameDisplayEnabled: () => {
    try {
      const saved = localStorage.getItem('appSettings');
      if (saved && JSON.parse(saved).showPetnames === false) return false;
    } catch (e) {}
    return true;
  },
  // 実装は profile.js の renderDisplayNameHtml（kind:0 emojiタグで <img> 化、無ければテキスト）
  renderDisplayNameHtml: (state, pk, text) => {
    const prof = state && state.profiles ? state.profiles.get(pk) : null;
    const tags = prof && Array.isArray(prof._tags) ? prof._tags : [];
    let out = String(text == null ? '' : text);
    for (const tag of tags) {
      if (Array.isArray(tag) && tag[0] === 'emoji' && tag[1] && tag[2]) {
        out = out.split(':' + tag[1] + ':').join('<img class="custom-emoji profile-inline-emoji" src="' + tag[2] + '" alt=":' + tag[1] + ':">');
      }
    }
    return out;
  }
}));

vi.mock('../../utils/i18n.js', () => ({
  t: (key, params) => {
    if (key === 'repost.label' && params && params.author) return `${params.author} をリポスト`;
    if (key === 'reply.label' && params && params.author) return `${params.author} に返信`;
    if (key === 'reaction.label' && params && params.author) return `${params.author} にリアクション`;
    if (key === 'reaction.profile_label' && params && params.author) return `${params.author} のプロフィールにリアクション`;
    if (key === 'reaction.profile_label_fallback') return 'プロフィールにリアクション';
    if (key === 'reaction.yo_label' && params && params.author) return `${params.author} に Yo!`;
    if (key === 'reaction.yo_label_fallback') return 'Yo!';
    if (key === 'yo.reply_btn') return 'Yo! を返す';
    if (key === 'yo.reply_sending') return '送信中...';
    if (key === 'yo.reply_sent') return 'Yo! を返しました';
    if (key === 'reply.non_text_event' && params && params.kind !== undefined) return `kind:${params.kind} のイベント`;
    if (key === 'profile.title') return 'プロフィール';
    if (params && typeof params === 'object') {
      return Object.entries(params).reduce((acc, [k, v]) => acc.replace(`{${k}}`, v), key);
    }
    return key;
  },
  initI18n: () => Promise.resolve(),
  applyTranslations: () => Promise.resolve()
}));

vi.mock('../../core/state.js', () => ({
  findEventById: vi.fn(() => null)
}));

import { resetAppContextForTests } from '../../core/app-context.js';
import { bindEmbeddedCwHandlers } from './render-helpers.js';
import { formatZapReceiptLabel, renderReplyContext, bindYoReplyButtonHandlers } from './reply-renderer.js';

const profileZap = {
  kind: 9735,
  id: 'receipt1',
  pubkey: 'ln-server',
  content: '',
  tags: [
    ['p', 'recipient'],
    ['P', 'sender'],
    ['description', JSON.stringify({
      kind: 9734,
      content: 'プロフィールから',
      tags: [['p', 'recipient'], ['amount', '100000']]
    })]
  ]
};

describe('profile zap receipt cards', () => {
  it('formats amount and comment without an e tag for incoming zap with kako nostr:npub text format', () => {
    localStorage.removeItem('pubkey');
    const { label, header, comment, direction } = formatZapReceiptLabel({ profiles: new Map() }, profileZap, null);
    expect(direction).toBe('from');
    expect(header).toBe('⚡ 100sats from nostr:sender');
    expect(comment).toBe('💬 プロフィールから');
    expect(label).toBe('⚡ 100sats from nostr:sender\n💬 プロフィールから');
  });

  it('formats amount and comment with "to" and recipient nostr:npub when sender is logged-in user', () => {
    localStorage.setItem('pubkey', 'sender');
    try {
      const { label, header, comment, direction } = formatZapReceiptLabel({ profiles: new Map() }, profileZap, null);
      expect(direction).toBe('to');
      expect(header).toBe('⚡ 100sats to nostr:recipient');
      expect(comment).toBe('💬 プロフィールから');
      expect(label).toBe('⚡ 100sats to nostr:recipient\n💬 プロフィールから');
    } finally {
      localStorage.removeItem('pubkey');
    }
  });

  it('renders a notification banner for profile zaps with author as inline nostr-link only', () => {
    localStorage.removeItem('pubkey');
    const html = renderReplyContext({ profiles: new Map([['sender', { display_name: 'べったん' }]]) }, profileZap, null, {});
    expect(html).toContain('reply-to zap');
    expect(html).toContain('zap-header');
    expect(html).toContain('zap-header-prefix');
    expect(html).toContain('icon/zap.png');
    expect(html).toContain('100sats from');
    expect(html).toContain('nostr-link nostr-npub name');
    expect(html).toContain('data-pubkey="sender"');
    expect(html).toContain('@べったん');
    expect(html).toContain('zap-comment');
    expect(html).toContain('💬 プロフィールから');
    expect(html).not.toContain('reply-to-content');
  });

  it('renders custom emoji in zap author name and reaction label from kind:0 emoji tags', () => {
    const state = {
      profiles: new Map([
        ['emoji-sender', { display_name: 'べったん:uro:', _tags: [['emoji', 'uro', 'https://nokakoi.com/media/urocoin.png']] }]
      ])
    };
    const zap = {
      kind: 9735, id: 'receipt-emoji', pubkey: 'ln-server', content: '',
      tags: [['p', 'recipient'], ['P', 'emoji-sender'], ['description', JSON.stringify({ kind: 9734, content: '', tags: [['p', 'recipient'], ['amount', '21000']] })]]
    };
    const zapHtml = renderReplyContext(state, zap, null, {});
    expect(zapHtml).toContain('@べったん<img class="custom-emoji profile-inline-emoji" src="https://nokakoi.com/media/urocoin.png"');

    const reaction = {
      kind: 7, id: 'reaction-emoji', pubkey: 'someone', content: '🤙',
      tags: [['e', 'target-event'], ['p', 'emoji-sender']]
    };
    const reactionHtml = renderReplyContext(state, reaction, null, {});
    expect(reactionHtml).toContain('べったん<img class="custom-emoji profile-inline-emoji" src="https://nokakoi.com/media/urocoin.png"');
    expect(reactionHtml).toContain('にリアクション');
  });

  it('shows the real name instead of petname in zap author link when showPetnames is off', () => {
    const state = {
      profiles: new Map([
        ['emoji-sender', { display_name: 'べったん:uro:', _tags: [['emoji', 'uro', 'https://nokakoi.com/media/urocoin.png']] }]
      ]),
      followPetnames: new Map([['emoji-sender', 'ぺっと']])
    };
    const zap = {
      kind: 9735, id: 'receipt-petname', pubkey: 'ln-server', content: '',
      tags: [['p', 'recipient'], ['P', 'emoji-sender'], ['description', JSON.stringify({ kind: 9734, content: '', tags: [['p', 'recipient'], ['amount', '21000']] })]]
    };
    // 既定（オン）は petname 優先
    localStorage.removeItem('appSettings');
    expect(renderReplyContext(state, zap, null, {})).toContain('ぺっと');
    // オフでは本来の表示名＋カスタム絵文字
    localStorage.setItem('appSettings', JSON.stringify({ showPetnames: false }));
    try {
      const html = renderReplyContext(state, zap, null, {});
      expect(html).not.toContain('ぺっと');
      expect(html).toContain('@べったん<img class="custom-emoji profile-inline-emoji" src="https://nokakoi.com/media/urocoin.png"');
    } finally {
      localStorage.removeItem('appSettings');
    }
  });

  it('returns empty for other kinds without an e tag', () => {
    expect(renderReplyContext({}, { kind: 1, tags: [] }, null, {})).toBe('');
  });

  it('formats sample zap receipt event matching kako format with petname-first inline name link', () => {
    const userSampleZap = {
      content: 'いいね',
      created_at: 1788551374,
      id: 'f5f9b4ff2665db5793720d2a0a561698ac662dc1186abfdec529ea68bc927241',
      kind: 9735,
      pubkey: 'ln-server',
      tags: [
        ['p', 'eadef7c9066f48df0f96f7a07778bc024c0f7f7332e98d6cad0d550b2ed2623a'],
        ['e', '1456f693541710ceca6a3d81b577c42443993d1936e5989edc15649ed40d4f1c'],
        ['P', '21ac29561b5de90cdc21995fc0707525cd78c8a52d87721ab681d3d609d1e2df'],
        ['bolt11', 'lnbc20n1p4fkgxdsp58sl34v267l3lpmpnusw0kdjyf4qk70x0rvu2qdqskl7mt7qqtkjspp585uluk7emqh22wcagfe5cv8pnh48hav7dnq6l4n23wv4d2v86tpshp5x7t4jwuwyhcxhw7793eu0u7tkn9qwwwz5ammtrv25t8ph2uazmmsxq9z0rgqcqpnrzjq2zdkresdzshu007ddeudy0x7uu4cek0tggr9jmjsrmu9tdna8dyyrn0vsqqw5cqqqqqqqpjqqqqp9sqy']
      ]
    };

    localStorage.setItem('pubkey', '21ac29561b5de90cdc21995fc0707525cd78c8a52d87721ab681d3d609d1e2df');
    try {
      const { direction, header, comment, label, sats } = formatZapReceiptLabel({ profiles: new Map() }, userSampleZap, null);
      expect(direction).toBe('to');
      expect(sats).toBe(2);
      expect(header).toBe('⚡ 2sats to nostr:npub1at000jgxdayd7ruk77s8w79uqfxq7lmnxt5c6m9dp42sktkjvgaqvxf4ju');
      expect(comment).toBe('💬 いいね');
      expect(label).toBe('⚡ 2sats to nostr:npub1at000jgxdayd7ruk77s8w79uqfxq7lmnxt5c6m9dp42sktkjvgaqvxf4ju\n💬 いいね');

      const state = {
        profiles: new Map(),
        followPetnames: new Map([['eadef7c9066f48df0f96f7a07778bc024c0f7f7332e98d6cad0d550b2ed2623a', 'お気に入り']])
      };
      const html = renderReplyContext(state, userSampleZap, null, {});
      expect(html).toContain('reply-to zap');
      expect(html).toContain('zap-header');
      expect(html).toContain('zap-header-prefix');
      expect(html).toContain('icon/zap.png');
      expect(html).toContain('2sats to');
      expect(html).toContain('nostr-link nostr-npub name');
      expect(html).toContain('data-pubkey="eadef7c9066f48df0f96f7a07778bc024c0f7f7332e98d6cad0d550b2ed2623a"');
      expect(html).toContain('petname-badge');
      expect(html).toContain('お気に入り');
      expect(html).toContain('💬 いいね');
    } finally {
      localStorage.removeItem('pubkey');
    }
  });

  it('renders kind:30023 article preview with markdown and emojis when referenced by kind:7 reaction', async () => {
    const { findEventById } = await import('../../core/state.js');
    const articleEvent = {
      id: 'article-target-1',
      pubkey: 'author-pk',
      kind: 30023,
      content: '### :nan: 見出し\n\n- リスト:nan:\n\n![nan](https://example.com/nan.png)',
      tags: [
        ['d', 'test'],
        ['title', 'テスト記事'],
        ['emoji', 'nan', 'https://example.com/nan.png']
      ]
    };
    findEventById.mockReturnValue(articleEvent);

    const reactionEvent = {
      id: 'reaction-1',
      pubkey: 'reactor-pk',
      kind: 7,
      content: '⭐',
      tags: [
        ['e', 'article-target-1']
      ]
    };

    const state = { profiles: new Map([['author-pk', { display_name: 'もの' }]]) };
    const html = renderReplyContext(state, reactionEvent, null, {});

    expect(html).toContain('reply-to reaction');
    expect(html).toContain('⭐');
    expect(html).toContain('テスト記事');
    expect(html).toContain('article-quote-preview');
    expect(html).toContain('article-quote-markdown');
    expect(html).toContain('class="custom-emoji"');
    expect(html).toContain('src="https://example.com/nan.png"');
    expect(html).toContain('article-quote-fade');
  });
  it('renders kind:6 repost placeholder with shortened npub when original event is not yet cached but p tag exists', async () => {
    const { findEventById } = await import('../../core/state.js');
    findEventById.mockReset();
    findEventById.mockReturnValue(null);
    const repostEvent = {
      id: 'repost-ev-1',
      kind: 6,
      pubkey: 'reposter-pk',
      content: '',
      tags: [
        ['e', 'orig-ev-123456789012', 'wss://relay.example.com'],
        ['p', '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef']
      ]
    };

    const html = renderReplyContext({ profiles: new Map() }, repostEvent, null, {});
    expect(html).toContain('reply-to repost');
    expect(html).toContain('data-pubkey="0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"');
    expect(html).toContain('data-event-id="orig-ev-123456789012"');
    expect(html).toContain('0123456789ab…');
  });

  it('renders kind:6 repost with original event content and author display name when cached', async () => {
    const { findEventById } = await import('../../core/state.js');
    findEventById.mockImplementation((_state, id) => {
      if (id === 'cached-orig-id') {
        return {
          id: 'cached-orig-id',
          pubkey: 'recipient',
          kind: 1,
          content: 'こんにちは世界',
          tags: []
        };
      }
      return null;
    });

    const repostEvent = {
      id: 'repost-ev-2',
      kind: 6,
      pubkey: 'reposter-pk',
      content: '',
      tags: [
        ['e', 'cached-orig-id']
      ]
    };

    const html = renderReplyContext({ profiles: new Map() }, repostEvent, null, {});
    expect(html).toContain('reply-to repost');
    expect(html).toContain('data-pubkey="recipient"');
    expect(html).toContain('アリス');
    expect(html).toContain('こんにちは世界');
  });

  it('uses reply target author and eventId (not root) on unresolved reply card when both root and reply tags exist', async () => {
    const { findEventById } = await import('../../core/state.js');
    findEventById.mockImplementation((_state, id) => {
      if (id === 'root-ev-id') {
        return {
          id: 'root-ev-id',
          pubkey: 'sender',
          kind: 1,
          content: 'これはroot投稿',
          tags: []
        };
      }
      return null;
    });

    const threadReplyEv = {
      id: 'thread-reply-1',
      kind: 1,
      pubkey: 'replier-pk',
      content: '枝への返信です',
      tags: [
        ['e', 'root-ev-id', 'wss://yabu.me', 'root'],
        ['e', 'reply-ev-id', 'wss://yabu.me', 'reply'],
        ['p', 'sender'],     // root author ('べったん')
        ['p', 'recipient']   // reply target author ('アリス')
      ]
    };

    const html = renderReplyContext({ profiles: new Map() }, threadReplyEv, null, {});
    expect(html).toContain('data-event-id="reply-ev-id"');
    expect(html).toContain('data-pubkey="recipient"');
    expect(html).toContain('アリス に返信');
    expect(html).not.toContain('べったん に返信');
  });

  it('renders reply event content (not root content) when both root and reply events are cached', async () => {
    const { findEventById } = await import('../../core/state.js');
    findEventById.mockImplementation((_state, id) => {
      if (id === 'root-ev-id') {
        return { id: 'root-ev-id', pubkey: 'sender', kind: 1, content: 'ROOT本文', tags: [] };
      }
      if (id === 'reply-ev-id') {
        return { id: 'reply-ev-id', pubkey: 'recipient', kind: 1, content: 'REPLY親本文', tags: [] };
      }
      return null;
    });

    const threadReplyEv = {
      id: 'thread-reply-2',
      kind: 1,
      pubkey: 'replier-pk',
      content: '枝への返信2',
      tags: [
        ['e', 'root-ev-id', 'wss://yabu.me', 'root'],
        ['e', 'reply-ev-id', 'wss://yabu.me', 'reply'],
        ['p', 'sender'],
        ['p', 'recipient']
      ]
    };

    const html = renderReplyContext({ profiles: new Map() }, threadReplyEv, null, {});
    expect(html).toContain('data-event-id="reply-ev-id"');
    expect(html).toContain('data-pubkey="recipient"');
    expect(html).toContain('アリス に返信');
    expect(html).toContain('REPLY親本文');
    expect(html).not.toContain('ROOT本文');
  });

  it('preserves Content Warning fold bar on original post when rendered inside reply, repost, and reaction cards', async () => {
    resetAppContextForTests();
    const { findEventById } = await import('../../core/state.js');
    const cwOriginal = {
      id: 'cw-orig-1',
      pubkey: 'recipient',
      kind: 1,
      content: '秘密のネタバレ本文',
      tags: [['content-warning', '映画の結末']]
    };
    const repostOfCw = {
      id: 'repost-cw-1',
      pubkey: 'sender',
      kind: 6,
      content: '',
      tags: [['e', 'cw-orig-1']]
    };
    const replyToCw = {
      id: 'reply-cw-1',
      pubkey: 'sender',
      kind: 1,
      content: 'わかる！',
      tags: [['e', 'cw-orig-1', '', 'root']]
    };
    const reactionToCw = {
      id: 'react-cw-1',
      pubkey: 'sender',
      kind: 7,
      content: '+',
      tags: [['e', 'cw-orig-1']]
    };

    findEventById.mockImplementation((_state, id) => {
      if (id === 'cw-orig-1') return cwOriginal;
      if (id === 'repost-cw-1') return repostOfCw;
      return null;
    });

    const state = { profiles: new Map() };

    for (const wrapperEv of [replyToCw, repostOfCw, reactionToCw]) {
      const container = document.createElement('div');
      container.innerHTML = renderReplyContext(state, wrapperEv, null, {});
      const foldBar = container.querySelector('.cw-embedded-fold-bar');
      const bodyEl = container.querySelector('.cw-embedded-body');
      expect(foldBar).not.toBeNull();
      expect(foldBar.textContent).toContain('映画の結末');
      expect(bodyEl).not.toBeNull();
      expect(bodyEl.classList.contains('d-none')).toBe(true);
      expect(bodyEl.textContent).toContain('秘密のネタバレ本文');
    }

    // Expanding via button reveals body in-place and marks event expanded globally
    const cardWrap = document.createElement('div');
    cardWrap.innerHTML = renderReplyContext(state, repostOfCw, null, {});
    const parentClickSpy = vi.fn();
    cardWrap.addEventListener('click', parentClickSpy);
    bindEmbeddedCwHandlers(cardWrap);

    const expandBtn = cardWrap.querySelector('.cw-embedded-expand-btn');
    expandBtn.click();

    expect(parentClickSpy).not.toHaveBeenCalled();
    expect(cardWrap.querySelector('.cw-embedded-fold-bar')).toBeNull();
    expect(cardWrap.querySelector('.cw-embedded-body').classList.contains('d-none')).toBe(false);

    resetAppContextForTests();
  });
});

describe('kind:0 profile reactions and non-text kind fallbacks', () => {
  it('omits .reply-to-content and raw JSON for kind:7 reaction targeting cached kind:0 profile', async () => {
    const { findEventById } = await import('../../core/state.js');
    findEventById.mockReset();
    findEventById.mockImplementation((_state, id) => {
      if (id === 'kind0-ev-1') {
        return {
          id: 'kind0-ev-1',
          pubkey: 'recipient',
          kind: 0,
          content: JSON.stringify({ name: 'alice', display_name: 'アリス', about: '自己紹介JSON' }),
          tags: []
        };
      }
      return null;
    });

    const reactionEv = {
      id: 'react-kind0-1',
      kind: 7,
      pubkey: 'sender',
      content: '🤙',
      tags: [
        ['e', 'kind0-ev-1'],
        ['p', 'recipient']
      ]
    };

    const html = renderReplyContext({ profiles: new Map() }, reactionEv, null, {});
    const wrap = document.createElement('div');
    wrap.innerHTML = html;

    const card = wrap.querySelector('.reply-to.reaction.profile-reaction');
    expect(card).not.toBeNull();
    expect(card.hasAttribute('data-owner-event-id')).toBe(false);
    expect(card.querySelector('.reply-to-content')).toBeNull();
    expect(html).toContain('🤙');
    expect(html).toContain('アリス のプロフィールにリアクション');
    expect(html).not.toContain('自己紹介JSON');
    expect(html).not.toContain('display_name');

    const authorEl = card.querySelector('.reply-to-author');
    expect(authorEl.getAttribute('data-pubkey')).toBe('recipient');
    expect(authorEl.hasAttribute('data-event-id')).toBe(false);
  });

  it('renders profile reaction without relay refetch attributes when ["k", "0"] tag is present and target is uncached', async () => {
    const { findEventById } = await import('../../core/state.js');
    findEventById.mockReset();
    findEventById.mockReturnValue(null);

    const reactionEv = {
      id: 'nostr-yo-1',
      kind: 7,
      pubkey: 'sender',
      content: '👋',
      tags: [
        ['e', 'old-kind0-ev-id', 'wss://relay.example.com'],
        ['p', 'recipient'],
        ['k', '0']
      ]
    };

    const html = renderReplyContext({ profiles: new Map() }, reactionEv, null, {});
    const wrap = document.createElement('div');
    wrap.innerHTML = html;

    const card = wrap.querySelector('.reply-to.reaction.profile-reaction');
    expect(card).not.toBeNull();
    expect(card.hasAttribute('data-owner-event-id')).toBe(false);
    expect(card.querySelector('.reply-to-content')).toBeNull();
    expect(html).toContain('👋');
    expect(html).toContain('アリス のプロフィールにリアクション');

    const authorEl = card.querySelector('.reply-to-author');
    expect(authorEl.getAttribute('data-pubkey')).toBe('recipient');
    expect(authorEl.hasAttribute('data-event-id')).toBe(false);
    expect(authorEl.hasAttribute('data-relay-hint')).toBe(false);
  });

  it('renders profile reaction even when kind:7 has ["k", "0"] and p tag without an e tag', async () => {
    const { findEventById } = await import('../../core/state.js');
    findEventById.mockReset();
    findEventById.mockReturnValue(null);

    const reactionEv = {
      id: 'nostr-yo-no-e',
      kind: 7,
      pubkey: 'sender',
      content: '👍',
      tags: [
        ['p', 'recipient'],
        ['k', '0']
      ]
    };

    const html = renderReplyContext({ profiles: new Map() }, reactionEv, null, {});
    expect(html).toContain('reply-to reaction profile-reaction');
    expect(html).toContain('👍');
    expect(html).toContain('アリス のプロフィールにリアクション');
    expect(html).toContain('data-pubkey="recipient"');
    expect(html).not.toContain('reply-to-content');
  });

  it('falls back to "kind:{kind} のイベント" instead of raw JSON for non-text kinds like kind:3 and kind:10002', async () => {
    const { findEventById } = await import('../../core/state.js');
    findEventById.mockReset();
    findEventById.mockImplementation((_state, id) => {
      if (id === 'kind3-ev') {
        return {
          id: 'kind3-ev',
          pubkey: 'recipient',
          kind: 3,
          content: JSON.stringify({ 'wss://relay.example': { read: true, write: true } }),
          tags: []
        };
      }
      if (id === 'kind10002-ev') {
        return {
          id: 'kind10002-ev',
          pubkey: 'recipient',
          kind: 10002,
          content: '{"raw":"secret-json"}',
          tags: []
        };
      }
      return null;
    });

    const reactKind3 = {
      id: 'r-k3',
      kind: 7,
      pubkey: 'sender',
      content: '+',
      tags: [['e', 'kind3-ev']]
    };
    const html3 = renderReplyContext({ profiles: new Map() }, reactKind3, null, {});
    expect(html3).toContain('reply-to-content');
    expect(html3).toContain('kind:3 のイベント');
    expect(html3).not.toContain('wss://relay.example');

    const replyKind10002 = {
      id: 'rep-k10002',
      kind: 1,
      pubkey: 'sender',
      content: 'リレーリストへの返信',
      tags: [['e', 'kind10002-ev']]
    };
    const html10002 = renderReplyContext({ profiles: new Map() }, replyKind10002, null, {});
    expect(html10002).toContain('reply-to-content');
    expect(html10002).toContain('kind:10002 のイベント');
    expect(html10002).not.toContain('secret-json');
  });

  it('falls back to "プロフィール" instead of raw JSON for non-reaction references to kind:0', async () => {
    const { findEventById } = await import('../../core/state.js');
    findEventById.mockReset();
    findEventById.mockImplementation((_state, id) => {
      if (id === 'kind0-ev-2') {
        return {
          id: 'kind0-ev-2',
          pubkey: 'recipient',
          kind: 0,
          content: JSON.stringify({ name: 'alice', about: '生のプロフィールJSON' }),
          tags: []
        };
      }
      return null;
    });

    const replyToKind0 = {
      id: 'reply-k0',
      kind: 1,
      pubkey: 'sender',
      content: 'プロフに返信',
      tags: [['e', 'kind0-ev-2']]
    };
    const htmlReply = renderReplyContext({ profiles: new Map() }, replyToKind0, null, {});
    expect(htmlReply).not.toContain('profile-reaction');
    expect(htmlReply).toContain('reply-to-content');
    expect(htmlReply).toContain('プロフィール');
    expect(htmlReply).not.toContain('生のプロフィールJSON');

    const repostKind0 = {
      id: 'repost-k0',
      kind: 6,
      pubkey: 'sender',
      content: '',
      tags: [['e', 'kind0-ev-2']]
    };
    const htmlRepost = renderReplyContext({ profiles: new Map() }, repostKind0, null, {});
    expect(htmlRepost).not.toContain('profile-reaction');
    expect(htmlRepost).toContain('reply-to-content');
    expect(htmlRepost).toContain('プロフィール');
    expect(htmlRepost).not.toContain('生のプロフィールJSON');
  });

  it('renders plain text content normally for all allowed text kinds', async () => {
    const { findEventById } = await import('../../core/state.js');
    const textKinds = [1, 11, 12, 20, 21, 22, 42, 1111, 1311, 1984, 9802, 20000, 30024, 30315];

    for (const kind of textKinds) {
      findEventById.mockReset();
      findEventById.mockReturnValue({
        id: `ev-k-${kind}`,
        pubkey: 'recipient',
        kind,
        content: `テキスト本文 kind=${kind}`,
        tags: []
      });

      const reactionEv = {
        id: `react-k-${kind}`,
        kind: 7,
        pubkey: 'sender',
        content: '⭐',
        tags: [['e', `ev-k-${kind}`]]
      };
      const html = renderReplyContext({ profiles: new Map() }, reactionEv, null, {});
      expect(html).toContain(`テキスト本文 kind=${kind}`);
      expect(html).not.toContain(`kind:${kind} のイベント`);
    }
  });
});

describe('nostr-yo dedicated label and Yo! back button', () => {
  const MY_PK = '1'.repeat(64);
  const BOB_PK = '2'.repeat(64);
  const CAROL_PK = '3'.repeat(64);
  const KIND0_ID = 'a'.repeat(64);
  const YO_IMG = 'https://example.com/yo.png';

  function makeYo(pubkey, targetPk, extraTags = []) {
    return {
      id: 'd'.repeat(64),
      kind: 7,
      pubkey,
      content: ':yo:',
      tags: [
        ['e', KIND0_ID, 'wss://relay.example.com', targetPk],
        ['p', targetPk],
        ['k', '0'],
        ['emoji', 'yo', YO_IMG],
        ...extraTags
      ]
    };
  }

  it('renders .profile-reaction.yo-reaction label and "Yo! を返す" button for incoming Yo! on writable account', () => {
    localStorage.clear();
    localStorage.setItem('pubkey', MY_PK);
    const state = { pubkey: MY_PK, signer: 'nsec', profiles: new Map() };
    const ev = makeYo(BOB_PK, MY_PK);

    const html = renderReplyContext(state, ev, null, {});
    const wrap = document.createElement('div');
    wrap.innerHTML = html;

    const card = wrap.querySelector('.reply-to.reaction.profile-reaction.yo-reaction');
    expect(card).not.toBeNull();
    expect(card.querySelector('.reply-to-content')).toBeNull();
    expect(card.querySelector('.reply-to-author').textContent).toBe('自分 に Yo!');
    expect(card.querySelector('.reply-to-author').getAttribute('data-pubkey')).toBe(MY_PK);
    expect(card.querySelector('.reply-marker img.custom-emoji')?.getAttribute('src')).toBe(YO_IMG);

    const btn = card.querySelector('.btn-yo-back');
    expect(btn).not.toBeNull();
    expect(btn.textContent).toBe('Yo! を返す');
  });

  it('hides "Yo! を返す" button for read-only account while keeping .yo-reaction label', () => {
    localStorage.clear();
    localStorage.setItem('pubkey', MY_PK);
    const state = { pubkey: MY_PK, signer: 'read-only', profiles: new Map() };
    const ev = makeYo(BOB_PK, MY_PK);

    const html = renderReplyContext(state, ev, null, {});
    const wrap = document.createElement('div');
    wrap.innerHTML = html;

    const card = wrap.querySelector('.reply-to.reaction.profile-reaction.yo-reaction');
    expect(card).not.toBeNull();
    expect(card.querySelector('.reply-to-author').textContent).toBe('自分 に Yo!');
    expect(card.querySelector('.btn-yo-back')).toBeNull();
  });

  it('renders dedicated Yo! label without button for third-party Yo! and self-sent Yo!', () => {
    localStorage.clear();
    localStorage.setItem('pubkey', MY_PK);
    const state = { pubkey: MY_PK, signer: 'nsec', profiles: new Map() };

    // 他人同士の Yo!（ボブ -> キャロル）
    const thirdPartyHtml = renderReplyContext(state, makeYo(BOB_PK, CAROL_PK), null, {});
    const wrap1 = document.createElement('div');
    wrap1.innerHTML = thirdPartyHtml;
    expect(wrap1.querySelector('.reply-to.reaction.profile-reaction.yo-reaction')).not.toBeNull();
    expect(wrap1.querySelector('.reply-to-author').textContent).toBe('キャロル に Yo!');
    expect(wrap1.querySelector('.btn-yo-back')).toBeNull();

    // 自分発の Yo!（自分 -> ボブ）
    const outgoingHtml = renderReplyContext(state, makeYo(MY_PK, BOB_PK), null, {});
    const wrap2 = document.createElement('div');
    wrap2.innerHTML = outgoingHtml;
    expect(wrap2.querySelector('.reply-to.reaction.profile-reaction.yo-reaction')).not.toBeNull();
    expect(wrap2.querySelector('.reply-to-author').textContent).toBe('ボブ に Yo!');
    expect(wrap2.querySelector('.btn-yo-back')).toBeNull();

    // 自分から自分への Yo!
    const selfHtml = renderReplyContext(state, makeYo(MY_PK, MY_PK), null, {});
    const wrap3 = document.createElement('div');
    wrap3.innerHTML = selfHtml;
    expect(wrap3.querySelector('.reply-to.reaction.profile-reaction.yo-reaction')).not.toBeNull();
    expect(wrap3.querySelector('.btn-yo-back')).toBeNull();
  });

  it('handles button click with stopPropagation, disabled sending state, sent feedback, and retry on failure', async () => {
    localStorage.clear();
    localStorage.setItem('pubkey', MY_PK);
    const state = { pubkey: MY_PK, signer: 'nsec', profiles: new Map() };
    const ev = makeYo(BOB_PK, MY_PK);

    // 失敗時に再試行可能へ戻ることを確認
    let resolveFirst;
    yoActionMocks.replyWithNostrYo.mockReset();
    yoActionMocks.replyWithNostrYo.mockImplementationOnce(() => new Promise((r) => { resolveFirst = r; }));

    const wrap = document.createElement('div');
    wrap.innerHTML = renderReplyContext(state, ev, null, {});
    const parentClickSpy = vi.fn();
    wrap.addEventListener('click', parentClickSpy);
    bindYoReplyButtonHandlers(wrap, state, ev);

    const btn = wrap.querySelector('.btn-yo-back');
    btn.click();

    expect(parentClickSpy).not.toHaveBeenCalled();
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toBe('送信中...');

    // 送信中の二重クリックは無視される
    btn.click();
    await vi.waitFor(() => {
      expect(yoActionMocks.replyWithNostrYo).toHaveBeenCalledTimes(1);
    });

    resolveFirst(false);
    await vi.waitFor(() => {
      expect(btn.disabled).toBe(false);
      expect(btn.textContent).toBe('Yo! を返す');
    });

    // 再試行して成功したときは送信済み状態になる
    yoActionMocks.replyWithNostrYo.mockResolvedValueOnce(true);
    btn.click();
    await vi.waitFor(() => {
      expect(btn.disabled).toBe(true);
      expect(btn.textContent).toBe('Yo! を返しました');
      expect(btn.dataset.yoState).toBe('sent');
    });
  });
});


