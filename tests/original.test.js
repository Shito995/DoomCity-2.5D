import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { DB, ORIGINAL_FAMILIES, ORIGINAL_TEXTS, itemKind } from '../data/original/index.js';
import { RULES } from '../data/original/rules.js';
import { MONSTERS, CATALOG, BUILDINGS, SHOPS, MAP, dataReport } from '../data/registry.js';
import { CHUNKS } from '../data/chunks/index.js';
import { parseCsv, textsFromRows } from '../tools/import/csv.mjs';
import { buildContent, buildGameSubset, zoneCells } from '../tools/import/import-dump.mjs';
import { readPgDump } from '../tools/import/pgdump.mjs';

const ru = JSON.parse(readFileSync(new URL('../data/original/generated/texts.ru.json', import.meta.url)));
const content = JSON.parse(readFileSync(new URL('../data/original/db/content.json', import.meta.url)));

describe('Сверка с дампом БД оригинала', () => {
  it('игровой пакет — точная выборка из полного импорта (ничего не изменено вручную)', () => {
    const again = buildGameSubset(content);
    expect(again.items).toEqual(DB.items);
    expect(again.mobs).toEqual(DB.mobs);
    expect(again.map).toEqual(DB.map);
    expect(again.buildings).toEqual(DB.buildings);
  });

  it('ключевые значения совпадают с game.item, game.mob_stat, game.start_item', () => {
    expect(DB.items[27]).toMatchObject({ name: 'Нож «Крысорез»', dam: 70, range: 1, attacks: [10, 12], cost: 50 });
    expect(DB.items[24]).toMatchObject({ name: 'Кулак', dam: 40, attacks: [1] });
    expect(DB.mobs[4]).toMatchObject({ name: 'Крыса', level: 2, hp: 60, armor: 5, weaponId: 1003, stats: [35, 70, 10, 45] });
    expect(DB.startItems).toEqual([{ slot: 301, itemId: 27, state: 50 }, { slot: 3, itemId: 50, state: 30 }, { slot: 4, itemId: 51, state: 30 }, { slot: 5, itemId: 52, state: 30 }]);
    expect(DB.factions[10].name).toBe('Новичок');
    expect(DB.bonuses[1].values).toEqual({ b_skill3: 5, b_skill7: 5 });   // Танталья
    expect(DB.bonuses[5].values).toEqual({ b_skill1: 5, b_skill7: 5 });   // Полиция
  });

  it('зона новичка — связная область проходимых клеток от [53:2]; кварталы Семей — клетки, которыми Семья владеет', () => {
    const z = zoneCells(content, '53:2');
    expect(z.walkable).toHaveLength(11);
    for (const c of z.walkable) expect(DB.zone.cells).toContain(c);
    expect(DB.zone.capitals).toEqual({ 1: '17:11', 2: '3:10', 3: '3:3', 4: '16:2', 5: '10:7' });
    for (const [f, cell] of Object.entries(DB.zone.capitals)) {
      const q = zoneCells(content, cell, (m) => m.factionOwner === Number(f)).walkable;
      for (const c of q) { expect(DB.zone.cells).toContain(c); expect(content.map[c].factionOwner).toBe(Number(f)); }
    }
    expect(DB.map['53:2']).toMatchObject({ name: 'Лагерь беженцев', moveCost: 3, walkable: true });
    expect(DB.map['54:3'].popId).toBe(1);
  });

  it('тексты Семей и предыстория совпадают с info_text0 / CSV оригинала', () => {
    for (const f of Object.values(ORIGINAL_FAMILIES)) {
      if (f.nameInfoId) expect(ru[f.nameInfoId].name).toBe(f.name);
      expect(ru[f.textInfoId].short).toBe(f.text);
    }
    expect(ORIGINAL_TEXTS[600014].text).toBe(ru[600014].short);
  });
});

describe('Оригинальные ID и разделение данных', () => {
  it('игра использует только ID из БД: мобы, предметы, постройки, клетки', () => {
    for (const def of Object.values(CHUNKS)) {
      expect(MAP[def.cell], 'клетка ' + def.cell).toBeTruthy();
      for (const b of def.buildings) if (b.buildingId) expect(content.buildings[b.buildingId], 'постройка ' + b.buildingId).toBeTruthy();
    }
    for (const id of Object.keys(CATALOG)) expect(content.items[id], 'предмет ' + id).toBeTruthy();
    for (const id of Object.keys(MONSTERS)) expect(content.mobs[id], 'моб ' + id).toBeTruthy();
    for (const id of Object.keys(BUILDINGS)) expect(content.buildings[id]).toBeTruthy();
    for (const [b, s] of Object.entries(SHOPS)) for (const row of s.stock) expect(content.shopItems[b].some(x => x.itemId === row.itemId && x.cost === row.cost)).toBe(true);
  });

  it('вид предмета определяется полями оригинала (слот и навык)', () => {
    expect(itemKind(DB.items[27])).toBe('weapon');
    expect(itemKind(DB.items[50])).toBe('armor');
    expect(itemKind(DB.items[84])).toBe('ammo');
    expect(itemKind(DB.items[94])).toBe('drink');
    expect(itemKind(DB.items[5000])).toBe('trophy');
  });

  it('в игровых данных нет графики (иконок, моделей, цветов моделей, анимаций)', () => {
    const forbidden = ['icon', 'mesh', 'model', 'emoji', 'speed', 'scale'];
    for (const coll of [CATALOG, MONSTERS]) for (const v of Object.values(coll)) for (const k of forbidden) expect(v, `${v.name}.${k}`).not.toHaveProperty(k);
  });

  it('правила оригинала имеют ссылку на источник', () => {
    for (const [k, v] of Object.entries(RULES)) expect(v.src, k).toBeTruthy();
  });

  it('отчёт о данных: подтверждённые поля и тестовые', () => {
    const r = dataReport().find(x => x.kind === 'monster' && x.id === 4);
    expect(r.confirmed).toEqual(expect.arrayContaining(['name', 'hp', 'armor']));
    expect(r.test).toEqual([]);   // ОД моба — по формуле оригинала (mob_load: 10 + ловкость)
  });
});

describe('Инструменты импорта', () => {
  it('pg_dump: COPY-блоки читаются, \\N → null, экранирование снимается', async () => {
    const { writeFileSync, mkdtempSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const f = join(mkdtempSync(join(tmpdir(), 'dc-')), 'dump.sql');
    writeFileSync(f, 'SET search_path = game, pg_catalog;\nCOPY item (item_id, item_name, faction_id) FROM stdin;\n27\tНож\\tострый\t\\N\n\\.\nSET search_path = public, pg_catalog;\nCOPY item (x) FROM stdin;\n1\n\\.\n');
    const t = readPgDump(f, { schema: 'game' });
    expect(t.item).toEqual([{ item_id: '27', item_name: 'Нож\tострый', faction_id: null }]);
  });

  it('белый список: таблицы игроков, логов и платежей не импортируются', async () => {
    const { CONTENT_TABLES } = await import('../tools/import/import-dump.mjs');
    for (const t of CONTENT_TABLES) expect(t).not.toMatch(/^(user_|log_|payment|message|chat_|config|server_info|bots)/);
    expect(Object.keys(buildContent({}))).not.toContain('users');
  });

  it('CSV оригинала: кавычки, переносы строк и пустые поля', () => {
    const rows = parseCsv('1;"Имя";;"Текст; с ""кавычками""\nи переносом"\n2;Б;;');
    expect(rows[0]).toEqual(['1', 'Имя', '', 'Текст; с "кавычками"\nи переносом']);
    expect(textsFromRows(rows, { name: 1, short: 3 })[1]).toMatchObject({ name: 'Имя', short: 'Текст; с "кавычками" и переносом' });
  });
});
