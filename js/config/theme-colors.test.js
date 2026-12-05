import { describe, expect, it } from 'vitest';
import { DARK_THEME_COLOR, LIGHT_THEME_COLORS } from './theme-colors.js';

describe('theme colors', () => {
  it('keeps the light meta theme colors for every color theme', () => {
    expect(LIGHT_THEME_COLORS).toEqual({
      pink: '#ffeaf5',
      blue: '#e0f2fe',
      purple: '#ede9fe',
      green: '#d1fae5',
      orange: '#ffedd5',
      gray: '#e2e8f0',
      okramodoki: '#e9eee3'
    });
    expect(Object.isFrozen(LIGHT_THEME_COLORS)).toBe(true);
  });

  it('keeps the dark meta theme color', () => {
    expect(DARK_THEME_COLOR).toBe('#16181f');
  });
});
