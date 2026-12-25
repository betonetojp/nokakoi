import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  parseNip05,
  formatNip05Display,
  verifyNip05,
  clearNip05CacheForTests
} from './nip05-verifier.js';

describe('parseNip05', () => {
  it('parses name@domain correctly', () => {
    expect(parseNip05('bob@example.com')).toEqual({ name: 'bob', domain: 'example.com' });
    expect(parseNip05('Alice@Domain.COM')).toEqual({ name: 'alice', domain: 'domain.com' });
  });

  it('defaults name to _ when no @ is provided', () => {
    expect(parseNip05('example.com')).toEqual({ name: '_', domain: 'example.com' });
  });

  it('returns null for invalid inputs', () => {
    expect(parseNip05('')).toBeNull();
    expect(parseNip05(null)).toBeNull();
    expect(parseNip05('a@b@c')).toBeNull();
    // Invalid <local-part> characters
    expect(parseNip05('bob+tag@example.com')).toBeNull();
    expect(parseNip05('bob/x@example.com')).toBeNull();
    expect(parseNip05('日本語@example.com')).toBeNull();
    // Invalid <domain> values
    expect(parseNip05('bob@example.com/evil')).toBeNull();
    expect(parseNip05('bob@example.com?x=1')).toBeNull();
    expect(parseNip05('bob@example.com#frag')).toBeNull();
    expect(parseNip05('bob@-bad.com')).toBeNull();
    expect(parseNip05('bob@localhost')).toBeNull();
  });
});

describe('formatNip05Display', () => {
  it('omits _@ prefix for root domain identifiers', () => {
    expect(formatNip05Display('_@example.com')).toBe('example.com');
  });

  it('preserves custom username prefix', () => {
    expect(formatNip05Display('alice@example.com')).toBe('alice@example.com');
  });
});

describe('verifyNip05', () => {
  const validPubkey = 'a'.repeat(64);

  beforeEach(() => {
    clearNip05CacheForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('passes redirect: error and verifies matching lowercase hex pubkey', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      redirected: false,
      json: async () => ({ names: { bob: validPubkey } })
    });

    const result = await verifyNip05('bob@example.com', validPubkey.toUpperCase());
    expect(result).toEqual({ valid: true });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.com/.well-known/nostr.json?name=bob',
      expect.objectContaining({ redirect: 'error' })
    );
  });

  it('rejects redirected responses, 3xx statuses, and fetch errors', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      redirected: true,
      json: async () => ({ names: { bob: validPubkey } })
    });
    expect(await verifyNip05('bob@r1.example.com', validPubkey)).toEqual({
      valid: false,
      error: 'redirect_not_allowed'
    });

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 302,
      redirected: false,
      json: async () => ({})
    });
    expect(await verifyNip05('bob@r2.example.com', validPubkey)).toEqual({
      valid: false,
      error: 'redirect_not_allowed'
    });

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('redirect disallowed'));
    expect(await verifyNip05('bob@r3.example.com', validPubkey)).toEqual({
      valid: false,
      error: 'fetch_error'
    });
  });

  it('rejects non-hex values such as npub1... in names response', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      redirected: false,
      json: async () => ({ names: { bob: 'npub1examplevalue' } })
    });
    expect(await verifyNip05('bob@npub.example.com', 'npub1examplevalue')).toEqual({
      valid: false,
      error: 'mismatch'
    });
  });
});
