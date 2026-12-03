import { BALANCE } from '../../data/balance.js';
import { RULES } from '../../data/original/rules.js';

// FormulaEngine — ВСЕ математические расчёты игры в одном месте.
//
// Формулы — ОРИГИНАЛА «Города без надежд»: battle.pm, GAME/Init.pm, TestGame.pm, com_building_*.pm
// (сверены с проверенным переносом php_game: CombatFormulaCalculator, LevelStatCalculator,
// DerivedStatsCalculator, HealthCalculator, ShopPriceCalculator, PawnPriceCalculator).
// Константы — data/original/rules.js. Временные значения (где оригинал не найден) — data/balance.js, помечены ⚠.
//
// Каждый расчёт записывается в журнал (trace): входные параметры → результат.
// Журнал попадает в ответ API (поле debug.formulas) и показывается в режиме отладки.
// Ни один другой модуль не должен сам считать урон, шансы, цены или уровни.
const pow = (b, e) => Math.max(0, b) ** e;
const int = (x) => Math.trunc(x);
const r4 = (x) => +(+x).toFixed(4);

export class FormulaEngine {
  constructor(rng, balance = BALANCE, rules = RULES) {
    this.rng = rng;
    this.b = balance;
    this.R = rules;
    this.version = 'original:' + balance.version;
    this.traces = [];
  }

  _t(formula, inputs, result, quiet) {
    if (!quiet) this.traces.push({ formula, inputs, result });
    return result;
  }

  takeTraces() {
    const t = this.traces;
    this.traces = [];
    return t;
  }

  // ---------- персонаж (LevelStatCalculator, DerivedStatsCalculator) ----------
  // skills — объект {1..18}; start — стартовые характеристики [сила, ловкость, выносл., мозг].
  levelAndStats(skills, start, quiet) {
    const s = (k) => skills[k] || 0, C = this.R.character;
    const sum = (ids) => ids.reduce((a, k) => a + s(k), 0);
    const combatRaw = sum(C.combatSkills) / 10 - 4.5, appliedRaw = sum(C.appliedSkills) / 10 - 4.5;
    const combat = int(combatRaw), applied = int(appliedRaw);
    let level, stats, branch;
    if (!C.alternativeLevel || combatRaw >= appliedRaw) {
      level = combat; branch = 'combat';
      stats = [
        start[0] + (s(1) / 2 + s(2) / 4 + s(5) / 4) / 4,
        start[1] + (s(3) / 2 + s(2) / 4 + s(4) / 4) / 4,
        start[2] + (s(6) / 2 + s(5) / 4 + s(7) / 4) / 4,
        start[3] + (s(8) / 2 + s(4) / 4 + s(7) / 4 + s(13) / 2) / 4
      ];
    } else {
      level = applied; branch = 'applied';
      stats = [
        start[0] + (s(14) / 2 + s(11) / 4 + s(12) / 4) / 4,
        start[1] + (s(15) / 2 + s(10) / 4 + s(17) / 4) / 4,
        start[2] + (s(16) / 2 + s(12) / 4 + s(11) / 4) / 4,
        start[3] + (s(9) / 2 + s(10) / 4 + s(17) / 4 + s(18) / 2) / 4
      ];
    }
    const progress = (branch === 'combat' ? combatRaw : appliedRaw) - level;
    return this._t('levelAndStats', { combatRaw: r4(combatRaw), appliedRaw: r4(appliedRaw) }, { level, branch, progress: r4(progress), stats: stats.map(r4) }, quiet);
  }

  maxHp({ con, level, bonus = 0 }, quiet) {
    return this._t('maxHp', { con: r4(con), level, bonus }, Math.max(1, int(bonus + con * 6 * (1 + level / 20))), quiet);
  }
  maxAp({ dex, level, bonus = 0 }, quiet) {
    return this._t('maxAp', { dex: r4(dex), level, bonus }, int(10 + dex + bonus + level / 3), quiet);
  }
  hpPerTick({ con, level }, quiet) {
    return this._t('hpPerTick', { con: r4(con), level }, int(con * (1 + level / 150) * this.R.character.hpRegenCoefficient), quiet);
  }
  // Броня игрока (CombatFormulaCalculator::playerArmor) — процент и «безусловная» часть.
  playerArmor({ baseArmor, level, armorSkill, bonus = 0, armorLevel = 0, weaponLevel = 0 }, quiet) {
    const delta = Math.max(-25, armorLevel - weaponLevel);
    const eff = baseArmor * ((level + 225) / 300) * ((armorSkill + 200) / 300) * (1 + Math.min(1, delta / 75)) + bonus;
    return this._t('playerArmor', { baseArmor, level, armorSkill: r4(armorSkill) }, { percent: r4(Math.max(0, Math.min(eff, 90))), flat: r4(Math.max(eff - 50, 0)) }, quiet);
  }
  mobArmor({ armor, armorFlat = 0 }, quiet) {
    return this._t('mobArmor', { armor, armorFlat }, { percent: Math.trunc(Math.min(97, armor)), flat: Math.trunc(Math.min(90, armorFlat)) }, quiet);
  }

  // ---------- бой (battle.pm) ----------
  evasion({ mask, dex, luck, level, bonus = 0 }, quiet) {
    const v = Math.min((pow(mask, 0.6) + pow(dex, 0.6) + pow(luck, 0.5)) * (1 + (35 + level) / 150) + bonus, 166);
    return this._t('evasion', { mask: r4(mask), dex: r4(dex), luck: r4(luck), level, bonus }, r4(Math.min(95, Math.min(v, 60) + pow(v - 60, 0.75))), quiet);
  }
  // newbieShield: моб ниже 10 уровня против бойца, у которого меньше 10 боёв, — меткость = % его здоровья
  // («чем юзеру больнее, тем попадаем кривее», battle.pm:629-635).
  accuracy({ skill, dex, level, attackAcc = 1, skillBonus = 0, weaponAcc = 0, newbieShield = null }, quiet) {
    const mult = Math.min(((200 + dex) / 300) * ((175 + level) / 250), 2);
    let raw = Math.min((50 + (skill || 5) + skillBonus) * mult + weaponAcc, 500) * attackAcc;
    if (newbieShield) raw = 100 * newbieShield.hp / Math.max(1, newbieShield.maxHp);
    const acc = Math.min(raw, 100) + pow(raw - 100, 0.8);
    return this._t('accuracy', { skill: r4(skill), skillBonus, weaponAcc, dex: r4(dex), level, attackAcc }, { accuracy: r4(acc), overflow: r4(pow(acc - 150, 0.7)) }, quiet);
  }
  rangeCoefficient({ skillId, distance, weaponRange }, quiet) {
    const C = this.R.combat;
    let v;
    if (weaponRange <= 0) v = 0;
    else if (C.contactSkills.includes(skillId)) {
      v = distance <= weaponRange * 0.8 ? C.contactHitCoefficient
        : C.contactHitCoefficient * Math.max(0, 1 - (distance - weaponRange * 0.8) / (weaponRange * 0.2 + 0.3));
    } else {
      v = Math.max(0.01, C.distantHitCoefficient * Math.sin(1.5 * (3.1415 / 50 + 3.1415 * distance / (2 * weaponRange))));
      if (weaponRange * 1.5 < distance) v = 0;
    }
    return this._t('rangeCoefficient', { skillId, distance, weaponRange }, r4(v), quiet);
  }
  hitChance({ range, accuracy, overflow, evasion }, quiet) {
    const p = Math.min(0.9, Math.max(0, range * ((accuracy / 100) * (1 - evasion / 100) + overflow / 100)));
    return this._t('hitChance', { range, accuracy, overflow, evasion }, r4(p), quiet);
  }
  critChance({ luck, weaponCrit = 0, attackCrit = 0 }, quiet) {
    const raw = weaponCrit + attackCrit + luck / 5;
    return this._t('critChance', { luck: r4(luck), attackCrit, weaponCrit }, r4(Math.min(0.9, (Math.min(50, raw) + pow(raw - 50, 0.85)) / 100)), quiet);
  }
  rollHit(chance) {
    const roll = this.rng.next();
    return this._t('rollHit', { chance, roll: r4(roll) }, roll < chance);
  }
  rollCrit(chance) {
    const roll = this.rng.next();
    return this._t('rollCrit', { chance, roll: r4(roll) }, roll < chance);
  }
  // Урон: max = урон оружия × бонус атаки; min зависит от навыка (и силы в контактном бою).
  // Бонусы (game.bonus): b_m_weapon_dam — множитель урона оружия, b_weapon_dam — прибавка, skillBonus — b_skillN.
  damageRange({ weaponDam, attackDam = 1, ammoDam = 0, skillId, skill, str, isMob, multBonus = 0, addBonus = 0, skillBonus = 0 }, quiet) {
    const max = Math.max(0, (weaponDam * (1 + multBonus) + addBonus + ammoDam) * attackDam);
    let f = (skill + skillBonus) / 150;
    if (!isMob && this.R.combat.contactSkills.includes(skillId)) f *= str / 70;
    const min = Math.max(0, Math.min(f * max, max * 0.9));
    return this._t('damageRange', { weaponDam, attackDam, skillId, skill: r4(skill), skillBonus, str: r4(str), isMob: !!isMob }, { min: r4(min), max: r4(max) }, quiet);
  }
  rollDamage({ min, max }) {
    const roll = this.rng.next();
    return this._t('rollDamage', { min, max, roll: r4(roll) }, r4(roll * (max - min) + min));
  }
  // Броня: обычный удар режется процентом и «безусловной» частью; крит — только безусловной.
  mitigate({ damage, armorPercent, armorFlat, crit, targetIsMob }) {
    let after;
    if (crit) {
      const eat = targetIsMob ? armorFlat : Math.min(85, pow(armorFlat - 16, 0.88));
      after = Math.max(1, damage - damage * eat / 100);
    } else {
      const p = damage * (1 - Math.min(100, Math.max(0, armorPercent)) / 100);
      after = Math.max(p * 0.45, p - armorFlat * 2);
    }
    after = Math.max(0, after);
    return this._t('mitigate', { damage, armorPercent, armorFlat, crit: !!crit }, { damage: Math.round(after), absorbed: r4(Math.min(damage - after, crit ? 500 : 1000)) });
  }
  // Лечение бутылкой (навык 6 «Метаболизм»): max = «урон» бутылки, min = навык/150 × max.
  drinkHeal({ itemDam, skill6, hp, maxHp }) {
    const max = Math.max(0, itemDam), min = Math.min(skill6 / 150 * max, max * 0.9);
    const roll = this.rng.next();
    const v = Math.round(roll * (max - min) + min);
    return this._t('drinkHeal', { itemDam, skill6: r4(skill6), roll: r4(roll) }, Math.max(0, Math.min(v, maxHp - hp)));
  }

  // ---------- рост навыков ----------
  levelDelta(opp, own) { const D = this.R.combat.levelDelta; return Math.max(0, Math.min(2 * D, opp - own + D)); }
  _slowdown(level) {
    const C = this.R.combat;
    return level >= C.expSlowdownLevel ? C.expSlowdownBase ** Math.max(level - C.expSlowdownLevel + 1, 1) : 1;
  }
  // Пирамида навыков: самый развитый боевой навык растёт быстрее остальных (SKILL_RANK_MULTIPLIERS).
  pyramid(skills, skillId) {
    const C = this.R.character, list = C.combatSkills.map(k => [k, skills[k] || 0]).sort((a, b) => b[1] - a[1]);
    const rank = list.findIndex(([k]) => k === skillId);
    return C.skillRankMultipliers[Math.max(0, rank)] ?? C.skillRankMultipliers.at(-1);
  }
  noobMultiplier(level) { const C = this.R.character; return level < C.noobLevelExclusive ? C.noobExperienceMultiplier : 1; }
  skillGain({ damage, oppLevel, ownLevel, luck, current, pyramid, skillId }) {
    const delta = this.levelDelta(oppLevel, ownLevel), den = 3 * (current - 4) * (current - 3);
    let v = 0;
    if (damage && current < this.R.character.maxSkill && delta && den > 0 && pyramid > 0) {
      let slow = this._slowdown(ownLevel);
      if (skillId === 13) slow *= 2;
      v = Math.min(Math.abs(damage * delta * luck / 100) * pyramid / (den * slow), 1);
    }
    return this._t('skillGain', { damage, oppLevel, ownLevel, skillId, current: r4(current), pyramid }, r4(v));
  }
  armorSkillGain({ absorbed, attackerLevel, defenderLevel, luck, current, pyramid }) {
    const den = 3 * (current - 4) * (current - 3);
    let v = 0;
    if (absorbed > 0 && current < this.R.character.maxSkill && den > 0 && defenderLevel - attackerLevel <= 10) {
      v = Math.min(Math.max(absorbed * (100 / current) * luck / 100, 0) * pyramid / (den * this._slowdown(defenderLevel)), 1);
    }
    return this._t('armorSkillGain', { absorbed, attackerLevel, defenderLevel, current: r4(current) }, r4(v));
  }
  evasionSkillGain({ range, attackerLevel, defenderLevel, luck, current, pyramid }) {
    const den = 5 * (current - 4) * (current - 3), delta = this.levelDelta(attackerLevel, defenderLevel);
    let v = 0;
    if (range > 0 && defenderLevel >= 10 && current < this.R.character.maxSkill && den > 0 && pyramid > 0 && delta) {
      v = Math.min(Math.max(0, range * 30 * delta * luck / 100 * pyramid) / (den * this._slowdown(defenderLevel)), 1);
    }
    return this._t('evasionSkillGain', { range, attackerLevel, defenderLevel, current: r4(current) }, r4(v));
  }

  // Смерть: каждый боевой навык больше 15 теряет 0.05 (меньше после 70 уровня) — HealthCalculator::applyDeathPenalty.
  deathPenalty({ level }) {
    const C = this.R.character, d = level - C.deathSkillCostLessFrom;
    const mult = d > 0 ? Math.max(0.3, 1 - d * C.deathSkillCostLessCoefficient) : 1;
    return this._t('deathPenalty', { level }, r4(C.deathSkillCostBase * mult));
  }
  respawnHp(maxHp) {
    return this._t('respawnHp', { maxHp, share: this.b.defeat.respawnHpShare }, Math.ceil(maxHp * this.b.defeat.respawnHpShare));
  }

  // ---------- добыча (game.mob_drop_item: p — вероятность) ----------
  rollDrop(itemId, chance) {
    const roll = this.rng.next();
    return this._t('rollDrop', { itemId, chance, roll: r4(roll) }, roll < chance);
  }
  dropCount([min, max]) { return this._t('dropCount', { min, max }, this.rng.int(min, max)); }

  // ---------- экономика (ShopPriceCalculator, PawnPriceCalculator) ----------
  // До 15 уровня цена не зависит от запасов магазина; дальше — зависит (запасы пока не моделируются).
  shopPrice({ cost, costType = 0, tradeSkill, level, quantity = 1 }, quiet) {
    const E = this.R.economy, skill = Math.min(E.shopSkillCap, Math.max(0, tradeSkill));
    const fixed = (costType & 2) !== 0;
    const unit = fixed ? cost : E.shopPriceMultiplier * cost * (E.shopSkillNumerator / (100 + skill));
    return this._t('shopPrice', { cost, costType, tradeSkill: r4(tradeSkill), level, quantity }, Math.max(1, int(int(unit * quantity))), quiet);
  }
  pawnPrice({ cost, heap, tradeSkill, quantity = 1 }, quiet) {
    const E = this.R.economy, skill = Math.min(E.shopSkillCap, Math.max(0, tradeSkill));
    const base = heap ? int(cost) : int(0.99 + cost);
    const unit = E.pawnPriceMultiplier * base * (100 + skill) / 100;
    return this._t('pawnPrice', { cost, heap: !!heap, tradeSkill: r4(tradeSkill), quantity }, int(unit * (heap ? quantity : 1)), quiet);
  }
  hospitalCost({ maxHp, hp, level }, quiet) {
    const c = int((maxHp - hp) * 0.2 + 1);
    return this._t('hospitalCost', { maxHp, hp, level }, level <= 10 ? int(c / 2 + 0.5) : c, quiet);
  }
}
