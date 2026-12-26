// ベータ環境 (github.io) でだけ PWA の見た目を黒地に差し替える。
//
// 同じビルドがベータ → 本番へ取り込まれる運用なので、manifest や
// アイコンをビルド時に固定すると本番にも黒地が入ってしまう。
// 代わりに両環境分の資産 (manifest-beta.json / 黒地アイコン /
// splash-beta/) を同梱し、ベータの hostname で開かれたときだけ
// ここで参照先を差し替える。本番では何もしない。
//
// manifest link の href 差し替えは仕様で想定された使い方
// (Web App Manifest の i18n 付録が動的な差し替えを明示) で、
// Chrome は href 変更時に manifest を取り直す。インストール判定や
// WebAPK 生成はインストール操作の時点で現在の link 先を読むため、
// メニュー / navigator.install() のどちらでも黒地版が使われる。
// iOS の apple-touch-icon / 起動画面も「ホーム画面に追加」の時点で
// DOM の link を読むので、同じ差し替えで効く。

import { isUrouroBetaHostname } from '../features/urouro/urouro-env.js';

export function applyBetaPwaAssets(doc, hostname) {
  if (!doc || !isUrouroBetaHostname(hostname)) return false;

  const manifest = doc.querySelector('link[rel="manifest"]');
  if (manifest) manifest.setAttribute('href', 'manifest-beta.json');

  const touchIcon = doc.querySelector('link[rel="apple-touch-icon"]');
  if (touchIcon) touchIcon.setAttribute('href', 'icon/apple-touch-icon-beta.png');

  for (const link of doc.querySelectorAll('link[rel="apple-touch-startup-image"]')) {
    const href = link.getAttribute('href') || '';
    if (href.startsWith('splash/')) {
      link.setAttribute('href', `splash-beta/${href.slice('splash/'.length)}`);
    }
  }

  // ページタイトルも β 付きにして、ブックマーク・タブ・iOS の
  // ホーム画面名でも本番と区別できるようにする。
  // document.title を動的に書き換える箇所はアプリ内に無い
  // (replaceState の第2引数で読むだけ) ので競合しない。
  if (doc.title === 'nokakoi') doc.title = 'nokakoi β';

  // iOS のホーム画面名は apple-mobile-web-app-title が優先される。
  // メタが無いと差し替え前の title / manifest 名を掴んで β が切れる
  // ことがあるため、メタ自体も β 付きへ差し替える。
  const appTitle = doc.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (appTitle) appTitle.setAttribute('content', 'nokakoi β');

  // ブラウザタブの favicon も黒地にして、タブでも区別できるようにする
  for (const link of doc.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"]')) {
    link.setAttribute('href', 'icon/nokakoi-beta-192.png');
  }

  return true;
}

try {
  applyBetaPwaAssets(document, location.hostname);
} catch {
  // PWA の見た目差し替えは progressive enhancement。失敗しても通常表示。
}
