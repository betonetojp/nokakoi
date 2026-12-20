import { describe, expect, it } from 'vitest';
import {
  isUrouroBetaHostname,
  urouroOriginForKind,
  UROURO_ACTION_KIND,
  UROURO_ACTION_KINDS,
  UROURO_BETA,
  UROURO_BETA_ACTION_KIND,
  UROURO_LOCAL_ORIGIN,
  UROURO_PRODUCTION_ACTION_KIND,
  UROURO_PROFILE_D_TAG,
  UROURO_STORAGE_SUFFIX,
  UROURO_T_TAG,
  UROURO_T_TAGS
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

  it('receives both action kinds and classifies their origin', () => {
    // 送信は環境ごとの kind のまま、受信は両方受け付ける
    expect(UROURO_PRODUCTION_ACTION_KIND).toBe(20777);
    expect(UROURO_BETA_ACTION_KIND).toBe(20778);
    expect(UROURO_ACTION_KINDS).toEqual([20777, 20778]);
    expect(UROURO_T_TAGS).toEqual(['nokakoi-urouro', 'nokakoi-urouro-beta']);
    expect(urouroOriginForKind(20778)).toBe('beta');
    expect(urouroOriginForKind(20777)).toBe('production');
    expect(urouroOriginForKind(1)).toBeNull();
    expect(urouroOriginForKind(undefined)).toBeNull();
    expect(UROURO_LOCAL_ORIGIN).toBe('production');
  });
});
