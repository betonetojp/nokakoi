import { describe, it, expect } from 'vitest';
import { classifySfxPackUpdate, getSfxPackSource } from './sfx-pack-update.js';

const PUBKEY = 'a'.repeat(64);

function applied(overrides = {}) {
  return {
    version: 1,
    title: 'テストパック',
    wave: 'square',
    volume: 0.06,
    sounds: { tab: [[523.25, 0.04]] },
    source: { pubkey: PUBKEY, name: 'test-pack', eventId: 'old-id', createdAt: 100 },
    ...overrides
  };
}

function latest(overrides = {}) {
  return {
    id: 'new-id',
    pubkey: PUBKEY,
    kind: 30078,
    created_at: 200,
    tags: [['d', 'sfx-pack/test-pack']],
    content: JSON.stringify({
      version: 1,
      title: 'テストパック',
      wave: 'square',
      volume: 0.06,
      sounds: { tab: [[659.25, 0.04]] }
    }),
    ...overrides
  };
}

describe('sfx-pack update classification', () => {
  it('requires a usable source', () => {
    expect(getSfxPackSource(applied())).toEqual({
      pubkey: PUBKEY,
      name: 'test-pack',
      eventId: 'old-id',
      createdAt: 100
    });
    expect(classifySfxPackUpdate(applied({ source: null }), latest()).status).toBe('no-source');
    expect(classifySfxPackUpdate(applied({ source: { pubkey: 'x', name: 'test-pack' } }), latest()).status).toBe('no-source');
  });

  it('detects an updated pack', () => {
    const result = classifySfxPackUpdate(applied(), latest());
    expect(result.status).toBe('update');
    expect(result.pack.sounds.tab).toEqual([[659.25, 0.04]]);
    expect(result.source).toEqual({
      pubkey: PUBKEY,
      name: 'test-pack',
      eventId: 'new-id',
      createdAt: 200
    });
  });

  it('treats the same event or same content as latest', () => {
    expect(classifySfxPackUpdate(applied(), latest({ id: 'old-id' })).status).toBe('latest');
    const sameContent = latest({
      content: JSON.stringify({
        version: 1,
        title: 'テストパック',
        wave: 'square',
        volume: 0.06,
        sounds: { tab: [[523.25, 0.04]] }
      })
    });
    expect(classifySfxPackUpdate(applied(), sameContent).status).toBe('latest');
  });

  it('detects withdrawn and mismatched events', () => {
    const withdrawn = latest({
      content: JSON.stringify({ version: 1, title: 'テストパック', sounds: {} })
    });
    expect(classifySfxPackUpdate(applied(), withdrawn).status).toBe('withdrawn');
    expect(classifySfxPackUpdate(applied(), null).status).toBe('not-found');
    expect(classifySfxPackUpdate(applied(), latest({ pubkey: 'b'.repeat(64) })).status).toBe('not-found');
    expect(classifySfxPackUpdate(applied(), latest({ tags: [['d', 'sfx-pack/other']] })).status).toBe('not-found');
  });
});
