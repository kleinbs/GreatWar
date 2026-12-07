  // FILE ui/main-loop.js : the frame loop, the end screen, and start-up.
  /* ---------- main loop ---------- */
  const DT = 1 / 30;
  let last = performance.now(), acc = 0, hudClock = 0;
  function frame(now) {
    const real = Math.min(0.1, (now - last) / 1000); last = now;
    const pan = 700 * real / cam.scale * 0.5;
    if (keys.has('arrowleft') || keys.has('a')) cam.x -= pan;
    if (keys.has('arrowright') || keys.has('d')) cam.x += pan;
    if (keys.has('arrowup') || keys.has('w')) cam.y -= pan;
    if (keys.has('arrowdown') || keys.has('s')) cam.y += pan;
    if (keys.size) clampCam();

    if (!paused && sim.winner === null) {
      acc += real * SPEEDS[speedIdx];
      let steps = 0;
      while (acc >= DT && steps < 16) { AI.update(ai, DT); Sim.step(sim, DT); runQueues(); acc -= DT; steps++; }
      if (steps === 16) acc = 0;
      if (sim.winner !== null) endGame();
    }
    while (eventCursor < sim.events.length) logEvent(sim.events[eventCursor++]);   // also while paused: orders given then report at once
    draw(now);
    hudClock += real;
    if (hudClock > 0.2) { hudClock = 0; refreshBar(); refreshPanel(); renderToasts(); refreshRoster(); refreshPlanBar(); refreshPlanPanel(); showReports(); if (!paused && sim.winner === null) checkAlerts(); }
    requestAnimationFrame(frame);
  }

  function endGame() {
    const won = sim.winner === 0;
    $('endTitle').textContent = won ? 'Victory' : sim.winner === 1 ? 'Defeat' : 'Mutual ruin';
    const t = Math.floor(sim.time);
    $('endBody').textContent = (won ? 'The enemy army is destroyed. You have ' + men(Sim.strength(sim, 0)) + ' troops left standing'
      : sim.winner !== 1 ? 'Both armies are destroyed. Nobody is left standing'
      : 'Your army is destroyed. The enemy has ' + men(Sim.strength(sim, 1)) + ' troops left standing') +
      ' after ' + Math.floor(t / 60) + ' min ' + (t % 60) + ' s.';
    $('end').hidden = false; refreshBar(); refreshBanner();
  }

  new ResizeObserver(() => { resize(); if (sim) draw(performance.now()); }).observe(canvas);   // redraw at once: resizing wipes the canvas
  resize(); newGame();
  requestAnimationFrame(frame);
  window.__game = { cam, get sim() { return sim; }, get ai() { return ai; }, centreOn, refreshAll: () => { refreshBar(); refreshPanel(); refreshRoster(); refreshPlanBar(); refreshPlanPanel(); showReports(); }, get draft() { return draft; }, get armed() { return armed; }, planStart, planPickTarget, planConfirm, start, Sim, toScreen, select: id => { selected.add(id); refreshPanel(); }, queue, groups, markers, ghosts };
})();
