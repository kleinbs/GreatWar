  // FILE ui/stats.js : the battle stats: losses each side by unit type and cause, and the most effective units.
  // Shown on the end-of-battle card, and at any time with I (enemy strength and units stay hidden until the end).
  const KIND_NAMES = { army: 'army', engineers: 'engineers', gun: 'battery', scout: 'scout plane', fighter: 'fighter', 'armoured train': 'armoured train' };
  const CAUSE_NAMES = { rifles: 'to rifles and charges', shells: 'to artillery', air: 'to aircraft', train: 'to armoured trains', supply: 'to short supply', caught: 'caught on the march' };
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many || one + 's'); }
  function killsText(record) {
    const parts = [];
    if (record.men) parts.push(record.men.toLocaleString('en-US') + ' men killed');
    if (record.armies) parts.push(plural(record.armies, 'army', 'armies') + ' broken');
    if (record.guns) parts.push(plural(record.guns, 'battery', 'batteries'));
    if (record.planes) parts.push(plural(record.planes, 'aircraft', 'aircraft') + ' shot down');
    if (record.trains) parts.push(plural(record.trains, 'train'));
    return parts.join(', ');
  }
  function unitLine(record) {
    return '<li><b>' + escapeText(record.name) + '</b> <span class="small">(' + (KIND_NAMES[record.type] || record.type) + (record.alive ? '' : ', destroyed') + ')</span>: ' + killsText(record) + '</li>';
  }
  const escapeText = text => String(text).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  function statsHtml(final) {
    // The enemy's strength, reinforcements, points and best units come in the view only once the battle is over.
    const stats = Sim.battleStats(sim), you = stats.lost[mySide], them = stats.lost[enemySide()], open = final;
    const num = n => Math.round(n).toLocaleString('en-US');
    const hidden = '<span class="small">hidden</span>';
    const row = (label, a, b, cls) => '<tr' + (cls ? ' class="' + cls + '"' : '') + '><th>' + label + '</th><td>' + a + '</td><td>' + b + '</td></tr>';
    let rows = row('Troops standing', num(stats.standing[mySide]), open ? num(stats.standing[enemySide()]) : hidden);
    rows += row('Men lost', num(you.men), num(them.men), 'strong');
    for (const cause in CAUSE_NAMES) if (you.byCause[cause] || them.byCause[cause]) rows += row(CAUSE_NAMES[cause], num(you.byCause[cause]), num(them.byCause[cause]), 'sub');
    rows += row('Reinforcements received', num(you.reinforced), open ? num(them.reinforced) : hidden);
    const units = [['armies', 'Armies broken'], ['engineers', 'Engineer companies lost'], ['guns', 'Batteries lost'], ['planes', 'Aircraft lost'], ['supplyTrains', 'Supply trains lost'], ['armoured', 'Armoured trains lost'], ['convoys', 'Shell convoys lost']];
    for (const [key, label] of units) if (you[key] || them[key] || key === 'armies' || key === 'guns') rows += row(label, you[key], them[key]);
    rows += row('Charges won', you.chargesWon + ' of ' + you.charges, them.chargesWon + ' of ' + them.charges);
    if (you.offensives || them.offensives) rows += row('Offensives won', you.offensivesWon + ' of ' + you.offensives, them.offensivesWon + ' of ' + them.offensives);
    rows += row('Points earned', num(stats.earned[mySide]), open ? num(stats.earned[enemySide()]) : hidden);
    let html = '<table class="statTable big"><tr><th></th>' + youEnemyHeads() + '</tr>' + rows + '</table>';
    const exchange = exchangeText(you.men, them.men); if (exchange) html += '<p class="small">' + exchange.replace(/^./, ch => ch.toUpperCase()) + '.</p>';
    const best = stats.ranked[mySide], theirBest = stats.ranked[enemySide()];
    html += '<h3>Your most effective units</h3>' + (best.length ? '<ol class="statUnits">' + best.slice(0, 3).map(unitLine).join('') + '</ol>' : '<p class="small">None of your units has killed anyone yet.</p>');
    if (open && theirBest.length) html += '<h3>The enemy\'s most effective unit</h3><ol class="statUnits">' + unitLine(theirBest[0]) + '</ol>';
    html = forSpectator(html);
    html += '<p class="small">Ranked by men killed, with an army broken worth 500 men, a battery 300, an aircraft 200, an armoured train 100.</p>';
    return html;
  }
  function toggleStats(open) {
    const el = $('stats'); if (!el) return;
    if (open === undefined) open = el.hidden;
    if (open) { $('statsBody').innerHTML = statsHtml(sim.winner !== null); $('statsTitle').textContent = 'Battle stats at ' + Math.floor(sim.time / 60) + ' min ' + (Math.floor(sim.time) % 60) + ' s'; }
    el.hidden = !open; $('statsBtn').setAttribute('aria-expanded', open);
  }
  $('statsBtn').addEventListener('click', () => toggleStats());
  $('statsClose').addEventListener('click', () => toggleStats(false));
