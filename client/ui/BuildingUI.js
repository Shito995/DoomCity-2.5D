import { button, esc } from './Modal.js';
import { portraitHtml } from '../engine/textures.js';
import { itemIcon } from '../characters/visuals.js';

const ACTION_ICONS = { rumor: '👂', lore_history: '🔥', lore_families: '👥', quest_take: '📜', quest_done: '✅', heal: '🏥' };
// Значки и портреты по типу постройки оригинала (game.building_type) — только графика.
const TYPE_ICON = { 0: '🛒', 1: '💰', 2: '⛪', 3: '🏥', 4: '🔧', 7: '🚇', 8: '🏚', 9: '🏛', 11: '🎲', 14: '🎯', 16: '🎣' };
const TYPE_NPC = { 0: '🧑‍🔧', 1: '🤑', 2: '🧓', 3: '🧑‍⚕️', 4: '🧔', 9: '🪖' };

// Окно здания (бар, лавка). Список действий, цены и тексты приходят из API.
export class BuildingUI {
  constructor({ api, modal, toast }) { Object.assign(this, { api, modal, toast }); }

  async open(buildingId) {
    const res = await this.api.enterBuilding(buildingId);
    if (!res.ok) { this.toast(res.error.message); return; }
    this.render(res.data.view);
  }

  render(v) {
    let h = `<h2>${TYPE_ICON[v.type] || '🏚'} ${esc(v.title)}</h2>${v.about ? `<p class="about">${esc(v.about)}</p>` : ''}`;
    if (v.text || v.npc) h += `<div class="npc"><div class="pt">${portraitHtml(v.npc?.art, TYPE_NPC[v.type] || '🧔')}</div><div class="say">${esc(v.text)}</div></div>`;
    h += v.info.filter(i => i.startsWith('У вас')).map(i => `<p>${esc(i)}</p>`).join('');
    h += v.actions.map(a => {
      const icon = a.color ? `<span style="color:${esc(a.color)}">●</span>` : (a.id === 'buy' || a.id === 'sell') ? itemIcon(a.arg) : ACTION_ICONS[a.id] || '';
      return button(a.id, `${icon} ${esc(a.label)}`, { disabled: !a.enabled, arg: a.arg ?? '' });
    }).join('');
    h += v.info.filter(i => !i.startsWith('У вас')).map(i => `<div class="quest">${esc(i)}</div>`).join('');
    h += button('close', '🚪 Выйти на улицу');
    this.modal.show(h, async (act, arg) => {
      const res = await this.api.buildingAction(v.id, act, arg || undefined);
      if (!res.ok) { this.toast(res.error.message); return; }
      for (const ev of res.events) if (ev.type === 'purchase' || ev.type === 'sale') this.onChange?.();
      this.render(res.data.view);
    });
  }
}
