import { BUILDINGS } from '../../data/buildings.js';
import { RUMORS } from '../../data/rumors.js';
import { PREHISTORY, FAMILIES, familyById } from '../../data/lore.js';
import { GameError } from '../errors.js';

// Здания: что показать игроку внутри и что происходит при выборе действия.
// Возвращает «вид» (view) — готовый список действий; клиент только рисует его.
export class BuildingSystem {
  constructor({ formulas, characters, economy, quests, rng }) {
    Object.assign(this, { F: formulas, chars: characters, econ: economy, quests, rng });
  }

  def(id) {
    const b = BUILDINGS[id];
    if (!b) throw new GameError('NO_BUILDING', 'Здание не найдено');
    return b;
  }

  view(id, c, message) {
    const b = this.def(id);
    const v = { id, type: b.type, title: b.title, icon: b.icon, npc: b.npc, about: b.about || null, text: message || b.greeting, actions: [], info: [] };
    if (b.type === 'bar') {
      for (const s of b.services) {
        const effect = s.healFull ? 'полное здоровье' : `+${s.heal} ❤`;
        v.actions.push({ id: s.id, label: `${s.icon} ${s.name} — ${s.price} 💰 (${effect})`, enabled: this.econ.canAfford(c, s.price) && c.hp < c.maxHp });
      }
      v.actions.push({ id: 'rumor', label: '👂 Послушать слухи', enabled: true });
      if (b.lore) {
        v.actions.push({ id: 'lore_history', label: '🔥 Что тут было? (предыстория)', enabled: true });
        v.actions.push({ id: 'lore_families', label: '👥 Расспросить о Семьях', enabled: true });
      }
      const q = this.quests.current(c);
      if (!q) v.info.push('📜 Бармен: «Пока работы нет. Заходи позже.»');
      else if (!c.quest.taken) v.actions.push({ id: 'quest_take', label: `📜 Работа: «${q.title}»`, enabled: true });
      else if (c.quest.prog >= q.need) v.actions.push({ id: 'quest_done', label: `✅ Сдать: «${q.title}» (+${q.money} 💰)`, enabled: true });
      else v.info.push(`📜 ${q.title}: ${c.quest.prog} / ${q.need}`);
    } else if (b.type === 'shop') {
      v.info.push(`У вас: ${c.money} 💰 · патроны: ${c.ammo}`);
      for (const it of this.econ.shopStock(b.shopId, c)) {
        const detail = it.detail ? ` (${it.detail})` : '';
        v.actions.push({ id: 'buy', arg: it.itemId, label: `${it.icon} ${it.name}${detail} — ${it.owned ? '✔ есть' : it.price + ' 💰'}`, enabled: it.enabled });
      }
    }
    return v;
  }

  action(id, c, action, arg) {
    const b = this.def(id);
    const events = [];
    let message;
    if (b.type === 'bar') {
      const svc = b.services.find(s => s.id === action);
      if (svc) {
        if (c.hp >= c.maxHp) throw new GameError('FULL_HP', 'Здоровье и так полное');
        this.econ.pay(c, svc.price);
        const healed = this.chars.heal(c, this.F.serviceHeal({ hp: c.hp, maxHp: c.maxHp, amount: svc.heal, full: svc.healFull }));
        events.push({ type: 'heal', unitId: 'player', amount: healed });
        message = svc.healFull ? svc.reply : `${svc.reply} (+${healed} ❤)`;
      } else if (action === 'rumor') {
        message = this.rng.pick(RUMORS);
      } else if (action === 'lore_history') {
        message = PREHISTORY.text;
      } else if (action === 'lore_families') {
        message = '«Семей в Городе четыре, да ещё Полиция. О ком рассказать?»';
        const v = this.view(id, c, message);
        v.actions = FAMILIES.map(f => ({ id: 'lore_family', arg: f.id, label: `● ${f.name}`, color: f.color, enabled: true }));
        return { view: v, events };
      } else if (action === 'lore_family') {
        const f = familyById(arg);
        if (!f) throw new GameError('BAD_ACTION', 'Нет такой Семьи');
        message = `${f.name}. ${f.text} (бонус: ${f.bonus})`;
      } else if (action === 'quest_take') {
        message = this.quests.take(c).text;
      } else if (action === 'quest_done') {
        const r = this.quests.complete(c);
        this.econ.earn(c, r.money);
        events.push(...this.chars.gainXp(c, r.xp));
        message = `«Держи, заслужил.» +${r.money} 💰, +${r.xp} ⭐`;
      } else throw new GameError('BAD_ACTION', 'Неизвестное действие');
    } else if (b.type === 'shop') {
      if (action !== 'buy') throw new GameError('BAD_ACTION', 'Неизвестное действие');
      const r = this.econ.buy(c, b.shopId, arg);
      message = '«Бери, не пожалеешь.» Куплено: ' + r.item.name;
      events.push({ type: 'purchase', itemId: arg, price: r.price });
    }
    return { view: this.view(id, c, message), events };
  }
}
