import { defineConfig } from 'vite';
import { copyFile, readFile } from 'node:fs/promises';
import path from 'node:path';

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

function githubPages404Plugin() {
  let outDir = 'dist';
  return {
    name: 'nokakoi-github-pages-404',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      await copyFile(path.join(outDir, 'index.html'), path.join(outDir, '404.html'));
    }
  };
}

export default defineConfig({
  plugins: [htmlPartialsPlugin(), githubPages404Plugin()],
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
