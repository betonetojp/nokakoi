// ============================================================================
// インストールボタン (Web Install API: navigator.install)
// ============================================================================
// デスクトップ版 Chrome / Edge 158 以降でのみ navigator.install が存在する。
// Android / Safari / Firefox では未対応のため、ボタンは表示されず、
// 既存の案内 (ブラウザメニューからのインストール等) がそのまま残る。
// manifest には安定した id が必要 (public/manifest.json の "id": "./")。

export function isInstallSupported(nav = globalThis.navigator) {
  return Boolean(nav) && typeof nav.install === 'function';
}

export function isStandaloneDisplay(win = globalThis.window) {
  if (!win) return false;
  try {
    if (typeof win.matchMedia === 'function'
      && win.matchMedia('(display-mode: standalone)').matches) {
      return true;
    }
  } catch (e) { /* ignore */ }
  // iOS Safari のホーム画面起動時
  return Boolean(win.navigator && win.navigator.standalone);
}

export function setupInstallButton({
  button,
  nav = globalThis.navigator,
  win = globalThis.window,
} = {}) {
  if (!button) return () => {};
  let installed = false;

  const updateVisibility = () => {
    button.hidden = installed
      || !isInstallSupported(nav)
      || isStandaloneDisplay(win);
  };

  const onAppInstalled = () => {
    installed = true;
    updateVisibility();
  };

  const onClick = async () => {
    if (!isInstallSupported(nav) || button.disabled) return;
    button.disabled = true;
    try {
      // 引数なし = 現在のページのアプリをインストールする。
      // すでにインストール済みの場合はアプリを開いて解決する。
      await nav.install();
      installed = true;
    } catch (err) {
      // AbortError: ユーザーがダイアログをキャンセルした。再試行できるよう残す。
      // それ以外 (DataError 等): インストール可能な状態ではないので隠す。
      if (!err || err.name !== 'AbortError') {
        installed = true;
      }
    } finally {
      button.disabled = false;
      updateVisibility();
    }
  };

  button.addEventListener('click', onClick);
  if (win && typeof win.addEventListener === 'function') {
    win.addEventListener('appinstalled', onAppInstalled);
  }
  updateVisibility();

  return () => {
    button.removeEventListener('click', onClick);
    if (win && typeof win.removeEventListener === 'function') {
      win.removeEventListener('appinstalled', onAppInstalled);
    }
  };
}
