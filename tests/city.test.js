import { describe, it, expect } from 'vitest';
import { makeEngine } from './helpers.js';
import { DB, MAP, BUILDINGS, PORTALS, RULES } from '../data/registry.js';
import { CHUNKS } from '../data/chunks/index.js';

// 0.13: весь город оригинала (game.map), метро и переходы (game.building_portal_way).
const key = (x, y) => `${x}:${y}`;
const walk = (k) => (MAP[k]?.moveCost || 0) > 0;
const cellOf = (b) => BUILDINGS[b] ? key(BUILDINGS[b].x, BUILDINGS[b].y) : null;

function reach(starts) {
  const adj = {};
  for (const p of PORTALS) if (p.active) { const a = cellOf(p.from), b = cellOf(p.to); if (a && b) (adj[a] ||= []).push(b); }
  const seen = new Set(starts), q = [...starts];
  while (q.length) {
    const cur = q.shift(), [x, y] = cur.split(':').map(Number);
    for (const k of [key(x + 1, y), key(x - 1, y), key(x, y + 1), key(x, y - 1), ...(adj[cur] || [])]) if (!seen.has(k) && walk(k)) { seen.add(k); q.push(k); }
  }
  return seen;
}

describe('0.13: весь город оригинала', () => {
  it('в пакете все клетки game.map: проходимые -- чанки с землёй, остальные -- вода или граница', () => {
    const all = Object.keys(MAP);
    expect(all.length).toBe(971);
    expect(DB.zone.cells.length).toBe(490);
    for (const k of all) {
      const [x, y] = k.split(':').map(Number), d = CHUNKS[`${x}_${-y}`];
      expect(d, k).toBeTruthy();
      expect(!!d.blocked, k).toBe(!walk(k));
    }
    expect(Object.values(CHUNKS).filter(c => c.closed)).toHaveLength(0);   // «пока закрыто» больше нет
  });

  it('из столиц Семей пешком и на метро доступен весь город; отдельные участки оригинала перечислены', () => {
    const fromCapitals = reach(Object.values(DB.zone.capitals));
    const city = DB.zone.cells.filter(k => fromCapitals.has(k));
    expect(city.length).toBeGreaterThanOrEqual(369);
    const newbie = reach(DB.zone.starts);
    expect(newbie.has('56:6') && newbie.has('61:9')).toBe(true);           // остров и Пустоши
    // В дампе оригинала есть клетки, к которым нет ни дороги, ни маршрута метро (см. docs/OPEN_QUESTIONS.md)
    const isolated = DB.zone.cells.filter(k => !fromCapitals.has(k) && !newbie.has(k));
    expect(isolated.length).toBeLessThanOrEqual(56);
  });

  it('у каждой постройки города есть клетка-чанк, у станций -- маршруты из game.building_portal_way', () => {
    for (const b of Object.values(BUILDINGS).filter(b => b.status === 1)) expect(CHUNKS[`${b.x}_${-b.y}`]?.buildings.some(x => x.buildingId === b.bId), b.name).toBe(true);
    const stations = Object.values(BUILDINGS).filter(b => b.type === 7 && b.status === 1);
    expect(stations.length).toBe(39);
    expect(PORTALS.filter(p => p.active).length).toBe(60);
  });

  it('метро: цена маршрута, переход на станцию назначения, задержка (move_cost · 0.5 + 1) · 0.3 с, затем снова можно ехать', () => {
    const { engine: g, clock } = makeEngine(3);
    g.char.skills[1] = 30; g.chars.recalc(g.char);
    g.char.money = 5000;
    const route = PORTALS.find(p => p.active && p.cost >= 5 && PORTALS.some(q => q.active && q.from === p.to));
    const from = BUILDINGS[route.from], to = BUILDINGS[route.to];
    g.char.location = { cx: from.x, cy: -from.y, x: 0, z: 0 };
    const money = g.char.money;
    const r = g.buildingAction({ id: from.bId, action: 'go', arg: to.bId });
    expect(g.char.money).toBe(money - route.cost);
    expect(r.location).toBeTruthy();
    const sec = ((MAP[`${to.x}:${to.y}`].moveCost) * RULES.portal.moveTimeCoeff + 1) * RULES.portal.mapTimeoutCoeff;
    const v = g.enterBuilding({ id: to.bId }).view;
    if (Math.ceil(sec) > 0) {
      expect(v.info.join(' ')).toContain('Можно продолжить движение через');
      expect(v.actions.filter(a => a.id === 'go')).toHaveLength(0);
      const next = PORTALS.find(q => q.active && q.from === to.bId);
      expect(() => g.buildingAction({ id: to.bId, action: 'go', arg: next.to })).toThrow('Можно продолжить движение');
    }
    clock.t += Math.ceil(sec) * 1000 + 1;
    expect(g.enterBuilding({ id: to.bId }).view.actions.some(a => a.id === 'go')).toBe(true);
  });

  it('все маршруты метро работают: со своей станции можно уехать по каждому активному пути', () => {
    const { engine: g, clock } = makeEngine(5);
    g.char.skills[1] = 30; g.chars.recalc(g.char);
    let n = 0;
    for (const p of PORTALS.filter(p => p.active && BUILDINGS[p.from]?.status === 1 && BUILDINGS[p.to])) {
      const from = BUILDINGS[p.from];
      g.char.money = 10000;
      g.char.location = { cx: from.x, cy: -from.y, x: 0, z: 0 };
      clock.t += 60000;
      g.buildingAction({ id: from.bId, action: 'go', arg: p.to });
      n++;
    }
    expect(n).toBe(60);
  });
});

describe('0.13.2: постройки в клетке не накладываются, к каждой можно подойти', () => {
  it('прямоугольники построек не пересекаются, двери не внутри чужих домов, центр клетки свободен', () => {
    for (const d of Object.values(CHUNKS)) {
      const bs = d.buildings.filter(b => b.buildingId);
      for (let i = 0; i < bs.length; i++) {
        const a = bs[i];
        expect(Math.abs(a.x) < 5 + a.w / 2 && Math.abs(a.z) < 4 + a.d / 2, `${d.cell} ${a.name} на проходе`).toBe(false);
        for (let j = 0; j < bs.length; j++) {
          if (i === j) continue;
          const b = bs[j];
          const overlap = Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.z - b.z) < (a.d + b.d) / 2;
          expect(overlap, `${d.cell}: ${a.name} / ${b.name}`).toBe(false);
          const doorInside = Math.abs(a.door.x - b.x) < b.w / 2 && Math.abs(a.door.z - b.z) < b.d / 2;
          expect(doorInside, `${d.cell}: дверь ${a.name} внутри ${b.name}`).toBe(false);
        }
      }
    }
    expect(CHUNKS['50_-100'].buildings.length).toBe(17);
  });
});
