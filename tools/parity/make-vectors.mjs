#!/usr/bin/env node
// Генерирует входные векторы для сверки боевой математики с php_game (детерминированно, seed 2026).
//   node tools/parity/make-vectors.mjs > /tmp/vectors.json
//   php tools/parity/run-php.php <php_game/src> /tmp/vectors.json > tests/fixtures/php-parity.json
import { createRng } from '../../core/Rng.js';
const r = createRng(2026);
const f = (a, b, d = 3) => +r.range(a, b).toFixed(d);
const i = (a, b) => r.int(a, b);
const pick = (a) => a[i(0, a.length - 1)];
const V = [];
const add = (fn, args, units) => V.push(units ? { fn, args, units } : { fn, args });
for (let k = 0; k < 120; k++) {
  add('distance', [f(0, 10), f(0, 7), f(0, 10), f(0, 7)]);
  add('actionCost', [i(10, 60), pick([0, -10, -25, 15, f(-40, 40)])]);
  add('evasion', [f(5, 120), f(10, 200), f(10, 200), i(0, 90), pick([0, 0, f(0, 20)]), pick([0, 0, 3, 10, 12]), pick([1, 2, 10, 49, 50]), pick([0, 0, 5, f(11, 600)]), pick([0, 0, f(11, 600)])]);
  add('playerArmor', [f(0, 120), i(0, 90), f(5, 120), pick([0, f(0, 30)]), i(0, 60), i(0, 60), r.next() < 0.3, pick([0, 0, 10]), pick([1, 3, 50])]);
  add('mobArmor', [i(0, 120), f(0, 60), i(0, 100), i(0, 100)]);
  add('rangeCoefficient', [pick([1, 2, 3, 4, 5, 13, 14, 15, 16]), f(0, 12), pick([0, 1, 1, 2, 3, 4, 6, f(0.5, 8)])]);
  add('accuracy', [f(0, 120), f(10, 200), i(0, 90), pick([0, 5, f(0, 20)]), pick([0, f(0, 20)]), pick([0.8, 1, 1.2, 1.4, 1.5, 1.7, 2]), pick([0, 0, f(11, 600)]), pick([0, 0, f(11, 600)])]);
  add('accuracyFromRaw', [f(-10, 600)]);
  add('hitProbability', [f(0, 1.5), f(0, 300), f(0, 30), f(0, 95)]);
  add('criticalProbability', [f(10, 300), pick([0, f(0, 30)]), pick([0, 1, 2, 3, 5, 10])]);
  add('maximumDamage', [f(0, 400), pick([0, f(0, 1)]), pick([0, f(0, 30)]), pick([0, 1, 5]), pick([0.9, 1, 1.1, 1.2])]);
  add('maximumHealing', [f(0, 300), pick([0, f(0, 50)]), pick([0, 5, f(11, 499)])]);
  add('minimumDamage', [pick([1, 2, 3, 4, 5, 6, 13, 14]), f(5, 120), pick([0, 5]), f(10, 150), f(0, 400), r.next() < 0.4]);
  add('minimumAfterBlind', [f(0, 100), pick([0, 5, f(11, 499)]), pick([1, 3, 6])]);
  add('mobPressureDamage', [f(0, 50), f(50, 200), r.next() < 0.5, pick([0, 9, 10, 11]), pick([1, 49, 50])]);
  add('mitigate', [f(0, 400), f(0, 100), f(0, 90), r.next() < 0.3, r.next() < 0.5]);
  add('levelDelta', [i(0, 90), i(0, 90)]);
  add('skillGain', [pick([0, f(-50, 300)]), i(0, 60), i(0, 60), f(10, 200), f(5, 125), pick([0, 0.8, 1, 5, 4]), pick([1, 2, 3, 6, 13, 14, 15, 16]), pick([0, 4, 8, 16])]);
  add('armorSkillGain', [f(0, 200), i(0, 60), i(0, 60), f(10, 200), f(5, 125), pick([0.8, 1, 5])]);
  add('evasionSkillGain', [f(0, 1.5), i(0, 60), i(0, 60), f(10, 200), f(5, 125), pick([0, 0.8, 1, 5])]);
  add('effects', [pick([0, i(1, 200), -i(1, 50)]), pick([1, 3, 6]),
    { drunk_eff: pick([0, 1, 10]), stun_eff: pick([0, 5, 30]), bleed_eff: pick([0, 4, 10]), blind_eff: pick([0, 1, 20]) },
    { drunk: i(0, 300), stun: i(0, 150), bleed: i(0, 20), blind: i(0, 300), skill6: f(5, 100) }, f(10, 150), f(10, 150), f(10, 150), i(50, 900)], [r.next(), r.next(), r.next()]);
  add('mobDamageModifier', [pick([0, 4, 8, 16, 1024]), pick([1, 3, 14, 15, 16])]);
  add('consumableDrunkAdd', [f(0, 300), i(0, 900), f(5, 200)]);
  add('weaponStateCost', [pick([0, 1, 2, 3, 6]), pick([0, 1, 2, 5]), pick([0, f(0, 80)])]);
  add('armorStateCost', [f(0, 60), f(0, 0.999)]);
}
process.stdout.write(JSON.stringify(V));
