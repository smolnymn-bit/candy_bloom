/* PWA registration, install prompt, and explicit server reload. */
(function () {
  'use strict';
  const HARD_RELOAD_PARAM = '_pwa_reload';
  let deferredPrompt = null;
  let registrationError = '';
  let registrationPromise = null;
  function register() {
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return Promise.resolve(null);
    if (registrationPromise) return registrationPromise;
    registrationError = '';
    registrationPromise = navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'}).then(registration => {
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
  async function hardReload() {
    // Native WebView loads a bundled file; there is no server to bypass there.
    if (location.protocol !== 'http:' && location.protocol !== 'https:') {
      location.reload();
      return;
    }
    const target = new URL(location.href);
    target.searchParams.set(HARD_RELOAD_PARAM, String(Date.now()));
    // Check the server first so an offline click does not destroy a working shell.
    const response = await fetch(target.href, {cache:'reload', credentials:'same-origin'});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    await response.arrayBuffer();
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.filter(key => key.startsWith('candy-bloom-')).map(key => caches.delete(key)));
    }
    // The unique URL also bypasses the old worker; the new worker recognizes
    // this parameter and refreshes the shell before it is cached again.
    location.replace(target.pathname + target.search + target.hash);
  }
  function clearHardReloadParameter() {
    try {
      const url = new URL(location.href);
      if (!url.searchParams.has(HARD_RELOAD_PARAM)) return;
      url.searchParams.delete(HARD_RELOAD_PARAM);
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch {}
  }
  window.CandyPWA = {
    register,
    hardReload,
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
  clearHardReloadParameter();
  // Home Screen apps on iOS are the best candidates for persistent storage.
  // Ask once after a real user gesture; a false result is harmless and is
  // never presented as a guarantee that data cannot be evicted.
  if (window.CandyPWA.isStandalone()) document.addEventListener('click', requestPersistentStorage, {once:true});
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', register, {once:true});
  else register();
})();
