const MAX = 500;
const stores = new Map();
const sent = new Map();

function save(id, m) {
  if (!m?.key?.id) return;
  let s = stores.get(id);
  if (!s) stores.set(id, (s = new Map()));
  s.set(m.key.id, m);
  if (s.size > MAX) s.delete(s.keys().next().value);
}

const get = (id, msgId) => stores.get(id)?.get(msgId);

function trackSent(id, jid, key) {
  const k = `${id}|${jid}`;
  const arr = sent.get(k) || [];
  arr.push(key);
  if (arr.length > 60) arr.shift();
  sent.set(k, arr);
}

const getSent = (id, jid) => sent.get(`${id}|${jid}`) || [];

function clearSent(id, jid) {
  sent.delete(`${id}|${jid}`);
}

function remove(id) {
  stores.delete(id);
  for (const k of sent.keys()) if (k.startsWith(`${id}|`)) sent.delete(k);
}

module.exports = { save, get, trackSent, getSent, clearSent, remove };
