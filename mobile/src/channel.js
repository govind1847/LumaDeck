const encoder = new TextEncoder();
const decoder = new TextDecoder();
export const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
export const randomId = nacl => hex(nacl.randomBytes(16));

// Both peers contribute fresh randomness. Each direction has its own ordered nonce space.
export function channel(nacl, secret, serverId, phoneId, desktop = false) {
  if (![serverId, phoneId].every(id => /^[a-f0-9]{32}$/.test(id))) throw Error('Invalid challenge');
  const key = nacl.hash(encoder.encode(['PocketDeck/2', secret, serverId, phoneId].join(':'))).slice(0, 32);
  let sent = 0, received = 0;
  function nonce(outbound, sequence) {
    const bytes = new Uint8Array(24);
    bytes[0] = Number(outbound === desktop);
    new DataView(bytes.buffer).setFloat64(16, sequence);
    return bytes;
  }
  return {
    seal(text) {
      return nacl.secretbox(encoder.encode(text), nonce(true, sent++), key);
    },
    open(bytes) {
      const data = nacl.secretbox.open(new Uint8Array(bytes), nonce(false, received), key);
      if (!data) throw Error('Authentication failed');
      received++;
      return JSON.parse(decoder.decode(data));
    }
  };
}
