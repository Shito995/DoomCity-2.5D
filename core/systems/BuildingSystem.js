import { BUILDINGS, SHOPS, QUEST_BUILDINGS, QUESTS_ORIGINAL, FAMILIES, familyById, PREHISTORY } from '../../data/registry.js';
import { RUMORS } from '../../data/rumors.js';
import { GameError } from '../errors.js';

// Постройки оригинала (game.building) — поведение по ТИПУ постройки (game.building_type).
// Возвращает «вид» (view) — готовый список действий; клиент только рисует его.
//   0 магазин — покупка (game.building_shop_item, цены по формуле оригинала);
//   1 ломбард — скупка вещей из рюкзака (формула оригинала);
//   3 госпиталь — лечение за деньги (HealthCalculator::hospitalHealCost);
//   9 ситихол (Штаб) — задания (⚠ пока тестовые) и рассказы (предыстория, Семьи — тексты оригинала);
//   остальные — описание из оригинала и честная пометка, что механика ещё не перенесена.
const NOT_YET = {
  2: 'Храм', 4: 'Ремонт вещей', 7: 'Проход в метро и туннели', 8: 'Вылазка в руины', 14: 'Тренировка навыков', 16: 'Рыбалка'
};

export class BuildingSystem {
  constructor({ formulas, characters, economy, inventory, quests, rng }) {
    Object.assign(this, { F: formulas, chars: characters, econ: economy, inv: inventory, quests, rng });
  }

  def(id) {
    const b = BUILDINGS[id];
    if (!b || b.status !== 1) throw new GameError('NO_BUILDING', 'Здание не найдено');
    return b;
  }

  view(id, c, message) {
    const b = this.def(id);
    const v = { id: b.id, type: b.type, typeName: b.typeName, title: b.name, npc: b.npc || null, about: b.long || b.short || null,
      text: message || b.greeting || '', actions: [], info: [] };
    if (b.type === 0 && SHOPS[b.id]) {
      v.info.push(`У вас: ${c.money} 💰`);
      for (const it of this.econ.shopStock(b.id, c)) {
        const detail = it.detail ? ` (${it.detail})` : '', qty = it.qty > 1 ? ` ×${it.qty}` : '';
        v.actions.push({ id: 'buy', arg: it.itemId, label: `${it.name}${qty}${detail} — ${it.reason || it.price + ' 💰'}`, enabled: it.enabled });
      }
      if (b.id === 518) v.actions.push({ id: 'rumor', label: 'Послушать, о чём болтают', enabled: true });
    } else if (b.type === 1) {
      v.info.push(`У вас: ${c.money} 💰`);
      const list = this.econ.pawnList(c);
      if (!list.length) v.info.push('Рюкзак пуст — продать нечего.');
      for (const it of list) v.actions.push({ id: 'sell', arg: it.itemId, label: `Продать: ${it.name}${it.qty > 1 ? ' ×' + it.qty : ''} — ${it.price} 💰`, enabled: it.price > 0 });
    } else if (b.type === 3) {
      const cost = this.F.hospitalCost({ maxHp: c.maxHp, hp: c.hp, level: c.lvl }, true);
      v.actions.push({ id: 'heal', label: c.hp >= c.maxHp ? 'Лечение — вы здоровы' : `Вылечиться полностью — ${cost} 💰`, enabled: c.hp < c.maxHp && this.econ.canAfford(c, cost) });
    } else if (b.type === 9) {
      const q = this.quests.current(c);
      if (!q) v.info.push('📜 «Пока работы нет. Заходи позже.»');
      else if (!c.quest.taken) v.actions.push({ id: 'quest_take', label: `Работа: «${q.title}» ⚠ тест`, enabled: true });
      else if (c.quest.prog >= q.need) v.actions.push({ id: 'quest_done', label: `Сдать: «${q.title}» (+${q.money} 💰)`, enabled: true });
      else v.info.push(`📜 ${q.title}: ${c.quest.prog} / ${q.need}`);
      v.actions.push({ id: 'lore_history', label: 'Что тут было? (предыстория)', enabled: true });
      v.actions.push({ id: 'lore_families', label: 'Расспросить о Семьях', enabled: true });
      const orig = (QUEST_BUILDINGS[b.id] || []).map(qid => QUESTS_ORIGINAL[qid]).filter(x => x && x.level <= c.lvl + 5);
      if (orig.length) v.info.push('Задания Штаба в оригинале (перенос позже): ' + orig.map(x => `«${(x.name || '').trim()}» (${x.level}–${x.levelMax} ур.)`).join(', '));
    } else {
      v.info.push(`🛠 ${NOT_YET[b.type] || b.typeName || 'Эта постройка'}: механика оригинала ещё не перенесена.`);
    }
    return v;
  }

  action(id, c, action, arg) {
    const b = this.def(id);
    const events = [];
    let message;
    if (action === 'buy' && b.type === 0) {
      const r = this.econ.buy(c, b.id, arg);
      this.chars.recalc(c);
      message = `Куплено: ${r.item.name}${r.qty > 1 ? ' ×' + r.qty : ''} за ${r.price} 💰`;
      events.push({ type: 'purchase', itemId: Number(arg), price: r.price, qty: r.qty });
    } else if (action === 'rumor' && b.id === 518) {
      message = this.rng.pick(RUMORS);
    } else if (action === 'sell' && b.type === 1) {
      const r = this.econ.sell(c, Number(arg));
      message = `Продано: ${r.item.name}${r.qty > 1 ? ' ×' + r.qty : ''} — +${r.price} 💰`;
      events.push({ type: 'sale', itemId: Number(arg), price: r.price, qty: r.qty });
    } else if (action === 'heal' && b.type === 3) {
      if (c.hp >= c.maxHp) throw new GameError('FULL_HP', 'Вы здоровы');
      const cost = this.F.hospitalCost({ maxHp: c.maxHp, hp: c.hp, level: c.lvl });
      this.econ.pay(c, cost);
      const healed = this.chars.heal(c, c.maxHp - c.hp);
      events.push({ type: 'heal', unitId: 'player', amount: healed });
      message = `Вас подлатали (+${healed} ❤) за ${cost} 💰.`;
    } else if (b.type === 9 && action === 'quest_take') {
      message = this.quests.take(c).text;
    } else if (b.type === 9 && action === 'quest_done') {
      const r = this.quests.complete(c);
      this.econ.earn(c, r.money);
      message = `«Держи, заслужил.» +${r.money} 💰`;
    } else if (b.type === 9 && action === 'lore_history') {
      message = PREHISTORY.text;
    } else if (b.type === 9 && action === 'lore_families') {
      const v = this.view(id, c, '«Семей в Городе четыре, да ещё Полиция. О ком рассказать?»');
      v.actions = FAMILIES.map(f => ({ id: 'lore_family', arg: f.factionId, label: f.name, color: f.color, enabled: true }));
      return { view: v, events };
    } else if (b.type === 9 && action === 'lore_family') {
      const f = familyById(Number(arg));
      if (!f || !FAMILIES.includes(f)) throw new GameError('BAD_ACTION', 'Нет такой Семьи');
      message = `${f.name}. ${f.text}${f.bonus ? ` (бонус: ${f.bonus})` : ''}`;
    } else throw new GameError('BAD_ACTION', 'Неизвестное действие');
    return { view: this.view(id, c, message), events };
  }
}
