// ============================================================================
// うろずもう: NPC力士 16x16 ドット絵ポートレート（純粋モジュール）
// ============================================================================
// 番付ごとに表情・まげ・鉢巻き・隈取りを作り分けたインラインSVGを返す。
// 外部画像を使わないため読み込み遅延やCSP変更が不要。

export const SUMO_NPC_PORTRAITS = {
  1: {
    // 前頭うろ丸: 素朴・ほのぼの系
    bg: '#f6e8c8',
    palette: {
      K: '#2b2420',
      H: '#554a42',
      S: '#ffe0bd',
      D: '#e7b98a',
      L: '#fff1de',
      W: '#ffffff',
      E: '#24201c',
      C: '#f4979c',
      M: '#a65548',
      A: '#7a869a',
      B: '#d6dce6'
    },
    grid: [
      '......KKKK......',
      '.....KHHKKK.....',
      '....KKKKKKKK....',
      '...KHHHHHHHHK...',
      '..KKLLLLLLLLKK..',
      '..KSSSSSSSSSSK..',
      '..KSKKSSSSKKSK..',
      '..KSWESSSSWESK..',
      '..KSEESSSSEESK..',
      '..KCCSSSSSSCCK..',
      '..KSSSSDDSSSSK..',
      '..KDSSMMMMSSDK..',
      '...KDDSSSSDDK...',
      '....KKDDDDKK....',
      '...AAKKKKKKAA...',
      '..AAAAABBAAAAA..'
    ]
  },
  2: {
    // 小結ころ丸: 赤白鉢巻き・元気系
    bg: '#d7edf5',
    palette: {
      K: '#202229',
      H: '#464b5c',
      S: '#fbd2a4',
      D: '#deaa74',
      L: '#ffebd0',
      W: '#ffffff',
      E: '#1c2d4a',
      C: '#e87a7a',
      M: '#7a2c2c',
      A: '#d9433f',
      B: '#ffffff'
    },
    grid: [
      '......KKKK......',
      '.....KKHHKK.....',
      '...KKKKKKKKKK...',
      '..KHHHHHHHHHHK..',
      '.BAAABBAABBBAAA.',
      '.KAAABBAABBBAAK.',
      '..KSKKSSSSKKSK..',
      '..KSSKKSSKKSSK..',
      '..KSWESSSSWESK..',
      '..KCSSSDDSSSCK..',
      '..KSSWWWWWWSSK..',
      '..KDSSMMMMSSDK..',
      '...KDDSSSSDDK...',
      '....KKDDDDKK....',
      '...AAKKKKKKAA...',
      '..AAABBBBBBBAA..'
    ]
  },
  3: {
    // 関脇ぼよ丸: もみあげ・ニヤリ技巧派
    bg: '#d9eed4',
    palette: {
      K: '#1d241f',
      H: '#3f4f44',
      S: '#f3c594',
      D: '#d19a63',
      L: '#fde0bc',
      W: '#ffffff',
      E: '#1f5c3a',
      C: '#d98977',
      M: '#6e372c',
      A: '#2e6e4a',
      B: '#a7d89c'
    },
    grid: [
      '.....KKKKKK.....',
      '....KKHHHHKK....',
      '...KKKKKKKKKK...',
      '..KHHKLLLLKHHK..',
      '..KHKSSSSSSKHK..',
      '..KHKSSKKSSKHK..',
      '..KKSKKSSKKSKK..',
      '..KSKWWSSWWKSK..',
      '..KSSEESSEESSK..',
      '..KSSSSDDSSSSK..',
      '..KSSSSSSMMSSK..',
      '..KDSSMMMMSSDK..',
      '...KDDSSSSDDK...',
      '....KKDDDDKK....',
      '..AAAKKKKKKAAA..',
      '.AAAABBBBBBAAAA.'
    ]
  },
  4: {
    // 大関つよ丸: 太眉・頬傷・剛腕
    bg: '#f4d5c6',
    palette: {
      K: '#1a1414',
      H: '#3d2c2e',
      S: '#e5a972',
      D: '#b87946',
      L: '#f5c89b',
      W: '#ffffff',
      E: '#8c1d18',
      C: '#c94038',
      M: '#3b1919',
      A: '#6e2c4a',
      B: '#f7e6c4'
    },
    grid: [
      '.....KKKKKK.....',
      '....KHHHHHHK....',
      '..KKKKKKKKKKKK..',
      '.KHHHHHHHHHHHHK.',
      '.KKLLSSSSSSLLKK.',
      '.KKSKKKSSKKKSKK.',
      '.KSSKKKSSKKKSSK.',
      '.KSSWEKSSKEWSSK.',
      '.KSSCCSDDSSCSSK.',
      '.KSSBBSDDSSDSSK.',
      '.KSSMMMMMMMMSSK.',
      '.KDSMWWWWWWMDSK.',
      '.KKDMMMMMMMMDKK.',
      '..KKDDDDDDDDKK..',
      '.AAAAKKKKKKAAAA.',
      'AAAAABBBBBBAAAAA'
    ]
  },
  5: {
    // 横綱うろの富士: 金飾り・隈取り・金の瞳のラスボス
    bg: '#2c1b47',
    palette: {
      K: '#140e1c',
      H: '#3a2a54',
      S: '#e2ad74',
      D: '#a87340',
      L: '#f7cfa0',
      W: '#fff7d6',
      E: '#ffae00',
      C: '#d92638',
      M: '#2b1116',
      A: '#f2c14e',
      B: '#ffe88a'
    },
    grid: [
      '....KKAAAAKK....',
      '...KKABBBBAKK...',
      '..KKKKKKKKKKKK..',
      '.KHHHHHHHHHHHHK.',
      '.KKCLLSSSSLLCKK.',
      '.KCCKKKSSKKKCCK.',
      '.KCSWEKSSKEWSCK.',
      '.KCCSCSDDSCSCCK.',
      '.KCCSSSDDSSSCCK.',
      '.KDCSSMMMMSSCDK.',
      '.KDCSMWWWWMCSDK.',
      '.KKDDMMMMMMDDKK.',
      '..KKDDDDDDDDKK..',
      '.BAAAKKKKKKAAAB.',
      'BAAAABBBBBBAAAAB',
      'ABAAABAAAAABAAAB'
    ]
  }
};

const _bodyCache = new Map();

function buildPortraitBody(stage) {
  if (_bodyCache.has(stage)) return _bodyCache.get(stage);
  const portrait = SUMO_NPC_PORTRAITS[stage];
  let rects = `<rect width="16" height="16" fill="${portrait.bg}"/>`;
  for (let y = 0; y < portrait.grid.length; y++) {
    const row = portrait.grid[y];
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      const fill = ch !== '.' ? portrait.palette[ch] : null;
      if (!fill) {
        x += 1;
        continue;
      }
      let end = x + 1;
      while (end < row.length && row[end] === ch) end += 1;
      rects += `<rect x="${x}" y="${y}" width="${end - x}" height="1" fill="${fill}"/>`;
      x = end;
    }
  }
  _bodyCache.set(stage, rects);
  return rects;
}

/**
 * ステージ（1〜5）に応じたNPC力士の16x16ドット絵SVG文字列を返す。
 */
export function sumoNpcPixelSvg(stage, { className = '' } = {}) {
  const n = Math.min(5, Math.max(1, Math.floor(Number(stage) || 1)));
  const extra = className ? ` ${String(className).replace(/[^a-z0-9 _-]/gi, '')}` : '';
  return `<svg class="urouro-sumo-npc-pixel${extra}" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${buildPortraitBody(n)}</svg>`;
}
