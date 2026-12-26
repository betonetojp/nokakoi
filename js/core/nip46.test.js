import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  finalizeEvent: vi.fn(event => ({ ...event, id: 'signed' })),
  getPublicKey: vi.fn(() => '1'.repeat(64))
}));

vi.mock('./nostr-compat.js', () => ({
  getFinalizeEvent: () => mocks.finalizeEvent,
  getNip04: vi.fn(),
  getNip19: () => ({
    decode: vi.fn(() => ({ data: new Uint8Array(32).fill(2), type: 'npub' }))
  }),
  getNip44: vi.fn(),
  getPublicKey: () => mocks.getPublicKey,
  getSimplePool: vi.fn()
}));
vi.mock('./crypto.js', () => ({
  bytesToHex: bytes => [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join(''),
  hexToBytes: hex => Uint8Array.from(hex.match(/.{2}/g).map(byte => parseInt(byte, 16))),
  randomBytes: length => new Uint8Array(length).fill(1)
}));
vi.mock('../utils/i18n.js', () => ({
  t: (key, params) => params?.msg ? `${key}:${params.msg}` : key
}));

import { DEFAULT_NIP46_PERMS, DEFAULT_NIP46_RELAYS, NIP46_KIND, NIP46_METHODS, Nip46Client } from './nip46.js';

describe('NIP-46 client', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.window = { location: { origin: 'https://example.test' } };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('parses bunker URIs, relay lists and secrets', () => {
    const client = new Nip46Client({ relays: ['wss://fallback.example'] });
    const pubkey = 'A'.repeat(64);

    expect(client.parseBunkerUri(
      `bunker://${pubkey}?relay=wss%3A%2F%2Fone.example&relay=wss%3A%2F%2Ftwo.example&secret=s`
    )).toEqual({
      remotePubkey: pubkey.toLowerCase(),
      relays: ['wss://one.example', 'wss://two.example'],
      secret: 's'
    });
    expect(() => client.parseBunkerUri('https://invalid')).toThrow('nip46.invalid_bunker_uri');
  });

  it('decodes npub bunker identities and uses configured relay fallback', () => {
    const client = new Nip46Client({ relays: ['wss://fallback.example'] });
    expect(client.parseBunkerUri('bunker://npub1test')).toEqual({
      remotePubkey: '02'.repeat(32),
      relays: ['wss://fallback.example'],
      secret: null
    });
  });

  it('generates a connect URI after initializing a fixed local key', () => {
    const client = new Nip46Client({
      metadata: { name: 'test' },
      relays: ['wss://relay.example']
    });
    client.initLocalKey('01'.repeat(32));

    const uri = new URL(client.generateConnectUri());

    expect(uri.protocol).toBe('nostrconnect:');
    expect(uri.hostname).toBe('1'.repeat(64));
    expect(uri.searchParams.getAll('relay')).toEqual(['wss://relay.example']);
    expect(uri.searchParams.get('secret')).toBe('01'.repeat(16));
  });

  it('times out requests and removes pending state', async () => {
    vi.useFakeTimers();
    const client = new Nip46Client({ relays: ['wss://relay.example'] });
    client.localSecretKey = '01'.repeat(32);
    client.remotePubkey = '02'.repeat(32);
    client._encrypt = vi.fn(async () => 'ciphertext');
    client._getPool = vi.fn(() => ({
      publish: vi.fn(() => [Promise.resolve()])
    }));

    const request = client._sendRequest('ping', [], 25);
    const rejection = expect(request).rejects.toThrow('nip46.request_timeout');
    await vi.advanceTimersByTimeAsync(25);

    await rejection;
    expect(client.pendingRequests.size).toBe(0);
  });

  it('restores saved session data before reconnecting', async () => {
    const client = new Nip46Client();
    client._resetTransport = vi.fn();
    client._subscribe = vi.fn();
    client._reestablishSession = vi.fn(async () => ({ connected: true, verified: true }));

    await expect(client.restoreConnection({
      localSecretKey: '01'.repeat(32),
      remotePubkey: '02'.repeat(32),
      userPubkey: '03'.repeat(32),
      relays: ['wss://saved.example'],
      secret: 'saved'
    })).resolves.toEqual({ connected: true, verified: true });

    expect(client.remotePubkey).toBe('02'.repeat(32));
    expect(client.userPubkey).toBe('03'.repeat(32));
    expect(client.relays).toEqual(['wss://saved.example']);
    expect(client._subscribe).toHaveBeenCalled();
  });

  it('forwards a public-key timeout to the NIP-46 request', async () => {
    const client = new Nip46Client();
    client.ensureConnected = vi.fn(async () => {});
    client.connected = true;
    client._sendRequest = vi.fn(async () => '03'.repeat(32));

    await expect(client.getPublicKey(5000)).resolves.toBe('03'.repeat(32));
    expect(client._sendRequest).toHaveBeenCalledWith('get_public_key', [], 5000);
  });

  it('uses a non-published signature result when get_public_key is unavailable', async () => {
    const client = new Nip46Client();
    client.getPublicKey = vi.fn(async () => { throw new Error('unknown method'); });
    client.signEvent = vi.fn(async () => ({ pubkey: '04'.repeat(32) }));

    await expect(client.resolveUserPubkey(5000)).resolves.toBe('04'.repeat(32));
    expect(client.signEvent).toHaveBeenCalledWith(expect.objectContaining({
      kind: 1,
      content: '',
      tags: []
    }), 5000);
    expect(client.userPubkey).toBe('04'.repeat(32));
  });

  it('uses independent default relay arrays', () => {
    const first = new Nip46Client();
    const second = new Nip46Client();
    first.relays.pop();
    expect(second.relays).toHaveLength(DEFAULT_NIP46_RELAYS.length);
  });

  it('includes top-level name, subpath-preserving url, perms, secret, relay and metadata in connect URI', () => {
    globalThis.window = {
      location: {
        origin: 'https://betonetojp.github.io',
        href: 'https://betonetojp.github.io/nokakoi/index.html?foo=1#top'
      }
    };
    const client = new Nip46Client({ relays: ['wss://relay.example'] });
    client.initLocalKey('01'.repeat(32));

    const uri = new URL(client.generateConnectUri());

    expect(uri.searchParams.getAll('relay')).toEqual(['wss://relay.example']);
    // ベータ (github.io) では署名アプリ側でも区別できるよう β 付きで名乗る
    expect(uri.searchParams.get('name')).toBe('nokakoi β');
    expect(uri.searchParams.get('url')).toBe('https://betonetojp.github.io/nokakoi/');
    expect(uri.searchParams.get('image')).toBe('https://betonetojp.github.io/nokakoi/icon/nokakoi-192.png');
    expect(uri.searchParams.get('perms')).toBe(DEFAULT_NIP46_PERMS);
    expect(uri.searchParams.get('secret')).toBe('01'.repeat(16));
    expect(JSON.parse(uri.searchParams.get('metadata'))).toEqual({
      name: 'nokakoi β',
      url: 'https://betonetojp.github.io/nokakoi/',
      image: 'https://betonetojp.github.io/nokakoi/icon/nokakoi-192.png',
      description: 'Nostr client'
    });
    // bunker 経路の connect 第4引数 (optional_client_metadata) も同じ名前
    expect(JSON.parse(client._buildClientMetadataJson()).name).toBe('nokakoi β');
  });

  it('uses the plain client name outside the beta hostname', () => {
    for (const origin of ['https://nokakoi.com', 'http://localhost:5173']) {
      globalThis.window = { location: { origin, href: `${origin}/app/` } };
      const client = new Nip46Client({ relays: ['wss://relay.example'] });
      expect(client.metadata.name).toBe('nokakoi');
      expect(JSON.parse(client._buildClientMetadataJson()).name).toBe('nokakoi');
    }
  });

  it('establishes nostrconnect session only when initial response result matches secret', async () => {
    const client = new Nip46Client({ relays: ['wss://relay.example'] });
    client.initLocalKey('01'.repeat(32));
    client.secret = 'expected-secret';
    client.setupResumeHandler = vi.fn();
    client._decrypt = vi.fn(async payload => payload);

    const remotePubkey = 'a'.repeat(64);
    const makeEvent = payload => ({
      kind: NIP46_KIND,
      pubkey: remotePubkey,
      tags: [['p', client.localPubkey]],
      content: JSON.stringify(payload)
    });

    await client._handleEvent(makeEvent({ id: 'r1', result: 'expected-secret' }));

    expect(client.connected).toBe(true);
    expect(client.remotePubkey).toBe(remotePubkey);
    expect(client.setupResumeHandler).toHaveBeenCalledTimes(1);
  });

  it('rejects nostrconnect initial response when secret mismatches, is ack, or has error', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const client = new Nip46Client({ relays: ['wss://relay.example'] });
      client.initLocalKey('01'.repeat(32));
      client.secret = 'expected-secret';
      client.setupResumeHandler = vi.fn();
      client._decrypt = vi.fn(async payload => payload);

      const remotePubkey = 'b'.repeat(64);
      const makeEvent = payload => ({
        kind: NIP46_KIND,
        pubkey: remotePubkey,
        tags: [['p', client.localPubkey]],
        content: JSON.stringify(payload)
      });

      await client._handleEvent(makeEvent({ id: 'r1', result: 'wrong-secret' }));
      await client._handleEvent(makeEvent({ id: 'r2', result: 'ack' }));
      await client._handleEvent(makeEvent({ id: 'r3', result: 'expected-secret', error: 'denied' }));

      expect(client.connected).toBe(false);
      expect(client.remotePubkey).toBeNull();
      expect(client.setupResumeHandler).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('allows ack initial response only when secret is not set', async () => {
    const client = new Nip46Client({ relays: ['wss://relay.example'] });
    client.initLocalKey('01'.repeat(32));
    client.secret = null;
    client.setupResumeHandler = vi.fn();
    client._decrypt = vi.fn(async payload => payload);

    const remotePubkey = 'c'.repeat(64);
    const makeEvent = payload => ({
      kind: NIP46_KIND,
      pubkey: remotePubkey,
      tags: [['p', client.localPubkey]],
      content: JSON.stringify(payload)
    });

    await client._handleEvent(makeEvent({ id: 'r1', result: 'unexpected' }));
    expect(client.connected).toBe(false);

    await client._handleEvent(makeEvent({ id: 'r2', result: 'ack' }));
    expect(client.connected).toBe(true);
    expect(client.remotePubkey).toBe(remotePubkey);
  });

  it('sends remotePubkey as params[0] in connectWithBunkerUri and _reestablishSession', async () => {
    const remotePubkey = 'd'.repeat(64);

    // connectWithBunkerUri
    const bunkerClient = new Nip46Client({ relays: ['wss://relay.example'] });
    const bunkerPayloads = [];
    bunkerClient._subscribe = vi.fn();
    bunkerClient.setupResumeHandler = vi.fn();
    bunkerClient._encrypt = vi.fn(async plaintext => {
      bunkerPayloads.push(JSON.parse(plaintext));
      return 'ciphertext';
    });
    bunkerClient._getPool = vi.fn(() => ({
      publish: vi.fn(() => {
        const reqId = bunkerPayloads[0].id;
        queueMicrotask(() => {
          const pending = bunkerClient.pendingRequests.get(reqId);
          if (pending) pending.resolve('ack');
        });
        return [Promise.resolve()];
      })
    }));

    const expectedMetadataJson = JSON.stringify({
      name: 'nokakoi',
      url: 'https://example.test',
      image: 'https://example.test/icon/nokakoi-192.png'
    });

    await bunkerClient.connectWithBunkerUri(`bunker://${remotePubkey}?relay=wss%3A%2F%2Fbunker.example&secret=sec123`);
    expect(bunkerPayloads).toHaveLength(1);
    expect(bunkerPayloads[0].method).toBe(NIP46_METHODS.CONNECT);
    expect(bunkerPayloads[0].params).toEqual([remotePubkey, 'sec123', DEFAULT_NIP46_PERMS, expectedMetadataJson]);

    // _reestablishSession
    const reClient = new Nip46Client({ relays: ['wss://relay.example'] });
    reClient.initLocalKey('01'.repeat(32));
    reClient.remotePubkey = remotePubkey;
    reClient.secret = 'sec456';
    reClient.setupResumeHandler = vi.fn();
    const rePayloads = [];
    reClient._encrypt = vi.fn(async plaintext => {
      rePayloads.push(JSON.parse(plaintext));
      return 'ciphertext';
    });
    reClient._getPool = vi.fn(() => ({
      publish: vi.fn(() => {
        const reqId = rePayloads[0].id;
        queueMicrotask(() => {
          const pending = reClient.pendingRequests.get(reqId);
          if (pending) pending.resolve('ack');
        });
        return [Promise.resolve()];
      })
    }));

    await reClient._reestablishSession({ timeoutMs: 1000, allowUnverified: false });
    expect(rePayloads).toHaveLength(1);
    expect(rePayloads[0].method).toBe(NIP46_METHODS.CONNECT);
    expect(rePayloads[0].params).toEqual([remotePubkey, 'sec456', DEFAULT_NIP46_PERMS, expectedMetadataJson]);
  });

  it('switches relays and resets transport when switchRelays returns valid wss relays', async () => {
    const client = new Nip46Client({ relays: ['wss://initial.example/'] });
    client.connected = true;
    client.remotePubkey = 'e'.repeat(64);
    client._resetTransport = vi.fn();
    client._subscribe = vi.fn();
    client._sendRequest = vi.fn(async () => JSON.stringify([
      'wss://ephemeral.snowflare.cc/',
      'wss://yabu.me/',
      'http://insecure.example/',
      'wss://yabu.me'
    ]));

    const switched = await client.switchRelays(5000);

    expect(client._sendRequest).toHaveBeenCalledWith(NIP46_METHODS.SWITCH_RELAYS, [], 5000);
    expect(switched).toEqual(['wss://ephemeral.snowflare.cc/', 'wss://yabu.me/']);
    expect(client.relays).toEqual(['wss://ephemeral.snowflare.cc/', 'wss://yabu.me/']);
    expect(client._resetTransport).toHaveBeenCalledTimes(1);
    expect(client._subscribe).toHaveBeenCalledTimes(1);
  });

  it('skips transport reset when switchRelays returns identical relays', async () => {
    const client = new Nip46Client({ relays: ['wss://ephemeral.snowflare.cc/', 'wss://yabu.me/'] });
    client.connected = true;
    client.remotePubkey = 'e'.repeat(64);
    client._resetTransport = vi.fn();
    client._subscribe = vi.fn();
    client._sendRequest = vi.fn(async () => ['wss://yabu.me', 'wss://ephemeral.snowflare.cc']);

    const switched = await client.switchRelays(5000);

    expect(switched).toEqual(['wss://yabu.me', 'wss://ephemeral.snowflare.cc']);
    expect(client._resetTransport).not.toHaveBeenCalled();
    expect(client._subscribe).not.toHaveBeenCalled();
  });

  it('keeps existing relays when switchRelays returns null or fails', async () => {
    const client = new Nip46Client({ relays: ['wss://initial.example/'] });
    client.connected = true;
    client.remotePubkey = 'e'.repeat(64);
    client._resetTransport = vi.fn();
    client._subscribe = vi.fn();

    client._sendRequest = vi.fn(async () => 'null');
    await expect(client.switchRelays(5000)).resolves.toBeNull();
    expect(client.relays).toEqual(['wss://initial.example/']);

    client._sendRequest = vi.fn(async () => { throw new Error('Unknown method: switch_relays'); });
    await expect(client.switchRelays(5000)).resolves.toBeNull();
    expect(client.relays).toEqual(['wss://initial.example/']);

    expect(client._resetTransport).not.toHaveBeenCalled();
    expect(client._subscribe).not.toHaveBeenCalled();
  });

  it('ignores non-pending replayed responses without warning when remotePubkey is already known', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const remotePubkey = 'f'.repeat(64);
      const client = new Nip46Client({ relays: ['wss://yabu.me/'] });
      client.initLocalKey('01'.repeat(32));
      client.remotePubkey = remotePubkey;
      client.secret = 'expected-secret';
      client.connected = false;
      client.setupResumeHandler = vi.fn();
      client._decrypt = vi.fn(async payload => payload);

      const makeEvent = payload => ({
        kind: NIP46_KIND,
        pubkey: remotePubkey,
        tags: [['p', client.localPubkey]],
        content: JSON.stringify(payload)
      });

      await client._handleEvent(makeEvent({ id: 'old-rpc-1', result: 'ack' }));
      await client._handleEvent(makeEvent({ id: 'old-init', result: 'expected-secret' }));

      expect(client.connected).toBe(false);
      expect(client.setupResumeHandler).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('passes a recent since filter when subscribing to NIP-46 relays', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-27T14:00:00Z'));
    const subscribeMany = vi.fn(() => ({ close: vi.fn() }));
    const client = new Nip46Client({ relays: ['wss://yabu.me/'] });
    client.initLocalKey('01'.repeat(32));
    client._getPool = vi.fn(() => ({ subscribeMany }));

    client._subscribe();

    const expectedSince = Math.floor(Date.now() / 1000) - 60;
    expect(subscribeMany).toHaveBeenCalledWith(
      ['wss://yabu.me/'],
      [{ kinds: [NIP46_KIND], '#p': [client.localPubkey], since: expectedSince }],
      expect.any(Object)
    );
  });

  it('handles https auth_url challenge without rejecting pending request until final response arrives', async () => {
    const openSpy = vi.fn();
    globalThis.window = { location: { origin: 'https://example.test' }, open: openSpy };
    const statusEvents = [];
    const remotePubkey = 'a'.repeat(64);
    const client = new Nip46Client({
      relays: ['wss://relay.example'],
      onStatusChange: (status, message) => statusEvents.push({ status, message })
    });
    client.initLocalKey('01'.repeat(32));
    client.remotePubkey = remotePubkey;
    client.connected = true;
    client._decrypt = vi.fn(async payload => payload);

    let resolvedValue = null;
    const rejectSpy = vi.fn();
    const pendingPromise = new Promise((resolve) => {
      client.pendingRequests.set('req-auth-1', {
        resolve: (val) => { resolvedValue = val; resolve(val); },
        reject: rejectSpy,
        timeout: setTimeout(() => {}, 60000)
      });
    });

    const makeEvent = payload => ({
      kind: NIP46_KIND,
      pubkey: remotePubkey,
      tags: [['p', client.localPubkey]],
      content: JSON.stringify(payload)
    });

    await client._handleEvent(makeEvent({
      id: 'req-auth-1',
      result: 'auth_url',
      error: 'https://signer.example/auth?token=abc'
    }));

    expect(openSpy).toHaveBeenCalledWith('https://signer.example/auth?token=abc', '_blank', 'noopener,noreferrer');
    expect(statusEvents).toContainEqual({ status: 'auth_required', message: 'nip46.auth_required' });
    expect(client.pendingRequests.has('req-auth-1')).toBe(true);
    expect(rejectSpy).not.toHaveBeenCalled();

    await client._handleEvent(makeEvent({
      id: 'req-auth-1',
      result: 'ack'
    }));

    await expect(pendingPromise).resolves.toBe('ack');
    expect(resolvedValue).toBe('ack');
    expect(client.pendingRequests.has('req-auth-1')).toBe(false);
  });

  it('rejects non-https auth_url challenges instead of opening unsafe URLs', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const openSpy = vi.fn();
    globalThis.window = { location: { origin: 'https://example.test' }, open: openSpy };
    try {
      const remotePubkey = 'b'.repeat(64);
      const client = new Nip46Client({ relays: ['wss://relay.example'] });
      client.initLocalKey('01'.repeat(32));
      client.remotePubkey = remotePubkey;
      client.connected = true;
      client._decrypt = vi.fn(async payload => payload);

      const rejectSpy = vi.fn();
      client.pendingRequests.set('req-unsafe', {
        resolve: vi.fn(),
        reject: rejectSpy,
        timeout: setTimeout(() => {}, 60000)
      });

      await client._handleEvent({
        kind: NIP46_KIND,
        pubkey: remotePubkey,
        tags: [['p', client.localPubkey]],
        content: JSON.stringify({
          id: 'req-unsafe',
          result: 'auth_url',
          error: 'javascript:alert(1)'
        })
      });

      expect(openSpy).not.toHaveBeenCalled();
      expect(rejectSpy).toHaveBeenCalledWith(expect.any(Error));
      expect(client.pendingRequests.has('req-unsafe')).toBe(false);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('preserves pending requests and resolves replayed response when transport resets during ensureConnected', async () => {
    const remotePubkey = 'b'.repeat(64);
    const client = new Nip46Client({ relays: ['wss://relay.nip46.com/'] });
    client.initLocalKey('01'.repeat(32));
    client.remotePubkey = remotePubkey;
    client.connected = true;
    client._decrypt = vi.fn(async payload => payload);
    client._isTransportHealthy = vi.fn(() => false);
    client._subscribe = vi.fn();
    client._reestablishSession = vi.fn();
    const wsClose = vi.fn();
    const subClose = vi.fn();
    client.pool = {
      relays: new Map([
        ['wss://relay.nip46.com/', { ws: { readyState: 1, close: wsClose } }]
      ])
    };
    client.subscription = { close: subClose };

    let resolvedValue;
    const rejectSpy = vi.fn();
    const pendingPromise = new Promise((resolve, reject) => {
      client.pendingRequests.set('req-sign-0', {
        resolve: value => {
          resolvedValue = value;
          resolve(value);
        },
        reject: err => {
          rejectSpy(err);
          reject(err);
        },
        timeout: setTimeout(() => {}, 60000)
      });
    });

    const ensureRes = await client.ensureConnected();

    expect(ensureRes).toEqual({
      remotePubkey,
      connected: true,
      verified: true,
      resubscribed: true
    });
    expect(subClose).toHaveBeenCalledTimes(1);
    expect(wsClose).toHaveBeenCalledTimes(1);
    expect(client.pool).toBeNull();
    expect(client._subscribe).toHaveBeenCalledTimes(1);
    expect(client._reestablishSession).not.toHaveBeenCalled();
    expect(rejectSpy).not.toHaveBeenCalled();
    expect(client.pendingRequests.has('req-sign-0')).toBe(true);

    await client._handleEvent({
      kind: NIP46_KIND,
      pubkey: remotePubkey,
      tags: [['p', client.localPubkey]],
      content: JSON.stringify({
        id: 'req-sign-0',
        result: '{"id":"signed-kind0"}'
      })
    });

    await expect(pendingPromise).resolves.toBe('{"id":"signed-kind0"}');
    expect(resolvedValue).toBe('{"id":"signed-kind0"}');
    expect(client.pendingRequests.has('req-sign-0')).toBe(false);
  });

  it('resubscribes with preservePending on forced resume check even when transport appears healthy', async () => {
    const remotePubkey = 'b'.repeat(64);
    const client = new Nip46Client({ relays: ['wss://relay.nip46.com/'] });
    client.initLocalKey('01'.repeat(32));
    client.remotePubkey = remotePubkey;
    client.connected = true;
    client._isTransportHealthy = vi.fn(() => true);
    const resetSpy = vi.spyOn(client, '_resetTransport');
    client._subscribe = vi.fn();
    client._reestablishSession = vi.fn();
    const rejectSpy = vi.fn();
    const timeout = setTimeout(() => {}, 60000);
    client.pendingRequests.set('req-pending', {
      resolve: vi.fn(),
      reject: rejectSpy,
      timeout
    });

    try {
      const res = await client.ensureConnected({ force: true });
      expect(res).toMatchObject({ connected: true, resubscribed: true });
      expect(resetSpy).toHaveBeenCalledWith({ preservePending: true });
      expect(client._subscribe).toHaveBeenCalledTimes(1);
      expect(client._reestablishSession).not.toHaveBeenCalled();
      expect(rejectSpy).not.toHaveBeenCalled();
      expect(client.pendingRequests.has('req-pending')).toBe(true);
    } finally {
      clearTimeout(timeout);
    }
  });

  it('triggers ensureConnected on window blur then focus while a request is pending', async () => {
    vi.useFakeTimers();
    const windowListeners = new Map();
    const docListeners = new Map();
    const prevDocument = globalThis.document;
    globalThis.document = {
      hidden: false,
      addEventListener: vi.fn((type, fn) => docListeners.set(type, fn)),
      removeEventListener: vi.fn((type, fn) => {
        if (docListeners.get(type) === fn) docListeners.delete(type);
      })
    };
    globalThis.window = {
      location: { origin: 'https://example.test' },
      addEventListener: vi.fn((type, fn) => windowListeners.set(type, fn)),
      removeEventListener: vi.fn((type, fn) => {
        if (windowListeners.get(type) === fn) windowListeners.delete(type);
      })
    };

    const client = new Nip46Client({ relays: ['wss://relay.nip46.com/'] });
    client._isTransportHealthy = vi.fn(() => true);
    const ensureSpy = vi.spyOn(client, 'ensureConnected').mockResolvedValue({ connected: true });
    const timeout = setTimeout(() => {}, 60000);
    client.pendingRequests.set('req-approval', {
      resolve: vi.fn(),
      reject: vi.fn(),
      timeout
    });

    try {
      client.setupResumeHandler();
      windowListeners.get('blur')();
      await vi.advanceTimersByTimeAsync(2000);
      windowListeners.get('focus')();

      expect(ensureSpy).toHaveBeenCalledWith({ force: true });

      client.removeResumeHandler();
      expect(windowListeners.has('blur')).toBe(false);
      expect(windowListeners.has('focus')).toBe(false);
    } finally {
      clearTimeout(timeout);
      globalThis.document = prevDocument;
    }
  });
});
