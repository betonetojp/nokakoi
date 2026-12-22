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
  notifyTabChangeForLoginPrompt,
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

  it('hides #composer and #closeComposerBtn on urouro when closed (logged-in)', () => {
    const composer = document.getElementById('composer');
    const closeBtn = document.getElementById('closeComposerBtn');

    const pubkey = 'a'.repeat(64);
    localStorage.setItem('pubkey', pubkey);
    syncComposerAuthState({ signer: 'nip07', pubkey, profiles: new Map() });
    expect(composer.hidden).toBe(true);
    expect(closeBtn.hidden).toBe(true);
    expect(isUrouroComposerOpen()).toBe(false);
  });

  it('shows the login prompt bar from the start on urouro when logged out, and reshows it after a tab round trip', () => {
    const composer = document.getElementById('composer');
    const closeBtn = document.getElementById('closeComposerBtn');
    const loginPrompt = document.getElementById('composerLoginPrompt');
    const loggedOut = { pubkey: null, profiles: new Map() };

    // 未ログインでうろうろに入った時点で案内バーが出る
    syncComposerAuthState(loggedOut);
    expect(composer.hidden).toBe(false);
    expect(loginPrompt.hidden).toBe(false);
    expect(closeBtn.hidden).toBe(false);
    expect(isUrouroComposerOpen()).toBe(true);
    expect(document.body.classList.contains('urouro-composer-open')).toBe(true);

    // ×で閉じたら、うろうろ滞在中は同期し直しても勝手に開き直さない
    closeComposerForUrouro({ clearReply: true });
    expect(composer.hidden).toBe(true);
    syncComposerAuthState(loggedOut);
    expect(composer.hidden).toBe(true);
    expect(isUrouroComposerOpen()).toBe(false);

    // タブを離れて戻ってきたら再び出る
    setActiveTab('home');
    syncComposerForTabChange('home', loggedOut);
    setActiveTab('urouro');
    syncComposerForTabChange('urouro', loggedOut);
    expect(composer.hidden).toBe(false);
    expect(loginPrompt.hidden).toBe(false);
    expect(closeBtn.hidden).toBe(false);
    expect(isUrouroComposerOpen()).toBe(true);

    // コインイベント開始時の自動クローズ相当（通常の close）でも、
    // イベント終了後の同期で勝手に開き直さず、次のタブ入場まで閉じたまま
    closeComposerForUrouro();
    expect(composer.hidden).toBe(true);
    syncComposerAuthState(loggedOut);
    expect(composer.hidden).toBe(true);
    setActiveTab('home');
    syncComposerForTabChange('home', loggedOut);
    setActiveTab('urouro');
    syncComposerForTabChange('urouro', loggedOut);
    expect(composer.hidden).toBe(false);
    expect(loginPrompt.hidden).toBe(false);

    // 閉じた直後でも投稿ボタン相当の明示オープンでは再び出る
    closeComposerForUrouro({ clearReply: true });
    expect(composer.hidden).toBe(true);
    openComposerForUrouro(loggedOut);
    expect(composer.hidden).toBe(false);
    expect(loginPrompt.hidden).toBe(false);

    // ログインすると案内バーは消え、閉じた記録もリセットされる
    const pubkey = 'a'.repeat(64);
    localStorage.setItem('pubkey', pubkey);
    closeComposerForUrouro({ clearReply: true });
    syncComposerAuthState({ signer: 'nip07', pubkey, profiles: new Map() });
    expect(loginPrompt.hidden).toBe(true);
    localStorage.clear();
    syncComposerAuthState(loggedOut);
    expect(composer.hidden).toBe(false);
    expect(loginPrompt.hidden).toBe(false);
    // 後続テストへ閉じた状態を持ち越さない
    localStorage.setItem('pubkey', pubkey);
    closeComposerForUrouro({ clearReply: true });
    syncComposerAuthState({ signer: 'nip07', pubkey, profiles: new Map() });
  });

  it('reveals the login prompt bar when returning to urouro after scroll-hiding it on another tab', () => {
    const composer = document.getElementById('composer');
    const loginPrompt = document.getElementById('composerLoginPrompt');
    const loggedOut = { pubkey: null, profiles: new Map() };

    // リレータブ等でスクロールしてバーが引っ込んだ状態
    setActiveTab('home');
    syncComposerForTabChange('home', loggedOut);
    expect(composer.hidden).toBe(false);
    composer.style.transform = 'translateY(100%)';

    // 引っ込んだままうろうろに戻ると、入場時点で引っ込みが解除されて見える
    setActiveTab('urouro');
    revealComposerMock.mockClear();
    syncComposerForTabChange('urouro', loggedOut);
    expect(composer.hidden).toBe(false);
    expect(loginPrompt.hidden).toBe(false);
    expect(isUrouroComposerOpen()).toBe(true);
    expect(revealComposerMock).toHaveBeenCalled();

    // ログイン済みで閉じている場合は、うろうろ入場で勝手に出したりしない
    const pubkey = 'a'.repeat(64);
    localStorage.setItem('pubkey', pubkey);
    const state = { signer: 'nip07', pubkey, profiles: new Map() };
    setActiveTab('home');
    syncComposerForTabChange('home', state);
    setActiveTab('urouro');
    revealComposerMock.mockClear();
    syncComposerForTabChange('urouro', state);
    expect(composer.hidden).toBe(true);
    expect(revealComposerMock).not.toHaveBeenCalled();
  });

  it('shows the login prompt bar with a close button on non-urouro tabs, closes via ×/Esc, and reshows on tab change', () => {
    const composer = document.getElementById('composer');
    const closeBtn = document.getElementById('closeComposerBtn');
    const loginPrompt = document.getElementById('composerLoginPrompt');
    const loggedOut = { pubkey: null, profiles: new Map() };
    setupComposerUI(loggedOut, { getOmochatRelays: () => [], consumeShareText: () => '' });

    // うろうろ以外でも案内バーと×が出る
    setActiveTab('home');
    syncComposerAuthState(loggedOut);
    expect(composer.hidden).toBe(false);
    expect(loginPrompt.hidden).toBe(false);
    expect(closeBtn.hidden).toBe(false);

    // ×で閉じたら、同じタブの同期では出し直さない
    closeBtn.click();
    expect(composer.hidden).toBe(true);
    syncComposerAuthState(loggedOut);
    expect(composer.hidden).toBe(true);

    // タブを切り替えると再び出る
    notifyTabChangeForLoginPrompt('global', loggedOut);
    expect(composer.hidden).toBe(false);
    expect(closeBtn.hidden).toBe(false);

    // Escでも閉じられる
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(composer.hidden).toBe(true);
    syncComposerAuthState(loggedOut);
    expect(composer.hidden).toBe(true);

    // ログイン済みではタブ切替通知で投稿窓に触れない
    const pubkey = 'a'.repeat(64);
    localStorage.setItem('pubkey', pubkey);
    const state = { signer: 'nip07', pubkey, profiles: new Map() };
    syncComposerAuthState(state);
    expect(composer.hidden).toBe(false);
    expect(loginPrompt.hidden).toBe(true);
    revealComposerMock.mockClear();
    expect(notifyTabChangeForLoginPrompt('global', state)).toBeNull();
    expect(revealComposerMock).not.toHaveBeenCalled();
    expect(composer.hidden).toBe(false);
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
