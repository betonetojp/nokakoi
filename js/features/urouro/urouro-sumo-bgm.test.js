import { describe, it, expect } from 'vitest';
import {
  SUMO_BGM_IDS,
  sumoBgmIdForStage,
  getSumoBgmRaw,
  getSumoBgmSong
} from './urouro-sumo-bgm.js';

const EXPECTED_IDS = [
  'stage1', 'stage2', 'stage3', 'stage4', 'stage5',
  'intrude', 'victory', 'ending', 'continue', 'gameover'
];

const EXPECTED_BEATS = {
  stage1: 64,
  stage2: 64,
  stage3: 64,
  stage4: 64,
  stage5: 64,
  intrude: 64,
  victory: 8,
  ending: 64,
  continue: 32,
  gameover: 8
};

const ONE_SHOT_IDS = new Set(['victory', 'gameover']);
const VALID_WAVES = ['square', 'triangle', 'sine', 'sawtooth', 'noise'];

describe('urouro-sumo-bgm', () => {
  it('exposes all 10 approved track IDs', () => {
    expect(SUMO_BGM_IDS).toEqual(EXPECTED_IDS);
  });

  it('clamps sumoBgmIdForStage to stage1..stage5', () => {
    expect(sumoBgmIdForStage(0)).toBe('stage1');
    expect(sumoBgmIdForStage(-3)).toBe('stage1');
    expect(sumoBgmIdForStage(null)).toBe('stage1');
    expect(sumoBgmIdForStage(undefined)).toBe('stage1');
    expect(sumoBgmIdForStage(1)).toBe('stage1');
    expect(sumoBgmIdForStage(2)).toBe('stage2');
    expect(sumoBgmIdForStage(3.9)).toBe('stage3');
    expect(sumoBgmIdForStage(4)).toBe('stage4');
    expect(sumoBgmIdForStage(5)).toBe('stage5');
    expect(sumoBgmIdForStage(9)).toBe('stage5');
  });

  it('returns null for unknown track IDs', () => {
    expect(getSumoBgmRaw('unknown')).toBeNull();
    expect(getSumoBgmSong('unknown')).toBeNull();
  });

  it.each(EXPECTED_IDS)('validates raw and merged song data for %s', (id) => {
    const raw = getSumoBgmRaw(id);
    expect(raw).toBeTruthy();
    expect(raw.id).toBe(id);
    expect(raw.root).toBeTruthy();
    expect(raw.root.bpm).toBeGreaterThanOrEqual(40);
    expect(raw.root.bpm).toBeLessThanOrEqual(300);
    expect(raw.root.tracks.length).toBe(4);
    expect(raw.root.loop).toBe(!ONE_SHOT_IDS.has(id));

    const expectedBeats = EXPECTED_BEATS[id];
    const parts = raw.fork ? [raw.root, raw.fork] : [raw.root];
    if (raw.fork) {
      expect(raw.root.collab).toBe(true);
      expect(raw.fork.bpm).toBe(raw.root.bpm);
      expect(raw.fork.loop).toBe(raw.root.loop);
      expect(raw.fork.tracks.length).toBe(4);
    }

    for (const part of parts) {
      for (const tr of part.tracks) {
        expect(VALID_WAVES).toContain(tr.wave);
        expect(tr.volume).toBeGreaterThanOrEqual(0.01);
        expect(tr.volume).toBeLessThanOrEqual(0.3);
        const totalBeats = tr.steps.reduce((sum, step) => sum + step[1], 0);
        expect(totalBeats).toBeCloseTo(expectedBeats, 2);
      }
    }

    const song = getSumoBgmSong(id);
    expect(song).toBeTruthy();
    expect(song.loop).toBe(!ONE_SHOT_IDS.has(id));
    expect(song.beats).toBeCloseTo(expectedBeats, 2);
    if (raw.fork) {
      expect(song.tracks.length).toBe(8);
      expect(song.forkLayers.length).toBe(2);
    } else {
      expect(song.tracks.length).toBe(4);
    }

    // Cached instance check
    expect(getSumoBgmSong(id)).toBe(song);
  });
});
