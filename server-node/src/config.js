// Настройки игрового сервера 2.5D. Пароли базы — из app/.env сервера PHP (его пишет DoomCity Server Manager),
// в репозитории их нет. Системные переменные важнее файла (как в php_game src/Config/Env.php).
import { readFileSync, existsSync } from 'node:fs';

export function readEnvFile(path) {
  const out = {};
  if (!path || !existsSync(path)) return out;
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('='); if (i <= 0) continue;
    let v = line.slice(i + 1).trim();
    if (v.length >= 2 && ((v[0] === '"' && v.at(-1) === '"') || (v[0] === "'" && v.at(-1) === "'"))) v = v.slice(1, -1);
    out[line.slice(0, i).trim()] = v;
  }
  return out;
}

export function loadConfig(env = process.env) {
  const file = readEnvFile(env.PHP_ENV_FILE || '');
  const get = (k, d = '') => (env[k] ?? file[k] ?? d);
  // как PdoFactory в php_game: у роли php_game_app по умолчанию «только чтение», запись включается явно;
  // ключи входа Node только читает
  const db = (user, password, readOnly) => ({
    host: get('DB_HOST', '127.0.0.1'), port: Number(get('DB_PORT', '5432')), database: get('DB_NAME', 'php_game_dev'),
    user, password, max: 8, idleTimeoutMillis: 30000, application_name: 'doomcity-25d-node',
    options: `-c default_transaction_read_only=${readOnly ? 'on' : 'off'} -c client_encoding=UTF8`,
  });
  return {
    port: Number(get('GAME_PORT', '8792')),
    host: get('GAME_HOST', '127.0.0.1'),
    // PHP-сервер 2.5D (вход, регистрация, аккаунты): запросы /api/* пересылаются ему — у игры один адрес
    phpUrl: get('PHP_URL', 'http://127.0.0.1:8791').replace(/\/+$/, ''),
    tunnelHost: get('FRIEND_TEST_HOST', ''),
    app: db(get('DB_APP_USER', 'php_game_app'), get('DB_APP_PASSWORD'), false),
    identity: db(get('DB_IDENTITY_USER', 'php_game_identity'), get('DB_IDENTITY_PASSWORD'), true),
    saveEveryMs: Number(get('GAME_WORLD_SAVE_MS', '30000')),
    actionLogDays: Number(get('GAME_ACTION_LOG_DAYS', '3')),
  };
}
