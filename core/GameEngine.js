import { BALANCE } from '../data/balance.js';
import { MONSTERS, MOB_POPS, MOB_GROUPS, RULES, FAMILIES } from '../data/registry.js';
import { CHUNKS, START_CHUNK, CAPITAL_CHUNKS } from '../data/chunks/index.js';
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

export const SAVE_VERSION = 3; // 3 — данные и правила оригинала (навыки вместо опыта, item_id/mob_id)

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
    this.econ = new EconomySystem({ inventory: this.inv, formulas: this.F });
    this.buildings = new BuildingSystem({ formulas: this.F, characters: this.chars, economy: this.econ, inventory: this.inv, quests: this.quests, rng: this.rng });
    this.combatEngine = new CombatEngine({ formulas: this.F, characters: this.chars, inventory: this.inv, quests: this.quests, balance, rules: RULES, now });
    this.collision = new WorldCollision((cx, cy) => this.chunks[chunkKey(cx, cy)] || null);
    this.char = this._newChar();
    this.monsters = new Map();
    this.mseq = 0;
    this.combat = null;
    for (const def of Object.values(chunks)) this._populate(def);
    this.F.takeTraces();
  }

  _newChar() {
    const c = createCharacter(RULES, this._startLocation());
    this.chars.recalc(c);
    return c;
  }

  // Дом бойца: новичок — Лагерь беженцев, боец Семьи — столица Семьи (game.respawn, city 0).
  _homeChunk(factionId = this.char?.factionId) {
    const c = CAPITAL_CHUNKS[factionId] || START_CHUNK;
    return this.chunks[chunkKey(c.cx, c.cy)];
  }

  _startLocation(def = this.chunks[chunkKey(START_CHUNK.cx, START_CHUNK.cy)]) {
    const p = localToWorld(def.cx, def.cy, def.spawnPoint.x, def.spawnPoint.z);
    return { cx: def.cx, cy: def.cy, x: p.x, z: p.z };
  }

  // ---------- сохранение ----------
  save() { return { version: SAVE_VERSION, char: structuredClone(this.char) }; }
  // Сохранения версий 1–2 (тестовые правила) несовместимы с правилами оригинала — начинаем заново.
  load(data) {
    if (!data || data.version !== SAVE_VERSION || !data.char) return false;
    const fresh = this._newChar();
    this.char = Object.assign(fresh, data.char, { skills: { ...fresh.skills, ...(data.char.skills || {}) } });
    if (!this.chunks[chunkKey(this.char.location.cx, this.char.location.cy)]) this.char.location = this._startLocation();
    this.chars.recalc(this.char);
    return true;
  }
  reset() {
    this.char = this._newChar();
    this.combat = null;
  }

  // ---------- монстры (боты) ----------
  // Популяция клетки (game.map.pop_id → game.mob_pop → game.mob_group): группа выбирается по весу,
  // число тварей каждого вида — от num_min до num_max. Сколько групп держать на клетке — ⚠ тест.
  _populate(def) {
    if (!def.spawns) return;
    for (let k = 0; k < 20 && this._aliveIn(def) < this.b.monsters.perCell; k++) this._spawnGroup(def);
  }

  _aliveIn(def) { let n = 0; for (const m of this.monsters.values()) if (!m.dead && m.cx === def.cx && m.cy === def.cy) n++; return n; }

  _pickGroup(popId) {
    const pop = MOB_POPS[popId];
    if (!pop?.groups.length) return null;
    const total = pop.groups.reduce((a, g) => a + g.weight, 0);
    let r = this.rng.next() * total;
    for (const g of pop.groups) { r -= g.weight; if (r <= 0) return MOB_GROUPS[g.groupId]; }
    return MOB_GROUPS[pop.groups.at(-1).groupId];
  }

  _spawnGroup(def) {
    const s = def.spawns, group = this._pickGroup(s.popId);
    if (!group) return [];
    for (let t = 0; t < 60; t++) {
      const lx = this.rng.range(s.rect.x0, s.rect.x1), lz = this.rng.range(s.rect.z0, s.rect.z1);
      const c = localToWorld(def.cx, def.cy, lx, lz);
      if (this.collision.isBlocked(c.x, c.z, 1.5)) continue;
      const out = [];
      for (const mem of group.members) {
        const n = this.rng.int(mem.min, mem.max);
        for (let k = 0; k < n; k++) {
          let p = null;
          for (let q = 0; q < 12 && !p; q++) {
            const x = c.x + this.rng.range(-2.5, 2.5), z = c.z + this.rng.range(-2.5, 2.5);
            if (!this.collision.isBlocked(x, z, 0.8)) p = { x, z };
          }
          if (!p || !MONSTERS[mem.mobId]) continue;
          const id = 'm' + (++this.mseq);
          const m = { id, type: mem.mobId, groupId: group.groupId, cx: def.cx, cy: def.cy, x: +p.x.toFixed(2), z: +p.z.toFixed(2), hp: MONSTERS[mem.mobId].hp, dead: false, diedAt: 0 };
          this.monsters.set(id, m);
          out.push(m);
        }
      }
      if (out.length) return out;
    }
    return [];
  }

  // Возрождение тварей по времени. Вызывается адаптером перед каждым запросом.
  tick() {
    const t = this.now(), touched = new Set();
    for (const m of [...this.monsters.values()]) {
      if (m.dead && t - m.diedAt >= this.b.monsters.respawnMs && !this._inCombat(m.id)) {
        this.monsters.delete(m.id);
        touched.add(chunkKey(m.cx, m.cy));
      }
    }
    for (const k of touched) this._populate(this.chunks[k]);
  }

  _inCombat(id) { return !!this.combat && this.combat.units.some(u => u.id === id); }

  monstersIn(cx, cy) {
    return [...this.monsters.values()]
      .filter(m => m.cx === cx && m.cy === cy && !m.dead)
      .map(m => ({ id: m.id, type: m.type, name: MONSTERS[m.type].name, lvl: MONSTERS[m.type].lvl, x: m.x, z: m.z, hp: m.hp, maxHp: MONSTERS[m.type].hp, inCombat: this._inCombat(m.id) }));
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

  // ---------- Семья ----------
  // Перенос com_map_action.pm::COM_END_KMB / php_game FactionChoiceService::join:
  // только новичок (Семья 10), только с 15 уровня, только Семьи 1–5, не в бою; затем перенос в столицу Семьи.
  factionStatus() {
    const c = this.char;
    return { required: this.chars.mustChooseFaction(c), level: c.lvl, factionId: c.factionId,
      blockedReason: this.combat && !this.combat.result ? 'Нельзя выбрать Семью, пока идёт бой.' : null,
      families: FAMILIES.map(f => ({ id: f.factionId, name: f.name, color: f.color, text: f.text, bonus: f.bonus, bonusValues: f.bonusValues, capital: f.capital })) };
  }

  chooseFaction({ factionId }) {
    const c = this.char, F = RULES.factions;
    factionId = Number(factionId);
    if (!F.choosable.includes(factionId)) throw new GameError('NO_FACTION', 'Такой Семьи нет.');
    if (c.factionId !== F.newbieFactionId) throw new GameError('FACTION_CHOSEN', 'Семья уже выбрана.');
    if (c.lvl < RULES.character.forceJoinFactionFrom) throw new GameError('LEVEL_TOO_LOW', `Выбрать Семью можно с ${RULES.character.forceJoinFactionFrom} уровня.`);
    if (this.combat && !this.combat.result) throw new GameError('IN_COMBAT', 'Нельзя выбрать Семью, пока идёт бой.');
    c.factionId = factionId;
    this.chars.recalc(c);
    c.location = this._startLocation(this._homeChunk(factionId));
    const f = FAMILIES.find(x => x.factionId === factionId);
    return { location: { ...c.location }, events: [{ type: 'factionJoined', factionId, name: f.name, capital: f.capital, location: { ...c.location } }] };
  }

  // Экран выбора Семьи блокирующий (в оригинале у join_faction.tmpl нет ни меню, ни ссылок):
  // пока новичок 15 уровня не выбрал Семью, разрешены только эти действия.
  static FACTION_GATE_ALLOWED = new Set(['init', 'getPlayer', 'getChunk', 'getChunkMonsters', 'getCharacterSheet', 'getFactionStatus', 'chooseFaction', 'resetProgress',
    'getCombat', 'finishCombat', 'combatSelectTarget', 'combatMove', 'combatAttack', 'combatApproach', 'combatRetreat', 'combatCancelLast',
    'combatRandomTarget', 'combatReload', 'combatUseMedkit', 'combatWait', 'combatEndTurn', 'combatFlee', 'debugAddSkill']);
  gate(method) {
    if (this.chars.mustChooseFaction(this.char) && !GameEngine.FACTION_GATE_ALLOWED.has(method)) {
      throw new GameError('FACTION_REQUIRED', 'Сначала выберите Семью.');
    }
  }

  // ⚠ Только для разработки (режим Local): прибавить навык, чтобы быстро проверить 15 уровень.
  debugAddSkill({ skillId = 1, amount = 10 }) {
    return { events: this.chars.addSkill(this.char, Number(skillId), Number(amount)) };
  }

  // Надеть вещь из рюкзака (вне боя).
  equipItem({ itemId }) {
    if (this.combat && !this.combat.result) throw new GameError('IN_COMBAT', 'В бою переодеваться некогда');
    this.inv.equipFromBag(this.char, Number(itemId));
    this.chars.recalc(this.char);
    return { player: this.getPlayer() };
  }

  // Восстановление здоровья вне боя (HealthCalculator::hpPerTick, раз в 10 секунд).
  regen() {
    const c = this.char, t = this.now();
    if (this.combat && !this.combat.result) { c.regenAt = t; return; }
    if (!c.regenAt) { c.regenAt = t; return; }
    const ticks = Math.floor((t - c.regenAt) / (RULES.character.hpTickSeconds * 1000));
    if (ticks <= 0) return;
    c.regenAt += ticks * RULES.character.hpTickSeconds * 1000;
    if (c.hp >= c.maxHp) return;
    const d = this.chars.derived(c);
    this.chars.heal(c, ticks * this.F.hpPerTick({ con: d.stats.con, level: d.level }, true));
  }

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
    // В бой вступает вся группа первой твари (как в оригинале), плюс тех, кто рядом — до maxPack.
    const near = [...this.monsters.values()].filter(m => m !== first && !m.dead && m.cx === first.cx && m.cy === first.cy &&
      (m.groupId === first.groupId && Math.hypot(pos(m).x - fp.x, pos(m).z - fp.z) < C.packRadius * 1.5 || Math.hypot(pos(m).x - fp.x, pos(m).z - fp.z) < C.packRadius / 2));
    const pack = [first, ...near].slice(0, C.maxPack);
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
      // Смерть по правилам оригинала: потеря части боевых навыков (HealthCalculator::applyDeathPenalty).
      const skillLoss = this.chars.applyDeath(this.char);
      this.char.hp = this.F.respawnHp(this.char.maxHp);
      const home = this._homeChunk();
      const r = localToWorld(home.cx, home.cy, home.respawnPoint.x, home.respawnPoint.z);
      this.char.location = { cx: home.cx, cy: home.cy, x: r.x, z: r.z };
      const ev = events.find(e => e.type === 'defeat');
      Object.assign(ev, { moneyLost: 0, skillLoss, hp: this.char.hp, respawn: { ...this.char.location } });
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
