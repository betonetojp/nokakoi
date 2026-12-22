import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../core/relay.js', () => ({
  profileIndexerRelays: ['wss://profile.example', 'wss://profile2.example']
}));
vi.mock('../../utils/utils.js', () => ({
  truncateName: vi.fn((value) => value),
  escapeHtml: vi.fn((value) => value),
  replaceBadgeEmoji: vi.fn((value) => value)
}));
vi.mock('../../core/nostr-compat.js', () => ({
  getNip19: vi.fn(() => ({ npubEncode: vi.fn((pk) => pk) }))
}));
vi.mock('../../ui/renderers/render-helpers.js', () => ({
  evaluateMuteState: vi.fn(),
  applyMutedToneToEvent: vi.fn(),
  updateEventMuteDom: vi.fn()
}));

import { loadProfile } from './profile.js';

describe('profile indexer queue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    globalThis.localStorage = {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
      removeItem: vi.fn()
    };
    globalThis.document = {
      querySelectorAll: vi.fn(() => []),
      createElement: vi.fn()
    };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs only one profile indexer request at a time', async () => {
    let active = 0;
    let maxActive = 0;
    const pool = {
      querySync: vi.fn((_relays, filter, options) => new Promise((resolve) => {
        active++;
        maxActive = Math.max(maxActive, active);
        const author = filter.authors[0];
        setTimeout(() => {
          active--;
          resolve([{
            kind: 0,
            pubkey: author,
            created_at: 100,
            content: JSON.stringify({ name: author })
          }]);
        }, options.maxWait);
      }))
    };
    const state = {
      pool,
      profiles: new Map(),
      followPetnames: new Map(),
      pubkey: null
    };

    const first = loadProfile(state, 'alice');
    const second = loadProfile(state, 'bob');
    await Promise.resolve();
    await Promise.resolve();

    expect(pool.querySync).toHaveBeenCalledTimes(1);
    expect(pool.querySync).toHaveBeenLastCalledWith(
      ['wss://profile.example'],
      { kinds: [0], authors: ['alice'], limit: 20 },
      { maxWait: 800 }
    );

    await vi.advanceTimersByTimeAsync(799);
    expect(pool.querySync).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await first;
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(1);

    expect(pool.querySync).toHaveBeenCalledTimes(2);
    expect(pool.querySync).toHaveBeenLastCalledWith(
      ['wss://profile.example'],
      { kinds: [0], authors: ['bob'], limit: 20 },
      { maxWait: 800 }
    );
    expect(maxActive).toBe(1);

    await vi.advanceTimersByTimeAsync(800);
    await second;
    expect(active).toBe(0);
  });

  it('falls back to secondary indexer relays when primary returns no profile', async () => {
    const pool = {
      querySync: vi.fn(async (relays, filter) => {
        if (relays[0] === 'wss://profile.example') return [];
        return [{
          kind: 0,
          pubkey: filter.authors[0],
          created_at: 200,
          content: JSON.stringify({ name: 'Alice Fallback' })
        }];
      })
    };
    const state = {
      pool,
      profiles: new Map(),
      followPetnames: new Map(),
      pubkey: null
    };

    await loadProfile(state, 'alice');

    expect(pool.querySync).toHaveBeenNthCalledWith(
      1,
      ['wss://profile.example'],
      { kinds: [0], authors: ['alice'], limit: 20 },
      { maxWait: 800 }
    );
    expect(pool.querySync).toHaveBeenNthCalledWith(
      2,
      ['wss://profile2.example'],
      { kinds: [0], authors: ['alice'], limit: 20 },
      { maxWait: 1500 }
    );
    expect(state.profiles.get('alice')?.name).toBe('Alice Fallback');
  });

  it('falls back to secondary indexer relays when primary query throws', async () => {
    const pool = {
      querySync: vi.fn(async (relays, filter) => {
        if (relays[0] === 'wss://profile.example') throw new Error('primary failed');
        return [{
          kind: 0,
          pubkey: filter.authors[0],
          created_at: 300,
          content: JSON.stringify({ name: 'Alice Recovered' })
        }];
      })
    };
    const state = {
      pool,
      profiles: new Map(),
      followPetnames: new Map(),
      pubkey: null
    };

    await loadProfile(state, 'alice');

    expect(pool.querySync).toHaveBeenCalledTimes(2);
    expect(pool.querySync).toHaveBeenNthCalledWith(
      2,
      ['wss://profile2.example'],
      { kinds: [0], authors: ['alice'], limit: 20 },
      { maxWait: 1500 }
    );
    expect(state.profiles.get('alice')?.name).toBe('Alice Recovered');
  });
});
