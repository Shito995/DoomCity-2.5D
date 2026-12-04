// GameAPI — единственная дверь между клиентом и игровой логикой.
//
// • Все методы асинхронные (Promise), поэтому переход с LocalGameAdapter на
//   PHPGameAdapter не требует переписывать интерфейс.
// • Клиент НИЧЕГО не считает сам: здоровье, деньги, опыт, ОД, попадания и награды
//   приходят только в ответах API.
// • Каждый вызов пишется в журнал (для режима отладки).
//
// Формат ответа (конверт) — одинаковый для всех адаптеров:
//   { ok: true,  data: {...}, events: [...], player: {...}, debug: { formulas: [...] } }
//   { ok: false, error: { code, message }, player?: {...}, debug?: {...} }

export const API_METHODS = [
  'init', 'getPlayer', 'getChunk', 'getChunkMonsters', 'reportPosition',
  'enterBuilding', 'buildingAction', 'getCharacterSheet', 'equipItem', 'getFactionStatus', 'chooseFaction',
  'startCombat', 'getCombat', 'combatSelectTarget', 'combatMove', 'combatAttack',
  'combatApproach', 'combatRetreat', 'combatCancelLast', 'combatRandomTarget',
  'combatReload', 'combatUnload', 'combatEquip', 'combatRemove', 'combatPerk', 'combatUseMedkit', 'combatWait', 'combatEndTurn', 'combatFlee', 'finishCombat',
  'labInfo', 'labStartCombat', 'labSimulate',
  'getQuests', 'questCancel', 'questGive', 'questChoose',
  'getInventory', 'itemInfo', 'unequipItem', 'loadWeapon', 'unloadWeapon', 'useItem', 'discardItem', 'pickUpItem', 'getPerks', 'getWorldMap',
  'setAppearance', 'resetProgress'
];

export class GameAPI {
  constructor(adapter, { logSize = 60 } = {}) {
    this.adapter = adapter;
    this.logSize = logSize;
    this.log = [];
    this.player = null;
    this.listeners = new Map();
    this.seq = 0;
  }

  get adapterName() { return this.adapter.name || 'unknown'; }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event).delete(fn);
  }

  emit(event, payload) {
    for (const fn of this.listeners.get(event) || []) fn(payload);
  }

  async call(method, params = {}) {
    const t0 = Date.now();
    let res;
    try {
      res = await this.adapter.request(method, params);
      if (!res || typeof res.ok !== 'boolean') res = { ok: false, error: { code: 'BAD_RESPONSE', message: 'Некорректный ответ сервера' } };
    } catch (e) {
      res = { ok: false, error: { code: 'NETWORK', message: 'Нет связи с сервером: ' + (e?.message || e) } };
    }
    const entry = { id: ++this.seq, method, params, ms: Date.now() - t0, response: res };
    this.log.unshift(entry);
    if (this.log.length > this.logSize) this.log.length = this.logSize;
    this.emit('call', entry);
    if (res.player) {
      this.player = res.player;
      this.emit('player', res.player);
    }
    if (!res.ok) this.emit('error', res.error);
    if (res.ok && res.events?.length) this.emit('events', res.events);   // задания, награды, уровень — для подсказок интерфейса
    return res;
  }

  // ---------- общие ----------
  init() { return this.call('init'); }
  getPlayer() { return this.call('getPlayer'); }
  resetProgress() { return this.call('resetProgress'); }
  /** 0.15.0: имя, пол и внешность героя ({ name, sexId, look: { skin, hair, hairColor, beard } }). */
  setAppearance(p) { return this.call('setAppearance', p); }

  // ---------- мир ----------
  getChunk(cx, cy) { return this.call('getChunk', { cx, cy }); }
  getChunkMonsters(cx, cy) { return this.call('getChunkMonsters', { cx, cy }); }
  reportPosition(x, z) { return this.call('reportPosition', { x, z }); }

  // ---------- здания и персонаж ----------
  enterBuilding(id) { return this.call('enterBuilding', { id }); }
  buildingAction(id, action, arg) { return this.call('buildingAction', { id, action, arg }); }
  getCharacterSheet() { return this.call('getCharacterSheet'); }
  equipItem(itemId) { return this.call('equipItem', { itemId }); }

  // ---------- инвентарь и умения ----------
  getInventory() { return this.call('getInventory'); }
  itemInfo(itemId, state = null) { return this.call('itemInfo', { itemId, state }); }
  unequipItem(slot) { return this.call('unequipItem', { slot }); }
  loadWeapon() { return this.call('loadWeapon'); }
  unloadWeapon() { return this.call('unloadWeapon'); }
  /** 0.14.4: употребить предмет из левой руки вне боя (item_list.tmpl «Использовать»). */
  useItem() { return this.call('useItem'); }
  discardItem(itemId, n = 1) { return this.call('discardItem', { itemId, n }); }
  pickUpItem(uid) { return this.call('pickUpItem', { uid }); }
  getPerks() { return this.call('getPerks'); }
  /** 0.13: карта города -- клетки, районы, постройки, маршруты метро. */
  getWorldMap() { return this.call('getWorldMap'); }

  // ---------- задания (game.quest_list / quest_turn) ----------
  getQuests() { return this.call('getQuests'); }
  questCancel(questId) { return this.call('questCancel', { questId }); }
  questGive(questId) { return this.call('questGive', { questId }); }
  questChoose(questId, turn) { return this.call('questChoose', { questId, turn }); }
  getFactionStatus() { return this.call('getFactionStatus'); }
  chooseFaction(factionId) { return this.call('chooseFaction', { factionId }); }

  // ---------- бой ----------
  startCombat(payload) { return this.call('startCombat', payload); }
  getCombat() { return this.call('getCombat'); }
  combatSelectTarget(targetId) { return this.call('combatSelectTarget', { targetId }); }
  combatMove(angle) { return this.call('combatMove', { angle }); }
  combatApproach(targetId) { return this.call('combatApproach', { targetId }); }
  combatRetreat(targetId) { return this.call('combatRetreat', { targetId }); }
  combatCancelLast() { return this.call('combatCancelLast'); }
  combatRandomTarget() { return this.call('combatRandomTarget'); }
  combatAttack(attackSlot, targetId, hand = 'main') { return this.call('combatAttack', { attackSlot, targetId, hand }); }
  combatUnload() { return this.call('combatUnload'); }
  combatEquip(itemId) { return this.call('combatEquip', { itemId }); }
  combatRemove(hand) { return this.call('combatRemove', { hand }); }
  combatPerk(perkId) { return this.call('combatPerk', { perkId }); }
  labInfo() { return this.call('labInfo'); }
  labStartCombat(setup) { return this.call('labStartCombat', setup); }
  labSimulate(setup, n) { return this.call('labSimulate', { setup, n }); }
  combatReload() { return this.call('combatReload'); }
  combatUseMedkit() { return this.call('combatUseMedkit'); }
  combatWait() { return this.call('combatWait'); }
  combatEndTurn() { return this.call('combatEndTurn'); }
  combatFlee() { return this.call('combatFlee'); }
  finishCombat() { return this.call('finishCombat'); }
}
