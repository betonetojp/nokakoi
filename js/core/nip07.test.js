// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  DEFAULT_NIP07_TIMEOUT_MS,
  SIGN_EVENT_TIMEOUT_MS,
  callNip07,
  getNip07PublicKey,
  signNip07Event,
  nip07Nip44Decrypt,
  nip07Nip04Decrypt,
  nip07Nip44Encrypt,
  nip07Nip04Encrypt
} from './nip07.js';

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('nip07 serialized queue and timeout wrapper', () => {
  let originalWindowNostr;

  beforeEach(() => {
    originalWindowNostr = window.nostr;
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalWindowNostr !== undefined) {
      window.nostr = originalWindowNostr;
    } else {
      delete window.nostr;
    }
    vi.restoreAllMocks();
  });

  it('serializes mixed window.nostr calls with max concurrency 1 in FIFO order', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const events = [];

    const d1 = createDeferred();
    const d2 = createDeferred();
    const d3 = createDeferred();
    const d4 = createDeferred();
    const d5 = createDeferred();
    const d6 = createDeferred();

    const track = (name, deferred) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      events.push(`start:${name}`);
      return deferred.promise.finally(() => {
        events.push(`end:${name}`);
        inFlight -= 1;
      });
    };

    window.nostr = {
      getPublicKey: vi.fn(() => track('getPublicKey', d2)),
      signEvent: vi.fn((ev) => track(`signEvent:${ev.kind}`, d6)),
      nip44: {
        decrypt: vi.fn((_pk, ct) => track(`nip44.decrypt:${ct}`, d1)),
        encrypt: vi.fn((_pk, pt) => track(`nip44.encrypt:${pt}`, d4))
      },
      nip04: {
        decrypt: vi.fn((_pk, ct) => track(`nip04.decrypt:${ct}`, d3)),
        encrypt: vi.fn((_pk, pt) => track(`nip04.encrypt:${pt}`, d5))
      }
    };

    const p1 = nip07Nip44Decrypt('pk1', 'ct44');
    const p2 = getNip07PublicKey();
    const p3 = nip07Nip04Decrypt('pk2', 'ct04');
    const p4 = nip07Nip44Encrypt('pk3', 'pt44');
    const p5 = nip07Nip04Encrypt('pk4', 'pt04');
    const p6 = signNip07Event({ kind: 1, content: 'hi', tags: [], created_at: 1 });

    await vi.waitFor(() => expect(events).toEqual(['start:nip44.decrypt:ct44']));
    expect(window.nostr.getPublicKey).not.toHaveBeenCalled();

    d1.resolve('plain44');
    await vi.waitFor(() => expect(events).toContain('start:getPublicKey'));
    expect(window.nostr.nip04.decrypt).not.toHaveBeenCalled();

    d2.resolve('pubkey-hex');
    await vi.waitFor(() => expect(events).toContain('start:nip04.decrypt:ct04'));

    d3.resolve('plain04');
    await vi.waitFor(() => expect(events).toContain('start:nip44.encrypt:pt44'));

    d4.resolve('cipher44');
    await vi.waitFor(() => expect(events).toContain('start:nip04.encrypt:pt04'));

    d5.resolve('cipher04');
    await vi.waitFor(() => expect(events).toContain('start:signEvent:1'));

    d6.resolve({ id: 'signed-id', sig: 'signed-sig' });

    const results = await Promise.all([p1, p2, p3, p4, p5, p6]);
    expect(results).toEqual([
      'plain44',
      'pubkey-hex',
      'plain04',
      'cipher44',
      'cipher04',
      { id: 'signed-id', sig: 'signed-sig' }
    ]);
    expect(maxInFlight).toBe(1);
    expect(events).toEqual([
      'start:nip44.decrypt:ct44',
      'end:nip44.decrypt:ct44',
      'start:getPublicKey',
      'end:getPublicKey',
      'start:nip04.decrypt:ct04',
      'end:nip04.decrypt:ct04',
      'start:nip44.encrypt:pt44',
      'end:nip44.encrypt:pt44',
      'start:nip04.encrypt:pt04',
      'end:nip04.encrypt:pt04',
      'start:signEvent:1',
      'end:signEvent:1'
    ]);
  });

  it('rejects a hanging NIP-07 promise on timeout and proceeds to the next queued request', async () => {
    vi.useFakeTimers();

    const neverSettling = new Promise(() => {});
    const getPubkeyMock = vi.fn(async () => 'recovered-pubkey');

    window.nostr = {
      nip44: {
        decrypt: vi.fn(() => neverSettling)
      },
      getPublicKey: getPubkeyMock
    };

    const hangingPromise = nip07Nip44Decrypt('pk', 'broken-cipher');
    const hangingAssertion = expect(hangingPromise).rejects.toThrow(
      `NIP-07 nip44.decrypt timed out after ${DEFAULT_NIP07_TIMEOUT_MS}ms`
    );
    const nextPromise = getNip07PublicKey();

    await vi.advanceTimersByTimeAsync(DEFAULT_NIP07_TIMEOUT_MS - 1);
    expect(getPubkeyMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    await hangingAssertion;
    await expect(nextPromise).resolves.toBe('recovered-pubkey');
    expect(getPubkeyMock).toHaveBeenCalledTimes(1);
  });

  it('measures timeout from execution start rather than enqueue time', async () => {
    vi.useFakeTimers();

    const first = createDeferred();
    const second = createDeferred();

    window.nostr = {
      nip44: {
        decrypt: vi.fn(() => first.promise)
      },
      getPublicKey: vi.fn(() => second.promise)
    };

    const p1 = nip07Nip44Decrypt('pk', 'slow-first');
    const p2 = getNip07PublicKey();

    // First request takes 15s (within 20s timeout)
    await vi.advanceTimersByTimeAsync(15000);
    expect(window.nostr.getPublicKey).not.toHaveBeenCalled();

    first.resolve('first-done');
    await expect(p1).resolves.toBe('first-done');

    // Second request starts at t=15s and finishes 15s later (t=30s > 20s from enqueue, but < 20s from start)
    await vi.advanceTimersByTimeAsync(15000);
    expect(window.nostr.getPublicKey).toHaveBeenCalledTimes(1);

    second.resolve('second-done');
    await expect(p2).resolves.toBe('second-done');
  });

  it('uses a 60000ms default timeout for signNip07Event', async () => {
    vi.useFakeTimers();

    window.nostr = {
      signEvent: vi.fn(() => new Promise(() => {}))
    };

    let rejectedError = null;
    const signPromise = signNip07Event({ kind: 1, content: 'test', tags: [], created_at: 1 })
      .catch((err) => {
        rejectedError = err;
      });

    await vi.advanceTimersByTimeAsync(DEFAULT_NIP07_TIMEOUT_MS);
    expect(rejectedError).toBeNull();

    await vi.advanceTimersByTimeAsync(SIGN_EVENT_TIMEOUT_MS - DEFAULT_NIP07_TIMEOUT_MS - 1);
    expect(rejectedError).toBeNull();

    await vi.advanceTimersByTimeAsync(1);
    await signPromise;
    expect(rejectedError).toBeInstanceOf(Error);
    expect(rejectedError.message).toContain(`timed out after ${SIGN_EVENT_TIMEOUT_MS}ms`);
  });

  it('keeps processing subsequent requests after both synchronous throws and async rejections', async () => {
    window.nostr = {
      nip44: {
        decrypt: vi.fn(() => {
          throw new Error('sync decrypt boom');
        })
      },
      nip04: {
        decrypt: vi.fn(() => Promise.reject(new Error('async decrypt boom')))
      },
      getPublicKey: vi.fn(async () => 'healthy-pubkey')
    };

    const syncErrPromise = nip07Nip44Decrypt('pk', 'ct1');
    const asyncErrPromise = nip07Nip04Decrypt('pk', 'ct2');
    const customSyncErrPromise = callNip07(() => {
      throw new Error('custom sync boom');
    }, { label: 'custom' });
    const okPromise = getNip07PublicKey();

    await expect(syncErrPromise).rejects.toThrow('sync decrypt boom');
    await expect(asyncErrPromise).rejects.toThrow('async decrypt boom');
    await expect(customSyncErrPromise).rejects.toThrow('custom sync boom');
    await expect(okPromise).resolves.toBe('healthy-pubkey');
  });
});
