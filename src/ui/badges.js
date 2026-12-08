// FILE ui/badges.js : unit type badges (infantry, engineers, artillery) drawn beside each map label.
  // Badges follow the old staff-map style: a framed box in the side's colour with the arm of
  // service drawn inside. Infantry: a cross from corner to corner. Engineers: a bridge with three
  // legs. Artillery: a solid ball. They are drawn in screen space, like the labels, so they keep
  // the same size at every zoom and stay readable on a phone.
  const BADGE_WIDTH = 24, BADGE_HEIGHT = 17, BADGE_GAP = 4;
  const BADGE_FILL = ['#2b5c9e', '#a8352b'], BADGE_FRAME = '#f4ecd2', BADGE_MARK = '#fbf6e6';
  function badgeKind(unit) {
    if (unit.kind === 'gun' || unit.gun) return 'artillery';
    if (unit.engineer) return 'engineer';
    return 'infantry';
  }
  // Draws one badge whose right edge sits at rightX, centred on y. Returns its left edge.
  function drawBadge(kind, side, rightX, y, alpha = 1) {
    const left = rightX - BADGE_WIDTH, top = y - BADGE_HEIGHT / 2, inset = 4;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.fillStyle = 'rgba(14,18,15,0.55)';                       // a soft shadow so it lifts off the map
    ctx.beginPath(); ctx.roundRect(left + 1, top + 1.5, BADGE_WIDTH, BADGE_HEIGHT, 2.5); ctx.fill();
    ctx.fillStyle = BADGE_FILL[side];
    ctx.beginPath(); ctx.roundRect(left, top, BADGE_WIDTH, BADGE_HEIGHT, 2.5); ctx.fill();
    ctx.strokeStyle = BADGE_FRAME; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.strokeStyle = BADGE_MARK; ctx.fillStyle = BADGE_MARK; ctx.lineWidth = 1.8; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const innerLeft = left + inset, innerRight = rightX - inset, innerTop = top + inset - 0.5, innerBottom = top + BADGE_HEIGHT - inset + 0.5, middleX = left + BADGE_WIDTH / 2;
    ctx.beginPath();
    if (kind === 'infantry') {
      ctx.moveTo(innerLeft, innerTop); ctx.lineTo(innerRight, innerBottom);
      ctx.moveTo(innerRight, innerTop); ctx.lineTo(innerLeft, innerBottom);
      ctx.stroke();
    } else if (kind === 'engineer') {
      const barY = innerTop + 1.5;
      ctx.moveTo(innerLeft + 1, innerBottom); ctx.lineTo(innerLeft + 1, barY); ctx.lineTo(innerRight - 1, barY); ctx.lineTo(innerRight - 1, innerBottom);
      ctx.moveTo(middleX, barY); ctx.lineTo(middleX, innerBottom);
      ctx.stroke();
    } else {
      ctx.arc(middleX, y, 3.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    return left;
  }
  // Where a badge goes: just left of a label box that is centred on labelX and labelWidth wide.
  function badgeBesideLabel(unit, labelX, labelWidth, labelY, alpha = 1) {
    return drawBadge(badgeKind(unit), unit.side, labelX - labelWidth / 2 - BADGE_GAP, labelY, alpha);
  }
