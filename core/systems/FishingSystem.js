import { FISHING, MONSTERS, CATALOG, RULES } from '../../data/registry.js';
import { GameError } from '../errors.js';

// Рыбалка (com_building_fish.pm; php_game BuildingService::fishingStart/fishingAction + FishingCalculator).
// Нужна надетая исправная удочка (слот 310, навык 18) с заряженной наживкой (ammo_type удочки).
// Состояния: 0 нет, 1 заброс — выбрать дальность (1..3), 2 — выбрать место приманки (1..3), 3 ожидание поклёвки,
// 4 клюёт — «дёрнуть» / «подтянуть» / «отпустить». Сессия живёт 300 с. Улов — добыча рыбы (mob_drop_item моба рыбы).
export const FishingCalc = {
  fishSize: (roll, base, attack) => Math.max(1, Math.min(4, Math.trunc((roll * 4 - 2 + base + attack / 1.5) / 2.2))),
  lineBreakChance: (def, size, fishLevel, skill) => Math.max(0, (0.1 - (def - size) * 0.09 + Math.max(0, (fishLevel - skill) / 100)) * (1 - skill / 150)),
  biteSeconds(activity, range, lastRange, teasing, position) {
    let s = activity > 0 ? activity : 30;
    if (lastRange != null) s *= 1 + (Math.abs(range - lastRange) - 1) * 0.3;
    s *= 1 - (range - 2) * 0.15;
    s *= 1 + (Math.abs(position - teasing) - 1) * 0.5;
    return Math.max(1, s);
  },
  terrainBreakChance(activity, relief, range, def, skill) {
    let ch = (4 - activity) * 0.03 * relief * (1 + (range - 1) / 5);
    ch *= 1 - def / 6;
    return Math.max(0, ch * (1 - skill / 100));
  },
  jerkForce: (def, roll, distance) => Math.max(0, Math.min(10, (def + roll * 3) * (1 - (distance - 75) / 100))),
  escapeChance: (force, size) => Math.max(0, Math.min(1, (Math.abs(force - 10) - 5 + size) / 10)),
  reelDistance(def, skill, size, fishLevel) {
    if (size < 1 || fishLevel < 1) throw new GameError('BAD_FISH', 'Некорректные параметры рыбы');
    return Math.max(5, Math.min(35, Math.trunc(20 * def * skill / (size * fishLevel))));
  },
  skillGain(fishLevel, stat4, skill, mult) {
    if (skill <= 4 || skill >= 120) return 0;
    return Math.min(1, Math.max(0, (fishLevel * (stat4 / 100) * mult) / (3 * (skill - 3) * (skill - 4))));
  }
};

export class FishingSystem {
  constructor({ rng, inventory, characters, formulas, now }) { Object.assign(this, { rng, inv: inventory, chars: characters, F: formulas, now }); }

  // AppliedSkillMultiplierCalculator: место навыка среди прикладных × (1 + b_exp_speed)
  appliedMultiplier(c, skillId) {
    const F = RULES.fishing, vals = F.appliedSkills.map(id => c.skills[id] ?? 0).sort((a, b) => b - a);
    const place = vals.indexOf(c.skills[skillId] ?? 0);
    return F.appliedRank[place < 0 ? 9 : Math.min(9, place)] * (1 + (this.chars.bonuses(c).b_exp_speed || 0));
  }

  rod(c) {
    const it = CATALOG[c.weapon];
    return it && it.slot === RULES.fishing.rodSlot && it.skill === RULES.fishing.skill && (c.weaponState ?? 0) > 1 ? it : null;
  }
  skill(c) { return (c.skills[RULES.fishing.skill] ?? 0) + (this.chars.bonuses(c)[`b_skill${RULES.fishing.skill}`] || 0); }

  // Протухшая сессия и поклёвка по таймеру (reconcileFishing)
  reconcile(c) {
    const s = c.fishing;
    if (!s || s.state === 0) return;
    const t = this.now();
    if (s.expiresAt < t) { c.fishing = this.idle(s, 'Время действия истекло.'); return; }
    if (s.state !== 3 || s.biteAt > t) return;
    if (this.rng.next() < s.breakChance && c.weapon === s.rodId) {
      const loss = Math.trunc(this.rng.next() * (5 * Math.max(1, s.size) + 5));
      c.weaponState = Math.max(1, (c.weaponState ?? 1) - loss);
      if (c.weaponState <= 1) { this.inv.addToBag(c, c.weapon, 1, c.weaponState); c.weapon = null; c.weaponState = null; c.clip = 0; c.clipAmmo = null; }
    }
    Object.assign(s, { state: 4, biteAt: null, last: 'Рыба клюнула!' });
  }

  idle(s, msg) { return { bId: s?.bId || null, state: 0, lastRange: s?.lastRange ?? null, last: msg }; }

  start(c, bId) {
    const cfg = FISHING[bId];
    if (!cfg) throw new GameError('NO_FISHING', 'Для этого места параметры рыбалки отсутствуют.');
    this.reconcile(c);
    if (c.fishing && c.fishing.state !== 0) throw new GameError('FISHING', 'Вы уже начали рыбалку.');
    const rod = this.rod(c);
    if (!rod) throw new GameError('NO_ROD', 'Для рыбалки нужна надетая исправная удочка.');
    if (!c.clip || !c.clipAmmo) throw new GameError('NO_BAIT', 'В удочку нужно зарядить наживку.');
    const bait = CATALOG[c.clipAmmo];
    if (!bait || bait.ammoType !== rod.needAmmoType) throw new GameError('BAD_BAIT', 'В удочке находится неподходящая наживка.');
    const attack = rod.dam + bait.dam, def = rod.def, skill = this.skill(c);
    const size = FishingCalc.fishSize(this.rng.next(), cfg.size, attack);
    c.weaponState -= 1; c.clip -= 1; if (!c.clip) c.clipAmmo = null;
    const t = this.now();
    c.fishing = { bId, state: 1, rodId: rod.id, fishMobId: cfg.mobId, size, attack, def, breakChance: FishingCalc.lineBreakChance(def, size, cfg.level, skill),
      startedAt: t, expiresAt: t + RULES.fishing.sessionSeconds * 1000, lastRange: c.fishing?.lastRange ?? null, last: 'Заброс выполнен.' };
    return 'Вы забросили удочку. Выберите дальность заброса.';
  }

  action(c, bId, action, choice = 0) {
    const cfg = FISHING[bId];
    this.reconcile(c);
    const s = c.fishing;
    if (!cfg || !s || s.bId !== bId) throw new GameError('NO_FISHING', 'Рыбалка не начата.');
    const t = this.now(), skill = this.skill(c), ext = () => { s.expiresAt = t + RULES.fishing.sessionSeconds * 1000; };
    choice = Number(choice);
    if (action === 'cancel') { if (s.state === 0) throw new GameError('NO_FISHING', 'Рыбалка ещё не начата.'); c.fishing = this.idle(s, 'Рыбалка прекращена.'); return { message: 'Рыбалка прекращена.' }; }
    if (action === 'range') {
      if (s.state !== 1 || choice < 1 || choice > 3) throw new GameError('BAD_STEP', 'Сейчас нельзя выбрать эту дальность.');
      Object.assign(s, { state: 2, range: choice }); ext();
      return { message: 'Дальность выбрана. Теперь выберите место для приманки.' };
    }
    if (action === 'tease') {
      if (s.state !== 2 || choice < 1 || choice > 3) throw new GameError('BAD_STEP', 'Сейчас нельзя выбрать это место для приманки.');
      const sec = FishingCalc.biteSeconds(cfg.activity, s.range, s.lastRange, choice, cfg.position);
      const terrain = FishingCalc.terrainBreakChance(choice, cfg.relief, s.range, s.def, skill);
      Object.assign(s, { state: 3, teasing: choice, lastRange: s.range, distance: Math.trunc(this.rng.next() * 25) + s.range * 25, force: this.rng.next() * 5,
        breakChance: s.breakChance + terrain, biteAt: t + sec * 1000 }); ext();
      return { message: 'Вы ждёте, когда рыба клюнет.', waitSeconds: +sec.toFixed(1) };
    }
    if (action === 'release') {
      if (s.state !== 4) throw new GameError('BAD_STEP', 'Сначала дождитесь поклёвки.');
      c.fishing = this.idle(s, 'Рыба отпущена.'); return { message: 'Вы отпустили рыбу.' };
    }
    if (action === 'jerk' || action === 'reel') {
      if (s.state !== 4) throw new GameError('BAD_STEP', 'Рыба ещё не клюнула.');
      let force = s.force;
      if (action === 'jerk') force = Math.max(0, Math.min(10, force + FishingCalc.jerkForce(s.def, this.rng.next(), s.distance)));
      if (this.rng.next() < FishingCalc.escapeChance(force, s.size)) { c.fishing = this.idle(s, 'Рыба сорвалась.'); return { message: 'Рыба сорвалась, но вы можете попытаться снова.' }; }
      if (action === 'jerk') { s.force = force; ext(); return { message: 'Вы резко дёрнули удочку.' }; }
      const dist = s.distance - FishingCalc.reelDistance(s.def, skill, s.size, cfg.level);
      if (dist > 0) { s.distance = dist; ext(); return { message: 'Вы осторожно подтянули рыбу.' }; }
      const caught = this.award(c, cfg, s);
      const mult = this.appliedMultiplier(c, RULES.fishing.skill);
      const gain = FishingCalc.skillGain(cfg.level, this.chars.derived(c).stats.luck, c.skills[RULES.fishing.skill] ?? 0, mult);
      const events = [];
      if (gain > 0) events.push(...this.chars.addSkill(c, RULES.fishing.skill, Math.min(gain, RULES.fishing.maxSkill - c.skills[RULES.fishing.skill])));
      c.fishing = this.idle(s, 'Рыба поймана.');
      const got = caught.filter(x => !x.lost).map(x => `${x.name}${x.amount > 1 ? ' ×' + x.amount : ''}`);
      return { message: `Вы поймали рыбу! Добыча: ${got.length ? got.join(', ') : 'ничего'}.${caught.some(x => x.lost) ? ' Часть улова не влезла в сумку.' : ''}`, caught, events, skillGain: +gain.toFixed(5) };
    }
    throw new GameError('BAD_ACTION', 'Неизвестное действие рыбалки.');
  }

  // awardFish: шанс p (для штучных — × размер рыбы); стопки — int(min·size … max·size); без места — теряется
  award(c, cfg, s) {
    const out = [], size = Math.max(1, s.size);
    for (const row of MONSTERS[cfg.mobId]?.drops || []) {
      const it = CATALOG[row.itemId];
      if (!it) continue;
      const chance = row.p * (it.heap ? 1 : size);
      if (chance <= this.rng.next()) continue;
      let n = 1;
      if (it.heap) {
        const mn = Math.trunc(row.min * size), mx = Math.trunc(row.max * size);
        n = Math.max(1, Math.trunc(Math.max(1, it.durability || 1) * (mn + (mx - mn + 0.99) * this.rng.next())));
      }
      if (!this.inv.canFit(c, it.id, n)) { out.push({ id: it.id, name: it.name, amount: n, lost: true }); continue; }
      this.inv.addToBag(c, it.id, n, it.heap ? null : it.durability);
      out.push({ id: it.id, name: it.name, amount: n });
    }
    return out;
  }

  view(c, bId) {
    this.reconcile(c);
    const s = c.fishing?.bId === bId ? c.fishing : null, cfg = FISHING[bId];
    return { level: cfg?.level, fish: MONSTERS[cfg?.mobId]?.name || null, activity: cfg?.activity, state: s?.state || 0, last: c.fishing?.last || null,
      size: s?.state >= 4 ? s.size : null, distance: s?.distance ?? null, waitSeconds: s?.state === 3 ? Math.max(0, Math.ceil((s.biteAt - this.now()) / 1000)) : null,
      rod: this.rod(c)?.name || null, bait: c.clipAmmo && CATALOG[c.clipAmmo]?.kind !== 'ammo' ? null : (this.rod(c) ? `${c.clip} шт.` : null) };
  }
}
