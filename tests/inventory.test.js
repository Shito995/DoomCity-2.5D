import { describe, it, expect } from 'vitest';
import { makeEngine, memoryStorage } from './helpers.js';
import { LocalGameAdapter } from '../adapters/local/LocalGameAdapter.js';
import { RuinSystem } from '../core/systems/RuinSystem.js';
import { MOB_GROUPS, RULES } from '../data/registry.js';

const total = (g) => { const c = g.char; const n = (id) => (c.bag[id] || 0) + (c.storage?.[id]?.n || 0) + Object.values(g.locItems).flat().filter(x => x.itemId === id).reduce((s, x) => s + x.n, 0) + (c.auctLots || []).filter(l => l.itemId === id).reduce((s, l) => s + l.n, 0); return n; };

describe('Сумка: 5 мест + места сумки (Stage5Rules, EquipmentCalculator)', () => {
  it('стопка — одно место, вещь — место на штуку; без места покупка не проходит и деньги не списываются', () => {
    const { engine: g } = makeEngine();
    const c = g.char;
    expect(g.inv.bagCapacity(c)).toBe(5);
    c.bag = { 5000: 30, 5011: 3, 84: 50, 94: 2 };          // 4 стопки — 4 места
    expect(g.inv.bagUsed(c)).toBe(4);
    g.buildingAction({ id: 493, action: 'buy', arg: '86:5' });   // 5-е место
    const money = c.money;
    expect(() => g.buildingAction({ id: 493, action: 'buy', arg: 27 })).toThrow('НЕТ СВОБОДНОГО МЕСТА');
    expect(c.money).toBe(money);
    g.buildingAction({ id: 493, action: 'buy', arg: '84:10' });  // в существующую стопку — можно
    expect(c.bag[84]).toBe(60);
  });

  it('сумка (слот 1000) добавляет места; снять её можно, только если вещи влезут', () => {
    const { engine: g } = makeEngine();
    const c = g.char;
    c.money = 5000;
    g.buildingAction({ id: 493, action: 'buy', arg: 113 });     // Рваный школьный портфель, +10
    g.equipItem({ itemId: 113 });
    expect(g.inv.bagCapacity(c)).toBe(15);
    c.bag = Object.fromEntries([5000, 5001, 5002, 5003, 5004, 5006, 5007].map(id => [id, 1]));
    expect(() => g.unequipItem({ slot: 1000 })).toThrow('НЕТ СВОБОДНОГО МЕСТА');
  });

  it('добыча без места теряется (claimDrops / com_mob.pm) — событие с пометкой lost', () => {
    const { engine: g } = makeEngine(4);
    g.char.bag = { 84: 1, 86: 1, 88: 1, 94: 1, 95: 1 };
    const ce = g.combatEngine;
    const { combat: cb } = ce.create({ char: g.char, monsters: [{ id: 'a', type: 4, hp: 1 }], options: { distance: 0.5 } });
    for (let k = 0; k < 20 && !cb.result; k++) { try { ce.attack(cb, g.char, { attackSlot: 1 }); } catch { /* */ } ce.endTurn(cb, g.char); }
    expect(cb.result).toBe('win');
    expect(g.inv.bagUsed(g.char)).toBe(5);
    for (const it of cb.loot.lost || []) expect(g.char.bag[it.id] || 0).toBe(0);
  });
});

describe('Защита от дублирования вещей и денег', () => {
  it('продажа: нельзя больше, чем есть; дробные и отрицательные количества отклоняются', () => {
    const { engine: g } = makeEngine();
    g.char.bag = { 5000: 3 };
    for (const bad of ['5000:4', '5000:-1', '5000:0', '5000:1.5', '5000:abc']) expect(() => g.buildingAction({ id: 495, action: 'sell', arg: bad })).toThrow();
    expect(g.char.bag[5000]).toBe(3);
    expect(g.char.money).toBe(500);
  });

  it('хранилище (10 мест + 2 за аренду): положить/забрать сохраняет количество; забрать при полной сумке нельзя', () => {
    const { engine: g } = makeEngine();
    const c = g.char;
    expect(g.buildingAction({ id: 490, action: 'bank' }).view.info[0]).toContain('из 10');
    c.bag = { 94: 3 };
    g.buildingAction({ id: 490, action: 'bank_put', arg: 94 });
    expect(() => g.buildingAction({ id: 490, action: 'bank_put', arg: 94 })).toThrow();
    expect(total(g)(94)).toBe(3);
    // 0.15.3: кнопка «Забрать» доступна (раньше у неё не было enabled — в окне она была серой)
    const take = g.buildingAction({ id: 490, action: 'bank' }).view.actions.find(x => x.id === 'bank_take');
    expect(take).toMatchObject({ arg: '94', enabled: true });
    g.buildingAction({ id: 490, action: 'bank_take', arg: take.arg });
    expect(c.bag[94]).toBe(3);
    g.buildingAction({ id: 490, action: 'bank_put', arg: 94 });
    c.bag = { 84: 1, 86: 1, 88: 1, 5000: 1, 5011: 1 };
    expect(g.buildingAction({ id: 490, action: 'bank' }).view.actions.find(x => x.id === 'bank_take')).toMatchObject({ enabled: false, reason: 'Нет места в сумке' });
    expect(() => g.buildingAction({ id: 490, action: 'bank_take', arg: 94 })).toThrow('НЕТ СВОБОДНОГО МЕСТА');
    expect(c.storage[94].n).toBe(3);
    g.buildingAction({ id: 490, action: 'bank_buy' });
    expect(g.buildingAction({ id: 490, action: 'bank' }).view.info[0]).toContain('из 12');
  });

  it('выкинуть и поднять: вещь не размножается; поднять второй раз нельзя', () => {
    const { engine: g } = makeEngine();
    g.char.bag = { 5000: 5 };
    g.discardItem({ itemId: 5000, n: 2 });
    expect(total(g)(5000)).toBe(5);
    const uid = g.getInventory().inventory.ground[0].uid;
    g.pickUpItem({ uid });
    expect(() => g.pickUpItem({ uid })).toThrow();
    expect(g.char.bag[5000]).toBe(5);
    expect(() => g.discardItem({ itemId: 5000, n: 6 })).toThrow();
  });

  it('аукцион: выставить и снять лот — количество сохраняется; снять дважды нельзя', () => {
    const { engine: g } = makeEngine();
    g.char.skills[1] = 120; g.chars.recalc(g.char);
    expect(g.char.lvl).toBeGreaterThanOrEqual(10);
    g.char.bag = { 5000: 4 };
    g.buildingAction({ id: 206, action: 'auct_place', arg: 5000 });
    expect(total(g)(5000)).toBe(4);
    g.buildingAction({ id: 206, action: 'auct_cancel', arg: 0 });
    expect(() => g.buildingAction({ id: 206, action: 'auct_cancel', arg: 0 })).toThrow();
    expect(g.char.bag[5000]).toBe(4);
  });

  it('ремонт по формуле оригинала; повторный ремонт целой вещи невозможен', () => {
    const { engine: g } = makeEngine();
    const c = g.char;                                           // нож 27: прочность 50 из 150, цена 50
    const r = g.enterBuilding({ id: 494 }).view.actions.find(a => a.id === 'repair' && a.arg === 'weapon');
    expect(r.label).toContain(`${Math.trunc((150 - 50) * 50 * 1.2 / 150)} 💰`);
    const money = c.money;
    g.buildingAction({ id: 494, action: 'repair', arg: 'weapon' });
    expect(c.weaponState).toBe(150);
    expect(c.money).toBe(money - 40);
    expect(() => g.buildingAction({ id: 494, action: 'repair', arg: 'weapon' })).toThrow();
  });
});

describe('Сохранение и загрузка', () => {
  it('инвентарь, хранилище, вещи на земле, умения и задания переживают перезапуск', async () => {
    const storage = memoryStorage();
    let a = new LocalGameAdapter({ storage, seed: 3, now: () => 1_000_000 });
    const g = a.engine;
    g.char.bag = { 5000: 2, 84: 30 }; g.char.storage = { 94: { n: 3, state: null } }; g.char.perks = [211];
    g.discardItem({ itemId: 84, n: 10 });
    await a.request('getPlayer');
    a = new LocalGameAdapter({ storage, seed: 3, now: () => 1_000_000 });
    const h = a.engine;
    expect(h.char.bag).toEqual({ 5000: 2, 84: 20 });
    expect(h.char.storage[94].n).toBe(3);
    expect(h.char.perks).toEqual([211]);
    expect(Object.values(h.locItems).flat()[0]).toMatchObject({ itemId: 84, n: 10 });
    expect(h.char.quests[101]).toBeTruthy();
  });
});

describe('Мир, руины, рыбалка, умения — по правилам оригинала', () => {
  it('число мобов группы: int(min + rand·(max − min))·(1 + ур./5); больше лимита вида — 0', () => {
    const g = { members: [{ mobId: 4, min: 1, max: 2 }] };
    expect(RuinSystem.groupMembers(g, 0, 100, () => 0.999)).toHaveLength(1);   // max почти не достигается — как в Perl int()
    expect(RuinSystem.groupMembers(g, 5, 100, () => 0.999)).toHaveLength(3);   // ×2
    expect(RuinSystem.groupMembers(g, 5, 2, () => 0.999)).toHaveLength(0);     // 3 > лимита 2
  });

  it('население клетки: старт 30, расход на появившихся, восстановление max/120 каждые 10 с; меньше 10 — группа 5', () => {
    const { engine: g, clock } = makeEngine(5);
    const def = Object.values(g.chunks).find(d => d.cell === '52:5');
    const st = g._popState(def);
    expect(st.n).toBeLessThan(RULES.population.initialMobs);
    st.n = 5;
    for (const m of [...g.monsters.values()].filter(m => m.cx === def.cx && m.cy === def.cy)) g.monsters.delete(m.id);
    const grp = g._spawnGroup(def);
    expect(grp.every(m => m.groupId === RULES.population.emptyGroupId)).toBe(true);
    st.n = 0; st.at = clock.t;
    clock.t += 60 * 1000;
    g._regenPop(def);
    expect(st.n).toBeCloseTo(6 * 500 / 120, 6);
  });

  it('многоуровневая руина (лабиринт): вход → бой → комната с проходами; выход только с уровня с выходом', () => {
    const { engine: g } = makeEngine(7);
    g.char.skills[1] = 60; g.chars.recalc(g.char);
    g.buildingAction({ id: 502, action: 'go', arg: 501 });
    const r = g.buildingAction({ id: 499, action: 'ruin_enter' });
    expect(r.combat).toBeTruthy();
    for (const u of g.combat.units) if (u.kind === 'monster') u.hp = 1; else u.hp = u.maxHp = 99999;
    for (let k = 0; k < 30 && !g.combat.result; k++) { try { g.combatAction('attack', { attackSlot: 1 }); } catch { /* */ } g.combatAction('endTurn'); for (const u of g.combat.units) if (u.kind === 'player') u.hp = u.maxHp; }
    expect(g.combat.result).toBe('win');
    g.finishCombat();
    const v = g.enterBuilding({ id: 499 }).view;
    expect(v.ruin).toMatchObject({ leveled: true, inside: true, level: 1 });
    expect(v.actions.some(a => a.id === 'ruin_exit')).toBe(true);           // на 1-м уровне выход есть
    expect(v.actions.filter(a => a.id === 'ruin_go').length).toBeGreaterThan(0);
    const t = v.ruin.transitions.find(x => x.kind === 'go');
    const r2 = g.buildingAction({ id: 499, action: 'ruin_go', arg: t.ordinal });
    expect(g.char.ruin.level).toBe(t.target);
    expect(r2.combat).toBeTruthy();
  });

  it('рыбалка: удочка в руках, наживка заряжена → заброс → дальность → приманка → поклёвка → подтянуть → улов', () => {
    const { engine: g, clock } = makeEngine(9);
    const c = g.char;
    c.skills[1] = 60; g.chars.recalc(c);                   // удочка — с 5 уровня (min_level, com_item.pm)
    c.bag = { 407: 1, 412: 5 }; c.bagState = { 407: 1000 };
    g.equipItem({ itemId: 407 });
    g.loadWeapon();
    expect(c.clip).toBeGreaterThan(0);
    g.buildingAction({ id: 605, action: 'fish_start' });
    g.buildingAction({ id: 605, action: 'fish_range', arg: 2 });
    g.buildingAction({ id: 605, action: 'fish_tease', arg: 2 });
    clock.t += 120 * 1000;
    let v = g.enterBuilding({ id: 605 }).view;
    expect(v.fishing.state).toBe(4);
    let msg = '';
    for (let k = 0; k < 40 && g.char.fishing.state === 4; k++) msg = g.buildingAction({ id: 605, action: 'fish_reel' }).view.text;
    expect(msg).toMatch(/поймали|сорвалась/);
  });

  it('умение 211 учат в Штабе лагеря (perk_building): нужно 10 очков (1 за уровень), требования и плата', () => {
    const { engine: g } = makeEngine();
    const p = g.getPerks().perks.find(x => x.perkId === 211);
    expect(p.taught.map(t => t.bId)).toContain(490);
    expect(p.canLearn).toBe(false);
    expect(() => g.buildingAction({ id: 490, action: 'perk_learn', arg: 211 })).toThrow('не можете');
    expect(() => g.buildingAction({ id: 493, action: 'perk_learn', arg: 211 })).toThrow('Здесь этому не учат');
  });

  it('бонусы Семьи по рейтингу: «Бонус новичков» действует у Семьи 10', () => {
    const { engine: g } = makeEngine();
    const src = g.chars.bonusSources(g.char);
    expect(src.some(s => s.bonusId === 10 && s.values.b_heal_round === 10)).toBe(true);
    expect(src.some(s => s.bonusId === 20)).toBe(false);       // «Бонус Нов Рейт» — с рейтинга 200
    g.char.rating = 200;
    expect(g.chars.bonusSources(g.char).some(s => s.bonusId === 20)).toBe(true);
  });
});

describe('Путь по плану (для интерфейса, математика боя та же)', () => {
  it('planRoute: старт и точка после каждого шага; последняя точка = planPos; отмена укорачивает путь', () => {
    const { engine: g } = makeEngine(4);
    const ce = g.combatEngine;
    const { combat: cb } = ce.create({ char: g.char, monsters: [{ id: 'a', type: 4 }], options: { distance: 3 } });
    ce.move(cb, g.char, { angle: 0 }); ce.move(cb, g.char, { angle: 90 });
    const s = ce.view(cb, g.char);
    expect(s.planRoute).toHaveLength(3);
    expect(s.planRoute.at(-1)).toEqual(s.planPos);
    ce.cancelLast(cb);
    expect(ce.view(cb, g.char).planRoute).toHaveLength(2);
  });
});

describe('Надеть вещь выше уровня нельзя (com_item.pm «одеть шмотку»: min_level > level + b_level → ERR_LEVEL)', () => {
  it('пистолет «Гадюка» (15 ур.) персонажу 1-го уровня — отказ; в сумке помечен needLevel', () => {
    const { engine: g } = makeEngine();
    const c = g.char; c.bag = { 39: 1 };
    expect(c.lvl).toBeLessThan(15);
    expect(() => g.equipItem({ itemId: 39 })).toThrow('Нужен 15 уровень');
    expect(g.getInventory().inventory.bag.find(b => b.id === 39).needLevel).toBe(15);
    expect(c.weapon).not.toBe(39);
  });
});
