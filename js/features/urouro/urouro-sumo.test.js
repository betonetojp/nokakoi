import { describe, it, expect } from 'vitest';
import {
  createSumoMatch,
  resolveSumoTurn,
  sumoSukashi,
  sumoThrow,
  sumoIdleThrow,
  SUMO_IDLE_THROW_RATE,
  sumoRewardFor,
  forfeitSumoMatch,
  cancelSumoMatch,
  sumoNextPairing,
  sortSumoQueue,
  encodeSumoCabinetState,
  decodeSumoCabinetState,
  SUMO_RING_RADIUS,
  SUMO_TURN_MS,
  SUMO_MAX_QUEUE,
  SUMO_NPC_ID,
  SUMO_MAX_STAGE,
  SUMO_PLAY_FEE,
  SUMO_START_FEE,
  SUMO_CONTINUE_FEE,
  SUMO_REWARD_CLEAR,
  sumoNpcStage,
  sumoNpcHand,
  sumoBgmSong
} from './urouro-sumo.js';

const match = () => createSumoMatch('m1', 'aaaa', 'bbbb', 1000);

describe('urouro-sumo', () => {
  it('手の相性で押し合う（つっぱり＞がっぷり＞いなす＞つっぱり）', () => {
    expect(resolveSumoTurn(match(), 'tsuppari', 'gappuri').pos).toBe(1);
    expect(resolveSumoTurn(match(), 'gappuri', 'inasu').pos).toBe(1);
    expect(resolveSumoTurn(match(), 'gappuri', 'tsuppari').pos).toBe(-1);
    expect(resolveSumoTurn(match(), 'tsuppari', 'tsuppari').pos).toBe(0);
  });

  it('なにもしない相手は押される', () => {
    const s = resolveSumoTurn(match(), 'tsuppari', 'idle');
    expect(s.pos).toBe(1);
    expect(s.idleCounts).toEqual([0, 1]);
  });

  it('3回なにもしないと不戦敗、両者なら引き分け', () => {
    let s = match();
    for (let i = 0; i < 3; i++) s = resolveSumoTurn(s, 'idle', 'idle');
    expect(s.finished).toBe(true);
    expect(s.winner).toBe('draw');
    // 投げが決まらない試合IDで、不戦敗までの流れを見る
    let t = createSumoMatch('m2', 'aaaa', 'bbbb', 1000);
    t = resolveSumoTurn(t, 'idle', 'tsuppari');
    t = resolveSumoTurn(t, 'idle', 'tsuppari');
    // 2歩押されて土俵際、踏ん張りで戻る
    expect(t.finished).toBe(false);
    t = resolveSumoTurn(t, 'idle', 'tsuppari');
    expect(t.finished).toBe(true);
    expect(t.winner).toBe(1);
  });

  it('よろよろの踏ん張りは1試合1回だけ', () => {
    let s = match();
    s = resolveSumoTurn(s, 'tsuppari', 'gappuri'); // pos 1
    s = resolveSumoTurn(s, 'tsuppari', 'gappuri'); // pos 2
    s = resolveSumoTurn(s, 'tsuppari', 'gappuri'); // pos 3 → 踏ん張りで2
    expect(s.finished).toBe(false);
    expect(s.pos).toBe(SUMO_RING_RADIUS - 1);
    expect(s.braced).toEqual([false, true]);
    s = resolveSumoTurn(s, 'tsuppari', 'gappuri'); // pos 3 → 決着
    expect(s.finished).toBe(true);
    expect(s.winner).toBe(0);
  });

  it('すかしは決定的で約15%', () => {
    let hits = 0;
    for (let turn = 1; turn <= 1000; turn++) {
      if (sumoSukashi('match-x', turn)) hits += 1;
      expect(sumoSukashi('match-x', turn)).toBe(sumoSukashi('match-x', turn));
    }
    expect(hits).toBeGreaterThan(100);
    expect(hits).toBeLessThan(200);
  });

  it('すかしが入ると2歩よろける', () => {
    let turn = 1;
    while (!sumoSukashi('m1', turn)) turn += 1;
    let s = match();
    s.turn = turn;
    const r = resolveSumoTurn(s, 'inasu', 'tsuppari');
    expect(r.lastResult.sukashi).toBe(true);
    expect(r.pos).toBe(2);
  });

  it('投げは決定的で約20%、がっぷりが いなす に勝つと土がついて即決着', () => {
    let hits = 0;
    for (let turn = 1; turn <= 1000; turn++) {
      if (sumoThrow('match-x', turn)) hits += 1;
      expect(sumoThrow('match-x', turn)).toBe(sumoThrow('match-x', turn));
    }
    expect(hits).toBeGreaterThan(150);
    expect(hits).toBeLessThan(250);
    let turn = 1;
    while (!sumoThrow('m1', turn)) turn += 1;
    const s = match(); s.turn = turn;
    const r = resolveSumoTurn(s, 'gappuri', 'inasu');
    expect(r.finished).toBe(true);
    expect(r.winner).toBe(0);
    expect(r.kimarite).toBe('throw');
    expect(r.lastResult.thrown).toBe(true);
    // 投げは組み合わせ限定（つっぱり勝ちでは決まらない）
    const t = match(); t.turn = turn;
    expect(resolveSumoTurn(t, 'tsuppari', 'gappuri').finished).toBe(false);
  });

  it('なにもしない側は相手のどの手に対しても15%で投げを決める（裏技）', () => {
    expect(SUMO_IDLE_THROW_RATE).toBe(0.15);
    let hits = 0;
    for (let turn = 1; turn <= 1000; turn++) {
      if (sumoIdleThrow('match-x', turn)) hits += 1;
      expect(sumoIdleThrow('match-x', turn)).toBe(sumoIdleThrow('match-x', turn));
    }
    expect(hits).toBeGreaterThan(100);
    expect(hits).toBeLessThan(200);
    // 連打しても3回で不戦敗なので、勝率は 1-(1-0.15)^3 ≒ 39% 止まり
    expect(1 - (1 - SUMO_IDLE_THROW_RATE) ** 3).toBeLessThan(0.4);
    let turn = 1;
    while (!sumoIdleThrow('m1', turn)) turn += 1;
    // どの技にも弱い（押される）けど、どの技も投げやすい:
    // 相手がつっぱり・がっぷり・いなすのどれでも、なにもしない側が投げて勝つ
    for (const hand of ['tsuppari', 'gappuri', 'inasu']) {
      const a = match(); a.turn = turn;
      const ra = resolveSumoTurn(a, 'idle', hand);
      expect(ra.finished).toBe(true);
      expect(ra.winner).toBe(0);
      expect(ra.kimarite).toBe('throw');
      expect(ra.lastResult.thrower).toBe(0);
      // B側がなにもしない場合も同じ
      const b = match(); b.turn = turn;
      const rb = resolveSumoTurn(b, hand, 'idle');
      expect(rb.finished).toBe(true);
      expect(rb.winner).toBe(1);
      expect(rb.kimarite).toBe('throw');
      expect(rb.lastResult.thrower).toBe(1);
    }
    // 両者なにもしないでは投げは起きない
    const d = match(); d.turn = turn;
    expect(resolveSumoTurn(d, 'idle', 'idle').finished).toBe(false);
    // 投げが決まらなければ、なにもしない側が1歩押される
    let missTurn = 1;
    while (sumoIdleThrow('m1', missTurn)) missTurn += 1;
    const e = match(); e.turn = missTurn;
    const re = resolveSumoTurn(e, 'idle', 'tsuppari');
    expect(re.finished).toBe(false);
    expect(re.pos).toBe(-1);
    expect(re.lastResult.thrown).toBe(false);
  });

  it('決まり手: 押し出し／すかし／不戦勝／判定', () => {
    let s = match();
    for (let i = 0; i < 4; i++) s = resolveSumoTurn(s, 'tsuppari', 'gappuri');
    expect(s.kimarite).toBe('oshidashi');
    expect(forfeitSumoMatch(match(), 1).kimarite).toBe('forfeit');
    // すかしで土俵を割ったら決まり手はすかし
    let turn = 1;
    while (!sumoSukashi('m1', turn)) turn += 1;
    const edge = match(); edge.turn = turn; edge.pos = 2; edge.braced = [false, true];
    const r = resolveSumoTurn(edge, 'inasu', 'tsuppari');
    expect(r.finished).toBe(true);
    expect(r.kimarite).toBe('sukashi');
  });

  it('報酬は対人勝ち+3／引き分け0／負け0、NPC戦はクリア+5のみ', () => {
    let s = match();
    for (let i = 0; i < 4; i++) s = resolveSumoTurn(s, 'tsuppari', 'gappuri');
    expect(s.winner).toBe(0);
    expect(sumoRewardFor(s, 0)).toBe(3);
    expect(sumoRewardFor(s, 1)).toBe(0);
    let d = match();
    for (let i = 0; i < 3; i++) d = resolveSumoTurn(d, 'idle', 'idle');
    expect(sumoRewardFor(d, 0)).toBe(0);
    expect(sumoRewardFor(d, 1)).toBe(0);
    expect(sumoRewardFor(match(), 0)).toBe(0);
    // NPCステージに勝っても報酬なし。横綱までクリアしたときだけ+5
    const npcWon = { ...createSumoMatch('m', 'aaaa', SUMO_NPC_ID, 0), finished: true, winner: 0 };
    expect(sumoRewardFor(npcWon, 0)).toBe(0);
    expect(sumoRewardFor(npcWon, 0, true)).toBe(SUMO_REWARD_CLEAR);
    expect(SUMO_REWARD_CLEAR).toBe(5);
    const npcDraw = { ...npcWon, winner: 'draw' };
    expect(sumoRewardFor(npcDraw, 0)).toBe(0);
    // 横綱撃破後に乱入者に勝ってクリアなら対人報酬+クリア報酬
    expect(sumoRewardFor(s, 0, true)).toBe(3 + SUMO_REWARD_CLEAR);
    expect(sumoRewardFor(s, 1, true)).toBe(0);
  });

  it('NPCべたみゅの手は決定的', () => {
    const hands = new Set();
    for (let turn = 1; turn <= 100; turn++) {
      expect(sumoNpcHand('npc-m', turn)).toBe(sumoNpcHand('npc-m', turn));
      hands.add(sumoNpcHand('npc-m', turn));
    }
    expect(hands.size).toBeGreaterThan(2);
  });

  it('入力状態を変更しない', () => {
    const s = match();
    resolveSumoTurn(s, 'tsuppari', 'idle');
    expect(s.pos).toBe(0);
    expect(s.idleCounts).toEqual([0, 0]);
  });

  it('ターン時間は5秒', () => {
    expect(SUMO_TURN_MS).toBe(5000);
  });

  it('やめると不戦敗で相手の勝ち', () => {
    const s = forfeitSumoMatch(match(), 0);
    expect(s.finished).toBe(true);
    expect(s.winner).toBe(1);
    expect(forfeitSumoMatch(s, 1)).toBe(s);
  });

  it('勝ち残り: 勝者は列の先頭と、列が空ならNPCと戦う', () => {
    const won = { ...createSumoMatch('m', 'aaaa', SUMO_NPC_ID, 0), finished: true, winner: 0 };
    // 乱入が入ると対人戦。再開ステージは乱入されたステージ1のまま
    expect(sumoNextPairing(won, ['bbbb', 'cccc']))
      .toEqual({ players: ['aaaa', 'bbbb'], queue: ['cccc'], stage: 1 });
    // 列が空なら次ステージのNPCへ
    expect(sumoNextPairing(won, [], 2))
      .toEqual({ players: ['aaaa', SUMO_NPC_ID], queue: [], stage: 3 });
    // 対人で勝った側も残る
    const pvp = { ...match(), finished: true, winner: 1 };
    expect(sumoNextPairing(pvp, ['cccc']).players).toEqual(['bbbb', 'cccc']);
    // 自分が列に残っていても重複しない
    expect(sumoNextPairing(won, ['aaaa', 'bbbb']).players).toEqual(['aaaa', 'bbbb']);
  });

  it('NPCが勝ったら列の先頭が挑戦し、列が空なら筐体終了', () => {
    const lost = { ...createSumoMatch('m', 'aaaa', SUMO_NPC_ID, 0), finished: true, winner: 1 };
    expect(sumoNextPairing(lost, ['bbbb', 'cccc'], 4))
      .toEqual({ players: ['bbbb', SUMO_NPC_ID], queue: ['cccc'], stage: 1 });
    expect(sumoNextPairing(lost, [])).toBeNull();
  });

  it('引き分けは対人戦なら再戦、NPC戦ならゲームオーバー', () => {
    const drawNpc = { ...createSumoMatch('m', 'aaaa', SUMO_NPC_ID, 0), finished: true, winner: 'draw' };
    // NPC戦はゲームオーバー。列の先頭がステージ1から挑む
    expect(sumoNextPairing(drawNpc, ['bbbb', 'cccc'], 3))
      .toEqual({ players: ['bbbb', SUMO_NPC_ID], queue: ['cccc'], stage: 1 });
    // 列が空なら筐体終了。横綱戦の引き分けもクリアにはならない
    expect(sumoNextPairing(drawNpc, [], 3)).toBeNull();
    expect(sumoNextPairing(drawNpc, [], SUMO_MAX_STAGE)).toBeNull();
    // 対人戦は同じ相手・同じ再開ステージで再戦（列は待ったまま）
    const drawPvp = { ...match(), finished: true, winner: 'draw' };
    expect(sumoNextPairing(drawPvp, ['cccc'], 2))
      .toEqual({ players: ['aaaa', 'bbbb'], queue: ['cccc'], stage: 2, rematch: true });
  });

  it('両者3回なにもしない(double_forfeit)は再戦せず両者退場して列を進める', () => {
    let s = match();
    for (let i = 0; i < 3; i++) s = resolveSumoTurn(s, 'idle', 'idle');
    expect(s.finished).toBe(true);
    expect(s.winner).toBe('draw');
    expect(s.kimarite).toBe('double_forfeit');
    // 列が空なら筐体終了
    expect(sumoNextPairing(s, [], 2)).toBeNull();
    // 列が1人ならその人 vs NPC ステージ1
    expect(sumoNextPairing(s, ['cccc'], 2))
      .toEqual({ players: ['cccc', SUMO_NPC_ID], queue: [], stage: 1 });
    // 列が2人以上なら先頭2人で対人戦
    expect(sumoNextPairing(s, ['cccc', 'dddd', 'eeee'], 2))
      .toEqual({ players: ['cccc', 'dddd'], queue: ['eeee'], stage: 1 });
    expect(SUMO_MAX_QUEUE).toBe(12);
  });

  it('cancelSumoMatchは報酬0で相手を残す', () => {
    const canceled = cancelSumoMatch(match(), 1);
    expect(canceled.finished).toBe(true);
    expect(canceled.winner).toBe(0);
    expect(canceled.kimarite).toBe('cancel');
    expect(sumoRewardFor(canceled, 0)).toBe(0);
    expect(sumoRewardFor(canceled, 1)).toBe(0);
    expect(sumoNextPairing(canceled, ['cccc'], 3))
      .toEqual({ players: ['aaaa', 'cccc'], queue: [], stage: 3 });
    expect(cancelSumoMatch(canceled, 0)).toBe(canceled);
  });

  it('列は乱入時刻→pubkeyで決定的に並ぶ', () => {
    const entries = [
      { pk: 'cccc', ts: 200 }, { pk: 'bbbb', ts: 100 },
      { pk: 'aaaa', ts: 100 }, { pk: 'bbbb', ts: 300 }
    ];
    expect(sortSumoQueue(entries).map(e => e.pk)).toEqual(['aaaa', 'bbbb', 'cccc']);
    expect(sortSumoQueue([...entries].reverse()).map(e => e.pk))
      .toEqual(['aaaa', 'bbbb', 'cccc']);
  });

  it('主の確定状態は列・名前・次試合を往復できる（コンパクト配列も互換）', () => {
    const payload = encodeSumoCabinetState({
      seq: 3, round: 2,
      q: [['bbbb', 'たけし:🧸'], ['cccc', 'NI']],
      next: ['aaaa', 'bbbb'], intrude: true, nextId: 'cab-r2',
      cur: null, ended: false,
      names: { aaaa: 'べったん', bbbb: 'たけし:🧸' }
    });
    expect(payload).not.toContain(':');
    expect(decodeSumoCabinetState(payload)).toEqual({
      seq: 3, round: 2, intrude: true, nextId: 'cab-r2',
      queue: [{ pk: 'bbbb', name: 'たけし:🧸' }, { pk: 'cccc', name: 'NI' }],
      next: ['aaaa', 'bbbb'],
      cur: null, ended: false, cleared: false, stage: 1,
      names: { aaaa: 'べったん', bbbb: 'たけし:🧸' }, pics: {}
    });
    const compact = encodeSumoCabinetState({
      seq: 4, round: 2,
      q: ['bbbb', 'cccc'],
      next: null, cur: null, ended: false,
      names: { bbbb: 'たけし', cccc: 'NI' }
    });
    expect(decodeSumoCabinetState(compact).queue).toEqual([
      { pk: 'bbbb', name: 'たけし' },
      { pk: 'cccc', name: 'NI' }
    ]);
    expect(decodeSumoCabinetState('!!not-base64!!')).toBeNull();
  });

  it('ステージ制: 番付名と強さ、横綱に勝ったらクリア', () => {
    expect(SUMO_PLAY_FEE).toBe(1);
    expect(sumoNpcStage(1).rank).toBe('前頭');
    expect(sumoNpcStage(SUMO_MAX_STAGE).rank).toBe('横綱');
    // 顔の1文字は表示言語によらず同じ（英語名でも崩れない）
    expect(sumoNpcStage(1).glyph).toBe('う');
    expect(sumoNpcStage(SUMO_MAX_STAGE).glyph).toBe('の');
    expect(sumoNpcStage(99).stage).toBe(SUMO_MAX_STAGE);
    const won = { ...createSumoMatch('m', 'aaaa', SUMO_NPC_ID, 0), finished: true, winner: 0 };
    expect(sumoNextPairing(won, [], SUMO_MAX_STAGE).cleared).toBe(true);
    expect(sumoNextPairing(won, [], SUMO_MAX_STAGE).players).toBeNull();
    // 列に人がいればクリアより乱入が優先
    expect(sumoNextPairing(won, ['bbbb'], SUMO_MAX_STAGE).players).toEqual(['aaaa', 'bbbb']);
    // NPC戦引き分けはゲームオーバー（列が空なら筐体終了）
    const draw = { ...createSumoMatch('m', 'aaaa', SUMO_NPC_ID, 0), finished: true, winner: 'draw' };
    expect(sumoNextPairing(draw, [], 3)).toBeNull();
  });

  it('乱入明けは同じステージをもう一度、乱入者が勝てばステージ1から', () => {
    // ステージ2で乱入されて勝ったら、もう一度ステージ2
    const npcWon = { ...createSumoMatch('m', 'aaaa', SUMO_NPC_ID, 0), finished: true, winner: 0 };
    expect(sumoNextPairing(npcWon, ['bbbb'], 2))
      .toEqual({ players: ['aaaa', 'bbbb'], queue: [], stage: 2 });
    // 乱入された側が勝てばステージ2のNPC戦をもう一度
    const defenderWon = { ...createSumoMatch('m', 'aaaa', 'bbbb', 0), finished: true, winner: 0 };
    expect(sumoNextPairing(defenderWon, [], 2))
      .toEqual({ players: ['aaaa', SUMO_NPC_ID], queue: [], stage: 2 });
    // 列が残っていれば次の乱入者と対人戦、再開ステージは引き継ぐ
    expect(sumoNextPairing(defenderWon, ['cccc'], 2))
      .toEqual({ players: ['aaaa', 'cccc'], queue: [], stage: 2 });
    // 引き分けは同じ相手と再戦、再開ステージは2のまま
    const pvpDraw = { ...defenderWon, winner: 'draw' };
    expect(sumoNextPairing(pvpDraw, [], 2))
      .toEqual({ players: ['aaaa', 'bbbb'], queue: [], stage: 2, rematch: true });
    // 乱入者が勝てばステージ1から（列が残っていても再開は1）
    const intruderWon = { ...defenderWon, winner: 1 };
    expect(sumoNextPairing(intruderWon, [], 2))
      .toEqual({ players: ['bbbb', SUMO_NPC_ID], queue: [], stage: 1 });
    expect(sumoNextPairing(intruderWon, ['cccc'], 2))
      .toEqual({ players: ['bbbb', 'cccc'], queue: [], stage: 1 });
    // NPC戦引き分けはゲームオーバー（列の先頭がステージ1から）
    const npcDraw = { ...npcWon, winner: 'draw' };
    expect(sumoNextPairing(npcDraw, ['bbbb'], 3))
      .toEqual({ players: ['bbbb', SUMO_NPC_ID], queue: [], stage: 1 });
    // 横綱戦で乱入 → 勝ってももう一度横綱戦（クリアは横綱撃破で列が空のとき）
    const yokozunaWon = sumoNextPairing(npcWon, ['bbbb'], SUMO_MAX_STAGE);
    expect(yokozunaWon.stage).toBe(SUMO_MAX_STAGE);
    const redo = sumoNextPairing(defenderWon, [], yokozunaWon.stage);
    expect(redo).toEqual({ players: ['aaaa', SUMO_NPC_ID], queue: [], stage: SUMO_MAX_STAGE });
    expect(sumoNextPairing(intruderWon, [], yokozunaWon.stage).stage).toBe(1);
  });

  it('上位ステージほど前の手を読んで破る手を出す', () => {
    let read1 = 0; let read3 = 0; let idle1 = 0; let idle5 = 0;
    for (let turn = 1; turn <= 1000; turn++) {
      if (sumoNpcHand('npc-m', turn, 1, 'tsuppari') === 'inasu') read1 += 1;
      if (sumoNpcHand('npc-m', turn, 3, 'tsuppari') === 'inasu') read3 += 1;
      if (sumoNpcHand('npc-m', turn, 1, null) === 'idle') idle1 += 1;
      if (sumoNpcHand('npc-m', turn, 5, null) === 'idle') idle5 += 1;
    }
    expect(read3).toBeGreaterThan(read1 + 100);
    expect(idle1).toBeGreaterThan(150);
    expect(idle5).toBe(0);
    expect(sumoNpcHand('npc-m', 3, 5, 'gappuri')).toBe(sumoNpcHand('npc-m', 3, 5, 'gappuri'));
  });

  it('大関・横綱は読み返しを混ぜて単調な読み返しで勝ち切れない', () => {
    // 前の手つっぱりに対して: 破る手=いなす、同じ手=つっぱり、
    // 読み返し破り=がっぷり。横綱は40/35/25%前後で混ざる
    const counts = { inasu: 0, tsuppari: 0, gappuri: 0, idle: 0 };
    for (let turn = 1; turn <= 4000; turn++) {
      counts[sumoNpcHand('npc-mix', turn, 5, 'tsuppari')] += 1;
    }
    expect(counts.idle).toBe(0);
    expect(counts.inasu).toBeGreaterThan(1400);
    expect(counts.inasu).toBeLessThan(1800);
    expect(counts.tsuppari).toBeGreaterThan(1200);
    expect(counts.tsuppari).toBeLessThan(1600);
    expect(counts.gappuri).toBeGreaterThan(800);
    expect(counts.gappuri).toBeLessThan(1200);
    // 料金は初戦2・コンティニュー1・乱入1
    expect(SUMO_START_FEE).toBe(2);
    expect(SUMO_CONTINUE_FEE).toBe(1);
    expect(SUMO_PLAY_FEE).toBe(1);
  });
});

describe('sumoBgmSong', () => {
  it('is a looping 8-bar song with all tracks the same length', () => {
    const song = sumoBgmSong();
    expect(song.loop).toBe(true);
    expect(song.bpm).toBeGreaterThanOrEqual(40);
    expect(song.bpm).toBeLessThanOrEqual(300);
    expect(song.tracks.length).toBeLessThanOrEqual(4);
    const beats = song.tracks.map((tr) => tr.steps.reduce((sum, step) => sum + step[1], 0));
    expect(new Set(beats).size).toBe(1);
    expect(beats[0]).toBe(32);
    for (const tr of song.tracks) {
      expect(['square', 'triangle', 'sine', 'sawtooth', 'noise']).toContain(tr.wave);
      expect(tr.volume).toBeGreaterThan(0);
      expect(tr.volume).toBeLessThanOrEqual(0.3);
    }
  });
});
