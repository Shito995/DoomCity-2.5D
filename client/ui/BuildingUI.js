import { button, esc } from './Modal.js';
import { portraitHtml } from '../engine/textures.js';
import { itemIcon, buildingNpcArt } from '../characters/visuals.js';
import { para } from './QuestUI.js';
import { tradeHtml, bindTrade } from './TradeUI.js';

const ACTION_ICONS = { lore_history: '🔥', lore_families: '👥', quest_take: '📜', quest_give: '📦', heal: '🏥', forget_perks: '🧠', repair: '🔧',
  go: '🚇', ruin_enter: '🏚', ruin_go: '⚔', ruin_exit: '🚪', bank: '📦', bank_buy: '➕', bank_put: '⬇', bank_take: '⬆', auct_place: '🏷', auct_cancel: '↩', back: '' };
// Значки и портреты по типу постройки оригинала (game.building_type) — только графика.
const TYPE_ICON = { 0: '🛒', 1: '💰', 2: '⛪', 3: '🏥', 4: '🔧', 6: '🪧', 7: '🚇', 8: '🏚', 9: '🏛', 10: '⚖', 11: '🎲', 14: '🎯', 15: '🗡', 16: '🎣' };
const TYPE_NPC = { 0: '🧑‍🔧', 1: '🤑', 2: '🧓', 3: '🧑‍⚕️', 4: '🧔', 9: '🪖', 10: '🧐', 15: '🕵', 16: '🎣' };

// Окно постройки. Список действий, цены, тексты и реплики заданий приходят из API.
// Ответ действия может содержать бой (руины) или новое место (туннель) — их обрабатывает GameClient.
export class BuildingUI {
  constructor({ api, modal, toast, onCombat, onMove }) { Object.assign(this, { api, modal, toast, onCombat, onMove }); }

  async open(buildingId) {
    const res = await this.api.enterBuilding(buildingId);
    if (!res.ok) { this.toast(res.error.message); return; }
    this.render(res.data.view);
  }

  render(v) {
    let h = `<h2>${TYPE_ICON[v.type] || '🏚'} ${v.type === 7 ? 'Метро: ' : ''}${esc(v.title)}</h2>${v.about ? `<p class="about">${esc(v.about)}</p>` : ''}`;
    if (v.text) h += `<div class="npc"><div class="pt">${portraitHtml(buildingNpcArt(v.id), TYPE_NPC[v.type] || '🧔')}</div><div class="say">${para(v.text)}</div></div>`;
    h += v.info.filter(i => i && i.startsWith('У вас')).map(i => `<p>${esc(i)}</p>`).join('');
    // метро: задержка после прибытия (portal.tmpl move_wait) -- отсчёт, потом список путей сам появится
    if (v.portalWait > 0) {
      h += `<p class="warn">⏳ ${esc(v.info.find(i => i.startsWith('Можно продолжить')) || '')}</p>`;
      clearTimeout(this._waitT);
      this._waitT = setTimeout(() => { if (document.querySelector('#modal')?.offsetParent !== null) this.open(v.id); }, v.portalWait * 1000 + 300);
    }
    const main = v.actions.filter(a => !a.quest), quests = v.actions.filter(a => a.quest);
    const btn = (a) => {
      const icon = a.color ? `<span style="color:${esc(a.color)}">●</span>` : (a.id === 'buy' || a.id === 'sell') ? itemIcon(a.arg) : ACTION_ICONS[a.id] ?? '';
      return button(a.id, `${icon} ${esc(a.label)}${a.enabled === false && a.reason ? ` <small>(${esc(a.reason)})</small>` : ''}`, { disabled: a.enabled === false, arg: a.arg ?? '' });   // нет поля enabled — кнопка доступна
    };
    h += main.map(btn).join('');
    if (v.shop) h += tradeHtml('buy', v.shop);
    if (v.pawn) h += tradeHtml('sell', v.pawn);
    h += v.info.filter(i => i && !i.startsWith('У вас')).map(i => `<div class="quest">${esc(i)}</div>`).join('');
    if (quests.length) h += `<h3>📜 Задания</h3>` + quests.map(btn).join('');
    h += button('close', '🚪 Выйти на улицу');
    const run = async (act, arg) => {
      const res = await this.api.buildingAction(v.id, act, arg || undefined);
      if (!res.ok) { this.toast(res.error.message); return; }
      if (res.events.some(e => ['purchase', 'sale'].includes(e.type))) this.onChange?.();
      if (res.data.combat) { this.modal.close(); this.onCombat?.(res); return; }
      if (res.data.location) { this.modal.close(); this.onMove?.(res.data.location, res.data.view.text); return; }
      this.render(res.data.view);
    };
    this.modal.show(h, run);
    const panel = document.getElementById('panel');
    if (v.shop) bindTrade(panel, 'buy', v.shop, (id, n) => run('buy', `${id}:${n}`));
    if (v.pawn) bindTrade(panel, 'sell', v.pawn, (id, n) => run('sell', `${id}:${n}`));
  }
}
