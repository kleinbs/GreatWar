  // FILE ui/camera.js : camera pan, zoom and screen/world conversion.
  /* ---------- camera ---------- */
  function resize() {
    const rect = canvas.getBoundingClientRect();
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    viewWidth = rect.width; viewHeight = rect.height;
    canvas.width = Math.round(viewWidth * pixelRatio); canvas.height = Math.round(viewHeight * pixelRatio);
  }
  function fit() { cam.scale = Math.min(viewWidth / C.W, viewHeight / C.H) * 0.97 || 0.3; cam.x = C.W / 2; cam.y = C.H / 2; }
  const toWorld = (sx, sy) => ({ x: (sx - viewWidth / 2) / cam.scale + cam.x, y: (sy - viewHeight / 2) / cam.scale + cam.y });
  const toScreen = (wx, wy) => ({ x: (wx - cam.x) * cam.scale + viewWidth / 2, y: (wy - cam.y) * cam.scale + viewHeight / 2 });
  function zoomAt(sx, sy, factor) {
    const before = toWorld(sx, sy);
    const minScale = Math.min(viewWidth / C.W, viewHeight / C.H) * 0.6;
    cam.scale = Math.max(minScale, Math.min(3, cam.scale * factor));
    const after = toWorld(sx, sy);
    cam.x += before.x - after.x; cam.y += before.y - after.y;
    clampCam();
  }
  function clampCam() { cam.x = Math.max(0, Math.min(C.W, cam.x)); cam.y = Math.max(0, Math.min(C.H, cam.y)); }

