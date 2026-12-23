import nacl from 'tweetnacl';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { channel, randomId } from '../mobile/src/channel.js';

const directory = path.join(os.homedir(), '.pocketdeck');
const file = path.join(directory, 'devices.json');
fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
if (process.argv.includes('--forget-all') && fs.existsSync(file)) fs.unlinkSync(file);
const devices = new Map(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []);
let code, expires, rotation;
export function newCode() {
  clearTimeout(rotation);
  rotation = setTimeout(newCode, 300000).unref();
  code = randomId(nacl);
  expires = Date.now() + 300000;
  console.log('One-use pairing code (5 min):', code.match(/.{4}/g).join('-'));
}
export function authenticate(ws, ready) {
  const challenge = randomId(nacl);
  const timeout = setTimeout(() => ws.terminate(), 12000);
  ws.once('close', () => clearTimeout(timeout));
  ws.on('error', () => ws.terminate());
  ws.send(JSON.stringify({ challenge }));
  ws.once('message', raw => {
    try {
      const { id, phone } = JSON.parse(raw);
      const pairing = id === 'new';
      const secret = pairing ? (Date.now() < expires && code) : devices.get(id);
      if (!secret || typeof phone !== 'string') throw Error();
      const session = channel(nacl, secret, challenge, phone, true);
      ws.once('message', bytes => {
        try {
          if (session.open(bytes)?.type !== 'AUTH') throw Error();
          let device;
          if (pairing) {
            if (code !== secret || Date.now() >= expires) throw Error();
            device = { id: randomId(nacl), key: randomId(nacl) };
            const entries = [...devices, [device.id, device.key]];
            fs.writeFileSync(file + '.tmp', JSON.stringify(entries), { mode: 0o600 });
            fs.renameSync(file + '.tmp', file);
            devices.set(device.id, device.key);
            newCode();
          }
          clearTimeout(timeout);
          ws.session = session;
          ws.deliver = text => {
            if (ws.readyState === 1) ws.send(session.seal(text));
          };
          ws.deliver(JSON.stringify({ type: 'READY', device }));
          ready();
        } catch { ws.close(4003); }
      });
    } catch { ws.close(4003); }
  });
}
