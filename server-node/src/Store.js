// PostgreSQL — единственный источник данных героя 2.5D (php_game миграция 103: схема game25d).
//   character_state — прогресс героя (одна строка на персонажа, версия для защиты от одновременной записи);
//   action_log      — ключи действий: повтор с тем же ключом получает сохранённый ответ, ничего не меняя;
//   world_state     — общий мир (вещи на земле, население клеток).
// Сохранение действия — одна транзакция: состояние + ключ действия + копия уровня/здоровья/клетки в player.player_character.
import pg from 'pg';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isActionKey = (k) => typeof k === 'string' && UUID.test(k);

export class Store {
  constructor(cfg) {
    this.app = new pg.Pool(cfg.app);
    this.identity = new pg.Pool(cfg.identity);
  }

  async close() { await Promise.allSettled([this.app.end(), this.identity.end()]); }

  /** Аккаунт по ключу входа (его выдаёт PHP: /api/v1/login). В базе — только SHA-256 ключа. */
  async accountByToken(tokenHash) {
    const r = await this.identity.query(
      `SELECT a.account_id, a.login, a.status FROM identity.api_token t JOIN identity.account a ON a.account_id = t.account_id
        WHERE t.token_hash = $1 AND t.revoked_at IS NULL AND t.expires_at > CURRENT_TIMESTAMP AND t.session_version = a.session_version`, [tokenHash]);
    const row = r.rows[0];
    return row && row.status === 'active' ? { accountId: Number(row.account_id), login: row.login } : null;
  }

  async roleOf(accountId) {
    const r = await this.identity.query('SELECT admin_role FROM identity.admin_principal WHERE account_id = $1 AND revoked_at IS NULL', [accountId]);
    const role = r.rows[0]?.admin_role;
    return role === 'owner' ? 'superadmin' : role === 'administrator' ? 'admin' : 'player';
  }

  /** Персонаж аккаунта (создаёт PHP) и его внешность. */
  async characterOf(accountId) {
    const r = await this.app.query(
      `SELECT c.character_id, c.name, c.sex_id, l.look FROM player.player_character c
         LEFT JOIN player.character_look l ON l.character_id = c.character_id WHERE c.account_id = $1`, [accountId]);
    const row = r.rows[0];
    return row ? { characterId: Number(row.character_id), name: row.name, sexId: Number(row.sex_id), look: row.look || null } : null;
  }

  async loadState(characterId) {
    const r = await this.app.query('SELECT state, version FROM game25d.character_state WHERE character_id = $1', [characterId]);
    return r.rows[0] ? { state: r.rows[0].state, version: Number(r.rows[0].version) } : null;
  }

  async previousResponse(characterId, actionKey) {
    const r = await this.app.query('SELECT method, response FROM game25d.action_log WHERE character_id = $1 AND action_key = $2', [characterId, actionKey]);
    return r.rows[0] || null;
  }

  /**
   * Сохранить результат действия. version — версия, с которой герой был загружен; другая версия в базе означает,
   * что состояние меняли в обход этого процесса (второй экземпляр сервера, админка) — тогда ошибка, не перезапись.
   * @returns новая версия
   */
  async save(characterId, version, state, mirror, action) {
    const db = await this.app.connect();
    try {
      await db.query('BEGIN');
      let next;
      if (version == null) {
        const r = await db.query(
          `INSERT INTO game25d.character_state (character_id, state, state_version) VALUES ($1, $2, $3)
           ON CONFLICT (character_id) DO NOTHING RETURNING version`, [characterId, state, state.stateVersion]);
        if (!r.rows[0]) throw Object.assign(new Error('Состояние героя уже создано другим процессом'), { code: 'STATE_CONFLICT' });
        next = Number(r.rows[0].version);
      } else {
        const r = await db.query(
          `UPDATE game25d.character_state SET state = $3, state_version = $4, version = version + 1, updated_at = CURRENT_TIMESTAMP
            WHERE character_id = $1 AND version = $2 RETURNING version`, [characterId, version, state, state.stateVersion]);
        if (!r.rows[0]) throw Object.assign(new Error('Состояние героя изменилось в другом месте'), { code: 'STATE_CONFLICT' });
        next = Number(r.rows[0].version);
      }
      if (action) {
        await db.query('INSERT INTO game25d.action_log (character_id, action_key, method, response) VALUES ($1, $2, $3, $4)',
          [characterId, action.key, action.method, action.response]);
      }
      if (mirror) {
        await db.query(
          `UPDATE player.player_character SET level = $2, hp = $3, loc_x = $4, loc_y = $5, faction_id = $6, version = version + 1
            WHERE character_id = $1`, [characterId, mirror.level, mirror.hp, mirror.locX, mirror.locY, mirror.factionId]);
      }
      await db.query('COMMIT');
      return next;
    } catch (e) {
      await db.query('ROLLBACK').catch(() => {});
      throw e;
    } finally { db.release(); }
  }

  async pruneActions(days) {
    await this.app.query(`DELETE FROM game25d.action_log WHERE created_at < CURRENT_TIMESTAMP - make_interval(days => $1)`, [days]);
  }

  async loadWorld() {
    const r = await this.app.query("SELECT state FROM game25d.world_state WHERE world_key = 'main'");
    return r.rows[0]?.state || null;
  }

  async saveWorld(state) {
    await this.app.query(
      `INSERT INTO game25d.world_state (world_key, state) VALUES ('main', $1)
       ON CONFLICT (world_key) DO UPDATE SET state = EXCLUDED.state, updated_at = CURRENT_TIMESTAMP`, [state]);
  }

  // ---------- для админки 2.5D ----------
  async listCharacters(limit = 100) {
    const r = await this.app.query(
      `SELECT c.character_id, c.name, c.level, c.hp, c.loc_x, c.loc_y, s.updated_at FROM player.player_character c
         LEFT JOIN game25d.character_state s ON s.character_id = c.character_id ORDER BY c.character_id DESC LIMIT $1`, [limit]);
    return r.rows;
  }
}
