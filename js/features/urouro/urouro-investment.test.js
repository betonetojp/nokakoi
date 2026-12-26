import { describe, expect, it } from 'vitest';
import {
  INVEST_MAX_STAKE,
  investmentChartSeries,
  investmentEntry,
  investmentHistory,
  investmentMarketFor,
  investmentMonthlyFromRecords,
  investmentMonthlyTotals,
  investmentSettleDelta,
  investmentStats,
  mergeInvestment,
  mergeInvestmentMonthly,
  placeInvestmentOrder,
  refreshInvestmentMonthly,
  sanitizeInvestment,
  sanitizeInvestmentMonthly,
  settleInvestments
} from './urouro-investment.js';
import { jstDateKey, uroBalance } from './urouro-equipment.js';

// JST 2026-12-22 12:00（UTC 03:00）
const NOW = Date.UTC(2026, 11, 22, 3, 0, 0);
const TODAY = '2026-12-22';
const YESTERDAY = '2026-12-21';

describe('investmentChartSeries', () => {
  it('ends yesterday and never includes today', () => {
    const series = investmentChartSeries('2026-12-26', 30);
    expect(series).toHaveLength(30);
    expect(series[series.length - 1].dateKey).toBe('2026-12-25');
    expect(series.some((point) => point.dateKey === '2026-12-26')).toBe(false);
    expect(series[series.length - 1].index).toBeGreaterThan(0);
  });
});

describe('investmentMarketFor', () => {
  it('is deterministic for the same date and differs across dates', () => {
    const a = investmentMarketFor('2026-12-22');
    const b = investmentMarketFor('2026-12-22');
    expect(a).toEqual(b);
    const returns = new Set();
    for (let i = 0; i < 30; i++) {
      const d = new Date(Date.UTC(2026, 11, 22 + i)).toISOString().slice(0, 10);
      returns.add(investmentMarketFor(d).returnPct);
    }
    expect(returns.size).toBeGreaterThan(20);
  });

  it('keeps returns within +-70 and hints in their component ranges', () => {
    let storms = 0;
    for (let i = 0; i < 365; i++) {
      const d = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
      const m = investmentMarketFor(d);
      expect(Math.abs(m.returnPct)).toBeLessThanOrEqual(70);
      expect([-8, 0, 8]).toContain(m.wind);
      expect([-6, 0, 6]).toContain(m.crowd);
      expect([-8, 0, 8]).toContain(m.windHint);
      expect(m.crowdHint).toBe(m.crowd);
      if (m.storm) storms += 1;
      if (!m.storm) expect(Math.abs(m.returnPct)).toBeLessThanOrEqual(40);
    }
    // 大荒れは約12日に1回（365日で 15〜50 回の範囲に収まる）
    expect(storms).toBeGreaterThan(10);
    expect(storms).toBeLessThan(60);
  });

  it('wind hint matches the true wind about 70% of the time', () => {
    let match = 0;
    let total = 0;
    for (let i = 0; i < 730; i++) {
      const d = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
      const m = investmentMarketFor(d);
      total += 1;
      if (m.windHint === m.wind) match += 1;
    }
    const rate = match / total;
    expect(rate).toBeGreaterThan(0.6);
    expect(rate).toBeLessThan(0.8);
  });

  it('returns null for malformed dates', () => {
    expect(investmentMarketFor('2026/12/22')).toBeNull();
    expect(investmentMarketFor('')).toBeNull();
    expect(investmentMarketFor(null)).toBeNull();
  });
});

describe('investmentSettleDelta', () => {
  it('applies stake x return in the chosen direction with rounding', () => {
    expect(investmentSettleDelta(100, 'up', 13.9)).toBe(14);
    expect(investmentSettleDelta(100, 'down', 13.9)).toBe(-14);
    expect(investmentSettleDelta(30, 'up', -10)).toBe(-3);
    expect(investmentSettleDelta(10, 'up', 5)).toBe(1); // 0.5 は切り上げ
    expect(investmentSettleDelta(10, 'up', -5)).toBe(-1);
    expect(investmentSettleDelta(10, 'up', 4)).toBe(0);
  });

  it('never loses more than the stake and caps the stake at 100', () => {
    expect(investmentSettleDelta(100, 'up', -70)).toBe(-70);
    expect(investmentSettleDelta(100, 'up', -150)).toBe(-100);
    expect(investmentSettleDelta(500, 'up', 10)).toBe(10);
    expect(investmentSettleDelta(0, 'up', 50)).toBe(0);
  });
});

describe('placeInvestmentOrder', () => {
  it('escrows the stake into spent and records the order for today', () => {
    const result = placeInvestmentOrder({}, { earned: 120, spent: 0 }, { dir: 'up', stake: 30 }, NOW);
    expect(result.ok).toBe(true);
    expect(uroBalance(result.uro)).toBe(90);
    const entry = investmentEntry(result.investment, TODAY);
    expect(entry).toMatchObject({ dir: 'up', stake: 30, escrow: 30, watch: false, settled: false });
  });

  it('rejects stakes above the balance and above the cap', () => {
    const poor = placeInvestmentOrder({}, { earned: 20, spent: 0 }, { dir: 'up', stake: 30 }, NOW);
    expect(poor.ok).toBe(false);
    expect(poor.reason).toBe('insufficient');
    const capped = placeInvestmentOrder({}, { earned: 500, spent: 0 }, { dir: 'up', stake: 300 }, NOW);
    expect(capped.ok).toBe(true);
    expect(investmentEntry(capped.investment, TODAY).stake).toBe(INVEST_MAX_STAKE);
  });

  it('allows changing the order the same day; escrow only grows', () => {
    const first = placeInvestmentOrder({}, { earned: 120, spent: 0 }, { dir: 'up', stake: 100 }, NOW);
    expect(uroBalance(first.uro)).toBe(20);
    // 賭け金を下げても預け金は減らない（精算で全額戻る）
    const lowered = placeInvestmentOrder(first.investment, first.uro, { dir: 'down', stake: 30 }, NOW + 60_000);
    expect(lowered.ok).toBe(true);
    expect(uroBalance(lowered.uro)).toBe(20);
    expect(investmentEntry(lowered.investment, TODAY)).toMatchObject({ dir: 'down', stake: 30, escrow: 100 });
    // 上げ直すときは預け金の範囲内なら追加の残高は要らない
    const raised = placeInvestmentOrder(lowered.investment, lowered.uro, { dir: 'up', stake: 100 }, NOW + 120_000);
    expect(raised.ok).toBe(true);
    expect(uroBalance(raised.uro)).toBe(20);
  });

  it('watch orders stake nothing and need no balance', () => {
    const result = placeInvestmentOrder({}, { earned: 0, spent: 0 }, { dir: 'down', watch: true }, NOW);
    expect(result.ok).toBe(true);
    expect(uroBalance(result.uro)).toBe(0);
    expect(investmentEntry(result.investment, TODAY)).toMatchObject({ dir: 'down', stake: 0, escrow: 0, watch: true });
  });

  it('rejects orders for an already settled day and invalid directions', () => {
    const settledDay = {
      [TODAY]: { dir: 'up', stake: 30, escrow: 30, watch: false, orderedAt: NOW - 1000, settled: true, delta: 3, settledAt: NOW }
    };
    expect(placeInvestmentOrder(settledDay, { earned: 100, spent: 0 }, { dir: 'up', stake: 10 }, NOW).reason).toBe('settled');
    expect(placeInvestmentOrder({}, { earned: 100, spent: 0 }, { dir: 'sideways', stake: 10 }, NOW).reason).toBe('invalid');
    expect(placeInvestmentOrder({}, { earned: 100, spent: 0 }, { dir: 'up', stake: 0 }, NOW).reason).toBe('invalid');
  });

  it('switching a staked order to watch holds escrow until settlement', () => {
    const first = placeInvestmentOrder({}, { earned: 212, spent: 0 }, { dir: 'up', stake: 100 }, NOW);
    expect(uroBalance(first.uro)).toBe(112);
    const switched = placeInvestmentOrder(first.investment, first.uro, { dir: 'up', watch: true }, NOW + 60_000);
    expect(switched.ok).toBe(true);
    expect(uroBalance(switched.uro)).toBe(112);
    expect(switched.uro).toEqual({ earned: 212, spent: 100 });
    expect(investmentEntry(switched.investment, TODAY)).toMatchObject({ watch: true, stake: 0, escrow: 100 });
    // 再注文しても預け金の範囲なら追加のspentは発生しない
    const reordered = placeInvestmentOrder(switched.investment, switched.uro, { dir: 'up', stake: 10 }, NOW + 120_000);
    expect(uroBalance(reordered.uro)).toBe(112);
    expect(reordered.uro).toEqual({ earned: 212, spent: 100 });
    expect(investmentEntry(reordered.investment, TODAY)).toMatchObject({ stake: 10, escrow: 100, watch: false });
    // 翌日精算で預け金100が全額戻り、残高212に戻る
    const backToWatch = placeInvestmentOrder(reordered.investment, reordered.uro, { dir: 'up', watch: true }, NOW + 180_000);
    const settled = settleInvestments(backToWatch.investment, backToWatch.uro, NOW + 24 * 60 * 60 * 1000);
    expect(settled.settledList).toHaveLength(1);
    expect(settled.settledList[0].delta).toBe(0);
    expect(uroBalance(settled.uro)).toBe(212);
  });

  it('does not inflate uro.spent when toggling staked and watch repeatedly on the same day', () => {
    let state = placeInvestmentOrder({}, { earned: 200, spent: 0 }, { dir: 'up', stake: 100 }, NOW);
    for (let i = 1; i <= 5; i++) {
      state = placeInvestmentOrder(state.investment, state.uro, { dir: 'up', watch: true }, NOW + i * 2000);
      expect(state.ok).toBe(true);
      expect(state.uro).toEqual({ earned: 200, spent: 100 });
      state = placeInvestmentOrder(state.investment, state.uro, { dir: 'down', stake: 100 }, NOW + i * 2000 + 1000);
      expect(state.ok).toBe(true);
      expect(state.uro).toEqual({ earned: 200, spent: 100 });
    }
  });
});

describe('settleInvestments', () => {
  function orderedYesterday(stake = 100, dir = 'up') {
    const ordered = placeInvestmentOrder({}, { earned: 200, spent: 0 }, { dir, stake }, NOW - 24 * 60 * 60 * 1000);
    expect(ordered.ok).toBe(true);
    return ordered;
  }

  it('settles yesterday with escrow + delta and marks the record settled', () => {
    const ordered = orderedYesterday();
    const market = investmentMarketFor(YESTERDAY);
    const expectedDelta = investmentSettleDelta(100, 'up', market.returnPct);
    const result = settleInvestments(ordered.investment, ordered.uro, NOW);
    expect(result.settledList).toHaveLength(1);
    expect(result.settledList[0]).toMatchObject({ dateKey: YESTERDAY, delta: expectedDelta, returnPct: market.returnPct });
    expect(uroBalance(result.uro)).toBe(200 + expectedDelta);
    expect(investmentEntry(result.investment, YESTERDAY).settled).toBe(true);
  });

  it('does not settle today or already settled records (idempotent)', () => {
    const ordered = orderedYesterday();
    const once = settleInvestments(ordered.investment, ordered.uro, NOW);
    const twice = settleInvestments(once.investment, once.uro, NOW);
    expect(twice.settledList).toHaveLength(0);
    expect(uroBalance(twice.uro)).toBe(uroBalance(once.uro));
    const todayOrder = placeInvestmentOrder({}, { earned: 50, spent: 0 }, { dir: 'up', stake: 10 }, NOW);
    expect(settleInvestments(todayOrder.investment, todayOrder.uro, NOW).settledList).toHaveLength(0);
  });

  it('settles watch guesses with no uro movement but a hit verdict', () => {
    const ordered = placeInvestmentOrder({}, { earned: 0, spent: 0 }, { dir: 'up', watch: true }, NOW - 24 * 60 * 60 * 1000);
    const result = settleInvestments(ordered.investment, ordered.uro, NOW);
    expect(result.settledList).toHaveLength(1);
    expect(result.settledList[0].delta).toBe(0);
    expect(uroBalance(result.uro)).toBe(0);
    const market = investmentMarketFor(YESTERDAY);
    expect(result.settledList[0].hit).toBe(market.returnPct > 0 ? true : (market.returnPct < 0 ? false : null));
  });

  it('returns the full escrow even when the stake was lowered after ordering', () => {
    const first = placeInvestmentOrder({}, { earned: 120, spent: 0 }, { dir: 'up', stake: 100 }, NOW - 24 * 60 * 60 * 1000);
    const lowered = placeInvestmentOrder(first.investment, first.uro, { dir: 'up', stake: 30 }, NOW - 23 * 60 * 60 * 1000);
    const result = settleInvestments(lowered.investment, lowered.uro, NOW);
    const market = investmentMarketFor(YESTERDAY);
    const expectedDelta = investmentSettleDelta(30, 'up', market.returnPct);
    expect(uroBalance(result.uro)).toBe(120 + expectedDelta);
  });

  it('refunds escrow left on a legacy watch record at settlement', () => {
    const legacy = {
      [YESTERDAY]: { dir: 'up', stake: 0, escrow: 100, watch: true, orderedAt: NOW - 24 * 60 * 60 * 1000, settled: false, delta: null, settledAt: null }
    };
    const result = settleInvestments(legacy, { earned: 212, spent: 100 }, NOW);
    expect(uroBalance(result.uro)).toBe(212);
    expect(result.settledList[0].delta).toBe(0);
  });
});

describe('mergeInvestment (cross-device)', () => {
  it('order on device A settles on device B exactly once after sync', () => {
    // A が昨日注文して公開 → B が取り込んで精算 → A が B の精算済みを取り込む
    const a = placeInvestmentOrder({}, { earned: 200, spent: 0 }, { dir: 'down', stake: 100 }, NOW - 24 * 60 * 60 * 1000);
    const bInvestment = mergeInvestment({}, a.investment);
    const bUro = { earned: Math.max(200, a.uro.earned), spent: Math.max(0, a.uro.spent) };
    const bSettled = settleInvestments(bInvestment, bUro, NOW);
    const aMerged = mergeInvestment(a.investment, bSettled.investment);
    const aUro = {
      earned: Math.max(a.uro.earned, bSettled.uro.earned),
      spent: Math.max(a.uro.spent, bSettled.uro.spent)
    };
    // A 側で再精算しても二重払いにならない
    const aSettled = settleInvestments(aMerged, aUro, NOW);
    expect(aSettled.settledList).toHaveLength(0);
    expect(uroBalance(aSettled.uro)).toBe(uroBalance(bSettled.uro));
  });

  it('switching staked to watch on device A and merging with device B old stake never double-refunds', () => {
    const t0 = NOW - 24 * 60 * 60 * 1000;
    const bOld = placeInvestmentOrder({}, { earned: 212, spent: 0 }, { dir: 'up', stake: 100 }, t0);
    const aSwitched = placeInvestmentOrder(bOld.investment, bOld.uro, { dir: 'up', watch: true }, t0 + 60_000);
    const mergedInv = mergeInvestment(aSwitched.investment, bOld.investment);
    const mergedUro = {
      earned: Math.max(aSwitched.uro.earned, bOld.uro.earned),
      spent: Math.max(aSwitched.uro.spent, bOld.uro.spent)
    };
    expect(investmentEntry(mergedInv, YESTERDAY)).toMatchObject({ watch: true, stake: 0, escrow: 100 });
    expect(mergedUro).toEqual({ earned: 212, spent: 100 });
    const settled = settleInvestments(mergedInv, mergedUro, NOW);
    expect(settled.settledList).toHaveLength(1);
    expect(settled.settledList[0].delta).toBe(0);
    expect(uroBalance(settled.uro)).toBe(212);
    // 再精算しても増えない
    expect(uroBalance(settleInvestments(settled.investment, settled.uro, NOW).uro)).toBe(212);
  });

  it('concurrent staked order on device A and watch order on device B conserve balance at settlement', () => {
    const t0 = NOW - 24 * 60 * 60 * 1000;
    const aStaked = placeInvestmentOrder({}, { earned: 212, spent: 0 }, { dir: 'up', stake: 100 }, t0);
    const bWatch = placeInvestmentOrder({}, { earned: 212, spent: 0 }, { dir: 'down', watch: true }, t0 + 60_000);
    const mergedInv = mergeInvestment(aStaked.investment, bWatch.investment);
    const mergedUro = {
      earned: Math.max(aStaked.uro.earned, bWatch.uro.earned),
      spent: Math.max(aStaked.uro.spent, bWatch.uro.spent)
    };
    expect(investmentEntry(mergedInv, YESTERDAY)).toMatchObject({ watch: true, dir: 'down', stake: 0, escrow: 100 });
    const settled = settleInvestments(mergedInv, mergedUro, NOW);
    expect(settled.settledList).toHaveLength(1);
    expect(settled.settledList[0].delta).toBe(0);
    expect(uroBalance(settled.uro)).toBe(212);
  });

  it('settled beats unsettled, later order wins, escrow keeps the max', () => {
    const unsettled = { [YESTERDAY]: { dir: 'up', stake: 30, escrow: 100, watch: false, orderedAt: 2000, settled: false, delta: null, settledAt: null } };
    const settled = { [YESTERDAY]: { dir: 'down', stake: 100, escrow: 100, watch: false, orderedAt: 1000, settled: true, delta: -12, settledAt: 3000 } };
    const merged = mergeInvestment(unsettled, settled);
    expect(investmentEntry(merged, YESTERDAY)).toMatchObject({ dir: 'down', stake: 100, settled: true, delta: -12 });

    const older = { [TODAY]: { dir: 'up', stake: 100, escrow: 100, watch: false, orderedAt: 1000, settled: false, delta: null, settledAt: null } };
    const newer = { [TODAY]: { dir: 'down', stake: 30, escrow: 30, watch: false, orderedAt: 2000, settled: false, delta: null, settledAt: null } };
    const merged2 = mergeInvestment(older, newer);
    // 新しい注文が勝つが、預け金は spent の max 統合に合わせて大きい方を残す
    expect(investmentEntry(merged2, TODAY)).toMatchObject({ dir: 'down', stake: 30, escrow: 100 });
  });

  it('keeps only the newest 30 days and drops malformed entries', () => {
    const input = {};
    for (let i = 0; i < 40; i++) {
      const d = new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10);
      input[d] = { dir: 'up', stake: 10, escrow: 10, watch: false, orderedAt: i, settled: true, delta: 1, settledAt: i };
    }
    input['not-a-date'] = { dir: 'up', stake: 10, orderedAt: 1 };
    input['2026-12-25'] = { dir: 'sideways', stake: 10, orderedAt: 1 };
    const clean = sanitizeInvestment(input);
    expect(Object.keys(clean)).toHaveLength(30);
    expect(clean['not-a-date']).toBeUndefined();
    expect(clean['2026-12-25']).toBeUndefined();
  });
});

describe('investmentStats / investmentHistory', () => {
  it('derives plays, wins, net and streak from settled records', () => {
    const inv = {
      '2026-12-18': { dir: 'up', stake: 30, escrow: 30, watch: false, orderedAt: 1, settled: true, delta: 5, settledAt: 2 },
      '2026-12-19': { dir: 'up', stake: 30, escrow: 30, watch: false, orderedAt: 3, settled: true, delta: -4, settledAt: 4 },
      '2026-12-20': { dir: 'down', stake: 100, escrow: 100, watch: false, orderedAt: 5, settled: true, delta: 20, settledAt: 6 },
      '2026-12-21': { dir: 'up', stake: 10, escrow: 10, watch: false, orderedAt: 7, settled: true, delta: 2, settledAt: 8 },
      [TODAY]: { dir: 'up', stake: 10, escrow: 10, watch: false, orderedAt: 9, settled: false, delta: null, settledAt: null }
    };
    const stats = investmentStats(inv);
    expect(stats).toMatchObject({ plays: 4, wins: 3, losses: 1, best: 20, net: 23, streak: 2 });
    const history = investmentHistory(inv, 2);
    expect(history.map(h => h.dateKey)).toEqual(['2026-12-21', '2026-12-20']);
    expect(history[0].returnPct).toBe(investmentMarketFor('2026-12-21').returnPct);
  });

  it('today key helper agrees with jstDateKey', () => {
    expect(jstDateKey(NOW)).toBe(TODAY);
  });
});

describe('investment monthly aggregates (record pack)', () => {
  const settled = (delta, extra = {}) => ({
    dir: 'up', stake: 30, escrow: 30, watch: false,
    orderedAt: 1, settled: true, delta, settledAt: 2, ...extra
  });

  it('derives December 2026 from records, including watch guesses', () => {
    const market21 = investmentMarketFor('2026-12-21');
    const hitDir = market21.returnPct >= 0 ? 'up' : 'down';
    const inv = {
      '2026-12-21': settled(5),
      '2026-12-22': settled(-3),
      '2026-12-23': settled(0),
      '2026-12-24': settled(0, { watch: true, stake: 0, escrow: 0, dir: hitDir }),
      '2026-12-25': { dir: 'up', stake: 10, escrow: 10, watch: false, orderedAt: 3, settled: false, delta: null, settledAt: null }
    };
    const { monthly, fullMonths } = investmentMonthlyFromRecords(inv);
    expect(fullMonths).toContain('2026-12');
    expect(monthly['2026-12']).toEqual({
      orders: 3, wins: 1, losses: 1, draws: 1, net: 2, watchOrders: 1, watchHits: 1
    });
    // 未精算の注文だけの月も集計の器はできる（12月分の拾い上げ）
    const pendingOnly = refreshInvestmentMonthly({}, {
      '2026-12-21': { dir: 'down', stake: 10, escrow: 30, watch: false, orderedAt: 1, settled: false, delta: null, settledAt: null }
    });
    expect(pendingOnly['2026-12']).toMatchObject({ orders: 0, net: 0 });
  });

  it('refresh is idempotent and totals add up across months', () => {
    const inv = {
      '2026-12-21': settled(5),
      '2027-01-05': settled(-2),
      '2027-01-06': settled(7)
    };
    const once = refreshInvestmentMonthly({}, inv);
    const twice = refreshInvestmentMonthly(once, inv);
    expect(twice).toEqual(once);
    expect(investmentMonthlyTotals(once)).toEqual({
      orders: 3, wins: 2, losses: 1, draws: 0, net: 10, watchOrders: 0, watchHits: 0
    });
    // 保存済み集計の異常値は整える（的中数が注文数を超えない）
    expect(sanitizeInvestmentMonthly({
      '2026-12': { orders: 1, wins: 5, losses: 0, draws: 0, net: 3, watchOrders: 1, watchHits: 9 },
      'bad': { orders: 9 }
    })).toEqual({
      '2026-12': { orders: 5, wins: 5, losses: 0, draws: 0, net: 3, watchOrders: 1, watchHits: 1 }
    });
  });

  it('keeps a saved full month when records have been pruned to a partial month', () => {
    const savedDec = { orders: 3, wins: 2, losses: 1, draws: 0, net: 10, watchOrders: 0, watchHits: 0 };
    // 記録は直近30件: 12/31 の1件＋1月の29件（12月は一部しか残っていない）
    const inv = { '2026-12-31': settled(-4) };
    for (let d = 1; d <= 29; d++) {
      inv[`2027-01-${String(d).padStart(2, '0')}`] = settled(1);
    }
    const { fullMonths } = investmentMonthlyFromRecords(inv);
    expect(fullMonths).not.toContain('2026-12');
    expect(fullMonths).toContain('2027-01');
    const merged = mergeInvestmentMonthly({ '2026-12': savedDec }, {}, inv);
    // 12月は保存済み（完全な方）が残り、1月は再計算が正になる
    expect(merged['2026-12']).toEqual(savedDec);
    expect(merged['2027-01']).toMatchObject({ orders: 29, wins: 29, net: 29 });
    // 記録が完全に消えた月も保存済み集計で残る
    const gone = mergeInvestmentMonthly({ '2026-12': savedDec }, {}, {});
    expect(gone['2026-12']).toEqual(savedDec);
  });
});
