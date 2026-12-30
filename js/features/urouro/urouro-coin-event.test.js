import { describe, expect, it } from 'vitest';
import {
  COIN_EVENT_BUCKET_MS,
  COIN_EVENT_MIN_DURATION_MS,
  COIN_EVENT_DURATION_SPAN_MS,
  COIN_EVENT_MAX_COINS,
  COIN_EVENT_MIN_COINS,
  COIN_PRACTICE_COINS,
  COIN_ANCHOR_INTERVAL_MIN_MS,
  COIN_ANCHOR_INTERVAL_SPAN_MS,
  COIN_ANCHOR_LIFETIME_MS,
  coinEventForBucket,
  coinEventAt,
  coinCountForArea,
  coinPositions,
  coinAnchorSchedule,
  segmentDistance,
  coinRatioToPx,
  coinPracticeEventId,
  COIN_PRACTICE_DURATION_MS,
  COIN_DASH_SPEED_PX_S,
  coinDashSpeedPxS
} from './urouro-coin-event.js';

describe('coin event schedule', () => {
  it('is deterministic per bucket and stays inside the bucket', () => {
    for (let bucket = 0; bucket < 500; bucket++) {
      const a = coinEventForBucket(bucket);
      const b = coinEventForBucket(bucket);
      expect(a).toEqual(b);
      if (!a) continue;
      expect(a.eventId).toBe(`coin-${bucket}`);
      expect(a.startMs).toBeGreaterThanOrEqual(bucket * COIN_EVENT_BUCKET_MS);
      expect(a.endMs).toBeLessThanOrEqual((bucket + 1) * COIN_EVENT_BUCKET_MS);
      expect(a.durationMs).toBeGreaterThanOrEqual(COIN_EVENT_MIN_DURATION_MS);
      expect(a.durationMs).toBeLessThanOrEqual(
        COIN_EVENT_MIN_DURATION_MS + COIN_EVENT_DURATION_SPAN_MS
      );
    }
  });

  it('runs about 1-2 times per day on average', () => {
    // 1年分（48バケット×365日）の開始回数を数える
    let starts = 0;
    const bucketsPerYear = 48 * 365;
    for (let bucket = 0; bucket < bucketsPerYear; bucket++) {
      if (coinEventForBucket(bucket)) starts += 1;
    }
    const perDay = starts / 365;
    expect(perDay).toBeGreaterThan(1.0);
    expect(perDay).toBeLessThan(2.0);
  });

  it('coinEventAt only returns the event inside its window', () => {
    // イベントのあるバケットを探す
    let schedule = null;
    for (let bucket = 0; bucket < 200 && !schedule; bucket++) {
      schedule = coinEventForBucket(bucket);
    }
    expect(schedule).not.toBeNull();
    expect(coinEventAt(schedule.startMs - 1)).toBeNull();
    expect(coinEventAt(schedule.startMs)?.eventId).toBe(schedule.eventId);
    expect(coinEventAt(schedule.endMs - 1)?.eventId).toBe(schedule.eventId);
    expect(coinEventAt(schedule.endMs)).toBeNull();
  });
});

describe('coin count and placement', () => {
  it('derives the count from stage area at 1 per 15,000px² with a floor of 24', () => {
    // 下限24: 小さい画面でも総数で頭打ちになりすぎない
    expect(coinCountForArea(360, 640)).toBe(COIN_EVENT_MIN_COINS);
    expect(coinCountForArea(390, 780)).toBe(COIN_EVENT_MIN_COINS);
    expect(coinCountForArea(320, 420)).toBe(COIN_EVENT_MIN_COINS);
    expect(COIN_EVENT_MIN_COINS).toBe(24);
    expect(coinCountForArea(1280, 720)).toBe(61);
    expect(coinCountForArea(1600, 900)).toBe(96);
    expect(coinCountForArea(0, 0)).toBe(0);
    expect(coinCountForArea(4000, 4000)).toBe(COIN_EVENT_MAX_COINS);
  });

  it('daily practice uses a fixed coin count regardless of area', () => {
    expect(COIN_PRACTICE_COINS).toBe(40);
  });

  it('places coins deterministically inside the stage ratios', () => {
    const a = coinPositions('coin-123', 61);
    const b = coinPositions('coin-123', 61);
    expect(a).toEqual(b);
    expect(a).toHaveLength(61);
    for (const p of a) {
      expect(p.rx).toBeGreaterThanOrEqual(0);
      expect(p.rx).toBeLessThanOrEqual(1);
      expect(p.ry).toBeGreaterThanOrEqual(0);
      expect(p.ry).toBeLessThanOrEqual(1);
    }
    // 別のイベントは別の配置になる
    expect(coinPositions('coin-124', 61)).not.toEqual(a);
    expect(coinPositions('coin-123', 0)).toEqual([]);
  });

  it('takes coins from the head of one shared sequence as the count grows', () => {
    const small = coinPositions('coin-123', 20);
    const large = coinPositions('coin-123', 61);
    // 小さい画面の配置は大きい画面の配置の先頭と一致する（大きいほど多く取る）
    expect(large.slice(0, small.length)).toEqual(small);
    // 先頭の数枚でもステージ全体に散る（4象限すべてに置かれる）
    const few = coinPositions('coin-123', 15);
    const quadrants = new Set(few.map(p => `${p.rx >= 0.5 ? 1 : 0}${p.ry >= 0.5 ? 1 : 0}`));
    expect(quadrants.size).toBe(4);
  });
});

describe('anchor schedule', () => {
  it('spawns perimeter anchors every 3-4s with a 2.5s lifetime', () => {
    const anchors = coinAnchorSchedule('coin-42', 40_000);
    expect(anchors.length).toBeGreaterThanOrEqual(9);
    expect(anchors.length).toBeLessThanOrEqual(13);
    expect(anchors).toEqual(coinAnchorSchedule('coin-42', 40_000));
    // 上下辺は横6〜94%。下辺は表示時にボタン列より上へ持ち上げるので
    // 横範囲をボタン配置で絞らない。左右辺だけ下の隅に出ない
    let bottomMin = 1;
    let bottomMax = 0;
    for (let i = 0; i < 200; i++) {
      for (const a of coinAnchorSchedule(`coin-${i}`, 40_000)) {
        if (a.ry === 0 || a.ry === 1) {
          expect(a.rx).toBeGreaterThanOrEqual(0.06);
          expect(a.rx).toBeLessThanOrEqual(0.94);
        }
        if (a.ry === 1) {
          bottomMin = Math.min(bottomMin, a.rx);
          bottomMax = Math.max(bottomMax, a.rx);
        }
        if (a.rx === 0 || a.rx === 1) { expect(a.ry).toBeGreaterThanOrEqual(0.06); expect(a.ry).toBeLessThanOrEqual(0.80); }
      }
    }
    expect(bottomMin).toBeLessThan(0.28);
    expect(bottomMax).toBeGreaterThan(0.60);
    let prevSpawn = null;
    for (const anchor of anchors) {
      // 外周（どれか1辺が 0 か 1）
      expect(anchor.rx === 0 || anchor.rx === 1 || anchor.ry === 0 || anchor.ry === 1)
        .toBe(true);
      expect(anchor.expiresOffsetMs - anchor.spawnOffsetMs).toBe(COIN_ANCHOR_LIFETIME_MS);
      if (prevSpawn !== null) {
        const gap = anchor.spawnOffsetMs - prevSpawn;
        expect(gap).toBeGreaterThanOrEqual(COIN_ANCHOR_INTERVAL_MIN_MS);
        expect(gap).toBeLessThan(COIN_ANCHOR_INTERVAL_MIN_MS + COIN_ANCHOR_INTERVAL_SPAN_MS);
      }
      prevSpawn = anchor.spawnOffsetMs;
    }
  });
});

describe('daily practice seed', () => {
  it('builds a stable event id from the JST date key', () => {
    expect(coinPracticeEventId('2026-12-21')).toBe('practice-20261221');
    expect(coinPracticeEventId('2026-12-21')).toBe(coinPracticeEventId('2026-12-21'));
    expect(coinPracticeEventId('20261221')).toBeNull();
    expect(coinPracticeEventId('')).toBeNull();
    expect(coinPracticeEventId(null)).toBeNull();
  });

  it('shares one layout sequence and anchor plan for the same date, sized by area', () => {
    const id = coinPracticeEventId('2026-12-21');
    // 枚数は本番と同じ面積比例。配置列は共通で、大きい画面ほど先頭から多く取る
    const phoneCount = coinCountForArea(360, 640);
    const pcCount = coinCountForArea(1600, 900);
    const phoneCoins = coinPositions(id, phoneCount);
    const pcCoins = coinPositions(id, pcCount);
    expect(phoneCoins).toHaveLength(phoneCount);
    expect(pcCoins).toHaveLength(pcCount);
    expect(pcCoins.slice(0, phoneCount)).toEqual(phoneCoins);
    const anchorsA = coinAnchorSchedule(id, COIN_PRACTICE_DURATION_MS);
    const anchorsB = coinAnchorSchedule(id, COIN_PRACTICE_DURATION_MS);
    expect(anchorsA).toEqual(anchorsB);
    expect(anchorsA.length).toBeGreaterThan(0);
    // 翌日は別配置・別アンカー
    const nextId = coinPracticeEventId('2026-12-22');
    expect(coinPositions(nextId, pcCount)).not.toEqual(pcCoins);
    expect(coinAnchorSchedule(nextId, COIN_PRACTICE_DURATION_MS)).not.toEqual(anchorsA);
  });
});

describe('dash speed', () => {
  it('scales with the stage short side around the 520px reference', () => {
    expect(coinDashSpeedPxS(520)).toBe(COIN_DASH_SPEED_PX_S);
    expect(coinDashSpeedPxS(260)).toBe(COIN_DASH_SPEED_PX_S / 2);
    expect(coinDashSpeedPxS(1040)).toBe(COIN_DASH_SPEED_PX_S * 2);
    expect(coinDashSpeedPxS(390)).toBeCloseTo(COIN_DASH_SPEED_PX_S * 0.75, 10);
    // 不正な短辺は基準速度に落とす
    expect(coinDashSpeedPxS(0)).toBe(COIN_DASH_SPEED_PX_S);
    expect(coinDashSpeedPxS(Number.NaN)).toBe(COIN_DASH_SPEED_PX_S);
    expect(coinDashSpeedPxS(undefined)).toBe(COIN_DASH_SPEED_PX_S);
  });
});

describe('geometry helpers', () => {
  it('measures point-to-segment distance', () => {
    // 線分の真横
    expect(segmentDistance(50, 30, 0, 0, 100, 0)).toBeCloseTo(30);
    // 線分の延長上（端点までの距離）
    expect(segmentDistance(130, 0, 0, 0, 100, 0)).toBeCloseTo(30);
    // 線分上
    expect(segmentDistance(50, 0, 0, 0, 100, 0)).toBeCloseTo(0);
    // 長さ0の線分
    expect(segmentDistance(3, 4, 0, 0, 0, 0)).toBeCloseTo(5);
  });

  it('maps stage ratios to px within bounds', () => {
    const bounds = { minX: 56, maxX: 744, minY: 144, maxY: 472 };
    expect(coinRatioToPx(0, 0, bounds)).toEqual({ x: 56, y: 144 });
    expect(coinRatioToPx(1, 1, bounds)).toEqual({ x: 744, y: 472 });
    expect(coinRatioToPx(0.5, 0.5, bounds)).toEqual({ x: 400, y: 308 });
    // 範囲外は丸める
    expect(coinRatioToPx(2, -1, bounds)).toEqual({ x: 744, y: 144 });
  });
});
