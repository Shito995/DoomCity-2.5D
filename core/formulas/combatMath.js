// Боевая математика оригинала — построчный перенос php_game CombatFormulaCalculator
// (а он — перенос battle.pm). Имена и порядок аргументов совпадают с PHP, чтобы сверка
// (tools/parity, tests/parity.test.js) сравнивала функцию с функцией.
// Здесь нет случайности и журнала: их добавляет FormulaEngine.
import { RULES } from '../../data/original/rules.js';

const C = RULES.combat;
const intp = (x) => Math.trunc(x);                     // (int) в PHP/Perl — отбрасывание дробной части
const powNN = (b, e) => Math.max(0, b) ** e;           // powNonNegative

export function distance(x1, y1, x2, y2) { return Math.sqrt((x1 - x2) ** 2 + (y1 - y2) ** 2); }

export function actionCost(baseCost, percentBonus = 0) { return Math.max(C.minAp, intp(baseCost * (1 + percentBonus / 100))); }

export function evasion(skill8, agility, luck, level, weaponEvasionBonus = 0, lazyRounds = 0, round = 1, drunk = 0, blind = 0) {
  if (lazyRounds >= C.maxLazyRounds || round >= C.maxRounds) return 5.0;
  let value = Math.min((powNN(skill8, 0.6) + powNN(agility, 0.6) + powNN(luck, 0.5)) * (1 + (35 + level) / 150) + weaponEvasionBonus, 166);
  if (drunk > 10) value = powNN(value, Math.max(0, (1000 - drunk) / 1000));
  if (blind > 10) value = powNN(value, Math.max(0, (1000 - blind) / 1000));
  return Math.min(95, Math.min(value, 60) + Math.max(0, value - 60) ** 0.75);
}

export function playerArmor(baseArmor, level, armorSkill, bonusArmor, armorLevel, weaponLevel, escaping = false, lazyRounds = 0, round = 1) {
  if (lazyRounds >= C.maxLazyRounds || round >= C.maxRounds) return { percent: 0, flat: 0 };
  const delta = Math.max(-25, armorLevel - weaponLevel);
  const coefficient = 1 + Math.min(1, delta / 75);
  const effective = baseArmor * ((level + 225) / 300) * ((armorSkill + 200) / 300) * coefficient + bonusArmor;
  let percent = Math.min(effective, 90);
  if (escaping) percent /= 2;
  return { percent: Math.max(0, percent), flat: Math.max(effective - 50, 0) };
}

export function mobArmor(armor, armorFlat, armorLevel, weaponLevel) {
  const delta = Math.max(0, Math.max(-25, armorLevel - weaponLevel));
  const coefficient = Math.max(1, 1 + Math.min(1, delta / 75));
  return { percent: intp(Math.min(97, armor * coefficient)), flat: intp(Math.min(90, armorFlat * coefficient)) };
}

export function rangeCoefficient(skillId, dist, weaponRange) {
  if (weaponRange <= 0 || dist < 0 || !Number.isFinite(dist)) return 0;
  if (C.contactSkills.includes(skillId)) {
    if (dist <= weaponRange * 0.8) return C.contactHitCoefficient;
    return C.contactHitCoefficient * Math.max(0, 1 - (dist - weaponRange * 0.8) / (weaponRange * 0.2 + 0.3));
  }
  let coefficient = C.distantHitCoefficient * Math.sin(1.5 * (3.1415 / 50 + 3.1415 * dist / (2 * weaponRange)));
  coefficient = Math.max(0.01, coefficient);
  return weaponRange * 1.5 < dist ? 0 : coefficient;
}

export function accuracyFromRaw(raw) {
  raw = Math.max(0, raw);
  const compressed = Math.min(raw, 100) + Math.max(raw - 100, 0) ** 0.8;
  return { accuracy: compressed, overflow: Math.max(compressed - 150, 0) ** 0.7 };
}

export function accuracy(skill, agility, level, skillBonus, weaponAccuracyBonus, attackAccuracyMultiplier, drunk = 0, blind = 0) {
  const multiplier = Math.min(((200 + agility) / 300) * ((175 + level) / 250), 2);
  let raw = Math.min((50 + skill + skillBonus) * multiplier + weaponAccuracyBonus, 500);
  if (drunk > 10) raw = powNN(raw, Math.max(0, (1000 - drunk) / 1000));
  if (blind > 10) raw = powNN(raw, Math.max(0, (1000 - blind) / 1000));
  raw *= attackAccuracyMultiplier;
  return accuracyFromRaw(raw);
}

export function hitProbability(rangeCoef, acc, overflow, eva) {
  return Math.min(0.9, Math.max(0, rangeCoef * ((acc / 100) * (1 - eva / 100) + overflow / 100)));
}

export function criticalProbability(luck, weaponCriticalBonus, attackCriticalBonus) {
  const raw = weaponCriticalBonus + attackCriticalBonus + luck / 5;
  return Math.min(0.9, (Math.min(50, raw) + Math.max(0, raw - 50) ** 0.85) / 100);
}

export function maximumDamage(weaponDamage, multiplicativeBonus, additiveBonus, ammoDamage, attackDamageMultiplier) {
  return Math.max(0, (weaponDamage * (1 + multiplicativeBonus) + additiveBonus + ammoDamage) * attackDamageMultiplier);
}

export function maximumHealing(itemHealing, bonusHealing, drunk) {
  let maximum = Math.max(0, itemHealing + bonusHealing);
  if (drunk > 10) maximum = powNN(maximum, Math.max(0, (500 - drunk) / 500));
  return maximum;
}

export function minimumDamage(skillId, skill, skillBonus, strength, maxDamage, attackerIsMob = false) {
  let factor = (skill + skillBonus) / 150;
  if (!attackerIsMob && C.contactSkills.includes(skillId)) factor *= strength / 70;
  return Math.max(0, Math.min(factor * maxDamage, maxDamage * 0.9));
}

export function minimumAfterBlind(minimum, blind, skillId) {
  if (blind <= 10 || skillId === 6) return Math.max(0, minimum);
  return powNN(minimum, Math.max(0, (500 - blind) / 500));
}

export function mobPressureDamage(minimum, maximum, attackerIsMob, targetLazyRounds, round) {
  const m = attackerIsMob && (targetLazyRounds >= C.maxLazyRounds || round >= C.maxRounds) ? 100 : 1;
  return { minimum: Math.max(0, minimum * m), maximum: Math.max(0, maximum * m) };
}

export function mitigate(damage, armorPercent, armorFlat, critical, targetIsMob) {
  const before = Math.max(0, damage);
  if (critical) {
    const eat = targetIsMob ? armorFlat : Math.min(85, Math.max(armorFlat - 16, 0) ** 0.88);
    const after = Math.max(1, before - before * eat / 100);
    return { damage: after, armor_absorbed: Math.min(before - after, 500) };
  }
  const afterPercent = before * (1 - Math.min(100, Math.max(0, armorPercent)) / 100);
  const after = Math.max(afterPercent * 0.45, afterPercent - armorFlat * 2);
  return { damage: Math.max(0, after), armor_absorbed: Math.min(before - after, 1000) };
}

export function levelDelta(opponentLevel, ownLevel) { return Math.max(0, Math.min(2 * C.levelDelta, opponentLevel - ownLevel + C.levelDelta)); }

const slowdown = (level) => level >= C.expSlowdownLevel ? C.expSlowdownBase ** Math.max(level - C.expSlowdownLevel + 1, 1) : 1;

export function skillGain(damage, opponentLevel, ownLevel, luck, currentSkill, pyramidMultiplier, skillId, mobSmart = 0) {
  if (damage === 0 || currentSkill >= C.maxSkill) return 0;
  let delta = levelDelta(opponentLevel, ownLevel);
  if ([14, 15, 16].includes(skillId)) {
    delta = Math.max(2, delta);
    const bit = { 14: 4, 15: 8, 16: 16 }[skillId];
    if ((mobSmart & bit) === 0) delta = 0;
  }
  const denominator = 3 * (currentSkill - 4) * (currentSkill - 3);
  if (delta === 0 || denominator <= 0 || pyramidMultiplier <= 0) return 0;
  let s = slowdown(ownLevel);
  if (skillId === 13) s *= 2;
  const experience = Math.abs(damage * delta * luck / 100) * pyramidMultiplier;
  return Math.min(experience / (denominator * s), 1);
}

export function armorSkillGain(absorbed, attackerLevel, defenderLevel, luck, currentSkill, pyramidMultiplier) {
  const denominator = 3 * (currentSkill - 4) * (currentSkill - 3);
  if (absorbed <= 0 || currentSkill >= C.maxSkill || denominator <= 0 || defenderLevel - attackerLevel > 10) return 0;
  const experience = Math.max(absorbed * (100 / currentSkill) * luck / 100, 0) * pyramidMultiplier;
  return Math.min(experience / (denominator * slowdown(defenderLevel)), 1);
}

export function evasionSkillGain(rangeCoef, attackerLevel, defenderLevel, luck, currentSkill, pyramidMultiplier) {
  const denominator = 5 * (currentSkill - 4) * (currentSkill - 3);
  if (rangeCoef <= 0 || defenderLevel < 10 || currentSkill >= C.maxSkill || denominator <= 0 || pyramidMultiplier <= 0) return 0;
  const delta = levelDelta(attackerLevel, defenderLevel);
  if (delta === 0) return 0;
  const experience = rangeCoef * 30 * delta * luck / 100 * pyramidMultiplier;
  return Math.min(Math.max(0, experience) / (denominator * slowdown(defenderLevel)), 1);
}

// Состояния после удара (опьянение, оглушение, кровотечение, слепота). unit() — источник случайности.
export function effects(damage, skillId, attack, current, constitution, agility, luck, maxHp, unit) {
  const r = { drunk: intp(current.drunk ?? 0), stun: intp(current.stun ?? 0), bleed: intp(current.bleed ?? 0), blind: intp(current.blind ?? 0) };
  if (damage === 0) return r;
  const healing = skillId === 6 || damage < 0;
  if ((attack.drunk_eff ?? 0) > 0) {
    const add = damage * 100 / (50 + Math.max(0, current.skill6 ?? 5) ** 0.8);
    r.drunk = intp(healing ? Math.max(0, r.drunk + add) : Math.min(500, r.drunk + add));
  }
  const k = damage > 0 ? damage ** 0.15 - 0.5 : 1;
  if ((attack.stun_eff ?? 0) > 0 && unit() * 100 <= attack.stun_eff * k) {
    const add = damage * 50 / (100 + constitution);
    r.stun = intp(healing ? Math.max(0, r.stun + add) : Math.min(200, r.stun + add));
  }
  if ((attack.bleed_eff ?? 0) > 0 && unit() * 100 <= attack.bleed_eff * k) {
    const add = damage * 100 / (100 + constitution);
    r.bleed = intp(healing ? Math.max(0, r.bleed + add) : Math.min(maxHp / 10, r.bleed + add));
  }
  if ((attack.blind_eff ?? 0) > 0 && unit() * 100 <= attack.blind_eff * k) {
    const add = damage * 100 / Math.max(1, agility + luck);
    r.blind = intp(healing ? Math.max(0, r.blind + add) : Math.min(500, r.blind + add));
  }
  return r;
}

export function mobDamageModifier(mobSmart, skillId) {
  if (((mobSmart & 4) > 0 && skillId !== 14) || ((mobSmart & 8) > 0 && skillId !== 15) || ((mobSmart & 16) > 0 && skillId !== 16)) return 0;
  return 1;
}

export function consumableDrunkAdd(itemHealing, maxHp, metabolismSkill) {
  if (itemHealing <= 0 || maxHp < 1) return 0;
  return 100 * itemHealing / maxHp * Math.max(1, 175 - metabolismSkill) / 100;
}

export function dropChance(baseChance, dropBonus) { return Math.max(0, baseChance * Math.max(0, 1 + dropBonus)); }

export function weaponStateCost(skillId, ammoCost, damage) {
  ammoCost = Math.max(0, ammoCost);
  if (skillId === 1) return ammoCost > 0 ? ammoCost : (damage !== 0 ? 1 : 0);
  if (skillId > 1) return Math.max(ammoCost, 1);
  return 1;
}

export function armorStateCost(accumulatedDamage, randomUnit) {
  if (accumulatedDamage <= 0 || randomUnit < 0 || randomUnit >= 1) return 0;
  const wear = randomUnit + accumulatedDamage * C.armorBreakCoefficient;
  return wear < 1 ? 0 : Math.min(C.maxItemBreak, intp(wear + 0.5));
}

// Отыгрыш вражеского урона по закрытому числу хп (battle.pm:1298/1311).
export function applyToHitPoints(hp, maxHp, calculatedDamage) {
  const after = Math.min(maxHp, Math.max(0, hp - calculatedDamage));
  return { hp_before: hp, hp_after: after, applied_damage: Math.max(0, hp - after), applied_healing: Math.max(0, after - hp) };
}
