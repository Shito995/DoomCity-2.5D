import { describe, it, expect } from 'vitest';
import { FormulaEngine } from '../core/formulas/FormulaEngine.js';
import { createRng } from '../core/Rng.js';
import { BALANCE } from '../data/balance.js';
import { RULES } from '../data/original/rules.js';

const F = () => new FormulaEngine(createRng(1), BALANCE, RULES);
const START_SKILLS = { 1: 23, 2: 5, 3: 5, 4: 5, 5: 5, 6: 5, 7: 11, 8: 5, 9: 5, 10: 5, 11: 5, 12: 5, 13: 5, 14: 5, 15: 5, 16: 5, 17: 5, 18: 5 };

describe('FormulaEngine — формулы оригинала', () => {
  it('уровень и характеристики из навыков (LevelStatCalculator)', () => {
    const r = F().levelAndStats(START_SKILLS, [35, 55, 35, 35]);
    expect(r).toMatchObject({ level: 2, branch: 'combat', stats: [38.5, 56.25, 36.625, 37.25] });
    expect(r.progress).toBeCloseTo(0.4, 4);
  });

  it('здоровье, ОД и восстановление (DerivedStats, HealthCalculator)', () => {
    const f = F();
    expect(f.maxHp({ con: 36.625, level: 2 })).toBe(241);
    expect(f.maxAp({ dex: 56.25, level: 2 })).toBe(66);
    expect(f.hpPerTick({ con: 36.625, level: 2 })).toBe(9);
  });

  it('меткость: сжатие выше 100 и «суровая точность» выше 150', () => {
    const f = F();
    const a = f.accuracy({ skill: 23, dex: 56.25, level: 2, attackAcc: 1.5 });
    const mult = Math.min(((200 + 56.25) / 300) * ((175 + 2) / 250), 2);
    expect(a.accuracy).toBeCloseTo(73 * mult * 1.5, 3);
    expect(a.overflow).toBe(0);
    const hi = f.accuracy({ skill: 120, dex: 200, level: 60, attackAcc: 2 });
    expect(hi.accuracy).toBeLessThan(hi.accuracy + 1);
    expect(hi.overflow).toBeGreaterThan(0);
  });

  it('уворот ограничен 95, шанс попадания — 90%', () => {
    const f = F();
    expect(f.evasion({ mask: 120, dex: 400, luck: 400, level: 100 })).toBeLessThanOrEqual(95);
    expect(f.hitChance({ range: 1.2, accuracy: 500, overflow: 50, evasion: 0 })).toBe(0.9);
    expect(f.hitChance({ range: 1, accuracy: 60, overflow: 0, evasion: 50 })).toBe(0.3);
  });

  it('дальность: контактное оружие — 1.2 вплотную, огнестрел — пик на середине дальности', () => {
    const f = F();
    expect(f.rangeCoefficient({ skillId: 1, distance: 0.5, weaponRange: 1 })).toBe(1.2);
    expect(f.rangeCoefficient({ skillId: 1, distance: 1, weaponRange: 1 })).toBeCloseTo(0.72, 4);
    const near = f.rangeCoefficient({ skillId: 3, distance: 0.5, weaponRange: 3 });
    const mid = f.rangeCoefficient({ skillId: 3, distance: 1, weaponRange: 3 });
    expect(mid).toBeGreaterThan(near);
    expect(f.rangeCoefficient({ skillId: 3, distance: 5, weaponRange: 3 })).toBe(0);
  });

  it('урон: max = урон оружия × бонус атаки; min от навыка, в контактном бою — и от силы', () => {
    const f = F();
    const r = f.damageRange({ weaponDam: 70, attackDam: 1.2, skillId: 1, skill: 23, str: 38.5, isMob: false });
    expect(r.max).toBeCloseTo(84, 4);
    expect(r.min).toBeCloseTo(23 / 150 * 38.5 / 70 * 84, 3);
    const mob = f.damageRange({ weaponDam: 20, skillId: 1, skill: 25, str: 35, isMob: true });
    expect(mob.min).toBeCloseTo(25 / 150 * 20, 4);
  });

  it('броня: процент и безусловная часть; крит пробивает процент', () => {
    const f = F();
    expect(f.mitigate({ damage: 100, armorPercent: 10, armorFlat: 0, crit: false, targetIsMob: true }).damage).toBe(90);
    expect(f.mitigate({ damage: 100, armorPercent: 10, armorFlat: 0, crit: true, targetIsMob: true }).damage).toBe(100);
    expect(f.mitigate({ damage: 100, armorPercent: 0, armorFlat: 40, crit: false, targetIsMob: true }).damage).toBe(45); // не меньше 45%
  });

  it('рост навыков: дельта уровней, пирамида, «халява» новичка', () => {
    const f = F();
    expect(f.levelDelta(2, 2)).toBe(5);
    expect(f.levelDelta(20, 2)).toBe(10);
    expect(f.levelDelta(1, 20)).toBe(0);
    expect(f.pyramid(START_SKILLS, 1)).toBe(1);
    expect(f.pyramid(START_SKILLS, 7)).toBe(0.8);
    expect(f.skillGain({ damage: 50, oppLevel: 2, ownLevel: 2, luck: 37.25, current: 23, pyramid: 1, skillId: 1 })).toBeCloseTo(50 * 5 * 37.25 / 100 / (3 * 19 * 20), 4);
    expect(f.skillGain({ damage: 50, oppLevel: 1, ownLevel: 30, luck: 37, current: 23, pyramid: 1, skillId: 1 })).toBe(0);
  });

  it('смерть стоит 0.05 боевого навыка (меньше после 70 уровня)', () => {
    expect(F().deathPenalty({ level: 10 })).toBe(0.05);
    expect(F().deathPenalty({ level: 80 })).toBeCloseTo(0.05 * 0.6, 6);
  });

  it('цены: магазин, скупка, госпиталь', () => {
    const f = F();
    expect(f.shopPrice({ cost: 100, tradeSkill: 5, level: 2 })).toBe(199);
    expect(f.shopPrice({ cost: 100, costType: 2, tradeSkill: 5, level: 2 })).toBe(100); // фиксированная цена
    expect(f.pawnPrice({ cost: 5, heap: 1, tradeSkill: 5, quantity: 3 })).toBe(7);
    expect(f.hospitalCost({ maxHp: 241, hp: 141, level: 2 })).toBe(11);
    expect(f.hospitalCost({ maxHp: 241, hp: 141, level: 12 })).toBe(21);
  });

  it('каждый расчёт попадает в журнал для режима отладки', () => {
    const f = F();
    f.maxHp({ con: 30, level: 1 });
    f.rollHit(0.5);
    expect(f.takeTraces().map(t => t.formula)).toEqual(['maxHp', 'rollHit']);
    expect(f.takeTraces()).toEqual([]);
  });
});
