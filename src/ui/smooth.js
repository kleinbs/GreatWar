  // FILE ui/smooth.js : easing the men between a network game's views. The server sends a view about ten times a
  // second (fewer at faster speeds), each with where every unit and man stands then; drawn as they come, the men
  // would jump from one to the next. Instead each view's new places are reached gradually over about the time until
  // the next view comes, from wherever they were drawn. Only what is drawn moves: before the next view is laid over
  // the copy, everything goes back to exactly where the last view put it (its small moves count from there).
  /* ---------- smooth movement in network games ---------- */
  const EASED_LISTS = ['armies', 'guns', 'planes', 'trains', 'convoys'];
  const EASED_POINTS = ['dots', 'ranks', 'body'];
  const EASE_JUMP = 150;                     // a unit that moved further than this between two views jumps there (it came into sight)
  const EASE_SPAN_MIN = 40, EASE_SPAN_MAX = 400;   // milliseconds: the time a move is spread over stays within these
  const easing = { moves: [], start: 0, span: 100, lastView: 0, done: true };

  const pointsCopy = list => { const copy = new Float64Array(list.length * 2); for (let i = 0; i < list.length; i++) { copy[i * 2] = list[i].x; copy[i * 2 + 1] = list[i].y; } return copy; };
  // Where everything is drawn now (part way between two views), for the next view to ease on from.
  function easeCapture() {
    const shown = new Map();
    for (const name of EASED_LISTS) for (const unit of sim[name] || []) {
      if (!Number.isFinite(unit.x) || !Number.isFinite(unit.y)) continue;
      shown.set(unit, { x: unit.x, y: unit.y, points: name === 'armies' ? EASED_POINTS.map(key => Array.isArray(unit[key]) ? pointsCopy(unit[key]) : null) : null });
    }
    easeSettle();
    return shown;
  }
  // Everything back where the last view put it.
  function easeSettle() { if (!easing.done) easeTo(1); easing.done = true; }
  // After a view: each unit that was drawn before eases from there to where the view puts it.
  function easeBegin(shown) {
    const now = performance.now();
    if (easing.lastView) { const gap = now - easing.lastView; if (gap < 1000) easing.span = Math.max(EASE_SPAN_MIN, Math.min(EASE_SPAN_MAX, easing.span * 0.7 + gap * 0.3)); }
    easing.lastView = now; easing.moves = [];
    for (const name of EASED_LISTS) for (const unit of sim[name] || []) {
      const before = shown.get(unit);
      if (!before || !Number.isFinite(unit.x) || !Number.isFinite(unit.y)) continue;
      const near = Math.hypot(unit.x - before.x, unit.y - before.y) < EASE_JUMP;
      const move = { unit, fromX: near ? before.x : unit.x, fromY: near ? before.y : unit.y, toX: unit.x, toY: unit.y, lists: [] };
      if (before.points) EASED_POINTS.forEach((key, k) => {
        const list = unit[key], from = before.points[k];
        if (Array.isArray(list) && from && from.length === list.length * 2 && list.length) move.lists.push({ list, from, to: pointsCopy(list) });
      });
      if (move.fromX !== move.toX || move.fromY !== move.toY || move.lists.length) easing.moves.push(move);
    }
    easing.start = now; easing.done = !easing.moves.length;
    if (!easing.done) easeTo(0);
  }
  // Each frame: everything a little further on its way.
  function easeFrame(now) {
    if (easing.done) return;
    const progress = Math.min(1, (now - easing.start) / easing.span);
    easeTo(progress);
    if (progress >= 1) easing.done = true;
  }
  function easeTo(progress) {
    for (const move of easing.moves) {
      move.unit.x = move.fromX + (move.toX - move.fromX) * progress; move.unit.y = move.fromY + (move.toY - move.fromY) * progress;
      for (const { list, from, to } of move.lists) {
        const count = Math.min(list.length, to.length / 2);
        for (let i = 0; i < count; i++) { const point = list[i]; point.x = from[i * 2] + (to[i * 2] - from[i * 2]) * progress; point.y = from[i * 2 + 1] + (to[i * 2 + 1] - from[i * 2 + 1]) * progress; }
      }
    }
  }
  // The time between views the server means to keep (it changes with the speed): the first guess at the span.
  function easeExpect(milliseconds) { if (!easing.lastView) easing.span = Math.max(EASE_SPAN_MIN, Math.min(EASE_SPAN_MAX, milliseconds)); }
  function easeReset() { easing.moves = []; easing.done = true; easing.lastView = 0; }

