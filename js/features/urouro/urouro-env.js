// うろうろの環境分離。
// テスト環境（GitHub Pages）はベータとして、本番とは別の保存先・合図で
// 動く。ベータで遊んでも本番の装備・ウーロ・実績は汚れない。
// 本番（nokakoi.com）とローカル開発は本番の名前空間を使う。

export function isUrouroBetaHostname(hostname) {
  const h = String(hostname || '').trim().toLowerCase();
  return h === 'github.io' || h.endsWith('.github.io');
}

function currentHostname() {
  try {
    return typeof location !== 'undefined' ? location.hostname : '';
  } catch (_e) {
    return '';
  }
}

export const UROURO_BETA = isUrouroBetaHostname(currentHostname());

// kind:30078 の保存先（装備・ウーロ・実績・カウンタ）
export const UROURO_PROFILE_D_TAG = UROURO_BETA
  ? 'nokakoi/urouro/profile-beta'
  : 'nokakoi/urouro/profile';

// 広場の合図（エフェメラル）。送信は環境ごとの kind のまま分ける。
// 受信は両 kind を受け付け、kind から「どちらの広場で起きた合図か」
// （起源）を判定する。相手環境の合図は見た目だけ広場に映し、
// ジュークボックスや実績などの環境内効果は持ち込まない。
export const UROURO_PRODUCTION_ACTION_KIND = 20777;
export const UROURO_BETA_ACTION_KIND = 20778;
export const UROURO_ACTION_KIND = UROURO_BETA
  ? UROURO_BETA_ACTION_KIND
  : UROURO_PRODUCTION_ACTION_KIND;
export const UROURO_ACTION_KINDS = [
  UROURO_PRODUCTION_ACTION_KIND,
  UROURO_BETA_ACTION_KIND
];
export const UROURO_T_TAG = UROURO_BETA ? 'nokakoi-urouro-beta' : 'nokakoi-urouro';
export const UROURO_T_TAGS = ['nokakoi-urouro', 'nokakoi-urouro-beta'];

/** アクション kind から起源（どちらの広場の合図か）を返す */
export function urouroOriginForKind(kind) {
  if (kind === UROURO_BETA_ACTION_KIND) return 'beta';
  if (kind === UROURO_PRODUCTION_ACTION_KIND) return 'production';
  return null;
}

/** この環境自身の起源 */
export const UROURO_LOCAL_ORIGIN = UROURO_BETA ? 'beta' : 'production';

// 端末ローカル保存の接尾辞（ベータは新規スタートにする）
export const UROURO_STORAGE_SUFFIX = UROURO_BETA ? '-beta' : '';

// ベータ広場の地面メッセージ。テスト内容に合わせて書き換える
// （例:「じゃんけん機能テスト中」）。改行で2行まで。
export const UROURO_BETA_GROUND_MESSAGE = 'ここはベータテスト用広場です🧸';
