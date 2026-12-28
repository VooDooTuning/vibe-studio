import { clamp, midiToNoteName, STEM_COLORS, state } from './state.js?v=2.12.2';

// =========================================================================
// 3. REAL-TIME MIDI EVENT RING BUFFER & 16-STEP MATRIX STATE
// =========================================================================
export const MidiState = (() => {
  const STEMS = ['drums', 'bass', 'chords', 'lead', 'arp', 'bells', 'choir', 'perc', 'atmo'];
  const MAX_EVENTS = 640;
  const events = [];
  const matrix = {};
  const lastNoteName = {};
  let currentStep = 0, currentBar = 0, currentTotalSteps = 0;

  function resetMatrix() {
    STEMS.forEach(s => {
      matrix[s] = new Float32Array(16);
      if (!lastNoteName[s]) lastNoteName[s] = '—';
    });
  }
  resetMatrix();

  function clearBarMatrix() { STEMS.forEach(s => matrix[s].fill(0)); }

  function record(stem, midi, vel, time, dur, step, bar, drumType, noteName) {
    events.push({
      stem, midi, vel: clamp(vel, 0.1, 1, 0.7),
      time, dur: Math.max(0.05, dur),
      step, bar, drumType: drumType || null,
      noteName: noteName || midiToNoteName(midi)
    });
    if (events.length > MAX_EVENTS) events.shift();
    if (matrix[stem] && step >= 0 && step < 16) {
      matrix[stem][step] = Math.max(matrix[stem][step], clamp(vel, 0.25, 1, 0.75));
    }
    if (noteName) lastNoteName[stem] = noteName;
  }

  function setPlayhead(st, bar, totalSteps) {
    if (st === 0 && currentStep !== 0) clearBarMatrix();
    currentStep = st;
    currentBar = bar;
    if (totalSteps !== undefined) currentTotalSteps = totalSteps;
  }

  return { STEMS, events, matrix, lastNoteName, record, setPlayhead, getPlayhead: () => ({ step: currentStep, bar: currentBar, totalSteps: currentTotalSteps }) };
})();

// =========================================================================
// 5. COMBO MIDI VISUALIZER (PIANO ROLL + 16-STEP MATRIX + PINNED HUD)
// =========================================================================
export const MidiVisualizer = (() => {
  let hooks = {
    isPlaying: () => false,
    getClockTime: () => 0,
    syncParams: () => {},
    onSyncUI: () => {}
  };

  function setHooks(next) {
    hooks = Object.assign(hooks, next || {});
  }

  let mode = 'piano';
  let hudPinned = false;
  let zoomBars = 2; // 2-bar or 4-bar window
  let isolatedStem = null; // null = all stems shown
  const STEM_LABELS = {
    drums: 'DRUMS', bass: 'BASS', chords: 'CHORDS', lead: 'LEAD',
    arp: 'ARP', bells: 'BELLS', choir: 'CHOIR', perc: 'PERC', atmo: 'ATMO'
  };
  const DRUM_LANES = [
    { key: 'kick', label: 'KICK', col: '#38bdf8' },
    { key: 'snare', label: 'SNR', col: '#a855f7' },
    { key: 'hat', label: 'HAT', col: '#22d3ee' },
    { key: 'perc', label: 'PERC', col: '#fb7185' },
    { key: 'cowbell', label: 'CWBL', col: '#f59e0b' }
  ];

  function buildFilterPills() {
    const wrap = document.getElementById('stemFilterPills');
    if (!wrap) return;
    wrap.innerHTML = '';
    ['bass', 'chords', 'lead', 'arp', 'bells', 'choir'].forEach(stem => {
      const btn = document.createElement('button');
      btn.dataset.filterStem = stem;
      btn.className = 'px-1.5 py-0.5 rounded-md text-[9px] font-mono border transition flex items-center gap-1';
      btn.innerHTML = `<span class="w-1.5 h-1.5 rounded-full" style="background:${STEM_COLORS[stem]}"></span><span>${STEM_LABELS[stem]}</span>`;
      btn.addEventListener('click', () => {
        isolatedStem = (isolatedStem === stem) ? null : stem;
        updateFilterPillsUI();
      });
      wrap.appendChild(btn);
    });
    updateFilterPillsUI();
  }

  function updateFilterPillsUI() {
    document.querySelectorAll('[data-filter-stem]').forEach(btn => {
      const s = btn.dataset.filterStem;
      const active = !isolatedStem || isolatedStem === s;
      btn.style.borderColor = isolatedStem === s ? STEM_COLORS[s] : 'rgba(255,255,255,0.12)';
      btn.style.background = isolatedStem === s ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.35)';
      btn.style.opacity = active ? '1' : '0.38';
      btn.style.color = active ? '#f1f5f9' : '#94a3b8';
    });
  }

  function buildMatrixDOM(containerId, compact) {
    const root = document.getElementById(containerId);
    if (!root) return;
    root.innerHTML = '';
    MidiState.STEMS.forEach(stem => {
      const row = document.createElement('div');
      row.className = 'flex items-center gap-1.5';
      const color = STEM_COLORS[stem];
      const padsHtml = Array.from({ length: 16 }, (_, i) =>
        `<div data-mstem="${stem}" data-mstep="${i}" class="step-pad flex-1 ${i % 4 === 0 ? 'beat-start' : ''}"></div>`
      ).join('');

      row.innerHTML = `
        <div class="flex items-center gap-1 shrink-0 ${compact ? 'w-16' : 'w-28'}">
          <span class="w-1.5 h-3.5 rounded-full shrink-0" style="background:${color}"></span>
          <span class="font-mono text-[10px] text-slate-200 truncate flex-1">${STEM_LABELS[stem]}</span>
          ${compact ? '' : `
            <button data-mmute="${stem}" class="w-4 h-4 rounded text-[9px] font-bold bg-white/10 text-slate-300 hover:bg-white/20">M</button>
            <button data-msolo="${stem}" class="w-4 h-4 rounded text-[9px] font-bold bg-white/10 text-slate-300 hover:bg-white/20">S</button>
          `}
        </div>
        <div class="flex-1 gap-0.5" style="display:grid;grid-template-columns:repeat(16,minmax(0,1fr));">${padsHtml}</div>
        <span data-mlabel="${stem}" class="font-mono text-[10px] text-right shrink-0 w-12 px-1 py-0.5 rounded bg-black/40 border border-white/5 text-cyan-300 truncate">—</span>
      `;
      root.appendChild(row);
    });

    if (!compact) {
      root.addEventListener('click', e => {
        const m = e.target?.dataset?.mmute;
        const s = e.target?.dataset?.msolo;
        if (m) { state[m].mute = !state[m].mute; hooks.syncParams(); hooks.onSyncUI(); }
        else if (s) { state.soloStem = (state.soloStem === s) ? null : s; hooks.syncParams(); hooks.onSyncUI(); }
      });
    }
  }

  function updateMatrixDOM(containerId) {
    const root = document.getElementById(containerId);
    if (!root || root.classList.contains('hidden')) return;
    const ph = MidiState.getPlayhead();
    const playing = hooks.isPlaying();
    MidiState.STEMS.forEach(stem => {
      const col = STEM_COLORS[stem];
      const rowVals = MidiState.matrix[stem];
      const pads = root.querySelectorAll(`[data-mstem="${stem}"]`);
      for (let i = 0; i < pads.length; i++) {
        const v = rowVals[i];
        const el = pads[i];
        const isPh = playing && i === ph.step;
        el.classList.toggle('playhead', isPh);
        if (v > 0.05) {
          el.style.background = col;
          el.style.opacity = String(0.35 + v * 0.65);
          el.style.boxShadow = isPh ? `0 0 10px ${col}` : `0 0 4px ${col}66`;
        } else {
          el.style.background = 'rgba(255,255,255,0.05)';
          el.style.opacity = '1';
          el.style.boxShadow = isPh ? '0 0 8px rgba(34,211,238,0.55)' : 'none';
        }
      }
      const lbl = root.querySelector(`[data-mlabel="${stem}"]`);
      if (lbl) lbl.textContent = MidiState.lastNoteName[stem] || '—';
      const mBtn = root.querySelector(`[data-mmute="${stem}"]`);
      const sBtn = root.querySelector(`[data-msolo="${stem}"]`);
      if (mBtn) mBtn.className = 'w-4 h-4 rounded text-[9px] font-bold ' + (state[stem].mute ? 'bg-rose-500 text-white' : 'bg-white/10 text-slate-300');
      if (sBtn) sBtn.className = 'w-4 h-4 rounded text-[9px] font-bold ' + (state.soloStem === stem ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-300');
    });
  }

  function drawPianoRoll(canvas) {
    if (!canvas || canvas.offsetParent === null) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(120, Math.floor(canvas.clientWidth * dpr));
    const h = Math.max(80, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }

    const g = canvas.getContext('2d');
    g.clearRect(0, 0, w, h);

    const keyW = Math.round(44 * dpr);
    const drumH = Math.round(50 * dpr);
    const rollH = h - drumH;
    const rollW = w - keyW;
    const now = hooks.getClockTime();
    const beatSec = 60 / clamp(state.bpm, 40, 300, 100);
    const windowSec = beatSec * (zoomBars * 4);
    const playheadX = keyW + rollW * 0.72;

    g.fillStyle = 'rgba(5, 8, 16, 0.92)';
    g.fillRect(0, 0, w, h);

    const minMidi = 36, maxMidi = 84, span = maxMidi - minMidi;
    const rowH = rollH / span;

    // Subtle octave & pitch highlight rows
    for (let m = minMidi; m <= maxMidi; m++) {
      const y = rollH - ((m - minMidi + 1) * rowH);
      const pc = m % 12;
      if (pc === 0) {
        g.fillStyle = 'rgba(56, 189, 248, 0.12)';
        g.fillRect(keyW, y, rollW, Math.max(1, rowH));
      } else if (pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10) {
        g.fillStyle = 'rgba(0, 0, 0, 0.22)';
        g.fillRect(keyW, y, rollW, Math.max(1, rowH));
      }
    }

    // Vertical beat/bar grid lines (1.1, 1.2, 1.3, 1.4)
    const startBeat = Math.floor((now - windowSec * 0.72) / beatSec);
    const endBeat = Math.ceil((now + windowSec * 0.28) / beatSec);
    g.font = `${Math.round(9 * dpr)}px "JetBrains Mono", monospace`;
    for (let b = startBeat; b <= endBeat; b++) {
      const bt = b * beatSec;
      const x = playheadX + ((bt - now) / windowSec) * rollW;
      if (x < keyW || x > w) continue;
      const isBar = ((b % 4) + 4) % 4 === 0;
      g.strokeStyle = isBar ? 'rgba(148, 163, 184, 0.30)' : 'rgba(148, 163, 184, 0.11)';
      g.lineWidth = isBar ? dpr : Math.max(1, dpr * 0.5);
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke();
      if (b >= 0) {
        g.fillStyle = isBar ? 'rgba(226, 232, 240, 0.80)' : 'rgba(148, 163, 184, 0.45)';
        g.fillText(`${Math.floor(b / 4) + 1}.${(b % 4) + 1}`, x + 3 * dpr, 10 * dpr);
      }
    }

    // Dedicated Drum & Perc lane (5 sub-lanes: Kick, Snare, Hat, Perc, Cowbell)
    g.fillStyle = 'rgba(12, 18, 34, 0.86)';
    g.fillRect(0, rollH, w, drumH);
    g.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    g.lineWidth = dpr;
    g.beginPath(); g.moveTo(0, rollH); g.lineTo(w, rollH); g.stroke();

    const laneH = drumH / DRUM_LANES.length;
    g.font = `${Math.round(7.5 * dpr)}px "JetBrains Mono", monospace`;
    DRUM_LANES.forEach((ln, idx) => {
      const ly = rollH + idx * laneH;
      g.fillStyle = 'rgba(148, 163, 184, 0.72)';
      g.fillText(ln.label, 3 * dpr, ly + laneH * 0.78);
      if (idx > 0) {
        g.strokeStyle = 'rgba(255, 255, 255, 0.05)';
        g.beginPath(); g.moveTo(keyW, ly); g.lineTo(w, ly); g.stroke();
      }
    });

    // Draw scrolling MIDI notes & drum hits
    const evs = MidiState.events;
    for (let i = 0; i < evs.length; i++) {
      const ev = evs[i];
      const x1 = playheadX + ((ev.time - now) / windowSec) * rollW;
      const x2 = playheadX + ((ev.time + ev.dur - now) / windowSec) * rollW;
      if (x2 < keyW || x1 > w) continue;

      const isActive = (now >= ev.time && now <= ev.time + ev.dur);
      if (ev.stem === 'drums' || ev.stem === 'perc') {
        const laneIdx = DRUM_LANES.findIndex(l => l.key === ev.drumType);
        const idx = laneIdx !== -1 ? laneIdx : 3;
        const ln = DRUM_LANES[idx];
        const ly = rollH + idx * laneH + laneH * 0.2;
        const dw = Math.max(5 * dpr, Math.min(14 * dpr, x2 - x1));
        g.fillStyle = isActive ? '#ffffff' : ln.col;
        g.shadowColor = ln.col; g.shadowBlur = (isActive ? 10 : 5) * dpr;
        g.fillRect(Math.max(keyW, x1), ly, dw, Math.max(3 * dpr, laneH * 0.6));
        g.shadowBlur = 0;
      } else if (ev.stem !== 'atmo') {
        const dimmed = isolatedStem && isolatedStem !== ev.stem;
        const col = STEM_COLORS[ev.stem] || '#38bdf8';
        const clampedM = clamp(ev.midi, minMidi, maxMidi - 1, 60);
        const y = rollH - ((clampedM - minMidi + 1) * rowH);
        const nw = Math.max(5 * dpr, x2 - x1);
        const nh = Math.max(4 * dpr, rowH * 1.15);
        g.globalAlpha = dimmed ? 0.16 : (isActive ? 1.0 : 0.85);
        g.fillStyle = isActive ? '#ffffff' : col;
        g.shadowColor = col; g.shadowBlur = (isActive ? 12 : 6) * dpr;
        g.beginPath();
        if (g.roundRect) g.roundRect(Math.max(keyW, x1), y, nw, nh, 2.5 * dpr);
        else g.rect(Math.max(keyW, x1), y, nw, nh);
        g.fill();
        g.shadowBlur = 0;
        g.globalAlpha = 1.0;
      }
    }

    // Crisp legible piano keys on left edge
    g.fillStyle = '#0b1120';
    g.fillRect(0, 0, keyW, rollH);
    const labelFontPx = Math.max(9, Math.round(9.5 * dpr));
    g.font = `600 ${labelFontPx}px "JetBrains Mono", monospace`;
    for (let m = minMidi; m < maxMidi; m++) {
      const y = rollH - ((m - minMidi + 1) * rowH);
      const pc = m % 12;
      const isBlack = pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
      g.fillStyle = isBlack ? '#1e293b' : (pc === 0 ? '#bae6fd' : '#e2e8f0');
      g.fillRect(0, y, isBlack ? keyW * 0.58 : keyW - 1, Math.max(1.5, rowH - 0.5));
      if (pc === 0) {
        g.fillStyle = '#0f172a';
        const octLabel = 'C' + (Math.floor(m / 12) - 1);
        g.fillText(octLabel, 4 * dpr, y + Math.max(rowH * 0.85, labelFontPx * 0.75));
      }
    }
    g.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    g.lineWidth = dpr;
    g.beginPath(); g.moveTo(keyW, 0); g.lineTo(keyW, rollH); g.stroke();

    // Glowing cyan vertical playhead
    g.strokeStyle = '#22d3ee';
    g.lineWidth = 2 * dpr;
    g.shadowColor = '#22d3ee'; g.shadowBlur = 10 * dpr;
    g.beginPath(); g.moveTo(playheadX, 0); g.lineTo(playheadX, h); g.stroke();
    g.shadowBlur = 0;
  }

  function setMode(nextMode) {
    mode = nextMode === 'matrix' ? 'matrix' : 'piano';
    const isMat = mode === 'matrix';
    document.getElementById('midiPianoWrap').classList.toggle('hidden', isMat);
    document.getElementById('midiMatrixWrap').classList.toggle('hidden', !isMat);
    document.getElementById('midiModePiano').className = 'px-2.5 py-1 rounded-lg font-semibold ' + (!isMat ? 'bg-sky-500 text-white' : 'text-slate-300');
    document.getElementById('midiModeMatrix').className = 'px-2.5 py-1 rounded-lg font-semibold ' + (isMat ? 'bg-sky-500 text-white' : 'text-slate-300');

    document.getElementById('hudMidiCanvas').classList.toggle('hidden', isMat);
    document.getElementById('hudMatrixWrap').classList.toggle('hidden', !isMat);
    document.getElementById('hudModePiano').className = 'px-2 py-0.5 rounded-md font-semibold ' + (!isMat ? 'bg-sky-500 text-white' : 'text-slate-300');
    document.getElementById('hudModeMatrix').className = 'px-2 py-0.5 rounded-md font-semibold ' + (isMat ? 'bg-sky-500 text-white' : 'text-slate-300');
  }

  function setZoom(bars) {
    zoomBars = bars === 4 ? 4 : 2;
    document.getElementById('zoom2BarBtn').className = 'px-2 py-1 rounded-lg ' + (zoomBars === 2 ? 'bg-sky-500/80 text-white font-semibold' : 'text-slate-300 hover:text-white');
    document.getElementById('zoom4BarBtn').className = 'px-2 py-1 rounded-lg ' + (zoomBars === 4 ? 'bg-sky-500/80 text-white font-semibold' : 'text-slate-300 hover:text-white');
    document.getElementById('hudZoomBtn').textContent = zoomBars + '-BAR';
  }

  function setHudPinned(pinned) {
    hudPinned = !!pinned;
    document.getElementById('pinnedMidiHud').classList.toggle('hidden', !hudPinned);
    document.getElementById('pinHudBtn').textContent = hudPinned ? 'Unpin HUD' : 'Pin HUD';
    document.getElementById('topPinHudBtn').classList.toggle('border-cyan-400/70', hudPinned);
    if (hudPinned) document.getElementById('controlDock').classList.add('dock-collapsed');
  }

  function tick() {
    requestAnimationFrame(tick);
    if (document.hidden) return;
    const ph = MidiState.getPlayhead();
    const b2 = String(ph.bar + 1).padStart(2, '0');
    const beat = Math.floor(ph.step / 4) + 1;
    const s2 = String(ph.step + 1).padStart(2, '0');
    const bbs = `BAR ${b2} : ${beat} : ${s2}`;

    const topBS = document.getElementById('topBarStep');
    if (topBS) topBS.textContent = `${b2}:${beat}:${s2}`;
    const hudRd = document.getElementById('hudBarReadout');
    if (hudRd) hudRd.textContent = bbs;
    const pSt = document.getElementById('midiPianoStatus');
    if (pSt) pSt.textContent = `${bbs} • LIVE ROLLING PIANO ROLL`;
    const mSt = document.getElementById('midiMatrixStatus');
    if (mSt) mSt.textContent = `STEP ${s2} / 16`;

    const activeCount = MidiState.STEMS.filter(k => !state[k].mute && state[k].vol > 0.01 && (!state.soloStem || state.soloStem === k)).length;
    const hudSt = document.getElementById('hudActiveStems');
    if (hudSt) hudSt.textContent = `STEMS: ${activeCount} ACTIVE`;

    if (mode === 'piano') {
      drawPianoRoll(document.getElementById('midiCanvas'));
      if (hudPinned) drawPianoRoll(document.getElementById('hudMidiCanvas'));
    } else {
      updateMatrixDOM('midiMatrixGrid');
      if (hudPinned) updateMatrixDOM('hudMatrixWrap');
    }
  }

  function init() {
    buildFilterPills();
    buildMatrixDOM('midiMatrixGrid', false);
    buildMatrixDOM('hudMatrixWrap', true);
    setMode('piano');
    setZoom(2);
    requestAnimationFrame(tick);
  }

  return { setHooks, init, setMode, setZoom, toggleZoom: () => setZoom(zoomBars === 2 ? 4 : 2), setHudPinned, isHudPinned: () => hudPinned };
})();
