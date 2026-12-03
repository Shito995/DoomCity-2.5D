import { BALANCE } from '../../data/balance.js';

export function createCharacter(balance = BALANCE, location = { cx: 0, cy: 0, x: 0, z: -1 }) {
  const p = balance.player;
  return {
    lvl: p.startLevel, xp: 0,
    hp: p.startHp, maxHp: p.startHp, str: 0,
    stats: { ...p.startStats },
    money: p.startMoney, medkits: p.startMedkits,
    ammo: 0, clip: 0,
    weapon: null, armor: null,
    kills: 0,
    quest: { idx: 0, taken: false, prog: 0 },
    location: { ...location }
  };
}

// Характеристики персонажа: опыт, уровни, здоровье, публичный снимок для клиента.
export class CharacterSystem {
  constructor({ formulas, inventory, quests }) {
    this.F = formulas;
    this.inv = inventory;
    this.quests = quests;
  }

  gainXp(c, amount) {
    const events = [];
    c.xp += amount;
    while (c.xp >= this.F.xpToNext(c.lvl)) {
      c.xp -= this.F.xpToNext(c.lvl, true);
      c.lvl++;
      const g = this.F.levelUpGains(c.lvl);
      c.maxHp += g.maxHp;
      c.hp = c.maxHp;
      c.str += g.str;
      for (const k in g.stats) c.stats[k] = (c.stats[k] || 0) + g.stats[k];
      events.push({ type: 'levelUp', lvl: c.lvl, gains: g });
    }
    return events;
  }

  heal(c, amount) { const v = Math.max(0, Math.min(amount, c.maxHp - c.hp)); c.hp += v; return v; }
  damage(c, amount) { c.hp = Math.max(0, c.hp - amount); return c.hp; }

  // Снимок для клиента. Клиент только ПОКАЗЫВАЕТ эти числа и ничего в них не меняет.
  snapshot(c) {
    const w = this.inv.weaponOf(c);
    const a = this.inv.armorOf(c);
    return {
      lvl: c.lvl, xp: c.xp, xpToNext: this.F.xpToNext(c.lvl, true),
      hp: c.hp, maxHp: c.maxHp, str: c.str, stats: { ...c.stats },
      maxAp: this.F.maxAP(c.lvl, true),
      money: c.money, medkits: c.medkits, ammo: c.ammo, clip: c.clip,
      kills: c.kills,
      weapon: { id: w.id, name: w.name, icon: w.icon, range: w.range, clipMax: w.clip || 0 },
      armor: a ? { id: a.id, name: a.name, icon: a.icon, def: a.def } : null,
      quest: this.quests.summary(c),
      location: { ...c.location }
    };
  }

  sheet(c) {
    const s = this.snapshot(c);
    return {
      rows: [
        ['Уровень', s.lvl],
        ['Здоровье', `${s.hp} / ${s.maxHp}`],
        ['Опыт', `${s.xp} / ${s.xpToNext}`],
        ['Сила (к урону)', '+' + s.str],
        ['Ловкость', s.stats.dex],
        ['Сообразительность', s.stats.vit],
        ['Навык оружия', s.stats.skill],
        ['Маскировка', s.stats.mask],
        ['Очки действий (ОД)', s.maxAp],
        ['Оружие', `${s.weapon.icon} ${s.weapon.name} (дальн. ${s.weapon.range})`],
        ['Броня', s.armor ? `${s.armor.icon} ${s.armor.name} (+${s.armor.def})` : '—'],
        ['Деньги', s.money + ' 💰'],
        ['Аптечки', s.medkits + ' 💊'],
        ['Патроны', s.ammo],
        ['Убито тварей', s.kills]
      ],
      quest: s.quest
    };
  }
}
