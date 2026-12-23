  // FILE ui/new-game.js : the new-battle screen (a random map or a typed seed), the current map's seed shown in
  // the game, and the maps the player saved. Saved maps live in this browser's localStorage, on this device only.
  const SAVED_MAPS_KEY = 'empireOfTheInfantry.savedMaps';
  const MAX_SEED = 999999999;
  const MAX_SAVED_MAPS = 50;
  let introSeen = false;        // the quick start shows before the first battle after the page opens, not every time

  function randomSeed() { return Math.floor(Math.random() * 1e6) + 1; }
  // A seed is a whole number from 1 to 999,999,999; anything else is refused (null).
  function readSeed(text) {
    const trimmed = String(text == null ? '' : text).trim().replace(/[\s,]/g, '');
    if (!/^\d{1,9}$/.test(trimmed)) return null;
    const number = Number(trimmed);
    return number >= 1 && number <= MAX_SEED ? number : null;
  }
  const seedFromAddress = readSeed(new URLSearchParams(location.search).get('seed'));
  // ?front=eastern in the address (a shared map link) picks that front, since a seed makes a different map on each front.
  const frontFromAddress = Sim.frontFrom(new URLSearchParams(location.search).get('front'));
  if (frontFromAddress && frontFromAddress !== pickedNations.front) setPickedFront(frontFromAddress);

  function loadSavedMaps() {
    try {
      const list = JSON.parse(localStorage.getItem(SAVED_MAPS_KEY) || '[]');
      return Array.isArray(list) ? list.filter(entry => entry && readSeed(entry.seed) !== null).map(entry => ({ seed: Number(entry.seed), name: String(entry.name || ''), savedAt: Number(entry.savedAt) || 0, front: Sim.frontFrom(entry.front) })) : [];
    } catch (err) { return []; }
  }
  function storeSavedMaps(list) {
    try { localStorage.setItem(SAVED_MAPS_KEY, JSON.stringify(list.slice(0, MAX_SAVED_MAPS))); return true; } catch (err) { return false; }
  }
  // Saving a map that is already saved renames it and moves it to the top. A map is its seed on its front: the front
  // is kept with it (maps saved before fronts existed have none and open on the front picked).
  function saveMap(seed, name) {
    const list = loadSavedMaps().filter(entry => entry.seed !== seed);
    list.unshift({ seed, name: String(name || '').trim().slice(0, 40), savedAt: Date.now(), front: sim && sim.front || null });
    return storeSavedMaps(list);
  }
  function forgetMap(seed) { return storeSavedMaps(loadSavedMaps().filter(entry => entry.seed !== seed)); }
  function savedMap(seed) { return loadSavedMaps().find(entry => entry.seed === seed) || null; }
  function mapName(seed) { const saved = savedMap(seed); return saved && saved.name ? saved.name : ''; }
  function mapLink(seed) { const url = new URL(location.href); url.searchParams.set('seed', seed); if (sim && sim.front) url.searchParams.set('front', sim.front); else url.searchParams.delete('front'); url.hash = ''; return url.href; }

  // Everywhere the current map's seed is shown: the map's version tag, the More menu, the quick start and the end card.
  function refreshMapSeed() {
    const name = mapName(mapSeed), saved = !!savedMap(mapSeed);
    document.querySelectorAll('.mapSeedText').forEach(el => { el.textContent = 'map ' + mapSeed + (name ? ' "' + name + '"' : ''); });
    if ($('seedBtn')) { $('seedBtn').textContent = 'Map ' + mapSeed + (saved ? ' · saved' : ' · Save'); }
    if ($('ngSeed')) $('ngSeed').textContent = mapSeed;
    if ($('ngName')) $('ngName').textContent = name ? '"' + name + '"' : '';
    if ($('ngSave')) $('ngSave').textContent = saved ? 'Rename' : 'Save';
    if ($('ngSaveName') && document.activeElement !== $('ngSaveName')) $('ngSaveName').value = name;
    if ($('endSave')) $('endSave').textContent = saved ? 'Map saved' : 'Save this map';
    refreshSavedList();
  }

  function refreshSavedList() {
    const el = $('ngSaved'); if (!el) return;
    const list = loadSavedMaps();
    $('ngSavedNone').hidden = list.length > 0;
    el.innerHTML = list.map(entry => '<li data-seed="' + entry.seed + '"' + (entry.seed === mapSeed ? ' class="on"' : '') + '>' +
      '<button type="button" class="pick" data-tip="Show this map behind the card. Fight on this map starts it.">' +
      '<b>' + escapeText(entry.name || 'Map ' + entry.seed) + '</b><span>seed ' + entry.seed + (entry.front ? ' · ' + frontName(entry.front) : '') + '</span></button>' +
      '<button type="button" class="forget" aria-label="Delete saved map ' + entry.seed + '" data-tip="Delete this saved map. The map itself is not lost: its seed still makes it.">✕</button></li>').join('');
  }

  // Shows a map behind the card. Making a map takes a moment, so the card says so first.
  function showMap(seed) {
    if (seed === mapSeed && sim) { refreshMapSeed(); return; }
    $('ngError').textContent = '';
    newGame(seed); setPaused(true);
  }

  function openNewGame(seed) {
    setPaused(true);
    toggleStats(false); toggleKeys(false); toggleStore(false);
    $('end').hidden = true; $('intro').hidden = true; $('saveMap').hidden = true;
    $('newgame').hidden = false;
    Analytics.capture('new battle screen opened');
    $('ngInput').value = ''; $('ngError').textContent = '';
    if (leaveWatching()) newGame(mapSeed);     // the map behind the card is one to fight on, not a computer battle
    if (seed) showMap(seed); else refreshMapSeed();
    refreshBanner();
  }

  // Fight on the map behind the card. The first battle after the page opens shows the quick start first,
  // unless the player went straight in with Space.
  function playShownMap(skipIntro) {
    $('newgame').hidden = true;
    try { history.replaceState(null, '', mapLink(mapSeed)); } catch (err) { /* a page opened from a file may refuse; the seed still shows in the game */ }
    if (!introSeen && !skipIntro) { introSeen = true; $('intro').hidden = false; $('start').textContent = 'Begin'; refreshBanner(); return; }
    introSeen = true; started = true; $('intro').hidden = true; setPaused(true); canvas.focus();
  }

  function useTypedSeed() {
    const seed = readSeed($('ngInput').value);
    if (seed === null) { $('ngError').textContent = 'A seed is a whole number from 1 to 999,999,999.'; Analytics.capture('seed refused'); return; }
    seedSource = 'typed'; Analytics.capture('seed typed', { seed });
    showMap(seed); $('ngInput').blur();
  }

  function saveShownMap(name, quiet) {
    if (!saveMap(mapSeed, name)) { toast('This browser would not save the map (private browsing or storage switched off). Note the seed: ' + mapSeed + '.', 'red'); return false; }
    refreshMapSeed();
    Analytics.capture('map saved', { seed: mapSeed, named: !!String(name || '').trim() });
    if (!quiet) toast('Saved map ' + mapSeed + (name ? ' as "' + name.trim() + '"' : '') + '. Pick it on the new-battle screen.', 'blue');
    return true;
  }

  // The in-game save card, opened from the More menu or the end card.
  function openSaveCard() {
    const el = $('saveMap');
    $('smSeed').textContent = mapSeed;
    $('smName').value = mapName(mapSeed);
    $('smLink').value = mapLink(mapSeed);
    $('smForget').hidden = !savedMap(mapSeed);
    el.hidden = false;
    if (!matchMedia('(pointer: coarse)').matches) $('smName').focus();
  }
  function closeSaveCard() { $('saveMap').hidden = true; canvas.focus(); }

  $('ngPlay').addEventListener('click', () => playShownMap(false));
  $('ngRandom').addEventListener('click', () => { seedSource = 'random'; Analytics.capture('random map rolled'); showMap(randomSeed()); });
  $('ngForm').addEventListener('submit', e => { e.preventDefault(); useTypedSeed(); });
  $('ngSaveForm').addEventListener('submit', e => { e.preventDefault(); saveShownMap($('ngSaveName').value); $('ngSaveName').blur(); });
  $('ngSaved').addEventListener('click', e => {
    const row = e.target.closest('li[data-seed]'); if (!row) return;
    const seed = Number(row.dataset.seed);
    if (e.target.closest('.forget')) { const name = mapName(seed); forgetMap(seed); refreshMapSeed(); toast('Deleted saved map ' + (name ? '"' + name + '" ' : '') + '(seed ' + seed + ').', 'blue'); return; }
    if (e.target.closest('.pick')) {
      seedSource = 'saved'; Analytics.capture('saved map picked', { seed });
      const saved = savedMap(seed);
      if (saved && saved.front && saved.front !== pickedNations.front) { setPickedFront(saved.front); $('ngError').textContent = ''; newGame(seed); setPaused(true); }
      else showMap(seed);
    }
  });
  $('seedBtn').addEventListener('click', () => { setPaused(true); openSaveCard(); });
  $('smForm').addEventListener('submit', e => { e.preventDefault(); if (saveShownMap($('smName').value)) closeSaveCard(); });
  $('smForget').addEventListener('click', () => { forgetMap(mapSeed); refreshMapSeed(); toast('Deleted saved map ' + mapSeed + '.', 'blue'); closeSaveCard(); });
  $('smCancel').addEventListener('click', closeSaveCard);
  $('smCopy').addEventListener('click', () => {
    const link = mapLink(mapSeed);
    const copied = () => { toast('Link to map ' + mapSeed + ' copied.', 'blue'); Analytics.capture('map link copied', { seed: mapSeed }); };
    const fallback = () => { $('smLink').select(); try { if (document.execCommand('copy')) { copied(); return; } } catch (err) { /* fall through */ } toast('Copy the link from the box.', 'blue'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(copied, fallback); else fallback();
  });
  $('endSave').addEventListener('click', () => { if (!savedMap(mapSeed)) saveShownMap(''); else openSaveCard(); });
  $('endSame').addEventListener('click', () => { $('end').hidden = true; seedSource = 'same map again'; newGame(mapSeed); started = true; setPaused(!watchComputers); canvas.focus(); });
  $('saveMap').addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closeSaveCard(); } });
