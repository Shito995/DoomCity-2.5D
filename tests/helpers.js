import { GameEngine } from '../core/GameEngine.js';

// Движок с управляемым временем и фиксированным seed — тесты повторяемы.
export function makeEngine(seed = 42) {
  const clock = { t: 1_000_000 };
  const engine = new GameEngine({ seed, now: () => clock.t });
  return { engine, clock };
}

// Бой на поле 10×7: монстры заданы вручную, distance — начальная дистанция (как в режиме тестирования).
export function makeCombat(engine, monsters, { distance = 3 } = {}) {
  const ce = engine.combatEngine;
  const { combat, events } = ce.create({ char: engine.char, monsters, options: { distance } });
  return { ce, cb: combat, events, char: engine.char };
}

export function memoryStorage() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), _m: m };
}
