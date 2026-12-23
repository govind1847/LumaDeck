import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import nacl from 'tweetnacl';
import { WebSocketServer, WebSocket } from 'ws';
import { channel, randomId } from '../mobile/src/channel.js';
import { launch } from './launcher.js';

test('desktop pairing and saved phone authentication', { timeout: 6000 }, async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pocketdeck-'));
  t.mock.method(os, 'homedir', () => home);
  const { authenticate, newCode } = await import('./pairing.js');
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  t.after(() => {
    for (const ws of server.clients) ws.terminate();
    server.close();
    fs.rmSync(home, { recursive: true, force: true });
  });
  server.on('connection', ws => authenticate(ws, () => {}));
  await once(server, 'listening');
  let code;
  t.mock.method(console, 'log', (_, value) => { code = value.replaceAll('-', ''); });
  newCode();
  const initial = code;
  async function check(key, id = 'new', reject = false) {
    const ws = new WebSocket('ws://127.0.0.1:' + server.address().port);
    const { challenge } = JSON.parse((await once(ws, 'message'))[0]);
    const phone = randomId(nacl);
    const session = channel(nacl, key, challenge, phone);
    ws.send(JSON.stringify({ id, phone }));
    ws.send(session.seal(JSON.stringify({ type: 'AUTH' })));
    if (reject) {
      assert.equal((await once(ws, 'close'))[0], 4003);
      return;
    }
    const [bytes] = await once(ws, 'message');
    const ready = session.open(bytes);
    assert.equal(ready.type, 'READY');
    assert.throws(() => session.open(bytes));
    ws.close();
    return ready.device;
  }
  await check(randomId(nacl), 'new', true);
  const device = await check(initial);
  assert.notEqual(code, initial);
  await check(initial, 'new', true);
  await check(device.key, device.id);
  await check(randomId(nacl), device.id, true);
  const now = Date.now();
  const clock = t.mock.method(Date, 'now', () => now + 301000);
  await check(code, 'new', true);
  clock.mock.restore();
  assert.equal((await launch('unknown')).ok, false);
});
