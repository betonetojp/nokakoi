// ============================================================================
// インストールボタン (Web Install API: navigator.install)
// ============================================================================
// デスクトップ版 Chrome / Edge 158 以降は navigator.install、
// Android Chrome は beforeinstallprompt を捕まえてボタンから出す。
// バナーを無視しても、捕まえたイベントで後からインストールできる。
// Safari / Firefox では未対応のため、ボタンは表示されず、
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
  let deferredPrompt = null;

  const updateVisibility = () => {
    button.hidden = installed
      || (!isInstallSupported(nav) && !deferredPrompt)
      || isStandaloneDisplay(win);
  };

  const onBeforeInstallPrompt = (e) => {
    // バナーを出さず、案内所のボタンからいつでも出せるように保持する
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    deferredPrompt = e;
    updateVisibility();
  };

  const onAppInstalled = () => {
    installed = true;
    updateVisibility();
  };

  const onClick = async () => {
    if (button.disabled) return;
    if (deferredPrompt) {
      const promptEvent = deferredPrompt;
      deferredPrompt = null;
      button.disabled = true;
      try {
        await promptEvent.prompt();
        const choice = promptEvent.userChoice ? await promptEvent.userChoice : null;
        if (choice && choice.outcome === 'accepted') installed = true;
      } catch (e) { /* キャンセル等。イベントは消費済み */ }
      button.disabled = false;
      updateVisibility();
      return;
    }
    if (!isInstallSupported(nav)) return;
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
    win.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
  }
  updateVisibility();

  return () => {
    button.removeEventListener('click', onClick);
    if (win && typeof win.removeEventListener === 'function') {
      win.removeEventListener('appinstalled', onAppInstalled);
      win.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    }
  };
}
