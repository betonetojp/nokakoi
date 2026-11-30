#!/usr/bin/env node
// ============================================================================
// CSP SYNC SCRIPT (for public nokakoi repo)
// ============================================================================
// Propagates the CSP from scripts/csp-policy.js (source of truth) into
// index.html (meta) and .htaccess (Header set).
// Usage:
//   node scripts/sync-csp.js          -> rewrite both files from the source
//   node scripts/sync-csp.js --check  -> verify only, exit 1 on mismatch

const fs = require('fs');
const path = require('path');
const {
  CSP_POLICY,
  extractMetaCsp,
  extractHtaccessCsp,
  applyMetaCsp,
  applyHtaccessCsp
} = require('./csp-policy.js');

const ROOT = path.join(__dirname, '..');
const checkOnly = process.argv.includes('--check');

const targets = [
  { file: path.join(ROOT, 'index.html'), label: 'index.html (meta)', extract: extractMetaCsp, apply: applyMetaCsp },
  { file: path.join(ROOT, '.htaccess'), label: '.htaccess (Header)', extract: extractHtaccessCsp, apply: applyHtaccessCsp }
];

let failed = false;

for (const t of targets) {
  const content = fs.readFileSync(t.file, 'utf8');
  const current = t.extract(content);
  if (current === CSP_POLICY) {
    console.log(`OK: ${t.label} matches scripts/csp-policy.js`);
    continue;
  }
  if (checkOnly) {
    console.error(`MISMATCH: ${t.label} differs from scripts/csp-policy.js`);
    failed = true;
    continue;
  }
  fs.writeFileSync(t.file, t.apply(content, CSP_POLICY));
  console.log(`Updated: ${t.label} synced from scripts/csp-policy.js`);
}

if (failed) {
  console.error('CSP is out of sync. Run: npm run csp:sync');
  process.exit(1);
}
