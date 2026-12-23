  // FILE ui/watch.js : computer vs computer. The computer plays both sides of a battle on this page and the player
  // only watches. Each side's computer still plays under its own fog and gives its orders through Sim.command, exactly
  // as against a player (ai = the side not watched, watchAi = the side watched). The spectator picks what the screen
  // shows: the whole map with the fog lifted, or one side's view through its fog (the side's forces, points and log).
  // Pause and speed work as in single player; nothing can be ordered or bought.

  // Start watching the map behind the new-battle card, with the nations picked there.
  function watchComputersBattle() {
    watchNations = null; mySeat = mySide = pickedSide();
    const nations = [nationOf(0), nationOf(1)];
    watchComputers = true; watchWholeMap = true; watchNations = nations;
    Analytics.capture('computer battle opened', { seed: mapSeed, seed_source: seedSource });
    $('newgame').hidden = true;
    try { history.replaceState(null, '', mapLink(mapSeed)); } catch (err) { /* a page opened from a file may refuse */ }
    newGame(mapSeed);
    introSeen = true; started = true; $('intro').hidden = true; setPaused(false); canvas.focus();
    toast('The computer plays both sides. Pick what to show at the top: the whole map, or either side\'s view through its fog.', 'blue');
  }

  // Back to an ordinary battle (the new-battle card was opened): true if this page was watching the computers.
  function leaveWatching() {
    if (!watchComputers) return false;
    watchComputers = false; watchAi = null; watchNations = null; watching = false;
    mySeat = mySide = pickedSide();
    return true;
  }

  // Show the battle as `side` sees it, or (wholeMap) with the fog lifted. The battle goes on untouched: only the page's
  // copy of it is made afresh, since a view is laid over the copy bit by bit for one side.
  function watchView(side, wholeMap) {
    if (!watchComputers || !battle) return;
    if (side === mySide && wholeMap === watchWholeMap) return;
    mySide = mySeat = side; watchWholeMap = wholeMap;
    sim = Sim.create(mapSeed, battleSetup()); viewMemory = { seeAll: wholeMap }; viewAt = -1;
    refreshShown(true);
    eventCursor = sim.events.length; reportsSeen = sim.reports.length;     // what happened before is in the log already
    selected.clear(); inspected = null; if (armed) arm(null);
    vision = null; visionAt = -1; spottedIds.clear(); ruinsSeen.clear(); townPaths.clear(); trackSeen.clear();
    ghosts.clear(); spottedBefore = new Map(); alerts.clear(); rosterEls.clear();
    if ($('roster')) { $('roster').innerHTML = ''; delete $('roster').dataset.order; }
    buildTerrain();
    refreshPanel(); refreshBar(); refreshNations(); refreshRoster(); refreshWatchPrompt();
  }

  // The card at the top of the map: what is shown, and the choices.
  function refreshWatchPrompt() {
    const el = $('netPrompt'); if (!el || networkGame) return;
    if (!watchComputers || !$('end').hidden) { hidePrompt(); return; }
    const choice = (what, label, on, tip) => '<button type="button" data-np="' + what + '" aria-pressed="' + on + '" data-tip="' + tip + '">' + label + '</button>';
    const html = '<span><b>Computer vs computer</b> · show</span>' +
      choice('all', 'Whole map', watchWholeMap, 'Lift the fog: every unit of both sides. The forces list and points are the ' + sideWord(mySide) + '\'s.') +
      choice('west', 'West\'s view', !watchWholeMap && mySide === 0, 'See only what the west (' + escapeText(nationName(nationOf(0))) + ') sees, through its fog, with its forces, points and log.') +
      choice('east', 'East\'s view', !watchWholeMap && mySide === 1, 'See only what the east (' + escapeText(nationName(nationOf(1))) + ') sees, through its fog, with its forces, points and log.');
    if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
    el.className = 'watch'; el.hidden = false;
  }
  function watchChoice(what) {
    if (what === 'all') watchView(mySide, true);
    else if (what === 'west') watchView(0, false);
    else if (what === 'east') watchView(1, false);
    Analytics.capture('computer battle view', { view: what });
  }

  $('ngWatch').addEventListener('click', watchComputersBattle);
