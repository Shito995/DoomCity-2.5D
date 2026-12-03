import { BALANCE } from '../../data/balance.js';

// FormulaEngine — ВСЕ математические расчёты игры в одном месте.
//
// ⚠ Сейчас здесь ТЕСТОВЫЕ формулы (data/balance.js), а не формулы оригинала.
// Каждый расчёт записывается в журнал (trace): входные параметры → результат.
// Журнал попадает в ответ API (поле debug.formulas) и показывается в режиме отладки.
//
// Ни один другой модуль не должен сам считать урон, шансы, награды или расход ОД.
export class FormulaEngine {
  constructor(rng, balance = BALANCE) {
    this.rng = rng;
    this.b = balance;
    this.version = balance.version;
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

  // ---------- персонаж ----------
  xpToNext(lvl, quiet) {
    return this._t('xpToNext', { lvl }, lvl * this.b.player.xpPerLevel, quiet);
  }
  maxAP(lvl, quiet) {
    const a = this.b.ap;
    return this._t('maxAP', { lvl }, a.base + (lvl - 1) * a.perLevel, quiet);
  }
  levelUpGains(lvl) {
    const p = this.b.player;
    return this._t('levelUpGains', { lvl }, { maxHp: p.hpPerLevel, str: p.strPerLevel, stats: { ...p.statsPerLevel } });
  }

  // ---------- очки действий ----------
  moveCost(steps, quiet) {
    return this._t('moveCost', { steps }, steps * this.b.ap.moveCost, quiet);
  }

  // ---------- бой ----------
  // Меткость атакующего (черновик оригинала, test.pl).
  accuracy({ skill, dex, vit, level, attackAcc = 1, ranged, accBonus = 0 }, quiet) {
    const h = this.b.combat.hit;
    const mult = ranged ? h.rangedMult : h.meleeMult;
    const base = skill ** 0.8 + dex ** 0.7 + vit ** 0.5 + level ** 0.8;
    const v = Math.min(base * attackAcc * mult / 2 + Math.max(0, accBonus) ** 0.9, 500);
    return this._t('accuracy', { skill, dex, vit, level, attackAcc, ranged, accBonus }, +v.toFixed(2), quiet);
  }
  // Уворот цели (черновик оригинала, test.pl).
  evasion({ mask, dex, vit, level, evaBonus = 0 }, quiet) {
    const v = Math.min(mask ** 0.8 + dex ** 0.7 + vit ** 0.5 + level ** 0.8 + Math.max(0, evaBonus) ** 0.9, 500);
    return this._t('evasion', { mask, dex, vit, level, evaBonus }, +v.toFixed(2), quiet);
  }
  // Поправка дальнего боя от дистанции (черновик оригинала, accuracy.pl): лучше всего — на середине дальности.
  rangeFactor({ distance, weaponRange }, quiet) {
    const v = Math.max(0.01, this.b.combat.hit.distantPeak * Math.sin(1.5 * (Math.PI / 50 + Math.PI * distance / (2 * weaponRange))));
    return this._t('rangeFactor', { distance, weaponRange }, +v.toFixed(3), quiet);
  }
  // Вероятность попадания (черновик оригинала, test.pl).
  hitChance({ accuracy, evasion, targetLevel }, quiet) {
    const p = (0.5 - targetLevel / 240) + (accuracy - evasion) / 150;
    const v = Math.max(0, Math.min(this.b.combat.hit.maxChance, p));
    return this._t('hitChance', { accuracy, evasion, targetLevel }, +v.toFixed(4), quiet);
  }
  rollHit(chance) {
    const roll = this.rng.next();
    return this._t('rollHit', { chance, roll: +roll.toFixed(4) }, roll < chance);
  }
  rollCrit(bonus = 0) {
    const roll = this.rng.next();
    const chance = this.b.combat.critBase + bonus;
    return this._t('rollCrit', { chance, roll: +roll.toFixed(4) }, roll < chance);
  }
  playerDamage({ min, max, str, crit }) {
    const base = this.rng.int(min, max);
    let dmg = base + str;
    if (crit) dmg = Math.round(dmg * this.b.combat.critMult);
    return this._t('playerDamage', { min, max, str, crit, base, critMult: this.b.combat.critMult }, dmg);
  }
  monsterDamage({ min, max, armor }) {
    const base = this.rng.int(min, max);
    return this._t('monsterDamage', { min, max, armor, base }, Math.max(1, base - armor));
  }

  // ---------- лечение ----------
  medkitHeal({ hp, maxHp }) {
    return this._t('medkitHeal', { hp, maxHp, heal: this.b.medkit.heal }, Math.max(0, Math.min(this.b.medkit.heal, maxHp - hp)));
  }
  serviceHeal({ hp, maxHp, amount, full }) {
    const v = full ? maxHp - hp : Math.min(amount, maxHp - hp);
    return this._t('serviceHeal', { hp, maxHp, amount, full: !!full }, Math.max(0, v));
  }

  // ---------- награды ----------
  lootMoney([min, max]) {
    return this._t('lootMoney', { min, max }, this.rng.int(min, max));
  }
  lootAmmo([min, max]) {
    return this._t('lootAmmo', { min, max }, this.rng.int(min, max));
  }
  rollDrop(item, chance) {
    const roll = this.rng.next();
    return this._t('rollDrop', { item, chance, roll: +roll.toFixed(4) }, roll < chance);
  }

  // ---------- поражение ----------
  defeatMoneyLoss(money) {
    return this._t('defeatMoneyLoss', { money, share: this.b.defeat.moneyLossShare }, Math.floor(money * this.b.defeat.moneyLossShare));
  }
  respawnHp(maxHp) {
    return this._t('respawnHp', { maxHp, share: this.b.defeat.respawnHpShare }, Math.ceil(maxHp * this.b.defeat.respawnHpShare));
  }
}
