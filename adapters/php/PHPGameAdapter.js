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
// В комментариях — коды ba= из шаблонов оригинала (battle/battle.tmpl), которым соответствует действие.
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
  equipItem: 'item.equip',
  getInventory: 'item.list',            // item_list.tmpl
  itemInfo: 'item.info',                // item_info2.tmpl
  unequipItem: 'item.remove',
  loadWeapon: 'item.load',
  unloadWeapon: 'item.unload',
  useItem: 'item.use',
  setAppearance: 'player.appearance',   // ⚠ на сервере пока нет (0.11.x): имя и пол там задаются при регистрации                  // php_game /inventory/use (InventoryService::consume)
  discardItem: 'item.discard',          // game.loc_item
  pickUpItem: 'item.pickup',
  getPerks: 'perk.list',                // perk_info.tmpl
  getWorldMap: 'world.map',             // world/grand_map.tmpl
  getQuests: 'quest.list',              // game.user_quest + quest_turn
  questCancel: 'quest.cancel',
  questGive: 'quest.give',
  questChoose: 'quest.choose',
  getFactionStatus: 'faction.status',   // php_game FactionChoiceService::status (экран /faction)
  chooseFaction: 'faction.join',        // join_f?fact=N → FactionChoiceService::join        // надеть вещь (main/item_info: «надеть»)
  startCombat: 'combat.start',
  getCombat: 'combat.get',
  combatSelectTarget: 'combat.target',
  combatMove: 'combat.move',            // ba=52 (шаг по карте боя, угол в градусах — php_game payload.angle)
  combatApproach: 'combat.approach',    // ba=50 [+]
  combatRetreat: 'combat.retreat',      // ba=51 [−]
  combatCancelLast: 'combat.cancel',    // ba=1  «Отменить последнее»
  combatRandomTarget: 'combat.random',  // ba=8  «Выбрать случайного противника»
  combatAttack: 'combat.attack',        // ba=100 / ba=101 (атака 1 / 2), рука и цель
  combatReload: 'combat.reload',        // ba=14 «Зарядить»
  combatUnload: 'combat.unload',        // ba=15 «Разрядить»
  combatEquip: 'combat.equip',          // ba=11 «Взять в руку»
  combatRemove: 'combat.remove',        // ba=12/13 «Убрать»
  combatPerk: 'combat.perk',            // ba=200 «Применить умение»
  labInfo: 'lab.info',                  // режим тестирования боя (на сервере может быть выключен)
  labStartCombat: 'lab.start',
  labSimulate: 'lab.simulate',
  combatUseMedkit: 'combat.medkit',     // ba=100 с предметом skill_id=6 (лечение)
  combatWait: 'combat.wait',            // ba=30 «Ждать (10 ОД)»
  combatEndTurn: 'combat.endTurn',      // ba=2  «Закончить ход»
  combatFlee: 'combat.flee',            // ba=5  «Сбежать из боя»
  finishCombat: 'combat.finish'         // ba=3 / ba=4 выход из боя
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
