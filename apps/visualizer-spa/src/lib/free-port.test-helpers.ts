/**
 * Порт для тестов, которые проверяют и соседний: пара свободных подряд. Берётся ниже
 * временного диапазона ОС (с 49152): из него система сама раздаёт соседние порты подряд.
 */
const FROM = 20_000;
const SPAN = 20_000;
const TRIES = 50;

function isFree(port: number): boolean {
  try {
    void Bun.serve({ port, hostname: '0.0.0.0', fetch: () => new Response('') }).stop(true);
    return true;
  } catch {
    return false;
  }
}

/** Свободный порт, у которого свободен и следующий. */
export function freePortPair(): number {
  for (let i = 0; i < TRIES; i++) {
    const port = FROM + Math.floor(Math.random() * SPAN);
    if (isFree(port) && isFree(port + 1)) {
      return port;
    }
  }
  throw new Error('нет двух свободных портов подряд');
}
