// js/ui/feed-delegator.js

import { reactToEvent, repostEvent } from '../features/post/actions.js';
import { setReplyTarget } from '../features/post/composer.js';
import { getSelectedEventEl, setSelectedEventEl } from './keyboard-shortcuts.js';
import { getReactionContent } from '../utils/utils.js';
import { applyReactionToButton } from './renderer.js';
import { findEventById } from '../core/state.js';
import { getNip19 } from '../core/nostr-compat.js';
import { t } from '../utils/i18n.js';
import { isReadOnlyAccount } from '../core/account-manager.js';
import { showToast } from '../utils/utils.js';
import { buildRepostConfirmMessage } from './renderers/render-helpers.js';

/**
 * タイムライン要素（いいね・返信・リポストなど）のイベント委譲処理をセットアップする
 */
export function setupDelegatedFeedHandlers(state, settingsManager, _feedsContainer) {
  const settings = settingsManager.settings;
  const nip19 = getNip19();
  const touchTimers = new Map();
  
  // 全タイムライン・チャンネルフィード・プロフイベントへ対応するため document 全体に委譲登録
  document.addEventListener('click', async (e) => {
      try {
        const reactBtn = e.target.closest && e.target.closest('.btn-react');
        if (reactBtn) {
          // ボタン固有のリスナーがある場合は二重送信防止のためスキップ
          try { if (reactBtn.dataset && reactBtn.dataset.listenerInstalled === '1') return; } catch (ee) { }
          e.preventDefault();
          const evEl = reactBtn.closest && reactBtn.closest('.event');
          const eventId = evEl && evEl.dataset ? evEl.dataset.eventId : null;
          if (!eventId) return;
          const ev = findEventById(state, eventId);
          if (!ev) return;

          // 修飾キー付きクリック時はカスタムリアクションモーダルを開く
          if (e.shiftKey || e.altKey || e.metaKey || e.ctrlKey) {
            import('./modals/modals.js').then(m => {
              try {
                const nowDefault = settingsManager.get('reactionDefault') || settings.reactionDefault || '+';
                const runReactOnce = async (symbol) => {
                  await reactToEvent(state, ev, symbol);
                  settingsManager.saveUserReaction(ev.id, symbol);
                  const reactionDisplay = getReactionContent(symbol) || '+';
                  try { applyReactionToButton(reactBtn, symbol); } catch (ee) { reactBtn.textContent = (reactionDisplay === '+' ? '★' : reactionDisplay); }
                  try { 
                    reactBtn.dataset.reacted = 'true'; 
                    reactBtn.dataset.reactionDisplay = reactionDisplay; 
                    reactBtn.title = t('reaction.button.title_with_default', { display: reactionDisplay }); 
                  } catch (ee) { }
                };
                m.showReactionModal(nowDefault, (symbol) => {
                  settingsManager.set('reactionDefault', symbol);
                  try { reactBtn.title = t('reaction.button.title_with_default', { display: getReactionContent(symbol) || '+' }); } catch (ee) { }
                }, settingsManager, {
                  showReactActions: true,
                  onSaveAndReact: runReactOnce,
                  onReactOnly: runReactOnce
                });
              } catch (ee) { }
            }).catch(() => { });
          } else {
            // 通常の既定リアクション
            const reactionSym = settingsManager.get('reactionDefault') || settings.reactionDefault || '+';
            await reactToEvent(state, ev, reactionSym);
            settingsManager.saveUserReaction(ev.id, reactionSym);
            const reactionDisplay = getReactionContent(reactionSym) || '+';
            try { applyReactionToButton(reactBtn, reactionSym); } catch (ee) { reactBtn.textContent = (reactionDisplay === '+' ? '★' : reactionDisplay); }
            try { 
              reactBtn.dataset.reacted = 'true'; 
              reactBtn.dataset.reactionDisplay = reactionDisplay; 
              reactBtn.title = t('reaction.button.title_with_default', { display: reactionDisplay }); 
            } catch (ee) { }
          }
          return;
        }

        // 返信ボタン
        const replyBtn = e.target.closest && e.target.closest('.btn-reply');
        if (replyBtn) {
          e.preventDefault();
          if (isReadOnlyAccount(state)) {
            showToast(t('readonly.action_blocked') || '閲覧専用アカウントのため返信できません', { type: 'error' });
            return;
          }
          const evEl = replyBtn.closest && replyBtn.closest('.event');
          const eventId = evEl && evEl.dataset ? evEl.dataset.eventId : null;
          if (!eventId) return;
          const ev = findEventById(state, eventId);
          if (!ev) return;
          setReplyTarget(state, ev, nip19);
          return;
        }

        // リポストボタン
        const repostBtn = e.target.closest && e.target.closest('.btn-repost');
        if (repostBtn) {
          e.preventDefault();
          if (isReadOnlyAccount(state)) {
            showToast(t('readonly.action_blocked') || '閲覧専用アカウントのため実行できません', { type: 'error' });
            return;
          }
          const evEl = repostBtn.closest && repostBtn.closest('.event');
          const eventId = evEl && evEl.dataset ? evEl.dataset.eventId : null;
          if (!eventId) return;
          const ev = findEventById(state, eventId);
          if (!ev) return;
          
          // リポストの確認と処理
          import('./modals/modals.js').then(m => {
            try {
              m.showConfirmModal(t('repost.confirm.title'), buildRepostConfirmMessage(ev), async () => {
                try {
                  repostBtn.disabled = true;
                  const success = await repostEvent(state, ev);
                  if (success) {
                    repostBtn.innerHTML = '✓';
                    setTimeout(() => { 
                      try { 
                        repostBtn.innerHTML = '<img src="icon/repost.png" alt="' + t('repost') + '" class="icon-btn">'; 
                        repostBtn.disabled = false; 
                      } catch (e) { } 
                    }, 3000);
                  } else {
                    try { 
                      repostBtn.innerHTML = '<img src="icon/repost.png" alt="' + t('repost') + '" class="icon-btn">'; 
                      repostBtn.disabled = false; 
                    } catch (e) { }
                  }
                } catch (e) { try { repostBtn.disabled = false; } catch (ee) { } }
              }, () => { });
            } catch (e) { }
          }).catch(() => { });
          return;
        }

        // 投稿クリックによる選択状態切り替え
        // ボタンやリンク等のインタラクティブ要素をクリックした場合は選択状態のトグルを行わない
        const interactive = e.target.closest && e.target.closest(
          'button, a, input, textarea, select, details, audio, video, label, .menu-dropdown, .btn-more, .cw-fold-bar, .muted-fold-bar, .steganography-emoji'
        );
        if (interactive) return;

        const clickedEvent = e.target.closest && e.target.closest('.event');
        if (clickedEvent) {
          const currentSelected = getSelectedEventEl();
          const isAlreadySelected = (currentSelected === clickedEvent) || clickedEvent.classList.contains('event-selected');
          if (isAlreadySelected) {
            // もう一度クリック（またはタップ）したら選択解除
            setSelectedEventEl(null);
          } else {
            // クリック/タップ時は画面が動かないようスクロールなしで選択
            setSelectedEventEl(clickedEvent, { scroll: false });
          }
        }
      } catch (e) { }
    }, false);

    // 右クリック（コンテキストメニュー）でのリアクション既定値変更モーダルの表示
    document.addEventListener('contextmenu', (e) => {
      try {
        const reactBtn = e.target.closest && e.target.closest('.btn-react');
        if (!reactBtn) return;
        e.preventDefault();
        const evEl = reactBtn.closest && reactBtn.closest('.event');
        const eventId = evEl && evEl.dataset ? evEl.dataset.eventId : null;
        if (!eventId) return;
        const ev = findEventById(state, eventId);
        if (!ev) return;
        
        import('./modals/modals.js').then(m => {
          try {
            const nowDefault = settingsManager.get('reactionDefault') || settings.reactionDefault || '+';
            const runReactOnce = async (symbol) => {
              const ok = await reactToEvent(state, ev, symbol);
              if (!ok) throw new Error('react_failed');
              settingsManager.saveUserReaction(ev.id, symbol);
              const reactionDisplay = getReactionContent(symbol) || '+';
              try { applyReactionToButton(reactBtn, symbol); } catch (ee) { reactBtn.textContent = (reactionDisplay === '+' ? '★' : reactionDisplay); }
              try { 
                reactBtn.dataset.reacted = 'true'; 
                reactBtn.dataset.reactionDisplay = reactionDisplay; 
                reactBtn.title = t('reaction.button.title_with_default', { display: reactionDisplay }); 
              } catch (ee) { }
            };
            m.showReactionModal(nowDefault, (symbol) => {
              settingsManager.set('reactionDefault', symbol);
              try { reactBtn.title = t('reaction.button.title_with_default', { display: getReactionContent(symbol) || '+' }); } catch (ee) { }
            }, settingsManager, {
              showReactActions: true,
              onSaveAndReact: runReactOnce,
              onReactOnly: runReactOnce
            });
          } catch (e) { }
        }).catch(() => { });
      } catch (e) { }
    }, false);

    // モバイル長押しでのリアクション既定値変更モーダルの表示
    document.addEventListener('touchstart', (e) => {
      try {
        const reactBtn = e.target.closest && e.target.closest('.btn-react');
        if (!reactBtn) return;
        const evEl = reactBtn.closest && reactBtn.closest('.event');
        const eventId = evEl && evEl.dataset ? evEl.dataset.eventId : null;
        if (!eventId) return;
        const ev = findEventById(state, eventId);
        if (!ev) return;
        
        const tId = eventId + '::longpress';
        if (touchTimers.has(tId)) try { clearTimeout(touchTimers.get(tId)); } catch (e) { }
        const to = setTimeout(() => {
          try {
            import('./modals/modals.js').then(m => {
              try {
                const nowDefault = settingsManager.get('reactionDefault') || settings.reactionDefault || '+';
                const runReactOnce = async (symbol) => {
                  const ok = await reactToEvent(state, ev, symbol);
                  if (!ok) throw new Error('react_failed');
                  settingsManager.saveUserReaction(ev.id, symbol);
                  const reactionDisplay = getReactionContent(symbol) || '+';
                  try { applyReactionToButton(reactBtn, symbol); } catch (ee) { reactBtn.textContent = (reactionDisplay === '+' ? '★' : reactionDisplay); }
                  try { 
                    reactBtn.dataset.reacted = 'true'; 
                    reactBtn.dataset.reactionDisplay = reactionDisplay; 
                    reactBtn.title = t('reaction.button.title_with_default', { display: reactionDisplay }); 
                  } catch (ee) { }
                };
                m.showReactionModal(nowDefault, (symbol) => {
                  settingsManager.set('reactionDefault', symbol);
                  try { reactBtn.title = t('reaction.button.title_with_default', { display: getReactionContent(symbol) || '+' }); } catch (ee) { }
                }, settingsManager, {
                  showReactActions: true,
                  onSaveAndReact: runReactOnce,
                  onReactOnly: runReactOnce
                });
              } catch (e) { }
            }).catch(() => { });
          } catch (e) { }
        }, 600);
        touchTimers.set(tId, to);
      } catch (e) { }
    }, { passive: true });

    const clearLongpress = (e) => {
      try {
        const reactBtn = e.target.closest && e.target.closest('.btn-react');
        if (!reactBtn) return;
        const evEl = reactBtn.closest && reactBtn.closest('.event');
        const eventId = evEl && evEl.dataset ? evEl.dataset.eventId : null;
        if (!eventId) return;
        const tId = eventId + '::longpress';
        const to = touchTimers.get(tId);
        if (to) { clearTimeout(to); touchTimers.delete(tId); }
      } catch (_e) { }
    };

    document.addEventListener('touchend', clearLongpress, { passive: true });
    document.addEventListener('touchcancel', clearLongpress, { passive: true });
    document.addEventListener('touchmove', clearLongpress, { passive: true });

    // 画像読み込みエラー時に非表示にする（CSP に準拠した安全なイベント委譲）
    document.addEventListener('error', (e) => {
      const target = e.target;
      if (target && target.tagName === 'IMG') {
        if (target.classList.contains('avatar') || target.classList.contains('account-user-avatar')) {
          target.classList.add('d-none');
          target.style.display = 'none';
        }
      }
    }, true);
}
