import { describe, it, expect } from 'vitest';
import { makeEngine } from './helpers.js';
import { RULES, MONSTERS, FAMILIES, ALL_FACTIONS } from '../data/registry.js';

describe('Новый боец — как в оригинале (GAME/Init.pm, game.start_item)', () => {
  it('Семья 10 «Новичок», 500 монет, стартовые навыки и вещи, Лагерь беженцев', () => {
    const { engine: g } = makeEngine();
    const c = g.char, p = g.getPlayer();
    expect(c.factionId).toBe(10);
    expect(p.faction.name).toBe('Новичок');
    expect(c.money).toBe(500);
    expect([c.skills[1], c.skills[7], c.skills[9], c.skills[18]]).toEqual([23, 11, 5, 5]);
    expect(c.weapon).toBe(27);                               // Нож «Крысорез»
    expect(c.wear).toEqual({ 3: 50, 4: 51, 5: 52 });         // рубашка, джинсы, туфли
    expect(p.location).toMatchObject({ cx: 53, cy: -2 });    // клетка [53:2]
  });

  it('уровень и характеристики считаются из навыков; здоровье и ОД — из характеристик', () => {
    const { engine: g } = makeEngine();
    const p = g.getPlayer();
    expect(p.lvl).toBe(2);                                   // (сумма боевых навыков / 10 − 4.5) = 2.4
    expect(p.stats).toEqual({ str: 38.5, dex: 56.3, con: 36.6, wit: 37.3 });
    expect(p.maxHp).toBe(241);                               // выносл. × 6 × (1 + ур./20)
    expect(p.maxAp).toBe(66);                                // 10 + ловкость + ур./3
    expect(p.hp).toBe(241);                                  // 500 при создании, но не больше максимума
  });

  it('рост навыков поднимает уровень; на 15 уровне новичок должен выбрать Семью', () => {
    const { engine: g } = makeEngine();
    const ev = g.chars.addSkill(g.char, 1, 5);
    expect(ev.map(e => e.type)).toEqual(['skillUp']);
    const ev2 = g.chars.addSkill(g.char, 1, 128);            // сумма 69+133 = 202 → ур. 15
    expect(ev2.at(-1)).toMatchObject({ type: 'levelUp', lvl: 15, factionChoice: true });
    expect(g.getPlayer().mustChooseFaction).toBe(true);
  });
});

describe('Выбор Семьи (0.7) — как COM_END_KMB / FactionChoiceService', () => {
  const to15 = (g) => g.chars.addSkill(g.char, 1, 128);

  it('до 15 уровня выбрать нельзя; Семья только 1–5; второй раз нельзя', () => {
    const { engine: g } = makeEngine();
    expect(() => g.chooseFaction({ factionId: 3 })).toThrow('15 уровня');
    to15(g);
    expect(() => g.chooseFaction({ factionId: 10 })).toThrow('Такой Семьи нет');
    expect(() => g.chooseFaction({ factionId: 7 })).toThrow('Такой Семьи нет');
    g.chooseFaction({ factionId: 3 });
    expect(() => g.chooseFaction({ factionId: 1 })).toThrow('уже выбрана');
  });

  it('экран блокирующий: пока Семья не выбрана, здания и прочее недоступны', () => {
    const { engine: g } = makeEngine();
    to15(g);
    expect(g.factionStatus()).toMatchObject({ required: true, level: 15, factionId: 10 });
    expect(() => g.gate('enterBuilding')).toThrow('Сначала выберите Семью');
    expect(() => g.gate('getPlayer')).not.toThrow();
    g.chooseFaction({ factionId: 5 });
    expect(() => g.gate('enterBuilding')).not.toThrow();
  });

  it('после вступления — перенос в столицу Семьи (game.respawn, city 0), там же возрождение', () => {
    const { engine: g } = makeEngine();
    to15(g);
    const r = g.chooseFaction({ factionId: 5 });
    expect(r.events[0]).toMatchObject({ type: 'factionJoined', factionId: 5, name: 'Полиция', capital: '10:7' });
    expect(g.char.location).toMatchObject({ cx: 10, cy: -7 });
    expect(g._homeChunk().name).toContain('Сев. Комплекс');
    expect(g.getPlayer().faction).toMatchObject({ id: 5, name: 'Полиция', color: '#008ff4' });
  });

  it('бонус Семьи (game.bonus): Танталья +5 к стрелковому ближнему и броне — влияет на бой', () => {
    const { engine: g } = makeEngine();
    to15(g);
    g.chooseFaction({ factionId: 1 });
    expect(g.getPlayer().bonus).toEqual({ b_skill3: 5, b_skill7: 5 });
    const sheet = g.getCharacterSheet().sheet.rows.map(r => r.join(': '));
    expect(sheet.some(r => r.includes('+5 Семья'))).toBe(true);
  });
});

describe('Постройки оригинала по типу', () => {
  it('Раздача припасов (493, магазин): цена по формуле оригинала; купленное — в сумку, надевается отдельно («Одеть»)', () => {
    const { engine: g } = makeEngine();
    const v = g.enterBuilding({ id: 493 }).view;
    const pistol = v.shop.items.find(a => a.itemId === 37);
    expect(pistol).toMatchObject({ unitPrice: 199, category: 'Ближнее огнестрельное', stack: false });   // 1.9 × 100 × 110 / (100 + 5)
    const r = g.buildingAction({ id: 493, action: 'buy', arg: 37 });
    expect(r.events[0]).toMatchObject({ type: 'purchase', itemId: 37, price: 199 });
    expect(g.char.money).toBe(301);
    expect(g.char.bag[37]).toBe(1);
    g.equipItem({ itemId: 37 });
    expect(g.char.weapon).toBe(37);
    expect(g.char.bag[27]).toBe(1);
  });

  it('стопки покупаются любым количеством (цена за всё сразу); вещь — по одной; выше уровня — нельзя; денег должно хватить на всю покупку', () => {
    const { engine: g } = makeEngine();
    const r = g.buildingAction({ id: 493, action: 'buy', arg: '84:25' });
    expect(g.char.bag[84]).toBe(25);
    expect(r.events[0].price).toBe(g.F.shopPrice({ cost: 2, tradeSkill: g.char.skills[9], level: g.char.lvl, quantity: 25 }, true));
    expect(() => g.buildingAction({ id: 493, action: 'buy', arg: '37:2' })).toThrow('по одной');
    expect(() => g.buildingAction({ id: 493, action: 'buy', arg: '84:0' })).toThrow('количество');
    expect(() => g.buildingAction({ id: 493, action: 'buy', arg: '84:-5' })).toThrow('количество');
    const money = g.char.money;
    expect(() => g.buildingAction({ id: 493, action: 'buy', arg: '84:1000' })).toThrow('денег');
    expect(g.char.money).toBe(money);
    expect(g.char.bag[84]).toBe(25);
    expect(() => g.buildingAction({ id: 493, action: 'buy', arg: 28 })).toThrow('5 уровень'); // Нож «Шеф-повар»
  });

  it('Скупщик трофеев (495, ломбард) покупает добычу по формуле оригинала', () => {
    const { engine: g } = makeEngine();
    g.char.bag = { 5000: 3 };                                // Крысиный зуб, цена 5
    expect(() => g.buildingAction({ id: 495, action: 'sell', arg: '5000:4' })).toThrow('Столько');
    g.buildingAction({ id: 495, action: 'sell', arg: '5000:1' });
    expect(g.char.bag[5000]).toBe(2);
    const r = g.buildingAction({ id: 495, action: 'sell', arg: 5000 });
    expect(r.events[0]).toMatchObject({ type: 'sale', qty: 2 });
    expect(g.char.bag[5000]).toBeUndefined();
  });

  it('Полевой госпиталь (492) лечит за деньги; до 10 уровня — за полцены', () => {
    const { engine: g } = makeEngine();
    g.char.hp = 141;
    g.buildingAction({ id: 492, action: 'heal' });
    expect(g.char.hp).toBe(241);
    expect(g.char.money).toBe(489);                          // (100 × 0.2 + 1) = 21 → 11
    expect(() => g.buildingAction({ id: 492, action: 'heal' })).toThrow('здоровы');
  });

  it('Штаб (490): задания оригинала, хранилище (game.bank_place_cost), предыстория и Семьи', () => {
    const { engine: g } = makeEngine();
    const v = g.enterBuilding({ id: 490 }).view;
    expect(v.actions.filter(a => a.quest).map(a => a.arg)).toEqual(expect.arrayContaining([2020, 6024, 6025]));
    let bank = g.buildingAction({ id: 490, action: 'bank' }).view;
    expect(bank.actions.find(a => a.id === 'bank_buy').label).toContain('500');
    g.char.bag[94] = 2;                                        // Самогон на молоке
    g.buildingAction({ id: 490, action: 'bank_buy' });
    expect(g.char.money).toBe(0);                              // 500 − 500
    bank = g.buildingAction({ id: 490, action: 'bank_put', arg: 94 }).view;
    expect(g.char.storage[94].n).toBe(2);
    expect(g.char.bag[94] || 0).toBe(0);
    g.buildingAction({ id: 490, action: 'bank_take', arg: 94 });
    expect(g.char.bag[94]).toBe(2);
    expect(g.buildingAction({ id: 490, action: 'lore_history' }).view.text).toContain('Катаклизм');
    expect(g.buildingAction({ id: 490, action: 'lore_families' }).view.actions).toHaveLength(5);
  });

  it('что требует респектов (золота оригинала) или других игроков — показано и выключено с причиной', () => {
    const { engine: g } = makeEngine();
    const v = g.enterBuilding({ id: 551 }).view;             // Тренировочный полигон
    expect(v.actions[0]).toMatchObject({ enabled: false });
    expect(v.actions[0].reason).toContain('Online');
    expect(() => g.enterBuilding({ id: 496 })).toThrow('не найдено'); // status = 0 в оригинале
  });

  it('надеть вещь из рюкзака', () => {
    const { engine: g } = makeEngine();
    g.char.bag = { 54: 1 };                                  // Толстовка, слот 3
    g.equipItem({ itemId: 54 });
    expect(g.char.wear[3]).toBe(54);
    expect(g.char.bag[50]).toBe(1);                          // рубашка ушла в рюкзак
  });

  it('здоровье восстанавливается вне боя по формуле оригинала (раз в 10 секунд)', () => {
    const { engine: g, clock } = makeEngine();
    g.char.hp = 100;
    g.regen();
    clock.t += 60_000;
    g.regen();
    expect(g.char.hp).toBe(100 + 6 * 9);                     // int(36.6 × (1 + 2/150) × 0.25) = 9
  });
});

describe('Контент оригинала', () => {
  it('мобы зоны новичка — из game.mob_stat', () => {
    expect(MONSTERS[4]).toMatchObject({ id: 4, name: 'Крыса', lvl: 2, hp: 60, armor: 5, weaponId: 1003 });
    expect(MONSTERS[7]).toMatchObject({ name: 'Пес вожак', lvl: 5, hp: 160 });
    expect(MONSTERS[1].attack).toMatchObject({ title: 'Укус клешнями', ap: 20 });
    for (const id of [1, 2, 3, 4, 5, 6, 7]) expect(MONSTERS[id].desc.length).toBeGreaterThan(10);
  });

  it('пять Семей с цветами из CSS оригинала и «Новичок»', () => {
    expect(FAMILIES.map(f => f.name)).toEqual(['Танталья', 'Ляо-Хань', 'Мамбато', 'Мирошники', 'Полиция']);
    for (const f of FAMILIES) { expect(f.color).toMatch(/^#[0-9a-f]{6}$/); expect(f.text.length).toBeGreaterThan(500); }
    expect(ALL_FACTIONS[10].name).toBe('Новичок');
    expect(RULES.character.forceJoinFactionFrom).toBe(15);
  });
});
