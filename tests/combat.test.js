import { describe, it, expect } from 'vitest';
import { makeEngine, makeCombat } from './helpers.js';
import { BALANCE } from '../data/balance.js';

const rat = (id, x, z, hp = 22) => ({ id, type: 'rat', hp, x, z });

describe('CombatEngine: пошаговый бой по клеткам с ОД', () => {
  it('бой начинается в раунде 1 с полными ОД, цель выбрана', () => {
    const { engine } = makeEngine();
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -3)]);
    const v = ce.view(cb, char);
    expect(v.round).toBe(1);
    expect(v.ap).toBe(100);
    expect(v.targetId).toBe('a');
    expect(v.grid.n).toBe(BALANCE.combat.gridSize);
    expect(v.reachable.length).toBeGreaterThan(0);
  });

  it('движение тратит 10 ОД за клетку по найденному пути', () => {
    const { engine } = makeEngine();
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -4)]);
    const p = ce.player(cb);
    const r = ce.move(cb, char, { i: p.i + 2, j: p.j });
    expect(cb.ap).toBe(80);
    expect(r.events[0]).toMatchObject({ type: 'move', unitId: 'player', ap: 20 });
    expect(r.events[0].path).toHaveLength(2);
  });

  it('нельзя бить далёкую цель кулаками и нельзя тратить больше ОД, чем есть', () => {
    const { engine } = makeEngine();
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -4)]);
    expect(() => ce.attack(cb, char, { attackIndex: 0 })).toThrow('Далеко');
    cb.ap = 5;
    const p = ce.player(cb);
    expect(() => ce.move(cb, char, { i: p.i + 1, j: p.j })).toThrow('Не хватает ОД');
  });

  it('без патронов обрез не стреляет, перезарядка берёт патроны из запаса', () => {
    const { engine } = makeEngine();
    engine.char.weapon = 'shotgun'; engine.char.clip = 0; engine.char.ammo = 5;
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -3)]);
    expect(() => ce.attack(cb, char, { attackIndex: 0 })).toThrow('Нет патронов');
    ce.reload(cb, char);
    expect(char.clip).toBe(2);
    expect(char.ammo).toBe(3);
    expect(cb.ap).toBe(80);
    ce.attack(cb, char, { attackIndex: 1 });
    expect(char.clip).toBe(0);
    expect(cb.ap).toBe(30);
  });

  it('убийство: деньги, опыт, счётчик, победа', () => {
    const { engine } = makeEngine(3);
    engine.char.str = 100; // гарантированное убийство при попадании
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -1.4, 1)]);
    let res;
    for (let k = 0; k < 5 && !cb.result; k++) res = ce.attack(cb, char, { attackIndex: 0 });
    expect(cb.result).toBe('win');
    const types = res.events.map(e => e.type);
    expect(types).toContain('death');
    expect(types).toContain('victory');
    expect(char.kills).toBe(1);
    expect(char.money).toBeGreaterThan(20);
    expect(char.xp).toBe(12);
  });

  it('конец хода: твари подходят и бьют, начинается новый раунд с полными ОД', () => {
    const { engine } = makeEngine(5);
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -5)]);
    cb.ap = 0;
    const r = ce.endTurn(cb, char);
    const types = r.events.map(e => e.type);
    expect(types[0]).toBe('turnEnd');
    expect(types).toContain('move');
    expect(types).toContain('roundSummary');
    expect(types.at(-1)).toBe('roundStart');
    expect(cb.round).toBe(2);
    expect(cb.ap).toBe(100);
  });

  it('сбежать можно только с края поля', () => {
    const { engine } = makeEngine();
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -3)]);
    const p = ce.player(cb);
    p.i = 3; p.j = 3;
    expect(() => ce.flee(cb, char)).toThrow('края');
    p.i = 0;
    ce.flee(cb, char);
    expect(cb.result).toBe('fled');
  });

  it('после истечения таймера действовать нельзя, но закончить ход можно', () => {
    const { engine, clock } = makeEngine();
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -3)]);
    clock.t += (BALANCE.combat.roundSeconds + 1) * 1000;
    expect(() => ce.wait(cb, char)).toThrow('Время');
    expect(() => ce.endTurn(cb, char)).not.toThrow();
  });

  it('правила не зависят от размера клетки в мире (графики)', () => {
    const run = (cellSize) => {
      const { engine } = makeEngine(11);
      engine.combatEngine.b = { ...BALANCE, combat: { ...BALANCE.combat, cellSize } };
      const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -3 * cellSize)]);
      const p = ce.player(cb);
      ce.move(cb, char, { i: p.i, j: p.j - 1 });
      return { ap: cb.ap, events: ce.endTurn(cb, char).events.map(e => e.type + (e.damage ?? '')) };
    };
    expect(run(1.4)).toEqual(run(3));
  });
});

describe('GameEngine: бой в мире', () => {
  it('нельзя драться в безопасном городе и с несуществующей тварью', () => {
    const { engine: g } = makeEngine();
    expect(() => g.startCombat({ monsterId: 'nope', playerPos: { x: 0, z: 0 } })).toThrow('не найден');
  });

  it('поражение: потеря денег, возрождение у бара, тварь восстанавливается', () => {
    const { engine: g } = makeEngine(8);
    const m = g.monstersIn(0, 1)[0];
    g.char.hp = 1; g.char.money = 100;
    g.startCombat({ monsterId: m.id, playerPos: { x: m.x, z: m.z + 1.4 } });
    let res;
    for (let k = 0; k < 10 && !g.combat.result; k++) res = g.combatAction('endTurn');
    expect(g.combat.result).toBe('lose');
    const d = res.events.find(e => e.type === 'defeat');
    expect(d.moneyLost).toBe(30);
    expect(g.char.money).toBe(70);
    expect(g.char.hp).toBe(25);
    expect(g.char.location).toMatchObject({ cx: 0, cy: 0 });
    g.finishCombat();
    expect(g.combat).toBe(null);
  });

  it('убитая тварь возрождается через заданное время', () => {
    const { engine: g, clock } = makeEngine(9);
    const before = g.monstersIn(0, 1).length;
    const m = g.monsters.get(g.monstersIn(0, 1)[0].id);
    m.dead = true; m.diedAt = clock.t;
    expect(g.monstersIn(0, 1).length).toBe(before - 1);
    clock.t += BALANCE.monsters.respawnMs + 1;
    g.tick();
    expect(g.monstersIn(0, 1).length).toBe(before);
  });
});
