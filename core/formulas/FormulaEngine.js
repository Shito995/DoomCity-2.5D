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
    return this._t('levelUpGains', { lvl }, { maxHp: p.hpPerLevel, str: p.strPerLevel });
  }

  // ---------- очки действий ----------
  moveCost(steps, quiet) {
    return this._t('moveCost', { steps }, steps * this.b.ap.moveCost, quiet);
  }

  // ---------- бой ----------
  hitChance({ attacker, ranged, distance }, quiet) {
    const h = this.b.combat.hit;
    let c;
    if (attacker === 'player') c = ranged ? Math.max(h.playerRangedMin, h.playerRangedBase - h.rangedFalloff * distance) : h.playerMelee;
    else c = ranged ? Math.max(h.monsterRangedMin, h.monsterRangedBase - h.rangedFalloff * distance) : h.monsterMelee;
    return this._t('hitChance', { attacker, ranged, distance }, +c.toFixed(4), quiet);
  }
  rollHit(chance) {
    const roll = this.rng.next();
    return this._t('rollHit', { chance, roll: +roll.toFixed(4) }, roll < chance);
  }
  rollCrit() {
    const roll = this.rng.next();
    const chance = this.b.combat.critChance;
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
