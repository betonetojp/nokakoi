// ============================================================================
// CSP POLICY (single source of truth)
// ============================================================================
// Content-Security-Policy の正本はこのファイルだけ。
// index.html の meta と .htaccess の Header は `npm run csp:sync` で
// ここから伝播させる。手で両方を書き換えないこと。
// 整合性は `npm run csp:check`（CI でも実行）と
// js/config/csp-consistency.test.js で検証される。

const CSP_POLICY = "default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; connect-src 'self' wss: https: ws://localhost:* ws://127.0.0.1:*; img-src 'self' data: https: blob:; media-src 'self' https: blob:; frame-src 'self' https:; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self';";

const META_PATTERN = /(http-equiv="Content-Security-Policy" content=")([^"]*)(")/;
const HTACCESS_PATTERN = /(Header set Content-Security-Policy ")([^"]*)(")/;

function extractMetaCsp(html) {
  const m = String(html).match(META_PATTERN);
  return m ? m[2] : null;
}

function extractHtaccessCsp(text) {
  const m = String(text).match(HTACCESS_PATTERN);
  return m ? m[2] : null;
}

function applyMetaCsp(html, policy) {
  if (!META_PATTERN.test(html)) {
    throw new Error('index.html: Content-Security-Policy meta not found');
  }
  return String(html).replace(META_PATTERN, `$1${policy}$3`);
}

function applyHtaccessCsp(text, policy) {
  if (!HTACCESS_PATTERN.test(text)) {
    throw new Error('.htaccess: Content-Security-Policy header not found');
  }
  return String(text).replace(HTACCESS_PATTERN, `$1${policy}$3`);
}

module.exports = {
  CSP_POLICY,
  extractMetaCsp,
  extractHtaccessCsp,
  applyMetaCsp,
  applyHtaccessCsp
};
