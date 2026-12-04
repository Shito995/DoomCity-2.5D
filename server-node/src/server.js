// Игровой сервер 2.5D (Node.js). Один адрес для игры (туннель Cloudflare смотрит сюда):
//   /game/v1/call     POST { method, params, actionKey } → конверт GameAPI; действия считает только сервер
//   /game/v1/ws       WebSocket (ключ входа в ?token=…): события героя; дальше — другие игроки, чат, PvP
//   /game/v1/health   состояние для DoomCity Server Manager
//   /game/v1/admin/…  API админки 2.5D и редактора мира (только SuperAdmin/Admin)
//   /api/…            пересылается PHP-серверу 2.5D (вход, регистрация, аккаунты, права)
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { loadConfig } from './config.js';
import { Store } from './Store.js';
import { Game } from './Game.js';
import { adminRoute } from './admin.js';

const VERSION = '0.13.0';
const cfg = loadConfig();
const store = new Store(cfg);
const sockets = new Map();   // accountId -> Set<WebSocket>
const game = new Game({
  store,
  onPlayer: (account, characterId, res) => {
    for (const ws of sockets.get(account.accountId) || []) if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'player', player: res.player }));
  },
});
const started = Date.now();
let requests = 0, errors = 0;

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '600' };
function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...CORS });
  res.end(JSON.stringify(body));
}

function readBody(req, limit = 65536) {
  return new Promise((resolve, reject) => {
    let size = 0; const parts = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
}

/** /api/* → PHP (тот же путь, заголовки входа и тело как есть). */
async function proxyPhp(req, res) {
  try {
    const body = ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : await readBody(req);
    const headers = {};
    for (const k of ['content-type', 'authorization', 'user-agent', 'accept']) if (req.headers[k]) headers[k] = req.headers[k];
    // PHP проверяет имя хоста (FriendTestMode): передаём адрес туннеля, а адрес игрока — в X-Forwarded-For
    headers.host = req.headers.host || '127.0.0.1';
    if (req.headers['cf-connecting-ip']) headers['cf-connecting-ip'] = req.headers['cf-connecting-ip'];
    const r = await fetch(cfg.phpUrl + req.url, { method: req.method, headers, body, redirect: 'manual' });
    const out = Buffer.from(await r.arrayBuffer());
    const h = { 'Content-Type': r.headers.get('content-type') || 'application/json', 'Cache-Control': 'no-store', ...CORS };
    res.writeHead(r.status, h); res.end(out);
    if (req.url.startsWith('/api/v1/logout')) game.forgetToken(req.headers.authorization);
  } catch (e) {
    send(res, 502, { ok: false, error: 'Сервер входа не отвечает.', code: 'php_down' });
  }
}

const server = http.createServer(async (req, res) => {
  requests++;
  const url = new URL(req.url, 'http://x');
  try {
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
    if (url.pathname.startsWith('/api/')) return proxyPhp(req, res);
    if (url.pathname === '/game/v1/health') {
      return send(res, 200, { ok: true, version: VERSION, uptime: Math.round((Date.now() - started) / 1000), online: game.world.players.size,
        sockets: [...sockets.values()].reduce((a, s) => a + s.size, 0), requests, errors, memoryMb: Math.round(process.memoryUsage().rss / 1048576) });
    }
    if (url.pathname === '/game/v1/call' && req.method === 'POST') {
      const account = await game.auth(req.headers.authorization);
      if (!account) return send(res, 401, { ok: false, error: { code: 'AUTH', message: 'Нужно войти заново' } });
      let body;
      try { body = JSON.parse((await readBody(req)).toString('utf8') || '{}'); } catch { return send(res, 400, { ok: false, error: { code: 'BAD_JSON', message: 'Неверный запрос' } }); }
      const r = await game.call(account, String(body.method || ''), body.params || {}, body.actionKey);
      if (!r.ok && r.error?.code === 'SAVE_FAILED') errors++;
      return send(res, 200, r);
    }
    if (url.pathname.startsWith('/game/v1/admin/')) {
      const account = await game.auth(req.headers.authorization);
      if (!account || account.role === 'player') return send(res, 403, { ok: false, error: { code: 'FORBIDDEN', message: 'Только для администрации' } });
      return send(res, 200, await adminRoute({ game, store, account, method: req.method, path: url.pathname.slice('/game/v1/admin/'.length), query: url.searchParams }));
    }
    send(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: 'Нет такого адреса' } });
  } catch (e) {
    errors++;
    console.error('[http]', req.method, url.pathname, e);
    send(res, 500, { ok: false, error: { code: 'SERVER', message: 'Ошибка сервера' } });
  }
});

// WebSocket: пока — события своего героя и проверка связи; формат сообщений { type, ... } готов для игроков рядом, чата и PvP.
const wss = new WebSocketServer({ noServer: true, maxPayload: 16384 });
server.on('upgrade', async (req, socket, head) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname !== '/game/v1/ws') return socket.destroy();
  const account = await game.auth('Bearer ' + (url.searchParams.get('token') || '')).catch(() => null);
  if (!account) { socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); return socket.destroy(); }
  wss.handleUpgrade(req, socket, head, (ws) => {
    const set = sockets.get(account.accountId) || new Set(); set.add(ws); sockets.set(account.accountId, set);
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('message', (raw) => {
      let m; try { m = JSON.parse(String(raw)); } catch { return; }
      if (m?.type === 'ping') ws.send(JSON.stringify({ type: 'pong', t: Date.now() }));
    });
    ws.on('close', () => { set.delete(ws); if (!set.size) sockets.delete(account.accountId); });
    ws.send(JSON.stringify({ type: 'hello', login: account.login, server: VERSION }));
  });
});
const heartbeat = setInterval(() => { for (const set of sockets.values()) for (const ws of set) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; ws.ping(); } }, 30000);

const timers = [
  setInterval(() => game.saveWorld().catch(e => console.error('[world] save', e.message)), cfg.saveEveryMs),
  setInterval(() => game.sweep().catch(e => console.error('[sweep]', e.message)), 60000),
  setInterval(() => store.pruneActions(cfg.actionLogDays).catch(() => {}), 3600000),
];

async function shutdown(sig) {
  console.log(`[server] ${sig}: сохранение и остановка`);
  timers.forEach(clearInterval); clearInterval(heartbeat);
  server.close();
  await game.flushAll().catch(e => console.error('[server] flush', e.message));
  await store.close();
  process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
// Server Manager останавливает процесс через stdin: строка «stop» — корректное сохранение (на Windows нет SIGTERM)
process.stdin.on('data', (d) => { if (String(d).trim() === 'stop') shutdown('stop'); });

// база может подняться позже (перезапуск компьютера): ждём её, а не падаем
for (let k = 1; ; k++) {
  try { await game.start(); break; }
  catch (e) { console.error(`[server] база недоступна (${e.message}), попытка ${k}; жду 5 с`); await new Promise(r => setTimeout(r, 5000)); }
}
server.listen(cfg.port, cfg.host, () => console.log(`[server] DoomCity 2.5D ${VERSION}: http://${cfg.host}:${cfg.port} (PHP: ${cfg.phpUrl})`));
