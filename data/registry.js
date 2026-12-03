// РЕЕСТР ДАННЫХ — единая точка, где собираются три слоя:
//   1) data/test/*        — временные тестовые параметры (самый низкий приоритет);
//   2) data/original/db/  — импорт из БД оригинала (когда появится);
//   3) data/original/*    — подтверждённые данные из исходников (имена, уровни, тексты).
// Ключи — ОРИГИНАЛЬНЫЕ ID. Новые ID не создаются.
// У каждой записи есть _origin: какие поля подтверждены, какие из БД, какие тестовые.
// Графики здесь нет: иконки, модели, цвета моделей и скорость анимаций — в client/.
import { ORIGINAL_ITEMS, ORIGINAL_MONSTERS, ORIGINAL_FAMILIES, ORIGINAL_LOCATIONS, ORIGINAL_TEXTS } from './original/index.js';
import { DB } from './original/db/index.js';
import { TEST_ITEM_PARAMS } from './test/items.js';
import { TEST_MONSTER_PARAMS } from './test/monsters.js';
import { TEST_SHOPS } from './test/shops.js';

function layer(id, original, db, test) {
  const nn = (x) => Object.fromEntries(Object.entries(x || {}).filter(([, v]) => v !== null && v !== undefined));
  const o = nn(original), d = nn(db), t = nn(test);
  const merged = { ...t, ...d, ...o, id: Number(id) };
  merged._origin = {
    confirmed: Object.keys(o).filter(k => k !== 'src'),
    db: Object.keys(d),
    test: Object.keys(t).filter(k => !(k in d) && !(k in o)),
    src: o.src || null
  };
  return merged;
}

export const FIST_ID = 2000024;

// ---------- предметы ----------
export const CATALOG = {};
for (const id of new Set([...Object.keys(ORIGINAL_ITEMS), ...Object.keys(TEST_ITEM_PARAMS), ...Object.keys(DB.items)])) {
  CATALOG[id] = layer(id, ORIGINAL_ITEMS[id], DB.items[id], TEST_ITEM_PARAMS[id]);
}
const byKind = (kind) => Object.fromEntries(Object.entries(CATALOG).filter(([, v]) => v.kind === kind));
export const WEAPONS = byKind('weapon');
export const ARMOR = byKind('armor');
export const SHOPS = TEST_SHOPS;

// ---------- мобы ----------
export const MONSTERS = {};
for (const id of new Set([...Object.keys(ORIGINAL_MONSTERS), ...Object.keys(TEST_MONSTER_PARAMS), ...Object.keys(DB.monsters)])) {
  const o = ORIGINAL_MONSTERS[id] || {}, t = TEST_MONSTER_PARAMS[id] || {}, d = DB.monsters[id] || {};
  const m = layer(id, o, d, t);
  m.family = o.group ?? d.group ?? t.group ?? null;               // группа: 600140 Крысы, 600143 Псы, 600146 Арахноящеры
  m.attack = { ...(t.attack || {}), ...(d.attack || {}), n: o.weaponName || d.attack?.n || t.attack?.n || 'Атака' };
  MONSTERS[id] = m;
}

// ---------- Семьи, места, тексты ----------
export const FAMILIES = Object.values(ORIGINAL_FAMILIES);
export const familyById = (id) => ORIGINAL_FAMILIES[id] || null;
export const LOCATIONS = Object.fromEntries(Object.entries(ORIGINAL_LOCATIONS).map(([id, l]) => [id, { ...l, ...(DB.locations[id] || {}), id: Number(id) }]));
export const PREHISTORY = { title: ORIGINAL_TEXTS[600014].name, text: ORIGINAL_TEXTS[600014].text, infoId: 600014 };

// Отчёт: что в данных подтверждено, а что временное (для docs и режима отладки).
export function dataReport() {
  const rows = [];
  for (const [kind, coll] of [['item', CATALOG], ['monster', MONSTERS]]) {
    for (const v of Object.values(coll)) rows.push({ kind, id: v.id, name: v.name, confirmed: v._origin.confirmed, db: v._origin.db, test: v._origin.test });
  }
  return rows;
}
