// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { reactToEvent } from './actions.js';
import { UROURO_CHANNEL_ID, urouroAchievementsStorageKey } from '../urouro/urouro-equipment.js';

const myPubkey = 'a'.repeat(64);

function makeState(publishImpl) {
  return {
    signer: 'nip07',
    pubkey: myPubkey,
    relays: [{ url: 'wss://yabu.me/', read: true, write: true }],
    pool: { publish: vi.fn(publishImpl || (() => [Promise.resolve('ok')])) }
  };
}

function readChannelReacts() {
  const raw = localStorage.getItem(urouroAchievementsStorageKey(myPubkey));
  return raw ? (JSON.parse(raw).counters.channelReacts || 0) : 0;
}

const urouroPost = {
  id: 'b'.repeat(64), kind: 42, pubkey: 'c'.repeat(64), created_at: 1000,
  content: 'うろうろの投稿', tags: [['e', UROURO_CHANNEL_ID, '', 'root']]
};

describe('reactToEvent channelReacts wiring', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('pubkey', myPubkey);
    delete window.__nostrState;
    window.nostr = {
      getPublicKey: vi.fn(async () => myPubkey),
      signEvent: vi.fn(async (draft) => ({ ...draft, id: 'e'.repeat(64), sig: 'f'.repeat(128) }))
    };
  });

  afterEach(() => {
    delete window.nostr;
    vi.restoreAllMocks();
  });

  it('counts a reaction to a urouro channel post', async () => {
    const ok = await reactToEvent(makeState(), urouroPost, '🧸');
    expect(ok).toBe(true);
    expect(readChannelReacts()).toBe(1);
  });

  it('does not count reactions to other channels or non-channel posts', async () => {
    await reactToEvent(makeState(), {
      ...urouroPost, id: 'd'.repeat(64), tags: [['e', 'other-channel-id', '', 'root']]
    }, '+');
    await reactToEvent(makeState(), {
      ...urouroPost, id: '1'.repeat(64), kind: 1
    }, '+');
    expect(readChannelReacts()).toBe(0);
  });

  it('records the count before notifying, so same-tab listeners see it (v2.3.2)', async () => {
    // 広場ビューは eventPublished の時点で保存済みカウンタを取り込むため、
    // 記録は通知より先でなければならない（後だと取り込みが古い値を読み、
    // 次の保存で上書きされて消える）
    let atNotify = null;
    const listener = () => { atNotify = readChannelReacts(); };
    window.addEventListener('nokakoi:eventPublished', listener);
    try {
      const ok = await reactToEvent(makeState(), urouroPost, '+');
      expect(ok).toBe(true);
    } finally {
      window.removeEventListener('nokakoi:eventPublished', listener);
    }
    expect(atNotify).toBe(1);
    expect(readChannelReacts()).toBe(1);
  });

  it('does not count when publishing fails', async () => {
    const state = makeState(() => [Promise.reject(new Error('relay down'))]);
    const ok = await reactToEvent(state, urouroPost, '+');
    expect(ok).toBe(false);
    expect(readChannelReacts()).toBe(0);
  });
});
