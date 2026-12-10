  // FILE ui/mobile.js : controls for phones and touch screens: the Units drawer, the Queue button (a sticky Shift)
  // and the More menu that holds the header buttons a phone has no room for.
  const phoneLayout = () => matchMedia('(max-width: 720px)').matches;
  // The roster and battle log, which a phone hides, slide over the map from the left.
  function toggleUnits(open) {
    const on = open === undefined ? !document.body.classList.contains('units') : !!open;
    document.body.classList.toggle('units', on);
    $('unitsBtn').setAttribute('aria-pressed', on);
    if (on) refreshRoster();
  }
  // Queue on: a tap adds a stop to the march, queues the next engineer job, and adds a unit to the selection,
  // as holding Shift does with a mouse. It stays on until tapped again.
  function toggleQueue(on) {
    queueMode = on === undefined ? !queueMode : !!on;
    $('queueBtn').setAttribute('aria-pressed', queueMode);
    toast(queueMode ? 'Queue on: taps add stops to a march, queue engineer jobs and add units to the selection.' : 'Queue off.', 'blue');
  }
  function toggleMenu(open) {
    const on = open === undefined ? !document.body.classList.contains('menu') : !!open;
    document.body.classList.toggle('menu', on);
    $('menuBtn').setAttribute('aria-expanded', on);
  }
  $('unitsBtn').addEventListener('click', () => toggleUnits());
  $('queueBtn').addEventListener('click', () => toggleQueue());
  $('menuBtn').addEventListener('click', () => toggleMenu());
  // A choice from the More menu closes it, so the map gets its room back.
  document.querySelectorAll('header .more button, header button.more').forEach(button => { if (button.id !== 'menuBtn') button.addEventListener('click', () => { if (phoneLayout()) toggleMenu(false); }); });
  // Touch screens: the side panel's hints say tap, not click.
  if (matchMedia('(pointer: coarse)').matches) document.querySelectorAll('.sideHead span').forEach(span => { span.textContent = span.textContent.replace('double click', 'double tap').replace('click', 'tap'); });
  if (phoneLayout()) { const hint = document.querySelector('.sideHead span'); if (hint) hint.textContent = 'tap to select and find'; }
