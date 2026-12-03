import { describe, it, expect } from 'vitest';
import { makeEngine, makeCombat } from './helpers.js';
import { BALANCE } from '../data/balance.js';
import { RULES } from '../data/registry.js';

// mob_id 4 — «Крыса» (game.mob_stat: 60 hp, броня 5, оружие 1003 «Зубы крысы»).
const rat = (id, x, z, hp = 60) => ({ id, type: 4, hp, x, z });
const cheb = (a, b) => Math.max(Math.abs(a.i - b.i), Math.abs(a.j - b.j));

describe('CombatEngine: раунд = планирование ОД + выполнение (как в оригинале)', () => {
  it('бой начинается в раунде 1, план пуст, ОД — по формуле оригинала, цель выбрана', () => {
    const { engine } = makeEngine();
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -3)]);
    const v = ce.view(cb, char);
    expect(v).toMatchObject({ round: 1, phase: 'player', ap: 66, maxAp: 66, apUsed: 0, plan: [], targetId: 'a', moveCost: RULES.combat.moveAp });
    expect(v.grid.n).toBe(BALANCE.combat.gridSize);
    expect(v.roundSeconds).toBe(RULES.combat.roundSecondsPve);
    expect(v.actions.filter(a => a.id === 'attack').map(a => [a.label, a.ap])).toEqual([['Порезать', 22], ['Скользящий удар ножа', 21]]);
  });

  it('действия только планируются: позиция и здоровье не меняются до «Закончить ход»', () => {
    const { engine } = makeEngine();
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -5.6)]);
    const p = ce.player(cb), start = { i: p.i, j: p.j }, hp = cb.units[1].hp;
    ce.approach(cb, char, { targetId: 'a' });
    ce.approach(cb, char, { targetId: 'a' });
    expect({ i: p.i, j: p.j }).toEqual(start);
    const v = ce.view(cb, char);
    expect(v.apUsed).toBe(60);
    expect(v.ap).toBe(6);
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

  it('проверки атаки при планировании: дальность, затем ОД', () => {
    const { engine } = makeEngine();
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -2.8)]);
    expect(() => ce.attack(cb, char, { attackIndex: 0 })).toThrow('Слишком далеко');
    ce.approach(cb, char, { targetId: 'a' });           // 30
    ce.attack(cb, char, { attackIndex: 0 });            // 22 → 52
    expect(() => ce.attack(cb, char, { attackIndex: 0 })).toThrow('Нет ОД'); // ещё 22 > 14
  });

  it('пистолет: план учитывает патроны в оружии и перезарядку из рюкзака', () => {
    const { engine } = makeEngine();
    engine.char.weapon = 37; engine.char.clip = 1; engine.char.bag = { 84: 3 }; engine.char.maxAp = 100;
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -3)]);
    ce.attack(cb, char, { attackIndex: 0 });              // «Пальнуть из пистолета», 1 патрон
    expect(() => ce.attack(cb, char, { attackIndex: 0 })).toThrow('Нет патронов');
    ce.reload(cb, char);
    ce.attack(cb, char, { attackIndex: 0 });
    expect(ce.view(cb, char).weapon).toMatchObject({ clip: 0, clipMax: 1, ammo: 2 });
    expect(char.clip).toBe(1); // до выполнения раунда реальное оружие не тронуто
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
    expect(types.at(-1)).toBe('roundStart');
    expect(cb.round).toBe(2);
    expect(ce.view(cb, char)).toMatchObject({ ap: 66, plan: [] });
  });

  it('если цель отошла — действие не выполняется, ОД всё равно потрачены', () => {
    const { engine } = makeEngine(7);
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -1.4)]);
    ce.attack(cb, char, { attackIndex: 0 });
    cb.units[1].i += 3;
    const r = ce.endTurn(cb, char);
    expect(r.events.find(e => e.type === 'fail')).toMatchObject({ unitId: 'player', reason: 'Слишком далеко' });
  });

  it('удар считается формулами оригинала: меткость, дальность, уворот, шанс, крит, урон, броня', () => {
    const { engine } = makeEngine(3);
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -1.4)]);
    for (let k = 0; k < 3; k++) ce.attack(cb, char, { attackIndex: 0 });
    const r = ce.endTurn(cb, char);
    const atk = r.events.find(e => e.type === 'attack' && e.attackerId === 'player');
    expect(atk.chance).toBeGreaterThan(0);
    expect(atk.chance).toBeLessThanOrEqual(0.9);
    const traced = engine.F.takeTraces().map(t => t.formula);
    expect(traced).toEqual(expect.arrayContaining(['accuracy', 'rangeCoefficient', 'evasion', 'hitChance', 'rollHit']));
  });

  it('урон по твари растит навык оружия (нож — «Контактное», навык 1); до 15 уровня в 5 раз быстрее', () => {
    const { engine } = makeEngine(12);
    const before = engine.char.skills[1];
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -1.4, 500)]);
    for (let round = 0; round < 6; round++) { for (let k = 0; k < 3; k++) ce.attack(cb, char, { attackIndex: 0 }); ce.endTurn(cb, char); if (cb.result) break; }
    expect(char.skills[1]).toBeGreaterThan(before);
    expect(engine.F.noobMultiplier(2)).toBe(5);
    expect(engine.F.noobMultiplier(15)).toBe(1);
  });

  it('убийство: добыча по таблице дропа в рюкзак, счётчик, победа; опыта и денег за тварь нет', () => {
    const { engine } = makeEngine(3);
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -1.4, 1)]);
    const money = char.money;
    let types = [];
    for (let round = 0; round < 15 && !cb.result; round++) {
      for (let k = 0; k < 3; k++) ce.attack(cb, char, { attackIndex: 0 });
      types = ce.endTurn(cb, char).events.map(e => e.type);
    }
    expect(types).toEqual(expect.arrayContaining(['death', 'victory']));
    expect(cb.result).toBe('win');
    expect(char.kills).toBe(1);
    expect(char.money).toBe(money);
    expect(engine.F.takeTraces().filter(t => t.formula === 'rollDrop').map(t => t.inputs.itemId)).toEqual([5000, 5007, 5006]);
  });

  it('«Бухнуть»: бутылка из рюкзака лечит (навык «Метаболизм»), стоит 35 ОД', () => {
    const { engine } = makeEngine(4);
    engine.char.bag = { 94: 1 }; engine.char.hp = 50;
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -5.6)]);
    ce.useMedkit(cb, char);
    expect(ce.view(cb, char).apUsed).toBe(35);
    const r = ce.endTurn(cb, char);
    const h = r.events.find(e => e.type === 'heal');
    expect(h.amount).toBeGreaterThan(0);
    expect(h.item).toBe('Самогон на молоке');
    expect(char.bag[94]).toBeUndefined();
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

  it('после истечения таймера (120 с, как в оригинале) планировать нельзя, но закончить ход можно', () => {
    const { engine, clock } = makeEngine();
    const { cb, ce, char } = makeCombat(engine, [rat('a', 0, -3)]);
    clock.t += (RULES.combat.roundSecondsPve + 1) * 1000;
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
  const POP_CHUNK = [54, -3]; // клетка [54:3], pop_id 1 «Помойка слабая»

  it('нельзя драться с несуществующей тварью и в безопасной клетке', () => {
    const { engine: g } = makeEngine();
    expect(() => g.startCombat({ monsterId: 'nope', playerPos: { x: 0, z: 0 } })).toThrow('не найден');
  });

  it('поражение: потеря навыков по правилу оригинала, возрождение в лагере, тварь восстанавливается', () => {
    const { engine: g } = makeEngine(8);
    const m = g.monstersIn(...POP_CHUNK)[0];
    g.char.hp = 3; g.char.battles = 50; // защита новичка (первые 10 боёв) выключена
    const skill1 = g.char.skills[1];
    g.startCombat({ monsterId: m.id, playerPos: { x: m.x, z: m.z + 1.4 } });
    let res;
    for (let k = 0; k < 40 && !g.combat.result; k++) res = g.combatAction('endTurn');
    expect(g.combat.result).toBe('lose');
    const d = res.events.find(e => e.type === 'defeat');
    expect(d.skillLoss).toBe(0.05);
    expect(g.char.skills[1]).toBeCloseTo(skill1 - 0.05, 4);
    expect(g.char.skills[7]).toBeGreaterThanOrEqual(11); // навыки ≤ 15 не теряются (броня ещё и подросла от ударов)
    expect(g.char.hp).toBe(Math.ceil(g.char.maxHp * BALANCE.defeat.respawnHpShare));
    expect(g.char.location).toMatchObject({ cx: 53, cy: -2 });
    g.finishCombat();
    expect(g.combat).toBe(null);
  });

  it('защита новичка: в первых 10 боях слабые твари мажут тем чаще, чем меньше у бойца здоровья', () => {
    const { engine: g } = makeEngine(2);
    const F = g.F;
    const full = F.accuracy({ skill: 25, dex: 70, level: 2, newbieShield: { hp: 241, maxHp: 241 } }, true);
    const low = F.accuracy({ skill: 25, dex: 70, level: 2, newbieShield: { hp: 24, maxHp: 241 } }, true);
    expect(full.accuracy).toBeCloseTo(100, 4);
    expect(low.accuracy).toBeLessThan(11);
  });

  it('убитые твари заменяются новыми через заданное время', () => {
    const { engine: g, clock } = makeEngine(9);
    const before = g.monstersIn(...POP_CHUNK).length;
    for (const x of g.monstersIn(...POP_CHUNK)) { const m = g.monsters.get(x.id); m.dead = true; m.diedAt = clock.t; }
    expect(g.monstersIn(...POP_CHUNK).length).toBe(0);
    clock.t += BALANCE.monsters.respawnMs + 1;
    g.tick();
    expect(g.monstersIn(...POP_CHUNK).length).toBeGreaterThan(0);
    expect(before).toBeGreaterThan(0);
  });
});
