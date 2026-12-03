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

  it('боевая математика — в combatMath.js (сверка с PHP — tests/parity.test.js); через calc попадает в журнал', () => {
    const f = F();
    expect(f.calc('evasion', 5, 56.25, 37.25, 2)).toBeCloseTo(24.873355745355564, 12); // значение из php_game
    expect(f.takeTraces()).toEqual([{ formula: 'evasion', inputs: [5, 56.25, 37.25, 2], result: f.quiet('evasion', 5, 56.25, 37.25, 2) }]);
  });

  it('пирамида навыков (CombatExperienceCalculator): место среди боевых навыков, до 15 ур. ×5, b_exp_speed', () => {
    const f = F();
    expect(f.pyramid(START_SKILLS, 1, 2)).toBe(5);
    expect(f.pyramid(START_SKILLS, 7, 2)).toBe(0.8 * 5);
    expect(f.pyramid(START_SKILLS, 1, 20)).toBe(1);
    expect(f.pyramid(START_SKILLS, 1, 20, 0.5)).toBe(1.5);
    expect(f.pyramid(START_SKILLS, 9, 2)).toBe(1);          // прикладной навык: без ×5
  });

  it('шок после смерти и ночной множитель', () => {
    const f = F();
    expect(f.deathShockSeconds({ con: 36.6, level: 2 })).toBeCloseTo((111 - 36.6) * 1 * 0.5, 6);
    expect(f.deathShockSeconds({ con: 36.6, level: 20 })).toBeCloseTo((111 - 36.6) * 4 * 0.5, 6);
    expect(f.nightMultiplier(new Date(2026, 0, 1, 3))).toBe(2);
    expect(f.nightMultiplier(new Date(2026, 0, 1, 12))).toBe(1);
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
    f.calc('distance', 0, 0, 3, 4);
    expect(f.takeTraces().map(t => t.formula)).toEqual(['maxHp', 'distance']);
    expect(f.takeTraces()).toEqual([]);
  });
});
