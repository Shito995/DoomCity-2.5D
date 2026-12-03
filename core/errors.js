// Ошибка игровой логики: code — машинный код (для клиента), message — текст для игрока.
export class GameError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'GameError';
    this.code = code;
  }
}
