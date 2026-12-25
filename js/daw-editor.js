import {
  SCALES, STEM_COLORS, midiToNoteName, state,
  ensureCustomPattern, captureGenerativePattern, captureFullSnapshot
} from './state.js?v=2.10.1';
import { AudioEngine } from './audio-engine.js?v=2.10.1';
import { MidiState } from './midi-viz.js?v=2.10.1';

// =========================================================================
// DIY DAW STUDIO — DRUM SEQUENCER, PIANO ROLL & LIVE ROUND-TRIP (v2.9.0)
// =========================================================================
export const DawEditor = (() => {
  let hooks = {
    onToast: () => {},
    onStateMutated: () => {},
    onOpenDawTab: () => {}
  };

  function setHooks(next) {
    hooks = Object.assign(hooks, next || {});
  }

  const STEMS = [
    { key: 'drums', label: 'Drums' },
    { key: 'bass', label: 'Bass' },
    { key: 'chords', label: 'Chords' },
    { key: 'lead', label: 'Lead' },
    { key: 'arp', label: 'Arp' },
    { key: 'bells', label: 'Bells' },
    { key: 'choir', label: 'Vocals' },
    { key: 'perc', label: 'Perc' }
  ];

  const DRUM_LANES = [
    { drumType: 'kick', midi: 36, label: 'KICK', col: '#38bdf8' },
    { drumType: 'snare', midi: 38, label: 'SNARE', col: '#a855f7' },
    { drumType: 'clap', midi: 39, label: 'CLAP', col: '#e879f9' },
    { drumType: 'hat', midi: 42, label: 'CL HAT', col: '#22d3ee' },
    { drumType: 'ohat', midi: 46, label: 'OP HAT', col: '#34d399' },
    { drumType: 'tom', midi: 45, label: 'TOM', col: '#f59e0b' },
    { drumType: 'crash', midi: 49, label: 'CRASH', col: '#fde047' },
    { drumType: 'cowbell', midi: 56, label: 'PERC', col: '#fb7185' }
  ];

  const PITCH_RANGES = {
    bass: [36, 55],
    chords: [48, 72],
    choir: [48, 72],
    lead: [55, 79],
    arp: [55, 79],
    bells: [67, 91]
  };

  let activeStem = 'drums';
  let activeBarPage = 0; // 0 = steps 0..15, 1 = steps 16..31
  let noteLen = 2; // 1=1/16, 2=1/8, 4=1/4, 8=1/2
  let scaleOnly = true;
  let lastPlayheadStep = -1;
  // Isolated DAW Draft for MIDI -> DAW -> Live round-trip (editing draft never disturbs live playback)
  let draft = null; // { vibeName, seed, progression, section, capturedAt, patterns: { stem -> pattern }, dirtyStems: Set }

  function isDrumStem(stem) {
    return stem === 'drums' || stem === 'perc';
  }

  function isInCurrentScale(midi) {
    const intervals = SCALES[state.scale] || SCALES.minor;
    const root = state.keyRoot || 0;
    const rel = ((midi % 12) - root + 12) % 12;
    return intervals.includes(rel);
  }

  function isBlackKey(midi) {
    const pc = midi % 12;
    return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
  }

  function getPattern() {
    if (draft && draft.patterns) {
      if (!draft.patterns[activeStem]) {
        draft.patterns[activeStem] = captureGenerativePattern(activeStem, activeStem === 'lead' || activeStem === 'choir' ? 2 : 1);
      }
      return draft.patterns[activeStem];
    }
    return ensureCustomPattern(activeStem);
  }

  function snapshotToDaw(options) {
    const opts = options || {};
    const snap = captureFullSnapshot(opts.stems, opts.bars);
    draft = Object.assign({}, snap, { dirtyStems: new Set() });
    if (opts.openTab !== false) hooks.onOpenDawTab();
    const firstStem = Object.keys(snap.patterns)[0];
    if (firstStem && !snap.patterns[activeStem]) activeStem = firstStem;
    activeBarPage = 0;
    renderAll();
    const count = Object.keys(snap.patterns).length;
    hooks.onToast(`Snapshot "${snap.vibeName}" (#${snap.seed}) staged in DAW (${count} stems — live audio untouched)`);
    return {
      staged: true,
      vibeName: snap.vibeName,
      seed: snap.seed,
      section: snap.section,
      capturedAt: snap.capturedAt,
      stems: Object.keys(snap.patterns),
      noteCounts: Object.fromEntries(Object.entries(snap.patterns).map(([k, v]) => [k, (v.notes || []).length]))
    };
  }

  function pushDraftToLive(options) {
    const opts = options || {};
    const lock = opts.lock !== false;
    if (!draft || !draft.patterns) {
      // No offline draft staged: lock/enable the active stem's live pattern if it has notes
      const cur = ensureCustomPattern(activeStem);
      cur.enabled = true;
      cur.locked = lock;
      renderAll();
      hooks.onStateMutated();
      hooks.onToast(`Pushed ${activeStem.toUpperCase()} to Live${lock ? ' (Locked)' : ''}`);
      return { pushed: [activeStem], locked: lock, fromDraft: false };
    }
    const targetStems = Array.isArray(opts.stems) && opts.stems.length
      ? opts.stems.filter(s => draft.patterns[s])
      : (opts.allStems !== false
        ? (draft.dirtyStems.size > 0 && !opts.forceAll ? Array.from(draft.dirtyStems) : Object.keys(draft.patterns))
        : [activeStem]);
    const pushed = [];
    if (!state.customPatterns || typeof state.customPatterns !== 'object') state.customPatterns = {};
    targetStems.forEach(s => {
      const src = draft.patterns[s];
      if (!src) return;
      const copy = JSON.parse(JSON.stringify(src));
      copy.enabled = true;
      copy.locked = lock;
      state.customPatterns[s] = copy;
      pushed.push(s);
    });
    draft = null;
    renderAll();
    hooks.onStateMutated();
    hooks.onToast(`Pushed ${pushed.length} stem${pushed.length === 1 ? '' : 's'} to Live${lock ? ' (Pattern-Locked)' : ''}!`);
    return { pushed, locked: lock, fromDraft: true };
  }

  function discardDraft() {
    if (!draft) return;
    draft = null;
    renderAll();
    hooks.onToast('Discarded DAW draft (live session unchanged)');
  }

  function getDraftSummary() {
    if (!draft) return null;
    return {
      vibeName: draft.vibeName,
      seed: draft.seed,
      capturedAt: draft.capturedAt,
      stems: Object.keys(draft.patterns || {}),
      dirtyStems: Array.from(draft.dirtyStems || [])
    };
  }

  function renderStemPills() {
    const wrap = document.getElementById('dawStemPills');
    if (!wrap) return;
    wrap.innerHTML = '';
    STEMS.forEach(({ key, label }) => {
      const liveCp = state.customPatterns && state.customPatterns[key];
      const isCustom = Boolean(liveCp && liveCp.enabled);
      const isLocked = Boolean(liveCp && liveCp.enabled && liveCp.locked);
      const isDirty = Boolean(draft && draft.dirtyStems && draft.dirtyStems.has(key));
      const isActive = activeStem === key;
      const col = STEM_COLORS[key] || '#38bdf8';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.dawStem = key;
      btn.setAttribute('data-tip', `Edit the ${label} track in the DIY DAW${isLocked ? ' (Pattern-Locked live)' : (isCustom ? ' (Custom pattern live)' : ' (Auto/AI)')}${isDirty ? ' — Edited in Draft' : ''}.`);
      btn.className = 'px-2 py-1 rounded-lg text-[10px] font-mono border transition flex items-center gap-1 ' +
        (isActive ? 'bg-white/15 text-white font-semibold' : 'bg-black/40 text-slate-300 hover:bg-white/10');
      btn.style.borderColor = isActive ? col : 'rgba(255,255,255,0.10)';
      const badge = isDirty
        ? '<span class="text-[8px] text-amber-300">✎</span>'
        : (isLocked ? '<span class="text-[8px] text-amber-300">🔒</span>' : (isCustom ? '<span class="text-[8px] text-emerald-300">●</span>' : ''));
      btn.innerHTML = `<span class="w-1.5 h-1.5 rounded-full" style="background:${col};opacity:${isCustom || isDirty ? '1' : '0.45'}"></span><span>${label}</span>${badge}`;
      btn.addEventListener('click', () => {
        activeStem = key;
        const nextCp = getPattern();
        if (activeBarPage >= nextCp.bars) activeBarPage = 0;
        renderAll();
      });
      wrap.appendChild(btn);
    });
  }

  function renderToolbar() {
    const cp = getPattern();
    const isDrum = isDrumStem(activeStem);
    const liveCp = state.customPatterns && state.customPatterns[activeStem];
    const isLocked = Boolean(liveCp && liveCp.enabled && liveCp.locked);

    const draftBar = document.getElementById('dawDraftBanner');
    if (draftBar) {
      draftBar.classList.toggle('hidden', !draft);
      const lbl = document.getElementById('dawDraftLabel');
      if (lbl && draft) {
        const ts = new Date(draft.capturedAt).toLocaleTimeString([], { hour12: false });
        const edited = draft.dirtyStems.size ? ` • ${draft.dirtyStems.size} edited` : '';
        lbl.textContent = `DRAFT: ${draft.vibeName} (#${draft.seed} • ${ts}${edited}) — Live audio untouched`;
      }
    }

    const modeBtn = document.getElementById('dawModeBtn');
    if (modeBtn) {
      if (draft) {
        modeBtn.textContent = 'Editing Draft';
        modeBtn.className = 'px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition bg-amber-500/20 border-amber-400/45 text-amber-200';
      } else {
        modeBtn.textContent = cp.enabled ? 'Mode: Custom' : 'Mode: Auto (AI)';
        modeBtn.className = 'px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition ' + (cp.enabled
          ? 'bg-emerald-500/25 border-emerald-400/45 text-emerald-200 hover:bg-emerald-500/35'
          : 'bg-white/10 border-white/15 text-slate-200 hover:bg-white/15');
      }
    }

    const lockBtn = document.getElementById('dawLockBtn');
    if (lockBtn) {
      lockBtn.classList.toggle('hidden', Boolean(draft));
      lockBtn.textContent = isLocked ? '🔒 Locked' : '🔓 Unlock';
      lockBtn.className = 'px-2 py-1 rounded-xl text-[11px] font-semibold border transition ' + (isLocked
        ? 'bg-amber-500/25 border-amber-400/45 text-amber-200 hover:bg-amber-500/35'
        : 'bg-white/10 border-white/15 text-slate-300 hover:bg-white/15');
    }

    const barsBtn = document.getElementById('dawBarsBtn');
    if (barsBtn) barsBtn.textContent = cp.bars === 2 ? '2 Bars' : '1 Bar';

    const pageWrap = document.getElementById('dawBarPageWrap');
    if (pageWrap) {
      pageWrap.classList.toggle('hidden', cp.bars !== 2);
      const b1 = document.getElementById('dawPageBar1');
      const b2 = document.getElementById('dawPageBar2');
      if (b1) b1.className = 'px-2 py-0.5 rounded-md ' + (activeBarPage === 0 ? 'bg-sky-500 text-white font-semibold' : 'text-slate-300');
      if (b2) b2.className = 'px-2 py-0.5 rounded-md ' + (activeBarPage === 1 ? 'bg-sky-500 text-white font-semibold' : 'text-slate-300');
    }

    const melodicTools = document.getElementById('dawMelodicTools');
    if (melodicTools) melodicTools.classList.toggle('hidden', isDrum);

    const scaleToggle = document.getElementById('dawScaleOnlyToggle');
    if (scaleToggle) scaleToggle.checked = scaleOnly;

    const lenSel = document.getElementById('dawNoteLenSelect');
    if (lenSel) lenSel.value = String(noteLen);

    const hint = document.getElementById('dawGridHint');
    if (hint) {
      const noteCount = (cp.notes || []).length;
      const prefix = draft ? '[DRAFT] ' : (isLocked ? '[LOCKED] ' : '');
      hint.textContent = isDrum
        ? `${prefix}DRUM SEQUENCER • ${noteCount} hits • Click to toggle • Shift+Click for accent`
        : `${prefix}PIANO ROLL • ${noteCount} notes • Click cell to place/erase • Click key to preview`;
    }
  }

  function renderGrid() {
    const grid = document.getElementById('dawGridContainer');
    if (!grid) return;
    const cp = getPattern();
    const stepOffset = activeBarPage * 16;
    const stemCol = STEM_COLORS[activeStem] || '#38bdf8';

    // Step numbers header
    const headerCells = Array.from({ length: 16 }, (_, i) => {
      const isBeat = i % 4 === 0;
      const lbl = isBeat ? String(Math.floor(i / 4) + 1) : '·';
      return `<div data-daw-col="${i}" class="daw-col-head text-center font-mono text-[9px] py-0.5 rounded ${isBeat ? 'text-sky-300 font-semibold' : 'text-slate-500'}">${lbl}</div>`;
    }).join('');

    let rowsHtml = `
      <div class="flex items-center gap-1.5 pb-1 border-b border-white/10 sticky top-0 bg-slate-950/95 z-10">
        <div class="w-16 shrink-0 font-mono text-[9px] text-slate-400 text-right pr-1.5">BAR ${activeBarPage + 1}</div>
        <div class="flex-1 gap-0.5" style="display:grid;grid-template-columns:repeat(16,minmax(0,1fr));">${headerCells}</div>
      </div>
    `;

    if (isDrumStem(activeStem)) {
      DRUM_LANES.forEach(lane => {
        const pads = Array.from({ length: 16 }, (_, i) => {
          const gStep = stepOffset + i;
          const hit = (cp.notes || []).find(n => n.step === gStep && (n.drumType === lane.drumType || n.midi === lane.midi));
          const isAccent = hit && hit.vel >= 0.96;
          const style = hit
            ? `background:${lane.col};opacity:${isAccent ? '1' : '0.82'};box-shadow:0 0 ${isAccent ? '9px' : '4px'} ${lane.col};${isAccent ? 'border-color:#ffffff;' : ''}`
            : '';
          return `<button type="button" data-daw-drum="${lane.drumType}" data-daw-midi="${lane.midi}" data-daw-step="${gStep}" data-daw-col="${i}" class="daw-cell h-5 rounded ${i % 4 === 0 ? 'daw-beat' : ''}" style="${style}" aria-label="${lane.label} step ${i + 1}"></button>`;
        }).join('');

        rowsHtml += `
          <div class="flex items-center gap-1.5">
            <button type="button" data-daw-preview-drum="${lane.drumType}" data-daw-preview-midi="${lane.midi}" class="w-16 shrink-0 flex items-center justify-end gap-1.5 pr-1.5 py-0.5 rounded hover:bg-white/10 font-mono text-[10px] text-slate-200">
              <span>${lane.label}</span>
              <span class="w-1.5 h-3 rounded-full" style="background:${lane.col}"></span>
            </button>
            <div class="flex-1 gap-0.5" style="display:grid;grid-template-columns:repeat(16,minmax(0,1fr));">${pads}</div>
          </div>
        `;
      });
    } else {
      const [lo, hi] = PITCH_RANGES[activeStem] || [48, 72];
      const pitches = [];
      for (let m = hi; m >= lo; m--) {
        if (scaleOnly && !isInCurrentScale(m)) continue;
        pitches.push(m);
      }

      pitches.forEach(m => {
        const inScale = isInCurrentScale(m);
        const isRoot = ((m % 12) === (state.keyRoot || 0));
        const black = isBlackKey(m);
        const noteName = midiToNoteName(m);

        // Compute coverage map across the 16 visible steps for this pitch
        const starts = new Map();
        const tails = new Set();
        (cp.notes || []).forEach(n => {
          if (n.midi !== m) return;
          if (n.step >= stepOffset && n.step < stepOffset + 16) {
            const local = n.step - stepOffset;
            starts.set(local, n);
            const span = Math.max(1, Math.min(16 - local, Math.round(n.dur || 1)));
            for (let k = 1; k < span; k++) tails.add(local + k);
          }
        });

        const cells = Array.from({ length: 16 }, (_, i) => {
          const gStep = stepOffset + i;
          const hit = starts.get(i);
          const isTail = !hit && tails.has(i);
          let style = '';
          if (hit) {
            style = `background:${stemCol};opacity:0.95;box-shadow:0 0 6px ${stemCol}aa;border-color:#ffffff88;`;
          } else if (isTail) {
            style = `background:${stemCol};opacity:0.42;border-color:${stemCol}55;`;
          } else if (isRoot) {
            style = 'background:rgba(56,189,248,0.11);';
          } else if (!inScale) {
            style = 'background:rgba(0,0,0,0.38);';
          }
          return `<button type="button" data-daw-note-midi="${m}" data-daw-step="${gStep}" data-daw-col="${i}" class="daw-cell h-5 rounded ${i % 4 === 0 ? 'daw-beat' : ''}" style="${style}" aria-label="${noteName} step ${i + 1}"></button>`;
        }).join('');

        const keyBg = isRoot
          ? 'bg-sky-500/30 text-sky-100 border-sky-400/50 font-bold'
          : (black ? 'bg-slate-900 text-slate-300 border-white/10' : 'bg-slate-200/90 text-slate-950 border-white/20 font-semibold');

        rowsHtml += `
          <div class="flex items-center gap-1.5">
            <button type="button" data-daw-preview-midi="${m}" class="w-16 shrink-0 px-1.5 py-0.5 rounded border text-right font-mono text-[10px] leading-4 hover:brightness-110 transition ${keyBg}">
              ${noteName}
            </button>
            <div class="flex-1 gap-0.5" style="display:grid;grid-template-columns:repeat(16,minmax(0,1fr));">${cells}</div>
          </div>
        `;
      });
    }

    grid.innerHTML = rowsHtml;
    lastPlayheadStep = -1;
  }

  function renderAll() {
    renderStemPills();
    renderToolbar();
    renderGrid();
  }

  function handleGridClick(e, isAccent) {
    const previewBtn = e.target.closest('[data-daw-preview-midi]');
    if (previewBtn) {
      const midi = parseInt(previewBtn.dataset.dawPreviewMidi, 10);
      const drumType = previewBtn.dataset.dawPreviewDrum || null;
      AudioEngine.auditionNote(activeStem, midi, drumType);
      return;
    }

    const drumCell = e.target.closest('[data-daw-drum]');
    if (drumCell) {
      const drumType = drumCell.dataset.dawDrum;
      const midi = parseInt(drumCell.dataset.dawMidi, 10);
      const gStep = parseInt(drumCell.dataset.dawStep, 10);
      const cp = getPattern();
      const idx = cp.notes.findIndex(n => n.step === gStep && (n.drumType === drumType || n.midi === midi));
      if (idx !== -1) {
        if (isAccent && cp.notes[idx].vel < 0.96) {
          cp.notes[idx].vel = 1.0;
          AudioEngine.auditionNote(activeStem, midi, drumType);
        } else {
          cp.notes.splice(idx, 1);
        }
      } else {
        cp.notes.push({ step: gStep, midi, dur: 1, vel: isAccent ? 1.0 : 0.84, drumType });
        cp.enabled = true;
        AudioEngine.auditionNote(activeStem, midi, drumType);
      }
      if (draft) {
        draft.dirtyStems.add(activeStem);
      } else {
        hooks.onStateMutated();
      }
      renderAll();
      return;
    }

    const noteCell = e.target.closest('[data-daw-note-midi]');
    if (noteCell) {
      const midi = parseInt(noteCell.dataset.dawNoteMidi, 10);
      const gStep = parseInt(noteCell.dataset.dawStep, 10);
      const cp = getPattern();
      const idx = cp.notes.findIndex(n => n.step === gStep && n.midi === midi);
      if (idx !== -1) {
        cp.notes.splice(idx, 1);
      } else {
        cp.notes.push({ step: gStep, midi, dur: noteLen, vel: 0.86 });
        cp.enabled = true;
        AudioEngine.auditionNote(activeStem, midi, null);
      }
      if (draft) {
        draft.dirtyStems.add(activeStem);
      } else {
        hooks.onStateMutated();
      }
      renderAll();
    }
  }

  function updatePlayheadLoop() {
    requestAnimationFrame(updatePlayheadLoop);
    if (document.hidden) return;
    const panel = document.getElementById('tab-daw');
    if (!panel || panel.classList.contains('hidden')) return;

    const playing = AudioEngine.isPlaying();
    const ph = MidiState.getPlayhead();
    const cp = getPattern();
    const activeBarMatches = cp.bars === 1 || (ph.bar % 2 === activeBarPage);
    const col = (playing && activeBarMatches) ? ph.step : -1;
    if (col === lastPlayheadStep) return;

    const grid = document.getElementById('dawGridContainer');
    if (!grid) return;
    if (lastPlayheadStep >= 0) {
      grid.querySelectorAll(`[data-daw-col="${lastPlayheadStep}"]`).forEach(el => el.classList.remove('daw-playhead'));
    }
    if (col >= 0) {
      grid.querySelectorAll(`[data-daw-col="${col}"]`).forEach(el => el.classList.add('daw-playhead'));
    }
    lastPlayheadStep = col;
  }

  function bindEvents() {
    const grid = document.getElementById('dawGridContainer');
    if (grid) {
      grid.addEventListener('click', (e) => handleGridClick(e, e.shiftKey));
      grid.addEventListener('contextmenu', (e) => {
        if (e.target.closest('[data-daw-drum]')) {
          e.preventDefault();
          handleGridClick(e, true);
        }
      });
    }

    document.getElementById('dawModeBtn')?.addEventListener('click', () => {
      if (draft) {
        hooks.onToast('Editing offline draft — click "Push to Live" to apply or "Discard" to exit draft');
        return;
      }
      const cp = getPattern();
      cp.enabled = !cp.enabled;
      if (!cp.enabled) cp.locked = false;
      renderAll();
      hooks.onStateMutated();
      hooks.onToast(`${activeStem.toUpperCase()}: ${cp.enabled ? 'Custom DIY pattern' : 'Auto (AI/Generative)'}`);
    });

    document.getElementById('dawLockBtn')?.addEventListener('click', () => {
      if (draft) return;
      const cp = ensureCustomPattern(activeStem);
      if (cp.enabled && cp.locked) {
        cp.locked = false;
        cp.enabled = false;
        hooks.onToast(`Unlocked ${activeStem.toUpperCase()} — returned to generator`);
      } else {
        if (!cp.notes || !cp.notes.length) {
          state.customPatterns[activeStem] = captureGenerativePattern(activeStem, cp.bars);
        }
        state.customPatterns[activeStem].enabled = true;
        state.customPatterns[activeStem].locked = true;
        hooks.onToast(`Locked ${activeStem.toUpperCase()} pattern against Mutate & Evolution`);
      }
      renderAll();
      hooks.onStateMutated();
    });

    document.getElementById('dawSnapshotAllBtn')?.addEventListener('click', () => {
      snapshotToDaw({ openTab: false });
    });

    document.getElementById('dawPushLiveBtn')?.addEventListener('click', () => {
      pushDraftToLive({ lock: true, forceAll: false });
    });

    document.getElementById('dawPushAllLiveBtn')?.addEventListener('click', () => {
      pushDraftToLive({ lock: true, forceAll: true });
    });

    document.getElementById('dawDiscardDraftBtn')?.addEventListener('click', discardDraft);

    document.getElementById('dawCaptureBtn')?.addEventListener('click', () => {
      const cur = getPattern();
      const captured = captureGenerativePattern(activeStem, cur.bars);
      if (draft && draft.patterns) {
        draft.patterns[activeStem] = captured;
        draft.dirtyStems.add(activeStem);
        renderAll();
        hooks.onToast(`Captured ${captured.notes.length} notes into ${activeStem.toUpperCase()} draft`);
      } else {
        state.customPatterns[activeStem] = captured;
        renderAll();
        hooks.onStateMutated();
        hooks.onToast(`Captured ${captured.notes.length} notes from AI into ${activeStem.toUpperCase()}!`);
      }
    });

    document.getElementById('dawClearBtn')?.addEventListener('click', () => {
      const cp = getPattern();
      cp.notes = [];
      if (draft) draft.dirtyStems.add(activeStem);
      else hooks.onStateMutated();
      renderAll();
      hooks.onToast(`Cleared ${activeStem.toUpperCase()} notes`);
    });

    document.getElementById('dawBarsBtn')?.addEventListener('click', () => {
      const cp = getPattern();
      cp.bars = cp.bars === 2 ? 1 : 2;
      if (cp.bars === 1) activeBarPage = 0;
      if (draft) draft.dirtyStems.add(activeStem);
      else hooks.onStateMutated();
      renderAll();
    });

    document.getElementById('dawPageBar1')?.addEventListener('click', () => { activeBarPage = 0; renderAll(); });
    document.getElementById('dawPageBar2')?.addEventListener('click', () => { activeBarPage = 1; renderAll(); });

    document.getElementById('dawScaleOnlyToggle')?.addEventListener('change', (e) => {
      scaleOnly = e.target.checked;
      renderGrid();
    });

    document.getElementById('dawNoteLenSelect')?.addEventListener('change', (e) => {
      noteLen = parseInt(e.target.value, 10) || 2;
    });
  }

  function init() {
    bindEvents();
    renderAll();
    requestAnimationFrame(updatePlayheadLoop);
  }

  return { setHooks, init, refresh: renderAll, snapshotToDaw, pushDraftToLive, discardDraft, getDraftSummary };
})();
