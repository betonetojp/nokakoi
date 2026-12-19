import { describe, expect, it } from 'vitest';
import {
  COIN_EVENT_BUCKET_MS,
  COIN_EVENT_MIN_DURATION_MS,
  COIN_EVENT_DURATION_SPAN_MS,
  COIN_EVENT_MAX_COINS,
  COIN_ANCHOR_INTERVAL_MIN_MS,
  COIN_ANCHOR_INTERVAL_SPAN_MS,
  COIN_ANCHOR_LIFETIME_MS,
  coinEventForBucket,
  coinEventAt,
  coinCountForArea,
  coinPositions,
  coinAnchorSchedule,
  segmentDistance,
  coinRatioToPx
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
  it('derives the count from stage area at 1 per 15,000px²', () => {
    expect(coinCountForArea(360, 640)).toBe(15);
    expect(coinCountForArea(390, 780)).toBe(20);
    expect(coinCountForArea(1280, 720)).toBe(61);
    expect(coinCountForArea(1600, 900)).toBe(96);
    expect(coinCountForArea(0, 0)).toBe(0);
    expect(coinCountForArea(4000, 4000)).toBe(COIN_EVENT_MAX_COINS);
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
});

describe('anchor schedule', () => {
  it('spawns perimeter anchors every 3-4s with a 2.5s lifetime', () => {
    const anchors = coinAnchorSchedule('coin-42', 40_000);
    expect(anchors.length).toBeGreaterThanOrEqual(9);
    expect(anchors.length).toBeLessThanOrEqual(13);
    expect(anchors).toEqual(coinAnchorSchedule('coin-42', 40_000));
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
