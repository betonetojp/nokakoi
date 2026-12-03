import { applyTranslations } from '../../utils/i18n.js';
import { bringModalToFront } from '../setup/modal-helper.js';

export function openShortcutHelpModal() {
  const modal = document.getElementById('shortcutHelpModal');
  if (!modal) return false;
  try {
    applyTranslations(modal);
  } catch (e) { }
  modal.hidden = false;
  try {
    bringModalToFront(modal);
  } catch (e) { }
  return true;
}

export function closeShortcutHelpModal() {
  const modal = document.getElementById('shortcutHelpModal');
  if (!modal) return false;
  modal.hidden = true;
  return true;
}

export function toggleShortcutHelpModal() {
  const modal = document.getElementById('shortcutHelpModal');
  if (!modal) return false;
  if (modal.hidden) return openShortcutHelpModal();
  return closeShortcutHelpModal();
}

export function setupShortcutHelpModal() {
  const modal = document.getElementById('shortcutHelpModal');
  const closeBtn = document.getElementById('shortcutHelpClose');
  const infoHubBtn = document.getElementById('openShortcutHelpFromInfoHubBtn');

  if (closeBtn && (!closeBtn.dataset || closeBtn.dataset.bound !== '1')) {
    if (closeBtn.dataset) closeBtn.dataset.bound = '1';
    closeBtn.addEventListener('click', closeShortcutHelpModal);
  }

  if (modal && (!modal.dataset || modal.dataset.bound !== '1')) {
    if (modal.dataset) modal.dataset.bound = '1';
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeShortcutHelpModal();
    });
  }

  if (infoHubBtn && (!infoHubBtn.dataset || infoHubBtn.dataset.bound !== '1')) {
    if (infoHubBtn.dataset) infoHubBtn.dataset.bound = '1';
    infoHubBtn.addEventListener('click', () => {
      const infoHubModal = document.getElementById('infoHubModal');
      if (infoHubModal) infoHubModal.hidden = true;
      openShortcutHelpModal();
    });
  }
}
