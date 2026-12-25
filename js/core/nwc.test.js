import { describe, it, expect, vi, beforeEach } from 'vitest';
import { generateSecretKey, getPublicKey } from 'nostr-tools';

const nwcMocks = vi.hoisted(() => ({
  infoEvent: null,
  published: [],
  subscribeRelays: null,
  publishRelays: null,
  closedRelays: null,
  nip04Encrypt: vi.fn(async (_sk, _pk, text) => `nip04:${text}?iv=abc`),
  nip04Decrypt: vi.fn(async (_sk, _pk, text) => text.replace(/^nip04:/, '').replace(/\?iv=abc$/, '')),
  nip44Encrypt: vi.fn((text, _key) => `nip44:${text}`),
  nip44Decrypt: vi.fn((text, _key) => text.replace(/^nip44:/, '')),
  getConversationKey: vi.fn(() => new Uint8Array(32))
}));

vi.mock('./nostr-compat.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getSimplePool: () => class MockPool {
      async get() {
        return nwcMocks.infoEvent;
      }
      subscribeMany(relays, _filters, handlers) {
        nwcMocks.subscribeRelays = relays;
        setTimeout(() => {
          const isNip44 = nwcMocks.published[0]?.tags?.some(t => t[0] === 'encryption' && t[1] === 'nip44_v2');
          const payload = JSON.stringify({ result: { preimage: 'deadbeef' } });
          handlers.onevent({
            pubkey: nwcMocks.walletPubkey,
            content: isNip44 ? `nip44:${payload}` : `nip04:${payload}?iv=abc`
          });
        }, 0);
        return { close: vi.fn() };
      }
      publish(relays, ev) {
        nwcMocks.publishRelays = relays;
        nwcMocks.published.push(ev);
        return [Promise.resolve('ok')];
      }
      close(relays) {
        nwcMocks.closedRelays = relays;
      }
    },
    getNip04: () => ({
      encrypt: nwcMocks.nip04Encrypt,
      decrypt: nwcMocks.nip04Decrypt
    }),
    getNip44: () => ({
      v2: {
        utils: { getConversationKey: nwcMocks.getConversationKey },
        encrypt: nwcMocks.nip44Encrypt,
        decrypt: nwcMocks.nip44Decrypt
      }
    })
  };
});

import { parseNwcUri, hasConfiguredNwc, NwcClient } from './nwc.js';

describe('NWC URI Parser', () => {
  it('should parse valid NWC URI with nostr+walletconnect scheme', () => {
    const uri = 'nostr+walletconnect://ab1234567890abcdef01234567890abcdef01234567890abcdef01234567890abc?relay=wss://relay.damus.io&secret=ef567890ef567890ef567890ef567890ef567890ef567890ef567890ef567890&lud16=test@domain.com';
    const parsed = parseNwcUri(uri);
    expect(parsed).not.toBeNull();
    expect(parsed.walletPubkey).toBe('ab1234567890abcdef01234567890abcdef01234567890abcdef01234567890abc');
    expect(parsed.relay).toBe('wss://relay.damus.io');
    expect(parsed.relays).toEqual(['wss://relay.damus.io']);
    expect(parsed.secret).toBe('ef567890ef567890ef567890ef567890ef567890ef567890ef567890ef567890');
    expect(parsed.lud16).toBe('test@domain.com');
  });

  it('parses multiple relay params into relays array while keeping first as relay', () => {
    const uri = 'nostr+walletconnect://ab1234567890abcdef01234567890abcdef01234567890abcdef01234567890abc?relay=wss://r1.example&relay=wss://r2.example&secret=ef567890ef567890ef567890ef567890ef567890ef567890ef567890ef567890';
    const parsed = parseNwcUri(uri);
    expect(parsed.relay).toBe('wss://r1.example');
    expect(parsed.relays).toEqual(['wss://r1.example', 'wss://r2.example']);
  });

  it('should parse without lud16', () => {
    const uri = 'nostr+walletconnect://ab1234567890abcdef01234567890abcdef01234567890abcdef01234567890abc?relay=wss://relay.damus.io&secret=ef567890ef567890ef567890ef567890ef567890ef567890ef567890ef567890';
    const parsed = parseNwcUri(uri);
    expect(parsed).not.toBeNull();
    expect(parsed.lud16).toBeNull();
  });

  it('should return null for invalid URI', () => {
    expect(parseNwcUri('')).toBeNull();
    expect(parseNwcUri('invalid-uri')).toBeNull();
    expect(parseNwcUri('nostr+walletconnect://ab1234cd?relay=wss://relay.damus.io')).toBeNull(); // missing secret
  });
});

describe('hasConfiguredNwc', () => {
  const valid = 'nostr+walletconnect://ab1234567890abcdef01234567890abcdef01234567890abcdef01234567890abc?relay=wss://relay.damus.io&secret=ef567890ef567890ef567890ef567890ef567890ef567890ef567890ef567890';

  it('accepts a valid URI string or settings object', () => {
    expect(hasConfiguredNwc(valid)).toBe(true);
    expect(hasConfiguredNwc({ nwcUri: valid })).toBe(true);
    expect(hasConfiguredNwc({ settings: { nwcUri: valid } })).toBe(true);
  });

  it('rejects missing or invalid NWC', () => {
    expect(hasConfiguredNwc('')).toBe(false);
    expect(hasConfiguredNwc(null)).toBe(false);
    expect(hasConfiguredNwc({ nwcUri: 'invalid' })).toBe(false);
  });
});

describe('NwcClient encryption and multi-relay handling (NIP-47)', () => {
  const walletPubkey = getPublicKey(generateSecretKey());
  const secretHex = '11'.repeat(32);
  const uri = `nostr+walletconnect://${walletPubkey}?relay=wss://r1.example&relay=wss://r2.example&secret=${secretHex}`;

  beforeEach(() => {
    nwcMocks.walletPubkey = walletPubkey;
    nwcMocks.infoEvent = null;
    nwcMocks.published = [];
    nwcMocks.subscribeRelays = null;
    nwcMocks.publishRelays = null;
    nwcMocks.closedRelays = null;
    nwcMocks.nip04Encrypt.mockClear();
    nwcMocks.nip04Decrypt.mockClear();
    nwcMocks.nip44Encrypt.mockClear();
    nwcMocks.nip44Decrypt.mockClear();
  });

  it('uses nip44_v2 and publishes/subscribes on all URI relays when kind:13194 advertises nip44_v2', async () => {
    nwcMocks.infoEvent = {
      kind: 13194,
      tags: [['encryption', 'nip44_v2 nip04']]
    };
    const client = new NwcClient(uri);
    const preimage = await client.payInvoice('lnbc1test');

    expect(preimage).toBe('deadbeef');
    expect(nwcMocks.subscribeRelays).toEqual(['wss://r1.example', 'wss://r2.example']);
    expect(nwcMocks.publishRelays).toEqual(['wss://r1.example', 'wss://r2.example']);
    expect(nwcMocks.closedRelays).toEqual(['wss://r1.example', 'wss://r2.example']);
    expect(nwcMocks.published[0].tags).toContainEqual(['encryption', 'nip44_v2']);
    expect(nwcMocks.nip44Encrypt).toHaveBeenCalledTimes(1);
    expect(nwcMocks.nip44Decrypt).toHaveBeenCalledTimes(1);
    expect(nwcMocks.nip04Encrypt).not.toHaveBeenCalled();
  });

  it('falls back to nip04 without encryption tag when kind:13194 is absent or nip04-only', async () => {
    nwcMocks.infoEvent = null;
    const client = new NwcClient(uri);
    const preimage = await client.payInvoice('lnbc1test');

    expect(preimage).toBe('deadbeef');
    expect(nwcMocks.published[0].tags.some(t => t[0] === 'encryption')).toBe(false);
    expect(nwcMocks.nip04Encrypt).toHaveBeenCalledTimes(1);
    expect(nwcMocks.nip04Decrypt).toHaveBeenCalledTimes(1);
    expect(nwcMocks.nip44Encrypt).not.toHaveBeenCalled();

    nwcMocks.published = [];
    nwcMocks.nip04Encrypt.mockClear();
    nwcMocks.nip04Decrypt.mockClear();
    nwcMocks.infoEvent = { kind: 13194, tags: [['encryption', 'nip04']] };
    const client2 = new NwcClient(uri);
    await client2.payInvoice('lnbc1test');
    expect(nwcMocks.published[0].tags.some(t => t[0] === 'encryption')).toBe(false);
    expect(nwcMocks.nip04Encrypt).toHaveBeenCalledTimes(1);
  });
});
