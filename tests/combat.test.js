import { describe, it, expect } from 'vitest';
import { makeEngine, makeCombat } from './helpers.js';
import { BALANCE } from '../data/balance.js';
import { RULES } from '../data/registry.js';

// mob_id 4 — «Крыса» (60 hp, броня 5, «Зубы крысы» 1003, атака 501 «Укус крысы» 20 ОД).
const rat = (id, hp = 60) => ({ id, type: 4, hp });
const playUntil = (ce, cb, char, plan, rounds = 30) => { let ev = []; for (let k = 0; k < rounds && !cb.result; k++) { try { plan(); } catch { /* ОД кончились */ } ev = ce.endTurn(cb, char).events; } return ev; };

describe('Поле боя оригинала: 10×7, дробные координаты', () => {
  it('поле 10×7, бойцы на дробных координатах, дистанция евклидова', () => {
    const { engine } = makeEngine();
    const { cb, ce, char } = makeCombat(engine, [rat('a')], { distance: 3 });
    const v = ce.view(cb, char);
    expect(v.field).toMatchObject({ w: 10, h: 7 });
    expect(v.units[0]).toMatchObject({ x: 2, y: 3.5 });
    expect(v.units[1].distance).toBeCloseTo(3, 3);
  });

  it('без заданной дистанции: боец ниже 5 уровня — твари появляются рядом (com_battle.pm:838)', () => {
    const { engine } = makeEngine(3);
    const { cb, ce } = makeCombat(engine, [rat('a'), rat('b')], { distance: null });
    const p = ce.player(cb);
    for (const u of ce.alive(cb)) { expect(u.x).toBeLessThanOrEqual(p.x + 1e-9); expect(p.x - u.x).toBeLessThanOrEqual(3); }
  });

  it('[+] подходит на 1 единицу, шаг по направлению — тоже 1; ОД = MOVE_AP 30', () => {
    const { engine } = makeEngine();
    const { cb, ce, char } = makeCombat(engine, [rat('a')], { distance: 4 });
    ce.approach(cb, char, { targetId: 'a' });
    let v = ce.view(cb, char);
    expect(v.apUsed).toBe(30);
    expect(v.planPos.x).toBeCloseTo(3, 3);
    ce.cancelLast(cb, char);
    ce.move(cb, char, { angle: 90 });
    v = ce.view(cb, char);
    expect(v.planPos).toEqual({ x: 2, y: 4.5 });
    expect(ce.player(cb).y).toBe(3.5); // до выполнения боец на месте
  });
});

describe('Раунд: планирование ОД и порядок выполнения (battle.pm:180-215)', () => {
  it('ОД бойца по формуле оригинала, «Отменить последнее» возвращает ОД', () => {
    const { engine } = makeEngine();
    const { cb, ce, char } = makeCombat(engine, [rat('a')]);
    const v = ce.view(cb, char);
    expect(v).toMatchObject({ round: 1, phase: 'player', ap: 66, maxAp: 66, apUsed: 0, plan: [], targetId: 'a', roundSeconds: 120 });
    ce.wait(cb, char); ce.approach(cb, char, { targetId: 'a' });
    ce.cancelLast(cb, char);
    expect(ce.view(cb, char).apUsed).toBe(10);
    expect(() => ce.approach(cb, char, { targetId: 'a' }) && ce.approach(cb, char, { targetId: 'a' })).toThrow('Недостаточно ОД');
  });

  it('атака ставится в план без проверки дальности (как в оригинале): вне досягаемости коэффициент 0 — промах', () => {
    const { engine } = makeEngine(2);
    const { cb, ce, char } = makeCombat(engine, [rat('a')], { distance: 5 });
    ce.attack(cb, char, { attackSlot: 1 });
    const ev = ce.endTurn(cb, char).events.find(e => e.type === 'attack' && e.attackerId === 'player');
    expect(ev.calc.range).toBe(0);
    expect(ev.chance).toBe(0);
    expect(ev.hit).toBe(false);
  });

  it('цена действия ±10% и сортировка всех действий по шкале «потрачено ОД / максимум ОД»', () => {
    const { engine } = makeEngine(5);
    const { cb, ce, char } = makeCombat(engine, [rat('a')], { distance: 0.5 });
    ce.attack(cb, char, { attackSlot: 1 }); ce.attack(cb, char, { attackSlot: 1 });
    const evs = ce.endTurn(cb, char).events.filter(e => e.speed);
    for (const e of evs) expect(e.cost / e.ap).toBeGreaterThanOrEqual(0.9 - 1e-9), expect(e.cost / e.ap).toBeLessThanOrEqual(1.1 + 1e-9);
    const speeds = evs.map(e => e.speed[1]);
    expect(speeds).toEqual([...speeds].sort((a, b) => a - b));
    expect(evs.some(e => e.attackerId === 'a') && evs.some(e => e.attackerId === 'player')).toBe(true);
  });

  it('удар: меткость → дальность → уворот → шанс → крит → урон → броня; расчёт в событии', () => {
    const { engine } = makeEngine(3);
    const { cb, ce, char } = makeCombat(engine, [rat('a', 500)], { distance: 0.7 });
    ce.attack(cb, char, { attackSlot: 1 });
    const ev = ce.endTurn(cb, char).events.find(e => e.type === 'attack' && e.attackerId === 'player');
    expect(ev.calc).toMatchObject({ distance: 0.7, weaponRange: 1, range: 1.2, skillId: 1 });
    expect(ev.calc.max).toBeCloseTo(84, 3);                 // Нож «Крысорез» 70 × «Порезать» 1.2
    expect(ev.calc.armor).toEqual({ percent: 5, flat: 0 }); // броня крысы
    const traced = engine.F.takeTraces().map(t => t.formula);
    expect(traced).toEqual(expect.arrayContaining(['rangeCoefficient', 'accuracy', 'evasion', 'hitProbability', 'criticalProbability', 'maximumDamage', 'minimumDamage', 'mobArmor']));
  });

  it('ИИ мобов: до 3 шагов подхода, затем атаки, пока хватает ОД (max(10, 10 + ловкость) = 80)', () => {
    const { engine } = makeEngine(8);
    const { cb, ce, char } = makeCombat(engine, [rat('a')], { distance: 5 });
    const evs = ce.endTurn(cb, char).events.filter(e => e.attackerId === 'a' || e.unitId === 'a');
    const moves = evs.filter(e => e.type === 'move').length;
    expect(moves).toBeGreaterThan(0);
    expect(moves).toBeLessThanOrEqual(2); // 80 ОД: 2 шага по 30, на атаку (20) остаётся
    expect(ce.unit(cb, 'a').apMax).toBe(80);
  });
});

describe('Оружие, патроны, руки, бутылки, износ', () => {
  it('пистолет: каждый выстрел тратит патрон; перезарядка из рюкзака (30 ОД)', () => {
    const { engine } = makeEngine();
    const c = engine.char;
    engine.inv.give(c, engine.inv.item(37)); c.clip = 1; c.clipAmmo = 84; c.bag = { 84: 3 };
    const { cb, ce, char } = makeCombat(engine, [rat('a')], { distance: 1.5 });
    ce.attack(cb, char, { attackSlot: 1 });
    expect(() => ce.attack(cb, char, { attackSlot: 1 })).toThrow('боеприпасов');
    ce.reload(cb, char);
    expect(ce.view(cb, char)).toMatchObject({ apUsed: 19 + 30, weapon: { clip: 1, clipMax: 1, ammo: 2 } });
    ce.endTurn(cb, char);
    expect(char.clip).toBe(1);        // выстрел + зарядка
    expect(char.bag[84]).toBe(2);
  });

  it('износ: удар ножом тратит 1 прочности (weaponStateCost), броня изнашивается от полученного урона', () => {
    const { engine } = makeEngine(6);
    const { cb, ce, char } = makeCombat(engine, [rat('a', 5000)], { distance: 0.5 });
    ce.player(cb).hp = ce.player(cb).maxHp = 99999;        // чтобы боец не умер за время проверки
    const st = char.weaponState;
    let hits = 0;
    for (let k = 0; k < 6; k++) { ce.attack(cb, char, { attackSlot: 1 }); ce.attack(cb, char, { attackSlot: 1 }); hits += ce.endTurn(cb, char).events.filter(e => e.type === 'attack' && e.attackerId === 'player' && e.damage > 0).length; }
    expect(char.weaponState).toBe(st - hits);
    expect(Object.values(char.wearState).some(v => v < 30)).toBe(true);
  });

  it('«Бухнуть»: бутылку надо взять в левую руку (30 ОД), атака на себя (35 ОД) лечит и пьянит', () => {
    const { engine } = makeEngine(4);
    engine.char.bag = { 94: 2 }; engine.char.hp = 50;
    const { cb, ce, char } = makeCombat(engine, [rat('a')], { distance: 6 });
    ce.useMedkit(cb, char);
    expect(ce.view(cb, char).apUsed).toBe(65);
    const r = ce.endTurn(cb, char);
    const h = r.events.find(e => e.type === 'heal');
    expect(h.amount).toBeGreaterThan(0);
    expect(char.left).toBe(94);
    expect(char.bag[94]).toBe(1);
    expect(char.drunk).toBeGreaterThan(0);
  });

  it('состояния от атак (кровотечение у «Укуса крысы»), кровотечение отнимает здоровье в конце раунда и спадает', () => {
    const { engine } = makeEngine(11);
    engine.char.battles = 50;
    const { cb, ce, char } = makeCombat(engine, [rat('a', 9999), rat('b', 9999), rat('c', 9999)], { distance: 0.5 });
    ce.player(cb).hp = ce.player(cb).maxHp = 99999;
    let saw = false;
    for (let k = 0; k < 40 && !cb.result && !saw; k++) { const e = ce.endTurn(cb, char).events; saw = e.some(x => x.type === 'attack' && x.effects?.bleed > 0); }
    expect(saw).toBe(true);
  });
});

describe('Побег, смерть, рост навыков', () => {
  it('побег (ba=5): только при нетронутых ОД; выход через 3 раунда, всё это время по бойцу бьют', () => {
    const { engine } = makeEngine(9);
    const { cb, ce, char } = makeCombat(engine, [rat('a')], { distance: 8 });
    ce.wait(cb, char);
    expect(() => ce.flee(cb, char)).toThrow('не потрачены ОД');
    ce.cancelLast(cb, char);
    ce.flee(cb, char);
    expect(cb.result).toBe(null);
    ce.endTurn(cb, char);
    expect(cb.result).toBe(null);
    ce.endTurn(cb, char);
    expect(cb.result).toBe('fled');
  });

  it('рост навыка копится в бою и записывается в конце; ночью ×2', () => {
    const { engine, clock } = makeEngine(12);
    clock.t = new Date(2026, 0, 1, 14).getTime();
    const before = engine.char.skills[1];
    const { cb, ce, char } = makeCombat(engine, [rat('a')], { distance: 0.5 });
    playUntil(ce, cb, char, () => { ce.attack(cb, char, { attackSlot: 1 }); ce.attack(cb, char, { attackSlot: 1 }); });
    expect(cb.result).toBe('win');
    expect(cb.loot.night).toBe(1);
    expect(char.skills[1]).toBeCloseTo(before + cb.loot.skillsAwarded[1], 4);
    expect(char.skills[1]).toBeGreaterThan(before);
  });

  it('добыча по game.mob_drop_item; опыта и денег за тварь нет', () => {
    const { engine } = makeEngine(3);
    const { cb, ce, char } = makeCombat(engine, [rat('a', 1)], { distance: 0.5 });
    const money = char.money;
    playUntil(ce, cb, char, () => ce.attack(cb, char, { attackSlot: 1 }));
    expect(cb.result).toBe('win');
    expect(char.money).toBe(money);
    expect(engine.F.takeTraces().filter(t => t.formula === 'rollDrop').map(t => t.inputs.itemId)).toEqual([5000, 5007, 5006]);
  });

  it('после таймера (120 с) планировать нельзя, закончить ход можно', () => {
    const { engine, clock } = makeEngine();
    const { cb, ce, char } = makeCombat(engine, [rat('a')]);
    clock.t += (RULES.combat.roundSecondsPve + 1) * 1000;
    expect(() => ce.wait(cb, char)).toThrow('Время');
    expect(() => ce.endTurn(cb, char)).not.toThrow();
  });
});

describe('GameEngine: бой в мире', () => {
  const POP_CHUNK = [54, -3];
  it('смерть в бою с мобами (CombatService::finishBattle): навыки НЕ теряются, здоровье 0, шок, точка возрождения', () => {
    const { engine: g } = makeEngine(8);
    const m = g.monstersIn(...POP_CHUNK)[0];
    g.char.hp = 3; g.char.battles = 50;
    const skills = { ...g.char.skills };
    g.startCombat({ monsterId: m.id, playerPos: { x: m.x, z: m.z + 1.4 } });
    let res;
    for (let k = 0; k < 40 && !g.combat.result; k++) res = g.combatAction('endTurn');
    expect(g.combat.result).toBe('lose');
    const d = res.events.find(e => e.type === 'defeat');
    expect(d).toMatchObject({ skillLoss: 0, hp: 0, lostItems: [] });
    expect(d.shockSeconds).toBeGreaterThan(0);
    expect(g.char.skills[1]).toBeGreaterThanOrEqual(skills[1]);
    expect(g.char.hp).toBe(0);
    expect(g.char.location).toMatchObject({ cx: 53, cy: -2 });
    expect(g.getPlayer().shock).toBe(true);
    g.finishCombat();
    expect(() => g.startCombat({ monsterId: g.monstersIn(...POP_CHUNK)[0].id, playerPos: { x: 0, z: 0 } })).toThrow('без сознания');
  });

  it('убитые твари заменяются новыми через заданное время', () => {
    const { engine: g, clock } = makeEngine(9);
    for (const x of g.monstersIn(...POP_CHUNK)) { const m = g.monsters.get(x.id); m.dead = true; m.diedAt = clock.t; }
    expect(g.monstersIn(...POP_CHUNK).length).toBe(0);
    clock.t += 30 * 1000;
    g.tick();
    expect(g.monstersIn(...POP_CHUNK).length).toBeGreaterThan(0);
  });

  it('режим тестирования: любой из 248 мобов, любое оружие, дистанция; настоящий персонаж не меняется', async () => {
    const { engine: g } = makeEngine(1);
    const info = (await g.labInfo()).lab;
    expect(info.mobs).toHaveLength(248);
    expect(info.attacks).toBe(124);
    const real = structuredClone(g.char);
    const r = await g.labStartCombat({ mobs: [{ mobId: 36, count: 2 }], weapon: 40, bag: { 86: 20 }, skills: { 3: 60 }, distance: 2.5, seed: 7 });
    expect(r.combat.units.filter(u => u.kind === 'monster').map(u => u.name)).toEqual(['Боевой пёс Мародёров 1', 'Боевой пёс Мародёров 2']);
    expect(r.combat.weapon).toMatchObject({ id: 40, clip: 1 });
    for (let k = 0; k < 30 && !g.combat.result; k++) { try { g.combatAction('attack', { attackSlot: 1 }); g.combatAction('reload'); } catch { /* */ } g.combatAction('endTurn'); }
    g.finishCombat();
    expect(g.char.skills).toEqual(real.skills);
    expect(g.char.weapon).toBe(real.weapon);
  });
});

describe('2.5D: бойцы не стоят в одной точке (BALANCE.combat.minSeparation, не из оригинала)', () => {
  const minGap = (cb) => { let m = Infinity; const a = cb.units.filter(u => u.hp > 0 && !u.escaped);
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) m = Math.min(m, Math.hypot(a[i].x - a[j].x, a[i].y - a[j].y)); return m; };

  it('при появлении вплотную, при подходе тварей и шагах игрока зазор не меньше minSeparation', () => {
    const sep = BALANCE.combat.minSeparation;
    expect(sep).toBeGreaterThan(0);
    for (const seed of [1, 2, 3, 4, 5]) {
      const { engine } = makeEngine(seed);
      engine.char.skills[1] = 0; engine.chars.recalc(engine.char);          // уровень < 5 — твари появляются вплотную (com_battle.pm:838)
      const { cb, ce, char } = makeCombat(engine, [rat('a', 9999), rat('b', 9999), rat('c', 9999), rat('d', 9999), rat('e', 9999)], { distance: null });
      expect(minGap(cb)).toBeGreaterThanOrEqual(sep - 1e-9);
      for (let r = 0; r < 6 && !cb.result; r++) {
        const t = cb.units.find(u => u.kind === 'monster' && u.hp > 0);
        try { ce.approach(cb, char, { targetId: t.id }); ce.approach(cb, char, { targetId: t.id }); } catch { /* ОД */ }
        ce.endTurn(cb, char);
        ce.player(cb).hp = ce.player(cb).maxHp;
        expect(minGap(cb)).toBeGreaterThanOrEqual(sep - 1e-9);
      }
    }
  });

  it('план «после шагов» тоже не ставит игрока на тварь', () => {
    const { engine } = makeEngine(2);
    const { cb, ce, char } = makeCombat(engine, [rat('a')], { distance: 1.5 });
    ce.approach(cb, char, { targetId: 'a' }); ce.approach(cb, char, { targetId: 'a' });
    const s = ce.view(cb, char), a = cb.units.find(u => u.id === 'a');
    expect(Math.hypot(s.planPos.x - a.x, s.planPos.y - a.y)).toBeGreaterThanOrEqual(BALANCE.combat.minSeparation - 1e-9);
  });
});
