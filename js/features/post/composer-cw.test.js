// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const publishNoteMock = vi.fn();

vi.mock('./actions.js', () => ({
  publishNote: (...args) => publishNoteMock(...args),
  replyToEvent: vi.fn(async () => true)
}));

vi.mock('./composer-scroll.js', () => ({
  ensureComposerScrollBehavior: vi.fn(),
  revealComposer: vi.fn(),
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
  sendChannelMessage: vi.fn(async () => {})
}));

vi.mock('./reply-recipients.js', () => ({
  getReplyRecipientsManager: vi.fn(() => null)
}));

import { setupComposerUI, getComposerCw } from './composer.js';

function mountComposerDom() {
  document.body.innerHTML = `
    <div class="composer-input-box">
      <div id="publishResult" class="composer-publish-result muted" role="status" aria-live="polite"></div>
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
    <div id="replyPreview" hidden></div>
    <div id="replyPreviewText"></div>
    <div id="replyRecipientsRow" hidden></div>
  `;
}

describe('composer CW リセット動作', () => {
  beforeEach(() => {
    publishNoteMock.mockReset();
    mountComposerDom();
    setupComposerUI(
      { signer: 'nip07', pubkey: 'a'.repeat(64) },
      { getOmochatRelays: () => [], consumeShareText: () => '' }
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    delete window.getComposerCw;
    document.body.innerHTML = '';
  });

  it('Ctrl+Enter での送信成功後にも CW トグルと理由がリセットされる', async () => {
    publishNoteMock.mockResolvedValueOnce(true);

    const cwBtn = document.getElementById('cwToggleBtn');
    const cwRow = document.getElementById('cwReasonRow');
    const cwReason = document.getElementById('cwReasonInput');
    const noteInput = document.getElementById('noteInput');

    cwBtn.click();
    cwReason.value = 'ネタバレ注意';
    cwReason.dispatchEvent(new Event('input'));

    expect(cwBtn.getAttribute('aria-pressed')).toBe('true');
    expect(cwRow.hidden).toBe(false);
    expect(getComposerCw()).toEqual({ enabled: true, reason: 'ネタバレ注意' });

    noteInput.value = 'CW付きテスト投稿';
    noteInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    await vi.waitFor(() => expect(publishNoteMock).toHaveBeenCalledTimes(1));

    expect(getComposerCw()).toBe(null);
    expect(cwBtn.getAttribute('aria-pressed')).toBe('false');
    expect(cwBtn.classList.contains('cw-active')).toBe(false);
    expect(cwRow.hidden).toBe(true);
    expect(cwReason.value).toBe('');
  });

  it('送信失敗時は CW トグルと理由が維持される', async () => {
    publishNoteMock.mockResolvedValueOnce(false);

    const cwBtn = document.getElementById('cwToggleBtn');
    const cwReason = document.getElementById('cwReasonInput');
    const noteInput = document.getElementById('noteInput');

    cwBtn.click();
    cwReason.value = '維持される理由';
    cwReason.dispatchEvent(new Event('input'));

    noteInput.value = '失敗する投稿';
    document.getElementById('publishBtn').click();
    await vi.waitFor(() => expect(publishNoteMock).toHaveBeenCalledTimes(1));

    expect(getComposerCw()).toEqual({ enabled: true, reason: '維持される理由' });
    expect(cwBtn.getAttribute('aria-pressed')).toBe('true');
    expect(document.getElementById('cwReasonRow').hidden).toBe(false);
    expect(cwReason.value).toBe('維持される理由');
  });

  it('CW 理由入力欄での Ctrl+Enter でも送信・CW リセットされる', async () => {
    publishNoteMock.mockResolvedValueOnce(true);

    const cwBtn = document.getElementById('cwToggleBtn');
    const cwRow = document.getElementById('cwReasonRow');
    const cwReason = document.getElementById('cwReasonInput');
    const noteInput = document.getElementById('noteInput');

    cwBtn.click();
    noteInput.value = '理由欄から送信';
    cwReason.value = 'ネタバレ';
    cwReason.dispatchEvent(new Event('input'));
    cwReason.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));

    await vi.waitFor(() => expect(publishNoteMock).toHaveBeenCalledTimes(1));
    expect(getComposerCw()).toBe(null);
    expect(cwBtn.getAttribute('aria-pressed')).toBe('false');
    expect(cwRow.hidden).toBe(true);
    expect(cwReason.value).toBe('');
  });

  it('送信成功メッセージは 3 秒後に自動クリアされる', async () => {
    vi.useFakeTimers();
    publishNoteMock.mockImplementationOnce(async (_state, _content, resultEl) => {
      if (resultEl) resultEl.textContent = '投稿しました';
      return true;
    });

    const noteInput = document.getElementById('noteInput');
    const resultEl = document.getElementById('publishResult');
    noteInput.value = '自動クリアテスト';
    document.getElementById('publishBtn').click();

    await vi.waitFor(() => expect(resultEl.textContent).toBe('投稿しました'));
    vi.advanceTimersByTime(2999);
    expect(resultEl.textContent).toBe('投稿しました');
    vi.advanceTimersByTime(1);
    expect(resultEl.textContent).toBe('');
  });

  it('次の文字入力で完了メッセージは即クリアされるが、エラー表示は消えない', async () => {
    publishNoteMock.mockImplementationOnce(async (_state, _content, resultEl) => {
      if (resultEl) resultEl.textContent = '投稿しました';
      return true;
    });

    const noteInput = document.getElementById('noteInput');
    const resultEl = document.getElementById('publishResult');
    noteInput.value = '1回目の投稿';
    document.getElementById('publishBtn').click();
    await vi.waitFor(() => expect(resultEl.textContent).toBe('投稿しました'));

    noteInput.value = '次';
    noteInput.dispatchEvent(new Event('input'));
    expect(resultEl.textContent).toBe('');

    publishNoteMock.mockImplementationOnce(async (_state, _content, resultEl2) => {
      if (resultEl2) resultEl2.textContent = '投稿失敗';
      return false;
    });
    document.getElementById('publishBtn').click();
    await vi.waitFor(() => expect(resultEl.textContent).toBe('投稿失敗'));

    noteInput.value = '次の修正';
    noteInput.dispatchEvent(new Event('input'));
    expect(resultEl.textContent).toBe('投稿失敗');
  });
});
