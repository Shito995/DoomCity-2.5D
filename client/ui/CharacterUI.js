import { button, esc } from './Modal.js';
import { portraitHtml } from '../engine/textures.js';
import { PLAYER_VISUAL, heroLook, itemIcon } from '../characters/visuals.js';

export class CharacterUI {
  constructor({ api, modal, toast, look }) { Object.assign(this, { api, modal, toast, look }); }

  async open() {
    const res = await this.api.getCharacterSheet();
    if (!res.ok) { this.toast(res.error.message); return; }
    const s = res.data.sheet;
    let h = `<h2>🎒 Персонаж</h2><div class="npc"><div class="pt">${portraitHtml(heroLook(this.look?.())?.portrait || PLAYER_VISUAL.art, PLAYER_VISUAL.emoji)}</div><div class="say">Новичок из Лагеря беженцев. Выбрался со свалки живым — и это пока всё, что о вас можно сказать.</div></div>`;
    h += s.rows.map(([a, b]) => `<div class="stat"><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join('');
    if (s.quest) h += `<div class="quest">📜 ${esc(s.quest.title)}: ${esc(String(s.quest.goal || "").replace(/<[^>]+>/g, ""))}</div>`;
    const wearable = (this.api.player?.bag || []).filter(b => b.kind === 'weapon' || b.kind === 'armor');
    h += wearable.map(b => button('equip', `${itemIcon(b.id)} Надеть: ${esc(b.name)}`, { arg: b.id })).join('');
    h += button('reset', '🗑 Начать заново (сброс)') + button('close', 'Закрыть');
    this.modal.show(h, async (act, arg) => {
      if (act === 'equip') {
        const r = await this.api.equipItem(Number(arg));
        if (!r.ok) { this.toast(r.error.message); return; }
        this.open();
        return;
      }
      if (act !== 'reset') return;
      const r = await this.api.resetProgress();
      if (r.ok) location.reload();
    });
  }
}
