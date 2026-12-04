import { esc } from '../Modal.js';
import { uiIcon } from '../OrigIcons.js';
import { openItemCard } from '../ItemCard.js';
import { HeroPreview } from '../../characters/HeroPreview.js';
import { SLOT_INFO, DOLL_LEFT, DOLL_RIGHT, CATS, itemPic, wearBar, kg, num } from './common.js';

// Вкладка «Инвентарь» (0.14.4): 3D-персонаж, 12 слотов экипировки по сторонам, сводка, сумка сеткой или списком.
// Все числа и разрешённые действия — из getInventory(); сервер (или локальный движок) проверяет каждое действие.
// Управление: нажатие — выбрать / открыть карточку; удержание и перетаскивание — надеть / снять.
const KEY = 'doomcity.bag';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* приватный режим */ } };

export class InventoryTab {
  constructor(screen) {
    this.s = screen; this.api = screen.api; this.toast = screen.toast;
    this.view = { mode: 'grid', cat: 'all', ...load() };
    this.sel = null;          // выбранная вещь в сумке: id
  }

  async render(body) {
    const r = await this.api.getInventory();
    if (!r.ok) { this.toast(r.error.message); return false; }
    this.inv = r.data.inventory;
    // Все обработчики вешаются на свой корневой блок (.invroot): он пропадает вместе с вкладкой, и старые
    // обработчики не остаются на общем .csbody (иначе при повторном открытии «залипал» значок перетаскивания).
    if (!this.body?.isConnected || !body.contains(this.body)) {
      body.innerHTML = '<div class="invroot"></div>';
      this.body = body.firstElementChild;
      this.body.innerHTML = `<div class="eq"><div class="eqcol" id="eqL"></div><div class="eqstage"><div class="eqhint">Поверни пальцем</div></div><div class="eqcol" id="eqR"></div></div>
        <div class="eqbar"></div>
        <div class="bagp mframe"><div class="baghead"><b>Сумка</b><span class="bagn"></span><span class="vsw"><button data-view="grid" title="Сеткой">${uiIcon('view_grid')}</button><button data-view="list" title="Списком">${uiIcon('view_list')}</button></span></div>
        <div class="bagf"></div><div class="bagcells"></div><div class="bagact"></div><div class="ground"></div></div>`;
      this.preview?.dispose();
      try { this.preview = new HeroPreview(this.body.querySelector('.eqstage'), { sexId: this.api.player?.sexId, look: this.api.player?.look || {} }); } catch { this.preview = null; }   // нет WebGL — без модели
      this._bind(this.body);
    }
    this._fill();
    return true;
  }

  _fill() {
    const v = this.inv, b = this.body, slots = Object.fromEntries(v.slots.map(s => [s.slot, s]));
    const slotHtml = (k) => {
      const s = slots[k], it = s?.item, [label, sil] = SLOT_INFO[k];
      const clip = k === 'main' && v.weapon.clipMax ? `<em class="clip">${v.weapon.clip}/${v.weapon.clipMax}</em>` : '';
      return `<button class="eslot ${it ? 'full' : 'empty'} ${it && !it.works ? 'off' : ''}" data-slot="${k}" title="${esc(label)}${it ? ': ' + esc(it.name) : ''}">
        ${it ? itemPic(it.id, it.kind) : uiIcon(sil, '', 'sil')}${it?.n > 1 ? `<em class="cnt">${it.n}</em>` : ''}${clip}${it ? wearBar(it.state, it.max) : ''}<span class="slab">${esc(label)}</span></button>`;
    };
    b.querySelector('#eqL').innerHTML = DOLL_LEFT.map(slotHtml).join('');
    b.querySelector('#eqR').innerHTML = DOLL_RIGHT.map(slotHtml).join('');
    this.preview?.setEquipment(v.slots);
    b.querySelector('.eqbar').innerHTML = `<span class="${v.overweight ? 'bad' : ''}">${uiIcon('stat_weight')}Вес: ${kg(v.weight)} / ${kg(v.maxWeight)} кг</span>
      <span>${uiIcon('stat_armor')}Броня: ${v.armor}</span><span class="${v.bagUsed >= v.bagCapacity ? 'bad' : ''}">${uiIcon('stat_bag')}Мест: ${v.bagUsed} / ${v.bagCapacity}</span>
      <span>${uiIcon('hud_ferr')}${num(v.money)} фер.</span>`;
    b.querySelector('.bagn').textContent = `${v.bagUsed} из ${v.bagCapacity} мест`;
    b.querySelectorAll('.vsw button').forEach(x => x.classList.toggle('on', x.dataset.view === this.view.mode));
    b.querySelector('.bagf').innerHTML = CATS.map(([k, label, ic]) => {
      const n = k === 'all' ? v.bag.length : v.bag.filter(CATS.find(c => c[0] === k)[3]).length;
      return `<button data-cat="${k}" class="${this.view.cat === k ? 'on' : ''}" title="${label}">${k === 'all' ? 'Всё' : uiIcon(ic)}${n && k !== 'all' ? `<em>${n}</em>` : ''}</button>`;
    }).join('');
    this._cells();
    this._actions();
    b.querySelector('.ground').innerHTML = v.ground.length ? `<div class="gtitle">Рядом валяется</div>` + v.ground.map(g => `<div class="grow">${itemPic(g.id, '')}<span>${esc(g.name)}${g.n > 1 ? ' ×' + g.n : ''}</span><button class="btn sm" data-pick="${esc(g.uid)}">Поднять</button></div>`).join('') : '';
  }

  // Ячейки: стопка (heap) — одна ячейка со счётчиком, штучные вещи — по ячейке на штуку (как считает bagUsed).
  _cells() {
    const v = this.inv, f = CATS.find(c => c[0] === this.view.cat)[3], grid = this.view.mode === 'grid';
    const cells = [];
    for (const it of v.bag) { const k = it.heap ? 1 : it.n; for (let i = 0; i < k; i++) cells.push({ it, i }); }
    const shown = cells.filter(c => f(c.it));
    let h = '';
    if (grid) {
      h = shown.map(({ it, i }) => `<button class="cell full ${this.sel === it.id ? 'sel' : ''} ${this.hint?.(it) ? 'fit' : ''}" data-id="${it.id}" data-i="${i}" title="${esc(it.name)}">
        ${itemPic(it.id, it.kind)}${it.heap && it.n > 1 ? `<em class="cnt">${it.n}</em>` : ''}${it.needLevel ? `<em class="needlvl" title="Надеть можно с ${it.needLevel} уровня">${it.needLevel}</em>` : ''}${wearBar(it.state, it.max)}</button>`).join('');
      if (this.view.cat === 'all') {
        const free = Math.max(0, v.bagCapacity - v.bagUsed);
        h += '<span class="cell free"></span>'.repeat(free);
        const total = shown.length + free, row = matchMedia('(min-width:700px)').matches ? 8 : 5;
        const locked = Math.max(0, Math.min((v.bagMax || v.bagCapacity) - v.bagCapacity, (row - total % row) % row + row));
        h += `<span class="cell lock" title="Нужна сумка побольше">${uiIcon('slot_bag', '', 'sil')}</span>`.repeat(locked);
      } else if (!shown.length) h = '<p class="empty">Здесь пусто.</p>';
    } else {
      const list = v.bag.filter(f);
      h = list.length ? list.map(it => `<button class="lrow ${this.sel === it.id ? 'sel' : ''}" data-id="${it.id}">${itemPic(it.id, it.kind)}<span class="ln"><b>${esc(it.name)}</b>
        <small>${it.n > 1 ? it.n + ' шт. · ' : ''}${kg(it.weight)} кг${it.state != null && it.max ? ` · прочн. ${it.state}/${it.max}` : ''}</small></span>${wearBar(it.state, it.max)}</button>`).join('')
        : '<p class="empty">В сумке у вас шаром покати...</p>';
    }
    const box = this.body.querySelector('.bagcells');
    box.className = 'bagcells ' + this.view.mode;
    box.innerHTML = h;
  }

  _actions() {
    const it = this.sel != null ? this.inv.bag.find(b => b.id === this.sel) : null;
    const eq = it?.needLevel ? `С ${it.needLevel} ур.` : it?.canEquip ? (it.hands ? (it.slot === 300 ? 'В левую руку' : 'Взять в руки') : 'Надеть') : 'Надеть';
    this.body.querySelector('.bagact').innerHTML = `<button class="btn" data-a="info" ${it ? '' : 'disabled'}>${uiIcon('act_info')}Подробнее</button>
      <button class="btn" data-a="equip" ${it?.canEquip && !it.needLevel ? '' : 'disabled'}>${uiIcon('act_equip')}${eq}</button>
      <button class="btn danger" data-a="drop" ${it ? '' : 'disabled'}>${uiIcon('act_drop')}${this.confirmDrop === it?.id && it ? 'Точно?' : 'Выбросить'}</button>`;
  }

  _bind(b) {
    b.addEventListener('click', (e) => {
      if (this._dragJustEnded) return;
      const t = e.target;
      const view = t.closest('[data-view]'); if (view) { this.view.mode = view.dataset.view; save(this.view); this._fill(); return; }
      const cat = t.closest('[data-cat]'); if (cat) { this.view.cat = cat.dataset.cat; save(this.view); this._fill(); return; }
      const slot = t.closest('.eslot'); if (slot) { this.slotTap(slot.dataset.slot); return; }
      const cell = t.closest('[data-id]');
      if (cell) {
        const id = Number(cell.dataset.id);
        if (this.sel === id) this.cardForBag(id); else { this.sel = id; this.confirmDrop = null; this.hint = null; this._cells(); this._actions(); }
        return;
      }
      const a = t.closest('[data-a]'); if (a && !a.disabled) { this.barAction(a.dataset.a); return; }
      const p = t.closest('[data-pick]'); if (p) this.run(() => this.api.pickUpItem(p.dataset.pick));
    });
    this._bindDrag(b);
  }

  // ---------- действия ----------
  async run(fn, ok = null) {
    const r = await fn();
    if (!r.ok) { this.toast(r.error.message); return false; }
    if (r.data?.inventory) this.inv = r.data.inventory; else { const x = await this.api.getInventory(); if (x.ok) this.inv = x.data.inventory; }
    if (this.sel != null && !this.inv.bag.some(b => b.id === this.sel)) this.sel = null;
    this.confirmDrop = null;
    this._fill();
    if (ok) this.toast(ok);
    else if (r.data?.used?.message) this.toast(r.data.used.message);
    return true;
  }

  barAction(a) {
    const it = this.inv.bag.find(b => b.id === this.sel);
    if (!it) return;
    if (a === 'info') return this.cardForBag(it.id);
    if (a === 'equip') return this.run(() => this.api.equipItem(it.id));
    if (a === 'drop') {
      if (this.confirmDrop !== it.id) { this.confirmDrop = it.id; this._actions(); return; }
      return this.run(() => this.api.discardItem(it.id, 1), `Выброшено: ${it.name}`);
    }
  }

  bagActions(it) {
    const out = [];
    if (it.canEquip && !it.needLevel) out.push({ act: 'equip', label: it.hands ? (it.slot === 300 ? 'Взять в левую руку' : 'Взять в руки') : 'Надеть', icon: 'act_equip', kind: 'main' });
    out.push({ act: 'drop1', label: it.n > 1 ? 'Выбросить 1' : 'Выбросить', icon: 'act_drop', kind: 'danger' });
    if (it.n > 1) out.push({ act: 'dropAll', label: `Выбросить все (${it.n})`, icon: 'act_drop', kind: 'danger' });
    return out;
  }
  cardForBag(id) {
    this._ghostCleanup?.();
    const it = this.inv.bag.find(b => b.id === id);
    if (!it) return;
    openItemCard(this.api, id, { state: it.state, toast: this.toast, actions: this.bagActions(it), onAction: (a) => {
      if (a === 'equip') this.run(() => this.api.equipItem(id));
      if (a === 'drop1') this.run(() => this.api.discardItem(id, 1), `Выброшено: ${it.name}`);
      if (a === 'dropAll') this.run(() => this.api.discardItem(id, it.n), `Выброшено: ${it.name} ×${it.n}`);
    } });
  }

  slotTap(k) {
    this._ghostCleanup?.();
    const key = isNaN(+k) ? k : Number(k), s = this.inv.slots.find(x => String(x.slot) === String(k)), it = s?.item;
    if (!it) {   // пустой слот: подсветить в сумке то, что сюда надевается
      const want = (b) => b.canEquip && !b.needLevel && (key === 'main' ? b.hands && b.slot !== 300 : key === 'left' ? b.slot === 300 : b.slot === key);
      const n = this.inv.bag.filter(want).length;
      this.hint = want; this.view.cat = 'all'; this._fill();
      this.toast(n ? `${SLOT_INFO[k][0]}: подходящие вещи подсвечены в сумке` : `${SLOT_INFO[k][0]}: в сумке нет подходящих вещей`);
      setTimeout(() => { if (this.hint === want) { this.hint = null; if (this.body?.isConnected) this._cells(); } }, 4000);
      return;
    }
    const w = this.inv.weapon, acts = [{ act: 'unequip', label: 'Снять', icon: 'act_unequip', kind: 'main' }];
    if (key === 'main' && w.clipMax) {
      acts.push({ act: 'load', label: `Зарядить (${w.clip}/${w.clipMax})`, icon: 'cat_ammo', disabled: !w.ammo || w.clip >= w.clipMax });
      acts.push({ act: 'unload', label: 'Разрядить', icon: 'cat_ammo', disabled: !w.clip });
    }
    if (key === 'left' && it.kind === 'drink') acts.unshift({ act: 'use', label: 'Использовать', icon: 'act_use', kind: 'main' });
    openItemCard(this.api, it.id, { state: it.state, toast: this.toast, actions: acts, onAction: (a) => {
      if (a === 'unequip') this.run(() => this.api.unequipItem(key));
      if (a === 'load') this.run(() => this.api.loadWeapon());
      if (a === 'unload') this.run(() => this.api.unloadWeapon());
      if (a === 'use') this.run(() => this.api.useItem());
    } });
  }

  // ---------- перетаскивание (палец и мышь) ----------
  // Удержание 280 мс (или движение мышью) — вещь «берётся»; отпустить над слотом/фигурой — надеть, над сумкой — снять.
  _bindDrag(root) {
    let st = null;
    const pt = (e) => ({ x: e.clientX, y: e.clientY });
    this._ghostCleanup = () => { if (st?.ghost) st.ghost.remove(); document.querySelectorAll('.dghost').forEach(g => g.remove()); clearTimeout(st?.timer); st = null; };
    const begin = () => {
      if (!root.isConnected) { st = null; return; }
      st.active = true;
      const g = st.ghost = document.createElement('div');
      g.className = 'dghost'; g.innerHTML = st.src.querySelector('.ipic')?.outerHTML || '';
      document.body.appendChild(g);
      st.src.classList.add('dragging');
      root.classList.add(st.from === 'bag' ? 'drag-bag' : 'drag-slot');
      navigator.vibrate?.(15);
      move(st.p);
    };
    const move = (p) => { st.p = p; if (st.ghost) { st.ghost.style.left = p.x + 'px'; st.ghost.style.top = p.y + 'px'; } };
    const finish = (drop) => {
      clearTimeout(st?.timer);
      if (st?.active) {
        st.ghost?.remove(); st.src.classList.remove('dragging'); root.classList.remove('drag-bag', 'drag-slot');
        this._dragJustEnded = true; setTimeout(() => { this._dragJustEnded = false; }, 50);
        const still = Math.hypot(st.p.x - st.p0.x, st.p.y - st.p0.y) < 12;
        if (drop && still) {   // долгое нажатие без движения — как обычное нажатие: открыть карточку
          const src = st; st = null;
          if (src.from === 'slot') this.slotTap(src.slot); else this.cardForBag(src.id);
          return;
        }
        if (drop) {
          const el = document.elementFromPoint(st.p.x, st.p.y);
          if (st.from === 'bag' && el?.closest('.eslot, .eqstage')) {
            const it = this.inv.bag.find(b => b.id === st.id);
            if (it?.needLevel) this.toast(`Нужен ${it.needLevel} уровень`); else if (it?.canEquip) this.run(() => this.api.equipItem(st.id)); else this.toast('Это не надеть');
          } else if (st.from === 'slot' && el?.closest('.bagp')) this.run(() => this.api.unequipItem(isNaN(+st.slot) ? st.slot : Number(st.slot)));
        }
      }
      st = null;
    };
    root.addEventListener('pointerdown', (e) => {
      const src = e.target.closest('.cell.full, .lrow, .eslot.full');
      if (!src || e.button > 0) return;
      st = { src, from: src.classList.contains('eslot') ? 'slot' : 'bag', id: Number(src.dataset.id), slot: src.dataset.slot, p0: pt(e), p: pt(e), mouse: e.pointerType === 'mouse' };
      st.timer = setTimeout(() => { if (st && !st.active) begin(); }, 280);
    });
    const onMove = (e) => {
      if (!st) return;
      const p = pt(e), d = Math.hypot(p.x - st.p0.x, p.y - st.p0.y);
      if (!st.active) { if (st.mouse && d > 8) begin(); else if (d > 10) { clearTimeout(st.timer); st = null; return; } }
      if (st?.active) move(p);
    };
    const onUp = () => st && finish(true), onCancel = () => st && finish(false);
    window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onCancel);
    this._unbind = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onCancel); };
    // пока вещь «в руке», страница не прокручивается
    root.addEventListener('touchmove', (e) => { if (st?.active) e.preventDefault(); }, { passive: false });
  }

  dispose() { this._unbind?.(); this._ghostCleanup?.(); this.preview?.dispose(); this.preview = null; this.body = null; }
}
