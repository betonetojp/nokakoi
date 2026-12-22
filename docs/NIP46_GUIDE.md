# 🌐 NIP-46 連携ガイド（nokakoi × nokandro）

nokakoi は **NIP-46（Nostr Connect / リモート署名）** に対応しており、Android アプリの **nokandro** や **Amber** などの外部サイナーと連携して、Web ブラウザに秘密鍵（`nsec`）を渡さずに安全にログイン・投稿できます。

本ガイドでは、**nokakoi と nokandro の具体的な連携手順**、定番サイナーである **Amber との違い**、さらに **他の Nostr Web クライアントで NIP-46 を使うとき・実装するときの注意点** までをまとめて解説します。

> **HTML 公開版**: [https://nokakoi.com/docs/nip46-guide.html](https://nokakoi.com/docs/nip46-guide.html)

---

## 目次

- [NIP-46（リモート署名）とは？](#nip-46リモート署名とは)
- [nokakoi × nokandro 連携手順](#nokakoi--nokandro-連携手順)
  - [事前準備（nokandro 側）](#事前準備nokandro-側)
  - [方法 1：アプリ起動で接続（同一 Android 端末・最速）](#方法-1アプリ起動で接続同一-android-端末最速)
  - [方法 2：QR コードで接続（PC × スマホ・おすすめ）](#方法-2qr-コードで接続pc--スマホおすすめ)
  - [方法 3：bunker:// URI で接続（署名者起点）](#方法-3bunker-uri-で接続署名者起点)
  - [接続後の「自動再接続の保護」（パスキー保護）](#接続後の自動再接続の保護パスキー保護)
  - [nokandro 側での管理・権限確認・危険 kind ガード・Switch relays](#nokandro-側での管理権限確認危険-kind-ガードswitch-relays)
- [nokandro と Amber の違い](#nokandro-と-amber-の違い)
- [他の Web クライアントで NIP-46 を使うときの注意点（ユーザー向け）](#他の-web-クライアントで-nip-46-を使うときの注意点ユーザー向け)
- [他の Web クライアントに NIP-46 を実装するときの注意点（開発者向け）](#他の-web-クライアントに-nip-46-を実装するときの注意点開発者向け)
  - [🤖 AI 向けコピペ用プロンプト（実装チェック／新規実装）](#-ai-向けコピペ用プロンプト実装チェック新規実装)
- [トラブルシューティング & FAQ](#トラブルシューティング--faq)
- [関連ドキュメント](#関連ドキュメント)

---

## 🔗 NIP-46（リモート署名）とは？

NIP-46 は、**秘密鍵（`nsec`）をスマホなどのサイナーアプリ内に閉じ込めたまま、Nostr リレー経由で署名や暗号化・復号だけを依頼する仕組み**です。

```text
[nokakoi / Web クライアント]              [Nostr リレー]              [nokandro / Amber]
  秘密鍵(nsec)は持たない     ── kind:24133 (NIP-44暗号化) ──▶   秘密鍵(nsec)を安全に保管
  通信用の Client Key のみ   ◀── 署名済みイベント / 応答 ──     署名・暗号化/復号を実行
```

### 2 つの接続方式

| 方式 | 起点 | URI 形式 | 特徴 |
|---|---|---|---|
| **`nostrconnect://`** | クライアント起点 | `nostrconnect://<client_pubkey>?relay=...&secret=...` | QR スキャンやディープリンクで素早く繋げる。nokakoi では「QRコード」「アプリ起動」タブで使用。 |
| **`bunker://`** | 署名者（サイナー）起点 | `bunker://<signer_pubkey>?relay=...&secret=...` | サイナー側で発行した URI をクライアントに貼り付けて接続する。 |

---

## 📱 nokakoi × nokandro 連携手順

### 事前準備（nokandro 側）

1. **nokandro に秘密鍵（`nsec`）を設定**
   - nokandro の **Main タブ** で `nsec` を入力します（Android Keystore + `EncryptedSharedPreferences` で端末内に暗号化保存されます）。
   - `nsec` が未設定の状態では Bunker も NostrConnect も開始できません。
2. **バッテリー最適化からの除外（強く推奨）**
   - Android の省電力機能（Doze）でバックグラウンド通信が止められると、署名がタイムアウトしやすくなります。
   - nokandro の **Signer タブ** にある **Exclude from battery optimization** を有効にしておくと安定します。
   - 端末再起動後も自動で待受を再開したい場合は、自動起動オプションも有効にしておきます。

---

### 方法 1：アプリ起動で接続（同一 Android 端末・最速）

同じ Android スマホのブラウザ（または PWA）で nokakoi を開いている場合に最も手軽な方法です。

1. nokakoi のログイン画面（またはアカウント管理の「＋ アカウント追加」）から **[NIP-46 (Nostr Connect)]** を選択
2. モーダル上部の **[アプリ起動]** タブを開く
3. **[サイナーアプリを起動]** をタップ（`nostrconnect://` ディープリンクが発火します）
4. アプリ選択が出たら **nokandro** を選択
5. ブラウザ画面の上に nokandro の **透過オーバーレイ確認ダイアログ（`NostrConnect request`）** が表示されるので、**[Connect]** をタップ
   - ※ ダイアログを誤って閉じても、通知バーから再表示できます。
6. 自動的にブラウザへ戻り、接続完了後に「自動再接続の保護」画面へ進みます

---

### 方法 2：QR コードで接続（PC × スマホ・おすすめ）

PC ブラウザの nokakoi と、手元の Android スマホ（nokandro）を連携するときのおすすめ手順です。

1. PC の nokakoi で **[NIP-46 (Nostr Connect)]** を開く（初期表示が **[QRコード]** タブです）
2. 必要に応じて下部の **「NIP-46リレー設定」** を開き、使用する中継リレーを確認・変更できます
   - nokakoi のデフォルト NIP-46 リレー:
     - `wss://ephemeral.snowflare.cc/`
     - `wss://relay.nip46.com/`
     - `wss://nrs.primal.net/`
3. スマホで nokandro の **Signer タブ** を開き、**[Scan QR]** をタップして PC 画面の QR コードを読み取る（または URI をコピーして貼り付け → **[Connect]**）
4. nokandro に表示される接続確認ダイアログで **[Connect]** をタップ
5. nokakoi 側で自動的にユーザー公開鍵（`get_public_key`）の取得と推奨リレー切替（`switch_relays`）が行われ、ログインが完了します

---

### 方法 3：`bunker://` URI で接続（署名者起点）

nokandro 側の Bunker リレーを起点に繋ぐ方法です。

1. nokandro の **Signer タブ** を開き、Bunker リレーを確認します（カンマ区切りで複数指定可能、デフォルト: `wss://ephemeral.snowflare.cc/, wss://relay.nip46.com/, wss://nrs.primal.net/`）
   - ※ リレー URL の編集は Bunker 停止中のみ可能です。Bunker の ON/OFF だけではペア済みクライアントは切れませんが、前回リレーをすべて削除して完全に入れ替えた場合は起動時に確認警告が表示されます。
2. **NIP-46 Bunker** スイッチを **ON** にする
   - ステータスが `Connected to relay` → `Subscribed (kind:24133)` になり、`bunker://...` URI が表示されます。
3. **[Copy URI]** をタップして URI をコピーする（他端末で読み取る場合は **[Show QR]** で白背景付き QR コードを表示することも可能）
4. nokakoi の NIP-46 モーダルで **[bunker://]** タブを開き、コピーした URI を貼り付けて **[接続]** を押す
5. 接続が確立すると、nokandro のステータスに `Client connected` と表示されます

> [!IMPORTANT]
> **nokandro の `bunker://` は「1 URI = 1 新規クライアント」です**
> nokandro はセキュリティのため、**新規クライアントのペアリングに成功した直後** および **クライアントを Remove した直後** に `bunker://` の `secret` を自動ローテーションします。
> - すでに接続済みのクライアントは、再接続時に secret チェックが省略されるため、そのまま使い続けられます。
> - **別のブラウザや 2 台目のクライアントを新しく繋ぐときは、必ず nokandro 画面に表示されている最新の URI をコピーし直してください。**

---

### 接続後の「自動再接続の保護」（パスキー保護）

nokakoi では NIP-46 接続に成功した直後、リロードやアカウント切替時の自動再接続に使う資格情報（Client Key と Connect secret）の保存方法を選べます（WebAuthn PRF 対応環境の場合）。

| 選択肢 | 仕組み | メリット・注意点 |
|---|---|---|
| **パスキーで保護する（推奨）** | Client Key と secret を WebAuthn PRF + AES-256-GCM（`nip46prf1:`）で暗号化して保存 | 再読み込みやアカウント切替時に生体認証/PINが必要になるが、端末アクセスや XSS で通信鍵を盗まれにくい。 |
| **保護せず自動接続する** | 通信鍵を `appSettings` とは別の専用 `localStorage` キーに保存 | 生体認証なしで即座に再接続できるが、ブラウザストレージを読み取れる環境ではセッションなりすましのリスクが残る。共有端末では非推奨。 |

※ どちらを選んでも、**ユーザーの秘密鍵（`nsec`）自体はブラウザには一切保存されません。**

---

### nokandro 側での管理・権限確認・危険 kind ガード・Switch relays

- **Switch relays（推奨リレーの切り替え）**
  - nokandro の nostrconnect カードにある **Switch relays**（デフォルト: `wss://ephemeral.snowflare.cc/, wss://relay.nip46.com/, wss://nrs.primal.net/`）は、接続完了後にクライアントが `switch_relays` を呼んだときに提案するリレーです。
  - nokakoi は `nostrconnect://` 接続直後に `switch_relays` を自動実行し、提案されたリレーへ切り替えて永続化します。nokandro 側も切り替えを確認すると初期 URI に含まれていた旧リレーを自動切断し、切り替え済みリレーをクライアント単位で永続化するため、後から Switch relays を変更しても既存の切替済みセッションを壊さず新規・未切替セッションのみに適用されます。
  - Bunker リレーとは独立しているため、Bunker 待受にローカルリレー等を使っていても外部 Web クライアントが HTTPS の Mixed Content 制約で詰まる心配がありません。
- **通信用キーの分離（Separate NIP-46 transport key）**
  - `nokandro v0.34.0` 以降、デフォルト ON。`kind:24133` の通信宛先にユーザー公開鍵とは別の端末固有鍵（`remote-signer-pubkey`）を使うことで、同じ `nsec` を共有する別サイナー（Amber / Clave 等）と同じ NIP-46 リレー上で干渉するのを防ぎます。
  - 新規ペアリングに適用され、既存のペア済みクライアントとも後方互換性を維持します（`remotePubkey === userPubkey` を前提とした古いクライアントと繋ぐ場合のみ Signer タブで OFF にできます）。
- **危険 kind の確認ガード（Confirm sensitive kinds）**
  - Signer タブの **Confirm sensitive kinds** スイッチ（デフォルト ON）が有効な間、アカウントへの影響が大きいイベント（`kind: 0` プロフィール、`kind: 3` フォローリスト、`kind: 10000` ミュートリスト、`kind: 10002` リレーリスト）の署名要求を受けると即座に署名せず、内容要約プレビュー付きのヘッドアップ通知（**Approve** / **Deny** アクション付き）および承認ダイアログで確認を求めます（60 秒タイムアウト）。
  - 確認ダイアログでは **「Always allow kind X for this client」** にチェックを入れることで、信頼できるクライアントの特定 kind のみ次回から自動許可にすることも可能です（後から詳細画面で取り消し可）。
- **クライアント一覧・権限表示と詳細画面（Client details）**
  - 接続済みクライアントは Web サイトの Favicon / PWA アイコン・直近利用時刻（例: `5m ago`）・直近メソッド（例: `sign_event (kind 1)`）に加えて、**権限サマリー**（`Perms: Full access` や許可メソッド／kind、常時許可済みの危険 kind）付きで一覧表示されます。
  - クライアント行をタップすると **Client details** ダイアログが開き、任意の表示名（例: `自宅PC nokakoi`）への変更、付与された NIP-46 権限一覧、`nostrconnect://` の切替済みリレー確認、危険 kind ごとの常時許可 ON/OFF を行えます。活動順で自動整列されるため、使わなくなった古い接続は **Remove** で簡単に整理できます。
- **リアルタイム通信ログの確認（NIP-46 / NIP-55）**
  - Bunker / NostrConnect のステータスバッジをタップすると直近最大 100 件の送受信ログを確認・コピーできます。また、NIP-55 Signer カード上部のステータスチップからは、アプリ再起動後も保持される直近 100 件の NIP-55 署名ログ履歴（Copy / Clear 対応）を確認できます。
- **回線切替時の即時再接続・指数バックオフ & KeepAlive**
  - `BunkerService`（フォアグラウンドサービス）が 30 秒間隔の KeepAlive と 5 秒〜最大 60 秒の自動再接続に加え、Android のネットワーク切替（Wi-Fi ⇔ モバイル回線など）を検知した際に WebSocket を即座に再接続してセッションを維持します。

---

## ⚖️ nokandro と Amber の違い

Android で NIP-46 サイナーとしてよく使われる **Amber** と **nokandro** は、どちらも秘密鍵を端末内に留めてリモート署名を行いますが、設計思想と挙動にいくつか明確な違いがあります。

| 比較項目 | nokandro | Amber |
|---|---|---|
| **アプリの性質** | TTS（読み上げ）・Now Playing 等も備えた Nostr アプリ＋軽量サイナー | 複数鍵・細かい権限制御に特化した専用サイナーアプリ |
| **対応アカウント数** | **単一秘密鍵（1つの `nsec` のみ）** | **複数アカウント**の登録・使い分けに対応 |
| **NIP-46 署名時の承認モデル** | 通常イベントは `perms` 範囲内で**自動承認**。**危険 kind（`0` プロフィール / `3` フォロー / `10000` ミュート / `10002` リレー）はデフォルトで通知＆確認ダイアログで保護**（クライアント＆kind 単位で常時許可・全体 ON/OFF 可） | 初回に信頼レベル（毎回確認 / 基本権限 / 全承認）を選択。未許可操作は**都度確認ダイアログ** |
| **NIP-55（Android アプリ間署名）** | 対応（Approve / Deny / Remember my choice のオーバーレイ＆権限管理・永続ログ履歴） | 対応（多機能なアプリ別・kind 別権限管理） |
| **`bunker://` の secret 管理** | **新規ペア成功時・Remove 時に自動ローテーション**（1 URI = 1 新規クライアント）。**Show QR** で QR 表示にも対応。既知クライアントは secret なしで再接続 | アプリ一覧から接続・権限を個別管理する方式 |
| **`nostrconnect://` ディープリンク UX** | アプリ本体へ全面遷移せず、ブラウザ上に**透過オーバーレイダイアログ**（要求権限も表示）を表示（通知からも再表示可） | Amber 本体の承認画面へ遷移してアカウント・権限を選択 |
| **`switch_relays` とリレー運用** | Bunker リレーと独立した **Switch relays**（複数指定可）を返却し、切替後に旧リレーを自動切断（切替先をクライアント単位で永続化） | サイナー側のリレー設定に依存（環境・版により挙動が異なる） |
| **通信デバッグ・可視化** | ステータスバッジタップで NIP-46 / NIP-55 双方の直近 100 件ログ確認・コピー可能。クライアント行の権限サマリー＆詳細画面・活動順自動ソート | アプリごとの権限・履歴管理画面 |
| **暗号化対応** | リクエストに応じて NIP-44 / NIP-04 を自動判別して応答（`nostrconnect://` 初回応答は NIP-44） | NIP-44 / NIP-04 対応 |

### どっちを選べばいい？

- **nokandro がおすすめな人**
  - メインの 1 アカウントを、PC やスマホの nokakoi から**テンポよく自動署名**で使いたい
  - ブラウザからワンタップ（オーバーレイ承認）でサクッと繋ぎたい
  - 読み上げ（TTS）や Now Playing 投稿などの機能も 1 アプリにまとめたい
  - `switch_relays` や通信ログ表示を活用して安定運用したい
- **Amber がおすすめな人**
  - **複数の秘密鍵（本垢・サブ垢など）** を 1 台のスマホで切り替えて管理したい
  - 署名リクエストごとにスマホ側で**毎回確認・kind 単位で細かく承認/拒否**したい

---

## ⚠️ 他の Web クライアントで NIP-46 を使うときの注意点（ユーザー向け）

nokakoi 以外の Nostr Web クライアント（Coracle、Snort、Iris、Nostrudel、nostr-login 採用サイト等）と nokandro / Amber を連携するときにハマりやすいポイントです。

1. **nokandro の `bunker://` URI は使い回せない**
   - 1 つ目の Web クライアントを繋いだ直後に `secret` が自動変更されます。2 つ目のサイトや別ブラウザに同じ URI を貼ると `invalid secret` / `Secret mismatch` になります。毎回 nokandro の最新 URI をコピーしてください。
2. **シークレットウィンドウやブラウザデータ削除で「ゴースト接続」が増える**
   - Web クライアントはブラウザごとにランダムな通信鍵（Client Key）を作ります。プライベートブラウザを閉じたりサイトデータを消したりすると、次回は別クライアント扱いになりサイナー側の接続一覧に古いエントリが残ります。
   - nokandro では最終利用日時順で下位に集まるため、不要な接続は **Remove** で削除してください。
3. **HTTPS サイトから `ws://`（ローカルリレー等）には繋げない**
   - ブラウザの Mixed Content 制限により、HTTPS の Web クライアントは暗号化された `wss://` リレーしか使えません。また、リレー側が `kind:24133` の中継（エフェメラルイベント）を許可している必要があります。
4. **スマホのスリープ・省電力機能で署名がタイムアウトする**
   - PC で投稿ボタンを押したときにスマホが Doze 状態だと、サイナーがリレーから切断されていて応答が返りません。Android 設定でサイナーアプリを「バッテリー最適化の除外（制限なし）」にしておくと大幅に改善します。
5. **ブラウザ側の通信鍵の扱いに注意する**
   - `nsec` 自体はサイナー内に留まりますが、多くの Web クライアントは自動再接続用の通信鍵（Client Key）を `localStorage` に平文保存します。共有 PC 等でログインしたままにすると、そのブラウザから署名リクエストを送れてしまいます。使い終わったら必ずログアウトし、念のためサイナー側でも対象クライアントを **Remove** してください。

---

## 🛠️ 他の Web クライアントに NIP-46 を実装するときの注意点（開発者向け）

nokakoi（クライアント側）と nokandro（サイナー側）の実装・相互運用テストで実際に遭遇した落とし穴と推奨パターンです。

### ✅ 実装レビュー用クイックチェックリスト

リリース前や「一部のサイナーで繋がらない」ときの点検ポイントとして使えます。

- [ ] **`nostrconnect://` に過去のサンプル由来の死にリレー・不安定リレー（`wss://relay.nsec.app` 等）だけをハードコードしていないか？**
- [ ] **デフォルトリレーを 2〜4 本で冗長化し、さらにユーザーが UI からリレーを追加・差し替えできるようにしているか？**
- [ ] **デフォルト採用前に、2 つの別接続で `kind:24133` を「片方で publish → もう片方でリアルタイム受信」できるか実測したか？**
- [ ] **`nostrconnect://` 接続直後に `switch_relays` を呼び、返ってきた推奨リレーをセッションへ永続化しているか？**
- [ ] **`event.pubkey` や `bunker://` のホスト鍵（`remotePubkey`）をそのままユーザー公開鍵にせず、`get_public_key` で `userPubkey` を確定しているか？**
- [ ] **`nostrconnect://` に必須の `relay` と `secret` を含め、初回応答で `result === secret` を検証しているか？**
- [ ] **暗号化は NIP-44 優先（フォールバック NIP-04）、受信時は `?iv=` で自動判別しているか？**
- [ ] **タブ復帰（`visibilitychange` 等）での輸送路確認と、リロード復元時の `connect` 再送・`since: now - 60` マージンが入っているか？**

---

### 1. 過去のサンプルにある「死にリレー・NIP-46 不向きリレー」をそのまま使わない

NIP-46 の古いチュートリアル、SDK の README、過去の Amber 設定例などをコピーすると、**すでに停止している・HTTP 502 が頻発している・`kind:24133` に不向きなリレー**が `nostrconnect://` のデフォルトに混ざりやすいです。

特に、古いサンプルでよく見かける要注意リレーの代表例は以下の通りです（リレーの稼働状況は時期によって変わるため、**採用前の実測プローブと複数リレーでの冗長化**が前提です）。

| リレー例 | 過去の登場箇所 | 起きやすい問題・注意点 |
|---|---|---|
| `wss://relay.nsec.app` | 旧 NIP-46 記事、旧 Amber デフォルト、nsec.app 関連サンプル | NIP-46 専用リレーとして定番だったが、**HTTP 502 や応答不安定が多発**。Amber 本家もデフォルトから除外しており、nokakoi でも無効化済み。これ 1 本だけを指定すると高確率で接続不能になる。 |
| `wss://nostr.vulpem.com` | 初期の `@nostr-connect/connect` TypeScript SDK の README サンプル | 初期サンプルのコピペで残りやすい旧世代リレー。現行運用のデフォルト候補にそのまま残さないこと。 |
| `wss://relay.nostr.band` | 2023〜2024 年頃の汎用 Nostr クライアント記事・サンプル | 到達不能・タイムアウトになりやすく、近年多くのクライアントがデフォルトから削除している定番の死にリレー。 |
| `wss://strfry.iris.to` / `wss://relay.nostr.net` | 旧クライアントのデフォルトリレー一覧 | 停止・到達不能になっている例が多く、そのまま流用すると接続待ちが長引く。 |
| `wss://relay.damus.io`（等の超大型汎用リレー） | 汎用 Nostr サンプル全般 | サーバー自体は稼働していても、**NIP-46 の高頻度通信に対して厳しいレート制限（`rate-limited`）やハンドシェイク失敗**で応答がドロップされやすい。 |
| NIP-42 `AUTH` 必須リレー / 有料リレー | コミュニティ・有料リレー全般 | 多くのサイナー・Bunker は NIP-42 認証を行わないため、`AUTH` を要求するリレーでは `kind:24133` を中継できない。 |

**推奨対策:**
- **必ず複数リレー（2〜4 本）をデフォルトに設定し、ユーザー側でも編集・リセット可能にする**（1 本が不調でも別リレー経由で疎通できる）。
- **採用前に実測プローブする**: `kind:24133` はエフェメラルイベントのため、`EVENT` に対して `OK` を返しても別接続へライブ配送しないリレーだと「サイナーが無応答」に見えます。接続 A で `REQ (kinds:[24133])` を張り、接続 B から `EVENT` を送って即届くことを必ず確認してください。
- **サイナー側の `switch_relays` に委ねられる設計にする**（下記 #5）。

### 2. `remotePubkey` と `userPubkey` を混同しない

- `bunker://` URI のホスト部や `kind:24133` イベントの `event.pubkey` はあくまで**サイナー（Bunker）の通信公開鍵（`remotePubkey`）**です。一部の Bunker サービスや、**新しい Amber（接続ごとに一時的なルーティング鍵を生成する挙動）や nokandro v0.34.0 以降（`Separate NIP-46 transport key` が既定 ON）**では、これがユーザーの公開鍵（`userPubkey`）と一致しません。
- `event.pubkey` をそのまま `npub` 扱いすると、誰もフォローしていない一時鍵としてサイレントにログインしてしまうバグになります。接続確立後は必ず `get_public_key` を呼び出して `userPubkey` を確定させてください。
- `get_public_key` に非対応または拒否するサイナーへのフォールバックとして、未送信のダミーイベント署名結果から `signed.pubkey` を取得する実装を用意しておくとさらに堅牢です。

### 3. 暗号化は NIP-44 を優先し、受信時は `?iv=` で自動判別する

- 現行 NIP-46 は NIP-44 を標準としますが、旧実装や一部サイナーでは NIP-04 が使われることがあります。
- **送信時**: NIP-44 を優先し、利用できない場合のみ NIP-04 にフォールバック。
- **受信時**: `event.content.includes('?iv=')` なら NIP-04、それ以外は NIP-44 として復号する自動判別を入れておくと、Amber / nokandro / nsecBunker すべてと安定して疎通します。

### 4. `nostrconnect://` URI の必須パラメータと新旧互換性

- 現行 NIP-46 では `relay`（1 つ以上）と `secret` が必須です。nokandro など仕様準拠のサイナーは、`relay` または `secret` が欠けている URI を拒否します。
- メタデータは**現行のトップレベルパラメータ（`name`, `url`, `image`, `perms`）**と、**後方互換の `metadata` JSON** の両方を含めておくと、幅広いサイナーでアプリ名・アイコン・要求権限が正しく認識されます。
- 初回接続時は、`message.result === secret` を必ず検証してください（MITM / 意図しないサイナーからの乗っ取り防止）。また、サイナー実装によって「初回にレスポンス形式を返す型（現行 NIP-46）」と「`connect` リクエストを送ってくる型（旧実装）」の両方が存在するため、両方を受けられると互換性が上がります。

### 5. `switch_relays` を接続直後に呼び、切り替えたリレーを永続化する

- NIP-46 仕様でも、準拠クライアントは接続確立直後に `switch_relays` を送ることが推奨されています。有効な `wss://` 配列が返ってきたら購読・送信先リレーを切り替え、セッション情報にも永続化してください。
- クライアント側の初期 `nostrconnect://` に混雑・不安定なリレーが混ざっていても、`switch_relays` に対応していればサイナー側が選んだ安定した専用リレーへ即座に引っ越せます。
- 逆に、nokandro のようにクライアントが `switch_relays` を呼ぶと一定時間後に初期 URI の旧リレーを切断するサイナーがあるため、切り替え先を永続化しないとページリロード後に通信不能になる原因になります。
- `switch_relays` 未対応のサイナー（`Unknown method`）や `"null"` 返却時は、エラーにせず既存リレーをそのまま維持してください。

### 6. タブ復帰・リロード時の輸送路回復と `connect` 再送

- ブラウザタブがバックグラウンドに入ると WebSocket が半開き・切断されやすくなります。`visibilitychange` / `focus` / `pageshow` を監視し、各リレーの `ws.readyState === WebSocket.OPEN` を確認して、切れていればプールと購読を張り直してください。
- リロード復元時は `get_public_key` だけを送るのではなく、**`connect` を再送**してセッションを再確立するのが確実です（サイナー再起動直後に `client not connected` になるケースを防げます）。
- モバイルサイナーがバックグラウンドにあるときは再接続確認が一時的にタイムアウトすることもあるため、復元のたびに即ログアウトさせるのではなく、未確認状態でのセッション維持や次の RPC 時の再試行を許容すると UX が大きく改善します。

### 7. 承認待ち（Amber や nokandro の危険 kind 確認時）の挙動とタイムアウト設計

- 都度承認型のサイナー（Amber 等）や、nokandro の危険 kind 確認ガード（`kind: 0 / 3 / 10000 / 10002`）が有効なときは、ユーザーが通知に気付いてスマホを操作するまでに数十秒かかることが珍しくありません。また、一部 Bunker ではユーザー承認完了前に一時的に `error: "no permission"` を返してから、承認後に本応答を返すケースがあります。
- RPC タイムアウトは短すぎない値（例: 通常リクエスト 60 秒、初回接続待ち 120 秒）に設定し、承認待ち由来の `"no permission"` で即座に `pendingRequests` を破棄せずタイムアウトまで待機する設計が有効です。

### 8. 細かな実装差への備え

- **`since` フィルタの時計ズレ対策**: `kind:24133` の購読 `REQ` には `since: Math.floor(Date.now() / 1000) - 60` 程度のマージンを入れると、クライアント・サイナー・リレー間のわずかな時刻ズレによる取りこぼしを防げます。
- **`perms` の明示**: `connect` の第 3 引数や `nostrconnect://` の `perms` に必要な権限（例: `sign_event,nip04_encrypt,nip04_decrypt,nip44_encrypt,nip44_decrypt` や `sign_event:1` 等）を明示してください。nokandro は宣言された `perms`（メソッド名および `sign_event:<kind>`）を厳密に検証します。
- **`disconnect` 未対応サイナーへの配慮**: `disconnect` メソッドを実装していないサイナーもあるため、`Unknown method: disconnect` 等のエラーでクライアント側のログアウト処理が止まらないようにしてください（nokakoi では実装差によるノイズを避けるため、ローカル側の購読と通信鍵の破棄で切断を完結させています）。
- **クライアント鍵の保護**: 自動再接続用に保存する Client Key は、可能であれば WebAuthn PRF 等で暗号化するか、少なくとも一般設定（`appSettings` 等）とは分離し、ログアウト・アカウント削除時に確実に消去してください。

---

### 🤖 AI 向けコピペ用プロンプト（実装チェック／新規実装）

コーディング AI（Cursor / Claude Code / GitHub Copilot / Antigravity 等）に既存コードの NIP-46 実装を監査させたり、新規実装を依頼したりするときに、そのまま貼り付けて使えるプロンプトです。仕様の背景まで踏まえて深く修正させたい場合は、このガイド（`NIP46_GUIDE.md`）を補助資料としてあわせて渡してください。

#### プロンプト A：既存コードの NIP-46 実装チェック用

```text
このリポジトリの NIP-46（Nostr Connect / bunker://）クライアント実装を監査し、問題点と修正案を報告してください。
nokandro・Amber・nsecBunker 等との相互運用性を前提に、以下の観点で実際のコードを確認してください。

【確認項目】
1. 死にリレー・不向きリレーのハードコード
   - `nostrconnect://` やデフォルトリレーに、不安定・停止しがちな旧サンプル由来のリレー（例: `wss://relay.nsec.app`, `wss://nostr.vulpem.com`, `wss://relay.nostr.band`, `wss://strfry.iris.to`, `wss://relay.nostr.net`）や、レート制限の厳しい大型汎用リレー（`wss://relay.damus.io` 等）、NIP-42 AUTH 必須リレーが含まれていないか。
   - 単一リレー依存になっていないか（2〜4 本の冗長構成＋ユーザーが編集できる UI があるか）。
2. `switch_relays` 対応と永続化
   - `nostrconnect://` 接続直後に `switch_relays` を呼び出し、有効な `wss://` 配列が返ったら購読・送信先を切り替えてセッション情報へ永続化しているか。
   - 未対応（`Unknown method`）や `"null"` 返却時にエラー扱いせず既存リレーを維持しているか。
3. `remotePubkey` と `userPubkey` の分離
   - `bunker://` のホスト鍵や `kind:24133` の `event.pubkey` をそのままユーザー公開鍵（`npub`）にしていないか（新しい Amber や nokandro v0.34.0 以降などはユーザー鍵とは別の通信用鍵を使うため）。
   - 接続後に必ず `get_public_key` で `userPubkey` を確定しているか。
4. `nostrconnect://` URI と `secret` 検証
   - 必須の `relay`（1 つ以上）と `secret` を URI に含めているか。
   - メタデータはトップレベルパラメータ（`name`, `url`, `image`, `perms`）と後方互換の `metadata` JSON の両方を出しているか。
   - 初回応答で `message.result === secret` を検証しているか（現行レスポンス型と旧 `connect` リクエスト型の互換性も確認）。
5. 暗号化の相互運用
   - 送信時は NIP-44 を優先（未対応時 NIP-04 フォールバック）、受信復号時は `?iv=` の有無で NIP-04 / NIP-44 を自動判別しているか。
6. 再接続・モバイル復帰・タイムアウト
   - `visibilitychange` / `focus` / `pageshow` 等で WebSocket の死活を確認し、切れていれば再購読しているか。
   - リロード復元時に `get_public_key` だけでなく `connect` を再送してセッション再確立できるか。
   - `kind:24133` の購読 `REQ` に `since: now - 60` 程度の時計ズレマージンがあるか。
   - 都度承認型サイナー（Amber 等）の承認待ち遅延（例: RPC 60秒 / 接続 120秒）や一時的な `"no permission"` で即失敗させない設計になっているか。
7. 権限・切断・鍵保管
   - `perms` に必要なメソッド／`sign_event:<kind>` を明示しているか。
   - `disconnect` 未対応サイナーでログアウトが失敗しないか。
   - 自動再接続用の Client Key が一般設定と分離され、ログアウト／アカウント削除時に確実に消去されるか（可能なら WebAuthn PRF 等で保護）。

【出力形式】
- 各項目について「OK / 要修正 / 該当実装なし」を判定
- 問題がある箇所は「ファイルパス・行番号・起きる不具合・優先度（高/中/低）・具体的な修正案」を提示
```

#### プロンプト B：新規に NIP-46 接続機能を実装するとき用

```text
この Web クライアントに NIP-46（Nostr Connect / Remote Signer）ログイン機能を実装してください。
nokandro・Amber・nsecBunker 等の主要サイナーと安定して相互運用できるよう、以下の要件と禁止事項をすべて満たしてください。

【必須要件】
1. 接続方式: `nostrconnect://`（QR コード表示＋同一端末向けディープリンク起動）と `bunker://` URI 貼り付けの両方に対応する。
2. リレー設計:
   - デフォルト NIP-46 リレーは複数（2〜4 本、`wss://` のみ）で冗長化し、UI からユーザーが追加・編集・初期値リセットできるようにする。
   - `nostrconnect://` 接続確立直後に `switch_relays` を呼び、有効な `wss://` 配列が返ったら購読・送信先を切り替えてセッションに永続化する（未対応や `"null"` の場合は既存リレーを維持）。
3. 公開鍵の確定:
   - `remotePubkey`（通信先サイナー鍵）と `userPubkey`（ユーザー公開鍵）を明確に分離し、接続後に必ず `get_public_key` で `userPubkey` を確定する。
4. `nostrconnect://` URI とセキュリティ:
   - `relay`（1 つ以上）とランダム生成した `secret` を必ず含める。
   - `name`, `url`, `perms` のトップレベルパラメータと、後方互換の `metadata` JSON を併記する。
   - 初回応答で `message.result === secret` を必ず検証する。
5. 暗号化と RPC:
   - 送信は NIP-44 を優先し、利用不可時は NIP-04 にフォールバックする。
   - 受信復号は `content.includes('?iv=')` で NIP-04 / NIP-44 を自動判別する。
   - `kind:24133` の購読 `REQ` には `since: Math.floor(Date.now() / 1000) - 60` のマージンを入れる。
   - `perms` に必要なメソッドを明示し、タイムアウトは十分長め（RPC 60 秒・接続待ち 120 秒目安）、承認待ちの一時的な `"no permission"` で即座に pending を破棄しない。
6. 復帰・再接続・切断:
   - `visibilitychange` / `focus` / `pageshow` で WebSocket の死活（`readyState === OPEN`）を確認し、切断時は購読を張り直す。
   - リロード復元時は `connect` を再送してセッションを再確立する（サイナーがバックグラウンドで一時無応答でも即ログアウトしない）。
   - ログアウト／アカウント削除時はローカルの購読・Client Key・セッション情報を確実に破棄する（`disconnect` 未対応サイナーでもエラーにしない）。
   - 可能であれば Client Key 保存時に WebAuthn PRF 等での暗号化保護を選択できるようにする。

【禁止事項】
- `wss://relay.nsec.app`、`wss://nostr.vulpem.com`、`wss://relay.nostr.band`、`wss://strfry.iris.to`、`wss://relay.nostr.net` のような停止・不安定な旧サンプルリレーや、NIP-42 AUTH 必須リレー、レート制限で落ちやすい `wss://relay.damus.io` 等をデフォルトに入れないこと。
- `event.pubkey` や `bunker://` のホスト公開鍵をそのままユーザー公開鍵として扱わないこと。
- `bunker://` の `secret` が初回以降ローテーションされるサイナー（nokandro 等）で再接続に失敗する前提の設計にしないこと。

実装後、上記すべての要件に対するセルフチェック結果と、単体テストの実行結果を報告してください。
```

---

## 🔍 トラブルシューティング & FAQ

### Q. `Secret mismatch` や `invalid secret` と表示されて接続できない
- **原因**: nokandro の `bunker://` URI は、別の新規クライアントが接続成功した直後や Remove 後に `secret` が自動変更されます。
- **対処**: nokandro の Signer タブに表示されている最新の URI を **Copy URI**（または **Show QR**）で共有し直してください。すべての接続をやり直したい場合は **Reset Secret** を実行し、Bunker 再起動後に新しい URI を配布します。

### Q. 承認前や署名時に `Client not paired` などのエラーが返る
- **原因**: 別の端末や別サイナー（Clave / Amber 等）に同じ `nsec` が登録され、同じ NIP-46 リレーで待受していると、未ペアリングの別サイナーが横からエラー応答を返すことがあります。
- **対処**: `nokandro v0.34.0` 以降では **Separate NIP-46 transport key**（既定 ON）を有効にした状態で再ペアリングすると、端末固有の通信用公開鍵宛てに通信されるため他サイナーとの干渉を防げます（旧バージョンでペア済みの接続は一度切断・Remove して再接続してください）。あわせて、使っていない別サイナーを停止するのも有効です。

### Q. プロフィール更新・フォロー変更・ミュート／リレー更新がタイムアウトまたは `user rejected` になる
- **原因**: nokandro ではデフォルトで **Confirm sensitive kinds** が ON になっており、`kind: 0 / 3 / 10000 / 10002` の署名時にスマホ側での確認（60 秒タイムアウト）を待ちます。
- **対処**: スマホの通知バーに届いた **Sensitive NIP-46 sign request** 通知から **Approve**（または通知タップで詳細ダイアログを開いて承認）してください。信頼できるクライアントで毎回確認を省きたい場合は、確認ダイアログの **Always allow kind X for this client** にチェックを入れるか、Signer タブのクライアント詳細画面（Client details）から常時許可を ON にできます。

### Q. 接続や投稿の署名がタイムアウトする
- **原因**: スマホ側の省電力制御（Doze）で nokandro / Amber が停止しているか、中継リレーが不安定になっている可能性があります。
- **対処**:
  1. nokandro の Signer タブで **Exclude from battery optimization**（バッテリー最適化の除外）を有効にしてください。
  2. nokandro のステータスバッジをタップしてログを確認し、`Connected to relay` / `Subscribed (kind:24133)` になっているか確認してください。
  3. リレーが拒否・ダウンしている場合は、nokakoi の「NIP-46リレー設定」や nokandro の Bunker リレー／Switch relays を別の安定した `wss://` リレーに変更してください。

### Q. `nostrconnect://` を開いても「Invalid nostrconnect:// URI」や「nsec required」と出る
- **原因**: nokandro に `nsec` が未設定か、クライアント側が生成した URI に必須パラメータ（`relay` と `secret`）が含まれていません。
- **対処**: nokandro の Main タブで `nsec` を設定してください。他クライアントで必須パラメータが欠けている場合は、`bunker://` 方式での接続をお試しください。

### Q. `permission denied` と表示されて署名や DM 復号ができない
- **原因**: 初回接続時に宣言した `perms` に含まれていないメソッドや `kind` を要求しています。
- **対処**: 一度ログアウト（またはサイナー側で該当クライアントを Remove）し、必要な権限を含む形で再ペアリングしてください。

### Q. nokandro のクライアント一覧に同じアプリがたくさん並んでいる
- **原因**: ブラウザのデータ削除やシークレットモードで接続するたびに、新しい通信鍵が発行されて別クライアントとして登録されます。
- **対処**: nokandro の一覧は直近の利用日時順で整列されるため、`Never active` や古い日時のエントリを **Remove** で削除して整理できます。

---

## 📚 関連ドキュメント

- [🌐 NIP-46 連携ガイド（HTML 公開版）](https://nokakoi.com/docs/nip46-guide.html)
- [🔒 ログイン方法完全ガイド](https://nokakoi.com/docs/login-guide.html)
- [🔑 パスキー認証ガイド](https://nokakoi.com/docs/passkey-guide.html)
- [📱 スマホ操作・トラブルガイド](https://nokakoi.com/docs/mobile-guide.html)
- [nokandro NIP-46 Bunker / Remote Signer 詳細ガイド（GitHub）](https://github.com/betonetojp/nokandro/blob/master/BUNKER.md)
- [nokakoi ログイン方式・技術仕様（GitHub）](LOGIN_METHODS.md)
- [nokakoi セキュリティ・脅威モデル（GitHub）](SECURITY.md)
