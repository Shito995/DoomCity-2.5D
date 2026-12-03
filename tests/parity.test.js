import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as M from '../core/formulas/combatMath.js';

// Эталон: результаты НАСТОЯЩЕГО php_game CombatFormulaCalculator (tools/parity/run-php.php) на 3000 векторах.
// Любое расхождение боевой математики с оригиналом роняет этот тест.
const fixture = JSON.parse(readFileSync(new URL('./fixtures/php-parity.json', import.meta.url)));

const close = (a, b) => {
  if (typeof b === 'number') return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
  if (typeof b === 'boolean') return a === b;
  if (b && typeof b === 'object') return Object.keys(b).every(k => close(a?.[k], b[k]));
  return a === b;
};

describe('Сверка боевой математики с php_game (эталонные векторы из PHP)', () => {
  const byFn = {};
  for (const v of fixture) (byFn[v.fn] ||= []).push(v);
  for (const [fn, list] of Object.entries(byFn)) {
    it(`${fn}: ${list.length} векторов совпадают с PHP`, () => {
      const bad = [];
      for (const v of list) {
        let got;
        if (fn === 'effects') { const u = [...v.units]; got = M.effects(...v.args, () => u.shift() ?? 0.5); }
        else got = M[fn](...v.args);
        if (!close(got, v.result)) bad.push({ args: v.args, php: v.result, js: got });
      }
      expect(bad.slice(0, 3)).toEqual([]);
    });
  }
});
