import { esc } from '../Modal.js';
import { uiIcon, rankIcon, factionColor } from '../OrigIcons.js';
import { HeroPreview } from '../../characters/HeroPreview.js';

// Вкладка «Персонаж» (0.14.4): досье выжившего на бумаге — блоки из getCharacterSheet().groups
// (данные те же, что в stat_and_skill.tmpl; ничего не удалено). Нет groups (старый сервер) — показываем rows.
const ROW_ICON = { 'Здоровье': 'hud_heart', 'Очки действий (ОД)': 'stat_ap', 'Сила': 'stat_str', 'Ловкость': 'stat_dex', 'Выносливость': 'stat_con', 'Мозг': 'stat_wit',
  'Вес': 'stat_weight', 'Броня (сумма)': 'stat_armor', 'Сумка': 'stat_bag', 'Деньги': 'hud_ferr', 'Убито тварей': 'stat_kills' };
let portraitCache = { key: null, url: null };

export class DossierTab {
  constructor(screen) { this.s = screen; this.api = screen.api; this.toast = screen.toast; }

  async render(body) {
    const r = await this.api.getCharacterSheet();
    if (!r.ok) { this.toast(r.error.message); return false; }
    const sh = r.data.sheet, p = this.api.player || {};
    const fid = sh.factionId ?? p.faction?.id ?? 0, col = factionColor(fid, p.faction?.color);
    const groups = sh.groups || [{ id: 'all', title: 'Сведения', rows: sh.rows }];
    const rowHtml = ([a, b], gid) => {
      if (gid === 'personal' && a === 'Семья') b = `<i class="fbox" style="background:${col}"></i><span style="color:${fid === 10 || fid === 0 ? 'var(--ink)' : col}">${esc(b)}</span>`;   // белый цвет новичков на бумаге не виден
      else if (gid === 'personal' && a === 'Звание' && (sh.rank || p.rank)) b = `${esc(b)} ${rankIcon(sh.sexId || p.sexId || 1, fid, sh.rank || p.rank)}`;
      else if (a === 'Здоровье' && p.maxHp) b = `${esc(b)}<i class="pbar"><b style="width:${Math.max(0, p.hp / p.maxHp * 100)}%"></b></i>`;
      else b = esc(b);
      return `<div class="drow"><span>${ROW_ICON[a] ? uiIcon(ROW_ICON[a]) : ''}${esc(a)}</span><b>${b}</b></div>`;
    };
    let h = `<div class="paper"><div class="dtop"><div class="dport"><img alt="" id="dportImg"></div><div class="dnote">Боец Города. Всё, что о вас известно, — ниже.</div></div>`;
    h += groups.map(g => `<section class="dsec"><h4>${esc(g.title)}</h4>${g.rows.map(x => rowHtml(x, g.id)).join('')}</section>`).join('');
    if (sh.quest) h += `<div class="dquest">${uiIcon('quest')}<b>${esc(sh.quest.title)}:</b> ${esc(String(sh.quest.goal || '').replace(/<[^>]+>/g, ''))}</div>`;
    h += `</div>`;
    h += `<button class="btn wide" data-look>Изменить внешность</button>`;
    if (this.s.devReset) h += `<button class="btn danger wide" data-reset>${uiIcon('act_reset')}Начать заново (сброс) — только разработка</button>`;
    body.innerHTML = h;
    body.querySelector('[data-look]')?.addEventListener('click', () => { this.s.close(); this.s.openLook?.(); });
    body.querySelector('[data-reset]')?.addEventListener('click', async () => { const x = await this.api.resetProgress(); if (x.ok) location.reload(); });
    this._portrait(body.querySelector('#dportImg'));
    return true;
  }

  // Портрет: снимок той же 3D-модели в текущей экипировке (кэш по набору вещей)
  async _portrait(img) {
    const r = await this.api.getInventory();
    if (!r.ok || !img.isConnected) return;
    const P = this.api.player || {};
    const key = JSON.stringify([P.sexId, P.look, r.data.inventory.slots.map(s => s.item?.id || 0)]);
    if (portraitCache.key !== key) {
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;left:-9999px;top:0;width:200px;height:300px';
      document.body.appendChild(host);
      try {
        const pv = new HeroPreview(host, { sexId: P.sexId, look: P.look || {} });
        await pv.ready;
        await pv.setEquipment(r.data.inventory.slots);
        portraitCache = { key, url: pv.snapshot(160, 160) };
        pv.dispose();
      } catch { portraitCache = { key, url: null }; }
      host.remove();
    }
    if (portraitCache.url && img.isConnected) img.src = portraitCache.url;
  }

  dispose() {}
}
