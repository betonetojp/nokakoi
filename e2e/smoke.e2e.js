// E2E スモークテスト（Tier 1: 未ログイン）
// 「ビルドした実物がブラウザで起動し、最低限の画面が出るか」だけを見る。
// 機能の深い検証は Vitest 側の担当。ここが赤くなるのは、ビルド・配信・
// CSP・初期化まわりが壊れた時。
const { test, expect } = require('@playwright/test');

// リレー接続まわりのネットワーク由来エラーは環境で揺れるので対象外にする。
// CSP 違反と未捕捉例外（pageerror）は常に対象。
function isNetworkNoise(text) {
  return /websocket|net::|failed to load resource|ERR_|failed to fetch|GeoRelayDirectory/i.test(text);
}

test.beforeEach(async ({ page }) => {
  await page.context().clearCookies();
});

test('アプリが起動し、フッターにバージョンが出て、ログイン導線が見える', async ({ page }) => {
  const pageErrors = [];
  const cspViolations = [];
  const consoleErrors = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (/Content Security Policy/i.test(text)) cspViolations.push(text);
    else if (!isNetworkNoise(text)) consoleErrors.push(text);
  });

  // 起動タブ（うろうろ）ではフッターを出さないので、グローバルで開く
  // （未ログインではホームは見えないタブのため）
  await page.goto('/?tab=global');

  // シェル（フィード領域）が描画される
  await expect(page.locator('#feeds')).toBeVisible();

  // フッターのビルド情報にバージョンが出る（buildTime 分離の回帰検知も兼ねる）
  const buildInfo = page.locator('#buildInfo');
  await expect(buildInfo).toBeVisible();
  await expect(buildInfo).toContainText(/v\d+\.\d+\.\d+/);

  // 未ログインでもヘッダーにログイン導線が見える
  await expect(page.locator('#openLoginModalBtn')).toBeVisible();

  expect(cspViolations, 'CSP violations').toEqual([]);
  expect(pageErrors, 'uncaught exceptions').toEqual([]);
  expect(consoleErrors, 'console errors').toEqual([]);
});

test('ログイン方法モーダルが開ける', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#openLoginModalBtn')).toBeVisible();
  await page.locator('#openLoginModalBtn').click();
  await expect(page.locator('#loginMethodModal')).toBeVisible();
});

test('localhost では Service Worker が登録されない（ローカル開発ポリシー）', async ({ page }) => {
  // js/boot/service-worker.js: localhost では既存 SW を解除し、登録しない。
  // 本番オリジンでの登録は localhost からは検証できないため、ここでは
  // ローカルポリシー側が守られていることを固定する。
  await page.goto('/');
  await expect(page.locator('#feeds')).toBeVisible();
  await expect
    .poll(async () => page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return 'unsupported';
      const regs = await navigator.serviceWorker.getRegistrations();
      return regs.length;
    }), { timeout: 10_000 })
    .toBe(0);
});
