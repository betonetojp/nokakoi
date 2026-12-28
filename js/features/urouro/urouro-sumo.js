// ============================================================================
// うろずもう（試作）: 純粋ロジック
// ============================================================================
// 手の相性: つっぱり＞がっぷり＞いなす＞つっぱり。加えて「なにもしない」。
// 勝った手は相手を土俵の外へ1歩押し出す。いなすがつっぱりに勝つときだけ
// 15%の決定的すかしが入り、相手は勢い余って2歩よろける。
// がっぷりが いなす に勝つときは20%の決定的な投げが決まり、土俵の
// 真ん中でも土がついて即決着する（決まり手: 投げ／押し出し／すかし等）。
// なにもしない側はどの手にも押されるが、相手のどの手に対しても15%で
// 投げを決める目がある（裏技なので表の説明には書かない）。3回続けると
// 不戦敗になるため、連打しても勝率は約39%止まりで無双はできない。
// 土俵際（|pos| が上限）まで押されても、1試合1回だけ「よろよろの踏ん張り」
// で1歩戻って踏みとどまる。次に押し出されたら負け。
// 3回なにもしない（時間切れ含む）と不戦敗。両者同時なら引き分け。
// ゲーセン方式: 開くとまずNPC戦（ステージ制）が始まる。観戦者が「乱入」
// すると今のNPC戦は中断されて即対人戦になる（コイン投入で救う感じ）。
// 対人戦中の乱入は順番待ちの列に入り、勝者は残って列の先頭と次に戦う。
// 列が空なら勝者は次のステージのNPCと戦い、横綱に勝ったらクリアで終了。
// 乱入で対人戦になった場合、元のプレイヤーが勝てば乱入された
// ステージをもう一度やり直し、乱入者が勝てばステージ1から始める。
// NPCが勝って列も空なら筐体は終了する。引き分けは、対人戦なら再戦、
// NPC戦ならゲームオーバー（列の先頭がステージ1から挑む）。
// プレイ料は初戦2ウーロ、コンティニュー1ウーロ、乱入1ウーロ。
// 同時に進める試合は広場で1つだけ（ビュー側で担保）。
// 結果は試合ID＋ターン番号のハッシュで決定的に決まり、観戦者も同じ結果を見る。

export const SUMO_HANDS = ['tsuppari', 'gappuri', 'inasu', 'idle'];
export const SUMO_TURN_MS = 5_000;
/** 土俵の半径（歩数）。画面サイズによらない固定値 */
export const SUMO_RING_RADIUS = 3;
export const SUMO_IDLE_FORFEIT = 3;
export const SUMO_SUKASHI_RATE = 0.15;
/** がっぷりが いなす に勝ったときに投げが決まる確率 */
export const SUMO_THROW_RATE = 0.2;
/**
 * なにもしない側が相手のどの手に対しても投げを決める確率（裏技）。
 * 失敗すれば1歩押され、3回で不戦敗。連打の勝率は 1-(1-0.15)^3 ≒ 39%。
 */
export const SUMO_IDLE_THROW_RATE = 0.15;
export const SUMO_REWARD_WIN = 3;
export const SUMO_REWARD_LOSE = 0;
/** NPCステージは勝っても報酬なし。横綱までクリアしたときだけ5ウーロ */
export const SUMO_REWARD_CLEAR = 5;
/** プレイ料: 乱入・列からの対戦開始は1ウーロ */
export const SUMO_PLAY_FEE = 1;
/** プレイ料: NPC戦の初戦（筐体開始）は2ウーロ */
export const SUMO_START_FEE = 2;
/** プレイ料: NPCに負けた後のコンティニュー（同じステージから再戦）は1ウーロ */
export const SUMO_CONTINUE_FEE = 1;
/**
 * NPCステージ（弱い順）。readRate は相手の前の手を読み、その手を破る手を
 * 出す確率、idleRate はなにもしない確率。進むほど読みが鋭く、隙が減る。
 * ただし大関以降は読み率を上げるだけだと「読まれる前提の手」で逆に
 * 読まれて弱くなる（シミュレーションで横綱の被勝率94%）ため、
 * 前の手と同じ手（sameRate）と、読み返しを破る手も混ぜる。
 * 大関: 破る手45%／同じ手35%／読み返し破り20%、
 * 横綱: 破る手40%／同じ手35%／読み返し破り25%。
 * 同じ手の連打は依然として弱く、読み返し一辺倒でも勝ち切れない。
 */
export const SUMO_NPC_STAGES = [
  { rank: '前頭', name: 'うろ丸', glyph: 'う', readRate: 0, idleRate: 0.25 },
  { rank: '小結', name: 'ころ丸', glyph: 'こ', readRate: 0.15, idleRate: 0.15 },
  { rank: '関脇', name: 'ぼよ丸', glyph: 'ぼ', readRate: 0.3, idleRate: 0.08 },
  { rank: '大関', name: 'つよ丸', glyph: 'つ', readRate: 0.45, sameRate: 0.35, idleRate: 0.03 },
  { rank: '横綱', name: 'うろの富士', glyph: 'の', readRate: 0.4, sameRate: 0.35, idleRate: 0 }
];
export const SUMO_MAX_STAGE = SUMO_NPC_STAGES.length;
export function sumoNpcStage(stage) {
  const n = Math.min(SUMO_MAX_STAGE, Math.max(1, Math.floor(Number(stage) || 1)));
  return { stage: n, ...SUMO_NPC_STAGES[n - 1] };
}
/** ターン上限（決着がつかなければ引き分け） */
export const SUMO_MAX_TURNS = 30;
/** 順番待ちの列の上限人数 */
export const SUMO_MAX_QUEUE = 12;

const BEATS = { tsuppari: 'gappuri', gappuri: 'inasu', inasu: 'tsuppari' };

export function isSumoHand(hand) {
  return SUMO_HANDS.includes(hand);
}

/** 文字列から安定した32bitハッシュ（FNV-1a。既存の流儀） */
export function sumoHash32(text) {
  let hash = 2166136261;
  const src = String(text || '');
  for (let i = 0; i < src.length; i++) {
    hash ^= src.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** すかしが入るか（試合ID＋ターンで決定的。全員の画面で同じ） */
export function sumoSukashi(matchId, turn) {
  const h = sumoHash32(`sumo-sukashi:${matchId}:${turn}`);
  return (h % 1000) / 1000 < SUMO_SUKASHI_RATE;
}

/** 投げが決まるか（試合ID＋ターンで決定的。全員の画面で同じ） */
export function sumoThrow(matchId, turn, rate = SUMO_THROW_RATE) {
  const h = sumoHash32(`sumo-throw:${matchId}:${turn}`);
  return (h % 1000) / 1000 < rate;
}

/** なにもしない側の投げが決まるか（試合ID＋ターンで決定的） */
export function sumoIdleThrow(matchId, turn) {
  const h = sumoHash32(`sumo-idle-throw:${matchId}:${turn}`);
  return (h % 1000) / 1000 < SUMO_IDLE_THROW_RATE;
}

export function createSumoMatch(matchId, playerA, playerB, startedAtMs) {
  return {
    matchId: String(matchId || ''),
    players: [String(playerA || ''), String(playerB || '')],
    startedAtMs: Number(startedAtMs) || 0,
    turn: 1,
    pos: 0, // 正=AがBを押している（Bが外へ近づく）
    idleCounts: [0, 0],
    braced: [false, false], // よろよろの踏ん張りを使ったか
    finished: false,
    winner: null, // 0 | 1 | 'draw'
    kimarite: null, // 'throw'|'oshidashi'|'sukashi'|'forfeit'|'hantei'|'draw'
    lastResult: null
  };
}

/**
 * 1ターンを解決する。handA/handB は SUMO_HANDS のいずれか（不正値は idle）。
 * 返り値: 新しい状態（入力は変更しない）。
 */
export function resolveSumoTurn(state, handA, handB) {
  if (!state || state.finished) return state;
  const hands = [isSumoHand(handA) ? handA : 'idle', isSumoHand(handB) ? handB : 'idle'];
  const next = {
    ...state,
    idleCounts: [...state.idleCounts],
    braced: [...state.braced]
  };
  for (let i = 0; i < 2; i++) {
    if (hands[i] === 'idle') next.idleCounts[i] += 1;
  }
  let push = 0; // 正=Aが押す
  let sukashi = false;
  let thrown = false;
  let thrower = null;
  let turnWinner = null;
  if (hands[0] !== 'idle' && hands[1] !== 'idle' && hands[0] !== hands[1]) {
    if (BEATS[hands[0]] === hands[1]) turnWinner = 0;
    else if (BEATS[hands[1]] === hands[0]) turnWinner = 1;
  } else if (hands[0] !== 'idle' && hands[1] === 'idle') {
    turnWinner = 0;
  } else if (hands[1] !== 'idle' && hands[0] === 'idle') {
    turnWinner = 1;
  }
  if (turnWinner !== null) {
    push = turnWinner === 0 ? 1 : -1;
    // すかし: いなすがつっぱりに勝ったときだけ、15%で2歩よろける
    const winnerHand = hands[turnWinner];
    const loserHand = hands[1 - turnWinner];
    if (winnerHand === 'inasu' && loserHand === 'tsuppari'
      && sumoSukashi(state.matchId, state.turn)) {
      sukashi = true;
      push *= 2;
    }
    // 投げ: がっぷりで組み合った相手（いなす）を投げて土をつける。
    // なにもしない側は押されるが、相手のどの手に対しても投げを
    // 決める目がある（投げるのはなにもしない側。裏技）
    if (winnerHand === 'gappuri' && loserHand === 'inasu'
      && sumoThrow(state.matchId, state.turn)) {
      thrown = true;
      thrower = turnWinner;
    } else if (loserHand === 'idle'
      && sumoIdleThrow(state.matchId, state.turn)) {
      thrown = true;
      thrower = 1 - turnWinner;
    }
  }
  next.pos = state.pos + push;
  let bracedNow = null;
  if (thrown) {
    next.finished = true;
    next.winner = thrower;
    next.kimarite = 'throw';
  }
  // 土俵際の踏ん張り（1試合1回だけ）
  if (!next.finished && Math.abs(next.pos) >= SUMO_RING_RADIUS) {
    const loser = next.pos > 0 ? 1 : 0;
    if (!next.braced[loser] && Math.abs(next.pos) === SUMO_RING_RADIUS) {
      next.braced[loser] = true;
      bracedNow = loser;
      next.pos += next.pos > 0 ? -1 : 1;
    } else {
      next.finished = true;
      next.winner = 1 - loser;
      next.kimarite = sukashi ? 'sukashi' : 'oshidashi';
    }
  }
  // 不戦敗（3回なにもしない）
  if (!next.finished) {
    const idleOut = [0, 1].filter(i => next.idleCounts[i] >= SUMO_IDLE_FORFEIT);
    if (idleOut.length === 2) {
      next.finished = true;
      next.winner = 'draw';
      next.kimarite = 'double_forfeit';
    } else if (idleOut.length === 1) {
      next.finished = true;
      next.winner = 1 - idleOut[0];
      next.kimarite = 'forfeit';
    }
  }
  if (!next.finished && state.turn >= SUMO_MAX_TURNS) {
    next.finished = true;
    next.winner = next.pos > 0 ? 0 : next.pos < 0 ? 1 : 'draw';
    next.kimarite = next.winner === 'draw' ? 'draw' : 'hantei';
  }
  next.lastResult = {
    turn: state.turn,
    hands,
    turnWinner,
    push,
    sukashi,
    thrown,
    thrower,
    kimarite: next.finished ? next.kimarite : null,
    bracedNow,
    pos: next.pos
  };
  next.turn = state.turn + 1;
  return next;
}

/** 参加者 index（0/1）へのウーロ報酬。未決着は0。
 * 対人戦は勝ち+3。引き分けは報酬なし（対人戦は再戦で稼げないように、
 * NPC戦はゲームオーバー）。
 * NPC戦はステージ勝ちではもらえず、横綱までクリアしたときだけ+5
 * （cleared は主の確定で決まる）。 */
export function sumoRewardFor(state, playerIndex, cleared = false) {
  if (!state || !state.finished) return 0;
  if (state.kimarite === 'cancel') return 0;
  const isNpc = state.players.includes(SUMO_NPC_ID);
  const clearBonus = cleared ? SUMO_REWARD_CLEAR : 0;
  if (state.winner === 'draw') return 0;
  if (state.winner !== playerIndex) return SUMO_REWARD_LOSE;
  return (isNpc ? 0 : SUMO_REWARD_WIN) + clearBonus;
}

const COUNTER = { tsuppari: 'inasu', gappuri: 'tsuppari', inasu: 'gappuri' };
// 前の手を破る手を、さらに破る手（読み返し対策）
const ANTI_COUNTER = { tsuppari: 'gappuri', gappuri: 'inasu', inasu: 'tsuppari' };

/**
 * NPCの手（試合ID＋ターン＋ステージで決定的）。
 * 上位ステージほど相手の前の手（prevHand）を読み、それを破る手を出す。
 * 大関以降は同じ手・読み返し破りも混ぜ、単調な読み返しで勝ち切れない。
 */
export function sumoNpcHand(matchId, turn, stage = 1, prevHand = null) {
  const st = sumoNpcStage(stage);
  const h = sumoHash32(`sumo-npc:${matchId}:${turn}:${st.stage}`) % 1000;
  if (st.sameRate && COUNTER[prevHand]) {
    if (h < st.idleRate * 1000) return 'idle';
    const mix = sumoHash32(`sumo-npc-mix:${matchId}:${turn}:${st.stage}`) % 1000 / 1000;
    if (mix < st.readRate) return COUNTER[prevHand];
    if (mix < st.readRate + st.sameRate) return prevHand;
    return ANTI_COUNTER[prevHand];
  }
  if (COUNTER[prevHand] && h < st.readRate * 1000) return COUNTER[prevHand];
  const rest = h / 1000;
  if (rest < st.idleRate) return 'idle';
  const pick = (h % 300) / 100;
  if (pick < 1) return 'tsuppari';
  if (pick < 2) return 'gappuri';
  return 'inasu';
}
export const SUMO_NPC_ID = 'npc-betamyu';

/** 試合をやめる（不戦敗）。相手の勝ちとして決着させる */
export function forfeitSumoMatch(state, loserIndex) {
  if (!state || state.finished || (loserIndex !== 0 && loserIndex !== 1)) return state;
  return { ...state, finished: true, winner: 1 - loserIndex, kimarite: 'forfeit' };
}

/** 開始前の辞退・残高不足で試合を取り消す（報酬なし、相手は残る） */
export function cancelSumoMatch(state, cancelerIndex) {
  if (!state || state.finished || (cancelerIndex !== 0 && cancelerIndex !== 1)) return state;
  return { ...state, finished: true, winner: 1 - cancelerIndex, kimarite: 'cancel' };
}

/**
 * 勝ち残りの次試合を決める（決定的。全員の画面で同じ組み合わせ）。
 * queuePks は順番待ちの列（先頭が次の対戦者）。
 * 返り値: { players: [残る人, 次の相手], queue: 残りの列, stage }、
 * 筐体終了（NPCが勝ち、列も空）なら null。横綱までクリアしたら
 * { players: null, cleared: true }。
 * stage は次試合がNPC戦ならそのステージ。対人戦なら、残る側
 * （players[0]）が対人戦に勝った後に再開するNPCステージを表す
 * 乱入された側が勝てば乱入されたステージをもう一度やり直し、乱入者が
 * 勝てばステージ1から始める。引き分けは、対人戦なら同じ相手・同じ
 * 再開ステージで再戦（rematch: true。列はそのまま待つ）、ただし両者
 * 3回なにもしない（double_forfeit）は両者退場して列の先頭へ回す。
 * NPC戦ならゲームオーバー（列の先頭がステージ1から挑み、列が空なら null）。
 */
export function sumoNextPairing(state, queuePks, stage = 1) {
  if (!state || !state.finished) return null;
  // 対人戦では stage が「残る側の再開ステージ」（旧版の max+1 も受ける）
  const curStage = Math.min(SUMO_MAX_STAGE + 1,
    Math.max(1, Math.floor(Number(stage) || 1)));
  const queue = [...new Set((Array.isArray(queuePks) ? queuePks : [])
    .filter(pk => pk && pk !== SUMO_NPC_ID))];
  if (state.winner === 'draw') {
    if (state.players.includes(SUMO_NPC_ID)) {
      // NPC戦の引き分けはゲームオーバー。列があれば先頭がステージ1から
      // 挑み、列が空なら筐体終了（NPCに負けたときと同じ扱い）
      const rest = queue.filter(pk => !state.players.includes(pk));
      if (!rest.length) return null;
      return { players: [rest[0], SUMO_NPC_ID], queue: rest.slice(1), stage: 1 };
    }
    const doubleForfeit = state.kimarite === 'double_forfeit'
      || (Array.isArray(state.idleCounts)
        && state.idleCounts[0] >= SUMO_IDLE_FORFEIT
        && state.idleCounts[1] >= SUMO_IDLE_FORFEIT);
    if (doubleForfeit) {
      // 両者放置は再戦せず両者退場し、列の先頭へ回す（無限ループ防止）
      const rest = queue.filter(pk => !state.players.includes(pk));
      if (!rest.length) return null;
      if (rest.length === 1) {
        return { players: [rest[0], SUMO_NPC_ID], queue: [], stage: 1 };
      }
      return { players: [rest[0], rest[1]], queue: rest.slice(2), stage: 1 };
    }
    // 対人戦の引き分けは再戦。同じ相手・同じ再開ステージでもう一度
    // （列の人は待ったまま）。プレイ料の再徴収もなし
    return {
      players: [...state.players],
      queue: queue.filter(pk => !state.players.includes(pk)),
      stage: Math.min(curStage, SUMO_MAX_STAGE),
      rematch: true
    };
  }
  const stayer = state.players[state.winner];
  const rest = queue.filter(pk => pk !== stayer);
  if (stayer === SUMO_NPC_ID) {
    if (!rest.length) return null;
    return { players: [rest[0], SUMO_NPC_ID], queue: rest.slice(1), stage: 1 };
  }
  const wasNpc = state.players.includes(SUMO_NPC_ID);
  if (rest.length) {
    // 次も対人戦。再開ステージは、元のプレイヤーが残る場合だけ引き継ぐ。
    // 乱入されたステージをもう一度やり直す（勝っていても同じステージ）。
    // 乱入者が勝った場合はステージ1から。
    let resumeStage = 1;
    if (wasNpc) {
      resumeStage = curStage;
    } else if (stayer === state.players[0]) {
      resumeStage = curStage;
    }
    return { players: [stayer, rest[0]], queue: rest.slice(1), stage: resumeStage };
  }
  // 列が空: NPC戦に戻るか、クリアで終了する
  if (wasNpc) {
    if (curStage >= SUMO_MAX_STAGE) {
      return { players: null, queue: [], stage: curStage, cleared: true };
    }
    return { players: [stayer, SUMO_NPC_ID], queue: [], stage: curStage + 1 };
  }
  // 対人戦の後: 乱入された側（players[0]）が残れば再開ステージへ。
  // 旧版の横綱撃破済み（max+1）ならクリア。乱入者が勝てばステージ1から。
  if (stayer === state.players[0]) {
    if (curStage > SUMO_MAX_STAGE) {
      return { players: null, queue: [], stage: SUMO_MAX_STAGE, cleared: true };
    }
    return { players: [stayer, SUMO_NPC_ID], queue: [], stage: curStage };
  }
  return { players: [stayer, SUMO_NPC_ID], queue: [], stage: 1 };
}

/**
 * 順番待ちの列を決定的に並べる（乱入時刻→pubkey）。
 * 到着順が端末で違っても、同じ合図の集合なら同じ列になる。
 */
export function sortSumoQueue(entries) {
  const byPk = new Map();
  for (const e of Array.isArray(entries) ? entries : []) {
    if (!e || !e.pk || e.pk === SUMO_NPC_ID) continue;
    const ts = Number(e.ts) || 0;
    const prev = byPk.get(e.pk);
    if (!prev || ts < prev.ts) byPk.set(e.pk, { pk: e.pk, ts, name: e.name || (prev && prev.name) || '' });
  }
  return [...byPk.values()].sort((a, b) =>
    (a.ts - b.ts) || (a.pk < b.pk ? -1 : a.pk > b.pk ? 1 : 0));
}

/**
 * 筐体の主が配る確定状態（列・次試合・表示名）を合図に載せる符号化。
 * リレーが分かれて相手が見えない端末でも、主の確定で列と名前が分かる。
 * 形式: JSON を UTF-8 → base64url（合図の ':' 区切りを壊さない）。
 */
export function encodeSumoCabinetState(state) {
  const json = JSON.stringify(state || {});
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeSumoCabinetState(text) {
  try {
    const b64 = String(text || '').replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    const obj = JSON.parse(new TextDecoder().decode(bytes));
    if (!obj || typeof obj !== 'object') return null;
    const names = {};
    if (obj.names && typeof obj.names === 'object') {
      for (const [pk, name] of Object.entries(obj.names)) {
        if (pk && name) names[pk] = String(name);
      }
    }
    const queue = (Array.isArray(obj.q) ? obj.q : [])
      .map((e) => {
        if (typeof e === 'string' && e && e !== SUMO_NPC_ID) {
          return { pk: e, name: names[e] || '' };
        }
        if (Array.isArray(e) && e[0] && e[0] !== SUMO_NPC_ID) {
          const pk = String(e[0]);
          return { pk, name: String(e[1] || names[pk] || '') };
        }
        return null;
      })
      .filter(Boolean);
    const next = Array.isArray(obj.next) && obj.next.length === 2
      ? [String(obj.next[0]), String(obj.next[1])] : null;
    // 現在の試合（後から来た人が筐体に合流するために主が載せる）
    const cur = Array.isArray(obj.cur) && obj.cur.length === 3 && obj.cur[0]
      ? { matchId: String(obj.cur[0]), players: [String(obj.cur[1]), String(obj.cur[2])] }
      : null;
    const pics = {};
    if (obj.pics && typeof obj.pics === 'object') {
      for (const [pk, pic] of Object.entries(obj.pics)) {
        if (pk && /^https?:\/\//.test(String(pic))) pics[pk] = String(pic);
      }
    }
    return {
      seq: Number(obj.seq) || 0,
      intrude: !!obj.intrude,
      nextId: obj.nextId ? String(obj.nextId) : null,
      round: Number(obj.round) || 1,
      queue,
      next,
      cur,
      ended: !!obj.ended,
      cleared: !!obj.cleared,
      // 対人戦中は再開ステージも載る（旧版の max+1 も受ける）
      stage: Math.min(SUMO_MAX_STAGE + 1, Math.max(1, Math.floor(Number(obj.stage) || 1))),
      names,
      pics
    };
  } catch (_e) {
    return null;
  }
}

/**
 * うろずもう・コンティニューBGM（旧・全ステージ共通曲）。
 * sfx-song 形式の生データ（音名表記）。再生側で sanitizeSfxSong を通す。
 * 都節音階（D・Eb・G・A・Bb）の三味線風メロディ＋太鼓＋鉦で、8小節ループ。
 * ステージ1〜5・乱入・勝利／ゲームオーバージングル・エンディングは urouro-sumo-bgm.js。
 */
export function sumoBgmSong() {
  // メロディ（square）: 呼びかけと応答の8小節
  const melody = [
    ['A4', 0.5], ['G4', 0.5], ['Eb4', 0.5], ['D4', 0.5], ['Eb4', 1], ['G4', 1],
    ['A4', 0.5], ['Bb4', 0.5], ['A4', 0.5], ['G4', 0.5], ['Eb4', 2],
    ['D5', 0.5], ['Bb4', 0.5], ['A4', 0.5], ['G4', 0.5], ['A4', 1], ['D5', 1],
    ['Eb5', 0.5], ['D5', 0.5], ['Bb4', 0.5], ['A4', 0.5], ['G4', 2],
    ['A4', 0.5], ['G4', 0.5], ['Eb4', 0.5], ['D4', 0.5], ['Eb4', 0.5], ['G4', 0.5], ['A4', 1],
    ['Bb4', 0.5], ['A4', 0.5], ['G4', 0.5], ['Eb4', 0.5], ['D4', 2],
    ['G4', 0.5], ['A4', 0.5], ['Bb4', 0.5], ['D5', 0.5], ['Eb5', 1], ['D5', 1],
    ['Bb4', 0.5], ['A4', 0.5], ['G4', 0.5], ['Eb4', 0.5], ['D4', 1], [0, 1]
  ];
  // ベース（triangle）: 小節ごとの根音を四分で刻む（ドン・ドン・ドドン）
  const bassRoots = ['D2', 'Eb2', 'D2', 'G2', 'D2', 'Bb1', 'G2', 'D2'];
  const bass = [];
  for (const root of bassRoots) {
    bass.push([root, 1], [root, 0.5], [root, 0.5], [root, 1], [0, 1]);
  }
  // 太鼓（noise）: 1拍目と3拍目のドン、裏のカッ。最終小節は締めの連打
  const taiko = [];
  for (let bar = 0; bar < 7; bar++) {
    taiko.push([1, 0.25], [0, 0.75], [1, 0.15], [0, 0.35], [1, 0.25], [0, 0.75], [1, 0.15], [0, 1.35]);
  }
  taiko.push(
    [1, 0.25], [0, 0.75], [1, 0.15], [0, 0.35], [1, 0.25], [0, 0.25],
    [1, 0.15], [0, 0.1], [1, 0.15], [0, 0.1], [1, 0.3], [0, 1.2]
  );
  // 鉦（sine）: 2小節に1回、小節頭でチーン
  const kane = [];
  for (let bar = 0; bar < 8; bar++) {
    if (bar % 2 === 0) kane.push(['D6', 0.5], [0, 3.5]);
    else kane.push([0, 4]);
  }
  return {
    version: 1,
    title: 'うろずもう',
    bpm: 132,
    loop: true,
    tracks: [
      { wave: 'square', volume: 0.11, steps: melody },
      { wave: 'triangle', volume: 0.16, steps: bass },
      { wave: 'noise', volume: 0.2, steps: taiko },
      { wave: 'sine', volume: 0.05, steps: kane }
    ]
  };
}
