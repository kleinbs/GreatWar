# Sound effects

Made with ElevenLabs sound effects (model `eleven_text_to_sound_v3`), then trimmed, made mono, evened out in loudness
(ffmpeg `loudnorm`) and saved as 64 kbps MP3 (the 8 s rifle loops 48 kbps, scaled by a fixed gain instead of `loudnorm`, which pumped up their quiet background hiss). `build.sh` puts every `*.mp3` here into the page as `window.GAME_SOUNDS`,
named by file name without `.mp3`; `ui/sound.js` plays them. To add a sound, drop the file here and use its name there.

| File | Prompt |
|---|---|
| `rifles-light-1`, `rifles-light-2` | Distant sporadic rifle fire between trenches, occasional scattered shots echoing across a wide battlefield, quiet and sparse, outdoors, no music (8 s loop) |
| `rifles-heavy-1`, `rifles-heavy-2` | Intense massed rifle fire of a WW1 infantry battle, hundreds of rifles firing continuously, dense crackling volleys rolling across an open battlefield at mid distance, no explosions, no music (8 s loop) |
| `artillery-1`, `artillery-2` | Distant WW1 field artillery gun firing, single deep muffled boom rolling across open countryside, low rumble tail |
| `burst-1`, `burst-2` | Distant artillery shell exploding on impact in a muddy field, deep crump, earth and debris thud, short rumbling tail, outdoors |
| `propeller` | Low steady propeller hum of an old biplane engine droning overhead at a distance, soft and constant, no wind gusts (loop) |
| `machine-gun-1` to `machine-gun-3` | A single steady burst from a World War One Vickers machine gun heard from a distance across an open field, rapid even rattle of shots, about two and a half seconds, then stops cleanly. No music, no voices, no explosions, quiet background. (3 s asked; each take came back as a 0.6 to 1.1 s burst, trimmed to 1.0 to 1.5 s with its tail, fixed gain to -3 dB peak, no `loudnorm`. A long burst in the game plays several back to back.) |
| `whistle-1`, `whistle-2` | WW1 officer's trench whistle, two sharp shrill blasts on a metal pea whistle, outdoors in a muddy trench, slight distance |
| `bugle-1`, `bugle-2` | Military brass bugle sounding a short rising charge call, solo bugle outdoors on an open battlefield, slight distance, no drums |
