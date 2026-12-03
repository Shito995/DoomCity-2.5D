import { esc } from './Modal.js';
import { itemIcon } from '../characters/visuals.js';
import { cardLink } from './ItemCard.js';

// Витрина магазина и скупки (shop.tmpl / lombard.tmpl): картинка, название, цена за штуку, количество «−»/«+»,
// общая стоимость, отдельная кнопка. Категории (как в shop.tmpl), поиск, сортировка. Цены и проверки — на сервере.
export function tradeHtml(kind, data) {
  const cats = ['Все', ...new Set(data.items.map(i => i.category))];
  return `<div class="trade" data-kind="${kind}">
    <div class="tbar"><input class="tsearch" placeholder="🔍 поиск"><select class="tsort"><option value="cat">по категории</option><option value="price">дешевле</option><option value="-price">дороже</option><option value="lvl">по уровню</option><option value="name">по названию</option></select></div>
    <div class="tcats">${cats.map((c, i) => `<button class="tcat ${i ? '' : 'on'}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <div class="tlist"></div></div>`;
}

export function bindTrade(root, kind, data, onDeal) {
  const box = root.querySelector('.trade');
  if (!box) return;
  const qty = new Map();
  let cat = 'Все', q = '', sort = 'cat';
  const max = (it) => kind === 'sell' ? it.n : it.stack ? 999 : 1;
  const draw = () => {
    let list = data.items.filter(it => (cat === 'Все' || it.category === cat) && (!q || it.name.toLowerCase().includes(q)));
    const k = sort.replace('-', ''), dir = sort.startsWith('-') ? -1 : 1;
    list = [...list].sort((a, b) => k === 'price' ? dir * (a.unitPrice - b.unitPrice) : k === 'lvl' ? (a.minLevel || 0) - (b.minLevel || 0) : k === 'name' ? a.name.localeCompare(b.name) : a.category.localeCompare(b.category));
    box.querySelector('.tlist').innerHTML = list.map(it => {
      const n = qty.get(it.itemId) || 1, total = it.unitPrice * n;
      const afford = kind === 'sell' || total <= data.money;
      const ok = it.enabled && afford;
      return `<div class="trow ${it.enabled ? '' : 'dis'}">${cardLink(it.itemId, itemIcon(it.itemId))}
        <div class="tinfo">${cardLink(it.itemId, `<b>${esc(it.name)}</b>`, it.state ?? null)}<small>${esc(it.detail || it.category)}${it.minLevel > 1 ? ` · с ${it.minLevel} ур.` : ''}${kind === 'sell' ? ` · у вас ${it.n}` : ''}</small>
        ${!it.enabled && it.reason ? `<small class="bad">${esc(it.reason)}</small>` : ''}</div>
        <div class="tdeal"><div class="tprice">${it.unitPrice} 💰${max(it) > 1 ? '/шт' : ''}</div>
        ${max(it) > 1 ? `<div class="tqty"><button data-q="-" data-id="${it.itemId}">−</button><span>${n}</span><button data-q="+" data-id="${it.itemId}">+</button></div>` : ''}
        <button class="btn sm tgo" data-go="${it.itemId}" ${ok ? '' : 'disabled'}>${kind === 'sell' ? 'Продать' : 'Купить'}${n > 1 || max(it) > 1 ? ' за ' + total + ' 💰' : ''}</button></div></div>`;
    }).join('') || '<p>Ничего не найдено.</p>';
  };
  box.addEventListener('click', (e) => {
    const c = e.target.closest('[data-cat]');
    if (c) { cat = c.dataset.cat; box.querySelectorAll('.tcat').forEach(x => x.classList.toggle('on', x === c)); draw(); return; }
    const b = e.target.closest('[data-q]');
    if (b) { const id = +b.dataset.id, it = data.items.find(x => x.itemId === id), n = qty.get(id) || 1; qty.set(id, Math.max(1, Math.min(max(it), n + (b.dataset.q === '+' ? 1 : -1)))); draw(); return; }
    const g = e.target.closest('[data-go]');
    if (g && !g.disabled) onDeal(+g.dataset.go, qty.get(+g.dataset.go) || 1);
  });
  box.querySelector('.tsearch').addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); draw(); });
  box.querySelector('.tsort').addEventListener('change', (e) => { sort = e.target.value; draw(); });
  draw();
}
