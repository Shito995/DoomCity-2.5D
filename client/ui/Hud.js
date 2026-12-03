const $ = (id) => document.getElementById(id);

// Верхняя левая панель. Показывает снимок игрока из API как есть.
export class Hud {
  update(p) {
    if (!p) return;
    $('hLvl').textContent = p.lvl;
    $('hHp').textContent = `${Math.max(0, p.hp)}/${p.maxHp}`;
    $('hXp').textContent = `${p.xp}/${p.xpToNext}`;
    $('hMoney').textContent = p.money;
    $('hMed').textContent = p.medkits;
    $('hpbar').firstElementChild.style.width = Math.max(0, p.hp / p.maxHp * 100) + '%';
    $('xpbar').firstElementChild.style.width = (p.xp / p.xpToNext * 100) + '%';
  }
  setLocation(text) { $('hLoc').textContent = text; }
  setVisible(on) { $('hud').style.display = on ? 'block' : 'none'; }
}
