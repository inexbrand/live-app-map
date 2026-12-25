/** Доступ к визуализатору только с этой машины. */
import { describe, expect, test } from 'bun:test';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { isLoopback, loopbackOnlyMiddleware } from './loopback-only';

describe('isLoopback', () => {
  test('своя машина — да, сеть и подделки — нет', () => {
    expect(['127.0.0.1', '127.5.0.9', '::1', '::ffff:127.0.0.1'].map(isLoopback)).toEqual([true, true, true, true]);
    expect(['192.168.1.6', '::ffff:192.168.1.6', '10.127.0.1', '127.0.0.1.evil', 'fe80::1', '', undefined].map(isLoopback)).toEqual(Array.from({ length: 7 }, () => false));
  });
});

test('запрос через сетевой адрес машины получает 403, через localhost проходит', async () => {
  const server = createServer((req, res) => loopbackOnlyMiddleware(req, res, () => res.end('ok')));
  await new Promise<void>((resolve) => server.listen(0, '0.0.0.0', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  const lan = Object.values(networkInterfaces()).flat().find((i) => i !== undefined && i.family === 'IPv4' && !i.internal)?.address;
  try {
    expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(200);
    if (lan !== undefined) {
      expect((await fetch(`http://${lan}:${port}/`)).status).toBe(403);
    }
  } finally {
    server.close();
  }
});
