import { describe, it, expect } from 'vitest';
import { GameAPI } from '../core/GameAPI.js';
import { LocalGameAdapter } from '../adapters/local/LocalGameAdapter.js';
import { PHP_ACTIONS } from '../adapters/php/PHPGameAdapter.js';

// 0.14.4: экран персонажа — «Использовать» вне боя, досье по блокам, навыки с бонусами, вместимость сумки
const setup = async () => { const ad = new LocalGameAdapter({ seed: 9 }), api = new GameAPI(ad); await api.init(); return { ad, api, c: ad.engine.char }; };

describe('экран персонажа', () => {
  it('«Использовать»: только из левой руки, лечит на урон бутылки, тратит порцию (com_item.pm:595)', async () => {
    const { ad, api, c } = await setup();
    let r = await api.useItem();
    expect(r.ok).toBe(false);                                      // в руке ничего нет
    ad.engine.inv.addToBag(c, 94, 2);                              // «Самогон на молоке», урон 100, кучкуется
    expect((await api.equipItem(94)).ok).toBe(true);
    c.hp = 50;
    r = await api.useItem();
    expect(r.ok).toBe(true);
    expect(r.data.used).toMatchObject({ itemId: 94, healed: 100, hpBefore: 50, hpAfter: 150, portionsLeft: 1 });
    expect(c.bag[94]).toBe(1);
    c.hp = r.player.maxHp - 10;
    r = await api.useItem();
    expect(r.data.used.healed).toBe(10);                           // не выше максимума
    expect(c.bag[94]).toBeUndefined();
    expect(c.left).toBe(null);
    expect((await api.useItem()).ok).toBe(false);
  });

  it('досье: все строки листа разложены по блокам, ничего не потеряно', async () => {
    const { api } = await setup();
    const s = (await api.getCharacterSheet()).data.sheet;
    expect(s.groups.map(g => g.id)).toEqual(['personal', 'main', 'skills', 'gear', 'states', 'stats']);
    const inGroups = new Set(s.groups.flatMap(g => g.rows.map(r => r[0])));
    for (const [name] of s.rows) expect(inGroups.has(name) || name === 'Семья' || name === 'Уровень').toBe(true);
    expect(s.rows.find(r => r[0] === 'Деньги')[1]).toBe('500 фер.');
  });

  it('навыки: значение, бонусы Семьи и итог', async () => {
    const { api, c } = await setup();
    c.factionId = 3;
    const s = (await api.getCharacterSheet()).data.sheet;
    expect(s.skillDetails.map(k => k.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 13]);
    const withBonus = s.skillDetails.filter(k => k.bonuses.length);
    expect(withBonus.length).toBeGreaterThan(0);
    for (const k of withBonus) expect(k.total).toBeCloseTo(k.value + k.bonuses.reduce((a, b) => a + b.value, 0), 5);
    expect(s.skillDetails[2].title).toBe('Огнестрельное ближнего боя');   // полное название из info_id
  });

  it('сумка: слоты, вместимость и предел с лучшей сумкой', async () => {
    const { api } = await setup();
    const v = (await api.getInventory()).data.inventory;
    expect(v.slots.map(s => s.slot)).toEqual([1, 2, 7, 3, 6, 4, 5, 8, 9, 1000, 'main', 'left']);
    expect(v.bagCapacity).toBe(5);
    expect(v.bagMax).toBeGreaterThan(v.bagCapacity);
    expect(PHP_ACTIONS.useItem).toBe('item.use');
  });
});

describe('0.15.0: внешность героя', () => {
  it('имя по правилам логина оригинала, пол меняет звание, облик сохраняется', async () => {
    const ad = new LocalGameAdapter({ seed: 3 }), api = new GameAPI(ad);
    await api.init();
    expect((await api.setAppearance({ name: 'Ёжик' })).ok).toBe(false);          // кириллица — нельзя (IdentityInput::normalizeLogin)
    expect((await api.setAppearance({ name: 'mob777' })).ok).toBe(false);
    expect((await api.setAppearance({ name: '1abc' })).ok).toBe(false);
    const r = await api.setAppearance({ name: 'Hek', sexId: 2, look: { skin: 9, hair: 'Hair_Long', hairColor: 2, beard: true } });
    expect(r.ok).toBe(true);
    expect(r.player).toMatchObject({ name: 'Hek', sexId: 2, lookSet: true, rank: { name: 'Выжившая' } });
    expect(r.player.look).toMatchObject({ skin: 4, hair: 'Hair_Long', hairColor: 2 });   // ограничено допустимым
    const saved = ad.engine.save();
    expect(saved.char).toMatchObject({ name: 'Hek', sexId: 2, lookSet: true });
  });
});

describe('0.15.1: сумка надевается', () => {
  it('вещь слота 1000 можно надеть, вместимость растёт на slot_add', async () => {
    const ad = new LocalGameAdapter({ seed: 4 }), api = new GameAPI(ad), c = ad.engine.char;
    await api.init();
    const bag = Object.values((await import('../data/registry.js')).CATALOG).find(i => i.slot === 1000 && (i.minLevel || 0) <= c.lvl);
    ad.engine.inv.addToBag(c, bag.id, 1);
    const inv = (await api.getInventory()).data.inventory;
    expect(inv.bag.find(b => b.id === bag.id).canEquip).toBe(true);
    const r = await api.equipItem(bag.id);
    expect(r.ok).toBe(true);
    expect((await api.getInventory()).data.inventory.bagCapacity).toBe(5 + (bag.slotAdd || 0));
  });
});
