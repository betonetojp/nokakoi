// ベータ (github.io) では manifest 参照を黒地版へ即座に差し替える。
// module スクリプト (beta-pwa.js) は実行が遅れるため、その間に Chrome が
// manifest.json を読み、インストール済みアプリの更新確認で
// 「nokakoi β → nokakoi」のブランド変更として検出してしまう。
// ここは同期実行の通常スクリプトで、manifest link の直後に置く。
(function () {
  try {
    var h = String(location.hostname || '').toLowerCase();
    if (h !== 'github.io' && !h.endsWith('.github.io')) return;
    var manifest = document.querySelector('link[rel="manifest"]');
    if (manifest) manifest.setAttribute('href', 'manifest-beta.json');
  } catch (e) { /* progressive enhancement */ }
})();
