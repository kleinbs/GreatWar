  // FILE ui/analytics.js : anonymous play statistics sent to PostHog, so the owner can see how the game is played
  // (match length, maps, win rates, where players drop off, errors). Settings come from src/analytics.json, stamped
  // into the page by build.sh as window.ANALYTICS_CONFIG.
  //
  // What is sent: a random ID made in this browser (no name, no account, no address), what happened (event names
  // below) and the browser, system, screen size and language. PostHog works out the country from the connection and
  // is set to throw the IP address away. Nothing is sent when the key is empty, when the page is not the published
  // one (a local copy, a test, a headless harness), when the browser is driven by automation, or after the player
  // turns it off (the line on the new-battle card). In a network battle the server sends the result, not the page.
  //
  // It must never break or slow the game: every call is wrapped, events wait in a small queue and go in one request
  // every few seconds, and events that could not be sent (offline) are kept in localStorage and sent next time.
  const Analytics = (() => {
    const config = window.ANALYTICS_CONFIG || {};
    const ID_KEY = 'empireOfTheInfantry.analyticsId';
    const OFF_KEY = 'empireOfTheInfantry.analyticsOff';
    const WAITING_KEY = 'empireOfTheInfantry.analyticsWaiting';
    const SEND_EVERY_MS = 8000, MAX_WAITING = 200, MAX_ERRORS_A_PAGE = 5;
    const address = new URLSearchParams(location.search);
    const forced = address.get('analytics') === '1';
    const publishedPage = (config.pages || []).includes(location.hostname);
    const readStore = key => { try { return localStorage.getItem(key); } catch (err) { return null; } };
    const writeStore = (key, value) => { try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch (err) { /* private browsing: kept for this page only */ } };
    const newId = () => {
      try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (err) { /* older browser */ }
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => { const r = Math.random() * 16 | 0; return (ch === 'x' ? r : (r & 3) | 8).toString(16); });
    };
    let turnedOff = readStore(OFF_KEY) === '1';
    // Could this page send at all (a key, the published page, not a robot)? The player can still turn it off.
    const possible = !!config.key && !!config.host && (publishedPage || forced) && (forced || !navigator.webdriver);
    const on = () => possible && !turnedOff;

    let distinctId = readStore(ID_KEY);
    if (!distinctId) { distinctId = newId(); writeStore(ID_KEY, distinctId); }
    const sessionId = newId();
    let queue = [], timer = null, errorsSent = 0;

    // The browser, system and device, worked out from the user agent: PostHog's own names, so its charts know them.
    function deviceProperties() {
      const agent = navigator.userAgent || '';
      const pick = (list, fallback) => { for (const [name, pattern] of list) { const found = agent.match(pattern); if (found) return [name, found[1] || '']; } return [fallback, '']; };
      const [browser, browserVersion] = pick([['Edge', /Edg(?:e|A|iOS)?\/([\d.]+)/], ['Opera', /OPR\/([\d.]+)/], ['Samsung Internet', /SamsungBrowser\/([\d.]+)/],
        ['Firefox', /(?:Firefox|FxiOS)\/([\d.]+)/], ['Chrome', /(?:Chrome|CriOS)\/([\d.]+)/], ['Safari', /Version\/([\d.]+).*Safari/]], 'Other');
      const [os] = pick([['iOS', /(iPhone|iPad|iPod)/], ['Android', /(Android)/], ['Windows', /(Windows)/], ['Mac OS X', /(Mac OS X|Macintosh)/], ['Chrome OS', /(CrOS)/], ['Linux', /(Linux)/]], 'Other');
      const touch = (navigator.maxTouchPoints || 0) > 0;
      // An iPad says it is a Mac; it is the only "Mac" with a touch screen.
      const tablet = /iPad|Tablet/.test(agent) || (os === 'Mac OS X' && touch) || (os === 'Android' && !/Mobile/.test(agent));
      const phone = !tablet && /Mobi|iPhone|Android/.test(agent);
      return {
        $browser: browser, $browser_version: parseFloat(browserVersion) || null, $os: tablet && os === 'Mac OS X' ? 'iOS' : os,
        $device_type: phone ? 'Mobile' : tablet ? 'Tablet' : 'Desktop',
        $screen_width: screen.width, $screen_height: screen.height, $viewport_width: innerWidth, $viewport_height: innerHeight,
        $browser_language: navigator.language || '', touch,
      };
    }
    // Where the page is, without its query (it can hold a room code or a seed): those go in events where they matter.
    function pageProperties() {
      let referrer = '';
      try { referrer = document.referrer ? new URL(document.referrer).hostname : ''; } catch (err) { /* no referrer */ }
      return { $current_url: location.origin + location.pathname, $host: location.hostname, $pathname: location.pathname, $referring_domain: referrer || '$direct' };
    }

    // An event to send. properties: plain values only (numbers, short text, true/false).
    function capture(event, properties) {
      try {
        if (!on()) return;
        queue.push({ uuid: newId(), event, timestamp: new Date().toISOString(), properties: Object.assign({
          distinct_id: distinctId, $session_id: sessionId, $lib: 'empire-web', game_version: window.GAME_VERSION || '', game_build: window.GAME_BUILD || '',
        }, deviceProperties(), pageProperties(), properties || {}) });
        if (queue.length > MAX_WAITING) queue = queue.slice(-MAX_WAITING);
        if (!timer) timer = setTimeout(() => send(false), SEND_EVERY_MS);
      } catch (err) { /* analytics never breaks the game */ }
    }

    // Sends what is waiting. leaving: the page is closing, so the request must outlive it (keepalive). Whatever has
    // not been sent for sure stays in localStorage until a later send goes through (PostHog keeps one copy an id).
    function send(leaving) {
      clearTimeout(timer); timer = null;
      try {
        if (!on()) { queue = []; return; }
        const stored = waitingEvents(), batch = stored.concat(queue.filter(item => !stored.some(other => other.uuid === item.uuid))).slice(-MAX_WAITING);
        queue = [];
        if (!batch.length) return;
        writeStore(WAITING_KEY, JSON.stringify(batch));
        if (!navigator.onLine && !leaving) return;              // offline: they wait for the next event or visit
        const sent = batch.map(item => item.uuid);
        fetch(config.host.replace(/\/$/, '') + '/batch/', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: !!leaving,
          body: JSON.stringify({ api_key: config.key, batch }),
        }).then(response => { if (response.ok) forgetSent(sent); }, () => { /* offline or blocked: they wait */ });
      } catch (err) { /* analytics never breaks the game */ }
    }
    function waitingEvents() {
      try { const list = JSON.parse(readStore(WAITING_KEY) || '[]'); return Array.isArray(list) ? list : []; } catch (err) { return []; }
    }
    function forgetSent(uuids) {
      const left = waitingEvents().filter(item => !uuids.includes(item.uuid));
      writeStore(WAITING_KEY, left.length ? JSON.stringify(left) : null);
    }

    // The player turns the statistics off (or on again). Off also stops the game server tying a battle to this
    // browser: the page then sends it no ID.
    function setOff(off) {
      if (off && on()) { capture('analytics turned off'); send(true); }
      turnedOff = !!off; writeStore(OFF_KEY, off ? '1' : null);
      if (off) writeStore(WAITING_KEY, null);
      refreshNotice();
      if (!off) capture('analytics turned on');
    }
    // The one-line notice on the new-battle card, shown only where something could be sent.
    function refreshNotice() {
      const el = document.getElementById('ngPrivacy'); if (!el) return;
      el.hidden = !possible;
      const text = document.getElementById('ngPrivacyText'), button = document.getElementById('ngPrivacyToggle');
      if (text) text.textContent = turnedOff ? 'Anonymous play statistics are off in this browser.' : 'The game sends anonymous play statistics (no names, no IP addresses) to help improve it.';
      if (button) button.textContent = turnedOff ? 'Turn on' : 'Turn off';
    }

    // Errors and crashes: the message and where, a few a page at most.
    function reportError(message, where, stack) {
      if (errorsSent >= MAX_ERRORS_A_PAGE) return;
      errorsSent++;
      capture('game error', { message: String(message || '').slice(0, 300), where: String(where || '').slice(0, 120), stack: String(stack || '').slice(0, 1200) });
      send(false);
    }
    try {
      window.addEventListener('error', e => reportError(e.message, (e.filename ? e.filename.split('/').pop() : '') + ':' + e.lineno + ':' + e.colno, e.error && e.error.stack));
      window.addEventListener('unhandledrejection', e => reportError(e.reason && e.reason.message || e.reason, 'promise', e.reason && e.reason.stack));
      window.addEventListener('online', () => send(false));
    } catch (err) { /* no window events: nothing to listen to */ }
    // Sends what is waiting when the page is hidden or closed. Called once at start-up, after every other module has
    // added its own pagehide listener (they capture last events first, then this sends them).
    function sendOnLeaving() {
      try {
        window.addEventListener('pagehide', () => send(true));
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') send(true); });
      } catch (err) { /* no window events */ }
    }

    // The ID the game server ties a network battle's events to: null when the player turned statistics off, so the
    // server sends nothing about them.
    const playerId = () => on() ? distinctId : null;
    return { capture, send, sendOnLeaving, setOff, refreshNotice, playerId, get on() { return on(); }, get possible() { return possible; } };
  })();

  /* a single-player match: tracked from its first tick (for the heat map on the end card, ui/heat-map.js, and for
     the statistics). A network battle's result and heat come from the server. */
  let playedMatch = null;          // { seed, seedSource, startedAt, tracker, trackedAt } from the first tick played
  let seedSource = 'random';       // how the map behind the new-battle card was picked: random, typed, saved, link, same map again
  function analyticsTick() {
    try {
      if (networkGame || !battle) return;
      if (!playedMatch) {
        playedMatch = { seed: mapSeed, seedSource, startedAt: Date.now(), tracker: Sim.metricsTracker(), trackedAt: 0 };
        Analytics.capture('match started', { mode: watching ? 'computer vs computer' : 'single player', seed: mapSeed, seed_source: seedSource, side: Sim.sideName(mySide) });
      }
      if (battle.time - playedMatch.trackedAt >= 1) { playedMatch.trackedAt = battle.time; Sim.trackMetrics(playedMatch.tracker, battle); }
    } catch (err) { /* statistics never break the game */ }
  }
  // reason: left out at the end ('wipe-out' or 'mutual ruin'); 'abandoned' when a new battle starts or the page closes
  // first. Returns the match's heat (for the end card), or null.
  function analyticsMatchEnded(reason) {
    const match = playedMatch; playedMatch = null;
    try {
      if (!match || !battle || networkGame) return null;
      Sim.trackMetrics(match.tracker, battle);
      const winner = battle.winner === 0 || battle.winner === 1 ? battle.winner : null;
      Analytics.capture('match ended', Object.assign({
        mode: watching ? 'computer vs computer' : 'single player', seed: match.seed, seed_source: match.seedSource, side: Sim.sideName(mySide),
        end_reason: reason || Sim.endReason(battle), winner: Sim.sideName(winner), result: reason === 'abandoned' ? 'abandoned' : watching ? 'watched' : winner === null ? 'draw' : winner === mySide ? 'won' : 'lost',
        real_minutes: Math.round((Date.now() - match.startedAt) / 6000) / 10,
      }, Sim.matchSummary(battle, match.tracker)));
      return match.tracker.heat;
    } catch (err) { return null; }
  }
  try { window.addEventListener('pagehide', () => { if (playedMatch && battle && battle.winner === null) analyticsMatchEnded('abandoned'); }); } catch (err) { /* no window events */ }
  // A new battle replaces the one on the page: an unfinished single-player battle that was played is abandoned.
  function analyticsNewGame() { if (playedMatch && battle && battle.winner === null) analyticsMatchEnded('abandoned'); else playedMatch = null; }
  $('ngPrivacyToggle').addEventListener('click', () => Analytics.setOff(Analytics.on));
