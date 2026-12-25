import { describe, it, expect } from 'vitest';
import { extractMuteObj, buildPrivateMuteTags } from './mute-editor.js';

describe('mute-editor private tag preservation', () => {
  it('preserves unknown private tags such as t and e during round-trip extraction and rebuild', () => {
    const pk = 'a'.repeat(64);
    const eventId = 'b'.repeat(64);
    const input = [
      ['p', pk],
      ['word', 'spoiler-word'],
      ['t', 'spoiler'],
      ['e', eventId],
    ];

    const users = new Set();
    const words = new Set();
    const otherTags = [];
    extractMuteObj(input, users, words, otherTags);

    expect(Array.from(users)).toEqual([pk]);
    expect(Array.from(words)).toEqual(['spoiler-word']);
    expect(otherTags).toEqual([
      ['t', 'spoiler'],
      ['e', eventId],
    ]);

    const rebuilt = buildPrivateMuteTags(users, words, otherTags);
    expect(rebuilt).toEqual([
      ['t', 'spoiler'],
      ['e', eventId],
      ['p', pk],
      ['word', 'spoiler-word'],
    ]);
  });
});
