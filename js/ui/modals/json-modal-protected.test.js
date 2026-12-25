// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../utils/i18n.js', () => ({
  t: (k) => k,
  applyTranslations: vi.fn()
}));

import { showJsonModal } from './json-modal.js';

describe('json-modal NIP-70 protected notice', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="jsonModal" hidden>
        <button id="jsonClose"></button>
        <div id="jsonProtectedNotice" class="json-protected-notice d-none" role="note"></div>
        <pre id="jsonContent"></pre>
        <div id="jsonNevent" class="d-none"></div>
        <button id="jsonCopy"></button>
        <button id="jsonCopyNevent" class="d-none"></button>
        <ul id="jsonSeenOnList"></ul>
      </div>
    `;
  });

  it('shows jsonProtectedNotice for ["-"] events and hides it for normal events', () => {
    const noticeEl = document.getElementById('jsonProtectedNotice');

    showJsonModal({
      id: 'ev-prot',
      kind: 1,
      pubkey: 'a'.repeat(64),
      created_at: 1700000000,
      content: 'protected',
      tags: [['-']]
    });
    expect(noticeEl.classList.contains('d-none')).toBe(false);
    expect(noticeEl.textContent).toContain('protected.badge.title');
    expect(noticeEl.querySelector('img[src*="lock.png"]')).not.toBeNull();

    showJsonModal({
      id: 'ev-norm',
      kind: 1,
      pubkey: 'a'.repeat(64),
      created_at: 1700000001,
      content: 'normal',
      tags: []
    });
    expect(noticeEl.classList.contains('d-none')).toBe(true);
    expect(noticeEl.textContent).toBe('');
  });
});
