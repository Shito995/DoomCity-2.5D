// API админки 2.5D и будущего редактора мира (только SuperAdmin / Admin; права — из identity.admin_principal).
// Сейчас: кто в игре, список героев, состояние героя, сводка мира. Расстановка деревьев, дорог, предметов
// и зданий (ROADMAP 0.12) будет здесь же: формат клетки — data/chunks (props, roads[].kit, decor, buildings).
import { BUILDINGS } from '../../data/registry.js';

export async function adminRoute({ game, store, account, method, path, query }) {
  const w = game.world;
  if (method === 'GET' && path === 'online') return { ok: true, players: w.online() };
  if (method === 'GET' && path === 'characters') return { ok: true, characters: await store.listCharacters(Math.min(500, Number(query.get('limit')) || 100)) };
  if (method === 'GET' && path === 'character') {
    const id = Number(query.get('id'));
    const live = w.players.get(id);
    const saved = live ? null : await store.loadState(id);
    const st = live ? w.serialize(live) : saved?.state;
    if (!st) return { ok: false, error: { code: 'NOT_FOUND', message: 'Нет такого героя' } };
    return { ok: true, live: !!live, state: st };
  }
  if (method === 'GET' && path === 'world') {
    const g = w.g;
    return { ok: true, chunks: Object.keys(g.chunks).length, monsters: g.monsters.size, itemsOnGround: Object.values(g.locItems).reduce((a, l) => a + l.length, 0),
      buildings: Object.values(BUILDINGS).filter(b => b.status === 1).length, playersLoaded: w.players.size, admin: account.login };
  }
  return { ok: false, error: { code: 'NOT_FOUND', message: 'Нет такого запроса админки' } };
}
