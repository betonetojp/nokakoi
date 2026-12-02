import { hideComposerForOverlay, restoreComposerFromOverlay } from '../../features/post/composer-scroll.js';

export let _suppressRestore = false;
export const _panelIds = ['settingsPanel'];

export function hideComposer() {
  hideComposerForOverlay();
}

export function restoreComposer() {
  try {
    if (_suppressRestore) return;
    restoreComposerFromOverlay(null);
  } catch (e) { }
}

export function collapseSettingsPanels() {
  try {
    try {
      const sp = document.getElementById('settingsPanel');
      if (sp && sp.tagName && sp.tagName.toLowerCase() === 'details' && sp.open) sp.open = false;
    } catch (e) { }
    try {
      for (const g of document.querySelectorAll('#settingsPanel > details')) {
        try { if (g.open) g.open = false; } catch (e) { }
      }
    } catch (e) { }
  } catch (e) { }
  try { setTimeout(() => { try { try { restoreComposer(); } catch (ee) { } } catch (e) { } try { restoreComposer(); } catch (ee) { } }, 50); } catch (e) { try { restoreComposer(); } catch (ee) { } }
}

try {
  window.addEventListener('softReloadRequest', () => {
    try { collapseSettingsPanels(); } catch (e) { }
  });
} catch (e) { }

(function ensureSoftReloadWrapped() {
  try {
    let wrapped = false;
    const tryWrap = () => {
      try {
        if (wrapped) return true;
        if (typeof window !== 'undefined' && typeof window.softReload === 'function') {
          const orig = window.softReload.bind(window);
          window.softReload = function () {
            try { collapseSettingsPanels(); } catch (e) { }
            try { return orig.apply(null, arguments); } catch (e) { try { return orig(); } catch (ee) { } }
          };
          wrapped = true;
          return true;
        }
      } catch (e) { }
      return false;
    };
    if (!tryWrap()) {
      const iv = setInterval(() => {
        try {
          if (tryWrap()) { clearInterval(iv); }
        } catch (e) { clearInterval(iv); }
      }, 200);
      setTimeout(() => { try { clearInterval(iv); } catch (e) { } }, 5000);
    }
  } catch (e) { }
})();

export function closeOtherPanels(exceptEl) {
  try {
    for (const id of _panelIds) {
      try {
        const el = document.getElementById(id);
        if (!el || el === exceptEl) continue;
        if (el.tagName && el.tagName.toLowerCase() === 'details' && el.open) {
          el.open = false;
        }
      } catch (e) { }
    }
  } catch (e) { }
}

export function observePanel(el) {
  try {
    if (!el) return;
    el.addEventListener('toggle', () => {
      try {
        if (el.open) {
          hideComposer();
        } else {
          let anyOtherOpen = false;
          for (const id of _panelIds) {
            try { const oel = document.getElementById(id); if (oel && oel !== el && oel.tagName && oel.tagName.toLowerCase() === 'details' && oel.open) { anyOtherOpen = true; break; } } catch (e) { }
          }
          if (!anyOtherOpen) restoreComposer();
        }
      } catch (e) { }
    });
    try {
      const summary = el.querySelector('summary');
      if (summary) {
        summary.addEventListener('click', () => {
          try {
            if (!el.open) {
              _suppressRestore = true;
              try { closeOtherPanels(el); } catch (e) { }
              setTimeout(() => { _suppressRestore = false; }, 120);
            }
            setTimeout(() => {
              try {
                if (el.open) hideComposer(); else {
                  let anyOtherOpen = false;
                  for (const id of _panelIds) { try { const oel = document.getElementById(id); if (oel && oel !== el && oel.tagName && oel.tagName.toLowerCase() === 'details' && oel.open) { anyOtherOpen = true; break; } } catch (e) { } }
                  if (!anyOtherOpen) restoreComposer();
                }
              } catch (e) { }
            }, 0);
          } catch (e) { }
        });
      }
    } catch (e) { }
    try {
      const mo = new MutationObserver((mutations) => {
        setTimeout(() => {
          try {
            for (const m of mutations) {
              if (m.type === 'attributes' && m.attributeName === 'open') {
                try {
                  if (el.open) {
                    _suppressRestore = true; closeOtherPanels(el); setTimeout(() => { _suppressRestore = false; }, 120); hideComposer();
                  } else {
                    let anyOtherOpen = false;
                    for (const id of _panelIds) { try { const oel = document.getElementById(id); if (oel && oel !== el && oel.tagName && oel.tagName.toLowerCase() === 'details' && oel.open) { anyOtherOpen = true; break; } } catch (e) { } }
                    if (!anyOtherOpen) restoreComposer();
                  }
                } catch (e) { }
              }
            }
          } catch (e) { }
        }, 0);
      });
      mo.observe(el, { attributes: true, attributeFilter: ['open'] });
    } catch (e) { }
  } catch (e) { }
}

// 設定内の各セクション（リレー設定＋機能グループ）は排他アコーディオン: 1つ開いたら他は閉じる
export function setupSettingsGroupAccordion() {
  try {
    const groups = Array.from(document.querySelectorAll('#settingsPanel > details'));
    for (const g of groups) {
      try {
        g.addEventListener('toggle', () => {
          try {
            if (!g.open) return;
            for (const other of groups) {
              try { if (other !== g && other.open) other.open = false; } catch (e) { }
            }
          } catch (e) { }
        });
      } catch (e) { }
    }
  } catch (e) { }
}

export function setupSettingsPanelToggle() {
  try {
    setupSettingsGroupAccordion();
  } catch (e) { }
  try {
    for (const id of _panelIds) {
      try {
        const el = document.getElementById(id);
        if (!el) continue;
        observePanel(el);
      } catch (e) { }
    }

    try {
      let anyOpen = false;
      for (const id of _panelIds) {
        try {
          const el = document.getElementById(id);
          if (el && el.tagName && el.tagName.toLowerCase() === 'details' && el.open) { anyOpen = true; break; }
        } catch (e) { }
      }
      if (anyOpen) hideComposer(); else restoreComposer();
    } catch (e) { }
  } catch (e) { }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', setupSettingsPanelToggle);
} else {
  setupSettingsPanelToggle();
}
