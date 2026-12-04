import './ui/styles.css';
import { GameAPI } from '../core/GameAPI.js';
import { LocalGameAdapter, safeLocalStorage } from '../adapters/local/LocalGameAdapter.js';
import { PHPGameAdapter } from '../adapters/php/PHPGameAdapter.js';
import { ServerGameAdapter } from '../adapters/server/ServerGameAdapter.js';
import { GameClient } from './GameClient.js';
import { ServerConnection } from './net/ServerConnection.js';
import { loginScreen, restoreSession, waitScreen } from './ui/LoginUI.js';
import { CLIENT_CONFIG } from './config.js';

// Выбор адаптера:
//   по умолчанию                 → LocalGameAdapter (тест с ботами, без сервера)
//   ?server=php&api=<url>        → PHPGameAdapter
//   VITE_GAME_ADAPTER=php + VITE_API_URL в .env.local → PHPGameAdapter
const params = new URLSearchParams(location.search);
const apiUrl = params.get('api') || import.meta.env.VITE_API_URL;
const usePhp = (params.get('server') || import.meta.env.VITE_GAME_ADAPTER) === 'php' && apiUrl;

// Инструменты разработчика (?debug=1, ?lab=1, консоль) есть только в версии разработчика (__DEV_TOOLS__, vite.config.js)
const DEV = typeof __DEV_TOOLS__ === 'undefined' ? true : __DEV_TOOLS__;

// 0.18.0: вход. Сохранённый ключ — сразу в игру; иначе экран «Вход / Регистрация / Без сервера».
// ?offline — сразу без сервера (автотесты, разработка).
async function boot() {
  const seed = params.has('seed') ? +params.get('seed') : Date.now();
  let online = null;
  if (!usePhp && !params.has('offline') && !params.has('lab')) {
    const conn = new ServerConnection({ gistId: CLIENT_CONFIG.serverGist || '', gistOwner: CLIENT_CONFIG.serverGistOwner || '' });
    const wait = conn.token ? waitScreen() : null;
    let me = await restoreSession(conn, { onWait: (k, n) => wait?.set(`Сервер не отвечает, пробую ещё раз (${k}/${n})…`) });
    wait?.close();
    if (!me) { const r = await loginScreen({ conn }); if (r.mode === 'online') me = conn.me; }
    if (me) online = conn;
  }
  // 0.19: сетевой аккаунт — всё считает игровой сервер 2.5D (server-node); без сервера — движок на телефоне с ботами
  let adapter;
  if (online) { adapter = new ServerGameAdapter({ conn: online }); adapter.connectPush(); }
  else adapter = usePhp ? new PHPGameAdapter({ baseUrl: apiUrl }) : new LocalGameAdapter({ storage: safeLocalStorage(), seed });
  const api = new GameAPI(adapter);
  const client = new GameClient({ api, debug: DEV && params.has('debug'), lab: DEV && params.has('lab'), devTools: DEV, online });
  if (DEV) window.__doomcity = { api, client, online }; // для отладки из консоли браузера и автотестов
  return client.start();
}

boot().catch(e => {
  console.error(e);
  document.body.insertAdjacentHTML('beforeend', `<div style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;color:#f88;padding:20px;text-align:center">Ошибка запуска: ${e.message}</div>`);
});
