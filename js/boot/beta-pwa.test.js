import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyBetaPwaAssets } from './beta-pwa.js';

function fakeLink(href) {
  return {
    attrs: { href },
    getAttribute(name) { return this.attrs[name] ?? null; },
    setAttribute(name, value) { this.attrs[name] = value; }
  };
}

function fakeDoc() {
  const links = {
    manifest: fakeLink('manifest.json'),
    touch: fakeLink('icon/apple-touch-icon.png'),
    splash: [fakeLink('splash/apple-splash-1170x2532.png')],
    icons: [fakeLink('icon/nokakoi.png'), fakeLink('icon/nokakoi.png')],
    appTitle: { attrs: { content: 'nokakoi' }, setAttribute(name, value) { this.attrs[name] = value; } }
  };
  return {
    title: 'nokakoi',
    links,
    querySelector(selector) {
      if (selector === 'link[rel="manifest"]') return links.manifest;
      if (selector === 'link[rel="apple-touch-icon"]') return links.touch;
      if (selector === 'meta[name="apple-mobile-web-app-title"]') return links.appTitle;
      return null;
    },
    querySelectorAll(selector) {
      if (selector === 'link[rel="apple-touch-startup-image"]') return links.splash;
      if (selector.includes('rel="icon"')) return links.icons;
      return [];
    }
  };
}

describe('applyBetaPwaAssets', () => {
  it('ベータ (github.io) では manifest / アイコン / 起動画面を黒地版へ差し替える', () => {
    const doc = fakeDoc();
    expect(applyBetaPwaAssets(doc, 'betonetojp.github.io')).toBe(true);
    expect(doc.links.manifest.attrs.href).toBe('manifest-beta.json');
    expect(doc.links.touch.attrs.href).toBe('icon/apple-touch-icon-beta.png');
    expect(doc.links.splash[0].attrs.href).toBe('splash-beta/apple-splash-1170x2532.png');
    expect(doc.links.icons[0].attrs.href).toBe('icon/nokakoi-beta-192.png');
    expect(doc.title).toBe('nokakoi β');
    expect(doc.links.appTitle.attrs.content).toBe('nokakoi β');
  });

  it('本番 (nokakoi.com) では何も変えない', () => {
    const doc = fakeDoc();
    expect(applyBetaPwaAssets(doc, 'nokakoi.com')).toBe(false);
    expect(doc.links.manifest.attrs.href).toBe('manifest.json');
    expect(doc.links.touch.attrs.href).toBe('icon/apple-touch-icon.png');
    expect(doc.links.splash[0].attrs.href).toBe('splash/apple-splash-1170x2532.png');
    expect(doc.links.icons[0].attrs.href).toBe('icon/nokakoi.png');
    expect(doc.title).toBe('nokakoi');
    expect(doc.links.appTitle.attrs.content).toBe('nokakoi');
  });

  it('ローカル開発でも何も変えない', () => {
    const doc = fakeDoc();
    expect(applyBetaPwaAssets(doc, 'localhost')).toBe(false);
    expect(doc.links.manifest.attrs.href).toBe('manifest.json');
  });

  it('beta-manifest.js は public/ に置いて dist へそのまま同梱する', () => {
    const root = process.cwd();
    expect(existsSync(join(root, 'public/beta-manifest.js'))).toBe(true);
    const indexHtml = readFileSync(join(root, 'index.html'), 'utf8');
    expect(indexHtml).toContain('<script src="beta-manifest.js" data-cfasync="false"></script>');
    expect(indexHtml).not.toContain('./js/boot/beta-manifest.js');
    const sw = readFileSync(join(root, 'public/sw.js'), 'utf8');
    expect(sw).toContain("'beta-manifest.js'");
  });

  it('Android PWA インストール判定を妨げない設定になっている', () => {
    const root = process.cwd();
    const betaManifest = JSON.parse(readFileSync(join(root, 'public/manifest-beta.json'), 'utf8'));
    expect(betaManifest.id).toBe('/nokakoi/');

    const prodManifest = JSON.parse(readFileSync(join(root, 'public/manifest.json'), 'utf8'));
    expect(prodManifest.id).toBe('./');

    const indexHtml = readFileSync(join(root, 'index.html'), 'utf8');
    expect(indexHtml).not.toContain('http-equiv="Cache-Control"');
    expect(indexHtml).not.toContain('name="mobile-web-app-capable"');
    expect(indexHtml).toContain('name="apple-mobile-web-app-capable"');

    const sw = readFileSync(join(root, 'public/sw.js'), 'utf8');
    const bypassIndex = sw.indexOf("url.pathname.endsWith('/manifest.json')");
    const betaBypassIndex = sw.indexOf("url.pathname.endsWith('/manifest-beta.json')");
    const noStoreIndex = sw.indexOf("cache: 'no-store'");
    expect(bypassIndex).toBeGreaterThan(-1);
    expect(betaBypassIndex).toBeGreaterThan(-1);
    expect(noStoreIndex).toBeGreaterThan(bypassIndex);
    expect(noStoreIndex).toBeGreaterThan(betaBypassIndex);

    const swBoot = readFileSync(join(root, 'js/boot/service-worker.js'), 'utf8');
    expect(swBoot).not.toContain('setTimeout');
  });

  it('SWのキャッシュ削除は nokakoi- プレフィックスだけに限る（他PWAを消さない）', () => {
    const sw = readFileSync(join(process.cwd(), 'public/sw.js'), 'utf8');
    // activate時・CLEAR_CACHE時ともプレフィックス判定がある
    expect(sw.match(/startsWith\('nokakoi-'\)/g)?.length).toBeGreaterThanOrEqual(2);
    expect(sw).not.toContain('if (cacheName !== CACHE_NAME)');
  });
});
