import { describe, expect, it } from 'vitest';
import {
  UROURO_ITEMS,
  activeSeasonalEvents,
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
  sanitizeCounters,
  mergeCounters,
  computeWakariLevel,
  computeWakariType,
  uroBalance,
  duplicateUroValue,
  recordUrouroChannelPost,
  urouroAchievementsStorageKey,
  urouroEquipmentStorageKey,
  makeBadgeHandRef,
  parseBadgeHandRef,
  isBadgeHandRef,
  profileBadgeATagValue,
  addProfileBadgeTags,
  removeProfileBadgeTags,
  moveProfileBadgeTags,
  awardReferencesBadge
} from './urouro-equipment.js';

describe('urouro-equipment', () => {
  it('catalog items have unique ids and valid slots', () => {
    const ids = UROURO_ITEMS.map(item => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of UROURO_ITEMS) {
      expect(['head', 'hand', 'companion']).toContain(item.slot);
      expect(item.emoji.length).toBeGreaterThan(0);
      if (item.slot === 'companion') {
        // 既定向きが未指定だと逆向きに付いてくるので必須
        expect(['left', 'right', 'front']).toContain(item.render.face);
      }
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
    const content = buildEquipmentContent({ head: 'cap' }, ['cap', 'flag'], null, ['plaza-post']);
    expect(parseEquipmentState(content))
      .toEqual({
        equipped: { head: 'cap' }, owned: ['cap', 'flag'],
        uro: { earned: 0, spent: 0 }, achievements: ['plaza-post'], counters: {}
      });
    // v:1（ownedなし）は装備中を所持として読む
    expect(parseEquipmentState('{"v":1,"equipped":{"hand":"umbrella"}}'))
      .toEqual({
        equipped: { hand: 'umbrella' }, owned: ['umbrella'],
        uro: { earned: 0, spent: 0 }, achievements: [], counters: {}
      });
    // 実績フラグは和集合で統合される
    const merged = mergeEquipmentState(
      { achievements: ['plaza-post'] }, { achievements: ['plaza-react'] }, 1000, 2000
    );
    expect(new Set(merged.achievements)).toEqual(new Set(['plaza-post', 'plaza-react']));
    expect(merged.differsFromRemote).toBe(true);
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

  it('syncs achievement counters by per-key max, excluding bumps', () => {
    // ホワイトリスト外（すれ違い等）と異常値は落とす
    expect(sanitizeCounters({ pickups: 3, bumps: { abc: 9 }, fireworks: -1, crackers: 1e30 }))
      .toEqual({ pickups: 3, crackers: 10_000_000 });
    expect(sanitizeCounters(null)).toEqual({});
    expect(mergeCounters({ pickups: 3, fireworks: 1 }, { pickups: 1, shootingStars: 2 }))
      .toEqual({ pickups: 3, fireworks: 1, shootingStars: 2 });

    const content = buildEquipmentContent({}, [], null, [], { pickups: 3, shootingStars: 1 });
    expect(parseEquipmentState(content).counters).toEqual({ pickups: 3, shootingStars: 1 });

    // あいさつ連鎖カウンタも同期対象（参加したかどうかだけで、相手は分からない）
    expect(sanitizeCounters({ waveChain: 1 })).toEqual({ waveChain: 1 });
    expect(mergeCounters({ waveChain: 1 }, {})).toEqual({ waveChain: 1 });

    const merged = mergeEquipmentState(
      { counters: { pickups: 5 } }, { counters: { pickups: 2, fireworks: 1 } }, 1000, 2000
    );
    expect(merged.counters).toEqual({ pickups: 5, fireworks: 1 });
    expect(merged.differsFromRemote).toBe(true);
    expect(mergeEquipmentState(
      { counters: { pickups: 2 } }, { counters: { pickups: 2 } }, 1000, 2000
    ).differsFromRemote).toBe(false);
  });

  it('computes wakari level from counters, owned and achievements', () => {
    expect(computeWakariLevel({}, 0, 0).level).toBe(1);
    expect(computeWakariLevel({ pickups: 2 }, 2, 1).level).toBe(1);
    // 1週間カジュアル相当
    expect(computeWakariLevel(
      { plazaPosts: 5, plazaReacts: 10, pickups: 15, crackers: 3, shootingStars: 2 }, 6, 5
    ).level).toBe(4);
    // 廃人相当
    expect(computeWakariLevel(
      { plazaPosts: 100, plazaReacts: 200, pickups: 300, fireworks: 80, shootingStars: 30 }, 22, 13
    ).level).toBe(8);
    // 放置拾いだけでは中盤で止まる
    expect(computeWakariLevel({ pickups: 500 }, 22, 5).level).toBe(5);
    const maxed = computeWakariLevel({ plazaPosts: 100000 }, 22, 14);
    expect(maxed.level).toBe(10);
    expect(maxed.nextAt).toBeNull();
    expect(maxed.toNext).toBe(0);
    const start = computeWakariLevel({}, 0, 0);
    expect(start.toNext).toBe(12);
  });

  it('classifies wakari type from score composition', () => {
    expect(computeWakariType({}, 0).type).toBe('newcomer');
    expect(computeWakariType({ plazaPosts: 100 }, 3).type).toBe('posts');
    expect(computeWakariType({ plazaReacts: 200 }, 3).type).toBe('reacts');
    expect(computeWakariType({ pickups: 300 }, 22).type).toBe('collect');
    expect(computeWakariType({ fireworks: 100, bonfires: 20 }, 5).type).toBe('festive');
    expect(computeWakariType({ shootingStars: 100 }, 2).type).toBe('night');
    expect(computeWakariType(
      { plazaPosts: 30, plazaReacts: 60, pickups: 80, crackers: 20, shootingStars: 10 }, 15
    ).type).toBe('balanced');
    const shares = computeWakariType({ plazaPosts: 25 }, 0).shares;
    expect(shares.posts).toBe(1);
  });

  it('caps uro counters so Infinity never propagates', () => {
    expect(sanitizeUro({ earned: Infinity, spent: 0 })).toEqual({ earned: 0, spent: 0 });
    expect(sanitizeUro({ earned: 1e30, spent: 5 }).earned).toBe(1_000_000_000);
    expect(uroBalance({ earned: Infinity, spent: 0 })).toBe(0);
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
    // 王冠は最上位の legendary 表示（重み・変換額は super と同じ）
    expect(crown.rarity).toBe('legendary');
    expect(dropWeight(crown, { crowd: 1 })).toBe(0.22);
    expect(duplicateUroValue(crown)).toBe(3);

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

  it('drops Christmas items only during the event window', () => {
    const tree = getUrouroItem('christmas-tree');
    const snowman = getUrouroItem('snowman');
    // 期間外は落ちない
    expect(activeSeasonalEvents(new Date(2026, 11, 19)).has('christmas')).toBe(false);
    expect(activeSeasonalEvents(new Date(2026, 11, 20)).has('christmas')).toBe(true);
    expect(activeSeasonalEvents(new Date(2026, 11, 25)).has('christmas')).toBe(true);
    expect(activeSeasonalEvents(new Date(2026, 11, 26)).has('christmas')).toBe(false);
    expect(dropWeight(tree, { date: new Date(2026, 11, 10) })).toBe(0);
    expect(dropWeight(tree, { date: new Date(2026, 11, 24) })).toBeGreaterThan(0);
    // 雪だるまは期間中でも条件なしではかなりレア、条件ありで狙える
    const inWindow = { date: new Date(2026, 11, 24), sky: 'day' };
    expect(dropWeight(snowman, inWindow))
      .toBeLessThan(dropWeight(getUrouroItem('cap'), inWindow) / 10);
    expect(dropWeight(snowman, { ...inWindow, activityBoost: true }))
      .toBeGreaterThan(dropWeight(snowman, inWindow) * 10);
    // 期間外の抽選では限定アイテムが選ばれない（roll=0 や roll=1 の境界でも落ちない）
    for (let i = 0; i <= 50; i++) {
      const picked = pickDropItem({ date: new Date(2026, 11, 10) }, () => i / 50);
      expect(picked.event).toBeUndefined();
    }
    // 拾った限定アイテムは期間外でも装備・所持できる
    expect(sanitizeEquipped({ hand: 'christmas-tree', companion: 'snowman' }))
      .toEqual({ hand: 'christmas-tree', companion: 'snowman' });
    expect(sanitizeOwned(['present'])).toEqual(['present']);
  });

  it('records urouro channel posts into the achievements record', () => {
    const store = new Map();
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    };
    const pk = 'c'.repeat(64);
    localStorage.setItem(`urouro-achievements:${pk}`, JSON.stringify({
      unlocked: { 'first-post': 123 },
      bumps: { ['d'.repeat(64)]: 2 },
      counters: { plazaPosts: 3 }
    }));
    recordUrouroChannelPost(pk);
    recordUrouroChannelPost(pk);
    const record = JSON.parse(localStorage.getItem(`urouro-achievements:${pk}`));
    expect(record.counters.channelPosts).toBe(2);
    expect(record.counters.plazaPosts).toBe(3);
    expect(record.unlocked).toEqual({ 'first-post': 123 });
    expect(record.bumps).toEqual({ ['d'.repeat(64)]: 2 });
    // 記録が無い状態からでも作れる
    const pk2 = 'e'.repeat(64);
    recordUrouroChannelPost(pk2);
    expect(JSON.parse(localStorage.getItem(`urouro-achievements:${pk2}`)).counters.channelPosts).toBe(1);
  });

  it('keeps production local storage keys unchanged outside beta', () => {
    // 本番では従来のキーそのまま（既存ユーザーの端末保存を壊さない）。
    // ベータでは接尾辞が付き、分離前の実績・カウンタを持ち込まない。
    const pk = 'f'.repeat(64);
    expect(urouroEquipmentStorageKey(pk)).toBe(`urouro-equipment:${pk}`);
    expect(urouroAchievementsStorageKey(pk)).toBe(`urouro-achievements:${pk}`);
  });

  it('picks a catalog item', () => {
    for (const roll of [0, 0.25, 0.5, 0.75, 0.999]) {
      const item = pickDropItem({ sky: 'night', season: 'snow', falling: true }, () => roll);
      expect(getUrouroItem(item.id)).toBe(item);
    }
  });

  it('accepts a badge hand ref only in the hand slot', () => {
    const ref = makeBadgeHandRef('a'.repeat(64), 'urouro-tester');
    expect(ref).toBe(`badge:30009:${'a'.repeat(64)}:urouro-tester`);
    expect(parseBadgeHandRef(ref)).toEqual({ issuer: 'a'.repeat(64), d: 'urouro-tester' });
    expect(sanitizeEquipped({ hand: ref })).toEqual({ hand: ref });
    expect(sanitizeEquipped({ head: ref })).toEqual({});
    expect(sanitizeEquipped({ hand: 'badge:30009:nothex:urouro-tester' })).toEqual({});
    expect(sanitizeEquipped({ hand: 'badge:30009:' + 'a'.repeat(64) + ':bad d!' })).toEqual({});
    expect(sanitizeEquipped({ hand: 'badge-medal' })).toEqual({ hand: 'badge-medal' });
    expect(makeBadgeHandRef('xyz', 'urouro-tester')).toBe('');
    expect(isBadgeHandRef(ref)).toBe(true);
    expect(isBadgeHandRef('balloon')).toBe(false);
  });

  it('adds a profile badge pair without dropping existing 30008 tags', () => {
    const issuer = 'a'.repeat(64);
    const other = 'b'.repeat(64);
    const awardId = 'c'.repeat(64);
    const badge = { issuer, d: 'urouro-tester', awardId };
    expect(profileBadgeATagValue(issuer.toUpperCase(), 'urouro-tester')).toBe(`30009:${issuer}:urouro-tester`);
    expect(profileBadgeATagValue('xyz', 'urouro-tester')).toBe('');

    // 既存の他バッジと未知タグはそのまま残る
    const current = [
      ['d', 'profile_badges'],
      ['a', `30009:${other}:other-badge`],
      ['e', 'd'.repeat(64)],
      ['x-custom', 'keep-me']
    ];
    expect(addProfileBadgeTags(current, badge)).toEqual([
      ...current,
      ['a', `30009:${issuer}:urouro-tester`],
      ['e', awardId]
    ]);
    // 元の配列は壊さない
    expect(current).toHaveLength(4);

    // 30008 が無い場合は d から作る
    expect(addProfileBadgeTags(null, badge)).toEqual([
      ['d', 'profile_badges'],
      ['a', `30009:${issuer}:urouro-tester`],
      ['e', awardId]
    ]);
    // d が欠けた既存タグには補う
    expect(addProfileBadgeTags([['a', `30009:${other}:other-badge`], ['e', 'd'.repeat(64)]], badge)[0])
      .toEqual(['d', 'profile_badges']);

    // 既に載っている・授与ID不正は発行不要（null）
    const listed = [['d', 'profile_badges'], ['a', `30009:${issuer}:urouro-tester`], ['e', awardId]];
    expect(addProfileBadgeTags(listed, badge)).toBeNull();
    expect(addProfileBadgeTags(null, { issuer, d: 'urouro-tester', awardId: 'nothex' })).toBeNull();
    expect(addProfileBadgeTags(null, { issuer: 'xyz', d: 'urouro-tester', awardId })).toBeNull();
  });

  it('removes every profile badge pair for the badge and keeps the rest', () => {
    const issuer = 'a'.repeat(64);
    const other = 'b'.repeat(64);
    const badge = { issuer, d: 'urouro-tester', awardId: 'c'.repeat(64) };
    const current = [
      ['d', 'profile_badges'],
      ['a', `30009:${issuer}:urouro-tester`],
      ['e', 'c'.repeat(64)],
      ['a', `30009:${other}:other-badge`],
      ['e', 'd'.repeat(64)],
      // 重複した組もすべて外れる
      ['a', `30009:${issuer}:urouro-tester`],
      ['e', 'e'.repeat(64)]
    ];
    expect(removeProfileBadgeTags(current, badge)).toEqual([
      ['d', 'profile_badges'],
      ['a', `30009:${other}:other-badge`],
      ['e', 'd'.repeat(64)]
    ]);
    // 載っていない・30008 自体が無い場合は発行不要（null）
    expect(removeProfileBadgeTags([['d', 'profile_badges']], badge)).toBeNull();
    expect(removeProfileBadgeTags(null, badge)).toBeNull();
    expect(removeProfileBadgeTags(current, { issuer: 'xyz', d: 'urouro-tester' })).toBeNull();
  });

  it('moves a visible profile badge pair and keeps hidden pairs and unknown tags in place', () => {
    const issuer = 'a'.repeat(64);
    const other = 'b'.repeat(64);
    const third = 'f'.repeat(64);
    const b1 = { issuer, d: 'badge-one' };
    const b2 = { issuer: other, d: 'badge-two' };
    const b3 = { issuer: third, d: 'badge-three' };
    const visible = [b1, b2, b3];
    const current = [
      ['d', 'profile_badges'],
      ['a', `30009:${issuer}:badge-one`],
      ['e', '1'.repeat(64)],
      // 表示されていない組（裏取りできなかった等）は位置も中身もそのまま
      ['a', `30009:${other}:hidden-badge`],
      ['e', '9'.repeat(64)],
      ['x-custom', 'keep-me'],
      ['a', `30009:${other}:badge-two`],
      ['e', '2'.repeat(64)],
      ['a', `30009:${third}:badge-three`],
      ['e', '3'.repeat(64)]
    ];
    // 真ん中を前へ: 表示中の並びだけ入れ替わり、隠れた組と未知タグは動かない
    expect(moveProfileBadgeTags(current, b2, -1, visible)).toEqual([
      ['d', 'profile_badges'],
      ['a', `30009:${other}:badge-two`],
      ['e', '2'.repeat(64)],
      ['a', `30009:${other}:hidden-badge`],
      ['e', '9'.repeat(64)],
      ['x-custom', 'keep-me'],
      ['a', `30009:${issuer}:badge-one`],
      ['e', '1'.repeat(64)],
      ['a', `30009:${third}:badge-three`],
      ['e', '3'.repeat(64)]
    ]);
    // 元の配列は壊さない
    expect(current[1]).toEqual(['a', `30009:${issuer}:badge-one`]);
    // 後へも同じく隣と入れ替わる
    expect(moveProfileBadgeTags(current, b2, 1, visible)[6]).toEqual(['a', `30009:${third}:badge-three`]);
    // 端・表示に無い・土台に無い組がある場合は発行不要（null）
    expect(moveProfileBadgeTags(current, b1, -1, visible)).toBeNull();
    expect(moveProfileBadgeTags(current, b3, 1, visible)).toBeNull();
    expect(moveProfileBadgeTags(current, { issuer, d: 'not-visible' }, 1, visible)).toBeNull();
    expect(moveProfileBadgeTags([['d', 'profile_badges']], b1, 1, visible)).toBeNull();
    expect(moveProfileBadgeTags(current, b1, 0, visible)).toBeNull();
    expect(moveProfileBadgeTags(null, b1, 1, visible)).toBeNull();
  });

  it('checks that an award event references the badge definition', () => {
    const issuer = 'a'.repeat(64);
    const ev = { tags: [['a', `30009:${issuer}:urouro-tester`], ['p', 'f'.repeat(64)]] };
    expect(awardReferencesBadge(ev, issuer, 'urouro-tester')).toBe(true);
    expect(awardReferencesBadge(ev, issuer, 'other-badge')).toBe(false);
    expect(awardReferencesBadge(ev, 'b'.repeat(64), 'urouro-tester')).toBe(false);
    // a タグが無い授与は落とさない
    expect(awardReferencesBadge({ tags: [['p', 'f'.repeat(64)]] }, issuer, 'urouro-tester')).toBe(true);
    expect(awardReferencesBadge(null, issuer, 'urouro-tester')).toBe(true);
  });
});
