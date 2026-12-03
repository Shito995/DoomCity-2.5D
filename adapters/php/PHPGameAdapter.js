// PHPGameAdapter — подключение к PHP-серверу оригинальной игры.
//
// Каждый метод GameAPI превращается в POST-запрос:
//   POST {baseUrl}?action=<имя действия>
//   Content-Type: application/json
//   { "action": "<имя>", "params": { ... }, "client": "doomcity-2.5d/0.3" }
// Сервер должен вернуть JSON-конверт: { ok, data, events, player, debug? } или { ok:false, error:{code,message} }.
// Авторизация — через cookie сессии PHP (credentials: 'include') или заголовок,
// переданный в options.headers. Токены НЕ хранятся в коде и репозитории.

// Имена действий на сервере. Если в оригинале они называются иначе — правьте только эту таблицу.
export const PHP_ACTIONS = {
  init: 'init',
  getPlayer: 'player.get',
  resetProgress: 'player.reset',
  getChunk: 'world.chunk',
  getChunkMonsters: 'world.monsters',
  reportPosition: 'world.position',
  enterBuilding: 'building.enter',
  buildingAction: 'building.action',
  getCharacterSheet: 'player.sheet',
  startCombat: 'combat.start',
  getCombat: 'combat.get',
  combatSelectTarget: 'combat.target',
  combatMove: 'combat.move',
  combatAttack: 'combat.attack',
  combatReload: 'combat.reload',
  combatUseMedkit: 'combat.medkit',
  combatWait: 'combat.wait',
  combatEndTurn: 'combat.endTurn',
  combatFlee: 'combat.flee',
  finishCombat: 'combat.finish'
};

export class PHPGameAdapter {
  constructor({ baseUrl, fetchImpl, timeoutMs = 10000, headers = {}, actions = PHP_ACTIONS, clientVersion = 'doomcity-2.5d/0.3' } = {}) {
    if (!baseUrl) throw new Error('PHPGameAdapter: не указан baseUrl');
    this.name = 'php';
    this.baseUrl = baseUrl;
    this.fetch = fetchImpl || ((...a) => globalThis.fetch(...a));
    this.timeoutMs = timeoutMs;
    this.headers = headers;
    this.actions = actions;
    this.clientVersion = clientVersion;
  }

  buildRequest(method, params = {}) {
    const action = this.actions[method];
    if (!action) return null;
    const sep = this.baseUrl.includes('?') ? '&' : '?';
    return {
      url: `${this.baseUrl}${sep}action=${encodeURIComponent(action)}`,
      init: {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...this.headers },
        body: JSON.stringify({ action, params, client: this.clientVersion })
      }
    };
  }

  async request(method, params = {}) {
    const req = this.buildRequest(method, params);
    if (!req) return { ok: false, error: { code: 'UNKNOWN_METHOD', message: 'Метод не поддерживается сервером: ' + method } };
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), this.timeoutMs) : null;
    try {
      const r = await this.fetch(req.url, { ...req.init, signal: ctrl?.signal });
      if (!r.ok) return { ok: false, error: { code: 'HTTP_' + r.status, message: 'Ошибка сервера (' + r.status + ')' } };
      let body;
      try { body = await r.json(); } catch { return { ok: false, error: { code: 'BAD_JSON', message: 'Сервер вернул не JSON' } }; }
      if (!body || typeof body.ok !== 'boolean') return { ok: false, error: { code: 'BAD_RESPONSE', message: 'Нет поля ok в ответе' } };
      if (body.ok) { body.data ??= {}; body.events ??= []; }
      return body;
    } catch (e) {
      const aborted = e?.name === 'AbortError';
      return { ok: false, error: { code: aborted ? 'TIMEOUT' : 'NETWORK', message: aborted ? 'Сервер не ответил вовремя' : 'Нет связи с сервером' } };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
