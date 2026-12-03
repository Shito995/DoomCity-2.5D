import { BALANCE } from '../../data/balance.js';
import { RULES } from '../../data/original/rules.js';
import * as M from './combatMath.js';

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
  playerArmor({ baseArmor, level, armorSkill, bonus = 0, armorLevel = 0, weaponLevel = 0, escaping = false, lazyRounds = 0, round = 1 }, quiet) {
    return this._t('playerArmor', { baseArmor, level, armorSkill: r4(armorSkill), bonus, armorLevel, weaponLevel },
      M.playerArmor(baseArmor, level, armorSkill, bonus, armorLevel, weaponLevel, escaping, lazyRounds, round), quiet);
  }

  // ---------- бой (battle.pm → php_game CombatFormulaCalculator → combatMath.js) ----------
  // Любая функция боевой математики вызывается через calc: результат попадает в журнал формул.
  calc(fn, ...args) { return this._t(fn, args, M[fn](...args)); }
  quiet(fn, ...args) { return M[fn](...args); }
  unit() { return this.rng.next(); }
  rollDrop(itemId, chance) {
    const roll = this.rng.next();
    return this._t('rollDrop', { itemId, chance, roll: r4(roll) }, roll < chance);
  }
  dropCount([min, max]) { return this._t('dropCount', { min, max }, this.rng.int(min, max)); }

  // ---------- рост навыков ----------
  // Пирамида навыков (CombatExperienceCalculator::pyramidMultiplier): место навыка среди боевых
  // (или прикладных) × (1 + b_exp_speed); боевые до 15 уровня — ×5 (NOOB_EXP_HALAVA).
  pyramid(skills, skillId, level = 99, expSpeed = 0) {
    const C = this.R.character;
    const branch = C.combatSkills.includes(skillId) ? C.combatSkills : C.appliedSkills.includes(skillId) ? C.appliedSkills : null;
    if (!branch) return 0;
    const values = branch.map(k => skills[k] || 0).sort((a, b) => b - a);
    const place = values.indexOf(skills[skillId] || 0);
    let m = (C.skillRankMultipliers[place] ?? C.skillRankMultipliers[9]) * (1 + expSpeed);
    if (this.R.combat.combatSkills.includes(skillId) && level < C.noobLevelExclusive) m *= C.noobExperienceMultiplier;
    return Math.max(0, m);
  }
  noobMultiplier(level) { const C = this.R.character; return level < C.noobLevelExclusive ? C.noobExperienceMultiplier : 1; }
  // Ночью (0–5 ч) рост боевых навыков удваивается (CombatExperienceCalculator::awardMultiplier).
  nightMultiplier(date) { const h = date.getHours(); return h >= 0 && h <= 5 ? 2 : 1; }
  // Шок после смерти (HealthCalculator::deathShockSeconds).
  deathShockSeconds({ con, bonusCon = 0, level }) {
    return this._t('deathShockSeconds', { con: r4(con), level }, Math.max(1, 111 - con - bonusCon) * Math.max(1, level / 5) * this.R.combat.deathShockCoefficient);
  }

  // Смерть: каждый боевой навык больше 15 теряет 0.05 (меньше после 70 уровня) — HealthCalculator::applyDeathPenalty.
  deathPenalty({ level }) {
    const C = this.R.character, d = level - C.deathSkillCostLessFrom;
    const mult = d > 0 ? Math.max(0.3, 1 - d * C.deathSkillCostLessCoefficient) : 1;
    return this._t('deathPenalty', { level }, r4(C.deathSkillCostBase * mult));
  }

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
