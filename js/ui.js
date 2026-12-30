import {
  clamp, pick, KEY_NAMES, SCALES, PROGRESSION_LIST, NAMED_PROGRESSIONS,
  getActiveChords, chordSymbol, PALETTE_PRESETS, PRESETS,
  generateCombinatorialPrompt, generateChaosVibe, state,
  encodeVibeHash, decodeVibeHash, Arrangement, SavedTracks
} from './state.js?v=2.15.0';
import { AI_PROVIDERS, AIConductor } from './ai-providers.js?v=2.15.0';
import { AudioEngine } from './audio-engine.js?v=2.15.0';
import { VisualEngine } from './visuals.js?v=2.15.0';
import { MidiVisualizer } from './midi-viz.js?v=2.15.0';
import { exportMidiFile } from './midi-export.js?v=2.15.0';
import { AetherRelay } from './relay.js?v=2.15.0';
import { DawEditor } from './daw-editor.js?v=2.15.0';

// =========================================================================
// 8. HOVER TOOLTIP CONTROLLER (300ms delay, fine-pointer only)
// =========================================================================
export const Tooltips = (() => {
  let el = null;
  let timer = null, activeTarget = null;
  const isFine = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  function hide() { clearTimeout(timer); activeTarget = null; if (el) el.classList.remove('visible'); }
  function position(target) {
    if (!el || !target) return;
    const r = target.getBoundingClientRect();
    el.style.left = '0px'; el.style.top = '0px';
    const tr = el.getBoundingClientRect();
    let left = Math.max(8, Math.min(window.innerWidth - tr.width - 8, r.left + r.width / 2 - tr.width / 2));
    let top = r.top - tr.height - 8;
    if (top < 8) top = r.bottom + 8;
    el.style.left = left + 'px'; el.style.top = top + 'px';
  }

  function init() {
    el = document.getElementById('aetherTooltip');
    if (!isFine || !el) return;
    document.addEventListener('mouseover', (e) => {
      const t = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
      if (!t || t === activeTarget) return;
      hide(); activeTarget = t;
      const text = t.getAttribute('data-tip');
      if (!text) return;
      timer = setTimeout(() => { el.textContent = text; position(t); el.classList.add('visible'); }, 300);
    });
    document.addEventListener('mouseout', (e) => {
      if (activeTarget && (!e.relatedTarget || !activeTarget.contains(e.relatedTarget))) hide();
    });
    document.addEventListener('mousedown', hide);
  }
  return { init, hide };
})();

// =========================================================================
// 9. UI CONTROLLER & #VIBE= SHARING
// =========================================================================
export const UI = (() => {
  const STEMS_META = [
    ['drums', 'Drums', ['lofi', 'techno909', 'festivalEDM', 'berlinRumble', 'melodicHouse', 'trapFuture', 'phonk', 'dnbBreak', 'industrial', 'ukGarage', 'metalKit', 'breakcore', 'boomBap', 'brushKit', 'dembowKit', 'oneDrop', 'cumbiaKit']],
    ['bass', 'Bass', ['sub808', 'reese', 'offbeatEDM', 'rollingTrance', 'acid303', 'neuroGrowl', 'synthwavePluck', 'clippedPhonk808', 'djentBass', 'slapBass', 'slide808', 'pureSub', 'wobbleBass', 'uprightBass', 'fmBass', 'dubSub', 'tubaOompah', 'chainsawBass']],
    ['chords', 'Chords', ['rhodes', 'supersaw', 'tranceGate', 'futureSwell', 'darkDrone', 'dubStab', 'houseOrgan', 'tapeBrass', 'grandPiano', 'trancePiano', 'nylonPluck', 'stringSection', 'strumGuitar', 'reggaeSkank', 'argentChug']],
    ['lead', 'Lead', ['flute', 'talkboxLead', 'acidLead', 'retroSquare', 'karplusPluck', 'chiptune', 'synthGuitar', 'supersawLead', 'saxLead', 'theremin', 'nylonLead', 'grandPiano', 'vocalLead', 'melodica', 'accordion', 'hellScream']],
    ['arp', 'Arp / Seq', ['trance16th', 'synthwaveArp', 'acidSeq', 'glassArp', 'cyberPulse', 'harpGliss', 'chipArp', 'kotoArp', 'lofiKeysArp', 'dubPingArp']],
    ['bells', 'Bells', ['kalimba', 'cyberChime', 'tubularBell', 'glassMarimba', 'musicBox', 'vibraphone', 'handpan', 'chipBell', 'celesta', 'windChime']],
    ['choir', 'Vocals / Choir', ['edmVocalChops', 'vocalStabs', 'vocalChops', 'whisperPad', 'darkOoh', 'vocoderDrone', 'gregorian', 'formantChoir', 'angelicAhh', 'vocoderChords']],
    ['perc', 'Perc / FX', ['shakerRim', 'bongoSync', 'woodblock', 'fingerSnap', 'tambourine', 'tablaTap', 'tapeClick', 'glitchClicks', 'tribalConga', 'riserHits', 'taiko', 'orchestraHit', 'scratchHit', 'laserZap', 'metalPipe', 'phonkCowbell', 'dubSiren', 'anvilSlam']],
    ['atmo', 'Atmo', ['rain', 'subRumble', 'cyberCity', 'underwaterSonar', 'arcticWind', 'spaceshipHum', 'forestFloor', 'fireplace', 'oceanSurf', 'hellForge']]
  ];

  const FX_META = [
    ['filter', 'Filter Cutoff', 0.08, 1, 'Master Low-Pass Filter: Roll down for warm, submerged muffled tones or open to 100% for crisp brightness.'],
    ['resonance', 'Resonance', 0, 1, 'Filter Resonance: Boosts frequencies right at the cutoff point for squelchy acid and techno sweeps.'],
    ['reverb', 'Reverb', 0, 1, 'Stereo Reverb: Adds lush hall/space ambience around synths and vocals.'],
    ['delay', 'Stereo Delay', 0, 0.85, 'Tempo-Synced Ping-Pong Delay: Creates rhythmic bouncing echoes locked to your BPM.'],
    ['chorus', 'Chorus', 0, 1, 'Stereo Chorus: Thickens and widens chords, leads, and pads with subtle detuned shimmer.'],
    ['phaser', 'Phaser', 0, 1, '4-Stage Phaser: Adds swirling psychedelic dub/space motion across the mix.'],
    ['sidechain', 'Sidechain', 0, 1, 'Kick Sidechain Ducking: Ducks synths & bass every time the kick hits for that signature EDM/house pump.'],
    ['overdrive', 'Overdrive', 0, 1, 'Analog Drive Saturation: Adds warm grit, punch, and harmonic crunch to drums and bass.'],
    ['autoPan', 'Auto-Pan', 0, 1, 'Stereo Auto-Pan: Gently sweeps leads, arps, bells, and vocal chops left-to-right in headphones.'],
    ['bitcrush', 'Bitcrusher', 0, 1, 'Lo-Fi Bitcrusher: Adds retro 8-bit / crunchy digital distortion texture.'],
    ['vinyl', 'Vinyl Crackle', 0, 1, 'Dusty Vinyl Texture: Adds subtle vintage crackle (strictly off at 0% for zero hiss).'],
    ['rain', 'Rain Bed', 0, 1, 'Ambient Rain Layer: Soft rainfall texture for lo-fi chill vibes (strictly off at 0% for zero hiss).']
  ];

  let toastTimer = null;
  let exportBars = 4;
  let exportScope = 'unmuted';
  let pendingImagePayload = null; // { mimeType, data, name, previewUrl } for Image -> Vibe
  let guestAudioUnlocked = false;
  let recTimerInterval = null;

  function formatRecTime(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function updateRecordButtonUI(recState) {
    const st = recState || AudioEngine.getRecordingState();
    const btn = document.getElementById('recAudioBtn');
    const dot = document.getElementById('recAudioDot');
    const lbl = document.getElementById('recAudioLabel');
    if (!btn) return;
    if (st.recording) {
      btn.className = 'glass rounded-xl px-2.5 py-2 text-[11px] font-mono text-rose-100 bg-rose-600/40 border border-rose-400/60 hover:bg-rose-600/55 active:scale-95 transition flex items-center gap-1.5';
      if (dot) dot.className = 'w-2 h-2 rounded-full bg-rose-400 animate-ping';
      if (lbl) { lbl.className = 'inline'; lbl.textContent = formatRecTime(st.elapsedMs); }
    } else {
      btn.className = 'glass rounded-xl px-2.5 py-2 text-[11px] font-mono text-rose-300 hover:bg-white/10 active:scale-95 transition flex items-center gap-1.5';
      if (dot) dot.className = 'w-2 h-2 rounded-full bg-rose-500';
      if (lbl) { lbl.className = 'hidden sm:inline'; lbl.textContent = 'Rec'; }
    }
  }

  function handleRecordChange(recState, result) {
    if (recTimerInterval) { clearInterval(recTimerInterval); recTimerInterval = null; }
    if (recState && recState.recording) {
      updateRecordButtonUI(recState);
      recTimerInterval = setInterval(() => updateRecordButtonUI(AudioEngine.getRecordingState()), 350);
    } else {
      updateRecordButtonUI({ recording: false, elapsedMs: 0 });
    }
    if (result && result.recorded && result.url) {
      const a = document.createElement('a');
      a.href = result.url;
      a.download = result.filename || 'VibeStudio_Capture.webm';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => { try { URL.revokeObjectURL(result.url); } catch (e) {} }, 4000);
      const sec = (result.durationMs / 1000).toFixed(1);
      toast(`🎙 Saved ${result.filename} (${sec}s)`);
    }
  }

  async function toggleAudioRecording() {
    try {
      const cur = AudioEngine.getRecordingState();
      if (cur.recording) {
        await AudioEngine.stopRecording();
      } else {
        AudioEngine.startRecording();
        updatePlayBtn(AudioEngine.isPlaying());
        toast('🔴 Recording live audio...');
      }
    } catch (err) {
      window.__showAetherError('Audio Recorder: ' + err.message, 5000);
    }
  }

  function syncExportControlsUI() {
    const is8 = exportBars === 8;
    const isAll = exportScope === 'all';
    const b4 = document.getElementById('export4BarBtn');
    const b8 = document.getElementById('export8BarBtn');
    const sc = document.getElementById('exportScopeBtn');
    const hb = document.getElementById('hudExportBarsBtn');
    const hs = document.getElementById('hudExportScopeBtn');
    if (b4) b4.className = 'px-2 py-1 rounded-lg ' + (!is8 ? 'bg-emerald-500/80 text-white font-semibold' : 'text-slate-300 hover:text-white');
    if (b8) b8.className = 'px-2 py-1 rounded-lg ' + (is8 ? 'bg-emerald-500/80 text-white font-semibold' : 'text-slate-300 hover:text-white');
    if (sc) sc.textContent = isAll ? 'All Stems' : 'Unmuted Only';
    if (hb) hb.textContent = is8 ? '8B' : '4B';
    if (hs) hs.textContent = isAll ? 'All' : 'Unmuted';
  }

  function triggerMidiExport() {
    try {
      const res = exportMidiFile({ bars: exportBars, scope: exportScope });
      if (!res.exported) {
        toast('No unmuted stems to export — switch to All Stems');
        return res;
      }
      toast(`Exported ${res.filename} (${res.trackCount - 1} tracks)`);
      return res;
    } catch (err) {
      window.__showAetherError('MIDI Export: ' + err.message, 5000);
      return null;
    }
  }

  function toast(msg) {
    const el = document.getElementById('toastEl');
    if (!el) return;
    el.textContent = msg; el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
  }

  function copyText(text, okMsg) {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast(okMsg); } catch (e) { toast('Copy failed'); }
    document.body.removeChild(ta);
  }

  // Vibe Undo / Redo history (v2.9.0)
  const vibeUndoStack = [];
  const vibeRedoStack = [];
  const MAX_VIBE_HISTORY = 25;

  function captureVibeSnapshot() {
    return {
      label: state.vibeName || 'Untitled',
      bpm: Math.round(state.bpm || 100),
      at: Date.now(),
      snapshot: JSON.parse(JSON.stringify(state))
    };
  }

  function syncHistoryUI() {
    const uBtn = document.getElementById('undoVibeBtn');
    const rBtn = document.getElementById('redoVibeBtn');
    const sel = document.getElementById('vibeHistorySelect');
    if (uBtn) uBtn.disabled = vibeUndoStack.length === 0;
    if (rBtn) rBtn.disabled = vibeRedoStack.length === 0;
    if (sel) {
      sel.classList.toggle('hidden', vibeUndoStack.length === 0);
      sel.innerHTML = `<option value="">History (${vibeUndoStack.length})</option>` +
        vibeUndoStack.slice().reverse().map((h, revIdx) => {
          const idx = vibeUndoStack.length - 1 - revIdx;
          const t = new Date(h.at).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit' });
          return `<option value="${idx}">${h.label} (${h.bpm}) ${t}</option>`;
        }).join('');
    }
  }

  function pushVibeHistory() {
    vibeUndoStack.push(captureVibeSnapshot());
    if (vibeUndoStack.length > MAX_VIBE_HISTORY) vibeUndoStack.shift();
    vibeRedoStack.length = 0;
    syncHistoryUI();
  }

  function undoVibe() {
    if (!vibeUndoStack.length) return false;
    vibeRedoStack.push(captureVibeSnapshot());
    const prev = vibeUndoStack.pop();
    applyVibeObject(prev.snapshot, { skipHistory: true });
    AudioEngine.syncParams();
    syncHistoryUI();
    toast(`↶ Undo: ${prev.label}`);
    return true;
  }

  function redoVibe() {
    if (!vibeRedoStack.length) return false;
    vibeUndoStack.push(captureVibeSnapshot());
    const next = vibeRedoStack.pop();
    applyVibeObject(next.snapshot, { skipHistory: true });
    AudioEngine.syncParams();
    syncHistoryUI();
    toast(`↷ Redo: ${next.label}`);
    return true;
  }

  function applyVibeObject(obj, opts) {
    if (!obj || typeof obj !== 'object') return;
    const isModify = Boolean(opts && opts.isModify);
    if (!opts || !opts.skipHistory) pushVibeHistory();
    const keepPal = state.paletteLocked ? Object.assign({}, state.palette) : null;
    if (obj.vibeName) state.vibeName = obj.vibeName;
    if (obj.conductorNote) state.conductorNote = obj.conductorNote;
    if (obj.bpm) state.bpm = clamp(obj.bpm, 40, 300, state.bpm);
    if (obj.keyRoot !== undefined) state.keyRoot = clamp(obj.keyRoot, 0, 11, 0);
    if (obj.scale && SCALES[obj.scale]) state.scale = obj.scale;
    if (obj.progression !== undefined) {
      if (Array.isArray(obj.progression) && obj.progression.length >= 2) {
        state.progression = obj.progression.slice(0, 8).map(d => Math.abs(Math.floor(Number(d) || 0)) % 7);
      } else if (typeof obj.progression === 'string' && NAMED_PROGRESSIONS[obj.progression]) {
        state.progression = obj.progression;
      } else {
        state.progression = 'auto';
      }
    } else if (obj.vibeName && !isModify) {
      state.progression = 'auto';
    }
    if (typeof obj.longEvolution === 'boolean') state.longEvolution = obj.longEvolution;
    if (typeof obj.autoArrange === 'boolean') state.autoArrange = obj.autoArrange;
    if (typeof obj.barQuantize === 'boolean') state.barQuantize = obj.barQuantize;
    if (obj.swing !== undefined) state.swing = clamp(obj.swing, 0, 0.35, 0);
    if (obj.sectionFX && typeof obj.sectionFX === 'object') {
      state.sectionFX = Object.assign({}, state.sectionFX || { enabled: true, filterSweep: 0.75, densityScale: 0.65, fxThrow: 0.65 }, obj.sectionFX);
    }
    if (obj.vibeName && !isModify) AudioEngine.cancelStemFade();
    ['drums', 'bass', 'chords', 'lead', 'arp', 'bells', 'choir', 'perc', 'atmo'].forEach(k => {
      if (obj[k]) {
        state[k] = Object.assign({}, state[k], obj[k]);
        if (k === 'drums' && ((!isModify && !Object.prototype.hasOwnProperty.call(obj[k], 'kickMap')) || obj[k].kickMap === null)) delete state.drums.kickMap;
        if (k === 'drums' && ((!isModify && !Object.prototype.hasOwnProperty.call(obj[k], 'snareMap')) || obj[k].snareMap === null)) delete state.drums.snareMap;
        if (k === 'drums' && ((!isModify && !Object.prototype.hasOwnProperty.call(obj[k], 'hatMap')) || obj[k].hatMap === null)) delete state.drums.hatMap;
        if (k === 'arp' && ((!isModify && !Object.prototype.hasOwnProperty.call(obj[k], 'rateMap')) || obj[k].rateMap === null)) delete state.arp.rateMap;
        if ((k === 'perc' || k === 'arp') && ((!isModify && !Object.prototype.hasOwnProperty.call(obj[k], 'euclidean') && obj.vibeName) || obj[k].euclidean === null)) delete state[k].euclidean;
        if (((!isModify && !Object.prototype.hasOwnProperty.call(obj[k], 'breathe') && obj.vibeName) || obj[k].breathe === null)) delete state[k].breathe;
      } else if (obj.vibeName && !isModify) {
        if (k === 'drums') { delete state.drums.kickMap; delete state.drums.snareMap; delete state.drums.hatMap; }
        if (k === 'arp') { delete state.arp.rateMap; delete state.arp.euclidean; }
        if (k === 'perc') delete state.perc.euclidean;
        delete state[k].breathe;
      }
    });
    if (obj.fx) state.fx = Object.assign({}, state.fx, obj.fx);
    if (obj.palette && !keepPal) state.palette = Object.assign({}, state.palette, obj.palette);
    if (obj.visual) state.visual = Object.assign({}, state.visual, obj.visual);
    if (obj.customPatterns && typeof obj.customPatterns === 'object') {
      if (obj.vibeName && !isModify) {
        state.customPatterns = JSON.parse(JSON.stringify(obj.customPatterns));
      } else {
        if (!state.customPatterns || typeof state.customPatterns !== 'object') state.customPatterns = {};
        for (const [sk, pat] of Object.entries(obj.customPatterns)) {
          if (pat === null) delete state.customPatterns[sk];
          else state.customPatterns[sk] = JSON.parse(JSON.stringify(pat));
        }
      }
    } else if (obj.vibeName && !isModify) {
      state.customPatterns = {};
    }
    if (obj.mutateSeed !== undefined) {
      state.mutateSeed = Math.abs(Math.floor(Number(obj.mutateSeed) || 0)) % 100;
    } else if (obj.vibeName && !isModify) {
      let h = 0;
      for (let i = 0; i < obj.vibeName.length; i++) h = (h * 31 + obj.vibeName.charCodeAt(i)) % 100;
      state.mutateSeed = h;
    }
    state.soloStem = null;
    syncUI();
    DawEditor.refresh();
  }

  function copyShareLink() {
    try {
      const hash = encodeVibeHash(state);
      const url = window.location.href.split('#')[0] + hash;
      copyText(url, 'Copied #vibe= share link!');
      try { history.replaceState(null, '', hash); } catch (e) {}
    } catch (e) {}
  }

  function loadVibeFromHash() {
    try {
      const parsed = decodeVibeHash(window.location.hash || '');
      if (!parsed) return;
      applyVibeObject(parsed);
      toast('Loaded shared #vibe!');
    } catch (e) {}
  }

  function updatePlayBtn(playing) {
    document.getElementById('playIcon').classList.toggle('hidden', playing);
    document.getElementById('pauseIcon').classList.toggle('hidden', !playing);
  }

  function updateMasterVolUI() {
    const mv = AudioEngine.getMasterVolumeState();
    document.getElementById('masterVolSlider').value = mv.level;
    document.getElementById('masterVolPct').textContent = Math.round(mv.level * 100) + '%';
    const muted = mv.muted || mv.level <= 0.005;
    document.getElementById('volIconOn').classList.toggle('hidden', muted);
    document.getElementById('volIconMute').classList.toggle('hidden', !muted);
  }

  function updateArrangementHUD() {
    const b = document.getElementById('sectionBadge');
    if (b) b.textContent = Arrangement.getCurrent().name;
  }

  let gateWired = false;
  function syncAudioGate(d) {
    const gate = document.getElementById('audioGate');
    if (!gate) return;
    // Show the tap-to-enable gate ONLY when audio is genuinely blocked or interrupted
    // (iOS interruption, or remote/MCP playback started before a local gesture unlocked audio).
    // Never block desktop/mobile boot while idle.
    const show = d.state === 'interrupted' || (d.isPlaying && d.state !== 'running');
    gate.classList.toggle('hidden', !show);
    if (!gateWired) {
      gateWired = true;
      gate.addEventListener('click', () => { AudioEngine.unlockSync(); });
      document.addEventListener('pointerdown', () => { AudioEngine.unlockSync(); }, { once: true, capture: true });
    }
  }

  function updateDiagnosticsLoop() {
    const d = AudioEngine.getDiagnostics();
    syncAudioGate(d);
    const dot = document.getElementById('audioMeterDot'), txt = document.getElementById('audioMeterText');
    if (dot && txt) {
      if (d.isPlaying && d.state === 'running') { dot.className = 'w-2 h-2 rounded-full bg-emerald-400 animate-pulse'; txt.textContent = 'LIVE'; }
      else if (d.state === 'suspended') { dot.className = 'w-2 h-2 rounded-full bg-amber-400'; txt.textContent = 'Suspended'; }
      else if (d.state === 'interrupted') { dot.className = 'w-2 h-2 rounded-full bg-amber-400'; txt.textContent = 'Interrupted'; }
      else { dot.className = 'w-2 h-2 rounded-full bg-slate-500'; txt.textContent = 'Tap Play'; }
    }
    const modal = document.getElementById('settingsModal');
    if (modal && !modal.classList.contains('hidden')) {
      document.getElementById('diagAudioState').textContent = d.state;
      document.getElementById('diagClockMode').textContent = d.clockMode;
      document.getElementById('diagSchedulers').textContent = String(d.schedulers);
      document.getElementById('diagVoices').textContent = String(d.voices);
      document.getElementById('diagNoiseBufs').textContent = String(d.noiseBufs);
      document.getElementById('diagRenderer').textContent = VisualEngine.getRendererLabel();
      document.getElementById('diagLimiterGr').textContent = d.reduction.toFixed(1) + ' dB';
      document.getElementById('diagPeakDb').textContent = d.peakDb > -99 ? (d.peakDb.toFixed(1) + ' dB') : '-inf dB';
    }
  }

  function renderSavedTracks() {
    const grid = document.getElementById('savedTracksGrid');
    if (!grid) return;
    const items = SavedTracks.list();
    grid.innerHTML = '';
    if (!items.length) {
      grid.innerHTML = '<div class="col-span-full text-[11px] text-slate-400 px-1 py-1">No saved tracks yet — click <span class="text-emerald-300 font-semibold">💾 Save</span> to keep any AI vibe, preset tweak, or DIY DAW song.</div>';
      return;
    }
    items.forEach(item => {
      const card = document.createElement('div');
      card.className = 'flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-black/40 border border-white/10 hover:border-emerald-400/40 transition';
      const customCount = item.state && item.state.customPatterns
        ? Object.values(item.state.customPatterns).filter(p => p && p.enabled).length
        : 0;
      const badge = customCount > 0 ? ` • ${customCount} DIY` : '';
      card.innerHTML = `
        <button type="button" data-load-saved="${item.id}" data-tip="Load saved track '${item.name}' into the live studio." class="min-w-0 flex-1 text-left">
          <div class="text-[11px] font-semibold text-white truncate">${item.name}</div>
          <div class="text-[10px] font-mono text-emerald-300 truncate">${item.bpm} BPM • ${item.key}${badge}</div>
        </button>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" data-share-saved="${item.id}" data-tip="Copy a #vibe= link for this saved track." class="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] text-sky-200 flex items-center justify-center">🔗</button>
          <button type="button" data-del-saved="${item.id}" data-tip="Delete this saved track from your browser library." class="w-6 h-6 rounded-lg bg-white/10 hover:bg-rose-500/35 text-[10px] text-slate-300 hover:text-rose-200 flex items-center justify-center">✕</button>
        </div>
      `;
      grid.appendChild(card);
    });
  }

  function buildDynamicControls() {
    document.getElementById('keySelect').innerHTML = KEY_NAMES.map((k, i) => `<option value="${i}">${k}</option>`).join('');
    document.getElementById('scaleSelect').innerHTML = Object.keys(SCALES).map(s => `<option value="${s}">${s.replace('_', ' ')}</option>`).join('');
    const progSel = document.getElementById('progressionSelect');
    if (progSel) {
      progSel.innerHTML = PROGRESSION_LIST.map(p => `<option value="${p.id}">${p.label}${p.degrees ? ' (' + p.roman + ')' : ''}</option>`).join('');
    }

    const pg = document.getElementById('presetsGrid');
    pg.innerHTML = '';
    PRESETS.forEach(p => {
      const btn = document.createElement('button');
      btn.className = 'preset-btn text-left p-2 rounded-xl glass-soft hover:bg-white/10 active:scale-95 transition border border-white/10';
      btn.setAttribute('data-tip', `${p.vibeName}: ${p.conductorNote || ''}`);
      btn.innerHTML = `<div class="text-[11px] font-semibold text-white truncate">${p.vibeName}</div><div class="text-[10px] font-mono text-sky-300">${p.bpm} BPM</div>`;
      btn.addEventListener('click', () => {
        AudioEngine.requestSwap(() => { applyVibeObject(JSON.parse(JSON.stringify(p))); updatePlayBtn(true); },
          (q) => { document.getElementById('swapStatus').textContent = q ? 'Queued for next bar...' : ''; });
        updatePlayBtn(true);
      });
      pg.appendChild(btn);
    });

    const fadeSel = document.getElementById('fadeStemSelect');
    if (fadeSel) {
      fadeSel.innerHTML = STEMS_META.map(([k, lbl]) => `<option value="${k}">${lbl}</option>`).join('');
    }

    const sc = document.getElementById('stemsContainer');
    sc.innerHTML = '';
    STEMS_META.forEach(([key, label, voices]) => {
      const row = document.createElement('div');
      row.className = 'grid grid-cols-12 items-center gap-1.5 text-xs';
      const opts = voices.map(v => `<option value="${v}">${v}</option>`).join('');
      row.innerHTML = `
        <button data-mute="${key}" data-tip="Mute or unmute the ${label} stem." class="col-span-3 sm:col-span-2 py-1 rounded-lg bg-white/10 text-[10px] font-semibold text-slate-200 truncate">${label}</button>
        <button data-solo="${key}" data-tip="Solo ${label} (mutes all other stems so you can hear this layer by itself)." class="col-span-1 py-1 rounded-lg bg-white/10 text-[10px] font-bold text-slate-300">S</button>
        <select data-voice="${key}" data-tip="Choose the synth instrument / sound preset for ${label}." class="col-span-4 bg-black/50 border border-white/15 rounded-lg px-1.5 py-1 text-[11px] text-white">${opts}</select>
        <input data-vol="${key}" data-tip="Mix volume level for ${label} (0% to 100%)." type="range" min="0" max="1" step="0.01" class="col-span-4 sm:col-span-5" />
      `;
      sc.appendChild(row);
    });
    sc.addEventListener('click', e => {
      const m = e.target?.dataset?.mute;
      const s = e.target?.dataset?.solo;
      if (m) { state[m].mute = !state[m].mute; AudioEngine.syncParams(); syncUI(); AetherRelay.broadcastGuestSync(); }
      else if (s) { state.soloStem = (state.soloStem === s) ? null : s; AudioEngine.syncParams(); syncUI(); AetherRelay.broadcastGuestSync(); }
    });
    sc.addEventListener('change', e => { const k = e.target?.dataset?.voice; if (!k) return; state[k].voice = e.target.value; AudioEngine.syncParams(); AetherRelay.broadcastGuestSync(); });
    sc.addEventListener('input', e => { const k = e.target?.dataset?.vol; if (!k) return; AudioEngine.cancelStemFade(k); state[k].vol = parseFloat(e.target.value); AudioEngine.syncParams(); AetherRelay.broadcastGuestSync(); });

    const fxGrid = document.getElementById('fxRackGrid');
    fxGrid.innerHTML = '';
    FX_META.forEach(([key, label, lo, hi, tip]) => {
      const wrap = document.createElement('div');
      if (tip) wrap.setAttribute('data-tip', tip);
      wrap.innerHTML = `
        <div class="flex justify-between text-[10px] text-slate-400 mb-0.5"><span>${label}</span><span id="fxVal-${key}" class="font-mono text-sky-300">0%</span></div>
        <input data-fx="${key}" type="range" min="${lo}" max="${hi}" step="0.01" />
      `;
      fxGrid.appendChild(wrap);
    });
    fxGrid.addEventListener('input', e => {
      const k = e.target?.dataset?.fx; if (!k) return;
      const v = parseFloat(e.target.value);
      state.fx[k] = v;
      const lbl = document.getElementById('fxVal-' + k);
      if (lbl) lbl.textContent = Math.round(v * 100) + '%';
      AudioEngine.syncParams();
    });

    document.getElementById('warpSelect').innerHTML = VisualEngine.WARPS.map((w, i) => `<option value="${i}">${w}</option>`).join('');
    document.getElementById('genSelect').innerHTML = VisualEngine.GENS.map((g, i) => `<option value="${i}">${g}</option>`).join('');
    document.getElementById('worldSelect').innerHTML = VisualEngine.WORLDS.map(w => `<option value="${w.id}">${w.name}</option>`).join('');
    const sceneSel = document.getElementById('sceneSelect');
    if (sceneSel) {
      sceneSel.innerHTML = VisualEngine.SCENES.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
    }

    const pp = document.getElementById('palettePresetsRow');
    pp.innerHTML = '';
    PALETTE_PRESETS.forEach(p => {
      const b = document.createElement('button');
      b.title = p.name; b.className = 'h-6 rounded-lg border border-white/20 active:scale-95 transition';
      b.style.background = `linear-gradient(135deg, ${p.primary}, ${p.secondary}, ${p.accent})`;
      b.addEventListener('click', () => { state.palette = { primary: p.primary, secondary: p.secondary, accent: p.accent, bg: p.bg }; syncUI(); });
      pp.appendChild(b);
    });
  }

  function syncUI() {
    document.getElementById('trackTitle').textContent = state.vibeName || 'VibeStudio Track';
    document.getElementById('bpmBadge').textContent = Math.round(state.bpm) + ' BPM';
    document.getElementById('keyBadge').textContent = KEY_NAMES[state.keyRoot || 0] + ' ' + (state.scale || 'minor').replace('_', ' ');
    document.getElementById('bpmSlider').value = state.bpm;
    document.getElementById('bpmSliderVal').textContent = Math.round(state.bpm);
    document.getElementById('swingSlider').value = state.swing;
    document.getElementById('swingSliderVal').textContent = Math.round(state.swing * 100) + '%';
    document.getElementById('keySelect').value = state.keyRoot || 0;
    document.getElementById('scaleSelect').value = state.scale || 'minor';
    const progSel = document.getElementById('progressionSelect');
    if (progSel) {
      progSel.value = (typeof state.progression === 'string' && NAMED_PROGRESSIONS[state.progression]) ? state.progression : 'auto';
    }
    const progOut = document.getElementById('progressionReadout');
    if (progOut) {
      const sec = Arrangement.getCurrent().name;
      const chords = getActiveChords(state.keyRoot, state.scale, state.mutateSeed, state.progression, sec);
      progOut.textContent = chords.map(c => chordSymbol(c, state.scale)).join(' → ') + (sec === 'BREAKDOWN' ? ' (half-loop)' : '');
    }
    document.getElementById('autoArrangeToggle').checked = !!state.autoArrange;
    const evoEl = document.getElementById('longEvolutionToggle');
    if (evoEl) evoEl.checked = !!state.longEvolution;
    document.getElementById('barQuantizeToggle').checked = !!state.barQuantize;

    STEMS_META.forEach(([k]) => {
      const mBtn = document.querySelector(`[data-mute="${k}"]`);
      const sBtn = document.querySelector(`[data-solo="${k}"]`);
      const vSel = document.querySelector(`[data-voice="${k}"]`);
      const volIn = document.querySelector(`[data-vol="${k}"]`);
      if (mBtn) mBtn.className = 'col-span-3 sm:col-span-2 py-1 rounded-lg text-[10px] font-semibold truncate ' + (state[k].mute ? 'bg-rose-500/30 text-rose-200 line-through' : 'bg-white/10 text-slate-200');
      if (sBtn) sBtn.className = 'col-span-1 py-1 rounded-lg text-[10px] font-bold ' + (state.soloStem === k ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-300');
      if (vSel) vSel.value = state[k].voice;
      if (volIn) volIn.value = state[k].vol;
    });

    FX_META.forEach(([k]) => {
      const el = document.querySelector(`[data-fx="${k}"]`);
      const lbl = document.getElementById('fxVal-' + k);
      if (el) el.value = state.fx[k];
      if (lbl) lbl.textContent = Math.round((state.fx[k] || 0) * 100) + '%';
    });

    // Sync SectionFX Levers
    const sfx = state.sectionFX || { enabled: true, filterSweep: 0.75, densityScale: 0.65, fxThrow: 0.65 };
    const sfxTog = document.getElementById('sectionFxToggle');
    if (sfxTog) sfxTog.checked = sfx.enabled !== false;
    const sfxF = document.getElementById('sfxFilterSlider');
    const sfxD = document.getElementById('sfxDensitySlider');
    const sfxT = document.getElementById('sfxThrowSlider');
    if (sfxF) { sfxF.value = sfx.filterSweep ?? 0.75; document.getElementById('sfxFilterVal').textContent = Math.round((sfx.filterSweep ?? 0.75) * 100) + '%'; }
    if (sfxD) { sfxD.value = sfx.densityScale ?? 0.65; document.getElementById('sfxDensityVal').textContent = Math.round((sfx.densityScale ?? 0.65) * 100) + '%'; }
    if (sfxT) { sfxT.value = sfx.fxThrow ?? 0.65; document.getElementById('sfxThrowVal').textContent = Math.round((sfx.fxThrow ?? 0.65) * 100) + '%'; }

    // Sync Breathe & Euclidean strips
    const fStem = document.getElementById('fadeStemSelect')?.value || 'chords';
    const br = state[fStem] && state[fStem].breathe;
    const brTog = document.getElementById('breatheToggle');
    const brDep = document.getElementById('breatheDepthSlider');
    const brVal = document.getElementById('breatheDepthVal');
    const brBars = document.getElementById('breatheBarsSelect');
    if (brTog) brTog.checked = Boolean(br && br.depth > 0.005);
    if (brDep) { const d = br ? br.depth : 0.4; brDep.value = d; if (brVal) brVal.textContent = Math.round(d * 100) + '%'; }
    if (brBars && br && br.bars) brBars.value = String(br.bars);

    const eStem = document.getElementById('eucStemSelect')?.value || 'perc';
    const euc = state[eStem] && state[eStem].euclidean;
    const eTog = document.getElementById('eucEnableToggle');
    const eHits = document.getElementById('eucHitsInput');
    const eSteps = document.getElementById('eucStepsInput');
    const eOut = document.getElementById('eucReadout');
    if (eTog) eTog.checked = Boolean(euc && euc.steps >= 2);
    if (euc) {
      if (eHits) eHits.value = String(euc.hits);
      if (eSteps) eSteps.value = String(euc.steps);
      if (eOut) eOut.textContent = `E(${euc.hits},${euc.steps})`;
    } else if (eOut) {
      eOut.textContent = 'OFF';
    }

    const vMode = state.visual.mode === 'scene' ? 'scene' : (state.visual.mode === 'world' ? 'world' : 'procedural');
    document.getElementById('sceneControls')?.classList.toggle('hidden', vMode !== 'scene');
    document.getElementById('procControls').classList.toggle('hidden', vMode !== 'procedural');
    document.getElementById('worldControls').classList.toggle('hidden', vMode !== 'world');
    const scBtn = document.getElementById('visModeScene');
    if (scBtn) scBtn.className = 'px-2.5 py-1 rounded-lg ' + (vMode === 'scene' ? 'bg-sky-500 text-white font-semibold' : 'text-slate-300 hover:text-white');
    document.getElementById('visModeProc').className = 'px-2.5 py-1 rounded-lg ' + (vMode === 'procedural' ? 'bg-sky-500 text-white font-semibold' : 'text-slate-300 hover:text-white');
    document.getElementById('visModeWorld').className = 'px-2.5 py-1 rounded-lg ' + (vMode === 'world' ? 'bg-sky-500 text-white font-semibold' : 'text-slate-300 hover:text-white');
    const sceneSel = document.getElementById('sceneSelect');
    if (sceneSel) sceneSel.value = state.visual.scene || 'lofi_room';
    document.getElementById('warpSelect').value = state.visual.warp || 0;
    document.getElementById('genSelect').value = state.visual.generator || 0;
    document.getElementById('worldSelect').value = state.visual.world || 'neon_rain';
    document.getElementById('speedSlider').value = state.visual.speed;
    document.getElementById('speedVal').textContent = Number(state.visual.speed).toFixed(2);
    document.getElementById('reactSlider').value = state.visual.reactivity;
    document.getElementById('reactVal').textContent = Number(state.visual.reactivity).toFixed(2);
    document.getElementById('brightSlider').value = state.visual.maxBrightness;
    document.getElementById('brightVal').textContent = Math.round(state.visual.maxBrightness * 100) + '%';
    document.getElementById('qualitySelect').value = state.visual.quality || 'auto';
    document.getElementById('autoVjToggle').checked = !!state.visual.autoVj;
    document.getElementById('liteVisualsToggle').checked = VisualEngine.isLiteMode();
    document.getElementById('lockPaletteToggle').checked = !!state.paletteLocked;
    document.getElementById('palPrimary').value = state.palette.primary;
    document.getElementById('palSecondary').value = state.palette.secondary;
    document.getElementById('palAccent').value = state.palette.accent;
    document.getElementById('palBg').value = state.palette.bg;

    const cfg = AIConductor.getConfig();
    document.getElementById('visAiGlslToggle').checked = !!cfg.aiGlslEnabled;
    document.getElementById('settingsAiGlslToggle').checked = !!cfg.aiGlslEnabled;
    document.getElementById('jsonEditor').value = JSON.stringify(state, null, 2);
    const saveInp = document.getElementById('saveTrackNameInput');
    if (saveInp && document.activeElement !== saveInp) saveInp.placeholder = state.vibeName || 'Track name...';
    updateArrangementHUD();
    updateMasterVolUI();
  }

  function bindEvents() {
    document.getElementById('errorBannerClose').addEventListener('click', window.__hideAetherError);
    document.getElementById('playBtn').addEventListener('click', () => {
      const playing = AudioEngine.togglePlay();
      updatePlayBtn(playing);
      AetherRelay.broadcastGuestSync(true);
    });
    document.getElementById('recAudioBtn')?.addEventListener('click', toggleAudioRecording);

    // Guest View-Only Banner Controls (v2.11.0)
    document.getElementById('guestListenBtn')?.addEventListener('click', () => {
      guestAudioUnlocked = true;
      AudioEngine.unlockSync();
      if (!AudioEngine.isPlaying()) AudioEngine.start();
      updatePlayBtn(AudioEngine.isPlaying());
      const btn = document.getElementById('guestListenBtn');
      if (btn) btn.textContent = '🔊 Synced';
      toast('Synced live guest audio');
    });
    document.getElementById('guestExitBtn')?.addEventListener('click', () => {
      guestAudioUnlocked = false;
      AetherRelay.leaveGuestRoom();
      try {
        const cleanUrl = window.location.href.split('?')[0] + (window.location.hash || '');
        history.replaceState(null, '', cleanUrl);
      } catch (e) {}
      toast('Exited Guest View-Only mode');
    });

    // Mixer Fades, Breathe LFO & Euclidean Controls
    const applyBreatheFromUI = () => {
      const stem = document.getElementById('fadeStemSelect')?.value || 'chords';
      const on = document.getElementById('breatheToggle')?.checked;
      const depth = parseFloat(document.getElementById('breatheDepthSlider')?.value || '0.4');
      const bars = parseFloat(document.getElementById('breatheBarsSelect')?.value || '4');
      const valEl = document.getElementById('breatheDepthVal');
      if (valEl) valEl.textContent = Math.round(depth * 100) + '%';
      if (on) state[stem].breathe = { depth: +depth.toFixed(2), bars };
      else delete state[stem].breathe;
      AudioEngine.syncParams();
      AetherRelay.broadcastGuestSync();
    };
    document.getElementById('fadeStemSelect')?.addEventListener('change', syncUI);
    document.getElementById('fadeInStemBtn')?.addEventListener('click', () => {
      const stem = document.getElementById('fadeStemSelect')?.value || 'chords';
      AudioEngine.fadeStem(stem, 0.80, 4, { unmute: true });
      toast(`↗ Fading ${stem.toUpperCase()} in over 4 bars`);
    });
    document.getElementById('fadeOutStemBtn')?.addEventListener('click', () => {
      const stem = document.getElementById('fadeStemSelect')?.value || 'chords';
      AudioEngine.fadeStem(stem, 0.0, 4, { unmute: false });
      toast(`↘ Fading ${stem.toUpperCase()} out over 4 bars`);
    });
    document.getElementById('breatheToggle')?.addEventListener('change', applyBreatheFromUI);
    document.getElementById('breatheDepthSlider')?.addEventListener('input', applyBreatheFromUI);
    document.getElementById('breatheBarsSelect')?.addEventListener('change', applyBreatheFromUI);

    const applyEuclideanFromUI = () => {
      const stem = document.getElementById('eucStemSelect')?.value || 'perc';
      const on = document.getElementById('eucEnableToggle')?.checked;
      const steps = clamp(parseInt(document.getElementById('eucStepsInput')?.value || '16', 10), 2, 32, 16);
      const hits = clamp(parseInt(document.getElementById('eucHitsInput')?.value || '5', 10), 0, steps, 5);
      if (on) state[stem].euclidean = { hits, steps, rot: 0 };
      else delete state[stem].euclidean;
      syncUI();
      AetherRelay.broadcastGuestSync();
    };
    document.getElementById('eucStemSelect')?.addEventListener('change', syncUI);
    document.getElementById('eucEnableToggle')?.addEventListener('change', applyEuclideanFromUI);
    document.getElementById('eucHitsInput')?.addEventListener('change', () => { const t = document.getElementById('eucEnableToggle'); if (t) t.checked = true; applyEuclideanFromUI(); });
    document.getElementById('eucStepsInput')?.addEventListener('change', () => { const t = document.getElementById('eucEnableToggle'); if (t) t.checked = true; applyEuclideanFromUI(); });
    document.querySelectorAll('[data-euc-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const [h, s] = btn.dataset.eucPreset.split(',').map(Number);
        const hIn = document.getElementById('eucHitsInput');
        const sIn = document.getElementById('eucStepsInput');
        const t = document.getElementById('eucEnableToggle');
        if (hIn) hIn.value = String(h);
        if (sIn) sIn.value = String(s);
        if (t) t.checked = true;
        applyEuclideanFromUI();
        toast(`Euclidean E(${h},${s}) active`);
      });
    });

    // Arrangement SectionFX Levers
    const applySectionFxFromUI = () => {
      if (!state.sectionFX) state.sectionFX = { enabled: true, filterSweep: 0.75, densityScale: 0.65, fxThrow: 0.65 };
      state.sectionFX.enabled = Boolean(document.getElementById('sectionFxToggle')?.checked);
      state.sectionFX.filterSweep = clamp(parseFloat(document.getElementById('sfxFilterSlider')?.value || '0.75'), 0, 1, 0.75);
      state.sectionFX.densityScale = clamp(parseFloat(document.getElementById('sfxDensitySlider')?.value || '0.65'), 0, 1, 0.65);
      state.sectionFX.fxThrow = clamp(parseFloat(document.getElementById('sfxThrowSlider')?.value || '0.65'), 0, 1, 0.65);
      document.getElementById('sfxFilterVal').textContent = Math.round(state.sectionFX.filterSweep * 100) + '%';
      document.getElementById('sfxDensityVal').textContent = Math.round(state.sectionFX.densityScale * 100) + '%';
      document.getElementById('sfxThrowVal').textContent = Math.round(state.sectionFX.fxThrow * 100) + '%';
      AudioEngine.syncParams();
      AetherRelay.broadcastGuestSync();
    };
    document.getElementById('sectionFxToggle')?.addEventListener('change', applySectionFxFromUI);
    document.getElementById('sfxFilterSlider')?.addEventListener('input', applySectionFxFromUI);
    document.getElementById('sfxDensitySlider')?.addEventListener('input', applySectionFxFromUI);
    document.getElementById('sfxThrowSlider')?.addEventListener('input', applySectionFxFromUI);

    document.getElementById('masterVolSlider').addEventListener('input', e => { AudioEngine.setMasterVolume(parseFloat(e.target.value), true); updateMasterVolUI(); });
    document.getElementById('masterMuteBtn').addEventListener('click', () => { AudioEngine.toggleMasterMute(); updateMasterVolUI(); });

    document.getElementById('zenBtn').addEventListener('click', () => { document.body.classList.add('zen-active'); document.getElementById('exitZenBtn').classList.remove('hidden'); });
    document.getElementById('exitZenBtn').addEventListener('click', () => { document.body.classList.remove('zen-active'); document.getElementById('exitZenBtn').classList.add('hidden'); });
    document.getElementById('shareBtn').addEventListener('click', copyShareLink);
    document.getElementById('jsonShareBtn').addEventListener('click', copyShareLink);
    document.getElementById('copyJsonBtn').addEventListener('click', () => copyText(document.getElementById('jsonEditor').value, 'Copied JSON patch!'));

    // Draggable Dock (v2.10.1): default bottom-center, drag anywhere + edge snap + localStorage persistence
    const DOCK_POS_KEY = 'vibeDockPos_v1';
    const dockEl = document.getElementById('controlDock');
    const dockHandle = document.getElementById('dockHandleBar');
    const dockToggleBtn = document.getElementById('dockToggleBtn');
    const dockResetBtn = document.getElementById('dockResetPosBtn');

    function syncDockToggleLabel() {
      if (!dockToggleBtn || !dockEl) return;
      const collapsed = dockEl.classList.contains('dock-collapsed');
      dockToggleBtn.textContent = collapsed ? '▲ Studio' : '▼ Hide';
    }

    function clampDockPosition(left, top) {
      if (!dockEl) return { left: 8, top: 8 };
      const rect = dockEl.getBoundingClientRect();
      const pad = 8;
      const maxL = Math.max(pad, window.innerWidth - rect.width - pad);
      const maxT = Math.max(pad, window.innerHeight - rect.height - pad);
      return {
        left: clamp(left, pad, maxL, pad),
        top: clamp(top, pad, maxT, pad)
      };
    }

    function applyDockPosition(left, top, persist) {
      if (!dockEl) return;
      dockEl.classList.add('dock-moved');
      dockEl.style.left = Math.round(left) + 'px';
      dockEl.style.top = Math.round(top) + 'px';
      dockEl.style.bottom = 'auto';
      dockEl.style.right = 'auto';
      dockEl.style.transform = 'none';
      if (dockResetBtn) dockResetBtn.classList.remove('hidden');
      if (persist) {
        const rect = dockEl.getBoundingClientRect();
        const maxL = Math.max(1, window.innerWidth - rect.width);
        const maxT = Math.max(1, window.innerHeight - rect.height);
        try {
          localStorage.setItem(DOCK_POS_KEY, JSON.stringify({
            xPct: clamp(left / maxL, 0, 1, 0.5),
            yPct: clamp(top / maxT, 0, 1, 1)
          }));
        } catch (e) {}
      }
    }

    function resetDockPosition(silent) {
      if (!dockEl) return;
      dockEl.classList.remove('dock-moved', 'dock-dragging');
      dockEl.style.left = '';
      dockEl.style.top = '';
      dockEl.style.bottom = '';
      dockEl.style.right = '';
      dockEl.style.transform = '';
      if (dockResetBtn) dockResetBtn.classList.add('hidden');
      try { localStorage.removeItem(DOCK_POS_KEY); } catch (e) {}
      if (!silent) toast('Dock snapped back to bottom-center');
    }

    function restoreSavedDockPosition() {
      if (!dockEl) return;
      // Keep responsive default layout on compact phone viewports unless user drags manually
      if (window.innerWidth <= 700 || window.innerHeight <= 500) return;
      try {
        const raw = JSON.parse(localStorage.getItem(DOCK_POS_KEY) || 'null');
        if (!raw || typeof raw.xPct !== 'number' || typeof raw.yPct !== 'number') return;
        const rect = dockEl.getBoundingClientRect();
        const pad = 8;
        const maxL = Math.max(pad, window.innerWidth - rect.width - pad);
        const maxT = Math.max(pad, window.innerHeight - rect.height - pad);
        const pos = clampDockPosition(raw.xPct * maxL, raw.yPct * maxT);
        applyDockPosition(pos.left, pos.top, false);
      } catch (e) {}
    }

    function reClampMovedDock() {
      if (!dockEl || !dockEl.classList.contains('dock-moved')) return;
      const curL = parseFloat(dockEl.style.left) || 8;
      const curT = parseFloat(dockEl.style.top) || 8;
      const pos = clampDockPosition(curL, curT);
      dockEl.style.left = Math.round(pos.left) + 'px';
      dockEl.style.top = Math.round(pos.top) + 'px';
    }

    if (dockToggleBtn && dockEl) {
      dockToggleBtn.addEventListener('click', () => {
        dockEl.classList.toggle('dock-collapsed');
        syncDockToggleLabel();
        requestAnimationFrame(reClampMovedDock);
      });
    }
    if (dockResetBtn) dockResetBtn.addEventListener('click', () => resetDockPosition(false));

    // Quick preset cycler arrows in the dock handle (handy in collapsed mini-player & mobile!)
    function cyclePreset(delta) {
      if (!PRESETS.length) return;
      const curIdx = PRESETS.findIndex(p => p.vibeName === state.vibeName || p.id === state.id);
      const nextIdx = (curIdx === -1 ? 0 : (curIdx + delta + PRESETS.length) % PRESETS.length);
      const p = PRESETS[nextIdx];
      AudioEngine.requestSwap(() => { applyVibeObject(JSON.parse(JSON.stringify(p))); updatePlayBtn(true); },
        (q) => { const s = document.getElementById('swapStatus'); if (s) s.textContent = q ? 'Queued for next bar...' : ''; });
      updatePlayBtn(true);
      toast(`Preset: ${p.vibeName}`);
    }
    document.getElementById('dockPrevPresetBtn')?.addEventListener('click', () => cyclePreset(-1));
    document.getElementById('dockNextPresetBtn')?.addEventListener('click', () => cyclePreset(1));

    if (dockHandle && dockEl) {
      let dragging = false, moved = false, startX = 0, startY = 0, origL = 0, origT = 0;
      dockHandle.addEventListener('dblclick', (e) => {
        if (e.target.closest('button')) return;
        resetDockPosition(false);
      });
      dockHandle.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        if (e.target.closest('button')) return;
        const rect = dockEl.getBoundingClientRect();
        dragging = true; moved = false;
        startX = e.clientX; startY = e.clientY;
        origL = rect.left; origT = rect.top;
        try { dockHandle.setPointerCapture(e.pointerId); } catch (err) {}
      });
      dockHandle.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - startX, dy = e.clientY - startY;
        if (!moved && Math.hypot(dx, dy) < 4) return;
        if (!moved) {
          moved = true;
          dockEl.classList.add('dock-dragging');
        }
        const pos = clampDockPosition(origL + dx, origT + dy);
        applyDockPosition(pos.left, pos.top, false);
      });
      const endDrag = (e) => {
        if (!dragging) return;
        dragging = false;
        dockEl.classList.remove('dock-dragging');
        try { dockHandle.releasePointerCapture(e.pointerId); } catch (err) {}
        if (!moved) return;
        // Subtle 20px magnetic edge & center snap on release
        const rect = dockEl.getBoundingClientRect();
        const pad = 10, snap = 20;
        let finalL = rect.left, finalT = rect.top;
        const maxL = Math.max(pad, window.innerWidth - rect.width - pad);
        const maxT = Math.max(pad, window.innerHeight - rect.height - pad);
        const centerL = (window.innerWidth - rect.width) * 0.5;
        if (Math.abs(finalL - pad) < snap) finalL = pad;
        else if (Math.abs(finalL - maxL) < snap) finalL = maxL;
        else if (Math.abs(finalL - centerL) < snap) finalL = centerL;
        if (Math.abs(finalT - pad) < snap) finalT = pad;
        else if (Math.abs(finalT - maxT) < snap) finalT = maxT;
        // If snapped right back to default bottom-center, restore clean default positioning
        if (Math.abs(finalL - centerL) <= 4 && Math.abs(finalT - maxT) <= 4) {
          resetDockPosition(true);
        } else {
          const clamped = clampDockPosition(finalL, finalT);
          applyDockPosition(clamped.left, clamped.top, true);
        }
      };
      dockHandle.addEventListener('pointerup', endDrag);
      dockHandle.addEventListener('pointercancel', endDrag);
    }

    window.addEventListener('resize', reClampMovedDock);
    requestAnimationFrame(() => { restoreSavedDockPosition(); syncDockToggleLabel(); });

    // MIDI Tab & Pinned HUD Controls
    document.getElementById('midiModePiano').addEventListener('click', () => MidiVisualizer.setMode('piano'));
    document.getElementById('midiModeMatrix').addEventListener('click', () => MidiVisualizer.setMode('matrix'));
    document.getElementById('hudModePiano').addEventListener('click', () => MidiVisualizer.setMode('piano'));
    document.getElementById('hudModeMatrix').addEventListener('click', () => MidiVisualizer.setMode('matrix'));
    document.getElementById('zoom2BarBtn').addEventListener('click', () => MidiVisualizer.setZoom(2));
    document.getElementById('zoom4BarBtn').addEventListener('click', () => MidiVisualizer.setZoom(4));
    document.getElementById('hudZoomBtn').addEventListener('click', () => MidiVisualizer.toggleZoom());
    document.getElementById('pinHudBtn').addEventListener('click', () => MidiVisualizer.setHudPinned(!MidiVisualizer.isHudPinned()));
    document.getElementById('topPinHudBtn').addEventListener('click', () => MidiVisualizer.setHudPinned(!MidiVisualizer.isHudPinned()));
    document.getElementById('hudCloseBtn').addEventListener('click', () => MidiVisualizer.setHudPinned(false));

    // Smart Multi-Track .MID Export Controls (MIDI Tab + Pinned HUD)
    document.getElementById('export4BarBtn').addEventListener('click', () => { exportBars = 4; syncExportControlsUI(); });
    document.getElementById('export8BarBtn').addEventListener('click', () => { exportBars = 8; syncExportControlsUI(); });
    document.getElementById('exportScopeBtn').addEventListener('click', () => { exportScope = exportScope === 'all' ? 'unmuted' : 'all'; syncExportControlsUI(); });
    document.getElementById('midiExportBtn').addEventListener('click', triggerMidiExport);
    document.getElementById('hudExportBarsBtn').addEventListener('click', () => { exportBars = exportBars === 8 ? 4 : 8; syncExportControlsUI(); });
    document.getElementById('hudExportScopeBtn').addEventListener('click', () => { exportScope = exportScope === 'all' ? 'unmuted' : 'all'; syncExportControlsUI(); });
    document.getElementById('hudExportMidiBtn').addEventListener('click', triggerMidiExport);

    // Tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.tab;
        document.getElementById('controlDock').classList.remove('dock-collapsed');
        document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
        document.getElementById('tab-' + target).classList.remove('hidden');
        document.querySelectorAll('.tab-btn').forEach(b => {
          b.className = 'tab-btn py-2.5 ' + (b === btn ? 'text-sky-400 font-semibold' : 'text-slate-400 hover:text-slate-200');
        });
        if (target === 'json') document.getElementById('jsonEditor').value = JSON.stringify(state, null, 2);
        if (target === 'daw') DawEditor.refresh();
      });
    });

    // My Saved Tracks Library
    document.getElementById('saveTrackBtn').addEventListener('click', () => {
      const inp = document.getElementById('saveTrackNameInput');
      const name = (inp && inp.value.trim()) || state.vibeName || 'Untitled Track';
      const saved = SavedTracks.saveCurrent(name);
      if (inp) inp.value = '';
      renderSavedTracks();
      toast(`💾 Saved "${saved.name}"`);
    });
    document.getElementById('saveTrackNameInput').addEventListener('keydown', e => {
      if (e.key === 'Enter') document.getElementById('saveTrackBtn').click();
    });
    document.getElementById('savedTracksGrid').addEventListener('click', e => {
      const loadBtn = e.target.closest('[data-load-saved]');
      if (loadBtn) {
        const entry = SavedTracks.get(loadBtn.dataset.loadSaved);
        if (!entry) return;
        AudioEngine.requestSwap(() => { applyVibeObject(JSON.parse(JSON.stringify(entry.state))); updatePlayBtn(true); },
          (q) => { document.getElementById('swapStatus').textContent = q ? 'Queued for next bar...' : ''; });
        updatePlayBtn(true);
        toast(`Loaded "${entry.name}"`);
        return;
      }
      const shareBtn = e.target.closest('[data-share-saved]');
      if (shareBtn) {
        const entry = SavedTracks.get(shareBtn.dataset.shareSaved);
        if (!entry) return;
        const hash = encodeVibeHash(entry.state);
        copyText(window.location.href.split('#')[0] + hash, `Copied #vibe= link for "${entry.name}"!`);
        return;
      }
      const delBtn = e.target.closest('[data-del-saved]');
      if (delBtn) {
        SavedTracks.remove(delBtn.dataset.delSaved);
        renderSavedTracks();
        toast('Deleted saved track');
      }
    });
    document.getElementById('exportLibBtn').addEventListener('click', () => {
      const list = SavedTracks.list();
      if (!list.length) { toast('Save at least one track first'); return; }
      const blob = new Blob([SavedTracks.exportPackJson()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'VibeStudio_Saved_Tracks.json';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 1200);
      toast(`Exported ${list.length} saved track(s)`);
    });
    document.getElementById('importLibBtn').addEventListener('click', () => document.getElementById('importLibFile').click());
    document.getElementById('importLibFile').addEventListener('change', async e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        const txt = await f.text();
        const count = SavedTracks.importPackJson(txt);
        renderSavedTracks();
        toast(`Imported ${count} track(s) into My Saved Tracks!`);
      } catch (err) {
        window.__showAetherError('Import failed: ' + err.message, 5000);
      } finally {
        e.target.value = '';
      }
    });

    // Randomizers & AI
    let aiMode = 'new';
    function setAiMode(nextMode) {
      aiMode = nextMode === 'modify' ? 'modify' : 'new';
      const newBtn = document.getElementById('aiModeNewBtn');
      const modBtn = document.getElementById('aiModeModifyBtn');
      const subBtn = document.getElementById('aiSubmitBtn');
      const inp = document.getElementById('aiPromptInput');
      const isMod = aiMode === 'modify';
      if (newBtn) {
        newBtn.className = isMod
          ? 'px-2 py-1.5 rounded-lg text-[11px] font-semibold text-slate-400 hover:text-slate-200 border border-transparent transition'
          : 'px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-sky-500/30 text-sky-200 border border-sky-400/40 transition';
        newBtn.setAttribute('aria-pressed', String(!isMod));
      }
      if (modBtn) {
        modBtn.className = isMod
          ? 'px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-500/30 text-emerald-200 border border-emerald-400/40 transition'
          : 'px-2 py-1.5 rounded-lg text-[11px] font-semibold text-slate-400 hover:text-slate-200 border border-transparent transition';
        modBtn.setAttribute('aria-pressed', String(isMod));
      }
      if (subBtn) {
        subBtn.className = isMod
          ? 'shrink-0 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 active:scale-95 transition text-xs font-semibold text-white flex items-center gap-1.5 shadow-lg shadow-emerald-500/25'
          : 'shrink-0 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 active:scale-95 transition text-xs font-semibold text-white flex items-center gap-1.5 shadow-lg shadow-indigo-500/25';
      }
      if (inp) {
        inp.placeholder = isMod
          ? "Modify current track (e.g. 'make this heavier', 'slower + dub delay')..."
          : 'Describe a vibe, drop an image 📷, or click 🎲 / ⚡...';
      }
    }
    document.getElementById('aiModeNewBtn')?.addEventListener('click', () => setAiMode('new'));
    document.getElementById('aiModeModifyBtn')?.addEventListener('click', () => setAiMode('modify'));

    function buildCurrentVibeSnapshot() {
      const snap = {
        vibeName: state.vibeName,
        bpm: state.bpm,
        keyRoot: state.keyRoot,
        scale: state.scale,
        progression: state.progression,
        swing: Number((state.swing || 0).toFixed(3))
      };
      ['drums', 'bass', 'chords', 'lead', 'arp', 'bells', 'choir', 'perc', 'atmo'].forEach(k => {
        const s = state[k] || {};
        const entry = {
          voice: s.voice,
          vol: Number((s.vol ?? 0).toFixed(2)),
          mute: Boolean(s.mute)
        };
        if (s.density !== undefined) entry.density = Number(Number(s.density).toFixed(2));
        if (s.kickMap) entry.kickMap = s.kickMap;
        if (s.snareMap) entry.snareMap = s.snareMap;
        if (s.hatMap) entry.hatMap = s.hatMap;
        if (s.rateMap) entry.rateMap = s.rateMap;
        if (s.euclidean) entry.euclidean = s.euclidean;
        snap[k] = entry;
      });
      const fxSnap = {};
      if (state.fx && typeof state.fx === 'object') {
        Object.keys(state.fx).forEach(fk => {
          const val = state.fx[fk];
          fxSnap[fk] = typeof val === 'number' ? Number(val.toFixed(2)) : val;
        });
      }
      snap.fx = fxSnap;
      snap.palette = {
        primary: state.palette?.primary,
        secondary: state.palette?.secondary,
        accent: state.palette?.accent,
        bg: state.palette?.bg
      };
      snap.visual = {
        mode: state.visual?.mode,
        scene: state.visual?.scene,
        world: state.visual?.world,
        warp: state.visual?.warp,
        generator: state.visual?.generator,
        speed: typeof state.visual?.speed === 'number' ? Number(state.visual.speed.toFixed(2)) : state.visual?.speed,
        reactivity: typeof state.visual?.reactivity === 'number' ? Number(state.visual.reactivity.toFixed(2)) : state.visual?.reactivity
      };
      return snap;
    }

    document.getElementById('randomPromptBtn').addEventListener('click', () => {
      setAiMode('new');
      document.getElementById('aiPromptInput').value = generateCombinatorialPrompt();
      toast('Generated combinatorial prompt');
    });
    document.getElementById('chaosVibeBtn').addEventListener('click', () => {
      const chaos = generateChaosVibe();
      AudioEngine.requestSwap(() => { applyVibeObject(chaos); updatePlayBtn(true); });
      updatePlayBtn(true);
      toast('⚡ Chaos: ' + chaos.vibeName);
    });

    // Multimodal Image -> Vibe attachment (resized client-side to <=768px JPEG)
    function clearAttachedImage() {
      if (pendingImagePayload && pendingImagePayload.previewUrl) {
        try { URL.revokeObjectURL(pendingImagePayload.previewUrl); } catch (e) {}
      }
      pendingImagePayload = null;
      const row = document.getElementById('aiImagePreviewRow');
      if (row) { row.classList.add('hidden'); row.classList.remove('flex'); }
      const inp = document.getElementById('aiImageInput');
      if (inp) inp.value = '';
    }

    function encodeResizedImage(file) {
      return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          try {
            const maxDim = 768;
            let w = img.naturalWidth || 512, h = img.naturalHeight || 512;
            if (Math.max(w, h) > maxDim) {
              const s = maxDim / Math.max(w, h);
              w = Math.max(1, Math.round(w * s));
              h = Math.max(1, Math.round(h * s));
            }
            const c = document.createElement('canvas');
            c.width = w; c.height = h;
            c.getContext('2d').drawImage(img, 0, 0, w, h);
            const dataUrl = c.toDataURL('image/jpeg', 0.82);
            const base64 = dataUrl.split(',')[1] || '';
            resolve({ mimeType: 'image/jpeg', data: base64, name: file.name || 'image.jpg', previewUrl: url });
          } catch (err) {
            URL.revokeObjectURL(url);
            reject(err);
          }
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not decode image file.')); };
        img.src = url;
      });
    }

    document.getElementById('aiImageBtn')?.addEventListener('click', () => document.getElementById('aiImageInput')?.click());
    document.getElementById('aiImageClearBtn')?.addEventListener('click', clearAttachedImage);
    document.getElementById('aiImageInput')?.addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        clearAttachedImage();
        pendingImagePayload = await encodeResizedImage(f);
        const row = document.getElementById('aiImagePreviewRow');
        const thumb = document.getElementById('aiImageThumb');
        const nameEl = document.getElementById('aiImageName');
        if (thumb) thumb.src = pendingImagePayload.previewUrl;
        if (nameEl) nameEl.textContent = `📷 ${pendingImagePayload.name} — click AI to compose`;
        if (row) { row.classList.remove('hidden'); row.classList.add('flex'); }
        toast('Image attached — click AI to generate matching vibe');
      } catch (err) {
        window.__showAetherError('Image error: ' + err.message, 5000);
      }
    });

    async function submitAI() {
      const inp = document.getElementById('aiPromptInput');
      const hasImg = Boolean(pendingImagePayload && pendingImagePayload.data);
      const isMod = aiMode === 'modify';
      if (isMod && !inp.value.trim() && !hasImg) {
        toast("Describe how to modify the current track (e.g. 'make this heavier')");
        inp.focus();
        return;
      }
      const txt = inp.value.trim() || (hasImg ? '' : generateCombinatorialPrompt());
      if (!hasImg) inp.value = txt;
      AudioEngine.unlockSync();
      document.getElementById('aiSpinner').classList.remove('hidden');
      document.getElementById('aiSubmitText').textContent = '...';
      try {
        const opts = {
          mode: aiMode,
          ...(isMod ? { currentVibe: buildCurrentVibeSnapshot() } : {}),
          ...(hasImg ? { image: { mimeType: pendingImagePayload.mimeType, data: pendingImagePayload.data } } : {})
        };
        const vibe = await AIConductor.generateVibe(txt, opts);
        AudioEngine.requestSwap(() => { applyVibeObject(vibe, { isModify: isMod }); updatePlayBtn(true); AetherRelay.broadcastGuestSync(true); });
        updatePlayBtn(true);
        if (hasImg) clearAttachedImage();
        const meta = AIConductor.getLastMeta ? AIConductor.getLastMeta() : null;
        const engShort = meta && meta.engine
          ? meta.engine.replace(/^gemini:/, '').replace(/^workers-ai:@cf\/meta\//, 'llama:')
          : '';
        const secTxt = meta && meta.latencyMs ? ` (${(meta.latencyMs / 1000).toFixed(1)}s)` : '';
        const prefix = isMod ? 'Modified: ' : (hasImg ? '📷 Image Vibe: ' : 'AI Vibe: ');
        toast(prefix + (vibe.vibeName || 'Loaded') + (engShort ? ` • ${engShort}${secTxt}` : ''));
      } catch (err) {
        window.__showAetherError('AI Error: ' + err.message, 6000);
      } finally {
        document.getElementById('aiSpinner').classList.add('hidden');
        document.getElementById('aiSubmitText').textContent = 'AI';
      }
    }
    document.getElementById('aiSubmitBtn').addEventListener('click', submitAI);
    document.getElementById('aiPromptInput').addEventListener('keydown', e => { if (e.key === 'Enter') submitAI(); });

    // Performance & Mixer
    document.querySelectorAll('.perf-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        Arrangement.forceSection(btn.dataset.perf);
        AudioEngine.syncParams();
        updateArrangementHUD();
        toast('Section: ' + btn.dataset.perf);
      });
    });
    document.getElementById('mutateVisBtn').addEventListener('click', () => { VisualEngine.mutateProcedural(false); toast('Mutated pattern & chord seed'); });
    document.getElementById('autoArrangeToggle').addEventListener('change', e => { state.autoArrange = e.target.checked; });
    document.getElementById('longEvolutionToggle')?.addEventListener('change', e => { state.longEvolution = e.target.checked; toast(e.target.checked ? 'Long-Form Evolution ON' : 'Long-Form Evolution OFF'); });
    document.getElementById('barQuantizeToggle').addEventListener('change', e => { state.barQuantize = e.target.checked; });
    document.getElementById('bpmSlider').addEventListener('input', e => { state.bpm = parseInt(e.target.value, 10); AudioEngine.syncParams(); syncUI(); });
    document.getElementById('swingSlider').addEventListener('input', e => { state.swing = parseFloat(e.target.value); syncUI(); });
    document.getElementById('keySelect').addEventListener('change', e => { state.keyRoot = parseInt(e.target.value, 10); syncUI(); DawEditor.refresh(); });
    document.getElementById('scaleSelect').addEventListener('change', e => { state.scale = e.target.value; syncUI(); DawEditor.refresh(); });
    document.getElementById('progressionSelect')?.addEventListener('change', e => { state.progression = e.target.value; syncUI(); DawEditor.refresh(); });
    document.getElementById('undoVibeBtn')?.addEventListener('click', () => { undoVibe(); });
    document.getElementById('redoVibeBtn')?.addEventListener('click', () => { redoVibe(); });
    document.getElementById('vibeHistorySelect')?.addEventListener('change', e => {
      const idx = parseInt(e.target.value, 10);
      if (Number.isNaN(idx) || !vibeUndoStack[idx]) return;
      const target = vibeUndoStack[idx];
      vibeRedoStack.push(captureVibeSnapshot());
      applyVibeObject(target.snapshot, { skipHistory: true });
      AudioEngine.syncParams();
      syncHistoryUI();
      toast(`Restored: ${target.label}`);
    });
    document.getElementById('midiSendToDawBtn')?.addEventListener('click', () => {
      DawEditor.snapshotToDaw({ openTab: true });
    });

    // Visuals
    document.getElementById('visModeScene')?.addEventListener('click', () => { state.visual.mode = 'scene'; state.visual.customShader = ''; if (!state.visual.scene) state.visual.scene = 'lofi_room'; syncUI(); });
    document.getElementById('visModeProc').addEventListener('click', () => { state.visual.mode = 'procedural'; state.visual.customShader = ''; syncUI(); });
    document.getElementById('visModeWorld').addEventListener('click', () => { state.visual.mode = 'world'; state.visual.customShader = ''; syncUI(); });
    document.getElementById('sceneSelect')?.addEventListener('change', e => { state.visual.scene = e.target.value; state.visual.mode = 'scene'; syncUI(); });
    document.getElementById('warpSelect').addEventListener('change', e => { state.visual.warp = parseInt(e.target.value, 10); });
    document.getElementById('genSelect').addEventListener('change', e => { state.visual.generator = parseInt(e.target.value, 10); });
    document.getElementById('worldSelect').addEventListener('change', e => { state.visual.world = e.target.value; });
    document.getElementById('speedSlider').addEventListener('input', e => { state.visual.speed = parseFloat(e.target.value); document.getElementById('speedVal').textContent = state.visual.speed.toFixed(2); });
    document.getElementById('reactSlider').addEventListener('input', e => { state.visual.reactivity = parseFloat(e.target.value); document.getElementById('reactVal').textContent = state.visual.reactivity.toFixed(2); });
    document.getElementById('brightSlider').addEventListener('input', e => { state.visual.maxBrightness = parseFloat(e.target.value); document.getElementById('brightVal').textContent = Math.round(state.visual.maxBrightness * 100) + '%'; });
    document.getElementById('qualitySelect').addEventListener('change', e => { state.visual.quality = e.target.value; VisualEngine.resize(); });
    document.getElementById('autoVjToggle').addEventListener('change', e => { state.visual.autoVj = e.target.checked; });
    document.getElementById('liteVisualsToggle').addEventListener('change', e => { VisualEngine.setLiteMode(e.target.checked); });
    document.getElementById('resetVisBtn').addEventListener('click', VisualEngine.resetVisuals);
    document.getElementById('diagResetVisBtn').addEventListener('click', VisualEngine.resetVisuals);

    // Palette
    document.getElementById('lockPaletteToggle').addEventListener('change', e => { state.paletteLocked = e.target.checked; });
    document.getElementById('randPaletteBtn').addEventListener('click', () => { const p = pick(PALETTE_PRESETS); state.palette = { primary: p.primary, secondary: p.secondary, accent: p.accent, bg: p.bg }; syncUI(); });
    ['palPrimary', 'palSecondary', 'palAccent', 'palBg'].forEach((id, idx) => {
      const key = ['primary', 'secondary', 'accent', 'bg'][idx];
      document.getElementById(id).addEventListener('input', e => { state.palette[key] = e.target.value; });
    });

    // Apply JSON
    document.getElementById('applyJsonBtn').addEventListener('click', () => {
      try {
        const raw = document.getElementById('jsonEditor').value.replace(/```json\n?/gi, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(raw);
        AudioEngine.requestSwap(() => { applyVibeObject(parsed); updatePlayBtn(true); });
        toast('Applied JSON patch!');
      } catch (err) {
        window.__showAetherError('Invalid JSON: ' + err.message, 5000);
      }
    });

    // Settings Modal (Aether Cloud + Multi-AI BYOK + Test Key)
    const modal = document.getElementById('settingsModal');
    let settingsDraft = null;
    let activeDraftProvider = 'cloud';

    function setTestStatus(kind, msg) {
      const box = document.getElementById('aiTestStatus');
      if (!box) return;
      if (!kind) { box.classList.add('hidden'); return; }
      box.classList.remove('hidden');
      box.textContent = msg;
      if (kind === 'ok') {
        box.className = 'rounded-xl px-2.5 py-2 font-mono text-[11px] border bg-emerald-950/60 border-emerald-400/45 text-emerald-200';
      } else if (kind === 'pending') {
        box.className = 'rounded-xl px-2.5 py-2 font-mono text-[11px] border bg-sky-950/60 border-sky-400/40 text-sky-200';
      } else {
        box.className = 'rounded-xl px-2.5 py-2 font-mono text-[11px] border bg-rose-950/60 border-rose-400/45 text-rose-200';
      }
    }

    function captureCurrentProviderInputs() {
      if (!settingsDraft) return;
      const pid = activeDraftProvider;
      const meta = AI_PROVIDERS[pid] || AI_PROVIDERS.cloud;
      const cur = settingsDraft.providers[pid] || {};
      if (meta.needsKey) {
        cur.apiKey = document.getElementById('aiApiKeyInput').value.trim();
        cur.model = document.getElementById('aiModelInput').value.trim() || meta.defaultModel;
      }
      if (meta.needsBaseUrl) {
        cur.baseUrl = document.getElementById('aiBaseUrlInput').value.trim() || meta.defaultBaseUrl;
      }
      settingsDraft.providers[pid] = cur;
      settingsDraft.provider = pid;
      settingsDraft.aiGlslEnabled = document.getElementById('settingsAiGlslToggle').checked;
    }

    function renderProviderFields(pid) {
      activeDraftProvider = AI_PROVIDERS[pid] ? pid : 'cloud';
      const meta = AI_PROVIDERS[activeDraftProvider];
      const pCfg = (settingsDraft && settingsDraft.providers[activeDraftProvider]) || {};
      document.getElementById('aiProviderSelect').value = activeDraftProvider;
      document.getElementById('cloudProviderNote').classList.toggle('hidden', !meta.isCloud);
      document.getElementById('byokKeyGroup').classList.toggle('hidden', !meta.needsKey);
      document.getElementById('customBaseUrlField').classList.toggle('hidden', !meta.needsBaseUrl);
      document.getElementById('geminiQuickModels')?.classList.toggle('hidden', activeDraftProvider !== 'gemini');
      if (meta.needsKey) {
        const keyIn = document.getElementById('aiApiKeyInput');
        keyIn.type = 'password';
        keyIn.placeholder = meta.keyPlaceholder;
        keyIn.value = pCfg.apiKey || '';
        document.getElementById('aiModelInput').value = pCfg.model || meta.defaultModel;
        document.getElementById('aiModelInput').placeholder = meta.defaultModel;
      }
      if (meta.needsBaseUrl) {
        document.getElementById('aiBaseUrlInput').value = pCfg.baseUrl || meta.defaultBaseUrl;
      }
      document.getElementById('testAiKeyBtn').textContent = meta.isCloud ? 'Test Cloud' : 'Test Key';
      setTestStatus(null, '');
    }

    function openSettingsModal() {
      settingsDraft = AIConductor.getConfig();
      document.getElementById('settingsAiGlslToggle').checked = !!settingsDraft.aiGlslEnabled;
      renderProviderFields(settingsDraft.provider);
      modal.classList.remove('hidden');
      updateDiagnosticsLoop();
    }

    document.getElementById('settingsBtn').addEventListener('click', openSettingsModal);
    document.getElementById('closeSettingsBtn').addEventListener('click', () => modal.classList.add('hidden'));
    document.getElementById('aiProviderSelect').addEventListener('change', e => {
      captureCurrentProviderInputs();
      renderProviderFields(e.target.value);
    });
    document.getElementById('geminiQuickModels')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-quick-model]');
      if (!btn) return;
      document.getElementById('aiModelInput').value = btn.dataset.quickModel;
    });
    document.getElementById('toggleApiKeyVisBtn').addEventListener('click', () => {
      const keyIn = document.getElementById('aiApiKeyInput');
      keyIn.type = keyIn.type === 'password' ? 'text' : 'password';
    });
    document.getElementById('testAiKeyBtn').addEventListener('click', async () => {
      captureCurrentProviderInputs();
      const pid = activeDraftProvider;
      const btn = document.getElementById('testAiKeyBtn');
      btn.disabled = true;
      btn.textContent = 'Testing...';
      setTestStatus('pending', `Pinging ${AI_PROVIDERS[pid].label}...`);
      try {
        const res = await AIConductor.testConnection(pid, settingsDraft.providers[pid]);
        if (res.ok) {
          setTestStatus('ok', `Connected (${res.latencyMs} ms)${res.detail ? ' — ' + res.detail : ' — ' + AI_PROVIDERS[pid].label}`);
        } else {
          setTestStatus('error', res.error);
        }
      } finally {
        btn.disabled = false;
        btn.textContent = AI_PROVIDERS[pid].isCloud ? 'Test Cloud' : 'Test Key';
      }
    });
    document.getElementById('visAiGlslToggle').addEventListener('change', e => { AIConductor.saveConfig({ aiGlslEnabled: e.target.checked }); syncUI(); });
    document.getElementById('saveSettingsBtn').addEventListener('click', () => {
      captureCurrentProviderInputs();
      AIConductor.saveConfig(settingsDraft);
      syncUI(); modal.classList.add('hidden'); toast('Settings saved');
    });

    // Connect AI Modal (Zero-Key Cloud AI + Live Remote MCP Bridge)
    const connectAiModal = document.getElementById('connectAiModal');
    function updateRelayUI(st) {
      const s = st || AetherRelay.getStatus();
      const topDot = document.getElementById('mcpStatusDot');
      const modDot = document.getElementById('mcpModalDot');
      const lbl = document.getElementById('mcpBridgeStatus');
      const roomEl = document.getElementById('mcpRoomCode');
      const urlIn = document.getElementById('mcpUrlDisplay');
      const toggle = document.getElementById('mcpEnableToggle');
      const relayIn = document.getElementById('relayUrlInput');

      const feed = document.getElementById('mcpActivityFeed');
      if (feed) {
        const acts = (s.activity || []).slice(0, 10);
        feed.textContent = '';
        feed.classList.toggle('hidden', !acts.length);
        acts.forEach(e => {
          const row = document.createElement('div');
          row.className = 'flex justify-between gap-2';
          const what = document.createElement('span');
          what.className = 'text-slate-300 truncate';
          what.textContent = e.text;
          const when = document.createElement('span');
          when.className = 'text-slate-500 shrink-0';
          when.textContent = new Date(e.at).toLocaleTimeString([], { hour12: false });
          row.appendChild(what); row.appendChild(when);
          feed.appendChild(row);
        });
      }

      if (roomEl) roomEl.textContent = s.roomCode;
      if (urlIn) urlIn.value = s.mcpUrl || 'Configure Relay Worker URL below';
      if (toggle) toggle.checked = !!s.mcpEnabled;
      if (relayIn && document.activeElement !== relayIn) relayIn.value = s.relayUrl || '';
      const gCodeEl = document.getElementById('guestCodeDisplay');
      const gCntEl = document.getElementById('guestCountBadge');
      if (gCodeEl) gCodeEl.value = s.guestCode || 'WATCH-0000';
      if (gCntEl) gCntEl.textContent = `${s.guestCount || 0} guest${(s.guestCount || 0) === 1 ? '' : 's'}`;

      // Guest View-Only Banner & Read-Only Studio Lock
      const gBanner = document.getElementById('guestBanner');
      const gText = document.getElementById('guestBannerText');
      const dock = document.getElementById('controlDock');
      if (gBanner) gBanner.classList.toggle('hidden', !s.guestMode);
      if (gText && s.guestMode) gText.textContent = `GUEST VIEW-ONLY • ${s.watchingCode || 'WATCH'} (${s.status})`;
      if (dock) dock.classList.toggle('hidden', Boolean(s.guestMode));

      if (s.mcpEnabled && s.status === 'connected') {
        if (topDot) topDot.className = 'w-2 h-2 rounded-full bg-cyan-400 animate-pulse';
        if (modDot) modDot.className = 'w-2 h-2 rounded-full bg-cyan-400 animate-pulse';
        if (lbl) lbl.textContent = s.lastToolCall ? `AI Driving (${s.lastToolCall.tool})` : 'Live — Ready for AI';
      } else if (s.mcpEnabled && s.status === 'connecting') {
        if (topDot) topDot.className = 'w-2 h-2 rounded-full bg-amber-400 animate-pulse';
        if (modDot) modDot.className = 'w-2 h-2 rounded-full bg-amber-400 animate-pulse';
        if (lbl) lbl.textContent = s.error || 'Connecting...';
      } else if (s.status === 'error') {
        if (topDot) topDot.className = 'w-2 h-2 rounded-full bg-rose-400';
        if (modDot) modDot.className = 'w-2 h-2 rounded-full bg-rose-400';
        if (lbl) lbl.textContent = s.error || 'Relay Error';
      } else {
        if (topDot) topDot.className = 'w-2 h-2 rounded-full bg-emerald-400';
        if (modDot) modDot.className = 'w-2 h-2 rounded-full bg-slate-500';
        if (lbl) lbl.textContent = 'Bridge Off (toggle Live to pair)';
      }
    }
    relayUiUpdater = updateRelayUI;

    async function refreshCloudHealthBadge() {
      const badge = document.getElementById('cloudHealthBadge');
      if (!badge) return;
      badge.textContent = 'Checking...';
      badge.className = 'px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/30 font-mono text-[10px] text-sky-200';
      const h = await AetherRelay.checkHealth();
      if (h.ok) {
        badge.textContent = `Online • ${h.aiEngine || 'workers-ai'} (${h.latencyMs}ms)`;
        badge.className = 'px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/35 font-mono text-[10px] text-emerald-200';
      } else {
        badge.textContent = 'Offline / Unconfigured';
        badge.className = 'px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/35 font-mono text-[10px] text-amber-200';
      }
    }

    document.getElementById('connectAiBtn').addEventListener('click', () => {
      updateRelayUI();
      connectAiModal.classList.remove('hidden');
      refreshCloudHealthBadge();
    });
    document.getElementById('closeConnectAiBtn').addEventListener('click', () => connectAiModal.classList.add('hidden'));
    connectAiModal.addEventListener('click', (e) => { if (e.target === connectAiModal) connectAiModal.classList.add('hidden'); });
    document.getElementById('mcpEnableToggle').addEventListener('change', (e) => {
      AetherRelay.saveConfig({ mcpEnabled: e.target.checked });
      updateRelayUI();
    });
    document.getElementById('mcpRegenRoomBtn').addEventListener('click', () => {
      AetherRelay.regenerateRoomCode();
      updateRelayUI();
      toast('Generated new MCP room code');
    });
    document.getElementById('mcpCopyUrlBtn').addEventListener('click', () => {
      const url = AetherRelay.getMcpEndpointUrl();
      if (!url) { toast('Configure Relay URL first'); return; }
      copyText(url, 'Copied MCP Server URL!');
    });
    document.getElementById('copyGuestLinkBtn')?.addEventListener('click', () => {
      if (!AetherRelay.getConfig().mcpEnabled) {
        AetherRelay.saveConfig({ mcpEnabled: true });
        updateRelayUI();
      }
      copyText(AetherRelay.getGuestWatchUrl(), 'Copied Guest View-Only watch link!');
    });
    document.getElementById('joinGuestBtn')?.addEventListener('click', () => {
      const inp = document.getElementById('joinGuestCodeInput');
      const code = (inp && inp.value.trim()) || '';
      if (!code) { toast('Enter a WATCH-XXXX room code'); return; }
      try {
        AetherRelay.joinGuestRoom(code);
        connectAiModal.classList.add('hidden');
        toast(`Joined ${code.toUpperCase()} (View-Only)`);
      } catch (err) {
        window.__showAetherError(err.message, 4000);
      }
    });
    // Universal AI Chat Bridge (Muse, Claude, ChatGPT, Gemini — Zero Setup)
    function buildChatBridgePrompt(goalText) {
      const snapshot = {
        vibeName: state.vibeName,
        bpm: state.bpm,
        keyRoot: state.keyRoot,
        scale: state.scale,
        progression: state.progression || 'auto',
        swing: state.swing,
        section: Arrangement.getCurrent().name,
        drums: state.drums, bass: state.bass, chords: state.chords,
        lead: state.lead, arp: state.arp, bells: state.bells,
        choir: state.choir, perc: state.perc, atmo: state.atmo,
        fx: state.fx, sectionFX: state.sectionFX, palette: state.palette,
        visual: { mode: state.visual.mode, scene: state.visual.scene, warp: state.visual.warp, generator: state.visual.generator, world: state.visual.world, speed: state.visual.speed, reactivity: state.visual.reactivity }
      };
      const goal = String(goalText || '').trim() || 'Evolve or remix my current session into a fresh, cohesive musical direction.';
      return `You are my AI music producer for VibeStudio v2.14.0 (a 9-stem browser synthesizer & WebGL studio).
My goal: ${goal}

Current live session state:
${JSON.stringify(snapshot, null, 2)}

Reply ONLY with a valid JSON object (no extra explanation) using these valid options:
- bpm: 40-300, keyRoot: 0-11 (0=C..11=B), scale: "minor"|"dorian"|"phrygian"|"harmonic_minor"|"melodic_minor"|"lydian"|"mixolydian"|"pentatonic"|"major", progression: "auto"|"anthemic_minor"|"melodic_house"|"emotional_edm"|"berlin_hypnotic"|"festival_drop"|"future_lift"|"andalusian"|"progressive_afterlife"|"euphoric_uplift"|"dark_acid"|"deep_liquid"|"synthwave_drive" or degree array [0,5,3,4], swing: 0-0.35
- drums.voice: "lofi"|"techno909"|"festivalEDM"|"berlinRumble"|"melodicHouse"|"trapFuture"|"phonk"|"dnbBreak"|"industrial"|"ukGarage"|"metalKit"|"breakcore"|"boomBap"|"brushKit"|"dembowKit"|"oneDrop"|"cumbiaKit"
- bass.voice: "sub808"|"reese"|"offbeatEDM"|"rollingTrance"|"acid303"|"neuroGrowl"|"synthwavePluck"|"clippedPhonk808"|"djentBass"|"slapBass"|"slide808"|"pureSub"|"wobbleBass"|"uprightBass"|"fmBass"|"dubSub"|"tubaOompah"|"chainsawBass"
- chords.voice: "rhodes"|"supersaw"|"tranceGate"|"futureSwell"|"darkDrone"|"dubStab"|"houseOrgan"|"tapeBrass"|"grandPiano"|"trancePiano"|"nylonPluck"|"stringSection"|"strumGuitar"|"reggaeSkank"|"argentChug"
- lead.voice: "flute"|"talkboxLead"|"acidLead"|"retroSquare"|"karplusPluck"|"chiptune"|"synthGuitar"|"supersawLead"|"saxLead"|"theremin"|"nylonLead"|"grandPiano"|"vocalLead"|"melodica"|"accordion"|"hellScream" (plus density 0.2-0.85)
- arp.voice: "trance16th"|"synthwaveArp"|"acidSeq"|"glassArp"|"cyberPulse"|"harpGliss"|"chipArp"|"kotoArp"|"lofiKeysArp"|"dubPingArp" (plus density 0.3-0.85)
- bells.voice: "kalimba"|"cyberChime"|"tubularBell"|"glassMarimba"|"musicBox"|"vibraphone"|"handpan"|"chipBell"|"celesta"|"windChime"
- choir.voice: "edmVocalChops"|"vocalStabs"|"vocalChops"|"whisperPad"|"darkOoh"|"vocoderDrone"|"gregorian"|"formantChoir"|"angelicAhh"|"vocoderChords"
- perc.voice: "shakerRim"|"bongoSync"|"woodblock"|"fingerSnap"|"tambourine"|"tablaTap"|"tapeClick"|"glitchClicks"|"tribalConga"|"riserHits"|"taiko"|"orchestraHit"|"scratchHit"|"laserZap"|"metalPipe"|"phonkCowbell"|"dubSiren"|"anvilSlam" (reserve phonkCowbell for phonk/drift; plus density 0.3-0.8)
- atmo.voice: "rain"|"subRumble"|"cyberCity"|"underwaterSonar"|"arcticWind"|"spaceshipHum"|"forestFloor"|"fireplace"|"oceanSurf"|"hellForge" (keep mute:true, vol:0 for clean electronic tracks)
- fx: filter(0.08-1), resonance(0-1), reverb(0-1), delay(0-0.85), chorus(0-1), phaser(0-1), sidechain(0-1), overdrive(0-1), autoPan(0-1), bitcrush(0-1), vinyl(0 for clean), rain(0 for clean)
- palette: {"primary":"#hex","secondary":"#hex","accent":"#hex","bg":"#05060b"}
- visual: {"mode":"scene"|"procedural"|"world","scene":"lofi_room"|"midnight_drive"|"orbital_cabin"|"hellfire_arena","warp":0-5,"generator":0-5,"world":"neon_rain"|"tunnel_pulse"|"liquid_plasma"|"cyber_grid"|"astral_void"|"fractal_core"|"deep_chamber","speed":0.3-1.6,"reactivity":0.6-1.5}`;
    }

    function extractPastedVibeJson(rawText) {
      const cleaned = String(rawText || '').replace(/```json\s*/gi, '').replace(/```/g, '').trim();
      if (!cleaned) throw new Error('Clipboard is empty.');
      try {
        return JSON.parse(cleaned);
      } catch (e) {
        const start = cleaned.indexOf('{');
        const end = cleaned.lastIndexOf('}');
        if (start !== -1 && end > start) {
          return JSON.parse(cleaned.slice(start, end + 1));
        }
        throw new Error('No valid JSON vibe found in pasted text.');
      }
    }

    function applyChatBridgeText(rawText) {
      const parsed = extractPastedVibeJson(rawText);
      AudioEngine.requestSwap(() => { applyVibeObject(parsed); updatePlayBtn(true); });
      updatePlayBtn(true);
      document.getElementById('chatBridgePasteBox').classList.add('hidden');
      document.getElementById('chatBridgeManualInput').value = '';
      connectAiModal.classList.add('hidden');
      toast('⚡ Applied AI vibe: ' + (parsed.vibeName || state.vibeName));
    }

    document.getElementById('chatBridgeCopyBtn').addEventListener('click', () => {
      const goal = document.getElementById('chatBridgeGoalInput').value;
      copyText(buildChatBridgePrompt(goal), 'Copied live session + schema! Paste into Muse / Claude / ChatGPT.');
    });

    document.getElementById('chatBridgePasteBtn').addEventListener('click', async () => {
      const pasteBox = document.getElementById('chatBridgePasteBox');
      try {
        if (navigator.clipboard && navigator.clipboard.readText) {
          const clip = await navigator.clipboard.readText();
          applyChatBridgeText(clip);
          return;
        }
      } catch (err) {
        // Fall through to manual paste textarea if clipboard access is denied or not valid JSON yet
      }
      pasteBox.classList.remove('hidden');
      document.getElementById('chatBridgeManualInput').focus();
      toast('Paste your AI reply below and click Apply');
    });

    document.getElementById('chatBridgeApplyManualBtn').addEventListener('click', () => {
      try {
        applyChatBridgeText(document.getElementById('chatBridgeManualInput').value);
      } catch (err) {
        window.__showAetherError('AI JSON Error: ' + err.message, 5000);
      }
    });

    document.getElementById('mcpCopyStarterBtn').addEventListener('click', () => {
      const prompt = 'Use my connected VibeStudio MCP tools: call get_session_state to see what is currently playing, then take over as my live AI music producer!';
      copyText(prompt, 'Copied Step 2 MCP starter prompt!');
    });
    document.getElementById('openByokSettingsBtn').addEventListener('click', () => {
      connectAiModal.classList.add('hidden');
      openSettingsModal();
    });
    document.getElementById('saveRelayUrlBtn').addEventListener('click', () => {
      AetherRelay.saveConfig({ relayUrl: document.getElementById('relayUrlInput').value.trim() });
      updateRelayUI();
      refreshCloudHealthBadge();
      toast('Saved Relay Worker URL');
    });
    document.getElementById('testBeepBtn').addEventListener('click', () => { if (AudioEngine.playTestBeep()) toast('Played 440Hz test tone'); });

    // DAW Keyboard Shortcuts & Cheat-Sheet Modal
    const shortcutsModal = document.getElementById('shortcutsModal');
    function toggleShortcutsModal(force) {
      if (!shortcutsModal) return;
      const shouldOpen = typeof force === 'boolean' ? force : shortcutsModal.classList.contains('hidden');
      shortcutsModal.classList.toggle('hidden', !shouldOpen);
    }
    document.getElementById('shortcutsBtn').addEventListener('click', () => toggleShortcutsModal());
    document.getElementById('closeShortcutsBtn').addEventListener('click', () => toggleShortcutsModal(false));
    shortcutsModal.addEventListener('click', (e) => { if (e.target === shortcutsModal) toggleShortcutsModal(false); });

    function isEditableTarget(el) {
      if (!el) return false;
      const tag = (el.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (el.isContentEditable) return true;
      return Boolean(el.closest && el.closest('[contenteditable="true"]'));
    }

    function triggerChaosVibe() {
      const chaos = generateChaosVibe();
      AudioEngine.requestSwap(() => { applyVibeObject(chaos); updatePlayBtn(true); });
      updatePlayBtn(true);
      toast('⚡ Chaos: ' + chaos.vibeName);
    }

    function jumpSection(name) {
      Arrangement.forceSection(name);
      AudioEngine.syncParams();
      updateArrangementHUD();
      toast('Section: ' + name);
    }

    document.addEventListener('keydown', (e) => {
      if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return;

      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = (e.key || '').toLowerCase();
        if (key === 'z' && !e.shiftKey) {
          if (undoVibe()) e.preventDefault();
          return;
        }
        if (key === 'y' || (key === 'z' && e.shiftKey)) {
          if (redoVibe()) e.preventDefault();
          return;
        }
        return;
      }
      if (e.altKey) return;

      if (e.key === 'Escape') {
        if (shortcutsModal && !shortcutsModal.classList.contains('hidden')) { toggleShortcutsModal(false); return; }
        if (connectAiModal && !connectAiModal.classList.contains('hidden')) { connectAiModal.classList.add('hidden'); return; }
        if (modal && !modal.classList.contains('hidden')) { modal.classList.add('hidden'); return; }
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        toggleShortcutsModal();
        return;
      }

      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        updatePlayBtn(AudioEngine.togglePlay());
        return;
      }

      const k = (e.key || '').toLowerCase();
      if (k === 'h') {
        e.preventDefault();
        MidiVisualizer.setHudPinned(!MidiVisualizer.isHudPinned());
      } else if (k === 'm') {
        e.preventDefault();
        VisualEngine.mutateProcedural(false);
        toast('Mutated pattern & chord seed');
      } else if (k === 'c') {
        e.preventDefault();
        triggerChaosVibe();
      } else if (k === 'e') {
        e.preventDefault();
        triggerMidiExport();
      } else if (k === 'r') {
        e.preventDefault();
        toggleAudioRecording();
      } else if (k === '1') {
        e.preventDefault();
        jumpSection('GROOVE');
      } else if (k === '2') {
        e.preventDefault();
        jumpSection('BUILD');
      } else if (k === '3') {
        e.preventDefault();
        jumpSection('DROP');
      } else if (k === '4') {
        e.preventDefault();
        jumpSection('BREAKDOWN');
      }
    });

    window.addEventListener('resize', VisualEngine.resize);
    setInterval(updateDiagnosticsLoop, 400);
  }

  function init() {
    buildDynamicControls();
    renderSavedTracks();
    bindEvents();
    loadVibeFromHash();
    syncExportControlsUI();
    syncUI();
  }

  function openTab(tabName) {
    document.querySelectorAll('.tab-btn').forEach(x => {
      const on = x.dataset.tab === tabName;
      x.classList.toggle('text-sky-400', on);
      x.classList.toggle('font-semibold', on);
      x.classList.toggle('text-slate-400', !on);
    });
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('hidden', p.id !== 'tab-' + tabName));
    if (tabName === 'daw') DawEditor.refresh();
  }

  function handleGuestSync(payload) {
    if (!payload || !payload.state) return;
    applyVibeObject(payload.state, { skipHistory: true });
    if (payload.arrangement && payload.arrangement.name) {
      Arrangement.forceSection(payload.arrangement.name);
      updateArrangementHUD();
    }
    if (guestAudioUnlocked) {
      if (payload.isPlaying && !AudioEngine.isPlaying()) AudioEngine.start();
      else if (!payload.isPlaying && AudioEngine.isPlaying()) AudioEngine.stop();
      updatePlayBtn(AudioEngine.isPlaying());
    }
    AudioEngine.syncParams();
  }

  let relayUiUpdater = () => {};

  function updateRelayStatus(st) {
    relayUiUpdater(st);
  }

  return {
    init, syncUI, toast, updatePlayBtn, updateArrangementHUD,
    applyVibeObject, undoVibe, redoVibe, openTab,
    handleRecordChange, handleGuestSync, updateRelayStatus
  };
})();
