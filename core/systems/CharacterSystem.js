import { RULES, START_ITEMS, CATALOG, familyById, SKILL_NAMES, factionBonus, familyBonuses, rankOf, BONUSES, PERKS, SKILL_TITLES } from '../../data/registry.js';

// Новый боец — как в оригинале (GAME/Init.pm create_login + первый заход server.pl): Семья 10 «Новичок»,
// стартовые характеристики и навыки, 500 монет, стартовые вещи из game.start_item.
export function createCharacter(rules = RULES, location = { cx: 0, cy: 0, x: 0, z: 0 }) {
  const S = rules.start;
  const skills = {};
  for (let k = 1; k <= 18; k++) skills[k] = S.skills[k] ?? S.otherSkill;
  const c = {
    factionId: S.factionId, sexId: S.sexId,
    skills, startStats: [...S.stats],
    hp: S.hp, money: S.money,
    weapon: null, left: null, wear: {}, bag: {}, clip: 0, clipAmmo: null,
    weaponState: null, wearState: {}, bagState: {},
    drunk: 0, stun: 0, bleed: 0, blind: 0,        // состояния живут и вне боя, спадают в бою
    perks: [], perkState: {},                     // изученные перки (game.perk), состояние активных
    rating: 0, battles: 0, shockUntil: 0,
    kills: 0,
    quest: { idx: 0, taken: false, prog: 0 },
    location: { ...location },
    lvl: 0, maxHp: 1, maxAp: 0
  };
  for (const s of START_ITEMS) {
    const it = CATALOG[s.itemId];
    if (!it) continue;
    if (it.kind === 'weapon') { c.weapon = it.id; c.weaponState = s.state; }
    else if (it.kind === 'armor') { c.wear[it.slot] = it.id; c.wearState[it.slot] = s.state; }
    else c.bag[it.id] = (c.bag[it.id] || 0) + 1;
  }
  return c;
}

// Характеристики персонажа: уровень и статы считаются из навыков (формулы оригинала).
export class CharacterSystem {
  constructor({ formulas, inventory, quests, now = () => Date.now() }) {
    this.F = formulas;
    this.inv = inventory;
    this.quests = quests;
    this.now = now;
  }

  // Сумма бонусов бойца (get_bonus оригинала): Семья (game.bonus, bonus_id = faction_id),
  // надетые вещи (bonus_def, bonus_rating — если хватает рейтинга), перки (пассивные — всегда,
  // активные — пока действуют). Список источников возвращается для журнала боя.
  bonusSources(c, level = c.lvl) {
    const out = [];
    for (const b of familyBonuses(c.factionId)) {
      if ((b.rating || 0) > (c.rating || 0)) continue;
      out.push({ source: b.rating ? 'рейтинг в Семье' : 'Семья', bonusId: b.bonusId, name: b.name, values: b.values });
    }
    for (const id of this.inv.equipment(c, level).bonusIds) {
      const b = BONUSES[id];
      if (b && (b.rating || 0) <= (c.rating || 0)) out.push({ source: 'вещь', bonusId: id, values: b.values });
    }
    for (const pid of c.perks || []) {
      const p = PERKS[pid];
      if (!p) continue;
      const on = p.active ? !!c.perkState?.[pid]?.active : true;
      if (on && BONUSES[p.bonusId]) out.push({ source: 'перк', perkId: pid, values: BONUSES[p.bonusId].values });
    }
    return out;
  }
  bonuses(c, level = c.lvl) {
    const out = {};
    for (const s of this.bonusSources(c, level)) for (const [k, v] of Object.entries(s.values)) out[k] = (out[k] || 0) + v;
    return out;
  }

  shocked(c) { return (c.shockUntil || 0) > this.now(); }

  // Пересчёт производных величин (DerivedStatsCalculator): уровень, характеристики, здоровье, ОД, вес, броня.
  derived(c, quiet = true) {
    const ls = this.F.levelAndStats(c.skills, c.startStats, quiet);
    const b = this.bonuses(c, ls.level), B = (k) => b[k] || 0;
    const str = ls.stats[0] + B('b_stat1'), dex = ls.stats[1] + B('b_stat2'), con = ls.stats[2] + B('b_stat3'), wit = ls.stats[3] + B('b_stat4');
    const level = ls.level + B('b_level');
    const eq = this.inv.equipment(c, ls.level), shock = this.shocked(c);
    let maxAp = this.F.maxAp({ dex: ls.stats[1] + B('b_stat2'), level, bonus: B('b_ap') }, quiet);
    if (shock) maxAp = Math.trunc(maxAp * 2 / 3);
    const maxWeight = 15000 + Math.trunc(600 * str);
    if (eq.weight > maxWeight) maxAp = Math.trunc(maxAp * Math.max(1 - (eq.weight - maxWeight) / maxWeight, 0.25));
    const armorBase = shock ? Math.trunc(eq.armor * 2 / 3) : eq.armor;
    return {
      level: ls.level, effLevel: level, progress: ls.progress, stats: { str, dex, con, wit }, bonus: b,
      maxHp: this.F.maxHp({ con, level, bonus: B('b_max_hp') }, quiet),
      maxAp, maxWeight, weight: eq.weight, shock,
      armorBase, armorLevel: eq.armorLevel, weaponLevel: eq.weaponLevel,
      armor: this.F.playerArmor({ baseArmor: armorBase, level, armorSkill: c.skills[7] + B('b_skill7'), bonus: B('b_armor'), armorLevel: eq.armorLevel, weaponLevel: eq.armorLevel }, quiet)
    };
  }

  recalc(c) {
    const d = this.derived(c);
    c.lvl = d.level; c.maxHp = d.maxHp; c.maxAp = d.maxAp;
    c.hp = Math.min(c.hp, c.maxHp);
    return d;
  }

  // Рост навыка. Возвращает события (рост навыка, новый уровень).
  addSkill(c, skillId, amount) {
    if (!(amount > 0)) return [];
    const before = c.lvl;
    c.skills[skillId] = +(c.skills[skillId] + amount).toFixed(4);
    this.recalc(c);
    const events = [{ type: 'skillUp', skillId, name: SKILL_NAMES[skillId] || String(skillId), amount: +amount.toFixed(4), value: c.skills[skillId] }];
    if (c.lvl > before) events.push({ type: 'levelUp', lvl: c.lvl, factionChoice: this.mustChooseFaction(c) });
    return events;
  }

  // Потеря боевых навыков при смерти — в оригинале ТОЛЬКО если убил другой игрок
  // (DeathSkillPenaltyPolicy::passesActorKindGate). В бою с мобами навыки не теряются.
  applyDeathPenalty(c) {
    const cost = this.F.deathPenalty({ level: c.lvl });
    for (const k of this.F.R.character.combatSkills) if (c.skills[k] > 15 + cost) c.skills[k] = +(c.skills[k] - cost).toFixed(4);
    this.recalc(c);
    return cost;
  }

  // На 15 уровне новичок обязан выбрать Семью (TestGame.pm:3874).
  mustChooseFaction(c) { return c.factionId === RULES.start.factionId && c.lvl >= RULES.character.forceJoinFactionFrom; }

  heal(c, amount) { const v = Math.max(0, Math.min(amount, c.maxHp - c.hp)); c.hp += v; return v; }
  damage(c, amount) { c.hp = Math.max(0, c.hp - amount); return c.hp; }

  // Снимок для клиента. Клиент только ПОКАЗЫВАЕТ эти числа и ничего в них не меняет.
  snapshot(c) {
    const d = this.derived(c), w = this.inv.weaponOf(c), f = familyById(c.factionId);
    const armor = this.inv.armorItems(c);
    return {
      lvl: d.level, progress: d.progress, xp: Math.round(d.progress * 100), xpToNext: 100,
      hp: c.hp, maxHp: d.maxHp, maxAp: d.maxAp,
      stats: Object.fromEntries(Object.entries(d.stats).map(([k, v]) => [k, +v.toFixed(1)])),
      skills: Object.fromEntries(this.F.R.character.combatSkills.map(k => [k, +c.skills[k].toFixed(2)])),
      armorValue: +d.armor.percent.toFixed(1), armor: d.armorBase,
      effects: { drunk: c.drunk || 0, stun: c.stun || 0, bleed: c.bleed || 0, blind: c.blind || 0 },
      shock: d.shock, weight: d.weight, maxWeight: d.maxWeight,
      left: c.left ? { id: c.left, name: CATALOG[c.left]?.name, n: c.bag[c.left] || 0 } : null,
      faction: f ? { id: f.factionId, name: f.name, color: f.color || null } : null,
      // 0.14: шапка как в main.tmpl -- имя [уровень], звание по рейтингу (GAME/Init.pm get_rank, m1/m2 по полу), Семья
      name: c.name || 'Странник', sexId: c.sexId || 1, rating: c.rating || 0,
      look: c.look || null, lookSet: !!c.lookSet, wear: { ...(c.wear || {}) },   // 0.15.0: облик героя и надетая одежда (только для картинки)
      rank: (() => { const r = rankOf(c.factionId, c.rating || 0); return r ? { id: r.rankId, name: (c.sexId === 2 ? r.nameF : r.name) || r.name } : null; })(),
      bonus: d.bonus,
      mustChooseFaction: this.mustChooseFaction(c),
      bagUsed: this.inv.bagUsed(c), bagCapacity: this.inv.bagCapacity(c),
      money: c.money, medkits: this.inv.drinkCount(c), ammo: this.inv.ammoCount(c, w), clip: c.clip,
      kills: c.kills,
      weapon: { id: w.id, name: w.name, range: w.range, clipMax: this.inv.clipMax(w), state: c.weaponState, maxState: w.durability },
      clothes: armor.length ? { names: armor.map(a => a.name), def: d.armorBase } : null,
      bag: this.inv.bagList(c).map(({ item, n }) => ({ id: item.id, name: item.name, kind: item.kind, n })),
      quest: this.quests.summary(c),
      location: { ...c.location }
    };
  }

  sheet(c) {
    const s = this.snapshot(c);
    const rows = [
      ['Семья', s.faction?.name || '—'],
      ['Уровень', `${s.lvl} (${s.xp}% до следующего)`],
      ['Здоровье', `${s.hp} / ${s.maxHp}`],
      ['Очки действий (ОД)', s.maxAp],
      ['Сила', s.stats.str], ['Ловкость', s.stats.dex], ['Выносливость', s.stats.con], ['Мозг', s.stats.wit]
    ];
    for (const [k, v] of Object.entries(s.skills)) {
      const bb = s.bonus['b_skill' + k];
      rows.push([SKILL_NAMES[k] || 'Навык ' + k, bb ? `${v} (+${bb} Семья)` : v]);
    }
    rows.push(
      ['Оружие', `${s.weapon.name} (дальн. ${s.weapon.range})`],
      ['Левая рука', s.left ? `${s.left.name}${s.left.n > 1 ? ' ×' + s.left.n : ''}` : '—'],
      ['Одежда', s.clothes ? `${s.clothes.names.join(', ')}` : '—'],
      ['Броня (сумма)', s.armor],
      ['Вес', `${(s.weight / 1000).toFixed(1)} / ${(s.maxWeight / 1000).toFixed(1)} кг`],
      ['Деньги', s.money + ' фер.'],
      ['Рюкзак', s.bag.length ? s.bag.map(b => `${b.name}${b.n > 1 ? ' ×' + b.n : ''}`).join(', ') : 'пусто'],
      ['Состояния', Object.entries(s.effects).filter(([, v]) => v > 0).map(([k, v]) => ({ drunk: 'опьянение', stun: 'оглушение', bleed: 'кровотечение', blind: 'слепота' }[k] + ' ' + v)).join(', ') || '—'],
      ['Шок после смерти', s.shock ? 'да (ОД и броня −⅓)' : '—'],
      ['Убито тварей', s.kills]
    );
    // 0.14.4: те же данные, разложенные по блокам «досье» (интерфейс показывает блоки; rows оставлены для совместимости)
    const pick = (...names) => names.map(n => rows.find(r => r[0] === n)).filter(Boolean);
    const skillRows = rows.filter(r => Object.keys(s.skills).some(k => r[0] === (SKILL_NAMES[k] || 'Навык ' + k)));
    const groups = [
      { id: 'personal', title: 'Личные данные', rows: [['Имя', s.name], ['Уровень', `${s.lvl} (${s.xp}% до следующего)`], ['Звание', s.rank?.name || '—'], ['Семья', s.faction?.name || '—'], ['Рейтинг в Семье', s.rating]] },
      { id: 'main', title: 'Основные характеристики', rows: pick('Здоровье', 'Очки действий (ОД)', 'Сила', 'Ловкость', 'Выносливость', 'Мозг') },
      { id: 'skills', title: 'Боевые навыки', rows: skillRows },
      { id: 'gear', title: 'Экипировка', rows: [...pick('Оружие', 'Левая рука', 'Одежда', 'Броня (сумма)', 'Вес', 'Деньги'), ['Сумка', `${s.bagUsed} / ${s.bagCapacity} мест`], ...pick('Рюкзак')] },
      { id: 'states', title: 'Состояния', rows: pick('Состояния', 'Шок после смерти') },
      { id: 'stats', title: 'Статистика', rows: [...pick('Убито тварей'), ['Боёв', c.battles || 0]] }
    ];
    // Навыки для вкладки «Умения»: значение и откуда бонусы (Семья, вещи, перки) — из bonusSources, ничего нового не считаем
    const src = this.bonusSources(c), perkName = (id) => PERKS[id]?.name || 'перк ' + id;
    const skillDetails = Object.entries(s.skills).map(([k, v]) => {
      const key = 'b_skill' + k;
      const bonuses = src.filter(b => b.values?.[key]).map(b => ({ source: b.source, name: b.source === 'перк' ? perkName(b.perkId) : b.source === 'вещь' ? (BONUSES[b.bonusId]?.name || 'вещь') : (b.name || b.source), value: b.values[key] }));
      return { id: Number(k), name: SKILL_NAMES[k] || 'Навык ' + k, title: SKILL_TITLES[k] || SKILL_NAMES[k], value: v, bonuses, total: +(v + bonuses.reduce((a, b) => a + b.value, 0)).toFixed(2) };
    });
    return { rows, groups, skillDetails, quest: s.quest, factionId: s.faction?.id ?? 0, sexId: s.sexId, rank: s.rank };
  }
}
