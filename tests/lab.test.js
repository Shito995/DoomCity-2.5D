import { describe, it, expect } from 'vitest';
import { makeEngine } from './helpers.js';
import { verifyEvents } from '../core/combatVerifier.js';

describe('Режим тестирования боя и сверка с формулами оригинала', () => {
  it('каждый удар в бою пересчитывается формулами combatMath (сверенными с PHP) — расхождений нет', async () => {
    const { engine: g } = makeEngine(3);
    const r = await g.labSimulate({ mobs: [{ mobId: 4, count: 3 }], weapon: 31, distance: 2, seed: 5 }, 10);
    expect(r.sim.checked).toBeGreaterThan(50);
    expect(r.sim.problems).toEqual([]);
    expect(r.sim.win + r.sim.lose + r.sim.fled + r.sim.draw).toBe(10);
  });

  it('огнестрел с очередями и мобы посильнее: сверка тоже без расхождений', async () => {
    const { engine: g } = makeEngine(4);
    const info = (await g.labInfo()).lab;
    const auto = info.weapons.find(w => w.attacks.some(a => a.ammo > 1));
    expect(auto).toBeTruthy();
    const r = await g.labSimulate({ mobs: [{ mobId: 36, count: 2 }], weapon: auto.id, bag: Object.fromEntries(info.ammo.map(a => [a.id, 50])), skills: { [auto.skill]: 80, 2: 40 }, distance: 4, seed: 9 }, 6);
    expect(r.sim.checked).toBeGreaterThan(10);
    expect(r.sim.problems).toEqual([]);
  });

  it('сверщик находит подмену: искажённый урон выстрела ловится', async () => {
    const { engine: g } = makeEngine(5);
    await g.labStartCombat({ mobs: [{ mobId: 4, count: 1 }], weapon: 31, distance: 0.5, seed: 2 });
    let evs = [];
    for (let k = 0; k < 10 && !evs.some(e => e.type === 'attack' && e.hit && e.attackerId === 'player'); k++) {
      g.combatAction('attack', { attackSlot: 1 });
      evs = g.combatAction('endTurn').events;
    }
    const ev = evs.find(e => e.type === 'attack' && e.hit && e.attackerId === 'player');
    expect(verifyEvents([ev]).ok).toBe(true);
    ev.calc.shots.find(s => s.hit).x.damage += 1;
    expect(verifyEvents([ev]).ok).toBe(false);
  });
});
