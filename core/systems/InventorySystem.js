import { WEAPONS } from '../../data/weapons.js';
import { ARMOR } from '../../data/armor.js';

// Инвентарь и экипировка. Только операции с предметами, без расчёта цен и шансов.
export class InventorySystem {
  weaponOf(c) { return WEAPONS[c.weapon] || WEAPONS.fist; }
  armorOf(c) { return c.armor ? ARMOR[c.armor] || null : null; }
  armorDef(c) { return this.armorOf(c)?.def || 0; }

  owns(c, item) {
    if (item.kind === 'weapon') return c.weapon === item.ref;
    if (item.kind === 'armor') return c.armor === item.ref;
    return false;
  }

  give(c, item) {
    switch (item.kind) {
      case 'weapon': {
        c.weapon = item.ref;
        const w = WEAPONS[item.ref];
        c.clip = w.clip ? w.clip : 0; // новое оружие приходит заряженным
        break;
      }
      case 'armor': c.armor = item.ref; break;
      case 'ammo': c.ammo += item.amount; break;
      case 'medkit': c.medkits += 1; break;
      default: throw new Error('Неизвестный тип предмета: ' + item.kind);
    }
  }

  // Перезарядка: переносит патроны из запаса в магазин. Возвращает число патронов.
  reload(c) {
    const w = this.weaponOf(c);
    if (!w.clip) return 0;
    const n = Math.min(w.clip - c.clip, c.ammo);
    c.clip += n;
    c.ammo -= n;
    return n;
  }

  itemInfo(item) {
    if (item.kind === 'weapon') { const w = WEAPONS[item.ref]; return { name: w.name, icon: w.icon, detail: `дальн. ${w.range}, урон до ${Math.max(...w.attacks.map(a => a.dmg[1]))}` }; }
    if (item.kind === 'armor') { const a = ARMOR[item.ref]; return { name: a.name, icon: a.icon, detail: `+${a.def} защита` }; }
    return { name: item.name, icon: item.icon, detail: '' };
  }
}
