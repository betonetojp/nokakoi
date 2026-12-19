import { describe, expect, it } from 'vitest';
import {
  isUrouroBetaHostname,
  UROURO_ACTION_KIND,
  UROURO_BETA,
  UROURO_PROFILE_D_TAG,
  UROURO_STORAGE_SUFFIX,
  UROURO_T_TAG
} from './urouro-env.js';

describe('urouro env separation', () => {
  it('treats GitHub Pages as beta and everything else as production', () => {
    expect(isUrouroBetaHostname('betonetojp.github.io')).toBe(true);
    expect(isUrouroBetaHostname('nokakoi.com')).toBe(false);
    expect(isUrouroBetaHostname('www.nokakoi.com')).toBe(false);
    expect(isUrouroBetaHostname('localhost')).toBe(false);
    expect(isUrouroBetaHostname('')).toBe(false);
    expect(isUrouroBetaHostname(null)).toBe(false);
  });

  it('keeps production namespaces outside beta', () => {
    // テスト環境（jsdom）は localhost なので本番の名前空間になる
    expect(UROURO_BETA).toBe(false);
    expect(UROURO_PROFILE_D_TAG).toBe('nokakoi/urouro/profile');
    expect(UROURO_ACTION_KIND).toBe(20777);
    expect(UROURO_T_TAG).toBe('nokakoi-urouro');
    expect(UROURO_STORAGE_SUFFIX).toBe('');
  });
});
