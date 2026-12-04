// ПОДТВЕРЖДЁННЫЕ ДАННЫЕ ОРИГИНАЛА. Источник — дамп БД (data/original/db) и тексты (data/original/generated).
// Ключи — настоящие ID оригинала: item_id, mob_id, b_id, faction_id, клетка карты «x:y».
import { DB } from './db/index.js';
import { ORIGINAL_FAMILIES } from './families.js';
import { ORIGINAL_TEXTS } from './texts.js';
export { RULES } from './rules.js';
export { DB };

const src = (table, id) => `site_dump game.${table}#${id}`;

// Вид предмета для игры — по полям оригинала (слот и навык), а не по названию.
export function itemKind(i) {
  if (i.slot === 1000) return 'bag';
  if (i.skill === 18 && i.slot === 310) return 'rod';                 // удочка: обе руки, наживка — как патрон
  if (i.skill === 6 && i.slot === 300) return 'drink';               // бутылки: лечат («Бухнуть»)
  if ((i.slot === 301 || i.slot === 310 || i.slot === 300) && i.attacks.length && i.skill >= 1 && i.skill <= 5) return 'weapon';
  if (i.skill === 7 && i.slot >= 1 && i.slot <= 9) return 'armor';
  if (i.slot === 0 && i.ammoType > 0) return 'ammo';
  if (i.slot === 0) return 'trophy';
  return 'other';
}

export const ORIGINAL_ITEMS = Object.fromEntries(Object.values(DB.items).map(i => [i.itemId, { ...i, kind: itemKind(i), src: src('item', i.itemId) }]));
export const ORIGINAL_ATTACKS = Object.fromEntries(Object.values(DB.attackTypes).map(a => [a.attackType, { ...a, src: src('attack_type', a.attackType) }]));
export const ORIGINAL_MONSTERS = Object.fromEntries(Object.values(DB.mobs).map(m => [m.mobId, { ...m, drops: DB.mobDrops[m.mobId] || [], src: src('mob_stat', m.mobId) }]));
export const ORIGINAL_MOB_GROUPS = DB.mobGroups;
export const ORIGINAL_MOB_POPS = DB.mobPops;
export const ORIGINAL_MAP = DB.map;
export const ORIGINAL_BUILDINGS = Object.fromEntries(Object.values(DB.buildings).map(b => [b.bId, { ...b, typeName: DB.buildingTypes[b.type] || null, src: src('building', b.bId) }]));
export const ORIGINAL_SHOPS = DB.shopItems;
export const ORIGINAL_QUESTS = DB.quests;
export const ORIGINAL_QUEST_BUILDINGS = DB.questBuildings;
export const ORIGINAL_QUEST_TEXTS = DB.questTexts || {};
export const ORIGINAL_QUEST_REGULAR = DB.questRegular || [];
export const ORIGINAL_START_ITEMS = DB.startItems;
export const ORIGINAL_SKILLS = DB.skills;
export const ORIGINAL_SKILL_TITLES = DB.skillTitles || {};
export const ORIGINAL_SLOTS = DB.slots;
export const ORIGINAL_BONUSES = DB.bonuses;
export const ORIGINAL_CAPITALS = DB.zone.capitals;

// Семьи: имя и info_id — из game.faction; цвет, тексты и бонусы — из шаблонов/текстов (families.js).
export const FACTIONS = Object.fromEntries(Object.values(DB.factions).map(f => [f.factionId, { ...(ORIGINAL_FAMILIES[f.factionId] || {}), ...f, src: src('faction', f.factionId) }]));
export { ORIGINAL_FAMILIES, ORIGINAL_TEXTS };
