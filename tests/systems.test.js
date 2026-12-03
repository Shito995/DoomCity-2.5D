import { describe, it, expect } from 'vitest';
import { makeEngine } from './helpers.js';

describe('Экономика, инвентарь, здания, задания', () => {
  it('покупка аптечки списывает деньги и добавляет предмет', () => {
    const { engine: g } = makeEngine();
    const r = g.buildingAction({ id: 'shop', action: 'buy', arg: 'medkit' });
    expect(g.char.money).toBe(8);
    expect(g.char.medkits).toBe(2);
    expect(r.events[0]).toMatchObject({ type: 'purchase', itemId: 'medkit', price: 12 });
  });

  it('нельзя купить без денег и нельзя купить то, что уже есть', () => {
    const { engine: g } = makeEngine();
    expect(() => g.buildingAction({ id: 'shop', action: 'buy', arg: 'shotgun' })).toThrow('Не хватает денег');
    g.char.money = 500;
    g.buildingAction({ id: 'shop', action: 'buy', arg: 'pipe' });
    expect(() => g.buildingAction({ id: 'shop', action: 'buy', arg: 'pipe' })).toThrow('Уже есть');
  });

  it('обрез приходит заряженным, патроны идут в запас', () => {
    const { engine: g } = makeEngine();
    g.char.money = 500;
    g.buildingAction({ id: 'shop', action: 'buy', arg: 'shotgun' });
    g.buildingAction({ id: 'shop', action: 'buy', arg: 'ammo10' });
    expect(g.char.weapon).toBe('shotgun');
    expect(g.char.clip).toBe(2);
    expect(g.char.ammo).toBe(10);
  });

  it('вид лавки: кнопки недоступны, если не хватает денег', () => {
    const { engine: g } = makeEngine();
    const v = g.enterBuilding({ id: 'shop' }).view;
    const byArg = Object.fromEntries(v.actions.map(a => [a.arg, a.enabled]));
    expect(byArg.medkit).toBe(true);
    expect(byArg.shotgun).toBe(false);
  });

  it('бар лечит за деньги и не даёт лечиться при полном здоровье', () => {
    const { engine: g } = makeEngine();
    expect(() => g.buildingAction({ id: 'bar', action: 'drink' })).toThrow('полное');
    g.char.hp = 20;
    g.buildingAction({ id: 'bar', action: 'drink' });
    expect(g.char.hp).toBe(35);
    expect(g.char.money).toBe(15);
    g.buildingAction({ id: 'bar', action: 'room' });
    expect(g.char.hp).toBe(50);
  });

  it('задание: взять → убить → сдать → награда и следующее задание', () => {
    const { engine: g } = makeEngine();
    g.buildingAction({ id: 'bar', action: 'quest_take' });
    for (let k = 0; k < 3; k++) g.quests.onKill(g.char, 'rat');
    const r = g.buildingAction({ id: 'bar', action: 'quest_done' });
    expect(g.char.money).toBe(60);
    expect(g.char.xp).toBe(30);
    expect(g.char.quest.idx).toBe(1);
    expect(r.view.actions.some(a => a.id === 'quest_take')).toBe(true);
  });

  it('повышение уровня: +12 к макс. здоровью, +1 к силе, полное лечение', () => {
    const { engine: g } = makeEngine();
    g.char.hp = 10;
    const ev = g.chars.gainXp(g.char, 55);
    expect(ev).toEqual([{ type: 'levelUp', lvl: 2, gains: { maxHp: 12, str: 1, stats: { dex: 2, vit: 2, skill: 3, mask: 2 } } }]);
    expect(g.char).toMatchObject({ lvl: 2, xp: 5, maxHp: 62, hp: 62, str: 1, stats: { dex: 22, vit: 22, skill: 33, mask: 22 } });
  });
});

describe('Контент оригинала', () => {
  it('мобы с именами и уровнями из текстов оригинала', async () => {
    const { MONSTERS } = await import('../data/monsters.js');
    expect(MONSTERS.rat).toMatchObject({ name: 'Крыса', lvl: 2, family: 'rat' });
    expect(MONSTERS.arachno_spiked).toMatchObject({ name: 'Шипастый арахноящер', lvl: 5, family: 'arachno' });
    for (const m of Object.values(MONSTERS)) expect(m.desc.length).toBeGreaterThan(20);
  });

  it('пять Семей с цветами из CSS оригинала', async () => {
    const { FAMILIES } = await import('../data/lore.js');
    expect(FAMILIES.map(f => f.name)).toEqual(['Танталья', 'Ляо-Хань', 'Мамбато', 'Мирошники', 'Полиция']);
    for (const f of FAMILIES) { expect(f.color).toMatch(/^#[0-9a-f]{6}$/); expect(f.text.length).toBeGreaterThan(500); }
  });

  it('в пабе можно послушать предысторию и расспросить о Семьях', () => {
    const { engine: g } = makeEngine();
    const h = g.buildingAction({ id: 'bar', action: 'lore_history' });
    expect(h.view.text).toContain('Катаклизм');
    const f = g.buildingAction({ id: 'bar', action: 'lore_families' });
    expect(f.view.actions).toHaveLength(5);
    const t = g.buildingAction({ id: 'bar', action: 'lore_family', arg: 'mambato' });
    expect(t.view.text).toContain('Мамбато');
  });

  it('задание засчитывает убийства по виду твари (крыса и мутокрыса — обе «крысы»)', () => {
    const { engine: g } = makeEngine();
    g.buildingAction({ id: 'bar', action: 'quest_take' });
    g.quests.onKill(g.char, 'mutorat', 'rat');
    g.quests.onKill(g.char, 'dog', 'dog');
    expect(g.char.quest.prog).toBe(1);
  });
});
