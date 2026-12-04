#!/usr/bin/env node
// Импорт оригинальных картинок из папки сайта (game/image):
//   предметы: image/item/<item_id>_<128|176|240>.gif   (main/item_info.tmpl) → assets/items/<item_id>.gif (размер 128)
//   монстры:  image/wall/char/av_3_<mob_id>.gif         (user_info.tmpl: av_<sex_id>_<avatar_id>; у моба sex_id = 3, avatar_id = mob_id, mob_load)
//             → assets/mobs/<mob_id>.gif (значок 40×40), image/wall/char/av_3_<mob_id>_176.jpg → assets/mobs-big/<mob_id>.jpg
// Берутся только item_id и mob_id игрового пакета (data/original/db/game.json) — автономная сборка не раздувается.
// Новых ID не придумываем: файл без такого ID в game.item / game.mob_stat пропускается.
//   node tools/import/import-images.mjs --src D:/GptCodex/game/image [--all]
import { readdirSync, copyFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };

// Оригинальные значки шапки и меню: путь в game/image -> имя в assets/ui
export const UI_FILES = {
  'design/th_0/status_hp.gif': 'hp.gif',                 // main.tmpl: «Здоровье: …» (status_hp)
  'design/th_0/status_ferr_coin.gif': 'ferr.gif',        // ферры (main.tmpl:151-158, money_info.tmpl)
  'design/th_0/status_gold_coin.gif': 'gold.gif',        // респекты
  'design/th_0/status_quest_coin.gif': 'quest_coin.gif', // Знаки Защитника
  'design/th_0/status_premium.gif': 'premium.gif',       // благословение (main.tmpl:119-121)
  'design/th_0/fast_menu.gif': 'fast_menu.gif',          // top_menu: «К меню»
  'design/th_0/fast_info.gif': 'fast_info.gif',          // «К информации»
  'design/th_0/fast_reload.gif': 'fast_reload.gif',      // «Обновить»
  'design/th_0/bul.gif': 'bul.gif',                      // маркер пункта меню
  'design/0/header.gif': 'header.gif'                    // шапка «Город без надежды»
};

export function itemFiles(files, size = 128) {
  const out = {};
  for (const f of files) { const m = f.match(/^(\d+)_(\d+)\.(gif|png|jpe?g)$/i); if (m && +m[2] === size) out[+m[1]] = f; }
  return out;
}
export function mobFiles(files) {
  const icon = {}, big = {};
  for (const f of files) {
    let m = f.match(/^av_3_(\d+)\.gif$/i); if (m) icon[+m[1]] = f;
    m = f.match(/^av_3_(\d+)_176\.jpg$/i); if (m) big[+m[1]] = f;
  }
  return { icon, big };
}

function main() {
  const src = arg('--src');
  if (!src) { console.error('Укажите --src <папка image сайта оригинала>'); process.exit(1); }
  const game = JSON.parse(readFileSync(join(root, 'data', 'original', 'db', 'game.json'), 'utf8'));
  const all = process.argv.includes('--all');
  const content = all ? JSON.parse(readFileSync(join(root, 'data', 'original', 'db', 'content.json'), 'utf8')) : game;
  const out = (d) => { const p = join(root, 'assets', d); mkdirSync(p, { recursive: true }); return p; };
  const items = itemFiles(readdirSync(join(src, 'item')));
  let ni = 0;
  for (const id of Object.keys(content.items)) if (items[id]) { copyFileSync(join(src, 'item', items[id]), join(out('items'), `${id}.gif`)); ni++; }
  const charDir = join(src, 'wall', 'char');
  let nm = 0, nb = 0;
  if (existsSync(charDir)) {
    const { icon, big } = mobFiles(readdirSync(charDir));
    for (const id of Object.keys(content.mobs)) {
      if (icon[id]) { copyFileSync(join(charDir, icon[id]), join(out('mobs'), `${id}.gif`)); nm++; }
      if (big[id]) { copyFileSync(join(charDir, big[id]), join(out('mobs-big'), `${id}.jpg`)); nb++; }
    }
  }
  // 0.14: значки шапки (main.tmpl, money_info.tmpl, theme0.json) и звания (rank/<sex_id>/<faction_id>_<rank_id>.gif)
  let nu = 0, nr = 0;
  for (const [file, name] of Object.entries(UI_FILES)) {
    const p = join(src, file);
    if (existsSync(p)) { copyFileSync(p, join(out('ui'), name)); nu++; }
  }
  for (const sex of [1, 2]) {
    const dir = join(src, 'rank', String(sex));
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) {
      const m = f.match(/^(\d+)_(\d+)\.(gif|png)$/i);
      if (m && (content.ranks || []).some(r => r.factionId === +m[1] && r.rankId === +m[2])) { copyFileSync(join(dir, f), join(out('ranks'), `${sex}_${m[1]}_${m[2]}.${m[3].toLowerCase()}`)); nr++; }
    }
  }
  console.log(`значков шапки: ${nu} из ${Object.keys(UI_FILES).length}; званий: ${nr}`);
  console.log(`предметов: ${ni} из ${Object.keys(content.items).length}; значков мобов: ${nm}; портретов мобов: ${nb} из ${Object.keys(content.mobs).length}`);
}
if (import.meta.url === `file://${process.argv[1]}`) main();
