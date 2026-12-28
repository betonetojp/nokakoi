import { describe, expect, it } from 'vitest';
import {
  UROURO_ITEMS,
  sortZukanItems,
  paginateItems,
  categoryItemPages,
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
  sanitizeFaceFrame,
  mergeFaceFrame,
  sanitizeUro,
  sanitizeCounters,
  mergeCounters,
  computeWakariLevel,
  computeWakariType,
  uroBalance,
  duplicateUroValue,
  recordUrouroChannelPost,
  recordUrouroChannelReact,
  isUrouroChannelMessage,
  UROURO_CHANNEL_ID,
  jstDateKey,
  consumeActiveDay,
  activeSeasonalEventsJst,
  omikujiResultFor,
  OMIKUJI_RESULTS,
  urouroAchievementsStorageKey,
  urouroEquipmentStorageKey,
  makeBadgeHandRef,
  parseBadgeHandRef,
  isBadgeHandRef,
  profileBadgeATagValue,
  addProfileBadgeTags,
  removeProfileBadgeTags,
  moveProfileBadgeTags,
  awardReferencesBadge,
  sanitizeCoinEvents,
  mergeCoinEvents,
  recordCoinEventResult,
  coinEventUroReward,
  coinPracticeUroReward,
  gainUro,
  coinEventTotal,
  coinEventPeriodTotal,
  COIN_EVENT_RESULT_MAX,
  sanitizeCoinPractice,
  mergeCoinPractice,
  recordCoinPracticeBest,
  coinPracticeBest,
  coinPracticeEntry,
  COIN_PRACTICE_KEEP_DAYS,
  coinEventMaxMonthTotal,
  coinPracticeMaxBest,
  coinPracticeMaxStreak,
  sanitizePlazaPostReward,
  mergePlazaPostReward,
  plazaPostUroReward,
  recordPlazaPostReward,
  PLAZA_POST_REWARD_AMOUNT,
  judgeReturnBoost,
  RETURN_BOOST_GAP_MS,
  readLastPlazaEntry,
  recordPlazaEntry,
  sanitizeVisitDays,
  mergeVisitDays,
  recordVisitDay,
  sanitizeWeekdayMedal,
  mergeWeekdayMedal,
  weekdayMedalWeekdays,
  normalizeWeekdayMedal,
  recordVisitAndMedal,
  VISIT_DAYS_KEEP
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
        uro: { earned: 0, spent: 0 }, achievements: ['plaza-post'], counters: {},
        coinEvents: { results: {} }, coinPractice: {}, plazaPostReward: {}, investment: {}, lottery: { months: {} },
        visitDays: [], weekdayMedal: { cycles: 0, since: '2027-01-04' }, investmentMonthly: {}, lotteryCumulative: { months: {} }, faceFrame: { owned: [], current: 'square' }
      });
    // v:1（ownedなし）は装備中を所持として読む
    expect(parseEquipmentState('{"v":1,"equipped":{"hand":"umbrella"}}'))
      .toEqual({
        equipped: { hand: 'umbrella' }, owned: ['umbrella'],
        uro: { earned: 0, spent: 0 }, achievements: [], counters: {},
        coinEvents: { results: {} }, coinPractice: {}, plazaPostReward: {}, investment: {}, lottery: { months: {} },
        visitDays: [], weekdayMedal: { cycles: 0, since: '2027-01-04' }, investmentMonthly: {}, lotteryCumulative: { months: {} }, faceFrame: { owned: [], current: 'square' }
      });
    // 実績フラグは和集合で統合される
    const merged = mergeEquipmentState(
      { achievements: ['plaza-post'] }, { achievements: ['plaza-react'] }, 1000, 2000
    );
    expect(new Set(merged.achievements)).toEqual(new Set(['plaza-post', 'plaza-react']));
    expect(merged.differsFromRemote).toBe(true);
  });

  it('round-trips and merges face frames (owned union, current from newer)', () => {
    expect(sanitizeFaceFrame({ owned: ['circle', 'circle', 'nope'], current: 'circle' }))
      .toEqual({ owned: ['circle'], current: 'circle' });
    // 未所持の形は current にできない
    expect(sanitizeFaceFrame({ owned: [], current: 'circle' }))
      .toEqual({ owned: [], current: 'square' });
    expect(sanitizeFaceFrame(null)).toEqual({ owned: [], current: 'square' });
    const content = buildEquipmentContent({}, [], null, [], null, null, null, null, null, null,
      { faceFrame: { owned: ['circle'], current: 'circle' } });
    expect(parseEquipmentState(content).faceFrame).toEqual({ owned: ['circle'], current: 'circle' });
    // 旧版 content（faceFrame なし）は既定で読む
    expect(parseEquipmentState('{"v":10,"equipped":{}}').faceFrame)
      .toEqual({ owned: [], current: 'square' });
    expect(mergeFaceFrame(
      { owned: ['circle'], current: 'circle' }, { owned: [], current: 'square' }, 3000, 2000
    )).toEqual({ owned: ['circle'], current: 'circle' });
    expect(mergeFaceFrame(
      { owned: ['circle'], current: 'circle' }, { owned: [], current: 'square' }, 1000, 2000
    )).toEqual({ owned: ['circle'], current: 'square' });
    const merged = mergeEquipmentState(
      { faceFrame: { owned: ['circle'], current: 'circle' } }, {}, 3000, 2000
    );
    expect(merged.faceFrame).toEqual({ owned: ['circle'], current: 'circle' });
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
    // コインイベントのカウンタも回数・枚数だけを同期する
    expect(sanitizeCounters({ coinEventPlays: 2, coinEventCoins: 31, anchorDashes: 9 }))
      .toEqual({ coinEventPlays: 2, coinEventCoins: 31, anchorDashes: 9 });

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

  it('judges seasonal drops on the JST date boundary', () => {
    const tree = getUrouroItem('christmas-tree');
    // 2026-12-25 16:00 UTC = 12/26 01:00 JST（正月期間入り・クリスマス終了）
    const boundary = Date.UTC(2026, 11, 25, 16, 0);
    expect(activeSeasonalEventsJst(boundary).has('newyear')).toBe(true);
    expect(activeSeasonalEventsJst(boundary).has('christmas')).toBe(false);
    // ドロップ重みも JST 判定にそろう（UTC 日付ではまだ 12/25 でも落ちない）
    expect(dropWeight(tree, { date: boundary })).toBe(0);
    // 2026-12-25 14:00 UTC = 12/25 23:00 JST（クリスマス期間中）
    expect(dropWeight(tree, { date: Date.UTC(2026, 11, 25, 14, 0) })).toBeGreaterThan(0);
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

  it('dropWeight follows JST for seasonal windows at a boundary instant (v2.3.2)', () => {
    // 2026-12-25 16:30 UTC = 12-26 01:30 JST（正月開始）/ NY では 12-25 11:30（クリスマス中）。
    // 端末のタイムゾーンによらず JST の季節で落ちること
    const prevTz = process.env.TZ;
    process.env.TZ = 'America/New_York';
    try {
      const tree = getUrouroItem('christmas-tree');
      const mochi = getUrouroItem('kagami-mochi');
      const boundary = new Date(Date.UTC(2026, 11, 25, 16, 30));
      expect(dropWeight(mochi, { date: boundary })).toBeGreaterThan(0);
      expect(dropWeight(tree, { date: boundary })).toBe(0);
      // JST でまだクリスマスの時刻（12-25 23:30 JST = 14:30 UTC）は逆になる
      const beforeBoundary = new Date(Date.UTC(2026, 11, 25, 14, 30));
      expect(dropWeight(tree, { date: beforeBoundary })).toBeGreaterThan(0);
      expect(dropWeight(mochi, { date: beforeBoundary })).toBe(0);
    } finally {
      if (prevTz === undefined) delete process.env.TZ;
      else process.env.TZ = prevTz;
    }
  });

  it('drops New Year items only during the year-crossing window', () => {
    const mochi = getUrouroItem('kagami-mochi');
    const sheep = getUrouroItem('sheep');
    // 境界: 12/25 はクリスマス、12/26 から正月、1/7 まで、1/8 で終わる
    expect(activeSeasonalEvents(new Date(2026, 11, 25)).has('newyear')).toBe(false);
    expect(activeSeasonalEvents(new Date(2026, 11, 26)).has('newyear')).toBe(true);
    expect(activeSeasonalEvents(new Date(2027, 0, 7)).has('newyear')).toBe(true);
    expect(activeSeasonalEvents(new Date(2027, 0, 8)).has('newyear')).toBe(false);
    expect(activeSeasonalEvents(new Date(2026, 11, 26)).has('christmas')).toBe(false);
    expect(dropWeight(mochi, { date: new Date(2026, 11, 25) })).toBe(0);
    expect(dropWeight(mochi, { date: new Date(2026, 11, 26) })).toBeGreaterThan(0);
    expect(dropWeight(sheep, { date: new Date(2027, 0, 7) })).toBeGreaterThan(0);
    expect(dropWeight(sheep, { date: new Date(2027, 0, 8) })).toBe(0);
    // 期間中の抽選では正月アイテムが選ばれうる。期間外では選ばれない
    for (let i = 0; i <= 50; i++) {
      const picked = pickDropItem({ date: new Date(2027, 0, 20) }, () => i / 50);
      expect(picked.event).toBeUndefined();
    }
    // 拾った限定アイテムは期間後も装備・所持できる
    expect(sanitizeEquipped({ head: 'kagami-mochi', companion: 'sheep' }))
      .toEqual({ head: 'kagami-mochi', companion: 'sheep' });
    // JST 判定: 2026-12-26 00:00 JST（= 12/25 15:00 UTC）から正月
    expect(activeSeasonalEventsJst(Date.UTC(2026, 11, 25, 14, 59)).has('newyear')).toBe(false);
    expect(activeSeasonalEventsJst(Date.UTC(2026, 11, 25, 15, 0)).has('newyear')).toBe(true);
    expect(activeSeasonalEventsJst(Date.UTC(2027, 0, 7, 14, 59)).has('newyear')).toBe(true);
    expect(activeSeasonalEventsJst(Date.UTC(2027, 0, 7, 15, 0)).has('newyear')).toBe(false);
  });

  it('draws deterministic omikuji results per pubkey and JST date', () => {
    const pk = 'c'.repeat(64);
    // 同じ pubkey＋日付では何度引いても同じ（全端末一致）
    const first = omikujiResultFor(pk, '2027-01-01');
    expect(omikujiResultFor(pk, '2027-01-01')).toBe(first);
    expect(omikujiResultFor(pk.toUpperCase(), '2027-01-01')).toBe(first);
    // 日付が変われば結果も変わりうる（少なくとも固定ではない）
    const byDay = new Set();
    for (let d = 1; d <= 31; d++) {
      byDay.add(omikujiResultFor(pk, `2027-01-${String(d).padStart(2, '0')}`).id);
    }
    expect(byDay.size).toBeGreaterThan(1);
    // 分布: 凶は約10%、大吉も約10%（大量の pubkey で検証）
    const counts = {};
    const N = 4000;
    for (let i = 0; i < N; i++) {
      const fakePk = i.toString(16).padStart(64, '0');
      const r = omikujiResultFor(fakePk, '2027-01-01');
      counts[r.id] = (counts[r.id] || 0) + 1;
    }
    for (const result of OMIKUJI_RESULTS) {
      const share = (counts[result.id] || 0) / N;
      expect(Math.abs(share - result.weight / 100)).toBeLessThan(0.03);
    }
    expect(OMIKUJI_RESULTS.reduce((s, r) => s + r.weight, 0)).toBe(100);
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

  it('syncs playstyle counters by per-key max and caps them', () => {
    // 遊び方カウンタ束の新キーも既存と同じく max 統合・上限で頭打ちになる
    expect(sanitizeCounters({ jumps: 5, homeActions: 2, dropsSeen: 1e30, zaps: 9 }))
      .toEqual({ jumps: 5, homeActions: 2, dropsSeen: 10_000_000 });
    expect(mergeCounters(
      { jumps: 3, activeDays: 4, plazaReplies: 1 },
      { jumps: 7, activeDays: 2, channelReacts: 5 }
    )).toEqual({ jumps: 7, activeDays: 4, plazaReplies: 1, channelReacts: 5 });
    // 旧 30078（新キー無し）を取り込んでも 0 扱いで壊れない
    const content = buildEquipmentContent({}, [], null, [], { pickups: 1 });
    expect(parseEquipmentState(content).counters).toEqual({ pickups: 1 });
    const merged = mergeEquipmentState(
      { counters: { jumps: 2 } }, { counters: { pickups: 1 } }, 1000, 2000
    );
    expect(merged.counters).toEqual({ jumps: 2, pickups: 1 });
    expect(merged.differsFromRemote).toBe(true);
  });

  it('records urouro channel reactions into the achievements record', () => {
    const store = new Map();
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    };
    const pk = 'a'.repeat(64);
    recordUrouroChannelReact(pk);
    recordUrouroChannelReact(pk);
    recordUrouroChannelPost(pk);
    const record = JSON.parse(localStorage.getItem(`urouro-achievements:${pk}`));
    expect(record.counters.channelReacts).toBe(2);
    expect(record.counters.channelPosts).toBe(1);
  });

  it('identifies urouro channel messages for reaction counting', () => {
    expect(isUrouroChannelMessage({ kind: 42, tags: [['e', UROURO_CHANNEL_ID, '', 'root']] })).toBe(true);
    expect(isUrouroChannelMessage({ kind: 42, tags: [['e', 'f'.repeat(64)]] })).toBe(false);
    expect(isUrouroChannelMessage({ kind: 1, tags: [['e', UROURO_CHANNEL_ID]] })).toBe(false);
    expect(isUrouroChannelMessage({ kind: 42, tags: [] })).toBe(false);
    expect(isUrouroChannelMessage({ kind: 42 })).toBe(false);
    expect(isUrouroChannelMessage(null)).toBe(false);
  });

  it('counts active days once per JST day and never for past dates', () => {
    const store = new Map();
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    };
    const pk = 'b'.repeat(64);
    // 2026-12-26 00:30 JST = 2026-12-25 15:30 UTC
    const jst0030 = Date.UTC(2026, 11, 25, 15, 30);
    expect(jstDateKey(jst0030)).toBe('2026-12-26');
    // JST 23:59 は同じ日、翌 00:00 で日が変わる
    expect(jstDateKey(Date.UTC(2026, 11, 26, 14, 59))).toBe('2026-12-26');
    expect(jstDateKey(Date.UTC(2026, 11, 26, 15, 0))).toBe('2026-12-27');
    expect(consumeActiveDay(pk, jst0030)).toBe(true);
    // 同日2回目は数えない
    expect(consumeActiveDay(pk, jst0030 + 60 * 60 * 1000)).toBe(false);
    // 翌日は数える
    expect(consumeActiveDay(pk, Date.UTC(2026, 11, 26, 15, 0))).toBe(true);
    // 端末時計が過去へずれたら数えない（二重計上防止）
    expect(consumeActiveDay(pk, jst0030)).toBe(false);
    expect(consumeActiveDay('', jst0030)).toBe(false);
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

  it('merges coin event results per event so double participation counts once', () => {
    // スマホで12枚、PCで9枚拾った同じイベントは多い方だけ数える
    const phone = { results: { 'coin-100': 12, 'coin-101': 5 } };
    const pc = { results: { 'coin-100': 9, 'coin-102': 7 } };
    const merged = mergeCoinEvents(phone, pc);
    expect(merged.results).toEqual({ 'coin-100': 12, 'coin-101': 5, 'coin-102': 7 });
    expect(coinEventTotal(merged)).toBe(24);
    // 記録も同じ規則（小さい結果で上書きされない）
    expect(recordCoinEventResult(merged, 'coin-100', 3).results['coin-100']).toBe(12);
    expect(recordCoinEventResult(merged, 'coin-103', 4).results['coin-103']).toBe(4);
    // 0枚・不正ID・テストIDは記録しない
    expect(recordCoinEventResult(merged, 'coin-104', 0).results['coin-104']).toBeUndefined();
    expect(recordCoinEventResult(merged, 'coin-test-123', 5).results['coin-test-123']).toBeUndefined();
  });

  it('pays uro for coin showers once per event, by the increase only', () => {
    const empty = { results: {} };
    expect(coinEventUroReward(empty, 'coin-200', 7)).toBe(7);
    const recorded = recordCoinEventResult(empty, 'coin-200', 7);
    // 同じ結果の再記録では二重に払わない
    expect(coinEventUroReward(recorded, 'coin-200', 7)).toBe(0);
    expect(coinEventUroReward(recorded, 'coin-200', 3)).toBe(0);
    // 増えた分だけ払う
    expect(coinEventUroReward(recorded, 'coin-200', 10)).toBe(3);
    // 0枚・不正ID・テストIDは払わない
    expect(coinEventUroReward(empty, 'coin-201', 0)).toBe(0);
    expect(coinEventUroReward(empty, 'coin-test-1', 5)).toBe(0);
    expect(coinEventUroReward(empty, 'practice-20261221', 5)).toBe(0);
  });

  it('pays uro for daily practice only on best improvement, by the difference', () => {
    // 初回はベスト分
    expect(coinPracticeUroReward(null, 12)).toBe(12);
    expect(coinPracticeUroReward(0, 12)).toBe(12);
    // 更新差分だけ
    expect(coinPracticeUroReward(12, 15)).toBe(3);
    // 同点・低下・0枚は払わない
    expect(coinPracticeUroReward(12, 12)).toBe(0);
    expect(coinPracticeUroReward(12, 5)).toBe(0);
    expect(coinPracticeUroReward(null, 0)).toBe(0);
  });

  it('gainUro adds to earned with clamping', () => {
    expect(gainUro({ earned: 10, spent: 3 }, 5)).toEqual({ earned: 15, spent: 3 });
    expect(gainUro(null, 5)).toEqual({ earned: 5, spent: 0 });
    expect(gainUro({ earned: 10, spent: 3 }, -2)).toEqual({ earned: 10, spent: 3 });
    expect(gainUro({ earned: 10, spent: 3 }, 0)).toEqual({ earned: 10, spent: 3 });
  });

  it('sanitizes coin event results and caps the retained window', () => {
    expect(sanitizeCoinEvents(null)).toEqual({ results: {} });
    expect(sanitizeCoinEvents({ results: { 'coin-1': 5, 'coin-x': 3, 'coin-2': -1, 'coin-3': 1e9 } }))
      .toEqual({ results: { 'coin-1': 5, 'coin-3': 10_000 } });
    const many = { results: {} };
    for (let i = 0; i < COIN_EVENT_RESULT_MAX + 25; i++) {
      many.results[`coin-${1000 + i}`] = 1;
    }
    const capped = sanitizeCoinEvents(many);
    expect(Object.keys(capped.results)).toHaveLength(COIN_EVENT_RESULT_MAX);
    // 新しい方（バケット番号の大きい方）が残る
    expect(capped.results['coin-1224']).toBe(1);
    expect(capped.results['coin-1000']).toBeUndefined();
  });

  it('totals coin events per JST month from the retained results', () => {
    // バケット開始時刻の JST 月で振り分ける
    const decBucket = Math.floor(Date.UTC(2026, 11, 20, 3, 0) / (30 * 60 * 1000));
    const janBucket = Math.floor(Date.UTC(2027, 0, 5, 3, 0) / (30 * 60 * 1000));
    const state = { results: { [`coin-${decBucket}`]: 10, [`coin-${janBucket}`]: 7 } };
    expect(coinEventPeriodTotal(state, '2026-12')).toBe(10);
    expect(coinEventPeriodTotal(state, '2027-01')).toBe(7);
    expect(coinEventPeriodTotal(state, '2027-02')).toBe(0);
    expect(coinEventTotal(state)).toBe(17);
  });

  it('round-trips coin events through equipment content and merge', () => {
    const content = buildEquipmentContent({}, [], null, [], null, { results: { 'coin-7': 11 } });
    expect(parseEquipmentState(content).coinEvents).toEqual({ results: { 'coin-7': 11 } });
    const merged = mergeEquipmentState(
      { coinEvents: { results: { 'coin-7': 11 } } },
      { coinEvents: { results: { 'coin-7': 4, 'coin-8': 2 } } },
      1000, 2000
    );
    expect(merged.coinEvents.results).toEqual({ 'coin-7': 11, 'coin-8': 2 });
    expect(merged.differsFromRemote).toBe(true);
    expect(mergeEquipmentState(
      { coinEvents: { results: { 'coin-7': 11 } } },
      { coinEvents: { results: { 'coin-7': 11 } } },
      1000, 2000
    ).differsFromRemote).toBe(false);
  });

  it('keeps only the daily best for coin practice and merges per date', () => {
    // 低い記録では上書きされない。0枚の挑戦も「今日やった」として残る。
    // 記録は { best, total } の対で、total はベスト回の総コイン数
    let practice = recordCoinPracticeBest({}, '2026-12-21', 12, 60);
    expect(practice['2026-12-21']).toEqual({ best: 12, total: 60 });
    practice = recordCoinPracticeBest(practice, '2026-12-21', 5, 60);
    expect(practice['2026-12-21']).toEqual({ best: 12, total: 60 });
    practice = recordCoinPracticeBest(practice, '2026-12-21', 20, 25);
    expect(practice['2026-12-21']).toEqual({ best: 20, total: 25 });
    // 0枚でもその回の総数が記録される
    practice = recordCoinPracticeBest(practice, '2026-12-22', 0, 9);
    expect(practice['2026-12-22']).toEqual({ best: 0, total: 9 });
    expect(coinPracticeBest(practice, '2026-12-21')).toBe(20);
    expect(coinPracticeBest(practice, '2026-12-23')).toBeNull();
    expect(coinPracticeEntry(practice, '2026-12-21')).toEqual({ best: 20, total: 25 });
    expect(coinPracticeEntry(practice, '2026-12-23')).toBeNull();
    // 不正な日付・値は落とす。旧形式（数値のみ）は total: null として読める
    expect(recordCoinPracticeBest(practice, '20261221', 9)['20261221']).toBeUndefined();
    expect(sanitizeCoinPractice({ '2026-12-21': -3, 'x': 5, '2026-12-20': 1e9 }))
      .toEqual({ '2026-12-20': { best: 10_000, total: null } });
    // 信用できない総数（枚数未満・0・非数値）は null に落とす
    expect(sanitizeCoinPractice({
      '2026-12-21': { best: 12, total: 5 },
      '2026-12-20': { best: 0, total: 0 },
      '2026-12-19': { best: 3, total: 'x' },
      '2026-12-18': { best: 3, total: 18 },
      '2026-12-17': null
    })).toEqual({
      '2026-12-21': { best: 12, total: null },
      '2026-12-20': { best: 0, total: null },
      '2026-12-19': { best: 3, total: null },
      '2026-12-18': { best: 3, total: 18 }
    });
    // 端末間統合: 枚数の大きい方を勝ちとし、その回の総数を対で保持する
    const merged = mergeCoinPractice(
      { '2026-12-21': { best: 12, total: 60 }, '2026-12-20': { best: 3, total: 9 } },
      { '2026-12-21': { best: 9, total: 115 }, '2026-12-22': { best: 7, total: 25 } }
    );
    expect(merged).toEqual({
      '2026-12-21': { best: 12, total: 60 },
      '2026-12-20': { best: 3, total: 9 },
      '2026-12-22': { best: 7, total: 25 }
    });
    // 同点は総数の大きい方を残す（総数なしの旧形式より総数ありが勝つ）
    expect(mergeCoinPractice(
      { '2026-12-21': { best: 12, total: 60 } },
      { '2026-12-21': { best: 12, total: 115 } }
    )['2026-12-21']).toEqual({ best: 12, total: 115 });
    expect(mergeCoinPractice(
      { '2026-12-21': 12 },
      { '2026-12-21': { best: 12, total: 60 } }
    )['2026-12-21']).toEqual({ best: 12, total: 60 });
    // 旧形式（数値のみ）が混ざっても統合できる
    expect(mergeCoinPractice(
      { '2026-12-21': 14, '2026-12-20': { best: 3, total: 9 } },
      { '2026-12-21': { best: 6, total: 60 }, '2026-12-22': 7 }
    )).toEqual({
      '2026-12-21': { best: 14, total: null },
      '2026-12-20': { best: 3, total: 9 },
      '2026-12-22': { best: 7, total: null }
    });
    // 直近14日分だけ残す（新しい日付が残る）
    const many = {};
    for (let d = 1; d <= 20; d++) {
      many[`2026-12-${String(d).padStart(2, '0')}`] = { best: d, total: 100 };
    }
    const pruned = sanitizeCoinPractice(many);
    expect(Object.keys(pruned)).toHaveLength(COIN_PRACTICE_KEEP_DAYS);
    expect(pruned['2026-12-20']).toEqual({ best: 20, total: 100 });
    expect(pruned['2026-12-01']).toBeUndefined();
  });

  it('round-trips coin practice through equipment content and merge', () => {
    const content = buildEquipmentContent(
      {}, [], null, [], null, { results: {} }, { '2026-12-21': { best: 14, total: 25 } }
    );
    expect(JSON.parse(content).v).toBe(11);
    expect(JSON.parse(content).coinPractice).toEqual({ '2026-12-21': { best: 14, total: 25 } });
    expect(parseEquipmentState(content).coinPractice)
      .toEqual({ '2026-12-21': { best: 14, total: 25 } });
    // 練習記録の無い旧contentも読める
    const legacy = JSON.stringify({ v: 5, equipped: {}, owned: [], coinEvents: { results: {} } });
    expect(parseEquipmentState(legacy).coinPractice).toEqual({});
    // 数値のみの旧形式の練習記録も読める（total は null）
    const legacyNumeric = JSON.stringify({
      v: 6, equipped: {}, owned: [], coinPractice: { '2026-12-21': 14 }
    });
    expect(parseEquipmentState(legacyNumeric).coinPractice)
      .toEqual({ '2026-12-21': { best: 14, total: null } });
    const merged = mergeEquipmentState(
      { coinPractice: { '2026-12-21': { best: 14, total: 25 } } },
      { coinPractice: { '2026-12-21': { best: 6, total: 60 }, '2026-12-20': { best: 2, total: 9 } } },
      1000, 2000
    );
    expect(merged.coinPractice).toEqual({
      '2026-12-21': { best: 14, total: 25 },
      '2026-12-20': { best: 2, total: 9 }
    });
    expect(merged.differsFromRemote).toBe(true);
    expect(mergeEquipmentState(
      { coinPractice: { '2026-12-21': { best: 14, total: 25 } } },
      { coinPractice: { '2026-12-21': { best: 14, total: 25 } } },
      1000, 2000
    ).differsFromRemote).toBe(false);
    // 同点で総数だけ大きい統合はリモートと差分になる（公開し直す）
    expect(mergeEquipmentState(
      { coinPractice: { '2026-12-21': { best: 14, total: 60 } } },
      { coinPractice: { '2026-12-21': { best: 14, total: 25 } } },
      1000, 2000
    ).differsFromRemote).toBe(true);
  });

  it('takes the max monthly coin total across months for achievements', () => {
    // バケット番号は30分単位。JSTの月境界で振り分ける
    const bucketOf = (iso) => Math.floor(Date.parse(iso) / (30 * 60 * 1000));
    const dec = bucketOf('2026-12-20T00:00:00+09:00');
    const jan = bucketOf('2027-01-05T00:00:00+09:00');
    const events = { results: {
      [`coin-${dec}`]: 60,
      [`coin-${dec + 1}`]: 50,
      [`coin-${jan}`]: 30
    } };
    expect(coinEventMaxMonthTotal(events)).toBe(110);
    expect(coinEventMaxMonthTotal({ results: {} })).toBe(0);
    expect(coinEventMaxMonthTotal(null)).toBe(0);
    // 過去月だけでも最大として残る（月替わりで未到達に戻らない）
    expect(coinEventMaxMonthTotal({ results: { [`coin-${dec}`]: 100 } })).toBe(100);
  });

  it('computes practice max best and longest streak across month boundaries', () => {
    const practice = {
      '2026-12-30': { best: 10, total: 40 },
      '2026-12-31': { best: 0, total: 40 },
      '2027-01-01': { best: 40, total: 40 },
      '2027-01-03': { best: 5, total: 40 }
    };
    expect(coinPracticeMaxBest(practice)).toBe(40);
    // 12/30→12/31→1/1 の3日連続（0枚の日も挑戦日として数える）
    expect(coinPracticeMaxStreak(practice)).toBe(3);
    expect(coinPracticeMaxBest({})).toBe(0);
    expect(coinPracticeMaxStreak({})).toBe(0);
    expect(coinPracticeMaxStreak({ '2026-12-21': { best: 1, total: 40 } })).toBe(1);
  });

  it('pays the plaza post bonus once per JST day, by the unpaid difference only', () => {
    const empty = {};
    expect(plazaPostUroReward(empty, '2026-12-21')).toBe(PLAZA_POST_REWARD_AMOUNT);
    const paid = recordPlazaPostReward(empty, '2026-12-21');
    expect(paid).toEqual({ '2026-12-21': PLAZA_POST_REWARD_AMOUNT });
    // 同日の再投稿では払わない
    expect(plazaPostUroReward(paid, '2026-12-21')).toBe(0);
    // 翌日はまた払える
    expect(plazaPostUroReward(paid, '2026-12-22')).toBe(PLAZA_POST_REWARD_AMOUNT);
    // 他端末で払い済みの記録が統合されれば二重払いにならない
    const merged = mergePlazaPostReward({}, paid);
    expect(plazaPostUroReward(merged, '2026-12-21')).toBe(0);
    // 不正な日付・額は落とす
    expect(sanitizePlazaPostReward({ '2026-13-01': 5, '2026-12-21': -3, 'x': 5 }))
      .toEqual({ '2026-13-01': 5 });
    expect(plazaPostUroReward(paid, 'not-a-date')).toBe(0);
  });

  it('round-trips the plaza post bonus through equipment content and merge', () => {
    const content = buildEquipmentContent(
      {}, [], null, [], null, null, null, { '2026-12-21': 5 }
    );
    expect(JSON.parse(content).v).toBe(11);
    expect(parseEquipmentState(content).plazaPostReward).toEqual({ '2026-12-21': 5 });
    // 記録の無い旧contentも読める
    const legacy = JSON.stringify({ v: 6, equipped: {}, owned: [] });
    expect(parseEquipmentState(legacy).plazaPostReward).toEqual({});
    const merged = mergeEquipmentState(
      { plazaPostReward: { '2026-12-21': 5 } },
      { plazaPostReward: { '2026-12-20': 5 } },
      1000, 2000
    );
    expect(merged.plazaPostReward).toEqual({ '2026-12-21': 5, '2026-12-20': 5 });
    expect(merged.differsFromRemote).toBe(true);
    expect(mergeEquipmentState(
      { plazaPostReward: { '2026-12-21': 5 } },
      { plazaPostReward: { '2026-12-21': 5 } },
      1000, 2000
    ).differsFromRemote).toBe(false);
  });

  it('round-trips investment records through equipment content and merge', () => {
    const record = {
      dir: 'up', stake: 30, escrow: 30, watch: false,
      orderedAt: 1000, settled: true, delta: 4, settledAt: 2000
    };
    const content = buildEquipmentContent(
      {}, [], null, [], null, null, null, null, { '2026-12-21': record }
    );
    expect(JSON.parse(content).v).toBe(11);
    expect(parseEquipmentState(content).investment).toEqual({ '2026-12-21': record });
    // 投資記録の無い旧content（v:7）も読める
    const legacy = JSON.stringify({ v: 7, equipped: {}, owned: [] });
    expect(parseEquipmentState(legacy).investment).toEqual({});
    // 統合は日付ごと。精算済みが未精算に勝つ
    const merged = mergeEquipmentState(
      { investment: { '2026-12-21': { ...record, settled: false, delta: null, settledAt: null } } },
      { investment: { '2026-12-21': record, '2026-12-20': { ...record, dir: 'down' } } },
      1000, 2000
    );
    expect(merged.investment['2026-12-21']).toEqual(record);
    expect(merged.investment['2026-12-20'].dir).toBe('down');
    expect(merged.differsFromRemote).toBe(false);
    const localOnly = mergeEquipmentState(
      { investment: { '2026-12-21': record } }, {}, 1000, 2000
    );
    expect(localOnly.differsFromRemote).toBe(true);
  });

  it('round-trips lottery state through equipment content and merge', () => {
    const lottery = {
      months: {
        '2026-12': {
          drops: { '2026-12-21': '0123' },
          claimed: {
            tier: 2, uro: 300, at: 1234,
            winners: { 1: ['0001'], 2: ['0123', '0002', '0003'], 3: [] },
            tickets: ['0123']
          }
        }
      }
    };
    const content = buildEquipmentContent(
      {}, [], null, [], null, null, null, null, null, lottery
    );
    expect(JSON.parse(content).v).toBe(11);
    expect(parseEquipmentState(content).lottery).toEqual(lottery);
    // 宝くじの無い旧content（v:8）も読める
    const legacy = JSON.stringify({ v: 8, equipped: {}, owned: [] });
    expect(parseEquipmentState(legacy).lottery).toEqual({ months: {} });
    // 統合は月ごとのドロップ和集合＋受け取り済み優先
    const merged = mergeEquipmentState(
      { lottery: { months: { '2026-12': { drops: { '2026-12-22': '4567' }, claimed: null } } } },
      { lottery },
      1000, 2000
    );
    expect(merged.lottery.months['2026-12'].drops).toEqual({ '2026-12-21': '0123', '2026-12-22': '4567' });
    expect(merged.lottery.months['2026-12'].claimed).toEqual(lottery.months['2026-12'].claimed);
    expect(merged.differsFromRemote).toBe(true);
    // 宝くじ景品アイテムはドロップ抽選に出ない
    expect(dropWeight(getUrouroItem('lottery-gold'), {})).toBe(0);
    expect(dropWeight(getUrouroItem('lottery-hazure'), {})).toBe(0);
  });

  it('multiplies drop weight by the return boost for every item, stacking with the companion boost', () => {
    const cap = getUrouroItem('cap');
    const cat = getUrouroItem('cat');
    const base = { sky: 'day', season: 'none', falling: false, crowd: 0, dancing: false };
    expect(dropWeight(cap, { ...base, returnBoost: 2 }))
      .toBeCloseTo(dropWeight(cap, base) * 2);
    // お供の倍率とも乗算で併存する
    expect(dropWeight(cat, { ...base, activityBoost: true, returnBoost: 2 }))
      .toBeCloseTo(dropWeight(cat, { ...base, activityBoost: true }) * 2);
    expect(dropWeight(cat, { ...base, activityBoost: false, returnBoost: 2 }))
      .toBeCloseTo(dropWeight(cat, { ...base, activityBoost: false }) * 2);
    // 不正値・1以下は効かない
    expect(dropWeight(cap, { ...base, returnBoost: 1 })).toBe(dropWeight(cap, base));
    expect(dropWeight(cap, { ...base, returnBoost: NaN })).toBe(dropWeight(cap, base));
    expect(dropWeight(cap, { ...base, returnBoost: 'x' })).toBe(dropWeight(cap, base));
  });

  it('judges the return boost by the gap since the last play', () => {
    const entry = Date.parse('2026-12-21T08:00:00+09:00');
    expect(judgeReturnBoost(entry - RETURN_BOOST_GAP_MS, entry)).toBe(true);
    expect(judgeReturnBoost(entry - RETURN_BOOST_GAP_MS + 1, entry)).toBe(false);
    expect(judgeReturnBoost(entry - 24 * 60 * 60 * 1000, entry)).toBe(false);
    // 記録がなければ発動しない（初回プレイ）
    expect(judgeReturnBoost(0, entry)).toBe(false);
    expect(judgeReturnBoost(null, entry)).toBe(false);
    // 端末ローカルの最終入場の往復
    const pk = 'c'.repeat(64);
    expect(readLastPlazaEntry(pk)).toBe(0);
    recordPlazaEntry(pk, entry);
    expect(readLastPlazaEntry(pk)).toBe(entry);
  });

  it('records visit days from 2027-01-01 with union merge and a 400-day cap', () => {
    // 記録開始前は数えない
    expect(recordVisitDay([], '2026-12-31')).toEqual([]);
    expect(recordVisitDay([], '2027-01-01')).toEqual(['2027-01-01']);
    // 不正な日付・重複は落とす
    expect(sanitizeVisitDays(['2027-02-30', '2027-01-02', '2027-01-02', 'x']))
      .toEqual(['2027-01-02']);
    // 和集合同期
    expect(mergeVisitDays(['2027-01-01', '2027-01-03'], ['2027-01-02', '2027-01-03']))
      .toEqual(['2027-01-01', '2027-01-02', '2027-01-03']);
    // 400日上限（古い方から落ちる）
    const many = [];
    const start = Date.UTC(2027, 0, 1);
    for (let i = 0; i < VISIT_DAYS_KEEP + 10; i++) {
      many.push(new Date(start + i * 86400000).toISOString().slice(0, 10));
    }
    const capped = sanitizeVisitDays(many);
    expect(capped).toHaveLength(VISIT_DAYS_KEEP);
    expect(capped[0]).toBe(many[10]);
  });

  it('runs the weekday medal from Monday 2027-01-04 with carryover', () => {
    // 初期値は 2027-01-04（月）。1/1〜1/3 は来訪日数には入るがメダルには入らない
    expect(sanitizeWeekdayMedal(null)).toEqual({ cycles: 0, since: '2027-01-04' });
    expect(sanitizeWeekdayMedal({ cycles: 2, since: '2026-12-01' }))
      .toEqual({ cycles: 2, since: '2027-01-04' });
    const early = ['2027-01-01', '2027-01-02', '2027-01-03'];
    expect(weekdayMedalWeekdays(early, null).size).toBe(0);
    // 1/4（月）〜1/10（日）で1周目がそろう
    let state = { visitDays: early, weekdayMedal: sanitizeWeekdayMedal(null) };
    for (const d of ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09']) {
      const r = recordVisitAndMedal(state.visitDays, state.weekdayMedal, d);
      expect(r.completed).toBe(false);
      state = r;
    }
    const done = recordVisitAndMedal(state.visitDays, state.weekdayMedal, '2027-01-10');
    expect(done.completed).toBe(true);
    expect(done.weekdayMedal).toEqual({ cycles: 1, since: '2027-01-10' });
    // そろった日の曜日（日曜）は新周回の1枚目に持ち越す
    expect(weekdayMedalWeekdays(done.visitDays, done.weekdayMedal)).toEqual(new Set([0]));
    // 2周目は 1/16（土）でそろう
    let state2 = done;
    for (const d of ['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15']) {
      state2 = recordVisitAndMedal(state2.visitDays, state2.weekdayMedal, d);
      expect(state2.completed).toBe(false);
    }
    const done2 = recordVisitAndMedal(state2.visitDays, state2.weekdayMedal, '2027-01-16');
    expect(done2.weekdayMedal).toEqual({ cycles: 2, since: '2027-01-16' });
    // 統合は周回数の多い方・開始日の遅い方
    expect(mergeWeekdayMedal({ cycles: 1, since: '2027-01-10' }, { cycles: 0, since: '2027-01-04' }))
      .toEqual({ cycles: 1, since: '2027-01-10' });
    // 和集合でそろった場合も繰り上がる（端末A: 月〜木、端末B: 金〜日）
    const merged = mergeEquipmentState(
      { visitDays: ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07'] },
      { visitDays: ['2027-01-08', '2027-01-09', '2027-01-10'] },
      1000, 2000
    );
    expect(merged.weekdayMedal).toEqual({ cycles: 1, since: '2027-01-10' });
    expect(merged.visitDays).toHaveLength(7);
    expect(merged.differsFromRemote).toBe(true);
    // 繰り上げ済みの状態は正規化で変わらない
    expect(normalizeWeekdayMedal(done.visitDays, done.weekdayMedal)).toEqual(done.weekdayMedal);
  });

  it('round-trips the record pack through equipment content and merge', () => {
    const records = {
      visitDays: ['2027-01-01', '2027-01-04'],
      weekdayMedal: { cycles: 0, since: '2027-01-04' },
      investmentMonthly: {
        '2026-12': { orders: 1, wins: 1, losses: 0, draws: 0, net: 4, watchOrders: 0, watchHits: 0 }
      },
      lotteryCumulative: {
        months: {
          '2026-12': { tickets: 2, tier: 0, uro: 0, participation: true, participationPrize: true, at: 99 }
        }
      }
    };
    const content = buildEquipmentContent(
      {}, [], null, [], null, null, null, null, null, null, records
    );
    expect(JSON.parse(content).v).toBe(11);
    const parsed = parseEquipmentState(content);
    expect(parsed.visitDays).toEqual(records.visitDays);
    expect(parsed.weekdayMedal).toEqual(records.weekdayMedal);
    expect(parsed.investmentMonthly).toEqual(records.investmentMonthly);
    expect(parsed.lotteryCumulative).toEqual(records.lotteryCumulative);
    // 記録パックの無い旧content（v:9）も読める
    const legacy = JSON.stringify({ v: 9, equipped: {}, owned: [] });
    const legacyParsed = parseEquipmentState(legacy);
    expect(legacyParsed.visitDays).toEqual([]);
    expect(legacyParsed.weekdayMedal).toEqual({ cycles: 0, since: '2027-01-04' });
    expect(legacyParsed.investmentMonthly).toEqual({});
    expect(legacyParsed.lotteryCumulative).toEqual({ months: {} });
    // 旧contentに投資記録があれば月集計が拾い上がる（12月分の遡及）
    const legacyInvest = JSON.stringify({
      v: 9, equipped: {}, owned: [],
      investment: {
        '2026-12-21': {
          dir: 'down', stake: 10, escrow: 30, watch: false,
          orderedAt: 1000, settled: true, delta: 3, settledAt: 2000
        }
      }
    });
    expect(parseEquipmentState(legacyInvest).investmentMonthly['2026-12'])
      .toMatchObject({ orders: 1, wins: 1, net: 3 });
    // 統合で記録が消えない
    const merged = mergeEquipmentState(
      { visitDays: ['2027-01-01'], investmentMonthly: records.investmentMonthly },
      { visitDays: ['2027-01-02'], lotteryCumulative: records.lotteryCumulative },
      1000, 2000
    );
    expect(merged.visitDays).toEqual(['2027-01-01', '2027-01-02']);
    expect(merged.investmentMonthly['2026-12'].orders).toBe(1);
    expect(merged.lotteryCumulative.months['2026-12'].participationPrize).toBe(true);
    expect(merged.differsFromRemote).toBe(true);
  });
});

describe('カバン・図鑑のページ分けと並び順', () => {
  it('カテゴリページは部位ごと9枠で、空カテゴリは出ない', () => {
    const pages = categoryItemPages(UROURO_ITEMS.map(item => ({ slot: item.slot, item })));
    expect(pages.map(pg => pg.slot)).toEqual(['head', 'head', 'hand', 'hand', 'companion']);
    expect(pages.map(pg => pg.entries.length)).toEqual([9, 2, 9, 7, 7]);
    expect(categoryItemPages([{ slot: 'hand' }]).map(pg => pg.slot)).toEqual(['hand']);
    expect(paginateItems([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
    expect(paginateItems([])).toEqual([]);
    for (const id of ['sumo-hachimaki','sumo-eboshi','sumo-tsuna']) expect(dropWeight(getUrouroItem(id), {})).toBe(0);
  });

  it('図鑑の並び順: 追加順はカタログ順、カテゴリ順は部位で安定ソート', () => {
    expect(sortZukanItems(UROURO_ITEMS, 'added', i => i.id).map(i => i.id))
      .toEqual(UROURO_ITEMS.map(i => i.id));
    const byCategory = sortZukanItems(UROURO_ITEMS, 'category', i => i.id);
    expect(byCategory.slice(0, 11).every(i => i.slot === 'head')).toBe(true);
    expect(byCategory.slice(11, 27).every(i => i.slot === 'hand')).toBe(true);
    expect(byCategory.slice(27).every(i => i.slot === 'companion')).toBe(true);
    // 部位内は追加順のまま（イベント頭アイテムは頭の末尾）
    expect(byCategory[10].id).toBe('sumo-tsuna');
  });

  it('名前順は読み仮名の50音順、レア度順は高い順', () => {
    const byName = sortZukanItems(UROURO_ITEMS, 'name', i => i.id, 'ja');
    expect(byName.slice(0, 3).map(i => i.id)).toEqual(['dog', 'sumo-eboshi', 'crown']);
    const byRarity = sortZukanItems(UROURO_ITEMS, 'rarity', i => i.id);
    expect(byRarity.slice(0, 2).map(i => i.id)).toEqual(['crown', 'lottery-gold']);
    expect(byRarity[byRarity.length - 1].rarity).toBe('common');
  });
});
