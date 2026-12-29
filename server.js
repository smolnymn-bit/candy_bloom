/*
 * Candy Bloom Render server.
 * No npm dependencies: static PWA, match API, SSE and rating in one process.
 * Matches are deliberately in memory on Render's free plan. See README.md.
 */
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_LEVEL = Number.MAX_SAFE_INTEGER;
const MAX_RATING_ENTRIES = 10000;
const MAX_BODY = 256 * 1024;
// Bound each rating value so a sanitized map stays within safe integer totals.
const MAX_RATING_VALUE = Math.floor(Number.MAX_SAFE_INTEGER / MAX_RATING_ENTRIES);
const INVITE_TTL_MS = 15 * 60 * 1000;
const PORT = Number(process.env.PORT || 10000);
const WEB_ROOT = path.join(__dirname, 'web');
const AVATARS = new Set(['pink', 'mint', 'sky', 'lemon', 'grape', 'orange']);
const STATUSES = new Set(['playing', 'won', 'lost']);

// Internal state is never serialized into a client response. In particular,
// host tokens, guest tokens, pending requests and invite data stay private.
const matches = new Map();
const hosts = new Map();
const sseClients = new Map();

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function randomId(prefix) {
  return prefix + crypto.randomBytes(16).toString('hex');
}

function validId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{8,128}$/.test(value);
}

function clampLevel(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(1, Math.min(MAX_LEVEL, Math.round(number))) : 1;
}

function copy(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function isObject(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

function validAvatar(value) {
  return AVATARS.has(value);
}

function validNetworkProfile(game) {
  if (!isObject(game) || !isObject(game.network)) return false;
  const network = game.network;
  return typeof network.name === 'string' && network.name.trim().length > 0
    && network.name.trim().length <= 60 && validAvatar(network.avatar);
}

function numericMap(value) {
  const result = {};
  if (!isObject(value)) return result;
  const entries = Object.entries(value)
    .filter(([key]) => /^\d+$/.test(key) && Number.isSafeInteger(Number(key)) && Number(key) >= 1 && Number(key) <= MAX_LEVEL)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .slice(0, MAX_RATING_ENTRIES);
  for (const [key, value] of entries) {
    const number = Number(value);
    if (Number.isFinite(number) && number >= 0 && Math.round(number) <= MAX_RATING_VALUE) result[key] = number;
  }
  return result;
}

function networkTotals(network) {
  let totalScore = 0, totalTimeMs = 0, completed = 0;
  const scores = network && network.levelScores || {};
  const times = network && network.levelTimes || {};
  while (Object.prototype.hasOwnProperty.call(scores, String(completed + 1))) {
    const level = completed + 1, score = Number(scores[level]);
    if (!Number.isFinite(score) || score < 0) break;
    totalScore += Math.round(score);
    const time = Number(times[level]);
    if (Number.isFinite(time) && time >= 0) totalTimeMs += Math.round(time);
    completed = level;
  }
  return {totalScore, totalTimeMs, completed};
}

function isFinishedNetwork(value, completed) {
  // Only the legacy sixty-level save may be finished. New endless clients
  // explicitly clear the flag when they advance to level 61.
  return completed === 60 && (value.finished === true || value.finished == null);
}

/* Keep the client's network format, but recalculate derived rating fields. */
function normalizeNetwork(value) {
  if (!isObject(value)) throw new ApiError(400, 'Укажите имя и выберите аватар перед сетевой игрой.');
  const network = copy(value);
  network.name = String(network.name || '').trim().slice(0, 60);
  network.avatar = String(network.avatar || '');
  if (!network.name || !validAvatar(network.avatar)) {
    throw new ApiError(400, 'Укажите имя и выберите аватар перед сетевой игрой.');
  }
  network.levelScores = numericMap(value.levelScores);
  network.levelTimes = numericMap(value.levelTimes);
  network.levelStartedAt = Number.isFinite(Number(value.levelStartedAt)) && Number(value.levelStartedAt) >= 0
    ? Number(value.levelStartedAt) : Date.now();
  network.eventCounter = Number.isFinite(Number(value.eventCounter)) && Number(value.eventCounter) >= 0
    ? Number(value.eventCounter) : 0;
  const totals = networkTotals(network);
  network.totalScore = totals.totalScore;
  network.totalTimeMs = totals.totalTimeMs;
  network.levelsCompleted = totals.completed;
  // New clients explicitly send finished=false in endless mode. An omitted
  // flag at exactly sixty is accepted for compatibility with the old client.
  network.finished = isFinishedNetwork(value, totals.completed);
  network.finishedAt = network.finished
    ? (Number.isFinite(Number(value.finishedAt)) && Number(value.finishedAt) > 0 ? Number(value.finishedAt) : Date.now())
    : null;
  if (!isObject(network.lastResult)) network.lastResult = null;
  return network;
}

function sanitizeGame(value) {
  if (!isObject(value)) throw new ApiError(400, 'Пустое состояние игры.');
  const level = Number(value.level);
  if (!Number.isSafeInteger(level) || level < 1 || level > MAX_LEVEL) {
    throw new ApiError(400, 'Некорректный уровень игры.');
  }
  if (!Array.isArray(value.board) || value.board.length !== 8
    || value.board.some(row => !Array.isArray(row) || row.length !== 8)) {
    throw new ApiError(400, 'Некорректное игровое поле.');
  }
  if (!validNetworkProfile(value)) {
    throw new ApiError(400, 'Укажите имя и выберите аватар перед сетевой игрой.');
  }
  const game = copy(value);
  game.level = level;
  game.score = Number.isFinite(Number(game.score)) && Number(game.score) >= 0 ? Number(game.score) : 0;
  game.moves = Number.isFinite(Number(game.moves)) ? Number(game.moves) : 0;
  if (!STATUSES.has(game.status)) game.status = 'playing';
  game.network = normalizeNetwork(value.network);
  return game;
}

function player(deviceId, game) {
  const network = game && game.network;
  return {
    deviceId,
    name: network ? network.name : 'Игрок',
    avatar: network ? network.avatar : 'pink',
    game: game ? copy(game) : null
  };
}

function ratingPlayer(deviceId, game) {
  if (!validNetworkProfile(game)) return null;
  const network = game.network;
  const scores = numericMap(network.levelScores);
  const times = numericMap(network.levelTimes);
  const totals = networkTotals({levelScores:scores,levelTimes:times});
  const finished = isFinishedNetwork(network, totals.completed);
  return {
    deviceId,
    name: network.name.trim(),
    avatar: network.avatar,
    levelsCompleted: totals.completed,
    totalScore: totals.totalScore,
    totalTimeMs: totals.totalTimeMs,
    finished,
    finishedAt: finished ? Number(network.finishedAt || 0) : 0,
    level: clampLevel(game.level || totals.completed + 1),
    levelScores: copy(scores),
    levelTimes: copy(times),
    lastResult: isObject(network.lastResult) ? copy(network.lastResult) : null
  };
}

function calculateRating(hostGame, guestGame) {
  const players = [ratingPlayer('host', hostGame), ratingPlayer('guest', guestGame)].filter(Boolean);
  players.sort((left, right) => {
    const finished = Number(right.finished) - Number(left.finished);
    if (finished) return finished;
    const score = right.totalScore - left.totalScore;
    if (score) return score;
    return left.deviceId.localeCompare(right.deviceId);
  });
  const finished = players.filter(player => player.finished);
  const bestScore = finished.length ? Math.max(...finished.map(player => player.totalScore)) : null;
  const leaders = bestScore == null ? [] : finished.filter(player => player.totalScore === bestScore);
  const winner = leaders.length === 1 ? copy(leaders[0]) : null;
  const ranked = finished.length ? finished : players;
  const currentBest = ranked.length ? Math.max(...ranked.map(player => player.totalScore)) : null;
  const currentLeaders = currentBest == null ? [] : ranked.filter(player => player.totalScore === currentBest);
  const currentLeader = currentLeaders.length === 1 ? copy(currentLeaders[0]) : null;
  const complete = players.length >= 2 && players.every(player => player.finished);
  return {
    players,
    winner,
    currentLeader,
    currentLeaders: copy(currentLeaders),
    currentDraw: currentLeaders.length > 1,
    draw: leaders.length > 1,
    leaders: copy(leaders),
    complete,
    finalWinner: complete && winner ? copy(winner) : null,
    finalDraw: complete && leaders.length > 1,
    updatedAt: Date.now()
  };
}

function recalculateMatch(match) {
  const hostGame = match.host && match.host.game;
  const guestGame = match.guest && match.guest.game;
  match.rating = calculateRating(hostGame, guestGame);
  if (!hostGame || !guestGame) {
    match.status = 'waiting';
    match.result = null;
    match.revision = (match.revision || 0) + 1;
    match.updatedAt = Date.now();
    return match;
  }
  match.hostLevel = clampLevel(hostGame.level);
  match.guestLevel = clampLevel(guestGame.level);
  match.level = Math.min(match.hostLevel, match.guestLevel);
  match.status = match.rating.complete ? 'finished' : 'playing';
  match.result = match.rating.complete ? copy(match.rating) : null;
  match.revision = (match.revision || 0) + 1;
  match.updatedAt = Date.now();
  return match;
}

function publicMatch(match) {
  if (!match) return null;
  return copy({
    id: match.id,
    level: match.level,
    status: match.status,
    revision: match.revision || 0,
    result: match.result,
    host: match.host,
    guest: match.guest,
    rating: match.rating,
    hostLevel: match.hostLevel,
    guestLevel: match.guestLevel,
    updatedAt: match.updatedAt
  });
}

function createMatch(level) {
  const id = randomId('m');
  const match = {
    id,
    invite: randomId('i'),
    inviteExpiresAt: Date.now() + INVITE_TTL_MS,
    level: clampLevel(level),
    status: 'waiting',
    revision: 0,
    result: null,
    host: player('host', null),
    guest: player('', null),
    rating: calculateRating(null, null),
    pending: new Map(),
    approved: null,
    rejected: new Set(),
    guestSession: null,
    active: true,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
  recalculateMatch(match);
  matches.set(id, match);
  return match;
}

function findMatchByInvite(invite) {
  if (typeof invite !== 'string' || !invite) return null;
  for (const match of matches.values()) {
    if (match.active && match.invite === invite && match.inviteExpiresAt >= Date.now()) return match;
  }
  return null;
}

function findGuestSession(deviceId, token) {
  for (const match of matches.values()) {
    const session = match.guestSession;
    if (match.active && session && session.deviceId === deviceId && session.token === token) return match;
  }
  return null;
}

function authenticateHost(body) {
  if (!validId(body.deviceId) || typeof body.token !== 'string' || !body.token) {
    throw new ApiError(401, 'Сессия хоста завершена. Запустите соревнование заново.');
  }
  const session = hosts.get(body.deviceId);
  if (!session || session.token !== body.token) {
    throw new ApiError(401, 'Сессия хоста завершена. Запустите соревнование заново.');
  }
  const match = matches.get(session.matchId);
  if (!match) throw new ApiError(401, 'Матч не найден. Запустите соревнование заново.');
  session.lastSeen = Date.now();
  return {session, match};
}

function authenticateGuest(match, deviceId, token) {
  const session = match && match.guestSession;
  if (!match.active || !session || session.deviceId !== deviceId || session.token !== token) {
    throw new ApiError(401, 'Сессия завершена. Нужно повторное одобрение хоста.');
  }
  session.lastSeen = Date.now();
}

function requestOrigin(req) {
  if (process.env.PUBLIC_URL) {
    try { return new URL(process.env.PUBLIC_URL).origin; } catch { /* use request origin */ }
  }
  const forwarded = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const host = String(req.headers.host || 'localhost');
  const hostname = host.split(':')[0];
  const defaultProtocol = /\.onrender\.com$/i.test(hostname) ? 'https' : 'http';
  const protocol = forwarded === 'https' || forwarded === 'http' ? forwarded : defaultProtocol;
  return `${protocol}://${host}`;
}

function hostSnapshot(match, session, req) {
  const connected = !!(match.active && match.guestSession);
  const inviteUrl = match.active && !connected
    ? `${requestOrigin(req)}/?invite=${encodeURIComponent(match.invite)}` : null;
  return {
    ok: true,
    active: !!match.active,
    background: false,
    wifi: true,
    lanIp: null,
    port: null,
    connected,
    resumable: connected,
    persistent: !!match.active,
    sessionSaved: false,
    onlineEnabled: !!match.active,
    sse: true,
    https: requestOrigin(req).startsWith('https:'),
    caFingerprint: null,
    inviteUrl,
    bootstrapUrl: null,
    error: '',
    pending: [...match.pending.values()].map(request => ({
      requestId: request.requestId,
      deviceId: request.deviceId,
      name: request.name,
      avatar: request.avatar,
      known: false,
      hasSavedGame: false
    })),
    match: publicMatch(match),
    hasSavedMatch: false,
    hostDeviceId: session.deviceId,
    hostToken: session.token
  };
}

function approvedResponse(match) {
  return {
    ok: true,
    status: 'approved',
    token: match.guestSession.token,
    match: publicMatch(match),
    sse: true,
    resumable: true
  };
}

function pendingResponse(request) {
  return {ok: true, status: 'pending', requestId: request.requestId};
}

function matchEvent(match) {
  return `event: match\ndata: ${JSON.stringify({match: publicMatch(match), sse: true})}\n\n`;
}

function broadcastMatch(match) {
  const clients = sseClients.get(match.id);
  if (!clients) return;
  const event = matchEvent(match);
  for (const response of clients) {
    try { response.write(event); } catch { clients.delete(response); }
  }
}

function closeMatchEvents(matchId) {
  const clients = sseClients.get(matchId);
  if (!clients) return;
  for (const response of clients) {
    try { response.end(); } catch { /* already closed */ }
  }
  sseClients.delete(matchId);
}

function hostAction(body, req) {
  const action = String(body.action || '');
  if (action === 'start') {
    const match = createMatch(body.level);
    const session = {deviceId: randomId('h'), token: randomId('t'), matchId: match.id, lastSeen: Date.now()};
    hosts.set(session.deviceId, session);
    return hostSnapshot(match, session, req);
  }

  const {session, match} = authenticateHost(body);
  if (action === 'snapshot' || action === 'resume') return hostSnapshot(match, session, req);
  if (!match.active && action !== 'stop') throw new ApiError(409, 'Соревнование завершено. Запустите его заново.');
  if (action === 'state') {
    match.host = player('host', sanitizeGame(body.game));
    recalculateMatch(match);
    broadcastMatch(match);
    return hostSnapshot(match, session, req);
  }
  if (action === 'approve') {
    if (!match.active) throw new ApiError(409, 'Соревнование завершено.');
    if (match.guestSession) throw new ApiError(409, 'Текущее подключение активно. Дождитесь его завершения.');
    const request = match.pending.get(String(body.requestId || ''));
    if (!request) throw new ApiError(404, 'Запрос уже обработан или устарел.');
    match.pending.delete(request.requestId);
    match.rejected.delete(request.invite);
    match.approved = {deviceId: request.deviceId, invite: request.invite};
    match.guestSession = {deviceId: request.deviceId, token: randomId('g'), lastSeen: Date.now()};
    match.guest = player(request.deviceId, match.guest && match.guest.deviceId === request.deviceId ? match.guest.game : null);
    recalculateMatch(match);
    broadcastMatch(match);
    return hostSnapshot(match, session, req);
  }
  if (action === 'reject') {
    const request = match.pending.get(String(body.requestId || ''));
    if (!request) throw new ApiError(404, 'Запрос уже обработан или устарел.');
    match.pending.delete(request.requestId);
    match.rejected.add(request.invite);
    return hostSnapshot(match, session, req);
  }
  if (action === 'refresh') {
    if (match.guestSession) throw new ApiError(409, 'Сначала завершите текущее подключение.');
    match.invite = randomId('i');
    match.inviteExpiresAt = Date.now() + INVITE_TTL_MS;
    match.pending.clear();
    match.approved = null;
    match.rejected.clear();
    return hostSnapshot(match, session, req);
  }
  if (action === 'stop') {
    match.active = false;
    match.guestSession = null;
    match.pending.clear();
    match.approved = null;
    match.inviteExpiresAt = 0;
    closeMatchEvents(match.id);
    return hostSnapshot(match, session, req);
  }
  throw new ApiError(400, 'Неизвестное действие хоста.');
}

function joinGuest(body) {
  if (!validId(body.deviceId)) throw new ApiError(400, 'Некорректный deviceId.');
  const match = findMatchByInvite(body.invite);
  if (!match) throw new ApiError(403, 'Приглашение недействительно. Попросите хоста показать новый QR код.');
  const name = String(body.name || '').trim();
  const avatar = String(body.avatar || '');
  if (!name) throw new ApiError(400, 'Введите имя перед подключением.');
  if (name.length > 60) throw new ApiError(400, 'Имя слишком длинное.');
  if (!validAvatar(avatar)) throw new ApiError(400, 'Выберите аватар перед подключением.');
  if (match.guestSession) {
    if (match.guestSession.deviceId === body.deviceId) return approvedResponse(match);
    throw new ApiError(409, 'Текущее подключение активно. Дождитесь нового QR кода хоста.');
  }
  if (match.approved) {
    if (match.approved.deviceId === body.deviceId) {
      // The token is issued only after host approval. The secret invite and
      // device id are both required, just as in the Android LAN flow.
      match.guestSession = {deviceId: body.deviceId, token: randomId('g'), lastSeen: Date.now()};
      return approvedResponse(match);
    }
    throw new ApiError(409, 'Текущее подключение активно. Дождитесь нового QR кода хоста.');
  }
  let request = [...match.pending.values()].find(item => item.deviceId === body.deviceId);
  if (!request) {
    if (match.pending.size >= 20) throw new ApiError(429, 'Слишком много ожидающих запросов.');
    request = {
      requestId: randomId('r'), deviceId: body.deviceId, name, avatar,
      invite: match.invite, createdAt: Date.now()
    };
    match.pending.set(request.requestId, request);
  } else {
    request.name = name;
    request.avatar = avatar;
  }
  return pendingResponse(request);
}

function guestSession(query) {
  const deviceId = query.get('deviceId') || '';
  const token = query.get('token') || '';
  const invite = query.get('invite') || '';
  if (token) {
    const match = findGuestSession(deviceId, token);
    if (!match) throw new ApiError(401, 'Сессия завершена. Нужно повторное одобрение хоста.');
    return approvedResponse(match);
  }
  if (!invite) throw new ApiError(400, 'Отсутствует invite или токен сессии.');
  const match = findMatchByInvite(invite);
  if (!match) throw new ApiError(403, 'Запрос не найден или приглашение устарело.');
  if (match.guestSession && match.guestSession.deviceId === deviceId) return approvedResponse(match);
  if (match.approved && match.approved.deviceId === deviceId) {
    match.guestSession = {deviceId, token: randomId('g'), lastSeen: Date.now()};
    recalculateMatch(match);
    broadcastMatch(match);
    return approvedResponse(match);
  }
  const pending = [...match.pending.values()].find(item => item.deviceId === deviceId);
  if (pending) return pendingResponse(pending);
  if (match.rejected.has(invite)) throw new ApiError(403, 'Хост отклонил подключение.');
  throw new ApiError(403, 'Запрос не найден или приглашение устарело.');
}

function guestState(body) {
  const match = findGuestSession(body.deviceId, body.token);
  if (!match) throw new ApiError(401, 'Сессия завершена. Нужно повторное одобрение хоста.');
  match.guest = player(body.deviceId, sanitizeGame(body.game));
  recalculateMatch(match);
  broadcastMatch(match);
  return {ok: true, match: publicMatch(match), sse: true, resumable: true};
}

function sendJson(response, status, value) {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(body);
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new ApiError(413, 'Состояние игры слишком большое.'));
        request.removeAllListeners('data');
        request.resume();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      if (size > MAX_BODY) return;
      if (!chunks.length) return resolve({});
      try {
        const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!isObject(value)) throw new Error('object required');
        resolve(value);
      } catch { reject(new ApiError(400, 'Некорректный JSON запрос.')); }
    });
    request.on('error', reject);
  });
}

function handleEvents(request, response, match) {
  response.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
    'X-Content-Type-Options': 'nosniff'
  });
  response.flushHeaders();
  let clients = sseClients.get(match.id);
  if (!clients) { clients = new Set(); sseClients.set(match.id, clients); }
  clients.add(response);
  response.write(matchEvent(match));
  const heartbeat = setInterval(() => {
    try { response.write(': heartbeat\n\n'); } catch { /* closed below */ }
  }, 15000);
  response.on('close', () => {
    clearInterval(heartbeat);
    clients.delete(response);
    if (!clients.size) sseClients.delete(match.id);
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webmanifest': 'application/manifest+json',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8'
};

function serveStatic(request, response, url) {
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch { return sendJson(response, 400, {ok: false, error: 'Некорректный путь'}); }
  if (pathname === '/') pathname = '/index.html';
  const file = path.resolve(WEB_ROOT, '.' + pathname);
  if (file !== WEB_ROOT && !file.startsWith(WEB_ROOT + path.sep)) {
    return sendJson(response, 403, {ok: false, error: 'Доступ запрещён'});
  }
  fs.stat(file, (error, stat) => {
    if (error || !stat.isFile()) {
      // Client-side navigation fallback; API routes are handled above.
      if (request.headers.accept && request.headers.accept.includes('text/html') && !path.extname(pathname)) {
        return serveStatic(request, response, new URL('/index.html', url));
      }
      return sendJson(response, 404, {ok: false, error: 'Файл не найден'});
    }
    const extension = path.extname(file).toLowerCase();
    response.writeHead(200, {
      'Content-Type': MIME[extension] || 'application/octet-stream',
      'Content-Length': stat.size,
      // The service worker provides cache-first offline loads; HTTP caches must not
      // keep an old shell alive when the user explicitly reloads from the server.
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer'
    });
    if (request.method === 'HEAD') return response.end();
    fs.createReadStream(file).pipe(response);
  });
}

async function routeApi(request, response, url) {
  const pathname = url.pathname;
  if (pathname === '/api/info' && request.method === 'GET') {
    return sendJson(response, 200, {
      ok: true, service: 'candy-bloom-render', version: 2,
      endless: true, levelCheckpoint: 600,
      active: [...matches.values()].some(match => match.active)
    });
  }
  if (pathname === '/api/host/action' && request.method === 'POST') {
    const body = await readJson(request);
    return sendJson(response, 200, hostAction(body, request));
  }
  if (pathname === '/api/join' && request.method === 'POST') {
    const body = await readJson(request);
    return sendJson(response, 200, joinGuest(body));
  }
  if (pathname === '/api/session' && request.method === 'GET') {
    return sendJson(response, 200, guestSession(url.searchParams));
  }
  if (pathname === '/api/state' && request.method === 'POST') {
    const body = await readJson(request);
    return sendJson(response, 200, guestState(body));
  }
  if (pathname === '/api/events' && request.method === 'GET') {
    const deviceId = url.searchParams.get('deviceId') || '';
    const token = url.searchParams.get('token') || '';
    const match = findGuestSession(deviceId, token);
    if (!match) throw new ApiError(401, 'Сессия завершена');
    return handleEvents(request, response, match);
  }
  return sendJson(response, 404, {ok: false, error: 'API route not found'});
}

const server = http.createServer(async (request, response) => {
  let url;
  try { url = new URL(request.url, 'http://localhost'); }
  catch { return sendJson(response, 400, {ok: false, error: 'Некорректный URL'}); }
  try {
    if (url.pathname.startsWith('/api/')) return await routeApi(request, response, url);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return sendJson(response, 405, {ok: false, error: 'Method not allowed'});
    }
    return serveStatic(request, response, url);
  } catch (error) {
    if (response.headersSent) {
      try { response.end(); } catch { /* already closed */ }
      return;
    }
    const status = error instanceof ApiError ? error.status : 500;
    if (status >= 500) console.error(error);
    return sendJson(response, status, {ok: false, error: error.message || 'Внутренняя ошибка сервера'});
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Candy Bloom Render listening on 0.0.0.0:${PORT}`);
});

function shutdown() {
  for (const matchId of sseClients.keys()) closeMatchEvents(matchId);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

// Exported only for the local test suite; the server still starts normally.
module.exports = {server, matches, hosts, calculateRating, sanitizeGame};
