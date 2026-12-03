// Превращает события из API в строки журнала боя и подробные расчёты. Только текст — никаких расчётов.
const EFFECT = { drunk: '🍺', stun: '💫', bleed: '🩸', blind: '🕶' };
export const effectsText = (e) => Object.entries(e || {}).filter(([, v]) => v > 0).map(([k, v]) => `${EFFECT[k]}${v}`).join(' ');
const pct = (x) => Math.round(x * 100) + '%';

export function eventText(ev, nameOf) {
  switch (ev.type) {
    case 'combatStart': return '⚔ Бой начался! Противник: ' + ev.monsters.map(m => `${m.name} [${m.lvl}]`).join(', ') + (ev.close ? ' — твари рядом!' : '');
    case 'roundStart': return null;
    case 'move': return ev.unitId === 'player' ? `👣 Вы ${ev.mode === 'approach' ? 'подходите' : ev.mode === 'retreat' ? 'отходите' : 'перемещаетесь'}` : null;
    case 'attack': {
      const who = nameOf(ev.attackerId), tgt = nameOf(ev.targetId);
      const shots = ev.shots > 1 ? ` (${ev.hits}/${ev.shots})` : '';
      const fx = effectsText(ev.effects);
      if (ev.attackerId === 'player') {
        if (!ev.hit) return `💨 ${ev.attack}: промах (шанс ${pct(ev.chance)})`;
        return `${ev.crit ? '💥 КРИТ! ' : '⚔ '}${ev.attack} → ${tgt}: ${ev.damage}${shots} (шанс ${pct(ev.chance)})`;
      }
      if (!ev.hit) return `💨 ${who}: ${ev.attack} — мимо`;
      return `🩸 ${who}: ${ev.attack} — ${ev.damage}${ev.crit ? ' крит' : ''}${fx ? ' · ' + fx : ''}`;
    }
    case 'blast': return `💥 Взрыв задел ${nameOf(ev.targetId)}: ${ev.damage}`;
    case 'death': return ev.unitId === 'player' ? '☠ Вы погибли' : `☠ ${nameOf(ev.unitId)} повержен!${(ev.reward?.items || []).map(i => ` +${i.name}${i.amount > 1 ? ' ×' + i.amount : ''}`).join('')}`;
    case 'levelUp': return `⬆ Новый уровень ${ev.lvl}!${ev.factionChoice ? ' Пора выбирать Семью!' : ''}`;
    case 'heal': return `🍶 ${ev.attack || ev.item || 'Лечение'}: +${ev.amount} ❤`;
    case 'reload': return `🔄 Заряжено: ${ev.amount}${ev.unloaded ? ` (выгружено ${ev.unloaded})` : ''}`;
    case 'unload': return `⏏ Разряжено: ${ev.amount}`;
    case 'equip': return `✋ В руке: ${ev.name}`;
    case 'remove': return '✋ Оружие убрано';
    case 'perk': return `✨ Умение «${ev.name}» на ${ev.rounds} р.`;
    case 'wait': return ev.unitId === 'player' ? `⏳ Вы ждёте` : null;
    case 'turnEnd': return '⏳ Ход сделан — раунд выполняется';
    case 'roundEffects': return ev.hpChange < 0 && ev.unitId === 'player' ? `🩸 Кровотечение: ${ev.hpChange} ❤` : null;
    case 'roundSummary': return `📊 Раунд ${ev.round}: нанесено ${ev.dealt}, получено ${ev.taken}${ev.healed ? ', вылечено ' + ev.healed : ''}`;
    case 'itemWear': return null;
    case 'itemBroken': return ev.destroyed ? `💔 ${ev.name} развалился` : `🔧 ${ev.name} сломан — убран в рюкзак`;
    case 'escapeStarted': return `🏃 Вы убегаете: ${ev.rounds} раунда`;
    case 'fail': return `⚠ ${nameOf(ev.unitId)}: ${ev.action} — ${ev.reason}`;
    case 'cancelled': return `↩ Отменено: ${ev.action.label}`;
    case 'victory': {
      const sk = Object.values(ev.loot.skillsAwarded || ev.loot.skills || {}).reduce((a, b) => a + b, 0);
      return `🏆 ПОБЕДА!${sk ? ` Навыки +${sk.toFixed(3)}${ev.loot.night > 1 ? ' (ночью ×2)' : ''}.` : ''}${ev.loot.items?.length ? ' Добыча — в рюкзаке.' : ''}`;
    }
    case 'defeat': return '💀 Вы проиграли бой...';
    case 'fled': return '🏃 Вы сбежали из боя';
    default: return null;
  }
}

// Подробный расчёт для журнала: как получилось попадание и урон, какие бонусы и сколько ОД.
export function calcText(ev, nameOf) {
  const lines = [];
  if (ev.ap != null) lines.push(`ОД: ${ev.ap}${ev.cost != null ? ` → с разбросом ±10%: ${ev.cost}` : ''}${ev.speed ? ` · шкала ${ev.speed[0]}→${ev.speed[1]}` : ''}`);
  const c = ev.calc;
  if (c) {
    lines.push(`Дистанция ${c.distance} при дальности ${c.weaponRange} → коэффициент ${c.range}`);
    lines.push(`Меткость ${c.accuracy}${c.overflow ? ` (+${c.overflow} «суровая»)` : ''}${c.newbieShield ? ' — защита новичка: % здоровья цели' : ''} · навык ${c.skillId}: ${c.skill}`);
    lines.push(`Уворот цели ${c.evasion} → шанс попадания ${pct(c.hitP)} · крит ${pct(c.critP)}`);
    lines.push(`Урон: ${c.min}–${c.max}${c.ammoDam ? ` (патрон +${c.ammoDam})` : ''} · броня цели ${c.armor.percent}% / безусловная ${c.armor.flat}`);
    if (c.bonuses && Object.keys(c.bonuses).length) lines.push('Бонусы: ' + Object.entries(c.bonuses).map(([k, v]) => `${k} ${v > 0 ? '+' : ''}${v}`).join(', '));
    if (c.targetBonuses && Object.keys(c.targetBonuses).length) lines.push('Бонусы цели: ' + Object.entries(c.targetBonuses).map(([k, v]) => `${k} +${v}`).join(', '));
    (c.shots || []).forEach((s, k) => {
      if (s.healing) lines.push(`  ${k + 1}) лечение: бросок ${s.roll} → ${-s.raw}`);
      else if (!s.hit) lines.push(`  ${k + 1}) бросок ${s.hitRoll} > ${c.hitP} → промах`);
      else lines.push(`  ${k + 1}) бросок ${s.hitRoll} ≤ ${c.hitP} → попал${s.crit ? `, крит (${s.critRoll})` : ''}; урон ${s.raw} → после брони ${s.damage} (поглощено ${s.absorbed})`);
    });
    if (c.blast?.length) lines.push('Взрыв: ' + c.blast.map(b => b.unitId ? `${nameOf(b.unitId)} −${b.damage}` : b.miss).join(', '));
    if (ev.targetHp != null) lines.push(`Здоровье ${nameOf(ev.targetId)}: ${ev.hpBefore} → ${ev.targetHp}`);
    const fx = effectsText(ev.effects);
    if (fx) lines.push('Состояния цели: ' + fx);
  }
  if (ev.type === 'move' && ev.to) lines.push(`(${ev.from.x}, ${ev.from.y}) → (${ev.to.x}, ${ev.to.y})${ev.speed > 1 ? ' — двойной шаг' : ''}`);
  if (ev.type === 'roundEffects') lines.push(`Здоровье ${ev.hp} (${ev.hpChange >= 0 ? '+' : ''}${ev.hpChange}) · ${effectsText(ev.effects) || 'без состояний'}`);
  if (ev.type === 'itemWear') lines.push(`Износ ${ev.name}: −${ev.wear} → ${ev.state}/${ev.maxState}`);
  if (ev.type === 'skillGain') lines.push(`Навык ${ev.skillId}: +${ev.amount}`);
  return lines.join('\n');
}
