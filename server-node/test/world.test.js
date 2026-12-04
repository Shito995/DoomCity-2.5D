// Тесты игрового сервера 2.5D без базы: правила считает сервер, подделка координат и повторы не проходят.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, MOVE } from '../src/World.js';
import { Game } from '../src/Game.js';

function clock(start = 1_000_000) { const c = { t: start, now: () => c.t, add: (ms) => { c.t += ms; } }; return c; }

// Путь с честной скоростью; как в игре, о себе герой сообщает не на каждом шаге — пропускаем точки в препятствиях
function walk(w, p, c, to) {
  let { x, z } = p.lastPos;
  for (let k = 0; k < 400; k++) {
    const dx = to.x - x, dz = to.z - z, d = Math.hypot(dx, dz);
    if (d < 0.5) return true;
    const s = Math.min(d, MOVE.speed * 0.9);
    c.add(1000); x += dx / d * s; z += dz / d * s;
    if (w.g.collision.isBlocked(x, z, 0)) continue;
    const r = w.run(p, 'reportPosition', { x, z });
    if (!r.ok) return r;
  }
  return false;
}

test('телепорт и слишком быстрый шаг отклоняются, герой остаётся там, где он по данным сервера', () => {
  const c = clock(); const w = new World({ seed: 3, now: c.now });
  const p = w.attach(1, { name: 'Tester', sexId: 1 }, null);
  const start = { ...p.char.location };
  c.add(1000);
  const r = w.run(p, 'reportPosition', { x: start.x + 60, z: start.z });
  assert.equal(r.ok, false); assert.equal(r.error.code, 'POSITION_REJECTED');
  assert.deepEqual(r.data.location, start);
  assert.equal(p.char.location.x, start.x);
  c.add(3000);
  assert.equal(w.run(p, 'reportPosition', { x: start.x + 12, z: start.z }).ok, true);
});

test('имя и пол — только серверные; тест боя и отладка на сервере недоступны', () => {
  const w = new World({ seed: 3 });
  const p = w.attach(1, { name: 'Tester', sexId: 1 }, null);
  const r = w.run(p, 'setAppearance', { name: 'Hacker', sexId: 2, look: { skin: 2 } });
  assert.equal(r.player.name, 'Tester'); assert.equal(r.player.sexId, 1); assert.equal(r.player.look.skin, 2);
  for (const m of ['labStartCombat', 'labSimulate', 'debugAddSkill', 'resetProgress']) assert.equal(w.run(p, m, {}).error.code, 'UNKNOWN_METHOD');
});

test('бой только с тварью рядом; урон и награды считает сервер; тварь в бою не видна другому герою', () => {
  const c = clock(); const w = new World({ seed: 3, now: c.now });
  const p = w.attach(1, { name: 'Tester', sexId: 1 }, null);
  const near = [...w.g.monsters.values()].filter(m => !m.dead && m.cx === 54 && m.cy === -3)[0];
  assert.ok(near, 'есть тварь на соседней клетке');
  c.add(1000);
  assert.equal(w.run(p, 'startCombat', { monsterId: near.id, playerPos: p.lastPos }).error.code, 'TOO_FAR');
  const spot = [[-2, 0], [2, 0], [0, 2], [0, -2], [-3, 3], [3, -3]].map(([a, b]) => ({ x: near.x + a, z: near.z + b })).find(q => !w.g.collision.isBlocked(q.x, q.z, 0));
  const got = walk(w, p, c, spot);
  assert.equal(got, true, 'дошёл до твари: ' + JSON.stringify(got));
  const r = w.run(p, 'startCombat', { monsterId: near.id, playerPos: p.lastPos, monsters: [{ id: near.id, x: 0, z: 0 }] });
  assert.equal(r.ok, true, JSON.stringify(r.error));
  assert.ok(r.data.combat.units.some(u => u.id === near.id));
  const p2 = w.attach(2, { name: 'Other', sexId: 2 }, null);
  const seen = w.run(p2, 'getChunkMonsters', { cx: near.cx, cy: near.cy }).data.monsters.find(m => m.id === near.id);
  assert.equal(seen?.inCombat, true, 'другой герой видит тварь занятой');
  const turn = w.run(p, 'combatEndTurn', {});
  assert.equal(turn.ok, true);
  assert.ok(Array.isArray(turn.events));
});

test('сохранение и загрузка героя: прогресс один (тот же char после перезапуска сервера)', () => {
  const w = new World({ seed: 3 });
  const p = w.attach(7, { name: 'Saver', sexId: 1 }, null);
  p.char.money = 1234; p.char.skills[1] = 40;
  const saved = JSON.parse(JSON.stringify(w.serialize(p)));
  const w2 = new World({ seed: 9 });
  const q = w2.attach(7, { name: 'Saver', sexId: 1 }, saved);
  assert.equal(q.char.money, 1234); assert.equal(q.char.skills[1], 40);
  assert.equal(w2.run(q, 'getPlayer').player.money, 1234);
  assert.deepEqual(w2.mirror(q), { level: q.char.lvl, hp: Math.round(q.char.hp), locX: q.char.location.cx, locY: -q.char.location.cy, factionId: q.char.factionId });
});

// Хранилище в памяти: те же обязанности, что у Store (версия строки, ключи действий)
class MemStore {
  constructor() { this.states = new Map(); this.log = new Map(); this.saves = 0; }
  async accountByToken() { return null; }
  async roleOf() { return 'player'; }
  async characterOf(accountId) { return { characterId: accountId * 10, name: 'Player' + accountId, sexId: 1, look: null }; }
  async loadState(id) { return this.states.get(id) || null; }
  async previousResponse(id, key) { return this.log.get(id + ':' + key) || null; }
  async save(id, version, state, mirror, action) {
    const cur = this.states.get(id);
    if ((cur?.version ?? null) !== version) throw Object.assign(new Error('conflict'), { code: 'STATE_CONFLICT' });
    const next = (version || 0) + 1; this.saves++;
    this.states.set(id, { state: JSON.parse(JSON.stringify(state)), version: next });
    if (action) this.log.set(id + ':' + action.key, { method: action.method, response: JSON.parse(JSON.stringify(action.response)) });
    return next;
  }
  async loadWorld() { return null; }
  async saveWorld() {}
}

test('повтор действия с тем же ключом не выполняется второй раз (нет дублей); без ключа — отказ', async () => {
  const c = clock(); const store = new MemStore();
  const game = new Game({ store, world: new World({ seed: 3, now: c.now }), log: { error() {} } });
  const acc = { accountId: 1, login: 'Player1' };
  const init = await game.call(acc, 'init', {});
  assert.equal(init.ok, true);
  assert.equal((await game.call(acc, 'equipItem', { itemId: 1 })).error.code, 'NO_ACTION_KEY');
  c.add(2000);
  const loc = init.data.location, key = '6f1c2a4e-1b2c-4d3e-8f90-123456789abc';
  const a = await game.call(acc, 'reportPosition', { x: loc.x + 8, z: loc.z }, key);
  assert.equal(a.ok, true);
  const savesAfter = store.saves;
  c.add(2000);
  const b = await game.call(acc, 'reportPosition', { x: loc.x + 16, z: loc.z }, key);
  assert.equal(b.repeated, true); assert.equal(b.data.location.x, a.data.location.x);
  assert.equal(store.saves, savesAfter, 'повтор ничего не записал');
  assert.equal((await game.call(acc, 'combatEndTurn', {}, key)).error.code, 'ACTION_KEY_REUSED');
});

test('действия одного героя идут строго по очереди', async () => {
  const c = clock(); const store = new MemStore();
  const game = new Game({ store, world: new World({ seed: 3, now: c.now }), log: { error() {} } });
  const acc = { accountId: 2, login: 'Player2' };
  await game.call(acc, 'init', {});
  const v0 = store.states.get(20).version;
  const keys = Array.from({ length: 5 }, (_, i) => `6f1c2a4e-1b2c-4d3e-8f90-12345678900${i}`);
  const res = await Promise.all(keys.map(k => game.call(acc, 'setAppearance', { look: { skin: 1 } }, k)));
  assert.ok(res.every(r => r.ok));
  assert.equal(store.states.get(20).version, v0 + 5, 'пять действий — пять записей подряд, без потерь');
});
