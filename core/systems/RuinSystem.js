import { RUINS, RUIN_DESC, RUIN_DROPS, MOB_POPS, MOB_GROUPS, MONSTERS, CATALOG, RULES } from '../../data/registry.js';
import { GameError } from '../errors.js';

// Руины (game.building_ruin, com_building_ruin.pm; php_game LabyrinthLayout / LabyrinthService).
//   Простая руина (leveled_flag = 0): «войти» → нападение популяции руины → после победы руина зачищена.
//   Многоуровневая (leveled_flag = 1): уровни 1..max_ruin_lvl. Комната, выход и повороты выводятся из номера
//   постройки и уровня (оригинал ничего не хранит):
//     выход        lvl == 1 || lvl % 5 == 0 || lvl == max
//     комната      int(b_id ** (1 + lvl/20)) % N_room
//     поворотов    min_t + int(b_id ** (1 + lvl/25)) % (1 + max(1, max_t − min_t))
//     выход (0)    int(b_id ** (1 + lvl/30)) % N_exit
//     поворот ind  int(b_id ** (1 + (lvl+ind)/30)) % N_turn, повторы пропускаются
//     цель хода    int(info ** (1 + lvl/100)) % max(3, int(max/3)) − max(1, int(max/9)); 0 → −1; на 1-м уровне ≥ +1; итог 1..max
//   Вход: mob_attack(pop, 1, 100); поворот: mob_attack(pop, уровень цели, max_mob_count, озлобление);
//   последний уровень: mob_attack(boss_pop, 0, 100, озлобление). Награда (ruin_drop_item) — за босса,
//   если уровень бойца при входе не выше уровня босса + 5.
const ipow = (base, exp) => Math.trunc(base ** exp);   // int(base ** exp), как в Perl

export class RuinSystem {
  constructor({ rng, inventory, formulas }) { Object.assign(this, { rng, inv: inventory, F: formulas }); }

  ruin(bId) { return RUINS[bId] || null; }
  descs(group) { return RUIN_DESC[group] || []; }

  // ---------- раскладка уровня ----------
  hasExit(r, lvl) { return lvl === 1 || lvl % 5 === 0 || lvl === r.maxRuinLevel; }
  room(r, lvl) { const l = this.descs(r.roomDescId); return l.length ? l[ipow(r.bId, 1 + lvl / 20) % l.length] : null; }
  turnsCount(r, lvl) { return r.minTurns + ipow(r.bId, 1 + lvl / 25) % (1 + Math.max(1, r.maxTurns - r.minTurns)); }
  targetLevel(r, lvl, infoId) {
    const max = r.maxRuinLevel;
    const raw = ipow(infoId, 1 + lvl / 100) % Math.max(3, Math.trunc(max / 3)) - Math.max(1, Math.trunc(max / 9));
    let delta = raw === 0 ? -1 : raw;
    if (lvl === 1 && delta < 1) delta = 1;
    return Math.min(max, Math.max(1, lvl + delta));
  }
  transitions(r, lvl) {
    const out = [];
    const exits = this.descs(r.exitDescId), turns = this.descs(r.turnsDescId);
    if (this.hasExit(r, lvl) && exits.length) out.push({ kind: 'exit', ordinal: 0, text: exits[ipow(r.bId, 1 + lvl / 30) % exits.length].text });
    const seen = new Set();
    const n = this.turnsCount(r, lvl);
    for (let ind = 1; ind <= n && turns.length; ind++) {
      const idx = ipow(r.bId, 1 + (lvl + ind) / 30) % turns.length;
      if (seen.has(idx)) continue;
      seen.add(idx);
      const d = turns[idx];
      out.push({ kind: 'go', ordinal: ind, infoId: d.infoId, text: d.text, target: this.targetLevel(r, lvl, d.infoId) });
    }
    return out;
  }

  // ---------- нападение (mob_attack_FULL) ----------
  // Группа выбирается по весам популяции; число каждого вида — int((min + rand·(max − min))·(1 + groupLevel/5)),
  // больше лимита вида — 0. force — озлобление (mob_load).
  attack(popId, groupLevel = 0, maxPerType = 100, force = 0) {
    const pop = MOB_POPS[popId];
    if (!pop?.groups.length) return [];
    const total = pop.groups.reduce((a, g) => a + g.weight, 0);
    let x = this.rng.next() * total, grp = null;
    for (const g of pop.groups) { x -= g.weight; if (x < 0) { grp = MOB_GROUPS[g.groupId]; break; } }
    grp ||= MOB_GROUPS[pop.groups.at(-1).groupId];
    return RuinSystem.groupMembers(grp, groupLevel, maxPerType, () => this.rng.next()).map(type => ({ type, force }));
  }

  static groupMembers(grp, groupLevel, maxPerType, rnd) {
    const out = [];
    for (const m of grp?.members || []) {
      if (!MONSTERS[m.mobId]) continue;
      let n = Math.trunc((m.min + rnd() * (m.max - m.min)) * (1 + groupLevel / 5));
      if (n > maxPerType) n = 0;
      for (let k = 0; k < n; k++) out.push(m.mobId);
    }
    return out;
  }

  // ---------- прохождение ----------
  enter(c, bId) {
    const r = this.ruin(bId);
    if (!r) throw new GameError('NO_RUIN', 'Развалины пусты');
    if (c.ruin) throw new GameError('IN_RUIN', 'Прохождение развалин ещё не завершено');
    const L = RULES.labyrinth;
    if (!r.leveled) {
      c.ruin = { bId, simple: true };
      return { mobs: this.attack(r.popId, 0, 100, 0) };
    }
    c.ruin = { bId, level: 1, prize: c.lvl <= r.bossLevel + L.prizeLevelMargin, inside: false };
    return { mobs: this.attack(r.popId, L.enterGroupLevel, L.enterMaxPerType, 0) };
  }

  // Поворот «дальше?» — бой на уровне цели; на последнем — босс.
  go(c, ordinal) {
    const run = c.ruin, r = run && this.ruin(run.bId);
    if (!r || run.simple || !run.inside) throw new GameError('NOT_IN_RUIN', 'Вы не находитесь в развалинах');
    const t = this.transitions(r, run.level).find(x => x.kind === 'go' && x.ordinal === Number(ordinal));
    if (!t) throw new GameError('NO_WAY', 'Такого прохода на этом уровне нет');
    const L = RULES.labyrinth, force = c.bossAnger || 0;
    run.level = t.target; run.inside = false;
    if (t.target >= r.maxRuinLevel) { run.boss = true; return { mobs: this.attack(r.bossId, 0, L.bossMaxPerType, force), boss: true }; }
    return { mobs: this.attack(r.popId, t.target, r.maxMobCount, force) };
  }

  // «выйти?» — только на уровне с выходом
  exit(c) {
    const run = c.ruin, r = run && this.ruin(run.bId);
    if (!run) throw new GameError('NOT_IN_RUIN', 'Вы не находитесь в развалинах');
    if (!run.simple && run.inside && !this.hasExit(r, run.level)) throw new GameError('NO_EXIT', 'Отсюда выхода нет — ищите проход');
    c.ruin = null;
  }

  // Итог боя в руине. Возвращает { cleared, items } для простой руины / после босса.
  afterFight(c, result) {
    const run = c.ruin;
    if (!run) return null;
    if (result !== 'win') { c.ruin = null; return { failed: true }; }
    if (run.simple) { c.ruin = null; return { cleared: true, bId: run.bId, items: this._drops(c, run.bId) }; }
    if (run.boss) { c.ruin = null; return { cleared: true, boss: true, bId: run.bId, items: run.prize ? this._drops(c, run.bId) : [], prize: run.prize }; }
    run.inside = true;
    return { level: run.level };
  }

  _drops(c, bId) {
    const items = [];
    for (const d of RUIN_DROPS[bId] || []) {
      if (!this.F.rollDrop(d.itemId, d.p)) continue;
      const n = this.F.dropCount([d.min || 1, d.max || 1]);
      const name = CATALOG[d.itemId]?.name || String(d.itemId);
      if (!this.inv.canFit(c, d.itemId, n)) { items.push({ id: d.itemId, name, amount: n, lost: true }); continue; }
      this.inv.addToBag(c, d.itemId, n);
      items.push({ id: d.itemId, name, amount: n });
    }
    return items;
  }

  // Экран руины (ruin.tmpl)
  screen(c, bId) {
    const r = this.ruin(bId), run = c.ruin?.bId === bId ? c.ruin : null;
    if (!r) return null;
    const out = { leveled: !!r.leveled, maxLevel: r.maxRuinLevel || 1, population: MOB_POPS[r.popId]?.name || null, inside: !!run?.inside, level: run?.level || 0, prize: run?.prize ?? null };
    if (run?.inside && !run.simple) { out.room = this.room(r, run.level)?.text || null; out.transitions = this.transitions(r, run.level); }
    return out;
  }
}
