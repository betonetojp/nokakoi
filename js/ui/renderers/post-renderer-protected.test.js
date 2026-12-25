// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  showConfirmModal: vi.fn()
}));

vi.mock('../../utils/i18n.js', () => ({
  t: (k) => k,
  applyTranslations: vi.fn()
}));

vi.mock('../modals/modals.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    showConfirmModal: mocks.showConfirmModal
  };
});

import { renderEvent, setupRepostButton } from './post-renderer.js';

describe('post-renderer NIP-70 protected event UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = '';
    localStorage.clear();
  });

  it('renders protected-event-badge with lock icon and tooltip only for ["-"] events', () => {
    const pubkey = 'a'.repeat(64);
    localStorage.setItem('pubkey', pubkey);
    const state = { signer: 'nsec', pubkey, profiles: new Map() };
    const nip19 = { npubEncode: (pk) => 'npub1' + pk };
    const settingsManager = { get: vi.fn() };

    const protectedEl = renderEvent(
      state,
      { id: 'ev-prot', kind: 1, pubkey: 'b'.repeat(64), content: 'secret', tags: [['-']] },
      nip19,
      {},
      settingsManager,
      vi.fn(),
      vi.fn(),
      vi.fn()
    );
    const badge = protectedEl.querySelector('.protected-event-badge');
    expect(badge).not.toBeNull();
    expect(badge.getAttribute('title')).toBe('protected.badge.title');
    expect(badge.getAttribute('aria-label')).toBe('protected.badge.label');
    expect(badge.querySelector('img[src*="lock.png"]')).not.toBeNull();

    const normalEl = renderEvent(
      state,
      { id: 'ev-norm', kind: 1, pubkey: 'b'.repeat(64), content: 'public', tags: [] },
      nip19,
      {},
      settingsManager,
      vi.fn(),
      vi.fn(),
      vi.fn()
    );
    expect(normalEl.querySelector('.protected-event-badge')).toBeNull();
  });

  it('adds notice to repost confirm modal for protected events and still allows reposting', async () => {
    const state = { signer: 'nsec', pubkey: 'a'.repeat(64), profiles: new Map() };
    const repostEvent = vi.fn(async () => true);

    const protectedEv = { id: 'ev-prot', kind: 1, pubkey: 'b'.repeat(64), content: 'secret', tags: [['-']] };
    const container1 = document.createElement('div');
    container1.innerHTML = '<button class="btn-repost">Repost</button>';
    setupRepostButton(container1, protectedEv, repostEvent, state);
    await container1.querySelector('.btn-repost').onclick({ stopPropagation: vi.fn() });

    expect(mocks.showConfirmModal).toHaveBeenCalledTimes(1);
    const [title1, msg1, onYes1] = mocks.showConfirmModal.mock.calls[0];
    expect(title1).toBe('repost.confirm.title');
    expect(msg1).toBe('repost.confirm.message\n\nprotected.repost_notice');
    await onYes1();
    expect(repostEvent).toHaveBeenCalledWith(protectedEv);

    mocks.showConfirmModal.mockClear();
    const normalEv = { id: 'ev-norm', kind: 1, pubkey: 'b'.repeat(64), content: 'public', tags: [] };
    const container2 = document.createElement('div');
    container2.innerHTML = '<button class="btn-repost">Repost</button>';
    setupRepostButton(container2, normalEv, repostEvent, state);
    await container2.querySelector('.btn-repost').onclick({ stopPropagation: vi.fn() });

    expect(mocks.showConfirmModal.mock.calls[0][1]).toBe('repost.confirm.message');
  });
});
