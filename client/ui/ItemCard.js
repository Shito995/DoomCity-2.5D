import { esc } from './Modal.js';
import { itemIcon } from '../characters/visuals.js';
import { uiIcon } from './OrigIcons.js';
import { bonusLabel } from '../../core/systems/PerkSystem.js';

// Универсальная карточка предмета (как item_info2.tmpl оригинала): описание, характеристики, требования,
// бонусы, прочность, вес, типы атак, с кого падает и сравнение с надетым. Открывается поверх любого окна,
// в том числе боя. Данные — из API (itemInfo).
const KIND = { weapon: 'Оружие', armor: 'Броня', ammo: 'Боеприпас', drink: 'Выпивка (лечит)', trophy: 'Трофей', bag: 'Сумка', other: 'Прочее' };
const EFFECT = { stun: 'оглушение', bleed: 'кровотечение', blind: 'ослепление', drunk: 'опьянение' };

let layer = null;
function ensureLayer() {
  if (layer) return layer;
  layer = document.createElement('div');
  layer.id = 'itemCard';
  layer.innerHTML = '<div class="icwrap mframe"><div class="icbody"></div><div class="icacts"></div><button class="btn icclose">Закрыть</button></div>';
  layer.addEventListener('click', (e) => {
    if (e.target === layer || e.target.closest('.icclose')) { close(); return; }
    const b = e.target.closest('.icacts [data-ia]');
    if (b && !b.disabled) { const f = layer._onAction; close(); f?.(b.dataset.ia); }
  });
  document.body.appendChild(layer);
  return layer;
}
function close() { if (layer) layer.style.display = 'none'; }

const row = (label, value) => value === null || value === undefined || value === '' || value === 0 ? '' : `<div class="icrow"><span>${esc(label)}</span><b>${esc(String(value))}</b></div>`;
function bonusBlock(title, b) {
  if (!b || !Object.keys(b.values || {}).length) return '';
  return `<div class="icsec">${esc(title)}${b.rating ? ` <small>(рейтинг ${b.rating})</small>` : ''}</div>` +
    Object.entries(b.values).map(([k, v]) => row(bonusLabel(k), (v > 0 ? '+' : '') + v)).join('');
}

// actions: [{ act, label, icon, kind: 'main'|'danger', disabled }] — кнопки действий (0.14.4); onAction(act) после закрытия.
export async function openItemCard(api, itemId, { state = null, toast = null, actions = [], onAction = null } = {}) {
  const res = await api.itemInfo(Number(itemId), state);
  if (!res.ok) { toast?.(res.error.message); return; }
  const it = res.data.item, el = ensureLayer();
  let h = `<div class="ichead">${itemIcon(it.id, 'iimg big')}<div><h2>${esc(it.name)}</h2><div class="ickind">${esc(KIND[it.kind] || '')}${it.skill ? ' · ' + esc(it.skill) : ''}</div></div></div>`;
  if (it.about) h += `<p class="about">${esc(it.about)}</p>`;
  h += row('Урон', it.dam) + row('Броня', it.def) + row('Дальность', it.range);
  if (it.clip) h += row('Ёмкость обоймы', it.clip) + row('Тип боеприпаса', it.ammo.join(', '));
  h += row('Вес', it.weight ? (it.weight / 1000).toFixed(2) + ' кг' : '') ;
  if (it.durability) h += row('Прочность', it.state != null ? `${it.state} / ${it.durability}` : `${it.durability}`);
  if (it.heap) h += `<div class="icnote">Вещь кучкуется.</div>`;
  h += `<div class="icsec">Требования</div>` + row('Минимальный уровень', it.minLevel || '—');
  if (!it.levelOk) h += `<div class="icbad">У вас слишком низкий уровень: вещь не будет работать.</div>`;
  h += row('Семья', it.faction || 'подходит для всех Семей') + (it.sexId ? row('Пол', it.sexId === 1 ? 'только для мужчин' : 'только для женщин') : '');
  if (it.attacks.length) {
    h += `<div class="icsec">Атаки</div>` + it.attacks.map(a => `<div class="icatk"><b>${esc(a.title)}</b> — ${a.ap} ОД${a.shots > 1 ? `, ${a.shots} выстр.` : ''}
      <small>меткость ×${a.acc} · крит ×${a.crit} · урон ×${a.dam}${a.blast ? ` · взрыв ${a.blast}` : ''}${Object.keys(a.effects).length ? ' · ' + Object.entries(a.effects).map(([k, v]) => `${EFFECT[k]} ${v}`).join(', ') : ''}</small></div>`).join('');
  }
  h += bonusBlock('Влияние вещи', it.bonusDef) + bonusBlock('Бонус за рейтинг', it.bonusRating) + bonusBlock('Бонус за подгонку', it.bonusAd);
  if (it.compare) {
    h += `<div class="icsec">Сравнение с «${esc(it.compare.with.name)}»</div>` + (it.compare.rows.length ? it.compare.rows.map(r =>
      (() => { const kgf = r.label === 'Вес', f = (x) => kgf ? (x / 1000).toFixed(2) : x; return `<div class="icrow"><span>${esc(bonusLabel(r.label))}${kgf ? ', кг' : ''}</span><b class="${r.better > 0 ? 'up' : r.better < 0 ? 'down' : ''}">${f(r.now)} → ${f(r.item)} (${r.diff > 0 ? '+' : ''}${f(r.diff)})</b></div>`; })()).join('') : '<div class="icnote">Отличий нет.</div>');
  }
  if (it.drops.length) h += `<div class="icsec">С кого можно выбить</div>` + it.drops.map(d => row(`${d.mob} [${d.lvl}]`, (d.p * 100).toFixed(d.p < 0.01 ? 2 : 0) + '%')).join('');
  if (it.have) h += row('В рюкзаке', it.have + ' шт.');
  el.querySelector('.icbody').innerHTML = h;
  el._onAction = onAction;
  el.querySelector('.icacts').innerHTML = actions.map(a => `<button class="btn ia ${a.kind || ''}" data-ia="${esc(a.act)}"${a.disabled ? ' disabled' : ''}>${a.icon ? uiIcon(a.icon) : ''}${esc(a.label)}</button>`).join('');
  el.style.display = 'flex';
}

// Делегирование: любой элемент с data-card="item_id" (картинка или название) открывает карточку.
export function bindItemCards(root, api, toast) {
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-card]');
    if (!t) return;
    e.stopPropagation(); e.preventDefault();
    openItemCard(api, t.dataset.card, { state: t.dataset.state ? Number(t.dataset.state) : null, toast });
  }, true);
}
export const cardLink = (id, html, state = null) => `<span class="clink" data-card="${id}"${state != null ? ` data-state="${state}"` : ''}>${html}</span>`;
