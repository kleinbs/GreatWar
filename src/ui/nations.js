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

  // The player's own pick for single player: their nation and the enemy's. A foe they never fought is put right.
  function loadPickedNations() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(NATIONS_KEY) || 'null'); } catch (err) { saved = null; }
    const mine = saved && Sim.NATIONS[saved.mine] ? saved.mine : Sim.DEFAULT_NATIONS[0];
    const foe = saved && Sim.canFight(mine, saved.foe) ? saved.foe : Sim.foesOf(mine)[0];
    return { mine, foe };
  }
  let pickedNations = loadPickedNations();
  let networkNations = null;    // [west, east] of the room or network battle this page is in, as the server sent them
  function storePickedNations() { try { localStorage.setItem(NATIONS_KEY, JSON.stringify(pickedNations)); } catch (err) { /* private browsing: the pick lasts until the page closes */ } }

  // The nation a side fights for, in this page's battle.
  function nationOf(side) {
    if (networkNations) return networkNations[side === 1 ? 1 : 0];
    return side === mySide ? pickedNations.mine : pickedNations.foe;
  }
  const frontName = (nation, other) => Sim.FRONTS[Sim.frontOf(nation, other)] || '';
  const battleFront = () => frontName(nationOf(0), nationOf(1));

  function pickNation(which, nation) {
    if (which === 'mine') {
      if (!Sim.NATIONS[nation]) return;
      pickedNations.mine = nation;
      if (!Sim.canFight(nation, pickedNations.foe)) pickedNations.foe = Sim.foesOf(nation)[0];
    } else if (Sim.canFight(pickedNations.mine, nation)) pickedNations.foe = nation;
    else return;
    storePickedNations();
    Analytics.capture('nation picked', { which, nation, mine: pickedNations.mine, foe: pickedNations.foe, front: Sim.frontOf(pickedNations.mine, pickedNations.foe) });
    refreshNations();
  }

  // A row of flag buttons: every nation in `choices`, the chosen one pressed.
  function nationButtons(choices, chosen, dataName) {
    return choices.map(nation => '<button type="button" class="flagBtn" data-' + dataName + '="' + nation + '" aria-pressed="' + (nation === chosen) + '" data-tip="' + nationName(nation) + '">' +
      flagTag(nation) + '<span>' + nationName(nation) + '</span></button>').join('');
  }

  // Everywhere the nations show: the new-battle picker, the flags in the bar and above the roster.
  function refreshNations() {
    const ours = nationOf(mySide), theirs = nationOf(enemySide());
    if ($('ngMine')) $('ngMine').innerHTML = nationButtons(Sim.NATION_ORDER, pickedNations.mine, 'mine');
    if ($('ngFoe')) $('ngFoe').innerHTML = nationButtons(Sim.foesOf(pickedNations.mine), pickedNations.foe, 'foe');
    if ($('ngFront')) $('ngFront').textContent = frontName(pickedNations.mine, pickedNations.foe) + ': ' + nationName(pickedNations.mine) + ' against ' + nationName(pickedNations.foe) + '. Only nations that fought each other in the Great War can meet.';
    for (const [id, nation] of [['myFlag', ours], ['enemyFlag', theirs]]) {
      const el = $(id); if (!el) continue;
      const url = flagUrl(nation);
      if (el.getAttribute('src') !== url) el.setAttribute('src', url);
      el.alt = 'Flag of ' + nationName(nation); el.title = nationName(nation);
    }
    if ($('rosterFlag')) { const url = flagUrl(ours); if ($('rosterFlag').getAttribute('src') !== url) $('rosterFlag').setAttribute('src', url); $('rosterFlag').alt = 'Flag of ' + nationName(ours); }
    document.querySelectorAll('.frontText').forEach(el => { el.textContent = battleFront(); });
  }

  $('ngMine').addEventListener('click', e => { const button = e.target.closest('[data-mine]'); if (button) pickNation('mine', button.dataset.mine); });
  $('ngFoe').addEventListener('click', e => { const button = e.target.closest('[data-foe]'); if (button) pickNation('foe', button.dataset.foe); });
  // The winner's flag beside the end card's title (none for mutual ruin or a battle that was lost to the network).
  function showEndFlag(winner) {
    const el = $('endFlag'); if (!el) return;
    el.hidden = winner !== 0 && winner !== 1;
    if (!el.hidden) { el.src = flagUrl(nationOf(winner)); el.alt = 'Flag of ' + nationName(nationOf(winner)); }
  }
