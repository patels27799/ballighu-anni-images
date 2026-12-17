# My Travel Story 2025–2026: a procedural cinematic Instagram Reel

An 89-second **vertical 9:16 (1080×1920) 30 fps** cinematic Instagram Reel of the flights from June 2025 to December 2026, generated
**entirely from code**. There are no photographs, stock footage, downloaded videos, samples or recordings.
Every pixel is rendered by custom WebGL shaders, and every sound is synthesized from oscillators and noise.

| | |
|---|---|
| Reel | `output/MY_TRAVEL_STORY_2025_2026.mp4` (H.264 High, 1080×1920, 30 fps, AAC 256k, −14 LUFS) |
| Reel with nasheed | `output/MY_JOURNEY_WITH_NASHEED.mp4` (same video stream, original a-cappella Arabic nasheed) |
| For Instagram music | `output/MY_JOURNEY_FOR_INSTAGRAM_MUSIC.mp4`: same video with only soft flight sound effects, ready for a track added in Instagram |
| Length | 88.8 s, 2,664 frames (rendered at 1440×2560 and downscaled with Lanczos for clean edges) |

## Story structure (chronological)

| Chapter | Flights | Scenes |
|---|---|---|
| Opening | — | Sunrise over Earth's limb · *MY TRAVEL STORY · 2025 — 2026* |
| Prologue · Mumbai · Manchester | BOM→MAN 11 Jun 2025 | Whole-globe route from India to England · golden-hour landing at Manchester |
| 1 · Málaga | MAN→AGP 16 May 2026 · AGP→MAN 20 May 2026 | Globe route · Manchester takeoff · Málaga sunset landing · return arc |
| 2 · Istanbul | MAN→IST 12 Jun 2026 · IST→MAN 17 Jun 2026 | Low globe pass · golden landing beside the Bosphorus, bridge, domes and minarets · return arc |
| 3 · Istanbul · Autumn | MAN→IST 29 Sep 2026 · IST→MAN 4 Oct 2026 | Sunset cruise above the clouds · night arrival over the lit city · return arc |
| 4 · Tirana | MAN→TIA 10 Oct 2026 · TIA→MAN 14 Oct 2026 | Globe route · afternoon landing among colourful Balkan blocks and mountains · return arc |
| 5 · Reykjavík | MAN→KEF 16 Oct 2026 · KEF→MAN 18 Oct 2026 | Cruise beneath the aurora · aurora landing with Nordic houses, basalt-step church, mountains and glacier · return arc |
| 6 · Glasgow · Mumbai | GLA→LHR→BOM 17 Dec 2026 | Scotland from above · Glasgow highland takeoff · futuristic Heathrow night landing (connecting) · chase over the night-time Earth · Mumbai sunrise landing · *RETURNING HOME · MUMBAI — INDIA* · all routes · *JUNE 2025 — The journey began · 2026 — Countless destinations, unforgettable memories · And the adventure continues...* |

Every flight shows the **departure city and code, destination city and code, and the flight date**.
All typography stays inside Instagram's safe zones. On-screen times, routes and audio cues all come from one shot list, `src/timeline.js`.

## How it works

```
src/timeline.js   master shot list (durations, transitions, params) shared by video and audio
src/geo.js        airports, lat/lon ↔ 3-D, great circles
src/earth.js      procedural globe: Natural Earth vector coastlines/borders rasterised in-browser
                  (public-domain vector data, not imagery) + shaders for ocean glint, night city lights,
                  domain-warped clouds, analytic limb scattering; glowing route tubes; pulsing markers
src/aircraft.js   procedural wide-body airliner: lofted fuselage, NACA-profile swept wings with raked tips,
                  engines, gear, painted navy/gold livery, nav/strobe/beacon/landing lights
src/world.js      procedural airports and cities: runway markings and approach lights, terminals,
                  instanced skylines with window shaders, water with sky reflections and sun glitter,
                  ridged mountains, and per-city landmarks (Bosphorus bridge, mosques, Queen's-Necklace
                  lights, sea-link bridge, Armadillo shells, Shard-like spire, basalt church, pyramid…)
src/sky.js        time-of-day presets + sky shader (sun, haze, cirrus, stars, moon, aurora curtains)
src/cruise.js     above-the-clouds scene: stylised planet radius so Earth's curvature reads on camera
src/director.js   choreography: globe camera moves, takeoff/landing kinematics, cruise rigs, typography
src/post.js       HDR pipeline: dissolves, 3-level bloom, ACES, navy-shadow/gold-highlight grade,
                  chromatic aberration, vignette, film grain
src/overlay.js    premium typography (Cormorant Garamond + Montserrat, OFL fonts)
audio/synth.py    original score + sound design (numpy/scipy), synced to the timeline
scripts/          build (esbuild) · render (headless Chromium, deterministic frame clock) · encode (FFmpeg)
```

Animation easing uses **GSAP** curves, evaluated deterministically per frame. Rendering is not real-time:
each frame `f` is rendered at time `f/30`, so the film is frame-exact and never drops frames.
There is no React. A headless deterministic renderer has no UI state to manage, so `director.js` acts as the scene manager.
Blender was not available, so all geometry is generated in JavaScript.

### Soundtrack (all synthesized)
Detuned-saw string ensemble, a partial-synthesis piano, bells, sub-bass drone, booms and timpani, in D major / B minor with a
build towards Mumbai. The sound design includes turbofan roar, fan whine with Doppler, lift-off whooshes, tyre chirps, reverse
thrust, cabin drone, an original three-tone "announcement" chime, transition whooshes and a sea ambience for Mumbai. A synthetic
convolution reverb and ducking are used, and the encode normalises the master to −14 LUFS (Instagram's loudness) with a −1.5 dBTP ceiling.

### Nasheed version (vocals only)
`audio/nasheed/nasheed.py` composes and sings an original Arabic nasheed, «رحلة الشكر» (The Journey of Gratitude). It uses the free MBROLA Arabic diphone
voices: a lead voice, harmony voices in thirds, sixths and octaves, and wordless "mm-ooh/aah" choir pads, in maqam Nahawand on D. It has no instruments.
Each lyric line is timed to its scene: the homecoming line «عُدْنَا إِلَى الدِّيَارْ» peaks at the Mumbai touchdown, and «وَالْحَمْدُ لِلّٰهْ» sits under
the RETURNING HOME title. The film's engines, whooshes and chimes stay underneath, about 10 dB below the voice.
Lyrics, translation, timing and the voice licence are in `audio/nasheed/lyrics.md`.

```bash
sudo apt-get install mbrola mbrola-ar1 mbrola-ar2
python3 audio/synth.py              # also writes the sound-design stem audio/stems/fx.wav
python3 audio/nasheed/nasheed.py    # -> audio/nasheed/nasheed_mix.wav
bash scripts/encode_nasheed.sh      # copies the video stream untouched, adds the nasheed (-14 LUFS)
```

### Using your own nasheed recording
`bash scripts/add_track.sh <audio file> [start offset s] [fx dB | off]` puts a track you have the rights to under the reel. The video is copied untouched,
the track is trimmed to 88.8 s with a 1.5 s fade in and 3.5 s fade out at −14 LUFS, and the flight sound effects can sit underneath (default −24 dB, or `off`).
Output: `output/MY_JOURNEY_WITH_NASHEED.mp4` (any previous file is kept as `_previous.mp4`).

## Rebuild from scratch

Requirements: Node 18+, Python 3 with numpy and scipy, FFmpeg, Playwright with Chromium (no GPU needed; uses SwiftShader).

```bash
npm install
pip install numpy scipy
bash scripts/render_all.sh          # build → render 2,664 frames at 1440×2560 (resumable) → synth audio → encode
```

Quick preview stills: `node scripts/render.mjs --w 540 --h 960 --out /tmp/prev --frames 300,900,2400 --force`.
On a 4-core CPU with software WebGL, the full render takes about 15 minutes. Passing a landscape `--w/--h` still works for the camera,
but the typography is laid out for 9:16.
