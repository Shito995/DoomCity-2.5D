import { describe, it, expect } from 'vitest';
import ref from './fixtures/php-parity-010.json';
import { makeEngine } from './helpers.js';
import { RUINS } from '../data/registry.js';
import { FishingCalc } from '../core/systems/FishingSystem.js';

// Сверка с настоящим php_game (tools/parity/run-php-010.php): LabyrinthLayout, RepairCalculator, FishingCalculator.
const close = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

describe('Сверка 0.10 с php_game', () => {
  it('лабиринт: комната, выход, повороты и уровни назначения — на всех уровнях руин 499 и 507', () => {
    const { engine: g } = makeEngine();
    for (const row of ref.labyrinth) {
      const r = RUINS[row.bId];
      expect(g.ruins.room(r, row.level).infoId, `${row.bId}:${row.level}`).toBe(row.room);
      expect(g.ruins.hasExit(r, row.level)).toBe(row.exit);
      const t = g.ruins.transitions(r, row.level);
      expect(t.map(x => [x.ordinal, x.kind === 'exit' ? 1 : 2, x.kind === 'exit' ? null : x.infoId, x.target ?? null]))
        .toEqual(row.transitions.map(x => [x.ordinal, x.turn_type, x.turn_type === 1 ? null : x.desc_info_id, x.target_level]));
    }
  });

  it('ремонт: цена, монеты заданий и скидка за рейтинг', () => {
    const { engine: g } = makeEngine();
    for (const { in: [cost, state, max, rar, rating], out } of ref.repair) {
      const r = g.buildings.repairCost({ rating }, { cost, durability: max, isRare: rar }, state);
      expect([r.cost, r.quest]).toEqual([out.coin, out.quest]);
      expect(close(r.discount, out.discount)).toBe(true);
    }
  });

  it('рыбалка: 8 формул FishingCalculator', () => {
    for (const { in: a, out } of ref.fishing) {
      const mine = [FishingCalc.fishSize(a[0], a[1], a[2]), FishingCalc.lineBreakChance(a[3], a[4], a[5], a[6]), FishingCalc.biteSeconds(a[7], a[8], a[9], a[10], a[1] % 3 + 1),
        FishingCalc.terrainBreakChance(a[10], a[11], a[8], a[3], a[6]), FishingCalc.jerkForce(a[3], a[0], a[12]), FishingCalc.escapeChance(a[13], a[4]),
        FishingCalc.reelDistance(Math.max(0.1, a[3]), a[6], a[4], a[5]), FishingCalc.skillGain(a[5], a[7], a[6], a[0] + 0.5)];
      mine.forEach((v, i) => expect(close(v, out[i]), `формула ${i}: ${v} ≠ ${out[i]}`).toBe(true));
    }
  });
});
