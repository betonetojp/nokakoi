import { $ } from '../../utils/utils.js';
import { getNip19 } from '../nostr-compat.js';
import { bytesToHex, encryptNsec } from '../crypto.js';
import { signer } from '../signer.js';
import { t } from '../../utils/i18n.js';
import { isUserVerifyingPlatformAvailable, registerPasskey, authenticateWithPasskey, encryptNsecWithPasskey } from '../webauthn.js';
import { bringModalToFront } from '../../ui/setup/modal-helper.js';

function showModal(modalId) {
  const modal = $(modalId);
  if (modal) modal.hidden = false;
}

function hideModal(modalId) {
  const modal = $(modalId);
  if (modal) modal.hidden = true;
}

export function nsecLoginPrompt(state, settings, settingsManager, loginFn) {
  showNsecLoginModal(state, settings, settingsManager, loginFn);
}

export function showNsecLoginModal(state, settings, settingsManager, loginFn) {
  const modal = $('#nsecModal');
  const input = $('#nsecInput');
  const saveCheck = $('#saveNsecCheck');
  const autoLoginOptions = $('#autoLoginOptions');
  const radioPasskey = $('#radioPasskey');
  const radioPassword = $('#radioPassword');
  const passkeyInfo = $('#passkeyInfo');
  const passwordSection = $('#passwordSection');
  const passwordInput = $('#nsecPassword');
  const passkeySection = $('#passkeySection');
  const confirmBtn = $('#nsecLoginConfirm');
  const cancelBtn = $('#nsecLoginCancel');
  const statusEl = $('#nsecLoginStatus');

  if (!modal || !input || !confirmBtn || !cancelBtn) return;

  input.value = '';
  if (passwordInput) passwordInput.value = '';
  if (saveCheck) saveCheck.checked = true;
  if (radioPasskey) radioPasskey.checked = true;
  if (radioPassword) radioPassword.checked = false;
  if (passwordSection) passwordSection.classList.add('d-none');
  if (passkeySection) passkeySection.classList.add('d-none');
  if (autoLoginOptions) autoLoginOptions.classList.remove('d-none');
  if (passkeyInfo) passkeyInfo.classList.add('d-none');
  if (statusEl) statusEl.textContent = '';

  let passkeyAvailable = false;
  isUserVerifyingPlatformAvailable().then(available => {
    passkeyAvailable = available;
    updateSections();
  });

  function updateSections() {
    if (saveCheck && saveCheck.checked) {
      if (autoLoginOptions) autoLoginOptions.classList.remove('d-none');
      if (!radioPasskey.checked && !radioPassword.checked) {
        if (radioPasskey) radioPasskey.checked = true;
      }
      if (radioPasskey && radioPasskey.checked) {
        if (passkeySection && passkeyAvailable) passkeySection.classList.remove('d-none');
        if (passwordSection) passwordSection.classList.add('d-none');
        if (passwordInput) passwordInput.disabled = true;
        if (passkeyInfo) passkeyInfo.classList.remove('d-none');
      } else if (radioPassword && radioPassword.checked) {
        if (passwordSection) passwordSection.classList.remove('d-none');
        if (passkeySection) passkeySection.classList.add('d-none');
        if (passwordInput) passwordInput.disabled = false;
        if (passkeyInfo) passkeyInfo.classList.add('d-none');
      } else {
        if (passkeySection) passkeySection.classList.add('d-none');
        if (passwordSection) passwordSection.classList.add('d-none');
        if (passwordInput) passwordInput.disabled = true;
        if (passkeyInfo) passkeyInfo.classList.add('d-none');
      }
    } else {
      if (autoLoginOptions) autoLoginOptions.classList.add('d-none');
      if (passkeySection) passkeySection.classList.add('d-none');
      if (passwordSection) passwordSection.classList.add('d-none');
      if (passwordInput) passwordInput.disabled = false;
      if (passkeyInfo) passkeyInfo.classList.add('d-none');
    }
  }

  if (saveCheck) saveCheck.onchange = updateSections;
  if (radioPasskey) radioPasskey.onchange = updateSections;
  if (radioPassword) radioPassword.onchange = updateSections;

  confirmBtn.onclick = async () => {
    const nsecValue = input.value.trim();
    if (!nsecValue) {
      if (statusEl) statusEl.textContent = t('nsec.input.required');
      return;
    }

    try {
      const nip19 = getNip19();
      let skHex = nsecValue;

      if (skHex.indexOf('nsec') === 0) {
        const dec = nip19.decode(skHex);
        if (!dec || dec.type !== 'nsec') throw new Error(t('nsec.invalid_format'));
        skHex = bytesToHex(dec.data);
      }

      if (!/^[0-9a-f]{64}$/i.test(skHex)) throw new Error(t('nsec.invalid_key'));

      signer.setKey(skHex);
      state.signer = 'nsec';
      const targetPubkey = signer.getPublicKey().toLowerCase();

      // settingsManagerを対象アカウントへ切り替えてから設定を保存
      if (settingsManager && typeof settingsManager.loadForAccount === 'function') {
        settingsManager.loadForAccount(targetPubkey);
      }

      if (saveCheck && saveCheck.checked) {
        if (!radioPasskey.checked && !radioPassword.checked) {
          if (statusEl) statusEl.textContent = t('nsec.save_method_required');
          return;
        }
        if (radioPasskey && radioPasskey.checked) {
          try {
            if (statusEl) statusEl.textContent = t('auth.passkey_register_prompt');
            const passkeyData = await registerPasskey();
            if (statusEl) statusEl.textContent = t('auth.pending');
            const authResult = await authenticateWithPasskey(passkeyData.credentialId);
            if (authResult.success) {
              const encrypted = await encryptNsecWithPasskey(skHex, authResult.prfKey);
              settingsManager.set('passkeyCredentialId', passkeyData.credentialId);
              settingsManager.set('passkeyEncryptedNsec', encrypted);
              settingsManager.set('passkeyDeviceInfo', passkeyData.deviceInfo);
              settingsManager.set('preferredSigner', 'nsec-passkey');
              settingsManager.saveForAccount(targetPubkey);
              if (statusEl) statusEl.textContent = t('auth.passkey_registered', { device: passkeyData.deviceInfo, id: passkeyData.deviceId });
              await new Promise(resolve => setTimeout(resolve, 500));
            }
          } catch (e) {
            console.error('[Auth] パスキー登録失敗:', e);
            if (statusEl) statusEl.textContent = t('auth.passkey_register_failed', { msg: (e && e.message) });
            return;
          }
        } else if (radioPassword && radioPassword.checked) {
          const password = passwordInput ? passwordInput.value : '';
          if (!password) {
            if (statusEl) statusEl.textContent = t('auth.password_required');
            if (passwordInput) passwordInput.focus();
            return;
          }
          const encrypted = await encryptNsec(skHex, password);
          settingsManager.set('encryptedNsec', encrypted);
          settingsManager.set('preferredSigner', 'nsec');
          settingsManager.saveForAccount(targetPubkey);
        }
      } else {
        settingsManager.set('preferredSigner', null);
        settingsManager.saveForAccount(targetPubkey);
      }

      hideModal('#nsecModal');
      await new Promise(resolve => setTimeout(resolve, 100));
      loginFn();
    } catch (e) {
      if (statusEl) statusEl.textContent = t('error.generic') + ': ' + (e.message || e);
    }
  };

  cancelBtn.onclick = () => {
    hideModal('#nsecModal');
  };

  input.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.isComposing || e.keyCode === 229) return;
      confirmBtn.click();
    }
  };

  showModal('#nsecModal');
  input.focus();
}

export function showPasswordModal(onConfirm, onCancel) {
  const modal = $('#passwordModal');
  const input = $('#decryptPassword');
  const confirmBtn = $('#passwordConfirm');
  const cancelBtn = $('#passwordCancel');
  const form = $('#decryptForm');
  const statusEl = $('#passwordStatus');

  if (!modal || !input || !confirmBtn || !cancelBtn) {
    if (onCancel) onCancel();
    return;
  }

  input.value = '';
  if (statusEl) statusEl.textContent = '';

  let handled = false;

  const cleanup = () => {
    hideModal('#passwordModal');
    try { modal.style.zIndex = ''; } catch (e) {}
    if (form) form.onsubmit = null;
    confirmBtn.onclick = null;
    cancelBtn.onclick = null;
    input.onkeydown = null;
  };

  const handleSuccess = () => {
    if (handled) return;
    handled = true;
    const password = input.value;
    cleanup();
    if (onConfirm) onConfirm(password);
  };

  const handleCancel = () => {
    if (handled) return;
    handled = true;
    cleanup();
    if (onCancel) onCancel();
  };

  confirmBtn.onclick = (e) => {
    e.preventDefault();
    handleSuccess();
  };

  cancelBtn.onclick = (e) => {
    e.preventDefault();
    handleCancel();
  };

  if (form) {
    form.onsubmit = (e) => {
      e.preventDefault();
      handleSuccess();
      return false;
    };
  }

  input.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.isComposing || e.keyCode === 229) return;
      handleSuccess();
    }
  };

  showModal('#passwordModal');
  try { bringModalToFront(modal); } catch (e) {}
  setTimeout(() => {
    try { input.focus(); } catch (e) {}
  }, 50);
}
