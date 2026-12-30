import { describe, expect, it } from 'vitest';
import {
  CROWD_STAY_MAX_MULTIPLIER,
  CROWD_STAY_MIN_MULTIPLIER,
  BODY_MAX_WIDTH,
  BODY_MIN_WIDTH,
  DEFAULT_STAY_MS,
  MAX_ORBITERS,
  MIN_DROP_STAGE_HEIGHT,
  MIN_DROP_STAGE_WIDTH,
  ORBIT_DURATION_MS,
  RETURN_GRACE_MS,
  POP_DURATION_MS,
  REACT_DISTANCE,
  REPLY_DISTANCE,
  UrouroEngine,
  UROURO_ACTIONS,
  UROURO_ACTION_KIND,
  UROURO_ACTION_KINDS,
  BETA_MARK_TTL_MS,
  BETA_MARK_DIM_OPACITY,
  betaMarkActive,
  betaMarkDimmed,
  WORD_DISTANCE,
  SEPARATION_DISTANCE,
  BODY_WIDTH_REFERENCE,
  DROP_PICKUP_RADIUS,
  HIGHFIVE_RANGE,
  getBodyWidth,
  getBodySpeedMultiplier,
  getDropPickupRadius,
  getCoinPickupRadius,
  getCoinPickupRadii,
  getHighfiveRange,
  getHighfiveRangeScale,
  getSeparationDistance,
  getSeparationShares,
  getSeparationWidth,
  getRunBounceSpeed,
  RUN_BOUNCE_CLOSING_FACTOR,
  RUN_BOUNCE_MAX_SPEED,
  RUN_BOUNCE_MIN_SPEED,
  getCrowdStayMultiplier,
  getStayFadeOpacity,
  STAY_FADE_MIN_OPACITY,
  STAY_FADE_START_RATIO,
  isFoodEmoji,
  resolveReactionVisual
} from './urouro-engine.js';
import {
  coinEventForBucket,
  coinCountForArea,
  COIN_EVENT_BUCKET_MS,
  COIN_DASH_SPEED_PX_S,
  coinDashSpeedPxS,
  coinPracticeDashSpeedPxS,
  COIN_PRACTICE_DURATION_MS,
  COIN_PRACTICE_COINS,
  COIN_EVENT_MIN_COINS
} from './urouro-coin-event.js';

function makeDeterministicRandom(values = [0.25, 0.65, 0.4, 0.8, 0.15, 0.55]) {
  let idx = 0;
  return () => {
    const v = values[idx % values.length];
    idx += 1;
    return v;
  };
}

describe('UrouroEngine', () => {
  const BASE_MS = 1_700_000_000_000;
  const BASE_SEC = Math.floor(BASE_MS / 1000);

  it('rejects backlog events older than session start unless locally published, and deduplicates event IDs', () => {
    const engine = new UrouroEngine({ width: 800, height: 520, now: BASE_MS, random: makeDeterministicRandom() });

    const oldAccepted = engine.handleEvent({
      id: 'old1',
      pubkey: 'a'.repeat(64),
      kind: 1,
      created_at: BASE_SEC - 20,
      content: '古い投稿',
      tags: []
    }, BASE_MS);
    expect(oldAccepted).toBe(false);
    expect(engine.avatars.size).toBe(0);

    const localAccepted = engine.handleEvent({
      id: 'local1',
      pubkey: 'a'.repeat(64),
      kind: 1,
      created_at: BASE_SEC - 20,
      content: '自分の投稿',
      tags: [],
      __localPublished: true
    }, BASE_MS);
    expect(localAccepted).toBe(true);
    expect(engine.avatars.size).toBe(1);

    const liveEvent = {
      id: 'live1',
      pubkey: 'b'.repeat(64),
      kind: 1,
      created_at: BASE_SEC,
      content: 'ライブ投稿',
      tags: []
    };
    expect(engine.handleEvent(liveEvent, BASE_MS)).toBe(true);
    expect(engine.handleEvent(liveEvent, BASE_MS + 100)).toBe(false);
    expect(engine.avatars.size).toBe(2);
  });

  it('うろずもう合図: 日本語名（%エンコード）と長いstateも届く', () => {
    const got = [];
    const engine = new UrouroEngine({
      width: 800, height: 520, now: BASE_MS, random: makeDeterministicRandom(),
      onRemoteSumo: (pk, signal) => got.push(signal)
    });
    const pk = 'a'.repeat(64);
    const start = `start:npc-12345678-abc:${encodeURIComponent('べたみゅ')}`;
    engine.handleEvent({
      id: 'sumo1', pubkey: pk, kind: UROURO_ACTION_KIND, created_at: BASE_SEC,
      content: '', tags: [['action', 'sumo'], ['sumo', start]]
    }, BASE_MS);
    const longState = `state:cab1:${'Ab-_'.repeat(200)}`;
    engine.handleEvent({
      id: 'sumo2', pubkey: pk, kind: UROURO_ACTION_KIND, created_at: BASE_SEC,
      content: '', tags: [['action', 'sumo'], ['sumo', longState]]
    }, BASE_MS);
    expect(got).toEqual([start, longState]);
    expect(UROURO_ACTIONS.sumo.cooldownMs).toBe(0);
  });

  it('shows a deterministic omikuji bubble only during the New Year window', () => {
    const engine = new UrouroEngine({ width: 800, height: 520, now: BASE_MS, random: makeDeterministicRandom() });
    const pk = 'a'.repeat(64);
    // 2027-01-01 12:00 JST（= 03:00 UTC）は正月期間中
    const newYearMs = Date.UTC(2027, 0, 1, 3, 0);
    expect(engine.handleAction(pk, 'omikuji', newYearMs)).toBe(true);
    const av = engine.avatars.get(pk);
    expect(av.speech.reason).toBe('omikuji');
    expect(av.speech.eventId).toBe('omikuji:2027-01-01');
    // 箱を振る間は結果を伏せ、少し遅れて吹き出しが出る
    expect(av.speech.visibleAt).toBe(newYearMs + 900);
    expect(av.speech.expiresAt).toBe(newYearMs + 7_000);
    // 同じ日の引き直しでも結果は同じ
    const firstResult = av.speech.omikujiResult;
    engine.handleAction(pk, 'omikuji', newYearMs + 20_000);
    expect(engine.avatars.get(pk).speech.omikujiResult).toBe(firstResult);
    // 期間外（1/8 JST）は引けない
    const afterMs = Date.UTC(2027, 0, 8, 3, 0);
    expect(engine.handleAction(pk, 'omikuji', afterMs)).toBe(false);
    // イベント経由でも、イベント時刻が期間外なら受け付けない
    const engine2 = new UrouroEngine({ width: 800, height: 520, now: afterMs, random: makeDeterministicRandom() });
    const accepted = engine2.handleEvent({
      id: 'omikuji-out',
      pubkey: pk,
      kind: UROURO_ACTION_KIND,
      created_at: Math.floor(afterMs / 1000),
      content: '',
      tags: [['t', 'nokakoi-urouro'], ['action', 'omikuji']]
    }, afterMs);
    expect(accepted).toBe(false);
    // イベント時刻が期間中なら、受信が少し遅れても結果はイベント日付で決まる
    const engine3 = new UrouroEngine({ width: 800, height: 520, now: newYearMs, random: makeDeterministicRandom() });
    const accepted3 = engine3.handleEvent({
      id: 'omikuji-in',
      pubkey: pk,
      kind: UROURO_ACTION_KIND,
      created_at: Math.floor(newYearMs / 1000),
      content: '',
      tags: [['t', 'nokakoi-urouro'], ['action', 'omikuji']]
    }, newYearMs + 5_000);
    expect(accepted3).toBe(true);
    expect(engine3.avatars.get(pk).speech.omikujiResult).toBe(firstResult);
  });

  it('walks closer when replying than when sharing a topic word, and extends reply target stay', () => {
    const engine = new UrouroEngine({
      width: 900,
      height: 600,
      now: BASE_MS,
      random: makeDeterministicRandom([0.1, 0.5, 0.85, 0.5, 0.2, 0.8])
    });

    const alicePk = 'a'.repeat(64);
    const bobPk = 'b'.repeat(64);
    const carolPk = 'c'.repeat(64);

    engine.handleEvent({
      id: 'ev_alice',
      pubkey: alicePk,
      kind: 1,
      created_at: BASE_SEC,
      content: 'ラーメン食べたい',
      tags: []
    }, BASE_MS);

    const alice = engine.avatars.get(alicePk);
    alice.x = 450;
    alice.y = 320;
    alice.homeX = 450;
    alice.homeY = 320;

    // 滞在終了間際 (残り12秒) の状態で Bob が Alice に返信
    const replyNow = BASE_MS + 60_000;
    engine.handleEvent({
      id: 'ev_bob',
      pubkey: bobPk,
      kind: 1,
      created_at: BASE_SEC + 60,
      content: 'わたしも行く！',
      tags: [['e', 'ev_alice', '', 'reply'], ['p', alicePk]]
    }, replyNow);

    const bob = engine.avatars.get(bobPk);
    bob.x = 120;
    bob.y = 320;

    expect(bob.state).toBe('approach_reply');
    expect(bob.approachDesiredDist).toBe(REPLY_DISTANCE);
    expect(bob.speech?.reason).toBe('reply');
    expect(alice.lastActiveAt).toBeGreaterThan(BASE_MS);

    // Carol は返信ではなく同じワード「ラーメン」で遠巻きに寄る
    engine.handleEvent({
      id: 'ev_carol',
      pubkey: carolPk,
      kind: 1,
      created_at: BASE_SEC + 61,
      content: 'ラーメン屋さん混んでるかな',
      tags: []
    }, replyNow + 1000);

    const carol = engine.avatars.get(carolPk);
    carol.x = 800;
    carol.y = 320;

    expect(carol.state).toBe('approach_word');
    expect(carol.approachDesiredDist).toBe(WORD_DISTANCE);
    expect(carol.speech?.reason).toBe('word');
    expect(carol.speech?.matchedLabel).toBe('ラーメン');

    // シミュレーションを進めて接近完了させる（Alice は待機状態にして会話位置を安定検証）
    alice.state = 'idle';
    alice.idleTimer = 10_000;
    for (let i = 0; i < 80; i++) {
      engine.step(50, replyNow + 1000 + (i + 1) * 50);
    }

    const bobDist = Math.hypot(bob.x - alice.x, bob.y - alice.y);
    const carolDist = Math.hypot(carol.x - alice.x, carol.y - alice.y);
    expect(bobDist).toBeLessThan(carolDist);
    expect(bobDist).toBeLessThan(REPLY_DISTANCE + 30);
    expect(carolDist).toBeGreaterThan(REPLY_DISTANCE + 30);
  });

  it('spawns reactor to throw Unicode and custom emoji projectiles that pop on arrival', () => {
    const engine = new UrouroEngine({ width: 800, height: 520, now: BASE_MS, random: makeDeterministicRandom() });
    const authorPk = 'a'.repeat(64);
    const reactorPk = 'd'.repeat(64);
    const outsiderPk = 'e'.repeat(64);

    // 画面外対象へのリアクションは無視
    engine.handleEvent({
      id: 'react_missing',
      pubkey: reactorPk,
      kind: 7,
      created_at: BASE_SEC,
      content: '+',
      tags: [['e', 'nonexistent'], ['p', outsiderPk]]
    }, BASE_MS);
    expect(engine.avatars.size).toBe(0);
    expect(engine.projectiles.length).toBe(0);

    // 対象投稿者が登場
    engine.handleEvent({
      id: 'ev_target',
      pubkey: authorPk,
      kind: 1,
      created_at: BASE_SEC,
      content: 'こんにちは',
      tags: []
    }, BASE_MS);

    // リアクション受信
    engine.handleEvent({
      id: 'react_custom',
      pubkey: reactorPk,
      kind: 7,
      created_at: BASE_SEC + 1,
      content: ':nokakoi:',
      tags: [
        ['e', 'ev_target'],
        ['p', authorPk],
        ['emoji', 'nokakoi', 'https://example.com/nokakoi.png']
      ]
    }, BASE_MS + 1000);

    expect(engine.avatars.has(reactorPk)).toBe(true);
    const reactor = engine.avatars.get(reactorPk);
    expect(reactor.state).toBe('approach_react');
    expect(reactor.approachDesiredDist).toBe(REACT_DISTANCE);
    expect(engine.projectiles.length).toBe(1);
    expect(engine.projectiles[0].visual).toEqual({
      type: 'custom',
      shortcode: 'nokakoi',
      url: 'https://example.com/nokakoi.png',
      fallbackText: '✨'
    });

    // 着弾するステップまで進める
    const author = engine.avatars.get(authorPk);
    author.hopTimer = 0;
    let t = BASE_MS + 1000;
    for (let i = 0; i < 40 && engine.projectiles.length > 0; i++) {
      t += 40;
      engine.step(40, t);
    }

    expect(engine.projectiles.length).toBe(0);
    expect(engine.pops.length).toBe(1);
    expect(author.hopTimer).toBeGreaterThan(0);

    // ポップエフェクト寿命後は消える
    for (let i = 0; i < Math.ceil(POP_DURATION_MS / 40) + 2; i++) {
      t += 40;
      engine.step(40, t);
    }
    expect(engine.pops.length).toBe(0);
  });

  it('resolves standard reaction emojis cleanly', () => {
    expect(resolveReactionVisual({ content: '+', tags: [] })).toEqual({ type: 'emoji', text: '❤️' });
    expect(resolveReactionVisual({ content: '', tags: [] })).toEqual({ type: 'emoji', text: '❤️' });
    expect(resolveReactionVisual({ content: '-', tags: [] })).toEqual({ type: 'emoji', text: '👎' });
    expect(resolveReactionVisual({ content: '🎉', tags: [] })).toEqual({ type: 'emoji', text: '🎉' });
  });

  it('transitions idle avatars to leaving after stay duration and removes them offscreen', () => {
    const engine = new UrouroEngine({ width: 600, height: 400, now: BASE_MS, random: makeDeterministicRandom() });
    const pk = 'f'.repeat(64);

    engine.handleEvent({
      id: 'ev_leave',
      pubkey: pk,
      kind: 1,
      created_at: BASE_SEC,
      content: 'ちょっと散歩して帰る',
      tags: []
    }, BASE_MS);

    const av = engine.avatars.get(pk);
    expect(av).toBeTruthy();

    // 1人きりなら基本滞在時間を過ぎてもまだ居る
    engine.step(50, BASE_MS + DEFAULT_STAY_MS + 100);
    expect(av.state).not.toBe('leaving');

    // 人数倍率込みの滞在時間を超える時刻にステップ実行
    let now = BASE_MS + DEFAULT_STAY_MS * CROWD_STAY_MAX_MULTIPLIER + 100;
    engine.step(50, now);
    expect(av.state).toBe('leaving');

    // 画面外まで歩かせる
    for (let i = 0; i < 200 && engine.avatars.has(pk); i++) {
      now += 50;
      engine.step(50, now);
    }
    expect(engine.avatars.has(pk)).toBe(false);
  });

  it('evicts oldest idle avatar toward offscreen when stage reaches maxAvatars', () => {
    const engine = new UrouroEngine({
      width: 800,
      height: 520,
      maxAvatars: 2,
      now: BASE_MS,
      random: makeDeterministicRandom()
    });

    engine.handleEvent({ id: 'e1', pubkey: '1'.repeat(64), kind: 1, created_at: BASE_SEC, content: 'one', tags: [] }, BASE_MS);
    engine.handleEvent({ id: 'e2', pubkey: '2'.repeat(64), kind: 1, created_at: BASE_SEC + 1, content: 'two', tags: [] }, BASE_MS + 1000);
    engine.handleEvent({ id: 'e3', pubkey: '3'.repeat(64), kind: 1, created_at: BASE_SEC + 2, content: 'three', tags: [] }, BASE_MS + 2000);

    expect(engine.avatars.get('1'.repeat(64))?.state).toBe('leaving');
    expect(engine.avatars.get('2'.repeat(64))?.state).not.toBe('leaving');
    expect(engine.avatars.get('3'.repeat(64))?.state).not.toBe('leaving');
  });

  it('scales stay duration by on-screen crowd size', () => {
    expect(getCrowdStayMultiplier(1, 22)).toBe(CROWD_STAY_MAX_MULTIPLIER);
    expect(getCrowdStayMultiplier(3, 22)).toBe(CROWD_STAY_MAX_MULTIPLIER);
    expect(getCrowdStayMultiplier(22, 22)).toBe(CROWD_STAY_MIN_MULTIPLIER);
    const mid = getCrowdStayMultiplier(10, 22);
    expect(mid).toBeLessThan(CROWD_STAY_MAX_MULTIPLIER);
    expect(mid).toBeGreaterThan(CROWD_STAY_MIN_MULTIPLIER);
    expect(getCrowdStayMultiplier(8, 22)).toBeGreaterThan(getCrowdStayMultiplier(12, 22));
  });

  it('crowded stage makes idle avatars leave sooner than a quiet one', () => {
    const engine = new UrouroEngine({ width: 1200, height: 700, maxAvatars: 10, now: BASE_MS, random: makeDeterministicRandom() });
    for (let i = 0; i < 10; i++) {
      const pk = i.toString(16).repeat(64);
      engine.handleEvent({ id: `crowd${i}`, pubkey: pk, kind: 1, created_at: BASE_SEC, content: `hi ${i}`, tags: [] }, BASE_MS);
    }
    engine.step(50, BASE_MS + DEFAULT_STAY_MS * CROWD_STAY_MIN_MULTIPLIER + 100);
    const leaving = Array.from(engine.avatars.values()).filter(av => av.state === 'leaving');
    expect(leaving.length).toBeGreaterThan(0);
  });

  it('grows body width gradually with post count up to the max', () => {
    expect(getBodyWidth(1)).toBe(BODY_MIN_WIDTH);
    // 走って痩せるとデフォルトより細くなる（下限あり）
    expect(getBodyWidth(0)).toBeLessThan(BODY_MIN_WIDTH);
    expect(getBodyWidth(-3)).toBeLessThan(getBodyWidth(0));
    expect(getBodyWidth(-100)).toBe(6);
    expect(getBodyWidth(3)).toBeGreaterThan(getBodyWidth(2));
    expect(getBodyWidth(100)).toBeLessThanOrEqual(BODY_MAX_WIDTH);
    expect(getBodyWidth(100)).toBeGreaterThan(BODY_MAX_WIDTH - 0.5);
  });

  it('separation distance and shares depend on body width', () => {
    // デフォルト体型同士は従来どおり58px
    expect(getSeparationDistance(BODY_MIN_WIDTH, BODY_MIN_WIDTH)).toBe(SEPARATION_DISTANCE);
    // 太い同士は早めに、痩せ同士は近づける
    expect(getSeparationDistance(BODY_MAX_WIDTH, BODY_MAX_WIDTH)).toBe(86);
    expect(getSeparationDistance(6, 6)).toBe(46);
    expect(getSeparationDistance(BODY_MAX_WIDTH, 6)).toBe(66);

    // 同体型は対称
    expect(getSeparationShares(18, 18)).toEqual({ a: 0.5, b: 0.5 });
    // 太い側はあまり動かず、痩せた側が多く受ける（上限・下限で弾かれすぎない）
    const fatVsSlim = getSeparationShares(BODY_MAX_WIDTH, 6);
    expect(fatVsSlim.a).toBeCloseTo(0.15);
    expect(fatVsSlim.b).toBeCloseTo(0.85);
    const slimVsFat = getSeparationShares(6, BODY_MAX_WIDTH);
    expect(slimVsFat.a).toBeCloseTo(0.85);
    expect(slimVsFat.b).toBeCloseTo(0.15);

    // 幅の取得: 表示中の幅を優先し、範囲外は丸める
    expect(getSeparationWidth({ bodyWidth: 30, postCount: 1 })).toBe(30);
    expect(getSeparationWidth({ bodyWidth: 100, postCount: 1 })).toBe(BODY_MAX_WIDTH);
    expect(getSeparationWidth({ postCount: 1 })).toBe(BODY_MIN_WIDTH);
  });

  it('body width changes speed, pickup radius, and highfive range monotonically', () => {
    // 基準幅18では従来どおり
    expect(getBodySpeedMultiplier(BODY_WIDTH_REFERENCE)).toBe(1);
    expect(getDropPickupRadius(BODY_WIDTH_REFERENCE)).toBe(DROP_PICKUP_RADIUS);
    expect(getHighfiveRange(BODY_WIDTH_REFERENCE)).toBe(HIGHFIVE_RANGE);

    // 端の値
    expect(getBodySpeedMultiplier(6)).toBeCloseTo(1.12);
    expect(getBodySpeedMultiplier(BODY_MAX_WIDTH)).toBeCloseTo(0.88);
    expect(getDropPickupRadius(6)).toBe(36);
    expect(getDropPickupRadius(BODY_MAX_WIDTH)).toBe(56);
    expect(getHighfiveRange(6)).toBe(204);
    expect(getHighfiveRange(BODY_MAX_WIDTH)).toBe(324);

    // 単調: 太いほど遅く、拾い範囲とハイタッチ範囲は広い
    const widths = [6, 12, 18, 24, 32, BODY_MAX_WIDTH];
    for (let i = 1; i < widths.length; i++) {
      expect(getBodySpeedMultiplier(widths[i])).toBeLessThan(getBodySpeedMultiplier(widths[i - 1]));
      expect(getDropPickupRadius(widths[i])).toBeGreaterThan(getDropPickupRadius(widths[i - 1]));
      expect(getHighfiveRange(widths[i])).toBeGreaterThan(getHighfiveRange(widths[i - 1]));
    }

    // 範囲外の幅は丸める
    expect(getBodySpeedMultiplier(100)).toBeCloseTo(0.88);
    expect(getDropPickupRadius(0)).toBe(36);
    expect(getHighfiveRange(100)).toBe(324);
  });

  it('scales the highfive range with the stage short side', () => {
    // 基準520pxでは係数1.0（従来どおり）
    expect(getHighfiveRange(BODY_WIDTH_REFERENCE, 520)).toBe(HIGHFIVE_RANGE);
    expect(getHighfiveRangeScale(520)).toBe(1);
    // スマホ相当（短辺390）では0.75倍
    expect(getHighfiveRangeScale(390)).toBeCloseTo(0.75);
    expect(getHighfiveRange(BODY_WIDTH_REFERENCE, 390)).toBe(180);
    expect(getHighfiveRange(BODY_MAX_WIDTH, 390)).toBe(243);
    // 小さすぎ・大きすぎは0.6〜1.15で丸める
    expect(getHighfiveRangeScale(200)).toBe(0.6);
    expect(getHighfiveRangeScale(2000)).toBe(1.15);
    // 短辺が渡されなければ従来どおり
    expect(getHighfiveRangeScale(undefined)).toBe(1);
    expect(getHighfiveRange(BODY_WIDTH_REFERENCE, 0)).toBe(HIGHFIVE_RANGE);
  });

  it('scales the drop pickup radius with the stage short side', () => {
    // 基準520pxでは従来どおり
    expect(getDropPickupRadius(BODY_WIDTH_REFERENCE, 520)).toBe(DROP_PICKUP_RADIUS);
    expect(getDropPickupRadius(6, 520)).toBe(36);
    expect(getDropPickupRadius(BODY_MAX_WIDTH, 520)).toBe(56);
    // スマホ相当（短辺390）では0.75倍
    expect(getDropPickupRadius(BODY_WIDTH_REFERENCE, 390)).toBe(32);
    expect(getDropPickupRadius(6, 390)).toBe(27);
    expect(getDropPickupRadius(BODY_MAX_WIDTH, 390)).toBe(42);
    // 係数の丸め（0.6〜1.15）
    expect(getDropPickupRadius(BODY_WIDTH_REFERENCE, 200)).toBe(25);
    expect(getDropPickupRadius(BODY_WIDTH_REFERENCE, 2000)).toBe(48);
    // 短辺が渡されなければ従来どおり
    expect(getDropPickupRadius(BODY_WIDTH_REFERENCE)).toBe(DROP_PICKUP_RADIUS);
    // 体型の単調性は係数をかけても保たれる
    expect(getDropPickupRadius(BODY_MAX_WIDTH, 390))
      .toBeGreaterThan(getDropPickupRadius(6, 390));
  });

  it('moves a slim avatar faster than a fat one while wandering', () => {
    const engine = new UrouroEngine({ width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom() });
    const fatPk = 'a'.repeat(64);
    const slimPk = 'b'.repeat(64);
    engine.handleEvent({ id: 'spd_fat', pubkey: fatPk, kind: 1, created_at: BASE_SEC, content: 'ごはん', tags: [] }, BASE_MS);
    engine.handleEvent({ id: 'spd_slim', pubkey: slimPk, kind: 1, created_at: BASE_SEC, content: 'さんぽ', tags: [] }, BASE_MS);

    const fat = engine.avatars.get(fatPk);
    const slim = engine.avatars.get(slimPk);
    for (const [av, y, postCount, width] of [
      [fat, 250, 100, BODY_MAX_WIDTH],
      [slim, 400, -6, 6]
    ]) {
      av.x = 300;
      av.y = y;
      av.homeX = 300;
      av.homeY = y;
      av.postCount = postCount;
      av.bodyWidth = width;
      av.state = 'wander';
      av.targetX = 800;
      av.targetY = y;
      av.approachTargetPubkey = null;
      av.vx = 0;
      av.vy = 0;
    }

    for (let i = 0; i < 30; i++) engine.step(33, BASE_MS + 1000 + i * 33);

    const fatMoved = fat.x - 300;
    const slimMoved = slim.x - 300;
    expect(fatMoved).toBeGreaterThan(0);
    // 速度倍率の比（1.12 / 0.88 ≈ 1.27）に近い差が出る
    expect(slimMoved / fatMoved).toBeGreaterThan(1.15);
    expect(slimMoved / fatMoved).toBeLessThan(1.4);
  });

  it('pushes the slimmer avatar farther when a fat and a slim avatar overlap', () => {
    const engine = new UrouroEngine({ width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom() });
    const fatPk = 'a'.repeat(64);
    const slimPk = 'b'.repeat(64);
    engine.handleEvent({ id: 'sep_fat', pubkey: fatPk, kind: 1, created_at: BASE_SEC, content: 'ごはん', tags: [] }, BASE_MS);
    engine.handleEvent({ id: 'sep_slim', pubkey: slimPk, kind: 1, created_at: BASE_SEC, content: 'さんぽ', tags: [] }, BASE_MS);

    const fat = engine.avatars.get(fatPk);
    const slim = engine.avatars.get(slimPk);
    for (const [av, x, postCount, width] of [
      [fat, 440, 100, BODY_MAX_WIDTH],
      [slim, 460, -6, 6]
    ]) {
      av.x = x;
      av.y = 320;
      av.homeX = x;
      av.homeY = 320;
      av.postCount = postCount;
      av.bodyWidth = width;
      av.state = 'idle';
      av.idleTimer = 1_000_000;
      av.approachTargetPubkey = null;
      av.vx = 0;
      av.vy = 0;
    }

    for (let i = 0; i < 30; i++) engine.step(33, BASE_MS + 1000 + i * 33);

    const fatMoved = 440 - fat.x;
    const slimMoved = slim.x - 460;
    expect(fatMoved).toBeGreaterThan(0);
    expect(slimMoved).toBeGreaterThan(fatMoved * 3);
    // 弾き飛ばされて画面外へ行くことはない
    expect(slim.x).toBeLessThan(900);
  });

  it('separates equal-width avatars symmetrically', () => {
    const engine = new UrouroEngine({ width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom() });
    const pkA = 'a'.repeat(64);
    const pkB = 'b'.repeat(64);
    engine.handleEvent({ id: 'sym_a', pubkey: pkA, kind: 1, created_at: BASE_SEC, content: 'ごはん', tags: [] }, BASE_MS);
    engine.handleEvent({ id: 'sym_b', pubkey: pkB, kind: 1, created_at: BASE_SEC, content: 'さんぽ', tags: [] }, BASE_MS);

    const avA = engine.avatars.get(pkA);
    const avB = engine.avatars.get(pkB);
    for (const [av, x] of [[avA, 440], [avB, 460]]) {
      av.x = x;
      av.y = 320;
      av.homeX = x;
      av.homeY = 320;
      av.postCount = 1;
      av.bodyWidth = BODY_MIN_WIDTH;
      av.state = 'idle';
      av.idleTimer = 1_000_000;
      av.approachTargetPubkey = null;
      av.vx = 0;
      av.vy = 0;
    }

    for (let i = 0; i < 30; i++) engine.step(33, BASE_MS + 1000 + i * 33);

    const movedA = 440 - avA.x;
    const movedB = avB.x - 460;
    expect(movedA).toBeGreaterThan(0);
    expect(Math.abs(movedA - movedB)).toBeLessThan(0.5);
  });

  it('run bounce energy is proportional to relative speed along the collision axis', () => {
    expect(getRunBounceSpeed(100)).toBeCloseTo(100 * RUN_BOUNCE_CLOSING_FACTOR);
    expect(getRunBounceSpeed(200)).toBeCloseTo(200 * RUN_BOUNCE_CLOSING_FACTOR);
    // 正面衝突（両者の速さの和）は片方だけ走っているときより大きい
    expect(getRunBounceSpeed(132 + 132)).toBeGreaterThan(getRunBounceSpeed(132));
    // 下限・上限で丸める
    expect(getRunBounceSpeed(10)).toBe(RUN_BOUNCE_MIN_SPEED);
    expect(getRunBounceSpeed(1000)).toBe(RUN_BOUNCE_MAX_SPEED);
  });

  function placeBounceAvatar(engine, pk, { x, y = 320, width, postCount, state = 'idle', targetX = null, running = false }) {
    engine.handleEvent({ id: `bounce_${pk.slice(0, 4)}_${x}`, pubkey: pk, kind: 1, created_at: BASE_SEC, content: 'さんぽ', tags: [] }, BASE_MS);
    const av = engine.avatars.get(pk);
    av.x = x;
    av.y = y;
    av.homeX = x;
    av.homeY = y;
    av.postCount = postCount;
    av.bodyWidth = width;
    av.state = state;
    av.idleTimer = 1_000_000;
    av.approachTargetPubkey = null;
    av.vx = 0;
    av.vy = 0;
    if (targetX !== null) {
      av.targetX = targetX;
      av.targetY = y;
    }
    if (running) {
      av.action = { type: 'run', startedAt: BASE_MS, until: BASE_MS + 60_000 };
    }
    return av;
  }

  it('bounces a slim runner back off a fat stationary avatar, unlike normal separation', () => {
    const engine = new UrouroEngine({ width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom() });
    const slim = placeBounceAvatar(engine, 'b'.repeat(64), { x: 300, width: 6, postCount: -6, state: 'wander', targetX: 800, running: true });
    const fat = placeBounceAvatar(engine, 'a'.repeat(64), { x: 360, width: BODY_MAX_WIDTH, postCount: 100 });

    engine.step(33, BASE_MS + 1000);
    // 細いランナーは大きく弾かれ、太い側は少しだけ
    expect(slim.knockVx).toBeLessThan(-120);
    expect(fat.knockVx).toBeGreaterThan(0);
    expect(fat.knockVx).toBeLessThan(80);
    // 弾かれた瞬間に小さく跳ねる
    expect(slim.hopTimer).toBeGreaterThan(0);

    let slimMinX = slim.x;
    for (let i = 0; i < 30; i++) {
      engine.step(33, BASE_MS + 1033 + i * 33);
      slimMinX = Math.min(slimMinX, slim.x);
    }
    // ぼよーんと後ろへ行き過ぎる
    expect(slimMinX).toBeLessThan(292);

    // 対照: 走っていないと同じ配置でも弾かれず、近づき続ける
    const control = new UrouroEngine({ width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom() });
    const cSlim = placeBounceAvatar(control, 'b'.repeat(64), { x: 300, width: 6, postCount: -6, state: 'wander', targetX: 800 });
    placeBounceAvatar(control, 'a'.repeat(64), { x: 360, width: BODY_MAX_WIDTH, postCount: 100 });
    for (let i = 0; i < 30; i++) control.step(33, BASE_MS + 1000 + i * 33);
    expect(cSlim.knockVx).toBe(0);
    expect(cSlim.x).toBeGreaterThan(300);
  });

  it('head-on runners bounce harder than a single runner', () => {
    const engine = new UrouroEngine({ width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom() });
    const avA = placeBounceAvatar(engine, 'a'.repeat(64), { x: 300, width: 6, postCount: -6, state: 'wander', targetX: 800, running: true });
    const avB = placeBounceAvatar(engine, 'b'.repeat(64), { x: 340, width: 6, postCount: -6, state: 'wander', targetX: 100, running: true });

    engine.step(33, BASE_MS + 1000);
    // 両者とも強く弾かれる（相対速度＝速さの和）
    expect(avA.knockVx).toBeLessThan(-150);
    expect(avB.knockVx).toBeGreaterThan(150);
    const headOnTotal = Math.abs(avA.knockVx) + Math.abs(avB.knockVx);
    expect(headOnTotal).toBeGreaterThan(getRunBounceSpeed(132) * 0.8);
  });

  it('emits the bounce sound once when a run bounce happens, and never for normal separation', () => {
    const sounds = [];
    const engine = new UrouroEngine({
      width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom(),
      onSound: (kind, pk, detail) => sounds.push(detail ? [kind, pk, detail] : [kind, pk])
    });
    const slimPk = 'b'.repeat(64);
    const fatPk = 'a'.repeat(64);
    placeBounceAvatar(engine, slimPk, { x: 300, width: 6, postCount: -6, state: 'wander', targetX: 800, running: true });
    placeBounceAvatar(engine, fatPk, { x: 360, width: BODY_MAX_WIDTH, postCount: 100 });
    sounds.length = 0;

    engine.step(33, BASE_MS + 1000);
    const bounces = sounds.filter(([kind]) => kind === 'urouroBounce');
    expect(bounces.length).toBe(1);
    // より大きく弾かれた側（細いランナー）の pubkey で、当事者と強さが渡る
    expect(bounces[0][1]).toBe(slimPk);
    expect(bounces[0][2].aPubkey).toBeDefined();
    expect([bounces[0][2].aPubkey, bounces[0][2].cPubkey].sort()).toEqual([fatPk, slimPk].sort());
    expect(bounces[0][2].strength).toBeGreaterThan(0);
    expect(bounces[0][2].strength).toBeLessThanOrEqual(1);

    // 対照: 走っていない通常の押し合いでは鳴らない
    const controlSounds = [];
    const control = new UrouroEngine({
      width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom(),
      onSound: (kind, pk, detail) => controlSounds.push(detail ? [kind, pk, detail] : [kind, pk])
    });
    placeBounceAvatar(control, slimPk, { x: 300, width: 6, postCount: -6, state: 'wander', targetX: 800 });
    placeBounceAvatar(control, fatPk, { x: 360, width: BODY_MAX_WIDTH, postCount: 100 });
    controlSounds.length = 0;
    for (let i = 0; i < 30; i++) control.step(33, BASE_MS + 1000 + i * 33);
    expect(controlSounds.filter(([kind]) => kind === 'urouroBounce')).toEqual([]);
  });

  it('bounce sound strength grows with relative speed', () => {
    function bounceStrength({ bothRunning }) {
      const sounds = [];
      const engine = new UrouroEngine({
        width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom(),
        onSound: (kind, pk, detail) => sounds.push(detail ? [kind, pk, detail] : [kind, pk])
      });
      placeBounceAvatar(engine, 'a'.repeat(64), { x: 300, width: 6, postCount: -6, state: 'wander', targetX: 800, running: true });
      placeBounceAvatar(engine, 'b'.repeat(64), { x: 340, width: 6, postCount: -6, state: 'wander', targetX: 100, running: bothRunning });
      sounds.length = 0;
      engine.step(33, BASE_MS + 1000);
      const bounce = sounds.find(([kind]) => kind === 'urouroBounce');
      expect(bounce).toBeDefined();
      return bounce[2].strength;
    }
    const single = bounceStrength({ bothRunning: false });
    const headOn = bounceStrength({ bothRunning: true });
    expect(single).toBeGreaterThan(0);
    expect(headOn).toBeGreaterThan(single);
    expect(headOn).toBeLessThanOrEqual(1);
  });

  it('clap emits its sound once and sets the action, via action and 20777', () => {
    const sounds = [];
    const engine = new UrouroEngine({
      width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom(),
      onSound: (kind, pk, detail) => sounds.push(detail ? [kind, pk, detail] : [kind, pk])
    });
    const pk = 'a'.repeat(64);
    const av = placeBounceAvatar(engine, pk, { x: 300, width: 18, postCount: 1 });
    sounds.length = 0;
    engine.handleAction(pk, 'clap', BASE_MS + 1000);
    expect(av.action.type).toBe('clap');
    expect(sounds.filter(([kind]) => kind === 'urouroClap').length).toBe(1);

    // 20777 経由でも同じ
    sounds.length = 0;
    const pk2 = 'b'.repeat(64);
    engine.handleEvent({
      id: 'clap_ev', pubkey: pk2, kind: 20777, created_at: Math.floor((BASE_MS + 2000) / 1000),
      content: '', tags: [['t', 'nokakoi-urouro'], ['action', 'clap']]
    }, BASE_MS + 2000);
    expect(engine.avatars.get(pk2).action.type).toBe('clap');
    expect(sounds.filter(([kind]) => kind === 'urouroClap').length).toBe(1);
  });

  it('snowball only flies while snowing, and a hit lightly bounces the target', () => {
    const sounds = [];
    const engine = new UrouroEngine({
      width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom(),
      onSound: (kind, pk, detail) => sounds.push(detail ? [kind, pk, detail] : [kind, pk])
    });
    const throwerPk = 'a'.repeat(64);
    const targetPk = 'b'.repeat(64);
    placeBounceAvatar(engine, throwerPk, { x: 300, width: 18, postCount: 1 });
    const target = placeBounceAvatar(engine, targetPk, { x: 500, width: 18, postCount: 1 });

    // 雪が降っていないときは投げられない
    engine.setDropContext({ season: 'snow', falling: false });
    engine.handleAction(throwerPk, 'snowball', BASE_MS + 1000, { snowballDir: { x: 1, y: 0 }, snowballDist: 200 });
    expect(engine.snowballs.length).toBe(0);
    engine.setDropContext({ season: 'rain', falling: true });
    engine.handleAction(throwerPk, 'snowball', BASE_MS + 1000, { snowballDir: { x: 1, y: 0 }, snowballDist: 200 });
    expect(engine.snowballs.length).toBe(0);

    // 雪のときは飛んで、当たると軽く弾く
    engine.setDropContext({ season: 'snow', falling: true });
    sounds.length = 0;
    engine.handleAction(throwerPk, 'snowball', BASE_MS + 2000, { snowballDir: { x: 1, y: 0 }, snowballDist: 200 });
    expect(engine.snowballs.length).toBe(1);
    let targetMaxX = target.x;
    for (let i = 0; i < 40; i++) {
      engine.step(33, BASE_MS + 2000 + i * 33);
      targetMaxX = Math.max(targetMaxX, target.x);
    }
    expect(engine.snowballs.length).toBe(0);
    expect(targetMaxX).toBeGreaterThan(505);
    const hits = sounds.filter(([kind]) => kind === 'urouroSnowball');
    expect(hits.length).toBe(1);
    expect(hits[0][2].targetPubkey).toBe(targetPk);

    // 着弾点から遠い人には当たらない
    const miss = new UrouroEngine({
      width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom(),
      onSound: (kind, pk, detail) => sounds.push(detail ? [kind, pk, detail] : [kind, pk])
    });
    placeBounceAvatar(miss, throwerPk, { x: 300, width: 18, postCount: 1 });
    const far = placeBounceAvatar(miss, targetPk, { x: 700, width: 18, postCount: 1 });
    miss.setDropContext({ season: 'snow', falling: true });
    sounds.length = 0;
    miss.handleAction(throwerPk, 'snowball', BASE_MS + 2000, { snowballDir: { x: 1, y: 0 }, snowballDist: 200 });
    for (let i = 0; i < 40; i++) miss.step(33, BASE_MS + 2000 + i * 33);
    expect(far.knockVx).toBe(0);
    expect(sounds.filter(([kind]) => kind === 'urouroSnowball')).toEqual([]);
  });

  it('targeted snowball homes to the aimed avatar even when positions differ', () => {
    const sounds = [];
    const engine = new UrouroEngine({
      width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom(),
      onSound: (kind, pk, detail) => sounds.push(detail ? [kind, pk, detail] : [kind, pk])
    });
    const throwerPk = 'a'.repeat(64);
    const targetPk = 'b'.repeat(64);
    placeBounceAvatar(engine, throwerPk, { x: 300, width: 18, postCount: 1 });
    // 相手の画面では狙った人が別の場所にいる（位置ずれ）想定: 着弾点は相手へ追従する
    const target = placeBounceAvatar(engine, targetPk, { x: 640, width: 18, postCount: 1 });
    engine.setDropContext({ season: 'snow', falling: true });
    engine.handleAction(throwerPk, 'snowball', BASE_MS + 2000, {
      snowballDir: { x: 1, y: 0 }, snowballDist: 200, snowballTarget: targetPk
    });
    expect(engine.snowballs.length).toBe(1);
    expect(engine.snowballs[0].targetPubkey).toBe(targetPk);
    let targetMaxX = target.x;
    for (let i = 0; i < 60; i++) {
      engine.step(33, BASE_MS + 2000 + i * 33);
      targetMaxX = Math.max(targetMaxX, target.x);
    }
    expect(engine.snowballs.length).toBe(0);
    expect(targetMaxX).toBeGreaterThan(645);
    const hits = sounds.filter(([kind]) => kind === 'urouroSnowball');
    expect(hits.length).toBe(1);
    expect(hits[0][2].targetPubkey).toBe(targetPk);
  });

  it('a fat runner plows through a group of slim avatars', () => {
    const engine = new UrouroEngine({ width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom() });
    const fat = placeBounceAvatar(engine, 'a'.repeat(64), { x: 300, width: BODY_MAX_WIDTH, postCount: 100, state: 'wander', targetX: 800, running: true });
    const slim1 = placeBounceAvatar(engine, 'b'.repeat(64), { x: 360, width: 6, postCount: -6 });
    const slim2 = placeBounceAvatar(engine, 'c'.repeat(64), { x: 430, width: 6, postCount: -6 });

    let slim1MaxX = slim1.x;
    let slim2MaxX = slim2.x;
    for (let i = 0; i < 60; i++) {
      engine.step(33, BASE_MS + 1000 + i * 33);
      slim1MaxX = Math.max(slim1MaxX, slim1.x);
      slim2MaxX = Math.max(slim2MaxX, slim2.x);
    }
    // 細い2人とも弾き飛ばされ、太いランナーは進み続ける
    expect(slim1MaxX).toBeGreaterThan(370);
    expect(slim2MaxX).toBeGreaterThan(440);
    expect(fat.x).toBeGreaterThan(400);
    // ステージ外へは飛ばない
    expect(slim2.x).toBeLessThan(900);
  });

  it('does not bounce avatars that are approaching for a reply or highfive', () => {
    const engine = new UrouroEngine({ width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom() });
    const avA = placeBounceAvatar(engine, 'a'.repeat(64), { x: 300, width: BODY_MAX_WIDTH, postCount: 100, state: 'approach_reply', running: true });
    const avB = placeBounceAvatar(engine, 'b'.repeat(64), { x: 380, width: BODY_MAX_WIDTH, postCount: 100 });
    avA.approachTargetPubkey = avB.pubkey;

    engine.step(33, BASE_MS + 1000);
    expect(avA.knockVx).toBe(0);
    expect(avB.knockVx).toBe(0);
  });

  it('bounce settles within about a second and stays on stage', () => {
    const engine = new UrouroEngine({ width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom() });
    // 太いランナーに弾かれた細い側で見る（走り続ける側は再衝突しうるため）
    placeBounceAvatar(engine, 'a'.repeat(64), { x: 300, width: BODY_MAX_WIDTH, postCount: 100, state: 'wander', targetX: 800, running: true });
    const slim = placeBounceAvatar(engine, 'b'.repeat(64), { x: 360, width: 6, postCount: -6 });

    let slimMaxX = slim.x;
    for (let i = 0; i < 60; i++) {
      engine.step(33, BASE_MS + 1000 + i * 33);
      slimMaxX = Math.max(slimMaxX, slim.x);
    }
    // 弾かれて行き過ぎ、約1秒で収まって元のあたりへ戻る
    expect(slimMaxX).toBeGreaterThan(375);
    expect(slim.knockUntil).toBe(0);
    expect(Math.abs(slim.x - 360)).toBeLessThan(20);
    expect(slim.x).toBeGreaterThanOrEqual(56);
    expect(slim.x).toBeLessThanOrEqual(844);
  });

  it('counts posts per avatar and keeps the count when returning within grace period', () => {
    const engine = new UrouroEngine({ width: 600, height: 400, now: BASE_MS, random: makeDeterministicRandom() });
    const pk = 'c'.repeat(64);
    for (let i = 0; i < 4; i++) {
      engine.handleEvent({ id: `cnt${i}`, pubkey: pk, kind: 1, created_at: BASE_SEC + i, content: `post ${i}`, tags: [] }, BASE_MS + i * 1000);
    }
    const av = engine.avatars.get(pk);
    expect(av.postCount).toBe(4);
    for (let i = 0; i < 40; i++) engine.step(50, BASE_MS + 5000 + i * 50);
    expect(av.bodyWidth).toBeGreaterThan(BODY_MIN_WIDTH + 1);

    // 退場させて画面外まで歩かせる
    engine._startLeaving(av);
    let now = BASE_MS + 10_000;
    for (let i = 0; i < 300 && engine.avatars.has(pk); i++) {
      now += 50;
      engine.step(50, now);
    }
    expect(engine.avatars.has(pk)).toBe(false);

    // 猶予内に戻ってきたら引き継ぐ
    engine.handleEvent({ id: 'cnt_back', pubkey: pk, kind: 1, created_at: BASE_SEC + 30, content: 'ただいま', tags: [] }, now + 1000);
    expect(engine.avatars.get(pk).postCount).toBe(5);

    // 猶予を過ぎたらリセット
    const back = engine.avatars.get(pk);
    engine._startLeaving(back);
    for (let i = 0; i < 300 && engine.avatars.has(pk); i++) {
      now += 50;
      engine.step(50, now);
    }
    engine.handleEvent({ id: 'cnt_late', pubkey: pk, kind: 1, created_at: BASE_SEC + 600, content: 'ひさしぶり', tags: [] }, now + RETURN_GRACE_MS + 1000);
    expect(engine.avatars.get(pk).postCount).toBe(1);
  });

  it('landed reactions orbit around the head for a while and are capped', () => {
    const engine = new UrouroEngine({ width: 800, height: 520, now: BASE_MS, random: makeDeterministicRandom() });
    const authorPk = 'a'.repeat(64);
    engine.handleEvent({ id: 'orb_target', pubkey: authorPk, kind: 1, created_at: BASE_SEC, content: 'まわして', tags: [] }, BASE_MS);
    for (let i = 0; i < MAX_ORBITERS + 2; i++) {
      engine.handleEvent({
        id: `orb_react${i}`,
        pubkey: (i + 1).toString(16).repeat(64),
        kind: 7,
        created_at: BASE_SEC,
        content: '+',
        tags: [['e', 'orb_target'], ['p', authorPk]]
      }, BASE_MS);
    }
    let now = BASE_MS;
    for (let i = 0; i < 30; i++) {
      now += 50;
      engine.step(50, now);
    }
    const target = engine.avatars.get(authorPk);
    expect(engine.projectiles.length).toBe(0);
    expect(target.orbiters.length).toBe(MAX_ORBITERS);

    for (let t = 0; t < ORBIT_DURATION_MS + 500; t += 50) {
      now += 50;
      engine.step(50, now);
    }
    expect(target.orbiters.length).toBe(0);
  });

  it('eats food reactions and fattens instead of orbiting them', () => {
    expect(isFoodEmoji('🍙')).toBe(true);
    expect(isFoodEmoji('🍰')).toBe(true);
    expect(isFoodEmoji('🥟')).toBe(true);
    expect(isFoodEmoji('🧋')).toBe(true);
    expect(isFoodEmoji('☕')).toBe(true);
    expect(isFoodEmoji('❤️')).toBe(false);
    expect(isFoodEmoji('🧸')).toBe(false);
    expect(isFoodEmoji('🍴')).toBe(false);
    expect(isFoodEmoji(':ramen:')).toBe(false);

    const engine = new UrouroEngine({ width: 800, height: 520, now: BASE_MS, random: makeDeterministicRandom() });
    const authorPk = 'a'.repeat(64);
    engine.handleEvent({ id: 'eat_target', pubkey: authorPk, kind: 1, created_at: BASE_SEC, content: 'おなかすいた', tags: [] }, BASE_MS);
    const before = engine.avatars.get(authorPk).postCount;
    engine.handleEvent({
      id: 'eat_react', pubkey: 'b'.repeat(64), kind: 7, created_at: BASE_SEC,
      content: '🍙', tags: [['e', 'eat_target'], ['p', authorPk]]
    }, BASE_MS);
    let now = BASE_MS;
    for (let i = 0; i < 30; i++) { now += 50; engine.step(50, now); }
    const target = engine.avatars.get(authorPk);
    expect(target.orbiters.length).toBe(0);
    expect(target.postCount).toBeCloseTo(before + 2);
    expect(target.eating.emoji).toBe('🍙');
  });

  it('emits arrive sound for a new face and bubble sound for a known speaker', () => {
    const sounds = [];
    const engine = new UrouroEngine({
      width: 800,
      height: 520,
      now: BASE_MS,
      random: makeDeterministicRandom(),
      onSound: (kind, pk, detail) => sounds.push(detail ? [kind, pk, detail] : [kind, pk])
    });
    const pkA = 'a'.repeat(64);
    const pkB = 'b'.repeat(64);

    // 新顔の初投稿は到着音のみ（吹き出し音と重ねない）
    engine.handleEvent({ id: 'snd1', pubkey: pkA, kind: 1, created_at: BASE_SEC, content: 'きたよ', tags: [] }, BASE_MS);
    expect(sounds).toEqual([['urouroArrive', pkA]]);

    // 既にいる人の次の投稿は吹き出し音＋太る音
    engine.handleEvent({ id: 'snd2', pubkey: pkA, kind: 1, created_at: BASE_SEC, content: 'つづき', tags: [] }, BASE_MS + 1000);
    expect(sounds).toEqual([['urouroArrive', pkA], ['urouroBubble', pkA], ['urouroGrow', pkA]]);

    // リアクションで初めて現れた人も到着音
    engine.handleEvent({
      id: 'snd3',
      pubkey: pkB,
      kind: 7,
      created_at: BASE_SEC,
      content: '+',
      tags: [['e', 'snd2'], ['p', pkA]]
    }, BASE_MS + 2000);
    expect(sounds).toEqual([
      ['urouroArrive', pkA],
      ['urouroBubble', pkA],
      ['urouroGrow', pkA],
      ['urouroArrive', pkB]
    ]);

    // 既にいる人のリアクションでは到着音を鳴らさない
    engine.handleEvent({
      id: 'snd4',
      pubkey: pkB,
      kind: 7,
      created_at: BASE_SEC,
      content: '+',
      tags: [['e', 'snd2'], ['p', pkA]]
    }, BASE_MS + 3000);
    expect(sounds).toHaveLength(4);

    // リアクションが着弾して周回を始めると周回音（送信者情報付き）
    sounds.length = 0;
    let now = BASE_MS + 3000;
    for (let i = 0; i < 30; i++) {
      now += 50;
      engine.step(50, now);
    }
    const reactSounds = sounds.filter(([kind]) => kind === 'urouroReact');
    expect(reactSounds.length).toBe(2);
    expect(reactSounds[0][1]).toBe(pkA);
    expect(reactSounds[0][2]).toEqual({ fromPubkey: pkB });
  });

  it('backfills recent posts as present avatars without speech or sound, and ignores old reactions', () => {
    const sounds = [];
    const engine = new UrouroEngine({
      width: 800,
      height: 520,
      now: BASE_MS,
      random: makeDeterministicRandom(),
      onSound: (kind, pk) => sounds.push([kind, pk])
    });
    const pkA = 'a'.repeat(64);
    const pkB = 'b'.repeat(64);

    // 許可前は過去投稿を受け付けない
    const oldPost = {
      id: 'bf0', pubkey: pkA, kind: 1, created_at: BASE_SEC - 60,
      content: 'さっきの投稿', tags: [], __backfill: true
    };
    expect(engine.handleEvent(oldPost, BASE_MS)).toBe(false);
    expect(engine.avatars.size).toBe(0);

    engine.beginBackfill(BASE_MS, 90);

    // 60秒前の投稿: 人は現れるが吹き出し・音はなし、滞在は投稿時刻から数える。
    // 出現は step で少しずつ解放される（復帰直後の集中を避ける）
    expect(engine.handleEvent(oldPost, BASE_MS)).toBe(true);
    expect(engine.avatars.has(pkA)).toBe(false);
    engine.step(33, BASE_MS);
    const avA = engine.avatars.get(pkA);
    expect(avA).toBeTruthy();
    expect(avA.speech).toBeNull();
    expect(avA.lastActiveAt).toBe((BASE_SEC - 60) * 1000);
    expect(avA.postCount).toBe(1);
    expect(sounds).toEqual([]);

    // 同じ人の30秒前の投稿: 太さと最終活動が更新される
    expect(engine.handleEvent({
      id: 'bf1', pubkey: pkA, kind: 1, created_at: BASE_SEC - 30,
      content: 'つづき', tags: [], __backfill: true
    }, BASE_MS)).toBe(true);
    expect(avA.postCount).toBe(2);
    expect(avA.lastActiveAt).toBe((BASE_SEC - 30) * 1000);
    expect(avA.speech).toBeNull();

    // 過去のリアクションは扱わない（リアクターも現れない）
    expect(engine.handleEvent({
      id: 'bf2', pubkey: pkB, kind: 7, created_at: BASE_SEC - 30,
      content: '+', tags: [['e', 'bf1'], ['p', pkA]], __backfill: true
    }, BASE_MS)).toBe(false);
    expect(engine.avatars.has(pkB)).toBe(false);

    // ウィンドウ外（90秒より古い）は受け付けない
    expect(engine.handleEvent({
      id: 'bf3', pubkey: pkB, kind: 1, created_at: BASE_SEC - 120,
      content: '古すぎ', tags: [], __backfill: true
    }, BASE_MS)).toBe(false);
    expect(engine.avatars.has(pkB)).toBe(false);

    // ライブ投稿は従来どおり吹き出し・音つき
    expect(engine.handleEvent({
      id: 'bf4', pubkey: pkB, kind: 1, created_at: BASE_SEC,
      content: 'いま来た', tags: []
    }, BASE_MS)).toBe(true);
    expect(engine.avatars.get(pkB).speech).toBeTruthy();
    expect(sounds).toEqual([['urouroArrive', pkB]]);
  });

  it('actions: ephemeral kind spawns avatar, old actions are ignored, dance spreads to neighbors', () => {
    const engine = new UrouroEngine({
      width: 800,
      height: 520,
      now: BASE_MS,
      random: makeDeterministicRandom()
    });
    const pkA = 'a'.repeat(64);
    const pkB = 'b'.repeat(64);
    const pkC = 'c'.repeat(64);

    // 古いアクション（リレー保持分）は再生しない
    expect(engine.handleEvent({
      id: 'act-old', pubkey: pkA, kind: 20777, created_at: BASE_SEC - 60,
      content: '', tags: [['t', 'nokakoi-urouro'], ['action', 'dance']]
    }, BASE_MS)).toBe(false);
    expect(engine.avatars.size).toBe(0);

    // 未知のアクションは無視
    expect(engine.handleEvent({
      id: 'act-unknown', pubkey: pkA, kind: 20777, created_at: BASE_SEC,
      content: '', tags: [['action', 'backflip']]
    }, BASE_MS)).toBe(false);
    expect(engine.avatars.size).toBe(0);

    // BとCを投稿で登場させ、Aの近くにB、遠くにCを置く
    engine.handleEvent({ id: 'p-b', pubkey: pkB, kind: 1, created_at: BASE_SEC, content: 'やあ', tags: [] }, BASE_MS);
    engine.handleEvent({ id: 'p-c', pubkey: pkC, kind: 1, created_at: BASE_SEC, content: 'やあ', tags: [] }, BASE_MS);

    // Aはアクションで現れて踊り出す
    expect(engine.handleEvent({
      id: 'act-dance', pubkey: pkA, kind: 20777, created_at: BASE_SEC,
      content: '', tags: [['t', 'nokakoi-urouro'], ['action', 'dance']]
    }, BASE_MS)).toBe(true);
    const avA = engine.avatars.get(pkA);
    expect(avA).toBeTruthy();
    expect(avA.action.type).toBe('dance');

    const avB = engine.avatars.get(pkB);
    const avC = engine.avatars.get(pkC);
    avB.x = avA.x + 60; avB.y = avA.y;
    avC.x = avA.x + 400; avC.y = avA.y;
    // 位置を動かしたので伝播を再判定させるため、もう一度ダンス
    engine.handleAction(pkA, 'dance', BASE_MS);
    expect(avB.pendingDanceAt).toBeGreaterThan(BASE_MS);
    expect(avC.pendingDanceAt).toBe(0);

    // 遅延後にBも踊り出す
    engine.step(BASE_MS + 1500);
    expect(avB.action?.type).toBe('dance');
    // 「うろうろ中」判定: 20777 の送信者だけ記録され、伝播で巻き込まれた人は記録されない
    expect(avA.lastSentActionAt).toBe(BASE_MS);
    expect(avB.lastSentActionAt).toBe(0);
    expect(avC.action).toBeNull();

    // ジャンプは即時に action が付き、期限で消える
    engine.handleAction(pkC, 'jump', BASE_MS + 2000);
    expect(avC.action.type).toBe('jump');
    engine.step(BASE_MS + 2900);
    expect(avC.action).toBeNull();

    // 走ると痩せる。無言で走り続けるとデフォルトより細くなる
    const before = avC.postCount;
    engine.handleAction(pkC, 'run', BASE_MS + 3000);
    expect(avC.postCount).toBe(before - 0.75);
    for (let i = 0; i < 20; i++) {
      engine.handleAction(pkC, 'run', BASE_MS + 4000 + i * 1000);
    }
    expect(avC.postCount).toBe(-6);
    expect(getBodyWidth(avC.postCount)).toBeLessThan(BODY_MIN_WIDTH);

    // ジャンプとダンスでも少し痩せる
    avC.postCount = 2;
    engine.handleAction(pkC, 'jump', BASE_MS + 20000);
    expect(avC.postCount).toBeCloseTo(1.85);
    engine.handleAction(pkC, 'dance', BASE_MS + 21000, { spread: false });
    expect(avC.postCount).toBeCloseTo(1.45);
    engine.handleAction(pkC, 'wave', BASE_MS + 22000);
    expect(avC.postCount).toBeCloseTo(1.45);
  });

  it('jukebox action passes a validated naddr to onRemoteJukebox', () => {
    const engine = new UrouroEngine({
      width: 800,
      height: 520,
      now: BASE_MS,
      random: makeDeterministicRandom()
    });
    const pkA = 'a'.repeat(64);
    // ジュークボックス: naddr タグが検証を通ればコールバックへ渡る
    expect(UROURO_ACTIONS.jukebox.cooldownMs).toBe(30_000);
    const jukeboxCalls = [];
    engine.onRemoteJukebox = (pk, naddr) => jukeboxCalls.push([pk, naddr]);
    const validNaddr = 'naddr1' + 'q'.repeat(60);
    expect(engine.handleEvent({
      id: 'act-jukebox', pubkey: pkA, kind: 20777, created_at: BASE_SEC,
      content: '', tags: [['t', 'nokakoi-urouro'], ['action', 'jukebox'], ['naddr', validNaddr]]
    }, BASE_MS)).toBe(true);
    expect(jukeboxCalls).toEqual([[pkA, validNaddr]]);
    // 不正な naddr はコールバックに渡らない
    expect(engine.handleEvent({
      id: 'act-jukebox-bad', pubkey: pkA, kind: 20777, created_at: BASE_SEC,
      content: '', tags: [['action', 'jukebox'], ['naddr', 'https://example.com/song']]
    }, BASE_MS)).toBe(true);
    expect(engine.handleEvent({
      id: 'act-jukebox-long', pubkey: pkA, kind: 20777, created_at: BASE_SEC,
      content: '', tags: [['action', 'jukebox'], ['naddr', 'naddr1' + 'q'.repeat(600)]]
    }, BASE_MS)).toBe(true);
    expect(jukeboxCalls).toHaveLength(1);
  });

  it('bonfire gathers wander targets around it and expires', () => {
    const engine = new UrouroEngine({ width: 900, height: 600, now: BASE_MS, random: () => 0.1 });
    const pkA = 'a'.repeat(64);
    const pkB = 'b'.repeat(64);
    engine.setDropContext({ sky: 'night' });
    engine.handleAction(pkA, 'wave', BASE_MS);
    engine.handleAction(pkB, 'wave', BASE_MS);
    const avA = engine.avatars.get(pkA);
    avA.x = 450; avA.y = 300;
    engine.handleAction(pkA, 'bonfire', BASE_MS);
    expect(engine.bonfires.length).toBe(1);
    expect(engine.bonfires[0].until).toBe(BASE_MS + 180_000);
    // 夜は引きが強いので、行き先が焚き火の周りの輪に入る
    const avB = engine.avatars.get(pkB);
    engine._pickWanderTarget(avB, BASE_MS);
    expect(Math.hypot(avB.targetX - 450, (avB.targetY - 300) / 0.55)).toBeLessThan(130);
    // 同じ人が置き直すと1つに置き換わる
    engine.handleAction(pkA, 'bonfire', BASE_MS + 1000);
    expect(engine.bonfires.length).toBe(1);
    // 寿命で消える
    engine.step(16, BASE_MS + 1000 + 180_001);
    expect(engine.bonfires.length).toBe(0);
  });

  it('notifies item drop spawns for the pickup-rate counter', () => {
    const spawns = [];
    const engine = new UrouroEngine({
      width: 900,
      height: 600,
      now: BASE_MS,
      random: makeDeterministicRandom(),
      onDropSpawn: (itemId) => spawns.push(itemId)
    });
    const pkSelf = 'a'.repeat(64);
    engine.setSelfPubkey(pkSelf);
    engine.handleAction(pkSelf, 'wave', BASE_MS);
    engine.step(16, BASE_MS + 31_000);
    expect(engine.drops.length).toBe(1);
    // アイテムドロップだけが通知される（ウーロコインは拾い率の分母に入れない）
    expect(spawns).toEqual([engine.drops[0].itemId]);
    expect(spawns[0]).not.toBe('uro-coin');
  });

  it('spawns equipment drops locally and only self can pick them up by approaching', () => {
    const pickups = [];
    const engine = new UrouroEngine({
      width: 900,
      height: 600,
      now: BASE_MS,
      random: makeDeterministicRandom(),
      onPickup: (itemId) => pickups.push(itemId)
    });
    const pkSelf = 'a'.repeat(64);
    const pkOther = 'b'.repeat(64);
    engine.setSelfPubkey(pkSelf);
    engine.handleAction(pkSelf, 'wave', BASE_MS);
    engine.handleAction(pkOther, 'wave', BASE_MS);

    // 最初のドロップは15〜30秒後
    engine.step(16, BASE_MS + 10_000);
    expect(engine.drops.length).toBe(0);
    engine.step(16, BASE_MS + 31_000);
    expect(engine.drops.length).toBe(1);
    // 次のドロップは本番レートで90〜180秒後（少人数時）
    expect(engine._nextDropAt - (BASE_MS + 31_000)).toBeGreaterThanOrEqual(90_000);
    expect(engine._nextDropAt - (BASE_MS + 31_000)).toBeLessThan(180_000);

    // 他人が近づいても拾えない
    const drop = engine.drops[0];
    const other = engine.avatars.get(pkOther);
    other.x = drop.x;
    other.y = drop.y + 24;
    other.targetX = other.x;
    other.targetY = other.y;
    other.homeX = other.x;
    other.homeY = other.y;
    other.state = 'idle';
    other.idleTimer = 60_000;
    const self = engine.avatars.get(pkSelf);
    self.x = drop.x + 300;
    self.y = drop.y;
    self.targetX = self.x;
    self.targetY = self.y;
    self.homeX = self.x;
    self.homeY = self.y;
    self.state = 'idle';
    self.idleTimer = 60_000;
    engine.step(16, BASE_MS + 32_000);
    expect(engine.drops.length).toBe(1);
    expect(pickups).toEqual([]);

    // 自分が近づくと拾える
    self.x = drop.x + 10;
    self.y = drop.y + 24;
    engine.step(16, BASE_MS + 33_000);
    expect(engine.drops.length).toBe(0);
    expect(pickups).toEqual([drop.itemId]);

    // 寿命切れで消える（次のドロップは90〜180秒後なので181秒進める）
    engine.step(16, BASE_MS + 33_000 + 181_000);
    expect(engine.drops.length).toBe(1);
    const drop2 = engine.drops[0];
    engine._nextDropAt = drop2.expiresAt + 60_000;
    engine.step(16, drop2.expiresAt + 1);
    expect(engine.drops.length).toBe(0);
  });

  it('pickup radius grows with body width', () => {
    const pickups = [];
    // 短辺520px（係数1.0）で従来の半径どおりに判定する
    const engine = new UrouroEngine({
      width: 860,
      height: 520,
      now: BASE_MS,
      random: makeDeterministicRandom(),
      onPickup: (itemId) => pickups.push(itemId)
    });
    const pkSelf = 'a'.repeat(64);
    engine.setSelfPubkey(pkSelf);
    engine.handleAction(pkSelf, 'wave', BASE_MS);
    engine.step(16, BASE_MS + 31_000);
    expect(engine.drops.length).toBe(1);

    const drop = engine.drops[0];
    drop.x = 430;
    drop.y = 260;
    const self = engine.avatars.get(pkSelf);
    self.y = drop.y + 24;
    self.targetY = self.y;
    self.homeY = self.y;
    self.state = 'idle';
    self.idleTimer = 60_000;

    // 痩せている（幅6、拾い範囲36px）と40px先は拾えない
    self.postCount = -6;
    self.bodyWidth = 6;
    self.x = drop.x + 40;
    self.targetX = self.x;
    self.homeX = self.x;
    engine.step(16, BASE_MS + 32_000);
    expect(engine.drops.length).toBe(1);
    expect(pickups).toEqual([]);

    // 太い（幅46、拾い範囲56px）と50px先でも拾える
    self.postCount = 100;
    self.bodyWidth = BODY_MAX_WIDTH;
    self.x = drop.x + 50;
    self.targetX = self.x;
    self.homeX = self.x;
    engine.step(16, BASE_MS + 33_000);
    expect(engine.drops.length).toBe(0);
    expect(pickups).toEqual([drop.itemId]);
  });

  it('pauses drop spawning and its schedule while the stage is too short', () => {
    const engine = new UrouroEngine({
      width: 900,
      height: MIN_DROP_STAGE_HEIGHT - 1,
      now: BASE_MS,
      random: makeDeterministicRandom()
    });
    const pkSelf = 'a'.repeat(64);
    engine.setSelfPubkey(pkSelf);
    engine.handleAction(pkSelf, 'wave', BASE_MS);

    expect(engine.isDropPaused()).toBe(true);
    engine.step(16, BASE_MS + 31_000);
    expect(engine.drops.length).toBe(0);
    // 停止中の31秒分だけ、最初の出現予定も後ろへずれる
    expect(engine._nextDropAt).toBe(BASE_MS + 51_000);

    // 社交アクションは小さい間も通常どおり
    engine.handleAction(pkSelf, 'jump', BASE_MS + 32_000);
    expect(engine.avatars.get(pkSelf).action?.type).toBe('jump');

    engine.setStageSize(900, MIN_DROP_STAGE_HEIGHT);
    expect(engine.isDropPaused()).toBe(false);
    engine.step(16, BASE_MS + 50_000);
    expect(engine.drops.length).toBe(0);
    engine.step(16, BASE_MS + 51_000);
    expect(engine.drops.length).toBe(1);
  });

  it('pauses drops while the stage is too narrow, and resumes at the minimum width', () => {
    const engine = new UrouroEngine({
      width: MIN_DROP_STAGE_WIDTH - 1,
      height: 600,
      now: BASE_MS,
      random: makeDeterministicRandom()
    });
    const pkSelf = 'a'.repeat(64);
    engine.setSelfPubkey(pkSelf);
    engine.handleAction(pkSelf, 'wave', BASE_MS);

    expect(engine.isDropPaused()).toBe(true);
    engine.step(16, BASE_MS + 31_000);
    expect(engine.drops.length).toBe(0);
    expect(engine._nextDropAt).toBe(BASE_MS + 51_000);

    // スマホ縦持ち相当の幅（360px）では止まらない
    engine.setStageSize(360, 600);
    expect(engine.isDropPaused()).toBe(false);
    engine.step(16, BASE_MS + 51_000);
    expect(engine.drops.length).toBe(1);
  });


  it('keeps existing drops unpickable and unexpired while the stage is too short', () => {
    const pickups = [];
    const engine = new UrouroEngine({
      width: 900,
      height: 600,
      now: BASE_MS,
      random: makeDeterministicRandom(),
      onPickup: (itemId) => pickups.push(itemId)
    });
    const pkSelf = 'a'.repeat(64);
    engine.setSelfPubkey(pkSelf);
    engine.handleAction(pkSelf, 'wave', BASE_MS);
    engine.step(16, BASE_MS + 31_000);
    expect(engine.drops.length).toBe(1);

    const drop = engine.drops[0];
    const self = engine.avatars.get(pkSelf);
    drop.x = 450;
    drop.y = 150;
    self.x = drop.x;
    self.y = drop.y + 24;
    self.targetX = self.x;
    self.targetY = self.y;
    self.homeX = self.x;
    self.homeY = self.y;
    self.state = 'idle';
    self.idleTimer = 600_000;
    const originalExpiresAt = drop.expiresAt;
    const originalSpawnedAt = drop.spawnedAt;

    engine.setStageSize(900, 300);
    expect(drop.y).toBe(150);
    engine.step(16, BASE_MS + 101_000);
    expect(engine.drops.length).toBe(1);
    expect(pickups).toEqual([]);
    expect(drop.expiresAt).toBe(originalExpiresAt + 70_000);
    expect(drop.spawnedAt).toBe(originalSpawnedAt + 70_000);

    engine.setStageSize(900, MIN_DROP_STAGE_HEIGHT);
    engine.step(16, BASE_MS + 101_001);
    expect(engine.drops.length).toBe(0);
    expect(pickups).toEqual([drop.itemId]);
  });

  it('pauses drops while this window is not the drop leader, and resumes on takeover', () => {
    const pickups = [];
    const engine = new UrouroEngine({
      width: 900,
      height: 600,
      now: BASE_MS,
      random: makeDeterministicRandom(),
      onPickup: (itemId) => pickups.push(itemId)
    });
    const pkSelf = 'a'.repeat(64);
    engine.setSelfPubkey(pkSelf);
    engine.handleAction(pkSelf, 'wave', BASE_MS);

    // 担当でない間は出現せず、予定も後ろへずれる。表示対象にもならない
    engine.setDropLeaderEnabled(false);
    expect(engine.isDropLeaderEnabled()).toBe(false);
    engine.step(16, BASE_MS + 31_000);
    expect(engine.drops.length).toBe(0);
    expect(engine._nextDropAt).toBe(BASE_MS + 51_000);
    expect(engine.getVisibleDrops()).toEqual([]);

    // 担当が移ってくれば、ずれた予定どおりに出現する
    engine.setDropLeaderEnabled(true);
    engine.step(16, BASE_MS + 51_000);
    expect(engine.drops.length).toBe(1);
    expect(engine.getVisibleDrops().length).toBe(1);

    // 担当を失うと既存ドロップも拾えず、寿命も止まる
    const drop = engine.drops[0];
    const self = engine.avatars.get(pkSelf);
    self.x = drop.x;
    self.y = drop.y + 24;
    self.targetX = self.x;
    self.targetY = self.y;
    self.homeX = self.x;
    self.homeY = self.y;
    self.state = 'idle';
    self.idleTimer = 600_000;
    const originalExpiresAt = drop.expiresAt;
    engine.setDropLeaderEnabled(false);
    engine.step(16, BASE_MS + 121_000);
    expect(engine.drops.length).toBe(1);
    expect(pickups).toEqual([]);
    expect(drop.expiresAt).toBe(originalExpiresAt + 70_000);
    expect(engine.getVisibleDrops()).toEqual([]);
  });

  it('keeps avatar equipment across appearances', () => {
    const engine = new UrouroEngine({
      width: 900,
      height: 600,
      now: BASE_MS,
      random: makeDeterministicRandom()
    });
    const pk = 'c'.repeat(64);
    engine.setAvatarEquipment(pk, { head: 'crown', hand: 'nope' });
    engine.handleAction(pk, 'wave', BASE_MS);
    expect(engine.avatars.get(pk).equipment).toEqual({ head: 'crown' });
    engine.setAvatarEquipment(pk, {});
    expect(engine.avatars.get(pk).equipment).toEqual({});
  });

  it('highfive highlights only the sender, not the target', () => {
    const engine = new UrouroEngine({
      width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom()
    });
    const me = 'a'.repeat(64);
    const other = 'b'.repeat(64);
    engine.handleAction(other, 'jump', BASE_MS);
    const avOther = engine.avatars.get(other);
    avOther.touchedUntil = 0;
    const avMe = engine.handleAction(me, 'wave', BASE_MS) && engine.avatars.get(me);
    avOther.x = avMe.x + 30; avOther.y = avMe.y;
    engine.handleAction(me, 'highfive', BASE_MS + 1000, { targetPubkey: other });
    expect(avMe.touchedUntil).toBe(BASE_MS + 1000 + 30_000);
    expect(avOther.action?.type).toBe('highfive');
    // ふたりで同時に跳ねるため、開始時刻が揃っている
    expect(avMe.action?.type).toBe('highfive');
    expect(avMe.action?.startedAt).toBe(avOther.action?.startedAt);
    expect(avOther.touchedUntil).toBe(0);
    expect(avOther.lastSentActionAt).toBe(BASE_MS);
  });

  it('emits jump/wave sounds for the actor only, and highfive once on success', () => {
    const sounds = [];
    const engine = new UrouroEngine({
      width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom(),
      onSound: (kind, pk, detail) => sounds.push(detail ? [kind, pk, detail] : [kind, pk])
    });
    const me = 'a'.repeat(64);
    const other = 'b'.repeat(64);
    const third = 'c'.repeat(64);

    engine.handleAction(me, 'jump', BASE_MS);
    expect(sounds).toEqual([['urouroJump', me]]);

    // あいさつ連鎖の受動側（振り直し）では鳴らさない
    sounds.length = 0;
    engine.handleAction(me, 'wave', BASE_MS + 1000);
    engine.handleAction(other, 'wave', BASE_MS + 2000);
    expect(sounds).toEqual([['urouroWave', me], ['urouroWave', other]]);

    // 近くで成立したハイタッチは1回だけ（相手情報付き）
    const avMe = engine.avatars.get(me);
    const avOther = engine.avatars.get(other);
    avOther.x = avMe.x + 30; avOther.y = avMe.y;
    sounds.length = 0;
    engine.handleAction(me, 'highfive', BASE_MS + 3000, { targetPubkey: other });
    expect(sounds).toEqual([['urouroHighfive', me, { targetPubkey: other }]]);

    // 相手がいないハイタッチは成立していないので鳴らさない
    sounds.length = 0;
    engine.handleAction(me, 'highfive', BASE_MS + 4000, { targetPubkey: third });
    expect(sounds).toEqual([]);

    // 離れていて近寄る場合は、到着して成立した瞬間に1回だけ
    engine.handleAction(third, 'jump', BASE_MS + 5000);
    const avThird = engine.avatars.get(third);
    avMe.x = 300; avMe.y = 300;
    avThird.x = 600; avThird.y = 300;
    sounds.length = 0;
    engine.handleAction(me, 'highfive', BASE_MS + 6000, { targetPubkey: third });
    expect(sounds).toEqual([]);
    let now = BASE_MS + 6000;
    for (let i = 0; i < 200 && !sounds.some(([kind]) => kind === 'urouroHighfive'); i++) {
      now += 50;
      avThird.x = 600; avThird.y = 300; // 相手はその場にいてもらう
      engine.step(50, now);
    }
    expect(sounds.filter(([kind]) => kind === 'urouroHighfive'))
      .toEqual([['urouroHighfive', me, { targetPubkey: third }]]);
  });

  it('emits cracker/firework/bonfire sounds once per action', () => {
    const sounds = [];
    const engine = new UrouroEngine({
      width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom(),
      onSound: (kind, pk, detail) => sounds.push(detail ? [kind, pk, detail] : [kind, pk])
    });
    const me = 'a'.repeat(64);
    const other = 'b'.repeat(64);

    engine.handleAction(me, 'cracker', BASE_MS);
    expect(sounds).toEqual([['urouroCracker', me]]);

    sounds.length = 0;
    engine.handleAction(other, 'firework', BASE_MS + 1000);
    expect(sounds).toEqual([['urouroFireworks', other]]);

    // 焚き火は点火の瞬間に1回だけ（燃えている間の再発音はない）
    sounds.length = 0;
    engine.handleAction(me, 'bonfire', BASE_MS + 2000);
    expect(sounds).toEqual([['urouroBonfire', me]]);
    sounds.length = 0;
    engine.step(50, BASE_MS + 2050);
    expect(sounds.filter(([kind]) => kind === 'urouroBonfire')).toEqual([]);
  });

  it('notifies onWaveChain with all participants when a wave chain forms', () => {
    const chains = [];
    const engine = new UrouroEngine({
      width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom(),
      onWaveChain: (pks) => chains.push(pks)
    });
    const me = 'a'.repeat(64);
    const other = 'b'.repeat(64);
    const third = 'c'.repeat(64);

    // 一人で振っただけでは連鎖にならない
    engine.handleAction(me, 'wave', BASE_MS);
    expect(chains).toEqual([]);

    // 5秒以内に別の人が振ったら成立し、参加者全員が渡る
    engine.handleAction(other, 'wave', BASE_MS + 2000);
    expect(chains).toEqual([[me, other]]);

    // 同じ人の振り直しでは再通知しない
    engine.handleAction(me, 'wave', BASE_MS + 3000);
    expect(chains).toHaveLength(1);

    // 新しい人が加わったら参加者全員で再通知（受付も延長される）
    engine.handleAction(third, 'wave', BASE_MS + 4000);
    expect(chains).toEqual([[me, other], [me, other, third]]);

    // 5秒空くと連鎖は切れ、次の一振りは新しい連鎖の始まりになる
    engine.handleAction(third, 'wave', BASE_MS + 20_000);
    expect(chains).toHaveLength(2);
    engine.handleAction(me, 'wave', BASE_MS + 21_000);
    expect(chains[2]).toEqual([third, me]);
  });

  it('counts a close encounter once until the person moves away', () => {
    const bumps = [];
    const engine = new UrouroEngine({
      width: 900,
      height: 600,
      now: BASE_MS,
      random: makeDeterministicRandom(),
      onBump: (pk) => bumps.push(pk)
    });
    const me = 'a'.repeat(64);
    const other = 'b'.repeat(64);
    engine.setSelfPubkey(me);
    engine.handleAction(me, 'wave', BASE_MS);
    engine.handleAction(other, 'wave', BASE_MS);
    const self = engine.avatars.get(me);
    const av = engine.avatars.get(other);
    // 近くに置いて何度 step しても1回だけ
    av.x = self.x + 20; av.y = self.y; av.vx = 0; av.vy = 0;
    av.targetX = av.x; av.targetY = av.y;
    self.vx = 0; self.vy = 0; self.targetX = self.x; self.targetY = self.y;
    engine.step(16, BASE_MS + 100);
    engine.step(16, BASE_MS + 200);
    expect(bumps).toEqual([other]);
    // 離れてからまた近づくと2回目
    av.x = self.x + 200; av.targetX = av.x;
    engine.step(16, BASE_MS + 300);
    av.x = self.x + 20; av.targetX = av.x;
    engine.step(16, BASE_MS + 400);
    expect(bumps).toEqual([other, other]);
  });

  it('does not accumulate avatars while backgrounded; resume releases newest up to capacity', () => {
    const engine = new UrouroEngine({
      width: 390,
      height: 600,
      now: BASE_MS,
      random: makeDeterministicRandom()
    });
    engine.setBackgroundMode(true);
    // バックグラウンド中に30人が投稿してもアバターは溜まらない
    for (let i = 0; i < 30; i++) {
      const pk = i.toString(16).padStart(64, '0');
      engine.handleEvent({
        id: `bg${i}`, pubkey: pk, kind: 1,
        created_at: BASE_SEC - 30 + i, content: 'bg', tags: []
      }, BASE_MS);
    }
    expect(engine.avatars.size).toBe(0);

    // 復帰: step で新しい順に少しずつ出て、表示上限（スマホ14人）で止まる
    engine.setBackgroundMode(false);
    engine.beginBackfill(BASE_MS, 90);
    for (let t = 0; t <= 4000; t += 200) engine.step(33, BASE_MS + t);
    expect(engine.avatars.size).toBeLessThanOrEqual(engine.maxAvatars);
    expect(engine.avatars.size).toBeGreaterThan(0);
    // 一番新しい投稿者（i=29）が含まれる
    expect(engine.avatars.has((29).toString(16).padStart(64, '0'))).toBe(true);
  });

  it('expires avatars whose stay elapsed while away instead of replaying their exit on resume', () => {
    const engine = new UrouroEngine({
      width: 390,
      height: 600,
      now: BASE_MS,
      random: makeDeterministicRandom()
    });
    const stalePk = 'c'.repeat(64);
    const freshPk = 'd'.repeat(64);
    engine.handleEvent({
      id: 'stale', pubkey: stalePk, kind: 1, created_at: BASE_SEC, content: 'hi', tags: []
    }, BASE_MS);
    engine.handleEvent({
      id: 'fresh', pubkey: freshPk, kind: 1, created_at: BASE_SEC, content: 'hi', tags: []
    }, BASE_MS);
    expect(engine.avatars.size).toBe(2);

    // 10分離れて復帰: 滞在切れの2人は描画されず、投稿数は departedStats に残る
    const resumeMs = BASE_MS + 600_000;
    engine.beginBackfill(resumeMs, 90);
    expect(engine.avatars.size).toBe(0);
    expect(engine.departedStats.get(stalePk)?.postCount).toBeGreaterThan(0);
    expect(engine.departedStats.get(freshPk)?.postCount).toBeGreaterThan(0);

    // 復帰後のバックフィルで新しい投稿者が上限まで出る（古い退場者に枠を食われない）
    for (let i = 0; i < 30; i++) {
      const pk = i.toString(16).padStart(64, '0');
      engine.handleEvent({
        id: `bf${i}`, pubkey: pk, kind: 1,
        created_at: Math.floor(resumeMs / 1000) - 30 + i, content: 'bf', tags: [],
        __backfill: true
      }, resumeMs);
    }
    for (let t = 0; t <= 4000; t += 200) engine.step(33, resumeMs + t);
    expect(engine.avatars.size).toBe(engine.maxAvatars);
  });

  it('rejects self-highfive and clamps future timestamps while preserving departed postCount on backfill', () => {
    const sounds = [];
    const engine = new UrouroEngine({
      width: 900,
      height: 600,
      now: BASE_MS,
      random: makeDeterministicRandom(),
      onSound: (kind) => sounds.push(kind)
    });
    const pk = 'a'.repeat(64);
    engine.handleAction(pk, 'highfive', BASE_MS, { targetPubkey: pk });
    expect(sounds).not.toContain('urouroHighfive');

    // 退場済みの投稿数を記憶させてからバックフィル再登場＋未来時刻をテスト
    engine.departedStats.set(pk, { postCount: 4, leftAt: BASE_MS - 1000 });
    engine.avatars.delete(pk);
    engine.beginBackfill(BASE_MS, 90);
    engine.handleEvent({
      id: 'future-backfill',
      pubkey: pk,
      kind: 1,
      created_at: Math.floor(BASE_MS / 1000) + 3600,
      tags: [],
      content: 'hello',
      __backfill: true
    }, BASE_MS);
    engine.step(33, BASE_MS);
    const av = engine.avatars.get(pk);
    expect(av.postCount).toBe(4);
    expect(av.lastActiveAt).toBe(BASE_MS);
  });

  it('stay fade thins avatars across the whole stay, reaching 0.55 at the end', () => {
    const stay = DEFAULT_STAY_MS;
    expect(getStayFadeOpacity(0, stay)).toBe(1);
    expect(getStayFadeOpacity(stay * 0.5, stay)).toBeCloseTo(0.78, 2);
    expect(getStayFadeOpacity(stay * 0.9, stay)).toBeCloseTo(0.6, 2);
    expect(getStayFadeOpacity(stay, stay)).toBe(STAY_FADE_MIN_OPACITY);
    expect(getStayFadeOpacity(stay * 2, stay)).toBe(STAY_FADE_MIN_OPACITY);
    expect(getStayFadeOpacity(1000, 0)).toBe(1);
  });

  it('stay fade follows lastActiveAt: backfill spawns faded, action restores opacity', () => {
    const engine = new UrouroEngine({
      width: 900,
      height: 600,
      now: BASE_MS,
      random: makeDeterministicRandom()
    });
    const pk = 'c'.repeat(64);
    // 人数が少ない場では倍率2.5倍。滞在72秒×2.5=180秒のうち170秒前に投稿した人は
    // 経過割合170/180≈0.94で、最初から薄く現れる
    engine.beginBackfill(BASE_MS, 90);
    engine.handleEvent({
      id: 'fade-backfill', pubkey: pk, kind: 1,
      created_at: Math.floor(BASE_MS / 1000) - 170,
      content: 'まえの投稿', tags: [], __backfill: true
    }, BASE_MS);
    // 90秒窓の外なので通常は出ない。窓内（80秒前）で確かめる
    engine.handleEvent({
      id: 'fade-backfill-80', pubkey: pk, kind: 1,
      created_at: Math.floor(BASE_MS / 1000) - 80,
      content: 'すこしまえ', tags: [], __backfill: true
    }, BASE_MS);
    engine.step(33, BASE_MS);
    const av = engine.avatars.get(pk);
    expect(av).toBeTruthy();
    av.enterProgress = 1;
    engine.step(33, BASE_MS);
    // 80/180≈0.44 で、最初から薄くなる分もう少し透けている
    expect(av.opacity).toBeCloseTo(0.8, 2);
    // 滞在の95%まで進めると薄くなる（退場判定は100%なのでまだ残る）
    engine.step(33, BASE_MS + 91_000);
    expect(av.state).not.toBe('leaving');
    expect(av.opacity).toBeLessThan(0.7);
    expect(av.opacity).toBeGreaterThanOrEqual(STAY_FADE_MIN_OPACITY);
    // アクションで滞在がリセットされ、濃さも戻る
    engine.handleAction(pk, 'wave', BASE_MS + 91_000);
    engine.step(33, BASE_MS + 91_000);
    expect(av.opacity).toBe(1);
  });

  it('highfive extends the target stay a little, like a reaction does', () => {
    const engine = new UrouroEngine({
      width: 900,
      height: 600,
      now: BASE_MS,
      random: makeDeterministicRandom()
    });
    const pkActor = 'd'.repeat(64);
    const pkTarget = 'e'.repeat(64);
    // 相手は滞在の終わり際（残り5秒）にいる
    engine.handleAction(pkTarget, 'wave', BASE_MS);
    const target = engine.avatars.get(pkTarget);
    target.lastActiveAt = BASE_MS - target.stayDurationMs + 5_000;
    // 近くに置いて即時成立させる
    engine.handleAction(pkActor, 'wave', BASE_MS);
    const actor = engine.avatars.get(pkActor);
    actor.x = target.x + 30;
    actor.y = target.y;
    engine.handleAction(pkActor, 'highfive', BASE_MS, { targetPubkey: pkTarget });
    // 相手の残り滞在が20秒まで延びている
    expect(target.lastActiveAt).toBe(BASE_MS - target.stayDurationMs + 20_000);
    // 既に20秒以上残っている相手は短くならない
    target.lastActiveAt = BASE_MS - 1_000;
    engine.handleAction(pkActor, 'highfive', BASE_MS, { targetPubkey: pkTarget });
    expect(target.lastActiveAt).toBe(BASE_MS - 1_000);
  });

  it('leaving keeps the stay fade instead of snapping back to full opacity', () => {
    const engine = new UrouroEngine({
      width: 900,
      height: 600,
      now: BASE_MS,
      random: makeDeterministicRandom()
    });
    const pk = 'f'.repeat(64);
    engine.handleAction(pk, 'wave', BASE_MS);
    const av = engine.avatars.get(pk);
    av.enterProgress = 1;
    av.x = 450;
    av.y = 300;
    // 滞在切れで退場が始まる。ステージ中央なので端フェードはまだ1のはずだが、
    // 滞在フェードの 0.55 が掛かって濃さは戻らない
    engine.step(33, BASE_MS + 200_000);
    expect(av.state).toBe('leaving');
    expect(av.opacity).toBeCloseTo(STAY_FADE_MIN_OPACITY, 2);
  });
});

describe('UrouroEngine coin event', () => {
  const BASE_MS = 1_700_000_000_000;
  const SELF = 'a'.repeat(64);
  const OTHER = 'b'.repeat(64);

  function makeEngine(width = 800, height = 520, extra = {}) {
    return new UrouroEngine({
      width, height, now: BASE_MS, random: makeDeterministicRandom(), ...extra
    });
  }

  function nextSchedule(fromMs) {
    let bucket = Math.floor(fromMs / COIN_EVENT_BUCKET_MS);
    for (let i = 0; i < 200; i++, bucket++) {
      const schedule = coinEventForBucket(bucket);
      if (schedule && schedule.endMs > fromMs) return schedule;
    }
    return null;
  }

  function placeSelf(engine, x, y, now) {
    engine.handleAction(SELF, 'jump', now);
    const av = engine.avatars.get(SELF);
    av.x = x;
    av.y = y;
    av.homeX = x;
    av.homeY = y;
    av.targetX = x;
    av.targetY = y;
    av.state = 'idle';
    av.idleTimer = 1e9;
    av._prevX = x;
    av._prevY = y;
    return av;
  }

  it('free practice (test trigger) keeps the area-based count with the 24-coin floor', () => {
    const small = makeEngine(326, 420);
    expect(small.startCoinEventForTest(BASE_MS, 30_000)).toBe(true);
    expect(small.getCoinEventState(BASE_MS + 100).totalCoins).toBe(COIN_EVENT_MIN_COINS);
    expect(small.getCoinEventState(BASE_MS + 100).practice).toBe(false);
    const pc = makeEngine(1600, 900);
    expect(pc.startCoinEventForTest(BASE_MS, 30_000)).toBe(true);
    expect(pc.getCoinEventState(BASE_MS + 100).totalCoins).toBe(coinCountForArea(1600, 900));
  });

  it('starts and ends on the deterministic schedule with area-based coin count', () => {
    const schedule = nextSchedule(BASE_MS);
    expect(schedule).not.toBeNull();
    const starts = [];
    const ends = [];
    const engine = makeEngine(800, 520, {
      onCoinEventStart: (s) => starts.push(s),
      onCoinEventEnd: (r) => ends.push(r)
    });
    engine.step(33, schedule.startMs - 100);
    expect(engine.getCoinEventState(schedule.startMs - 100).active).toBe(false);
    engine.step(33, schedule.startMs + 100);
    const state = engine.getCoinEventState(schedule.startMs + 100);
    expect(state.active).toBe(true);
    expect(state.eventId).toBe(schedule.eventId);
    expect(state.totalCoins).toBe(coinCountForArea(800, 520));
    expect(state.test).toBe(false);
    expect(starts).toHaveLength(1);
    engine.step(33, schedule.endMs + 100);
    expect(engine.getCoinEventState(schedule.endMs + 100).active).toBe(false);
    expect(ends).toHaveLength(1);
    expect(ends[0].eventId).toBe(schedule.eventId);
    expect(ends[0].test).toBe(false);
    // 終了後にもう一度ステップしても再発火しない
    engine.step(33, schedule.endMs + 200);
    expect(ends).toHaveLength(1);
  });

  it('delays the start while the stage is too small, then joins when it grows', () => {
    const schedule = nextSchedule(BASE_MS);
    expect(schedule).not.toBeNull();
    const engine = makeEngine(800, 400); // 高さ420未満 = ドロップ停止中
    engine.step(33, schedule.startMs + 100);
    expect(engine.getCoinEventState(schedule.startMs + 100).active).toBe(false);
    engine.setStageSize(800, 520);
    engine.step(33, schedule.startMs + 200);
    const state = engine.getCoinEventState(schedule.startMs + 200);
    expect(state.active).toBe(true);
    expect(state.eventId).toBe(schedule.eventId);
  });

  it('picks up coins along the anchor dash path and validates anchor taps', () => {
    const engine = makeEngine();
    engine.setSelfPubkey(SELF);
    expect(engine.startCoinEventForTest(BASE_MS, 40_000)).toBe(true);
    // 最初のアンカー（900ms後）が生きている間はタップできる
    engine.step(33, BASE_MS + 1_000);
    const state = engine.getCoinEventState(BASE_MS + 1_000);
    expect(state.anchor).not.toBeNull();
    const tapped = engine.tapCoinAnchor(state.anchor.id, BASE_MS + 1_000);
    expect(tapped).not.toBeNull();
    expect(tapped.eventId).toBe(state.eventId);
    // 期限切れのアンカーはタップできない
    expect(engine.tapCoinAnchor(state.anchor.id, BASE_MS + 1_000 + 2_600)).toBeNull();
    expect(engine.tapCoinAnchor('bogus', BASE_MS + 1_000)).toBeNull();

    // コインの左に立って、コインの向こうへダッシュする
    const coin = engine.coinEvent.coins[0];
    const coinPx = state.coins[0];
    const av = placeSelf(engine, coinPx.x - 120, coinPx.y + 24, BASE_MS + 1_000);
    engine.handleAction(SELF, 'anchor', BASE_MS + 1_000, {
      anchorTarget: { rx: Math.min(1, coin.rx + 0.25), ry: coin.ry }
    });
    expect(av.state).toBe('coin_dash');
    for (let i = 1; i <= 60; i++) {
      engine.step(33, BASE_MS + 1_000 + i * 33);
    }
    expect(coin.taken).toBe(true);
    expect(engine.coinEvent.tally).toBeGreaterThanOrEqual(1);
    expect(av.state).not.toBe('coin_dash');
  });

  it('raises bottom anchors above the button row', () => {
    const engine = makeEngine(800, 520);
    // ステージ下端は520-48=472。下辺アンカー中心はそこから72px上
    expect(engine._coinAnchorPx({ rx: 0.06, ry: 1 }, {
      minX: 56, maxX: 744, minY: 144, maxY: 472
    }).y).toBe(400);
    // 上辺・左右辺は従来どおり外周から20px内側
    expect(engine._coinAnchorPx({ rx: 0.5, ry: 0 }, {
      minX: 56, maxX: 744, minY: 144, maxY: 472
    }).y).toBe(164);
  });

  it('picks up coins with normal movement too', () => {
    const engine = makeEngine();
    engine.setSelfPubkey(SELF);
    engine.startCoinEventForTest(BASE_MS, 40_000);
    const state = engine.getCoinEventState(BASE_MS);
    const coinPx = state.coins[0];
    placeSelf(engine, coinPx.x, coinPx.y + 24, BASE_MS);
    engine.step(33, BASE_MS + 33);
    expect(engine.coinEvent.coins[0].taken).toBe(true);
    expect(engine.coinEvent.tally).toBe(1);
  });

  it('keeps coin count and ratios across a mid-event resize', () => {
    const engine = makeEngine();
    engine.startCoinEventForTest(BASE_MS, 40_000);
    const before = engine.coinEvent.coins.map(c => ({ rx: c.rx, ry: c.ry }));
    engine.setStageSize(1280, 720);
    const state = engine.getCoinEventState(BASE_MS + 100);
    expect(state.totalCoins).toBe(before.length);
    expect(engine.coinEvent.coins.map(c => ({ rx: c.rx, ry: c.ry }))).toEqual(before);
    // px は新しいステージに合わせて引き直される
    expect(state.coins[0].x).toBeGreaterThan(0);
  });

  it('daily practice: same date shares the layout and anchors, count is fixed at 40', () => {
    const phone = makeEngine(390, 700);
    const pc = makeEngine(1600, 900);
    expect(phone.startCoinPractice('2026-12-21', BASE_MS)).toBe(true);
    expect(pc.startCoinPractice('2026-12-21', BASE_MS)).toBe(true);
    const a = phone.getCoinEventState(BASE_MS + 100);
    const b = pc.getCoinEventState(BASE_MS + 100);
    expect(a.eventId).toBe('practice-20261221');
    expect(a.practice).toBe(true);
    expect(a.practiceDate).toBe('2026-12-21');
    expect(a.test).toBe(false);
    expect(a.durationMs).toBe(COIN_PRACTICE_DURATION_MS);
    // 枚数は面積によらず固定40枚。全員が配置列の同じ先頭40枚を取る
    expect(a.totalCoins).toBe(COIN_PRACTICE_COINS);
    expect(b.totalCoins).toBe(COIN_PRACTICE_COINS);
    expect(COIN_PRACTICE_COINS).toBe(40);
    const phoneCoins = phone.coinEvent.coins.map(c => ({ rx: c.rx, ry: c.ry }));
    const pcCoins = pc.coinEvent.coins.map(c => ({ rx: c.rx, ry: c.ry }));
    expect(pcCoins).toEqual(phoneCoins);
    expect(phone.coinEvent.anchors).toEqual(pc.coinEvent.anchors);
    // 途中リサイズでは枚数も配置も変わらない（開始時点で確定）
    phone.setStageSize(1600, 900);
    expect(phone.getCoinEventState(BASE_MS + 200).totalCoins).toBe(a.totalCoins);
    expect(phone.coinEvent.coins.map(c => ({ rx: c.rx, ry: c.ry }))).toEqual(phoneCoins);
    // 翌日は別配置
    const next = makeEngine(390, 700);
    next.startCoinPractice('2026-12-22', BASE_MS);
    expect(next.coinEvent.coins.map(c => ({ rx: c.rx, ry: c.ry })))
      .not.toEqual(phoneCoins);
    // 不正な日付キーは始めない
    expect(makeEngine().startCoinPractice('20261221', BASE_MS)).toBe(false);
  });

  it('dash speed scales with short side for showers and per axis for daily practice', () => {
    const dashInfo = (width, height, start, startX, startY, anchorTarget) => {
      const engine = makeEngine(width, height);
      engine.setSelfPubkey(SELF);
      start(engine);
      const av = placeSelf(engine, startX, startY, BASE_MS);
      engine.handleAction(SELF, 'anchor', BASE_MS, { anchorTarget });
      expect(av.state).toBe('coin_dash');
      const dx = av.dashX - startX;
      const dy = av.dashY - startY;
      const dist = Math.hypot(dx, dy);
      const expectedSpeed = engine.coinEvent.practice
        ? (() => {
          const padX = Math.min(56, Math.floor(width * 0.14));
          const padTop = Math.min(144, Math.floor(height * 0.42));
          const padBottom = Math.min(48, Math.floor(height * 0.16));
          return coinPracticeDashSpeedPxS(width - padX * 2, height - padTop - padBottom, dx, dy);
        })()
        : coinDashSpeedPxS(Math.min(width, height));
      expect(av.dashUntil).toBeCloseTo(BASE_MS + (dist / expectedSpeed) * 1000 + 1_500, 5);
      engine.step(33, BASE_MS + 33);
      return { speed: Math.hypot(av.vx, av.vy), dist, travelMs: (dist / Math.hypot(av.vx, av.vy)) * 1000 };
    };
    const startPractice = (engine) => engine.startCoinPractice('2026-12-21', BASE_MS);
    const startTest = (engine) => engine.startCoinEventForTest(BASE_MS, 40_000);

    // シャワー／自由練習（practice=false）は従来どおり短辺比例
    const showerRef = dashInfo(800, 520, startTest, 100, 300, { rx: 0.9, ry: 0.5 }).speed;
    const showerPhone = dashInfo(390, 700, startTest, 100, 300, { rx: 0.9, ry: 0.5 }).speed;
    const showerPc = dashInfo(1600, 900, startTest, 100, 300, { rx: 0.9, ry: 0.5 }).speed;
    expect(showerPhone / showerRef).toBeCloseTo(390 / 520, 3);
    expect(showerPc / showerRef).toBeCloseTo(900 / 520, 3);

    // 日替わり練習は配置と同じ相対座標で移動時間を揃える（水平・垂直・斜め）
    const practiceTime = (width, height, fromRx, fromRy, toRx, toRy) => {
      const padX = Math.min(56, Math.floor(width * 0.14));
      const padTop = Math.min(144, Math.floor(height * 0.42));
      const padBottom = Math.min(48, Math.floor(height * 0.16));
      const bw = width - padX * 2;
      const bh = height - padTop - padBottom;
      return dashInfo(
        width, height, startPractice,
        padX + fromRx * bw, padTop + fromRy * bh,
        { rx: toRx, ry: toRy }
      ).travelMs;
    };
    for (const [fx, fy, tx, ty] of [
      [0.1, 0.5, 0.9, 0.5], // 水平
      [0.5, 0.1, 0.5, 0.9], // 垂直
      [0.1, 0.1, 0.9, 0.9]  // 斜め
    ]) {
      const refT = practiceTime(800, 520, fx, fy, tx, ty);
      expect(practiceTime(390, 700, fx, fy, tx, ty)).toBeCloseTo(refT, 1);
      expect(practiceTime(1600, 900, fx, fy, tx, ty)).toBeCloseTo(refT, 1);
      expect(practiceTime(1600, 600, fx, fy, tx, ty)).toBeCloseTo(refT, 1);
    }
  });

  it('mid-dash shrink does not shorten the arrival time', () => {
    const runDash = (shrinkAtFrame) => {
      const engine = makeEngine(1600, 900);
      engine.setSelfPubkey(SELF);
      engine.startCoinPractice('2026-12-21', BASE_MS);
      const av = placeSelf(engine, 200, 450, BASE_MS);
      engine.handleAction(SELF, 'anchor', BASE_MS, {
        anchorTarget: { rx: 0.95, ry: 0.5 }
      });
      expect(av.state).toBe('coin_dash');
      let frame = 0;
      while (av.state === 'coin_dash' && frame < 400) {
        frame += 1;
        if (frame === shrinkAtFrame) engine.setStageSize(800, 450);
        engine.step(33, BASE_MS + frame * 33);
      }
      return { frames: frame, tally: engine.coinEvent.tally };
    };
    const steady = runDash(-1);
    const shrunk = runDash(8);
    expect(steady.frames).toBeGreaterThan(10);
    // 圧縮しても到達フレーム数はほぼ変わらない（固定速度なら半分近くになる）
    expect(shrunk.frames).toBeGreaterThanOrEqual(Math.floor(steady.frames * 0.8));
    expect(shrunk.frames).toBeLessThanOrEqual(Math.ceil(steady.frames * 1.25));
    // 拾えた数も大きくは増えない。ステージの固定パディング（上144px等）で
    // 境界の縮尺が短辺とずれる分だけ残る得があるため、上限を固定しておく。
    // 練習は40枚固定で1本のダッシュの拾い数が小さく、steady比の上限では
    // 離散的なばらつきに引っかかるため、総数の15%を許容幅にする
    expect(shrunk.tally).toBeLessThanOrEqual(
      steady.tally + Math.max(3, Math.ceil(COIN_PRACTICE_COINS * 0.15))
    );
    expect(shrunk.tally).toBeGreaterThanOrEqual(Math.floor(steady.tally * 0.6));
  });

  it('coin pickup radius scales with the short side without the drop clamp', () => {
    // 基準体型18では短辺520で42px。速度と同じ比例で上限・下限なし
    expect(getCoinPickupRadius(BODY_WIDTH_REFERENCE, 520)).toBe(DROP_PICKUP_RADIUS);
    expect(getCoinPickupRadius(BODY_WIDTH_REFERENCE, 1040)).toBe(DROP_PICKUP_RADIUS * 2);
    expect(getCoinPickupRadius(BODY_WIDTH_REFERENCE, 260)).toBe(Math.round(DROP_PICKUP_RADIUS / 2));
    // ドロップ用は従来どおり 0.6〜1.15 で頭打ち（コインだけ比例を貫く）
    expect(getDropPickupRadius(BODY_WIDTH_REFERENCE, 1040))
      .toBeLessThan(getCoinPickupRadius(BODY_WIDTH_REFERENCE, 1040));
    expect(getCoinPickupRadius(BODY_WIDTH_REFERENCE, 0)).toBe(DROP_PICKUP_RADIUS);
  });

  it('coin pickup radius widens on wide-aspect stages without nerfing narrow ones', () => {
    // 長辺を渡さない／基準比以下では従来どおり短辺比例のまま
    expect(getCoinPickupRadius(BODY_WIDTH_REFERENCE, 600, 700))
      .toBe(getCoinPickupRadius(BODY_WIDTH_REFERENCE, 600));
    // 横長（1600x600）では従来48pxより広がる（sqrt補正、上限1.4倍）
    const wide = getCoinPickupRadius(BODY_WIDTH_REFERENCE, 600, 1600);
    expect(wide).toBeGreaterThan(getCoinPickupRadius(BODY_WIDTH_REFERENCE, 600));
    expect(wide).toBeLessThanOrEqual(
      Math.ceil(getCoinPickupRadius(BODY_WIDTH_REFERENCE, 600) * 1.4)
    );
    // 極端な横長でも上限で止まる
    expect(getCoinPickupRadius(BODY_WIDTH_REFERENCE, 600, 6000))
      .toBe(Math.round(DROP_PICKUP_RADIUS * (600 / 520) * 1.4));
    // スマホ縦（400x676）は従来32pxを下回らない
    expect(getCoinPickupRadius(BODY_WIDTH_REFERENCE, 400, 676))
      .toBeGreaterThanOrEqual(getCoinPickupRadius(BODY_WIDTH_REFERENCE, 400));
  });

  it('practice pickup radii are proportional per axis (same relative corridor)', () => {
    // 練習: 相対座標で円になるよう軸ごとに比例（基準520pxで42px）
    const pc = getCoinPickupRadii(BODY_WIDTH_REFERENCE, 1600, 912, true);
    expect(pc.x).toBe(Math.round(DROP_PICKUP_RADIUS * 1600 / 520));
    expect(pc.y).toBe(Math.round(DROP_PICKUP_RADIUS * 912 / 520));
    // 練習は下限なしの純比例（小さいウィンドウでも相対比は同じ）
    const phone = getCoinPickupRadii(BODY_WIDTH_REFERENCE, 400, 676, true);
    expect(phone.x).toBe(Math.round(DROP_PICKUP_RADIUS * 400 / 520));
    expect(phone.y).toBe(Math.round(DROP_PICKUP_RADIUS * 676 / 520));
    // 極端に小さい範囲が直接渡されても 0 除算を防ぐため 1px を保つ
    expect(getCoinPickupRadii(BODY_WIDTH_REFERENCE, 1, 1, true, 1, 1)).toEqual({ x: 1, y: 1 });
    // シャワー（practice=false）は円のまま sqrt 補正だけ
    const shower = getCoinPickupRadii(BODY_WIDTH_REFERENCE, 1600, 912, false);
    expect(shower.x).toBe(shower.y);
    expect(shower.x).toBeLessThan(pc.x);
    expect(shower.x).toBeGreaterThanOrEqual(
      getCoinPickupRadius(BODY_WIDTH_REFERENCE, 912)
    );
  });

  it('practice-best signal shows a silent bubble on the sender avatar', () => {
    const sounds = [];
    const engine = makeEngine(800, 520, {
      onSound: (kind, pk) => sounds.push([kind, pk])
    });
    engine.setSelfPubkey(SELF);
    const accepted = engine.handleEvent({
      id: 'pb-1',
      pubkey: OTHER,
      kind: UROURO_ACTION_KIND,
      created_at: Math.floor(BASE_MS / 1000),
      content: '',
      tags: [['t', 'nokakoi-urouro'], ['action', 'practice-best'],
        ['tally', '23'], ['practice-date', '2026-12-21']]
    }, BASE_MS);
    expect(accepted).toBe(true);
    const av = engine.avatars.get(OTHER);
    expect(av.speech.reason).toBe('practice-best');
    expect(av.speech.practiceBestTally).toBe(23);
    expect(av.speech.visibleAt).toBe(BASE_MS);
    expect(av.speech.expiresAt).toBe(BASE_MS + 5_000);
    // 受動側では音を鳴らさない
    expect(sounds).toEqual([]);

    // 短時間に同じ以下の枚数が来ても吹き出しは差し替えない。増えたら最新に差し替える
    engine.handleEvent({
      id: 'pb-2', pubkey: OTHER, kind: UROURO_ACTION_KIND,
      created_at: Math.floor(BASE_MS / 1000), content: '',
      tags: [['t', 'nokakoi-urouro'], ['action', 'practice-best'], ['tally', '20']]
    }, BASE_MS + 1_000);
    expect(av.speech.practiceBestTally).toBe(23);
    engine.handleEvent({
      id: 'pb-3', pubkey: OTHER, kind: UROURO_ACTION_KIND,
      created_at: Math.floor(BASE_MS / 1000), content: '',
      tags: [['t', 'nokakoi-urouro'], ['action', 'practice-best'], ['tally', '31']]
    }, BASE_MS + 1_500);
    expect(av.speech.practiceBestTally).toBe(31);

    // 0枚・不正な tally は合図として受け付けない
    expect(engine.handleEvent({
      id: 'pb-4', pubkey: OTHER, kind: UROURO_ACTION_KIND,
      created_at: Math.floor(BASE_MS / 1000), content: '',
      tags: [['t', 'nokakoi-urouro'], ['action', 'practice-best'], ['tally', '0']]
    }, BASE_MS + 2_000)).toBe(false);
    expect(engine.handleEvent({
      id: 'pb-5', pubkey: OTHER, kind: UROURO_ACTION_KIND,
      created_at: Math.floor(BASE_MS / 1000), content: '',
      tags: [['t', 'nokakoi-urouro'], ['action', 'practice-best'], ['tally', 'abc']]
    }, BASE_MS + 2_000)).toBe(false);
  });

  it('practice-best bubble for self waits until the result display is gone', () => {
    const engine = makeEngine(800, 520);
    engine.setSelfPubkey(SELF);
    expect(engine.handleAction(SELF, 'practice-best', BASE_MS, {
      practiceBestTally: 12, practiceBestDate: '2026-12-21'
    })).toBe(true);
    const av = engine.avatars.get(SELF);
    expect(av.speech.reason).toBe('practice-best');
    expect(av.speech.visibleAt).toBe(BASE_MS + 4_600);
    expect(av.speech.expiresAt).toBe(BASE_MS + 4_600 + 5_000);
  });

  it('daily practice: refuses during a real event, restarts over a practice, reports practice result', () => {
    const ends = [];
    const engine = makeEngine(800, 520, { onCoinEventEnd: (r) => ends.push(r) });
    engine.setSelfPubkey(SELF);
    const schedule = nextSchedule(BASE_MS);
    engine.step(33, schedule.startMs + 100);
    expect(engine.coinEvent.practice).toBe(false);
    // 本番イベント中は練習を始めない
    expect(engine.startCoinPractice('2026-12-21', schedule.startMs + 200)).toBe(false);
    expect(engine.coinEvent.eventId).toBe(schedule.eventId);
    engine.step(33, schedule.endMs + 100);
    expect(ends).toHaveLength(1);
    expect(ends[0].practice).toBe(false);

    // 練習は始められて、途中で再開すると前の練習は結果として終わる
    expect(engine.startCoinPractice('2026-12-21', schedule.endMs + 200)).toBe(true);
    expect(engine.startCoinPractice('2026-12-21', schedule.endMs + 300)).toBe(true);
    expect(ends).toHaveLength(2);
    expect(ends[1].practice).toBe(true);
    expect(ends[1].practiceDate).toBe('2026-12-21');
    expect(ends[1].test).toBe(false);
    // 30秒で終わる
    engine.step(33, schedule.endMs + 300 + COIN_PRACTICE_DURATION_MS + 100);
    expect(ends).toHaveLength(3);
    expect(ends[2].practice).toBe(true);
    expect(engine.coinEvent).toBeNull();
  });

  it('pauses the event clock while the stage is squeezed and resumes after', () => {
    const engine = makeEngine();
    engine.startCoinEventForTest(BASE_MS, 40_000);
    engine.step(33, BASE_MS + 33);
    const remainingBefore = engine.getCoinEventState(BASE_MS + 33).remainingMs;
    engine.setStageSize(300, 300);
    for (let i = 1; i <= 10; i++) {
      engine.step(33, BASE_MS + 33 + i * 33);
    }
    const pausedState = engine.getCoinEventState(BASE_MS + 363);
    expect(pausedState.active).toBe(true);
    expect(pausedState.paused).toBe(true);
    expect(pausedState.anchor).toBeNull();
    // 止まっている間は残り時間がほぼ減らない
    expect(Math.abs(pausedState.remainingMs - remainingBefore)).toBeLessThan(80);
    engine.setStageSize(800, 520);
    engine.step(33, BASE_MS + 396);
    expect(engine.getCoinEventState(BASE_MS + 396).paused).toBe(false);
  });

  it('skips a scheduled event while the stage is squeezed', () => {
    const schedule = nextSchedule(BASE_MS);
    const engine = makeEngine(300, 300);
    engine.step(33, schedule.startMs + 100);
    expect(engine.getCoinEventState(schedule.startMs + 100).active).toBe(false);
    // 大きく戻せば、残り時間で参加できる（見送り確定にはしない）
    engine.setStageSize(800, 520);
    engine.step(33, schedule.startMs + 200);
    expect(engine.getCoinEventState(schedule.startMs + 200).active).toBe(true);
    // テスト開始も小さい間は始まらない
    const small = makeEngine(300, 300);
    expect(small.startCoinEventForTest(BASE_MS)).toBe(false);
  });

  it('finalizes once after a background gap and never replays stale events', () => {
    const ends = [];
    const engine = makeEngine(800, 520, { onCoinEventEnd: (r) => ends.push(r) });
    engine.startCoinEventForTest(BASE_MS, 10_000);
    engine.step(33, BASE_MS + 100);
    // 離れている間にイベントが終わった
    engine.step(33, BASE_MS + 60_000);
    expect(ends).toHaveLength(1);
    expect(engine.getCoinEventState(BASE_MS + 60_000).active).toBe(false);
    engine.step(33, BASE_MS + 61_000);
    expect(ends).toHaveLength(1);

    // 離れている間に始まって終わった予定イベントは始まらない
    const schedule = nextSchedule(BASE_MS);
    const starts2 = [];
    const engine2 = makeEngine(800, 520, { onCoinEventStart: (s) => starts2.push(s) });
    engine2.step(33, schedule.startMs - 60_000);
    engine2.step(33, schedule.endMs + 60_000);
    expect(starts2).toHaveLength(0);
    expect(engine2.getCoinEventState(schedule.endMs + 60_000).active).toBe(false);

    // 残りが短い途中参加は見送り、十分残っていれば参加できる
    const engine3 = makeEngine();
    engine3.step(33, schedule.startMs - 1_000);
    engine3.step(33, schedule.endMs - 5_000);
    expect(engine3.getCoinEventState(schedule.endMs - 5_000).active).toBe(false);
    const engine4 = makeEngine();
    engine4.step(33, schedule.startMs - 1_000);
    engine4.step(33, schedule.startMs + 6_000);
    expect(engine4.getCoinEventState(schedule.startMs + 6_000).active).toBe(true);
  });

  it('completes a dash that crosses the event end, without further pickups', () => {
    const ends = [];
    const engine = makeEngine(800, 520, { onCoinEventEnd: (r) => ends.push(r) });
    engine.setSelfPubkey(SELF);
    engine.startCoinEventForTest(BASE_MS, 5_000);
    const av = placeSelf(engine, 80, 300, BASE_MS);
    engine.handleAction(SELF, 'anchor', BASE_MS, { anchorTarget: { rx: 1, ry: 0.5 } });
    expect(av.state).toBe('coin_dash');
    // イベント終了を跨いでステップする（到着後は徘徊に戻るので最接近距離を見る）
    let minDist = Infinity;
    for (let i = 1; i <= 200; i++) {
      engine.step(33, BASE_MS + i * 33);
      minDist = Math.min(minDist, Math.hypot(av.x - av.dashX, av.y - av.dashY));
    }
    expect(ends).toHaveLength(1);
    expect(engine.coinEvent).toBeNull();
    // ダッシュは完走して目標に到達する
    expect(av.state).not.toBe('coin_dash');
    expect(minDist).toBeLessThan(15);
  });

  it('shows remote anchor dashes without consuming my coins', () => {
    const engine = makeEngine();
    engine.setSelfPubkey(SELF);
    engine.startCoinEventForTest(BASE_MS, 40_000);
    const state = engine.getCoinEventState(BASE_MS);
    const coin = engine.coinEvent.coins[0];
    const coinPx = state.coins[0];
    // 自分は全コインから十分離れた場所で静止、他人がコインを横切るダッシュをする
    let farthest = { x: 70, y: 160, d: -1 };
    for (const x of [70, 200, 400, 600, 730]) {
      for (const y of [160, 260, 360, 460]) {
        const d = Math.min(...state.coins.map(c => Math.hypot(c.x - x, c.y - (y - 24))));
        if (d > farthest.d) farthest = { x, y, d };
      }
    }
    expect(farthest.d).toBeGreaterThan(80);
    placeSelf(engine, farthest.x, farthest.y, BASE_MS);
    engine.handleAction(OTHER, 'jump', BASE_MS);
    const other = engine.avatars.get(OTHER);
    other.x = coinPx.x - 120;
    other.y = coinPx.y + 24;
    other._prevX = other.x;
    other._prevY = other.y;
    const accepted = engine.handleEvent({
      id: 'anchor-ev-1',
      pubkey: OTHER,
      kind: UROURO_ACTION_KIND,
      created_at: Math.floor(BASE_MS / 1000),
      content: '',
      tags: [['t', 'nokakoi-urouro'], ['action', 'anchor'],
        ['target', `${Math.min(1, coin.rx + 0.25)},${coin.ry}`],
        ['coin-event', state.eventId]]
    }, BASE_MS);
    expect(accepted).toBe(true);
    expect(other.state).toBe('coin_dash');
    for (let i = 1; i <= 60; i++) {
      engine.step(33, BASE_MS + i * 33);
    }
    expect(other.state).not.toBe('coin_dash');
    expect(coin.taken).toBe(false);
    expect(engine.coinEvent.tally).toBe(0);
  });

  it('keeps the run cooldown trap: anchor dash is its own action', () => {
    expect(UROURO_ACTIONS.run.cooldownMs).toBe(10_000);
    expect(UROURO_ACTIONS.anchor.cooldownMs).toBeLessThan(UROURO_ACTIONS.run.cooldownMs);
    const engine = makeEngine();
    engine.setSelfPubkey(SELF);
    const av = placeSelf(engine, 200, 300, BASE_MS);
    engine.handleAction(SELF, 'run', BASE_MS);
    // 走り回るの直後でもアンカー移動は始まる（クールダウンはアクション別）
    engine.handleAction(SELF, 'anchor', BASE_MS + 100, { anchorTarget: { rx: 0.9, ry: 0.5 } });
    expect(av.state).toBe('coin_dash');
  });

  it('spawns the avatar on its first anchor action', () => {
    const engine = makeEngine();
    expect(engine.avatars.has(OTHER)).toBe(false);
    engine.handleAction(OTHER, 'anchor', BASE_MS, { anchorTarget: { rx: 0.9, ry: 0.5 } });
    const av = engine.avatars.get(OTHER);
    expect(av).toBeTruthy();
    expect(av.state).toBe('coin_dash');
    // 目標が読めないアンカーはダッシュしない
    engine.handleAction(OTHER, 'anchor', BASE_MS + 100, {});
    expect(av.state).toBe('coin_dash');
  });

  // テスト環境（localhost）は本番起源。kind:20778 が相手環境（ベータ）になる
  describe('cross-environment actions', () => {
    const BASE_SEC = Math.floor(BASE_MS / 1000);
    const pkBeta = 'e'.repeat(64);
    const pkProd = 'f'.repeat(64);
    let seq = 0;
    const actionEv = (pubkey, kind, action, atMs = BASE_MS, extraTags = []) => {
      seq += 1;
      return {
        id: `cross-${seq}`,
        pubkey,
        kind,
        created_at: Math.floor(atMs / 1000),
        content: '',
        tags: [['t', kind === 20778 ? 'nokakoi-urouro-beta' : 'nokakoi-urouro'], ['action', action], ...extraTags]
      };
    };
    const makeCrossEngine = (options = {}) => new UrouroEngine({
      width: 900, height: 600, now: BASE_MS, random: makeDeterministicRandom(), ...options
    });

    it('classifies origin by kind and attaches it to the rendered action', () => {
      expect(UROURO_ACTION_KINDS).toEqual([20777, 20778]);
      const engine = makeCrossEngine();
      expect(engine.handleEvent(actionEv(pkBeta, 20778, 'wave'), BASE_MS)).toBe(true);
      const avBeta = engine.avatars.get(pkBeta);
      expect(avBeta.action.type).toBe('wave');
      expect(avBeta.action.origin).toBe('beta');
      expect(avBeta.action.cross).toBe(true);
      expect(avBeta.lastActionOrigin).toBe('beta');
      expect(avBeta.crossSummoned).toBe(true);
      // 人数勘定の記録はクロスでも付く（「今アクションしてる人」）
      expect(avBeta.lastSentActionAt).toBe(BASE_MS);

      expect(engine.handleEvent(actionEv(pkProd, 20777, 'wave'), BASE_MS)).toBe(true);
      const avProd = engine.avatars.get(pkProd);
      expect(avProd.action.origin).toBe('production');
      expect(avProd.action.cross).toBe(false);
      expect(avProd.crossSummoned).toBe(false);
      expect(betaMarkActive(avProd, BASE_MS)).toBe(false);
    });

    it('beta mark appears, dims on production actions, refreshes, and expires', () => {
      const engine = makeCrossEngine();
      engine.handleEvent(actionEv(pkBeta, 20778, 'jump'), BASE_MS);
      const av = engine.avatars.get(pkBeta);
      expect(av.betaMarkUntil).toBe(BASE_MS + BETA_MARK_TTL_MS);
      expect(betaMarkActive(av, BASE_MS)).toBe(true);
      // ベータ合図が直近なら濃いまま
      expect(betaMarkDimmed(av, BASE_MS)).toBe(false);

      // 本番合図では消えずに薄くなる（2窓の人が「ベータにもいる」とほんのり読める）
      engine.handleEvent(actionEv(pkBeta, 20777, 'jump', BASE_MS + 10_000), BASE_MS + 10_000);
      expect(av.betaMarkUntil).toBe(BASE_MS + BETA_MARK_TTL_MS);
      expect(av.lastActionOrigin).toBe('production');
      expect(betaMarkActive(av, BASE_MS + 10_000)).toBe(true);
      expect(betaMarkDimmed(av, BASE_MS + 10_000)).toBe(true);
      // 薄い状態でも期限は最後のベータ合図から30秒で切れる
      expect(betaMarkDimmed(av, BASE_MS + BETA_MARK_TTL_MS - 1)).toBe(true);
      expect(betaMarkActive(av, BASE_MS + BETA_MARK_TTL_MS)).toBe(false);
      expect(betaMarkDimmed(av, BASE_MS + BETA_MARK_TTL_MS)).toBe(false);

      // ベータ合図で濃さが戻り、期限も延びる
      engine.handleEvent(actionEv(pkBeta, 20778, 'jump', BASE_MS + 20_000), BASE_MS + 20_000);
      expect(av.betaMarkUntil).toBe(BASE_MS + 20_000 + BETA_MARK_TTL_MS);
      expect(betaMarkDimmed(av, BASE_MS + 20_000)).toBe(false);

      // 期限を過ぎたら消え、次のベータ合図でまた出る
      expect(betaMarkActive(av, BASE_MS + 20_000 + BETA_MARK_TTL_MS)).toBe(false);
      engine.handleEvent(actionEv(pkBeta, 20778, 'jump', BASE_MS + 200_000), BASE_MS + 200_000);
      expect(betaMarkActive(av, BASE_MS + 200_000)).toBe(true);
      expect(betaMarkDimmed(av, BASE_MS + 200_000)).toBe(false);
    });

    it('beta mark dim opacity is a subtle but visible level', () => {
      expect(BETA_MARK_DIM_OPACITY).toBeGreaterThanOrEqual(0.35);
      expect(BETA_MARK_DIM_OPACITY).toBeLessThanOrEqual(0.45);
    });

    it('beta mark ttl is 30 seconds from the last beta signal', () => {
      expect(BETA_MARK_TTL_MS).toBe(30_000);
    });

    it('rejects foreign t tags and stale cross actions without resurrecting the mark', () => {
      const engine = makeCrossEngine();
      // よその t タグの 20778 は受け付けない
      expect(engine.handleEvent({
        id: 'cross-foreign-t', pubkey: pkBeta, kind: 20778, created_at: BASE_SEC,
        content: '', tags: [['t', 'someone-else'], ['action', 'wave']]
      }, BASE_MS)).toBe(false);
      expect(engine.avatars.has(pkBeta)).toBe(false);
      // t タグなしは従来どおり受け付ける
      expect(engine.handleEvent({
        id: 'cross-no-t', pubkey: pkBeta, kind: 20778, created_at: BASE_SEC,
        content: '', tags: [['action', 'wave']]
      }, BASE_MS)).toBe(true);
      const av = engine.avatars.get(pkBeta);
      expect(betaMarkActive(av, BASE_MS)).toBe(true);

      // 滞留した古いクロス合図は再生されず、期限切れのマークも蘇らない
      expect(engine.handleEvent(actionEv(pkBeta, 20778, 'dance', BASE_MS), BASE_MS + 200_000)).toBe(false);
      expect(av.action?.type).not.toBe('dance');
      expect(betaMarkActive(av, BASE_MS + 200_000)).toBe(false);
    });

    it('does not summon cross avatars while in background mode', () => {
      const engine = makeCrossEngine();
      engine.setBackgroundMode(true);
      expect(engine.handleEvent(actionEv(pkBeta, 20778, 'wave'), BASE_MS)).toBe(true);
      expect(engine.avatars.has(pkBeta)).toBe(false);
      engine.setBackgroundMode(false);
      expect(engine.handleEvent(actionEv(pkBeta, 20778, 'wave', BASE_MS + 1000), BASE_MS + 1000)).toBe(true);
      expect(engine.avatars.has(pkBeta)).toBe(true);
    });

    it('delivers sumo signals to onRemoteSumo in background mode without spawning avatars', () => {
      const calls = [];
      const engine = makeCrossEngine({
        onRemoteSumo: (pk, sig, target) => calls.push([pk, sig, target])
      });
      engine.setBackgroundMode(true);
      engine.handleAction(pkProd, 'sumo', BASE_MS, {
        origin: 'production',
        sumoSignal: 'probe',
        sumoTarget: ''
      });
      expect(engine.avatars.has(pkProd)).toBe(false);
      expect(calls).toEqual([[pkProd, 'probe', '']]);
    });

    it('accepts sumo actions with up to 60s clock skew while keeping other actions at 10s', () => {
      const calls = [];
      const engine = makeCrossEngine({
        onRemoteSumo: (pk, sig, target) => calls.push([pk, sig, target])
      });
      const skewEv = (id, action, deltaSec, extraTags = []) => ({
        id,
        pubkey: pkProd,
        kind: 20777,
        created_at: BASE_SEC - deltaSec,
        content: '',
        tags: [['t', 'nokakoi-urouro'], ['action', action], ...extraTags]
      });

      // 通常アクションは30秒前なら従来どおり弾く
      expect(engine.handleEvent(skewEv('dance-30s', 'dance', 30), BASE_MS)).toBe(false);
      // sumo は30秒前（かつ startedAtSec より30秒前）でも受け付ける
      expect(engine.handleEvent(skewEv('sumo-30s', 'sumo', 30, [['sumo', 'join:cab1:abc:user']]), BASE_MS)).toBe(true);
      // 65秒前は sumo でも弾く
      expect(engine.handleEvent(skewEv('sumo-65s', 'sumo', 65, [['sumo', 'join:cab1:abc:old']]), BASE_MS)).toBe(false);
      expect(calls).toEqual([[pkProd, 'join:cab1:abc:user', '']]);
    });

    it('accepts RFC3986 punctuation characters in sumo signal names', () => {
      const calls = [];
      const engine = makeCrossEngine({
        onRemoteSumo: (pk, sig, target) => calls.push([pk, sig, target])
      });
      const rawSig = "join:cab1:abc:user.name(1)!~*'";
      expect(engine.handleEvent({
        id: 'sumo-rfc3986',
        pubkey: pkProd,
        kind: 20777,
        created_at: BASE_SEC,
        content: '',
        tags: [['t', 'nokakoi-urouro'], ['action', 'sumo'], ['sumo', rawSig]]
      }, BASE_MS)).toBe(true);
      expect(calls).toEqual([[pkProd, rawSig, '']]);
    });

    it('keeps jukebox, achievement notices and equipment env-local', () => {
      const jukeboxCalls = [];
      const achievementCalls = [];
      const engine = makeCrossEngine({
        onRemoteJukebox: (pk, naddr) => jukeboxCalls.push([pk, naddr]),
        onRemoteAchievement: (pk, id) => achievementCalls.push([pk, id])
      });
      const validNaddr = 'naddr1' + 'q'.repeat(60);
      engine.handleEvent(actionEv(pkBeta, 20778, 'jukebox', BASE_MS, [['naddr', validNaddr]]), BASE_MS);
      expect(jukeboxCalls).toEqual([]);
      expect(engine.avatars.get(pkBeta).action.type).toBe('jukebox');
      engine.handleEvent(actionEv(pkProd, 20777, 'jukebox', BASE_MS, [['naddr', validNaddr]]), BASE_MS);
      expect(jukeboxCalls).toEqual([[pkProd, validNaddr]]);

      engine.handleEvent(actionEv(pkBeta, 20778, 'achievement', BASE_MS, [['achievement', 'wave-chain']]), BASE_MS);
      expect(achievementCalls).toEqual([]);
      engine.handleEvent(actionEv(pkProd, 20777, 'achievement', BASE_MS, [['achievement', 'wave-chain']]), BASE_MS);
      expect(achievementCalls).toEqual([[pkProd, 'wave-chain']]);

      // 相手環境の装備合図ではこちらの装備表示を上書きしない
      engine.setAvatarEquipment(pkBeta, { head: 'cap' });
      engine.handleEvent(actionEv(pkBeta, 20778, 'equip', BASE_MS, [['head', 'crown']]), BASE_MS);
      expect(engine.avatars.get(pkBeta).equipment.head).toBe('cap');
      engine.handleEvent(actionEv(pkBeta, 20777, 'equip', BASE_MS, [['head', 'crown']]), BASE_MS);
      expect(engine.avatars.get(pkBeta).equipment.head).toBe('crown');
    });

    it('cross high-five renders the actor only: no pairing, no stay extension', () => {
      const engine = makeCrossEngine();
      engine.handleEvent(actionEv(pkProd, 20777, 'wave'), BASE_MS);
      const target = engine.avatars.get(pkProd);
      const targetActiveAt = target.lastActiveAt;
      // 近くに置いても組まない
      engine.handleEvent(actionEv(pkBeta, 20778, 'wave'), BASE_MS);
      const actor = engine.avatars.get(pkBeta);
      actor.x = target.x + 20;
      actor.y = target.y;
      engine.handleEvent(actionEv(pkBeta, 20778, 'highfive', BASE_MS + 1000, [['p', pkProd]]), BASE_MS + 1000);
      expect(actor.action.type).toBe('highfive');
      expect(target.action?.type).not.toBe('highfive');
      expect(target.lastActiveAt).toBe(targetActiveAt);
      // 遠くても歩いて近寄らない
      actor.x = target.x + 400;
      engine.handleEvent(actionEv(pkBeta, 20778, 'highfive', BASE_MS + 2000, [['p', pkProd]]), BASE_MS + 2000);
      expect(actor.state).not.toBe('approach_highfive');
      // 自環境のハイタッチは従来どおり近寄って成立する
      engine.handleEvent(actionEv(pkProd, 20777, 'highfive', BASE_MS + 3000, [['p', pkBeta]]), BASE_MS + 3000);
      expect(target.state).toBe('approach_highfive');
    });

    it('cross wave and dance do not join the wave chain or spread', () => {
      const chainCalls = [];
      const spreadCalls = [];
      const engine = makeCrossEngine({
        onWaveChain: (pks) => chainCalls.push(pks),
        onDanceSpread: (pk, count) => spreadCalls.push([pk, count])
      });
      engine.handleEvent(actionEv(pkProd, 20777, 'wave'), BASE_MS);
      const avProd = engine.avatars.get(pkProd);
      const prodWaveAt = avProd.action.startedAt;
      engine.handleEvent(actionEv(pkBeta, 20778, 'wave', BASE_MS + 1000), BASE_MS + 1000);
      expect(chainCalls).toEqual([]);
      expect(avProd.action.startedAt).toBe(prodWaveAt);
      // 自環境の手振りは連鎖する
      const pkProd2 = 'a'.repeat(64);
      engine.handleEvent(actionEv(pkProd2, 20777, 'wave', BASE_MS + 2000), BASE_MS + 2000);
      expect(chainCalls.length).toBe(1);
      expect(chainCalls[0]).not.toContain(pkBeta);

      // クロスダンスは近くの人に伝播しない
      const avBeta = engine.avatars.get(pkBeta);
      avBeta.x = avProd.x + 40;
      avBeta.y = avProd.y;
      avProd.pendingDanceAt = 0;
      engine.handleEvent(actionEv(pkBeta, 20778, 'dance', BASE_MS + 3000), BASE_MS + 3000);
      expect(avBeta.action.type).toBe('dance');
      expect(avProd.pendingDanceAt).toBe(0);
      expect(spreadCalls).toEqual([]);
      engine.handleEvent(actionEv(pkBeta, 20777, 'dance', BASE_MS + 4000), BASE_MS + 4000);
      expect(avProd.pendingDanceAt).toBeGreaterThan(BASE_MS + 4000);
    });

    it('cross anchor dash and practice-best bubble render like local ones', () => {
      const engine = makeCrossEngine();
      engine.handleEvent(actionEv(pkBeta, 20778, 'anchor', BASE_MS, [['target', '0.8,0.6']]), BASE_MS);
      const av = engine.avatars.get(pkBeta);
      expect(av.state).toBe('coin_dash');
      expect(av.action.cross).toBe(true);

      engine.handleEvent(actionEv(pkBeta, 20778, 'practice-best', BASE_MS + 1000, [['tally', '7']]), BASE_MS + 1000);
      expect(av.speech?.reason).toBe('practice-best');
      expect(av.speech?.practiceBestTally).toBe(7);
    });

    it('cross snowball flies when snowing', () => {
      const engine = makeCrossEngine();
      engine.setDropContext({ season: 'snow', falling: true });
      engine.handleEvent(actionEv(pkProd, 20777, 'wave'), BASE_MS);
      engine.handleEvent(actionEv(pkBeta, 20778, 'snowball', BASE_MS, [['dir', '1,0'], ['dist', '200'], ['p', pkProd]]), BASE_MS);
      expect(engine.snowballs.length).toBe(1);
      expect(engine.snowballs[0].fromPubkey).toBe(pkBeta);
      expect(engine.snowballs[0].targetPubkey).toBe(pkProd);
    });

    it('cross omikuji shows the deterministic result bubble in season', () => {
      // 2026-12-27 12:00 JST（正月期間）
      const NY_MS = Date.UTC(2026, 11, 27, 3, 0, 0);
      const engine = new UrouroEngine({ width: 900, height: 600, now: NY_MS, random: makeDeterministicRandom() });
      expect(engine.handleEvent(actionEv(pkBeta, 20778, 'omikuji', NY_MS), NY_MS)).toBe(true);
      const av = engine.avatars.get(pkBeta);
      expect(av.speech?.reason).toBe('omikuji');
      expect(av.speech?.omikujiResult).toBeTruthy();
    });

    it('cross summon respects the stage cap', () => {
      const engine = makeCrossEngine({ maxAvatars: 2 });
      engine.handleEvent(actionEv('1'.repeat(64), 20777, 'wave'), BASE_MS);
      engine.handleEvent(actionEv('2'.repeat(64), 20777, 'wave'), BASE_MS);
      expect(engine.avatars.size).toBe(2);
      engine.handleEvent(actionEv(pkBeta, 20778, 'wave', BASE_MS + 1000), BASE_MS + 1000);
      const avBeta = engine.avatars.get(pkBeta);
      expect(avBeta).toBeTruthy();
      expect(avBeta.state).not.toBe('leaving');
      const active = [...engine.avatars.values()].filter(av => av.state !== 'leaving');
      expect(active.length).toBeLessThanOrEqual(2);
    });

    it('beta mark survives a leave-and-return within its TTL, but not past it', () => {
      const engine = makeCrossEngine();
      engine.handleEvent(actionEv(pkBeta, 20778, 'wave'), BASE_MS);
      // 本番合図で薄い状態にしてから退場する
      engine.handleEvent(actionEv(pkBeta, 20777, 'jump', BASE_MS + 5_000), BASE_MS + 5_000);
      const av = engine.avatars.get(pkBeta);
      expect(betaMarkDimmed(av, BASE_MS + 5_000)).toBe(true);
      engine._rememberDeparted(av, BASE_MS + 10_000);
      engine.avatars.delete(pkBeta);
      // 期限内に投稿で戻るとマークも薄い状態も引き継がれる
      engine.handleEvent({ id: 'cross-return-post', pubkey: pkBeta, kind: 1, created_at: BASE_SEC + 20, content: 'ただいま', tags: [] }, BASE_MS + 20_000);
      const returned = engine.avatars.get(pkBeta);
      expect(returned).toBeTruthy();
      expect(betaMarkActive(returned, BASE_MS + 20_000)).toBe(true);
      expect(betaMarkDimmed(returned, BASE_MS + 20_000)).toBe(true);
      // 投稿で戻ったのでクロス召喚扱いではなくなる
      expect(returned.crossSummoned).toBe(false);
      // ベータ合図が来れば濃さが戻る
      engine.handleEvent(actionEv(pkBeta, 20778, 'wave', BASE_MS + 25_000), BASE_MS + 25_000);
      expect(betaMarkDimmed(returned, BASE_MS + 25_000)).toBe(false);

      // 期限を過ぎてから戻るとマークは付かない
      engine._rememberDeparted(returned, BASE_MS + 30_000);
      engine.avatars.delete(pkBeta);
      engine.handleEvent({ id: 'cross-return-post-2', pubkey: pkBeta, kind: 1, created_at: BASE_SEC + 200, content: 'ただいま', tags: [] }, BASE_MS + 200_000);
      expect(betaMarkActive(engine.avatars.get(pkBeta), BASE_MS + 200_000)).toBe(false);
    });

    it('cross-only presence does not spawn drops until same-env presence arrives', () => {
      const engine = makeCrossEngine();
      engine.handleEvent(actionEv(pkBeta, 20778, 'wave'), BASE_MS);
      engine.step(16, BASE_MS + 31_000);
      expect(engine.drops.length).toBe(0);
      // 投稿（両環境共通の在場）が来たらドロップ勘定に入る
      engine.handleEvent({ id: 'cross-drop-post', pubkey: pkBeta, kind: 1, created_at: BASE_SEC + 32, content: 'やあ', tags: [] }, BASE_MS + 32_000);
      expect(engine.avatars.get(pkBeta).crossSummoned).toBe(false);
      engine._nextDropAt = BASE_MS + 33_000;
      engine.step(16, BASE_MS + 33_000);
      expect(engine.drops.length).toBe(1);
    });

    it('cross-summoned avatars do not count as bumps against self', () => {
      const bumps = [];
      const engine = makeCrossEngine({ onBump: (pk) => bumps.push(pk) });
      const pkSelf = 'a'.repeat(64);
      engine.setSelfPubkey(pkSelf);
      engine.handleAction(pkSelf, 'wave', BASE_MS);
      engine.handleEvent(actionEv(pkBeta, 20778, 'wave'), BASE_MS);
      const self = engine.avatars.get(pkSelf);
      const avBeta = engine.avatars.get(pkBeta);
      avBeta.x = self.x + 10;
      avBeta.y = self.y;
      engine.step(16, BASE_MS + 1000);
      expect(bumps).toEqual([]);
      avBeta.crossSummoned = false;
      engine.step(16, BASE_MS + 2000);
      expect(bumps).toEqual([pkBeta]);
    });
  });

  it('re-aims a leaving avatar outside the stage when the stage expands', () => {
    const baseSec = Math.floor(BASE_MS / 1000);
    const engine = new UrouroEngine({ width: 400, height: 300, now: BASE_MS, random: makeDeterministicRandom() });
    const pk = 'f'.repeat(64);
    engine.handleEvent({ id: 'leave-resize', pubkey: pk, kind: 1, created_at: baseSec, content: 'ばいばい', tags: [] }, BASE_MS);
    const av = engine.avatars.get(pk);
    av.x = 390;
    av.y = 150;
    engine._startLeaving(av);
    expect(av.state).toBe('leaving');
    expect(av.targetX).toBeGreaterThan(400);

    // ステージ幅が拡大され、元の targetX がステージ内側に入るケース
    // (390, 150) は 860×600 では上端がいちばん近いので上端外へ向き直る
    engine.setStageSize(860, 600);
    const outsideExpandedStage = av.targetX < 0 || av.targetX > 860 || av.targetY < 0 || av.targetY > 600;
    expect(outsideExpandedStage).toBe(true);

    // 十分にステップを進めると退場完了して avatars から削除される
    let now = BASE_MS;
    for (let i = 0; i < 400 && engine.avatars.has(pk); i++) {
      now += 50;
      engine.step(50, now);
    }
    expect(engine.avatars.has(pk)).toBe(false);
  });
});
