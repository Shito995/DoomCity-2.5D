import { button, esc } from './Modal.js';
import { portraitHtml } from '../engine/textures.js';
import { itemIcon } from '../characters/visuals.js';

const ACTION_ICONS = { drink: '🍺', room: '🛏', rumor: '👂', lore_history: '🔥', lore_families: '👥', quest_take: '📜', quest_done: '✅' };

// Окно здания (бар, лавка). Список действий, цены и тексты приходят из API.
export class BuildingUI {
  constructor({ api, modal, toast }) { Object.assign(this, { api, modal, toast }); }

  async open(buildingId) {
    const res = await this.api.enterBuilding(buildingId);
    if (!res.ok) { this.toast(res.error.message); return; }
    this.render(res.data.view);
  }

  render(v) {
    let h = `<h2>${{ bar: '🍺', shop: '🛒' }[v.type] || '🏚'} ${esc(v.title)}</h2>${v.about ? `<p class="about">${esc(v.about)}</p>` : ''}<div class="npc"><div class="pt">${portraitHtml(v.npc?.art, v.type === 'shop' ? '🧑‍🔧' : '🧔')}</div><div class="say">${esc(v.text)}</div></div>`;
    h += v.info.filter(i => i.startsWith('У вас')).map(i => `<p>${esc(i)}</p>`).join('');
    h += v.actions.map(a => {
      const icon = a.color ? `<span style="color:${esc(a.color)}">●</span>` : a.id === 'buy' ? itemIcon(a.arg) : ACTION_ICONS[a.id] || '';
      return button(a.id, `${icon} ${esc(a.label)}`, { disabled: !a.enabled, arg: a.arg ?? '' });
    }).join('');
    h += v.info.filter(i => !i.startsWith('У вас')).map(i => `<div class="quest">${esc(i)}</div>`).join('');
    h += button('close', '🚪 Выйти на улицу');
    this.modal.show(h, async (act, arg) => {
      const res = await this.api.buildingAction(v.id, act, arg || undefined);
      if (!res.ok) { this.toast(res.error.message); return; }
      for (const ev of res.events) if (ev.type === 'levelUp') this.toast(`⬆ Новый уровень ${ev.lvl}!`);
      this.render(res.data.view);
    });
  }
}
