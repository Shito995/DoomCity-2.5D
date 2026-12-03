import { describe, it, expect } from 'vitest';
import { simulateNewbie } from '../tools/sim/newbieSim.mjs';

// Автоматическое прохождение новичка с 1 до 15 уровня только через GameAPI (без debug-методов).
// Отчёт по нескольким seed — docs/NEWBIE_SIM.md.
describe('Симуляция новичка 1 → 15 (регион острова Северный и Пустоши)', () => {
  for (const seed of [7, 11, 23]) {
    it(`seed ${seed}: доходит до 15 уровня, выполняет задания, не использует отладку`, async () => {
      const r = await simulateNewbie({ seed });
      console.log(JSON.stringify({ seed, level: r.level, fights: r.fights, deaths: r.deaths, quests: r.quests, ruins: r.ruins, tunnel: r.tunnel, hours: r.simHours, money: r.money, levels: r.levels, done: r.questTitles }));
      expect(r.level).toBe(15);
      expect(r.mustChooseFaction).toBe(true);       // на 15 уровне — выбор Семьи (как в оригинале)
      expect(r.debugCalls).toBe(0);
      expect(r.errors, JSON.stringify(r.errors)).toEqual([]);
      expect(r.quests).toBeGreaterThanOrEqual(5);
      expect(r.ruins).toBeGreaterThan(0);
      expect(r.tunnel).toBeGreaterThan(0);          // Пустоши за туннелем
    }, 300000);
  }
});
