import { PERKS, PERK_BUILDINGS, BONUSES, RULES, SKILL_NAMES, ALL_FACTIONS, BUILDINGS } from '../../data/registry.js';
import { GameError } from '../errors.js';

// Умения (перки) оригинала: game.perk + perk_need + perk_building.
// Очки умений — 1 за уровень, на изучение нужно 10 свободных (обучение, quest 101 шаг 18); изученные тратят по 10.
// Требования (perk_need): уровень, пол, Семья, рейтинг, навыки, характеристики, бои/победы/поражения, предыдущее умение,
// плата (ферры; респекты и монеты заданий — Online). Учат в постройках perk_building.
const STAT_NAMES = { 1: 'Сила', 2: 'Ловкость', 3: 'Выносливость', 4: 'Сообразительность' };
const STAT_KEYS = { 1: 'str', 2: 'dex', 3: 'con', 4: 'luck' };
export const BONUS_NAMES = {
  b_weapon_acc: 'Точность', b_weapon_crit: 'Шанс крита', b_weapon_dam: 'Урон', b_weapon_evan: 'Шанс уворота', b_weapon_heal: 'Бонус к лечению',
  b_weapon_range: 'Дальность', b_ap: 'Очки действия', b_attack_od: 'Трата ОД на атаку, %', b_move_od: 'Трата ОД на перемещение, %',
  b_m_weapon_dam: 'Бонус на урон', b_heal_round: 'Регенерация, ХП в раунд', b_armor: 'Броня', b_max_hp: 'Здоровье', b_drop: 'Шанс добычи',
  b_exp_speed: 'Скорость роста навыков', b_rating: 'Рейтинг', b_stat1: 'Сила', b_stat2: 'Ловкость', b_stat3: 'Выносливость', b_stat4: 'Сообразительность'
};
export const bonusLabel = (k) => BONUS_NAMES[k] || (k.startsWith('b_skill') ? SKILL_NAMES[k.slice(7)] || k : k);

export class PerkSystem {
  constructor({ characters, economy }) { Object.assign(this, { chars: characters, econ: economy }); }

  points(c) {
    const total = c.lvl * RULES.perks.pointsPerLevel;
    const used = (c.perks || []).length * RULES.perks.learnPoints;
    return { total, used, free: total - used };
  }

  whereTaught(perkId) {
    return Object.entries(PERK_BUILDINGS).filter(([, b]) => b.perks.includes(perkId)).map(([bId, b]) => ({ bId: Number(bId), name: b.name, cell: b.cell, here: !!BUILDINGS[bId] }));
  }

  // Требования с отметкой выполнено/нет — для экрана умений (perk_info.tmpl)
  requirements(c, p) {
    const n = p.need || {}, d = this.chars.derived(c), rows = [];
    const add = (text, ok, online = false) => rows.push({ text, ok, online });
    if (n.level) add(`Уровень ${n.level}`, c.lvl >= n.level);
    if (n.sexId) add(n.sexId === 1 ? 'Только для мужчин' : 'Только для женщин', c.sexId === n.sexId);
    if (n.factionId) add(`Семья: ${ALL_FACTIONS[n.factionId]?.name || n.factionId}`, c.factionId === n.factionId);
    if (n.rating) add(`Рейтинг в Семье ${n.rating}`, (c.rating || 0) >= n.rating);
    for (const [k, v] of Object.entries(n.skills || {})) add(`${SKILL_NAMES[k]} ${v}`, (c.skills[k] ?? 0) >= v);
    for (const [k, v] of Object.entries(n.stats || {})) add(`${STAT_NAMES[k]} ${v}`, (d.stats[STAT_KEYS[k]] ?? 0) >= v);
    if (n.battles) add(`Боёв ${n.battles}`, (c.battles || 0) >= n.battles);
    if (n.victories) add(`Убито врагов ${n.victories}`, (c.kills || 0) >= n.victories);
    if (n.defeats) add(`Поражений ${n.defeats}`, (c.defeats || 0) >= n.defeats);
    if (n.perkIdNeed) add(`Умение «${PERKS[n.perkIdNeed]?.name || n.perkIdNeed}»`, (c.perks || []).includes(n.perkIdNeed));
    add(`Свободных очков умений ${RULES.perks.learnPoints}`, this.points(c).free >= RULES.perks.learnPoints);
    if (n.coin) add(`Плата ${n.coin} фер.`, c.money >= n.coin);
    if (n.coinGold) add(`Плата ${n.coinGold} респ.`, false, true);
    if (n.coinQuest) add(`Плата ${n.coinQuest} монет заданий`, (c.questCoins || 0) >= n.coinQuest);
    return rows;
  }

  info(c, p) {
    const reqs = this.requirements(c, p), bonus = BONUSES[p.bonusId]?.values || {};
    const use = [];
    if (p.slotNeed) use.push(`Занят слот ${p.slotNeed === 111 ? 'любой руки' : p.slotNeed}`);
    if (p.skillNeed) use.push(`Вещь класса «${SKILL_NAMES[p.skillNeed]}»`);
    if (p.armorNeed) use.push(`Броня не менее ${p.armorNeed}`);
    if (p.healthNeed) use.push(`Здоровье не менее ${p.healthNeed}%`);
    return { perkId: p.perkId, name: p.name, about: p.short || '', active: !!p.active, rounds: p.rounds, coolDown: p.coolDown, branchId: p.branchId,
      learned: (c.perks || []).includes(p.perkId), canLearn: reqs.every(r => r.ok),
      requirements: reqs, use, bonus: Object.entries(bonus).map(([k, v]) => ({ key: k, label: bonusLabel(k), value: v })), taught: this.whereTaught(p.perkId) };
  }

  list(c) {
    return { points: this.points(c), perks: Object.values(PERKS).map(p => this.info(c, p)).sort((a, b) => b.learned - a.learned || b.canLearn - a.canLearn || a.perkId - b.perkId) };
  }

  // Изучение в постройке (perk_building.tmpl): условия, 10 очков, плата.
  learn(c, bId, perkId) {
    const p = PERKS[perkId];
    if (!p) throw new GameError('NO_PERK', 'Такого умения нет');
    if (!(PERK_BUILDINGS[bId]?.perks || []).includes(p.perkId)) throw new GameError('NOT_HERE', 'Здесь этому не учат');
    if ((c.perks || []).includes(p.perkId)) throw new GameError('LEARNED', 'Умение уже изучено');
    const reqs = this.requirements(c, p);
    const bad = reqs.find(r => !r.ok);
    if (bad) throw new GameError('PERK_CANT_LEARN', `Вы не можете выучить это умение: ${bad.text}${bad.online ? ' (Online)' : ''}`);
    if (p.need?.coin) this.econ.pay(c, p.need.coin);
    if (p.need?.coinQuest) c.questCoins -= p.need.coinQuest;
    c.perks = [...(c.perks || []), p.perkId];
    this.chars.recalc(c);
    return { perkId: p.perkId, name: p.name };
  }
}
