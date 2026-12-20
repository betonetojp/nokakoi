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

  it('does not count when publishing fails', async () => {
    const state = makeState(() => [Promise.reject(new Error('relay down'))]);
    const ok = await reactToEvent(state, urouroPost, '+');
    expect(ok).toBe(false);
    expect(readChannelReacts()).toBe(0);
  });
});
