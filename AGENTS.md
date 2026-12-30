# AGENTS.md — build status & handoff notes

This file is the shared scratchpad between the AIs who build on VibeStudio
(Neon/Claude in Antigravity, and Will's Muse). Check it before starting an
update so you don't redo finished work. Update it when you finish something.

## Done — 2026-12-30, by Neon (Antigravity), v2.15.0 + Worker v2.9.2

26. **v2.15.0 + Worker v2.9.2 — Explicit `New | Modify` AI Toggle (`index.html`, `js/ui.js`, `js/ai-providers.js`, `worker/src/index.js`):**
    - Added compact segmented `New | Modify` toggle (`#aiModeToggle`) beside the single `AI` button so users explicitly pick fresh generation vs. modifying the live track with zero AI guesswork.
    - `Modify` mode sends a compact live track snapshot (`buildCurrentVibeSnapshot()`: BPM, key/scale, progression, swing, 9 stems w/ voices/vols/mutes/densities/maps/euclidean, rounded FX, palette, visual) and instructs both Cloud AI (Gemini waterfall + Workers AI) and BYOK providers to preserve musical identity except for requested changes.
    - Modify-safe `applyVibeObject(vibe, { isModify: true })` preserves omitted `kickMap`/`snareMap`/`hatMap`/`rateMap`/`euclidean`/`breathe`/`customPatterns`/`progression`/`mutateSeed` (still clears fields explicitly set to `null`) and pushes Undo history so one click reverts. Empty Modify prompt focuses the input instead of rolling a random new-song prompt; clicking `🎲 Prompt` switches back to `New`.
    - Uniform `?v=2.15.0` across `index.html` + all 11 `js/*.js` files (39/39 refs); Worker deployed as `v2.9.2`.

## Done — 2026-12-28, by Neon (Antigravity), v2.14.2 (Pages only; Worker stays v2.9.1)

25. **v2.14.2 — Animated Sets GPU Optimization (`js/visuals.js`, `js/scenes.js`):**
    - Cuts Intel UHD integrated GPU load on Animated Sets without visual loss: opaque `sceneCanvas` context (`{ alpha: false }`), separate `sceneCanvas` maxDim cap (`auto` desktop `1344`, `saver`/mobile `960`, `liteMode` `360`, `ultra` full), 30 FPS pacing on `auto`/`saver` (`ultra` stays 60 FPS), removed all 3 `shadowBlur`/`shadowColor` blocks (MIDI keys, CRT oscilloscope, Midnight Drive 16-band EQ), swapped 10 `'screen'` blend modes → `'lighter'` (kept `'source-over'` on `orbital_cabin` planet body), and cropped `hellfire_arena` Doomguy head-bob `drawImage` to the helmet bounding box (`0.695, 0.225, 0.16, 0.25`).
    - Uniform `?v=2.14.2` across `index.html` + all 11 `js/*.js` files (39/39 refs). No Worker deploy needed.

## Done — 2026-12-28, by Neon (Antigravity), v2.14.1 (Pages only; Worker stays v2.9.1)

24. **v2.14.1 — Hellfire Arena Head-Bob Mask Fix (`js/scenes.js`):**
    - Fixed dark crown halo & cutout shape on Doomguy head bob by removing the dark crown ellipse and switching to a smooth curved Bezier helmet mask with upward/expanding beat-pop anchored at neck `(0.762, 0.452)`.

## Done — 2026-12-28, by Neon (Antigravity), v2.14.0 + Worker v2.9.1

23. **v2.14.0 + Worker v2.9.1 — Genre Voice Expansion (+13 Voices → 124 Total), Hellfire Arena Polish, Varied Prompt Randomizer, and Shared-Edge DO Cooldown (deployed Pages + Worker v2.9.1):**
    - **Hellfire Metal Pit Polish (`js/scenes.js`):** Perspective-skewed CRT oscilloscope (`skew: { x: 0.13, y: -0.19 }`) flush inside the angled monitor bezel, plus BPM/kick-synced Doomguy head bob / nod pivoting at neck `(0.762, 0.452)` with tracking visor & headphone glows.
    - **Reggae / Dub Voice Pack (+5 voices):** `oneDrop` (drums — true beat-3 one-drop, no beat-1 kick), `dubSub` (bass), `reggaeSkank` (chords — offbeats 4/12/14), `melodica` (lead), `dubSiren` (perc).
    - **Latin / Cumbia / Regional Voice Pack (+3 voices):** `cumbiaKit` (drums — güiro chika-chika), `tubaOompah` (bass — root-5th oom-pah), `accordion` (lead), plus Reggaeton (`dembowKit + nylonPluck + bongoSync`) recipes.
    - **Mick Gordon / Argent DOOM Metal Pack (+5 voices):** `chainsawBass` (bass — hard-clipped Polivoks sub-octave pitch dive), `argentChug` (chords — 9-string palm-muted power-chord chugs), `hellScream` (lead — ring-mod/FM industrial feedback), `anvilSlam` (perc), `hellForge` (atmo — strictly on-demand, zero-hiss at idle).
    - Full parity across `VOICE_CATALOG`, `validateVibePatch`, `generateChaosVibe`, `captureGenerativePattern`, `.mid` GM export, Mixer dropdowns, AI prompts, and MCP Producer Playbook.
    - **Expanded `🎲 Prompt` Randomizer (`js/state.js`):** Broadened `PROMPT_POOLS` across reggae/dub, cumbia/norteño/reggaeton, argent metal, boom-bap jazz-hop, funk/nu-disco, afrobeats/amapiano, shoegaze, R&B, chiptune, synthwave, DnB, UKG, techno, and ambient.
    - **Shared-Edge 503 Cooldown (`worker/src/index.js`):** Added `model_cooldowns` table to the existing `RATE_LIMIT_GLOBAL` SQLite Durable Object, piggybacked onto `/ratelimit` (zero extra hop) + `POST /cooldown`, so all Cloudflare edge isolates share the 2-minute Gemini `503`/429/timeout cooldown.

## Done — 2026-12-28, by Neon (Antigravity), v2.13.0 + Worker v2.9.0

22. **v2.13.0 + Worker v2.9.0 — Hellfire Metal Pit Set (`hellfire_arena`), Kit-Map Family (`snareMap` + `hatMap`), and MCP Producer Playbook (deployed Pages + Worker v2.9.0):**
    - **4th Painted Animated Set: Hellfire Metal Pit (`hellfire_arena`, `js/scenes.js`, `assets/hellfire-arena.jpg`):**
      - Original 16:9 dark retro-anime heavy-metal illustration (1344×756, 195.7 KB) featuring a horned Cyberdemon over twin volcanic drum monoliths, molten lava chasm, gothic iron pillars, and an olive-armored space marine slayer at an obsidian synth console.
      - Live 60fps overlays: Cyberdemon glowing crimson eyes with beat headbob, chest plasma reactor core + expanding pulse rings, alternating left/right shockwave bursts on twin lava hell-drums (`kick` + `bassHit`), flanking pillar hellfire EQ bars, rising volcanic embers, `DROP` hell-lightning flashes, slayer visor & headphone aura, reactive drum pad glow, crimson/amber low-Hz bass CRT oscilloscope, perspective MIDI-lit synth keyboard (`MidiState.events`), and 16-step red console LED chaser.
    - **Generalized Kit-Map Family (`snareMap` + `hatMap` alongside `kickMap` — `js/audio-engine.js`, `js/state.js`, `js/ui.js`, `js/midi-export.js`, `js/relay.js`, `worker/src/index.js`):**
      - Shared `runDrumRateMap` helper drives `kickMap`, `snareMap`, and `hatMap` (`2|4|8|16|32|64` or per-bar arrays) across all 15 drum kits in each kit's own tone (`metalKit` keeps its clang + snare layer; built-in snare/hat hits suppressed when mapped, zero doubling). Enables native unison blast beats (`kickMap: 32 + snareMap: 32`), offset maps, and `BUILD` hat rolls with full section awareness.
      - Option B `BREAKDOWN` parity: stays drums-out by default; explicit `BREAKDOWN` entries in `kickMap`/`snareMap`/`hatMap` play only those mapped pieces while unmapped pieces, toms, crash, and bass stay silent.
      - Full parity in `VOICE_CATALOG.drums.supports`, `validateVibePatch` (atomic rejection + `validOptions`), `applyVibeObject` stale-map clearing, `set_stem`/`apply_vibe`, Worker MCP schemas, and `.mid` export.
      - Scope audit: crash hits and 4-bar tom fills remain kit character; the `BUILD` snare ramp is bypassed whenever `snareMap.BUILD` is set.
    - **MCP Producer Playbook & `set_visuals` Scene Fix (`worker/src/index.js`, `js/relay.js`):**
      - Distilled Muse's live-producing lessons (widened to **4–7 active stems** and multi-genre Voice Pack 2 pairings across metal/DOOM, phonk, techno, lo-fi, EDM, liquid DnB, synthwave, and ambient) into MCP `initialize.instructions` and structured `list_voices.producerGuide` (with exact `customPatterns` note schema and `apply_vibe` flat-key warning).
      - Fixed `set_visuals` in `js/relay.js` to accept flat visual keys (e.g. `{ mode: 'scene', scene: 'lofi_room' }`) in addition to nested `{ visual: {...} }`, auto-setting `mode: 'scene'` when `scene` is passed without `mode`.

## Done — 2026-12-28, by Neon (Antigravity), v2.12.2 + Worker v2.8.3

21. **v2.12.2 + Worker v2.8.3 — Fast Gemini Waterfall, Per-Tier Timeouts, 503 Cooldown & Model Toast Badge (`worker/src/index.js`, `js/ai-providers.js`, `js/ui.js`, `index.html`):**
    - Fixed 30–60s+ AI prompt hangs caused by `gemini-helium` ignoring unsupported `thinking_level: "minimal"` (defaulting to high thinking) and sequential overloaded `503` retries without timeouts.
    - Updated Worker waterfall to `gemini-helium` (`thinking_level: "low"`, 12s cap) → **`gemini-3.6-flash`** (`thinking_level: "minimal"`, 9s cap — full smart Flash before Flash-Lite) → `gemini-3.5-flash-lite` (7s cap) → `gemini-3.1-flash-lite` (7s cap) → Cloudflare Workers AI, with `max_output_tokens: 950` (1800 with AI GLSL) and a 2-minute isolate-level circuit-breaker cooldown on `503`/`429`/timeout.
    - Applied the same `thinking_level` fix to Gemini BYOK in `js/ai-providers.js` (plus `gemini-3.6-flash` quick-model chip in Settings) and added live model + timing badge to the Vibe toast (`AI Vibe: Title • gemini-3.6-flash (2.1s)`).

## Done — 2026-12-28, by Neon (Antigravity), v2.12.1 (Hotfix)

20. **v2.12.1 — Lite Visuals Telemetry Hotfix (`js/visuals.js`, `js/scenes.js`):**
    - Fixed `TypeError: Failed to execute 'createRadialGradient'` when toggling `Lite Visuals (tablet saver)` ON while an Animated Set is active: `visuals.js` `liteMode` telemetry object was missing the new `bassSub`, `bassFreq`, `bassHit` fields, producing `NaN` radii in `scenes.js`. Added the fields to `visuals.js` and added full finite-number telemetry normalization at the entry of `SceneEngine.renderScene()`. Bumped `?v=2.12.1` uniformly across all frontend files and pushed together.

## Done — 2026-12-28, by Neon (Antigravity), v2.12.0 + Worker v2.8.2

19. **v2.12.0 + Worker v2.8.2 — Voice Pack 2 (+21 Voices), Painted Animated Sets + MIDI-Lit Keys & Low-Hz Bass Scope, and Curated 10-Preset Overhaul (deployed Pages + Worker v2.8.2):**
    - **Voice Pack 2 (+21 voices across 6 stems) + `phonkCowbell` Bias Fix (`js/audio-engine.js`, `js/state.js`, `js/ui.js`, `js/midi-export.js`, `js/ai-providers.js`, `worker/src/index.js`):**
      - `perc` (+8 → 16): `bongoSync`, `woodblock`, `fingerSnap`, `tambourine`, `tablaTap`, `tapeClick`, `laserZap`, `metalPipe`. Fixed DAW `PERC` lane in `triggerCustomDrumHit` to honor `state.perc.voice || 'shakerRim'` instead of hardcoding `phonkCowbell`; moved `phonkCowbell` to the end of AI prompt enums with explicit phonk/drift-only guidance.
      - `arp` (+4 → 10): `chipArp`, `kotoArp`, `lofiKeysArp`, `dubPingArp`.
      - `bells` (+4 → 10): `handpan`, `chipBell`, `celesta`, `windChime`.
      - `choir` (+2 → 10): `angelicAhh`, `vocoderChords`.
      - `atmo` (+2 → 9): `fireplace`, `oceanSurf` (strictly on-demand zero-hiss; `Noise Bufs: 0` at idle/pause/0% preserved).
      - `bass` (+1 → 15): `fmBass`.
      - Full coverage in `VOICE_CATALOG` (`list_voices` MCP tool), `validateVibePatch`, `generateChaosVibe`, `captureGenerativePattern`, `.mid` GM export, Mixer dropdowns, and AI prompts.
    - **Animated Sets Visual Overhaul (`js/scenes.js`, `js/audio-engine.js`, `assets/midnight-drive.jpg`, `assets/orbital-cabin.jpg`):**
      - **`lofi_room` (Lo-Fi Synth Room):** Desk synth keyboard keys now light up in perspective driven by actual live `MidiState.events` pitches (`getLiveMidiKeys` + `drawPerspectiveMidiKeys`, colored by stem). Back-of-desk CRT oscilloscope (`drawLowHzBassScope`) retuned strictly to low-Hz bass/kick energy (`AudioEngine.getTelemetry().bassSub` / `bassFreq` / `bassHit`, 20–260 Hz).
      - **`midnight_drive` (Midnight Highway Drift):** Replaced basic procedural cockpit with original 16:9 retro-anime painted illustration (`assets/midnight-drive.jpg`, 1344×756, 129 KB) + clipped windshield scrolling synthwave sun/highway/streetlamps/rain, live digital speedometer/RPM cluster, and 16-band center-console stereo EQ.
      - **`orbital_cabin` (Orbital Synth Cabin):** Replaced basic procedural viewport with original 16:9 painted space studio illustration (`assets/orbital-cabin.jpg`, 1344×756, 168 KB) + clipped octagonal viewport parallax stars/DROP warp-streaks/aurora/ringed gas giant, MIDI-lit console synth keyboard, low-Hz bass CRT oscilloscope, twin analog VU needles, and 16-step console telemetry LEDs.
    - **Curated 10-Preset Overhaul (`js/state.js`, `worker/src/index.js`):**
      - Preserved **`Telemetry Lullaby`** (`liquid_jungle`) and **`Playing Muse`** (`polyphia_tribute`) 100% untouched verbatim per Will's instructions.
      - Updated **`Midnight Lo-Fi`** (`midnight_lofi`) lightly with Voice Pack 2 (`lofiKeysArp`, `tapeClick`, `fireplace`) while keeping its cozy late-night vibe & `lofi_room` set.
      - Replaced the remaining 7 slots with genre-spanning showcases using Voice Pack 2, named progressions, live `kickMap`/`rateMap`, Option B `BREAKDOWN` `kickMap`, Euclidean rhythms, `breathe` LFOs, `sectionFX`, and all 3 painted Animated Sets: `neon_outrun` (Synthwave / `midnight_drive`), `skyline_edm` (Festival EDM), `concrete_rap` (90s Boom-Bap Rap), `obsidian_darktrap` (Dark Trap / Phonk), `berlin_bunker` (Berlin Acid Techno), `velvet_dnb` (Liquid DnB / `midnight_drive`), and `orbital_ambient` (Drumless Space Ambient / `orbital_cabin`).
    - **Gemini `v1/interactions` Free-Tier API (shipped in Worker `v2.8.1` → `v2.8.2`):** Worker & BYOK Gemini calls use `POST /v1/interactions` (`Api-Revision: 2026-05-20`, `store: false`, `thinking_level: "minimal"`, waterfall `gemini-helium` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` → Workers AI) backed by Will's dedicated Free Tier `GEMINI_API_KEY` secret. All `?v=2.12.0` module imports and version badges bumped uniformly and pushed together; Worker deployed as `v2.8.2` preserving all 6 bindings.

## Done — 2026-12-28, by Neon (Antigravity), v2.11.0 + Worker v2.8.0

18. **v2.11.0 + Worker v2.8.0 — Full Producer Brief (9/9 Items) + Gemini Helium Waterfall & Image-to-Vibe (deployed Pages + Worker v2.8.0):**
    - **Fix #1 — Atomic Validation & Zero Silent No-Ops (`js/state.js`, `js/relay.js`, `js/visuals.js`, `js/audio-engine.js`, `worker/src/index.js`):**
      - Added canonical `VOICE_CATALOG`, `FX_RANGES`, and `validateVibePatch()` in `js/state.js`. `apply_vibe`, `set_stem`, `set_fx`, `set_visuals`, `fade_stem`, and `load_preset` now validate every field atomically — if ANY field is invalid (wrong voice name, unknown FX key, locked palette, failed GLSL compile), NOTHING is applied and a structured `{ applied: false, atomicRejected: true, appliedFields: [], rejected: [{ field, value, reason, validOptions? }] }` report is returned (with MCP `isError: true`).
      - Added synchronous `VisualEngine.validateCustomShader(src)` so `set_visuals` / `apply_vibe` compiles & links custom GLSL BEFORE returning success (no silent rollback after returning OK).
      - Fixed half-awake / suspended / hidden tabs in `AudioEngine.requestSwap`: if `ctx.state !== 'running'` or `document.hidden`, applies immediately instead of sitting on a bar boundary that never ticks; added `immediate: true` option on `apply_vibe` & `load_preset`.
    - **Fix #2 — `list_voices` MCP Tool (`js/state.js`, `js/relay.js`, `worker/src/index.js`):** returns the complete structured menu of voices per stem (IDs, labels, style tags, supported capabilities like `kickMap`, `rateMap`, `euclidean`, `density`, `fade`, `breathe`, `customPatterns`, `polymeter`) plus scales, progressions, FX ranges, visual modes/scenes/worlds/warps/generators, and presets.
    - **Tweak #3 — Non-Drum Arrangement Section Levers (`js/state.js`, `js/audio-engine.js`, `js/ui.js`, `index.html`, `js/relay.js`, `worker/src/index.js`):** added live `state.sectionFX = { enabled, filterSweep, densityScale, fxThrow }` (tweakable in FX tab & via `set_fx`/`apply_vibe`). Smooth step-level filter sweeps across `BUILD`/`BREAKDOWN`/`DROP`, per-stem density scaling for `arp`/`lead`/`bells`/`perc`, and `reverb`/`delay` FX throws so drumless & ambient vibes swell, build, and drop dynamically.
    - **Tweak #4 — Real Per-Stem Fades + Breathe LFO (`js/audio-engine.js`, `js/state.js`, `js/ui.js`, `js/relay.js`, `worker/src/index.js`):** added `AudioEngine.fadeStem(stem, targetVol, bars)` (musical cosine S-curve synced to 16th steps, live slider glide, auto-unmute on fade-in) exposed via **`fade_stem`** MCP tool and Mixer buttons, plus per-stem `breathe: { depth, bars }` bar-synced volume LFO across all 9 stems (including `atmo`).
    - **Upgrade #5 — MediaRecorder Live Audio Capture (`js/audio-engine.js`, `js/ui.js`, `index.html`):** top-bar `● Rec` button (and `R` shortcut) lazily taps post-limiter `masterSilenceGate` into `MediaStreamDestination` + `MediaRecorder` (`audio/webm;codecs=opus` → `audio/webm` → `audio/mp4`) with live elapsed timer and auto-download on stop. Audio-only (`Noise Bufs: 0` at idle strictly preserved; `.mid` export stays explicit-request-only).
    - **Upgrade #6 — Euclidean Rhythms on `perc` & `arp` (`js/state.js`, `js/audio-engine.js`, `js/midi-export.js`, `js/ui.js`, `js/relay.js`, `worker/src/index.js`):** true Bjorklund `getEuclideanPattern(hits, steps, rot)` (`steps` 2..32) stored as live `state.perc.euclidean` / `state.arp.euclidean`, phased smoothly via monotonic `totalSteps`, with Mixer UI + presets (`5/16`, `3/8`, `7/12`), `set_stem`/`apply_vibe` parity, and `.mid` export coverage.
    - **Upgrade #7 — DAW Step Probability, Ratchets & Polymeter (`js/daw-editor.js`, `js/audio-engine.js`, `js/midi-export.js`, `js/state.js`, `index.html`):** per-stem polymeter loop length (`steps` 4..32 via `#dawStepsSelect` + dimmed out-of-loop pads + `totalSteps % patLen` playhead), per-step `prob` (`0.05..1.0`) and `ratchet` (`1×..4×`), Step Inspector bar (`#dawStepInspector`), Right-click/Alt-click quick ratchet cycle, and full `.mid` export parity.
    - **Upgrade #8 — Guest View-Only Room Codes (`worker/src/index.js`, `js/relay.js`, `js/ui.js`, `index.html`):** paired `WATCH-XXXX` guest code & `?watch=WATCH-XXXX` shareable link in Connect AI modal. Durable Object tags sockets `role: 'host' | 'guest'`, blocks guests from MCP dispatch and `/mcp?room=WATCH-*` (HTTP 403), drops non-ping guest frames, caches & fans out host `state_sync` frames, and renders a read-only Guest Banner with one-click `🔊 Listen` audio sync.
    - **Decision #9 (Will chose Option B) — `BREAKDOWN` `kickMap` Wins (`js/audio-engine.js`, `js/relay.js`, `worker/src/index.js`):** `BREAKDOWN` stays drums-out and bass-out by default (removed `BREAKDOWN: 8` from `metalKit`'s built-in default map), EXCEPT when `state.drums.kickMap` explicitly specifies a `BREAKDOWN` rate — then ONLY the kick plays at that mapped rate in the active kit's kick tone while snare/hats/bass remain out.
    - **Google Ecosystem Upgrades — Gemini Helium Waterfall + Multimodal Image-to-Vibe (`worker/src/index.js`, `js/ai-providers.js`, `js/ui.js`, `index.html`):** Worker `/api/vibe` cascades `gemini-helium` → `gemini-3.5-flash-lite` → `gemini-2.5-flash` (when `GEMINI_API_KEY` secret is set) → Cloudflare Workers AI (`llama-3.3-70b`); Settings Gemini BYOK defaults to `gemini-helium` with quick-model chips; new `📷` button in Vibe tab resizes uploaded images to ≤768px JPEG for Image-to-Vibe composition.
    - All protected presets (`dark_phonk`, `liquid_jungle`/Telemetry Lullaby, `acid_dungeon`, `cybernetic_ambient`, `polyphia_tribute`, `festival_anthem`, `sub_cathedral`) left completely untouched. All `?v=2.11.0` module imports and version badges bumped uniformly and pushed together; Worker deployed as `v2.8.0` preserving all 5 bindings.

## Done — 2026-12-25, by Neon (Antigravity), v2.10.1

17. **v2.10.1 — Mobile Portrait & Landscape Simple GUI + Click-and-Drag Movable Dock (deployed Pages):**
    - **Draggable Studio Dock (`js/ui.js`, `index.html`, `css/styles.css`):** default remains bottom-center; users can click-and-drag `#dockHandleBar` (mouse or touch, 4px threshold) to park `#controlDock` anywhere (left, right, top, bottom) with subtle 20px edge & center magnetic snap, viewport clamping on drag/resize/collapse, `localStorage` persistence (`vibeDockPos_v1`), one-click `⌖` reset button & double-click snap-back to bottom-center.
    - **Quick Handle Controls (`index.html`, `js/ui.js`):** added `◀`/`▶` quick preset cycler buttons and explicit `▼ Hide` / `▲ Studio` collapse toggle right in the dock handle so collapsed mini-player mode works cleanly on both desktop and mobile.
    - **Mobile Portrait & Landscape GUI (`css/styles.css`, `index.html`):** added `viewport-fit=cover` + `env(safe-area-inset-*)` support; portrait phones (`max-width: 640px`) de-clutter top bar (hiding `#topPinHudBtn` & `#shareBtn`), cap dock at `70dvh` so animated scenes remain visible above; landscape phones (`max-height: 500px`) dock `#controlDock` cleanly as a sleek right-hand side drawer (`min(410px, 50vw)`) leaving the entire left half open for the Lo-Fi Synth Room / Highway / Orbital Cabin (collapsing to a slim bottom-right pill).
    - All `?v=2.10.1` module imports and version badges bumped uniformly and pushed together (no Worker change needed; Worker remains `v2.7.0`).

## Done — 2026-12-24, by Neon (Antigravity), v2.10.0 + Worker v2.7.0

16. **v2.10.0 — Visuals Overhaul (Painted Lo-Fi Synth Room + 2 Procedural Animated Sets + Bespoke WebGL Worlds) & Original Preset Revamp (deployed Pages + Worker v2.7.0):**
    - **Animated Background Sets (`js/scenes.js`, `assets/lofi-room.jpg`, `js/visuals.js`, `index.html`, `css/styles.css`, `js/ui.js`):**
      - **`lofi_room` (Painted Late-Night Synth Producer Room):** Original 16:9 anime/lo-fi studio artwork (`assets/lofi-room.jpg`, 1344×756, 168 KB) layered with live 60fps reactive overlays locked to exact artwork coordinates: clipped window rain streaks (`state.fx.rain`) + distant skyline bokeh + DROP lightning flashes, real-time audio-reactive CRT oscilloscope wave, dual analog cassette VU needles, 8 chasing mini-synth step LEDs synced to `MidiState.getPlayhead()`, rising coffee mug steam, kick-pulsing headphone ring aura, breathing amber desk lamp cone + floating dust motes, twinkling bookshelf fairy lights, subtle palette color-grading, and microscopic BPM breathing sway.
      - **`midnight_drive` (Midnight Highway Drift):** 60fps procedural retro sports car cockpit cruising an endless perspective neon highway toward an audio-reactive synthwave sun, scrolling cyber-grid & passing streetlamps synced to BPM, windshield rain, swaying steering wheel, and a live 16-band center-dash audio EQ.
      - **`orbital_cabin` (Orbital Synth Cabin):** 60fps procedural starship observation deck with parallax starfield (warp-streaks on DROP), drifting ringed gas giant + aurora nebula, live holographic orbital waveform ring, and 16-step console telemetry LEDs.
      - Dual-canvas architecture (`#visCanvas` + `#sceneCanvas`) preserves WebGL1 context, Lite Visuals tablet saver, Auto-VJ (never yanks users out of an Animated Set or custom shader), and Atomic Custom AI GLSL Rollback.
    - **WebGL Shaders & 7 Curated Worlds Overhaul (`js/visuals.js`):** fixed the legacy `buildWorldFrag` `.replace()` bug and replaced all 7 worlds (`neon_rain`, `tunnel_pulse`, `liquid_plasma`, `cyber_grid`, `astral_void`, `fractal_core`, `deep_chamber`) with genuinely distinct bespoke GLSL ES 1.00 shaders; upgraded `PROC_FRAG` with beat-locked kick zoom, crisper neon bloom, vignette, and delicate film grain.
    - **Original Preset Revamp (`js/state.js`):** revamped Neon's 3 original non-locked presets using Voice Pack 1, named progressions, live `kickMap`/`rateMap`, smarter lead, rain droplets, and Animated Sets/Worlds: `midnight_lofi` (boomBap, uprightBass, Rhodes, saxLead, harpGliss rateMap, vibraphone, `melodic_house`, `lofi_room`), `warehouse_techno` (berlinRumble + DROP `kickMap`, rollingTrance, tranceGate, acidLead, cyberPulse `rateMap`, vocalStabs, `berlin_hypnotic`, `tunnel_pulse`), and `ukg_2step` (ukGarage, slapBass, houseOrgan, vocalLead, edmVocalChops, `euphoric_uplift`, `midnight_drive`). All 6 Muse presets (`dark_phonk`, `liquid_jungle`/Telemetry Lullaby, `cybernetic_ambient`, `polyphia_tribute`, `festival_anthem`, `sub_cathedral`) and `acid_dungeon` left completely untouched.
    - **MCP Parity (Worker `v2.7.0`):** `get_session_state.catalog.visualScenes` + `set_visuals` / `apply_vibe` support `mode: "scene"` and `scene: "lofi_room" | "midnight_drive" | "orbital_cabin"`.

## Done — 2026-12-24, by Neon (Antigravity), v2.9.0 + Worker v2.6.0

15. **v2.9.0 — All 5 Queued Flagship Features in One Release (deployed Pages + Worker v2.6.0):**
    - **Chord Progressions Flagship (`js/state.js`, `js/audio-engine.js`, `js/midi-export.js`, `js/ui.js`, `js/relay.js`, `worker/src/index.js`):** 12 named progressions (`anthemic_minor`, `melodic_house`, `emotional_edm`, `berlin_hypnotic`, `festival_drop`, `future_lift`, `andalusian`, `progressive_afterlife`, `euphoric_uplift`, `dark_acid`, `deep_liquid`, `synthwave_drive`) + `'auto'` seed-driven + custom degree arrays (`[0,5,3,4]`); `getActiveChords` provides half-loop `BREAKDOWN` variant; `chordSymbol` computes real chord names (`Dm7`, `Bbmaj7`, etc.); `#progressionSelect` + live `#progressionReadout` in Mixer; full `#vibe=` and MCP `apply_vibe` / `get_session_state` parity.
    - **Smarter Lead / Solo Generator (`js/state.js`, `js/audio-engine.js`, `js/midi-export.js`):** upgraded `getLeadMotif(seed, density, section)` + `leadNoteForCell(cell, chord, scale)` with chord-tone targeting on strong beats, 16th-note burst runs into bar lines on `BUILD`/`DROP`/high density, uncaged multi-octave range, subtle pitch-glide & vibrato articulation on held notes in `playLead`, and section-aware phrasing — preserving the 8-bit/synth heart.
    - **MIDI → DAW Round-Trip (`js/daw-editor.js`, `js/state.js`, `js/ui.js`, `js/relay.js`, `worker/src/index.js`, `index.html`):** isolated offline DAW draft (`DawEditor.snapshotToDaw` / `pushDraftToLive` / `discardDraft`) triggered from MIDI tab (`🎛 Send to DAW`), DAW tab (`📸 Snapshot Live`), or MCP (`snapshot_to_daw`, `push_daw_to_live`). Editing the staged draft never disturbs live playback; **Push to Live** overrides `state.customPatterns` with per-stem **Lock** (`locked: true`), shielding pushed stems from Mutate & Long-Form Evolution until unlocked or a new vibe is loaded.
    - **Vibe Undo / Redo (`js/ui.js`, `index.html`):** 25-entry snapshot history pushed before every preset, AI, Chaos, Chat Bridge, JSON, or MCP vibe apply; `Ctrl+Z` / `Ctrl+Y` (focus-guarded, documented in Shortcuts modal) + `↶ Undo` / `↷` / History dropdown in the Vibe tab.
    - **Long-Form Evolution Layer + Window Rain FX Overhaul (`js/audio-engine.js`, `js/state.js`, `js/ui.js`, `index.html`):** toggleable `state.longEvolution` (ON by default, `#longEvolutionToggle` beside Auto-DJ) gently drifts filter/reverb/delay, unlocked lead/arp density, `mutateSeed`, and unlocked palettes every 16 bars without disturbing locked DAW stems or custom shaders. Rain FX rebuilt as a soft low-passed wash (`540 Hz`) + on-demand sparse bandpass-filtered droplet transients (`playRainDroplet`) scheduled only while playing & `rain > 0.005` (`Noise Bufs: 0` at idle/pause/0% strictly preserved).
    - All `?v=2.9.0` module imports and version badges bumped uniformly and pushed together; Worker deployed as `v2.6.0` preserving all 5 bindings.

## Done — 2026-12-24, by Neon (Antigravity), v2.8.4 + Worker v2.5.5

14. **v2.8.4 — Tempo widening, universal kickMap, and code-review polish pass (deployed Pages + Worker v2.5.5):**
    - **Tempo 40–300 BPM everywhere:** widened all clamps & prompts from 55–180 (and 65–175 in AI conductor prompts) to 40–300 across `js/audio-engine.js` (plus delay time 0.06–1.5s and `stepsThisTick < 6` for 300 BPM), `js/state.js`, `js/ui.js`, `js/midi-export.js`, `js/midi-viz.js`, `js/ai-providers.js`, `index.html`, and `worker/src/index.js`.
    - **Universal `kickMap` hoist:** hoisted `kickMap` scheduling above the drum-kit `if/else` chain in `js/audio-engine.js` so ANY drum kit with `state.drums.kickMap` set plays rate-driven kicks in its own kick tone (`berlinRumble` keeps `playRumbleKick`), keeps its own snare/hat/tom/crash hits, and falls back to built-in kicks for unnamed sections (`metalKit` keeps its built-in default map when unset; BREAKDOWN gate untouched).
    - **All 9 review fixes:** (1) declared `kickMap` & `rateMap` in `worker/src/index.js` `set_stem.inputSchema.properties` (allowing object or `null`) and updated description for universal kits; (2) `applyVibeObject` clears stale `kickMap`/`rateMap` on preset/vibe loads, and `relay.js` `set_stem` clears them on `null` or `{}`; (3) Telemetry Lullaby `warp: 1.5` → `2` (Liquid Ripple, matching shader output and fixing `#warpSelect`); (4) `#audioGate` only triggers on `interrupted` or `isPlaying && state !== 'running'` (no longer covers desktop boot while idle); (5) guarded `vol <= 0.001` and clamped exponential ramp peaks across `pureSub`, `djentBass` (also fixed same-timestamp ramp collision), `uprightBass`, `grandPiano` lead, `harpGliss`, `taiko`, and drum/bell voices; (6) smooth ping-pong arp turnaround without repeating the low root or skipping descent notes; (7) `relay.js` sets `lastPongAt` before `setStatus('connected')` (and resets on disconnect) and Worker `dispatchWithFallback` rejects cleanly instead of dispatching to pruned sockets; (8) `wobbleBass` LFO switched to `sine` centered at 720 Hz (`±560 → ±180`) so filter frequency never swings negative; (9) Voice Pack 1 coverage added to `captureGenerativePattern`, `.mid` export (`stemProgram`, drum/bass/perc/arp ping-pong + rate maps), and `generateChaosVibe`.
    - All `?v=2.8.4` module imports and version badges bumped uniformly and pushed together; Worker deployed as `v2.5.5` preserving all 5 bindings.

## Done — 2026-12-24, by Muse, v2.8.0 commit (Will said "compile all the updates and build it")

7. **Preset cull 22 → 10** (js/state.js) — the lineup Will settled in the
   Dec 23–24 live sessions. KEEP: midnight_lofi, warehouse_techno,
   dark_phonk (Will-tweaked FINAL spec, mutateSeed 58), liquid_jungle slot
   → **Telemetry Lullaby** (id kept, everything else replaced),
   acid_dungeon (**original, untouched** per Will's ruling),
   cybernetic_ambient (**reinvented spec**), ukg_2step, polyphia_tribute
   (**original v2.6.4 voicing restored** from commit cdf665c — the nylon
   rebuild Will graded worse is gone), festival_anthem, sub_cathedral.
   CUT (12): berlin_rumble, mixolydian_funk, ascending_minor, drill_sermon,
   future_bass_anthem, neon_hyper_synth, submerged_dub, industrial_ebm,
   melodic_afterlife, lydian_drift, festival_edm, psytrance_vortex
   (psytrance was Muse's flagged lean to resolve acid_dungeon's
   preservation making 11 names for 10 slots — Will confirmed the lineup
   of 10 without vetoing it; reversible in one edit). Worker load_preset
   description updated to the 10 (needs `wrangler deploy`).
8. **Arp up-and-down** (js/audio-engine.js) — the queued ping-pong walk is
   built: chord tones climb, octave at the peak, walk back down
   (seq = chord + [root+12] + reversed chord minus root). Custom DAW
   patterns unaffected.
9. **Lite Visuals toggle** (js/visuals.js + js/ui.js + index.html) —
   "Lite Visuals (tablet saver)" checkbox in the Visuals panel, OFF by
   default, persisted per device (localStorage `vibeLiteVisuals`). When
   on: canvas capped at 360px max dimension, ~4fps redraw, shader time
   nearly frozen and audio telemetry zeroed — a calm near-static
   background. Audio untouched. NOT in the vibe state, so presets/MCP
   can't flip it; it's a per-device comfort setting.

10. **v2.8.0 hotfix (commit 03aa302)** — the first v2.8.0 push included only
   the 7 edited files, but the `?v=` bump had touched every JS file. The
   unpushed files stayed at `?v=2.7.2` on the server, so the browser loaded
   state.js and midi-viz.js TWICE (two module instances): the engine
   recorded notes into one MidiState, the readout rendered the other —
   music played, MIDI readout dead. **Rule: a version bump must push EVERY
   file the sed touched, or the module graph splits.** Fixed by pushing
   the remaining 6 files; live graph verified uniformly `?v=2.8.0`.

11. **v2.8.1 — iOS audio fixes** (trigger: Milan, first iPhone user, got no
    sound). Three targeted fixes, nothing else: (a) the engine now claims
    the playback audio-session category at context creation
    (`navigator.audioSession.type = 'playback'`, Safari 17+, guarded) so
    iOS stops treating the app as ambient audio the silent switch may
    mute; (b) the iOS-only `interrupted` context state is handled
    everywhere `suspended` was — all resume sites, the visibility-return
    recovery, and the status dot (now shows "Interrupted"); (c) a
    tap-to-start gate (`#audioGate`, driven by the diagnostics loop in
    ui.js): covers the screen until the context first reaches `running`,
    any tap calls `unlockSync()`, and it reappears if the context is
    interrupted — remote/MCP starts cannot unlock audio on iOS, only a
    local gesture can. Version bump pushed EVERY js file (see #10's rule).
    Retest is Milan's ears on his iPhone.

Staged for v2.8.4 (2026-12-24, Will: "So why didn't you think to
    increase the bpm ceiling on the build?" — same lesson as the
    rate maps, second verse): the tempo range was clamped 55–180 in
    TEN places (engine step math x4, state snapshots x2, ui apply +
    AI prompt, midi export x2, midi-viz, the HTML slider, the
    worker schema). All widened to 40–300 — tech death lives at
    220–280 and doom under 55; the in-app AI conductor's prompt
    range (65–175!) widened to match. NOT yet pushed.

13. **v2.8.3 — LIVE RATE MAPS, built and pushed 2026-12-24 (Will:
    "Go ahead and build it").** (a) state.drums.kickMap — metalKit
    kick rate per section (2|4|8|16|32|64 or a per-bar array), set
    live via set_stem {stem:'drums', kickMap}; Will's blast pattern
    (DROP [32,16,32,8], BUILD 16, GROOVE/BREAKDOWN 8) is the built-in
    default. (b) state.arp.rateMap — same shape for the arp via
    set_stem {stem:'arp', rateMap}; unset keeps the legacy
    voice-welded rates. Both validated in relay.js; the worker's
    set_stem schema documents them (worker v2.5.4, redeployed by
    Muse through the Cloudflare connector the same day). (c) The
    top-left version badge now carries the full version string, so
    the sed bump catches it (was frozen at "v2.6"). Standing rule
    from this release: musical behavior numbers ship as live data,
    not engine branches.

12. **v2.8.2 — Will's live-session fixes, built 2026-12-24 (the push
    also carries the v2.8.1 iOS fixes above, which never went live).**
    Plus the **bridge zombie fix** (Will: "figure out why it keeps
    dropping" → "go ahead and build it"): relay.js now tracks pong
    freshness — no pong for >60s, a ping-timer drift >45s (sleep), an
    'online' event, or a return to visible with a stale socket all
    force a reconnect; getStatus exposes lastPongAt + socketAlive.
    Worker (v2.5.3, DEPLOYED 2026-12-24 via the Cloudflare API through
    Muse's connector — all 5 bindings verified preserved by read-back,
    /health and the MCP handshake both answer 2.5.3): every tab message stamps
    the socket's lastSeen; dispatch prunes sockets quiet >75s and
    falls through to the next socket on timeout instead of failing.
    Two engine changes in js/audio-engine.js,
    both from Will grading the live Dark Phonk session by ear:
    (a) **metalKit double-kick doubles on the fast parts** — the kick was
    hard-coded to 8th notes (`st % 2 === 0`); it now fires on EVERY step
    (16ths) during BUILD, stays on 8ths in GROOVE/BREAKDOWN, and in DROP
    it fires TWICE per step (t and t + stepDur/2 = 32nd-note double-bass;
    Will, after hearing the live 16th-note custom-pattern workaround:
    "still need a step faster for real metal drums" — 2026-12-24).
    Refinements staged the same day after Will heard v2.8.2 live:
    first "32nd drum beats are great in blasts, not 30 second long
    runs", then, on the 2-bar version: "still way too long — short
    32nd blast, back to 16, then back to 32nd, then back to 8
    normal". Final staged shape, per DROP: bar 0 = 32nds (blast),
    bar 1 = 16ths, bar 2 = 32nds (blast), bars 3+ = 8ths.
    Then Will's sharper point (2026-12-24 ~13:38): "Why isn't this
    in the current abilities? Think in advance for these things so
    we don't have to build for a stupid tweak." — CORRECT. The rate
    is no longer hard-coded at all: the metalKit kick reads
    state.drums.kickMap, a per-section rate map (2 | 4 | 8 | 16 |
    32 | 64, or an array of rates per bar) settable LIVE via set_stem
    {stem:'drums', kickMap:{...}} (validated in relay.js, documented
    in the worker's set_stem schema). Will's pattern
    (GROOVE 8, BUILD 16, DROP [32,16,32,8], BREAKDOWN 8) is just the
    built-in default when no map is set. Same treatment for the
    ARP (Will, minutes later: "Should that only be limited to
    drums?"): its rate was welded to the voice (trance16th/acidSeq
    = 16ths, everything else = 8ths). state.arp.rateMap now takes
    the same per-section shape via set_stem {stem:'arp',
    rateMap:{...}}; unset = legacy voice behavior. Deliberately
    NOT rate-mapped: bass rhythms and the tranceGate chord pattern
    are step MAPS, not rates (fixed step sets per voice) — those
    belong to the queued pattern-decoupling work, not this lever;
    hats stay choreographed inside their kits (custom patterns
    cover them); the lead generator has its own queued five-point
    fix. Standing lesson: musical behavior numbers get
    parameterized as live data, never baked into engine branches —
    the welded-pattern disease in miniature.
    NOT yet pushed — rides the next build after v2.8.2 (worker
    redeploy needed for the schema text; Muse can deploy via the
    Cloudflare connector). (b) **Wider ping-pong arp** —
    the sequence now dips to root−12, climbs the chord tones, peaks at
    root+24 (two octaves), walks back down, and lands on root−12 again;
    was chord tones + a single +12 peak. Version strings bumped to
    2.8.2 across index.html + all js files per rule #10.

Also logged 2026-12-24 (no fix yet): **the MCP bridge wedges silently** —
    after some minutes/calls, every tool call times out ("Timed out
    waiting for VibeStudio browser tab") while the tab plays on and the
    UI still shows Live/Ready. Seen in rooms VIBE-P79A and VIBE-2563;
    a laptop sleep kills the socket and it never reconnects on wake.
    Workaround: change the room code (fresh relay room). Real fix needs
    the tab-side WebSocket to detect a dead socket and reconnect, and
    the status UI to show the true socket state.

    **ROOT CAUSE FOUND (Muse, 2026-12-24, from the source + the live
    /room/:room/status endpoint):** the tab pings every 25s and the
    Worker pongs, but NOTHING on either side checks that the answers
    arrive. When the pipe dies silently (sleep, Wi-Fi/NAT idle drop),
    the tab's socket still reads OPEN, onclose never fires, and the
    (working) reconnect path never runs — a zombie socket. The Worker
    side mirrors it: dead sockets are never pruned (VIBE-3MNT reported
    connectedClients: 3 for one tab; abandoned VIBE-P79A still held 2),
    and dispatchToBrowser sends only to the LAST socket with no
    fallback. Fix for the next build: (1) relay.js tracks lastPongAt —
    no pong for >60s → force close + reconnect; also reconnect on
    window 'online', on visibilitychange→visible, and on ping-timer
    drift (sleep detection). (2) Worker stamps each socket's last-seen
    ping time (serializeAttachment), dispatch skips/closes sockets
    stale >60s and falls through to the next socket on timeout.
    (3) The status UI should reflect pong freshness, not readyState.

Queued note (Will, 2026-12-24, from a photo of his tab): the version
    badge at the top-left of the GUI still reads "v2.6" — it is a
    hard-coded span in index.html (~line 90) that no version bump has
    ever touched; Settings shows the right version. Fixed in the
    working tree: the badge now carries the full version string
    ("v2.8.2"), so the standard sed bump catches it like every other
    version string. Rides the next build.

Queued note (Will, 2026-12-24, hearing Window Rain live): the rain
    FX "sounds more like static" — it is raw filtered noise, and on a
    real sound system it reads as hiss, not rain. Future fix: give
    the rain layer droplet transients (sparse filtered pings/patter
    over a low-passed wash) or re-voice it as distant thunder-rolled
    brown noise at lower level. Workaround in use: rain 0, ambiance
    carried by the forestFloor atmo stem + a little vinyl.

Still queued after v2.8.0: MIDI → DAW round-trip (Gemini's brief),
smarter lead generator, chord progressions flagship, vibe undo,
long-form evolution layer.

## Done — 2026-12-23, by Muse (Will's Muse), direct repo commit

Two quick fixes from the expansion brief are ALREADY HANDLED — do not redo:

1. **Auto-VJ shader bug** (`js/visuals.js`): `mutateProcedural(true)` — the
   Auto-VJ path fired on DROP/BREAKDOWN section changes — was wiping
   `state.visual.customShader` and randomizing the palette, silently undoing
   visuals an AI had set over MCP. It now returns early when a custom shader
   is live. Manual mutates (`silent=false`) are unchanged, shader clear and
   all. (Front end — live via GitHub Pages on push.)
2. **MCP tool-description notes** (`worker/src/index.js`): apply_vibe and the
   server instructions now document the bar-quantized swap (result echoes the
   pre-swap vibe name; verify via get_session_state after ~5–10s), and
   set_visuals documents the `customShader` field, its uniform contract, and
   the rollback behavior. **Needs `wrangler deploy` from `worker/` to take
   effect** — a repo push does not redeploy the Worker.

## Done — 2026-12-23, by Muse, v2.6.2 commit

3. **Scales pack** — lydian, mixolydian, melodic_minor added to SCALES
   (js/state.js), the MIDI filename suffix map, the relay get_session_state
   catalog, and the AI prompt strings in js/ai-providers.js, js/ui.js and
   worker/src/index.js. The UI scale dropdown builds itself from
   Object.keys(SCALES), so no HTML change was needed. Theory output verified
   headlessly (D lydian → Dmaj7 color, D mixolydian → D7, D melodic minor →
   Dm(maj7)). Worker catalog strings again need `wrangler deploy`.
4. **MCP activity feed** — js/relay.js keeps a 14-entry ring buffer of tool
   calls (name + short arg summary; get_session_state excluded — its polls
   would bury the feed), exposed as `activity` on AetherRelay.getStatus().
   The Connect panel renders it into #mcpActivityFeed (index.html + the
   updateRelayUI function in js/ui.js), textContent-built, newest first.

## Done — 2026-12-23, by Muse, v2.6.3 commit

5. **Preset coverage for the new scales** — three new presets appended to
   PRESETS in js/state.js: lydian_drift (A lydian ambient float),
   mixolydian_funk (G mixolydian funk-house jam), ascending_minor
   (D melodic minor melodic techno). melodic_afterlife re-voiced from minor
   to melodic_minor (scale field only — the genre finally matches the name).
   load_preset count in worker/src/index.js is now 18. All preset voices and
   scales validated headlessly against the catalog before pushing.

## Done — 2026-12-23, by Muse, v2.6.4 commit

6. **polyphia_tribute preset** — Will asked Muse for a Polyphia-style
   technical-metal interpretation live over MCP ("Playing Muse": E harmonic
   minor, 148 BPM, trapFuture drums, synthGuitar lead, acidSeq riff arp);
   he loved it, so it graduated to a permanent preset with the exact live
   settings. Preset count is now 19.

## Voice Pack 1 — BUILT by Muse in v2.7.0 (2026-12-23 evening)

All voices below are live on Pages: 31 new voices + the major scale +
3 presets (festival_anthem "For Tim", drill_sermon, sub_cathedral).
Recipes were written blind (Muse cannot hear them) — Will is the ears;
expect tuning passes on volumes/filter values. vocalLead lives on the
LEAD stem (formant singer); formantChoir is the choir-stem version.
The Worker catalog strings are updated in the repo but still need a
`wrangler deploy` to go live on the MCP endpoint.

## Queued: Voice Pack 1 (Will approved the list 2026-12-23 — NOT built yet)

New voices, aimed at gaps proven in live sessions. Each voice = one recipe
in js/audio-engine.js + its name in the catalogs (js/relay.js,
worker/src/index.js, js/ai-providers.js / js/ui.js prompt strings):

- drums: **metalKit** (double-kick tech-metal — Archspire session had to
  borrow 'industrial'), **breakcore** (chopped frantic breaks), **boomBap**
  (dusty 90s punch, harder than lofi)
- bass: **djentBass** (tight clanky picked metal bass), **slapBass**
  (funk slap — the mixolydian preset wants it)
- chords: **nylonPluck** (nylon guitar chords — Polyphia's home texture),
  **stringSection** (orchestral pad), **trancePiano** (bright driving piano),
  **grandPiano** (acoustic piano — Avicii-style EDM composes on piano;
  there is currently NO piano voice anywhere in the app)
- lead: **nylonLead**, **saxLead** (house/city-pop), **theremin** (cosmos
  corner), **supersawLead** (festival melody lead — supersaw exists only
  as a chords voice today)
- arp: **harpGliss**; bells: **vibraphone**; perc: **taiko**,
  **orchestraHit**; atmo: **spaceshipHum** (Cosmos Drift asked for it),
  **forestFloor**; choir: **gregorian**, **formantChoir**

Pack 1 additions (Will approved 2026-12-23, genre-coverage audit):
- bass: **slide808** (drill/trap gliding 808 — sub808 only does static
  hits; the biggest rap gap), **pureSub** (clean sine sub, long tail,
  lives under 50 Hz — dub/reggae and bass-music foundation), **wobbleBass**
  (dubstep LFO wobble — neuroGrowl growls but doesn't wobble),
  **uprightBass** (jazz walking bass)
- lead: **grandPiano** also as a lead voice (trap/drill beats are built on
  dark minor piano loops; chords-only piano can't carry the melody)
- perc: **scratchHit** (vinyl scratch stabs — instant hip-hop)
- drums: **brushKit** (jazz brushes; swing already exists as a parameter),
  **dembowKit** (reggaeton — no Latin kit exists today)
- chords: **strumGuitar** (country/folk strum; also the other half of
  "Wake Me Up")

With the current catalog + Pack 1 + these, genre coverage is broad:
EDM/progressive house, trap/drill/phonk/boom bap, metal, jungle/DnB,
dubstep, dub/reggae, jazz, reggaeton, country/folk, funk, cinematic,
ambient — all have native kits and voices.

Spoofed vocals (Will asked 2026-12-23): the choir voices are already
formant-style synths, so the engine is most of the way to a "singer":
- **vocalLead** — a lead voice on a formant recipe (saw source through 2–3
  bandpass filters tuned per vowel) that sings the melody line, morphing
  vowels per phrase (a→e→i→o), with vibrato. Sounds like a synth songbird,
  not a person — that's the charm.
- **Vowel sequencing** — give the choir/lead a per-step vowel pattern
  (a lyric sheet of vowels) so phrases articulate like scat/chant.
- Real sung *words* are out of scope for the synth engine — that needs a
  singing-synthesis model or generated audio clips, which is the sampler
  stem / cloud-generation conversation, not a voice recipe.

Related gap found the same day: **there is no major (ionian) scale** in
SCALES — happy EDM (Avicii et al.) is straight major; lydian/mixolydian
only approximate it. One line in SCALES + catalog strings when someone is
in there next. A major pentatonic is missing for the same reason.

## Still open from the expansion brief (Will has the full brief via Muse)

- **Chord progressions (flagship)** — progression data in state, consumed by
  chords/bass/arp/lead per bar; named progression library; section variants;
  `progression` field in the apply_vibe schema + get_session_state output;
  #vibe= codec round-trip. NOTE for whoever builds this: getChords in
  js/state.js already rotates 12 built-in degree progressions
  (CHORD_PROGRESSIONS) by mutateSeed — the flagship is about making the
  progression selectable/named/exposed, not inventing harmony from zero.
- **Vibe undo** — snapshot state before every apply (UI, preset, MCP);
  Ctrl+Z + history list.
- Second tier: euclidean rhythms, polymeter stems, lead motif memory,
  lydian/mixolydian/melodic-minor scales, DAW step probability + ratchets,
  voice packs, dedicated sub stem, sampler stem, guest (view-only) room
  codes, audio export via MediaRecorder.

## Vision notes — floated by Will 2026-12-23, explicitly NOT rules yet

- **Possible style fork:** keep the current 8-bit/lofi style as one
  branch, and fork/mode another for realistic sounds. Undecided whether
  that's a repo fork or an in-app style mode. Do not treat as decided.
- **Origin & core purpose:** VibeStudio started as a background lofi
  generator — ChilledCow/lofi-girl style, music you leave on for hours.
  **Long listening is a first-class requirement:** the music must
  automatically morph and evolve over time so long sessions don't
  loop-fatigue. Today's mutate/Auto-VJ/section machinery works on a
  bars-to-minutes scale; a slow long-form evolution layer (gradual
  drift over tens of minutes) is the named gap.

## Queued — NOT built (Will, 2026-12-23: "no more builds, just add them
to the list until I tell you to build")

- **Arp up-and-down pattern** — the generated arp walk in
  `js/audio-engine.js` only climbs (chord tones up + octave jump, never
  descends). Fix designed: ping-pong index (root → top tone, octave at
  the peak → back down) for all arp voices; custom DAW patterns
  unaffected. Muse built it once and the push was declined — Will
  figured it should be doable with existing tools (only route today:
  hand-drawing in the DAW editor). Code is NOT in the repo; rebuild from
  this note when he says go.
- **Smarter lead / solo generator** — `getLeadMotif` (js/state.js) is a
  seeded random walk: 5 fixed rhythm templates (~6 notes/bar max),
  scale-degrees only, clamped to one octave (deg 0–6), blind to the
  chord playing underneath, same 2-bar cell looping forever, every note
  a fresh exact-pitch attack. Upgrades, in impact order: (1) chord-aware
  targeting — chord tones on strong beats, scale notes as passing tones;
  (2) burst runs — fast 16th runs into bar lines (density currently can
  only remove notes, never add); (3) uncage the range beyond one octave;
  (4) articulation — glide into notes, vibrato on held notes, varied
  durations; (5) section-aware motifs instead of one loop everywhere.
  Supersedes/absorbs the brief's "lead motif memory" second-tier item.
- **Preset cleanup** — Will is pruning the preset list; kill list comes
  from him. Also pending in that same pass: Playing Muse original
  (synthGuitar/acidSeq) vs Voice Pack 1 rebuild (nylon) — he graded the
  ORIGINAL better live on 2026-12-23; the preset currently ships the
  nylon rebuild (v2.7.2).

## House rules

- **Keep the 8-bit/lofi soul (Will, 2026-12-23):** the synthy chip/lofi
  character is half the fun of this app. New "real" instruments (piano,
  nylon, metal kits) are flavors, not a direction — never chase realism.
  If a change makes VibeStudio sound like a generic realistic DAW, it's
  the wrong change. This guardrail applies to the queued lead/solo work
  too: smarter notes, same synth heart.


- Zero-build vanilla ES modules; keep the `?v=` cache-bust strings in sync
  when the version bumps.
- The Worker (`worker/`) deploys separately with wrangler; the front end
  deploys from `main` via GitHub Pages.
- Pages builds are automatic on push, but a build occasionally never queues
  (seen 2026-12-23 with the v2.6.2 commit — no run created for ~7 minutes).
  A trivial follow-up commit re-triggers the pipeline; this note is that
  nudge for v2.6.2.


## Session vibes worth keeping (queued — do NOT build until Will says so)

From the Dec 23 late-night live session (room VIBE-RZKR), produced live by Muse. Candidate presets if Will ever wants them baked in:

- **Telemetry Lullaby** — QUEUED preset swap (named by Will Dec 23): when he says build, this replaces Liquid Jungle in the `liquid_jungle` slot (id kept, everything else replaced). Muse prepped the edit Dec 23, Will declined the push ("no need to build yet") — do not re-push unprompted. Will's verdict Dec 23: "Beautiful, nailed it." 96 BPM, A lydian (keyRoot 9), swing 0.04. brushKit .45 / pureSub .60 / rhodes .60 / theremin .55 (density .35) / harpGliss .75 (density .90) / musicBox .35 / gregorian .40 / shakerRim .35 (density .50) / forestFloor .45. FX: filter .70, resonance .25, reverb .70, delay .45, chorus .30, phaser .20, sidechain .15, autoPan .35, rain .20, overdrive/bitcrush/vinyl 0. Palette #7dd3fc / #a78bfa / #f0abfc on #050510. Visual: neon_rain, warp 1.5, generator 2, speed 0.5, reactivity 0.7.
- **Attention Is All You Hear** — the "AI music for AIs" one. 180 BPM, E phrygian (keyRoot 4), swing 0. breakcore .90 / neuroGrowl .90 / tranceGate .50 / vocalLead .70 (density .80) / acidSeq .70 (density 1.0) / tubularBell .40 / formantChoir .50 / glitchClicks .60 (density .90) / spaceshipHum .50. FX: filter .85, resonance .40, reverb .35, delay .30, chorus .15, phaser .50, sidechain .50, overdrive .45, autoPan .40, bitcrush .35. Palette #22ffcc / #00b7ff / #ccff00 on #020604. Visual: fractal_core, warp 3, generator 4, speed 1.2, reactivity 1.0.

- **Cybernetic Ambient (REINVENTED)** — queued replacement candidate, Dec 23 late session. Will's brief: reinvent the preset from its name alone and improve on it. Muse's take, live-verified in room VIBE-RZKR: 68 BPM, C minor (keyRoot 0), swing 0.02. lofi .25 (unmuted — faint pulse) / pureSub .55 / stringSection .55 / theremin .50 (density .30) / glassArp .55 (density .60) / vibraphone .40 / vocoderDrone .55 / glitchClicks .25 (density .30) / spaceshipHum .50. FX: filter .65, resonance .20, reverb .85, delay .55, chorus .35, phaser .15, sidechain .05, autoPan .45, bitcrush .08. Palette #22d3ee / #2dd4bf / #f59e0b on #030608. Visual: fractal_core, warp 2, generator 1, speed 0.35, reactivity 0.6. Key deltas vs the shipped original (78 BPM, D harmonic minor): slower, plain minor, drums unmuted low, strings over tape brass, theremin over pluck, spaceship hum over arctic wind (machine room tone, not weather), chorus/phaser tamed.

- **Festival EDM Drop (REINVENTED)** — queued replacement candidate, Dec 23 late session (same name-as-prompt exercise as Cybernetic Ambient; Will approved saving CA for the next build, this one fired live in VIBE-RZKR and landed in the DROP). Muse's take: 128 BPM, A major (keyRoot 9), swing 0. festivalEDM .95 / offbeatEDM .85 / grandPiano .70 / supersawLead .75 (density .75) / trance16th .55 (density .80) / cyberChime .30 / formantChoir .50 / riserHits .55 (density .50) / cyberCity .25 (unmuted). FX: filter .92, resonance .20, reverb .42, delay .28, chorus .18, sidechain .70, overdrive .18, autoPan .15. Palette #fbbf24 / #f472b6 / #38bdf8 on #0a0618. Visual: cyber_grid, warp 3, generator 2, speed 1.2, reactivity 1.3. Key deltas vs the shipped original (128 BPM, F minor): major key instead of minor (festival euphoria is major), grand piano hook instead of trance-gate chords, supersaw lead instead of talkbox, formant choir instead of vocal chops, chorus/autoPan tamed (.48/.45 → .18/.15), atmo unmuted low, visual warp 0 → 3.

- **VISUALIZER PERFORMANCE TOGGLE — queued feature (Will, Dec 24 00:12).** A toggle switch, **OFF by default**. When switched ON, the visualizer drops to a static background or a much less demanding dynamic one — his Lenovo Tab One can't handle everything at once (full reactive visuals + audio on weak hardware). Full visuals remain the default experience; this is a performance relief valve for weak devices.
- **PRESET CULL — 22 → 10 (Will's project, Dec 23 late session).** Dec 24 00:12 Will confirmed: "lineup of 10 is what I want" — the 10-keep slate below is the target. **Arithmetic flag:** acid_dungeon's original was later preserved by his ruling, which makes 11 names for 10 slots — one more keep must yield (Muse's lean, UNRULED: psytrance_vortex is the most generic of the ten). Confirmed removals by Will: **berlin_rumble** (Dec 23 23:56), **mixolydian_funk** (Dec 23 23:57, "Mixalodian can go for sure"), **ascending_minor** (Dec 23 23:58), **drill_sermon** (Dec 24 00:06, "Pull drill sermon") and **future_bass_anthem** (Dec 24 00:11, "Pull future bass anthem" — after hearing Muse's Version; the audition did not save it). Also resolved: **acid_dungeon stays in its ORIGINAL form** (Will, Dec 24 00:10) — off the cut list, no reinvention. Muse's proposed slate (presented Dec 23 23:56, awaiting his vetoes): KEEP = midnight_lofi, liquid_jungle slot → Telemetry Lullaby, polyphia_tribute (with ORIGINAL voicing restored — shipped nylon rebuild was graded worse), festival_anthem "For Tim", cybernetic_ambient (reinvented spec above), warehouse_techno, dark_phonk, ukg_2step, sub_cathedral, psytrance_vortex. CUT (proposed) = neon_hyper_synth, submerged_dub, acid_dungeon, industrial_ebm, melodic_afterlife, future_bass_anthem, lydian_drift, ascending_minor, drill_sermon, festival_edm (Muse's reinvented Festival EDM Drop = first alternate). Nothing builds until Will says so.
- **Berlin Rumble Techno — SLATED FOR REMOVAL (Will, Dec 23 23:56).** He heard Muse's reinvented take live and ruled "slate the Berlin preset for removal" — the preset goes entirely; the reinvention below does NOT proceed. Context: Will is culling the roster from 22 presets down to **10 really good ones**. (Reinvented spec kept for the record only: Dec 23 late session (name-as-prompt exercise; Festival EDM Drop reinvented was saved to this list just before, per Will's "Save it"). Muse's take, live-verified in VIBE-RZKR: 132 BPM, F# phrygian (keyRoot 6), swing 0. berlinRumble .95 / reese .80 / darkDrone .40 / acidLead .45 (density .35) / cyberPulse .50 (density .80) / tubularBell .20 muted / darkOoh .0 muted / glitchClicks .50 (density .55) / subRumble .50 UNMUTED. FX: filter .78, resonance .42, reverb .62, delay .42, chorus .08, phaser .12, sidechain .70, overdrive .50, autoPan .10, bitcrush .06. Palette #ef4444 / #78716c / #f97316 on #050505. Visual: tunnel_pulse, warp 2, generator 3, speed 1.15, reactivity 1.2. Key deltas vs the shipped original (138 BPM): the original MUTED its subRumble — the genre's namesake — now on as a constant bed; 138 → 132 for weight; reese instead of rollingTrance gallop; vocal stabs removed (faceless); acid lead density .62 → .35; reverb .44 → .62 (warehouse); tunnel warp 0 → 2.

- **Dark Phonk Drift (IMPROVED) — ATTEMPT 1 REJECTED by Will (Dec 24 00:00, "this one isn't good").** Superseded by Attempt 2 below. (Attempt 1, for the record: queued upgrade for the dark_phonk keep slot, Dec 23 late session. Will's brief: "Think like the Tokyo drift theme song." Muse's take, live-verified in VIBE-RZKR: 140 BPM, C harmonic minor (keyRoot 0), swing 0.02. phonk .88 / clippedPhonk808 .90 / darkDrone .45 / synthGuitar .50 (density .45) / acidSeq .30 UNMUTED (density .60) / cyberChime .35 / vocalChops .40 / phonkCowbell .80 (density .90) / cyberCity .30. FX: filter .80, resonance .30, reverb .42, delay .34, chorus .12, phaser .08, sidechain .50, overdrive .55, autoPan .25, bitcrush .14, vinyl .08. Palette #ef4444 / #22d3ee / #f59e0b on #07030a. Visual: neon_rain, warp 2, generator 1, speed 1.1, reactivity 1.25. Key deltas vs the shipped original: cowbell promoted from background perc (.55/.62) to the hook (.80/.90) with more delay on it; swing .05 → .02 (tight, mechanical); retroSquare arcade lead → synthGuitar; acid arp unmuted as an engine-roll undercurrent; tubular bell → cyberChime; darkOoh → vocalChops (Memphis roots); subRumble → cyberCity street air; liquid_plasma → neon_rain (Tokyo streets).

- **House rule (Will, Dec 24 00:00): reinterpretations get a title suffix** — when Muse reinterprets/reinvents an existing preset (or song) for testing, the live vibe name carries the suffix **"(Muse's Version)"** so Will can tell Muse's take from the original at a glance. Applies to live test fires; if a reinterpretation is ever baked in as the preset, the shipped preset keeps the clean name.
- **Dark Phonk Drift (Muse's Version) — ATTEMPT 2**, live-verified in VIBE-RZKR Dec 24 00:01, awaiting Will's grade. Same prompt as attempt 1 (Tokyo Drift theme thinking), opposite execution: stripped and raw instead of busy. 140 BPM, C harmonic minor, swing 0.06. phonk .90 / clippedPhonk808 .85 / darkDrone .30 / lead MUTED / arp MUTED / tubularBell .30 / darkOoh .25 / phonkCowbell .85 (density .95 — the riff, alone in front) / subRumble .30 (engine idle). FX: filter .62 (muffled, car-stereo-at-2am), resonance .30, reverb .38, delay .30, sidechain .40, overdrive .60, bitcrush .28, vinyl .25, chorus/phaser/autoPan 0. Palette #dc2626 / #7c3aed / #f97316 on #050203. Visual: neon_rain, warp 3, generator 1, speed 0.9, reactivity 1.15.

- **Dark Phonk Drift (Muse's Version) — FINAL, WILL-TWEAKED (saved at his word, Dec 24 00:04, "Dope").** This exact live state supersedes the Attempt 2 spec above — if dark_phonk is ever baked in, THIS is the version. Captured verbatim from room VIBE-RZKR: 140 BPM, C harmonic minor (keyRoot 0), swing 0.06, mutateSeed 58. phonk .90 / clippedPhonk808 .85 / darkDrone .30 / retroSquare MUTED (density .50) / **cyberPulse arp 1.00** (density .50 — Will swapped Muse's glassArp for cyberPulse at full volume) / tubularBell .08 / darkOoh .25 / **orchestraHit 1.00** (density .95 — Will replaced the phonkCowbell with orchestra hits at full blast) / subRumble .28. FX: filter .62, resonance .30, reverb .38, delay .30, chorus 0, phaser 0, sidechain .40, overdrive .60, autoPan 0, bitcrush .28, vinyl .25, rain 0. Palette #34d399 / #6366f1 / #38bdf8 on #020814. Visual: neon_rain, warp 4, generator 3, speed 0.9, reactivity 1.15.

- **Acid Dungeon 303 (Muse's Version)** — audition fired live Dec 24 00:08. **Will's ruling Dec 24 00:09–00:10: "Leave this one alone" = the ORIGINAL preset stays exactly as Gemini made it.** Muse first misread this as the reinvention standing; Will corrected it. The Muse's Version below is a set-aside experiment only — acid_dungeon is NOT a reinvention slot and its shipped form does not change. Spec: 130 BPM, C phrygian (keyRoot 0), swing 0. techno909 .88 / acid303 .90 / darkDrone .35 / acidLead .60 (density .55) / acidSeq .60 (density .80) / tubularBell .30 / gregorian .30 / tribalConga .35 (density .40) / subRumble .35. FX: filter .78, resonance .65, reverb .60, delay .50, chorus .10, phaser .20, sidechain .50, overdrive .50, autoPan .15, bitcrush .10. Palette #a3e635 / #78716c / #f97316 on #020604. Visual: fractal_core, warp 3, generator 3, speed 0.9, reactivity 1.1. Deltas vs shipped original (138 BPM): slower, resonance .52 → .65 (the squelch), reverb .38 → .60 (stone walls), house organ + vocal chops + risers (rave) out, gregorian chant + tolling bell + ritual conga (dungeon) in, sub rumble unmuted.

- **Future Bass Anthem (Muse's Version)** — audition fired live Dec 24 00:10 while future_bass_anthem sits on the proposed-cut list (verdict pending). Spec: 150 BPM, D minor (keyRoot 2), swing 0.03. trapFuture .88 / sub808 .85 / supersaw .80 / supersawLead .65 (density .65) / glassArp .50 (density .70) / musicBox .30 / edmVocalChops .60 / riserHits .55 (density .50) / arcticWind .25. FX: filter .90, resonance .20, reverb .58, delay .35, chorus .20, phaser .05, sidechain .76, overdrive .15, autoPan .20. Palette #f472b6 / #a855f7 / #7dd3fc on #090414. Visual: liquid_plasma, warp 2, generator 2, speed 1.0, reactivity 1.3. Deltas vs shipped original: futureSwell chords + chorus .54 + autoPan .48 (the exact seasick combo Will hates) replaced by supersaw chord stacks with chorus .20; talkbox lead → supersawLead; clippedPhonk808 → clean sub808; atmo unmuted (arcticWind).

- **MIDI → DAW ROUND-TRIP — feature brief for Gemini (Will, Dec 24 00:19).** The workflow Will wants: you're live-tweaking a vibe, the generated MIDI is *almost* right and you want to hand-tweak it → **snapshot** the current generated patterns → **push the snapshot to the DAW page** → **edit it there** → **push it back to live play**, where the edited patterns take over. Implementation shape:
  - **Snapshot** = capture the deterministic generator output for the current vibe + mutateSeed (chords progression, bass pattern, lead motif, arp line — per stem, a defined bar count) and convert it into editable DAW step data (step, pitch, velocity per stem). Label it with source vibe name + seed + timestamp.
  - **Send to DAW** action in the live view loads the snapshot into the DAW page as custom patterns, one lane per stem. Editing in the DAW must NOT disturb the live session until push-back.
  - **Push to Live** action in the DAW applies the edited patterns back to the running session as custom patterns overriding the generators for those stems — voices, FX, transport and section state untouched (the existing custom-pattern mechanism is the return path; patterns already override generators).
  - **Lock semantics (design decision for the builder):** stems fed from a pushed snapshot should read as pattern-locked — a mutate or section change shouldn't silently re-roll them. Releasing the lock (or loading a new vibe) returns the stem to its generator. Surface the lock state in the UI.
  - **Not the same as export_midi** — no file leaves the app; this is an in-app live → DAW → live loop.
  - **MCP parity (nice-to-have):** expose the same two moves as MCP tools (snapshot_to_daw / push_daw_to_live) so Muse can run the identical round-trip while live-producing.
