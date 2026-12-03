import { BALANCE } from '../../data/balance.js';
import { MONSTERS } from '../../data/monsters.js';
import { GameError } from '../errors.js';

// CombatEngine — правила пошагового боя по клеткам с очками действий (ОД).
//
// Не знает ничего о графике: работает только с клетками (i, j), ОД и числами.
// Все расчёты — через FormulaEngine. Каждое действие возвращает список событий
// (events), которые клиент воспроизводит анимациями.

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
      blocked: [], units: [], round: 0, phase: 'player', ap: 0, targetId: null,
      stats: { dealt: 0, taken: 0 }, loot: { xp: 0, money: 0, items: [] },
      result: null, roundEndsAt: 0
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const p = this.cellPos(cb, i, j);
      cb.blocked[i * n + j] = !!isBlocked(p.x, p.z, 0.45);
    }
    const player = { id: 'player', kind: 'player', name: 'Вы', i: 0, j: 0, dead: false };
    cb.units.push(player);
    this._place(cb, player, playerPos);
    for (const m of monsters) {
      const d = MONSTERS[m.type];
      const u = { id: m.id, kind: 'monster', type: m.type, name: d.name, hp: m.hp, maxHp: d.hp, dead: false, i: 0, j: 0 };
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
  onEdge(cb) { const p = this.player(cb); return p.i === 0 || p.j === 0 || p.i === cb.n - 1 || p.j === cb.n - 1; }
  timeLeft(cb) { return Math.max(0, Math.ceil((cb.roundEndsAt - this.now()) / 1000)); }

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

  bfs(cb, si, sj, mover) {
    const N = cb.n, dist = new Array(N * N).fill(-1), prev = new Array(N * N).fill(-1);
    dist[si * N + sj] = 0;
    const q = [[si, sj]];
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

  _nearest(cb) {
    const p = this.player(cb);
    let best = null, bd = Infinity;
    for (const u of this.alive(cb)) { const d = cheb(p, u); if (d < bd) { bd = d; best = u; } }
    return best;
  }

  _startRound(cb, char, events) {
    cb.round++;
    cb.ap = this.F.maxAP(char.lvl);
    cb.phase = 'player';
    cb.stats = { dealt: 0, taken: 0 };
    cb.roundEndsAt = this.now() + this.b.combat.roundSeconds * 1000;
    const t = this.unit(cb, cb.targetId);
    if (!t || t.dead) cb.targetId = this._nearest(cb)?.id || null;
    events.push({ type: 'roundStart', round: cb.round, ap: cb.ap });
  }

  _requirePlayerTurn(cb) {
    if (cb.result) throw new GameError('COMBAT_OVER', 'Бой окончен');
    if (cb.phase !== 'player') throw new GameError('NOT_YOUR_TURN', 'Сейчас ход противника');
    if (this.timeLeft(cb) <= 0) throw new GameError('TIME_UP', 'Время раунда вышло');
  }
  _spend(cb, ap) {
    if (cb.ap < ap) throw new GameError('NOT_ENOUGH_AP', `Не хватает ОД: нужно ${ap}`);
    cb.ap -= ap;
  }

  // ---------- снимок для клиента ----------
  view(cb, char) {
    const W = this.inv.weaponOf(char), p = this.player(cb), t = this.unit(cb, cb.targetId);
    const my = cb.phase === 'player' && !cb.result;
    const step = this.b.ap.moveCost;
    const reachable = [];
    if (my) {
      const { dist } = this.bfs(cb, p.i, p.j, p);
      dist.forEach((d, k) => {
        if (d > 0) { const cost = this.F.moveCost(d, true); if (cost <= cb.ap) reachable.push({ i: Math.floor(k / cb.n), j: k % cb.n, cost }); }
      });
    }
    const tDist = t && !t.dead ? cheb(p, t) : null;
    const actions = W.attacks.map((a, index) => {
      let reason = null;
      if (!my) reason = 'Не ваш ход';
      else if (!t || t.dead) reason = 'Нет цели';
      else if (a.ammo && char.clip < a.ammo) reason = 'Нет патронов';
      else if (tDist > W.range) reason = 'Далеко';
      else if (cb.ap < a.ap) reason = 'Мало ОД';
      return { id: 'attack', index, label: a.n, ap: a.ap, enabled: !reason, reason };
    });
    if (W.clip) {
      const ap = this.b.ap.reloadCost;
      const reason = !my ? 'Не ваш ход' : char.clip >= W.clip ? 'Заряжено' : char.ammo <= 0 ? 'Нет патронов' : cb.ap < ap ? 'Мало ОД' : null;
      actions.push({ id: 'reload', label: '🔄 Зарядить', ap, enabled: !reason, reason });
    }
    {
      const ap = this.b.ap.medkitCost;
      const reason = !my ? 'Не ваш ход' : char.medkits <= 0 ? 'Нет аптечек' : char.hp >= char.maxHp ? 'Здоровье полное' : cb.ap < ap ? 'Мало ОД' : null;
      actions.push({ id: 'medkit', label: `💊 Аптечка ×${char.medkits}`, ap, enabled: !reason, reason });
    }
    const edge = this.onEdge(cb);
    return {
      id: cb.id, round: cb.round, phase: cb.phase, result: cb.result,
      secondsLeft: this.timeLeft(cb), roundSeconds: this.b.combat.roundSeconds,
      grid: { n: cb.n, cell: cb.cell, ox: cb.ox, oz: cb.oz, blocked: cb.blocked.map(Boolean) },
      ap: cb.ap, maxAp: this.F.maxAP(char.lvl, true), moveCost: step,
      units: cb.units.map(u => ({
        id: u.id, kind: u.kind, type: u.type || null, name: u.name, i: u.i, j: u.j, dead: !!u.dead,
        hp: u.kind === 'player' ? char.hp : u.hp, maxHp: u.kind === 'player' ? char.maxHp : u.maxHp,
        distance: u.kind === 'monster' && !u.dead ? cheb(p, u) : null
      })),
      targetId: cb.targetId,
      reachable,
      actions,
      turn: {
        wait: { ap: this.b.ap.waitCost, enabled: my && cb.ap >= this.b.ap.waitCost },
        endTurn: { enabled: my },
        flee: { enabled: my && edge, reason: edge ? null : 'Встаньте на край поля' }
      },
      weapon: { id: W.id, name: W.name, icon: W.icon, range: W.range, clip: char.clip, clipMax: W.clip || 0, ammo: char.ammo },
      stats: { ...cb.stats },
      loot: cb.result ? structuredClone(cb.loot) : null
    };
  }

  // ---------- действия игрока ----------
  selectTarget(cb, char, { targetId }) {
    const t = this.unit(cb, targetId);
    if (!t || t.kind !== 'monster' || t.dead) throw new GameError('NO_TARGET', 'Нет такой цели');
    cb.targetId = t.id;
    return { events: [] };
  }

  move(cb, char, { i, j }) {
    this._requirePlayerTurn(cb);
    if (!this.inside(cb, i, j)) throw new GameError('BAD_CELL', 'Клетка вне поля');
    const p = this.player(cb), N = cb.n;
    const { dist, prev } = this.bfs(cb, p.i, p.j, p);
    const k = i * N + j, d = dist[k];
    if (!(d > 0)) throw new GameError('NO_PATH', 'Туда не пройти');
    const cost = this.F.moveCost(d);
    this._spend(cb, cost);
    const path = [];
    for (let c = k; c !== p.i * N + p.j; c = prev[c]) path.unshift({ i: Math.floor(c / N), j: c % N });
    p.i = i; p.j = j;
    return { events: [{ type: 'move', unitId: 'player', path, ap: cost }] };
  }

  attack(cb, char, { attackIndex, targetId }) {
    this._requirePlayerTurn(cb);
    const W = this.inv.weaponOf(char), a = W.attacks[attackIndex];
    if (!a) throw new GameError('BAD_ATTACK', 'Нет такой атаки');
    const t = this.unit(cb, targetId ?? cb.targetId);
    if (!t || t.kind !== 'monster' || t.dead) throw new GameError('NO_TARGET', 'Нет цели');
    const p = this.player(cb), dist = cheb(p, t);
    if (dist > W.range) throw new GameError('OUT_OF_RANGE', 'Далеко');
    if (a.ammo && char.clip < a.ammo) throw new GameError('NO_AMMO', 'Нет патронов');
    this._spend(cb, a.ap);
    if (a.ammo) char.clip -= a.ammo;
    cb.targetId = t.id;
    const ranged = W.range > 1;
    const hit = this.F.rollHit(this.F.hitChance({ attacker: 'player', ranged, distance: dist }));
    const ev = { type: 'attack', attackerId: 'player', targetId: t.id, attack: a.n, ranged, ap: a.ap, hit, crit: false, damage: 0, targetHp: t.hp };
    const events = [ev];
    if (hit) {
      const crit = this.F.rollCrit();
      const dmg = this.F.playerDamage({ min: a.dmg[0], max: a.dmg[1], str: char.str, crit });
      t.hp = Math.max(0, t.hp - dmg);
      cb.stats.dealt += dmg;
      Object.assign(ev, { crit, damage: dmg, targetHp: t.hp });
      if (t.hp <= 0) this._kill(cb, char, t, events);
    }
    if (!this.alive(cb).length) this._victory(cb, events);
    else if (t.dead) cb.targetId = this._nearest(cb)?.id || null;
    return { events };
  }

  reload(cb, char) {
    this._requirePlayerTurn(cb);
    const W = this.inv.weaponOf(char);
    if (!W.clip) throw new GameError('NO_CLIP', 'Это оружие не заряжается');
    if (char.clip >= W.clip) throw new GameError('CLIP_FULL', 'Уже заряжено');
    if (char.ammo <= 0) throw new GameError('NO_AMMO', 'Нет патронов');
    const ap = this.b.ap.reloadCost;
    this._spend(cb, ap);
    const amount = this.inv.reload(char);
    return { events: [{ type: 'reload', amount, ap }] };
  }

  useMedkit(cb, char) {
    this._requirePlayerTurn(cb);
    if (char.medkits <= 0) throw new GameError('NO_MEDKIT', 'Нет аптечек');
    if (char.hp >= char.maxHp) throw new GameError('FULL_HP', 'Здоровье полное');
    const ap = this.b.ap.medkitCost;
    this._spend(cb, ap);
    const amount = this.F.medkitHeal({ hp: char.hp, maxHp: char.maxHp });
    char.medkits--;
    char.hp += amount;
    return { events: [{ type: 'heal', unitId: 'player', amount, ap }] };
  }

  wait(cb) {
    this._requirePlayerTurn(cb);
    const ap = this.b.ap.waitCost;
    this._spend(cb, ap);
    return { events: [{ type: 'wait', ap }] };
  }

  flee(cb) {
    this._requirePlayerTurn(cb);
    if (!this.onEdge(cb)) throw new GameError('NOT_ON_EDGE', 'Сбежать можно только с края поля');
    cb.result = 'fled';
    cb.phase = 'over';
    return { events: [{ type: 'fled' }] };
  }

  // Конец хода игрока: ходят все живые монстры, затем начинается новый раунд.
  // Разрешён и после истечения таймера (так сервер «закрывает» просроченный раунд).
  endTurn(cb, char) {
    if (cb.result) throw new GameError('COMBAT_OVER', 'Бой окончен');
    if (cb.phase !== 'player') throw new GameError('NOT_YOUR_TURN', 'Сейчас ход противника');
    cb.phase = 'enemy';
    const events = [{ type: 'turnEnd', round: cb.round }];
    for (const u of this.alive(cb)) {
      this._monsterAct(cb, char, u, events);
      if (char.hp <= 0) break;
    }
    if (char.hp <= 0) {
      cb.result = 'lose';
      cb.phase = 'over';
      events.push({ type: 'defeat' });
      return { events };
    }
    events.push({ type: 'roundSummary', round: cb.round, dealt: cb.stats.dealt, taken: cb.stats.taken });
    this._startRound(cb, char, events);
    return { events };
  }

  _monsterAct(cb, char, u, events) {
    const d = MONSTERS[u.type], p = this.player(cb), N = cb.n, step = this.b.ap.moveCost;
    let ap = d.ap;
    while (ap > 0 && char.hp > 0) {
      const dist = cheb(u, p);
      if (dist <= d.range && ap >= d.attack.ap) {
        ap -= d.attack.ap;
        const ranged = d.range > 1;
        const hit = this.F.rollHit(this.F.hitChance({ attacker: 'monster', ranged, distance: dist }));
        const ev = { type: 'attack', attackerId: u.id, targetId: 'player', attack: d.attack.n, ranged, ap: d.attack.ap, hit, crit: false, damage: 0, targetHp: char.hp };
        if (hit) {
          const dmg = this.F.monsterDamage({ min: d.attack.dmg[0], max: d.attack.dmg[1], armor: this.inv.armorDef(char) });
          char.hp = Math.max(0, char.hp - dmg);
          cb.stats.taken += dmg;
          ev.damage = dmg;
          ev.targetHp = char.hp;
        }
        events.push(ev);
      } else if (dist > d.range && ap >= step) {
        const dm = this.bfs(cb, p.i, p.j, u).dist, cur = dm[u.i * N + u.j];
        let best = null, bv = cur < 0 ? Infinity : cur;
        for (const [di, dj] of DIRS) {
          const ni = u.i + di, nj = u.j + dj;
          if (!this.free(cb, ni, nj, u)) continue;
          const v = dm[ni * N + nj];
          if (v >= 0 && v < bv) { bv = v; best = [ni, nj]; }
        }
        if (!best) break;
        ap -= step;
        [u.i, u.j] = best;
        events.push({ type: 'move', unitId: u.id, path: [{ i: u.i, j: u.j }], ap: step });
      } else break;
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
    if (this.F.rollDrop('medkit', this.b.loot.medkitDropChance)) { char.medkits++; items.push({ id: 'medkit', amount: 1 }); }
    if (d.ammoDrop && this.F.rollDrop('ammo', d.ammoDrop.chance)) { const n = this.F.lootAmmo(d.ammoDrop.amount); char.ammo += n; items.push({ id: 'ammo', amount: n }); }
    cb.loot.items.push(...items);
    this.quests.onKill(char, u.type);
    events.push({ type: 'death', unitId: u.id, reward: { xp: d.xp, money, items } });
    events.push(...this.chars.gainXp(char, d.xp));
  }

  _victory(cb, events) {
    cb.result = 'win';
    cb.phase = 'over';
    events.push({ type: 'victory', loot: structuredClone(cb.loot) });
  }
}
