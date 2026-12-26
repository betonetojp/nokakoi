import { describe, expect, it } from 'vitest';
import { decodePng, generatePwaAssets } from './pwa-assets.mjs';

describe('generatePwaAssets', () => {
  it('maskable / apple-touch-icon / 起動画面9枚を生成する', async () => {
    const assets = await generatePwaAssets(process.cwd());
    expect([...assets.keys()].sort()).toEqual(
      [
        'icon/apple-touch-icon.png',
        'icon/nokakoi-maskable-512.png',
        'splash/apple-splash-1170x2532.png',
        'splash/apple-splash-1179x2556.png',
        'splash/apple-splash-1242x2688.png',
        'splash/apple-splash-1290x2796.png',
        'splash/apple-splash-1536x2048.png',
        'splash/apple-splash-1668x2388.png',
        'splash/apple-splash-2048x2732.png',
        'splash/apple-splash-750x1334.png',
        'splash/apple-splash-828x1792.png'
      ].sort()
    );
    for (const [fileName, buffer] of assets) {
      const image = decodePng(buffer);
      const match = fileName.match(/(\d+)x(\d+)\.png$/);
      if (match) {
        expect(image.width).toBe(Number(match[1]));
        expect(image.height).toBe(Number(match[2]));
      }
      // 四隅はブランドピンク地
      expect([...image.pixels.subarray(0, 3)]).toEqual([0xff, 0xea, 0xf5]);
    }
    const maskable = decodePng(assets.get('icon/nokakoi-maskable-512.png'));
    expect(maskable.width).toBe(512);
    const touch = decodePng(assets.get('icon/apple-touch-icon.png'));
    expect(touch.width).toBe(180);
  });
});
