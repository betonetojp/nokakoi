// PWA 用アイコン・起動画面のビルド時生成。
//
// maskable アイコン / apple-touch-icon / iOS 起動画面は、既存の透過アイコン
// (public/icon/nokakoi-512.png) をブランドピンク地に合成したものなので、
// PNG バイナリをリポジトリに置かず、ビルド時にここで生成する。
// 画像ライブラリを増やさないため、PNG の読み書きは最小実装で行う
// (入力は 8bit RGBA 前提、出力は 8bit RGB)。

import { deflateSync, inflateSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const BG = [0xff, 0xea, 0xf5]; // ブランドピンク (#ffeaf5)
const BETA_BG = [0x00, 0x00, 0x00]; // ベータ用 黒 (#000000)。本番と一目で区別するため

const SPLASH_SIZES = [
  [1290, 2796],
  [1179, 2556],
  [1170, 2532],
  [1242, 2688],
  [828, 1792],
  [750, 1334],
  [1536, 2048],
  [1668, 2388],
  [2048, 2732]
];

// --- PNG 読み込み (8bit RGBA / RGB) ---

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

export function decodePng(buffer) {
  if (buffer.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = 6;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8) throw new Error(`unsupported bit depth: ${data[8]}`);
      colorType = data[9];
      if (colorType !== 6 && colorType !== 2) {
        throw new Error(`unsupported color type: ${colorType}`);
      }
      if (data[12] !== 0) throw new Error('interlaced PNG is not supported');
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  const channels = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const pixels = Buffer.alloc(width * height * 4);
  const row = new Uint8Array(stride);
  const prevRow = new Uint8Array(stride);
  let pos = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[pos++];
    for (let x = 0; x < stride; x++) {
      const value = raw[pos++];
      const a = x >= channels ? row[x - channels] : 0;
      const b = prevRow[x];
      const c = x >= channels ? prevRow[x - channels] : 0;
      let restored;
      switch (filter) {
        case 0: restored = value; break;
        case 1: restored = value + a; break;
        case 2: restored = value + b; break;
        case 3: restored = value + ((a + b) >> 1); break;
        case 4: restored = value + paeth(a, b, c); break;
        default: throw new Error(`unknown PNG filter: ${filter}`);
      }
      row[x] = restored & 0xff;
    }
    for (let x = 0; x < width; x++) {
      const src = x * channels;
      const dst = (y * width + x) * 4;
      pixels[dst] = row[src];
      pixels[dst + 1] = row[src + 1];
      pixels[dst + 2] = row[src + 2];
      pixels[dst + 3] = channels === 4 ? row[src + 3] : 255;
    }
    prevRow.set(row);
  }
  return { width, height, pixels };
}

// --- PNG 書き出し (8bit RGB) ---

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

export function encodePngRgb(width, height, rgb) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgb.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

// --- 合成 ---

// アイコン (RGBA) を size×size に縮小し、bg 地の width×height キャンバス
// 中央へ alpha 合成した RGB バッファを返す
function compose(icon, width, height, iconSize, bg = BG) {
  const rgb = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    rgb[i * 3] = bg[0];
    rgb[i * 3 + 1] = bg[1];
    rgb[i * 3 + 2] = bg[2];
  }
  const originX = Math.round((width - iconSize) / 2);
  const originY = Math.round((height - iconSize) / 2);
  const scale = icon.width / iconSize;
  for (let y = 0; y < iconSize; y++) {
    // バイリニア補間 (縮小時のエイリアスを抑える)
    const srcY = Math.min(icon.height - 1, (y + 0.5) * scale - 0.5);
    const y0 = Math.max(0, Math.floor(srcY));
    const y1 = Math.min(icon.height - 1, y0 + 1);
    const fy = srcY - y0;
    for (let x = 0; x < iconSize; x++) {
      const srcX = Math.min(icon.width - 1, (x + 0.5) * scale - 0.5);
      const x0 = Math.max(0, Math.floor(srcX));
      const x1 = Math.min(icon.width - 1, x0 + 1);
      const fx = srcX - x0;
      const dst = ((originY + y) * width + originX + x) * 3;
      for (let ch = 0; ch < 3; ch++) {
        const top =
          icon.pixels[(y0 * icon.width + x0) * 4 + ch] * (1 - fx) +
          icon.pixels[(y0 * icon.width + x1) * 4 + ch] * fx;
        const bottom =
          icon.pixels[(y1 * icon.width + x0) * 4 + ch] * (1 - fx) +
          icon.pixels[(y1 * icon.width + x1) * 4 + ch] * fx;
        const color = top * (1 - fy) + bottom * fy;
        const alphaTop =
          icon.pixels[(y0 * icon.width + x0) * 4 + 3] * (1 - fx) +
          icon.pixels[(y0 * icon.width + x1) * 4 + 3] * fx;
        const alphaBottom =
          icon.pixels[(y1 * icon.width + x0) * 4 + 3] * (1 - fx) +
          icon.pixels[(y1 * icon.width + x1) * 4 + 3] * fx;
        const alpha = (alphaTop * (1 - fy) + alphaBottom * fy) / 255;
        rgb[dst + ch] = Math.round(color * alpha + bg[ch] * (1 - alpha));
      }
    }
  }
  return rgb;
}

// dist 相対パス -> PNG Buffer の Map を返す
export async function generatePwaAssets(rootDir) {
  const iconBuffer = await readFile(path.join(rootDir, 'public/icon/nokakoi-512.png'));
  const icon = decodePng(iconBuffer);

  const assets = new Map();
  assets.set(
    'icon/nokakoi-maskable-512.png',
    encodePngRgb(512, 512, compose(icon, 512, 512, 512))
  );
  assets.set(
    'icon/apple-touch-icon.png',
    encodePngRgb(180, 180, compose(icon, 180, 180, 180))
  );
  for (const [width, height] of SPLASH_SIZES) {
    const iconSize = Math.round(Math.min(width, height) / 3);
    assets.set(
      `splash/apple-splash-${width}x${height}.png`,
      encodePngRgb(width, height, compose(icon, width, height, iconSize))
    );
  }

  // ベータ用 (黒地)。同じビルドが本番へ取り込まれるため、両環境分を
  // 生成しておき、ベータ (github.io) でだけ js/boot/beta-pwa.js が
  // manifest / apple-touch-icon / 起動画面の参照先をこちらへ差し替える。
  // 本番では参照されないので見た目に影響しない。
  assets.set(
    'icon/nokakoi-beta-192.png',
    encodePngRgb(192, 192, compose(icon, 192, 192, 192, BETA_BG))
  );
  assets.set(
    'icon/nokakoi-beta-512.png',
    encodePngRgb(512, 512, compose(icon, 512, 512, 512, BETA_BG))
  );
  assets.set(
    'icon/nokakoi-beta-maskable-512.png',
    encodePngRgb(512, 512, compose(icon, 512, 512, 512, BETA_BG))
  );
  assets.set(
    'icon/apple-touch-icon-beta.png',
    encodePngRgb(180, 180, compose(icon, 180, 180, 180, BETA_BG))
  );
  for (const [width, height] of SPLASH_SIZES) {
    const iconSize = Math.round(Math.min(width, height) / 3);
    assets.set(
      `splash-beta/apple-splash-${width}x${height}.png`,
      encodePngRgb(width, height, compose(icon, width, height, iconSize, BETA_BG))
    );
  }
  return assets;
}
