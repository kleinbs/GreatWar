# Sound effects

Made with ElevenLabs sound effects (model `eleven_text_to_sound_v3`), then trimmed, made mono, evened out in loudness
(ffmpeg `loudnorm`) and saved as 64 kbps MP3. `build.sh` puts every `*.mp3` here into the page as `window.GAME_SOUNDS`,
named by file name without `.mp3`; `ui/sound.js` plays them. To add a sound, drop the file here and use its name there.

| File | Prompt |
|---|---|
| `rifle-1` to `rifle-4` | Distant scattered bolt-action rifle fire, a few dry cracks echoing across an open field, outdoors, no music |
| `artillery-1`, `artillery-2` | Distant WW1 field artillery gun firing, single deep muffled boom rolling across open countryside, low rumble tail |
| `burst-1`, `burst-2` | Distant artillery shell exploding on impact in a muddy field, deep crump, earth and debris thud, short rumbling tail, outdoors |
| `propeller` | Low steady propeller hum of an old biplane engine droning overhead at a distance, soft and constant, no wind gusts (loop) |
| `whistle-1`, `whistle-2` | WW1 officer's trench whistle, two sharp shrill blasts on a metal pea whistle, outdoors in a muddy trench, slight distance |
| `bugle-1`, `bugle-2` | Military brass bugle sounding a short rising charge call, solo bugle outdoors on an open battlefield, slight distance, no drums |
