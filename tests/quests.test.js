import { describe, it, expect } from 'vitest';
import { makeEngine } from './helpers.js';
import { QUESTS_ORIGINAL, QUEST_TEXTS, DB } from '../data/registry.js';

describe('Задания оригинала (game.quest_list + quest_turn)', () => {
  it('новичок сразу получает обучение 101 «Обучение-Детсад»; шаги идут по quest_turn с текстами info_text0', () => {
    const { engine: g } = makeEngine();
    const j = g.getQuests().quests;
    expect(j).toHaveLength(1);
    expect(j[0]).toMatchObject({ questId: 101, turn: 1, stepType: 11, goal: 'Зайти в магазин' });
    const armor0 = g.char.skills[7];
    const r = g.enterBuilding({ id: 493 });                     // магазин (тип 0) → шаг 2 «надеть штаны» уже выполнен (джинсы) → бонус +5 к броне (до 20) → шаг 4
    expect(r.events.filter(e => e.type === 'questStep').map(e => e.title)).toEqual(['Надеть любые штаны', 'Вы одели броню', 'Убить крысу']);
    expect(g.char.skills[7]).toBe(Math.max(armor0, Math.min(armor0 + 5, 20)));   // 1004: навык 7 +5, но не выше 20
    expect(g.getQuests().quests[0]).toMatchObject({ turn: 4, stepType: 15 });
    expect(r.view.text).toContain('Убить крысу');               // реплика NPC — текст шага
  });

  it('убийство нужного моба двигает шаг; трофей (2) и «отнести в ломбард» (6) с наградой 500 ферр', () => {
    const { engine: g } = makeEngine();
    g.enterBuilding({ id: 493 });
    g.quests.onKill(g.char, 6);                                 // пёс — не та тварь
    expect(g.getQuests().quests[0].turn).toBe(4);
    g.quests.onKill(g.char, 4);                                 // крыса → +5 контактному → «найти крысиный зуб»
    expect(g.getQuests().quests[0]).toMatchObject({ turn: 6, stepType: 2 });
    g.char.bag[5000] = 1;
    g.quests.check(g.char);
    expect(g.getQuests().quests[0].turn).toBe(7);               // «отнести в ломбард» (тип 6, тип постройки 1)
    const money = g.char.money;
    const v = g.enterBuilding({ id: 495 }).view;
    const give = v.actions.find(a => a.id === 'quest_give');
    expect(give.enabled).toBe(true);
    g.buildingAction({ id: 495, action: 'quest_give', arg: 101 });
    expect(g.char.bag[5000] || 0).toBe(0);
    expect(g.char.money).toBe(money + 500);
    expect(g.getQuests().quests[0]).toMatchObject({ stepType: 11, goal: 'Зайти в госпиталь' });
  });

  it('задания постройки: уровень, цепочка (d_quest_id), отказ — ветка 10000 и таймаут (тип 10)', () => {
    const { engine: g, clock } = makeEngine();
    g.char.skills[1] = 80; g.chars.recalc(g.char);
    expect(g.char.lvl).toBeGreaterThanOrEqual(5);
    const offer = g.enterBuilding({ id: 490 }).view.actions.find(a => a.arg === 6026);
    expect(offer.reason).toContain('предыдущее');               // «Работа на пустошах» — после 6025
    g.buildingAction({ id: 498, action: 'quest_take', arg: 6000 }); // «Работа для новичка»
    g.questCancel({ questId: 6000 });
    expect(g.char.quests[6000]).toBeUndefined();
    expect(g.quests.canTake(g.char, 6000)).toContain('не хочет');  // таймаут 3 часа
    clock.t += 3 * 3600 * 1000 + 1;
    expect(g.quests.canTake(g.char, 6000)).toBe(null);
  });

  it('руина: вход → бой с популяцией руины → зачистка закрывает шаг «победить в руине» (тип 9)', () => {
    const { engine: g } = makeEngine(5);
    g.char.skills[1] = 40; g.chars.recalc(g.char);
    g.buildingAction({ id: 498, action: 'quest_take', arg: 6000 });
    const r = g.buildingAction({ id: 498, action: 'ruin_enter' });
    expect(r.combat.units.filter(u => u.kind === 'monster').length).toBeGreaterThan(0);
    for (const u of g.combat.units) if (u.kind === 'monster') u.hp = 1;
    let res;
    for (let k = 0; k < 30 && !g.combat.result; k++) { try { g.combatAction('attack', { attackSlot: 1 }); g.combatAction('attack', { attackSlot: 1 }); } catch { /* */ } res = g.combatAction('endTurn'); for (const u of g.combat.units) if (u.kind === 'player') u.hp = u.maxHp; }
    expect(g.combat.result).toBe('win');
    expect(res.events.some(e => e.type === 'ruinCleared')).toBe(true);
    expect(g.char.questsDone[6000]).toBeTruthy();               // 5 бутылок самогона и таймаут
    expect(g.char.bag[94]).toBeGreaterThanOrEqual(5);
  });

  it('туннель (game.building_portal_way): с 2 уровня, за плату, боец выходит у двери постройки назначения', () => {
    const { engine: g, clock } = makeEngine();
    const money = g.char.money;
    const r = g.buildingAction({ id: 502, action: 'go', arg: 501 });
    expect(g.char.money).toBe(money - 2);
    expect(r.location).toMatchObject({ cx: 56, cy: -6 });
    clock.t += 10 * 1000;   // задержка после прибытия (com_map_action.pm:110-119)
    expect(g.enterBuilding({ id: 501 }).view.actions.filter(a => a.id === 'go').map(a => a.arg)).toEqual([502, 552, 553]);
  });

  it('в данных — все задания, которые выдают постройки региона; у шагов есть тексты', () => {
    expect(Object.keys(QUESTS_ORIGINAL).length).toBeGreaterThan(100);
    for (const b of [490, 492, 493, 494, 495, 497, 498, 505, 518]) for (const q of DB.questBuildings[b] || []) expect(QUESTS_ORIGINAL[q], `${b}:${q}`).toBeTruthy();
    const steps = Object.values(QUESTS_ORIGINAL[101].steps);
    expect(steps).toHaveLength(31);
    expect(steps.filter(s => QUEST_TEXTS[s.infoId]).length).toBe(31);
  });
});

describe('Монстры в открытом мире', () => {
  it('группы популяций появляются на всех клетках с pop_id, вступают в бой всей группой и возрождаются', () => {
    const { engine: g, clock } = makeEngine(3);
    const cells = Object.values(g.chunks).filter(d => d.spawns);
    for (const d of cells) expect(g.monstersIn(d.cx, d.cy).length, d.cell).toBeGreaterThan(0);
    const m = g.monstersIn(54, -3)[0];
    const group = [...g.monsters.values()].filter(x => x.gseq === g.monsters.get(m.id).gseq).map(x => x.id).sort();
    const r = g.startCombat({ monsterId: m.id, playerPos: { x: m.x, z: m.z + 1 } });
    expect(r.combat.units.filter(u => u.kind === 'monster').map(u => u.id).sort()).toEqual(group);
    const before = g.monstersIn(54, -3).length;
    for (const id of group) { const x = g.monsters.get(id); x.dead = true; x.diedAt = clock.t; }
    g.combat = null;
    clock.t += 30 * 1000;
    g.tick();
    expect(g.monstersIn(54, -3).length).toBeGreaterThanOrEqual(Math.min(before, g.b.monsters.perCell));
  });

  it('снимок твари для клиента: имя, уровень, здоровье (для табличек над моделями)', () => {
    const { engine: g } = makeEngine(3);
    const m = g.getChunk({ cx: 52, cy: -5 }).monsters[0];
    expect(m).toEqual(expect.objectContaining({ name: expect.any(String), lvl: expect.any(Number), hp: expect.any(Number), maxHp: expect.any(Number) }));
  });
});
