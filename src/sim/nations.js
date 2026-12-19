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
  // The front where two nations met. Each will get its own ground later; for now every front uses the same map.
  const FRONTS = {
    western: 'Western Front', eastern: 'Eastern Front', italian: 'Italian Front',
  };
  function canFight(nation, other) {
    const first = NATIONS[nation], second = NATIONS[other];
    return !!(first && second && first.alliance !== second.alliance);
  }
  // The nations a nation fought, in the order the game lists them.
  const foesOf = nation => NATION_ORDER.filter(other => canFight(nation, other));
  function frontOf(nation, other) {
    if (!canFight(nation, other)) return null;
    const pair = [nation, other];
    if (pair.includes('russia')) return 'eastern';
    if (pair.includes('italy') || pair.includes('austria')) return 'italian';
    return 'western';
  }
  // [west, east] nation ids, if they are two real nations that fought each other; else null.
  function nationsFrom(list) {
    if (!Array.isArray(list) || list.length !== 2) return null;
    const [west, east] = list.map(String);
    return canFight(west, east) ? [west, east] : null;
  }
