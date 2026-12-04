import { describe, it, expect } from 'vitest';
import { GameAPI } from '../core/GameAPI.js';
import { LocalGameAdapter } from '../adapters/local/LocalGameAdapter.js';
import { rankOf } from '../data/registry.js';

// 0.14: шапка (main.tmpl): имя [уровень], звание по рейтингу в Семье (game.rank, m1/m2 по полу), Семья, ферры
describe('шапка игрока', () => {
  it('снимок несёт имя, пол, рейтинг и звание по таблице game.rank', async () => {
    const ad = new LocalGameAdapter({ seed: 5 }), api = new GameAPI(ad);
    const r = await api.init();
    expect(r.player).toMatchObject({ name: expect.any(String), sexId: 1, rating: 0, rank: { id: 1, name: 'Выживший' } });
    const c = ad.engine.char;
    c.factionId = 3; c.rating = 300;
    expect(ad.engine.chars.snapshot(c).rank).toEqual({ id: rankOf(3, 300).rankId, name: 'Убийца' });
    c.sexId = 2; c.rating = 0;
    expect(ad.engine.chars.snapshot(c).rank.name).toBe('Чувиха');   // женское название звания (m2)
  });

  it('звание — наибольшее, до которого дорос рейтинг (порядок строк в дампе не важен)', () => {
    expect(rankOf(1, 999).name).toBe('Капореджиме');
    expect(rankOf(1, 1000).name).toBe('Консильери');
    expect(rankOf(1, 4999).name).toBe('Подручный');
    expect(rankOf(1, 5000).name).toBe('Крестный отец');
  });
});
