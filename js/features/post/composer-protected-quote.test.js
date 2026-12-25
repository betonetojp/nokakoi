// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../utils/i18n.js', () => ({
  t: (k) => k,
  applyTranslations: vi.fn()
}));

import { setQuoteTarget, setReplyTarget, clearReplyTarget, getQuoteMode } from './composer.js';

describe('composer NIP-70 protected quote notice', () => {
  const state = { signer: 'nsec', pubkey: 'a'.repeat(64), profiles: new Map() };

  beforeEach(() => {
    document.body.innerHTML = `
      <div id="composer" hidden>
        <div id="composerFormBody">
          <div id="replyContext" hidden>
            <span class="reply-context-label"></span>
            <span id="replyContextContent"></span>
            <button id="cancelReply" style="display:none;"></button>
            <span id="changeGeohashLabel" style="display:none;"></span>
          </div>
          <div id="quoteProtectedNotice" class="composer-protected-notice" hidden role="note"></div>
          <div id="composerTitle"></div>
          <textarea id="noteInput"></textarea>
        </div>
      </div>
    `;
    localStorage.clear();
  });

  it('shows notice when quoting a protected event without blocking quote mode, and hides it otherwise', () => {
    const noticeEl = document.getElementById('quoteProtectedNotice');
    const protectedEv = { id: 'ev-prot', kind: 1, pubkey: 'b'.repeat(64), content: 'secret', tags: [['-']] };
    const normalEv = { id: 'ev-norm', kind: 1, pubkey: 'b'.repeat(64), content: 'public', tags: [] };

    const res = setQuoteTarget(state, protectedEv, null);
    expect(res).not.toBe(false);
    expect(getQuoteMode()).toBe(true);
    expect(noticeEl.hidden).toBe(false);
    expect(noticeEl.textContent).toContain('protected.quote_notice');
    expect(noticeEl.querySelector('img[src*="lock.png"]')).not.toBeNull();

    setReplyTarget(state, protectedEv, null);
    expect(noticeEl.hidden).toBe(true);
    expect(noticeEl.textContent).toBe('');

    setQuoteTarget(state, protectedEv, null);
    expect(noticeEl.hidden).toBe(false);
    setQuoteTarget(state, normalEv, null);
    expect(noticeEl.hidden).toBe(true);

    setQuoteTarget(state, protectedEv, null);
    expect(noticeEl.hidden).toBe(false);
    clearReplyTarget();
    expect(noticeEl.hidden).toBe(true);
  });
});
