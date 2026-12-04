const cache = new Map();
const TTL = 5 * 60 * 1000;

async function get(sock, jid, force = false) {
  const key = `${sock.sessionId}|${jid}`;
  const c = cache.get(key);
  if (!force && c && Date.now() - c.t < TTL) return c.d;
  const d = await sock.groupMetadata(jid);
  cache.set(key, { d, t: Date.now() });
  return d;
}

const peek = (jid, id) => cache.get(`${id}|${jid}`)?.d;
const del = (jid, id) => cache.delete(`${id}|${jid}`);

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of cache) if (now - v.t > TTL * 3) cache.delete(k);
}, TTL).unref();

module.exports = { get, peek, del };
