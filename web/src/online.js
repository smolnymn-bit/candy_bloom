/* Candy Bloom Online — native LAN and Render HTTP host/guest client. */
(function () {
  'use strict';
  const $ = (selector, root = document) => root.querySelector(selector);
  const renderSite = !window.AndroidGame;
  const remoteHost = renderSite && new URLSearchParams(location.search).get('host') === '1' && !!window.CandyRenderHost?.isRemoteHost;
  const isHost = !!window.AndroidGame || remoteHost;
  const TOTAL_LEVELS = '∞';
  const enabledKey = 'candy-bloom-online-enabled';
  const deviceKey = 'candy-bloom-online-device-id';
  const profileKey = 'candy-bloom-online-profile';
  const serverKey = 'candy-bloom-online-server';
  const AVATARS = [
    {id:'pink',color:'#ff8fbd',accent:'#fff0f7',mouth:'M22 39 Q32 49 42 39',extra:'<circle cx="48" cy="16" r="5" fill="#fff3a6"/>'},
    {id:'mint',color:'#71d6b0',accent:'#e9fff6',mouth:'M22 38 Q32 47 42 38',extra:'<path d="M45 12l3 6 6 1-5 4 1 6-5-3-5 3 1-6-5-4 6-1z" fill="#fff3a6"/>'},
    {id:'sky',color:'#75bfff',accent:'#edf6ff',mouth:'M23 40 Q32 45 41 40',extra:'<circle cx="18" cy="17" r="4" fill="#fff"/>'},
    {id:'lemon',color:'#f4cf62',accent:'#fff9df',mouth:'M22 38 Q32 50 42 38',extra:'<path d="M45 12l3 6 6 1-5 4 1 6-5-3-5 3 1-6-5-4 6-1z" fill="#fff"/>'},
    {id:'grape',color:'#b58ae8',accent:'#f5edff',mouth:'M23 39 Q32 47 41 39',extra:'<circle cx="48" cy="17" r="5" fill="#fff"/>'},
    {id:'orange',color:'#ffad66',accent:'#fff3e8',mouth:'M22 39 Q32 48 42 39',extra:'<path d="M45 12l3 6 6 1-5 4 1 6-5-3-5 3 1-6-5-4 6-1z" fill="#fff3a6"/>'}
  ];
  const modal = $('#onlineModal');
  const modalContent = $('#onlineModalContent');
  // Only an explicit switch/join writes this opt-in. Invites and tokens are data.
  let enabled = readStorage(enabledKey) === '1';
  let modalKind = null;
  let hostSnapshot = null;
  let hostLoadedMatch = null;
  let lastHostGame = '';
  let hostStateSending = false;
  let hostStateDirty = false;
  let seenPending = new Set();
  const savedServer = !isHost ? readSavedServer() : null;
  let apiBase = !isHost ? (savedServer?.baseUrl || location.origin) : '';
  let guestDeviceId = isHost ? '' : (savedServer?.deviceId || loadDeviceId());
  let guestInvite = !isHost ? (new URLSearchParams(location.search).get('invite') || savedServer?.invite || '') : '';
  let guestToken = !isHost ? (savedServer?.token || '') : '';
  let guestJoinPending = false;
  let guestJoinStarted = false;
  let guestPollBusy = false;
  let guestSending = false;
  let guestDirty = false;
  let guestLoadedMatch = null;
  let lastGuestGame = '';
  let guestErrorShown = false;
  let guestOutageToastShown = false;
  let guestOfflineMode = !enabled;
  let guestOfflineAvailable = false;
  let guestConnectionState = enabled && guestToken ? 'reconnecting' : 'offline';
  let guestSseSupported = false;
  let guestEvents = null;
  let guestReconnectTimer = null;
  let savedAddressRetryTimer = null;
  let savedAddressProbeBusy = false;
  let savedAddressAnnounced = false;
  let guestApprovedShown = false;
  let toastTimer = null;
  let currentProfile = readProfile();
  let profileDraft = {name:currentProfile?.name || '',avatar:currentProfile?.avatar || ''};
  let profileNext = null;
  let seenLevelEvents = new Set();
  let finalSignature = '';
  let installAvailable = !!window.CandyPWA?.hasPrompt?.();
  let pwaInstalled = readStorage('candy-bloom-pwa-installed') === '1';

  function grantOnlineOptIn() {
    enabled = true;
    guestOfflineMode = false;
    writeStorage(enabledKey, '1');
  }
  function revokeOnlineOptIn() {
    enabled = false;
    guestOfflineMode = true;
    writeStorage(enabledKey, '0');
    clearTimeout(guestReconnectTimer); guestReconnectTimer = null;
    clearTimeout(savedAddressRetryTimer); savedAddressRetryTimer = null;
    if (guestEvents) { guestEvents.close(); guestEvents = null; }
    window.CandyBloom.setNetworkActive(false);
    renderOpponent(null, isHost ? 'host' : 'guest');
  }
  function readStorage(key) { try { return localStorage.getItem(key); } catch { return null; } }
  function writeStorage(key, value) { try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch {} }
  function normalizeServerUrl(value) {
    try {
      const url = new URL(String(value || ''));
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
      return url.origin;
    } catch { return ''; }
  }
  function readSavedServer() {
    try {
      const value = JSON.parse(readStorage(serverKey) || 'null');
      if (!value || typeof value !== 'object') return null;
      const baseUrl = normalizeServerUrl(value.baseUrl);
      if (!baseUrl) return null;
      return {baseUrl, invite:String(value.invite || ''), token:String(value.token || ''), deviceId:String(value.deviceId || '')};
    } catch { return null; }
  }
  function saveGuestServer() {
    if (isHost) return;
    const baseUrl = normalizeServerUrl(apiBase || location.origin);
    if (!baseUrl) return;
    writeStorage(serverKey, JSON.stringify({baseUrl, invite:guestInvite || '', token:guestToken || '', deviceId:guestDeviceId}));
  }
  function esc(value) { return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function readProfile() {
    try {
      const value = JSON.parse(readStorage(profileKey) || 'null');
      if (!value || typeof value.name !== 'string' || !value.name.trim()) return null;
      if (!AVATARS.some(avatar => avatar.id === value.avatar)) return null;
      return {name:value.name.trim().slice(0,24),avatar:value.avatar};
    } catch { return null; }
  }
  function avatarMarkup(id, size = 40) {
    const avatar = AVATARS.find(item => item.id === id) || AVATARS[0];
    return `<svg class="online-avatar-svg" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" fill="${avatar.color}" stroke="${avatar.accent}" stroke-width="3"/><circle cx="23" cy="27" r="4" fill="#49304f"/><circle cx="41" cy="27" r="4" fill="#49304f"/><circle cx="24" cy="26" r="1.3" fill="#fff"/><circle cx="42" cy="26" r="1.3" fill="#fff"/><path d="${avatar.mouth}" fill="none" stroke="#49304f" stroke-width="3" stroke-linecap="round"/>${avatar.extra}</svg>`;
  }
  function formatNumber(value) { return Number(value || 0).toLocaleString('ru-RU'); }
  function formatDuration(value) {
    const seconds = Math.max(0, Math.round(Number(value || 0) / 1000));
    if (seconds < 60) return `${seconds} сек`;
    const minutes = Math.floor(seconds / 60), rest = seconds % 60;
    if (minutes < 60) return `${minutes} мин ${rest} сек`;
    return `${Math.floor(minutes / 60)} ч ${minutes % 60} мин`;
  }
  function randomDeviceId() {
    const bytes = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    return 'd' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  }
  function loadDeviceId() {
    let id = readStorage(deviceKey) || '';
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(id)) { id = randomDeviceId(); writeStorage(deviceKey, id); }
    return id;
  }
  function nativeAction(action, payload = {}) {
    if (remoteHost) return window.CandyRenderHost.action(action === 'refreshInvite' ? 'refresh' : action, payload);
    if (!isHost || !window.AndroidGame || typeof window.AndroidGame.onlineAction !== 'function') return {ok:false, error:'Native online bridge is unavailable'};
    try { return JSON.parse(window.AndroidGame.onlineAction(action, JSON.stringify(payload)) || '{}'); }
    catch (error) { return {ok:false, error:String(error.message || error)}; }
  }
  function nativeSnapshot() {
    if (remoteHost) return window.CandyRenderHost?.snapshot() || null;
    if (!isHost || !window.AndroidGame || typeof window.AndroidGame.onlineSnapshot !== 'function') return null;
    try { return JSON.parse(window.AndroidGame.onlineSnapshot() || '{}'); } catch { return null; }
  }
  async function api(path, options = {}) {
    const target = path.startsWith('/api/') && apiBase ? apiBase + path : path;
    const response = await fetch(target, {cache:'no-store', ...options});
    let data = {};
    try { data = await response.json(); } catch {}
    if (!response.ok) { const error = new Error(data.error || `HTTP ${response.status}`); error.status = response.status; error.data = data; throw error; }
    return data;
  }
  function toast(text, avatar = null, duration = 3200) {
    const element = $('#toast'); if (!element) return;
    clearTimeout(toastTimer);
    if (avatar) element.innerHTML = `${avatarMarkup(avatar, 30)}<span>${esc(text)}</span>`;
    else element.textContent = text;
    element.hidden = false;
    toastTimer = setTimeout(() => { element.hidden = true; }, duration);
  }
  function statusLabel(status) {
    return status === 'playing' ? 'Идёт соревнование' : status === 'finished' ? 'Соревнование завершено' : status === 'waiting' ? 'Ожидание игрока' : 'Офлайн';
  }
  function statusClass(active, connected) { return active ? connected ? 'online' : 'waiting' : 'offline'; }
  function openOnlineModal(kind, html) {
    // Settings and online connection are different steps, not stacked modals.
    if ($('#modal') && !$('#modal').hidden) window.CandyBloom?.closeModal?.();
    modalKind = kind; modalContent.innerHTML = html; window.CandyBloom?.prepareModalScroll?.(modalContent); modal.hidden = false; document.body.style.overflow = 'hidden';
    setTimeout(() => { const close = $('.online-close', modal); if (close) close.focus(); }, 0);
  }
  function closeOnlineModal() {
    modal.hidden = true; modalKind = null;
    if ($('#modal')?.hidden) document.body.style.overflow = '';
  }
  function openProfileModal(next = null) {
    profileNext = next;
    profileDraft = {name:currentProfile?.name || '',avatar:currentProfile?.avatar || ''};
    renderProfileModal();
  }
  function renderProfileModal() {
    const choices = AVATARS.map(avatar => `<button type="button" class="online-avatar-choice ${profileDraft.avatar === avatar.id ? 'selected' : ''}" data-online-action="avatar" data-avatar="${avatar.id}" aria-label="Аватар ${avatar.id}" aria-pressed="${profileDraft.avatar === avatar.id}">${avatarMarkup(avatar.id, 54)}</button>`).join('');
    openOnlineModal('profile', `<h2 id="onlineModalTitle">Ваш профиль</h2><p>Укажите имя и выберите аватар. Они будут видны в рейтинге и уведомлениях.</p><label class="online-profile-label" for="onlineNameInput">Имя игрока</label><input id="onlineNameInput" class="online-name-input" type="text" maxlength="24" required autocomplete="nickname" placeholder="Введите ваше имя" value="${esc(profileDraft.name)}"><div class="online-avatar-grid" aria-label="Выбор аватара">${choices}</div><div id="onlineProfileError" class="online-error" hidden></div><div class="online-actions"><button class="primary-button" data-online-action="profile-save">Сохранить и играть</button><button class="secondary-button" data-online-action="close">Позже</button></div>`);
    setTimeout(() => { const input = $('#onlineNameInput'); if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); } }, 0);
  }
  function saveProfile() {
    const input = $('#onlineNameInput'); if (input) profileDraft.name = input.value;
    const name = profileDraft.name.trim(), error = $('#onlineProfileError');
    if (!name || !profileDraft.avatar) {
      if (error) { error.hidden = false; error.textContent = 'Введите имя и выберите аватар'; }
      return;
    }
    currentProfile = {name:name.slice(0,24),avatar:profileDraft.avatar};
    writeStorage(profileKey, JSON.stringify(currentProfile));
    window.CandyBloom.setNetworkProfile?.(currentProfile);
    const next = profileNext; profileNext = null;
    closeOnlineModal(); toast('Профиль сохранён', currentProfile.avatar);
    if (next === 'host-start') startHost();
    else if (next === 'guest-join') { showGuestPending('Профиль сохранён. Отправляем запрос…'); joinGuest(); }
    else if (enabled && ((isHost && hostSnapshot?.active) || guestToken)) { if (isHost) sendHostState(true); else reconnectGuest(); }
  }
  function showError(message) {
    openOnlineModal('error', `<h2 id="onlineModalTitle">Сетевая игра</h2><div class="online-error">${esc(message || 'Неизвестная ошибка')}</div><div class="online-actions"><button class="secondary-button" data-online-action="close">Закрыть</button></div>`);
  }
  function showCertificateSettingsFallback(message = '') {
    openOnlineModal('certificate', `<h2 id="onlineModalTitle">Настройки сертификата</h2><p>Обычный браузер не может гарантированно открыть системный центр сертификатов Android и не может незаметно добавить CA в доверенные хранилища.</p>${message ? `<div class="online-error">${esc(message)}</div>` : ''}<ol class="online-help"><li>Скачайте публичный CA на bootstrap-странице после проверки отпечатка.</li><li>Откройте <b>Настройки Android → Безопасность → Шифрование и учётные данные → Установить сертификат → CA сертификат</b>.</li><li>Выберите <code>candy-bloom-lan-ca.crt</code> и подтвердите импорт. Названия пунктов зависят от прошивки.</li></ol><p class="online-help">Проверка сертификата остаётся включенной. Если браузер не поддерживает пользовательские CA, используйте браузер с такой поддержкой; не обходите предупреждение TLS.</p><div class="online-actions"><button class="secondary-button" data-online-action="close">Понятно</button></div>`);
  }
  function openCertificateSettings() {
    if (!isHost || !window.AndroidGame || typeof window.AndroidGame.openCertificateSettings !== 'function') {
      showCertificateSettingsFallback(); return;
    }
    try {
      const result = JSON.parse(window.AndroidGame.openCertificateSettings() || '{}');
      if (!result.ok) { showCertificateSettingsFallback(result.error || 'Системные настройки сертификатов недоступны на этом устройстве.'); return; }
      toast(result.action === 'com.android.settings.TRUSTED_CREDENTIALS_USER'
        ? 'Открыты настройки сертификатов Android. Импорт CA подтвердите вручную.'
        : 'Открыты настройки безопасности Android. Найдите установку CA сертификата.');
    } catch (error) {
      showCertificateSettingsFallback(String(error.message || error || 'Не удалось открыть настройки Android.'));
    }
  }
  function showHostModal() { modalKind = 'host'; renderHostModal(hostSnapshot); }
  function renderHostModal(snapshot) {
    if (!snapshot || (modalKind !== 'host' && modalKind !== 'qr')) return;
    const match = snapshot.match;
    const connected = !!snapshot.connected;
    const active = !!snapshot.active;
    const secureInvite = snapshot.inviteUrl;
    const invite = snapshot.bootstrapUrl || secureInvite;
    let html = `<h2 id="onlineModalTitle">Соревнование</h2><span class="online-status ${statusClass(active, connected)}">${active ? connected ? 'Соревнование идёт' : 'Ожидание соперника' : 'Офлайн'}</span>`;
    html += remoteHost
      ? `<p class="online-help">Render-сервер доступен в интернете. Отправьте ссылку или QR сопернику; повторное одобрение потребуется только для нового приглашения.</p>`
      : `<p class="online-help">Только локальный Wi-Fi. Сотовая сеть и внешний сервер не используются. Сервер запускается только для сетевого сеанса.</p>`;
    if (snapshot.error) html += `<div class="online-error">${esc(snapshot.error)}</div>`;
    if (invite && !connected) {
      html += `<div class="online-qr-wrap"><div class="online-qr-code" id="onlineQr"></div></div><code class="online-url">${esc(invite)}</code>`;
      if (snapshot.bootstrapUrl && secureInvite) html += `<p class="online-help">QR открывает проверку публичного CA. После ручного импорта сертификат и игра используют HTTPS: <b>${esc(secureInvite)}</b></p>`;
      if (snapshot.caFingerprint) html += `<p class="online-help">SHA-256 публичного CA: <code>${esc(snapshot.caFingerprint)}</code></p>`;
    } else if (connected) {
      html += `<p>Соперник подключён. Закройте это окно и продолжайте соревнование.</p>`;
    } else if (!active) {
      if (snapshot.persistent && snapshot.onlineEnabled && (snapshot.sessionSaved || snapshot.match)) {
        html += `<p>Сеанс сохранён. Сервер автоматически перезапустится при появлении Wi-Fi; приглашённый игрок вернётся в тот же матч без QR и повторного одобрения.</p>`;
      } else {
        html += `<p>Сервер остановлен. Нажмите «Запустить сеанс», чтобы снова показать QR. Повторное подключение потребует нового одобрения.</p>`;
      }
    }
    const pending = snapshot.pending || [];
    if (pending.length) {
      html += `<h3>Запросы на подключение</h3>` + pending.map(request => `<div class="online-pending-card"><strong>${esc(request.name || 'Игрок')}</strong><small>${esc(request.deviceId)}</small><small>${request.known ? 'Устройство известно' : 'Новое устройство'}${request.hasSavedGame ? ' • есть сохранённая партия' : ''}</small><div class="online-actions"><button class="primary-button" data-online-action="approve" data-request-id="${esc(request.requestId)}">Разрешить</button><button class="secondary-button" data-online-action="reject" data-request-id="${esc(request.requestId)}">Отклонить</button></div></div>`).join('');
    }
    html += `<div class="online-actions">${invite && !connected ? `<button class="secondary-button" data-online-action="refresh">Обновить QR</button>` : ''}${!remoteHost && (snapshot.bootstrapUrl || snapshot.error) ? `<button class="secondary-button" data-online-action="certificate-settings">Настройки CA</button>` : ''}${active ? `<button class="secondary-button" data-online-action="stop">Завершить соревнование</button>` : `<button class="primary-button" data-online-action="start">${snapshot.persistent && snapshot.onlineEnabled && (snapshot.sessionSaved || snapshot.match) ? 'Продолжить сохранённый сеанс' : 'Запустить сеанс'}</button>`}<button class="secondary-button" data-online-action="close">Закрыть</button></div>`;
    openOnlineModal('host', html);
    if (invite && !connected) drawQr(invite);
  }
  function drawQr(url) {
    const target = $('#onlineQr'); if (!target) return;
    try {
      const qr = qrcode(0, 'M'); qr.addData(url); qr.make(); target.innerHTML = qr.createSvgTag({cellSize:4, margin:4, scalable:true});
    } catch (error) { target.innerHTML = `<p class="online-error">Не удалось отрисовать QR. Откройте ссылку вручную.</p>`; }
  }
  function showApproval(request) {
    openOnlineModal('approval', `<h2 id="onlineModalTitle">Запрос на подключение</h2><p>Разрешить этому устройству присоединиться к соревнованию?</p><div class="online-pending-card"><strong>${esc(request.name || 'Игрок')}</strong><small>${esc(request.deviceId)}</small><small>${request.known ? 'Устройство известно' : 'Новое устройство — партия начнётся с нуля'}${request.hasSavedGame ? ' • незавершённая партия будет восстановлена после одобрения' : ''}</small></div><div class="online-actions"><button class="primary-button" data-online-action="approve" data-request-id="${esc(request.requestId)}">Разрешить</button><button class="secondary-button" data-online-action="reject" data-request-id="${esc(request.requestId)}">Отклонить</button><button class="text-button" data-online-action="close">Позже</button></div>`);
  }
  function showGuestPending(text) {
    openOnlineModal('guest', `<h2 id="onlineModalTitle">Подключение к игре</h2><span class="online-status waiting">Ожидание хоста</span><p>${esc(text || 'Запрос отправлен. Дождитесь подтверждения на телефоне хоста.')}</p><p class="online-help">${renderSite ? 'Сервер доступен во время активного сеанса на Render.' : 'Сервер доступен только во время активного сеанса на Wi-Fi.'}</p><div class="online-actions"><button class="secondary-button" data-online-action="close">Закрыть</button></div>`);
  }
  function showGuestApproved() {
    if (!currentProfile) { if (modalKind !== 'profile') openProfileModal(); return; }
    if (guestApprovedShown) return;
    guestApprovedShown = true;
    if (modalKind === 'guest') closeOnlineModal();
    toast('Подключение подтверждено. Соревнование началось!');
    setTimeout(() => { if (!isHost && window.CandyPWA?.hasPrompt() && modal.hidden) openPwaModal(); }, 0);
  }
  function showGuestError(message) {
    openOnlineModal('guest', `<h2 id="onlineModalTitle">Соединение закрыто</h2><div class="online-error">${esc(message || 'Сетевой сеанс завершён.')}</div><p>Нажмите «Присоединиться к игре» для повторного подключения к сохранённой сессии. Если сервер остановлен явно, понадобится новое приглашение хоста.</p><div class="online-actions"><button class="primary-button" data-online-action="join">Присоединиться к игре</button><button class="secondary-button" data-online-action="offline">Играть офлайн</button></div>`);
  }
  function openPwaModal() {
    if ((isHost && !remoteHost) || pwaIsInstalled()) { toast('Игра уже установлена как приложение'); updateSettingsRow(); return; }
    if (!window.isSecureContext) {
      openOnlineModal('pwa', `<h2 id="onlineModalTitle">HTTPS нужен для PWA</h2><p>${renderSite ? 'Откройте сайт по HTTPS-адресу Render. Локальный HTTP-адрес не даёт браузеру secure context.' : 'Обычный LAN HTTP-адрес не даёт браузеру secure context, поэтому service worker и установку нельзя включить обходным путём.'}</p><p class="online-help">${renderSite ? 'Render автоматически подключает TLS для адреса onrender.com.' : 'Отсканируйте QR хоста заново: bootstrap-страница проверит публичный CA и предложит явно принять или отклонить сертификат. Импорт CA выполняется вручную в настройках браузера/Android.'}</p><div class="online-actions"><button class="secondary-button" data-online-action="close">Отменить установку</button></div>`);
      return;
    }
    const registrationError = window.CandyPWA?.registrationError?.();
    if (registrationError) {
      openOnlineModal('pwa', `<h2 id="onlineModalTitle">Service worker не зарегистрирован</h2><div class="online-error">${esc(registrationError)}</div><p class="online-help">Проверьте, что сертификат доверенный и адрес открыт по HTTPS. Мы не отключаем проверку сертификата.</p><div class="online-actions"><button class="primary-button" data-online-action="pwa-retry">Повторить</button><button class="secondary-button" data-online-action="close">Отменить</button></div>`);
      return;
    }
    if (installAvailable && window.CandyPWA?.hasPrompt()) {
      openOnlineModal('pwa', `<h2 id="onlineModalTitle">Установить Candy Bloom?</h2><p>Игра будет доступна офлайн, а ярлык появится в лаунчере или на рабочем столе. Данные игры останутся в этом браузере до удаления данных сайта.</p><div class="online-actions"><button class="primary-button" data-online-action="pwa-install">Принять и установить</button><button class="secondary-button" data-online-action="close">Отклонить</button></div>`);
    } else {
      openOnlineModal('pwa', `<h2 id="onlineModalTitle">Добавить на главный экран</h2><p>Откройте меню браузера и выберите <b>Установить приложение</b> или <b>На экран Домой</b>. Service worker сохранит офлайн-оболочку после загрузочного подключения.</p><p class="online-help">Установка требует вашего подтверждения в браузере. Данные не удаляются при закрытии игры.</p><div class="online-actions"><button class="primary-button" data-online-action="pwa-retry">Проверить установку</button><button class="secondary-button" data-online-action="close">Отменить</button></div>`);
    }
  }
  async function installPwa() {
    if (!window.CandyPWA || !window.CandyPWA.hasPrompt()) { openPwaModal(); return; }
    const outcome = await window.CandyPWA.prompt(); closeOnlineModal();
    toast(outcome === 'accepted' ? 'Candy Bloom устанавливается' : 'Установка отклонена');
  }
  async function retryPwaRegistration() {
    if (!window.CandyPWA) { openPwaModal(); return; }
    await window.CandyPWA.register();
    openPwaModal();
  }
  function notifyLevelResult(result) {
    if (!result || typeof result !== 'object') return;
    const signature = String(result.eventId || [result.name, result.level, result.score, result.timeMs, result.totalScore].join(':'));
    if (seenLevelEvents.has(signature)) return;
    seenLevelEvents.add(signature);
    const name = result.name || currentProfile?.name || 'Игрок';
    const score = Number(result.score || 0);
    const time = formatDuration(result.timeMs);
    const total = Number.isFinite(Number(result.totalScore)) ? ` • всего ${formatNumber(result.totalScore)}` : '';
    toast(`${name}: уровень ${Number(result.level || 0)} • ${time} • ${formatNumber(score)} баллов${total}`, result.avatar || currentProfile?.avatar, 5200);
  }
  function onlinePanels() {
    let panels = $('#onlinePanels');
    if (!panels) {
      panels = document.createElement('div'); panels.id = 'onlinePanels'; panels.className = 'online-panels';
    }
    // Keep the HUD above the board and put network panels immediately after
    // boosters: board → boosters → opponent/rating. The hint stays below them.
    const column = $('.game-column');
    const boosters = $('.boosters');
    if (column && boosters && boosters.parentNode === column) {
      if (panels.parentNode !== column || panels.previousElementSibling !== boosters) {
        column.insertBefore(panels, boosters.nextSibling);
      }
    } else if (column && (panels.parentNode !== column || column.lastElementChild !== panels)) column.append(panels);
    else if (!column && !panels.parentNode) document.body.append(panels);
    return panels;
  }
  function renderRating(match, role) {
    let panel = $('#onlineRating');
    if (!panel) {
      panel = document.createElement('div'); panel.id = 'onlineRating'; panel.className = 'online-rating'; panel.hidden = true;
      onlinePanels().append(panel);
    }
    const rating = match && match.rating;
    const players = rating && Array.isArray(rating.players) ? rating.players : [];
    if (!match || (!players.length && !match.active)) { panel.hidden = true; return; }
    panel.hidden = false;
    const rows = players.map(player => `<div class="online-rating-row"><span>${avatarMarkup(player.avatar, 28)} <b>${esc(player.name)}</b></span><small>${Number(player.levelsCompleted || 0)} уровней • бесконечно</small><strong>${formatNumber(player.totalScore)} бал.</strong></div>`).join('');
    let result = '<small class="online-rating-help">Рейтинг обновляется после каждого уровня</small>';
    if (rating?.complete && rating.finalWinner) {
      const winner = rating.finalWinner;
      result = `<div class="online-winner">🏆 Победитель: <b>${esc(winner.name)}</b> — ${formatNumber(winner.totalScore)} баллов</div>`;
    } else if (rating?.complete && rating.finalDraw) {
      const names = (rating.leaders || []).map(player => player.name).join(', ');
      result = `<div class="online-winner">Финальная ничья: <b>${esc(names)}</b></div>`;
    } else if (rating?.winner) {
      const leader = rating.winner;
      result = `<div class="online-winner">Текущий лидер: <b>${esc(leader.name)}</b> — ${formatNumber(leader.totalScore)} баллов</div>`;
    } else if (rating?.currentLeader) {
      const leader = rating.currentLeader;
      result = `<div class="online-winner">Текущий лидер: <b>${esc(leader.name)}</b> — ${formatNumber(leader.totalScore)} баллов</div>`;
    } else if (rating?.currentDraw) {
      const names = (rating.currentLeaders || []).map(player => player.name).join(', ');
      result = `<div class="online-winner">Текущая ничья: <b>${esc(names)}</b></div>`;
    } else if (rating?.draw) {
      const names = (rating.leaders || []).map(player => player.name).join(', ');
      result = `<div class="online-winner">Текущая ничья: <b>${esc(names)}</b></div>`;
    }
    panel.innerHTML = `<div class="online-rating-title"><strong>Рейтинг соревнования</strong><small>Побеждает максимум баллов в бесконечном соревновании</small></div>${rows || '<small class="online-rating-help">Ожидаем результаты игроков</small>'}${result}`;
    const signature = rating ? `${rating.updatedAt || ''}:${rating.complete ? 'complete' : 'playing'}:${rating.finalWinner?.deviceId || ''}:${rating.finalWinner?.totalScore || ''}:${rating.finalDraw ? 'draw' : ''}` : '';
    if (rating?.complete && rating.finalWinner && signature !== finalSignature) {
      finalSignature = signature;
      toast(`Победитель: ${rating.finalWinner.name} — ${formatNumber(rating.finalWinner.totalScore)} баллов`, rating.finalWinner.avatar, 7000);
    } else if (rating?.complete && rating.finalDraw && signature !== finalSignature) {
      finalSignature = signature;
      toast('Финиш! Победители с одинаковым результатом: ' + (rating.leaders || []).map(player => player.name).join(', '), null, 7000);
    }
  }
  function renderOpponent(match, role) {
    let panel = $('#onlineOpponent');
    const panels = onlinePanels();
    if (!panel) {
      panel = document.createElement('div'); panel.id = 'onlineOpponent'; panel.className = 'online-opponent'; panel.hidden = true;
      panels.insertBefore(panel, $('#onlineRating'));
    }
    const opponent = match && (role === 'host' ? match.guest : match.host);
    const game = opponent && opponent.game;
    if (game) notifyLevelResult(game.network && game.network.lastResult);
    renderRating(match, role);
    if (!game) { panel.hidden = true; return; }
    panel.hidden = false;
    panel.innerHTML = `<div><strong>${esc(opponent.name || 'Соперник')}</strong><small>Уровень ${Number(game.level || match.level || 1)} • ${esc(statusLabel(match.status))}</small></div><div>Счёт <b>${Number(game.score || 0).toLocaleString('ru-RU')}</b> • ходов <b>${Number(game.moves || 0)}</b></div>`;
  }
  function ensureSettingsRow() {
    removeLegacyJoinHeader();
    const list = $('#modalContent .settings-list'); if (!list) return;
    let row = list.querySelector('.online-setting-row');
    if (!row) {
      row = document.createElement('div'); row.className = 'setting-row online-setting-row';
      row.innerHTML = isHost
        ? `<div class="setting-copy online-setting-copy"><strong>Сетевая игра</strong><small class="online-setting-status">${renderSite ? 'Render • ссылка для соперника' : 'Только Wi-Fi • сервер включается с QR'}</small></div><div class="online-setting-actions"><button class="online-qr-button" data-online-action="profile">Имя и аватар</button>${renderSite ? '<button class="online-qr-button" data-online-action="pwa">PWA</button>' : ''}<button class="switch online-switch" data-online-action="toggle" role="switch" aria-checked="false" aria-label="Сетевая игра"></button><button class="online-qr-button" data-online-action="qr" hidden>Показать QR код</button></div>`
        : `<div class="setting-copy online-setting-copy"><strong>Сетевая игра</strong><small class="online-setting-status">Офлайн-игра доступна • сервер проверяется по кнопке</small></div><div class="online-setting-actions"><button class="online-qr-button" data-online-action="profile">Имя и аватар</button><button class="online-qr-button" data-online-action="pwa">PWA</button><button class="online-qr-button" data-online-action="offline" hidden>Играть офлайн</button>${renderSite ? '<button class="online-qr-button" data-online-action="host">Создать матч</button>' : ''}<button class="online-qr-button" data-online-action="join">Присоединиться к игре</button></div>`;
      list.append(row);
    }
    const reloadButton=$('#modalContent .pwa-reload-button');
    const pwaButton=row.querySelector('[data-online-action="pwa"]');
    const actions=row.querySelector('.online-setting-actions');
    if(reloadButton&&pwaButton&&actions&&reloadButton.parentElement!==actions)pwaButton.insertAdjacentElement('afterend',reloadButton);
    updateSettingsRow();
    removeLegacyJoinHeader();
  }
  function removeLegacyJoinHeader() {
    // The join control belongs only in Settings; never render it in the header.
    $('#onlineJoinHeader')?.remove();
  }
  function pwaIsInstalled() {
    try { return pwaInstalled || !!window.CandyPWA?.isStandalone?.() || readStorage('candy-bloom-pwa-installed') === '1'; }
    catch { return pwaInstalled; }
  }
  function markPwaInstalled() {
    pwaInstalled = true;
    writeStorage('candy-bloom-pwa-installed', '1');
    updateSettingsRow();
  }
  function updateSettingsRow() {
    const row = $('.online-setting-row'); if (!row) return;
    const toggle = row.querySelector('[data-online-action="toggle"]');
    const qr = row.querySelector('[data-online-action="qr"]');
    const status = row.querySelector('.online-setting-status');
    if (toggle) { toggle.setAttribute('aria-checked', String(enabled)); toggle.classList.toggle('on', enabled); }
    if (qr) { qr.hidden = !enabled; const text = hostSnapshot && hostSnapshot.active ? 'Открыть подключение' : 'Показать QR код'; if (qr.textContent !== text) qr.textContent = text; }
    if (status) {
      const text = isHost
        ? (!enabled ? 'Офлайн по умолчанию • онлайн включается вручную' : hostSnapshot && hostSnapshot.active ? (renderSite ? 'Сеанс активен • Render' : 'Сеанс активен • только Wi-Fi') : (renderSite ? 'Включено • создайте ссылку для соперника' : 'Включено • сервер запустится с QR'))
        : guestOfflineMode ? 'Офлайн по умолчанию • нажмите «Присоединиться» для онлайн'
        : guestConnectionState === 'reconnecting' ? 'Сервер недоступен • можно переподключиться или играть офлайн'
        : (guestToken ? 'Сохранённая сессия • можно переподключиться' : 'Офлайн-игра • присоединение по сохранённому адресу');
      if (status.textContent !== text) status.textContent = text;
    }
    const pwa = row.querySelector('[data-online-action="pwa"]');
    if (pwa) pwa.hidden = pwaIsInstalled();
    const offline = row.querySelector('[data-online-action="offline"]');
    if (offline) offline.hidden = !guestOfflineAvailable || guestOfflineMode;
    const join = row.querySelector('[data-online-action="join"]');
    if (join) {
      const text = enabled && guestOfflineMode ? 'Вернуться в онлайн' : guestToken ? 'Переподключиться' : 'Присоединиться к игре';
      if (join.textContent !== text) join.textContent = text;
    }
  }
  async function startHost() {
    if (!isHost) return;
    grantOnlineOptIn();
    if (!currentProfile) { openProfileModal('host-start'); return; }
    window.CandyBloom.setNetworkProfile?.(currentProfile);
    if (window.CandyBloom.isBusy()) { toast('Дождитесь окончания хода'); return; }
    const level = window.CandyBloom.getState().game.level || 1;
    const resumeSaved = !!(hostSnapshot && hostSnapshot.persistent
      && (hostSnapshot.sessionSaved || hostSnapshot.match));
    const result = await nativeAction(resumeSaved ? 'resume' : 'start', resumeSaved ? {userInitiated:true} : {level, persistent:true, userInitiated:true});
    if (!result || result.ok === false) { showError(result && result.error || (remoteHost ? 'Не удалось запустить Render-сервер' : 'Не удалось запустить Wi-Fi сервер')); return; }
    hostSnapshot = result;
    if (!result.active) {
      window.CandyBloom.setNetworkActive(false);
      renderHost(result); showHostModal(); return;
    }
    window.CandyBloom.setNetworkActive(true);
    const match = result.match;
    if (match && match.host && match.host.game && window.CandyBloom.loadNetworkGame(match.host.game)) {
      window.CandyBloom.setNetworkProfile?.(currentProfile);
      hostLoadedMatch = match.id; lastHostGame = ''; sendHostState(true);
    } else if (match && window.CandyBloom.startNetworkLevel(match.level, true)) {
      hostLoadedMatch = match.id; lastHostGame = '';
      sendHostState(true);
    }
    renderHost(hostSnapshot); showHostModal();
  }
  async function sendHostState(force = false) {
    if (!isHost || !enabled || !hostSnapshot || !hostSnapshot.active || hostSnapshot.background || !hostSnapshot.match || window.CandyBloom.isBusy()) return;
    if (hostStateSending) { hostStateDirty = true; return; }
    const game = window.CandyBloom.getState().game, serialized = JSON.stringify(game);
    if (!force && serialized === lastHostGame) return;
    hostStateSending = true;
    try {
      const result = await nativeAction('state', {game});
      if (!result || result.ok === false) return;
      lastHostGame = serialized; hostSnapshot = result; renderHost(result);
    } catch {} finally {
      hostStateSending = false;
      if (hostStateDirty) { hostStateDirty = false; sendHostState(true); }
    }
  }
  function renderHost(snapshot) {
    if (!snapshot) return;
    hostSnapshot = snapshot;
    if (!enabled) {
      window.CandyBloom.setNetworkActive(false);
      renderOpponent(null, 'host');
      updateSettingsRow();
      return;
    }
    if (snapshot.active && !currentProfile && modalKind !== 'profile') openProfileModal();
    window.CandyBloom.setNetworkActive(!!snapshot.active);
    if (currentProfile) window.CandyBloom.setNetworkProfile?.(currentProfile);
    if (snapshot.active && snapshot.match && hostLoadedMatch !== snapshot.match.id && !window.CandyBloom.isBusy()) {
      const match = snapshot.match;
      const restored = match.host && match.host.game && window.CandyBloom.loadNetworkGame(match.host.game);
      if (restored) {
        window.CandyBloom.setNetworkProfile?.(currentProfile);
        hostLoadedMatch = match.id; lastHostGame = ''; sendHostState(true);
      } else if (window.CandyBloom.startNetworkLevel(match.level, true)) {
        hostLoadedMatch = match.id; lastHostGame = '';
        sendHostState(true);
      }
    }
    renderOpponent(snapshot.active ? snapshot.match : null, 'host'); updateSettingsRow();
    const pending = snapshot.pending || [];
    const fresh = pending.filter(request => !seenPending.has(request.requestId));
    pending.forEach(request => seenPending.add(request.requestId));
    if (fresh.length && snapshot.active && !snapshot.background) showApproval(fresh[0]);
    if (modalKind === 'host' || modalKind === 'qr') renderHostModal(snapshot);
  }
  function clearInviteFromUrl() {
    try { const url = new URL(location.href); url.searchParams.delete('invite'); history.replaceState(null, '', url.pathname + url.search + url.hash); } catch {}
  }
  function setGuestConnectionState(state) {
    guestConnectionState = state;
    updateSettingsRow();
  }
  function openJoinModal(message = '') {
    const saved = readSavedServer() || savedServer;
    const base = apiBase || saved?.baseUrl || location.origin;
    openOnlineModal('join', `<h2 id="onlineModalTitle">Присоединиться к игре</h2><p>Адрес запоминается на этом устройстве. После обрыва связи повторное подключение выполняется без QR.</p><label class="online-profile-label" for="onlineServerInput">Адрес сервера</label><input id="onlineServerInput" class="online-name-input" type="url" inputmode="url" placeholder="https://192.168.1.20:8766" value="${esc(base)}"><label class="online-profile-label" for="onlineInviteInput">Invite из QR или ссылки</label><input id="onlineInviteInput" class="online-name-input" type="text" placeholder="Необязательно для сохранённой сессии" value="${esc(guestInvite)}"><div id="onlineJoinError" class="online-error" ${message ? '' : 'hidden'}>${esc(message)}</div><div class="online-actions"><button class="primary-button" data-online-action="join-confirm">Подключиться</button><button class="secondary-button" data-online-action="close">Офлайн-игра</button></div>`);
  }
  function joinModalError(message) {
    const error = $('#onlineJoinError'); if (error) { error.hidden = false; error.textContent = message; }
  }
  function scheduleSavedAddressProbe(delay = 5000) {
    clearTimeout(savedAddressRetryTimer); savedAddressRetryTimer = null;
    if (!enabled || isHost || guestOfflineMode || !readSavedServer()?.baseUrl || guestToken || guestInvite) return;
    savedAddressRetryTimer = setTimeout(probeSavedServer, delay);
  }
  async function probeSavedServer() {
    if (!enabled || isHost || guestOfflineMode || savedAddressProbeBusy) return;
    const saved = readSavedServer();
    if (!saved?.baseUrl || guestToken || guestInvite) return;
    savedAddressProbeBusy = true;
    apiBase = saved.baseUrl;
    setGuestConnectionState('reconnecting');
    try {
      const info = await api('/api/info');
      if (guestOfflineMode) return;
      if (!info.active) {
        savedAddressAnnounced = false; guestOfflineAvailable = true;
        setGuestConnectionState('offline'); updateSettingsRow();
      } else {
        setGuestConnectionState('waiting');
        if (!savedAddressAnnounced) {
          savedAddressAnnounced = true;
          toast('Сохранённый сервер найден. Нажмите «Присоединиться к игре».');
        }
      }
    } catch (error) {
      if (!guestOfflineMode) {
        savedAddressAnnounced = false; guestOfflineAvailable = true;
        setGuestConnectionState('offline'); updateSettingsRow();
      }
    } finally {
      savedAddressProbeBusy = false;
      scheduleSavedAddressProbe(infoActiveForRetry() ? 15000 : 5000);
    }
  }
  function infoActiveForRetry() {
    // A found server gets a slower probe; an offline address is retried often
    // enough to notice when the host wakes up.
    return guestConnectionState === 'waiting';
  }
  function scheduleGuestReconnect() {
    if (!enabled || guestReconnectTimer) return;
    guestReconnectTimer = setTimeout(() => {
      guestReconnectTimer = null;
      if (!enabled) return;
      if (guestToken || guestInvite) reconnectGuest();
      else scheduleSavedAddressProbe(2500);
    }, 2500);
  }
  function handleGuestNetworkError(error) {
    if (!enabled || isHost || guestOfflineMode) return;
    guestOfflineAvailable = true;
    if (modalKind === 'guest') closeOnlineModal();
    if (!guestErrorShown) {
      guestErrorShown = true;
      setGuestConnectionState('reconnecting');
      saveGuestServer();
      if (!guestOutageToastShown) {
        guestOutageToastShown = true;
        toast('Сервер временно недоступен. Попробуем подключиться снова…');
      }
    }
    updateSettingsRow();
    // Keep retrying even when an earlier request already reported the outage.
    scheduleGuestReconnect();
  }
  function reconnectGuest(manual = false) {
    if (!manual && !enabled) return;
    if (isHost || (guestOfflineMode && !manual)) return;
    if (manual) {
      grantOnlineOptIn();
      guestErrorShown = false;
      guestOutageToastShown = false;
      clearTimeout(guestReconnectTimer); guestReconnectTimer = null;
      clearTimeout(savedAddressRetryTimer); savedAddressRetryTimer = null;
    }
    if (!guestToken && !guestInvite) { if (manual) openJoinModal(); return; }
    if (!currentProfile) { openProfileModal(guestToken ? null : 'guest-join'); return; }
    setGuestConnectionState('reconnecting');
    updateSettingsRow();
    if (guestToken) pollGuest();
    else { guestJoinPending = true; joinGuest(); }
  }
  function goOffline() {
    if (isHost) return;
    revokeOnlineOptIn();
    // Keep the approved session in storage, but stop all automatic network
    // activity. The current board becomes an ordinary single-player game.
    guestOfflineAvailable = false;
    guestJoinPending = false; guestErrorShown = false; guestOutageToastShown = false;
    clearTimeout(guestReconnectTimer); guestReconnectTimer = null;
    clearTimeout(savedAddressRetryTimer); savedAddressRetryTimer = null;
    if (guestEvents) { guestEvents.close(); guestEvents = null; }
    saveGuestServer(); setGuestConnectionState('offline');
    window.CandyBloom.setNetworkActive(false);
    renderOpponent(null, 'guest'); updateSettingsRow();
    closeOnlineModal(); window.CandyBloom.closeModal();
    toast('Офлайн-режим включён. Сохранённая онлайн-сессия осталась в настройках.');
  }
  async function joinGuest() {
    if (!enabled || isHost || guestOfflineMode || guestJoinStarted) return;
    if (guestToken) { reconnectGuest(); return; }
    if (!guestInvite) { openJoinModal(); return; }
    if (!currentProfile) { guestJoinPending = false; openProfileModal('guest-join'); return; }
    window.CandyBloom.setNetworkProfile?.(currentProfile);
    apiBase = normalizeServerUrl(apiBase) || location.origin;
    saveGuestServer();
    guestJoinStarted = true;
    try {
      await api('/api/join', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({deviceId:guestDeviceId, invite:guestInvite, name:currentProfile.name, avatar:currentProfile.avatar})});
      if (guestOfflineMode) return;
      guestJoinPending = true; saveGuestServer(); showGuestPending(); pollGuest();
    } catch (error) {
      guestJoinPending = false;
      if (!guestOfflineMode) { if (error.status === 401 || error.status === 403) guestFailed(error); else handleGuestNetworkError(error); }
    } finally { guestJoinStarted = false; }
  }
  function connectGuestEvents() {
    if (!enabled || isHost || guestOfflineMode || !guestSseSupported || !guestToken || !window.EventSource) return;
    if (guestEvents) guestEvents.close();
    const query = new URLSearchParams(); query.set('deviceId', guestDeviceId); query.set('token', guestToken);
    const events = new EventSource(apiBase + '/api/events?' + query.toString()); guestEvents = events;
    const receive = event => {
      if (guestEvents !== events || guestOfflineMode) return;
      try { const data = JSON.parse(event.data); if (data.match) handleGuestMatch(data.match); } catch {}
    };
    events.addEventListener('match', receive); events.onmessage = receive;
    events.onopen = () => {
      if (guestEvents !== events || guestOfflineMode) return;
      guestErrorShown = false; guestOfflineAvailable = false;
      setGuestConnectionState('online'); updateSettingsRow();
    };
    events.onerror = () => {
      if (guestEvents !== events || guestOfflineMode) return;
      events.close(); guestEvents = null;
      handleGuestNetworkError(new Error('SSE connection closed'));
    };
  }
  async function pollGuest() {
    if (!enabled || isHost || guestOfflineMode || guestPollBusy || (!guestToken && !(guestInvite && guestJoinPending && currentProfile))) return;
    guestPollBusy = true;
    try {
      const query = new URLSearchParams(); query.set('deviceId', guestDeviceId);
      if (guestToken) query.set('token', guestToken); else query.set('invite', guestInvite);
      const data = await api('/api/session?' + query.toString());
      if (guestOfflineMode) return;
      if (data.sse) guestSseSupported = true;
      if (data.status === 'pending' && !guestToken) { setGuestConnectionState('waiting'); showGuestPending(); return; }
      if (data.status === 'approved') {
        if (data.token && data.token !== guestToken) { guestToken = data.token; guestInvite = ''; guestJoinPending = false; clearInviteFromUrl(); }
        guestJoinPending = false; guestErrorShown = false; guestOutageToastShown = false; guestOfflineAvailable = false;
        setGuestConnectionState('online'); saveGuestServer(); updateSettingsRow();
        handleGuestMatch(data.match); showGuestApproved(); connectGuestEvents();
      }
    } catch (error) {
      if (guestOfflineMode) return;
      if (error.status === 401 || error.status === 403) guestFailed(error); else handleGuestNetworkError(error);
    } finally { guestPollBusy = false; }
  }
  function handleGuestMatch(match) {
    if (!enabled || !match || guestOfflineMode) return;
    if (!currentProfile) { if (modalKind !== 'profile') openProfileModal(); return; }
    window.CandyBloom.setNetworkActive(true);
    if (currentProfile) window.CandyBloom.setNetworkProfile?.(currentProfile);
    renderOpponent(match, 'guest');
    if (match.id !== guestLoadedMatch && !window.CandyBloom.isBusy()) {
      const restored = match.guest && match.guest.game && window.CandyBloom.loadNetworkGame(match.guest.game);
      if (restored) {
        window.CandyBloom.setNetworkProfile?.(currentProfile);
        lastGuestGame = '';
        setTimeout(() => sendGuestState(true), 0);
      } else if (window.CandyBloom.startNetworkLevel(match.level, true)) {
        lastGuestGame = '';
        setTimeout(() => sendGuestState(true), 0);
      } else return;
      guestLoadedMatch = match.id; guestApprovedShown = false;
    }
  }
  async function sendGuestState(force = false) {
    if (!enabled || isHost || guestOfflineMode || !guestToken || guestSending) { if (guestSending) guestDirty = true; return; }
    if (window.CandyBloom.isBusy()) return;
    const game = window.CandyBloom.getState().game, serialized = JSON.stringify(game);
    if (!force && serialized === lastGuestGame) return;
    guestSending = true;
    try {
      const data = await api('/api/state', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({deviceId:guestDeviceId, token:guestToken, game})});
      if (guestOfflineMode) return;
      if (data.sse) guestSseSupported = true;
      lastGuestGame = serialized; handleGuestMatch(data.match); connectGuestEvents();
    } catch (error) { if (!guestOfflineMode) { if (error.status === 401 || error.status === 403) guestFailed(error); else handleGuestNetworkError(error); } }
    finally { guestSending = false; if (guestDirty && !guestOfflineMode) { guestDirty = false; sendGuestState(true); } }
  }
  function guestFailed(error) {
    if (!enabled || guestOfflineMode) return;
    guestErrorShown = true; guestOfflineAvailable = true;
    clearTimeout(guestReconnectTimer); guestReconnectTimer = null;
    clearTimeout(savedAddressRetryTimer); savedAddressRetryTimer = null;
    if (guestEvents) { guestEvents.close(); guestEvents = null; }
    guestToken = ''; guestInvite = ''; guestJoinPending = false; guestLoadedMatch = null; lastGuestGame = ''; guestSseSupported = false;
    saveGuestServer(); setGuestConnectionState('offline'); updateSettingsRow();
    window.CandyBloom.setNetworkActive(false);
    renderOpponent(null, 'guest'); showGuestError((error && error.message) || 'Сессия завершена. Нажмите «Присоединиться к игре».');
  }
  function resetOptIn() {
    revokeOnlineOptIn();
    guestJoinPending = false; guestJoinStarted = false; guestErrorShown = false;
    guestOutageToastShown = false; guestLoadedMatch = null; lastGuestGame = '';
    hostLoadedMatch = null; lastHostGame = '';
    if (isHost && hostSnapshot?.active) {
      const result = nativeAction('stop');
      if (result) hostSnapshot = result;
    }
    hostSnapshot = null;
    window.CandyBloom.setNetworkActive(false);
    renderOpponent(null, isHost ? 'host' : 'guest');
    updateSettingsRow();
  }
  async function toggleOnline() {
    if (enabled) revokeOnlineOptIn();
    else grantOnlineOptIn();
    if (!enabled && isHost && hostSnapshot && hostSnapshot.active) { const result = await nativeAction('stop'); if (result) hostSnapshot = result; }
    updateSettingsRow(); closeOnlineModal();
    toast(enabled ? 'Сетевая игра включена вручную. Нажмите «Показать QR код» для запуска сеанса.' : 'Офлайн-режим включён. Онлайн можно включить вручную.');
  }
  async function handleOnlineAction(action, element) {
    if (action === 'close') { closeOnlineModal(); return; }
    if (action === 'join') { window.CandyBloom?.closeModal?.(); if (guestToken || guestInvite) reconnectGuest(true); else openJoinModal(); return; }
    if (action === 'join-confirm') {
      const base = normalizeServerUrl($('#onlineServerInput')?.value);
      if (!base) { joinModalError('Введите корректный HTTP или HTTPS адрес'); return; }
      const previousBase = readSavedServer()?.baseUrl || apiBase;
      if (base !== previousBase) { guestToken = ''; guestInvite = ''; }
      apiBase = base;
      grantOnlineOptIn();
      const invite = ($('#onlineInviteInput')?.value || '').trim();
      if (invite) guestInvite = invite;
      saveGuestServer();
      if (!guestToken && !guestInvite) { joinModalError('Для новой сессии нужен invite из QR или сохранённая сессия'); scheduleSavedAddressProbe(1000); return; }
      closeOnlineModal();
      reconnectGuest(true); return;
    }
    if (action === 'profile') { openProfileModal(); return; }
    if (action === 'host') {
      const url = new URL(location.href); url.search = ''; url.hash = ''; url.searchParams.set('host', '1');
      location.assign(url.toString()); return;
    }
    if (action === 'certificate-settings') { openCertificateSettings(); return; }
    if (action === 'avatar') {
      profileDraft.avatar = element.dataset.avatar || '';
      const input = $('#onlineNameInput'); if (input) profileDraft.name = input.value;
      renderProfileModal(); return;
    }
    if (action === 'profile-save') { saveProfile(); return; }
    if (action === 'pwa') { window.CandyPWA?.requestPersistentStorage?.(); openPwaModal(); return; }
    if (action === 'pwa-install') { installPwa(); return; }
    if (action === 'pwa-retry') { retryPwaRegistration(); return; }
    if (action === 'offline') { goOffline(); return; }
    if (action === 'toggle') { await toggleOnline(); return; }
    if (action === 'qr' || action === 'start') { if (!hostSnapshot || !hostSnapshot.active) await startHost(); else showHostModal(); return; }
    if (action === 'stop') { const result = await nativeAction('stop'); if (result) hostSnapshot = result; hostLoadedMatch = null; lastHostGame = ''; closeOnlineModal(); renderHost(hostSnapshot); return; }
    if (action === 'refresh') { const result = await nativeAction('refreshInvite'); if (result && result.ok !== false) { hostSnapshot = result; showHostModal(); } else showError(result && result.error); return; }
    if (action === 'approve' || action === 'reject') {
      const result = await nativeAction(action, {requestId:element.dataset.requestId});
      if (!result || result.ok === false) { showError(result && result.error); return; }
      hostSnapshot = result; renderHost(result);
      if (action === 'approve') { closeOnlineModal(); toast('Соперник подключён. Соревнование началось!'); }
      else showHostModal();
      return;
    }
  }
  function init() {
    ensureSettingsRow();
    if (currentProfile) window.CandyBloom.setNetworkProfile?.(currentProfile);
    window.addEventListener('candy-network-level-complete', event => notifyLevelResult(event.detail));
    window.addEventListener('candy-pwa-install-available', () => {
      // A fresh install prompt means this browser can still install the PWA;
      // clear a stale flag left by an earlier installation.
      if (!window.CandyPWA?.isStandalone?.()) {
        pwaInstalled = false; writeStorage('candy-bloom-pwa-installed', null);
      }
      installAvailable = true; updateSettingsRow();
      if (enabled && !isHost && guestToken && modal.hidden && window.CandyPWA?.hasPrompt()) openPwaModal();
    });
    window.addEventListener('candy-pwa-installed', () => {
      installAvailable = false; markPwaInstalled();
      if (modalKind === 'pwa') closeOnlineModal();
      toast('Candy Bloom установлен');
    });
    window.addEventListener('candy-pwa-registration-error', () => { if (modalKind === 'pwa') openPwaModal(); });
    const observer = new MutationObserver(ensureSettingsRow); observer.observe($('#modalContent'), {childList:true, subtree:true});
    if (isHost) {
      const snapshot = nativeSnapshot();
      if (snapshot && snapshot.ok !== false) {
        hostSnapshot = snapshot;
        if (enabled) renderHost(snapshot);
        else { window.CandyBloom.setNetworkActive(false); renderOpponent(null, 'host'); updateSettingsRow(); }
      }
    } else {
      // Saved credentials alone are not consent. Only a previously explicit
      // opt-in may reconnect; otherwise the game remains offline.
      guestOfflineMode = !enabled;
      if (enabled && (guestToken || guestInvite)) {
        if (guestToken) reconnectGuest();
        else { guestJoinPending = false; showGuestPending('Отправка запроса на подключение…'); joinGuest(); }
      } else if (enabled && savedServer?.baseUrl) {
        apiBase = savedServer.baseUrl; probeSavedServer();
      } else {
        guestConnectionState = 'offline';
        window.CandyBloom.setNetworkActive(false); updateSettingsRow();
      }
    }
    window.addEventListener('online', () => {
      if (!enabled) return;
      if (guestToken || guestInvite) reconnectGuest();
      else if (readSavedServer()?.baseUrl) probeSavedServer();
    });
    window.addEventListener('offline', () => {
      if (isHost || guestOfflineMode) return;
      guestOfflineAvailable = true; setGuestConnectionState('offline'); updateSettingsRow();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || !enabled) return;
      if (guestToken || guestInvite) { if (guestConnectionState !== 'online') reconnectGuest(); }
      else if (readSavedServer()?.baseUrl) probeSavedServer();
    });
    window.addEventListener('beforeunload', saveGuestServer);
    document.addEventListener('click', event => {
      const element = event.target.closest('[data-online-action]'); if (!element) return;
      event.preventDefault(); event.stopPropagation(); handleOnlineAction(element.dataset.onlineAction, element);
    });
    modal.addEventListener('click', event => { if (event.target === modal) closeOnlineModal(); });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !modal.hidden) { event.preventDefault(); event.stopPropagation(); closeOnlineModal(); }
    }, true);
    setInterval(() => {
      if (!enabled) return;
      if (isHost) { const snapshot = nativeSnapshot(); if (snapshot && snapshot.ok !== false) renderHost(snapshot); sendHostState(); }
      else if (!guestOfflineMode) { if (!guestEvents) pollGuest(); sendGuestState(); }
    }, 500);
  }
  window.OnlineBloom = {getSnapshot:() => hostSnapshot, getGuest:() => ({deviceId:guestDeviceId, invite:guestInvite, token:guestToken, baseUrl:apiBase, state:guestConnectionState, offlineMode:guestOfflineMode, offlineAvailable:guestOfflineAvailable, optIn:enabled}), startHost, sendHostState, sendGuestState, reconnectGuest, openJoinModal, probeSavedServer, resetOptIn};
  init();
})();
