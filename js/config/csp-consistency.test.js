import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import cspPolicy from '../../scripts/csp-policy.js';

const { CSP_POLICY, extractMetaCsp, extractHtaccessCsp } = cspPolicy;

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// CSP の正本は scripts/csp-policy.js のみ。index.html の meta と
// .htaccess の Header が正本と一致していることをここで固定し、
// 片方だけ書き換える事故（片側だけ緩い/厳しい CSP になる）を防ぐ。
describe('CSP consistency (single source of truth: scripts/csp-policy.js)', () => {
  it('index.html meta CSP matches the canonical policy', () => {
    const html = readFileSync(path.join(root, 'index.html'), 'utf8');
    expect(extractMetaCsp(html)).toBe(CSP_POLICY);
  });

  it('.htaccess CSP header matches the canonical policy', () => {
    const text = readFileSync(path.join(root, '.htaccess'), 'utf8');
    expect(extractHtaccessCsp(text)).toBe(CSP_POLICY);
  });
});
