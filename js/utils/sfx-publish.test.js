import { describe, it, expect } from 'vitest';
import { prepareSfxPublish, buildSfxPublishDraft } from './sfx-publish.js';

const SONG = JSON.stringify({
  version: 1,
  title: 'テスト',
  bpm: 160,
  loop: false,
  tracks: [{ wave: 'square', volume: 0.2, steps: [[440, 0.5], [0, 0.5], [523.25, 1]] }]
});

const PACK = JSON.stringify({
  version: 1,
  title: 'テストパック',
  wave: 'square',
  volume: 0.06,
  sounds: { publish: [[523.25, 0.045], [659.25, 0.045]] }
});

describe('prepareSfxPublish', () => {
  it('不正な JSON は公開に進めない', () => {
    const res = prepareSfxPublish('song', 'my-song', '{not json');
    expect(res.ok).toBe(false);
    expect(res.error).toBe('invalid-json');
  });

  it('名前が規則外なら公開に進めない', () => {
    for (const bad of ['', 'My Song', 'テスト', '-lead', 'trail-', '_lead', 'trail_']) {
      const res = prepareSfxPublish('song', bad, SONG);
      expect(res.ok).toBe(false);
      expect(res.error).toBe('invalid-name');
    }
  });

  it('アンダースコアを含む名前も使える（スタジオ・仕様と一致）', () => {
    for (const good of ['a_b', 'my_song-2', 'a_b-c_d']) {
      const res = prepareSfxPublish('song', good, SONG);
      expect(res.ok).toBe(true);
      expect(res.dTag).toBe('sfx-song/' + good);
    }
  });

  it('曲として読めない JSON は公開に進めない', () => {
    const res = prepareSfxPublish('song', 'my-song', PACK);
    expect(res.ok).toBe(false);
    expect(res.error).toBe('invalid-content');
  });

  it('正しい曲 JSON から要約と d を作る', () => {
    const res = prepareSfxPublish('song', 'my-song', SONG);
    expect(res.ok).toBe(true);
    expect(res.dTag).toBe('sfx-song/my-song');
    expect(res.summary.title).toBe('テスト');
    expect(res.summary.bpm).toBe(160);
    expect(res.summary.trackCount).toBe(1);
    expect(res.normalized).toBe(false);
    const content = JSON.parse(res.content);
    expect(content.version).toBe(1);
    expect(content.beats).toBeUndefined();
  });

  it('イベント JSON 丸ごとでも受け付ける', () => {
    const ev = JSON.stringify({ kind: 30078, content: SONG, tags: [['d', 'sfx-song/my-song']] });
    const res = prepareSfxPublish('song', 'my-song', ev);
    expect(res.ok).toBe(true);
    expect(res.summary.title).toBe('テスト');
  });

  it('正規化されたら normalized を立てる', () => {
    const rough = JSON.stringify({
      version: 1, bpm: 999,
      tracks: [{ wave: 'square', volume: 0.2, steps: [[440, 0.5]] }]
    });
    const res = prepareSfxPublish('song', 'rough', rough);
    expect(res.ok).toBe(true);
    expect(res.summary.bpm).toBe(300);
    expect(res.normalized).toBe(true);
  });

  it('パックも準備できる', () => {
    const res = prepareSfxPublish('pack', 'my-pack', PACK);
    expect(res.ok).toBe(true);
    expect(res.dTag).toBe('sfx-pack/my-pack');
    expect(res.summary.soundCount).toBe(1);
  });
});

describe('buildSfxPublishDraft', () => {
  it('マーカー tag 付きの kind:30078 下書きを作る', () => {
    const prepared = prepareSfxPublish('song', 'my-song', SONG);
    const draft = buildSfxPublishDraft(prepared, 'abc123');
    expect(draft.kind).toBe(30078);
    expect(draft.tags).toEqual([['d', 'sfx-song/my-song'], ['t', 'nokakoi-sfx'], ['t', 'sfx-song']]);
    expect(draft.pubkey).toBe('abc123');
    expect(draft.content).toBe(prepared.content);
  });

  it('パックには sfx-song を付けない', () => {
    const prepared = prepareSfxPublish('pack', 'my-pack', PACK);
    const draft = buildSfxPublishDraft(prepared, 'abc123');
    expect(draft.tags).toEqual([['d', 'sfx-pack/my-pack'], ['t', 'nokakoi-sfx']]);
  });
});
