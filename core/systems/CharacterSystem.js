import { RULES, START_ITEMS, CATALOG, familyById, SKILL_NAMES, factionBonus } from '../../data/registry.js';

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
    weapon: null, wear: {}, bag: {}, clip: 0,
    kills: 0,
    quest: { idx: 0, taken: false, prog: 0 },
    location: { ...location },
    lvl: 0, maxHp: 1, maxAp: 0
  };
  for (const s of START_ITEMS) {
    const it = CATALOG[s.itemId];
    if (!it) continue;
    if (it.kind === 'weapon') c.weapon = it.id;
    else if (it.kind === 'armor') c.wear[it.slot] = it.id;
    else c.bag[it.id] = (c.bag[it.id] || 0) + 1;
  }
  return c;
}

// Характеристики персонажа: уровень и статы считаются из навыков (формулы оригинала).
export class CharacterSystem {
  constructor({ formulas, inventory, quests }) {
    this.F = formulas;
    this.inv = inventory;
    this.quests = quests;
  }

  // Сумма бонусов бойца (get_bonus оригинала). Пока источник один — бонус Семьи (game.bonus).
  // Бонусы вещей, перков и званий добавятся сюда же (0.10).
  bonuses(c) {
    const out = {};
    for (const set of [factionBonus(c.factionId)]) for (const [k, v] of Object.entries(set)) out[k] = (out[k] || 0) + v;
    return out;
  }

  // Пересчёт производных величин; вызывается после любого изменения навыков, вещей или Семьи.
  derived(c, quiet = true) {
    const ls = this.F.levelAndStats(c.skills, c.startStats, quiet);
    const b = this.bonuses(c), B = (k) => b[k] || 0;
    const str = ls.stats[0] + B('b_stat1'), dex = ls.stats[1] + B('b_stat2'), con = ls.stats[2] + B('b_stat3'), wit = ls.stats[3] + B('b_stat4');
    const level = ls.level + B('b_level');
    return {
      level: ls.level, progress: ls.progress, stats: { str, dex, con, wit }, bonus: b,
      maxHp: this.F.maxHp({ con, level, bonus: B('b_max_hp') }, quiet),
      maxAp: this.F.maxAp({ dex, level, bonus: B('b_ap') }, quiet),
      armor: this.F.playerArmor({ baseArmor: this.inv.armorBase(c), level, armorSkill: c.skills[7] + B('b_skill7'), bonus: B('b_armor') }, quiet)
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

  // Смерть: потеря части боевых навыков (как в оригинале).
  applyDeath(c) {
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
      armorValue: +d.armor.percent.toFixed(1),
      faction: f ? { id: f.factionId, name: f.name, color: f.color || null } : null,
      bonus: d.bonus,
      mustChooseFaction: this.mustChooseFaction(c),
      money: c.money, medkits: this.inv.drinkCount(c), ammo: this.inv.ammoCount(c, w), clip: c.clip,
      kills: c.kills,
      weapon: { id: w.id, name: w.name, range: w.range, clipMax: this.inv.clipMax(w) },
      armor: armor.length ? { names: armor.map(a => a.name), def: this.inv.armorBase(c) } : null,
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
      ['Одежда', s.armor ? `${s.armor.names.join(', ')} (броня ${s.armor.def})` : '—'],
      ['Деньги', s.money + ' 💰'],
      ['Рюкзак', s.bag.length ? s.bag.map(b => `${b.name}${b.n > 1 ? ' ×' + b.n : ''}`).join(', ') : 'пусто'],
      ['Убито тварей', s.kills]
    );
    return { rows, quest: s.quest };
  }
}
