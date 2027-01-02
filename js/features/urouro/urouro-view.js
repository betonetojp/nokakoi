// ============================================================================
// うろうろ: ライブ専用アバター広場ビュー & ライフサイクル管理
// ============================================================================

import { subOnce, hasSubscriptionKey, getReadRelays, getWriteRelays, defaultRelays } from '../../core/relay.js';
import { getAppState, getSettingsManager } from '../../core/app-context.js';
import { getNip19, getVerifyEvent } from '../../core/nostr-compat.js';
import { cacheEvent } from '../../core/state.js';
import { isReadOnlyAccount } from '../../core/account-manager.js';
import { loadProfile, nameFromMeta, npubShort, isPetnameDisplayEnabled, renderDisplayNameHtml } from '../profile/profile.js';
import { escapeHtml } from '../../utils/helpers/dom-helpers.js';
import { evaluateMuteState } from '../../ui/renderers/render-helpers.js';
import { shouldDisplayGlobalEvent } from '../timeline/lang-filter.js';
import { resolveGlobalRelays, getRenderSettingsWithUiState, setupSingleFeed, isFeedHistLoaded } from '../timeline/feed-manager.js';
import { renderEvent } from '../../ui/renderer.js';
import { readMentionLastViewed, writeMentionLastViewed } from '../../utils/mention-last-viewed.js';
import { shouldLightForMentionEvent } from '../../utils/mention-notification-policy.js';
import { getGlobalButtonDisplayText, showGlobalRelaySelector } from '../relay/global-relay.js';
import { showEventModal } from '../../ui/modals/event-modal.js';
import { reactToEvent, repostEvent, signEventWithMode } from '../post/actions.js';
import {
  setReplyTarget,
  openComposerForUrouro,
  closeComposerForUrouro,
  isUrouroComposerOpen
} from '../post/composer.js';
import { t } from '../../utils/i18n.js';
import { playFamicomSfx, sfxPitchForPubkey, isFamicomSfxKindEnabled, isFamicomSfxEnabled, setUrouroSfxDucked } from '../../utils/famicom-sfx.js';
import { UrouroEngine, UROURO_ACTION_KIND, UROURO_ACTION_KINDS, UROURO_ACTIONS, RETURN_GRACE_MS, MIN_DROP_STAGE_HEIGHT, MIN_DROP_STAGE_WIDTH, getAvatarBodyWidth, getHighfiveRange, pubkeyToPastelColor } from './urouro-engine.js';
import { UROURO_BETA, UROURO_BETA_GROUND_MESSAGE, UROURO_T_TAG } from './urouro-env.js';
import { UrouroRenderer, computeSky, computeNextShootingStar, frameIntervalMsFor } from './urouro-avatar-dom.js';
import { DropLeader } from './urouro-drop-leader.js';
import {
  createSumoMatch, resolveSumoTurn, sumoRewardFor, isSumoHand,
  forfeitSumoMatch, cancelSumoMatch, sumoNextPairing,
  encodeSumoCabinetState, decodeSumoCabinetState,
  SUMO_TURN_MS, SUMO_RING_RADIUS, SUMO_MAX_QUEUE, sumoNpcHand, SUMO_NPC_ID,
  SUMO_PLAY_FEE, SUMO_START_FEE, SUMO_CONTINUE_FEE, SUMO_MAX_STAGE, sumoNpcStage,
  SUMO_REWARD_WIN, SUMO_REWARD_CLEAR
} from './urouro-sumo.js';
import { sumoNpcPixelSvg } from './urouro-sumo-art.js';
import { getSumoBgmSong, sumoBgmIdForStage } from './urouro-sumo-bgm.js';
import {
  UrouroSpeechReader,
  formatSpeechText,
  detectSpeechLang,
  loadSpeechSettings,
  saveSpeechSettings,
  DEFAULT_SPEECH_VOLUME,
  DEFAULT_SPEECH_RATE,
  MIN_SPEECH_RATE,
  MAX_SPEECH_RATE
} from './urouro-speech.js';
import {
  INVEST_MAX_STAKE,
  INVEST_STAKE_CHOICES,
  investmentEntry,
  investmentHistory,
  investmentChartSeries,
  investmentMarketFor,
  investmentMonthlyTotals,
  investmentStats,
  placeInvestmentOrder,
  refreshInvestmentMonthly,
  sanitizeInvestment,
  settleInvestments
} from './urouro-investment.js';
import {
  LOTTERY_DROP_ID,
  LOTTERY_DROP_CHANCE,
  LOTTERY_OFFICIAL_KIND,
  LOTTERY_OFFICIAL_PUBKEY,
  lotteryOfficialDTag,
  parseLotteryOfficialWinners,
  drawLotteryWinners,
  isLotteryWindowDate,
  lotteryAnnounced,
  lotteryConfigAt,
  lotteryConfigForMonthKey,
  lotteryHasDropOn,
  lotteryMonthState,
  lotteryMyTickets,
  lotteryResultFor,
  lotteryShiftMonth,
  lotteryTicketSvg,
  lotteryTicketsForStake,
  recordLotteryDrop,
  refreshLotteryCumulative,
  sanitizeLottery
} from './urouro-lottery.js';
import {
  UROURO_ITEMS,
  UROURO_ZUKAN_SORTS,
  sortZukanItems,
  categoryItemPages,
  UROURO_EQUIPMENT_KIND,
  UROURO_EQUIPMENT_D_TAG,
  UROURO_EQUIPMENT_LEGACY_D_TAG,
  urouroEquipmentStorageKey,
  urouroAchievementsStorageKey,
  getUrouroItem,
  sanitizeEquipped,
  sanitizeOwned,
  sanitizeFaceFrame,
  getUrouroFaceFrame,
  UROURO_FACE_FRAMES,
  sanitizeAchievements,
  sanitizeCounters,
  mergeCounters,
  computeWakariLevel,
  computeWakariType,
  WAKARI_TYPE_KEYS,
  parseEquipmentState,
  buildEquipmentContent,
  mergeEquipmentState,
  sanitizeCoinEvents,
  recordCoinEventResult,
  coinEventUroReward,
  sanitizeCoinPractice,
  recordCoinPracticeBest,
  coinPracticeBest,
  coinPracticeUroReward,
  coinEventMaxMonthTotal,
  coinPracticeMaxBest,
  coinPracticeMaxStreak,
  sanitizePlazaPostReward,
  plazaPostUroReward,
  recordPlazaPostReward,
  sanitizeVisitDays,
  sanitizeWeekdayMedal,
  normalizeWeekdayMedal,
  recordVisitAndMedal,
  RETURN_BOOST_DURATION_MS,
  RETURN_BOOST_MULTIPLIER,
  judgeReturnBoost,
  readLastPlazaEntry,
  recordPlazaEntry,
  gainUro,
  coinEventPeriodTotal,
  jstDateKey,
  hasLocalActivity,
  clearLocalActivity,
  getActivityCounts,
  UROURO_CHANNEL_ID,
  URO_COIN_DROP_ID,
  URO_COIN_IMAGE_SRC,
  URO_COIN_RED_IMAGE_SRC,
  URO_CRACKER_PRICE,
  URO_FIREWORK_PRICE,
  URO_BONFIRE_PRICE,
  sanitizeUro,
  uroBalance,
  duplicateUroValue,
  hasPendingActivityCoin,
  markActivityCoinClaimed,
  UROURO_SEASONAL_EVENTS,
  activeSeasonalEventsJst,
  UROURO_COUNTER_MAX,
  consumeActiveDay,
  makeBadgeHandRef,
  BADGE_MEDAL_HAND,
  parseBadgeHandRef,
  isBadgeHandRef,
  addProfileBadgeTags,
  removeProfileBadgeTags,
  moveProfileBadgeTags,
  awardReferencesBadge,
  sumoHatSvg
} from './urouro-equipment.js';
import { publishReplaceableEvent } from '../../core/replaceable-event.js';
import {
  getSfxSongEventInfo,
  startSfxSongPlayback,
  stopSfxSongPlayback,
  isSfxSongPlaybackWithButton,
  fadeOutSfxSongPlayback,
  setSfxSongPlaybackVolume,
  resolveSfxSongFork,
  fetchSfxSongEventById
} from '../../utils/sfx-song.js';
import { sanitizeUrlCandidate } from '../../utils/sanitize-url.js';

// ジュークボックスの初期音量（うろずもうBGMと同じ基準）
const JUKEBOX_DEFAULT_VOLUME = 0.45;

// うろずもうのアトラクト（放置時のNPC同士の無音デモ）
const SUMO_ATTRACT_IDLE_MS = 8_000;
const SUMO_ATTRACT_TURN_MS = 900;
const SUMO_ATTRACT_PAUSE_MS = 1_600;
// 全制覇クリア直後は勝利ジングル（BPM 160・2小節=3.0秒）を挟み、誤タップで飛ばさない
const SUMO_CLEAR_FANFARE_MS = 3_000;
// 中央表示（挑戦者求む！／三すくみ／なにもしない3回で不戦敗）の切り替え間隔
const SUMO_ATTRACT_SLIDE_MS = 2_700;
const SUMO_ATTRACT_SLIDES = 3;
// 主の無応答・probe探索・合図長上限
const SUMO_HOST_TIMEOUT_MS = 10_000;
const SUMO_PROBE_TIMEOUT_MS = 2_500;
const SUMO_PROBE_COOLDOWN_MS = 800;
const SUMO_JOIN_RESYNC_COOLDOWN_MS = 1_500;
const SUMO_SIGNAL_MAX_LEN = 4_096;
// コンティニューカウントダウン（敗北後1.2秒の無音 → 9×700ms=6.3秒 → GAME OVER → アトラクト）
const SUMO_CONTINUE_DELAY_MS = 1_200;
const SUMO_CONTINUE_START = 9;
const SUMO_CONTINUE_TICK_MS = 700;
const SUMO_GAME_OVER_MS = 1_700;

function encodeSumoName(name) {
  // encodeURIComponent が残す . ! ~ * ' ( ) も %XX に変換し、旧端末の受信正規表現に通す
  return encodeURIComponent(String(name || '')).replace(
    /[!'()*~.]/g,
    ch => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

const FALLBACK_TEXT = {
  close: '閉じる',
  'urouro.source.home': 'ホーム',
  'urouro.source.global': 'グローバル',
  'urouro.globalRelaySettings': 'グローバルリレー設定',
  'urouro.compose': '投稿',
  'urouro.live': 'LIVE',
  'urouro.count': '{count}人',
  'urouro.activeCount': 'うろうろ中 {count}人',
  'urouro.waiting': '誰もいない… 誰か来ないかな？',
  'urouro.loadingFollows': 'フォロー一覧を読み込み中…',
  'urouro.noFollows': 'フォロー中のアカウントがまだいません',
  'urouro.switchToGlobal': 'グローバルで見てみる',
  'urouro.fullscreen': '全画面',
  'urouro.exitFullscreen': 'もどる',
  'urouro.loginRequiredForHome': 'ホーム表示にはログインが必要です',
  'urouro.action': 'アクション',
  'urouro.action.jump': 'ジャンプ',
  'urouro.action.wave': '手を振る',
  'urouro.action.run': '走り回る',
  'urouro.action.dance': 'ダンス',
  'urouro.action.clap': '拍手',
  'urouro.action.snowball': '雪玉',
  'urouro.action.omikuji': 'おみくじ',
  'urouro.omikuji.daikichi': '大吉',
  'urouro.omikuji.choukichi': '中吉',
  'urouro.omikuji.kichi': '吉',
  'urouro.omikuji.shoukichi': '小吉',
  'urouro.omikuji.suekichi': '末吉',
  'urouro.omikuji.kyou': '凶',
  'urouro.omikuji.kyouNote': '持ち帰ると吉に転じるよ',
  'urouro.snowballHint': '雪が降っているときに投げられるよ',
  'urouro.action.highfive': 'ハイタッチ',
  'urouro.action.sumo': 'うろずもう',
  'urouro.game': 'ゲーム',
  'urouro.game.sumo': 'うろずもう',
  'urouro.game.coinPractice': 'コイン練習',
  'urouro.sumo.title': 'うろずもう',
  'urouro.sumo.join': '乱入する！',
  'urouro.sumo.challenger': '挑戦者現る！',
  'urouro.sumo.attract': '挑戦者求む！',
  'urouro.sumo.attractCycle': '三すくみ',
  'urouro.sumo.attractIdle': '「なにもしない」3回で不戦敗',
  'urouro.sumo.plazaFighting': 'うろずもう中…',
  'urouro.sumo.plazaWaiting': 'うろずもう待ち…',
  'urouro.sumo.bgm': 'BGMのオン・オフ',
  'urouro.sumo.joinPending': '乱入申請中… 主の応答待ち',
  'urouro.sumo.matchStarting': '対戦開始待ち…',
  'urouro.sumo.leavePending': '離脱申請中… 主の応答待ち',
  'urouro.sumo.queueFull': '順番待ち満員（最大{max}人）',
  'urouro.sumo.hostLost': '主との接続が切れたため終了したよ',
  'urouro.sumo.leaveQueue': '待ち列を抜ける',
  'urouro.sumo.quit': '退出',
  'urouro.sumo.queue': '挑戦待ち: {names}',
  'urouro.sumo.queuePos': '（{n}番目）',
  'urouro.sumo.next': '次戦: {a} VS {b}',
  'urouro.sumo.streak': '{name} {n}連勝中',
  'urouro.sumo.winner': '{name} の勝利！',
  'urouro.sumo.tsuppari': 'つっぱり',
  'urouro.sumo.gappuri': 'がっぷり',
  'urouro.sumo.inasu': 'いなす',
  'urouro.sumo.idle': 'なにもしない',
  'urouro.sumo.yourTurn': '手を選べ！',
  'urouro.sumo.chosen': '「{hand}」決定！ 相手待ち…',
  'urouro.sumo.spectating': '観戦中',
  'urouro.sumo.searching': '土俵を探しています…',
  'urouro.sumo.win': '勝利！ +{n}ウーロ',
  'urouro.sumo.winPlain': '勝利！',
  'urouro.sumo.lose': '敗北…',
  'urouro.sumo.drawPlain': '引き分け',
  'urouro.sumo.again': '勝負開始！',
  'urouro.sumo.continue': 'コンティニュー',
  'urouro.sumo.close': '閉じる',
  'urouro.sumo.stage': 'ステージ {n}/{max} {name}',
  'urouro.sumo.npc1': '前頭うろ丸',
  'urouro.sumo.npc2': '小結ころ丸',
  'urouro.sumo.npc3': '関脇ぼよ丸',
  'urouro.sumo.npc4': '大関つよ丸',
  'urouro.sumo.npc5': '横綱うろの富士',
  'urouro.sumo.npcRank1': '前頭',
  'urouro.sumo.npcRank2': '小結',
  'urouro.sumo.npcRank3': '関脇',
  'urouro.sumo.npcRank4': '大関',
  'urouro.sumo.npcRank5': '横綱',
  'urouro.sumo.fee': '🪙 {n}ウーロ',
  'urouro.sumo.coinConfirm': '勝負開始（{n}ウーロ）',
  'urouro.sumo.coinConfirmJoin': '乱入する（{n}ウーロ）',
  'urouro.sumo.coinConfirmContinue': 'ステージ{stage}から再戦（{n}ウーロ）',
  'urouro.sumo.coinInsert': 'コイン投入',
  'urouro.sumo.coinCancel': 'キャンセル',
  'urouro.sumo.noFunds': 'ウーロ不足（必要 {n}ウーロ）',
  'urouro.sumo.cleared': '横綱撃破！全制覇！',
  'urouro.sumo.clearReward': 'クリア報酬 +{n}ウーロ',
  'urouro.sumo.you': 'あなた',
  'urouro.sumo.record': 'うろずもう 対人 {w}勝{l}敗{d}分（最高{best}連勝）／NPC戦 {nw}勝{nl}敗{nd}分・投入{fees}／獲得{rewards}ウーロ',
  'urouro.sumo.braced': '踏ん張った！',
  'urouro.sumo.kimarite.throw': '投げ！',
  'urouro.sumo.kimarite.oshidashi': '押し出し！',
  'urouro.sumo.kimarite.sukashi': 'すかし！',
  'urouro.sumo.kimarite.forfeit': '不戦勝',
  'urouro.sumo.kimarite.double_forfeit': '両者不戦敗',
  'urouro.sumo.kimarite.cancel': '対戦取り消し',
  'urouro.sumo.kimarite.hantei': '判定',
  'urouro.sumo.kimarite.draw': '引き分け',
  'urouro.sumo.titleSub': 'ARCADE',
  'urouro.sumo.insertCoin': 'INSERT COIN',
  'urouro.sumo.quote1': 'いざ尋常に！',
  'urouro.sumo.quote2': '気合で押すぜ！',
  'urouro.sumo.quote3': 'お主の手、見切ったよ',
  'urouro.sumo.quote4': '土俵の外へ吹っ飛ばす！',
  'urouro.sumo.quote5': '横綱の壁、越えてみよ！',
  'urouro.sumo.continueHeading': 'CONTINUE?',
  'urouro.sumo.gameOver': 'GAME OVER',
  'urouro.sumo.congrats': 'CONGRATULATIONS!',
  'urouro.sumo.clearRank': 'RANK {rank}',
  'urouro.sumo.clearDefeated': '撃破',
  'urouro.sumo.clearTurns': '総ターン {n}',
  'urouro.sumo.clearContinues': 'コンティニュー {n}回',
  'urouro.sumo.clearNoContinue': 'ノーコンティニュー！',
  'urouro.sumo.clearPvpWins': '乱入撃退 {n}勝',
  'urouro.sign.news': 'お知らせ',
  'urouro.sign.howto': '遊び方',
  'urouro.sign.newsBody': '{seasonLine}\n・「うろずもう」が遊べるようになったよ！左下のゲームボタンから土俵へ\n・NPC力士を倒して横綱を目指したり、対戦に乱入したりできるよ\n・進めると実績が増えて、報酬の帽子「鉢巻き・行司の烏帽子・横綱の綱」も取れるよ\n・更新情報はうろうろチャンネルで流してるよ',
  'urouro.sign.newsSeasonChristmas': '・12/25まではクリスマス限定のアイテムも落ちるよ🎄',
  'urouro.sign.newsSeasonNewYear': '・1/7までは正月限定のアイテムも落ちるよ。おみくじも引けるよ🎍',
  'urouro.sign.newsBodyBeta': '・ここはβテスト広場だよ。通常の広場とはデータもうろずもうの対戦も別だよ\n・装備・ウーロ・実績はまっさらから始まるよ\n・ゲームボタンから「うろずもう」や「今日のコイン練習」を試せるよ\n・更新情報はうろうろチャンネルで流してるよ',
  'urouro.sign.channel': 'うろうろチャンネルを見る',
  'urouro.sign.stats': 'みんなの統計を見る',
  'urouro.sign.practice': '今日のコイン練習',
  'urouro.sign.practiceNeedLogin': 'ログインすると練習できるよ',
  'urouro.sign.practiceSmallStage': '広場が小さい間は練習できないよ',
  'urouro.sign.practiceShowerNow': 'いまシャワーが降ってるよ。終わったら練習できるよ',
  'urouro.sign.practiceUnavailable': 'いまは練習できないよ',
  'urouro.betaGround': 'ここはベータテスト用広場です🧸',
  'urouro.sign.howtoBody': '・うろずもうはゲームボタンから。つっぱり・がっぷり・いなすの三すくみで、5秒以内に手を選んで相手を押し出そう\n・NPC力士を倒して横綱を目指すよ。対戦中なら乱入もできるよ\n・ときどき赤いコインのシャワーが降るよ。アンカーをタップするとダッシュできるよ\n・コイン練習もゲームボタンから毎日できるよ。練習はみんな40まい、シャワーは画面の大きさで数が変わるよ\n・べたみゅにZapのコメントで「シャワー」と聞くと、次のシャワーのヒントが返ってくるよ\n・βマークはベータ広場から来てるうろびとの印だよ',
  'urouro.sign.howtoBodyBeta': '・うろずもうはゲームボタンから。つっぱり・がっぷり・いなすの三すくみで、5秒以内に手を選んで相手を押し出そう\n・NPC力士を倒して横綱を目指すよ。対戦中なら乱入もできるよ\n・ときどき赤いコインのシャワーが降るよ。アンカーをタップするとダッシュできるよ\n・コイン練習もゲームボタンから毎日できるよ。練習はみんな40まい、シャワーは画面の大きさで数が変わるよ\n・べたみゅにZapのコメントで「シャワー」と聞くと、次のシャワーのヒントが返ってくるよ\n・β広場とうろずもうの対戦は通常の広場とは別だよ',
  'urouro.sign.from': 'べたみゅより🧸',
  'urouro.event.christmas.name': 'クリスマスイベント',
  'urouro.event.christmas.guide': '12月20日から25日まで、クリスマス限定のアイテムが広場に落ちるよ。拾ったものはイベントが終わっても使えるよ。',
  'urouro.event.newyear.name': '正月イベント',
  'urouro.event.newyear.guide': '12月26日から1月7日まで、正月限定のアイテムが広場に落ちるよ。おみくじも引けるよ。拾ったものはイベントが終わっても使えるよ。',
  'urouro.highfiveHint': 'ハイタッチしたい人をタップ',
  'urouro.bag': 'もちもの',
  'urouro.itemBox': 'アイテム',
  'urouro.itemBoxEmpty': 'まだ何も拾ってないよ。広場に落ちてるものを拾ってみて',
  'urouro.equipped': '装備中',
  'urouro.item.straw-hat': '麦わら帽子',
  'urouro.item.cap': 'キャップ',
  'urouro.item.sakura': '桜の髪飾り',
  'urouro.item.star-hairpin': '星の髪飾り',
  'urouro.item.top-hat': 'シルクハット',
  'urouro.item.crown': '王冠',
  'urouro.item.balloon': '風船',
  'urouro.item.flag': '旗',
  'urouro.item.umbrella': '傘',
  'urouro.item.lantern': 'ランタン',
  'urouro.item.microphone': 'マイク',
  'urouro.item.teddy': 'ちいさいくま',
  'urouro.item.cat': 'ねこ',
  'urouro.item.dog': 'いぬ',
  'urouro.item.bird': 'ことり',
  'urouro.item.owl': 'ふくろう',
  'urouro.item.snail': 'かたつむり',
  'urouro.item.reindeer-hat': 'トナカイ帽子',
  'urouro.item.christmas-tree': 'クリスマスツリー',
  'urouro.item.present': 'プレゼント',
  'urouro.item.bell': 'ベル',
  'urouro.item.snowman': '雪だるま',
  'urouro.item.kagami-mochi': 'かがみもち',
  'urouro.item.hagoita': '羽子板',
  'urouro.item.fukubukuro': '福袋',
  'urouro.item.hamaya': '破魔矢',
  'urouro.item.sheep': 'ひつじ',
  'urouro.item.lottery-gold': '金のうろくじ',
  'urouro.item.lottery-silver': '銀のうろくじ',
  'urouro.item.lottery-bronze': '銅のうろくじ',
  'urouro.item.lottery-hazure': 'はずれうろくじ',
  'urouro.uroUnit': 'ウーロ',
  'urouro.level': 'わかり手 Lv.{level}',
  'urouro.levelShort': 'Lv.{level}',
  'urouro.levelNext': '次のレベルまであと{count}',
  'urouro.levelMax': '最高レベル',
  'urouro.levelUp': 'わかり手 Lv.{level} になった！',
  'urouro.wakariType': 'タイプ: {type}',
  'urouro.wakariType.newcomer': '様子見中',
  'urouro.wakariType.newcomer.comment': 'まだ広場に慣れてるところ。いろいろ試してみてね',
  'urouro.wakariType.posts': 'おしゃべり上手',
  'urouro.wakariType.posts.comment': '広場から発信するのが得意みたい',
  'urouro.wakariType.reacts': 'リアクション名人',
  'urouro.wakariType.reacts.comment': '人の投稿によく反応してるね',
  'urouro.wakariType.collect': 'コレクター気質',
  'urouro.wakariType.collect.comment': '落とし物を集めるのが好きみたい',
  'urouro.wakariType.festive': 'お祭り好き',
  'urouro.wakariType.festive.comment': '花火や焚き火で場を盛り上げるタイプ',
  'urouro.wakariType.night': '夜の広場の住人',
  'urouro.wakariType.night.comment': '夜の広場によくいるみたい',
  'urouro.wakariType.balanced': 'バランス感覚の人',
  'urouro.wakariType.balanced.comment': 'まんべんなく広場を楽しんでるね',
  'urouro.wakariPart.posts': '投稿する',
  'urouro.wakariPart.reacts': 'リアクション',
  'urouro.wakariPart.collect': 'あつめる',
  'urouro.wakariPart.festive': 'お祝いごと',
  'urouro.wakariPart.night': '夜ふかし',
  'urouro.ach.drop-boost.hint1': '広場の外でやることらしい',
  'urouro.ach.drop-boost.hint2': '広場から誰かへの気持ちが関係してるらしい',
  'urouro.ach.rain-shelter.hint1': '天気と持ち物が関係してるらしい',
  'urouro.ach.rain-shelter.hint2': '雨か雪の日に傘をさして広場にいると…',
  'urouro.ach.dance-circle.hint1': 'ダンスは伝わるらしい',
  'urouro.ach.dance-circle.hint2': '自分のダンスが3人以上に伝わると…',
  'urouro.uroGain': '+{amount}ウーロ',
  'urouro.shop.cracker': 'クラッカー',
  'urouro.shop.firework': '花火',
  'urouro.shop.bonfire': '焚き火',
  'urouro.shop.fireworkPrice': '{price}ウーロ',
  'urouro.shop.faceFrameCircle': 'まる顔枠',
  'urouro.shop.faceFrameStar': 'ほし顔枠',
  'urouro.shop.faceFrameHeart': 'ハート顔枠',
  'urouro.shop.faceFrameOwned': '所持済み',
  'urouro.shop.prevPage': '前のお店ページ',
  'urouro.shop.nextPage': '次のお店ページ',
  'urouro.zukan': '図鑑',
  'urouro.zukanUnknown': '？？？',
  'urouro.itemCategory.head': 'あたま',
  'urouro.itemCategory.hand': 'て',
  'urouro.itemCategory.companion': 'おとも',
  'urouro.zukanSort.added': '追加順',
  'urouro.zukanSort.category': 'カテゴリ順',
  'urouro.zukanSort.name': '名前順',
  'urouro.zukanSort.rarity': 'レア度順',
  'urouro.itemPage.prev': '前のページ',
  'urouro.itemPage.next': '次のページ',
  'urouro.rarity.common': '★',
  'urouro.rarity.rare': '★★',
  'urouro.rarity.super': '★★★',
  'urouro.rarity.epic': '★★★★',
  'urouro.rarity.legendary': '★★★★★',
  'urouro.achievements': '実績',
  'urouro.ach.badges': 'バッジ',
  'urouro.items.badges': 'バッジを持つ',
  'urouro.items.badgeAccept': '追加する',
  'urouro.items.badgesTab': 'バッジ',
  'urouro.items.badgesUnaccepted': '授与されたバッジ',
  'urouro.items.badgeRemove': 'プロフィールバッジから外す',
  'urouro.items.badgeMoveEarlier': '前のバッジと入れ替える',
  'urouro.items.badgeMoveLater': '後のバッジと入れ替える',
  'urouro.items.badgeMedalStyle': 'メダル風',
  'urouro.items.badgesUnacceptedDesc': 'プロフィールバッジにまだ追加していないバッジだよ。追加すると手に持てるようになるよ',
  'urouro.items.badgeOpen': '開く ▸',
  'urouro.items.badgeClose': '閉じる ▾',
  'urouro.ach.ranking': '一番近くに来た人',
  'urouro.ach.rankingEmpty': 'まだ誰ともすれ違ってないよ',
  'urouro.ach.times': '{count}回',
  'urouro.ach.unlocked': '実績解除',
  'urouro.ach.sign-read': '看板を読んだ',
  'urouro.ach.sign-read.desc': '案内看板を開く',
  'urouro.ach.history-open': '広場の履歴を開いた',
  'urouro.ach.history-open.desc': '履歴ボタンから広場の履歴を開く',
  'urouro.ach.notif-open': '通知パネルを開いた',
  'urouro.ach.notif-open.desc': '通知ボタンから通知パネルを開く',
  'urouro.ach.jukebox-request': 'はじめてのリクエスト',
  'urouro.ach.jukebox-request.desc': 'ジュークボックスに曲を入れる',
  'urouro.ach.easy-compose': 'かんたん作曲を開いた',
  'urouro.ach.easy-compose.desc': 'ジュークボックスからかんたん作曲を開く',
  'urouro.ach.channel-post': 'チャンネルで一言',
  'urouro.ach.channel-post.desc': 'うろうろチャンネルに投稿する',
  'urouro.ach.badge-hand': 'バッジを掲げて',
  'urouro.ach.badge-hand.desc': 'バッジタブでバッジを手に持つ',
  'urouro.ach.omochat-hug': 'ぎゅっとハグ',
  'urouro.ach.omochat-hug.desc': 'omochatで🫂する',
  'urouro.ach.omochat-fish': '魚でぺちん',
  'urouro.ach.omochat-fish.desc': 'omochatで🐟する',
  'urouro.ach.first-pickup': 'はじめての拾いもの',
  'urouro.ach.first-pickup.desc': '広場の落とし物を拾う',
  'urouro.ach.companion': 'お供と出会った',
  'urouro.ach.companion.desc': 'お供を拾う',
  'urouro.ach.zukan-10': 'コレクター',
  'urouro.ach.zukan-10.desc': '図鑑を10種集める',
  'urouro.ach.firework': 'はじめての花火',
  'urouro.ach.firework.desc': '花火を打ち上げる',
  'urouro.ach.bonfire': '焚き火会を主催した',
  'urouro.ach.bonfire.desc': '焚き火を置く',
  'urouro.ach.bump-10': '常連さん',
  'urouro.ach.bump-10.desc': '同じ人と10回すれ違う',
  'urouro.ach.plaza-post': '広場からこんにちは',
  'urouro.ach.plaza-post.desc': 'うろうろの投稿ボタンから投稿する',
  'urouro.ach.plaza-react': '広場からリアクション',
  'urouro.ach.plaza-react.desc': 'うろうろのイベント詳細からリアクションする',
  'urouro.ach.drop-boost': 'お供ドロップ率アップを体験した',
  'urouro.ach.drop-boost.desc': '条件は秘密',
  'urouro.ach.rain-shelter': '雨宿り',
  'urouro.ach.rain-shelter.desc': '条件は秘密',
  'urouro.ach.dance-circle': 'ダンスの輪',
  'urouro.ach.dance-circle.desc': '条件は秘密',
  'urouro.ach.wave-chain': 'あいさつ連鎖',
  'urouro.ach.wave-chain.desc': 'あいさつ連鎖に参加する',
  'urouro.ach.hatsumode': '初詣',
  'urouro.ach.hatsumode.desc': '正月におみくじを引く',
  'urouro.ach.uro-100': 'ウーロ長者',
  'urouro.ach.uro-100.desc': 'ウーロを100ためる',
  'urouro.ach.crown': '王冠を手に入れた',
  'urouro.ach.crown.desc': '王冠を手に入れる',
  'urouro.ach.shooting-star': '流れ星を見た',
  'urouro.ach.shooting-star.desc': '夜の広場で流れ星を見る',
  'urouro.ach.coin-first': 'はじめてのシャワー',
  'urouro.ach.coin-first.desc': 'コインシャワーに参加する',
  'urouro.ach.coin-month-100': 'シャワーコレクター',
  'urouro.ach.coin-month-100.desc': '1か月で赤コインを100まい集める',
  'urouro.ach.practice-perfect': '練習満点',
  'urouro.ach.practice-perfect.desc': 'コイン練習で40まい全部拾う',
  'urouro.ach.practice-streak-3': '練習の習慣',
  'urouro.ach.practice-streak-3.desc': 'コイン練習を3日続ける',
  'urouro.ach.anchor-50': 'アンカー名人',
  'urouro.ach.anchor-50.desc': 'アンカーダッシュを50回する',
  'urouro.ach.spent-100': 'お店の常連',
  'urouro.ach.spent-100.desc': 'ウーロを累計100使う',
  'urouro.ach.spent-500': '太っ腹',
  'urouro.ach.spent-500.desc': 'ウーロを累計500使う',
  'urouro.ach.spent-1000': '大盤振る舞い',
  'urouro.ach.spent-1000.desc': 'ウーロを累計1000使う',
  'urouro.ach.uro-500': 'ウーロ大長者',
  'urouro.ach.uro-500.desc': 'ウーロを500ためる',
  'urouro.ach.uro-1000': 'ウーロ王',
  'urouro.ach.uro-1000.desc': 'ウーロを1000ためる',
  'urouro.ach.pickups-50': '収集家',
  'urouro.ach.pickups-50.desc': '落とし物を50個拾う',
  'urouro.ach.reacts-50': '拍手喝采',
  'urouro.ach.reacts-50.desc': 'リアクションを50回する',
  'urouro.ach.stars-10': '流れ星ハンター',
  'urouro.ach.stars-10.desc': '流れ星を10回見る',
  'urouro.ach.festive-10': '花火職人',
  'urouro.ach.festive-10.desc': '花火・クラッカー・焚き火を合計10回使う',
  'urouro.ach.sumo-debut': '土俵デビュー',
  'urouro.ach.sumo-debut.desc': 'うろずもうを1回遊ぶ',
  'urouro.ach.sumo-first-win': '初白星',
  'urouro.ach.sumo-first-win.desc': 'NPC力士に1勝する',
  'urouro.ach.sumo-makuuchi': '幕内入り',
  'urouro.ach.sumo-makuuchi.desc': 'ステージ3まで進む',
  'urouro.ach.sumo-yokozuna-challenge': '横綱への挑戦',
  'urouro.ach.sumo-yokozuna-challenge.desc': '横綱ステージに到達する（鉢巻き解禁）',
  'urouro.ach.sumo-yokozuna-win': '横綱撃破',
  'urouro.ach.sumo-yokozuna-win.desc': '横綱に勝ってクリアする（烏帽子解禁）',
  'urouro.ach.sumo-intruder': '乱入者',
  'urouro.ach.sumo-intruder.desc': '乱入して1勝する',
  'urouro.ach.sumo-champion': '王者防衛',
  'urouro.ach.sumo-champion.desc': '対人戦で3連勝する（横綱の綱はクリアも必要）',
  'urouro.ach.sumo-kimarite': '？？？',
  'urouro.ach.sumo-kimarite.name': '決まり手コレクター',
  'urouro.ach.sumo-kimarite.desc': '投げ・押し出し・すかしの3種で勝つ',
  'urouro.achSort.default': 'システム順',
  'urouro.achSort.lockedFirst': '未取得を上',
  'urouro.achPage.summary': 'まとめ',
  'urouro.achPage.list': '実績一覧',
  'urouro.returnBoost.start': 'おかえり！しばらく落とし物が出やすいよ',
  'urouro.returnBoost.active': 'おかえりブースト中',
  'urouro.plazaPost.reward': '広場投稿ボーナス',
  'urouro.items.investTab': '投資',
  'urouro.invest.title': 'ウーロ投資',
  'urouro.invest.chart': 'ウーロ相場（14日・昨日まで）',
  'urouro.invest.balance': '残高 {balance}ウーロ',
  'urouro.invest.escrowNote': '（{stake}ウーロ預け中）',
  'urouro.invest.yesterday': '昨日の結果（{date}）',
  'urouro.invest.resultLine': '相場 {ret} → {delta}ウーロ',
  'urouro.invest.watchHit': '見学予想が当たったよ🎉',
  'urouro.invest.watchMiss': '見学予想ははずれ。相場は{ret}だったよ',
  'urouro.invest.settleFlat': '相場は{ret}でとんとんだったよ',
  'urouro.invest.settleDelta': 'ウーロ投資 {delta}ウーロ',
  'urouro.invest.settleSub': '{date}の相場 {ret}',
  'urouro.invest.today': '今日の相場（{date}）',
  'urouro.invest.storm': '今日は大荒れの予報だよ。動きが大きくなるよ（向きは分からない）',
  'urouro.invest.windLabel': '風向き',
  'urouro.invest.windUp': '追い風ぎみ🍃',
  'urouro.invest.windDown': '向かい風ぎみ🌬️',
  'urouro.invest.windCalm': '穏やか☁️',
  'urouro.invest.crowdLabel': '広場のにぎわい（昨日）',
  'urouro.invest.crowdUp': 'にぎわってた🎉',
  'urouro.invest.crowdDown': '静かだった🌙',
  'urouro.invest.crowdFlat': 'いつもどおり',
  'urouro.invest.currentOrder': '今日の注文: {dir} {stake}ウーロ（変更できるよ）',
  'urouro.invest.currentWatch': '今日の見学予想: {dir}（変更できるよ）',
  'urouro.invest.dirLabel': '向き',
  'urouro.invest.dirUp': '▲ あがる',
  'urouro.invest.dirDown': '▼ さがる',
  'urouro.invest.watch': '見学予想',
  'urouro.invest.watchNote': 'ウーロを使わずに予想だけするよ',
  'urouro.invest.stakeLabel': '賭け金（上限{max}ウーロ）',
  'urouro.invest.insufficient': '残高が足りないよ。見学予想なら参加できるよ',
  'urouro.invest.order': '注文する',
  'urouro.invest.changeOrder': '注文を変更する',
  'urouro.invest.ordered': '注文したよ。明日をお楽しみに🧸',
  'urouro.invest.needLogin': 'ログインすると投資できるよ',
  'urouro.invest.howto': '今日のうちに「あがる／さがる」を決めると、明日の入場時に精算されるよ。増減は賭け金×変動率だよ。相場はみんな同じだよ',
  'urouro.invest.history': 'これまでの記録',
  'urouro.invest.net': '増減の合計 {net}ウーロ',
  'urouro.invest.streak': '{count}連勝中！',
  'urouro.invest.cumulative': '累計: 注文{orders}回・的中{wins}回・増減{net}ウーロ',
  'urouro.weekdayMedal.complete': '曜日メダルがそろったよ🎖️',
  'urouro.lottery.title': 'うろくじ抽選',
  'urouro.lottery.titleJumbo': '年末ジャンボうろくじ',
  'urouro.lottery.howto': '毎月の投資でうろくじが付くよ（賭け金10=1枚、30=2枚、100=3枚）。広場でもまれに落ちてるよ（1日1枚まで）。当選発表は月末の夜21時だよ',
  'urouro.lottery.howtoJumbo': '12月の投資で年末ジャンボうろくじが付くよ（賭け金10=1枚、30=2枚、100=3枚）。広場でもまれに落ちてるよ（1日1枚まで）。当選発表は大みそかの夜21時だよ',
  'urouro.lottery.count': 'うろくじ {count}枚',
  'urouro.lottery.count.one': 'うろくじ {count}枚',
  'urouro.lottery.none': 'まだうろくじがないよ。投資すると付くよ',
  'urouro.lottery.announceWait': '発表は月末の夜だよ。お楽しみに',
  'urouro.lottery.announceWaitJumbo': '発表は大みそかの夜だよ。お楽しみに',
  'urouro.lottery.historyWinners': '1等: {first}／2等: {second}／3等: {third}',
  'urouro.lottery.got': 'うろくじを{count}枚もらったよ🎫',
  'urouro.lottery.got.one': 'うろくじを{count}枚もらったよ🎫',
  'urouro.lottery.gotDrop': 'うろくじを拾ったよ🎫 {number}',
  'urouro.lottery.srcInvest': '投資',
  'urouro.lottery.srcDrop': '拾いもの',
  'urouro.lottery.win1': '1等が当たったよ！ 300ウーロ🎉',
  'urouro.lottery.win2': '2等が当たったよ！ 100ウーロ🎉',
  'urouro.lottery.win3': '3等が当たったよ！ 30ウーロ🎉',
  'urouro.lottery.winJumbo1': '1等が当たったよ！ 1000ウーロと金のうろくじ🎉',
  'urouro.lottery.winJumbo2': '2等が当たったよ！ 300ウーロと銀のうろくじ🎉',
  'urouro.lottery.winJumbo3': '3等が当たったよ！ 100ウーロと銅のうろくじ🎉',
  'urouro.lottery.hazure': 'うろくじははずれだったよ',
  'urouro.lottery.hazureJumbo': 'うろくじははずれだったよ。参加賞のはずれうろくじをもらったよ',
  'urouro.lottery.resultLine': 'うろくじの結果: {result}',
  'urouro.lottery.checking': '当選番号を確認してるよ…',
  'urouro.lottery.historyHead': '過去のうろくじ',
  'urouro.lottery.historyWin': '{tier}等 +{uro}ウーロ🎉',
  'urouro.lottery.historyHazure': 'はずれ',
  'urouro.lottery.monthLabel': '{year}年{month}月',
  'urouro.lottery.signGuide': '🎫 うろくじ抽選\n毎月の投資でうろくじが付くよ（賭け金10=1枚、30=2枚、100=3枚）。広場でもまれに落ちてるよ（1日1枚まで）。\n当選発表は月末21時。1等300ウーロ、2等100、3等30',
  'urouro.lottery.signGuideJumbo': '🎫 年末ジャンボうろくじ\n12月の投資でうろくじが付くよ（賭け金10=1枚、30=2枚、100=3枚）。広場でもまれに落ちてるよ（1日1枚まで）。\n当選発表は大みそか21時。1等1000ウーロ＋金のうろくじ、2等300＋銀、3等100＋銅。参加賞もあるよ',
  'urouro.lottery.signGuideAnnounceDay': '🎫 うろくじ抽選\n当選発表は今夜21時だよ。持っているうろくじは投資タブで見られるよ',
  'urouro.lottery.signGuideAnnounceDayJumbo': '🎫 年末ジャンボうろくじ\n当選発表は今夜21時だよ。持っているうろくじは投資タブで見られるよ',
  'urouro.lottery.signResult': '🎫 うろくじ抽選 当選番号\n1等: {first}\n2等: {second}\n3等: {third}',
  'urouro.lottery.signResultJumbo': '🎫 年末ジャンボうろくじ 当選番号\n1等: {first}\n2等: {second}\n3等: {third}',
  'urouro.lottery.signChecking': '🎫 うろくじ\n当選番号を確認してるよ…',
  'urouro.lottery.signMine': 'あなたのうろくじ: {count}枚',
  'urouro.jukebox.title': 'ジュークボックス',
  'urouro.jukebox.pastePlaceholder': '曲の naddr を貼り付け',
  'urouro.jukebox.play': '流す',
  'urouro.jukebox.stop': '次へ',
  'urouro.jukebox.clearQueue': 'キューをクリア',
  'urouro.jukebox.mode.others': 'みんなの曲も流す',
  'urouro.jukebox.mode.own': '自分の曲だけ',
  'urouro.jukebox.history': '履歴',
  'urouro.jukebox.saved': '保存した曲',
  'urouro.jukebox.save': '保存',
  'urouro.jukebox.nowPlaying': '♪ {title}（{name}）',
  'urouro.jukebox.requestBy': '{name}のリクエスト',
  'urouro.jukebox.error.invalid': 'naddr が読めなかったよ',
  'urouro.jukebox.error.notFound': '曲が見つからなかったよ',
  'urouro.jukebox.empty': 'まだ何もないよ',
  'urouro.jukebox.gallery': '曲ギャラリー',
  'urouro.jukebox.easyCompose': 'かんたん作曲',
  'urouro.jukebox.addSong': '曲を入れる',
  'urouro.jukebox.loading': '読み込み中…',
  'urouro.jukebox.error.sfxOff': '「8-bit 効果音を鳴らす」がオフだよ',
  'urouro.jukebox.volume': '音量',
  'urouro.notifications.title': '通知',
  'urouro.notifications.empty': '通知はまだないよ',
  'urouro.notifications.fetchPast': '過去の通知を取得',
  'urouro.notifications.loading': '読み込み中…',
  'urouro.history.title': '広場の履歴',
  'urouro.history.empty': 'まだ投稿がないよ',
  'urouro.speech.title': '吹き出し読み上げ',
  'urouro.speech.titleHint': '吹き出し読み上げ（長押し・右クリックで音量と速度）',
  'urouro.speech.settingsTitle': '読み上げ設定',
  'urouro.speech.volume': '音量',
  'urouro.speech.rate': '速度',
  'urouro.speech.voice': '声',
  'urouro.speech.voiceAuto': '自動（既定）',
  'urouro.speech.preview': '試聴',
  'urouro.speech.reset': 'リセット',
  'urouro.speech.previewSample': 'こんにちは、うろうろ広場だよ',
  'urouro.smallStageDropsPaused': '広場が小さい間はアイテムは落ちてこないよ',
  'urouro.coinEvent.name': 'ウーロコインシャワー',
  'urouro.coinEvent.count': '{count}まい',
  'urouro.coinEvent.count.one': '{count}まい',
  'urouro.coinEvent.hint': 'アンカー⚓をタップ！',
  'urouro.coinEvent.anchor': 'アンカーへ移動',
  'urouro.coinEvent.result': '{count}まい拾ったよ！',
  'urouro.coinEvent.resultWithTotal': '{count}/{total}まい拾ったよ！',
  'urouro.coinEvent.resultZeroWithTotal': '0/{total}まい…次に期待！',
  'urouro.coinEvent.resultZero': '今回は拾えなかった…次に期待！',
  'urouro.coinEvent.periodTotal': '今月 {count}まい',
  'urouro.coinEvent.uroReward': '+{count}ウーロ',
  'urouro.coinEvent.monthTotal': 'シャワー 今月 {count}まい',
  'urouro.coinPractice.name': 'コイン練習（今日）',
  'urouro.coinPractice.best': '今日の練習ベスト {count}まい',
  'urouro.coinPractice.bestUpdate': '今日の練習ベスト更新！ {count}まい',
  'urouro.coinPractice.bestBubble': 'ベスト更新！ {count}まい'
};

// 実績帳。hidden は達成するまで存在が見えない
// revealAfter は前段の実績を達成するまで一覧に出ない段階公開
// （自分がその実績自体を達成済みなら必ず出る）
// 並び順: チュートリアル的なもの（広場の機能を一通り触る）から難しいものへ。
// 条件秘密は後ろ、hidden は最後。local は進捗が端末ローカル寄りのもので
// 色味を変える（並びとは独立に、行の色で区別する）
const UROURO_ACHIEVEMENTS = [
  // チュートリアル: まず広場の機能を触ってみる
  { id: 'sign-read', local: true },
  { id: 'history-open', local: true },
  { id: 'notif-open', local: true },
  { id: 'plaza-post', local: true },
  { id: 'plaza-react', local: true },
  { id: 'jukebox-request', local: true },
  { id: 'easy-compose', local: true },
  { id: 'channel-post', local: true },
  { id: 'badge-hand', local: true },
  { id: 'omochat-hug', local: true },
  { id: 'omochat-fish', local: true },
  // 広場で遊ぶ
  { id: 'first-pickup' },
  { id: 'firework', local: true },
  { id: 'bonfire', local: true },
  { id: 'wave-chain', local: true },
  { id: 'coin-first' },
  // 季節もの: 正月におみくじを引く（毎年戻る）
  { id: 'hatsumode' },
  // 続けると届く
  { id: 'companion' },
  { id: 'bump-10', local: true },
  { id: 'shooting-star', local: true },
  { id: 'zukan-10' },
  { id: 'pickups-50' },
  { id: 'reacts-50', local: true },
  { id: 'stars-10', local: true },
  { id: 'festive-10', local: true },
  { id: 'coin-month-100' },
  { id: 'practice-perfect' },
  { id: 'practice-streak-3' },
  { id: 'anchor-50' },
  { id: 'spent-100' },
  { id: 'spent-500', revealAfter: 'spent-100' },
  { id: 'spent-1000', revealAfter: 'spent-500' },
  // うろずもう
  { id: 'sumo-debut' },
  { id: 'sumo-first-win' },
  { id: 'sumo-makuuchi' },
  { id: 'sumo-yokozuna-challenge' },
  { id: 'sumo-yokozuna-win' },
  { id: 'sumo-intruder' },
  { id: 'sumo-champion' },
  // 条件秘密
  { id: 'rain-shelter', local: true },
  { id: 'dance-circle', local: true },
  { id: 'drop-boost', local: true },
  // 隠し
  { id: 'uro-100', hidden: true },
  { id: 'uro-500', hidden: true },
  { id: 'uro-1000', hidden: true },
  { id: 'crown', hidden: true },
  { id: 'sumo-kimarite', hidden: true }
];

// 案内看板の書き手（べたみゅ）。署名タップでプロフィールを開く
const UROURO_SIGN_AUTHOR_PUBKEY = '0eb777d46da351158384c48aa16ac430f2cda208b0a2b13629de47b66fff8a11';
// うろうろ関連バッジの発行者（べったん）。他人の urouro- バッジは棚に並べない
const UROURO_BADGE_ISSUER_PUBKEY = '21ac29561b5de90cdc21995fc0707525cd78c8a52d87721ab681d3d609d1e2df';
// うろくじ母集団と当選番号正本の取得に含める共通リレー
// （個人設定の読み取りリレーだけで0件になるのを防ぐ。
// 既定4件と同順に揃えるため defaultRelays から引く。
// relay.primal.net は集計側が正本を公開する先の一つ）
const LOTTERY_COMMON_RELAYS = defaultRelays.map(relay => relay.url);
// 装備データのまとめ公開の間隔。見送り時の再試行も同じ間隔で回す
const EQUIPMENT_PUBLISH_BATCH_MS = 60_000;
// 広場の履歴オーバーレイの高さ（上端ドラッグで変更、端末ローカルに保存）。
// 下端はアクション／投稿ボタンに被らない 74px 固定、上端はアイコン行
// （top:8px + 44px）と曲名表示（top:52px、2行まで）・残高行に
// 被らないよう 96px の余裕を残す。最小は数行分。

// お店ページ構成（種類毎のページ割: 消費アイテム／顔枠。個数で区切らない）。
// 上位アイテム（クラッカー・花火・焚き火の上位）は consumables の次のページに
// 3枠固定で置き、さらに上位もページを足していく。未実装の上位ページは
// items が空のまま置いても表示されない（空ページは出さない）。
// 顔枠は上位ページの後のページ。
const UROURO_SHOP_PAGES = [
  { id: 'consumables', items: ['cracker', 'firework', 'bonfire'] },
  // { id: 'consumables-2', items: [] }, // 上位アイテム実装時にここへ3枠
  { id: 'face-frames', items: ['faceFrameHeart', 'faceFrameStar', 'faceFrameCircle'] }
];
// 新着アイテム。ページを見るまで New! を出し、見たら localStorage に既読を残す。
// 新しいお店アイテムを足したらここにも id を足す。
const UROURO_SHOP_NEW_ITEM_IDS = ['faceFrameCircle', 'faceFrameStar', 'faceFrameHeart'];
const UROURO_SHOP_SEEN_KEY = 'urouro-shop-seen-new';
const UROURO_ZUKAN_SORT_KEY = 'urouro-zukan-sort';
const UROURO_SUMO_BGM_KEY = 'urouro-sumo-bgm';
const UROURO_ACH_SORT_KEY = 'urouro-ach-sort';

const UROURO_HISTORY_HEIGHT_KEY = 'urouro-history-height';
const UROURO_HISTORY_MIN_HEIGHT = 96;
const UROURO_HISTORY_BOTTOM = 74;
const UROURO_HISTORY_TOP_RESERVE = 96;

// 遊び方カウンタ: アクション→人気カウンタの対応（回数だけ。相手は含まない）
const ACTION_COUNTER_KEYS = {
  jump: 'jumps',
  wave: 'waves',
  run: 'runs',
  dance: 'dances',
  clap: 'claps',
  snowball: 'snowballThrows',
  highfive: 'highTouches',
  omikuji: 'omikujiDraws',
  anchor: 'anchorDashes'
};
// 空フェーズ別カウンタに数える行動（投稿・リアクションは別経路で数える）
const PHASE_COUNTED_ACTIONS = new Set([
  'jump', 'wave', 'run', 'dance', 'clap', 'snowball', 'highfive',
  'firework', 'bonfire', 'cracker', 'omikuji', 'anchor'
]);
const SKY_COUNTER_KEYS = {
  dawn: 'actionsDawn',
  day: 'actionsDay',
  dusk: 'actionsDusk',
  night: 'actionsNight'
};
const PANEL_COUNTER_KEYS = {
  items: 'itemsOpens',
  zukan: 'catalogOpens',
  badges: 'badgesOpens',
  achievements: 'achievementsOpens'
};
// 来訪の端末振り分け境界（アバター人数上限と同じ幅判定に合わせる）
const VISIT_MOBILE_MAX_WIDTH = 520;

// アクションメニューは機能カテゴリで色分けする（動き=空色/交流=ピンク/持ち物・記録=金色）
const UROURO_ACTION_BUTTONS = [
  { action: 'jump', labelKey: 'urouro.action.jump', category: 'move' },
  { action: 'run', labelKey: 'urouro.action.run', category: 'move' },
  { action: 'wave', labelKey: 'urouro.action.wave', category: 'social' },
  { action: 'clap', labelKey: 'urouro.action.clap', category: 'social' },
  { action: 'dance', labelKey: 'urouro.action.dance', category: 'social' },
  { action: 'snowball', labelKey: 'urouro.action.snowball', category: 'social' },
  { action: 'omikuji', labelKey: 'urouro.action.omikuji', category: 'social' }
];

// ゲームメニューは左下「ゲーム」ボタンから上に開く（今後のミニゲーム追加先）
const UROURO_GAME_BUTTONS = [
  { game: 'sumo', labelKey: 'urouro.game.sumo', category: 'arcade' },
  { game: 'coinPractice', labelKey: 'urouro.game.coinPractice', category: 'practice' }
];

// アクションメニューのホイール式回転。スクロールバーの代わりに、
// 表示窓（最大10件）の中で順序が循環する。将来の子メニューでも同じ
// 仕組みを使えるよう、回転の計算はメニュー単位の純粋関数に切り出す。
const ACTION_WHEEL_MAX_VISIBLE = 10;
const ACTION_WHEEL_MIN_VISIBLE = 2;
const ACTION_WHEEL_ITEM_STEP_PX = 52; // ボタン44px + gap 8px
const ACTION_WHEEL_BOTTOM_RESERVE_PX = 76; // アクションボタン行の分
const ACTION_WHEEL_PEEK_RESERVE_PX = 30; // ピーク表示（22px + gap 8px）の分
const ACTION_WHEEL_WHEEL_STEP = 40; // マウスホイール deltaY の蓄積量（1件分）
const ACTION_WHEEL_DRAG_STEP_PX = 36; // スワイプのドラッグ量（1件分）
const ACTION_WHEEL_TICK_MIN_MS = 40; // カチカチ音の最小間隔

/** ステージ高さから表示窓の件数を決める（縦が狭い画面では減らす） */
export function actionWheelVisibleCount(stageHeight, total) {
  const count = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
  if (count === 0) return 0;
  if (!Number.isFinite(stageHeight) || stageHeight <= 0) {
    return Math.min(ACTION_WHEEL_MAX_VISIBLE, count);
  }
  const available = stageHeight - ACTION_WHEEL_BOTTOM_RESERVE_PX;
  const fit = Math.floor((available + 8) / ACTION_WHEEL_ITEM_STEP_PX);
  let visible = Math.max(ACTION_WHEEL_MIN_VISIBLE, Math.min(ACTION_WHEEL_MAX_VISIBLE, fit, count));
  if (count > visible) {
    // 窓の裏にまだある時は、上端のピーク表示の分だけ窓を詰めて
    // メニューがステージの上へはみ出さないようにする
    const fitWithPeek = Math.floor((available + 8 - ACTION_WHEEL_PEEK_RESERVE_PX) / ACTION_WHEEL_ITEM_STEP_PX);
    visible = Math.max(ACTION_WHEEL_MIN_VISIBLE, Math.min(ACTION_WHEEL_MAX_VISIBLE, fitWithPeek, count));
  }
  return visible;
}

/**
 * 窓の上端に覗かせるピーク（窓の直前にあるアイテム）の添字。
 * ピークは上端だけに出す（メニューが上へ伸びる向きに合わせる）。
 * 全件が窓に収まる時は -1（ピークなし）。
 */
export function actionWheelPeekTopIndex(total, start, visible) {
  const count = Number.isFinite(total) ? Math.floor(total) : 0;
  if (count <= 0) return -1;
  const shown = Math.max(0, Math.min(count, Math.floor(visible) || 0));
  if (shown >= count) return -1;
  const head = actionWheelRotateStart(start, 0, count);
  return (head - 1 + count) % count;
}

/** 回転後の開始位置（循環） */
export function actionWheelRotateStart(start, steps, total) {
  const count = Number.isFinite(total) ? Math.floor(total) : 0;
  if (count <= 0) return 0;
  const from = Number.isFinite(start) ? Math.floor(start) : 0;
  const move = Number.isFinite(steps) ? Math.trunc(steps) : 0;
  return (((from + move) % count) + count) % count;
}

/** 表示窓に入るアイテムの添字を、表示順に返す */
export function actionWheelOrder(total, start, visible) {
  const count = Number.isFinite(total) ? Math.floor(total) : 0;
  if (count <= 0) return [];
  const shown = Math.max(0, Math.min(count, Math.floor(visible) || 0));
  const head = actionWheelRotateStart(start, 0, count);
  const order = [];
  for (let i = 0; i < shown; i++) order.push((head + i) % count);
  return order;
}

/** ホイール／スワイプの蓄積量から回転ステップ数を切り出す */
export function actionWheelAccumulate(acc, delta, step) {
  const size = Number.isFinite(step) && step > 0 ? step : ACTION_WHEEL_WHEEL_STEP;
  let rest = (Number.isFinite(acc) ? acc : 0) + (Number.isFinite(delta) ? delta : 0);
  const steps = Math.trunc(rest / size);
  rest -= steps * size;
  return { steps, acc: rest };
}

/**
 * 看板お知らせ本文の季節行を差し替える。{seasonLine} の行を開催中の
 * 季節イベントの1行に置き換え、開催中が無ければその行ごと消す。
 * 休眠出荷でも 12/25→26 の境界で自動で切り替わる。
 */
export function buildSignNewsBody(base, seasonLine) {
  return String(base || '')
    .split('\n')
    .map(line => (line === '{seasonLine}' ? String(seasonLine || '') : line))
    .filter(line => line !== '')
    .join('\n');
}

function tr(key, params) {
  // 英語の単複: count が 1 のときは <key>.one があればそちらを使う
  if (params && params.count === 1) {
    const oneKey = `${key}.one`;
    const oneVal = t(oneKey, params);
    if (oneVal && oneVal !== oneKey) return oneVal;
    if (FALLBACK_TEXT[oneKey]) key = oneKey;
  }
  const val = t(key, params);
  if (val && val !== key) return val;
  let fallback = FALLBACK_TEXT[key] || key;
  if (params && typeof params === 'object') {
    for (const k of Object.keys(params)) {
      fallback = fallback.split(`{${k}}`).join(String(params[k]));
    }
  }
  return fallback;
}

function getCurrentPubkey(state) {
  try {
    const pk = (state && state.pubkey) || (typeof localStorage !== 'undefined' ? localStorage.getItem('pubkey') : '');
    return pk ? String(pk).trim().toLowerCase() : '';
  } catch (_e) {
    return '';
  }
}

function createPlazaIcon(src) {
  const icon = document.createElement('span');
  icon.className = 'urouro-btn-icon';
  icon.dataset.icon = src;
  icon.setAttribute('aria-hidden', 'true');
  const mask = `url("${src}")`;
  icon.style.webkitMaskImage = mask;
  icon.style.maskImage = mask;
  return icon;
}

// パネル右上の閉じる×（もちもの・うろずもうと同じ丸ボタン）
function createPanelCloseButton(className, onClose) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  btn.textContent = '×';
  btn.setAttribute('aria-label', tr('close'));
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    onClose();
  });
  return btn;
}

function setPlazaIcon(btn, src) {
  if (!btn) return;
  let icon = btn.querySelector('.urouro-btn-icon');
  if (!icon) {
    icon = createPlazaIcon(src);
    btn.replaceChildren(icon);
  } else if (icon.dataset.icon !== src) {
    icon.dataset.icon = src;
    const mask = `url("${src}")`;
    icon.style.webkitMaskImage = mask;
    icon.style.maskImage = mask;
  }
}

class UrouroController {
  constructor() {
    this.container = null;
    this.state = null;
    this.settingsManager = null;

    this.shellEl = null;
    this.stageEl = null;
    this.smallStageNoteEl = null;
    this.emptyHintEl = null;
    this.emptyTextEl = null;
    this.emptySwitchBtn = null;
    this.statusTextEl = null;
    this.homeBtn = null;
    this.globalBtn = null;
    this.composeBtn = null;
    this.fullscreenBtn = null;
    this.gameWrap = null;
    this.gameBtn = null;
    this.gameMenu = null;
    this.gameButtons = null;

    this.engine = null;
    this.renderer = null;

    this.active = false;
    this.isFullscreen = false;
    this.source = 'global';
    this.userChoseSource = false;

    this._unsub = null;
    this._unsubs = [];
    this._poolRetryTimer = null;
    this._poolRetryCount = 0;
    this._rafId = null;
    this._lastFrameTs = 0;
    this._rafTicked = false;
    this._pendingIncomingSync = false;
    this._pendingProfilesRefresh = false;
    this._resizeObserver = null;
    this._boundListeners = false;
    this._profileFetchInFlight = new Set();
    this._lastStatusCount = -1;
    this._lastEmptyState = null;
    // 広場の空気音の間引き状態（種類ごとの最終再生時刻と、人別クールダウン）
    this._lastSoundAt = {
      urouroBubble: 0, urouroArrive: 0, urouroGrow: 0, urouroReact: 0,
      urouroJump: 0, urouroWave: 0, urouroHighfive: 0, urouroClap: 0,
      urouroCracker: 0, urouroFireworks: 0, urouroBonfire: 0, urouroBounce: 0, urouroSnowball: 0
    };
    this._lastPersonSoundAt = new Map();
    this._lastBackfillAt = 0;
    // 装備ドロップ: 自分の所持・装備（ローカル保存）と、他人の装備キャッシュ
    this._equipment = { equipped: {}, owned: [], uro: { earned: 0, spent: 0 }, achievements: [], counters: {}, coinEvents: { results: {} }, coinPractice: {}, plazaPostReward: {}, investment: {}, lottery: { months: {} }, visitDays: [], weekdayMedal: { cycles: 0, since: '2027-01-04' }, investmentMonthly: {}, lotteryCumulative: { months: {} }, faceFrame: { owned: [], current: 'square' }, updatedAt: 0 };
    // おかえりブースト: 入場時に一度だけ判定し、セッション内フラグに固定する
    this._returnBoostUntil = 0;
    this._returnBoostJudgedFor = '';
    this._returnBoostEntryAt = 0;
    this._returnBoostTimer = null;
    this.returnBoostEl = null;
    // 広場投稿ボーナスなどの小さな報酬表示
    this.rewardToastEl = null;
    this._rewardToastTimer = null;
    this._equipmentPubkey = '';
    this._dropLeader = null;
    this._equipmentCache = new Map();
    this._urouroBadges = null; // { pubkey, badges: [{d,name,image}], fetchedAt }
    this._urouroBadgesInFlight = false;
    this._equipmentFetchInFlight = new Set();
    this._lastEquipmentFetchAt = 0;
    this._disposed = false;
    this._equipmentPublishTimer = null;
    this._equipmentBatchTimer = null;
    this._equipmentPublishDirty = false;
    this._ownEquipmentSyncPromise = null;
    this._achievements = null;
    this._achievementsPubkey = '';
    // ジュークボックス（曲は1曲ずつ、キュー最大3、履歴・保存はローカルのみ）
    this._jukeboxState = null; // { mode, history, saved }（localStorage から遅延読込）
    this._jukeboxQueue = [];
    this._jukeboxCurrent = null;
    this._jukeboxAdvanceTimer = null;
    this._jukeboxFadeTimer = null;
    this._jukeboxLastRemoteAt = new Map();
    // うろずもうBGM中はジュークボックスを一時停止し、閉じたら戻す
    this._sumoBgmOn = false;
    this._sumoBgmKey = null;
    this._sumoBgmTrackId = null;
    // BGMオフボタン（端末に保存。オフの間はジュークボックスがそのまま鳴る）
    this._sumoBgmMuted = false;
    try { this._sumoBgmMuted = localStorage.getItem(UROURO_SUMO_BGM_KEY) === 'off'; } catch (_e) { }
    this._jukeboxSuspendedBySumo = null;
    this._jukeboxError = '';
    this._jukeboxInputValue = '';
    this._jukeboxTab = null;
    this.bagBtnEl = null;
    // 通知パネル（mentions フィードの流用。新規常時購読は張らない）
    this.notifBtnEl = null;
    this.notifBadgeEl = null;
    this.notifPanelEl = null;
    this.notifTitleEl = null;
    this.notifListEl = null;
    this._notifPanelTopId = '';
    this._notifRenderedKey = null;
    this._lastNotifCheckAt = 0;
    this._notifHistLoading = false;
    this._notifHistToken = 0;
    this._notifHistTimer = null;
    this._notifHistSuppressing = false;
    this._notifHistLoadedRendered = null;
    // バッジは「うろうろ入場時に手元にあった未読＋入場後に受信した分」
    // だけを数える。通知タブや取得ボタンで後から入る履歴分は数えない。
    this._notifEntryAt = 0;
    this._notifEntryIds = null;
    this._notifEntryPk = '';
    this._notifEntryDeferred = false;
    this._liveSubKeys = [];
    // 広場の履歴（入場後に広場で表示した kind:1 を端末ローカルに蓄積。
    // 新規購読・履歴取得はしない。タブを離れても保持する）
    this.historyBtnEl = null;
    this.historyPanelEl = null;
    this.historyListEl = null;
    this.historyHandleEl = null;
    this._historyHeight = null; // ドラッグで決めた高さ(px)。未設定なら下半分
    this._historyDrag = null;
    this._plazaHistory = [];
    this._plazaHistoryIds = new Set();
    // 吹き出し自動読み上げ（既定オフ。Web Speech API 対応環境だけボタンを出す）
    const speechSettings = loadSpeechSettings();
    this.speechBtnEl = null;
    this.speechPanelEl = null;
    this.speechPanelTitleEl = null;
    this.speechVolumeLabelEl = null;
    this.speechVolumeInputEl = null;
    this.speechVolumeValueEl = null;
    this.speechRateLabelEl = null;
    this.speechRateInputEl = null;
    this.speechRateValueEl = null;
    this.speechVoiceFieldEl = null;
    this.speechVoiceLabelEl = null;
    this.speechVoiceSelectEl = null;
    this._speechVoiceSig = '';
    this.speechPreviewBtnEl = null;
    this.speechResetBtnEl = null;
    this._speechLongPressTimer = null;
    this._speech = new UrouroSpeechReader({
      volume: speechSettings.volume,
      rate: speechSettings.rate,
      voices: speechSettings.voices,
      onStateChange: () => this._syncSpeechUi()
    });

    this._onResize = () => this._measureStage();
    this._onKeyDown = (e) => {
      const key = e.key;
      const isPlainShortcut = this.active && !e.isComposing && !e.ctrlKey && !e.metaKey && !e.altKey;
      // C/N: 投稿窓トグル、H: 履歴オーバーレイトグル、Z: アクションメニュートグル、G: ゲームメニュートグル
      if (isPlainShortcut && (key === 'c' || key === 'C' || key === 'n' || key === 'N'
        || key === 'h' || key === 'H' || key === 'z' || key === 'Z'
        || key === 'g' || key === 'G')) {
        const tag = document.activeElement ? document.activeElement.tagName : '';
        const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
          || (document.activeElement && document.activeElement.isContentEditable);
        if (!typing && !document.querySelector('.modal:not([hidden])')) {
          if ((key === 'c' || key === 'C' || key === 'n' || key === 'N')
            && !(this.composeBtn && this.composeBtn.hidden)) {
            e.preventDefault();
            e.stopPropagation();
            if (isUrouroComposerOpen()) {
              closeComposerForUrouro();
            } else {
              openComposerForUrouro(this.state || getAppState(), { focus: true });
            }
            return;
          }
          if (!isUrouroComposerOpen()) {
            if (key === 'h' || key === 'H') {
              e.preventDefault();
              e.stopPropagation();
              this._toggleHistoryPanel();
              return;
            }
            if ((key === 'z' || key === 'Z')
              && this.actionMenu && !(this.actionWrap && this.actionWrap.hidden)) {
              e.preventDefault();
              e.stopPropagation();
              if (this.actionMenu.hidden) this._openActionMenu();
              else this._closeActionMenu();
              return;
            }
            if ((key === 'g' || key === 'G')
              && this.gameMenu && !(this.gameWrap && this.gameWrap.hidden)) {
              e.preventDefault();
              e.stopPropagation();
              if (this.gameMenu.hidden) this._openGameMenu();
              else this._closeGameMenu();
              return;
            }
          }
        }
      }
      // アクションメニューが開いている間は上下キーでもホイールを回せる
      if (this.active && (key === 'ArrowUp' || key === 'ArrowDown')
        && this.actionMenu && !this.actionMenu.hidden && !e.isComposing
        && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = document.activeElement ? document.activeElement.tagName : '';
        const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
          || (document.activeElement && document.activeElement.isContentEditable);
        if (!typing && !document.querySelector('.modal:not([hidden])') && !isUrouroComposerOpen()) {
          e.preventDefault();
          e.stopPropagation();
          this._rotateActionWheel(key === 'ArrowDown' ? 1 : -1);
          return;
        }
      }
      if (e.key !== 'Escape') return;
      try {
        if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
          if (document.querySelector('.modal:not([hidden])')) return;
        }
      } catch (_e) { }
      // 投稿窓が開いていたらEscで閉じる（フォーカス中でも。IME変換中は変換キャンセル優先）
      if (this.active && isUrouroComposerOpen() && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        closeComposerForUrouro();
        const ni = document.getElementById('noteInput');
        if (ni && document.activeElement === ni) ni.blur();
        return;
      }
      if (this.active && this._cancelPlazaTransientUi({ includeHistory: true })) {
        return;
      }
      if (this.isFullscreen) {
        this.setFullscreen(false);
      }
    };
    this._onVisibilityChange = () => {
      if (!this.active) return;
      if (typeof document !== 'undefined' && document.hidden) {
        this._hiddenAt = Date.now();
        this._flushEquipmentPublish();
        if (this.engine) this.engine.setBackgroundMode(true);
        // 見えていない窓はドロップ担当を譲る（見えている別窓が引き継げるように）
        this._syncDropLeader();
        this._stopLoop();
        if (this._speech) this._speech.clearQueue();
      } else {
        if (this.engine) this.engine.setBackgroundMode(false);
        this._syncDropLeader();
        this._lastFrameTs = 0;
        this._rafTicked = false;
        this._startLoop();
        // 離れている間の投稿は購読で拾えないので、しばらく離れていたら
        // 再購読＋直近90秒バックフィルで広場を復元する（他タブの復帰再購読と同趣旨）
        const hiddenFor = this._hiddenAt ? Date.now() - this._hiddenAt : 0;
        this._hiddenAt = 0;
        if (hiddenFor >= 10_000) {
          this._resubscribe({ backfill: true });
        }
      }
    };
    this._onPageHide = () => {
      this._sumoOnLeavePlaza({ isUnload: true });
    };
    this._onStorageSync = (e) => {
      // 同じブラウザの別窓で装備・実績が変わったら即時に取り込む。
      // storage イベントは書き込んだ窓自身には届かないので、自分の保存では発火しない
      if (this._disposed) return;
      const pk = this._equipmentPubkey;
      if (!pk || !e || !e.key || !e.newValue) return;
      if (e.key === urouroEquipmentStorageKey(pk)) {
        let incoming = null;
        try { incoming = JSON.parse(e.newValue); } catch (_err) { }
        if (!incoming || typeof incoming !== 'object') return;
        const medalCyclesBefore = sanitizeWeekdayMedal(this._equipment.weekdayMedal).cycles;
        const merged = mergeEquipmentState(
          this._equipment, incoming,
          this._equipment.updatedAt || 0, Number(incoming.updatedAt) || 0
        );
        const next = {
          equipped: merged.equipped,
          owned: merged.owned,
          uro: merged.uro,
          achievements: merged.achievements,
          counters: merged.counters,
          coinEvents: merged.coinEvents,
          coinPractice: merged.coinPractice,
          plazaPostReward: merged.plazaPostReward,
          investment: merged.investment,
          lottery: merged.lottery,
          visitDays: merged.visitDays,
          weekdayMedal: merged.weekdayMedal,
          investmentMonthly: merged.investmentMonthly,
          lotteryCumulative: merged.lotteryCumulative,
          faceFrame: merged.faceFrame,
          updatedAt: merged.updatedAt
        };
        if (JSON.stringify(next) === JSON.stringify(this._equipment)) return;
        this._equipment = next;
        this._applyOwnEquipment();
        if (merged.weekdayMedal.cycles > medalCyclesBefore) this._showWeekdayMedalToast();
        // 統合結果が相手の保存分より進んでいる時だけ書き戻して公開する（無限往復を防ぐ）
        if (merged.differsFromRemote) {
          this._saveOwnEquipment();
          this._scheduleEquipmentPublish();
        }
      } else if (e.key === urouroAchievementsStorageKey(pk)) {
        if (!this._achievements || this._achievementsPubkey !== pk) return;
        let incoming = null;
        try { incoming = JSON.parse(e.newValue); } catch (_err) { }
        if (!incoming || typeof incoming !== 'object') return;
        const unlocked = { ...this._achievements.unlocked };
        for (const [id, at] of Object.entries(incoming.unlocked || {})) {
          if (!(id in unlocked)) unlocked[id] = at;
        }
        const bumps = { ...this._achievements.bumps };
        for (const [bpk, cnt] of Object.entries(incoming.bumps || {})) {
          bumps[bpk] = Math.max(Number(bumps[bpk]) || 0, Number(cnt) || 0);
        }
        const counters = mergeCounters(this._achievements.counters, incoming.counters);
        const next = { unlocked, bumps, counters };
        if (JSON.stringify(next) === JSON.stringify(this._achievements)) return;
        this._achievements = next;
        this._syncCountersFromAchievements();
        this._applyOwnEquipment();
      }
    };
    this._onFeedsRestarted = () => {
      // フィード再起動の unsubscribeAll でうろうろの購読も解除されるため張り直す
      if (!this.active) return;
      this._resubscribe({ backfill: true });
    };
    this._onFollowsUpdated = () => {
      if (!this.active) return;
      this._syncToolbarState();
      if (this.source === 'home') {
        this._resubscribe({ backfill: true });
      }
    };
    this._onShowPetnamesUpdated = () => {
      if (this.engine && this.renderer) {
        for (const pk of this.engine.avatars.keys()) {
          this.renderer.updateAvatarProfile(pk, this._resolveProfile(pk));
        }
      }
      if (this._jukeboxCurrent || this._jukeboxQueue.length > 0) this._syncJukeboxUi();
    };
    this._onEventPublished = (e) => {
      const ev = e && e.detail ? e.detail.event : null;
      if (!ev) return;
      // うろうろチャンネルへの投稿・リアクションは広場を開いていない間も数える
      // （解除のお知らせは次に広場へ来たときに出る）。
      // リアクション（kind 7）は対象がチャンネル投稿かどうかをここでは
      // 判定できないが、カウンタの取り込み自体は max 統合で無害なので
      // 種別を問わず取り込む（記録は発行フック側で済んでいる）
      const isUrouroChannelPost = ev.kind === 42 && Array.isArray(ev.tags)
        && ev.tags.some(tag => tag[0] === 'e' && tag[1] === UROURO_CHANNEL_ID);
      if (isUrouroChannelPost || ev.kind === 7) {
        // 加算は発行フック側で済んでいる。実績帳が読み込み済みのときだけ
        // 保存済みカウンタを取り込む（未読み込みなら次に広場へ来たとき読まれる。
        // ここで読み込むと、離れている間に解除まで進んでしまう）
        if (this._achievements && this._achievementsPubkey) {
          const ach = this._achievements;
          try {
            const raw = localStorage.getItem(urouroAchievementsStorageKey(this._achievementsPubkey));
            const stored = raw ? JSON.parse(raw) : null;
            if (stored && stored.counters) {
              ach.counters = mergeCounters(ach.counters, stored.counters);
            }
          } catch (_err) { }
          this._saveAchievements();
          if (this.active) this._checkAchievements();
        }
      }
      if (!this.active || !this.engine) return;
      const copy = { ...ev, __localPublished: true };
      if (this._handleEngineEvent(copy, Date.now())) {
        this._requestProfilesForAvatars();
        this._syncUiAfterStep();
      }
    };
    this._onGlobalRelayUpdated = () => {
      if (!this.shellEl) return;
      this._updateGlobalButtonLabel();
      if (this.active && this.source === 'global') {
        this._keepStageAndResubscribe();
      }
    };
    this._onSoftReloadDone = () => {
      this.state = getAppState() || this.state;
      this.settingsManager = getSettingsManager() || this.settingsManager;
      if (!this.shellEl) return;
      this._syncToolbarState();
      if (this.active) {
        this._resetStageAndResubscribe();
      }
    };
    this._onPlazaPublished = (e) => {
      if (!this.active) return;
      const ach = this._ensureAchievements();
      if (ach) {
        ach.counters.plazaPosts = (ach.counters.plazaPosts || 0) + 1;
        this._saveAchievements();
      }
      // 返信かどうかだけを数える（誰への返信かは含めない）
      if (e && e.detail && e.detail.reply) this._bumpCounter('plazaReplies');
      this._recordVisitToday();
      this._countScopeActivity();
      this._countPlayActivity();
      this._grantPlazaPostReward();
      this._performAction('post');
      this._checkAchievements();
    };
    this._onComposerStateChanged = () => {
      if (!this.shellEl) return;
      this._syncComposeButtonState();
    };
    this._onI18nUpdated = () => {
      this._refreshTranslations();
    };
  }

  init(container, state, settingsManager) {
    if (!container) return;
    this.container = container;
    this.state = state || getAppState();
    this.settingsManager = settingsManager || getSettingsManager();

    const loggedIn = !!getCurrentPubkey(this.state);
    if (!this.userChoseSource) {
      // ホーム/リレーの選択状態を記憶する
      let saved = '';
      try { saved = localStorage.getItem('urouro-source') || ''; } catch (_e) { }
      if (saved === 'home' || saved === 'global') {
        this._savedSource = saved;
        this.userChoseSource = true;
        this.source = (saved === 'home' && !loggedIn) ? 'global' : saved;
      } else {
        this.source = loggedIn ? 'home' : 'global';
      }
    }

    if (!this.shellEl || !container.contains(this.shellEl)) {
      this._buildDom(container);
    }

    if (!this.engine) {
      this.engine = new UrouroEngine({
        width: 800,
        height: 520,
        onSound: (kind, pk, detail) => this._playUrouroSound(kind, pk, detail),
        onPickup: (itemId, drop) => this._onPickup(itemId, drop),
        onDropSpawn: () => this._bumpCounter('dropsSeen'),
        onBump: (pk) => this._onBump(pk),
        onDanceSpread: (pk, count) => this._onDanceSpread(pk, count),
        onWaveChain: (pks) => this._onWaveChain(pks),
        onRemoteAchievement: (pk, id) => this._onRemoteAchievement(pk, id),
        onRemoteJukebox: (pk, naddr) => this._onRemoteJukebox(pk, naddr),
        onRemoteSumo: (pk, signal, target) => this._onRemoteSumo(pk, signal, target),
        onCoinEventStart: (state) => this._onCoinEventStart(state),
        onCoinEventEnd: (result) => this._onCoinEventEnd(result),
        onCoinPickup: (tally, pos) => this._onCoinPickup(tally, pos)
      });
    }
    if (!this.renderer || this.renderer.stageEl !== this.stageEl) {
      if (this.renderer) this.renderer.destroy();
      this.renderer = new UrouroRenderer(this.stageEl, {
        resolveProfile: (pk) => this._resolveProfile(pk),
        resolveBadgeImage: (ref) => this._resolveBadgeImage(ref),
        onOpenEvent: (ev) => this._openEvent(ev),
        onOpenProfile: (pk) => this._openProfile(pk),
        onAvatarTap: (pk) => this._onAvatarTap(pk),
        onCoinAnchorTap: (anchorId) => this._onCoinAnchorTap(anchorId)
      });
    }

    this._bindGlobalListeners();
    this._syncToolbarState();
    this._refreshTranslations();
    this._measureStage();
    this._updateSky();
    this._ensureOwnEquipment();
  }

  _updateSky() {
    const sky = computeSky(new Date());
    if (this.renderer) {
      this.renderer.setSky(sky);
    }
    if (this.engine) {
      const coinBoost = hasPendingActivityCoin(this._equipmentPubkey);
      this.engine.setDropContext({
        ...sky,
        date: Date.now(),
        activityBoost: hasLocalActivity(this._equipmentPubkey),
        returnBoost: this._returnBoostActive() ? RETURN_BOOST_MULTIPLIER : 1,
        coinBoost,
        coinChance: coinBoost ? 0.9 : 0.18,
        // 年末宝くじ: 対象期間中で今日まだ拾っていないときだけ落ちる
        lotteryChance: this._lotteryDropChance()
      });
    }
    this._syncReturnBoostUi();
    if (this.plazaBalanceEl) {
      this.plazaBalanceEl.classList.toggle(
        'is-boosted',
        !!this._equipmentPubkey && hasLocalActivity(this._equipmentPubkey)
      );
    }
    this._updateSnowballButton();
    this._updateOmikujiButton();
    this._updateSeasonalDecoration();
    // 看板を開いたまま日付境界をまたいでも季節行が切り替わるように
    if (this.signPanelEl && !this.signPanelEl.hidden) this._renderSignPanel();
    if (this._equipmentPubkey) {
      const ach = this._ensureAchievements();
      // 雨・雪の日に傘をさして広場にいる
      if (ach && sky.falling && (sky.season === 'rain' || sky.season === 'snow')
        && this._equipment.equipped.hand === 'umbrella') {
        ach.counters.rainShelter = 1;
        this._saveAchievements();
      }
      this._checkAchievements();
    }
  }

  /** 流れ星の予定を立てる（時刻から決定的に決まるので、同じ空を見てる人には同じ星が流れる） */
  _scheduleShootingStar() {
    if (this._shootingStarTimer) return;
    const next = computeNextShootingStar(new Date());
    if (!next) return;
    const delay = Math.max(0, next.getTime() - Date.now());
    this._shootingStarTimer = setTimeout(() => {
      this._shootingStarTimer = null;
      this._onShootingStar();
      if (this.active) this._scheduleShootingStar();
    }, delay);
  }

  _clearShootingStarTimer() {
    if (this._shootingStarTimer) {
      clearTimeout(this._shootingStarTimer);
      this._shootingStarTimer = null;
    }
  }

  _onShootingStar() {
    if (!this.active) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const sky = computeSky(new Date());
    if (sky.sky !== 'night' || sky.falling) return;
    if (this.renderer) this.renderer.showShootingStar();
    // 見ていた人には1ウーロと実績。閲覧専用・未ログインは演出だけ
    if (!this._equipmentPubkey || this._isReadOnly()) return;
    this._ensureOwnEquipment();
    this._gainUro(1);
    const ach = this._ensureAchievements();
    if (ach) {
      ach.counters.shootingStars = (ach.counters.shootingStars || 0) + 1;
      this._saveAchievements();
    }
    const self = this.engine ? this.engine.avatars.get(this._equipmentPubkey) : null;
    if (this.renderer) {
      const x = self ? self.x : (this.engine ? this.engine.width / 2 : 200);
      const y = self ? self.y : 220;
      this.renderer.showPickup(x, y, '🌠', tr('urouro.uroGain', { amount: 1 }));
    }
    try {
      playFamicomSfx('urouroArrive', { volumeScale: 0.45 });
    } catch (_e) { }
    this._checkAchievements();
    this._syncUiAfterStep();
  }

  _renderSignPanel() {
    if (!this.signPanelEl) return;
    const tab = this._signTab === 'howto' ? 'howto' : 'news';
    this.signPanelEl.replaceChildren();
    const tabs = document.createElement('div');
    tabs.className = 'urouro-sign-tabs';
    for (const key of ['news', 'howto']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `urouro-sign-tab${key === tab ? ' is-active' : ''}`;
      btn.textContent = tr(`urouro.sign.${key}`);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this._signTab = key;
        this._renderSignPanel();
      });
      tabs.appendChild(btn);
    }
    tabs.appendChild(createPanelCloseButton('urouro-sign-close', () => {
      if (this.signPanelEl) this.signPanelEl.hidden = true;
    }));
    this.signPanelEl.appendChild(tabs);
    // タブは固定し、本文だけスクロールさせる（他のパネルと同じ作り。
    // パネル全体がスクロールするとスクロールバーが角丸を覆ってしまう）
    const scroll = document.createElement('div');
    scroll.className = 'urouro-sign-scroll';
    this._signScrollEl = scroll;
    this.signPanelEl.appendChild(scroll);
    const body = document.createElement('div');
    body.className = 'urouro-sign-body';
    if (tab === 'news' && !UROURO_BETA) {
      // 季節行は開催中のイベントで切り替える（ドロップ・装飾・おみくじと同じJST判定）
      const active = activeSeasonalEventsJst(Date.now());
      const seasonLine = active.has('christmas')
        ? tr('urouro.sign.newsSeasonChristmas')
        : active.has('newyear')
          ? tr('urouro.sign.newsSeasonNewYear')
          : '';
      body.textContent = buildSignNewsBody(tr('urouro.sign.newsBody'), seasonLine);
    } else {
      body.textContent = UROURO_BETA
        ? tr(tab === 'news' ? 'urouro.sign.newsBodyBeta' : 'urouro.sign.howtoBodyBeta')
        : tr(`urouro.sign.${tab}Body`);
    }
    if (tab === 'news') {
      const channelBtn = document.createElement('button');
      channelBtn.type = 'button';
      channelBtn.className = 'urouro-sign-channel-btn';
      channelBtn.textContent = tr('urouro.sign.channel');
      channelBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.signPanelEl) this.signPanelEl.hidden = true;
        import('../channel/channel-ui.js').then(mod => {
          if (mod && typeof mod.openChannelFromExternal === 'function') {
            mod.openChannelFromExternal(UROURO_CHANNEL_ID, this.state);
          }
        }).catch(() => { });
      });
      scroll.appendChild(body);
      scroll.appendChild(channelBtn);
      this._renderSignLottery();
    } else {
      scroll.appendChild(body);
      // 遊び方の末尾に統計ページへのリンク（ベータはベータ用統計へ）
      const statsBtn = document.createElement('button');
      statsBtn.type = 'button';
      statsBtn.className = 'urouro-sign-channel-btn urouro-sign-stats-btn';
      statsBtn.textContent = tr('urouro.sign.stats');
      statsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const url = UROURO_BETA
          ? 'https://nokakoi.com/docs/urouro/stats-beta/'
          : 'https://nokakoi.com/docs/urouro/stats/';
        try { window.open(url, '_blank', 'noopener'); } catch (_e) { }
      });
      scroll.appendChild(statsBtn);
    }
    const from = document.createElement('button');
    from.type = 'button';
    from.className = 'urouro-sign-from';
    from.textContent = tr('urouro.sign.from');
    from.addEventListener('click', (e) => {
      e.stopPropagation();
      this._openProfile(UROURO_SIGN_AUTHOR_PUBKEY);
    });
    scroll.appendChild(from);
  }

  /**
   * 看板のお知らせに出すうろくじ欄。今月の対象期間中は案内、直近の発表後
   * 7日間は当選番号（発表後に開いた瞬間に判明が走る。主経路）。
   */
  _renderSignLottery() {
    if (!this.signPanelEl) return;
    const now = Date.now();
    const current = this._lotteryConfig();
    const todayKey = jstDateKey(now);
    const inWindow = isLotteryWindowDate(todayKey, current);
    // 直近の発表済みの月（今月発表済みなら今月、そうでなければ先月）
    let announcedConfig = null;
    if (lotteryAnnounced(current, now)) announcedConfig = current;
    else {
      const prev = lotteryConfigForMonthKey(lotteryShiftMonth(current.monthKey, -1));
      if (prev && now < prev.announceAtMs + 7 * 24 * 3600 * 1000) announcedConfig = prev;
    }
    const announceDay = todayKey === current.announceDate && !lotteryAnnounced(current, now);
    if (!inWindow && !announceDay && !announcedConfig) return;
    if (announcedConfig) {
      const box = document.createElement('div');
      box.className = 'urouro-sign-lottery';
      // 発表後: 開いた瞬間に判明させる。当選番号は母集団の取得後に描き直す
      this._maybeRevealLottery();
      const winners = this._lotteryWinnersFor(announcedConfig);
      if (!winners) {
        box.textContent = tr('urouro.lottery.signChecking');
        (this._signScrollEl || this.signPanelEl).appendChild(box);
        this._fetchLotteryWinners(announcedConfig).then(fetched => {
          if (fetched && this.signPanelEl && !this.signPanelEl.hidden) this._renderSignPanel();
        }).catch(() => { });
      } else {
        const lines = [tr(announcedConfig.jumbo ? 'urouro.lottery.signResultJumbo' : 'urouro.lottery.signResult', {
          first: (winners[1] || []).join('・') || '-',
          second: (winners[2] || []).join('・') || '-',
          third: (winners[3] || []).join('・') || '-'
        })];
        const myTickets = this._myLotteryTickets(announcedConfig);
        const claimed = lotteryMonthState(this._equipment.lottery, announcedConfig.monthKey).claimed;
        const myCount = claimed ? claimed.tickets.length : myTickets.length;
        if (myCount) {
          lines.push(tr('urouro.lottery.signMine', { count: myCount }));
          if (claimed) lines.push(this._lotteryResultText(announcedConfig, claimed.tier));
        }
        box.textContent = lines.join('\n');
        (this._signScrollEl || this.signPanelEl).appendChild(box);
      }
    }
    if (inWindow || announceDay) {
      const guide = document.createElement('div');
      guide.className = 'urouro-sign-lottery';
      guide.textContent = tr(announceDay
        ? (current.jumbo ? 'urouro.lottery.signGuideAnnounceDayJumbo' : 'urouro.lottery.signGuideAnnounceDay')
        : (current.jumbo ? 'urouro.lottery.signGuideJumbo' : 'urouro.lottery.signGuide'));
      (this._signScrollEl || this.signPanelEl).appendChild(guide);
    }
  }

  _updateSeasonalDecoration() {
    if (!this.seasonalDecorEl) return;
    const active = activeSeasonalEventsJst(Date.now());
    const ev = UROURO_SEASONAL_EVENTS.find(e => active.has(e.id));
    if (!ev) {
      this.seasonalDecorEl.hidden = true;
      if (this.seasonalGuideEl) this.seasonalGuideEl.hidden = true;
      return;
    }
    const decorEmoji = { christmas: '🎄', newyear: '🎍' }[ev.id] || '🎉';
    this.seasonalDecorEl.textContent = decorEmoji;
    this.seasonalDecorEl.hidden = false;
    if (this.seasonalGuideEl) {
      const text = `${tr(`urouro.event.${ev.id}.name`)}: ${tr(`urouro.event.${ev.id}.guide`)}`;
      const textEl = this.seasonalGuideEl.querySelector('.urouro-seasonal-guide-text');
      if (textEl) textEl.textContent = text;
      else this.seasonalGuideEl.textContent = text;
    }
  }

  _buildDom(container) {
    container.innerHTML = '';

    const shell = document.createElement('div');
    shell.className = 'urouro-shell';

    const toolbar = document.createElement('div');
    toolbar.className = 'urouro-toolbar';

    const leftGroup = document.createElement('div');
    leftGroup.className = 'urouro-toolbar-left';

    const sourceGroup = document.createElement('div');
    sourceGroup.className = 'urouro-source-switch';
    sourceGroup.setAttribute('role', 'group');

    const homeBtn = document.createElement('button');
    homeBtn.type = 'button';
    homeBtn.className = 'urouro-source-btn';
    homeBtn.dataset.source = 'home';

    const globalBtn = document.createElement('button');
    globalBtn.type = 'button';
    globalBtn.className = 'urouro-source-btn';
    globalBtn.dataset.source = 'global';

    sourceGroup.appendChild(homeBtn);
    sourceGroup.appendChild(globalBtn);
    leftGroup.appendChild(sourceGroup);

    const rightGroup = document.createElement('div');
    rightGroup.className = 'urouro-toolbar-right';

    const statusBadge = document.createElement('div');
    statusBadge.className = 'urouro-status';
    // 「うろうろ中」の人数だけを、アクションボタンと同じアイコン＋数字で出す
    statusBadge.appendChild(createPlazaIcon('icon/action.png'));
    const statusText = document.createElement('span');
    statusText.className = 'urouro-status-text';
    statusBadge.appendChild(statusText);
    this.statusBadgeEl = statusBadge;

    const composeBtn = document.createElement('button');
    composeBtn.type = 'button';
    composeBtn.className = 'urouro-compose-btn';
    composeBtn.appendChild(createPlazaIcon('icon/edit.png'));

    // フィールド左下に浮く操作群（アクションボタン＋ゲームボタン）
    const bottomLeft = document.createElement('div');
    bottomLeft.className = 'urouro-bottom-left';
    const actionWrap = document.createElement('div');
    actionWrap.className = 'urouro-action-wrap';
    const actionMenu = document.createElement('div');
    actionMenu.className = 'urouro-action-menu';
    actionMenu.hidden = true;
    const actionButtons = new Map();
    for (const { action, labelKey, category } of UROURO_ACTION_BUTTONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `urouro-action-item is-${category}`;
      btn.dataset.action = action;
      btn.dataset.labelKey = labelKey;
      btn.textContent = tr(labelKey);
      btn.addEventListener('click', () => {
        // メニューは開閉トグル式。アクションを押しても閉じない
        if (action === 'snowball') {
          this._performSnowball();
          return;
        }
        this._performAction(action);
      });
      if (action === 'snowball') this.snowballBtn = btn;
      if (action === 'omikuji') this.omikujiBtn = btn;
      actionButtons.set(action, btn);
      actionMenu.appendChild(btn);
    }
    const highfiveBtn = document.createElement('button');
    highfiveBtn.type = 'button';
    highfiveBtn.className = 'urouro-action-item is-social urouro-highfive-item';
    highfiveBtn.dataset.labelKey = 'urouro.action.highfive';
    highfiveBtn.textContent = tr('urouro.action.highfive');
    highfiveBtn.addEventListener('click', () => {
      if (highfiveBtn.disabled) return;
      // 広場にいなければ、選択に入る時点でまず自分を出現させる
      if (!this._highfiveTargeting && this.engine && this._equipmentPubkey
        && !this.engine.avatars.has(this._equipmentPubkey)) {
        this.engine.handleAction(this._equipmentPubkey, 'jump');
        this._syncUiAfterStep();
      }
      this._setHighfiveTargeting(!this._highfiveTargeting);
    });
    this.highfiveBtn = highfiveBtn;
    // クールダウン表示（disabled）を効かせるため通常アクションと同じ登録にする
    actionButtons.set('highfive', highfiveBtn);
    actionMenu.appendChild(highfiveBtn);
    this._setupActionWheel(actionMenu, [...actionButtons.values()]);
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'urouro-action-btn';
    actionBtn.setAttribute('aria-haspopup', 'true');
    actionBtn.setAttribute('aria-expanded', 'false');
    actionBtn.appendChild(createPlazaIcon('icon/action.png'));
    actionBtn.addEventListener('click', () => {
      if (actionMenu.hidden) {
        this._openActionMenu();
      } else {
        this._closeActionMenu();
      }
    });
    actionWrap.appendChild(actionMenu);
    actionWrap.appendChild(actionBtn);

    // ゲームボタン（アーケード筐体アイコン）。上にうろずもう・コイン練習を展開する
    const gameWrap = document.createElement('div');
    gameWrap.className = 'urouro-game-wrap';
    const gameMenu = document.createElement('div');
    gameMenu.className = 'urouro-game-menu';
    gameMenu.hidden = true;
    const gameButtons = new Map();
    for (const { game, labelKey, category } of UROURO_GAME_BUTTONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `urouro-game-item is-${category}`;
      btn.dataset.game = game;
      btn.dataset.labelKey = labelKey;
      btn.textContent = tr(labelKey);
      btn.addEventListener('click', () => {
        if (game === 'sumo') {
          this._closeGameMenu();
          this._openSumoPanel();
          return;
        }
        if (game === 'coinPractice') {
          if (this._startCoinPractice()) {
            this._closeGameMenu();
          } else {
            this._syncGameMenuButtons();
          }
        }
      });
      gameButtons.set(game, btn);
      gameMenu.appendChild(btn);
    }
    const gameBtn = document.createElement('button');
    gameBtn.type = 'button';
    gameBtn.className = 'urouro-game-btn';
    gameBtn.setAttribute('aria-haspopup', 'true');
    gameBtn.setAttribute('aria-expanded', 'false');
    gameBtn.appendChild(createPlazaIcon('icon/arcade.png'));
    gameBtn.addEventListener('click', () => {
      if (gameMenu.hidden) {
        this._openGameMenu();
      } else {
        this._closeGameMenu();
      }
    });
    gameWrap.appendChild(gameMenu);
    gameWrap.appendChild(gameBtn);

    const fullscreenBtn = document.createElement('button');
    fullscreenBtn.type = 'button';
    fullscreenBtn.className = 'urouro-fullscreen-btn';

    rightGroup.appendChild(statusBadge);
    rightGroup.appendChild(fullscreenBtn);

    toolbar.appendChild(leftGroup);
    toolbar.appendChild(rightGroup);

    const stageWrap = document.createElement('div');
    stageWrap.className = 'urouro-stage-wrap';

    const stage = document.createElement('div');
    stage.className = 'urouro-stage';

    const emptyHint = document.createElement('div');
    emptyHint.className = 'urouro-empty-hint';

    const emptyCloud = document.createElement('div');
    emptyCloud.className = 'urouro-empty-cloud';

    const emptyText = document.createElement('p');
    emptyText.className = 'urouro-empty-text';

    const emptySwitchBtn = document.createElement('button');
    emptySwitchBtn.type = 'button';
    emptySwitchBtn.className = 'urouro-empty-switch';
    emptySwitchBtn.hidden = true;

    emptyCloud.appendChild(emptyText);
    emptyCloud.appendChild(emptySwitchBtn);
    emptyHint.appendChild(emptyCloud);
    stage.appendChild(emptyHint);

    // ベータ広場だけ、地面にテスト中であることを書いておく
    if (UROURO_BETA && UROURO_BETA_GROUND_MESSAGE) {
      const groundMsg = document.createElement('div');
      groundMsg.className = 'urouro-beta-ground-message';
      groundMsg.setAttribute('aria-hidden', 'true');
      const groundText = tr('urouro.betaGround');
      groundMsg.textContent = groundText === 'urouro.betaGround'
        ? UROURO_BETA_GROUND_MESSAGE : groundText;
      stage.appendChild(groundMsg);
    }

    stageWrap.appendChild(stage);

    // 広場右上のウーロ残高（アイコン行の下。枠・背景なし）
    const plazaBalanceEl = document.createElement('div');
    plazaBalanceEl.className = 'urouro-plaza-balance';
    plazaBalanceEl.hidden = true;
    stage.appendChild(plazaBalanceEl);

    // おかえりブースト中の小さな表示（残高の下。コインHUDの下に隠れる位置）
    const returnBoostEl = document.createElement('div');
    returnBoostEl.className = 'urouro-return-boost';
    returnBoostEl.hidden = true;
    returnBoostEl.setAttribute('role', 'status');
    stage.appendChild(returnBoostEl);
    this.returnBoostEl = returnBoostEl;

    // ステージが低い間だけ出す小さな案内（ドロップだけ止まり、社交は通常どおり）
    const smallStageNote = document.createElement('div');
    smallStageNote.className = 'urouro-small-stage-note';
    smallStageNote.hidden = true;
    smallStageNote.setAttribute('role', 'status');
    smallStageNote.textContent = tr('urouro.smallStageDropsPaused');
    stage.appendChild(smallStageNote);
    this.smallStageNoteEl = smallStageNote;

    // 突発コインイベントの集計（残高の下。イベント中だけ出る）
    const coinHud = document.createElement('div');
    coinHud.className = 'urouro-coin-event-hud';
    coinHud.hidden = true;
    coinHud.setAttribute('role', 'status');
    const coinHudRow = document.createElement('div');
    coinHudRow.className = 'urouro-coin-event-hud-row';
    const coinHudImg = document.createElement('img');
    coinHudImg.className = 'urouro-uro-coin';
    coinHudImg.src = URO_COIN_IMAGE_SRC;
    coinHudImg.alt = '';
    const coinHudCount = document.createElement('span');
    const coinHudName = document.createElement('span');
    coinHudName.className = 'urouro-coin-event-name';
    coinHudRow.appendChild(coinHudImg);
    coinHudRow.appendChild(coinHudCount);
    coinHudRow.appendChild(coinHudName);
    const coinHudBar = document.createElement('div');
    coinHudBar.className = 'urouro-coin-event-bar';
    const coinHudBarFill = document.createElement('div');
    coinHudBarFill.className = 'urouro-coin-event-bar-fill';
    coinHudBar.appendChild(coinHudBarFill);
    const coinHudHint = document.createElement('div');
    coinHudHint.className = 'urouro-coin-event-hint';
    coinHud.appendChild(coinHudRow);
    coinHud.appendChild(coinHudBar);
    coinHud.appendChild(coinHudHint);
    stage.appendChild(coinHud);
    this.coinHudEl = coinHud;
    this.coinHudCountEl = coinHudCount;
    this.coinHudNameEl = coinHudName;
    this.coinHudBarFillEl = coinHudBarFill;
    this.coinHudHintEl = coinHudHint;

    // イベント終了の結果（数秒だけ中央に出る）
    const coinResult = document.createElement('div');
    coinResult.className = 'urouro-coin-event-result';
    coinResult.hidden = true;
    coinResult.setAttribute('role', 'status');
    stage.appendChild(coinResult);
    this.coinResultEl = coinResult;

    // 広場投稿ボーナスなどの小さな報酬表示（下部中央に数秒だけ）
    const rewardToast = document.createElement('div');
    rewardToast.className = 'urouro-reward-toast';
    rewardToast.hidden = true;
    rewardToast.setAttribute('role', 'status');
    stage.appendChild(rewardToast);
    this.rewardToastEl = rewardToast;

    // もちものパネル（左上のバッグボタンのすぐ下に浮く）
    const itemBox = document.createElement('div');
    itemBox.className = 'urouro-item-box';
    itemBox.hidden = true;
    itemBox.addEventListener('click', (e) => e.stopPropagation());
    const itemBoxHeader = document.createElement('div');
    itemBoxHeader.className = 'urouro-item-box-header';
    const itemBoxTabs = document.createElement('div');
    itemBoxTabs.className = 'urouro-item-box-tabs';
    itemBoxTabs.setAttribute('role', 'tablist');
    const itemBoxTitle = document.createElement('span');
    itemBoxTitle.className = 'urouro-item-box-title';
    const itemBoxClose = document.createElement('button');
    itemBoxClose.type = 'button';
    itemBoxClose.className = 'urouro-item-box-close';
    itemBoxClose.textContent = '×';
    itemBoxClose.addEventListener('click', () => this._toggleItemBox(false));
    itemBoxHeader.appendChild(itemBoxTitle);
    itemBoxHeader.appendChild(itemBoxClose);
    const itemBoxGrid = document.createElement('div');
    itemBoxGrid.className = 'urouro-item-box-grid';
    // カバン・図鑑のページめくり（お店と同じ横スワイプ判定）。
    // めくれた直後の click は装備の誤爆になるので1回だけ握りつぶす
    let gridTouchStart = null;
    itemBoxGrid.addEventListener('touchstart', (e) => {
      const t = e.changedTouches && e.changedTouches[0];
      gridTouchStart = t ? { x: t.screenX, y: t.screenY, at: Date.now() } : null;
    }, { passive: true });
    itemBoxGrid.addEventListener('touchend', (e) => {
      const t = e.changedTouches && e.changedTouches[0];
      const start = gridTouchStart;
      gridTouchStart = null;
      if (!t || !start || Date.now() - start.at > 800) return;
      const dx = t.screenX - start.x;
      const dy = t.screenY - start.y;
      if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      const before = this._itemBoxPageIndex || 0;
      this._setItemBoxPage(before + (dx < 0 ? 1 : -1));
      if ((this._itemBoxPageIndex || 0) !== before) {
        this._gridSwipeSuppressClickUntil = Date.now() + 400;
      }
    }, { passive: true });
    itemBoxGrid.addEventListener('touchcancel', () => { gridTouchStart = null; }, { passive: true });
    itemBoxGrid.addEventListener('click', (e) => {
      if (this._gridSwipeSuppressClickUntil && Date.now() < this._gridSwipeSuppressClickUntil) {
        this._gridSwipeSuppressClickUntil = 0;
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
    const itemPager = document.createElement('div');
    itemPager.className = 'urouro-item-pager';
    const zukanSortBtn = document.createElement('button');
    zukanSortBtn.type = 'button';
    zukanSortBtn.className = 'urouro-zukan-sort-btn';
    zukanSortBtn.addEventListener('click', () => { if (this._itemBoxMode === 'achievements') this._cycleAchSort(); else this._cycleZukanSort(); });
    const itemPrevBtn = document.createElement('button');
    itemPrevBtn.type = 'button';
    itemPrevBtn.className = 'urouro-shop-pager-btn';
    itemPrevBtn.textContent = '‹';
    itemPrevBtn.addEventListener('click', () => this._setItemBoxPage((this._itemBoxPageIndex || 0) - 1));
    const itemPageLabel = document.createElement('span');
    itemPageLabel.className = 'urouro-item-page-label';
    const itemNextBtn = document.createElement('button');
    itemNextBtn.type = 'button';
    itemNextBtn.className = 'urouro-shop-pager-btn';
    itemNextBtn.textContent = '›';
    itemNextBtn.addEventListener('click', () => this._setItemBoxPage((this._itemBoxPageIndex || 0) + 1));
    itemPager.appendChild(zukanSortBtn);
    itemPager.appendChild(itemPrevBtn);
    itemPager.appendChild(itemPageLabel);
    itemPager.appendChild(itemNextBtn);
    const itemBoxEmpty = document.createElement('p');
    itemBoxEmpty.className = 'urouro-item-box-empty';
    const itemBoxShop = document.createElement('div');
    itemBoxShop.className = 'urouro-item-box-shop';
    const uroBalanceEl = document.createElement('span');
    uroBalanceEl.className = 'urouro-uro-balance';
    const crackerBtn = document.createElement('button');
    crackerBtn.type = 'button';
    crackerBtn.className = 'urouro-shop-firework';
    crackerBtn.addEventListener('click', () => this._buyShopItem(URO_CRACKER_PRICE, 'cracker'));
    const fireworkBtn = document.createElement('button');
    fireworkBtn.type = 'button';
    fireworkBtn.className = 'urouro-shop-firework';
    fireworkBtn.addEventListener('click', () => this._buyShopItem(URO_FIREWORK_PRICE, 'firework'));
    const bonfireBtn = document.createElement('button');
    bonfireBtn.type = 'button';
    bonfireBtn.className = 'urouro-shop-firework';
    bonfireBtn.addEventListener('click', () => this._buyShopItem(URO_BONFIRE_PRICE, 'bonfire'));
    const faceFrameBtns = {};
    for (const frameId of ['heart', 'star', 'circle']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'urouro-shop-firework urouro-shop-face-frame';
      btn.addEventListener('click', () => this._buyFaceFrame(frameId));
      faceFrameBtns[frameId] = btn;
    }
    const faceFrameBtn = faceFrameBtns.circle;
    const shopPage = document.createElement('div');
    shopPage.className = 'urouro-shop-page';
    shopPage.appendChild(crackerBtn);
    shopPage.appendChild(fireworkBtn);
    shopPage.appendChild(bonfireBtn);
    shopPage.appendChild(faceFrameBtns.heart);
    shopPage.appendChild(faceFrameBtns.star);
    shopPage.appendChild(faceFrameBtns.circle);
    const shopPager = document.createElement('div');
    shopPager.className = 'urouro-shop-pager';
    const shopPrevBtn = document.createElement('button');
    shopPrevBtn.type = 'button';
    shopPrevBtn.className = 'urouro-shop-pager-btn';
    shopPrevBtn.textContent = '‹';
    shopPrevBtn.addEventListener('click', () => this._setShopPage((this._shopPageIndex || 0) - 1));
    const shopDots = document.createElement('div');
    shopDots.className = 'urouro-shop-dots';
    const shopNextBtn = document.createElement('button');
    shopNextBtn.type = 'button';
    shopNextBtn.className = 'urouro-shop-pager-btn';
    shopNextBtn.textContent = '›';
    shopNextBtn.addEventListener('click', () => this._setShopPage((this._shopPageIndex || 0) + 1));
    shopPager.appendChild(shopPrevBtn);
    shopPager.appendChild(shopDots);
    shopPager.appendChild(shopNextBtn);
    const shopBalanceRow = document.createElement('div');
    shopBalanceRow.className = 'urouro-shop-balance';
    shopBalanceRow.appendChild(uroBalanceEl);
    itemBoxShop.appendChild(shopPage);
    itemBoxShop.appendChild(shopBalanceRow);
    itemBoxShop.appendChild(shopPager);
    // お店の横スワイプでページめくり（ドット・矢印の見た目どおりの操作）。
    // 縦方向が勝つ動きはスクロールとして無視し、めくれた直後の click は
    // 購入ボタンへの誤爆になるので1回だけ握りつぶす
    let shopTouchStart = null;
    itemBoxShop.addEventListener('touchstart', (e) => {
      const t = e.changedTouches && e.changedTouches[0];
      shopTouchStart = t ? { x: t.screenX, y: t.screenY, at: Date.now() } : null;
    }, { passive: true });
    itemBoxShop.addEventListener('touchend', (e) => {
      const t = e.changedTouches && e.changedTouches[0];
      const start = shopTouchStart;
      shopTouchStart = null;
      if (!t || !start || Date.now() - start.at > 800) return;
      const dx = t.screenX - start.x;
      const dy = t.screenY - start.y;
      if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      const before = this._shopPageIndex || 0;
      this._setShopPage(before + (dx < 0 ? 1 : -1));
      if ((this._shopPageIndex || 0) !== before) {
        this._shopSwipeSuppressClickUntil = Date.now() + 400;
      }
    }, { passive: true });
    itemBoxShop.addEventListener('touchcancel', () => { shopTouchStart = null; }, { passive: true });
    itemBoxShop.addEventListener('click', (e) => {
      if (this._shopSwipeSuppressClickUntil && Date.now() < this._shopSwipeSuppressClickUntil) {
        this._shopSwipeSuppressClickUntil = 0;
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
    itemBox.appendChild(itemBoxHeader);
    itemBox.appendChild(itemBoxTabs);
    itemBox.appendChild(itemBoxGrid);
    itemBox.appendChild(itemPager);
    itemBox.appendChild(itemBoxEmpty);
    itemBox.appendChild(itemBoxShop);

    // 広場の空きスペースをクリックしたら、Z位置の高い表に見えているものから
    // 1種ずつ閉じる（アクションメニュー→ハイタッチ選択→パネル類→履歴の順）。
    // （下半分の履歴オーバーレイ余白クリックは履歴自身を閉じず、より上の要素だけ1種ずつ閉じる）
    stage.addEventListener('click', (e) => {
      if (e.target.closest('.urouro-character, button')) return;
      this._cancelPlazaTransientUi({ includeHistory: true });
    });

    const speechBtn = document.createElement('button');
    speechBtn.type = 'button';
    speechBtn.className = 'urouro-speech-btn';
    speechBtn.appendChild(createPlazaIcon('icon/voice-off.png'));
    speechBtn.setAttribute('aria-pressed', 'false');
    let speechLongPressTriggered = false;
    speechBtn.addEventListener('pointerdown', (e) => {
      if (e.button && e.button !== 0) return;
      speechLongPressTriggered = false;
      this._clearSpeechLongPress();
      this._speechLongPressTimer = setTimeout(() => {
        this._speechLongPressTimer = null;
        speechLongPressTriggered = true;
        this._toggleSpeechPanel();
      }, 600);
    });
    speechBtn.addEventListener('pointerup', () => this._clearSpeechLongPress());
    speechBtn.addEventListener('pointerleave', () => this._clearSpeechLongPress());
    speechBtn.addEventListener('pointercancel', () => this._clearSpeechLongPress());
    speechBtn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this._clearSpeechLongPress();
      this._toggleSpeechPanel();
    });
    speechBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (speechLongPressTriggered) {
        speechLongPressTriggered = false;
        e.preventDefault();
        return;
      }
      this._toggleBubbleSpeech();
    });

    const speechPanel = document.createElement('div');
    speechPanel.className = 'urouro-speech-panel';
    speechPanel.hidden = true;
    speechPanel.addEventListener('click', (e) => e.stopPropagation());

    const speechPanelHeader = document.createElement('div');
    speechPanelHeader.className = 'urouro-speech-panel-header';
    const speechPanelTitle = document.createElement('span');
    speechPanelTitle.className = 'urouro-speech-panel-title';
    const speechPanelClose = document.createElement('button');
    speechPanelClose.type = 'button';
    speechPanelClose.className = 'urouro-speech-panel-close';
    speechPanelClose.textContent = '×';
    speechPanelClose.addEventListener('click', () => this._toggleSpeechPanel(false));
    speechPanelHeader.appendChild(speechPanelTitle);
    speechPanelHeader.appendChild(speechPanelClose);

    const speechVolumeField = document.createElement('div');
    speechVolumeField.className = 'urouro-speech-field';
    const speechVolumeRow = document.createElement('div');
    speechVolumeRow.className = 'urouro-speech-field-row';
    const speechVolumeLabel = document.createElement('label');
    speechVolumeLabel.setAttribute('for', 'urouro-speech-volume');
    const speechVolumeValue = document.createElement('span');
    speechVolumeValue.className = 'urouro-speech-value';
    speechVolumeRow.appendChild(speechVolumeLabel);
    speechVolumeRow.appendChild(speechVolumeValue);
    const speechVolumeInput = document.createElement('input');
    speechVolumeInput.id = 'urouro-speech-volume';
    speechVolumeInput.className = 'urouro-speech-range';
    speechVolumeInput.type = 'range';
    speechVolumeInput.min = '0';
    speechVolumeInput.max = '100';
    speechVolumeInput.step = '5';
    speechVolumeInput.addEventListener('input', () => {
      if (!this._speech) return;
      const volume = this._speech.setVolume(Number(speechVolumeInput.value) / 100);
      saveSpeechSettings({ volume, rate: this._speech.rate, voices: this._speech.voiceByLang });
      this._syncSpeechPanelUi();
    });
    speechVolumeField.appendChild(speechVolumeRow);
    speechVolumeField.appendChild(speechVolumeInput);

    const speechRateField = document.createElement('div');
    speechRateField.className = 'urouro-speech-field';
    const speechRateRow = document.createElement('div');
    speechRateRow.className = 'urouro-speech-field-row';
    const speechRateLabel = document.createElement('label');
    speechRateLabel.setAttribute('for', 'urouro-speech-rate');
    const speechRateValue = document.createElement('span');
    speechRateValue.className = 'urouro-speech-value';
    speechRateRow.appendChild(speechRateLabel);
    speechRateRow.appendChild(speechRateValue);
    const speechRateInput = document.createElement('input');
    speechRateInput.id = 'urouro-speech-rate';
    speechRateInput.className = 'urouro-speech-range';
    speechRateInput.type = 'range';
    speechRateInput.min = String(MIN_SPEECH_RATE);
    speechRateInput.max = String(MAX_SPEECH_RATE);
    speechRateInput.step = '0.05';
    speechRateInput.addEventListener('input', () => {
      if (!this._speech) return;
      const rate = this._speech.setRate(Number(speechRateInput.value));
      saveSpeechSettings({ volume: this._speech.volume, rate, voices: this._speech.voiceByLang });
      this._syncSpeechPanelUi();
    });
    speechRateField.appendChild(speechRateRow);
    speechRateField.appendChild(speechRateInput);

    const speechVoiceField = document.createElement('div');
    speechVoiceField.className = 'urouro-speech-field urouro-speech-voice-field';
    speechVoiceField.hidden = true;
    const speechVoiceLabel = document.createElement('label');
    speechVoiceLabel.setAttribute('for', 'urouro-speech-voice');
    const speechVoiceSelect = document.createElement('select');
    speechVoiceSelect.id = 'urouro-speech-voice';
    speechVoiceSelect.className = 'urouro-speech-select';
    speechVoiceSelect.addEventListener('change', () => {
      if (!this._speech) return;
      this._speech.setVoice(this._speechUiLang(), speechVoiceSelect.value);
      saveSpeechSettings({
        volume: this._speech.volume,
        rate: this._speech.rate,
        voices: this._speech.voiceByLang
      });
    });
    speechVoiceField.appendChild(speechVoiceLabel);
    speechVoiceField.appendChild(speechVoiceSelect);

    const speechActions = document.createElement('div');
    speechActions.className = 'urouro-speech-actions';
    const speechPreviewBtn = document.createElement('button');
    speechPreviewBtn.type = 'button';
    speechPreviewBtn.className = 'urouro-speech-preview-btn';
    speechPreviewBtn.addEventListener('click', () => this._previewBubbleSpeech());
    const speechResetBtn = document.createElement('button');
    speechResetBtn.type = 'button';
    speechResetBtn.className = 'urouro-speech-reset-btn';
    speechResetBtn.addEventListener('click', () => {
      if (!this._speech) return;
      const volume = this._speech.setVolume(DEFAULT_SPEECH_VOLUME);
      const rate = this._speech.setRate(DEFAULT_SPEECH_RATE);
      this._speech.setVoice('ja', '');
      this._speech.setVoice('en', '');
      saveSpeechSettings({ volume, rate, voices: this._speech.voiceByLang });
      this._syncSpeechPanelUi();
    });
    speechActions.appendChild(speechPreviewBtn);
    speechActions.appendChild(speechResetBtn);

    speechPanel.appendChild(speechPanelHeader);
    speechPanel.appendChild(speechVolumeField);
    speechPanel.appendChild(speechRateField);
    speechPanel.appendChild(speechVoiceField);
    speechPanel.appendChild(speechActions);

    shell.appendChild(toolbar);
    shell.appendChild(stageWrap);
    shell.appendChild(composeBtn);
    // 読み上げは右上のアイコン行（お知らせ看板の左）。パネルもその下に開く
    stage.appendChild(speechBtn);
    stage.appendChild(speechPanel);
    this.speechBtnEl = speechBtn;
    this.speechPanelEl = speechPanel;
    this.speechPanelTitleEl = speechPanelTitle;
    this.speechVolumeLabelEl = speechVolumeLabel;
    this.speechVolumeInputEl = speechVolumeInput;
    this.speechVolumeValueEl = speechVolumeValue;
    this.speechRateLabelEl = speechRateLabel;
    this.speechRateInputEl = speechRateInput;
    this.speechRateValueEl = speechRateValue;
    this.speechVoiceFieldEl = speechVoiceField;
    this.speechVoiceLabelEl = speechVoiceLabel;
    this.speechVoiceSelectEl = speechVoiceSelect;
    this._speechVoiceSig = '';
    this.speechPreviewBtnEl = speechPreviewBtn;
    this.speechResetBtnEl = speechResetBtn;
    this._syncSpeechUi();
    bottomLeft.appendChild(actionWrap);
    bottomLeft.appendChild(gameWrap);
    shell.appendChild(bottomLeft);
    container.appendChild(shell);

    // 案内看板（べたみゅの手書き。お知らせ／遊び方の切替）
    const signBtn = document.createElement('button');
    signBtn.type = 'button';
    signBtn.className = 'urouro-sign-btn';
    signBtn.appendChild(createPlazaIcon('icon/signboard.png'));
    signBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this._setHighfiveTargeting(false);
      if (this.jukeboxPanelEl) this.jukeboxPanelEl.hidden = true;
      if (this.notifPanelEl) this.notifPanelEl.hidden = true;
      if (this.seasonalGuideEl) this.seasonalGuideEl.hidden = true;
      if (this.speechPanelEl) this.speechPanelEl.hidden = true;
      this._toggleItemBox(false);
      if (this.signPanelEl) {
        this.signPanelEl.hidden = !this.signPanelEl.hidden;
        if (!this.signPanelEl.hidden) {
          this._renderSignPanel();
          this._markTutorialCounter('signReads');
        }
      }
    });
    stage.appendChild(signBtn);
    this.signBtnEl = signBtn;
    const signPanel = document.createElement('div');
    signPanel.className = 'urouro-sign-panel';
    signPanel.hidden = true;
    signPanel.addEventListener('click', (e) => e.stopPropagation());
    stage.appendChild(signPanel);
    this.signPanelEl = signPanel;
    const sumoPanel = document.createElement('div');
    sumoPanel.className = 'urouro-sumo-panel';
    sumoPanel.hidden = true;
    sumoPanel.addEventListener('click', (e) => e.stopPropagation());
    stage.appendChild(sumoPanel);
    this.sumoPanelEl = sumoPanel;
    // うろずもうBGMの再生アンカー（ジュークボックスと同じ隠しボタン方式）
    const sumoBgmBtn = document.createElement('button');
    sumoBgmBtn.type = 'button';
    sumoBgmBtn.className = 'urouro-sumo-bgm-anchor';
    sumoBgmBtn.hidden = true;
    sumoBgmBtn.setAttribute('aria-hidden', 'true');
    sumoBgmBtn.tabIndex = -1;
    stage.appendChild(sumoBgmBtn);
    this.sumoBgmBtnEl = sumoBgmBtn;
    this._signTab = 'news';

    // もちもの（左上のアイコン行の左端。アイテム・図鑑・実績・お店をまとめる）
    const bagBtn = document.createElement('button');
    bagBtn.type = 'button';
    bagBtn.className = 'urouro-bag-btn';
    bagBtn.appendChild(createPlazaIcon('icon/bag.png'));
    bagBtn.setAttribute('aria-pressed', 'false');
    bagBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this._setHighfiveTargeting(false);
      if (this.signPanelEl) this.signPanelEl.hidden = true;
      if (this.jukeboxPanelEl) this.jukeboxPanelEl.hidden = true;
      if (this.notifPanelEl) this.notifPanelEl.hidden = true;
      if (this.seasonalGuideEl) this.seasonalGuideEl.hidden = true;
      if (this.speechPanelEl) this.speechPanelEl.hidden = true;
      this._toggleItemBox();
    });
    stage.appendChild(bagBtn);
    this.bagBtnEl = bagBtn;

    // ジュークボックス（左上のアイコン行、もちものの右。naddr を貼ると広場に曲が流れる）
    const jukeboxBtn = document.createElement('button');
    jukeboxBtn.type = 'button';
    jukeboxBtn.className = 'urouro-jukebox-btn';
    jukeboxBtn.appendChild(createPlazaIcon('icon/music.png'));
    jukeboxBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this._setHighfiveTargeting(false);
      if (this.signPanelEl) this.signPanelEl.hidden = true;
      if (this.notifPanelEl) this.notifPanelEl.hidden = true;
      if (this.seasonalGuideEl) this.seasonalGuideEl.hidden = true;
      if (this.speechPanelEl) this.speechPanelEl.hidden = true;
      this._toggleItemBox(false);
      if (this.jukeboxPanelEl) {
        this.jukeboxPanelEl.hidden = !this.jukeboxPanelEl.hidden;
        if (!this.jukeboxPanelEl.hidden) this._renderJukeboxPanel();
      }
    });
    stage.appendChild(jukeboxBtn);
    this.jukeboxBtnEl = jukeboxBtn;
    // 再生中だけ出る小さい停止ボタン（パネルを開かず止められる）
    const jukeboxStopBtn = document.createElement('button');
    jukeboxStopBtn.type = 'button';
    jukeboxStopBtn.className = 'urouro-jukebox-stop-btn';
    jukeboxStopBtn.appendChild(createPlazaIcon('icon/skip.png'));
    jukeboxStopBtn.hidden = true;
    jukeboxStopBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this._skipJukebox();
    });
    stage.appendChild(jukeboxStopBtn);
    this.jukeboxStopBtnEl = jukeboxStopBtn;
    // 再生中だけアイコンの下に出る曲名
    const jukeboxNowLabel = document.createElement('div');
    jukeboxNowLabel.className = 'urouro-jukebox-now-label';
    jukeboxNowLabel.hidden = true;
    stage.appendChild(jukeboxNowLabel);
    this.jukeboxNowLabelEl = jukeboxNowLabel;
    const jukeboxPanel = document.createElement('div');
    jukeboxPanel.className = 'urouro-jukebox-panel';
    jukeboxPanel.hidden = true;
    // パネル内の操作で広場の空きスペース扱いにしない
    jukeboxPanel.addEventListener('click', (e) => e.stopPropagation());
    stage.appendChild(jukeboxPanel);
    this.jukeboxPanelEl = jukeboxPanel;
    // 再生エンジンに渡す接続済みボタン（パネル再描画で切り離されないよう stage 直下に置く）
    const jukeboxPlayBtn = document.createElement('button');
    jukeboxPlayBtn.type = 'button';
    jukeboxPlayBtn.className = 'urouro-jukebox-play-anchor';
    jukeboxPlayBtn.hidden = true;
    jukeboxPlayBtn.setAttribute('aria-hidden', 'true');
    jukeboxPlayBtn.tabIndex = -1;
    stage.appendChild(jukeboxPlayBtn);
    this.jukeboxPlayBtnEl = jukeboxPlayBtn;
    // リロード直後からモード絵文字を反映する
    this._syncJukeboxUi();

    // 季節イベントの飾り（期間中だけ広場の隅に出る。タップで案内）
    const seasonalDecor = document.createElement('button');
    seasonalDecor.type = 'button';
    seasonalDecor.className = 'urouro-seasonal-decor';
    seasonalDecor.hidden = true;
    seasonalDecor.addEventListener('click', (e) => {
      e.stopPropagation();
      // コインイベント中は季節の飾り（門松・ツリー）を反応させない。
      // 収集タップが飾りに当たって案内が開くのを防ぐ（CSS でも
      // pointer-events を切ってタップを地面へ通す）
      if (this._isCoinEventActive()) return;
      this._setHighfiveTargeting(false);
      if (this.signPanelEl) this.signPanelEl.hidden = true;
      if (this.jukeboxPanelEl) this.jukeboxPanelEl.hidden = true;
      if (this.notifPanelEl) this.notifPanelEl.hidden = true;
      if (this.speechPanelEl) this.speechPanelEl.hidden = true;
      this._toggleItemBox(false);
      if (this.seasonalGuideEl) {
        this.seasonalGuideEl.hidden = !this.seasonalGuideEl.hidden;
      }
    });
    stage.appendChild(seasonalDecor);
    this.seasonalDecorEl = seasonalDecor;
    const seasonalGuide = document.createElement('div');
    seasonalGuide.className = 'urouro-seasonal-guide';
    seasonalGuide.hidden = true;
    seasonalGuide.addEventListener('click', (e) => e.stopPropagation());
    const seasonalGuideText = document.createElement('span');
    seasonalGuideText.className = 'urouro-seasonal-guide-text';
    seasonalGuide.appendChild(seasonalGuideText);
    seasonalGuide.appendChild(createPanelCloseButton('urouro-seasonal-guide-close', () => {
      seasonalGuide.hidden = true;
    }));
    stage.appendChild(seasonalGuide);
    this.seasonalGuideEl = seasonalGuide;

    // 通知（右上のアイコン行の右端、看板ボタンの右。mentions フィードをそのまま出す）
    const notifBtn = document.createElement('button');
    notifBtn.type = 'button';
    notifBtn.className = 'urouro-notif-btn';
    notifBtn.hidden = true;
    const notifIcon = document.createElement('span');
    notifIcon.className = 'urouro-notif-icon';
    notifIcon.appendChild(createPlazaIcon('icon/bell.png'));
    notifIcon.setAttribute('aria-hidden', 'true');
    const notifBadge = document.createElement('span');
    notifBadge.className = 'urouro-notif-badge';
    notifBadge.hidden = true;
    notifBtn.appendChild(notifIcon);
    notifBtn.appendChild(notifBadge);
    notifBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this._toggleNotifPanel();
    });
    stage.appendChild(notifBtn);
    this.notifBtnEl = notifBtn;
    this.notifBadgeEl = notifBadge;
    const notifPanel = document.createElement('div');
    notifPanel.className = 'urouro-notif-panel';
    notifPanel.hidden = true;
    // パネル内の操作で広場の空きスペース扱いにしない
    notifPanel.addEventListener('click', (e) => e.stopPropagation());
    const notifHeader = document.createElement('div');
    notifHeader.className = 'urouro-notif-header';
    const notifTitle = document.createElement('span');
    notifTitle.className = 'urouro-notif-title';
    const notifClose = document.createElement('button');
    notifClose.type = 'button';
    notifClose.className = 'urouro-notif-close';
    notifClose.textContent = '×';
    notifClose.addEventListener('click', () => this._toggleNotifPanel(false));
    notifHeader.appendChild(notifTitle);
    notifHeader.appendChild(notifClose);
    const notifList = document.createElement('div');
    notifList.className = 'urouro-notif-list';
    notifPanel.appendChild(notifHeader);
    notifPanel.appendChild(notifList);
    stage.appendChild(notifPanel);
    this.notifPanelEl = notifPanel;
    this.notifTitleEl = notifTitle;
    this.notifListEl = notifList;
    this._syncNotifUi();

    // 広場の履歴（右下、投稿ボタンの左。オーバーレイが下から生える位置に合わせて配置。
    // 薄い黒地に投稿者ごとの色で1行ずつ出すだけのオーバーレイ）
    const historyBtn = document.createElement('button');
    historyBtn.type = 'button';
    historyBtn.className = 'urouro-history-btn';
    historyBtn.appendChild(createPlazaIcon('icon/history.png'));
    historyBtn.setAttribute('aria-pressed', 'false');
    historyBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this._toggleHistoryPanel();
    });
    shell.appendChild(historyBtn);
    this.historyBtnEl = historyBtn;
    const historyPanel = document.createElement('div');
    historyPanel.className = 'urouro-history-panel';
    historyPanel.hidden = true;
    // オーバーレイも地面扱い: 余白（パネル自体・一覧の空き部分）
    // クリックは広場の空きスペースクリックと同じキャンセル
    // （他のパネル類を閉じる・ハイタッチ範囲選択のキャンセル等）にする。
    // 履歴自体はオーバーレイ余白クリックでは閉じず、トグル／Esc／
    // 上半分の空きクリックで閉じる。
    // 1行自体のクリックはイベント詳細を開く
    historyPanel.addEventListener('click', (e) => {
      e.stopPropagation();
      const t = e.target;
      if (t === historyPanel
        || t.classList.contains('urouro-history-list')
        || t.classList.contains('urouro-history-empty')) {
        this._cancelPlazaTransientUi({ includeHistory: false });
      }
    });
    // 上端のドラッグハンドル（上下ドラッグで高さ変更。タッチ・マウス両対応。
    // ドラッグ中は地面扱いの余白クリックにしない）
    const historyHandle = document.createElement('div');
    historyHandle.className = 'urouro-history-handle';
    historyHandle.setAttribute('role', 'separator');
    historyHandle.setAttribute('aria-orientation', 'horizontal');
    historyHandle.setAttribute('aria-label', tr('urouro.history.title'));
    historyHandle.tabIndex = 0;
    historyHandle.addEventListener('pointerdown', (e) => this._startHistoryDrag(e));
    historyHandle.addEventListener('pointermove', (e) => this._moveHistoryDrag(e));
    historyHandle.addEventListener('pointerup', (e) => this._endHistoryDrag(e));
    historyHandle.addEventListener('pointercancel', (e) => this._endHistoryDrag(e));
    historyHandle.addEventListener('click', (e) => e.stopPropagation());
    historyHandle.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      e.stopPropagation();
      const stageH = this.stageEl ? this.stageEl.clientHeight : 0;
      const current = this._historyHeight ?? this._defaultHistoryHeight(stageH);
      this._applyHistoryHeight(current + (e.key === 'ArrowUp' ? 24 : -24));
      this._saveHistoryHeight();
    });
    historyPanel.appendChild(historyHandle);
    const historyList = document.createElement('div');
    historyList.className = 'urouro-history-list';
    historyPanel.appendChild(historyList);
    stage.appendChild(historyPanel);
    stage.appendChild(itemBox);
    this.historyPanelEl = historyPanel;
    this.historyListEl = historyList;
    this.historyHandleEl = historyHandle;
    this._loadHistoryHeight();
    const highfiveRange = document.createElement('div');
    highfiveRange.className = 'urouro-highfive-range';
    highfiveRange.hidden = true;
    stage.appendChild(highfiveRange);
    this.highfiveRangeEl = highfiveRange;

    this.shellEl = shell;
    this.stageEl = stage;
    this.emptyHintEl = emptyHint;
    this.emptyTextEl = emptyText;
    this.emptySwitchBtn = emptySwitchBtn;
    this.statusTextEl = statusText;
    this.homeBtn = homeBtn;
    this.globalBtn = globalBtn;
    this.composeBtn = composeBtn;
    this.fullscreenBtn = fullscreenBtn;
    this.actionWrap = actionWrap;
    this.actionBtn = actionBtn;
    this.actionMenu = actionMenu;
    this.actionButtons = actionButtons;
    this.gameWrap = gameWrap;
    this.gameBtn = gameBtn;
    this.gameMenu = gameMenu;
    this.gameButtons = gameButtons;
    this._syncGameMenuButtons();
    this._updateSnowballButton();
    this._updateOmikujiButton();
    this.itemBoxEl = itemBox;
    this.itemBoxTitle = itemBoxTitle;
    this.itemBoxGrid = itemBoxGrid;
    this.itemPagerEl = itemPager;
    this.zukanSortBtn = zukanSortBtn;
    this.itemPrevBtn = itemPrevBtn;
    this.itemNextBtn = itemNextBtn;
    this.itemPageLabelEl = itemPageLabel;
    this.itemBoxEmpty = itemBoxEmpty;
    this.itemBoxShop = itemBoxShop;
    this.uroBalanceEl = uroBalanceEl;
    this.plazaBalanceEl = plazaBalanceEl;
    this.crackerBtn = crackerBtn;
    this.fireworkBtn = fireworkBtn;
    this.bonfireBtn = bonfireBtn;
    this.faceFrameBtn = faceFrameBtn;
    this.faceFrameBtns = faceFrameBtns;
    this.shopPageEl = shopPage;
    this.shopPagerEl = shopPager;
    this.shopPrevBtn = shopPrevBtn;
    this.shopNextBtn = shopNextBtn;
    this.shopDotsEl = shopDots;
    this._shopButtons = {
      cracker: crackerBtn,
      firework: fireworkBtn,
      bonfire: bonfireBtn,
      faceFrameCircle: faceFrameBtns.circle,
      faceFrameStar: faceFrameBtns.star,
      faceFrameHeart: faceFrameBtns.heart
    };
    if (this._shopPageIndex === undefined) this._shopPageIndex = 0;
    this.itemBoxTabs = itemBoxTabs;

    const openGlobalSelector = () => {
      showGlobalRelaySelector(
        this.state || getAppState(),
        this.settingsManager || getSettingsManager()
      );
    };

    homeBtn.addEventListener('click', () => {
      if (!getCurrentPubkey(this.state)) return;
      this.userChoseSource = true;
      this._saveSource('home');
      if (this.source !== 'home') {
        this.source = 'home';
        // 自分で切り替えた回数だけを数える（ログイン直後の自動寄せは数えない）
        this._bumpCounter('scopeToggles');
        this._syncToolbarState();
        this._keepStageAndResubscribe();
      }
    });

    let longPressTimer = null;
    let longPressTriggered = false;
    const cancelLongPress = () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    };
    globalBtn.addEventListener('pointerdown', (e) => {
      if (e.button && e.button !== 0) return;
      longPressTriggered = false;
      cancelLongPress();
      longPressTimer = setTimeout(() => {
        longPressTimer = null;
        longPressTriggered = true;
        openGlobalSelector();
      }, 600);
    });
    globalBtn.addEventListener('pointerup', cancelLongPress);
    globalBtn.addEventListener('pointerleave', cancelLongPress);
    globalBtn.addEventListener('pointercancel', cancelLongPress);
    globalBtn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      cancelLongPress();
      openGlobalSelector();
    });
    globalBtn.addEventListener('click', (e) => {
      if (longPressTriggered) {
        longPressTriggered = false;
        e.preventDefault();
        return;
      }
      this.userChoseSource = true;
      this._saveSource('global');
      if (this.source !== 'global') {
        this.source = 'global';
        this._bumpCounter('scopeToggles');
        this._syncToolbarState();
        this._keepStageAndResubscribe();
      }
    });

    emptySwitchBtn.addEventListener('click', () => {
      this.userChoseSource = true;
      this._saveSource('global');
      if (this.source !== 'global') this._bumpCounter('scopeToggles');
      this.source = 'global';
      this._syncToolbarState();
      this._keepStageAndResubscribe();
    });

    composeBtn.addEventListener('click', () => {
      if (this.speechPanelEl) this.speechPanelEl.hidden = true;
      if (isUrouroComposerOpen()) {
        closeComposerForUrouro();
      } else {
        openComposerForUrouro(this.state || getAppState(), { focus: true });
      }
    });

    fullscreenBtn.addEventListener('click', () => {
      this.setFullscreen(!this.isFullscreen);
    });

    if (typeof ResizeObserver !== 'undefined') {
      try {
        if (this._resizeObserver) this._resizeObserver.disconnect();
        // コールバック内で高さを変えると ResizeObserver loop 警告が出るので、
        // 測定は次フレームへ遅らせる
        this._resizeObserver = new ResizeObserver(() => this._scheduleMeasureStage());
        this._resizeObserver.observe(stage);
        if (typeof document !== 'undefined' && document.body) this._resizeObserver.observe(document.body);
      } catch (_e) { }
    }
  }

  _bindGlobalListeners() {
    if (this._boundListeners || typeof window === 'undefined') return;
    this._boundListeners = true;
    window.addEventListener('resize', this._onResize);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', this._onResize);
    }
    window.addEventListener('keydown', this._onKeyDown, true);
    window.addEventListener('storage', this._onStorageSync);
    window.addEventListener('nokakoi:followsUpdated', this._onFollowsUpdated);
    window.addEventListener('settings:showPetnamesUpdated', this._onShowPetnamesUpdated);
    window.addEventListener('nokakoi:feedsRestarted', this._onFeedsRestarted);
    window.addEventListener('nokakoi:eventPublished', this._onEventPublished);
    window.addEventListener('nokakoi:globalRelayUpdated', this._onGlobalRelayUpdated);
    window.addEventListener('softReloadDone', this._onSoftReloadDone);
    window.addEventListener('urouro:composerStateChanged', this._onComposerStateChanged);
    window.addEventListener('urouro:plazaPublished', this._onPlazaPublished);
    window.addEventListener('i18n:updated', this._onI18nUpdated);
    window.addEventListener('pagehide', this._onPageHide);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibilityChange);
    }
  }

  _updateGlobalButtonLabel() {
    if (!this.globalBtn) return;
    const sm = this.settingsManager || getSettingsManager();
    const pk = getCurrentPubkey(this.state);
    const label = getGlobalButtonDisplayText(sm, pk);
    this.globalBtn.textContent = label || tr('urouro.source.global');
  }

  _saveSource(source) {
    this._savedSource = source;
    try { localStorage.setItem('urouro-source', source); } catch (_e) { }
  }

  /**
   * アクションメニューのホイール式回転を仕込む。マウスホイールと
   * 縦スワイプで順序が循環し、表示窓の外は隠れる。子メニューを
   * 足すときも同じ形でメニューごとに完結させる。
   */
  _setupActionWheel(menuEl, items) {
    if (!menuEl || !Array.isArray(items) || items.length === 0) return;
    const wheel = {
      items,
      start: 0,
      wheelAcc: 0,
      dragAcc: 0,
      pointerId: null,
      lastY: 0,
      dragDistance: 0,
      suppressClickUntil: 0,
      lastTickAt: 0,
      animToken: 0
    };
    this._actionWheel = wheel;

    menuEl.addEventListener('wheel', (e) => {
      if (menuEl.hidden) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : (e.deltaMode === 2 ? 400 : 1);
      const result = actionWheelAccumulate(wheel.wheelAcc, e.deltaY * unit, ACTION_WHEEL_WHEEL_STEP);
      wheel.wheelAcc = result.acc;
      if (result.steps !== 0) this._rotateActionWheel(result.steps);
    }, { passive: false });

    menuEl.addEventListener('pointerdown', (e) => {
      if (menuEl.hidden) return;
      wheel.pointerId = e.pointerId;
      wheel.lastY = e.clientY;
      wheel.dragAcc = 0;
      wheel.dragDistance = 0;
      // キャプチャは押した要素自身に付ける（メニューに付けると click の
      // 宛先が変わってボタンのタップが効かなくなるため）
      try { e.target.setPointerCapture(e.pointerId); } catch (_err) { }
    });
    menuEl.addEventListener('pointermove', (e) => {
      if (wheel.pointerId === null || e.pointerId !== wheel.pointerId) return;
      const dy = e.clientY - wheel.lastY;
      wheel.lastY = e.clientY;
      wheel.dragDistance += Math.abs(dy);
      // 上へスワイプ（dy<0）でアイテムが上へ流れ、先頭が末尾へ回る
      const result = actionWheelAccumulate(wheel.dragAcc, -dy, ACTION_WHEEL_DRAG_STEP_PX);
      wheel.dragAcc = result.acc;
      if (result.steps !== 0) this._rotateActionWheel(result.steps);
    });
    const endDrag = (e) => {
      if (wheel.pointerId === null || (e && e.pointerId !== wheel.pointerId)) return;
      wheel.pointerId = null;
      wheel.dragAcc = 0;
      // ドラッグした場合は直後の click をタップとして扱わない
      if (wheel.dragDistance > 6) wheel.suppressClickUntil = Date.now() + 350;
      wheel.dragDistance = 0;
    };
    menuEl.addEventListener('pointerup', endDrag);
    menuEl.addEventListener('pointercancel', endDrag);
    menuEl.addEventListener('click', (e) => {
      // ピークは合図専用。スワイプの起点にはなるが、タップでは実行しない
      const peek = e.target && typeof e.target.closest === 'function'
        ? e.target.closest('.is-wheel-peek-top') : null;
      if (peek || Date.now() < wheel.suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);

    this._renderActionWheel(0);
  }

  /** ホイールに出すアイテム。季節アクション（雪玉・おみくじ）は条件を満たす時だけ出す */
  _activeWheelItems() {
    const wheel = this._actionWheel;
    if (!wheel) return [];
    const sky = computeSky(new Date());
    const snowing = sky.season === 'snow' && sky.falling;
    // おみくじの期間は結果の決定的判定とそろえて JST で見る
    const omikujiActive = activeSeasonalEventsJst(Date.now()).has('newyear');
    return wheel.items.filter((btn) => {
      if (btn === this.snowballBtn) return snowing;
      if (btn === this.omikujiBtn) return omikujiActive;
      return true;
    });
  }

  _rotateActionWheel(steps) {
    const wheel = this._actionWheel;
    if (!wheel || !steps) return;
    const total = this._activeWheelItems().length;
    if (total <= 1) return;
    // 回し始めたら「回せる」ヒントはもう要らない
    if (this.actionMenu) this.actionMenu.classList.remove('is-wheel-hint');
    wheel.start = actionWheelRotateStart(wheel.start, steps, total);
    this._renderActionWheel(Math.sign(steps));
    const now = Date.now();
    if (now - wheel.lastTickAt >= ACTION_WHEEL_TICK_MIN_MS) {
      wheel.lastTickAt = now;
      playFamicomSfx('urouroWheelTick', { volumeScale: 0.5 });
    }
  }

  _renderActionWheel(direction = 0) {
    const wheel = this._actionWheel;
    const menuEl = this.actionMenu;
    if (!wheel || !menuEl) return;
    const active = this._activeWheelItems();
    const total = active.length;
    if (total > 0) wheel.start = ((wheel.start % total) + total) % total;
    const stageHeight = this.stageEl ? this.stageEl.clientHeight : 0;
    const visible = actionWheelVisibleCount(stageHeight, total);
    const order = actionWheelOrder(total, wheel.start, visible);
    const shown = new Set(order);
    // 窓の裏にまだある時は、窓の直前の1件を上端にピーク表示する
    const peekTopIndex = actionWheelPeekTopIndex(total, wheel.start, visible);
    wheel.peekIndex = peekTopIndex;
    wheel.visibleCount = visible;
    wheel.totalCount = total;
    wheel.items.forEach((btn) => {
      const index = active.indexOf(btn);
      const pos = index >= 0 ? order.indexOf(index) : -1;
      if (shown.has(index)) {
        btn.classList.remove('is-wheel-hidden', 'is-wheel-peek-top');
        btn.style.order = String(pos);
        btn.removeAttribute('aria-hidden');
        btn.removeAttribute('tabindex');
      } else if (index >= 0 && index === peekTopIndex) {
        // ピークは「裏にまだある」合図。タップ・フォーカスは受け付けない
        btn.classList.remove('is-wheel-hidden', 'is-wheel-peek-top');
        btn.classList.add('is-wheel-peek-top');
        btn.style.order = '-1';
        btn.setAttribute('aria-hidden', 'true');
        btn.tabIndex = -1;
        if (typeof document !== 'undefined' && document.activeElement === btn) btn.blur();
      } else {
        btn.classList.add('is-wheel-hidden');
        btn.classList.remove('is-wheel-peek-top');
        btn.style.order = '';
        btn.removeAttribute('aria-hidden');
        btn.removeAttribute('tabindex');
      }
      btn.classList.remove('is-wheel-enter');
    });
    if (direction !== 0 && order.length > 0) {
      const enterIndex = direction > 0 ? order[order.length - 1] : order[0];
      const enterBtn = active[enterIndex];
      if (enterBtn) enterBtn.classList.add('is-wheel-enter');
      menuEl.classList.remove('is-wheel-up', 'is-wheel-down');
      // アニメーションを再発火させる
      void menuEl.offsetWidth;
      menuEl.classList.add(direction > 0 ? 'is-wheel-up' : 'is-wheel-down');
      const token = ++wheel.animToken;
      setTimeout(() => {
        if (wheel.animToken !== token) return;
        menuEl.classList.remove('is-wheel-up', 'is-wheel-down');
        if (enterBtn) enterBtn.classList.remove('is-wheel-enter');
      }, 200);
    }
  }

  _openActionMenu() {
    if (!this.actionMenu || !this.actionBtn) return;
    this._closeGameMenu();
    this.actionMenu.hidden = false;
    this.actionBtn.setAttribute('aria-expanded', 'true');
    this.actionWrap.classList.add('is-open');
    this.actionWrap.classList.remove('is-wheel-settled');
    // 開くアニメーションが終わったら基本のpopを外し、回転アニメーション終了時の
    // 点滅（アニメーション切り替えでpopが再発火する）を防ぐ
    const token = (this._actionOpenToken = (this._actionOpenToken || 0) + 1);
    setTimeout(() => {
      if (this._actionOpenToken === token && this.actionWrap) {
        this.actionWrap.classList.add('is-wheel-settled');
      }
    }, 260);
    // 開き直しは前回の回転位置の続き（ホイールの止まった位置を保つ）
    this._renderActionWheel(0);
    // 窓の裏にまだある時だけ、開いた直後にピークを小さく揺らして
    // 「回せる」ことを伝える（回し始めたら _rotateActionWheel で消える）
    const wheel = this._actionWheel;
    const reducedMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (wheel && wheel.peekIndex >= 0 && !reducedMotion) {
      setTimeout(() => {
        if (this._actionOpenToken !== token || !this.actionMenu || this.actionMenu.hidden) return;
        this.actionMenu.classList.add('is-wheel-hint');
        setTimeout(() => {
          if (this._actionOpenToken === token && this.actionMenu) {
            this.actionMenu.classList.remove('is-wheel-hint');
          }
        }, 760);
      }, 340);
    }
  }

  _closeActionMenu() {
    if (!this.actionMenu || !this.actionBtn) return;
    this.actionMenu.classList.remove('is-wheel-hint');
    this.actionMenu.hidden = true;
    this.actionBtn.setAttribute('aria-expanded', 'false');
    if (this.actionWrap) this.actionWrap.classList.remove('is-open', 'is-wheel-settled');
  }

  _syncGameButtonLiveDot() {
    const live = !!(this._sumoMatch && !this._sumoSessionEnded);
    if (this.gameBtn) this.gameBtn.classList.toggle('is-live', live);
  }

  _syncGameMenuButtons() {
    const practiceBtn = this.gameButtons ? this.gameButtons.get('coinPractice') : null;
    if (practiceBtn) {
      const blockKey = this._coinPracticeBlockKey();
      practiceBtn.disabled = !!blockKey;
      practiceBtn.title = blockKey ? tr(blockKey) : '';
    }
    this._syncGameButtonLiveDot();
  }

  _openGameMenu() {
    if (!this.gameMenu || !this.gameBtn) return;
    this._closeActionMenu();
    this._syncGameMenuButtons();
    this.gameMenu.hidden = false;
    this.gameBtn.setAttribute('aria-expanded', 'true');
    if (this.gameWrap) this.gameWrap.classList.add('is-open');
  }

  _closeGameMenu() {
    if (!this.gameMenu || !this.gameBtn) return;
    this.gameMenu.hidden = true;
    this.gameBtn.setAttribute('aria-expanded', 'false');
    if (this.gameWrap) this.gameWrap.classList.remove('is-open');
  }

  /**
   * アクションは押した瞬間に自分の画面で実行し、エフェメラルで周りへ伝える。
   * 自分のエコーは event id の重複排除で二重実行にならない。
   */
  /** 雪玉ボタンは雪が降っている時だけメニューに出す（降っていない時は消す） */
  _updateSnowballButton() {
    if (!this.snowballBtn) return;
    const cooling = (this._actionCooldownUntil && this._actionCooldownUntil.get('snowball') || 0) > Date.now();
    this.snowballBtn.disabled = cooling;
    this.snowballBtn.title = '';
    if (!this._actionWheel) return;
    // 雪玉が新たに加わった時は、窓の裏（ピークや非表示）に埋もれないよう
    // 窓の中へ入る位置まで回転位置を進める
    const active = this._activeWheelItems();
    const snowIndex = active.indexOf(this.snowballBtn);
    const wasActive = this._snowballWasActive === true;
    this._snowballWasActive = snowIndex >= 0;
    if (snowIndex >= 0 && !wasActive) {
      const total = active.length;
      const stageHeight = this.stageEl ? this.stageEl.clientHeight : 0;
      const visible = actionWheelVisibleCount(stageHeight, total);
      const order = actionWheelOrder(total, this._actionWheel.start, visible);
      if (!order.includes(snowIndex)) {
        this._actionWheel.start = snowIndex;
      }
    }
    this._renderActionWheel(0);
  }

  /** おみくじボタンは正月期間（JST）だけメニューに出す（期間外は消す） */
  _updateOmikujiButton() {
    if (!this.omikujiBtn) return;
    const cooling = (this._actionCooldownUntil && this._actionCooldownUntil.get('omikuji') || 0) > Date.now();
    this.omikujiBtn.disabled = cooling;
    this.omikujiBtn.title = '';
    if (!this._actionWheel) return;
    // おみくじが新たに加わった時は、窓の裏に埋もれないよう窓の中へ入れる
    const active = this._activeWheelItems();
    const omikujiIndex = active.indexOf(this.omikujiBtn);
    const wasActive = this._omikujiWasActive === true;
    this._omikujiWasActive = omikujiIndex >= 0;
    if (omikujiIndex >= 0 && !wasActive) {
      const total = active.length;
      const stageHeight = this.stageEl ? this.stageEl.clientHeight : 0;
      const visible = actionWheelVisibleCount(stageHeight, total);
      const order = actionWheelOrder(total, this._actionWheel.start, visible);
      if (!order.includes(omikujiIndex)) {
        this._actionWheel.start = omikujiIndex;
      }
    }
    this._renderActionWheel(0);
  }

  /** 雪玉: 向いている側の近い人を狙い、向きと距離をタグに載せて投げる */
  _performSnowball() {
    const sky = computeSky(new Date());
    if (!(sky.season === 'snow' && sky.falling)) return;
    let dirX = 1;
    let dirY = 0;
    let dist = 220;
    const self = this.engine && this._equipmentPubkey
      ? this.engine.avatars.get(this._equipmentPubkey) : null;
    let best = null;
    if (self) {
      dirX = self.facing || 1;
      // 向いている側で一番近い人を狙う（いなければ向いている方向へ）
      let bestDist = Infinity;
      for (const av of this.engine.avatars.values()) {
        if (av.pubkey === self.pubkey || av.state === 'leaving') continue;
        const dx = av.x - self.x;
        const dy = av.y - self.y;
        const d = Math.hypot(dx, dy);
        if (d < 60 || d > 420) continue;
        if (dx * dirX < 0) continue;
        if (d < bestDist) { bestDist = d; best = { dx, dy, d, pubkey: av.pubkey }; }
      }
      if (best) {
        dirX = best.dx / best.d;
        dirY = best.dy / best.d;
        dist = Math.round(best.d);
      }
    }
    const tags = [
      ['dir', `${dirX.toFixed(3)},${dirY.toFixed(3)}`],
      ['dist', String(dist)]
    ];
    const actionOptions = { snowballDir: { x: dirX, y: dirY }, snowballDist: dist };
    if (best && best.pubkey) {
      // 狙った相手を載せる。相手の画面でもその人の場所へ着弾する（ハイタッチの要領）
      tags.push(['p', best.pubkey]);
      actionOptions.snowballTarget = best.pubkey;
    }
    this._performAction('snowball', tags, actionOptions);
  }

  async _performAction(action, extraTags = [], actionOptions = null) {
    if (this._disposed) return;
    const state = this.state || getAppState();
    const myPubkey = getCurrentPubkey(state);
    if (!state || !myPubkey || !UROURO_ACTIONS[action]) return;
    const now = Date.now();
    if (!this._actionCooldownUntil) this._actionCooldownUntil = new Map();
    if ((this._actionCooldownUntil.get(action) || 0) > now) return;
    this._actionCooldownUntil.set(action, now + UROURO_ACTIONS[action].cooldownMs);
    // 遊び方カウンタ: 自分が実行したアクションだけを数える（伝播・連鎖の
    // 受動側はここを通らない）。署名の成否によらず自分の画面では実行される
    const actionCounterKey = ACTION_COUNTER_KEYS[action];
    if (actionCounterKey) this._bumpCounter(actionCounterKey);
    this._recordVisitToday();
    if (PHASE_COUNTED_ACTIONS.has(action)) this._countPlayActivity();
    if (action === 'omikuji' || action === 'anchor') this._checkAchievements();
    const btn = this.actionButtons ? this.actionButtons.get(action) : null;
    if (btn) {
      btn.disabled = true;
      setTimeout(() => {
        // 雪玉は天気で有効・無効が変わるので、戻すときも天気を見て決める
        if (action === 'snowball') this._updateSnowballButton();
        else if (action === 'omikuji') this._updateOmikujiButton();
        else btn.disabled = false;
      }, UROURO_ACTIONS[action].cooldownMs);
    }

    let signed = null;
    try {
      signed = await signEventWithMode(state, {
        kind: UROURO_ACTION_KIND,
        created_at: Math.floor(now / 1000),
        tags: [['t', UROURO_T_TAG], ['action', action], ...extraTags],
        content: ''
      });
    } catch (_e) { }

    if (signed && signed.id) {
      // 即時実行（署名済みイベントをローカルで先に処理し、エコーは重複排除される）
      if (this.engine) {
        this.engine.handleEvent(signed, Date.now());
        this._requestProfileForPubkey(myPubkey);
        this._syncUiAfterStep();
      }
      try {
        const writeRelays = getWriteRelays(state.relays) || [];
        if (state.pool && writeRelays.length > 0) {
          // kind を許可していないリレーは blocked で reject する。アクションは
          // 届く範囲で届けばよいので、未処理 rejection にせず静かに捨てる
          const pubs = state.pool.publish(writeRelays, signed);
          for (const pub of (Array.isArray(pubs) ? pubs : [pubs])) {
            if (pub && typeof pub.catch === 'function') pub.catch(() => { });
          }
        }
      } catch (_e) { }
    } else if (this.engine) {
      // 署名できなくても自分の画面では動く（周りには届かない）
      this.engine.handleAction(myPubkey, action, Date.now(), actionOptions || {});
      this._syncUiAfterStep();
    }
  }

  // --- 装備ドロップ ---
  // ドロップは端末ローカルで、拾うと即装備。装備の見た目は kind:30078
  // d=urouro/profile で公開し（既定ON・設定なし）、他人の装備もそれで見る。

  _isReadOnly() {
    try {
      return !!isReadOnlyAccount(this.state || getAppState());
    } catch (_e) {
      return false;
    }
  }

  /** 自分の装備状態を読み込み、エンジンへ反映する（アカウント切替にも追従） */
  _ensureOwnEquipment() {
    const pk = getCurrentPubkey(this.state || getAppState());
    if (pk !== this._equipmentPubkey) {
      if (this._equipmentPublishTimer) {
        clearTimeout(this._equipmentPublishTimer);
        this._equipmentPublishTimer = null;
      }
      if (this._equipmentBatchTimer) {
        clearTimeout(this._equipmentBatchTimer);
        this._equipmentBatchTimer = null;
      }
      this._equipmentPublishDirty = false;
      this._equipmentPubkey = pk;
      // アカウント切替も「入場」として扱い、おかえりブーストの判定をやり直す
      this._returnBoostEntryAt = Date.now();
      this._returnBoostUntil = 0;
      if (this._returnBoostTimer) {
        clearTimeout(this._returnBoostTimer);
        this._returnBoostTimer = null;
      }
      this._equipment = { equipped: {}, owned: [], uro: { earned: 0, spent: 0 }, achievements: [], counters: {}, coinEvents: { results: {} }, coinPractice: {}, plazaPostReward: {}, investment: {}, lottery: { months: {} }, visitDays: [], weekdayMedal: { cycles: 0, since: '2027-01-04' }, investmentMonthly: {}, lotteryCumulative: { months: {} }, faceFrame: { owned: [], current: 'square' }, updatedAt: 0 };
      if (pk) {
        try {
          const raw = localStorage.getItem(urouroEquipmentStorageKey(pk));
          if (raw) {
            const parsed = JSON.parse(raw);
            const localVisitDays = sanitizeVisitDays(parsed && parsed.visitDays);
            this._equipment = {
              equipped: sanitizeEquipped(parsed && parsed.equipped),
              owned: sanitizeOwned(parsed && parsed.owned),
              uro: sanitizeUro(parsed && parsed.uro),
              achievements: sanitizeAchievements(parsed && parsed.achievements),
              counters: sanitizeCounters(parsed && parsed.counters),
              coinEvents: sanitizeCoinEvents(parsed && parsed.coinEvents),
              coinPractice: sanitizeCoinPractice(parsed && parsed.coinPractice),
              plazaPostReward: sanitizePlazaPostReward(parsed && parsed.plazaPostReward),
              investment: sanitizeInvestment(parsed && parsed.investment),
              lottery: sanitizeLottery(parsed && parsed.lottery),
              visitDays: localVisitDays,
              weekdayMedal: normalizeWeekdayMedal(localVisitDays, parsed && parsed.weekdayMedal),
              investmentMonthly: refreshInvestmentMonthly(
                parsed && parsed.investmentMonthly,
                parsed && parsed.investment
              ),
              lotteryCumulative: refreshLotteryCumulative(
                parsed && parsed.lotteryCumulative,
                parsed && parsed.lottery
              ),
              faceFrame: sanitizeFaceFrame(parsed && parsed.faceFrame),
              updatedAt: Number(parsed && parsed.updatedAt) || 0
            };
          }
        } catch (_e) { }
      }
      this._applyOwnEquipment();
      // 記録パックの月集計・累計を現在の記録で更新する（12月分の拾い上げ）
      this._refreshRecords();
      if (pk) this._syncOwnEquipment();
    }
    if (this.engine) {
      // 読み取り専用・未ログインではドロップは見えるが拾えない
      this.engine.setSelfPubkey(pk && !this._isReadOnly() ? pk : '');
    }
    this._syncDropLeader();
    this._maybeStartCoinEventTest();
  }

  /**
   * 同じブラウザで複数窓を開いているとき、ドロップの抽選・拾いを担当する窓を1つに絞る。
   * 拾える窓（ログイン中・読み取り専用でない）だけが担当を競い、担当でない窓では
   * ドロップの出現・拾い・寿命と表示を止める。拾えない窓は競わず、従来どおり表示だけする
   */
  _syncDropLeader() {
    if (!this.engine) return;
    const eligible = !!this.active
      && !!this._equipmentPubkey
      && !this._isReadOnly()
      && !(typeof document !== 'undefined' && document.hidden);
    if (!eligible) {
      if (this._dropLeader) this._dropLeader.stop();
      this.engine.setDropLeaderEnabled(true);
      return;
    }
    if (!this._dropLeader) {
      this._dropLeader = new DropLeader({
        onChange: (isLeader) => {
          if (this.engine) this.engine.setDropLeaderEnabled(isLeader);
        }
      });
    }
    this._dropLeader.start();
    this.engine.setDropLeaderEnabled(this._dropLeader.isLeader);
  }

  _saveOwnEquipment() {
    if (!this._equipmentPubkey) return;
    try {
      localStorage.setItem(
        urouroEquipmentStorageKey(this._equipmentPubkey),
        JSON.stringify(this._equipment)
      );
    } catch (_e) { }
  }

  _applyOwnEquipment() {
    if (this.engine && this._equipmentPubkey) {
      this.engine.setAvatarEquipment(this._equipmentPubkey, this._equipment.equipped);
      this.engine.setAvatarFaceFrame(this._equipmentPubkey, sanitizeFaceFrame(this._equipment.faceFrame).current);
      this.engine.setOwnedItems(this._equipment.owned, this._equipment.equipped);
    }
    this._updateUroBalanceUi(uroBalance(this._equipment.uro));
    if (this.itemBoxEl && !this.itemBoxEl.hidden) {
      this._renderItemBox();
    }
  }

  // わかり手レベル（同期カウンタ＋所持＋実績数から算出。保存しない）
  _wakariLevel() {
    const ach = (this._achievements && this._achievementsPubkey === this._equipmentPubkey)
      ? this._achievements : null;
    const counters = mergeCounters(
      this._equipment.counters, ach ? ach.counters : null
    );
    const achievementIds = new Set([
      ...(this._equipment.achievements || []),
      ...(ach ? Object.keys(ach.unlocked) : [])
    ]);
    return computeWakariLevel(
      counters,
      (this._equipment.owned || []).length,
      achievementIds.size
    );
  }

  // レベルが上がったら頭上にポップアップ（初回表示では出さない）
  _checkLevelUp(level) {
    if (!this._equipmentPubkey) return;
    if (this._wakariLevelPubkey !== this._equipmentPubkey) {
      this._wakariLevelPubkey = this._equipmentPubkey;
      this._wakariLevelSeen = level;
      return;
    }
    if (level > (this._wakariLevelSeen || 0)) {
      const self = this.engine ? this.engine.avatars.get(this._equipmentPubkey) : null;
      if (self && this.renderer && this.active) {
        this.renderer.showPickup(
          self.x, self.y, '⭐', tr('urouro.levelUp', { level })
        );
      }
    }
    this._wakariLevelSeen = Math.max(this._wakariLevelSeen || 0, level);
  }

  // ウーロ残高の表示（アイテムボックス最下行＋広場右上）
  _updateUroBalanceUi(balance) {
    const wakari = this._equipmentPubkey ? this._wakariLevel() : null;
    if (wakari) this._checkLevelUp(wakari.level);
    const makeCoin = () => {
      const coinImg = document.createElement('img');
      coinImg.className = 'urouro-uro-coin';
      coinImg.src = URO_COIN_IMAGE_SRC;
      coinImg.alt = '';
      return coinImg;
    };
    if (this.uroBalanceEl) {
      // かばん最下行は残高だけ。レベルとシャワー今月集計は実績タブと
      // 広場右上に出ているので、ここでは出さずパネルの高さを稼ぐ
      this.uroBalanceEl.replaceChildren();
      const balanceText = document.createElement('span');
      balanceText.textContent = `${balance.toLocaleString()} ${tr('urouro.uroUnit')}`;
      this.uroBalanceEl.appendChild(makeCoin());
      this.uroBalanceEl.appendChild(balanceText);
    }
    if (this.plazaBalanceEl) {
      const show = !!this._equipmentPubkey;
      this.plazaBalanceEl.hidden = !show;
      // ドロップ率アップ中はコインがたまに輝く（ヒント演出）
      this.plazaBalanceEl.classList.toggle(
        'is-boosted',
        show && hasLocalActivity(this._equipmentPubkey)
      );
      if (show) {
        this.plazaBalanceEl.replaceChildren();
        if (wakari) {
          const levelText = document.createElement('span');
          levelText.className = 'urouro-wakari-level';
          levelText.textContent = tr('urouro.levelShort', { level: wakari.level });
          this.plazaBalanceEl.appendChild(levelText);
        }
        const amount = document.createElement('span');
        amount.textContent = balance.toLocaleString();
        this.plazaBalanceEl.appendChild(makeCoin());
        this.plazaBalanceEl.appendChild(amount);
      }
    }
  }

  _onPickup(itemId, drop = null) {
    if (!this._equipmentPubkey) return;
    const self = this.engine ? this.engine.avatars.get(this._equipmentPubkey) : null;

    // 年末宝くじ: 拾ったらその日の1枚として記録する（1日1枚まで）
    if (itemId === LOTTERY_DROP_ID) {
      if (this._isReadOnly()) return;
      const config = lotteryConfigAt(Date.now());
      const result = recordLotteryDrop(this._equipment.lottery, this._equipmentPubkey, Date.now(), config);
      if (!result.ticket) return;
      this._equipment.lottery = result.lottery;
      this._equipment.updatedAt = Date.now();
      this._saveOwnEquipment();
      this._scheduleEquipmentPublish();
      try {
        if (this.active && !(typeof document !== 'undefined' && document.hidden)) {
          playFamicomSfx('urouroLotteryGet', { volumeScale: 0.6 });
        }
      } catch (_e) { }
      if (self && this.renderer) {
        this.renderer.showPickup(self.x, self.y, '🎫', tr('urouro.lottery.gotDrop', { number: result.ticket.n }));
      }
      this._updateSky();
      this._syncUiAfterStep();
      return;
    }

    // ウーロコイン: 残高に加算するだけ
    if (itemId === URO_COIN_DROP_ID) {
      const amount = Math.max(1, Math.floor(Number(drop && drop.amount) || 1));
      this._gainUro(amount);
      if (amount >= 3) {
        markActivityCoinClaimed(this._equipmentPubkey);
        this._updateSky();
      }
      this._playPickupSound();
      if (self && this.renderer) {
        this.renderer.showPickup(self.x, self.y, '🪙', tr('urouro.uroGain', { amount }));
      }
      this._checkAchievements();
      this._syncUiAfterStep();
      return;
    }

    const item = getUrouroItem(itemId);
    if (!item) return;
    const ach = this._ensureAchievements();
    if (ach) {
      ach.counters.pickups = (ach.counters.pickups || 0) + 1;
      this._saveAchievements();
    }

    // 重複アイテムは装備を変えず、ウーロに変換する
    if (this._equipment.owned.includes(item.id)) {
      const amount = duplicateUroValue(item);
      this._gainUro(amount);
      if (item.slot === 'companion') {
        clearLocalActivity(this._equipmentPubkey);
        this._updateSky();
      }
      this._playPickupSound();
      if (self && this.renderer) {
        this.renderer.showPickup(
          self.x, self.y, item.emoji,
          `${tr(`urouro.item.${item.id}`)} → ${tr('urouro.uroGain', { amount })}`
        );
      }
      this._checkAchievements();
      this._syncUiAfterStep();
      return;
    }

    this._equipment.equipped = { ...this._equipment.equipped, [item.slot]: item.id };
    this._equipment.owned = [...this._equipment.owned, item.id];
    this._equipment.updatedAt = Date.now();
    this._saveOwnEquipment();
    this._applyOwnEquipment();
    this._scheduleEquipmentPublish();
    this._sendEquipAction();
    if (item.slot === 'companion') {
      clearLocalActivity(this._equipmentPubkey);
      this._updateSky();
    }
    this._playPickupSound();
    if (self && this.renderer) {
      this.renderer.showPickup(self.x, self.y, item.emoji, tr(`urouro.item.${item.id}`));
    }
    this._checkAchievements();
    this._syncUiAfterStep();
  }

  // ---- うろずもう（試作・βのみ） ----
  // ゲーセン方式: 開くとまずNPC戦（ステージ制・初戦プレイ料2ウーロ）が始まる。
  // 観戦者が「乱入」すると今のNPC戦は中断されて即対人戦になる（列が
  // いる場合は先頭から順に即乱入戦）。対人戦中の乱入は順番待ちの列に
  // 入り、勝者は残って列の先頭と次に戦う。
  // 列が空なら勝者は次ステージのNPCと戦い、横綱に勝ったらクリアで終了。
  // NPCが勝って列も空なら筐体は終了する。乱入者は対戦開始時にプレイ料を払う。
  // 合図は kind:20778 の action=sumo、sumo タグに局面を載せる。
  // start:<筐体ID>:<主の名前>(送信者 vs NPC) / join:<筐体ID>:<時刻36進>:<名前> /
  // leave:<筐体ID> / quit:<試合ID> / hand:<試合ID>:<turn>:<hand> /
  // state:<筐体ID>:<確定状態>（主だけが送る） / probe（稼働中の筐体を尋ねる）
  // 筐体を開始した人が主。主が列（pubkey＋表示名）と次試合の組み合わせを
  // 確定して state 合図で配り、他の端末はそれに従う。乱入・離脱は主への
  // 申告で、列への反映は主の確定合図で起きる。これでリレーが分かれて
  // 相手が見えない人でも「前に1人待ってる」と名前が分かる。
  // 主が落ちたら筐体終了（割り切り）。手の解決は決定的ロジックのまま。
  // 同時に進める試合は広場で1つだけ。

  // パネルの表示・非表示はここを通す（ダッキングとBGMの連動を漏らさない）
  _setSumoPanelVisible(visible, { resumeJukebox = true } = {}) {
    if (this.sumoPanelEl) this.sumoPanelEl.hidden = !visible;
    // ゲーセンパネル中は他の広場の音を小さくする
    setUrouroSfxDucked(!!visible);
    this._syncSumoBgm(resumeJukebox);
  }

  // うろずもうBGM: タイトル・アトラクト・探索中は無音。コイン投入（試合開始）から
  // ステージ1〜5・乱入対人戦・勝利／ゲームオーバージングル・エンディング・
  // コンティニュー（旧4ch曲）を切り替える。
  // 曲再生は全体で1つだけ（startSfxSongPlayback が前の曲を止める）なので、
  // ジュークボックスとは同時には鳴らない。鳴っていた曲は一時停止扱いに
  // して、BGMが止まったら頭から戻す。BGM中に入ったリクエストはキューに
  // 溜めて、止まってから流す。
  _toggleSumoBgm() {
    this._sumoBgmMuted = !this._sumoBgmMuted;
    try {
      localStorage.setItem(UROURO_SUMO_BGM_KEY, this._sumoBgmMuted ? 'off' : 'on');
    } catch (_e) { }
    this._syncSumoBgm();
    this._renderSumoPanel();
  }

  _resolveSumoBgmCue() {
    const visible = !!(this.sumoPanelEl && !this.sumoPanelEl.hidden);
    if (!visible || this._sumoBgmMuted) return null;
    if (this._sumoAttractMatch || this._sumoSearching) return null;
    if (this._sumoCoinConfirm === 'cabinet') return null;
    if (this._sumoCoinConfirm === 'continue') {
      return { id: 'continue', key: `continue:${this._sumoCabinetId || ''}` };
    }
    const match = this._sumoMatch;
    if (!match) {
      if (this._sumoGameOver) {
        return { id: 'gameover', key: `gameover:${this._sumoCabinetId || ''}` };
      }
      return null;
    }
    if (!match.finished) {
      const isNpc = match.players.includes(SUMO_NPC_ID);
      const id = isNpc ? sumoBgmIdForStage(this._sumoStage) : 'intrude';
      return { id, key: `${id}:${match.matchId}` };
    }
    if (this._sumoCleared) {
      if (this._sumoClearFanfareActive()) {
        return { id: 'victory', key: `victory:${match.matchId}` };
      }
      return { id: 'ending', key: `ending:${this._sumoCabinetId || match.matchId}` };
    }
    if (this._sumoGameOver) {
      return { id: 'gameover', key: `gameover:${this._sumoCabinetId || match.matchId}` };
    }
    if (this._sumoContinueCount > 0) {
      return { id: 'continue', key: `continue:${this._sumoCabinetId || ''}` };
    }
    if (this._sumoSessionEnded) return null;
    const isNpc = match.players.includes(SUMO_NPC_ID);
    if (match.kimarite === 'cancel') return null;
    if (match.winner === 'draw') {
      return isNpc ? null : { id: 'intrude', key: `intrude:${match.matchId}` };
    }
    const winnerPk = match.players[match.winner];
    if (winnerPk && winnerPk !== SUMO_NPC_ID) {
      return { id: 'victory', key: `victory:${match.matchId}` };
    }
    return null;
  }

  _stopSumoBgmPlayback(resumeJukebox = true, preserveSuspended = false) {
    this._sumoBgmOn = false;
    this._sumoBgmKey = null;
    this._sumoBgmTrackId = null;
    // 自分のBGMだけ止める（別の曲が割り込んでいたら触らない）
    if (isSfxSongPlaybackWithButton(this.sumoBgmBtnEl)) stopSfxSongPlayback();
    const suspended = this._jukeboxSuspendedBySumo;
    if (!preserveSuspended) this._jukeboxSuspendedBySumo = null;
    if (resumeJukebox && suspended && this._jukeboxCurrent === suspended) {
      // 一時停止していた曲を頭から戻す（キューはその後ろに残る）
      this._jukeboxCurrent = null;
      this._jukeboxQueue.unshift(suspended);
      this._startNextJukebox();
    } else if (resumeJukebox && !this._jukeboxCurrent && this._jukeboxQueue.length > 0) {
      // BGM中に溜まったリクエストを流し始める
      this._startNextJukebox();
    }
    this._syncJukeboxUi();
  }

  _syncSumoBgm(resumeJukebox = true) {
    const cue = this._resolveSumoBgmCue();
    if (!cue || !isFamicomSfxEnabled() || !isFamicomSfxKindEnabled('urouroSumoBgm')) {
      // 敗北後の無音の間は、ジュークボックスも戻さない
      const continueDelay = this._sumoContinueDelayActive();
      if (this._sumoBgmOn
        || (!continueDelay && resumeJukebox && this._jukeboxSuspendedBySumo)) {
        this._stopSumoBgmPlayback(continueDelay ? false : resumeJukebox, continueDelay);
      }
      return;
    }
    if (!this.sumoBgmBtnEl) return;
    if (this._sumoBgmOn && this._sumoBgmKey === cue.key) return;
    const song = getSumoBgmSong(cue.id);
    if (!song) return;
    // 譲るタイマーがBGMをフェードして次曲を始めないよう止めておく
    if (this._jukeboxAdvanceTimer) clearTimeout(this._jukeboxAdvanceTimer);
    if (this._jukeboxFadeTimer) clearTimeout(this._jukeboxFadeTimer);
    this._jukeboxAdvanceTimer = null;
    this._jukeboxFadeTimer = null;
    const wasOn = this._sumoBgmOn;
    const started = startSfxSongPlayback(song, this.sumoBgmBtnEl, { volume: 0.45 });
    if (!started) {
      if (wasOn) this._stopSumoBgmPlayback(resumeJukebox);
      return;
    }
    this._sumoBgmOn = true;
    this._sumoBgmKey = cue.key;
    this._sumoBgmTrackId = cue.id;
    if (!wasOn) {
      this._jukeboxSuspendedBySumo = this._jukeboxCurrent || null;
      this._syncJukeboxUi();
    }
  }

  _openSumoPanel() {
    if (!this.sumoPanelEl) return;
    // うろずもうを選んだら他のパネルは閉じる（アクションメニュー含む）。
    // 履歴オーバーレイだけは自動で閉じない（うろずもうの下の層に残る）
    this._closePlazaPanels({ keepHistory: true });
    // 終了した筐体の決着演出は、閉じて開き直しても残さない
    // （捨てる前に、自分の負けか観戦だったかで権利を確定する）。
    // 表示・BGM同期より先に済ませて、古い決着BGMが一瞬鳴らないようにする
    this._sumoUpdateContinueStage();
    this._sumoDiscardFinishedMatch();
    // 進行中・次試合待ちの筐体があれば、それを観戦（または参加）する。
    // 無ければ、まず「probe」で稼働中の筐体がないか尋ね、主の状態再送を
    // 少し待ってから自分のNPC戦を始める（開始合図を取りこぼしても合流できる）。
    // 探している間も土俵（NPC同士のプレビュー）を出し、放置が続けば
    // アトラクト（NPC同士の無音デモ＋「挑戦者求む！」）へ移る。
    const shouldProbe = !this._sumoMatch || this._sumoSessionEnded;
    if (shouldProbe) this._sumoSearching = true;
    this._setSumoPanelVisible(true);
    if (shouldProbe) {
      this._sendSumoSignal('probe');
      if (this._sumoProbeTimer) clearTimeout(this._sumoProbeTimer);
      this._sumoProbeTimer = setTimeout(() => {
        this._sumoProbeTimer = null;
        this._sumoSearching = false;
        if (this.sumoPanelEl && !this.sumoPanelEl.hidden
          && (!this._sumoMatch || this._sumoSessionEnded)
          && !this._sumoAttractMatch) {
          // いきなり徴収せず、土俵と一緒にコイン投入の確認を出す。
          // 直前の決着画面は捨てて、演出が再生されないようにする
          this._sumoUpdateContinueStage();
          this._sumoDiscardFinishedMatch();
          this._sumoCoinConfirm = this._sumoContinueStage ? 'continue' : 'cabinet';
        }
        this._renderSumoPanel();
      }, SUMO_PROBE_TIMEOUT_MS);
      this._sumoScheduleAttract();
    } else {
      this._sumoStopAttract();
    }
    this._renderSumoPanel();
  }

  _sumoIsIdleCabinet() {
    return !this._sumoMatch || !!this._sumoSessionEnded;
  }

  _sumoClearFanfareActive(now = Date.now()) {
    return !!(this._sumoCleared && this._sumoClearFanfareUntil && now < this._sumoClearFanfareUntil);
  }

  _sumoStopClearFanfare() {
    this._sumoClearFanfareUntil = 0;
    if (this._sumoClearFanfareTimer) {
      clearTimeout(this._sumoClearFanfareTimer);
      this._sumoClearFanfareTimer = null;
    }
  }

  _sumoEnterClearState() {
    if (this._sumoAttractIdleTimer) {
      clearTimeout(this._sumoAttractIdleTimer);
      this._sumoAttractIdleTimer = null;
    }
    this._sumoClearFanfareUntil = Date.now() + SUMO_CLEAR_FANFARE_MS;
    if (this._sumoClearFanfareTimer) clearTimeout(this._sumoClearFanfareTimer);
    this._sumoClearFanfareTimer = setTimeout(() => {
      this._sumoClearFanfareTimer = null;
      this._sumoClearFanfareUntil = 0;
      this._renderSumoPanel();
    }, SUMO_CLEAR_FANFARE_MS);
  }

  // 誰も遊んでいない／「もう一回」待ちのまま放置されたらアトラクトへ。
  // 全制覇クリア画面はエンディング曲を最後まで聴けるよう自動では戻さない。
  // 操作（コイン確認・やめておく等）で放置タイマーは張り直す
  // 筐体終了後アトラクトまでの待ち。コンティニュー時は無音の間と
  // カウントダウン、GAME OVER表示が終わるまで切り替えない
  // （主・非主のどちらで終了を受けても同じ長さにする）
  _sumoAttractDelayAfterFinish() {
    return this._sumoContinueStage && !this._sumoCleared
      ? SUMO_CONTINUE_DELAY_MS + SUMO_CONTINUE_START * SUMO_CONTINUE_TICK_MS + SUMO_GAME_OVER_MS
      : SUMO_ATTRACT_IDLE_MS;
  }

  _sumoScheduleAttract(force = false, delayMs = SUMO_ATTRACT_IDLE_MS) {
    if (!this.sumoPanelEl || this.sumoPanelEl.hidden) return;
    if (this._sumoCleared) return;
    if (!this._sumoIsIdleCabinet() || this._sumoAttractMatch) return;
    if (this._sumoAttractIdleTimer && !force) return;
    if (this._sumoAttractIdleTimer) clearTimeout(this._sumoAttractIdleTimer);
    this._sumoAttractIdleTimer = setTimeout(() => {
      this._sumoAttractIdleTimer = null;
      this._sumoStartAttract();
    }, delayMs);
  }

  _sumoStopAttract() {
    if (this._sumoAttractIdleTimer) {
      clearTimeout(this._sumoAttractIdleTimer);
      this._sumoAttractIdleTimer = null;
    }
    if (this._sumoAttractTimer) {
      clearTimeout(this._sumoAttractTimer);
      this._sumoAttractTimer = null;
    }
    if (this._sumoAttractSlideTimer) {
      clearTimeout(this._sumoAttractSlideTimer);
      this._sumoAttractSlideTimer = null;
    }
    this._sumoAttractMatch = null;
    this._sumoAttractStages = null;
    this._sumoAttractSlide = 0;
    this._sumoStopContinueCountdown();
    this._sumoClearStageBanner();
    this._sumoStopClearFanfare();
  }

  // アトラクト開始: NPC同士が音なしで戦い、中央に「挑戦者求む！」。
  // 実試合とは分離し、合図・報酬・記録は一切出さない。
  // コインを入れればそのまま自分のNPC戦が始まる
  _sumoStartAttract() {
    if (!this.sumoPanelEl || this.sumoPanelEl.hidden) return;
    if (!this._sumoIsIdleCabinet() || this._sumoAttractMatch) return;
    if (this._sumoAttractIdleTimer) {
      clearTimeout(this._sumoAttractIdleTimer);
      this._sumoAttractIdleTimer = null;
    }
    const hadGameOver = !!this._sumoGameOver;
    this._sumoUpdateContinueStage();
    if (hadGameOver) this._sumoContinueStage = null;
    this._sumoDiscardFinishedMatch();
    this._sumoStopContinueCountdown();
    this._sumoSearching = false;
    // NPCに負けた後の放置でも、コンティニューの権利は消さない
    this._sumoCoinConfirm = this._sumoContinueStage ? 'continue' : 'cabinet';
    this._sumoAttractSlide = 0;
    this._sumoNewAttractMatch();
    this._sumoScheduleAttractSlide();
    this._renderSumoPanel();
  }

  // 中央表示を順に切り替える: 挑戦者求む！→三すくみ→なにもしない3回で不戦敗
  _sumoScheduleAttractSlide() {
    if (this._sumoAttractSlideTimer) clearTimeout(this._sumoAttractSlideTimer);
    this._sumoAttractSlideTimer = setTimeout(() => {
      this._sumoAttractSlideTimer = null;
      if (!this._sumoAttractMatch || !this.sumoPanelEl || this.sumoPanelEl.hidden) return;
      this._sumoAttractSlide = ((this._sumoAttractSlide || 0) + 1) % SUMO_ATTRACT_SLIDES;
      this._renderSumoPanel();
      this._sumoScheduleAttractSlide();
    }, SUMO_ATTRACT_SLIDE_MS);
  }

  // アトラクト中央の表示。投げ裏技（なにもしない側の投げ）は書かない
  _sumoAttractOverlayHtml() {
    const slide = this._sumoAttractSlide || 0;
    if (slide === 1) {
      // 三すくみを円形に: つっぱり＞がっぷり＞いなす＞つっぱり。
      // 矢印はチップの外周を回し（案A）、色は勝つ手の色にする。
      // 中央ラベル・ピルと重ならず、矢じりも隠れない
      const chip = (hand) => `<span class="urouro-sumo-attract-chip is-${hand}">`
        + `${escapeHtml(tr(`urouro.sumo.${hand}`))}</span>`;
      const marker = (hand, color) => `<marker id="sumo-attract-arrow-${hand}"`
        + ` viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4.5" markerHeight="4.5"`
        + ` orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${color}"></path></marker>`;
      const arrow = (hand, d) => `<path class="is-${hand}" d="${d}"`
        + ` marker-end="url(#sumo-attract-arrow-${hand})"></path>`;
      return `<div class="urouro-sumo-attract-cycle" role="img"`
        + ` aria-label="${escapeHtml(tr('urouro.sumo.attractCycle'))}">`
        + `<svg class="urouro-sumo-attract-arrows" viewBox="0 0 220 148" aria-hidden="true">`
        + `<defs>${marker('tsuppari', '#f87171')}${marker('gappuri', '#60a5fa')}`
        + `${marker('inasu', '#34d399')}</defs>`
        + arrow('tsuppari', 'M152 24 Q194 38 190 77')
        + arrow('gappuri', 'M162 121 Q110 142 58 121')
        + arrow('inasu', 'M30 77 Q26 38 68 24')
        + `</svg>`
        + chip('tsuppari') + chip('gappuri') + chip('inasu')
        + `<span class="urouro-sumo-attract-cycle-label">`
        + `${escapeHtml(tr('urouro.sumo.attractCycle'))}</span>`
        + `</div>`;
    }
    if (slide === 2) {
      return `<p class="urouro-sumo-attract-call is-note">`
        + `${escapeHtml(tr('urouro.sumo.attractIdle'))}</p>`;
    }
    return `<p class="urouro-sumo-attract-call">${escapeHtml(tr('urouro.sumo.attract'))}</p>`;
  }

  _sumoNewAttractMatch() {
    const pairs = [[1, 3], [2, 4], [3, 5], [5, 2], [4, 1]];
    this._sumoAttractRound = (this._sumoAttractRound || 0) + 1;
    this._sumoAttractStages = pairs[(this._sumoAttractRound - 1) % pairs.length];
    this._sumoAttractMatch = createSumoMatch(
      `attract-${this._sumoAttractRound}`, SUMO_NPC_ID, SUMO_NPC_ID, Date.now());
    if (this._sumoAttractTimer) clearTimeout(this._sumoAttractTimer);
    this._sumoAttractTimer = setTimeout(
      () => this._sumoAttractTick(), SUMO_ATTRACT_TURN_MS);
  }

  _sumoAttractTick() {
    this._sumoAttractTimer = null;
    if (!this._sumoAttractMatch || !this.sumoPanelEl || this.sumoPanelEl.hidden
      || !this._sumoIsIdleCabinet()) {
      this._sumoStopAttract();
      return;
    }
    if (this._sumoAttractMatch.finished) {
      this._sumoNewAttractMatch();
      this._renderSumoPanel();
      return;
    }
    const match = this._sumoAttractMatch;
    const stages = this._sumoAttractStages || [1, 3];
    const prev = match.lastResult ? match.lastResult.hands : [null, null];
    const hands = [0, 1].map(i => sumoNpcHand(
      `${match.matchId}-${i}`, match.turn, stages[i], prev[1 - i]));
    this._sumoAttractMatch = resolveSumoTurn(match, hands[0], hands[1]);
    this._renderSumoPanel();
    this._sumoAttractTimer = setTimeout(
      () => this._sumoAttractTick(),
      this._sumoAttractMatch.finished
        ? SUMO_ATTRACT_PAUSE_MS : SUMO_ATTRACT_TURN_MS);
  }

  // 広場アバターの名前の下に出す相撲の在席表示。
  // 対戦中（幕間は次試合の2人）= fighting、列 = waiting。
  // 観戦者は合図を出していないので分からない（出さない）
  _sumoPlazaStatus() {
    const status = new Map();
    const match = this._sumoMatch;
    if (!match || this._sumoSessionEnded) return status;
    const fighters = !match.finished ? match.players
      : (this._sumoNext ? this._sumoNext.players : []);
    for (const pk of fighters) {
      if (pk && pk !== SUMO_NPC_ID) status.set(pk, 'fighting');
    }
    for (const e of this._sumoQueue || []) {
      if (e.pk && !status.has(e.pk)) status.set(e.pk, 'waiting');
    }
    return status;
  }

  _sumoMyPk() {
    return getCurrentPubkey(this.state || getAppState());
  }

  _sumoMyIndex() {
    if (this._sumoPassiveView) return -1;
    const pk = this._sumoMyPk();
    if (!this._sumoMatch || !pk) return -1;
    return this._sumoMatch.players.indexOf(pk);
  }

  _sendSumoSignal(signal, targets = null) {
    const tags = [['sumo', signal]];
    const me = this._sumoMyPk();
    const list = Array.isArray(targets) ? targets : (targets ? [targets] : []);
    const seen = new Set();
    for (const pk of list) {
      if (!pk || typeof pk !== 'string' || pk === SUMO_NPC_ID || pk === me || seen.has(pk)) continue;
      seen.add(pk);
      tags.push(['p', pk]);
    }
    this._performAction('sumo', tags);
  }

  _sumoMatchTargets(match = this._sumoMatch) {
    return [
      this._sumoHostPk,
      ...(match && Array.isArray(match.players) ? match.players : [])
    ];
  }

  _sumoIsHost() {
    const pk = this._sumoMyPk();
    return !!pk && this._sumoHostPk === pk;
  }

  _sumoNpcName(stage) {
    // 番付・名前は表示言語で切り替える（英: Maegashira Uromaru 等）
    const st = sumoNpcStage(stage || this._sumoStage || 1);
    return tr(`urouro.sumo.npc${st.stage}`);
  }

  _sumoNpcRank(stage) {
    // 狭いネームプレートは階級のみ表示する（フルネームは上のステージ表示にある）
    const st = sumoNpcStage(stage || this._sumoStage || 1);
    return tr(`urouro.sumo.npcRank${st.stage}`);
  }

  _sumoDisplayName(pk) {
    if (pk === SUMO_NPC_ID) return this._sumoNpcName();
    if (this._sumoNames && this._sumoNames[pk]) return this._sumoNames[pk];
    try { return this._resolveProfile(pk).name.replace(/^📛 /, ''); }
    catch (_e) { return pk.slice(0, 8); }
  }

  _sumoRememberName(pk, name) {
    if (!pk || !name || pk === SUMO_NPC_ID) return;
    if (!this._sumoNames) this._sumoNames = {};
    this._sumoNames[pk] = String(name).slice(0, 40);
  }

  // 主が列と次試合の確定を配る（列のpubkey、現在・次・列だけの表示名/アイコン、終了）
  _sumoBroadcastState(extraTargets = null) {
    if (!this._sumoIsHost() || !this._sumoCabinetId) return;
    this._sumoStateSeq = (this._sumoStateSeq || 0) + 1;
    const activePks = new Set();
    if (this._sumoMatch && Array.isArray(this._sumoMatch.players)) {
      for (const pk of this._sumoMatch.players) {
        if (pk && pk !== SUMO_NPC_ID) activePks.add(pk);
      }
    }
    if (this._sumoNext && Array.isArray(this._sumoNext.players)) {
      for (const pk of this._sumoNext.players) {
        if (pk && pk !== SUMO_NPC_ID) activePks.add(pk);
      }
    }
    for (const e of this._sumoQueue || []) {
      if (e && e.pk && e.pk !== SUMO_NPC_ID) activePks.add(e.pk);
    }
    const queuePks = (this._sumoQueue || [])
      .map(e => e && e.pk)
      .filter(pk => pk && pk !== SUMO_NPC_ID);
    const names = {};
    for (const e of this._sumoQueue || []) {
      if (e && e.pk && activePks.has(e.pk) && e.name) names[e.pk] = String(e.name).slice(0, 40);
    }
    for (const pk of activePks) {
      if (!names[pk]) {
        names[pk] = String((this._sumoNames && this._sumoNames[pk]) || this._sumoDisplayName(pk)).slice(0, 40);
      }
    }
    const allPics = {};
    for (const pk of activePks) {
      try {
        const pic = this._resolveProfile(pk).picture;
        if (typeof pic === 'string' && /^https?:\/\//.test(pic) && pic.length <= 180) {
          allPics[pk] = pic;
        }
      } catch (_e) { }
    }
    const baseState = {
      seq: this._sumoStateSeq,
      round: this._sumoRound || 1,
      q: queuePks,
      next: this._sumoNext ? this._sumoNext.players : null,
      intrude: !!(this._sumoNext && this._sumoNext.intrude),
      nextId: this._sumoNext ? this._sumoNext.matchId : null,
      cur: this._sumoMatch
        ? [this._sumoMatch.matchId, ...this._sumoMatch.players] : null,
      ended: !!this._sumoSessionEnded,
      cleared: !!this._sumoCleared,
      stage: this._sumoNext ? (this._sumoNext.stage || 1) : (this._sumoStage || 1)
    };
    const prefix = `state:${this._sumoCabinetId}:`;
    const fits = (candidate) => prefix.length + candidate.length <= SUMO_SIGNAL_MAX_LEN;
    let payload = encodeSumoCabinetState({ ...baseState, names, pics: allPics });
    if (!fits(payload)) {
      const priorityPks = new Set();
      if (this._sumoMatch && Array.isArray(this._sumoMatch.players)) {
        for (const pk of this._sumoMatch.players) if (pk && pk !== SUMO_NPC_ID) priorityPks.add(pk);
      }
      if (this._sumoNext && Array.isArray(this._sumoNext.players)) {
        for (const pk of this._sumoNext.players) if (pk && pk !== SUMO_NPC_ID) priorityPks.add(pk);
      }
      for (const pk of queuePks.slice(0, 4)) priorityPks.add(pk);
      const priorityPics = {};
      for (const pk of priorityPks) {
        if (allPics[pk]) priorityPics[pk] = allPics[pk];
      }
      payload = encodeSumoCabinetState({ ...baseState, names, pics: priorityPics });
    }
    if (!fits(payload)) {
      payload = encodeSumoCabinetState({ ...baseState, names, pics: {} });
    }
    if (!fits(payload)) {
      const shortNames = {};
      for (const [pk, name] of Object.entries(names)) {
        shortNames[pk] = String(name).slice(0, 12);
      }
      payload = encodeSumoCabinetState({ ...baseState, names: shortNames, pics: {} });
    }
    const extraList = Array.isArray(extraTargets)
      ? extraTargets
      : (extraTargets ? [extraTargets] : []);
    this._sendSumoSignal(`${prefix}${payload}`, [...activePks, ...extraList]);
  }

  // プレイ料を徴収する（初戦2／コンティニュー・乱入1）。
  // 残高不足なら false（表示用フラグと金額を立てる）
  _sumoPayFee(amount = SUMO_PLAY_FEE) {
    if (!this._equipmentPubkey || this._isReadOnly()) return false;
    const uro = sanitizeUro(this._equipment.uro);
    if (uro.earned - uro.spent < amount) {
      this._sumoNoFunds = true;
      this._sumoNoFundsFee = amount;
      return false;
    }
    this._sumoNoFunds = false;
    this._equipment.uro = { earned: uro.earned, spent: uro.spent + amount };
    this._bumpCounter('sumoFeesPaid', amount);
    this._equipment.updatedAt = Date.now();
    this._saveOwnEquipment();
    this._applyOwnEquipment();
    this._scheduleEquipmentPublish();
    this._updateUroBalanceUi(uroBalance(this._equipment.uro));
    return true;
  }

  // NPCに負けて（引き分け含む）筐体が終了したら、負けたステージから
  // コンティニューできる。列に人がいて次試合が決まっている場合は対象外
  // （次の人の番を飛ばさない）。クリア・観戦者も対象外。
  _sumoUpdateContinueStage() {
    const match = this._sumoMatch;
    const idx = this._sumoMyIndex();
    if (this._sumoSessionEnded && !this._sumoCleared && match && match.finished
      && match.players.includes(SUMO_NPC_ID) && idx >= 0
      && match.winner !== idx) {
      this._sumoContinueStage = Math.min(SUMO_MAX_STAGE,
        Math.max(1, Math.floor(Number(this._sumoStage) || 1)));
    } else if (this._sumoCleared
      || (match && match.finished && (this._sumoSessionEnded || this._sumoNext))) {
      // 観戦していた試合が終わった／次試合が決まっている場合は、
      // 前の自分の負けで残っていた権利を持ち越さない（観戦者に
      // コンティニュー表示が出ないように）。決着画面を捨てた後の
      // アトラクト・コイン確認中は match が無いので権利は残る
      this._sumoContinueStage = null;
    }
  }

  _sumoContinueDelayActive() {
    return !!(this.sumoPanelEl && !this.sumoPanelEl.hidden
      && this._sumoContinueDelayUntil
      && Date.now() < this._sumoContinueDelayUntil);
  }

  _sumoStopContinueCountdown() {
    if (this._sumoContinueDelayTimer) {
      clearTimeout(this._sumoContinueDelayTimer);
      this._sumoContinueDelayTimer = null;
    }
    this._sumoContinueDelayUntil = 0;
    if (this._sumoContinueTimer) {
      clearInterval(this._sumoContinueTimer);
      this._sumoContinueTimer = null;
    }
    this._sumoContinueCount = 0;
    this._sumoGameOver = false;
  }

  _sumoStartContinueCountdown() {
    this._sumoStopContinueCountdown();
    if (!this._sumoContinueStage || this._sumoCleared || !this._sumoSessionEnded) return;
    if (!this.sumoPanelEl || this.sumoPanelEl.hidden) return;
    // 敗北直後は結果だけを見せる無音の間を置き、その後に
    // コンティニュー表示・カウントダウン・曲を始める
    this._sumoContinueDelayUntil = Date.now() + SUMO_CONTINUE_DELAY_MS;
    this._sumoContinueDelayTimer = setTimeout(() => {
      this._sumoContinueDelayTimer = null;
      this._sumoContinueDelayUntil = 0;
      this._sumoBeginContinueCountdown();
    }, SUMO_CONTINUE_DELAY_MS);
  }

  _sumoBeginContinueCountdown() {
    if (!this._sumoContinueStage || this._sumoCleared || !this._sumoSessionEnded) return;
    if (!this.sumoPanelEl || this.sumoPanelEl.hidden
      || this._sumoCoinConfirm || this._sumoAttractMatch) return;
    this._sumoContinueCount = SUMO_CONTINUE_START;
    this._sumoGameOver = false;
    this._sumoContinueTimer = setInterval(() => {
      if (!this.sumoPanelEl || this.sumoPanelEl.hidden
        || !this._sumoSessionEnded || this._sumoCoinConfirm || this._sumoAttractMatch) {
        if (this._sumoContinueTimer) {
          clearInterval(this._sumoContinueTimer);
          this._sumoContinueTimer = null;
        }
        return;
      }
      this._sumoContinueCount = Math.max(0, (this._sumoContinueCount || 0) - 1);
      if (this._sumoContinueCount > 0) {
        this._playSumoSfx('urouroSumoCountdown', 0.65);
        this._renderSumoPanel();
      } else {
        if (this._sumoContinueTimer) {
          clearInterval(this._sumoContinueTimer);
          this._sumoContinueTimer = null;
        }
        this._sumoContinueCount = 0;
        this._sumoGameOver = true;
        this._sumoContinueStage = null;
        this._playSumoSfx('urouroSumoGameOver', 0.75);
        this._renderSumoPanel();
      }
    }, SUMO_CONTINUE_TICK_MS);
    this._renderSumoPanel();
  }

  _sumoClearRank() {
    const stats = this._sumoRunStats || { totalTurns: 0, continues: 0, pvpWins: 0 };
    if (stats.continues === 0 && stats.totalTurns <= 25) return 'S';
    if (stats.continues === 0) return 'A';
    if (stats.continues === 1) return 'B';
    return 'C';
  }

  // 新しい筐体: 自分が主。プレイ料を払って自分 vs NPCで開始。
  // startStage はコンティニュー時の再開ステージ（通常は1）
  _sumoStartCabinet(startStage = 1, fee = SUMO_START_FEE) {
    if (this._sumoProbeTimer) { clearTimeout(this._sumoProbeTimer); this._sumoProbeTimer = null; }
    this._sumoSearching = false;
    const pk = this._sumoMyPk();
    if (!pk) return false;
    if (this._sumoMatch && !this._sumoMatch.finished) return false;
    if (!this._sumoPayFee(fee)) { this._renderSumoPanel(); return false; }
    const isContinue = fee === SUMO_CONTINUE_FEE && Number(startStage) > 1;
    if (isContinue) {
      const prev = this._sumoRunStats || { totalTurns: 0, continues: 0, pvpWins: 0 };
      this._sumoRunStats = { ...prev, continues: (prev.continues || 0) + 1 };
    } else {
      this._sumoRunStats = { totalTurns: 0, continues: 0, pvpWins: 0 };
    }
    this._sumoContinueStage = null;
    this._sumoStopContinueCountdown();
    this._sumoStopAttract();
    this._sumoCoinConfirm = null;
    if (this._sumoNextTimer) { clearTimeout(this._sumoNextTimer); this._sumoNextTimer = null; }
    const cabinetId = `npc-${pk.slice(0, 8)}-${Date.now().toString(36)}`;
    this._sumoCabinetId = cabinetId;
    this._sumoHostPk = pk;
    this._sumoStateSeq = 0;
    this._sumoNames = {};
    this._sumoRememberName(pk, this._sumoDisplayName(pk));
    this._clearSumoHostWaitTimer();
    this._sumoJoinPending = false;
    this._sumoLeavePending = false;
    this._sumoLeftQueue = false;
    this._sumoHostLost = false;
    this._sumoRound = 1;
    this._sumoQueue = [];
    this._sumoNext = null;
    this._sumoStreak = null;
    this._sumoSessionEnded = false;
    this._sumoCleared = false;
    this._sumoClearRewarded = false;
    this._sumoStopClearFanfare();
    this._sumoStage = Math.min(SUMO_MAX_STAGE,
      Math.max(1, Math.floor(Number(startStage) || 1)));
    this._sumoPics = {};
    this._sumoChallengerUntil = 0;
    this._sumoPaidMatchIds = new Set([cabinetId]);
    this._sumoDeclinedMatchId = null;
    this._sumoDeclinedCabinetRound = null;
    this._sumoJoinResyncAt = 0;
    this._sumoPassiveView = false;
    // 開始ステージも載せる（コンティニューで途中から始まる場合に、
    // 観戦者のNPCの手・表示がずれないように）
    this._sendSumoSignal(
      `start:${cabinetId}:${encodeSumoName(this._sumoDisplayName(pk))}:${this._sumoStage}`);
    this._startSumoMatch(cabinetId, pk, SUMO_NPC_ID);
    this._sumoBroadcastState();
    return true;
  }

  // 筐体終了後の「もう一回」で直前の決着画面を捨てる。再描画で
  // 負け・クリア演出（倒れ・決まり手・結果）が再生されないようにする。
  // やめておいても決着画面には戻らず、「もう一回」表示になる
  _sumoDiscardFinishedMatch() {
    if (!this._sumoSessionEnded || !this._sumoMatch || !this._sumoMatch.finished) return;
    this._sumoStopContinueCountdown();
    this._sumoStopClearFanfare();
    this._sumoMatch = null;
    this._sumoNext = null;
    this._sumoQueue = [];
    this._sumoCleared = false;
    this._sumoStreak = null;
    this._sumoChallengerUntil = 0;
  }

  // コイン投入の確認（筐体開始・乱入とも）。確認ボタンでチャリンと鳴らして進む
  _sumoAskCoin(kind) {
    if (kind === 'join' && !this._sumoCanJoinQueue()) return;
    if (kind === 'continue') {
      this._sumoUpdateContinueStage();
      if (!this._sumoContinueStage) kind = 'cabinet';
    }
    if (kind === 'cabinet') {
      this._sumoContinueStage = null;
      this._sumoStopContinueCountdown();
      this._sumoDiscardFinishedMatch();
    } else if (kind === 'continue') {
      // 決着演出は捨てるが、再開ステージは確認・アトラクト中も保持する
      this._sumoStopContinueCountdown();
      this._sumoDiscardFinishedMatch();
    }
    this._sumoCoinConfirm = kind;
    if (kind === 'cabinet' || kind === 'continue') this._sumoScheduleAttract(true);
    this._renderSumoPanel();
  }

  _sumoConfirmCoin() {
    const kind = this._sumoCoinConfirm;
    this._sumoCoinConfirm = null;
    if (kind === 'cabinet' || kind === 'continue') {
      const stage = kind === 'continue' ? (this._sumoContinueStage || 1) : 1;
      const fee = kind === 'continue' ? SUMO_CONTINUE_FEE : SUMO_START_FEE;
      if (this._sumoStartCabinet(stage, fee)) this._playSumoSfx('urouroSumoCoin', 0.8);
    } else if (kind === 'join') {
      if (this._sumoJoinQueue()) this._playSumoSfx('urouroSumoCoin', 0.8);
    }
    this._renderSumoPanel();
  }

  _sumoCancelCoin() {
    this._sumoCoinConfirm = null;
    // アトラクト中は戦いを続けたまま「もう一回」に戻る。
    // まだ始まっていなければ、放置タイマーを張り直す
    this._sumoScheduleAttract(true);
    this._renderSumoPanel();
  }

  // 乱入申告が主へ届かなかった場合に備え、確定待ちは10秒で切る
  // （切れたらもう一度乱入できる。主が後から確定しても列は重複しない）
  _sumoJoinPendingActive() {
    if (!this._sumoJoinPending) return false;
    if (Date.now() - (this._sumoJoinPendingAt || 0) > 10000) {
      this._sumoJoinPending = false;
      return false;
    }
    return true;
  }

  _sumoLeavePendingActive() {
    if (!this._sumoLeavePending) return false;
    if (Date.now() - (this._sumoLeavePendingAt || 0) > 10000) {
      this._sumoLeavePending = false;
      return false;
    }
    return true;
  }

  _sumoCanJoinQueue() {
    const pk = this._sumoMyPk();
    if (!pk || !this._sumoMatch || this._sumoSessionEnded) return false;
    if (this._sumoJoinPendingActive()) return false;
    if (this._sumoLeavePendingActive()) return false;
    if ((this._sumoQueue || []).length >= SUMO_MAX_QUEUE) return false;
    if ((this._sumoQueue || []).some(e => e.pk === pk)) return false;
    // 即・乱入戦が確定して次試合に入っている人は、現在のNPC戦が
    // 未決着でももう観戦者ではない。再び乱入ボタンを出さない
    if (this._sumoNext && this._sumoNext.players.includes(pk)) return false;
    if (!this._sumoMatch.finished) return !this._sumoMatch.players.includes(pk);
    // 試合終了直後（次試合待ち）: 次に残る人以外は列に入れる（負けた人も）
    if (this._sumoNext) return !this._sumoNext.players.includes(pk);
    return false;
  }

  // 乱入: 主へ申告する。列への反映は主の確定合図で（主自身は即確定）
  _sumoJoinQueue() {
    if (!this._sumoCanJoinQueue()) return false;
    // プレイ料は対戦開始時に徴収するが、残高不足なら列に入れない
    if (uroBalance(this._equipment.uro) < SUMO_PLAY_FEE) {
      this._sumoNoFunds = true;
      this._renderSumoPanel();
      return false;
    }
    this._sumoNoFunds = false;
    this._sumoLeftQueue = false;
    this._sumoLeavePending = false;
    this._sumoDeclinedMatchId = null;
    this._sumoDeclinedCabinetRound = null;
    this._sumoPassiveView = false;
    const pk = this._sumoMyPk();
    const ts = Date.now();
    const name = this._sumoDisplayName(pk);
    this._sumoRememberName(pk, name);
    this._sendSumoSignal(
      `join:${this._sumoCabinetId}:${ts.toString(36)}:${encodeSumoName(name)}`,
      this._sumoHostPk
    );
    if (this._sumoIsHost()) {
      this._sumoHostAcceptJoin(pk, ts, name);
    } else {
      this._sumoJoinPending = true;
      this._sumoJoinPendingAt = Date.now();
      this._sumoJoinPendingSeq = this._sumoStateSeq || 0;
    }
    this._renderSumoPanel();
    return true;
  }

  // 主が乱入を受け付ける。今のNPC戦は中断されて即対人戦になる
  // （土俵際に追い込まれた相手をコイン投入で救うゲーセンの感じ）。
  // 列がいる場合は先頭から順に即乱入戦（後から来た人は列の後ろ）。
  // 対人戦中・次が対人戦の幕間は主への到着順（FIFO）で列に入れて順番を待つ。
  _sumoHostAcceptJoin(pk, ts, name) {
    const match = this._sumoMatch;
    if (!match || this._sumoSessionEnded || !pk || pk === SUMO_NPC_ID) return false;
    if ((this._sumoQueue || []).some(e => e.pk === pk)) return false;
    const npcIdx = match.players.indexOf(SUMO_NPC_ID);
    const immediateMidNpc = !match.finished && npcIdx >= 0 && !this._sumoNext;
    const immediateIntermissionNpc = !!(match.finished && this._sumoNext
      && this._sumoNext.players.includes(SUMO_NPC_ID));
    const immediateIntrusion = immediateMidNpc || immediateIntermissionNpc;
    if (!immediateIntrusion && (this._sumoQueue || []).length >= SUMO_MAX_QUEUE) return false;
    this._sumoQueue = [...(this._sumoQueue || []), { pk, ts: Date.now(), name }];
    if (immediateMidNpc) {
      // NPC戦を中断して即乱入戦。乱入された側が勝ったら中断された
      // ステージをもう一度（未クリア扱い）、乱入者が勝ったらステージ1。
      const defender = match.players[1 - npcIdx];
      const challenger = this._sumoQueue[0];
      this._sumoQueue = this._sumoQueue.slice(1);
      this._sumoNext = {
        players: [defender, challenger.pk],
        stage: this._sumoStage || 1,
        matchId: `${this._sumoCabinetId}-r${(this._sumoRound || 1) + 1}`,
        intrude: true
      };
      this._sumoBroadcastState();
      this._sumoBeginIntrusion();
      return true;
    }
    if (immediateIntermissionNpc) {
      // 幕間（次はNPC戦）に乱入されたら、NPC戦を差し替えて即乱入戦
      const defender = this._sumoNext.players.find(x => x !== SUMO_NPC_ID);
      const challenger = this._sumoQueue[0];
      this._sumoQueue = this._sumoQueue.slice(1);
      this._sumoNext = {
        players: [defender, challenger.pk],
        stage: this._sumoNext.stage || 1,
        matchId: `${this._sumoCabinetId}-r${(this._sumoRound || 1) + 1}i${challenger.pk.slice(0, 6)}`,
        intrude: true
      };
      this._sumoBroadcastState();
      this._sumoBeginIntrusion();
      return true;
    }
    this._sumoBroadcastState();
    this._renderSumoPanel();
    return true;
  }

  _sumoResyncStateForJoin(pk) {
    if (!this._sumoIsHost() || !this._sumoCabinetId || !pk) return false;
    const now = Date.now();
    if (now - (this._sumoJoinResyncAt || 0) < SUMO_JOIN_RESYNC_COOLDOWN_MS) return false;
    this._sumoJoinResyncAt = now;
    this._sumoBroadcastState([pk]);
    return true;
  }

  // 主が列離脱・幕間辞退を処理する（すれ違いで _sumoNext に昇格済みでも差し替える）
  _sumoHostHandleLeave(pk) {
    if (!this._sumoIsHost() || !pk) return;
    const prevLen = (this._sumoQueue || []).length;
    this._sumoQueue = (this._sumoQueue || []).filter(e => e.pk !== pk);
    const wasInQueue = this._sumoQueue.length !== prevLen;
    if (this._sumoNext && this._sumoNext.players.includes(pk)) {
      const match = this._sumoMatch;
      const cabId = this._sumoCabinetId;
      const nextRound = (this._sumoRound || 1) + 1;
      if (match && !match.finished && match.players.includes(SUMO_NPC_ID)) {
        // 乱入演出中のNPC戦: 次の挑戦者がいれば差し替え、いなければ乱入取り消し
        const defender = match.players.find(x => x !== SUMO_NPC_ID);
        if (this._sumoQueue.length > 0) {
          const nextChallenger = this._sumoQueue[0];
          this._sumoQueue = this._sumoQueue.slice(1);
          this._sumoNext = {
            players: [defender, nextChallenger.pk],
            stage: this._sumoStage || 1,
            matchId: `${cabId}-r${nextRound}i${nextChallenger.pk.slice(0, 6)}`,
            intrude: true
          };
          this._sumoBroadcastState([pk]);
          this._sumoBeginIntrusion();
          return;
        }
        this._sumoNext = null;
        this._sumoChallengerUntil = 0;
        if (this._sumoNextTimer) { clearTimeout(this._sumoNextTimer); this._sumoNextTimer = null; }
        this._sumoTurnDeadline = Date.now() + SUMO_TURN_MS;
        if (!this._sumoTimer) {
          this._sumoTimer = setInterval(() => this._sumoTick(), 250);
        }
        this._sumoBroadcastState([pk]);
        this._renderSumoPanel();
        return;
      }
      if (match && match.finished) {
        const other = this._sumoNext.players.find(x => x !== pk);
        if (other && other !== SUMO_NPC_ID) {
          if (this._sumoQueue.length > 0) {
            const nextChallenger = this._sumoQueue[0];
            this._sumoQueue = this._sumoQueue.slice(1);
            const keepStage = other === this._sumoNext.players[0]
              ? (this._sumoNext.stage || 1) : 1;
            this._sumoNext = {
              players: [other, nextChallenger.pk],
              stage: keepStage,
              matchId: `${cabId}-r${nextRound}i${nextChallenger.pk.slice(0, 6)}`,
              intrude: true
            };
            this._sumoBroadcastState([pk]);
            if (this._sumoNextTimer) clearTimeout(this._sumoNextTimer);
            this._sumoNextTimer = setTimeout(() => this._sumoAdvanceToNext(), 3000);
            this._renderSumoPanel();
            return;
          }
          const clearedByOther = match.players.includes(SUMO_NPC_ID)
            && match.winner === match.players.indexOf(other)
            && (this._sumoStage || 1) >= SUMO_MAX_STAGE;
          if (clearedByOther) {
            this._sumoNext = null;
            this._sumoSessionEnded = true;
            this._sumoCleared = true;
            if (this._sumoNextTimer) { clearTimeout(this._sumoNextTimer); this._sumoNextTimer = null; }
            this._sumoMaybeAwardClearBonus();
            this._sumoBroadcastState([pk]);
            this._sumoEnterClearState();
            this._renderSumoPanel();
            return;
          }
          const nextStage = other === this._sumoNext.players[0]
            ? (this._sumoNext.stage || 1) : 1;
          this._sumoNext = {
            players: [other, SUMO_NPC_ID],
            stage: nextStage,
            matchId: `${cabId}-r${nextRound}n`,
            intrude: false
          };
          this._sumoBroadcastState([pk]);
          if (this._sumoNextTimer) clearTimeout(this._sumoNextTimer);
          this._sumoNextTimer = setTimeout(() => this._sumoAdvanceToNext(), 3000);
          this._renderSumoPanel();
          return;
        }
        // other === SUMO_NPC_ID（抜けた人しかいなかった）
        if (this._sumoQueue.length > 0) {
          const nextPlayer = this._sumoQueue[0];
          this._sumoQueue = this._sumoQueue.slice(1);
          this._sumoNext = {
            players: [nextPlayer.pk, SUMO_NPC_ID],
            stage: 1,
            matchId: `${cabId}-r${nextRound}i${nextPlayer.pk.slice(0, 6)}`,
            intrude: false
          };
          this._sumoBroadcastState([pk]);
          if (this._sumoNextTimer) clearTimeout(this._sumoNextTimer);
          this._sumoNextTimer = setTimeout(() => this._sumoAdvanceToNext(), 3000);
          this._renderSumoPanel();
          return;
        }
        this._sumoNext = null;
        this._sumoSessionEnded = true;
        this._sumoCleared = false;
        if (this._sumoNextTimer) { clearTimeout(this._sumoNextTimer); this._sumoNextTimer = null; }
        this._sumoUpdateContinueStage();
        this._sumoBroadcastState([pk]);
        this._sumoScheduleAttract(true);
        this._renderSumoPanel();
        return;
      }
    }
    if (wasInQueue) {
      this._sumoBroadcastState([pk]);
      this._renderSumoPanel();
    }
  }

  // 「挑戦者現る！」演出を出して、少し置いてから乱入戦を始める。
  // 中断されたNPC戦は決着扱いにしない（報酬・記録なし）。
  _playSumoSfx(kind, volumeScale = 0.7) {
    // パネルを開いている人だけに鳴らす（観戦・対戦とも）
    if (!this.sumoPanelEl || this.sumoPanelEl.hidden) return;
    try { playFamicomSfx(kind, { volumeScale }); } catch (_e) { }
  }

  _sumoBeginIntrusion() {
    if (this._sumoTimer) { clearInterval(this._sumoTimer); this._sumoTimer = null; }
    this._playSumoSfx('urouroSumoChallenger', 0.8);
    this._sumoChallengerUntil = Date.now() + 1600;
    if (this._sumoNextTimer) clearTimeout(this._sumoNextTimer);
    this._sumoNextTimer = setTimeout(() => this._sumoAdvanceToNext(), 1600);
    this._renderSumoPanel();
  }

  // 列から抜ける（主へ申告。反映は主の確定合図で）
  _sumoLeaveQueue() {
    const pk = this._sumoMyPk();
    if (!pk || !(this._sumoQueue || []).some(e => e.pk === pk)) return;
    this._sumoLeftQueue = true;
    this._sendSumoSignal(`leave:${this._sumoCabinetId}`, this._sumoHostPk);
    if (this._sumoIsHost()) {
      this._sumoHostHandleLeave(pk);
    } else {
      this._sumoLeavePending = true;
      this._sumoLeavePendingAt = Date.now();
      this._renderSumoPanel();
    }
  }

  // 試合をやめる（不戦敗。勝者は残って次へ進む）
  _sumoQuitMatch() {
    const match = this._sumoMatch;
    const idx = this._sumoMyIndex();
    if (!match || match.finished || idx < 0) return;
    this._sendSumoSignal(`quit:${match.matchId}`, this._sumoMatchTargets(match));
    this._applySumoForfeit(this._sumoMyPk());
  }

  // パネルを閉じる（×・外側タップ・Escの共通経路。他のパネルを開いても
  // うろずもうは閉じず、下の層に残る）。下部の「やめる」ボタンは廃止し、自分の
  // 試合中だけ不戦敗用の「退出」を残す。
  // 誤閉じ配慮: 自分の試合中は閉じても不戦敗にせず、パネルを隠すだけ
  // （試合は進み、手を出さなければ「なにもしない」扱い。アクションから
  // 開き直せば戻れる。コインイベント開始時・タブ離脱時と同じ扱い）。
  // それ以外は従来の「やめる」と同じ意味: 次試合が決まっていれば辞退、
  // 列にいれば離脱、確定待ちなら離脱合図、コイン確認中は取り消し
  // （徴収前なので損なし）、アトラクトは停止、観戦者は閉じるだけ。
  _closeSumoPanel() {
    if (!this.sumoPanelEl || this.sumoPanelEl.hidden) return false;
    if (this._sumoProbeTimer) { clearTimeout(this._sumoProbeTimer); this._sumoProbeTimer = null; }
    this._sumoSearching = false;
    this._sumoStopAttract();
    const inMyMatch = this._sumoMatch && !this._sumoMatch.finished
      && this._sumoMyIndex() >= 0;
    if (!inMyMatch) {
      this._sumoCoinConfirm = null;
      const me = this._sumoMyPk();
      if (!this._sumoPassiveView) {
        if (this._sumoNext && me && this._sumoNext.players.includes(me)) {
          this._sumoDeclinedMatchId = this._sumoNext.matchId;
          this._sumoDeclinedCabinetRound = `${this._sumoCabinetId}:${this._sumoRound || 1}`;
          this._sumoLeftQueue = true;
          if (this._sumoCabinetId) this._sendSumoSignal(`leave:${this._sumoCabinetId}`, this._sumoHostPk);
          if (this._sumoIsHost()) this._sumoHostHandleLeave(me);
        } else if ((this._sumoQueue || []).some(e => e.pk === me)) {
          this._sumoLeaveQueue();
        } else if (this._sumoJoinPending) {
          // 確定待ちのまま閉じたら、後から列に入って順番が来ないよう離脱も伝える
          this._sumoJoinPending = false;
          this._sumoLeftQueue = true;
          if (this._sumoCabinetId) this._sendSumoSignal(`leave:${this._sumoCabinetId}`, this._sumoHostPk);
        }
      }
      // 終了した筐体の決着演出は閉じた時点で捨てる（開き直しても残らない）。
      // コンティニューも閉じたら終了（開き直しはステージ1から）
      this._sumoContinueStage = null;
      this._sumoStopContinueCountdown();
      this._sumoDiscardFinishedMatch();
    }
    this._setSumoPanelVisible(false);
    return true;
  }

  _applySumoForfeit(loserPk) {
    const match = this._sumoMatch;
    if (!match || match.finished) return;
    const idx = match.players.indexOf(loserPk);
    if (idx < 0) return;
    this._sumoMatch = forfeitSumoMatch(match, idx);
    this._onSumoMatchFinished();
    this._renderSumoPanel();
  }

  _applySumoCancel(cancelerPk) {
    const match = this._sumoMatch;
    if (!match || match.finished) return;
    const idx = match.players.indexOf(cancelerPk);
    if (idx < 0) return;
    this._sumoMatch = cancelSumoMatch(match, idx);
    this._sumoClearStageBanner();
    this._onSumoMatchFinished();
    this._renderSumoPanel();
  }

  _sumoStageBannerActive(now = Date.now()) {
    return !!(this._sumoMatch && !this._sumoMatch.finished
      && this._sumoMatch.players.includes(SUMO_NPC_ID)
      && this._sumoStageBannerUntil && now < this._sumoStageBannerUntil
      && this._sumoStageBannerStage === Math.min(SUMO_MAX_STAGE, Math.max(1, this._sumoStage || 1)));
  }

  _sumoClearStageBanner() {
    this._sumoStageBannerUntil = 0;
    this._sumoStageBannerStage = 0;
    if (this._sumoStageBannerTimer) {
      clearTimeout(this._sumoStageBannerTimer);
      this._sumoStageBannerTimer = null;
    }
  }

  _sumoTurnRemainSec(now = Date.now()) {
    const base = this._sumoStageBannerActive(now) ? this._sumoStageBannerUntil : now;
    return Math.max(0, Math.ceil((this._sumoTurnDeadline - base) / 1000));
  }

  _startSumoMatch(matchId, playerA, playerB) {
    if (this._sumoMatch && !this._sumoMatch.finished) return false;
    const prev = this._sumoMatch;
    const me = this._sumoMyPk();
    // 勝ち残りと対人戦引き分けの再戦は同じランなのでプレイ料は追加なし。
    // 新しく対戦に入る人は対戦開始時にプレイ料1ウーロを払う。
    let continuing = false;
    if (prev && prev.finished && me && prev.players.includes(me)) {
      continuing = prev.winner === 'draw'
        ? prev.players.includes(playerA) && prev.players.includes(playerB)
        : prev.players[prev.winner] === me;
    }
    this._sumoMatch = createSumoMatch(matchId, playerA, playerB, Date.now());
    this._sumoNpc = this._sumoMatch.players.includes(SUMO_NPC_ID);
    this._syncGameButtonLiveDot();
    this._clearSumoHostWaitTimer();
    // 次試合の手が先に届いていたら拾う（端末間の時計ズレ対策）
    this._sumoHands = [null, null];
    if (this._sumoEarlyHands) {
      for (let i = 0; i < 2; i++) {
        const key = `${matchId}:1:${this._sumoMatch.players[i]}`;
        if (this._sumoEarlyHands.has(key)) {
          this._sumoHands[i] = this._sumoEarlyHands.get(key);
          this._sumoEarlyHands.delete(key);
        }
      }
    }
    this._sumoRewarded = false;
    this._sumoTurnDeadline = Date.now() + SUMO_TURN_MS;
    if (this._sumoTimer) { clearInterval(this._sumoTimer); this._sumoTimer = null; }
    // 辞退・離脱済み・残高不足は、プレイ数加算やパネル再表示・BGM再開の前に弾く
    if (me && this._sumoMyIndex() >= 0) {
      const declinedRoundKey = `${this._sumoCabinetId}:${(this._sumoRound || 1) - 1}`;
      const declined = this._sumoDeclinedMatchId === matchId
        || this._sumoLeftQueue
        || (this._sumoDeclinedCabinetRound && this._sumoDeclinedCabinetRound === declinedRoundKey);
      if (declined) {
        this._sumoDeclinedMatchId = null;
        this._sumoDeclinedCabinetRound = null;
        this._sumoLeftQueue = false;
        this._sendSumoSignal(`cancel:${matchId}`, this._sumoMatchTargets(this._sumoMatch));
        this._applySumoCancel(me);
        return true;
      }
      if (!continuing && !(this._sumoPaidMatchIds || new Set()).has(matchId)) {
        if (!this._sumoPayFee()) {
          // 対戦開始時に残高不足なら試合取り消し（相手へ不戦勝報酬は出さない）
          this._sendSumoSignal(`cancel:${matchId}`, this._sumoMatchTargets(this._sumoMatch));
          this._applySumoCancel(me);
          return true;
        }
        if (!this._sumoPaidMatchIds) this._sumoPaidMatchIds = new Set();
        this._sumoPaidMatchIds.add(matchId);
      }
    }
    if (me && this._sumoMyIndex() >= 0) {
      this._bumpCounter('sumoPlays');
      if (this._sumoMatch.players.includes(SUMO_NPC_ID)) {
        this._recordCounterMax('sumoMaxStage', this._sumoStage || 1);
      }
      this._checkAchievements();
    }
    // 自分の試合が始まったらパネルを開く（観戦の筐体では勝手に開かない）
    if (this._sumoMyIndex() >= 0 && this.sumoPanelEl) {
      this._setSumoPanelVisible(true);
    }
    this._sumoTimer = setInterval(() => this._sumoTick(), 250);
    // ステージ演出: NPC戦の開始で土俵中央にステージ名を短く出し、
    // 太鼓風の開始音で区切る（決着音→バナー＋開始音→次のステージ）。
    // 土俵の色とBGMもステージごとに切り替わる（タイトル・アトラクトは無音）
    if (this._sumoMatch.players.includes(SUMO_NPC_ID)) {
      const bannerNow = Date.now();
      this._sumoStageBannerStage = Math.min(SUMO_MAX_STAGE,
        Math.max(1, this._sumoStage || 1));
      this._sumoStageBannerUntil = bannerNow + 1600;
      this._sumoTurnDeadline = this._sumoStageBannerUntil + SUMO_TURN_MS;
      if (this._sumoStageBannerTimer) clearTimeout(this._sumoStageBannerTimer);
      this._sumoStageBannerTimer = setTimeout(() => {
        this._sumoStageBannerTimer = null;
        this._renderSumoPanel();
      }, 1650);
      this._playSumoSfx('urouroSumoStage', 0.65);
    } else {
      this._sumoClearStageBanner();
    }
    this._maybeResolveSumoTurn();
    this._renderSumoPanel();
    return true;
  }

  _sumoChooseHand(hand) {
    const match = this._sumoMatch;
    const idx = this._sumoMyIndex();
    if (!match || match.finished || idx < 0 || !isSumoHand(hand)) return;
    if (this._sumoHands[idx]) return;
    this._sumoHands[idx] = hand;
    this._sumoClearStageBanner();
    this._playSumoSfx('urouroSumoHand', 0.55);
    // NPC戦でも手を知らせる（観戦者が同じ進行を見るため）
    this._sendSumoSignal(`hand:${match.matchId}:${match.turn}:${hand}`, this._sumoMatchTargets(match));
    this._maybeResolveSumoTurn();
    this._renderSumoPanel();
  }

  _onRemoteSumo(pk, signal, target) {
    const parts = String(signal || '').split(':');
    const me = this._sumoMyPk();
    if (parts[0] === 'probe') {
      // 稼働中の筐体の主は、現在の状態を再送して合流させる。
      // クールダウン中に来た probe も取りこぼさないよう残り時間後に1回だけ返信する
      if (this._sumoIsHost() && this._sumoCabinetId && !this._sumoSessionEnded) {
        const now = Date.now();
        const elapsed = now - (this._sumoProbeReplyAt || 0);
        if (elapsed >= SUMO_PROBE_COOLDOWN_MS) {
          this._sumoProbeReplyAt = now;
          this._sumoBroadcastState([pk]);
        } else {
          if (!this._sumoProbeReplyTargets) this._sumoProbeReplyTargets = new Set();
          if (pk) this._sumoProbeReplyTargets.add(pk);
          if (!this._sumoProbeReplyTimer) {
            this._sumoProbeReplyTimer = setTimeout(() => {
              this._sumoProbeReplyTimer = null;
              const targets = this._sumoProbeReplyTargets ? [...this._sumoProbeReplyTargets] : [];
              if (this._sumoProbeReplyTargets) this._sumoProbeReplyTargets.clear();
              if (this._sumoIsHost() && this._sumoCabinetId && !this._sumoSessionEnded) {
                this._sumoProbeReplyAt = Date.now();
                this._sumoBroadcastState(targets);
              }
            }, SUMO_PROBE_COOLDOWN_MS - elapsed);
          }
        }
      }
      return;
    }
    if (parts[0] === 'start' && parts[1]) {
      // 筐体が動いている間は新しい開始を受け付けない（先に見た筐体が正）
      if (pk === me) return;
      if (this._sumoMatch && !this._sumoSessionEnded) return;
      if (this._sumoProbeTimer) { clearTimeout(this._sumoProbeTimer); this._sumoProbeTimer = null; }
      this._clearSumoHostWaitTimer();
      this._sumoSearching = false;
      this._sumoCoinConfirm = null;
      this._sumoContinueStage = null;
      this._sumoStopContinueCountdown();
      this._sumoStopClearFanfare();
      this._sumoStopAttract();
      this._sumoRunStats = { totalTurns: 0, continues: 0, pvpWins: 0 };
      if (this._sumoNextTimer) { clearTimeout(this._sumoNextTimer); this._sumoNextTimer = null; }
      this._sumoCabinetId = parts[1];
      this._sumoHostPk = pk;
      this._sumoStateSeq = 0;
      this._sumoNames = {};
      this._sumoJoinPending = false;
      this._sumoLeavePending = false;
      this._sumoLeftQueue = false;
      this._sumoHostLost = false;
      this._sumoDeclinedMatchId = null;
      this._sumoDeclinedCabinetRound = null;
      this._sumoPassiveView = true;
      if (parts[2]) {
        try { this._sumoRememberName(pk, decodeURIComponent(parts[2])); } catch (_e) { }
      }
      this._sumoRound = 1;
      this._sumoQueue = [];
      this._sumoNext = null;
      this._sumoStreak = null;
      this._sumoSessionEnded = false;
      this._sumoCleared = false;
      this._sumoClearRewarded = false;
      // コンティニュー開始なら途中ステージ（旧版の合図はステージ1）
      this._sumoStage = Math.min(SUMO_MAX_STAGE,
        Math.max(1, Math.floor(Number(parts[3]) || 1)));
      this._sumoPics = {};
      this._sumoChallengerUntil = 0;
      this._startSumoMatch(parts[1], pk, SUMO_NPC_ID);
      return;
    }
    if (parts[0] === 'join' && parts[1] && parts[1] === this._sumoCabinetId) {
      // 乱入は主への申告。主だけが列に入れて確定を配る
      if (!this._sumoIsHost() || pk === me) return;
      if (this._sumoSessionEnded || !this._sumoMatch) {
        this._sumoResyncStateForJoin(pk);
        return;
      }
      const ts = parseInt(parts[2] || '', 36) || Date.now();
      let name = '';
      if (parts[3]) {
        try { name = decodeURIComponent(parts[3]); } catch (_e) { }
      }
      this._sumoRememberName(pk, name);
      const inMatch = !this._sumoMatch.finished && this._sumoMatch.players.includes(pk);
      const inNext = this._sumoNext && this._sumoNext.players.includes(pk);
      const accepted = !inMatch && !inNext && this._sumoHostAcceptJoin(pk, ts, name);
      if (!accepted) this._sumoResyncStateForJoin(pk);
      return;
    }
    if (parts[0] === 'leave' && parts[1] && parts[1] === this._sumoCabinetId) {
      if (!this._sumoIsHost()) return;
      this._sumoHostHandleLeave(pk);
      return;
    }
    if (parts[0] === 'state' && parts[1] && (!this._sumoIsHost() || this._sumoSessionEnded)
      && (parts[1] === this._sumoCabinetId
        || (!this._sumoMatch || this._sumoSessionEnded))) {
      // 主の確定に従う（列・名前・次試合・終了）。
      // 知らない筐体でも、現在の試合が載っていれば合流する（probeへの返信）。
      const st = decodeSumoCabinetState(parts[2]);
      if (!st) return;
      const adopting = parts[1] !== this._sumoCabinetId;
      if (adopting) {
        if (pk === me || !st.cur || st.ended) return;
        if (this._sumoProbeTimer) { clearTimeout(this._sumoProbeTimer); this._sumoProbeTimer = null; }
        this._clearSumoHostWaitTimer();
        this._sumoSearching = false;
        this._sumoCoinConfirm = null;
        this._sumoContinueStage = null;
        this._sumoStopContinueCountdown();
        this._sumoStopClearFanfare();
        this._sumoStopAttract();
        this._sumoRunStats = { totalTurns: 0, continues: 0, pvpWins: 0 };
        this._sumoCabinetId = parts[1];
        this._sumoHostPk = pk;
        this._sumoStateSeq = 0;
        this._sumoNames = {};
        this._sumoJoinPending = false;
        this._sumoLeavePending = false;
        this._sumoLeftQueue = false;
        this._sumoHostLost = false;
        this._sumoDeclinedMatchId = null;
        this._sumoDeclinedCabinetRound = null;
        this._sumoPassiveView = true;
        this._sumoRound = st.round || 1;
        this._sumoQueue = [];
        this._sumoNext = null;
        this._sumoStreak = null;
        this._sumoSessionEnded = false;
        this._sumoCleared = false;
        this._sumoClearRewarded = false;
        this._sumoStage = st.stage || 1;
        this._sumoPics = {};
        this._sumoChallengerUntil = 0;
        this._startSumoMatch(st.cur.matchId, st.cur.players[0], st.cur.players[1]);
      } else if (pk === me || pk !== this._sumoHostPk || st.seq <= (this._sumoStateSeq || 0)) {
        return;
      }
      this._clearSumoHostWaitTimer();
      this._sumoHostLost = false;
      this._sumoStateSeq = st.seq;
      for (const [npk, name] of Object.entries(st.names)) {
        this._sumoRememberName(npk, name);
      }
      this._sumoQueue = st.queue;
      this._sumoPics = { ...(this._sumoPics || {}), ...(st.pics || {}) };
      // 次試合が無い間は現在のステージを主の確定に合わせる
      // （コンティニュー開始を取りこぼした観戦者のずれ防止）
      if (!st.next && st.cur && this._sumoMatch
        && st.cur.matchId === this._sumoMatch.matchId) {
        this._sumoStage = st.stage || this._sumoStage || 1;
      }
      const meInQueue = !!me && st.queue.some(e => e.pk === me);
      const meInNext = !!me && Array.isArray(st.next) && st.next.includes(me);
      const meInCur = !!me && !!st.cur && Array.isArray(st.cur.players) && st.cur.players.includes(me);
      const queueFull = st.queue.length >= SUMO_MAX_QUEUE;
      if (st.ended || meInQueue || meInNext || meInCur || queueFull) {
        this._sumoJoinPending = false;
        if (this._sumoCoinConfirm === 'join') this._sumoCoinConfirm = null;
      }
      if (st.ended || (!meInQueue && !meInNext)) {
        this._sumoLeavePending = false;
      }
      if (st.ended) {
        const wasCleared = !!this._sumoCleared;
        this._sumoNext = null;
        this._sumoSessionEnded = true;
        this._syncGameButtonLiveDot();
        this._sumoCleared = !!st.cleared;
        this._sumoJoinPending = false;
        this._sumoLeavePending = false;
        if (this._sumoCoinConfirm === 'join') this._sumoCoinConfirm = null;
        this._sumoUpdateContinueStage();
        this._sumoMaybeAwardClearBonus();
        if (this._sumoContinueStage && !this._sumoCleared) this._sumoStartContinueCountdown();
        if (this._sumoNextTimer) { clearTimeout(this._sumoNextTimer); this._sumoNextTimer = null; }
        if (this._sumoCleared) {
          if (!wasCleared) this._sumoEnterClearState();
        } else {
          this._sumoScheduleAttract(true, this._sumoAttractDelayAfterFinish());
        }
      } else if (st.next) {
        // 次試合の確定は、こちらの試合がまだ決着していなくても保持する。
        // 主は決着直後に確定を配るため、手の合図より先に届くと列だけ
        // 消えて次試合を取りこぼし、対人戦にならない（実機不具合）。
        // 決着したら _onSumoMatchFinished が幕間タイマーを張る。
        const matchId = st.nextId || `${this._sumoCabinetId}-r${st.round + 1}`;
        if (!this._sumoPassiveView && this._sumoLeftQueue && me && st.next.includes(me)) {
          this._sumoDeclinedMatchId = matchId;
          this._sendSumoSignal(`leave:${this._sumoCabinetId}`, this._sumoHostPk);
        }
        if (!this._sumoNext || this._sumoNext.matchId !== matchId) {
          const prevNext = this._sumoNext;
          this._sumoRound = st.round;
          this._sumoNext = {
            players: st.next, matchId, stage: st.stage || 1,
            intrude: !!st.intrude
          };
          const interrupting = st.intrude && this._sumoMatch
            && ((!this._sumoMatch.finished
              && this._sumoMatch.players.includes(SUMO_NPC_ID))
              || (this._sumoMatch.finished && prevNext
                && prevNext.players.includes(SUMO_NPC_ID)));
          if (interrupting) {
            // 即・乱入戦: NPC戦の決着を待たずに切り替える
            this._sumoBeginIntrusion();
          } else if (this._sumoMatch && this._sumoMatch.finished) {
            if (this._sumoNextTimer) clearTimeout(this._sumoNextTimer);
            this._sumoNextTimer = setTimeout(() => this._sumoAdvanceToNext(), 3000);
          }
        }
      } else if (this._sumoNext && this._sumoNext.intrude && st.cur
        && this._sumoMatch && st.cur.matchId === this._sumoMatch.matchId
        && !this._sumoMatch.finished) {
        // 主側で乱入が取り消された（挑戦者が演出中に離脱した）
        this._sumoNext = null;
        this._sumoChallengerUntil = 0;
        if (this._sumoNextTimer) { clearTimeout(this._sumoNextTimer); this._sumoNextTimer = null; }
        this._sumoTurnDeadline = Date.now() + SUMO_TURN_MS;
        if (!this._sumoTimer) {
          this._sumoTimer = setInterval(() => this._sumoTick(), 250);
        }
      } else if (st.cur && (!this._sumoMatch
        || st.cur.matchId !== this._sumoMatch.matchId)) {
        // 主が既に次試合へ進んでいる（次試合の確定を取りこぼした等）。
        // 現在の試合に合わせて再同期し、観戦のまま取り残されないようにする。
        if (this._sumoNextTimer) { clearTimeout(this._sumoNextTimer); this._sumoNextTimer = null; }
        this._sumoNext = null;
        this._sumoRound = st.round || this._sumoRound || 1;
        this._sumoStage = st.stage || 1;
        this._sumoSessionEnded = false;
        this._sumoCleared = false;
        if (this._sumoMatch && !this._sumoMatch.finished) {
          // こちらの決着が遅れているだけなので、試合を差し替える。
          // NPC戦から対人戦への差し替えは即・乱入戦の取りこぼしなので、
          // 乱入された側を残る側にして演出も出す
          const oldHuman = this._sumoMatch.players.find(x => x !== SUMO_NPC_ID);
          const wasNpc = this._sumoMatch.players.includes(SUMO_NPC_ID);
          const isVersus = !st.cur.players.includes(SUMO_NPC_ID);
          this._sumoMatch = {
            ...this._sumoMatch, finished: true,
            winner: wasNpc && isVersus && oldHuman
              ? this._sumoMatch.players.indexOf(oldHuman)
              : this._sumoMatch.winner
          };
          if (wasNpc && isVersus) {
            this._sumoChallengerUntil = Date.now() + 1200;
            setTimeout(() => this._renderSumoPanel(), 1250);
          }
        }
        this._startSumoMatch(st.cur.matchId, st.cur.players[0], st.cur.players[1]);
      }
      this._renderSumoPanel();
      return;
    }
    if (parts[0] === 'quit' && parts[1] && this._sumoMatch
      && this._sumoMatch.matchId === parts[1]) {
      this._applySumoForfeit(pk);
      return;
    }
    if (parts[0] === 'cancel' && parts[1] && this._sumoMatch
      && this._sumoMatch.matchId === parts[1]) {
      this._applySumoCancel(pk);
      return;
    }
    if (parts[0] === 'hand' && parts[1]) {
      const turn = Number(parts[2]);
      const hand = parts[3];
      if (!isSumoHand(hand) || !Number.isFinite(turn)) return;
      if (this._sumoMatch && this._sumoMatch.matchId === parts[1]
        && !this._sumoMatch.finished) {
        const idx = this._sumoMatch.players.indexOf(pk);
        if (idx < 0 || turn !== this._sumoMatch.turn) return;
        if (!this._sumoHands[idx]) this._sumoHands[idx] = hand;
        this._maybeResolveSumoTurn();
        this._renderSumoPanel();
      } else if (this._sumoNext && this._sumoNext.matchId === parts[1]) {
        // 次試合の手が先着したら預かる
        if (!this._sumoEarlyHands) this._sumoEarlyHands = new Map();
        if (this._sumoEarlyHands.size < 16) {
          this._sumoEarlyHands.set(`${parts[1]}:${turn}:${pk}`, hand);
        }
      }
    }
  }

  _sumoNpcIndex() {
    return this._sumoMatch ? this._sumoMatch.players.indexOf(SUMO_NPC_ID) : -1;
  }

  _maybeResolveSumoTurn() {
    const match = this._sumoMatch;
    if (!match || match.finished) return;
    // NPCの手は決定的なので、相手の手が揃った時点で即解決する
    const npcIdx = this._sumoNpcIndex();
    if (npcIdx >= 0 && this._sumoHands[1 - npcIdx] && !this._sumoHands[npcIdx]) {
      const prevHand = match.lastResult ? match.lastResult.hands[1 - npcIdx] : null;
      this._sumoHands[npcIdx] = sumoNpcHand(match.matchId, match.turn, this._sumoStage || 1, prevHand);
    }
    if (this._sumoHands[0] && this._sumoHands[1]) this._resolveSumoTurnNow();
  }

  _resolveSumoTurnNow() {
    const match = this._sumoMatch;
    if (!match || match.finished) return;
    const npcIdx = this._sumoNpcIndex();
    if (npcIdx >= 0 && !this._sumoHands[npcIdx]) {
      const prevHand = match.lastResult ? match.lastResult.hands[1 - npcIdx] : null;
      this._sumoHands[npcIdx] = sumoNpcHand(match.matchId, match.turn, this._sumoStage || 1, prevHand);
    }
    this._sumoMatch = resolveSumoTurn(
      match, this._sumoHands[0] || 'idle', this._sumoHands[1] || 'idle');
    this._sumoHands = [null, null];
    if (this._sumoMyIndex() >= 0) {
      if (!this._sumoRunStats) this._sumoRunStats = { totalTurns: 0, continues: 0, pvpWins: 0 };
      this._sumoRunStats.totalTurns += 1;
    }
    const lr = this._sumoMatch.lastResult;
    if (lr && lr.thrown) this._playSumoSfx('urouroSumoThrow', 0.8);
    else if (lr && lr.sukashi) this._playSumoSfx('urouroSumoSukashi', 0.65);
    else if (lr && lr.push) this._playSumoSfx('urouroSumoPush', 0.6);
    this._sumoClearStageBanner();
    this._sumoTurnDeadline = Date.now() + SUMO_TURN_MS;
    if (this._sumoMatch.finished) this._onSumoMatchFinished();
    this._renderSumoPanel();
  }

  // クリア報酬+5は、主の確定でクリアが決まってから一度だけ渡す
  // （横綱に勝っても列に人がいれば対人戦が先で、負けるとクリアにならない）
  _sumoMaybeAwardClearBonus() {
    const match = this._sumoMatch;
    if (!this._sumoCleared || this._sumoClearRewarded) return;
    if (!match || !match.finished) return;
    const idx = this._sumoMyIndex();
    if (idx < 0) return;
    const iCleared = match.winner === idx;
    if (!iCleared) return;
    this._sumoClearRewarded = true;
    this._gainUro(SUMO_REWARD_CLEAR);
    this._bumpCounter('sumoRewardsEarned', SUMO_REWARD_CLEAR);
    this._bumpCounter('sumoClears');
    this._playSumoSfx('urouroSumoClear', 0.8);
    this._playSumoSfx('urouroSumoReward', 0.8);
  }

  _clearSumoHostWaitTimer() {
    if (this._sumoHostWaitTimer) {
      clearTimeout(this._sumoHostWaitTimer);
      this._sumoHostWaitTimer = null;
    }
  }

  _scheduleSumoHostWaitTimeout() {
    this._clearSumoHostWaitTimer();
    this._sumoHostWaitTimer = setTimeout(() => {
      this._sumoHostWaitTimer = null;
      if (this._sumoIsHost() || this._sumoSessionEnded) return;
      if (!this._sumoMatch || !this._sumoMatch.finished || this._sumoNext) return;
      this._sumoSessionEnded = true;
      this._sumoHostLost = true;
      this._sumoQueue = [];
      this._sumoNext = null;
      this._sumoJoinPending = false;
      this._sumoLeavePending = false;
      this._sumoCoinConfirm = null;
      this._sumoUpdateContinueStage();
      this._sumoScheduleAttract(true);
      this._renderSumoPanel();
    }, SUMO_HOST_TIMEOUT_MS);
  }

  _sumoOnLeavePlaza({ isUnload = false } = {}) {
    const me = this._sumoMyPk();
    if (this._sumoIsHost() && this._sumoCabinetId && !this._sumoSessionEnded) {
      const prevTargets = [
        ...(this._sumoQueue || []).map(e => e && e.pk),
        ...(this._sumoNext && Array.isArray(this._sumoNext.players) ? this._sumoNext.players : [])
      ];
      this._sumoSessionEnded = true;
      this._sumoNext = null;
      this._sumoQueue = [];
      this._sumoCleared = false;
      this._sumoBroadcastState(prevTargets);
    } else if (!this._sumoPassiveView && this._sumoCabinetId && !this._sumoSessionEnded) {
      const inQueue = !!me && (this._sumoQueue || []).some(e => e.pk === me);
      const inNext = !!me && this._sumoNext && this._sumoNext.players.includes(me);
      if (inQueue || this._sumoJoinPending || inNext) {
        this._sendSumoSignal(`leave:${this._sumoCabinetId}`, this._sumoHostPk);
        this._sumoJoinPending = false;
        this._sumoLeavePending = false;
        this._sumoLeftQueue = true;
      }
    }
    if (!isUnload) {
      const timers = [
        '_sumoNextTimer', '_sumoProbeTimer', '_sumoProbeReplyTimer',
        '_sumoHostWaitTimer', '_sumoStageBannerTimer', '_sumoClearFanfareTimer'
      ];
      for (const field of timers) {
        if (this[field]) { clearTimeout(this[field]); this[field] = null; }
      }
      if (this._sumoTimer) { clearInterval(this._sumoTimer); this._sumoTimer = null; }
      this._sumoStopContinueCountdown();
      this._sumoSearching = false;
      this._sumoCoinConfirm = null;
      if (this.sumoPanelEl && !this.sumoPanelEl.hidden) {
        this._setSumoPanelVisible(false, { resumeJukebox: false });
      }
      const inMyActiveMatch = !this._sumoIsHost()
        && this._sumoMatch && !this._sumoMatch.finished
        && this._sumoMyIndex() >= 0;
      if (!inMyActiveMatch) {
        this._sumoNext = null;
        this._sumoQueue = [];
        this._sumoSessionEnded = true;
      }
      this._syncGameButtonLiveDot();
    }
  }

  // 決着: 報酬と記録、連勝。次試合（または筐体終了）は主だけが確定して
  // 配り、他の端末は主の確定合図を待つ（幕間に乱入した人はその次から）。
  _onSumoMatchFinished() {
    const match = this._sumoMatch;
    if (!match || !match.finished) return;
    if (this._sumoTimer) { clearInterval(this._sumoTimer); this._sumoTimer = null; }
    this._sumoClearStageBanner();
    const idx = this._sumoMyIndex();
    const isNpcMatch = match.players.includes(SUMO_NPC_ID);
    const isCanceled = match.kimarite === 'cancel';
    const isDoubleForfeit = match.kimarite === 'double_forfeit';
    // NPC戦の引き分け・両者不戦敗は負けの音。対人戦通常引き分け・取り消しは無音
    const npcDraw = match.winner === 'draw' && isNpcMatch;
    if (!isCanceled && idx >= 0 && (match.winner !== 'draw' || npcDraw || isDoubleForfeit)) {
      this._playSumoSfx(match.winner === idx ? 'urouroSumoWin' : 'urouroSumoLose', 0.7);
    }
    if (!isCanceled && idx >= 0 && !this._sumoRewarded) {
      this._sumoRewarded = true;
      const reward = sumoRewardFor(match, idx);
      if (reward > 0) {
        this._gainUro(reward);
        this._bumpCounter('sumoRewardsEarned', reward);
        this._playSumoSfx('urouroSumoReward', 0.75);
      }
      const prefix = isNpcMatch ? 'sumoNpc' : 'sumo';
      const outcome = match.winner === 'draw' ? 'Draws'
        : match.winner === idx ? 'Wins' : 'Losses';
      this._bumpCounter(`${prefix}${outcome}`);
      if (match.winner === idx) {
        if (!isNpcMatch) {
          if (!this._sumoRunStats) this._sumoRunStats = { totalTurns: 0, continues: 0, pvpWins: 0 };
          this._sumoRunStats.pvpWins += 1;
          if (this._sumoIntruderPk === this._sumoMyPk()) {
            this._bumpCounter('sumoIntrudeWins');
          }
        }
        const kim = { throw: 'sumoKimariteThrow', oshidashi: 'sumoKimariteOshidashi', sukashi: 'sumoKimariteSukashi' }[match.kimarite];
        if (kim) this._bumpCounter(kim);
      }
      this._checkAchievements();
    }
    if (!isCanceled) this._sumoMaybeAwardClearBonus();
    // 連勝は対人戦だけを数える。NPC戦に勝っても増えず、対人戦で
    // 勝ち残っている人の連勝はNPC戦を挟んでもそのまま（表示は対人戦中だけ）。
    // NPCに負ける／引き分ける／両者不戦敗はランが終わるので連勝も消す。
    // 対人戦引き分けは再戦・取り消しは開始前キャンセルなので連勝はそのまま。
    if (isCanceled) {
      // 連勝は変更しない
    } else if (isDoubleForfeit) {
      this._sumoStreak = null;
    } else if (!isNpcMatch && match.winner !== 'draw') {
      const winnerPk = match.players[match.winner];
      this._sumoStreak = this._sumoStreak && this._sumoStreak.pk === winnerPk
        ? { pk: winnerPk, count: this._sumoStreak.count + 1 }
        : { pk: winnerPk, count: 1 };
      if (!this._sumoPassiveView && winnerPk === this._sumoMyPk()) {
        this._recordCounterMax('sumoBestStreak', this._sumoStreak.count);
      }
    } else if (isNpcMatch) {
      const winnerPk = match.winner === 'draw' ? null : match.players[match.winner];
      if (!winnerPk || winnerPk === SUMO_NPC_ID
        || !this._sumoStreak || this._sumoStreak.pk !== winnerPk) {
        this._sumoStreak = null;
      }
    }
    if (!this._sumoIsHost()) {
      this._sumoUpdateContinueStage();
      // 主の確定合図で次試合が決まる。それまでは結果表示のまま待つ。
      // 確定が決着より先に届いていたら、保持した次試合へ幕間後に進む
      // （ここで消すと列だけ消えて対人戦にならない）。
      if (this._sumoNext) {
        this._clearSumoHostWaitTimer();
        if (!this._sumoNextTimer) {
          this._sumoNextTimer = setTimeout(() => this._sumoAdvanceToNext(), 3000);
        }
      } else if (!this._sumoSessionEnded) {
        this._scheduleSumoHostWaitTimeout();
      }
      return;
    }
    const pairing = sumoNextPairing(
      match, (this._sumoQueue || []).map(e => e.pk), this._sumoStage || 1);
    if (!pairing || pairing.cleared) {
      // NPCに負ける／引き分けて列も空: 筐体終了。横綱に勝ったらクリアで終了
      this._sumoNext = null;
      this._sumoQueue = [];
      this._sumoSessionEnded = true;
      this._syncGameButtonLiveDot();
      this._sumoCleared = !!(pairing && pairing.cleared);
      this._sumoUpdateContinueStage();
      this._sumoMaybeAwardClearBonus();
      if (this._sumoContinueStage && !this._sumoCleared) this._sumoStartContinueCountdown();
      this._sumoBroadcastState();
      if (this._sumoCleared) {
        this._sumoEnterClearState();
      } else {
        // 「もう一回」のまま放置されたらアトラクトへ。コンティニュー時は
        // 無音の間とカウントダウン、GAME OVER表示の分だけ後ろへずらす
        this._sumoScheduleAttract(true, this._sumoAttractDelayAfterFinish());
      }
      return;
    }
    const rest = new Set(pairing.queue);
    this._sumoQueue = (this._sumoQueue || []).filter(e => rest.has(e.pk));
    this._sumoNext = {
      players: pairing.players,
      stage: pairing.stage || 1,
      matchId: `${this._sumoCabinetId}-r${(this._sumoRound || 1) + 1}`,
      // 列の先頭が挑む対人戦は乱入戦（挑戦者演出を出す）。
      // 対人戦引き分けの再戦は乱入ではない
      intrude: !pairing.rematch && !pairing.players.includes(SUMO_NPC_ID)
    };
    this._sumoBroadcastState();
    if (this._sumoNextTimer) clearTimeout(this._sumoNextTimer);
    // 結果を少し見せてから次の試合へ（全員の画面で同じ組み合わせ）
    this._sumoNextTimer = setTimeout(() => this._sumoAdvanceToNext(), 3000);
  }

  _sumoAdvanceToNext() {
    if (this._sumoNextTimer) { clearTimeout(this._sumoNextTimer); this._sumoNextTimer = null; }
    const next = this._sumoNext;
    if (!next) return;
    this._sumoNext = null;
    if (next.intrude && this._sumoMatch && !this._sumoMatch.finished
      && this._sumoMatch.players.includes(SUMO_NPC_ID)) {
      // 中断されたNPC戦は報酬・記録なしで畳む。乱入された側を
      // 「残る側」として勝ち扱いにしておくと、プレイ料の再徴収もない
      const defenderIdx = this._sumoMatch.players.indexOf(next.players[0]);
      this._sumoMatch = {
        ...this._sumoMatch, finished: true,
        winner: defenderIdx >= 0 ? defenderIdx : 0
      };
      this._sumoHands = [null, null];
    }
    if (next.intrude) this._sumoIntruderPk = next.players[1];
    if (next.intrude) {
      // 乱入戦の頭でも「挑戦者現る！」を少し残す
      this._sumoChallengerUntil = Date.now() + 1200;
      setTimeout(() => this._renderSumoPanel(), 1250);
    }
    this._sumoRound = (this._sumoRound || 1) + 1;
    this._sumoStage = next.stage || 1;
    this._startSumoMatch(next.matchId, next.players[0], next.players[1]);
    if (this._sumoIsHost()) this._sumoBroadcastState();
  }

  _sumoTick() {
    const match = this._sumoMatch;
    if (!match || match.finished) return;
    if (Date.now() >= this._sumoTurnDeadline) {
      this._resolveSumoTurnNow();
    } else if (this.sumoPanelEl && !this.sumoPanelEl.hidden) {
      this._renderSumoPanel();
    }
  }


  // 土俵の力士（うろびと姿）。顔アイコン＋体＋帽子、NPCは番付の格で
  // 大きさと色を変える。モーションは直前ターンの手・決着から決める。
  _sumoMotionClass(idx, match) {
    const last = match.lastResult;
    if (match.finished) {
      if (match.winner === 'draw') return '';
      if (match.kimarite === 'throw') {
        return idx === match.winner ? 'is-motion-throw' : 'is-motion-thrown';
      }
      return idx === match.winner ? 'is-motion-win' : 'is-motion-fall';
    }
    if (!last) return '';
    if (last.bracedNow === idx) return 'is-motion-brace';
    if (last.sukashi && last.turnWinner !== null && idx !== last.turnWinner) {
      return 'is-motion-stumble';
    }
    const hand = last.hands[idx];
    return hand && hand !== 'idle' ? `is-motion-${hand}` : '';
  }

  // 影は力士の外、土俵のすぐ上の層に置く（z-index は CSS）。
  // 回転はしないが、体の移動には追随して常に体の下にある
  _sumoShadowHtml(pk, idx, match, stageOverride = null) {
    const side = idx === 0 ? 'is-a' : 'is-b';
    const dir = idx === 0 ? 1 : -1;
    const offset = match.pos * 26 + (idx === 0 ? -36 : 36);
    const motion = this._sumoMotionClass(idx, match);
    let scale = 1;
    if (pk === SUMO_NPC_ID) {
      const stage = Math.min(SUMO_MAX_STAGE, Math.max(1, stageOverride || this._sumoStage || 1));
      scale = [0.84, 0.92, 1, 1.1, 1.22][stage - 1];
    }
    return `<span class="urouro-sumo-shadow ${side} ${motion}" aria-hidden="true"`
      + ` style="--sumo-offset:${offset}px;--sumo-scale:${scale};--sumo-dir:${dir}"></span>`;
  }

  _sumoPortraitHtml(pk, stageOverride = null) {
    if (pk === SUMO_NPC_ID) {
      const stage = Math.min(SUMO_MAX_STAGE, Math.max(1, stageOverride || this._sumoStage || 1));
      return sumoNpcPixelSvg(stage);
    }
    let pic = (this._sumoPics && this._sumoPics[pk]) || '';
    if (!pic) {
      try { pic = this._resolveProfile(pk).picture || ''; } catch (_e) { pic = ''; }
    }
    if (/^https?:\/\//.test(pic)) {
      return `<img src="${escapeHtml(pic)}" alt="" decoding="sync" referrerpolicy="no-referrer">`;
    }
    return `<span>${escapeHtml((this._sumoDisplayName(pk) || '?').slice(0, 1))}</span>`;
  }

  _sumoFighterHtml(pk, idx, match, stageOverride = null) {
    const side = idx === 0 ? 'is-a' : 'is-b';
    const dir = idx === 0 ? 1 : -1;
    const offset = match.pos * 26 + (idx === 0 ? -36 : 36);
    const motion = this._sumoMotionClass(idx, match);
    let scale = 1;
    let faceHtml;
    let bodyStyle;
    let footColor;
    let mawashi = idx === 0 ? '#3b82c4' : '#d9534f';
    let extra = '';
    if (pk === SUMO_NPC_ID) {
      const stage = Math.min(SUMO_MAX_STAGE, Math.max(1, stageOverride || this._sumoStage || 1));
      // 番付が上がるほど大きく、色も締まる（横綱は金まわし）
      scale = [0.84, 0.92, 1, 1.1, 1.22][stage - 1];
      const body = ['#f6e3c5', '#f2d5a7', '#eec27f', '#e5a95c', '#d98e3b'][stage - 1];
      const edge = ['#c9a86a', '#b98d4f', '#a87a3a', '#8f6528', '#75511c'][stage - 1];
      mawashi = ['#8a8f98', '#5b7fa6', '#3f6b4f', '#7a3b5e', '#c9a227'][stage - 1];
      bodyStyle = `background:${body};border-color:${edge}`;
      footColor = edge;
      faceHtml = `<span class="urouro-sumo-face is-npc is-stage-${stage}" style="background:${body};border-color:${edge}">${sumoNpcPixelSvg(stage)}</span>`;
      extra = '<span class="urouro-sumo-topknot" aria-hidden="true"></span>';
    } else {
      const palette = pubkeyToPastelColor(pk);
      bodyStyle = `background:${palette.bodyBg};border-color:${palette.bodyStroke}`;
      footColor = palette.bodyStroke;
      let pic = (this._sumoPics && this._sumoPics[pk]) || '';
      if (!pic) {
        try { pic = this._resolveProfile(pk).picture || ''; } catch (_e) { pic = ''; }
      }
      const av = this.engine ? this.engine.avatars.get(pk) : null;
      const frame = av && av.faceFrame === 'circle' ? ' is-circle' : '';
      faceHtml = /^https?:\/\//.test(pic)
        ? `<span class="urouro-sumo-face${frame}" style="border-color:${palette.bodyStroke}"><img src="${escapeHtml(pic)}" alt="" decoding="sync" referrerpolicy="no-referrer"></span>`
        : `<span class="urouro-sumo-face${frame}" style="background:${palette.bodyHighlight};border-color:${palette.bodyStroke}">${escapeHtml((this._sumoDisplayName(pk) || '?').slice(0, 1))}</span>`;
      const equipped = (av && av.equipment)
        || (pk === this._sumoMyPk() && this._equipment ? this._equipment.equipped : null) || {};
      // 装備は帽子（あたま）だけ。手持ち・お供は土俵に出さない（武器禁止）
      const headItem = getUrouroItem(equipped.head);
      if (headItem && headItem.slot === 'head' && headItem.draw && headItem.draw.startsWith('sumo-')) {
        extra += `<span class="urouro-sumo-equip is-head is-sumo-hat is-${headItem.draw}" aria-hidden="true">${sumoHatSvg(headItem.draw)}</span>`;
      } else if (headItem && headItem.slot === 'head' && headItem.emoji) {
        extra += `<span class="urouro-sumo-equip is-head" aria-hidden="true">${escapeHtml(headItem.emoji)}</span>`;
      }
    }
    return `<span class="urouro-sumo-rikishi ${side}" style="transform:translateX(${offset}px) scale(${scale});--sumo-dir:${dir}">`
      + `<span class="urouro-sumo-fighter ${motion}">`
      // 腕は相手方向へ伸ばす。B側は scaleX で鏡映し（--sumo-dir）。
      // 奥の腕は体の後ろ、手前の腕は体の前に描くので層を分ける
      + `<span class="urouro-sumo-arms is-back-layer" aria-hidden="true">`
      + `<span class="urouro-sumo-arm is-back" style="${bodyStyle}"></span></span>`
      + extra + faceHtml
      + `<span class="urouro-sumo-body" style="${bodyStyle}">`
      + `<span class="urouro-sumo-mawashi" style="background:${mawashi}"></span></span>`
      // 短い足は広場と同じ楕円2つ（体の縁色）。影と違い体と一緒に倒れる
      + `<span class="urouro-sumo-feet" aria-hidden="true">`
      + `<span class="urouro-sumo-foot is-l" style="background:${footColor}"></span>`
      + `<span class="urouro-sumo-foot is-r" style="background:${footColor}"></span></span>`
      + `<span class="urouro-sumo-arms is-front-layer" aria-hidden="true">`
      + `<span class="urouro-sumo-arm is-front" style="${bodyStyle}"></span></span>`
      + '</span></span>';
  }

  _renderSumoPanel() {
    const panel = this.sumoPanelEl;
    if (!panel || panel.hidden) return;
    const match = this._sumoMatch;
    const myIdx = this._sumoMyIndex();
    const me = this._sumoMyPk();
    const nameOf = (pk) => this._sumoDisplayName(pk);
    // 筐体開始の確認中は直前の決着画面（決まり手・結果）を出さないが、
    // 土俵自体は出す（NPC同士のプレビュー／アトラクト）。
    // 確認は土俵の下、「もう一回」があった本編の位置に出す。
    // 乱入の確認も土俵を見せたまま、乱入ボタンの位置（下部）に出す
    const cabinetConfirm = this._sumoCoinConfirm === 'cabinet'
      || this._sumoCoinConfirm === 'continue';
    const attractMatch = this._sumoAttractMatch || null;
    const previewMatch = !attractMatch && !match
      ? createSumoMatch('attract-preview', SUMO_NPC_ID, SUMO_NPC_ID, 0) : null;
    const displayMatch = attractMatch || previewMatch || match;
    const displayStages = attractMatch
      ? (this._sumoAttractStages || [1, 3])
      : previewMatch ? [2, 4] : null;
    const coinConfirmHtml = () => {
      const confirmKey = this._sumoCoinConfirm === 'join'
        ? 'urouro.sumo.coinConfirmJoin'
        : this._sumoCoinConfirm === 'continue'
          ? 'urouro.sumo.coinConfirmContinue' : 'urouro.sumo.coinConfirm';
      // アトラクト中は「やめておく」を出さない（狭いパネルで改行して
      // 2行になるうえ、閉じるのは右上の×で足りる）
      return `<div class="urouro-sumo-coin-box">`
        + `<p class="urouro-sumo-coin-confirm">${escapeHtml(
          tr(confirmKey, {
            n: this._sumoCoinConfirm === 'cabinet' ? SUMO_START_FEE
              : this._sumoCoinConfirm === 'continue' ? SUMO_CONTINUE_FEE : SUMO_PLAY_FEE,
            stage: this._sumoContinueStage || 1
          }))}</p>`
        + `<div class="urouro-sumo-coin-actions">`
        + `<button type="button" class="urouro-sumo-cta is-coin" data-sumo="coin">🪙 ${escapeHtml(tr('urouro.sumo.coinInsert'))}</button>`
        + (attractMatch ? '' : `<button type="button" class="urouro-sumo-btn-sub" data-sumo="coin-cancel">${escapeHtml(tr('urouro.sumo.coinCancel'))}</button>`)
        + `</div></div>`;
    };
    // NPCに負けた直後は「もう一回」ではなく「コンティニュー」
    // （負けたステージから再戦）。それ以外は従来どおり「もう一回」。
    // 観戦していた試合の決着では、権利が残っていても出さない
    // （決着画面を捨てた後のアトラクト・確認中は match が無い）
    const showContinue = !!this._sumoContinueStage && (!match
      || (myIdx >= 0 && match.players.includes(SUMO_NPC_ID)
        && match.winner !== myIdx));
    const againHtml = () => `<div class="urouro-sumo-cta-row">`
      + (showContinue
        ? `<button type="button" class="urouro-sumo-cta is-continue" data-sumo="continue">${escapeHtml(tr('urouro.sumo.continue'))}</button>`
        : `<button type="button" class="urouro-sumo-cta is-start" data-sumo="again">${escapeHtml(tr('urouro.sumo.again'))}</button>`)
      + `<span class="urouro-sumo-fee">${escapeHtml(tr('urouro.sumo.fee', {
        n: showContinue ? SUMO_CONTINUE_FEE : SUMO_START_FEE
      }))}</span></div>`;
    let html = `<div class="urouro-sumo-title">`
      + `<span class="urouro-sumo-title-brand">`
      + `<span class="urouro-sumo-title-badge" aria-hidden="true">${escapeHtml(tr('urouro.sumo.titleSub'))}</span>`
      + `<span class="urouro-sumo-title-name">${escapeHtml(tr('urouro.sumo.title'))}</span>`
      + `</span>`
      + `<span class="urouro-sumo-title-actions">`
      + `<button type="button" class="urouro-sumo-bgm-toggle" data-sumo="bgm"`
      + ` aria-pressed="${this._sumoBgmMuted ? 'false' : 'true'}"`
      + ` aria-label="${escapeHtml(tr('urouro.sumo.bgm'))}">`
      + `${this._sumoBgmMuted ? '🔇' : '♪'} BGM ${this._sumoBgmMuted ? 'OFF' : 'ON'}</button>`
      // 閉じるのは他のパネルと同じ右上の×（外側タップ・Escでも閉じる）
      + `<button type="button" class="urouro-sumo-close" data-sumo="close"`
      + ` aria-label="${escapeHtml(tr('urouro.sumo.close'))}">×</button>`
      + `</span></div>`
      + `<div class="urouro-sumo-scroll${this._sumoCleared && this._sumoSessionEnded && !this._sumoCoinConfirm && !this._sumoClearFanfareActive() ? ' is-clear-tap' : ''}">`;
    const showStage = !cabinetConfirm && !attractMatch && match && match.players.includes(SUMO_NPC_ID);
    const showChallenger = !cabinetConfirm && !attractMatch && !!(this._sumoChallengerUntil && Date.now() < this._sumoChallengerUntil);
    // 連勝表示は対人戦中（決着後の幕間含む）だけ。NPC戦では出さない
    const showStreak = !cabinetConfirm && !attractMatch && match
      && !match.players.includes(SUMO_NPC_ID)
      && !!(this._sumoStreak && this._sumoStreak.count >= 2
      && match.players.includes(this._sumoStreak.pk));
    html += `<div class="urouro-sumo-hud-bar">`;
    if (showStage) {
      const stageNum = Math.min(SUMO_MAX_STAGE, Math.max(1, this._sumoStage || 1));
      html += `<p class="urouro-sumo-stage is-stage-${stageNum}">${escapeHtml(tr('urouro.sumo.stage', {
        n: this._sumoStage || 1, max: SUMO_MAX_STAGE, name: this._sumoNpcName()
      }))}</p>`;
    }
    if (showStreak) {
      html += `<p class="urouro-sumo-streak">${escapeHtml(tr('urouro.sumo.streak', {
        name: nameOf(this._sumoStreak.pk), n: this._sumoStreak.count
      }))}</p>`;
    }
    if (!showStage && !showStreak) {
      const isPvp = !cabinetConfirm && match && !match.players.includes(SUMO_NPC_ID);
      const modeClass = attractMatch ? 'is-demo' : (isPvp ? 'is-pvp' : 'is-arcade');
      const modeLabel = attractMatch ? 'DEMO PLAY' : (isPvp ? 'VERSUS MATCH' : 'ARCADE MODE');
      html += `<p class="urouro-sumo-mode-tag ${modeClass}">${modeLabel}</p>`;
    }
    html += `</div>`;
    if (this._sumoNoFunds) {
      html += `<p class="urouro-sumo-nofunds">${escapeHtml(
        tr('urouro.sumo.noFunds', { n: this._sumoNoFundsFee || SUMO_PLAY_FEE }))}</p>`;
    }
    let sumoQuitInSubrow = false;
    if (displayMatch) {
      const match = displayMatch;
      const [a, b] = match.players;
      const displayNameOf = (pk, idx) => displayStages
        ? this._sumoNpcRank(displayStages[idx])
        : (pk === SUMO_NPC_ID ? this._sumoNpcRank(this._sumoStage || 1) : nameOf(pk));
      const tagA = displayStages ? 'CPU' : (a === SUMO_NPC_ID ? 'CPU' : '1P');
      const tagB = displayStages ? 'CPU' : (b === SUMO_NPC_ID ? 'CPU' : '2P');
      html += `<div class="urouro-sumo-names">`
        + `<span class="urouro-sumo-name-plate is-a">`
        + `<span class="urouro-sumo-side-tag" aria-hidden="true">${tagA}</span>`
        + `<span class="urouro-sumo-name-text">${escapeHtml(displayNameOf(a, 0))}</span>`
        + `</span>`
        + `<span class="urouro-sumo-names-vs" aria-hidden="true">VS</span>`
        + `<span class="urouro-sumo-name-plate is-b">`
        + `<span class="urouro-sumo-name-text">${escapeHtml(displayNameOf(b, 1))}</span>`
        + `<span class="urouro-sumo-side-tag" aria-hidden="true">${tagB}</span>`
        + `</span></div>`;
      // 土俵の色はNPCステージで変わる（進むほど濃く、横綱は紫＋金）。
      // 対人戦とコイン確認前のプレビューは通常の砂色。アトラクトは
      // 対戦ペアの上位ステージの色で、組み合わせごとに変わって見える
      const dohyoStage = attractMatch
        ? Math.max(displayStages[0], displayStages[1])
        : !previewMatch && match.players.includes(SUMO_NPC_ID)
          ? Math.min(SUMO_MAX_STAGE, Math.max(1, this._sumoStage || 1)) : null;
      // ステージ開始のバナー（土俵中央にVSカットインを重ねる）。決着音の後に
      // 次のステージ名と相手ドット絵・掛け声が出るので、切り替わりが分かる
      const stageBanner = !attractMatch && !previewMatch && dohyoStage
        && !match.finished && this._sumoStageBannerUntil
        && Date.now() < this._sumoStageBannerUntil
        && this._sumoStageBannerStage === dohyoStage
        ? `<div class="urouro-sumo-stage-banner is-stage-${dohyoStage}" data-sumo-stage-banner="${escapeHtml(match.matchId)}:${dohyoStage}">`
          + `<span class="urouro-sumo-vs-stage">${escapeHtml(tr('urouro.sumo.stage', {
            n: dohyoStage, max: SUMO_MAX_STAGE,
            name: this._sumoNpcName(dohyoStage)
          }))}</span>`
          + `<span class="urouro-sumo-vs-row" aria-hidden="true">`
          + `<span class="urouro-sumo-vs-portrait is-a">${this._sumoPortraitHtml(a)}</span>`
          + `<span class="urouro-sumo-vs-badge">VS</span>`
          + `<span class="urouro-sumo-vs-portrait is-b">${this._sumoPortraitHtml(b, dohyoStage)}</span>`
          + `</span>`
          + `<span class="urouro-sumo-vs-quote">${escapeHtml(tr(`urouro.sumo.quote${dohyoStage}`))}</span>`
          + `</div>` : '';
      const titleScreen = previewMatch && !this._sumoSearching
        ? `<div class="urouro-sumo-title-screen" aria-hidden="true">`
          + `<span class="urouro-sumo-title-sub">${escapeHtml(tr('urouro.sumo.titleSub'))}</span>`
          + `<span class="urouro-sumo-title-logo">${escapeHtml(tr('urouro.sumo.title'))}</span>`
          + `<span class="urouro-sumo-insert-coin">${escapeHtml(tr('urouro.sumo.insertCoin'))}</span>`
          + `</div>` : '';
      const continueOverlay = !attractMatch && !previewMatch && !stageBanner && !cabinetConfirm
        ? (showContinue && (this._sumoContinueCount || 0) > 0
          ? `<div class="urouro-sumo-continue-overlay">`
            + `<span class="urouro-sumo-continue-label">${escapeHtml(tr('urouro.sumo.continueHeading'))}</span>`
            + `<span class="urouro-sumo-continue-num" data-sumo-countdown>${this._sumoContinueCount}</span>`
            + `</div>`
          : this._sumoGameOver
            ? `<p class="urouro-sumo-gameover">${escapeHtml(tr('urouro.sumo.gameOver'))}</p>`
            : '')
        : '';
      const dohyoOverlay = attractMatch
        ? this._sumoAttractOverlayHtml()
        : (titleScreen || stageBanner || continueOverlay);
      const arenaPvp = !attractMatch && !previewMatch && !dohyoStage && !match.players.includes(SUMO_NPC_ID);
      const challengerOverlay = showChallenger
        ? `<p class="urouro-sumo-challenger">${escapeHtml(tr('urouro.sumo.challenger'))}</p>`
        : '';
      html += `<div class="urouro-sumo-arena${dohyoStage ? ` is-stage-${dohyoStage}` : (arenaPvp ? ' is-pvp' : '')}">`
        + `<div class="urouro-sumo-dohyo${attractMatch ? ' is-attract' : ''}`
        + `${dohyoStage ? ` is-stage-${dohyoStage}` : ''}">`
        // 影は両力士より先に描いて土俵のすぐ上の層に置く
        + this._sumoShadowHtml(a, 0, match, displayStages && displayStages[0])
        + this._sumoShadowHtml(b, 1, match, displayStages && displayStages[1])
        + this._sumoFighterHtml(a, 0, match, displayStages && displayStages[0])
        + this._sumoFighterHtml(b, 1, match, displayStages && displayStages[1])
        + dohyoOverlay
        + challengerOverlay
        + `</div></div>`;
      const last = match.lastResult;
      if (last) {
        const handName = (h) => tr(`urouro.sumo.${h}`);
        const handSpan = (h) => `<span class="urouro-sumo-hand is-${['tsuppari', 'gappuri', 'inasu', 'idle'].includes(h) ? h : 'idle'}">${escapeHtml(handName(h))}</span>`;
        html += `<p class="urouro-sumo-last">${handSpan(last.hands[0])}`
          + ` vs ${handSpan(last.hands[1])}`
          + `${last.sukashi && !match.finished ? ` ${escapeHtml(tr('urouro.sumo.kimarite.sukashi'))}` : ''}`
          + `${last.bracedNow !== null && last.bracedNow !== undefined ? ` ${escapeHtml(tr('urouro.sumo.braced'))}` : ''}</p>`;
      } else {
        // 前ターンの手が無い間（試合の1手目・アトラクト開始直後等）も
        // 行を確保し、2手目以降でボタン位置がずれないようにする
        html += `<p class="urouro-sumo-last is-empty" aria-hidden="true">&nbsp;</p>`;
      }
      html += `<div class="urouro-sumo-deck">`;
      if (attractMatch) {
        // アトラクトは音なしのNPC同士。決まり手だけ小さく出し、
        // コインを入れれば即自分のNPC戦が始まる。決まり手の行も常時確保する
        const kimariteText = match.finished && match.kimarite
          ? tr(`urouro.sumo.kimarite.${match.kimarite}`) : '';
        html += `<p class="urouro-sumo-kimarite${kimariteText ? '' : ' is-empty'}"`
          + `${kimariteText ? '' : ' aria-hidden="true"'}>`
          + `${kimariteText ? escapeHtml(kimariteText) : '&nbsp;'}</p>`;
        html += cabinetConfirm ? coinConfirmHtml() : againHtml();
      } else if (previewMatch) {
        if (this._sumoSearching) {
          html += `<p class="urouro-sumo-searching">${escapeHtml(tr('urouro.sumo.searching'))}</p>`;
        } else if (cabinetConfirm) {
          html += coinConfirmHtml();
        } else if (!this._sumoCoinConfirm) {
          html += againHtml();
        }
      } else if (match.finished) {
        // 報酬表示は対人戦だけ。NPC戦はクリア報酬（+5）のみ別行で出す
        const isNpcMatch = match.players.includes(SUMO_NPC_ID);
        let msg;
        if (match.winner === 'draw') {
          msg = tr('urouro.sumo.drawPlain');
        } else if (myIdx >= 0) {
          msg = match.winner === myIdx
            ? (isNpcMatch ? tr('urouro.sumo.winPlain')
              : tr('urouro.sumo.win', { n: SUMO_REWARD_WIN }))
            : tr('urouro.sumo.lose');
        } else {
          msg = tr('urouro.sumo.winner', { name: nameOf(match.players[match.winner]) });
        }
        if (match.kimarite) {
          html += `<p class="urouro-sumo-kimarite">${escapeHtml(tr(`urouro.sumo.kimarite.${match.kimarite}`))}</p>`;
        }
        html += `<p class="urouro-sumo-result">${escapeHtml(msg)}</p>`;
        if (this._sumoCleared) {
          html += `<p class="urouro-sumo-cleared">${escapeHtml(tr('urouro.sumo.cleared'))}</p>`;
          const iCleared = myIdx >= 0 && match.winner === myIdx;
          if (iCleared) {
            html += `<p class="urouro-sumo-clear-reward">${escapeHtml(
              tr('urouro.sumo.clearReward', { n: SUMO_REWARD_CLEAR }))}</p>`;
          }
          const rank = this._sumoClearRank();
          const stats = this._sumoRunStats || { totalTurns: 0, continues: 0, pvpWins: 0 };
          const slots = [];
          for (let s = 1; s <= SUMO_MAX_STAGE; s++) {
            slots.push(`<span class="urouro-sumo-clear-slot" title="${escapeHtml(this._sumoNpcName(s))}">`
              + `${sumoNpcPixelSvg(s)}`
              + `<span class="urouro-sumo-clear-ko">${escapeHtml(tr('urouro.sumo.clearDefeated'))}</span>`
              + `</span>`);
          }
          const statItems = [];
          if (stats.totalTurns > 0) {
            statItems.push(`<span>${escapeHtml(tr('urouro.sumo.clearTurns', { n: stats.totalTurns }))}</span>`);
          }
          statItems.push(`<span>${escapeHtml(stats.continues === 0
            ? tr('urouro.sumo.clearNoContinue')
            : tr('urouro.sumo.clearContinues', { n: stats.continues }))}</span>`);
          if (stats.pvpWins > 0) {
            statItems.push(`<span>${escapeHtml(tr('urouro.sumo.clearPvpWins', { n: stats.pvpWins }))}</span>`);
          }
          html += `<div class="urouro-sumo-clear-card">`
            + `<div class="urouro-sumo-clear-head">`
            + `<span class="urouro-sumo-clear-congrats">${escapeHtml(tr('urouro.sumo.congrats'))}</span>`
            + `<span class="urouro-sumo-clear-rank is-rank-${rank.toLowerCase()}">${escapeHtml(tr('urouro.sumo.clearRank', { rank }))}</span>`
            + `</div>`
            + `<div class="urouro-sumo-clear-roster">${slots.join('')}</div>`
            + `<div class="urouro-sumo-clear-stats">${statItems.join('')}</div>`
            + `</div>`;
        }
        if (this._sumoNext) {
          const nextName = (pk) => pk === SUMO_NPC_ID
            ? this._sumoNpcName(this._sumoNext.stage || 1) : nameOf(pk);
          html += `<p class="urouro-sumo-next">${escapeHtml(tr('urouro.sumo.next', {
            a: nextName(this._sumoNext.players[0]),
            b: nextName(this._sumoNext.players[1])
          }))}</p>`;
        } else if (this._sumoSessionEnded && !this._sumoCoinConfirm) {
          if (this._sumoHostLost) {
            html += `<p class="urouro-sumo-host-lost">${escapeHtml(tr('urouro.sumo.hostLost'))}</p>`;
          }
          // クリア画面は「勝負開始！」ボタンを出さず、放置かパネルタップでデモへ戻る。
          // 敗北後の無音の間も結果だけを見せ、コンティニュー画面はまだ出さない
          if (!this._sumoCleared && !this._sumoContinueDelayActive()) {
            html += againHtml();
          }
        }
      } else if (this._sumoNext && this._sumoNext.intrude
        && match.players.includes(SUMO_NPC_ID)) {
        // 乱入で中断されたNPC戦。手は出さず乱入戦の開始を待つ。
        // 次試合の当事者は観戦者ではないので、開始待ちとして出す
        const waitingKey = me && !this._sumoPassiveView && this._sumoNext.players.includes(me)
          ? 'urouro.sumo.matchStarting' : 'urouro.sumo.spectating';
        html += `<p class="urouro-sumo-spectating">${escapeHtml(tr(waitingKey))}</p>`;
      } else if (myIdx >= 0) {
        const remain = this._sumoTurnRemainSec();
        const chosen = this._sumoHands[myIdx];
        const prompt = chosen
          ? tr('urouro.sumo.chosen', { hand: tr(`urouro.sumo.${chosen}`) })
          : tr('urouro.sumo.yourTurn');
        html += `<p class="urouro-sumo-prompt${chosen ? ` urouro-sumo-chosen is-${chosen}` : ''}">`
          + `<span class="urouro-sumo-prompt-text">${escapeHtml(prompt)}</span>`
          + `<span class="urouro-sumo-timer" data-sumo-remain>${remain}</span></p>`;
        const handBtn = (h) => `<button type="button" data-sumo-hand="${h}"`
          + ` class="is-${h}${chosen === h ? ' is-selected' : ''}"`
          + ` aria-pressed="${chosen === h ? 'true' : 'false'}"`
          + `${chosen ? ' disabled' : ''}>`
          + `${escapeHtml(tr(`urouro.sumo.${h}`))}</button>`;
        html += '<div class="urouro-sumo-hands">'
          + ['tsuppari', 'gappuri', 'inasu'].map(handBtn).join('')
          + '</div>';
        // 「なにもしない」と不戦敗の「退出」は同じ行にまとめる。
        // なにもしないは中央、退出は右下（縦に並ぶと間延びするため）
        sumoQuitInSubrow = true;
        html += '<div class="urouro-sumo-hands urouro-sumo-subrow">'
          + handBtn('idle')
          + `<button type="button" class="urouro-sumo-quit" data-sumo="quit">`
          + `${escapeHtml(tr('urouro.sumo.quit'))}</button>`
          + '</div>';
      } else {
        const waitingKey = me && !this._sumoPassiveView && this._sumoNext && this._sumoNext.players.includes(me)
          ? 'urouro.sumo.matchStarting' : 'urouro.sumo.spectating';
        html += `<p class="urouro-sumo-spectating">${escapeHtml(tr(waitingKey))}</p>`;
      }
    }
    // 順番待ちの列と乱入・離脱（観戦者にも見える）。
    // 筐体開始の確認中は直前の筐体の列も出さない
    const queue = cabinetConfirm || attractMatch || previewMatch ? [] : (this._sumoQueue || []);
    if (queue.length) {
      const myPos = queue.findIndex(e => e.pk === me);
      // 待ち列はアイコン/人形中心。名前は小さく添え、自分は光らせる
      const chips = queue.map((e) => {
        let pic = (this._sumoPics && this._sumoPics[e.pk]) || '';
        if (!pic) {
          try { pic = this._resolveProfile(e.pk).picture || ''; } catch (_e) { pic = ''; }
        }
        const face = /^https?:\/\//.test(pic)
          ? `<img class="urouro-sumo-queue-face" src="${escapeHtml(pic)}" alt="" decoding="sync" referrerpolicy="no-referrer">`
          : '<span class="urouro-sumo-queue-face is-doll" aria-hidden="true">🪆</span>';
        const label = e.pk === me ? tr('urouro.sumo.you') : nameOf(e.pk);
        return `<span class="urouro-sumo-queue-chip${e.pk === me ? ' is-me' : ''}"`
          + ` title="${escapeHtml(nameOf(e.pk))}">${face}`
          + `<span class="urouro-sumo-queue-name">${escapeHtml(label)}</span></span>`;
      }).join('');
      html += `<div class="urouro-sumo-queue"><span>${escapeHtml(tr('urouro.sumo.queue', {
        names: ''
      }))}</span>${chips}`
        + `${myPos >= 0 ? `<span>${escapeHtml(tr('urouro.sumo.queuePos', { n: myPos + 1 }))}</span>` : ''}</div>`;
    }
    if (!cabinetConfirm && !attractMatch && !previewMatch && this._sumoJoinPendingActive()) {
      html += `<p class="urouro-sumo-join-pending">${escapeHtml(tr('urouro.sumo.joinPending'))}</p>`;
    }
    const meInQueue = queue.some(e => e.pk === me);
    const meInNext = !!(this._sumoNext && me && this._sumoNext.players.includes(me));
    const leavePending = !cabinetConfirm && !attractMatch && !previewMatch && this._sumoLeavePendingActive();
    if (leavePending) {
      html += `<p class="urouro-sumo-join-pending">${escapeHtml(tr('urouro.sumo.leavePending'))}</p>`;
    } else if (this._sumoCoinConfirm === 'join') {
      // 乱入の確認は乱入ボタンがあった下部に出す（土俵は見えたまま）
      html += coinConfirmHtml();
    } else if (!cabinetConfirm && this._sumoCanJoinQueue()) {
      html += `<div class="urouro-sumo-cta-row">`
        + `<button type="button" class="urouro-sumo-cta is-join" data-sumo="join">${escapeHtml(tr('urouro.sumo.join'))}</button>`
        + `<span class="urouro-sumo-fee">${escapeHtml(tr('urouro.sumo.fee', { n: SUMO_PLAY_FEE }))}</span></div>`;
    } else if (!this._sumoPassiveView && meInQueue) {
      html += `<div class="urouro-sumo-cta-row">`
        + `<button type="button" class="urouro-sumo-btn-sub" data-sumo="leave">${escapeHtml(tr('urouro.sumo.leaveQueue'))}</button></div>`;
    } else if (!cabinetConfirm && !attractMatch && !previewMatch && match && !this._sumoSessionEnded
      && !meInNext && (!match.finished ? myIdx < 0 : !!this._sumoNext)
      && !this._sumoJoinPendingActive() && queue.length >= SUMO_MAX_QUEUE) {
      html += `<p class="urouro-sumo-queue-full">${escapeHtml(tr('urouro.sumo.queueFull', { max: SUMO_MAX_QUEUE }))}</p>`;
    }
    // 「退出」は自分の試合中だけ（不戦敗）。手ボタンが出ている間は
    // 「なにもしない」と同じ行の右端にあり、それ以外の試合中（乱入で
    // 中断されたNPC戦の待ち等）は右下に出す。それ以外で閉じるのは
    // 右上の×・外側タップ・Esc・他のパネルを開く、の共通ルール
    if (!sumoQuitInSubrow && !attractMatch && !previewMatch
      && match && !match.finished && myIdx >= 0) {
      html += `<div class="urouro-sumo-quit-row">`
        + `<button type="button" class="urouro-sumo-quit" data-sumo="quit">`
        + `${escapeHtml(tr('urouro.sumo.quit'))}</button></div>`;
    }
    if (displayMatch) {
      html += `</div>`;
    }
    html += `</div>`;
    this._syncSumoBgm();
    this._syncGameButtonLiveDot();
    // 残り時間だけが変わった再描画では DOM を作り直さない。250ms ごとの
    // tick でボタンが作り直されると、押下中（pointerdown〜click の間）に
    // 要素が消えてタップが無反応になる（実機フィードバックの原因）。
    const sig = html
      .replace(/data-sumo-remain>\d+</, 'data-sumo-remain><')
      .replace(/data-sumo-countdown>\d+</, 'data-sumo-countdown><');
    if (panel._sumoHtmlSig === sig) {
      const remainEl = panel.querySelector('[data-sumo-remain]');
      const remain = this._sumoTurnRemainSec();
      if (remainEl) remainEl.textContent = String(remain);
      const countdownEl = panel.querySelector('[data-sumo-countdown]');
      if (countdownEl) {
        const nextCount = String(this._sumoContinueCount || 0);
        if (countdownEl.textContent !== nextCount) {
          countdownEl.textContent = nextCount;
          countdownEl.classList.toggle('is-tick');
        }
      }
      return;
    }
    panel._sumoHtmlSig = sig;
    const prevBody = panel.querySelector('.urouro-sumo-scroll');
    const prevScrollTop = prevBody ? prevBody.scrollTop : 0;
    const prevBanner = panel.querySelector('.urouro-sumo-stage-banner');
    const prevBannerKey = prevBanner ? prevBanner.getAttribute('data-sumo-stage-banner') : null;
    const prevImgs = new Map();
    panel.querySelectorAll('img').forEach((img) => {
      if (prevBanner && prevBanner.contains(img)) return;
      const key = `${img.getAttribute('src') || ''}|${img.getAttribute('referrerpolicy') || ''}`;
      if (!prevImgs.has(key)) prevImgs.set(key, []);
      prevImgs.get(key).push(img);
    });
    panel.innerHTML = html;
    let reusedBanner = null;
    if (prevBanner && prevBannerKey) {
      const nextBanner = panel.querySelector('.urouro-sumo-stage-banner');
      if (nextBanner && nextBanner.getAttribute('data-sumo-stage-banner') === prevBannerKey) {
        nextBanner.replaceWith(prevBanner);
        reusedBanner = prevBanner;
      }
    }
    if (prevImgs.size) {
      panel.querySelectorAll('img').forEach((img) => {
        if (reusedBanner && reusedBanner.contains(img)) return;
        const key = `${img.getAttribute('src') || ''}|${img.getAttribute('referrerpolicy') || ''}`;
        const pool = prevImgs.get(key);
        if (pool && pool.length) {
          const oldImg = pool.shift();
          oldImg.className = img.className;
          oldImg.alt = img.alt;
          img.replaceWith(oldImg);
        }
      });
    }
    if (prevScrollTop) {
      const nextBody = panel.querySelector('.urouro-sumo-scroll');
      if (nextBody) nextBody.scrollTop = prevScrollTop;
    }
    panel.querySelectorAll('[data-sumo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.getAttribute('data-sumo');
        if (act === 'join') this._sumoAskCoin('join');
        else if (act === 'leave') this._sumoLeaveQueue();
        else if (act === 'quit') this._sumoQuitMatch();
        else if (act === 'again') this._sumoAskCoin('cabinet');
        else if (act === 'continue') this._sumoAskCoin('continue');
        else if (act === 'coin') this._sumoConfirmCoin();
        else if (act === 'coin-cancel') this._sumoCancelCoin();
        else if (act === 'bgm') this._toggleSumoBgm();
        else if (act === 'close') this._closeSumoPanel();
      });
    });
    panel.querySelectorAll('[data-sumo-hand]').forEach((btn) => {
      btn.addEventListener('click', () => this._sumoChooseHand(btn.getAttribute('data-sumo-hand')));
    });
    if (this._sumoCleared && this._sumoSessionEnded && !this._sumoCoinConfirm
      && !this._sumoClearFanfareActive()) {
      const scrollEl = panel.querySelector('.urouro-sumo-scroll');
      if (scrollEl) {
        scrollEl.addEventListener('click', (e) => {
          if (e.target && e.target.closest && e.target.closest('button, a, [data-sumo]')) return;
          if (this._sumoCleared && this._sumoSessionEnded && !this._sumoCoinConfirm
            && !this._sumoAttractMatch && !this._sumoClearFanfareActive()) {
            this._sumoStartAttract();
          }
        });
      }
    }
  }

  _gainUro(amount) {
    const uro = sanitizeUro(this._equipment.uro);
    this._equipment.uro = { earned: uro.earned + amount, spent: uro.spent };
    this._equipment.updatedAt = Date.now();
    this._saveOwnEquipment();
    this._applyOwnEquipment();
    // 拾っただけの変更は署名を急がない（まとめ公開）
    this._scheduleEquipmentPublish({ batch: true });
  }

  _playPickupSound() {
    // 自分の拾い音（空気音の自分スキップとは別枠）
    try {
      if (this.active && !(typeof document !== 'undefined' && document.hidden)) {
        playFamicomSfx('urouroPickup', { volumeScale: 0.7 });
      }
    } catch (_e) { }
  }

  // ---- おかえりブースト ----
  // 久しぶりの入場直後はドロップが出やすくなる。判定は入場後の
  // 最初の同期で一度だけ行い、セッション内フラグに固定する。

  _returnBoostActive() {
    return !!this._equipmentPubkey && Date.now() < this._returnBoostUntil;
  }

  _syncReturnBoostUi() {
    const show = this._returnBoostActive();
    // 終了時刻に表示とドロップ倍率を戻すタイマーはここで一本化する
    // （pause で止めても resume 時の _updateSky で張り直る）
    if (show && this.active && !this._returnBoostTimer) {
      this._returnBoostTimer = setTimeout(() => {
        this._returnBoostTimer = null;
        this._updateSky();
      }, Math.max(0, this._returnBoostUntil - Date.now()));
    } else if (!show && this._returnBoostTimer) {
      clearTimeout(this._returnBoostTimer);
      this._returnBoostTimer = null;
    }
    if (!this.returnBoostEl) return;
    this.returnBoostEl.hidden = !show;
    if (show) this.returnBoostEl.textContent = tr('urouro.returnBoost.active');
  }

  // 最終プレイはリモートプロフィールの発行時刻で見る（多端末でも正しい）。
  // リモートが無ければ端末ローカルの最終入場で見る。
  // 自分の発行で上書きされる前に判定できるよう、同期の完了時点で呼ぶ。
  _judgeReturnBoost(ev) {
    const pk = this._equipmentPubkey;
    if (!pk || this._returnBoostJudgedFor === pk) return;
    this._returnBoostJudgedFor = pk;
    const entryAt = this._returnBoostEntryAt || Date.now();
    const remoteAt = ev && ev.created_at ? ev.created_at * 1000 : 0;
    const lastPlayAt = remoteAt > 0 ? remoteAt : readLastPlazaEntry(pk);
    recordPlazaEntry(pk, entryAt);
    if (!judgeReturnBoost(lastPlayAt, entryAt)) return;
    this._returnBoostUntil = entryAt + RETURN_BOOST_DURATION_MS;
    this._updateSky();
    this._showReturnBoostBubble(pk, 0);
  }

  // 自分のアバターがまだ出ていない入場直後は、出現を待ってから吹き出す
  _showReturnBoostBubble(pk, attempt) {
    if (!this.active || !this._returnBoostActive()) return;
    const self = this.engine ? this.engine.avatars.get(pk) : null;
    if (!self || !this.renderer) {
      if (attempt < 180) {
        setTimeout(() => this._showReturnBoostBubble(pk, attempt + 1), 1000);
      }
      return;
    }
    this.renderer.showPickup(self.x, self.y, '🎁', tr('urouro.returnBoost.start'));
    try {
      if (!(typeof document !== 'undefined' && document.hidden)) {
        playFamicomSfx('urouroArrive', { volumeScale: 0.5 });
      }
    } catch (_e) { }
  }

  // ---- 広場投稿ボーナス ----
  // その日（JST）の広場初投稿で1回だけ払う。記録済みとの差分だけ
  // 払うので、複数端末・再投稿でも二重払いにならない。

  _grantPlazaPostReward() {
    if (!this._equipmentPubkey || this._isReadOnly()) return;
    const dateKey = jstDateKey(Date.now());
    const reward = plazaPostUroReward(this._equipment.plazaPostReward, dateKey);
    if (reward <= 0) return;
    this._equipment.plazaPostReward = recordPlazaPostReward(
      this._equipment.plazaPostReward, dateKey
    );
    this._equipment.uro = gainUro(this._equipment.uro, reward);
    this._equipment.updatedAt = Date.now();
    this._saveOwnEquipment();
    this._updateUroBalanceUi(uroBalance(this._equipment.uro));
    // 報酬系は即時公開（他端末での二重払い防止を早める）
    this._scheduleEquipmentPublish();
    this._showRewardToast(
      tr('urouro.coinEvent.uroReward', { count: reward }),
      tr('urouro.plazaPost.reward')
    );
    try {
      if (!(typeof document !== 'undefined' && document.hidden)) {
        playFamicomSfx('urouroPickup', { volumeScale: 0.55 });
      }
    } catch (_e) { }
  }

  // ---- ウーロ投資 ----
  // 注文はその日のうちに変更可（賭け金は spent へ預ける）。精算は
  // 翌日以降、他端末分の取り込み（同期）が済んだ入場時に行う。
  // 記録の精算済みフラグで冪等なので、複数端末・再入場でも二重払いにならない。

  // ---- うろくじ（毎月抽選＋年末ジャンボ） ----
  // 投資分の券は投資記録から導出する（注文変更で枚数が連動する）。
  // ドロップ分と月ごとの受け取りフラグだけを lottery に保存する。

  _lotteryConfig() {
    return lotteryConfigAt(Date.now());
  }

  _lotteryTitle(config) {
    return tr(config && config.jumbo ? 'urouro.lottery.titleJumbo' : 'urouro.lottery.title');
  }

  _lotteryResultText(config, tier) {
    if (tier > 0) return tr(config && config.jumbo ? `urouro.lottery.winJumbo${tier}` : `urouro.lottery.win${tier}`);
    return tr(config && config.jumbo ? 'urouro.lottery.hazureJumbo' : 'urouro.lottery.hazure');
  }

  _lotteryDropChance() {
    if (!this._equipmentPubkey || this._isReadOnly()) return 0;
    const config = this._lotteryConfig();
    const today = jstDateKey(Date.now());
    if (!isLotteryWindowDate(today, config)) return 0;
    if (lotteryHasDropOn(this._equipment.lottery, today)) return 0;
    return LOTTERY_DROP_CHANCE;
  }

  _myLotteryTickets(config = this._lotteryConfig()) {
    if (!this._equipmentPubkey || !config) return [];
    return lotteryMyTickets(
      this._equipmentPubkey, this._equipment.investment, this._equipment.lottery, config
    );
  }

  /** 判明待ちの月（発表済み・未受け取り・券あり）を古い順に返す */
  _lotteryPendingMonths() {
    const now = Date.now();
    const current = this._lotteryConfig();
    const pending = [];
    for (let back = 5; back >= 0; back--) {
      const config = lotteryConfigForMonthKey(lotteryShiftMonth(current.monthKey, -back));
      if (!config || !lotteryAnnounced(config, now)) continue;
      if (lotteryMonthState(this._equipment.lottery, config.monthKey).claimed) continue;
      if (!this._myLotteryTickets(config).length) continue;
      pending.push(config);
    }
    return pending;
  }

  /**
   * 発表後の判明。看板のお知らせを開いたときと投資タブを開いたときに呼ぶ。
   * 発行済み番号の母集団をリレーから集めて当選番号を引き、自分の結果を
   * その場で確定する（月ごとの受け取りフラグで一度だけ。景品はその場で入る）。
   */
  async _maybeRevealLottery() {
    if (!this._equipmentPubkey || this._isReadOnly()) return;
    if (this._lotteryRevealInFlight) return;
    const pending = this._lotteryPendingMonths();
    if (!pending.length) return;
    this._lotteryRevealInFlight = true;
    try {
      for (const config of pending) {
        const winners = await this._fetchLotteryWinners(config);
        if (!winners) continue;
        // 取得の間に他端末で受け取り済みになっていたら二重にしない
        const month = lotteryMonthState(this._equipment.lottery, config.monthKey);
        if (month.claimed) continue;
        const myTickets = this._myLotteryTickets(config);
        const result = lotteryResultFor(myTickets, winners, config);
        if (!result) continue;
        const clean = sanitizeLottery(this._equipment.lottery);
        this._equipment.lottery = sanitizeLottery({
          months: {
            ...clean.months,
            [config.monthKey]: {
              drops: month.drops,
              claimed: {
                tier: result.tier,
                uro: result.uro,
                at: Date.now(),
                winners,
                tickets: myTickets.map(t => t.n)
              }
            }
          }
        });
        if (result.uro > 0) this._equipment.uro = gainUro(this._equipment.uro, result.uro);
        if (result.itemId && !this._equipment.owned.includes(result.itemId)) {
          this._equipment.owned = [...this._equipment.owned, result.itemId];
        }
        // 判明した月の要約を累計へ積み上げる
        this._equipment.lotteryCumulative = refreshLotteryCumulative(
          this._equipment.lotteryCumulative,
          this._equipment.lottery,
          {},
          Date.now()
        );
        this._equipment.updatedAt = Date.now();
        this._saveOwnEquipment();
        this._applyOwnEquipment();
        this._updateUroBalanceUi(uroBalance(this._equipment.uro));
        this._checkAchievements();
        this._scheduleEquipmentPublish();
        const winText = this._lotteryResultText(config, result.tier);
        this._showRewardToast(winText, tr('urouro.lottery.resultLine', {
          result: result.matched.length ? result.matched.join('・') : tr('urouro.lottery.count', { count: myTickets.length })
        }));
        try {
          if (this.active && !(typeof document !== 'undefined' && document.hidden)) {
            playFamicomSfx(result.tier > 0 ? 'urouroLotteryWin' : 'urouroInvestLose', { volumeScale: 0.6 });
          }
        } catch (_e) { }
        const self = this.engine ? this.engine.avatars.get(this._equipmentPubkey) : null;
        if (self && this.renderer && result.tier > 0) {
          this.renderer.showPickup(self.x, self.y, '🎉', winText);
        }
      }
      if (this.signPanelEl && !this.signPanelEl.hidden) this._renderSignPanel();
      if (this.itemBoxEl && !this.itemBoxEl.hidden) this._renderItemBox();
    } finally {
      this._lotteryRevealInFlight = false;
    }
  }

  /** その月の当選番号（受け取り時のスナップショットがあればそれを優先） */
  _lotteryWinnersFor(config) {
    if (!config) return null;
    const claimed = lotteryMonthState(this._equipment.lottery, config.monthKey).claimed;
    if (claimed && claimed.winners && (claimed.winners[1] || []).length) return claimed.winners;
    return (this._lotteryWinnersByMonth || {})[config.monthKey] || null;
  }

  /**
   * その月の発行済みうろくじ番号の母集団をリレーから集めて当選番号を引く。
   * 自分の分はローカル状態（最新）を使う。取得に失敗した場合や、
   * 他プレイヤーの装備データを1件も取得できなかった場合は null
   * （空EOSEで自分だけの母集団＝確定1等になるのを防ぎ、次に開いたときに再試行する）。
   */
  async _fetchLotteryWinners(config) {
    if (!config) return null;
    const cached = this._lotteryWinnersFor(config);
    if (cached) return cached;
    const state = this.state;
    if (!state || !state.pool) return null;
    const seenRelays = new Set();
    const relays = [];
    for (const url of [...(getReadRelays(state.relays) || []), ...LOTTERY_COMMON_RELAYS]) {
      const normalized = String(url || '').trim().replace(/\/+$/, '');
      if (!normalized || seenRelays.has(normalized)) continue;
      seenRelays.add(normalized);
      relays.push(normalized);
    }
    if (!relays.length) return null;
    const latestByPubkey = new Map();
    let officialEvent = null;
    let responded = false;
    let settled = 0;
    let finished = false;
    const subs = [];
    const done = new Promise(resolve => {
      let timer = null;
      const finish = () => {
        if (finished) return;
        finished = true;
        if (timer) clearTimeout(timer);
        for (const sub of subs) {
          try {
            if (sub && typeof sub.close === 'function') sub.close();
          } catch (_e) { }
        }
        resolve(responded);
      };
      timer = setTimeout(finish, 6000);
      const filter = {
        kinds: [UROURO_EQUIPMENT_KIND],
        '#d': [UROURO_EQUIPMENT_D_TAG, UROURO_EQUIPMENT_LEGACY_D_TAG],
        limit: 500
      };
      // 当選番号の正本（集計専用アカウントの公開イベント）も同じ購読で集める
      const officialFilter = {
        kinds: [LOTTERY_OFFICIAL_KIND],
        authors: [LOTTERY_OFFICIAL_PUBKEY],
        '#d': [lotteryOfficialDTag(config.monthKey, UROURO_BETA)],
        limit: 5
      };
      for (const relay of relays) {
        try {
          const sub = state.pool.subscribeMany([relay], [filter, officialFilter], {
            onevent: (ev) => {
              responded = true;
              if (!ev || !ev.pubkey) return;
              const pk = String(ev.pubkey).toLowerCase();
              if (pk === LOTTERY_OFFICIAL_PUBKEY) {
                if (!officialEvent || (ev.created_at || 0) > (officialEvent.created_at || 0)) {
                  officialEvent = ev;
                }
                return;
              }
              const prev = latestByPubkey.get(pk);
              if (!prev || (ev.created_at || 0) > (prev.created_at || 0)) {
                latestByPubkey.set(pk, ev);
              }
            },
            oneose: () => {
              responded = true;
              settled += 1;
              if (settled >= relays.length) finish();
            }
          });
          subs.push(sub);
        } catch (_e) {
          settled += 1;
        }
      }
      if (settled >= relays.length) finish();
    });
    const ok = await done;
    if (!ok) return null;
    // 正本イベントが署名検証を通ればそれを当選番号とする
    // （全員の看板に同じ番号が載る。受け取り済みは _lotteryWinnersFor の
    // claimed スナップショット優先で覆らない）
    if (officialEvent) {
      const verifyEvent = getVerifyEvent();
      let signatureOk = false;
      try {
        signatureOk = !!(verifyEvent && verifyEvent(officialEvent));
      } catch (_e) {
        signatureOk = false;
      }
      const officialWinners = signatureOk
        ? parseLotteryOfficialWinners(officialEvent, config, UROURO_BETA)
        : null;
      if (officialWinners) {
        this._lotteryWinnersByMonth = { ...(this._lotteryWinnersByMonth || {}), [config.monthKey]: officialWinners };
        return officialWinners;
      }
    }
    const numbers = [];
    let otherPlayers = 0;
    for (const [pk, ev] of latestByPubkey.entries()) {
      if (pk === this._equipmentPubkey) continue;
      const parsed = parseEquipmentState(ev.content);
      if (!parsed) continue;
      otherPlayers += 1;
      for (const t of lotteryMyTickets(pk, parsed.investment, parsed.lottery, config)) {
        numbers.push(t.n);
      }
    }
    // 他人の装備データが0件（空EOSE等）なら自分だけの母集団で確定させない
    if (otherPlayers === 0) return null;
    for (const t of this._myLotteryTickets(config)) numbers.push(t.n);
    if (!numbers.length) return null;
    const winners = drawLotteryWinners(numbers, config);
    this._lotteryWinnersByMonth = { ...(this._lotteryWinnersByMonth || {}), [config.monthKey]: winners };
    return winners;
  }

  _settleInvestments() {
    if (!this._equipmentPubkey || this._isReadOnly()) return;
    // 精算前にも月集計を更新する（未精算の月も拾い上げ対象に残す）
    this._refreshRecords();
    const result = settleInvestments(this._equipment.investment, this._equipment.uro, Date.now());
    if (!result.settledList.length) return;
    this._equipment.investment = result.investment;
    this._equipment.uro = result.uro;
    this._equipment.investmentMonthly = refreshInvestmentMonthly(
      this._equipment.investmentMonthly,
      this._equipment.investment
    );
    this._equipment.updatedAt = Date.now();
    this._saveOwnEquipment();
    this._updateUroBalanceUi(uroBalance(this._equipment.uro));
    // 精算で届いたウーロ系実績をその場で解除する
    this._checkAchievements();
    // 精算はイベント系として即時公開（他端末の二重精算防止を早める）
    this._scheduleEquipmentPublish();
    if (this.itemBoxEl && !this.itemBoxEl.hidden) this._renderItemBox();
    this._presentInvestmentSettlement(result.settledList);
  }

  _presentInvestmentSettlement(settledList) {
    if (!this.active) return;
    const stakeSettled = settledList.filter(s => !s.watch);
    const latest = settledList[settledList.length - 1];
    const totalDelta = stakeSettled.reduce((sum, s) => sum + s.delta, 0);
    const retText = `${latest.returnPct > 0 ? '+' : ''}${latest.returnPct.toFixed(1)}%`;
    let mainText;
    let sound;
    let bubbleEmoji = null;
    let bubbleText = null;
    if (stakeSettled.length) {
      mainText = tr('urouro.invest.settleDelta', {
        delta: `${totalDelta > 0 ? '+' : ''}${totalDelta}`
      });
      sound = totalDelta > 0 ? 'urouroInvestWin' : (totalDelta < 0 ? 'urouroInvestLose' : 'urouroCoinEventEnd');
      bubbleEmoji = totalDelta > 0 ? '📈' : (totalDelta < 0 ? '📉' : '🪙');
      bubbleText = tr('urouro.invest.settleDelta', {
        delta: `${totalDelta > 0 ? '+' : ''}${totalDelta}`
      });
    } else if (latest.hit === true) {
      mainText = tr('urouro.invest.watchHit');
      sound = 'urouroInvestWin';
      bubbleEmoji = '🎉';
      bubbleText = tr('urouro.invest.watchHit');
    } else if (latest.hit === false) {
      mainText = tr('urouro.invest.watchMiss', { ret: retText });
      sound = 'urouroInvestLose';
      bubbleEmoji = '💦';
      bubbleText = tr('urouro.invest.watchMiss', { ret: retText });
    } else {
      mainText = tr('urouro.invest.settleFlat', { ret: retText });
      sound = 'urouroCoinEventEnd';
    }
    this._showRewardToast(mainText, tr('urouro.invest.settleSub', { date: latest.dateKey, ret: retText }));
    try {
      if (sound && !(typeof document !== 'undefined' && document.hidden)) {
        playFamicomSfx(sound, { volumeScale: 0.55 });
      }
    } catch (_e) { }
    const self = this.engine ? this.engine.avatars.get(this._equipmentPubkey) : null;
    if (self && this.renderer && bubbleEmoji) {
      this.renderer.showPickup(self.x, self.y, bubbleEmoji, bubbleText);
    }
  }

  _placeInvestmentOrder(order) {
    if (!this._equipmentPubkey || this._isReadOnly()) return false;
    const result = placeInvestmentOrder(this._equipment.investment, this._equipment.uro, order, Date.now());
    if (!result.ok) return false;
    this._equipment.investment = result.investment;
    this._equipment.uro = result.uro;
    this._equipment.investmentMonthly = refreshInvestmentMonthly(
      this._equipment.investmentMonthly,
      this._equipment.investment
    );
    this._equipment.updatedAt = Date.now();
    this._saveOwnEquipment();
    this._updateUroBalanceUi(uroBalance(this._equipment.uro));
    // 注文はイベント系として即時公開（他端末との注文競合を早めに解く）
    this._scheduleEquipmentPublish();
    try {
      if (!(typeof document !== 'undefined' && document.hidden)) {
        playFamicomSfx('urouroCoinPickup', { volumeScale: 0.45 });
      }
    } catch (_e) { }
    // うろくじ対象期間なら、注文で付いた枚数を添えて知らせる
    const lotteryConfig = this._lotteryConfig();
    const todayKey = jstDateKey(Date.now());
    const ticketCount = !order.watch && isLotteryWindowDate(todayKey, lotteryConfig)
      ? lotteryTicketsForStake(order.stake)
      : 0;
    if (ticketCount > 0) {
      this._showRewardToast(
        tr('urouro.invest.ordered'),
        tr('urouro.lottery.got', { count: ticketCount })
      );
      try {
        if (!(typeof document !== 'undefined' && document.hidden)) {
          playFamicomSfx('urouroLotteryGet', { volumeScale: 0.5 });
        }
      } catch (_e) { }
    } else {
      this._showRewardToast(tr('urouro.invest.ordered'));
    }
    return true;
  }

  _showRewardToast(mainText, subText = '') {    if (!this.rewardToastEl) return;
    this.rewardToastEl.replaceChildren();
    const main = document.createElement('span');
    main.textContent = mainText;
    this.rewardToastEl.appendChild(main);
    if (subText) {
      const sub = document.createElement('span');
      sub.className = 'urouro-reward-toast-sub';
      sub.textContent = subText;
      this.rewardToastEl.appendChild(sub);
    }
    this.rewardToastEl.hidden = false;
    if (this._rewardToastTimer) clearTimeout(this._rewardToastTimer);
    this._rewardToastTimer = setTimeout(() => {
      this._rewardToastTimer = null;
      if (this.rewardToastEl) this.rewardToastEl.hidden = true;
    }, 3_500);
  }

  // ---- 突発コインイベント ----
  // 記録はイベント集計（kind:30078 の coinEvents）。ウーロ報酬は
  // シャワーが拾った枚数分、練習がベスト更新の差分だけ払う。
  // テスト用イベント（?coin-event=now）の結果は記録も報酬もしない。

  _isCoinEventActive() {
    return !!(this.engine && this.engine.coinEvent);
  }

  // 広場を覆うパネル類を全部閉じる（コインイベント開始時・うろずもう選択時）。
  // 閉じる経路は各パネルの既存のもの（toggle 関数・閉じるボタン）を使う。
  // イベント中のボタンからの再オープンは妨げない（本人の意図した操作。
  // アクションメニューも同じ扱い）。投稿コンポーザも閉じる（×ボタンで
  // 閉じても下書きは残るため。closeComposerForUrouro は入力欄の値を
  // 消さない）。コイン HUD と結果表示はイベント自身の UI なので残す。
  _closePlazaPanels({ keepHistory = false } = {}) {
    this._closeActionMenu();
    this._closeGameMenu();
    this._setHighfiveTargeting(false);
    this._toggleItemBox(false);
    this._toggleNotifPanel(false);
    if (!keepHistory) this._toggleHistoryPanel(false);
    if (this.signPanelEl) this.signPanelEl.hidden = true;
    if (this.jukeboxPanelEl) this.jukeboxPanelEl.hidden = true;
    if (this.seasonalGuideEl) this.seasonalGuideEl.hidden = true;
    if (this.speechPanelEl) this.speechPanelEl.hidden = true;
    this._setSumoPanelVisible(false);
    this._sumoStopAttract();
    this._closeEventDetailModal();
    this._closeProfileModal();
    if (isUrouroComposerOpen()) {
      closeComposerForUrouro();
      // 入力中だったらフォーカスを外す（Escで閉じる経路と同じ扱い。
      // 隠れた入力欄にフォーカスが残るとモバイルのキーボードが残る）
      const ni = document.getElementById('noteInput');
      if (ni && document.activeElement === ni) ni.blur();
    }
  }

  // イベント詳細モーダルは閉じるボタン経由で閉じる
  // （モーダル内の曲再生停止と購読解除を伴う正式な閉じ方）
  _closeEventDetailModal() {
    if (typeof document === 'undefined') return;
    const modal = document.getElementById('eventModal');
    if (!modal || modal.hidden) return;
    const closeBtn = modal.querySelector('#eventModalClose');
    if (closeBtn) closeBtn.click();
    else modal.hidden = true;
  }

  // プロフィールモーダルも閉じるボタンの処理経由で閉じる
  // （セッション無効化と購読解除を伴う正式な閉じ方）
  _closeProfileModal() {
    if (typeof document === 'undefined') return;
    const modal = document.getElementById('profileModal');
    if (!modal || modal.hidden) return;
    const closeBtn = document.getElementById('profileClose');
    if (closeBtn && typeof closeBtn.onclick === 'function') {
      try { closeBtn.onclick(); } catch (_e) { modal.hidden = true; }
    } else {
      modal.hidden = true;
    }
  }

  _onCoinEventStart(_state) {
    if (!this.active) return;
    // 広場を覆うパネル類は開始時に閉じる（収集タップが他人のアバターに
    // 当たってプロフィール画面が開き、収集が止まる事故の再発防止）
    this._closePlazaPanels();
    if (this._coinResultTimer) {
      clearTimeout(this._coinResultTimer);
      this._coinResultTimer = null;
    }
    if (this.coinResultEl) this.coinResultEl.hidden = true;
    if (this._rewardToastTimer) {
      clearTimeout(this._rewardToastTimer);
      this._rewardToastTimer = null;
    }
    if (this.rewardToastEl) this.rewardToastEl.hidden = true;
    try {
      if (!(typeof document !== 'undefined' && document.hidden)) {
        playFamicomSfx('urouroCoinEventStart', { volumeScale: 0.65 });
      }
    } catch (_e) { }
    this._coinHudSig = null;
    this._syncCoinEventHud();
  }

  _onCoinPickup(tally, _pos) {
    // 拾いのブリップ。連続で拾うほど少しだけ音程が上がる
    const now = Date.now();
    if (now - (this._lastCoinPickupSoundAt || 0) >= 50) {
      this._lastCoinPickupSoundAt = now;
      try {
        if (this.active && !(typeof document !== 'undefined' && document.hidden)) {
          playFamicomSfx('urouroCoinPickup', {
            pitch: 1 + Math.min(tally, 24) * 0.02,
            volumeScale: 0.5
          });
        }
      } catch (_e) { }
    }
    this._syncCoinEventHud();
  }

  _onCoinEventEnd(result) {
    this._syncCoinEventHud();
    if (!result) return;
    if (result.test) this._coinEventTestDone = true;
    if (result.practice) this._coinPracticeUrlDone = true;
    const tally = Math.max(0, Math.floor(Number(result.tally) || 0));
    // 日替わり練習: その日のベストだけを記録する。本番集計とカウンタには混ぜない
    let practiceBest = null;
    let practiceBestUpdated = false;
    let uroReward = 0;
    if (result.practice && this._equipmentPubkey && !this._isReadOnly()) {
      const dateKey = result.practiceDate || jstDateKey(Date.now());
      const prevBest = coinPracticeBest(this._equipment.coinPractice, dateKey);
      // ベスト枚数と、その回の総コイン数（分母）を対で記録する
      const practiceTotal = Math.max(0, Math.floor(Number(result.totalCoins) || 0));
      this._equipment.coinPractice = recordCoinPracticeBest(
        this._equipment.coinPractice, dateKey, tally, practiceTotal
      );
      practiceBest = coinPracticeBest(this._equipment.coinPractice, dateKey);
      practiceBestUpdated = tally > 0 && (prevBest === null || tally > prevBest);
      // ウーロ報酬はベスト更新の差分だけ（周回稼ぎにならない）
      uroReward = coinPracticeUroReward(prevBest, tally);
      if (uroReward > 0) this._equipment.uro = gainUro(this._equipment.uro, uroReward);
      this._equipment.updatedAt = Date.now();
      this._saveOwnEquipment();
      if (uroReward > 0) this._updateUroBalanceUi(uroBalance(this._equipment.uro));
      // 練習系実績（満点・習慣）と報酬で届いたウーロ系をその場で解除する。
      // 実績フラグを即時公開に乗せるため、公開予約より先に判定する
      this._checkAchievements();
      // イベント系の結果は即時公開（順位の鮮度）
      this._scheduleEquipmentPublish();
      // 自己ベスト更新だけ、広場のみんなへエフェメラル合図で即時に知らせる
      // （0枚の初回記録・更新でない終了では送らない）
      if (practiceBestUpdated) {
        this._performAction('practice-best', [
          ['tally', String(practiceBest)],
          ['practice-date', dateKey]
        ], { practiceBestTally: practiceBest, practiceBestDate: dateKey });
      }
    }
    // 記録は通常イベントだけ。閲覧専用・未ログインは演出だけ
    let periodTotal = null;
    if (!result.test && !result.practice && this._equipmentPubkey && !this._isReadOnly()) {
      // ウーロ報酬は拾った枚数分（再記録では増分だけ）
      uroReward = coinEventUroReward(this._equipment.coinEvents, result.eventId, tally);
      this._equipment.coinEvents = recordCoinEventResult(
        this._equipment.coinEvents, result.eventId, tally
      );
      if (uroReward > 0) this._equipment.uro = gainUro(this._equipment.uro, uroReward);
      this._equipment.updatedAt = Date.now();
      this._saveOwnEquipment();
      // イベント結果は順位の鮮度が要るので即時公開（まとめ公開に回さない）
      this._scheduleEquipmentPublish();
      const ach = this._ensureAchievements();
      if (ach) {
        ach.counters.coinEventPlays = Math.min(UROURO_COUNTER_MAX, (ach.counters.coinEventPlays || 0) + 1);
        ach.counters.coinEventCoins = Math.min(UROURO_COUNTER_MAX, (ach.counters.coinEventCoins || 0) + tally);
        this._saveAchievements();
      }
      // シャワー系実績（はじめて・コレクター）と報酬で届いたウーロ系を
      // その場で解除する。フラグを即時公開に乗せるため公開を予約し直す
      this._checkAchievements();
      this._scheduleEquipmentPublish();
      periodTotal = coinEventPeriodTotal(
        this._equipment.coinEvents, jstDateKey(Date.now()).slice(0, 7)
      );
      this._updateUroBalanceUi(uroBalance(this._equipment.uro));
    }
    if (!this.active) return;
    try {
      if (!(typeof document !== 'undefined' && document.hidden)) {
        playFamicomSfx('urouroCoinEventEnd', { volumeScale: 0.6 });
      }
    } catch (_e) { }
    if (this.coinResultEl) {
      this.coinResultEl.replaceChildren();
      const main = document.createElement('span');
      // 練習系（日替わり・自由練習）は分母つきで回収率が分かる形にする。
      // 本番イベントは現行どおり枚数だけ
      const showTotal = !!(result.practice || result.test);
      const total = Math.max(0, Math.floor(Number(result.totalCoins) || 0));
      main.textContent = showTotal
        ? (tally > 0
          ? tr('urouro.coinEvent.resultWithTotal', { count: tally, total })
          : tr('urouro.coinEvent.resultZeroWithTotal', { total }))
        : (tally > 0
          ? tr('urouro.coinEvent.result', { count: tally })
          : tr('urouro.coinEvent.resultZero'));
      this.coinResultEl.appendChild(main);
      if (periodTotal !== null) {
        const sub = document.createElement('span');
        sub.className = 'urouro-coin-event-result-sub';
        sub.textContent = tr('urouro.coinEvent.periodTotal', { count: periodTotal });
        this.coinResultEl.appendChild(sub);
      }
      if (practiceBest !== null) {
        const sub = document.createElement('span');
        sub.className = 'urouro-coin-event-result-sub';
        sub.textContent = practiceBestUpdated
          ? tr('urouro.coinPractice.bestUpdate', { count: practiceBest })
          : tr('urouro.coinPractice.best', { count: practiceBest });
        this.coinResultEl.appendChild(sub);
      }
      if (uroReward > 0) {
        const sub = document.createElement('span');
        sub.className = 'urouro-coin-event-result-sub';
        sub.textContent = tr('urouro.coinEvent.uroReward', { count: uroReward });
        this.coinResultEl.appendChild(sub);
      }
      this.coinResultEl.hidden = false;
      if (this._coinResultTimer) clearTimeout(this._coinResultTimer);
      this._coinResultTimer = setTimeout(() => {
        this._coinResultTimer = null;
        if (this.coinResultEl) this.coinResultEl.hidden = true;
      }, 4_500);
    }
  }

  _syncCoinEventHud() {
    if (!this.coinHudEl || !this.engine) return;
    const state = this.engine.getCoinEventState(Date.now());
    // イベント中は季節の飾りへのタップを地面へ通す（CSS の pointer-events）
    if (this.stageEl) this.stageEl.classList.toggle('is-coin-event', !!state.active);
    if (!state.active) {
      if (!this.coinHudEl.hidden) this.coinHudEl.hidden = true;
      this._coinHudSig = null;
      return;
    }
    const ratio = state.durationMs > 0
      ? Math.max(0, Math.min(1, state.remainingMs / state.durationMs)) : 0;
    const sig = `${state.tally}:${Math.round(ratio * 40)}:${state.paused ? 1 : 0}:${state.practice ? 1 : 0}`;
    if (sig === this._coinHudSig && !this.coinHudEl.hidden) return;
    this._coinHudSig = sig;
    this.coinHudEl.hidden = false;
    if (this.coinHudNameEl) {
      this.coinHudNameEl.textContent = state.practice
        ? tr('urouro.coinPractice.name')
        : tr('urouro.coinEvent.name');
    }
    if (this.coinHudCountEl) {
      this.coinHudCountEl.textContent = tr('urouro.coinEvent.count', { count: state.tally });
    }
    if (this.coinHudBarFillEl) {
      this.coinHudBarFillEl.style.width = `${(ratio * 100).toFixed(1)}%`;
    }
  }

  _onCoinAnchorTap(anchorId) {
    if (!this.engine || !this.active) return;
    const target = this.engine.tapCoinAnchor(anchorId, Date.now());
    if (!target) return;
    this._performAction('anchor', [
      ['target', `${target.rx.toFixed(4)},${target.ry.toFixed(4)}`],
      ['coin-event', target.eventId]
    ], { anchorTarget: { rx: target.rx, ry: target.ry }, coinEventId: target.eventId });
  }

  /**
   * 日替わり練習を始める（看板ボタンと URL の両方から）。
   * 同じ JST 日付なら全員同じ配置・アンカー順序で競う。始めたら true。
   */
  // 練習を始められない理由の i18n キー（始められるなら null）
  _coinPracticeBlockKey() {
    if (!this._equipmentPubkey || this._isReadOnly()) return 'urouro.sign.practiceNeedLogin';
    if (!this.active || !this.engine) return 'urouro.sign.practiceUnavailable';
    if (this.engine.isDropPaused()) return 'urouro.sign.practiceSmallStage';
    const ev = this.engine.coinEvent;
    if (ev && !ev.test && !ev.practice) return 'urouro.sign.practiceShowerNow';
    return null;
  }

  _startCoinPractice() {
    if (!this.active || !this.engine) return false;
    if (!this._equipmentPubkey || this._isReadOnly()) return false;
    const started = this.engine.startCoinPractice(jstDateKey(Date.now()), Date.now());
    if (started) this._syncUiAfterStep();
    return started;
  }

  /**
   * URL トリガー: ?coin-event=now は自由練習（記録なし、?coin-event-seconds=N
   * で持続変更可）。?coin-event=daily は日替わり練習（ベストを記録）。
   * どちらもログイン済みの広場で即開始する。本番の決定的スケジュールとは別枠。
   */
  _maybeStartCoinEventTest() {
    if (!this.active || !this.engine) return;
    if (!this._equipmentPubkey || this._isReadOnly()) return;
    // ログイン直後の再購読でエンジンがリセットされても、イベントが
    // 最後まで終わるまでは開始を試み直す（終わったら再開しない）
    if (this.engine.coinEvent) return;
    // クエリが無い通常利用では URLSearchParams を作らずに即終了する
    if (typeof location !== 'undefined' && !location.search) return;
    let params = null;
    try {
      params = new URLSearchParams(
        typeof location !== 'undefined' ? location.search : ''
      );
    } catch (_e) { }
    const mode = params ? params.get('coin-event') : null;
    if (mode === 'daily') {
      // 終了までは開始を試み直す（ログイン直後のエンジンリセット対策）。
      // 済みフラグは練習の終了時に立てる
      if (this._coinPracticeUrlDone) return;
      this._startCoinPractice();
      return;
    }
    if (this._coinEventTestDone || mode !== 'now') return;
    const seconds = Number(params.get('coin-event-seconds'));
    const durationMs = Number.isFinite(seconds) && seconds > 0
      ? Math.min(120, Math.max(5, seconds)) * 1000 : 40_000;
    if (this.engine.startCoinEventForTest(Date.now(), durationMs)) {
      this._syncUiAfterStep();
    }
  }

  /**
   * URL トリガー: ?cross-test=1 はクロス環境アクションの再現用。
   * 架空のベータ／本番うろびとの合図を、購読と同じ受信経路
   * （_handleEngineEvent）へ流し込む。リレーへは何も送らない。
   * ?cross-test=expire はβマークの期限切れ確認用に、短い間隔で
   * ベータ合図を止めて消える様子を再現する。
   */
  _maybeStartCrossEnvTest() {
    if (!this.active || !this.engine || this._crossTestStarted) return;
    // ログイン後の広場で始める（コインテストと同じく入場順序に依らない）
    if (!this._equipmentPubkey || this._isReadOnly()) return;
    // クエリが無い通常利用では URLSearchParams を作らずに即終了する
    if (typeof location !== 'undefined' && !location.search) return;
    let params = null;
    try {
      params = new URLSearchParams(
        typeof location !== 'undefined' ? location.search : ''
      );
    } catch (_e) { }
    const mode = params ? params.get('cross-test') : null;
    if (mode !== '1' && mode !== 'expire') return;
    this._crossTestStarted = true;

    const betaPk = 'b1'.repeat(32);
    const prodPk = 'c2'.repeat(32);
    const twoPk = 'd3'.repeat(32);
    const longPk = 'e4'.repeat(32);
    // 架空うろびとの名前（プロフィール取得なしで読めるように）
    try {
      const state = this.state || getAppState();
      if (state && state.profiles && typeof state.profiles.set === 'function') {
        state.profiles.set(betaPk, { name: 'べーたさん', picture: '', loaded: true });
        state.profiles.set(prodPk, { name: 'ほんばんさん', picture: '', loaded: true });
        state.profiles.set(twoPk, { name: 'にまどさん', picture: '', loaded: true });
        state.profiles.set(longPk, { name: 'とてもながいなまえのうろびとさんです', picture: '', loaded: true });
      }
    } catch (_e) { }

    let seq = 0;
    const feed = (pubkey, kind, action, extraTags = [], content = '') => {
      seq += 1;
      const ev = {
        id: `cross-test-${seq}`,
        pubkey,
        kind,
        created_at: Math.floor(Date.now() / 1000),
        content,
        tags: kind === 1
          ? extraTags
          : [['t', kind === 20778 ? 'nokakoi-urouro-beta' : 'nokakoi-urouro'], ['action', action], ...extraTags]
      };
      this._handleEngineEvent(ev, Date.now());
      this._syncUiAfterStep();
    };
    const later = (ms, fn) => setTimeout(() => { if (this.active) fn(); }, ms);

    // ベータの人が合図で現れて手を振る（本番表示ではクロス召喚＋βマーク）
    feed(betaPk, 20778, 'wave');
    // 本番の人がダンス（ベータ表示ではクロス、本番表示では通常）
    later(700, () => feed(prodPk, 20777, 'dance'));
    // ベータの人がアンカーダッシュ
    later(1500, () => feed(betaPk, 20778, 'anchor', [['target', '0.78,0.62']]));
    // 吹き出しとβマークの同時表示
    later(2600, () => feed(betaPk, 1, '', [], 'ベータ広場から来たよ🧸'));
    // 2窓の人: ベータで振ってから本番でジャンプ（βマークは薄くなる）
    later(3400, () => feed(twoPk, 20778, 'wave'));
    later(4200, () => feed(twoPk, 20777, 'jump'));
    // またベータで振るとβマークの濃さが戻る
    later(9000, () => feed(twoPk, 20778, 'wave'));
    // ベータの人がダンス
    later(5200, () => feed(betaPk, 20778, 'dance'));
    // 名前の長いベータの人（ピルの省略表示とチップ位置の確認用）
    later(6000, () => feed(longPk, 20778, 'wave'));
    if (mode === 'expire') {
      // 以後はベータ合図を送らず、30秒後の期限切れを待つだけにする
      return;
    }
    // 撮影中もβマークが切れないよう、間隔を空けて手を振り直す
    later(20_000, () => feed(betaPk, 20778, 'wave'));
    later(40_000, () => feed(betaPk, 20778, 'wave'));
    later(60_000, () => feed(betaPk, 20778, 'wave'));
  }

  /** お店の表示ページ（空ページ＝未実装の上位ページは出さない） */
  _shopPages() {
    return UROURO_SHOP_PAGES.filter(page => page.items.length > 0);
  }

  /** 新着の既読集合（localStorage）。初回読込時に未読の新着をセッション用に控える */
  _shopSeenNewIds() {
    if (!this._shopSeenNew) {
      let seen = [];
      try { seen = JSON.parse(localStorage.getItem(UROURO_SHOP_SEEN_KEY) || '[]'); } catch (_e) { seen = []; }
      this._shopSeenNew = new Set(Array.isArray(seen) ? seen.filter(id => typeof id === 'string') : []);
      // そのページを見るまでは New! を消さない。見た直後もこのセッション中は
      // アイテム側の New! を残し、次に開いたときから消える
      this._shopNewThisSession = new Set(
        UROURO_SHOP_NEW_ITEM_IDS.filter(id => !this._shopSeenNew.has(id))
      );
    }
    return this._shopSeenNew;
  }

  _appendShopNewChip(btn, shopItemId) {
    this._shopSeenNewIds();
    if (!this._shopNewThisSession || !this._shopNewThisSession.has(shopItemId)) return;
    const chip = document.createElement('span');
    chip.className = 'urouro-shop-new';
    chip.textContent = 'New!';
    btn.appendChild(chip);
  }

  _setShopPage(index) {
    const pages = this._shopPages();
    this._shopPageIndex = Math.max(0, Math.min(pages.length - 1, index));
    this._renderItemBox();
  }

  /** お店ページ切り替えの描画（表示中ページの3枠だけ出し、他は隠す） */
  _renderShopPager() {
    if (!this.shopPageEl || !this._shopButtons) return;
    const pages = this._shopPages();
    if (this._shopPageIndex === undefined) this._shopPageIndex = 0;
    this._shopPageIndex = Math.max(0, Math.min(pages.length - 1, this._shopPageIndex));
    const current = pages[this._shopPageIndex];
    const seen = this._shopSeenNewIds();
    // パネルを開いてアイテムタブでそのページを見たら既読にする
    const viewing = this.itemBoxEl && !this.itemBoxEl.hidden
      && this.itemBoxShop && !this.itemBoxShop.hidden;
    if (viewing) {
      let changed = false;
      for (const id of current.items) {
        if (UROURO_SHOP_NEW_ITEM_IDS.includes(id) && !seen.has(id)) {
          seen.add(id);
          changed = true;
        }
      }
      if (changed) {
        try { localStorage.setItem(UROURO_SHOP_SEEN_KEY, JSON.stringify([...seen])); } catch (_e) { }
      }
    }
    for (const [id, btn] of Object.entries(this._shopButtons)) {
      btn.hidden = !current.items.includes(id);
    }
    if (this.shopPagerEl) this.shopPagerEl.hidden = pages.length <= 1;
    if (this.shopPrevBtn) {
      this.shopPrevBtn.disabled = this._shopPageIndex <= 0;
      this.shopPrevBtn.setAttribute('aria-label', tr('urouro.shop.prevPage'));
    }
    if (this.shopNextBtn) {
      this.shopNextBtn.disabled = this._shopPageIndex >= pages.length - 1;
      this.shopNextBtn.setAttribute('aria-label', tr('urouro.shop.nextPage'));
    }
    if (this.shopDotsEl) {
      this.shopDotsEl.replaceChildren();
      pages.forEach((page, i) => {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = `urouro-shop-dot${i === this._shopPageIndex ? ' is-current' : ''}`;
        dot.setAttribute('aria-label', `${i + 1} / ${pages.length}`);
        dot.setAttribute('aria-current', i === this._shopPageIndex ? 'true' : 'false');
        dot.addEventListener('click', () => this._setShopPage(i));
        const hasUnseenNew = page.items.some(
          id => UROURO_SHOP_NEW_ITEM_IDS.includes(id) && !seen.has(id)
        );
        if (hasUnseenNew) {
          const chip = document.createElement('span');
          chip.className = 'urouro-shop-dot-new';
          chip.textContent = 'New!';
          dot.appendChild(chip);
        }
        this.shopDotsEl.appendChild(dot);
      });
    }
  }

  /** ウーロで消費アイテムを買って使う（周りにも見える） */
  _buyShopItem(price, action) {
    if (!this._equipmentPubkey || this._isReadOnly() || !UROURO_ACTIONS[action]) return;
    const now = Date.now();
    if (this._actionCooldownUntil && (this._actionCooldownUntil.get(action) || 0) > now) return;
    const uro = sanitizeUro(this._equipment.uro);
    if (uro.earned - uro.spent < price) return;
    this._equipment.uro = { earned: uro.earned, spent: uro.spent + price };
    this._equipment.updatedAt = Date.now();
    this._saveOwnEquipment();
    this._applyOwnEquipment();
    this._scheduleEquipmentPublish();
    const ach = this._ensureAchievements();
    if (ach) {
      const key = action === 'firework' ? 'fireworks' : action === 'cracker' ? 'crackers' : 'bonfires';
      ach.counters[key] = (ach.counters[key] || 0) + 1;
      this._saveAchievements();
    }
    this._checkAchievements();
    this._toggleItemBox(false);
    this._performAction(action);
  }

  /** 顔枠の買い切り購入（お店側。買ったらその形を装備する） */
  _buyFaceFrame(frameId) {
    if (!this._equipmentPubkey || this._isReadOnly()) return;
    const frame = getUrouroFaceFrame(frameId);
    if (!frame || frame.id === 'square') return;
    const faceFrame = sanitizeFaceFrame(this._equipment.faceFrame);
    if (faceFrame.owned.includes(frame.id)) return;
    const uro = sanitizeUro(this._equipment.uro);
    if (uro.earned - uro.spent < frame.price) return;
    this._equipment.uro = { earned: uro.earned, spent: uro.spent + frame.price };
    faceFrame.owned.push(frame.id);
    faceFrame.current = frame.id;
    this._equipment.faceFrame = faceFrame;
    this._equipment.updatedAt = Date.now();
    this._saveOwnEquipment();
    this._applyOwnEquipment();
    this._scheduleEquipmentPublish();
    this._sendEquipAction();
    this._renderItemBox();
    this._syncUiAfterStep();
  }

  /** 顔枠の付け替え（装備アイテム側。外したらデフォルトの四角になる） */
  _equipFaceFrame(frameId) {
    if (!this._equipmentPubkey || this._isReadOnly()) return;
    const frame = getUrouroFaceFrame(frameId);
    if (!frame || frame.id === 'square') return;
    const faceFrame = sanitizeFaceFrame(this._equipment.faceFrame);
    if (!faceFrame.owned.includes(frame.id)) return;
    faceFrame.current = faceFrame.current === frame.id ? 'square' : frame.id;
    this._equipment.faceFrame = faceFrame;
    this._equipment.updatedAt = Date.now();
    this._saveOwnEquipment();
    this._applyOwnEquipment();
    this._scheduleEquipmentPublish();
    this._sendEquipAction();
    this._renderItemBox();
    this._syncUiAfterStep();
  }



  // ---- 実績帳（端末ローカル。位置も記録も自分の画面のもの） ----
  _ensureAchievements() {
    const pk = this._equipmentPubkey;
    if (!pk) return null;
    if (this._achievements && this._achievementsPubkey === pk) return this._achievements;
    let data = null;
    try {
      const raw = localStorage.getItem(urouroAchievementsStorageKey(pk));
      if (raw) data = JSON.parse(raw);
    } catch (_e) { }
    const fresh = !data || typeof data !== 'object';
    this._achievements = {
      unlocked: (data && data.unlocked) || {},
      bumps: (data && data.bumps) || {},
      counters: (data && data.counters) || {}
    };
    this._achievementsPubkey = pk;
    // 同期済みカウンタを取り込む（すれ違い回数は同期しない）
    this._achievements.counters = {
      ...this._achievements.counters,
      ...mergeCounters(this._achievements.counters, this._equipment.counters)
    };
    // 初回は既に満たしている分を静かに付ける（お知らせの連打を防ぐ）
    this._checkAchievements({ silent: fresh });
    return this._achievements;
  }

  _saveAchievements() {
    if (!this._achievements || !this._achievementsPubkey) return;
    // 他経路（チャンネルリアクション記録など）が localStorage へ直接
    // 加算した分を、古いメモリ値で上書きしないよう書き込み前に取り込む
    try {
      const raw = localStorage.getItem(urouroAchievementsStorageKey(this._achievementsPubkey));
      const stored = raw ? JSON.parse(raw) : null;
      if (stored && stored.counters) {
        this._achievements.counters = mergeCounters(this._achievements.counters, stored.counters);
      }
      if (stored && stored.unlocked) {
        for (const [id, at] of Object.entries(stored.unlocked)) {
          if (!(id in this._achievements.unlocked)) this._achievements.unlocked[id] = at;
        }
      }
    } catch (_e) { }
    try {
      localStorage.setItem(
        urouroAchievementsStorageKey(this._achievementsPubkey),
        JSON.stringify(this._achievements)
      );
    } catch (_e) { }
    this._syncCountersFromAchievements();
  }

  // 実績カウンタ（すれ違い以外）を装備データへ写して端末間同期する。
  // 増えるだけの数字をキーごと max で統合するので巻き戻らない。
  _syncCountersFromAchievements() {
    const ach = this._achievements;
    if (!ach || !this._equipmentPubkey) return;
    if (this._achievementsPubkey !== this._equipmentPubkey) return;
    const merged = mergeCounters(this._equipment.counters, ach.counters);
    const before = sanitizeCounters(this._equipment.counters);
    const changed = Object.keys(merged).some(key => merged[key] !== (before[key] || 0));
    if (!changed) return;
    this._equipment.counters = merged;
    this._saveOwnEquipment();
    this._scheduleEquipmentPublish({ batch: true });
  }

  _onBump(pk) {
    const ach = this._ensureAchievements();
    if (!ach || !pk) return;
    ach.bumps[pk] = (ach.bumps[pk] || 0) + 1;
    this._saveAchievements();
    this._checkAchievements();
  }

  _onDanceSpread(pk, count) {
    if (!this._equipmentPubkey || pk !== this._equipmentPubkey || count < 3) return;
    const ach = this._ensureAchievements();
    if (!ach) return;
    ach.counters.danceCircle = 1;
    this._saveAchievements();
    this._checkAchievements();
  }

  // あいさつ連鎖に参加したら実績。自分が振って振り返された場合も、
  // 他人のあいさつに自分が振って参加した場合も、参加者に入っていればよい
  _onWaveChain(pks) {
    if (!this._equipmentPubkey || !Array.isArray(pks)) return;
    if (!pks.includes(this._equipmentPubkey)) return;
    const ach = this._ensureAchievements();
    if (!ach || ach.counters.waveChain) return;
    ach.counters.waveChain = 1;
    this._saveAchievements();
    this._checkAchievements();
  }

  // 来訪日数の記録（2027-01-01 から。広場で投稿かアクションした日に1回）。
  // 曜日メダルの周回は 2027-01-04（月）からで、そろったら控えめに知らせる
  _recordVisitToday() {
    if (!this._equipmentPubkey || this._isReadOnly()) return;
    const result = recordVisitAndMedal(
      this._equipment.visitDays,
      this._equipment.weekdayMedal,
      jstDateKey(Date.now())
    );
    if (!result.changed) return;
    this._equipment.visitDays = result.visitDays;
    this._equipment.weekdayMedal = result.weekdayMedal;
    this._equipment.updatedAt = Date.now();
    this._saveOwnEquipment();
    this._scheduleEquipmentPublish({ batch: true });
    if (result.completed) this._showWeekdayMedalToast();
  }

  _showWeekdayMedalToast() {
    this._showRewardToast(tr('urouro.weekdayMedal.complete'));
    try {
      if (this.active && !(typeof document !== 'undefined' && document.hidden)) {
        playFamicomSfx('urouroLotteryWin', { volumeScale: 0.5 });
      }
    } catch (_e) { }
    const self = this.engine ? this.engine.avatars.get(this._equipmentPubkey) : null;
    if (self && this.renderer && this.active) {
      this.renderer.showPickup(self.x, self.y, '🎖️', tr('urouro.weekdayMedal.complete'));
    }
  }

  // 記録パックの月集計・累計を現在の記録で更新する。
  // 投資は直近30件の記録から、うろくじは判明済み要約と
  // 発表済み・判明前の月の券枚数スナップショットから積み上げる
  _refreshRecords() {
    if (!this._equipmentPubkey || this._isReadOnly()) return false;
    const ticketCounts = {};
    for (const config of this._lotteryPendingMonths()) {
      ticketCounts[config.monthKey] = this._myLotteryTickets(config).length;
    }
    const investmentMonthly = refreshInvestmentMonthly(
      this._equipment.investmentMonthly,
      this._equipment.investment
    );
    const lotteryCumulative = refreshLotteryCumulative(
      this._equipment.lotteryCumulative,
      this._equipment.lottery,
      ticketCounts,
      Date.now()
    );
    const changed = JSON.stringify(investmentMonthly) !== JSON.stringify(this._equipment.investmentMonthly || {})
      || JSON.stringify(lotteryCumulative) !== JSON.stringify(this._equipment.lotteryCumulative || { months: {} });
    if (!changed) return false;
    this._equipment.investmentMonthly = investmentMonthly;
    this._equipment.lotteryCumulative = lotteryCumulative;
    this._equipment.updatedAt = Date.now();
    this._saveOwnEquipment();
    this._scheduleEquipmentPublish({ batch: true });
    return true;
  }

  // 遊び方カウンタ: 回数だけを数える。誰に・何を・どの投稿に、は含めない。
  // 上限で頭打ちにし、保存は既存の実績帳→同期の経路に乗せる
  _bumpCounter(key, amount = 1) {
    const ach = this._ensureAchievements();
    if (!ach) return;
    const n = Math.floor(Number(amount));
    if (!Number.isFinite(n) || n <= 0) return;
    ach.counters[key] = Math.min(UROURO_COUNTER_MAX, (ach.counters[key] || 0) + n);
    this._saveAchievements();
  }

  // 最高記録系カウンタ（連勝記録など）。max統合と相性がよい形で残す
  _recordCounterMax(key, value) {
    const ach = this._ensureAchievements();
    if (!ach) return;
    const n = Math.floor(Number(value));
    if (!Number.isFinite(n) || n <= (ach.counters[key] || 0)) return;
    ach.counters[key] = Math.min(UROURO_COUNTER_MAX, n);
    this._saveAchievements();
  }

  // 行動1回分を空フェーズと来訪日数へ振り分ける（投稿・リアクション・
  // アクションの共通経路）。時刻そのものは残さず、空フェーズだけを数える
  _countPlayActivity() {
    const ach = this._ensureAchievements();
    if (!ach) return;
    const skyKey = SKY_COUNTER_KEYS[computeSky(new Date()).sky];
    if (skyKey) {
      ach.counters[skyKey] = Math.min(UROURO_COUNTER_MAX, (ach.counters[skyKey] || 0) + 1);
    }
    if (consumeActiveDay(this._equipmentPubkey)) {
      ach.counters.activeDays = Math.min(UROURO_COUNTER_MAX, (ach.counters.activeDays || 0) + 1);
    }
    this._saveAchievements();
  }

  // そのときの表示スコープで行動を振り分ける（ホーム派/リレー派の実態）
  _countScopeActivity() {
    this._bumpCounter(this.source === 'home' ? 'homeActions' : 'globalActions');
  }

  _countPanelOpen(mode) {
    const key = PANEL_COUNTER_KEYS[mode];
    if (key) this._bumpCounter(key);
  }

  // チュートリアル系実績: 初めての操作でカウンタを立てて解除する。
  // 回数は数えない（同期は「やったかどうか」だけ）
  _markTutorialCounter(key) {
    const ach = this._ensureAchievements();
    if (!ach || ach.counters[key]) return;
    ach.counters[key] = 1;
    this._saveAchievements();
    this._checkAchievements();
  }

  // 実績が一覧に出るか。達成済みは常に表示。hidden は達成まで出ない。
  // revealAfter（段階公開）は前段の実績が達成済みになるまで出ない
  _achievementVisible(def, ach) {
    const unlocked = (ach && ach.unlocked) || {};
    if (unlocked[def.id]) return true;
    if (def.hidden) return false;
    if (def.revealAfter && !unlocked[def.revealAfter]) return false;
    return true;
  }

  _achievementMet(id) {
    const ach = this._achievements;
    const owned = this._equipment.owned || [];
    switch (id) {
      case 'first-pickup': return (ach.counters.pickups || 0) > 0 || owned.length > 0;
      case 'companion': return owned.some(itemId => {
        const item = getUrouroItem(itemId);
        return item && item.slot === 'companion';
      });
      case 'zukan-10': return owned.length >= 10;
      case 'firework': return (ach.counters.fireworks || 0) > 0;
      case 'bonfire': return (ach.counters.bonfires || 0) > 0;
      case 'bump-10': return Object.values(ach.bumps).some(n => n >= 10);
      case 'plaza-post': return (ach.counters.plazaPosts || 0) > 0;
      case 'plaza-react': return (ach.counters.plazaReacts || 0) > 0;
      case 'drop-boost': return !!this._equipmentPubkey && hasLocalActivity(this._equipmentPubkey);
      case 'uro-100': return uroBalance(this._equipment.uro) >= 100;
      case 'rain-shelter': return (ach.counters.rainShelter || 0) > 0;
      case 'dance-circle': return (ach.counters.danceCircle || 0) > 0;
      case 'wave-chain': return (ach.counters.waveChain || 0) > 0;
      case 'hatsumode': return (ach.counters.omikujiDraws || 0) > 0;
      case 'crown': return owned.includes('crown');
      case 'shooting-star': return (ach.counters.shootingStars || 0) > 0;
      case 'sign-read': return (ach.counters.signReads || 0) > 0;
      case 'history-open': return (ach.counters.historyOpens || 0) > 0;
      case 'notif-open': return (ach.counters.notifOpens || 0) > 0;
      case 'jukebox-request': return (ach.counters.jukeboxRequests || 0) > 0
        // 既にリクエストしたことがある人は、ジュークボックス履歴
        // （自分が流した分）から遡って解除する
        || this._ensureJukeboxState().history.some(
          item => item.by && item.by === this._equipmentPubkey
        );
      case 'easy-compose': return (ach.counters.easyComposeClicks || 0) > 0;
      case 'channel-post': return (ach.counters.channelPosts || 0) > 0;
      case 'badge-hand': return (ach.counters.badgeEquips || 0) > 0
        // 既にバッジを持っている人はそのまま遡って解除する
        || isBadgeHandRef(this._equipment.equipped.hand);
      case 'omochat-hug': return getActivityCounts(this._equipmentPubkey).omochatHug > 0;
      case 'omochat-fish': return getActivityCounts(this._equipmentPubkey).omochatFish > 0;
      case 'coin-first': return (ach.counters.coinEventPlays || 0) > 0
        || Object.keys(this._equipment.coinEvents.results).length > 0;
      case 'coin-month-100': return coinEventMaxMonthTotal(this._equipment.coinEvents) >= 100;
      case 'practice-perfect': return coinPracticeMaxBest(this._equipment.coinPractice) >= 40;
      case 'practice-streak-3': return coinPracticeMaxStreak(this._equipment.coinPractice) >= 3;
      case 'anchor-50': return (ach.counters.anchorDashes || 0) >= 50;
      case 'spent-100': return sanitizeUro(this._equipment.uro).spent >= 100;
      case 'spent-500': return sanitizeUro(this._equipment.uro).spent >= 500;
      case 'spent-1000': return sanitizeUro(this._equipment.uro).spent >= 1000;
      case 'uro-500': return uroBalance(this._equipment.uro) >= 500;
      case 'uro-1000': return uroBalance(this._equipment.uro) >= 1000;
      case 'pickups-50': return (ach.counters.pickups || 0) >= 50;
      case 'reacts-50': return (ach.counters.plazaReacts || 0)
        + (ach.counters.channelReacts || 0) >= 50;
      case 'stars-10': return (ach.counters.shootingStars || 0) >= 10;
      case 'festive-10': return (ach.counters.fireworks || 0)
        + (ach.counters.bonfires || 0) + (ach.counters.crackers || 0) >= 10;
      case 'sumo-debut': return (ach.counters.sumoPlays || 0) > 0
        || (ach.counters.sumoFeesPaid || 0) > 0
        || ['sumoWins','sumoLosses','sumoNpcWins','sumoNpcLosses'].some(k => (ach.counters[k] || 0) > 0);
      case 'sumo-first-win': return (ach.counters.sumoNpcWins || 0) > 0;
      case 'sumo-makuuchi': return (ach.counters.sumoMaxStage || 0) >= 3 || (ach.counters.sumoClears || 0) > 0;
      case 'sumo-yokozuna-challenge': return (ach.counters.sumoMaxStage || 0) >= 5 || (ach.counters.sumoClears || 0) > 0;
      case 'sumo-yokozuna-win': return (ach.counters.sumoClears || 0) > 0;
      case 'sumo-intruder': return (ach.counters.sumoIntrudeWins || 0) > 0;
      case 'sumo-champion': return (ach.counters.sumoBestStreak || 0) >= 3;
      case 'sumo-kimarite': return (ach.counters.sumoKimariteThrow || 0) > 0
        && (ach.counters.sumoKimariteOshidashi || 0) > 0
        && (ach.counters.sumoKimariteSukashi || 0) > 0;
      default: return false;
    }
  }

  // 報酬帽子は条件を満たしたら所持に加える（遡及あり）
  _grantSumoRewardHats() {
    const ach = this._achievements;
    if (!ach || !this._equipment) return;
    const c = mergeCounters(this._equipment.counters, ach.counters);
    const grants = [];
    if ((c.sumoMaxStage || 0) >= 5 || (c.sumoClears || 0) > 0) grants.push('sumo-hachimaki');
    if ((c.sumoClears || 0) > 0) grants.push('sumo-eboshi');
    if ((c.sumoClears || 0) > 0 && (c.sumoBestStreak || 0) >= 3) grants.push('sumo-tsuna');
    const owned = this._equipment.owned || [];
    const add = grants.filter(id => !owned.includes(id));
    if (!add.length) return;
    this._equipment.owned = [...owned, ...add];
    this._saveOwnEquipment();
    this._scheduleEquipmentPublish({ batch: true });
  }

  _achSortMode() {
    if (!this._achSort) {
      let saved = '';
      try { saved = localStorage.getItem(UROURO_ACH_SORT_KEY) || ''; } catch (_e) { }
      this._achSort = saved === 'lockedFirst' ? 'lockedFirst' : 'default';
    }
    return this._achSort;
  }

  _cycleAchSort() {
    this._achSort = this._achSortMode() === 'default' ? 'lockedFirst' : 'default';
    try { localStorage.setItem(UROURO_ACH_SORT_KEY, this._achSort); } catch (_e) { }
    this._itemBoxPageIndex = 1;
    this._renderItemBox();
  }

  _checkAchievements(options = {}) {
    const ach = this._achievements;
    if (!ach) return;
    let changed = false;
    for (const def of UROURO_ACHIEVEMENTS) {
      if (ach.unlocked[def.id]) continue;
      if (!this._achievementMet(def.id)) continue;
      ach.unlocked[def.id] = Date.now();
      changed = true;
      if (!options.silent) {
        const self = this.engine && this._equipmentPubkey
          ? this.engine.avatars.get(this._equipmentPubkey) : null;
        if (self && this.renderer) {
          this.renderer.showPickup(
            self.x, self.y, '🏅',
            `${tr('urouro.ach.unlocked')}: ${tr(`urouro.ach.${def.id}`)}`
          );
        }
        // 実績はどれも一度きりなので、周りの画面にもポップアップを出す
        this._performAction('achievement', [['achievement', def.id]]);
      }
    }
    if (changed) {
      this._saveAchievements();
      this._syncAchievementFlags();
    }
    this._grantSumoRewardHats();
  }

  // 解除フラグは装備データ（kind:30078）に混ぜて端末間で同期する
  _syncAchievementFlags() {
    const ach = this._achievements;
    if (!ach) return;
    const ids = sanitizeAchievements([
      ...(this._equipment.achievements || []),
      ...Object.keys(ach.unlocked)
    ]);
    const before = this._equipment.achievements || [];
    if (ids.length === before.length && ids.every(id => before.includes(id))) return;
    this._equipment.achievements = ids;
    this._saveOwnEquipment();
    this._scheduleEquipmentPublish({ batch: true });
  }

  // 同期で届いた解除フラグとカウンタをローカルの実績帳へ取り込む
  _absorbSyncedAchievements() {
    const ach = this._ensureAchievements();
    if (!ach) return;
    let changed = false;
    for (const id of this._equipment.achievements || []) {
      if (!ach.unlocked[id]) {
        ach.unlocked[id] = Date.now();
        changed = true;
      }
    }
    const mergedCounters = mergeCounters(ach.counters, this._equipment.counters);
    for (const key of Object.keys(mergedCounters)) {
      if (mergedCounters[key] !== (ach.counters[key] || 0)) changed = true;
    }
    ach.counters = { ...ach.counters, ...mergedCounters };
    if (changed) {
      this._saveAchievements();
      // 他端末で進んだ分で解除になるものは静かに付ける
      this._checkAchievements({ silent: true });
    }
  }

  _toggleItemBox(force) {
    if (!this.itemBoxEl) return;
    const wasHidden = this.itemBoxEl.hidden;
    const open = typeof force === 'boolean' ? force : this.itemBoxEl.hidden;
    this.itemBoxEl.hidden = !open;
    if (this.bagBtnEl) {
      this.bagBtnEl.classList.toggle('is-active', open);
      this.bagBtnEl.setAttribute('aria-pressed', open ? 'true' : 'false');
    }
    if (open) {
      this._ensureOwnEquipment();
      // 日付が変わっていたら、昨日の投資を精算してから表示する
      this._settleInvestments();
      // 開いた瞬間に表示されるタブだけを数える（再描画では数えない）
      if (wasHidden) this._countPanelOpen(this._itemBoxMode || 'items');
      this._renderItemBox();
    }
  }

  /** 集めた装備・図鑑・実績をタブ切替で表示する。図鑑では未所持がシルエット */
  _renderItemBox() {
    if (!this.itemBoxGrid) return;
    const owned = new Set(this._equipment.owned);
    // バッジタブは最初の拾いもので解放される（バッジ保有だけでは開かない）
    this._fetchUrouroBadges();
    const badgeTabUnlocked = owned.size > 0;
    const activeMode = this._itemBoxMode === 'zukan'
      ? 'zukan'
      : this._itemBoxMode === 'achievements'
        ? 'achievements'
        : this._itemBoxMode === 'badges' && badgeTabUnlocked
          ? 'badges'
          : this._itemBoxMode === 'invest'
            ? 'invest'
            : 'items';
    const zukan = activeMode === 'zukan';
    const achMode = activeMode === 'achievements';
    const badgeMode = activeMode === 'badges';
    const investMode = activeMode === 'invest';
    const items = zukan ? UROURO_ITEMS : UROURO_ITEMS.filter(item => owned.has(item.id));
    if (this.itemBoxTabs) {
      this.itemBoxTabs.replaceChildren();
      this.itemBoxTabs.hidden = false;
      for (const mode of ['items', 'zukan', 'badges', 'achievements', 'invest']) {
        if (mode === 'badges' && !badgeTabUnlocked) continue;
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.dataset.mode = mode;
        const active = mode === activeMode;
        tab.className = `urouro-item-box-tab${active ? ' is-active' : ''}`;
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
        tab.textContent = mode === 'zukan'
          ? tr('urouro.zukan')
          : mode === 'achievements'
            ? tr('urouro.achievements')
            : mode === 'badges'
              ? tr('urouro.items.badgesTab')
              : mode === 'invest'
                ? tr('urouro.items.investTab')
                : tr('urouro.itemBox');
        tab.addEventListener('click', () => {
          if (this._itemBoxMode !== mode) {
            this._countPanelOpen(mode);
            this._itemBoxPageIndex = 0;
          }
          this._itemBoxMode = mode;
          this._renderItemBox();
        });
        this.itemBoxTabs.appendChild(tab);
      }
    }
    if (this.itemBoxTitle) {
      if (achMode) {
        const ach = this._ensureAchievements();
        const visible = UROURO_ACHIEVEMENTS.filter(d => this._achievementVisible(d, ach));
        const done = visible.filter(d => ach && ach.unlocked[d.id]).length;
        this.itemBoxTitle.textContent = `${tr('urouro.achievements')} ${done} / ${visible.length}`;
      } else if (badgeMode) {
        const hand = this._handBadges && this._handBadges.pubkey === this._equipmentPubkey
          ? this._handBadges
          : { badges: [] };
        this.itemBoxTitle.textContent = `${tr('urouro.items.badgesTab')}（${hand.badges.length}）`;
      } else if (investMode) {
        this.itemBoxTitle.textContent = tr('urouro.invest.title');
      } else {
        this.itemBoxTitle.textContent = zukan
          ? `${tr('urouro.zukan')} ${owned.size} / ${UROURO_ITEMS.length}`
          : `${tr('urouro.bag')}（${items.length}）`;
      }
    }
    if (this.itemBoxEmpty) {
      const hand = this._handBadges && this._handBadges.pubkey === this._equipmentPubkey
        ? this._handBadges
        : { badges: [], unaccepted: [] };
      // バッジタブはメダル風が常に出るため、空表示はグリッド内の案内に任せる
      this.itemBoxEmpty.hidden = zukan || achMode || badgeMode || investMode || items.length > 0
        || sanitizeFaceFrame(this._equipment.faceFrame).owned.length > 0;
      this.itemBoxEmpty.textContent = tr('urouro.itemBoxEmpty');
    }
    // お店はアイテムタブだけ（図鑑・実績タブの下には出さない）
    if (this.itemBoxShop) this.itemBoxShop.hidden = activeMode !== 'items';
    const balance = uroBalance(this._equipment.uro);
    this._updateUroBalanceUi(balance);
    // 価格を上の段に置く2段表示（スマホ幅ではみ出さないように）
    for (const [btn, price, label, shopItemId] of [
      [this.crackerBtn, URO_CRACKER_PRICE, tr('urouro.shop.cracker'), 'cracker'],
      [this.fireworkBtn, URO_FIREWORK_PRICE, tr('urouro.shop.firework'), 'firework'],
      [this.bonfireBtn, URO_BONFIRE_PRICE, tr('urouro.shop.bonfire'), 'bonfire']
    ]) {
      if (!btn) continue;
      btn.replaceChildren();
      const priceEl = document.createElement('span');
      priceEl.className = 'urouro-shop-price';
      priceEl.textContent = tr('urouro.shop.fireworkPrice', { price });
      const nameEl = document.createElement('span');
      nameEl.className = 'urouro-shop-name';
      nameEl.textContent = label;
      btn.appendChild(priceEl);
      btn.appendChild(nameEl);
      this._appendShopNewChip(btn, shopItemId);
      btn.disabled = balance < price || this._isReadOnly();
    }
    if (this.faceFrameBtns) {
      const faceFrame = sanitizeFaceFrame(this._equipment.faceFrame);
      const frameNames = {
        circle: 'urouro.shop.faceFrameCircle',
        star: 'urouro.shop.faceFrameStar',
        heart: 'urouro.shop.faceFrameHeart'
      };
      for (const [frameId, btn] of Object.entries(this.faceFrameBtns)) {
        const frame = getUrouroFaceFrame(frameId);
        const ownedFrame = faceFrame.owned.includes(frameId);
        const price = frame ? frame.price : 1000;
        btn.replaceChildren();
        const priceEl = document.createElement('span');
        priceEl.className = 'urouro-shop-price';
        priceEl.textContent = ownedFrame
          ? tr('urouro.shop.faceFrameOwned')
          : tr('urouro.shop.fireworkPrice', { price });
        const nameEl = document.createElement('span');
        nameEl.className = 'urouro-shop-name';
        nameEl.textContent = tr(frameNames[frameId]);
        btn.appendChild(priceEl);
        btn.appendChild(nameEl);
        this._appendShopNewChip(btn, `faceFrame${frameId[0].toUpperCase()}${frameId.slice(1)}`);
        // 付け替えは装備アイテム側。お店は購入専用で、所持済みは押せない
        btn.disabled = this._isReadOnly() || ownedFrame || balance < price;
      }
    }
    this._renderShopPager();
    this.itemBoxGrid.replaceChildren();
    this.itemBoxGrid.classList.toggle('is-achievements', achMode);
    this.itemBoxGrid.classList.toggle('is-invest', investMode);
    if (this.itemPagerEl) this.itemPagerEl.hidden = badgeMode;
    if (achMode) {
      this._renderAchievements();
      return;
    }
    if (badgeMode) {
      this._renderBadgeBox();
      return;
    }
    if (investMode) {
      this._renderInvestment();
      return;
    }
    // カバンは部位カテゴリページ（顔枠はあたまの末尾）。
    // 図鑑は並び順で切り替え: カテゴリ順は同じページ分け、それ以外は
    // 並び順を保ったまま1ページ全部（個数で区切らず縦スクロール）
    const sortMode = zukan ? this._zukanSortMode() : 'category';
    let pages;
    if (sortMode === 'category') {
      const entries = items.map(item => ({ slot: item.slot, item }));
      if (!zukan) {
        for (const frame of UROURO_FACE_FRAMES) {
          if (frame.id === 'square') continue;
          if (sanitizeFaceFrame(this._equipment.faceFrame).owned.includes(frame.id)) {
            entries.push({ slot: 'head', faceFrame: frame.id });
          }
        }
      }
      pages = categoryItemPages(entries).map(page => ({
        label: zukan
          ? `${tr(`urouro.itemCategory.${page.slot}`)} ${UROURO_ITEMS.filter(i => i.slot === page.slot && owned.has(i.id)).length} / ${UROURO_ITEMS.filter(i => i.slot === page.slot).length}`
          : tr(`urouro.itemCategory.${page.slot}`),
        entries: page.entries
      }));
    } else {
      const lang = this._speechFallbackLang().startsWith('en') ? 'en' : 'ja';
      const sorted = sortZukanItems(items, sortMode, item => tr(`urouro.item.${item.id}`), lang);
      pages = sorted.length > 0
        ? [{ label: '', entries: sorted.map(item => ({ slot: item.slot, item })) }]
        : [];
    }
    this._itemBoxPageCount = pages.length;
    this._itemBoxPageIndex = Math.max(0, Math.min(pages.length - 1, this._itemBoxPageIndex || 0));
    const page = pages[this._itemBoxPageIndex];
    if (this.itemPagerEl) {
      this.itemPagerEl.hidden = pages.length === 0;
      if (this.zukanSortBtn) {
        this.zukanSortBtn.hidden = !zukan;
        this.zukanSortBtn.textContent = tr(`urouro.zukanSort.${sortMode}`);
      }
      if (this.itemPrevBtn) {
        this.itemPrevBtn.disabled = this._itemBoxPageIndex <= 0;
        this.itemPrevBtn.setAttribute('aria-label', tr('urouro.itemPage.prev'));
      }
      if (this.itemNextBtn) {
        this.itemNextBtn.disabled = this._itemBoxPageIndex >= pages.length - 1;
        this.itemNextBtn.setAttribute('aria-label', tr('urouro.itemPage.next'));
      }
      if (this.itemPageLabelEl && page) {
        this.itemPageLabelEl.textContent = page.label
          ? `${page.label}　${this._itemBoxPageIndex + 1} / ${pages.length}`
          : `${this._itemBoxPageIndex + 1} / ${pages.length}`;
      }
    }
    const pageEntries = page ? page.entries : [];
    for (const entry of pageEntries) {
      if (entry.faceFrame) {
        if (!zukan) this._renderFaceFrameCells([entry.faceFrame]);
        continue;
      }
      const item = entry.item;
      const isOwned = owned.has(item.id);
      const isEquipped = this._equipment.equipped[item.slot] === item.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `urouro-item-box-item${isEquipped ? ' is-equipped' : ''}${isOwned ? '' : ' is-unowned'}`;
      btn.disabled = !isOwned;
      btn.setAttribute('aria-pressed', isEquipped ? 'true' : 'false');
      const emoji = document.createElement('span');
      emoji.className = 'urouro-item-box-emoji';
      if (item.draw) {
        // うろくじの券は描画で色分けする
        emoji.innerHTML = item.draw.startsWith('sumo-') ? sumoHatSvg(item.draw) : lotteryTicketSvg(item.draw);
      } else {
        emoji.textContent = item.emoji;
      }
      const name = document.createElement('span');
      name.className = 'urouro-item-box-name';
      name.textContent = isOwned ? tr(`urouro.item.${item.id}`) : tr('urouro.zukanUnknown');
      btn.appendChild(emoji);
      btn.appendChild(name);
      if (zukan) {
        const rarity = document.createElement('span');
        rarity.className = `urouro-item-box-rarity is-${item.rarity}`;
        rarity.textContent = tr(`urouro.rarity.${item.rarity}`);
        btn.appendChild(rarity);
      }
      if (isEquipped) {
        const badge = document.createElement('span');
        badge.className = 'urouro-item-box-badge';
        badge.textContent = tr('urouro.equipped');
        btn.appendChild(badge);
      }
      btn.addEventListener('click', () => this._equipFromBox(item.id));
      this.itemBoxGrid.appendChild(btn);
    }
  }

  /** 図鑑の並び順（localStorageに保存。既定は追加順） */
  _zukanSortMode() {
    if (!this._zukanSort) {
      let saved = '';
      try { saved = localStorage.getItem(UROURO_ZUKAN_SORT_KEY) || ''; } catch (_e) { }
      this._zukanSort = UROURO_ZUKAN_SORTS.includes(saved) ? saved : 'added';
    }
    return this._zukanSort;
  }

  _cycleZukanSort() {
    const next = UROURO_ZUKAN_SORTS[
      (UROURO_ZUKAN_SORTS.indexOf(this._zukanSortMode()) + 1) % UROURO_ZUKAN_SORTS.length
    ];
    this._zukanSort = next;
    try { localStorage.setItem(UROURO_ZUKAN_SORT_KEY, next); } catch (_e) { }
    this._itemBoxPageIndex = 0;
    this._renderItemBox();
  }

  _setItemBoxPage(index) {
    const count = this._itemBoxPageCount || 1;
    this._itemBoxPageIndex = Math.max(0, Math.min(count - 1, index));
    this._renderItemBox();
  }

  /** 装備アイテム側の顔枠セル。買った形だけ並び、外すとデフォルトの四角になる */
  _renderFaceFrameCells(frameIds = null) {
    const faceFrame = sanitizeFaceFrame(this._equipment.faceFrame);
    if (faceFrame.owned.length === 0) return;
    for (const frame of UROURO_FACE_FRAMES) {
      if (frame.id === 'square' || !faceFrame.owned.includes(frame.id)) continue;
      if (frameIds && !frameIds.includes(frame.id)) continue;
      const isEquipped = faceFrame.current === frame.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `urouro-item-box-item urouro-face-frame-cell${isEquipped ? ' is-equipped' : ''}`;
      btn.dataset.faceFrame = frame.id;
      btn.setAttribute('aria-pressed', isEquipped ? 'true' : 'false');
      const preview = document.createElement('span');
      preview.className = `urouro-face-frame-preview is-${frame.id}`;
      const name = document.createElement('span');
      name.className = 'urouro-item-box-name';
      name.textContent = tr(`urouro.shop.faceFrame${frame.id[0].toUpperCase()}${frame.id.slice(1)}`);
      btn.appendChild(preview);
      btn.appendChild(name);
      if (isEquipped) {
        const badge = document.createElement('span');
        badge.className = 'urouro-item-box-badge';
        badge.textContent = tr('urouro.equipped');
        btn.appendChild(badge);
      }
      btn.addEventListener('click', () => this._equipFaceFrame(frame.id));
      this.itemBoxGrid.appendChild(btn);
    }
  }

  /** バッジタブ: 30008 に載せたバッジは手に持てる。授与されただけのものは追加できる */
  _renderBadgeBox() {
    this._fetchUrouroBadges();
    const hand = this._handBadges && this._handBadges.pubkey === this._equipmentPubkey
      ? this._handBadges
      : { badges: [], unaccepted: [] };
    const renderBadgeCell = (badge, { accepted, medalStyle = false, index = -1, total = 0 }) => {
      const isEquipped = accepted && this._equipment.equipped.hand === badge.ref;
      const wrap = document.createElement('div');
      wrap.className = 'urouro-badge-cellwrap';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `urouro-item-box-item${isEquipped ? ' is-equipped' : ''}${accepted ? '' : ' is-unaccepted'}`;
      btn.setAttribute('aria-pressed', isEquipped ? 'true' : 'false');
      const visual = document.createElement('span');
      visual.className = 'urouro-item-box-emoji';
      // 未追加のバッジは画像を出さない（望まない画像の授与対策）。追加して初めて画像が見える
      const safeImg = accepted && badge.image ? sanitizeUrlCandidate(badge.image) : '';
      if (safeImg) {
        const img = document.createElement('img');
        img.className = 'urouro-badge-img';
        img.src = safeImg;
        img.alt = '';
        img.loading = 'lazy';
        visual.appendChild(img);
      } else {
        visual.textContent = '🏅';
      }
      const name = document.createElement('span');
      name.className = 'urouro-item-box-name';
      name.textContent = badge.name;
      btn.appendChild(visual);
      btn.appendChild(name);
      if (isEquipped) {
        const mark = document.createElement('span');
        mark.className = 'urouro-item-box-badge';
        mark.textContent = tr('urouro.equipped');
        btn.appendChild(mark);
      } else if (!accepted) {
        const mark = document.createElement('span');
        mark.className = 'urouro-item-box-badge';
        mark.textContent = tr('urouro.items.badgeAccept');
        btn.appendChild(mark);
      }
      btn.addEventListener('click', () => {
        if (accepted) this._equipBadgeFromBox(badge.ref);
        else this._acceptBadge(badge);
      });
      wrap.appendChild(btn);
      if (accepted && !medalStyle) {
        // 30008 から外す（授与自体は残る。あとからまた追加できる）
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'urouro-badge-remove';
        remove.textContent = '×';
        remove.title = tr('urouro.items.badgeRemove');
        remove.setAttribute('aria-label', tr('urouro.items.badgeRemove'));
        remove.addEventListener('click', () => this._removeBadge(badge));
        wrap.appendChild(remove);
        // 30008 の並び順を前後へ1つ動かす（端では出さない）
        if (total > 1 && index > 0) {
          const earlier = document.createElement('button');
          earlier.type = 'button';
          earlier.className = 'urouro-badge-move is-earlier';
          earlier.textContent = '◀';
          earlier.title = tr('urouro.items.badgeMoveEarlier');
          earlier.setAttribute('aria-label', tr('urouro.items.badgeMoveEarlier'));
          earlier.addEventListener('click', () => this._moveBadge(badge, -1));
          wrap.appendChild(earlier);
        }
        if (total > 1 && index >= 0 && index < total - 1) {
          const later = document.createElement('button');
          later.type = 'button';
          later.className = 'urouro-badge-move is-later';
          later.textContent = '▶';
          later.title = tr('urouro.items.badgeMoveLater');
          later.setAttribute('aria-label', tr('urouro.items.badgeMoveLater'));
          later.addEventListener('click', () => this._moveBadge(badge, 1));
          wrap.appendChild(later);
        }
      }
      this.itemBoxGrid.appendChild(wrap);
    };
    {
      const head = document.createElement('div');
      head.className = 'urouro-ach-head';
      head.textContent = tr('urouro.items.badges');
      this.itemBoxGrid.appendChild(head);
      // バッジ画像の代わりに🏅で表示する選択肢（バッジが無くても選べる）
      renderBadgeCell(
        { ref: BADGE_MEDAL_HAND, name: tr('urouro.items.badgeMedalStyle'), image: '' },
        { accepted: true, medalStyle: true }
      );
      hand.badges.forEach((badge, i) => renderBadgeCell(badge, { accepted: true, index: i, total: hand.badges.length }));
    }
    if (hand.unaccepted.length > 0) {
      // 未追加バッジは畳んで置く（開いたときだけ名前が並ぶ）。ボタンだと分かる形にする
      const open = this._badgeUnacceptedOpen === true;
      const head = document.createElement('button');
      head.type = 'button';
      head.className = 'urouro-badge-unaccepted-head';
      head.setAttribute('aria-expanded', open ? 'true' : 'false');
      const headTitle = document.createElement('span');
      headTitle.className = 'urouro-badge-unaccepted-title';
      headTitle.textContent = `${tr('urouro.items.badgesUnaccepted')}（${hand.unaccepted.length}）`;
      const headToggle = document.createElement('span');
      headToggle.className = 'urouro-badge-unaccepted-toggle';
      headToggle.textContent = open ? tr('urouro.items.badgeClose') : tr('urouro.items.badgeOpen');
      const headDesc = document.createElement('span');
      headDesc.className = 'urouro-badge-unaccepted-desc';
      headDesc.textContent = tr('urouro.items.badgesUnacceptedDesc');
      head.appendChild(headTitle);
      head.appendChild(headToggle);
      head.appendChild(headDesc);
      head.addEventListener('click', () => {
        this._badgeUnacceptedOpen = !open;
        this._renderItemBox();
      });
      this.itemBoxGrid.appendChild(head);
      if (open) {
        for (const badge of hand.unaccepted) renderBadgeCell(badge, { accepted: false });
      }
    }
  }


  /**
   * ウーロ投資パネル。今日の相場ヒント・注文フォーム・昨日の結果・履歴。
   * 選択状態は this._investSelection に持つ（再描画で消えない）。
   * 注文済みの日は現在の注文を選択状態の初期値にする。
   */
  /** カバン・図鑑・投資で共通のページャ表示 */
  _renderItemPager(label, count, index, sortMode = null, sortLabelKey = 'urouro.zukanSort') {
    if (!this.itemPagerEl) return;
    this.itemPagerEl.hidden = count === 0;
    if (this.zukanSortBtn) {
      this.zukanSortBtn.hidden = !sortMode;
      if (sortMode) this.zukanSortBtn.textContent = tr(`${sortLabelKey}.${sortMode}`);
    }
    if (this.itemPrevBtn) {
      this.itemPrevBtn.disabled = index <= 0;
      this.itemPrevBtn.setAttribute('aria-label', tr('urouro.itemPage.prev'));
    }
    if (this.itemNextBtn) {
      this.itemNextBtn.disabled = index >= count - 1;
      this.itemNextBtn.setAttribute('aria-label', tr('urouro.itemPage.next'));
    }
    if (this.itemPageLabelEl) {
      this.itemPageLabelEl.textContent = label
        ? `${label}　${index + 1} / ${count}`
        : `${index + 1} / ${count}`;
    }
  }

  _renderInvestment() {
    const grid = this.itemBoxGrid;
    // 1ページ目=投資、2ページ目=うろくじ（カバンと同じページャ・横スワイプ）
    this._itemBoxPageCount = 2;
    this._itemBoxPageIndex = Math.max(0, Math.min(1, this._itemBoxPageIndex || 0));
    const lotteryPage = this._itemBoxPageIndex === 1;
    this._renderItemPager(
      lotteryPage ? tr('urouro.lottery.title') : tr('urouro.invest.title'), 2, this._itemBoxPageIndex);
    const now = Date.now();
    const todayKey = jstDateKey(now);
    const market = investmentMarketFor(todayKey);
    const balance = uroBalance(this._equipment.uro);
    const todayOrder = investmentEntry(this._equipment.investment, todayKey);
    const readOnly = !this._equipmentPubkey || this._isReadOnly();
    if (!this._investSelection || this._investSelection.dateKey !== todayKey) {
      this._investSelection = {
        dateKey: todayKey,
        dir: todayOrder ? todayOrder.dir : 'up',
        stake: todayOrder && !todayOrder.watch ? todayOrder.stake : 30,
        watch: todayOrder ? todayOrder.watch : false
      };
    }
    const sel = this._investSelection;
    // 注文変更で使える上限: 残高＋預け済み分（預け金は精算まで戻らない）
    const available = balance + (todayOrder ? todayOrder.escrow : 0);

    const el = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };
    const signedPct = (pct) => `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;
    const signedUro = (n) => `${n > 0 ? '+' : ''}${n}`;

    // 残高と預け金
    const balanceRow = el('div', 'urouro-invest-balance');
    balanceRow.appendChild(el('span', '', tr('urouro.invest.balance', { balance: balance.toLocaleString() })));
    if (todayOrder && todayOrder.escrow > 0 && !todayOrder.settled) {
      balanceRow.appendChild(el('span', 'urouro-invest-escrow',
        tr('urouro.invest.escrowNote', { stake: todayOrder.escrow })));
    }
    if (lotteryPage) {
      const before = grid.childElementCount;
      this._renderLotterySection(grid, el);
      if (grid.childElementCount === before) {
        grid.appendChild(el('div', 'urouro-invest-note', tr('urouro.lottery.none')));
      }
      return;
    }

    // 相場の簡易グラフ（昨日まで14日、高さは小さく）
    const chartSeries = investmentChartSeries(todayKey, 14);
    if (chartSeries.length > 1) {
      const chartBox = el('div', 'urouro-invest-chart');
      chartBox.appendChild(el('span', 'urouro-invest-chart-label', tr('urouro.invest.chart')));
      const values = chartSeries.map((point) => point.index);
      const min = Math.min(...values);
      const max = Math.max(...values);
      const span = Math.max(1, max - min);
      const coords = chartSeries.map((point, i) => ({
        x: (i / (chartSeries.length - 1)) * 100,
        y: 34 - ((point.index - min) / span) * 30
      }));
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 100 38');
      svg.setAttribute('preserveAspectRatio', 'none');
      svg.setAttribute('class', 'urouro-invest-chart-svg');
      svg.setAttribute('aria-hidden', 'true');
      // 区間ごとに上がり=緑・下がり=赤で色分けする
      for (let i = 1; i < coords.length; i += 1) {
        const seg = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        seg.setAttribute('x1', coords[i - 1].x.toFixed(1));
        seg.setAttribute('y1', coords[i - 1].y.toFixed(1));
        seg.setAttribute('x2', coords[i].x.toFixed(1));
        seg.setAttribute('y2', coords[i].y.toFixed(1));
        seg.setAttribute('stroke', values[i] >= values[i - 1] ? '#16a34a' : '#dc2626');
        seg.setAttribute('stroke-width', '1.6');
        seg.setAttribute('stroke-linecap', 'round');
        seg.setAttribute('vector-effect', 'non-scaling-stroke');
        svg.appendChild(seg);
      }
      chartBox.appendChild(svg);
      grid.appendChild(chartBox);
    }

    // 昨日の結果（直近の精算済み）
    const history = investmentHistory(this._equipment.investment, 7);
    if (history.length) {
      const latest = history[0];
      const resultBox = el('div', 'urouro-invest-result');
      resultBox.appendChild(el('div', 'urouro-invest-result-head',
        tr('urouro.invest.yesterday', { date: latest.dateKey })));
      let resultText;
      if (latest.watch) {
        resultText = latest.hit === true
          ? tr('urouro.invest.watchHit')
          : latest.hit === false
            ? tr('urouro.invest.watchMiss', { ret: signedPct(latest.returnPct) })
            : tr('urouro.invest.settleFlat', { ret: signedPct(latest.returnPct) });
      } else {
        resultText = tr('urouro.invest.resultLine', {
          ret: signedPct(latest.returnPct),
          delta: signedUro(latest.delta)
        });
      }
      const resultLine = el('div',
        `urouro-invest-result-line${latest.delta > 0 ? ' is-pos' : (latest.delta < 0 ? ' is-neg' : '')}`,
        resultText);
      resultBox.appendChild(resultLine);
      grid.appendChild(resultBox);
    }

    // 今日の相場ヒント
    if (market) {
      grid.appendChild(el('div', 'urouro-ach-head', tr('urouro.invest.today', { date: todayKey })));
      if (market.storm) {
        grid.appendChild(el('div', 'urouro-invest-storm', tr('urouro.invest.storm')));
      }
      const hints = el('div', 'urouro-invest-hints');
      const windBox = el('div', 'urouro-invest-hint');
      windBox.appendChild(el('span', 'urouro-invest-hint-label', tr('urouro.invest.windLabel')));
      windBox.appendChild(el('span', '', market.windHint > 0
        ? tr('urouro.invest.windUp')
        : market.windHint < 0 ? tr('urouro.invest.windDown') : tr('urouro.invest.windCalm')));
      hints.appendChild(windBox);
      const crowdBox = el('div', 'urouro-invest-hint');
      crowdBox.appendChild(el('span', 'urouro-invest-hint-label', tr('urouro.invest.crowdLabel')));
      crowdBox.appendChild(el('span', '', market.crowdHint > 0
        ? tr('urouro.invest.crowdUp')
        : market.crowdHint < 0 ? tr('urouro.invest.crowdDown') : tr('urouro.invest.crowdFlat')));
      hints.appendChild(crowdBox);
      grid.appendChild(hints);
    }

    // 現在の注文
    const dirText = (dir) => dir === 'down' ? tr('urouro.invest.dirDown') : tr('urouro.invest.dirUp');
    if (todayOrder && !todayOrder.settled) {
      grid.appendChild(el('div', 'urouro-invest-current', todayOrder.watch
        ? tr('urouro.invest.currentWatch', { dir: dirText(todayOrder.dir) })
        : tr('urouro.invest.currentOrder', { dir: dirText(todayOrder.dir), stake: todayOrder.stake })));
    }

    if (readOnly) {
      grid.appendChild(balanceRow);
      grid.appendChild(el('div', 'urouro-invest-note', tr('urouro.invest.needLogin')));
    } else {
      // 向き
      grid.appendChild(el('div', 'urouro-invest-label', tr('urouro.invest.dirLabel')));
      const dirRow = el('div', 'urouro-invest-choices');
      for (const dir of ['up', 'down']) {
        const btn = el('button', `urouro-invest-choice${sel.dir === dir ? ' is-selected' : ''}`, dirText(dir));
        btn.type = 'button';
        btn.setAttribute('aria-pressed', sel.dir === dir ? 'true' : 'false');
        btn.addEventListener('click', () => {
          sel.dir = dir;
          this._renderItemBox();
        });
        dirRow.appendChild(btn);
      }
      grid.appendChild(dirRow);

      // 見学予想トグル
      const watchBtn = el('button',
        `urouro-invest-choice urouro-invest-watch${sel.watch ? ' is-selected' : ''}`,
        tr('urouro.invest.watch'));
      watchBtn.type = 'button';
      watchBtn.setAttribute('aria-pressed', sel.watch ? 'true' : 'false');
      watchBtn.addEventListener('click', () => {
        sel.watch = !sel.watch;
        this._renderItemBox();
      });
      const watchRow = el('div', 'urouro-invest-choices');
      watchRow.appendChild(watchBtn);
      watchRow.appendChild(el('span', 'urouro-invest-note', tr('urouro.invest.watchNote')));
      grid.appendChild(watchRow);

      // 賭け金
      grid.appendChild(el('div', 'urouro-invest-label',
        tr('urouro.invest.stakeLabel', { max: INVEST_MAX_STAKE })));
      const stakeRow = el('div', 'urouro-invest-choices');
      for (const stake of INVEST_STAKE_CHOICES) {
        const btn = el('button',
          `urouro-invest-choice${!sel.watch && sel.stake === stake ? ' is-selected' : ''}`,
          String(stake));
        btn.type = 'button';
        btn.disabled = sel.watch || stake > available;
        btn.setAttribute('aria-pressed', !sel.watch && sel.stake === stake ? 'true' : 'false');
        btn.addEventListener('click', () => {
          sel.stake = stake;
          sel.watch = false;
          this._renderItemBox();
        });
        stakeRow.appendChild(btn);
      }
      grid.appendChild(stakeRow);
      if (!sel.watch && sel.stake > available) {
        grid.appendChild(el('div', 'urouro-invest-note', tr('urouro.invest.insufficient')));
      }

      // 注文ボタン（選択が現在の注文と同じなら押せない）
      const unchanged = todayOrder && !todayOrder.settled
        && todayOrder.dir === sel.dir
        && todayOrder.watch === sel.watch
        && (sel.watch || todayOrder.stake === sel.stake);
      const orderBtn = el('button', 'urouro-invest-order',
        todayOrder ? tr('urouro.invest.changeOrder') : tr('urouro.invest.order'));
      orderBtn.type = 'button';
      orderBtn.disabled = unchanged || (!sel.watch && sel.stake > available);
      orderBtn.addEventListener('click', () => {
        if (this._placeInvestmentOrder({ dir: sel.dir, stake: sel.stake, watch: sel.watch })) {
          this._renderItemBox();
        }
      });
      // 残高と預け金は注文ボタンのすぐ上に置く（最上部だと遠い）
      grid.appendChild(balanceRow);
      grid.appendChild(orderBtn);
    }

    grid.appendChild(el('div', 'urouro-invest-note', tr('urouro.invest.howto')));

    // 履歴と集計
    this._refreshRecords();
    const stats = investmentStats(this._equipment.investment);
    const totals = investmentMonthlyTotals(this._equipment.investmentMonthly);
    if (history.length || totals.orders > 0 || totals.watchOrders > 0) {
      grid.appendChild(el('div', 'urouro-ach-head', tr('urouro.invest.history')));
      if (totals.orders > 0 || totals.watchOrders > 0) {
        grid.appendChild(el('div', 'urouro-invest-summary', tr('urouro.invest.cumulative', {
          orders: totals.orders,
          wins: totals.wins,
          net: signedUro(totals.net)
        })));
      }
      if (history.length) {
        const summaryParts = [tr('urouro.invest.net', { net: signedUro(stats.net) })];
        if (stats.streak >= 2) summaryParts.push(tr('urouro.invest.streak', { count: stats.streak }));
        grid.appendChild(el('div', 'urouro-invest-summary', summaryParts.join('・')));
      }
      for (const h of history) {
        const row = el('div', 'urouro-invest-history-row');
        const left = h.watch
          ? `${h.dateKey} ${tr('urouro.invest.watch')} ${dirText(h.dir)}`
          : `${h.dateKey} ${dirText(h.dir)} ${h.stake}`;
        row.appendChild(el('span', 'urouro-invest-history-left', left));
        const rightText = h.watch
          ? `${signedPct(h.returnPct)} ${h.hit === true ? '🎉' : (h.hit === false ? '💦' : '')}`
          : `${signedPct(h.returnPct)} ${signedUro(h.delta)}`;
        row.appendChild(el('span',
          `urouro-invest-history-right${h.delta > 0 ? ' is-pos' : (h.delta < 0 ? ' is-neg' : '')}`,
          rightText));
        grid.appendChild(row);
      }
    }
  }

  /**
   * うろくじの表示（投資タブ内）。今月の券と、過去月の結果の見返し。
   * 発表後は開いたときに判明が走る（取りこぼし防止の経路）。
   */
  _renderLotterySection(grid, el) {
    const now = Date.now();
    const config = this._lotteryConfig();
    const todayKey = jstDateKey(now);
    const announced = lotteryAnnounced(config, now);
    // 過去月の履歴（判明済み、または券を持っている月）
    const history = [];
    for (let back = 1; back <= 5; back++) {
      const past = lotteryConfigForMonthKey(lotteryShiftMonth(config.monthKey, -back));
      if (!past) continue;
      const claimed = lotteryMonthState(this._equipment.lottery, past.monthKey).claimed;
      const tickets = this._myLotteryTickets(past);
      if (claimed || tickets.length) history.push({ config: past, claimed, tickets, back });
    }
    const tickets = this._myLotteryTickets(config);
    // うろくじ専用ページなので、月末日（対象期間外・発表前）でも
    // 持っている券と発表待ちの案内をそのまま見せる
    if (this._lotteryPendingMonths().length) {
      // 投資タブを開いたときも判明させる（看板が主経路、こちらは保険）
      this._maybeRevealLottery();
    }
    const appendTicketChips = (parent, ticketList, winners, className = 'urouro-lottery-tickets') => {
      const list = el('div', className);
      const winSet = new Set(winners
        ? [...(winners[1] || []), ...(winners[2] || []), ...(winners[3] || [])]
        : []);
      for (const t of ticketList) {
        const chip = el('span', `urouro-lottery-ticket${winSet.has(t.n) ? ' is-win' : ''}`);
        chip.appendChild(el('span', '', t.n));
        if (t.date && t.src) {
          chip.appendChild(el('span', 'urouro-lottery-ticket-src',
            `${t.date.slice(5)} ${t.src === 'drop' ? tr('urouro.lottery.srcDrop') : tr('urouro.lottery.srcInvest')}`));
        }
        list.appendChild(chip);
      }
      parent.appendChild(list);
    };
    const box = el('div', 'urouro-lottery-box');
    box.appendChild(el('div', 'urouro-lottery-head', this._lotteryTitle(config)));
    const claimed = lotteryMonthState(this._equipment.lottery, config.monthKey).claimed;
    if (tickets.length) {
      box.appendChild(el('div', '', tr('urouro.lottery.count', { count: tickets.length })));
      appendTicketChips(box, tickets, this._lotteryWinnersFor(config));
    } else {
      box.appendChild(el('div', 'urouro-invest-note', tr('urouro.lottery.none')));
    }
    if (claimed) {
      box.appendChild(el('div', 'urouro-lottery-result', this._lotteryResultText(config, claimed.tier)));
    } else if (announced) {
      box.appendChild(el('div', 'urouro-invest-note', tr('urouro.lottery.checking')));
    } else {
      box.appendChild(el('div', 'urouro-invest-note',
        tr(config.jumbo ? 'urouro.lottery.announceWaitJumbo' : 'urouro.lottery.announceWait')));
    }
    box.appendChild(el('div', 'urouro-invest-note',
      tr(config.jumbo ? 'urouro.lottery.howtoJumbo' : 'urouro.lottery.howto')));
    grid.appendChild(box);
    if (history.length) {
      grid.appendChild(el('div', 'urouro-ach-head', tr('urouro.lottery.historyHead')));
      for (const h of history) {
        const row = el('div', 'urouro-lottery-history-row');
        const label = `${tr('urouro.lottery.monthLabel', { year: h.config.year, month: h.config.month })}`
          + (h.config.jumbo ? ` ${tr('urouro.lottery.titleJumbo')}` : '');
        const count = h.claimed ? h.claimed.tickets.length : h.tickets.length;
        row.appendChild(el('span', 'urouro-lottery-history-label',
          `${label}・${tr('urouro.lottery.count', { count })}`));
        const right = h.claimed
          ? (h.claimed.tier > 0
            ? tr('urouro.lottery.historyWin', { tier: h.claimed.tier, uro: h.claimed.uro })
            : tr('urouro.lottery.historyHazure'))
          : tr('urouro.lottery.checking');
        row.appendChild(el('span', 'urouro-lottery-history-result', right));
        grid.appendChild(row);
        // 前月分の券一覧は翌月7日まで残す（看板の当選番号表示期間と揃える）。
        // 発表が月末21時なので、これがないと当選チップは月替わりまでの3時間しか見られない
        if (h.back === 1 && Number(todayKey.slice(8, 10)) <= 7) {
          const historyTickets = h.claimed
            ? h.claimed.tickets.map(n => ({ n }))
            : h.tickets;
          if (historyTickets.length) {
            appendTicketChips(
              grid,
              historyTickets,
              h.claimed ? h.claimed.winners : this._lotteryWinnersFor(h.config),
              'urouro-lottery-tickets urouro-lottery-history-tickets'
            );
          }
        }
        if (h.claimed && h.claimed.winners) {
          const w = h.claimed.winners;
          grid.appendChild(el('div', 'urouro-invest-note', tr('urouro.lottery.historyWinners', {
            first: (w[1] || []).join('・') || '-',
            second: (w[2] || []).join('・') || '-',
            third: (w[3] || []).join('・') || '-'
          })));
        }
      }
    }
  }

  _renderAchievements() {
    const ach = this._ensureAchievements() || { unlocked: {}, bumps: {}, counters: {} };
    // ページ分け: 1ページ目=レベル・タイプ・バッジ棚・ランキング、2ページ目=実績一覧（件数で区切らず全部）
    const visibleDefs = UROURO_ACHIEVEMENTS.filter(d => this._achievementVisible(d, ach));
    const sortedDefs = this._achSortMode() === 'lockedFirst'
      ? [...visibleDefs].sort((a, b) => (ach.unlocked[a.id] ? 1 : 0) - (ach.unlocked[b.id] ? 1 : 0))
      : visibleDefs;
    this._itemBoxPageCount = 2;
    this._itemBoxPageIndex = Math.max(0, Math.min(this._itemBoxPageCount - 1, this._itemBoxPageIndex || 0));
    const achPage = this._itemBoxPageIndex;
    this._renderItemPager(
      achPage === 0 ? tr('urouro.achPage.summary') : tr('urouro.achPage.list'),
      this._itemBoxPageCount, achPage, this._achSortMode(), 'urouro.achSort');
    const grid = achPage === 0 ? this.itemBoxGrid : document.createElement('div');
    // ランキング: 一番近くに来た人トップ3
    const ranking = Object.entries(ach.bumps)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
    const wakari = this._wakariLevel();
    const levelHead = document.createElement('div');
    levelHead.className = 'urouro-ach-head urouro-wakari-head';
    levelHead.textContent = wakari.nextAt === null
      ? `${tr('urouro.level', { level: wakari.level })}（${tr('urouro.levelMax')}）`
      : `${tr('urouro.level', { level: wakari.level })}（${tr('urouro.levelNext', { count: wakari.toNext })}）`;
    grid.appendChild(levelHead);
    // シャワー今月集計（かばんフッタから移設）
    const coinResults = this._equipment && this._equipment.coinEvents
      ? this._equipment.coinEvents.results : null;
    if (coinResults && Object.keys(coinResults).length > 0) {
      const showerLine = document.createElement('div');
      showerLine.className = 'urouro-ach-empty urouro-shower-total';
      const redCoin = document.createElement('img');
      redCoin.className = 'urouro-uro-coin is-red';
      redCoin.src = URO_COIN_RED_IMAGE_SRC;
      redCoin.alt = '';
      showerLine.appendChild(redCoin);
      const showerText = document.createElement('span');
      showerText.textContent = tr('urouro.coinEvent.monthTotal', {
        count: coinEventPeriodTotal(
          this._equipment.coinEvents, jstDateKey(Date.now()).slice(0, 7)
        )
      });
      showerLine.appendChild(showerText);
      grid.appendChild(showerLine);
    }
    // うろずもう戦績（対人・NPCべたみゅ戦）
    const sumoCounters = mergeCounters(
      this._equipment.counters,
      (this._achievements && this._achievementsPubkey === this._equipmentPubkey)
        ? this._achievements.counters : null);
    if (['sumoWins', 'sumoLosses', 'sumoDraws', 'sumoNpcWins', 'sumoNpcLosses', 'sumoNpcDraws']
      .some(k => (sumoCounters[k] || 0) > 0)) {
      const sumoLine = document.createElement('div');
      sumoLine.className = 'urouro-ach-empty';
      sumoLine.textContent = tr('urouro.sumo.record', {
        w: sumoCounters.sumoWins || 0, l: sumoCounters.sumoLosses || 0,
        d: sumoCounters.sumoDraws || 0, nw: sumoCounters.sumoNpcWins || 0,
        nl: sumoCounters.sumoNpcLosses || 0, nd: sumoCounters.sumoNpcDraws || 0,
        best: sumoCounters.sumoBestStreak || 0,
        fees: sumoCounters.sumoFeesPaid || 0,
        rewards: sumoCounters.sumoRewardsEarned || 0
      });
      grid.appendChild(sumoLine);
    }
    // わかり手タイプ分析（カウンタ内訳の偏りから）
    const achForType = (this._achievements
      && this._achievementsPubkey === this._equipmentPubkey) ? this._achievements : null;
    const wakariType = computeWakariType(
      mergeCounters(this._equipment.counters, achForType ? achForType.counters : null),
      (this._equipment.owned || []).length
    );
    const typeBox = document.createElement('div');
    typeBox.className = 'urouro-wakari-type';
    const typeTitle = document.createElement('div');
    typeTitle.className = 'urouro-wakari-type-title';
    typeTitle.textContent = tr('urouro.wakariType', {
      type: tr(`urouro.wakariType.${wakariType.type}`)
    });
    typeBox.appendChild(typeTitle);
    const typeComment = document.createElement('div');
    typeComment.className = 'urouro-wakari-type-comment';
    typeComment.textContent = tr(`urouro.wakariType.${wakariType.type}.comment`);
    typeBox.appendChild(typeComment);
    for (const key of WAKARI_TYPE_KEYS) {
      const row = document.createElement('div');
      row.className = 'urouro-wakari-part';
      const label = document.createElement('span');
      label.className = 'urouro-wakari-part-label';
      label.textContent = tr(`urouro.wakariPart.${key}`);
      const barWrap = document.createElement('span');
      barWrap.className = 'urouro-wakari-part-bar';
      const bar = document.createElement('span');
      bar.className = 'urouro-wakari-part-fill';
      bar.style.width = `${Math.round((wakariType.shares[key] || 0) * 100)}%`;
      barWrap.appendChild(bar);
      row.appendChild(label);
      row.appendChild(barWrap);
      typeBox.appendChild(row);
    }
    grid.appendChild(typeBox);
    // うろうろ関連バッジの棚（kind:8 授与のうち d が urouro- で始まるものと family バッジ）
    const badgeData = this._urouroBadges;
    if (badgeData && badgeData.pubkey === this._equipmentPubkey && badgeData.badges.length > 0) {
      const bHead = document.createElement('div');
      bHead.className = 'urouro-ach-head';
      bHead.textContent = tr('urouro.ach.badges');
      grid.appendChild(bHead);
      const shelf = document.createElement('div');
      shelf.className = 'urouro-badge-shelf';
      for (const badge of badgeData.badges) {
        const cell = document.createElement('div');
        cell.className = 'urouro-badge-cell';
        const safeBadgeImg = badge.image ? sanitizeUrlCandidate(badge.image) : '';
        if (safeBadgeImg) {
          const img = document.createElement('img');
          img.className = 'urouro-badge-img';
          img.src = safeBadgeImg;
          img.alt = badge.name || badge.d;
          img.loading = 'lazy';
          img.referrerPolicy = 'no-referrer';
          cell.appendChild(img);
        }
        const label = document.createElement('div');
        label.className = 'urouro-badge-name';
        label.textContent = badge.name || badge.d;
        cell.appendChild(label);
        // 30008 未追加のうろうろバッジは棚から追加できる
        if (badge.accepted === false && badge.ref) {
          const add = document.createElement('button');
          add.type = 'button';
          add.className = 'urouro-badge-add';
          add.textContent = tr('urouro.items.badgeAccept');
          add.addEventListener('click', () => this._acceptBadge({
            ref: badge.ref,
            issuer: UROURO_BADGE_ISSUER_PUBKEY,
            d: badge.d,
            awardId: badge.awardId
          }));
          cell.appendChild(add);
        }
        shelf.appendChild(cell);
      }
      grid.appendChild(shelf);
    } else {
      this._fetchUrouroBadges();
    }
    const head = document.createElement('div');
    head.className = 'urouro-ach-head';
    head.textContent = tr('urouro.ach.ranking');
    grid.appendChild(head);
    if (ranking.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'urouro-ach-empty';
      empty.textContent = tr('urouro.ach.rankingEmpty');
      grid.appendChild(empty);
    }
    ranking.forEach(([pk, count], i) => {
      const row = document.createElement('div');
      row.className = 'urouro-ach-row';
      const medal = ['🥇', '🥈', '🥉'][i] || '';
      const name = document.createElement('span');
      name.className = 'urouro-ach-name';
      name.textContent = `${medal} ${this._resolveProfile(pk).name.replace(/^📛 /, '')}`;
      const times = document.createElement('span');
      times.className = 'urouro-ach-times';
      times.textContent = tr('urouro.ach.times', { count });
      row.appendChild(name);
      row.appendChild(times);
      grid.appendChild(row);
    });
    if (achPage === 0) return;
    // 実績一覧（隠し・段階公開の未公開分は出ない）
    for (const def of sortedDefs) {
      const done = !!ach.unlocked[def.id];
      if (!this._achievementVisible(def, ach)) continue;
      const row = document.createElement('div');
      row.className = `urouro-ach-row${done ? ' is-done' : ' is-locked'}${def.local ? ' is-local' : ''}`;
      const check = document.createElement('span');
      check.className = 'urouro-ach-check';
      check.textContent = done ? '✅' : '⬜';
      const texts = document.createElement('span');
      texts.className = 'urouro-ach-texts';
      const title = document.createElement('span');
      title.className = 'urouro-ach-title';
      title.textContent = def.hidden && done && tr(`urouro.ach.${def.id}.name`) !== `urouro.ach.${def.id}.name`
        ? tr(`urouro.ach.${def.id}.name`) : tr(`urouro.ach.${def.id}`);
      texts.appendChild(title);
      if (!def.hidden || done) {
        const desc = document.createElement('span');
        desc.className = 'urouro-ach-desc';
        // 条件秘密の実績はレベルでヒントが段階的に開く
        const secret = ['drop-boost', 'rain-shelter', 'dance-circle'].includes(def.id);
        if (secret && (done || wakari.level >= 7)) {
          desc.textContent = tr(`urouro.ach.${def.id}.hint2`);
        } else if (secret && wakari.level >= 4) {
          desc.textContent = tr(`urouro.ach.${def.id}.hint1`);
        } else {
          desc.textContent = tr(`urouro.ach.${def.id}.desc`);
        }
        texts.appendChild(desc);
      }
      row.appendChild(check);
      row.appendChild(texts);
      this.itemBoxGrid.appendChild(row);
    }
  }

  // 読み取りリレー先頭3つへ短時間だけ購読して集める。eoseCount は EOSE まで届いたリレー数
  // （0 のまま終わった場合は「照会が成立していない」として扱える）。
  _subscribeBadgeQuery(filter) {
    const state = this.state || getAppState();
    const readRelays = state ? (getReadRelays(state.relays) || []).slice(0, 3) : [];
    return new Promise((resolve) => {
      const events = [];
      let eoseCount = 0;
      if (!state || !state.pool || typeof state.pool.subscribeMany !== 'function' || readRelays.length === 0) {
        resolve({ events, eoseCount });
        return;
      }
      const subs = [];
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        for (const sub of subs) {
          try { if (sub && typeof sub.close === 'function') sub.close(); } catch (_e) { }
        }
        resolve({ events, eoseCount });
      };
      const timer = setTimeout(finish, 4000);
      const settledRelays = new Set();
      const markSettled = (relay, eose) => {
        if (settledRelays.has(relay)) return;
        settledRelays.add(relay);
        if (eose) eoseCount += 1;
        if (settledRelays.size >= readRelays.length) finish();
      };
      for (const relay of readRelays) {
        try {
          subs.push(state.pool.subscribeMany([relay], [filter], {
            onevent: (ev) => { if (ev) events.push(ev); },
            oneose: () => { markSettled(relay, true); }
          }));
        } catch (_e) {
          markSettled(relay, false);
        }
      }
      if (subs.length === 0) finish();
    });
  }

  // 自分の kind:30008 をその場で引き直す。発行前の土台確認用。
  // 返り値 { event, eoseCount }: event が無く eoseCount も 0 なら照会自体が不成立。
  async _fetchProfileBadgesEvent(pk) {
    const { events, eoseCount } = await this._subscribeBadgeQuery({
      kinds: [30008],
      authors: [pk],
      '#d': ['profile_badges'],
      limit: 2
    });
    let event = null;
    for (const ev of events) {
      if (!event || (ev.created_at || 0) > (event.created_at || 0)) event = ev;
    }
    return { event, eoseCount };
  }

  // 自分宛ての kind:8 から、うろうろ関連バッジ（d が urouro- 始まり）だけ拾う。
  // 定義（kind:30009）の名前と画像を引いて実績欄の棚に並べる。10分キャッシュ。
  _fetchUrouroBadges() {
    const pk = this._equipmentPubkey;
    if (!pk || this._urouroBadgesInFlight) return;
    if (this._urouroBadges && this._urouroBadges.pubkey === pk
      && Date.now() - this._urouroBadges.fetchedAt < 10 * 60 * 1000) return;
    const state = this.state || getAppState();
    if (!state || !state.pool || typeof state.pool.subscribeMany !== 'function') return;
    const readRelays = (getReadRelays(state.relays) || []).slice(0, 3);
    if (readRelays.length === 0) return;
    this._urouroBadgesInFlight = true;
    const query = async (filter) => (await this._subscribeBadgeQuery(filter)).events;
    (async () => {
      try {
        // 装備できるのは kind:30008（プロフィールバッジ）に載せたものだけ。
        // 授与（kind:8）されただけのものは「追加する」候補として別に持つ。
        const profileBadgeEvents = await query({
          kinds: [30008],
          authors: [pk],
          '#d': ['profile_badges'],
          limit: 2
        });
        let profileBadges = null;
        for (const ev of profileBadgeEvents) {
          if (!profileBadges || (ev.created_at || 0) > (profileBadges.created_at || 0)) profileBadges = ev;
        }
        // 30008 のタグは a（定義）→ e（授与）の組で並ぶ
        const listed = []; // { ref, issuer, d, awardId }
        if (profileBadges) {
          const tags = profileBadges.tags || [];
          for (let i = 0; i < tags.length; i++) {
            if (tags[i][0] !== 'a' || !tags[i][1]) continue;
            const parts = String(tags[i][1]).split(':');
            if (parts.length < 3 || parts[0] !== '30009') continue;
            const issuer = parts[1].toLowerCase();
            const d = parts.slice(2).join(':');
            const ref = makeBadgeHandRef(issuer, d);
            if (!ref) continue;
            const awardId = tags[i + 1] && tags[i + 1][0] === 'e' ? String(tags[i + 1][1] || '') : '';
            listed.push({ ref, issuer, d, awardId });
          }
        }
        // 授与イベントで裏取りする（発行者一致＋自分宛て）
        const awardIds = [...new Set(listed.map(x => x.awardId).filter(id => /^[0-9a-f]{64}$/.test(id)))];
        const verifiedAwards = new Map(); // awardId -> ev
        if (awardIds.length > 0) {
          const awardEvents = await query({ kinds: [8], ids: awardIds, limit: awardIds.length });
          for (const ev of awardEvents) {
            const issuer = String(ev && ev.pubkey || '').toLowerCase();
            const toMe = (ev.tags || []).some(t => t[0] === 'p' && String(t[1] || '').toLowerCase() === pk);
            if (toMe) verifiedAwards.set(String(ev.id || '').toLowerCase(), { ev, issuer });
          }
        }
        const accepted = listed.filter(x => {
          const v = verifiedAwards.get(x.awardId.toLowerCase());
          return v && v.issuer === x.issuer && awardReferencesBadge(v.ev, x.issuer, x.d);
        });
        // 授与されたが 30008 に未追加のもの（追加ボタンの候補）
        const awards = await query({
          kinds: [8],
          '#p': [pk],
          limit: 100
        });
        const acceptedRefs = new Set(accepted.map(x => x.ref));
        const unaccepted = [];
        const seenUnaccepted = new Set();
        for (const ev of awards) {
          const issuer = String(ev && ev.pubkey || '').toLowerCase();
          if (!/^[0-9a-f]{64}$/.test(issuer)) continue;
          for (const tag of ev.tags || []) {
            if (tag[0] !== 'a' || !tag[1]) continue;
            const parts = String(tag[1]).split(':');
            if (parts.length < 3 || parts[0] !== '30009') continue;
            if (parts[1].toLowerCase() !== issuer) continue;
            const d = parts.slice(2).join(':');
            const ref = makeBadgeHandRef(issuer, d);
            if (!ref || acceptedRefs.has(ref) || seenUnaccepted.has(ref)) continue;
            seenUnaccepted.add(ref);
            unaccepted.push({ ref, issuer, d, awardId: String(ev.id || '') });
          }
        }
        // 定義（名前・画像）をまとめて解決する
        const wanted = new Map();
        for (const x of [...accepted, ...unaccepted]) wanted.set(x.ref, x);
        const defByRef = new Map();
        if (wanted.size > 0) {
          const defs = await query({
            kinds: [30009],
            authors: [...new Set([...wanted.values()].map(w => w.issuer))],
            '#d': [...new Set([...wanted.values()].map(w => w.d))],
            limit: wanted.size * 2
          });
          for (const ev of defs) {
            const issuer = String(ev && ev.pubkey || '').toLowerCase();
            const dTag = (ev.tags || []).find(t => t[0] === 'd');
            if (!dTag) continue;
            const ref = makeBadgeHandRef(issuer, dTag[1]);
            if (!ref || !wanted.has(ref)) continue;
            const prev = defByRef.get(ref);
            if (!prev || (ev.created_at || 0) > (prev.created_at || 0)) defByRef.set(ref, ev);
          }
        }
        const withDef = (x) => {
          const ev = defByRef.get(x.ref);
          const tagVal = (name) => {
            const t = ev ? (ev.tags || []).find(t2 => t2[0] === name) : null;
            return t && t[1] ? String(t[1]) : '';
          };
          return { ...x, name: tagVal('name') || x.d, image: tagVal('thumb') || tagVal('image') };
        };
        const handBadges = accepted.map(withDef);
        this._handBadges = {
          pubkey: pk,
          badges: handBadges,
          unaccepted: unaccepted.map(withDef),
          profileBadgesEvent: profileBadges,
          fetchedAt: Date.now()
        };
        // 自分のバッジ画像は解決キャッシュへ先に入れておく
        if (!this._badgeImageCache) this._badgeImageCache = new Map();
        for (const b of handBadges) {
          if (b.image) this._badgeImageCache.set(b.ref, { url: sanitizeUrlCandidate(b.image), fetchedAt: Date.now() });
        }
        // 棚は従来どおり、うろうろ発行の授与バッジ（30008 追加の有無を問わない）。
        // 未追加のものは棚から追加できるよう ref と授与IDも持たせる
        const shelfRefs = new Map();
        for (const b of handBadges) {
          if (b.issuer === UROURO_BADGE_ISSUER_PUBKEY && (b.d.startsWith('urouro-') || b.d === 'nokakoi-user')) {
            shelfRefs.set(b.ref, { d: b.d, name: b.name, image: b.image, ref: b.ref, awardId: b.awardId, accepted: true });
          }
        }
        for (const b of this._handBadges.unaccepted) {
          if (b.issuer === UROURO_BADGE_ISSUER_PUBKEY && (b.d.startsWith('urouro-') || b.d === 'nokakoi-user') && !shelfRefs.has(b.ref)) {
            shelfRefs.set(b.ref, { d: b.d, name: b.name, image: b.image, ref: b.ref, awardId: b.awardId, accepted: false });
          }
        }
        this._urouroBadges = { pubkey: pk, badges: [...shelfRefs.values()], fetchedAt: Date.now() };
        if (this.itemBoxEl && !this.itemBoxEl.hidden && pk === this._equipmentPubkey) {
          this._renderItemBox();
        }
        if (this.renderer) this.renderer.refreshBadgeHands();
      } catch (_e) { } finally {
        this._urouroBadgesInFlight = false;
      }
    })();
  }

  /**
   * バッジ参照から画像URLを解決する（描画側から同期で呼ばれる）。
   * 未解決なら定義の取得を裏で始め、その間は null（描画側は🏅で代用）。
   */
  _resolveBadgeImage(ref) {
    if (!this._badgeImageCache) this._badgeImageCache = new Map();
    if (!this._badgeImageInFlight) this._badgeImageInFlight = new Set();
    const hit = this._badgeImageCache.get(ref);
    if (hit) return hit.url || null;
    const parsed = parseBadgeHandRef(ref);
    if (!parsed || this._badgeImageInFlight.has(ref)) return null;
    const state = this.state || getAppState();
    if (!state || !state.pool || typeof state.pool.subscribeMany !== 'function') return null;
    const readRelays = (getReadRelays(state.relays) || []).slice(0, 3);
    if (readRelays.length === 0) return null;
    this._badgeImageInFlight.add(ref);
    const events = [];
    const subs = [];
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      for (const sub of subs) {
        try { if (sub && typeof sub.close === 'function') sub.close(); } catch (_e) { }
      }
      this._badgeImageInFlight.delete(ref);
      let best = null;
      for (const ev of events) {
        if (!best || (ev.created_at || 0) > (best.created_at || 0)) best = ev;
      }
      const tagVal = (name) => {
        const t = best ? (best.tags || []).find(x => x[0] === name) : null;
        return t && t[1] ? String(t[1]) : '';
      };
      const url = sanitizeUrlCandidate(tagVal('thumb') || tagVal('image'));
      this._badgeImageCache.set(ref, { url, fetchedAt: Date.now() });
      if (this.renderer) this.renderer.refreshBadgeHands();
    };
    const timer = setTimeout(finish, 4000);
    const settledRelays = new Set();
    for (const relay of readRelays) {
      try {
        subs.push(state.pool.subscribeMany([relay], [{
          kinds: [30009],
          authors: [parsed.issuer],
          '#d': [parsed.d],
          limit: 2
        }], {
          onevent: (ev) => { if (ev) events.push(ev); },
          oneose: () => {
            settledRelays.add(relay);
            if (settledRelays.size >= readRelays.length) finish();
          }
        }));
      } catch (_e) {
        settledRelays.add(relay);
        if (settledRelays.size >= readRelays.length) finish();
      }
    }
    if (subs.length === 0) finish();
    return null;
  }

  /** バッジを手に持つ／外す（アイテムボックスから） */
  _equipBadgeFromBox(ref) {
    const medalStyle = ref === BADGE_MEDAL_HAND;
    if (!medalStyle && !isBadgeHandRef(ref)) return;
    const held = this._handBadges && this._handBadges.pubkey === this._equipmentPubkey
      ? this._handBadges.badges
      : [];
    // メダル風はバッジを持っていなくても選べる
    if (medalStyle ? false : !held.some(b => b.ref === ref)) return;
    if (this._equipment.equipped.hand === ref) {
      const next = { ...this._equipment.equipped };
      delete next.hand;
      this._equipment.equipped = next;
    } else {
      this._equipment.equipped = { ...this._equipment.equipped, hand: ref };
      // メダル風はバッジ無しでも選べるので実績には数えない
      if (!medalStyle) this._markTutorialCounter('badgeEquips');
    }
    this._equipment.updatedAt = Date.now();
    this._saveOwnEquipment();
    this._applyOwnEquipment();
    this._scheduleEquipmentPublish();
    // バッジ手持ちの付け替えも装備変更として数える（拾ったときの自動装備は含めない）
    this._bumpCounter('equipChanges');
    this._sendEquipAction();
    this._renderItemBox();
    this._syncUiAfterStep();
  }

  // 発行直前に kind:30008 を引き直して土台にする。既存の 30008 が見えない回は
  // 発行しない（古い・空の土台で上書きして他のバッジを消す事故を防ぐ）。
  // 返り値: 土台イベント（無ければ null）。照会不成立・既存が見えない場合は undefined。
  async _profileBadgesBaseForPublish(pk) {
    const known = this._handBadges && this._handBadges.pubkey === pk
      ? this._handBadges.profileBadgesEvent
      : null;
    const fresh = await this._fetchProfileBadgesEvent(pk);
    if (!fresh.event) {
      if (known) return undefined;
      if (fresh.eoseCount === 0) return undefined;
      return null;
    }
    if (!known) return fresh.event;
    return (fresh.event.created_at || 0) >= (known.created_at || 0) ? fresh.event : known;
  }

  _refreshBadgesAfterPublish() {
    if (this._urouroBadges) this._urouroBadges.fetchedAt = 0;
    this._fetchUrouroBadges();
  }

  /** 授与されたバッジを kind:30008（プロフィールバッジ）へ追加する */
  async _acceptBadge(badge) {
    const state = this.state || getAppState();
    const pk = this._equipmentPubkey;
    if (!state || !pk || this._isReadOnly() || getCurrentPubkey(state) !== pk) return;
    if (!badge || !isBadgeHandRef(badge.ref) || !/^[0-9a-f]{64}$/.test(String(badge.awardId || ''))) return;
    if (this._badgePublishInFlight) return;
    this._badgePublishInFlight = true;
    try {
      const base = await this._profileBadgesBaseForPublish(pk);
      if (base === undefined) {
        // 土台が確認できない回は発行しない。表示だけ最新へ寄せる
        this._refreshBadgesAfterPublish();
        return;
      }
      const tags = addProfileBadgeTags(base ? base.tags : null, badge);
      if (!tags) {
        // 既に載っている。発行せず表示だけ追いつかせる
        this._refreshBadgesAfterPublish();
        return;
      }
      await publishReplaceableEvent(state, {
        kind: 30008,
        created_at: Math.floor(Date.now() / 1000),
        tags,
        content: base ? String(base.content || '') : '',
        pubkey: pk
      });
      this._refreshBadgesAfterPublish();
    } catch (_e) {
      return;
    } finally {
      this._badgePublishInFlight = false;
    }
  }

  /** バッジを kind:30008 から外す（授与自体は残る。手に持っていたら一緒に外す） */
  async _removeBadge(badge) {
    const state = this.state || getAppState();
    const pk = this._equipmentPubkey;
    if (!state || !pk || this._isReadOnly() || getCurrentPubkey(state) !== pk) return;
    if (!badge || !isBadgeHandRef(badge.ref)) return;
    if (this._badgePublishInFlight) return;
    this._badgePublishInFlight = true;
    try {
      const base = await this._profileBadgesBaseForPublish(pk);
      if (base === undefined || !base) {
        this._refreshBadgesAfterPublish();
        return;
      }
      const tags = removeProfileBadgeTags(base.tags, badge);
      if (tags) {
        await publishReplaceableEvent(state, {
          kind: 30008,
          created_at: Math.floor(Date.now() / 1000),
          tags,
          content: String(base.content || ''),
          pubkey: pk
        });
      }
    } catch (_e) {
      return;
    } finally {
      this._badgePublishInFlight = false;
    }
    if (this._equipment.equipped.hand === badge.ref) {
      const next = { ...this._equipment.equipped };
      delete next.hand;
      this._equipment.equipped = next;
      this._equipment.updatedAt = Date.now();
      this._saveOwnEquipment();
      this._applyOwnEquipment();
      this._scheduleEquipmentPublish();
      this._sendEquipAction();
    }
    this._refreshBadgesAfterPublish();
    this._renderItemBox();
    this._syncUiAfterStep();
  }

  /** バッジの並び順を kind:30008 の中で前後へ1つ動かす（発行ガードは追加・削除と同じ） */
  async _moveBadge(badge, direction) {
    const state = this.state || getAppState();
    const pk = this._equipmentPubkey;
    if (!state || !pk || this._isReadOnly() || getCurrentPubkey(state) !== pk) return;
    if (!badge || !isBadgeHandRef(badge.ref)) return;
    if (this._badgePublishInFlight) return;
    const visible = this._handBadges && this._handBadges.pubkey === pk
      ? this._handBadges.badges
      : [];
    this._badgePublishInFlight = true;
    try {
      const base = await this._profileBadgesBaseForPublish(pk);
      if (base === undefined || !base) {
        this._refreshBadgesAfterPublish();
        return;
      }
      const tags = moveProfileBadgeTags(base.tags, badge, direction, visible);
      if (tags) {
        await publishReplaceableEvent(state, {
          kind: 30008,
          created_at: Math.floor(Date.now() / 1000),
          tags,
          content: String(base.content || ''),
          pubkey: pk
        });
      }
    } catch (_e) {
      return;
    } finally {
      this._badgePublishInFlight = false;
    }
    this._refreshBadgesAfterPublish();
    this._renderItemBox();
    this._syncUiAfterStep();
  }

  _equipFromBox(itemId) {
    const item = getUrouroItem(itemId);
    if (!item || !this._equipment.owned.includes(item.id)) return;
    if (this._equipment.equipped[item.slot] === item.id) {
      const next = { ...this._equipment.equipped };
      delete next[item.slot];
      this._equipment.equipped = next;
    } else {
      this._equipment.equipped = { ...this._equipment.equipped, [item.slot]: item.id };
    }
    this._equipment.updatedAt = Date.now();
    this._saveOwnEquipment();
    this._applyOwnEquipment();
    this._scheduleEquipmentPublish();
    this._bumpCounter('equipChanges');
    this._sendEquipAction();
    this._renderItemBox();
    this._syncUiAfterStep();
  }

  // 付け替えをエフェメラルで周りへ伝える（キラキラ＋即時反映）
  _sendEquipAction() {
    const equipped = this._equipment.equipped || {};
    const tags = ['head', 'hand', 'companion']
      .map(slot => [slot, equipped[slot] || '']);
    tags.push(['face', sanitizeFaceFrame(this._equipment.faceFrame).current]);
    this._performAction('equip', tags);
  }

  // 余白クリック・Esc でのキャンセル処理。
  // Z位置の高い表に見えているものから 1 種ずつ閉じ、閉じたら true を返す。
  // （履歴オーバーレイ余白クリック時は includeHistory: false で履歴自身を除外する）
  _cancelPlazaTransientUi({ includeHistory = false } = {}) {
    if (this.actionMenu && !this.actionMenu.hidden) {
      this._closeActionMenu();
      return true;
    }
    if (this.gameMenu && !this.gameMenu.hidden) {
      this._closeGameMenu();
      return true;
    }
    if (this._highfiveTargeting) {
      this._setHighfiveTargeting(false);
      return true;
    }
    if (this.itemBoxEl && !this.itemBoxEl.hidden) {
      this._toggleItemBox(false);
      return true;
    }
    if (this.notifPanelEl && !this.notifPanelEl.hidden) {
      this._toggleNotifPanel(false);
      return true;
    }
    if (this.seasonalGuideEl && !this.seasonalGuideEl.hidden) {
      this.seasonalGuideEl.hidden = true;
      return true;
    }
    if (this.jukeboxPanelEl && !this.jukeboxPanelEl.hidden) {
      this.jukeboxPanelEl.hidden = true;
      return true;
    }
    if (this.signPanelEl && !this.signPanelEl.hidden) {
      this.signPanelEl.hidden = true;
      return true;
    }
    if (this.speechPanelEl && !this.speechPanelEl.hidden) {
      this._toggleSpeechPanel(false);
      return true;
    }
    // うろずもう（z4）はパネル類（z5）より下、履歴（z3）より上の層なので
    // パネル類の次に閉じる（自分の試合中は隠すだけで不戦敗にはしない）
    if (this.sumoPanelEl && !this.sumoPanelEl.hidden) {
      this._closeSumoPanel();
      return true;
    }
    if (includeHistory && this.historyPanelEl && !this.historyPanelEl.hidden) {
      this._toggleHistoryPanel(false);
      return true;
    }
    return false;
  }

  _setHighfiveTargeting(on) {
    this._highfiveTargeting = !!on;
    if (this.highfiveBtn) this.highfiveBtn.classList.toggle('is-active', this._highfiveTargeting);
    if (this.stageEl) {
      this.stageEl.classList.toggle('is-highfive-targeting', this._highfiveTargeting);
    }
    if (this.highfiveRangeEl && !this._highfiveTargeting) {
      this.highfiveRangeEl.hidden = true;
    }
  }

  // ハイタッチ範囲（体型＋ステージ短辺の画面比率連動）
  _highfiveRangeFor(self) {
    if (!self || !this.engine) return 0;
    const shortSide = Math.min(this.engine.width, this.engine.height);
    return getHighfiveRange(getAvatarBodyWidth(self), shortSide);
  }

  // ハイタッチ対象選択中だけアバタータップを横取りする
  _onAvatarTap(pk) {
    // コインイベント中はアバタータップを消費して無視する。
    // 収集タップが他人のアバターに当たってプロフィール／イベント詳細が
    // 開き、広場が覆われて収集が止まるのを防ぐ（移動は地面タップで）
    if (this._isCoinEventActive()) return true;
    if (!this._highfiveTargeting) return false;
    // 選べるのは自分の近くの人だけ（移動手段として使われすぎないように）
    const self = this.engine && this._equipmentPubkey
      ? this.engine.avatars.get(this._equipmentPubkey) : null;
    const target = this.engine ? this.engine.avatars.get(pk) : null;
    if (self && target
      && Math.hypot(self.x - target.x, self.y - target.y) > this._highfiveRangeFor(self)) {
      return true;
    }
    this._setHighfiveTargeting(false);
    if (pk && pk !== this._equipmentPubkey) {
      this._performAction('highfive', [['p', pk]]);
    }
    return true;
  }

  // --- ジュークボックス ---
  // naddr を貼ると sfx-song が広場に流れる。自分で流した曲は kind:20777
  // 'jukebox' で周りへ伝え、受け取った側は設定（既定: みんなの曲も流す）で
  // 自動再生する。off でも自分で明示的に流した曲は鳴る（本人の意図を優先）。
  // 履歴・保存リストは端末ローカルのみ。

  _ensureJukeboxState() {
    if (this._jukeboxState) return this._jukeboxState;
    const sanitizeList = (list, withMeta) => {
      const out = [];
      const seen = new Set();
      for (const item of Array.isArray(list) ? list : []) {
        if (!item || typeof item.naddr !== 'string') continue;
        if (item.naddr.length > 512 || !/^naddr1[0-9a-z]+$/.test(item.naddr)) continue;
        if (!withMeta) {
          const key = this._jukeboxKey(item.naddr);
          if (seen.has(key)) continue;
          seen.add(key);
        }
        const entry = {
          naddr: item.naddr,
          title: typeof item.title === 'string' ? item.title.slice(0, 64) : ''
        };
        if (withMeta) {
          entry.at = typeof item.at === 'number' ? item.at : 0;
          entry.by = typeof item.by === 'string' ? item.by.slice(0, 64) : '';
        }
        out.push(entry);
        if (out.length >= 30) break;
      }
      return out;
    };
    let parsed = null;
    try {
      parsed = JSON.parse(localStorage.getItem('urouro-jukebox') || 'null');
    } catch (_e) { }
    const legacyOff = !!(parsed && parsed.mode === 'off');
    const mode = parsed && ['others', 'own'].includes(parsed.mode) ? parsed.mode : 'others';
    const rawVol = legacyOff
      ? 0
      : (parsed && typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
        ? parsed.volume
        : JUKEBOX_DEFAULT_VOLUME);
    const volume = Math.round(Math.min(1, Math.max(0, rawVol)) * 20) / 20;
    this._jukeboxState = {
      mode,
      volume,
      history: sanitizeList(parsed && parsed.history, true),
      saved: sanitizeList(parsed && parsed.saved, false)
    };
    return this._jukeboxState;
  }

  _saveJukeboxState() {
    try {
      localStorage.setItem('urouro-jukebox', JSON.stringify(this._ensureJukeboxState()));
    } catch (_e) { }
  }

  _jukeboxKey(naddr) {
    const parsed = this._parseJukeboxNaddr(naddr);
    return parsed ? `${parsed.pubkey}:${parsed.identifier}` : String(naddr || '');
  }

  _parseJukeboxNaddr(input) {
    let text = String(input || '').trim();
    if (text.startsWith('nostr:')) text = text.slice('nostr:'.length).trim();
    if (text.length > 512 || !/^naddr1[0-9a-z]+$/.test(text)) return null;
    try {
      const decoded = getNip19().decode(text);
      if (!decoded || decoded.type !== 'naddr' || !decoded.data) return null;
      const { pubkey, identifier, kind } = decoded.data;
      if (Number(kind) !== 30078 || !pubkey || !identifier) return null;
      return { naddr: text, pubkey: String(pubkey).toLowerCase(), identifier: String(identifier) };
    } catch (_e) {
      return null;
    }
  }

  // 曲イベントを読み取りリレー先頭3つから取得する（常時購読は張らない）
  _fetchJukeboxSong(parsed) {
    const state = this.state || getAppState();
    if (!state || !state.pool || typeof state.pool.subscribeMany !== 'function') {
      return Promise.resolve(null);
    }
    const readRelays = (getReadRelays(state.relays) || []).slice(0, 3);
    if (readRelays.length === 0) return Promise.resolve(null);
    return new Promise((resolve) => {
      const events = [];
      const subs = [];
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        for (const sub of subs) {
          try { if (sub && typeof sub.close === 'function') sub.close(); } catch (_e) { }
        }
        events.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
        for (const ev of events) {
          const info = getSfxSongEventInfo(ev);
          if (info && info.song) {
            // フォーク曲はチェーンを解決して重ねた曲で流す
            resolveSfxSongFork(ev, fetchSfxSongEventById).then((fork) => {
              if (fork && fork.song) resolve({ title: info.title, song: fork.song });
              else resolve({ title: info.title, song: info.song });
            }).catch(() => resolve({ title: info.title, song: info.song }));
            return;
          }
        }
        resolve(null);
      };
      const timer = setTimeout(finish, 4000);
      const filter = {
        kinds: [30078],
        authors: [parsed.pubkey],
        '#d': [parsed.identifier],
        limit: 2
      };
      const settledRelays = new Set();
      const markSettled = (relay) => {
        if (settledRelays.has(relay)) return;
        settledRelays.add(relay);
        if (settledRelays.size >= readRelays.length) finish();
      };
      for (const relay of readRelays) {
        try {
          subs.push(state.pool.subscribeMany([relay], [filter], {
            onevent: (ev) => { if (ev) events.push(ev); },
            oneose: () => { markSettled(relay); }
          }));
        } catch (_e) {
          markSettled(relay);
        }
      }
      if (subs.length === 0) finish();
    });
  }

  _jukeboxHas(naddr) {
    if (this._jukeboxCurrent && this._jukeboxKey(this._jukeboxCurrent.naddr) === this._jukeboxKey(naddr)) return true;
    return this._jukeboxQueue.some(entry => this._jukeboxKey(entry.naddr) === this._jukeboxKey(naddr));
  }

  _enqueueJukebox(entry) {
    if (!entry || this._jukeboxHas(entry.naddr)) return false;
    if (this._jukeboxCurrent && this._jukeboxQueue.length >= 3) return false;
    this._jukeboxQueue.push(entry);
    if (this._sumoBgmOn) {
      // うろずもうBGM中は溜めるだけ（閉じたら流れる）
    } else if (this._jukeboxCurrent) {
      // 次が入ったら30秒後に譲る（ループ・長尺曲の1周待ちを避ける）
      this._scheduleJukeboxAdvance();
    } else {
      this._startNextJukebox();
    }
    this._syncJukeboxUi();
    return true;
  }

  _scheduleJukeboxAdvance() {
    if (this._sumoBgmOn) return;
    if (this._jukeboxAdvanceTimer || !this._jukeboxCurrent || this._jukeboxQueue.length === 0) return;
    this._jukeboxAdvanceTimer = setTimeout(() => {
      this._jukeboxAdvanceTimer = null;
      if (!this._jukeboxCurrent || this._jukeboxQueue.length === 0) return;
      fadeOutSfxSongPlayback(2000);
      this._jukeboxFadeTimer = setTimeout(() => {
        this._jukeboxFadeTimer = null;
        this._jukeboxCurrent = null;
        this._startNextJukebox();
      }, 2000);
    }, 30_000);
  }

  _startNextJukebox() {
    if (this._sumoBgmOn) return;
    if (this._jukeboxCurrent) return;
    if (this._jukeboxAdvanceTimer) clearTimeout(this._jukeboxAdvanceTimer);
    if (this._jukeboxFadeTimer) clearTimeout(this._jukeboxFadeTimer);
    this._jukeboxAdvanceTimer = null;
    this._jukeboxFadeTimer = null;
    const entry = this._jukeboxQueue.shift();
    if (!entry) {
      this._syncJukeboxUi();
      return;
    }
    this._jukeboxCurrent = entry;
    const state = this._ensureJukeboxState();
    // 履歴は「同じ曲＋同じ共有者」だけまとめる（違う人が流したら別行＝人気曲が分かる）
    state.history = [
      { naddr: entry.naddr, title: entry.title, at: Date.now(), by: entry.by || '' },
      ...state.history.filter(item => !(
        this._jukeboxKey(item.naddr) === this._jukeboxKey(entry.naddr)
        && (item.by || '') === (entry.by || '')
      ))
    ].slice(0, 30);
    this._saveJukeboxState();
    const started = this.jukeboxPlayBtnEl
      ? startSfxSongPlayback(entry.song, this.jukeboxPlayBtnEl, {
        volume: state.volume,
        onEnded: () => {
          if (this._jukeboxCurrent !== entry) return;
          this._jukeboxCurrent = null;
          this._startNextJukebox();
        }
      })
      : false;
    if (!started) {
      this._jukeboxCurrent = null;
      this._syncJukeboxUi();
      return;
    }
    if (this._jukeboxQueue.length > 0) this._scheduleJukeboxAdvance();
    this._syncJukeboxUi();
  }

  // 停止ボタンは再生中もキューも全部止める（分かりやすさ優先）
  // この曲だけ飛ばして次へ（キューは残す）
  _skipJukebox() {
    if (this._jukeboxAdvanceTimer) clearTimeout(this._jukeboxAdvanceTimer);
    if (this._jukeboxFadeTimer) clearTimeout(this._jukeboxFadeTimer);
    this._jukeboxAdvanceTimer = null;
    this._jukeboxFadeTimer = null;
    this._jukeboxCurrent = null;
    if (this._sumoBgmOn) {
      // BGMは止めず、一時停止中の曲だけ飛ばす（次は閉じてから）
      this._jukeboxSuspendedBySumo = null;
      this._syncJukeboxUi();
      return;
    }
    stopSfxSongPlayback();
    this._startNextJukebox();
  }

  _stopJukebox() {
    if (this._jukeboxAdvanceTimer) clearTimeout(this._jukeboxAdvanceTimer);
    if (this._jukeboxFadeTimer) clearTimeout(this._jukeboxFadeTimer);
    this._jukeboxAdvanceTimer = null;
    this._jukeboxFadeTimer = null;
    this._jukeboxQueue = [];
    this._jukeboxSuspendedBySumo = null;
    if (this._jukeboxCurrent) {
      this._jukeboxCurrent = null;
      // BGM中はジュークボックスの曲は鳴っていないので、BGMを止めない
      if (!this._sumoBgmOn) stopSfxSongPlayback();
    }
    this._syncJukeboxUi();
  }

  async _playOwnJukebox(input) {
    const parsed = this._parseJukeboxNaddr(input);
    if (!parsed) {
      this._jukeboxError = tr('urouro.jukebox.error.invalid');
      this._renderJukeboxPanel();
      return;
    }
    if (!isFamicomSfxEnabled()) {
      this._jukeboxError = tr('urouro.jukebox.error.sfxOff');
      this._renderJukeboxPanel();
      return;
    }
    if (this._jukeboxLoadingNaddr === parsed.naddr) return;
    this._jukeboxLoadingNaddr = parsed.naddr;
    this._jukeboxError = '';
    this._syncJukeboxUi();
    const found = await this._fetchJukeboxSong(parsed);
    if (this._jukeboxLoadingNaddr === parsed.naddr) this._jukeboxLoadingNaddr = null;
    if (!this.active) return;
    if (!found) {
      this._jukeboxError = tr('urouro.jukebox.error.notFound');
      this._renderJukeboxPanel();
      return;
    }
    const myPubkey = getCurrentPubkey(this.state || getAppState());
    const queued = this._enqueueJukebox({
      naddr: parsed.naddr,
      title: found.title,
      song: found.song,
      by: myPubkey,
      author: parsed.pubkey,
      own: true
    });
    if (queued) {
      this._markTutorialCounter('jukeboxRequests');
      // リクエスト時のモードで振り分ける（曲名・作者は含めない）。
      // 音量0%のリクエストはどちらにも数えない
      const jukeboxState = this._ensureJukeboxState();
      if (jukeboxState.volume > 0) {
        if (jukeboxState.mode === 'others') this._bumpCounter('jukeboxRequestsAll');
        else if (jukeboxState.mode === 'own') this._bumpCounter('jukeboxRequestsMine');
      }
      this._jukeboxInputValue = '';
      const inputEl = this.jukeboxPanelEl
        ? this.jukeboxPanelEl.querySelector('.urouro-jukebox-input') : null;
      if (inputEl) inputEl.value = '';
    }
    // 放流は「みんなの曲も流す」かつ音量>0のときだけ。🎧自分の曲だけ／音量0%は自分の耳だけ
    const jukeboxState = this._ensureJukeboxState();
    if (queued && myPubkey && !this._isReadOnly()
      && jukeboxState.mode === 'others' && jukeboxState.volume > 0) {
      this._performAction('jukebox', [['naddr', parsed.naddr]]);
    }
    this._syncJukeboxUi();
  }

  _onRemoteJukebox(pk, naddr) {
    const myPubkey = getCurrentPubkey(this.state || getAppState());
    if (!pk || pk === myPubkey) return;
    const jukeboxState = this._ensureJukeboxState();
    if (jukeboxState.mode !== 'others' || jukeboxState.volume === 0) return;
    if (!isFamicomSfxEnabled()) return;
    if (this._jukeboxHas(naddr)) return;
    const now = Date.now();
    if (now - (this._jukeboxLastRemoteAt.get(pk) || 0) < 30_000) return;
    this._jukeboxLastRemoteAt.set(pk, now);
    const parsed = this._parseJukeboxNaddr(naddr);
    if (!parsed) return;
    this._fetchJukeboxSong(parsed).then((found) => {
      if (!found || !this.active) return;
      const latest = this._ensureJukeboxState();
      if (latest.mode !== 'others' || latest.volume === 0) return;
      this._enqueueJukebox({
        naddr: parsed.naddr,
        title: found.title,
        song: found.song,
        by: pk,
        author: parsed.pubkey,
        own: false
      });
    }).catch(() => { });
  }

  _syncJukeboxBtnIcon() {
    if (!this.jukeboxBtnEl) return;
    const state = this._ensureJukeboxState();
    const iconSrc = state.volume === 0
      ? 'icon/mute.png'
      : state.mode === 'own'
        ? 'icon/headphones.png'
        : 'icon/music.png';
    setPlazaIcon(this.jukeboxBtnEl, iconSrc);
  }

  _syncJukeboxUi() {
    if (this.jukeboxBtnEl) {
      this.jukeboxBtnEl.classList.toggle('is-playing', !!this._jukeboxCurrent);
      this._syncJukeboxBtnIcon();
      const jukeboxTitle = tr('urouro.jukebox.title');
      this.jukeboxBtnEl.title = jukeboxTitle;
      this.jukeboxBtnEl.setAttribute('aria-label', jukeboxTitle);
    }
    if (this.jukeboxStopBtnEl) {
      this.jukeboxStopBtnEl.hidden = !this._jukeboxCurrent && this._jukeboxQueue.length === 0;
      // 次があるときはスキップ、なければ停止
      setPlazaIcon(this.jukeboxStopBtnEl, this._jukeboxQueue.length > 0 ? 'icon/skip.png' : 'icon/stop.png');
      const stopLabel = tr('urouro.jukebox.stop');
      this.jukeboxStopBtnEl.title = stopLabel;
      this.jukeboxStopBtnEl.setAttribute('aria-label', stopLabel);
    }
    if (this.jukeboxNowLabelEl) {
      const current = this._jukeboxCurrent;
      this.jukeboxNowLabelEl.hidden = !current;
      if (current) {
        const reqName = current.by
          ? this._resolveProfile(current.by).name.replace(/^📛 /, '') : '';
        const titleLine = `♪ ${this._jukeboxTitleWithAuthorHtml(current)}`;
        // リクエスト者は作者と重なっても常に出す（誰が流したかが分かるように）
        const showRequest = !!reqName;
        this.jukeboxNowLabelEl.innerHTML = showRequest
          ? `${titleLine}\n${this._jukeboxRequestByHtml(current.by, reqName)}`
          : titleLine;
      } else {
        this.jukeboxNowLabelEl.textContent = '';
      }
    }
    if (!this.jukeboxPanelEl || this.jukeboxPanelEl.hidden) return;
    // 入力中・音量操作中はパネルを作り直さない（フォーカスと操作状態を守る）
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    if (active && active.classList && (
      active.classList.contains('urouro-jukebox-input')
      || active.classList.contains('urouro-jukebox-range')
    )) {
      const nowEl = this.jukeboxPanelEl.querySelector('.urouro-jukebox-now');
      if (nowEl) nowEl.innerHTML = this._jukeboxNowHtml();
      return;
    }
    this._renderJukeboxPanel();
  }

  // 曲の作者 pubkey（naddr の発行者）。entry に無ければ naddr から読む
  _jukeboxAuthorPubkey(entry) {
    if (!entry) return '';
    if (entry.author) return String(entry.author).toLowerCase();
    const parsed = this._parseJukeboxNaddr(entry.naddr);
    return parsed ? parsed.pubkey : '';
  }

  // 作者名はプロフィール（ペットネーム含む）が取れたときだけ。無ければ省略し、
  // 取得を試みて取れたら表示を更新する（npub の短縮形は出さない）
  _jukeboxAuthorName(entry) {
    const pk = this._jukeboxAuthorPubkey(entry);
    if (!pk) return '';
    const state = this.state;
    let petname = '';
    try {
      if (isPetnameDisplayEnabled() && state && state.followPetnames) petname = state.followPetnames.get(pk) || '';
    } catch (_e) { }
    if (petname) return petname;
    const prof = state && state.profiles ? state.profiles.get(pk) : null;
    const metaName = nameFromMeta(prof);
    if (metaName) return metaName;
    this._requestProfileForPubkey(pk);
    return '';
  }

  _jukeboxTitleWithAuthor(entry) {
    const title = entry.title || entry.naddr || '';
    const authorName = this._jukeboxAuthorName(entry);
    return authorName ? `${title} by ${authorName}` : title;
  }

  _jukeboxNowText() {
    const current = this._jukeboxCurrent;
    if (!current) return '';
    const name = current.by
      ? this._resolveProfile(current.by).name.replace(/^📛 /, '')
      : '';
    const title = this._jukeboxTitleWithAuthor(current);
    return name
      ? tr('urouro.jukebox.nowPlaying', { title, name })
      : `♪ ${title}`;
  }

  // 表示名のカスタム絵文字を描画する（曲名など外部文字列は escapeHtml 済みで渡す）
  _jukeboxNameHtml(pubkey, name) {
    if (!name) return '';
    return renderDisplayNameHtml(this.state, pubkey, name);
  }

  _jukeboxTitleWithAuthorHtml(entry) {
    const title = entry.title || entry.naddr || '';
    const authorName = this._jukeboxAuthorName(entry);
    if (!authorName) return escapeHtml(title);
    return `${escapeHtml(title)} by ${this._jukeboxNameHtml(this._jukeboxAuthorPubkey(entry), authorName)}`;
  }

  _jukeboxRequestByHtml(pubkey, name) {
    // 文言の {name} 部分だけ絵文字描画に差し替える
    const marker = '\u0001name\u0001';
    return escapeHtml(tr('urouro.jukebox.requestBy', { name: marker }))
      .split(marker).join(this._jukeboxNameHtml(pubkey, name));
  }

  _jukeboxNowPlayingHtml(entry, pubkey, name) {
    const marker = '\u0001name\u0001';
    const titleMarker = '\u0001title\u0001';
    return escapeHtml(tr('urouro.jukebox.nowPlaying', { title: titleMarker, name: marker }))
      .split(titleMarker).join(this._jukeboxTitleWithAuthorHtml(entry))
      .split(marker).join(this._jukeboxNameHtml(pubkey, name));
  }

  _jukeboxNowHtml() {
    const current = this._jukeboxCurrent;
    if (!current) return '';
    const name = current.by
      ? this._resolveProfile(current.by).name.replace(/^📛 /, '')
      : '';
    return name
      ? this._jukeboxNowPlayingHtml(current, current.by, name)
      : `♪ ${this._jukeboxTitleWithAuthorHtml(current)}`;
  }

  _renderJukeboxPanel() {
    const panel = this.jukeboxPanelEl;
    if (!panel) return;
    const state = this._ensureJukeboxState();
    panel.replaceChildren();

    const title = document.createElement('div');
    title.className = 'urouro-jukebox-title';
    const titleText = document.createElement('span');
    titleText.textContent = `🎵 ${tr('urouro.jukebox.title')}`;
    title.appendChild(titleText);
    title.appendChild(createPanelCloseButton('urouro-jukebox-close', () => {
      panel.hidden = true;
    }));
    panel.appendChild(title);

    // 再生中表示は曲名＋流した人の名前＋停止ボタンのシンプルな行（ピアノロールなし）
    if (this._jukeboxCurrent) {
      const nowRow = document.createElement('div');
      nowRow.className = 'urouro-jukebox-now-row';
      const now = document.createElement('span');
      now.className = 'urouro-jukebox-now';
      now.innerHTML = this._jukeboxNowHtml();
      const stopBtn = document.createElement('button');
      stopBtn.type = 'button';
      stopBtn.className = 'urouro-jukebox-stop';
      stopBtn.textContent = tr('urouro.jukebox.stop');
      stopBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this._skipJukebox();
      });
      nowRow.appendChild(now);
      nowRow.appendChild(stopBtn);
      panel.appendChild(nowRow);
      // キューはグレーで下に並べる
      for (const entry of this._jukeboxQueue.slice(0, 3)) {
        const q = document.createElement('div');
        q.className = 'urouro-jukebox-queue';
        const name = entry.by
          ? this._resolveProfile(entry.by).name.replace(/^📛 /, '') : '';
        q.innerHTML = name
          ? this._jukeboxNowPlayingHtml(entry, entry.by, name)
          : `♪ ${this._jukeboxTitleWithAuthorHtml(entry)}`;
        panel.appendChild(q);
      }
      if (this._jukeboxQueue.length > 3) {
        const more = document.createElement('div');
        more.className = 'urouro-jukebox-queue';
        more.textContent = '︙';
        panel.appendChild(more);
      }
      if (this._jukeboxQueue.length > 0) {
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'urouro-jukebox-clear-queue';
        clearBtn.textContent = tr('urouro.jukebox.clearQueue');
        clearBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this._jukeboxQueue = [];
          if (this._jukeboxAdvanceTimer) clearTimeout(this._jukeboxAdvanceTimer);
          if (this._jukeboxFadeTimer) clearTimeout(this._jukeboxFadeTimer);
          this._jukeboxAdvanceTimer = null;
          this._jukeboxFadeTimer = null;
          this._syncJukeboxUi();
        });
        panel.appendChild(clearBtn);
      }
    }

    if (this._jukeboxLoadingNaddr) {
      const loading = document.createElement('div');
      loading.className = 'urouro-jukebox-loading';
      loading.textContent = tr('urouro.jukebox.loading');
      panel.appendChild(loading);
    }

    // 貼り付け欄はアコーディオン。履歴も保存も空のときだけ最初から開く
    if (this._jukeboxFormOpen == null) {
      this._jukeboxFormOpen = state.history.length === 0 && state.saved.length === 0;
    }
    const formToggle = document.createElement('button');
    formToggle.type = 'button';
    formToggle.className = 'urouro-jukebox-form-toggle';
    formToggle.textContent = `${this._jukeboxFormOpen ? '▾' : '▸'} ${tr('urouro.jukebox.addSong')}`;
    formToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      this._jukeboxFormOpen = !this._jukeboxFormOpen;
      this._renderJukeboxPanel();
    });
    panel.appendChild(formToggle);

    const formWrap = document.createElement('div');
    formWrap.className = 'urouro-jukebox-form-wrap';
    formWrap.hidden = !this._jukeboxFormOpen;
    panel.appendChild(formWrap);

    const formRow = document.createElement('div');
    formRow.className = 'urouro-jukebox-form';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'urouro-jukebox-input';
    input.placeholder = tr('urouro.jukebox.pastePlaceholder');
    input.value = this._jukeboxInputValue || '';
    input.addEventListener('input', () => { this._jukeboxInputValue = input.value; });
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && !e.isComposing) {
        this._playOwnJukebox(input.value);
      }
    });
    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'urouro-jukebox-play';
    playBtn.textContent = tr('urouro.jukebox.play');
    playBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this._playOwnJukebox(input.value);
    });
    formRow.appendChild(input);
    formRow.appendChild(playBtn);
    formWrap.appendChild(formRow);

    const galleryLink = document.createElement('a');
    galleryLink.className = 'urouro-jukebox-gallery';
    galleryLink.href = 'https://nokakoi.com/docs/sfx/gallery/?mode=song';
    galleryLink.target = '_blank';
    galleryLink.rel = 'noopener';
    galleryLink.textContent = tr('urouro.jukebox.gallery');
    galleryLink.addEventListener('click', (e) => e.stopPropagation());
    formWrap.appendChild(galleryLink);

    const easyComposeLink = document.createElement('a');
    easyComposeLink.className = 'urouro-jukebox-gallery urouro-jukebox-easy-compose';
    easyComposeLink.href = 'https://nokakoi.com/docs/sfx/studio/?mode=beginner';
    easyComposeLink.target = '_blank';
    easyComposeLink.rel = 'noopener';
    easyComposeLink.textContent = tr('urouro.jukebox.easyCompose');
    easyComposeLink.addEventListener('click', (e) => {
      e.stopPropagation();
      this._markTutorialCounter('easyComposeClicks');
    });
    formWrap.appendChild(easyComposeLink);

    if (this._jukeboxError) {
      const error = document.createElement('div');
      error.className = 'urouro-jukebox-error';
      error.textContent = this._jukeboxError;
      panel.appendChild(error);
    }

    const modeRow = document.createElement('div');
    modeRow.className = 'urouro-jukebox-modes';
    for (const mode of ['others', 'own']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `urouro-jukebox-mode${state.mode === mode ? ' is-active' : ''}`;
      btn.textContent = tr(`urouro.jukebox.mode.${mode}`);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        state.mode = mode;
        this._saveJukeboxState();
        this._syncJukeboxUi();
      });
      modeRow.appendChild(btn);
    }
    // 設定（モード）の下に音量スライダーと「曲を入れる」アコーディオンを置く
    panel.insertBefore(modeRow, formToggle);

    const volField = document.createElement('div');
    volField.className = 'urouro-jukebox-volume';
    const volRow = document.createElement('div');
    volRow.className = 'urouro-jukebox-volume-row';
    const volLabel = document.createElement('label');
    volLabel.setAttribute('for', 'urouro-jukebox-volume');
    volLabel.textContent = tr('urouro.jukebox.volume');
    const volValue = document.createElement('span');
    volValue.className = 'urouro-jukebox-volume-value';
    const volPct = Math.round(state.volume * 100);
    volValue.textContent = `${volPct}%`;
    volRow.appendChild(volLabel);
    volRow.appendChild(volValue);
    const volInput = document.createElement('input');
    volInput.id = 'urouro-jukebox-volume';
    volInput.className = 'urouro-jukebox-range';
    volInput.type = 'range';
    volInput.min = '0';
    volInput.max = '100';
    volInput.step = '5';
    volInput.value = String(volPct);
    volInput.addEventListener('input', (e) => {
      e.stopPropagation();
      const wasMuted = state.volume === 0;
      const pct = Math.min(100, Math.max(0, Number(volInput.value) || 0));
      const volume = Math.round(pct) / 100;
      state.volume = volume;
      volValue.textContent = `${Math.round(volume * 100)}%`;
      if (this.jukeboxPlayBtnEl) setSfxSongPlaybackVolume(this.jukeboxPlayBtnEl, volume);
      if (wasMuted !== (volume === 0)) this._syncJukeboxBtnIcon();
      this._saveJukeboxState();
    });
    volField.appendChild(volRow);
    volField.appendChild(volInput);
    panel.insertBefore(volField, formToggle);

    if (this._jukeboxTab == null) {
      this._jukeboxTab = state.saved.length === 0 && state.history.length > 0 ? 'history' : 'saved';
    }
    const activeTab = this._jukeboxTab === 'history' ? 'history' : 'saved';
    const tabDefs = [
      { key: 'saved', label: tr('urouro.jukebox.saved'), items: state.saved, isSaved: true },
      { key: 'history', label: tr('urouro.jukebox.history'), items: state.history, isSaved: false }
    ];
    const tabsRow = document.createElement('div');
    tabsRow.className = 'urouro-jukebox-tabs';
    tabsRow.setAttribute('role', 'tablist');
    for (let i = 0; i < tabDefs.length; i += 1) {
      const def = tabDefs[i];
      const isActive = def.key === activeTab;
      const tabBtn = document.createElement('button');
      tabBtn.type = 'button';
      tabBtn.id = `urouro-jukebox-tab-${def.key}`;
      tabBtn.dataset.tab = def.key;
      tabBtn.className = `urouro-jukebox-tab${isActive ? ' is-active' : ''}`;
      tabBtn.setAttribute('role', 'tab');
      tabBtn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      tabBtn.setAttribute('aria-controls', 'urouro-jukebox-tabpanel');
      tabBtn.tabIndex = isActive ? 0 : -1;
      const labelSpan = document.createElement('span');
      labelSpan.textContent = def.label;
      tabBtn.appendChild(labelSpan);
      if (def.items.length > 0) {
        const countSpan = document.createElement('span');
        countSpan.className = 'urouro-jukebox-tab-count';
        countSpan.textContent = `(${def.items.length})`;
        tabBtn.appendChild(countSpan);
      }
      tabBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this._jukeboxTab !== def.key) {
          this._jukeboxTab = def.key;
          this._renderJukeboxPanel();
        }
      });
      tabBtn.addEventListener('keydown', (e) => {
        let nextIndex = null;
        if (e.key === 'ArrowRight') nextIndex = (i + 1) % tabDefs.length;
        else if (e.key === 'ArrowLeft') nextIndex = (i - 1 + tabDefs.length) % tabDefs.length;
        else if (e.key === 'Home') nextIndex = 0;
        else if (e.key === 'End') nextIndex = tabDefs.length - 1;
        if (nextIndex === null) return;
        e.preventDefault();
        e.stopPropagation();
        const nextKey = tabDefs[nextIndex].key;
        this._jukeboxTab = nextKey;
        this._renderJukeboxPanel();
        const nextBtn = this.jukeboxPanelEl
          ? this.jukeboxPanelEl.querySelector(`.urouro-jukebox-tab[data-tab="${nextKey}"]`) : null;
        if (nextBtn) nextBtn.focus();
      });
      tabsRow.appendChild(tabBtn);
    }
    panel.appendChild(tabsRow);

    const listsWrap = document.createElement('div');
    listsWrap.id = 'urouro-jukebox-tabpanel';
    listsWrap.className = 'urouro-jukebox-lists';
    listsWrap.setAttribute('role', 'tabpanel');
    listsWrap.setAttribute('aria-labelledby', `urouro-jukebox-tab-${activeTab}`);
    panel.appendChild(listsWrap);
    const activeDef = activeTab === 'history' ? tabDefs[1] : tabDefs[0];
    const { items, isSaved } = activeDef;
    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'urouro-jukebox-empty';
      empty.textContent = tr('urouro.jukebox.empty');
      listsWrap.appendChild(empty);
      return;
    }
    for (const item of items) {
      const row = document.createElement('div');
      row.className = 'urouro-jukebox-row';
      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'urouro-jukebox-row-title';
      const sharer = !isSaved && item.by
        ? this._resolveProfile(item.by).name.replace(/^📛 /, '') : '';
      if (sharer) {
        play.innerHTML = `${escapeHtml(item.title || item.naddr)}（${this._jukeboxNameHtml(item.by, sharer)}）`;
      } else {
        play.textContent = item.title || item.naddr;
      }
      play.title = item.naddr;
      play.addEventListener('click', (e) => {
        e.stopPropagation();
        // 履歴・保存から流したら貼り付け欄はクリアする
        this._jukeboxInputValue = '';
        const inputEl = this.jukeboxPanelEl
          ? this.jukeboxPanelEl.querySelector('.urouro-jukebox-input') : null;
        if (inputEl) inputEl.value = '';
        this._playOwnJukebox(item.naddr);
      });
      row.appendChild(play);
      if (isSaved) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'urouro-jukebox-row-action';
        remove.textContent = '×';
        remove.addEventListener('click', (e) => {
          e.stopPropagation();
          state.saved = state.saved.filter(saved => this._jukeboxKey(saved.naddr) !== this._jukeboxKey(item.naddr));
          this._saveJukeboxState();
          this._renderJukeboxPanel();
        });
        row.appendChild(remove);
      } else if (!state.saved.some(saved => this._jukeboxKey(saved.naddr) === this._jukeboxKey(item.naddr))) {
        const save = document.createElement('button');
        save.type = 'button';
        save.className = 'urouro-jukebox-row-action';
        save.textContent = tr('urouro.jukebox.save');
        save.addEventListener('click', (e) => {
          e.stopPropagation();
          state.saved = [
            { naddr: item.naddr, title: item.title },
            ...state.saved
          ].slice(0, 30);
          this._saveJukeboxState();
          this._renderJukeboxPanel();
        });
        row.appendChild(save);
      }
      listsWrap.appendChild(row);
    }
  }

  _onRemoteAchievement(pk, id) {
    if (pk === this._equipmentPubkey) return;
    if (!UROURO_ACHIEVEMENTS.some(def => def.id === id)) return;
    const av = this.engine ? this.engine.avatars.get(pk) : null;
    if (av && this.renderer) {
      this.renderer.showPickup(
        av.x, av.y, '🏅',
        `${tr('urouro.ach.unlocked')}: ${tr(`urouro.ach.${id}`)}`
      );
    }
  }

  /**
   * 装備データの公開予約。
   * 付け替え・花火・新しい装備の拾得みたいな「見せたい変更」はすぐ公開する。
   * コインや重複変換みたいな拾っただけの変更は batch でまとめ、
   * タブ離脱・画面非表示・60秒経過のどれかで公開する（署名の頻発を防ぐ）。
   */
  _scheduleEquipmentPublish(options = {}) {
    if (this._disposed || !this._equipmentPubkey || this._isReadOnly()) return;
    this._equipmentPublishDirty = true;
    const pk = this._equipmentPubkey;
    if (options.batch) {
      if (!this._equipmentPublishTimer && !this._equipmentBatchTimer) {
        this._equipmentBatchTimer = setTimeout(() => {
          this._equipmentBatchTimer = null;
          this._flushEquipmentPublish(pk);
        }, EQUIPMENT_PUBLISH_BATCH_MS);
      }
      return;
    }
    if (this._equipmentBatchTimer) {
      clearTimeout(this._equipmentBatchTimer);
      this._equipmentBatchTimer = null;
    }
    if (this._equipmentPublishTimer) clearTimeout(this._equipmentPublishTimer);
    this._equipmentPublishTimer = setTimeout(() => {
      this._equipmentPublishTimer = null;
      this._flushEquipmentPublish(pk);
    }, 1500);
  }

  _flushEquipmentPublish(pk = this._equipmentPubkey) {
    if (this._equipmentPublishTimer) {
      clearTimeout(this._equipmentPublishTimer);
      this._equipmentPublishTimer = null;
    }
    if (this._equipmentBatchTimer) {
      clearTimeout(this._equipmentBatchTimer);
      this._equipmentBatchTimer = null;
    }
    if (this._disposed || !this._equipmentPublishDirty || !pk) return;
    this._publishEquipment(pk);
  }

  /**
   * 他端末で公開された自分の装備・所持を取り込んで統合する。
   * 所持は和集合なので、どの端末で拾ってもアイテムは消えない。
   */
  _syncOwnEquipment(options = {}) {
    const pk = this._equipmentPubkey;
    if (!pk) return Promise.resolve({ responded: false });
    if (this._ownEquipmentSyncPromise && this._ownEquipmentSyncPubkey === pk) {
      return this._ownEquipmentSyncPromise;
    }
    const schedulePublish = options.schedulePublish !== false;
    this._ownEquipmentSyncPubkey = pk;
    const promise = this._fetchEquipment([pk], { schedulePublish })
      .catch(() => ({ responded: false }))
      .finally(() => {
        if (this._ownEquipmentSyncPromise === promise) {
          this._ownEquipmentSyncPromise = null;
          this._ownEquipmentSyncPubkey = null;
        }
      });
    this._ownEquipmentSyncPromise = promise;
    return promise;
  }

  /**
   * 公開を見送った（dirty のまま）ときの再試行予約。
   * 次の変更が来なくても 60 秒間隔で公開を試み直し、
   * 公開成功か dirty 解消（アカウント切替など）で止まる。
   */
  _scheduleEquipmentPublishRetry(pk) {
    if (this._disposed || !pk || !this._equipmentPublishDirty) return;
    if (this._equipmentPublishTimer || this._equipmentBatchTimer) return;
    this._equipmentBatchTimer = setTimeout(() => {
      this._equipmentBatchTimer = null;
      this._flushEquipmentPublish(pk);
    }, EQUIPMENT_PUBLISH_BATCH_MS);
  }

  async _publishEquipment(pk) {
    const state = this.state || getAppState();
    if (!state || !state.pool || this._isReadOnly()) {
      this._scheduleEquipmentPublishRetry(pk);
      return;
    }
    // デバウンス中にアカウントが切り替わっていたら送らない
    if (getCurrentPubkey(state) !== pk) return;
    // 公開前に他端末分を取り込んで統合する（古い状態で上書きしない）。
    // リレーから一度も返事が無かったら、他端末分を消すおそれがあるので見送る
    // （dirty のまま残し、60秒後に再試行する）。
    const sync = await this._syncOwnEquipment({ schedulePublish: false });
    if (!sync || !sync.responded) {
      this._scheduleEquipmentPublishRetry(pk);
      return;
    }
    if (getCurrentPubkey(state) !== pk) return;
    if (this._disposed) return;
    this._equipmentPublishDirty = false;
    try {
      await publishReplaceableEvent(state, {
        kind: UROURO_EQUIPMENT_KIND,
        created_at: Math.floor(Date.now() / 1000),
        tags: [['d', UROURO_EQUIPMENT_D_TAG], ['t', UROURO_T_TAG]],
        content: buildEquipmentContent(this._equipment.equipped, this._equipment.owned, this._equipment.uro, this._equipment.achievements, this._equipment.counters, this._equipment.coinEvents, this._equipment.coinPractice, this._equipment.plazaPostReward, this._equipment.investment, this._equipment.lottery, {
          visitDays: this._equipment.visitDays,
          weekdayMedal: this._equipment.weekdayMedal,
          investmentMonthly: this._equipment.investmentMonthly,
          lotteryCumulative: this._equipment.lotteryCumulative,
          faceFrame: this._equipment.faceFrame
        }),
        pubkey: pk
      });
    } catch (_e) {
      this._equipmentPublishDirty = true;
      this._scheduleEquipmentPublishRetry(pk);
    }
  }

  /** 広場にいる人の装備をまとめて取得する（常時購読はしない・10分キャッシュ） */
  _requestEquipmentForAvatars() {
    if (!this.engine) return;
    const now = Date.now();
    if (now - this._lastEquipmentFetchAt < 8000) return;
    const targets = [];
    for (const pk of this.engine.avatars.keys()) {
      if (this._equipmentFetchInFlight.has(pk)) continue;
      const cached = this._equipmentCache.get(pk);
      if (cached && now - cached.fetchedAt < 10 * 60_000) continue;
      targets.push(pk);
      if (targets.length >= 50) break;
    }
    if (targets.length === 0) return;
    this._lastEquipmentFetchAt = now;
    this._fetchEquipment(targets);
  }

  _fetchEquipment(pubkeys, options = {}) {
    const state = this.state || getAppState();
    if (!state || !state.pool || typeof state.pool.subscribeMany !== 'function') {
      return Promise.resolve({ responded: false });
    }
    // 問い合わせ先は読み取りリレーの先頭3つまで（全リレーに投げない）
    const readRelays = (getReadRelays(state.relays) || []).slice(0, 3);
    if (readRelays.length === 0) return Promise.resolve({ responded: false });
    for (const pk of pubkeys) this._equipmentFetchInFlight.add(pk);

    const latestByPubkey = new Map();
    let settled = 0;
    let responded = false;
    let finished = false;
    const subs = [];
    let resolveDone;
    const done = new Promise((resolve) => { resolveDone = resolve; });
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      for (const sub of subs) {
        try { if (sub && typeof sub.close === 'function') sub.close(); } catch (_e) { }
      }
      const now = Date.now();
      for (const pk of pubkeys) {
        this._equipmentFetchInFlight.delete(pk);
        const ev = latestByPubkey.get(pk);
        const remote = ev ? parseEquipmentState(ev.content) : null;
        const equipped = remote ? remote.equipped : {};
        if (responded) {
          // 無反応だった取得はキャッシュしない（空装備を10分固定しない）
          this._equipmentCache.delete(pk);
          this._equipmentCache.set(pk, { equipped, faceFrame: remote ? remote.faceFrame : null, fetchedAt: now });
          while (this._equipmentCache.size > 300) {
            this._equipmentCache.delete(this._equipmentCache.keys().next().value);
          }
        }
        if (pk === this._equipmentPubkey) {
          if (remote) {
            // 他端末分と統合: 所持は和集合、装備は新しい方
            const medalCyclesBefore = sanitizeWeekdayMedal(this._equipment.weekdayMedal).cycles;
            const merged = mergeEquipmentState(
              this._equipment,
              remote,
              this._equipment.updatedAt || 0,
              (ev.created_at || 0) * 1000
            );
            this._equipment = {
              equipped: merged.equipped,
              owned: merged.owned,
              uro: merged.uro,
              achievements: merged.achievements,
              counters: merged.counters,
              coinEvents: merged.coinEvents,
              coinPractice: merged.coinPractice,
              plazaPostReward: merged.plazaPostReward,
              investment: merged.investment,
              lottery: merged.lottery,
              visitDays: merged.visitDays,
              weekdayMedal: merged.weekdayMedal,
              investmentMonthly: merged.investmentMonthly,
              lotteryCumulative: merged.lotteryCumulative,
              faceFrame: merged.faceFrame,
              updatedAt: merged.updatedAt
            };
            if (merged.weekdayMedal.cycles > medalCyclesBefore) this._showWeekdayMedalToast();
            this._absorbSyncedAchievements();
            this._saveOwnEquipment();
            this._applyOwnEquipment();
            // ローカル分がリモートに無いなら統合結果を公開し直す（急がない）
            if (merged.differsFromRemote && options.schedulePublish !== false) {
              this._scheduleEquipmentPublish({ batch: true });
            }
          }
          // おかえりブーストの判定は、リレーが応答した最初の同期で一度だけ。
          // 無反応の回では判定せず、次の同期に回す
          if (responded) this._judgeReturnBoost(ev);
          // 投資の精算は他端末分を取り込んだ後に行う（二重精算防止）
          if (responded) this._settleInvestments();
        } else if (this.engine) {
          this.engine.setAvatarEquipment(pk, equipped);
          if (remote) this.engine.setAvatarFaceFrame(pk, remote.faceFrame.current);
        }
      }
      this._syncUiAfterStep();
      resolveDone({ responded });
    };
    const timer = setTimeout(finish, 4000);
    const filter = {
      kinds: [UROURO_EQUIPMENT_KIND],
      authors: pubkeys,
      // 旧 d タグも読む（公開は新名のみ。新しい方が勝つ）
      '#d': [UROURO_EQUIPMENT_D_TAG, UROURO_EQUIPMENT_LEGACY_D_TAG],
      limit: pubkeys.length * 4
    };
    for (const relay of readRelays) {
      try {
        const sub = state.pool.subscribeMany([relay], [filter], {
          onevent: (ev) => {
            responded = true;
            if (!ev || !ev.pubkey) return;
            const pk = String(ev.pubkey).toLowerCase();
            if (!pubkeys.includes(pk)) return;
            const prev = latestByPubkey.get(pk);
            if (!prev || (ev.created_at || 0) > (prev.created_at || 0)) {
              latestByPubkey.set(pk, ev);
            }
          },
          oneose: () => {
            responded = true;
            settled += 1;
            if (settled >= readRelays.length) finish();
          }
        });
        subs.push(sub);
      } catch (_e) {
        settled += 1;
      }
    }
    if (settled >= readRelays.length) finish();
    return done;
  }

  // チャンネル投稿の実績は、数え漏らした分（他端末・記録前の投稿）を
  // 入場時の1回照会で補う。見つかれば「投稿済み」として数える
  _backfillChannelPosts() {
    this._ensureOwnEquipment();
    const pk = this._equipmentPubkey;
    if (!pk || this._channelBackfillFor === pk) return;
    // 見つからなかった回は少し間隔を空けて再試行する（投稿直後の入場で拾えるように）
    if (this._channelBackfillRetryAt && Date.now() < this._channelBackfillRetryAt) return;
    const ach = this._ensureAchievements();
    if (!ach) return;
    if ((ach.counters.channelPosts || 0) > 0) {
      this._channelBackfillFor = pk;
      return;
    }
    const state = this.state || getAppState();
    if (!state || !state.pool || typeof state.pool.subscribeMany !== 'function') return;
    // チャンネル投稿は書き込みリレー＋チャンネルのリレーへ出るので、
    // 読み取り側だけでなく書き込み側も含めて探す
    const readRelays = Array.from(new Set([
      ...(getReadRelays(state.relays) || []).slice(0, 5),
      ...(getWriteRelays(state.relays) || []).slice(0, 3)
    ])).slice(0, 6);
    if (readRelays.length === 0) return;
    let responded = false;
    let found = false;
    let settled = 0;
    let finished = false;
    const subs = [];
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      for (const sub of subs) {
        try { if (sub && typeof sub.close === 'function') sub.close(); } catch (_e) { }
      }
      if (!responded) return; // 無反応なら次の入場で再試行する
      if (!found) {
        // まだ投稿していないだけかもしれない。完了扱いにせず、
        // 2分空けて次の入場で再試行する（この後投稿した場合に拾える）
        this._channelBackfillRetryAt = Date.now() + 120_000;
        return;
      }
      this._channelBackfillFor = pk;
      if (found && this._equipmentPubkey === pk) {
        const current = this._ensureAchievements();
        if (current && !(current.counters.channelPosts > 0)) {
          current.counters.channelPosts = 1;
          this._saveAchievements();
          this._checkAchievements();
        }
      }
    };
    const timer = setTimeout(finish, 4000);
    const filter = { kinds: [42], authors: [pk], '#e': [UROURO_CHANNEL_ID], limit: 1 };
    for (const relay of readRelays) {
      try {
        const sub = state.pool.subscribeMany([relay], [filter], {
          onevent: (ev) => {
            responded = true;
            if (ev && ev.kind === 42) {
              found = true;
              finish();
            }
          },
          oneose: () => {
            responded = true;
            settled += 1;
            if (settled >= readRelays.length) finish();
          }
        });
        subs.push(sub);
      } catch (_e) {
        settled += 1;
      }
    }
    if (settled >= readRelays.length) finish();
  }

  _syncComposeButtonState() {
    if (!this.composeBtn) return;
    let readOnly = false;
    try {
      readOnly = !!isReadOnlyAccount(this.state || getAppState());
    } catch (_e) { }
    this.composeBtn.hidden = readOnly;
    const loggedIn = !!getCurrentPubkey(this.state || getAppState());
    if (this.actionWrap) {
      this.actionWrap.hidden = readOnly || !loggedIn;
      if (this.actionWrap.hidden) this._closeActionMenu();
    }
    if (this.gameWrap) {
      this.gameWrap.hidden = readOnly || !loggedIn;
      if (this.gameWrap.hidden) this._closeGameMenu();
    }
    if (this.bagBtnEl) {
      this.bagBtnEl.hidden = readOnly || !loggedIn;
      if (this.bagBtnEl.hidden) this._toggleItemBox(false);
    }
    const composerOpen = !!isUrouroComposerOpen();
    this.composeBtn.classList.toggle('is-active', composerOpen);
    this.composeBtn.setAttribute('aria-pressed', composerOpen ? 'true' : 'false');
  }

  _refreshTranslations() {
    this._syncReturnBoostUi();
    if (this.homeBtn) this.homeBtn.textContent = tr('urouro.source.home');
    this._updateGlobalButtonLabel();
    const settingsLabel = tr('urouro.globalRelaySettings');
    if (this.globalBtn) {
      this.globalBtn.title = settingsLabel;
    }
    if (this.composeBtn) {
      const composeLabel = tr('urouro.compose');
      this.composeBtn.title = `${composeLabel} (C / N)`;
      this.composeBtn.setAttribute('aria-label', composeLabel);
    }
    if (this.actionBtn) {
      const actionLabel = tr('urouro.action');
      this.actionBtn.title = `${actionLabel} (Z)`;
      this.actionBtn.setAttribute('aria-label', actionLabel);
    }
    if (this.actionButtons) {
      for (const btn of this.actionButtons.values()) {
        btn.textContent = tr(btn.dataset.labelKey);
      }
    }
    if (this.gameBtn) {
      const gameLabel = tr('urouro.game');
      this.gameBtn.title = `${gameLabel} (G)`;
      this.gameBtn.setAttribute('aria-label', gameLabel);
    }
    if (this.gameButtons) {
      for (const btn of this.gameButtons.values()) {
        btn.textContent = tr(btn.dataset.labelKey);
      }
    }
    this._syncGameMenuButtons();
    if (this.bagBtnEl) {
      const bagLabel = tr('urouro.bag');
      this.bagBtnEl.title = bagLabel;
      this.bagBtnEl.setAttribute('aria-label', bagLabel);
    }
    if (this.jukeboxBtnEl) this.jukeboxBtnEl.title = tr('urouro.jukebox.title');
    if (this.signBtnEl) {
      const signTitle = tr('urouro.sign.news');
      this.signBtnEl.title = signTitle;
      this.signBtnEl.setAttribute('aria-label', signTitle);
    }
    if (this.signPanelEl && !this.signPanelEl.hidden) this._renderSignPanel();
    if (this.notifBtnEl) {
      this.notifBtnEl.title = tr('urouro.notifications.title');
      this.notifBtnEl.setAttribute('aria-label', tr('urouro.notifications.title'));
    }
    if (this.notifTitleEl) this.notifTitleEl.textContent = tr('urouro.notifications.title');
    if (this.historyBtnEl) {
      const historyLabel = tr('urouro.history.title');
      this.historyBtnEl.title = `${historyLabel} (H)`;
      this.historyBtnEl.setAttribute('aria-label', historyLabel);
    }
    if (this.historyHandleEl) {
      this.historyHandleEl.setAttribute('aria-label', tr('urouro.history.title'));
    }
    this._syncSpeechUi();
    if (this.historyPanelEl && !this.historyPanelEl.hidden) this._renderHistoryPanel();
    this._notifRenderedKey = null;
    if (this.notifPanelEl && !this.notifPanelEl.hidden) this._renderNotifPanel();
    this._syncJukeboxUi();
    if (this.jukeboxPanelEl && !this.jukeboxPanelEl.hidden) this._renderJukeboxPanel();
    if (this.itemBoxEl && !this.itemBoxEl.hidden) this._renderItemBox();
    if (this.emptySwitchBtn) this.emptySwitchBtn.textContent = tr('urouro.switchToGlobal');
    if (this.smallStageNoteEl) {
      this.smallStageNoteEl.textContent = tr('urouro.smallStageDropsPaused');
    }
    if (this.coinHudNameEl) {
      this.coinHudNameEl.textContent = this.engine && this.engine.coinEvent && this.engine.coinEvent.practice
        ? tr('urouro.coinPractice.name')
        : tr('urouro.coinEvent.name');
    }
    if (this.coinHudHintEl) this.coinHudHintEl.textContent = tr('urouro.coinEvent.hint');
    if (this.renderer && this.renderer.coinAnchorEl) {
      const anchorLabel = tr('urouro.coinEvent.anchor');
      this.renderer.coinAnchorEl.title = anchorLabel;
      this.renderer.coinAnchorEl.setAttribute('aria-label', anchorLabel);
    }
    this._coinHudSig = null;
    if (this.fullscreenBtn) {
      this.fullscreenBtn.textContent = this.isFullscreen ? tr('urouro.exitFullscreen') : tr('urouro.fullscreen');
    }
    this._syncEmptyAndStatus(true);
  }

  _syncToolbarState() {
    const loggedIn = !!getCurrentPubkey(this.state);
    if (!loggedIn && this.source === 'home') {
      this.source = 'global';
    } else if (loggedIn && this._savedSource && this.source !== this._savedSource) {
      this.source = this._savedSource;
    } else if (loggedIn && !this.userChoseSource && this.source !== 'home') {
      this.source = 'home';
    }

    if (this.homeBtn) {
      this.homeBtn.disabled = !loggedIn;
      this.homeBtn.classList.toggle('is-active', this.source === 'home');
      this.homeBtn.title = loggedIn ? '' : tr('urouro.loginRequiredForHome');
    }
    if (this.globalBtn) {
      this.globalBtn.classList.toggle('is-active', this.source === 'global');
      this._updateGlobalButtonLabel();
    }
    this._syncComposeButtonState();
    this._syncNotifUi();
    if (this.fullscreenBtn) {
      this.fullscreenBtn.textContent = this.isFullscreen ? tr('urouro.exitFullscreen') : tr('urouro.fullscreen');
      this.fullscreenBtn.setAttribute('aria-pressed', this.isFullscreen ? 'true' : 'false');
    }

    this._syncEmptyAndStatus(true);
  }

  _scheduleMeasureStage() {
    if (this._measureRafId != null) return;
    if (typeof requestAnimationFrame !== 'function') {
      this._measureStage();
      return;
    }
    this._measureRafId = requestAnimationFrame(() => {
      this._measureRafId = null;
      this._measureStage();
    });
  }

  _measureStage() {
    if (!this.active || !this.stageEl || !this.engine) return;
    // 広場の枠の下端がウィンドウ下端に届くよう高さを合わせる（全画面時はCSS任せ）
    if (!this.isFullscreen && !isUrouroComposerOpen() && typeof window !== 'undefined' && window.innerHeight > 0) {
      const rect = this.stageEl.getBoundingClientRect();
      // タブ切替でタブバーが上端に来るようスクロールするので、文書座標ではなく
      // 現在の表示位置（rect.top）基準で下端をウィンドウ下端に合わせる
      const maxH = Math.max(240, window.innerHeight - 100);
      const minH = Math.min(420, maxH);
      const target = Math.max(minH, Math.min(maxH, Math.round(window.innerHeight - rect.top - 10)));
      if (Math.abs(target - rect.height) > 1) {
        this.stageEl.style.height = `${target}px`;
      }
    } else if (this.stageEl.style.height) {
      this.stageEl.style.height = '';
    }
    const rect = this.stageEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.engine.setStageSize(rect.width, rect.height);
    }
    this._syncSmallStageNote();
    // ステージの高さが変わったらホイールの表示窓も合わせ直す
    if (this.actionMenu && !this.actionMenu.hidden) this._renderActionWheel(0);
  }

  _syncSmallStageNote() {
    if (!this.smallStageNoteEl) return;
    const paused = this.engine
      ? this.engine.isDropPaused()
      : (this.stageEl ? (this.stageEl.clientHeight < MIN_DROP_STAGE_HEIGHT || this.stageEl.clientWidth < MIN_DROP_STAGE_WIDTH) : false);
    this.smallStageNoteEl.hidden = !paused;
    if (paused) {
      this.smallStageNoteEl.textContent = tr('urouro.smallStageDropsPaused');
    }
  }

  setFullscreen(enabled) {
    this.isFullscreen = !!enabled;
    if (this.shellEl) {
      this.shellEl.classList.toggle('urouro-fullscreen', this.isFullscreen);
    }
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('urouro-fullscreen-open', this.isFullscreen);
    }
    this._syncToolbarState();
    if (this.active) {
      setTimeout(() => this._measureStage(), 20);
    }
  }

  _resolveProfile(pubkey) {
    const state = this.state;
    const pk = String(pubkey || '').toLowerCase();
    let petname = '';
    try {
      if (isPetnameDisplayEnabled() && state && state.followPetnames) {
        petname = state.followPetnames.get(pk) || state.followPetnames.get(pubkey) || '';
      }
    } catch (_e) { }

    const prof = state && state.profiles ? (state.profiles.get(pk) || state.profiles.get(pubkey)) : null;
    const metaName = nameFromMeta(prof);
    const name = petname ? `📛 ${petname}` : (metaName || npubShort(pk, getNip19()));
    const picture = prof && typeof prof.picture === 'string' ? prof.picture : '';
    // 名前内のカスタム絵文字描画用（petname表示時は描画側で使わない）
    const tags = prof && Array.isArray(prof._tags) ? prof._tags : [];

    return { name, picture, tags };
  }

  // リアクション・返信の相手など、イベント作者以外のアバターも
  // プロフィール取得の対象にする（取得済み・取得中は内部で弾かれる）
  _requestProfilesForAvatars() {
    if (!this.engine) return;
    for (const pk of this.engine.avatars.keys()) {
      this._requestProfileForPubkey(pk);
    }
  }

  _requestProfileForPubkey(pubkey) {
    const state = this.state;
    if (!state || !state.pool || !pubkey) return;
    const pk = String(pubkey).toLowerCase();
    const prof = state.profiles ? (state.profiles.get(pk) || state.profiles.get(pubkey)) : null;
    const needsLoad = !prof || (!prof.loading && (!prof.loaded || prof.fromCache));
    if (!needsLoad || this._profileFetchInFlight.has(pk)) return;

    this._profileFetchInFlight.add(pk);
    Promise.resolve(loadProfile(state, pk))
      .then(() => {
        if (this.renderer) {
          this.renderer.updateAvatarProfile(pk, this._resolveProfile(pk));
        }
        // ジュークボックスの作者名が後から取れたら曲名表示にも反映する
        if (this._jukeboxCurrent || this._jukeboxQueue.length > 0) this._syncJukeboxUi();
      })
      .catch(() => { })
      .finally(() => {
        this._profileFetchInFlight.delete(pk);
      });
  }

  // --- 通知パネル ---
  // 通知の正体は mentions フィード。home の live/hist 購読に #p フィルタが
  // 統合されていてマルチキャストで mentions にも入るため、ここでは新規の
  // 購読も履歴取得もしない。手元にある直近分＋live 新着だけを即表示する
  // （一番軽く、待ちもない）。履歴を遡りたいときは通知タブ側で取得される。
  // 通知タブを開いて履歴が入れば、パネルにも自然に反映される。
  // バッジの数だけは入場時の手元分＋入場後の受信分に限る（履歴分で
  // 25や50に跳ね上がらないように）。

  _mentionsList() {
    const state = this.state || getAppState();
    const list = state && state.feeds && state.feeds.mentions
      ? state.feeds.mentions.list
      : null;
    if (!Array.isArray(list)) return [];
    const seen = new Map();
    for (const ev of list) {
      if (ev && ev.id && !seen.has(ev.id)) seen.set(ev.id, ev);
    }
    return Array.from(seen.values())
      .sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
  }

  // バッジの基準（入場時刻と入場時に手元にあった通知の集合）を揃える。
  // アカウントが変わったら取り直す。
  _ensureNotifEntryBaseline(pk, list) {
    if (this._notifEntryIds && this._notifEntryPk === pk) return;
    if (this._notifEntryPk !== pk) {
      this._notifEntryPk = pk;
      this._notifEntryAt = Math.floor(Date.now() / 1000);
      this._notifEntryDeferred = false;
    }
    const items = Array.isArray(list) ? list : [];
    if (items.length === 0 && !this._mentionsHistLoaded()) {
      // 冷起動直後は mentions の初期バッチがまだ届いていないことがある。
      // 空の集合で基準を固定すると、初期バッチで届く入場前の未読が
      // バッジから漏れるため、最初の非空リストまで基準の確定を遅らせる。
      this._notifEntryDeferred = true;
      return;
    }
    if (this._notifEntryDeferred && this._mentionsHistLoaded()) {
      // 遅らせている間に履歴取得で埋まった分は履歴として扱う
      // （入場直前の猶予内だけ live として拾う）
      const liveFloor = this._notifEntryAt > 0 ? this._notifEntryAt - 300 : 0;
      this._notifEntryIds = new Set(
        items.filter(ev => ev && ev.id && (ev.created_at || 0) > liveFloor).map(ev => ev.id)
      );
    } else {
      this._notifEntryIds = new Set(items.map(ev => ev && ev.id).filter(Boolean));
    }
    this._notifEntryDeferred = false;
  }

  _resetNotifEntryBaseline() {
    this._notifEntryAt = 0;
    this._notifEntryIds = null;
    this._notifEntryPk = '';
    this._notifEntryDeferred = false;
  }

  _unreadMentionCount(list) {
    const pk = getCurrentPubkey(this.state || getAppState());
    if (!pk) return 0;
    this._ensureNotifEntryBaseline(pk, list);
    const { at, id } = readMentionLastViewed(pk);
    const state = this.state || getAppState();
    // 入場後に受信した分とみなす下限。リレーの遅延で入場直前に作られた
    // 通知が入場後に届く分を拾うため、入場時刻から少しだけ遡る。
    const liveFloor = this._notifEntryAt > 0 ? this._notifEntryAt - 300 : 0;
    let count = 0;
    for (const ev of list) {
      if (!ev || !ev.created_at || ev.created_at <= at) continue;
      if (id && ev.id === id) continue;
      // 入場時に手元になく、入場よりずっと前に作られた分は履歴取得で
      // 後から入ったものなのでバッジに数えない（パネルには表示される）
      const atEntry = this._notifEntryIds && ev.id ? this._notifEntryIds.has(ev.id) : false;
      if (!atEntry && ev.created_at <= liveFloor) continue;
      // 実効 hide のミュート対象は通知タブの点灯判定と同じく数えない
      const lightable = shouldLightForMentionEvent(ev, (target) =>
        evaluateMuteState(state, target.pubkey, target.content || '', null, target));
      if (lightable) count += 1;
    }
    return count;
  }

  _syncNotifUi() {
    if (!this.notifBtnEl) return;
    const pk = getCurrentPubkey(this.state || getAppState());
    const show = !!pk && !this._isReadOnly();
    this.notifBtnEl.hidden = !show;
    if (!show) {
      this._cancelNotifHistFetch();
      this._resetNotifEntryBaseline();
      if (this.notifPanelEl) this.notifPanelEl.hidden = true;
      // アカウント切替・ログアウトで前の人の通知が残らないように消す
      if (this.notifListEl && this._notifRenderedKey !== null) {
        this.notifListEl.replaceChildren();
        this._notifRenderedKey = null;
        this._notifHistLoadedRendered = null;
        this._notifPanelTopId = '';
      }
      return;
    }
    const list = this._mentionsList();
    // 通知タブのドットを切っている人にはバッジも出さない
    let badgeCount = this._unreadMentionCount(list);
    try {
      const sm = this.settingsManager || getSettingsManager();
      const tabsCfg = sm && typeof sm.get === 'function' ? sm.get('tabs_v2') : null;
      const tabCfg = Array.isArray(tabsCfg) ? tabsCfg.find(tc => tc.id === 'mentions') : null;
      if (tabCfg && tabCfg.notifyDot === false) badgeCount = 0;
    } catch (_e) { }
    if (this.notifBadgeEl) {
      this.notifBadgeEl.hidden = badgeCount <= 0;
      this.notifBadgeEl.textContent = badgeCount > 99 ? '99+' : String(badgeCount);
    }
    const panelOpen = !!(this.notifPanelEl && !this.notifPanelEl.hidden);
    if (panelOpen && this.notifListEl) {
      // パネルを開いている間に新着が来たら、先頭付近を見ているときだけ追従する
      const topId = list.length ? list[0].id : '';
      // 履歴取得済みになったら取得ボタンを消す（スクロール位置によらない）
      const histLoadedChanged = this._mentionsHistLoaded() !== this._notifHistLoadedRendered;
      if (histLoadedChanged
        || (topId !== this._notifPanelTopId && this.notifListEl.scrollTop < 40)) {
        this._renderNotifPanel();
        this._markMentionsRead(list);
      }
    }
  }

  _toggleNotifPanel(force) {
    if (!this.notifPanelEl) return;
    const open = typeof force === 'boolean' ? force : this.notifPanelEl.hidden;
    if (!open) {
      this.notifPanelEl.hidden = true;
      return;
    }
    this._setHighfiveTargeting(false);
    if (this.signPanelEl) this.signPanelEl.hidden = true;
    if (this.jukeboxPanelEl) this.jukeboxPanelEl.hidden = true;
    this._toggleItemBox(false);
    if (this.seasonalGuideEl) this.seasonalGuideEl.hidden = true;
    if (this.speechPanelEl) this.speechPanelEl.hidden = true;
    this.notifPanelEl.hidden = false;
    this._markTutorialCounter('notifOpens');
    // 事前描画済みならそのまま見せる（変化があれば描き直す）
    this._prerenderNotifPanel(this._mentionsList());
    if (this.notifListEl) this.notifListEl.scrollTop = 0;
    this._markMentionsRead(this._mentionsList());
    this._syncNotifUi();
  }

  _markMentionsRead(list) {
    const pk = getCurrentPubkey(this.state || getAppState());
    if (!pk || !Array.isArray(list) || list.length === 0) return;
    const top = list[0];
    if (!top || !top.created_at) return;
    const stored = readMentionLastViewed(pk);
    if (top.created_at <= stored.at) return;
    const value = { at: top.created_at, id: top.id || '' };
    writeMentionLastViewed(value, pk);
    try {
      const tab = document.querySelector('.tab[data-tab="mentions"]');
      if (tab) tab.classList.remove('has-new-dot');
    } catch (_e) { }
    import('../../ui/setup/mention-blink.js')
      .then(m => { if (m && typeof m.setMentionBlink === 'function') m.setMentionBlink(false); })
      .catch(() => { });
    // 既読位置を kind:30078 で他端末へ同期する（通知タブと同じ経路）
    try {
      const appState = this.state || getAppState();
      if (appState) {
        import('../notifications/notification-sync.js')
          .then(m => {
            if (m && typeof m.scheduleMentionLastViewedPublish === 'function') {
              m.scheduleMentionLastViewedPublish(appState, value);
            }
          })
          .catch(() => { });
      }
    } catch (_e) { }
  }

  // 事前描画の要否判定キー。表示対象の顔ぶれ・作者プロフィールの
  // 取得状況が変わったときだけ描き直す。
  _notifRenderKey(list) {
    const state = this.state || getAppState();
    const visible = list.slice(0, 30);
    const profFlags = visible.map(ev => {
      const prof = state && state.profiles && ev.pubkey
        ? (state.profiles.get(ev.pubkey) || state.profiles.get(String(ev.pubkey).toLowerCase()))
        : null;
      return prof && prof.loaded ? '1' : '0';
    }).join('');
    const pk = getCurrentPubkey(state) || '';
    return [pk, visible.map(ev => ev.id).join(','), profFlags, this._notifHistLoading ? 'loading' : '', this._mentionsHistLoaded() ? 'hist' : ''].join('|');
  }

  _prerenderNotifPanel(list) {
    if (!this.notifListEl) return;
    if (this._notifRenderKey(list) === this._notifRenderedKey) return;
    this._renderNotifPanel();
  }

  // 通知履歴（通知タブ分）を取得済みか。live 新着だけの間は未取得扱い
  _mentionsHistLoaded() {
    try { return isFeedHistLoaded('mentions'); } catch (_e) { return false; }
  }

  // 履歴未取得の間は、一覧の下（空なら空表示の下）に取得ボタンを出す。
  // 取得中は読み込み中表示に差し替える。取得済みになったら出さない。
  _appendNotifFetchFooter() {
    if (!this.notifListEl || this._mentionsHistLoaded()) return;
    if (this._notifHistLoading) {
      const loading = document.createElement('p');
      loading.className = 'urouro-notif-loading';
      loading.setAttribute('aria-live', 'polite');
      loading.textContent = tr('urouro.notifications.loading');
      this.notifListEl.appendChild(loading);
      return;
    }
    const fetchBtn = document.createElement('button');
    fetchBtn.type = 'button';
    fetchBtn.className = 'urouro-notif-fetch-btn';
    fetchBtn.textContent = tr('urouro.notifications.fetchPast');
    fetchBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this._fetchPastNotifications();
    });
    this.notifListEl.appendChild(fetchBtn);
  }

  _renderNotifPanel() {
    if (!this.notifListEl) return;
    if (!getCurrentPubkey(this.state || getAppState()) || this._isReadOnly()) {
      this.notifListEl.replaceChildren();
      this._notifRenderedKey = null;
      this._notifHistLoadedRendered = null;
      return;
    }
    const state = this.state || getAppState();
    const sm = this.settingsManager || getSettingsManager();
    const list = this._mentionsList();
    this._notifPanelTopId = list.length ? list[0].id : '';
    this._notifRenderedKey = this._notifRenderKey(list);
    this._notifHistLoadedRendered = this._mentionsHistLoaded();
    this.notifListEl.replaceChildren();
    const visible = list.slice(0, 30);
    if (visible.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'urouro-notif-empty';
      empty.textContent = tr('urouro.notifications.empty');
      this.notifListEl.appendChild(empty);
      this._appendNotifFetchFooter();
      return;
    }
    const settings = getRenderSettingsWithUiState('mentions');
    const nip19 = getNip19();
    for (const ev of visible) {
      try {
        const node = renderEvent(
          state,
          ev,
          nip19,
          settings,
          sm,
          (targetEv, sym) => this._reactFromPlaza(targetEv, sym),
          (targetEv) => this._replyFromPlaza(targetEv),
          (targetEv) => repostEvent(state, targetEv),
          'mentions'
        );
        if (node) this.notifListEl.appendChild(node);
      } catch (_e) { }
    }
    // live 新着だけの間も、履歴未取得なら一覧の下に取得ボタンを出す
    this._appendNotifFetchFooter();
  }

  // 明示的に押されたときだけ、通知タブと同じ履歴取得を
  // oneshot で実行する。普段のパネルは手元分＋新着だけのまま。
  _fetchPastNotifications() {
    if (this._notifHistLoading) return;
    const pk = getCurrentPubkey(this.state || getAppState());
    if (!pk || this._isReadOnly()) return;
    if (this._mentionsHistLoaded()) return;
    const token = ++this._notifHistToken;
    this._notifHistLoading = true;
    // 過去分（自分の古いリアクション・Zapレシートの直接挿入含む）で
    // 点滅・ブラウザ通知が暴発しないよう、初期ロードと同じ抑制をかける
    try {
      if (typeof window !== 'undefined' && !window.__mentionsInitialLoading) {
        window.__mentionsInitialLoading = true;
        this._notifHistSuppressing = true;
      }
    } catch (_e) { }
    this._renderNotifPanel();
    const finish = () => this._finishNotifHistFetch(token, pk);
    // 完了通知が来ない経路（世代切替で確定が捨てられる等）でも
    // 読み込み中表示が残らないための保険
    this._notifHistTimer = setTimeout(finish, 15_000);
    try {
      // ユーザー操作起点なので通知タブと同じ優先度で取得する（購読数は増えない）
      setupSingleFeed('mentions', { onHistFinalize: finish, priority: true });
    } catch (_e) {
      finish();
    }
  }

  _cancelNotifHistFetch() {
    this._notifHistToken += 1;
    this._notifHistLoading = false;
    if (this._notifHistTimer) {
      clearTimeout(this._notifHistTimer);
      this._notifHistTimer = null;
    }
    if (this._notifHistSuppressing) {
      this._notifHistSuppressing = false;
      try { window.__mentionsInitialLoading = false; } catch (_e) { }
    }
  }

  _finishNotifHistFetch(token, pk) {
    if (token !== this._notifHistToken || !this._notifHistLoading) return;
    this._notifHistLoading = false;
    if (this._notifHistTimer) {
      clearTimeout(this._notifHistTimer);
      this._notifHistTimer = null;
    }
    if (this._notifHistSuppressing) {
      this._notifHistSuppressing = false;
      try { window.__mentionsInitialLoading = false; } catch (_e) { }
    }
    const currentPk = getCurrentPubkey(this.state || getAppState());
    if (currentPk !== pk) return;
    this._renderNotifPanel();
    // パネルを開いて見ている分は既読にして、バッジを残さない
    if (this.notifPanelEl && !this.notifPanelEl.hidden) {
      this._markMentionsRead(this._mentionsList());
    }
    this._syncNotifUi();
    this._ensureLiveSubscription();
  }

  // 履歴取得の oneshot に巻き込まれて live 購読が死んでいないか確認し、
  // 死んでいたら張り直す（バックフィル付きで取りこぼしも拾う）
  _ensureLiveSubscription() {
    if (!this.active) return;
    const state = this.state || getAppState();
    if (!state || !state.pool) return;
    const keys = Array.isArray(this._liveSubKeys) ? this._liveSubKeys : [];
    const alive = keys.length > 0 && keys.every(key => hasSubscriptionKey(state, key));
    if (!alive) this._resubscribe({ backfill: true });
  }

  // --- 広場の履歴 ---
  // 入場後に広場で表示した kind:1（吹き出しに出た分と、入場直後の
  // バックフィルで人を復元した分）を端末ローカルに蓄積して出す。
  // 新規購読・履歴取得はしない。タブを離れても保持し、再入場で続きが積まれる。

  // --- 吹き出し自動読み上げ（Web Speech API） ---
  _clearSpeechLongPress() {
    if (this._speechLongPressTimer) {
      clearTimeout(this._speechLongPressTimer);
      this._speechLongPressTimer = null;
    }
  }

  _formatSpeechRateLabel(rate) {
    return `${Number(rate).toFixed(2).replace(/0$/, '')}×`;
  }

  _speechUiLang() {
    return this._speechFallbackLang().startsWith('en') ? 'en' : 'ja';
  }

  _syncSpeechPanelUi() {
    if (!this.speechPanelEl || !this._speech) return;
    if (this.speechPanelTitleEl) this.speechPanelTitleEl.textContent = tr('urouro.speech.settingsTitle');
    if (this.speechVolumeLabelEl) this.speechVolumeLabelEl.textContent = tr('urouro.speech.volume');
    if (this.speechRateLabelEl) this.speechRateLabelEl.textContent = tr('urouro.speech.rate');
    if (this.speechVoiceLabelEl) this.speechVoiceLabelEl.textContent = tr('urouro.speech.voice');
    if (this.speechPreviewBtnEl) this.speechPreviewBtnEl.textContent = tr('urouro.speech.preview');
    if (this.speechResetBtnEl) this.speechResetBtnEl.textContent = tr('urouro.speech.reset');
    const volumePct = Math.round(this._speech.volume * 100);
    if (this.speechVolumeInputEl) this.speechVolumeInputEl.value = String(volumePct);
    if (this.speechVolumeValueEl) this.speechVolumeValueEl.textContent = `${volumePct}%`;
    if (this.speechRateInputEl) this.speechRateInputEl.value = String(this._speech.rate);
    if (this.speechRateValueEl) this.speechRateValueEl.textContent = this._formatSpeechRateLabel(this._speech.rate);

    if (this.speechVoiceFieldEl && this.speechVoiceSelectEl) {
      const uiLang = this._speechUiLang();
      const candidates = this._speech.getAvailableVoices(uiLang);
      if (candidates.length <= 1) {
        this.speechVoiceFieldEl.hidden = true;
      } else {
        this.speechVoiceFieldEl.hidden = false;
        const autoLabel = tr('urouro.speech.voiceAuto');
        const sig = `${uiLang}|${autoLabel}|${candidates.map(v => `${v.voiceURI || v.name}:${v.name}`).join('\n')}`;
        if (this._speechVoiceSig !== sig) {
          this._speechVoiceSig = sig;
          this.speechVoiceSelectEl.replaceChildren();
          const autoOpt = document.createElement('option');
          autoOpt.value = '';
          autoOpt.textContent = autoLabel;
          this.speechVoiceSelectEl.appendChild(autoOpt);
          for (const voice of candidates) {
            const opt = document.createElement('option');
            opt.value = voice.voiceURI || voice.name;
            opt.textContent = voice.name;
            this.speechVoiceSelectEl.appendChild(opt);
          }
        }
        const saved = this._speech.getVoice(uiLang);
        const hasSaved = saved && candidates.some(v => (v.voiceURI || v.name) === saved);
        this.speechVoiceSelectEl.value = hasSaved ? saved : '';
      }
    }
  }

  _toggleSpeechPanel(force) {
    if (!this.speechPanelEl) return;
    const supported = !!(this._speech && this._speech.isSupported());
    if (!supported) {
      this.speechPanelEl.hidden = true;
      return;
    }
    const next = typeof force === 'boolean' ? force : this.speechPanelEl.hidden;
    if (next) {
      this._setHighfiveTargeting(false);
      if (this.signPanelEl) this.signPanelEl.hidden = true;
      if (this.jukeboxPanelEl) this.jukeboxPanelEl.hidden = true;
      if (this.notifPanelEl) this.notifPanelEl.hidden = true;
      if (this.seasonalGuideEl) this.seasonalGuideEl.hidden = true;
      this._toggleItemBox(false);
      this._syncSpeechPanelUi();
    }
    this.speechPanelEl.hidden = !next;
  }

  _previewBubbleSpeech() {
    if (!this._speech || !this._speech.isSupported()) return;
    this._speech.preview({
      text: tr('urouro.speech.previewSample'),
      lang: this._speechFallbackLang()
    });
  }

  _syncSpeechUi() {
    if (!this.speechBtnEl) return;
    const supported = !!(this._speech && this._speech.isSupported());
    this.speechBtnEl.hidden = !supported;
    if (!supported && this.speechPanelEl) this.speechPanelEl.hidden = true;
    const enabled = supported && this._speech.enabled;
    const speaking = enabled && this._speech.speaking;
    setPlazaIcon(this.speechBtnEl, enabled ? 'icon/voice-on.png' : 'icon/voice-off.png');
    this.speechBtnEl.classList.toggle('is-active', enabled);
    this.speechBtnEl.classList.toggle('is-speaking', speaking);
    this.speechBtnEl.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    this.speechBtnEl.title = tr('urouro.speech.titleHint');
    this.speechBtnEl.setAttribute('aria-label', tr('urouro.speech.title'));
    this._syncSpeechPanelUi();
  }

  _speechFallbackLang() {
    try {
      const docLang = typeof document !== 'undefined' && document.documentElement
        ? String(document.documentElement.lang || '').toLowerCase()
        : '';
      if (docLang.startsWith('en')) return 'en-US';
    } catch (_e) { }
    return 'ja-JP';
  }

  _toggleBubbleSpeech(force) {
    if (!this._speech || !this._speech.isSupported()) return;
    const next = typeof force === 'boolean' ? force : !this._speech.enabled;
    if (!next) {
      this._speech.setEnabled(false);
      this._syncSpeechUi();
      return;
    }

    const now = Date.now();
    const fallbackLang = this._speechFallbackLang();
    const visibleItems = [];
    if (this.engine && this.engine.avatars) {
      for (const av of this.engine.avatars.values()) {
        const speech = av && av.speech;
        const ev = speech && speech.event;
        if (!ev || ev.kind !== 1 || speech.expiresAt <= now) continue;
        const text = formatSpeechText(ev.content, ev.tags);
        if (!text) continue;
        visibleItems.push({
          createdAt: speech.createdAt || 0,
          eventId: ev.id,
          text,
          pubkey: ev.pubkey || '',
          lang: detectSpeechLang(text, fallbackLang)
        });
      }
      visibleItems.sort((a, b) => a.createdAt - b.createdAt);
    }

    this._speech.setEnabled(true, { unlock: visibleItems.length === 0 });
    for (const item of visibleItems) {
      this._speech.enqueue({
        eventId: item.eventId,
        text: item.text,
        pubkey: item.pubkey,
        lang: item.lang
      });
    }
    this._syncSpeechUi();
  }

  _enqueueBubbleSpeech(ev) {
    if (!this.active || !this._speech || !this._speech.enabled || !ev || ev.kind !== 1) return;
    const text = formatSpeechText(ev.content, ev.tags);
    if (!text) return;
    const lang = detectSpeechLang(text, this._speechFallbackLang());
    this._speech.enqueue({
      eventId: ev.id,
      text,
      pubkey: ev.pubkey || '',
      lang
    });
  }

  // エンジンへ渡す入口を一本化し、受け付けられた kind:1 を履歴に積む
  _handleEngineEvent(ev, nowMs) {
    if (!this.engine) return false;
    const accepted = this.engine.handleEvent(ev, nowMs);
    if (accepted && ev && ev.kind === 1 && ev.id) {
      this._recordPlazaHistory(ev);
      if (!ev.__backfill && !this.engine._backgroundMode) {
        const av = this.engine.avatars && this.engine.avatars.get(ev.pubkey);
        if (av && av.speech && av.speech.eventId === ev.id) {
          this._enqueueBubbleSpeech(ev);
        }
      }
    }
    return accepted;
  }

  _recordPlazaHistory(ev) {
    if (this._plazaHistoryIds.has(ev.id)) return;
    this._plazaHistoryIds.add(ev.id);
    // __backfill 等の内部フラグは持ち込まない
    const { __backfill, __localPublished, ...clean } = ev;
    this._plazaHistory.push(clean);
    // 新しい順に上限50件。古い分から落とす
    this._plazaHistory.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
    if (this._plazaHistory.length > 50) {
      const dropped = this._plazaHistory.splice(50);
      for (const old of dropped) this._plazaHistoryIds.delete(old.id);
    }
    // 開いている間に新着が来たら、先頭付近を見ているときだけ追従する
    if (this.historyPanelEl && !this.historyPanelEl.hidden
      && this.historyListEl && this.historyListEl.scrollTop < 40) {
      this._renderHistoryPanel();
    }
  }

  _defaultHistoryHeight(stageH) {
    return stageH > 0 ? stageH / 2 - UROURO_HISTORY_BOTTOM : UROURO_HISTORY_MIN_HEIGHT;
  }

  _clampHistoryHeight(height, stageH) {
    const max = stageH > 0
      ? Math.max(UROURO_HISTORY_MIN_HEIGHT, stageH - UROURO_HISTORY_BOTTOM - UROURO_HISTORY_TOP_RESERVE)
      : Math.max(UROURO_HISTORY_MIN_HEIGHT, height);
    return Math.min(max, Math.max(UROURO_HISTORY_MIN_HEIGHT, height));
  }

  _applyHistoryHeight(height) {
    if (!this.historyPanelEl) return;
    const stageH = this.stageEl ? this.stageEl.clientHeight : 0;
    this._historyHeight = this._clampHistoryHeight(height, stageH);
    this.historyPanelEl.style.height = `${this._historyHeight}px`;
  }

  _loadHistoryHeight() {
    try {
      const saved = Number(localStorage.getItem(UROURO_HISTORY_HEIGHT_KEY));
      if (Number.isFinite(saved) && saved > 0) this._applyHistoryHeight(saved);
    } catch (_e) { }
  }

  _saveHistoryHeight() {
    if (this._historyHeight == null) return;
    try { localStorage.setItem(UROURO_HISTORY_HEIGHT_KEY, String(Math.round(this._historyHeight))); } catch (_e) { }
  }

  _startHistoryDrag(e) {
    if (!this.historyPanelEl || this.historyPanelEl.hidden) return;
    e.preventDefault();
    e.stopPropagation();
    const stageH = this.stageEl ? this.stageEl.clientHeight : 0;
    const rectH = this.historyPanelEl.getBoundingClientRect
      ? this.historyPanelEl.getBoundingClientRect().height : 0;
    this._historyDrag = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startHeight: rectH > 0 ? rectH : (this._historyHeight ?? this._defaultHistoryHeight(stageH))
    };
    try { this.historyHandleEl.setPointerCapture(e.pointerId); } catch (_e) { }
  }

  _moveHistoryDrag(e) {
    const drag = this._historyDrag;
    if (!drag || (drag.pointerId != null && e.pointerId !== drag.pointerId)) return;
    e.preventDefault();
    e.stopPropagation();
    this._applyHistoryHeight(drag.startHeight + (drag.startY - e.clientY));
  }

  _endHistoryDrag(e) {
    const drag = this._historyDrag;
    if (!drag || (drag.pointerId != null && e.pointerId !== drag.pointerId)) return;
    e.preventDefault();
    e.stopPropagation();
    this._historyDrag = null;
    this._saveHistoryHeight();
  }

  _toggleHistoryPanel(force) {
    if (!this.historyPanelEl) return;
    const open = typeof force === 'boolean' ? force : this.historyPanelEl.hidden;
    if (this.historyBtnEl) {
      this.historyBtnEl.classList.toggle('is-active', open);
      this.historyBtnEl.setAttribute('aria-pressed', open ? 'true' : 'false');
    }
    if (!open) {
      this.historyPanelEl.hidden = true;
      return;
    }
    this._setHighfiveTargeting(false);
    this.historyPanelEl.hidden = false;
    this._markTutorialCounter('historyOpens');
    if (this._historyHeight != null) this._applyHistoryHeight(this._historyHeight);
    this._renderHistoryPanel();
    if (this.historyListEl) this.historyListEl.scrollTop = 0;
  }

  _renderHistoryPanel() {
    if (!this.historyListEl) return;
    this.historyListEl.replaceChildren();
    if (this._plazaHistory.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'urouro-history-empty';
      empty.textContent = tr('urouro.history.empty');
      this.historyListEl.appendChild(empty);
      return;
    }
    for (const ev of this._plazaHistory) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'urouro-history-row';
      row.dataset.eventId = ev.id;
      // 投稿者ごとの色（アバターの体の色と同じ生成）
      row.style.color = pubkeyToPastelColor(ev.pubkey).bodyBg;
      const time = document.createElement('span');
      time.className = 'urouro-history-time';
      const d = new Date((ev.created_at || 0) * 1000);
      time.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      const text = document.createElement('span');
      text.className = 'urouro-history-text';
      const nameEl = document.createElement('span');
      nameEl.className = 'urouro-history-name';
      const name = this._resolveProfile(ev.pubkey).name.replace(/^📛 /, '');
      nameEl.textContent = name;
      const sep = document.createElement('span');
      sep.className = 'urouro-history-sep';
      sep.textContent = ': ';
      const bodyEl = document.createElement('span');
      bodyEl.className = 'urouro-history-body';
      const cwTag = Array.isArray(ev.tags) ? ev.tags.find(tag => Array.isArray(tag) && tag[0] === 'content-warning') : null;
      let body;
      if (cwTag) {
        const cwReason = cwTag[1] ? String(cwTag[1]).trim() : '';
        body = cwReason ? `⚠️ CW: ${cwReason.slice(0, 32)}` : '⚠️ CW';
      } else {
        body = String(ev.content || '').replace(/\s+/g, ' ').trim();
      }
      bodyEl.textContent = body;
      row.title = `${name}: ${body}`;
      text.appendChild(nameEl);
      text.appendChild(sep);
      text.appendChild(bodyEl);
      row.appendChild(time);
      row.appendChild(text);
      row.addEventListener('click', () => this._openEvent(ev));
      this.historyListEl.appendChild(row);
    }
  }

  // 広場からリアクションした扱い（実績・アクション・モーダルを閉じて飛翔を見せる）
  async _reactFromPlaza(targetEv, sym) {
    const state = this.state || getAppState();
    const ok = await reactToEvent(state, targetEv, sym);
    if (ok) {
      const ach = this._ensureAchievements();
      if (ach) {
        ach.counters.plazaReacts = (ach.counters.plazaReacts || 0) + 1;
        this._saveAchievements();
      }
      this._countScopeActivity();
      this._countPlayActivity();
      this._performAction('react');
      this._checkAchievements();
      // うろうろから開いたときだけ、リアクションが飛んでいく動きを
      // 見られるようモーダルを閉じる（失敗時は開いたまま）
      const modal = document.getElementById('eventModal');
      if (modal && !modal.hidden) {
        const closeBtn = modal.querySelector('#eventModalClose');
        if (closeBtn) closeBtn.click();
        else modal.hidden = true;
      }
    }
    return ok;
  }

  _replyFromPlaza(targetEv) {
    const state = this.state || getAppState();
    const modal = document.getElementById('eventModal');
    if (modal) modal.hidden = true;
    if (this.notifPanelEl) this.notifPanelEl.hidden = true;
    this._toggleHistoryPanel(false);
    setReplyTarget(state, targetEv, getNip19());
  }

  _openEvent(ev) {
    if (!ev) return;
    // コインイベント中はイベント詳細を開かない（吹き出しタップ等の
    // アバタータップ以外の経路も含め、広場を覆わせない）
    if (this._isCoinEventActive()) return;
    const state = this.state || getAppState();
    const sm = this.settingsManager || getSettingsManager();
    const nip19 = getNip19();
    try {
      showEventModal(
        ev,
        state,
        nip19,
        (targetEv, sym) => this._reactFromPlaza(targetEv, sym),
        (targetEv) => this._replyFromPlaza(targetEv),
        (targetEv) => repostEvent(state, targetEv),
        (sm && sm.settings) || {},
        sm
      );
    } catch (_e) { }
  }

  _openProfile(pubkey) {
    if (!pubkey) return;
    // コインイベント中はプロフィール画面を開かない（同上）
    if (this._isCoinEventActive()) return;
    try {
      if (typeof window !== 'undefined' && typeof window.showProfileModalProxy === 'function') {
        window.showProfileModalProxy(pubkey);
      }
    } catch (_e) { }
  }

  _resetStageAndResubscribe() {
    if (this._speech) {
      this._speech.clearQueue();
    }
    if (this.engine) {
      this.engine.reset(Date.now());
    }
    if (this.renderer) {
      this.renderer.clear();
    }
    this._syncUiAfterStep(true);
    if (this.active) {
      this._resubscribe({ backfill: true });
    }
  }

  // ホーム/グローバル切替やリレー変更では、今いる人を消さずに購読先だけ変える。
  // 直近90秒のバックフィルで、切り替え先で最近投稿した人も合流する。
  _keepStageAndResubscribe() {
    if (this._speech) {
      this._speech.clearQueue();
    }
    this._syncUiAfterStep(true);
    if (this.active) {
      this._resubscribe({ backfill: true });
    }
  }

  _buildSubscriptionSpec(backfill = false) {
    const state = this.state || getAppState();
    const sm = this.settingsManager || getSettingsManager();
    // バックフィル時は直近90秒、通常購読でも端末間の時計ズレに備えて直近60秒を余裕として取る
    const since = Math.floor(Date.now() / 1000) - (backfill ? 90 : 60);
    const limitPart = { limit: backfill ? 100 : 20 };
    const myPubkey = getCurrentPubkey(state);
    const follows = (state && state.feeds && state.feeds.home && Array.isArray(state.feeds.home.follows))
      ? state.feeds.home.follows
      : [];
    const authors = Array.from(new Set([...follows, ...(myPubkey ? [myPubkey] : [])].filter(Boolean)));
    const readRelays = getReadRelays(state.relays) || [];
    const homeFilters = authors.length > 0
      ? [
          { kinds: [1, 7, ...UROURO_ACTION_KINDS], authors: authors.slice(0, 500), since, ...limitPart },
          ...(myPubkey ? [{ kinds: [1, 7, ...UROURO_ACTION_KINDS], '#p': [myPubkey], since, ...limitPart }] : [])
        ]
      : [];

    if (this.source === 'home') {
      if (!homeFilters.length) {
        return { ready: false, reason: myPubkey ? 'waiting-follows' : 'no-follows', filters: [], relays: [] };
      }
      return { ready: readRelays.length > 0, reason: readRelays.length > 0 ? 'ok' : 'no-relays', filters: homeFilters, relays: readRelays };
    }

    const globalRelays = sm ? (resolveGlobalRelays(sm, state.relays) || []) : [];
    const globalMergeHome = sm
      ? (typeof sm.get === 'function' ? sm.get('globalMergeHome') === true : !!(sm.settings && sm.settings.globalMergeHome))
      : false;

    if (globalRelays.length === 0) {
      if (globalMergeHome && homeFilters.length > 0) {
        return {
          ready: readRelays.length > 0,
          reason: readRelays.length > 0 ? 'ok' : 'no-relays',
          filters: homeFilters,
          relays: readRelays,
          fromHomeMerge: true
        };
      }
      return {
        ready: readRelays.length > 0,
        reason: readRelays.length > 0 ? 'ok' : 'no-relays',
        filters: [{ kinds: [1, 7, ...UROURO_ACTION_KINDS], since, ...limitPart }],
        relays: readRelays
      };
    }

    const shouldMergeHome = !!(globalMergeHome && homeFilters.length > 0 && readRelays.length > 0);
    return {
      ready: true,
      reason: 'ok',
      filters: [{ kinds: [1, 7, ...UROURO_ACTION_KINDS], since, ...limitPart }],
      relays: globalRelays,
      homeMergeFilters: shouldMergeHome ? homeFilters : [],
      homeMergeRelays: shouldMergeHome ? readRelays : []
    };
  }

  _clearPoolRetry() {
    if (this._poolRetryTimer) {
      clearTimeout(this._poolRetryTimer);
      this._poolRetryTimer = null;
    }
  }

  _unsubscribe() {
    this._clearPoolRetry();
    const list = Array.isArray(this._unsubs) ? [...this._unsubs] : [];
    if (typeof this._unsub === 'function' && !list.includes(this._unsub)) {
      list.push(this._unsub);
    }
    for (const unsub of list) {
      if (typeof unsub === 'function') {
        try { unsub(); } catch (_e) { }
      }
    }
    this._unsubs = [];
    this._unsub = null;
    this._liveSubKeys = [];
  }

  _resubscribe(options = {}) {
    this._unsubscribe();
    if (!this.active) return;

    const state = this.state || getAppState();
    this.state = state;
    if (!state) return;

    if (!state.pool) {
      if (this._poolRetryCount < 30) {
        this._poolRetryCount += 1;
        this._poolRetryTimer = setTimeout(() => this._resubscribe(options), 250);
      }
      return;
    }
    this._poolRetryCount = 0;

    const backfill = !!(options && options.backfill);
    if (backfill && this.engine) {
      this.engine.beginBackfill(Date.now(), 90);
      this._lastBackfillAt = Date.now();
    }
    const spec = this._buildSubscriptionSpec(backfill);
    this._syncEmptyAndStatus(true);
    if (!spec.ready || !spec.filters.length || !spec.relays.length) {
      return;
    }

    const unsubs = [];
    const liveSubKeys = ['urouro_live'];
    const primaryUnsub = subOnce(
      state,
      'urouro_live',
      spec.filters,
      (ev) => this._handleIncomingEvent(ev, { fromHomeMerge: !!spec.fromHomeMerge }),
      spec.relays
    );
    if (typeof primaryUnsub === 'function') {
      unsubs.push(primaryUnsub);
    }
    if (Array.isArray(spec.homeMergeRelays) && spec.homeMergeRelays.length > 0 && Array.isArray(spec.homeMergeFilters) && spec.homeMergeFilters.length > 0) {
      liveSubKeys.push('urouro_live_home');
      const homeMergeUnsub = subOnce(
        state,
        'urouro_live_home',
        spec.homeMergeFilters,
        (ev) => this._handleIncomingEvent(ev, { fromHomeMerge: true }),
        spec.homeMergeRelays
      );
      if (typeof homeMergeUnsub === 'function') {
        unsubs.push(homeMergeUnsub);
      }
    }
    this._unsubs = unsubs;
    this._unsub = unsubs[0] || null;
    this._liveSubKeys = liveSubKeys;
  }

  _handleIncomingEvent(ev, options = {}) {
    if (!this.active || !ev || !this.engine) return;
    const state = this.state || getAppState();
    const sm = this.settingsManager || getSettingsManager();
    const settings = (sm && sm.settings) || {};

    try {
      const mute = evaluateMuteState(state, ev.pubkey, ev.content || '', settings, ev);
      if (mute && mute.isMuted && mute.muteApply) return;
    } catch (_e) { }

    const fromHomeMerge = !!(options && options.fromHomeMerge);
    if (this.source === 'global' && !fromHomeMerge && ev.kind === 1) {
      try {
        if (!shouldDisplayGlobalEvent(ev, state, sm)) return;
      } catch (_e) { }
    }

    if (ev.kind === 1) {
      try { cacheEvent(state, ev); } catch (_e) { }
    }

    // 10秒より古い投稿はバックフィル扱い（吹き出し・音なしで人の復元だけする）
    const nowMs = Date.now();
    const isOld = typeof ev.created_at === 'number' && ev.created_at < Math.floor(nowMs / 1000) - 10;
    const engineEv = isOld ? { ...ev, __backfill: true } : ev;
    if (this._handleEngineEvent(engineEv, nowMs)) {
      if (this._rafId != null && this._rafTicked) {
        this._pendingProfilesRefresh = true;
        this._pendingIncomingSync = true;
      } else {
        this._requestProfilesForAvatars();
        this._syncUiAfterStep();
      }
    }
  }

  // 広場の空気音（吹き出し・到着・太る・周回開始）とアクション音
  // （ジャンプ・手を振る・ハイタッチ・クラッカー・花火・焚き火・ぼよーん反発）。
  // 空気音は自分関連だと publish / notify /
  // react 等の既存音が鳴るためここでは鳴らさない（例外: notify を切っている人への
  // 自分宛て周回音の代替）。アクション音は自分の分も鳴らす。
  // タブ表示中のみ・間引き・人ごとの音程。
  _playUrouroSound(kind, pubkey, detail = null) {
    try {
      if (!this.active) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const pk = String(pubkey || '').toLowerCase();
      if (!pk) return;
      const myPubkey = getCurrentPubkey(this.state || getAppState());
      const fromPk = detail && detail.fromPubkey ? String(detail.fromPubkey).toLowerCase() : '';

      if (kind === 'urouroStep') {
        // 足音: 自分は少し大きめ、他人は画面中心に近い人だけ小さく。
        // 同時に鳴らすのは2声まで（直近120ms以内の発音数で制限）
        const nowStep = Date.now();
        this._stepVoices = (this._stepVoices || []).filter(at => nowStep - at < 120);
        const isSelf = myPubkey && pk === myPubkey;
        let volumeScale = 0;
        if (isSelf) {
          volumeScale = 0.32;
        } else if (detail && this.engine) {
          const cx = this.engine.width / 2;
          const cy = this.engine.height / 2;
          const dist = Math.hypot(detail.x - cx, detail.y - cy);
          const maxDist = Math.hypot(cx, cy) || 1;
          volumeScale = Math.max(0, 0.22 * (1 - dist / maxDist));
          if (volumeScale < 0.05) return;
        }
        if (!isSelf && this._stepVoices.length >= 2) return;
        this._stepVoices.push(nowStep);
        playFamicomSfx(kind, {
          pitch: sfxPitchForPubkey(pk) * (isSelf ? 0.9 : 1),
          volumeScale
        });
        return;
      }
      if (kind === 'urouroJump' || kind === 'urouroWave' || kind === 'urouroHighfive' || kind === 'urouroClap') {
        // アクション音: 自分のアクション（ハイタッチはされた側も）は確実に、
        // 他人の分は人数が多いとき間引く。人ごとの音程で誰の音か分かるように
        const targetPk = detail && detail.targetPubkey ? String(detail.targetPubkey).toLowerCase() : '';
        const isSelf = !!(myPubkey && (pk === myPubkey || targetPk === myPubkey));
        const nowAction = Date.now();
        if (!isSelf) {
          const minIntervalMs = kind === 'urouroJump' ? 250 : kind === 'urouroWave' ? 400 : 300;
          if (nowAction - (this._lastSoundAt[kind] || 0) < minIntervalMs) return;
        }
        this._lastSoundAt[kind] = nowAction;
        playFamicomSfx(kind, {
          pitch: sfxPitchForPubkey(pk),
          volumeScale: isSelf
            ? (kind === 'urouroHighfive' ? 0.7 : 0.55)
            : (kind === 'urouroHighfive' ? 0.55 : 0.4)
        });
        return;
      }
      if (kind === 'urouroOmikuji') {
        // おみくじ: 箱を振るカラカラ＋結果のチャイム（凶だけ締めが低い）。
        // 自分が引いた分は確実に、他人の分は間引いて控えめに
        const isSelf = !!(myPubkey && pk === myPubkey);
        const nowOmikuji = Date.now();
        if (!isSelf && nowOmikuji - (this._lastSoundAt[kind] || 0) < 600) return;
        this._lastSoundAt[kind] = nowOmikuji;
        const sfxKind = detail && detail.omikujiResult === 'kyou'
          ? 'urouroOmikujiKyou' : 'urouroOmikuji';
        playFamicomSfx(sfxKind, { volumeScale: isSelf ? 0.6 : 0.4 });
        return;
      }
      if (kind === 'urouroAnchorDash') {
        // アンカー直線移動の上昇スイープ。自分の分は確実に、他人の分は間引く
        const isSelf = !!(myPubkey && pk === myPubkey);
        const nowDash = Date.now();
        if (!isSelf && nowDash - (this._lastSoundAt[kind] || 0) < 400) return;
        this._lastSoundAt[kind] = nowDash;
        playFamicomSfx(kind, { volumeScale: isSelf ? 0.5 : 0.35 });
        return;
      }
      if (kind === 'urouroSnowball') {
        // 雪玉が当たった「ぽふ」: 固定の物音。当てた人・当たった人が自分なら
        // 確実に、他人同士は間引いて控えめに
        const targetPk = detail && detail.targetPubkey ? String(detail.targetPubkey).toLowerCase() : '';
        const isSelf = !!(myPubkey && (pk === myPubkey || targetPk === myPubkey));
        const nowSnow = Date.now();
        if (!isSelf && nowSnow - (this._lastSoundAt[kind] || 0) < 400) return;
        this._lastSoundAt[kind] = nowSnow;
        playFamicomSfx(kind, { volumeScale: isSelf ? 0.55 : 0.4 });
        return;
      }
      if (kind === 'urouroBounce') {
        // 走り回る衝突のぼよーん: 人ごとの音程なしの固定の物音。
        // 自分が当事者なら短めの間隔で確実に、他人同士は長めに間引く。
        // 音量は衝突の強さ（strength 0〜1）でスケールし、他人分は控えめに
        const aPk = detail && detail.aPubkey ? String(detail.aPubkey).toLowerCase() : '';
        const cPk = detail && detail.cPubkey ? String(detail.cPubkey).toLowerCase() : '';
        const isSelf = !!(myPubkey && (aPk === myPubkey || cPk === myPubkey));
        const nowBounce = Date.now();
        const minIntervalMs = isSelf ? 250 : 500;
        if (nowBounce - (this._lastSoundAt[kind] || 0) < minIntervalMs) return;
        this._lastSoundAt[kind] = nowBounce;
        const strength = detail && typeof detail.strength === 'number'
          ? Math.min(1, Math.max(0, detail.strength)) : 0.5;
        const volumeScale = 0.3 + 0.3 * strength;
        playFamicomSfx(kind, { volumeScale: isSelf ? volumeScale : Math.min(0.45, volumeScale) });
        return;
      }
      if (kind === 'urouroCracker' || kind === 'urouroFireworks' || kind === 'urouroBonfire') {
        // 消費アイテムの物音: 人ごとの音程は付けず固定。自分の分は確実に、
        // 他人の分は同時多発しうるのでやや長めの間隔で間引き、音量は控えめに
        const isSelf = !!(myPubkey && pk === myPubkey);
        const nowFx = Date.now();
        const minIntervalMs = kind === 'urouroFireworks' ? 900 : kind === 'urouroCracker' ? 600 : 500;
        if (!isSelf && nowFx - (this._lastSoundAt[kind] || 0) < minIntervalMs) return;
        this._lastSoundAt[kind] = nowFx;
        playFamicomSfx(kind, { volumeScale: isSelf ? 0.6 : 0.45 });
        return;
      }
      if (kind === 'urouroReact') {
        // 自分が送ったリアクションは react 音が既に鳴っている
        if (myPubkey && fromPk === myPubkey) return;
        // 自分宛ては notify 音が鳴る。notify を切っている人には代替で鳴らす
        if (myPubkey && pk === myPubkey && isFamicomSfxKindEnabled('notify')) return;
      } else if (myPubkey && pk === myPubkey) {
        return;
      }

      const now = Date.now();
      const minIntervalMs = kind === 'urouroArrive' ? 500 : kind === 'urouroReact' ? 300 : 350;
      if (now - (this._lastSoundAt[kind] || 0) < minIntervalMs) return;
      if (kind === 'urouroBubble' || kind === 'urouroGrow') {
        // 同じ人の連投では吹き出し音・太る音を連打しない
        const key = `${kind}:${pk}`;
        if (now - (this._lastPersonSoundAt.get(key) || 0) < 4000) return;
        this._lastPersonSoundAt.set(key, now);
        if (this._lastPersonSoundAt.size > 400) {
          for (const [k, at] of this._lastPersonSoundAt) {
            if (now - at >= 4000) this._lastPersonSoundAt.delete(k);
          }
        }
      }
      this._lastSoundAt[kind] = now;
      const pitchPk = kind === 'urouroReact' && fromPk ? fromPk : pk;
      playFamicomSfx(kind, {
        pitch: sfxPitchForPubkey(pitchPk) * (kind === 'urouroGrow' ? 0.8 : 1),
        volumeScale: kind === 'urouroArrive' ? 0.8 : kind === 'urouroBubble' ? 0.6 : 0.5
      });
    } catch (_e) { }
  }

  _syncEmptyAndStatus(force = false) {
    if (!this.engine) return;
    // 退場中（外へ歩いていく途中）は人数に数えない
    // うろうろ中 = 直近 RETURN_GRACE_MS（5分）以内に広場アクションを送った人。
    // 相手環境でアクションした人も「今アクションしてる人」として数える
    // （アバターは pubkey で一意なので二重には数えない）
    const nowMs = Date.now();
    let count = 0;
    let activeCount = 0;
    for (const av of this.engine.avatars.values()) {
      if (av.state === 'leaving') continue;
      count += 1;
      if (av.lastSentActionAt && nowMs - av.lastSentActionAt <= RETURN_GRACE_MS) {
        activeCount += 1;
      }
    }
    const state = this.state;

    let emptyKey = 'waiting';
    let showSwitchBtn = false;
    if (count === 0 && this.source === 'home') {
      const homeFeed = state && state.feeds && state.feeds.home;
      if (!homeFeed || homeFeed.follows == null) {
        emptyKey = 'loadingFollows';
      } else if (Array.isArray(homeFeed.follows) && homeFeed.follows.length === 0) {
        emptyKey = 'noFollows';
        showSwitchBtn = true;
      }
    }

    const statusSig = `${activeCount}`;
    if (force || this._lastStatusCount !== statusSig) {
      this._lastStatusCount = statusSig;
      if (this.statusTextEl) {
        this.statusTextEl.textContent = tr('urouro.count', { count: activeCount });
      }
      if (this.statusBadgeEl) {
        this.statusBadgeEl.title = tr('urouro.activeCount', { count: activeCount });
      }
    }

    const emptySig = `${count > 0 ? 'has' : emptyKey}:${showSwitchBtn}`;
    if (force || this._lastEmptyState !== emptySig) {
      this._lastEmptyState = emptySig;
      if (this.emptyHintEl) {
        this.emptyHintEl.hidden = count > 0;
      }
      if (this.emptyTextEl) {
        if (emptyKey === 'loadingFollows') this.emptyTextEl.textContent = tr('urouro.loadingFollows');
        else if (emptyKey === 'noFollows') this.emptyTextEl.textContent = tr('urouro.noFollows');
        else this.emptyTextEl.textContent = tr('urouro.waiting');
      }
      if (this.emptySwitchBtn) {
        this.emptySwitchBtn.hidden = !showSwitchBtn;
      }
    }
  }

  _syncUiAfterStep(force = false) {
    if (this.renderer && this.engine) {
      const sumoStatus = this._sumoPlazaStatus();
      const sumoSig = [...sumoStatus].map(([pk, v]) => `${pk}:${v}`).join(',');
      if (this._sumoPlazaSig !== sumoSig) {
        this._sumoPlazaSig = sumoSig;
        this.renderer.setSumoStatus(sumoStatus);
      }
      this.renderer.sync(this.engine);
      if (this._highfiveTargeting) {
        const self = this._equipmentPubkey
          ? this.engine.avatars.get(this._equipmentPubkey) : null;
        // 太いほどハイタッチで選べる範囲が広い（範囲の円も合わせて広げる。画面比率でも変わる）
        const highfiveRange = this._highfiveRangeFor(self);
        if (this.highfiveRangeEl) {
          if (self) {
            const sig = `${self.x.toFixed(1)}:${self.y.toFixed(1)}:${highfiveRange}`;
            if (this._hfRangeSig !== sig) {
              this._hfRangeSig = sig;
              this.highfiveRangeEl.style.left = `${self.x}px`;
              this.highfiveRangeEl.style.top = `${self.y}px`;
              this.highfiveRangeEl.style.width = `${highfiveRange * 2}px`;
              this.highfiveRangeEl.style.height = `${highfiveRange * 2}px`;
            }
          }
          // 位置と大きさを決めてから出す（既定位置・既定色の一瞬の表示を防ぐ）
          this.highfiveRangeEl.hidden = !self;
        }
        for (const [pk, entry] of this.renderer.avatarEntries) {
          const av = this.engine.avatars.get(pk);
          const near = !!(self && av && pk !== this._equipmentPubkey
            && Math.hypot(self.x - av.x, self.y - av.y) <= highfiveRange);
          if (entry._hfNear !== near) {
            entry._hfNear = near;
            entry.charBtn.classList.toggle('is-highfive-near', near);
          }
        }
      }
    }
    this._syncEmptyAndStatus(force);
    this._syncCoinEventHud();
  }

  _startLoop() {
    if (this._rafId != null || !this.active) return;
    if (typeof requestAnimationFrame !== 'function') return;

    const tick = (ts) => {
      if (!this.active) {
        this._rafId = null;
        return;
      }
      try {
        this._rafTicked = true;
        // 電池対策: 30fps に落とす（広場の動きはこれで十分滑らか）。
        // 混雑時の発熱対策は腕の更新の間引きで行い、fps は落とさない
        const frameIntervalMs = frameIntervalMsFor(this.engine ? this.engine.avatars.size : 0);
        if (this._lastFrameTs && ts - this._lastFrameTs < frameIntervalMs) {
          return;
        }
        const dt = this._lastFrameTs ? Math.min(66, Math.max(0, ts - this._lastFrameTs)) : 33;
        this._lastFrameTs = ts;
        if (!this._lastEquipmentCheckAt || ts - this._lastEquipmentCheckAt >= 1000) {
          this._lastEquipmentCheckAt = ts;
          this._ensureOwnEquipment();
          this._requestEquipmentForAvatars();
        }
        if (!this._lastNotifCheckAt || ts - this._lastNotifCheckAt >= 1000) {
          this._lastNotifCheckAt = ts;
          this._syncNotifUi();
        }
        if (this.engine) {
          this.engine.step(dt, Date.now());
          if (this._pendingProfilesRefresh) {
            this._pendingProfilesRefresh = false;
            this._requestProfilesForAvatars();
          }
          this._pendingIncomingSync = false;
          this._syncUiAfterStep();
          // テスト用トリガーは入場順序に依らず拾えるよう、ループでも試みる
          // （装備同期の単発呼び出しだけだと active 化の順序で取りこぼす）
          if (!this._coinEventTestDone && (this._coinTestTick = (this._coinTestTick || 0) + 1) % 30 === 0) {
            this._maybeStartCoinEventTest();
            this._maybeStartCrossEnvTest();
          }
        }
      } catch (_e) { } finally {
        if (this.active) {
          this._rafId = requestAnimationFrame(tick);
        } else {
          this._rafId = null;
        }
      }
    };

    this._lastFrameTs = 0;
    this._rafTicked = false;
    this._rafId = requestAnimationFrame(tick);
  }

  _stopLoop() {
    if (this._rafId != null && typeof cancelAnimationFrame === 'function') {
      try { cancelAnimationFrame(this._rafId); } catch (_e) { }
    }
    this._rafId = null;
    this._lastFrameTs = 0;
    this._rafTicked = false;
    this._lastEquipmentCheckAt = 0;
    this._pendingIncomingSync = false;
    this._pendingProfilesRefresh = false;
  }

  resume() {
    this.state = getAppState() || this.state;
    this.settingsManager = getSettingsManager() || this.settingsManager;
    const wasActiveWithSub = this.active && (typeof this._unsub === 'function' || this._unsubs.length > 0);
    this.active = true;
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.add('urouro-active');
    }
    if (!wasActiveWithSub) {
      // タブ切替で戻ってきた入場では、通知バッジの基準を取り直す
      // （離れている間に受信した分は入場時の手元分として数える）
      this._resetNotifEntryBaseline();
      // 来訪カウンタ: 入場1回と、そのときの画面幅での端末振り分け
      this._ensureOwnEquipment();
      // おかえりブースト: 未判定なら入場時刻を控えて同期を走らせ、判定に回す
      if (this._equipmentPubkey && this._returnBoostJudgedFor !== this._equipmentPubkey) {
        this._returnBoostEntryAt = Date.now();
        this._syncOwnEquipment();
      }
      this._bumpCounter('plazaVisits');
      const stageWidth = this.stageEl ? this.stageEl.clientWidth : 0;
      const visitWidth = stageWidth > 0 ? stageWidth
        : (typeof window !== 'undefined' ? window.innerWidth : 0);
      this._bumpCounter(visitWidth > 0 && visitWidth < VISIT_MOBILE_MAX_WIDTH
        ? 'visitsMobile' : 'visitsDesktop');
      if (consumeActiveDay(this._equipmentPubkey)) this._bumpCounter('activeDays');
    }

    this._syncToolbarState();
    this._measureStage();
    // タブ切替直後はスクロール調整やURLバーの伸縮で下端がずれるので、落ち着いてから決め直す
    for (const delay of [120, 400, 900]) {
      setTimeout(() => { if (this.active) this._measureStage(); }, delay);
    }
    if (!wasActiveWithSub) {
      if (this.engine) {
        this.engine.startedAtSec = Math.floor(Date.now() / 1000);
      }
      // 入場時は直近90秒をバックフィルして、最初から人がいる広場にする。
      // タブを行き来するたびに拾い直さないよう、直近のバックフィルからは間隔を空ける。
      const backfill = !this._lastBackfillAt || (Date.now() - this._lastBackfillAt > 60_000)
        || !this.engine || this.engine.avatars.size === 0;
      this._resubscribe({ backfill });
    }
    this._updateSky();
    // パネルを開いたまま離れて戻ってきたらBGMも戻す
    this._syncSumoBgm();
    this._backfillChannelPosts();
    this._scheduleShootingStar();
    if (!this._skyTimer) {
      this._skyTimer = setInterval(() => this._updateSky(), 30_000);
    }
    this._syncDropLeader();
    this._startLoop();
  }

  pause() {
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.remove('urouro-active');
    }
    if (isUrouroComposerOpen()) {
      // タブ離脱の自動クローズは、未ログイン案内バーを「閉じた」扱いにしない
      closeComposerForUrouro({ dismissLoginPrompt: false });
    }
    if (!this.active && !this._unsub && this._unsubs.length === 0) return;
    this._flushEquipmentPublish();
    this.active = false;
    // うろうろを離れた窓はドロップ担当を譲る
    this._syncDropLeader();
    if (this._measureRafId != null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._measureRafId);
      this._measureRafId = null;
    }
    this._setHighfiveTargeting(false);
    this._historyDrag = null;
    this._cancelNotifHistFetch();
    if (this._sumoBgmOn) {
      this._sumoBgmOn = false;
      this._sumoBgmKey = null;
      this._sumoBgmTrackId = null;
      if (isSfxSongPlaybackWithButton(this.sumoBgmBtnEl)) stopSfxSongPlayback();
      this._jukeboxSuspendedBySumo = null;
    }
    this._stopJukebox();
    this._clearSpeechLongPress();
    if (this._speech) this._speech.clearQueue();
    if (this.signPanelEl) this.signPanelEl.hidden = true;
    if (this.seasonalGuideEl) this.seasonalGuideEl.hidden = true;
    if (this.jukeboxPanelEl) this.jukeboxPanelEl.hidden = true;
    if (this.notifPanelEl) this.notifPanelEl.hidden = true;
    if (this.notifListEl && this._notifRenderedKey !== null) {
      this.notifListEl.replaceChildren();
      this._notifRenderedKey = null;
      this._notifHistLoadedRendered = null;
      this._notifPanelTopId = '';
    }
    if (this.speechPanelEl) this.speechPanelEl.hidden = true;
    this._sumoStopAttract();
    this._sumoOnLeavePlaza();
    this._toggleHistoryPanel(false);
    this._closeActionMenu();
    this._closeGameMenu();
    this._toggleItemBox(false);
    this._unsubscribe();
    this._stopLoop();
    if (this._coinResultTimer) {
      clearTimeout(this._coinResultTimer);
      this._coinResultTimer = null;
    }
    if (this.coinResultEl) this.coinResultEl.hidden = true;
    if (this._rewardToastTimer) {
      clearTimeout(this._rewardToastTimer);
      this._rewardToastTimer = null;
    }
    if (this.rewardToastEl) this.rewardToastEl.hidden = true;
    if (this._skyTimer) {
      clearInterval(this._skyTimer);
      this._skyTimer = null;
    }
    if (this._returnBoostTimer) {
      clearTimeout(this._returnBoostTimer);
      this._returnBoostTimer = null;
    }
    this._clearShootingStarTimer();
    if (this.isFullscreen) {
      this.setFullscreen(false);
    }
  }
}

let controller = new UrouroController();

export function initUrouroView(container, state = null, settingsManager = null) {
  controller.init(container, state, settingsManager);
}

export function resumeUrouroView() {
  controller.resume();
}

export function pauseUrouroView() {
  controller.pause();
}

export function isUrouroActive() {
  return controller.active;
}

export function _getUrouroControllerForTest() {
  return controller;
}

export function _resetUrouroControllerForTest() {
  try { controller.pause(); } catch (_e) { }
  if (controller._speech) {
    try { controller._speech.destroy(); } catch (_e) { }
  }
  // 旧コントローラのタイマーや進行中の非同期処理が後続テスト中に
  // 共有モックへ公開を混ぜないよう、破棄済みにして全タイマーを止める
  controller._disposed = true;
  const timerFields = [
    '_equipmentPublishTimer', '_equipmentBatchTimer', '_returnBoostTimer',
    '_rewardToastTimer', '_coinResultTimer', '_jukeboxAdvanceTimer',
    '_jukeboxFadeTimer', '_notifHistTimer', '_shootingStarTimer',
    '_speechLongPressTimer', '_sumoProbeTimer', '_sumoProbeReplyTimer',
    '_sumoNextTimer', '_sumoHostWaitTimer', '_sumoStageBannerTimer', '_sumoClearFanfareTimer',
    '_sumoAttractIdleTimer', '_sumoAttractTimer', '_sumoAttractSlideTimer',
    '_sumoContinueDelayTimer'
  ];
  for (const field of timerFields) {
    if (controller[field]) clearTimeout(controller[field]);
    controller[field] = null;
  }
  if (controller._sumoTimer) {
    clearInterval(controller._sumoTimer);
    controller._sumoTimer = null;
  }
  if (controller._sumoContinueTimer) {
    clearInterval(controller._sumoContinueTimer);
    controller._sumoContinueTimer = null;
  }
  if (controller._skyTimer) {
    clearInterval(controller._skyTimer);
    controller._skyTimer = null;
  }
  controller._equipmentPublishDirty = false;
  if (controller._resizeObserver) {
    try { controller._resizeObserver.disconnect(); } catch (_e) { }
  }
  if (typeof window !== 'undefined' && controller._boundListeners) {
    window.removeEventListener('resize', controller._onResize);
    if (window.visualViewport) {
      window.visualViewport.removeEventListener('resize', controller._onResize);
    }
    window.removeEventListener('keydown', controller._onKeyDown, true);
    window.removeEventListener('storage', controller._onStorageSync);
    window.removeEventListener('nokakoi:followsUpdated', controller._onFollowsUpdated);
    window.removeEventListener('settings:showPetnamesUpdated', controller._onShowPetnamesUpdated);
    window.removeEventListener('nokakoi:feedsRestarted', controller._onFeedsRestarted);
    window.removeEventListener('nokakoi:eventPublished', controller._onEventPublished);
    window.removeEventListener('nokakoi:globalRelayUpdated', controller._onGlobalRelayUpdated);
    window.removeEventListener('softReloadDone', controller._onSoftReloadDone);
    window.removeEventListener('urouro:composerStateChanged', controller._onComposerStateChanged);
    window.removeEventListener('urouro:plazaPublished', controller._onPlazaPublished);
    window.removeEventListener('i18n:updated', controller._onI18nUpdated);
    window.removeEventListener('pagehide', controller._onPageHide);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', controller._onVisibilityChange);
    }
  }
  controller = new UrouroController();
  return controller;
}
