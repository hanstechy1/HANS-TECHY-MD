const logs = new Map();

function add(id, text) {
  const arr = logs.get(id) || [];
  arr.push(`[${new Date().toISOString().slice(11, 19)}] ${text}`);
  if (arr.length > 30) arr.shift();
  logs.set(id, arr);
}

const get = (id) => logs.get(id) || [];
const clear = (id) => logs.delete(id);

module.exports = { add, get, clear };
