#!/usr/bin/env node
// Импорт данных из БД оригинала (MySQL или PostgreSQL) в data/original/db/index.js.
//
//   DC_DB_DRIVER=mysql DC_DB_HOST=127.0.0.1 DC_DB_NAME=site DC_DB_USER=... DC_DB_PASS=... \
//     node tools/import/import-db.mjs [--dry-run]
//
// Пароли берутся ТОЛЬКО из переменных окружения (или .env.local, который не коммитится).
// Драйверы ставятся отдельно, когда понадобятся: npm i -D mysql2  (или)  npm i -D pg
// Скрипты оригинала (dps.pl) работали с PostgreSQL (DBD::Pg), поэтому поддерживаются оба.
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DB_MAPPING } from './db-mapping.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dry = process.argv.includes('--dry-run');
const env = (k, d) => process.env[k] ?? d;
const cfg = { driver: env('DC_DB_DRIVER', 'mysql'), host: env('DC_DB_HOST', '127.0.0.1'), port: env('DC_DB_PORT'), database: env('DC_DB_NAME'), user: env('DC_DB_USER'), password: env('DC_DB_PASS') };

async function connect() {
  if (cfg.driver === 'mysql') {
    const mysql = await import('mysql2/promise').catch(() => null);
    if (!mysql) throw new Error('Нет драйвера: npm i -D mysql2');
    const c = await mysql.createConnection({ ...cfg, port: cfg.port ? +cfg.port : 3306 });
    return { query: async (sql) => (await c.query(sql))[0], close: () => c.end() };
  }
  if (cfg.driver === 'pg') {
    const pg = await import('pg').catch(() => null);
    if (!pg) throw new Error('Нет драйвера: npm i -D pg');
    const c = new pg.default.Client({ ...cfg, port: cfg.port ? +cfg.port : 5432 });
    await c.connect();
    return { query: async (sql) => (await c.query(sql)).rows, close: () => c.end() };
  }
  throw new Error('DC_DB_DRIVER должен быть mysql или pg');
}

// Перевод строки БД в запись по таблице соответствия.
export function mapRow(row, spec) {
  const out = {};
  for (const [col, field] of Object.entries(spec.fields || {})) if (col in row) out[field] = row[col];
  return out;
}

async function main() {
  if (dry) { console.log('План импорта (без подключения):'); for (const [t, s] of Object.entries(DB_MAPPING)) console.log(`  ${t} → ${s.target} [${s.status}]`); return; }
  if (!cfg.database || !cfg.user) { console.error('Задайте DC_DB_NAME, DC_DB_USER, DC_DB_PASS (см. .env.example)'); process.exit(1); }
  const db = await connect();
  const out = { importedAt: new Date().toISOString(), items: {}, monsters: {}, locations: {}, raw: {} };
  try {
    for (const [table, spec] of Object.entries(DB_MAPPING)) {
      if (spec.status === 'unknown') { console.warn('пропуск (таблица неизвестна):', table); continue; }
      const rows = await db.query(`select * from ${table}${spec.filter ? ' where ' + spec.filter : ''}`);
      out.raw[spec.target] = rows.map(r => ({ ...mapRow(r, spec), _key: Array.isArray(spec.key) ? spec.key.map(k => r[k]).join('_') : r[spec.key] }));
      console.log(`${table}: ${rows.length} строк`);
    }
  } finally { await db.close(); }
  // Сведение в формат слоя data/original/db (ключ — info_id предмета/места). Атаки собираются из attack_type.
  const attack = Object.fromEntries((out.raw.attackTypes || []).map(a => [a._key, a]));
  for (const it of out.raw.items || []) {
    const id = it.infoId ?? it._key;
    out.items[id] = { itemId: it._key, range: it.range, clip: it.clip || 0, minLevel: it.minLevel,
      attackTypes: [it.attack1Type, it.attack2Type].filter(Boolean).map(t => ({ type: t, ...attack[t] })) };
  }
  for (const l of out.raw.locations || []) out.locations[l.infoId] = { locX: l.locX, locY: l.locY };
  const file = join(root, 'data', 'original', 'db', 'index.js');
  writeFileSync(file, `// Сгенерировано tools/import/import-db.mjs ${out.importedAt}. Не редактировать вручную.\nexport const DB = ${JSON.stringify({ importedAt: out.importedAt, items: out.items, monsters: out.monsters, locations: out.locations }, null, 1)};\n`);
  writeFileSync(join(root, 'data', 'original', 'db', 'raw.json'), JSON.stringify(out.raw));
  console.log('Записано:', file);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e.message); process.exit(1); });
