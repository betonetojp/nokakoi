// @vitest-environment jsdom

import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const publishNoteMock = vi.fn();
const revealComposerMock = vi.fn();

vi.mock('./actions.js', () => ({
  publishNote: (...args) => publishNoteMock(...args),
  replyToEvent: vi.fn(async () => true)
}));

vi.mock('./composer-scroll.js', () => ({
  ensureComposerScrollBehavior: vi.fn(),
  revealComposer: (...args) => revealComposerMock(...args),
  syncComposerViewport: vi.fn()
}));

vi.mock('../../utils/famicom-sfx.js', () => ({
  playFamicomSfx: vi.fn()
}));

vi.mock('../emoji/custom-emoji-store.js', () => ({
  buildEmojiUrlMapFromText: vi.fn(() => new Map()),
  clearTextShortcodeRegistry: vi.fn(),
  extractEmojiTagsFromText: vi.fn(() => [])
}));

vi.mock('../channel/channel-feed.js', () => ({
  sendChannelMessage: vi.fn(async () => false)
}));

vi.mock('./reply-recipients.js', () => ({
  getReplyRecipientsManager: vi.fn(() => null)
}));

vi.mock('../../utils/i18n.js', () => ({
  t: (key) => key,
  applyTranslations: vi.fn()
}));

import {
  closeComposerForUrouro,
  getReplyTarget,
  isUrouroComposerOpen,
  openComposerForUrouro,
  setQuoteTarget,
  setReplyTarget,
  setupComposerUI,
  syncComposerAuthState,
  syncComposerForTabChange
} from './composer.js';

function mountDom(activeTab = 'urouro') {
  document.body.className = '';
  document.body.innerHTML = `
    <div class="tabs">
      <button class="tab ${activeTab === 'urouro' ? 'active' : ''}" data-tab="urouro"></button>
      <button class="tab ${activeTab === 'home' ? 'active' : ''}" data-tab="home"></button>
    </div>
    <section id="composer" class="panel composer-floating" hidden>
      <button id="closeComposerBtn" class="secondary composer-close-btn" type="button" hidden>✕</button>
      <div id="composerFormBody">
        <div id="replyContext" hidden>
          <button id="cancelReply" type="button">✕</button>
          <span class="reply-context-label">返信先:</span>
          <span id="replyContextContent"></span>
          <span id="changeGeohashLabel"></span>
        </div>
        <div id="replyRecipients" class="d-none">
          <div id="replyRecipientsChips"></div>
        </div>
        <div class="composer-header-row">
          <h2 id="composerTitle">投稿</h2>
        </div>
        <div class="composer-input-box">
          <div id="publishResult"></div>
          <textarea id="noteInput"></textarea>
        </div>
        <div class="row composer-row">
          <div class="composer-actions-left">
            <button id="publishBtn" type="button">投稿する</button>
            <button id="cwToggleBtn" type="button" aria-pressed="false">CW</button>
          </div>
          <div class="composer-actions-right">
            <button id="steganographyBtn" type="button"></button>
            <button id="ehagakiBtn" type="button">eHagaki</button>
          </div>
        </div>
        <div id="cwReasonRow" hidden>
          <input id="cwReasonInput" type="text">
        </div>
      </div>
      <div id="composerLoginPrompt" hidden>
        <button id="composerOpenLoginBtn" type="button">ログイン</button>
      </div>
    </section>
  `;
}

function setActiveTab(tabId) {
  document.querySelectorAll('.tabs .tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });
}

describe('composer urouro drawer controls', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mountDom('urouro');
    closeComposerForUrouro({ clearReply: true });
  });

  afterEach(() => {
    closeComposerForUrouro({ clearReply: true });
    vi.useRealTimers();
  });

  it('hides #composer and #closeComposerBtn on urouro when closed (both logged-out and logged-in)', () => {
    syncComposerAuthState({ pubkey: null, profiles: new Map() });
    const composer = document.getElementById('composer');
    const closeBtn = document.getElementById('closeComposerBtn');
    expect(composer.hidden).toBe(true);
    expect(closeBtn.hidden).toBe(true);
    expect(isUrouroComposerOpen()).toBe(false);

    const pubkey = 'a'.repeat(64);
    localStorage.setItem('pubkey', pubkey);
    syncComposerAuthState({ signer: 'nip07', pubkey, profiles: new Map() });
    expect(composer.hidden).toBe(true);
    expect(closeBtn.hidden).toBe(true);
  });

  it('opens #composer via openComposerForUrouro and rejects read-only accounts', () => {
    const pubkey = 'a'.repeat(64);
    localStorage.setItem('pubkey', pubkey);

    // Read-only account cannot open composer
    const roState = { signer: 'read-only', pubkey, profiles: new Map() };
    openComposerForUrouro(roState);
    expect(isUrouroComposerOpen()).toBe(false);
    expect(document.getElementById('composer').hidden).toBe(true);
    expect(document.body.classList.contains('urouro-composer-open')).toBe(false);

    // Writable account opens composer
    const state = { signer: 'nip07', pubkey, profiles: new Map() };
    const events = [];
    const listener = (e) => events.push(e.detail);
    window.addEventListener('urouro:composerStateChanged', listener);

    openComposerForUrouro(state);
    expect(isUrouroComposerOpen()).toBe(true);
    expect(document.getElementById('composer').hidden).toBe(false);
    expect(document.getElementById('closeComposerBtn').hidden).toBe(false);
    expect(document.body.classList.contains('urouro-composer-open')).toBe(true);
    expect(revealComposerMock).toHaveBeenCalled();
    expect(events.at(-1)).toEqual({ open: true });

    window.removeEventListener('urouro:composerStateChanged', listener);
  });

  it('closes #composer via #closeComposerBtn while preserving draft and clearing reply target', () => {
    const pubkey = 'a'.repeat(64);
    localStorage.setItem('pubkey', pubkey);
    const state = { signer: 'nip07', pubkey, profiles: new Map() };
    setupComposerUI(state, { getOmochatRelays: () => [], consumeShareText: () => '' });

    setReplyTarget(state, { id: 'ev1', pubkey: 'b'.repeat(64), content: '元の投稿' }, null);
    expect(isUrouroComposerOpen()).toBe(true);
    expect(getReplyTarget()).toBeTruthy();

    const noteInput = document.getElementById('noteInput');
    noteInput.value = '書きかけの下書き';

    document.getElementById('closeComposerBtn').click();

    expect(isUrouroComposerOpen()).toBe(false);
    expect(document.getElementById('composer').hidden).toBe(true);
    expect(document.getElementById('closeComposerBtn').hidden).toBe(true);
    expect(document.body.classList.contains('urouro-composer-open')).toBe(false);
    expect(getReplyTarget()).toBeNull();
    expect(noteInput.value).toBe('書きかけの下書き');
  });

  it('closeComposerForUrouro() without options preserves draft and reply target (coin event auto-close path)', () => {
    const pubkey = 'a'.repeat(64);
    localStorage.setItem('pubkey', pubkey);
    const state = { signer: 'nip07', pubkey, profiles: new Map() };
    setupComposerUI(state, { getOmochatRelays: () => [], consumeShareText: () => '' });

    setReplyTarget(state, { id: 'ev1', pubkey: 'b'.repeat(64), content: '元の投稿' }, null);
    expect(isUrouroComposerOpen()).toBe(true);
    expect(getReplyTarget()).toBeTruthy();

    const noteInput = document.getElementById('noteInput');
    noteInput.value = '書きかけの下書き';

    // コインイベント開始時の自動クローズが使う呼び方（オプションなし）
    closeComposerForUrouro();

    expect(isUrouroComposerOpen()).toBe(false);
    expect(document.getElementById('composer').hidden).toBe(true);
    expect(noteInput.value).toBe('書きかけの下書き');
    // ×ボタンと違い、自動クローズでは返信先も残す
    expect(getReplyTarget()).toBeTruthy();

    // 開き直しても下書きが残っている
    openComposerForUrouro(state);
    expect(isUrouroComposerOpen()).toBe(true);
    expect(document.getElementById('composer').hidden).toBe(false);
    expect(noteInput.value).toBe('書きかけの下書き');
  });

  it('opens on quote and retracts automatically after successful publishNote on urouro', async () => {
    const pubkey = 'a'.repeat(64);
    localStorage.setItem('pubkey', pubkey);
    const state = { signer: 'nip07', pubkey, profiles: new Map() };
    setupComposerUI(state, { getOmochatRelays: () => [], consumeShareText: () => '' });

    setQuoteTarget(state, { id: 'ev2', pubkey: 'b'.repeat(64), content: '引用先' }, null);
    expect(isUrouroComposerOpen()).toBe(true);
    expect(document.getElementById('composer').hidden).toBe(false);

    publishNoteMock.mockResolvedValue(true);
    document.getElementById('noteInput').value = 'うろうろから投稿！';
    document.getElementById('publishBtn').click();

    await vi.waitFor(() => expect(isUrouroComposerOpen()).toBe(false));
    expect(document.getElementById('composer').hidden).toBe(true);
    expect(document.body.classList.contains('urouro-composer-open')).toBe(false);
  });

  it('restores #composer and hides #closeComposerBtn when leaving urouro via syncComposerForTabChange', () => {
    const pubkey = 'a'.repeat(64);
    localStorage.setItem('pubkey', pubkey);
    const state = { signer: 'nip07', pubkey, profiles: new Map() };

    openComposerForUrouro(state);
    expect(isUrouroComposerOpen()).toBe(true);
    expect(document.getElementById('closeComposerBtn').hidden).toBe(false);

    setActiveTab('home');
    revealComposerMock.mockClear();
    syncComposerForTabChange('home', state);

    expect(isUrouroComposerOpen()).toBe(false);
    expect(document.getElementById('composer').hidden).toBe(false);
    expect(document.getElementById('closeComposerBtn').hidden).toBe(true);
    expect(document.body.classList.contains('urouro-composer-open')).toBe(false);
    expect(revealComposerMock).toHaveBeenCalled();

    setActiveTab('urouro');
    syncComposerForTabChange('urouro', state);
    expect(document.getElementById('composer').hidden).toBe(true);
  });
});
