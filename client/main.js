import './ui/styles.css';
import { GameAPI } from '../core/GameAPI.js';
import { LocalGameAdapter, safeLocalStorage } from '../adapters/local/LocalGameAdapter.js';
import { PHPGameAdapter } from '../adapters/php/PHPGameAdapter.js';
import { GameClient } from './GameClient.js';

// Выбор адаптера:
//   по умолчанию                 → LocalGameAdapter (тест с ботами, без сервера)
//   ?server=php&api=<url>        → PHPGameAdapter
//   VITE_GAME_ADAPTER=php + VITE_API_URL в .env.local → PHPGameAdapter
const params = new URLSearchParams(location.search);
const apiUrl = params.get('api') || import.meta.env.VITE_API_URL;
const usePhp = (params.get('server') || import.meta.env.VITE_GAME_ADAPTER) === 'php' && apiUrl;

const adapter = usePhp
  ? new PHPGameAdapter({ baseUrl: apiUrl })
  : new LocalGameAdapter({ storage: safeLocalStorage(), seed: params.has('seed') ? +params.get('seed') : Date.now() });

const api = new GameAPI(adapter);
// Инструменты разработчика (?debug=1, ?lab=1, консоль) есть только в версии разработчика (__DEV_TOOLS__, vite.config.js)
const DEV = typeof __DEV_TOOLS__ === 'undefined' ? true : __DEV_TOOLS__;
const client = new GameClient({ api, debug: DEV && params.has('debug'), lab: DEV && params.has('lab'), devTools: DEV });
if (DEV) window.__doomcity = { api, client }; // для отладки из консоли браузера и автотестов

client.start().catch(e => {
  console.error(e);
  document.body.insertAdjacentHTML('beforeend', `<div style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;color:#f88;padding:20px;text-align:center">Ошибка запуска: ${e.message}</div>`);
});
