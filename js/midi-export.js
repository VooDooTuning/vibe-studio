import { clamp, KEY_NAMES, getActiveChords, getScaleNotes, getLeadMotif, leadNoteForCell, getEuclideanPattern, state } from './state.js?v=2.14.1';

// =========================================================================
// SMF TYPE 1 (480 TPQ) ZERO-DEPENDENCY MULTI-TRACK .MID EXPORTER (v2.5.1)
// =========================================================================
const TPQ = 480;
const STEP_TICKS = TPQ / 4; // 120 ticks per 16th note
const BAR_TICKS = STEP_TICKS * 16; // 1920 ticks per 4/4 bar

const SCALE_SUFFIX = {
  minor: 'm',
  harmonic_minor: 'm',
  melodic_minor: 'mel',
  dorian: 'dor',
  phrygian: 'phr',
  lydian: 'lyd',
  mixolydian: 'mix',
  major: 'maj',
  pentatonic: 'pent'
};

function createRng(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function encodeVLQ(value) {
  let v = Math.max(0, Math.round(value)) >>> 0;
  const bytes = [v & 0x7F];
  while ((v >>>= 7) > 0) {
    bytes.unshift((v & 0x7F) | 0x80);
  }
  return bytes;
}

function asciiBytes(str) {
  const s = String(str || '');
  const out = [];
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    out.push(code >= 32 && code <= 126 ? code : 95);
  }
  return out;
}

function u16BE(v) {
  return [(v >> 8) & 0xFF, v & 0xFF];
}

function u32BE(v) {
  return [(v >>> 24) & 0xFF, (v >>> 16) & 0xFF, (v >>> 8) & 0xFF, v & 0xFF];
}

function buildTrackChunk(events) {
  // Stable sort: tick ascending, then priority (meta/program < noteOff < noteOn)
  const sorted = events.slice().sort((a, b) => (a.tick - b.tick) || (a.order - b.order));
  const payload = [];
  let prevTick = 0;
  for (let i = 0; i < sorted.length; i++) {
    const ev = sorted[i];
    const tick = Math.max(prevTick, Math.round(ev.tick));
    const delta = tick - prevTick;
    prevTick = tick;
    const vlq = encodeVLQ(delta);
    for (let j = 0; j < vlq.length; j++) payload.push(vlq[j]);
    for (let j = 0; j < ev.bytes.length; j++) payload.push(ev.bytes[j]);
  }
  // End of Track meta event
  payload.push(0x00, 0xFF, 0x2F, 0x00);

  return [0x4D, 0x54, 0x72, 0x6B, ...u32BE(payload.length), ...payload];
}

function metaTrackName(name) {
  const txt = asciiBytes(name);
  return { tick: 0, order: 0, bytes: [0xFF, 0x03, ...encodeVLQ(txt.length), ...txt] };
}

function programChangeEvent(channel, program) {
  return { tick: 0, order: 1, bytes: [0xC0 | (channel & 0x0F), program & 0x7F] };
}

function addNote(events, channel, midi, velocity, startTick, durTicks, maxTick) {
  const note = Math.round(clamp(midi, 0, 127, 60));
  const vel = Math.round(clamp(velocity, 1, 127, 96));
  const start = Math.max(0, Math.round(startTick));
  const end = Math.min(maxTick, Math.max(start + 15, Math.round(startTick + durTicks)));
  if (start >= maxTick) return;
  events.push({ tick: start, order: 3, bytes: [0x90 | (channel & 0x0F), note, vel] });
  events.push({ tick: end, order: 2, bytes: [0x80 | (channel & 0x0F), note, 0] });
}

function stemProgram(stem, voice) {
  if (stem === 'bass') {
    if (voice === 'uprightBass') return 32; // Acoustic Bass
    if (voice === 'djentBass') return 34;   // Electric Bass (pick)
    if (voice === 'slapBass') return 36;    // Slap Bass 1
    if (voice === 'fmBass') return 39;      // Synth Bass 2 (DX7 FM)
    if (voice === 'dubSub') return 33;      // Electric Bass (finger)
    if (voice === 'tubaOompah') return 58;  // Tuba
    if (voice === 'chainsawBass') return 30;// Distortion Guitar / Chainsaw Sub
    return 38; // Synth Bass 1
  }
  if (stem === 'chords') {
    if (voice === 'grandPiano') return 0;   // Acoustic Grand Piano
    if (voice === 'trancePiano') return 1;  // Bright Acoustic Piano
    if (voice === 'rhodes') return 4;
    if (voice === 'houseOrgan') return 16;
    if (voice === 'nylonPluck') return 24;  // Acoustic Guitar (nylon)
    if (voice === 'strumGuitar') return 25; // Acoustic Guitar (steel)
    if (voice === 'stringSection') return 48; // String Ensemble 1
    if (voice === 'tapeBrass') return 62;
    if (voice === 'dubStab') return 89;
    if (voice === 'darkDrone') return 95;
    if (voice === 'reggaeSkank') return 27; // Clean Electric Guitar
    if (voice === 'argentChug') return 30;  // Distortion Guitar
    return 81; // Sawtooth / Supersaw
  }
  if (stem === 'lead') {
    if (voice === 'grandPiano') return 0;
    if (voice === 'nylonLead') return 24;
    if (voice === 'synthGuitar' || voice === 'hellScream') return 30;
    if (voice === 'melodica') return 22;    // Harmonica / Reed Melodica
    if (voice === 'accordion') return 21;   // Accordion
    if (voice === 'talkboxLead' || voice === 'vocalLead') return 54;
    if (voice === 'saxLead') return 65;     // Alto Sax
    if (voice === 'flute') return 73;
    if (voice === 'retroSquare' || voice === 'chiptune' || voice === 'theremin') return 80;
    if (voice === 'karplusPluck') return 107;
    return 81;
  }
  if (stem === 'arp') {
    if (voice === 'harpGliss') return 46;   // Orchestral Harp
    if (voice === 'kotoArp') return 107;    // Koto
    if (voice === 'lofiKeysArp') return 4;  // Rhodes EP
    if (voice === 'glassArp') return 98;
    if (voice === 'cyberPulse' || voice === 'chipArp') return 80;
    return 81;
  }
  if (stem === 'bells') {
    if (voice === 'vibraphone') return 11;  // Vibraphone
    if (voice === 'kalimba') return 108;
    if (voice === 'handpan') return 114;    // Steel Drums / Handpan
    if (voice === 'celesta') return 8;      // Celesta
    if (voice === 'tubularBell') return 14;
    if (voice === 'glassMarimba') return 12;
    if (voice === 'musicBox') return 10;
    if (voice === 'windChime') return 112;  // Tinkle Bell
    if (voice === 'chipBell') return 80;
    return 98;
  }
  if (stem === 'choir') {
    if (voice === 'whisperPad') return 91;
    if (voice === 'vocoderDrone' || voice === 'vocoderChords') return 54;
    if (voice === 'angelicAhh') return 52;
    return 52; // Choir Aahs
  }
  return 0;
}

export function buildMidiFilename(bars) {
  const rawName = String(state.vibeName || 'VibeStudio_Track');
  const sanitized = rawName
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Vibe';
  const bpm = Math.round(clamp(state.bpm, 40, 300, 100));
  const key = (KEY_NAMES[clamp(state.keyRoot, 0, 11, 0)] || 'C').replace('#', 's');
  const scaleSuffix = SCALE_SUFFIX[state.scale] || 'm';
  const b = bars === 8 ? 8 : 4;
  return `VibeStudio_${sanitized}_${bpm}BPM_${key}${scaleSuffix}_${b}bar.mid`;
}

export function buildMidiBytes(options) {
  const opts = options || {};
  const bars = opts.bars === 8 ? 8 : 4;
  const scope = opts.scope === 'all' ? 'all' : 'unmuted';
  const bpm = clamp(state.bpm, 40, 300, 100);
  const swing = clamp(state.swing, 0, 0.35, 0);
  const totalTicks = bars * BAR_TICKS;

  const isIncluded = (k) => {
    if (scope === 'all') return true;
    return !state[k].mute && state[k].vol > 0.01 && (!state.soloStem || state.soloStem === k);
  };
  const stemVel = (k, scaleFactor) => {
    const baseVol = (scope === 'all' && state[k].vol <= 0.01) ? 0.72 : clamp(state[k].vol, 0.15, 1, 0.75);
    return Math.round(clamp(baseVol * (scaleFactor || 1) * 116, 20, 127, 92));
  };
  const stepTick = (bar, st) => bar * BAR_TICKS + st * STEP_TICKS + (st % 2 === 1 ? Math.round(STEP_TICKS * swing) : 0);

  const chords = getActiveChords(state.keyRoot, state.scale, state.mutateSeed, state.progression, 'GROOVE');
  const scale = getScaleNotes(state.keyRoot, state.scale, 4);

  // Seeded deterministic PRNG tied to current vibe musical identity
  const seed = ((state.mutateSeed + 1) * 2654435761) ^ (Math.round(bpm) * 97) ^ ((state.keyRoot + 1) * 389);
  const rng = createRng(seed);

  // Track 0: Conductor (Tempo + Time Signature)
  const usPerBeat = Math.round(60000000 / bpm);
  const conductorEvents = [
    metaTrackName(state.vibeName || 'VibeStudio'),
    {
      tick: 0, order: 1,
      bytes: [0xFF, 0x51, 0x03, (usPerBeat >> 16) & 0xFF, (usPerBeat >> 8) & 0xFF, usPerBeat & 0xFF]
    },
    {
      tick: 0, order: 2,
      bytes: [0xFF, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08] // 4/4 time
    }
  ];

  const tracks = [buildTrackChunk(conductorEvents)];
  let totalNotes = 0;

  function emitCustomTrack(stem, ch, trackLabel, prog) {
    const cp = state.customPatterns && state.customPatterns[stem];
    if (!cp || !cp.enabled) return false;
    const evs = [metaTrackName(`${trackLabel} [Custom]`)];
    if (prog !== null && prog !== undefined) evs.push(programChangeEvent(ch, prog));
    const patBars = cp.bars === 2 ? 2 : 1;
    const patLen = clamp(Math.round(cp.steps || (patBars * 16)), 4, 32, patBars * 16);
    const totalExportSteps = bars * 16;
    let count = 0;
    for (let g = 0; g < totalExportSteps; g++) {
      const pStep = g % patLen;
      const bar = Math.floor(g / 16);
      const st = g % 16;
      const hits = (cp.notes || []).filter(n => n && n.step === pStep);
      hits.forEach(n => {
        const prob = clamp(n.prob ?? 1, 0.05, 1, 1);
        if (prob < 0.999 && rng() > prob) return;
        const r = [1, 2, 3, 4].includes(Number(n.ratchet)) ? Number(n.ratchet) : 1;
        const baseTick = stepTick(bar, st);
        const durSteps = (stem === 'drums' || stem === 'perc') ? 0.75 : clamp(n.dur, 0.5, 16, 1.5);
        for (let i = 0; i < r; i++) {
          const subTick = baseTick + Math.round((STEP_TICKS / r) * i);
          const subDur = r > 1 ? Math.max(20, Math.round((STEP_TICKS / r) * 0.9)) : STEP_TICKS * durSteps;
          const subVel = stemVel(stem, clamp(n.vel, 0.25, 1.1, 0.85) * Math.pow(0.92, i));
          addNote(evs, ch, n.midi, subVel, subTick, subDur, totalTicks);
          count++;
        }
      });
    }
    if (count > 0) { tracks.push(buildTrackChunk(evs)); totalNotes += count; }
    return true;
  }

  // 1. Drums Track (GM Channel 10 -> index 9)
  if (isIncluded('drums') && !emitCustomTrack('drums', 9, `Drums (${state.drums.voice})`, null)) {
    const evs = [metaTrackName(`Drums (${state.drums.voice})`)];
    const dv = state.drums.voice;
    const ch = 9;
    let count = 0;
    const hit = (midi, velScale, bar, st, durSteps) => {
      addNote(evs, ch, midi, stemVel('drums', velScale), stepTick(bar, st), STEP_TICKS * (durSteps || 0.7), totalTicks);
      count++;
    };

    const defaultKickMap = dv === 'metalKit' ? { GROOVE: 8 } : null;
    const kSpec = (state.drums.kickMap && state.drums.kickMap.GROOVE !== undefined)
      ? state.drums.kickMap.GROOVE
      : (defaultKickMap ? defaultKickMap.GROOVE : undefined);
    const kickHandled = kSpec !== undefined;

    const sSpec = (state.drums.snareMap && state.drums.snareMap.GROOVE !== undefined)
      ? state.drums.snareMap.GROOVE
      : undefined;
    const snareHandled = sSpec !== undefined;

    const hSpec = (state.drums.hatMap && state.drums.hatMap.GROOVE !== undefined)
      ? state.drums.hatMap.GROOVE
      : undefined;
    const hatHandled = hSpec !== undefined;

    const emitMappedPiece = (spec, midiNote, velBase, durBase, bar, st) => {
      const rate = Array.isArray(spec) ? spec[Math.min(bar, spec.length - 1)] : spec;
      if (rate >= 16) {
        const hits = rate / 16;
        for (let h = 0; h < hits; h++) {
          const n = typeof midiNote === 'function' ? midiNote(rate) : midiNote;
          addNote(evs, ch, n, stemVel('drums', velBase * (h ? 0.9 : 1.0)), stepTick(bar, st) + Math.round((STEP_TICKS / hits) * h), STEP_TICKS * (durBase / hits), totalTicks);
          count++;
        }
      } else if (rate && st % (16 / rate) === 0) {
        const n = typeof midiNote === 'function' ? midiNote(rate) : midiNote;
        hit(n, velBase, bar, st, durBase);
      }
    };

    const mappedSnareMidi = (dv === 'dembowKit' || dv === 'oneDrop' || dv === 'cumbiaKit') ? 37 : ((dv === 'berlinRumble' || dv === 'melodicHouse') ? 39 : 38);

    for (let bar = 0; bar < bars; bar++) {
      const isFillBar = (bar % 4 === 3);
      for (let st = 0; st < 16; st++) {
        if (kickHandled) emitMappedPiece(kSpec, 36, 1.0, 0.7, bar, st);
        if (snareHandled) emitMappedPiece(sSpec, mappedSnareMidi, 0.88, 0.65, bar, st);
        if (hatHandled) {
          emitMappedPiece(hSpec, (rate) => (rate <= 8 && (st % 4 === 2 || st === 14) ? 46 : 42), 0.52, 0.45, bar, st);
        }
        if (dv === 'festivalEDM') {
          if (st === 0 && bar % 4 === 0) hit(49, 0.85, bar, st, 2.0);
          if (isFillBar && st >= 12) {
            if (!snareHandled) hit(38, 0.72 + (st - 12) * 0.08, bar, st, 0.7);
            hit(45 - (st - 12), 0.65, bar, st, 0.7);
          } else {
            if (!kickHandled && st % 4 === 0) hit(36, 1.0, bar, st, 0.75);
            if (!snareHandled && (st === 4 || st === 12)) { hit(39, 0.92, bar, st, 0.65); hit(38, 0.65, bar, st, 0.7); }
            if (!hatHandled) {
              if (st % 4 === 2) hit(46, 0.72, bar, st, 1.3);
              else if (st % 2 === 1) hit(42, 0.45, bar, st, 0.45);
            }
          }
        } else if (dv === 'berlinRumble') {
          if (st === 0 && bar % 8 === 0) hit(49, 0.7, bar, st, 2.0);
          if (!kickHandled && st % 4 === 0) hit(36, 1.0, bar, st, 0.9);
          if (!snareHandled && (st === 4 || st === 12)) hit(39, 0.74, bar, st, 0.65);
          if (!hatHandled) {
            if (st % 4 === 2) hit(46, 0.68, bar, st, 1.2);
            else hit(42, st % 2 === 1 ? 0.52 : 0.36, bar, st, 0.45);
          }
        } else if (dv === 'melodicHouse') {
          if (st === 0 && bar % 4 === 0) hit(49, 0.65, bar, st, 2.0);
          if (!kickHandled && st % 4 === 0) hit(36, 0.96, bar, st, 0.75);
          if (!snareHandled && (st === 4 || st === 12)) hit(39, 0.78, bar, st, 0.65);
          if (!hatHandled) {
            if (st % 4 === 2) hit(46, 0.58, bar, st, 1.15);
            else if (st % 2 === 1) hit(42, 0.42, bar, st, 0.45);
          }
          if (st === 11 || (isFillBar && st === 14)) hit(45, 0.62, bar, st, 0.75);
        } else if (dv === 'trapFuture') {
          if (st === 0 && bar % 4 === 0) hit(49, 0.8, bar, st, 2.0);
          if (!kickHandled && (st === 0 || st === 10 || (bar % 2 === 1 && st === 6))) hit(36, 1.0, bar, st, 0.85);
          if (!snareHandled && st === 8) { hit(38, 0.92, bar, st, 0.75); hit(39, 0.82, bar, st, 0.65); }
          if (!hatHandled) {
            if (st >= 12 && isFillBar) {
              addNote(evs, ch, 42, stemVel('drums', 0.58), stepTick(bar, st), STEP_TICKS * 0.4, totalTicks);
              addNote(evs, ch, 42, stemVel('drums', 0.48), stepTick(bar, st) + Math.round(STEP_TICKS * 0.5), STEP_TICKS * 0.4, totalTicks);
              count += 2;
            } else if (st % 2 === 0 || st === 15) {
              hit(st === 14 ? 46 : 42, 0.54, bar, st, st === 14 ? 1.1 : 0.45);
            }
          }
        } else if (dv === 'techno909') {
          if (!kickHandled && st % 4 === 0) hit(36, 1.0, bar, st, 0.75);
          if (!snareHandled && (st === 4 || st === 12)) { hit(38, 0.85, bar, st, 0.75); hit(39, 0.62, bar, st, 0.6); }
          if (!hatHandled) {
            if (st % 4 === 2) hit(46, 0.68, bar, st, 1.3);
            else if (st % 2 === 1) hit(42, 0.48, bar, st, 0.5);
          }
        } else if (dv === 'industrial') {
          if (!kickHandled && st % 4 === 0) hit(36, 1.0, bar, st, 0.75);
          if (!snareHandled && (st === 4 || st === 12)) { hit(38, 0.92, bar, st, 0.8); hit(39, 0.72, bar, st, 0.6); }
          if (!hatHandled && st % 2 === 1) hit(st % 4 === 3 ? 46 : 42, 0.58, bar, st, st % 4 === 3 ? 1.15 : 0.45);
        } else if (dv === 'dnbBreak') {
          if (!kickHandled && (st === 0 || st === 10)) hit(36, 1.0, bar, st, 0.75);
          if (!snareHandled && (st === 4 || st === 12 || (st === 15 && bar % 2 === 1))) hit(38, 0.9, bar, st, 0.75);
          if (!hatHandled && (st % 2 === 0 || st === 7)) hit(st === 6 ? 46 : 42, 0.58, bar, st, st === 6 ? 1.1 : 0.45);
        } else if (dv === 'ukGarage') {
          if (!kickHandled && (st === 0 || st === 10)) hit(36, 0.95, bar, st, 0.75);
          if (!snareHandled && (st === 4 || st === 12)) { hit(38, 0.82, bar, st, 0.7); hit(39, 0.58, bar, st, 0.55); }
          if (!hatHandled && (st % 2 === 0 || st === 3 || st === 11)) hit(st === 6 ? 46 : 42, 0.55, bar, st, st === 6 ? 1.1 : 0.45);
        } else if (dv === 'phonk') {
          if (!kickHandled && (st === 0 || st === 6 || st === 10)) hit(36, 1.0, bar, st, 0.8);
          if (!snareHandled && st === 8) { hit(38, 0.88, bar, st, 0.75); hit(39, 0.74, bar, st, 0.65); }
          if (!hatHandled && (st % 2 === 0 || st === 15)) hit(42, 0.56, bar, st, 0.45);
        } else if (dv === 'metalKit') {
          if (st === 0 && bar % 4 === 0) hit(49, 0.82, bar, st, 2.0);
          if (!snareHandled && (st === 4 || st === 12)) hit(38, 0.88, bar, st, 0.7);
          if (isFillBar && st >= 12) hit(45 - (st - 12), 0.65, bar, st, 0.7);
          else if (!hatHandled && st % 2 === 1) hit(st === 14 ? 46 : 42, 0.48, bar, st, st === 14 ? 1.1 : 0.45);
        } else if (dv === 'breakcore') {
          const h1 = Math.abs(Math.sin(bar * 127.1 + st * 311.7) * 43758.5453) % 1;
          const h2 = Math.abs(Math.sin(bar * 269.5 + st * 183.3) * 28001.8384) % 1;
          if (!kickHandled && (st === 0 || h1 < 0.20)) hit(36, 0.95, bar, st, 0.7);
          if (!snareHandled && (st === 4 || st === 12 || h2 < 0.16)) hit(38, 0.86, bar, st, 0.6);
          if (!hatHandled && h1 > 0.35) hit(h2 > 0.8 ? 46 : 42, 0.46, bar, st, h2 > 0.8 ? 1.0 : 0.4);
        } else if (dv === 'boomBap') {
          if (!kickHandled && (st === 0 || st === 7 || st === 10 || (isFillBar && st === 14))) hit(36, 1.0, bar, st, 0.8);
          if (!snareHandled && (st === 4 || st === 12)) hit(38, 0.9, bar, st, 0.75);
          if (!hatHandled) {
            if (st % 2 === 0) hit(42, 0.48, bar, st, 0.45);
            else if (st === 15) hit(46, 0.52, bar, st, 1.0);
          }
        } else if (dv === 'brushKit') {
          if (!kickHandled && (st === 0 || st === 8)) hit(36, 0.6, bar, st, 0.7);
          if (!snareHandled && (st === 4 || st === 12 || st === 14)) hit(38, st === 14 ? 0.42 : 0.55, bar, st, 0.9);
          if (!hatHandled && st % 2 === 1) hit(42, 0.3, bar, st, 0.45);
        } else if (dv === 'dembowKit') {
          if (!kickHandled && (st === 0 || st === 3 || st === 6 || st === 8 || st === 11 || st === 14)) hit(36, 0.95, bar, st, 0.75);
          if (!snareHandled && (st === 4 || st === 12)) hit(37, 0.65, bar, st, 0.55);
          if (!hatHandled && st % 2 === 0) hit(42, 0.4, bar, st, 0.45);
        } else if (dv === 'oneDrop') {
          if (!kickHandled && (st === 8 || (bar % 2 === 1 && st === 14))) hit(36, st === 8 ? 0.96 : 0.62, bar, st, 0.8);
          if (!snareHandled && st === 8) hit(37, 0.72, bar, st, 0.55);
          if (isFillBar && st >= 12) hit(45 - (st - 12), 0.56, bar, st, 0.6);
          else if (!hatHandled && st % 2 === 0) hit(st === 6 ? 46 : 42, st === 6 ? 0.54 : 0.38, bar, st, st === 6 ? 1.1 : 0.45);
        } else if (dv === 'cumbiaKit') {
          if (!kickHandled && (st === 0 || st === 6 || st === 8 || st === 14)) hit(36, st % 8 === 0 ? 0.92 : 0.72, bar, st, 0.7);
          if (!snareHandled && (st === 4 || st === 12)) hit(37, 0.62, bar, st, 0.5);
          if (!hatHandled && (st % 4 === 2 || st % 4 === 3)) hit(69, st % 4 === 2 ? 0.48 : 0.36, bar, st, 0.4);
        } else {
          // lofi
          if (!kickHandled && (st === 0 || st === 7 || st === 10)) hit(36, st === 0 ? 1.0 : 0.74, bar, st, 0.75);
          if (!snareHandled && (st === 4 || st === 12)) hit(38, 0.8, bar, st, 0.75);
          if (!hatHandled && st % 2 === 0) hit(42, 0.46, bar, st, 0.45);
        }
      }
    }
    if (count > 0) { tracks.push(buildTrackChunk(evs)); totalNotes += count; }
  }

  // 2. Bass Track (Channel 0)
  if (isIncluded('bass') && !emitCustomTrack('bass', 0, `Bass (${state.bass.voice})`, stemProgram('bass', state.bass.voice))) {
    const ch = 0;
    const evs = [metaTrackName(`Bass (${state.bass.voice})`), programChangeEvent(ch, stemProgram('bass', state.bass.voice))];
    let count = 0;
    for (let bar = 0; bar < bars; bar++) {
      const root = chords[bar % chords.length][0] - 12;
      const bv = state.bass.voice;
      for (let st = 0; st < 16; st++) {
        if (bv === 'offbeatEDM') {
          if (st % 4 === 2 || st === 0) {
            const n = root + ((st === 6 || st === 14) ? 12 : 0);
            addNote(evs, ch, n, stemVel('bass', 0.95), stepTick(bar, st), STEP_TICKS * 1.7, totalTicks);
            count++;
          }
        } else if (bv === 'rollingTrance') {
          if (st % 4 !== 0) {
            const n = root + (st === 15 ? 12 : 0);
            addNote(evs, ch, n, stemVel('bass', 0.92), stepTick(bar, st), STEP_TICKS * 0.9, totalTicks);
            count++;
          }
        } else if (bv === 'acid303' || bv === 'synthwavePluck') {
          if (st % 2 === 0) {
            const n = root + (st % 4 === 2 ? 12 : 0);
            addNote(evs, ch, n, stemVel('bass', 0.95), stepTick(bar, st), STEP_TICKS * 1.6, totalTicks);
            count++;
          }
        } else if (bv === 'slapBass') {
          if (st === 0 || st === 3 || st === 6 || st === 10 || st === 12) {
            const n = root + ((st === 6 || st === 12) ? 12 : 0);
            addNote(evs, ch, n, stemVel('bass', 0.92), stepTick(bar, st), STEP_TICKS * 1.3, totalTicks);
            count++;
          }
        } else if (bv === 'uprightBass') {
          if (st % 4 === 0) {
            const n = root + (st === 4 ? 7 : (st === 8 ? 12 : (st === 12 ? 7 : 0)));
            addNote(evs, ch, n, stemVel('bass', 0.88), stepTick(bar, st), STEP_TICKS * 3.2, totalTicks);
            count++;
          }
        } else if (bv === 'dubSub') {
          if (st === 0 || st === 3 || st === 6 || st === 10 || st === 14) {
            const n = root + (st === 14 ? 7 : (st === 6 ? 12 : 0));
            addNote(evs, ch, n, stemVel('bass', 0.94), stepTick(bar, st), STEP_TICKS * (st === 0 ? 2.5 : 2.0), totalTicks);
            count++;
          }
        } else if (bv === 'tubaOompah') {
          if (st % 4 === 0) {
            const n = root + (st % 8 === 4 ? 7 : 0);
            addNote(evs, ch, n, stemVel('bass', 0.92), stepTick(bar, st), STEP_TICKS * 2.0, totalTicks);
            count++;
          }
        } else if (bv === 'chainsawBass') {
          if (st === 0 || st === 3 || st === 6 || st === 8 || st === 10 || st === 14) {
            const n = root + ((st === 10 || st === 14) ? -5 : 0);
            addNote(evs, ch, n, stemVel('bass', 0.96), stepTick(bar, st), STEP_TICKS * ((bar % 4 === 0 && st === 0) ? 4.0 : 1.3), totalTicks);
            count++;
          }
        } else if (st === 0 || st === 10 || (bv === 'neuroGrowl' && st === 6) || (state.drums.voice === 'trapFuture' && bar % 2 === 1 && st === 6)) {
          addNote(evs, ch, root, stemVel('bass', 0.95), stepTick(bar, st), STEP_TICKS * 5.0, totalTicks);
          count++;
        }
      }
    }
    if (count > 0) { tracks.push(buildTrackChunk(evs)); totalNotes += count; }
  }

  // 3. Chords Track (Channel 1)
  if (isIncluded('chords') && !emitCustomTrack('chords', 1, `Chords (${state.chords.voice})`, stemProgram('chords', state.chords.voice))) {
    const ch = 1;
    const evs = [metaTrackName(`Chords (${state.chords.voice})`), programChangeEvent(ch, stemProgram('chords', state.chords.voice))];
    let count = 0;
    for (let bar = 0; bar < bars; bar++) {
      const chord = chords[bar % chords.length];
      const cv = state.chords.voice;
      for (let st = 0; st < 16; st++) {
        const trig = cv === 'reggaeSkank'
          ? (st === 4 || st === 12 || (bar % 2 === 1 && st === 14))
          : (cv === 'argentChug'
            ? (st === 0 || st === 3 || st === 6 || st === 8 || st === 10 || st === 14)
            : (st === 0 ||
              (cv === 'dubStab' && (st === 6 || st === 12)) ||
              (cv === 'houseOrgan' && (st === 3 || st === 6 || st === 11)) ||
              (cv === 'tranceGate' && (st === 3 || st === 6 || st === 8 || st === 11 || st === 14)) ||
              (cv === 'futureSwell' && st === 8)));
        if (trig) {
          const durSteps = cv === 'reggaeSkank' ? 1.15
            : (cv === 'argentChug' ? ((bar % 4 === 0 && st === 0) ? 4.5 : 1.15)
              : (cv === 'dubStab' ? 1.5
                : (cv === 'houseOrgan' ? 2.0
                  : (cv === 'tranceGate' ? 1.35
                    : (cv === 'futureSwell' ? 7.2 : 14.0)))));
          const emitNotes = cv === 'argentChug' ? [chord[0] - 12, chord[0] - 5, chord[0]] : chord;
          emitNotes.forEach((m, idx) => {
            const strum = cv === 'rhodes' ? idx * 8 : (cv === 'strumGuitar' ? idx * 18 : 0);
            addNote(evs, ch, m, stemVel('chords', cv === 'argentChug' ? 0.94 : 0.85), stepTick(bar, st) + strum, STEP_TICKS * durSteps, totalTicks);
            count++;
          });
        }
      }
    }
    if (count > 0) { tracks.push(buildTrackChunk(evs)); totalNotes += count; }
  }

  // 4. Lead Track (Channel 2 — matches deterministic 2-bar motif hook)
  if (isIncluded('lead') && !emitCustomTrack('lead', 2, `Lead (${state.lead.voice})`, stemProgram('lead', state.lead.voice))) {
    const ch = 2;
    const evs = [metaTrackName(`Lead (${state.lead.voice})`), programChangeEvent(ch, stemProgram('lead', state.lead.voice))];
    let count = 0;
    const motif = getLeadMotif(state.mutateSeed, state.lead.density !== undefined ? state.lead.density : 0.55, 'GROOVE');
    for (let bar = 0; bar < bars; bar++) {
      const chord = chords[bar % chords.length];
      for (let st = 0; st < 16; st++) {
        const cell = motif[(bar % 2) * 16 + st];
        if (cell) {
          const note = leadNoteForCell(cell, chord, scale);
          addNote(evs, ch, note, stemVel('lead', cell.accent ? 0.95 : 0.80), stepTick(bar, st), STEP_TICKS * cell.durSteps, totalTicks);
          count++;
        }
      }
    }
    if (count > 0) { tracks.push(buildTrackChunk(evs)); totalNotes += count; }
  }

  // 5. Arp Track (Channel 3)
  if (isIncluded('arp') && !emitCustomTrack('arp', 3, `Arp (${state.arp.voice})`, stemProgram('arp', state.arp.voice))) {
    const ch = 3;
    const evs = [metaTrackName(`Arp (${state.arp.voice})`), programChangeEvent(ch, stemProgram('arp', state.arp.voice))];
    let count = 0;
    let arpIdx = 0;
    const dens = state.arp.density !== undefined ? state.arp.density : 0.65;
    const aSpec = (state.arp.rateMap && state.arp.rateMap.GROOVE !== undefined) ? state.arp.rateMap.GROOVE : undefined;
    for (let bar = 0; bar < bars; bar++) {
      const chord = chords[bar % chords.length];
      const seq = [chord[0] - 12].concat(chord, [chord[0] + 12, chord[0] + 24, chord[0] + 12], chord.slice().reverse());
      const emitArp = (tickPos, durSteps) => {
        const note = seq[arpIdx % seq.length];
        addNote(evs, ch, note, stemVel('arp', 0.85), tickPos, STEP_TICKS * durSteps, totalTicks);
        arpIdx++;
        count++;
      };
      for (let st = 0; st < 16; st++) {
        const gStep = bar * 16 + st;
        const aEuc = state.arp.euclidean;
        if (aEuc && aEuc.steps >= 2) {
          const pat = getEuclideanPattern(aEuc.hits, aEuc.steps, aEuc.rot || 0);
          if (pat[gStep % pat.length] && rng() < clamp(dens + 0.18, 0.25, 1, 0.85)) {
            emitArp(stepTick(bar, st), 1.15);
          }
        } else if (aSpec === undefined) {
          const trig = (state.arp.voice === 'trance16th' || state.arp.voice === 'acidSeq')
            ? (rng() < dens)
            : (st % 2 === 0 && rng() < dens + 0.15);
          if (trig) emitArp(stepTick(bar, st), 1.1);
        } else {
          const aRate = Array.isArray(aSpec) ? aSpec[Math.min(bar, aSpec.length - 1)] : aSpec;
          if (aRate >= 16) {
            const hits = aRate / 16;
            for (let h = 0; h < hits; h++) {
              if (rng() < dens) emitArp(stepTick(bar, st) + Math.round((STEP_TICKS / hits) * h), 1.1 / hits);
            }
          } else if (aRate && st % (16 / aRate) === 0 && rng() < dens) {
            emitArp(stepTick(bar, st), 1.1);
          }
        }
      }
    }
    if (count > 0) { tracks.push(buildTrackChunk(evs)); totalNotes += count; }
  }

  // 6. Bells Track (Channel 4)
  if (isIncluded('bells') && !emitCustomTrack('bells', 4, `Bells (${state.bells.voice})`, stemProgram('bells', state.bells.voice))) {
    const ch = 4;
    const evs = [metaTrackName(`Bells (${state.bells.voice})`), programChangeEvent(ch, stemProgram('bells', state.bells.voice))];
    let count = 0;
    for (let bar = 0; bar < bars; bar++) {
      for (let st = 0; st < 16; st++) {
        if ((st === 0 || st === 6 || st === 12) && rng() < 0.76) {
          const note = scale[(bar * 3 + st) % scale.length] + 12;
          addNote(evs, ch, note, stemVel('bells', 0.82), stepTick(bar, st), STEP_TICKS * 4.0, totalTicks);
          count++;
        }
      }
    }
    if (count > 0) { tracks.push(buildTrackChunk(evs)); totalNotes += count; }
  }

  // 7. Choir Track (Channel 5)
  if (isIncluded('choir') && !emitCustomTrack('choir', 5, `Choir (${state.choir.voice})`, stemProgram('choir', state.choir.voice))) {
    const ch = 5;
    const evs = [metaTrackName(`Choir (${state.choir.voice})`), programChangeEvent(ch, stemProgram('choir', state.choir.voice))];
    let count = 0;
    for (let bar = 0; bar < bars; bar++) {
      const chord = chords[bar % chords.length];
      for (let st = 0; st < 16; st++) {
        const cv = state.choir.voice;
        if (cv === 'edmVocalChops') {
          const chopSteps = bar % 2 === 0 ? [0, 3, 6, 10, 14] : [0, 3, 6, 11, 14];
          if (chopSteps.includes(st)) {
            const idx = (chopSteps.indexOf(st) + bar * 2) % scale.length;
            const n = scale[idx] + (bar % 2 === 1 && st >= 10 ? 12 : 0);
            addNote(evs, ch, n, stemVel('choir', 0.88), stepTick(bar, st), STEP_TICKS * 2.0, totalTicks);
            count++;
          }
        } else if (cv === 'vocalStabs') {
          if (st === 6 || st === 14 || (bar % 2 === 1 && st === 12)) {
            const n = scale[st === 6 ? 2 : 0] + (st === 14 ? 12 : 0);
            addNote(evs, ch, n, stemVel('choir', 0.90), stepTick(bar, st), STEP_TICKS * 1.4, totalTicks);
            count++;
          }
        } else if (cv === 'vocalChops') {
          if (st === 0 || st === 6 || st === 10 || st === 14) {
            const n = scale[st % scale.length];
            addNote(evs, ch, n, stemVel('choir', 0.84), stepTick(bar, st), STEP_TICKS * 2.0, totalTicks);
            count++;
          }
        } else if (st === 0) {
          chord.slice(0, 3).forEach(m => {
            addNote(evs, ch, m, stemVel('choir', 0.78), stepTick(bar, st), STEP_TICKS * 14.5, totalTicks);
            count++;
          });
        }
      }
    }
    if (count > 0) { tracks.push(buildTrackChunk(evs)); totalNotes += count; }
  }

  // 8. Perc / FX Track (Separate named track on GM Channel 10 -> index 9)
  if (isIncluded('perc') && !emitCustomTrack('perc', 9, `Perc (${state.perc.voice})`, null)) {
    const ch = 9;
    const pv = state.perc.voice;
    const evs = [metaTrackName(`Perc (${pv})`)];
    let count = 0;
    const pDens = state.perc.density !== undefined ? state.perc.density : 0.55;
    const pEuc = state.perc.euclidean;
    const pEucPat = (pEuc && pEuc.steps >= 2) ? getEuclideanPattern(pEuc.hits, pEuc.steps, pEuc.rot || 0) : null;
    for (let bar = 0; bar < bars; bar++) {
      for (let st = 0; st < 16; st++) {
        const gStep = bar * 16 + st;
        if (pEucPat) {
          if (!pEucPat[gStep % pEucPat.length]) continue;
        } else if (pv !== 'riserHits' && rng() >= pDens) continue;
        let note = null, durSteps = 0.65, velScale = 0.8;
        if (pv === 'phonkCowbell') { note = 56; durSteps = 0.8; velScale = 0.9; }
        else if (pv === 'bongoSync') { note = (st % 4 === 2 || st % 4 === 3) ? 60 : 61; durSteps = 0.65; }
        else if (pv === 'woodblock') { note = st % 4 === 0 ? 76 : 77; durSteps = 0.45; }
        else if (pv === 'fingerSnap') { if (pEucPat || st === 4 || st === 12 || st === 14) { note = 39; durSteps = 0.45; velScale = 0.8; } }
        else if (pv === 'tambourine') { if (pEucPat || st % 2 === 1 || st === 4 || st === 12) { note = 54; durSteps = 0.6; velScale = 0.72; } }
        else if (pv === 'tablaTap') { note = st % 4 === 0 ? 62 : 63; durSteps = 0.8; }
        else if (pv === 'tapeClick') { note = 37; durSteps = 0.35; velScale = 0.68; }
        else if (pv === 'laserZap') { if (pEucPat || st === 6 || st === 14 || st === 0) { note = 81; durSteps = 0.8; velScale = 0.84; } }
        else if (pv === 'metalPipe') { note = 53; durSteps = 0.9; velScale = 0.82; }
        else if (pv === 'tribalConga') { note = st % 4 === 0 ? 64 : 63; durSteps = 0.75; }
        else if (pv === 'glitchClicks') { note = 75; durSteps = 0.4; }
        else if (pv === 'taiko') { if (pEucPat || st === 0 || st === 8) { note = 35; durSteps = 1.6; velScale = 0.92; } }
        else if (pv === 'anvilSlam') { if (pEucPat || st === 0 || st === 8 || st === 14) { note = 57; durSteps = 1.1; velScale = 0.94; } }
        else if (pv === 'dubSiren') { if (pEucPat || (st === 0 && bar % 2 === 0)) { note = 79; durSteps = 2.5; velScale = 0.80; } else if (st === 14) { note = 37; durSteps = 0.5; velScale = 0.72; } }
        else if (pv === 'orchestraHit') { if (pEucPat || st === 0) { note = 55; durSteps = 1.4; velScale = 0.92; } }
        else if (pv === 'scratchHit') { if (pEucPat || st === 0 || st === 8) { note = 74; durSteps = 0.8; velScale = 0.82; } }
        else if (pv === 'riserHits') {
          if (st === 14) { note = 46; durSteps = 1.2; velScale = 0.65; }
          else if (bar === bars - 1 && st === 0) { note = 49; durSteps = 3.0; velScale = 0.75; }
        } else {
          // shakerRim
          if (st % 2 === 1) { note = 70; durSteps = 0.45; velScale = 0.6; }
          else if (st === 6 || st === 14) { note = 37; durSteps = 0.5; velScale = 0.78; }
        }
        if (note !== null) {
          addNote(evs, ch, note, stemVel('perc', velScale), stepTick(bar, st), STEP_TICKS * durSteps, totalTicks);
          count++;
        }
      }
    }
    if (count > 0) { tracks.push(buildTrackChunk(evs)); totalNotes += count; }
  }

  // MThd Header: Format 1, N tracks, 480 TPQ
  const header = [
    0x4D, 0x54, 0x68, 0x64, // "MThd"
    0x00, 0x00, 0x00, 0x06, // header length = 6
    0x00, 0x01,             // format = 1 (SMF Type 1)
    ...u16BE(tracks.length),
    ...u16BE(TPQ)
  ];

  let totalLen = header.length;
  for (let i = 0; i < tracks.length; i++) totalLen += tracks[i].length;
  const bytes = new Uint8Array(totalLen);
  bytes.set(header, 0);
  let offset = header.length;
  for (let i = 0; i < tracks.length; i++) {
    bytes.set(tracks[i], offset);
    offset += tracks[i].length;
  }

  return {
    bytes,
    filename: buildMidiFilename(bars),
    trackCount: tracks.length,
    noteCount: totalNotes,
    bars,
    scope
  };
}

export function exportMidiFile(options) {
  const result = buildMidiBytes(options);
  if (result.noteCount === 0) {
    return { exported: false, reason: 'no_notes', ...result };
  }
  const blob = new Blob([result.bytes], { type: 'audio/midi' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = result.filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 1500);
  return { exported: true, ...result };
}
