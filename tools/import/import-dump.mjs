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
  'bonus', 'perk', 'perk_need', 'quest_list', 'quest_building', 'quest_regular', 'quest_turn', 'quest_turn_type', 'info_text0',
  'building_ruin', 'ruin_desc', 'ruin_drop_item', 'building_fishing', 'perk_building', 'tmpl_text', 'rank', 'bank_place_cost'
];

// Экраны построек оригинала, тексты которых (game.tmpl_text → info_text0) нужны клиенту.
const UI_TEMPLATES = ['hospital', 'training', 'ruin', 'portal', 'workshop', 'table', 'altar', 'fish', 'mercenary', 'auct', 'cityhall', 'quest_building', 'lombard', 'shop', 'casino',
  'perk_building', 'perk_info', 'perk_forget', 'item_list', 'item_info', 'item_info2', 'loc_item_list', 'stat_and_skill'];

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
  out.skillTitles = Object.fromEntries((t.skill || []).map(s => [s.skill_id, name(s.info_id)]));   // 0.14.4: полное название (info_id)
  out.stats = Object.fromEntries((t.stat || []).map(s => [s.stat_id, s.comment]));
  out.itemTypes = Object.fromEntries((t.item_type || []).map(s => [s.item_type, s.info]));

  out.items = Object.fromEntries((t.item || []).map(i => [i.item_id, {
    itemId: n0(i.item_id), infoId: num(i.info_id), name: i.item_name, ...T(i.info_id, true),
    slot: n0(i.slot_id), slotAdd: n0(i.slot_add), itemType: n0(i.item_type), dam: n0(i.dam), def: n0(i.def), weight: n0(i.weight), cost: n0(i.cost),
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
    out.bonuses[b.bonus_id] = { bonusId: n0(b.bonus_id), factionId: n0(b.faction_id), rating: n0(b.rating), infoId: num(b.info_id), name: name(b.info_id), values: v };
  }
  out.perks = Object.fromEntries((t.perk || []).map(p => [p.perk_id, { perkId: n0(p.perk_id), infoId: num(p.info_id), ...T(p.info_id), slotNeed: n0(p.slot_need), skillNeed: n0(p.skill_need),
    armorNeed: n0(p.armor_need), healthNeed: n0(p.health_p_need), rounds: n0(p.rounds), bonusId: n0(p.bonus_id), active: n0(p.is_active), branchId: n0(p.branch_id), coolDown: n0(p.cool_down) }]));
  for (const p of t.perk_need || []) if (out.perks[p.perk_id]) out.perks[p.perk_id].need = {
    level: n0(p.level), factionId: n0(p.faction_id), sexId: n0(p.sex_id), perkIdNeed: n0(p.perk_id_need), perkPoints: n0(p.perk_p),
    rating: n0(p.rating_resp), coin: n0(p.coin), coinGold: n0(p.coin_gold), coinQuest: n0(p.coin_quest),
    battles: n0(p.battle_count), victories: n0(p.victory_count), defeats: n0(p.defeat_count),
    skills: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].map(k => [k, n0(p['skill_' + k])]).filter(([, v]) => v)),
    stats: Object.fromEntries([1, 2, 3, 4].map(k => [k, n0(p['stat_' + k])]).filter(([, v]) => v)) };
  out.quests = Object.fromEntries((t.quest_list || []).map(q => [q.quest_id, { questId: n0(q.quest_id), infoId: num(q.info_id), ...T(q.info_id), comment: q.comment, level: n0(q.level), levelMax: n0(q.level_max), factionId: n0(q.faction_id), status: n0(q.status), auto: n0(q.auto) }]));
  out.questBuildings = {};
  for (const q of t.quest_building || []) if (q.is_active !== '0') (out.questBuildings[q.b_id] ||= []).push(n0(q.quest_id));
  for (const q of Object.values(out.quests)) { const src = (t.quest_list || []).find(x => x.quest_id === String(q.questId)); q.prevQuestId = n0(src?.d_quest_id); q.sexId = n0(src?.sex_id); q.ratingResp = n0(src?.rating_resp); q.long = texts[q.infoId]?.m3 || null; }
  // Шаги заданий (game.quest_turn): тип шага (game.quest_turn_type), параметры tt1..tt4, тексты шага (info_text0: m1 — что сделать, m2 — диалог).
  for (const st of t.quest_turn || []) {
    const q = out.quests[st.quest_id];
    if (!q) continue;
    const x = texts[st.info_id];
    (q.steps ||= {})[st.turn] = { turn: n0(st.turn), type: n0(st.turn_type), tt: [n0(st.tt1), n0(st.tt2), n0(st.tt3), n0(st.tt4)], comment: st.comment, infoId: num(st.info_id), title: x?.m1 || null, text: x?.m2 || null };
  }
  out.questTurnTypes = Object.fromEntries((t.quest_turn_type || []).map(r => [r.turn_type, r.info]));
  out.questRegular = (t.quest_regular || []).map(r => ({ questId: n0(r.quest_id), levelMin: n0(r.level_min), levelMax: n0(r.level_max), factionId: n0(r.faction_id), autoTake: n0(r.auto_take) }));
  // Руины (game.building_ruin): популяция, этажи, босс; описания переходов (ruin_desc) и добыча (ruin_drop_item).
  out.ruins = Object.fromEntries((t.building_ruin || []).map(r => [r.b_id, { bId: n0(r.b_id), popId: n0(r.pop_id), maxMobCount: n0(r.max_mob_count), roomDescId: n0(r.room_desc_id),
    turnsDescId: n0(r.turns_desc_id), maxTurns: n0(r.max_turns_count), minTurns: n0(r.min_turns_count), leveled: n0(r.leveled_flag), bossId: n0(r.boss_id), maxRuinLevel: n0(r.max_ruin_lvl),
    exitDescId: n0(r.exit_desc_id), bossLevel: n0(r.boss_lvl) }]));
  // Описания руин в порядке строк дампа (в оригинале запрос без ORDER BY): номер текста = 900000 + 100·desc_id + num
  // (php_game, миграция 085). Строка num = 0 — заголовок группы, в списки выбора не входит.
  out.ruinDesc = {};
  for (const d of t.ruin_desc || []) if (n0(d.num) > 0) (out.ruinDesc[d.desc_id] ||= []).push({ infoId: 900000 + 100 * n0(d.desc_id) + n0(d.num), text: d.comment });
  out.ruinDrops = {};
  for (const d of t.ruin_drop_item || []) (out.ruinDrops[d.b_id] ||= []).push({ itemId: n0(d.item_id), p: n0(d.p), min: n0(d.min_c), max: n0(d.max_c) });
  out.fishing = Object.fromEntries((t.building_fishing || []).map(f => [f.b_id, { bId: n0(f.b_id), level: n0(f.level), mobId: n0(f.mob_id), activity: n0(f.activity), size: n0(f.size), relief: n0(f.relief), position: n0(f.position), feed: n0(f.feed) }]));
  out.perkBuildings = {};
  for (const r of t.perk_building || []) (out.perkBuildings[r.b_id] ||= []).push(n0(r.perk_id));
  out.ranks = (t.rank || []).map(r => ({ factionId: n0(r.faction_id), rankId: n0(r.rank_id), rating: n0(r.rating), name: texts[r.info_id]?.m1 || null, nameF: texts[r.info_id]?.m2 || texts[r.info_id]?.m1 || null }));
  out.bankPlaceCost = (t.bank_place_cost || []).map(r => ({ place: n0(r.bpa), coin: n0(r.coin), gold: n0(r.coin_gold) })).sort((a, b) => a.place - b.place);
  out.uiTexts = {};
  for (const r of t.tmpl_text || []) {
    const tmpl = r.filename.split('/').at(-1).replace('.tmpl', '');   // ключ — имя шаблона (hospital, item_info2, perk_building…)
    if (!UI_TEMPLATES.includes(tmpl) || !texts[r.info_id]) continue;
    (out.uiTexts[tmpl] ||= {})[r.var_name] = texts[r.info_id].m1 || texts[r.info_id].m2;
  }
  return out;
}

// Зона, из которой собирается игровой пакет: связная область проходимых клеток от старта новичка
// (обход в ширину по move_cost > 0, 4 направления) + непроходимые соседи (река) для вида.
// Переходы (game.building_portal_way: туннели, «метро») тоже связывают клетки — так к лагерю
// подключаются Пустоши за рекой. bounds ограничивает обход регионом (чтобы туннель не увёл в город).
export function zoneCells(content, start = '53:2', inZone = null, bounds = null) {
  const walk = (k) => (content.map[k]?.moveCost || 0) > 0 && (!inZone || inZone(content.map[k]));
  const inB = (k) => { if (!bounds) return false; const [x, y] = k.split(':').map(Number); return x >= bounds.x0 && x <= bounds.x1 && y >= bounds.y0 && y <= bounds.y1; };
  const cellOf = (bId) => { const b = content.buildings[bId]; return b ? `${b.x}:${b.y}` : null; };
  const seen = new Set([start]), q = [start], edge = new Set();
  while (q.length) {
    const cur = q.shift();
    const [x, y] = cur.split(':').map(Number);
    if (bounds) for (const p of content.portals || []) {
      if (!p.active || cellOf(p.from) !== cur) continue;
      const k = cellOf(p.to);
      if (k && !seen.has(k) && inB(k) && walk(k)) { seen.add(k); q.push(k); }
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = `${x + dx}:${y + dy}`;
      if (seen.has(k)) continue;
      if (walk(k)) { seen.add(k); q.push(k); } else if (content.map[k]) edge.add(k);
    }
  }
  return { walkable: [...seen], edge: [...edge] };
}

// Игровой пакет: только то, что нужно клиенту для текущей зоны (полный content.json в сборку не входит).
// Столицы Семей (game.respawn, city 0) -- точки появления после выбора Семьи.
export function factionCapitals(content) {
  return Object.fromEntries(content.respawn.filter(r => r.cityId === 0 && r.factionId >= 1 && r.factionId <= 5).map(r => [r.factionId, `${r.x}:${r.y}`]));
}

// Регион новичка оригинала: остров Северный (лагерь) + Пустоши за туннелем (задания «Остров_(1-15)», quest 6000–6027).
export const NEWBIE_REGION = { x0: 50, x1: 62, y0: 0, y1: 12 };

export function buildGameSubset(content, starts = ['53:2']) {
  const cells = new Set(), edge = new Set();
  const add = (z) => { z.walkable.forEach(c => cells.add(c)); z.edge.forEach(c => edge.add(c)); };
  // 0.13: весь город оригинала -- все проходимые клетки game.map, непроходимые (река, граница) -- для вида.
  const capitals = factionCapitals(content);
  for (const [k, m] of Object.entries(content.map)) ((m.moveCost || 0) > 0 ? cells : edge).add(k);
  const map = {};
  for (const k of cells) map[k] = { ...content.map[k], walkable: true };
  for (const k of edge) if (!cells.has(k)) { const { long, ...m } = content.map[k]; map[k] = { ...m, walkable: false, closed: m.moveCost > 0 }; }
  const buildings = Object.fromEntries(Object.values(content.buildings).filter(b => cells.has(`${b.x}:${b.y}`)).map(b => [b.bId, b]));
  const shopItems = Object.fromEntries(Object.keys(buildings).filter(id => content.shopItems[id]).map(id => [id, content.shopItems[id]]));
  const ruins = Object.fromEntries(Object.keys(buildings).filter(b => content.ruins?.[b] && buildings[b].type === 8).map(b => [b, content.ruins[b]]));
  // в многоуровневой руине boss_id — номер ПОПУЛЯЦИИ босса (php_game: boss_population_id, com_building_ruin.pm:451)
  const pops = new Set([...Object.values(map).filter(m => m.walkable && m.popId).map(m => String(m.popId)), ...Object.values(ruins).flatMap(r => [String(r.popId), ...(r.bossId ? [String(r.bossId)] : [])])]);
  const mobPops = Object.fromEntries([...pops].filter(p => content.mobPops[p]).map(p => [p, content.mobPops[p]]));
  const groups = new Set(Object.values(mobPops).flatMap(p => p.groups.map(g => String(g.groupId))));
  const mobGroups = Object.fromEntries([...groups].filter(g => content.mobGroups[g]).map(g => [g, content.mobGroups[g]]));
  // Задания: всё, что выдают постройки зоны, обучение (101) и регулярные задания новичка — плюс цепочки (шаг 1009, d_quest_id).
  const questIds = new Set([...Object.keys(buildings).flatMap(b => content.questBuildings[b] || []), 101, ...(content.questRegular || []).map(r => r.questId)].map(String));
  for (let grew = true; grew;) {
    grew = false;
    for (const q of Object.values(content.quests)) {
      const add1 = (id) => { if (id && content.quests[id] && !questIds.has(String(id))) { questIds.add(String(id)); grew = true; } };
      if (questIds.has(String(q.questId))) for (const st of Object.values(q.steps || {})) if (st.type === 1009) st.tt.forEach(add1);
      if (q.prevQuestId && questIds.has(String(q.prevQuestId))) add1(q.questId);
    }
  }
  // Тексты шагов повторяются (один info_id на несколько шагов) — храним их один раз в questTexts.
  const questTexts = {};
  const quests = Object.fromEntries([...questIds].filter(q => content.quests[q]).map(q => {
    const src = content.quests[q];
    const steps = Object.fromEntries(Object.entries(src.steps || {}).map(([k, st]) => {
      const { title, text, comment, ...rest } = st;
      if (st.infoId && (title || text)) questTexts[st.infoId] = [title, text];
      return [k, rest];
    }));
    return [q, { ...src, steps }];
  }));
  const questSteps = Object.values(quests).flatMap(q => Object.values(q.steps || {}));
  const mobIds = new Set([...Object.values(mobGroups).flatMap(g => g.members.map(m => String(m.mobId))),
    ...questSteps.filter(s => [15, 26, 27].includes(s.type)).map(s => String(s.tt[0]))].filter(id => content.mobs[id]));
  // рыба мест рыбалки (game.building_fishing.mob_id) — тоже «мобы» с добычей
  const fishing = Object.fromEntries(Object.keys(buildings).filter(b => content.fishing?.[b]).map(b => [b, content.fishing[b]]));
  for (const f of Object.values(fishing)) if (content.mobs[f.mobId]) mobIds.add(String(f.mobId));
  const mobs = Object.fromEntries([...mobIds].map(id => [id, content.mobs[id]]));
  const mobDrops = Object.fromEntries([...mobIds].filter(id => content.mobDrops[id]).map(id => [id, content.mobDrops[id]]));
  const questItems = questSteps.filter(s => [2, 3, 5, 6, 7, 105, 1002].includes(s.type)).map(s => s.tt[0]);
  const ruinDrops = Object.fromEntries(Object.keys(ruins).filter(b => content.ruinDrops?.[b]).map(b => [b, content.ruinDrops[b]]));
  const itemIds = new Set([24, ...questItems, ...Object.values(ruinDrops).flat().map(d => d.itemId), ...content.startItems.map(s => s.itemId), ...Object.values(shopItems).flat().map(s => s.itemId),
    ...Object.values(mobs).map(m => m.weaponId), ...Object.values(mobDrops).flat().map(d => d.itemId)].map(String));
  // патроны к оружию из набора
  for (const id of [...itemIds]) { const it = content.items[id]; if (it?.needAmmoType) for (const a of Object.values(content.items)) if (a.ammoType === it.needAmmoType) itemIds.add(String(a.itemId)); }
  const items = Object.fromEntries([...itemIds].filter(id => content.items[id]).map(id => { const { long, ...it } = content.items[id]; return [id, it]; }));
  const atk = new Set(Object.values(items).flatMap(i => i.attacks).map(String));
  const attackTypes = Object.fromEntries([...atk].filter(a => content.attackTypes[a]).map(a => [a, content.attackTypes[a]]));
  const questBuildings = Object.fromEntries(Object.keys(buildings).filter(b => content.questBuildings[b]).map(b => [b, content.questBuildings[b]]));
  const { source, importedAt, slots, skills, stats, itemTypes, ammoTypes, buildingTypes, factions, respawn, startItems, regParams, levelDelta } = content;
  const needBonus = new Set([...Object.values(items).flatMap(i => [i.bonusDef, i.bonusRating, i.bonusAd]), ...Object.values(content.perks || {}).map(p => p.bonusId)].filter(Boolean).map(String));
  // Бонусы Семей: game.bonus с faction_id, не привязанные к вещам и перкам — «Бонус семьи …» (рейтинг 0),
  // «Бонус … Рейт» (с рейтинга 500), «Бонус новичков» (Семья 10). Плюс бонусы вещей и перков из набора.
  const bonuses = Object.fromEntries(Object.values(content.bonuses || {}).filter(b => b.factionId > 0 || needBonus.has(String(b.bonusId))).map(b => [b.bonusId, b]));
  const perks = content.perks || {};
  return { source, importedAt, zone: { starts, capitals, cells: [...cells].sort(), edge: [...edge].sort() }, bonuses, perks,
    slots, skills, stats, itemTypes, ammoTypes, buildingTypes, factions, respawn, startItems, regParams, levelDelta,
    map, buildings, shopItems, mobPops, mobGroups, mobs, mobDrops, items, attackTypes, quests, questBuildings,
    questTexts, questTurnTypes: content.questTurnTypes, questRegular: content.questRegular, ruins, ruinDrops,
    ruinDesc: content.ruinDesc, fishing,
    portals: (content.portals || []).filter(p => buildings[p.from] && buildings[p.to]), perkBuildings: Object.fromEntries(Object.entries(content.perkBuildings || {}).map(([b, list]) => [b, { name: content.buildings[b]?.name || null, cell: content.buildings[b] ? `${content.buildings[b].x}:${content.buildings[b].y}` : null, perks: list }])),
    ranks: content.ranks, skillTitles: content.skillTitles, uiTexts: content.uiTexts, bankPlaceCost: content.bankPlaceCost };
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
