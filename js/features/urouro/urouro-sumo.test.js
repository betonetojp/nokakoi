import { describe, it, expect } from 'vitest';
import {
  createSumoMatch,
  resolveSumoTurn,
  sumoSukashi,
  sumoRewardFor,
  SUMO_RING_RADIUS,
  sumoNpcHand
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
    let t = match();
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

  it('報酬は勝ち+3／引き分け+1／負け+1', () => {
    let s = match();
    for (let i = 0; i < 4; i++) s = resolveSumoTurn(s, 'tsuppari', 'gappuri');
    expect(s.winner).toBe(0);
    expect(sumoRewardFor(s, 0)).toBe(3);
    expect(sumoRewardFor(s, 1)).toBe(1);
    let d = match();
    for (let i = 0; i < 3; i++) d = resolveSumoTurn(d, 'idle', 'idle');
    expect(sumoRewardFor(d, 0)).toBe(1);
    expect(sumoRewardFor(match(), 0)).toBe(0);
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
});
