import { uiIcon } from '../OrigIcons.js';
import { headerHtml } from './common.js';
import { InventoryTab } from './InventoryTab.js';
import { DossierTab } from './DossierTab.js';
import { SkillsTab } from './SkillsTab.js';

// Окно персонажа (0.14.4): шапка, вкладки «Персонаж · Инвентарь · Умения», «Закрыть».
// Каждая вкладка — отдельный файл (DossierTab, InventoryTab, SkillsTab); окно только переключает их.
const TABS = [['sheet', 'Персонаж', 'nav_hero', DossierTab], ['inv', 'Инвентарь', 'nav_bag', InventoryTab], ['perks', 'Умения', 'tab_skills', SkillsTab]];

export class CharScreen {
  constructor({ api, toast, devReset = () => false, onClose, openLook }) {
    Object.assign(this, { api, toast, onClose, openLook });
    this._devReset = devReset;
    this.isOpen = false;
    const el = this.el = document.createElement('div');
    el.id = 'charScreen'; el.hidden = true;
    el.innerHTML = `<div class="cswrap mframe"><div class="cshd"></div><div class="cstabs">${TABS.map(([k, l, ic]) => `<button data-tab="${k}">${uiIcon(ic)}<span>${l}</span></button>`).join('')}</div>
      <div class="csbody"></div><div class="csfoot"><button class="btn main wide" data-close>Закрыть</button></div></div>`;
    document.body.appendChild(el);
    el.addEventListener('click', (e) => {
      const t = e.target.closest('[data-tab]'); if (t) { this.open(t.dataset.tab); return; }
      if (e.target.closest('[data-close]')) this.close();
    });
    api.on('player', (p) => { if (this.isOpen) el.querySelector('.cshd').innerHTML = headerHtml(p); });
  }
  get devReset() { return this._devReset(); }

  async open(tab = this.tab || 'inv') {
    const same = this.isOpen && tab === this.tab;
    if (!same) { this.cur?.dispose(); this.cur = null; }
    this.tab = tab;
    this.isOpen = true;
    this.el.hidden = false;
    document.body.classList.add('cs-open');
    this.el.querySelector('.cshd').innerHTML = headerHtml(this.api.player);
    this.el.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    let body = this.el.querySelector('.csbody');
    if (!this.cur) {
      // новое содержимое — новый .csbody: обработчики прежней вкладки уходят вместе со старым элементом
      const fresh = body.cloneNode(false); body.replaceWith(fresh);
      fresh.innerHTML = '<div class="csload">Загрузка…</div>'; body = fresh; this.cur = new (TABS.find(t => t[0] === tab)[3])(this);
    }
    body.className = 'csbody tab-' + tab;
    body.scrollLeft = 0;
    const ok = await this.cur.render(body);
    if (ok === false && !same) this.close();
  }

  close() {
    this.cur?.dispose(); this.cur = null;
    this.el.hidden = true; this.isOpen = false;
    document.body.classList.remove('cs-open');
    this.onClose?.();
  }
}
