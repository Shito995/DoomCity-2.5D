// Общий мир 2.5D на сервере: один движок правил (core/GameEngine — тот же, что в игре; математика оригинала,
// ID предметов, тварей, заданий и координаты оригинала), один мир на всех (твари, население клеток, вещи на земле),
// у каждого героя — своё состояние (char) и свой бой (combat).
//
// Движок однопользовательский: перед действием героя его состояние ставится в движок (g.char, g.combat),
// после — забирается обратно. Node выполняет код в одном потоке, а обработчики движка синхронные, так что
// два героя не перемешаются. Действия одного героя идут строго по очереди (очередь на героя).
//
// Клиенту не доверяем: координаты проверяются по скорости ходьбы и препятствиям, бой начинается только с тварью
// рядом с героем, постройка — только на клетке героя, имя и пол — только как у героя на сервере. Деньги, урон,
// опыт, вещи и награды считает только движок здесь.
import { GameEngine, SAVE_VERSION } from '../../core/GameEngine.js';
import { BUILDINGS } from '../../data/registry.js';
import { BALANCE } from '../../data/balance.js';
import { PREHISTORY } from '../../data/lore.js';
import { worldToChunk, chunkKey } from '../../core/world/ChunkCoords.js';

export const STATE_VERSION = 1;

// Только чтение: не меняют состояние героя (ключ действия не нужен).
export const READ_METHODS = new Set(['init', 'getPlayer', 'getChunk', 'getChunkMonsters', 'getCharacterSheet', 'getQuests',
  'getInventory', 'itemInfo', 'getPerks', 'getWorldMap', 'getFactionStatus', 'getCombat']);
// Меняют состояние: приходят с ключом действия (повтор получает прежний ответ).
export const WRITE_METHODS = new Set(['reportPosition', 'enterBuilding', 'buildingAction', 'equipItem', 'unequipItem', 'loadWeapon',
  'unloadWeapon', 'useItem', 'setAppearance', 'discardItem', 'pickUpItem', 'questCancel', 'questGive', 'questChoose', 'chooseFaction',
  'startCombat', 'combatSelectTarget', 'combatMove', 'combatApproach', 'combatRetreat', 'combatCancelLast', 'combatRandomTarget',
  'combatAttack', 'combatReload', 'combatUnload', 'combatEquip', 'combatRemove', 'combatPerk', 'combatUseMedkit', 'combatWait',
  'combatEndTurn', 'combatFlee', 'finishCombat']);
// Тест боя, отладка, сброс — только в игре без сервера (на сервере их нет).

// Ходьба: скорость героя в игре (client/config.js playerSpeed 5.4 м/с) с запасом на задержки сети.
export const MOVE = { speed: 5.4, slack: 1.35, extra: 4, maxGapSec: 30, combatReach: 14 };

export class ServerError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const COMBAT_TYPES = {
  combatSelectTarget: 'selectTarget', combatMove: 'move', combatApproach: 'approach', combatRetreat: 'retreat',
  combatCancelLast: 'cancelLast', combatRandomTarget: 'randomTarget', combatAttack: 'attack', combatReload: 'reload',
  combatUnload: 'unload', combatEquip: 'equip', combatRemove: 'remove', combatPerk: 'perk', combatUseMedkit: 'medkit',
  combatWait: 'wait', combatEndTurn: 'endTurn', combatFlee: 'flee',
};

export class World {
  constructor({ seed = Date.now(), now = () => Date.now() } = {}) {
    this.now = now;
    this.g = new GameEngine({ seed, now });
    this.g.F.takeTraces();
    this.players = new Map();   // characterId -> { char, combat, lastPos, identity, dirty }
    // твари в бою у ЛЮБОГО героя не показываются другим и не доступны для нового боя
    this.g._inCombat = (id) => this._engaged().has(id);
    this._idle = this.g.char;   // «пустой» герой, пока никто не действует
  }

  _engaged() {
    const s = new Set();
    for (const p of this.players.values()) if (p.combat && !p.combat.result) for (const u of p.combat.units) s.add(u.id);
    if (this.g.combat && !this.g.combat.result) for (const u of this.g.combat.units) s.add(u.id);
    return s;
  }

  // ---------- герои ----------
  /** Новый герой 2.5D для персонажа сервера (имя и пол — как на сервере, внешность — из player.character_look). */
  newPlayerState(identity) {
    const c = this.g._newChar();
    Object.assign(c, { name: identity.name, sexId: identity.sexId, look: identity.look || null, lookSet: !!identity.look });
    this.g.chars.recalc(c);
    return { char: c, combat: null };
  }

  /** Состояние из базы (game25d.character_state.state) — через загрузку движка (переносы старых версий там же). */
  attach(characterId, identity, saved) {
    let st;
    if (saved?.char) {
      const prev = this.g.char;
      const ok = this.g.load({ version: saved.saveVersion || SAVE_VERSION, char: saved.char });
      st = ok ? { char: this.g.char, combat: saved.combat || null } : this.newPlayerState(identity);
      this.g.char = prev;
    } else st = this.newPlayerState(identity);
    // имя и пол — всегда с сервера (их меняет только PHP / админка)
    st.char.name = identity.name; st.char.sexId = identity.sexId;
    const loc = st.char.location;
    const p = { ...st, identity, lastPos: { x: loc.x, z: loc.z, t: this.now() }, dirty: false };
    this.players.set(characterId, p);
    return p;
  }

  detach(characterId) { this.players.delete(characterId); }

  /** Что сохранить в базу: состояние героя (без «пустых» служебных полей). */
  serialize(p) {
    return { stateVersion: STATE_VERSION, saveVersion: SAVE_VERSION, char: structuredClone(p.char), combat: p.combat ? structuredClone(p.combat) : null };
  }

  /** Копия для PHP (player.player_character): уровень, здоровье, клетка оригинала [x:y] = чанк (x, −y), Семья. */
  mirror(p) {
    const c = p.char;
    return { level: c.lvl, hp: Math.max(0, Math.round(c.hp)), locX: c.location.cx, locY: -c.location.cy, factionId: c.factionId };
  }

  // ---------- проверки ----------
  _chunkOf(x, z) { return worldToChunk(x, z); }

  /** Координата от клиента правдоподобна: не дальше, чем можно дойти, своя или соседняя клетка, не в стене. */
  checkPos(p, pos, { update = true } = {}) {
    const x = Number(pos?.x), z = Number(pos?.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) throw new ServerError('BAD_POSITION', 'Неверные координаты');
    const g = this.g, last = p.lastPos, t = this.now();
    const dt = Math.min(MOVE.maxGapSec, Math.max(0, (t - last.t) / 1000));
    const dist = Math.hypot(x - last.x, z - last.z);
    const c = this._chunkOf(x, z), from = this._chunkOf(last.x, last.z);
    const reject = (msg) => { throw Object.assign(new ServerError('POSITION_REJECTED', msg), { location: { ...p.char.location } }); };
    if (!g.chunks[chunkKey(c.cx, c.cy)]) reject('Туда нельзя');
    if (Math.abs(c.cx - from.cx) > 1 || Math.abs(c.cy - from.cy) > 1) reject('Слишком далеко');
    if (dist > MOVE.speed * dt * MOVE.slack + MOVE.extra) reject('Слишком быстро');
    if (g.collision.isBlocked?.(x, z, 0)) reject('Там препятствие');
    if (update) p.lastPos = { x, z, t };
    return { x, z, cx: c.cx, cy: c.cy };
  }

  _buildingHere(p, id) {
    const b = BUILDINGS[id];
    const loc = p.char.location;
    if (!b) throw new ServerError('NO_BUILDING', 'Здание не найдено');
    // клетка оригинала [x:y] = чанк (x, −y)
    if (b.x !== loc.cx || b.y !== -loc.cy) throw new ServerError('FAR_FROM_BUILDING', 'Здание далеко');
  }

  // ---------- действие героя ----------
  /** Выполнить действие героя; ответ — конверт GameAPI ({ ok, data, events, player }). Синхронно. */
  run(p, method, params = {}) {
    const g = this.g;
    if (!READ_METHODS.has(method) && !WRITE_METHODS.has(method)) {
      return { ok: false, error: { code: 'UNKNOWN_METHOD', message: 'Неизвестное действие: ' + method } };
    }
    params = JSON.parse(JSON.stringify(params ?? {}));
    g.char = p.char; g.combat = p.combat; g._realChar = null;
    try {
      g.tick(); g.regen(); g.gate(method);
      const out = this._dispatch(p, method, params) || {};
      const { events = [], ...data } = out;
      p.char = g.char; p.combat = g.combat;
      if (WRITE_METHODS.has(method) || method === 'getCombat') p.dirty = true;
      return JSON.parse(JSON.stringify({ ok: true, data, events, player: g.getPlayer() }));
    } catch (e) {
      p.char = g.char; p.combat = g.combat;
      const res = { ok: false, error: { code: e.code || 'INTERNAL', message: e.code ? e.message : 'Ошибка сервера' }, player: g.getPlayer() };
      if (e.location) res.data = { location: e.location };
      if (!e.code) console.error('[world]', method, e);
      return JSON.parse(JSON.stringify(res));
    } finally {
      g.F.takeTraces();
      g.char = this._idle; g.combat = null;
    }
  }

  _dispatch(p, method, a) {
    const g = this.g;
    if (COMBAT_TYPES[method]) return g.combatAction(COMBAT_TYPES[method], a);
    switch (method) {
      case 'init': return { version: BALANCE.version, adapter: 'server', location: g.char.location, intro: { title: PREHISTORY.title, text: PREHISTORY.text } };
      case 'getPlayer': return {};
      case 'getChunk': return g.getChunk(a);
      case 'getChunkMonsters': return g.getChunkMonsters(a);
      case 'getCharacterSheet': return g.getCharacterSheet();
      case 'getQuests': return g.getQuests();
      case 'getInventory': return g.getInventory();
      case 'itemInfo': return g.itemInfo(a);
      case 'getPerks': return g.getPerks();
      case 'getWorldMap': return g.getWorldMap();
      case 'getFactionStatus': return { status: g.factionStatus() };
      case 'getCombat': return g.getCombat();

      case 'reportPosition': { const q = this.checkPos(p, a); return g.reportPosition({ x: q.x, z: q.z }); }
      case 'enterBuilding': this._buildingHere(p, a.id); return g.enterBuilding(a);
      case 'buildingAction': {
        this._buildingHere(p, a.id);
        const r = g.buildingAction(a);
        if (r.location) p.lastPos = { x: r.location.x, z: r.location.z, t: this.now() };   // переход через туннель / метро
        return r;
      }
      case 'startCombat': {
        const pos = this.checkPos(p, a.playerPos);
        const m = g.monsters.get(a.monsterId);
        if (!m || m.dead) throw new ServerError('NO_MONSTER', 'Противник не найден');
        if (Math.hypot(m.x - pos.x, m.z - pos.z) > MOVE.combatReach) throw new ServerError('TOO_FAR', 'Противник далеко');
        // позиции тварей — серверные; клиентские не принимаются
        return g.startCombat({ monsterId: a.monsterId, playerPos: { x: pos.x, z: pos.z }, monsters: [] });
      }
      case 'finishCombat': {
        const r = g.finishCombat();
        const loc = g.char.location; p.lastPos = { x: loc.x, z: loc.z, t: this.now() };
        return r;
      }
      case 'setAppearance':
        // имя и пол героя — только с сервера (заданы при создании персонажа), внешность — своя
        return g.setAppearance({ name: p.identity.name, sexId: p.identity.sexId, look: a.look });
      case 'equipItem': return g.equipItem(a);
      case 'unequipItem': return g.unequipItem(a);
      case 'loadWeapon': return g.loadWeapon();
      case 'unloadWeapon': return g.unloadWeapon();
      case 'useItem': return g.useItem();
      case 'discardItem': return g.discardItem(a);
      case 'pickUpItem': return g.pickUpItem(a);
      case 'questCancel': return g.questCancel(a);
      case 'questGive': return g.questGive(a);
      case 'questChoose': return g.questChoose(a);
      case 'chooseFaction': return g.chooseFaction(a);
    }
    throw new ServerError('UNKNOWN_METHOD', 'Неизвестное действие');
  }

  // ---------- общий мир в базе ----------
  worldState() { return { locItems: this.g.locItems, lseq: this.g.lseq, pop: this.g.pop || {} }; }
  loadWorld(s) {
    if (!s) return;
    if (s.locItems) { this.g.locItems = s.locItems; this.g.lseq = s.lseq || 0; }
    if (s.pop) this.g.pop = s.pop;
  }

  online() {
    return [...this.players.entries()].map(([id, p]) => ({ characterId: id, name: p.char.name, level: p.char.lvl,
      cell: `${p.char.location.cx}:${-p.char.location.cy}`, inCombat: !!(p.combat && !p.combat.result) }));
  }
}

export { chunkKey };
