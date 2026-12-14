  // FILE ui/heat-map.js : the heat map on the end card: the whole battlefield as it ended, with a red glow where the
  // fighting was (men killed, shell bursts, charges; sim/metrics.js records them), and a button to download it.
  // Single player takes the heat from the page's own record of the match (ui/analytics.js); a network battle from
  // the server's end message. tools: heat-maps.html adds many matches up from PostHog.

  let drawingPicture = false;      // true while the end card's picture is drawn: no fog over it

  // heat: { cell, columns, rows, deaths, shells, charges }, each layer an array of counts or its encodeHeat text.
  function heatTotals(heat) {
    const total = new Array(heat.columns * heat.rows).fill(0);
    for (const layer of Sim.HEAT_LAYERS) {
      const grid = typeof heat[layer] === 'string' ? Sim.decodeHeat(heat[layer], heat.columns, heat.rows) : heat[layer] || [];
      for (let i = 0; i < total.length; i++) total[i] += (grid[i] || 0) * Sim.HEAT_WEIGHTS[layer];
    }
    return total;
  }
  // Draws the glow onto a 2D context whose map spans width x height pixels from (0, 0). Strength goes by the square
  // root, so one great fight does not hide every smaller one.
  function paintHeat(target, heat, width, height) {
    const total = heatTotals(heat), top = Math.max(0, ...total);
    if (!top) return false;
    const sx = width / C.W, sy = height / C.H;
    for (let index = 0; index < total.length; index++) {
      if (!total[index]) continue;
      const share = Math.sqrt(total[index] / top), x = ((index % heat.columns) + 0.5) * heat.cell * sx, y = (Math.floor(index / heat.columns) + 0.5) * heat.cell * sy;
      const radius = heat.cell * sx * (1.2 + share * 1.3), gradient = target.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, 'rgba(255, ' + Math.round(200 - share * 190) + ', 40, ' + (0.25 + share * 0.6) + ')');
      gradient.addColorStop(1, 'rgba(200, 20, 10, 0)');
      target.fillStyle = gradient; target.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    return true;
  }
  // The end card's picture: the whole map drawn once at the end (everything is revealed then), cut out of the
  // canvas, with the heat laid over it. The camera is put back afterwards.
  function showEndHeat(heat) {
    const figure = $('endHeat'); if (!figure) return;
    figure.hidden = true;
    try {
      if (!heat || !heat.columns) return;
      const saved = { x: cam.x, y: cam.y, scale: cam.scale };
      fit(); drawingPicture = true;
      try { draw(performance.now()); } finally { drawingPicture = false; }
      const corner = toScreen(0, 0), far = toScreen(C.W, C.H);
      const sourceX = corner.x * pixelRatio, sourceY = corner.y * pixelRatio, sourceWidth = (far.x - corner.x) * pixelRatio, sourceHeight = (far.y - corner.y) * pixelRatio;
      const width = Math.round(Math.min(1600, sourceWidth)), height = Math.round(width * C.H / C.W);
      const picture = document.createElement('canvas'); picture.width = width; picture.height = height;
      const target = picture.getContext('2d');
      target.drawImage(canvas, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, width, height);
      const glow = document.createElement('canvas'); glow.width = width; glow.height = height;
      if (!paintHeat(glow.getContext('2d'), heat, width, height)) { Object.assign(cam, saved); return; }
      target.globalAlpha = 0.9; target.drawImage(glow, 0, 0); target.globalAlpha = 1;
      Object.assign(cam, saved); draw(performance.now());
      const url = picture.toDataURL('image/png');
      $('endHeatImg').src = url;
      $('endHeatDownload').href = url;
      $('endHeatDownload').download = 'empire-of-the-infantry-map-' + mapSeed + '-heat.png';
      figure.hidden = false;
    } catch (err) { figure.hidden = true; }
  }
  $('endHeatDownload').addEventListener('click', () => Analytics.capture('heat map downloaded', { seed: mapSeed, network: !!networkGame }));
