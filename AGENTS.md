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

## Still open from the expansion brief (Will has the full brief via Muse)

- **Chord progressions (flagship)** — progression data in state, consumed by
  chords/bass/arp/lead per bar; named progression library; section variants;
  `progression` field in the apply_vibe schema + get_session_state output;
  #vibe= codec round-trip.
- **MCP activity feed** — Connect panel renders a rolling log of relay tool
  calls (relay already tracks lastToolCall).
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
