// ServerGameAdapter (0.19, big-online) — игра по сети: каждое действие уходит игровому серверу 2.5D (server-node),
// результат (урон, опыт, деньги, вещи, перемещения, награды) считает только сервер.
// Ответ — тот же конверт GameAPI, что у LocalGameAdapter, поэтому интерфейс игры не меняется.
// Изменяющее действие получает ключ (UUID); при обрыве сети запрос повторяется с ТЕМ ЖЕ ключом —
// сервер не выполнит его второй раз (нет дублей вещей и денег).
const READ = new Set(['init', 'getPlayer', 'getChunk', 'getChunkMonsters', 'getCharacterSheet', 'getQuests', 'getInventory', 'itemInfo',
  'getPerks', 'getWorldMap', 'getFactionStatus', 'getCombat']);

const uuid = () => (globalThis.crypto?.randomUUID?.() || 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
  const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
}));

export class ServerGameAdapter {
  constructor({ conn, retries = 3 }) {
    this.name = 'server';
    this.conn = conn;          // ServerConnection: адрес сервера и ключ входа
    this.retries = retries;
    this.ws = null;
    this.onPush = null;        // события сервера по WebSocket ({ type, ... })
  }

  async request(method, params = {}) {
    const body = { method, params };
    if (!READ.has(method)) body.actionKey = uuid();
    let lastErr;
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      try {
        const res = await fetch(this.conn.base + '/game/v1/call', {
          method: 'POST', cache: 'no-store',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + this.conn.token },
          body: JSON.stringify(body),
        });
        if (res.status === 401) { this.conn.forget(); return { ok: false, error: { code: 'AUTH', message: 'Нужно войти заново' } }; }
        const data = await res.json();
        if (data?.error?.code === 'SAVE_FAILED' && attempt < this.retries) { await new Promise(r => setTimeout(r, 600 * (attempt + 1))); continue; }
        return data;
      } catch (e) {
        lastErr = e;
        // сервер мог смениться (новый адрес туннеля) — узнаём свежий и повторяем тот же запрос
        await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
        await this.conn.discover().catch(() => {});
      }
    }
    return { ok: false, error: { code: 'NETWORK', message: 'Нет связи с сервером' + (lastErr ? '' : '') } };
  }

  /** WebSocket для событий сервера (дальше — другие игроки, чат, PvP). Переподключается сам. */
  connectPush() {
    const open = () => {
      try {
        const ws = new WebSocket(this.conn.base.replace(/^http/, 'ws') + '/game/v1/ws?token=' + encodeURIComponent(this.conn.token));
        this.ws = ws;
        ws.onmessage = (e) => { try { this.onPush?.(JSON.parse(e.data)); } catch { /* не JSON */ } };
        ws.onclose = () => { this.ws = null; if (this.conn.token) setTimeout(open, 5000); };
      } catch { setTimeout(open, 10000); }
    };
    open();
  }
}
