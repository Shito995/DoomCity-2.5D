import { GameEngine } from '../../core/GameEngine.js';
import { BALANCE } from '../../data/balance.js';
import { PREHISTORY } from '../../data/lore.js';

const SAVE_KEY = 'doomcity25d_save_v4';   // ключ прежний: сохранения 0.8 переносятся (GameEngine.load)

// LocalGameAdapter — тестовый режим без сервера.
// Внутри работает GameEngine (боты-твари, временные формулы), а наружу отдаётся
// ТОТ ЖЕ формат ответов, что будет у PHP-сервера.
// Ответы копируются через JSON, чтобы клиент не мог случайно изменить состояние логики.
export class LocalGameAdapter {
  constructor({ storage = null, seed = Date.now(), now = () => Date.now(), latencyMs = 0, saveKey = SAVE_KEY } = {}) {
    this.saveKey = saveKey;   // 0.18: у сетевого аккаунта своё сохранение на телефоне — не смешивается с игрой без сервера
    this.name = 'local';
    this.storage = storage;
    this.latencyMs = latencyMs;
    this.engine = new GameEngine({ seed, now });
    if (storage) {
      try { const raw = storage.getItem(this.saveKey); if (raw) this.engine.load(JSON.parse(raw)); } catch { /* повреждённое сохранение — начинаем заново */ }
    }
    const g = this.engine;
    const combat = (type) => (p) => g.combatAction(type, p);
    this.handlers = {
      init: () => ({ version: BALANCE.version, adapter: 'local', seed: g.seed, location: g.char.location, intro: { title: PREHISTORY.title, text: PREHISTORY.text } }),
      getPlayer: () => ({}),
      resetProgress: () => { g.reset(); return { location: g.char.location }; },
      getChunk: (p) => g.getChunk(p),
      getChunkMonsters: (p) => g.getChunkMonsters(p),
      reportPosition: (p) => g.reportPosition(p),
      enterBuilding: (p) => g.enterBuilding(p),
      buildingAction: (p) => g.buildingAction(p),
      getCharacterSheet: () => g.getCharacterSheet(),
      equipItem: (p) => g.equipItem(p),
      getQuests: () => g.getQuests(),
      getInventory: () => g.getInventory(),
      itemInfo: (p) => g.itemInfo(p),
      unequipItem: (p) => g.unequipItem(p),
      loadWeapon: () => g.loadWeapon(),
      unloadWeapon: () => g.unloadWeapon(),
      useItem: () => g.useItem(),
      setAppearance: (p) => g.setAppearance(p),
      discardItem: (p) => g.discardItem(p),
      pickUpItem: (p) => g.pickUpItem(p),
      getPerks: () => g.getPerks(),
      getWorldMap: () => g.getWorldMap(),
      questCancel: (p) => g.questCancel(p),
      questGive: (p) => g.questGive(p),
      questChoose: (p) => g.questChoose(p),
      getFactionStatus: () => ({ status: g.factionStatus() }),
      chooseFaction: (p) => g.chooseFaction(p),
      debugAddSkill: (p) => g.debugAddSkill(p), // ⚠ только Local, для разработки
      startCombat: (p) => g.startCombat(p),
      getCombat: () => g.getCombat(),
      combatSelectTarget: combat('selectTarget'),
      combatMove: combat('move'),
      combatApproach: combat('approach'),
      combatRetreat: combat('retreat'),
      combatCancelLast: combat('cancelLast'),
      combatRandomTarget: combat('randomTarget'),
      combatAttack: combat('attack'),
      combatReload: combat('reload'),
      combatUnload: combat('unload'),
      combatEquip: combat('equip'),
      combatRemove: combat('remove'),
      combatPerk: combat('perk'),
      labInfo: () => g.labInfo(),
      labStartCombat: (p) => g.labStartCombat(p),
      labSimulate: (p) => g.labSimulate(p.setup, p.n),
      combatUseMedkit: combat('medkit'),
      combatWait: combat('wait'),
      combatEndTurn: combat('endTurn'),
      combatFlee: combat('flee'),
      finishCombat: () => g.finishCombat()
    };
  }

  async request(method, params = {}) {
    if (this.latencyMs) await new Promise(r => setTimeout(r, this.latencyMs));
    const g = this.engine;
    const handler = this.handlers[method];
    if (!handler) return { ok: false, error: { code: 'UNKNOWN_METHOD', message: 'Неизвестный метод: ' + method } };
    try {
      g.tick();
      g.regen();
      g.gate(method);
      const out = (await handler(JSON.parse(JSON.stringify(params ?? {})))) || {};
      const { events = [], ...data } = out;
      this._persist();
      return JSON.parse(JSON.stringify({ ok: true, data, events, player: g.getPlayer(), debug: { adapter: 'local', formulasVersion: g.F.version, formulas: g.F.takeTraces() } }));
    } catch (e) {
      const res = { ok: false, error: { code: e.code || 'INTERNAL', message: e.message }, player: g.getPlayer(), debug: { adapter: 'local', formulas: g.F.takeTraces() } };
      if (!e.code) res.debug.stack = String(e.stack || e);
      return JSON.parse(JSON.stringify(res));
    }
  }

  _persist() {
    if (!this.storage) return;
    try { this.storage.setItem(this.saveKey, JSON.stringify(this.engine.save())); } catch { /* хранилище недоступно */ }
  }
}

export function safeLocalStorage() {
  try {
    const s = globalThis.localStorage;
    const k = '__dc_test__';
    s.setItem(k, '1'); s.removeItem(k);
    return s;
  } catch { return null; }
}
