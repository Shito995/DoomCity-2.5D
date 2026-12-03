// Превращает события из API в строки журнала боя. Только текст — никаких расчётов.
export function eventText(ev, nameOf) {
  switch (ev.type) {
    case 'combatStart': return '⚔ Бой начался! Противник: ' + ev.monsters.map(m => m.name).join(', ');
    case 'roundStart': return null;
    case 'move': return null;
    case 'attack': {
      const who = nameOf(ev.attackerId), tgt = nameOf(ev.targetId);
      if (ev.attackerId === 'player') {
        if (!ev.hit) return `💨 ${ev.attack}: промах!`;
        return `${ev.crit ? '💥 КРИТ! ' : '⚔ '}${ev.attack} → ${tgt}: ${ev.damage} урона`;
      }
      if (!ev.hit) return `💨 ${who}: ${ev.attack} — мимо!`;
      return `🩸 ${who}: ${ev.attack} — ${ev.damage} урона`;
    }
    case 'death': {
      const items = (ev.reward.items || []).map(i => ` +${i.name}${i.amount > 1 ? ' ×' + i.amount : ''}`).join('');
      return `☠ ${nameOf(ev.unitId)} повержен!${items ? ' Добыча:' + items : ''}`;
    }
    case 'levelUp': return `⬆ Новый уровень ${ev.lvl}!${ev.factionChoice ? ' Пора выбирать Семью!' : ''}`;
    case 'heal': return `🍶 ${ev.item || 'Лечение'}: +${ev.amount} ❤`;
    case 'reload': return `🔄 Перезарядка: +${ev.amount} патр.`;
    case 'wait': return `⏳ Вы ждёте (−${ev.ap} ОД)`;
    case 'turnEnd': return '⏳ Ход сделан — раунд выполняется';
    case 'roundSummary': return `📊 За раунд ${ev.round}: вы нанесли ${ev.dealt}, получили ${ev.taken}${ev.healed ? ', вылечили ' + ev.healed : ''}`;
    case 'fail': return `⚠ ${nameOf(ev.unitId)}: ${ev.action} — ${ev.reason}`;
    case 'planned': return null;
    case 'cancelled': return `↩ Отменено: ${ev.action.label}`;
    case 'victory': {
      const sk = Object.values(ev.loot.skills || {}).reduce((a, b) => a + b, 0);
      return `🏆 ПОБЕДА!${sk ? ` Навыки выросли на ${sk.toFixed(2)}.` : ''}${ev.loot.items?.length ? ' Добыча — в рюкзаке.' : ''}`;
    }
    case 'defeat': return '💀 Вы проиграли бой...';
    case 'fled': return '🏃 Вы сбежали из боя';
    default: return null;
  }
}
