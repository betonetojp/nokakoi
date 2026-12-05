# nokakoi アーキテクチャ

コード配置、起動順、対応プロトコル、永続化の現状です。ログイン方式の詳細は [LOGIN_METHODS.md](LOGIN_METHODS.md)、脅威モデルは [SECURITY.md](SECURITY.md)、NIP-46 連携は [NIP46_GUIDE.md](NIP46_GUIDE.md) を参照してください。静的 docs ページ（リレー健康診断、sfx 仕様／スタジオ／ギャラリー）は第8節にまとめます。

---

## 1. 起動フロー

```
index.html
  ├── js/boot/theme-color.js     # theme-color meta を先に合わせる
  ├── js/boot/viewport.js        # --vh とスクロールボタンのモーダル連動
  ├── js/boot/page-status.js     # フッターの年号・ビルド情報
  ├── js/boot/debug-policy.js    # 本番での console 抑制
  ├── js/boot/service-worker.js  # 本番のみ SW 登録（localhost では解除）
  └── js/main.js
        └── js/core/bootstrap.js # 設定読込、認証、リレー接続、UI 初期化
```

`index.html` の `<!-- @include partials/... -->` は Vite プラグインがビルド／開発時に埋め込みます。モーダル HTML は `partials/modals-main.html` / `modals-app.html` / `modals-support.html` に分割しています。

`js/main.js` は動的 import の 404（デプロイ直後の古いチャンク参照）を検知すると強制リロードします。

ビルド時刻は JS バンドルに埋め込まず、Vite の `transformIndexHtml` が `index.html` の `#buildInfo` 要素の `data-build-time` 属性へ注入し、`js/core/bootstrap.js` が `js/core/build-info.js` 経由で読みます。バンドルに埋めるとエントリチャンクのハッシュが毎ビルド変わり、ファイル名を参照し合うチャンク群が連鎖して改名され、無変更リビルドでも大量の差分と旧アセットの孤児が発生するためです。この分離により、同一コミット・同一バージョンのビルドでは `assets/` がバイト単位で一致します。

---

## 2. モジュール境界

| 層 | パス | 役割 |
|----|------|------|
| boot | `js/boot/` | HTML から直接読む軽量スクリプト。アプリ本体より先に動かす |
| config | `js/config/` | `VERSION`、リレー／フィード定数 |
| core | `js/core/` | 認証、signer、リレー、設定、アカウント、bootstrap |
| features | `js/features/` | タイムライン、投稿、チャンネル、プロフィール、ミュート、絵文字、Zap、通知、ディープリンク |
| ui | `js/ui/` | レンダラー、モーダル、タブ、ショートカット、テーマ、設定 UI |
| utils | `js/utils/` | DOM ヘルパー、i18n、URL サニタイズ、Markdown、8-bit 効果音、sfx-pack／sfx-song カード |

一部のファイルは再エクスポート用のファサードです。新しいコードは中身のモジュールを直接 import してください。

- `js/core/auth.js` → `js/core/auth/`
- `js/core/relay.js` → `js/core/relay/`
- `js/utils/utils.js` → `js/utils/helpers/`
- `js/ui/ui-setup.js` → `js/ui/setup/`

共有の実行時参照（`state`、`settingsManager` など）は `js/core/app-context.js` に集約しています。秘密鍵はここに置かず、`js/core/signer.js` のクロージャ内に留めます。移行用に `window.__nostrState` などの deprecated ブリッジは残っていますが、新規コードでは使わないでください。

CSS は `style.css` → `src/styles/index.css` から base / layout / components / features / utilities を import します。

---

## 3. 対応プロトコル（実装している範囲）

| NIP / kind | 内容 |
|------------|------|
| NIP-01 | 基本イベント、kind:0 / 1 |
| NIP-02 | kind:3 フォロー（petname 含む） |
| NIP-04 / NIP-44 | ミュート非公開項目、NIP-46 通信、signer 経由の加復号 |
| NIP-05 | 識別子の検証表示 |
| NIP-07 | `window.nostr` による署名 |
| NIP-18 | 引用 `q` タグ、リポスト kind:6、汎用リポスト kind:16 |
| NIP-19 | npub / nsec / note / nevent / nprofile / naddr（投稿内引用の解決） |
| NIP-22 | kind:1111 コメント |
| NIP-23 | kind:30023 長文の閲覧（Markdown） |
| NIP-25 | kind:7 リアクション |
| NIP-28 | チャンネル kind:40 / 41 / 42 |
| NIP-30 | カスタム絵文字、kind:10030 / 30030 |
| NIP-38 | kind:30315 User Status（Now Playing 表示） |
| NIP-46 | リモート署名（kind:24133） |
| NIP-47 | Nostr Wallet Connect（Zap の支払い） |
| NIP-51 | kind:10000 ミュート、kind:10005 Public chats |
| NIP-57 | Lightning Zap（kind:9734 リクエスト、kind:9735 レシート） |
| NIP-65 | kind:10002 リレーリスト |
| NIP-78 | kind:30078 アプリデータ（通知既読位置 `nokakoi/notifications`、sfx-pack／sfx-song カード） |
| kind:20000 | omochat（BitChat 系。NIP 外） |

完全準拠ではなく、クライアントとして必要な範囲の実装です。

---

## 4. 永続化

ブラウザの `localStorage` を使います。サーバ側セッションはありません。

| キー | 内容 |
|------|------|
| `appSettings` / `appSettings.{pubkey}` | 表示設定、暗号化 nsec、パスキー情報、preferredSigner、効果音設定（`famicomSfx` / `famicomSfxKinds` / 適用中 `sfxPack`）など |
| `nokakoi-accounts` | 保持アカウント一覧とアクティブアカウント |
| `pubkey` | 現在の公開鍵 |
| `relays` / `relays.{pubkey}`、`mutes.{pubkey}`、各種 `*_snapshots.{pubkey}` | リレー、ミュート、プロフィール／フォロー等のローカルスナップショット |
| `mentions_last_viewed_at.{pubkey}` / `mentions_last_viewed_id.{pubkey}` | 通知既読位置のローカル控え（kind:30078 でも端末間同期） |
| `userReactions.{pubkey}` / `nokakoi.zaps.{pubkey}` | 自分のリアクション／Zap 済み記録（各最新1000件） |
| `nokakoi.nip46.localSecretKey` | NIP-46 通信用ローカル鍵（グローバル・未保護時） |
| `nokakoi.nip46.localSecretKey.{pubkey}` | 同上（アカウント別・未保護時） |
| `nokakoi.nip46.protectedSession` | NIP-46 パスキー保護済みセッション（`nip46prf1:`・グローバル） |
| `nokakoi.nip46.protectedSession.{pubkey}` | 同上（アカウント別） |
| `nokakoi_georelays_cache` / `_ts` | omochat 用 geo リレー一覧（24h TTL） |
| `pendingShareText` | `?text=` / `?content=` から取り込んだ投稿下書き |
| `nokakoi_device_seed` | 旧パスキー方式の互換用デバイスシード（新規保存では使わない） |

リレーリストやミュート、スナップショットもアカウント単位で保存します。アカウント削除時は対象アカウントの認証情報と関連設定をまとめて消します。

---

## 5. ディープリンクと GitHub Pages

パス末尾の bech32 を解釈します。

- 対象: `nevent1` / `note1` / `npub1` / `nprofile1`（任意の `nostr:` 接頭辞は除去）
- 除外: `nsec1`、アセットパス、パス末尾の `naddr`（投稿内の `nostr:naddr...` 引用は別経路で解決し、絵文字パック／sfx-pack／sfx-song はカード表示）

例: `/app/nevent1...` はイベント詳細（チャンネル kind:40 は個別のピン留めタブとして開く）、`/npub1...` はプロフィール。解釈後、履歴から bech32 セグメントを落としてルートパスに戻します。

GitHub Pages は実在しないパスを 404 にするため、Vite ビルド後に `dist/index.html` を `dist/404.html` へコピーしています（`vite.config.mjs` の `githubPages404Plugin`）。

---

## 6. PWA と Service Worker

- マニフェスト: `public/manifest.json`（standalone）
- SW: `public/sw.js`。`CACHE_VERSION` はアプリバージョンと同期
- 登録: `js/boot/service-worker.js`。新ワーカーは install 時に `skipWaiting` し、`controllerchange` で自動リロード（更新確認モーダルは廃止）
- 復帰・完全再読み込み: iOS PWA のバックグラウンド復帰検知に加え、画面最上部の引っ張り更新・フロートボタン長押し・情報ハブから完全再読み込みを実行可能
- 開発: `localhost` / `127.0.0.1` では登録せず、既存 SW を unregister

バージョンを上げる手順はリポジトリ直下の [README.md](../README.md)「バージョン管理」を参照してください。

---

## 7. テスト

Vitest + jsdom です。対象ファイルの隣に `*.test.js` を置きます。認証、暗号、signer、アカウント切替、リレー購読、ディープリンク、フィードライフサイクル、sfx カードなどをカバーしています。ESLint はテストファイルを ignore しています。Playwright のスモークテストは `e2e/*.e2e.js`（`npm run test:e2e`）です。

---

## 8. 静的 docs ページ

アプリ本体とは別に、静的 HTML の docs ページを `docs/` 配下に置きます。

| パス | 内容 |
|------|------|
| `docs/relays/` | リレー健康診断。ブラウザから NIP-11、接続／EOSE 速度、所在地、対応 NIP を計測 |
| `docs/sfx/` | サウンドパック仕様（sfx-pack）。試作スタジオと検索を埋め込み |
| `docs/sfx/song/` | 曲仕様（sfx-song） |
| `docs/sfx/studio/` | サウンドスタジオ単独ページ（パック／曲モード） |
| `docs/sfx/gallery/` | サウンドギャラリー（聴く専用、単体共有リンク、naddr コピー） |

sfx 系ページは `docs/sfx/studio.js` / `studio.css` を共有します。共有アセットを変更したら、参照する全ページのキャッシュバスター `?v=N` を揃えて上げてください。docs ページは公開リポジトリと本番リポジトリの両方に同じ内容を置く運用です。
