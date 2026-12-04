import { verifyEvents } from './combatVerifier.js';
import { BALANCE } from '../data/balance.js';
import { MONSTERS, MOB_POPS, MOB_GROUPS, BUILDINGS, RULES, FAMILIES, MAP as DB_MAP, CATALOG, ATTACKS, PERKS, SKILL_NAMES, ALL_FACTIONS, loadLabData, PORTALS, DB } from '../data/registry.js';
import { CHUNKS, START_CHUNK, CAPITAL_CHUNKS } from '../data/chunks/index.js';
import { createRng } from './Rng.js';
import { GameError } from './errors.js';
import { FormulaEngine } from './formulas/FormulaEngine.js';
import { InventorySystem } from './systems/InventorySystem.js';
import { EconomySystem } from './systems/EconomySystem.js';
import { QuestSystem } from './systems/QuestSystem.js';
import { PerkSystem } from './systems/PerkSystem.js';
import { RuinSystem } from './systems/RuinSystem.js';
import { FishingSystem } from './systems/FishingSystem.js';
import { CharacterSystem, createCharacter } from './systems/CharacterSystem.js';
import { BuildingSystem } from './systems/BuildingSystem.js';
import { CombatEngine } from './systems/CombatEngine.js';
import { WorldCollision } from './world/WorldCollision.js';
import { chunkKey, localToWorld, worldToChunk } from './world/ChunkCoords.js';

export const SAVE_VERSION = 5; // 5 — задания оригинала (0.9); сохранения 4 переносятся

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
    this.quests = new QuestSystem({ rng: this.rng, now });
    this.chars = new CharacterSystem({ formulas: this.F, inventory: this.inv, quests: this.quests, now });
    this.econ = new EconomySystem({ inventory: this.inv, formulas: this.F });
    this.quests.attach({ characters: this.chars, inventory: this.inv });
    this.perks = new PerkSystem({ characters: this.chars, economy: this.econ });
    this.ruins = new RuinSystem({ rng: this.rng, inventory: this.inv, formulas: this.F });
    this.fishing = new FishingSystem({ rng: this.rng, inventory: this.inv, characters: this.chars, formulas: this.F, now });
    this.locItems = {};   // вещи на земле по клеткам (game.loc_item): { 'x:y': [{ uid, itemId, n, state, at }] }
    this.lseq = 0;
    this.buildings = new BuildingSystem({ formulas: this.F, characters: this.chars, economy: this.econ, inventory: this.inv, quests: this.quests, perks: this.perks, ruins: this.ruins, fishing: this.fishing, rng: this.rng, now });
    this.combatEngine = new CombatEngine({ formulas: this.F, characters: this.chars, inventory: this.inv, quests: this.quests, balance, rules: RULES, now });
    this.collision = new WorldCollision((cx, cy) => this.chunks[chunkKey(cx, cy)] || null);
    this.char = this._newChar();
    this.monsters = new Map();
    this.mseq = 0;
    this.gseq = 0;
    this.combat = null;
    for (const def of Object.values(chunks)) this._populate(def);
    this.F.takeTraces();
  }

  _newChar() {
    const c = createCharacter(RULES, this._startLocation());
    this.chars.recalc(c);
    this.quests.startTutorial(c);   // обучение новичка (quest 101) выдаётся сразу, как в оригинале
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
  save() { return { version: SAVE_VERSION, char: structuredClone(this._realChar || this.char), world: { locItems: this.locItems, lseq: this.lseq } }; }
  // Сохранения версий 1–2 (тестовые правила) несовместимы с правилами оригинала — начинаем заново.
  load(data) {
    if (!data || ![4, SAVE_VERSION].includes(data.version) || !data.char) return false;
    const fresh = this._newChar();
    this.char = Object.assign(fresh, data.char, { skills: { ...fresh.skills, ...(data.char.skills || {}) } });
    if (data.world?.locItems) { this.locItems = data.world.locItems; this.lseq = data.world.lseq || 0; }
    if (data.version === 4) { delete this.char.quest; this.char.quests = fresh.quests; this.char.questsDone = fresh.questsDone; }
    if (!this.chunks[chunkKey(this.char.location.cx, this.char.location.cy)]) this.char.location = this._startLocation();
    this.chars.recalc(this.char);
    return true;
  }
  reset() {
    this.char = this._newChar();
    this.combat = null;
  }

  // ---------- монстры (боты) ----------
  // Население клетки — как в оригинале (com_mob.pm::mob_attack_FULL, php_game MobPopulationCalculator):
  // у клетки счётчик тварей (старт 30), он восстанавливается на max_mob/120 каждые 10 с и тратится на появившихся;
  // меньше 10 — нападает «пустая» группа 5. Группа выбирается по весам популяции, число каждого вида —
  // int(min + rand·(max − min)). В 3D группы видны заранее: сколько одновременно показывать на клетке —
  // параметр отображения (data/test/params.js), не правило.
  _popState(def) {
    const P = RULES.population;
    this.pop ||= {};
    return (this.pop[def.cell] ||= { n: P.initialMobs, at: this.now() });
  }
  _regenPop(def) {
    const P = RULES.population, st = this._popState(def), pop = MOB_POPS[def.spawns.popId];
    const max = Math.max(...(pop?.groups || [{ maxMob: 0 }]).map(g => g.maxMob || 0)) || 0;
    const dt = (this.now() - st.at) / 1000;
    if (dt >= P.tickSeconds && max > 0) { st.n = Math.min(max, st.n + (dt / P.tickSeconds) * max / P.regenDivisor); st.at = this.now(); }
    return st;
  }

  _populate(def) {
    if (!def.spawns) return;
    for (let k = 0; k < 20 && this._aliveIn(def) < this.b.monsters.perCell; k++) if (!this._spawnGroup(def).length) break;
  }

  _aliveIn(def) { let n = 0; for (const m of this.monsters.values()) if (!m.dead && m.cx === def.cx && m.cy === def.cy) n++; return n; }

  _pickGroup(popId) {
    const pop = MOB_POPS[popId];
    if (!pop?.groups.length) return null;
    const total = pop.groups.reduce((a, g) => a + g.weight, 0);
    let r = this.rng.next() * total;
    for (const g of pop.groups) { r -= g.weight; if (r < 0) return MOB_GROUPS[g.groupId]; }
    return MOB_GROUPS[pop.groups.at(-1).groupId];
  }

  _spawnGroup(def) {
    const s = def.spawns, st = this._regenPop(def), P = RULES.population;
    const empty = st.n < P.emptyThreshold;
    const group = empty ? MOB_GROUPS[P.emptyGroupId] : this._pickGroup(s.popId);
    if (!group) return [];
    const types = RuinSystem.groupMembers(group, 0, 100, () => this.rng.next());
    if (!types.length) return [];
    for (let t = 0; t < 60; t++) {
      const lx = this.rng.range(s.rect.x0, s.rect.x1), lz = this.rng.range(s.rect.z0, s.rect.z1);
      const c = localToWorld(def.cx, def.cy, lx, lz);
      if (this.collision.isBlocked(c.x, c.z, 1.5)) continue;
      const out = [];
      const gseq = ++this.gseq;
      for (const type of types) {
        let p = null;
        for (let q = 0; q < 12 && !p; q++) {
          const x = c.x + this.rng.range(-2.5, 2.5), z = c.z + this.rng.range(-2.5, 2.5);
          if (!this.collision.isBlocked(x, z, 0.8)) p = { x, z };
        }
        if (!p) continue;
        const id = 'm' + (++this.mseq);
        const m = { id, type, groupId: group.groupId, gseq, cx: def.cx, cy: def.cy, x: +p.x.toFixed(2), z: +p.z.toFixed(2), hp: MONSTERS[type].hp, dead: false, diedAt: 0, empty };
        this.monsters.set(id, m);
        out.push(m);
      }
      if (!empty) st.n -= out.length;   // «пустая» группа население не тратит
      if (out.length) return out;
    }
    return [];
  }

  // Убитые убираются, клетки досыпаются из восстановившегося населения. Вызывается адаптером перед каждым запросом.
  tick() {
    const touched = new Set();
    for (const m of [...this.monsters.values()]) {
      if (m.dead && !this._inCombat(m.id)) { this.monsters.delete(m.id); touched.add(chunkKey(m.cx, m.cy)); }
    }
    const t = this.now();
    if (!this._lastFill || t - this._lastFill >= RULES.population.tickSeconds * 1000) {
      this._lastFill = t;
      for (const def of Object.values(this.chunks)) if (def.spawns && this._aliveIn(def) < this.b.monsters.perCell) touched.add(chunkKey(def.cx, def.cy));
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
    const events = this.quests.check(this.char, {});        // шаг 1 «дойти до клетки»
    return { location: this.char.location, events };
  }

  // Вход в постройку — тоже событие заданий (шаги 4, 11, 12: «зайти в здание / тип здания»).
  enterBuilding({ id }) {
    const c = this.char;
    this.buildings.def(id);
    const events = this.quests.check(c, { enter: Number(id) });
    return { view: this.buildings.view(id, c, this.buildings._lastDialog(events)), events };
  }

  buildingAction({ id, action, arg }) {
    const c = this.char;
    if (this.combat && !this.combat.result) throw new GameError('IN_COMBAT', 'Сначала закончите бой');
    const r = this.buildings.action(id, c, action, arg);
    const out = { view: r.view, events: [...(r.events || [])] };
    if (r.moveTo) {                         // переход (туннель): боец выходит у двери постройки назначения
      c.location = this._doorLocation(r.moveTo);
      out.location = { ...c.location };
    }
    if (r.combat) {                         // бой в руине
      const res = this._startBuildingCombat(r.combat, id);
      out.combat = res.combat; out.events.push(...res.events);
    }
    out.events.push(...this.quests.check(c, {}));
    if (out.events.some(e => e.type.startsWith('quest'))) out.view = this.buildings.view(id, c, this.buildings._lastDialog(out.events) || out.view.text);
    return out;
  }

  _doorLocation(b) {
    const k = `${b.x}:${b.y}`, ch = Object.values(this.chunks).find(d => d.cell === k);
    const bd = ch?.buildings.find(x => x.buildingId === b.id);
    const p = localToWorld(ch.cx, ch.cy, bd ? bd.door.x : ch.spawnPoint?.x || 0, bd ? bd.door.z + (bd.z < 0 ? 1.6 : -1.6) : ch.spawnPoint?.z || 0);
    return { cx: ch.cx, cy: ch.cy, x: +p.x.toFixed(2), z: +p.z.toFixed(2) };
  }

  _startBuildingCombat(req, bId) {
    const b = BUILDINGS[bId], at = this._doorLocation(b);
    const list = req.mobs.map((m, i) => ({ id: 'r' + (i + 1), type: m.type, hp: MONSTERS[m.type].hp, force: m.force || 0 }));
    const { combat, events } = this.combatEngine.create({ char: this.char, monsters: list, anchor: { x: at.x, z: at.z } });
    combat.cell = `${b.x}:${b.y}`;
    combat.ruin = { bId, maxLevel: Math.max(...list.map(m => MONSTERS[m.type].lvl)) };
    this.combat = combat;
    return { combat: this.combatEngine.view(combat, this.char), events };
  }

  // ---------- инвентарь (item_list.tmpl, item_info2.tmpl, loc_item_list.tmpl) ----------
  _cell() { const l = this.char.location; return `${l.cx}:${-l.cy}`; }
  _noFight() { if (this.combat && !this.combat.result) throw new GameError('IN_COMBAT', 'В бою — только через панель боя'); }
  getInventory() {
    const c = this.char, d = this.chars.derived(c), w = this.inv.weaponOf(c), lvl = c.lvl + (this.chars.bonuses(c).b_level || 0);
    return { inventory: {
      slots: this.inv.slotsView(c),
      bag: this.inv.bagList(c).map(({ item, n, state }) => ({ id: item.id, name: item.name, kind: item.kind, n, slot: item.slot, heap: !!item.heap, state: item.heap ? null : state ?? null, max: item.durability || null,
        weight: +((item.weight || 0) * n).toFixed(2), canEquip: item.kind === 'armor' || item.kind === 'bag' || item.kind === 'rod' || (RULES.combat.handSlots.includes(item.slot) && item.attacks.length > 0), hands: RULES.combat.handSlots.includes(item.slot),
        needLevel: item.minLevel > lvl ? item.minLevel : 0 })),   // надеть нельзя до этого уровня (com_item.pm)
      weight: d.weight, maxWeight: d.maxWeight, overweight: d.weight > d.maxWeight, armor: d.armorBase, money: c.money,
      bagUsed: this.inv.bagUsed(c), bagCapacity: this.inv.bagCapacity(c), bagMax: this.inv.bagCapacityMax(),
      weapon: { id: w.id, clip: c.clip, clipMax: this.inv.clipMax(w), ammo: this.inv.ammoCount(c, w), clipAmmo: c.clipAmmo ? CATALOG[c.clipAmmo]?.name : null },
      ground: (this.locItems[this._cell()] || []).map(x => ({ uid: x.uid, id: x.itemId, name: CATALOG[x.itemId]?.name, n: x.n }))
    } };
  }
  itemInfo({ itemId, state = null }) { return { item: this.inv.card(this.char, Number(itemId), state) }; }
  unequipItem({ slot }) { this._noFight(); this.inv.unequip(this.char, slot); this.chars.recalc(this.char); return { ...this.getInventory(), events: this.quests.check(this.char, {}) }; }
  loadWeapon() { this._noFight(); const r = this.inv.reload(this.char); if (!r.loaded) throw new GameError('NO_AMMO', 'Нет подходящих патронов'); return this.getInventory(); }
  // 0.14.4: «Использовать» вне боя (com_item.pm:595, item_list.tmpl:179-196; php_game InventoryService::consume):
  // только предмет в левой руке (слот 300) с навыком 6; одна порция; лечение = урон предмета + b_weapon_heal,
  // не выше текущего максимума. ⚠ временный бонус эликсира (b_t_id) в Local не включается — OPEN_QUESTIONS #14.
  useItem() {
    this._noFight();
    const c = this.char, it = c.left ? CATALOG[c.left] : null;
    if (!it) throw new GameError('NO_ITEM', 'Перед употреблением предмет нужно взять в левую руку.');
    if (it.slot !== 300 || it.skill !== 6) throw new GameError('CANT_USE', 'Этот предмет не употребляется.');
    const portions = it.heap ? (c.bag[it.id] || 0) : (c.leftState ?? 0);
    if (portions <= 0) throw new GameError('EMPTY', 'Порций не осталось.');
    const left = portions - 1;
    if (it.heap) { c.bag[it.id] = left; if (left <= 0) { delete c.bag[it.id]; c.left = null; c.leftState = null; } }
    else if (left <= 0) { c.left = null; c.leftState = null; } else c.leftState = left;
    const d = this.chars.derived(c), nominal = (it.dam || 0) + (this.chars.bonuses(c, c.lvl)['b_weapon_heal'] || 0);
    const before = c.hp, after = Math.min(d.maxHp, before + nominal), healed = Math.max(0, after - before);
    c.hp = after;
    const message = (healed > 0 ? `Восстановлено ${healed} ед. здоровья.` : 'Здоровье уже полное.') + (left > 0 ? ` Осталось порций: ${left}.` : ' Предмет израсходован.');
    return { ...this.getInventory(), used: { itemId: it.id, healed, hpBefore: before, hpAfter: after, portionsLeft: left, message } };
  }
  unloadWeapon() { this._noFight(); if (!this.inv.unload(this.char)) throw new GameError('EMPTY_CLIP', 'Оружие не заряжено'); return this.getInventory(); }
  discardItem({ itemId, n = 1 }) {
    this._noFight();
    const d = this.inv.discard(this.char, Number(itemId), n);
    (this.locItems[this._cell()] ||= []).push({ uid: 'g' + (++this.lseq), ...d, at: this.now() });
    this.chars.recalc(this.char);
    return this.getInventory();
  }
  pickUpItem({ uid }) {
    this._noFight();
    const list = this.locItems[this._cell()] || [], i = list.findIndex(x => x.uid === uid);
    if (i < 0) throw new GameError('NO_ITEM', 'Не удалось поднять предмет');
    this.inv.assertFit(this.char, list[i].itemId, list[i].n);   // loc_item_list: «Не удалось поднять предмет», если места нет
    const [x] = list.splice(i, 1);
    this.inv.addToBag(this.char, x.itemId, x.n, x.state);
    this.chars.recalc(this.char);
    return { ...this.getInventory(), events: this.quests.check(this.char, {}) };
  }

  // ---------- умения ----------
  getPerks() { return this.perks.list(this.char); }

  /** 0.13: карта всего города (game.map + game.building + game.building_portal_way). Только описание, без тварей. */
  getWorldMap() {
    if (!this._worldMap) {
      const cells = Object.values(this.chunks).map(d => ({
        cell: d.cell, cx: d.cx, cy: d.cy, name: d.name, biome: d.biome, walkable: !d.blocked, factionOwner: d.factionOwner || 0,
        danger: !!d.spawns, buildings: (d.buildings || []).filter(b => b.buildingId).map(b => ({ id: b.buildingId, name: b.name, type: b.type }))
      }));
      const at = (id) => { const b = BUILDINGS[id]; return b ? `${b.x}:${b.y}` : null; };
      const routes = PORTALS.filter(p => p.active && at(p.from) && at(p.to)).map(p => ({ from: p.from, to: p.to, fromCell: at(p.from), toCell: at(p.to), cost: p.cost }));
      this._worldMap = { cells, routes, starts: DB.zone.starts, capitals: DB.zone.capitals };
    }
    return { map: this._worldMap, here: this.char.location ? `${this.char.location.cx}:${-this.char.location.cy}` : null };
  }

  // ---------- задания ----------
  getQuests() { return { quests: this.quests.journal(this.char), done: Object.keys(this.char.questsDone || {}).length }; }
  questCancel({ questId }) { const events = this.quests.cancel(this.char, Number(questId)); return { quests: this.quests.journal(this.char), events }; }
  questGive({ questId }) { const events = this.quests.give(this.char, Number(questId)); return { quests: this.quests.journal(this.char), events }; }
  questChoose({ questId, turn }) { const events = this.quests.choose(this.char, Number(questId), turn); return { quests: this.quests.journal(this.char), events }; }

  getCharacterSheet() { return { sheet: this.chars.sheet(this.char) }; }

  // 0.15.0: внешность и имя (Local — на телефоне; Online — сервер, player.appearance).
  // Имя — по правилам логина php_game (IdentityInput::normalizeLogin): латинская буква, затем латиница/цифры, 3–16 знаков, не «mob…».
  // Пол — game sex_id (1 муж., 2 жен.): влияет на звание (m1/m2) и вещи «только для мужчин/женщин».
  // ⚠ В оригинале пол выбирается один раз при регистрации; в Local его можно сменить (OPEN_QUESTIONS #16).
  setAppearance({ name, sexId, look }) {
    const c = this.char;
    if (name !== undefined) {
      const n = String(name).trim();
      if (!/^[A-Za-z][A-Za-z0-9]{2,15}$/.test(n) || n.toLowerCase().startsWith('mob'))
        throw new GameError('BAD_NAME', 'Имя: 3–16 латинских букв и цифр, начинается с буквы (как логин в оригинале).');
      c.name = n;
    }
    if (sexId !== undefined) {
      if (![1, 2].includes(Number(sexId))) throw new GameError('BAD_SEX', 'Пол: 1 — мужской, 2 — женский');
      c.sexId = Number(sexId);
    }
    if (look) {
      const L = { skin: Math.max(0, Math.min(4, Number(look.skin) | 0)), hair: String(look.hair || '').slice(0, 32), hairColor: Math.max(0, Math.min(9, Number(look.hairColor) | 0)), beard: !!look.beard };
      c.look = L;
    }
    c.lookSet = true;
    return { appearance: { name: c.name, sexId: c.sexId, look: c.look } };
  }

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
  static FACTION_GATE_ALLOWED = new Set(['init', 'getWorldMap', 'getPlayer', 'getQuests', 'getInventory', 'itemInfo', 'getPerks', 'getChunk', 'getChunkMonsters', 'getCharacterSheet', 'getFactionStatus', 'chooseFaction', 'resetProgress', 'setAppearance',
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
    const it = CATALOG[itemId];
    if (it && it.factionId > 0 && it.factionId !== this.char.factionId) throw new GameError('WRONG_FACTION', 'Вещь другой Семьи');
    if (it && it.sexId && it.sexId !== this.char.sexId) throw new GameError('WRONG_SEX', 'Пол не подходит...');
    // com_item.pm, «одеть шмотку»: min_level > уровень + b_level — ERR_LEVEL, на любом уровне.
    // (Правило «выше уровня не действует, если уровень > 10» из all_recount.pm — только для уже надетых вещей.)
    const lvl = this.char.lvl + (this.chars.bonuses(this.char).b_level || 0);
    if (it && it.minLevel > lvl) throw new GameError('LEVEL_TOO_LOW', `Нужен ${it.minLevel} уровень`);
    this.inv.equipFromBag(this.char, Number(itemId));
    this.chars.recalc(this.char);
    return { player: this.getPlayer(), events: this.quests.check(this.char, {}) };   // шаг 13 «надеть вещь»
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
    // В бой вступает вся группа первой твари (в оригинале встреча — это группа популяции, game.mob_group).
    const pack = [first, ...[...this.monsters.values()].filter(m => m !== first && !m.dead && m.gseq === first.gseq)];
    const anchor = { x: (playerPos.x + fp.x) / 2, z: (playerPos.z + fp.z) / 2 };
    const { combat, events } = this.combatEngine.create({ char: this.char, monsters: pack.map(m => ({ id: m.id, type: m.type, hp: m.hp })), anchor });
    combat.cell = def.cell;
    this.combat = combat;
    return { combat: this.combatEngine.view(combat, this.char), events };
  }

  _requireCombat() {
    if (!this.combat) throw new GameError('NO_COMBAT', 'Вы не в бою');
    return this.combat;
  }

  combatAction(type, params = {}) {
    const cb = this._requireCombat(), ce = this.combatEngine, c = this.char;
    const handlers = {
      selectTarget: () => ce.selectTarget(cb, c, params),
      move: () => ce.move(cb, c, params),
      attack: () => ce.attack(cb, c, params),
      reload: () => ce.reload(cb, c),
      unload: () => ce.unload(cb, c),
      equip: () => ce.equip(cb, c, params),
      remove: () => ce.remove(cb, c, params),
      perk: () => ce.perk(cb, c, params),
      medkit: () => ce.useMedkit(cb, c),
      wait: () => ce.wait(cb, c),
      endTurn: () => ce.endTurn(cb, c),
      flee: () => ce.flee(cb, c),
      approach: () => ce.approach(cb, c, params),
      retreat: () => ce.retreat(cb, c, params),
      cancelLast: () => ce.cancelLast(cb, c),
      randomTarget: () => ce.randomTarget(cb, c)
    };
    if (!handlers[type]) throw new GameError('BAD_ACTION', 'Неизвестное действие');
    const { events } = handlers[type]();
    if (cb.result && !cb.resolved) { this._resolveCombat(cb, events); events.push(...this.quests.check(c, {})); }
    return { combat: ce.view(cb, c), events };
  }

  getCombat() {
    if (!this.combat) return { combat: null };
    return { combat: this.combatEngine.view(this.combat, this.char) };
  }

  // Итоги боя переносятся в мир (раненые твари, погибшие, поражение игрока).
  _resolveCombat(cb, events) {
    cb.resolved = true;
    if (cb.lab) return;
    if (cb.ruin) events.push(...this.buildings.ruinAfterFight(this.char, cb.result, cb.ruin.maxLevel));
    if (cb.result === 'lose') this.char.defeats = (this.char.defeats || 0) + 1;
    const ce = this.combatEngine;
    for (const u of cb.units) {
      if (u.kind !== 'monster') continue;
      const m = this.monsters.get(u.id);
      if (!m) continue;
      const p = ce.worldPos(cb, u.x, u.y);
      if (u.dead || u.hp <= 0) { m.dead = true; m.diedAt = this.now(); m.hp = 0; }
      else if (cb.result === 'lose') { m.hp = MONSTERS[m.type].hp; m.x = +p.x.toFixed(2); m.z = +p.z.toFixed(2); }
      else { m.hp = u.hp; m.x = +p.x.toFixed(2); m.z = +p.z.toFixed(2); }
    }
    const pl = ce.player(cb), pp = ce.worldPos(cb, pl.x, pl.y);
    if (cb.result === 'lose') {
      const ev = events.find(e => e.type === 'defeat') || {};
      Object.assign(ev, this._onDeath(cb));
    } else if (cb.ruin) {
      // из руины боец выходит к её двери
    } else {
      const c = worldToChunk(pp.x, pp.z);
      if (this.chunks[chunkKey(c.cx, c.cy)] && !this.collision.isBlocked(pp.x, pp.z, 0.4)) this.char.location = { cx: c.cx, cy: c.cy, x: +pp.x.toFixed(2), z: +pp.z.toFixed(2) };
    }
  }

  // Смерть в бою с мобами (CombatService::finishBattle 'defeat'): навыки НЕ теряются (только в PvP),
  // здоровье 0 и дальше восстанавливается само, состояния сбрасываются, шок после смерти,
  // перенос на точку возрождения; с 15 уровня вне безопасной зоны часть вещей выпадает (PlayerDropRules).
  _onDeath(cb) {
    const c = this.char, R = RULES.combat;
    const d = this.chars.derived(c);
    const lost = [];
    const cell = DB_MAP[cb.cell];
    if (c.lvl >= R.dropMinVictimLevel && cell && (cell.warType & R.safeZoneBit) === 0) {
      const count = Math.trunc(Math.max(R.dropOnMobKill + 1 - (this.F.unit() * 100) ** 0.5, 0));
      const pool = [...this.inv.equipped(c).map(x => ({ from: 'eq', slot: x.slot, item: x.item })), ...this.inv.bagList(c).filter(x => !x.item.heap).map(x => ({ from: 'bag', item: x.item }))];
      for (let k = 0; k < Math.min(count, pool.length); k++) {
        const idx = Math.min(Math.trunc(this.F.unit() * pool.length), pool.length - 1), x = pool[idx];
        pool[idx] = pool[pool.length - 1]; pool.pop();
        if (x.from === 'bag') this.inv.takeFromBag(c, x.item.id);
        else if (x.slot === 300) c.left = null;
        else if ([301, 310, 333].includes(x.slot)) { c.weapon = null; c.weaponState = null; c.clip = 0; }
        else { delete c.wear[x.slot]; delete c.wearState[x.slot]; }
        lost.push({ id: x.item.id, name: x.item.name });
      }
    }
    const shock = this.F.deathShockSeconds({ con: d.stats.con, level: d.level });
    c.shockUntil = this.now() + shock * 1000;
    c.hp = 0; c.regenAt = this.now();
    c.drunk = c.stun = c.bleed = c.blind = 0;
    const home = this._homeChunk();
    const r = localToWorld(home.cx, home.cy, home.respawnPoint.x, home.respawnPoint.z);
    c.location = { cx: home.cx, cy: home.cy, x: r.x, z: r.z };
    this.chars.recalc(c);
    return { skillLoss: 0, lostItems: lost, shockSeconds: +shock.toFixed(1), hp: 0, respawn: { ...c.location } };
  }

  // ---------- режим тестирования боя (только Local) ----------
  // Справочник для экрана настройки: все мобы, оружие, одежда, патроны, бутылки, перки, Семьи.
  async labInfo() {
    await loadLabData();
    const items = Object.values(CATALOG);
    const brief = (i) => ({ id: i.id, name: i.name, slot: i.slot, skill: i.skill, dam: i.dam, def: i.def, range: i.range, minLevel: i.minLevel, heap: !!i.heap, needAmmoType: i.needAmmoType || null,
      attacks: i.attackList.map(a => ({ id: a.attackType, title: a.title, ap: a.ap, ammo: a.ammo })) });
    return { lab: {
      mobs: Object.values(MONSTERS).map(m => ({ id: m.id, name: m.name, lvl: m.lvl, hp: m.hp, armor: m.armor, weapon: m.weapon?.name || null })).sort((a, b) => a.lvl - b.lvl || a.id - b.id),
      weapons: items.filter(i => [301, 310, 300].includes(i.slot) && i.attackList.length && i.kind !== 'drink' && !i.isSystem).map(brief),
      mobWeapons: items.filter(i => i.isSystem && i.attackList.length).length,
      armor: items.filter(i => i.kind === 'armor').map(brief),
      ammo: items.filter(i => i.kind === 'ammo').map(i => ({ id: i.id, name: i.name, ammoType: i.ammoType, dam: i.dam })),
      drinks: items.filter(i => i.kind === 'drink').map(brief),
      perks: Object.values(PERKS).map(p => ({ id: p.perkId, name: p.name, active: !!p.active, rounds: p.rounds, coolDown: p.coolDown })),
      factions: Object.values(ALL_FACTIONS).map(f => ({ id: f.factionId, name: f.name })),
      attacks: Object.keys(ATTACKS).length, skills: SKILL_NAMES
    } };
  }

  // Бой на тестовом бойце: настоящий персонаж не меняется (сохраняется отдельно и возвращается после боя).
  // setup: { mobs:[{mobId,count}], weapon, left, wear:{slot:id}, bag:{id:n}, skills:{id:v}, factionId, perks:[], hp, distance, seed, battles }
  // Массовая проверка: N боёв с простым ИИ бойца (подойти на дальность оружия, бить первой атакой, перезаряжаться).
  // Каждый удар сверяется с формулами оригинала (core/combatVerifier.js).
  async labSimulate(setup = {}, n = 20) {
    n = Math.max(1, Math.min(500, Number(n) || 20));
    const sum = { fights: n, win: 0, lose: 0, fled: 0, draw: 0, rounds: 0, attacks: 0, hits: 0, crits: 0, dealt: 0, taken: 0, checked: 0, problems: [] };
    for (let k = 0; k < n; k++) {
      await this.labStartCombat({ ...setup, seed: (Number(setup.seed) || 1) + k });
      const cb = this.combat, ce = this.combatEngine, c = this.char;
      const events = [];
      for (let r = 0; r < 60 && !cb.result; r++) {
        for (let g = 0; g < 12; g++) {
          const v = ce.view(cb, c), tgt = v.units.find(u => u.id === v.targetId);
          const atk = v.actions.find(a => a.id === 'attack' && a.enabled && !a.far);
          const rel = v.actions.find(a => a.id === 'reload' && a.enabled);
          try {
            if (atk) ce.attack(cb, c, { attackSlot: atk.attackSlot, hand: atk.hand });
            else if (rel && v.weapon.clipMax && v.weapon.clip === 0) ce.reload(cb, c);
            else if (tgt && tgt.canApproach && tgt.distance > Math.max(1, v.weapon.range) * 0.8) ce.approach(cb, c, { targetId: tgt.id });
            else break;
          } catch { break; }
        }
        events.push(...ce.endTurn(cb, c).events);
      }
      const v = this.verify(events);
      sum.checked += v.checked; sum.problems.push(...v.problems.slice(0, 5));
      sum[cb.result || 'draw']++;
      sum.rounds += cb.round;
      for (const e of events) if (e.type === 'attack' && e.attackerId === 'player') { sum.attacks++; if (e.hit) sum.hits++; if (e.crit) sum.crits++; }
      sum.dealt += cb.stats.dealt; sum.taken += cb.stats.taken;
      if (!cb.result) cb.result = 'draw';
      this.finishCombat();
    }
    const f = (x) => +x.toFixed(2);
    return { sim: { ...sum, winRate: f(sum.win / n), hitRate: f(sum.attacks ? sum.hits / sum.attacks : 0), avgRounds: f(sum.rounds / n),
      avgDealt: f(sum.dealt / n), avgTaken: f(sum.taken / n), problems: sum.problems.slice(0, 20), ok: sum.problems.length === 0 } };
  }

  verify(events) { return verifyEvents(events); }

  async labStartCombat(setup = {}) {
    await loadLabData();
    if (this.combat && !this.combat.result) throw new GameError('IN_COMBAT', 'Сначала закончите текущий бой');
    if (!this._realChar) this._realChar = this.char;
    const c = createCharacter(RULES, this._realChar.location);
    c.weapon = null; c.wear = {}; c.wearState = {}; c.bag = {}; c.left = null;
    for (const [k, v] of Object.entries(setup.skills || {})) c.skills[k] = Number(v);
    if (setup.factionId != null) c.factionId = Number(setup.factionId);
    c.perks = (setup.perks || []).map(Number).filter(id => PERKS[id]);
    c.battles = setup.battles ?? 20;
    for (const [id, n] of Object.entries(setup.bag || {})) if (CATALOG[id] && n > 0) this.inv.addToBag(c, Number(id), Number(n));
    for (const [, id] of Object.entries(setup.wear || {})) if (CATALOG[id]?.kind === 'armor') this.inv.give(c, CATALOG[id]);
    if (setup.weapon && CATALOG[setup.weapon]) { const w = CATALOG[setup.weapon]; if (w.heap) { this.inv.addToBag(c, w.id, setup.weaponCount || 10); this.inv.equipFromBag(c, w.id); } else this.inv.give(c, w); }
    if (setup.left && CATALOG[setup.left]) { const l = CATALOG[setup.left]; this.inv.addToBag(c, l.id, l.heap ? (setup.leftCount || 3) : 1); this.inv.equipFromBag(c, l.id); }
    this.chars.recalc(c);
    if (setup.loadClip !== false) this.inv.reload(c);
    c.hp = setup.hp ? Math.min(Number(setup.hp), c.maxHp) : c.maxHp;
    this.char = c;
    if (setup.seed != null) { this.rng.reseed?.(Number(setup.seed)); }
    const list = [];
    let n = 0;
    for (const m of setup.mobs || []) for (let k = 0; k < Math.max(1, Number(m.count) || 1); k++) {
      if (!MONSTERS[m.mobId]) throw new GameError('NO_MONSTER', 'Нет моба ' + m.mobId);
      list.push({ id: 'lab' + (++n), type: Number(m.mobId), hp: MONSTERS[m.mobId].hp, name: MONSTERS[m.mobId].name + ((m.count || 1) > 1 ? ' ' + (k + 1) : '') });
    }
    const { combat, events } = this.combatEngine.create({ char: c, monsters: list, anchor: setup.anchor || { x: this._realChar.location.x ?? 0, z: this._realChar.location.z ?? 0 }, options: { distance: setup.distance ?? null } });
    combat.lab = true;
    this.combat = combat;
    return { combat: this.combatEngine.view(combat, c), events, character: this.chars.snapshot(c) };
  }

  finishCombat() {
    const cb = this._requireCombat();
    if (!cb.result) throw new GameError('COMBAT_NOT_OVER', 'Бой ещё идёт');
    const result = cb.result;
    this.combat = null;
    if (cb.lab && this._realChar) { this.char = this._realChar; this._realChar = null; return { result, lab: true, location: { ...this.char.location } }; }
    return { result, location: { ...this.char.location } };
  }
}
