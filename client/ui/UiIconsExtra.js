// Временные значки экрана персонажа (0.14.4). Простые контуры, цвет латуни. Каждый заменяется рисунком
// assets/ui-art/<имя>.png с тем же именем (список и промпты — docs/UI_ART.md). Пустые слоты — тёмные силуэты.
const S = '#6f5a44';            // силуэт пустого слота
const B = '#e8c890';            // латунь
const sil = (d) => `<path fill="${S}" d="${d}"/>`;
const ico = (d, w = 2) => `<g fill="none" stroke="${B}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</g>`;

export const EXTRA_SVG = {
  // ---- силуэты пустых слотов (game.slot) ----
  slot_head: sil('M4 15a8 8 0 0 1 16 0v2H4zM3 17h18v2H3z'),
  slot_neck: `<g fill="none" stroke="${S}" stroke-width="1.8"><path d="M5 4c0 7 3 10 7 10s7-3 7-10"/></g>` + sil('M10 14h4v3l-2 3-2-3z'),
  slot_glasses: sil('M2 10h20v2h-1l-1 4h-5l-1-3h-2l-1 3H4l-1-4H2z'),
  slot_armor: sil('M7 3l2 2h6l2-2 4 3-2 5-2-1v11H7V10l-2 1-2-5z'),
  slot_gloves: sil('M7 21v-6L5 9a1 1 0 0 1 2-1l1 3V4a1 1 0 0 1 2 0v5V3a1 1 0 0 1 2 0v6V4a1 1 0 0 1 2 0v6l1-2a1 1 0 0 1 2 1l-1 6v6z'),
  slot_legs: sil('M6 3h12l1 18h-5l-2-11-2 11H5z'),
  slot_boots: sil('M5 3h6v11l7 2a2 2 0 0 1 2 2v3H5z'),
  slot_ring: `<g fill="none" stroke="${S}" stroke-width="2.6"><circle cx="12" cy="14" r="6"/></g>` + sil('M9 4h6l2 3-5 3-5-3z'),
  slot_bracelet: `<g fill="none" stroke="${S}" stroke-width="3"><ellipse cx="12" cy="12" rx="8" ry="5"/></g>`,
  slot_bag: sil('M9 6V5a3 3 0 0 1 6 0v1h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zm2 0h2V5a1 1 0 0 0-2 0z'),
  slot_right: sil('M20 3l1 1-11 11 2 2-2 2-2-2-3 3-2-2 3-3-2-2 2-2 2 2z'),
  slot_left: sil('M9 2h6v3l2 3v13H7V8l2-3z'),
  // ---- категории сумки ----
  cat_all: ico('<rect x="4" y="4" width="7" height="7"/><rect x="13" y="4" width="7" height="7"/><rect x="4" y="13" width="7" height="7"/><rect x="13" y="13" width="7" height="7"/>'),
  cat_weapon: ico('<path d="M20 4l-9 9M14 4h6v6M9 11l4 4M7 13l-3 3 4 4 3-3"/>'),
  cat_clothes: ico('<path d="M8 3l4 3 4-3 5 4-3 4-2-1v11H8V10l-2 1-3-4z"/>'),
  cat_med: ico('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4h6v3M12 10v7M8.5 13.5h7"/>'),
  cat_ammo: ico('<path d="M6 21V9l2-5 2 5v12zM14 21V9l2-5 2 5v12zM6 15h4M14 15h4"/>'),
  cat_acc: ico('<circle cx="12" cy="15" r="5.5"/><path d="M9 4h6l2 3-5 3-5-3z"/>'),
  cat_other: ico('<path d="M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8"/>'),
  view_grid: ico('<rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><rect x="14" y="14" width="6" height="6"/>'),
  view_list: ico('<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>'),
  // ---- характеристики ----
  stat_weight: ico('<path d="M8 8a4 4 0 0 1 8 0M5 8h14l2 13H3z"/>'),
  stat_armor: `<path fill="#b8312a" stroke="#4a0e0a" stroke-width="1.2" d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z"/><path fill="none" stroke="#f0c0a0" stroke-width="1.5" d="M8 11l3 3 5-6"/>`,
  stat_bag: `<g fill="#d8a248" stroke="#5a3a12" stroke-width="1.2"><path d="M9 6V5a3 3 0 0 1 6 0v1"/><path d="M5 8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/></g><path fill="#5a3a12" d="M8 12h8v3H8z"/>`,
  stat_ap: ico('<path d="M13 2L5 13h6l-1 9 8-11h-6z"/>'),
  stat_str: ico('<path d="M4 15c2-6 6-9 9-9 2 0 3 2 2 4l-2 1 3 1c3 1 4 3 4 6H4z"/>'),
  stat_dex: ico('<path d="M13 4a2 2 0 1 0 0 .1M10 8l4 1 2 4 3 1M14 9l-3 5 3 3-2 5M11 14l-4 1-2 4"/>'),
  stat_con: ico('<path d="M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11zM8 12h2l1-2 2 4 1-2h2"/>'),
  stat_wit: ico('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5V16h8v-2.5A6 6 0 0 0 12 3z"/>'),
  stat_kills: ico('<path d="M12 3a7 7 0 0 0-5 12v3h10v-3a7 7 0 0 0-5-12zM9 18v3M15 18v3M12 18v3"/><circle cx="9.5" cy="11" r="1.4"/><circle cx="14.5" cy="11" r="1.4"/>'),
  // ---- навыки (game.skill) ----
  skill_1: ico('<path d="M19 3l2 2-11 11-3 1 1-3zM6 15l3 3M4 20l3-3"/>'),
  skill_2: ico('<path d="M4 20L18 6M14 4l6 2-2 6M6 14l4 4"/>'),
  skill_3: ico('<path d="M3 8h16v4H9l-1 7H5l1-7H3zM19 9h2"/>'),
  skill_4: ico('<path d="M2 10h17l3-2v4H12l-2 2H7l-1 5H4l1-6H2zM8 7h3"/>'),
  skill_5: ico('<path d="M2 9h14l2-2h4v6h-4l-2-2H9l-2 7H4l2-7H2z"/><circle cx="11" cy="15" r="2"/>'),
  skill_6: ico('<path d="M9 2h6v3l2 3v13H7V8l2-3zM9 13h6"/>'),
  skill_7: ico('<path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z"/>'),
  skill_8: ico('<path d="M3 10c3-4 15-4 18 0-1 6-5 9-9 9s-8-3-9-9zM7 11h3M14 11h3"/>'),
  skill_13: ico('<path d="M2 13l8-2 4-8 2 1-2 7 6 1 1 2-7 1-2 6h-2l-1-5-7 1z"/>'),
  tab_skills: `<path fill="#f2c230" stroke="#7a5a10" d="M12 2l2.2 6.6L21 9l-5.4 4.2L17.4 21 12 17l-5.4 4 1.8-7.8L3 9l6.8-.4z"/>`,
  act_info: ico('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>'),
  act_drop: ico('<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>'),
  act_use: ico('<path d="M9 2h6v3l2 3v13H7V8l2-3zM10 14l2 2 3-4"/>'),
  act_equip: ico('<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>'),
  act_unequip: ico('<path d="M12 21V9M7 14l5-5 5 5M4 3h16"/>'),
  act_reset: ico('<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>'),
  perk_active: ico('<path d="M13 2L5 13h6l-1 9 8-11h-6z"/>'),
  perk_passive: `<path fill="#f2c230" d="M12 3l1.8 5.4 5.7.2-4.5 3.5 1.6 5.5L12 14.4l-4.6 3.2 1.6-5.5L4.5 8.6l5.7-.2z"/>`,
  quest: ico('<path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6M6 3a2 2 0 0 0-2 2v1h4V5a2 2 0 0 0-2-2zM9 8h7M9 12h7M9 16h5"/>')
};
