  // FILE ui/sound.js : quiet battle sounds (rifles, guns, shell bursts, aircraft, whistles, bugles) and the sound control.
  /* ---------- sound ----------
   * The recordings are in src/sounds/ (made with ElevenLabs sound effects); build.sh puts them in the page as
   * window.GAME_SOUNDS, so the game stays one file. Only what you can see makes a sound: units in sight on the
   * part of the map on screen and a little way beyond it. Rifle fire is a bed of many rifles, not single shots (Brian
   * 12-17): a few scattered shots while lines only trade fire, and heavy massed fire wherever an attack is going in. The further a sound is from where the camera looks (the middle
   * of the screen, and how far you are zoomed out), the quieter and more muffled it is, as if heard from further away.
   * Browsers allow sound only after a click or key press, so nothing plays until the player's first one.
   * Sound only reads the battle; it never changes it. */
  const SOUND = {
    volume: 0.4,               // starting volume, 0 to 1 (the slider)
    rifleLightGain: 0.22,      // loudness of the scattered fire bed when armies only trade fire (it is mostly quiet anyway)
    rifleHeavyGain: 0.3,       // loudness of the massed fire bed when an attack is going in
    rifleHeavyArmies: 2,       // this many attacking armies (charging, or fired on by chargers) heard nearby give the full heavy bed
    gunGain: 0.16,             // loudness of one gun firing
    burstGain: 0.2,            // loudness of one shell landing
    burstMaxPerSecond: 5,
    planeGain: 0.08,           // loudness of the propeller hum for one aircraft
    whistleGain: 0.3,          // loudness of the officer's whistle when men go over the top from a trench
    bugleGain: 0.26,           // loudness of the bugle when an army charges in the open
    callsMaxPerSecond: 3,      // whistles and bugles: at most this many a second (zero hour sends many at once)
    machineGunGain: 0.14,      // loudness of one machine gun burst from a trench's gun pit
    machineGunsMaxPerSecond: 4,   // at most this many machine gun clips start a second, ground and air together (an attack sets every pit firing)
    machineGunClip: [0.55, 0.8],  // real seconds between clips while one pit's long burst goes on (each clip is 0.6 to 1.1 s of rounds)
    planeGunGain: 0.1,         // loudness of an aircraft's guns firing (dogfight or strafing)
    planeGunGap: [0.7, 2.0],   // seconds of battle time between an aircraft's bursts while it keeps firing
    planeGunBurst: [0.5, 1.1], // and how long each burst lasts
    maxVoices: 12,             // at most this many sounds playing at once
    hearScreens: 1.5,          // sounds this far from the middle of the screen (1 = the screen's corner) are not heard
    farFalloff: 3,             // how fast sounds fade with distance: loudness = 1 / (1 + farFalloff x distance squared)
    closeTone: 14000,          // the brightest a sound gets (Hz, low-pass cutoff) right under the camera, zoomed in
    farTone: 0.18,             // each step of distance keeps this share of the brightness: far sounds are dull thuds
  };
  const soundSettingsKey = 'eoti-sound';
  const soundSettings = (() => {
    try { const saved = JSON.parse(localStorage.getItem(soundSettingsKey)); if (saved && typeof saved.volume === 'number') return { volume: Math.max(0, Math.min(1, saved.volume)), muted: !!saved.muted }; } catch (error) { /* private browsing: defaults */ }
    return { volume: SOUND.volume, muted: false };
  })();
  const saveSoundSettings = () => { try { localStorage.setItem(soundSettingsKey, JSON.stringify(soundSettings)); } catch (error) { /* not saved */ } };

  let audio = null;          // { context, master, rifleBus, rifleFilter, gunBus, burstFilter, planeBus, planeFilter, hums, buffers }
  let voices = 0;
  const soundState = { burstsThisSecond: 0, callsThisSecond: 0, chargesHeard: new Set(), secondStart: 0, lastTime: null, impactCursor: 0, shellsHeard: new Map(), gunNext: new Map(), machineGunsThisSecond: 0, pitBurstsHeard: new Map(), planeGunNext: new Map() };

  function startAudio() {
    if (audio || !window.GAME_SOUNDS) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext; if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const master = context.createGain(); master.gain.value = soundSettings.muted ? 0 : soundSettings.volume;
    const limiter = context.createDynamicsCompressor(); limiter.threshold.value = -14; limiter.ratio.value = 6;
    master.connect(limiter); limiter.connect(context.destination);
    const bus = (filterType, frequency) => {
      const gain = context.createGain(); let filter = null;
      if (filterType) { filter = context.createBiquadFilter(); filter.type = filterType; filter.frequency.value = frequency; gain.connect(filter); filter.connect(master); } else gain.connect(master);
      return { gain, filter };
    };
    const rifle = bus(), gun = bus(), burst = bus(), call = bus(), plane = bus('lowpass', 650);
    audio = { context, master, rifleBus: rifle.gain, gunBus: gun.gain, burstBus: burst.gain, callBus: call.gain, planeBus: plane.gain, planeFilter: plane.filter, hums: [], rifleBeds: {}, buffers: {} };
    for (const [name, dataUrl] of Object.entries(window.GAME_SOUNDS)) {
      const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), character => character.charCodeAt(0));
      // The callback form: older iPhone Safari has no promise form of decodeAudioData.
      context.decodeAudioData(bytes.buffer, buffer => { audio.buffers[name] = buffer; if (name === 'propeller') startHums(); if (name.startsWith('rifles-')) startRifleBed(name); }, () => {});
    }
  }
  // The propeller hum: two copies of the loop, a little apart in pitch, faded in and out by how many aircraft are on screen.
  function startHums() {
    const buffer = audio.buffers.propeller; if (!buffer || audio.hums.length) return;
    for (const [rate, offset] of [[0.8, 0], [0.87, buffer.duration * 0.45]]) {
      const source = audio.context.createBufferSource(); source.buffer = buffer; source.loop = true;
      source.loopStart = 0.05; source.loopEnd = buffer.duration - 0.05;    // past the encoder's silence at each end: no click
      source.playbackRate.value = rate;
      const gain = audio.context.createGain(); gain.gain.value = 0;
      const panner = audio.context.createStereoPanner ? audio.context.createStereoPanner() : null;
      source.connect(gain); if (panner) { gain.connect(panner); panner.connect(audio.planeBus); } else gain.connect(audio.planeBus);
      source.start(0, offset); audio.hums.push({ source, gain, panner, rate });
    }
  }
  // Rifle fire: four looping beds that always run, faded in and out. 'light' (two sparse takes, a few shots now and then)
  // for lines trading fire; 'heavy' (two dense takes, laid over each other at different points so the gaps in one are
  // filled by the other) for an attack. Each has its own muffling filter and pan, set from the armies heard.
  function startRifleBed(name) {
    const buffer = audio.buffers[name], kind = name.includes('heavy') ? 'heavy' : 'light';
    const context = audio.context, source = context.createBufferSource(); source.buffer = buffer; source.loop = true;
    source.loopStart = 0.05; source.loopEnd = buffer.duration - 0.05;
    source.playbackRate.value = 0.96 + Math.random() * 0.08;
    const tone = context.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 4000;
    const gain = context.createGain(); gain.gain.value = 0;
    const panner = context.createStereoPanner ? context.createStereoPanner() : null;
    source.connect(tone); tone.connect(gain); if (panner) { gain.connect(panner); panner.connect(audio.rifleBus); } else gain.connect(audio.rifleBus);
    source.start(0, Math.random() * buffer.duration);
    (audio.rifleBeds[kind] = audio.rifleBeds[kind] || []).push({ source, tone, gain, panner });
  }
  // Browsers start sound only from a click, tap or key press. iPhones are the strictest (12-17, no sound on Brian's phone):
  // - only touchend and click count as a tap there, not touchstart or pointerdown, so every one of them unlocks;
  // - the context must be resumed, and a sound started, inside that tap: a one-sample silent sound does it;
  // - an iPhone on silent mutes web audio unless the page asks to be heard like a media player (audioSession 'playback',
  //   Safari 17 and later). With Sound off it goes back to 'ambient', so the game never interrupts the player's music then.
  function setAudioSession() {
    try { if (navigator.audioSession) navigator.audioSession.type = soundSettings.muted ? 'ambient' : 'playback'; } catch (error) { /* older browsers */ }
  }
  function unlockAudio() {
    setAudioSession(); startAudio(); if (!audio || document.hidden) return;
    if (audio.context.state !== 'running') audio.context.resume().catch(() => {});
    if (!audio.unlocked) {
      const silence = audio.context.createBufferSource(); silence.buffer = audio.context.createBuffer(1, 1, 22050);
      silence.connect(audio.context.destination); silence.start(0); audio.unlocked = true;
    }
  }
  for (const type of ['touchend', 'click', 'pointerdown', 'pointerup', 'keydown']) window.addEventListener(type, unlockAudio, { capture: true, passive: true });
  // Hidden tab: silence. Back again: carry on (an iPhone may also have 'interrupted' it, for a call; the next tap resumes it).
  document.addEventListener('visibilitychange', () => { if (!audio) return; if (document.hidden) audio.context.suspend(); else audio.context.resume().catch(() => {}); });

  // How a sound at (x, y) is heard from the camera: null when too far, else its loudness (0 to 1) and brightness (Hz).
  // Distance counts both how far it is from the middle of the screen and how far the camera is zoomed out.
  function hearing(x, y) {
    const point = toScreen(x, y), halfDiagonal = Math.hypot(viewWidth, viewHeight) / 2 || 1;
    const offCentre = Math.hypot(point.x - viewWidth / 2, point.y - viewHeight / 2) / halfDiagonal;
    if (offCentre > SOUND.hearScreens) return null;
    const away = offCentre * 0.7 + (1 - soundNearness()) * 0.4;   // zoomed right out (as on a phone) is still clearly heard
    return { gain: 1 / (1 + SOUND.farFalloff * away * away), tone: Math.max(400, SOUND.closeTone * Math.pow(SOUND.farTone, away)) };
  }
  // One sound: a random take, its pitch and loudness varied a little so no two shots sound the same.
  // length (seconds, optional) cuts the sound short with a quick fade: a machine gun burst lasts as long as the burst drawn.
  function playSound(names, bus, x, y, gain, rate, toneScale, pitchVariation, length) {
    const heard = audio && voices < SOUND.maxVoices && hearing(x, y); if (!heard) return;
    const takes = names.map(name => audio.buffers[name]).filter(Boolean); if (!takes.length) return;
    const context = audio.context, source = context.createBufferSource();
    source.buffer = takes[Math.floor(Math.random() * takes.length)];
    const variation = pitchVariation === undefined ? 0.1 : pitchVariation; source.playbackRate.value = rate * (1 - variation + Math.random() * variation * 2);
    const tone = context.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = heard.tone * (toneScale || 1);
    const level = context.createGain(); level.gain.value = gain * heard.gain * (0.65 + Math.random() * 0.35);
    source.connect(tone); tone.connect(level);
    const panner = context.createStereoPanner ? context.createStereoPanner() : null;
    if (panner) { panner.pan.value = soundPan(x); level.connect(panner); panner.connect(bus); } else level.connect(bus);
    voices++; source.onended = () => { voices--; source.disconnect(); };
    const startAt = context.currentTime + Math.random() * 0.04; source.start(startAt);
    if (length) { level.gain.setTargetAtTime(0, startAt + length, 0.04); source.stop(startAt + length + 0.3); }
  }
  const soundPan = x => Math.max(-0.7, Math.min(0.7, ((x - cam.x) * cam.scale / Math.max(1, viewWidth / 2)) * 0.7));
  // How near the battle sounds: 0 zoomed right out over the whole map, 1 zoomed well in.
  const soundNearness = () => { const fitScale = Math.min(viewWidth / C.W, viewHeight / C.H) || 0.3; return Math.max(0, Math.min(1, (cam.scale / fitScale - 1) / 3)); };

  function updateSound() {
    if (!audio || !sim) return;
    const now = audio.context.currentTime;
    audio.master.gain.setTargetAtTime(soundSettings.muted ? 0 : soundSettings.volume, now, 0.05);
    const running = started && !paused && sim.winner === null && $('intro').hidden;
    const battleTime = sim.time, step = soundState.lastTime === null ? 0 : battleTime - soundState.lastTime;
    soundState.lastTime = battleTime;
    if (sim.impacts.length < soundState.impactCursor || step < 0) { soundState.impactCursor = sim.impacts.length; soundState.shellsHeard.clear(); soundState.gunNext.clear(); soundState.chargesHeard.clear(); soundState.pitBurstsHeard.clear(); soundState.planeGunNext.clear(); }   // a new battle
    if (performance.now() - soundState.secondStart > 1000) { soundState.secondStart = performance.now(); soundState.burstsThisSecond = 0; soundState.callsThisSecond = 0; soundState.machineGunsThisSecond = 0; }

    // Planes: the hum follows how many are in the air nearby and how near the nearest is, and leans toward them.
    let planesHeard = 0, planesX = 0, nearest = null;
    if (running) for (const plane of sim.planes) if (plane.alive && plane.state !== 'landed' && shown(plane)) {
      const heard = hearing(plane.x, plane.y); if (!heard) continue;
      planesHeard++; planesX += plane.x; if (!nearest || heard.gain > nearest.gain) nearest = heard;
    }
    if (nearest) audio.planeFilter.frequency.setTargetAtTime(Math.min(650, nearest.tone * 0.25), now, 0.5);
    audio.hums.forEach((hum, i) => {
      const level = planesHeard > i ? SOUND.planeGain * nearest.gain * (i ? 0.7 : 1) * (planesHeard > 2 && i ? 1.3 : 1) : 0;
      hum.gain.gain.setTargetAtTime(level, now, 0.6);
      hum.source.playbackRate.setTargetAtTime(hum.rate * (1 + 0.02 * Math.sin(now * 0.7 + i * 2)), now, 0.5);   // a slow drift, as an engine does
      if (hum.panner && planesHeard) hum.panner.pan.setTargetAtTime(soundPan(planesX / planesHeard), now, 0.4);
    });
    if (!running) for (const beds of Object.values(audio.rifleBeds)) beds.forEach(bed => bed.gain.gain.setTargetAtTime(0, now, 0.3));   // paused: the guns fall silent
    if (!running || step <= 0 || step > 2) { soundState.impactCursor = sim.impacts.length; return; }

    // A charge starting: an officer's whistle when an assault party goes over the top from a trench (an assault party
    // has a parent army; an enemy one shows only by its name), a bugle when a whole army charges in the open.
    for (const army of sim.armies) {
      if (!army.charge) { soundState.chargesHeard.delete(army.id); continue; }
      if (soundState.chargesHeard.has(army.id) || !army.alive) continue;
      soundState.chargesHeard.add(army.id);
      if (soundState.callsThisSecond >= SOUND.callsMaxPerSecond || !army.dots.length || !shown(army)) continue;
      soundState.callsThisSecond++;
      const overTheTop = army.parent != null || / assault$/.test(army.name || '');
      playSound(overTheTop ? ['whistle-1', 'whistle-2'] : ['bugle-1', 'bugle-2'], audio.callBus, army.x, army.y, overTheTop ? SOUND.whistleGain : SOUND.bugleGain, 1, 1, 0.03);   // a whistle or bugle keeps its note
    }

    // Rifle fire. An army is attacking when it is charging, or fighting chargers (an assault party, or an army one is
    // charging at). Each kind of fire is as loud as its nearest armies are heard, and leans and dulls the same way.
    const firing = sim.armies.filter(army => army.alive && army.firing && army.dots.length && shown(army));
    const charging = sim.armies.filter(army => army.alive && army.charge && army.dots.length);
    const attacked = new Set(); for (const army of charging) for (const target of army.targets || []) attacked.add(target.id);
    const fire = { light: { level: 0, x: 0, weight: 0, tone: 400 }, heavy: { level: 0, x: 0, weight: 0, tone: 400 } };
    for (const army of new Set([...firing, ...charging.filter(shown)])) {
      const heard = hearing(army.x, army.y); if (!heard) continue;
      const kind = army.charge || attacked.has(army.id) || (army.targets || []).some(target => charging.some(other => other.id === target.id)) ? 'heavy' : 'light';
      const into = fire[kind]; into.level += heard.gain; into.x += army.x * heard.gain; into.weight += heard.gain; into.tone = Math.max(into.tone, heard.tone);
    }
    for (const kind of ['light', 'heavy']) {
      const into = fire[kind], beds = audio.rifleBeds[kind] || [];
      const level = kind === 'heavy' ? SOUND.rifleHeavyGain * Math.min(1, into.level / SOUND.rifleHeavyArmies) : SOUND.rifleLightGain * Math.min(1, Math.sqrt(into.level));
      beds.forEach(bed => {
        bed.gain.gain.setTargetAtTime(level, now, kind === 'heavy' ? 0.5 : 1.2);   // an attack swells in quickly; the quiet front drifts
        bed.tone.frequency.setTargetAtTime(Math.min(9000, into.tone), now, 0.4);
        if (bed.panner && into.weight) bed.panner.pan.setTargetAtTime(soundPan(into.x / into.weight), now, 0.5);
      });
    }

    // Guns firing. Your own shells say exactly when they left; an enemy battery in sight fires about as often as its reload.
    for (const shell of sim.shells) {
      if (shell.x0 == null || shell.t0 == null) continue;
      const key = shell.t0 + ':' + shell.x0 + ':' + shell.y0;
      if (soundState.shellsHeard.has(key)) continue;
      soundState.shellsHeard.set(key, shell.t0);
      if (battleTime - shell.t0 < 0.6) playSound(['artillery-1', 'artillery-2'], audio.gunBus, shell.x0, shell.y0, SOUND.gunGain, 1);
    }
    for (const [key, t0] of soundState.shellsHeard) if (battleTime - t0 > 30) soundState.shellsHeard.delete(key);
    for (const gun of sim.guns) {
      if (gun.side === mySide || !gun.alive || !gun.firing || gun.state !== 'deployed' || !shown(gun) || !hearing(gun.x, gun.y)) { soundState.gunNext.delete(gun.id); continue; }
      const reload = C.GUN_RELOAD * (Sim.storming && Sim.storming(sim, gun) ? C.STORM_RELOAD : 1);
      if (!soundState.gunNext.has(gun.id)) soundState.gunNext.set(gun.id, battleTime + Math.random() * reload);
      if (battleTime >= soundState.gunNext.get(gun.id)) {
        soundState.gunNext.set(gun.id, battleTime + reload * (0.8 + Math.random() * 0.4));
        playSound(['artillery-1', 'artillery-2'], audio.gunBus, gun.x, gun.y, SOUND.gunGain, 1);
      }
    }

    // Machine guns in a trench: each burst the gun pits draw (ui/machine-guns.js times them, only for armies you can
    // see) is heard from its pit for as long as it lasts: the clips are short bursts of about ten rounds, so a long
    // burst is several of them back to back. Long bursts when the enemy comes over the top, odd short sweeps between
    // quiet trenches.
    const machineGuns = ['machine-gun-1', 'machine-gun-2', 'machine-gun-3'], realSecond = SPEEDS[speedIndex];
    for (const [armyId, timers] of gunPitTimers) {
      const army = sim.armies.find(other => other.id === armyId);
      if (!army || !army.alive || !shown(army) || !Sim.gunsInTrench(army)) continue;
      let pits = null;
      timers.forEach((timer, i) => {
        const key = armyId + ':' + i, next = soundState.pitBurstsHeard.get(key);
        if (timer.start < 0 || battleTime < timer.start || battleTime >= timer.until) return;
        if (next && next.start === timer.start && battleTime < next.at) return;
        soundState.pitBurstsHeard.set(key, { start: timer.start, at: battleTime + (SOUND.machineGunClip[0] + Math.random() * (SOUND.machineGunClip[1] - SOUND.machineGunClip[0])) * realSecond });
        if (soundState.machineGunsThisSecond >= SOUND.machineGunsMaxPerSecond) return;
        pits = pits || gunPits(army); const pit = pits[i]; if (!pit) return;
        soundState.machineGunsThisSecond++;
        playSound(machineGuns, audio.gunBus, pit.x, pit.y, SOUND.machineGunGain * (timer.heavy ? 1.15 : 1), 1, 1, 0.06, (timer.until - battleTime) / realSecond + 0.15);
      });
    }
    for (const [key, heard] of soundState.pitBurstsHeard) if (battleTime - heard.start > 10) soundState.pitBurstsHeard.delete(key);
    // Aircraft guns: a plane firing (at another plane, or strafing the ground) rattles off short bursts.
    for (const plane of sim.planes) {
      if (!plane.alive || !plane.firing || plane.state === 'landed' || !shown(plane)) { soundState.planeGunNext.delete(plane.id); continue; }
      const next = soundState.planeGunNext.get(plane.id);
      if (next !== undefined && battleTime < next) continue;
      const [gapLow, gapHigh] = SOUND.planeGunGap, [burstLow, burstHigh] = SOUND.planeGunBurst, burst = burstLow + Math.random() * (burstHigh - burstLow);
      soundState.planeGunNext.set(plane.id, battleTime + burst + gapLow + Math.random() * (gapHigh - gapLow));
      if (next === undefined && Math.random() < 0.5) continue;   // not every plane opens fire the instant it starts
      if (soundState.machineGunsThisSecond >= SOUND.machineGunsMaxPerSecond) continue;
      soundState.machineGunsThisSecond++;
      playSound(machineGuns, audio.gunBus, plane.x, plane.y, SOUND.planeGunGain, 1.12, 0.8, 0.06, burst / realSecond + 0.15);   // a little quicker: lighter guns
    }

    // Shells landing (and aircraft crashing) where you can see: their own explosion, a deep crump.
    for (; soundState.impactCursor < sim.impacts.length; soundState.impactCursor++) {
      const impact = sim.impacts[soundState.impactCursor], age = battleTime - impact.t;
      if (age < 0 || age > 1 || !canSee(impact.x, impact.y) || !hearing(impact.x, impact.y) || soundState.burstsThisSecond >= SOUND.burstMaxPerSecond) continue;
      soundState.burstsThisSecond++;
      playSound(['burst-1', 'burst-2'], audio.burstBus, impact.x, impact.y, SOUND.burstGain * (impact.crash ? 1.3 : 1), 1, 0.6);
    }
  }

  // The control in the header: a speaker button (mute) and a volume slider. L mutes too.
  function refreshSoundControl() {
    const button = $('soundBtn'); if (!button) return;
    button.textContent = soundSettings.muted ? 'Sound off' : 'Sound on';
    button.setAttribute('aria-pressed', String(!soundSettings.muted));
    $('soundVolume').value = Math.round(soundSettings.volume * 100);
  }
  function toggleMute(muted) {
    soundSettings.muted = muted === undefined ? !soundSettings.muted : muted;
    if (!soundSettings.muted && soundSettings.volume === 0) soundSettings.volume = SOUND.volume;
    saveSoundSettings(); refreshSoundControl(); unlockAudio();
  }
  if ($('soundBtn')) {
    $('soundBtn').addEventListener('click', () => toggleMute());
    $('soundVolume').addEventListener('input', event => { soundSettings.volume = Number(event.target.value) / 100; soundSettings.muted = soundSettings.volume === 0; saveSoundSettings(); refreshSoundControl(); setAudioSession(); });
    $('soundVolume').addEventListener('change', event => event.target.blur());   // give the keys back to the battle
    refreshSoundControl();
  }
