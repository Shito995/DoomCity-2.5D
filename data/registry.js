// РЕЕСТР ДАННЫХ — единая точка доступа к данным игры.
//   data/original/* — подтверждённые данные оригинала (дамп БД + тексты + константы кода сервера);
//   data/test/*     — только то, чего в оригинале нет или что ещё не найдено (помечено ⚠).
// Ключи — НАСТОЯЩИЕ ID оригинала: item_id, mob_id, b_id, faction_id, клетка карты «x:y». Новые ID не создаются.
// У записей есть _origin: что подтверждено, что тестовое. Графики здесь нет (она в client/).
import {
  DB, RULES, ORIGINAL_ITEMS, ORIGINAL_ATTACKS, ORIGINAL_MONSTERS, ORIGINAL_MOB_GROUPS, ORIGINAL_MOB_POPS,
  ORIGINAL_MAP, ORIGINAL_BUILDINGS, ORIGINAL_SHOPS, ORIGINAL_QUESTS, ORIGINAL_QUEST_BUILDINGS, ORIGINAL_START_ITEMS, ORIGINAL_QUEST_TEXTS, ORIGINAL_QUEST_REGULAR,
  ORIGINAL_SKILLS, ORIGINAL_SKILL_TITLES, ORIGINAL_SLOTS, FACTIONS, ORIGINAL_TEXTS, ORIGINAL_BONUSES, ORIGINAL_CAPITALS
} from './original/index.js';

export { RULES, DB };
export const FIST_ID = RULES.combat.fistItemId;

// ---------- атаки и предметы ----------
export const ATTACKS = ORIGINAL_ATTACKS;
export const CATALOG = {};
const addItem = (id, it) => {
  CATALOG[id] = {
    ...it, id: Number(id),
    attackList: it.attacks.map(a => ATTACKS[a]).filter(Boolean),
    _origin: { confirmed: Object.keys(it).filter(k => k !== 'src'), test: [], src: it.src }
  };
};
for (const [id, it] of Object.entries(ORIGINAL_ITEMS)) addItem(id, it);
export const ITEMS = CATALOG;
const byKind = (kind) => Object.fromEntries(Object.entries(CATALOG).filter(([, v]) => v.kind === kind));
export const WEAPONS = byKind('weapon');
export const ARMOR = byKind('armor');
// Ассортимент магазинов: game.building_shop_item (только активные строки).
export const SHOPS = Object.fromEntries(Object.entries(ORIGINAL_SHOPS).map(([b, list]) => [b, { stock: list.map(s => ({ itemId: s.itemId, cost: s.cost, costType: s.costType })) }]));

// ---------- мобы ----------
export const MONSTERS = {};
const addMonster = (id, m) => {
  const weapon = CATALOG[m.weaponId] || null;
  MONSTERS[id] = {
    ...m, id: Number(id), lvl: m.level, desc: m.short || m.long || '',
    weapon, range: weapon?.range || 1,
    attack: weapon?.attackList[0] ? { ...weapon.attackList[0], n: weapon.attackList[0].title } : null,
    groups: Object.values(ORIGINAL_MOB_GROUPS).filter(g => g.members.some(x => x.mobId === Number(id))).map(g => g.groupId),
    _origin: { confirmed: ['name', 'level', 'hp', 'armor', 'weaponId', 'skills', 'stats', 'drops', 'short', 'long'], test: [], src: m.src }
  };
};
for (const [id, m] of Object.entries(ORIGINAL_MONSTERS)) addMonster(id, m);
export const MOB_GROUPS = ORIGINAL_MOB_GROUPS;
export const MOB_POPS = ORIGINAL_MOB_POPS;

// ---------- мир ----------
export const MAP = ORIGINAL_MAP;
export const BUILDINGS = Object.fromEntries(Object.entries(ORIGINAL_BUILDINGS).map(([id, b]) => [id, { ...b, id: Number(id) }]));
export const QUESTS_ORIGINAL = ORIGINAL_QUESTS;
export const QUEST_BUILDINGS = ORIGINAL_QUEST_BUILDINGS;
export const QUEST_TEXTS = ORIGINAL_QUEST_TEXTS;     // { info_id: [m1 — цель шага, m2 — реплика] }
export const QUEST_REGULAR = ORIGINAL_QUEST_REGULAR; // game.quest_regular
export const RUINS = DB.ruins || {};                  // game.building_ruin
export const RUIN_DESC = DB.ruinDesc || {};
export const RUIN_DROPS = DB.ruinDrops || {};
export const PORTALS = DB.portals || [];              // game.building_portal_way
export const FISHING = DB.fishing || {};              // game.building_fishing
export const PERK_BUILDINGS = DB.perkBuildings || {}; // game.perk_building
export const RANKS = DB.ranks || [];                  // game.rank
export const UI_TEXTS = DB.uiTexts || {};
export const BANK_PLACE_COST = DB.bankPlaceCost || []; // game.bank_place_cost — цена места в хранилище Штаба             // game.tmpl_text — тексты экранов построек
export const START_ITEMS = ORIGINAL_START_ITEMS;
export const SKILL_NAMES = ORIGINAL_SKILLS;
export const SKILL_TITLES = ORIGINAL_SKILL_TITLES;   // полные названия навыков (game.skill.info_id)
export const SLOT_NAMES = ORIGINAL_SLOTS;

// ---------- Семьи, тексты ----------
export const BONUSES = ORIGINAL_BONUSES;
export const PERKS = DB.perks || {};
export const CAPITALS = ORIGINAL_CAPITALS; // { faction_id: 'x:y' } — столицы Семей (game.respawn, city 0)
// Бонус Семьи (game.bonus, bonus_id = faction_id): например, Танталья +5 к навыкам 3 и 7.
export const factionBonus = (factionId) => BONUSES[factionId]?.factionId === Number(factionId) ? BONUSES[factionId].values : {};
// Бонусы, привязанные к вещам и перкам (bonus_def, bonus_rating, bonus_ad, perk.bonus_id) — не бонусы Семьи.
const OWNED_BONUS = new Set([...Object.values(ORIGINAL_ITEMS).flatMap(i => [i.bonusDef, i.bonusRating, i.bonusAd]), ...Object.values(DB.perks || {}).map(p => p.bonusId)].filter(Boolean));
// Бонусы Семьи по рейтингу (game.bonus с faction_id): «Бонус семьи …» (рейтинг 0), «Бонус … Рейт» (с 500), «Бонус новичков» и «Бонус Нов Рейт».
export const familyBonuses = (factionId) => Object.values(BONUSES).filter(b => b.factionId === Number(factionId) && !OWNED_BONUS.has(b.bonusId) && Object.keys(b.values).length)
  .sort((a, b) => a.rating - b.rating);
// Ранг в Семье (game.rank): наибольший порог рейтинга, который боец набрал.
export const rankOf = (factionId, rating = 0) => (DB.ranks || []).filter(r => r.factionId === Number(factionId) && r.rating <= rating).sort((a, b) => b.rating - a.rating)[0] || null;
export const FAMILIES = [1, 2, 3, 4, 5].map(id => ({ ...FACTIONS[id], capital: CAPITALS[id], bonusValues: factionBonus(id) }));
export const ALL_FACTIONS = FACTIONS;
export const familyById = (id) => FACTIONS[id] || null;
export const PREHISTORY = { title: ORIGINAL_TEXTS[600014].name, text: ORIGINAL_TEXTS[600014].text, infoId: 600014 };

// Отчёт: что в данных подтверждено, а что временное (для docs и режима отладки).
export function dataReport() {
  const rows = [];
  for (const [kind, coll] of [['item', CATALOG], ['monster', MONSTERS]]) {
    for (const v of Object.values(coll)) rows.push({ kind, id: v.id, name: v.name, confirmed: v._origin.confirmed, test: v._origin.test });
  }
  return rows;
}

// Режим тестирования боя: подгружает ВСЕ 248 мобов, все предметы, атаки, бонусы и перки оригинала
// (data/original/db/lab.json) в те же справочники. В обычной игре не используется.
let labLoaded = false;
export async function loadLabData() {
  if (labLoaded) return true;
  const { default: lab } = await import('./original/db/lab.json');
  const { itemKind } = await import('./original/index.js');
  for (const [id, a] of Object.entries(lab.attackTypes)) if (!ATTACKS[id]) ATTACKS[id] = { ...a, src: `site_dump game.attack_type#${id}` };
  for (const [id, it] of Object.entries(lab.items)) if (!CATALOG[id]) addItem(id, { ...it, kind: itemKind(it), src: `site_dump game.item#${id}` });
  for (const [id, m] of Object.entries(lab.mobs)) if (!MONSTERS[id]) addMonster(id, { ...m, drops: lab.mobDrops[id] || [], src: `site_dump game.mob_stat#${id}` });
  for (const [id, b] of Object.entries(lab.bonuses)) if (!BONUSES[id]) BONUSES[id] = b;
  for (const [id, p] of Object.entries(lab.perks)) if (!PERKS[id]) PERKS[id] = p;
  labLoaded = true;
  return true;
}
