// Чтение текстового дампа PostgreSQL (pg_dump, формат COPY ... FROM stdin).
// Возвращает таблицы выбранной схемы как массивы объектов. Значения — строки или null (\N).
import { readFileSync } from 'node:fs';

const unescape = (s) => s === '\\N' ? null : s.replace(/\\(.)/g, (_, c) => ({ t: '\t', n: '\n', r: '\r', b: '\b', f: '\f', v: '\v', '\\': '\\' })[c] ?? c);

export function readPgDump(file, { schema = 'game', tables = null } = {}) {
  const text = readFileSync(file, 'utf8');
  const out = {};
  let cur = null, cols = null, curSchema = null;
  for (const line of text.split('\n')) {
    if (cur) {
      if (line === '\\.') { cur = null; continue; }
      const vals = line.split('\t').map(unescape);
      const row = {};
      cols.forEach((c, i) => { row[c] = vals[i] ?? null; });
      out[cur].push(row);
      continue;
    }
    const sp = line.match(/^SET search_path = ([^,]+),/);
    if (sp) { curSchema = sp[1].trim(); continue; }
    const m = line.match(/^COPY (\S+) \((.*)\) FROM stdin;$/);
    if (m && curSchema === schema && (!tables || tables.includes(m[1]))) {
      cur = m[1]; cols = m[2].split(',').map(c => c.trim().replace(/"/g, '')); out[cur] = [];
    }
  }
  return out;
}
