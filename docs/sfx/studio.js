/* nokakoi sfx studio — shared by the spec page and the studio-only page.
   Pack studio (kind:30078 d="sfx-pack/...") + song player/studio (d="sfx-song/...").
   Bilingual (ja/en), light/dark themes, relays importable from kind:10002. */
(function () {
  'use strict';

  /* ================= i18n ================= */
  var STR = {
    ja: {
      preset: 'プリセット:', len: '長さ:', durS: '短 0.045', durM: '中 0.09', durL: '長 0.18', rest: '休符を追加',
      play: '▶ 再生', stop: '⏹ 停止', undo: '1つ消す', clear: 'クリア',
      assignTo: '割り当てる音:', assign: 'この楽譜をパックに追加',
      packName: '登録名:', packTitle: '表示名:', packTitlePh: 'かわいいパック（任意・日本語OK）',
      nameRulePack: '識別子 sfx-pack/登録名 として公開されます。使える文字は半角英数字と - _ のみ（大文字は小文字になります）',
      nameRuleSong: '識別子 sfx-song/登録名 として公開されます。使える文字は半角英数字と - _ のみ（大文字は小文字になります）',
      wave: '波形:', volume: '音量:',
      waveSquare: 'square（矩形波）', waveTriangle: 'triangle（三角波）', waveSine: 'sine（正弦波）', waveSaw: 'sawtooth（のこぎり波）', waveNoise: 'noise（ノイズ）',
      copyPack: 'パック JSON をコピー', copySong: '曲 JSON をコピー', copyFailed: 'コピーできませんでした',
      pasteLabel: 'JSON から読み込む（パックの content、またはイベント JSON 丸ごとでも可）:',
      jsonImport: 'JSON から読み込む',
      jsonImportLabel: 'パック／曲の content、またはイベント JSON 丸ごとでも可。内容で判定してタブを切り替えます:',
      jsonForkLabel: 'フォーク元 naddr（曲のフォーク時・任意）:',
      jsonUnknown: 'パック（sounds）としても曲（tracks）としても読み取れませんでした',
      pasteLoad: '貼り付けた JSON を読み込む',
      nip07: 'NIP-07 で公開', connect: 'NIP-07 で接続', notConnected: '未接続',
      pubTo: '公開先:', publish: '署名して公開',
      relayImport: 'kind:10002 からリレーを読み込む', relayReset: 'デフォルトに戻す', relayResetDone: 'デフォルトのリレーに戻しました', relayImportNeed: '先に NIP-07 で接続してください',
      relayImported: ' 件のリレーを読み込みました（読み {r} / 書き {w}）', relayNotFound: 'kind:10002 が見つかりませんでした（既定のリレーを使います）',
      relayListLabel: 'リレー:', relayRead: '読', relayWrite: '書', relayAdd: '追加', relayAddPlaceholder: 'wss://…', relayInvalid: 'wss:// で始まるリレーURLを入力してください', relayRemove: 'このリレーを外す',
      cautionTitle: '公開する前に',
      caution: '他人の曲のメロディをそのまま再現したパックや曲を公開すると、作曲者など権利者の著作権を侵害する可能性があります。公開は自己責任で行ってください。カバーを作る場合は短いフレーズに留める、原曲をクレジットするなど、権利者への配慮をお願いします。効果音の音色を寄せることは一般に問題になりにくいとされますが、個別の判断はできません。',
      search: 'パックを検索', searching: '検索中…', notFound: 'パックが見つかりませんでした',
      foundN: '{n} 件のパックが見つかりました', listen: '試聴:', mine: '（自分）', by: 'by ',
      filterPh: 'タイトル・作者で絞り込み', allAuthors: 'すべての作者', showMore: 'もっと見る（残り {n} 件）', showingN: '{n} / {total} 件を表示中',
      findSongsBy: 'この人の曲を探す', findPacksBy: 'この人のパックを探す', clearFilter: '条件をクリア',
      copyJson: 'JSON をコピー', copied: 'コピーしました', share: '共有', copyNaddr: 'naddr をコピー', naddrCopied: 'naddr をコピーしました',
      singleNote: '共有リンクで開いています（この1件だけ表示中）', viewAll: 'ギャラリー全体を見る', singleNotFound: '共有された作品が見つかりませんでした。通常の一覧を表示します', loadEditor: 'エディタに読み込む', del: '削除', openStudio: 'スタジオで開く',
      badFormat: '形式が読み取れませんでした', previewBtn: '▶ 試聴', editSound: '編集', editLoaded: '「{t}」を楽譜に読み込みました',
      emptyMelody: '音符ボタンを押すと、ここに楽譜が並びます（チップを押すと削除）',
      packEmpty: 'パックはまだ空です。楽譜を作って「この楽譜をパックに追加」を押してください。',
      restName: '休符', notesUnit: '音',
      addedTo: '「{t}」に追加しました（{n}音）', melodyEmpty: '楽譜が空です',
      jsonEmpty: 'JSON が空です', jsonBad: 'JSON として読み取れませんでした',
      contentBad: 'イベントの content が JSON ではありませんでした',
      packBad: 'パックとして読み取れませんでした（sounds が空か形式違い）',
      loadedPack: 'パック「{n}」をエディタに読み込みました', packCopied: 'パック JSON をコピーしました', songCopied: '曲 JSON をコピーしました',
      noSigner: '署名者拡張（NIP-07）が見つかりません。nos2x や Alby などを有効にしてください',
      connected: '接続中: ', connectDenied: '接続が拒否されました',
      packEmptyPub: 'パックが空です', pickRelay: '公開先リレーを選んでください',
      signing: '署名を待っています…（拡張の確認ダイアログを見てください）', publishing: '公開中…',
      signCanceled: '署名がキャンセルされました',
      nameRequired: '名前を入力してください', checkExisting: '既存の公開を確認中…',
      pubNeedConnect: 'NIP-07 で接続すると公開できます', pubNeedPackName: '登録名が未入力です',
      pubNeedSongName: '登録名が未入力です', pubNeedSounds: '音が入っていません',
      pubNeedSlug: '名前には半角英数字を使ってください',
      overwriteWarn: '「{d}」は既に公開されています。上書きしますか？', pubCanceled: '公開をキャンセルしました',
      delConfirm: 'パック「{n}」を削除します。\n削除リクエスト（kind:5）と空パックでの上書きを全リレーに送信します。\n非対応リレーや保存済みのコピーには残る場合があります。よろしいですか？',
      delNeedConnect: '先に「NIP-07 で接続」してください', deleting: '削除中…', delSent: '削除を送信しました（再検索で確認）',
      delFail: '署名がキャンセルされたか、失敗しました',
      mmlLabel: 'MML を貼り付け:', mmlLoad: 'MML から変換して読み込む', mmlBad: 'MML を解釈できませんでした',
      mmlDone: 'MML から変換しました（{t} トラック・{n} 音）', mmlDropped: '4 トラックを超えた分は省略しました',
      songName: '登録名:', songTitlePh: 'テストドライブ（任意・日本語OK）',
      songBad: '曲として読み取れませんでした（tracks が空か形式違い）',
      songLoaded: '曲「{n}」を読み込みました（{t}トラック / {b}拍 / 約{s}秒）',
      songPublish: '署名して公開', songEmptyPub: '曲が読み込まれていません',
      tempo: 'テンポ:', loop: '全体ループ', collab: 'トラックを足してよい', galleryLoop: 'ループ', mute: 'ミュート',
      forkLabel: 'フォーク', forkMissingLabel: 'フォーク（欠けあり）', forkThis: 'フォークする',
      forkFromLabel: 'フォーク元:', forkNaddrPh: 'naddr1… / nostr:naddr1…', forkLoadBtn: 'フォーク元を設定',
      forkNaddrEmpty: 'フォーク元の naddr を入力してください',
      forkNaddrBad: '曲（sfx-song/）の naddr として読み取れませんでした',
      forkModeNote: 'フォーク作成中: 「{n}」にトラックを重ねます（BPM {bpm} は大元の値で固定）。編集するのは足すトラックだけです',
      forkEditNote: 'フォーク編集中: 「{n}」のフォーク（BPM {bpm} は大元の値で固定）。このまま公開するとフォークとして更新されます',
      forkActiveNote: 'フォーク中: 「{n}」に重ねます（BPM {bpm} 固定）。このまま編集や JSON・MML 読み込みができます',
      forkBpmAdjusted: '（BPM を {from} → {to} に合わせました）',
      forkLoading: '大元の曲を読み込んでいます…', forkNotFound: '大元の曲が見つかりませんでした',
      forkNotCollab: 'この曲はトラックを足してよい（collab）になっていないので、フォークできません',
      forkNeedTrack: '足すトラックに音がありません', forkSameName: '大元や親と同じ登録名にはできません（別の名前を付けてください）',
      forkReady: 'フォークの準備ができました。足すトラックを作って公開してください', forkExit: 'フォーク作成をやめる',
      forkMuteLabel: 'フォーク元のミュート:',
      forkModeRoot: '原曲', forkModeAll: 'セッション', forkModeAllMulti: 'ぜんぶセッション',
      forkModeAdded: '追加トラック', forkModeUpTo: '{n}段目まで', forkModeRootMulti: '1段目（原曲）',
      forkLayerOf: '{n}段目',
      forkMissingAncestor: '一部のフォーク元が見つかりません',
      songSearch: '曲を検索', songNotFound: '曲が見つかりませんでした', songFoundN: '{n} 件の曲が見つかりました',
      loadPlayer: 'プレイヤーに読み込む', songMeta: 'BPM {bpm} / {t}トラック / 約{s}秒',
      delSongConfirm: '曲「{n}」を削除します。\n削除リクエスト（kind:5）と空の曲での上書きを全リレーに送信します。\n非対応リレーや保存済みのコピーには残る場合があります。よろしいですか？',
      trackN: 'トラック{n}',
      editorTitle: '曲エディタ', trackLabel: 'トラック:', newSong: '新規作成', bpmLabel: 'BPM:', lenBeats: '長さ（拍）:', rollTitle: 'ピアノロール', rollHint: 'ドラッグで移動・右端で長さ変更、空きをドラッグで範囲選択（中をドラッグでまとめて移動）、ルーラーでループ範囲（中をドラッグで移動）、左の鍵盤クリックで末尾に音符を追加、Esc で選択クリア、Ctrl+Z で元に戻す',
      helperTitle: '編集補助', helperToggle: '編集補助', helperToggleTitle: '編集補助 (H)', helperHelp: 'ショートカット', rangeLoop: '範囲ループ', rangeFrom: '開始小節:', rangeTo: '終了小節:', helperHint: 'スペース:\u00a0再生/停止　H:\u00a0編集補助切替\nL:\u00a0全体ループ　R:\u00a0範囲ループ\n1-4:\u00a0トラック選択　M:\u00a0ミュート切替',
      rollUndo: '元に戻す', rollCopy: 'コピー', rollPaste: '貼り付け', rollClearSel: '選択をクリア',
      rollZoom: '小節の幅:', rollShiftLeft: '← 1拍ずらす', rollShiftRight: '1拍ずらす →',
      rollAddBar: '＋ 空の小節を追加', rollInsertBar: '空の小節を挿入', rollRemoveBar: '末尾の小節を消す', rollDeleteBars: '選択した小節を削除',
      rollOneBar: '1小節表示', rollShowForkBase: 'フォーク元を表示', rollForkTag: '元', rollBarPrev: '← 前', rollBarNext: '次 →', rollBarLabel: '{n}/{total} 小節',
      rollMoreOps: 'その他の操作', songMmlImport: 'MML読み込み・曲JSON', openJsonImport: '曲 JSON を貼り付けて読み込む', rollFloatBar: '編集ツールバー', rollRest: '休符',
      octLabel: 'オクターブ:', accLabel: '半音:', sharpBtn: '♯ 上げる', flatBtn: '♭ 下げる', accHint: '押してからドレミを打つと、その1音だけ半音上がる／下がる',
      addTrack: '＋ トラック追加', delTrack: 'このトラックを削除', clearTrack: 'トラックをクリア',
                  editingScore: '楽譜（編集中）', packContentComment: 'サウンドパックの content', songContentComment: '曲の content',
      draftAuto: '進捗はこのブラウザに自動保存されます', draftSaved: '進捗を保存しました（{time}）', draftRestored: '保存した進捗を復元しました（{time}）', draftClear: '保存した進捗を消す', draftCleared: '保存した進捗を消しました',
      bgMode: 'かんたん作曲', bgDesc: 'コード進行を選ぶとベース・ノイズ・アルペジオが自動で入ります。色の付いた行にメロディを置くだけで曲になります。',
      bgTitlePh: 'はじめての曲（任意・日本語OK）', bgKey: 'キー:', bgProg: 'コード進行:',
      bgProg0: 'きらきら', bgProg1: 'どきどき', bgProg2: 'のんびり',
      bgProg3: 'ゆらゆら', bgProg4: 'しっとり',
      bgDice: '🎲 ベースとノイズを振り直す', bgSnapLabel: '置ける音:', bgSnapChord: 'コード', bgSnapPenta: 'ペンタ', bgSnapFree: '自由',
      bgUndo: 'やり直し', bgClearMelody: '編集中のメロディを消す',
      bgEditTrack: '編集:', bgMelody1: 'メロディ1', bgMelody2: 'メロディ2',
      bgHint: 'メロディ1・2ボタンで編集中のトラックを切り替えられます。クリックで音符を置く・消す、ドラッグで移動、右端で長さ変更。濃い色の行がその場所のコードの音、薄い色の行はスケールの音（外れにくい音）です',
      bgLoopNote: '16拍ループ再生', bgGraduate: '通常モードで開く', bgGraduateHint: '小節のコピペや公開は通常モードでできます',
      openBeginner: 'かんたん作曲で開く',
      bgLoaded: '「{n}」をかんたん作曲で開きました',
      bgLoadedOther: '「{n}」をかんたん作曲で開きました（他の人の曲・登録名は引き継ぎません）'
    },
    en: {
      preset: 'Presets:', len: 'Length:', durS: 'Short 0.045', durM: 'Mid 0.09', durL: 'Long 0.18', rest: 'Add rest',
      play: '▶ Play', stop: '⏹ Stop', undo: 'Undo', clear: 'Clear',
      assignTo: 'Assign to:', assign: 'Add this score to the pack',
      packName: 'Registered name:', packTitle: 'Title:', packTitlePh: 'My cute pack (optional)',
      nameRulePack: 'Published under the identifier sfx-pack/<name>. ASCII letters and digits plus - and _ only (uppercase becomes lowercase)',
      nameRuleSong: 'Published under the identifier sfx-song/<name>. ASCII letters and digits plus - and _ only (uppercase becomes lowercase)',
      wave: 'Wave:', volume: 'Volume:',
      waveSquare: 'square', waveTriangle: 'triangle', waveSine: 'sine', waveSaw: 'sawtooth', waveNoise: 'noise',
      copyPack: 'Copy pack JSON', copySong: 'Copy song JSON', copyFailed: 'Could not copy',
      pasteLabel: 'Load from JSON (pack content, or a whole event JSON):',
      jsonImport: 'Load from JSON',
      jsonImportLabel: 'Pack or song content, or a whole event JSON. The type is detected and the tab switches to match:',
      jsonForkLabel: 'Fork source naddr (optional, for song forks):',
      jsonUnknown: 'Could not read this as a pack (sounds) or a song (tracks)',
      pasteLoad: 'Load pasted JSON',
      nip07: 'Publish with NIP-07', connect: 'Connect with NIP-07', notConnected: 'Not connected',
      pubTo: 'Publish to:', publish: 'Sign & publish',
      relayImport: 'Import relays from kind:10002', relayReset: 'Reset to defaults', relayResetDone: 'Relays reset to defaults', relayImportNeed: 'Connect with NIP-07 first',
      relayImported: ' relays imported (read {r} / write {w})', relayNotFound: 'No kind:10002 found (using default relays)',
      relayListLabel: 'Relays:', relayRead: 'R', relayWrite: 'W', relayAdd: 'Add', relayAddPlaceholder: 'wss://…', relayInvalid: 'Enter a relay URL starting with wss://', relayRemove: 'Remove this relay',
      cautionTitle: 'Before you publish',
      caution: 'Publishing a pack or song that reproduces someone else\'s melody as-is may infringe the composer\'s or rights holder\'s copyright. You publish at your own responsibility. If you make a cover, keep it to a short phrase and credit the original. Imitating the timbre of sound effects is generally considered less problematic, but no guarantee can be made for individual cases.',
      search: 'Search packs', searching: 'Searching…', notFound: 'No packs found',
      foundN: '{n} packs found', listen: 'Listen:', mine: ' (you)', by: 'by ',
      filterPh: 'Filter by title or author', allAuthors: 'All authors', showMore: 'Show more ({n} left)', showingN: 'Showing {n} / {total}',
      findSongsBy: 'More songs by this author', findPacksBy: 'More packs by this author', clearFilter: 'Clear filters',
      copyJson: 'Copy JSON', copied: 'Copied', share: 'Share', copyNaddr: 'Copy naddr', naddrCopied: 'naddr copied',
      singleNote: 'Opened from a share link (showing just this one)', viewAll: 'View the whole gallery', singleNotFound: 'The shared item was not found — showing the full list', loadEditor: 'Load into editor', del: 'Delete', openStudio: 'Open in studio',
      badFormat: 'Could not parse this pack', previewBtn: '▶ Play', editSound: 'Edit', editLoaded: 'Loaded "{t}" into the score',
      emptyMelody: 'Press note buttons and the score builds up here (click a chip to remove it)',
      packEmpty: 'The pack is still empty. Make a score and press "Add this score to the pack".',
      restName: 'rest', notesUnit: ' notes',
      addedTo: 'Added to "{t}" ({n} notes)', melodyEmpty: 'The score is empty',
      jsonEmpty: 'JSON is empty', jsonBad: 'Could not parse as JSON',
      contentBad: 'The event content was not JSON',
      packBad: 'Could not read as a pack (empty sounds or wrong format)',
      loadedPack: 'Loaded pack "{n}" into the editor', packCopied: 'Pack JSON copied', songCopied: 'Song JSON copied',
      noSigner: 'No NIP-07 signer extension found. Enable nos2x, Alby, etc.',
      connected: 'Connected: ', connectDenied: 'Connection was rejected',
      packEmptyPub: 'The pack is empty', pickRelay: 'Choose at least one relay',
      signing: 'Waiting for signature… (check the extension dialog)', publishing: 'Publishing…',
      signCanceled: 'Signing was canceled',
      nameRequired: 'Please enter a name', checkExisting: 'Checking for an existing publication…',
      pubNeedConnect: 'Connect with NIP-07 to publish', pubNeedPackName: 'Registered name is empty',
      pubNeedSongName: 'Registered name is empty', pubNeedSounds: 'No sounds yet',
      pubNeedSlug: 'Use ASCII letters and digits for the name',
      overwriteWarn: '"{d}" is already published. Overwrite it?', pubCanceled: 'Publishing canceled',
      delConfirm: 'Delete pack "{n}"?\nA deletion request (kind:5) and an empty-pack overwrite will be sent to all relays.\nCopies on non-supporting relays or saved elsewhere may remain. Continue?',
      delNeedConnect: 'Connect with NIP-07 first', deleting: 'Deleting…', delSent: 'Deletion sent (search again to confirm)',
      delFail: 'Signing was canceled or failed',
      mmlLabel: 'Paste MML:', mmlLoad: 'Convert from MML and load', mmlBad: 'Could not parse that MML',
      mmlDone: 'Converted from MML ({t} tracks, {n} notes)', mmlDropped: 'Tracks beyond 4 were dropped',
      songName: 'Registered name:', songTitlePh: 'Test Drive (optional)',
      songBad: 'Could not read as a song (empty tracks or wrong format)',
      songLoaded: 'Loaded "{n}" ({t} tracks / {b} beats / ~{s}s)',
      songPublish: 'Sign & publish', songEmptyPub: 'No song loaded',
      tempo: 'Tempo:', loop: 'Loop all', collab: 'Allow added tracks', galleryLoop: 'Loop', mute: 'Mute',
      forkLabel: 'Fork', forkMissingLabel: 'Fork (incomplete)', forkThis: 'Fork this',
      forkFromLabel: 'Fork from:', forkNaddrPh: 'naddr1… / nostr:naddr1…', forkLoadBtn: 'Set fork source',
      forkNaddrEmpty: 'Enter the source song naddr',
      forkNaddrBad: 'Could not read as a song (sfx-song/) naddr',
      forkModeNote: 'Forking "{n}": add tracks on top (BPM {bpm} fixed to the root). You edit only the added tracks',
      forkEditNote: 'Editing fork of "{n}" (BPM {bpm} fixed to the root). Publishing keeps the fork link',
      forkActiveNote: 'Forking "{n}" (BPM {bpm} fixed). Edit tracks here or load JSON/MML for the added tracks',
      forkBpmAdjusted: ' (BPM adjusted {from} → {to})',
      forkLoading: 'Loading the original song…', forkNotFound: 'The original song was not found',
      forkNotCollab: 'This song does not allow added tracks (collab), so it cannot be forked',
      forkNeedTrack: 'The added tracks have no notes', forkSameName: 'Use a different registered name from the original and parent',
      forkReady: 'Fork ready. Compose the added tracks and publish', forkExit: 'Cancel fork',
      forkMuteLabel: 'Fork source mute:',
      forkModeRoot: 'Original', forkModeAll: 'Session', forkModeAllMulti: 'All session',
      forkModeAdded: 'Added tracks', forkModeUpTo: 'Up to #{n}', forkModeRootMulti: '#1 (original)',
      forkLayerOf: 'Layer #{n}',
      forkMissingAncestor: 'Some fork ancestors were not found',
      songSearch: 'Search songs', songNotFound: 'No songs found', songFoundN: '{n} songs found',
      loadPlayer: 'Load into player', songMeta: 'BPM {bpm} / {t} tracks / ~{s}s',
      delSongConfirm: 'Delete song "{n}"?\nA deletion request (kind:5) and an empty-song overwrite will be sent to all relays.\nCopies on non-supporting relays or saved elsewhere may remain. Continue?',
      trackN: 'Track {n}',
      editorTitle: 'Song editor', trackLabel: 'Track:', newSong: 'New song', bpmLabel: 'BPM:', lenBeats: 'Length (beats):', rollTitle: 'Piano roll', rollHint: 'Drag notes to move, right edge to resize; drag empty space to select (drag inside to move together); ruler sets loop range (drag inside to move); click the left keys to append a note at the end; Esc clears selection; Ctrl+Z undo',
      helperTitle: 'Helper', helperToggle: 'Helper', helperToggleTitle: 'Helper (H)', helperHelp: 'Shortcuts', rangeLoop: 'Range loop', rangeFrom: 'From bar:', rangeTo: 'To bar:', helperHint: 'Space:\u00a0play/stop · H:\u00a0toggle helper\nL:\u00a0loop all · R:\u00a0range loop\n1-4:\u00a0select track · M:\u00a0toggle mute',
      rollUndo: 'Undo', rollCopy: 'Copy', rollPaste: 'Paste', rollClearSel: 'Clear selection',
      rollZoom: 'Bar width:', rollShiftLeft: '← Shift 1 beat', rollShiftRight: 'Shift 1 beat →',
      rollAddBar: '+ Add empty bar', rollInsertBar: 'Insert empty bar', rollRemoveBar: 'Remove last bar', rollDeleteBars: 'Delete selected bars',
      rollOneBar: 'One bar', rollShowForkBase: 'Show fork source', rollForkTag: 'B', rollBarPrev: '← Prev', rollBarNext: 'Next →', rollBarLabel: 'Bar {n}/{total}',
      rollMoreOps: 'More operations', songMmlImport: 'MML import / Song JSON', openJsonImport: 'Paste & load song JSON', rollFloatBar: 'Editing toolbar', rollRest: 'Rest',
      octLabel: 'Octave:', accLabel: 'Semitone:', sharpBtn: '♯ Raise', flatBtn: '♭ Lower', accHint: 'Arm one, then tap a note: that single note shifts by a semitone',
      addTrack: '+ Add track', delTrack: 'Delete this track', clearTrack: 'Clear track',
                  editingScore: 'Score (editing)', packContentComment: 'Sound pack content', songContentComment: 'Song content',
      draftAuto: 'Progress is auto-saved in this browser', draftSaved: 'Progress saved ({time})', draftRestored: 'Restored saved progress ({time})', draftClear: 'Clear saved progress', draftCleared: 'Saved progress cleared',
      bgMode: 'Easy compose', bgDesc: 'Pick a chord progression and the bass, noise and arpeggio fill in automatically. Just place melody notes on the colored rows.',
      bgTitlePh: 'My first song (optional)', bgKey: 'Key:', bgProg: 'Chords:',
      bgProg0: 'Twinkle', bgProg1: 'Excited', bgProg2: 'Easygoing',
      bgProg3: 'Swaying', bgProg4: 'Mellow',
      bgDice: '🎲 Re-roll bass & noise', bgSnapLabel: 'Notes:', bgSnapChord: 'Chord', bgSnapPenta: 'Penta', bgSnapFree: 'Free',
      bgUndo: 'Undo', bgClearMelody: 'Clear current melody',
      bgEditTrack: 'Edit:', bgMelody1: 'Melody 1', bgMelody2: 'Melody 2',
      bgHint: 'Use the Melody 1/2 buttons to switch the track you are editing. Click to place/remove notes, drag to move, right edge to resize. Darker rows are the chord tones at that spot; lighter rows are scale tones (safe notes)',
      bgLoopNote: '16-beat loop', bgGraduate: 'Open in normal mode', bgGraduateHint: 'Bar copy/paste and publishing live in normal mode',
      openBeginner: 'Open in Easy compose',
      bgLoaded: 'Loaded "{n}" in Easy compose',
      bgLoadedOther: 'Loaded "{n}" in Easy compose (another author — registered name cleared)'
    }
  };
  var lang = 'ja';
  try {
    lang = localStorage.getItem('sfx-lang') || ((navigator.language || 'ja').indexOf('ja') === 0 ? 'ja' : 'en');
    if (!STR[lang]) lang = 'ja';
  } catch (e) {}
  function t(key, params) {
    var s = (STR[lang] && STR[lang][key]) || STR.ja[key] || key;
    if (params) Object.keys(params).forEach(function (k) { s = s.replace('{' + k + '}', String(params[k])); });
    return s;
  }
  function applyI18n() {
    document.querySelectorAll('[data-i18n]').forEach(function (el) { el.textContent = t(el.getAttribute('data-i18n')); });
    document.querySelectorAll('[data-i18n-ph]').forEach(function (el) { el.setAttribute('placeholder', t(el.getAttribute('data-i18n-ph'))); });
    document.querySelectorAll('[data-i18n-title]').forEach(function (el) { el.setAttribute('title', t(el.getAttribute('data-i18n-title'))); });
    document.querySelectorAll('[data-i18n-aria]').forEach(function (el) { el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria'))); });
    document.documentElement.lang = lang;
    if (typeof forkBase !== 'undefined' && forkBase && typeof updateForkStatusBanner === 'function') {
      updateForkStatusBanner();
    }
  }

  /* ================= theme ================= */
  var theme = 'dark';
  try {
    theme = localStorage.getItem('sfx-theme') ||
      (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  } catch (e) {}
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', theme);
    var b = document.getElementById('themeToggle');
    if (b) b.textContent = theme === 'dark' ? '☀ Light' : '🌙 Dark';
    var l = document.getElementById('langToggle');
    if (l) l.textContent = lang === 'ja' ? 'EN' : '日本語';
  }

  /* ================= shared state ================= */
  var NOTES = [
    ['ド','C4',261.63],['レ','D4',293.66],['ミ','E4',329.63],['ファ','F4',349.23],['ソ','G4',392.00],['ラ','A4',440.00],['シ','B4',493.88],
    ['ド','C5',523.25],['レ','D5',587.33],['ミ','E5',659.25],['ファ','F5',698.46],['ソ','G5',783.99],['ラ','A5',880.00],['シ','B5',987.77],
    ['ド','C6',1046.50],['レ','D6',1174.66],['ミ','E6',1318.51],['ファ','F6',1396.91],['ソ','G6',1567.98]
  ];
  var KEY_SEMIS = [0, 2, 4, 5, 7, 9, 11, 12];
  var KEY_DOREMI = ['ド', 'レ', 'ミ', 'ファ', 'ソ', 'ラ', 'シ', 'ド'];
  var KEY_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C'];
  function keyFreq(oct, semi) { return Math.round(midiToFreq((oct + 1) * 12 + semi) * 100) / 100; }
  var PRESETS = {
    publish: [[523.25,0.045],[659.25,0.045],[783.99,0.09]],
    zap: [[987.77,0.07],[1318.51,0.32]],
    notify: [[1318.51,0.05],[1567.98,0.09]],
    error: [[233.08,0.09],[155.56,0.16]]
  };
  var SOUND_LABELS = { tab:'タブ切替', select:'選択', selectDown:'選択・下', selectUp:'選択・上', press:'押下', publish:'投稿', react:'リアクション', zap:'Zap', notify:'通知', error:'エラー', toggle:'トグル' };
  var DEFAULT_RELAYS = ['wss://relay-jp.nostr.wirednet.jp','wss://yabu.me','wss://relay.coinos.io','wss://relay.primal.net'];
  var readRelays = DEFAULT_RELAYS.slice();
  var writeRelays = DEFAULT_RELAYS.slice();
  function normalizeRelayUrl(raw) {
    var u = String(raw || '').trim();
    if (!u) return '';
    if (!/^(wss?|https?):\/\//i.test(u)) u = 'wss://' + u;
    u = u.replace(/^https:\/\//i, 'wss://').replace(/^http:\/\//i, 'ws://');
    try {
      var parsed = new URL(u);
      if (parsed.protocol !== 'wss:' && parsed.protocol !== 'ws:') return '';
      if (!parsed.hostname || (parsed.hostname.indexOf('.') < 0 && parsed.hostname !== 'localhost')) return '';
      return (parsed.protocol + '//' + parsed.host + parsed.pathname).replace(/\/+$/, '');
    } catch (e) { return ''; }
  }
  function saveRelays() {
    try { localStorage.setItem('sfx-relays', JSON.stringify({ read: readRelays, write: writeRelays })); } catch (e) {}
  }
  (function loadSavedRelays() {
    try {
      var saved = JSON.parse(localStorage.getItem('sfx-relays') || 'null');
      if (!saved) return;
      var clean = function (list) {
        var out = [];
        (Array.isArray(list) ? list : []).forEach(function (u) {
          var n = normalizeRelayUrl(u);
          if (n && out.indexOf(n) < 0) out.push(n);
        });
        return out.slice(0, 12);
      };
      var r = clean(saved.read), w = clean(saved.write);
      if (r.length || w.length) {
        readRelays = r.length ? r : w.slice();
        writeRelays = w.length ? w : r.slice();
      }
    } catch (e) {}
  })();
  var myPubkey = null;
  var ctx = null;
  var noiseBuf = null;

  function $(id) { return document.getElementById(id); }
  function ac() {
    if (!ctx || ctx.state === 'closed') {
      var C = window.AudioContext || window.webkitAudioContext;
      ctx = new C();
      noiseBuf = null;
    }
    if (ctx.state !== 'running') {
      try {
        var p = ctx.resume();
        if (p && p.catch) p.catch(function () {});
      } catch (e) {}
    }
    return ctx;
  }
  function tone(freq, d, when, wave, vol, dest, onDone) {
    if (!freq) return null;
    var c = ac(), o = c.createOscillator(), g = c.createGain();
    o.type = wave || 'square';
    o.frequency.setValueAtTime(freq, when);
    g.gain.setValueAtTime(vol || 0.07, when);
    g.gain.linearRampToValueAtTime(0.0001, when + d);
    o.connect(g); g.connect(dest || c.destination);
    o.onended = function () {
      try { o.disconnect(); } catch (e) {}
      try { g.disconnect(); } catch (e) {}
      if (onDone) onDone(o);
    };
    o.start(when); o.stop(when + d);
    return o;
  }
  function getNoiseBuf() {
    var c = ac();
    if (!noiseBuf) {
      noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      var data = noiseBuf.getChannelData(0);
      for (var i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return noiseBuf;
  }
  function noiseHit(d, when, vol, dest, onDone) {
    var c = ac(), src = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
    var dur = Math.max(d, 0.03);
    src.buffer = getNoiseBuf();
    src.loop = true;
    f.type = 'lowpass'; f.frequency.value = 4000;
    g.gain.setValueAtTime(vol || 0.15, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(f); f.connect(g); g.connect(dest || c.destination);
    src.onended = function () {
      try { src.disconnect(); } catch (e) {}
      try { f.disconnect(); } catch (e) {}
      try { g.disconnect(); } catch (e) {}
      if (onDone) onDone(src);
    };
    src.start(when, Math.random() * 1.5); src.stop(when + dur + 0.02);
    return src;
  }
  function playSeq(seq, wave, vol) {
    var start = ac().currentTime + 0.02;
    seq.forEach(function (n) { tone(n[0], n[1], start, wave, vol); start += n[1]; });
  }
  function nameOf(f) {
    if (!f) return t('restName');
    for (var i = 0; i < NOTES.length; i++) if (Math.abs(NOTES[i][2] - f) < 0.6) return NOTES[i][0] + '<small>' + NOTES[i][1] + '</small>';
    var mN = Math.round(freqToMidi(f));
    if (mN >= 0 && mN <= 127 && Math.abs(midiToFreq(mN) - f) < 0.6) {
      var SEMI_SOL = ['ド', 'ド♯', 'レ', 'レ♯', 'ミ', 'ファ', 'ファ♯', 'ソ', 'ソ♯', 'ラ', 'ラ♯', 'シ'];
      var SEMI_NAME = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
      var pc = ((mN % 12) + 12) % 12;
      return SEMI_SOL[pc] + '<small>' + SEMI_NAME[pc] + (Math.floor(mN / 12) - 1) + '</small>';
    }
    return f.toFixed(1) + 'Hz';
  }
  var NOTE_SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function noteNameToFreq(name) {
    var m = /^([A-G])([#b]?)(-?\d)$/.exec(String(name).trim());
    if (!m) return NaN;
    var semi = NOTE_SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    var midi = (parseInt(m[3], 10) + 1) * 12 + semi;
    return 440 * Math.pow(2, (midi - 69) / 12);
  }
  function slugify(v) {
    return (v || '').toLowerCase().replace(/[^a-z0-9-_]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function copyTextWithStatus(text, st, successKey) {
    function done(ok) {
      if (!st) return;
      st.textContent = t(ok ? successKey : 'copyFailed');
      st.className = 'status ' + (ok ? 'ok' : 'err');
    }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      done(ok);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
    } else fallback();
  }

  /* ================= bech32 (npub) ================= */
  var BECH = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
  function convertBits(data, from, to, pad) {
    var acc = 0, bits = 0, ret = [], maxv = (1 << to) - 1;
    for (var i = 0; i < data.length; i++) {
      acc = (acc << from) | data[i];
      bits += from;
      while (bits >= to) { bits -= to; ret.push((acc >> bits) & maxv); }
    }
    if (pad && bits) ret.push((acc << (to - bits)) & maxv);
    return ret;
  }
  function bech32Encode(hrp, words) {
    var vals = [];
    for (var j = 0; j < hrp.length; j++) vals.push(hrp.charCodeAt(j) >> 5);
    vals.push(0);
    for (var k = 0; k < hrp.length; k++) vals.push(hrp.charCodeAt(k) & 31);
    vals = vals.concat(words).concat([0, 0, 0, 0, 0, 0]);
    var polymod = 1;
    vals.forEach(function (v) {
      var b = polymod >> 25;
      polymod = ((polymod & 0x1ffffff) << 5) ^ v;
      if (b & 1) polymod ^= 0x3b6a57b2;
      if (b & 2) polymod ^= 0x26508e6d;
      if (b & 4) polymod ^= 0x1ea119fa;
      if (b & 8) polymod ^= 0x3d4233dd;
      if (b & 16) polymod ^= 0x2a1462b3;
    });
    polymod ^= 1;
    var out = hrp + '1';
    words.forEach(function (w) { out += BECH[w]; });
    for (var m = 0; m < 6; m++) out += BECH[(polymod >> (5 * (5 - m))) & 31];
    return out;
  }
  function hexToBytes(hex) {
    var bytes = [];
    for (var i = 0; i < hex.length; i += 2) bytes.push(parseInt(hex.substr(i, 2), 16));
    return bytes;
  }
  function npubOf(hex) {
    return bech32Encode('npub', convertBits(hexToBytes(hex), 8, 5, true));
  }
  function naddrOf(kind, pubkeyHex, identifier) {
    var idBytes = [];
    try { idBytes = Array.prototype.slice.call(new TextEncoder().encode(identifier)); }
    catch (e) { for (var i = 0; i < identifier.length; i++) idBytes.push(identifier.charCodeAt(i) & 255); }
    if (idBytes.length > 255) idBytes = idBytes.slice(0, 255);
    var tlv = [0, idBytes.length].concat(idBytes);
    // リレーヒント (TLV type 1): 取得に使っている readRelays から最大3つ。
    // ヒントなしだと作者リレーにしかない曲が解決できないことがある。
    var hints = [];
    (readRelays || []).forEach(function (u) {
      if (typeof u === 'string' && /^wss?:\/\//i.test(u) && hints.indexOf(u) < 0) hints.push(u);
    });
    hints.slice(0, 3).forEach(function (u) {
      var rb = [];
      try { rb = Array.prototype.slice.call(new TextEncoder().encode(u)); }
      catch (e) { for (var j = 0; j < u.length; j++) rb.push(u.charCodeAt(j) & 255); }
      if (rb.length > 0 && rb.length <= 255) {
        tlv = tlv.concat([1, rb.length]).concat(rb);
      }
    });
    tlv = tlv.concat([2, 32]).concat(hexToBytes(pubkeyHex));
    tlv = tlv.concat([3, 4, (kind >>> 24) & 255, (kind >>> 16) & 255, (kind >>> 8) & 255, kind & 255]);
    return bech32Encode('naddr', convertBits(tlv, 8, 5, true));
  }
  function bech32Decode(str) {
    var pos = str.lastIndexOf('1');
    if (pos < 1) return null;
    var hrp = str.slice(0, pos);
    var data = [];
    for (var i = pos + 1; i < str.length; i++) {
      var v = BECH.indexOf(str.charAt(i));
      if (v < 0) return null;
      data.push(v);
    }
    if (data.length < 6) return null;
    var vals = [];
    for (var j = 0; j < hrp.length; j++) vals.push(hrp.charCodeAt(j) >> 5);
    vals.push(0);
    for (var k = 0; k < hrp.length; k++) vals.push(hrp.charCodeAt(k) & 31);
    vals = vals.concat(data);
    var polymod = 1;
    vals.forEach(function (v) {
      var b = polymod >> 25;
      polymod = ((polymod & 0x1ffffff) << 5) ^ v;
      if (b & 1) polymod ^= 0x3b6a57b2;
      if (b & 2) polymod ^= 0x26508e6d;
      if (b & 4) polymod ^= 0x1ea119fa;
      if (b & 8) polymod ^= 0x3d4233dd;
      if (b & 16) polymod ^= 0x2a1462b3;
    });
    if (polymod !== 1) return null;
    return { hrp: hrp, bytes: convertBits(data.slice(0, data.length - 6), 5, 8, false) };
  }
  function naddrDecode(str) {
    var clean = String(str || '').trim().replace(/^nostr:/i, '').trim();
    var dec = bech32Decode(clean);
    if (!dec || dec.hrp !== 'naddr') return null;
    var b = dec.bytes, i = 0, out = {};
    while (i + 2 <= b.length) {
      var t = b[i], len = b[i + 1];
      var val = b.slice(i + 2, i + 2 + len);
      if (val.length < len) break;
      if (t === 0) {
        try { out.identifier = new TextDecoder().decode(new Uint8Array(val)); }
        catch (e) { out.identifier = ''; val.forEach(function (c) { out.identifier += String.fromCharCode(c); }); }
      } else if (t === 1) {
        // リレーヒント。長さ32でもpubkeyではない
        var relay = '';
        try { relay = new TextDecoder().decode(new Uint8Array(val)); }
        catch (e) { val.forEach(function (c) { relay += String.fromCharCode(c); }); }
        if (/^wss:\/\//i.test(relay)) {
          var normRelay = normalizeRelayUrl(relay);
          if (normRelay) {
            out.relays = out.relays || [];
            if (out.relays.indexOf(normRelay) < 0 && out.relays.length < 5) {
              out.relays.push(normRelay);
            }
          }
        }
      } else if (t === 2 && len === 32) {
        out.pubkey = val.map(function (c) { return ('0' + c.toString(16)).slice(-2); }).join('');
      } else if ((t === 3 || t === 2) && len === 4) {
        out.kind = ((val[0] << 24) | (val[1] << 16) | (val[2] << 8) | val[3]) >>> 0;
      }
      i += 2 + len;
    }
    if (!out.identifier || !out.pubkey || out.kind == null) return null;
    return out;
  }
  function shortNpub(hex) {
    try { var n = npubOf(hex); return n.slice(0, 16) + '…'; } catch (e) { return hex.slice(0, 12) + '…'; }
  }
  function shortAuthorName(name, maxWidth) {
    var limit = maxWidth || 20;
    var s = String(name || '').replace(/\s+/g, ' ').trim();
    if (!s) return '';
    var units = [];
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      try {
        var seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
        var it = seg.segment(s)[Symbol.iterator]();
        var step;
        while (!(step = it.next()).done) units.push(step.value.segment);
      } catch (e) { units = []; }
    }
    if (!units.length) {
      for (var i = 0; i < s.length; i++) {
        var c0 = s.charCodeAt(i);
        if (c0 >= 0xD800 && c0 <= 0xDBFF && i + 1 < s.length) {
          units.push(s.slice(i, i + 2));
          i++;
        } else {
          units.push(s.charAt(i));
        }
      }
    }
    var out = '';
    var w = 0;
    for (var j = 0; j < units.length; j++) {
      var u = units[j];
      var code = u.charCodeAt(0);
      var cw = (u.length === 1 && code <= 0x7F) ? 1 : 2;
      if (w + cw > limit) return out + '…';
      out += u;
      w += cw;
    }
    return s;
  }

  /* ================= relays ================= */
  function queryRelay(url, filter, timeoutMs) {
    return new Promise(function (resolve) {
      var out = [], done = false, ws;
      try { ws = new WebSocket(url); } catch (e) { resolve(out); return; }
      var timer = setTimeout(finish, timeoutMs || 7000);
      function finish() {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { ws.close(); } catch (e) {}
        resolve(out);
      }
      ws.onopen = function () { ws.send(JSON.stringify(['REQ', 'q' + Math.random().toString(36).slice(2, 8), filter])); };
      ws.onmessage = function (m) {
        try {
          var msg = JSON.parse(m.data);
          if (msg[0] === 'EVENT') out.push(msg[2]);
          else if (msg[0] === 'EOSE') finish();
        } catch (e) {}
      };
      ws.onerror = finish;
    });
  }
  function queryRelays(urls, filter) {
    return Promise.all(urls.map(function (u) { return queryRelay(u, filter); })).then(function (rs) {
      var seen = {}, out = [];
      rs.forEach(function (r) { r.forEach(function (ev) {
        if (ev && ev.id && !seen[ev.id]) { seen[ev.id] = 1; out.push(ev); }
      }); });
      return out;
    });
  }
  // Discovery for the galleries: an unfiltered kind:30078 scan only reaches
  // the last hour or so of traffic (other apps publish 30078 constantly),
  // so items carrying the marker tag are also queried by '#t' directly and
  // merged in. The unfiltered scan still catches recent untagged items.
  // JP-NIPs JP-03: 曲は sfx-song が必須マーカー、nokakoi-sfx は互換。探すときは両方で引く
  var SFX_MARKER_TAGS = ['nokakoi-sfx', 'sfx-song'];
  function queryDiscoveryEvents(onPartial) {
    var seen = {}, acc = [];
    var doneCount = 0;
    function merge(evs, isFinal) {
      evs.forEach(function (ev) {
        if (ev && ev.id && !seen[ev.id]) { seen[ev.id] = 1; acc.push(ev); }
      });
      if (isFinal) doneCount++;
      if (onPartial) { try { onPartial(acc.slice(), doneCount === 2); } catch (e) {} }
    }
    queryRelaysProgressive(readRelays, { kinds: [30078], limit: 200 }, merge);
    queryRelaysProgressive(readRelays, { kinds: [30078], '#t': SFX_MARKER_TAGS, limit: 500 }, merge);
  }
  // Like queryRelays, but calls onPartial(mergedEvents, isFinal) every time
  // one relay finishes, so callers can render progressively instead of
  // waiting for the slowest relay (a dead relay costs its full timeout).
  function queryRelaysProgressive(urls, filter, onPartial) {
    var seen = {}, acc = [];
    var pending = urls.length;
    if (!pending) {
      if (onPartial) onPartial([], true);
      return Promise.resolve([]);
    }
    return new Promise(function (resolve) {
      urls.forEach(function (u) {
        queryRelay(u, filter).then(function (evs) {
          evs.forEach(function (ev) {
            if (ev && ev.id && !seen[ev.id]) { seen[ev.id] = 1; acc.push(ev); }
          });
          pending--;
          if (onPartial) { try { onPartial(acc.slice(), pending === 0); } catch (e) {} }
          if (pending === 0) resolve(acc);
        });
      });
    });
  }
  // Publishing under a name that already has an event overwrites it (kind:30078
  // is replaceable), so check first and ask. A failed check must not block.
  function confirmOverwrite(dTag, st) {
    st.textContent = t('checkExisting');
    st.className = 'status';
    return queryRelays(readRelays, { kinds: [30078], authors: [myPubkey], '#d': [dTag], limit: 1 }).then(function (evs) {
      if (!evs.length) return true;
      return window.confirm(t('overwriteWarn', { d: dTag }));
    }, function () { return true; });
  }
  function publishOne(url, ev) {
    return new Promise(function (resolve) {
      var ws;
      try { ws = new WebSocket(url); } catch (e) { resolve({ url: url, ok: false, msg: '接続エラー' }); return; }
      var done = false;
      var timer = setTimeout(function () { finish(false, 'タイムアウト'); }, 8000);
      function finish(ok, msg) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { ws.close(); } catch (e) {}
        resolve({ url: url, ok: ok, msg: msg });
      }
      ws.onopen = function () { ws.send(JSON.stringify(['EVENT', ev])); };
      ws.onmessage = function (m) {
        try {
          var msg = JSON.parse(m.data);
          if (msg[0] === 'OK' && msg[1] === ev.id) finish(msg[2] === true, msg[3] || '');
        } catch (e) {}
      };
      ws.onerror = function () { finish(false, '接続エラー'); };
    });
  }
  var manualCheckedRelays = {};
  function renderRelayChecks() {
    [['pubRelayList', 'pubRelay'], ['songPubRelayList', 'songPubRelay']].forEach(function (pair) {
      var box = $(pair[0]);
      if (!box) return;
      box.innerHTML = '';
      writeRelays.forEach(function (u) {
        var lbl = document.createElement('label');
        lbl.className = 'relaylbl';
        var cb = document.createElement('input');
        cb.type = 'checkbox'; cb.className = pair[1]; cb.value = u;
        if (DEFAULT_RELAYS.indexOf(u) >= 0 || writeRelays.length <= 4 || manualCheckedRelays[u]) cb.checked = true;
        lbl.appendChild(cb);
        lbl.appendChild(document.createTextNode(' ' + u.replace('wss://', '')));
        box.appendChild(lbl);
      });
    });
  }
  function renderPublishResult(st, rs) {
    var okCount = 0;
    st.textContent = '';
    rs.forEach(function (r, idx) {
      if (r.ok) okCount++;
      if (idx > 0) st.appendChild(document.createElement('br'));
      var line = (r.ok ? '✅ ' : '❌ ') + String(r.url || '').replace('wss://', '') + (r.msg ? ' — ' + r.msg : '');
      st.appendChild(document.createTextNode(line));
    });
    return okCount;
  }
  function checkedUrls(cls) {
    var urls = [];
    document.querySelectorAll('.' + cls).forEach(function (c) { if (c.checked) urls.push(c.value); });
    return urls;
  }
  function setRelayStatus(text, cls) {
    ['relayStatus', 'relayStatusSong'].forEach(function (id) {
      var el = $(id);
      if (el) { el.textContent = text; el.className = cls; }
    });
  }
  function renderRelayList() {
    document.querySelectorAll('.relay-list').forEach(function (box) {
      box.innerHTML = '';
      var union = [];
      readRelays.concat(writeRelays).forEach(function (u) { if (union.indexOf(u) < 0) union.push(u); });
      union.forEach(function (u) {
        var chip = document.createElement('span');
        chip.className = 'relaychip';
        var marks = (readRelays.indexOf(u) >= 0 ? t('relayRead') : '') + (writeRelays.indexOf(u) >= 0 ? t('relayWrite') : '');
        chip.appendChild(document.createTextNode(u.replace(/^wss?:\/\//, '') + ' '));
        var badge = document.createElement('span');
        badge.className = 'relaymarks'; badge.textContent = marks;
        chip.appendChild(badge);
        var x = document.createElement('button');
        x.type = 'button'; x.className = 'relayx'; x.textContent = '×'; x.title = t('relayRemove');
        x.onclick = function () { removeRelay(u); };
        chip.appendChild(x);
        box.appendChild(chip);
      });
    });
  }
  function applyRelayChange() {
    if (!readRelays.length && !writeRelays.length) {
      readRelays = DEFAULT_RELAYS.slice(); writeRelays = DEFAULT_RELAYS.slice();
    } else {
      if (!readRelays.length) readRelays = writeRelays.slice();
      if (!writeRelays.length) writeRelays = readRelays.slice();
    }
    saveRelays(); renderRelayChecks(); renderRelayList();
  }
  function addRelay(raw) {
    var u = normalizeRelayUrl(raw);
    if (!u) { setRelayStatus(t('relayInvalid'), 'status err'); return false; }
    if (readRelays.indexOf(u) < 0) readRelays.push(u);
    if (writeRelays.indexOf(u) < 0) writeRelays.push(u);
    manualCheckedRelays[u] = true;
    applyRelayChange();
    return true;
  }
  function removeRelay(u) {
    readRelays = readRelays.filter(function (x) { return x !== u; });
    writeRelays = writeRelays.filter(function (x) { return x !== u; });
    applyRelayChange();
  }
  function initRelayManage() {
    document.querySelectorAll('.relay-add-btn').forEach(function (btn) {
      var input = btn.parentElement.querySelector('.relay-add-input');
      var submit = function () { if (input && addRelay(input.value)) input.value = ''; };
      btn.onclick = submit;
      if (input) input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    });
    renderRelayList();
  }
  function importRelaysFrom10002() {
    if (!myPubkey) { setRelayStatus(t('relayImportNeed'), 'status err'); return; }
    setRelayStatus(t('searching'), 'status');
    queryRelays(DEFAULT_RELAYS, { kinds: [10002], authors: [myPubkey], limit: 1 }).then(function (evs) {
      if (!evs.length) { setRelayStatus(t('relayNotFound'), 'status'); return; }
      var ev = evs.sort(function (a, b) { return b.created_at - a.created_at; })[0];
      var r = [], w = [], uniq = {};
      (ev.tags || []).forEach(function (tag) {
        if (tag[0] !== 'r' || !tag[1]) return;
        var url = normalizeRelayUrl(tag[1]);
        if (!url) return;
        uniq[url] = true;
        var mark = tag[2] || '';
        if (mark === 'read') { if (r.indexOf(url) < 0) r.push(url); }
        else if (mark === 'write') { if (w.indexOf(url) < 0) w.push(url); }
        else { if (r.indexOf(url) < 0) r.push(url); if (w.indexOf(url) < 0) w.push(url); }
      });
      var uniqueCount = Object.keys(uniq).length;
      if (!uniqueCount) { setRelayStatus(t('relayNotFound'), 'status'); return; }
      if (r.length) readRelays = r.slice(0, 12);
      if (w.length) writeRelays = w.slice(0, 12);
      saveRelays();
      renderRelayChecks(); renderRelayList();
      setRelayStatus(uniqueCount + t('relayImported', { r: readRelays.length, w: writeRelays.length }), 'status ok');
    });
  }

  /* ================= pack sanitize ================= */
  function sanitizeTitle(v) {
    if (typeof v !== 'string') return '';
    return Array.from(v).filter(function (ch) {
      var code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    }).join('').trim().slice(0, 64);
  }
  function sanitizePack(obj) {
    if (!obj || typeof obj !== 'object') return null;
    var waves = ['square', 'triangle', 'sine', 'sawtooth'];
    var wave = waves.indexOf(obj.wave) >= 0 ? obj.wave : 'square';
    var vol = typeof obj.volume === 'number' ? Math.min(Math.max(obj.volume, 0.01), 0.3) : 0.06;
    var sounds = {};
    if (obj.sounds && typeof obj.sounds === 'object') {
      Object.keys(obj.sounds).slice(0, 32).forEach(function (k) {
        var seq = obj.sounds[k];
        if (!Array.isArray(seq)) return;
        var clean = [], total = 0;
        for (var i = 0; i < seq.length && i < 32; i++) {
          var n = seq[i];
          if (!Array.isArray(n)) continue;
          var f = typeof n[0] === 'string' ? noteNameToFreq(n[0]) : parseFloat(n[0]);
          var d = parseFloat(n[1]);
          if (isNaN(f) || isNaN(d)) continue;
          if (f !== 0 && (f < 20 || f > 8000)) continue;
          d = Math.min(Math.max(d, 0.01), 1);
          total += d;
          if (total > 4) break;
          clean.push([Math.round(f * 100) / 100, d]);
        }
        if (clean.length) sounds[k] = clean;
      });
    }
    if (!Object.keys(sounds).length) return null;
    return { title: sanitizeTitle(obj.title), wave: wave, volume: vol, sounds: sounds };
  }

  /* ================= pack studio ================= */
  var melody = PRESETS.publish.slice();
  var dur = 0.09;
  var packOct = 5, packAcc = 0;
  var packSounds = {};
  var galleryCache = null;
  var packSearchToken = 0, songSearchToken = 0, singleSearchToken = 0;

  function packWave() { return $('waveSel') ? $('waveSel').value : 'square'; }
  function packVol() { return $('vol') ? parseFloat($('vol').value) : 0.06; }
  function packName() { return slugify($('packName') ? $('packName').value : ''); }
  function fmtStepsWrapped(steps, indent) {
    var parts = steps.map(function (n) { return '[' + n[0] + ',' + n[1] + ']'; });
    var lines = [], cur = '';
    parts.forEach(function (pt) {
      if (cur && cur.length + pt.length + 1 > 92) { lines.push(cur); cur = pt; }
      else cur = cur ? cur + ',' + pt : pt;
    });
    if (cur) lines.push(cur);
    return lines.map(function (l, li) { return indent + l + (li < lines.length - 1 ? ',' : ''); });
  }
  function fmtPackText() {
    var o = packObject();
    var out = ['{', ' "version": 1,'];
    if (o.title) out.push(' "title": ' + JSON.stringify(o.title) + ',');
    out.push(' "wave": ' + JSON.stringify(o.wave) + ',');
    out.push(' "volume": ' + o.volume + ',');
    var names = Object.keys(o.sounds);
    if (!names.length) { out.push(' "sounds": {}'); }
    else {
      out.push(' "sounds": {');
      names.forEach(function (nm, i) {
        var seq = o.sounds[nm].map(function (n) { return '[' + n[0] + ',' + n[1] + ']'; }).join(',');
        out.push('  ' + JSON.stringify(nm) + ': [' + seq + ']' + (i < names.length - 1 ? ',' : ''));
      });
      out.push(' }');
    }
    out.push('}');
    return out.join('\n');
  }
  function fmtSongText(song) {
    var o = songObject(song);
    var out = ['{', ' "version": 1,'];
    if (o.title) out.push(' "title": ' + JSON.stringify(o.title) + ',');
    out.push(' "bpm": ' + o.bpm + ',');
    if (o.loop) out.push(' "loop": true,');
    if (o.collab) out.push(' "collab": true,');
    out.push(' "tracks": [');
    o.tracks.forEach(function (tr, ti) {
      out.push('  {');
      out.push('   "wave": ' + JSON.stringify(tr.wave) + ',');
      out.push('   "volume": ' + tr.volume + ',');
      if (!tr.steps.length) out.push('   "steps": []');
      else {
        out.push('   "steps": [');
        fmtStepsWrapped(tr.steps, '    ').forEach(function (l) { out.push(l); });
        out.push('   ]');
      }
      out.push('  }' + (ti < o.tracks.length - 1 ? ',' : ''));
    });
    out.push(' ]');
    out.push('}');
    return out.join('\n');
  }
  function packObject() {
    var o = { version: 1 };
    var ttl = $('packTitle') ? $('packTitle').value.trim() : '';
    if (ttl) o.title = ttl;
    o.wave = packWave();
    o.volume = packVol();
    o.sounds = packSounds;
    return o;
  }

  var presetOriginals = null;
  function wirePresetButton(b) {
    b.onclick = function () {
      melody = PRESETS[b.dataset.preset].map(function (n) { return [n[0], n[1]]; });
      ensureTargetOption(b.dataset.preset);
      $('targetSound').value = b.dataset.preset;
      playSeq(melody, packWave(), packVol());
      renderPack();
    };
  }
  function loadSoundIntoMelody(nm) {
    var seq = packSounds[nm];
    if (!seq) return;
    melody = seq.map(function (n) { return [n[0], n[1]]; });
    ensureTargetOption(nm);
    $('targetSound').value = nm;
    playSeq(melody, packWave(), packVol());
    renderPack();
    var st = $('editStatus');
    if (st) { st.textContent = t('editLoaded', { t: nm }); st.className = 'status ok'; }
  }
  function renderPresetRow() {
    var prow = $('presetBtns');
    if (!prow) return;
    if (!presetOriginals) {
      presetOriginals = Array.prototype.map.call(prow.children, function (c) { return c.cloneNode(true); });
    }
    var plbl = $('presetLabel');
    prow.innerHTML = '';
    var pnames = Object.keys(packSounds);
    if (pnames.length) {
      if (plbl) {
        var tEl = $('packTitle'), nEl = $('packName');
        plbl.textContent = ((tEl && tEl.value) || (nEl && nEl.value) || t('preset')) + ':';
      }
      pnames.forEach(function (nm) {
        var b = document.createElement('button');
        b.textContent = nm;
        b.onclick = function () { loadSoundIntoMelody(nm); };
        prow.appendChild(b);
      });
    } else {
      if (plbl) plbl.textContent = t('preset');
      presetOriginals.forEach(function (orig) {
        var b = orig.cloneNode(true);
        wirePresetButton(b);
        prow.appendChild(b);
      });
    }
  }
  function ensureTargetOption(nm) {
    var sel = $('targetSound');
    if (!sel) return;
    for (var i = 0; i < sel.options.length; i++) if (sel.options[i].value === nm) return;
    var o = document.createElement('option');
    o.value = nm;
    o.textContent = nm;
    sel.appendChild(o);
  }
  function renderPack() {
    if (!$('notes')) return;
    document.querySelectorAll('.dur').forEach(function (b) {
      b.classList.toggle('on', Math.abs(parseFloat(b.dataset.dur) - dur) < 0.001);
    });
    var chips = $('chips');
    chips.innerHTML = '';
    if (!melody.length) chips.innerHTML = '<span class="empty">' + t('emptyMelody') + '</span>';
    melody.forEach(function (n, i) {
      var s = document.createElement('span');
      s.className = 'nchip' + (n[0] ? '' : ' rest');
      s.innerHTML = nameOf(n[0]) + ' <small>' + n[1] + 's</small>';
      s.onclick = function () { melody.splice(i, 1); renderPack(); };
      chips.appendChild(s);
    });
    $('dval').textContent = 'sfx-pack/' + packName();
    $('volVal').textContent = packVol().toFixed(2);
    renderPresetRow();
    var list = $('packList');
    list.innerHTML = '';
    var names = Object.keys(packSounds);
    if (!names.length) list.innerHTML = '<p class="empty">' + t('packEmpty') + '</p>';
    names.forEach(function (nm) {
      var seq = packSounds[nm];
      var total = seq.reduce(function (a, n) { return a + n[1]; }, 0);
      var row = document.createElement('div');
      row.className = 'packrow';
      var label = document.createElement('span');
      label.className = 'nm'; label.textContent = nm;
      var meta = document.createElement('span');
      meta.className = 'meta';
      meta.textContent = (SOUND_LABELS[nm] || '') + ' / ' + seq.length + t('notesUnit') + ' / ' + total.toFixed(2) + 's';
      var sp = document.createElement('span'); sp.className = 'sp';
      ensureTargetOption(nm);
      var pb = document.createElement('button');
      pb.textContent = t('previewBtn');
      pb.onclick = function () { playSeq(seq, packWave(), packVol()); };
      var db = document.createElement('button');
      db.textContent = t('del');
      db.onclick = function () { delete packSounds[nm]; renderPack(); };
      row.appendChild(label); row.appendChild(meta); row.appendChild(sp);
      row.appendChild(pb); row.appendChild(db);
      list.appendChild(row);
    });
    $('json').textContent =
      '// ' + t('editingScore') + '\n' + JSON.stringify(melody) +
      '\n\n// ' + t('packContentComment') + ' (kind:30078, d="sfx-pack/' + packName() + '")\n' +
      fmtPackText();
    var pub = $('publish');
    if (pub) pub.disabled = !(myPubkey && names.length && packName());
    var pubHint = $('pubHint');
    if (pubHint) {
      var rawPackName = $('packName') ? $('packName').value.trim() : '';
      pubHint.textContent = !myPubkey ? t('pubNeedConnect')
        : rawPackName && !packName() ? t('pubNeedSlug')
        : !packName() ? t('pubNeedPackName')
        : !names.length ? t('pubNeedSounds') : '';
    }
    savePackDraft();
  }

  function initPackStudio() {
    if (!$('notes')) return;
    var notesEl = $('notes');
    var keyBtns = [];
    KEY_SEMIS.forEach(function (semi, i) {
      var b = document.createElement('button');
      b.className = 'note' + (semi === 12 ? ' hi' : '');
      b.onclick = function () {
        var f = keyFreq(packOct, semi);
        if (packAcc !== 0) { f = Math.round(f * Math.pow(2, packAcc / 12) * 100) / 100; packAcc = 0; }
        melody.push([f, dur]); playSeq([[f, dur]]); renderPack(); renderPackKeys();
      };
      keyBtns.push({ b: b, semi: semi, i: i });
      notesEl.appendChild(b);
    });
    function renderPackKeys() {
      keyBtns.forEach(function (k) {
        k.b.innerHTML = KEY_DOREMI[k.i] + '<small>' + KEY_NAMES[k.i] + (packOct + (k.semi === 12 ? 1 : 0)) + '</small>';
      });
      var lbl = $('packOctLabel');
      if (lbl) lbl.textContent = 'C' + packOct + '\u2013C' + (packOct + 1);
      var dn = $('packOctDown'), up = $('packOctUp');
      if (dn) dn.disabled = packOct <= 3;
      if (up) up.disabled = packOct >= 6;
      var sh = $('packSharp'), fl = $('packFlat');
      if (sh && fl) { sh.classList.toggle('on', packAcc === 1); fl.classList.toggle('on', packAcc === -1); }
      savePackDraft();
    }
    renderPackKeys();
    if ($('packOctDown')) $('packOctDown').onclick = function () { if (packOct > 3) { packOct--; renderPackKeys(); } };
    if ($('packOctUp')) $('packOctUp').onclick = function () { if (packOct < 6) { packOct++; renderPackKeys(); } };
    if ($('packSharp')) $('packSharp').onclick = function () { packAcc = packAcc === 1 ? 0 : 1; renderPackKeys(); };
    if ($('packFlat')) $('packFlat').onclick = function () { packAcc = packAcc === -1 ? 0 : -1; renderPackKeys(); };
    document.querySelectorAll('.dur').forEach(function (b) {
      b.onclick = function () { dur = parseFloat(b.dataset.dur); renderPack(); };
    });
    $('rest').onclick = function () { melody.push([0, dur]); renderPack(); };
    $('play').onclick = function () { playSeq(melody, packWave(), packVol()); };
    $('undo').onclick = function () { melody.pop(); renderPack(); };
    $('clear').onclick = function () { melody = []; renderPack(); };
    if ($('targetSound')) $('targetSound').onchange = savePackDraft;
    $('packName').oninput = renderPack;
    $('packTitle').oninput = renderPack;
    $('waveSel').onchange = renderPack;
    $('vol').oninput = renderPack;
    $('assign').onclick = function () {
      var st = $('editStatus');
      if (!melody.length) { st.textContent = t('melodyEmpty'); st.className = 'status err'; return; }
      var target = $('targetSound').value;
      packSounds[target] = melody.slice();
      st.textContent = t('addedTo', { t: target, n: melody.length });
      st.className = 'status ok';
      renderPack();
    };
    if ($('pasteLoad')) $('pasteLoad').onclick = function () {
      loadPackFromJsonText($('pasteBox').value, $('editStatus'));
    };
    $('copyPack').onclick = function () {
      copyTextWithStatus(fmtPackText(), $('packCopyStatus') || $('editStatus'), 'packCopied');
    };
    $('publish').onclick = function () {
      var st = $('pubStatus');
      if (!myPubkey) return;
      if (!Object.keys(packSounds).length) { st.textContent = t('packEmptyPub'); st.className = 'status err'; return; }
      if (!packName()) { st.textContent = t('nameRequired'); st.className = 'status err'; return; }
      var urls = checkedUrls('pubRelay');
      if (!urls.length) { st.textContent = t('pickRelay'); st.className = 'status err'; return; }
      var ev = {
        kind: 30078,
        created_at: Math.floor(Date.now() / 1000),
        tags: [['d', 'sfx-pack/' + packName()], ['t', 'nokakoi-sfx']],
        content: JSON.stringify(packObject())
      };
      confirmOverwrite('sfx-pack/' + packName(), st).then(function (ok) {
        if (!ok) { st.textContent = t('pubCanceled'); st.className = 'status err'; return; }
        st.textContent = t('signing');
        st.className = 'status';
        return window.nostr.signEvent(ev);
      }).then(function (signed) {
        if (!signed) return;
        st.textContent = t('publishing');
        return Promise.all(urls.map(function (u) { return publishOne(u, signed); })).then(function (rs) {
          var okCount = renderPublishResult(st, rs);
          st.className = 'status ' + (okCount ? 'ok' : 'err');
          if (okCount) runPackSearch();
        });
      }, function () {
        st.textContent = t('signCanceled');
        st.className = 'status err';
      });
    };
    $('search').onclick = runPackSearch;
    renderPack();
    runPackSearch();
  }

  function loadPackIntoEditor(name, pack, noScroll) {
    packSounds = JSON.parse(JSON.stringify(pack.sounds));
    $('waveSel').value = pack.wave;
    $('vol').value = pack.volume;
    $('packName').value = name;
    $('packTitle').value = pack.title || '';
    var first = Object.keys(packSounds)[0];
    if (first) {
      melody = packSounds[first].map(function (n) { return [n[0], n[1]]; });
      ensureTargetOption(first);
      $('targetSound').value = first;
    }
    renderPack();
    var st = $('editStatus');
    if (st) {
      st.textContent = t('loadedPack', { n: pack.title || name || (lang === 'en' ? 'Untitled' : '無題') });
      st.className = 'status ok';
    }
    if (!noScroll && $('composer')) $('composer').scrollIntoView({ behavior: 'smooth' });
  }

  /* ================= NIP-07 ================= */
  function setWho(text, cls) {
    ['who', 'whoSong'].forEach(function (id) {
      var el = $(id);
      if (el) { el.textContent = text; el.className = cls; }
    });
  }
  function initNip07() {
    if (!$('connect') && !$('connectSong')) return;
    var doConnect = function () {
      if (!window.nostr || !window.nostr.getPublicKey) {
        setWho(t('noSigner'), 'status err');
        return;
      }
      window.nostr.getPublicKey().then(function (pk) {
        myPubkey = pk;
        if (currentSong && currentSongPendingOwnMeta && String(pk || '').toLowerCase() === currentSongPendingOwnMeta.pubkey) {
          if (!songNameVal && currentSongPendingOwnMeta.name) {
            songNameVal = slugify(currentSongPendingOwnMeta.name);
            if ($('songName')) $('songName').value = songNameVal;
            if ($('dvalSong')) $('dvalSong').textContent = 'sfx-song/' + songNameVal;
          }
          if (currentSongPendingOwnMeta.collab && !currentSong.collab) {
            currentSong.collab = true;
            if ($('songCollab')) $('songCollab').checked = true;
          }
          currentSongPendingOwnMeta = null;
        }
        setWho(t('connected') + npubOf(pk), 'status ok');
        renderPack();
        renderSongPreview();
        if (galleryCache) renderPackGallery(galleryCache.packs, galleryCache.names);
        if (songGalleryCache) renderSongGallery(songGalleryCache.songs, songGalleryCache.names, !!songGalleryCache.single);
        ['relayImport', 'relayImportSong'].forEach(function (id) {
          var ri = $(id);
          if (ri) ri.disabled = false;
        });
      }, function () {
        setWho(t('connectDenied'), 'status err');
      });
    };
    ['connect', 'connectSong'].forEach(function (id) {
      var btn = $(id);
      if (btn) btn.onclick = doConnect;
    });
    ['relayImport', 'relayImportSong'].forEach(function (id) {
      var ri = $(id);
      if (ri) { ri.disabled = !myPubkey; ri.onclick = importRelaysFrom10002; }
    });
    ['relayReset', 'relayResetSong'].forEach(function (id) {
      var rb = $(id);
      if (rb) rb.onclick = function () {
        readRelays = DEFAULT_RELAYS.slice(); writeRelays = DEFAULT_RELAYS.slice();
        applyRelayChange();
        setRelayStatus(t('relayResetDone'), 'status ok');
      };
    });
  }

  /* ================= galleries (shared helpers) ================= */
  function fetchProfiles(pubkeys) {
    return queryRelays(readRelays, { kinds: [0], authors: pubkeys }).then(function (profs) {
      var names = {};
      profs.forEach(function (p) {
        try {
          var c = JSON.parse(p.content);
          if (c.name || c.display_name) names[p.pubkey] = c.display_name || c.name;
        } catch (e) {}
      });
      return names;
    });
  }
  function latestByD(evs, prefix) {
    var byKey = {};
    evs.forEach(function (ev) {
      var dtag = null;
      (ev.tags || []).forEach(function (tg) { if (tg[0] === 'd') dtag = tg[1]; });
      if (!dtag || String(dtag).indexOf(prefix) !== 0) return;
      var key = ev.pubkey + '|' + dtag;
      if (!byKey[key] || byKey[key].created_at < ev.created_at) byKey[key] = ev;
    });
    return Object.keys(byKey).map(function (k) { return byKey[k]; })
      .sort(function (a, b) { return b.created_at - a.created_at; });
  }
  function dOf(ev, prefix) {
    var dtag = '';
    (ev.tags || []).forEach(function (tg) { if (tg[0] === 'd') dtag = tg[1]; });
    return String(dtag).slice(prefix.length);
  }
  function deleteItem(item, btn, prefix, emptyContent, confirmText) {
    if (!window.nostr || !window.nostr.signEvent) { alert(t('delNeedConnect')); return; }
    if (!confirm(confirmText)) return;
    var now = Math.floor(Date.now() / 1000);
    var delEv = {
      kind: 5, created_at: now,
      tags: [['a', '30078:' + myPubkey + ':' + prefix + item.name], ['e', item.ev.id], ['k', '30078']],
      content: ''
    };
    var emptyEv = {
      kind: 30078, created_at: now + 1,
      // 曲の取り下げ版にも sfx-song を付ける（sfx-song で探す読み手に最新版として見えるように）
      tags: [['d', prefix + item.name], ['t', 'nokakoi-sfx']].concat(prefix === 'sfx-song/' ? [['t', 'sfx-song']] : []),
      content: emptyContent
    };
    btn.disabled = true;
    btn.textContent = t('deleting');
    var targets = [];
    readRelays.concat(writeRelays).forEach(function (u) {
      if (targets.indexOf(u) < 0) targets.push(u);
    });
    window.nostr.signEvent(delEv).then(function (signedDel) {
      return window.nostr.signEvent(emptyEv).then(function (signedEmpty) {
        return Promise.all(targets.map(function (u) { return publishOne(u, signedDel); }))
          .then(function () { return Promise.all(targets.map(function (u) { return publishOne(u, signedEmpty); })); });
      });
    }).then(function () {
      btn.textContent = t('delSent');
    }, function () {
      btn.disabled = false;
      btn.textContent = t('del');
      alert(t('delFail'));
    });
  }
  function cardHead(item, displayTitle, slugText, names, titleHref) {
    var ev = item.ev;
    var head = document.createElement('div');
    head.className = 'head';
    var pn = document.createElement(titleHref ? 'a' : 'span');
    pn.className = 'pname';
    if (titleHref) pn.href = titleHref;
    pn.textContent = displayTitle;
    var au = document.createElement('span');
    au.className = 'author';
    var fullAuName = names[ev.pubkey] || '';
    var auName = fullAuName ? shortAuthorName(fullAuName, 20) : shortNpub(ev.pubkey);
    var npub = '';
    try { if (ev.pubkey) npub = npubOf(ev.pubkey); } catch (e) {}
    if (npub) {
      au.appendChild(document.createTextNode(t('by')));
      var auLink = document.createElement('a');
      auLink.href = 'https://nokakoi.com/app/' + npub;
      auLink.target = '_blank';
      auLink.rel = 'noopener noreferrer';
      auLink.textContent = auName;
      if (fullAuName && auName !== fullAuName) auLink.title = fullAuName;
      au.appendChild(auLink);
      if (myPubkey && ev.pubkey === myPubkey) {
        au.appendChild(document.createTextNode(t('mine')));
      }
    } else {
      au.textContent = t('by') + auName + (myPubkey && ev.pubkey === myPubkey ? t('mine') : '');
      if (fullAuName && auName !== fullAuName) au.title = fullAuName;
    }
    var isSongItem = item.song !== undefined;
    if (ev.pubkey && $(isSongItem ? 'songGalleryList' : 'galleryList')) {
      var findLink = document.createElement('button');
      findLink.type = 'button';
      findLink.className = 'find-by-author';
      findLink.textContent = t(isSongItem ? 'findSongsBy' : 'findPacksBy');
      findLink.onclick = function () {
        var f = galleryFilter[isSongItem ? 'song' : 'pack'];
        f.author = ev.pubkey;
        f.shown = GALLERY_PAGE;
        if (gallerySingleActive[isSongItem ? 'song' : 'pack']) {
          if (isSongItem) runSongSearch(); else runPackSearch();
        } else {
          rerenderGallery(isSongItem);
        }
        var bar = $(isSongItem ? 'songGalleryFilter' : 'packGalleryFilter');
        if (bar && bar.scrollIntoView) bar.scrollIntoView({ block: 'start' });
      };
      au.appendChild(document.createTextNode(' '));
      au.appendChild(findLink);
    }
    var dt = document.createElement('span');
    dt.className = 'date';
    dt.textContent = new Date(ev.created_at * 1000).toLocaleString(lang === 'ja' ? 'ja-JP' : 'en-US') + ' · ' + fmtSize(ev.content);
    head.appendChild(pn);
    if (slugText) {
      var slug = document.createElement('span');
      slug.className = 'author';
      slug.textContent = slugText;
      head.appendChild(slug);
    }
    head.appendChild(au); head.appendChild(dt);
    return head;
  }

  function dTagOf(item) {
    var d = '';
    (item.ev.tags || []).forEach(function (tg) { if (tg[0] === 'd' && tg[1]) d = tg[1]; });
    return d;
  }
  function galleryUrlForRef(kind, pubkey, d) {
    if (!d || !pubkey) return '';
    var param = d.indexOf('sfx-song/') === 0 ? 'song' : 'pack';
    var pn = window.location.pathname;
    var relPath;
    if (/\/(studio|song|gallery)\/$/i.test(pn) || /\/(studio|song|gallery)\/index\.html$/i.test(pn)) {
      relPath = '../gallery/';
    } else if (/\/(studio|song|gallery)$/i.test(pn)) {
      relPath = 'gallery/';
    } else {
      relPath = 'gallery/';
    }
    var u;
    try { u = new URL(relPath, window.location.href); } catch (e) { return ''; }
    u.search = ''; u.hash = '';
    u.searchParams.set(param, naddrOf(kind || 30078, pubkey, d));
    return u.toString();
  }
  function galleryUrlFor(item) {
    return galleryUrlForRef(item.ev.kind, item.ev.pubkey, dTagOf(item));
  }
  function shareText(item, displayTitle, emoji, names) {
    var ev = item.ev;
    var who = names[ev.pubkey] ? shortAuthorName(names[ev.pubkey], 20) : shortNpub(ev.pubkey);
    var text = emoji + ' ' + displayTitle + '\uFF08' + who + '\uFF09';
    var url = galleryUrlFor(item);
    if (url) text += '\n' + url;
    return text;
  }
  function addNaddrButton(arow, item) {
    var nb = document.createElement('button');
    nb.textContent = t('copyNaddr');
    nb.onclick = function () {
      if (navigator.clipboard) navigator.clipboard.writeText('nostr:' + naddrOf(item.ev.kind, item.ev.pubkey, dTagOf(item)));
      nb.textContent = t('naddrCopied');
      setTimeout(function () { nb.textContent = t('copyNaddr'); }, 1500);
    };
    arow.appendChild(nb);
  }
  var SHARE_ICON = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.6l6.8-4.2M8.6 13.4l6.8 4.2"/></svg>';
  function addShareButton(arow, item, displayTitle, emoji, names) {
    var sb = document.createElement('button');
    var label = SHARE_ICON + ' ' + t('share');
    sb.innerHTML = label;
    sb.title = t('share');
    sb.onclick = function () {
      if (navigator.clipboard) navigator.clipboard.writeText(shareText(item, displayTitle, emoji, names));
      sb.textContent = t('copied');
      setTimeout(function () { sb.innerHTML = label; }, 1500);
    };
    arow.appendChild(sb);
  }
  function fmtSize(str) {
    var n;
    try { n = new TextEncoder().encode(str).length; } catch (e) { n = str.length; }
    return n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB';
  }
  function handoffToStudio(type, name, content, ev) {
    var ok = false;
    var payload = { type: type, name: name, content: content };
    if (ev && typeof ev === 'object' && Array.isArray(ev.tags)) {
      payload.ev = {
        id: ev.id || '',
        pubkey: ev.pubkey || '',
        created_at: ev.created_at || 0,
        kind: ev.kind || 30078,
        tags: ev.tags
      };
    }
    try {
      localStorage.setItem('sfx-handoff', JSON.stringify(payload));
      ok = true;
    } catch (e) {}
    if (!ok && navigator.clipboard) navigator.clipboard.writeText(content);
    location.href = '../studio/';
  }
  function initHandoff() {
    var raw = null;
    try { raw = localStorage.getItem('sfx-handoff'); if (raw) localStorage.removeItem('sfx-handoff'); } catch (e) {}
    if (!raw) return;
    var h;
    try { h = JSON.parse(raw); } catch (e) { return; }
    if (!h) return;
    if (h.type === 'pack' && $('composer')) {
      var pack = null;
      try { pack = sanitizePack(JSON.parse(h.content)); } catch (e) {}
      if (pack) loadPackIntoEditor(h.name || 'pack', pack);
    } else if (h.type === 'song' && $('songStudio')) {
      var song = null;
      try { song = sanitizeSong(JSON.parse(h.content)); } catch (e) {}
      if (song) {
        var ms = $('modeSongBtn');
        if (ms) ms.click();
        var handoffEv = (h.ev && typeof h.ev === 'object' && Array.isArray(h.ev.tags))
          ? { id: h.ev.id, pubkey: h.ev.pubkey, created_at: h.ev.created_at, kind: h.ev.kind, tags: h.ev.tags, content: h.content }
          : null;
        loadSongEventForEdit(h.name || 'song', song, handoffEv, true);
      }
    } else if (h.type === 'beginner' && $('beginnerMode')) {
      var bgSongObj = null;
      try { bgSongObj = sanitizeSong(JSON.parse(h.content)); } catch (e) {}
      if (bgSongObj) {
        var bgHandoffEv = (h.ev && typeof h.ev === 'object' && Array.isArray(h.ev.tags))
          ? { id: h.ev.id, pubkey: h.ev.pubkey, created_at: h.ev.created_at, kind: h.ev.kind, tags: h.ev.tags, content: h.content }
          : null;
        var bgOwnerPk = (h.ev && h.ev.pubkey) ? String(h.ev.pubkey).toLowerCase() : null;
        var loadedBg = typeof loadSongIntoBeginner === 'function' && loadSongIntoBeginner(bgSongObj, {
          name: h.name || '',
          collab: !!bgSongObj.collab,
          ownerPubkey: bgOwnerPk,
          scroll: true
        });
        if (!loadedBg && $('songStudio')) {
          var ms2 = $('modeSongBtn');
          if (ms2) ms2.click();
          loadSongEventForEdit(h.name || 'song', bgSongObj, bgHandoffEv, true);
        }
      }
    }
  }
  function showSingleNote(found, type) {
    var note = $('singleNote');
    if (!note) return;
    note.style.display = '';
    note.innerHTML = '';
    var span = document.createElement('span');
    span.textContent = found ? t('singleNote') : t('singleNotFound');
    note.appendChild(span);
    note.appendChild(document.createTextNode(' '));
    var a = document.createElement('a');
    a.href = './?mode=' + type;
    a.textContent = t('viewAll');
    note.appendChild(a);
  }
  function buildGalleryItems(evs, prefix, isSong) {
    return latestByD(evs, prefix).map(function (ev) {
      var obj = null, withdrawn = false;
      try {
        var rawObj = JSON.parse(ev.content);
        if (isSong) {
          obj = sanitizeSong(rawObj);
          if (!obj && rawObj && Array.isArray(rawObj.tracks) && rawObj.tracks.length === 0) withdrawn = true;
        } else {
          obj = sanitizePack(rawObj);
          if (!obj && rawObj && rawObj.sounds && Object.keys(rawObj.sounds).length === 0) withdrawn = true;
        }
      } catch (e) {}
      var item = { ev: ev, name: dOf(ev, prefix), withdrawn: withdrawn };
      if (isSong) item.song = obj; else item.pack = obj;
      return item;
    }).filter(function (it) { return !it.withdrawn; });
  }
  function runSingleSearch(type, ref) {
    var isSong = type === 'song';
    var prefix = isSong ? 'sfx-song/' : 'sfx-pack/';
    var token = ++singleSearchToken;
    var names = {};
    var lastItems = null;
    var scrolled = false;
    var profilesStarted = false;
    function show(items) {
      gallerySingleActive[isSong ? 'song' : 'pack'] = true;
      lastItems = items;
      if (isSong) { songGalleryCache = { songs: items, names: names, single: true }; renderSongGallery(items, names, true); }
      else { galleryCache = { packs: items, names: names }; renderPackGallery(items, names); }
      var list = $(isSong ? 'songGalleryList' : 'galleryList');
      if (list && list.firstElementChild) {
        list.firstElementChild.classList.add('shared');
        if (!scrolled) {
          scrolled = true;
          try { list.firstElementChild.scrollIntoView({ block: 'start' }); } catch (e) {}
        }
      }
      var st = $(isSong ? 'songGStatus' : 'gStatus');
      if (st) st.textContent = '';
      showSingleNote(true, type);
    }
    queryRelaysProgressive(
      (ref.relays && ref.relays.length ? ref.relays.concat(readRelays.filter(function (u) { return ref.relays.indexOf(u) < 0; })) : readRelays),
      { kinds: [30078], authors: [ref.pubkey], '#d': [ref.identifier], limit: 5 }, function (evs, isFinal) {
      if (token !== singleSearchToken) return;
      var items = buildGalleryItems(evs, prefix, isSong);
      if (items.length) {
        show(items);
        if (!profilesStarted) {
          profilesStarted = true;
          var authors = [];
          items.forEach(function (it) {
            if (it.ev.pubkey && authors.indexOf(it.ev.pubkey) < 0) authors.push(it.ev.pubkey);
            if (isSong) collectForkPubkeys(it.ev, authors);
          });
          fetchProfiles(authors).then(function (ns) {
            if (token !== singleSearchToken) return;
            Object.keys(ns).forEach(function (k) { names[k] = ns[k]; });
            if (lastItems && lastItems.length) show(lastItems);
          });
        }
      }
      if (isFinal && !items.length) {
        showSingleNote(false, type);
        if (isSong) runSongSearch(); else runPackSearch();
      }
    });
  }
  function initGalleryPage() {
    if ($('composer') || $('songStudio')) return; // pages with editors wire their own galleries
    if (!$('galleryList') && !$('songGalleryList')) return;
    if ($('search')) $('search').onclick = runPackSearch;
    if ($('songSearch')) $('songSearch').onclick = runSongSearch;
    var single = null;
    try {
      var params = new URLSearchParams(window.location.search);
      var rawSong = params.get('song'), rawPack = params.get('pack');
      var raw = rawSong || rawPack;
      if (raw) {
        var ref = naddrDecode(raw);
        var wantPrefix = rawSong ? 'sfx-song/' : 'sfx-pack/';
        if (ref && ref.kind === 30078 && ref.identifier.indexOf(wantPrefix) === 0) {
          single = { type: rawSong ? 'song' : 'pack', ref: ref };
        }
      }
    } catch (e) {}
    if (single && single.type === 'song') {
      var msb = $('modeSongBtn');
      if (msb) msb.click();
      runPackSearch();
      runSingleSearch('song', single.ref);
    } else if (single) {
      runSingleSearch('pack', single.ref);
      runSongSearch();
    } else {
      runPackSearch();
      runSongSearch();
    }
  }


  /* ================= gallery filter & paging ================= */
  var GALLERY_PAGE = 50;
  var galleryFilter = {
    pack: { q: '', author: '', shown: GALLERY_PAGE },
    song: { q: '', author: '', shown: GALLERY_PAGE }
  };
  var packGalleryLast = null;
  var gallerySingleActive = { pack: false, song: false };
  function galleryItemTitle(item, isSong) {
    var obj = isSong ? item.song : item.pack;
    return (obj && obj.title) ? obj.title : item.name;
  }
  function applyGalleryFilter(items, names, isSong) {
    var f = galleryFilter[isSong ? 'song' : 'pack'];
    var q = f.q.trim().toLowerCase();
    return items.filter(function (item) {
      if (f.author && item.ev.pubkey !== f.author) return false;
      if (!q) return true;
      var title = String(galleryItemTitle(item, isSong)).toLowerCase();
      var author = String((names && names[item.ev.pubkey]) || '').toLowerCase();
      return title.indexOf(q) >= 0 || author.indexOf(q) >= 0 || item.name.toLowerCase().indexOf(q) >= 0;
    });
  }
  function ensureGalleryFilterBar(isSong) {
    var list = $(isSong ? 'songGalleryList' : 'galleryList');
    if (!list || !list.parentNode) return;
    var barId = isSong ? 'songGalleryFilter' : 'packGalleryFilter';
    var bar = $(barId);
    if (!bar) {
      bar = document.createElement('div');
      bar.id = barId;
      bar.className = 'crow';
      bar.style.cssText = 'display:flex;gap:8px;align-items:center;margin:6px 0;flex-wrap:wrap;';
      var input = document.createElement('input');
      input.type = 'text';
      input.className = 'gfilter-q';
      input.placeholder = t('filterPh');
      input.style.cssText = 'flex:1 1 160px;min-width:140px;';
      var sel = document.createElement('select');
      sel.className = 'gfilter-author';
      var st = document.createElement('span');
      st.className = 'status gfilter-status';
      bar.appendChild(input); bar.appendChild(sel); bar.appendChild(st);
      list.parentNode.insertBefore(bar, list);
      var f = galleryFilter[isSong ? 'song' : 'pack'];
      // 検索ボタンの行の右端に条件クリアボタンを置く
      var searchBtn = $(isSong ? 'songSearch' : 'search');
      if (searchBtn && searchBtn.parentNode && !searchBtn.parentNode.querySelector('.gfilter-clear')) {
        var clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'gbtn gfilter-clear';
        clearBtn.textContent = t('clearFilter');
        clearBtn.style.marginLeft = 'auto';
        clearBtn.onclick = function () {
          f.q = ''; f.author = ''; f.shown = GALLERY_PAGE;
          input.value = ''; sel.value = '';
          rerenderGallery(isSong);
        };
        searchBtn.parentNode.appendChild(clearBtn);
      }
      input.addEventListener('input', function () {
        f.q = input.value; f.shown = GALLERY_PAGE; rerenderGallery(isSong);
      });
      sel.addEventListener('change', function () {
        f.author = sel.value; f.shown = GALLERY_PAGE; rerenderGallery(isSong);
      });
    }
    return bar;
  }
  function updateGalleryFilterBar(isSong, items, names, filteredCount) {
    var bar = ensureGalleryFilterBar(isSong);
    if (!bar) return;
    var sel = bar.querySelector('.gfilter-author');
    var counts = {};
    items.forEach(function (it) { counts[it.ev.pubkey] = (counts[it.ev.pubkey] || 0) + 1; });
    var authors = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
    var f = galleryFilter[isSong ? 'song' : 'pack'];
    var cur = f.author;
    sel.innerHTML = '';
    var all = document.createElement('option');
    all.value = ''; all.textContent = t('allAuthors');
    sel.appendChild(all);
    authors.forEach(function (pk) {
      var o = document.createElement('option');
      o.value = pk;
      o.textContent = ((names && names[pk]) ? shortAuthorName(names[pk], 20) : pk.slice(0, 8)) + ' (' + counts[pk] + ')';
      sel.appendChild(o);
    });
    // 段階描画の途中では対象作者がまだ届いていないことがある。
    // その回で絞り込みを解除すると最終表示が全件に戻ってしまうので、
    // セレクトの見た目だけ合わせ、f.author は保持する。
    sel.value = (cur && counts[cur]) ? cur : '';
    var st = bar.querySelector('.gfilter-status');
    if (st) st.textContent = t('showingN', { n: Math.min(f.shown, filteredCount), total: filteredCount });
  }
  function stopSongIfNotVisible(visibleItems) {
    if (!songPlaying || !songPlaying.eventId) return;
    var found = visibleItems.some(function (it) { return it.ev.id === songPlaying.eventId; });
    if (!found) stopSong();
  }
  // Search results arriving is not the user changing conditions: if newer
  // arrivals pushed the playing song past the shown page, widen the page
  // to keep its stop button visible instead of stopping. Stop only when
  // the song is not in the filtered set at all.
  function keepSongVisibleOrStop(items, names) {
    if (!songPlaying || !songPlaying.eventId) return;
    var filtered = applyGalleryFilter(items, names, true);
    var idx = -1;
    filtered.forEach(function (it, i) { if (it.ev.id === songPlaying.eventId) idx = i; });
    if (idx < 0) { stopSong(); return; }
    if (idx >= galleryFilter.song.shown) {
      galleryFilter.song.shown = idx + 1;
      renderSongGallery(items, names, false);
    }
  }
  function rerenderGallery(isSong) {
    if (isSong) {
      if (songGalleryLast) {
        if (!songGalleryLast.single) {
          var visible = applyGalleryFilter(songGalleryLast.songs, songGalleryLast.names, true)
            .slice(0, galleryFilter.song.shown);
          stopSongIfNotVisible(visible);
        }
        renderSongGallery(songGalleryLast.songs, songGalleryLast.names, songGalleryLast.single);
      }
    } else if (packGalleryLast) {
      renderPackGallery(packGalleryLast.packs, packGalleryLast.names);
    }
  }
  function appendGalleryMore(g, isSong, filteredCount) {
    var f = galleryFilter[isSong ? 'song' : 'pack'];
    if (filteredCount <= f.shown) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'gbtn';
    b.textContent = t('showMore', { n: filteredCount - f.shown });
    b.onclick = function () { f.shown += GALLERY_PAGE; rerenderGallery(isSong); };
    var row = document.createElement('div');
    row.className = 'crow';
    row.style.cssText = 'display:flex;justify-content:center;margin:10px 0;';
    row.appendChild(b);
    g.appendChild(row);
  }

  /* ================= pack gallery ================= */
  function renderPackGallery(packs, names) {
    var g = $('galleryList');
    if (!g) return;
    packGalleryLast = { packs: packs, names: names };
    var filtered = applyGalleryFilter(packs, names, false);
    updateGalleryFilterBar(false, packs, names, filtered.length);
    g.innerHTML = '';
    filtered.slice(0, galleryFilter.pack.shown).forEach(function (item) {
      var ev = item.ev, pack = item.pack, name = item.name;
      var card = document.createElement('div');
      card.className = 'gcard' + (myPubkey && ev.pubkey === myPubkey ? ' mine' : '');
      var pTitle = (pack && pack.title) ? pack.title : name;
      card.appendChild(cardHead(item, pTitle, (pack && pack.title) ? 'sfx-pack/' + name : null, names));
      if (!pack) {
        var bad = document.createElement('p');
        bad.className = 'status err';
        bad.textContent = t('badFormat');
        card.appendChild(bad);
        g.appendChild(card);
        return;
      }
      var srow = document.createElement('div');
      srow.className = 'srow';
      var lbl = document.createElement('span');
      lbl.className = 'clbl';
      lbl.textContent = t('listen');
      srow.appendChild(lbl);
      Object.keys(pack.sounds).forEach(function (sn) {
        var b = document.createElement('button');
        b.textContent = '▶ ' + sn;
        b.onclick = function () { playSeq(pack.sounds[sn], pack.wave, Math.min(pack.volume, 0.2)); };
        srow.appendChild(b);
      });
      card.appendChild(srow);
      var arow = document.createElement('div');
      arow.className = 'srow';
      var cb = document.createElement('button');
      cb.textContent = t('copyJson');
      cb.onclick = function () { if (navigator.clipboard) navigator.clipboard.writeText(ev.content); cb.textContent = t('copied'); setTimeout(function () { cb.textContent = t('copyJson'); }, 1500); };
      var eb = document.createElement('button');
      if ($('composer')) {
        eb.textContent = t('loadEditor');
        eb.onclick = function () { loadPackIntoEditor(name, pack); };
      } else {
        eb.textContent = t('openStudio');
        eb.onclick = function () { handoffToStudio('pack', name, ev.content); };
      }
      addShareButton(arow, item, pTitle, '\uD83C\uDFA7', names); addNaddrButton(arow, item);
      arow.appendChild(cb); arow.appendChild(eb);
      if (myPubkey && ev.pubkey === myPubkey) {
        var delb = document.createElement('button');
        delb.textContent = t('del');
        delb.onclick = function () {
          deleteItem(item, delb, 'sfx-pack/',
            JSON.stringify({ version: 1, wave: 'square', volume: 0.06, sounds: {} }),
            t('delConfirm', { n: name }));
        };
        arow.appendChild(delb);
      }
      card.appendChild(arow);
      g.appendChild(card);
    });
    appendGalleryMore(g, false, filtered.length);
  }
  function runPackSearch() {
    if (!$('galleryList')) return;
    gallerySingleActive.pack = false;
    var st = $('gStatus');
    st.textContent = t('searching');
    st.className = 'status';
    var token = ++packSearchToken;
    var names = {};
    var lastItems = null;
    var profileKey = null;
    function ensureProfiles(items) {
      var authors = [];
      items.forEach(function (it) { if (authors.indexOf(it.ev.pubkey) < 0) authors.push(it.ev.pubkey); });
      var key = authors.slice().sort().join(',');
      if (key === profileKey) return;
      profileKey = key;
      fetchProfiles(authors).then(function (ns) {
        if (token !== packSearchToken) return;
        names = ns;
        if (lastItems && lastItems.length) {
          galleryCache = { packs: lastItems, names: names };
          renderPackGallery(lastItems, names);
        }
      });
    }
    queryDiscoveryEvents(function (evs, isFinal) {
      if (token !== packSearchToken) return;
      var items = buildGalleryItems(evs, 'sfx-pack/', false);
      lastItems = items;
      galleryCache = { packs: items, names: names };
      if (items.length) {
        renderPackGallery(items, names);
        ensureProfiles(items);
      }
      if (isFinal) {
        if (!items.length) {
          $('galleryList').innerHTML = '';
          st.textContent = t('notFound');
          st.className = 'status';
        } else {
          st.textContent = t('foundN', { n: items.length });
          st.className = 'status ok';
        }
      }
    });
  }

  /* ================= song sanitize ================= */
  function sanitizeSong(obj) {
    if (!obj || typeof obj !== 'object') return null;
    if (obj.version !== undefined && obj.version !== 1) return null;
    if (!Array.isArray(obj.tracks)) return null;
    var bpm = typeof obj.bpm === 'number' ? Math.min(Math.max(obj.bpm, 40), 300) : 120;
    var waves = ['square', 'triangle', 'sine', 'sawtooth', 'noise'];
    var tracks = [];
    obj.tracks.slice(0, 4).forEach(function (tr) {
      if (!tr || typeof tr !== 'object' || !Array.isArray(tr.steps)) return;
      var wave = waves.indexOf(tr.wave) >= 0 ? tr.wave : 'square';
      var vol = typeof tr.volume === 'number' ? Math.min(Math.max(tr.volume, 0.01), 0.3) : 0.15;
      var steps = [], total = 0;
      for (var i = 0; i < tr.steps.length && i < 8192; i++) {
        var n = tr.steps[i];
        if (!Array.isArray(n)) continue;
        var f = typeof n[0] === 'string' ? noteNameToFreq(n[0]) : parseFloat(n[0]);
        var d = parseFloat(n[1]);
        if (isNaN(f) || isNaN(d)) continue;
        d = Math.min(Math.max(d, 0.01), 32);
        if (wave === 'noise') f = f > 0 ? 1 : 0;
        else if (f !== 0 && (f < 20 || f > 8000)) continue;
        total += d;
        if (total > 4800) break;
        steps.push([wave === 'noise' ? f : Math.round(f * 100) / 100, Math.round(d * 1000) / 1000]);
      }
      if (steps.length) tracks.push({ wave: wave, volume: vol, steps: steps });
    });
    if (!tracks.length) return null;
    return { title: sanitizeTitle(obj.title), bpm: Math.round(bpm * 10) / 10, loop: !!obj.loop, collab: !!obj.collab, tracks: tracks };
  }
  function songBeats(song) {
    var max = 0;
    song.tracks.forEach(function (tr) {
      var sum = tr.steps.reduce(function (a, n) { return a + n[1]; }, 0);
      if (sum > max) max = sum;
    });
    return max;
  }
  function songObject(song) {
    var o = { version: 1 };
    if (song.title) o.title = song.title;
    o.bpm = song.bpm;
    if (song.loop) o.loop = true;
    if (song.collab) o.collab = true;
    o.tracks = song.tracks;
    return o;
  }

  /* ================= JP-04 forks ================= */
  var FORK_MAX_LEVELS = 16;
  var FORK_MAX_TRACKS = 8;
  var forkBase = null; // { rootEv, parentEv, rootId, parentId, rootName, parentName, parentTitle, rootSong, baseSong, rawBpm }
  var forkLoadInProgress = false;
  var forkLoadSeq = 0;
  var pendingForkEdit = null; // { parentId, rootId, address, relays, naddr }
  var pendingDraftFork = null; // draft fork reference restored before relay resolution

  function isHex64Fork(v) { return typeof v === 'string' && /^[0-9a-f]{64}$/i.test(v); }
  function parseSongAddress(addr) {
    var parts = String(addr || '').split(':');
    if (parts.length < 3) return null;
    var kind = parseInt(parts[0], 10);
    var pubkey = String(parts[1] || '').toLowerCase();
    var identifier = parts.slice(2).join(':');
    if (kind !== 30078 || !isHex64Fork(pubkey)) return null;
    if (identifier.indexOf('sfx-song/') !== 0 || identifier.length <= 'sfx-song/'.length) return null;
    return { kind: kind, pubkey: pubkey, identifier: identifier };
  }
  function forkTagsOf(ev) {
    if (!ev || !Array.isArray(ev.tags)) return null;
    var rootId = '', parentId = '', address = '', pubkeys = [], relays = [];
    ev.tags.forEach(function (tag) {
      if (!Array.isArray(tag)) return;
      if (tag[0] === 'e' && isHex64Fork(tag[1])) {
        if (tag[3] === 'root' && !rootId) rootId = tag[1].toLowerCase();
        if (tag[3] === 'parent' && !parentId) parentId = tag[1].toLowerCase();
        if (typeof tag[2] === 'string' && tag[2].indexOf('wss://') === 0 && relays.indexOf(tag[2]) < 0) relays.push(tag[2]);
      } else if (tag[0] === 'a' && typeof tag[1] === 'string' && !address) {
        address = tag[1];
        if (typeof tag[2] === 'string' && tag[2].indexOf('wss://') === 0 && relays.indexOf(tag[2]) < 0) relays.push(tag[2]);
      } else if (tag[0] === 'p' && isHex64Fork(tag[1])) {
        var pk = tag[1].toLowerCase();
        if (pubkeys.indexOf(pk) < 0) pubkeys.push(pk);
      }
    });
    if (!parentId) return null;
    return { rootId: rootId || parentId, parentId: parentId, address: address, pubkeys: pubkeys, relays: relays };
  }
  function collectForkPubkeys(ev, out) {
    var ft = forkTagsOf(ev);
    if (!ft) return;
    ft.pubkeys.forEach(function (pk) {
      if (out.indexOf(pk) < 0) out.push(pk);
    });
    var addr = parseSongAddress(ft.address);
    if (addr && addr.pubkey && out.indexOf(addr.pubkey) < 0) out.push(addr.pubkey);
  }
  function rawSongObjOf(ev) {
    try {
      var o = JSON.parse((ev && ev.content) || '');
      return o && typeof o === 'object' ? o : null;
    } catch (e) { return null; }
  }
  function rawBpmOf(ev) {
    var o = rawSongObjOf(ev);
    return o && typeof o.bpm === 'number' && isFinite(o.bpm) ? o.bpm : null;
  }
  function rawCollabOf(ev) {
    var o = rawSongObjOf(ev);
    return !!(o && o.collab === true);
  }
  // songs: root..child order (sanitized). bpm/loop from root, cap 8 tracks.
  function mergeForkSongs(songs) {
    if (!songs || !songs.length) return null;
    var tracks = [];
    var layers = [];
    for (var i = 0; i < songs.length; i++) {
      if (!songs[i] || !Array.isArray(songs[i].tracks)) return null;
      var start = tracks.length;
      for (var j = 0; j < songs[i].tracks.length && tracks.length < FORK_MAX_TRACKS; j++) {
        tracks.push(songs[i].tracks[j]);
      }
      var count = tracks.length - start;
      if (count > 0) {
        layers.push({
          index: i,
          title: songs[i].title || '',
          start: start,
          count: count
        });
      }
      if (tracks.length >= FORK_MAX_TRACKS) break;
    }
    if (!tracks.length) return null;
    return {
      title: songs[songs.length - 1].title || songs[0].title || '',
      bpm: songs[0].bpm,
      loop: !!songs[0].loop,
      collab: !!songs[0].collab,
      tracks: tracks,
      forkLayers: layers
    };
  }
  function forkLayerMask(totalTracks, start, end) {
    var mask = [];
    for (var ti = 0; ti < totalTracks; ti++) {
      mask.push(!(ti >= start && ti < end));
    }
    return mask;
  }
  function masksEqual(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (!!a[i] !== !!b[i]) return false;
    }
    return true;
  }
  function buildForkLayerModes(forkSong) {
    if (!forkSong || !Array.isArray(forkSong.forkLayers) || forkSong.forkLayers.length < 2) return [];
    var layers = forkSong.forkLayers;
    var n = forkSong.tracks.length;
    var last = layers[layers.length - 1];
    var list = [];
    function pushMode(id, label, mask, title) {
      if (!mask.some(function (m) { return !m; })) return;
      if (list.some(function (x) { return masksEqual(x.mask, mask); })) return;
      list.push({ id: id, label: label, mask: mask, title: title || '' });
    }
    if (layers.length === 2) {
      pushMode('all', t('forkModeAll'), forkLayerMask(n, 0, n), '');
      pushMode('root', t('forkModeRoot'), forkLayerMask(n, 0, layers[0].count), layers[0].title);
      pushMode('added', t('forkModeAdded'), forkLayerMask(n, last.start, last.start + last.count), last.title);
    } else {
      for (var k = 0; k <= layers.length - 2; k++) {
        var id = k === 0 ? 'root' : ('upto-' + k);
        var label = k === 0 ? t('forkModeRootMulti') : t('forkModeUpTo', { n: k + 1 });
        pushMode(id, label, forkLayerMask(n, 0, layers[k].start + layers[k].count), layers[k].title);
      }
      pushMode('all', t('forkModeAllMulti'), forkLayerMask(n, 0, n), '');
      pushMode('added', t('forkModeAdded'), forkLayerMask(n, last.start, last.start + last.count), last.title);
    }
    return list;
  }
  function forkLayerIndexOfTrack(forkSong, ti) {
    if (!forkSong || !Array.isArray(forkSong.forkLayers)) return -1;
    for (var i = 0; i < forkSong.forkLayers.length; i++) {
      var lyr = forkSong.forkLayers[i];
      if (ti >= lyr.start && ti < lyr.start + lyr.count) return i;
    }
    return -1;
  }
  function applyLiveTrackMutes(mutes) {
    if (!songPlaying || !songPlaying.trackGains || !Array.isArray(mutes)) return;
    songPlaying.liveMutes = mutes.slice();
    var c = songPlaying.ctx || ac();
    var now = c && typeof c.currentTime === 'number' ? c.currentTime : 0;
    for (var i = 0; i < songPlaying.trackGains.length; i++) {
      var tg = songPlaying.trackGains[i];
      if (!tg || !tg.gain) continue;
      var target = mutes[i] ? 0 : 1;
      try {
        if (typeof tg.gain.cancelScheduledValues === 'function') tg.gain.cancelScheduledValues(now);
        if (typeof tg.gain.setTargetAtTime === 'function') tg.gain.setTargetAtTime(target, now, 0.012);
        else if (typeof tg.gain.setValueAtTime === 'function') tg.gain.setValueAtTime(target, now);
        else tg.gain.value = target;
      } catch (e) {}
    }
  }
  function verifyEventIdHash(ev) {
    if (!ev || !isHex64Fork(ev.id) || typeof crypto === 'undefined' || !crypto.subtle || typeof TextEncoder === 'undefined') {
      return Promise.resolve(false);
    }
    var serialized = JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]);
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(serialized)).then(function (buf) {
      var hex = Array.prototype.map.call(new Uint8Array(buf), function (b) {
        return ('0' + b.toString(16)).slice(-2);
      }).join('');
      return hex === String(ev.id).toLowerCase();
    }).catch(function () { return false; });
  }
  function fetchEventByIdFork(id, extraRelays) {
    var urls = readRelays.slice();
    (extraRelays || []).forEach(function (u) { if (urls.indexOf(u) < 0) urls.push(u); });
    return queryRelays(urls, { ids: [id] }).then(function (evs) {
      var hit = null;
      (evs || []).forEach(function (ev) {
        if (ev && String(ev.id || '').toLowerCase() === id) hit = ev;
      });
      if (!hit) return null;
      return verifyEventIdHash(hit).then(function (ok) { return ok ? hit : null; });
    });
  }
  // Returns { status, song, missing, chain } — same contract as the
  // app/card helpers. chain is root..child events when resolved.
  function resolveForkChain(childEv) {
    var childTags = forkTagsOf(childEv);
    if (!childTags) return Promise.resolve({ status: 'not-fork', song: null, missing: false, chain: null });
    var chain = [childEv];
    var seen = {};
    seen[String(childEv.id || '').toLowerCase()] = true;
    var missing = false;
    var reachedRoot = false;
    function step(current) {
      var tags = forkTagsOf(current);
      if (!tags) { reachedRoot = true; return Promise.resolve(); }
      if (chain.length >= FORK_MAX_LEVELS) return Promise.reject(new Error('too-deep'));
      if (seen[tags.parentId]) return Promise.reject(new Error('cycle'));
      return fetchEventByIdFork(tags.parentId, tags.relays).then(function (parent) {
        if (!parent) { missing = true; return; }
        seen[tags.parentId] = true;
        chain.push(parent);
        return step(parent);
      });
    }
    return step(childEv).then(function () {
      var ordered = chain.slice().reverse();
      var songs = [];
      var bpm = null;
      for (var i = 0; i < ordered.length; i++) {
        var raw = rawSongObjOf(ordered[i]);
        var song = raw ? sanitizeSong(raw) : null;
        if (!song) return { status: 'invalid', song: null, missing: false, chain: null };
        var rb = rawBpmOf(ordered[i]);
        if (rb === null) return { status: 'invalid', song: null, missing: false, chain: null };
        if (bpm === null) bpm = rb;
        else if (rb !== bpm) return { status: 'invalid', song: null, missing: false, chain: null };
        songs.push(song);
      }
      if (reachedRoot) {
        if (String(ordered[0].id || '').toLowerCase() !== childTags.rootId) {
          return { status: 'invalid', song: null, missing: false, chain: null };
        }
        if (!rawCollabOf(ordered[0])) {
          return { status: 'invalid', song: null, missing: false, chain: null };
        }
      }
      var merged = mergeForkSongs(songs);
      if (!merged) return { status: 'invalid', song: null, missing: false, chain: null };
      merged.fork = { missing: missing, levels: ordered.length };
      return { status: missing ? 'partial' : 'ok', song: merged, missing: missing, chain: ordered };
    }).catch(function () {
      return { status: 'invalid', song: null, missing: false, chain: null };
    });
  }
  function buildForkPreviewInfo() {
    if (!forkBase || !currentSong) return null;
    var baseCount = forkBase.baseSong && Array.isArray(forkBase.baseSong.tracks) ? forkBase.baseSong.tracks.length : 0;
    var added = [];
    var addedIdx = [];
    currentSong.tracks.forEach(function (tr, ti) {
      if (tr && tr.steps && tr.steps.length) {
        added.push(tr);
        addedIdx.push(ti);
      }
    });
    var merged = mergeForkSongs([forkBase.baseSong, { title: currentSong.title, bpm: forkBase.rawBpm, loop: forkBase.rootSong.loop, tracks: added }]);
    if (!merged) return null;
    var map = [];
    for (var bi = 0; bi < baseCount && map.length < merged.tracks.length; bi++) {
      map.push({ kind: 'base', index: bi });
    }
    for (var ai = 0; ai < addedIdx.length && map.length < merged.tracks.length; ai++) {
      map.push({ kind: 'edit', index: addedIdx[ai] });
    }
    return { song: merged, map: map };
  }
  function buildForkPreviewSong() {
    var info = buildForkPreviewInfo();
    return info ? info.song : null;
  }
  function applyForkModeUI() {
    var bpmIn = $('songBpm');
    var loopIn = $('songLoop');
    var collabIn = $('songCollab');
    var exitBtn = $('songForkExit');
    var forkWrap = $('rollForkBaseWrap');
    var forkCb = $('rollShowForkBase');
    if (forkBase) {
      if (bpmIn) { bpmIn.value = forkBase.rawBpm; bpmIn.disabled = true; }
      if (loopIn) { loopIn.checked = !!forkBase.rootSong.loop; loopIn.disabled = true; }
      if (collabIn) { collabIn.checked = false; collabIn.disabled = true; }
      if (exitBtn) exitBtn.hidden = false;
      syncLoopUI();
    } else {
      if (bpmIn) bpmIn.disabled = false;
      if (loopIn) loopIn.disabled = false;
      if (collabIn) collabIn.disabled = false;
      if (exitBtn) exitBtn.hidden = true;
    }
    if (forkWrap) forkWrap.hidden = !hasForkBaseRoll();
    if (forkCb) forkCb.checked = rollShowForkBase;
    renderForkMutes();
    renderHelperMutes();
    syncOneBarUI();
  }
  function buildForkBase(parentEv, resolved) {
    var ordered = resolved && resolved.chain;
    if (!ordered || !ordered.length || !parentEv) return null;
    var rootEv = ordered[0];
    var rootSong = sanitizeSong(rawSongObjOf(rootEv));
    var rawBpm = rawBpmOf(rootEv);
    if (!rootSong || rawBpm === null) return null;
    var parentSong = sanitizeSong(rawSongObjOf(parentEv));
    return {
      rootEv: rootEv,
      parentEv: parentEv,
      rootId: String(rootEv.id).toLowerCase(),
      parentId: String(parentEv.id).toLowerCase(),
      rootName: dOf(rootEv, 'sfx-song/'),
      parentName: dOf(parentEv, 'sfx-song/'),
      parentTitle: (parentSong && parentSong.title) || '',
      rootSong: rootSong,
      baseSong: resolved.song,
      rawBpm: rawBpm
    };
  }
  function resolveForkParentEvent(parentEv) {
    return resolveForkChain(parentEv).then(function (resolved) {
      if (resolved.status === 'not-fork') {
        if (!rawCollabOf(parentEv)) return { status: 'not-collab', resolved: null };
        var base = sanitizeSong(rawSongObjOf(parentEv));
        if (!base || rawBpmOf(parentEv) === null) return { status: 'invalid', resolved: null };
        base.fork = { missing: false, levels: 1 };
        return { status: 'ok', resolved: { status: 'ok', song: base, missing: false, chain: [parentEv] } };
      }
      if (resolved.status === 'ok') return { status: 'ok', resolved: resolved };
      return { status: resolved.missing ? 'missing' : 'not-collab', resolved: null };
    });
  }
  function syncForkNaddrInputs(val) {
    var next = String(val || '');
    ['songForkNaddr', 'jsonForkNaddr'].forEach(function (id) {
      var el = $(id);
      if (el && el.value !== next) el.value = next;
    });
  }
  function currentSongHasNotes() {
    return !!(currentSong && Array.isArray(currentSong.tracks) && currentSong.tracks.some(function (tr) {
      return tr && Array.isArray(tr.steps) && tr.steps.length > 0;
    }));
  }
  function updateForkStatusBanner(bpmAdjustedFrom) {
    if (!forkBase) return;
    var fst = $('songForkStatus');
    if (!fst) return;
    var baseLabel = forkBase.parentTitle || forkBase.rootSong.title || forkBase.parentName || forkBase.rootName;
    var msg = t('forkActiveNote', { n: baseLabel, bpm: forkBase.rawBpm });
    if (typeof bpmAdjustedFrom === 'number' && isFinite(bpmAdjustedFrom) && bpmAdjustedFrom !== forkBase.rawBpm) {
      msg += t('forkBpmAdjusted', { from: bpmAdjustedFrom, to: forkBase.rawBpm });
    }
    fst.textContent = msg;
    fst.className = 'status ok';
  }
  function exitForkMode() {
    var hadState = !!(forkBase || pendingForkEdit || pendingDraftFork);
    forkLoadSeq++;
    if ($('songForkLoad')) $('songForkLoad').disabled = false;
    forkBase = null;
    forkBaseMutes = [];
    pendingForkEdit = null;
    pendingDraftFork = null;
    if (!hadState) return;
    syncForkNaddrInputs('');
    var fst = $('songForkStatus');
    if (fst) { fst.textContent = ''; fst.className = 'status'; }
    applyForkModeUI();
    syncOneBarUI();
    renderPianoRoll();
  }
  function startForkMode(parentEv, resolved) {
    var fb = buildForkBase(parentEv, resolved);
    if (!fb) return;
    forkBase = fb;
    forkBaseMutes = [];
    pendingForkEdit = null;
    pendingDraftFork = null;
    var baseLabel = forkBase.parentTitle || forkBase.rootSong.title || forkBase.parentName || forkBase.rootName;
    forkLoadInProgress = true;
    loadSong('', {
      title: (forkBase.parentTitle || forkBase.rootSong.title) ? (forkBase.parentTitle || forkBase.rootSong.title) + ' +α' : '',
      bpm: forkBase.rawBpm,
      loop: !!forkBase.rootSong.loop,
      collab: false,
      tracks: [{ wave: 'square', volume: 0.2, steps: [] }]
    }, true);
    forkLoadInProgress = false;
    if ($('songName')) $('songName').value = '';
    songNameVal = '';
    if ($('dvalSong')) $('dvalSong').textContent = 'sfx-song/';
    var parentNaddr = '';
    try { parentNaddr = naddrOf(parentEv.kind || 30078, parentEv.pubkey, dTagOf({ ev: parentEv })); } catch (e) {}
    syncForkNaddrInputs(parentNaddr);
    applyForkModeUI();
    renderSongPreview();
    updateForkStatusBanner();
    var st = $('songEditStatus');
    if (st) {
      st.textContent = t('forkModeNote', { n: baseLabel, bpm: forkBase.rawBpm });
      st.className = 'status ok';
    }
  }
  function attachForkBase(parentEv, resolved) {
    if (!currentSong) return;
    var fb = buildForkBase(parentEv, resolved);
    if (!fb) return;
    var prevBpm = currentSong.bpm;
    forkBase = fb;
    forkBaseMutes = [];
    pendingForkEdit = null;
    pendingDraftFork = null;
    currentSong.bpm = forkBase.rawBpm;
    currentSong.loop = !!forkBase.rootSong.loop;
    currentSong.collab = false;
    var parentNaddr = '';
    try { parentNaddr = naddrOf(parentEv.kind || 30078, parentEv.pubkey, dTagOf({ ev: parentEv })); } catch (e) {}
    syncForkNaddrInputs(parentNaddr);
    applyForkModeUI();
    renderSongPreview();
    renderPianoRoll();
    updateForkStatusBanner(prevBpm);
  }
  function attachForkBaseForEdit(info, statusEl) {
    if (!info) return;
    var seq = ++forkLoadSeq;
    var loadBtn = $('songForkLoad');
    if (loadBtn) loadBtn.disabled = true;
    if (statusEl) { statusEl.textContent = t('forkLoading'); statusEl.className = 'status'; }
    function fetchParentByAddress() {
      var addr = parseSongAddress(info.address);
      var dec = info.naddr ? naddrDecode(info.naddr) : null;
      if (!addr && dec && dec.kind === 30078 && String(dec.identifier || '').indexOf('sfx-song/') === 0) {
        addr = { kind: 30078, pubkey: String(dec.pubkey || '').toLowerCase(), identifier: dec.identifier };
      }
      if (!addr) return Promise.resolve(null);
      var urls = [];
      (info.relays || []).forEach(function (u) { if (urls.indexOf(u) < 0) urls.push(u); });
      (dec && dec.relays || []).forEach(function (u) { if (urls.indexOf(u) < 0) urls.push(u); });
      readRelays.forEach(function (u) { if (urls.indexOf(u) < 0) urls.push(u); });
      return queryRelays(urls, { kinds: [30078], authors: [addr.pubkey], '#d': [addr.identifier], limit: 5 }).then(function (evs) {
        var items = buildGalleryItems(evs, 'sfx-song/', true);
        var item = items.filter(function (it) { return it.ev.pubkey === addr.pubkey; })[0];
        return item && item.song ? item.ev : null;
      }).catch(function () { return null; });
    }
    var byIdPromise = isHex64Fork(info.parentId)
      ? fetchEventByIdFork(info.parentId, info.relays).catch(function () { return null; })
      : Promise.resolve(null);
    byIdPromise.then(function (byIdEv) {
      if (seq !== forkLoadSeq) return { cancelled: true };
      if (byIdEv) {
        return resolveForkParentEvent(byIdEv).then(function (res) {
          if (res.status === 'ok') return { status: 'ok', parentEv: byIdEv, resolved: res.resolved };
          if (res.status === 'missing') {
            return fetchParentByAddress().then(function (byAddrEv) {
              if (byAddrEv && String(byAddrEv.id || '').toLowerCase() !== String(byIdEv.id || '').toLowerCase()) {
                return resolveForkParentEvent(byAddrEv).then(function (res2) {
                  if (res2.status === 'ok') return { status: 'ok', parentEv: byAddrEv, resolved: res2.resolved };
                  return { status: res2.status };
                });
              }
              return { status: res.status };
            });
          }
          return { status: res.status };
        });
      }
      return fetchParentByAddress().then(function (byAddrEv) {
        if (!byAddrEv) return { status: 'not-found' };
        return resolveForkParentEvent(byAddrEv).then(function (res2) {
          if (res2.status === 'ok') return { status: 'ok', parentEv: byAddrEv, resolved: res2.resolved };
          return { status: res2.status };
        });
      });
    }).then(function (outcome) {
      if (!outcome || outcome.cancelled || seq !== forkLoadSeq) return;
      if (loadBtn) loadBtn.disabled = false;
      if (!currentSong) return;
      if (outcome.status === 'ok') {
        attachForkBase(outcome.parentEv, outcome.resolved);
        return;
      }
      var nIn = $('songForkNaddr');
      if (info.naddr && !(nIn && nIn.value)) syncForkNaddrInputs(info.naddr);
      if (statusEl) {
        statusEl.textContent = (outcome.status === 'not-found' || outcome.status === 'missing')
          ? t('forkNotFound') : t('forkNotCollab');
        statusEl.className = 'status err';
      }
    });
  }
  function loadSongEventForEdit(name, song, ev, scroll) {
    loadSong(name, song, scroll);
    currentSongOwnerPubkey = (ev && ev.pubkey) ? String(ev.pubkey).toLowerCase() : null;
    var ft = ev ? forkTagsOf(ev) : null;
    if (!ft) return;
    var addr = parseSongAddress(ft.address);
    var initialNaddr = '';
    if (addr) {
      try { initialNaddr = naddrOf(addr.kind, addr.pubkey, addr.identifier); } catch (e) {}
    }
    pendingForkEdit = {
      parentId: ft.parentId,
      rootId: ft.rootId,
      address: ft.address || '',
      relays: ft.relays || [],
      naddr: initialNaddr
    };
    if (initialNaddr) syncForkNaddrInputs(initialNaddr);
    renderSongPreview();
    attachForkBaseForEdit(pendingForkEdit, $('songForkStatus'));
  }
  function startForkFromNaddr(raw, statusEl, silentOnInvalid, preserveCurrent, opts) {
    function setSt(text, cls) {
      if (statusEl) { statusEl.textContent = text; statusEl.className = cls || 'status'; }
      if (opts && opts.mirrorTo && opts.mirrorTo !== statusEl) {
        opts.mirrorTo.textContent = text;
        opts.mirrorTo.className = cls || 'status';
      }
    }
    var text = String(raw || '').trim();
    if (!text) {
      if (!silentOnInvalid) setSt(t('forkNaddrEmpty'), 'status err');
      return;
    }
    var ref = naddrDecode(text);
    if (!ref || ref.kind !== 30078 || String(ref.identifier || '').indexOf('sfx-song/') !== 0) {
      if (!silentOnInvalid) setSt(t('forkNaddrBad'), 'status err');
      return;
    }
    var msb = $('modeSongBtn');
    if (msb && !msb.classList.contains('on')) msb.click();
    var seq = ++forkLoadSeq;
    var loadBtn = $('songForkLoad');
    if (loadBtn) loadBtn.disabled = true;
    setSt(t('forkLoading'), 'status');
    var urls = (ref.relays && ref.relays.length)
      ? ref.relays.concat(readRelays.filter(function (u) { return ref.relays.indexOf(u) < 0; }))
      : readRelays;
    queryRelays(urls, { kinds: [30078], authors: [ref.pubkey], '#d': [ref.identifier], limit: 5 }).catch(function () {
      return [];
    }).then(function (evs) {
      if (seq !== forkLoadSeq) return null;
      if (loadBtn) loadBtn.disabled = false;
      var items = buildGalleryItems(evs, 'sfx-song/', true);
      var item = items.filter(function (it) { return it.ev.pubkey === ref.pubkey; })[0];
      if (!item || !item.song) {
        setSt(t('forkNotFound'), 'status err');
        return null;
      }
      return resolveForkParentEvent(item.ev).then(function (res) {
        if (seq !== forkLoadSeq) return;
        if (res.status === 'ok') {
          if (preserveCurrent) attachForkBase(item.ev, res.resolved);
          else startForkMode(item.ev, res.resolved);
          if (opts && opts.mirrorTo) mirrorStatus(opts.mirrorTo, $('songForkStatus'));
          return;
        }
        setSt(res.status === 'missing' ? t('forkNotFound') : t('forkNotCollab'), 'status err');
      });
    });
  }
  function initForkFromUrl() {
    if (!$('songStudio')) return;
    var raw = null;
    try { raw = new URLSearchParams(window.location.search).get('fork'); } catch (e) {}
    if (!raw) return;
    startForkFromNaddr(raw, $('songEditStatus'), true);
  }

  /* ================= song player ================= */
  var currentSong = null;
  var currentSongOwnerPubkey = null;
  var currentSongPendingOwnMeta = null;
  var trackMutes = []; // per-track mute, UI-only (not part of song data)
  var forkBaseMutes = []; // per-track mute for forkBase.baseSong.tracks, UI-only
  var songNameVal = '';
  var songPlaying = null; // {nodes:[], trackGains:[], timer:null, btn, singleRoll, song, eventId}
  var galleryPlaySeq = 0; // bumped on every gallery play/stop click; stale fork resolves check it
  var playRange = { on: false, start: 0, end: 0 }; // beats, helper window range loop
  function syncPlayLabels() {
    var lbl = songPlaying ? t('stop') : t('play');
    var pb = $('songPlay'); if (pb) pb.textContent = lbl;
    var hb = $('helperPlay'); if (hb) hb.textContent = lbl;
    var fb = $('floatPlay');
    if (fb) {
      fb.textContent = songPlaying ? '⏹' : '▶';
      fb.setAttribute('title', lbl);
      fb.setAttribute('aria-label', lbl);
    }
  }
  var songGalleryCache = null;
  var singleRollState = null; // { eventId, song, canvas, wrap, muted: [] }

  var SONG_SCHEDULE_AHEAD = 1.5;
  var SONG_LOOP_AHEAD = 0.35;
  var SONG_SCHEDULER_MS = 200;

  function stopSong() {
    if (!songPlaying) return;
    var st = songPlaying;
    songPlaying = null;
    rollPlay = null;
    if (st.timer) clearTimeout(st.timer);
    if (st.rafId && window.cancelAnimationFrame) {
      try { window.cancelAnimationFrame(st.rafId); } catch (e) {}
    }
    if (st.nodes && typeof st.nodes.forEach === 'function') {
      st.nodes.forEach(function (n) { try { n.stop(); } catch (e) {} try { n.disconnect(); } catch (e) {} });
      if (typeof st.nodes.clear === 'function') st.nodes.clear();
    }
    if (st.trackGains) {
      st.trackGains.forEach(function (g) { try { g.disconnect(); } catch (e) {} });
    }
    if (st.btn) st.btn.textContent = t('play');
    if (singleRollState) singleRollState.scrollBeat = 0;
    renderPianoRoll();
    renderSingleSongRoll();
    syncPlayLabels();
  }
  function trackUiState() {
    if (!currentSong) return [];
    return currentSong.tracks.map(function (tr, i) {
      return { wave: tr.wave, vol: tr.volume, mute: !!trackMutes[i] };
    });
  }
  function editorLiveMutesForPlayback(st) {
    if (!st || !st.editorPlay || !st.song || !Array.isArray(st.song.tracks)) return null;
    if (Array.isArray(st.previewTrackMap)) {
      return st.previewTrackMap.map(function (entry) {
        return entry.kind === 'base' ? !!forkBaseMutes[entry.index] : !!trackMutes[entry.index];
      });
    }
    return st.song.tracks.map(function (_tr, ti) { return !!trackMutes[ti]; });
  }
  function syncLiveEditorMutes() {
    if (!songPlaying || !songPlaying.editorPlay) return;
    var m = editorLiveMutesForPlayback(songPlaying);
    if (m) applyLiveTrackMutes(m);
  }
  function playSong(song, btn, opts) {
    // Fork preview: editor playback layers the base chain under the
    // added tracks being edited.
    if (forkBase && song === currentSong && !(opts && opts.forkPreviewDone)) {
      var previewInfo = buildForkPreviewInfo();
      if (previewInfo) {
        var initMutes = previewInfo.map.map(function (entry) {
          return entry.kind === 'base' ? !!forkBaseMutes[entry.index] : !!trackMutes[entry.index];
        });
        playSong(previewInfo.song, btn, {
          mutes: initMutes,
          loopRef: { on: !!forkBase.rootSong.loop },
          forkPreviewDone: true,
          editorPlay: true,
          previewTrackMap: previewInfo.map
        });
        return;
      }
    }
    stopSong();
    if (!song) return;
    var c = ac();
    var isEditorPlay = !!((opts && opts.editorPlay) || (song === currentSong && !(opts && opts.eventId) && !(opts && opts.mutes) && !(bg && bg.active)));
    var mutesArr = (opts && Array.isArray(opts.mutes))
      ? opts.mutes
      : (isEditorPlay ? song.tracks.map(function (_tr, ti) { return !!trackMutes[ti]; }) : null);
    var useLiveMutes = Array.isArray(mutesArr);
    var tempoScale = (isEditorPlay && $('songTempo')) ? parseFloat($('songTempo').value) : 1;
    var beatSec = 60 / (song.bpm * tempoScale);
    var ui = (isEditorPlay && !(opts && opts.forkPreviewDone)) ? trackUiState() : [];
    var start = c.currentTime + 0.05;
    var trackGains = [];
    var notes = [];
    var total = songBeats(song);
    var rStart = 0, rEnd = total, rangeOn = false;
    if (isEditorPlay && playRange.on && playRange.end > playRange.start && playRange.start < total) {
      rStart = Math.max(0, playRange.start);
      rEnd = Math.min(total, playRange.end);
      rangeOn = rEnd > rStart;
      if (!rangeOn) { rStart = 0; rEnd = total; }
    }
    song.tracks.forEach(function (tr, ti) {
      var u = ui[ti] || {};
      if (!useLiveMutes && u.mute) return;
      if (useLiveMutes && typeof c.createGain === 'function') {
        var tg = c.createGain();
        tg.gain.value = mutesArr[ti] ? 0 : 1;
        tg.connect(c.destination);
        trackGains[ti] = tg;
      } else if (useLiveMutes && mutesArr[ti]) {
        return;
      }
      var wave = u.wave || tr.wave;
      var vol = (u.vol !== null && u.vol !== undefined && !isNaN(u.vol)) ? u.vol : tr.volume;
      var clampedVol = Math.min(vol, 0.3);
      var bt = 0;
      tr.steps.forEach(function (n) {
        var ns = bt, ne = bt + n[1];
        bt = ne;
        if (n[0] <= 0 || ne <= rStart || ns >= rEnd) return;
        var cs = Math.max(ns, rStart), ce = Math.min(ne, rEnd);
        notes.push({
          ti: ti,
          startSec: (cs - rStart) * beatSec,
          durSec: (ce - cs) * beatSec,
          freq: n[0],
          wave: wave,
          vol: clampedVol
        });
      });
    });
    notes.sort(function (a, b) { return a.startSec - b.startSec; });

    var cycleDurSec = Math.max((rEnd - rStart) * beatSec, 0.01);
    function shouldLoop() {
      return rangeOn || (opts && opts.loopRef ? !!opts.loopRef.on : ($('songLoop') ? $('songLoop').checked : !!song.loop));
    }

    var st = {
      ctx: c,
      nodes: typeof Set === 'function' ? new Set() : [],
      trackGains: trackGains,
      notes: notes,
      index: 0,
      playStart: start,
      cycleStart: start,
      cycleDurSec: cycleDurSec,
      beatSec: beatSec,
      rStart: rStart,
      rEnd: rEnd,
      shouldLoop: shouldLoop,
      timer: null,
      rafId: null,
      btn: btn || null,
      singleRoll: !!(opts && opts.singleRoll),
      song: song,
      eventId: (opts && opts.eventId) || null,
      editorPlay: isEditorPlay,
      previewTrackMap: (opts && opts.previewTrackMap) || null,
      liveMutes: useLiveMutes ? mutesArr.slice() : null
    };
    var removeNode = function (nd) {
      if (nd && st.nodes && typeof st.nodes.delete === 'function') st.nodes.delete(nd);
    };
    function scheduleTick() {
      if (songPlaying !== st) return;
      var now = c.currentTime;
      var horizon = now + SONG_SCHEDULE_AHEAD;
      var loopHorizon = now + SONG_LOOP_AHEAD;

      while (true) {
        if (st.index >= st.notes.length) {
          var cycleEnd = st.cycleStart + st.cycleDurSec;
          if (!st.shouldLoop() || cycleEnd > loopHorizon) break;
          st.cycleStart = cycleEnd;
          st.index = 0;
          continue;
        }
        var note = st.notes[st.index];
        var when = st.cycleStart + note.startSec;
        if (when > horizon) break;
        st.index += 1;

        var startAt = Math.max(when, now + 0.01);
        var rem = note.durSec - (startAt - when);
        if (rem <= 0) continue;
        var dest = st.trackGains[note.ti] || null;
        var nd = note.wave === 'noise'
          ? noiseHit(Math.max(rem, 0.03), startAt, note.vol, dest, removeNode)
          : tone(note.freq, rem, startAt, note.wave, note.vol, dest, removeNode);
        if (nd) {
          if (typeof st.nodes.add === 'function') st.nodes.add(nd);
          else st.nodes.push(nd);
        }
      }

      if (!st.shouldLoop() && now >= st.cycleStart + st.cycleDurSec + 0.05) {
        stopSong();
        return;
      }
      st.timer = setTimeout(scheduleTick, SONG_SCHEDULER_MS);
    }

    songPlaying = st;
    rollPlay = { beatSec: beatSec, totalBeats: rEnd, startBeat: rStart };
    scheduleTick();
    if (((!bg || !bg.active) && $('songMode') && $('songMode').style.display !== 'none' && $('songRoll'))
        || (singleRollState && singleRollState.canvas && singleRollState.canvas.isConnected)) {
      if (window.requestAnimationFrame) st.rafId = requestAnimationFrame(rollTick);
    }
    if (btn) btn.textContent = t('stop');
    syncPlayLabels();
    // The gallery may have re-rendered while a fork chain was resolving,
    // detaching the clicked button; re-render so the visible button binds
    // to this playback (stop label + stop-on-click). If the song is no
    // longer visible (filtered out meanwhile), stop instead of playing
    // with no stop button on screen.
    if (btn && !btn.isConnected && st.eventId) {
      if (songGalleryLast) {
        renderSongGallery(songGalleryLast.songs, songGalleryLast.names, songGalleryLast.single);
      }
      if (songPlaying === st && (!st.btn || !st.btn.isConnected)) stopSong();
    }
  }
  function renderTrackControls() {
    var box = $('trackControls');
    if (!box) return;
    box.innerHTML = '';
    if (!currentSong || !currentSong.tracks.length) return;
    if (songEdit.track >= currentSong.tracks.length) songEdit.track = 0;
    var i = songEdit.track, tr = currentSong.tracks[i];
    var trVar = 'var(' + TRACK_COLOR_VARS[i % TRACK_COLOR_VARS.length] + ')';
    var row = document.createElement('div');
    row.className = 'trackctl';
    var nm = document.createElement('span');
    nm.className = 'tnm';
    nm.style.color = trVar;
    nm.textContent = t('trackN', { n: i + 1 });
    row.appendChild(nm);
    if (tr.wave !== 'noise') {
      var sel = document.createElement('select');
      sel.className = 'twave';
      ['square', 'triangle', 'sine', 'sawtooth'].forEach(function (w) {
        var op = document.createElement('option');
        op.value = w; op.textContent = w;
        if (w === tr.wave) op.selected = true;
        sel.appendChild(op);
      });
      sel.onchange = function () { tr.wave = sel.value; renderSongPreview(); renderSongEditor(); renderPianoRoll(); };
      row.appendChild(sel);
    } else {
      var wv = document.createElement('span');
      wv.textContent = 'noise';
      row.appendChild(wv);
    }
    var vl = document.createElement('span');
    vl.className = 'clbl';
    vl.textContent = t('volume');
    var rng = document.createElement('input');
    rng.type = 'range'; rng.className = 'tvol';
    rng.min = '0.01'; rng.max = '0.3'; rng.step = '0.01'; rng.value = tr.volume;
    rng.style.accentColor = trVar;
    rng.oninput = function () { tr.volume = parseFloat(rng.value); renderSongPreview(); };
    var ml = document.createElement('label');
    ml.className = 'relaylbl';
    var mc = document.createElement('input');
    mc.type = 'checkbox'; mc.className = 'tmute';
    mc.checked = !!trackMutes[i];
    mc.style.accentColor = trVar;
    mc.onchange = function () {
      trackMutes[i] = mc.checked;
      renderHelperMutes();
      syncLiveEditorMutes();
      renderPianoRoll(songPlaying && !songPlaying.singleRoll ? currentPlayBeat() : null);
    };
    ml.appendChild(mc);
    ml.appendChild(document.createTextNode(' ' + t('mute')));
    row.appendChild(vl); row.appendChild(rng); row.appendChild(ml);
    box.appendChild(row);
    var del = $('songDelTrack'); if (del) del.disabled = currentSong.tracks.length <= 1;
    renderHelperMutes();
  }
  function syncSongOpenBeginnerBtn() {
    var btn = $('songOpenBeginner');
    if (!btn) return;
    btn.hidden = !(currentSong && !forkBase && !pendingForkEdit && typeof parseBeginnerSong === 'function' && parseBeginnerSong(currentSong));
  }
  function renderSongPreview() {
    syncSongOpenBeginnerBtn();
    if (!$('songJson')) return;
    var hint = $('songPubHint');
    if (hint) {
      var rawSongName = $('songName') ? $('songName').value.trim() : '';
      hint.textContent = !myPubkey ? t('pubNeedConnect')
        : !currentSong ? t('songEmptyPub')
        : rawSongName && !songNameVal ? t('pubNeedSlug')
        : !songNameVal ? t('pubNeedSongName') : '';
    }
    if (!currentSong) { $('songJson').textContent = ''; return; }
    $('songJson').textContent =
      '// ' + t('songContentComment') + ' (kind:30078, d="sfx-song/' + songNameVal + '")\n' +
      fmtSongText(currentSong);
    var pub = $('songPublish');
    if (pub) pub.disabled = !(myPubkey && currentSong && songNameVal);
    saveSongDraft();
  }
  function parseMml(src) {
    var text = String(src || '').replace(/\/\/[^\n]*/g, ' ');
    // mmlsp style: trackN { ... } blocks (track0 holds definitions and is skipped)
    function extractTracks(t) {
      var re = /track\s*(\d+)\s*\{/gi, m, blocks = [], found = false;
      while ((m = re.exec(t))) {
        found = true;
        var num = parseInt(m[1], 10), depth = 1, i = re.lastIndex, start = i;
        while (i < t.length && depth > 0) { if (t[i] === '{') depth++; else if (t[i] === '}') depth--; i++; }
        blocks.push({ num: num, body: t.slice(start, i - 1) });
        re.lastIndex = i;
      }
      if (!found) return null;
      blocks.sort(function (a, b) { return a.num - b.num; });
      return blocks.filter(function (b) { return b.num > 0; }).map(function (b) { return b.body; });
    }
    // [ ... ]n loops; a top-level ':' marks the part skipped on the final pass
    function expand(s) {
      var out = '', i = 0;
      while (i < s.length) {
        if (s[i] === '[') {
          var depth = 1, j = i + 1;
          while (j < s.length && depth > 0) { if (s[j] === '[') depth++; else if (s[j] === ']') depth--; j++; }
          if (depth !== 0) { out += s[i]; i++; continue; }
          var body = expand(s.slice(i + 1, j - 1));
          var m = /^(\d+)/.exec(s.slice(j));
          var cnt = m ? parseInt(m[1], 10) : 2;
          var colon = body.indexOf(':');
          var main = colon >= 0 ? body.slice(0, colon) : body;
          var tail = colon >= 0 ? body.slice(colon + 1) : '';
          if (cnt === 0) { out += main + tail; }
          else {
            if (cnt > 64) cnt = 64;
            for (var k = 0; k < cnt - 1; k++) out += main + tail;
            out += main;
          }
          i = j + (m ? m[1].length : 0);
        } else { out += s[i]; i++; }
      }
      return out;
    }
    var segments = extractTracks(text) || text.split(';');
    var waves = ['square', 'square', 'triangle', 'noise'];
    var bpm = 120, bpmSet = false, tracks = [], dropped = 0;
    function beatsOf(lenNum, dots) { var b = 4 / lenNum, add = b; for (var d = 0; d < dots; d++) { add /= 2; b += add; } return Math.round(b * 1000) / 1000; }
    segments.forEach(function (rawSeg) {
      var seg = expand(String(rawSeg).toUpperCase());
      var steps = [], oct = 4, defLen = 4, vol = null, lastEv = -1, i = 0;
      while (i < seg.length) {
        var c = seg[i];
        if (c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === ',') { i++; continue; }
        if (c === '@') { // tone / envelope selectors and definitions: skip token (+ {..} block)
          var ja = i + 1;
          while (ja < seg.length && /[A-Z]/.test(seg[ja])) ja++;
          while (ja < seg.length && /[0-9]/.test(seg[ja])) ja++;
          if (seg[ja] === '{') { var dep = 1; ja++; while (ja < seg.length && dep > 0) { if (seg[ja] === '{') dep++; else if (seg[ja] === '}') dep--; ja++; } }
          i = ja; continue;
        }
        if (c === '$') { var jm = seg.indexOf('$', i + 1); i = jm < 0 ? i + 1 : jm + 1; continue; }
        if (c === 'T') { var mt = /^T(\d+)/.exec(seg.slice(i)); if (mt) { if (!bpmSet) { bpm = parseInt(mt[1], 10); bpmSet = true; } i += mt[0].length; } else i++; continue; }
        if (c === 'L') { var ml = /^L(\d+)/.exec(seg.slice(i)); if (ml) { defLen = parseInt(ml[1], 10) || 4; i += ml[0].length; } else i++; continue; }
        if (c === 'O') { var mo = /^O(\d)/.exec(seg.slice(i)); if (mo) { oct = parseInt(mo[1], 10); i += mo[0].length; } else i++; continue; }
        if (c === '>') { oct = Math.min(9, oct + 1); i++; continue; }
        if (c === '<') { oct = Math.max(0, oct - 1); i++; continue; }
        if (c === 'V') { var mv = /^V(\d+)/.exec(seg.slice(i)); if (mv) { if (vol === null) vol = parseInt(mv[1], 10); i += mv[0].length; } else i++; continue; }
        if (c === '(') { // portamento group: one step with the starting note, so it stays editable
          var close = seg.indexOf(')', i);
          if (close < 0) { i++; continue; }
          var im = /([A-G])([#+-])?/.exec(seg.slice(i + 1, close));
          var jp = close + 1;
          var mnp = /^(\d+)/.exec(seg.slice(jp));
          var lenP = mnp ? parseInt(mnp[1], 10) : defLen;
          if (mnp) jp += mnp[1].length;
          var dotsP = 0; while (seg[jp] === '.') { dotsP++; jp++; }
          if (im) {
            var semiP = NOTE_SEMI[im[1]] + (im[2] === '#' || im[2] === '+' ? 1 : im[2] === '-' ? -1 : 0);
            steps.push([Math.round(midiToFreq((oct + 1) * 12 + semiP) * 100) / 100, beatsOf(lenP, dotsP)]);
            lastEv = steps.length - 1;
          }
          i = jp; continue;
        }
        if ('CDEFGABR'.indexOf(c) >= 0) {
          var j = i + 1, acc = 0;
          if (seg[j] === '#' || seg[j] === '+') { acc = 1; j++; } else if (seg[j] === '-') { acc = -1; j++; }
          var mn = /^(\d+)/.exec(seg.slice(j));
          var lenNum = mn ? parseInt(mn[1], 10) : defLen;
          if (mn) j += mn[1].length;
          var dots = 0; while (seg[j] === '.') { dots++; j++; }
          if (c === 'R') steps.push([0, beatsOf(lenNum, dots)]);
          else steps.push([Math.round(midiToFreq((oct + 1) * 12 + NOTE_SEMI[c] + acc) * 100) / 100, beatsOf(lenNum, dots)]);
          lastEv = steps.length - 1;
          i = j; continue;
        }
        if (c === '&' || c === '^') {
          var j2 = i + 1;
          while (seg[j2] === ' ') j2++;
          if (lastEv >= 0 && seg[j2] === '(') {
            var close2 = seg.indexOf(')', j2);
            if (close2 >= 0) {
              var k2 = close2 + 1;
              var mn4 = /^(\d+)/.exec(seg.slice(k2));
              var len4 = mn4 ? parseInt(mn4[1], 10) : defLen;
              if (mn4) k2 += mn4[1].length;
              var dots4 = 0; while (seg[k2] === '.') { dots4++; k2++; }
              steps[lastEv][1] = Math.round((steps[lastEv][1] + beatsOf(len4, dots4)) * 1000) / 1000;
              i = k2; continue;
            }
          }
          if (lastEv >= 0 && 'CDEFGABR'.indexOf(seg[j2]) >= 0) {
            var k = j2 + 1;
            if (seg[k] === '#' || seg[k] === '+' || seg[k] === '-') k++;
            var mn2 = /^(\d+)/.exec(seg.slice(k));
            var len2 = mn2 ? parseInt(mn2[1], 10) : defLen;
            if (mn2) k += mn2[1].length;
            var dots2 = 0; while (seg[k] === '.') { dots2++; k++; }
            steps[lastEv][1] = Math.round((steps[lastEv][1] + beatsOf(len2, dots2)) * 1000) / 1000;
            i = k; continue;
          }
          i++; continue;
        }
        i++;
      }
      if (!steps.length) return;
      if (tracks.length >= 4) { dropped++; return; }
      var wave = waves[tracks.length];
      if (wave === 'noise') steps = steps.map(function (n) { return [n[0] > 0 ? 1 : 0, n[1]]; });
      var volume = vol === null ? 0.2 : Math.max(0.02, Math.min(0.3, Math.round((vol / 15) * 0.25 * 100) / 100));
      tracks.push({ wave: wave, volume: volume, steps: steps });
    });
    if (!tracks.length) return null;
    return { song: { version: 1, title: '', bpm: Math.max(40, Math.min(300, bpm)), loop: false, tracks: tracks }, dropped: dropped };
  }
  // MML / JSON import fills the added tracks in fork mode: keep the
  // fork base and re-pin bpm/loop to the root after loading.
  function preserveForkAroundLoad(loadFn) {
    var fb = forkBase;
    var prevInProgress = forkLoadInProgress;
    if (fb) forkLoadInProgress = true;
    try { loadFn(); } finally { forkLoadInProgress = prevInProgress; }
    if (fb && currentSong) {
      var loadedBpm = currentSong.bpm;
      forkBase = fb;
      currentSong.bpm = fb.rawBpm;
      currentSong.loop = !!fb.rootSong.loop;
      currentSong.collab = false;
      if ($('songBpm')) $('songBpm').value = fb.rawBpm;
      if ($('songLoop')) $('songLoop').checked = !!fb.rootSong.loop;
      if ($('songCollab')) $('songCollab').checked = false;
      applyForkModeUI();
      renderSongPreview();
      renderPianoRoll();
      updateForkStatusBanner(loadedBpm);
    }
  }
  function loadSong(name, song, scroll) {
    if (!forkLoadInProgress) exitForkMode();
    currentSongOwnerPubkey = null;
    currentSongPendingOwnMeta = null;
    currentSong = song;
    trackMutes = [];
    rollSel = null;
    rollUndoStack = [];
    songNameVal = slugify(name) || '';
    if ($('songName')) $('songName').value = songNameVal;
    if ($('songTitle')) $('songTitle').value = song.title || '';
    if ($('dvalSong')) $('dvalSong').textContent = 'sfx-song/' + songNameVal;
    if ($('songLoop')) $('songLoop').checked = !!song.loop;
    if ($('songCollab')) $('songCollab').checked = !!song.collab;
    syncLoopUI();
    if ($('songBpm')) $('songBpm').value = song.bpm;
    renderTrackControls();
    renderSongEditor();
    renderSongPreview();
    renderPianoRoll();
    updateRollButtons();
    songFloatClamp();
    var st = $('songEditStatus');
    if (st) {
      var beats = songBeats(song);
      st.textContent = t('songLoaded', { n: song.title || songNameVal || (lang === 'en' ? 'Untitled' : '無題'), t: song.tracks.length, b: Math.round(beats), s: Math.round(beats * 60 / song.bpm) });
      st.className = 'status ok';
    }
    if (scroll && $('songStudio')) $('songStudio').scrollIntoView({ behavior: 'smooth' });
  }

  // Parse pasted JSON: either a pack/song content object, or a whole
  // kind:30078 event whose d tag (sfx-pack/… / sfx-song/…) hints the type
  // and gives the registered name. Returns { obj, name, hint, ev } or null
  // after reporting the error into st.
  function parseJsonImport(rawText, st) {
    var raw = String(rawText || '').trim();
    function fail(key) {
      if (st) { st.textContent = t(key); st.className = 'status err'; }
      return null;
    }
    if (!raw) return fail('jsonEmpty');
    var obj;
    try { obj = JSON.parse(raw); } catch (e) { return fail('jsonBad'); }
    var name = '', hint = '', rawEv = null;
    if (obj && typeof obj.content === 'string') {
      rawEv = obj;
      (obj.tags || []).forEach(function (tg) {
        if (!tg || tg[0] !== 'd') return;
        var d = String(tg[1] || '');
        if (d.indexOf('sfx-pack/') === 0) { hint = 'pack'; name = d.slice('sfx-pack/'.length); }
        else if (d.indexOf('sfx-song/') === 0) { hint = 'song'; name = d.slice('sfx-song/'.length); }
      });
      try { obj = JSON.parse(obj.content); } catch (e) { return fail('contentBad'); }
    }
    return { obj: obj, name: name, hint: hint, ev: rawEv };
  }
  function mirrorStatus(st, editSt) {
    if (st && editSt && st !== editSt) { st.textContent = editSt.textContent; st.className = editSt.className; }
  }
  function loadPackFromJsonText(rawText, st, noScroll) {
    var parsed = parseJsonImport(rawText, st);
    if (!parsed) return false;
    var pack = sanitizePack(parsed.obj);
    if (!pack) {
      if (st) { st.textContent = t('packBad'); st.className = 'status err'; }
      return false;
    }
    loadPackIntoEditor(parsed.name, pack, noScroll);
    mirrorStatus(st, $('editStatus'));
    return true;
  }
  // Common import box above the mode tabs: detect pack vs song from the
  // content (event d tag first, then tracks/sounds shape), switch to that
  // tab, and load. The status message names what was loaded where.
  function loadAnyJsonText(rawText, st, forkNaddrRaw) {
    var forkNaddr = String(forkNaddrRaw || '').trim();
    if (!String(rawText || '').trim() && forkNaddr) {
      startForkFromNaddr(forkNaddr, $('songForkStatus'), false, currentSongHasNotes(), { mirrorTo: st });
      return true;
    }
    var parsed = parseJsonImport(rawText, st);
    if (!parsed) return false;
    var obj = parsed.obj;
    var order;
    if (parsed.hint) order = [parsed.hint, parsed.hint === 'pack' ? 'song' : 'pack'];
    else if (obj && Array.isArray(obj.tracks)) order = ['song', 'pack'];
    else order = ['pack', 'song'];
    for (var i = 0; i < order.length; i++) {
      if (order[i] === 'song') {
        var song = sanitizeSong(obj);
        if (!song) continue;
        var currentParentNaddr = '';
        if (forkBase && forkBase.parentEv) {
          try { currentParentNaddr = naddrOf(forkBase.parentEv.kind || 30078, forkBase.parentEv.pubkey, dTagOf({ ev: forkBase.parentEv })); } catch (e) {}
        }
        var sameNormFork = !!(forkNaddr && currentParentNaddr && forkNaddr.replace(/^nostr:/i, '').trim() === currentParentNaddr);
        var needAttachFork = !!(forkNaddr && !sameNormFork);
        if (needAttachFork) {
          var decFork = naddrDecode(forkNaddr);
          if (!decFork || decFork.kind !== 30078 || String(decFork.identifier || '').indexOf('sfx-song/') !== 0) {
            if (st) { st.textContent = t('forkNaddrBad'); st.className = 'status err'; }
            return false;
          }
        }
        var ms = $('modeSongBtn');
        if (ms && !ms.classList.contains('on')) ms.click();
        var preserveName = (forkBase || forkNaddr) && !parsed.name;
        var effectiveName = parsed.name || (preserveName && $('songName') ? slugify($('songName').value) : '');
        if (needAttachFork) {
          loadSong(effectiveName, song, false);
          syncForkNaddrInputs(forkNaddr);
          startForkFromNaddr(forkNaddr, $('songForkStatus'), false, true, { mirrorTo: st });
          return true;
        }
        if (parsed.ev && forkTagsOf(parsed.ev)) {
          loadSongEventForEdit(effectiveName, song, parsed.ev, false);
        } else {
          preserveForkAroundLoad(function () { loadSong(effectiveName, song, false); });
        }
        mirrorStatus(st, forkBase ? $('songForkStatus') : $('songEditStatus'));
        return true;
      }
      var pack = sanitizePack(obj);
      if (!pack) continue;
      var mp = $('modePackBtn');
      if (mp && !mp.classList.contains('on')) mp.click();
      loadPackIntoEditor(parsed.name, pack, true);
      mirrorStatus(st, $('editStatus'));
      return true;
    }
    if (st) { st.textContent = t('jsonUnknown'); st.className = 'status err'; }
    return false;
  }
  function initJsonImport() {
    if ($('jsonForkNaddr')) {
      $('jsonForkNaddr').addEventListener('input', function () {
        if ($('songForkNaddr')) $('songForkNaddr').value = $('jsonForkNaddr').value;
      });
      $('jsonForkNaddr').addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && $('jsonPasteLoad')) {
          e.preventDefault();
          $('jsonPasteLoad').click();
        }
      });
    }
    if (!$('jsonPasteLoad')) return;
    $('jsonPasteLoad').onclick = function () {
      loadAnyJsonText($('jsonPasteBox').value, $('jsonImportStatus'), $('jsonForkNaddr') ? $('jsonForkNaddr').value : '');
    };
  }

  function initSongStudio() {
    if (!$('songStudio')) return;
    if ($('songMmlLoad')) $('songMmlLoad').onclick = function () {
      var st = $('songMmlStatus');
      var raw = ($('songMmlBox').value || '').trim();
      if (!raw) { st.textContent = t('jsonEmpty'); st.className = 'status err'; return; }
      var res = parseMml(raw);
      var song = res && sanitizeSong(res.song);
      if (!song) { st.textContent = t('mmlBad'); st.className = 'status err'; return; }
      var ttl2 = $('songTitle').value.trim();
      if (ttl2) song.title = ttl2;
      preserveForkAroundLoad(function () { loadSong(slugify($('songName').value), song, false); });
      var nn = 0;
      song.tracks.forEach(function (tr) { tr.steps.forEach(function (x) { if (x[0] > 0) nn++; }); });
      st.textContent = t('mmlDone', { t: song.tracks.length, n: nn }) + (res.dropped ? ' ' + t('mmlDropped') : '');
      st.className = 'status ok';
    };
    if ($('songName')) $('songName').oninput = function () {
      currentSongPendingOwnMeta = null;
      songNameVal = slugify($('songName').value);
      if ($('dvalSong')) $('dvalSong').textContent = 'sfx-song/' + songNameVal;
      renderSongPreview();
    };
    if ($('songTitle')) $('songTitle').oninput = function () {
      if (currentSong) { currentSong.title = $('songTitle').value.trim(); renderSongPreview(); }
      else saveSongDraft();
    };
    $('songPlay').onclick = function () {
      galleryPlaySeq++;
      if (songPlaying) { stopSong(); return; }
      if (!currentSong) return;
      playSong(currentSong, $('songPlay'));
    };
    if ($('songLoop')) $('songLoop').onchange = function () {
      if (currentSong) { currentSong.loop = $('songLoop').checked; renderSongPreview(); }
    };
    if ($('songCollab')) $('songCollab').onchange = function () {
      if (currentSong) { currentSong.collab = $('songCollab').checked; renderSongPreview(); }
    };
    if ($('songTempo')) $('songTempo').oninput = syncTempoUI;
    if ($('songForkLoad') && $('songForkNaddr')) {
      $('songForkNaddr').addEventListener('input', function () {
        if ($('jsonForkNaddr')) $('jsonForkNaddr').value = $('songForkNaddr').value;
      });
      var triggerForkFromInput = function () {
        var raw = $('songForkNaddr').value;
        var normRaw = String(raw || '').trim().replace(/^nostr:/i, '').trim();
        var normPending = pendingForkEdit ? String(pendingForkEdit.naddr || '').trim().replace(/^nostr:/i, '').trim() : '';
        var keepCurrent = currentSongHasNotes() || !!(pendingForkEdit && currentSong && normPending && normRaw === normPending);
        startForkFromNaddr(raw, $('songForkStatus'), false, keepCurrent);
      };
      $('songForkLoad').onclick = triggerForkFromInput;
      $('songForkNaddr').addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          triggerForkFromInput();
        }
      });
    }
    if ($('songForkExit')) {
      $('songForkExit').onclick = function () {
        exitForkMode();
        syncForkNaddrInputs('');
        var st = $('songEditStatus');
        if (st) { st.textContent = ''; st.className = 'status'; }
        renderSongPreview();
      };
    }
    if ($('songOpenJsonImport')) {
      $('songOpenJsonImport').onclick = function () {
        var det = $('jsonImport');
        if (det) {
          det.open = true;
          try { det.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
        }
        var box = $('jsonPasteBox');
        if (box && typeof box.focus === 'function') {
          try { box.focus(); } catch (e) {}
        }
      };
    }
    if ($('songOpenBeginner')) {
      $('songOpenBeginner').onclick = function () {
        if (!currentSong || forkBase || pendingForkEdit) return;
        loadSongIntoBeginner(currentSong, {
          name: songNameVal,
          collab: !!currentSong.collab,
          ownerPubkey: currentSongOwnerPubkey,
          scroll: true
        });
      };
    }
    $('songPublish').onclick = function () {
      var st = $('songPubStatus');
      if (!myPubkey) return;
      if (!currentSong) { st.textContent = t('songEmptyPub'); st.className = 'status err'; return; }
      var totalSteps = currentSong.tracks.reduce(function (a, tr) { return a + tr.steps.length; }, 0);
      if (!totalSteps) { st.textContent = t('songBad'); st.className = 'status err'; return; }
      if (!songNameVal) { st.textContent = t('nameRequired'); st.className = 'status err'; return; }
      var urls = checkedUrls('songPubRelay');
      if (!urls.length) { st.textContent = t('pickRelay'); st.className = 'status err'; return; }
      var ev = {
        kind: 30078,
        created_at: Math.floor(Date.now() / 1000),
        tags: [['d', 'sfx-song/' + songNameVal], ['t', 'nokakoi-sfx'], ['t', 'sfx-song']],
        content: JSON.stringify(songObject(currentSong))
      };
      var prePublish = Promise.resolve(true);
      if (forkBase) {
        var addedTracks = currentSong.tracks.filter(function (tr) { return tr.steps && tr.steps.length; });
        if (!addedTracks.length) { st.textContent = t('forkNeedTrack'); st.className = 'status err'; return; }
        var sameAsRoot = myPubkey === forkBase.rootEv.pubkey && songNameVal === forkBase.rootName;
        var sameAsParent = myPubkey === forkBase.parentEv.pubkey && songNameVal === forkBase.parentName;
        if (sameAsRoot || sameAsParent) {
          st.textContent = t('forkSameName'); st.className = 'status err'; return;
        }
        var hint = urls[0] || readRelays[0] || '';
        var forkContent = { version: 1 };
        if (currentSong.title) forkContent.title = currentSong.title;
        forkContent.bpm = forkBase.rawBpm;
        if (forkBase.rootSong.loop) forkContent.loop = true;
        forkContent.tracks = addedTracks;
        ev.content = JSON.stringify(forkContent);
        ev.tags.push(['e', forkBase.rootId, hint, 'root']);
        ev.tags.push(['e', forkBase.parentId, hint, 'parent']);
        ev.tags.push(['a', '30078:' + forkBase.parentEv.pubkey + ':' + dTagOf({ ev: forkBase.parentEv }), hint]);
        ev.tags.push(['p', forkBase.parentEv.pubkey]);
        if (forkBase.rootEv.pubkey !== forkBase.parentEv.pubkey) ev.tags.push(['p', forkBase.rootEv.pubkey]);
        // JP-04: re-fetch the root's latest version and confirm collab.
        prePublish = queryRelays(readRelays, {
          kinds: [30078], authors: [forkBase.rootEv.pubkey], '#d': [dTagOf({ ev: forkBase.rootEv })], limit: 5
        }).then(function (evs) {
          var latest = null;
          (evs || []).forEach(function (e2) {
            if (e2.pubkey === forkBase.rootEv.pubkey && (!latest || e2.created_at > latest.created_at)) latest = e2;
          });
          return !!latest && rawCollabOf(latest);
        }).catch(function () { return false; });
      }
      prePublish.then(function (collabOk) {
        if (!collabOk) { st.textContent = t('forkNotCollab'); st.className = 'status err'; return false; }
        return confirmOverwrite('sfx-song/' + songNameVal, st);
      }).then(function (ok) {
        if (!ok) { st.textContent = t('pubCanceled'); st.className = 'status err'; return; }
        st.textContent = t('signing');
        st.className = 'status';
        return window.nostr.signEvent(ev);
      }).then(function (signed) {
        if (!signed) return;
        st.textContent = t('publishing');
        return Promise.all(urls.map(function (u) { return publishOne(u, signed); })).then(function (rs) {
          var okCount = renderPublishResult(st, rs);
          st.className = 'status ' + (okCount ? 'ok' : 'err');
          if (okCount) runSongSearch();
        });
      }, function () {
        st.textContent = t('signCanceled');
        st.className = 'status err';
      });
    };
    if ($('copySong')) $('copySong').onclick = function () {
      var st = $('songCopyStatus');
      if (!currentSong) {
        if (st) { st.textContent = t('songEmptyPub'); st.className = 'status err'; }
        return;
      }
      copyTextWithStatus(fmtSongText(currentSong), st, 'songCopied');
    };
    if ($('songSearch')) $('songSearch').onclick = runSongSearch;
    renderSongPreview();
    if ($('songGalleryList')) runSongSearch();
  }

  /* ================= song gallery ================= */
  var songGalleryLast = null; // last renderSongGallery args, for re-binding the play button after a re-render
  var forkResolveCache = {}; // keyed by lowercase ev.id, caches only verified 'ok' fork resolutions
  function hydrateForkFromCache(item, ev) {
    if (!item || item._forkStatus || !ev) return;
    var cached = forkResolveCache[String(ev.id || '').toLowerCase()];
    if (!cached) return;
    item._forkStatus = cached.status;
    item._forkSong = cached.song;
    item._forkChain = cached.chain;
    if (cached.song) {
      if (!item._forkMode) item._forkMode = 'all';
      if (!Array.isArray(item._forkMutes) || item._forkMutes.length !== cached.song.tracks.length) {
        item._forkMutes = cached.song.tracks.map(function () { return false; });
      }
    }
  }
  function ensureForkResolved(item, ev) {
    hydrateForkFromCache(item, ev);
    if (item._forkStatus) return Promise.resolve(item);
    if (item._forkPromise) return item._forkPromise;
    item._forkResolving = true;
    item._forkPromise = resolveForkChain(ev).then(function (resolved) {
      item._forkResolving = false;
      item._forkPromise = null;
      item._forkStatus = resolved.status;
      item._forkChain = Array.isArray(resolved.chain) ? resolved.chain : null;
      if (resolved.status === 'ok' || resolved.status === 'partial') {
        item._forkSong = resolved.song;
        if (item._forkSong) item._forkSong.forkChain = item._forkChain;
        if (!item._forkMode) item._forkMode = 'all';
        if (!Array.isArray(item._forkMutes) || item._forkMutes.length !== resolved.song.tracks.length) {
          item._forkMutes = resolved.song.tracks.map(function () { return false; });
        }
        if (resolved.status === 'ok' && ev && ev.id) {
          forkResolveCache[String(ev.id).toLowerCase()] = {
            status: resolved.status,
            song: resolved.song,
            chain: item._forkChain
          };
        }
      } else {
        item._forkSong = null;
      }
      return item;
    }).catch(function () {
      item._forkResolving = false;
      item._forkPromise = null;
      item._forkStatus = 'invalid';
      item._forkSong = null;
      item._forkChain = null;
      return item;
    });
    return item._forkPromise;
  }
  function buildSongLookupIndex(songs) {
    var byId = {};
    var byAddr = {};
    (songs || []).forEach(function (it) {
      if (!it || !it.ev) return;
      var id = String(it.ev.id || '').toLowerCase();
      if (id) byId[id] = it;
      var d = dTagOf(it);
      if (d && it.ev.pubkey) {
        byAddr['30078:' + String(it.ev.pubkey).toLowerCase() + ':' + d] = it;
      }
    });
    return { byId: byId, byAddr: byAddr };
  }
  function forkOriginEntryFromEvent(ancEv, ancSong) {
    var ancD = dTagOf({ ev: ancEv });
    var ancSlug = ancD.indexOf('sfx-song/') === 0 ? ancD.slice('sfx-song/'.length) : ancD;
    var parsedSong = ancSong !== undefined ? ancSong : sanitizeSong(rawSongObjOf(ancEv));
    var ancTitle = (parsedSong && parsedSong.title) || ancSlug || '';
    var ancHref = ancD ? galleryUrlForRef(ancEv.kind || 30078, ancEv.pubkey, ancD) : '';
    return {
      title: ancTitle,
      slug: ancSlug,
      pubkey: String(ancEv.pubkey || '').toLowerCase(),
      href: ancHref
    };
  }
  function resolveForkOriginEntries(item, ev, evForkTags, songIndex) {
    if (!evForkTags || (item && item._forkStatus === 'invalid')) {
      return { entries: [], incomplete: false };
    }
    if (item && Array.isArray(item._forkChain) && item._forkChain.length >= 2) {
      var resolvedEntries = item._forkChain.slice(0, -1).map(function (ancEv) {
        return forkOriginEntryFromEvent(ancEv);
      });
      return { entries: resolvedEntries, incomplete: item._forkStatus === 'partial' };
    }
    var ancestors = [];
    var seenIds = {};
    if (ev && ev.id) seenIds[String(ev.id).toLowerCase()] = true;
    var curTags = evForkTags;
    var incomplete = !!(item && item._forkStatus === 'partial');
    for (var depth = 0; curTags && depth < FORK_MAX_LEVELS; depth++) {
      var found = (curTags.parentId && songIndex && songIndex.byId[curTags.parentId]) || null;
      var addr = parseSongAddress(curTags.address);
      if (!found && addr && songIndex) {
        found = songIndex.byAddr['30078:' + addr.pubkey + ':' + addr.identifier] || null;
      }
      if (found) {
        var fid = String((found.ev && found.ev.id) || '').toLowerCase();
        if (fid) {
          if (seenIds[fid]) { incomplete = true; break; }
          seenIds[fid] = true;
        }
        ancestors.push(forkOriginEntryFromEvent(found.ev, found.song));
        curTags = forkTagsOf(found.ev);
      } else {
        if (addr) {
          var fallbackSlug = addr.identifier.slice('sfx-song/'.length);
          ancestors.push({
            title: fallbackSlug,
            slug: fallbackSlug,
            pubkey: addr.pubkey,
            href: galleryUrlForRef(addr.kind, addr.pubkey, addr.identifier)
          });
          if (curTags.rootId && curTags.parentId && curTags.rootId !== curTags.parentId) {
            incomplete = true;
          }
        } else if (ancestors.length > 0) {
          incomplete = true;
        }
        break;
      }
    }
    if (depth === FORK_MAX_LEVELS && curTags) incomplete = true;
    ancestors.reverse();
    return { entries: ancestors, incomplete: incomplete };
  }
  function fetchMissingForkProfiles(item, names, onDone) {
    if (!item || item._forkProfilesFetched || !Array.isArray(item._forkChain) || item._forkChain.length < 2) return;
    var targetNames = names || {};
    var missing = [];
    item._forkChain.slice(0, -1).forEach(function (ancEv) {
      var pk = ancEv && ancEv.pubkey ? String(ancEv.pubkey).toLowerCase() : '';
      if (pk && !targetNames[pk] && missing.indexOf(pk) < 0) missing.push(pk);
    });
    item._forkProfilesFetched = true;
    if (!missing.length) return;
    fetchProfiles(missing).then(function (ns) {
      var added = false;
      Object.keys(ns || {}).forEach(function (k) {
        if (ns[k]) {
          targetNames[k] = ns[k];
          if (songGalleryLast && songGalleryLast.names && songGalleryLast.names !== targetNames) {
            songGalleryLast.names[k] = ns[k];
          }
          added = true;
        }
      });
      if (added && typeof onDone === 'function') onDone();
    });
  }
  function renderSongGallery(songs, names, single) {
    var g = $('songGalleryList');
    if (!g) return;
    songGalleryLast = { songs: songs, names: names, single: single };
    g.innerHTML = '';
    var isSingle = !!single && songs.length === 1;
    if (!isSingle) singleRollState = null;
    var songIndex = buildSongLookupIndex(songs);
    var filteredSongs = isSingle ? songs : applyGalleryFilter(songs, names, true);
    if (!isSingle) updateGalleryFilterBar(true, songs, names, filteredSongs.length);
    var visibleSongs = isSingle ? filteredSongs : filteredSongs.slice(0, galleryFilter.song.shown);
    visibleSongs.forEach(function (item) {
      var ev = item.ev, song = item.song, name = item.name;
      var card = document.createElement('div');
      card.className = 'gcard' + (myPubkey && ev.pubkey === myPubkey ? ' mine' : '');
      var sTitle = (song && song.title) ? song.title : name;
      var titleHref = null;
      if (!isSingle && song && !$('songStudio') && !$('composer')) {
        var dVal = dTagOf(item);
        if (dVal) titleHref = './?song=' + encodeURIComponent(naddrOf(ev.kind, ev.pubkey, dVal));
      }
      card.appendChild(cardHead(item, sTitle, (song && song.title) ? 'sfx-song/' + name : null, names, titleHref));
      if (!song) {
        if (isSingle) singleRollState = null;
        var bad = document.createElement('p');
        bad.className = 'status err';
        bad.textContent = t('badFormat');
        card.appendChild(bad);
        g.appendChild(card);
        return;
      }
      var evForkTags = forkTagsOf(ev);
      if (evForkTags) hydrateForkFromCache(item, ev);
      if (evForkTags && !item._forkStatus && songPlaying && songPlaying.eventId === ev.id && songPlaying.song && songPlaying.song.forkLayers) {
        item._forkSong = songPlaying.song;
        item._forkChain = songPlaying.song.forkChain || null;
        item._forkStatus = (songPlaying.song.fork && songPlaying.song.fork.missing) ? 'partial' : 'ok';
        if (Array.isArray(songPlaying.liveMutes) && songPlaying.liveMutes.length === songPlaying.song.tracks.length) {
          item._forkMutes = songPlaying.liveMutes.slice();
        } else {
          item._forkMutes = songPlaying.song.tracks.map(function () { return false; });
        }
        var activeModes = buildForkLayerModes(item._forkSong);
        var matchedMode = null;
        for (var ami = 0; ami < activeModes.length; ami++) {
          if (masksEqual(item._forkMutes, activeModes[ami].mask)) { matchedMode = activeModes[ami].id; break; }
        }
        item._forkMode = matchedMode;
      }
      if (isSingle && evForkTags && !item._forkStatus && !item._forkResolving) {
        ensureForkResolved(item, ev).then(function () {
          if (songGalleryLast && songGalleryLast.single && songGalleryLast.songs[0] && songGalleryLast.songs[0].ev.id === ev.id) {
            var cur = songGalleryLast.songs[0];
            if (cur !== item) {
              cur._forkStatus = item._forkStatus;
              cur._forkSong = item._forkSong;
              cur._forkChain = item._forkChain;
              cur._forkMode = item._forkMode;
              cur._forkMutes = item._forkMutes;
            }
            renderSongGallery(songGalleryLast.songs, songGalleryLast.names, true);
            fetchMissingForkProfiles(cur, songGalleryLast.names, function () {
              if (songGalleryLast && songGalleryLast.single && songGalleryLast.songs[0] && songGalleryLast.songs[0].ev.id === ev.id) {
                renderSongGallery(songGalleryLast.songs, songGalleryLast.names, true);
              }
            });
          }
        });
      } else if (isSingle && item._forkStatus && !item._forkProfilesFetched) {
        fetchMissingForkProfiles(item, names, function () {
          if (songGalleryLast && songGalleryLast.single && songGalleryLast.songs[0] && songGalleryLast.songs[0].ev.id === ev.id) {
            renderSongGallery(songGalleryLast.songs, songGalleryLast.names, true);
          }
        });
      }
      var displaySong = item._forkSong || song;
      var meta = document.createElement('p');
      meta.className = 'status';
      function updateMetaText() {
        var curSong = item._forkSong || song;
        var beats = songBeats(curSong);
        meta.textContent = t('songMeta', { bpm: curSong.bpm, t: curSong.tracks.length, s: Math.round(beats * 60 / curSong.bpm) });
        if (evForkTags && item._forkStatus !== 'invalid') {
          meta.textContent += ' · ' + t(item._forkStatus === 'partial' ? 'forkMissingLabel' : 'forkLabel');
        }
      }
      updateMetaText();
      card.appendChild(meta);
      var forkSrcRow = null;
      function renderForkOrigin() {
        if (!forkSrcRow) return;
        forkSrcRow.innerHTML = '';
        var info = resolveForkOriginEntries(item, ev, evForkTags, songIndex);
        if (!info.entries.length) { forkSrcRow.hidden = true; return; }
        forkSrcRow.hidden = false;
        var lbl = document.createElement('span');
        lbl.className = 'gforksrc-lbl';
        lbl.textContent = t('forkFromLabel');
        forkSrcRow.appendChild(lbl);
        if (info.incomplete) {
          var dots = document.createElement('span');
          dots.className = 'gforksrc-sep';
          dots.textContent = '…';
          if (item._forkStatus === 'partial') dots.title = t('forkMissingAncestor');
          forkSrcRow.appendChild(dots);
          var sep0 = document.createElement('span');
          sep0.className = 'gforksrc-sep';
          sep0.setAttribute('aria-hidden', 'true');
          sep0.textContent = '›';
          forkSrcRow.appendChild(sep0);
        }
        var evPk = String(ev.pubkey || '').toLowerCase();
        var showAuthors = info.entries.some(function (anc) { return anc.pubkey && anc.pubkey !== evPk; });
        var openNewTab = !!($('songStudio') || $('composer'));
        info.entries.forEach(function (anc, idx) {
          if (idx > 0) {
            var sep = document.createElement('span');
            sep.className = 'gforksrc-sep';
            sep.setAttribute('aria-hidden', 'true');
            sep.textContent = '›';
            forkSrcRow.appendChild(sep);
          }
          var el = document.createElement(anc.href ? 'a' : 'span');
          el.textContent = anc.title || anc.slug;
          if (anc.href) {
            el.href = anc.href;
            if (anc.slug && anc.slug !== anc.title) el.title = 'sfx-song/' + anc.slug;
            if (openNewTab) { el.target = '_blank'; el.rel = 'noopener noreferrer'; }
          }
          forkSrcRow.appendChild(el);
          if (showAuthors && anc.pubkey) {
            var byEl = document.createElement('span');
            byEl.className = 'gforksrc-by';
            var fullAncName = names[anc.pubkey] || '';
            var ancName = fullAncName ? shortAuthorName(fullAncName, 16) : shortNpub(anc.pubkey);
            byEl.textContent = t('by') + ancName;
            if (fullAncName && ancName !== fullAncName) byEl.title = fullAncName;
            forkSrcRow.appendChild(byEl);
          }
        });
      }
      if (evForkTags && item._forkStatus !== 'invalid') {
        forkSrcRow = document.createElement('div');
        forkSrcRow.className = 'gforksrc';
        renderForkOrigin();
        card.appendChild(forkSrcRow);
      }
      var muted = null;
      var loopRef = null;
      var rwrap = null;
      var trackBtns = [];
      if (isSingle) {
        if (item._forkSong) {
          if (!Array.isArray(item._forkMutes) || item._forkMutes.length !== displaySong.tracks.length) {
            item._forkMutes = displaySong.tracks.map(function () { return false; });
          }
          muted = item._forkMutes;
        } else {
          muted = (singleRollState && singleRollState.eventId === ev.id && singleRollState.muted.length === displaySong.tracks.length)
            ? singleRollState.muted
            : displaySong.tracks.map(function () { return false; });
        }
        loopRef = (singleRollState && singleRollState.eventId === ev.id && singleRollState.loopRef)
          ? singleRollState.loopRef
          : { on: !!displaySong.loop };
        rwrap = document.createElement('div');
        rwrap.className = 'grollwrap';
        var cv = document.createElement('canvas');
        cv.className = 'groll';
        rwrap.appendChild(cv);
        card.appendChild(rwrap);
        var prevScroll = (singleRollState && singleRollState.eventId === ev.id) ? (singleRollState.scrollBeat || 0) : 0;
        var prevCache = (singleRollState && singleRollState.eventId === ev.id && singleRollState.cache && singleRollState.cache.song === displaySong)
          ? singleRollState.cache
          : null;
        singleRollState = {
          eventId: ev.id,
          song: displaySong,
          canvas: cv,
          wrap: rwrap,
          muted: muted,
          loopRef: loopRef,
          scrollBeat: prevScroll,
          cache: prevCache
        };
      }
      var forkRow = null;
      var pb = document.createElement('button');
      var fb = null;
      function syncTrackChipUI() {
        if (!isSingle || !muted) return;
        for (var ti = 0; ti < trackBtns.length; ti++) {
          if (!trackBtns[ti]) continue;
          trackBtns[ti].classList.toggle('muted', !!muted[ti]);
          trackBtns[ti].setAttribute('aria-pressed', muted[ti] ? 'true' : 'false');
        }
      }
      function syncForkModeUI() {
        if (!forkRow) return;
        var btns = forkRow.querySelectorAll('.gforkmode');
        for (var bi = 0; bi < btns.length; bi++) {
          var isOn = !!(item._forkMode && btns[bi].getAttribute('data-mode') === item._forkMode);
          btns[bi].classList.toggle('on', isOn);
          btns[bi].setAttribute('aria-pressed', isOn ? 'true' : 'false');
        }
      }
      function applyModeAndPlay(modeId) {
        if (!item._forkSong) {
          if (songPlaying && songPlaying.btn === pb) return;
          playSong(song, pb, isSingle
            ? { mutes: muted.slice(), loopRef: loopRef, singleRoll: true, eventId: ev.id }
            : { mutes: [], eventId: ev.id });
          return;
        }
        var modes = buildForkLayerModes(item._forkSong);
        if (!modes.length) {
          item._forkMode = null;
          item._forkMutes = item._forkSong.tracks.map(function () { return false; });
          if (isSingle) muted = item._forkMutes;
          syncForkModeUI();
          syncTrackChipUI();
          if (isSingle) renderSingleSongRoll(currentSingleRollBeat());
          if (songPlaying && songPlaying.eventId === ev.id && songPlaying.song === item._forkSong) {
            applyLiveTrackMutes(item._forkMutes);
          } else {
            playSong(item._forkSong, pb, {
              mutes: item._forkMutes.slice(),
              loopRef: isSingle ? loopRef : { on: !!item._forkSong.loop },
              singleRoll: isSingle,
              eventId: ev.id
            });
          }
          return;
        }
        var chosen = null;
        for (var mi = 0; mi < modes.length; mi++) {
          if (modes[mi].id === modeId) { chosen = modes[mi]; break; }
        }
        if (!chosen) {
          for (var ai = 0; ai < modes.length; ai++) {
            if (modes[ai].id === 'all') { chosen = modes[ai]; break; }
          }
        }
        if (!chosen) chosen = modes[0];
        item._forkMode = chosen.id;
        if (!Array.isArray(item._forkMutes) || item._forkMutes.length !== chosen.mask.length) {
          item._forkMutes = chosen.mask.slice();
        } else {
          for (var ci = 0; ci < chosen.mask.length; ci++) item._forkMutes[ci] = chosen.mask[ci];
        }
        if (isSingle && muted && muted !== item._forkMutes && muted.length === chosen.mask.length) {
          for (var si = 0; si < chosen.mask.length; si++) muted[si] = chosen.mask[si];
        }
        syncForkModeUI();
        syncTrackChipUI();
        if (isSingle) renderSingleSongRoll(currentSingleRollBeat());
        if (songPlaying && songPlaying.eventId === ev.id && songPlaying.song === item._forkSong) {
          applyLiveTrackMutes(item._forkMutes);
        } else {
          playSong(item._forkSong, pb, {
            mutes: item._forkMutes.slice(),
            loopRef: isSingle ? loopRef : { on: !!item._forkSong.loop },
            singleRoll: isSingle,
            eventId: ev.id
          });
        }
      }
      function renderForkModes() {
        if (!forkRow) return;
        forkRow.innerHTML = '';
        if (!evForkTags || item._forkStatus === 'invalid') {
          forkRow.hidden = true;
          return;
        }
        var list;
        if (item._forkSong) {
          list = buildForkLayerModes(item._forkSong);
          if (list.length < 2) {
            forkRow.hidden = true;
            return;
          }
        } else {
          list = [
            { id: 'all', label: t('forkModeAll'), title: '' },
            { id: 'root', label: t('forkModeRoot'), title: '' },
            { id: 'added', label: t('forkModeAdded'), title: '' }
          ];
        }
        forkRow.hidden = false;
        var activeId = item._forkStatus ? item._forkMode : (item._forkMode || 'all');
        list.forEach(function (mode) {
          var mb = document.createElement('button');
          mb.type = 'button';
          var isOn = !!(activeId && mode.id === activeId);
          mb.className = 'gforkmode' + (isOn ? ' on' : '');
          mb.setAttribute('data-mode', mode.id);
          mb.setAttribute('aria-pressed', isOn ? 'true' : 'false');
          mb.textContent = mode.label;
          if (mode.title) mb.title = mode.title;
          mb.onclick = function () {
            var seq = ++galleryPlaySeq;
            if (!item._forkStatus) {
              item._forkMode = mode.id;
              syncForkModeUI();
              pb.disabled = true;
              pb.textContent = '⏳';
              ensureForkResolved(item, ev).then(function () {
                pb.disabled = false;
                pb.textContent = (songPlaying && songPlaying.btn === pb) ? t('stop') : t('play');
                if (seq !== galleryPlaySeq) return;
                updateCardAfterResolve();
                applyModeAndPlay(mode.id);
              });
              return;
            }
            applyModeAndPlay(mode.id);
          };
          forkRow.appendChild(mb);
        });
      }
      function updateCardAfterResolve() {
        updateMetaText();
        renderForkOrigin();
        fetchMissingForkProfiles(item, names, renderForkOrigin);
        renderForkModes();
        if (fb && !song.collab && item._forkStatus === 'invalid') fb.hidden = true;
      }
      if (evForkTags && item._forkStatus !== 'invalid') {
        forkRow = document.createElement('div');
        forkRow.className = 'gforkmodes';
        renderForkModes();
        card.appendChild(forkRow);
      }
      if (isSingle) {
        var trow = document.createElement('div');
        trow.className = 'gtracks';
        displaySong.tracks.forEach(function (tr, ti) {
          var tb = document.createElement('button');
          tb.type = 'button';
          tb.className = 'gtrack' + (muted[ti] ? ' muted' : '');
          tb.setAttribute('aria-pressed', muted[ti] ? 'true' : 'false');
          var layerIdx = forkLayerIndexOfTrack(displaySong, ti);
          var layerSuffix = (layerIdx >= 0 && Array.isArray(displaySong.forkLayers) && displaySong.forkLayers.length >= 2)
            ? ' (' + t('forkLayerOf', { n: layerIdx + 1 }) + ')'
            : '';
          tb.title = (ti + 1) + ' ' + tr.wave + layerSuffix + ' — ' + t('mute');
          var dot = document.createElement('span');
          dot.className = 'gdot';
          dot.style.background = 'var(' + TRACK_COLOR_VARS[ti % TRACK_COLOR_VARS.length] + ')';
          tb.appendChild(dot);
          tb.appendChild(document.createTextNode((ti + 1) + ' ' + tr.wave));
          tb.onclick = function () {
            muted[ti] = !muted[ti];
            tb.classList.toggle('muted', muted[ti]);
            tb.setAttribute('aria-pressed', muted[ti] ? 'true' : 'false');
            if (item._forkSong) {
              var modes = buildForkLayerModes(item._forkSong);
              var matched = null;
              for (var mi = 0; mi < modes.length; mi++) {
                if (masksEqual(muted, modes[mi].mask)) { matched = modes[mi].id; break; }
              }
              item._forkMode = matched;
              syncForkModeUI();
            }
            if (songPlaying && songPlaying.eventId === ev.id && songPlaying.singleRoll && songPlaying.trackGains && songPlaying.trackGains[ti]) {
              applyLiveTrackMutes(muted);
            }
            renderSingleSongRoll(currentSingleRollBeat());
          };
          trackBtns[ti] = tb;
          trow.appendChild(tb);
        });
        var ll = document.createElement('label');
        ll.className = 'gloop' + (loopRef.on ? ' on' : '');
        var lc = document.createElement('input');
        lc.type = 'checkbox';
        lc.checked = !!loopRef.on;
        lc.onchange = function () {
          loopRef.on = !!lc.checked;
          ll.classList.toggle('on', loopRef.on);
        };
        ll.appendChild(lc);
        ll.appendChild(document.createTextNode(t('galleryLoop')));
        trow.appendChild(ll);
        card.appendChild(trow);
      }
      var arow = document.createElement('div');
      arow.className = 'srow';
      pb.textContent = t('play');
      if (songPlaying && songPlaying.eventId && songPlaying.eventId === ev.id) {
        songPlaying.btn = pb;
        pb.textContent = t('stop');
      }
      pb.onclick = function () {
        var seq = ++galleryPlaySeq;
        if (songPlaying && songPlaying.btn === pb) { stopSong(); return; }
        var playTargetMutes = function (targetSong) {
          if (isSingle && muted && muted.length === targetSong.tracks.length) return muted;
          if (item._forkMutes && item._forkMutes.length === targetSong.tracks.length) return item._forkMutes;
          return targetSong.tracks.map(function () { return false; });
        };
        var playResolved = function (playTarget, playOpts) {
          playSong(playTarget, pb, playOpts);
        };
        if (evForkTags && !item._forkStatus) {
          pb.disabled = true;
          pb.textContent = '⏳';
          ensureForkResolved(item, ev).then(function () {
            pb.disabled = false;
            pb.textContent = t('play');
            // A newer play/stop click happened while resolving; the
            // latest click wins, so this stale resolve must not start.
            if (seq !== galleryPlaySeq) return;
            updateCardAfterResolve();
            if (songPlaying && songPlaying.btn === pb) { stopSong(); return; }
            if (item._forkSong) {
              var m = playTargetMutes(item._forkSong);
              playResolved(item._forkSong, {
                mutes: m.slice(),
                loopRef: isSingle ? loopRef : { on: !!item._forkSong.loop },
                singleRoll: isSingle,
                eventId: ev.id
              });
            } else {
              playResolved(song, isSingle
                ? { mutes: muted.slice(), loopRef: loopRef, singleRoll: true, eventId: ev.id }
                : { mutes: [], eventId: ev.id });
            }
          });
          return;
        }
        if (item._forkSong) {
          var m = playTargetMutes(item._forkSong);
          playResolved(item._forkSong, {
            mutes: m.slice(),
            loopRef: isSingle ? loopRef : { on: !!item._forkSong.loop },
            singleRoll: isSingle,
            eventId: ev.id
          });
          return;
        }
        if (isSingle) {
          playSong(song, pb, { mutes: muted.slice(), loopRef: loopRef, singleRoll: true, eventId: ev.id });
          return;
        }
        playSong(song, pb, { mutes: [], eventId: ev.id });
      };
      var cb = document.createElement('button');
      cb.textContent = t('copyJson');
      cb.onclick = function () { if (navigator.clipboard) navigator.clipboard.writeText(ev.content); cb.textContent = t('copied'); setTimeout(function () { cb.textContent = t('copyJson'); }, 1500); };
      var lb = document.createElement('button');
      if ($('songStudio')) {
        lb.textContent = t('loadPlayer');
        lb.onclick = function () { loadSongEventForEdit(name, song, ev, true); };
      } else {
        lb.textContent = t('openStudio');
        lb.onclick = function () { handoffToStudio('song', name, ev.content, ev); };
      }
      arow.appendChild(pb); addShareButton(arow, item, sTitle, '\uD83C\uDFB5', names); addNaddrButton(arow, item); arow.appendChild(cb); arow.appendChild(lb);
      if (!evForkTags && parseBeginnerSong(song)) {
        var bgb = document.createElement('button');
        bgb.textContent = t('openBeginner');
        if ($('beginnerMode')) {
          bgb.onclick = function () { loadSongIntoBeginner(song, { name: name, collab: !!song.collab, ownerPubkey: ev.pubkey, scroll: true }); };
        } else {
          bgb.onclick = function () { handoffToStudio('beginner', name, ev.content, ev); };
        }
        arow.appendChild(bgb);
      }
      if (song.collab || (evForkTags && item._forkStatus !== 'invalid')) {
        fb = document.createElement('button');
        fb.textContent = t('forkThis');
        fb.onclick = function () {
          var naddr = naddrOf(ev.kind, ev.pubkey, dTagOf(item));
          if ($('songStudio')) {
            fb.disabled = true;
            resolveForkChain(ev).then(function (resolved) {
              fb.disabled = false;
              if (resolved.status === 'not-fork') {
                var base = sanitizeSong(rawSongObjOf(ev));
                base.fork = { missing: false, levels: 1 };
                startForkMode(ev, { status: 'ok', song: base, missing: false, chain: [ev] });
              } else if (resolved.status === 'ok') {
                startForkMode(ev, resolved);
              } else {
                var st2 = $('songEditStatus');
                if (st2) { st2.textContent = t('forkNotCollab'); st2.className = 'status err'; }
              }
            });
          } else {
            window.location.href = '../studio/?fork=' + encodeURIComponent(naddr);
          }
        };
        arow.appendChild(fb);
      }
      if (myPubkey && ev.pubkey === myPubkey) {
        var delb = document.createElement('button');
        delb.textContent = t('del');
        delb.onclick = function () {
          deleteItem(item, delb, 'sfx-song/',
            JSON.stringify({ version: 1, bpm: 120, tracks: [] }),
            t('delSongConfirm', { n: name }));
        };
        arow.appendChild(delb);
      }
      card.appendChild(arow);
      g.appendChild(card);
      if (isSingle) {
        renderSingleSongRoll(currentSingleRollBeat());
        if (rwrap && rwrap.clientWidth === 0 && window.requestAnimationFrame) {
          requestAnimationFrame(function () { renderSingleSongRoll(currentSingleRollBeat()); });
        }
      }
    });
    if (!isSingle) appendGalleryMore(g, true, filteredSongs.length);
  }
  function runSongSearch() {
    gallerySingleActive.song = false;
    if (!$('songGalleryList')) return;
    var st = $('songGStatus');
    st.textContent = t('searching');
    st.className = 'status';
    var token = ++songSearchToken;
    var names = {};
    var lastItems = null;
    var profileKey = null;
    function ensureProfiles(items) {
      var authors = [];
      items.forEach(function (it) {
        if (it.ev.pubkey && authors.indexOf(it.ev.pubkey) < 0) authors.push(it.ev.pubkey);
        collectForkPubkeys(it.ev, authors);
      });
      var key = authors.slice().sort().join(',');
      if (key === profileKey) return;
      profileKey = key;
      fetchProfiles(authors).then(function (ns) {
        if (token !== songSearchToken) return;
        Object.keys(ns).forEach(function (k) { names[k] = ns[k]; });
        if (lastItems && lastItems.length) {
          songGalleryCache = { songs: lastItems, names: names, single: false };
          renderSongGallery(lastItems, names, false);
        }
      });
    }
    queryDiscoveryEvents(function (evs, isFinal) {
      if (token !== songSearchToken) return;
      var items = buildGalleryItems(evs, 'sfx-song/', true);
      lastItems = items;
      songGalleryCache = { songs: items, names: names, single: false };
      if (items.length) {
        renderSongGallery(items, names, false);
        ensureProfiles(items);
      }
      if (isFinal) {
        keepSongVisibleOrStop(items, names);
        if (!items.length) {
          singleRollState = null;
          $('songGalleryList').innerHTML = '';
          st.textContent = t('songNotFound');
          st.className = 'status';
        } else {
          st.textContent = t('songFoundN', { n: items.length });
          st.className = 'status ok';
        }
      }
    });
  }


  /* ================= piano roll (Phase 1: display only) ================= */
  var rollPlay = null; // {startMs, beatSec, totalBeats}
  var songFloatClamp = function () {};
  function cssVar(name, fallback) {
    var v = '';
    try { v = getComputedStyle(document.documentElement).getPropertyValue(name) || ''; } catch (e) {}
    return (v && v.trim()) || fallback;
  }
  var TRACK_COLOR_VARS = ['--tr1', '--tr2', '--tr3', '--tr4'];
  function trackColors() {
    return [
      cssVar('--tr1', '#e287b2'),
      cssVar('--tr2', '#60a5fa'),
      cssVar('--tr3', '#7bc47f'),
      cssVar('--tr4', '#f5b963')
    ];
  }
  function freqToMidi(f) { return 69 + 12 * (Math.log(f / 440) / Math.log(2)); }
  var rollGeom = null; // last rendered roll layout, for click editing
  // Fixed bar width: px per beat does not shrink as the song grows (horizontal scroll instead).
  var ROLL_PX_MIN = 8, ROLL_PX_MAX = 64;
  var rollPxPerBeat = 24;
  try {
    var savedPx = parseFloat(localStorage.getItem('sfx-roll-px-per-beat'));
    if (isFinite(savedPx)) rollPxPerBeat = Math.max(ROLL_PX_MIN, Math.min(ROLL_PX_MAX, savedPx));
  } catch (e) {}
  function setRollZoom(px) {
    rollPxPerBeat = Math.max(ROLL_PX_MIN, Math.min(ROLL_PX_MAX, Math.round(px)));
    try { localStorage.setItem('sfx-roll-px-per-beat', String(rollPxPerBeat)); } catch (e) {}
    updateRollButtons();
    renderPianoRoll();
  }
  // One-bar view (smartphone prototype): show a single bar full-width and
  // page through bars; the visible bar is also the loop range.
  var rollOneBar = false;
  try { rollOneBar = localStorage.getItem('sfx-roll-one-bar') === '1'; } catch (e) {}
  var rollBarIndex = 0; // 0-based bar shown in one-bar view (may pass the song end)
  var rollShowForkBase = true;
  try { rollShowForkBase = localStorage.getItem('sfx-roll-show-fork-base') !== '0'; } catch (e) {}
  function hasForkBaseRoll() {
    return !!(forkBase && forkBase.baseSong && Array.isArray(forkBase.baseSong.tracks) && forkBase.baseSong.tracks.length);
  }
  function rollDisplayBeats() {
    var cur = currentSong ? songBeats(currentSong) : 0;
    var base = (rollShowForkBase && hasForkBaseRoll()) ? songBeats(forkBase.baseSong) : 0;
    return Math.max(cur, base) || 4;
  }
  function setRollShowForkBase(on) {
    rollShowForkBase = !!on;
    try { localStorage.setItem('sfx-roll-show-fork-base', rollShowForkBase ? '1' : '0'); } catch (e) {}
    syncOneBarUI();
    renderPianoRoll(songPlaying && !songPlaying.singleRoll ? currentPlayBeat() : null);
  }
  function syncOneBarUI() {
    var cb = $('rollOneBar'); if (cb) cb.checked = rollOneBar;
    var fwrap = $('rollForkBaseWrap'); if (fwrap) fwrap.hidden = !hasForkBaseRoll();
    var fcb = $('rollShowForkBase'); if (fcb) fcb.checked = rollShowForkBase;
    var nav = $('rollBarNav'); if (nav) nav.hidden = !rollOneBar;
    var lbl = $('rollBarLabel');
    if (lbl) {
      var totalBars = currentSong ? Math.max(1, Math.ceil(rollDisplayBeats() / 4)) : 1;
      lbl.textContent = t('rollBarLabel', { n: rollBarIndex + 1, total: totalBars });
    }
    var prev = $('rollBarPrev'); if (prev) prev.disabled = rollBarIndex <= 0;
    var fnav = $('floatBarNav'); if (fnav) fnav.hidden = !rollOneBar;
    var flbl = $('floatBarLabel');
    if (flbl) {
      var fTotal = currentSong ? Math.max(1, Math.ceil(rollDisplayBeats() / 4)) : 1;
      flbl.textContent = (rollBarIndex + 1) + '/' + fTotal;
    }
    var fprev = $('floatBarPrev'); if (fprev) fprev.disabled = rollBarIndex <= 0;
    var zoom = document.querySelector('.editor-zoom');
    if (zoom) zoom.style.display = rollOneBar ? 'none' : '';
  }
  function applyOneBarRange() {
    if (!rollOneBar) return;
    setPlayRange({ on: true, start: rollBarIndex * 4, end: rollBarIndex * 4 + 4 });
  }
  function setRollOneBar(on) {
    rollOneBar = !!on;
    try { localStorage.setItem('sfx-roll-one-bar', rollOneBar ? '1' : '0'); } catch (e) {}
    if (rollOneBar) {
      if (playRange.on && playRange.end > playRange.start) {
        rollBarIndex = Math.max(0, Math.floor(playRange.start / 4));
      }
      rollSel = null;
      applyOneBarRange();
    }
    syncOneBarUI();
    renderPianoRoll();
    updateRollButtons();
  }
  function setRollBarIndex(i) {
    rollBarIndex = Math.max(0, i);
    if (rollOneBar) { rollSel = null; applyOneBarRange(); }
    syncOneBarUI();
    renderPianoRoll();
    updateRollButtons();
  }
  function renderPianoRoll(playBeat) {
    var cv = $('songRoll');
    if (!cv) return;
    if (!currentSong) { cv.style.display = 'none'; rollGeom = null; return; }
    cv.style.display = 'block';
    var wrap = cv.parentElement;
    var availW = (wrap && wrap.clientWidth) || 800;
    var totalBeats = rollDisplayBeats();
    var showForkRef = rollShowForkBase && hasForkBaseRoll();
    var labelW = 42;
    var rulerH = 18;
    var headerH = 15;
    var MAX_CANVAS_PX = 16384;
    // view window: whole song normally, one bar full-width in one-bar view
    var viewStart = rollOneBar ? rollBarIndex * 4 : 0;
    var viewBeats = rollOneBar ? 4 : totalBeats;
    var pxPerBeat = rollPxPerBeat; // fixed bar width; long songs scroll horizontally
    if (rollOneBar) {
      pxPerBeat = Math.max(24, Math.min(110, (availW - labelW - 4) / 4));
      if (wrap && wrap.scrollLeft) wrap.scrollLeft = 0;
    } else if (labelW + totalBeats * pxPerBeat + 4 > MAX_CANVAS_PX) {
      pxPerBeat = Math.max(2, (MAX_CANVAS_PX - labelW - 4) / totalBeats);
    }
    function bx(beat) { return labelW + (beat - viewStart) * pxPerBeat; }
    cv.style.touchAction = rollOneBar ? 'none' : '';
    if (songEdit.track >= currentSong.tracks.length) songEdit.track = 0;
    var basePitchMidis = [];
    var refLanes = [];
    if (showForkRef) {
      forkBase.baseSong.tracks.forEach(function (tr, bi) {
        if (tr.wave === 'noise') {
          refLanes.push({ tr: tr, ti: -1, refIndex: bi, readonly: true, noise: true, h: rollOneBar ? 28 : 22, min: 0, max: 0 });
          return;
        }
        var bMidis = [];
        tr.steps.forEach(function (n) {
          if (n[0] > 0) {
            var bm = freqToMidi(n[0]);
            bMidis.push(bm);
            basePitchMidis.push(bm);
          }
        });
        var blo = bMidis.length ? Math.floor(Math.min.apply(null, bMidis)) - 1 : 60;
        var bhi = bMidis.length ? Math.ceil(Math.max.apply(null, bMidis)) + 1 : 72;
        if (bhi - blo < 12) { var bmid = Math.round((blo + bhi) / 2); blo = bmid - 6; bhi = bmid + 6; }
        var bh = Math.min(rollOneBar ? 96 : 72, Math.max(36, Math.round((bhi - blo + 1) * (rollOneBar ? 6 : 4.5))));
        refLanes.push({ tr: tr, ti: -1, refIndex: bi, readonly: true, noise: false, h: bh, min: blo, max: bhi });
      });
    }
    var editLanes = currentSong.tracks.map(function (tr, ti) { return { tr: tr, ti: ti }; })
      .filter(function (x) { return !rollOneBar || x.ti === songEdit.track; })
      .map(function (x) {
      var tr = x.tr;
      if (tr.wave === 'noise') return { tr: tr, ti: x.ti, readonly: false, noise: true, h: rollOneBar ? 44 : 30, min: 0, max: 0 };
      var midis = [];
      tr.steps.forEach(function (n) { if (n[0] > 0) midis.push(freqToMidi(n[0])); });
      var lo, hi;
      if (midis.length) {
        lo = Math.floor(Math.min.apply(null, midis)) - 2;
        hi = Math.ceil(Math.max.apply(null, midis)) + 2;
      } else if (showForkRef && basePitchMidis.length) {
        lo = Math.max(36, Math.floor(Math.min.apply(null, basePitchMidis)) - 2);
        hi = Math.min(96, Math.ceil(Math.max.apply(null, basePitchMidis)) + 2);
        if (hi - lo > 24) {
          var sorted = basePitchMidis.slice().sort(function (a, b) { return a - b; });
          var med = Math.round(sorted[Math.floor(sorted.length / 2)]);
          lo = Math.max(36, med - 12);
          hi = Math.min(96, med + 12);
        }
      } else {
        lo = 60;
        hi = 72;
      }
      if (hi - lo < 12) { var mid = Math.round((lo + hi) / 2); lo = mid - 6; hi = mid + 6; }
      return { tr: tr, ti: x.ti, readonly: false, noise: false, h: Math.min(rollOneBar ? 360 : 264, (hi - lo + 1) * (rollOneBar ? 15 : 11)), min: lo, max: hi };
    });
    var refGap = refLanes.length ? 6 : 0;
    var allLanes = refLanes.concat(editLanes);
    var totalH = rulerH + refGap + allLanes.reduce(function (a, l) { return a + headerH + l.h + 4; }, 0);
    var w = Math.ceil(labelW + viewBeats * pxPerBeat) + 4;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w * dpr > MAX_CANVAS_PX) dpr = Math.max(1, MAX_CANVAS_PX / w);
    var cw = Math.min(MAX_CANVAS_PX, Math.floor(w * dpr)), ch = Math.floor(totalH * dpr);
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    cv.style.width = w + 'px';
    cv.style.height = totalH + 'px';
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, totalH);
    var accent = cssVar('--accent', '#b45425');
    var accentDim = cssVar('--accent-dim', 'rgba(180,84,37,.12)');
    var panel2 = cssVar('--panel2', '#efece8');
    var border = cssVar('--border', '#ddd6cf');
    var muted = cssVar('--muted', '#6d6875');
    var text = cssVar('--text', '#23202b');
    var trCols = trackColors();
    var scrollL = (wrap && wrap.scrollLeft) || 0;
    var visL = Math.max(labelW, scrollL - 40);
    var visR = Math.min(w, scrollL + availW + 40);
    var bb0 = Math.max(viewStart, Math.floor(viewStart + (visL - labelW) / pxPerBeat));
    var bb1 = Math.min(viewStart + viewBeats, Math.ceil(viewStart + (visR - labelW) / pxPerBeat));
    ctx.font = '11px system-ui, sans-serif';
    // ruler
    ctx.fillStyle = muted;
    for (var b = Math.floor(bb0 / 4) * 4; b <= bb1 && b < viewStart + viewBeats; b += 4) {
      var x = bx(b);
      ctx.fillText('' + (b / 4 + 1), x + 3, 12);
    }
    var y = rulerH;
    allLanes.forEach(function (lane) {
      var ti = lane.ti;
      var colorIdx = lane.readonly ? lane.refIndex : ti;
      var trCol = trCols[colorIdx % trCols.length];
      // lane background (header band + grid)
      if (lane.readonly) {
        ctx.save();
        ctx.globalAlpha = 0.04;
        ctx.fillStyle = trCol;
        ctx.fillRect(0, y, w, headerH + lane.h);
        ctx.globalAlpha = 0.55;
        ctx.fillRect(0, y, 3, headerH + lane.h);
        ctx.restore();
        ctx.fillStyle = muted;
        ctx.fillText(t('rollForkTag') + (lane.refIndex + 1) + ' ' + lane.tr.wave, 7, y + 11);
      } else {
        if (ti === songEdit.track) {
          ctx.save();
          ctx.globalAlpha = 0.09;
          ctx.fillStyle = trCol;
          ctx.fillRect(0, y, w, headerH + lane.h);
          ctx.restore();
        }
        ctx.fillStyle = trCol;
        ctx.fillRect(0, y, 3, headerH + lane.h);
        ctx.fillStyle = ti === songEdit.track ? text : muted;
        ctx.fillText((ti + 1) + ' ' + lane.tr.wave, 7, y + 11);
      }
      var gy = y + headerH;
      var rowH = lane.noise ? lane.h - 8 : lane.h / (lane.max - lane.min + 1);
      lane.y = y; lane.gy = gy; lane.rowH = rowH;
      if (!lane.noise) {
        // black-key rows shaded, so semitones read at a glance
        ctx.fillStyle = panel2;
        for (var bm = lane.min; bm <= lane.max; bm++) {
          var pc = ((bm % 12) + 12) % 12;
          if (pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10) {
            ctx.fillRect(visL, gy + (lane.max - bm) * rowH, Math.max(0, visR - visL), rowH);
          }
        }
      }
      // grid: bar / beat lines (visible range only); quarter-beat lines when wide,
      // plus faint 32nd-note lines while the 0.125 length is selected
      if (pxPerBeat >= 40 && songEdit.dur === 0.125) {
        ctx.save();
        ctx.globalAlpha = 0.45;
        ctx.strokeStyle = accentDim;
        for (var eb = bb0 * 8; eb <= bb1 * 8; eb++) {
          if (eb % 2 === 0) continue;
          var ex = bx(eb / 8);
          ctx.beginPath(); ctx.moveTo(ex, gy); ctx.lineTo(ex, gy + lane.h); ctx.stroke();
        }
        ctx.restore();
      }
      if (pxPerBeat >= 40) {
        ctx.strokeStyle = accentDim;
        for (var qb = bb0 * 4; qb <= bb1 * 4; qb++) {
          if (qb % 4 === 0) continue;
          var qx = bx(qb / 4);
          ctx.beginPath(); ctx.moveTo(qx, gy); ctx.lineTo(qx, gy + lane.h); ctx.stroke();
        }
      }
      for (var bb = bb0; bb <= bb1; bb++) {
        var gx = bx(bb);
        ctx.strokeStyle = bb % 4 === 0 ? border : accentDim;
        ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx, gy + lane.h); ctx.stroke();
      }
      if (!lane.noise) {
        // C rows + labels
        for (var m = lane.min; m <= lane.max; m++) {
          if (m % 12 === 0) {
            var ry = gy + (lane.max - m) * rowH;
            ctx.strokeStyle = border;
            ctx.beginPath(); ctx.moveTo(visL, ry); ctx.lineTo(visR, ry); ctx.stroke();
          }
        }
      }
      // ghost notes from fork source inside editable lanes
      if (!lane.readonly && showForkRef) {
        forkBase.baseSong.tracks.forEach(function (btr, bi) {
          if (lane.noise ? btr.wave !== 'noise' : btr.wave === 'noise') return;
          var gCol = trCols[bi % trCols.length];
          var gMuted = !!forkBaseMutes[bi];
          var gFillAlpha = gMuted ? 0.08 : 0.22;
          var gStrokeAlpha = gMuted ? 0.16 : 0.38;
          var bt = 0;
          btr.steps.forEach(function (n) {
            if (n[0] > 0) {
              var gx0 = bx(bt);
              var gw = Math.max(2, n[1] * pxPerBeat - 1);
              if (gx0 + gw >= visL && gx0 < labelW + viewBeats * pxPerBeat) {
                if (lane.noise) {
                  var gh = Math.max(4, lane.h - 12);
                  var gy0 = gy + 6;
                  ctx.save();
                  ctx.globalAlpha = gFillAlpha;
                  ctx.fillStyle = gCol;
                  ctx.fillRect(gx0, gy0, gw, gh);
                  ctx.globalAlpha = gStrokeAlpha;
                  ctx.strokeStyle = gCol;
                  ctx.strokeRect(gx0 + 0.5, gy0 + 0.5, Math.max(1, gw - 1), Math.max(1, gh - 1));
                  ctx.restore();
                } else {
                  var gm = Math.round(freqToMidi(n[0]));
                  if (gm >= lane.min && gm <= lane.max) {
                    var grow = lane.max - gm;
                    var gy1 = gy + grow * rowH + 1;
                    var gh1 = Math.max(2, rowH - 2);
                    ctx.save();
                    ctx.globalAlpha = gFillAlpha;
                    ctx.fillStyle = gCol;
                    ctx.fillRect(gx0, gy1, gw, gh1);
                    ctx.globalAlpha = gStrokeAlpha;
                    ctx.strokeStyle = gCol;
                    ctx.strokeRect(gx0 + 0.5, gy1 + 0.5, Math.max(1, gw - 1), Math.max(1, gh1 - 1));
                    ctx.restore();
                  }
                }
              }
            }
            bt += n[1];
          });
        });
      }
      // notes (visible range only)
      var noteT = 0;
      var laneMuted = lane.readonly ? !!forkBaseMutes[lane.refIndex] : !!trackMutes[ti];
      if (lane.readonly || laneMuted) {
        ctx.save();
        ctx.globalAlpha = lane.readonly ? (laneMuted ? 0.2 : 0.58) : 0.35;
      }
      lane.tr.steps.forEach(function (n) {
        if (n[0] > 0) {
          var nx = bx(noteT);
          var nw = Math.max(2, n[1] * pxPerBeat - 1);
          if (nx + nw >= visL && nx < labelW + viewBeats * pxPerBeat) {
            var inSel = !lane.readonly && rollSel && rollSel.lane === ti && noteT >= rollSel.start && noteT < rollSel.end &&
              (lane.noise || (Math.round(freqToMidi(n[0])) >= rollSel.minMidi && Math.round(freqToMidi(n[0])) <= rollSel.maxMidi));
            ctx.fillStyle = inSel ? text : trCol;
            if (lane.noise) {
              ctx.fillRect(nx, gy + 4, nw, lane.h - 8);
            } else {
              var row = lane.max - Math.round(freqToMidi(n[0]));
              ctx.fillRect(nx, gy + row * rowH + 1, nw, Math.max(2, rowH - 2));
            }
          }
        }
        noteT += n[1];
      });
      if (lane.readonly || laneMuted) ctx.restore();
      // selection rectangle
      if (!lane.readonly && rollSel && rollSel.lane === ti) {
        var sx = bx(rollSel.start);
        var sw = (rollSel.end - rollSel.start) * pxPerBeat;
        var sy, sh;
        if (lane.noise) { sy = gy; sh = lane.h; }
        else { sy = gy + (lane.max - rollSel.maxMidi) * rowH; sh = (rollSel.maxMidi - rollSel.minMidi + 1) * rowH; }
        ctx.save();
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = trCol;
        ctx.fillRect(sx, sy, sw, sh);
        ctx.restore();
        ctx.strokeStyle = trCol;
        ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1);
      }
      y += headerH + lane.h + 4;
      if (lane.readonly && refLanes.length && lane === refLanes[refLanes.length - 1]) {
        ctx.save();
        ctx.strokeStyle = border;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(0, y + 2.5);
        ctx.lineTo(w, y + 2.5);
        ctx.stroke();
        ctx.restore();
        y += refGap;
      }
    });
    if (playRange.on && playRange.end > playRange.start) {
      var rx0 = bx(Math.max(viewStart, playRange.start));
      var rx1 = bx(Math.min(viewStart + viewBeats, playRange.end));
      if (rx1 > rx0) {
        ctx.fillStyle = accentDim;
        ctx.fillRect(rx0, 0, rx1 - rx0, totalH);
        ctx.strokeStyle = accent;
        ctx.beginPath(); ctx.moveTo(rx0 + 0.5, 0); ctx.lineTo(rx0 + 0.5, totalH); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(rx1 - 0.5, 0); ctx.lineTo(rx1 - 0.5, totalH); ctx.stroke();
      }
    }
    rollGeom = { labelW: labelW, rulerH: rulerH, headerH: headerH, pxPerBeat: pxPerBeat, totalBeats: totalBeats, viewStart: viewStart, viewBeats: viewBeats, lanes: editLanes };
    // piano keys: always visible at the left edge, even when scrolled right.
    // Follow the playhead first so the keys land at the post-scroll position.
    var playPx = (playBeat !== undefined && playBeat !== null &&
        playBeat >= viewStart && playBeat <= viewStart + viewBeats)
      ? bx(playBeat) : null;
    if (playPx !== null && wrap && wrap.clientWidth && w > wrap.clientWidth) {
      var viewL = wrap.scrollLeft, viewR = viewL + wrap.clientWidth;
      if (playPx > viewR - 30) wrap.scrollLeft = Math.max(0, playPx - 70);
      else if (playPx < viewL + labelW) wrap.scrollLeft = Math.max(0, playPx - labelW - 30);
    }
    (function drawKeyColumn() {
      var fx = (wrap && wrap.scrollLeft) || 0;
      ctx.fillStyle = cssVar('--bg', '#ffffff');
      ctx.fillRect(fx, rulerH, labelW, totalH - rulerH);
      allLanes.forEach(function (lane) {
        if (lane.readonly) {
          var rCol = trCols[lane.refIndex % trCols.length];
          ctx.save();
          ctx.globalAlpha = 0.55;
          ctx.fillStyle = rCol;
          ctx.fillRect(fx, lane.y, 3, headerH + lane.h);
          ctx.restore();
          ctx.fillStyle = muted;
          ctx.font = '11px system-ui, sans-serif';
          ctx.fillText(t('rollForkTag') + (lane.refIndex + 1) + ' ' + lane.tr.wave, fx + 7, lane.y + 11);
          if (lane.noise) return;
          ctx.fillStyle = panel2;
          ctx.fillRect(fx + 3, lane.gy, labelW - 3, lane.h);
          for (var rm = lane.min; rm <= lane.max; rm++) {
            if (((rm % 12) + 12) % 12 === 0 && lane.rowH >= 4) {
              var rry = lane.gy + (lane.max - rm) * lane.rowH;
              ctx.save();
              ctx.font = '8px system-ui, sans-serif';
              ctx.textAlign = 'right';
              ctx.fillStyle = muted;
              ctx.fillText('C' + (Math.floor(rm / 12) - 1), fx + labelW - 2, rry + lane.rowH - 1);
              ctx.restore();
            }
          }
          return;
        }
        var ti = lane.ti;
        var trCol = trCols[ti % trCols.length];
        ctx.fillStyle = trCol;
        ctx.fillRect(fx, lane.y, 3, headerH + lane.h);
        ctx.fillStyle = ti === songEdit.track ? text : muted;
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillText((ti + 1) + ' ' + lane.tr.wave, fx + 7, lane.y + 11);
        if (lane.noise) return;
        var kx = fx + 3, kw = labelW - 3;
        // white keys first (full width), then black keys (shorter, on top)
        for (var m = lane.min; m <= lane.max; m++) {
          var pc = ((m % 12) + 12) % 12;
          if (pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10) continue;
          var ry = lane.gy + (lane.max - m) * lane.rowH;
          ctx.fillStyle = '#f7f5f0';
          ctx.fillRect(kx, ry, kw, lane.rowH);
          ctx.strokeStyle = border;
          ctx.beginPath(); ctx.moveTo(kx, ry + lane.rowH - 0.5); ctx.lineTo(kx + kw, ry + lane.rowH - 0.5); ctx.stroke();
          if (pc === 0 && lane.rowH >= 8) {
            ctx.save();
            ctx.font = '8px system-ui, sans-serif';
            ctx.textAlign = 'right';
            ctx.fillStyle = muted;
            ctx.fillText('C' + (Math.floor(m / 12) - 1), kx + kw - 2, ry + lane.rowH - 2);
            ctx.restore();
          }
        }
        for (var m2 = lane.min; m2 <= lane.max; m2++) {
          var pc2 = ((m2 % 12) + 12) % 12;
          if (!(pc2 === 1 || pc2 === 3 || pc2 === 6 || pc2 === 8 || pc2 === 10)) continue;
          var ry2 = lane.gy + (lane.max - m2) * lane.rowH;
          ctx.fillStyle = '#2b2733';
          ctx.fillRect(kx, ry2 + 0.5, kw * 0.62, Math.max(1, lane.rowH - 1));
        }
      });
      ctx.strokeStyle = border;
      ctx.beginPath(); ctx.moveTo(fx + labelW - 0.5, rulerH); ctx.lineTo(fx + labelW - 0.5, totalH); ctx.stroke();
    })();
    // playhead (drawn over the keys so it stays readable)
    if (playPx !== null) {
      ctx.strokeStyle = text;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(playPx, 0); ctx.lineTo(playPx, totalH); ctx.stroke();
      ctx.lineWidth = 1;
    }
  }
  function currentPlayBeat() {
    if (!songPlaying) return null;
    var now = songPlaying.ctx.currentTime;
    var cycleElapsed = now - songPlaying.cycleStart;
    var cycleBeats = Math.max(songPlaying.rEnd - songPlaying.rStart, 0.01);
    var beatInCycle;
    if (cycleElapsed < 0 && songPlaying.cycleStart > songPlaying.playStart) {
      beatInCycle = cycleBeats + cycleElapsed / songPlaying.beatSec;
    } else {
      beatInCycle = Math.max(0, cycleElapsed / songPlaying.beatSec);
    }
    if (songPlaying.shouldLoop()) return songPlaying.rStart + (beatInCycle % cycleBeats);
    return Math.min(songPlaying.rEnd, songPlaying.rStart + beatInCycle);
  }
  function currentSingleRollBeat() {
    if (!songPlaying || !songPlaying.singleRoll) return null;
    return currentPlayBeat();
  }
  function getSingleRollCache(s) {
    if (singleRollState && singleRollState.cache && singleRollState.cache.song === s) {
      return singleRollState.cache;
    }
    var totalBeats = songBeats(s) || 4;
    var hasNoise = false;
    var minMidi = 84, maxMidi = 48, hasPitch = false;
    s.tracks.forEach(function (tr) {
      if (tr.wave === 'noise') {
        if (tr.steps.some(function (n) { return n[0] > 0; })) hasNoise = true;
        return;
      }
      tr.steps.forEach(function (n) {
        if (n[0] > 0) {
          var m = Math.round(freqToMidi(n[0]));
          if (!hasPitch) { minMidi = m; maxMidi = m; hasPitch = true; }
          else { if (m < minMidi) minMidi = m; if (m > maxMidi) maxMidi = m; }
        }
      });
    });
    if (!hasPitch) { minMidi = 54; maxMidi = 78; }
    else { minMidi -= 2; maxMidi += 2; }
    if (maxMidi - minMidi < 12) {
      var mid = Math.round((minMidi + maxMidi) / 2);
      minMidi = mid - 6; maxMidi = mid + 6;
    }
    var notes = [];
    for (var ti = s.tracks.length - 1; ti >= 0; ti--) {
      var tr = s.tracks[ti];
      var isNoise = tr.wave === 'noise';
      var bt = 0;
      for (var si = 0; si < tr.steps.length; si++) {
        var step = tr.steps[si], freq = step[0], dur = step[1];
        if (freq > 0) {
          notes.push({
            ti: ti,
            bt: bt,
            dur: dur,
            noise: isNoise,
            midi: isNoise ? 0 : Math.round(freqToMidi(freq))
          });
        }
        bt += dur;
      }
    }
    var cache = {
      song: s,
      totalBeats: totalBeats,
      hasNoise: hasNoise,
      hasPitch: hasPitch,
      minMidi: minMidi,
      maxMidi: maxMidi,
      notes: notes
    };
    if (singleRollState) singleRollState.cache = cache;
    return cache;
  }
  function bindSingleRollPan(cv) {
    if (!cv || cv.dataset.panBound === '1') return;
    cv.dataset.panBound = '1';
    var drag = null;
    cv.addEventListener('wheel', function (e) {
      if (songPlaying || !singleRollState || !(singleRollState.maxScroll > 0)) return;
      var deltaPx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : (e.shiftKey ? e.deltaY : 0);
      if (!deltaPx) return;
      e.preventDefault();
      var next = (singleRollState.scrollBeat || 0) + deltaPx / (singleRollState.pxPerBeat || 14);
      singleRollState.scrollBeat = Math.max(0, Math.min(singleRollState.maxScroll, next));
      renderSingleSongRoll();
    }, { passive: false });
    cv.addEventListener('pointerdown', function (e) {
      if (songPlaying || !singleRollState || !(singleRollState.maxScroll > 0)) return;
      if (e.button !== undefined && e.button !== 0) return;
      drag = { x: e.clientX, startBeat: singleRollState.scrollBeat || 0 };
      if (cv.setPointerCapture) { try { cv.setPointerCapture(e.pointerId); } catch (er) {} }
    });
    cv.addEventListener('pointermove', function (e) {
      if (!drag || !singleRollState) return;
      var dx = e.clientX - drag.x;
      var next = drag.startBeat - dx / (singleRollState.pxPerBeat || 14);
      singleRollState.scrollBeat = Math.max(0, Math.min(singleRollState.maxScroll, next));
      renderSingleSongRoll();
    });
    var endDrag = function () { drag = null; };
    cv.addEventListener('pointerup', endDrag);
    cv.addEventListener('pointercancel', endDrag);
  }
  function renderSingleSongRoll(playBeat) {
    if (!singleRollState || !singleRollState.canvas || !singleRollState.canvas.isConnected) return;
    var s = singleRollState.song, cv = singleRollState.canvas, wrap = singleRollState.wrap;
    if (!s || !wrap) return;
    bindSingleRollPan(cv);
    var cache = getSingleRollCache(s);
    var availW = wrap.clientWidth || 720;
    var w = Math.max(240, Math.floor(availW));
    var h = 152;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cw = Math.floor(w * dpr), ch = Math.floor(h * dpr);
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    var totalBeats = cache.totalBeats;
    var pxPerBeat = Math.max(14, w / totalBeats);
    var viewBeats = w / pxPerBeat;
    var maxScroll = Math.max(0, totalBeats - viewBeats);
    singleRollState.pxPerBeat = pxPerBeat;
    singleRollState.maxScroll = maxScroll;
    cv.style.touchAction = maxScroll > 0 ? 'pan-y' : '';
    cv.style.cursor = maxScroll > 0 ? 'grab' : '';

    var winStart;
    if (playBeat !== undefined && playBeat !== null && maxScroll > 0) {
      winStart = Math.max(0, Math.min(maxScroll, playBeat - viewBeats * 0.25));
      singleRollState.scrollBeat = winStart;
    } else {
      winStart = Math.max(0, Math.min(maxScroll, singleRollState.scrollBeat || 0));
      singleRollState.scrollBeat = winStart;
    }
    var winEnd = winStart + viewBeats;

    var border = cssVar('--border', '#262a3a');
    var muted = cssVar('--muted', '#8492a6');
    var text = cssVar('--text', '#e2e8f0');
    var accentDim = cssVar('--accent-dim', 'rgba(226,135,178,.14)');
    var trCols = trackColors();
    var rulerH = 18;
    var drumH = cache.hasNoise ? 22 : 0;
    var pitchTop = rulerH + 4;
    var pitchH = h - pitchTop - drumH - 6;
    var minMidi = cache.minMidi, maxMidi = cache.maxMidi;

    ctx.font = '11px system-ui, sans-serif';
    var bbStart = Math.max(0, Math.floor(winStart));
    var bbEnd = Math.min(Math.ceil(totalBeats), Math.ceil(winEnd));
    for (var bb = bbStart; bb <= bbEnd; bb++) {
      var gx = (bb - winStart) * pxPerBeat;
      if (bb % 4 === 0) {
        ctx.strokeStyle = border;
        ctx.beginPath(); ctx.moveTo(gx + 0.5, 0); ctx.lineTo(gx + 0.5, h); ctx.stroke();
        if (bb < totalBeats) {
          ctx.fillStyle = muted;
          ctx.fillText('' + (bb / 4 + 1), gx + 4, 12);
        }
      } else if (pxPerBeat >= 18) {
        ctx.strokeStyle = accentDim;
        ctx.beginPath(); ctx.moveTo(gx + 0.5, rulerH); ctx.lineTo(gx + 0.5, h); ctx.stroke();
      }
    }
    ctx.strokeStyle = border;
    ctx.beginPath(); ctx.moveTo(0, rulerH + 0.5); ctx.lineTo(w, rulerH + 0.5); ctx.stroke();
    for (var cm = minMidi; cm <= maxMidi; cm++) {
      if (((cm % 12) + 12) % 12 === 0) {
        var cy = pitchTop + (1 - (cm - minMidi) / (maxMidi - minMidi)) * (pitchH - 5);
        ctx.strokeStyle = accentDim;
        ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(w, cy); ctx.stroke();
      }
    }
    if (cache.hasNoise) {
      var drumTop = h - drumH;
      ctx.strokeStyle = border;
      ctx.beginPath(); ctx.moveTo(0, drumTop - 1.5); ctx.lineTo(w, drumTop - 1.5); ctx.stroke();
    }
    var mutes = singleRollState.muted || [];
    var notes = cache.notes;
    for (var ni = 0; ni < notes.length; ni++) {
      var n = notes[ni];
      if (n.bt + n.dur < winStart || n.bt > winEnd) continue;
      var nx = (n.bt - winStart) * pxPerBeat;
      var nw = Math.max(2, n.dur * pxPerBeat - 1.5);
      var isMuted = !!mutes[n.ti];
      var active = !isMuted && playBeat !== undefined && playBeat !== null && playBeat >= n.bt && playBeat < n.bt + n.dur;
      ctx.fillStyle = trCols[n.ti % trCols.length];
      ctx.globalAlpha = isMuted ? 0.14 : (active ? 1 : 0.78);
      if (n.noise) {
        var nh = n.dur >= 0.25 ? 10 : 5;
        var ny = (h - drumH) + (drumH - nh) / 2;
        ctx.fillRect(nx, ny, nw, nh);
      } else {
        var ratio = (n.midi - minMidi) / (maxMidi - minMidi);
        var py = pitchTop + (1 - Math.min(Math.max(ratio, 0), 1)) * (pitchH - 5);
        var ph = n.ti === 0 ? 5.5 : 4;
        ctx.fillRect(nx, py, nw, ph);
      }
    }
    ctx.globalAlpha = 1;
    if (playBeat !== undefined && playBeat !== null) {
      var px = (Math.min(playBeat, totalBeats) - winStart) * pxPerBeat;
      if (px >= -2 && px <= w + 2) {
        ctx.strokeStyle = text;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke();
        ctx.lineWidth = 1;
      }
    }
  }
  function midiToFreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function roundBeat(x) { return Math.max(0.125, Math.round(x * 8) / 8); }
  // Placement/drag snap: 32nd notes only while the 0.125 length is selected,
  // otherwise the usual 16th-note grid (avoids accidental off-grid drops).
  function rollSnapUnit() { return songEdit.dur === 0.125 ? 0.125 : 0.25; }
  function snapBeatFloor(beat) { var u = rollSnapUnit(); return Math.max(0, Math.floor(beat / u) * u); }
  function stepsToEvents(steps) {
    var evs = [], t = 0;
    steps.forEach(function (n) { if (n[0] > 0) evs.push({ start: t, len: n[1], freq: n[0] }); t += n[1]; });
    return { evs: evs, total: t };
  }
  function eventsToSteps(evs, total) {
    // monophonic: sort, clip each event to the next event's start, fill gaps with rests
    var steps = [], t = 0;
    evs = evs.slice().sort(function (a, b) { return a.start - b.start; });
    evs.forEach(function (e, i) {
      var nextStart = (i + 1 < evs.length) ? evs[i + 1].start : Infinity;
      var len = Math.min(e.len, nextStart - e.start);
      if (len <= 0 || e.start < t) return;
      if (e.start > t) steps.push([0, roundBeat(e.start - t)]);
      steps.push([e.freq, roundBeat(len)]);
      t = e.start + len;
    });
    if (t < total) steps.push([0, roundBeat(total - t)]);
    return steps;
  }
  /* ================= piano roll Phase 3: drag / select / undo ================= */
  var rollUndoStack = [];
  var rollSel = null; // {lane, start, end, minMidi, maxMidi} (time snapped to bars)
  var rollClip = null; // {wave, baseMidi, evs:[{off,len,freq}]}
  var rollDrag = null; // {mode, ti, lane, startX, startY, moved, beat, midi, ev, conv, total, anchor, orig}
  // Undo history is unified: each step snapshots the song plus the range
  // selection, loop range, selected track and one-bar position, so a
  // selection change (e.g. an accidental marquee) undoes in order too.
  function rollStateSnap() {
    return JSON.stringify({ song: currentSong, sel: rollSel, range: playRange,
      track: songEdit ? songEdit.track : 0, bar: rollBarIndex });
  }
  function pushRollUndo() {
    if (!currentSong) return;
    var snap = rollStateSnap();
    if (rollUndoStack[rollUndoStack.length - 1] !== snap) {
      rollUndoStack.push(snap);
      if (rollUndoStack.length > 50) rollUndoStack.shift();
    }
    updateRollButtons();
  }
  function sameSel(a, b) {
    if (!a || !b) return !a && !b;
    return a.lane === b.lane && a.start === b.start && a.end === b.end &&
      a.minMidi === b.minMidi && a.maxMidi === b.maxMidi;
  }
  function sameRange(a, b) {
    return !!a.on === !!b.on && a.start === b.start && a.end === b.end;
  }
  // Push an undo step if moving to (nextSel, nextRange) changes anything.
  function pushSelectionUndo(nextSel, nextRange) {
    if (!sameSel(rollSel, nextSel) || !sameRange(playRange, nextRange)) pushRollUndo();
  }
  function doRollUndo() {
    var snap = rollUndoStack.pop();
    if (!snap || !currentSong) return;
    var st;
    try { st = JSON.parse(snap); } catch (e) { return; }
    if (!st || !st.song) return;
    currentSong = st.song;
    rollSel = st.sel || null;
    if (rollSel && rollSel.lane >= currentSong.tracks.length) rollSel = null;
    playRange = st.range || { on: false, start: 0, end: 0 };
    if (typeof st.track === 'number') songEdit.track = st.track;
    if (songEdit.track >= currentSong.tracks.length) songEdit.track = 0;
    if (typeof st.bar === 'number') rollBarIndex = Math.max(0, st.bar);
    syncRangeUI();
    syncSongAfterEdit();
    updateRollButtons();
  }
  function updateRollButtons() {
    var u = $('rollUndo'); if (u) u.disabled = rollUndoStack.length === 0;
    var fu = $('floatUndo'); if (fu) fu.disabled = rollUndoStack.length === 0;
    var c = $('rollCopy'); if (c) c.disabled = !rollSel;
    var p = $('rollPaste'); if (p) p.disabled = !rollClip;
    var sl = $('rollShiftLeft'); if (sl) sl.disabled = !rollSel;
    var sr = $('rollShiftRight'); if (sr) sr.disabled = !rollSel;
    var cl = $('rollClearSel'); if (cl) cl.disabled = !rollSel && !playRange.on;
    var rb = $('rollRemoveBar'); if (rb) rb.disabled = !currentSong || songBeats(currentSong) <= 4;
    var db = $('rollDeleteBars'); if (db) { var br = selectedBarRange(); db.disabled = !currentSong || !br || br.start >= songBeats(currentSong); }
    var zv = $('rollZoomVal'); if (zv) zv.textContent = (rollPxPerBeat * 4) + 'px';
    var zo = $('rollZoomOut'); if (zo) zo.disabled = rollOneBar || rollPxPerBeat <= ROLL_PX_MIN;
    var zi = $('rollZoomIn'); if (zi) zi.disabled = rollOneBar || rollPxPerBeat >= ROLL_PX_MAX;
    syncOneBarUI();
  }
  function rollClearSelection() {
    if (!rollSel && !playRange.on) return false;
    pushRollUndo();
    rollSel = null;
    playRange.on = false;
    syncRangeUI();
    renderPianoRoll();
    updateRollButtons();
    return true;
  }
  // Range selection and loop range are exclusive: setting one clears the other.
  function setRollSel(sel) {
    rollSel = sel;
    if (sel && playRange.on) { playRange.on = false; syncRangeUI(); }
  }
  function setPlayRange(range) {
    playRange = range;
    if (range && range.on) rollSel = null;
    syncRangeUI();
  }
  function rollCopy() {
    if (!currentSong || !rollSel) return false;
    var trk = currentSong.tracks[rollSel.lane];
    if (!trk) return false;
    var conv = stepsToEvents(trk.steps);
    var evs = conv.evs.filter(function (ev) {
      if (ev.start >= rollSel.end || ev.start + ev.len <= rollSel.start) return false;
      if (trk.wave === 'noise') return true;
      var m = Math.round(freqToMidi(ev.freq));
      return m >= rollSel.minMidi && m <= rollSel.maxMidi;
    }).map(function (ev) { return { off: ev.start - rollSel.start, len: ev.len, freq: ev.freq }; });
    if (!evs.length) return false;
    rollClip = { wave: trk.wave, baseMidi: rollSel.minMidi, evs: evs };
    updateRollButtons();
    return true;
  }
  function rollPaste() {
    if (!currentSong || !rollClip) return false;
    var ti = rollSel ? rollSel.lane : songEdit.track;
    var trk = currentSong.tracks[ti];
    if (!trk) return false;
    var anchorBeat = rollSel ? rollSel.start : 0;
    var anchorMidi = rollSel ? rollSel.minMidi : rollClip.baseMidi;
    pushRollUndo();
    var conv = stepsToEvents(trk.steps);
    var total = conv.total;
    rollClip.evs.forEach(function (ce) {
      var freq;
      if (trk.wave === 'noise') freq = 1;
      else if (rollClip.wave === 'noise') freq = 523.25;
      else {
        var m = Math.round(freqToMidi(ce.freq)) + (anchorMidi - rollClip.baseMidi);
        freq = midiToFreq(Math.max(0, Math.min(127, m)));
      }
      var start = anchorBeat + ce.off;
      conv.evs = conv.evs.filter(function (ev) { return !(start < ev.start + ev.len && start + ce.len > ev.start); });
      conv.evs.push({ start: start, len: ce.len, freq: freq });
      if (start + ce.len > total) total = start + ce.len;
    });
    trk.steps = eventsToSteps(conv.evs, total);
    songEdit.track = ti;
    syncSongAfterEdit();
    return true;
  }
  // Move every note inside the selection rectangle by deltaBeats (selection follows).
  function rollShiftSelection(deltaBeats) {
    if (!currentSong || !rollSel) return false;
    var trk = currentSong.tracks[rollSel.lane];
    if (!trk) return false;
    var conv = stepsToEvents(trk.steps);
    var picked = conv.evs.filter(function (ev) {
      if (ev.start >= rollSel.end || ev.start + ev.len <= rollSel.start) return false;
      if (trk.wave === 'noise') return true;
      var m = Math.round(freqToMidi(ev.freq));
      return m >= rollSel.minMidi && m <= rollSel.maxMidi;
    });
    if (!picked.length) return false;
    var minStart = Math.min.apply(null, picked.map(function (ev) { return ev.start; }));
    var delta = Math.max(deltaBeats, -minStart);
    if (!delta) return false;
    pushRollUndo();
    var moved = picked.map(function (ev) {
      return { start: Math.round((ev.start + delta) * 8) / 8, len: ev.len, freq: ev.freq };
    });
    // unselected notes under the destination are overwritten, like paste
    var rest = conv.evs.filter(function (ev) {
      if (picked.indexOf(ev) >= 0) return false;
      return !moved.some(function (mv) { return mv.start < ev.start + ev.len && mv.start + mv.len > ev.start; });
    });
    var total = conv.total;
    moved.forEach(function (mv) { if (mv.start + mv.len > total) total = mv.start + mv.len; });
    trk.steps = eventsToSteps(rest.concat(moved), total);
    rollSel.start = Math.max(0, Math.round((rollSel.start + delta) * 8) / 8);
    rollSel.end = Math.round((rollSel.end + delta) * 8) / 8;
    songEdit.track = rollSel.lane;
    syncSongAfterEdit();
    return true;
  }
  // Append one empty bar (4 beats of rest) to every track, aligned to the longest track.
  // On an empty song the roll already shows bar 1, so materialize that bar's rest
  // first and then add bar 2 (result: 2 bars, not a still-1-bar song).
  function rollAddBar() {
    var song = ensureSong();
    pushRollUndo();
    if (songBeats(song) === 0) {
      song.tracks.forEach(function (trk) { trk.steps.push([0, 4], [0, 4]); });
      syncSongAfterEdit();
      return;
    }
    var target = songBeats(song) + 4;
    song.tracks.forEach(function (trk) {
      var cur = trk.steps.reduce(function (a, n) { return a + n[1]; }, 0);
      if (cur < target) trk.steps.push([0, Math.round((target - cur) * 1000) / 1000]);
    });
    syncSongAfterEdit();
  }
  // Remove the last bar (4 beats) from every track, aligned to the longest track.
  // Shorter tracks only lose what falls in that region; notes crossing the cut
  // are truncated. Disabled when the song is empty or one bar or less.
  function rollRemoveLastBar() {
    if (!currentSong || songBeats(currentSong) <= 4) return false;
    pushRollUndo();
    var target = Math.round((songBeats(currentSong) - 4) * 1000) / 1000;
    currentSong.tracks.forEach(function (trk) {
      var out = [], t = 0;
      trk.steps.forEach(function (n) {
        if (t >= target) return;
        if (t + n[1] > target) out.push([n[0], Math.round((target - t) * 1000) / 1000]);
        else out.push([n[0], n[1]]);
        t += n[1];
      });
      trk.steps = out;
    });
    if (rollSel) {
      if (rollSel.start >= target) rollSel = null;
      else if (rollSel.end > target) rollSel.end = target;
    }
    if (playRange.on) {
      if (playRange.start >= target) { playRange.on = false; }
      else if (playRange.end > target) playRange.end = target;
      syncRangeUI();
    }
    var maxBarIdx = Math.max(0, Math.ceil(target / 4) - 1);
    if (rollBarIndex > maxBarIdx) rollBarIndex = maxBarIdx;
    syncSongAfterEdit();
    return true;
  }
  // Bar range targeted by "delete selected bars": the loop range if set,
  // else the bars the range selection spans. Null when nothing is selected.
  function selectedBarRange() {
    var a, b;
    if (playRange.on && playRange.end > playRange.start) { a = playRange.start; b = playRange.end; }
    else if (rollSel && rollSel.end > rollSel.start) { a = rollSel.start; b = rollSel.end; }
    else return null;
    return { start: Math.max(0, Math.floor(a / 4) * 4), end: Math.ceil(b / 4) * 4 };
  }
  // Delete the selected bars from every track and close the gap. A note
  // crossing the range is truncated before it and re-attacks after it
  // (the counterpart of the split on empty-bar insert). Shorter tracks
  // only lose what falls inside the range.
  function rollDeleteSelectedBars() {
    if (!currentSong) return false;
    var range = selectedBarRange();
    if (!range || range.start >= songBeats(currentSong)) return false;
    pushRollUndo();
    currentSong.tracks.forEach(function (trk) {
      var out = [], t = 0;
      trk.steps.forEach(function (n) {
        var s0 = t, e0 = t + n[1];
        t = e0;
        if (e0 <= range.start || s0 >= range.end) { out.push([n[0], n[1]]); return; }
        if (s0 < range.start) out.push([n[0], Math.round((range.start - s0) * 1000) / 1000]);
        if (e0 > range.end) out.push([n[0], Math.round((e0 - range.end) * 1000) / 1000]);
      });
      trk.steps = out;
    });
    rollSel = null;
    playRange.on = false;
    var maxBarAfterDel = Math.max(0, Math.ceil(songBeats(currentSong) / 4) - 1);
    if (rollBarIndex > maxBarAfterDel) rollBarIndex = maxBarAfterDel;
    syncRangeUI();
    syncSongAfterEdit();
    return true;
  }
  // Insert one empty bar at the selection start (or range-loop start; else append).
  function rollInsertBar() {
    var song = ensureSong();
    var pos = rollSel ? rollSel.start : (playRange.on ? playRange.start : null);
    if (pos === null || pos === undefined) { rollAddBar(); return; }
    if (songBeats(song) === 0) {
      // Empty song: the visible bar 1 is not materialized yet, so inserting
      // gives bar 1's rest plus the inserted bar (2 bars), like rollAddBar.
      pushRollUndo();
      song.tracks.forEach(function (trk) { trk.steps.push([0, 4], [0, 4]); });
      if (rollSel && rollSel.start >= pos) { rollSel.start += 4; rollSel.end += 4; }
      if (playRange.on) {
        if (playRange.start >= pos) { playRange.start += 4; playRange.end += 4; }
        else if (playRange.end > pos) playRange.end += 4;
        syncRangeUI();
      }
      syncSongAfterEdit();
      return;
    }
    pushRollUndo();
    song.tracks.forEach(function (trk) {
      var out = [], t = 0, inserted = false;
      trk.steps.forEach(function (n) {
        if (!inserted && t + n[1] > pos) {
          if (pos > t) out.push([n[0], Math.round((pos - t) * 1000) / 1000]);
          out.push([0, 4]);
          inserted = true;
          var tail = Math.round((t + n[1] - pos) * 1000) / 1000;
          if (tail > 0) out.push([n[0], tail]);
        } else {
          out.push([n[0], n[1]]);
        }
        t += n[1];
      });
      if (!inserted) {
        if (t < pos) out.push([0, Math.round((pos - t) * 1000) / 1000]);
        out.push([0, 4]);
      }
      trk.steps = out;
    });
    if (rollSel && rollSel.start >= pos) { rollSel.start += 4; rollSel.end += 4; }
    if (playRange.on) {
      if (playRange.start >= pos) { playRange.start += 4; playRange.end += 4; }
      else if (playRange.end > pos) playRange.end += 4;
      syncRangeUI();
    }
    syncSongAfterEdit();
  }
  function rollPos(e) {
    var cv = $('songRoll');
    var r = cv.getBoundingClientRect();
    var x = e.clientX - r.left, y = e.clientY - r.top;
    var beat = (rollGeom.viewStart || 0) + (x - rollGeom.labelW) / rollGeom.pxPerBeat;
    var lane = null, ti = -1;
    rollGeom.lanes.forEach(function (l) {
      if (y >= l.y && y < l.y + rollGeom.headerH + l.h) { lane = l; ti = l.ti; }
    });
    // The key column is drawn stuck to the visible left edge, so its canvas
    // x-range follows the wrap's scroll position.
    var scrollL = (cv.parentElement && cv.parentElement.scrollLeft) || 0;
    return { x: x, y: y, beat: beat, lane: lane, ti: ti,
      inKeys: x >= scrollL && x < scrollL + rollGeom.labelW };
  }
  function rollMidiAt(lane, y) {
    if (lane.noise) return 0;
    var row = Math.floor((y - lane.gy) / lane.rowH);
    return Math.max(lane.min, Math.min(lane.max, lane.max - row));
  }
  function findNoteAt(trk, lane, beat, midi) {
    var conv = stepsToEvents(trk.steps);
    var hit = null;
    conv.evs.forEach(function (ev) {
      if (beat >= ev.start && beat < ev.start + ev.len) {
        if (lane.noise || Math.round(freqToMidi(ev.freq)) === midi) hit = ev;
      }
    });
    return { conv: conv, ev: hit };
  }
  // Right-edge resize zone, scaled so short (32nd) notes can still be grabbed to move.
  function resizeEdgePx(ev) { return Math.min(7, Math.max(2, ev.len * rollGeom.pxPerBeat * 0.35)); }
  function applyRollDrag(trk, d) {
    var evs = d.conv.evs.concat([d.ev]);
    var total = Math.max(d.total, d.ev.start + d.ev.len);
    trk.steps = eventsToSteps(evs, total);
    renderPianoRoll();
  }
  function rollBlip(trk, lane, freq, lenBeats) {
    var d = Math.min(Math.max((lenBeats || 0.5) * songBeatSec(), 0.06), 0.5);
    if (lane.noise) noiseHit(Math.max(d, 0.03), ac().currentTime + 0.01, Math.min(trk.volume, 0.3));
    else tone(freq, d, ac().currentTime + 0.01, trk.wave, Math.min(trk.volume, 0.3));
  }
  // Clicking a key in the left column appends that pitch at the end of the
  // lane's track (which becomes the selected track), at the current length.
  function rollAppendFromKeys(lane, midi) {
    if (!currentSong || !lane || lane.noise || songPlaying) return;
    var trk = currentSong.tracks[lane.ti];
    if (!trk || trk.wave === 'noise') return;
    pushRollUndo();
    var freq = midiToFreq(midi);
    trk.steps.push([freq, songEdit.dur]);
    songEdit.track = lane.ti;
    playSeq([[freq, Math.min(songEdit.dur * songBeatSec(), 0.5)]], trk.wave, Math.min(trk.volume, 0.3));
    syncSongAfterEdit();
  }
  // Floating-bar rest button: append a rest at the selected track's end,
  // at the current length (pairs with key-click note append).
  function rollAppendRest() {
    if (!currentSong || songPlaying) return;
    var trk = currentSong.tracks[songEdit.track];
    if (!trk) return;
    pushRollUndo();
    trk.steps.push([0, songEdit.dur]);
    syncSongAfterEdit();
  }
  function onRollHover(e) {
    if (rollDrag || !currentSong || !rollGeom) return;
    var cv = $('songRoll');
    var p = rollPos(e);
    var cur = '';
    if (p && p.inKeys && p.lane && !p.lane.noise && p.y >= p.lane.gy && !songPlaying) {
      cur = 'pointer';
    } else if (p && !p.inKeys && p.x >= rollGeom.labelW && p.y < rollGeom.rulerH) {
      cur = rollOneBar ? '' : 'ew-resize';
      if (!rollOneBar && playRange.on && playRange.end > playRange.start) {
        var hrx0 = rollGeom.labelW + (playRange.start - (rollGeom.viewStart || 0)) * rollGeom.pxPerBeat;
        var hrx1 = rollGeom.labelW + (playRange.end - (rollGeom.viewStart || 0)) * rollGeom.pxPerBeat;
        if (p.x > hrx0 + 6 && p.x < hrx1 - 6) cur = 'grab';
      }
    } else if (!songPlaying && p && !p.inKeys && p.lane && p.x >= rollGeom.labelW && p.y >= p.lane.gy) {
      var hBeat = snapBeatFloor(p.beat);
      var hMidi = rollMidiAt(p.lane, p.y);
      var found = findNoteAt(currentSong.tracks[p.ti], p.lane, Math.max(0, p.beat), hMidi);
      if (found.ev) {
        var evEndX = rollGeom.labelW + (found.ev.start + found.ev.len - (rollGeom.viewStart || 0)) * rollGeom.pxPerBeat;
        cur = (p.x >= evEndX - resizeEdgePx(found.ev)) ? 'ew-resize' : 'grab';
      } else if (rollSel && rollSel.lane === p.ti && hBeat >= rollSel.start && hBeat < rollSel.end &&
        (p.lane.noise || (hMidi >= rollSel.minMidi && hMidi <= rollSel.maxMidi))) {
        cur = 'grab';
      }
    }
    if (cv.style.cursor !== cur) cv.style.cursor = cur;
  }
  function onRollPointerDown(e) {
    if (e.button !== 0 || !currentSong || !rollGeom) return;
    var p = rollPos(e);
    if (!p) return;
    if (p.inKeys && p.y < rollGeom.rulerH) return;
    if (p.inKeys && p.lane && p.y >= p.lane.gy) {
      // key column: append at the track end; never starts a note drag.
      // (noise lanes have no keys, so they just ignore the click)
      if (!p.lane.noise) rollAppendFromKeys(p.lane, rollMidiAt(p.lane, p.y));
      if (e.preventDefault) e.preventDefault();
      return;
    }
    if (p.x < rollGeom.labelW && !p.inKeys) return;
    if (p.y < rollGeom.rulerH) {
      if (rollOneBar) return; // one-bar view: bar nav owns the loop range
      // ruler drag: set the loop range (drag edges to resize)
      var bar = Math.max(0, Math.floor(p.beat / 4));
      var anchor = bar;
      var rangeMove = false;
      if (playRange.on && playRange.end > playRange.start) {
        var rx0 = rollGeom.labelW + (playRange.start - (rollGeom.viewStart || 0)) * rollGeom.pxPerBeat;
        var rx1 = rollGeom.labelW + (playRange.end - (rollGeom.viewStart || 0)) * rollGeom.pxPerBeat;
        if (Math.abs(p.x - rx0) <= 6) anchor = Math.floor(playRange.end / 4) - 1;
        else if (Math.abs(p.x - rx1) <= 6) anchor = Math.floor(playRange.start / 4);
        else if (p.x > rx0 && p.x < rx1) rangeMove = true;
      }
      if (rangeMove) {
        // drag inside the loop range: move it by whole bars, length preserved
        rollDrag = { mode: 'rangemove', startX: p.x, moved: false, selUndoPushed: false,
          origStart: playRange.start, origEnd: playRange.end };
      } else {
        rollDrag = { mode: 'range', anchorBar: anchor, moved: true, selUndoPushed: false };
        var nextRange = { on: true, start: Math.min(anchor, bar) * 4, end: (Math.max(anchor, bar) + 1) * 4 };
        pushSelectionUndo(null, nextRange);
        rollDrag.selUndoPushed = true;
        setPlayRange(nextRange);
      }
      renderPianoRoll();
      updateRollButtons();
      if (e.preventDefault) e.preventDefault();
      var cvR = $('songRoll');
      cvR.style.cursor = rangeMove ? 'grabbing' : 'ew-resize';
      if (cvR.setPointerCapture && e.pointerId !== undefined && e.pointerId !== null) {
        try { cvR.setPointerCapture(e.pointerId); } catch (err) {}
      }
      return;
    }
    if (!p.lane || songPlaying) return;
    var trk = currentSong.tracks[p.ti];
    songEdit.track = p.ti;
    if (p.y < p.lane.gy) { // header band: select the track
      if (rollSel) pushRollUndo();
      rollSel = null;
      renderSongEditor(); renderTrackControls(); renderPianoRoll(); updateRollButtons();
      return;
    }
    var beat = snapBeatFloor(p.beat);
    var midi = rollMidiAt(p.lane, p.y);
    var found = findNoteAt(trk, p.lane, Math.max(0, p.beat), midi);
    rollDrag = { ti: p.ti, lane: p.lane, startX: p.x, startY: p.y, moved: false, beat: beat, midi: midi, ev: found.ev, conv: found.conv, total: found.conv.total, anchor: { beat: beat, midi: midi } };
    var onResizeEdge = found.ev &&
      p.x >= rollGeom.labelW + (found.ev.start + found.ev.len - (rollGeom.viewStart || 0)) * rollGeom.pxPerBeat - resizeEdgePx(found.ev);
    var inSel = rollSel && rollSel.lane === p.ti && beat >= rollSel.start && beat < rollSel.end &&
      (p.lane.noise || (midi >= rollSel.minMidi && midi <= rollSel.maxMidi));
    if (inSel && !onResizeEdge) {
      // drag inside the selection: move every selected note together
      var picked = found.conv.evs.filter(function (ev) {
        if (ev.start >= rollSel.end || ev.start + ev.len <= rollSel.start) return false;
        if (trk.wave === 'noise') return true;
        var m = Math.round(freqToMidi(ev.freq));
        return m >= rollSel.minMidi && m <= rollSel.maxMidi;
      });
      rollDrag.mode = 'selmove';
      rollDrag.picked = picked.map(function (ev) { return { start: ev.start, len: ev.len, freq: ev.freq }; });
      rollDrag.rest = found.conv.evs.filter(function (ev) { return picked.indexOf(ev) < 0; });
      rollDrag.origSel = { lane: rollSel.lane, start: rollSel.start, end: rollSel.end,
        minMidi: rollSel.minMidi, maxMidi: rollSel.maxMidi };
      rollDrag.undoPushed = false;
      rollDrag.lastDelta = null;
      $('songRoll').style.cursor = 'grabbing';
    } else if (found.ev) {
      var evEndX = rollGeom.labelW + (found.ev.start + found.ev.len - (rollGeom.viewStart || 0)) * rollGeom.pxPerBeat;
      rollDrag.mode = (p.x >= evEndX - resizeEdgePx(found.ev)) ? 'resize' : 'move';
      rollDrag.lastMidi = null; rollDrag.lastLen = null; rollDrag.lastBeat = null;
      $('songRoll').style.cursor = rollDrag.mode === 'resize' ? 'ew-resize' : 'grabbing';
      pushRollUndo();
      rollDrag.conv.evs = rollDrag.conv.evs.filter(function (ev) { return ev !== found.ev; });
    } else {
      rollDrag.mode = 'marquee';
      rollDrag.selUndoPushed = false;
    }
    if (e.preventDefault) e.preventDefault();
    var cv = $('songRoll');
    if (cv.setPointerCapture && e.pointerId !== undefined && e.pointerId !== null) {
      try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    }
  }
  function onRollPointerMove(e) {
    if (!rollDrag || !rollGeom) return;
    var p = rollPos(e);
    if (!p) return;
    if (rollDrag.mode === 'range') {
      var maxBar = Math.max(0, Math.ceil(rollGeom.totalBeats / 4) - 1);
      var bar = Math.max(0, Math.min(maxBar, Math.floor(p.beat / 4)));
      var a = rollDrag.anchorBar;
      var nextRange2 = { on: true, start: Math.min(a, bar) * 4, end: (Math.max(a, bar) + 1) * 4 };
      if (!rollDrag.selUndoPushed && !sameRange(playRange, nextRange2)) {
        pushRollUndo(); rollDrag.selUndoPushed = true;
      }
      setPlayRange(nextRange2);
      renderPianoRoll();
      return;
    }
    if (rollDrag.mode === 'rangemove') {
      var deltaBars = Math.round((p.x - rollDrag.startX) / (rollGeom.pxPerBeat * 4));
      var len = rollDrag.origEnd - rollDrag.origStart;
      var ns = Math.max(0, rollDrag.origStart + deltaBars * 4);
      if (ns !== playRange.start) {
        rollDrag.moved = true;
        if (!rollDrag.selUndoPushed) { pushRollUndo(); rollDrag.selUndoPushed = true; }
      }
      setPlayRange({ on: true, start: ns, end: ns + len });
      renderPianoRoll();
      return;
    }
    if (Math.abs(p.x - rollDrag.startX) > 4 || Math.abs(p.y - rollDrag.startY) > 4) rollDrag.moved = true;
    if (!rollDrag.moved) return;
    var trk = currentSong.tracks[rollDrag.ti];
    var beat = snapBeatFloor(p.beat);
    if (rollDrag.mode === 'move' && rollDrag.ev) {
      var ev = rollDrag.ev;
      ev.start = Math.max(0, Math.min(beat, Math.max(rollGeom.totalBeats, (rollGeom.viewStart || 0) + (rollGeom.viewBeats || 0)) - rollSnapUnit()));
      if (!rollDrag.lane.noise) ev.freq = midiToFreq(rollMidiAt(rollDrag.lane, p.y));
      var mNow = rollDrag.lane.noise ? 0 : Math.round(freqToMidi(ev.freq));
      if (mNow !== rollDrag.lastMidi || (rollDrag.lane.noise && ev.start !== rollDrag.lastBeat)) {
        rollDrag.lastMidi = mNow; rollDrag.lastBeat = ev.start;
        rollBlip(trk, rollDrag.lane, ev.freq, ev.len);
      }
      applyRollDrag(trk, rollDrag);
    } else if (rollDrag.mode === 'resize' && rollDrag.ev) {
      var ev2 = rollDrag.ev;
      ev2.len = Math.max(rollSnapUnit(), roundBeat(beat + rollSnapUnit() - ev2.start));
      if (ev2.len !== rollDrag.lastLen) {
        rollDrag.lastLen = ev2.len;
        rollBlip(trk, rollDrag.lane, ev2.freq, ev2.len);
      }
      applyRollDrag(trk, rollDrag);
    } else if (rollDrag.mode === 'selmove') {
      var dBeat = Math.round((p.x - rollDrag.startX) / rollGeom.pxPerBeat / rollSnapUnit()) * rollSnapUnit();
      var dMidi = rollDrag.lane.noise ? 0 : -Math.round((p.y - rollDrag.startY) / rollDrag.lane.rowH);
      var os = rollDrag.origSel;
      dBeat = Math.max(dBeat, -os.start);
      rollDrag.picked.forEach(function (ev) { dBeat = Math.max(dBeat, -ev.start); });
      if (!rollDrag.lane.noise) {
        dMidi = Math.max(dMidi, -os.minMidi);
        dMidi = Math.min(dMidi, 127 - os.maxMidi);
        rollDrag.picked.forEach(function (ev) {
          var m = Math.round(freqToMidi(ev.freq));
          dMidi = Math.max(dMidi, -m);
          dMidi = Math.min(dMidi, 127 - m);
        });
      }
      var key = dBeat + '/' + dMidi;
      if (key === rollDrag.lastDelta) return;
      rollDrag.lastDelta = key;
      if ((dBeat || dMidi) && !rollDrag.undoPushed) { pushRollUndo(); rollDrag.undoPushed = true; }
      var movedEvs = rollDrag.picked.map(function (ev) {
        var freq = ev.freq;
        if (!rollDrag.lane.noise && dMidi) {
          freq = midiToFreq(Math.max(0, Math.min(127, Math.round(freqToMidi(ev.freq)) + dMidi)));
        }
        return { start: Math.round((ev.start + dBeat) * 8) / 8, len: ev.len, freq: freq };
      });
      var restEvs = rollDrag.rest.filter(function (ev) {
        return !movedEvs.some(function (mv) { return mv.start < ev.start + ev.len && mv.start + mv.len > ev.start; });
      });
      var total2 = rollDrag.total;
      movedEvs.forEach(function (mv) { if (mv.start + mv.len > total2) total2 = mv.start + mv.len; });
      trk.steps = eventsToSteps(restEvs.concat(movedEvs), total2);
      rollSel = { lane: os.lane,
        start: Math.round((os.start + dBeat) * 8) / 8,
        end: Math.round((os.end + dBeat) * 8) / 8,
        minMidi: rollDrag.lane.noise ? 0 : os.minMidi + dMidi,
        maxMidi: rollDrag.lane.noise ? 0 : os.maxMidi + dMidi };
      renderPianoRoll();
      updateRollButtons();
    } else if (rollDrag.mode === 'marquee') {
      var anchor = rollDrag.anchor;
      var b0 = Math.min(anchor.beat, beat), b1 = Math.max(anchor.beat, beat) + rollSnapUnit();
      var m2 = rollDrag.lane.noise ? 0 : rollMidiAt(rollDrag.lane, p.y);
      var nextSel = { lane: rollDrag.ti,
        start: Math.floor(b0 / 4) * 4,
        end: Math.min(Math.ceil(b1 / 4) * 4, Math.max(rollGeom.totalBeats, (rollGeom.viewStart || 0) + (rollGeom.viewBeats || 0))),
        minMidi: rollDrag.lane.noise ? 0 : Math.min(anchor.midi, m2),
        maxMidi: rollDrag.lane.noise ? 0 : Math.max(anchor.midi, m2) };
      if (!rollDrag.selUndoPushed) {
        // one undo step per marquee gesture, pushed at its first change
        var before = rollUndoStack.length;
        pushSelectionUndo(nextSel, playRange.on
          ? { on: false, start: playRange.start, end: playRange.end } : playRange);
        if (rollUndoStack.length !== before) rollDrag.selUndoPushed = true;
      }
      setRollSel(nextSel);
      renderPianoRoll();
      updateRollButtons();
    }
  }
  function onRollPointerUp() {
    if (!rollDrag) return;
    var d = rollDrag;
    rollDrag = null;
    var cvUp = $('songRoll'); if (cvUp) cvUp.style.cursor = '';
    if (d.mode === 'range' || d.mode === 'rangemove') return;
    if (d.mode === 'selmove') {
      if (d.moved && d.undoPushed) syncSongAfterEdit();
      else { renderPianoRoll(); updateRollButtons(); }
      return;
    }
    if (!d.moved) { rollClickAt(d); return; }
    if (d.mode === 'move' || d.mode === 'resize') syncSongAfterEdit();
    else if (d.mode === 'marquee') { renderPianoRoll(); updateRollButtons(); }
  }
  function rollClickAt(d) {
    // Phase 2 behavior: click a note to erase it, click empty to place one
    var trk = currentSong.tracks[d.ti];
    var conv = stepsToEvents(trk.steps);
    var total = conv.total;
    if (d.lane.noise) {
      var hit = null;
      conv.evs.forEach(function (ev) { if (d.beat >= ev.start && d.beat < ev.start + ev.len) hit = ev; });
      if (hit) {
        pushRollUndo();
        conv.evs = conv.evs.filter(function (ev) { return ev !== hit; });
      } else {
        pushRollUndo();
        conv.evs.push({ start: d.beat, len: songEdit.dur, freq: 1 });
        if (d.beat + songEdit.dur > total) total = d.beat + songEdit.dur;
        noiseHit(Math.max(songEdit.dur * songBeatSec(), 0.03), ac().currentTime + 0.02, Math.min(trk.volume, 0.3));
      }
    } else {
      var freq = midiToFreq(d.midi);
      var hitEv = null;
      conv.evs.forEach(function (ev) {
        if (Math.round(freqToMidi(ev.freq)) === d.midi && d.beat >= ev.start && d.beat < ev.start + ev.len) hitEv = ev;
      });
      if (hitEv) {
        pushRollUndo();
        conv.evs = conv.evs.filter(function (ev) { return ev !== hitEv; });
      } else {
        pushRollUndo();
        conv.evs = conv.evs.filter(function (ev) { return !(d.beat >= ev.start && d.beat < ev.start + ev.len); });
        conv.evs.push({ start: d.beat, len: songEdit.dur, freq: freq });
        if (d.beat + songEdit.dur > total) total = d.beat + songEdit.dur;
        playSeq([[freq, Math.min(songEdit.dur * songBeatSec(), 0.5)]], trk.wave, Math.min(trk.volume, 0.3));
      }
    }
    trk.steps = eventsToSteps(conv.evs, total);
    songEdit.track = d.ti;
    syncSongAfterEdit();
  }
  function rollTick() {
    if (!songPlaying || !rollPlay) { renderPianoRoll(); renderSingleSongRoll(); return; }
    var beat = currentPlayBeat();
    renderPianoRoll(beat);
    if (songPlaying.singleRoll) renderSingleSongRoll(beat);
    if (songPlaying && window.requestAnimationFrame) {
      songPlaying.rafId = requestAnimationFrame(rollTick);
    }
  }

  /* ================= song editor ================= */
  var songEdit = { track: 0, dur: 0.5 };
  function ensureSong() {
    if (currentSong) return currentSong;
    currentSong = { title: '', bpm: 120, loop: false, tracks: [{ wave: 'square', volume: 0.2, steps: [] }] };
    songEdit.track = 0;
    if ($('songBpm')) $('songBpm').value = 120;
    return currentSong;
  }
  function songBeatSec() { return currentSong ? 60 / currentSong.bpm : 0.5; }
  function syncSongAfterEdit() {
    renderSongEditor();
    renderTrackControls();
    renderSongPreview();
    renderPianoRoll();
    updateRollButtons();
  }
  // Floating-bar track switcher: number buttons for the existing tracks,
  // shown only with 2+ tracks. With tracks present the bar grows a top row
  // (tracks + bar-nav); single-track songs keep the original one-row bar
  // with the bar-nav in the main row.
  function renderFloatTracks() {
    var wrap = $('floatTracks'), top = $('floatRowTop'), main = $('floatRowMain');
    if (!wrap || !top || !main) return;
    var n = currentSong ? currentSong.tracks.length : 0;
    wrap.innerHTML = '';
    top.hidden = n < 2;
    var nav = $('floatBarNav');
    if (nav) (n >= 2 ? top : main).appendChild(nav);
    if (n < 2) return;
    currentSong.tracks.forEach(function (tr, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'float-track' + (i === songEdit.track ? ' on' : '');
      b.style.setProperty('--tc', 'var(' + TRACK_COLOR_VARS[i % TRACK_COLOR_VARS.length] + ')');
      b.textContent = String(i + 1);
      b.title = t('trackN', { n: i + 1 });
      b.setAttribute('aria-label', t('trackN', { n: i + 1 }));
      if (i === songEdit.track) b.setAttribute('aria-current', 'true');
      b.onclick = function () {
        if (rollSel && rollSel.lane !== i) pushRollUndo();
        songEdit.track = i;
        if (rollSel && rollSel.lane !== i) rollSel = null;
        renderSongEditor(); renderTrackControls(); renderPianoRoll(); updateRollButtons();
      };
      wrap.appendChild(b);
    });
  }
  function renderSongEditor() {
    var tabs = $('songTrackTabs');
    if (!tabs) return;
    tabs.innerHTML = '';
    if (!currentSong) { renderFloatTracks(); return; }
    if (songEdit.track >= currentSong.tracks.length) songEdit.track = 0;
    currentSong.tracks.forEach(function (tr, i) {
      var b = document.createElement('button');
      b.className = 'chip tchip' + (i === songEdit.track ? ' on' : '');
      b.style.setProperty('--tc', 'var(' + TRACK_COLOR_VARS[i % TRACK_COLOR_VARS.length] + ')');
      var dot = document.createElement('span');
      dot.className = 'gdot';
      b.appendChild(dot);
      b.appendChild(document.createTextNode(t('trackN', { n: i + 1 }) + ' (' + tr.wave + ', ' + tr.steps.length + ')'));
      b.onclick = function () {
        if (rollSel && rollSel.lane !== i) pushRollUndo();
        songEdit.track = i;
        if (rollSel && rollSel.lane !== i) rollSel = null;
        renderSongEditor(); renderTrackControls(); renderPianoRoll(); updateRollButtons();
      };
      tabs.appendChild(b);
    });
    var add = $('songAddTrack');
    if (add) add.disabled = currentSong.tracks.length >= 4;
    document.querySelectorAll('.sdur').forEach(function (b) {
      b.classList.toggle('on', Math.abs(parseFloat(b.dataset.sdur) - songEdit.dur) < 0.001);
    });
    renderFloatTracks();
    updateRollButtons();
    saveSongDraft();
  }
  // Drag to move a floating toolbar (grip or bar background), position
  // saved per storageKey; double-click the grip/bar to reset.
  // Semi-transparent while the page is scrolling. Returns a clamp()
  // to re-apply the saved position once the bar becomes visible.
  function makeFloatBarDraggable(bar, storageKey) {
    if (!bar) return function () {};
    var pos = null;
    try { pos = JSON.parse(localStorage.getItem(storageKey) || 'null'); } catch (e) {}
    var clamp = function () {
      if (!pos) return;
      var r = bar.getBoundingClientRect();
      if (!r.width) return; // hidden (mode off): keep saved pos as-is
      pos.x = Math.max(4, Math.min(window.innerWidth - r.width - 4, pos.x));
      pos.y = Math.max(4, Math.min(window.innerHeight - r.height - 4, pos.y));
      bar.style.left = pos.x + 'px';
      bar.style.top = pos.y + 'px';
      bar.style.bottom = 'auto';
      bar.classList.add('custom');
    };
    clamp();
    window.addEventListener('resize', clamp);
    var dragState = null;
    bar.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      if (e.target.closest && e.target.closest('button')) return;
      var r = bar.getBoundingClientRect();
      dragState = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      pos = { x: r.left, y: r.top };
      bar.classList.add('dragging');
      bar.classList.remove('scrolling');
      try { bar.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    });
    bar.addEventListener('pointermove', function (e) {
      if (!dragState) return;
      pos = { x: e.clientX - dragState.dx, y: e.clientY - dragState.dy };
      clamp();
    });
    var endDrag = function () {
      if (!dragState) return;
      dragState = null;
      bar.classList.remove('dragging');
      try { localStorage.setItem(storageKey, JSON.stringify(pos)); } catch (e) {}
    };
    bar.addEventListener('pointerup', endDrag);
    bar.addEventListener('pointercancel', endDrag);
    bar.addEventListener('dblclick', function (e) {
      if (e.target.closest && e.target.closest('button')) return;
      pos = null;
      bar.classList.remove('custom');
      bar.style.left = ''; bar.style.top = ''; bar.style.bottom = '';
      try { localStorage.removeItem(storageKey); } catch (err) {}
    });
    var scrollTimer = null;
    var onAnyScroll = function () {
      if (dragState) return;
      bar.classList.add('scrolling');
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(function () { bar.classList.remove('scrolling'); }, 300);
    };
    window.addEventListener('scroll', onAnyScroll, { passive: true });
    document.addEventListener('scroll', onAnyScroll, { passive: true, capture: true });
    bar.addEventListener('pointerenter', function () { bar.classList.remove('scrolling'); });
    return clamp;
  }
  function initSongEditor() {
    if (!$('songTrackTabs')) return;
    // Rarely-used groups fold away on narrow screens; keep them open on PC.
    if (window.innerWidth > 640) {
      document.querySelectorAll('details.wide-open').forEach(function (d) { d.open = true; });
    }
    var cv = $('songRoll');
    if (cv) {
      cv.addEventListener('pointerdown', onRollPointerDown);
      cv.addEventListener('pointermove', onRollHover);
      window.addEventListener('pointermove', onRollPointerMove);
      window.addEventListener('pointerup', onRollPointerUp);
      window.addEventListener('pointercancel', function () { rollDrag = null; cv.style.cursor = ''; });
    }
    if ($('rollUndo')) $('rollUndo').onclick = doRollUndo;
    if ($('rollCopy')) $('rollCopy').onclick = function () { rollCopy(); };
    if ($('rollPaste')) $('rollPaste').onclick = function () { rollPaste(); };
    if ($('rollClearSel')) $('rollClearSel').onclick = function () { rollClearSelection(); };
    if ($('rollZoomOut')) $('rollZoomOut').onclick = function () { setRollZoom(rollPxPerBeat / 1.25); };
    if ($('rollZoomIn')) $('rollZoomIn').onclick = function () { setRollZoom(rollPxPerBeat * 1.25); };
    if ($('rollShiftLeft')) $('rollShiftLeft').onclick = function () { rollShiftSelection(-1); };
    if ($('rollShiftRight')) $('rollShiftRight').onclick = function () { rollShiftSelection(1); };
    if ($('rollAddBar')) $('rollAddBar').onclick = function () { rollAddBar(); };
    if ($('rollInsertBar')) $('rollInsertBar').onclick = function () { rollInsertBar(); };
    if ($('rollRemoveBar')) $('rollRemoveBar').onclick = function () { rollRemoveLastBar(); };
    if ($('rollDeleteBars')) $('rollDeleteBars').onclick = function () { rollDeleteSelectedBars(); };
    if ($('rollOneBar')) $('rollOneBar').onchange = function () { setRollOneBar(this.checked); };
    if ($('rollShowForkBase')) {
      $('rollShowForkBase').checked = rollShowForkBase;
      $('rollShowForkBase').onchange = function () { setRollShowForkBase(this.checked); };
    }
    if ($('rollBarPrev')) $('rollBarPrev').onclick = function () { setRollBarIndex(rollBarIndex - 1); };
    if ($('rollBarNext')) $('rollBarNext').onclick = function () { setRollBarIndex(rollBarIndex + 1); };
    // Floating toolbar (prototype): duplicates length/play/undo/bar-nav near
    // the thumb; length buttons share the .sdur wiring and .on sync above.
    if ($('floatUndo')) $('floatUndo').onclick = doRollUndo;
    if ($('floatRest')) $('floatRest').onclick = rollAppendRest;
    if ($('floatBarPrev')) $('floatBarPrev').onclick = function () { setRollBarIndex(rollBarIndex - 1); };
    if ($('floatBarNext')) $('floatBarNext').onclick = function () { setRollBarIndex(rollBarIndex + 1); };
    if ($('floatPlay')) $('floatPlay').onclick = function () {
      if (songPlaying) { stopSong(); return; }
      if (!currentSong) return;
      playSong(currentSong, $('songPlay'));
    };
    // Show the floating bar only while the piano-roll section is on screen
    // (it lives inside #songMode, so pack mode hides it automatically).
    var floatBar = $('rollFloatBar');
    var rollSection = floatBar && floatBar.closest ? floatBar.closest('.editor-section') : null;
    if (floatBar && rollSection && window.IntersectionObserver) {
      new IntersectionObserver(function (entries) {
        floatBar.classList.toggle('show', entries[0].isIntersecting);
      }, { rootMargin: '-40px 0px -40px 0px' }).observe(rollSection);
    } else if (floatBar) {
      floatBar.classList.add('show');
    }
    songFloatClamp = makeFloatBarDraggable(floatBar, 'sfx-floatbar-pos');
    syncPlayLabels();
    document.addEventListener('keydown', function (e) {
      if (!currentSong) return;
      var tag = (document.activeElement && document.activeElement.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!$('songMode') || $('songMode').style.display === 'none') return;
      if (e.key === 'Escape' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (rollClearSelection()) e.preventDefault();
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      var k = (e.key || '').toLowerCase();
      if (k === 'z' && !e.shiftKey) { doRollUndo(); e.preventDefault(); }
      else if (k === 'c') { if (rollCopy()) e.preventDefault(); }
      else if (k === 'v') { if (rollPaste()) e.preventDefault(); }
    });
    if ($('songRoll') && $('songRoll').parentElement) $('songRoll').parentElement.addEventListener('scroll', function () { if (!songPlaying) renderPianoRoll(); });
    if ($('songNew')) $('songNew').onclick = function () {
      exitForkMode();
      currentSong = null;
      currentSongOwnerPubkey = null;
      currentSongPendingOwnMeta = null;
      trackMutes = [];
      rollSel = null;
      rollUndoStack = [];
      ensureSong();
      if ($('songTitle')) currentSong.title = $('songTitle').value.trim();
      songNameVal = slugify($('songName') ? $('songName').value : '');
      if ($('dvalSong')) $('dvalSong').textContent = 'sfx-song/' + songNameVal;
      syncSongAfterEdit();
      updateRollButtons();
    };
    if ($('songBpm')) $('songBpm').oninput = function () {
      var v = parseFloat($('songBpm').value);
      if (currentSong && v >= 40 && v <= 300) { currentSong.bpm = v; renderSongPreview(); }
      else saveSongDraft();
    };
    document.querySelectorAll('.sdur').forEach(function (b) {
      b.onclick = function () { songEdit.dur = parseFloat(b.dataset.sdur); renderSongEditor(); renderPianoRoll(); };
    });
    if ($('songClearTrack')) $('songClearTrack').onclick = function () {
      if (!currentSong) return;
      pushRollUndo();
      currentSong.tracks[songEdit.track].steps = [];
      syncSongAfterEdit();
    };
    var addSongTrack = function () {
      var song = ensureSong();
      if (song.tracks.length >= 4) return;
      var waves = ['square', 'square', 'triangle', 'noise'];
      song.tracks.push({ wave: waves[song.tracks.length] || 'square', volume: 0.15, steps: [] });
      songEdit.track = song.tracks.length - 1;
      syncSongAfterEdit();
    };
    if ($('songAddTrack')) $('songAddTrack').onclick = addSongTrack;
    if ($('songDelTrack')) $('songDelTrack').onclick = function () {
      if (!currentSong || currentSong.tracks.length <= 1) return;
      pushRollUndo();
      currentSong.tracks.splice(songEdit.track, 1);
      trackMutes.splice(songEdit.track, 1);
      rollSel = null;
      songEdit.track = 0;
      syncSongAfterEdit();
      updateRollButtons();
    };
    if (!currentSong) {
      ensureSong();
      if ($('songTitle')) currentSong.title = $('songTitle').value.trim();
      var bpmIn = $('songBpm') ? parseFloat($('songBpm').value) : NaN;
      if (isFinite(bpmIn) && bpmIn >= 40 && bpmIn <= 300) currentSong.bpm = bpmIn;
      if ($('songLoop')) currentSong.loop = !!$('songLoop').checked;
      if ($('songCollab')) currentSong.collab = !!$('songCollab').checked;
    }
    renderTrackControls();
    renderSongEditor();
    renderSongPreview();
    if (rollOneBar) applyOneBarRange();
    syncOneBarUI();
    renderPianoRoll();
  }

  /* ================= progress drafts (studio page only) ================= */
  var PACK_DRAFT_KEY = 'sfx-draft-pack';
  var SONG_DRAFT_KEY = 'sfx-draft-song';
  var draftMeta = {
    pack: { sig: null, suppressed: null, statusKey: 'draftAuto', time: null },
    song: { sig: null, suppressed: null, statusKey: 'draftAuto', time: null }
  };
  function cloneDraftValue(v) { return JSON.parse(JSON.stringify(v)); }
  function draftSignature(state) { return JSON.stringify(state); }
  function draftTimeText(ts) {
    var d = new Date(ts || Date.now());
    try { return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return d.toTimeString().slice(0, 5); }
  }
  function setDraftStatus(type, key, time) {
    var meta = draftMeta[type];
    meta.statusKey = key;
    meta.time = time || null;
    var el = $(type === 'pack' ? 'packDraftStatus' : 'songDraftStatus');
    if (el) el.textContent = t(key, { time: draftTimeText(meta.time) });
    var clearBtn = $(type === 'pack' ? 'packDraftClear' : 'songDraftClear');
    if (clearBtn) {
      var hasDraft = false;
      try { hasDraft = !!localStorage.getItem(type === 'pack' ? PACK_DRAFT_KEY : SONG_DRAFT_KEY); } catch (e) {}
      clearBtn.disabled = !hasDraft;
    }
  }
  function refreshDraftStatuses() {
    ['pack', 'song'].forEach(function (type) {
      var meta = draftMeta[type];
      if ($(type === 'pack' ? 'packDraftStatus' : 'songDraftStatus')) {
        setDraftStatus(type, meta.statusKey, meta.time);
      }
    });
  }
  function saveDraft(type, key, state, isDefault) {
    if (!state) return;
    var meta = draftMeta[type];
    var sig = draftSignature(state);
    if (sig === meta.sig || sig === meta.suppressed) return;
    var hasDraft = false;
    try { hasDraft = !!localStorage.getItem(key); } catch (e) {}
    if (isDefault && !hasDraft) {
      meta.sig = sig;
      setDraftStatus(type, 'draftAuto');
      return;
    }
    var savedAt = Date.now();
    try {
      var stored = cloneDraftValue(state);
      stored.savedAt = savedAt;
      localStorage.setItem(key, JSON.stringify(stored));
    } catch (e) { return; }
    meta.sig = sig;
    meta.suppressed = null;
    setDraftStatus(type, 'draftSaved', savedAt);
  }
  function clearDraft(type, key, state) {
    try { localStorage.removeItem(key); } catch (e) {}
    var meta = draftMeta[type];
    meta.sig = null;
    meta.suppressed = state ? draftSignature(state) : null;
    setDraftStatus(type, 'draftCleared');
  }
  function cleanDraftSteps(value, maxDur) {
    if (!Array.isArray(value) || value.length > 10000) return null;
    var out = [];
    for (var i = 0; i < value.length; i++) {
      var n = value[i];
      if (!Array.isArray(n) || n.length < 2) return null;
      var f = Number(n[0]), d = Number(n[1]);
      if (!isFinite(f) || !isFinite(d) || f < 0 || f > 20000 || d <= 0 || d > maxDur) return null;
      out.push([f, d]);
    }
    return out;
  }
  function cleanDraftSounds(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    var names = Object.keys(value);
    if (names.length > 64) return null;
    var out = {};
    for (var i = 0; i < names.length; i++) {
      var steps = cleanDraftSteps(value[names[i]], 60);
      if (!steps || !steps.length) return null;
      out[names[i]] = steps;
    }
    return out;
  }
  function packDraftState() {
    if (!$('packDraftStatus') || !$('notes')) return null;
    return {
      version: 1,
      name: $('packName') ? $('packName').value : '',
      title: $('packTitle') ? $('packTitle').value : '',
      wave: packWave(),
      volume: packVol(),
      target: $('targetSound') ? $('targetSound').value : 'publish',
      melody: cloneDraftValue(melody),
      sounds: cloneDraftValue(packSounds),
      dur: dur,
      oct: packOct
    };
  }
  function isDefaultPackDraft(state) {
    return (state.name === '' || state.name === 'my-pack') && !state.title && state.wave === 'square' &&
      Math.abs(state.volume - 0.06) < 0.001 && state.target === 'publish' &&
      JSON.stringify(state.melody) === JSON.stringify(PRESETS.publish) &&
      !Object.keys(state.sounds).length && Math.abs(state.dur - 0.09) < 0.001 && state.oct === 5;
  }
  function savePackDraft() {
    var state = packDraftState();
    if (state) saveDraft('pack', PACK_DRAFT_KEY, state, isDefaultPackDraft(state));
  }
  function restorePackDraft() {
    if (!$('packDraftStatus')) return;
    var raw = null;
    try { raw = localStorage.getItem(PACK_DRAFT_KEY); } catch (e) {}
    if (!raw) { setDraftStatus('pack', 'draftAuto'); return; }
    var draft = null;
    try { draft = JSON.parse(raw); } catch (e) {}
    var cleanMelody = draft && cleanDraftSteps(draft.melody, 60);
    var cleanSounds = draft && cleanDraftSounds(draft.sounds);
    if (!draft || draft.version !== 1 || !cleanMelody || !cleanSounds) {
      try { localStorage.removeItem(PACK_DRAFT_KEY); } catch (e) {}
      setDraftStatus('pack', 'draftAuto');
      return;
    }
    melody = cleanMelody;
    packSounds = cleanSounds;
    dur = [0.045, 0.09, 0.18].indexOf(Number(draft.dur)) >= 0 ? Number(draft.dur) : 0.09;
    packOct = Math.max(3, Math.min(6, parseInt(draft.oct, 10) || 5));
    if ($('packName')) $('packName').value = String(draft.name || '').slice(0, 128);
    if ($('packTitle')) $('packTitle').value = String(draft.title || '').slice(0, 128);
    if ($('waveSel') && ['square', 'triangle', 'sine', 'sawtooth'].indexOf(draft.wave) >= 0) $('waveSel').value = draft.wave;
    if ($('vol')) $('vol').value = Math.max(0.01, Math.min(0.3, Number(draft.volume) || 0.06));
    if ($('targetSound')) {
      ensureTargetOption(String(draft.target || 'publish'));
      $('targetSound').value = String(draft.target || 'publish');
    }
    draftMeta.pack.sig = draftSignature(packDraftState());
    setDraftStatus('pack', 'draftRestored', draft.savedAt);
  }
  function cleanDraftSong(value) {
    if (!value || typeof value !== 'object' || !Array.isArray(value.tracks) ||
        value.tracks.length < 1 || value.tracks.length > 4) return null;
    var tracks = [];
    for (var i = 0; i < value.tracks.length; i++) {
      var tr = value.tracks[i];
      if (!tr || ['square', 'triangle', 'sine', 'sawtooth', 'noise'].indexOf(tr.wave) < 0) return null;
      var steps = cleanDraftSteps(tr.steps, 4800);
      if (!steps) return null;
      tracks.push({
        wave: tr.wave,
        volume: Math.max(0.01, Math.min(0.3, Number(tr.volume) || 0.2)),
        steps: steps
      });
    }
    return {
      title: String(value.title || '').slice(0, 128),
      bpm: Math.max(40, Math.min(300, Number(value.bpm) || 120)),
      loop: !!value.loop,
      tracks: tracks
    };
  }
  function currentForkDraftInfo() {
    if (forkBase) {
      var naddr = '';
      try { naddr = naddrOf(forkBase.parentEv.kind || 30078, forkBase.parentEv.pubkey, dTagOf({ ev: forkBase.parentEv })); } catch (e) {}
      if (!naddr && $('songForkNaddr')) naddr = $('songForkNaddr').value.trim();
      return {
        parentId: forkBase.parentId || '',
        rootId: forkBase.rootId || '',
        address: '30078:' + forkBase.parentEv.pubkey + ':' + dTagOf({ ev: forkBase.parentEv }),
        naddr: naddr
      };
    }
    var pending = pendingForkEdit || pendingDraftFork;
    if (pending) {
      return {
        parentId: pending.parentId || '',
        rootId: pending.rootId || '',
        address: pending.address || '',
        naddr: pending.naddr || ($('songForkNaddr') ? $('songForkNaddr').value.trim() : '')
      };
    }
    return null;
  }
  function cleanDraftFork(value) {
    if (!value || typeof value !== 'object') return null;
    var parentId = isHex64Fork(value.parentId) ? String(value.parentId).toLowerCase() : '';
    var rootId = isHex64Fork(value.rootId) ? String(value.rootId).toLowerCase() : parentId;
    var addrObj = parseSongAddress(value.address);
    var address = addrObj ? ('30078:' + addrObj.pubkey + ':' + addrObj.identifier) : '';
    var rawNaddr = typeof value.naddr === 'string' ? value.naddr.trim() : '';
    var dec = rawNaddr ? naddrDecode(rawNaddr) : null;
    var validNaddr = (dec && dec.kind === 30078 && String(dec.identifier || '').indexOf('sfx-song/') === 0) ? rawNaddr : '';
    if (!parentId && !address && !validNaddr) return null;
    return { parentId: parentId, rootId: rootId, address: address, relays: [], naddr: validNaddr };
  }
  function songDraftState() {
    if (!$('songDraftStatus')) return null;
    return {
      version: 1,
      name: $('songName') ? $('songName').value : songNameVal,
      title: $('songTitle') ? $('songTitle').value : '',
      bpm: $('songBpm') ? Number($('songBpm').value) : 120,
      loop: $('songLoop') ? !!$('songLoop').checked : false,
      collab: $('songCollab') ? !!$('songCollab').checked : false,
      song: currentSong ? cloneDraftValue(currentSong) : null,
      edit: { track: songEdit.track, dur: songEdit.dur, oct: songEdit.oct },
      fork: currentForkDraftInfo()
    };
  }
  function isDefaultSongDraft(state) {
    if ((state.name !== '' && state.name !== 'my-song') || state.title || state.bpm !== 120 || state.loop || state.collab || state.fork) return false;
    if (!state.song) return true;
    return !state.song.title && state.song.bpm === 120 && !state.song.loop &&
      state.song.tracks.length === 1 && state.song.tracks[0].wave === 'square' &&
      Math.abs(state.song.tracks[0].volume - 0.2) < 0.001 && !state.song.tracks[0].steps.length;
  }
  function saveSongDraft() {
    var state = songDraftState();
    if (state) saveDraft('song', SONG_DRAFT_KEY, state, isDefaultSongDraft(state));
  }
  function restoreSongDraft() {
    if (!$('songDraftStatus')) return;
    var raw = null;
    try { raw = localStorage.getItem(SONG_DRAFT_KEY); } catch (e) {}
    if (!raw) { setDraftStatus('song', 'draftAuto'); return; }
    var draft = null;
    try { draft = JSON.parse(raw); } catch (e) {}
    var cleanSong = draft && draft.song ? cleanDraftSong(draft.song) : null;
    if (!draft || draft.version !== 1 || (draft.song && !cleanSong)) {
      try { localStorage.removeItem(SONG_DRAFT_KEY); } catch (e) {}
      setDraftStatus('song', 'draftAuto');
      return;
    }
    currentSong = cleanSong;
    songNameVal = slugify(draft.name);
    if ($('songName')) $('songName').value = String(draft.name || songNameVal).slice(0, 128);
    if ($('songTitle')) $('songTitle').value = String(draft.title || (cleanSong && cleanSong.title) || '').slice(0, 128);
    if ($('songBpm')) $('songBpm').value = Math.max(40, Math.min(300, Number(draft.bpm) || (cleanSong && cleanSong.bpm) || 120));
    if ($('songLoop')) $('songLoop').checked = !!draft.loop;
    if ($('songCollab')) $('songCollab').checked = !!(draft.collab ?? (cleanSong && cleanSong.collab));
    if ($('dvalSong')) $('dvalSong').textContent = 'sfx-song/' + songNameVal;
    var edit = draft.edit || {};
    songEdit.track = Math.max(0, Math.min(cleanSong ? cleanSong.tracks.length - 1 : 0, parseInt(edit.track, 10) || 0));
    songEdit.dur = [0.125, 0.25, 0.5, 1, 2].indexOf(Number(edit.dur)) >= 0 ? Number(edit.dur) : 0.5;
    songEdit.oct = Math.max(3, Math.min(6, parseInt(edit.oct, 10) || 5));
    pendingDraftFork = cleanDraftFork(draft.fork);
    if (pendingDraftFork && pendingDraftFork.naddr) {
      syncForkNaddrInputs(pendingDraftFork.naddr);
    }
    draftMeta.song.sig = draftSignature(songDraftState());
    setDraftStatus('song', 'draftRestored', draft.savedAt);
  }
  function restorePendingDraftFork() {
    if (!$('songStudio')) return;
    if (!pendingDraftFork || forkBase || pendingForkEdit || forkLoadSeq > 0 || !currentSong) return;
    var info = pendingDraftFork;
    pendingDraftFork = null;
    pendingForkEdit = info;
    if (info.naddr) syncForkNaddrInputs(info.naddr);
    attachForkBaseForEdit(pendingForkEdit, $('songForkStatus'));
  }
  function initDrafts() {
    if ($('packDraftClear')) {
      $('packDraftClear').onclick = function () { clearDraft('pack', PACK_DRAFT_KEY, packDraftState()); };
    }
    if ($('songDraftClear')) {
      $('songDraftClear').onclick = function () { clearDraft('song', SONG_DRAFT_KEY, songDraftState()); };
    }
    restorePackDraft();
    restoreSongDraft();
  }

  /* ================= mode tabs / toggles / init ================= */
  function syncLoopUI() {
    var hl = $('helperLoop'), lp = $('songLoop');
    if (hl && lp) hl.checked = lp.checked;
  }
  function syncRangeUI() {
    var on = $('helperRangeOn'), st = $('helperRangeStart'), en = $('helperRangeEnd');
    if (on) on.checked = playRange.on;
    if (st) st.value = Math.floor(playRange.start / 4) + 1;
    if (en) en.value = Math.max(1, Math.floor(playRange.end / 4));
    updateRollButtons();
  }
  function syncTempoUI() {
    var v = $('songTempo') ? $('songTempo').value : '1';
    var pct = Math.round(parseFloat(v) * 100) + '%';
    if ($('songTempoVal')) $('songTempoVal').textContent = pct;
    if ($('helperTempo')) $('helperTempo').value = v;
    if ($('helperTempoVal')) $('helperTempoVal').textContent = pct;
  }
  var helperOn = false;
  var helperHelpOn = true;
  function updateHelperHelp() {
    var wrap = $('helperHintWrap');
    if (wrap) wrap.classList.toggle('closed', !helperHelpOn);
    var btn = $('helperHelp');
    if (btn) {
      btn.classList.toggle('on', helperHelpOn);
      btn.setAttribute('aria-expanded', helperHelpOn ? 'true' : 'false');
    }
  }
  function updateHelperVisibility() {
    var win = $('helperWin'); if (!win) return;
    var songMode = $('songMode') && $('songMode').style.display !== 'none';
    win.style.display = (helperOn && songMode) ? '' : 'none';
    var tg = $('helperToggle');
    if (tg) tg.classList.toggle('on', helperOn);
  }
  function saveHelperState() {
    var win = $('helperWin');
    var st = { on: helperOn, help: helperHelpOn };
    if (win && win.style.left) { st.x = parseFloat(win.style.left); st.y = parseFloat(win.style.top); }
    try { localStorage.setItem('sfx-helper', JSON.stringify(st)); } catch (e) {}
  }
  function renderForkMutes() {
    var box = $('songForkMutes');
    if (!box) return;
    box.innerHTML = '';
    if (!hasForkBaseRoll()) { box.hidden = true; return; }
    box.hidden = false;
    var lbl = document.createElement('span');
    lbl.className = 'clbl';
    lbl.textContent = t('forkMuteLabel');
    box.appendChild(lbl);
    forkBase.baseSong.tracks.forEach(function (tr, bi) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'fmute' + (forkBaseMutes[bi] ? ' muted' : '');
      b.style.setProperty('--tc', 'var(' + TRACK_COLOR_VARS[bi % TRACK_COLOR_VARS.length] + ')');
      b.setAttribute('aria-pressed', forkBaseMutes[bi] ? 'true' : 'false');
      var dot = document.createElement('span');
      dot.className = 'gdot';
      b.appendChild(dot);
      b.appendChild(document.createTextNode(t('rollForkTag') + (bi + 1) + ' ' + tr.wave));
      b.onclick = function () { toggleForkBaseMute(bi); };
      box.appendChild(b);
    });
  }
  function toggleForkBaseMute(bi) {
    forkBaseMutes[bi] = !forkBaseMutes[bi];
    renderForkMutes();
    renderHelperMutes();
    syncLiveEditorMutes();
    renderPianoRoll(songPlaying && !songPlaying.singleRoll ? currentPlayBeat() : null);
  }
  function toggleTrackMute(i) {
    trackMutes[i] = !trackMutes[i];
    renderTrackControls();
    syncLiveEditorMutes();
    renderPianoRoll(songPlaying && !songPlaying.singleRoll ? currentPlayBeat() : null);
  }
  function renderHelperMutes() {
    var box = $('helperMutes');
    if (!box) return;
    box.innerHTML = '';
    if (hasForkBaseRoll()) {
      forkBase.baseSong.tracks.forEach(function (tr, bi) {
        var fb = document.createElement('button');
        fb.type = 'button';
        fb.className = 'hmute hmute-base';
        fb.style.setProperty('--tc', 'var(' + TRACK_COLOR_VARS[bi % TRACK_COLOR_VARS.length] + ')');
        var fdot = document.createElement('span');
        fdot.className = 'gdot';
        fb.appendChild(fdot);
        fb.appendChild(document.createTextNode(t('rollForkTag') + (bi + 1) + ' ' + tr.wave.slice(0, 3)));
        if (forkBaseMutes[bi]) fb.classList.add('muted');
        fb.onclick = function () { toggleForkBaseMute(bi); };
        box.appendChild(fb);
      });
    }
    if (!currentSong) return;
    currentSong.tracks.forEach(function (tr, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'hmute';
      b.style.setProperty('--tc', 'var(' + TRACK_COLOR_VARS[i % TRACK_COLOR_VARS.length] + ')');
      var dot = document.createElement('span');
      dot.className = 'gdot';
      b.appendChild(dot);
      b.appendChild(document.createTextNode((i + 1) + ' ' + tr.wave.slice(0, 3)));
      if (trackMutes[i]) b.classList.add('muted');
      if (i === songEdit.track) b.classList.add('sel');
      b.onclick = function () { toggleTrackMute(i); };
      box.appendChild(b);
    });
  }
  function initHelper() {
    var win = $('helperWin');
    if (!win) return;
    var st = null;
    try { st = JSON.parse(localStorage.getItem('sfx-helper') || 'null'); } catch (e) {}
    if (st) {
      helperOn = !!st.on;
      if (typeof st.help === 'boolean') helperHelpOn = st.help;
      if (typeof st.x === 'number' && typeof st.y === 'number') {
        win.style.left = Math.max(0, Math.min(window.innerWidth - 80, st.x)) + 'px';
        win.style.top = Math.max(0, Math.min(window.innerHeight - 40, st.y)) + 'px';
        win.style.right = 'auto'; win.style.bottom = 'auto';
      }
    }
    var tg = $('helperToggle');
    if (tg) tg.onclick = function () { helperOn = !helperOn; updateHelperVisibility(); saveHelperState(); };
    var close = $('helperClose');
    if (close) close.onclick = function () { helperOn = false; updateHelperVisibility(); saveHelperState(); };
    var help = $('helperHelp');
    if (help) help.onclick = function () { helperHelpOn = !helperHelpOn; updateHelperHelp(); saveHelperState(); };
    updateHelperHelp();
    ['modePackBtn', 'modeSongBtn'].forEach(function (id) {
      var b = $(id);
      if (b) b.addEventListener('click', updateHelperVisibility);
    });
    var hp = $('helperPlay');
    if (hp) hp.onclick = function () {
      if (songPlaying) { stopSong(); return; }
      if (currentSong) playSong(currentSong, hp);
    };
    var ht = $('helperTempo');
    if (ht) ht.oninput = function () { if ($('songTempo')) $('songTempo').value = ht.value; syncTempoUI(); };
    var hl = $('helperLoop');
    if (hl) hl.onchange = function () {
      var lp = $('songLoop');
      if (lp) { lp.checked = hl.checked; lp.dispatchEvent(new Event('change')); }
    };
    var sl = $('songLoop');
    if (sl) sl.addEventListener('change', syncLoopUI);
    var rangeSync = function () {
      var on = $('helperRangeOn') && $('helperRangeOn').checked;
      var from = Math.max(1, parseInt($('helperRangeStart').value, 10) || 1);
      var to = Math.max(from, parseInt($('helperRangeEnd').value, 10) || from);
      var nextRange3 = { on: !!on, start: (from - 1) * 4, end: to * 4 };
      pushSelectionUndo(nextRange3.on ? null : rollSel, nextRange3);
      playRange = nextRange3;
      if (playRange.on) rollSel = null;
      renderPianoRoll();
      updateRollButtons();
    };
    ['helperRangeOn', 'helperRangeStart', 'helperRangeEnd'].forEach(function (id) {
      var el = $(id);
      if (el) el.onchange = rangeSync;
    });
    // drag by the title bar
    var bar = $('helperBar'), dragOff = null;
    if (bar) bar.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('button')) return;
      var r = win.getBoundingClientRect();
      dragOff = { x: e.clientX - r.left, y: e.clientY - r.top };
      win.style.left = r.left + 'px'; win.style.top = r.top + 'px';
      win.style.right = 'auto'; win.style.bottom = 'auto';
      e.preventDefault();
    });
    window.addEventListener('pointermove', function (e) {
      if (!dragOff) return;
      win.style.left = Math.max(0, Math.min(window.innerWidth - 80, e.clientX - dragOff.x)) + 'px';
      win.style.top = Math.max(0, Math.min(window.innerHeight - 40, e.clientY - dragOff.y)) + 'px';
    });
    window.addEventListener('pointerup', function () {
      if (dragOff) { dragOff = null; saveHelperState(); }
    });
    // after operating a checkbox/slider/select, drop focus so Space is not absorbed by it
    document.addEventListener('change', function (e) {
      var t = e.target;
      if (t && (t.tagName === 'SELECT' ||
        (t.tagName === 'INPUT' && (t.type === 'checkbox' || t.type === 'range' || t.type === 'number')))) t.blur();
    });
    // keyboard shortcuts (studio page only: helper DOM exists here)
    window.addEventListener('keydown', function (e) {
      var t = e.target;
      var isText = t && (t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable ||
        (t.tagName === 'INPUT' && t.type !== 'checkbox' && t.type !== 'range' && t.type !== 'radio'));
      if (isText || e.metaKey || e.ctrlKey || e.altKey) return;
      var songMode = $('songMode') && $('songMode').style.display !== 'none';
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        var btn = (bg && bg.active) ? $('bgPlay') : (songMode ? $('songPlay') : $('play'));
        if (btn) btn.click();
        return;
      }
      var k = (e.key || '').toLowerCase();
      if (k === 'h') { helperOn = !helperOn; updateHelperVisibility(); saveHelperState(); return; }
      if (!songMode) return;
      if (k === 'l') { var lp = $('songLoop'); if (lp) { lp.checked = !lp.checked; lp.dispatchEvent(new Event('change')); } }
      else if (k === 'r') {
        var ro = $('helperRangeOn');
        if (ro) { ro.checked = !ro.checked; ro.dispatchEvent(new Event('change')); }
      } else if (k === 'm') { toggleTrackMute(songEdit.track); }
      else if (k >= '1' && k <= '4') {
        var i = parseInt(k, 10) - 1;
        if (currentSong && currentSong.tracks[i]) {
          songEdit.track = i; renderSongEditor(); renderTrackControls(); renderPianoRoll();
        }
      }
    });
    syncTempoUI();
    syncLoopUI();
    updateHelperVisibility();
  }
  function initChrome() {
    var lt = $('langToggle');
    if (lt) lt.onclick = function () {
      lang = lang === 'ja' ? 'en' : 'ja';
      try { localStorage.setItem('sfx-lang', lang); } catch (e) {}
      applyTheme(); applyI18n();
      renderPack();
      refreshDraftStatuses();
      if (galleryCache) renderPackGallery(galleryCache.packs, galleryCache.names);
      if (currentSong) { renderForkMutes(); renderTrackControls(); renderSongPreview(); renderSongEditor(); renderPianoRoll(); }
      syncPlayLabels();
      if (songGalleryCache) renderSongGallery(songGalleryCache.songs, songGalleryCache.names, !!songGalleryCache.single);
    };
    var tt = $('themeToggle');
    if (tt) tt.onclick = function () {
      theme = theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('sfx-theme', theme); } catch (e) {}
      applyTheme();
      renderPianoRoll();
      renderSingleSongRoll(currentSingleRollBeat());
    };
    var mp = $('modePackBtn'), ms = $('modeSongBtn');
    if (mp && ms) {
      var showMode = function (song, skipUrl) {
        mp.classList.toggle('on', !song);
        ms.classList.toggle('on', song);
        $('packMode').style.display = song ? 'none' : '';
        $('songMode').style.display = song ? '' : 'none';
        // Gallery page: hiding the song tab hides the stop button too,
        // so stop gallery playback when switching to the pack tab.
        // Editor pages keep their playback (listening while editing).
        if (!song && songPlaying && songPlaying.eventId && !$('songStudio') && !$('composer')) stopSong();
        if (!skipUrl) {
          try {
            var u = new URL(window.location.href);
            u.searchParams.set('mode', song ? 'song' : 'pack');
            u.hash = '';
            window.history.replaceState(null, '', u.toString());
          } catch (e) {}
        }
      };
      mp.onclick = function () { showMode(false); };
      ms.onclick = function () {
        showMode(true);
        renderPianoRoll();
        songFloatClamp();
        if (singleRollState) renderSingleSongRoll(currentSingleRollBeat());
      };
      var initSong = false;
      try {
        var q = new URLSearchParams(window.location.search).get('mode');
        if (q === 'song' || (!q && window.location.hash === '#song')) initSong = true;
      } catch (e) {}
      showMode(initSong, true);
      if (initSong) renderPianoRoll();
    }
    window.addEventListener('resize', function () {
      if (rollOneBar) renderPianoRoll();
      if (singleRollState) renderSingleSongRoll(currentSingleRollBeat());
    });
    var toTop = $('toTop');
    if (toTop) {
      window.addEventListener('scroll', function () {
        toTop.classList.toggle('show', window.scrollY > 400);
      }, { passive: true });
      toTop.onclick = function () { window.scrollTo({ top: 0, behavior: 'smooth' }); };
    }
  }

  /* ================= beginner mode =================
     Empty-start sketchpad: pick a key + chord progression, bass (triangle)
     and noise are generated, the user places a square-wave melody on a
     chord-tone-guided roll. 16-beat loop; "graduate" hands the song to the
     normal editor via loadSong. Entry: ?mode=beginner or the mode tab. */
  var BG_KEYS = [
    { name: 'C', semi: 0 }, { name: 'G', semi: 7 }, { name: 'F', semi: 5 },
    { name: 'D', semi: 2 }, { name: 'A', semi: 9 }
  ];
  // bass/noise: default generated patterns matching each progression's mood
  // (bass 0=root eighths, 1=root/fifth, 2=octave bounce, 3=arpeggio;
  //  noise 0=offbeat hat, 1=eighth hats, 2=on the beat, 3=16th offbeats).
  // Switching progression resets to these; the dice can still re-roll.
  var BG_PROGS = [
    { degrees: [3, 4, 2, 5], beats: 4, bass: 2, noise: 1 },          // IV–V–iii–vi きらきら
    { degrees: [5, 3, 4, 0], beats: 4, bass: 0, noise: 3 },          // vi–IV–V–I どきどき
    { degrees: [0, 4, 5, 3], beats: 4, bass: 1, noise: 2 },          // I–V–vi–IV のんびり
    { degrees: [0, 4, 5, 2, 3, 0, 3, 4], beats: 2, bass: 3, noise: 0 }, // canon ゆらゆら
    { degrees: [1, 4, 0, 5], beats: 4, bass: 1, noise: 0 }           // ii–V–I–vi しっとり
  ];
  var BG_DEG_SEMI = [0, 2, 4, 5, 7, 9, 11];
  var BG_DEG_MINOR = [false, true, true, false, false, true, false];
  var BG_PC_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var BG_BEATS = 16, BG_TOP_MIDI = 84, BG_ROWS = 25; // C6 down to C4
  var bgFloatClamp = function () {};
  var bg = {
    active: false, keyIdx: 0, progIdx: 0, bassPattern: BG_PROGS[0].bass, noisePattern: BG_PROGS[0].noise,
    notes: [], notes2: [], editTrack: 0, track2Edited: false,
    dur: 0.5, snapMode: 'chord', bpm: 120,
    sourceName: '', sourceCollab: false, sourceOwnerPubkey: null
  };
  function bgNotesKey() { return bg.editTrack === 1 ? 'notes2' : 'notes'; }
  function bgApplyProgDefaults() {
    bg.bassPattern = BG_PROGS[bg.progIdx].bass;
    bg.noisePattern = BG_PROGS[bg.progIdx].noise;
  }
  var bgLoopRef = { on: true };
  var bgGeom = null, bgDrag = null, bgRafId = null, bgInited = false;

  function bgChordsFor(keyIdx, progIdx) {
    var keySemi = BG_KEYS[keyIdx].semi;
    var prog = BG_PROGS[progIdx];
    return prog.degrees.map(function (deg, i) {
      var rootPc = (keySemi + BG_DEG_SEMI[deg]) % 12;
      var minor = BG_DEG_MINOR[deg];
      return {
        start: i * prog.beats, beats: prog.beats, degree: deg, minor: minor,
        rootPc: rootPc,
        name: BG_PC_NAMES[rootPc] + (minor ? 'm' : ''),
        tones: [rootPc, (rootPc + (minor ? 3 : 4)) % 12, (rootPc + 7) % 12]
      };
    });
  }
  function bgChords() { return bgChordsFor(bg.keyIdx, bg.progIdx); }
  function bgChordAt(beat) {
    var chords = bgChords();
    for (var i = chords.length - 1; i >= 0; i--) {
      if (beat >= chords[i].start) return chords[i];
    }
    return chords[0];
  }
  function bgSnapPitch(midi, beat) {
    midi = Math.max(BG_TOP_MIDI - BG_ROWS + 1, Math.min(BG_TOP_MIDI, midi));
    if (bg.snapMode === 'free') return midi;
    var tones;
    if (bg.snapMode === 'penta') {
      var keySemi = BG_KEYS[bg.keyIdx].semi;
      tones = [0, 2, 4, 7, 9].map(function (s) { return (keySemi + s) % 12; });
    } else {
      tones = bgChordAt(beat).tones;
    }
    if (tones.indexOf(((midi % 12) + 12) % 12) >= 0) return midi;
    for (var d = 1; d <= 6; d++) {
      var lo = midi - d, hi = midi + d;
      if (lo >= BG_TOP_MIDI - BG_ROWS + 1 && tones.indexOf(((lo % 12) + 12) % 12) >= 0) return lo;
      if (hi <= BG_TOP_MIDI && tones.indexOf(((hi % 12) + 12) % 12) >= 0) return hi;
    }
    return midi;
  }
  function bgBassStepsFor(keyIdx, progIdx, bassPattern) {
    var keySemi = BG_KEYS[keyIdx].semi;
    var tonicMidi = 36 + keySemi; // C2..A2 area
    var steps = [];
    bgChordsFor(keyIdx, progIdx).forEach(function (ch) {
      var root = tonicMidi + BG_DEG_SEMI[ch.degree];
      while (root > 50) root -= 12;
      var third = root + (ch.minor ? 3 : 4), fifth = root + 7, oct = root + 12;
      var seq = [], i;
      if (bassPattern === 0) {          // eighth-note roots
        for (i = 0; i < ch.beats * 2; i++) seq.push([root, 0.5]);
      } else if (bassPattern === 1) {   // root / fifth alternating eighths
        for (i = 0; i < ch.beats * 2; i++) seq.push([i % 2 ? fifth : root, 0.5]);
      } else if (bassPattern === 2) {   // octave bounce eighths
        for (i = 0; i < ch.beats * 2; i++) seq.push([i % 2 ? oct : root, 0.5]);
      } else if (ch.beats >= 4) {       // quarter-note arpeggio up
        seq = [[root, 1], [third, 1], [fifth, 1], [oct, 1]];
      } else {                          // eighth-note arpeggio up
        seq = [[root, 0.5], [third, 0.5], [fifth, 0.5], [oct, 0.5]];
      }
      seq.forEach(function (n) {
        steps.push([Math.round(midiToFreq(n[0]) * 100) / 100, n[1]]);
      });
    });
    return steps;
  }
  function bgBassSteps() { return bgBassStepsFor(bg.keyIdx, bg.progIdx, bg.bassPattern); }
  function bgNoiseStepsFor(noisePattern) {
    var perBeat = [
      [[0, 0.5], [1, 0.25], [0, 0.25]],                    // offbeat hat
      [[1, 0.25], [0, 0.25], [1, 0.25], [0, 0.25]],        // eighth hats
      [[1, 0.25], [0, 0.75]],                               // on the beat
      [[0, 0.25], [1, 0.25], [0, 0.25], [1, 0.25]]         // 16th offbeats
    ][noisePattern];
    var steps = [];
    for (var b = 0; b < BG_BEATS; b++) {
      perBeat.forEach(function (n) { steps.push([n[0], n[1]]); });
    }
    return steps;
  }
  function bgNoiseSteps() { return bgNoiseStepsFor(bg.noisePattern); }
  // Track 2 starts as an auto arpeggio (eighth-note chord tones, root-3-5-3).
  // Once the user edits it, key/progression changes leave it alone.
  function bgArpNotesFor(keyIdx, progIdx) {
    var notes = [];
    bgChordsFor(keyIdx, progIdx).forEach(function (ch) {
      var root = 60 + ch.rootPc; // C5..B5, tones stay inside the roll (C4..C6)
      var third = root + (ch.minor ? 3 : 4), fifth = root + 7;
      var seq = [root, third, fifth, third];
      for (var i = 0; i < ch.beats * 2; i++) {
        notes.push({ beat: ch.start + i * 0.5, midi: seq[i % 4], len: 0.5 });
      }
    });
    return notes;
  }
  function bgArpNotes() { return bgArpNotesFor(bg.keyIdx, bg.progIdx); }
  var bgPatternLookup = null;
  function getBgPatternLookup() {
    if (bgPatternLookup) return bgPatternLookup;
    var bass = Object.create(null);
    for (var ki = 0; ki < BG_KEYS.length; ki++) {
      for (var pi = 0; pi < BG_PROGS.length; pi++) {
        for (var bp = 0; bp < 4; bp++) {
          var sig = bgBassStepsFor(ki, pi, bp).map(function (st) {
            return Math.round(freqToMidi(st[0])) + ':' + (Math.round(st[1] * 1000) / 1000);
          }).join(',');
          bass[sig] = { keyIdx: ki, progIdx: pi, bassPattern: bp };
        }
      }
    }
    var noise = Object.create(null);
    for (var np = 0; np < 4; np++) {
      var cur = 0, hits = [];
      bgNoiseStepsFor(np).forEach(function (st) {
        if (st[0] > 0) hits.push((Math.round(cur * 1000) / 1000) + ':' + (Math.round(st[1] * 1000) / 1000));
        cur += st[1];
      });
      noise[hits.join(',')] = np;
    }
    bgPatternLookup = { bass: bass, noise: noise };
    return bgPatternLookup;
  }
  function parseBgMelodyTrack(tr) {
    if (!tr || !Array.isArray(tr.steps)) return null;
    var notes = [], cursor = 0;
    var minMidi = BG_TOP_MIDI - BG_ROWS + 1;
    for (var i = 0; i < tr.steps.length; i++) {
      var n = tr.steps[i];
      if (!Array.isArray(n)) return null;
      var f = typeof n[0] === 'string' ? noteNameToFreq(n[0]) : parseFloat(n[0]);
      var d = parseFloat(n[1]);
      if (isNaN(f) || isNaN(d) || d <= 0) return null;
      if (f > 0) {
        var beat = Math.round(cursor * 4) / 4;
        var len = Math.round(d * 4) / 4;
        if (Math.abs(cursor - beat) >= 0.002) return null;
        if (len < 0.25 || Math.abs(d - len) >= 0.002) return null;
        if (beat + len > BG_BEATS + 0.002) return null;
        var midi = Math.round(freqToMidi(f));
        if (Math.abs(f - midiToFreq(midi)) >= 1.5) return null;
        if (midi < minMidi || midi > BG_TOP_MIDI) return null;
        notes.push({ beat: beat, midi: midi, len: len });
      }
      cursor += d;
    }
    if (cursor > BG_BEATS + 0.002) return null;
    return notes;
  }
  function bgNotesEqual(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i].beat !== b[i].beat || a[i].midi !== b[i].midi || a[i].len !== b[i].len) return false;
    }
    return true;
  }
  function parseBeginnerSong(song) {
    if (!song || !Array.isArray(song.tracks) || (song.tracks.length !== 3 && song.tracks.length !== 4)) return null;
    var hasTrack2 = song.tracks.length === 4;
    if (song.tracks[0].wave !== 'square') return null;
    if (hasTrack2 && song.tracks[1].wave !== 'sine') return null;
    var bassTr = song.tracks[song.tracks.length - 2];
    var noiseTr = song.tracks[song.tracks.length - 1];
    if (!bassTr || bassTr.wave !== 'triangle' || !Array.isArray(bassTr.steps)) return null;
    if (!noiseTr || noiseTr.wave !== 'noise' || !Array.isArray(noiseTr.steps)) return null;
    var bCursor = 0, bParts = [];
    for (var bi = 0; bi < bassTr.steps.length; bi++) {
      var bn = bassTr.steps[bi];
      if (!Array.isArray(bn)) return null;
      var bf = typeof bn[0] === 'string' ? noteNameToFreq(bn[0]) : parseFloat(bn[0]);
      var bd = parseFloat(bn[1]);
      if (isNaN(bf) || isNaN(bd) || bf <= 0 || bd <= 0) return null;
      var bm = Math.round(freqToMidi(bf));
      if (Math.abs(bf - midiToFreq(bm)) >= 1.5) return null;
      bParts.push(bm + ':' + (Math.round(bd * 1000) / 1000));
      bCursor += bd;
    }
    if (Math.abs(bCursor - BG_BEATS) >= 0.002) return null;
    var lookup = getBgPatternLookup();
    var bassMatch = lookup.bass[bParts.join(',')];
    if (!bassMatch) return null;
    var nCursor = 0, nParts = [];
    for (var ni = 0; ni < noiseTr.steps.length; ni++) {
      var nn = noiseTr.steps[ni];
      if (!Array.isArray(nn)) return null;
      var nf = parseFloat(nn[0]);
      var nd = parseFloat(nn[1]);
      if (isNaN(nf) || isNaN(nd) || nd <= 0) return null;
      if (nf > 0) nParts.push((Math.round(nCursor * 1000) / 1000) + ':' + (Math.round(nd * 1000) / 1000));
      nCursor += nd;
    }
    if (nCursor > BG_BEATS + 0.002) return null;
    var noisePattern = lookup.noise[nParts.join(',')];
    if (noisePattern === undefined) return null;
    var notes1 = parseBgMelodyTrack(song.tracks[0]);
    if (!notes1) return null;
    var notes2 = [], track2Edited = true;
    if (hasTrack2) {
      notes2 = parseBgMelodyTrack(song.tracks[1]);
      if (!notes2) return null;
      track2Edited = !bgNotesEqual(notes2, bgArpNotesFor(bassMatch.keyIdx, bassMatch.progIdx));
    }
    return {
      keyIdx: bassMatch.keyIdx,
      progIdx: bassMatch.progIdx,
      bassPattern: bassMatch.bassPattern,
      noisePattern: noisePattern,
      notes: notes1,
      notes2: notes2,
      track2Edited: track2Edited,
      bpm: Math.max(40, Math.min(300, Math.round(song.bpm) || 120)),
      title: sanitizeTitle(song.title || ''),
      collab: !!song.collab
    };
  }
  function bgMelodySteps(notes) {
    var steps = [], cursor = 0;
    notes.slice().sort(function (a, b) { return a.beat - b.beat; }).forEach(function (n) {
      if (n.beat > cursor) steps.push([0, Math.round((n.beat - cursor) * 1000) / 1000]);
      steps.push([Math.round(midiToFreq(n.midi) * 100) / 100, n.len]);
      cursor = n.beat + n.len;
    });
    if (cursor < BG_BEATS) steps.push([0, Math.round((BG_BEATS - cursor) * 1000) / 1000]);
    return steps;
  }
  function bgSong() {
    var tracks = [{ wave: 'square', volume: 0.16, steps: bgMelodySteps(bg.notes) }];
    if (bg.notes2.length) {
      tracks.push({ wave: 'sine', volume: 0.1, steps: bgMelodySteps(bg.notes2) });
    }
    tracks.push({ wave: 'triangle', volume: 0.2, steps: bgBassSteps() });
    tracks.push({ wave: 'noise', volume: 0.07, steps: bgNoiseSteps() });
    return {
      title: sanitizeTitle($('bgSongTitle') ? $('bgSongTitle').value : ''),
      bpm: bg.bpm, loop: true, tracks: tracks
    };
  }
  function bgIsPlaying() {
    return !!(songPlaying && songPlaying.btn && songPlaying.btn === $('bgPlay'));
  }
  function bgRestartIfPlaying() {
    if (!bgIsPlaying()) return;
    // mutes given explicitly so the normal editor's track UI state
    // (wave/volume/mute overrides in playSong) cannot leak in.
    var song = bgSong();
    playSong(song, $('bgPlay'), { loopRef: bgLoopRef, mutes: song.tracks.map(function () { return false; }) });
    bgStartTick();
    bgSyncFloatPlay();
  }
  function bgStartTick() {
    if (bgRafId || !window.requestAnimationFrame) return;
    var tick = function () {
      bgRafId = null;
      if (!bg.active || !bgIsPlaying()) { bgRender(); return; }
      bgRender(currentPlayBeat());
      bgRafId = requestAnimationFrame(tick);
    };
    bgRafId = requestAnimationFrame(tick);
  }

  function bgRender(playBeat) {
    var cv = $('bgRoll');
    if (!cv || !bg.active) return;
    var w = cv.clientWidth;
    if (w < 80) return;
    var keysW = 38, headerH = 22, rowH = 17;
    var h = headerH + BG_ROWS * rowH;
    var dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      cv.style.height = h + 'px';
    }
    var pxPerBeat = (w - keysW) / BG_BEATS;
    bgGeom = { keysW: keysW, headerH: headerH, rowH: rowH, pxPerBeat: pxPerBeat, w: w, h: h };
    var g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var accent = cssVar('--accent', '#e287b2');
    var border = cssVar('--border', '#262a3a');
    var muted = cssVar('--muted', '#8492a6');
    var text = cssVar('--text', '#e2e8f0');
    var panel2 = cssVar('--panel2', '#1a1d29');
    var keySemi = BG_KEYS[bg.keyIdx].semi;
    var scalePcs = BG_DEG_SEMI.map(function (s) { return (keySemi + s) % 12; });
    var chords = bgChords();
    var rowY = function (midi) { return headerH + (BG_TOP_MIDI - midi) * rowH; };
    var beatX = function (beat) { return keysW + beat * pxPerBeat; };

    g.fillStyle = panel2;
    g.fillRect(0, 0, w, h);
    // chord-tone guide: per segment, tint rows by role
    chords.forEach(function (ch) {
      var x0 = beatX(ch.start), x1 = beatX(ch.start + ch.beats);
      for (var midi = BG_TOP_MIDI - BG_ROWS + 1; midi <= BG_TOP_MIDI; midi++) {
        var pc = ((midi % 12) + 12) % 12;
        var alpha = ch.tones.indexOf(pc) >= 0 ? 0.26 : (scalePcs.indexOf(pc) >= 0 ? 0.07 : 0);
        if (!alpha) continue;
        g.globalAlpha = alpha;
        g.fillStyle = accent;
        g.fillRect(x0, rowY(midi), x1 - x0, rowH);
      }
      g.globalAlpha = 1;
      // header: chord name, highlighted while playing through it
      var isCurrent = playBeat !== null && playBeat !== undefined &&
        playBeat >= ch.start && playBeat < ch.start + ch.beats;
      if (isCurrent) {
        g.globalAlpha = 0.35;
        g.fillStyle = accent;
        g.fillRect(x0, 0, x1 - x0, headerH);
        g.globalAlpha = 1;
      }
      g.fillStyle = isCurrent ? text : muted;
      g.font = 'bold 11px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(ch.name, (x0 + x1) / 2, headerH / 2);
    });
    // grid
    g.strokeStyle = border;
    g.lineWidth = 1;
    for (var b = 0; b <= BG_BEATS; b++) {
      g.globalAlpha = b % 4 === 0 ? 0.9 : 0.4;
      g.beginPath();
      g.moveTo(beatX(b) + 0.5, headerH);
      g.lineTo(beatX(b) + 0.5, h);
      g.stroke();
    }
    for (var m2 = BG_TOP_MIDI - BG_ROWS + 1; m2 <= BG_TOP_MIDI; m2++) {
      g.globalAlpha = m2 % 12 === 0 ? 0.8 : 0.3;
      g.beginPath();
      g.moveTo(keysW, rowY(m2) + rowH + 0.5);
      g.lineTo(w, rowY(m2) + rowH + 0.5);
      g.stroke();
    }
    g.globalAlpha = 1;
    // keys column
    for (var m3 = BG_TOP_MIDI - BG_ROWS + 1; m3 <= BG_TOP_MIDI; m3++) {
      var pc3 = ((m3 % 12) + 12) % 12;
      var black = [1, 3, 6, 8, 10].indexOf(pc3) >= 0;
      g.fillStyle = black ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.08)';
      g.fillRect(0, rowY(m3), keysW, rowH);
      if (pc3 === 0 || pc3 === keySemi) {
        g.fillStyle = pc3 === keySemi ? accent : muted;
        g.font = '10px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(BG_PC_NAMES[pc3] + (Math.floor(m3 / 12) - 1), keysW / 2, rowY(m3) + rowH / 2);
      }
    }
    // notes: the track not being edited is a faint ghost underneath
    var trCols = trackColors();
    var drawNotes = function (notes, color, ghost) {
      notes.forEach(function (n) {
        var x = beatX(n.beat), y = rowY(n.midi);
        var nw = Math.max(n.len * pxPerBeat - 2, 4);
        var sounding = playBeat !== null && playBeat !== undefined &&
          playBeat >= n.beat && playBeat < n.beat + n.len;
        g.fillStyle = color;
        g.globalAlpha = ghost ? 0.3 : (sounding ? 1 : 0.85);
        g.beginPath();
        if (g.roundRect) g.roundRect(x + 1, y + 1.5, nw, rowH - 3, 4);
        else g.rect(x + 1, y + 1.5, nw, rowH - 3);
        g.fill();
        g.globalAlpha = 1;
        if (sounding && !ghost) {
          g.strokeStyle = text;
          g.lineWidth = 1.5;
          g.stroke();
        }
      });
    };
    if (bg.editTrack === 1) {
      drawNotes(bg.notes, trCols[0], true);
      drawNotes(bg.notes2, trCols[1], false);
    } else {
      drawNotes(bg.notes2, trCols[1], true);
      drawNotes(bg.notes, trCols[0], false);
    }
    // playhead
    if (playBeat !== null && playBeat !== undefined) {
      g.strokeStyle = accent;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(beatX(playBeat), headerH);
      g.lineTo(beatX(playBeat), h);
      g.stroke();
    }
  }

  function bgResolveOverlaps(note) {
    var key = bgNotesKey();
    bg[key] = bg[key].filter(function (o) {
      if (o === note) return true;
      if (o.beat + o.len <= note.beat || o.beat >= note.beat + note.len) return true;
      if (o.beat < note.beat) { // truncate the earlier note
        o.len = Math.round((note.beat - o.beat) * 4) / 4;
        return o.len >= 0.25;
      }
      return false; // starts inside the new note: drop it
    });
    bg[key].sort(function (a, b) { return a.beat - b.beat; });
  }
  function bgPreview(midi) {
    if (bg.editTrack === 1) tone(midiToFreq(midi), 0.25, ac().currentTime + 0.01, 'sine', 0.12);
    else tone(midiToFreq(midi), 0.25, ac().currentTime + 0.01, 'square', 0.16);
  }
  function bgPointerPos(e) {
    var cv = $('bgRoll');
    var rect = cv.getBoundingClientRect();
    var x = e.clientX - rect.left, y = e.clientY - rect.top;
    var beat = (x - bgGeom.keysW) / bgGeom.pxPerBeat;
    var midi = BG_TOP_MIDI - Math.floor((y - bgGeom.headerH) / bgGeom.rowH);
    return { x: x, y: y, beat: beat, midi: midi };
  }
  function bgOnPointerDown(e) {
    if (e.button !== 0 || !bgGeom) return;
    e.preventDefault();
    var cv = $('bgRoll');
    if (cv.setPointerCapture) { try { cv.setPointerCapture(e.pointerId); } catch (err) {} }
    var p = bgPointerPos(e);
    if (p.x < bgGeom.keysW || p.y < bgGeom.headerH) {
      if (p.y >= bgGeom.headerH) bgPreview(Math.max(BG_TOP_MIDI - BG_ROWS + 1, Math.min(BG_TOP_MIDI, p.midi)));
      return;
    }
    var beat = Math.max(0, Math.min(BG_BEATS - 0.25, Math.floor(p.beat * 4) / 4));
    var beforeEdit = bgSnapshot();
    var hit = null;
    bg[bgNotesKey()].forEach(function (n) {
      if (n.midi === p.midi && p.beat >= n.beat && p.beat < n.beat + n.len) hit = n;
    });
    if (hit) {
      var endX = bgGeom.keysW + (hit.beat + hit.len) * bgGeom.pxPerBeat;
      var mode = (endX - p.x <= 8) ? 'resize' : 'move';
      bgDrag = {
        note: hit, mode: mode, isNew: false, moved: false, before: beforeEdit,
        startX: p.x, startY: p.y, grabBeat: p.beat - hit.beat, origMidi: hit.midi
      };
    } else {
      var note = {
        beat: beat,
        midi: bgSnapPitch(p.midi, beat),
        len: Math.min(bg.dur, BG_BEATS - beat)
      };
      bg[bgNotesKey()].push(note);
      bgPreview(note.midi);
      bgDrag = { note: note, mode: 'resize', isNew: true, moved: false, startX: p.x, startY: p.y, before: beforeEdit };
      bgRender(bgIsPlaying() ? currentPlayBeat() : null);
    }
  }
  function bgOnPointerMove(e) {
    if (!bgDrag || !bgGeom) return;
    var p = bgPointerPos(e);
    var n = bgDrag.note;
    if (Math.abs(p.x - bgDrag.startX) + Math.abs(p.y - bgDrag.startY) > 4) bgDrag.moved = true;
    if (!bgDrag.moved) return;
    if (bgDrag.mode === 'resize') {
      var len = Math.round((p.beat - n.beat) * 4) / 4;
      n.len = Math.max(0.25, Math.min(BG_BEATS - n.beat, len));
    } else {
      var beat = Math.round((p.beat - bgDrag.grabBeat) * 4) / 4;
      n.beat = Math.max(0, Math.min(BG_BEATS - n.len, beat));
      var midi = bgSnapPitch(p.midi, n.beat);
      if (midi !== n.midi) { n.midi = midi; bgPreview(midi); }
    }
    bgRender(bgIsPlaying() ? currentPlayBeat() : null);
  }
  function bgOnPointerCancel() {
    if (!bgDrag) return;
    var d = bgDrag;
    bgDrag = null;
    if (d.before) {
      bg.notes = d.before.notes;
      bg.notes2 = d.before.notes2;
      bg.track2Edited = d.before.track2Edited;
    }
    bgRender(bgIsPlaying() ? currentPlayBeat() : null);
  }
  function bgOnPointerUp() {
    if (!bgDrag) return;
    var d = bgDrag;
    bgDrag = null;
    if (d.mode === 'move' && !d.moved && !d.isNew) {
      var key = bgNotesKey();
      bg[key] = bg[key].filter(function (n) { return n !== d.note; }); // click deletes
    } else {
      bgResolveOverlaps(d.note);
    }
    if (d.before && JSON.stringify([d.before.notes, d.before.notes2]) !==
        JSON.stringify([bg.notes, bg.notes2])) {
      if (bg.editTrack === 1) bg.track2Edited = true;
      bgPushUndo(d.before);
    }
    bgRender(bgIsPlaying() ? currentPlayBeat() : null);
    bgRestartIfPlaying();
  }

  // Undo: snapshot both melody tracks + track2Edited + backing settings before each edit.
  var bgUndoStack = [];
  function bgApplyBpmUI(v) {
    bg.bpm = Math.max(40, Math.min(300, Math.round(v) || 120));
    if ($('bgBpmRange')) $('bgBpmRange').value = Math.max(60, Math.min(180, bg.bpm));
    if ($('bgBpm')) $('bgBpm').value = bg.bpm;
  }
  function bgSyncTrackBtns() {
    [0, 1].forEach(function (i) {
      var b = $('bgTrack' + i + 'Btn');
      if (b) b.classList.toggle('on', bg.editTrack === i);
    });
  }
  function bgSnapshot() {
    return JSON.parse(JSON.stringify({
      notes: bg.notes, notes2: bg.notes2, track2Edited: bg.track2Edited,
      keyIdx: bg.keyIdx, progIdx: bg.progIdx,
      bassPattern: bg.bassPattern, noisePattern: bg.noisePattern,
      bpm: bg.bpm,
      title: $('bgSongTitle') ? $('bgSongTitle').value : '',
      sourceName: bg.sourceName, sourceCollab: bg.sourceCollab,
      sourceOwnerPubkey: bg.sourceOwnerPubkey
    }));
  }
  function bgUpdateUndoBtn() {
    if ($('bgUndo')) $('bgUndo').disabled = bgUndoStack.length === 0;
  }
  function bgPushUndo(snap) {
    bgUndoStack.push(snap || bgSnapshot());
    if (bgUndoStack.length > 50) bgUndoStack.shift();
    bgUpdateUndoBtn();
  }
  function bgUndo() {
    var snap = bgUndoStack.pop();
    if (!snap) return;
    bg.notes = snap.notes;
    bg.notes2 = snap.notes2;
    bg.track2Edited = snap.track2Edited;
    if (typeof snap.keyIdx === 'number') bg.keyIdx = snap.keyIdx;
    if (typeof snap.progIdx === 'number') bg.progIdx = snap.progIdx;
    if (typeof snap.bassPattern === 'number') bg.bassPattern = snap.bassPattern;
    if (typeof snap.noisePattern === 'number') bg.noisePattern = snap.noisePattern;
    if (typeof snap.bpm === 'number') bgApplyBpmUI(snap.bpm);
    if (typeof snap.title === 'string' && $('bgSongTitle')) $('bgSongTitle').value = snap.title;
    if (typeof snap.sourceName === 'string') bg.sourceName = snap.sourceName;
    if (typeof snap.sourceCollab === 'boolean') bg.sourceCollab = snap.sourceCollab;
    if (snap.sourceOwnerPubkey !== undefined) bg.sourceOwnerPubkey = snap.sourceOwnerPubkey;
    bgRenderChoiceButtons();
    bgSyncTrackBtns();
    bgUpdateUndoBtn();
    bgRender(bgIsPlaying() ? currentPlayBeat() : null);
    bgRestartIfPlaying();
  }
  function bgSyncFloatPlay() {
    var fb = $('bgFloatPlay');
    if (!fb) return;
    var lbl = bgIsPlaying() ? t('stop') : t('play');
    fb.textContent = bgIsPlaying() ? '⏹' : '▶';
    fb.setAttribute('title', lbl);
    fb.setAttribute('aria-label', lbl);
  }
  function bgTogglePlay() {
    if (bgIsPlaying()) { stopSong(); bgRender(); bgSyncFloatPlay(); return; }
    var song = bgSong();
    playSong(song, $('bgPlay'), { loopRef: bgLoopRef, mutes: song.tracks.map(function () { return false; }) });
    bgStartTick();
    bgSyncFloatPlay();
  }

  function bgRenderChoiceButtons() {
    var keyBox = $('bgKeyBtns'), progBox = $('bgProgBtns');
    if (keyBox) {
      keyBox.innerHTML = '';
      BG_KEYS.forEach(function (k, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip' + (i === bg.keyIdx ? ' on' : '');
        b.textContent = k.name;
        b.onclick = function () {
          bg.keyIdx = i;
          if (!bg.track2Edited) bg.notes2 = bgArpNotes();
          bgRenderChoiceButtons();
          bgRender(bgIsPlaying() ? currentPlayBeat() : null);
          bgRestartIfPlaying();
        };
        keyBox.appendChild(b);
      });
    }
    if (progBox) {
      progBox.innerHTML = '';
      BG_PROGS.forEach(function (prog, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip' + (i === bg.progIdx ? ' on' : '');
        b.textContent = t('bgProg' + i);
        b.onclick = function () {
          if (i !== bg.progIdx) {
            bg.progIdx = i;
            bgApplyProgDefaults();
          }
          if (!bg.track2Edited) bg.notes2 = bgArpNotes();
          bgRenderChoiceButtons();
          bgRender(bgIsPlaying() ? currentPlayBeat() : null);
          bgRestartIfPlaying();
        };
        progBox.appendChild(b);
      });
    }
  }
  function bgSetUrlMode(mode) {
    try {
      var u = new URL(window.location.href);
      u.searchParams.set('mode', mode);
      u.hash = '';
      window.history.replaceState(null, '', u.toString());
    } catch (e) {}
  }
  function bgEnter() {
    stopSong();
    bg.active = true;
    if ($('packMode')) $('packMode').style.display = 'none';
    if ($('songMode')) $('songMode').style.display = 'none';
    if ($('beginnerMode')) $('beginnerMode').style.display = '';
    if ($('modePackBtn')) $('modePackBtn').classList.remove('on');
    if ($('modeSongBtn')) $('modeSongBtn').classList.remove('on');
    if ($('modeBeginnerBtn')) $('modeBeginnerBtn').classList.add('on');
    if ($('helperToggle')) $('helperToggle').style.display = 'none';
    if ($('helperWin')) $('helperWin').style.display = 'none';
    bgSetUrlMode('beginner');
    bgFloatClamp();
    if (!bgInited) {
      bgInited = true;
      bgApplyProgDefaults();
    }
    bgRenderChoiceButtons();
    bgRender();
    bgSyncFloatPlay();
    bgUpdateUndoBtn();
  }
  function bgLeave() {
    if (bgIsPlaying()) stopSong();
    bg.active = false;
    if ($('beginnerMode')) $('beginnerMode').style.display = 'none';
    if ($('modeBeginnerBtn')) $('modeBeginnerBtn').classList.remove('on');
    if ($('helperToggle')) $('helperToggle').style.display = '';
  }
  function loadSongIntoBeginner(song, opts) {
    var parsed = parseBeginnerSong(song);
    if (!parsed) return false;
    var hasDirty = bg.notes.length > 0 || bg.track2Edited || !!($('bgSongTitle') && $('bgSongTitle').value.trim());
    if (hasDirty) bgPushUndo();
    bgInited = true;
    bg.keyIdx = parsed.keyIdx;
    bg.progIdx = parsed.progIdx;
    bg.bassPattern = parsed.bassPattern;
    bg.noisePattern = parsed.noisePattern;
    bg.notes = parsed.notes;
    bg.notes2 = parsed.notes2;
    bg.track2Edited = parsed.track2Edited;
    bg.editTrack = 0;
    bgApplyBpmUI(parsed.bpm);
    if ($('bgSongTitle')) $('bgSongTitle').value = parsed.title;
    bg.sourceName = (opts && opts.name) ? slugify(opts.name) : '';
    bg.sourceCollab = (opts && typeof opts.collab === 'boolean') ? opts.collab : !!parsed.collab;
    bg.sourceOwnerPubkey = (opts && opts.ownerPubkey) ? String(opts.ownerPubkey).toLowerCase() : null;
    bgSyncTrackBtns();
    var dispName = parsed.title || (opts && opts.name) || (lang === 'en' ? 'Untitled' : '無題');
    var isOther = !!(bg.sourceOwnerPubkey && (!myPubkey || String(myPubkey).toLowerCase() !== bg.sourceOwnerPubkey));
    if ($('bgStatus')) {
      $('bgStatus').textContent = t(isOther ? 'bgLoadedOther' : 'bgLoaded', { n: dispName });
      $('bgStatus').className = 'status ok';
    }
    bgEnter();
    if (opts && opts.scroll && $('beginnerStudio') && $('beginnerStudio').scrollIntoView) {
      $('beginnerStudio').scrollIntoView({ behavior: 'smooth' });
    }
    return true;
  }
  function initBeginner() {
    if (!$('beginnerMode') || !$('modeBeginnerBtn')) return;
    $('modeBeginnerBtn').onclick = bgEnter;
    ['modePackBtn', 'modeSongBtn'].forEach(function (id) {
      var b = $(id);
      if (b) b.addEventListener('click', function () { if (bg.active) bgLeave(); });
    });
    var cv = $('bgRoll');
    if (cv) {
      cv.addEventListener('pointerdown', bgOnPointerDown);
      cv.addEventListener('pointermove', bgOnPointerMove);
      cv.addEventListener('pointerup', bgOnPointerUp);
      cv.addEventListener('pointercancel', bgOnPointerCancel);
    }
    document.querySelectorAll('.bgdur').forEach(function (b) {
      b.onclick = function () {
        bg.dur = parseFloat(b.dataset.bgdur);
        document.querySelectorAll('.bgdur').forEach(function (x) {
          x.classList.toggle('on', parseFloat(x.dataset.bgdur) === bg.dur);
        });
      };
    });
    document.querySelectorAll('.bgsnap').forEach(function (b) {
      b.onclick = function () {
        bg.snapMode = b.dataset.bgsnap;
        document.querySelectorAll('.bgsnap').forEach(function (x) {
          x.classList.toggle('on', x === b);
        });
      };
    });
    if ($('bgUndo')) $('bgUndo').onclick = bgUndo;
    bgFloatClamp = makeFloatBarDraggable($('bgFloatBar'), 'sfx-bg-floatbar-pos');
    if ($('bgFloatPlay')) $('bgFloatPlay').onclick = bgTogglePlay;
    if ($('bgDice')) $('bgDice').onclick = function () {
      var pick = function (cur) {
        var next = cur;
        while (next === cur) next = Math.floor(Math.random() * 4);
        return next;
      };
      bg.bassPattern = pick(bg.bassPattern);
      bg.noisePattern = pick(bg.noisePattern);
      bgRestartIfPlaying();
    };
    [0, 1].forEach(function (i) {
      var b = $('bgTrack' + i + 'Btn');
      if (b) b.onclick = function () {
        bg.editTrack = i;
        bgSyncTrackBtns();
        bgRender(bgIsPlaying() ? currentPlayBeat() : null);
      };
    });
    bgSyncTrackBtns();
    if ($('bgClearMelody')) $('bgClearMelody').onclick = function () {
      if (bg[bgNotesKey()].length) bgPushUndo();
      bg[bgNotesKey()] = [];
      if (bg.editTrack === 1) bg.track2Edited = true;
      bgRender(bgIsPlaying() ? currentPlayBeat() : null);
      bgRestartIfPlaying();
    };
    var bpmRange = $('bgBpmRange'), bpmNum = $('bgBpm');
    var applyBpm = function (v, restart) {
      bgApplyBpmUI(v);
      if (restart) bgRestartIfPlaying();
    };
    if (bpmRange) {
      bpmRange.addEventListener('input', function () { applyBpm(parseFloat(bpmRange.value), false); });
      bpmRange.addEventListener('change', function () { applyBpm(parseFloat(bpmRange.value), true); });
    }
    if (bpmNum) bpmNum.addEventListener('change', function () { applyBpm(parseFloat(bpmNum.value), true); });
    if ($('bgPlay')) $('bgPlay').onclick = bgTogglePlay;
    if ($('bgGraduate')) $('bgGraduate').onclick = function () {
      var song = bgSong();
      var isOwn = !bg.sourceOwnerPubkey || !!(myPubkey && String(myPubkey).toLowerCase() === bg.sourceOwnerPubkey);
      var carryName = isOwn ? (bg.sourceName || '') : '';
      if (isOwn && bg.sourceCollab) song.collab = true;
      var ownerPk = bg.sourceOwnerPubkey || null;
      var pendingMeta = (!isOwn && ownerPk && !myPubkey && (bg.sourceName || bg.sourceCollab))
        ? { pubkey: ownerPk, name: bg.sourceName || '', collab: !!bg.sourceCollab } : null;
      bgLeave();
      if ($('packMode')) $('packMode').style.display = 'none';
      if ($('songMode')) $('songMode').style.display = '';
      if ($('modePackBtn')) $('modePackBtn').classList.remove('on');
      if ($('modeSongBtn')) $('modeSongBtn').classList.add('on');
      updateHelperVisibility();
      bgSetUrlMode('song');
      loadSong(carryName, song, true);
      currentSongOwnerPubkey = ownerPk;
      currentSongPendingOwnMeta = pendingMeta;
    };
    ['langToggle', 'themeToggle'].forEach(function (id) {
      var b = $(id);
      if (b) b.addEventListener('click', function () {
        if (!bg.active) return;
        if (bgIsPlaying() && $('bgPlay')) $('bgPlay').textContent = t('stop');
        bgSyncFloatPlay();
        bgRenderChoiceButtons();
        bgRender(bgIsPlaying() ? currentPlayBeat() : null);
      });
    });
    window.addEventListener('resize', function () {
      if (bg.active) bgRender(bgIsPlaying() ? currentPlayBeat() : null);
    });
    if (!bg.track2Edited) bg.notes2 = bgArpNotes();
    bgRenderChoiceButtons();
    var q = null;
    try { q = new URLSearchParams(window.location.search).get('mode'); } catch (e) {}
    if (q === 'beginner') bgEnter();
  }

  applyTheme();
  applyI18n();
  renderRelayChecks();
  initRelayManage();
  initChrome();
  initNip07();
  initDrafts();
  initJsonImport();
  initPackStudio();
  initSongStudio();
  initForkFromUrl();
  initSongEditor();
  initBeginner();
  initGalleryPage();
  initHandoff();
  restorePendingDraftFork();
  initHelper();
})();
