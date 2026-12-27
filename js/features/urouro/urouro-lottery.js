// ============================================================================
// うろくじ: ウーロ投資と連動する毎月の抽選（ベータ試行）
//
// 仕組み（べったん決定 2026-12-21）:
//   抽選は暦月単位。その月の対象期間（1日〜月末前日。2026年12月だけ
//   12/21開始）に投資・ドロップで集めたうろくじが対象。発表は月末の夜
//   （最終日21:00 JST）で、看板のお知らせを開いた時に判明する。
//   12月は「年末ジャンボうろくじ」で賞品が特大になる。
//
//   入手: 投資の賭け金で枚数が決まる（10ウーロ=1枚、30=2枚、100=3枚、300=4枚）。
//   見学予想は対象外。注文を変更した場合はその日の最終賭け金で枚数が
//   確定する（番号は先頭から残る）。広場のドロップでもまれに落ちる
//   （1日1枚まで）。
//   番号: 1枚ごとに4桁。「pubkey＋年月＋何枚目＋入手経路」で決定的に生成し、
//   月ごとに振り直す。番号の被りは本物の宝くじ方式で許容する
//   （同じ番号の人は全員当選）。
//   抽選: 発行済みの全うろくじ番号の中から決定的に引く（シードは年月＋
//   発行済み番号列のハッシュ）。発行済みから引くので当選者は必ず出る。
//   1等1本・2等3本・3等10本（番号単位）。
//   賞品: 通常月はウーロのみ（1等300／2等100／3等30）。
//   12月は 1等1000＋金のうろくじ／2等300＋銀／3等100＋銅、
//   宝くじを持っていた人は全員、参加賞の「はずれうろくじ」がもらえる
//   （当選者は等賞アイテムが参加の証を兼ねる）。
//
// 保存と同期:
//   投資分の券は投資記録（investment）から導出する。注文の変更で賭け金が
//   下がれば枚数も減る形が、投資記録の統合規則（注文時刻の新しい方が勝つ）
//   でそのまま成立するため、別途保存しない。投資記録は直近30日分なので、
//   月を跨いだ判明は発表後30日以内なら母集団が安定する。それを過ぎた
//   未判明の月は母集団が痩せることがある（既知の残余リスク）。
//   ドロップ分と受け取りフラグだけを lottery として月ごとに保存する
//   （kind:30078 content v:9）。受け取り時に当選番号と自分の番号を
//   スナップショットするので、過去月の結果は後から見返せる。
//   ウーロの付与は earned の max 統合に乗るので、2端末が同時に
//   受け取っても二重にはならない（大きい方に寄る）。
//
// 抽選の母集団:
//   発行済み番号の全体はリレー上の全プロフィールから集める（表示側の仕事）。
//   このモジュールは「番号列を受け取って当選番号を引く」純粋計算だけを持つ。
//   母集団が端末で食い違うと当選番号も食い違うため、受け取り済みフラグで
//   一度判明した結果を固定する。
// ============================================================================

import { jstDateKey } from './urouro-equipment.js';
import { sanitizeInvestment } from './urouro-investment.js';

/** うろくじドロップの itemId（装備アイテムではない。コインと同じ扱い） */
export const LOTTERY_DROP_ID = 'lottery-ticket';
/** ドロップでうろくじが出る確率（ドロップ1回あたり。かなり希少） */
export const LOTTERY_DROP_CHANCE = 0.03;
/** 当選本数（等 → 本数） */
export const LOTTERY_WIN_COUNTS = { 1: 1, 2: 3, 3: 10 };
/** 参加賞アイテム id（12月のみ） */
export const LOTTERY_PARTICIPATION_ITEM_ID = 'lottery-hazure';
/** 受け取り記録を保持する月数（直近分だけ残す） */
export const LOTTERY_KEEP_MONTHS = 6;

const LOTTERY_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const LOTTERY_MONTH_PATTERN = /^\d{4}-\d{2}$/;
const LOTTERY_NUMBER_PATTERN = /^\d{4}$/;

function pad2(n) {
  return String(n).padStart(2, '0');
}

/** 'YYYY-MM' 形式の月キー */
export function lotteryMonthKey(year, month) {
  return `${year}-${pad2(month)}`;
}

/** 月キーを前後にずらす */
export function lotteryShiftMonth(monthKey, delta) {
  if (!LOTTERY_MONTH_PATTERN.test(String(monthKey || ''))) return null;
  const y = Number(monthKey.slice(0, 4));
  const m = Number(monthKey.slice(5, 7));
  const total = y * 12 + (m - 1) + Math.floor(Number(delta) || 0);
  return lotteryMonthKey(Math.floor(total / 12), (total % 12) + 1);
}

/**
 * その月のうろくじ設定。対象期間は1日〜月末前日、発表は最終日21:00 JST。
 * 2026年12月だけ開始が12/21（機能開始日。今日の注文から遡って付く）。
 * 12月は年末ジャンボで賞品が特大になる。
 */
export function lotteryConfigForMonth(year, month) {
  const y = Math.floor(Number(year));
  const m = Math.floor(Number(month));
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return null;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const monthKey = lotteryMonthKey(y, m);
  const jumbo = m === 12;
  const startDay = (y === 2026 && m === 12) ? 21 : 1;
  return {
    year: y,
    month: m,
    monthKey,
    jumbo,
    startDate: `${monthKey}-${pad2(startDay)}`,
    endDate: `${monthKey}-${pad2(lastDay - 1)}`,
    announceDate: `${monthKey}-${pad2(lastDay)}`,
    // 最終日 21:00 JST = 12:00 UTC
    announceAtMs: Date.UTC(y, m - 1, lastDay, 12, 0, 0),
    prizes: jumbo
      ? {
        1: { uro: 1000, itemId: 'lottery-gold' },
        2: { uro: 300, itemId: 'lottery-silver' },
        3: { uro: 100, itemId: 'lottery-bronze' }
      }
      : {
        1: { uro: 300, itemId: null },
        2: { uro: 100, itemId: null },
        3: { uro: 30, itemId: null }
      }
  };
}

/** 月キーから設定を引く */
export function lotteryConfigForMonthKey(monthKey) {
  if (!LOTTERY_MONTH_PATTERN.test(String(monthKey || ''))) return null;
  return lotteryConfigForMonth(Number(monthKey.slice(0, 4)), Number(monthKey.slice(5, 7)));
}

/** nowMs が属する月の設定 */
export function lotteryConfigAt(nowMs = Date.now()) {
  const today = jstDateKey(nowMs);
  return lotteryConfigForMonthKey(today.slice(0, 7));
}

/** その日がその月の対象期間（うろくじが付く日）か */
export function isLotteryWindowDate(dateKey, config) {
  if (!config || !LOTTERY_DATE_PATTERN.test(String(dateKey || ''))) return false;
  return dateKey >= config.startDate && dateKey <= config.endDate;
}

/** 賭け金 → うろくじ枚数（10=1枚、30=2枚、100=3枚、300=4枚） */
export function lotteryTicketsForStake(stake) {
  const s = Math.floor(Number(stake) || 0);
  if (s >= 300) return 4;
  if (s >= 100) return 3;
  if (s >= 30) return 2;
  if (s >= 10) return 1;
  return 0;
}

// FNV-1a ハッシュ（投資・おみくじと同じ流儀）。
// 最後の乗算は Math.imul で正確に行う（float 乗算だと積が 2^53 を超えて
// 下位ビットが落ち、番号がほぼ16の倍数に寄ってしまう。v2.5.4 で修正）
function lotteryHash32(key) {
  let hash = 2166136261;
  const src = String(key || '');
  for (let i = 0; i < src.length; i++) {
    hash ^= src.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.imul(hash, 2654435761) >>> 0;
}

/**
 * うろくじ番号（4桁、ゼロ埋め）。pubkey＋年月＋何枚目＋入手経路で決定的。
 * 何枚目は入手経路ごとの月内通し番号。同じ入力では常に同じ番号になる。
 */
export function lotteryNumberFor(pubkey, monthKey, index, source) {
  const pk = String(pubkey || '').toLowerCase();
  const idx = Math.max(0, Math.floor(Number(index) || 0));
  const src = source === 'drop' ? 'drop' : 'invest';
  const n = lotteryHash32(`uro-lottery:${pk}:${monthKey}:${src}:${idx}`) % 10000;
  return String(n).padStart(4, '0');
}

/**
 * 投資記録から導くその月のうろくじ（対象期間内の注文だけ。見学予想は対象外）。
 * 番号の通し番号は日付順に振るので、注文変更で枚数が減っても先頭から残る。
 * 返り値: [{ n, date, src: 'invest', idx }]
 */
export function lotteryInvestTickets(pubkey, investment, config) {
  const tickets = [];
  if (!pubkey || !config) return tickets;
  const clean = sanitizeInvestment(investment);
  let idx = 0;
  for (const dateKey of Object.keys(clean).sort()) {
    if (!isLotteryWindowDate(dateKey, config)) continue;
    const entry = clean[dateKey];
    if (!entry || entry.watch) continue;
    const count = lotteryTicketsForStake(entry.stake);
    for (let i = 0; i < count; i++) {
      tickets.push({
        n: lotteryNumberFor(pubkey, config.monthKey, idx, 'invest'),
        date: dateKey,
        src: 'invest',
        idx
      });
      idx += 1;
    }
  }
  return tickets;
}

// ---- 保存状態（月ごとのドロップ分＋受け取りフラグ） ----
// 形: { months: { 'YYYY-MM': { drops: { 'YYYY-MM-DD': '0123' },
//        claimed: null | { tier, uro, at, winners, tickets } } } }
// tier: 0=参加賞のみ（12月）／はずれ（通常月）、1/2/3=等賞。
// winners / tickets は判明時点のスナップショット（過去月の見返し用）。

function sanitizeLotteryWinners(raw) {
  const out = { 1: [], 2: [], 3: [] };
  if (!raw || typeof raw !== 'object') return out;
  for (const tier of [1, 2, 3]) {
    const list = Array.isArray(raw[tier]) ? raw[tier] : (Array.isArray(raw[String(tier)]) ? raw[String(tier)] : []);
    out[tier] = list.map(n => String(n || '')).filter(n => LOTTERY_NUMBER_PATTERN.test(n)).slice(0, LOTTERY_WIN_COUNTS[tier]);
  }
  return out;
}

function sanitizeLotteryMonth(raw, config) {
  const out = { drops: {}, claimed: null };
  if (!raw || typeof raw !== 'object') return out;
  const drops = raw.drops && typeof raw.drops === 'object' ? raw.drops : {};
  for (const [dateKey, n] of Object.entries(drops)) {
    if (!LOTTERY_DATE_PATTERN.test(String(dateKey))) continue;
    if (config && !isLotteryWindowDate(dateKey, config)) continue;
    const num = String(n || '');
    if (!LOTTERY_NUMBER_PATTERN.test(num)) continue;
    out.drops[dateKey] = num;
  }
  const c = raw.claimed;
  if (c && typeof c === 'object') {
    const tier = Math.floor(Number(c.tier));
    if (tier >= 0 && tier <= 3) {
      out.claimed = {
        tier,
        uro: Math.max(0, Math.min(1000, Math.floor(Number(c.uro) || 0))),
        at: Math.max(0, Math.floor(Number(c.at) || 0)),
        winners: sanitizeLotteryWinners(c.winners),
        tickets: (Array.isArray(c.tickets) ? c.tickets : [])
          .map(n => String(n || '')).filter(n => LOTTERY_NUMBER_PATTERN.test(n)).slice(0, 200)
      };
    }
  }
  return out;
}

export function sanitizeLottery(input) {
  const out = { months: {} };
  if (!input || typeof input !== 'object') return out;
  let months = input.months && typeof input.months === 'object' ? input.months : null;
  if (!months && (input.drops || input.claimed)) {
    // 旧形（月なし）は2026年12月の分として読む
    months = { '2026-12': input };
  }
  if (!months) return out;
  const keys = Object.keys(months)
    .filter(k => LOTTERY_MONTH_PATTERN.test(k))
    .sort()
    .reverse()
    .slice(0, LOTTERY_KEEP_MONTHS);
  for (const monthKey of keys) {
    out.months[monthKey] = sanitizeLotteryMonth(months[monthKey], lotteryConfigForMonthKey(monthKey));
  }
  return out;
}

/** うろくじ状態同士を統合する。月ごとにドロップは和集合、受け取り済みが勝つ */
export function mergeLottery(a, b) {
  const ca = sanitizeLottery(a);
  const cb = sanitizeLottery(b);
  const months = {};
  const keys = new Set([...Object.keys(ca.months), ...Object.keys(cb.months)]);
  for (const monthKey of keys) {
    const ma = ca.months[monthKey] || { drops: {}, claimed: null };
    const mb = cb.months[monthKey] || { drops: {}, claimed: null };
    const drops = { ...ma.drops };
    for (const [dateKey, n] of Object.entries(mb.drops)) {
      // 同じ日のドロップ番号は決定的生成なので本来一致する。
      // 食い違ったら小さい方に寄せて安定させる（どちらも本人の番号として有効）
      if (!(dateKey in drops) || n < drops[dateKey]) drops[dateKey] = n;
    }
    let claimed = ma.claimed || mb.claimed;
    if (ma.claimed && mb.claimed) {
      // 両方受け取り済みなら早い方（最初に判明した結果）を残す
      claimed = ma.claimed.at <= mb.claimed.at ? ma.claimed : mb.claimed;
    }
    months[monthKey] = { drops, claimed };
  }
  return sanitizeLottery({ months });
}

/** その月の保存状態（無ければ空） */
export function lotteryMonthState(lottery, monthKey) {
  const clean = sanitizeLottery(lottery);
  return clean.months[monthKey] || { drops: {}, claimed: null };
}

/** その日にドロップうろくじを既に拾っているか */
export function lotteryHasDropOn(lottery, dateKey) {
  const monthKey = String(dateKey || '').slice(0, 7);
  return Object.prototype.hasOwnProperty.call(lotteryMonthState(lottery, monthKey).drops, dateKey);
}

/**
 * ドロップうろくじを拾った記録を足す。対象期間外・その日既に拾っている場合は
 * 変化なし。返り値: { lottery, ticket }（ticket は拾えたときだけ）
 */
export function recordLotteryDrop(lottery, pubkey, nowMs = Date.now(), config = lotteryConfigAt(nowMs)) {
  const clean = sanitizeLottery(lottery);
  const today = jstDateKey(nowMs);
  if (!pubkey || !config || !isLotteryWindowDate(today, config) || lotteryHasDropOn(clean, today)) {
    return { lottery: clean, ticket: null };
  }
  const month = lotteryMonthState(clean, config.monthKey);
  // 通し番号はその月のドロップ枚数（日付順の何枚目か）
  const idx = Object.keys(month.drops).filter(d => d < today).length;
  const n = lotteryNumberFor(pubkey, config.monthKey, idx, 'drop');
  const next = sanitizeLottery({
    months: {
      ...clean.months,
      [config.monthKey]: { drops: { ...month.drops, [today]: n }, claimed: month.claimed }
    }
  });
  return { lottery: next, ticket: { n, date: today, src: 'drop', idx } };
}

/** 自分のその月のうろくじ全部（投資分＋ドロップ分）。日付順、同じ日は投資分が先 */
export function lotteryMyTickets(pubkey, investment, lottery, config) {
  if (!config) return [];
  const tickets = lotteryInvestTickets(pubkey, investment, config);
  const month = lotteryMonthState(lottery, config.monthKey);
  const dropDates = Object.keys(month.drops).sort();
  dropDates.forEach((dateKey, idx) => {
    tickets.push({ n: month.drops[dateKey], date: dateKey, src: 'drop', idx });
  });
  tickets.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.src === b.src ? a.idx - b.idx : a.src === 'invest' ? -1 : 1)));
  return tickets;
}

// ---- 抽選 ----

/**
 * 発行済み番号列から当選番号を引く。番号単位で重複なく引く
 * （被り番号の持ち主は全員当選）。シードは年月＋番号列のハッシュなので、
 * 母集団が同じなら誰が計算しても同じ結果になる。
 * 返り値: { 1: ['0123'], 2: [...3本], 3: [...10本] }（母集団が少なければその分だけ）
 */
export function drawLotteryWinners(allNumbers, config) {
  const unique = [...new Set((Array.isArray(allNumbers) ? allNumbers : [])
    .map(n => String(n || ''))
    .filter(n => LOTTERY_NUMBER_PATTERN.test(n)))].sort();
  const result = { 1: [], 2: [], 3: [] };
  if (!unique.length || !config) return result;
  const seedBase = `uro-lottery-draw:${config.monthKey}:${lotteryHash32(unique.join(','))}`;
  // 決定的シャッフル（Fisher-Yates、ハッシュ連鎖で乱数を作る）
  const pool = [...unique];
  let state = lotteryHash32(seedBase);
  const nextU01 = () => {
    state = lotteryHash32(`${seedBase}:${state}`);
    return state / 4294967296;
  };
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(nextU01() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  let cursor = 0;
  for (const tier of [1, 2, 3]) {
    const count = LOTTERY_WIN_COUNTS[tier];
    result[tier] = pool.slice(cursor, cursor + count);
    cursor += count;
  }
  return result;
}

/**
 * 自分の当選判定。返り値: { tier, uro, itemId, matched: [当選した自分の番号] }
 * tier 0 ははずれ（12月は参加賞アイテム付き）。うろくじが無ければ null。
 */
export function lotteryResultFor(myTickets, winners, config) {
  const tickets = Array.isArray(myTickets) ? myTickets : [];
  if (!tickets.length || !config) return null;
  const myNumbers = new Set(tickets.map(t => t.n));
  for (const tier of [1, 2, 3]) {
    const matched = (winners && winners[tier] || []).filter(n => myNumbers.has(n));
    if (matched.length) {
      return { tier, uro: config.prizes[tier].uro, itemId: config.prizes[tier].itemId, matched };
    }
  }
  return {
    tier: 0,
    uro: 0,
    itemId: config.jumbo ? LOTTERY_PARTICIPATION_ITEM_ID : null,
    matched: []
  };
}

/** 発表時刻を過ぎているか */
export function lotteryAnnounced(config, nowMs = Date.now()) {
  return !!config && nowMs >= config.announceAtMs;
}

// ---- 当選番号の正本イベント ----
// 集計専用アカウント（うろうろ統計）が発表時刻に公開する kind:30078。
// d タグは月と環境で分け、content は JSON:
//   { v: 1, month: 'YYYY-MM', env: 'production' | 'beta',
//     winners: { '1': ['0123'], '2': [...], '3': [...] },
//     poolSize: 母集団の券総数, poolPlayers: 母集団の人数,
//     announcedAt: 発表時刻（ISO文字列） }
// 偽装防止のため pubkey を固定し、署名検証は呼び出し側（表示側）が行う。

/** 当選番号正本の発行者（うろうろ統計の集計専用鍵） */
export const LOTTERY_OFFICIAL_PUBKEY = '105985e3306801ddb571d36dce60f19460f79020515314971a1d3dd9570c3fd6';
/** 当選番号正本イベントの kind */
export const LOTTERY_OFFICIAL_KIND = 30078;

/** 当選番号正本イベントの d タグ（月・環境別） */
export function lotteryOfficialDTag(monthKey, beta = false) {
  if (!LOTTERY_MONTH_PATTERN.test(String(monthKey || ''))) return null;
  return `nokakoi/urouro/lottery/${monthKey}${beta ? '-beta' : ''}`;
}

/**
 * 当選番号正本イベントを検証して当選番号を取り出す。
 * pubkey・kind・d タグ・月・環境が一致し、1等の番号があるものだけを通す。
 * 署名検証は含まない（呼び出し側が verifyEvent で確認すること）。
 * 返り値: { 1: [...], 2: [...], 3: [...] } または null
 */
export function parseLotteryOfficialWinners(event, config, beta = false) {
  if (!event || !config) return null;
  if (String(event.pubkey || '').toLowerCase() !== LOTTERY_OFFICIAL_PUBKEY) return null;
  if (Number(event.kind) !== LOTTERY_OFFICIAL_KIND) return null;
  const dTag = (Array.isArray(event.tags) ? event.tags : [])
    .find(tag => Array.isArray(tag) && tag[0] === 'd');
  if (!dTag || dTag[1] !== lotteryOfficialDTag(config.monthKey, beta)) return null;
  let content;
  try {
    content = JSON.parse(String(event.content || ''));
  } catch (_e) {
    return null;
  }
  if (!content || typeof content !== 'object') return null;
  if (content.month !== config.monthKey) return null;
  if (content.env !== (beta ? 'beta' : 'production')) return null;
  const winners = sanitizeLotteryWinners(content.winners);
  if (!winners[1].length) return null;
  // 等をまたいだ番号の重複は不正として弾く（抽選は番号単位で重複なく引く）
  const seen = new Set();
  for (const tier of [1, 2, 3]) {
    for (const n of winners[tier]) {
      if (seen.has(n)) return null;
      seen.add(n);
    }
  }
  return winners;
}

// ---- 累計の要約（記録パック） ----
// lottery.months は直近数ヶ月しか残らないため、月ごとの要約を別に保存して
// 積み上げる。古い月が消えても累計は減らない。要約は判明（claimed）時に
// 確定し、発表後で判明前の月は券枚数のスナップショットだけ先に残す
// （対象期間が終わっていれば券は確定しているため）。

/** 累計要約を保持する月数（50年分） */
export const LOTTERY_CUMULATIVE_KEEP_MONTHS = 600;

function sanitizeLotteryMonthSummary(raw, config) {
  if (!raw || typeof raw !== 'object') return null;
  const ticketsNum = Number(raw.tickets);
  const tickets = Number.isFinite(ticketsNum)
    ? Math.max(0, Math.min(1000, Math.floor(ticketsNum)))
    : 0;
  if (tickets <= 0) return null;
  let tier = null;
  if (raw.tier !== null && raw.tier !== undefined) {
    const t = Math.floor(Number(raw.tier));
    if (t >= 0 && t <= 3) tier = t;
  }
  const uroNum = Number(raw.uro);
  const uro = tier === null
    ? 0
    : (Number.isFinite(uroNum) ? Math.max(0, Math.min(1000, Math.floor(uroNum))) : 0);
  const atNum = Number(raw.at);
  const at = tier === null
    ? 0
    : (Number.isFinite(atNum) ? Math.max(0, Math.floor(atNum)) : 0);
  return {
    tickets,
    tier,
    uro,
    participation: true,
    participationPrize: tier === 0 && !!(config && config.jumbo),
    at
  };
}

export function sanitizeLotteryCumulative(input) {
  const out = { months: {} };
  if (!input || typeof input !== 'object') return out;
  const months = input.months && typeof input.months === 'object' ? input.months : null;
  if (!months) return out;
  const keys = Object.keys(months)
    .filter(k => LOTTERY_MONTH_PATTERN.test(k))
    .sort()
    .reverse()
    .slice(0, LOTTERY_CUMULATIVE_KEEP_MONTHS);
  for (const monthKey of keys) {
    const summary = sanitizeLotteryMonthSummary(
      months[monthKey], lotteryConfigForMonthKey(monthKey)
    );
    if (summary) out.months[monthKey] = summary;
  }
  return out;
}

function betterLotteryMonthSummary(a, b) {
  if (!a) return b;
  if (!b) return a;
  const aClaimed = a.tier !== null;
  const bClaimed = b.tier !== null;
  if (aClaimed !== bClaimed) return aClaimed ? a : b;
  if (aClaimed) {
    // 判明済み同士は最初に判明した結果を残す（lottery 本体の統合と同じ）
    if (a.at !== b.at) return a.at < b.at ? a : b;
    if (a.tier !== b.tier) return a.tier < b.tier ? a : b;
    if (a.uro !== b.uro) return a.uro > b.uro ? a : b;
    return a.tickets >= b.tickets ? a : b;
  }
  // 判明前スナップショット同士は枚数の多い方（記録が痩せた側で減らさない）
  return a.tickets >= b.tickets ? a : b;
}

/** 累計要約同士を月ごとに統合する */
export function mergeLotteryCumulative(a, b) {
  const ca = sanitizeLotteryCumulative(a);
  const cb = sanitizeLotteryCumulative(b);
  const months = {};
  const keys = new Set([...Object.keys(ca.months), ...Object.keys(cb.months)]);
  for (const monthKey of keys) {
    months[monthKey] = betterLotteryMonthSummary(ca.months[monthKey], cb.months[monthKey]);
  }
  return sanitizeLotteryCumulative({ months });
}

/**
 * 累計要約を現在のうろくじ状態で更新する。
 * ticketCounts は月キー→自分の券枚数（発表済み・判明前の月の
 * スナップショット用。呼び出し側が投資記録から導いて渡す）。
 */
export function refreshLotteryCumulative(cumulative, lottery, ticketCounts = {}, nowMs = Date.now()) {
  let merged = sanitizeLotteryCumulative(cumulative);
  const clean = sanitizeLottery(lottery);
  const counts = ticketCounts && typeof ticketCounts === 'object' ? ticketCounts : {};
  const keys = new Set([...Object.keys(clean.months), ...Object.keys(counts)]);
  for (const monthKey of keys) {
    if (!LOTTERY_MONTH_PATTERN.test(monthKey)) continue;
    const config = lotteryConfigForMonthKey(monthKey);
    if (!config) continue;
    const month = clean.months[monthKey] || { drops: {}, claimed: null };
    let summary = null;
    if (month.claimed) {
      summary = {
        tickets: month.claimed.tickets.length,
        tier: month.claimed.tier,
        uro: month.claimed.uro,
        participation: true,
        participationPrize: config.jumbo && month.claimed.tier === 0,
        at: month.claimed.at
      };
    } else if (lotteryAnnounced(config, nowMs)) {
      const count = Math.floor(Number(counts[monthKey]) || 0);
      if (count > 0) {
        summary = {
          tickets: count,
          tier: null,
          uro: 0,
          participation: true,
          participationPrize: false,
          at: 0
        };
      }
    }
    if (summary) {
      merged = mergeLotteryCumulative(merged, { months: { [monthKey]: summary } });
    }
  }
  return merged;
}

/** 累計要約から導く合計（実績判定と表示用） */
export function lotteryCumulativeTotals(cumulative) {
  const clean = sanitizeLotteryCumulative(cumulative);
  const wins = { 1: 0, 2: 0, 3: 0 };
  let months = 0;
  let claimedMonths = 0;
  let participationPrize = false;
  let totalUro = 0;
  for (const summary of Object.values(clean.months)) {
    if (summary.participation) months += 1;
    if (summary.tier !== null) {
      claimedMonths += 1;
      if (summary.tier >= 1 && summary.tier <= 3) wins[summary.tier] += 1;
      totalUro += summary.uro;
    }
    if (summary.participationPrize) participationPrize = true;
  }
  return {
    months,
    claimedMonths,
    wins,
    firstPrize: wins[1] > 0,
    participationPrize,
    totalUro
  };
}

// ---- 券の描画（絵文字ではなく描画で色分けする。赤コインの前例に倣う） ----

const TICKET_GRADIENTS = {
  'ticket-gold': ['#ffe98a', '#f5c542', '#c98f12'],
  'ticket-silver': ['#f4f7fa', '#c9d4de', '#8fa3b5'],
  'ticket-bronze': ['#f3c39a', '#d18a52', '#9c5a2e'],
  'ticket-hazure': ['#fdf6e3', '#f3e5c3', '#d9c491']
};

let ticketSvgSeq = 0;

/**
 * うろくじの券を描いた SVG マークアップ。kind は item.draw の値
 * （ticket-gold / ticket-silver / ticket-bronze / ticket-hazure）。
 * ドロップ中の券は ticket-hazure の紙色で描く。
 */
export function lotteryTicketSvg(kind) {
  const grad = TICKET_GRADIENTS[kind] || TICKET_GRADIENTS['ticket-hazure'];
  const gid = `uro-ticket-${String(kind || 'hazure').replace(/[^a-z-]/g, '')}-${++ticketSvgSeq}`;
  const label = kind === 'ticket-hazure'
    ? '<text x="24" y="20" text-anchor="middle" font-size="8" font-weight="700" fill="#8a6d3b">はずれ</text>'
    : '<text x="24" y="21" text-anchor="middle" font-size="11" fill="#7a5b12">★</text>';
  return `<svg viewBox="0 0 48 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">`
    + `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1">`
    + `<stop offset="0" stop-color="${grad[0]}"/><stop offset="0.55" stop-color="${grad[1]}"/><stop offset="1" stop-color="${grad[2]}"/>`
    + `</linearGradient></defs>`
    + `<path d="M4 6 a3 3 0 0 1 3-3 h34 a3 3 0 0 1 3 3 v4 a4 4 0 0 0 0 8 v4 a3 3 0 0 1 -3 3 H7 a3 3 0 0 1 -3-3 v-4 a4 4 0 0 0 0-8 z" fill="url(#${gid})" stroke="rgba(120,90,20,0.55)" stroke-width="1.2"/>`
    + `<line x1="33" y1="5" x2="33" y2="27" stroke="rgba(120,90,20,0.5)" stroke-width="1" stroke-dasharray="2.5 2.5"/>`
    + label
    + `<circle cx="38.5" cy="16" r="2.2" fill="rgba(255,255,255,0.75)"/>`
    + `</svg>`;
}
