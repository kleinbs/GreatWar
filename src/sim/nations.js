  // FILE sim/nations.js : the nations a side can fight as, which of them may meet, and the front each meeting belongs to.
  // Only the six great European belligerents (no Ottoman Empire). A battle can only be fought between two nations
  // that really fought each other in the Great War: an Entente nation against a Central Power. Every such pair did:
  // Britain and France sent divisions to the Italian front in 1917-18 and met Austria-Hungary there, and German
  // divisions fought the Italians at Caporetto. The nation does not change the rules yet: it is the flag a side fights
  // under (ui/nations.js draws the flags), and the front picks the ground once each theatre has its own terrain.
  const NATIONS = {
    britain: { id: 'britain', name: 'Britain', adjective: 'British', alliance: 'entente' },
    france: { id: 'france', name: 'France', adjective: 'French', alliance: 'entente' },
    russia: { id: 'russia', name: 'Russia', adjective: 'Russian', alliance: 'entente' },
    italy: { id: 'italy', name: 'Italy', adjective: 'Italian', alliance: 'entente' },
    germany: { id: 'germany', name: 'Germany', adjective: 'German', alliance: 'central' },
    austria: { id: 'austria', name: 'Austria-Hungary', adjective: 'Austro-Hungarian', alliance: 'central' },
  };
  const NATION_ORDER = ['britain', 'germany', 'france', 'austria', 'russia', 'italy'];
  const DEFAULT_NATIONS = ['britain', 'germany'];      // [west, east] when nobody picked
  // (Brian 2026-12-19) A battle is fought on a front, chosen first, and each nation stands on the side of the map it
  // held there: on the Western Front Britain and France hold the west and Germany the east; on the Eastern Front
  // Germany and Austria-Hungary hold the west and Russia the east; on the Italian Front Italy (with the British and
  // French divisions sent in 1917-18) holds the west, Austria-Hungary and Germany the east. Each front grows its own
  // ground (FRONT_LAND in tuning.js); the Italian Front's mountains are still being designed, so for now it uses the
  // standard map (no FRONT_LAND entry).
  const FRONTS = {
    western: { id: 'western', name: 'Western Front', west: ['britain', 'france'], east: ['germany'],
      about: 'France and Flanders: flat farmland, many villages and roads, few woods.' },
    eastern: { id: 'eastern', name: 'Eastern Front', west: ['germany', 'austria'], east: ['russia'],
      about: 'Poland and Galicia: wide, empty country with big forests, marshes and few roads.' },
    italian: { id: 'italian', name: 'Italian Front', west: ['italy', 'britain', 'france'], east: ['austria', 'germany'],
      about: 'The Alps and the Isonzo. Mountain ground is still being designed: for now this front uses the standard map.' },
  };
  const FRONT_ORDER = ['western', 'eastern', 'italian'];
  const DEFAULT_FRONT = 'western';
  // The time of year a battle is fought in. It is kept with the battle (sim.month) ready for snow, rain and mud;
  // it changes nothing yet.
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DEFAULT_MONTH = 7;
  const seasonOf = month => ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'][(month - 1) % 12] || '';
  const frontFrom = value => Object.prototype.hasOwnProperty.call(FRONTS, value) ? value : null;
  const monthFrom = value => Number.isInteger(+value) && +value >= 1 && +value <= 12 && String(value).trim() !== '' ? +value : null;
  // Which side of the map a nation holds on a front: 0 west, 1 east, -1 if it did not fight there.
  function sideOnFront(front, nation) {
    const place = FRONTS[front]; if (!place) return -1;
    return place.west.includes(nation) ? 0 : place.east.includes(nation) ? 1 : -1;
  }
  // Every nation that fought on a front, in the order the game lists them.
  const nationsOnFront = front => NATION_ORDER.filter(nation => sideOnFront(front, nation) >= 0);
  function canFight(nation, other) {
    const first = NATIONS[nation], second = NATIONS[other];
    return !!(first && second && first.alliance !== second.alliance);
  }
  // The nations a nation fought, in the order the game lists them; on a front, only those across the map from it there.
  const foesOf = (nation, front) => NATION_ORDER.filter(other => canFight(nation, other) && (!front || sideOnFront(front, other) === 1 - sideOnFront(front, nation)));
  function frontOf(nation, other) {
    if (!canFight(nation, other)) return null;
    const pair = [nation, other];
    if (pair.includes('russia')) return 'eastern';
    if (pair.includes('italy') || pair.includes('austria')) return 'italian';
    return 'western';
  }
  // [west, east] nation ids, if they are two real nations that fought each other, each on its own side of the front
  // (the front they usually met on when none is given); else null.
  function nationsFrom(list, front) {
    if (!Array.isArray(list) || list.length !== 2) return null;
    const [west, east] = list.map(String);
    if (!canFight(west, east)) return null;
    const where = frontFrom(front) || frontOf(west, east);
    return sideOnFront(where, west) === 0 && sideOnFront(where, east) === 1 ? [west, east] : null;
  }
  // The usual pair on a front: its first nation in the west against its first in the east.
  const frontNations = front => FRONTS[front] ? [FRONTS[front].west[0], FRONTS[front].east[0]] : DEFAULT_NATIONS.slice();
  // A whole battle setup put right: { front, nations: [west, east], month }. Anything missing or wrong falls back:
  // the front to the one the nations met on, the nations to the front's usual pair, the month to July.
  function battleFrom(wanted) {
    wanted = wanted || {};
    const asked = Array.isArray(wanted.nations) && wanted.nations.length === 2 ? wanted.nations.map(String) : null;
    const front = frontFrom(wanted.front) || (asked && canFight(asked[0], asked[1]) ? frontOf(asked[0], asked[1]) : null) || DEFAULT_FRONT;
    return { front, nations: nationsFrom(asked, front) || frontNations(front), month: monthFrom(wanted.month) || DEFAULT_MONTH };
  }
