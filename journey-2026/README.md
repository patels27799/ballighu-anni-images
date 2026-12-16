# My Journey Through 2026 — a procedural cinematic flight film

A 2 min 57 s, **4K UHD (3840×2160) 30 fps** cinematic travel film of the 2026 flight itinerary,
generated **entirely from code**. There are no photographs, stock footage, downloaded videos, samples or recordings.
Every pixel is rendered by custom WebGL shaders, and every sound is synthesized from oscillators and noise.

| | |
|---|---|
| Final film | `output/my-journey-2026-4k.mp4` (H.264 High, 3840×2160, 30 fps, AAC 320k) |
| Web/phone copy | `output/my-journey-2026-1080p.mp4` |
| Length | 176.6 s, 5,298 frames |

## Story structure

| Chapter | Flights | Scenes |
|---|---|---|
| Opening | — | Sunrise over Earth's limb · *MY JOURNEY THROUGH 2026* |
| 1 · Mumbai · Manchester | BOM→MAN 11 Jun 2025 · MAN→AGP 16 May · AGP→MAN 20 May | Globe route · golden-hour landing at MAN · takeoff · cruise · Málaga sunset landing · return arc |
| 2 · Istanbul | MAN→IST 12 Jun · IST→MAN 17 Jun | Chase-cam takeoff · golden cruise · landing beside the Bosphorus with a suspension bridge, domes and minarets |
| 3 · Istanbul · Autumn | MAN→IST 29 Sep · IST→MAN 4 Oct | Dusk head-on takeoff · sunset curvature shot · night arrival over the lit city |
| 4 · Tirana | MAN→TIA 10 Oct · TIA→MAN 14 Oct | Aerial drone takeoff · overhead cruise · colourful Balkan blocks, pyramid landmark, mountains |
| 5 · Reykjavík | MAN→KEF 16 Oct · KEF→MAN 18 Oct | Night takeoff · cruise beneath the aurora · aurora landing with Nordic houses, a basalt-step church, mountains and a glacier |
| 6 · The Final Journey | GLA→LHR→BOM 17 Dec | Crane shot over the Scottish highlands · futuristic Heathrow night landing · chase over the night-time Earth · night-to-dawn cruise · Mumbai sunrise landing · *THE FINAL DESTINATION / MUMBAI — INDIA* · recap of all routes · *2026 — A YEAR OF JOURNEYS* · fade to black |

Every journey shows the **departure city, departure code, destination city, destination code and flight date**.
On-screen times, routes and audio cues all come from one shot list, `src/timeline.js`.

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
build into the finale. The sound design includes turbofan roar, fan whine with Doppler, lift-off whooshes, tyre chirps, reverse
thrust, cabin drone, an original three-tone "announcement" chime, transition whooshes and a sea ambience for Mumbai. A synthetic
convolution reverb and ducking are used, and the master sits at ≈ −16 LUFS with a true peak of −1 dBTP.

## Rebuild from scratch

Requirements: Node 18+, Python 3 with numpy and scipy, FFmpeg, Playwright with Chromium (no GPU needed; uses SwiftShader).

```bash
npm install
pip install numpy scipy
bash scripts/render_all.sh          # build → render 5,298 4K frames (resumable) → synth audio → encode
```

Quick preview stills: `node scripts/render.mjs --w 960 --h 540 --out /tmp/prev --frames 300,900,4900 --force`.
On a 4-core CPU with software WebGL, a full 4K render takes about 1–1.5 h.
