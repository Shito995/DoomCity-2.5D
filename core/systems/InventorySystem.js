import { WEAPONS, FIST_ID } from '../../data/weapons.js';
import { ARMOR } from '../../data/armor.js';

// Инвентарь и экипировка. Предметы — по оригинальным ID (data/registry.js).
// Только операции с предметами, без расчёта цен и шансов.
export class InventorySystem {
  weaponOf(c) { return WEAPONS[c.weapon] || WEAPONS[FIST_ID]; }
  armorOf(c) { return c.armor ? ARMOR[c.armor] || null : null; }
  armorDef(c) { return this.armorOf(c)?.def || 0; }

  owns(c, item) {
    if (item.kind === 'weapon') return c.weapon === item.id;
    if (item.kind === 'armor') return c.armor === item.id;
    return false;
  }

  give(c, item) {
    switch (item.kind) {
      case 'weapon': c.weapon = item.id; c.clip = item.clip || 0; break; // новое оружие приходит заряженным
      case 'armor': c.armor = item.id; break;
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
    let detail = '';
    if (item.kind === 'weapon') detail = `дальн. ${item.range}, урон до ${Math.max(...item.attacks.map(a => a.dmg[1]))}`;
    else if (item.kind === 'armor') detail = `+${item.def} защита`;
    else if (item.kind === 'medkit') detail = `+${item.heal} ❤`;
    else if (item.kind === 'ammo') detail = `×${item.amount}`;
    return { id: item.id, name: item.name, kind: item.kind, detail };
  }
}
