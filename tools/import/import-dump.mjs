#!/usr/bin/env node
// Импорт КОНТЕНТА оригинала из текстового дампа PostgreSQL (site_dump, схема game).
//
//   node tools/import/import-dump.mjs --src D:/GptCodex/site_dump
//
// Берутся только таблицы с игровым контентом (предметы, атаки, мобы, карта, постройки, Семьи…).
// Таблицы игроков, логов, платежей, сообщений и настроек сервера НЕ читаются (белый список ниже).
// Результат: data/original/db/content.json — ключи только оригинальные (item_id, mob_id, b_id, …).
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPgDump } from './pgdump.mjs';

export const CONTENT_TABLES = [
  'item', 'item_type', 'attack_type', 'ammo_type', 'slot', 'skill', 'stat', 'sex',
  'mob_stat', 'mob_group', 'mob_group_info', 'mob_pop', 'mob_pop_info', 'mob_drop_item',
  'map', 'building', 'building_type', 'building_shop_item', 'building_portal_way',
  'faction', 'respawn', 'start_item', 'reg_defined_params', 'level_delta',
  'bonus', 'perk', 'perk_need', 'quest_list', 'quest_building', 'quest_regular', 'info_text0'
];

const num = (v) => v === null || v === '' ? null : (Number.isFinite(+v) ? +v : v);
const n0 = (v) => num(v) ?? 0;

export function buildContent(t) {
  const texts = {};
  for (const r of t.info_text0 || []) if (r.lang_id === '0') texts[r.info_id] = r;
  const name = (id) => texts[id]?.m1 ?? null;
  const used = new Set();
  const T = (id, long = false) => { if (id === null || id === undefined) return {}; used.add(String(id)); const x = texts[id]; return x ? { name: x.m1 || null, short: x.m2 || null, ...(long ? { long: x.m3 || null } : {}) } : {}; };

  const out = { source: 'site_dump (схема game)', importedAt: new Date().toISOString().slice(0, 10) };

  out.attackTypes = Object.fromEntries((t.attack_type || []).map(a => [a.attack_type, {
    attackType: n0(a.attack_type), infoId: num(a.info_id), title: name(a.info_id), comment: a.comment,
    ap: n0(a.ap_cost), ammo: n0(a.ammo_cost), range: n0(a.bonus_range), acc: n0(a.bonus_acc), crit: n0(a.bonus_crit), dam: n0(a.bonus_dam),
    drunk: n0(a.drunk_eff), stun: n0(a.stun_eff), bleed: n0(a.bleed_eff), blind: n0(a.blind_eff), blast: n0(a.blast_rad), around: n0(a.s_around)
  }]));
  out.ammoTypes = Object.fromEntries((t.ammo_type || []).map(a => [a.ammo_type, { ammoType: n0(a.ammo_type), name: a.name, infoId: num(a.info_id) }]));
  out.slots = Object.fromEntries((t.slot || []).map(s => [s.slot_id, s.name]));
  out.skills = Object.fromEntries((t.skill || []).map(s => [s.skill_id, s.comment]));
  out.stats = Object.fromEntries((t.stat || []).map(s => [s.stat_id, s.comment]));
  out.itemTypes = Object.fromEntries((t.item_type || []).map(s => [s.item_type, s.info]));

  out.items = Object.fromEntries((t.item || []).map(i => [i.item_id, {
    itemId: n0(i.item_id), infoId: num(i.info_id), name: i.item_name, ...T(i.info_id, true),
    slot: n0(i.slot_id), itemType: n0(i.item_type), dam: n0(i.dam), def: n0(i.def), weight: n0(i.weight), cost: n0(i.cost),
    durability: n0(i.count_use), minLevel: n0(i.min_level), skill: n0(i.skill_id), range: n0(i.range),
    needAmmoType: n0(i.need_ammo_type), needAmmoNum: n0(i.need_ammo_num), ammoType: n0(i.ammo_type), heap: n0(i.heap),
    attacks: [n0(i.attack_1_type), n0(i.attack_2_type)].filter(Boolean),
    bonusDef: n0(i.bonus_def), bonusAd: n0(i.bonus_ad), bonusRating: n0(i.bonus_rating),
    factionId: num(i.faction_id), sexId: n0(i.sex_id), isSystem: n0(i.is_system), isRare: n0(i.is_rar), summonMobId: n0(i.summon_mob_id)
  }]));

  out.mobs = Object.fromEntries((t.mob_stat || []).map(m => [m.mob_id, {
    mobId: n0(m.mob_id), infoId: num(m.info_id), ...T(m.info_id, true), level: n0(m.level), hp: n0(m.max_hp), armor: n0(m.armor), armorFlat: n0(m.armor_b),
    weaponId: n0(m.weapon_id), skills: [1, 2, 3, 4, 5, 6, 7, 8].map(k => n0(m['skill_' + k])), stats: [1, 2, 3, 4].map(k => n0(m['stat_' + k])),
    persistence: num(m.persistence) ?? 0.1, smart: n0(m.smart), gType: n0(m.g_type), talkType: n0(m.t_id)
  }]));
  out.mobGroups = {};
  for (const g of t.mob_group_info || []) out.mobGroups[g.group_id] = { groupId: n0(g.group_id), infoId: num(g.info_id), name: name(g.info_id), level: n0(g.group_level), members: [] };
  for (const g of t.mob_group || []) (out.mobGroups[g.group_id] ||= { groupId: n0(g.group_id), members: [] }).members.push({ mobId: n0(g.mob_id), min: n0(g.num_min), max: n0(g.num_max) });
  out.mobPops = {};
  for (const p of t.mob_pop_info || []) out.mobPops[p.pop_id] = { popId: n0(p.pop_id), infoId: num(p.info_id), name: name(p.info_id), level: n0(p.pop_level), groups: [] };
  for (const p of t.mob_pop || []) (out.mobPops[p.pop_id] ||= { popId: n0(p.pop_id), groups: [] }).groups.push({ groupId: n0(p.group_id), weight: n0(p.weight), maxMob: n0(p.max_mob), baseCost: n0(p.base_cost) });
  out.mobDrops = {};
  for (const d of t.mob_drop_item || []) (out.mobDrops[d.mob_id] ||= []).push({ itemId: n0(d.item_id), p: n0(d.p), visible: n0(d.p_visible), min: n0(d.min_c), max: n0(d.max_c) });

  // Карта: только основной город (city 0, координаты < 1000).
  out.map = {};
  for (const c of t.map || []) {
    if (+c.loc_x >= 1000 || +c.loc_y >= 1000) continue;
    out.map[`${c.loc_x}:${c.loc_y}`] = { x: n0(c.loc_x), y: n0(c.loc_y), infoId: num(c.info_id), ...T(c.info_id, true), type: n0(c.type), imageType: num(c.image_type),
      moveCost: n0(c.move_cost), popId: n0(c.pop_id), warType: n0(c.war_type), factionOwner: n0(c.faction_owner) };
  }
  out.buildingTypes = Object.fromEntries((t.building_type || []).map(b => [b.type, b.info]));
  out.buildings = Object.fromEntries((t.building || []).filter(b => +b.loc_x < 1000).map(b => [b.b_id, {
    bId: n0(b.b_id), name: b.name, infoId: num(b.info_id), ...T(b.info_id, true), x: n0(b.loc_x), y: n0(b.loc_y), type: n0(b.type), status: n0(b.status)
  }]));
  out.shopItems = {};
  for (const s of t.building_shop_item || []) if (s.is_active !== '0') (out.shopItems[s.b_id] ||= []).push({ itemId: n0(s.item_id), cost: n0(s.cost), costType: n0(s.cost_type) });
  out.portals = (t.building_portal_way || []).map(p => ({ from: n0(p.portal_from), to: n0(p.portal_to), cost: n0(p.cost), active: n0(p.is_active) }));

  out.factions = Object.fromEntries((t.faction || []).map(f => [f.faction_id, { factionId: n0(f.faction_id), name: f.name, infoId: num(f.info_id), ...T(f.info_id, true) }]));
  out.respawn = (t.respawn || []).map(r => ({ factionId: n0(r.faction_id), x: n0(r.loc_x), y: n0(r.loc_y), cityId: n0(r.city_id) }));
  out.startItems = (t.start_item || []).filter(s => s.partner_id === '0').map(s => ({ slot: n0(s.slot_id), itemId: n0(s.item_id), state: n0(s.state) }));
  out.regParams = (t.reg_defined_params || []).map(r => ({ sexId: n0(r.sex_id), factionId: n0(r.faction_id), stats: [1, 2, 3, 4].map(k => n0(r['stat' + k])), skills: [1, 2, 3, 4, 5, 6, 7, 8].map(k => n0(r['skill' + k])) }));
  out.levelDelta = (t.level_delta || []).map(l => ({ id: n0(l.id), min: n0(l.min), max: n0(l.max) })).sort((a, b) => a.min - b.min);
  // Бонусы (game.bonus): только ненулевые поля b_*. Бонус Семьи — bonus_id = faction_id (рейтинг 0).
  out.bonuses = {};
  for (const b of t.bonus || []) {
    const v = {};
    for (const [k, x] of Object.entries(b)) if (k.startsWith('b_') && x !== null && +x !== 0) v[k] = +x;
    out.bonuses[b.bonus_id] = { bonusId: n0(b.bonus_id), factionId: n0(b.faction_id), rating: n0(b.rating), infoId: num(b.info_id), values: v };
  }
  out.perks = Object.fromEntries((t.perk || []).map(p => [p.perk_id, { perkId: n0(p.perk_id), infoId: num(p.info_id), ...T(p.info_id), slotNeed: n0(p.slot_need), skillNeed: n0(p.skill_need),
    armorNeed: n0(p.armor_need), healthNeed: n0(p.health_p_need), rounds: n0(p.rounds), bonusId: n0(p.bonus_id), active: n0(p.is_active), branchId: n0(p.branch_id), coolDown: n0(p.cool_down) }]));
  for (const p of t.perk_need || []) if (out.perks[p.perk_id]) out.perks[p.perk_id].need = {
    level: n0(p.level), factionId: n0(p.faction_id), sexId: n0(p.sex_id), perkIdNeed: n0(p.perk_id_need), perkPoints: n0(p.perk_p),
    skills: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].map(k => [k, n0(p['skill_' + k])]).filter(([, v]) => v)),
    stats: Object.fromEntries([1, 2, 3, 4].map(k => [k, n0(p['stat_' + k])]).filter(([, v]) => v)) };
  out.quests = Object.fromEntries((t.quest_list || []).map(q => [q.quest_id, { questId: n0(q.quest_id), infoId: num(q.info_id), ...T(q.info_id), comment: q.comment, level: n0(q.level), levelMax: n0(q.level_max), factionId: n0(q.faction_id), status: n0(q.status), auto: n0(q.auto) }]));
  out.questBuildings = {};
  for (const q of t.quest_building || []) if (q.is_active !== '0') (out.questBuildings[q.b_id] ||= []).push(n0(q.quest_id));
  return out;
}

// Зона, из которой собирается игровой пакет: связная область проходимых клеток от старта новичка
// (обход в ширину по move_cost > 0, 4 направления) + непроходимые соседи (река) для вида.
export function zoneCells(content, start = '53:2', inZone = null) {
  const walk = (k) => (content.map[k]?.moveCost || 0) > 0 && (!inZone || inZone(content.map[k]));
  const seen = new Set([start]), q = [start], edge = new Set();
  while (q.length) {
    const [x, y] = q.shift().split(':').map(Number);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = `${x + dx}:${y + dy}`;
      if (seen.has(k)) continue;
      if (walk(k)) { seen.add(k); q.push(k); } else if (content.map[k]) edge.add(k);
    }
  }
  return { walkable: [...seen], edge: [...edge] };
}

// Игровой пакет: только то, что нужно клиенту для текущей зоны (полный content.json в сборку не входит).
// Кварталы Семей: связная область клеток, которыми владеет Семья (game.map.faction_owner), от её столицы
// (game.respawn, city 0). Соседние клетки города пока закрыты (closed) — перенос всего города в 0.13.
export function factionCapitals(content) {
  return Object.fromEntries(content.respawn.filter(r => r.cityId === 0 && r.factionId >= 1 && r.factionId <= 5).map(r => [r.factionId, `${r.x}:${r.y}`]));
}

export function buildGameSubset(content, starts = ['53:2']) {
  const cells = new Set(), edge = new Set();
  const add = (z) => { z.walkable.forEach(c => cells.add(c)); z.edge.forEach(c => edge.add(c)); };
  for (const st of starts) add(zoneCells(content, st));
  const capitals = factionCapitals(content);
  for (const [f, cell] of Object.entries(capitals)) add(zoneCells(content, cell, (m) => m.factionOwner === Number(f)));
  const map = {};
  for (const k of cells) map[k] = { ...content.map[k], walkable: true };
  for (const k of edge) if (!cells.has(k)) { const { long, ...m } = content.map[k]; map[k] = { ...m, walkable: false, closed: m.moveCost > 0 }; }
  const buildings = Object.fromEntries(Object.values(content.buildings).filter(b => cells.has(`${b.x}:${b.y}`)).map(b => [b.bId, b]));
  const shopItems = Object.fromEntries(Object.keys(buildings).filter(id => content.shopItems[id]).map(id => [id, content.shopItems[id]]));
  const pops = new Set(Object.values(map).filter(m => m.walkable && m.popId).map(m => String(m.popId)));
  const mobPops = Object.fromEntries([...pops].filter(p => content.mobPops[p]).map(p => [p, content.mobPops[p]]));
  const groups = new Set(Object.values(mobPops).flatMap(p => p.groups.map(g => String(g.groupId))));
  const mobGroups = Object.fromEntries([...groups].filter(g => content.mobGroups[g]).map(g => [g, content.mobGroups[g]]));
  const mobIds = new Set(Object.values(mobGroups).flatMap(g => g.members.map(m => String(m.mobId))));
  const mobs = Object.fromEntries([...mobIds].map(id => [id, content.mobs[id]]));
  const mobDrops = Object.fromEntries([...mobIds].filter(id => content.mobDrops[id]).map(id => [id, content.mobDrops[id]]));
  const itemIds = new Set([24, ...content.startItems.map(s => s.itemId), ...Object.values(shopItems).flat().map(s => s.itemId),
    ...Object.values(mobs).map(m => m.weaponId), ...Object.values(mobDrops).flat().map(d => d.itemId)].map(String));
  // патроны к оружию из набора
  for (const id of [...itemIds]) { const it = content.items[id]; if (it?.needAmmoType) for (const a of Object.values(content.items)) if (a.ammoType === it.needAmmoType) itemIds.add(String(a.itemId)); }
  const items = Object.fromEntries([...itemIds].filter(id => content.items[id]).map(id => [id, content.items[id]]));
  const atk = new Set(Object.values(items).flatMap(i => i.attacks).map(String));
  const attackTypes = Object.fromEntries([...atk].filter(a => content.attackTypes[a]).map(a => [a, content.attackTypes[a]]));
  const questIds = new Set(Object.keys(buildings).flatMap(b => content.questBuildings[b] || []).map(String));
  const quests = Object.fromEntries([...questIds].filter(q => content.quests[q]).map(q => [q, content.quests[q]]));
  const questBuildings = Object.fromEntries(Object.keys(buildings).filter(b => content.questBuildings[b]).map(b => [b, content.questBuildings[b]]));
  const { source, importedAt, slots, skills, stats, itemTypes, ammoTypes, buildingTypes, factions, respawn, startItems, regParams, levelDelta } = content;
  const needBonus = new Set([...Object.values(items).flatMap(i => [i.bonusDef, i.bonusRating, i.bonusAd]), ...Object.values(content.perks || {}).map(p => p.bonusId)].filter(Boolean).map(String));
  const bonuses = Object.fromEntries(Object.values(content.bonuses || {}).filter(b => (b.factionId >= 1 && b.factionId <= 5) || needBonus.has(String(b.bonusId))).map(b => [b.bonusId, b]));
  const perks = content.perks || {};
  return { source, importedAt, zone: { starts, capitals, cells: [...cells].sort(), edge: [...edge].sort() }, bonuses, perks,
    slots, skills, stats, itemTypes, ammoTypes, buildingTypes, factions, respawn, startItems, regParams, levelDelta,
    map, buildings, shopItems, mobPops, mobGroups, mobs, mobDrops, items, attackTypes, quests, questBuildings };
}

// Пакет для режима тестирования боя: ВСЕ мобы (248), все предметы (без длинных описаний), все атаки,
// бонусы и перки. Грузится отдельно (динамический импорт), в обычную игру не входит.
export function buildLabSubset(content) {
  const items = Object.fromEntries(Object.entries(content.items).map(([id, it]) => { const { long, ...x } = it; return [id, x]; }));
  const mobs = Object.fromEntries(Object.entries(content.mobs).map(([id, m]) => { const { long, ...x } = m; return [id, x]; }));
  const { attackTypes, bonuses, perks, skills, slots, stats, factions, ammoTypes, mobDrops } = content;
  return { source: content.source, importedAt: content.importedAt, items, mobs, attackTypes, bonuses, perks, skills, slots, stats, factions, ammoTypes, mobDrops };
}

async function main() {
  const i = process.argv.indexOf('--src');
  if (i < 0) { console.error('Укажите --src <путь к site_dump>'); process.exit(1); }
  const tables = readPgDump(process.argv[i + 1], { schema: 'game', tables: CONTENT_TABLES });
  const content = buildContent(tables);
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const dir = join(root, 'data', 'original', 'db');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'content.json'), JSON.stringify(content));
  const game = buildGameSubset(content);
  writeFileSync(join(dir, 'game.json'), JSON.stringify(game));
  writeFileSync(join(dir, 'lab.json'), JSON.stringify(buildLabSubset(content)));
  console.log('игровой пакет:', game.zone.cells.length, 'клеток,', Object.keys(game.items).length, 'предметов,', Object.keys(game.mobs).length, 'мобов,', JSON.stringify(game).length, 'байт');
  for (const [k, v] of Object.entries(content)) if (typeof v === 'object') console.log(k.padEnd(16), Array.isArray(v) ? v.length : Object.keys(v).length);
}
if (import.meta.url === `file://${process.argv[1]}`) main();
