import { describe, expect, it } from 'vitest';
import { DARK_THEME_COLOR, LIGHT_THEME_COLORS } from './theme-colors.js';

describe('theme colors', () => {
  it('keeps the light meta theme colors for every color theme', () => {
    expect(LIGHT_THEME_COLORS).toEqual({
      pink: '#f8fafc',
      blue: '#f8fafc',
      purple: '#f8fafc',
      green: '#f8fafc',
      orange: '#f8fafc',
      gray: '#f8fafc',
      okramodoki: '#e9eee3'
    });
    expect(Object.isFrozen(LIGHT_THEME_COLORS)).toBe(true);
  });

  it('keeps the dark meta theme color', () => {
    expect(DARK_THEME_COLOR).toBe('#0b0c10');
  });
});
