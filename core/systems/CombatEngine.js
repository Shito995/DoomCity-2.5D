import { BALANCE } from '../../data/balance.js';
import { MONSTERS } from '../../data/monsters.js';
import { CATALOG } from '../../data/registry.js';

const MEDKIT_ID = 2000300; // «Стимулятор» — аптечка
import { GameError } from '../errors.js';

// CombatEngine — пошаговый бой по правилам оригинала «Города без надежд»
// (восстановлено по шаблонам battle/*.tmpl и черновикам формул из GamePHP).
//
// Раунд состоит из двух фаз:
//   1) ПЛАНИРОВАНИЕ. Игрок набирает действия, каждое стоит ОД: шаг, подойти/отойти к цели [+]/[−],
//      удар/выстрел, перезарядка, аптечка, ожидание. Можно «Отменить последнее» (ba=1).
//      Пока ничего не выполняется — растёт только «Затрачено ОД: X / Y».
//   2) ВЫПОЛНЕНИЕ. «Закончить ход» (ba=2) или конец таймера: запланированные действия игрока
//      выполняются по очереди вперемешку с действиями тварей. На момент выполнения заново
//      проверяются дальность, патроны и проходимость: если цель отошла — «Слишком далеко»,
//      ОД всё равно потрачены (как в оригинале).
//
// Порядок чередования (игрок, затем каждая тварь по одному действию) — допущение:
// точный порядок оригинального сервера неизвестен. Меняется в одном месте — _resolve().
//
// Модуль не знает о графике: только клетки (i, j), ОД и числа. Результат — список событий.

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export const cheb = (a, b) => Math.max(Math.abs(a.i - b.i), Math.abs(a.j - b.j));
let seq = 0;

export class CombatEngine {
  constructor({ formulas, characters, inventory, quests, balance = BALANCE, now = () => Date.now() }) {
    Object.assign(this, { F: formulas, chars: characters, inv: inventory, quests, b: balance, now });
  }

  // ---------- создание боя ----------
  // monsters: [{ id, type, hp, x, z }] — первый в списке напал первым. Координаты мировые.
  create({ char, playerPos, monsters, isBlocked }) {
    if (!monsters.length) throw new GameError('NO_MONSTERS', 'Нет противников');
    const C = this.b.combat, n = C.gridSize, cell = C.cellSize, first = monsters[0];
    const cx = (playerPos.x + first.x) / 2, cz = (playerPos.z + first.z) / 2;
    const cb = {
      id: 'combat' + (++seq), n, cell,
      ox: cx - (n - 1) / 2 * cell, oz: cz - (n - 1) / 2 * cell,
      blocked: [], units: [], round: 0, phase: 'player', plan: [], targetId: null,
      stats: { dealt: 0, taken: 0, healed: 0 }, loot: { xp: 0, money: 0, items: [] },
      result: null, roundEndsAt: 0
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const p = this.cellPos(cb, i, j);
      cb.blocked[i * n + j] = !!isBlocked(p.x, p.z, 0.45);
    }
    const player = { id: 'player', kind: 'player', name: 'Вы', group: 1, i: 0, j: 0, dead: false };
    cb.units.push(player);
    this._place(cb, player, playerPos);
    for (const m of monsters) {
      const d = MONSTERS[m.type];
      const u = { id: m.id, kind: 'monster', type: m.type, name: d.name, lvl: d.lvl, group: 2, hp: m.hp, maxHp: d.hp, dead: false, i: 0, j: 0 };
      cb.units.push(u);
      this._place(cb, u, m);
    }
    cb.targetId = this._nearest(cb)?.id || null;
    const events = [{ type: 'combatStart', monsters: this.alive(cb).map(u => ({ id: u.id, name: u.name })) }];
    this._startRound(cb, char, events);
    return { combat: cb, events };
  }

  // ---------- поле ----------
  cellPos(cb, i, j) { return { x: cb.ox + i * cb.cell, z: cb.oz + j * cb.cell }; }
  inside(cb, i, j) { return i >= 0 && j >= 0 && i < cb.n && j < cb.n; }
  unit(cb, id) { return cb.units.find(u => u.id === id) || null; }
  player(cb) { return cb.units[0]; }
  alive(cb) { return cb.units.filter(u => u.kind === 'monster' && !u.dead); }
  occupied(cb, i, j, except) { return cb.units.some(u => !u.dead && u !== except && u.i === i && u.j === j); }
  free(cb, i, j, except) { return this.inside(cb, i, j) && !cb.blocked[i * cb.n + j] && !this.occupied(cb, i, j, except); }
  timeLeft(cb) { return Math.max(0, Math.ceil((cb.roundEndsAt - this.now()) / 1000)); }
  maxAp(char) { return this.F.maxAP(char.lvl, true); }

  _place(cb, u, pos) {
    let best = null, bd = Infinity;
    for (let i = 0; i < cb.n; i++) for (let j = 0; j < cb.n; j++) {
      if (!this.free(cb, i, j, u)) continue;
      const p = this.cellPos(cb, i, j);
      const d = (p.x - pos.x) ** 2 + (p.z - pos.z) ** 2;
      if (d < bd) { bd = d; best = [i, j]; }
    }
    if (!best) best = [Math.max(0, Math.min(cb.n - 1, Math.round((pos.x - cb.ox) / cb.cell))), Math.max(0, Math.min(cb.n - 1, Math.round((pos.z - cb.oz) / cb.cell)))];
    [u.i, u.j] = best;
  }

  // Поиск пути; from — откуда (может быть запланированная позиция игрока).
  bfs(cb, from, mover) {
    const N = cb.n, dist = new Array(N * N).fill(-1), prev = new Array(N * N).fill(-1);
    dist[from.i * N + from.j] = 0;
    const q = [[from.i, from.j]];
    while (q.length) {
      const [i, j] = q.shift();
      for (const [di, dj] of DIRS) {
        const ni = i + di, nj = j + dj;
        if (!this.free(cb, ni, nj, mover)) continue;
        const k = ni * N + nj;
        if (dist[k] >= 0) continue;
        dist[k] = dist[i * N + j] + 1;
        prev[k] = i * N + j;
        q.push([ni, nj]);
      }
    }
    return { dist, prev };
  }

  _nearest(cb, from = this.player(cb)) {
    let best = null, bd = Infinity;
    for (const u of this.alive(cb)) { const d = cheb(from, u); if (d < bd) { bd = d; best = u; } }
    return best;
  }

  _startRound(cb, char, events) {
    cb.round++;
    cb.phase = 'player';
    cb.plan = [];
    cb.stats = { dealt: 0, taken: 0, healed: 0 };
    cb.roundEndsAt = this.now() + this.b.combat.roundSeconds * 1000;
    const t = this.unit(cb, cb.targetId);
    if (!t || t.dead) cb.targetId = this._nearest(cb)?.id || null;
    events.push({ type: 'roundStart', round: cb.round, ap: this.maxAp(char) });
  }

  _requirePlanning(cb) {
    if (cb.result) throw new GameError('COMBAT_OVER', 'Бой окончен');
    if (cb.phase !== 'player') throw new GameError('TURN_DONE', 'Ход сделан, ждите');
    if (this.timeLeft(cb) <= 0) throw new GameError('TIME_UP', 'Время раунда вышло');
  }

  // ---------- план игрока ----------
  // Состояние «после плана»: где окажется игрок, сколько ОД потрачено, сколько патронов и аптечек останется.
  planState(cb, char) {
    const p = this.player(cb), W = this.inv.weaponOf(char);
    const s = { i: p.i, j: p.j, used: 0, clip: char.clip, ammo: char.ammo, medkits: char.medkits };
    for (const a of cb.plan) {
      s.used += a.ap;
      if (a.type === 'step') { s.i = a.i; s.j = a.j; }
      else if (a.type === 'attack') s.clip -= a.ammo || 0;
      else if (a.type === 'reload') { const k = Math.min((W.clip || 0) - s.clip, s.ammo); s.clip += k; s.ammo -= k; }
      else if (a.type === 'medkit') s.medkits--;
    }
    return s;
  }

  _push(cb, char, action) {
    const s = this.planState(cb, char);
    if (s.used + action.ap > this.maxAp(char)) throw new GameError('NOT_ENOUGH_AP', `Нет ОД: нужно ${action.ap}, осталось ${this.maxAp(char) - s.used}`);
    cb.plan.push(action);
    return { events: [{ type: 'planned', action: { ...action } }] };
  }

  // Шаги по полю до клетки (карта боя). Каждый шаг — отдельное действие в плане.
  move(cb, char, { i, j }) {
    this._requirePlanning(cb);
    if (!this.inside(cb, i, j)) throw new GameError('BAD_CELL', 'Клетка вне поля');
    const s = this.planState(cb, char), N = cb.n, p = this.player(cb);
    const { dist, prev } = this.bfs(cb, s, p);
    const k = i * N + j, d = dist[k];
    if (!(d > 0)) throw new GameError('NO_PATH', 'Туда не пройти');
    const step = this.F.moveCost(1, true);
    if (s.used + this.F.moveCost(d) > this.maxAp(char)) throw new GameError('NOT_ENOUGH_AP', `Нет ОД: нужно ${d * step}`);
    const path = [];
    for (let c = k; c !== s.i * N + s.j; c = prev[c]) path.unshift({ i: Math.floor(c / N), j: c % N });
    for (const c of path) cb.plan.push({ type: 'step', i: c.i, j: c.j, ap: step, label: 'Шаг' });
    return { events: [{ type: 'planned', action: { type: 'move', steps: path.length, ap: d * step } }] };
  }

  // [+] подойти к цели на шаг (ba=50) и [−] отойти на шаг (ba=51).
  approach(cb, char, { targetId }) { return this._stepRelative(cb, char, targetId, -1); }
  retreat(cb, char, { targetId }) { return this._stepRelative(cb, char, targetId, +1); }

  _stepRelative(cb, char, targetId, sign) {
    this._requirePlanning(cb);
    const t = this._target(cb, targetId);
    const s = this.planState(cb, char), p = this.player(cb), cur = cheb(s, t);
    let best = null, bd = cur;
    for (const [di, dj] of DIRS) {
      const ni = s.i + di, nj = s.j + dj;
      if (!this.free(cb, ni, nj, p)) continue;
      const d = cheb({ i: ni, j: nj }, t);
      if (sign < 0 ? d < bd : d > bd) { bd = d; best = { i: ni, j: nj }; }
    }
    if (!best) throw new GameError(sign < 0 ? 'CANT_APPROACH' : 'CANT_RETREAT', sign < 0 ? 'Ближе подойти нельзя' : 'Отойти некуда');
    return this._push(cb, char, { type: 'step', ...best, ap: this.F.moveCost(1), label: sign < 0 ? `Подойти к «${t.name}»` : `Отойти от «${t.name}»` });
  }

  attack(cb, char, { attackIndex, targetId }) {
    this._requirePlanning(cb);
    const W = this.inv.weaponOf(char), a = W.attacks[attackIndex];
    if (!a) throw new GameError('BAD_ATTACK', 'Нет такой атаки');
    const t = this._target(cb, targetId ?? cb.targetId);
    const s = this.planState(cb, char);
    // порядок проверок как в шаблоне оригинала: патроны → ОД → дальность
    if (a.ammo && s.clip < a.ammo) throw new GameError('NO_AMMO', 'Нет патронов');
    if (s.used + a.ap > this.maxAp(char)) throw new GameError('NOT_ENOUGH_AP', 'Нет ОД');
    if (cheb(s, t) > W.range) throw new GameError('OUT_OF_RANGE', 'Слишком далеко');
    cb.targetId = t.id;
    return this._push(cb, char, { type: 'attack', index: attackIndex, targetId: t.id, ap: a.ap, ammo: a.ammo || 0, label: `${a.n} → ${t.name}` });
  }

  reload(cb, char) {
    this._requirePlanning(cb);
    const W = this.inv.weaponOf(char), s = this.planState(cb, char);
    if (!W.clip) throw new GameError('NO_CLIP', 'Это оружие не заряжается');
    if (s.clip >= W.clip) throw new GameError('CLIP_FULL', 'Уже заряжено');
    if (s.ammo <= 0) throw new GameError('NO_AMMO', 'Нет патронов');
    return this._push(cb, char, { type: 'reload', ap: this.b.ap.reloadCost, label: 'Зарядить' });
  }

  useMedkit(cb, char) {
    this._requirePlanning(cb);
    const s = this.planState(cb, char);
    if (s.medkits <= 0) throw new GameError('NO_MEDKIT', 'Нет аптечек');
    if (char.hp >= char.maxHp) throw new GameError('FULL_HP', 'Здоровье полное');
    return this._push(cb, char, { type: 'medkit', ap: this.b.ap.medkitCost, label: 'Аптечка' });
  }

  wait(cb, char) {
    this._requirePlanning(cb);
    return this._push(cb, char, { type: 'wait', ap: this.b.ap.waitCost, label: 'Ждать' });
  }

  cancelLast(cb) {
    this._requirePlanning(cb);
    if (!cb.plan.length) throw new GameError('NOTHING_TO_CANCEL', 'Нечего отменять');
    const a = cb.plan.pop();
    return { events: [{ type: 'cancelled', action: a }] };
  }

  selectTarget(cb, char, { targetId }) {
    cb.targetId = this._target(cb, targetId).id;
    return { events: [] };
  }

  // «Выбрать случайного противника» (ba=8).
  randomTarget(cb) {
    const list = this.alive(cb);
    if (!list.length) throw new GameError('NO_TARGET', 'Нет противников');
    cb.targetId = list[Math.floor(this.F.rng.next() * list.length)].id;
    return { events: [] };
  }

  // «Сбежать из боя» (ba=5): в оригинале кнопка есть, только пока в раунде не потрачено ни одного ОД.
  flee(cb, char) {
    this._requirePlanning(cb);
    if (cb.plan.length) throw new GameError('AP_ALREADY_USED', 'Сбежать можно, только пока не потрачены ОД');
    cb.result = 'fled';
    cb.phase = 'over';
    return { events: [{ type: 'fled' }] };
  }

  _target(cb, id) {
    const t = this.unit(cb, id);
    if (!t || t.kind !== 'monster' || t.dead) throw new GameError('NO_TARGET', 'Нет такой цели');
    return t;
  }

  // ---------- выполнение раунда ----------
  // «Закончить ход» (ba=2). Разрешено и после конца таймера: так сервер закрывает просроченный раунд.
  endTurn(cb, char) {
    if (cb.result) throw new GameError('COMBAT_OVER', 'Бой окончен');
    if (cb.phase !== 'player') throw new GameError('TURN_DONE', 'Ход сделан, ждите');
    cb.phase = 'resolve';
    const events = [{ type: 'turnEnd', round: cb.round, planned: cb.plan.length }];
    this._resolve(cb, char, events);
    if (cb.result) return { events };
    events.push({ type: 'roundSummary', round: cb.round, ...cb.stats });
    this._startRound(cb, char, events);
    return { events };
  }

  _resolve(cb, char, events) {
    const queue = [...cb.plan];
    cb.plan = [];
    const ap = new Map(this.alive(cb).map(u => [u.id, MONSTERS[u.type].ap]));
    for (let guard = 0; guard < 500; guard++) {
      let acted = false;
      if (queue.length) { this._execPlayer(cb, char, queue.shift(), events); acted = true; }
      if (!this.alive(cb).length) { this._victory(cb, events); return; }
      for (const u of this.alive(cb)) {
        if (char.hp <= 0) break;
        if (this._monsterAction(cb, char, u, ap, events)) acted = true;
      }
      if (char.hp <= 0) { char.hp = 0; cb.result = 'lose'; cb.phase = 'over'; events.push({ type: 'defeat' }); return; }
      if (!acted) return;
    }
  }

  _fail(events, unitId, action, reason) { events.push({ type: 'fail', unitId, action, reason }); }

  _execPlayer(cb, char, a, events) {
    const p = this.player(cb), W = this.inv.weaponOf(char);
    switch (a.type) {
      case 'step':
        if (cheb(p, a) !== 1 || !this.free(cb, a.i, a.j, p)) return this._fail(events, 'player', a.label, 'Путь занят');
        p.i = a.i; p.j = a.j;
        events.push({ type: 'move', unitId: 'player', path: [{ i: a.i, j: a.j }], ap: a.ap });
        return;
      case 'attack': {
        const t = this.unit(cb, a.targetId), atk = W.attacks[a.index];
        if (!t || t.dead) return this._fail(events, 'player', a.label, 'Цель уже повержена');
        if (atk.ammo && char.clip < atk.ammo) return this._fail(events, 'player', a.label, 'Нет патронов');
        const dist = cheb(p, t);
        if (dist > W.range) return this._fail(events, 'player', a.label, 'Слишком далеко');
        if (atk.ammo) char.clip -= atk.ammo;
        this._strike(cb, char, { attacker: p, target: t, weapon: W, attack: atk, distance: dist, events });
        return;
      }
      case 'reload': {
        const n = this.inv.reload(char);
        if (!n) return this._fail(events, 'player', a.label, 'Нечем заряжать');
        events.push({ type: 'reload', amount: n, ap: a.ap });
        return;
      }
      case 'medkit': {
        if (char.medkits <= 0) return this._fail(events, 'player', a.label, 'Нет аптечек');
        const h = this.F.medkitHeal({ hp: char.hp, maxHp: char.maxHp, heal: CATALOG[MEDKIT_ID].heal });
        char.medkits--; char.hp += h; cb.stats.healed += h;
        events.push({ type: 'heal', unitId: 'player', amount: h, ap: a.ap });
        return;
      }
      case 'wait':
        events.push({ type: 'wait', ap: a.ap });
    }
  }

  // Одно действие твари за проход: ударить, если достаёт, иначе шаг к игроку.
  _monsterAction(cb, char, u, apLeft, events) {
    const d = MONSTERS[u.type], p = this.player(cb), N = cb.n, step = this.F.moveCost(1, true);
    const ap = apLeft.get(u.id) || 0, dist = cheb(u, p);
    if (dist <= d.range && ap >= d.attack.ap) {
      apLeft.set(u.id, ap - d.attack.ap);
      this._strike(cb, char, { attacker: u, target: p, weapon: { range: d.range }, attack: d.attack, distance: dist, events });
      return true;
    }
    if (dist > d.range && ap >= step) {
      const dm = this.bfs(cb, p, u).dist, cur = dm[u.i * N + u.j];
      let best = null, bv = cur < 0 ? Infinity : cur;
      for (const [di, dj] of DIRS) {
        const ni = u.i + di, nj = u.j + dj;
        if (!this.free(cb, ni, nj, u)) continue;
        const v = dm[ni * N + nj];
        if (v >= 0 && v < bv) { bv = v; best = [ni, nj]; }
      }
      if (!best) { apLeft.set(u.id, 0); return false; }
      apLeft.set(u.id, ap - step);
      [u.i, u.j] = best;
      events.push({ type: 'move', unitId: u.id, path: [{ i: u.i, j: u.j }], ap: step });
      return true;
    }
    return false;
  }

  _fighterStats(cb, char, unit) {
    if (unit.kind === 'player') return { level: char.lvl, ...char.stats };
    const d = MONSTERS[unit.type];
    return { level: d.lvl, ...d.stats };
  }

  // Попадание и урон по формулам (черновики оригинала, см. FormulaEngine и data/balance.js).
  _strike(cb, char, { attacker, target, weapon, attack, distance, events }) {
    const F = this.F, ranged = weapon.range > 1;
    const as = this._fighterStats(cb, char, attacker), ts = this._fighterStats(cb, char, target);
    let acc = F.accuracy({ skill: as.skill, dex: as.dex, vit: as.vit, level: as.level, attackAcc: attack.acc || 1, ranged });
    if (ranged) acc = +(acc * F.rangeFactor({ distance, weaponRange: weapon.range })).toFixed(2);
    const eva = F.evasion({ mask: ts.mask, dex: ts.dex, vit: ts.vit, level: ts.level });
    const chance = F.hitChance({ accuracy: acc, evasion: eva, targetLevel: ts.level });
    const hit = F.rollHit(chance);
    const ev = { type: 'attack', attackerId: attacker.id, targetId: target.id, attack: attack.n, ranged, ap: attack.ap, chance, hit, crit: false, damage: 0 };
    events.push(ev);
    if (!hit) { ev.targetHp = target.kind === 'player' ? char.hp : target.hp; return; }
    const crit = F.rollCrit(attack.crit || 0);
    let dmg;
    if (attacker.kind === 'player') dmg = F.playerDamage({ min: attack.dmg[0], max: attack.dmg[1], str: char.str, crit });
    else {
      dmg = F.monsterDamage({ min: attack.dmg[0], max: attack.dmg[1], armor: this.inv.armorDef(char) });
      if (crit) dmg = Math.round(dmg * this.b.combat.critMult);
    }
    ev.crit = crit;
    ev.damage = dmg;
    if (target.kind === 'player') {
      char.hp = Math.max(0, char.hp - dmg);
      cb.stats.taken += dmg;
      ev.targetHp = char.hp;
    } else {
      target.hp = Math.max(0, target.hp - dmg);
      cb.stats.dealt += dmg;
      ev.targetHp = target.hp;
      if (target.hp <= 0) this._kill(cb, char, target, events);
    }
  }

  _kill(cb, char, u, events) {
    u.dead = true;
    const d = MONSTERS[u.type];
    const money = this.F.lootMoney(d.money);
    char.money += money;
    char.kills++;
    cb.loot.xp += d.xp;
    cb.loot.money += money;
    const items = [];
    if (this.F.rollDrop(MEDKIT_ID, this.b.loot.medkitDropChance)) { char.medkits++; items.push({ id: MEDKIT_ID, name: CATALOG[MEDKIT_ID].name, amount: 1 }); }
    if (d.ammoDrop && this.F.rollDrop(d.ammoDrop.itemId, d.ammoDrop.chance)) { const n = this.F.lootAmmo(d.ammoDrop.amount); char.ammo += n; items.push({ id: d.ammoDrop.itemId, name: CATALOG[d.ammoDrop.itemId]?.name, amount: n }); }
    cb.loot.items.push(...items);
    this.quests.onKill(char, u.type, d.family);
    events.push({ type: 'death', unitId: u.id, reward: { xp: d.xp, money, items } });
    events.push(...this.chars.gainXp(char, d.xp));
    if (cb.targetId === u.id) cb.targetId = this._nearest(cb)?.id || null;
  }

  _victory(cb, events) {
    cb.result = 'win';
    cb.phase = 'over';
    events.push({ type: 'victory', loot: structuredClone(cb.loot) });
  }

  // ---------- снимок для клиента ----------
  view(cb, char) {
    const W = this.inv.weaponOf(char), t = this.unit(cb, cb.targetId);
    const planning = cb.phase === 'player' && !cb.result;
    const s = this.planState(cb, char), maxAp = this.maxAp(char), left = maxAp - s.used;
    const step = this.b.ap.moveCost;
    const reachable = [];
    if (planning) {
      const { dist } = this.bfs(cb, s, this.player(cb));
      dist.forEach((d, k) => { if (d > 0 && d * step <= left) reachable.push({ i: Math.floor(k / cb.n), j: k % cb.n, cost: d * step }); });
    }
    const tDist = t && !t.dead ? cheb(s, t) : null;
    const reasonFor = (ap, extra) => !planning ? 'Ход сделан' : extra || (ap > left ? 'Нет ОД' : null);
    const actions = W.attacks.map((a, index) => {
      let r = !planning ? 'Ход сделан' : !t || t.dead ? 'Нет цели' : a.ammo && s.clip < a.ammo ? 'Нет патронов' : a.ap > left ? 'Нет ОД' : tDist > W.range ? 'Слишком далеко' : null;
      return { id: 'attack', index, label: a.n, ap: a.ap, enabled: !r, reason: r };
    });
    if (W.clip) {
      const ap = this.b.ap.reloadCost;
      const r = reasonFor(ap, planning && (s.clip >= W.clip ? 'Заряжено' : s.ammo <= 0 ? 'Нет патронов' : null));
      actions.push({ id: 'reload', label: '🔄 Зарядить', ap, enabled: !r, reason: r });
    }
    {
      const ap = this.b.ap.medkitCost;
      const r = reasonFor(ap, planning && (s.medkits <= 0 ? 'Нет аптечек' : char.hp >= char.maxHp ? 'Здоровье полное' : null));
      actions.push({ id: 'medkit', label: `💊 Аптечка ×${s.medkits}`, ap, enabled: !r, reason: r });
    }
    return {
      id: cb.id, round: cb.round, phase: cb.phase, result: cb.result,
      secondsLeft: this.timeLeft(cb), roundSeconds: this.b.combat.roundSeconds,
      grid: { n: cb.n, cell: cb.cell, ox: cb.ox, oz: cb.oz, blocked: cb.blocked.map(Boolean) },
      ap: left, apUsed: s.used, maxAp, moveCost: step,
      plan: cb.plan.map(a => ({ type: a.type, label: a.label, ap: a.ap, ...(a.type === 'step' ? { i: a.i, j: a.j } : {}) })),
      planPos: { i: s.i, j: s.j },
      units: cb.units.map(u => ({
        id: u.id, kind: u.kind, type: u.type || null, name: u.name, group: u.group, lvl: u.kind === 'player' ? char.lvl : u.lvl,
        desc: u.kind === 'monster' ? MONSTERS[u.type].desc : null, weaponName: u.kind === 'monster' ? MONSTERS[u.type].attack.n : null,
        i: u.i, j: u.j, dead: !!u.dead,
        hp: u.kind === 'player' ? char.hp : u.hp, maxHp: u.kind === 'player' ? char.maxHp : u.maxHp,
        distance: u.kind === 'monster' && !u.dead ? cheb(s, u) : null,
        canApproach: planning && !u.dead && u.kind === 'monster' && left >= step,
        canRetreat: planning && !u.dead && u.kind === 'monster' && left >= step
      })),
      targetId: cb.targetId,
      reachable,
      actions,
      turn: {
        wait: { ap: this.b.ap.waitCost, enabled: planning && left >= this.b.ap.waitCost },
        cancel: { enabled: planning && cb.plan.length > 0 },
        endTurn: { enabled: planning },
        flee: { enabled: planning && cb.plan.length === 0, reason: cb.plan.length ? 'Только пока не потрачены ОД' : null }
      },
      weapon: { id: W.id, name: W.name, range: W.range, clip: s.clip, clipMax: W.clip || 0, ammo: s.ammo },
      stats: { ...cb.stats },
      loot: cb.result ? structuredClone(cb.loot) : null
    };
  }
}
