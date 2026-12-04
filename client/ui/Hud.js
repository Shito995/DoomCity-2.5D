import { esc } from './Modal.js';
import { uiIcon, rankIcon, factionColor } from './OrigIcons.js';

const $ = (id) => document.getElementById(id);
const KEY = 'doomcity.hud';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* приватный режим */ } };
const num = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');   // 1 539 560

// Шапка игрока по образцу main.tmpl оригинала. Только показывает снимок из API (ничего не считает).
//   Имя [уровень] Звание [значок звания] ■ Семья  ·  Здоровье: hp / max  ·  До уровня  ·  N фер.  ·  локация
export class Hud {
  constructor({ onName, onFamily, onMinimapZoom, onCity } = {}) {
    this.state = { hidden: false, mapFolded: false, ...load() };
    for (const el of document.querySelectorAll('[data-ico]')) el.outerHTML = uiIcon(el.dataset.ico);
    $('hName').onclick = () => onName?.();
    $('hFam').onclick = () => onFamily?.();
    $('bMenu').onclick = (e) => { e.stopPropagation(); $('gmenu').hidden = !$('gmenu').hidden; };
    document.addEventListener('pointerdown', (e) => { if (!$('gmenu').hidden && !e.target.closest('#gmenu,#bMenu')) $('gmenu').hidden = true; });
    $('gmenu').addEventListener('click', (e) => { if (e.target.closest('button')) $('gmenu').hidden = true; });
    $('mHud').onclick = $('hudToggle').onclick = () => this.setHidden(!this.state.hidden);
    $('mMap').onclick = () => this.setMapFolded(!this.state.mapFolded);
    $('mapFold').onclick = (e) => { e.stopPropagation(); this.setMapFolded(!this.state.mapFolded); };
    $('mapIn').onclick = (e) => { e.stopPropagation(); onMinimapZoom?.(0.7); };
    $('mapOut').onclick = (e) => { e.stopPropagation(); onMinimapZoom?.(1 / 0.7); };
    $('mapCity').onclick = (e) => { e.stopPropagation(); onCity?.(); };
    // высота шапки -> CSS-переменная: на телефоне кнопки и мини-карта встают под шапку и не налезают на неё
    const hud = $('hud'), setH = () => document.documentElement.style.setProperty('--hud-h', Math.ceil(hud.getBoundingClientRect().bottom) + 'px');
    if (window.ResizeObserver) new ResizeObserver(setH).observe(hud);
    addEventListener('resize', setH); setH();
    this.visible = true;
    this._apply();
  }

  update(p) {
    if (!p) return;
    $('hNick').textContent = p.name || 'Странник';
    $('hLvl').textContent = p.lvl;
    $('hPrem').innerHTML = p.blessed ? uiIcon('hud_premium', 'Благословение') : '';
    const f = p.faction, fid = f?.id ?? 0, col = factionColor(fid, f?.color);
    $('hRank').textContent = p.rank?.name || '';
    $('hRankImg').innerHTML = p.rank ? rankIcon(p.sexId || 1, fid, p.rank) : '';
    $('hFamBox').style.background = col;
    $('hFaction').textContent = f?.name || 'Новичок';
    $('hFaction').style.color = col;
    $('hHp').textContent = `${Math.max(0, p.hp)} / ${p.maxHp}`;
    $('hXp').textContent = `${p.xp}%`;
    // main.tmpl:151-158 — «У вас N фер.»; при 0 — «Денег у вас нет, вы бомж :-(»
    $('hMoney').innerHTML = p.money > 0 ? `${uiIcon('hud_ferr', 'Ферры')}<b>${num(p.money)}</b>&nbsp;фер.` : '<small>Денег нет, вы бомж :-(</small>';
    $('hpbar').firstElementChild.style.width = Math.max(0, p.hp / p.maxHp * 100) + '%';
    $('xpbar').firstElementChild.style.width = (p.xp / p.xpToNext * 100) + '%';
  }

  // «Локация: [■ Семья-хозяин] Имя [x:y]» (main.tmpl); опасная клетка — красным
  setLocation(def) {
    if (!def) { $('hLoc').textContent = ''; this._loc = null; return; }
    const key = `${def.cell}|${def.safe}|${def.factionOwner}`;
    if (key === this._loc) return;
    this._loc = key;
    const box = def.factionOwner ? `<i class="fbox" style="background:${factionColor(def.factionOwner)}"></i>` : '';
    $('hLoc').className = def.safe ? '' : 'danger';
    $('hLoc').title = `${def.name} [${def.cell}]${def.safe ? '' : ' — опасно'}`;
    $('hLoc').innerHTML = `${uiIcon('hud_pin')}${box}<span class="t">${esc(def.name)}</span>`;
  }

  setHidden(on) { this.state.hidden = on; save(this.state); this._apply(); }
  setMapFolded(on) { this.state.mapFolded = on; save(this.state); this._apply(); }
  setVisible(on) { this.visible = on; this._apply(); }   // бой: шапка прячется

  _apply() {
    const { hidden, mapFolded } = this.state;
    document.body.classList.toggle('hud-hidden', hidden);
    document.body.classList.toggle('map-folded', mapFolded);
    document.body.classList.toggle('explore-off', !this.visible);
    $('hudToggleT').textContent = hidden ? 'Показать HUD' : 'Скрыть HUD';
    $('mHud').textContent = hidden ? 'Показать HUD' : 'Скрыть HUD';
    $('mMap').textContent = mapFolded ? 'Развернуть мини-карту' : 'Свернуть мини-карту';
    $('mapFold').title = mapFolded ? 'Развернуть мини-карту' : 'Свернуть мини-карту';
  }
}
