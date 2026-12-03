import * as M from './formulas/combatMath.js';

// Сверка боя с оригинальными формулами.
// combatMath.js построчно сверен с настоящим PHP-калькулятором (tests/parity.test.js, 25 функций).
// Здесь каждый удар из журнала пересчитывается этими формулами по сохранённым аргументам —
// так проверяется, что движок собирает удар в том же порядке, что CombatService.php::resolveAttack.
const EPS = 1e-9;
const close = (a, b) => Math.abs(a - b) <= EPS * Math.max(1, Math.abs(a), Math.abs(b));

export function verifyAttack(ev) {
  const c = ev.calc, problems = [];
  if (!c?.args || c.blast) return { checked: false, problems };
  const A = c.args, X = c.exact;
  const check = (name, got, want) => { if (!close(got, want)) problems.push(`${name}: движок ${got}, формула ${want}`); };
  check('коэф. дальности', X.range, M.rangeCoefficient(...A.rangeCoefficient));
  let acc = M.accuracy(...A.accuracy);
  if (A.accuracyFromRaw) acc = M.accuracyFromRaw(...A.accuracyFromRaw);
  check('меткость', X.accuracy, acc.accuracy);
  check('избыток меткости', X.overflow, acc.overflow);
  check('уворот', X.evasion, M.evasion(...A.evasion));
  // шанс попадания зависит от уже пересчитанных величин, а не от сохранённых
  check('шанс попадания', X.hitP, M.hitProbability(M.rangeCoefficient(...A.rangeCoefficient), acc.accuracy, acc.overflow, M.evasion(...A.evasion)));
  check('шанс крита', X.critP, M.criticalProbability(...A.criticalProbability));
  const max0 = A.maximumHealing ? M.maximumHealing(...A.maximumHealing) : M.maximumDamage(...A.maximumDamage);
  let min = M.minimumDamage(...A.minimumDamage.slice(0, 4), max0, A.minimumDamage[5]);
  min = M.minimumAfterBlind(min, A.minimumAfterBlind[1], A.minimumAfterBlind[2]);
  const pr = M.mobPressureDamage(min, max0, ...A.mobPressureDamage.slice(2));
  check('урон мин', X.min, pr.minimum);
  check('урон макс', X.max, pr.maximum);
  let total = 0;
  for (const s of c.shots) {
    if (s.healing || !s.x) continue;
    const hit = X.hitP - s.x.hitRoll >= 0;
    if (hit !== s.hit) problems.push(`выстрел: попадание ${s.hit}, по формуле ${hit}`);
    if (!s.hit) continue;
    const crit = X.critP - s.x.critRoll > 0;
    if (crit !== s.crit) problems.push(`выстрел: крит ${s.crit}, по формуле ${crit}`);
    const raw = (s.x.roll * (pr.maximum - pr.minimum) + pr.minimum) * c.mobMod;
    const m = M.mitigate(raw, X.armor.percent, X.armor.flat, s.crit, c.toMob);
    check('урон выстрела', s.x.damage, m.damage);
    total += c.healingAmmo ? -m.damage : m.damage;
  }
  if (ev.type === 'attack' && !c.shots.some(s => s.healing)) {
    const dmg = Math.trunc(total);
    if (dmg > 0 && ev.damage !== dmg) problems.push(`итог: движок ${ev.damage}, сумма выстрелов ${dmg}`);
  }
  return { checked: true, problems };
}

export function verifyEvents(events) {
  let checked = 0; const problems = [];
  for (const ev of events) {
    if (ev.type !== 'attack' && ev.type !== 'heal') continue;
    const r = verifyAttack(ev);
    if (!r.checked) continue;
    checked++;
    for (const p of r.problems) problems.push({ round: ev.round, attackerId: ev.attackerId, attack: ev.attack, problem: p });
  }
  return { checked, problems, ok: problems.length === 0 };
}
