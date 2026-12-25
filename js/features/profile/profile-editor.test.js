// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  fetchLatestEventMock,
  backupEventMock,
  publishReplaceableEventMock,
  describeLatestFetchProgressMock,
  showToastMock
} = vi.hoisted(() => ({
  fetchLatestEventMock: vi.fn(),
  backupEventMock: vi.fn(),
  publishReplaceableEventMock: vi.fn(),
  describeLatestFetchProgressMock: vi.fn((progress) => progress?.done ? '取得完了' : '最新を確認中...'),
  showToastMock: vi.fn()
}));

vi.mock('../../core/replaceable-event.js', () => ({
  fetchLatestEvent: fetchLatestEventMock,
  backupEvent: backupEventMock,
  publishReplaceableEvent: publishReplaceableEventMock,
  describeLatestFetchProgress: describeLatestFetchProgressMock
}));

vi.mock('../../utils/utils.js', () => ({
  renderIconHtml: vi.fn(() => ''),
  showToast: showToastMock,
  // profile.js（renderProfileEmojiText）が使う分
  escapeHtml: (s) => String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;'),
  truncateName: (s) => String(s ?? ''),
  replaceBadgeEmoji: (s) => String(s ?? '')
}));

vi.mock('../../utils/i18n.js', () => ({
  t: (key, params) => {
    if (key === 'editor.common.failed') return `失敗: ${params?.msg || ''}`;
    if (key === 'editor.common.success') return '保存しました';
    if (key === 'editor.common.publishing') return '発行中...';
    if (key === 'editor.common.confirm_publish') return '公開する';
    if (key === 'editor.common.cancel') return 'キャンセル';
    return key;
  }
}));

vi.mock('../../core/nostr-compat.js', () => ({
  getNip19: vi.fn(() => null)
}));

vi.mock('../../ui/modals/modals.js', () => ({
  showConfirmModal: vi.fn(),
  showAlertModal: vi.fn()
}));

import { setCustomEmojis, resetAppContextForTests } from '../../core/app-context.js';
import { addCustomEmojiVariant } from '../emoji/custom-emoji-store.js';
import { openProfileEditor, parseBirthdayFields, mergeProfileEmojiTags, buildProfileEmojiPreviewHtml } from './profile-editor.js';

function flushMicrotasks() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('profile-editor save behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('pubkey', 'b'.repeat(64));
    document.body.innerHTML = `
      <div id="profileEditModal" hidden>
        <div id="profileEditStatus"></div>
        <div id="profileEditContent"></div>
        <button id="profileEditSaveBtn" type="button">保存</button>
        <button id="profileEditCancelBtn" type="button">キャンセル</button>
        <button id="profileEditClose" type="button">×</button>
      </div>
    `;
  });

  it('allows saving while fetchLatestEvent is still pending, shows error toast, and ignores late onProgress updates while saving', async () => {
    let resolveFetch;
    let capturedOnEvent;
    let capturedOnProgress;

    fetchLatestEventMock.mockImplementation((_state, _kind, _pubkey, options) => {
      capturedOnEvent = options.onEvent;
      capturedOnProgress = options.onProgress;
      return new Promise((resolve) => {
        resolveFetch = resolve;
      });
    });

    let resolvePublish;
    publishReplaceableEventMock.mockImplementation(() => new Promise((resolve) => {
      resolvePublish = resolve;
    }));

    const state = { profiles: new Map() };
    const openPromise = openProfileEditor(state);
    await flushMicrotasks();

    const saveBtn = document.getElementById('profileEditSaveBtn');
    const statusEl = document.getElementById('profileEditStatus');
    expect(saveBtn.disabled).toBe(true);

    // Emit an initial event before fetchLatestEvent finishes
    capturedOnEvent({
      kind: 0,
      created_at: 100,
      content: JSON.stringify({ name: 'alice' })
    });

    expect(saveBtn.disabled).toBe(false);

    // Click save while fetch is still pending
    saveBtn.click();
    const confirmBtn = document.querySelector('.editor-confirm-dialog button:not(.secondary)');
    expect(confirmBtn).not.toBeNull();
    confirmBtn.click();

    await flushMicrotasks();
    expect(publishReplaceableEventMock).toHaveBeenCalledTimes(1);
    expect(statusEl.textContent).toBe('発行中...');

    // Late progress callback must not overwrite saving status
    capturedOnProgress({ settled: 1, total: 2, done: false });
    expect(statusEl.textContent).toBe('発行中...');

    // Resolve publish with failure
    resolvePublish({ ok: false, error: 'user rejected' });
    await vi.waitFor(() => {
      expect(saveBtn.disabled).toBe(false);
    });

    expect(statusEl.textContent).toBe('失敗: user rejected');
    expect(showToastMock).toHaveBeenCalledWith(
      '失敗: user rejected',
      expect.objectContaining({ type: 'error' })
    );

    resolveFetch(null);
    await openPromise;
  });

  it('prevents duplicate publishReplaceableEvent calls on double click and re-enables save button afterward', async () => {
    fetchLatestEventMock.mockResolvedValue({
      kind: 0,
      created_at: 100,
      content: JSON.stringify({ name: 'alice' })
    });

    let resolvePublish;
    publishReplaceableEventMock.mockImplementation(() => new Promise((resolve) => {
      resolvePublish = resolve;
    }));

    const state = { profiles: new Map() };
    await openProfileEditor(state);

    const saveBtn = document.getElementById('profileEditSaveBtn');
    expect(saveBtn.disabled).toBe(false);

    // Rapid double click
    saveBtn.click();
    saveBtn.click();

    const confirmDialogs = document.querySelectorAll('.editor-confirm-dialog');
    expect(confirmDialogs.length).toBe(1);
    expect(saveBtn.disabled).toBe(true);

    const confirmBtn = confirmDialogs[0].querySelector('button:not(.secondary)');
    confirmBtn.click();
    saveBtn.click();

    await flushMicrotasks();
    expect(publishReplaceableEventMock).toHaveBeenCalledTimes(1);

    resolvePublish({ ok: false, error: 'timeout' });
    await vi.waitFor(() => {
      expect(saveBtn.disabled).toBe(false);
    });
  });

  it('preserves existing kind:0 tags such as NIP-30 emoji and NIP-39 i tags when saving', async () => {
    const existingTags = [
      ['emoji', 'cat', 'https://example.com/cat.png'],
      ['i', 'github:alice', 'gist123']
    ];
    fetchLatestEventMock.mockResolvedValue({
      kind: 0,
      created_at: 100,
      tags: existingTags,
      content: JSON.stringify({ name: 'alice' })
    });
    publishReplaceableEventMock.mockResolvedValue({ ok: true });

    const state = { profiles: new Map() };
    await openProfileEditor(state);

    const saveBtn = document.getElementById('profileEditSaveBtn');
    saveBtn.click();
    const confirmBtn = document.querySelector('.editor-confirm-dialog button:not(.secondary)');
    confirmBtn.click();

    await flushMicrotasks();
    expect(publishReplaceableEventMock).toHaveBeenCalledTimes(1);
    const draft = publishReplaceableEventMock.mock.calls[0][1];
    expect(draft.tags).toEqual(existingTags);
    expect(draft.tags).not.toBe(existingTags);
  });

  it('validates birthday fields and merges NIP-30 emoji tags without removing existing tags', () => {
    expect(parseBirthdayFields({ year: '', month: '', day: '' })).toEqual({ ok: true, value: null });
    expect(parseBirthdayFields({ year: '2000', month: '02', day: '29' })).toEqual({ ok: true, value: { year: 2000, month: 2, day: 29 } });
    expect(parseBirthdayFields({ year: '2001', month: '2', day: '29' })).toEqual({ ok: false, error: 'invalid_birthday' });
    expect(parseBirthdayFields({ month: '12', day: '25' })).toEqual({ ok: true, value: { month: 12, day: 25 } });
    expect(parseBirthdayFields({ month: '13', day: '1' })).toEqual({ ok: false, error: 'invalid_birthday' });

    const emojiMap = new Map();
    addCustomEmojiVariant(emojiMap, 'blobcat', 'https://example.com/blobcat.png');
    addCustomEmojiVariant(emojiMap, 'cat', 'https://example.com/new-cat.png');
    const existing = [
      ['emoji', 'cat', 'https://example.com/existing-cat.png'],
      ['i', 'github:alice', 'gist123']
    ];
    const merged = mergeProfileEmojiTags(existing, { display_name: 'Alice :cat:', about: 'hi :blobcat:' }, emojiMap);
    expect(merged).toEqual([
      ['emoji', 'cat', 'https://example.com/existing-cat.png'],
      ['i', 'github:alice', 'gist123'],
      ['emoji', 'blobcat', 'https://example.com/blobcat.png']
    ]);
  });

  it('saves birthday and bot flag, rejects invalid birthday, clears fields when empty, and auto-adds NIP-30 emoji tags', async () => {
    resetAppContextForTests();
    const emojiMap = new Map();
    addCustomEmojiVariant(emojiMap, 'wave', 'https://example.com/wave.png');
    setCustomEmojis(emojiMap);

    fetchLatestEventMock.mockResolvedValue({
      kind: 0,
      created_at: 100,
      tags: [['emoji', 'cat', 'https://example.com/cat.png'], ['i', 'github:alice', 'gist1']],
      content: JSON.stringify({
        display_name: 'Alice :wave:',
        name: 'alice',
        birthday: { year: 1990, month: 5, day: 10 },
        bot: false
      })
    });
    publishReplaceableEventMock.mockResolvedValue({ ok: true });

    const state = { profiles: new Map() };
    await openProfileEditor(state);

    const yearInput = document.querySelector('[data-birthday-part="year"]');
    const monthInput = document.querySelector('[data-birthday-part="month"]');
    const dayInput = document.querySelector('[data-birthday-part="day"]');
    const botCheckbox = document.querySelector('.editor-checkbox-input[data-key="bot"]');
    const saveBtn = document.getElementById('profileEditSaveBtn');

    expect(yearInput.value).toBe('1990');
    expect(monthInput.value).toBe('5');
    expect(dayInput.value).toBe('10');
    expect(botCheckbox.checked).toBe(false);

    // Invalid month aborts without publishing
    monthInput.value = '13';
    saveBtn.click();
    await flushMicrotasks();
    expect(publishReplaceableEventMock).not.toHaveBeenCalled();
    expect(showToastMock).toHaveBeenCalledWith(
      'editor.profile.birthday_invalid',
      expect.objectContaining({ type: 'error' })
    );

    // Valid partial birthday + bot: true + auto-added :wave: emoji tag
    yearInput.value = '';
    monthInput.value = '12';
    dayInput.value = '25';
    botCheckbox.checked = true;
    saveBtn.click();
    document.querySelector('.editor-confirm-dialog button:not(.secondary)').click();
    await flushMicrotasks();

    expect(publishReplaceableEventMock).toHaveBeenCalledTimes(1);
    const draft1 = publishReplaceableEventMock.mock.calls[0][1];
    expect(JSON.parse(draft1.content)).toMatchObject({
      display_name: 'Alice :wave:',
      birthday: { month: 12, day: 25 },
      bot: true
    });
    expect(draft1.tags).toEqual([
      ['emoji', 'cat', 'https://example.com/cat.png'],
      ['i', 'github:alice', 'gist1'],
      ['emoji', 'wave', 'https://example.com/wave.png']
    ]);
    expect(state.profiles.get('b'.repeat(64))._tags).toEqual(draft1.tags);

    // Wait for dynamic imports and finally() block to re-enable saveBtn
    await vi.waitFor(() => {
      expect(saveBtn.disabled).toBe(false);
    });

    // Clearing birthday and unchecking bot removes both keys
    publishReplaceableEventMock.mockClear();
    yearInput.value = '';
    monthInput.value = '';
    dayInput.value = '';
    botCheckbox.checked = false;
    saveBtn.click();
    document.querySelector('.editor-confirm-dialog button:not(.secondary)').click();
    await flushMicrotasks();

    const draft2 = publishReplaceableEventMock.mock.calls[0][1];
    const parsed2 = JSON.parse(draft2.content);
    expect(parsed2.birthday).toBeUndefined();
    expect(parsed2.bot).toBeUndefined();

    resetAppContextForTests();
  });

  it('shows a live custom-emoji preview under display_name/name/about while typing', async () => {
    resetAppContextForTests();
    const emojiMap = new Map();
    addCustomEmojiVariant(emojiMap, 'wave', 'https://example.com/wave.png');
    setCustomEmojis(emojiMap);

    fetchLatestEventMock.mockResolvedValue({
      kind: 0,
      created_at: 100,
      tags: [['emoji', 'cat', 'https://example.com/cat.png']],
      content: JSON.stringify({ display_name: 'Alice', name: 'alice', about: 'hi' })
    });

    const state = { profiles: new Map() };
    await openProfileEditor(state);

    const previewFor = (key) => document.querySelector(`.editor-emoji-preview[data-preview-for="${key}"]`);
    const inputFor = (key) => document.querySelector(`.editor-input[data-key="${key}"]`);
    const typeIn = (key, value) => {
      const inp = inputFor(key);
      inp.value = value;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    };

    // ショートコードが無ければプレビューは出ない
    expect(previewFor('display_name').hidden).toBe(true);
    expect(previewFor('name').hidden).toBe(true);
    expect(previewFor('about').hidden).toBe(true);
    // プレビュー対象外フィールドにはプレビュー要素自体が無い
    expect(previewFor('picture')).toBeNull();

    // 登録済みショートコードは画像化される（保存時に補完されるタグで描画）
    typeIn('display_name', 'Alice :wave:');
    expect(previewFor('display_name').hidden).toBe(false);
    expect(previewFor('display_name').querySelector('img[src="https://example.com/wave.png"]')).not.toBeNull();

    // 既存 kind:0 タグのショートコードも画像化される
    typeIn('about', 'hi :cat:');
    expect(previewFor('about').querySelector('img[src="https://example.com/cat.png"]')).not.toBeNull();

    // 未登録ショートコードはプレビューを出さない（表示される時だけ出ることでタイポ・未登録に気付ける）
    typeIn('name', 'alice :nope:');
    expect(previewFor('name').hidden).toBe(true);
    expect(previewFor('name').querySelector('img')).toBeNull();

    // 時刻表記などコロンが2個あるだけの通常テキストでも開かない
    typeIn('about', '12:30:00');
    expect(previewFor('about').hidden).toBe(true);
    expect(previewFor('about').querySelector('img')).toBeNull();

    // '+' を含むショートコードも描画される
    addCustomEmojiVariant(emojiMap, '+1', 'https://example.com/plus1.png');
    typeIn('display_name', 'Alice :+1:');
    expect(previewFor('display_name').hidden).toBe(false);
    expect(previewFor('display_name').querySelector('img[src="https://example.com/plus1.png"]')).not.toBeNull();

    // ショートコードを消すとプレビューも消える
    typeIn('display_name', 'Alice');
    expect(previewFor('display_name').hidden).toBe(true);

    resetAppContextForTests();
  });

  it('buildProfileEmojiPreviewHtml returns empty unless an emoji img is rendered and escapes HTML', () => {
    expect(buildProfileEmojiPreviewHtml('Alice', [], { display_name: 'Alice' })).toBe('');
    expect(buildProfileEmojiPreviewHtml('', [], {})).toBe('');
    expect(buildProfileEmojiPreviewHtml('12:30:00', [], { about: '12:30:00' })).toBe('');
    expect(buildProfileEmojiPreviewHtml(':nope:', [], { name: ':nope:' })).toBe('');
    expect(buildProfileEmojiPreviewHtml('<img src=x>', [], { about: '<img src=x>' })).toBe('');
    const html = buildProfileEmojiPreviewHtml(
      '<b>:cat:</b>',
      [['emoji', 'cat', 'https://example.com/cat.png']],
      { display_name: '<b>:cat:</b>' }
    );
    expect(html).toContain('&lt;b&gt;');
    expect(html).toContain('<img');
    expect(html).toContain('src="https://example.com/cat.png"');
  });
});
