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
  console.log(`предметов: ${ni} из ${Object.keys(content.items).length}; значков мобов: ${nm}; портретов мобов: ${nb} из ${Object.keys(content.mobs).length}`);
}
if (import.meta.url === `file://${process.argv[1]}`) main();
