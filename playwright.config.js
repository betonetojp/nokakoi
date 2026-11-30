// Playwright E2E (smoke) configuration.
// スモークテストは e2e/*.e2e.js。Vitest の対象（*.test.js / *.spec.js）と
// 名前を分けてあるので、ユニットテスト側には混ざらない。
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.js',
  timeout: 30_000,
  retries: 0,
  use: {
    baseURL: 'http://localhost:8000'
  },
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:8000',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000
  }
});
