#!/usr/bin/env node
// Импорт текстов оригинала из CSV-файлов переводов (репозиторий GamePHP, папка game_other/trans).
//
//   node tools/import/import-texts.mjs --src ../gamephp/game_other/trans
//
// Результат: data/original/generated/*.json — каталоги «оригинальный ID → тексты».
// Ничего не придумывает и не меняет: только переносит то, что есть в источнике.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decode, parseCsv, textsFromRows } from './csv.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map(a => a.trim().split(/\s+(.+)/)));
const src = args.src;
if (!src || !existsSync(src)) { console.error('Укажите папку с CSV: --src <путь к game_other/trans>'); process.exit(1); }

const SOURCES = [
  // колонки TheLastCity: ID; рус; кит; рус; кит; рус; кит → название, краткое, полное
  { file: 'TheLastCity_text2translate.csv', out: 'texts.ru.json', lang: 'ru', cols: { name: 1, short: 3, long: 5 }, note: 'Все тексты игры по-русски (мобы, Семьи, предметы, справка)' },
  { file: 'Перевод города английского. Карта1_eng1.csv', out: 'map.en.json', lang: 'en', note: 'Клетки карты города (английский перевод)' },
  { file: 'eng.csv', out: 'items.en.json', lang: 'en', note: 'Предметы (английский перевод)' },
  { file: 'pol_22_06_10.csv', out: 'texts.pl.json', lang: 'pl', note: 'Польский перевод' }
];

const outDir = join(root, 'data', 'original', 'generated');
mkdirSync(outDir, { recursive: true });
const manifest = { generatedAt: new Date().toISOString(), tool: 'tools/import/import-texts.mjs', files: [] };
for (const s of SOURCES) {
  const p = join(src, s.file);
  if (!existsSync(p)) { console.warn('нет файла, пропускаю:', s.file); continue; }
  const texts = textsFromRows(parseCsv(decode(readFileSync(p))), s.cols);
  writeFileSync(join(outDir, s.out), JSON.stringify(texts, null, 0));
  manifest.files.push({ source: 'GamePHP/game_other/trans/' + s.file, out: s.out, lang: s.lang, entries: Object.keys(texts).length, note: s.note });
  console.log(`${s.file} → ${s.out}: ${Object.keys(texts).length} записей`);
}
writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
