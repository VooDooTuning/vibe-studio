import { clamp, pick, KEY_NAMES, PALETTE_PRESETS, getActiveChords, chordSymbol, getScaleNotes, getLeadMotif, leadNoteForCell, midiToNoteName, getEuclideanPattern, state, Arrangement } from './state.js?v=2.14.0';
import { MidiState } from './midi-viz.js?v=2.14.0';

// =========================================================================
// 4. WEB AUDIO ENGINE v2.12.0 (9 STEMS, VOICE PACK 2, SECTION FX, FADES, EUCLIDEAN, RECORDER)
// =========================================================================
export const AudioEngine = (() => {
  let hooks = {
    onAutoVj: () => {},
    onBarChange: () => {},
    onEvolution: () => {},
    onRemotePause: () => {},
    onFadeTick: () => {},
    onRecordChange: () => {}
  };

  function setHooks(next) {
    hooks = Object.assign(hooks, next || {});
  }

  const INSTANCE_ID = 'aether_' + Math.random().toString(36).slice(2) + '_' + Date.now();
  const VOL_KEY = 'aether_master_vol';
  let savedVol = 0.85;
  try {
    const v = parseFloat(localStorage.getItem(VOL_KEY));
    if (Number.isFinite(v)) savedVol = clamp(v, 0, 1, 0.85);
  } catch (e) {}

  let masterVolLevel = savedVol, isMasterMuted = false, lastNonZeroVol = savedVol > 0.02 ? savedVol : 0.85;
  let ctx = null, isPlaying = false, clockWorker = null, fallbackTimer = null;
  let clockMode = 'idle', activeSchedulers = 0;
  let nextNoteTime = 0, step = 0, barCount = 0, totalSteps = 0, arpIdx = 0, leadIdx = 0, switchId = 0;
  let isTransitioning = false, pendingSwap = null, quantizeTimer = null, safetyTimer = null, swapTimer = null, auditionTimer = null;
  let kickImpulse = 0, bassImpulse = 0, lastBassFreq = 55, lastPeakDb = -100;
  const activeVoices = new Set();
  const activeNoise = new Map();
  const activeFades = new Map(); // stem -> { startVol, targetVol, startStep, totalSteps, unmute, muteAtZero }
  let recDest = null, mediaRecorder = null, recChunks = [], recStartedAt = 0, recMimeType = '', recResolveStop = null;

  let preFxBus, overdriveDry, overdriveWet, bitcrushDry, bitcrushWet, chorusDry, chorusWet;
  let phaserDry, phaserWet, dcBlocker, transitionFilter, transitionGain, masterPreGain;
  let softClipper, limiter, masterVolumeGain, masterSilenceGate, analyser;
  let freqData, timeData, noiseBuf, revBuf, trackBus = null, hardClipCurve = null;

  // Cross-Tab Audio Lock
  let lockChannel = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      lockChannel = new BroadcastChannel('aether_studio_audio_lock');
      lockChannel.onmessage = function (ev) {
        if (ev.data && ev.data.type === 'claim' && ev.data.id !== INSTANCE_ID && isPlaying) {
          stop();
          hooks.onRemotePause();
        }
      };
    }
  } catch (e) {}
  window.addEventListener('storage', function (ev) {
    if (ev.key === 'aether_audio_lock_claim' && ev.newValue && ev.newValue.indexOf(INSTANCE_ID) === -1 && isPlaying) {
      stop();
      hooks.onRemotePause();
    }
  });

  function claimAudioLock() {
    try { if (lockChannel) lockChannel.postMessage({ type: 'claim', id: INSTANCE_ID }); } catch (e) {}
    try { localStorage.setItem('aether_audio_lock_claim', INSTANCE_ID + ':' + Date.now()); } catch (e) {}
  }

  const midiToFreq = (m) => 440 * Math.pow(2, (clamp(m, 12, 120, 60) - 69) / 12);
  const isStemActive = (k) => !state[k].mute && state[k].vol > 0.01 && (!state.soloStem || state.soloStem === k);

  // Per-stem Breathe LFO multiplier + volume helper (v2.11.0)
  function getStemBreatheMul(k) {
    const br = state[k] && state[k].breathe;
    if (!br || !(br.depth > 0.005)) return 1.0;
    const bars = clamp(br.bars, 0.5, 32, 4);
    const depth = clamp(br.depth, 0, 0.9, 0.35);
    const phase = (totalSteps / (bars * 16)) * Math.PI * 2;
    return clamp(1.0 - depth * 0.5 * (1.0 - Math.cos(phase)), 0.05, 1.0, 1.0);
  }

  function getStemVol(k) {
    return clamp((state[k]?.vol || 0) * getStemBreatheMul(k), 0, 1, 0);
  }

  // Non-drum section levers (v2.11.0): filter sweep, density scaling & FX throws for ambient/drumless vibes
  function getSectionLevers(arr, stepInBar) {
    const sfx = state.sectionFX || { enabled: true, filterSweep: 0.75, densityScale: 0.65, fxThrow: 0.65 };
    const enabled = sfx.enabled !== false;
    const fStr = enabled ? clamp(sfx.filterSweep, 0, 1, 0.75) : 0;
    const dStr = enabled ? clamp(sfx.densityScale, 0, 1, 0.65) : 0;
    const fxStr = enabled ? clamp(sfx.fxThrow, 0, 1, 0.65) : 0;
    const fineProg = clamp((arr.bar + ((stepInBar || 0) / 16)) / Math.max(1, arr.total), 0, 1, arr.progress || 0);

    let densityMul = 1.0;
    let reverbBoost = 0.0;
    let delayBoost = 0.0;
    let delayFbBoost = 0.0;
    let filterCut = clamp(state.fx.filter, 0.08, 1, 0.72);

    if (arr.name === 'BREAKDOWN') {
      const targetCut = Math.min(filterCut, 0.34);
      filterCut = filterCut + (targetCut - filterCut) * Math.max(0.45, fStr);
      densityMul = 1.0 - 0.45 * dStr;
      reverbBoost = 0.24 * fxStr;
      delayBoost = 0.16 * fxStr;
      delayFbBoost = 0.12 * fxStr;
    } else if (arr.name === 'BUILD') {
      const sweepCut = 0.24 + fineProg * 0.74;
      filterCut = filterCut * (1 - fStr) + sweepCut * fStr;
      densityMul = 1.0 + (-0.15 + fineProg * 0.45) * dStr;
      const throwEnv = Math.max(0, (fineProg - 0.35) / 0.65);
      reverbBoost = throwEnv * 0.30 * fxStr;
      delayBoost = throwEnv * 0.24 * fxStr;
      delayFbBoost = throwEnv * 0.18 * fxStr;
    } else if (arr.name === 'DROP') {
      const dropCut = Math.min(1.0, filterCut + 0.14 * fStr);
      filterCut = dropCut;
      densityMul = 1.0 + 0.24 * dStr;
      if (arr.bar === 0 && (stepInBar || 0) < 6) {
        // Brief splash release at the downbeat of DROP
        reverbBoost = 0.12 * fxStr;
        delayBoost = 0.10 * fxStr;
      }
    }
    return {
      filterCut: clamp(filterCut, 0.08, 1.0, 0.72),
      densityMul: clamp(densityMul, 0.35, 1.45, 1.0),
      reverbBoost,
      delayBoost,
      delayFbBoost
    };
  }

  function fadeStem(stem, targetVol, bars, opts) {
    if (!state[stem]) throw new Error('Invalid stem: ' + stem);
    const dst = clamp(targetVol, 0, 1, state[stem].vol);
    const b = clamp(bars, 0.25, 32, 4);
    const total = Math.max(1, Math.round(b * 16));
    const options = opts || {};
    const autoUnmute = options.unmute !== false;
    if (autoUnmute && dst > 0.01 && state[stem].mute) {
      state[stem].mute = false;
      if (state[stem].vol <= 0.01) state[stem].vol = 0.02;
    }
    const startVol = clamp(state[stem].vol, 0, 1, 0);
    if (!isPlaying) {
      state[stem].vol = +dst.toFixed(3);
      if (options.muteAtZero && dst <= 0.005) state[stem].mute = true;
      activeFades.delete(stem);
      syncParams();
      hooks.onFadeTick(stem, state[stem].vol, true);
      return { stem, startVol, targetVol: dst, bars: b, immediate: true };
    }
    activeFades.set(stem, {
      startVol,
      targetVol: dst,
      startStep: totalSteps,
      totalSteps: total,
      muteAtZero: Boolean(options.muteAtZero)
    });
    return { stem, startVol, targetVol: dst, bars: b, steps: total, immediate: false };
  }

  function cancelStemFade(stem) {
    if (stem) activeFades.delete(stem);
    else activeFades.clear();
  }

  function getActiveFades() {
    const out = {};
    activeFades.forEach((f, stem) => {
      const prog = clamp((totalSteps - f.startStep) / Math.max(1, f.totalSteps), 0, 1, 0);
      out[stem] = { startVol: f.startVol, targetVol: f.targetVol, progress: +prog.toFixed(2), remainingBars: +(((f.totalSteps - (totalSteps - f.startStep)) / 16)).toFixed(2) };
    });
    return out;
  }

  function advanceStemFades() {
    if (!activeFades.size) return;
    let changed = false;
    activeFades.forEach((f, stem) => {
      const elapsed = totalSteps - f.startStep;
      const frac = clamp(elapsed / Math.max(1, f.totalSteps), 0, 1, 1);
      // Smooth cosine S-curve easing for musical fades
      const eased = 0.5 - 0.5 * Math.cos(frac * Math.PI);
      const nextVol = clamp(f.startVol + (f.targetVol - f.startVol) * eased, 0, 1, f.targetVol);
      state[stem].vol = +nextVol.toFixed(3);
      changed = true;
      if (frac >= 1) {
        state[stem].vol = +f.targetVol.toFixed(3);
        if (f.muteAtZero && f.targetVol <= 0.005) state[stem].mute = true;
        activeFades.delete(stem);
        hooks.onFadeTick(stem, state[stem].vol, true);
      } else if (totalSteps % 2 === 0) {
        hooks.onFadeTick(stem, state[stem].vol, false);
      }
    });
    if (changed && activeFades.has('atmo')) syncParams();
  }

  // MediaRecorder live audio capture (audio-only, zero idle overhead, post-limiter & silence-gate)
  function pickRecorderMime() {
    if (typeof MediaRecorder === 'undefined') return '';
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    for (const m of candidates) {
      try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (e) {}
    }
    return '';
  }

  function startRecording() {
    unlockSync();
    if (!ctx || !masterSilenceGate) throw new Error('Audio engine not initialized.');
    if (typeof MediaRecorder === 'undefined' || !ctx.createMediaStreamDestination) {
      throw new Error('Live audio recording (MediaRecorder) is not supported in this browser.');
    }
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      return getRecordingState();
    }
    if (!isPlaying) start();
    recDest = ctx.createMediaStreamDestination();
    masterSilenceGate.connect(recDest);
    recMimeType = pickRecorderMime();
    recChunks = [];
    mediaRecorder = recMimeType
      ? new MediaRecorder(recDest.stream, { mimeType: recMimeType, audioBitsPerSecond: 192000 })
      : new MediaRecorder(recDest.stream);
    recStartedAt = Date.now();
    mediaRecorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) recChunks.push(ev.data);
    };
    mediaRecorder.onstop = () => {
      const durationMs = Math.max(0, Date.now() - recStartedAt);
      const mime = recMimeType || (mediaRecorder && mediaRecorder.mimeType) || 'audio/webm';
      const ext = mime.includes('mp4') ? 'm4a' : (mime.includes('ogg') ? 'ogg' : 'webm');
      const slug = String(state.vibeName || 'VibeStudio').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32) || 'VibeStudio';
      const filename = `VibeStudio_${slug}_${Math.round(state.bpm)}bpm.${ext}`;
      const blob = new Blob(recChunks, { type: mime });
      const url = URL.createObjectURL(blob);
      try { if (recDest && masterSilenceGate) masterSilenceGate.disconnect(recDest); } catch (e) {}
      recDest = null;
      mediaRecorder = null;
      recChunks = [];
      recStartedAt = 0;
      const result = { recorded: true, blob, url, filename, mimeType: mime, durationMs, bytes: blob.size };
      hooks.onRecordChange(getRecordingState(), result);
      if (recResolveStop) { const r = recResolveStop; recResolveStop = null; r(result); }
    };
    mediaRecorder.start(250);
    hooks.onRecordChange(getRecordingState(), null);
    return getRecordingState();
  }

  function stopRecording() {
    if (!mediaRecorder || mediaRecorder.state === 'inactive') {
      return Promise.resolve({ recorded: false });
    }
    return new Promise((resolve) => {
      recResolveStop = resolve;
      try { mediaRecorder.stop(); } catch (e) {
        recResolveStop = null;
        resolve({ recorded: false, error: e.message });
      }
    });
  }

  function getRecordingState() {
    const active = Boolean(mediaRecorder && mediaRecorder.state === 'recording');
    return {
      recording: active,
      elapsedMs: active && recStartedAt ? Math.max(0, Date.now() - recStartedAt) : 0,
      mimeType: recMimeType || ''
    };
  }

  function linearRamp(param, target, dur, lo, hi) {
    if (!ctx || !param) return;
    const now = ctx.currentTime;
    const cur = clamp(param.value, lo, hi, target);
    const dst = clamp(target, lo, hi, cur);
    try {
      param.cancelScheduledValues(now);
      param.setValueAtTime(cur, now);
      param.linearRampToValueAtTime(dst, now + clamp(dur, 0.008, 4, 0.05));
    } catch (e) { try { param.value = dst; } catch (e2) {} }
  }

  function makeCurve(type) {
    const n = type === 'clip' ? 1024 : 512;
    const c = new Float32Array(n);
    const norm = Math.tanh(1.4);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / (n - 1) - 1;
      if (type === 'clip') c[i] = Math.tanh(x * 1.4) / norm;
      else if (type === 'drive') c[i] = ((3 + 22) * x * 20 * (Math.PI / 180)) / (Math.PI + 22 * Math.abs(x));
      else if (type === 'hard') c[i] = Math.tanh(x * 3.8);
      else c[i] = Math.round(x * 10) / 10;
    }
    return c;
  }

  function createTrackBus() {
    const root = ctx.createGain(); root.gain.value = 1.0;
    const drumBus = ctx.createGain();
    const synthBus = ctx.createGain();
    const sidechainGain = ctx.createGain(); sidechainGain.gain.value = 1.0;

    const autoPanBus = ctx.createGain();
    const autoPanner = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    const apLfo = ctx.createOscillator(); apLfo.frequency.value = 0.55;
    const autoPanDepth = ctx.createGain(); autoPanDepth.gain.value = clamp(state.fx.autoPan * 0.75, 0, 0.85, 0.2);
    if (ctx.createStereoPanner) { apLfo.connect(autoPanDepth); autoPanDepth.connect(autoPanner.pan); }
    apLfo.start();
    autoPanBus.connect(autoPanner); autoPanner.connect(sidechainGain);
    synthBus.connect(sidechainGain);
    drumBus.connect(root); sidechainGain.connect(root);
    root.connect(preFxBus);

    const wetRoot = ctx.createGain(); wetRoot.gain.value = 1.0;
    const delaySend = ctx.createGain();
    const delayNodeL = ctx.createDelay(1.0); delayNodeL.delayTime.value = 0.32;
    const delayNodeR = ctx.createDelay(1.0); delayNodeR.delayTime.value = 0.44;
    const delayFeedback = ctx.createGain(); delayFeedback.gain.value = 0.35;
    const delayReturn = ctx.createGain(); delayReturn.gain.value = 0.65;
    root.connect(delaySend); delaySend.connect(delayNodeL); delaySend.connect(delayNodeR);
    delayNodeL.connect(delayFeedback); delayFeedback.connect(delayNodeR);
    delayNodeR.connect(delayReturn); delayNodeL.connect(delayReturn); delayReturn.connect(wetRoot);

    const reverbSend = ctx.createGain();
    const revNode = ctx.createConvolver(); revNode.buffer = revBuf;
    const reverbReturn = ctx.createGain(); reverbReturn.gain.value = 0.68;
    root.connect(reverbSend); reverbSend.connect(revNode); revNode.connect(reverbReturn); reverbReturn.connect(wetRoot);
    wetRoot.connect(dcBlocker);

    return {
      root, wetRoot, drumBus, synthBus, sidechainGain, autoPanBus, autoPanDepth, apLfo,
      delaySend, delayNodeL, delayNodeR, delayFeedback, delayReturn, reverbSend, reverbReturn,
      voices: new Set()
    };
  }

  function disposeTrackBus(bus) {
    if (!bus || !ctx) return;
    linearRamp(bus.root.gain, 0.0, 0.06, 0.0, 1.0);
    linearRamp(bus.wetRoot.gain, 0.0, 0.06, 0.0, 1.0);
    setTimeout(function () {
      bus.voices.forEach(v => { try { v.stop(); } catch (e) {} activeVoices.delete(v); });
      bus.voices.clear();
      try { bus.apLfo.stop(); } catch (e) {}
      try { bus.root.disconnect(); bus.wetRoot.disconnect(); } catch (e) {}
    }, 85);
  }

  function initGraph() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('Web Audio API unavailable');
    ctx = new AC();
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    hardClipCurve = makeCurve('hard');

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    const rLen = Math.floor(ctx.sampleRate * 1.1);
    revBuf = ctx.createBuffer(2, rLen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = revBuf.getChannelData(ch);
      for (let i = 0; i < rLen; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / rLen, 2.5);
    }

    preFxBus = ctx.createGain();

    overdriveDry = ctx.createGain(); overdriveWet = ctx.createGain();
    const driveNode = ctx.createWaveShaper(); driveNode.curve = makeCurve('drive'); driveNode.oversample = '2x';
    const postDrive = ctx.createGain();
    preFxBus.connect(overdriveDry); preFxBus.connect(driveNode); driveNode.connect(overdriveWet);
    overdriveDry.connect(postDrive); overdriveWet.connect(postDrive);

    bitcrushDry = ctx.createGain(); bitcrushWet = ctx.createGain();
    const crushNode = ctx.createWaveShaper(); crushNode.curve = makeCurve('crush');
    const postCrush = ctx.createGain();
    postDrive.connect(bitcrushDry); postDrive.connect(crushNode); crushNode.connect(bitcrushWet);
    bitcrushDry.connect(postCrush); bitcrushWet.connect(postCrush);

    chorusDry = ctx.createGain(); chorusWet = ctx.createGain();
    const cDelL = ctx.createDelay(0.1), cDelR = ctx.createDelay(0.1);
    cDelL.delayTime.value = 0.018; cDelR.delayTime.value = 0.024;
    const cLfo = ctx.createOscillator(); cLfo.frequency.value = 0.85;
    const cDepL = ctx.createGain(), cDepR = ctx.createGain();
    cDepL.gain.value = 0.004; cDepR.gain.value = -0.004;
    cLfo.connect(cDepL); cDepL.connect(cDelL.delayTime);
    cLfo.connect(cDepR); cDepR.connect(cDelR.delayTime);
    cLfo.start();
    const postChorus = ctx.createGain();
    postCrush.connect(chorusDry); postCrush.connect(cDelL); postCrush.connect(cDelR);
    cDelL.connect(chorusWet); cDelR.connect(chorusWet);
    chorusDry.connect(postChorus); chorusWet.connect(postChorus);

    phaserDry = ctx.createGain(); phaserWet = ctx.createGain();
    const pStages = [];
    for (let i = 0; i < 4; i++) {
      const ap = ctx.createBiquadFilter();
      ap.type = 'allpass'; ap.frequency.value = 700 + i * 350; ap.Q.value = 1.2;
      pStages.push(ap);
    }
    for (let i = 0; i < 3; i++) pStages[i].connect(pStages[i + 1]);
    const pLfo = ctx.createOscillator(); pLfo.frequency.value = 0.35;
    const pDep = ctx.createGain(); pDep.gain.value = 500;
    pLfo.connect(pDep); pStages.forEach(ap => pDep.connect(ap.frequency)); pLfo.start();
    const postPhaser = ctx.createGain();
    postChorus.connect(phaserDry); postChorus.connect(pStages[0]); pStages[3].connect(phaserWet);
    phaserDry.connect(postPhaser); phaserWet.connect(postPhaser);

    dcBlocker = ctx.createBiquadFilter(); dcBlocker.type = 'highpass'; dcBlocker.frequency.value = 24; dcBlocker.Q.value = 0.707;
    transitionFilter = ctx.createBiquadFilter(); transitionFilter.type = 'lowpass'; transitionFilter.frequency.value = 20000; transitionFilter.Q.value = 0.8;
    transitionGain = ctx.createGain(); transitionGain.gain.value = 1.0;
    masterPreGain = ctx.createGain(); masterPreGain.gain.value = 0.72;
    softClipper = ctx.createWaveShaper(); softClipper.curve = makeCurve('clip'); softClipper.oversample = '2x';

    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -4; limiter.knee.value = 6; limiter.ratio.value = 12;
    limiter.attack.value = 0.003; limiter.release.value = 0.15;

    masterVolumeGain = ctx.createGain();
    masterVolumeGain.gain.value = isMasterMuted ? 0.0 : masterVolLevel;

    masterSilenceGate = ctx.createGain();
    masterSilenceGate.gain.value = 0.0;

    analyser = ctx.createAnalyser(); analyser.fftSize = 256; analyser.smoothingTimeConstant = 0.8;
    freqData = new Uint8Array(analyser.frequencyBinCount);
    timeData = new Uint8Array(analyser.fftSize);

    postPhaser.connect(dcBlocker);
    dcBlocker.connect(transitionFilter);
    transitionFilter.connect(transitionGain);
    transitionGain.connect(masterPreGain);
    masterPreGain.connect(softClipper);
    softClipper.connect(limiter);
    limiter.connect(masterVolumeGain);
    masterVolumeGain.connect(masterSilenceGate);
    masterSilenceGate.connect(analyser);
    analyser.connect(ctx.destination);

    trackBus = createTrackBus();
    syncParams();
  }

  function setMasterVolume(val, persist) {
    masterVolLevel = clamp(val, 0, 1, 0.85);
    if (masterVolLevel > 0.01) { isMasterMuted = false; lastNonZeroVol = masterVolLevel; }
    if (ctx && masterVolumeGain) masterVolumeGain.gain.setTargetAtTime(isMasterMuted ? 0.0 : masterVolLevel, ctx.currentTime, 0.018);
    if (persist !== false) { try { localStorage.setItem(VOL_KEY, String(masterVolLevel)); } catch (e) {} }
  }

  function toggleMasterMute() {
    isMasterMuted = !isMasterMuted;
    const target = isMasterMuted ? 0.0 : (lastNonZeroVol > 0.02 ? lastNonZeroVol : 0.85);
    if (!isMasterMuted) masterVolLevel = target;
    if (ctx && masterVolumeGain) masterVolumeGain.gain.setTargetAtTime(target, ctx.currentTime, 0.018);
    return { muted: isMasterMuted, level: isMasterMuted ? 0 : masterVolLevel };
  }

  function getMasterVolumeState() { return { muted: isMasterMuted, level: isMasterMuted ? 0 : masterVolLevel }; }

  function stopNoiseChannel(key) {
    const entry = activeNoise.get(key);
    if (!entry) return;
    activeNoise.delete(key);
    try {
      if (ctx) {
        const now = ctx.currentTime;
        entry.gain.gain.cancelScheduledValues(now);
        entry.gain.gain.setValueAtTime(entry.gain.gain.value, now);
        entry.gain.gain.linearRampToValueAtTime(0.0, now + 0.02);
      }
      setTimeout(function () {
        try { entry.src.stop(); } catch (e) {}
        try { if (entry.lfo) entry.lfo.stop(); } catch (e) {}
        try { entry.src.disconnect(); entry.filter.disconnect(); entry.gain.disconnect(); } catch (e) {}
      }, 28);
    } catch (e) {}
  }

  function stopAllNoise() { Array.from(activeNoise.keys()).forEach(stopNoiseChannel); }

  function syncNoiseChannel(key, level, filterType, freq, q, lfoRate, lfoDepth) {
    if (!ctx || !isPlaying || level <= 0.005) { stopNoiseChannel(key); return; }
    let entry = activeNoise.get(key);
    if (!entry) {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const filter = ctx.createBiquadFilter(); filter.type = filterType; filter.frequency.value = freq; filter.Q.value = q;
      const gain = ctx.createGain(); gain.gain.value = 0.0;
      let lfo = null;
      if (lfoRate && lfoDepth) {
        lfo = ctx.createOscillator(); lfo.frequency.value = lfoRate;
        const ld = ctx.createGain(); ld.gain.value = lfoDepth;
        lfo.connect(ld); ld.connect(filter.frequency); lfo.start();
      }
      src.connect(filter); filter.connect(gain); gain.connect(preFxBus);
      src.start();
      entry = { src, filter, gain, lfo };
      activeNoise.set(key, entry);
    } else {
      entry.filter.type = filterType;
      entry.filter.frequency.setTargetAtTime(freq, ctx.currentTime, 0.03);
      entry.filter.Q.setTargetAtTime(q, ctx.currentTime, 0.03);
    }
    entry.gain.gain.setTargetAtTime(clamp(level, 0, 0.22, 0.04), ctx.currentTime, 0.035);
  }

  function startClock() {
    stopClock();
    try {
      const code = 'var t=null; self.onmessage=function(e){ if(e.data==="start"){ if(t) clearInterval(t); t=setInterval(function(){ self.postMessage("tick"); }, 25); } else if(e.data==="stop"){ if(t){ clearInterval(t); t=null; } } };';
      const blob = new Blob([code], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      clockWorker = new Worker(url);
      URL.revokeObjectURL(url);
      clockWorker.onmessage = function () { scheduler(); };
      clockWorker.postMessage('start');
      clockMode = 'Web Worker'; activeSchedulers = 1;
    } catch (e) {
      fallbackTimer = setInterval(scheduler, 25);
      clockMode = 'Main Fallback'; activeSchedulers = 1;
    }
  }

  function stopClock() {
    if (clockWorker) { try { clockWorker.postMessage('stop'); clockWorker.terminate(); } catch (e) {} clockWorker = null; }
    if (fallbackTimer) { clearInterval(fallbackTimer); fallbackTimer = null; }
    activeSchedulers = 0; clockMode = 'idle';
  }

  function unlockSync() {
    try {
      initGraph();
      if (!ctx) return;
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume().catch(function () {});
      const sBuf = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = sBuf; src.connect(ctx.destination); src.start(0);
      src.onended = function () { try { src.disconnect(); } catch (e) {} };
    } catch (err) { window.__showAetherError('Audio unlock: ' + err.message, 5000); }
  }

  function playTestBeep() {
    unlockSync();
    if (!ctx) return false;
    try {
      const now = ctx.currentTime;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(440, now);
      g.gain.setValueAtTime(0.0, now);
      g.gain.linearRampToValueAtTime(0.22 * (isMasterMuted ? 0.5 : masterVolLevel), now + 0.015);
      g.gain.linearRampToValueAtTime(0.0, now + 0.32);
      o.connect(g); g.connect(ctx.destination);
      o.start(now); o.stop(now + 0.35);
      o.onended = function () { try { o.disconnect(); g.disconnect(); } catch (e) {} };
      return true;
    } catch (err) { window.__showAetherError('Test Beep: ' + err.message, 5000); return false; }
  }

  function stopAllVoices() {
    activeVoices.forEach(v => { try { v.stop(); } catch (e) {} });
    activeVoices.clear();
    if (trackBus) trackBus.voices.clear();
  }

  function triggerSidechain(t) {
    if (!ctx || !trackBus) return;
    const depth = clamp(state.fx.sidechain, 0, 1, 0);
    if (depth < 0.02) return;
    try {
      const sc = trackBus.sidechainGain.gain;
      sc.cancelScheduledValues(t);
      sc.setValueAtTime(1.0, t);
      sc.linearRampToValueAtTime(Math.max(0.12, 1.0 - depth * 0.85), t + 0.018);
      sc.linearRampToValueAtTime(1.0, t + 0.24);
    } catch (e) {}
  }

  function syncParams(stepInBar) {
    if (!ctx) return;
    const now = ctx.currentTime, fx = state.fx, arr = Arrangement.getCurrent();
    const levers = getSectionLevers(arr, stepInBar !== undefined ? stepInBar : step);
    if (!isTransitioning) {
      const qVal = clamp(0.7 + fx.resonance * 9.3, 0.7, 10.0, 1.0);
      transitionFilter.frequency.setTargetAtTime(clamp(220 * Math.pow(90, levers.filterCut), 180, 20000, 8000), now, 0.025);
      transitionFilter.Q.setTargetAtTime(qVal, now, 0.025);
      masterPreGain.gain.setTargetAtTime(clamp(0.72 / (1.0 + Math.max(0, qVal - 3.0) * 0.035), 0.5, 0.75, 0.72), now, 0.025);
    }
    if (trackBus) {
      trackBus.reverbSend.gain.setTargetAtTime(clamp(fx.reverb * 0.78 + levers.reverbBoost, 0, 0.92, 0.3), now, 0.03);
      trackBus.delaySend.gain.setTargetAtTime(clamp(fx.delay * 0.55 + levers.delayBoost, 0, 0.78, 0.2), now, 0.03);
      trackBus.delayFeedback.gain.setTargetAtTime(clamp(0.15 + fx.delay * 0.57 + levers.delayFbBoost, 0.05, 0.80, 0.35), now, 0.03);
      const beatSec = 60 / clamp(state.bpm, 40, 300, 100);
      trackBus.delayNodeL.delayTime.setTargetAtTime(clamp(beatSec * 0.75, 0.06, 1.5, 0.32), now, 0.025);
      trackBus.delayNodeR.delayTime.setTargetAtTime(clamp(beatSec * 0.5, 0.06, 1.5, 0.24), now, 0.025);
      trackBus.autoPanDepth.gain.setTargetAtTime(clamp(fx.autoPan * 0.75, 0, 0.85, 0.2), now, 0.025);
    }
    bitcrushWet.gain.setTargetAtTime(clamp(fx.bitcrush * 0.65, 0, 0.7, 0), now, 0.025);
    bitcrushDry.gain.setTargetAtTime(clamp(1 - fx.bitcrush * 0.45, 0.3, 1, 1), now, 0.025);
    overdriveWet.gain.setTargetAtTime(clamp(fx.overdrive * 0.55, 0, 0.65, 0), now, 0.025);
    overdriveDry.gain.setTargetAtTime(clamp(1 - fx.overdrive * 0.35, 0.4, 1, 1), now, 0.025);
    chorusWet.gain.setTargetAtTime(clamp(fx.chorus * 0.6, 0, 0.7, 0.15), now, 0.025);
    chorusDry.gain.setTargetAtTime(clamp(1 - fx.chorus * 0.25, 0.5, 1, 0.9), now, 0.025);
    phaserWet.gain.setTargetAtTime(clamp(fx.phaser * 0.72, 0, 0.8, 0), now, 0.025);
    phaserDry.gain.setTargetAtTime(clamp(1 - fx.phaser * 0.35, 0.4, 1, 1), now, 0.025);

    // Window Rain FX overhaul (v2.9.0): soft low-passed wash instead of harsh static hiss;
    // droplet transients fire on-demand in scheduleStep only while playing and rain > 0.005.
    syncNoiseChannel('rain', fx.rain * 0.085, 'lowpass', 540, 0.65, 0.09, 90);
    syncNoiseChannel('vinyl', fx.vinyl * 0.09, 'highpass', 3200, 0.7);
    const av = state.atmo.voice;
    const aLvl = isStemActive('atmo') ? getStemVol('atmo') * 0.13 : 0.0;
    if (av === 'rain') syncNoiseChannel('atmo', aLvl * 0.72, 'lowpass', 560, 0.7, 0.11, 110);
    else if (av === 'subRumble') syncNoiseChannel('atmo', aLvl, 'lowpass', 95, 0.9);
    else if (av === 'cyberCity') syncNoiseChannel('atmo', aLvl, 'bandpass', 520, 4.5, 0.18, 220);
    else if (av === 'underwaterSonar') syncNoiseChannel('atmo', aLvl * 0.85, 'bandpass', 320, 6.0, 0.25, 120);
    else if (av === 'spaceshipHum') syncNoiseChannel('atmo', aLvl, 'lowpass', 150, 1.4, 0.07, 45);
    else if (av === 'forestFloor') syncNoiseChannel('atmo', aLvl * 0.9, 'bandpass', 850, 0.7, 0.13, 260);
    else if (av === 'fireplace') syncNoiseChannel('atmo', aLvl * 0.78, 'lowpass', 380, 0.9, 0.22, 130);
    else if (av === 'oceanSurf') syncNoiseChannel('atmo', aLvl * 0.92, 'lowpass', 460, 0.65, 0.085, 290);
    else if (av === 'hellForge') syncNoiseChannel('atmo', aLvl * 0.95, 'lowpass', 240, 2.2, 0.14, 120);
    else syncNoiseChannel('atmo', aLvl, 'bandpass', 680, 2.5, 0.14, 380);
  }

  function trackVoice(stopFn) {
    const v = { stop: stopFn };
    activeVoices.add(v);
    if (trackBus) trackBus.voices.add(v);
    return v;
  }
  function untrackVoice(v) { activeVoices.delete(v); if (trackBus) trackBus.voices.delete(v); }

  function playRainDroplet(t, level) {
    const bus = trackBus; if (!bus || !noiseBuf || !(level > 0.005)) return;
    const isLowPatter = Math.random() < 0.28;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf;
    f.type = 'bandpass';
    const baseFreq = isLowPatter ? (380 + Math.random() * 280) : (1750 + Math.random() * 2500);
    f.frequency.setValueAtTime(baseFreq, t);
    f.frequency.exponentialRampToValueAtTime(baseFreq * (isLowPatter ? 0.75 : 1.28), t + 0.022);
    f.Q.value = isLowPatter ? 3.2 : (5.5 + Math.random() * 3.0);
    const dur = isLowPatter ? (0.024 + Math.random() * 0.02) : (0.012 + Math.random() * 0.018);
    const peak = Math.max(0.0015, clamp(level, 0, 1, 0.2) * (isLowPatter ? 0.065 : 0.048) * (0.55 + Math.random() * 0.55));
    g.gain.setValueAtTime(0.0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    g.gain.linearRampToValueAtTime(0.0, t + dur + 0.006);
    src.connect(f); f.connect(g); g.connect(preFxBus);
    const offset = Math.random() * Math.max(0.1, noiseBuf.duration - 0.15);
    const v = trackVoice(() => src.stop());
    src.start(t, offset, dur + 0.015);
    src.onended = () => { untrackVoice(v); src.disconnect(); f.disconnect(); g.disconnect(); };
  }

  function playKick(t, vol, punch) {
    const bus = trackBus; if (!bus || !(vol > 0.001)) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(punch * 3.1, t); o.frequency.exponentialRampToValueAtTime(punch, t + 0.08);
    g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.76), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.25); g.gain.linearRampToValueAtTime(0.0, t + 0.28);
    o.connect(g); g.connect(bus.drumBus);
    const v = trackVoice(() => o.stop());
    o.start(t); o.stop(t + 0.3);
    o.onended = () => { untrackVoice(v); o.disconnect(); g.disconnect(); };
    kickImpulse = 1.0; triggerSidechain(t);
  }

  function playSnare(t, vol, tone, len) {
    const bus = trackBus; if (!bus) return;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = tone; f.Q.value = 0.85;
    const d = Math.max(len, 0.05);
    g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.4, t + 0.008); g.gain.linearRampToValueAtTime(0.0, t + d);
    src.connect(f); f.connect(g); g.connect(bus.drumBus);
    const v = trackVoice(() => src.stop());
    src.start(t); src.stop(t + d + 0.02);
    src.onended = () => { untrackVoice(v); src.disconnect(); f.disconnect(); g.disconnect(); };
  }

  function playHat(t, vol, open, metallic) {
    const bus = trackBus; if (!bus || !(vol > 0.001)) return;
    if (metallic) {
      const src = ctx.createBufferSource();
      const bp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), ng = ctx.createGain();
      src.buffer = noiseBuf;
      bp.type = 'bandpass'; bp.frequency.value = 6200; bp.Q.value = 1.2;
      lp.type = 'lowpass'; lp.frequency.value = 7400; lp.Q.value = 0.707;
      const d = open ? 0.15 : 0.055;
      ng.gain.setValueAtTime(0.0, t);
      ng.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.16), t + 0.005);
      ng.gain.exponentialRampToValueAtTime(0.001, t + Math.max(0.02, d - 0.01));
      ng.gain.linearRampToValueAtTime(0.0, t + d);

      // Lower-index metallic body blended smoothly into filtered noise
      const car = ctx.createOscillator(), mod = ctx.createOscillator();
      const mg = ctx.createGain(), metalGain = ctx.createGain();
      const md = Math.min(d, open ? 0.095 : 0.042);
      car.type = 'triangle'; mod.type = 'sine';
      car.frequency.setValueAtTime(2850, t);
      mod.frequency.setValueAtTime(4190, t);
      mg.gain.setValueAtTime(110, t);
      mg.gain.exponentialRampToValueAtTime(15, t + md);
      metalGain.gain.setValueAtTime(0.0, t);
      metalGain.gain.linearRampToValueAtTime(vol * 0.045, t + 0.004);
      metalGain.gain.linearRampToValueAtTime(0.0, t + md);

      mod.connect(mg); mg.connect(car.frequency);
      car.connect(metalGain); metalGain.connect(bp);
      src.connect(ng); ng.connect(bp);
      bp.connect(lp); lp.connect(bus.drumBus);

      const v = trackVoice(() => { src.stop(); car.stop(); mod.stop(); });
      src.start(t); car.start(t); mod.start(t);
      src.stop(t + d + 0.02); car.stop(t + md + 0.02); mod.stop(t + md + 0.02);
      src.onended = () => {
        untrackVoice(v);
        src.disconnect(); ng.disconnect(); car.disconnect(); mod.disconnect();
        mg.disconnect(); metalGain.disconnect(); bp.disconnect(); lp.disconnect();
      };
      return;
    }
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf; f.type = 'highpass';
    f.frequency.value = 6800; f.Q.value = 0.7;
    const d = open ? 0.18 : 0.045;
    g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.18, t + 0.006); g.gain.linearRampToValueAtTime(0.0, t + d);
    src.connect(f); f.connect(g); g.connect(bus.drumBus);
    const v = trackVoice(() => src.stop());
    src.start(t); src.stop(t + d + 0.02);
    src.onended = () => { untrackVoice(v); src.disconnect(); f.disconnect(); g.disconnect(); };
  }

  function playMetallicClang(t, vol) {
    const bus = trackBus; if (!bus) return;
    const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
    car.type = 'square'; mod.type = 'sawtooth';
    car.frequency.setValueAtTime(310, t); mod.frequency.setValueAtTime(473, t);
    mg.gain.setValueAtTime(260, t); mg.gain.exponentialRampToValueAtTime(10, t + 0.14);
    g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.10, t + 0.005); g.gain.linearRampToValueAtTime(0.0, t + 0.15);
    mod.connect(mg); mg.connect(car.frequency); car.connect(g); g.connect(bus.drumBus);
    const v = trackVoice(() => { car.stop(); mod.stop(); });
    car.start(t); mod.start(t); car.stop(t + 0.2); mod.stop(t + 0.2);
    car.onended = () => { untrackVoice(v); car.disconnect(); mod.disconnect(); mg.disconnect(); g.disconnect(); };
  }

  function playClap(t, vol) {
    const bus = trackBus; if (!bus || !(vol > 0.001)) return;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = 1450; f.Q.value = 1.4;
    g.gain.setValueAtTime(0.0, t);
    g.gain.linearRampToValueAtTime(vol * 0.34, t + 0.004);
    g.gain.linearRampToValueAtTime(vol * 0.06, t + 0.012);
    g.gain.linearRampToValueAtTime(vol * 0.38, t + 0.018);
    g.gain.linearRampToValueAtTime(vol * 0.08, t + 0.028);
    g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.36), t + 0.034);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    g.gain.linearRampToValueAtTime(0.0, t + 0.16);
    src.connect(f); f.connect(g); g.connect(bus.drumBus);
    const v = trackVoice(() => src.stop());
    src.start(t); src.stop(t + 0.18);
    src.onended = () => { untrackVoice(v); src.disconnect(); f.disconnect(); g.disconnect(); };
  }

  function playCrash(t, vol) {
    const bus = trackBus; if (!bus || !(vol > 0.001)) return;
    const src = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf;
    hp.type = 'highpass'; hp.frequency.value = 3400; hp.Q.value = 0.7;
    lp.type = 'lowpass'; lp.frequency.value = 10500; lp.Q.value = 0.7;
    g.gain.setValueAtTime(0.0, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.19), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.82);
    g.gain.linearRampToValueAtTime(0.0, t + 0.88);
    src.connect(hp); hp.connect(lp); lp.connect(g); g.connect(bus.drumBus);
    const v = trackVoice(() => src.stop());
    src.start(t); src.stop(t + 0.92);
    src.onended = () => { untrackVoice(v); src.disconnect(); hp.disconnect(); lp.disconnect(); g.disconnect(); };
  }

  function playTom(t, vol, pitch) {
    const bus = trackBus; if (!bus || !(vol > 0.001)) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(pitch * 1.65, t);
    o.frequency.exponentialRampToValueAtTime(pitch, t + 0.09);
    g.gain.setValueAtTime(0.0, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.42), t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    g.gain.linearRampToValueAtTime(0.0, t + 0.19);
    o.connect(g); g.connect(bus.drumBus);
    const v = trackVoice(() => o.stop());
    o.start(t); o.stop(t + 0.21);
    o.onended = () => { untrackVoice(v); o.disconnect(); g.disconnect(); };
  }

  function playRumbleKick(t, vol, stepDur) {
    if (!(vol > 0.001)) return;
    playKick(t, vol, 56);
    const bus = trackBus; if (!bus) return;
    // Classic Berlin peak-time techno low-end rumble tail between kicks (strictly finite tracked voice)
    const src = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    const rStart = t + Math.max(0.04, stepDur * 0.65);
    const rDur = Math.max(0.14, stepDur * 2.9);
    src.buffer = noiseBuf;
    lp.type = 'lowpass'; lp.frequency.value = 115; lp.Q.value = 2.6;
    g.gain.setValueAtTime(0.0, rStart);
    g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.34), rStart + rDur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.001, rStart + rDur * 0.92);
    g.gain.linearRampToValueAtTime(0.0, rStart + rDur);
    src.connect(lp); lp.connect(g); g.connect(bus.drumBus);
    const v = trackVoice(() => src.stop());
    src.start(rStart); src.stop(rStart + rDur + 0.02);
    src.onended = () => { untrackVoice(v); src.disconnect(); lp.disconnect(); g.disconnect(); };
  }

  // Human vowel formant table (F1, F2, F3 Hz) for procedural EDM vocals & talkbox
  const VOWEL_FORMANTS = [
    [730, 1090, 2440], // Ah
    [530, 1840, 2480], // Eh
    [340, 2220, 2960], // Ee
    [570, 840, 2410],  // Oh
    [320, 870, 2240]   // Oo
  ];

  function playFormantVoice(midi, t, dur, vol, vFromIdx, vToIdx, scoopSemis, routeBus) {
    const bus = trackBus; if (!bus) return;
    const d = Math.max(dur, 0.09);
    const fTarget = midiToFreq(midi);
    const fStart = scoopSemis ? midiToFreq(midi - scoopSemis) : fTarget;
    const fA = VOWEL_FORMANTS[vFromIdx % VOWEL_FORMANTS.length];
    const fB = VOWEL_FORMANTS[vToIdx % VOWEL_FORMANTS.length];

    const car = ctx.createOscillator(), sub = ctx.createOscillator();
    const vib = ctx.createOscillator(), vibG = ctx.createGain();
    const outG = ctx.createGain();

    car.type = 'sawtooth';
    sub.type = 'triangle';
    car.frequency.setValueAtTime(fStart, t);
    sub.frequency.setValueAtTime(fStart * 0.5, t);
    if (scoopSemis) {
      const glideEnd = t + Math.min(0.055, d * 0.3);
      car.frequency.exponentialRampToValueAtTime(fTarget, glideEnd);
      sub.frequency.exponentialRampToValueAtTime(fTarget * 0.5, glideEnd);
    }

    vib.type = 'sine'; vib.frequency.setValueAtTime(5.6, t);
    vibG.gain.setValueAtTime(fTarget * 0.009, t);
    vib.connect(vibG); vibG.connect(car.frequency);

    const subG = ctx.createGain(); subG.gain.value = 0.35;
    sub.connect(subG);

    const bps = fA.map((ff, i) => {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = i === 0 ? 5.0 : (i === 1 ? 6.5 : 8.0);
      bp.frequency.setValueAtTime(ff, t);
      bp.frequency.linearRampToValueAtTime(fB[i], t + d * 0.85);
      const fg = ctx.createGain();
      fg.gain.value = i === 0 ? 1.0 : (i === 1 ? 0.72 : 0.38);
      car.connect(bp); subG.connect(bp);
      bp.connect(fg); fg.connect(outG);
      return { bp, fg };
    });

    const atk = Math.min(0.022, d * 0.2);
    outG.gain.setValueAtTime(0.0, t);
    outG.gain.linearRampToValueAtTime(vol * 0.22, t + atk);
    outG.gain.setValueAtTime(vol * 0.19, t + Math.max(atk, d * 0.72));
    outG.gain.linearRampToValueAtTime(0.0, t + d);
    outG.connect(routeBus || bus.autoPanBus);

    const v = trackVoice(() => { car.stop(); sub.stop(); vib.stop(); });
    car.start(t); sub.start(t); vib.start(t);
    car.stop(t + d + 0.03); sub.stop(t + d + 0.03); vib.stop(t + d + 0.03);
    car.onended = () => {
      untrackVoice(v);
      car.disconnect(); sub.disconnect(); subG.disconnect(); vib.disconnect(); vibG.disconnect(); outG.disconnect();
      bps.forEach(({ bp, fg }) => { bp.disconnect(); fg.disconnect(); });
    };
  }

  function playBass(midi, t, dur, voice, vol) {
    const bus = trackBus; if (!bus || !(vol > 0.001)) return;
    const d = Math.max(dur, 0.08), f0 = midiToFreq(midi);
    const f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'lowpass';
    if (voice === 'pureSub') {
      const o = ctx.createOscillator();
      o.type = 'sine'; o.frequency.setValueAtTime(f0, t);
      f.frequency.setValueAtTime(160, t);
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.44), t + 0.012); g.gain.exponentialRampToValueAtTime(0.001, t + d); g.gain.linearRampToValueAtTime(0.0, t + d + 0.02);
      o.connect(f); f.connect(g); g.connect(bus.synthBus);
      const v = trackVoice(() => o.stop());
      o.start(t); o.stop(t + d + 0.04);
      o.onended = () => { untrackVoice(v); o.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'slide808') {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f0 * 0.5, t); o.frequency.exponentialRampToValueAtTime(f0, t + Math.min(0.16, d * 0.45));
      f.frequency.setValueAtTime(320, t);
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.36, t + 0.01); g.gain.linearRampToValueAtTime(0.0, t + d);
      o.connect(f); f.connect(g); g.connect(bus.synthBus);
      const v = trackVoice(() => o.stop());
      o.start(t); o.stop(t + d + 0.03);
      o.onended = () => { untrackVoice(v); o.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'wobbleBass') {
      const o = ctx.createOscillator(), sub = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      o.type = 'sawtooth'; sub.type = 'sine'; o.frequency.setValueAtTime(f0, t); sub.frequency.setValueAtTime(f0 * 0.5, t);
      lfo.type = 'sine'; lfo.frequency.setValueAtTime(6.5, t);
      lg.gain.setValueAtTime(560, t); lg.gain.exponentialRampToValueAtTime(180, t + d);
      f.frequency.setValueAtTime(720, t); f.Q.value = 6.5;
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.26, t + 0.01); g.gain.linearRampToValueAtTime(0.0, t + d);
      lfo.connect(lg); lg.connect(f.frequency);
      o.connect(f); sub.connect(f); f.connect(g); g.connect(bus.synthBus);
      const v = trackVoice(() => { o.stop(); sub.stop(); lfo.stop(); });
      o.start(t); sub.start(t); lfo.start(t); o.stop(t + d + 0.03); sub.stop(t + d + 0.03); lfo.stop(t + d + 0.03);
      o.onended = () => { untrackVoice(v); o.disconnect(); sub.disconnect(); lfo.disconnect(); lg.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'djentBass') {
      const o = ctx.createOscillator(), sh = ctx.createWaveShaper();
      o.type = 'square';
      o.frequency.setValueAtTime(f0 * 1.3, t); o.frequency.exponentialRampToValueAtTime(f0, t + 0.03);
      sh.curve = hardClipCurve;
      const dd = Math.min(d, 0.42);
      f.frequency.setValueAtTime(1500, t); f.frequency.exponentialRampToValueAtTime(300, t + Math.min(dd, 0.3)); f.Q.value = 1.2;
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.30), t + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + dd); g.gain.linearRampToValueAtTime(0.0, t + dd + 0.02);
      o.connect(sh); sh.connect(f); f.connect(g); g.connect(bus.synthBus);
      const v = trackVoice(() => o.stop());
      o.start(t); o.stop(t + dd + 0.04);
      o.onended = () => { untrackVoice(v); o.disconnect(); sh.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'slapBass') {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f0 * 2.2, t); o.frequency.exponentialRampToValueAtTime(f0, t + 0.035);
      f.type = 'bandpass'; f.frequency.setValueAtTime(2600, t); f.frequency.exponentialRampToValueAtTime(420, t + Math.min(d, 0.25)); f.Q.value = 1.1;
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.34, t + 0.005); g.gain.linearRampToValueAtTime(0.0, t + d);
      o.connect(f); f.connect(g); g.connect(bus.synthBus);
      const v = trackVoice(() => o.stop());
      o.start(t); o.stop(t + d + 0.03);
      o.onended = () => { untrackVoice(v); o.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'fmBass') {
      // Classic 90s DX7 FM house / garage / synthwave punch bass
      const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain();
      car.type = 'sine'; mod.type = 'sine';
      car.frequency.setValueAtTime(f0, t); mod.frequency.setValueAtTime(f0 * 2.0, t);
      mg.gain.setValueAtTime(f0 * 3.8, t); mg.gain.exponentialRampToValueAtTime(Math.max(12, f0 * 0.35), t + Math.min(0.14, d * 0.7));
      f.frequency.setValueAtTime(2200, t); f.frequency.exponentialRampToValueAtTime(340, t + Math.min(0.24, d));
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.36), t + 0.005); g.gain.exponentialRampToValueAtTime(0.001, t + Math.max(0.06, d)); g.gain.linearRampToValueAtTime(0.0, t + d + 0.02);
      mod.connect(mg); mg.connect(car.frequency); car.connect(f); f.connect(g); g.connect(bus.synthBus);
      const v = trackVoice(() => { car.stop(); mod.stop(); });
      car.start(t); mod.start(t); car.stop(t + d + 0.03); mod.stop(t + d + 0.03);
      car.onended = () => { untrackVoice(v); car.disconnect(); mod.disconnect(); mg.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'dubSub') {
      const o = ctx.createOscillator(), o2 = ctx.createOscillator();
      o.type = 'sine'; o2.type = 'triangle';
      o.frequency.setValueAtTime(f0, t); o2.frequency.setValueAtTime(f0 * 0.5, t);
      f.type = 'lowpass'; f.frequency.setValueAtTime(260, t); f.Q.value = 1.2;
      const g2 = ctx.createGain(); g2.gain.value = 0.25;
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.42), t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + Math.min(d, 0.72)); g.gain.linearRampToValueAtTime(0.0, t + Math.min(d, 0.72) + 0.03);
      o.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(bus.synthBus);
      const v = trackVoice(() => { o.stop(); o2.stop(); });
      const stopT = t + Math.min(d, 0.72) + 0.05;
      o.start(t); o2.start(t); o.stop(stopT); o2.stop(stopT);
      o.onended = () => { untrackVoice(v); o.disconnect(); o2.disconnect(); g2.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'tubaOompah') {
      const o = ctx.createOscillator(), o2 = ctx.createOscillator();
      o.type = 'triangle'; o2.type = 'sawtooth';
      o.frequency.setValueAtTime(f0 * 1.02, t); o.frequency.exponentialRampToValueAtTime(f0, t + 0.025);
      o2.frequency.setValueAtTime(f0, t);
      const g2 = ctx.createGain(); g2.gain.value = 0.28;
      f.type = 'lowpass'; f.Q.value = 1.8;
      f.frequency.setValueAtTime(420, t); f.frequency.exponentialRampToValueAtTime(180, t + Math.min(d, 0.36));
      const dd = Math.min(d, 0.38);
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.38), t + 0.016);
      g.gain.exponentialRampToValueAtTime(0.001, t + dd); g.gain.linearRampToValueAtTime(0.0, t + dd + 0.025);
      o.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(bus.synthBus);
      const v = trackVoice(() => { o.stop(); o2.stop(); });
      o.start(t); o2.start(t); o.stop(t + dd + 0.04); o2.stop(t + dd + 0.04);
      o.onended = () => { untrackVoice(v); o.disconnect(); o2.disconnect(); g2.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'chainsawBass') {
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), sh = ctx.createWaveShaper();
      o1.type = 'sawtooth'; o2.type = 'square';
      o1.frequency.setValueAtTime(f0 * 1.35, t); o1.frequency.exponentialRampToValueAtTime(f0, t + 0.035);
      o2.frequency.setValueAtTime(f0 * 0.675, t); o2.frequency.exponentialRampToValueAtTime(f0 * 0.5, t + 0.04);
      sh.curve = hardClipCurve;
      f.type = 'lowpass'; f.Q.value = 5.2;
      f.frequency.setValueAtTime(1900, t); f.frequency.exponentialRampToValueAtTime(240, t + Math.min(d, 0.34));
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.28), t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t + d); g.gain.linearRampToValueAtTime(0.0, t + d + 0.025);
      o1.connect(sh); o2.connect(sh); sh.connect(f); f.connect(g); g.connect(bus.synthBus);
      const v = trackVoice(() => { o1.stop(); o2.stop(); });
      o1.start(t); o2.start(t); o1.stop(t + d + 0.04); o2.stop(t + d + 0.04);
      o1.onended = () => { untrackVoice(v); o1.disconnect(); o2.disconnect(); sh.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'uprightBass') {
      const o = ctx.createOscillator(), o2 = ctx.createOscillator();
      o.type = 'triangle'; o2.type = 'sine';
      o.frequency.setValueAtTime(f0, t); o2.frequency.setValueAtTime(f0 * 2, t);
      f.frequency.setValueAtTime(520, t);
      const dd = Math.min(d, 0.55);
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.36), t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + dd); g.gain.linearRampToValueAtTime(0.0, t + dd + 0.02);
      o.connect(f); o2.connect(f); f.connect(g); g.connect(bus.synthBus);
      const v = trackVoice(() => { o.stop(); o2.stop(); });
      o.start(t); o2.start(t); o.stop(t + dd + 0.04); o2.stop(t + dd + 0.04);
      o.onended = () => { untrackVoice(v); o.disconnect(); o2.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'neuroGrowl') {
      const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain();
      car.type = 'sawtooth'; mod.type = 'sine';
      car.frequency.setValueAtTime(f0, t); mod.frequency.setValueAtTime(f0 * 2.0, t);
      mg.gain.setValueAtTime(f0 * 1.4, t); mg.gain.exponentialRampToValueAtTime(15, t + d);
      f.frequency.setValueAtTime(1600, t); f.frequency.exponentialRampToValueAtTime(220, t + d); f.Q.value = 4.5;
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.28, t + 0.015); g.gain.linearRampToValueAtTime(0.0, t + d);
      mod.connect(mg); mg.connect(car.frequency); car.connect(f); f.connect(g); g.connect(bus.synthBus);
      const v = trackVoice(() => { car.stop(); mod.stop(); });
      car.start(t); mod.start(t); car.stop(t + d + 0.03); mod.stop(t + d + 0.03);
      car.onended = () => { untrackVoice(v); car.disconnect(); mod.disconnect(); mg.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'reese') {
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
      o1.type = 'sawtooth'; o2.type = 'sawtooth'; o1.frequency.setValueAtTime(f0, t); o2.frequency.setValueAtTime(f0, t);
      o1.detune.value = -12; o2.detune.value = 12; f.frequency.setValueAtTime(820, t); f.Q.value = 1.8;
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.22, t + 0.02); g.gain.linearRampToValueAtTime(0.0, t + d);
      o1.connect(f); o2.connect(f); f.connect(g); g.connect(bus.synthBus);
      const v = trackVoice(() => { o1.stop(); o2.stop(); });
      o1.start(t); o2.start(t); o1.stop(t + d + 0.03); o2.stop(t + d + 0.03);
      o1.onended = () => { untrackVoice(v); o1.disconnect(); o2.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'offbeatEDM') {
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), sub = ctx.createOscillator();
      o1.type = 'sawtooth'; o2.type = 'sawtooth'; sub.type = 'sine';
      o1.frequency.setValueAtTime(f0, t); o2.frequency.setValueAtTime(f0, t); sub.frequency.setValueAtTime(f0 * 0.5, t);
      o1.detune.value = -10; o2.detune.value = 10;
      f.Q.value = 2.8; f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(240, t + Math.min(d, 0.22));
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.26, t + 0.008); g.gain.linearRampToValueAtTime(0.0, t + d);
      o1.connect(f); o2.connect(f); f.connect(g); sub.connect(g); g.connect(bus.synthBus);
      const v = trackVoice(() => { o1.stop(); o2.stop(); sub.stop(); });
      o1.start(t); o2.start(t); sub.start(t);
      o1.stop(t + d + 0.03); o2.stop(t + d + 0.03); sub.stop(t + d + 0.03);
      o1.onended = () => { untrackVoice(v); o1.disconnect(); o2.disconnect(); sub.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'rollingTrance') {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t);
      f.Q.value = 3.2; f.frequency.setValueAtTime(2100, t); f.frequency.exponentialRampToValueAtTime(195, t + Math.min(d * 0.85, 0.11));
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.28, t + 0.005); g.gain.linearRampToValueAtTime(0.0, t + d);
      o.connect(f); f.connect(g); g.connect(bus.synthBus);
      const v = trackVoice(() => o.stop());
      o.start(t); o.stop(t + d + 0.02);
      o.onended = () => { untrackVoice(v); o.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    const o = ctx.createOscillator();
    if (voice === 'acid303') {
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f0 * 1.04, t); o.frequency.exponentialRampToValueAtTime(f0, t + 0.045);
      f.Q.value = 9.0; f.frequency.setValueAtTime(2600, t); f.frequency.exponentialRampToValueAtTime(190, t + d * 0.85);
    } else if (voice === 'synthwavePluck') {
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t);
      f.Q.value = 2.4; f.frequency.setValueAtTime(2200, t); f.frequency.exponentialRampToValueAtTime(260, t + 0.14);
    } else if (voice === 'clippedPhonk808') {
      o.type = 'sine'; o.frequency.setValueAtTime(f0 * 1.8, t); o.frequency.exponentialRampToValueAtTime(f0, t + 0.055);
      const sh = ctx.createWaveShaper(); sh.curve = hardClipCurve; f.frequency.setValueAtTime(420, t);
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.34, t + 0.008); g.gain.linearRampToValueAtTime(0.0, t + d);
      o.connect(sh); sh.connect(f); f.connect(g); g.connect(bus.synthBus);
      const v = trackVoice(() => o.stop());
      o.start(t); o.stop(t + d + 0.03);
      o.onended = () => { untrackVoice(v); o.disconnect(); sh.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    } else {
      o.type = 'sine'; o.frequency.setValueAtTime(f0, t); f.frequency.setValueAtTime(300, t);
    }
    g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.32, t + 0.01); g.gain.linearRampToValueAtTime(0.0, t + d);
    o.connect(f); f.connect(g); g.connect(bus.synthBus);
    const v = trackVoice(() => o.stop());
    o.start(t); o.stop(t + d + 0.03);
    o.onended = () => { untrackVoice(v); o.disconnect(); f.disconnect(); g.disconnect(); };
  }

  function playChord(notes, t, dur, voice, vol) {
    const bus = trackBus; if (!bus) return;
    if (voice === 'reggaeSkank') {
      const dd = Math.min(dur, 0.16);
      const skankAmp = (vol * 0.16) / Math.sqrt(notes.length);
      notes.forEach((m, i) => {
        const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        o1.type = 'triangle'; o2.type = 'sawtooth';
        o1.frequency.setValueAtTime(midiToFreq(m), t); o2.frequency.setValueAtTime(midiToFreq(m + 12), t);
        const og = ctx.createGain(); og.gain.value = 0.22;
        f.type = 'bandpass'; f.frequency.setValueAtTime(1450, t); f.Q.value = 1.4;
        const st = t + i * 0.008;
        g.gain.setValueAtTime(0.0, st); g.gain.linearRampToValueAtTime(Math.max(0.0015, skankAmp), st + 0.006);
        g.gain.exponentialRampToValueAtTime(0.001, st + dd); g.gain.linearRampToValueAtTime(0.0, st + dd + 0.015);
        o1.connect(f); o2.connect(og); og.connect(f); f.connect(g); g.connect(bus.synthBus);
        const v = trackVoice(() => { o1.stop(); o2.stop(); });
        o1.start(st); o2.start(st); o1.stop(st + dd + 0.03); o2.stop(st + dd + 0.03);
        o1.onended = () => { untrackVoice(v); o1.disconnect(); o2.disconnect(); og.disconnect(); f.disconnect(); g.disconnect(); };
      });
      return;
    }
    if (voice === 'argentChug') {
      const chugNotes = [notes[0] - 12, notes[0] - 5, notes[0]];
      const dd = Math.min(dur, 0.55);
      const chugAmp = (vol * 0.14) / Math.sqrt(chugNotes.length);
      chugNotes.forEach(m => {
        const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), sh = ctx.createWaveShaper(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        o1.type = 'sawtooth'; o2.type = 'sawtooth';
        o1.frequency.setValueAtTime(midiToFreq(m), t); o2.frequency.setValueAtTime(midiToFreq(m), t);
        o1.detune.value = -9; o2.detune.value = 9;
        sh.curve = hardClipCurve;
        f.type = 'lowpass'; f.Q.value = 2.6;
        f.frequency.setValueAtTime(1850, t); f.frequency.exponentialRampToValueAtTime(380, t + dd);
        g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, chugAmp), t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.001, t + dd); g.gain.linearRampToValueAtTime(0.0, t + dd + 0.02);
        o1.connect(sh); o2.connect(sh); sh.connect(f); f.connect(g); g.connect(bus.synthBus);
        const v = trackVoice(() => { o1.stop(); o2.stop(); });
        o1.start(t); o2.start(t); o1.stop(t + dd + 0.035); o2.stop(t + dd + 0.035);
        o1.onended = () => { untrackVoice(v); o1.disconnect(); o2.disconnect(); sh.disconnect(); f.disconnect(); g.disconnect(); };
      });
      return;
    }
    const amp = (vol * 0.12) / Math.sqrt(notes.length);
    const d = voice === 'dubStab' ? Math.min(dur, 0.24)
      : (voice === 'houseOrgan' ? Math.min(dur, 0.34)
        : (voice === 'tranceGate' ? Math.min(dur, 0.22)
          : (voice === 'grandPiano' ? Math.min(dur, 0.95)
            : (voice === 'trancePiano' ? Math.min(dur, 0.6)
              : (voice === 'nylonPluck' ? Math.min(dur, 0.5) : Math.max(dur, 0.2))))));
    notes.forEach((m, i) => {
      const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = (voice === 'rhodes' || voice === 'houseOrgan' || voice === 'grandPiano' || voice === 'trancePiano' || voice === 'nylonPluck' || voice === 'strumGuitar') ? 'triangle' : 'sawtooth';
      o.frequency.setValueAtTime(midiToFreq(m), t);
      o.detune.value = (i % 2 === 0 ? 1 : -1) * ((voice === 'supersaw' || voice === 'tranceGate' || voice === 'futureSwell') ? 16 : (voice === 'tapeBrass' ? 9 : 4));
      f.type = 'lowpass';
      if (voice === 'dubStab') { f.Q.value = 5.5; f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(320, t + d); }
      else if (voice === 'tranceGate') { f.Q.value = 2.4; f.frequency.setValueAtTime(3600, t); f.frequency.exponentialRampToValueAtTime(620, t + d); }
      else if (voice === 'futureSwell') {
        f.Q.value = 2.6;
        f.frequency.setValueAtTime(340, t);
        f.frequency.exponentialRampToValueAtTime(3600, t + Math.min(0.28, d * 0.42));
        f.frequency.exponentialRampToValueAtTime(780, t + d);
      }
      else if (voice === 'tapeBrass') { f.frequency.setValueAtTime(420, t); f.frequency.linearRampToValueAtTime(1650, t + Math.min(0.45, d * 0.5)); }
      else if (voice === 'grandPiano') { f.frequency.setValueAtTime(3800, t); f.frequency.exponentialRampToValueAtTime(900, t + d); }
      else if (voice === 'trancePiano') { f.frequency.setValueAtTime(5200, t); f.frequency.exponentialRampToValueAtTime(1400, t + d); }
      else if (voice === 'nylonPluck') { f.frequency.setValueAtTime(1300, t); f.frequency.exponentialRampToValueAtTime(500, t + d); }
      else if (voice === 'stringSection') { f.frequency.setValueAtTime(2500, t); }
      else if (voice === 'strumGuitar') { f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(800, t + d); }
      else { f.frequency.setValueAtTime(voice === 'darkDrone' ? 460 : (voice === 'houseOrgan' ? 2100 : 1700), t); }
      const st = t + (voice === 'rhodes' ? i * 0.012 : (voice === 'strumGuitar' ? i * 0.028 : 0));
      const atk = voice === 'futureSwell' ? Math.min(0.18, d * 0.35)
        : (voice === 'stringSection' ? 0.35
          : ((voice === 'supersaw' || voice === 'darkDrone' || voice === 'tapeBrass') ? 0.20 : 0.012));
      g.gain.setValueAtTime(0.0, st); g.gain.linearRampToValueAtTime(amp, st + atk); g.gain.linearRampToValueAtTime(0.0, st + d);
      o.connect(f); f.connect(g); g.connect(bus.synthBus);
      const v = trackVoice(() => o.stop());
      o.start(st); o.stop(st + d + 0.03);
      o.onended = () => { untrackVoice(v); o.disconnect(); f.disconnect(); g.disconnect(); };
    });
  }

  function playLead(midi, t, dur, voice, vol, art) {
    const bus = trackBus; if (!bus || !(vol > 0.001)) return;
    const d = Math.max(dur, 0.09), f0 = midiToFreq(midi);
    const glideSemis = (art && art.glide) ? clamp(art.glide, -4, 4, 0) : 0;
    const vibCents = (art && art.vib) ? clamp(art.vib, 0, 18, 0) : 0;
    const fStart = glideSemis ? midiToFreq(midi + glideSemis) : f0;
    const glideDur = Math.min(0.06, d * 0.28);
    if (voice === 'talkboxLead') {
      const vA = Math.abs(Math.round(midi)) % VOWEL_FORMANTS.length;
      const vB = (vA + 2) % VOWEL_FORMANTS.length;
      playFormantVoice(midi, t, d, vol * 0.92, vA, vB, glideSemis ? Math.abs(glideSemis) : 1.5, bus.autoPanBus);
      return;
    }
    if (voice === 'vocalLead') {
      const vA = Math.abs(Math.round(midi)) % VOWEL_FORMANTS.length;
      const vB = (vA + 3) % VOWEL_FORMANTS.length;
      playFormantVoice(midi, t, d, vol * 1.0, vA, vB, glideSemis ? Math.abs(glideSemis) : 0, bus.synthBus);
      return;
    }
    if (voice === 'supersawLead') {
      const g = ctx.createGain(), fl = ctx.createBiquadFilter();
      fl.type = 'lowpass'; fl.frequency.setValueAtTime(3400, t); fl.frequency.exponentialRampToValueAtTime(1200, t + d);
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.13, t + 0.012); g.gain.linearRampToValueAtTime(0.0, t + d);
      fl.connect(g); g.connect(bus.autoPanBus);
      const oscs = [-14, 0, 14].map(det => {
        const o = ctx.createOscillator(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(fStart, t);
        if (glideSemis) o.frequency.exponentialRampToValueAtTime(f0, t + glideDur);
        o.detune.value = det;
        o.connect(fl); return o;
      });
      const v = trackVoice(() => oscs.forEach(o => o.stop()));
      oscs.forEach(o => { o.start(t); o.stop(t + d + 0.03); });
      oscs[0].onended = () => { untrackVoice(v); oscs.forEach(o => o.disconnect()); fl.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'saxLead') {
      const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), vib = ctx.createOscillator(), vg = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t);
      vib.type = 'sine'; vib.frequency.setValueAtTime(5.4, t); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(5, t + Math.min(0.3, d * 0.6));
      vib.connect(vg); vg.connect(o.detune);
      f.type = 'bandpass'; f.Q.value = 1.1; f.frequency.setValueAtTime(850, t); f.frequency.linearRampToValueAtTime(1450, t + Math.min(0.12, d * 0.4));
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.16, t + 0.035); g.gain.linearRampToValueAtTime(0.0, t + d);
      o.connect(f); f.connect(g); g.connect(bus.autoPanBus);
      const v = trackVoice(() => { o.stop(); vib.stop(); });
      o.start(t); vib.start(t); o.stop(t + d + 0.03); vib.stop(t + d + 0.03);
      o.onended = () => { untrackVoice(v); o.disconnect(); vib.disconnect(); vg.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'melodica') {
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), vib = ctx.createOscillator(), vg = ctx.createGain();
      o1.type = 'square'; o2.type = 'triangle';
      o1.frequency.setValueAtTime(fStart, t); o2.frequency.setValueAtTime(fStart, t);
      if (glideSemis) { o1.frequency.exponentialRampToValueAtTime(f0, t + glideDur); o2.frequency.exponentialRampToValueAtTime(f0, t + glideDur); }
      const g2 = ctx.createGain(); g2.gain.value = 0.55;
      vib.type = 'sine'; vib.frequency.setValueAtTime(5.2, t);
      vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(6.5, t + Math.min(0.24, d * 0.5));
      vib.connect(vg); vg.connect(o1.detune); vg.connect(o2.detune);
      f.type = 'lowpass'; f.frequency.setValueAtTime(1600, t); f.Q.value = 1.1;
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.14, t + 0.025); g.gain.linearRampToValueAtTime(0.0, t + d);
      o1.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(bus.autoPanBus);
      const v = trackVoice(() => { o1.stop(); o2.stop(); vib.stop(); });
      o1.start(t); o2.start(t); vib.start(t); o1.stop(t + d + 0.03); o2.stop(t + d + 0.03); vib.stop(t + d + 0.03);
      o1.onended = () => { untrackVoice(v); o1.disconnect(); o2.disconnect(); g2.disconnect(); vib.disconnect(); vg.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'accordion') {
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o1.type = 'sawtooth'; o2.type = 'triangle';
      o1.frequency.setValueAtTime(fStart, t); o2.frequency.setValueAtTime(fStart, t);
      if (glideSemis) { o1.frequency.exponentialRampToValueAtTime(f0, t + glideDur); o2.frequency.exponentialRampToValueAtTime(f0, t + glideDur); }
      o1.detune.value = -6; o2.detune.value = 6;
      f.type = 'lowpass'; f.frequency.setValueAtTime(2200, t); f.Q.value = 1.6;
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.14, t + 0.018); g.gain.linearRampToValueAtTime(0.0, t + d);
      o1.connect(f); o2.connect(f); f.connect(g); g.connect(bus.autoPanBus);
      const v = trackVoice(() => { o1.stop(); o2.stop(); });
      o1.start(t); o2.start(t); o1.stop(t + d + 0.03); o2.stop(t + d + 0.03);
      o1.onended = () => { untrackVoice(v); o1.disconnect(); o2.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'hellScream') {
      const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), sh = ctx.createWaveShaper(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      car.type = 'sawtooth'; mod.type = 'square';
      car.frequency.setValueAtTime(f0 * 1.4, t); car.frequency.exponentialRampToValueAtTime(f0, t + Math.min(0.06, d * 0.35));
      mod.frequency.setValueAtTime(f0 * 1.414, t);
      mg.gain.setValueAtTime(f0 * 1.8, t); mg.gain.exponentialRampToValueAtTime(Math.max(10, f0 * 0.25), t + d);
      sh.curve = hardClipCurve;
      f.type = 'bandpass'; f.Q.value = 3.6;
      f.frequency.setValueAtTime(1950, t); f.frequency.exponentialRampToValueAtTime(680, t + d);
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.18), t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + d); g.gain.linearRampToValueAtTime(0.0, t + d + 0.025);
      mod.connect(mg); mg.connect(car.frequency); car.connect(sh); sh.connect(f); f.connect(g); g.connect(bus.autoPanBus);
      const v = trackVoice(() => { car.stop(); mod.stop(); });
      car.start(t); mod.start(t); car.stop(t + d + 0.04); mod.stop(t + d + 0.04);
      car.onended = () => { untrackVoice(v); car.disconnect(); mod.disconnect(); mg.disconnect(); sh.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'theremin') {
      const o = ctx.createOscillator(), g = ctx.createGain(), vib = ctx.createOscillator(), vg = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f0 * 0.93, t); o.frequency.exponentialRampToValueAtTime(f0, t + Math.min(0.14, d * 0.5));
      vib.type = 'sine'; vib.frequency.setValueAtTime(5.0, t); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(7, t + Math.min(0.4, d * 0.7));
      vib.connect(vg); vg.connect(o.detune);
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.20, t + 0.06); g.gain.linearRampToValueAtTime(0.0, t + d);
      o.connect(g); g.connect(bus.autoPanBus);
      const v = trackVoice(() => { o.stop(); vib.stop(); });
      o.start(t); vib.start(t); o.stop(t + d + 0.03); vib.stop(t + d + 0.03);
      o.onended = () => { untrackVoice(v); o.disconnect(); vib.disconnect(); vg.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'grandPiano') {
      const g = ctx.createGain(), fl = ctx.createBiquadFilter();
      fl.type = 'lowpass'; fl.frequency.setValueAtTime(3600, t); fl.frequency.exponentialRampToValueAtTime(800, t + d);
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.24), t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + d); g.gain.linearRampToValueAtTime(0.0, t + d + 0.02);
      fl.connect(g); g.connect(bus.autoPanBus);
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
      o1.type = 'triangle'; o1.frequency.setValueAtTime(f0, t);
      o2.type = 'sine'; o2.frequency.setValueAtTime(f0 * 2, t);
      const g2 = ctx.createGain(); g2.gain.value = 0.35;
      o1.connect(fl); o2.connect(g2); g2.connect(fl);
      const v = trackVoice(() => { o1.stop(); o2.stop(); });
      o1.start(t); o2.start(t); o1.stop(t + d + 0.04); o2.stop(t + d + 0.04);
      o1.onended = () => { untrackVoice(v); o1.disconnect(); o2.disconnect(); g2.disconnect(); fl.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'karplusPluck' || voice === 'nylonLead') {
      const damp = voice === 'nylonLead' ? 0.9965 : 0.992;
      const len = Math.max(1, Math.floor(ctx.sampleRate * Math.min(d, 0.8)));
      const period = Math.max(2, Math.round(ctx.sampleRate / f0));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < period && i < len; i++) data[i] = Math.random() * 2 - 1;
      for (let i = period; i < len; i++) data[i] = damp * 0.5 * (data[i - period] + data[i - period + 1]);
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buf; g.gain.setValueAtTime(vol * 0.28, t); g.gain.linearRampToValueAtTime(0.0, t + d);
      src.connect(g); g.connect(bus.autoPanBus);
      const v = trackVoice(() => src.stop());
      src.start(t); src.stop(t + d + 0.02);
      src.onended = () => { untrackVoice(v); src.disconnect(); g.disconnect(); };
      return;
    }
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = (voice === 'retroSquare' || voice === 'chiptune') ? 'square' : ((voice === 'acidLead' || voice === 'synthGuitar') ? 'sawtooth' : 'sine');
    o.frequency.setValueAtTime(voice === 'chiptune' ? f0 : fStart, t);
    if (glideSemis && voice !== 'chiptune') o.frequency.exponentialRampToValueAtTime(f0, t + glideDur);
    let vib = null, vg = null;
    if (vibCents > 0 && d >= 0.25 && voice !== 'chiptune') {
      vib = ctx.createOscillator(); vg = ctx.createGain();
      vib.type = 'sine'; vib.frequency.setValueAtTime(5.2, t);
      vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(vibCents, t + Math.min(0.22, d * 0.5));
      vib.connect(vg); vg.connect(o.detune);
    }
    if (voice === 'chiptune') { o.frequency.setValueAtTime(f0 * 1.25, t + d * 0.33); o.frequency.setValueAtTime(f0 * 1.5, t + d * 0.66); }
    f.type = voice === 'synthGuitar' ? 'bandpass' : 'lowpass';
    f.frequency.setValueAtTime(voice === 'flute' ? 1400 : (voice === 'synthGuitar' ? 1650 : 2800), t);
    if (voice === 'acidLead') { f.Q.value = 6.5; f.frequency.exponentialRampToValueAtTime(420, t + d); }
    if (voice === 'synthGuitar') {
      f.Q.value = 1.6; const sh = ctx.createWaveShaper(); sh.curve = hardClipCurve;
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.14, t + 0.01); g.gain.linearRampToValueAtTime(0.0, t + d);
      o.connect(sh); sh.connect(f); f.connect(g); g.connect(bus.autoPanBus);
      const v = trackVoice(() => { o.stop(); if (vib) vib.stop(); });
      o.start(t); if (vib) vib.start(t); o.stop(t + d + 0.025); if (vib) vib.stop(t + d + 0.025);
      o.onended = () => { untrackVoice(v); o.disconnect(); if (vib) { vib.disconnect(); vg.disconnect(); } sh.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.15, t + (voice === 'flute' ? 0.04 : 0.01)); g.gain.linearRampToValueAtTime(0.0, t + d);
    o.connect(f); f.connect(g); g.connect(bus.autoPanBus);
    const v = trackVoice(() => { o.stop(); if (vib) vib.stop(); });
    o.start(t); if (vib) vib.start(t); o.stop(t + d + 0.025); if (vib) vib.stop(t + d + 0.025);
    o.onended = () => { untrackVoice(v); o.disconnect(); if (vib) { vib.disconnect(); vg.disconnect(); } f.disconnect(); g.disconnect(); };
  }

  function playArp(midi, t, dur, voice, vol) {
    const bus = trackBus; if (!bus || !(vol > 0.001)) return;
    const d = Math.max(dur, 0.06), f0 = midiToFreq(midi);
    if (voice === 'glassArp') { playFMBell(midi, t, d * 1.4, 'glassMarimba', vol * 0.85); return; }
    if (voice === 'chipArp') {
      // Classic 8-bit NES/GameBoy rapid pulse arpeggio
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(f0, t);
      o.frequency.setValueAtTime(f0 * 1.25, t + d * 0.33);
      o.frequency.setValueAtTime(f0 * 1.5, t + d * 0.66);
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.11, t + 0.004); g.gain.linearRampToValueAtTime(0.0, t + d * 0.95);
      o.connect(g); g.connect(bus.autoPanBus);
      const v = trackVoice(() => o.stop());
      o.start(t); o.stop(t + d + 0.02);
      o.onended = () => { untrackVoice(v); o.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'kotoArp') {
      // Plucked eastern koto / pentatonic string arp
      const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth'; o2.type = 'triangle';
      o.frequency.setValueAtTime(f0 * 1.03, t); o.frequency.exponentialRampToValueAtTime(f0, t + 0.018);
      o2.frequency.setValueAtTime(f0 * 2.0, t);
      f.type = 'bandpass'; f.Q.value = 2.4; f.frequency.setValueAtTime(Math.min(4800, f0 * 5.2), t); f.frequency.exponentialRampToValueAtTime(Math.max(420, f0 * 1.6), t + d * 1.2);
      const dd = d * 1.35;
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.19), t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + dd); g.gain.linearRampToValueAtTime(0.0, t + dd + 0.02);
      o.connect(f); o2.connect(f); f.connect(g); g.connect(bus.autoPanBus);
      const v = trackVoice(() => { o.stop(); o2.stop(); });
      o.start(t); o2.start(t); o.stop(t + dd + 0.03); o2.stop(t + dd + 0.03);
      o.onended = () => { untrackVoice(v); o.disconnect(); o2.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'lofiKeysArp') {
      // Soft dusty muted Rhodes electric-piano arpeggio
      const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), g2 = ctx.createGain();
      o.type = 'triangle'; o2.type = 'sine';
      o.frequency.setValueAtTime(f0, t); o2.frequency.setValueAtTime(f0 * 3.0, t);
      g2.gain.value = 0.14;
      f.type = 'lowpass'; f.frequency.setValueAtTime(1650, t); f.frequency.exponentialRampToValueAtTime(520, t + d * 1.4);
      const dd = d * 1.45;
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.16), t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + dd); g.gain.linearRampToValueAtTime(0.0, t + dd + 0.02);
      o.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(bus.autoPanBus);
      const v = trackVoice(() => { o.stop(); o2.stop(); });
      o.start(t); o2.start(t); o.stop(t + dd + 0.03); o2.stop(t + dd + 0.03);
      o.onended = () => { untrackVoice(v); o.disconnect(); o2.disconnect(); g2.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'dubPingArp') {
      // Resonant dub-techno filtered ping sequence
      const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t);
      f.type = 'bandpass'; f.Q.value = 9.5;
      f.frequency.setValueAtTime(Math.min(4200, f0 * 6.0), t); f.frequency.exponentialRampToValueAtTime(Math.max(240, f0 * 1.2), t + d * 0.9);
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.22), t + 0.005); g.gain.exponentialRampToValueAtTime(0.001, t + d); g.gain.linearRampToValueAtTime(0.0, t + d + 0.02);
      o.connect(f); f.connect(g); g.connect(bus.autoPanBus);
      const v = trackVoice(() => o.stop());
      o.start(t); o.stop(t + d + 0.03);
      o.onended = () => { untrackVoice(v); o.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'harpGliss') {
      const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), g2 = ctx.createGain();
      o.type = 'triangle'; o2.type = 'sine';
      o.frequency.setValueAtTime(f0, t); o2.frequency.setValueAtTime(f0 * 2, t);
      g2.gain.value = 0.3;
      f.type = 'lowpass'; f.frequency.setValueAtTime(3800, t);
      const dd = d * 1.6;
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.13), t + 0.015); g.gain.exponentialRampToValueAtTime(0.001, t + dd); g.gain.linearRampToValueAtTime(0.0, t + dd + 0.02);
      o.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(bus.autoPanBus);
      const v = trackVoice(() => { o.stop(); o2.stop(); });
      o.start(t); o2.start(t); o.stop(t + dd + 0.04); o2.stop(t + dd + 0.04);
      o.onended = () => { untrackVoice(v); o.disconnect(); o2.disconnect(); g2.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = voice === 'cyberPulse' ? 'square' : 'sawtooth'; o.frequency.setValueAtTime(f0, t);
    f.type = 'lowpass'; f.Q.value = voice === 'acidSeq' ? 7.5 : 2.2;
    f.frequency.setValueAtTime(voice === 'synthwaveArp' ? 2400 : 3200, t);
    f.frequency.exponentialRampToValueAtTime(voice === 'acidSeq' ? 280 : 520, t + d);
    g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.14, t + 0.006); g.gain.linearRampToValueAtTime(0.0, t + d);
    o.connect(f); f.connect(g); g.connect(bus.autoPanBus);
    const v = trackVoice(() => o.stop());
    o.start(t); o.stop(t + d + 0.02);
    o.onended = () => { untrackVoice(v); o.disconnect(); f.disconnect(); g.disconnect(); };
  }

  function playFMBell(midi, t, dur, voice, vol) {
    const bus = trackBus; if (!bus || !(vol > 0.001)) return;
    const cf = midiToFreq(midi), d = Math.max(dur, 0.12);
    if (voice === 'handpan') {
      // Warm resonant steel handpan / tongue drum (fundamental + octave + fifth overtone)
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), o3 = ctx.createOscillator();
      const g = ctx.createGain(), g2 = ctx.createGain(), g3 = ctx.createGain(), f = ctx.createBiquadFilter();
      const fBase = midiToFreq(Math.min(midi, 76));
      o1.type = 'sine'; o2.type = 'sine'; o3.type = 'triangle';
      o1.frequency.setValueAtTime(fBase, t); o2.frequency.setValueAtTime(fBase * 2.0, t); o3.frequency.setValueAtTime(fBase * 2.996, t);
      g2.gain.value = 0.34; g3.gain.value = 0.16;
      f.type = 'lowpass'; f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(680, t + d);
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.22), t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + d); g.gain.linearRampToValueAtTime(0.0, t + d + 0.03);
      o1.connect(f); o2.connect(g2); g2.connect(f); o3.connect(g3); g3.connect(f); f.connect(g); g.connect(bus.autoPanBus);
      const v = trackVoice(() => { o1.stop(); o2.stop(); o3.stop(); });
      o1.start(t); o2.start(t); o3.start(t); o1.stop(t + d + 0.04); o2.stop(t + d + 0.04); o3.stop(t + d + 0.04);
      o1.onended = () => { untrackVoice(v); o1.disconnect(); o2.disconnect(); o3.disconnect(); g2.disconnect(); g3.disconnect(); f.disconnect(); g.disconnect(); };
      return;
    }
    if (voice === 'windChime') {
      // Shimmering 3-note ambient wind chime cluster
      [1, 1.189, 1.498].forEach((mul, idx) => {
        const st = t + idx * 0.055;
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.setValueAtTime(Math.min(5800, cf * mul * 1.5), st);
        g.gain.setValueAtTime(0.0, st); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.085), st + 0.008); g.gain.exponentialRampToValueAtTime(0.001, st + d * 0.85); g.gain.linearRampToValueAtTime(0.0, st + d * 0.9);
        o.connect(g); g.connect(bus.autoPanBus);
        const v = trackVoice(() => o.stop());
        o.start(st); o.stop(st + d);
        o.onended = () => { untrackVoice(v); o.disconnect(); g.disconnect(); };
      });
      return;
    }
    const ratio = voice === 'tubularBell' ? 1.414
      : (voice === 'cyberChime' ? 5.0
        : (voice === 'glassMarimba' ? 3.5
          : (voice === 'musicBox' ? 2.75
            : (voice === 'vibraphone' ? 3.9
              : (voice === 'chipBell' ? 4.0
                : (voice === 'celesta' ? 3.0 : 2.0))))));
    const modIdx = voice === 'tubularBell' ? 340
      : (voice === 'kalimba' ? 130
        : (voice === 'musicBox' ? 180
          : (voice === 'vibraphone' ? 95
            : (voice === 'chipBell' ? 290
              : (voice === 'celesta' ? 110 : 240)))));
    const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
    car.type = voice === 'chipBell' ? 'square' : 'sine'; mod.type = 'sine'; car.frequency.setValueAtTime(cf, t); mod.frequency.setValueAtTime(cf * ratio, t);
    if (voice === 'musicBox' || voice === 'celesta') car.detune.value = (Math.random() - 0.5) * 12;
    mg.gain.setValueAtTime(modIdx, t); mg.gain.exponentialRampToValueAtTime(1.0, t + d * 0.65);
    g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * (voice === 'chipBell' ? 0.11 : 0.15)), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + Math.max(0.04, d - 0.02)); g.gain.linearRampToValueAtTime(0.0, t + d);
    mod.connect(mg); mg.connect(car.frequency); car.connect(g); g.connect(bus.autoPanBus);
    const v = trackVoice(() => { car.stop(); mod.stop(); });
    car.start(t); mod.start(t); car.stop(t + d + 0.025); mod.stop(t + d + 0.025);
    car.onended = () => { untrackVoice(v); car.disconnect(); mod.disconnect(); mg.disconnect(); g.disconnect(); };
  }

  function playChoir(notes, t, dur, voice, vol) {
    const bus = trackBus; if (!bus) return;
    if (voice === 'edmVocalChops') {
      const m = notes[0] || 60;
      const vA = Math.abs(Math.round(m + barCount)) % VOWEL_FORMANTS.length;
      const vB = (vA + 1) % VOWEL_FORMANTS.length;
      playFormantVoice(m, t, Math.min(dur, 0.30), vol * 1.05, vA, vB, 2.0, bus.autoPanBus);
      return;
    }
    if (voice === 'vocalStabs') {
      const m = notes[0] || 60;
      const vA = (barCount % 2 === 0) ? 1 : 4; // Eh->Ah ("Hey!") or Oo->Oh ("Ooh!")
      const vB = (barCount % 2 === 0) ? 0 : 3;
      playFormantVoice(m, t, Math.min(dur, 0.22), vol * 1.15, vA, vB, 1.5, bus.synthBus);
      return;
    }
    if (voice === 'angelicAhh') {
      // Bright euphoric high-register angelic choir pad
      notes.slice(0, 3).forEach((m, idx) => {
        playFormantVoice(m + 12, t, Math.max(dur, 0.45), vol * 0.68, 0, 2, 0.4, bus.autoPanBus);
      });
      return;
    }
    if (voice === 'vocoderChords') {
      // Harmonized Daft Punk / synthwave robotic vocoder chord stabs
      const d = Math.min(Math.max(dur, 0.16), 0.48);
      const bands = [380, 920, 1850, 3100];
      const amp = (vol * 0.095) / Math.sqrt(Math.min(notes.length, 3));
      notes.slice(0, 3).forEach((m, idx) => {
        const src = ctx.createOscillator(), g = ctx.createGain();
        src.type = 'sawtooth'; src.frequency.setValueAtTime(midiToFreq(m), t); src.detune.value = (idx - 1) * 5;
        const bps = bands.map(bf => {
          const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(bf, t);
          bp.frequency.linearRampToValueAtTime(bf * 1.18, t + d); bp.Q.value = 11.0;
          src.connect(bp); bp.connect(g); return bp;
        });
        g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(amp, t + 0.012); g.gain.linearRampToValueAtTime(0.0, t + d);
        g.connect(bus.autoPanBus);
        const v = trackVoice(() => src.stop());
        src.start(t); src.stop(t + d + 0.03);
        src.onended = () => { untrackVoice(v); src.disconnect(); g.disconnect(); bps.forEach(b => b.disconnect()); };
      });
      return;
    }
    if (voice === 'formantChoir') {
      notes.slice(0, 3).forEach((m, idx) => {
        const vA = (idx + barCount) % VOWEL_FORMANTS.length;
        const vB = (vA + 2) % VOWEL_FORMANTS.length;
        playFormantVoice(m, t, dur, vol * 0.8, vA, vB, 0.5, bus.synthBus);
      });
      return;
    }
    const d = voice === 'vocalChops' ? Math.min(dur, 0.22) : Math.max(dur, 0.3);
    const fm = voice === 'darkOoh' ? [320, 720, 2250] : (voice === 'vocoderDrone' ? [450, 1450, 2800] : (voice === 'vocalChops' ? [750, 1250, 2700] : (voice === 'gregorian' ? [470, 1130, 2450] : [600, 1400, 2600])));
    const amp = (vol * 0.105) / Math.sqrt(Math.min(notes.length, 3));
    notes.slice(0, 3).forEach((m, idx) => {
      const src = ctx.createOscillator(), g = ctx.createGain();
      src.type = voice === 'whisperPad' ? 'triangle' : 'sawtooth';
      src.frequency.setValueAtTime(midiToFreq(m), t); src.detune.value = (idx - 1) * 7;
      const bps = fm.map((ff, fi) => {
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(ff, t);
        bp.frequency.linearRampToValueAtTime(ff * (fi === 1 ? 1.14 : 0.94), t + d); bp.Q.value = voice === 'vocoderDrone' ? 8.5 : (fi === 0 ? 4.5 : 6.0);
        src.connect(bp); bp.connect(g); return bp;
      });
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(amp, t + (voice === 'vocalChops' ? 0.015 : Math.min(0.42, d * 0.3))); g.gain.linearRampToValueAtTime(0.0, t + d);
      g.connect(bus.synthBus);
      const v = trackVoice(() => src.stop());
      src.start(t); src.stop(t + d + 0.03);
      src.onended = () => { untrackVoice(v); src.disconnect(); g.disconnect(); bps.forEach(b => b.disconnect()); };
    });
  }

  function playPerc(t, st, voice, vol, arr, forceHit) {
    const bus = trackBus; if (!bus) return null;
    if (voice === 'bongoSync') {
      const o = ctx.createOscillator(), g = ctx.createGain();
      const hi = (st % 4 === 2 || st % 4 === 3);
      const base = hi ? 360 : 245;
      o.type = 'sine'; o.frequency.setValueAtTime(base * 1.55, t); o.frequency.exponentialRampToValueAtTime(base, t + 0.045);
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.25, t + 0.004); g.gain.linearRampToValueAtTime(0.0, t + 0.105);
      o.connect(g); g.connect(bus.drumBus);
      const v = trackVoice(() => o.stop());
      o.start(t); o.stop(t + 0.12);
      o.onended = () => { untrackVoice(v); o.disconnect(); g.disconnect(); };
      return { midi: hi ? 60 : 61, drumType: 'perc', label: 'BNGO' };
    } else if (voice === 'woodblock') {
      const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      const base = (st % 4 === 0 || st % 8 === 6) ? 740 : 960;
      o.type = 'triangle'; o.frequency.setValueAtTime(base, t);
      f.type = 'bandpass'; f.frequency.value = base * 1.4; f.Q.value = 5.0;
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.28, t + 0.003); g.gain.linearRampToValueAtTime(0.0, t + 0.055);
      o.connect(f); f.connect(g); g.connect(bus.drumBus);
      const v = trackVoice(() => o.stop());
      o.start(t); o.stop(t + 0.07);
      o.onended = () => { untrackVoice(v); o.disconnect(); f.disconnect(); g.disconnect(); };
      return { midi: 76, drumType: 'perc', label: 'WBLK' };
    } else if (voice === 'fingerSnap') {
      if (forceHit || st === 4 || st === 12 || st === 14) {
        const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        src.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.setValueAtTime(2150, t); f.Q.value = 2.8;
        g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.26, t + 0.004); g.gain.linearRampToValueAtTime(0.0, t + 0.048);
        src.connect(f); f.connect(g); g.connect(bus.drumBus);
        const v = trackVoice(() => src.stop());
        src.start(t); src.stop(t + 0.06);
        src.onended = () => { untrackVoice(v); src.disconnect(); f.disconnect(); g.disconnect(); };
        return { midi: 39, drumType: 'perc', label: 'SNAP' };
      }
      return null;
    } else if (voice === 'tambourine') {
      if (forceHit || st % 2 === 1 || st === 4 || st === 12) {
        const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        src.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = 6800; f.Q.value = 1.6;
        const durT = (st === 4 || st === 12) ? 0.14 : 0.065;
        g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.17, t + 0.005); g.gain.linearRampToValueAtTime(0.0, t + durT);
        src.connect(f); f.connect(g); g.connect(bus.autoPanBus);
        const v = trackVoice(() => src.stop());
        src.start(t); src.stop(t + durT + 0.02);
        src.onended = () => { untrackVoice(v); src.disconnect(); f.disconnect(); g.disconnect(); };
        return { midi: 54, drumType: 'perc', label: 'TAMB' };
      }
      return null;
    } else if (voice === 'tablaTap') {
      const o = ctx.createOscillator(), g = ctx.createGain();
      const base = (st % 4 === 0) ? 148 : ((st % 3 === 0) ? 295 : 220);
      o.type = 'sine'; o.frequency.setValueAtTime(base * 1.32, t); o.frequency.exponentialRampToValueAtTime(base, t + 0.055);
      o.frequency.linearRampToValueAtTime(base * 1.08, t + 0.15);
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.27, t + 0.005); g.gain.linearRampToValueAtTime(0.0, t + 0.18);
      o.connect(g); g.connect(bus.drumBus);
      const v = trackVoice(() => o.stop());
      o.start(t); o.stop(t + 0.2);
      o.onended = () => { untrackVoice(v); o.disconnect(); g.disconnect(); };
      return { midi: 62, drumType: 'perc', label: 'TBLA' };
    } else if (voice === 'tapeClick') {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(1180 + (st % 3) * 260, t); o.frequency.exponentialRampToValueAtTime(240, t + 0.018);
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.18, t + 0.002); g.gain.linearRampToValueAtTime(0.0, t + 0.028);
      o.connect(g); g.connect(bus.autoPanBus);
      const v = trackVoice(() => o.stop());
      o.start(t); o.stop(t + 0.04);
      o.onended = () => { untrackVoice(v); o.disconnect(); g.disconnect(); };
      return { midi: 37, drumType: 'perc', label: 'TCLK' };
    } else if (voice === 'laserZap') {
      if (forceHit || st === 6 || st === 14 || st === 0) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sawtooth'; o.frequency.setValueAtTime(1800, t); o.frequency.exponentialRampToValueAtTime(160, t + 0.14);
        g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.16, t + 0.004); g.gain.linearRampToValueAtTime(0.0, t + 0.15);
        o.connect(g); g.connect(bus.autoPanBus);
        const v = trackVoice(() => o.stop());
        o.start(t); o.stop(t + 0.17);
        o.onended = () => { untrackVoice(v); o.disconnect(); g.disconnect(); };
        return { midi: 81, drumType: 'perc', label: 'ZAP!' };
      }
      return null;
    } else if (voice === 'metalPipe') {
      const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      const base = (st % 4 === 0) ? 310 : 445;
      car.type = 'sine'; mod.type = 'square'; car.frequency.setValueAtTime(base, t); mod.frequency.setValueAtTime(base * 2.41, t);
      mg.gain.setValueAtTime(420, t); mg.gain.exponentialRampToValueAtTime(15, t + 0.22);
      f.type = 'bandpass'; f.frequency.value = 1350; f.Q.value = 3.2;
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.20, t + 0.004); g.gain.linearRampToValueAtTime(0.0, t + 0.24);
      mod.connect(mg); mg.connect(car.frequency); car.connect(f); f.connect(g); g.connect(bus.drumBus);
      const v = trackVoice(() => { car.stop(); mod.stop(); });
      car.start(t); mod.start(t); car.stop(t + 0.26); mod.stop(t + 0.26);
      car.onended = () => { untrackVoice(v); car.disconnect(); mod.disconnect(); mg.disconnect(); f.disconnect(); g.disconnect(); };
      return { midi: 53, drumType: 'perc', label: 'PIPE' };
    } else if (voice === 'phonkCowbell') {
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      const pitch = [1, 1, 1.12, 0.89][st % 4];
      o1.type = 'square'; o2.type = 'square'; o1.frequency.setValueAtTime(540 * pitch, t); o2.frequency.setValueAtTime(800 * pitch, t);
      f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 1.6;
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.085, t + 0.006); g.gain.linearRampToValueAtTime(0.0, t + 0.11);
      o1.connect(f); o2.connect(f); f.connect(g); g.connect(bus.drumBus);
      const v = trackVoice(() => { o1.stop(); o2.stop(); });
      o1.start(t); o2.start(t); o1.stop(t + 0.16); o2.stop(t + 0.16);
      o1.onended = () => { untrackVoice(v); o1.disconnect(); o2.disconnect(); f.disconnect(); g.disconnect(); };
      return { midi: 56, drumType: 'cowbell', label: 'CWBL' };
    } else if (voice === 'tribalConga') {
      const o = ctx.createOscillator(), g = ctx.createGain();
      const base = st % 4 === 0 ? 195 : 260;
      o.type = 'sine'; o.frequency.setValueAtTime(base * 1.4, t); o.frequency.exponentialRampToValueAtTime(base, t + 0.06);
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.28, t + 0.005); g.gain.linearRampToValueAtTime(0.0, t + 0.12);
      o.connect(g); g.connect(bus.drumBus);
      const v = trackVoice(() => o.stop());
      o.start(t); o.stop(t + 0.14);
      o.onended = () => { untrackVoice(v); o.disconnect(); g.disconnect(); };
      return { midi: 64, drumType: 'perc', label: 'CNGA' };
    } else if (voice === 'glitchClicks') {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(2800 + Math.random() * 2400, t); o.frequency.exponentialRampToValueAtTime(180, t + 0.045);
      g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.18, t + 0.003); g.gain.linearRampToValueAtTime(0.0, t + 0.05);
      o.connect(g); g.connect(bus.autoPanBus);
      const v = trackVoice(() => o.stop());
      o.start(t); o.stop(t + 0.06);
      o.onended = () => { untrackVoice(v); o.disconnect(); g.disconnect(); };
      return { midi: 75, drumType: 'perc', label: 'GLCH' };
    } else if (voice === 'riserHits') {
      if (arr.name === 'BUILD' && st === 0) {
        const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        src.buffer = noiseBuf; f.type = 'bandpass'; f.Q.value = 3.0;
        f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(5200, t + 0.75);
        g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.25, t + 0.65); g.gain.linearRampToValueAtTime(0.0, t + 0.8);
        src.connect(f); f.connect(g); g.connect(bus.drumBus);
        const v = trackVoice(() => src.stop());
        src.start(t); src.stop(t + 0.85);
        src.onended = () => { untrackVoice(v); src.disconnect(); f.disconnect(); g.disconnect(); };
        return { midi: 49, drumType: 'perc', label: 'RISE' };
      } else if (arr.name === 'DROP' && arr.bar === 0 && st === 0) {
        playKick(t, vol * 1.1, 38); return { midi: 36, drumType: 'kick', label: 'DROP' };
      } else if (st === 14) {
        playHat(t, vol * 0.6, true, true); return { midi: 46, drumType: 'hat', label: 'OHAT' };
      }
      return null;
    } else if (voice === 'taiko') {
      if (!(vol > 0.001)) return null;
      if (forceHit || st === 0 || st === 8 || (st === 14 && arr.name === 'DROP')) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(125, t); o.frequency.exponentialRampToValueAtTime(47, t + 0.16);
        g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.5), t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5); g.gain.linearRampToValueAtTime(0.0, t + 0.55);
        o.connect(g); g.connect(bus.drumBus);
        const v = trackVoice(() => o.stop());
        o.start(t); o.stop(t + 0.6);
        o.onended = () => { untrackVoice(v); o.disconnect(); g.disconnect(); };
        return { midi: 35, drumType: 'perc', label: 'TAIK' };
      }
      return null;
    } else if (voice === 'orchestraHit') {
      if (forceHit || st === 0) {
        const rootM = 48 + state.keyRoot;
        [0, 3, 7, 12].forEach(iv => {
          const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
          o.type = 'sawtooth'; o.frequency.setValueAtTime(midiToFreq(rootM + iv), t);
          f.type = 'lowpass'; f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(500, t + 0.26);
          g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.09, t + 0.006); g.gain.linearRampToValueAtTime(0.0, t + 0.28);
          o.connect(f); f.connect(g); g.connect(bus.drumBus);
          const v = trackVoice(() => o.stop());
          o.start(t); o.stop(t + 0.32);
          o.onended = () => { untrackVoice(v); o.disconnect(); f.disconnect(); g.disconnect(); };
        });
        return { midi: 55, drumType: 'perc', label: 'ORCH' };
      }
      return null;
    } else if (voice === 'dubSiren') {
      if (forceHit || (st === 0 && barCount % 2 === 0)) {
        const o = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(880, t); o.frequency.exponentialRampToValueAtTime(420, t + 0.28); o.frequency.exponentialRampToValueAtTime(760, t + 0.52);
        lfo.type = 'sine'; lfo.frequency.setValueAtTime(7.5, t); lg.gain.value = 60;
        lfo.connect(lg); lg.connect(o.frequency);
        f.type = 'bandpass'; f.frequency.value = 980; f.Q.value = 1.6;
        g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.16), t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.56); g.gain.linearRampToValueAtTime(0.0, t + 0.6);
        o.connect(f); f.connect(g); g.connect(bus.autoPanBus);
        const v = trackVoice(() => { o.stop(); lfo.stop(); });
        o.start(t); lfo.start(t); o.stop(t + 0.64); lfo.stop(t + 0.64);
        o.onended = () => { untrackVoice(v); o.disconnect(); lfo.disconnect(); lg.disconnect(); f.disconnect(); g.disconnect(); };
        return { midi: 79, drumType: 'perc', label: 'SIRN' };
      } else if (st === 14) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'triangle'; o.frequency.setValueAtTime(1450, t); o.frequency.exponentialRampToValueAtTime(380, t + 0.03);
        g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.20, t + 0.004); g.gain.linearRampToValueAtTime(0.0, t + 0.045);
        o.connect(g); g.connect(bus.drumBus);
        const v = trackVoice(() => o.stop());
        o.start(t); o.stop(t + 0.06);
        o.onended = () => { untrackVoice(v); o.disconnect(); g.disconnect(); };
        return { midi: 37, drumType: 'perc', label: 'RIM' };
      }
      return null;
    } else if (voice === 'anvilSlam') {
      if (forceHit || st === 0 || st === 8 || (st === 14 && arr.name === 'DROP')) {
        const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), sh = ctx.createWaveShaper(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        o1.type = 'square'; o2.type = 'sawtooth';
        o1.frequency.setValueAtTime(520, t); o1.frequency.exponentialRampToValueAtTime(185, t + 0.22);
        o2.frequency.setValueAtTime(793, t); o2.frequency.exponentialRampToValueAtTime(270, t + 0.24);
        sh.curve = hardClipCurve;
        f.type = 'bandpass'; f.frequency.setValueAtTime(1550, t); f.Q.value = 1.9;
        g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(Math.max(0.0015, vol * 0.22), t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.34); g.gain.linearRampToValueAtTime(0.0, t + 0.38);
        o1.connect(sh); o2.connect(sh); sh.connect(f); f.connect(g); g.connect(bus.drumBus);
        const src = ctx.createBufferSource(), nf = ctx.createBiquadFilter(), ng = ctx.createGain();
        src.buffer = noiseBuf; nf.type = 'highpass'; nf.frequency.value = 1200;
        ng.gain.setValueAtTime(Math.max(0.0015, vol * 0.16), t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.08); ng.gain.linearRampToValueAtTime(0.0, t + 0.095);
        src.connect(nf); nf.connect(ng); ng.connect(bus.drumBus);
        const v = trackVoice(() => { o1.stop(); o2.stop(); src.stop(); });
        o1.start(t); o2.start(t); src.start(t);
        o1.stop(t + 0.42); o2.stop(t + 0.42); src.stop(t + 0.11);
        o1.onended = () => { untrackVoice(v); o1.disconnect(); o2.disconnect(); sh.disconnect(); f.disconnect(); g.disconnect(); src.disconnect(); nf.disconnect(); ng.disconnect(); };
        return { midi: 57, drumType: 'perc', label: 'ANVL' };
      }
      return null;
    } else if (voice === 'scratchHit') {
      if (forceHit || st === 0 || st === 8) {
        const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        src.buffer = noiseBuf; f.type = 'bandpass'; f.Q.value = 2.2;
        f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(2500, t + 0.07); f.frequency.exponentialRampToValueAtTime(650, t + 0.16);
        g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.3, t + 0.012); g.gain.linearRampToValueAtTime(0.0, t + 0.17);
        src.connect(f); f.connect(g); g.connect(bus.drumBus);
        const v = trackVoice(() => src.stop());
        src.start(t); src.stop(t + 0.2);
        src.onended = () => { untrackVoice(v); src.disconnect(); f.disconnect(); g.disconnect(); };
        return { midi: 74, drumType: 'perc', label: 'SCR' };
      }
      return null;
    } else {
      if (st % 2 === 1 || (forceHit && st % 4 !== 2)) { playHat(t, vol * 0.45, false, false); return { midi: 70, drumType: 'perc', label: 'SHKR' }; }
      else if (forceHit || st === 6 || st === 14) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'triangle'; o.frequency.setValueAtTime(1650, t); o.frequency.exponentialRampToValueAtTime(420, t + 0.025);
        g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(vol * 0.22, t + 0.005); g.gain.linearRampToValueAtTime(0.0, t + 0.045);
        o.connect(g); g.connect(bus.drumBus);
        const v = trackVoice(() => o.stop());
        o.start(t); o.stop(t + 0.06);
        o.onended = () => { untrackVoice(v); o.disconnect(); g.disconnect(); };
        return { midi: 37, drumType: 'perc', label: 'RIM' };
      }
      return null;
    }
  }

  function triggerCustomDrumHit(drumType, midi, t, vol, stepDur, st) {
    const dt = drumType || (midi === 36 ? 'kick' : (midi === 38 ? 'snare' : (midi === 39 ? 'clap' : (midi === 46 ? 'ohat' : (midi === 42 ? 'hat' : (midi === 45 ? 'tom' : (midi === 49 ? 'crash' : 'cowbell')))))));
    if (dt === 'kick') {
      if (state.drums.voice === 'berlinRumble') playRumbleKick(t, vol, stepDur);
      else playKick(t, vol, 54);
      return { midi: 36, vizType: 'kick', label: 'KICK' };
    }
    if (dt === 'snare') {
      if (state.drums.voice === 'industrial') playMetallicClang(t, vol * 0.9);
      else playSnare(t, vol * 0.85, 1700, 0.14);
      return { midi: 38, vizType: 'snare', label: 'SNR' };
    }
    if (dt === 'clap') {
      playClap(t, vol * 0.92);
      return { midi: 39, vizType: 'snare', label: 'CLAP' };
    }
    if (dt === 'ohat') {
      playHat(t, vol * 0.52, true, state.drums.voice === 'industrial' || state.drums.voice === 'berlinRumble');
      return { midi: 46, vizType: 'hat', label: 'OHAT' };
    }
    if (dt === 'hat') {
      playHat(t, vol * 0.34, false, state.drums.voice === 'industrial');
      return { midi: 42, vizType: 'hat', label: 'HAT' };
    }
    if (dt === 'tom') {
      playTom(t, vol * 0.72, 165);
      return { midi: 45, vizType: 'perc', label: 'TOM' };
    }
    if (dt === 'crash') {
      playCrash(t, vol * 0.8);
      return { midi: 49, vizType: 'perc', label: 'CRSH' };
    }
    // Respect the selected perc voice on the DAW PERC lane instead of hardcoding phonkCowbell (v2.12.0)
    const pVoice = state.perc.voice || 'shakerRim';
    const hit = playPerc(t, st || 0, pVoice, vol, Arrangement.getCurrent(), true);
    return { midi: (hit && hit.midi) || midi || 56, vizType: (hit && hit.drumType) || 'perc', label: (hit && hit.label) || 'PERC' };
  }

  function runCustomPatternStep(stem, st, t, stepDur) {
    const cp = state.customPatterns && state.customPatterns[stem];
    if (!cp || !cp.enabled) return false;
    const bars = cp.bars === 2 ? 2 : 1;
    const patLen = clamp(Math.round(cp.steps || (bars * 16)), 4, 32, bars * 16);
    const patStep = totalSteps % patLen;
    const rawHits = (cp.notes || []).filter(n => n && n.step === patStep);
    if (!rawHits.length) return true;
    // Per-step probability roll (v2.11.0)
    const hits = rawHits.filter(n => {
      const p = clamp(n.prob ?? 1, 0.05, 1, 1);
      return p >= 0.999 || Math.random() <= p;
    });
    if (!hits.length) return true;

    const baseVol = getStemVol(stem);
    if (baseVol <= 0.002) return true;

    if (stem === 'drums' || stem === 'perc') {
      hits.forEach(n => {
        const r = [1, 2, 3, 4].includes(Number(n.ratchet)) ? Number(n.ratchet) : 1;
        const v = baseVol * clamp(n.vel, 0.2, 1.2, 0.85);
        for (let i = 0; i < r; i++) {
          const subT = t + (stepDur / r) * i;
          const subV = v * Math.pow(0.92, i);
          const info = triggerCustomDrumHit(n.drumType, n.midi, subT, subV, stepDur / r, st);
          if (i === 0) MidiState.record(stem, info.midi, clamp(v, 0.1, 1, 0.8), subT, stepDur * 0.75, st, barCount, info.vizType, r > 1 ? `${info.label}×${r}` : info.label);
        }
      });
      return true;
    }

    if (stem === 'chords') {
      const notes = hits.map(n => n.midi);
      const maxDur = Math.max(...hits.map(n => clamp(n.dur, 0.5, 16, 2)));
      const avgVel = hits.reduce((a, n) => a + clamp(n.vel, 0.2, 1, 0.8), 0) / hits.length;
      const r = Math.max(...hits.map(n => ([1, 2, 3, 4].includes(Number(n.ratchet)) ? Number(n.ratchet) : 1)));
      for (let i = 0; i < r; i++) {
        const subT = t + (stepDur / r) * i;
        const d = r > 1 ? (stepDur / r) * 0.92 : stepDur * maxDur;
        const subV = baseVol * avgVel * Math.pow(0.92, i);
        playChord(notes, subT, d, state.chords.voice, subV);
        if (i === 0) notes.forEach(m => MidiState.record('chords', m, subV, subT, d, st, barCount, null, midiToNoteName(m)));
      }
      return true;
    }

    if (stem === 'choir') {
      const notes = hits.map(n => n.midi);
      const maxDur = Math.max(...hits.map(n => clamp(n.dur, 0.5, 16, 2)));
      const avgVel = hits.reduce((a, n) => a + clamp(n.vel, 0.2, 1, 0.85), 0) / hits.length;
      const r = Math.max(...hits.map(n => ([1, 2, 3, 4].includes(Number(n.ratchet)) ? Number(n.ratchet) : 1)));
      for (let i = 0; i < r; i++) {
        const subT = t + (stepDur / r) * i;
        const d = r > 1 ? (stepDur / r) * 0.92 : stepDur * maxDur;
        const subV = baseVol * avgVel * Math.pow(0.92, i);
        playChoir(notes, subT, d, state.choir.voice, subV);
        if (i === 0) notes.forEach(m => MidiState.record('choir', m, subV, subT, d, st, barCount, null, midiToNoteName(m)));
      }
      return true;
    }

    hits.forEach(n => {
      const r = [1, 2, 3, 4].includes(Number(n.ratchet)) ? Number(n.ratchet) : 1;
      const v = baseVol * clamp(n.vel, 0.2, 1.2, 0.85);
      for (let i = 0; i < r; i++) {
        const subT = t + (stepDur / r) * i;
        const subV = v * Math.pow(0.92, i);
        const d = r > 1 ? (stepDur / r) * 0.92 : stepDur * clamp(n.dur, 0.5, 16, 1.5);
        if (stem === 'bass') playBass(n.midi, subT, d, state.bass.voice, subV);
        else if (stem === 'lead') playLead(n.midi, subT, d, state.lead.voice, subV);
        else if (stem === 'arp') playArp(n.midi, subT, d, state.arp.voice, subV);
        else if (stem === 'bells') playFMBell(n.midi, subT, d, state.bells.voice, subV);
        if (i === 0) MidiState.record(stem, n.midi, subV, subT, d, st, barCount, null, r > 1 ? `${midiToNoteName(n.midi)}×${r}` : midiToNoteName(n.midi));
      }
    });
    return true;
  }

  // Safe live note audition for the DIY DAW tab (obeys zero-hiss & pause-suspend invariants)
  function auditionNote(stem, midi, drumType) {
    unlockSync();
    if (!ctx || !trackBus) return;
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume().catch(function () {});
    const now = ctx.currentTime + 0.01;
    const stepDur = (60 / clamp(state.bpm, 40, 300, 100)) / 4;
    if (!isPlaying && masterSilenceGate) {
      clearTimeout(auditionTimer);
      linearRamp(masterSilenceGate.gain, 1.0, 0.012, 0.0, 1.0);
    }
    const v = Math.max(0.45, clamp(state[stem]?.vol, 0, 1, 0.75));
    if (stem === 'drums' || stem === 'perc') {
      triggerCustomDrumHit(drumType, midi, now, v, stepDur, 0);
    } else if (stem === 'bass') {
      playBass(midi, now, 0.26, state.bass.voice, v);
    } else if (stem === 'chords') {
      playChord([midi], now, 0.32, state.chords.voice, v);
    } else if (stem === 'lead') {
      playLead(midi, now, 0.26, state.lead.voice, v);
    } else if (stem === 'arp') {
      playArp(midi, now, 0.20, state.arp.voice, v);
    } else if (stem === 'bells') {
      playFMBell(midi, now, 0.34, state.bells.voice, v);
    } else if (stem === 'choir') {
      playChoir([midi], now, 0.28, state.choir.voice, v);
    }
    if (!isPlaying && masterSilenceGate) {
      auditionTimer = setTimeout(function () {
        if (!isPlaying && ctx && masterSilenceGate) {
          linearRamp(masterSilenceGate.gain, 0.0, 0.035, 0.0, 1.0);
          setTimeout(function () {
            if (!isPlaying && ctx && ctx.state === 'running') ctx.suspend().catch(function () {});
          }, 45);
        }
      }, 420);
    }
  }

  function scheduleStep(st, t, mySwitch) {
    if (mySwitch !== switchId || !ctx || !isPlaying) return;
    MidiState.setPlayhead(st, barCount, totalSteps);
    advanceStemFades();
    const arr = Arrangement.getCurrent();
    const levers = getSectionLevers(arr, st);
    // Smooth step-level section sweeps & atmo breathe updates during BUILD / BREAKDOWN / DROP transitions
    if (arr.name === 'BUILD' || (arr.name === 'DROP' && arr.bar === 0 && st <= 6) || (state.atmo && state.atmo.breathe && st % 2 === 0)) {
      syncParams(st);
    }
    const stepDur = (60 / clamp(state.bpm, 40, 300, 100)) / 4;
    const chords = getActiveChords(state.keyRoot, state.scale, state.mutateSeed, state.progression, arr.name);
    const chord = chords[barCount % chords.length];
    const scale = getScaleNotes(state.keyRoot, state.scale, 4);
    const chordName = chordSymbol(chord, state.scale);

    // Sparse rain droplet transients (strictly on-demand while playing & rain > 0.005)
    const rainLvl = Math.max(state.fx.rain || 0, (isStemActive('atmo') && state.atmo.voice === 'rain') ? getStemVol('atmo') : 0);
    if (rainLvl > 0.005) {
      const dropProb = clamp(0.18 + rainLvl * 0.55, 0.15, 0.78, 0.3);
      if (Math.random() < dropProb) playRainDroplet(t + Math.random() * stepDur * 0.85, rainLvl);
      if (rainLvl > 0.45 && Math.random() < dropProb * 0.5) playRainDroplet(t + Math.random() * stepDur * 0.9, rainLvl * 0.8);
    }

    if (st === 0 && isStemActive('atmo')) {
      MidiState.record('atmo', 36, getStemVol('atmo'), t, stepDur * 15, st, barCount, null, state.atmo.voice.slice(0, 6).toUpperCase());
    }

    if (isStemActive('chords') && !runCustomPatternStep('chords', st, t, stepDur)) {
      const chVol = getStemVol('chords');
      const chV = state.chords.voice;
      const trigChord = chV === 'reggaeSkank'
        ? (st === 4 || st === 12 || (barCount % 2 === 1 && st === 14))
        : (chV === 'argentChug'
          ? (st === 0 || st === 3 || st === 6 || st === 8 || st === 10 || st === 14)
          : (st === 0
            || (chV === 'dubStab' && (st === 6 || st === 12))
            || (chV === 'houseOrgan' && (st === 3 || st === 6 || st === 11))
            || (chV === 'tranceGate' && (st === 3 || st === 6 || st === 8 || st === 11 || st === 14))
            || (chV === 'futureSwell' && st === 8)));
      if (trigChord) {
        const cdur = chV === 'reggaeSkank' ? stepDur * 1.15
          : (chV === 'argentChug' ? ((barCount % 4 === 0 && st === 0) ? stepDur * 4.5 : stepDur * 1.15)
            : (chV === 'dubStab' ? stepDur * 1.5
              : (chV === 'houseOrgan' ? stepDur * 2
                : (chV === 'tranceGate' ? stepDur * 1.35
                  : (chV === 'futureSwell' ? stepDur * 7.2 : stepDur * 14)))));
        playChord(chord, t, cdur, chV, chVol);
        chord.forEach(m => MidiState.record('chords', m, chVol, t, cdur, st, barCount, null, chordName));
      }
    }

    if (isStemActive('choir') && !runCustomPatternStep('choir', st, t, stepDur)) {
      const cv = state.choir.voice;
      const cVol = getStemVol('choir');
      if (cv === 'edmVocalChops') {
        const chopSteps = barCount % 2 === 0 ? [0, 3, 6, 10, 14] : [0, 3, 6, 11, 14];
        if (chopSteps.includes(st)) {
          const idx = (chopSteps.indexOf(st) + barCount * 2) % scale.length;
          const n = scale[idx] + (barCount % 2 === 1 && st >= 10 ? 12 : 0);
          playChoir([n], t, stepDur * 2.1, 'edmVocalChops', cVol);
          MidiState.record('choir', n, cVol, t, stepDur * 2.0, st, barCount, null, midiToNoteName(n));
        }
      } else if (cv === 'vocalStabs') {
        if (st === 6 || st === 14 || (barCount % 2 === 1 && st === 12)) {
          const n = scale[(st === 6 ? 2 : 0)] + (st === 14 ? 12 : 0);
          playChoir([n], t, stepDur * 1.5, 'vocalStabs', cVol);
          MidiState.record('choir', n, cVol, t, stepDur * 1.4, st, barCount, null, st === 6 ? 'HEY!' : 'OOH!');
        }
      } else if (cv === 'vocalChops') {
        if (st === 0 || st === 6 || st === 10 || st === 14) {
          const n = scale[st % scale.length];
          playChoir([n], t, stepDur * 2.2, 'vocalChops', cVol);
          MidiState.record('choir', n, cVol, t, stepDur * 2, st, barCount, null, midiToNoteName(n));
        }
      } else if (cv === 'vocoderChords') {
        if (st === 0 || st === 6 || st === 10 || st === 14) {
          playChoir(chord, t, stepDur * 2.4, 'vocoderChords', cVol);
          chord.slice(0, 3).forEach(m => MidiState.record('choir', m, cVol, t, stepDur * 2.2, st, barCount, null, chordName));
        }
      } else if (st === 0) {
        playChoir(chord, t, stepDur * 15.5, cv, cVol);
        MidiState.record('choir', chord[0] + 12, cVol, t, stepDur * 14, st, barCount, null, chordName);
      }
    }

    // Option B (v2.11.0 + Kit-Map Family): BREAKDOWN stays drums-out by default, EXCEPT when
    // state.drums.kickMap / snareMap / hatMap explicitly specifies a BREAKDOWN rate — in that
    // case, ONLY the explicitly mapped piece(s) play at their mapped rate (bass/unmapped stay out).
    const explicitBreakdownDrum = arr.name === 'BREAKDOWN' && Boolean(
      (state.drums.kickMap && state.drums.kickMap.BREAKDOWN !== undefined) ||
      (state.drums.snareMap && state.drums.snareMap.BREAKDOWN !== undefined) ||
      (state.drums.hatMap && state.drums.hatMap.BREAKDOWN !== undefined)
    );
    if (isStemActive('drums') && (arr.name !== 'BREAKDOWN' || explicitBreakdownDrum) && !runCustomPatternStep('drums', st, t, stepDur)) {
      const dv = state.drums.voice, v = getStemVol('drums');
      const isFillBar = (barCount % 4 === 3);
      const logDrum = (m, dt, lbl) => MidiState.record('drums', m, v, t, stepDur * 0.75, st, barCount, dt, lbl);

      const runDrumRateMap = (spec, fireFn, logFn) => {
        const rate = Array.isArray(spec) ? spec[Math.min(arr.bar, spec.length - 1)] : spec;
        if (rate >= 16) {
          const hits = rate / 16;
          for (let h = 0; h < hits; h++) fireFn(t + (stepDur / hits) * h, h ? 0.92 : 1.0, h, rate);
          logFn();
        } else if (rate && st % (16 / rate) === 0) {
          fireFn(t, 1.0, 0, rate);
          logFn();
        }
      };

      // Universal live kick/snare/hat rate maps:
      // metalKit keeps its built-in default kickMap for GROOVE/BUILD/DROP (not BREAKDOWN);
      // explicit BREAKDOWN entries play ONLY the mapped piece(s) in breakdowns.
      const defaultKickMap = dv === 'metalKit' ? { GROOVE: 8, BUILD: 16, DROP: [32, 16, 32, 8] } : null;
      const kSpec = (state.drums.kickMap && state.drums.kickMap[arr.name] !== undefined)
        ? state.drums.kickMap[arr.name]
        : (defaultKickMap ? defaultKickMap[arr.name] : undefined);
      const kickHandled = kSpec !== undefined;
      if (kickHandled) {
        const kitTone = ({
          festivalEDM: [1.05, 56], melodicHouse: [0.95, 50], trapFuture: [1.02, 46],
          techno909: [1.0, 54], industrial: [0.82, 60], dnbBreak: [1.0, 56],
          ukGarage: [0.92, 52], phonk: [1.0, 46], metalKit: [0.95, 58],
          breakcore: [0.95, 50], boomBap: [1.0, 44], brushKit: [0.55, 42],
          dembowKit: [0.95, 48], oneDrop: [0.96, 46], cumbiaKit: [0.92, 50]
        })[dv] || [1.0, 48];
        const kLbl = dv === 'berlinRumble' ? 'RMBL' : 'KICK';
        runDrumRateMap(
          kSpec,
          (tt, mul) => {
            if (dv === 'berlinRumble') playRumbleKick(tt, v * 1.05 * mul, stepDur);
            else playKick(tt, v * kitTone[0] * mul, kitTone[1]);
          },
          () => logDrum(36, 'kick', kLbl)
        );
      }

      const sSpec = (state.drums.snareMap && state.drums.snareMap[arr.name] !== undefined)
        ? state.drums.snareMap[arr.name]
        : undefined;
      const snareHandled = sSpec !== undefined;
      if (snareHandled) {
        const fireKitSnare = (tt, mul) => {
          if (dv === 'metalKit') { playMetallicClang(tt, v * 0.7 * mul); playSnare(tt, v * 0.6 * mul, 2100, 0.1); }
          else if (dv === 'industrial') playMetallicClang(tt, v * 0.9 * mul);
          else if (dv === 'festivalEDM') { playClap(tt, v * 0.95 * mul); playSnare(tt, v * 0.45 * mul, 1900, 0.10); }
          else if (dv === 'berlinRumble') playClap(tt, v * 0.72 * mul);
          else if (dv === 'melodicHouse') playClap(tt, v * 0.78 * mul);
          else if (dv === 'trapFuture') { playSnare(tt, v * 0.92 * mul, 1850, 0.14); playClap(tt, v * 0.85 * mul); }
          else if (dv === 'techno909') playSnare(tt, v * 0.8 * mul, 1750, 0.14);
          else if (dv === 'dnbBreak') playSnare(tt, v * 0.86 * mul, 1950, 0.13);
          else if (dv === 'ukGarage') playSnare(tt, v * 0.78 * mul, 1600, 0.11);
          else if (dv === 'phonk') playSnare(tt, v * 0.85 * mul, 1650, 0.15);
          else if (dv === 'breakcore') playSnare(tt, v * 0.85 * mul, 1850, 0.09);
          else if (dv === 'boomBap') playSnare(tt, v * 0.9 * mul, 1500, 0.16);
          else if (dv === 'brushKit') playSnare(tt, v * 0.4 * mul, 900, 0.25);
          else if (dv === 'dembowKit') playSnare(tt, v * 0.55 * mul, 1250, 0.09);
          else if (dv === 'oneDrop') playSnare(tt, v * 0.72 * mul, 1350, 0.08);
          else if (dv === 'cumbiaKit') playSnare(tt, v * 0.58 * mul, 1450, 0.08);
          else playSnare(tt, v * 0.78 * mul, 1250, 0.16);
        };
        const sMidi = (dv === 'dembowKit' || dv === 'oneDrop' || dv === 'cumbiaKit') ? 37 : ((dv === 'berlinRumble' || dv === 'melodicHouse') ? 39 : 38);
        const sLbl = dv === 'industrial' ? 'CLNG' : ((dv === 'dembowKit' || dv === 'oneDrop' || dv === 'cumbiaKit') ? 'RIM' : (dv === 'brushKit' ? 'BRSH' : ((dv === 'berlinRumble' || dv === 'melodicHouse') ? 'CLAP' : 'SNR')));
        runDrumRateMap(sSpec, (tt, mul) => fireKitSnare(tt, mul), () => logDrum(sMidi, 'snare', sLbl));
      }

      const hSpec = (state.drums.hatMap && state.drums.hatMap[arr.name] !== undefined)
        ? state.drums.hatMap[arr.name]
        : undefined;
      const hatHandled = hSpec !== undefined;
      if (hatHandled) {
        const metallic = (dv === 'metalKit' || dv === 'industrial' || dv === 'berlinRumble');
        const hatBaseVol = ({
          festivalEDM: 0.34, berlinRumble: 0.32, melodicHouse: 0.28, trapFuture: 0.32,
          techno909: 0.30, industrial: 0.26, dnbBreak: 0.36, ukGarage: 0.32,
          phonk: 0.34, metalKit: 0.30, breakcore: 0.30, boomBap: 0.30,
          brushKit: 0.14, dembowKit: 0.22, oneDrop: 0.26, cumbiaKit: 0.28
        })[dv] || 0.26;
        runDrumRateMap(
          hSpec,
          (tt, mul, h, rate) => {
            const isOpen = rate <= 8 && (st % 4 === 2 || st === 14);
            playHat(tt, v * hatBaseVol * (isOpen ? 1.25 : 1.0) * mul, isOpen, metallic);
          },
          () => {
            const rate = Array.isArray(hSpec) ? hSpec[Math.min(arr.bar, hSpec.length - 1)] : hSpec;
            const isOpen = rate <= 8 && (st % 4 === 2 || st === 14);
            logDrum(isOpen ? 46 : 42, 'hat', rate >= 32 ? 'ROLL' : (isOpen ? 'OHAT' : 'HAT'));
          }
        );
      }

      if (arr.name === 'BREAKDOWN') {
        // Only explicitly mapped piece(s) play in breakdown; unmapped pieces, toms, crash stay out
      } else if (arr.name === 'BUILD') {
        const rate = arr.bar >= 3 ? 1 : (arr.bar >= 2 ? 2 : 4);
        if (!snareHandled && st % rate === 0) { playSnare(t, v * (0.35 + arr.progress * 0.55), 1400 + arr.progress * 900, 0.1); logDrum(38, 'snare', 'SNR'); }
        if (!kickHandled && st % 4 === 0 && arr.bar < 3) { playKick(t, v * 0.8, 52); logDrum(36, 'kick', 'KICK'); }
      } else if (dv === 'festivalEDM') {
        if (st === 0 && (barCount % 4 === 0 || (arr.name === 'DROP' && arr.bar === 0))) { playCrash(t, v * 0.9); logDrum(49, 'perc', 'CRSH'); }
        if (isFillBar && st >= 12) {
          if (!snareHandled) playSnare(t, v * (0.55 + (st - 12) * 0.12), 1600 + (st - 12) * 200, 0.11);
          playTom(t, v * 0.65, 210 - (st - 12) * 26);
          logDrum(38, 'snare', 'FILL');
        } else {
          if (!kickHandled && st % 4 === 0) { playKick(t, v * 1.05, 56); logDrum(36, 'kick', 'KICK'); }
          if (!snareHandled && (st === 4 || st === 12)) { playClap(t, v * 0.95); playSnare(t, v * 0.45, 1900, 0.10); logDrum(39, 'snare', 'CLAP'); }
          if (!hatHandled) {
            if (st % 4 === 2) { playHat(t, v * 0.58, true, false); logDrum(46, 'hat', 'OHAT'); }
            else if (st % 2 === 1) { playHat(t, v * 0.24, false, false); logDrum(42, 'hat', 'HAT'); }
          }
        }
      } else if (dv === 'berlinRumble') {
        if (st === 0 && barCount % 8 === 0) { playCrash(t, v * 0.7); logDrum(49, 'perc', 'CRSH'); }
        if (!kickHandled && st % 4 === 0) { playRumbleKick(t, v * 1.05, stepDur); logDrum(36, 'kick', 'RMBL'); }
        if (!snareHandled && (st === 4 || st === 12)) { playClap(t, v * 0.72); logDrum(39, 'snare', 'CLAP'); }
        if (!hatHandled) {
          if (st % 4 === 2) { playHat(t, v * 0.52, true, true); logDrum(46, 'hat', 'RIDE'); }
          else { playHat(t, v * (st % 2 === 1 ? 0.30 : 0.18), false, false); logDrum(42, 'hat', 'HAT'); }
        }
      } else if (dv === 'melodicHouse') {
        if (st === 0 && barCount % 4 === 0) { playCrash(t, v * 0.65); logDrum(49, 'perc', 'CRSH'); }
        if (!kickHandled && st % 4 === 0) { playKick(t, v * 0.95, 50); logDrum(36, 'kick', 'KICK'); }
        if (!snareHandled && (st === 4 || st === 12)) { playClap(t, v * 0.78); logDrum(39, 'snare', 'CLAP'); }
        if (!hatHandled) {
          if (st % 4 === 2) { playHat(t, v * 0.42, true, false); logDrum(46, 'hat', 'OHAT'); }
          else if (st % 2 === 1) { playHat(t, v * 0.24, false, false); logDrum(42, 'hat', 'HAT'); }
        }
        if (st === 11 || (isFillBar && st === 14)) { playTom(t, v * 0.55, st === 11 ? 155 : 120); logDrum(45, 'perc', 'TOM'); }
      } else if (dv === 'trapFuture') {
        if (st === 0 && barCount % 4 === 0) { playCrash(t, v * 0.8); logDrum(49, 'perc', 'CRSH'); }
        if (!kickHandled && (st === 0 || st === 10 || (barCount % 2 === 1 && st === 6))) { playKick(t, v * 1.02, 46); logDrum(36, 'kick', 'KICK'); }
        if (!snareHandled && st === 8) { playSnare(t, v * 0.92, 1850, 0.14); playClap(t, v * 0.85); logDrum(38, 'snare', 'SNR'); }
        if (!hatHandled) {
          if (st >= 12 && isFillBar) {
            // Rapid 32nd-note trap hi-hat roll!
            playHat(t, v * 0.36, false, false);
            playHat(t + stepDur * 0.5, v * 0.28, false, false);
            logDrum(42, 'hat', 'ROLL');
          } else if (st % 2 === 0 || st === 15) {
            playHat(t, v * 0.32, st === 14, false);
            logDrum(st === 14 ? 46 : 42, 'hat', st === 14 ? 'OHAT' : 'HAT');
          }
        }
      } else if (dv === 'techno909') {
        if (!kickHandled && st % 4 === 0) { playKick(t, v, 54); logDrum(36, 'kick', 'KICK'); }
        if (!snareHandled && (st === 4 || st === 12)) { playSnare(t, v * 0.8, 1750, 0.14); logDrum(38, 'snare', 'SNR'); }
        if (!hatHandled) {
          if (st % 4 === 2) { playHat(t, v * 0.48, true, false); logDrum(46, 'hat', 'OHAT'); }
          else if (st % 2 === 1) { playHat(t, v * 0.25, false, false); logDrum(42, 'hat', 'HAT'); }
        }
      } else if (dv === 'industrial') {
        if (!kickHandled && st % 4 === 0) { playKick(t, v * 0.82, 60); logDrum(36, 'kick', 'KICK'); }
        if (!snareHandled && (st === 4 || st === 12)) { playMetallicClang(t, v * 0.9); logDrum(38, 'snare', 'CLNG'); }
        if (!hatHandled && st % 2 === 1) { playHat(t, v * 0.26, st % 4 === 3, true); logDrum(42, 'hat', 'HAT'); }
      } else if (dv === 'dnbBreak') {
        if (!kickHandled && (st === 0 || st === 10)) { playKick(t, v, 56); logDrum(36, 'kick', 'KICK'); }
        if (!snareHandled && (st === 4 || st === 12 || (st === 15 && barCount % 2 === 1))) { playSnare(t, v * 0.86, 1950, 0.13); logDrum(38, 'snare', 'SNR'); }
        if (!hatHandled && (st % 2 === 0 || st === 7)) { playHat(t, v * 0.4, st === 6, false); logDrum(42, 'hat', 'HAT'); }
      } else if (dv === 'ukGarage') {
        if (!kickHandled && (st === 0 || st === 10)) { playKick(t, v * 0.92, 52); logDrum(36, 'kick', 'KICK'); }
        if (!snareHandled && (st === 4 || st === 12)) { playSnare(t, v * 0.78, 1600, 0.11); logDrum(38, 'snare', 'SNR'); }
        if (!hatHandled && (st % 2 === 0 || st === 3 || st === 11)) { playHat(t, v * 0.34, st === 6, false); logDrum(42, 'hat', 'HAT'); }
      } else if (dv === 'phonk') {
        if (!kickHandled && (st === 0 || st === 6 || st === 10)) { playKick(t, v, 46); logDrum(36, 'kick', 'KICK'); }
        if (!snareHandled && st === 8) { playSnare(t, v * 0.85, 1650, 0.15); logDrum(38, 'snare', 'SNR'); }
        if (!hatHandled && (st % 2 === 0 || st === 15)) { playHat(t, v * 0.35, false, false); logDrum(42, 'hat', 'HAT'); }
      } else if (dv === 'metalKit') {
        if (st === 0 && barCount % 4 === 0) { playCrash(t, v * 0.8); logDrum(49, 'perc', 'CRSH'); }
        if (!snareHandled && (st === 4 || st === 12)) { playMetallicClang(t, v * 0.7); playSnare(t, v * 0.6, 2100, 0.1); logDrum(38, 'snare', 'SNR'); }
        if (isFillBar && st >= 12) { playTom(t, v * 0.6, 200 - (st - 12) * 22); logDrum(45, 'perc', 'TOM'); }
        else if (!hatHandled && st % 2 === 1) { playHat(t, v * 0.3, st === 14, true); logDrum(42, 'hat', 'HAT'); }
      } else if (dv === 'breakcore') {
        const h1 = Math.abs(Math.sin(barCount * 127.1 + st * 311.7) * 43758.5453) % 1;
        const h2 = Math.abs(Math.sin(barCount * 269.5 + st * 183.3) * 28001.8384) % 1;
        if (!kickHandled && (st === 0 || h1 < 0.20)) { playKick(t, v * 0.95, 50); logDrum(36, 'kick', 'KICK'); }
        if (!snareHandled && (st === 4 || st === 12 || h2 < 0.16)) { playSnare(t, v * 0.85, 1750 + h1 * 500, 0.09); logDrum(38, 'snare', 'SNR'); }
        if (!hatHandled && h1 > 0.35) { playHat(t, v * 0.3, h2 > 0.8, false); logDrum(42, 'hat', 'HAT'); }
      } else if (dv === 'boomBap') {
        if (!kickHandled && (st === 0 || st === 7 || st === 10 || (isFillBar && st === 14))) { playKick(t, v * 1.0, 44); logDrum(36, 'kick', 'KICK'); }
        if (!snareHandled && (st === 4 || st === 12)) { playSnare(t, v * 0.9, 1500, 0.16); logDrum(38, 'snare', 'SNR'); }
        if (!hatHandled) {
          if (st % 2 === 0) { playHat(t, v * 0.3, false, false); logDrum(42, 'hat', 'HAT'); }
          else if (st === 15) { playHat(t, v * 0.34, true, false); logDrum(46, 'hat', 'OHAT'); }
        }
      } else if (dv === 'brushKit') {
        if (!kickHandled && (st === 0 || st === 8)) { playKick(t, v * 0.55, 42); logDrum(36, 'kick', 'KICK'); }
        if (!snareHandled && (st === 4 || st === 12)) { playSnare(t, v * 0.4, 900, 0.3); logDrum(38, 'snare', 'BRSH'); }
        if (!hatHandled && st % 2 === 1) { playHat(t, v * 0.12, false, false); logDrum(42, 'hat', 'HAT'); }
        if (!snareHandled && st === 14) { playSnare(t, v * 0.22, 1100, 0.42); logDrum(38, 'snare', 'SWRL'); }
      } else if (dv === 'dembowKit') {
        if (!kickHandled && (st === 0 || st === 3 || st === 6 || st === 8 || st === 11 || st === 14)) { playKick(t, v * 0.95, 48); logDrum(36, 'kick', 'KICK'); }
        if (!snareHandled && (st === 4 || st === 12)) { playSnare(t, v * 0.55, 1250, 0.09); logDrum(37, 'snare', 'RIM'); }
        if (!hatHandled && st % 2 === 0) { playHat(t, v * 0.22, false, false); logDrum(42, 'hat', 'HAT'); }
      } else if (dv === 'oneDrop') {
        // Roots Reggae One-Drop: NO kick on beat 1! Kick + cross-stick rimshot land together on beat 3 (step 8).
        if (!kickHandled && (st === 8 || (barCount % 2 === 1 && st === 14))) { playKick(t, v * (st === 8 ? 0.96 : 0.62), 46); logDrum(36, 'kick', 'KICK'); }
        if (!snareHandled && st === 8) { playSnare(t, v * 0.72, 1350, 0.08); logDrum(37, 'snare', 'RIM'); }
        if (isFillBar && st >= 12) { playTom(t, v * 0.52, 240 - (st - 12) * 24); logDrum(45, 'perc', 'TMB'); }
        else if (!hatHandled && st % 2 === 0) { playHat(t, v * (st === 6 ? 0.34 : 0.22), st === 6, false); logDrum(st === 6 ? 46 : 42, 'hat', st === 6 ? 'OHAT' : 'HAT'); }
      } else if (dv === 'cumbiaKit') {
        // Classic Cumbia / Latin groove: bouncy kick, syncopated rim, crisp güiro chika-chika scrape hats.
        if (!kickHandled && (st === 0 || st === 6 || st === 8 || st === 14)) { playKick(t, v * (st % 8 === 0 ? 0.92 : 0.72), 50); logDrum(36, 'kick', 'KICK'); }
        if (!snareHandled && (st === 4 || st === 12)) { playSnare(t, v * 0.58, 1450, 0.08); logDrum(37, 'snare', 'RIM'); }
        if (!hatHandled && (st % 4 === 2 || st % 4 === 3)) { playHat(t, v * (st % 4 === 2 ? 0.30 : 0.20), false, false); logDrum(69, 'hat', 'GUIRO'); }
      } else {
        if (!kickHandled && (st === 0 || st === 7 || st === 10)) { playKick(t, v * (st === 0 ? 1 : 0.72), 48); logDrum(36, 'kick', 'KICK'); }
        if (!snareHandled && (st === 4 || st === 12)) { playSnare(t, v * 0.78, 1250, 0.16); logDrum(38, 'snare', 'SNR'); }
        if (!hatHandled && st % 2 === 0) { playHat(t, v * 0.26, false, false); logDrum(42, 'hat', 'HAT'); }
      }
    }

    if (isStemActive('bass') && arr.name !== 'BREAKDOWN' && !runCustomPatternStep('bass', st, t, stepDur)) {
      const root = chord[0] - 12;
      const bv = state.bass.voice;
      const bVol = getStemVol('bass');
      const trigBass = (n, dSteps) => {
        playBass(n, t, stepDur * dSteps, bv, bVol);
        bassImpulse = Math.max(bassImpulse, clamp(bVol, 0.2, 1, 0.7));
        lastBassFreq = midiToFreq(n);
        MidiState.record('bass', n, bVol, t, stepDur * (dSteps * 0.95), st, barCount, null, midiToNoteName(n));
      };
      if (bv === 'offbeatEDM') {
        if (st % 4 === 2 || st === 0) trigBass(root + ((st === 6 || st === 14) ? 12 : 0), 1.75);
      } else if (bv === 'rollingTrance') {
        if (st % 4 !== 0) trigBass(root + (st === 15 ? 12 : 0), 0.92);
      } else if (bv === 'acid303' || bv === 'synthwavePluck') {
        if (st % 2 === 0) trigBass(root + (st % 4 === 2 ? 12 : 0), 1.6);
      } else if (bv === 'slapBass' || bv === 'fmBass') {
        if (st === 0 || st === 3 || st === 6 || st === 10 || st === 12) trigBass(root + ((st === 6 || st === 12) ? 12 : 0), 1.45);
      } else if (bv === 'uprightBass') {
        if (st % 4 === 0) trigBass(root + (st === 4 ? 7 : (st === 8 ? 12 : (st === 12 ? 7 : 0))), 3.4);
      } else if (bv === 'dubSub') {
        if (st === 0 || st === 3 || st === 6 || st === 10 || st === 14) {
          trigBass(root + (st === 14 ? 7 : (st === 6 ? 12 : 0)), st === 0 ? 2.6 : 2.1);
        }
      } else if (bv === 'tubaOompah') {
        if (st % 4 === 0) trigBass(root + (st % 8 === 4 ? 7 : 0), 2.1);
      } else if (bv === 'chainsawBass') {
        if (st === 0 || st === 3 || st === 6 || st === 8 || st === 10 || st === 14) {
          trigBass(root + ((st === 10 || st === 14) ? -5 : 0), (barCount % 4 === 0 && st === 0) ? 4.2 : 1.35);
        }
      } else if (st === 0 || st === 10 || (bv === 'neuroGrowl' && st === 6) || (state.drums.voice === 'trapFuture' && barCount % 2 === 1 && st === 6)) {
        trigBass(root, 5.2);
      }
    }

    if (isStemActive('arp') && !runCustomPatternStep('arp', st, t, stepDur)) {
      const baseDens = state.arp.density !== undefined ? state.arp.density : 0.65;
      const dens = clamp(baseDens * levers.densityMul, 0.12, 0.98, baseDens);
      const aVol = getStemVol('arp');
      // Smooth ping-pong arp (v2.8.4): dip below root, climb chord tones to +24 peak, walk cleanly back down without repeating turnaround notes.
      const seq = [chord[0] - 12].concat(chord, [chord[0] + 12, chord[0] + 24, chord[0] + 12], chord.slice().reverse());
      const fireArp = (tt, durMul) => {
        const note = seq[arpIdx % seq.length];
        const aDur = stepDur * (durMul || 1.15);
        playArp(note, tt, aDur, state.arp.voice, aVol);
        MidiState.record('arp', note, aVol, tt, aDur * 0.95, st, barCount, null, midiToNoteName(note));
        arpIdx++;
      };
      const aEuc = state.arp.euclidean;
      const aSpec = (state.arp.rateMap && state.arp.rateMap[arr.name]) !== undefined ? state.arp.rateMap[arr.name] : undefined;
      if (aEuc && aEuc.steps >= 2) {
        const pat = getEuclideanPattern(aEuc.hits, aEuc.steps, aEuc.rot || 0);
        if (pat[totalSteps % pat.length] && Math.random() < clamp(dens + 0.18, 0.25, 1, 0.85)) {
          fireArp(t, 1.2);
        }
      } else if (aSpec === undefined) {
        // Legacy behavior: rate welded to the voice (fast voices every step, others every 2nd step).
        const trig = (state.arp.voice === 'trance16th' || state.arp.voice === 'acidSeq') ? (Math.random() < dens) : (st % 2 === 0 && Math.random() < dens + 0.15);
        if (trig) fireArp(t, 1.15);
      } else {
        // Live rate map (v2.8.4): state.arp.rateMap per section, rate or per-bar array of rates.
        const aRate = Array.isArray(aSpec) ? aSpec[Math.min(arr.bar, aSpec.length - 1)] : aSpec;
        if (aRate >= 16) { const hits = aRate / 16; for (let h = 0; h < hits; h++) { if (Math.random() < dens) fireArp(t + (stepDur / hits) * h, 1.15 / hits); } }
        else if (aRate && st % (16 / aRate) === 0 && Math.random() < dens) fireArp(t, 1.15);
      }
    }

    if (isStemActive('lead') && !runCustomPatternStep('lead', st, t, stepDur)) {
      const lDensBase = state.lead.density !== undefined ? state.lead.density : 0.55;
      const lDens = clamp(lDensBase * levers.densityMul, 0.15, 0.95, lDensBase);
      const lVol = getStemVol('lead');
      const motif = getLeadMotif(state.mutateSeed, lDens, arr.name);
      const cell = motif[(barCount % 2) * 16 + st];
      if (cell) {
        const note = leadNoteForCell(cell, chord, scale);
        const ldur = stepDur * cell.durSteps;
        playLead(note, t, ldur, state.lead.voice, lVol * (cell.accent ? 1.0 : 0.84), { glide: cell.glide, vib: cell.vib });
        MidiState.record('lead', note, lVol, t, ldur, st, barCount, null, midiToNoteName(note));
        leadIdx++;
      }
    }

    if (isStemActive('bells') && !runCustomPatternStep('bells', st, t, stepDur)) {
      const bellProb = clamp(0.76 * levers.densityMul, 0.25, 0.95, 0.76);
      const bellVol = getStemVol('bells');
      if ((st === 0 || st === 6 || st === 12 || (arr.name === 'DROP' && st === 14)) && Math.random() < bellProb) {
        const note = scale[(leadIdx + st) % scale.length] + 12;
        playFMBell(note, t, stepDur * 4.5, state.bells.voice, bellVol);
        MidiState.record('bells', note, bellVol, t, stepDur * 4.0, st, barCount, null, midiToNoteName(note));
      }
    }

    if (isStemActive('perc') && !runCustomPatternStep('perc', st, t, stepDur)) {
      const pDensBase = state.perc.density !== undefined ? state.perc.density : 0.55;
      const pDens = clamp(pDensBase * levers.densityMul, 0.12, 0.98, pDensBase);
      const pVol = getStemVol('perc');
      const pEuc = state.perc.euclidean;
      if (pEuc && pEuc.steps >= 2) {
        const pat = getEuclideanPattern(pEuc.hits, pEuc.steps, pEuc.rot || 0);
        if (pat[totalSteps % pat.length]) {
          const hit = playPerc(t, st, state.perc.voice, pVol, arr, true);
          if (hit) MidiState.record('perc', hit.midi, pVol, t, stepDur * 0.7, st, barCount, hit.drumType, hit.label);
        }
      } else if (state.perc.voice === 'riserHits' || Math.random() < pDens) {
        const hit = playPerc(t, st, state.perc.voice, pVol, arr, false);
        if (hit) MidiState.record('perc', hit.midi, pVol, t, stepDur * 0.7, st, barCount, hit.drumType, hit.label);
      }
    }
  }

  function scheduler() {
    if (!isPlaying || !ctx) return;
    const now = ctx.currentTime;
    if (nextNoteTime < now - 0.35) nextNoteTime = now + 0.05;
    const mySwitch = switchId;
    let stepsThisTick = 0;
    while (nextNoteTime < now + 0.15 && stepsThisTick < 6) {
      if (mySwitch !== switchId) break;
      scheduleStep(step, nextNoteTime, mySwitch);
      stepsThisTick++;
      const stepDur = (60 / clamp(state.bpm, 40, 300, 100)) / 4;
      nextNoteTime += (step % 2 === 0) ? stepDur * (1 + state.swing) : stepDur * (1 - state.swing);
      step = (step + 1) % 16;
      totalSteps++;
      if (step === 0) {
        barCount++;
        if (pendingSwap) {
          clearTimeout(quantizeTimer);
          const sw = pendingSwap; pendingSwap = null;
          if (sw.onQueue) sw.onQueue(false);
          crossfadeSwap(sw.cb);
          break;
        }
        const prev = Arrangement.getCurrent().name;
        const next = Arrangement.onBar(state.autoArrange);
        // Long-Form Evolution Layer (v2.9.0): subtle, non-jarring micro-drift every 16 bars
        // for multi-hour listening. Respects DAW-locked stems, paletteLocked, and custom shaders.
        if (state.longEvolution && barCount > 0 && barCount % 16 === 0) {
          const phase = Math.floor(barCount / 16) % 3;
          if (phase === 1) {
            const df = (Math.random() < 0.5 ? -1 : 1) * 0.035;
            const dr = (Math.random() < 0.5 ? -1 : 1) * 0.025;
            state.fx.filter = +(clamp(state.fx.filter + df, 0.42, 0.94, state.fx.filter)).toFixed(2);
            state.fx.reverb = +(clamp(state.fx.reverb + dr, 0.22, 0.86, state.fx.reverb)).toFixed(2);
          } else if (phase === 2) {
            const leadLocked = Boolean(state.customPatterns && state.customPatterns.lead && state.customPatterns.lead.locked);
            const arpLocked = Boolean(state.customPatterns && state.customPatterns.arp && state.customPatterns.arp.locked);
            if (!leadLocked && state.lead.density !== undefined) {
              state.lead.density = +(clamp(state.lead.density + (Math.random() < 0.5 ? -0.06 : 0.06), 0.25, 0.85, 0.55)).toFixed(2);
            }
            if (!arpLocked && state.arp.density !== undefined) {
              state.arp.density = +(clamp(state.arp.density + (Math.random() < 0.5 ? -0.06 : 0.06), 0.28, 0.88, 0.65)).toFixed(2);
            }
            state.mutateSeed = ((state.mutateSeed || 0) + 1) % 100;
          } else {
            if (!state.paletteLocked && !(state.visual.customShader && state.visual.customShader.trim())) {
              const p = pick(PALETTE_PRESETS);
              state.palette = { primary: p.primary, secondary: p.secondary, accent: p.accent, bg: p.bg };
            }
            state.fx.delay = +(clamp(state.fx.delay + (Math.random() < 0.5 ? -0.03 : 0.03), 0.12, 0.72, state.fx.delay)).toFixed(2);
          }
          hooks.onEvolution();
        }
        syncParams();
        if (state.visual.mode === 'procedural' && state.visual.autoVj && prev !== next.name && (next.name === 'DROP' || next.name === 'BREAKDOWN')) {
          hooks.onAutoVj();
        }
        hooks.onBarChange();
      }
    }
  }

  function crossfadeSwap(applyCb) {
    if (!ctx || !isPlaying) { applyCb(); return; }
    isTransitioning = true; switchId++;
    clearTimeout(safetyTimer); clearTimeout(swapTimer);
    linearRamp(transitionGain.gain, 0.08, 0.06, 0.01, 1.0);
    linearRamp(transitionFilter.frequency, 450, 0.06, 200, 20000);
    const oldBus = trackBus;
    disposeTrackBus(oldBus);
    trackBus = createTrackBus();

    const mySwitch = switchId;
    safetyTimer = setTimeout(function () {
      if (isPlaying && ctx) {
        isTransitioning = false;
        linearRamp(transitionGain.gain, 1.0, 0.12, 0.01, 1.0);
        linearRamp(transitionFilter.frequency, 20000, 0.12, 200, 20000);
      }
    }, 500);

    swapTimer = setTimeout(function () {
      if (mySwitch !== switchId || !isPlaying) return;
      try {
        applyCb();
        step = 0; totalSteps = 0; arpIdx = 0; leadIdx = 0; nextNoteTime = ctx.currentTime + 0.03;
      } finally {
        isTransitioning = false;
        linearRamp(transitionGain.gain, 1.0, 0.22, 0.01, 1.0);
        linearRamp(transitionFilter.frequency, 20000, 0.22, 200, 20000);
        syncParams();
      }
    }, 75);
  }

  function requestSwap(applyCb, onQueue, opts) {
    const options = opts || {};
    unlockSync();
    if (!isPlaying) {
      pendingSwap = null; clearTimeout(quantizeTimer);
      if (onQueue) onQueue(false);
      applyCb();
      if (options.autoStart !== false) start();
      return { scheduled: 'immediate' };
    }
    // Half-awake / suspended / hidden tab fix (v2.11.0): never leave a swap hanging
    // on a bar boundary when the AudioContext isn't actively ticking.
    const ctxRunning = Boolean(ctx && ctx.state === 'running');
    if (options.immediate || !state.barQuantize || !ctxRunning || document.hidden) {
      pendingSwap = null; clearTimeout(quantizeTimer);
      if (onQueue) onQueue(false);
      if (ctxRunning) crossfadeSwap(applyCb);
      else { applyCb(); syncParams(); }
      return { scheduled: 'immediate' };
    }
    pendingSwap = { cb: applyCb, onQueue };
    if (onQueue) onQueue(true);
    clearTimeout(quantizeTimer);
    quantizeTimer = setTimeout(function () {
      if (pendingSwap) {
        const sw = pendingSwap; pendingSwap = null;
        if (sw.onQueue) sw.onQueue(false);
        crossfadeSwap(sw.cb);
      }
    }, 3000);
    return { scheduled: 'next_bar' };
  }

  function start() {
    unlockSync();
    if (!ctx || isPlaying) return;
    claimAudioLock();
    isPlaying = true; isTransitioning = false; switchId++;
    clearTimeout(safetyTimer); clearTimeout(swapTimer);
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume().catch(function () {});
    const now = ctx.currentTime;
    transitionGain.gain.cancelScheduledValues(now); transitionGain.gain.setValueAtTime(1.0, now);
    transitionFilter.frequency.cancelScheduledValues(now); transitionFilter.frequency.setValueAtTime(20000, now);
    linearRamp(masterSilenceGate.gain, 1.0, 0.025, 0.0, 1.0);
    syncParams();
    nextNoteTime = now + 0.04;
    startClock();
    scheduler();
  }

  function stop() {
    isPlaying = false; isTransitioning = false; switchId++;
    clearTimeout(safetyTimer); clearTimeout(quantizeTimer); clearTimeout(swapTimer); clearTimeout(auditionTimer); pendingSwap = null;
    stopClock(); stopAllNoise();
    if (ctx && masterSilenceGate) {
      linearRamp(masterSilenceGate.gain, 0.0, 0.04, 0.0, 1.0);
      setTimeout(function () {
        if (!isPlaying) {
          stopAllVoices();
          if (ctx && ctx.state === 'running') ctx.suspend().catch(function () {});
        }
      }, 50);
    } else {
      stopAllVoices();
    }
  }

  function hardTeardown() {
    isPlaying = false; switchId++;
    activeFades.clear();
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      try { mediaRecorder.stop(); } catch (e) {}
    }
    stopClock(); stopAllNoise(); stopAllVoices();
    if (ctx) {
      try { if (masterSilenceGate) masterSilenceGate.gain.setValueAtTime(0.0, ctx.currentTime); } catch (e) {}
      try { ctx.suspend(); } catch (e) {}
      try { ctx.close(); } catch (e) {}
    }
  }
  window.addEventListener('pagehide', hardTeardown);
  window.addEventListener('beforeunload', hardTeardown);
  window.addEventListener('unload', hardTeardown);

  function togglePlay() {
    unlockSync();
    if (isPlaying) stop(); else start();
    return isPlaying;
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && ctx && isPlaying && (ctx.state === 'suspended' || ctx.state === 'interrupted')) {
      ctx.resume().then(function () { nextNoteTime = ctx.currentTime + 0.04; }).catch(function () {});
    }
  });

  function getTelemetry() {
    kickImpulse *= 0.88;
    bassImpulse *= 0.92;
    if (!analyser || !isPlaying) {
      lastPeakDb = -100;
      return { sub: 0, bassSub: 0, bassFreq: lastBassFreq, mid: 0, high: 0, energy: 0, kick: kickImpulse, bassHit: bassImpulse };
    }
    analyser.getByteFrequencyData(freqData);
    analyser.getByteTimeDomainData(timeData);
    let peak = 0;
    for (let i = 0; i < timeData.length; i++) {
      const v = Math.abs((timeData[i] - 128) / 128);
      if (v > peak) peak = v;
    }
    lastPeakDb = peak > 0.00001 ? 20 * Math.log10(peak) : -100;
    let sub = 0, lowHz = 0, mid = 0, high = 0;
    for (let i = 0; i < 3; i++) lowHz += freqData[i]; // Strictly ~20-260 Hz low-bass bins
    for (let i = 0; i < 6; i++) sub += freqData[i];
    for (let i = 6; i < 28; i++) mid += freqData[i];
    for (let i = 28; i < 80; i++) high += freqData[i];
    lowHz /= 765;
    sub /= 1530; mid /= 5610; high /= 13260;
    const bassSub = clamp(lowHz * 0.72 + bassImpulse * 0.28, 0, 1, 0);
    return { sub, bassSub, bassFreq: lastBassFreq, mid, high, energy: sub * 0.5 + mid * 0.35 + high * 0.15, kick: kickImpulse, bassHit: bassImpulse };
  }

  function getDiagnostics() {
    return {
      state: ctx ? ctx.state : 'uninitialized',
      clockMode, schedulers: activeSchedulers,
      voices: activeVoices.size, noiseBufs: activeNoise.size,
      reduction: limiter ? clamp(limiter.reduction, -40, 0, 0) : 0,
      peakDb: lastPeakDb, isPlaying
    };
  }

  return {
    setHooks,
    unlockSync, playTestBeep, auditionNote, start, stop, togglePlay, syncParams, requestSwap,
    fadeStem, cancelStemFade, getActiveFades,
    startRecording, stopRecording, getRecordingState,
    setMasterVolume, toggleMasterMute, getMasterVolumeState,
    getTelemetry, getDiagnostics, isPlaying: () => isPlaying,
    getTotalSteps: () => totalSteps,
    getClockTime: () => (ctx ? ctx.currentTime : 0)
  };
})();
