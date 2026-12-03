import { describe, it, expect } from 'vitest';
import { FormulaEngine } from '../core/formulas/FormulaEngine.js';
import { createRng } from '../core/Rng.js';
import { BALANCE } from '../data/balance.js';

const F = () => new FormulaEngine(createRng(1), BALANCE);

describe('FormulaEngine (тестовые формулы)', () => {
  it('опыт до уровня и ОД зависят от уровня', () => {
    const f = F();
    expect(f.xpToNext(1)).toBe(50);
    expect(f.xpToNext(3)).toBe(150);
    expect(f.maxAP(1)).toBe(100);
    expect(f.maxAP(4)).toBe(115);
  });

  it('цена передвижения: 10 ОД за клетку', () => {
    expect(F().moveCost(3)).toBe(30);
  });

  it('меткость, уворот и шанс попадания по формулам оригинала', () => {
    const f = F();
    const acc = f.accuracy({ skill: 30, dex: 20, vit: 20, level: 1, ranged: false });
    expect(acc).toBeCloseTo((30 ** 0.8 + 20 ** 0.7 + 20 ** 0.5 + 1) * 1.2 / 2, 1);
    const eva = f.evasion({ mask: 20, dex: 20, vit: 20, level: 1 });
    expect(eva).toBeCloseTo(20 ** 0.8 + 20 ** 0.7 + 20 ** 0.5 + 1, 1);
    expect(f.hitChance({ accuracy: 50, evasion: 50, targetLevel: 0 })).toBe(0.5);
    expect(f.hitChance({ accuracy: 500, evasion: 0, targetLevel: 1 })).toBe(0.9);
    expect(f.hitChance({ accuracy: 0, evasion: 500, targetLevel: 1 })).toBe(0);
  });

  it('дальний бой: точнее всего на середине дальности оружия', () => {
    const f = F();
    const mid = f.rangeFactor({ distance: 2, weaponRange: 4 });
    expect(mid).toBeGreaterThan(f.rangeFactor({ distance: 1, weaponRange: 4 }));
    expect(mid).toBeGreaterThan(f.rangeFactor({ distance: 4, weaponRange: 4 }));
  });

  it('урон игрока: база в пределах оружия + сила, крит умножает', () => {
    const f = F();
    for (let k = 0; k < 50; k++) {
      const d = f.playerDamage({ min: 3, max: 6, str: 2, crit: false });
      expect(d).toBeGreaterThanOrEqual(5);
      expect(d).toBeLessThanOrEqual(8);
    }
    const crit = f.playerDamage({ min: 10, max: 10, str: 0, crit: true });
    expect(crit).toBe(16);
  });

  it('броня снижает урон, но не меньше 1', () => {
    const f = F();
    expect(f.monsterDamage({ min: 2, max: 2, armor: 5 })).toBe(1);
    expect(f.monsterDamage({ min: 8, max: 8, armor: 2 })).toBe(6);
  });

  it('аптечка не лечит выше максимума', () => {
    const f = F();
    expect(f.medkitHeal({ hp: 45, maxHp: 50 })).toBe(5);
    expect(f.medkitHeal({ hp: 10, maxHp: 50 })).toBe(30);
  });

  it('поражение: теряется 30% денег, оживление с 50% здоровья', () => {
    const f = F();
    expect(f.defeatMoneyLoss(100)).toBe(30);
    expect(f.respawnHp(51)).toBe(26);
  });

  it('каждый расчёт пишется в журнал (для режима отладки), тихие — нет', () => {
    const f = F();
    f.maxAP(2); f.moveCost(1, true);
    const t = f.takeTraces();
    expect(t).toHaveLength(1);
    expect(t[0]).toEqual({ formula: 'maxAP', inputs: { lvl: 2 }, result: 105 });
    expect(f.takeTraces()).toHaveLength(0);
  });

  it('одинаковый seed даёт одинаковые броски', () => {
    const a = new FormulaEngine(createRng(99)), b = new FormulaEngine(createRng(99));
    for (let k = 0; k < 20; k++) expect(a.lootMoney([1, 100])).toBe(b.lootMoney([1, 100]));
  });
});
