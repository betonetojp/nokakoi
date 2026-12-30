import { describe, expect, it, vi } from 'vitest';

vi.mock('./relay.js', () => ({
  defaultRelays: [
    { url: 'wss://relay-jp.nostr.wirednet.jp', read: true, write: true },
    { url: 'wss://yabu.me', read: true, write: true },
    { url: 'wss://relay.coinos.io', read: true, write: true },
    { url: 'wss://relay.nostr.net', read: true, write: true }
  ],
  getReadRelays: () => ['wss://relay.example'],
  getWriteRelays: () => [],
}));
vi.mock('../features/post/actions.js', () => ({
  signEventWithMode: vi.fn(),
}));
vi.mock('../utils/utils.js', () => ({
  awaitAny: vi.fn(),
}));

import { fetchLatestEvent, publishDefaultNip65RelayList } from './replaceable-event.js';
import { signEventWithMode } from '../features/post/actions.js';
import { awaitAny } from '../utils/utils.js';

describe('fetchLatestEvent', () => {
  it('reports the first event and later newer ones, then resolves the newest', async () => {
    const seen = [];
    let handlers = null;
    const pool = {
      subscribeMany(_relays, _filters, cbs) {
        handlers = cbs;
        return { close: vi.fn() };
      },
    };

    const progress = [];
    const pending = fetchLatestEvent({ pool, relays: [] }, 10005, 'aa', {
      timeout: 4000,
      onEvent: (event) => seen.push(event.id),
      onProgress: (state) => progress.push({ ...state }),
    });

    handlers.onevent({ id: 'old', created_at: 10 });
    handlers.onevent({ id: 'new', created_at: 20 });
    handlers.onevent({ id: 'older', created_at: 5 });
    handlers.onevent({ id: 'same', created_at: 20 });
    handlers.oneose();

    await expect(pending).resolves.toMatchObject({ id: 'new' });
    expect(seen).toEqual(['old', 'new']);
    expect(progress[0]).toEqual({ settled: 0, total: 1, done: false });
    expect(progress.at(-1)).toEqual({ settled: 1, total: 1, done: true });
  });

  it('breaks created_at ties by lexicographically smallest event id (NIP-01)', async () => {
    let handlers = null;
    const pool = {
      subscribeMany(_relays, _filters, cbs) {
        handlers = cbs;
        return { close: vi.fn() };
      },
    };

    const pending = fetchLatestEvent({ pool, relays: [] }, 10002, 'aa', { timeout: 4000 });
    handlers.onevent({ id: 'bbbb', created_at: 100 });
    handlers.onevent({ id: 'aaaa', created_at: 100 });
    handlers.onevent({ id: 'cccc', created_at: 100 });
    handlers.oneose();

    await expect(pending).resolves.toMatchObject({ id: 'aaaa' });
  });

  it('adds a #d filter when dTag is given', async () => {
    let capturedFilters = null;
    let handlers = null;
    const pool = {
      subscribeMany(_relays, filters, cbs) {
        capturedFilters = filters;
        handlers = cbs;
        return { close: vi.fn() };
      },
    };

    const pending = fetchLatestEvent({ pool, relays: [] }, 30078, 'aa', {
      timeout: 4000,
      dTag: 'nokakoi/notifications',
    });
    handlers.onevent({ id: 'sync', created_at: 30, tags: [['d', 'nokakoi/notifications']] });
    handlers.oneose();

    await expect(pending).resolves.toMatchObject({ id: 'sync' });
    expect(capturedFilters).toEqual([
      { kinds: [30078], authors: ['aa'], limit: 10, '#d': ['nokakoi/notifications'] },
    ]);
  });
});

describe('publishDefaultNip65RelayList', () => {
  it('omits disabled relays and emits read/write markers per NIP-65', async () => {
    const relayMod = await import('./relay.js');
    vi.spyOn(relayMod, 'getWriteRelays').mockReturnValue(['wss://both.example/']);
    signEventWithMode.mockImplementation(async (_state, draft) => ({
      ...draft,
      id: '1'.repeat(64),
      sig: '2'.repeat(128)
    }));
    awaitAny.mockResolvedValue('ok');
    const published = [];
    const state = {
      pubkey: 'a'.repeat(64),
      relays: [
        { url: 'wss://disabled.example', read: false, write: false },
        { url: 'wss://read-only.example', read: true, write: false },
        { url: 'wss://write-only.example', read: false, write: true },
        { url: 'wss://both.example', read: true, write: true }
      ],
      pool: {
        publish: vi.fn((_relays, ev) => {
          published.push(ev);
          return [Promise.resolve('ok')];
        })
      }
    };

    const res = await publishDefaultNip65RelayList(state);
    expect(res.ok).toBe(true);
    expect(published).toHaveLength(1);
    expect(published[0].kind).toBe(10002);
    expect(published[0].tags).toEqual([
      ['r', 'wss://read-only.example/', 'read'],
      ['r', 'wss://write-only.example/', 'write'],
      ['r', 'wss://both.example/']
    ]);
  });

  it('returns error when all configured relays are disabled', async () => {
    const state = {
      pubkey: 'a'.repeat(64),
      relays: [{ url: 'wss://disabled.example', read: false, write: false }],
      pool: { publish: vi.fn() }
    };

    const res = await publishDefaultNip65RelayList(state);
    expect(res).toEqual({ ok: false, error: 'No enabled relays' });
    expect(state.pool.publish).not.toHaveBeenCalled();
  });

  it('falls back to defaultRelays when state.relays is empty', async () => {
    const relayMod = await import('./relay.js');
    vi.spyOn(relayMod, 'getWriteRelays').mockReturnValue(['wss://relay-jp.nostr.wirednet.jp/']);
    signEventWithMode.mockImplementation(async (_state, draft) => ({
      ...draft,
      id: 'ev-nip65-default',
      sig: 'sig-nip65-default'
    }));
    awaitAny.mockResolvedValueOnce(true);

    const published = [];
    const state = {
      pubkey: 'a'.repeat(64),
      relays: [],
      pool: {
        publish: vi.fn((_relays, ev) => {
          published.push(ev);
          return [Promise.resolve('ok')];
        })
      }
    };

    const res = await publishDefaultNip65RelayList(state);
    expect(res.ok).toBe(true);
    expect(published).toHaveLength(1);
    expect(published[0].tags).toEqual([
      ['r', 'wss://relay-jp.nostr.wirednet.jp/'],
      ['r', 'wss://yabu.me/'],
      ['r', 'wss://relay.coinos.io/'],
      ['r', 'wss://relay.nostr.net/']
    ]);
  });
});
