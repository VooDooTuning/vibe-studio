import {
  clamp, SCALES, STEM_COLORS, midiToNoteName, state,
  ensureCustomPattern, captureGenerativePattern, captureFullSnapshot
} from './state.js?v=2.13.0';
import { AudioEngine } from './audio-engine.js?v=2.13.0';
import { MidiState } from './midi-viz.js?v=2.13.0';

// =========================================================================
// DIY DAW STUDIO — DRUM SEQUENCER, PIANO ROLL, PROBABILITY, RATCHETS & POLYMETER (v2.12.0)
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
  let selectedKey = null; // { stem, step, midi, drumType } for Step Inspector (prob / ratchet / vel)
  // Isolated DAW Draft for MIDI -> DAW -> Live round-trip (editing draft never disturbs live playback)
  let draft = null; // { vibeName, seed, progression, section, capturedAt, patterns: { stem -> pattern }, dirtyStems: Set }

  function getPatternLength(cp) {
    const fallback = (cp && cp.bars === 2) ? 32 : 16;
    return clamp(Math.round((cp && cp.steps) || fallback), 4, 32, fallback);
  }

  function findSelectedNote(cp) {
    if (!selectedKey || selectedKey.stem !== activeStem || !cp || !Array.isArray(cp.notes)) return null;
    return cp.notes.find(n =>
      n.step === selectedKey.step &&
      (selectedKey.drumType ? (n.drumType === selectedKey.drumType || n.midi === selectedKey.midi) : n.midi === selectedKey.midi)
    ) || null;
  }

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

    const patLen = getPatternLength(cp);
    const barsBtn = document.getElementById('dawBarsBtn');
    if (barsBtn) barsBtn.textContent = patLen > 16 ? '2 Bars' : '1 Bar';

    const stepsSel = document.getElementById('dawStepsSelect');
    if (stepsSel) {
      if (!Array.from(stepsSel.options).some(o => Number(o.value) === patLen)) {
        const opt = document.createElement('option');
        opt.value = String(patLen);
        opt.textContent = `${patLen} steps`;
        stepsSel.appendChild(opt);
      }
      stepsSel.value = String(patLen);
    }

    const pageWrap = document.getElementById('dawBarPageWrap');
    if (pageWrap) {
      pageWrap.classList.toggle('hidden', patLen <= 16);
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

    // Step Inspector (Per-step Probability, Ratchets 1x-4x, Velocity)
    const insp = document.getElementById('dawStepInspector');
    const selNote = findSelectedNote(cp);
    if (insp) {
      insp.classList.toggle('hidden', !selNote);
      if (selNote) {
        const lbl = document.getElementById('dawInspLabel');
        const probSlider = document.getElementById('dawInspProb');
        const probVal = document.getElementById('dawInspProbVal');
        const velSlider = document.getElementById('dawInspVel');
        const velVal = document.getElementById('dawInspVelVal');
        const p = clamp(selNote.prob ?? 1, 0.05, 1, 1);
        const r = [1, 2, 3, 4].includes(Number(selNote.ratchet)) ? Number(selNote.ratchet) : 1;
        const v = clamp(selNote.vel ?? 0.85, 0.2, 1.0, 0.85);
        if (lbl) lbl.textContent = `${isDrum ? (selNote.drumType || 'HIT').toUpperCase() : midiToNoteName(selNote.midi)} • Step ${selNote.step + 1}/${patLen}`;
        if (probSlider) probSlider.value = String(Math.round(p * 100));
        if (probVal) probVal.textContent = `${Math.round(p * 100)}%`;
        if (velSlider) velSlider.value = String(Math.round(v * 100));
        if (velVal) velVal.textContent = `${Math.round(v * 100)}%`;
        insp.querySelectorAll('[data-daw-ratchet]').forEach(btn => {
          const bv = Number(btn.dataset.dawRatchet);
          btn.className = 'px-1.5 py-0.5 rounded font-mono text-[10px] border transition ' + (bv === r
            ? 'bg-fuchsia-500/35 border-fuchsia-400/60 text-fuchsia-100 font-semibold'
            : 'bg-black/40 border-white/10 text-slate-300 hover:bg-white/10');
        });
      }
    }

    const hint = document.getElementById('dawGridHint');
    if (hint) {
      const noteCount = (cp.notes || []).length;
      const prefix = draft ? '[DRAFT] ' : (isLocked ? '[LOCKED] ' : '');
      const polyTag = patLen !== 16 && patLen !== 32 ? ` • POLY ${patLen}st` : ` • ${patLen}st`;
      hint.textContent = isDrum
        ? `${prefix}DRUM SEQUENCER${polyTag} • ${noteCount} hits • Right-click/Alt: Ratchet & Inspect`
        : `${prefix}PIANO ROLL${polyTag} • ${noteCount} notes • Right-click/Alt: Ratchet & Inspect`;
    }
  }

  function renderGrid() {
    const grid = document.getElementById('dawGridContainer');
    if (!grid) return;
    const cp = getPattern();
    const patLen = getPatternLength(cp);
    const stepOffset = activeBarPage * 16;
    const stemCol = STEM_COLORS[activeStem] || '#38bdf8';

    // Step numbers header
    const headerCells = Array.from({ length: 16 }, (_, i) => {
      const gStep = stepOffset + i;
      const inLoop = gStep < patLen;
      const isBeat = i % 4 === 0;
      const lbl = isBeat ? String(Math.floor(i / 4) + 1) : '·';
      return `<div data-daw-col="${i}" class="daw-col-head text-center font-mono text-[9px] py-0.5 rounded ${inLoop ? (isBeat ? 'text-sky-300 font-semibold' : 'text-slate-500') : 'text-slate-700 opacity-35'}">${lbl}</div>`;
    }).join('');

    let rowsHtml = `
      <div class="flex items-center gap-1.5 pb-1 border-b border-white/10 sticky top-0 bg-slate-950/95 z-10">
        <div class="w-16 shrink-0 font-mono text-[9px] text-slate-400 text-right pr-1.5">BAR ${activeBarPage + 1}</div>
        <div class="flex-1 gap-0.5" style="display:grid;grid-template-columns:repeat(16,minmax(0,1fr));">${headerCells}</div>
      </div>
    `;

    const selNote = findSelectedNote(cp);
    if (isDrumStem(activeStem)) {
      DRUM_LANES.forEach(lane => {
        const pads = Array.from({ length: 16 }, (_, i) => {
          const gStep = stepOffset + i;
          const inLoop = gStep < patLen;
          const hit = (cp.notes || []).find(n => n.step === gStep && (n.drumType === lane.drumType || n.midi === lane.midi));
          const isAccent = hit && hit.vel >= 0.96;
          const prob = hit ? clamp(hit.prob ?? 1, 0.05, 1, 1) : 1;
          const ratch = hit && [2, 3, 4].includes(Number(hit.ratchet)) ? Number(hit.ratchet) : 1;
          const isSel = Boolean(hit && selNote && hit === selNote);
          let style = '';
          if (!inLoop) {
            style = 'opacity:0.18;pointer-events:none;background:rgba(15,23,42,0.4);';
          } else if (hit) {
            const op = (0.35 + prob * (isAccent ? 0.65 : 0.50)).toFixed(2);
            const bStyle = prob < 0.99 ? 'border-style:dashed;' : '';
            const selRing = isSel ? 'outline:1.5px solid #38bdf8;outline-offset:1px;' : '';
            style = `background:${lane.col};opacity:${op};box-shadow:0 0 ${isAccent ? '9px' : '4px'} ${lane.col};${isAccent ? 'border-color:#ffffff;' : ''}${bStyle}${selRing}`;
          }
          const badge = (inLoop && hit)
            ? (ratch > 1 ? `<span class="text-[8px] font-mono font-bold text-slate-950 leading-none">${ratch}×</span>`
              : (prob < 0.99 ? `<span class="text-[7px] font-mono font-bold text-slate-950 leading-none">${Math.round(prob * 100)}</span>` : ''))
            : '';
          return `<button type="button" data-daw-drum="${lane.drumType}" data-daw-midi="${lane.midi}" data-daw-step="${gStep}" data-daw-col="${i}" class="daw-cell h-5 rounded flex items-center justify-center ${i % 4 === 0 ? 'daw-beat' : ''}" style="${style}" aria-label="${lane.label} step ${i + 1}">${badge}</button>`;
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

        const starts = new Map();
        const tails = new Set();
        (cp.notes || []).forEach(n => {
          if (n.midi !== m) return;
          if (n.step >= stepOffset && n.step < stepOffset + 16 && n.step < patLen) {
            const local = n.step - stepOffset;
            starts.set(local, n);
            const maxSpan = Math.min(16 - local, patLen - n.step);
            const span = Math.max(1, Math.min(maxSpan, Math.round(n.dur || 1)));
            for (let k = 1; k < span; k++) tails.add(local + k);
          }
        });

        const cells = Array.from({ length: 16 }, (_, i) => {
          const gStep = stepOffset + i;
          const inLoop = gStep < patLen;
          const hit = starts.get(i);
          const isTail = !hit && tails.has(i);
          const prob = hit ? clamp(hit.prob ?? 1, 0.05, 1, 1) : 1;
          const ratch = hit && [2, 3, 4].includes(Number(hit.ratchet)) ? Number(hit.ratchet) : 1;
          const isSel = Boolean(hit && selNote && hit === selNote);
          let style = '';
          if (!inLoop) {
            style = 'opacity:0.18;pointer-events:none;background:rgba(15,23,42,0.4);';
          } else if (hit) {
            const op = (0.40 + prob * 0.55).toFixed(2);
            const bStyle = prob < 0.99 ? 'border-style:dashed;' : '';
            const selRing = isSel ? 'outline:1.5px solid #f0abfc;outline-offset:1px;' : '';
            style = `background:${stemCol};opacity:${op};box-shadow:0 0 6px ${stemCol}aa;border-color:#ffffff88;${bStyle}${selRing}`;
          } else if (isTail) {
            style = `background:${stemCol};opacity:0.42;border-color:${stemCol}55;`;
          } else if (isRoot) {
            style = 'background:rgba(56,189,248,0.11);';
          } else if (!inScale) {
            style = 'background:rgba(0,0,0,0.38);';
          }
          const badge = (inLoop && hit)
            ? (ratch > 1 ? `<span class="text-[8px] font-mono font-bold text-slate-950 leading-none">${ratch}×</span>`
              : (prob < 0.99 ? `<span class="text-[7px] font-mono font-bold text-slate-950 leading-none">${Math.round(prob * 100)}</span>` : ''))
            : '';
          return `<button type="button" data-daw-note-midi="${m}" data-daw-step="${gStep}" data-daw-col="${i}" class="daw-cell h-5 rounded flex items-center justify-center ${i % 4 === 0 ? 'daw-beat' : ''}" style="${style}" aria-label="${noteName} step ${i + 1}">${badge}</button>`;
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

  function handleGridClick(e, isAccent, isInspectMode) {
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
      if (isInspectMode) {
        if (idx === -1) {
          cp.notes.push({ step: gStep, midi, dur: 1, vel: 0.88, prob: 1, ratchet: 2, drumType });
          cp.enabled = true;
        } else {
          const curR = [1, 2, 3, 4].includes(Number(cp.notes[idx].ratchet)) ? Number(cp.notes[idx].ratchet) : 1;
          cp.notes[idx].ratchet = curR >= 4 ? 1 : (curR + 1);
        }
        selectedKey = { stem: activeStem, step: gStep, midi, drumType };
        AudioEngine.auditionNote(activeStem, midi, drumType);
      } else if (idx !== -1) {
        if (isAccent && cp.notes[idx].vel < 0.96) {
          cp.notes[idx].vel = 1.0;
          selectedKey = { stem: activeStem, step: gStep, midi, drumType };
          AudioEngine.auditionNote(activeStem, midi, drumType);
        } else {
          cp.notes.splice(idx, 1);
          if (selectedKey && selectedKey.step === gStep && selectedKey.drumType === drumType) selectedKey = null;
        }
      } else {
        cp.notes.push({ step: gStep, midi, dur: 1, vel: isAccent ? 1.0 : 0.84, prob: 1, ratchet: 1, drumType });
        cp.enabled = true;
        selectedKey = { stem: activeStem, step: gStep, midi, drumType };
        AudioEngine.auditionNote(activeStem, midi, drumType);
      }
      if (draft) draft.dirtyStems.add(activeStem);
      else hooks.onStateMutated();
      renderAll();
      return;
    }

    const noteCell = e.target.closest('[data-daw-note-midi]');
    if (noteCell) {
      const midi = parseInt(noteCell.dataset.dawNoteMidi, 10);
      const gStep = parseInt(noteCell.dataset.dawStep, 10);
      const cp = getPattern();
      const idx = cp.notes.findIndex(n => n.step === gStep && n.midi === midi);
      if (isInspectMode) {
        if (idx === -1) {
          cp.notes.push({ step: gStep, midi, dur: noteLen, vel: 0.86, prob: 1, ratchet: 2 });
          cp.enabled = true;
        } else {
          const curR = [1, 2, 3, 4].includes(Number(cp.notes[idx].ratchet)) ? Number(cp.notes[idx].ratchet) : 1;
          cp.notes[idx].ratchet = curR >= 4 ? 1 : (curR + 1);
        }
        selectedKey = { stem: activeStem, step: gStep, midi, drumType: null };
        AudioEngine.auditionNote(activeStem, midi, null);
      } else if (idx !== -1) {
        cp.notes.splice(idx, 1);
        if (selectedKey && selectedKey.step === gStep && selectedKey.midi === midi) selectedKey = null;
      } else {
        cp.notes.push({ step: gStep, midi, dur: noteLen, vel: 0.86, prob: 1, ratchet: 1 });
        cp.enabled = true;
        selectedKey = { stem: activeStem, step: gStep, midi, drumType: null };
        AudioEngine.auditionNote(activeStem, midi, null);
      }
      if (draft) draft.dirtyStems.add(activeStem);
      else hooks.onStateMutated();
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
    const patLen = getPatternLength(cp);
    const polyStep = (ph.totalSteps !== undefined ? ph.totalSteps : (ph.bar * 16 + ph.step)) % patLen;
    const stepOffset = activeBarPage * 16;
    const col = (playing && polyStep >= stepOffset && polyStep < stepOffset + 16) ? (polyStep - stepOffset) : -1;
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
      grid.addEventListener('click', (e) => handleGridClick(e, e.shiftKey, e.altKey));
      grid.addEventListener('contextmenu', (e) => {
        if (e.target.closest('[data-daw-drum]') || e.target.closest('[data-daw-note-midi]')) {
          e.preventDefault();
          handleGridClick(e, false, true);
        }
      });
    }

    // Step Inspector controls (Probability, Ratchets, Velocity)
    document.getElementById('dawInspProb')?.addEventListener('input', (e) => {
      const cp = getPattern();
      const note = findSelectedNote(cp);
      if (!note) return;
      note.prob = clamp(parseInt(e.target.value, 10) / 100, 0.05, 1, 1);
      const valEl = document.getElementById('dawInspProbVal');
      if (valEl) valEl.textContent = `${Math.round(note.prob * 100)}%`;
      if (draft) draft.dirtyStems.add(activeStem); else hooks.onStateMutated();
      renderGrid();
    });

    document.getElementById('dawInspVel')?.addEventListener('input', (e) => {
      const cp = getPattern();
      const note = findSelectedNote(cp);
      if (!note) return;
      note.vel = clamp(parseInt(e.target.value, 10) / 100, 0.2, 1.0, 0.85);
      const valEl = document.getElementById('dawInspVelVal');
      if (valEl) valEl.textContent = `${Math.round(note.vel * 100)}%`;
      if (draft) draft.dirtyStems.add(activeStem); else hooks.onStateMutated();
      renderGrid();
    });

    document.getElementById('dawStepInspector')?.addEventListener('click', (e) => {
      const rBtn = e.target.closest('[data-daw-ratchet]');
      if (!rBtn) return;
      const cp = getPattern();
      const note = findSelectedNote(cp);
      if (!note) return;
      note.ratchet = [1, 2, 3, 4].includes(Number(rBtn.dataset.dawRatchet)) ? Number(rBtn.dataset.dawRatchet) : 1;
      if (draft) draft.dirtyStems.add(activeStem); else hooks.onStateMutated();
      renderAll();
    });

    document.getElementById('dawStepsSelect')?.addEventListener('change', (e) => {
      const cp = getPattern();
      const steps = clamp(parseInt(e.target.value, 10), 4, 32, 16);
      cp.steps = steps;
      cp.bars = steps > 16 ? 2 : 1;
      if (cp.bars === 1) activeBarPage = 0;
      if (draft) draft.dirtyStems.add(activeStem); else hooks.onStateMutated();
      renderAll();
      hooks.onToast(`${activeStem.toUpperCase()} loop length: ${steps} steps${steps !== 16 && steps !== 32 ? ' (Polymeter)' : ''}`);
    });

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
      const patLen = getPatternLength(cp);
      cp.bars = patLen > 16 ? 1 : 2;
      cp.steps = cp.bars * 16;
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
