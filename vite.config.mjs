import { defineConfig } from 'vite';
import { copyFile, cp, readFile } from 'node:fs/promises';
import path from 'node:path';
import { generatePwaAssets } from './scripts/pwa-assets.mjs';

const htmlPartials = {
  'partials/modals-main.html': new URL('./partials/modals-main.html', import.meta.url),
  'partials/modals-app.html': new URL('./partials/modals-app.html', import.meta.url),
  'partials/modals-support.html': new URL('./partials/modals-support.html', import.meta.url)
};

// ビルド時刻は JS バンドルに埋め込まず、index.html の data-build-time 属性へ
// 注入する。バンドルに埋めるとエントリチャンクのハッシュが毎ビルド変わり、
// ファイル名を参照し合うチャンク群が連鎖して改名されるため（詳細は
// js/core/build-info.js のコメント参照）。
const BUILD_TIME_PLACEHOLDER = '__BUILD_TIME__';

function currentBuildTime() {
  return new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' });
}

function htmlPartialsPlugin() {
  return {
    name: 'nokakoi-html-partials',
    transformIndexHtml: {
      order: 'pre',
      async handler(html) {
        const entries = await Promise.all(
          Object.entries(htmlPartials).map(async ([name, path]) => [name, await readFile(path, 'utf8')])
        );
        const withPartials = entries.reduce(
          (result, [name, partial]) => result.replace(`<!-- @include ${name} -->`, partial.trimEnd()),
          html
        );
        return withPartials.replaceAll(BUILD_TIME_PLACEHOLDER, currentBuildTime());
      }
    }
  };
}

function docsCopyPlugin() {
  let outDir = 'dist';
  return {
    name: 'nokakoi-docs-copy',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      // テスト環境でもスタジオ・リレー健康診断を開けるよう docs を同梱する
      await cp(path.resolve('docs/sfx'), path.join(outDir, 'docs/sfx'), { recursive: true });
      await cp(path.resolve('docs/relays'), path.join(outDir, 'docs/relays'), { recursive: true });
    }
  };
}

function githubPages404Plugin() {
  return {
    name: 'nokakoi-github-pages-404',
    enforce: 'post',
    // closeBundle で dist/index.html をコピーすると、環境によっては
    // index.html の書き出し前に走って ENOENT になる（CIで発生）。
    // バンドル生成時点で index.html アセットを複製して競合をなくす
    generateBundle(options, bundle) {
      const index = bundle['index.html'];
      if (index && index.type === 'asset') {
        this.emitFile({ type: 'asset', fileName: '404.html', source: index.source });
      }
    }
  };
}


// maskable アイコン / apple-touch-icon / iOS 起動画面は既存アイコンから
// ビルド時に生成する (PNG バイナリをリポジトリに置かないため)
function pwaAssetsPlugin() {
  return {
    name: 'nokakoi-pwa-assets',
    async generateBundle() {
      const assets = await generatePwaAssets(path.resolve('.'));
      for (const [fileName, source] of assets) {
        this.emitFile({ type: 'asset', fileName, source });
      }
    }
  };
}

export default defineConfig({
  plugins: [htmlPartialsPlugin(), docsCopyPlugin(), githubPages404Plugin(), pwaAssetsPlugin()],
  base: './',
  root: '.',
  publicDir: 'public',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: ['es2020', 'safari13']
  },
  server: {
    port: 8000,
    strictPort: true
  }
});
