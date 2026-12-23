  // FILE ui/main-loop.js : the frame loop, the end screen, and start-up.
  /* ---------- main loop ---------- */
  const DT = 1 / 30;
  let lastFrameTime = performance.now(), pendingTime = 0, hudClock = 0;
  function frame(now) {
    const elapsed = Math.min(0.1, (now - lastFrameTime) / 1000); lastFrameTime = now;
    const panStep = 700 * elapsed / cam.scale * 0.5;
    if (heldKeys.has('arrowleft') || heldKeys.has('a')) cam.x -= panStep;
    if (heldKeys.has('arrowright') || heldKeys.has('d')) cam.x += panStep;
    if (heldKeys.has('arrowup') || heldKeys.has('w')) cam.y -= panStep;
    if (heldKeys.has('arrowdown') || heldKeys.has('s')) cam.y += panStep;
    if (heldKeys.size) clampCam();

    // A network game: the server runs the battle and its views come in through Net.on.view (ui/lobby.js).
    if (networkGame) easeFrame(now);     // the server runs it; the men ease between its views (ui/smooth.js)
    else if (!paused && battle.winner === null) {
      pendingTime += elapsed * SPEEDS[speedIndex];
      let steps = 0;
      // Only here, and in sendOrder, is the real battle touched: the computer's turn, then a tick of the rules.
      while (pendingTime >= DT && steps < 16) { AI.update(ai, DT); if (watchAi) AI.update(watchAi, DT); Sim.step(battle, DT); pendingTime -= DT; steps++; }
      if (steps === 16) pendingTime = 0;
      refreshShown();
      if (steps) { runQueues(); analyticsTick(); }
      if (sim.winner !== null) endGame();
    } else refreshShown();
    while (eventCursor < sim.events.length) logEvent(sim.events[eventCursor++]);   // also while paused: orders given then report at once
    draw(now);
    updateSound();       // after draw: it hears only the units the fog lets you see (ui/sound.js)
    hudClock += elapsed;
    if (hudClock > 0.2) { hudClock = 0; refreshBar(); refreshPanel(); renderToasts(); refreshRoster(); refreshPlanBar(); refreshPlanPanel(); showReports(); if (!paused && sim.winner === null) checkAlerts(); }
    requestAnimationFrame(frame);
  }

  function endGame() {
    // Single player: the page sends the result and has the heat. A network battle's come from the server (ui/lobby.js).
    const heat = networkGame ? networkHeat : analyticsMatchEnded();
    const won = sim.winner === mySide;
    $('endTitle').textContent = won ? nationAdjective(nationOf(mySide)) + ' victory' : sim.winner === enemySide() ? 'Defeat: ' + nationAdjective(nationOf(enemySide())) + ' victory' : 'Mutual ruin';
    showEndFlag(sim.winner);
    const seconds = Math.floor(sim.time);
    // In co-op the army is the side's, not this commander's alone (playtest of 0.11.1).
    const we = sharedSide() ? 'Our side has ' : 'You have ', ours = sharedSide() ? 'Our armies are' : 'Your army is';
    $('endBody').textContent = (won ? 'The enemy army is destroyed. ' + we + men(Sim.strength(sim, mySide)) + ' troops left standing'
      : sim.winner !== enemySide() ? 'Both armies are destroyed. Nobody is left standing'
      : ours + ' destroyed. The enemy has ' + men(Sim.strength(sim, enemySide())) + ' troops left standing') +
      ' after ' + Math.floor(seconds / 60) + ' min ' + (seconds % 60) + ' s.';
    if (watching && !networkGame) {       // computer vs computer: nobody here won or lost
      const winner = sim.winner === 0 || sim.winner === 1 ? sim.winner : null;
      $('endTitle').textContent = winner !== null ? nationName(nationOf(winner)) + ' wins (the ' + sideWord(winner) + ')' : 'Mutual ruin';
      $('endBody').textContent = (winner !== null ? 'The ' + sideWord(1 - winner) + '\'s army is destroyed. The ' + sideWord(winner) + ' has ' + men(Sim.strength(battle, winner)) + ' troops left standing'
        : 'Both armies are destroyed. Nobody is left standing') + ' after ' + Math.floor(seconds / 60) + ' min ' + (seconds % 60) + ' s.';
      $('endSame').textContent = 'Watch again'; refreshPrompt();
    } else $('endSame').textContent = 'Same map again';
    $('endStats').innerHTML = statsHtml(true); $('stats').hidden = true;
    $('endSame').hidden = networkGame;       // a network battle cannot be fought again from here
    $('end').hidden = false; refreshBar(); refreshBanner();
    showEndHeat(heat);
  }

  new ResizeObserver(() => { resize(); if (sim) draw(performance.now()); }).observe(canvas);   // redraw at once: resizing wipes the canvas
  seedSource = seedFromAddress ? 'link' : 'random';
  resize(); newGame(seedFromAddress || randomSeed()); openNewGame();
  Analytics.capture('game opened', { from_invite: !!Net.roomFromAddress(), seed_in_address: !!seedFromAddress, east_side: mySide === 1 });
  Analytics.refreshNotice(); Analytics.sendOnLeaving();
  startFromAddress();     // an invite link (?room=CODE), or a reload in the middle of a network battle (ui/lobby.js)
  requestAnimationFrame(frame);
  // For tests: `sim` and `battle` are the real battle (as before), `shown` the fogged view the page draws from.
  window.__game = { cam, AI, get sim() { return battle; }, get battle() { return battle; }, get shown() { return sim; }, get networkGame() { return networkGame; }, get mySide() { return mySide; }, get paused() { return paused; }, Net, get viewMemory() { return viewMemory; }, get ai() { return ai; }, refreshShown, centreOn, refreshAll: () => { refreshShown(); refreshBar(); refreshPanel(); refreshRoster(); refreshPlanBar(); refreshPlanPanel(); showReports(); }, get draft() { return draft; }, get armed() { return armed; }, planStart, planPickTarget, planConfirm, start, openNewGame, playShownMap, get mapSeed() { return mapSeed; }, Sim, toScreen, select: id => { selected.add(id); refreshPanel(); }, queue, groups, markers, ghosts };
})();
