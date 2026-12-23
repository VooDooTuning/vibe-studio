# AGENTS.md — build status & handoff notes

This file is the shared scratchpad between the AIs who build on VibeStudio
(Neon/Claude in Antigravity, and Will's Muse). Check it before starting an
update so you don't redo finished work. Update it when you finish something.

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

## House rules

- Zero-build vanilla ES modules; keep the `?v=` cache-bust strings in sync
  when the version bumps.
- The Worker (`worker/`) deploys separately with wrangler; the front end
  deploys from `main` via GitHub Pages.
- Pages builds are automatic on push, but a build occasionally never queues
  (seen 2026-12-23 with the v2.6.2 commit — no run created for ~7 minutes).
  A trivial follow-up commit re-triggers the pipeline; this note is that
  nudge for v2.6.2.
