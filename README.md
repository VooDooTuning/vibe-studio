# VibeStudio v2.5.1

**Live App:** https://voodootuning.github.io/vibe-studio/

A zero-build, browser-based **9-stem generative synthesizer**, **WebGL visual synth**, and **Combo MIDI Visualizer** built with vanilla ES modules—hosted on **GitHub Pages** with zero-key Cloud AI and live Remote MCP control.

## Features
- **9-Stem Synthesizer & Mixer:** `drums`, `bass`, `chords`, `lead`, `arp`, `bells`, `choir`, `perc`, `atmo` with expanded voices (Karplus-Strong pluck, Neuro FM Growl, Acid 303, Clipped Phonk 808, Dub Stabs, House Organ, Tape Brass, Chiptune, Synth Guitar, Tubular Bell, Music Box, Vocal Chops, Vocoder Drone, retuned Industrial Hi-Hat).
- **Audio Stability Invariants:** Zero-hiss on-demand noise buffers (`Noise Bufs: 0` on idle/pause), dead-silent pause & `pagehide`/`beforeunload`/`unload` teardown, post-limiter master volume, inline Web Worker 25ms audio clock, disposable track-bus crossfade swap, cross-tab lock, atomic AI GLSL rollback, and live diagnostics.
- **Combo MIDI Visualizer & Multi-Track `.mid` Export:** Rolling high-DPI Piano Roll, 9×16 Step Matrix, Pinned Floating HUD, and zero-dependency **SMF Type 1 (`480` TPQ)** multi-track `.mid` export (`4 Bars` / `8 Bars`, `Unmuted Only` / `All Stems`).
- **Zero-Key Cloud AI + Live Remote MCP:**
  - **In-App Cloud AI:** Powered by [worker/src/index.js](./worker/src/index.js) on Cloudflare Workers (Gemini Free Tier primary with automatic Cloudflare Workers AI fallback).
  - **Live Remote MCP Connector:** Click **`● AI`** in the top bar, toggle **Live**, and paste your private room MCP URL into Claude, ChatGPT, Muse, or Cursor to let your AI subscription live-DJ the open browser tab.
  - **Optional BYOK:** Gemini, Claude, OpenRouter, and Custom OpenAI-Compatible endpoints with per-provider `localStorage` persistence and **Test Key** diagnostics.
- **DAW Keyboard Shortcuts:** `Space` (Play/Pause), `H` (Pinned HUD), `M` (Mutate), `C` (Chaos), `E` (Export `.mid`), `1`–`4` (Groove/Build/Drop/Break), `?` (Cheat-Sheet).

## Structure
```text
├── index.html              # Markup, inline PWA manifest, boot watchdog, ES module entry
├── .nojekyll               # Static GitHub Pages marker
├── css/styles.css          # Glassmorphic UI, sliders, tooltips, 16-step matrix styles
├── js/
│   ├── state.js            # Presets, music theory, pools, Arrangement, #vibe= codec
│   ├── audio-engine.js     # Web Audio 9-stem synths, FX rack, Web Worker clock, invariants
│   ├── visuals.js          # WebGL1 6×6 procedural synth, 7 worlds, atomic GLSL rollback
│   ├── midi-viz.js         # MIDI ring buffer, Rolling Piano Roll, 16-Step Matrix, Pinned HUD
│   ├── midi-export.js      # Zero-dependency SMF Type 1 (480 TPQ) .mid binary encoder
│   ├── ai-providers.js     # VibeStudio Cloud default + Gemini / Claude / OpenRouter / Custom BYOK
│   ├── relay.js            # Cloudflare Relay WebSocket MCP bridge + window.VibeStudio API
│   ├── ui.js               # Mixer/FX/Settings/Connect AI/Shortcuts bindings & diagnostics
│   └── main.js             # Acyclic hook wiring & boot watchdog clear
└── worker/                 # Cloudflare Worker (Workers AI + SQLite Durable Object MCP relay)
```

## Optional: Enable Gemini Free Tier Primary on Cloudflare Worker
In the Cloudflare Dashboard → **Workers & Pages → `aether-studio-relay` → Settings → Variables and Secrets**, add an encrypted secret named `GEMINI_API_KEY` from Google AI Studio. The Worker will automatically use Gemini first and fall back to Cloudflare Workers AI if Gemini ever hits its daily/minute cap.
