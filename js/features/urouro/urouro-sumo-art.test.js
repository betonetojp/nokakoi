import { describe, it, expect } from 'vitest';
import { SUMO_NPC_PORTRAITS, sumoNpcPixelSvg } from './urouro-sumo-art.js';

describe('urouro-sumo-art', () => {
  it('defines 5 valid 16x16 pixel-art portraits with complete palettes', () => {
    expect(Object.keys(SUMO_NPC_PORTRAITS).map(Number).sort((a, b) => a - b))
      .toEqual([1, 2, 3, 4, 5]);
    for (let stage = 1; stage <= 5; stage++) {
      const p = SUMO_NPC_PORTRAITS[stage];
      expect(p.bg).toMatch(/^#[0-9a-f]{6}$/i);
      expect(p.grid).toHaveLength(16);
      for (const row of p.grid) {
        expect(row).toHaveLength(16);
        for (const ch of row) {
          if (ch !== '.') {
            expect(p.palette[ch], `stage ${stage} missing palette key ${ch}`).toBeTruthy();
          }
        }
      }
    }
  });

  it('generates distinct crispEdges SVGs for stages 1..5 and clamps out-of-range values', () => {
    const svgs = [1, 2, 3, 4, 5].map((s) => sumoNpcPixelSvg(s));
    expect(new Set(svgs).size).toBe(5);
    for (const svg of svgs) {
      expect(svg).toContain('viewBox="0 0 16 16"');
      expect(svg).toContain('shape-rendering="crispEdges"');
      expect(svg).toContain('<rect ');
    }
    expect(sumoNpcPixelSvg(0)).toBe(svgs[0]);
    expect(sumoNpcPixelSvg(99)).toBe(svgs[4]);
    expect(sumoNpcPixelSvg(3, { className: 'extra"bad' }))
      .toContain('class="urouro-sumo-npc-pixel extrabad"');
  });
});
