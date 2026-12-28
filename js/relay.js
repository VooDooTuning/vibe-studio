import {
  clamp, PRESETS, PROGRESSION_LIST, SCALES, FX_RANGES, VOICE_CATALOG, STEM_KEYS,
  getActiveChords, chordSymbol, generateChaosVibe, validateVibePatch, state, Arrangement
} from './state.js?v=2.14.0';
import { AudioEngine } from './audio-engine.js?v=2.14.0';
import { VisualEngine } from './visuals.js?v=2.14.0';
import { exportMidiFile } from './midi-export.js?v=2.14.0';
import { DawEditor } from './daw-editor.js?v=2.14.0';

// =========================================================================
// CLOUDFLARE RELAY + LIVE REMOTE MCP BRIDGE + GUEST VIEW-ONLY + AGENT API (v2.8.2)
// =========================================================================

// Live Cloudflare Worker Relay (Zero-Key Cloud AI + Remote MCP Bridge)
export const DEFAULT_RELAY_URL = 'https://aether-studio-relay.cajunvoodoo.workers.dev';

const RELAY_STORAGE_KEY = 'aether_v251_relay_settings';
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode() {
  let code = 'VIBE-';
  for (let i = 0; i < 4; i++) {
    code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return code;
}

function normalizeUrl(raw) {
  return String(raw || '').trim().replace(/\/+$/, '');
}

export const AetherRelay = (() => {
  let hooks = {
    onApplyVibe: () => {},
    onSyncUI: () => {},
    onUpdatePlayBtn: () => {},
    onUpdateArrangement: () => {},
    onToast: () => {},
    onStatusChange: () => {},
    onGuestSync: () => {}
  };

  let cfg = {
    relayUrl: DEFAULT_RELAY_URL,
    roomCode: generateRoomCode(),
    mcpEnabled: false
  };

  let ws = null;
  let reconnectTimer = null;
  let pingTimer = null;
  let guestSyncTimer = null;
  let lastPongAt = 0;    // last time the relay answered a ping — the socket is only 'connected' while this stays fresh
  let lastPingTickAt = 0; // last ping-interval tick — a big gap means the tab slept/froze
  let status = 'disconnected'; // disconnected | connecting | connected | error
  let lastError = '';
  let lastToolCall = null;
  let guestMode = false;
  let watchingCode = '';
  let guestCount = 0;
  const activityLog = []; // newest-first ring buffer of AI tool calls, shown in the Connect panel

  function summarizeToolCall(tool, a) {
    try {
      if (tool === 'apply_vibe') { const v = a.vibe || a; return 'apply_vibe → ' + (v.vibeName || 'patch'); }
      if (tool === 'load_preset') return 'load_preset → ' + (a.preset || '?');
      if (tool === 'set_stem') return 'set_stem ' + (a.stem || '?') + (a.voice ? ' → ' + a.voice : '') + (a.mute === true ? ' (muted)' : '');
      if (tool === 'fade_stem') return `fade_stem ${a.stem || '?'} → ${Math.round((a.targetVol ?? 0) * 100)}% (${a.bars || 4}b)`;
      if (tool === 'set_fx') return 'set_fx ' + Object.keys(a.fx || a).join(', ');
      if (tool === 'set_visuals') return 'set_visuals' + (a.visual && a.visual.customShader ? ' (custom shader)' : '') + (a.palette ? ' (palette)' : '');
      if (tool === 'transport_control') return 'transport ' + (a.action || '?') + (a.section ? ' ' + a.section : '');
      if (tool === 'export_midi') return 'export_midi ' + (a.bars || 8) + ' bars';
      if (tool === 'snapshot_to_daw') return 'snapshot_to_daw' + (Array.isArray(a.stems) ? ' (' + a.stems.join(',') + ')' : ' (all stems)');
      if (tool === 'push_daw_to_live') return 'push_daw_to_live' + (Array.isArray(a.stems) ? ' (' + a.stems.join(',') + ')' : '');
      if (tool === 'list_voices') return 'list_voices';
      return tool;
    } catch (e) { return tool; }
  }

  function toGuestCode(room) {
    const clean = String(room || cfg.roomCode || '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
    return clean.startsWith('VIBE-') ? ('WATCH-' + clean.slice(5)) : ('WATCH-' + clean.replace(/^WATCH-/, ''));
  }

  function toHostRoomCode(raw) {
    const clean = String(raw || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
    if (!clean) return '';
    if (clean.startsWith('WATCH-')) return 'VIBE-' + clean.slice(6);
    if (clean.startsWith('GUEST-')) return 'VIBE-' + clean.slice(6);
    return clean;
  }

  function getGuestCode() {
    return toGuestCode(cfg.roomCode);
  }

  function getGuestWatchUrl() {
    if (typeof window === 'undefined' || !window.location) return '';
    const base = window.location.href.split('#')[0].split('?')[0];
    return `${base}?watch=${encodeURIComponent(getGuestCode())}`;
  }

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(RELAY_STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        if (typeof saved.relayUrl === 'string' && saved.relayUrl.trim()) {
          cfg.relayUrl = normalizeUrl(saved.relayUrl);
        }
        if (typeof saved.roomCode === 'string' && saved.roomCode.trim()) {
          cfg.roomCode = saved.roomCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24) || generateRoomCode();
        }
        if (typeof saved.mcpEnabled === 'boolean') {
          cfg.mcpEnabled = saved.mcpEnabled;
        }
      }
    } catch (e) {}
    if (!cfg.relayUrl && DEFAULT_RELAY_URL) cfg.relayUrl = normalizeUrl(DEFAULT_RELAY_URL);
  }
  load();

  function persist() {
    try { localStorage.setItem(RELAY_STORAGE_KEY, JSON.stringify(cfg)); } catch (e) {}
  }

  function setHooks(next) {
    hooks = Object.assign(hooks, next || {});
  }

  function setStatus(nextStatus, err) {
    status = nextStatus;
    lastError = err || '';
    hooks.onStatusChange(getStatus());
  }

  function getConfig() {
    return Object.assign({}, cfg);
  }

  function getRelayUrl() {
    return normalizeUrl(cfg.relayUrl || DEFAULT_RELAY_URL);
  }

  function getMcpEndpointUrl() {
    const base = getRelayUrl();
    return base ? `${base}/mcp?room=${encodeURIComponent(cfg.roomCode)}` : '';
  }

  function getStatus() {
    return {
      status,
      error: lastError,
      roomCode: cfg.roomCode,
      guestCode: getGuestCode(),
      guestUrl: getGuestWatchUrl(),
      guestMode,
      watchingCode,
      guestCount,
      relayUrl: getRelayUrl(),
      mcpUrl: getMcpEndpointUrl(),
      mcpEnabled: cfg.mcpEnabled,
      lastToolCall,
      lastPongAt,
      socketAlive: status === 'connected' && !socketStale(),
      activity: activityLog
    };
  }

  function broadcastGuestSync(immediate) {
    if (guestMode || !ws || ws.readyState !== WebSocket.OPEN) return;
    const sendNow = () => {
      guestSyncTimer = null;
      if (guestMode || !ws || ws.readyState !== WebSocket.OPEN) return;
      try {
        ws.send(JSON.stringify({
          type: 'state_sync',
          ts: Date.now(),
          isPlaying: AudioEngine.isPlaying(),
          arrangement: Arrangement.getCurrent(),
          state: JSON.parse(JSON.stringify(state))
        }));
      } catch (e) {}
    };
    if (immediate) {
      if (guestSyncTimer) { clearTimeout(guestSyncTimer); guestSyncTimer = null; }
      sendNow();
    } else if (!guestSyncTimer) {
      guestSyncTimer = setTimeout(sendNow, 180);
    }
  }

  function saveConfig(next) {
    if (!next || typeof next !== 'object') return;
    const prevUrl = cfg.relayUrl;
    const prevRoom = cfg.roomCode;
    if (typeof next.relayUrl === 'string') cfg.relayUrl = normalizeUrl(next.relayUrl);
    if (typeof next.roomCode === 'string' && next.roomCode.trim()) {
      cfg.roomCode = next.roomCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24) || cfg.roomCode;
    }
    if (typeof next.mcpEnabled === 'boolean') cfg.mcpEnabled = next.mcpEnabled;
    persist();

    if (!cfg.mcpEnabled) {
      disconnect();
    } else if (cfg.relayUrl !== prevUrl || cfg.roomCode !== prevRoom || status !== 'connected') {
      connect();
    }
    hooks.onStatusChange(getStatus());
  }

  function regenerateRoomCode() {
    cfg.roomCode = generateRoomCode();
    persist();
    if (cfg.mcpEnabled) connect();
    else hooks.onStatusChange(getStatus());
    return cfg.roomCode;
  }

  // Unified structured command executor (shared by Remote MCP Bridge & window.VibeStudio)
  // Fix #1 (v2.11.0): Strict atomic validation — zero silent partial updates or dropped shaders.
  function executeTool(tool, args) {
    const a = args || {};
    if (guestMode && tool !== 'get_session_state' && tool !== 'list_voices') {
      return { applied: false, rejected: [{ field: 'role', value: 'guest', reason: 'Session is in Guest View-Only mode; mutations are disabled.' }] };
    }
    lastToolCall = { tool, at: Date.now() };
    // Log changes, not reads — get_session_state/list_voices polls would bury the feed.
    if (tool !== 'get_session_state' && tool !== 'list_voices') {
      activityLog.unshift({ text: summarizeToolCall(tool, a), at: Date.now() });
      if (activityLog.length > 14) activityLog.length = 14;
    }
    hooks.onStatusChange(getStatus());

    if (tool === 'list_voices') {
      return {
        stems: VOICE_CATALOG,
        scales: Object.keys(SCALES),
        progressions: PROGRESSION_LIST.map(p => ({ id: p.id, label: p.label, roman: p.roman })),
        fxRanges: FX_RANGES,
        visualModes: ['scene', 'procedural', 'world'],
        visualScenes: VisualEngine.SCENES.map(s => ({ id: s.id, name: s.name })),
        visualWorlds: VisualEngine.WORLDS,
        visualWarps: VisualEngine.WARPS.map((name, id) => ({ id, name })),
        visualGenerators: VisualEngine.GENS.map((name, id) => ({ id, name })),
        presets: PRESETS.map(p => ({ id: p.id, vibeName: p.vibeName, bpm: p.bpm })),
        producerGuide: {
          mixAndGain: {
            activeStems: 'Run 4-7 stems active (up to 8 for dense metal/EDM; all 9 at once = mud unless vols are disciplined). Sparse is a sound.',
            volRanges: {
              drums: '0.80-0.95 (0.66-0.74 as background)',
              bass: '0.85-1.0',
              chords: '0.30-0.60',
              lead: '0.50-0.80',
              arp: '0.40-1.0',
              bells: '0.10-0.45',
              choir: '0.25-0.50',
              perc: '0.20-0.50',
              atmo: '0.30-0.50 (keep 0 / muted for clean club/EDM/rap)'
            },
            mudRule: 'chords + choir + atmo all >0.5 with reverb >0.6 = mud.',
            punchRule: 'bass anchored near 1.0, sidechain 0.4-0.6, filter 0.55-0.7 leaves headroom.'
          },
          voiceQuirksAndPairings: {
            goToPairings: [
              'metalKit + djentBass (tech-metal)',
              'Argent / DOOM metal: metalKit + chainsawBass + argentChug + hellScream + anvilSlam + hellForge (120-165 BPM, hellfire_arena)',
              'phonk + clippedPhonk808 (dark phonk)',
              'berlinRumble + rollingTrance (techno)',
              'boomBap + uprightBass + rhodes (lofi)',
              'festivalEDM + offbeatEDM + supersaw + edmVocalChops (EDM)',
              'dnbBreak + reese + lofiKeysArp (liquid DnB)',
              'techno909 + fmBass + tapeBrass + vocoderChords (synthwave)',
              'Reggae / Dub: oneDrop + dubSub + reggaeSkank + melodica + dubSiren/bongoSync (74-86 BPM, swing 0.12-0.18, delay 0.45-0.65)',
              'Latin / Cumbia / Norteño: cumbiaKit + tubaOompah + accordion (90-108 BPM); Reggaeton: dembowKit + nylonPluck + bongoSync',
              'drumless/ambient: rhodes + angelicAhh + handpan + oceanSurf or fireplace'
            ],
            quirks: [
              'tubularBell is quiet (0.08-0.2 seasoning, not a layer)',
              'orchestraHit is loud (1.0 works as an accent, not a bed)',
              'phonkCowbell cuts hard — reserve strictly for phonk/drift',
              'acidSeq and synthGuitar cut hard — budget density 0.5-0.8',
              'slow/floating vibes: use rhodes chords, never futureSwell'
            ],
            fxStacks: [
              'dirt that breathes: overdrive 0.55-0.72 + bitcrush 0.22-0.28 + filter ~0.6 (OD+bitcrush both >0.7 eats bass)',
              'haze: reverb 0.55-0.68 + delay 0.30-0.55',
              'phaser 0.50-0.62 smears unison hits into a phasey wash (use deliberately)'
            ]
          },
          movementAndArrangement: {
            swing: '0-0.02 metal/techno (metal never swings), 0.05-0.06 phonk/lofi, up to ~0.18 funk/UKG',
            kickMap: '{GROOVE, BUILD, DROP, BREAKDOWN} -> 2|4|8|16|32|64 or per-bar arrays like [32,16,32,8]. BREAKDOWN is drums-out unless explicitly mapped.',
            snareMap: 'Same per-section/per-bar rate map for snare (fires in active kit tone; metalKit keeps clang layer). Combine kickMap:32 + snareMap:32 for native unison blast beats with full section awareness!',
            hatMap: 'Same per-section/per-bar rate map for hi-hats (e.g. hatMap:{BUILD:16} for hat rolls, or hatMap:{DROP:64} over blast beats).',
            rateMap: 'Same per-section/per-bar rate map for arp.',
            euclidean: 'On perc/arp: start with {hits:3, steps:8} or {hits:5, steps:16}.',
            breathe: '{depth: 0.2-0.35, bars: 8-16} on bells/chords/atmo for slow organic swells.',
            sectionFX: '{enabled:true, filterSweep:0.7-0.8, densityScale:0.65-0.75, fxThrow:0.7-0.8} is THE lever that makes drumless/ambient vibes build and drop.',
            fadesAndEvolution: 'Prefer fade_stem over 4-8 bars instead of hard volume cuts. longEvolution drifts densities/FX/palette — lock anything that must not wander. transport_control "section" restarts the target section; sections cycle automatically.'
          },
          customPatternsSchema: {
            whenToUse: 'Default to the generator (sections, kickMap/snareMap/hatMap unison blast beats & hat rolls, and evolution all live there). Hand-write customPatterns for polymeter (steps 4-32), exact motifs, or per-step prob/ratchets.',
            tradeoffs: 'A drums customPattern replaces the entire generated drum block (ignores sections & kit maps). Max 2 bars (32 steps). Always set locked:true or mutate/longEvolution will re-roll it.',
            shape: '{ "<stem>": { "enabled": true, "locked": true, "bars": 1|2, "steps": 4..32, "notes": [{ "step": 0..31, "midi": 36..84, "dur": 0.5..16, "vel": 0.2..1.2, "prob": 0.05..1, "ratchet": 1..4, "drumType": "kick|snare|hat|openHat|clap|tom|crash|perc (drums only)" }] } }'
          },
          rookieMistakes: [
            'Nesting stems under a "stems" key in apply_vibe — stems are FLAT keys inside {vibe:{drums:..., bass:...}}.',
            'Trusting instant read-back after bar-quantized apply_vibe — wait 5-15s and verify with get_session_state (or pass immediate:true).',
            'Omitting customPatterns in apply_vibe resets them to {} — re-include them or use set_stem for small tweaks.',
            'Calling export_midi unasked — NEVER export .mid unless the user explicitly requests it.',
            'Overwriting user-locked stems/patterns or protected presets — respect locks and jam 1-2 deliberate changes at a time.'
          ],
          visualsEtiquette: 'Match Animated Set to genre: lofi_room (lofi/chill), midnight_drive (synthwave/drive), orbital_cabin (ambient/techno), hellfire_arena (metal/DOOM/dark trap); worlds (neon_rain, fractal_core, etc.) for abstract. Keep palette bg dark. Suffix original compositions "(YourName\'s Version)".'
        }
      };
    }

    if (tool === 'get_session_state') {
      const arr = Arrangement.getCurrent();
      const chords = getActiveChords(state.keyRoot, state.scale, state.mutateSeed, state.progression, arr.name);
      const lockedStems = Object.entries(state.customPatterns || {})
        .filter(([, p]) => p && p.enabled && p.locked)
        .map(([k]) => k);
      return {
        state: JSON.parse(JSON.stringify(state)),
        arrangement: arr,
        activeChords: chords.map(c => chordSymbol(c, state.scale)),
        activeFades: AudioEngine.getActiveFades(),
        recording: AudioEngine.getRecordingState(),
        lockedStems,
        dawDraft: DawEditor.getDraftSummary(),
        guestRoom: { guestCode: getGuestCode(), guestUrl: getGuestWatchUrl(), guestCount },
        diagnostics: AudioEngine.getDiagnostics(),
        presets: PRESETS.map(p => ({ id: p.id, vibeName: p.vibeName, bpm: p.bpm })),
        catalog: {
          scales: Object.keys(SCALES),
          progressions: PROGRESSION_LIST.map(p => p.id),
          voices: Object.fromEntries(STEM_KEYS.map(s => [s, VOICE_CATALOG[s].voices.map(v => v.id)])),
          fxKeys: Object.keys(FX_RANGES),
          visualWarps: VisualEngine.WARPS,
          visualGenerators: VisualEngine.GENS,
          visualWorlds: VisualEngine.WORLDS.map(w => w.id),
          visualScenes: VisualEngine.SCENES.map(s => s.id)
        }
      };
    }

    if (tool === 'apply_vibe') {
      const vibe = a.vibe || a;
      if (!vibe || typeof vibe !== 'object' || Array.isArray(vibe)) {
        return { applied: false, appliedFields: [], rejected: [{ field: 'vibe', value: vibe, reason: 'vibe object is required.' }] };
      }
      const val = validateVibePatch(vibe, { paletteLocked: state.paletteLocked });
      if (val.normalized.visual && val.normalized.visual.customShader !== undefined) {
        const shaderCheck = VisualEngine.validateCustomShader(val.normalized.visual.customShader);
        if (!shaderCheck.ok) {
          val.rejected.push({ field: 'visual.customShader', value: '(GLSL source)', reason: shaderCheck.error });
          val.ok = false;
        } else {
          val.normalized.visual.customShader = shaderCheck.cleaned;
        }
      }
      if (!val.ok) {
        return {
          applied: false,
          atomicRejected: true,
          appliedFields: [],
          rejected: val.rejected,
          message: `Atomic validation failed (${val.rejected.length} invalid field${val.rejected.length === 1 ? '' : 's'}); nothing was changed. Call list_voices for exact valid names.`
        };
      }
      if (!val.appliedFields.length) {
        return { applied: false, appliedFields: [], rejected: [{ field: 'vibe', value: vibe, reason: 'Empty patch — no recognized fields provided.' }] };
      }
      const patch = val.normalized;
      let scheduled = 'immediate';
      if (AudioEngine.isPlaying()) {
        const sw = AudioEngine.requestSwap(() => {
          hooks.onApplyVibe(patch);
          broadcastGuestSync(true);
        }, null, { immediate: Boolean(a.immediate), autoStart: false });
        scheduled = sw.scheduled;
      } else {
        hooks.onApplyVibe(patch);
        AudioEngine.syncParams();
        broadcastGuestSync(true);
      }
      const targetName = patch.vibeName || state.vibeName;
      hooks.onToast(`🤖 AI loaded: ${targetName}`);
      return {
        applied: true,
        scheduled,
        appliedFields: val.appliedFields,
        rejected: [],
        targetVibeName: targetName,
        vibeName: state.vibeName,
        bpm: patch.bpm || state.bpm,
        isPlaying: AudioEngine.isPlaying()
      };
    }

    if (tool === 'load_preset') {
      const q = String(a.preset || '').toLowerCase().trim();
      const found = PRESETS.find(p => p.id.toLowerCase() === q || p.vibeName.toLowerCase() === q || p.vibeName.toLowerCase().includes(q));
      if (!found) {
        return {
          applied: false,
          appliedFields: [],
          rejected: [{ field: 'preset', value: a.preset, reason: `Preset not found: "${a.preset}".`, validOptions: PRESETS.map(p => p.id) }]
        };
      }
      const copy = JSON.parse(JSON.stringify(found));
      let scheduled = 'immediate';
      if (AudioEngine.isPlaying()) {
        const sw = AudioEngine.requestSwap(() => {
          hooks.onApplyVibe(copy);
          broadcastGuestSync(true);
        }, null, { immediate: Boolean(a.immediate), autoStart: false });
        scheduled = sw.scheduled;
      } else {
        hooks.onApplyVibe(copy);
        AudioEngine.syncParams();
        broadcastGuestSync(true);
      }
      hooks.onToast(`🤖 AI preset: ${found.vibeName}`);
      return {
        applied: true,
        scheduled,
        loaded: found.id,
        vibeName: found.vibeName,
        bpm: found.bpm,
        isPlaying: AudioEngine.isPlaying(),
        rejected: []
      };
    }

    if (tool === 'set_stem') {
      const stem = a.stem;
      if (!stem || !VOICE_CATALOG[stem]) {
        return {
          applied: false,
          appliedFields: [],
          rejected: [{ field: 'stem', value: stem, reason: `Invalid stem "${stem}".`, validOptions: STEM_KEYS }]
        };
      }
      const stemPatch = {};
      const allowedStemArgs = ['voice', 'vol', 'mute', 'density', 'kickMap', 'snareMap', 'hatMap', 'rateMap', 'euclidean', 'breathe'];
      for (const k of Object.keys(a)) {
        if (k === 'stem' || k === 'solo') continue;
        stemPatch[k] = a[k];
      }
      const val = validateVibePatch(Object.keys(stemPatch).length ? { [stem]: stemPatch } : {});
      if (a.solo !== undefined && typeof a.solo !== 'boolean') {
        val.rejected.push({ field: 'solo', value: a.solo, reason: 'solo must be boolean.' });
        val.ok = false;
      }
      if (!val.ok) {
        return { applied: false, atomicRejected: true, stem, appliedFields: [], rejected: val.rejected };
      }
      const clean = val.normalized[stem] || {};
      if (clean.voice !== undefined) state[stem].voice = clean.voice;
      if (clean.vol !== undefined) { AudioEngine.cancelStemFade(stem); state[stem].vol = clean.vol; }
      if (clean.mute !== undefined) state[stem].mute = clean.mute;
      if (clean.density !== undefined) state[stem].density = clean.density;
      if (Object.prototype.hasOwnProperty.call(clean, 'kickMap')) {
        if (clean.kickMap === null) delete state[stem].kickMap;
        else state[stem].kickMap = clean.kickMap;
      }
      if (Object.prototype.hasOwnProperty.call(clean, 'snareMap')) {
        if (clean.snareMap === null) delete state[stem].snareMap;
        else state[stem].snareMap = clean.snareMap;
      }
      if (Object.prototype.hasOwnProperty.call(clean, 'hatMap')) {
        if (clean.hatMap === null) delete state[stem].hatMap;
        else state[stem].hatMap = clean.hatMap;
      }
      if (Object.prototype.hasOwnProperty.call(clean, 'rateMap')) {
        if (clean.rateMap === null) delete state[stem].rateMap;
        else state[stem].rateMap = clean.rateMap;
      }
      if (Object.prototype.hasOwnProperty.call(clean, 'euclidean')) {
        if (clean.euclidean === null) delete state[stem].euclidean;
        else state[stem].euclidean = clean.euclidean;
      }
      if (Object.prototype.hasOwnProperty.call(clean, 'breathe')) {
        if (clean.breathe === null) delete state[stem].breathe;
        else state[stem].breathe = clean.breathe;
      }
      const appliedFields = val.appliedFields.slice();
      if (typeof a.solo === 'boolean') {
        state.soloStem = a.solo ? stem : (state.soloStem === stem ? null : state.soloStem);
        appliedFields.push('solo');
      }
      if (!appliedFields.length) {
        return { applied: false, stem, appliedFields: [], rejected: [{ field: 'set_stem', value: a, reason: `Provide at least one field (${allowedStemArgs.concat(['solo']).join(', ')}).` }] };
      }
      AudioEngine.syncParams();
      hooks.onSyncUI();
      broadcastGuestSync();
      return { applied: true, stem, appliedFields, rejected: [], config: state[stem], soloStem: state.soloStem };
    }

    if (tool === 'fade_stem') {
      const stem = a.stem;
      const rejected = [];
      if (!stem || !VOICE_CATALOG[stem]) {
        rejected.push({ field: 'stem', value: stem, reason: `Invalid stem "${stem}".`, validOptions: STEM_KEYS });
      }
      const targetVol = Number(a.targetVol !== undefined ? a.targetVol : a.target);
      if (!Number.isFinite(targetVol) || targetVol < 0 || targetVol > 1) {
        rejected.push({ field: 'targetVol', value: a.targetVol ?? a.target, reason: 'targetVol must be a number between 0 and 1.' });
      }
      const bars = a.bars === undefined ? 4 : Number(a.bars);
      if (!Number.isFinite(bars) || bars < 0.25 || bars > 32) {
        rejected.push({ field: 'bars', value: a.bars, reason: 'bars must be a number between 0.25 and 32.' });
      }
      if (rejected.length) return { applied: false, atomicRejected: true, appliedFields: [], rejected };
      const res = AudioEngine.fadeStem(stem, targetVol, bars, {
        unmute: a.unmute !== false,
        muteAtZero: Boolean(a.muteAtZero)
      });
      hooks.onSyncUI();
      broadcastGuestSync();
      hooks.onToast(`🎚 Fade ${stem.toUpperCase()} → ${Math.round(targetVol * 100)}% (${bars}b)`);
      return Object.assign({ applied: true, appliedFields: [`${stem}.fade`], rejected: [] }, res);
    }

    if (tool === 'set_fx') {
      const hasNested = a.fx !== undefined || a.sectionFX !== undefined;
      const patch = {};
      if (hasNested) {
        if (a.fx !== undefined) patch.fx = a.fx;
        if (a.sectionFX !== undefined) patch.sectionFX = a.sectionFX;
      } else {
        patch.fx = a;
      }
      const val = validateVibePatch(patch);
      if (!val.ok || !val.appliedFields.length) {
        return {
          applied: false,
          atomicRejected: true,
          appliedFields: [],
          rejected: val.rejected.length ? val.rejected : [{ field: 'fx', value: a, reason: 'Provide at least one valid FX or sectionFX key.' }]
        };
      }
      if (val.normalized.fx) state.fx = Object.assign({}, state.fx, val.normalized.fx);
      if (val.normalized.sectionFX) state.sectionFX = Object.assign({}, state.sectionFX || { enabled: true, filterSweep: 0.75, densityScale: 0.65, fxThrow: 0.65 }, val.normalized.sectionFX);
      AudioEngine.syncParams();
      hooks.onSyncUI();
      broadcastGuestSync();
      return { applied: true, appliedFields: val.appliedFields, rejected: [], fx: state.fx, sectionFX: state.sectionFX };
    }

    if (tool === 'set_visuals') {
      const patch = {};
      if (a.visual !== undefined) {
        patch.visual = Object.assign({}, a.visual);
      } else {
        // Also accept flat visual keys (e.g. { mode: 'scene', scene: 'lofi_room' }) just like set_fx
        const flatVisKeys = ['mode', 'scene', 'world', 'warp', 'generator', 'speed', 'reactivity', 'maxBrightness', 'customShader', 'autoVj', 'quality'];
        const flatVis = {};
        for (const k of flatVisKeys) {
          if (a[k] !== undefined) flatVis[k] = a[k];
        }
        if (Object.keys(flatVis).length) patch.visual = flatVis;
      }
      if (patch.visual && patch.visual.scene !== undefined && patch.visual.mode === undefined) {
        patch.visual.mode = 'scene';
      }
      if (a.palette !== undefined) patch.palette = a.palette;
      const val = validateVibePatch(patch, { paletteLocked: state.paletteLocked });
      if (val.normalized.visual && val.normalized.visual.customShader !== undefined) {
        const shaderCheck = VisualEngine.validateCustomShader(val.normalized.visual.customShader);
        if (!shaderCheck.ok) {
          val.rejected.push({ field: 'visual.customShader', value: '(GLSL source)', reason: shaderCheck.error });
          val.ok = false;
        } else {
          val.normalized.visual.customShader = shaderCheck.cleaned;
        }
      }
      if (!val.ok || !val.appliedFields.length) {
        return {
          applied: false,
          atomicRejected: true,
          appliedFields: [],
          rejected: val.rejected.length ? val.rejected : [{ field: 'set_visuals', value: a, reason: 'Provide valid visual and/or palette fields.' }]
        };
      }
      if (val.normalized.visual) state.visual = Object.assign({}, state.visual, val.normalized.visual);
      if (val.normalized.palette) state.palette = Object.assign({}, state.palette, val.normalized.palette);
      VisualEngine.resize();
      hooks.onSyncUI();
      broadcastGuestSync();
      return { applied: true, appliedFields: val.appliedFields, rejected: [], visual: state.visual, palette: state.palette };
    }

    if (tool === 'transport_control') {
      const action = a.action;
      if (action === 'play') { AudioEngine.start(); hooks.onUpdatePlayBtn(AudioEngine.isPlaying()); }
      else if (action === 'pause') { AudioEngine.stop(); hooks.onUpdatePlayBtn(false); }
      else if (action === 'toggle') { hooks.onUpdatePlayBtn(AudioEngine.togglePlay()); }
      else if (action === 'section') {
        const sec = String(a.section || 'GROOVE').toUpperCase();
        if (!['GROOVE', 'BUILD', 'DROP', 'BREAKDOWN'].includes(sec)) {
          return { applied: false, appliedFields: [], rejected: [{ field: 'section', value: a.section, reason: 'Invalid section.', validOptions: ['GROOVE', 'BUILD', 'DROP', 'BREAKDOWN'] }] };
        }
        Arrangement.forceSection(sec);
        AudioEngine.syncParams();
        hooks.onUpdateArrangement();
        hooks.onToast('🤖 AI Section: ' + sec);
      } else if (action === 'mutate') {
        VisualEngine.mutateProcedural(false);
        hooks.onToast('🤖 AI Mutated pattern');
      } else if (action === 'chaos') {
        const chaos = generateChaosVibe();
        if (AudioEngine.isPlaying()) AudioEngine.requestSwap(() => { hooks.onApplyVibe(chaos); broadcastGuestSync(true); }, null, { autoStart: false });
        else { hooks.onApplyVibe(chaos); AudioEngine.syncParams(); }
        hooks.onToast('🤖 AI Chaos: ' + chaos.vibeName);
      } else {
        return { applied: false, appliedFields: [], rejected: [{ field: 'action', value: action, reason: `Unknown transport action "${action}".`, validOptions: ['play', 'pause', 'toggle', 'section', 'mutate', 'chaos'] }] };
      }
      broadcastGuestSync(true);
      return { applied: true, action, isPlaying: AudioEngine.isPlaying(), arrangement: Arrangement.getCurrent(), rejected: [] };
    }

    if (tool === 'export_midi') {
      const res = exportMidiFile({ bars: a.bars === 8 ? 8 : 4, scope: a.scope === 'all' ? 'all' : 'unmuted' });
      if (res.exported) hooks.onToast(`🤖 AI Exported ${res.filename}`);
      return { applied: Boolean(res.exported), exported: res.exported, filename: res.filename, trackCount: res.trackCount, noteCount: res.noteCount };
    }

    if (tool === 'snapshot_to_daw') {
      return DawEditor.snapshotToDaw({ stems: a.stems, bars: a.bars, openTab: a.openTab !== false });
    }

    if (tool === 'push_daw_to_live') {
      const res = DawEditor.pushDraftToLive({ stems: a.stems, lock: a.lock !== false, forceAll: a.forceAll !== false });
      broadcastGuestSync(true);
      return res;
    }

    throw new Error('Unknown tool: ' + tool);
  }

  function clearTimers() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
    if (guestSyncTimer) { clearTimeout(guestSyncTimer); guestSyncTimer = null; }
  }

  function disconnect() {
    clearTimers();
    lastPongAt = 0;
    lastPingTickAt = 0;
    guestCount = 0;
    if (ws) {
      try { ws.onclose = null; ws.onerror = null; ws.onmessage = null; ws.close(); } catch (e) {}
      ws = null;
    }
    setStatus('disconnected', '');
  }

  function forceReconnect() {
    if (!cfg.mcpEnabled && !guestMode) return;
    try { if (ws) { ws.onclose = null; ws.onerror = null; ws.onmessage = null; ws.close(); } } catch (e) {}
    ws = null;
    connect();
  }

  function socketStale() {
    return !lastPongAt || (Date.now() - lastPongAt > 60000);
  }

  function joinGuestRoom(rawCode) {
    const hostRoom = toHostRoomCode(rawCode);
    if (!hostRoom) throw new Error('Enter a valid Guest Watch code (e.g. WATCH-XXXX).');
    guestMode = true;
    watchingCode = toGuestCode(hostRoom);
    connect();
    hooks.onStatusChange(getStatus());
    return { guestMode: true, watchingCode, hostRoom };
  }

  function leaveGuestRoom() {
    if (!guestMode) return;
    guestMode = false;
    watchingCode = '';
    disconnect();
    if (cfg.mcpEnabled && getRelayUrl()) connect();
    hooks.onStatusChange(getStatus());
  }

  function connect() {
    disconnect();
    const base = getRelayUrl();
    if (!base) {
      setStatus('error', 'Relay URL not configured.');
      return;
    }
    const targetRoom = guestMode ? toHostRoomCode(watchingCode) : cfg.roomCode;
    const roleParam = guestMode ? '?role=guest' : '?role=host';
    const wsUrl = base.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:') + '/ws/' + encodeURIComponent(targetRoom) + roleParam;
    setStatus('connecting', '');
    try {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => {
        lastPongAt = Date.now();
        lastPingTickAt = Date.now();
        setStatus('connected', '');
        if (!guestMode) broadcastGuestSync(true);
        pingTimer = setInterval(() => {
          const now = Date.now();
          if ((lastPingTickAt && now - lastPingTickAt > 45000) || socketStale()) {
            lastPingTickAt = now;
            forceReconnect();
            return;
          }
          lastPingTickAt = now;
          if (ws && ws.readyState === WebSocket.OPEN) {
            try { ws.send(JSON.stringify({ type: 'ping' })); } catch (e) {}
          }
        }, 25000);
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'pong') { lastPongAt = Date.now(); return; }
          if (msg.type === 'guest_count' && !guestMode) {
            guestCount = Math.max(0, Number(msg.count) || 0);
            hooks.onStatusChange(getStatus());
            if (guestCount > 0) broadcastGuestSync(true);
            return;
          }
          if (msg.type === 'state_sync' && guestMode) {
            hooks.onGuestSync(msg);
            return;
          }
          if (msg.type === 'tool_call' && msg.id && !guestMode) {
            try {
              const data = executeTool(msg.tool, msg.args);
              ws.send(JSON.stringify({ type: 'tool_result', id: msg.id, data }));
            } catch (err) {
              ws.send(JSON.stringify({ type: 'tool_result', id: msg.id, error: (err && err.message) || 'Tool failed' }));
            }
          }
        } catch (e) {}
      };
      ws.onerror = () => {
        setStatus('error', 'Relay connection error');
      };
      ws.onclose = () => {
        clearTimers();
        ws = null;
        if (cfg.mcpEnabled || guestMode) {
          setStatus('connecting', 'Reconnecting...');
          reconnectTimer = setTimeout(connect, 3000);
        } else {
          setStatus('disconnected', '');
        }
      };
    } catch (err) {
      setStatus('error', (err && err.message) || 'WebSocket failed');
    }
  }

  async function checkHealth(overrideUrl) {
    const base = normalizeUrl(overrideUrl || getRelayUrl());
    if (!base) return { ok: false, error: 'No relay URL configured' };
    const t0 = performance.now();
    try {
      const res = await fetch(base + '/health', { method: 'GET' });
      if (!res.ok) return { ok: false, error: 'HTTP ' + res.status };
      const data = await res.json();
      return { ok: Boolean(data.ok), latencyMs: Math.max(1, Math.round(performance.now() - t0)), ...data };
    } catch (err) {
      return { ok: false, error: (err && err.message) || 'Unreachable' };
    }
  }

  function init() {
    // Expose clean browser-agent API for Claude-in-Chrome / Gemini / Antigravity
    const api = {
      version: '2.9.1',
      listVoices: () => executeTool('list_voices'),
      getState: () => executeTool('get_session_state'),
      applyVibe: (vibe, opts) => executeTool('apply_vibe', Object.assign({ vibe }, opts || {})),
      loadPreset: (preset, opts) => executeTool('load_preset', Object.assign({ preset }, opts || {})),
      setStem: (stem, opts) => executeTool('set_stem', Object.assign({ stem }, opts)),
      fadeStem: (stem, targetVol, bars, opts) => executeTool('fade_stem', Object.assign({ stem, targetVol, bars }, opts || {})),
      setFx: (fx, sectionFX) => executeTool('set_fx', sectionFX ? { fx, sectionFX } : { fx }),
      setVisuals: (opts) => executeTool('set_visuals', opts),
      transport: (action, section) => executeTool('transport_control', { action, section }),
      exportMidi: (opts) => executeTool('export_midi', opts),
      snapshotToDaw: (opts) => executeTool('snapshot_to_daw', opts || {}),
      pushDawToLive: (opts) => executeTool('push_daw_to_live', opts || {}),
      joinGuestRoom,
      leaveGuestRoom,
      getRelayStatus: () => getStatus()
    };
    window.VibeStudio = api;
    window.AetherStudio = api;

    window.addEventListener('online', () => { if ((cfg.mcpEnabled || guestMode) && socketStale()) forceReconnect(); });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && (cfg.mcpEnabled || guestMode) && socketStale()) forceReconnect();
    });

    // Check URL ?watch=WATCH-XXXX for instant Guest View-Only join
    try {
      const params = new URLSearchParams(window.location.search || '');
      const watchCode = params.get('watch');
      if (watchCode && watchCode.trim()) {
        joinGuestRoom(watchCode.trim());
        return;
      }
    } catch (e) {}

    if (cfg.mcpEnabled && getRelayUrl()) {
      connect();
    }
  }

  return {
    setHooks, init, getConfig, saveConfig, getRelayUrl, getMcpEndpointUrl,
    getGuestCode, getGuestWatchUrl, joinGuestRoom, leaveGuestRoom, isGuestMode: () => guestMode,
    broadcastGuestSync, getStatus, regenerateRoomCode, connect, disconnect, checkHealth, executeTool
  };
})();
