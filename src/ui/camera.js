  // FILE ui/camera.js : camera pan, zoom and screen/world conversion.
  /* ---------- camera ---------- */
  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cw = r.width; ch = r.height;
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
  }
  function fit() { cam.scale = Math.min(cw / C.W, ch / C.H) * 0.97 || 0.3; cam.x = C.W / 2; cam.y = C.H / 2; }
  const toWorld = (sx, sy) => ({ x: (sx - cw / 2) / cam.scale + cam.x, y: (sy - ch / 2) / cam.scale + cam.y });
  const toScreen = (wx, wy) => ({ x: (wx - cam.x) * cam.scale + cw / 2, y: (wy - cam.y) * cam.scale + ch / 2 });
  function zoomAt(sx, sy, f) {
    const before = toWorld(sx, sy);
    const min = Math.min(cw / C.W, ch / C.H) * 0.6;
    cam.scale = Math.max(min, Math.min(3, cam.scale * f));
    const after = toWorld(sx, sy);
    cam.x += before.x - after.x; cam.y += before.y - after.y;
    clampCam();
  }
  function clampCam() { cam.x = Math.max(0, Math.min(C.W, cam.x)); cam.y = Math.max(0, Math.min(C.H, cam.y)); }

