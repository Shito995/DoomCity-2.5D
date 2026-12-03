import { describe, it, expect } from 'vitest';
import { makeEngine, makeCombat } from './helpers.js';
import { BALANCE } from '../data/balance.js';

const rat = (id, x, z, hp = 18) => ({ id, type: 600141, hp, x, z }); // 600141 — Крыса

describe('CombatEngine: раунд = планирование ОД + выполнение (как в оригинале)', () => {
  it('бой начинается в раунде 1, план пуст, ОД полные, цель выбрана', () => {
    const { engine } = makeEngine();
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -3)]);
    const v = ce.view(cb, char);
    expect(v).toMatchObject({ round: 1, phase: 'player', ap: 100, apUsed: 0, plan: [], targetId: 'a' });
    expect(v.grid.n).toBe(BALANCE.combat.gridSize);
    expect(v.reachable.length).toBeGreaterThan(0);
  });

  it('действия только планируются: позиция и здоровье не меняются до «Закончить ход»', () => {
    const { engine } = makeEngine();
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -5.6)]);
    const p = ce.player(cb), start = { i: p.i, j: p.j }, hp = cb.units[1].hp;
    ce.approach(cb, char, { targetId: 'a' });
    ce.approach(cb, char, { targetId: 'a' });
    expect({ i: p.i, j: p.j }).toEqual(start);
    const v = ce.view(cb, char);
    expect(v.apUsed).toBe(20);
    expect(v.ap).toBe(80);
    expect(v.plan.map(a => a.type)).toEqual(['step', 'step']);
    expect(v.units[1].distance).toBe(cheb(v.planPos, v.units[1]));
    expect(cb.units[1].hp).toBe(hp);
  });

  it('«Отменить последнее» убирает действие и возвращает ОД', () => {
    const { engine } = makeEngine();
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -4)]);
    ce.wait(cb, char);
    ce.approach(cb, char, { targetId: 'a' });
    ce.cancelLast(cb, char);
    expect(ce.view(cb, char).plan.map(a => a.type)).toEqual(['wait']);
    expect(ce.view(cb, char).apUsed).toBe(10);
    ce.cancelLast(cb, char);
    expect(() => ce.cancelLast(cb, char)).toThrow('Нечего отменять');
  });

  it('проверки атаки при планировании: патроны → ОД → дальность', () => {
    const { engine } = makeEngine();
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -4.2)]);
    expect(() => ce.attack(cb, char, { attackIndex: 0 })).toThrow('Слишком далеко');
    ce.approach(cb, char, { targetId: 'a' });
    ce.approach(cb, char, { targetId: 'a' });
    for (let k = 0; k < 4; k++) ce.attack(cb, char, { attackIndex: 0 }); // 20 + 4×20 = 100
    expect(() => ce.attack(cb, char, { attackIndex: 0 })).toThrow('Нет ОД');
  });

  it('обрез: план учитывает патроны в магазине и перезарядку', () => {
    const { engine } = makeEngine();
    engine.char.weapon = 2000041; engine.char.clip = 2; engine.char.ammo = 3;
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -3)]);
    ce.attack(cb, char, { attackIndex: 1 });               // дуплет: 2 патрона
    expect(() => ce.attack(cb, char, { attackIndex: 0 })).toThrow('Нет патронов');
    ce.reload(cb, char);
    ce.attack(cb, char, { attackIndex: 0 });
    expect(ce.view(cb, char).weapon).toMatchObject({ clip: 1, ammo: 1 });
    expect(char.clip).toBe(2); // до выполнения раунда реальный магазин не тронут
  });

  it('«Закончить ход»: план выполняется, твари ходят, начинается новый раунд с полными ОД', () => {
    const { engine } = makeEngine(5);
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -5.6)]);
    ce.wait(cb, char);
    const r = ce.endTurn(cb, char);
    const types = r.events.map(e => e.type);
    expect(types[0]).toBe('turnEnd');
    expect(types).toContain('wait');
    expect(types).toContain('move');
    expect(types).toContain('roundSummary');
    expect(types.at(-1)).toBe('roundStart');
    expect(cb.round).toBe(2);
    expect(ce.view(cb, char)).toMatchObject({ ap: 100, plan: [] });
  });

  it('если цель отошла или погибла — действие не выполняется, ОД всё равно потрачены', () => {
    const { engine } = makeEngine(7);
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -1.4)]);
    ce.attack(cb, char, { attackIndex: 0 });
    cb.units[1].i += 3; // «тварь отбежала» до выполнения
    const r = ce.endTurn(cb, char);
    expect(r.events.find(e => e.type === 'fail')).toMatchObject({ unitId: 'player', reason: 'Слишком далеко' });
  });

  it('атака считает шанс по формулам меткости и уворота', () => {
    const { engine } = makeEngine(3);
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -1.4)]);
    ce.attack(cb, char, { attackIndex: 0 });
    const r = ce.endTurn(cb, char);
    const atk = r.events.find(e => e.type === 'attack' && e.attackerId === 'player');
    expect(atk.chance).toBeGreaterThan(0);
    expect(atk.chance).toBeLessThanOrEqual(BALANCE.combat.hit.maxChance);
    const traced = engine.F.takeTraces().map(t => t.formula);
    expect(traced).toEqual(expect.arrayContaining(['accuracy', 'evasion', 'hitChance', 'rollHit']));
  });

  it('убийство: деньги, опыт, счётчик, победа', () => {
    const { engine } = makeEngine(3);
    engine.char.str = 100;
    engine.char.stats = { dex: 400, vit: 400, skill: 400, mask: 400 }; // гарантированное попадание
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -1.4, 1)]);
    ce.attack(cb, char, { attackIndex: 0 });
    const types = ce.endTurn(cb, char).events.map(e => e.type);
    expect(types).toEqual(expect.arrayContaining(['death', 'victory']));
    expect(cb.result).toBe('win');
    expect(char.kills).toBe(1);
    expect(char.xp).toBe(10); // Крыса: 10 опыта
  });

  it('сбежать можно, только пока не потрачены ОД', () => {
    const { engine } = makeEngine();
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -3)]);
    ce.wait(cb, char);
    expect(() => ce.flee(cb, char)).toThrow('не потрачены ОД');
    ce.cancelLast(cb, char);
    ce.flee(cb, char);
    expect(cb.result).toBe('fled');
  });

  it('после истечения таймера планировать нельзя, но закончить ход можно', () => {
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
      ce.approach(cb, char, { targetId: 'a' });
      return ce.endTurn(cb, char).events.map(e => e.type + (e.damage ?? ''));
    };
    expect(run(1.4)).toEqual(run(3));
  });
});

describe('GameEngine: бой в мире', () => {
  it('нельзя драться с несуществующей тварью', () => {
    const { engine: g } = makeEngine();
    expect(() => g.startCombat({ monsterId: 'nope', playerPos: { x: 0, z: 0 } })).toThrow('не найден');
  });

  it('поражение: потеря денег, возрождение у бара, тварь восстанавливается', () => {
    const { engine: g } = makeEngine(8);
    const m = g.monstersIn(0, 1)[0];
    g.char.hp = 1; g.char.money = 100;
    g.char.stats = { dex: 1, vit: 1, skill: 1, mask: 1 }; // не увернуться
    g.startCombat({ monsterId: m.id, playerPos: { x: m.x, z: m.z + 1.4 } });
    let res;
    for (let k = 0; k < 15 && !g.combat.result; k++) res = g.combatAction('endTurn');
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

function cheb(a, b) { return Math.max(Math.abs(a.i - b.i), Math.abs(a.j - b.j)); }
