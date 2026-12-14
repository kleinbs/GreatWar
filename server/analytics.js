// Play statistics sent to PostHog from the server, the trusted source for network battles: rooms made, matches
// started and ended (with the result and the battle's totals, src/sim/metrics.js), and the server's health (drops,
// rejoins, computer takeovers, pauses, lag, how many matches run at once).
//
// Sends nothing unless POSTHOG_KEY is set (fly.toml sets it for the deployed server; tests and local runs have none).
// POSTHOG_HOST is https://us.i.posthog.com (US cloud) or https://eu.i.posthog.com (EU cloud).
//
// Players are anonymous: each page sends a random ID made in its browser (hello's analyticsId), never a name. A page
// whose player turned statistics off sends no ID, and then nothing is sent about that player. No IP address is sent.
// It must never break or slow a battle: events wait in a queue and go in one request every few seconds, every call is
// wrapped, and a failed request is retried a few times, then dropped.
const crypto = require('crypto');

const KEY = process.env.POSTHOG_KEY || '';
const HOST = (process.env.POSTHOG_HOST || 'https://us.i.posthog.com').replace(/\/$/, '');
const SEND_EVERY_MS = 10 * 1000, MAX_WAITING = 2000, MAX_TRIES = 3;
const enabled = () => !!KEY && typeof fetch === 'function';

let queue = [], timer = null, sending = null;
let commonProperties = {};
// Set once at start-up: the server's version, sent with every event.
function setCommon(properties) { commonProperties = Object.assign({}, properties); }

// An anonymous ID as the page sent it: a UUID-like string, or null.
function cleanId(value) { return typeof value === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(value) ? value : null; }

// An event about one player (distinctId: their browser's ID), or about the server or a match (distinctId null: sent
// without a person, so it does not make a "server" user).
function capture(event, distinctId, properties) {
  try {
    if (!enabled()) return;
    const props = Object.assign({ $lib: 'empire-server' }, commonProperties, properties || {});
    if (distinctId) props.distinct_id = distinctId;
    else { props.distinct_id = 'server'; props.$process_person_profile = false; }
    queue.push({ uuid: crypto.randomUUID(), event, timestamp: new Date().toISOString(), properties: props, tries: 0 });
    if (queue.length > MAX_WAITING) queue.splice(0, queue.length - MAX_WAITING);
    if (!timer) { timer = setTimeout(flush, SEND_EVERY_MS); if (timer.unref) timer.unref(); }
  } catch (problem) { /* analytics never breaks the server */ }
}

// Sends what is waiting. Resolves when done (it never rejects).
function flush() {
  clearTimeout(timer); timer = null;
  if (sending) return sending;
  if (!enabled() || !queue.length) return Promise.resolve();
  const batch = queue; queue = [];
  const body = JSON.stringify({ api_key: KEY, batch: batch.map(({ uuid, event, timestamp, properties }) => ({ uuid, event, timestamp, properties })) });
  sending = fetch(HOST + '/batch/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(8000) })
    .then(response => { if (!response.ok) throw new Error('PostHog answered ' + response.status); })
    .catch(problem => {
      const again = batch.filter(item => ++item.tries < MAX_TRIES);
      queue = again.concat(queue).slice(-MAX_WAITING);
      console.error('analytics: could not send ' + batch.length + ' events (' + (problem && problem.message) + ')' + (again.length ? ', will try again' : ', dropped'));
      if (queue.length && !timer) { timer = setTimeout(flush, SEND_EVERY_MS); if (timer.unref) timer.unref(); }
    })
    .finally(() => { sending = null; });
  return sending;
}

module.exports = { capture, flush, setCommon, cleanId, enabled };
