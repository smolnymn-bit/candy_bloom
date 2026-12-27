/* PWA registration and user-initiated install prompt. No certificate bypass. */
(function () {
  'use strict';
  let deferredPrompt = null;
  let registrationError = '';
  let registrationPromise = null;
  function register() {
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return Promise.resolve(null);
    if (registrationPromise) return registrationPromise;
    registrationError = '';
    registrationPromise = navigator.serviceWorker.register('./sw.js').then(registration => {
      registrationPromise = null;
      window.dispatchEvent(new CustomEvent('candy-pwa-registered', {detail:{registration}}));
      return registration;
    }).catch(error => {
      registrationPromise = null;
      registrationError = String(error && error.message || error || 'Service worker registration failed');
      window.dispatchEvent(new CustomEvent('candy-pwa-registration-error', {detail:{message:registrationError}}));
      return null;
    });
    return registrationPromise;
  }
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault(); deferredPrompt = event;
    window.dispatchEvent(new CustomEvent('candy-pwa-install-available'));
  });
  window.addEventListener('appinstalled', () => { deferredPrompt = null; window.dispatchEvent(new CustomEvent('candy-pwa-installed')); });
  async function requestPersistentStorage() {
    if (!navigator.storage || typeof navigator.storage.persist !== 'function') return false;
    try {
      const persisted = await navigator.storage.persist();
      window.dispatchEvent(new CustomEvent('candy-pwa-storage-persisted', {detail:{persisted:!!persisted}}));
      return !!persisted;
    } catch { return false; }
  }
  window.CandyPWA = {
    register,
    requestPersistentStorage,
    isStandalone: () => window.matchMedia('(display-mode: standalone)').matches || !!window.navigator.standalone,
    hasPrompt: () => !!deferredPrompt,
    registrationError: () => registrationError,
    async prompt() {
      if (!deferredPrompt) return 'unavailable';
      const prompt = deferredPrompt; deferredPrompt = null;
      await prompt.prompt();
      const choice = await prompt.userChoice;
      return choice.outcome || 'dismissed';
    }
  };
  // Home Screen apps on iOS are the best candidates for persistent storage.
  // Ask once after a real user gesture; a false result is harmless and is
  // never presented as a guarantee that data cannot be evicted.
  if (window.CandyPWA.isStandalone()) document.addEventListener('click', requestPersistentStorage, {once:true});
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', register, {once:true});
  else register();
})();
