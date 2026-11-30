// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import {
  BUILD_TIME_PLACEHOLDER,
  formatBuildInfo,
  readBuildTime,
  resolveBuildTime
} from './build-info.js';

describe('build-info', () => {
  it('accepts an injected build time', () => {
    expect(resolveBuildTime('2026/12/1 4:16:38')).toBe('2026/12/1 4:16:38');
  });

  it('treats the unreplaced placeholder as missing', () => {
    expect(resolveBuildTime(BUILD_TIME_PLACEHOLDER)).toBe('');
    expect(resolveBuildTime('')).toBe('');
    expect(resolveBuildTime(null)).toBe('');
    expect(resolveBuildTime(undefined)).toBe('');
  });

  it('reads data-build-time from the #buildInfo element', () => {
    document.body.innerHTML = '<span id="buildInfo" data-build-time="2026/12/1 4:16:38"></span>';
    expect(readBuildTime(document)).toBe('2026/12/1 4:16:38');
  });

  it('returns empty when the element still holds the placeholder', () => {
    document.body.innerHTML = `<span id="buildInfo" data-build-time="${BUILD_TIME_PLACEHOLDER}"></span>`;
    expect(readBuildTime(document)).toBe('');
  });

  it('returns empty when the element is missing', () => {
    document.body.innerHTML = '';
    expect(readBuildTime(document)).toBe('');
  });

  it('formats version with build time when present', () => {
    expect(formatBuildInfo('1.154.11', '2026/12/1 4:16:38')).toBe('v1.154.11 (2026/12/1 4:16:38)');
  });

  it('formats version only when build time is missing', () => {
    expect(formatBuildInfo('1.154.11', '')).toBe('v1.154.11');
    expect(formatBuildInfo('1.154.11', BUILD_TIME_PLACEHOLDER)).toBe('v1.154.11');
  });
});
