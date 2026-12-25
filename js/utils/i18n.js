// シンプルな i18n ヘルパー

let DICTS = null;
let loadPromise = null;

// 多言語データを非同期でロードする関数
export function initI18n() {
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      // 相対パスで JSON 辞書をフェッチ
      const [jaRes, enRes] = await Promise.all([
        fetch(typeof window !== 'undefined' && window.location?.href ? new URL('./i18n/ja.json', window.location.href).href : './i18n/ja.json').then(r => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json();
        }),
        fetch(typeof window !== 'undefined' && window.location?.href ? new URL('./i18n/en.json', window.location.href).href : './i18n/en.json').then(r => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json();
        })
      ]);
      DICTS = { ja: jaRes, en: enRes };
    } catch (e) {
      const isTestEnv = (typeof globalThis !== 'undefined' && globalThis.process && globalThis.process.env && globalThis.process.env.NODE_ENV === 'test') || (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.MODE === 'test'); if (!isTestEnv) { console.error('[i18n] 翻訳データの読み込みに失敗しました:', e); }
      // フォールバック用の空オブジェクト
      DICTS = { ja: {}, en: {} };
    }
  })();
  return loadPromise;
}

// 読み込み時に即時非同期フェッチを開始
initI18n();

// 不要な全再翻訳を避けるため、最後に適用した言語を保持
let _lastI18nLang = null;

// ブラウザ/OS 言語を検出して対応言語へマッピング
export function detectBrowserLang() {
  try {
    if (typeof navigator === 'undefined') return 'en';
    const langs = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || navigator.userLanguage || 'en'];
    for (const l of langs) {
      if (!l) continue;
      const code = l.toLowerCase();
      if (code.startsWith('ja')) return 'ja';
      if (code.startsWith('en')) return 'en';
      // 言語を増やす場合はここにマッピングを追加
    }
    // 既定フォールバック: 日本語以外は英語
    return 'en';
  } catch (e) {
    return 'en';
  }
}

export function getLang() {
  try {
    const stored = localStorage.getItem('lang');
    if (stored) return stored;
    // 初回はブラウザ言語で選択（日本語は ja、それ以外は en）
    const detected = detectBrowserLang();
    // 次回以降も同じ設定を使うため既定言語を保存
    try { localStorage.setItem('lang', detected); } catch (e) { }
    return detected;
  } catch (e) { return 'en'; }
}

export function setLang(lang) {
  try { localStorage.setItem('lang', lang); } catch (e) { }
}

const BUILTIN_FALLBACKS = {
  'repost.label': '{author} をリポスト',
  'reply.label': '{author} に返信',
  'reaction.label': '{author} にリアクション',
  'reaction.profile_label': '{author} のプロフィールにリアクション',
  'reaction.profile_label_fallback': 'プロフィールにリアクション',
  'reaction.yo_label': '{author} に Yo!',
  'reaction.yo_label_fallback': 'Yo!',
  'yo.reply_btn': 'Yo! を返す',
  'yo.reply_sending': '送信中...',
  'yo.reply_sent': 'Yo! を返しました',
  'yo.profile_not_found': '相手のプロフィール (kind:0) を取得できなかったため Yo! を返せませんでした',
  'yo.invalid_target': 'この Yo! には返信できません',
  'reply.non_text_event': 'kind:{kind} のイベント',
  'profile.title': 'プロフィール',
  'quote.label': '{author} を引用',
  'article.quote_label': '記事',
  'channel.quote_label': 'チャンネル',
  'emoji.pack_quote_label': '絵文字パック',
  'sfx.preview': '試聴',
  'sfx.galleryLink': '↗',
  'sfx.openInGallery': 'nokakoi SFX ギャラリーで開く',
  'sfx.openInGalleryLabel': '{title} を nokakoi SFX ギャラリーで開く',
  'sfxKind.tab': 'タブ切替',
  'sfxKind.select': '投稿の選択',
  'sfxKind.selectDown': '選択・下',
  'sfxKind.selectUp': '選択・上',
  'sfxKind.toggle': 'トグル',
  'sfxKind.press': '投稿ボタン',
  'sfxKind.publish': '投稿の成功',
  'sfxKind.react': 'リアクション送信',
  'sfxKind.zap': 'Zap 送信',
  'sfxKind.notify': '自分宛ての通知',
  'sfxKind.error': 'エラー',
  'sfxKind.urouro': 'うろうろ（広場の音）',
  'sfxKind.urouroStep': 'うろうろの足音',
  'sfxPack.unnamed': '名称未設定',
  'sfxPack.cardMeta': '{count}音 · {wave}',
  'sfxPack.applyCard': 'このパックを適用',
  'sfxPack.appliedCard': '適用中',
  'sfxPack.unavailable': '試聴できません',
  'sfxPack.withdrawn': '取り下げられています',
  'sfxPack.checkUpdate': '更新を確認',
  'sfxPack.checkingUpdate': '更新を確認中…',
  'sfxPack.updateToLatest': '最新版に更新',
  'sfxPack.updateAvailable': '新しい版があります',
  'sfxPack.updateLatest': '最新版です',
  'sfxPack.updateNotFound': 'リレーで最新版が見つかりませんでした',
  'sfxPack.updateWithdrawn': 'このパックは取り下げられています',
  'sfxPack.updatedMsg': 'サウンドパックを最新版に更新しました',
  'sfxSong.untitled': '無題の曲',
  'sfxSong.play': '曲を再生',
  'sfxSong.stop': '曲を停止',
  'sfxSong.meta': '{bpm} BPM · {duration} · {tracks}トラック',
  'sfxSong.loop': '全体ループ',
  'sfxSong.unavailable': '再生できません',
  'sfxSong.withdrawn': '取り下げられています',
  'repost': 'リポスト',
  'reply': '返信',
  'reaction.warning.relative_or_local_url': '⚠️ 画像URLが外部から参照できない形式（相対パスまたはローカル）です。他のクライアントでは表示されません。',
  'reaction.confirm.relative_or_local_title': '画像URLの確認',
  'reaction.confirm.relative_or_local_message': 'このカスタム絵文字の画像URLは外部から参照できません（相対パスまたはローカル）。他のクライアントでは画像が表示されませんが、保存しますか？',
  'protected.badge.label': '保護イベント (NIP-70)',
  'protected.badge.title': '保護イベント (NIP-70): 作成者以外による別リレーへの再配信を想定していません',
  'protected.repost_notice': '※ この投稿は保護イベント (NIP-70) です。限定リレー外では元投稿が表示されない場合があります。',
  'protected.quote_notice': '保護イベント (NIP-70) を引用中: 限定リレー外では元投稿が表示されない場合があります',
  'profile.birthday': '誕生日',
  'profile.bot_badge': 'BOT',
  'profile.bot_badge_title': '自動化されたアカウント (NIP-24 bot)',
  'profile.identities': '外部アカウント',
  'profile.identity_proof': '証明',
  'profile.links': 'リンク',
  'profile.tags': 'タグ',
  'profile.relays': 'リレー一覧',
  'profile.relays_count': 'リレー一覧 ({n})',
  'profile.relays.empty': 'リレー情報 (kind:10002) が見つかりませんでした。',
  'profile.relays.read': 'Read',
  'profile.relays.write': 'Write',
  'profile.relays.check': '接続チェック',
  'profile.relays.checking': '確認中…',
  'profile.relays.ok': '応答あり',
  'profile.relays.restricted': '認証・制限あり（応答あり）',
  'profile.relays.ng': '応答なし',
  'relays.status.restricted': '認証・制限あり',
  'editor.profile.birthday': '誕生日 (NIP-24)',
  'editor.profile.birthday_year': '年',
  'editor.profile.birthday_month': '月',
  'editor.profile.birthday_day': '日',
  'editor.profile.birthday_invalid': '誕生日の入力が正しくありません（年: 1〜9999、月: 1〜12、日: 有効な日付）',
  'editor.profile.bot': 'Botアカウントとしてマークする (NIP-24)',
  'editor.profile.emoji_preview': 'プレビュー',
  'profile.copy_lightning': 'クリックしてコピー',
  'profile.lightning_copied': 'Lightningアドレスをコピーしました',
  'showPetnames': 'petnameを表示'
};

export function t(key, params) {
  const lang = getLang();
  let s = (DICTS && DICTS[lang] && DICTS[lang][key]) ? DICTS[lang][key] : (DICTS && DICTS['en'] && DICTS['en'][key]);
  if (!s) {
    s = BUILTIN_FALLBACKS[key] || key;
  }
  if (params && typeof params === 'object') {
    for (const k of Object.keys(params)) {
      if (typeof s.replaceAll === 'function') {
        s = s.replaceAll('{' + k + '}', String(params[k]));
      } else {
        s = s.split('{' + k + '}').join(String(params[k]));
      }
    }
  }
  return s;
}

// data-i18n 属性を持つ DOM 要素へ翻訳を適用
export async function applyTranslations(root = document, suppressEvent = false) {
  try {
    if (!DICTS) {
      await initI18n();
    }
    const lang = getLang();

    // 同一言語で文書全体に適用済みならスキップ
    // （ただし root が部分木のときは部分適用を許可）
    if (root === document && _lastI18nLang === lang) return;

    // 無効セレクタ回避のため、主要 i18n 属性を明示的に列挙
    const selector = '[data-i18n], [data-i18n-title], [data-i18n-alt], [data-i18n-html], [data-i18n-placeholder], [data-i18n-value]';
    // root 配下の要素を収集
    let els = [];
    try {
      els = Array.from(root.querySelectorAll(selector));
    } catch (e) {
      els = [];
    }
    // root 自体が要素かつセレクタ一致なら先頭に追加
    try {
      if (root && root.nodeType === 1 && typeof root.matches === 'function') {
        if (root.matches(selector)) els.unshift(root);
      }
    } catch (e) { }

    els.forEach(el => {
      try {
        // この言語で翻訳済みの要素はスキップ
        try {
          if (el.dataset && el.dataset.i18nLang === lang) return;
        } catch (e) { }

        // 主処理: data-i18n によるテキスト/placeholder 翻訳
        const key = el.getAttribute('data-i18n');
        if (key) {
          const txt = t(key);
          if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
            if (el.hasAttribute('placeholder')) el.setAttribute('placeholder', txt);
            else el.value = txt;
          } else {
            el.textContent = txt;
          }
        }

        // 属性別 i18n を処理: data-i18n-title/alt/html など
        for (const attr of Array.from(el.attributes || [])) {
          try {
            if (!attr || !attr.name) continue;
            if (!attr.name.startsWith('data-i18n-')) continue;
            const field = attr.name.slice('data-i18n-'.length); // e.g., 'title' or 'alt' or 'html' or 'value'
            const k = attr.value;
            if (!k) continue;
            const translated = t(k);
            if (field === 'html') {
              el.innerHTML = translated;
            } else if (field === 'placeholder') {
              el.setAttribute('placeholder', translated);
            } else if (field === 'value') {
              if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') el.value = translated;
              else el.setAttribute('value', translated);
            } else {
              el.setAttribute(field, translated);
            }
          } catch (e) { }
        }

        // 現在言語で翻訳済みであることをマーク
        try { if (el.dataset) el.dataset.i18nLang = lang; } catch (e) { }
      } catch (e) { }
    });

    // document の言語属性を設定し、i18n 適用を通知
    try {
      if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.lang = lang;
      }
    } catch (e) { }

    // 文書全体呼び出し向けに最終適用言語を記録
    if (root === document) _lastI18nLang = lang;

    try {
      if (!suppressEvent) {
        try {
          if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
            window.dispatchEvent(new CustomEvent('i18n:updated', { detail: { lang } }));
          }
        } catch (e) { }
      }
    } catch (e) { }

  } catch (e) { }
}
