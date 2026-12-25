import { clamp, PRESETS, PROGRESSION_LIST, getActiveChords, chordSymbol, generateChaosVibe, state, Arrangement } from './state.js?v=2.10.0';
import { AudioEngine } from './audio-engine.js?v=2.10.0';
import { VisualEngine } from './visuals.js?v=2.10.0';
import { exportMidiFile } from './midi-export.js?v=2.10.0';
import { DawEditor } from './daw-editor.js?v=2.10.0';

// =========================================================================
// CLOUDFLARE RELAY + LIVE REMOTE MCP BRIDGE + BROWSER-AGENT API (v2.7.0)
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
    onStatusChange: () => {}
  };

  let cfg = {
    relayUrl: DEFAULT_RELAY_URL,
    roomCode: generateRoomCode(),
    mcpEnabled: false
  };

  let ws = null;
  let reconnectTimer = null;
  let pingTimer = null;
  let lastPongAt = 0;    // last time the relay answered a ping — the socket is only 'connected' while this stays fresh
  let lastPingTickAt = 0; // last ping-interval tick — a big gap means the tab slept/froze
  let status = 'disconnected'; // disconnected | connecting | connected | error
  let lastError = '';
  let lastToolCall = null;
  const activityLog = []; // newest-first ring buffer of AI tool calls, shown in the Connect panel

  function summarizeToolCall(tool, a) {
    try {
      if (tool === 'apply_vibe') { const v = a.vibe || a; return 'apply_vibe → ' + (v.vibeName || 'patch'); }
      if (tool === 'load_preset') return 'load_preset → ' + (a.preset || '?');
      if (tool === 'set_stem') return 'set_stem ' + (a.stem || '?') + (a.voice ? ' → ' + a.voice : '') + (a.mute === true ? ' (muted)' : '');
      if (tool === 'set_fx') return 'set_fx ' + Object.keys(a.fx || a).join(', ');
      if (tool === 'set_visuals') return 'set_visuals' + (a.visual && a.visual.customShader ? ' (custom shader)' : '') + (a.palette ? ' (palette)' : '');
      if (tool === 'transport_control') return 'transport ' + (a.action || '?') + (a.section ? ' ' + a.section : '');
      if (tool === 'export_midi') return 'export_midi ' + (a.bars || 8) + ' bars';
      if (tool === 'snapshot_to_daw') return 'snapshot_to_daw' + (Array.isArray(a.stems) ? ' (' + a.stems.join(',') + ')' : ' (all stems)');
      if (tool === 'push_daw_to_live') return 'push_daw_to_live' + (Array.isArray(a.stems) ? ' (' + a.stems.join(',') + ')' : '');
      return tool;
    } catch (e) { return tool; }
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
      relayUrl: getRelayUrl(),
      mcpUrl: getMcpEndpointUrl(),
      mcpEnabled: cfg.mcpEnabled,
      lastToolCall,
      lastPongAt,
      socketAlive: status === 'connected' && !socketStale(),
      activity: activityLog
    };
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

  // Unified structured command executor (shared by Remote MCP Bridge & window.AetherStudio)
  function executeTool(tool, args) {
    const a = args || {};
    lastToolCall = { tool, at: Date.now() };
    // Log changes, not reads — get_session_state polls would bury the feed.
    if (tool !== 'get_session_state') {
      activityLog.unshift({ text: summarizeToolCall(tool, a), at: Date.now() });
      if (activityLog.length > 14) activityLog.length = 14;
    }
    hooks.onStatusChange(getStatus());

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
        lockedStems,
        dawDraft: DawEditor.getDraftSummary(),
        diagnostics: AudioEngine.getDiagnostics(),
        presets: PRESETS.map(p => ({ id: p.id, vibeName: p.vibeName, bpm: p.bpm })),
        catalog: {
          scales: ['minor', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'harmonic_minor', 'melodic_minor', 'pentatonic', 'major'],
          progressions: PROGRESSION_LIST.map(p => p.id),
          voices: {
            drums: ['lofi', 'techno909', 'festivalEDM', 'berlinRumble', 'melodicHouse', 'trapFuture', 'phonk', 'dnbBreak', 'industrial', 'ukGarage', 'metalKit', 'breakcore', 'boomBap', 'brushKit', 'dembowKit'],
            bass: ['sub808', 'reese', 'offbeatEDM', 'rollingTrance', 'acid303', 'neuroGrowl', 'synthwavePluck', 'clippedPhonk808', 'djentBass', 'slapBass', 'slide808', 'pureSub', 'wobbleBass', 'uprightBass'],
            chords: ['rhodes', 'supersaw', 'tranceGate', 'futureSwell', 'darkDrone', 'dubStab', 'houseOrgan', 'tapeBrass', 'grandPiano', 'trancePiano', 'nylonPluck', 'stringSection', 'strumGuitar'],
            lead: ['flute', 'talkboxLead', 'acidLead', 'retroSquare', 'karplusPluck', 'chiptune', 'synthGuitar', 'supersawLead', 'saxLead', 'theremin', 'nylonLead', 'grandPiano', 'vocalLead'],
            arp: ['trance16th', 'synthwaveArp', 'acidSeq', 'glassArp', 'cyberPulse', 'harpGliss'],
            bells: ['kalimba', 'cyberChime', 'tubularBell', 'glassMarimba', 'musicBox', 'vibraphone'],
            choir: ['edmVocalChops', 'vocalStabs', 'vocalChops', 'whisperPad', 'darkOoh', 'vocoderDrone', 'gregorian', 'formantChoir'],
            perc: ['shakerRim', 'phonkCowbell', 'glitchClicks', 'tribalConga', 'riserHits', 'taiko', 'orchestraHit', 'scratchHit'],
            atmo: ['rain', 'subRumble', 'cyberCity', 'underwaterSonar', 'arcticWind', 'spaceshipHum', 'forestFloor']
          },
          fxKeys: ['filter', 'resonance', 'reverb', 'delay', 'chorus', 'phaser', 'sidechain', 'overdrive', 'autoPan', 'bitcrush', 'vinyl', 'rain'],
          visualWarps: VisualEngine.WARPS,
          visualGenerators: VisualEngine.GENS,
          visualWorlds: VisualEngine.WORLDS.map(w => w.id),
          visualScenes: VisualEngine.SCENES.map(s => s.id)
        }
      };
    }

    if (tool === 'apply_vibe') {
      const vibe = a.vibe || a;
      if (!vibe || typeof vibe !== 'object') throw new Error('vibe object is required');
      if (AudioEngine.isPlaying()) {
        AudioEngine.requestSwap(() => { hooks.onApplyVibe(vibe); });
      } else {
        hooks.onApplyVibe(vibe);
        AudioEngine.syncParams();
      }
      hooks.onToast(`🤖 AI loaded: ${state.vibeName}`);
      return { applied: true, vibeName: state.vibeName, bpm: state.bpm, isPlaying: AudioEngine.isPlaying() };
    }

    if (tool === 'load_preset') {
      const q = String(a.preset || '').toLowerCase().trim();
      const found = PRESETS.find(p => p.id.toLowerCase() === q || p.vibeName.toLowerCase() === q || p.vibeName.toLowerCase().includes(q));
      if (!found) throw new Error('Preset not found: ' + a.preset);
      const copy = JSON.parse(JSON.stringify(found));
      if (AudioEngine.isPlaying()) {
        AudioEngine.requestSwap(() => { hooks.onApplyVibe(copy); });
      } else {
        hooks.onApplyVibe(copy);
        AudioEngine.syncParams();
      }
      hooks.onToast(`🤖 AI preset: ${found.vibeName}`);
      return { loaded: found.id, vibeName: found.vibeName, bpm: found.bpm };
    }

    if (tool === 'set_stem') {
      const stem = a.stem;
      if (!stem || !state[stem]) throw new Error('Invalid stem: ' + stem);
      if (typeof a.voice === 'string') state[stem].voice = a.voice;
      if (a.vol !== undefined) state[stem].vol = clamp(a.vol, 0, 1, state[stem].vol);
      if (typeof a.mute === 'boolean') state[stem].mute = a.mute;
      if (a.density !== undefined) state[stem].density = clamp(a.density, 0, 1, state[stem].density || 0.5);
      const mapKey = stem === 'drums' ? 'kickMap' : (stem === 'arp' ? 'rateMap' : null);
      if (mapKey && Object.prototype.hasOwnProperty.call(a, mapKey)) {
        const rateMapArg = a[mapKey];
        if (rateMapArg === null) {
          delete state[stem][mapKey];
        } else if (rateMapArg && typeof rateMapArg === 'object') {
          const okRate = r => [2, 4, 8, 16, 32, 64].includes(r);
          const clean = {};
          ['GROOVE', 'BUILD', 'DROP', 'BREAKDOWN'].forEach(sec => {
            const v = rateMapArg[sec];
            if (okRate(v)) clean[sec] = v;
            else if (Array.isArray(v) && v.length && v.every(okRate)) clean[sec] = v.slice(0, 8);
          });
          if (Object.keys(clean).length) state[stem][mapKey] = clean;
          else delete state[stem][mapKey];
        }
      }
      if (typeof a.solo === 'boolean') state.soloStem = a.solo ? stem : (state.soloStem === stem ? null : state.soloStem);
      AudioEngine.syncParams();
      hooks.onSyncUI();
      return { stem, config: state[stem], soloStem: state.soloStem };
    }

    if (tool === 'set_fx') {
      const fx = a.fx || a;
      if (!fx || typeof fx !== 'object') throw new Error('fx object is required');
      Object.keys(fx).forEach(k => {
        if (k in state.fx) state.fx[k] = clamp(fx[k], k === 'filter' ? 0.08 : 0, k === 'delay' ? 0.85 : 1, state.fx[k]);
      });
      AudioEngine.syncParams();
      hooks.onSyncUI();
      return { fx: state.fx };
    }

    if (tool === 'set_visuals') {
      if (a.visual && typeof a.visual === 'object') {
        state.visual = Object.assign({}, state.visual, a.visual);
      }
      if (a.palette && typeof a.palette === 'object' && !state.paletteLocked) {
        state.palette = Object.assign({}, state.palette, a.palette);
      }
      VisualEngine.resize();
      hooks.onSyncUI();
      return { visual: state.visual, palette: state.palette };
    }

    if (tool === 'transport_control') {
      const action = a.action;
      if (action === 'play') { AudioEngine.start(); hooks.onUpdatePlayBtn(AudioEngine.isPlaying()); }
      else if (action === 'pause') { AudioEngine.stop(); hooks.onUpdatePlayBtn(false); }
      else if (action === 'toggle') { hooks.onUpdatePlayBtn(AudioEngine.togglePlay()); }
      else if (action === 'section') {
        const sec = String(a.section || 'GROOVE').toUpperCase();
        Arrangement.forceSection(sec);
        AudioEngine.syncParams();
        hooks.onUpdateArrangement();
        hooks.onToast('🤖 AI Section: ' + sec);
      } else if (action === 'mutate') {
        VisualEngine.mutateProcedural(false);
        hooks.onToast('🤖 AI Mutated pattern');
      } else if (action === 'chaos') {
        const chaos = generateChaosVibe();
        if (AudioEngine.isPlaying()) AudioEngine.requestSwap(() => { hooks.onApplyVibe(chaos); });
        else { hooks.onApplyVibe(chaos); AudioEngine.syncParams(); }
        hooks.onToast('🤖 AI Chaos: ' + chaos.vibeName);
      } else {
        throw new Error('Unknown transport action: ' + action);
      }
      return { action, isPlaying: AudioEngine.isPlaying(), arrangement: Arrangement.getCurrent() };
    }

    if (tool === 'export_midi') {
      const res = exportMidiFile({ bars: a.bars === 8 ? 8 : 4, scope: a.scope === 'all' ? 'all' : 'unmuted' });
      if (res.exported) hooks.onToast(`🤖 AI Exported ${res.filename}`);
      return { exported: res.exported, filename: res.filename, trackCount: res.trackCount, noteCount: res.noteCount };
    }

    if (tool === 'snapshot_to_daw') {
      return DawEditor.snapshotToDaw({ stems: a.stems, bars: a.bars, openTab: a.openTab !== false });
    }

    if (tool === 'push_daw_to_live') {
      return DawEditor.pushDraftToLive({ stems: a.stems, lock: a.lock !== false, forceAll: a.forceAll !== false });
    }

    throw new Error('Unknown tool: ' + tool);
  }

  function clearTimers() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
  }

  function disconnect() {
    clearTimers();
    lastPongAt = 0;
    lastPingTickAt = 0;
    if (ws) {
      try { ws.onclose = null; ws.onerror = null; ws.onmessage = null; ws.close(); } catch (e) {}
      ws = null;
    }
    setStatus('disconnected', '');
  }

  function forceReconnect() {
    if (!cfg.mcpEnabled) return;
    try { if (ws) { ws.onclose = null; ws.onerror = null; ws.onmessage = null; ws.close(); } } catch (e) {}
    ws = null;
    connect();
  }

  function socketStale() {
    return !lastPongAt || (Date.now() - lastPongAt > 60000);
  }

  function connect() {
    disconnect();
    const base = getRelayUrl();
    if (!base) {
      setStatus('error', 'Relay URL not configured.');
      return;
    }
    const wsUrl = base.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:') + '/ws/' + encodeURIComponent(cfg.roomCode);
    setStatus('connecting', '');
    try {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => {
        lastPongAt = Date.now();
        lastPingTickAt = Date.now();
        setStatus('connected', '');
        pingTimer = setInterval(() => {
          const now = Date.now();
          // Tab slept/froze (timer drift) or the relay stopped answering pongs:
          // the socket is a zombie — it still reads OPEN but nothing gets through.
          // Force a fresh connection instead of trusting readyState.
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
          if (msg.type === 'tool_call' && msg.id) {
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
        if (cfg.mcpEnabled) {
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
      version: '2.7.0',
      getState: () => executeTool('get_session_state'),
      applyVibe: (vibe) => executeTool('apply_vibe', { vibe }),
      loadPreset: (preset) => executeTool('load_preset', { preset }),
      setStem: (stem, opts) => executeTool('set_stem', Object.assign({ stem }, opts)),
      setFx: (fx) => executeTool('set_fx', { fx }),
      setVisuals: (opts) => executeTool('set_visuals', opts),
      transport: (action, section) => executeTool('transport_control', { action, section }),
      exportMidi: (opts) => executeTool('export_midi', opts),
      snapshotToDaw: (opts) => executeTool('snapshot_to_daw', opts || {}),
      pushDawToLive: (opts) => executeTool('push_daw_to_live', opts || {}),
      getRelayStatus: () => getStatus()
    };
    window.VibeStudio = api;
    window.AetherStudio = api;

    // Wake recovery: a slept/frozen tab or a dropped network leaves a zombie
    // socket behind. When the machine wakes or the network returns, reconnect
    // if the relay has gone quiet — don't wait for the next ping tick.
    window.addEventListener('online', () => { if (cfg.mcpEnabled && socketStale()) forceReconnect(); });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && cfg.mcpEnabled && socketStale()) forceReconnect();
    });

    if (cfg.mcpEnabled && getRelayUrl()) {
      connect();
    }
  }

  return {
    setHooks, init, getConfig, saveConfig, getRelayUrl, getMcpEndpointUrl,
    getStatus, regenerateRoomCode, connect, disconnect, checkHealth, executeTool
  };
})();
