import { BALANCE } from '../../data/balance.js';
import { MONSTERS, CATALOG, ATTACKS, RULES, PERKS, familyById, FIST_ID } from '../../data/registry.js';
import { GameError } from '../errors.js';

// CombatEngine — бой «Города без надежд» по battle.pm / com_battle.pm и их проверенному переносу
// в php_game (CombatService). Боевая математика — core/formulas/combatMath.js (сверена с PHP).
//
// Поле боя — НЕПРЕРЫВНОЕ, 10×7 единиц (Stage7Rules MAP_WIDTH/HEIGHT); координаты дробные, дистанция евклидова.
// Раунд:
//   1) ПЛАНИРОВАНИЕ. Боец набирает действия (ba): шаг по направлению (52), [+]/[−] к цели (50/51),
//      атака 1/2 (100/101), взять в руку (11), убрать (12), зарядить (14), разрядить (15), ждать (30),
//      перк (200), побег (5). Каждое стоит ОД; «Отменить последнее» (1) возвращает ОД.
//   2) ВЫПОЛНЕНИЕ (battle.pm:180-215): мобы планируют свои действия; цена каждого действия
//      случайно меняется ±10%; все действия всех бойцов сортируются по месту на шкале
//      «потрачено ОД / максимум ОД» и выполняются по очереди с перепроверкой (цель жива, патроны есть…).
//   3) КОНЕЦ РАУНДА (battle.pm:1718-1774): кровотечение, восстановление, спад состояний, «ленивые» раунды,
//      износ брони; погибшие и убегающие отсчитывают 3 раунда до выхода.
// Модуль не знает о графике: только координаты поля, ОД и числа. Результат — список событий с расчётами.

const R = RULES.combat;
const W = R.mapWidth, H = R.mapHeight;
let seq = 0;
const r3 = (x) => +(+x).toFixed(3);

export class CombatEngine {
  constructor({ formulas, characters, inventory, quests, balance = BALANCE, rules = RULES, now = () => Date.now() }) {
    Object.assign(this, { F: formulas, chars: characters, inv: inventory, quests, b: balance, R: rules, now });
  }

  // ---------- создание боя ----------
  // monsters: [{ id, type, hp, x?, z? }]; options: { distance } — режим тестирования (начальная дистанция).
  create({ char, monsters, anchor = { x: 0, z: 0 }, options = {} }) {
    if (!monsters.length) throw new GameError('NO_MONSTERS', 'Нет противников');
    if (char.hp < 1) throw new GameError('NO_HP', 'Вы без сознания — сначала восстановитесь');
    this.chars.recalc(char);
    const cb = {
      id: 'combat' + (++seq), w: W, h: H, round: 1, phase: 'player', result: null, roundEndsAt: 0,
      anchor: { x: anchor.x, z: anchor.z, scale: this.b.combat.fieldScale },
      units: [], plan: [], targetId: null, log: [], stats: { dealt: 0, taken: 0, healed: 0 },
      loot: { skills: {}, items: [] }, roundLog: []
    };
    const U = () => this.F.unit();
    const p = this._playerUnit(char);
    // com_battle.pm:838-851: если напал моб, а боец ниже 5 уровня — твари появляются вплотную.
    const close = char.lvl < R.closeSpawnLevel;
    if (options.distance != null) { p.x = 2; p.y = H / 2; }
    else { p.x = U() * W; p.y = U() * H; }
    cb.units.push(p);
    monsters.forEach((m, k) => {
      const u = this._mobUnit(m);
      if (options.distance != null) {
        const ang = (k - (monsters.length - 1) / 2) * 0.35;
        u.x = Math.min(W, Math.max(0, p.x + options.distance * Math.cos(ang)));
        u.y = Math.min(H, Math.max(0, p.y + options.distance * Math.sin(ang)));
      } else if (close) {
        u.x = Math.min(W, Math.max(0, p.x + U() * 3 - 3)); u.y = Math.min(H, Math.max(0, p.y + U() * 3 - 3));
      } else { u.x = U() * W; u.y = U() * H; }
      this._spread(cb, u);
      cb.units.push(u);
    });
    char.battles = (char.battles || 0) + 1;
    cb.targetId = this._nearest(cb, p)?.id || null;
    const events = [{ type: 'combatStart', monsters: this.alive(cb).map(u => ({ id: u.id, name: u.name, lvl: u.level })), close }];
    this._startRound(cb, char, events, true);
    return { combat: cb, events };
  }

  _playerUnit(char) {
    const d = this.chars.derived(char);
    return {
      id: 'player', kind: 'player', name: 'Вы', group: 1, x: 0, y: 0,
      hp: char.hp, maxHp: char.maxHp, level: d.level, effLevel: d.effLevel,
      stats: { 1: d.stats.str, 2: d.stats.dex, 3: d.stats.con, 4: d.stats.wit },
      skills: { ...char.skills }, bonus: d.bonus, apMax: d.maxAp,
      armorBase: d.armorBase, armorLevel: d.armorLevel, weaponLevel: d.weaponLevel,
      drunk: char.drunk || 0, stun: char.stun || 0, bleed: char.bleed || 0, blind: char.blind || 0,
      lazyRounds: 0, escapeRounds: null, escaped: false, armorDamage: 0, pending: {}, battleCount: char.battles + 1,
      color: familyById(char.factionId)?.color || null, dead: false
    };
  }

  _mobUnit(m) {
    const d = MONSTERS[m.type];
    const skills = {}; for (let k = 1; k <= 18; k++) skills[k] = 5;
    [1, 2, 3, 4, 5, 6, 7, 8].forEach((k, i) => { skills[k] = d.skills[i] ?? 5; });
    const stats = { 1: d.stats[0], 2: d.stats[1], 3: d.stats[2], 4: d.stats[3] };
    let armor = d.armor, armorFlat = d.armorFlat || 0;
    const f = m.force || 0;                                        // озлобление (mob_load, com_mob.pm:90-100)
    if (f > 0) {
      const F = this.R.mobForce, ws = CATALOG[d.weaponId]?.skill;
      if (ws) skills[ws] += f * F.weaponSkill;
      skills[8] += f * F.skill8; stats[4] += f * F.stat4; stats[3] += f * F.stat3; stats[2] += f * F.stat2;
      armor = Math.min(F.armorCap, armor + f * F.armor); armorFlat = Math.min(F.armorFlatCap, armorFlat + f * F.armorFlat);
    }
    return {
      id: m.id, kind: 'monster', type: m.type, name: m.name || d.name, group: 2, x: 0, y: 0,
      hp: m.hp ?? d.hp, maxHp: Math.max(d.hp, m.hp ?? 0), level: d.lvl, effLevel: d.lvl,
      stats, skills, bonus: {}, force: f,
      apMax: Math.max(10, Math.trunc(10 + stats[2])),            // mob_load: int(10 + stat_2)
      armor, armorFlat, smart: d.smart || 0, persistence: d.persistence,
      weaponId: d.weaponId, drunk: 0, stun: 0, bleed: 0, blind: 0,
      lazyRounds: 0, escapeRounds: null, escaped: false, armorDamage: 0, dead: false
    };
  }

  // ---------- справочные ----------
  unit(cb, id) { return cb.units.find(u => u.id === id) || null; }
  player(cb) { return cb.units[0]; }
  alive(cb) { return cb.units.filter(u => u.kind === 'monster' && !u.dead && !u.escaped); }
  dist(a, b) { return this.F.quiet('distance', a.x, a.y, b.x, b.y); }
  timeLeft(cb) { return Math.max(0, Math.ceil((cb.roundEndsAt - this.now()) / 1000)); }

  // ОД на раунд (roundActionPoints): оглушение уменьшает ОД, убегающий/погибший — 0.
  _roundAp(u) {
    if (u.escapeRounds !== null || u.escaped || u.hp <= 0) return 0;
    const ap = Math.max(R.minAp, u.apMax);
    return u.stun > 10 ? Math.max(R.minAp, Math.trunc(ap ** ((1000 - Math.min(999, u.stun)) / 1000))) : ap;
  }

  _nearest(cb, from) {
    let best = null, bd = Infinity;
    for (const u of this.alive(cb)) { const d = this.dist(from, u); if (d < bd) { bd = d; best = u; } }
    return best;
  }

  // Оружие в руках: правая/обе руки (main) и левая (left). Кулак — если правая пуста.
  hands(char, planned = null) {
    const h = planned || { main: char.weapon, left: char.left };
    const out = [];
    const main = h.main ? CATALOG[h.main] : null;
    out.push({ hand: 'main', item: main && main.attacks.length ? main : CATALOG[FIST_ID] });   // удочка и прочее без атак — бьём кулаком
    if (h.left && CATALOG[h.left] && !(main && main.slot === 310)) out.push({ hand: 'left', item: CATALOG[h.left] });
    return out;
  }
  attacksOf(item) { return (item?.attacks || []).map((a, slot) => ({ ...ATTACKS[a], slot: slot + 1, n: ATTACKS[a]?.title })).filter(a => a.attackType); }
  isHealing(item) { return item?.skill === 6; }

  _startRound(cb, char, events, first = false) {
    if (!first) cb.round++;
    cb.phase = 'player';
    cb.plan = [];
    cb.stats = { dealt: 0, taken: 0, healed: 0 };
    cb.roundEndsAt = this.now() + this.R.combat.roundSecondsPve * 1000;
    const p = this.player(cb);
    this._expirePerks(cb, char);
    p.roundAp = this._roundAp(p);
    const t = this.unit(cb, cb.targetId);
    if (!t || t.dead) cb.targetId = this._nearest(cb, p)?.id || null;
    events.push({ type: 'roundStart', round: cb.round, ap: p.roundAp });
  }

  _requirePlanning(cb) {
    if (cb.result) throw new GameError('COMBAT_OVER', 'Бой окончен');
    if (cb.phase !== 'player') throw new GameError('TURN_DONE', 'Ход сделан, ждите');
    if (this.player(cb).escapeRounds !== null) throw new GameError('ESCAPING', 'Вы убегаете из боя');
    if (this.player(cb).hp <= 0) throw new GameError('DEAD', 'Вы мертвы. Действий совершить не удастся');
    if (this.timeLeft(cb) <= 0) throw new GameError('TIME_UP', 'Время раунда вышло');
  }

  // ---------- план игрока ----------
  // Состояние «после плана»: позиция (по движениям), ОД, патроны, руки — так игрок видит, что успеет.
  planState(cb, char) {
    const p = this.player(cb);
    const s = { x: p.x, y: p.y, used: 0, clip: char.clip, clipAmmo: char.clipAmmo, ammo: this.inv.ammoCount(char), drinks: this.inv.drinkCount(char), main: char.weapon, left: char.left, route: [{ x: p.x, y: p.y }] };
    for (const a of cb.plan) {
      s.used += a.ap;
      if (a.type === 'move') { const n = this._stepFrom(cb, p.id, s, a, 1); s.x = n.x; s.y = n.y; s.route.push({ x: n.x, y: n.y }); }
      else if (a.type === 'attack' && a.hand === 'main') s.clip -= a.ammo || 0;
      else if (a.type === 'attack' && a.healing) s.drinks--;
      else if (a.type === 'reload') { const w = CATALOG[s.main] || CATALOG[FIST_ID]; const k = Math.min(this.inv.clipMax(w) - s.clip, s.ammo); s.clip += k; s.ammo -= k; }
      else if (a.type === 'unload') { s.ammo += s.clip; s.clip = 0; }
      else if (a.type === 'equip') { const it = CATALOG[a.itemId]; if (it.slot === 300) { s.left = it.id; if (CATALOG[s.main]?.slot === 310) s.main = null; } else { s.main = it.id; s.clip = 0; if (it.slot === 310) s.left = null; } }
      else if (a.type === 'remove') { if (a.hand === 'left') s.left = null; else { s.main = null; s.clip = 0; } }
    }
    return s;
  }

  _push(cb, char, action) {
    const s = this.planState(cb, char), ap = this.player(cb).roundAp;
    if (s.used + action.ap > ap) throw new GameError('NOT_ENOUGH_AP', `Недостаточно ОД: нужно ${action.ap}, осталось ${ap - s.used}`);
    cb.plan.push(action);
    return { events: [{ type: 'planned', action: { ...action } }] };
  }

  _bonus(char, k) { return this.chars.bonuses(char)[k] || 0; }

  // Шаг по направлению (ba=52): angle — градусы (0 — вправо, 90 — вниз по полю).
  move(cb, char, { angle }) {
    this._requirePlanning(cb);
    if (!Number.isFinite(+angle)) throw new GameError('BAD_MOVE', 'Не указано направление');
    const ap = this.F.quiet('actionCost', R.moveAp, this._bonus(char, 'b_move_od'));
    const act = { type: 'move', mode: 'free', angle: +angle, ap, label: 'Шаг' };
    this._checkStep(cb, char, act);
    return this._push(cb, char, act);
  }
  // [+] подойти к цели (ba=50) и [−] отойти (ba=51) — на 1 единицу поля.
  approach(cb, char, { targetId }) { return this._moveRel(cb, char, targetId, 'approach'); }
  retreat(cb, char, { targetId }) { return this._moveRel(cb, char, targetId, 'retreat'); }
  _moveRel(cb, char, targetId, mode) {
    this._requirePlanning(cb);
    const t = this._target(cb, targetId);
    const ap = this.F.quiet('actionCost', R.moveAp, this._bonus(char, 'b_move_od'));
    const act = { type: 'move', mode, targetId: t.id, ap, label: mode === 'approach' ? `Подойти к «${t.name}»` : `Отойти от «${t.name}»` };
    if (mode === 'approach') this._checkStep(cb, char, act);
    return this._push(cb, char, act);
  }

  // Атака (ba=100/101): рукой hand ('main'|'left'), вариантом attackSlot (1|2), по цели.
  attack(cb, char, { hand = 'main', attackSlot = 1, attackIndex, targetId }) {
    this._requirePlanning(cb);
    if (attackIndex != null) attackSlot = attackIndex + 1;
    const s = this.planState(cb, char);
    const h = this.hands(char, { main: s.main, left: s.left }).find(x => x.hand === hand);
    if (!h) throw new GameError('NO_WEAPON', 'В этой руке ничего нет');
    const a = this.attacksOf(h.item).find(x => x.slot === Number(attackSlot));
    if (!a) throw new GameError('BAD_ATTACK', 'У оружия нет выбранного варианта атаки');
    const healing = this.isHealing(h.item);
    const t = healing ? this.player(cb) : this._target(cb, targetId ?? cb.targetId);
    const ammo = a.ammo || 0;
    if (!healing && hand === 'main' && this.inv.clipMax(h.item) && s.clip < ammo) throw new GameError('NO_AMMO', 'Недостаточно боеприпасов');
    if (healing && s.drinks <= 0) throw new GameError('NO_ITEM', 'Бутылка пуста');
    const ap = this.F.quiet('actionCost', a.ap, this._bonus(char, 'b_attack_od'));
    if (!healing) cb.targetId = t.id;
    return this._push(cb, char, { type: 'attack', hand, attackSlot: a.slot, attackType: a.attackType, itemId: h.item.id, targetId: t.id, ap, ammo, healing,
      label: `${a.title}${healing ? '' : ' → ' + t.name}` });
  }

  // Взять вещь в руку (ba=11): из рюкзака; цена — EQUIP_AP (30) с бонусом b_attack_od.
  equip(cb, char, { itemId }) {
    this._requirePlanning(cb);
    const it = CATALOG[itemId];
    if (!it || !R.handSlots.includes(it.slot) || !it.attacks.length || !char.bag[itemId]) throw new GameError('CANT_EQUIP', 'Этот предмет нельзя взять в руки в бою');
    const ap = this.F.quiet('actionCost', R.equipAp, this._bonus(char, 'b_attack_od'));
    return this._push(cb, char, { type: 'equip', itemId: it.id, ap, label: `Взять: ${it.name}` });
  }
  remove(cb, char, { hand = 'main' }) {
    this._requirePlanning(cb);
    return this._push(cb, char, { type: 'remove', hand, ap: R.removeAp, label: hand === 'left' ? 'Убрать из левой руки' : 'Убрать оружие' });
  }
  reload(cb, char) {
    this._requirePlanning(cb);
    const s = this.planState(cb, char), w = CATALOG[s.main] || CATALOG[FIST_ID], max = this.inv.clipMax(w);
    if (!max) throw new GameError('NO_CLIP', 'Это оружие не заряжается');
    if (s.clip >= max) throw new GameError('CLIP_FULL', 'Уже заряжено');
    if (s.ammo <= 0) throw new GameError('NO_AMMO', 'Подходящих патронов нет');
    const ap = this.F.quiet('actionCost', R.equipAp, this._bonus(char, 'b_attack_od'));
    return this._push(cb, char, { type: 'reload', ap, label: 'Зарядить' });
  }
  unload(cb, char) {
    this._requirePlanning(cb);
    if (this.planState(cb, char).clip < 1) throw new GameError('EMPTY', 'Оружие не заряжено');
    const ap = this.F.quiet('actionCost', R.equipAp, this._bonus(char, 'b_attack_od'));
    return this._push(cb, char, { type: 'unload', ap, label: 'Разрядить' });
  }
  // «Бухнуть»: бутылка в левой руке, атака на себя. Если бутылки в руке нет — сначала взять (30 ОД).
  useMedkit(cb, char) {
    this._requirePlanning(cb);
    const s = this.planState(cb, char);
    if (!(s.left && CATALOG[s.left]?.kind === 'drink')) {
      const d = this.inv.drinks(char)[0];
      if (!d) throw new GameError('NO_MEDKIT', 'Нечего выпить');
      this.equip(cb, char, { itemId: d.item.id });
    }
    return this.attack(cb, char, { hand: 'left', attackSlot: 1 });
  }
  wait(cb, char) {
    this._requirePlanning(cb);
    return this._push(cb, char, { type: 'wait', ap: R.waitAp, label: 'Ждать' });
  }
  // Перк (ba=200): 10 ОД; только изученный, активный, без перезарядки и при выполненных условиях.
  perk(cb, char, { perkId }) {
    this._requirePlanning(cb);
    const denial = this.perkDenial(cb, char, Number(perkId));
    if (denial) throw new GameError('PERK_DENIED', denial);
    return this._push(cb, char, { type: 'perk', perkId: Number(perkId), ap: R.perkAp, label: `Умение: ${PERKS[perkId]?.name || perkId}` });
  }
  cancelLast(cb) {
    if (cb.result) throw new GameError('COMBAT_OVER', 'Бой окончен');
    if (cb.phase !== 'player') throw new GameError('TURN_DONE', 'Ход сделан, ждите');
    if (!cb.plan.length) throw new GameError('NOTHING_TO_CANCEL', 'Нечего отменять');
    const a = cb.plan.pop();
    return { events: [{ type: 'cancelled', action: a }] };
  }
  selectTarget(cb, char, { targetId }) { cb.targetId = this._target(cb, targetId).id; return { events: [] }; }
  randomTarget(cb) {
    const list = this.alive(cb);
    if (!list.length) throw new GameError('NO_TARGET', 'Нет противников');
    cb.targetId = list[Math.floor(this.F.unit() * list.length)].id;
    return { events: [] };
  }
  // «Сбежать из боя» (ba=5): только живой, с нетронутым запасом ОД; выход через 3 раунда (ESCAPE_TURN_COUNT).
  flee(cb, char) {
    this._requirePlanning(cb);
    if (cb.plan.length) throw new GameError('AP_ALREADY_USED', 'Сбежать можно, только пока не потрачены ОД');
    const p = this.player(cb);
    p.escapeRounds = R.escapeRounds;
    return this.endTurn(cb, char, [{ type: 'escapeStarted', rounds: R.escapeRounds }]);
  }
  _target(cb, id) {
    const t = this.unit(cb, id);
    if (!t || t.kind !== 'monster' || t.dead || t.escaped) throw new GameError('NO_TARGET', 'Эта цель недоступна');
    return t;
  }

  // ---------- перки ----------
  perkDenial(cb, char, perkId) {
    const perk = PERKS[perkId];
    if (!perk || !(char.perks || []).includes(perkId)) return 'Это умение нельзя применить в бою.';
    if (!perk.active) return 'Это умение действует постоянно.';
    const st = char.perkState?.[perkId];
    if (st?.reuse && st.reuse > cb.round) return 'Умение ещё не готово к повторному использованию.';
    return this.perkConditions(cb, char, perk) ? null : 'Условия применения умения не выполнены.';
  }
  // Условия перка (battle.pm:363-420): броня, % здоровья, навыки/статы, вещь нужного слота и навыка.
  perkConditions(cb, char, perk) {
    const p = this.player(cb), bonus = this.chars.bonuses(char);
    if (p.armorBase < perk.armorNeed) return false;
    if (p.hp / Math.max(1, p.maxHp) < perk.healthNeed / 100) return false;
    for (const [k, v] of Object.entries(perk.need?.skills || {})) if (v > (p.skills[k] || 0) + (bonus['b_skill' + k] || 0)) return false;
    for (const [k, v] of Object.entries(perk.need?.stats || {})) if (v > (p.stats[k] || 0)) return false;
    if (perk.slotNeed === 0) return true;
    const eq = this.inv.equipped(char);
    if (perk.slotNeed === 111) return eq.some(({ slot, item }) => [310, 301, 300, 333].includes(slot) && item.skill === perk.skillNeed);
    return eq.some(({ slot, item }) => slot === perk.slotNeed && item.skill === perk.skillNeed);
  }
  _expirePerks(cb, char) {
    for (const [pid, st] of Object.entries(char.perkState || {})) {
      if (st.active && st.use + (PERKS[pid]?.rounds || 0) <= cb.round) st.active = false;
    }
  }

  // ---------- выполнение раунда ----------
  // «Закончить ход» (ba=2). Разрешено и после конца таймера: так сервер закрывает просроченный раунд.
  endTurn(cb, char, pre = []) {
    if (cb.result) throw new GameError('COMBAT_OVER', 'Бой окончен');
    if (cb.phase !== 'player') throw new GameError('TURN_DONE', 'Ход сделан, ждите');
    cb.phase = 'resolve';
    const events = [...pre, { type: 'turnEnd', round: cb.round, planned: cb.plan.length }];
    this._resolve(cb, char, events);
    if (!cb.result) {
      events.push({ type: 'roundSummary', round: cb.round, ...cb.stats });
      this._startRound(cb, char, events);
    }
    return { events };
  }

  _resolve(cb, char, events) {
    const p = this.player(cb);
    // начало раунда: погибшие получают 3 раунда «выбегания», убегающие отсчитывают (battle.pm:168-210)
    for (const u of cb.units) {
      if (u.escaped) continue;
      if (u.hp <= 0 && u.escapeRounds === null) u.escapeRounds = R.escapeRounds;
      if (u.escapeRounds !== null) u.escapeRounds = Math.max(0, u.escapeRounds - 1);
    }
    const queue = cb.plan.map(a => ({ ...a, actorId: 'player', maxAp: p.roundAp }));
    cb.plan = [];
    queue.push(...this._mobPlans(cb, events));
    // цена ±10% и место на шкале действий (battle.pm:186-196)
    const spent = {};
    for (const a of queue) {
      const before = spent[a.actorId] || 0;
      a.cost = a.ap * (0.9 + this.F.unit() * 0.2);
      spent[a.actorId] = before + a.cost;
      a.bSpeed = before / Math.max(10, a.maxAp);
      a.aSpeed = spent[a.actorId] / Math.max(10, a.maxAp);
    }
    queue.sort((l, r) => l.aSpeed - r.aSpeed);
    for (const a of queue) {
      const actor = this.unit(cb, a.actorId);
      if (!actor || actor.hp <= 0 || actor.escaped) continue;
      const meta = { ap: a.ap, cost: r3(a.cost), speed: [r3(a.bSpeed), r3(a.aSpeed)] };
      switch (a.type) {
        case 'move': this._execMove(cb, actor, a, events, meta); break;
        case 'attack': this._execAttack(cb, char, actor, a, events, meta); break;
        case 'equip': this._execEquip(cb, char, a, events, meta); break;
        case 'remove': this._execRemove(cb, char, a, events, meta); break;
        case 'reload': this._execReload(cb, char, a, events, meta); break;
        case 'unload': { const n = this.inv.unload(char); events.push({ type: 'unload', amount: n, ...meta }); break; }
        case 'perk': this._execPerk(cb, char, a, events, meta); break;
        case 'wait': events.push({ type: 'wait', unitId: actor.id, ...meta }); break;
      }
    }
    // конец раунда (battle.pm:1718-1774)
    for (const u of cb.units) {
      if (u.hp <= 0 || u.escaped) continue;
      const con = u.stats[3] + (u.bonus.b_stat3 || 0);
      const before = { hp: u.hp, drunk: u.drunk, stun: u.stun, bleed: u.bleed, blind: u.blind };
      if (u.hp < u.maxHp) {
        u.hp = Math.max(1, u.hp - u.bleed);
        if (u.kind === 'monster' && (u.smart & 1024)) u.hp = Math.min(u.maxHp, u.hp + Math.trunc(con));
        else if (u.kind === 'player') u.hp = Math.min(u.maxHp, u.hp + (u.bonus.b_heal_round || 0));
      }
      for (const e of ['drunk', 'stun', 'bleed', 'blind']) if (u[e] > 0) u[e] = Math.max(0, u[e] - Math.max(5, Math.trunc(u[e] * Math.max(0.1, con / 200))));
      if (u.kind === 'player') u.lazyRounds++;
      if (before.hp !== u.hp || ['drunk', 'stun', 'bleed', 'blind'].some(e => before[e] !== u[e])) {
        events.push({ type: 'roundEffects', unitId: u.id, hp: u.hp, hpChange: u.hp - before.hp, effects: { drunk: u.drunk, stun: u.stun, bleed: u.bleed, blind: u.blind } });
      }
    }
    this._armorWear(cb, char, p, events);
    this._syncPlayer(cb, char);
    // итоги
    if (!this.alive(cb).length) return this._finish(cb, char, 'win', events);
    if (p.hp <= 0) return this._finish(cb, char, 'lose', events);              // погибший может сразу выйти (ba=3)
    if (p.escapeRounds !== null && p.escapeRounds <= 0) return this._finish(cb, char, 'fled', events);
  }

  // ИИ мобов (CombatService::queueMobActions): ближайший живой игрок; до 3 шагов подхода, пока хватает ОД;
  // затем атаки первым вариантом оружия, пока «дистанция − дальность − шаги < 3», не больше 10, пока есть ОД.
  _mobPlans(cb, events) {
    const out = [];
    const players = cb.units.filter(u => u.kind === 'player' && u.hp > 0 && !u.escaped);
    for (const m of this.alive(cb)) {
      if (m.escapeRounds !== null) continue;
      m.roundAp = this._roundAp(m);
      if (!players.length) { m.escapeRounds = 1; continue; }
      const target = players.slice().sort((a, b) => this.dist(m, a) - this.dist(m, b))[0];
      const weapon = CATALOG[m.weaponId], atk = ATTACKS[weapon?.attacks[0]];
      if (!weapon || !atk) continue;
      const apCost = this.F.quiet('actionCost', atk.ap);
      const d = this.dist(m, target), reach = Math.max(1, weapon.range);
      let spent = 0, steps = Math.min(3, Math.max(0, Math.ceil(d - reach))), planned = 0;
      while (steps > 0 && m.roundAp > R.moveAp && spent + R.moveAp <= m.roundAp) {
        out.push({ actorId: m.id, type: 'move', mode: 'approach', targetId: target.id, ap: R.moveAp, maxAp: m.roundAp, label: 'Подойти' });
        spent += R.moveAp; steps--; planned++;
      }
      if (!(m.smart & 512)) {
        let n = 0;
        while (d - reach - planned < 3 && n < 10 && spent + apCost <= m.roundAp) {
          out.push({ actorId: m.id, type: 'attack', hand: 'mob', itemId: weapon.id, attackType: atk.attackType, attackSlot: 1, targetId: target.id, ap: apCost, maxAp: m.roundAp, ammo: atk.ammo, label: atk.title });
          spent += apCost; n++;
        }
      }
    }
    return out;
  }

  _moveTarget(cb, from, a, speed) {
    let dx, dy;
    const t = a.targetId ? this.unit(cb, a.targetId) : null;
    if ((a.mode === 'approach' || a.mode === 'retreat') && t) {
      dx = t.x - from.x; dy = t.y - from.y;
      if (a.mode === 'retreat') {
        if (dx < 0.01 && dx > -0.01) dx = 0.01 * (a.sx ?? 1);
        if (dy < 0.01 && dy > -0.01) dy = 0.01 * (a.sy ?? 1);
      }
    } else { const ang = (a.angle || 0) * 3.1415 / 180; dx = Math.cos(ang); dy = Math.sin(ang); }
    const d = Math.sqrt(dx * dx + dy * dy), k = d > 0.01 ? speed / d : 0, sign = a.mode === 'retreat' ? -1 : 1;
    return { x: Math.min(W, Math.max(0, from.x + sign * k * dx)), y: Math.min(H, Math.max(0, from.y + sign * k * dy)) };
  }

  // ---- не из оригинала: бойцы не встают в одну точку (BALANCE.combat.minSeparation, 0 — как в оригинале) ----
  get _minSep() { return this.b.combat?.minSeparation || 0; }
  _nearestGap(cb, id, x, y) {
    let m = Infinity;
    for (const o of cb.units) if (o.id !== id && o.hp > 0 && !o.dead && !o.escaped) m = Math.min(m, Math.hypot(o.x - x, o.y - y));
    return m;
  }
  // Шаг from → to укорачивается до последней точки, где до всех живых бойцов не меньше minSep.
  // Если стоять ближе уже приходится — разрешён только шаг, который увеличивает зазор. Случайности не тратятся.
  // Шаг с учётом зазора: цель обхода — тварь (подход) или сама точка шага (свободный шаг); отход не обходит.
  _stepFrom(cb, id, from, a, speed) {
    const to = this._moveTarget(cb, from, a, speed);
    const goal = a.mode === 'approach' ? this.unit(cb, a.targetId) : a.mode === 'retreat' ? null : to;
    return this._separate(cb, id, from, to, goal);
  }
  _checkStep(cb, char, a) {
    const s = this.planState(cb, char), n = this._stepFrom(cb, 'player', s, a, 1);
    if (this._minSep && Math.hypot(n.x - s.x, n.y - s.y) < 0.05) throw new GameError('BLOCKED', 'Туда не пройти: место занято');
  }
  _separate(cb, id, from, to, goal = null) {
    const sep = this._minSep;
    if (!sep || this._nearestGap(cb, id, to.x, to.y) >= sep) return to;
    // Путь занят другим бойцом — обход: тот же шаг под углом ±30…90°, ближе всего к цели (без случайностей).
    if (goal) {
      const len = Math.hypot(to.x - from.x, to.y - from.y), base = Math.atan2(to.y - from.y, to.x - from.x);
      let best = null;
      for (const d of [30, -30, 60, -60, 90, -90]) {
        const a = base + d * Math.PI / 180;
        const x = Math.min(W, Math.max(0, from.x + Math.cos(a) * len)), y = Math.min(H, Math.max(0, from.y + Math.sin(a) * len));
        if (this._nearestGap(cb, id, x, y) < sep) continue;
        const g = Math.hypot(goal.x - x, goal.y - y);
        if (g < Math.hypot(goal.x - from.x, goal.y - from.y) - 0.05 && (!best || g < best.g)) best = { x, y, g };
      }
      if (best) return { x: best.x, y: best.y };
    }
    for (let k = 19; k >= 1; k--) {
      const t = k / 20, x = from.x + (to.x - from.x) * t, y = from.y + (to.y - from.y) * t;
      if (this._nearestGap(cb, id, x, y) >= sep) return { x, y };
    }
    return this._nearestGap(cb, id, to.x, to.y) > this._nearestGap(cb, id, from.x, from.y) + 1e-6 ? to : { x: from.x, y: from.y };
  }
  // Появление в бою: если точка занята, тварь сдвигается по кругу (без случайностей).
  _spread(cb, u) {
    const sep = this._minSep;
    if (!sep || this._nearestGap(cb, u.id, u.x, u.y) >= sep) return;
    const x0 = u.x, y0 = u.y;
    for (let ring = 1; ring <= 6; ring++) for (let k = 0; k < 12; k++) {
      const a = k * Math.PI / 6, x = Math.min(W, Math.max(0, x0 + Math.cos(a) * sep * ring)), y = Math.min(H, Math.max(0, y0 + Math.sin(a) * sep * ring));
      if (this._nearestGap(cb, u.id, x, y) >= sep) { u.x = x; u.y = y; return; }
    }
  }

  _execMove(cb, u, a, events, meta) {
    if (a.mode === 'retreat') { a.sx = this.F.unit() < 0.5 ? -1 : 1; a.sy = this.F.unit() < 0.5 ? -1 : 1; }
    const speed = u.kind === 'monster' && this.F.unit() > R.mobDoubleStepChance ? 2 : 1;   // моб иногда делает двойной шаг
    const from = { x: u.x, y: u.y }, to = this._stepFrom(cb, u.id, from, a, speed);
    u.x = to.x; u.y = to.y; u.lazyRounds = 0;
    events.push({ type: 'move', unitId: u.id, mode: a.mode, from: { x: r3(from.x), y: r3(from.y) }, to: { x: r3(u.x), y: r3(u.y) }, speed, ...meta });
  }

  // Атака (CombatService::resolveAttack / battle.pm:440-1110).
  _execAttack(cb, char, actor, a, events, meta) {
    const F = this.F, isPlayer = actor.kind === 'player';
    const target = this.unit(cb, a.targetId);
    if (!target || target.hp <= 0 || target.escaped) return this._fail(events, actor.id, a.label, 'Цель уже недоступна', meta);
    // оружие и патроны перепроверяются на момент выполнения
    let weapon;
    if (isPlayer) {
      const h = this.hands(char).find(x => x.hand === a.hand);
      if (!h || h.item.id !== a.itemId) return this._fail(events, actor.id, a.label, 'Оружие сменилось', meta);
      weapon = h.item;
      if (this.isHealing(weapon) && !(char.bag[weapon.id] > 0)) return this._fail(events, actor.id, a.label, 'Бутылка пуста', meta);
      if (a.hand === 'main' && this.inv.clipMax(weapon) && char.clip < (a.ammo || 0)) return this._fail(events, actor.id, a.label, 'Нет патронов', meta);
    } else weapon = CATALOG[a.itemId];
    const atk = ATTACKS[a.attackType];
    const skillId = weapon.skill, B = (k) => actor.bonus[k] || 0, TB = (k) => target.bonus[k] || 0;
    const skill = actor.skills[skillId] ?? 5, skillBonus = B('b_skill' + skillId);
    let weaponRange = weapon.range;
    if (![1, 14, 15, 16].includes(skillId) && !(skillId === 13 && weaponRange <= 2)) weaponRange += B('b_weapon_range');
    const distance = this.dist(actor, target);
    // аргументы каждой формулы сохраняются в событии — по ним сверщик (core/combatVerifier.js) пересчитывает удар
    const args = {};
    const C = (fn, ...x) => { args[fn] = x; return F.calc(fn, ...x); };
    const range = C('rangeCoefficient', skillId, distance, weaponRange);
    let acc = C('accuracy', skill, actor.stats[2] + B('b_stat2'), actor.effLevel, skillBonus, B('b_weapon_acc'), atk.acc, actor.drunk, actor.blind);
    const newbie = !isPlayer && target.kind === 'player' && target.battleCount < 10 && actor.level < 10;
    if (newbie) acc = C('accuracyFromRaw', 100 * target.hp / Math.max(1, target.maxHp));
    const eva = C('evasion', (target.skills[8] ?? 5) + TB('b_skill8'), target.stats[2] + TB('b_stat2'), target.stats[4] + TB('b_stat4'), target.effLevel,
      TB('b_weapon_evan'), target.lazyRounds, cb.round, target.drunk, target.blind);
    const hitP = C('hitProbability', range, acc.accuracy, acc.overflow, eva);
    const critP = C('criticalProbability', actor.stats[4] + B('b_stat4'), B('b_weapon_crit'), atk.crit);
    const ammoItem = isPlayer && a.hand === 'main' && char.clipAmmo ? CATALOG[char.clipAmmo] : null;
    const ammoDam = ammoItem?.dam || 0, healingItem = skillId === 6, healingAmmo = ammoItem?.skill === 6;
    let max = healingItem ? C('maximumHealing', weapon.dam, B('b_weapon_heal'), actor.drunk)
      : C('maximumDamage', weapon.dam, B('b_m_weapon_dam'), B('b_weapon_dam'), ammoDam, atk.dam);
    let min = C('minimumDamage', skillId, skill, skillBonus, actor.stats[1] + B('b_stat1'), max, !isPlayer);
    min = C('minimumAfterBlind', min, actor.blind, skillId);
    const pressure = C('mobPressureDamage', min, max, !isPlayer, target.lazyRounds, cb.round);
    min = pressure.minimum; max = pressure.maximum;
    const armor = this._armorAgainst(cb, char, target, actor);
    const calc = {
      distance: r3(distance), weaponRange, range: r3(range), accuracy: r3(acc.accuracy), overflow: r3(acc.overflow), newbieShield: newbie,
      evasion: r3(eva), hitP: r3(hitP), critP: r3(critP), min: r3(min), max: r3(max), ammoDam, armor: { percent: r3(armor.percent), flat: r3(armor.flat) },
      bonuses: Object.fromEntries(['b_skill' + skillId, 'b_weapon_acc', 'b_weapon_crit', 'b_m_weapon_dam', 'b_weapon_dam'].filter(k => B(k)).map(k => [k, B(k)])),
      targetBonuses: Object.fromEntries(['b_skill8', 'b_weapon_evan', 'b_armor', 'b_skill7'].filter(k => TB(k)).map(k => [k, TB(k)])),
      skillId, skill: r3(skill), shots: [], args,
      exact: { range, accuracy: acc.accuracy, overflow: acc.overflow, evasion: eva, hitP, critP, min, max, armor: { ...armor } },
      mobMod: target.kind === 'monster' ? F.quiet('mobDamageModifier', target.smart, skillId) : 1, toMob: target.kind === 'monster', healingAmmo
    };
    const shots = Math.max(atk.ammo || 0, 1);
    let total = 0, absorbed = 0, crit = false, hits = 0;
    const hpBefore = target.hp;
    if ((atk.blast || 0) > 0) {
      const r = this._blast(cb, char, actor, target, atk, weaponRange, distance, range, acc.accuracy, critP, min, max, skillId, healingAmmo, events);
      total = r.damage; absorbed = r.absorbed; crit = r.crit; hits = total ? 1 : 0; calc.blast = r.trace;
    } else {
      for (let k = 0; k < shots; k++) {
        if (healingItem) {
          const roll = F.unit(), heal = roll * (max - min) + min;
          total -= heal; hits++;
          calc.shots.push({ healing: true, roll: r3(roll), raw: r3(-heal) });
          continue;
        }
        const hitRoll = F.unit(), critRoll = F.unit();
        const hit = hitP - hitRoll >= 0, isCrit = critP - critRoll > 0;
        if (!hit) {
          calc.shots.push({ hit: false, hitRoll: r3(hitRoll), x: { hitRoll } });
          if (target.kind === 'player') this._gain(cb, target, 8, F.calc('evasionSkillGain', range, actor.level, target.level, target.stats[4] + TB('b_stat4'), target.skills[8], F.pyramid(target.skills, 8, target.level, TB('b_exp_speed'))), events);
          continue;
        }
        const roll = F.unit();
        let raw = roll * (max - min) + min;
        if (target.kind === 'monster') raw *= calc.mobMod;
        const m = F.calc('mitigate', raw, armor.percent, armor.flat, isCrit, target.kind === 'monster');
        total += healingAmmo ? -m.damage : m.damage;
        if (!healingAmmo) absorbed += m.armor_absorbed;
        calc.shots.push({ hit: true, hitRoll: r3(hitRoll), crit: isCrit, critRoll: r3(critRoll), roll: r3(roll), raw: r3(raw), damage: r3(m.damage), absorbed: r3(m.armor_absorbed), x: { hitRoll, critRoll, roll, damage: m.damage } });
        crit = crit || isCrit; hits++;
      }
      let dmg = Math.trunc(total);
      if (dmg < 0 && target.hp - dmg > target.maxHp) dmg = target.hp - target.maxHp;
      const app = F.quiet('applyToHitPoints', target.hp, target.maxHp, dmg);
      target.hp = app.hp_after;
      if (dmg > 0) target.armorDamage += Math.max(R.minArmorDamagePerStrike, dmg / R.damagePerArmorBreak);
      total = dmg;
      this._effects(target, skillId, atk, dmg);
    }
    // бутылка: опьянение; больше 450 — смерть (battle.pm:1216)
    if (healingItem && target.kind === 'player') {
      target.drunk = Math.trunc(Math.min(500, target.drunk + F.calc('consumableDrunkAdd', weapon.dam, target.maxHp, (target.skills[6] ?? 5) + TB('b_skill6'))));
      if (target.drunk > R.drunkDeath) target.hp = 0;
    }
    actor.lazyRounds = 0;
    if (isPlayer && (total > 0 || (skillId === 6 && total < 0))) {
      this._gain(cb, actor, skillId, F.calc('skillGain', total, target.level, actor.level, actor.stats[4] + B('b_stat4'), actor.skills[skillId] ?? 5,
        F.pyramid(actor.skills, skillId, actor.level, B('b_exp_speed')), skillId, target.smart || 0), events);
    }
    if (target.kind === 'player' && absorbed > 0) {
      this._gain(cb, target, 7, F.calc('armorSkillGain', absorbed, actor.level, target.level, target.stats[4] + TB('b_stat4'), target.skills[7], F.pyramid(target.skills, 7, target.level, TB('b_exp_speed'))), events);
    }
    if (isPlayer) this._weaponUse(cb, char, weapon, atk, total, a.hand, events);
    if (total > 0) { if (target.kind === 'player') cb.stats.taken += total; else cb.stats.dealt += total; }
    if (total < 0 && target.kind === 'player') cb.stats.healed += -total;
    const ev = { type: healingItem ? 'heal' : 'attack', attackerId: actor.id, targetId: target.id, attack: atk.title, attackType: atk.attackType, item: weapon.name,
      hit: hits > 0, hits, shots, crit, damage: healingItem ? 0 : Math.max(0, total), amount: healingItem ? -total : undefined,
      hpBefore, targetHp: target.hp, chance: r3(hitP), effects: { drunk: target.drunk, stun: target.stun, bleed: target.bleed, blind: target.blind }, calc, ...meta };
    if (!isPlayer && target.kind === 'player') ev.unitId = target.id;
    events.push(ev);
    if (target.kind === 'monster' && target.hp <= 0) this._kill(cb, char, target, events, actor.kind === 'player' ? atk.attackType : 0);
    if (target.kind === 'player' && target.hp <= 0) events.push({ type: 'death', unitId: 'player' });
  }

  _armorAgainst(cb, char, target, attacker) {
    const weaponLevel = attacker.kind === 'player' ? attacker.weaponLevel : attacker.level;
    if (target.kind === 'monster') return this.F.calc('mobArmor', target.armor, target.armorFlat, target.level, weaponLevel);
    return this.F.calc('playerArmor', target.armorBase, target.effLevel, (target.skills[7] ?? 5) + (target.bonus.b_skill7 || 0), target.bonus.b_armor || 0,
      target.armorLevel, weaponLevel, target.escapeRounds !== null, target.lazyRounds, cb.round);
  }

  _effects(u, skillId, atk, damage) {
    const F = this.F;
    const r = F.calc('effects', damage, skillId, { drunk_eff: atk.drunk, stun_eff: atk.stun, bleed_eff: atk.bleed, blind_eff: atk.blind },
      { drunk: u.drunk, stun: u.stun, bleed: u.bleed, blind: u.blind, skill6: (u.skills[6] ?? 5) + (u.bonus.b_skill6 || 0) },
      u.stats[3] + (u.bonus.b_stat3 || 0), u.stats[2] + (u.bonus.b_stat2 || 0), u.stats[4] + (u.bonus.b_stat4 || 0), u.maxHp, () => F.unit());
    Object.assign(u, r);
    if (u.drunk > R.drunkDeath) u.hp = 0;
  }

  // Взрыв (CombatService::resolveBlast): s_around 1 — вокруг себя, 2 — не задевает себя, 4 — особый урон.
  _blast(cb, char, actor, target, atk, weaponRange, tDist, range, accuracy, critP, min, max, skillId, healingAmmo, events) {
    const F = this.F, flags = atk.around || 0, radius = atk.blast, out = { damage: 0, absorbed: 0, crit: false, trace: [] };
    const shots = Math.max(atk.ammo || 0, 1);
    for (let k = 0; k < shots; k++) {
      let ix, iy;
      if ((flags & 1) === 0) {
        if (weaponRange < tDist && range < F.unit()) { out.trace.push({ shot: k + 1, miss: 'далеко' }); continue; }
        const scale = Math.max(0.000001, range * accuracy / 50), disp = Math.min(2, tDist / scale);
        ix = target.x + (F.unit() - 0.5) * disp; iy = target.y + (F.unit() - 0.5) * disp;
      } else { ix = actor.x; iy = actor.y; }
      for (const v of cb.units) {
        if (((flags & 2) > 0 && v === actor) || v.hp <= 0 || v.escaped) continue;
        const d = F.quiet('distance', v.x, v.y, ix, iy);
        if (d >= radius) continue;
        const arm = v.kind === 'monster' ? Math.min(90, v.armor ** 0.91) : Math.min(90, (v.armorBase + (v.bonus.b_armor || 0)) ** 0.85);
        const ev = Math.min(0.85, ((v.skills[8] ?? 5) + v.stats[2] + v.level + (v.bonus.b_level || 0) + v.stats[4] + (v.bonus.b_weapon_evan || 0)) / 550);
        let dmg;
        if ((flags & 4) > 0) { if (ev > F.unit()) continue; dmg = (F.unit() * (max - min) + min) * d / (radius + 0.01); }
        else dmg = (F.unit() * (max - min) + min) * (radius - d) / (radius + 0.01) * (1 - F.unit() * ev);
        if (v.kind === 'monster') dmg *= F.quiet('mobDamageModifier', v.smart, skillId);
        if (dmg < 5) continue;
        const before = dmg, isCrit = critP / 2 - F.unit() > 0;
        dmg *= isCrit ? 1 - arm / 300 : 1 - arm / 100;
        if (dmg < 1) continue;
        dmg = Math.trunc(dmg);
        if (healingAmmo) dmg = -dmg;
        if (dmg < 0 && v.hp - dmg > v.maxHp) dmg = v.hp - v.maxHp;
        v.hp = Math.min(v.maxHp, Math.max(0, v.hp - dmg));
        if (dmg > 0) v.armorDamage += Math.max(R.minArmorDamagePerStrike, dmg / R.damagePerArmorBreak);
        this._effects(v, skillId, atk, dmg);
        out.trace.push({ shot: k + 1, unitId: v.id, distance: r3(d), damage: dmg, crit: isCrit });
        if (v === target) { out.damage += dmg; if (!healingAmmo) out.absorbed += Math.min(before - dmg, 1000); out.crit = out.crit || isCrit; }
        else {
          events.push({ type: 'blast', attackerId: actor.id, targetId: v.id, damage: dmg, crit: isCrit, targetHp: v.hp });
          if (v.kind === 'monster' && v.hp <= 0) this._kill(cb, char, v, events);
        }
      }
    }
    return out;
  }

  // Расход оружия (applyWeaponUse): патроны, износ, стопка метательного/бутылок; поломка и уничтожение.
  _weaponUse(cb, char, weapon, atk, damage, hand, events) {
    const ammoCost = atk.ammo || 0;
    if (weapon.id === FIST_ID) return;
    if (hand === 'main' && this.inv.clipMax(weapon)) { char.clip = Math.max(0, char.clip - ammoCost); if (!char.clip) char.clipAmmo = null; }
    if (weapon.heap) {
      const n = Math.min(char.bag[weapon.id] || 0, Math.max(ammoCost, 1));
      if (n) this.inv.takeFromBag(char, weapon.id, n);
      return;
    }
    const cost = this.F.quiet('weaponStateCost', weapon.skill, ammoCost, damage);
    if (hand !== 'main' || !cost) return;
    char.weaponState = Math.max(0, (char.weaponState ?? weapon.durability) - cost);
    if (char.weaponState <= 0) {
      events.push({ type: 'itemBroken', itemId: weapon.id, name: weapon.name, destroyed: true });
      char.weapon = null; char.weaponState = null; this.inv.unload(char);
    } else if (this.inv.isBroken(char.weaponState, weapon.durability)) {
      events.push({ type: 'itemBroken', itemId: weapon.id, name: weapon.name, destroyed: false });
      this.inv.unload(char); this.inv.addToBag(char, weapon.id, 1, char.weaponState); char.weapon = null; char.weaponState = null;
    }
    this._syncWeapon(cb, char);
  }
  _syncWeapon(cb, char) {
    const d = this.chars.derived(char), p = this.player(cb);
    p.armorBase = d.armorBase; p.armorLevel = d.armorLevel; p.weaponLevel = d.weaponLevel; p.bonus = d.bonus;
  }

  // Износ брони раз в раунд (applyArmorWear): накопленный урон → потеря прочности каждой надетой вещи.
  _armorWear(cb, char, p, events) {
    const dmg = p.armorDamage;
    p.armorDamage = 0;
    if (dmg <= 0) return;
    let changed = false;
    for (const [slot, id] of Object.entries(char.wear)) {
      const it = CATALOG[id];
      if (!it || it.heap || [2, 6].includes(it.skill)) continue;
      const wear = this.F.calc('armorStateCost', dmg, this.F.unit());
      if (wear < 1) continue;
      const state = Math.max(0, (char.wearState[slot] ?? it.durability) - wear);
      char.wearState[slot] = state;
      events.push({ type: 'itemWear', itemId: it.id, name: it.name, wear, state, maxState: it.durability });
      if (state <= 0) { delete char.wear[slot]; delete char.wearState[slot]; changed = true; events.push({ type: 'itemBroken', itemId: it.id, name: it.name, destroyed: true }); }
      else if (it.skill !== 0 && this.inv.isBroken(state, it.durability)) {
        delete char.wear[slot]; delete char.wearState[slot]; this.inv.addToBag(char, it.id, 1, state); changed = true;
        events.push({ type: 'itemBroken', itemId: it.id, name: it.name, destroyed: false });
      }
    }
    if (changed) this._syncWeapon(cb, char);
  }

  _execEquip(cb, char, a, events, meta) {
    if (!char.bag[a.itemId]) return this._fail(events, 'player', a.label, 'Предмета уже нет', meta);
    this.inv.equipFromBag(char, a.itemId);
    this._syncWeapon(cb, char);
    events.push({ type: 'equip', itemId: a.itemId, name: CATALOG[a.itemId]?.name, ...meta });
  }
  _execRemove(cb, char, a, events, meta) {
    if (a.hand === 'left') { if (char.left && !CATALOG[char.left]?.heap) this.inv.addToBag(char, char.left, 1, char.leftState); char.left = null; }
    else this.inv._unequipMain(char);
    this._syncWeapon(cb, char);
    events.push({ type: 'remove', hand: a.hand, ...meta });
  }
  _execReload(cb, char, a, events, meta) {
    const r = this.inv.reload(char);
    if (!r.loaded) return this._fail(events, 'player', a.label, 'Подходящих патронов нет', meta);
    events.push({ type: 'reload', amount: r.loaded, unloaded: r.unloaded, ammoId: r.ammoId, ...meta });
  }
  _execPerk(cb, char, a, events, meta) {
    const perk = PERKS[a.perkId];
    if (!perk || !this.perkConditions(cb, char, perk)) return this._fail(events, 'player', a.label, 'Условия не выполнены', meta);
    char.perkState ||= {};
    char.perkState[a.perkId] = { active: true, use: cb.round, reuse: cb.round + (perk.coolDown || 0) };
    this._syncWeapon(cb, char);
    events.push({ type: 'perk', perkId: a.perkId, name: perk.name, rounds: perk.rounds, ...meta });
  }

  _fail(events, unitId, action, reason, meta = {}) { events.push({ type: 'fail', unitId, action, reason, ...meta }); }

  // Рост навыка копится в бою (pending) и сразу учитывается в формулах; в персонажа записывается в конце боя.
  _gain(cb, u, skillId, amount, events) {
    if (!(amount > 0) || u.kind !== 'player') return;
    u.pending[skillId] = (u.pending[skillId] || 0) + amount;
    u.skills[skillId] = Math.min(R.maxSkill, (u.skills[skillId] ?? 5) + amount);
    cb.loot.skills[skillId] = +((cb.loot.skills[skillId] || 0) + amount).toFixed(5);
    events.push({ type: 'skillGain', skillId, amount: +amount.toFixed(5) });
  }

  _kill(cb, char, u, events, attackType = 0) {
    if (u.dead) return;
    u.dead = true;
    const d = MONSTERS[u.type];
    char.kills++;
    const items = [];
    for (const dr of d.drops || []) {
      if (!this.F.rollDrop(dr.itemId, dr.p)) continue;
      const n = this.F.dropCount([dr.min || 1, dr.max || 1]), it = CATALOG[dr.itemId];
      // в оригинале вещь либо сразу попадала в сумку, либо терялась (CombatService::claimDrops, com_mob.pm:3147-3152)
      if (!this.inv.canFit(char, dr.itemId, n)) { items.push({ id: dr.itemId, name: it?.name || String(dr.itemId), amount: n, lost: true }); continue; }
      this.inv.addToBag(char, dr.itemId, n);
      items.push({ id: dr.itemId, name: it?.name || String(dr.itemId), amount: n });
    }
    cb.loot.items.push(...items.filter(i => !i.lost));
    if (items.some(i => i.lost)) cb.loot.lost = [...(cb.loot.lost || []), ...items.filter(i => i.lost)];
    events.push({ type: 'death', unitId: u.id, reward: { items } });
    // задания: «убить моба» (15, 27, 28) — с клеткой боя и типом атаки (для шагов с нужной атакой)
    events.push(...this.quests.onKill(char, u.type, { cell: cb.cell || null, attackType }));
    if (cb.targetId === u.id) cb.targetId = this._nearest(cb, this.player(cb))?.id || null;
  }

  // Состояние бойца из боя переносится в персонажа после каждого раунда.
  _syncPlayer(cb, char) {
    const p = this.player(cb);
    char.hp = Math.max(0, p.hp);
    for (const e of ['drunk', 'stun', 'bleed', 'blind']) char[e] = p[e];
  }

  // Конец боя: рост навыков (ночью ×2), результат.
  _finish(cb, char, result, events) {
    const p = this.player(cb);
    cb.result = result; cb.phase = 'over';
    const night = this.F.nightMultiplier(new Date(this.now()));
    const awarded = {};
    for (const [k, v] of Object.entries(p.pending)) {
      const gain = this.R.combat.combatSkills.includes(Number(k)) ? v * night : v;
      const before = char.skills[k];
      char.skills[k] = Math.min(R.maxSkill, before + gain);
      awarded[k] = +(char.skills[k] - before).toFixed(5);
    }
    const lvl = char.lvl;
    this.chars.recalc(char);
    char.hp = Math.min(char.hp, char.maxHp);
    cb.loot.skillsAwarded = awarded; cb.loot.night = night;
    if (char.lvl > lvl) events.push({ type: 'levelUp', lvl: char.lvl, factionChoice: this.chars.mustChooseFaction(char) });
    if (result === 'win') events.push({ type: 'victory', loot: structuredClone(cb.loot) });
    else if (result === 'lose') events.push({ type: 'defeat' });
    else events.push({ type: 'fled' });
  }

  // ---------- снимок для клиента ----------
  view(cb, char) {
    const p = this.player(cb), planning = cb.phase === 'player' && !cb.result && p.escapeRounds === null && p.hp > 0;
    const s = this.planState(cb, char), ap = p.roundAp || 0, left = ap - s.used;
    const t = this.unit(cb, cb.targetId);
    const reasonFor = (cost, extra) => !planning ? 'Ход сделан' : extra || (cost > left ? 'Нет ОД' : null);
    const bonus = this.chars.bonuses(char);
    const actions = [];
    for (const h of this.hands(char, { main: s.main, left: s.left })) {
      const healing = this.isHealing(h.item);
      for (const a of this.attacksOf(h.item)) {
        const cost = this.F.quiet('actionCost', a.ap, bonus.b_attack_od || 0);
        const r = reasonFor(cost, planning && (healing ? (s.drinks <= 0 ? 'Пусто' : null) : (!t || t.dead ? 'Нет цели' : h.hand === 'main' && this.inv.clipMax(h.item) && s.clip < (a.ammo || 0) ? 'Нет патронов' : null)));
        const tDist = t && !healing ? this.dist(s, t) : null;
        const rc = tDist != null ? this.F.quiet('rangeCoefficient', h.item.skill, tDist, h.item.range) : null;
        actions.push({ id: 'attack', hand: h.hand, attackSlot: a.slot, index: a.slot - 1, item: h.item.name, label: a.title, ap: cost, ammo: a.ammo, healing,
          rangeCoef: rc != null ? r3(rc) : null, far: rc === 0, enabled: !r, reason: r });
      }
    }
    const W0 = CATALOG[s.main] || CATALOG[FIST_ID], clipMax = this.inv.clipMax(W0), eqAp = this.F.quiet('actionCost', R.equipAp, bonus.b_attack_od || 0);
    if (clipMax) {
      const r = reasonFor(eqAp, planning && (s.clip >= clipMax ? 'Заряжено' : s.ammo <= 0 ? 'Нет патронов' : null));
      actions.push({ id: 'reload', label: '🔄 Зарядить', ap: eqAp, enabled: !r, reason: r });
    }
    const drink = this.inv.drinks(char)[0];
    if (drink && !(s.left && CATALOG[s.left]?.kind === 'drink')) {
      const cost = eqAp + this.F.quiet('actionCost', ATTACKS[R.drinkAttackType].ap, bonus.b_attack_od || 0);
      const r = reasonFor(cost, planning && (char.hp >= char.maxHp ? 'Здоровье полное' : null));
      actions.push({ id: 'medkit', label: `🍶 Взять и бухнуть: ${drink.item.name} ×${s.drinks}`, ap: cost, enabled: !r, reason: r });
    }
    const equipOptions = this.inv.handCandidates(char).map(({ item, n }) => ({ itemId: item.id, name: item.name, n, ap: eqAp, enabled: planning && eqAp <= left }));
    const perks = (char.perks || []).map(pid => PERKS[pid]).filter(x => x?.active).map(x => {
      const den = planning ? this.perkDenial(cb, char, x.perkId) : 'Ход сделан';
      return { perkId: x.perkId, name: x.name, ap: R.perkAp, active: !!char.perkState?.[x.perkId]?.active, enabled: !den && R.perkAp <= left, reason: den };
    });
    const anchor = cb.anchor;
    return {
      id: cb.id, round: cb.round, phase: cb.phase, result: cb.result,
      secondsLeft: this.timeLeft(cb), roundSeconds: this.R.combat.roundSecondsPve,
      field: { w: W, h: H, anchor, minSep: this._minSep }, ap: left, apUsed: s.used, maxAp: ap,
      moveCost: this.F.quiet('actionCost', R.moveAp, bonus.b_move_od || 0),
      plan: cb.plan.map(a => ({ type: a.type, label: a.label, ap: a.ap })),
      planPos: { x: r3(s.x), y: r3(s.y) },
      planRoute: s.route.map(q => ({ x: r3(q.x), y: r3(q.y) })),   // для интерфейса: путь по плану
      units: cb.units.map(u => ({
        id: u.id, kind: u.kind, type: u.type || null, name: u.name, group: u.group, lvl: u.level, color: u.color || null,
        desc: u.kind === 'monster' ? MONSTERS[u.type].desc : null, weaponName: u.kind === 'monster' ? CATALOG[u.weaponId]?.name || null : null,
        x: r3(u.x), y: r3(u.y), dead: u.hp <= 0 || !!u.dead, escaped: !!u.escaped, escapeRounds: u.escapeRounds,
        hp: u.hp, maxHp: u.maxHp, ap: u.kind === 'player' ? ap : u.roundAp ?? this._roundAp(u),
        effects: { drunk: u.drunk, stun: u.stun, bleed: u.bleed, blind: u.blind }, lazyRounds: u.lazyRounds,
        distance: u.kind === 'monster' && u.hp > 0 ? r3(this.dist(s, u)) : null,
        canApproach: planning && u.kind === 'monster' && u.hp > 0 && left >= this.F.quiet('actionCost', R.moveAp, bonus.b_move_od || 0),
        canRetreat: planning && u.kind === 'monster' && u.hp > 0 && left >= this.F.quiet('actionCost', R.moveAp, bonus.b_move_od || 0)
      })),
      targetId: cb.targetId, actions, equipOptions, perks,
      turn: {
        wait: { ap: R.waitAp, enabled: planning && left >= R.waitAp },
        cancel: { enabled: cb.phase === 'player' && !cb.result && cb.plan.length > 0 },
        endTurn: { enabled: cb.phase === 'player' && !cb.result },
        flee: { enabled: planning && cb.plan.length === 0, reason: p.escapeRounds !== null ? `Убегаете: ещё ${p.escapeRounds} р.` : cb.plan.length ? 'Только пока не потрачены ОД' : null }
      },
      escapeRounds: p.escapeRounds,
      weapon: { id: W0.id, name: W0.name, range: W0.range, clip: s.clip, clipMax, ammo: s.ammo, state: char.weaponState, maxState: W0.durability },
      left: s.left ? { id: s.left, name: CATALOG[s.left]?.name, n: char.bag[s.left] || 0 } : null,
      stats: { ...cb.stats },
      loot: cb.result ? structuredClone(cb.loot) : null
    };
  }

  // Мировые координаты точки поля (для графики и возврата бойцов на карту).
  worldPos(cb, x, y) { const a = cb.anchor; return { x: a.x + (x - W / 2) * a.scale, z: a.z + (y - H / 2) * a.scale }; }
}
