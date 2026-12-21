// ============================================================================
// ウーロ投資: 架空の運営が相手の投資ごっこ（ベータ試行）
//
// 相場は JST 日付で決定的に決まり、全員同じ。「今日は下がる日だったね」と
// 同じ空を見上げる形。本番とベータで相場は同じ、財布は環境別
// （コインイベントと同じ扱い。記録は環境ごとのプロフィールに入る）。
//
// 相場モデル（試作シミュレーション 90日×2000市場 で調整済み）:
//   変動率% = ノイズ(-24〜+24) + 風(-8/0/+8) + にぎわい(-6/0/+6)、上限±40
//   大荒れの日（約12日に1回）: 変動×1.8、上限±70（荒れることは分かるが向きは不明）
// ヒント:
//   風向き: その日の風成分を7割の正確さで示す
//   にぎわい: にぎわい成分そのもの（統計で公開済みの材料として読める）
//
// 注文と精算:
//   その日のうちに「あがる／さがる」と賭け金（上限100・残高まで）を決める。
//   賭け金は注文時に spent へ預け（エスクロー）、翌日以降の入場時に
//   「預け金＋増減」を earned へ返す。増減 = 賭け金 × 変動率（向きが逆なら
//   マイナス）。変動率は最大±70%なので払い戻しがマイナスになることはない。
//   注文はその日のうちなら変更可（後から発行した方が勝つ）。賭け金を下げても
//   預け金は減らさない（spent は max 統合のため減額が他端末で巻き戻る。
//   預け金は精算で全額戻るので損にはならない）。
//   見学予想: ウーロを使わず方向だけ予想する（残高不足の日でも参加できる。
//   精算で当たり／はずれだけ記録する）。
//
// 端末同期:
//   記録は日付キーで統合する。精算済みが未精算に勝ち、同格なら注文時刻の
//   新しい方が勝つ。預け金は両者の大きい方を残す（spent の max 統合と
//   つじつまを合わせるため）。精算は入場時の同期（他端末分の取り込み）の
//   後で行うので、「注文した端末と精算する端末が違う」場合も二重払いに
//   ならない。両端末が未同期のまま別々の注文を精算した稀な競合では、
//   earned/spent の max 統合が大きい方の精算に寄る（既知の残余リスク）。
// ============================================================================

import { jstDateKey, sanitizeUro, uroBalance, URO_COUNTER_MAX } from './urouro-equipment.js';

/** 賭け金の上限（ウーロ） */
export const INVEST_MAX_STAKE = 100;
/** 賭け金の選択肢 */
export const INVEST_STAKE_CHOICES = [10, 30, 100];
/** 投資記録を保持する日数（直近分だけ残す） */
export const INVEST_KEEP_DAYS = 30;

const INVEST_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const INVEST_DIR_UP = 'up';
const INVEST_DIR_DOWN = 'down';

// FNV-1a ハッシュ（既存の決定的生成と同じ流儀）。下位ビットの偏りを
// 避けるため、乗算で散らしてから 0〜1 に落とす（おみくじと同じ手当て）。
function investU01(key) {
  let hash = 2166136261;
  const src = String(key || '');
  for (let i = 0; i < src.length; i++) {
    hash ^= src.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) * 2654435761 >>> 0) / 4294967296;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * その日（JST日付キー）の相場。決定的で全員同じ。
 * returnPct は小数2桁に丸めた変動率（%）。精算はこの丸めた値で行う
 * （表示と精算を一致させるため）。
 */
export function investmentMarketFor(dateKey) {
  const date = String(dateKey || '');
  if (!INVEST_DATE_PATTERN.test(date)) return null;
  const noise = -24 + 48 * investU01(`uro-invest:noise:${date}`);
  const windU = investU01(`uro-invest:wind:${date}`);
  const wind = windU < 0.3 ? -8 : (windU > 0.7 ? 8 : 0);
  const crowdU = investU01(`uro-invest:crowd:${date}`);
  const crowd = crowdU < 0.3 ? -6 : (crowdU > 0.7 ? 6 : 0);
  const storm = investU01(`uro-invest:storm:${date}`) < (1 / 12);
  let r = clamp(noise + wind + crowd, -40, 40);
  if (storm) r = clamp(r * 1.8, -70, 70);
  const returnPct = Math.round(r * 100) / 100;
  // 風向きヒント: 7割は本当の風、3割は外れる（風0の日は ±8 のどちらか）
  let windHint;
  if (investU01(`uro-invest:windhint:${date}`) < 0.7) {
    windHint = wind;
  } else if (wind !== 0) {
    windHint = -wind;
  } else {
    windHint = investU01(`uro-invest:windhint2:${date}`) < 0.5 ? 8 : -8;
  }
  return { date, returnPct, wind, crowd, storm, windHint, crowdHint: crowd };
}

/**
 * 精算の増減（ウーロ）。賭け金 × 変動率を向きで符号付けし、
 * 四捨五入（0.5 は絶対値の大きい方へ）する。損失は賭け金全額が下限。
 */
export function investmentSettleDelta(stake, dir, returnPct) {
  const s = Math.max(0, Math.min(INVEST_MAX_STAKE, Math.floor(Number(stake) || 0)));
  const r = Number(returnPct);
  if (s <= 0 || !Number.isFinite(r)) return 0;
  let d = s * r / 100;
  if (dir === INVEST_DIR_DOWN) d = -d;
  const delta = d >= 0 ? Math.floor(d + 0.5) : -Math.floor(-d + 0.5);
  return Math.max(-s, delta);
}

/** 予想が当たったか。変動0の日は null（当たりでもはずれでもない） */
export function investmentHit(dir, returnPct) {
  const r = Number(returnPct);
  if (!Number.isFinite(r) || r === 0) return null;
  return r > 0 ? dir === INVEST_DIR_UP : dir === INVEST_DIR_DOWN;
}

function sanitizeInvestmentEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const dir = raw.dir === INVEST_DIR_DOWN ? INVEST_DIR_DOWN : (raw.dir === INVEST_DIR_UP ? INVEST_DIR_UP : null);
  if (!dir) return null;
  const watch = raw.watch === true;
  const stakeNum = Number(raw.stake);
  const stake = watch ? 0 : (Number.isFinite(stakeNum)
    ? clamp(Math.floor(stakeNum), 0, INVEST_MAX_STAKE)
    : 0);
  if (!watch && stake <= 0) return null;
  const escrowNum = Number(raw.escrow);
  const escrow = watch ? 0 : (Number.isFinite(escrowNum)
    ? clamp(Math.floor(escrowNum), stake, INVEST_MAX_STAKE)
    : stake);
  const orderedAt = Number.isFinite(Number(raw.orderedAt)) ? Math.max(0, Math.floor(Number(raw.orderedAt))) : 0;
  const settled = raw.settled === true;
  let delta = null;
  let settledAt = null;
  if (settled) {
    const d = Number(raw.delta);
    delta = Number.isFinite(d) ? clamp(Math.floor(d), -INVEST_MAX_STAKE, INVEST_MAX_STAKE) : 0;
    const sa = Number(raw.settledAt);
    settledAt = Number.isFinite(sa) ? Math.max(0, Math.floor(sa)) : 0;
  }
  return { dir, stake, escrow, watch, orderedAt, settled, delta, settledAt };
}

export function sanitizeInvestment(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  const entries = [];
  for (const [dateKey, entryRaw] of Object.entries(input)) {
    if (!INVEST_DATE_PATTERN.test(String(dateKey))) continue;
    const entry = sanitizeInvestmentEntry(entryRaw);
    if (!entry) continue;
    entries.push([dateKey, entry]);
  }
  entries.sort((a, b) => (a[0] < b[0] ? 1 : -1));
  for (const [dateKey, entry] of entries.slice(0, INVEST_KEEP_DAYS)) {
    out[dateKey] = entry;
  }
  return out;
}

/**
 * 同じ日の記録2件のうち残す方。精算済みが未精算に勝ち、同格なら
 * 注文時刻の新しい方。預け金は両者の大きい方を残す
 * （spent の max 統合で預けた分が残るため、精算で全額返す）。
 */
function betterInvestmentEntry(a, b) {
  if (!a) return b;
  if (!b) return a;
  let winner;
  if (a.settled !== b.settled) {
    winner = a.settled ? a : b;
  } else if (a.orderedAt !== b.orderedAt) {
    winner = a.orderedAt > b.orderedAt ? a : b;
  } else if ((a.settledAt || 0) !== (b.settledAt || 0)) {
    winner = (a.settledAt || 0) > (b.settledAt || 0) ? a : b;
  } else {
    winner = a.stake >= b.stake ? a : b;
  }
  return { ...winner, escrow: Math.max(a.escrow, b.escrow) };
}

/** 投資記録同士を日付ごとに統合する */
export function mergeInvestment(a, b) {
  const merged = { ...sanitizeInvestment(a) };
  for (const [dateKey, entry] of Object.entries(sanitizeInvestment(b))) {
    merged[dateKey] = betterInvestmentEntry(merged[dateKey], entry);
  }
  return sanitizeInvestment(merged);
}

/** その日の記録（無ければ null） */
export function investmentEntry(investment, dateKey) {
  const clean = sanitizeInvestment(investment);
  return Object.prototype.hasOwnProperty.call(clean, dateKey) ? clean[dateKey] : null;
}

/**
 * 今日の注文を置く（変更も同じ経路）。賭け金は spent へ預ける。
 * 預け金の増分だけ spent を増やす（下げても預け金は減らさない）。
 * 返り値: { ok, reason, investment, uro }
 * reason: 'settled'（精算済みの日）/ 'insufficient'（残高不足）/
 *         'invalid'（向き・賭け金・日付が不正）
 */
export function placeInvestmentOrder(investment, uro, order, nowMs = Date.now()) {
  const cleanInvestment = sanitizeInvestment(investment);
  const cleanUro = sanitizeUro(uro);
  const fail = (reason) => ({ ok: false, reason, investment: cleanInvestment, uro: cleanUro });
  const dir = order && order.dir === INVEST_DIR_DOWN ? INVEST_DIR_DOWN
    : (order && order.dir === INVEST_DIR_UP ? INVEST_DIR_UP : null);
  if (!dir) return fail('invalid');
  const watch = !!(order && order.watch);
  const today = jstDateKey(nowMs);
  const prev = cleanInvestment[today] || null;
  if (prev && prev.settled) return fail('settled');
  let stake = 0;
  if (!watch) {
    const stakeNum = Number(order && order.stake);
    if (!Number.isFinite(stakeNum)) return fail('invalid');
    stake = clamp(Math.floor(stakeNum), 0, INVEST_MAX_STAKE);
    if (stake <= 0) return fail('invalid');
  }
  const prevEscrow = prev ? prev.escrow : 0;
  const escrow = Math.max(prevEscrow, stake);
  const escrowDiff = escrow - prevEscrow;
  if (escrowDiff > uroBalance(cleanUro)) return fail('insufficient');
  const nextUro = escrowDiff > 0
    ? sanitizeUro({ earned: cleanUro.earned, spent: Math.min(URO_COUNTER_MAX, cleanUro.spent + escrowDiff) })
    : cleanUro;
  const entry = {
    dir,
    stake,
    escrow,
    watch,
    orderedAt: Math.max(0, Math.floor(Number(nowMs) || 0)),
    settled: false,
    delta: null,
    settledAt: null
  };
  return {
    ok: true,
    reason: null,
    investment: sanitizeInvestment({ ...cleanInvestment, [today]: entry }),
    uro: nextUro
  };
}

/**
 * 今日より前の未精算記録を精算する。払い戻し（預け金＋増減）を earned へ。
 * 見学予想は増減なしで当たり／はずれだけ確定する。
 * 返り値: { investment, uro, settledList }
 * settledList: [{ dateKey, dir, stake, watch, returnPct, delta, hit }]
 */
export function settleInvestments(investment, uro, nowMs = Date.now()) {
  const cleanInvestment = sanitizeInvestment(investment);
  const cleanUro = sanitizeUro(uro);
  const today = jstDateKey(nowMs);
  const next = { ...cleanInvestment };
  const settledList = [];
  let earned = cleanUro.earned;
  const dates = Object.keys(next).sort();
  for (const dateKey of dates) {
    if (dateKey >= today) continue;
    const entry = next[dateKey];
    if (!entry || entry.settled) continue;
    const market = investmentMarketFor(dateKey);
    if (!market) continue;
    const delta = entry.watch ? 0 : investmentSettleDelta(entry.stake, entry.dir, market.returnPct);
    const payout = entry.watch ? 0 : entry.escrow + delta;
    if (payout > 0) earned = Math.min(URO_COUNTER_MAX, earned + payout);
    next[dateKey] = {
      ...entry,
      settled: true,
      delta,
      settledAt: Math.max(0, Math.floor(Number(nowMs) || 0))
    };
    settledList.push({
      dateKey,
      dir: entry.dir,
      stake: entry.stake,
      watch: entry.watch,
      returnPct: market.returnPct,
      delta,
      hit: investmentHit(entry.dir, market.returnPct)
    });
  }
  return {
    investment: sanitizeInvestment(next),
    uro: sanitizeUro({ earned, spent: cleanUro.spent }),
    settledList
  };
}

/**
 * 記録から導く集計（直近30日分）。純増減は max 統合のカウンタに
 * マイナスを持ち込まないため、ここで日付記録から導出する。
 * streak は賭け参加の直近からの連勝数（見学予想は数えない）。
 */
export function investmentStats(investment) {
  const clean = sanitizeInvestment(investment);
  const dates = Object.keys(clean).sort();
  let plays = 0;
  let wins = 0;
  let losses = 0;
  let best = 0;
  let net = 0;
  let watchPlays = 0;
  let watchHits = 0;
  const stakeResults = [];
  for (const dateKey of dates) {
    const entry = clean[dateKey];
    if (!entry.settled) continue;
    if (entry.watch) {
      watchPlays += 1;
      const market = investmentMarketFor(dateKey);
      if (market && investmentHit(entry.dir, market.returnPct) === true) watchHits += 1;
      continue;
    }
    plays += 1;
    net += entry.delta || 0;
    if ((entry.delta || 0) > 0) wins += 1;
    else if ((entry.delta || 0) < 0) losses += 1;
    if ((entry.delta || 0) > best) best = entry.delta || 0;
    stakeResults.push(entry.delta || 0);
  }
  let streak = 0;
  for (let i = stakeResults.length - 1; i >= 0; i--) {
    if (stakeResults[i] > 0) streak += 1;
    else break;
  }
  return { plays, wins, losses, best, net, watchPlays, watchHits, streak };
}

/** 直近の精算済み記録（新しい順）。履歴表示用 */
export function investmentHistory(investment, limit = 7) {
  const clean = sanitizeInvestment(investment);
  return Object.keys(clean)
    .sort()
    .reverse()
    .filter(dateKey => clean[dateKey].settled)
    .slice(0, Math.max(0, Math.floor(Number(limit) || 0)))
    .map(dateKey => {
      const entry = clean[dateKey];
      const market = investmentMarketFor(dateKey);
      return {
        dateKey,
        dir: entry.dir,
        stake: entry.stake,
        watch: entry.watch,
        delta: entry.delta || 0,
        returnPct: market ? market.returnPct : 0,
        hit: market ? investmentHit(entry.dir, market.returnPct) : null
      };
    });
}
