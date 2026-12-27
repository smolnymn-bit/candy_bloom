/* Browser host adapter for the Render HTTP API. Android keeps its native bridge. */
(function () {
  'use strict';
  const params = new URLSearchParams(location.search);
  if (params.get('host') !== '1' || window.AndroidGame) return;

  const STORAGE_KEY = 'candy-bloom-render-host-v1';
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch {}
  let credentials = saved && saved.credentials ? saved.credentials : null;
  let snapshot = saved && saved.snapshot ? saved.snapshot : null;
  let queue = Promise.resolve();
  let timer = null;

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({credentials, snapshot}));
    } catch {}
  }

  function update(next) {
    if (!next || next.ok === false) return next;
    snapshot = next;
    if (next.hostDeviceId && next.hostToken) {
      credentials = {deviceId: next.hostDeviceId, token: next.hostToken};
    }
    persist();
    try { window.dispatchEvent(new CustomEvent('candy-render-host-snapshot', {detail: snapshot})); } catch {}
    return next;
  }

  async function request(action, payload) {
    const body = {
      action,
      deviceId: credentials?.deviceId || '',
      token: credentials?.token || '',
      ...(payload || {})
    };
    const response = await fetch('/api/host/action', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(body),
      cache: 'no-store'
    });
    let data = {};
    try { data = await response.json(); } catch {}
    if (!response.ok) {
      const error = new Error(data.error || `HTTP ${response.status}`);
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return update(data);
  }

  function stopPolling() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  function startPolling() {
    if (timer) return;
    timer = setInterval(() => {
      if (!credentials || !snapshot?.active) return;
      enqueue('snapshot').catch(() => {});
    }, 1500);
  }

  function enqueue(action, payload = {}) {
    const run = async () => {
      try {
        if (action === 'start') {
          credentials = null;
          snapshot = null;
          persist();
          const result = await request('start', payload);
          if (result.active) startPolling();
          return result;
        }
        if (action === 'resume') {
          const level = snapshot?.match?.level || 1;
          if (!credentials) {
            const result = await request('start', {level});
            if (result.active) startPolling();
            return result;
          }
          try {
            const result = await request('resume');
            if (result.active) startPolling();
            return result;
          } catch (error) {
            // Render free instances are ephemeral. A lost server session gets
            // a fresh invite instead of leaving the host permanently stuck.
            if (error.status === 401 || error.status === 404) {
              credentials = null;
              snapshot = null;
              persist();
              const result = await request('start', {level});
              if (result.active) startPolling();
              return result;
            }
            throw error;
          }
        }
        if (!credentials) return {ok: false, error: 'Сессия хоста не сохранена'};
        const result = await request(action, payload);
        if (action === 'stop') {
          credentials = null;
          snapshot = result;
          persist();
          stopPolling();
        } else if (result.active) startPolling();
        return result;
      } catch (error) {
        if ((action === 'snapshot' || action === 'resume') && error.status === 401) {
          snapshot = null;
          persist();
        }
        return {ok: false, error: error.message || String(error), status: error.status};
      }
    };
    const result = queue.then(run, run);
    queue = result.catch(() => {});
    return result;
  }

  // A saved Render session is not consent by itself. Only the explicit switch
  // persisted by OnlineBloom can authorize an automatic resume after reload.
  // With no opt-in (including after storage reset), do not resume or poll.
  function hasOnlineOptIn() {
    try { return localStorage.getItem('candy-bloom-online-enabled') === '1'; }
    catch { return false; }
  }
  if (hasOnlineOptIn() && credentials && snapshot?.active) enqueue('resume');
  window.addEventListener('online', () => {
    if (hasOnlineOptIn() && credentials && snapshot?.active) enqueue('snapshot');
  });
  window.addEventListener('beforeunload', persist);

  window.CandyRenderHost = {
    isRemoteHost: true,
    action: enqueue,
    snapshot: () => snapshot,
    stopPolling
  };
})();
