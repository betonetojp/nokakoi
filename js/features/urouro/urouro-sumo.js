// ============================================================================
// うろずもう（試作）: 純粋ロジック
// ============================================================================
// 手の相性: つっぱり＞がっぷり＞いなす＞つっぱり。加えて「なにもしない」。
// 勝った手は相手を土俵の外へ1歩押し出す。いなすがつっぱりに勝つときだけ
// 15%の決定的すかしが入り、相手は勢い余って2歩よろける。
// 土俵際（|pos| が上限）まで押されても、1試合1回だけ「よろよろの踏ん張り」
// で1歩戻って踏みとどまる。次に押し出されたら負け。
// 3回なにもしない（時間切れ含む）と不戦敗。両者同時なら引き分け。
// 同時に進める試合は広場で1つだけ（ビュー側で担保）。
// 結果は試合ID＋ターン番号のハッシュで決定的に決まり、観戦者も同じ結果を見る。

export const SUMO_HANDS = ['tsuppari', 'gappuri', 'inasu', 'idle'];
export const SUMO_TURN_MS = 10_000;
/** 土俵の半径（歩数）。画面サイズによらない固定値 */
export const SUMO_RING_RADIUS = 3;
export const SUMO_IDLE_FORFEIT = 3;
export const SUMO_SUKASHI_RATE = 0.15;
export const SUMO_REWARD_WIN = 3;
export const SUMO_REWARD_DRAW = 1;
export const SUMO_REWARD_LOSE = 1;
/** ターン上限（決着がつかなければ引き分け） */
export const SUMO_MAX_TURNS = 30;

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
  }
  next.pos = state.pos + push;
  let bracedNow = null;
  // 土俵際の踏ん張り（1試合1回だけ）
  if (Math.abs(next.pos) >= SUMO_RING_RADIUS) {
    const loser = next.pos > 0 ? 1 : 0;
    if (!next.braced[loser] && Math.abs(next.pos) === SUMO_RING_RADIUS) {
      next.braced[loser] = true;
      bracedNow = loser;
      next.pos += next.pos > 0 ? -1 : 1;
    } else {
      next.finished = true;
      next.winner = 1 - loser;
    }
  }
  // 不戦敗（3回なにもしない）
  if (!next.finished) {
    const idleOut = [0, 1].filter(i => next.idleCounts[i] >= SUMO_IDLE_FORFEIT);
    if (idleOut.length === 2) {
      next.finished = true;
      next.winner = 'draw';
    } else if (idleOut.length === 1) {
      next.finished = true;
      next.winner = 1 - idleOut[0];
    }
  }
  if (!next.finished && state.turn >= SUMO_MAX_TURNS) {
    next.finished = true;
    next.winner = next.pos > 0 ? 0 : next.pos < 0 ? 1 : 'draw';
  }
  next.lastResult = {
    turn: state.turn,
    hands,
    turnWinner,
    push,
    sukashi,
    bracedNow,
    pos: next.pos
  };
  next.turn = state.turn + 1;
  return next;
}

/** 参加者 index（0/1）へのウーロ報酬。未決着は0 */
export function sumoRewardFor(state, playerIndex) {
  if (!state || !state.finished) return 0;
  if (state.winner === 'draw') return SUMO_REWARD_DRAW;
  return state.winner === playerIndex ? SUMO_REWARD_WIN : SUMO_REWARD_LOSE;
}

/** NPCべたみゅの手（試合ID＋ターンで決定的。たまになにもしない） */
export function sumoNpcHand(matchId, turn) {
  const h = sumoHash32(`sumo-npc:${matchId}:${turn}`) % 100;
  if (h < 10) return 'idle';
  if (h < 40) return 'tsuppari';
  if (h < 70) return 'gappuri';
  return 'inasu';
}
export const SUMO_NPC_ID = 'npc-betamyu';
