// The wire format: reading and checking what a client sends, and the rate limits on it. Every message is one JSON
// object with a `type`; server/PROTOCOL.md lists them all. Nothing here touches a room or a battle: a message that
// fails these checks never reaches one.
const settings = require('./settings');

// Message types a client may send, and the fields each must carry.
const CLIENT_MESSAGES = new Set(['hello', 'create', 'join', 'rejoin', 'settings', 'seat', 'addSeat', 'removeSeat', 'sit', 'watch', 'ready', 'order', 'pause', 'speed', 'speedAnswer', 'claimWin', 'leave', 'ping']);

// Turns raw bytes into a message object, or returns { error } saying what was wrong with it.
function parseMessage(raw) {
  if (raw.length > settings.maxMessageBytes) return { error: 'Message too large' };
  let message;
  try { message = JSON.parse(raw.toString('utf8')); } catch (problem) { return { error: 'Not JSON' }; }
  if (!message || typeof message !== 'object' || Array.isArray(message)) return { error: 'A message must be an object' };
  if (!CLIENT_MESSAGES.has(message.type)) return { error: 'Unknown message type' };
  return { message };
}

// A display name: printable, trimmed, short. Empty becomes the fallback.
function cleanName(text, fallback) {
  if (typeof text !== 'string') return fallback;
  const name = text.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, settings.maxNameLength);
  return name || fallback;
}

// Order fields are plain data: finite numbers, short strings, booleans, null, and small arrays and objects of
// those (shapeTo's points, planOffensive's spec). Anything else, too deep or too big, is refused before the
// sim ever sees it. Coordinates stay within a generous box round the map.
const ORDER_LIMITS = { depth: 4, arrayItems: 200, objectKeys: 24, stringLength: 64, magnitude: 1e6 };
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function plainData(value, depth) {
  if (value === null || typeof value === 'boolean') return true;
  if (typeof value === 'number') return isFinite(value) && Math.abs(value) <= ORDER_LIMITS.magnitude;
  if (typeof value === 'string') return value.length <= ORDER_LIMITS.stringLength;
  if (depth >= ORDER_LIMITS.depth || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.length <= ORDER_LIMITS.arrayItems && value.every(item => plainData(item, depth + 1));
  const keys = Object.keys(value);
  return keys.length <= ORDER_LIMITS.objectKeys && keys.every(key => !FORBIDDEN_KEYS.has(key) && key.length <= 32 && plainData(value[key], depth + 1));
}
const isId = value => Number.isInteger(value) && value >= 0 && value < 1e9;

// A string that names something every object has (constructor, toString, ...) would find it in the sim's
// lookup tables (COSTS[item], BARRAGES[name]) as if it were a real entry.
const OBJECT_NAMES = new Set(Object.getOwnPropertyNames(Object.prototype));
const anyObjectName = value => typeof value === 'string' ? OBJECT_NAMES.has(value)
  : value && typeof value === 'object' ? Object.values(value).some(anyObjectName) : false;

// Checks an order's shape against the game's own lists (Sim.ORDER_TYPES, Sim.COSTS, Sim.BARRAGES). Returns null
// when it may go to Sim.command, else the reason it may not. Whether the seat may give it is Sim.command's to decide.
function orderProblem(order, Sim) {
  if (!order || typeof order !== 'object' || Array.isArray(order)) return 'An order must be an object';
  if (typeof order.type !== 'string' || !Sim.ORDER_TYPES.includes(order.type)) return 'Unknown order';
  if (order.unit !== undefined && order.unit !== null && !isId(order.unit)) return 'A unit is named by its id (a number)';
  if (!plainData(order, 0) || anyObjectName(order)) return 'Order fields must be short plain data';
  // The sim trusts these names (the page only offers real ones): buy with an unknown item would spend NaN points.
  if (order.type === 'buy' && !Object.prototype.hasOwnProperty.call(Sim.COSTS, order.item)) return 'Nothing by that name is for sale';
  if (order.type === 'planOffensive' && order.spec && order.spec.barrage !== undefined && !Object.prototype.hasOwnProperty.call(Sim.BARRAGES, order.spec.barrage)) return 'No such barrage';
  return null;
}

// A token bucket: `burst` at once, refilled at `perSecond`. take() says whether there is one to spend.
function rateLimiter(burst, perSecond) {
  let tokens = burst, last = Date.now();
  return {
    take() {
      const now = Date.now();
      tokens = Math.min(burst, tokens + (now - last) / 1000 * perSecond); last = now;
      if (tokens < 1) return false;
      tokens -= 1; return true;
    },
  };
}

// What every message to a client looks like when sent: one JSON object.
const encode = message => JSON.stringify(message);

module.exports = { parseMessage, cleanName, orderProblem, isId, rateLimiter, encode, CLIENT_MESSAGES };
