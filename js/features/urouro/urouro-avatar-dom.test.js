// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  UrouroRenderer,
  writeStyleCached,
  writeAttrCached,
  buildArmPathD,
  isCrowdedPlaza,
  footprintCapFor,
  orbiterRenderLimitFor,
  skyParticleVisibleCount,
  frameIntervalMsFor,
  armUpdateStrideFor,
  truncatePlazaName,
  UROURO_CROWD_THRESHOLD
} from './urouro-avatar-dom.js';

const PALETTE = {
  bodyStroke: '#123456',
  bodyHighlight: '#abcdef',
  bodyBg: '#fedcba'
};

function makeAvatar(pubkey, overrides = {}) {
  return {
    pubkey,
    x: 200,
    y: 300,
    vx: 0,
    vy: 0,
    facing: 1,
    enterProgress: 1,
    opacity: 1,
    speech: null,
    walkPhase: 0,
    hopTimer: 0,
    action: null,
    touchedUntil: 0,
    equipment: {},
    bodyWidth: 18,
    orbiters: [],
    orbitSpin: 0,
    eating: null,
    palette: PALETTE,
    ...overrides
  };
}

function makeEngine(avatars) {
  return {
    avatars: new Map(avatars.map(av => [av.pubkey, av])),
    projectiles: [],
    pops: [],
    drops: [],
    bonfires: [],
    snowballs: [],
    width: 860,
    height: 600
  };
}

describe('writeStyleCached / writeAttrCached', () => {
  it('writes only when the value changes', () => {
    const el = document.createElement('div');
    expect(writeStyleCached(el, 'transform', 'translate3d(1px, 2px, 0)')).toBe(true);
    expect(el.style.transform).toBe('translate3d(1px, 2px, 0)');
    expect(writeStyleCached(el, 'transform', 'translate3d(1px, 2px, 0)')).toBe(false);
    expect(writeStyleCached(el, 'transform', 'translate3d(3px, 2px, 0)')).toBe(true);
    // 別のプロパティは独立に判定する
    expect(writeStyleCached(el, 'opacity', '1')).toBe(true);
    expect(writeStyleCached(el, 'opacity', '1')).toBe(false);
  });

  it('supports custom properties', () => {
    const el = document.createElement('div');
    expect(writeStyleCached(el, '--urouro-touch', '0.500')).toBe(true);
    expect(el.style.getPropertyValue('--urouro-touch')).toBe('0.500');
    expect(writeStyleCached(el, '--urouro-touch', '0.500')).toBe(false);
  });

  it('caches attributes per element', () => {
    const el = document.createElement('div');
    const spy = vi.spyOn(el, 'setAttribute');
    expect(writeAttrCached(el, 'transform', 'translate(0 0.00)')).toBe(true);
    expect(writeAttrCached(el, 'transform', 'translate(0 0.00)')).toBe(false);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(writeAttrCached(el, 'transform', 'translate(0 -1.50)')).toBe(true);
    expect(spy).toHaveBeenCalledTimes(2);
  });
});

describe('buildArmPathD quantization', () => {
  it('returns the same path for changes inside the quantum', () => {
    const base = buildArmPathD(10, 30, 18, 1.0, 2.0);
    // 角度0.2°・長さ0.1・波0.05・位相0.05 の変化は量子化で吸収される
    expect(buildArmPathD(10, 30.2, 18.1, 1.05, 2.05)).toBe(base);
    expect(buildArmPathD(10, 29.8, 17.9, 0.95, 1.95)).toBe(base);
  });

  it('returns a different path for larger changes', () => {
    const base = buildArmPathD(10, 30, 18, 1.0, 2.0);
    expect(buildArmPathD(10, 36, 18, 1.0, 2.0)).not.toBe(base);
    expect(buildArmPathD(10, 30, 22, 1.0, 2.0)).not.toBe(base);
    expect(buildArmPathD(10, 30, 18, 2.5, 2.0)).not.toBe(base);
  });
});

describe('truncatePlazaName', () => {
  const tags = [['emoji', 'betamyu', 'https://example.com/plush.png']];

  it('counts a known shortcode as one emoji (width 2) instead of cutting it', () => {
    expect(truncatePlazaName('べったん:betamyu:', tags)).toBe('べったん:betamyu:');
    expect(truncatePlazaName('べったん:betamyu:べったんべったん', tags)).toBe('べったん:betamyu:べった...');
  });

  it('falls back to plain truncation without emoji tags', () => {
    expect(truncatePlazaName('べったん:betamyu:', [])).toBe('べったん:betamyu...');
    expect(truncatePlazaName('short', tags)).toBe('short');
  });

  it('counts unknown shortcodes as literal text', () => {
    expect(truncatePlazaName('べったん:nope:', tags)).toBe('べったん:nope:');
  });
});

describe('crowd caps', () => {
  it('switches at the crowd threshold', () => {
    expect(isCrowdedPlaza(UROURO_CROWD_THRESHOLD - 1)).toBe(false);
    expect(isCrowdedPlaza(UROURO_CROWD_THRESHOLD)).toBe(true);
    expect(footprintCapFor(15)).toBe(120);
    expect(footprintCapFor(16)).toBe(60);
    expect(orbiterRenderLimitFor(15)).toBe(6);
    expect(orbiterRenderLimitFor(22)).toBe(3);
  });

  it('thins sky particles when crowded', () => {
    expect(skyParticleVisibleCount('snow', false)).toBe(20);
    expect(skyParticleVisibleCount('snow', true)).toBe(12);
    expect(skyParticleVisibleCount('rain', false)).toBe(28);
    expect(skyParticleVisibleCount('rain', true)).toBe(16);
  });

  it('drops to 20fps when crowded', () => {
    expect(frameIntervalMsFor(0)).toBe(33);
    expect(frameIntervalMsFor(UROURO_CROWD_THRESHOLD)).toBe(33);
    expect(frameIntervalMsFor(30)).toBe(33);
    // 腕の間引きは常時3フレームに1回（実機確認で味があると好評）
    expect(armUpdateStrideFor(1)).toBe(3);
    expect(armUpdateStrideFor(9, 14)).toBe(3);
    expect(armUpdateStrideFor(30)).toBe(3);
  });
});

describe('UrouroRenderer write skipping', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-14T21:00:00+09:00'));
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  function makeRenderer() {
    const stage = document.createElement('div');
    document.body.appendChild(stage);
    return new UrouroRenderer(stage, {
      resolveProfile: () => ({ name: 'tester', picture: '' })
    });
  }

  it('does not rewrite arm paths or foot transforms for a standing avatar', () => {
    const renderer = makeRenderer();
    const av = makeAvatar('a'.repeat(64));
    const engine = makeEngine([av]);
    renderer.sync(engine);
    const entry = renderer.avatarEntries.get(av.pubkey);
    const armSpies = [
      vi.spyOn(entry.bodyParts.armLParts.outline, 'setAttribute'),
      vi.spyOn(entry.bodyParts.armLParts.inner, 'setAttribute'),
      vi.spyOn(entry.bodyParts.armRParts.outline, 'setAttribute'),
      vi.spyOn(entry.bodyParts.armRParts.inner, 'setAttribute'),
      vi.spyOn(entry.bodyParts.footL, 'setAttribute'),
      vi.spyOn(entry.bodyParts.footR, 'setAttribute')
    ];
    // 同じ時刻・同じ状態で再同期しても書き込みが起きない
    renderer.sync(engine);
    for (const spy of armSpies) expect(spy).not.toHaveBeenCalled();
  });

  it('skips arm path writes across nearby frames while idle', () => {
    const renderer = makeRenderer();
    const av = makeAvatar('b'.repeat(64));
    const engine = makeEngine([av]);
    renderer.sync(engine);
    const entry = renderer.avatarEntries.get(av.pubkey);
    // 腕を伸ばす待機パターンの間は実際に動くので、静かな時間帯まで進める
    const base = Date.parse('2026-12-14T21:00:00+09:00');
    let quietAt = base;
    for (let step = 0; step < 40; step++) {
      vi.setSystemTime(new Date(base + step * 500));
      renderer.sync(engine);
      if (entry.idleStretchL === 1 && entry.idleStretchR === 1) {
        quietAt = base + step * 500;
        break;
      }
    }
    const spy = vi.spyOn(entry.bodyParts.armLParts.outline, 'setAttribute');
    // 33ms後のフレーム: 待機ゆらゆらは量子化で吸収され、たいてい書き込みなし
    vi.setSystemTime(new Date(quietAt + 33));
    renderer.sync(engine);
    const writesAfterOneFrame = spy.mock.calls.length;
    // 1秒（30フレーム）進めても、毎フレーム書くよりは確実に少ない
    for (let i = 2; i <= 30; i++) {
      vi.setSystemTime(new Date(quietAt + i * 33));
      renderer.sync(engine);
    }
    expect(spy.mock.calls.length).toBeLessThan(30);
    expect(writesAfterOneFrame).toBeLessThanOrEqual(1);
  });

  it('shows the beta chip only while the beta mark is active, fading at the end', () => {
    const renderer = makeRenderer();
    const now = Date.now();
    const av = makeAvatar('e'.repeat(64), { betaMarkUntil: now + 60_000 });
    const engine = makeEngine([av]);
    renderer.sync(engine);
    const entry = renderer.avatarEntries.get(av.pubkey);
    expect(entry.betaChipEl.hidden).toBe(false);
    expect(entry.betaChipEl.style.opacity).toBe('1');
    // 名前の textContent はチップで汚れない（グリフは CSS 側）
    expect(entry.nameEl.textContent).toBe('tester');
    // チップは名前テキストの後ろに付く（名前の左端を動かさない配置）
    expect(entry.nameEl.children[0]).toBe(entry.nameTextEl);
    expect(entry.nameEl.children[1]).toBe(entry.betaChipEl);
    // 期限直前は薄くなる
    av.betaMarkUntil = Date.now() + 1_000;
    renderer.sync(engine);
    expect(entry.betaChipEl.hidden).toBe(false);
    expect(Number(entry.betaChipEl.style.opacity)).toBeLessThan(1);
    expect(Number(entry.betaChipEl.style.opacity)).toBeGreaterThan(0);
    // 期限切れで消える
    av.betaMarkUntil = Date.now() - 1;
    renderer.sync(engine);
    expect(entry.betaChipEl.hidden).toBe(true);
    // マークなしのアバターには出ない
    const plain = makeAvatar('f'.repeat(64));
    renderer.sync(makeEngine([plain]));
    expect(renderer.avatarEntries.get(plain.pubkey).betaChipEl.hidden).toBe(true);
  });

  it('shows sumo status under the name only for fighters and queue', () => {
    const renderer = makeRenderer();
    const a = makeAvatar('a'.repeat(64));
    const b = makeAvatar('b'.repeat(64));
    const c = makeAvatar('c'.repeat(64));
    const engine = makeEngine([a, b, c]);
    renderer.setSumoStatus(new Map([[a.pubkey, 'fighting'], [b.pubkey, 'waiting']]));
    renderer.sync(engine);
    const ea = renderer.avatarEntries.get(a.pubkey);
    const eb = renderer.avatarEntries.get(b.pubkey);
    const ec = renderer.avatarEntries.get(c.pubkey);
    expect(ea.sumoStatusEl.hidden).toBe(false);
    expect(ea.sumoStatusEl.textContent).toContain('うろずもう');
    expect(eb.sumoStatusEl.hidden).toBe(false);
    expect(eb.sumoStatusEl.classList.contains('is-waiting')).toBe(true);
    expect(ec.sumoStatusEl.hidden).toBe(true);
    expect(ec.sumoStatusEl.textContent).toBe('');
    // 終わったら消える
    renderer.setSumoStatus(new Map());
    renderer.sync(engine);
    expect(ea.sumoStatusEl.hidden).toBe(true);
    expect(ea.sumoStatusEl.textContent).toBe('');
  });

  it('dims the beta chip while the latest action is production-origin', () => {
    vi.useFakeTimers();
    const base = new Date('2026-12-20T17:40:00+09:00').getTime();
    vi.setSystemTime(new Date(base));
    const renderer = makeRenderer();
    const av = makeAvatar('9'.repeat(64), {
      betaMarkUntil: base + 60_000,
      lastActionOrigin: 'production'
    });
    const engine = makeEngine([av]);
    // 本番合図が直近なら、消えずに薄く出る
    renderer.sync(engine);
    const entry = renderer.avatarEntries.get(av.pubkey);
    expect(entry.betaChipEl.hidden).toBe(false);
    expect(Number(entry.betaChipEl.style.opacity)).toBeCloseTo(0.4, 2);
    // ベータ合図が直近に戻ると、なめらかに濃さが戻る
    av.lastActionOrigin = 'beta';
    for (let i = 1; i <= 10; i++) {
      vi.setSystemTime(new Date(base + i * 100));
      renderer.sync(engine);
    }
    expect(Number(entry.betaChipEl.style.opacity)).toBeGreaterThan(0.99);
    // また本番合図が直近になると薄くなる
    av.lastActionOrigin = 'production';
    for (let i = 1; i <= 10; i++) {
      vi.setSystemTime(new Date(base + 1_000 + i * 100));
      renderer.sync(engine);
    }
    expect(Number(entry.betaChipEl.style.opacity)).toBeCloseTo(0.4, 2);
    expect(entry.betaChipEl.hidden).toBe(false);
    // 薄い状態でも期限直前はさらに薄くなって消える
    av.betaMarkUntil = Date.now() + 1_000;
    renderer.sync(engine);
    expect(Number(entry.betaChipEl.style.opacity)).toBeLessThan(0.4);
    expect(Number(entry.betaChipEl.style.opacity)).toBeGreaterThan(0);
    av.betaMarkUntil = Date.now() - 1;
    renderer.sync(engine);
    expect(entry.betaChipEl.hidden).toBe(true);
    vi.useRealTimers();
  });

  it('shows the practice-best bubble with the tally', () => {
    const renderer = makeRenderer();
    const now = Date.now();
    const av = makeAvatar('d'.repeat(64), {
      speech: {
        eventId: 'pb-1',
        content: '',
        tags: [],
        tokens: new Set(),
        createdAt: now,
        visibleAt: now,
        expiresAt: now + 5_000,
        reason: 'practice-best',
        matchedLabel: '',
        event: null,
        practiceBestTally: 23
      }
    });
    renderer.sync(makeEngine([av]));
    const entry = renderer.avatarEntries.get(av.pubkey);
    expect(entry.bubble.hidden).toBe(false);
    expect(entry.bubble.classList.contains('is-practice-best')).toBe(true);
    expect(entry.bubble.textContent).toContain('23');
  });

  it('renders only the newest orbiters when crowded', () => {
    const renderer = makeRenderer();
    const orbiters = Array.from({ length: 6 }, (_, i) => ({
      id: `orb${i}`,
      offset: i,
      ageMs: 500,
      durationMs: 9000,
      visual: { kind: 'emoji', value: '❤️' }
    }));
    const av = makeAvatar('c'.repeat(64), { orbiters });
    const others = Array.from({ length: 15 }, (_, i) =>
      makeAvatar(String(i).padStart(64, '0')));
    renderer.sync(makeEngine([av, ...others]));
    const entry = renderer.avatarEntries.get(av.pubkey);
    const visible = [...entry.orbiterEls.values()]
      .filter(el => el.style.display !== 'none');
    expect(visible.length).toBe(3);
  });

  it('thins sky particles when the plaza gets crowded', () => {
    const renderer = makeRenderer();
    renderer.setSky({ sky: 'night', season: 'snow', falling: true });
    expect(renderer.skyCanvas.tagName).toBe('CANVAS');
    expect(renderer._skyVisibleCount).toBe(20);
    const avatars = Array.from({ length: 16 }, (_, i) =>
      makeAvatar(String(i).padStart(64, '0')));
    renderer.sync(makeEngine(avatars));
    expect(renderer._skyVisibleCount).toBe(12);
    renderer.sync(makeEngine(avatars.slice(0, 3)));
    expect(renderer._skyVisibleCount).toBe(20);
  });

  it('renders custom emoji in the avatar name label, including late-arriving tags', () => {
    const renderer = makeRenderer();
    const av = makeAvatar('d'.repeat(64));
    renderer.sync(makeEngine([av]));
    const entry = renderer.avatarEntries.get(av.pubkey);

    // タグ未着の間はショートコードがテキストのまま（従来の幅切り詰め）
    renderer.updateAvatarProfile(av.pubkey, { name: 'べったん:betamyu:', picture: '', tags: [] });
    expect(entry.nameTextEl.querySelector('img')).toBeNull();
    expect(entry.nameTextEl.textContent).toBe('べったん:betamyu...');

    // 名前が同じでも emoji タグが届いたら画像化される
    renderer.updateAvatarProfile(av.pubkey, {
      name: 'べったん:betamyu:',
      picture: '',
      tags: [['emoji', 'betamyu', 'https://example.com/plush.png']]
    });
    const img = entry.nameTextEl.querySelector('img.profile-inline-emoji');
    expect(img).not.toBeNull();
    expect(img.getAttribute('src')).toBe('https://example.com/plush.png');
    expect(entry.nameTextEl.textContent).toBe('べったん');

    // petname表示は従来通りバッジ＋テキスト（絵文字化しない）
    renderer.updateAvatarProfile(av.pubkey, {
      name: '📛 べったん:betamyu:',
      picture: '',
      tags: [['emoji', 'betamyu', 'https://example.com/plush.png']]
    });
    expect(entry.nameTextEl.querySelector('img')).toBeNull();
    expect(entry.nameTextEl.querySelector('.urouro-petname-badge')).not.toBeNull();
    expect(entry.nameTextEl.textContent).toContain('べったん');
  });

  it('keeps sky canvas idle when not falling, ramps alpha over 8s, and releases bitmap when cleared', () => {
    const renderer = makeRenderer();
    const engine = makeEngine([]);
    engine.height = 512;

    expect(renderer.skyLayer.classList.contains('is-idle')).toBe(true);
    expect(renderer.skyCanvas.hidden).toBe(true);
    expect(renderer.skyCanvas.width).toBe(0);

    renderer.setSky({ sky: 'day', season: 'snow', falling: false });
    renderer.sync(engine);
    expect(renderer.skyLayer.classList.contains('is-idle')).toBe(true);
    expect(renderer.skyLayer.classList.contains('is-falling')).toBe(false);
    expect(renderer.skyCanvas.hidden).toBe(true);
    expect(renderer.skyCanvas.width).toBe(0);

    renderer.setSky({ sky: 'day', season: 'snow', falling: true });
    renderer.sync(engine);
    expect(renderer.skyLayer.classList.contains('is-idle')).toBe(false);
    expect(renderer.skyLayer.classList.contains('is-falling')).toBe(true);
    expect(renderer.skyCanvas.hidden).toBe(false);
    expect(renderer.skyCanvas.width).toBeGreaterThan(0);
    expect(renderer._skyAlpha).toBeGreaterThan(0);

    // 晴れに戻した直後はフェードアウト中（canvas 維持）
    renderer.setSky({ sky: 'day', season: 'snow', falling: false });
    expect(renderer.skyLayer.classList.contains('is-falling')).toBe(false);
    expect(renderer.skyLayer.classList.contains('is-idle')).toBe(false);

    // 100ms 刻みで同期を進めると alpha が 0 に落ちて 0x0 解放 & is-idle に戻る
    const startMs = Date.now();
    for (let i = 1; i <= 10; i++) {
      vi.setSystemTime(new Date(startMs + i * 100));
      renderer.sync(engine);
    }
    expect(renderer._skyAlpha).toBe(0);
    expect(renderer.skyLayer.classList.contains('is-idle')).toBe(true);
    expect(renderer.skyCanvas.hidden).toBe(true);
    expect(renderer.skyCanvas.width).toBe(0);
    expect(renderer.skyCanvas.height).toBe(0);

    // 非季節への切替も即座に idle
    renderer.setSky({ sky: 'day', season: 'none', falling: false });
    expect(renderer.skyLayer.classList.contains('is-idle')).toBe(true);
  });

  it('uses 2D transforms on child layers/footprints and quantizes avatar zIndex to 8px buckets', () => {
    const renderer = makeRenderer();
    const av = makeAvatar('7'.repeat(64), {
      x: 100,
      y: 201,
      vx: 40,
      vy: 0,
      equipment: { companion: 'cat' },
      orbiters: [{
        id: 'orb-2d',
        offset: 0,
        ageMs: 500,
        durationMs: 9000,
        visual: { kind: 'emoji', value: '✨' }
      }]
    });
    const engine = makeEngine([av]);
    renderer.sync(engine);

    const entry = renderer.avatarEntries.get(av.pubkey);
    expect(entry.root.style.transform).toContain('translate3d(');
    expect(entry.bodyWrap.style.transform).not.toContain('translate3d(');
    expect(entry.bodyWrap.style.transform).toContain('translateY(');
    expect(entry.companionEl.style.transform).not.toContain('translate3d(');
    expect(entry.companionShadowEl.style.transform).not.toContain('translate3d(');
    const orbiterEl = entry.orbiterEls.get('orb-2d');
    expect(orbiterEl.style.transform).not.toContain('translate3d(');
    expect(renderer.footprintEls.length).toBeGreaterThan(0);
    expect(renderer.footprintEls[0].style.transform).not.toContain('translate3d(');

    // 同じ 8px バケット内の移動では zIndex が書き直されない
    const initialZ = entry.root.style.zIndex;
    expect(initialZ).toBe(String(Math.round(201 / 8) * 8));
    av.y = 203;
    renderer.sync(engine);
    expect(entry.root.style.zIndex).toBe(initialZ);
    av.y = 209;
    renderer.sync(engine);
    expect(entry.root.style.zIndex).toBe(String(Math.round(209 / 8) * 8));
  });

  it('cleans up transient FX via fallback timers and caps concurrent elements', () => {
    const renderer = makeRenderer();
    renderer._launchFireworks(200, 300);
    renderer._launchCracker(200, 300);
    renderer.showShootingStar();

    // 花火の3発遅延を発火させて全要素をDOMに載せる
    vi.advanceTimersByTime(1000);
    expect(renderer.fxLayer.querySelectorAll('.urouro-firework').length).toBe(3);
    expect(renderer.fxLayer.querySelectorAll('.urouro-cracker').length).toBe(1);
    expect(renderer.fxLayer.querySelectorAll('.urouro-shooting-star').length).toBe(1);

    // animationend が来なくてもフォールバックタイマーで回収される
    vi.advanceTimersByTime(3000);
    expect(renderer.fxLayer.querySelectorAll('.urouro-firework').length).toBe(0);
    expect(renderer.fxLayer.querySelectorAll('.urouro-cracker').length).toBe(0);
    expect(renderer.fxLayer.querySelectorAll('.urouro-shooting-star').length).toBe(0);

    // 上限（24件）を超えて生成されても古い要素から間引く
    for (let i = 0; i < 30; i++) {
      renderer.showShootingStar();
    }
    expect(renderer.fxLayer.querySelectorAll('.urouro-shooting-star').length).toBeLessThanOrEqual(24);
  });

  it('releases coinCanvas bitmap dimensions when coin event and dashes end', () => {
    const renderer = makeRenderer();
    const engine = makeEngine([]);
    engine.getCoinEventState = () => ({
      active: true,
      coins: [{ x: 120, y: 140 }],
      anchor: null
    });

    renderer.sync(engine);
    expect(renderer.coinCanvas.hidden).toBe(false);
    expect(renderer.coinCanvas.width).toBeGreaterThan(0);
    expect(renderer.coinCanvas.height).toBeGreaterThan(0);

    engine.getCoinEventState = () => ({ active: false, coins: [], anchor: null });
    renderer.sync(engine);
    expect(renderer.coinCanvas.hidden).toBe(true);
    expect(renderer.coinCanvas.width).toBe(0);
    expect(renderer.coinCanvas.height).toBe(0);
  });
});
