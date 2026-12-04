// Игровой сервис: герой входит по ключу PHP → загружается из базы в общий мир → действия по очереди →
// каждое изменяющее действие сохраняется в базу вместе с ключом действия (повтор = прежний ответ).
import { createHash } from 'node:crypto';
import { World, READ_METHODS, WRITE_METHODS } from './World.js';
import { isActionKey } from './Store.js';

const TOKEN = /^[0-9a-f]{64}$/i;

export class Game {
  constructor({ store, world = new World(), log = console, onPlayer = null }) {
    Object.assign(this, { store, world, log, onPlayer });
    this.queues = new Map();     // characterId -> Promise (действия героя строго по очереди)
    this.versions = new Map();   // characterId -> версия строки в базе
    this.tokens = new Map();     // sha256(ключ) -> { account, at }
    this.seen = new Map();       // characterId -> время последнего действия (выгрузка неактивных)
  }

  async start() {
    this.world.loadWorld(await this.store.loadWorld());
  }

  /** Аккаунт по заголовку Authorization: Bearer <ключ> (проверка в базе, кэш на минуту). */
  async auth(header) {
    const m = /^Bearer\s+(\S+)$/i.exec(String(header || '').trim());
    if (!m || !TOKEN.test(m[1])) return null;
    const hash = createHash('sha256').update(m[1].toLowerCase()).digest('hex');
    const hit = this.tokens.get(hash);
    if (hit && Date.now() - hit.at < 60000) return hit.account;
    const account = await this.store.accountByToken(hash);
    if (account) account.role = await this.store.roleOf(account.accountId);
    if (account) this.tokens.set(hash, { account, at: Date.now() }); else this.tokens.delete(hash);
    return account;
  }

  forgetToken(header) {
    const m = /^Bearer\s+(\S+)$/i.exec(String(header || '').trim());
    if (m) this.tokens.delete(createHash('sha256').update(m[1].toLowerCase()).digest('hex'));
  }

  async _player(account) {
    const identity = await this.store.characterOf(account.accountId);
    if (!identity) return null;
    const id = identity.characterId;
    let p = this.world.players.get(id);
    if (!p) {
      const saved = await this.store.loadState(id);
      p = this.world.players.get(id) || this.world.attach(id, identity, saved?.state || null);
      if (!this.versions.has(id)) this.versions.set(id, saved ? saved.version : null);
      if (!saved) await this._persist(id, p, null);   // первая запись: новый герой сразу в базе
    }
    p.identity = identity; p.char.name = identity.name; p.char.sexId = identity.sexId;
    return { id, p };
  }

  _queue(id, fn) {
    const prev = this.queues.get(id) || Promise.resolve();
    const next = prev.then(fn, fn);
    this.queues.set(id, next.catch(() => {}));
    return next;
  }

  async _persist(id, p, action) {
    const version = this.versions.get(id) ?? null;
    const v = await this.store.save(id, version, this.world.serialize(p), this.world.mirror(p), action);
    this.versions.set(id, v);
    p.dirty = false;
  }

  /**
   * Действие героя. actionKey — UUID от клиента для изменяющих действий: повтор (обрыв сети, двойное нажатие)
   * с тем же ключом получает прежний ответ и ничего не меняет.
   */
  async call(account, method, params, actionKey) {
    if (!READ_METHODS.has(method) && !WRITE_METHODS.has(method)) return { ok: false, error: { code: 'UNKNOWN_METHOD', message: 'Неизвестное действие' } };
    const write = WRITE_METHODS.has(method);
    if (write && !isActionKey(actionKey)) return { ok: false, error: { code: 'NO_ACTION_KEY', message: 'Нет ключа действия' } };
    const found = await this._player(account);
    if (!found) return { ok: false, error: { code: 'NO_CHARACTER', message: 'Сначала создайте героя' } };
    const { id, p } = found;
    return this._queue(id, async () => {
      this.seen.set(id, Date.now());
      if (write) {
        const prev = await this.store.previousResponse(id, actionKey);
        if (prev) return prev.method === method ? { ...prev.response, repeated: true } : { ok: false, error: { code: 'ACTION_KEY_REUSED', message: 'Ключ действия уже использован' } };
      }
      const before = JSON.stringify(p.char);
      const res = this.world.run(p, method, params);
      const changed = write || p.dirty || JSON.stringify(p.char) !== before;
      if (changed) {
        try {
          await this._persist(id, p, write ? { key: actionKey, method, response: res } : null);
        } catch (e) {
          // в базу не записалось — в памяти возвращаем как было, клиент повторит с тем же ключом
          this.log.error('[game] save', id, method, e.message);
          // в памяти — не то, что в базе: выгружаем героя, следующее действие загрузит его из базы заново
          this.world.detach(id); this.versions.delete(id);
          return { ok: false, error: { code: e.code === 'STATE_CONFLICT' ? 'STATE_CONFLICT' : 'SAVE_FAILED', message: 'Сервер не сохранил действие, попробуйте ещё раз' } };
        }
      }
      this.onPlayer?.(account, id, res);
      return res;
    });
  }

  /** Выгрузка героев, которые давно ничего не делали (их состояние уже в базе). */
  async sweep(idleMs = 15 * 60 * 1000) {
    for (const [id, t] of this.seen) {
      if (Date.now() - t < idleMs) continue;
      const p = this.world.players.get(id);
      if (p && p.combat && !p.combat.result) continue;   // в бою не выгружаем
      await this._queue(id, async () => { if (p?.dirty) await this._persist(id, p, null); this.world.detach(id); this.versions.delete(id); this.seen.delete(id); });
    }
  }

  async saveWorld() { await this.store.saveWorld(this.world.worldState()); }

  async flushAll() {
    for (const [id, p] of this.world.players) if (p.dirty) await this._queue(id, () => this._persist(id, p, null)).catch(e => this.log.error('[game] flush', id, e.message));
    await this.saveWorld();
  }
}
