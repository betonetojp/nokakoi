/**
 * デフォルトのリレーリスト（読込/書込フラグ付き）
 */
// 海外向け既定。nos.lol は接続が不安定なため relay.coinos.io に入れ替えた。
export const defaultIntlRelayUrl = 'wss://relay.coinos.io';
export const defaultJaRelayUrl = 'wss://relay-jp.nostr.wirednet.jp';

// 新規ユーザー（kind:10002 なし）の初期値と、リレー設定の「初期値に戻す」の
// 戻り先。既存ユーザーの現在の設定は勝手に変えない（べったん決定 2026-12-23）。
// relay.nostr.net はうろうろ統計・うろくじ母集団の集計側が読むリレーで、
// 初期値に含めて公開先と集計の読み取り先を揃える。
export const defaultRelays = [
  { url: defaultJaRelayUrl, read: true, write: true },
  { url: 'wss://yabu.me', read: true, write: true },
  { url: defaultIntlRelayUrl, read: true, write: true },
  { url: 'wss://relay.nostr.net', read: true, write: true }
];

export const profileIndexerRelays = [
  'wss://directory.yabu.me',
  'wss://purplepag.es',
];

/**
 * 言語に応じたデフォルトのグローバル選択リレーリストを返す（一元化関数）
 */
export function getDefaultGlobalRelayByLang() {
  const lang = (typeof localStorage !== 'undefined' && localStorage.getItem('lang')) ||
               (typeof navigator !== 'undefined' && navigator.language && navigator.language.startsWith('ja') ? 'ja' : 'en');
  return lang === 'ja' ? [defaultJaRelayUrl] : [defaultIntlRelayUrl];
}
