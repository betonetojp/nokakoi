import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('i18n keys', () => {
  const root = process.cwd();
  const ja = JSON.parse(readFileSync(join(root, 'public/i18n/ja.json'), 'utf8'));
  const en = JSON.parse(readFileSync(join(root, 'public/i18n/en.json'), 'utf8'));

  it('ja/en のキー集合が一致する', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(ja).sort());
  });

  it('HTML の data-i18n キーが ja/en 両方に定義されている', () => {
    const files = ['index.html',
      ...readdirSync(join(root, 'partials')).filter(f => f.endsWith('.html'))
        .map(f => join('partials', f))];
    const keys = new Set();
    for (const file of files) {
      const html = readFileSync(join(root, file), 'utf8');
      for (const m of html.matchAll(/data-i18n(?:-[a-z]+)?="([^"]+)"/g)) keys.add(m[1]);
    }
    expect(keys.size).toBeGreaterThan(0);
    expect([...keys].filter(k => !(k in ja))).toEqual([]);
    expect([...keys].filter(k => !(k in en))).toEqual([]);
    // NWC保存・削除ボタン（未定義だったキー）
    expect(ja.save).toBe('保存');
    expect(en.save).toBe('Save');
    expect(ja.delete).toBe('削除');
    expect(en.delete).toBe('Delete');
  });
});
