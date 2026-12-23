  // FILE ui/nations.js : the nation each side fights for, its flag, and the nation picker on the new-battle screen.
  // Which nations exist and which may meet are rules (sim/nations.js); this file draws them. The player's choice is
  // kept in this browser's localStorage. A network battle uses the nations the host picked in the room (ui/lobby.js).
  const NATIONS_KEY = 'empireOfTheInfantry.nations';    // localStorage: { mine, foe }

  // The flags as they flew in 1914-18, drawn 30 by 20. Britain: the Union Flag. Germany: the black, white and red
  // of the German Empire. France: the tricolour. Austria-Hungary: the joint civil ensign of 1869-1918 (Austria's
  // red-white-red beside Hungary's red-white-green, each with its crowned arms). Russia: the white, blue and red of
  // the Russian Empire. Italy: the tricolour of the Kingdom of Italy, with the crowned shield of Savoy.
  const FLAG_ART = {
    britain: '<clipPath id="c"><path d="M15,10h15v10zv10h-15zh-15v-10zv-10h15z"/></clipPath>' +
      '<rect width="30" height="20" fill="#012169"/>' +
      '<path d="M0,0L30,20M30,0L0,20" stroke="#fff" stroke-width="4"/>' +
      '<path d="M0,0L30,20M30,0L0,20" stroke="#C8102E" stroke-width="2.6" clip-path="url(#c)"/>' +
      '<path d="M15,0v20M0,10h30" stroke="#fff" stroke-width="6.6"/>' +
      '<path d="M15,0v20M0,10h30" stroke="#C8102E" stroke-width="4"/>',
    germany: '<rect width="30" height="20" fill="#DD0000"/><rect width="30" height="13.34" fill="#fff"/><rect width="30" height="6.67" fill="#000"/>',
    france: '<rect width="30" height="20" fill="#EF4135"/><rect width="20" height="20" fill="#fff"/><rect width="10" height="20" fill="#0055A4"/>',
    austria: '<rect width="30" height="20" fill="#C8102E"/><rect width="30" height="6.67" y="6.67" fill="#fff"/><rect x="15" y="13.33" width="15" height="6.67" fill="#477050"/>' +
      // Austria's crowned shield (red, a white band) and Hungary's (red and white bars beside the double cross)
      '<path d="M9.3,7.4h3.4v3.2q0,2.2-1.7,2.9q-1.7-0.7-1.7-2.9z" fill="#C8102E" stroke="#6b5a1e" stroke-width="0.3"/><rect x="9.3" y="9.1" width="3.4" height="1.2" fill="#fff"/>' +
      '<path d="M9.5,7.2l-0.2-1.3l0.9,0.6l0.8-1l0.8,1l0.9-0.6l-0.2,1.3z" fill="#E8B923"/>' +
      '<path d="M17.3,7.4h3.4v3.2q0,2.2-1.7,2.9q-1.7-0.7-1.7-2.9z" fill="#C8102E" stroke="#6b5a1e" stroke-width="0.3"/>' +
      '<path d="M17.3,8.2h1.7M17.3,9.4h1.7M17.3,10.6h1.7M17.6,11.8h1.4" stroke="#fff" stroke-width="0.55"/><path d="M19.85,7.9v4.6M19.2,8.8h1.3M19.3,9.9h1.1" stroke="#fff" stroke-width="0.45"/><path d="M19,13.1q0.85-0.9,1.7,0" fill="#477050"/>' +
      '<path d="M17.5,7.2l-0.2-1.3l0.9,0.6l0.8-1l0.8,1l0.9-0.6l-0.2,1.3z" fill="#E8B923"/>',
    russia: '<rect width="30" height="20" fill="#D52B1E"/><rect width="30" height="13.34" fill="#0039A6"/><rect width="30" height="6.67" fill="#fff"/>',
    italy: '<rect width="30" height="20" fill="#CE2B37"/><rect width="20" height="20" fill="#fff"/><rect width="10" height="20" fill="#009246"/>' +
      '<path d="M12.6,6.6h4.8v4.1q0,2.9-2.4,3.8q-2.4-0.9-2.4-3.8z" fill="#0F47AF"/>' +
      '<path d="M13.2,7.2h3.6v3.5q0,2.3-1.8,3q-1.8-0.7-1.8-3z" fill="#D52B1E"/>' +
      '<rect x="14.55" y="7.2" width="0.9" height="6.3" fill="#fff"/><rect x="13.2" y="9.3" width="3.6" height="0.9" fill="#fff"/>' +
      '<path d="M12.9,6.3l-0.3-1.7l1.2,0.9l1.2-1.3l1.2,1.3l1.2-0.9l-0.3,1.7z" fill="#E8B923"/>',
  };
  const flagSvg = nation => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" width="30" height="20">' + (FLAG_ART[nation] || '') +
    '<rect width="30" height="20" fill="none" stroke="rgba(0,0,0,0.35)" stroke-width="0.6"/></svg>';
  const flagUrl = nation => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(flagSvg(nation));
  const nationName = nation => Sim.NATIONS[nation] ? Sim.NATIONS[nation].name : '';
  const nationAdjective = nation => Sim.NATIONS[nation] ? Sim.NATIONS[nation].adjective : '';
  // A flag as page markup (each flag is its own little image, so the SVG ids never clash).
  const flagTag = (nation, extraClass) => '<img class="flag' + (extraClass ? ' ' + extraClass : '') + '" src="' + flagUrl(nation) + '" alt="Flag of ' + nationName(nation) + '" width="30" height="20">';
  // The same flags for the map canvas, made once each.
  const flagImages = {};
  function flagImage(nation) {
    if (!FLAG_ART[nation]) return null;
    if (!flagImages[nation]) { const image = new Image(); image.src = flagUrl(nation); flagImages[nation] = image; }
    return flagImages[nation].complete && flagImages[nation].naturalWidth ? flagImages[nation] : null;
  }

  // (Brian 12-19) Each nation's colours on the map: the primary colour, and an alternate so that two commanders of
  // the same nation (teammates in a network battle) can be told apart. Picked so that any two nations that face each
  // other on some front differ at a glance on the green map: Britain red, France and Italy blue, Russia teal against
  // Germany's field grey and Austria-Hungary's Habsburg black and gold.
  const NATION_COLOURS = {
    britain: { primary: '#b52a25', alt: '#e8873a' },
    france: { primary: '#2552b0', alt: '#7fb2ea' },
    russia: { primary: '#2a6f88', alt: '#7fd0c8' },
    italy: { primary: '#2f86d6', alt: '#8fd6f0' },
    germany: { primary: '#3c434d', alt: '#9aa3ae' },
    austria: { primary: '#1f1d1a', alt: '#e0b030' },
  };
  const nationColours = nation => NATION_COLOURS[nation] || NATION_COLOURS.britain;
  // A colour faded toward grey, for the fallen.
  function fadedColour(hex) {
    const value = parseInt(hex.slice(1), 16), grey = 120, mix = channel => Math.round(channel * 0.45 + grey * 0.55);
    return 'rgb(' + mix(value >> 16 & 255) + ',' + mix(value >> 8 & 255) + ',' + mix(value & 255) + ')';
  }
  // The colours every drawing reads (COLOURS in ui/begin.js) follow the nations of this battle.
  function applyNationColours() {
    for (const side of [0, 1]) {
      const colours = nationColours(nationOf(side));
      COLOURS.side[side] = colours.primary; COLOURS.ally[side] = colours.alt; COLOURS.dead[side] = fadedColour(colours.primary);
    }
    const root = document.documentElement.style;
    root.setProperty('--blue', nationColours(nationOf(mySide)).alt);
    root.setProperty('--mineBar', nationColours(nationOf(mySide)).alt); root.setProperty('--foeBar', nationColours(nationOf(enemySide())).alt);
  }
  // (Brian 12-21) The headings, titles and big numbers (the --display face: the bar's title, the new-battle card,
  // the store, the points) are set in a face of the player's own nation. Britain: IM Fell English, from the Fell types
  // cut for Oxford. Germany: Fraktur, the blackletter of German print until 1941. France: a Didone like Didot's.
  // Austria-Hungary: Federo, in the line of the Vienna Secession's lettering. Russia: Ruslan Display, from old
  // Russian lettering. Italy: Bodoni, cut in Parma. The body text and the map labels keep their plain face.
  const NATION_FONTS = {
    britain: '"IM Fell English SC", Georgia, serif',
    germany: '"UnifrakturMaguntia", "Old English Text MT", Georgia, serif',
    france: '"Playfair Display SC", Didot, Georgia, serif',
    austria: '"Federo", Georgia, serif',
    russia: '"Ruslan Display", Georgia, serif',
    italy: '"Bodoni Moda", "Bodoni 72", Didot, Georgia, serif',
  };
  const DEFAULT_DISPLAY_FONT = '"Special Elite", "Courier New", monospace';
  // Watching a battle shows the plain typewriter face: the watcher fights for neither nation.
  function applyNationFont() {
    const font = watching ? DEFAULT_DISPLAY_FONT : NATION_FONTS[nationOf(mySide)] || DEFAULT_DISPLAY_FONT;
    document.documentElement.style.setProperty('--display', font);
  }
  // An army's colour: your own in your nation's primary colour, a teammate's in its alternate. On a side you do not
  // command (or watch), its first commander's units are primary and any other commander's alternate.
  function armyColour(army) {
    if (army.side === mySide && !watching) return mine(army) ? COLOURS.side[army.side] : COLOURS.ally[army.side];
    return army.seat == null || army.seat === Sim.firstSeat(sim, army.side) ? COLOURS.side[army.side] : COLOURS.ally[army.side];
  }

  // (Brian 12-19) A new battle is set up in order: the front, then the time of year, then the nations (only those
  // that fought on that front; each stands on the side of the map it held there), then the map. The player's pick
  // for single player is kept in this browser.
  function loadPickedNations() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(NATIONS_KEY) || 'null'); } catch (err) { saved = null; }
    saved = saved || {};
    const front = Sim.frontFrom(saved.front) || (Sim.NATIONS[saved.mine] && Sim.canFight(saved.mine, saved.foe) ? Sim.frontOf(saved.mine, saved.foe) : null) || Sim.DEFAULT_FRONT;
    const mine = Sim.sideOnFront(front, saved.mine) >= 0 ? saved.mine : Sim.FRONTS[front].west[0];
    const foe = Sim.foesOf(mine, front).includes(saved.foe) ? saved.foe : Sim.foesOf(mine, front)[0];
    return { front, mine, foe, month: Sim.monthFrom(saved.month) || Sim.DEFAULT_MONTH };
  }
  let pickedNations = loadPickedNations();
  let networkNations = null;    // [west, east] of the room or network battle this page is in, as the server sent them
  function storePickedNations() { try { localStorage.setItem(NATIONS_KEY, JSON.stringify(pickedNations)); } catch (err) { /* private browsing: the pick lasts until the page closes */ } }
  // The side of the map the player's own nation holds on the picked front: 0 west, 1 east.
  const pickedSide = () => Sim.sideOnFront(pickedNations.front, pickedNations.mine) === 1 ? 1 : 0;
  mySeat = mySide = pickedSide();

  // The front and month the battle on this page is made with (Sim.create): the room's in Play a friend, else the pick.
  function battleSetup() {
    const room = networkSetup || lobbyRoom;
    if (room) return { front: Sim.frontFrom(room.front), month: Sim.monthFrom(room.month) };
    return { front: pickedNations.front, month: pickedNations.month };
  }

  // The nation a side fights for, in this page's battle.
  function nationOf(side) {
    if (networkNations) return networkNations[side === 1 ? 1 : 0];
    if (watchNations) return watchNations[side === 1 ? 1 : 0];     // computer vs computer: fixed, whichever side is watched
    return side === mySide ? pickedNations.mine : pickedNations.foe;
  }
  const frontName = front => Sim.FRONTS[front] ? Sim.FRONTS[front].name : '';
  const monthName = month => Sim.MONTHS[month - 1] || '';
  // "Western Front, July 1916"-style text for the battle on this page (no year: only the month is chosen).
  function battleFront() {
    const front = sim && sim.front || Sim.frontOf(nationOf(0), nationOf(1));
    return frontName(front) + (sim && sim.month ? ', ' + monthName(sim.month) : '');
  }

  // Changing the front or a nation can change the ground or the side the player fights from: the map behind the card
  // is made again (same seed). The month only lays or lifts the snow (sim/snow.js).
  // Puts the front right in the pick, keeping the player's nations where they fought there.
  function setPickedFront(front) {
    if (!Sim.FRONTS[front]) return false;
    pickedNations.front = front;
    if (Sim.sideOnFront(front, pickedNations.mine) < 0) pickedNations.mine = Sim.FRONTS[front].west[0];
    if (!Sim.foesOf(pickedNations.mine, front).includes(pickedNations.foe)) pickedNations.foe = Sim.foesOf(pickedNations.mine, front)[0];
    mySeat = mySide = pickedSide();
    storePickedNations();
    return true;
  }
  function pickNation(which, value) {
    const before = { front: pickedNations.front, side: pickedSide() };
    if (which === 'front') {
      if (!setPickedFront(value)) return;
    } else if (which === 'month') {
      const month = Sim.monthFrom(value); if (!month) return;
      pickedNations.month = month;
      // The map behind the card lays or lifts its snow for the month (the battle and the copy the player is shown).
      if (battle) { battle.month = month; Sim.makeSnow(battle, mapSeed); }
      if (sim && sim !== battle) { sim.month = month; Sim.makeSnow(sim, mapSeed); }
    } else if (which === 'mine') {
      if (Sim.sideOnFront(pickedNations.front, value) < 0) return;
      pickedNations.mine = value;
      if (!Sim.foesOf(value, pickedNations.front).includes(pickedNations.foe)) pickedNations.foe = Sim.foesOf(value, pickedNations.front)[0];
    } else if (Sim.foesOf(pickedNations.mine, pickedNations.front).includes(value)) pickedNations.foe = value;
    else return;
    storePickedNations();
    Analytics.capture(which === 'front' ? 'front picked' : which === 'month' ? 'month picked' : 'nation picked', { which, value, mine: pickedNations.mine, foe: pickedNations.foe, front: pickedNations.front, month: pickedNations.month });
    if (!networkGame && !lobbyRoom && (before.front !== pickedNations.front || before.side !== pickedSide())) {
      mySeat = mySide = pickedSide();
      newGame(mapSeed); setPaused(true);
    }
    refreshNations();
  }

  // A row of flag buttons: every nation in `choices`, the chosen one pressed.
  function nationButtons(choices, chosen, dataName) {
    return choices.map(nation => '<button type="button" class="flagBtn" data-' + dataName + '="' + nation + '" aria-pressed="' + (nation === chosen) + '" data-tip="' + nationName(nation) + '">' +
      flagTag(nation) + '<span>' + nationName(nation) + '</span></button>').join('');
  }
  // The fronts as a row of buttons, the chosen one pressed.
  function frontButtons(chosen, dataName) {
    return Sim.FRONT_ORDER.map(front => '<button type="button" class="frontBtn" data-' + dataName + '="' + front + '" aria-pressed="' + (front === chosen) + '" data-tip="' + escapeText(Sim.FRONTS[front].about) + '">' +
      '<b>' + frontName(front) + '</b><span>' + Sim.nationsOnFront(front).map(nationName).join(', ') + '</span></button>').join('');
  }
  const monthOptions = chosen => Sim.MONTHS.map((name, i) => '<option value="' + (i + 1) + '"' + (i + 1 === chosen ? ' selected' : '') + '>' + name + '</option>').join('');
  const seasonText = month => !month ? '' : 'Season: ' + Sim.seasonOf(month) + '. ' + (Sim.C.SNOW_LINE[month] ? 'Snow may lie, on the high ground first. Marching through it tires the men.' : 'No snow this time of year.');

  // Everywhere the nations show: the new-battle picker, the flags in the bar and above the roster, and the colours.
  function refreshNations() {
    applyNationColours(); applyNationFont();
    const ours = nationOf(mySide), theirs = nationOf(enemySide()), picked = pickedNations, side = pickedSide();
    if ($('ngFronts')) $('ngFronts').innerHTML = frontButtons(picked.front, 'front');
    if ($('ngFrontAbout')) $('ngFrontAbout').textContent = Sim.FRONTS[picked.front].about;
    if ($('ngMonth') && document.activeElement !== $('ngMonth')) $('ngMonth').innerHTML = monthOptions(picked.month);
    if ($('ngSeason')) $('ngSeason').textContent = seasonText(picked.month);
    if ($('ngMine')) $('ngMine').innerHTML = nationButtons(Sim.nationsOnFront(picked.front), picked.mine, 'mine');
    if ($('ngFoe')) $('ngFoe').innerHTML = nationButtons(Sim.foesOf(picked.mine, picked.front), picked.foe, 'foe');
    if ($('ngFront')) $('ngFront').textContent = nationName(picked.mine) + ' against ' + nationName(picked.foe) + '. ' + nationName(picked.mine) + ' held the ' + (side ? 'east' : 'west') + ' of the ' + frontName(picked.front) + ', so you fight from the ' + (side ? 'east' : 'west') + ' edge of the map.';
    for (const [id, nation] of [['myFlag', ours], ['enemyFlag', theirs]]) {
      const el = $(id); if (!el) continue;
      const url = flagUrl(nation);
      if (el.getAttribute('src') !== url) el.setAttribute('src', url);
      el.alt = 'Flag of ' + nationName(nation); el.title = nationName(nation);
    }
    if ($('rosterFlag')) { const url = flagUrl(ours); if ($('rosterFlag').getAttribute('src') !== url) $('rosterFlag').setAttribute('src', url); $('rosterFlag').alt = 'Flag of ' + nationName(ours); }
    document.querySelectorAll('.frontText').forEach(el => { el.textContent = battleFront(); });
    if ($('introHead')) $('introHead').textContent = 'You command the ' + nationAdjective(ours) + ' armies. Destroy the ' + nationAdjective(theirs) + ' ones.';
  }

  $('ngFronts').addEventListener('click', e => { const button = e.target.closest('[data-front]'); if (button) pickNation('front', button.dataset.front); });
  $('ngMonth').addEventListener('change', e => pickNation('month', e.target.value));
  $('ngMine').addEventListener('click', e => { const button = e.target.closest('[data-mine]'); if (button) pickNation('mine', button.dataset.mine); });
  $('ngFoe').addEventListener('click', e => { const button = e.target.closest('[data-foe]'); if (button) pickNation('foe', button.dataset.foe); });
  // The winner's flag beside the end card's title (none for mutual ruin or a battle that was lost to the network).
  function showEndFlag(winner) {
    const el = $('endFlag'); if (!el) return;
    el.hidden = winner !== 0 && winner !== 1;
    if (!el.hidden) { el.src = flagUrl(nationOf(winner)); el.alt = 'Flag of ' + nationName(nationOf(winner)); }
  }
