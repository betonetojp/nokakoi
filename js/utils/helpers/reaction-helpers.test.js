// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import {
  resolveReactionCustomEmoji,
  buildReactionEmojiTags,
  buildStoredReactionValue,
  NOKAKOI_DEFAULT_ICON_URL,
  isRelativeOrLocalEmojiUrl,
} from './reaction-helpers.js';
import { registerTextShortcodeVariant, clearTextShortcodeRegistry } from '../../features/emoji/custom-emoji-store.js';
import { formatReaction, setReactionDisplay } from '../../ui/renderers/reaction-renderer.js';

describe('reaction-helpers: :nokakoi: resolution', () => {
  it('resolves :nokakoi: to an absolute public https URL', () => {
    const resolved = resolveReactionCustomEmoji(':nokakoi:');
    expect(resolved).not.toBeNull();
    expect(resolved.shortcode).toBe('nokakoi');
    expect(resolved.url).toBe(NOKAKOI_DEFAULT_ICON_URL);
    expect(resolved.url.startsWith('https://')).toBe(true);
  });

  it('builds emoji tags with absolute URL for :nokakoi:', () => {
    const tags = buildReactionEmojiTags(':nokakoi:');
    expect(tags).toEqual([['emoji', 'nokakoi', NOKAKOI_DEFAULT_ICON_URL]]);
  });

  it('normalizes legacy relative icon/nokakoi.png tag to absolute URL', () => {
    const legacyReaction = {
      content: ':nokakoi:',
      emojiTags: [['emoji', 'nokakoi', 'icon/nokakoi.png']]
    };
    const resolved = resolveReactionCustomEmoji(legacyReaction);
    expect(resolved.url).toBe(NOKAKOI_DEFAULT_ICON_URL);

    const stored = buildStoredReactionValue(legacyReaction);
    expect(stored.emojiTags).toEqual([['emoji', 'nokakoi', NOKAKOI_DEFAULT_ICON_URL]]);
  });

  it('upgrades registered legacy icon/nokakoi.png to absolute URL', () => {
    registerTextShortcodeVariant('nokakoi', { url: 'icon/nokakoi.png' });
    const resolved = resolveReactionCustomEmoji(':nokakoi:');
    expect(resolved.url).toBe(NOKAKOI_DEFAULT_ICON_URL);
    expect(resolved.url.startsWith('https://')).toBe(true);
    clearTextShortcodeRegistry();
  });
});

describe('reaction-renderer: :nokakoi: display', () => {
  it('formats :nokakoi: into img tag with absolute URL even without explicit emojiTags', () => {
    const html = formatReaction(':nokakoi:');
    expect(html).toContain('src="https://nokakoi.com/app/icon/nokakoi.png"');
    expect(html).toContain('class="custom-emoji"');
  });

  it('formats :nokakoi: with legacy relative tag by upgrading to absolute URL', () => {
    const html = formatReaction(':nokakoi:', [['emoji', 'nokakoi', 'icon/nokakoi.png']]);
    expect(html).toContain('src="https://nokakoi.com/app/icon/nokakoi.png"');
    expect(html).not.toContain('src="icon/nokakoi.png"');
  });

  it('updates reaction button with absolute URL image for :nokakoi:', () => {
    const btn = document.createElement('button');
    setReactionDisplay(btn, ':nokakoi:', [['emoji', 'nokakoi', 'icon/nokakoi.png']]);
    const img = btn.querySelector('img');
    expect(img).not.toBeNull();
    expect(img.src).toBe(NOKAKOI_DEFAULT_ICON_URL);
  });
});

describe('isRelativeOrLocalEmojiUrl', () => {
  it('identifies relative and scheme-less paths as non-public', () => {
    expect(isRelativeOrLocalEmojiUrl('')).toBe(true);
    expect(isRelativeOrLocalEmojiUrl(null)).toBe(true);
    expect(isRelativeOrLocalEmojiUrl('icon/nokakoi.png')).toBe(true);
    expect(isRelativeOrLocalEmojiUrl('/media/nokakoi.png')).toBe(true);
    expect(isRelativeOrLocalEmojiUrl('file:///C:/test.png')).toBe(true);
  });

  it('identifies localhost and loopback addresses as non-public', () => {
    expect(isRelativeOrLocalEmojiUrl('http://localhost:3000/emoji.png')).toBe(true);
    expect(isRelativeOrLocalEmojiUrl('https://127.0.0.1:8080/emoji.png')).toBe(true);
    expect(isRelativeOrLocalEmojiUrl('http://0.0.0.0/emoji.png')).toBe(true);
    expect(isRelativeOrLocalEmojiUrl('http://myserver.local/emoji.png')).toBe(true);
  });

  it('identifies valid public https/http URLs as public and safe', () => {
    expect(isRelativeOrLocalEmojiUrl('https://nokakoi.com/media/nokakoi.png')).toBe(false);
    expect(isRelativeOrLocalEmojiUrl('https://nokakoi.com/app/icon/nokakoi.png')).toBe(false);
    expect(isRelativeOrLocalEmojiUrl('https://betonetojp.github.io/nokakoi/icon/nokakoi.png')).toBe(false);
    expect(isRelativeOrLocalEmojiUrl('http://example.com/custom.png')).toBe(false);
  });
});

describe('NIP-30 emoji tag coordinate output', () => {
  it('emits 4th coordinate only for kind:30030 emoji sets, omitting 10030 addresses', async () => {
    const { buildEmojiTag } = await import('../../features/emoji/custom-emoji-store.js');
    const pk = 'a'.repeat(64);
    const setAddr = `30030:${pk}:faces`;
    const listAddr = `10030:${pk}:`;

    expect(buildEmojiTag('smile', { url: 'https://example.com/smile.png', address: setAddr }))
      .toEqual(['emoji', 'smile', 'https://example.com/smile.png', setAddr]);
    expect(buildEmojiTag('smile', { url: 'https://example.com/smile.png', address: listAddr }))
      .toEqual(['emoji', 'smile', 'https://example.com/smile.png']);

    registerTextShortcodeVariant('setemoji', { url: 'https://example.com/set.png', address: setAddr });
    registerTextShortcodeVariant('listemoji', { url: 'https://example.com/list.png', address: listAddr });
    try {
      expect(buildReactionEmojiTags(':setemoji:'))
        .toEqual([['emoji', 'setemoji', 'https://example.com/set.png', setAddr]]);
      expect(buildReactionEmojiTags(':listemoji:'))
        .toEqual([['emoji', 'listemoji', 'https://example.com/list.png']]);
    } finally {
      clearTextShortcodeRegistry();
    }
  });
});
