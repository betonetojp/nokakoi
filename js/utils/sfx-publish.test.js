import { describe, it, expect } from 'vitest';
import {
  prepareSfxPublish,
  buildSfxPublishDraft,
  parseForkSourceNaddr,
  buildForkTags,
  validateForkPublishInputs
} from './sfx-publish.js';
import { resolveSfxSongFork } from './sfx-song.js';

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

// ===== JP-04 フォーク公開 =====

const PK_A = 'a'.repeat(64);
const PK_B = 'b'.repeat(64);
const ID_ROOT = '1'.repeat(64);
const ID_PARENT = '2'.repeat(64);
const HINT = 'wss://yabu.me/';

function makeSongEvent({ pubkey = PK_A, id = ID_ROOT, name = 'root-song', bpm = 160, collab = true, title = '大元', tracks, extraTags = [] } = {}) {
  const content = { version: 1, title, bpm, loop: false, tracks: tracks || [{ wave: 'square', volume: 0.2, steps: [[440, 1]] }] };
  if (collab) content.collab = true;
  return {
    id,
    pubkey,
    kind: 30078,
    created_at: 1700000000,
    tags: [['d', 'sfx-song/' + name], ['t', 'nokakoi-sfx'], ['t', 'sfx-song'], ...extraTags],
    content: JSON.stringify(content)
  };
}

// nip19.decode の契約を模したフェイク（{ type, data }、不正なら例外）
function fakeDecode(map) {
  return (s) => {
    if (Object.prototype.hasOwnProperty.call(map, s)) return map[s];
    throw new Error('invalid bech32');
  };
}

describe('parseForkSourceNaddr', () => {
  const decode = fakeDecode({
    naddr1good: { type: 'naddr', data: { kind: 30078, pubkey: PK_A, identifier: 'sfx-song/root-song', relays: [HINT] } },
    naddr1pack: { type: 'naddr', data: { kind: 30078, pubkey: PK_A, identifier: 'sfx-pack/my-pack', relays: [] } },
    naddr1kind: { type: 'naddr', data: { kind: 1, pubkey: PK_A, identifier: 'sfx-song/root-song', relays: [] } },
    npub1xxx: { type: 'npub', data: PK_A }
  });

  it('正しい naddr を読み取る（nostr: 接頭辞も可）', () => {
    const res = parseForkSourceNaddr('naddr1good', decode);
    expect(res.ok).toBe(true);
    expect(res.pubkey).toBe(PK_A);
    expect(res.identifier).toBe('sfx-song/root-song');
    expect(res.name).toBe('root-song');
    expect(res.relays).toEqual([HINT]);
    expect(parseForkSourceNaddr(' nostr:naddr1good ', decode).ok).toBe(true);
  });

  it('不正な naddr は弾く', () => {
    for (const bad of ['garbage', 'naddr1pack', 'naddr1kind', 'npub1xxx', '', '   ']) {
      const res = parseForkSourceNaddr(bad, decode);
      expect(res.ok).toBe(false);
      expect(res.error).toBe('fork-invalid-naddr');
    }
    expect(parseForkSourceNaddr('naddr1good', null).ok).toBe(false);
  });
});

describe('buildForkTags', () => {
  it('大元を直接フォークするとき（root == parent）', () => {
    const root = makeSongEvent({});
    expect(buildForkTags(root, root, HINT)).toEqual([
      ['e', ID_ROOT, HINT, 'root'],
      ['e', ID_ROOT, HINT, 'parent'],
      ['a', '30078:' + PK_A + ':sfx-song/root-song', HINT],
      ['p', PK_A]
    ]);
  });

  it('フォークのフォーク（root != parent）では大元の p も付く', () => {
    const root = makeSongEvent({});
    const parent = makeSongEvent({ pubkey: PK_B, id: ID_PARENT, name: 'child-song' });
    expect(buildForkTags(parent, root, HINT)).toEqual([
      ['e', ID_ROOT, HINT, 'root'],
      ['e', ID_PARENT, HINT, 'parent'],
      ['a', '30078:' + PK_B + ':sfx-song/child-song', HINT],
      ['p', PK_B],
      ['p', PK_A]
    ]);
  });

  it('スタジオのフォーク公開が作るタグ列と一致する', () => {
    const root = makeSongEvent({});
    const parent = makeSongEvent({ pubkey: PK_B, id: ID_PARENT, name: 'child-song' });
    // docs/sfx/studio.js の fork 公開が ev.tags に push する順序・形そのまま
    const studioTags = [
      ['e', ID_ROOT, HINT, 'root'],
      ['e', ID_PARENT, HINT, 'parent'],
      ['a', '30078:' + PK_B + ':sfx-song/child-song', HINT],
      ['p', PK_B],
      ['p', PK_A]
    ];
    expect(buildForkTags(parent, root, HINT)).toEqual(studioTags);
  });
});

describe('validateForkPublishInputs', () => {
  const prepared = () => prepareSfxPublish('song', 'my-fork', SONG);

  it('大元が collab で bpm が合えば通る（root == parent）', () => {
    const root = makeSongEvent({});
    const res = validateForkPublishInputs(prepared(), {
      parentEv: root, rootEv: root, rootLatestEv: root, signerPubkey: PK_B
    });
    expect(res.ok).toBe(true);
    expect(res.fork.rootId).toBe(ID_ROOT);
    expect(res.fork.parentId).toBe(ID_ROOT);
    expect(res.fork.rootTitle).toBe('大元');
    expect(res.fork.parentD).toBe('sfx-song/root-song');
  });

  it('フォークのフォークでも通る（root != parent）', () => {
    const root = makeSongEvent({});
    const parent = makeSongEvent({ pubkey: PK_B, id: ID_PARENT, name: 'child-song' });
    const res = validateForkPublishInputs(prepared(), {
      parentEv: parent, rootEv: root, rootLatestEv: root, signerPubkey: PK_A
    });
    expect(res.ok).toBe(true);
    expect(res.fork.rootId).toBe(ID_ROOT);
    expect(res.fork.parentId).toBe(ID_PARENT);
  });

  it('フォーク元が見つからなければ弾く', () => {
    const res = validateForkPublishInputs(prepared(), { parentEv: null });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('fork-parent-not-found');
  });

  it('取り下げられたフォーク元は弾く', () => {
    const withdrawn = makeSongEvent({ tracks: [] });
    const res = validateForkPublishInputs(prepared(), {
      parentEv: withdrawn, rootEv: withdrawn, rootLatestEv: withdrawn, signerPubkey: PK_B
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('fork-parent-invalid');
  });

  it('大元が collab でなければ弾く（最新版で判定）', () => {
    const root = makeSongEvent({});
    const latestNoCollab = makeSongEvent({ collab: false });
    const res = validateForkPublishInputs(prepared(), {
      parentEv: root, rootEv: root, rootLatestEv: latestNoCollab, signerPubkey: PK_B
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('fork-root-not-collab');
    // 最新版を確認できない（null）場合も通さない
    const res2 = validateForkPublishInputs(prepared(), {
      parentEv: root, rootEv: root, rootLatestEv: null, signerPubkey: PK_B
    });
    expect(res2.ok).toBe(false);
    expect(res2.error).toBe('fork-root-not-collab');
  });

  it('bpm が大元の生値と違えば弾く', () => {
    const root = makeSongEvent({ bpm: 120 });
    const res = validateForkPublishInputs(prepared(), {
      parentEv: root, rootEv: root, rootLatestEv: root, signerPubkey: PK_B
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('fork-bpm-mismatch');
    expect(res.rootBpm).toBe(120);
  });

  it('丸めで公開 bpm がずれるときも弾く（再生側の生値比較に合わせる）', () => {
    const root = makeSongEvent({ bpm: 160.04 });
    const pasted = prepareSfxPublish('song', 'my-fork', JSON.stringify({
      version: 1, title: 'x', bpm: 160.04, loop: false,
      tracks: [{ wave: 'square', volume: 0.2, steps: [[440, 1]] }]
    }));
    expect(pasted.summary.bpm).toBe(160);
    const res = validateForkPublishInputs(pasted, {
      parentEv: root, rootEv: root, rootLatestEv: root, signerPubkey: PK_B
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('fork-bpm-mismatch');
  });

  it('bpm が数でない大元は検証できないものとして弾く', () => {
    const root = makeSongEvent({});
    const content = JSON.parse(root.content);
    delete content.bpm;
    root.content = JSON.stringify(content);
    const res = validateForkPublishInputs(prepared(), {
      parentEv: root, rootEv: root, rootLatestEv: root, signerPubkey: PK_B
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('fork-parent-invalid');
  });

  it('親の bpm が大元とずれていても弾く', () => {
    const root = makeSongEvent({});
    const parent = makeSongEvent({ pubkey: PK_B, id: ID_PARENT, name: 'child-song', bpm: 140 });
    const res = validateForkPublishInputs(prepared(), {
      parentEv: parent, rootEv: root, rootLatestEv: root, signerPubkey: PK_A
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('fork-bpm-mismatch');
  });

  it('同一著者で親と同じ登録名は弾く（大元と同じ名も弾く）', () => {
    const root = makeSongEvent({});
    const parent = makeSongEvent({ pubkey: PK_B, id: ID_PARENT, name: 'child-song' });
    const sameParent = prepareSfxPublish('song', 'child-song', SONG);
    const res = validateForkPublishInputs(sameParent, {
      parentEv: parent, rootEv: root, rootLatestEv: root, signerPubkey: PK_B
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('fork-same-name');
    const sameRoot = prepareSfxPublish('song', 'root-song', SONG);
    const res2 = validateForkPublishInputs(sameRoot, {
      parentEv: parent, rootEv: root, rootLatestEv: root, signerPubkey: PK_A
    });
    expect(res2.ok).toBe(false);
    expect(res2.error).toBe('fork-same-name');
    // 別著者なら同じ名前でもよい
    const res3 = validateForkPublishInputs(sameParent, {
      parentEv: parent, rootEv: root, rootLatestEv: root, signerPubkey: PK_A
    });
    expect(res3.ok).toBe(true);
  });

  it('足すトラックが無ければ弾く', () => {
    const root = makeSongEvent({});
    const empty = { ok: true, type: 'song', name: 'my-fork', rawBpm: 160, summary: { bpm: 160, trackCount: 0 } };
    const res = validateForkPublishInputs(empty, {
      parentEv: root, rootEv: root, rootLatestEv: root, signerPubkey: PK_B
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('fork-no-tracks');
  });
});

describe('フォーク下書き', () => {
  it('フォークタグは d / t の後ろに付く', () => {
    const root = makeSongEvent({});
    const prepared = prepareSfxPublish('song', 'my-fork', SONG);
    const draft = buildSfxPublishDraft(prepared, PK_B, buildForkTags(root, root, HINT));
    expect(draft.tags).toEqual([
      ['d', 'sfx-song/my-fork'],
      ['t', 'nokakoi-sfx'],
      ['t', 'sfx-song'],
      ['e', ID_ROOT, HINT, 'root'],
      ['e', ID_ROOT, HINT, 'parent'],
      ['a', '30078:' + PK_A + ':sfx-song/root-song', HINT],
      ['p', PK_A]
    ]);
    expect(draft.content).toBe(prepared.content);
  });

  it('フォーク指定が無ければ通常公開のまま（e / a / p は付かない）', () => {
    const prepared = prepareSfxPublish('song', 'my-song', SONG);
    for (const forkTags of [undefined, null, []]) {
      const draft = buildSfxPublishDraft(prepared, 'abc123', forkTags);
      expect(draft.tags).toEqual([['d', 'sfx-song/my-song'], ['t', 'nokakoi-sfx'], ['t', 'sfx-song']]);
    }
  });
});

describe('フォーク公開の往復検証（再生側で解決できる）', () => {
  it('作った下書きをイベント化すると resolveSfxSongFork が ok を返す', async () => {
    const root = makeSongEvent({});
    const parent = makeSongEvent({
      pubkey: PK_B,
      id: ID_PARENT,
      name: 'child-song',
      title: '子',
      extraTags: [
        ['e', ID_ROOT, HINT, 'root'],
        ['e', ID_ROOT, HINT, 'parent'],
        ['a', '30078:' + PK_A + ':sfx-song/root-song', HINT],
        ['p', PK_A]
      ]
    });
    const prepared = prepareSfxPublish('song', 'grandchild', SONG);
    const validated = validateForkPublishInputs(prepared, {
      parentEv: parent, rootEv: root, rootLatestEv: root, signerPubkey: 'c'.repeat(64)
    });
    expect(validated.ok).toBe(true);
    const draft = buildSfxPublishDraft(prepared, 'c'.repeat(64), buildForkTags(parent, root, HINT));
    const childEv = {
      id: '3'.repeat(64),
      pubkey: 'c'.repeat(64),
      kind: 30078,
      created_at: 1700000100,
      tags: draft.tags,
      content: draft.content
    };
    const byId = { [ID_ROOT]: root, [ID_PARENT]: parent };
    const resolved = await resolveSfxSongFork(childEv, async (id) => byId[id] || null);
    expect(resolved.status).toBe('ok');
    expect(resolved.song.bpm).toBe(160);
    expect(resolved.song.tracks.length).toBe(3); // 大元 + 子 + 孫
  });
});
