import { describe, expect, it } from 'vitest';
import {
  LOTTERY_DROP_ID,
  LOTTERY_OFFICIAL_PUBKEY,
  drawLotteryWinners,
  lotteryOfficialDTag,
  parseLotteryOfficialWinners,
  isLotteryWindowDate,
  lotteryAnnounced,
  lotteryConfigAt,
  lotteryConfigForMonth,
  lotteryInvestTickets,
  lotteryMonthState,
  lotteryMyTickets,
  lotteryNumberFor,
  lotteryResultFor,
  lotteryShiftMonth,
  lotteryTicketSvg,
  lotteryTicketsForStake,
  lotteryCumulativeTotals,
  mergeLottery,
  mergeLotteryCumulative,
  recordLotteryDrop,
  refreshLotteryCumulative,
  sanitizeLottery,
  sanitizeLotteryCumulative
} from './urouro-lottery.js';
import { placeInvestmentOrder } from './urouro-investment.js';

const PK = 'a'.repeat(64);
const PK2 = 'b'.repeat(64);
const DEC = lotteryConfigForMonth(2026, 12); // 年末ジャンボ
const JAN = lotteryConfigForMonth(2027, 1); // 通常月
// 2026-12-21 12:00 JST
const DEC21 = Date.UTC(2026, 11, 21, 3, 0, 0);

function orderOn(dateKey, stake, watch = false) {
  return {
    [dateKey]: {
      dir: 'down', stake, escrow: stake, watch,
      orderedAt: 1, settled: false, delta: null, settledAt: null
    }
  };
}

describe('urouro-lottery config', () => {
  it('2026年12月（年末ジャンボ）は12/21〜12/30、発表は12/31 21:00 JST', () => {
    expect(DEC.jumbo).toBe(true);
    expect(DEC.startDate).toBe('2026-12-21');
    expect(DEC.endDate).toBe('2026-12-30');
    expect(DEC.announceDate).toBe('2026-12-31');
    expect(new Date(DEC.announceAtMs).toISOString()).toBe('2026-12-31T12:00:00.000Z');
    expect(isLotteryWindowDate('2026-12-21', DEC)).toBe(true);
    expect(isLotteryWindowDate('2026-12-30', DEC)).toBe(true);
    expect(isLotteryWindowDate('2026-12-20', DEC)).toBe(false);
    expect(isLotteryWindowDate('2026-12-31', DEC)).toBe(false);
  });

  it('通常月は1日〜月末前日、発表は最終日21:00 JST', () => {
    expect(JAN.jumbo).toBe(false);
    expect(JAN.startDate).toBe('2027-01-01');
    expect(JAN.endDate).toBe('2027-01-30');
    expect(JAN.announceDate).toBe('2027-01-31');
    expect(new Date(JAN.announceAtMs).toISOString()).toBe('2027-01-31T12:00:00.000Z');
    expect(isLotteryWindowDate('2027-01-31', JAN)).toBe(false);
    // 2月（うるう年でない年）
    const feb = lotteryConfigForMonth(2027, 2);
    expect(feb.endDate).toBe('2027-02-27');
    expect(feb.announceDate).toBe('2027-02-28');
  });

  it('賞品は通常月300/100/30（ウーロのみ）、12月は1000/300/100＋アイテム', () => {
    expect(JAN.prizes).toEqual({
      1: { uro: 300, itemId: null },
      2: { uro: 100, itemId: null },
      3: { uro: 30, itemId: null }
    });
    expect(DEC.prizes).toEqual({
      1: { uro: 1000, itemId: 'lottery-gold' },
      2: { uro: 300, itemId: 'lottery-silver' },
      3: { uro: 100, itemId: 'lottery-bronze' }
    });
  });

  it('月キーの前後移動と、nowMs の月の設定', () => {
    expect(lotteryShiftMonth('2026-12', 1)).toBe('2027-01');
    expect(lotteryShiftMonth('2027-01', -1)).toBe('2026-12');
    expect(lotteryConfigAt(Date.UTC(2027, 0, 3, 0, 0, 0)).monthKey).toBe('2027-01');
    expect(lotteryAnnounced(DEC, DEC.announceAtMs)).toBe(true);
    expect(lotteryAnnounced(DEC, DEC.announceAtMs - 1)).toBe(false);
  });
});

describe('lotteryTicketsForStake', () => {
  it('賭け金で枚数が決まる（10=1、30=2、100=3、300=4）', () => {
    expect(lotteryTicketsForStake(10)).toBe(1);
    expect(lotteryTicketsForStake(30)).toBe(2);
    expect(lotteryTicketsForStake(100)).toBe(3);
    expect(lotteryTicketsForStake(300)).toBe(4);
    expect(lotteryTicketsForStake(0)).toBe(0);
    expect(lotteryTicketsForStake(9)).toBe(0);
  });
});

describe('lotteryNumberFor', () => {
  it('決定的で4桁ゼロ埋め、年月で振り直される', () => {
    const n = lotteryNumberFor(PK, '2026-12', 0, 'invest');
    expect(n).toMatch(/^\d{4}$/);
    expect(lotteryNumberFor(PK, '2026-12', 0, 'invest')).toBe(n);
    expect(lotteryNumberFor(PK, '2026-12', 1, 'invest')).not.toBe(n);
    expect(lotteryNumberFor(PK, '2026-12', 0, 'drop')).not.toBe(n);
    expect(lotteryNumberFor(PK2, '2026-12', 0, 'invest')).not.toBe(n);
    expect(lotteryNumberFor(PK, '2027-01', 0, 'invest')).not.toBe(n);
  });

  it('番号が16の倍数に寄らない（float乗算の回帰防止）', () => {
    let multiples = 0;
    const total = 2000;
    for (let i = 0; i < total; i++) {
      const n = Number(lotteryNumberFor(PK, '2026-12', i, i % 2 ? 'drop' : 'invest'));
      if (n % 16 === 0) multiples += 1;
    }
    // 均等なら 1/16 ≒ 6.25%。旧式では 99.7% だった
    expect(multiples / total).toBeLessThan(0.15);
  });
});

describe('lotteryInvestTickets', () => {
  it('今日（12/21）の注文から遡って発行される', () => {
    const tickets = lotteryInvestTickets(PK, orderOn('2026-12-21', 10), DEC);
    expect(tickets).toHaveLength(1);
    expect(tickets[0]).toMatchObject({ date: '2026-12-21', src: 'invest', idx: 0 });
  });

  it('見学予想と期間外は対象外', () => {
    expect(lotteryInvestTickets(PK, orderOn('2026-12-21', 0, true), DEC)).toHaveLength(0);
    expect(lotteryInvestTickets(PK, orderOn('2026-12-20', 100), DEC)).toHaveLength(0);
    expect(lotteryInvestTickets(PK, orderOn('2026-12-31', 100), DEC)).toHaveLength(0);
  });

  it('前月分は翌月の抽選に混ざらない（月跨ぎ）', () => {
    const investment = {
      ...orderOn('2026-12-30', 100),
      ...orderOn('2027-01-05', 30)
    };
    const decTickets = lotteryInvestTickets(PK, investment, DEC);
    const janTickets = lotteryInvestTickets(PK, investment, JAN);
    expect(decTickets).toHaveLength(3);
    expect(decTickets.every(t => t.date.startsWith('2026-12'))).toBe(true);
    expect(janTickets).toHaveLength(2);
    expect(janTickets.every(t => t.date.startsWith('2027-01'))).toBe(true);
    // 番号は月ごとに振り直される（通し番号は月内で0から）
    expect(janTickets[0].idx).toBe(0);
    expect(janTickets[0].n).toBe(lotteryNumberFor(PK, '2027-01', 0, 'invest'));
  });

  it('注文変更で賭け金を下げると枚数も減り、番号は先頭から残る', () => {
    const uro = { earned: 500, spent: 0 };
    const first = placeInvestmentOrder({}, uro, { dir: 'down', stake: 100 }, DEC21);
    expect(first.ok).toBe(true);
    const before = lotteryInvestTickets(PK, first.investment, DEC);
    expect(before).toHaveLength(3);
    const second = placeInvestmentOrder(first.investment, first.uro, { dir: 'down', stake: 10 }, DEC21 + 60_000);
    expect(second.ok).toBe(true);
    const after = lotteryInvestTickets(PK, second.investment, DEC);
    expect(after).toHaveLength(1);
    expect(after[0].n).toBe(before[0].n);
  });
});

describe('recordLotteryDrop', () => {
  it('対象期間に1日1枚まで拾える', () => {
    const first = recordLotteryDrop(null, PK, DEC21, DEC);
    expect(first.ticket).not.toBeNull();
    expect(first.ticket.n).toBe(lotteryNumberFor(PK, '2026-12', 0, 'drop'));
    const second = recordLotteryDrop(first.lottery, PK, DEC21 + 60_000, DEC);
    expect(second.ticket).toBeNull();
    const nextDay = recordLotteryDrop(first.lottery, PK, DEC21 + 24 * 3600_000, DEC);
    expect(nextDay.ticket).not.toBeNull();
    expect(nextDay.ticket.idx).toBe(1);
  });

  it('期間外は拾えない', () => {
    const before = recordLotteryDrop(null, PK, Date.UTC(2026, 11, 20, 3, 0, 0), DEC);
    expect(before.ticket).toBeNull();
    const after = recordLotteryDrop(null, PK, Date.UTC(2026, 11, 31, 3, 0, 0), DEC);
    expect(after.ticket).toBeNull();
  });

  it('ドロップは月ごとに分かれて保存される', () => {
    const dec = recordLotteryDrop(null, PK, DEC21, DEC);
    const jan = recordLotteryDrop(dec.lottery, PK, Date.UTC(2027, 0, 5, 3, 0, 0), JAN);
    expect(jan.ticket).not.toBeNull();
    expect(jan.ticket.idx).toBe(0);
    expect(Object.keys(lotteryMonthState(jan.lottery, '2026-12').drops)).toEqual(['2026-12-21']);
    expect(Object.keys(lotteryMonthState(jan.lottery, '2027-01').drops)).toEqual(['2027-01-05']);
  });
});

describe('mergeLottery / sanitizeLottery', () => {
  it('ドロップは月ごとの和集合、受け取り済みが勝つ', () => {
    const a = { months: { '2026-12': { drops: { '2026-12-21': '0123' }, claimed: null } } };
    const b = { months: { '2026-12': { drops: { '2026-12-22': '4567' }, claimed: { tier: 2, uro: 300, at: 100 } } } };
    const merged = mergeLottery(a, b);
    const dec = lotteryMonthState(merged, '2026-12');
    expect(dec.drops).toEqual({ '2026-12-21': '0123', '2026-12-22': '4567' });
    expect(dec.claimed).toMatchObject({ tier: 2, uro: 300, at: 100 });
  });

  it('受け取りフラグは月単位（12月を受け取っても1月は未受け取り）', () => {
    const a = { months: { '2026-12': { drops: {}, claimed: { tier: 1, uro: 1000, at: 100 } } } };
    const b = { months: { '2027-01': { drops: { '2027-01-03': '0001' }, claimed: null } } };
    const merged = mergeLottery(a, b);
    expect(lotteryMonthState(merged, '2026-12').claimed).not.toBeNull();
    expect(lotteryMonthState(merged, '2027-01').claimed).toBeNull();
    expect(lotteryMonthState(merged, '2027-01').drops).toEqual({ '2027-01-03': '0001' });
  });

  it('両方受け取り済みなら早い方を残す（二重受け取り防止）', () => {
    const a = { months: { '2026-12': { drops: {}, claimed: { tier: 1, uro: 1000, at: 200 } } } };
    const b = { months: { '2026-12': { drops: {}, claimed: { tier: 0, uro: 0, at: 100 } } } };
    expect(lotteryMonthState(mergeLottery(a, b), '2026-12').claimed.at).toBe(100);
    expect(lotteryMonthState(mergeLottery(b, a), '2026-12').claimed.at).toBe(100);
  });

  it('不正な入力は落とす。旧形（月なし）は2026年12月として読む', () => {
    const clean = sanitizeLottery({
      months: {
        '2026-12': {
          drops: { '2026-12-21': 'abc', '2026-12-22': '0123', '2026-12-20': '9999', '2027-01-05': '0000' },
          claimed: { tier: 9, uro: 5, at: 1 }
        }
      }
    });
    expect(lotteryMonthState(clean, '2026-12').drops).toEqual({ '2026-12-22': '0123' });
    expect(lotteryMonthState(clean, '2026-12').claimed).toBeNull();
    const legacy = sanitizeLottery({ drops: { '2026-12-21': '0123' }, claimed: null });
    expect(lotteryMonthState(legacy, '2026-12').drops).toEqual({ '2026-12-21': '0123' });
  });
});

describe('drawLotteryWinners', () => {
  const numbers = Array.from({ length: 600 }, (_, i) => String(i * 7 % 10000).padStart(4, '0'));

  it('決定的で、入力順に依らない', () => {
    const a = drawLotteryWinners(numbers, DEC);
    const b = drawLotteryWinners([...numbers].reverse(), DEC);
    expect(a).toEqual(b);
    expect(drawLotteryWinners(numbers, DEC)).toEqual(a);
  });

  it('1等1本・2等3本・3等10本を重複なく引く', () => {
    const winners = drawLotteryWinners(numbers, DEC);
    expect(winners[1]).toHaveLength(1);
    expect(winners[2]).toHaveLength(3);
    expect(winners[3]).toHaveLength(10);
    const all = [...winners[1], ...winners[2], ...winners[3]];
    expect(new Set(all).size).toBe(14);
    for (const n of all) expect(numbers).toContain(n);
  });

  it('通常月でも同じ本数を引く（月が違えば結果も変わる）', () => {
    const jan = drawLotteryWinners(numbers, JAN);
    expect(jan[1]).toHaveLength(1);
    expect(jan[2]).toHaveLength(3);
    expect(jan[3]).toHaveLength(10);
    expect(jan).not.toEqual(drawLotteryWinners(numbers, DEC));
  });

  it('母集団が少ないときはある分だけ引く', () => {
    const winners = drawLotteryWinners(['0001', '0002'], DEC);
    expect(winners[1]).toHaveLength(1);
    expect(winners[2]).toHaveLength(1);
    expect(winners[3]).toHaveLength(0);
    expect(drawLotteryWinners([], DEC)).toEqual({ 1: [], 2: [], 3: [] });
  });
});

describe('lotteryResultFor', () => {
  const winners = { 1: ['0123'], 2: ['4567'], 3: ['8901'] };

  it('被り番号は全員当選（番号単位の判定）', () => {
    const mine = [{ n: '0123', date: '2026-12-21', src: 'invest', idx: 0 }];
    const others = [{ n: '0123', date: '2026-12-22', src: 'drop', idx: 0 }];
    expect(lotteryResultFor(mine, winners, DEC)).toMatchObject({ tier: 1, uro: 1000, itemId: 'lottery-gold' });
    expect(lotteryResultFor(others, winners, DEC)).toMatchObject({ tier: 1, uro: 1000 });
  });

  it('複数当選したら一番上の等になる', () => {
    const mine = [
      { n: '8901', date: '2026-12-21', src: 'invest', idx: 0 },
      { n: '4567', date: '2026-12-21', src: 'invest', idx: 1 }
    ];
    expect(lotteryResultFor(mine, winners, DEC)).toMatchObject({ tier: 2, uro: 300, itemId: 'lottery-silver' });
  });

  it('12月のはずれは参加賞、通常月のはずれはアイテムなし', () => {
    const mine = [{ n: '9999', date: '2026-12-21', src: 'invest', idx: 0 }];
    expect(lotteryResultFor(mine, winners, DEC)).toMatchObject({ tier: 0, uro: 0, itemId: 'lottery-hazure' });
    expect(lotteryResultFor(mine, winners, JAN)).toMatchObject({ tier: 0, uro: 0, itemId: null });
    expect(lotteryResultFor([], winners, DEC)).toBeNull();
  });

  it('通常月の当選はウーロのみ（300/100/30）', () => {
    const mine = [{ n: '0123', date: '2027-01-05', src: 'invest', idx: 0 }];
    expect(lotteryResultFor(mine, winners, JAN)).toMatchObject({ tier: 1, uro: 300, itemId: null });
    const mine3 = [{ n: '8901', date: '2027-01-05', src: 'invest', idx: 0 }];
    expect(lotteryResultFor(mine3, winners, JAN)).toMatchObject({ tier: 3, uro: 30, itemId: null });
  });
});

describe('lotteryMyTickets', () => {
  it('投資分とドロップ分を合わせて日付順に並ぶ', () => {
    const investment = orderOn('2026-12-22', 30);
    const lottery = { months: { '2026-12': { drops: { '2026-12-21': lotteryNumberFor(PK, '2026-12', 0, 'drop') }, claimed: null } } };
    const tickets = lotteryMyTickets(PK, investment, lottery, DEC);
    expect(tickets.map(t => `${t.date}:${t.src}:${t.idx}`)).toEqual([
      '2026-12-21:drop:0',
      '2026-12-22:invest:0',
      '2026-12-22:invest:1'
    ]);
  });

  it('ドロップID定数が装備アイテムと衝突しない', () => {
    expect(LOTTERY_DROP_ID).toBe('lottery-ticket');
  });
});

describe('lottery cumulative summaries (record pack)', () => {
  const claimedLottery = (tier, uro = 0, tickets = ['0123']) => ({
    months: {
      '2026-12': {
        drops: {},
        claimed: { tier, uro, at: 5000, winners: { 1: ['0123'], 2: [], 3: [] }, tickets }
      }
    }
  });
  // 2027-01-01 12:00 JST（12月の発表後）
  const JAN1 = Date.UTC(2027, 0, 1, 3, 0, 0);

  it('積み上がる: 1等当選と参加賞を累計に残す', () => {
    const first = refreshLotteryCumulative({}, claimedLottery(1, 1000), {}, JAN1);
    expect(lotteryCumulativeTotals(first)).toMatchObject({
      months: 1, claimedMonths: 1, wins: { 1: 1, 2: 0, 3: 0 },
      firstPrize: true, participationPrize: false, totalUro: 1000
    });
    const hazure = refreshLotteryCumulative({}, claimedLottery(0), {}, JAN1);
    expect(lotteryCumulativeTotals(hazure)).toMatchObject({
      months: 1, claimedMonths: 1, firstPrize: false, participationPrize: true, totalUro: 0
    });
    // 通常月の3等は参加賞にならない
    const jan = refreshLotteryCumulative({}, {
      months: {
        '2027-01': {
          drops: {},
          claimed: { tier: 3, uro: 30, at: 6000, winners: { 1: [], 2: [], 3: ['0123'] }, tickets: ['0123'] }
        }
      }
    }, {}, Date.UTC(2027, 1, 1, 3, 0, 0));
    expect(lotteryCumulativeTotals(jan)).toMatchObject({
      wins: { 1: 0, 2: 0, 3: 1 }, participationPrize: false, totalUro: 30
    });
  });

  it('古い月が消えても累計は減らない', () => {
    const withDec = refreshLotteryCumulative({}, claimedLottery(2, 300), {}, JAN1);
    // lottery 本体から12月が消えた状態で更新しても要約は残る
    const afterGone = refreshLotteryCumulative(withDec, { months: {} }, {}, Date.UTC(2027, 6, 1, 3, 0, 0));
    expect(lotteryCumulativeTotals(afterGone)).toMatchObject({
      months: 1, wins: { 1: 0, 2: 1, 3: 0 }, totalUro: 300
    });
    // 統合でも要約は消えない
    const merged = mergeLotteryCumulative(withDec, { months: {} });
    expect(merged.months['2026-12'].tier).toBe(2);
  });

  it('発表済み・判明前の月は券枚数を先に残し、判明で確定する', () => {
    const unclaimed = { months: { '2026-12': { drops: { '2026-12-22': '4567' }, claimed: null } } };
    const snapshot = refreshLotteryCumulative({}, unclaimed, { '2026-12': 5 }, JAN1);
    expect(snapshot.months['2026-12']).toMatchObject({ tickets: 5, tier: null, participation: true });
    expect(lotteryCumulativeTotals(snapshot)).toMatchObject({ months: 1, claimedMonths: 0 });
    // 発表前はスナップショットしない
    const before = refreshLotteryCumulative({}, unclaimed, { '2026-12': 5 }, DEC21);
    expect(before.months['2026-12']).toBeUndefined();
    // 判明後は判明済みが勝つ
    const claimed = refreshLotteryCumulative(snapshot, claimedLottery(3, 100, ['0123', '4567']), {}, JAN1);
    expect(claimed.months['2026-12']).toMatchObject({ tickets: 2, tier: 3, uro: 100 });
    // 異常値は整える
    expect(sanitizeLotteryCumulative({
      months: { '2026-12': { tickets: 0, tier: 1 }, 'bad': { tickets: 3 } }
    })).toEqual({ months: {} });
  });
});

describe('lotteryTicketSvg', () => {
  it('generates unique linearGradient IDs matching each SVG fill URL', () => {
    const first = lotteryTicketSvg('ticket-gold');
    const second = lotteryTicketSvg('ticket-gold');
    const third = lotteryTicketSvg('ticket-hazure');
    const ids = [first, second, third].map(svg => {
      const defMatch = svg.match(/<linearGradient id="([^"]+)"/);
      const fillMatch = svg.match(/fill="url\(#([^)]+)\)"/);
      expect(defMatch).toBeTruthy();
      expect(fillMatch).toBeTruthy();
      expect(fillMatch[1]).toBe(defMatch[1]);
      return defMatch[1];
    });
    expect(new Set(ids).size).toBe(3);
  });
});


describe('lottery official winners event', () => {
  function officialEvent(overrides = {}) {
    return {
      kind: 30078,
      pubkey: LOTTERY_OFFICIAL_PUBKEY,
      tags: [['d', 'nokakoi/urouro/lottery/2026-12']],
      content: JSON.stringify({
        v: 1,
        month: '2026-12',
        env: 'production',
        winners: { 1: ['0123'], 2: ['2345', '3456', '4567'], 3: ['5678'] },
        poolSize: 42,
        poolPlayers: 10,
        announcedAt: '2026-12-31T21:00:00+09:00'
      }),
      ...overrides
    };
  }

  it('dタグは月と環境で分かれる', () => {
    expect(lotteryOfficialDTag('2026-12')).toBe('nokakoi/urouro/lottery/2026-12');
    expect(lotteryOfficialDTag('2026-12', true)).toBe('nokakoi/urouro/lottery/2026-12-beta');
    expect(lotteryOfficialDTag('2026-13')).toBe('nokakoi/urouro/lottery/2026-13');
    expect(lotteryOfficialDTag('x')).toBeNull();
  });

  it('正本イベントから当選番号を取り出す', () => {
    expect(parseLotteryOfficialWinners(officialEvent(), DEC)).toEqual({
      1: ['0123'], 2: ['2345', '3456', '4567'], 3: ['5678']
    });
  });

  it('発行者・kind・dタグ・月・環境が違うものは弾く', () => {
    expect(parseLotteryOfficialWinners(officialEvent({ pubkey: PK }), DEC)).toBeNull();
    expect(parseLotteryOfficialWinners(officialEvent({ kind: 1 }), DEC)).toBeNull();
    expect(parseLotteryOfficialWinners(
      officialEvent({ tags: [['d', 'nokakoi/urouro/lottery/2026-12-beta']] }), DEC
    )).toBeNull();
    expect(parseLotteryOfficialWinners(officialEvent(), DEC, true)).toBeNull();
    expect(parseLotteryOfficialWinners(officialEvent(), JAN)).toBeNull();
  });

  it('壊れたcontent・1等なし・等またぎ重複は弾く', () => {
    expect(parseLotteryOfficialWinners(officialEvent({ content: 'x' }), DEC)).toBeNull();
    const noFirst = officialEvent();
    noFirst.content = JSON.stringify({
      v: 1, month: '2026-12', env: 'production', winners: { 1: [], 2: ['2345'], 3: [] }
    });
    expect(parseLotteryOfficialWinners(noFirst, DEC)).toBeNull();
    const dup = officialEvent();
    dup.content = JSON.stringify({
      v: 1, month: '2026-12', env: 'production',
      winners: { 1: ['0123'], 2: ['0123'], 3: [] }
    });
    expect(parseLotteryOfficialWinners(dup, DEC)).toBeNull();
  });
});
