import { describe, expect, it } from 'vitest';
import {
  UROURO_ITEMS,
  buildEquipmentContent,
  dropWeight,
  getUrouroItem,
  mergeEquipmentState,
  parseEquipmentContent,
  parseEquipmentState,
  pickDropItem,
  sanitizeEquipped,
  sanitizeOwned,
  sanitizeUro,
  uroBalance,
  duplicateUroValue
} from './urouro-equipment.js';

describe('urouro-equipment', () => {
  it('catalog items have unique ids and valid slots', () => {
    const ids = UROURO_ITEMS.map(item => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of UROURO_ITEMS) {
      expect(['head', 'hand', 'companion']).toContain(item.slot);
      expect(item.emoji.length).toBeGreaterThan(0);
    }
  });

  it('sanitizes equipped state, dropping unknown or slot-mismatched items', () => {
    expect(sanitizeEquipped({ head: 'crown', hand: 'balloon' }))
      .toEqual({ head: 'crown', hand: 'balloon' });
    expect(sanitizeEquipped({ head: 'balloon', hand: 'nope' })).toEqual({});
    expect(sanitizeEquipped(null)).toEqual({});
    expect(sanitizeEquipped('crown')).toEqual({});
  });

  it('sanitizes owned list with dedupe', () => {
    expect(sanitizeOwned(['cap', 'cap', 'nope', 'flag'])).toEqual(['cap', 'flag']);
    expect(sanitizeOwned(null)).toEqual([]);
  });

  it('round-trips equipment content', () => {
    const content = buildEquipmentContent({ head: 'cap', hand: 'lantern' });
    expect(parseEquipmentContent(content)).toEqual({ head: 'cap', hand: 'lantern' });
    expect(parseEquipmentContent('not json')).toBeNull();
    expect(parseEquipmentContent('')).toBeNull();
    expect(parseEquipmentContent('{"equipped":{"head":"balloon"}}')).toEqual({});
  });

  it('round-trips owned items and reads v1 content', () => {
    const content = buildEquipmentContent({ head: 'cap' }, ['cap', 'flag']);
    expect(parseEquipmentState(content))
      .toEqual({ equipped: { head: 'cap' }, owned: ['cap', 'flag'], uro: { earned: 0, spent: 0 } });
    // v:1（ownedなし）は装備中を所持として読む
    expect(parseEquipmentState('{"v":1,"equipped":{"hand":"umbrella"}}'))
      .toEqual({ equipped: { hand: 'umbrella' }, owned: ['umbrella'], uro: { earned: 0, spent: 0 } });
  });

  it('merges own equipment across devices without losing items', () => {
    const local = { equipped: { head: 'cap' }, owned: ['cap', 'flag'] };
    const remote = { equipped: { hand: 'umbrella' }, owned: ['umbrella', 'teddy'] };
    // リモートが新しい: 装備はリモート、所持は和集合
    const merged = mergeEquipmentState(local, remote, 1000, 2000);
    expect(merged.equipped).toEqual({ hand: 'umbrella' });
    expect(new Set(merged.owned)).toEqual(new Set(['cap', 'flag', 'umbrella', 'teddy']));
    expect(merged.differsFromRemote).toBe(true);
    // ローカルが新しい: 装備はローカル
    expect(mergeEquipmentState(local, remote, 3000, 2000).equipped)
      .toEqual({ head: 'cap' });
    // 同一なら公開し直し不要
    expect(mergeEquipmentState(remote, remote, 1000, 2000).differsFromRemote)
      .toBe(false);
  });

  it('round-trips and merges uro counters across devices', () => {
    const content = buildEquipmentContent({}, [], { earned: 12, spent: 5 });
    expect(parseEquipmentState(content).uro).toEqual({ earned: 12, spent: 5 });
    expect(uroBalance({ earned: 12, spent: 5 })).toBe(7);
    expect(sanitizeUro({ earned: 3, spent: 9 })).toEqual({ earned: 3, spent: 3 });
    expect(sanitizeUro(null)).toEqual({ earned: 0, spent: 0 });

    const local = { equipped: {}, owned: [], uro: { earned: 10, spent: 5 } };
    const remote = { equipped: {}, owned: [], uro: { earned: 12, spent: 0 } };
    const merged = mergeEquipmentState(local, remote, 1000, 2000);
    expect(merged.uro).toEqual({ earned: 12, spent: 5 });
    expect(merged.differsFromRemote).toBe(true);
  });

  it('values duplicate items by rarity', () => {
    expect(duplicateUroValue(getUrouroItem('cap'))).toBe(1);
    expect(duplicateUroValue(getUrouroItem('lantern'))).toBe(2);
    expect(duplicateUroValue(getUrouroItem('cat'))).toBe(3);
  });

  it('weights drops by conditions', () => {
    const lantern = getUrouroItem('lantern');
    expect(dropWeight(lantern, { sky: 'night' }))
      .toBeGreaterThan(dropWeight(lantern, { sky: 'day' }));

    const umbrella = getUrouroItem('umbrella');
    expect(dropWeight(umbrella, { season: 'rain', falling: true }))
      .toBeGreaterThan(dropWeight(umbrella, { season: 'rain', falling: false }));

    const crown = getUrouroItem('crown');
    expect(dropWeight(crown, { crowd: 10 }))
      .toBeGreaterThan(dropWeight(crown, { crowd: 1 }));

    const mic = getUrouroItem('microphone');
    expect(dropWeight(mic, { dancing: true }))
      .toBeGreaterThan(dropWeight(mic, { dancing: false }));

    // 装備中・所持済みは出にくい
    expect(dropWeight(lantern, { sky: 'night', equippedIds: new Set(['lantern']) }))
      .toBeLessThan(dropWeight(lantern, { sky: 'night' }));
  });

  it('keeps companions rare unless boosted', () => {
    const cat = getUrouroItem('cat');
    const cap = getUrouroItem('cap');
    expect(dropWeight(cat, { sky: 'day' })).toBeLessThan(dropWeight(cap, { sky: 'day' }) / 10);
    expect(dropWeight(cat, { sky: 'day', activityBoost: true }))
      .toBeGreaterThan(dropWeight(cat, { sky: 'day' }) * 10);
    expect(sanitizeEquipped({ companion: 'cat', head: 'dog' }))
      .toEqual({ companion: 'cat' });
  });

  it('picks a catalog item', () => {
    for (const roll of [0, 0.25, 0.5, 0.75, 0.999]) {
      const item = pickDropItem({ sky: 'night', season: 'snow', falling: true }, () => roll);
      expect(getUrouroItem(item.id)).toBe(item);
    }
  });
});
