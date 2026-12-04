// Подделанные и мусорные параметры действий не ломают состояние: деньги и вещи остаются целыми неотрицательными,
// ничего не появляется из воздуха (стоимость вещей + деньги не растут без боя).
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, WRITE_METHODS } from '../src/World.js';
import { BUILDINGS, CATALOG } from '../../data/registry.js';

const junk = [-1, 0, 1, 2, 1e9, -1e9, 1.5, NaN, 'x', '1:-5', '5:99999999', '27:0', '50:-1', null, undefined, {}, [], '../', '1:1:1', 'player'];
const pick = (a, r) => a[Math.floor(r() * a.length)];
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

test('мусорные параметры: деньги и вещи целые и неотрицательные, богатство не растёт само', () => {
  let t = 1_000_000; const w = new World({ seed: 11, now: () => t });
  const p = w.attach(1, { name: 'Fuzzer', sexId: 1 }, null);
  const here = Object.values(BUILDINGS).filter(b => b.status === 1 && b.x === p.char.location.cx && b.y === -p.char.location.cy);
  assert.ok(here.length, 'в лагере есть постройки');
  const r = rng(42);
  const wealth = (c) => c.money + Object.entries(c.bag).reduce((a, [id, n]) => a + (CATALOG[id]?.cost || 0) * n, 0)
    + Object.entries(c.storage || {}).reduce((a, [id, s]) => a + (CATALOG[id]?.cost || 0) * (s.n || 0), 0);
  const start = wealth(p.char);
  const methods = [...WRITE_METHODS].filter(m => !m.startsWith('combat') && m !== 'startCombat' && m !== 'reportPosition');
  const actions = ['buy', 'sell', 'heal', 'repair', 'bank', 'bank_buy', 'bank_put', 'bank_take', 'auct_place', 'auct_cancel', 'go', 'quest_take', 'quest_give', 'perk_learn', 'nonexistent'];
  for (let k = 0; k < 3000; k++) {
    t += 1000;
    const m = pick(methods, r);
    const params = m === 'buildingAction' ? { id: pick(here, r).id, action: pick(actions, r), arg: pick(junk, r) }
      : { id: pick([...here.map(b => b.id), ...junk], r), itemId: pick([...Object.keys(p.char.bag).map(Number), ...junk], r), n: pick(junk, r), uid: pick(junk, r), questId: pick(junk, r), factionId: pick(junk, r), look: pick(junk, r) };
    w.run(p, m, params);
    const c = p.char;
    assert.ok(Number.isInteger(c.money) && c.money >= 0, `деньги: ${c.money} после ${m} ${JSON.stringify(params)}`);
    for (const [id, n] of Object.entries(c.bag)) assert.ok(Number.isInteger(n) && n > 0, `вещь ${id}: ${n} после ${m} ${JSON.stringify(params)}`);
  }
  // продажа скупщику дешевле покупки, лечение и аренда стоят денег: богатство не может вырасти
  assert.ok(wealth(p.char) <= start, `богатство ${wealth(p.char)} > ${start}`);
});
