import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { ORIGINAL_ITEMS, ORIGINAL_MONSTERS, ORIGINAL_FAMILIES, ORIGINAL_LOCATIONS, ORIGINAL_TEXTS } from '../data/original/index.js';
import { MONSTERS, CATALOG, dataReport } from '../data/registry.js';
import { CHUNKS } from '../data/chunks/index.js';
import { BUILDINGS } from '../data/buildings.js';
import { parseCsv, textsFromRows } from '../tools/import/csv.mjs';

// Каталоги, сгенерированные импортом из CSV оригинала (tools/import/import-texts.mjs).
const ru = JSON.parse(readFileSync(new URL('../data/original/generated/texts.ru.json', import.meta.url)));
const mapEn = JSON.parse(readFileSync(new URL('../data/original/generated/map.en.json', import.meta.url)));

describe('Сверка с источниками оригинала', () => {
  it('названия и описания предметов совпадают с текстами оригинала по ID', () => {
    for (const [id, it] of Object.entries(ORIGINAL_ITEMS)) {
      expect(it.name, id).toBe(ru[id].name);
      expect(it.desc, id).toBe(ru[id].short);
    }
  });

  it('мобы: имя, уровень, оружие и описание взяты из текста оригинала', () => {
    for (const [id, m] of Object.entries(ORIGINAL_MONSTERS)) {
      expect(m.name, id).toBe(ru[id].name.trim());
      expect(ru[id].short).toContain(`Уровень: ${m.lvl}`);
      expect(ru[id].short).toContain(m.weaponName);
      expect(ru[id].short).toContain(m.desc);
      expect(ru[m.group].name, 'группа ' + m.group).toBe(m.groupName);
    }
  });

  it('Семьи: имена по ID 4000001…4000004, тексты по 600101…600105', () => {
    for (const f of Object.values(ORIGINAL_FAMILIES)) {
      if (f.nameInfoId) expect(ru[f.nameInfoId].name).toBe(f.name);
      expect(ru[f.textInfoId].short).toBe(f.text);
    }
  });

  it('места: английский оригинал совпадает с файлом карты', () => {
    for (const [id, l] of Object.entries(ORIGINAL_LOCATIONS)) {
      expect(l.nameEn, id).toBe(mapEn[id].name);
      expect(l.longEn, id).toBe(mapEn[id].long);
    }
  });

  it('предыстория — дословно текст #600014', () => {
    expect(ORIGINAL_TEXTS[600014].text).toBe(ru[600014].short);
  });
});

describe('Оригинальные ID и разделение данных', () => {
  it('игра использует только оригинальные ID мобов, предметов и зданий', () => {
    for (const def of Object.values(CHUNKS)) {
      for (const z of def.spawns?.zones || []) for (const t of z.types) expect(ORIGINAL_MONSTERS[t], 'моб ' + t).toBeTruthy();
      for (const b of def.buildings) if (b.buildingId) expect(ORIGINAL_LOCATIONS[b.buildingId], 'здание ' + b.buildingId).toBeTruthy();
      expect(ORIGINAL_LOCATIONS[def.locationId], 'клетка ' + def.locationId).toBeTruthy();
    }
    for (const id of Object.keys(BUILDINGS)) expect(ORIGINAL_LOCATIONS[id]).toBeTruthy();
    for (const id of Object.keys(CATALOG)) expect(ORIGINAL_ITEMS[id], 'предмет ' + id).toBeTruthy();
  });

  it('подтверждённые поля не перекрываются тестовыми', () => {
    for (const m of Object.values(MONSTERS)) {
      for (const k of ['name', 'lvl', 'desc']) expect(m._origin.confirmed).toContain(k);
      expect(m.attack.n).toBe(ORIGINAL_MONSTERS[m.id].weaponName);
      expect(m._origin.test).not.toContain('name');
    }
  });

  it('в игровых данных нет графики (иконок, моделей, цветов моделей, скорости анимации)', () => {
    const visual = ['icon', 'emoji', 'model', 'scale', 'speed', 'art'];
    for (const v of [...Object.values(MONSTERS), ...Object.values(CATALOG)]) {
      for (const k of visual) expect(v, `${v.id}.${k}`).not.toHaveProperty(k);
    }
  });

  it('отчёт о данных показывает, что подтверждено, а что тестовое', () => {
    const r = dataReport().find(x => x.kind === 'monster' && x.id === 600141);
    expect(r.confirmed).toContain('lvl');
    expect(r.test).toContain('hp');
  });
});

describe('Импорт текстов', () => {
  it('CSV с кавычками, «;» и переносами строк внутри полей', () => {
    const rows = parseCsv('1;"Имя";;"Текст; с ""кавычками""\nи переносом";\n2;"Б";;"";\n');
    const t = textsFromRows(rows, { name: 1, short: 3, long: 4 });
    expect(t[1]).toEqual({ name: 'Имя', short: 'Текст; с "кавычками" и переносом', long: '' });
    expect(t[2].name).toBe('Б');
  });
});

describe('Импорт из БД (заготовка)', () => {
  it('строка таблицы переводится в поля новой версии по таблице соответствия', async () => {
    const { mapRow } = await import('../tools/import/import-db.mjs');
    const { DB_MAPPING } = await import('../tools/import/db-mapping.mjs');
    const r = mapRow({ attack_type: 7, bonus_acc: 1.5, bonus_dam: 1, ammo_cost: 2, bonus_crit: 5, ap_cost: 30 }, DB_MAPPING['game.attack_type']);
    expect(r).toEqual({ acc: 1.5, dam: 1, ammo: 2, crit: 5, ap: 30 });
  });
});
