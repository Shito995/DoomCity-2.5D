import { BALANCE } from '../data/balance.js';
import { MONSTERS } from '../data/monsters.js';
import { CHUNKS, START_CHUNK } from '../data/chunks/index.js';
import { createRng } from './Rng.js';
import { GameError } from './errors.js';
import { FormulaEngine } from './formulas/FormulaEngine.js';
import { InventorySystem } from './systems/InventorySystem.js';
import { EconomySystem } from './systems/EconomySystem.js';
import { QuestSystem } from './systems/QuestSystem.js';
import { CharacterSystem, createCharacter } from './systems/CharacterSystem.js';
import { BuildingSystem } from './systems/BuildingSystem.js';
import { CombatEngine } from './systems/CombatEngine.js';
import { WorldCollision } from './world/WorldCollision.js';
import { chunkKey, localToWorld, worldToChunk } from './world/ChunkCoords.js';

export const SAVE_VERSION = 2;

// GameEngine — авторитетное состояние игры для ЛОКАЛЬНОГО режима.
// Именно его заменит PHP-сервер: у сервера будут те же методы (см. docs/API.md).
// Не использует DOM, Three.js и таймеры — только данные.
export class GameEngine {
  constructor({ seed = Date.now(), now = () => Date.now(), balance = BALANCE, chunks = CHUNKS } = {}) {
    this.b = balance;
    this.now = now;
    this.seed = seed;
    this.rng = createRng(seed);
    this.chunks = chunks;
    this.F = new FormulaEngine(this.rng, balance);
    this.inv = new InventorySystem();
    this.quests = new QuestSystem();
    this.chars = new CharacterSystem({ formulas: this.F, inventory: this.inv, quests: this.quests });
    this.econ = new EconomySystem({ inventory: this.inv });
    this.buildings = new BuildingSystem({ formulas: this.F, characters: this.chars, economy: this.econ, quests: this.quests, rng: this.rng });
    this.combatEngine = new CombatEngine({ formulas: this.F, characters: this.chars, inventory: this.inv, quests: this.quests, balance, now });
    this.collision = new WorldCollision((cx, cy) => this.chunks[chunkKey(cx, cy)] || null);
    this.char = createCharacter(balance, this._startLocation());
    this.monsters = new Map();
    this.mseq = 0;
    this.combat = null;
    for (const def of Object.values(chunks)) this._populate(def);
    this.F.takeTraces();
  }

  _startLocation() {
    const def = this.chunks[chunkKey(START_CHUNK.cx, START_CHUNK.cy)];
    const p = localToWorld(def.cx, def.cy, def.spawnPoint.x, def.spawnPoint.z);
    return { cx: def.cx, cy: def.cy, x: p.x, z: p.z };
  }

  // ---------- сохранение ----------
  save() { return { version: SAVE_VERSION, char: structuredClone(this.char) }; }
  load(data) {
    if (!data || data.version !== SAVE_VERSION || !data.char) return false;
    const fresh = createCharacter(this.b, this._startLocation());
    // миграция сохранений 0.3–0.5: старые выдуманные ID предметов → оригинальные ID
    const OLD = { pipe: 2000139, machete: 2000031, shotgun: 2000041, jacket: 2000185, vest: 2000172, fist: null };
    if (data.char.weapon in OLD) data.char.weapon = OLD[data.char.weapon];
    if (data.char.armor in OLD) data.char.armor = OLD[data.char.armor];
    this.char = Object.assign(fresh, data.char, { stats: { ...fresh.stats, ...(data.char.stats || {}) } });
    return true;
  }
  reset() {
    this.char = createCharacter(this.b, this._startLocation());
    this.combat = null;
  }

  // ---------- монстры (боты) ----------
  _populate(def) {
    const s = def.spawns;
    if (!s) return;
    for (let k = 0; k < s.count; k++) this._spawnOne(def);
  }

  _spawnOne(def) {
    const s = def.spawns;
    for (let t = 0; t < 60; t++) {
      const lx = this.rng.range(s.rect.x0, s.rect.x1), lz = this.rng.range(s.rect.z0, s.rect.z1);
      if (s.avoid?.some(a => lx > a.x0 && lx < a.x1 && lz > a.z0 && lz < a.z1)) continue;
      const w = localToWorld(def.cx, def.cy, lx, lz);
      if (this.collision.isBlocked(w.x, w.z, 1)) continue;
      const zone = s.zones.find(z => lz >= z.z0 && lz < z.z1) || s.zones[0];
      const type = this.rng.pick(zone.types);
      const id = 'm' + (++this.mseq);
      const m = { id, type, cx: def.cx, cy: def.cy, x: +w.x.toFixed(2), z: +w.z.toFixed(2), hp: MONSTERS[type].hp, dead: false, diedAt: 0 };
      this.monsters.set(id, m);
      return m;
    }
    return null;
  }

  // Возрождение тварей по времени. Вызывается адаптером перед каждым запросом.
  tick() {
    const t = this.now();
    for (const m of [...this.monsters.values()]) {
      if (m.dead && t - m.diedAt >= this.b.monsters.respawnMs && !this._inCombat(m.id)) {
        this.monsters.delete(m.id);
        this._spawnOne(this.chunks[chunkKey(m.cx, m.cy)]);
      }
    }
  }

  _inCombat(id) { return !!this.combat && this.combat.units.some(u => u.id === id); }

  monstersIn(cx, cy) {
    return [...this.monsters.values()]
      .filter(m => m.cx === cx && m.cy === cy && !m.dead)
      .map(m => ({ id: m.id, type: m.type, name: MONSTERS[m.type].name, x: m.x, z: m.z, hp: m.hp, maxHp: MONSTERS[m.type].hp, inCombat: this._inCombat(m.id) }));
  }

  // ---------- публичные методы (вызываются через адаптер) ----------
  getPlayer() { return this.chars.snapshot(this.char); }

  getChunk({ cx, cy }) {
    const def = this.chunks[chunkKey(cx, cy)];
    if (!def) return { chunk: null, monsters: [] };
    return { chunk: def, monsters: this.monstersIn(cx, cy) };
  }

  getChunkMonsters({ cx, cy }) { return { monsters: this.monstersIn(cx, cy) }; }

  reportPosition({ x, z }) {
    const c = worldToChunk(x, z);
    if (!this.chunks[chunkKey(c.cx, c.cy)]) throw new GameError('NO_CHUNK', 'Туда нельзя');
    this.char.location = { cx: c.cx, cy: c.cy, x: +x.toFixed(2), z: +z.toFixed(2) };
    return { location: this.char.location };
  }

  enterBuilding({ id }) { return { view: this.buildings.view(id, this.char) }; }

  buildingAction({ id, action, arg }) { return this.buildings.action(id, this.char, action, arg); }

  getCharacterSheet() { return { sheet: this.chars.sheet(this.char) }; }

  // ---------- бой ----------
  // payload: { monsterId, playerPos:{x,z}, monsters:[{id,x,z}] } — позиции, которые видит клиент.
  startCombat({ monsterId, playerPos, monsters = [] }) {
    if (this.combat && !this.combat.result) throw new GameError('IN_COMBAT', 'Вы уже в бою');
    const first = this.monsters.get(monsterId);
    if (!first || first.dead) throw new GameError('NO_MONSTER', 'Противник не найден');
    const def = this.chunks[chunkKey(first.cx, first.cy)];
    if (def.safe) throw new GameError('SAFE_ZONE', 'Здесь не дерутся');
    const seen = new Map(monsters.map(m => [m.id, m]));
    const pos = (m) => seen.get(m.id) || m;
    const fp = pos(first);
    const C = this.b.combat;
    const pack = [first, ...[...this.monsters.values()].filter(m => m !== first && !m.dead && m.cx === first.cx && m.cy === first.cy && Math.hypot(pos(m).x - fp.x, pos(m).z - fp.z) < C.packRadius)].slice(0, C.maxPack);
    const { combat, events } = this.combatEngine.create({
      char: this.char,
      playerPos,
      monsters: pack.map(m => ({ id: m.id, type: m.type, hp: m.hp, x: pos(m).x, z: pos(m).z })),
      isBlocked: (x, z, r) => this.collision.isBlocked(x, z, r)
    });
    this.combat = combat;
    return { combat: this.combatEngine.view(combat, this.char), events };
  }

  _requireCombat() {
    if (!this.combat) throw new GameError('NO_COMBAT', 'Вы не в бою');
    return this.combat;
  }

  combatAction(type, params = {}) {
    const cb = this._requireCombat(), ce = this.combatEngine;
    const handlers = {
      selectTarget: () => ce.selectTarget(cb, this.char, params),
      move: () => ce.move(cb, this.char, params),
      attack: () => ce.attack(cb, this.char, params),
      reload: () => ce.reload(cb, this.char),
      medkit: () => ce.useMedkit(cb, this.char),
      wait: () => ce.wait(cb, this.char),
      endTurn: () => ce.endTurn(cb, this.char),
      flee: () => ce.flee(cb, this.char),
      approach: () => ce.approach(cb, this.char, params),
      retreat: () => ce.retreat(cb, this.char, params),
      cancelLast: () => ce.cancelLast(cb, this.char),
      randomTarget: () => ce.randomTarget(cb, this.char)
    };
    if (!handlers[type]) throw new GameError('BAD_ACTION', 'Неизвестное действие');
    const { events } = handlers[type]();
    if (cb.result) this._resolveCombat(cb, events);
    return { combat: ce.view(cb, this.char), events };
  }

  getCombat() {
    if (!this.combat) return { combat: null };
    return { combat: this.combatEngine.view(this.combat, this.char) };
  }

  // Итоги боя переносятся в мир (раненые твари, погибшие, поражение игрока).
  _resolveCombat(cb, events) {
    for (const u of cb.units) {
      if (u.kind !== 'monster') continue;
      const m = this.monsters.get(u.id);
      if (!m) continue;
      const p = this.combatEngine.cellPos(cb, u.i, u.j);
      if (u.dead) { m.dead = true; m.diedAt = this.now(); m.hp = 0; }
      else if (cb.result === 'lose') { m.hp = MONSTERS[m.type].hp; m.x = +p.x.toFixed(2); m.z = +p.z.toFixed(2); }
      else { m.hp = u.hp; m.x = +p.x.toFixed(2); m.z = +p.z.toFixed(2); }
    }
    const pp = this.combatEngine.cellPos(cb, this.combatEngine.player(cb).i, this.combatEngine.player(cb).j);
    if (cb.result === 'lose') {
      const lost = this.F.defeatMoneyLoss(this.char.money);
      this.char.money -= lost;
      this.char.hp = this.F.respawnHp(this.char.maxHp);
      const home = this.chunks[chunkKey(START_CHUNK.cx, START_CHUNK.cy)];
      const r = localToWorld(home.cx, home.cy, home.respawnPoint.x, home.respawnPoint.z);
      this.char.location = { cx: home.cx, cy: home.cy, x: r.x, z: r.z };
      const ev = events.find(e => e.type === 'defeat');
      Object.assign(ev, { moneyLost: lost, hp: this.char.hp, respawn: { ...this.char.location } });
    } else {
      const c = worldToChunk(pp.x, pp.z);
      this.char.location = { cx: c.cx, cy: c.cy, x: +pp.x.toFixed(2), z: +pp.z.toFixed(2) };
    }
  }

  finishCombat() {
    const cb = this._requireCombat();
    if (!cb.result) throw new GameError('COMBAT_NOT_OVER', 'Бой ещё идёт');
    const result = cb.result;
    this.combat = null;
    return { result, location: { ...this.char.location } };
  }
}
