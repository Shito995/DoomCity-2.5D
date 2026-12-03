import { QUESTS } from '../../data/quests.js';
import { GameError } from '../errors.js';

export class QuestSystem {
  current(c) { return QUESTS[c.quest.idx] || null; }

  summary(c) {
    const q = this.current(c);
    if (!q || !c.quest.taken) return null;
    return { id: q.id, title: q.title, progress: Math.min(c.quest.prog, q.need), need: q.need, done: c.quest.prog >= q.need };
  }

  take(c) {
    const q = this.current(c);
    if (!q) throw new GameError('NO_QUEST', 'Работы нет');
    if (c.quest.taken) throw new GameError('QUEST_TAKEN', 'Задание уже взято');
    c.quest.taken = true;
    c.quest.prog = 0;
    return q;
  }

  // monsterType — id монстра, family — его вид (rat, dog, arachno)
  onKill(c, monsterType, family) {
    const q = this.current(c);
    if (q && c.quest.taken && (q.type === 'any' || q.type === monsterType || q.type === family)) c.quest.prog++;
  }

  // Завершение: возвращает награду; деньги/опыт начисляет вызывающий через свои системы.
  complete(c) {
    const q = this.current(c);
    if (!q || !c.quest.taken || c.quest.prog < q.need) throw new GameError('QUEST_NOT_DONE', 'Задание не выполнено');
    c.quest = { idx: c.quest.idx + 1, taken: false, prog: 0 };
    return { money: q.money, xp: q.xp, title: q.title };
  }
}
