import { describe, expect, it, vi } from 'vitest';
import {
  collectSfxPackSearchResults,
  fetchSfxPackSearchResults
} from './sfx-pack-search.js';

const PUBKEY_A = 'a'.repeat(64);
const PUBKEY_B = 'b'.repeat(64);

function packEvent({ id, pubkey = PUBKEY_A, name = 'test-pack', createdAt = 100, title = 'テスト', sounds }) {
  return {
    id,
    pubkey,
    kind: 30078,
    created_at: createdAt,
    tags: [['d', `sfx-pack/${name}`]],
    content: JSON.stringify({
      version: 1,
      title,
      wave: 'square',
      volume: 0.06,
      sounds: sounds || { tab: [[880, 0.05]] }
    })
  };
}

describe('collectSfxPackSearchResults', () => {
  it('keeps only the latest valid version per author and pack name, newest first', () => {
    const results = collectSfxPackSearchResults([
      packEvent({ id: 'old', createdAt: 100, title: '古い版' }),
      packEvent({ id: 'new', createdAt: 200, title: '新しい版' }),
      packEvent({ id: 'other', pubkey: PUBKEY_B, name: 'other-pack', createdAt: 300, title: '別パック' }),
      { id: 'settings', pubkey: PUBKEY_A, kind: 30078, created_at: 400, tags: [['d', 'nokakoi/settings']], content: '{}' }
    ]);

    expect(results.map((item) => item.event.id)).toEqual(['other', 'new']);
    expect(results[1].info.title).toBe('新しい版');
  });

  it('does not fall back to an older version when the latest is withdrawn', () => {
    const results = collectSfxPackSearchResults([
      packEvent({ id: 'old', createdAt: 100 }),
      packEvent({ id: 'withdrawn', createdAt: 200, sounds: {} })
    ]);

    expect(results).toEqual([]);
  });

  it('ignores invalid packs', () => {
    const invalid = packEvent({ id: 'invalid', sounds: { tab: [['bad', 0.05]] } });
    expect(collectSfxPackSearchResults([invalid])).toEqual([]);
  });
});

describe('fetchSfxPackSearchResults', () => {
  it('queries read relays once for kind:30078', async () => {
    const querySync = vi.fn(async () => [packEvent({ id: 'found' })]);
    const state = {
      pool: { querySync },
      relays: [
        { url: 'wss://read.example/', read: true, write: false },
        { url: 'wss://write.example/', read: false, write: true }
      ]
    };

    const results = await fetchSfxPackSearchResults(state, { timeout: 1234 });

    expect(querySync).toHaveBeenCalledWith(
      ['wss://read.example'],
      { kinds: [30078], limit: 200 },
      { maxWait: 1234 }
    );
    expect(results.map((item) => item.event.id)).toEqual(['found']);
  });

  it('returns an empty list without a pool or read relays', async () => {
    await expect(fetchSfxPackSearchResults(null)).resolves.toEqual([]);
    await expect(fetchSfxPackSearchResults({ pool: {}, relays: [] })).resolves.toEqual([]);
  });
});
