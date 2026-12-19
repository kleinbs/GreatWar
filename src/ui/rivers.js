// FILE ui/rivers.js : drawing rivers, streams and bridges (stone road bridges, railway bridges, blown bridges, pontoons).
  // Water is drawn with the ground, under the contours; bridges go over the roads. A side draws each bridge as it
  // last saw it (Sim keeps bridge.known per side), so a bridge blown out of sight still looks whole.
  const WATER = { bank: 'rgba(92,86,52,0.55)', river: '#5d8aa6', riverLight: 'rgba(176,206,222,0.55)', stream: '#6b9ab5', streamEdge: 'rgba(70,96,70,0.55)' };
  function waterPath(waterway) {
    const path = new Path2D(), points = waterway.pts;
    path.moveTo(points[0].x, points[0].y);
    for (let k = 1; k < points.length; k++) path.lineTo(points[k].x, points[k].y);
    return path;
  }
  function drawWater() {
    if (!sim.waterways || !sim.waterways.length) return;
    if (!terrain.water) terrain.water = sim.waterways.map(waterway => ({ kind: waterway.kind, width: waterway.width, path: waterPath(waterway) }));
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, C.W, C.H); ctx.clip();          // the water runs on off the map
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // Streams first, so where one runs into a river the river's banks lie over its mouth.
    for (const water of terrain.water) if (water.kind === 'stream') {
      ctx.strokeStyle = WATER.streamEdge; ctx.lineWidth = water.width + 3; ctx.stroke(water.path);
      ctx.strokeStyle = WATER.stream; ctx.lineWidth = water.width; ctx.stroke(water.path);
      ctx.strokeStyle = WATER.riverLight; ctx.lineWidth = Math.max(1, water.width * 0.18); ctx.stroke(water.path);
    }
    for (const water of terrain.water) if (water.kind === 'river') {
      ctx.strokeStyle = WATER.bank; ctx.lineWidth = water.width + 10; ctx.stroke(water.path);
      ctx.strokeStyle = WATER.river; ctx.lineWidth = water.width; ctx.stroke(water.path);
      ctx.strokeStyle = WATER.riverLight; ctx.lineWidth = water.width * 0.22; ctx.setLineDash([26, 18]); ctx.stroke(water.path); ctx.setLineDash([]);
    }
    ctx.lineCap = 'butt'; ctx.lineJoin = 'miter'; ctx.restore();
  }
  // Bridges, over the roads.
  function drawBridges() {
    if (!sim.bridges || !sim.bridges.length) return;
    const onePixel = 1 / cam.scale;
    for (const bridge of sim.bridges) {
      const to = bridge.ends[1], acrossX = -Math.sin(bridge.angle), acrossY = Math.cos(bridge.angle);
      const standing = bridge.known[mySide];
      ctx.save(); ctx.translate(bridge.x, bridge.y); ctx.rotate(bridge.angle);
      const half = bridge.length / 2;
      if (bridge.kind === 'pontoon') {
        // Boats moored side by side across the river, planks laid over them.
        if (standing) {
          for (let along = -half + 8; along <= half - 8; along += 11) { ctx.fillStyle = '#4a3b2a'; ctx.beginPath(); ctx.ellipse(along, 0, 4.2, 13, 0, 0, 7); ctx.fill(); }
          ctx.fillStyle = '#b79a6a'; ctx.fillRect(-half, -5, bridge.length, 10);
          ctx.strokeStyle = 'rgba(70,52,30,0.8)'; ctx.lineWidth = 1; for (let along = -half; along <= half; along += 5) { ctx.beginPath(); ctx.moveTo(along, -5); ctx.lineTo(along, 5); ctx.stroke(); }
        } else {
          for (let along = -half + 8; along <= half - 8; along += 22) { ctx.fillStyle = 'rgba(60,48,34,0.7)'; ctx.beginPath(); ctx.ellipse(along + 3, 6, 4, 10, 0.6, 0, 7); ctx.fill(); }
        }
      } else if (bridge.kind === 'rail' && standing) {
        ctx.fillStyle = '#3b3a38'; ctx.fillRect(-half, -6, bridge.length, 12);
        ctx.strokeStyle = '#7a7672'; ctx.lineWidth = 1.2; ctx.beginPath();
        for (let along = -half; along < half; along += 8) { ctx.moveTo(along, -6); ctx.lineTo(along + 8, 6); ctx.moveTo(along + 8, -6); ctx.lineTo(along, 6); }
        ctx.stroke();
      } else if (bridge.kind === 'foot' && standing) {
        // (12-19) A footbridge: a narrow plank walk with a rail along each side.
        ctx.fillStyle = '#a88b5e'; ctx.fillRect(-half, -3.5, bridge.length, 7);
        ctx.strokeStyle = 'rgba(70,52,30,0.75)'; ctx.lineWidth = 0.8; ctx.beginPath(); for (let along = -half; along <= half; along += 4) { ctx.moveTo(along, -3.5); ctx.lineTo(along, 3.5); } ctx.stroke();
        ctx.fillStyle = '#5a4630'; ctx.fillRect(-half, -5, bridge.length, 1.6); ctx.fillRect(-half, 3.4, bridge.length, 1.6);
      } else if (standing) {
        // A stone road bridge: a pale deck with a parapet on each side.
        ctx.fillStyle = '#d8cfb2'; ctx.fillRect(-half, -7, bridge.length, 14);
        ctx.fillStyle = '#7d7463'; ctx.fillRect(-half, -9, bridge.length, 3); ctx.fillRect(-half, 6, bridge.length, 3);
      } else {
        // Blown: the water shows through, stumps of the deck on each bank and rubble in the stream.
        ctx.fillStyle = WATER.river; ctx.fillRect(-half + 12, -10, bridge.length - 24, 20);
        ctx.fillStyle = bridge.kind === 'rail' ? '#3b3a38' : bridge.kind === 'foot' ? '#5a4630' : '#7d7463'; ctx.fillRect(-half, -8, 14, 16); ctx.fillRect(half - 14, -8, 14, 16);
        ctx.fillStyle = '#5e574b'; for (const [x, y, r] of [[-half * 0.35, 3, 3.5], [-half * 0.1, -4, 2.6], [half * 0.2, 2, 3.2], [half * 0.45, -3, 2.2]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
      }
      ctx.restore();
      // Who holds it: a small pennant at the bridge, in the holder's colour, where you can see it (always for yours).
      if (bridge.owner >= 0 && (bridge.owner === mySide || canSee(bridge.x, bridge.y))) {
        const poleX = to.x + acrossX * 16, poleY = to.y + acrossY * 16, size = Math.max(1, onePixel * 1.4);
        ctx.strokeStyle = '#3a2f22'; ctx.lineWidth = 1.5 * size; ctx.beginPath(); ctx.moveTo(poleX, poleY); ctx.lineTo(poleX, poleY - 20 * size); ctx.stroke();
        ctx.fillStyle = COLOURS.side[bridge.owner]; ctx.beginPath(); ctx.moveTo(poleX, poleY - 20 * size); ctx.lineTo(poleX + 12 * size, poleY - 16 * size); ctx.lineTo(poleX, poleY - 12 * size); ctx.closePath(); ctx.fill();
      }
    }
  }
  // Names of bridges, when zoomed in: "Bridge at Kesselhof · held by you" or "· blown".
  function bridgeLabels() {
    if (!sim.bridges || cam.scale < 0.75) return;
    ctx.font = '600 11px "IBM Plex Sans", system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    for (const bridge of sim.bridges) {
      const state = !bridge.known[mySide] ? 'blown' : bridge.owner === mySide ? 'yours' : bridge.owner === enemySide() && canSee(bridge.x, bridge.y) ? 'enemy' : '';
      const text = Sim.bridgeName(sim, bridge).replace(/^The /, '').replace(/^./, letter => letter.toUpperCase()) + (state ? ' · ' + (watching && state === 'yours' ? sideWord(mySide) : watching && state === 'enemy' ? sideWord(enemySide()) : state) : '');
      const point = toScreen(bridge.x, bridge.y), width = ctx.measureText(text).width + 10, labelY = point.y + 22;
      ctx.fillStyle = 'rgba(22,27,23,0.7)'; ctx.beginPath(); ctx.roundRect(point.x - width / 2, labelY - 8, width, 16, 3); ctx.fill();
      ctx.fillStyle = state === 'blown' ? '#ffd27a' : state === 'yours' ? '#bcd3f2' : state === 'enemy' ? '#f3c0b8' : '#e6ecd8'; ctx.fillText(text, point.x, labelY + 0.5);
    }
    ctx.textAlign = 'start';
  }
