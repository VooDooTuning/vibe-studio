// =========================================================================
// 1. UTILITIES, MUSIC THEORY, PRESETS, RANDOMIZER POOLS, ARRANGEMENT & AI
// =========================================================================

export function clamp(v, lo, hi, fb) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fb;
}

export function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function hexToRgb01(hex) {
  const h = String(hex || '#38bdf8').replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0');
  const n = parseInt(full.slice(0, 6), 16) || 0;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export const KEY_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const SCALES = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  harmonic_minor: [0, 2, 3, 5, 7, 8, 11],
  melodic_minor: [0, 2, 3, 5, 7, 9, 11],
  major: [0, 2, 4, 5, 7, 9, 11],
  pentatonic: [0, 3, 5, 7, 10]
};

export function midiToNoteName(m) {
  const n = Math.round(clamp(m, 0, 127, 60));
  return KEY_NAMES[n % 12] + (Math.floor(n / 12) - 1);
}

export function getScaleNotes(root, scaleName, octave) {
  const s = SCALES[scaleName] || SCALES.minor;
  const base = 12 * (octave + 1) + (root % 12);
  return s.map(i => base + i);
}

export const NAMED_PROGRESSIONS = {
  auto: { id: 'auto', label: 'Auto (Seed)', roman: 'seed-driven', degrees: null },
  anthemic_minor: { id: 'anthemic_minor', label: 'Anthemic Minor', roman: 'i – VI – IV – V', degrees: [0, 5, 3, 4] },
  melodic_house: { id: 'melodic_house', label: 'Melodic House', roman: 'i – iv – VI – III', degrees: [0, 3, 5, 2] },
  emotional_edm: { id: 'emotional_edm', label: 'Emotional EDM', roman: 'i – v – VI – iv', degrees: [0, 4, 5, 3] },
  berlin_hypnotic: { id: 'berlin_hypnotic', label: 'Berlin Hypnotic', roman: 'i – i – bII – i', degrees: [0, 0, 1, 0] },
  festival_drop: { id: 'festival_drop', label: 'Festival Drop', roman: 'VI – IV – i – V', degrees: [5, 3, 0, 4] },
  future_lift: { id: 'future_lift', label: 'Future Lift', roman: 'IV – V – VI – i', degrees: [3, 4, 5, 0] },
  andalusian: { id: 'andalusian', label: 'Andalusian Dark', roman: 'i – VII – VI – V', degrees: [0, 6, 5, 4] },
  progressive_afterlife: { id: 'progressive_afterlife', label: 'Afterlife Prog', roman: 'i – III – iv – VI', degrees: [0, 2, 3, 5] },
  euphoric_uplift: { id: 'euphoric_uplift', label: 'Euphoric Uplift', roman: 'i – VI – III – VII', degrees: [0, 5, 2, 6] },
  dark_acid: { id: 'dark_acid', label: 'Dark Acid', roman: 'i – bII – i – VII', degrees: [0, 1, 0, 6] },
  deep_liquid: { id: 'deep_liquid', label: 'Deep Liquid', roman: 'iv – i – v – VI', degrees: [3, 0, 4, 5] },
  synthwave_drive: { id: 'synthwave_drive', label: 'Synthwave Drive', roman: 'i – III – VI – V', degrees: [0, 2, 5, 4] }
};

export const PROGRESSION_LIST = Object.values(NAMED_PROGRESSIONS);

const CHORD_PROGRESSIONS = PROGRESSION_LIST.filter(p => Array.isArray(p.degrees)).map(p => p.degrees);

export function resolveProgression(progression, seed) {
  const s = Math.abs(Math.floor(seed || 0));
  if (Array.isArray(progression) && progression.length >= 2) {
    const degs = progression.slice(0, 8).map(d => Math.abs(Math.floor(Number(d) || 0)) % 7);
    return { id: 'custom', label: 'Custom', roman: degs.map(d => String(d + 1)).join('–'), degrees: degs };
  }
  if (typeof progression === 'string' && progression !== 'auto' && NAMED_PROGRESSIONS[progression]) {
    return NAMED_PROGRESSIONS[progression];
  }
  const idx = s % CHORD_PROGRESSIONS.length;
  const named = PROGRESSION_LIST[idx + 1];
  return { id: 'auto', label: `Auto (${named.label})`, roman: named.roman, degrees: named.degrees };
}

export function getChords(root, scaleName, seed, progression) {
  const notes = getScaleNotes(root, scaleName, 3);
  const s = Math.abs(Math.floor(seed || 0));
  const resolved = resolveProgression(progression, s);
  const degs = resolved.degrees;
  const spread = (s % 4 === 2);
  return degs.map(d => {
    const i0 = d % notes.length, i1 = (d + 2) % notes.length, i2 = (d + 4) % notes.length, i3 = (d + 6) % notes.length;
    const n0 = notes[i0];
    const n1 = notes[i1] + (i1 < i0 ? 12 : 0);
    const n2 = notes[i2] + (i2 < i0 ? 12 : 0);
    const n3 = notes[i3] + (i3 < i0 ? 12 : 0);
    return spread ? [n0, n2, n1 + 12, n3] : [n0, n1, n2, n3];
  });
}

export function getActiveChords(root, scaleName, seed, progression, section) {
  const full = getChords(root, scaleName, seed, progression);
  if (section === 'BREAKDOWN' && full.length > 2) {
    return full.slice(0, Math.ceil(full.length / 2));
  }
  return full;
}

export function chordSymbol(chord, scaleName) {
  if (!Array.isArray(chord) || !chord.length) return 'Cm';
  const rootName = KEY_NAMES[chord[0] % 12];
  if (scaleName === 'pentatonic') return rootName + '5';
  const pcs = chord.map(n => ((n - chord[0]) % 12 + 12) % 12);
  const hasMaj3 = pcs.includes(4);
  const hasMin3 = pcs.includes(3);
  const hasDim5 = pcs.includes(6) && !pcs.includes(7);
  const hasMaj7 = pcs.includes(11);
  const hasMin7 = pcs.includes(10);
  if (hasDim5 && hasMin3) return rootName + (hasMin7 ? 'm7b5' : 'dim');
  if (hasMaj3) return rootName + (hasMaj7 ? 'maj7' : (hasMin7 ? '7' : ''));
  if (hasMin3) return rootName + (hasMaj7 ? 'm(maj7)' : (hasMin7 ? 'm7' : 'm'));
  return rootName + 'sus';
}

// Smarter deterministic 32-step (2-bar) chord-aware, section-aware lead/solo generator (v2.9.0)
// Keeps the 8-bit/synth soul while adding chord-tone targeting, 16th burst runs,
// wider multi-octave range, subtle glide/vibrato articulation, and section phrasing.
export function getLeadMotif(seed, density, section) {
  const sec = section || 'GROOVE';
  const secSalt = sec === 'DROP' ? 17 : (sec === 'BUILD' ? 31 : (sec === 'BREAKDOWN' ? 47 : 0));
  let a = ((Math.abs(Math.floor(seed || 0)) + 1 + secSalt) * 2654435761) >>> 0;
  const rand = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const d = clamp(density, 0.2, 0.95, 0.55);
  const motifs = sec === 'BREAKDOWN'
    ? [[0, 6, 12], [0, 8, 12], [2, 8, 14]]
    : (sec === 'DROP'
      ? [[0, 2, 3, 6, 8, 10, 12, 14], [0, 3, 6, 7, 10, 12, 14], [0, 2, 4, 6, 8, 11, 14]]
      : [
          [0, 3, 6, 10, 12, 14],     // Syncopated EDM hook
          [0, 2, 4, 6, 10, 14],      // Driving house/techno riff
          [0, 3, 4, 8, 11, 14],      // Future bass bounce
          [0, 2, 6, 8, 10, 12],      // Anthemic trance lead
          [0, 4, 6, 9, 12, 14]       // Liquid/melodic phrase
        ]);
  const baseSteps = motifs[Math.floor(rand() * motifs.length)];
  const phrase1 = new Array(16).fill(null);
  let curDeg = Math.floor(rand() * 3);
  let curOct = sec === 'DROP' && rand() < 0.35 ? 12 : 0;
  const leaps = [-2, -1, 0, 1, 2, 3, -1, 1, 2];

  for (let i = 0; i < baseSteps.length; i++) {
    const st = baseSteps[i];
    const keepProb = sec === 'BREAKDOWN' ? (0.45 + d * 0.45) : (0.38 + d * 0.62);
    if (i > 0 && rand() > keepProb) continue;
    const prevDeg = curDeg;
    if (i > 0) {
      curDeg += leaps[Math.floor(rand() * leaps.length)];
      // Uncaged range: gracefully step across octaves instead of hard-clamping at 0..6
      if (curDeg > 6) { curDeg -= 7; curOct = Math.min(12, curOct + 12); }
      else if (curDeg < 0) { curDeg += 7; curOct = Math.max(-12, curOct - 12); }
    }
    const isStrong = (st === 0 || st === 8 || i === 0);
    const nextSt = baseSteps[i + 1] !== undefined ? baseSteps[i + 1] : 16;
    const durScale = sec === 'BREAKDOWN' ? 1.25 : 0.88;
    const durSteps = Math.max(0.85, Math.min(sec === 'BREAKDOWN' ? 6.0 : 4.2, (nextSt - st) * durScale));
    const glide = (i > 0 && Math.abs(curDeg - prevDeg) >= 2 && rand() < 0.32) ? (curDeg > prevDeg ? -2 : 2) : 0;
    const vib = durSteps >= 2.6 ? (sec === 'BREAKDOWN' ? 9 : 6) : 0;
    phrase1[st] = {
      deg: curDeg,
      target: isStrong ? 'chord' : 'scale',
      chordToneIdx: Math.floor(rand() * 4),
      oct: curOct,
      durSteps,
      accent: isStrong,
      glide,
      vib
    };
  }

  // Bar 2: Response mirrors opening call, varies resolution, and injects 16th-note burst runs on BUILD/DROP or high density
  const out = new Array(32).fill(null);
  for (let i = 0; i < 16; i++) out[i] = phrase1[i];
  for (let i = 0; i < 16; i++) {
    const src = phrase1[i];
    if (!src) continue;
    if (i < 8) {
      out[16 + i] = Object.assign({}, src);
    } else {
      let deg = src.deg + (i >= 12 ? (rand() < 0.5 ? -1 : 1) : (rand() < 0.4 ? 2 : 0));
      let oct = src.oct;
      if (deg > 6) { deg -= 7; oct = Math.min(12, oct + 12); }
      else if (deg < 0) { deg += 7; oct = Math.max(-12, oct - 12); }
      if (sec === 'DROP' && i >= 12 && rand() < 0.35) oct = 12;
      out[16 + i] = {
        deg,
        target: (i === 8 || i >= 12) ? 'chord' : 'scale',
        chordToneIdx: (src.chordToneIdx + 1) % 4,
        oct,
        durSteps: src.durSteps,
        accent: src.accent || i === 12,
        glide: src.glide,
        vib: src.durSteps >= 2.6 ? 7 : 0
      };
    }
  }

  // Fast 16th-note burst run into bar line (BUILD, DROP, or dense GROOVE)
  const wantBurst = (sec === 'BUILD' || sec === 'DROP' || d >= 0.62) && sec !== 'BREAKDOWN';
  if (wantBurst && rand() < (sec === 'DROP' ? 0.85 : (sec === 'BUILD' ? 0.90 : 0.65))) {
    const runStart = rand() < 0.5 ? 28 : 12;
    const dir = (sec === 'BUILD' || rand() < 0.65) ? 1 : -1;
    let rDeg = dir > 0 ? 1 : 5;
    let rOct = sec === 'DROP' ? 12 : 0;
    for (let k = 0; k < 4; k++) {
      let dNow = rDeg + k * dir;
      let oNow = rOct;
      if (dNow > 6) { dNow -= 7; oNow = Math.min(12, oNow + 12); }
      else if (dNow < 0) { dNow += 7; oNow = Math.max(-12, oNow - 12); }
      out[runStart + k] = {
        deg: dNow,
        target: k === 3 ? 'chord' : 'scale',
        chordToneIdx: 0,
        oct: oNow,
        durSteps: 0.9,
        accent: k === 0 || k === 3,
        glide: k === 0 ? -dir : 0,
        vib: 0
      };
    }
  }

  return out;
}

export function leadNoteForCell(cell, chord, scale) {
  if (!cell) return 60;
  let midi;
  if (cell.target === 'chord' && Array.isArray(chord) && chord.length) {
    const tone = chord[(cell.chordToneIdx || 0) % chord.length];
    midi = tone + 12 + (cell.oct || 0);
  } else {
    midi = scale[Math.abs(cell.deg || 0) % scale.length] + (cell.oct || 0);
  }
  while (midi < 52) midi += 12;
  while (midi > 96) midi -= 12;
  return midi;
}

export function makeFx(o) {
  return Object.assign({
    filter: 0.72, resonance: 0.18, reverb: 0.45, delay: 0.30,
    chorus: 0.25, phaser: 0.0, sidechain: 0.20, overdrive: 0.10,
    autoPan: 0.25, bitcrush: 0.0, vinyl: 0.0, rain: 0.0
  }, o || {});
}

export function makeVis(o) {
  return Object.assign({
    mode: 'procedural', scene: 'lofi_room', world: 'neon_rain', warp: 0, generator: 0,
    speed: 0.85, reactivity: 1.0, maxBrightness: 0.82,
    quality: 'auto', autoVj: true, customShader: ''
  }, o || {});
}

export const PALETTE_PRESETS = [
  { name: 'Cyber Ice', primary: '#38bdf8', secondary: '#818cf8', accent: '#f472b6', bg: '#05060b' },
  { name: 'Outrun', primary: '#ec4899', secondary: '#22d3ee', accent: '#f59e0b', bg: '#090314' },
  { name: 'Acid Toxic', primary: '#a3e635', secondary: '#e879f9', accent: '#22d3ee', bg: '#030b06' },
  { name: 'Blood Phonk', primary: '#ef4444', secondary: '#9333ea', accent: '#f97316', bg: '#0d0305' },
  { name: 'Deep Dub', primary: '#2dd4bf', secondary: '#0284c7', accent: '#a7f3d0', bg: '#020a0d' },
  { name: 'Cathedral', primary: '#f59e0b', secondary: '#818cf8', accent: '#fde047', bg: '#07040e' },
  { name: 'Aurora', primary: '#34d399', secondary: '#6366f1', accent: '#38bdf8', bg: '#020814' },
  { name: 'Hyper Pop', primary: '#f472b6', secondary: '#38bdf8', accent: '#fde047', bg: '#080412' }
];

export const STEM_COLORS = {
  drums: '#38bdf8', bass: '#f59e0b', chords: '#a855f7', lead: '#22d3ee',
  arp: '#f472b6', bells: '#34d399', choir: '#818cf8', perc: '#fb7185', atmo: '#94a3b8'
};

export const PRESETS = [
  { id: 'midnight_lofi', vibeName: 'Midnight Lo-Fi', conductorNote: 'Cozy late-night jazz lo-fi — boom-bap groove, upright bass, warm Rhodes with gentle breathe, midnight sax, dusty lofi-keys arp, finger snaps & window rain', bpm: 78, keyRoot: 2, scale: 'dorian', progression: 'melodic_house', swing: 0.14, mutateSeed: 12,
    drums: { voice: 'boomBap', vol: 0.66, mute: false }, bass: { voice: 'uprightBass', vol: 0.72, mute: false }, chords: { voice: 'rhodes', vol: 0.80, mute: false, breathe: { depth: 0.22, bars: 8 } },
    lead: { voice: 'saxLead', vol: 0.46, mute: false, density: 0.44 }, arp: { voice: 'lofiKeysArp', vol: 0.30, mute: false, density: 0.46, rateMap: { GROOVE: 4, BUILD: 8, DROP: 8, BREAKDOWN: 4 } },
    bells: { voice: 'vibraphone', vol: 0.36, mute: false }, choir: { voice: 'whisperPad', vol: 0.20, mute: false },
    perc: { voice: 'fingerSnap', vol: 0.36, mute: false, density: 0.55, euclidean: { hits: 3, steps: 8, rot: 2 } }, atmo: { voice: 'rain', vol: 0.22, mute: false },
    fx: makeFx({ filter: 0.68, resonance: 0.16, reverb: 0.56, delay: 0.34, chorus: 0.24, sidechain: 0.14, overdrive: 0.08, autoPan: 0.22, vinyl: 0.14, rain: 0.24 }),
    palette: { primary: '#38bdf8', secondary: '#818cf8', accent: '#fbbf24', bg: '#05060b' }, visual: makeVis({ mode: 'scene', scene: 'lofi_room', world: 'neon_rain', warp: 0, generator: 0, speed: 0.72, reactivity: 0.95 }) },

  { id: 'liquid_jungle', vibeName: 'Telemetry Lullaby', conductorNote: 'A lullaby for machines — brushed kit, pure sine sub, Rhodes & a theremin drifting over harp glissandi and forest air', bpm: 96, keyRoot: 9, scale: 'lydian', swing: 0.04,
    drums: { voice: 'brushKit', vol: 0.45, mute: false }, bass: { voice: 'pureSub', vol: 0.60, mute: false }, chords: { voice: 'rhodes', vol: 0.60, mute: false },
    lead: { voice: 'theremin', vol: 0.55, mute: false, density: 0.35 }, arp: { voice: 'harpGliss', vol: 0.75, mute: false, density: 0.90 },
    bells: { voice: 'musicBox', vol: 0.35, mute: false }, choir: { voice: 'gregorian', vol: 0.40, mute: false },
    perc: { voice: 'shakerRim', vol: 0.35, mute: false, density: 0.50 }, atmo: { voice: 'forestFloor', vol: 0.45, mute: false },
    fx: makeFx({ filter: 0.70, resonance: 0.25, reverb: 0.70, delay: 0.45, chorus: 0.30, phaser: 0.20, sidechain: 0.15, autoPan: 0.35, rain: 0.20 }),
    palette: { primary: '#7dd3fc', secondary: '#a78bfa', accent: '#f0abfc', bg: '#050510' }, visual: makeVis({ world: 'neon_rain', warp: 2, generator: 2, speed: 0.5, reactivity: 0.7 }) },

  { id: 'polyphia_tribute', vibeName: 'Playing Muse', conductorNote: 'Polyphia tribute — E harmonic minor trap-metal: synth-guitar shred, acid riff sequencer & dotted delay, gold on black', bpm: 148, keyRoot: 4, scale: 'harmonic_minor', swing: 0.03, mutateSeed: 11,
    drums: { voice: 'trapFuture', vol: 0.85, mute: false }, bass: { voice: 'synthwavePluck', vol: 0.80, mute: false }, chords: { voice: 'darkDrone', vol: 0.30, mute: false },
    lead: { voice: 'synthGuitar', vol: 0.65, mute: false, density: 0.80 }, arp: { voice: 'acidSeq', vol: 0.50, mute: false, density: 0.85 },
    bells: { voice: 'musicBox', vol: 0.35, mute: false }, choir: { voice: 'whisperPad', vol: 0.0, mute: true },
    perc: { voice: 'glitchClicks', vol: 0.40, mute: false, density: 0.50 }, atmo: { voice: 'cyberCity', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.90, resonance: 0.18, reverb: 0.35, delay: 0.42, chorus: 0.35, phaser: 0.10, sidechain: 0.35, overdrive: 0.30, autoPan: 0.30, bitcrush: 0.05 }),
    palette: { primary: '#e8e3d8', secondary: '#8a8d93', accent: '#d4af37', bg: '#0a0a0c' }, visual: makeVis({ world: 'fractal_core', warp: 1, generator: 5, speed: 1.2, reactivity: 1.3 }) },

  { id: 'neon_outrun', vibeName: 'Neon Outrun 88', conductorNote: '1988 midnight highway synthwave — punchy DX7 FM bass, tape brass, synth guitar solo, vocoder chords, retro laser zaps & cockpit cruise', bpm: 114, keyRoot: 9, scale: 'minor', progression: 'synthwave_drive', swing: 0.0, mutateSeed: 24,
    drums: { voice: 'techno909', vol: 0.84, mute: false, kickMap: { GROOVE: 4, BUILD: 8, DROP: [4, 4, 8, 4], BREAKDOWN: 2 } }, bass: { voice: 'fmBass', vol: 0.84, mute: false }, chords: { voice: 'tapeBrass', vol: 0.68, mute: false },
    lead: { voice: 'synthGuitar', vol: 0.58, mute: false, density: 0.56 }, arp: { voice: 'synthwaveArp', vol: 0.54, mute: false, density: 0.74, rateMap: { GROOVE: 8, BUILD: 16, DROP: 16, BREAKDOWN: 8 } },
    bells: { voice: 'chipBell', vol: 0.28, mute: false }, choir: { voice: 'vocoderChords', vol: 0.48, mute: false },
    perc: { voice: 'laserZap', vol: 0.34, mute: false, density: 0.42, euclidean: { hits: 3, steps: 16, rot: 6 } }, atmo: { voice: 'cyberCity', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.86, resonance: 0.24, reverb: 0.54, delay: 0.44, chorus: 0.42, sidechain: 0.52, overdrive: 0.16, autoPan: 0.28, rain: 0.08 }),
    palette: { primary: '#ec4899', secondary: '#22d3ee', accent: '#f59e0b', bg: '#090314' }, visual: makeVis({ mode: 'scene', scene: 'midnight_drive', world: 'cyber_grid', warp: 5, generator: 2, speed: 1.0, reactivity: 1.15 }) },

  { id: 'skyline_edm', vibeName: 'Skyline EDM Drop', conductorNote: 'Euphoric mainstage progressive EDM — festival kit, offbeat bass, bright trance piano, supersaw anthem lead, angelic choir & shimmering tambourine', bpm: 128, keyRoot: 4, scale: 'major', progression: 'festival_drop', swing: 0.0, mutateSeed: 7,
    drums: { voice: 'festivalEDM', vol: 0.88, mute: false }, bass: { voice: 'offbeatEDM', vol: 0.84, mute: false }, chords: { voice: 'trancePiano', vol: 0.74, mute: false },
    lead: { voice: 'supersawLead', vol: 0.66, mute: false, density: 0.64 }, arp: { voice: 'trance16th', vol: 0.48, mute: false, density: 0.72, rateMap: { GROOVE: 8, BUILD: 16, DROP: 16, BREAKDOWN: 4 } },
    bells: { voice: 'celesta', vol: 0.32, mute: false }, choir: { voice: 'angelicAhh', vol: 0.52, mute: false, breathe: { depth: 0.30, bars: 4 } },
    perc: { voice: 'tambourine', vol: 0.44, mute: false, density: 0.62, euclidean: { hits: 7, steps: 16, rot: 1 } }, atmo: { voice: 'cyberCity', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.92, resonance: 0.16, reverb: 0.50, delay: 0.36, chorus: 0.28, sidechain: 0.70, overdrive: 0.12, autoPan: 0.22 }),
    palette: { primary: '#38bdf8', secondary: '#f472b6', accent: '#fde047', bg: '#060916' }, visual: makeVis({ mode: 'world', world: 'cyber_grid', warp: 1, generator: 0, speed: 1.12, reactivity: 1.28 }) },

  { id: 'concrete_rap', vibeName: '90s Concrete Rap', conductorNote: 'Golden-era East Coast boom-bap — swung dusty drums, deep 808 sub, smoky Rhodes, smooth sax & vocal chops with turntable scratches', bpm: 90, keyRoot: 5, scale: 'dorian', progression: 'melodic_house', swing: 0.16, mutateSeed: 31,
    drums: { voice: 'boomBap', vol: 0.88, mute: false }, bass: { voice: 'sub808', vol: 0.86, mute: false }, chords: { voice: 'rhodes', vol: 0.72, mute: false },
    lead: { voice: 'saxLead', vol: 0.52, mute: false, density: 0.48 }, arp: { voice: 'lofiKeysArp', vol: 0.26, mute: false, density: 0.36, euclidean: { hits: 5, steps: 16, rot: 0 } },
    bells: { voice: 'vibraphone', vol: 0.34, mute: false }, choir: { voice: 'vocalChops', vol: 0.46, mute: false },
    perc: { voice: 'scratchHit', vol: 0.44, mute: false, density: 0.48, euclidean: { hits: 3, steps: 16, rot: 4 } }, atmo: { voice: 'fireplace', vol: 0.14, mute: false },
    fx: makeFx({ filter: 0.74, resonance: 0.18, reverb: 0.38, delay: 0.28, chorus: 0.18, sidechain: 0.32, overdrive: 0.22, vinyl: 0.18 }),
    palette: { primary: '#f59e0b', secondary: '#fb7185', accent: '#fde047', bg: '#0c0705' }, visual: makeVis({ mode: 'world', world: 'liquid_plasma', warp: 2, generator: 0, speed: 0.65, reactivity: 1.05 }) },

  { id: 'obsidian_darktrap', vibeName: 'Obsidian Dark Trap', conductorNote: 'Menacing 144 BPM dark trap — trap-future hi-hat rolls, gliding slide-808s, dark drone, 8-bit chip arp, cathedral bells & industrial pipe hits', bpm: 144, keyRoot: 1, scale: 'phrygian', progression: 'dark_acid', swing: 0.04, mutateSeed: 58,
    drums: { voice: 'trapFuture', vol: 0.92, mute: false, kickMap: { GROOVE: 4, BUILD: 8, DROP: [8, 4, 16, 4] } }, bass: { voice: 'slide808', vol: 0.90, mute: false }, chords: { voice: 'darkDrone', vol: 0.44, mute: false },
    lead: { voice: 'acidLead', vol: 0.50, mute: false, density: 0.52 }, arp: { voice: 'chipArp', vol: 0.48, mute: false, density: 0.66, rateMap: { GROOVE: 8, BUILD: 16, DROP: 16, BREAKDOWN: 4 } },
    bells: { voice: 'tubularBell', vol: 0.34, mute: false }, choir: { voice: 'darkOoh', vol: 0.48, mute: false, breathe: { depth: 0.35, bars: 4 } },
    perc: { voice: 'metalPipe', vol: 0.42, mute: false, density: 0.55, euclidean: { hits: 5, steps: 16, rot: 2 } }, atmo: { voice: 'subRumble', vol: 0.18, mute: false },
    fx: makeFx({ filter: 0.76, resonance: 0.34, reverb: 0.48, delay: 0.38, sidechain: 0.46, overdrive: 0.44, bitcrush: 0.16, autoPan: 0.24 }),
    palette: { primary: '#ef4444', secondary: '#9333ea', accent: '#f97316', bg: '#0b0306' }, visual: makeVis({ mode: 'world', world: 'fractal_core', warp: 3, generator: 5, speed: 1.08, reactivity: 1.3 }) },

  { id: 'berlin_bunker', vibeName: 'Berlin Bunker 136', conductorNote: 'Peak-time underground Berlin acid techno — rumble 909 with breakdown heartbeat kick, squelchy 303, dub-ping Euclidean arp & woodblock polyrhythm', bpm: 136, keyRoot: 0, scale: 'phrygian', progression: 'berlin_hypnotic', swing: 0.0, mutateSeed: 9,
    drums: { voice: 'berlinRumble', vol: 0.92, mute: false, kickMap: { GROOVE: 4, BUILD: 8, DROP: [4, 4, 8, 4], BREAKDOWN: 4 } }, bass: { voice: 'acid303', vol: 0.88, mute: false }, chords: { voice: 'dubStab', vol: 0.56, mute: false },
    lead: { voice: 'acidLead', vol: 0.54, mute: false, density: 0.60 }, arp: { voice: 'dubPingArp', vol: 0.52, mute: false, density: 0.76, euclidean: { hits: 7, steps: 16, rot: 0 } },
    bells: { voice: 'cyberChime', vol: 0.24, mute: false }, choir: { voice: 'vocalStabs', vol: 0.44, mute: false },
    perc: { voice: 'woodblock', vol: 0.46, mute: false, density: 0.65, euclidean: { hits: 5, steps: 12, rot: 0 } }, atmo: { voice: 'subRumble', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.86, resonance: 0.46, reverb: 0.46, delay: 0.44, phaser: 0.26, sidechain: 0.74, overdrive: 0.36, autoPan: 0.26 }),
    palette: { primary: '#a3e635', secondary: '#22d3ee', accent: '#e879f9', bg: '#030a06' }, visual: makeVis({ mode: 'world', world: 'tunnel_pulse', warp: 0, generator: 3, speed: 1.18, reactivity: 1.3 }) },

  { id: 'velvet_dnb', vibeName: 'Velvet Liquid DnB', conductorNote: '172 BPM sunlit liquid drum & bass — Amen breakbeat, lush Reese bass, warm Rhodes, formant vocal lead, plucked koto arp, handpan & bongo groove', bpm: 172, keyRoot: 7, scale: 'dorian', progression: 'deep_liquid', swing: 0.04, mutateSeed: 42,
    drums: { voice: 'dnbBreak', vol: 0.84, mute: false }, bass: { voice: 'reese', vol: 0.84, mute: false }, chords: { voice: 'rhodes', vol: 0.68, mute: false, breathe: { depth: 0.25, bars: 8 } },
    lead: { voice: 'vocalLead', vol: 0.52, mute: false, density: 0.50 }, arp: { voice: 'kotoArp', vol: 0.46, mute: false, density: 0.64, euclidean: { hits: 7, steps: 16, rot: 2 } },
    bells: { voice: 'handpan', vol: 0.46, mute: false }, choir: { voice: 'edmVocalChops', vol: 0.44, mute: false },
    perc: { voice: 'bongoSync', vol: 0.42, mute: false, density: 0.58, euclidean: { hits: 5, steps: 16, rot: 0 } }, atmo: { voice: 'oceanSurf', vol: 0.14, mute: false },
    fx: makeFx({ filter: 0.84, resonance: 0.20, reverb: 0.54, delay: 0.40, chorus: 0.34, sidechain: 0.42, autoPan: 0.34 }),
    palette: { primary: '#2dd4bf', secondary: '#38bdf8', accent: '#f472b6', bg: '#02090e' }, visual: makeVis({ mode: 'world', world: 'deep_chamber', warp: 4, generator: 4, speed: 1.05, reactivity: 1.15 }) },

  { id: 'orbital_ambient', vibeName: 'Orbital Drift', conductorNote: 'Drumless deep-space ambient — breathing strings & angelic choir, pure sine sub, handpan & wind chimes, Euclidean tabla pulse & starship observation deck', bpm: 70, keyRoot: 2, scale: 'lydian', progression: 'progressive_afterlife', swing: 0.0, mutateSeed: 16,
    sectionFX: { enabled: true, filterSweep: 0.92, densityScale: 0.88, fxThrow: 0.90 },
    drums: { voice: 'brushKit', vol: 0.32, mute: true }, bass: { voice: 'pureSub', vol: 0.68, mute: false, breathe: { depth: 0.35, bars: 8 } }, chords: { voice: 'stringSection', vol: 0.68, mute: false, breathe: { depth: 0.42, bars: 8 } },
    lead: { voice: 'theremin', vol: 0.44, mute: false, density: 0.34, breathe: { depth: 0.30, bars: 6 } }, arp: { voice: 'glassArp', vol: 0.48, mute: false, density: 0.58, euclidean: { hits: 5, steps: 12, rot: 0 } },
    bells: { voice: 'windChime', vol: 0.44, mute: false }, choir: { voice: 'angelicAhh', vol: 0.54, mute: false, breathe: { depth: 0.48, bars: 12 } },
    perc: { voice: 'tablaTap', vol: 0.36, mute: false, density: 0.45, euclidean: { hits: 3, steps: 11, rot: 0 } }, atmo: { voice: 'spaceshipHum', vol: 0.42, mute: false },
    fx: makeFx({ filter: 0.66, resonance: 0.22, reverb: 0.84, delay: 0.58, chorus: 0.38, phaser: 0.24, sidechain: 0.04, autoPan: 0.48 }),
    palette: { primary: '#38bdf8', secondary: '#818cf8', accent: '#f59e0b', bg: '#03050c' }, visual: makeVis({ mode: 'scene', scene: 'orbital_cabin', world: 'astral_void', warp: 2, generator: 4, speed: 0.45, reactivity: 0.85 }) }
];

export const PROMPT_POOLS = {
  settings: [
    'abandoned Tokyo arcade at 3 AM', 'deep-sea hydrothermal vent', 'neon rain highway in 2089',
    'brutalist concrete Berlin bunker', 'orbiting glass space station', 'misty Kyoto bamboo shrine',
    'submerged obsidian cathedral', 'sun-bleached desert radio tower', 'frozen Arctic research outpost',
    'underground London subway tunnel', 'bioluminescent cavern', 'retro VHS basement studio',
    'holographic night market', 'zero-gravity botanical dome', 'stormy Pacific cargo ship',
    'gothic candlelit observatory', 'neon-drenched Osaka rooftop', 'midnight mountain drift pass',
    'smoky Kingston analog dub studio', 'warm sunlit Tijuana street festival', 'molten hellfire foundry pit',
    'late-night Brooklyn jazz loft', 'rainy rooftop terrace in Lagos', 'velvet 1970s disco roller rink'
  ],
  subgenres: [
    'dark phonk drift', 'liquid jungle DnB', 'Berlin dub techno', 'astral dungeon synth',
    'hypnotic acid 303 rave', 'UK garage 2-step', 'industrial EBM', 'outrun 1984 synthwave',
    'midnight dusty lo-fi', 'deep space ambient', 'neurofunk bass music', 'glitch hop',
    'hyper-trance', 'cyberpunk electro', 'minimal microhouse', 'vaporwave dreamscape',
    'roots reggae one-drop dub', 'King Tubby analog dub', 'cumbia sonidera dance groove',
    'corridos tumbados / norteño bounce', 'reggaeton perreo dembow', 'Mick Gordon argent DOOM metal',
    'dusty 90s boom-bap jazz-hop', 'slap-bass funk / nu-disco', 'afrobeats / amapiano log-drum groove',
    'melodic festival EDM anthem', 'math-rock Polyphia trap-guitar', 'shoegaze dream-pop haze',
    'late-night R&B neo-soul', 'chiptune retro boss-battle arcade'
  ],
  hooks: [
    'squelching resonant 303 acid slides', 'clipped 808 sub with pitched cowbell',
    'Karplus-Strong plucked koto melodies', 'wide detuned supersaw swells',
    'swept 4-stage dub phaser stabs', 'rhythmic formant vocal chops',
    'delicate detuned music box arps', 'distorted FM metallic clangs',
    'warm tape-drifting Rhodes chords', 'fast 16th-note trance arpeggios',
    'overdriven cyberpunk synth-guitar riffs', 'FM neuro growl basslines',
    'dark cathedral tubular bells', 'classic percussive M1 house organ',
    'micro-glitch laser zaps and clicks', 'talkbox vocoder harmonic drones',
    'offbeat skank guitar chops & breathy dub melodica', 'deep one-drop sub with spring-delay dub sirens',
    'bouncy root-5th tuba oompah & button accordion lead', 'güiro chika-chika percussion & nylon guitar plucks',
    'chainsaw Polivoks sub-bass & palm-muted 9-string argent chugs', 'screaming industrial feedback lead & forge anvil slams',
    'native 32nd-note blast beats with double-kick swells', 'syncopated bongos, Euclidean woodblocks & finger snaps',
    'angelic euphoric choir pads with celesta sparkle', 'walking upright bass & smoky midnight sax lead'
  ],
  visuals: [
    'kaleidoscope neon tunnel', 'bioluminescent liquid plasma', 'CRT scanline retro grid',
    'hypnotic fractal interference', 'aurora ribbons in deep space', 'polar warp starfield',
    'hyperbolic folded geometry', 'cybernetic wireframe horizon', 'pulsing obsidian rings',
    'chromatic orbital spiral', 'glowing acid rain trails', 'liquid chrome ripples',
    'hellfire lava pit with Cyberdemon drums', 'rainy lo-fi synth room at dusk',
    'midnight JDM highway drift cockpit', 'orbital space cabin overlooking a ringed planet'
  ]
};

export function generateCombinatorialPrompt() {
  const bpm = Math.floor(72 + Math.random() * 102);
  return `${pick(PROMPT_POOLS.subgenres)} set in a ${pick(PROMPT_POOLS.settings)} at ${bpm} BPM, featuring ${pick(PROMPT_POOLS.hooks)}, with ${pick(PROMPT_POOLS.visuals)} visuals`;
}

export function generateChaosVibe() {
  const archetypes = [
    { name: 'Festival EDM', bpm: [126, 132], scales: ['major', 'minor', 'dorian'], drums: ['festivalEDM', 'melodicHouse'], bass: ['offbeatEDM', 'rollingTrance', 'fmBass'], chords: ['grandPiano', 'trancePiano', 'tranceGate', 'supersaw'], lead: ['supersawLead', 'vocalLead', 'talkboxLead', 'synthGuitar'], arp: ['trance16th', 'synthwaveArp', 'chipArp'], choir: ['angelicAhh', 'formantChoir', 'edmVocalChops', 'vocalStabs'], perc: ['tambourine', 'riserHits', 'shakerRim', 'bongoSync'], sc: 0.72, clean: true },
    { name: 'Berlin Techno', bpm: [134, 146], scales: ['phrygian', 'minor', 'melodic_minor'], drums: ['berlinRumble', 'techno909', 'industrial'], bass: ['rollingTrance', 'acid303', 'reese', 'fmBass'], chords: ['darkDrone', 'dubStab', 'tranceGate'], lead: ['acidLead', 'talkboxLead', 'synthGuitar'], arp: ['dubPingArp', 'cyberPulse', 'acidSeq'], choir: ['vocalStabs', 'vocoderDrone', 'vocoderChords'], perc: ['woodblock', 'metalPipe', 'glitchClicks', 'laserZap'], sc: 0.72, clean: true },
    { name: 'Melodic House', bpm: [120, 128], scales: ['melodic_minor', 'dorian', 'lydian'], drums: ['melodicHouse', 'festivalEDM'], bass: ['fmBass', 'rollingTrance', 'offbeatEDM', 'slapBass'], chords: ['supersaw', 'grandPiano', 'rhodes', 'houseOrgan'], lead: ['saxLead', 'karplusPluck', 'vocalLead', 'flute'], arp: ['synthwaveArp', 'glassArp', 'kotoArp', 'harpGliss'], choir: ['angelicAhh', 'edmVocalChops', 'vocoderChords', 'vocalChops'], perc: ['bongoSync', 'tambourine', 'shakerRim', 'tribalConga'], sc: 0.60, clean: true },
    { name: 'Tech / Argent Metal', bpm: [130, 220], scales: ['harmonic_minor', 'phrygian'], drums: ['metalKit', 'industrial'], bass: ['chainsawBass', 'djentBass', 'reese'], chords: ['argentChug', 'darkDrone', 'stringSection'], lead: ['hellScream', 'synthGuitar', 'nylonLead'], arp: ['chipArp', 'acidSeq', 'cyberPulse'], choir: ['gregorian', 'darkOoh'], perc: ['anvilSlam', 'metalPipe', 'taiko', 'orchestraHit'], sc: 0.35, clean: false },
    { name: 'Roots Reggae / Dub', bpm: [74, 88], scales: ['minor', 'dorian', 'major'], drums: ['oneDrop'], bass: ['dubSub', 'pureSub'], chords: ['reggaeSkank', 'dubStab', 'rhodes'], lead: ['melodica', 'flute', 'saxLead'], arp: ['dubPingArp', 'lofiKeysArp'], choir: ['whisperPad', 'vocalChops'], perc: ['dubSiren', 'bongoSync', 'shakerRim'], sc: 0.18, clean: true },
    { name: 'Latin / Cumbia', bpm: [88, 108], scales: ['minor', 'harmonic_minor', 'major'], drums: ['cumbiaKit', 'dembowKit'], bass: ['tubaOompah', 'sub808', 'slapBass'], chords: ['strumGuitar', 'nylonPluck', 'tapeBrass'], lead: ['accordion', 'nylonLead', 'saxLead'], arp: ['kotoArp', 'lofiKeysArp'], choir: ['vocalChops', 'edmVocalChops'], perc: ['bongoSync', 'tribalConga', 'woodblock'], sc: 0.25, clean: true },
    { name: 'Dubstep Wobble', bpm: [140, 150], scales: ['phrygian', 'minor'], drums: ['trapFuture', 'dnbBreak'], bass: ['wobbleBass', 'neuroGrowl', 'pureSub'], chords: ['darkDrone', 'supersaw'], lead: ['talkboxLead', 'acidLead', 'vocalLead'], arp: ['cyberPulse', 'chipArp', 'trance16th'], choir: ['vocalStabs', 'edmVocalChops'], perc: ['laserZap', 'metalPipe', 'riserHits', 'orchestraHit'], sc: 0.68, clean: true },
    { name: 'Dark Trap / Phonk', bpm: [130, 148], scales: ['harmonic_minor', 'phrygian'], drums: ['trapFuture', 'phonk', 'boomBap'], bass: ['slide808', 'clippedPhonk808', 'sub808'], chords: ['darkDrone', 'grandPiano', 'tapeBrass'], lead: ['retroSquare', 'acidLead', 'synthGuitar'], arp: ['chipArp', 'acidSeq', 'cyberPulse'], choir: ['darkOoh', 'vocalStabs'], perc: ['metalPipe', 'orchestraHit', 'scratchHit', 'phonkCowbell'], sc: 0.45, clean: true },
    { name: 'Liquid / Breakcore DnB', bpm: [168, 185], scales: ['dorian', 'minor', 'phrygian'], drums: ['dnbBreak', 'breakcore'], bass: ['reese', 'neuroGrowl', 'pureSub'], chords: ['rhodes', 'stringSection', 'tapeBrass'], lead: ['vocalLead', 'karplusPluck', 'theremin'], arp: ['kotoArp', 'trance16th', 'harpGliss'], choir: ['angelicAhh', 'edmVocalChops', 'formantChoir'], perc: ['bongoSync', 'tablaTap', 'glitchClicks', 'shakerRim'], sc: 0.35, clean: true },
    { name: 'UKG / Latin Bounce', bpm: [96, 134], scales: ['mixolydian', 'dorian', 'minor'], drums: ['ukGarage', 'dembowKit'], bass: ['fmBass', 'slapBass', 'sub808', 'slide808'], chords: ['houseOrgan', 'strumGuitar', 'nylonPluck', 'rhodes'], lead: ['saxLead', 'nylonLead', 'karplusPluck'], arp: ['lofiKeysArp', 'kotoArp', 'glassArp'], choir: ['vocalChops', 'edmVocalChops', 'vocoderChords'], perc: ['bongoSync', 'tribalConga', 'woodblock', 'fingerSnap'], sc: 0.40, clean: true },
    { name: 'Dusty Lo-Fi / Jazz', bpm: [68, 92], scales: ['lydian', 'dorian', 'pentatonic'], drums: ['brushKit', 'boomBap', 'lofi'], bass: ['uprightBass', 'pureSub', 'sub808'], chords: ['rhodes', 'grandPiano', 'strumGuitar'], lead: ['flute', 'saxLead', 'theremin', 'grandPiano'], arp: ['lofiKeysArp', 'harpGliss', 'kotoArp'], choir: ['whisperPad', 'angelicAhh', 'gregorian'], perc: ['fingerSnap', 'tapeClick', 'tablaTap', 'shakerRim'], sc: 0.14, clean: false }
  ];
  const arch = pick(archetypes);
  const bpm = Math.floor(arch.bpm[0] + Math.random() * (arch.bpm[1] - arch.bpm[0] + 1));
  const keyRoot = Math.floor(Math.random() * 12);
  const scale = pick(arch.scales);
  const pal = pick(PALETTE_PRESETS);

  return {
    vibeName: `${pick(['Neon', 'Submerged', 'Velvet', 'Hyper', 'Astral', 'Obsidian', 'Chrome', 'Electric', 'Phantom', 'Solar'])} ${pick(['Mirage', 'Pulse', 'Drift', 'Chamber', 'Echo', 'Protocol', 'Vortex', 'Horizon', 'Ritual', 'Circuit'])}`,
    conductorNote: `Chaos ${arch.name} in ${KEY_NAMES[keyRoot]} ${scale.replace('_', ' ')} (${bpm} BPM)`,
    bpm, keyRoot, scale,
    mutateSeed: Math.floor(Math.random() * 100),
    swing: (arch.name === 'UKG / Latin Bounce' || arch.name === 'Dusty Lo-Fi / Jazz') ? 0.14 : 0,
    drums: { voice: pick(arch.drums), vol: 0.86, mute: false },
    bass: { voice: pick(arch.bass), vol: 0.84, mute: false },
    chords: { voice: pick(arch.chords), vol: 0.72, mute: false },
    lead: { voice: pick(arch.lead), vol: 0.56, mute: Math.random() < 0.2, density: +(0.4 + Math.random() * 0.4).toFixed(2) },
    arp: { voice: pick(arch.arp), vol: 0.52, mute: Math.random() < 0.25, density: +(0.45 + Math.random() * 0.4).toFixed(2) },
    bells: { voice: pick(['kalimba', 'cyberChime', 'tubularBell', 'glassMarimba', 'musicBox', 'vibraphone', 'handpan', 'chipBell', 'celesta', 'windChime']), vol: 0.40, mute: Math.random() < 0.4 },
    choir: { voice: pick(arch.choir), vol: 0.56, mute: Math.random() < 0.25 },
    perc: { voice: pick(arch.perc), vol: 0.52, mute: false, density: +(0.4 + Math.random() * 0.35).toFixed(2) },
    atmo: { voice: pick(['rain', 'subRumble', 'cyberCity', 'underwaterSonar', 'arcticWind', 'spaceshipHum', 'forestFloor', 'fireplace', 'oceanSurf', 'hellForge']), vol: arch.clean ? 0.0 : 0.20, mute: arch.clean },
    fx: makeFx({
      filter: +(0.65 + Math.random() * 0.28).toFixed(2),
      resonance: +(0.12 + Math.random() * 0.32).toFixed(2),
      reverb: +(0.36 + Math.random() * 0.28).toFixed(2),
      delay: +(0.24 + Math.random() * 0.36).toFixed(2),
      chorus: +(0.2 + Math.random() * 0.4).toFixed(2),
      phaser: Math.random() < 0.35 ? +(0.25 + Math.random() * 0.45).toFixed(2) : 0.0,
      sidechain: arch.sc,
      overdrive: arch.clean ? +(0.15 + Math.random() * 0.35).toFixed(2) : 0.08,
      autoPan: +(0.2 + Math.random() * 0.4).toFixed(2),
      bitcrush: Math.random() < 0.2 ? 0.18 : 0.0,
      vinyl: arch.clean ? 0.0 : 0.12,
      rain: 0.0
    }),
    palette: { primary: pal.primary, secondary: pal.secondary, accent: pal.accent, bg: pal.bg },
    visual: makeVis({
      mode: 'procedural',
      warp: Math.floor(Math.random() * 6),
      generator: Math.floor(Math.random() * 6),
      speed: +(0.55 + Math.random() * 0.75).toFixed(2),
      reactivity: +(0.85 + Math.random() * 0.45).toFixed(2)
    })
  };
}

export const state = JSON.parse(JSON.stringify(PRESETS[0]));
state.progression = state.progression || 'auto';
state.autoArrange = true;
state.longEvolution = true;
state.barQuantize = true;
state.paletteLocked = false;
state.mutateSeed = 0;
state.soloStem = null;
state.customPatterns = {};
state.sectionFX = { enabled: true, filterSweep: 0.75, densityScale: 0.65, fxThrow: 0.65 };

// =========================================================================
// CANONICAL VOICE CATALOG, EUCLIDEAN RHYTHMS & STRICT PATCH VALIDATOR (v2.11.0)
// =========================================================================
export const FX_RANGES = {
  filter: [0.08, 1],
  resonance: [0, 1],
  reverb: [0, 1],
  delay: [0, 0.85],
  chorus: [0, 1],
  phaser: [0, 1],
  sidechain: [0, 1],
  overdrive: [0, 1],
  autoPan: [0, 1],
  bitcrush: [0, 1],
  vinyl: [0, 1],
  rain: [0, 1]
};

export const FX_KEYS = Object.keys(FX_RANGES);

export const VALID_RATES = [2, 4, 8, 16, 32, 64];
export const VALID_SECTIONS = ['GROOVE', 'BUILD', 'DROP', 'BREAKDOWN'];
export const VALID_VISUAL_MODES = ['scene', 'procedural', 'world'];
export const VALID_VISUAL_SCENES = ['lofi_room', 'midnight_drive', 'orbital_cabin', 'hellfire_arena'];
export const VALID_VISUAL_WORLDS = ['neon_rain', 'tunnel_pulse', 'liquid_plasma', 'cyber_grid', 'astral_void', 'fractal_core', 'deep_chamber'];

export const VOICE_CATALOG = {
  drums: {
    label: 'Drums',
    supports: { kickMap: true, snareMap: true, hatMap: true, customPatterns: true, polymeter: true, fade: true, breathe: true, solo: true, mute: true },
    notes: 'kickMap, snareMap, and hatMap control per-section rates (2|4|8|16|32|64 or bar array) in the active kit tone; explicit BREAKDOWN entries play only the mapped pieces in breakdowns.',
    voices: [
      { id: 'lofi', label: 'Lo-Fi Dusty Kit', tags: ['lofi', 'chill'] },
      { id: 'boomBap', label: 'Boom Bap 90s', tags: ['hiphop', 'lofi'] },
      { id: 'brushKit', label: 'Jazz Brush Kit', tags: ['jazz', 'ambient', 'soft'] },
      { id: 'techno909', label: 'Techno 909', tags: ['techno', 'house'] },
      { id: 'berlinRumble', label: 'Berlin Rumble 909', tags: ['techno', 'rumble'] },
      { id: 'festivalEDM', label: 'Festival EDM Kit', tags: ['edm', 'drop'] },
      { id: 'melodicHouse', label: 'Melodic House Kit', tags: ['house', 'melodic'] },
      { id: 'trapFuture', label: 'Trap / Future Bass', tags: ['trap', 'future'] },
      { id: 'phonk', label: 'Phonk 808 Kit', tags: ['phonk', 'drift'] },
      { id: 'dnbBreak', label: 'DnB Amen Break', tags: ['dnb', 'jungle'] },
      { id: 'ukGarage', label: 'UK Garage 2-Step', tags: ['ukg', '2step'] },
      { id: 'industrial', label: 'Industrial Clang', tags: ['industrial', 'dark'] },
      { id: 'metalKit', label: 'Metal Double-Kick', tags: ['metal', 'blast'] },
      { id: 'breakcore', label: 'Breakcore Glitch', tags: ['breakcore', 'idm'] },
      { id: 'dembowKit', label: 'Dembow / Reggaeton', tags: ['latin', 'dembow'] },
      { id: 'oneDrop', label: 'Reggae One-Drop Kit', tags: ['reggae', 'dub', 'roots'] },
      { id: 'cumbiaKit', label: 'Cumbia / Latin Güiro Kit', tags: ['latin', 'cumbia', 'norteno'] }
    ]
  },
  bass: {
    label: 'Bass',
    supports: { customPatterns: true, polymeter: true, fade: true, breathe: true, solo: true, mute: true },
    notes: 'Follows active chord progression root; drops out in BREAKDOWN unless driven by custom pattern.',
    voices: [
      { id: 'sub808', label: 'Sub 808', tags: ['sub', 'lofi', 'trap'] },
      { id: 'pureSub', label: 'Pure Sine Sub', tags: ['sub', 'clean', 'deep'] },
      { id: 'reese', label: 'Reese Detuned Bass', tags: ['dnb', 'dark', 'wide'] },
      { id: 'offbeatEDM', label: 'Offbeat EDM Bass', tags: ['edm', 'house'] },
      { id: 'rollingTrance', label: 'Rolling Trance 16th', tags: ['trance', 'psy', 'driving'] },
      { id: 'acid303', label: 'Acid 303 Squelch', tags: ['acid', 'techno'] },
      { id: 'neuroGrowl', label: 'Neuro Growl', tags: ['dnb', 'neuro', 'heavy'] },
      { id: 'synthwavePluck', label: 'Synthwave Pluck', tags: ['synthwave', 'retro'] },
      { id: 'clippedPhonk808', label: 'Clipped Phonk 808', tags: ['phonk', 'distorted'] },
      { id: 'djentBass', label: 'Djent Clank Bass', tags: ['metal', 'djent'] },
      { id: 'slapBass', label: 'Funk Slap Bass', tags: ['funk', 'ukg', 'groovy'] },
      { id: 'slide808', label: 'Glide Slide 808', tags: ['drill', 'trap'] },
      { id: 'wobbleBass', label: 'Dubstep Wobble', tags: ['dubstep', 'wobble'] },
      { id: 'uprightBass', label: 'Acoustic Upright', tags: ['jazz', 'lofi', 'warm'] },
      { id: 'fmBass', label: 'Classic DX7 FM Bass', tags: ['house', 'ukg', 'synthwave', '90s'] },
      { id: 'dubSub', label: 'Roots Dub Sub Bass', tags: ['reggae', 'dub', 'sub'] },
      { id: 'tubaOompah', label: 'Banda / Norteño Tuba', tags: ['latin', 'cumbia', 'corridos'] },
      { id: 'chainsawBass', label: 'Chainsaw Argent Bass', tags: ['metal', 'doom', 'industrial'] }
    ]
  },
  chords: {
    label: 'Chords',
    supports: { customPatterns: true, polymeter: true, fade: true, breathe: true, solo: true, mute: true },
    notes: 'Plays active named/auto chord progression (half-loop variant in BREAKDOWN).',
    voices: [
      { id: 'rhodes', label: 'Warm Rhodes EP', tags: ['lofi', 'jazz', 'warm'] },
      { id: 'grandPiano', label: 'Grand Piano', tags: ['piano', 'acoustic'] },
      { id: 'trancePiano', label: 'Bright Trance Piano', tags: ['edm', 'trance', 'house'] },
      { id: 'supersaw', label: 'Supersaw Pad', tags: ['edm', 'wide', 'euphoric'] },
      { id: 'tranceGate', label: 'Trance Gate Chords', tags: ['trance', 'rhythmic'] },
      { id: 'futureSwell', label: 'Future Bass Swell', tags: ['future', 'lush'] },
      { id: 'darkDrone', label: 'Dark Ambient Drone', tags: ['ambient', 'dark'] },
      { id: 'dubStab', label: 'Dub Techno Stab', tags: ['dub', 'techno'] },
      { id: 'houseOrgan', label: 'Classic House Organ', tags: ['house', 'ukg'] },
      { id: 'tapeBrass', label: 'Analog Tape Brass', tags: ['synthwave', 'retro'] },
      { id: 'nylonPluck', label: 'Nylon Pluck Chords', tags: ['acoustic', 'math'] },
      { id: 'stringSection', label: 'Lush String Section', tags: ['cinematic', 'ambient'] },
      { id: 'strumGuitar', label: 'Strummed Guitar', tags: ['lofi', 'acoustic'] },
      { id: 'reggaeSkank', label: 'Reggae Offbeat Skank', tags: ['reggae', 'dub', 'ska'] },
      { id: 'argentChug', label: 'Argent 9-String Chug', tags: ['metal', 'doom', 'djent'] }
    ]
  },
  lead: {
    label: 'Lead',
    supports: { density: true, customPatterns: true, polymeter: true, fade: true, breathe: true, solo: true, mute: true },
    notes: 'Section-aware chord-targeting motif generator with glide & vibrato; scales with density & sectionFX.densityScale.',
    voices: [
      { id: 'flute', label: 'Soft Lo-Fi Flute', tags: ['lofi', 'organic'] },
      { id: 'talkboxLead', label: 'Talkbox Formant', tags: ['funk', 'electro'] },
      { id: 'acidLead', label: 'Resonant Acid Lead', tags: ['acid', 'techno'] },
      { id: 'retroSquare', label: 'Retro 8-Bit Square', tags: ['chiptune', 'retro'] },
      { id: 'karplusPluck', label: 'Karplus String Pluck', tags: ['math', 'pluck'] },
      { id: 'chiptune', label: 'Chiptune Pulse', tags: ['8bit', 'arcade'] },
      { id: 'synthGuitar', label: 'Overdriven Synth Guitar', tags: ['rock', 'metal', 'synthwave'] },
      { id: 'supersawLead', label: 'Festival Supersaw Lead', tags: ['edm', 'anthem'] },
      { id: 'saxLead', label: 'Midnight Sax Lead', tags: ['lofi', 'jazz'] },
      { id: 'theremin', label: 'Sci-Fi Theremin', tags: ['ambient', 'space'] },
      { id: 'nylonLead', label: 'Nylon Solo Pluck', tags: ['math', 'acoustic'] },
      { id: 'grandPiano', label: 'Solo Piano Lead', tags: ['piano', 'melodic'] },
      { id: 'vocalLead', label: 'Formant Vocal Lead', tags: ['vocal', 'ukg', 'house'] },
      { id: 'melodica', label: 'Dub Reed Melodica', tags: ['reggae', 'dub', 'lofi'] },
      { id: 'accordion', label: 'Button Accordion', tags: ['latin', 'cumbia', 'norteno'] },
      { id: 'hellScream', label: 'Argent Feedback Scream', tags: ['metal', 'doom', 'industrial'] }
    ]
  },
  arp: {
    label: 'Arp',
    supports: { density: true, rateMap: true, euclidean: true, customPatterns: true, polymeter: true, fade: true, breathe: true, solo: true, mute: true },
    notes: 'Ping-pong chord arpeggiator; supports live rateMap AND Euclidean rhythm gate {hits, steps, rot}.',
    voices: [
      { id: 'trance16th', label: 'Trance 16th Pluck', tags: ['trance', 'edm'] },
      { id: 'synthwaveArp', label: 'Synthwave Analog Arp', tags: ['synthwave', 'retro'] },
      { id: 'acidSeq', label: 'Acid 303 Sequence', tags: ['acid', 'techno'] },
      { id: 'glassArp', label: 'Glass Bell Arp', tags: ['ambient', 'crystalline'] },
      { id: 'cyberPulse', label: 'Cyber Pulse Arp', tags: ['cyber', 'techno'] },
      { id: 'harpGliss', label: 'Harp Glissando', tags: ['lofi', 'lush', 'organic'] },
      { id: 'chipArp', label: '8-Bit Chiptune Arp', tags: ['8bit', 'chiptune', 'trap', 'retro'] },
      { id: 'kotoArp', label: 'Plucked Koto Arp', tags: ['world', 'dnb', 'lofi', 'organic'] },
      { id: 'lofiKeysArp', label: 'Dusty Lo-Fi Keys Arp', tags: ['lofi', 'chill', 'jazz'] },
      { id: 'dubPingArp', label: 'Dub Techno Ping Arp', tags: ['dub', 'techno', 'minimal'] }
    ]
  },
  bells: {
    label: 'Bells',
    supports: { customPatterns: true, polymeter: true, fade: true, breathe: true, solo: true, mute: true },
    notes: 'FM & physical bell accents; responds to sectionFX.densityScale.',
    voices: [
      { id: 'kalimba', label: 'Thumb Kalimba', tags: ['lofi', 'organic'] },
      { id: 'cyberChime', label: 'Cyber FM Chime', tags: ['cyber', 'ambient'] },
      { id: 'tubularBell', label: 'Cathedral Tubular Bell', tags: ['cinematic', 'dark'] },
      { id: 'glassMarimba', label: 'Glass Marimba', tags: ['ambient', 'bright'] },
      { id: 'musicBox', label: 'Music Box', tags: ['lofi', 'delicate'] },
      { id: 'vibraphone', label: 'Warm Vibraphone', tags: ['jazz', 'lofi'] },
      { id: 'handpan', label: 'Steel Handpan', tags: ['ambient', 'world', 'dnb', 'lofi'] },
      { id: 'chipBell', label: '8-Bit Crystal Bell', tags: ['8bit', 'synthwave', 'retro'] },
      { id: 'celesta', label: 'Dreamy Celesta', tags: ['edm', 'ambient', 'sparkle'] },
      { id: 'windChime', label: 'Shimmer Wind Chime', tags: ['ambient', 'space', 'organic'] }
    ]
  },
  choir: {
    label: 'Vocals / Choir',
    supports: { customPatterns: true, polymeter: true, fade: true, breathe: true, solo: true, mute: true },
    notes: 'Formant vocal chops, stabs, drones, vocoder chords, and ethereal pads.',
    voices: [
      { id: 'edmVocalChops', label: 'EDM Vocal Chops', tags: ['edm', 'ukg', 'house'] },
      { id: 'vocalStabs', label: 'Rave Vocal Stabs', tags: ['techno', 'rave'] },
      { id: 'vocalChops', label: 'Chill Vocal Chops', tags: ['lofi', 'future', 'rap'] },
      { id: 'whisperPad', label: 'Whisper Air Pad', tags: ['ambient', 'soft'] },
      { id: 'darkOoh', label: 'Dark Ooh Choir', tags: ['dark', 'trap', 'phonk', 'cinematic'] },
      { id: 'vocoderDrone', label: 'Vocoder Drone', tags: ['cyber', 'synthwave'] },
      { id: 'gregorian', label: 'Gregorian Cathedral', tags: ['cinematic', 'cathedral'] },
      { id: 'formantChoir', label: 'Lush Formant Choir', tags: ['ambient', 'epic'] },
      { id: 'angelicAhh', label: 'Angelic Euphoric Pad', tags: ['edm', 'trance', 'ambient', 'bright'] },
      { id: 'vocoderChords', label: 'Robotic Vocoder Chords', tags: ['synthwave', 'electro', 'house'] }
    ]
  },
  perc: {
    label: 'Percussion',
    supports: { density: true, euclidean: true, customPatterns: true, polymeter: true, fade: true, breathe: true, solo: true, mute: true },
    notes: 'Supports live Euclidean rhythm {hits, steps, rot} plus density & sectionFX.densityScale. Reserve phonkCowbell for phonk/drift.',
    voices: [
      { id: 'shakerRim', label: 'Shaker & Rimshot', tags: ['lofi', 'house'] },
      { id: 'bongoSync', label: 'Syncopated Bongos', tags: ['house', 'dnb', 'lofi', 'funk'] },
      { id: 'woodblock', label: 'Woodblock / Clave', tags: ['techno', 'minimal', 'euclidean'] },
      { id: 'fingerSnap', label: 'Lo-Fi Finger Snap', tags: ['lofi', 'chill', 'rap'] },
      { id: 'tambourine', label: 'Bright Tambourine', tags: ['edm', 'house', 'upbeat'] },
      { id: 'tablaTap', label: 'Pitched Tabla Tap', tags: ['world', 'ambient', 'dnb'] },
      { id: 'tapeClick', label: 'Lo-Fi Tape Click', tags: ['ambient', 'lofi', 'minimal'] },
      { id: 'glitchClicks', label: 'Micro Glitch Clicks', tags: ['idm', 'cyber', 'ambient'] },
      { id: 'tribalConga', label: 'Tribal Conga', tags: ['tribal', 'house', 'world'] },
      { id: 'riserHits', label: 'Build Risers & Drop Impacts', tags: ['edm', 'cinematic'] },
      { id: 'taiko', label: 'Epic Taiko Drum', tags: ['cinematic', 'heavy'] },
      { id: 'orchestraHit', label: 'Retro Orchestra Hit', tags: ['90s', 'rave', 'rap'] },
      { id: 'scratchHit', label: 'Turntable Scratch', tags: ['hiphop', 'boomBap', 'rap'] },
      { id: 'laserZap', label: '8-Bit Laser / Dub Zap', tags: ['synthwave', 'dub', '8bit'] },
      { id: 'metalPipe', label: 'Industrial FM Pipe', tags: ['industrial', 'trap', 'techno'] },
      { id: 'phonkCowbell', label: 'Phonk 808 Cowbell', tags: ['phonk', 'drift'] },
      { id: 'dubSiren', label: 'Sound-System Dub Siren', tags: ['reggae', 'dub'] },
      { id: 'anvilSlam', label: 'Forge Anvil Slam', tags: ['metal', 'doom', 'industrial'] }
    ]
  },
  atmo: {
    label: 'Atmosphere',
    supports: { fade: true, breathe: true, solo: true, mute: true },
    notes: 'Strictly on-demand noise/texture bed (0 noise buffers when muted, vol 0, or paused).',
    voices: [
      { id: 'rain', label: 'Window Rain Wash', tags: ['lofi', 'cozy'] },
      { id: 'subRumble', label: 'Subterranean Rumble', tags: ['techno', 'dark'] },
      { id: 'cyberCity', label: 'Cyber City Hum', tags: ['cyber', 'neon'] },
      { id: 'underwaterSonar', label: 'Underwater Sonar', tags: ['deep', 'ambient'] },
      { id: 'arcticWind', label: 'Arctic Wind', tags: ['ambient', 'cold'] },
      { id: 'spaceshipHum', label: 'Orbital Cabin Hum', tags: ['space', 'ambient'] },
      { id: 'forestFloor', label: 'Night Forest Floor', tags: ['organic', 'ambient'] },
      { id: 'fireplace', label: 'Cozy Fireplace Crackle', tags: ['lofi', 'cozy', 'warm'] },
      { id: 'oceanSurf', label: 'Breathing Ocean Surf', tags: ['ambient', 'chill', 'dnb'] },
      { id: 'hellForge', label: 'Hellfire Foundry Drone', tags: ['metal', 'doom', 'dark'] }
    ]
  }
};

export const STEM_KEYS = Object.keys(VOICE_CATALOG);

export function getValidVoices(stem) {
  return VOICE_CATALOG[stem] ? VOICE_CATALOG[stem].voices.map(v => v.id) : [];
}

// True Bjorklund Euclidean rhythm generator: E(hits, steps, rotation)
export function getEuclideanPattern(hits, steps, rot) {
  const n = Math.max(2, Math.min(32, Math.round(Number(steps) || 16)));
  const k = Math.max(0, Math.min(n, Math.round(Number(hits) || 0)));
  const r = ((Math.round(Number(rot) || 0) % n) + n) % n;
  if (k === 0) return new Array(n).fill(false);
  if (k === n) return new Array(n).fill(true);

  let groups = [];
  for (let i = 0; i < k; i++) groups.push([true]);
  let remainders = [];
  for (let i = 0; i < n - k; i++) remainders.push([false]);

  while (remainders.length > 1) {
    const count = Math.min(groups.length, remainders.length);
    const nextGroups = [];
    for (let i = 0; i < count; i++) {
      nextGroups.push(groups[i].concat(remainders[i]));
    }
    const leftoverGroups = groups.slice(count);
    const leftoverRem = remainders.slice(count);
    groups = nextGroups;
    remainders = leftoverGroups.length ? leftoverGroups : leftoverRem;
    if (leftoverGroups.length && leftoverRem.length) {
      remainders = leftoverGroups.concat(leftoverRem);
    }
  }
  const flat = groups.concat(remainders).flat();
  if (r === 0) return flat;
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[(i + r) % n] = flat[i];
  return out;
}

export function validateRateMap(mapObj, fieldPrefix) {
  const rejected = [];
  if (mapObj === null) return { clean: null, rejected };
  if (!mapObj || typeof mapObj !== 'object' || Array.isArray(mapObj)) {
    rejected.push({ field: fieldPrefix, value: mapObj, reason: 'Must be an object mapping section names (GROOVE, BUILD, DROP, BREAKDOWN) to rates or null.' });
    return { clean: undefined, rejected };
  }
  const clean = {};
  for (const [sec, val] of Object.entries(mapObj)) {
    if (!VALID_SECTIONS.includes(sec)) {
      rejected.push({ field: `${fieldPrefix}.${sec}`, value: val, reason: `Unknown section "${sec}".`, validOptions: VALID_SECTIONS });
      continue;
    }
    if (val === null) continue;
    if (typeof val === 'number' && VALID_RATES.includes(val)) {
      clean[sec] = val;
    } else if (Array.isArray(val) && val.length > 0 && val.length <= 8 && val.every(r => typeof r === 'number' && VALID_RATES.includes(r))) {
      clean[sec] = val.slice();
    } else {
      rejected.push({ field: `${fieldPrefix}.${sec}`, value: val, reason: `Invalid rate; expected one of ${VALID_RATES.join('|')} or an array (1..8) of those rates.`, validOptions: VALID_RATES });
    }
  }
  return { clean: Object.keys(clean).length ? clean : null, rejected };
}

export function validateEuclidean(euc, fieldPrefix) {
  const rejected = [];
  if (euc === null) return { clean: null, rejected };
  if (!euc || typeof euc !== 'object' || Array.isArray(euc)) {
    rejected.push({ field: fieldPrefix, value: euc, reason: 'Must be { hits, steps, rot? } or null.' });
    return { clean: undefined, rejected };
  }
  const steps = Number(euc.steps);
  const hits = Number(euc.hits);
  const rot = euc.rot === undefined ? 0 : Number(euc.rot);
  if (!Number.isInteger(steps) || steps < 2 || steps > 32) {
    rejected.push({ field: `${fieldPrefix}.steps`, value: euc.steps, reason: 'steps must be an integer 2..32.' });
  }
  if (!Number.isInteger(hits) || hits < 0 || (Number.isInteger(steps) && hits > steps)) {
    rejected.push({ field: `${fieldPrefix}.hits`, value: euc.hits, reason: `hits must be an integer 0..${Number.isInteger(steps) ? steps : 32}.` });
  }
  if (!Number.isInteger(rot) || rot < -32 || rot > 32) {
    rejected.push({ field: `${fieldPrefix}.rot`, value: euc.rot, reason: 'rot must be an integer.' });
  }
  if (rejected.length) return { clean: undefined, rejected };
  return { clean: { hits, steps, rot: ((rot % steps) + steps) % steps }, rejected };
}

export function validateBreathe(br, fieldPrefix) {
  const rejected = [];
  if (br === null) return { clean: null, rejected };
  if (!br || typeof br !== 'object' || Array.isArray(br)) {
    rejected.push({ field: fieldPrefix, value: br, reason: 'Must be { depth: 0..0.85, bars: 1..16 } or null.' });
    return { clean: undefined, rejected };
  }
  const depth = Number(br.depth);
  const bars = Number(br.bars);
  if (!Number.isFinite(depth) || depth < 0 || depth > 0.9) {
    rejected.push({ field: `${fieldPrefix}.depth`, value: br.depth, reason: 'depth must be a number 0..0.9.' });
  }
  if (!Number.isFinite(bars) || bars < 0.5 || bars > 32) {
    rejected.push({ field: `${fieldPrefix}.bars`, value: br.bars, reason: 'bars must be a number 0.5..32.' });
  }
  if (rejected.length) return { clean: undefined, rejected };
  return { clean: depth <= 0.005 ? null : { depth: +depth.toFixed(2), bars: +bars.toFixed(2) }, rejected };
}

const KNOWN_TOP_KEYS = new Set([
  'id', 'vibeName', 'conductorNote', 'bpm', 'keyRoot', 'scale', 'progression',
  'swing', 'longEvolution', 'autoArrange', 'barQuantize', 'mutateSeed', 'soloStem',
  'sectionFX', 'fx', 'palette', 'visual', 'customPatterns',
  ...STEM_KEYS
]);

export function validateVibePatch(patch, opts) {
  const options = opts || {};
  const appliedFields = [];
  const rejected = [];
  const normalized = {};

  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return { ok: false, appliedFields: [], rejected: [{ field: 'vibe', value: patch, reason: 'Patch must be a JSON object.' }], normalized: {} };
  }

  const checkNum = (key, val, lo, hi) => {
    const n = Number(val);
    if (!Number.isFinite(n) || n < lo || n > hi) {
      rejected.push({ field: key, value: val, reason: `Must be a number between ${lo} and ${hi}.` });
      return null;
    }
    return n;
  };

  for (const key of Object.keys(patch)) {
    if (!KNOWN_TOP_KEYS.has(key)) {
      rejected.push({ field: key, value: patch[key], reason: `Unknown top-level field "${key}".` });
    }
  }

  if (patch.vibeName !== undefined) {
    if (typeof patch.vibeName === 'string' && patch.vibeName.trim()) {
      normalized.vibeName = patch.vibeName.trim().slice(0, 64);
      appliedFields.push('vibeName');
    } else {
      rejected.push({ field: 'vibeName', value: patch.vibeName, reason: 'Must be a non-empty string.' });
    }
  }
  if (patch.conductorNote !== undefined) {
    if (typeof patch.conductorNote === 'string') {
      normalized.conductorNote = patch.conductorNote.slice(0, 200);
      appliedFields.push('conductorNote');
    } else {
      rejected.push({ field: 'conductorNote', value: patch.conductorNote, reason: 'Must be a string.' });
    }
  }
  if (patch.bpm !== undefined) {
    const n = checkNum('bpm', patch.bpm, 40, 300);
    if (n !== null) { normalized.bpm = n; appliedFields.push('bpm'); }
  }
  if (patch.keyRoot !== undefined) {
    const n = checkNum('keyRoot', patch.keyRoot, 0, 11);
    if (n !== null) { normalized.keyRoot = Math.round(n); appliedFields.push('keyRoot'); }
  }
  if (patch.scale !== undefined) {
    if (typeof patch.scale === 'string' && SCALES[patch.scale]) {
      normalized.scale = patch.scale;
      appliedFields.push('scale');
    } else {
      rejected.push({ field: 'scale', value: patch.scale, reason: `Unknown scale "${patch.scale}".`, validOptions: Object.keys(SCALES) });
    }
  }
  if (patch.progression !== undefined) {
    if (typeof patch.progression === 'string' && NAMED_PROGRESSIONS[patch.progression]) {
      normalized.progression = patch.progression;
      appliedFields.push('progression');
    } else if (Array.isArray(patch.progression) && patch.progression.length >= 2 && patch.progression.length <= 8 && patch.progression.every(d => Number.isInteger(Number(d)))) {
      normalized.progression = patch.progression.map(d => Math.abs(Math.floor(Number(d))) % 7);
      appliedFields.push('progression');
    } else {
      rejected.push({ field: 'progression', value: patch.progression, reason: 'Invalid progression name or degree array (2..8 ints).', validOptions: Object.keys(NAMED_PROGRESSIONS) });
    }
  }
  if (patch.swing !== undefined) {
    const n = checkNum('swing', patch.swing, 0, 0.35);
    if (n !== null) { normalized.swing = n; appliedFields.push('swing'); }
  }
  if (patch.longEvolution !== undefined) {
    if (typeof patch.longEvolution === 'boolean') { normalized.longEvolution = patch.longEvolution; appliedFields.push('longEvolution'); }
    else rejected.push({ field: 'longEvolution', value: patch.longEvolution, reason: 'Must be boolean.' });
  }
  if (patch.autoArrange !== undefined) {
    if (typeof patch.autoArrange === 'boolean') { normalized.autoArrange = patch.autoArrange; appliedFields.push('autoArrange'); }
    else rejected.push({ field: 'autoArrange', value: patch.autoArrange, reason: 'Must be boolean.' });
  }
  if (patch.barQuantize !== undefined) {
    if (typeof patch.barQuantize === 'boolean') { normalized.barQuantize = patch.barQuantize; appliedFields.push('barQuantize'); }
    else rejected.push({ field: 'barQuantize', value: patch.barQuantize, reason: 'Must be boolean.' });
  }
  if (patch.mutateSeed !== undefined) {
    const n = checkNum('mutateSeed', patch.mutateSeed, 0, 99);
    if (n !== null) { normalized.mutateSeed = Math.floor(n); appliedFields.push('mutateSeed'); }
  }
  if (patch.sectionFX !== undefined) {
    if (!patch.sectionFX || typeof patch.sectionFX !== 'object' || Array.isArray(patch.sectionFX)) {
      rejected.push({ field: 'sectionFX', value: patch.sectionFX, reason: 'Must be an object { enabled?, filterSweep?, densityScale?, fxThrow? }.' });
    } else {
      const sfx = {};
      for (const [k, v] of Object.entries(patch.sectionFX)) {
        if (k === 'enabled') {
          if (typeof v === 'boolean') { sfx.enabled = v; appliedFields.push('sectionFX.enabled'); }
          else rejected.push({ field: 'sectionFX.enabled', value: v, reason: 'Must be boolean.' });
        } else if (k === 'filterSweep' || k === 'densityScale' || k === 'fxThrow') {
          const n = checkNum(`sectionFX.${k}`, v, 0, 1);
          if (n !== null) { sfx[k] = n; appliedFields.push(`sectionFX.${k}`); }
        } else {
          rejected.push({ field: `sectionFX.${k}`, value: v, reason: `Unknown sectionFX key "${k}".`, validOptions: ['enabled', 'filterSweep', 'densityScale', 'fxThrow'] });
        }
      }
      if (Object.keys(sfx).length) normalized.sectionFX = sfx;
    }
  }

  for (const stem of STEM_KEYS) {
    if (patch[stem] === undefined) continue;
    const raw = patch[stem];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      rejected.push({ field: stem, value: raw, reason: `Stem "${stem}" must be an object.` });
      continue;
    }
    const validVoices = getValidVoices(stem);
    const supports = VOICE_CATALOG[stem].supports;
    const out = {};
    for (const [k, v] of Object.entries(raw)) {
      if (k === 'voice') {
        if (typeof v === 'string' && validVoices.includes(v)) {
          out.voice = v;
          appliedFields.push(`${stem}.voice`);
        } else {
          rejected.push({ field: `${stem}.voice`, value: v, reason: `Unknown voice "${v}" for ${stem}.`, validOptions: validVoices });
        }
      } else if (k === 'vol') {
        const n = checkNum(`${stem}.vol`, v, 0, 1);
        if (n !== null) { out.vol = n; appliedFields.push(`${stem}.vol`); }
      } else if (k === 'mute') {
        if (typeof v === 'boolean') { out.mute = v; appliedFields.push(`${stem}.mute`); }
        else rejected.push({ field: `${stem}.mute`, value: v, reason: 'Must be boolean.' });
      } else if (k === 'density') {
        if (!supports.density) {
          rejected.push({ field: `${stem}.density`, value: v, reason: `Stem "${stem}" does not use density.` });
        } else {
          const n = checkNum(`${stem}.density`, v, 0, 1);
          if (n !== null) { out.density = n; appliedFields.push(`${stem}.density`); }
        }
      } else if (k === 'kickMap' || k === 'snareMap' || k === 'hatMap') {
        if (stem !== 'drums') {
          rejected.push({ field: `${stem}.${k}`, value: v, reason: `${k} is only supported on drums.` });
        } else {
          const rm = validateRateMap(v, `${stem}.${k}`);
          if (rm.rejected.length) rejected.push(...rm.rejected);
          else { out[k] = rm.clean; appliedFields.push(`${stem}.${k}`); }
        }
      } else if (k === 'rateMap') {
        if (stem !== 'arp') {
          rejected.push({ field: `${stem}.rateMap`, value: v, reason: 'rateMap is only supported on arp.' });
        } else {
          const rm = validateRateMap(v, `${stem}.rateMap`);
          if (rm.rejected.length) rejected.push(...rm.rejected);
          else { out.rateMap = rm.clean; appliedFields.push(`${stem}.rateMap`); }
        }
      } else if (k === 'euclidean') {
        if (!supports.euclidean) {
          rejected.push({ field: `${stem}.euclidean`, value: v, reason: `Euclidean rhythms are supported on perc and arp, not ${stem}.` });
        } else {
          const er = validateEuclidean(v, `${stem}.euclidean`);
          if (er.rejected.length) rejected.push(...er.rejected);
          else { out.euclidean = er.clean; appliedFields.push(`${stem}.euclidean`); }
        }
      } else if (k === 'breathe') {
        const br = validateBreathe(v, `${stem}.breathe`);
        if (br.rejected.length) rejected.push(...br.rejected);
        else { out.breathe = br.clean; appliedFields.push(`${stem}.breathe`); }
      } else {
        rejected.push({ field: `${stem}.${k}`, value: v, reason: `Unknown property "${k}" on stem "${stem}".` });
      }
    }
    if (Object.keys(out).length) normalized[stem] = out;
  }

  if (patch.fx !== undefined) {
    if (!patch.fx || typeof patch.fx !== 'object' || Array.isArray(patch.fx)) {
      rejected.push({ field: 'fx', value: patch.fx, reason: 'fx must be an object.' });
    } else {
      const fxOut = {};
      for (const [k, v] of Object.entries(patch.fx)) {
        if (!FX_RANGES[k]) {
          rejected.push({ field: `fx.${k}`, value: v, reason: `Unknown FX key "${k}".`, validOptions: FX_KEYS });
          continue;
        }
        const [lo, hi] = FX_RANGES[k];
        const n = checkNum(`fx.${k}`, v, lo, hi);
        if (n !== null) { fxOut[k] = n; appliedFields.push(`fx.${k}`); }
      }
      if (Object.keys(fxOut).length) normalized.fx = fxOut;
    }
  }

  if (patch.palette !== undefined) {
    if (options.paletteLocked) {
      rejected.push({ field: 'palette', value: patch.palette, reason: 'Palette is currently locked (state.paletteLocked === true).' });
    } else if (!patch.palette || typeof patch.palette !== 'object' || Array.isArray(patch.palette)) {
      rejected.push({ field: 'palette', value: patch.palette, reason: 'palette must be an object { primary?, secondary?, accent?, bg? }.' });
    } else {
      const palOut = {};
      const hexRe = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
      for (const [k, v] of Object.entries(patch.palette)) {
        if (!['primary', 'secondary', 'accent', 'bg'].includes(k)) {
          rejected.push({ field: `palette.${k}`, value: v, reason: `Unknown palette key "${k}".`, validOptions: ['primary', 'secondary', 'accent', 'bg'] });
        } else if (typeof v === 'string' && hexRe.test(v.trim())) {
          palOut[k] = v.trim();
          appliedFields.push(`palette.${k}`);
        } else {
          rejected.push({ field: `palette.${k}`, value: v, reason: 'Must be a valid hex color (#RGB or #RRGGBB).' });
        }
      }
      if (Object.keys(palOut).length) normalized.palette = palOut;
    }
  }

  if (patch.visual !== undefined) {
    if (!patch.visual || typeof patch.visual !== 'object' || Array.isArray(patch.visual)) {
      rejected.push({ field: 'visual', value: patch.visual, reason: 'visual must be an object.' });
    } else {
      const visOut = {};
      for (const [k, v] of Object.entries(patch.visual)) {
        if (k === 'mode') {
          if (VALID_VISUAL_MODES.includes(v)) { visOut.mode = v; appliedFields.push('visual.mode'); }
          else rejected.push({ field: 'visual.mode', value: v, reason: `Invalid visual mode "${v}".`, validOptions: VALID_VISUAL_MODES });
        } else if (k === 'scene') {
          if (VALID_VISUAL_SCENES.includes(v)) { visOut.scene = v; appliedFields.push('visual.scene'); }
          else rejected.push({ field: 'visual.scene', value: v, reason: `Invalid visual scene "${v}".`, validOptions: VALID_VISUAL_SCENES });
        } else if (k === 'world') {
          if (VALID_VISUAL_WORLDS.includes(v)) { visOut.world = v; appliedFields.push('visual.world'); }
          else rejected.push({ field: 'visual.world', value: v, reason: `Invalid visual world "${v}".`, validOptions: VALID_VISUAL_WORLDS });
        } else if (k === 'warp' || k === 'generator') {
          const n = checkNum(`visual.${k}`, v, 0, 5);
          if (n !== null) { visOut[k] = Math.round(n); appliedFields.push(`visual.${k}`); }
        } else if (k === 'speed' || k === 'reactivity') {
          const n = checkNum(`visual.${k}`, v, 0.2, 2.0);
          if (n !== null) { visOut[k] = n; appliedFields.push(`visual.${k}`); }
        } else if (k === 'maxBrightness') {
          const n = checkNum('visual.maxBrightness', v, 0.35, 1.0);
          if (n !== null) { visOut.maxBrightness = n; appliedFields.push('visual.maxBrightness'); }
        } else if (k === 'quality') {
          if (['auto', 'saver', 'ultra'].includes(v)) { visOut.quality = v; appliedFields.push('visual.quality'); }
          else rejected.push({ field: 'visual.quality', value: v, reason: 'Must be auto|saver|ultra.' });
        } else if (k === 'autoVj') {
          if (typeof v === 'boolean') { visOut.autoVj = v; appliedFields.push('visual.autoVj'); }
          else rejected.push({ field: 'visual.autoVj', value: v, reason: 'Must be boolean.' });
        } else if (k === 'customShader') {
          if (typeof v === 'string') { visOut.customShader = v; appliedFields.push('visual.customShader'); }
          else rejected.push({ field: 'visual.customShader', value: v, reason: 'customShader must be a GLSL string (or empty string to clear).' });
        } else {
          rejected.push({ field: `visual.${k}`, value: v, reason: `Unknown visual field "${k}".` });
        }
      }
      if (Object.keys(visOut).length) normalized.visual = visOut;
    }
  }

  if (patch.customPatterns !== undefined) {
    if (!patch.customPatterns || typeof patch.customPatterns !== 'object' || Array.isArray(patch.customPatterns)) {
      rejected.push({ field: 'customPatterns', value: patch.customPatterns, reason: 'customPatterns must be an object keyed by stem name.' });
    } else {
      const cpOut = {};
      for (const [stem, pat] of Object.entries(patch.customPatterns)) {
        if (!STEM_KEYS.includes(stem) || stem === 'atmo') {
          rejected.push({ field: `customPatterns.${stem}`, value: pat, reason: `Invalid customPatterns stem "${stem}".` });
          continue;
        }
        if (pat === null) { cpOut[stem] = null; appliedFields.push(`customPatterns.${stem}`); continue; }
        if (!pat || typeof pat !== 'object' || !Array.isArray(pat.notes)) {
          rejected.push({ field: `customPatterns.${stem}`, value: pat, reason: 'Pattern must have a notes array.' });
          continue;
        }
        const bars = pat.bars === 2 ? 2 : 1;
        const steps = pat.steps !== undefined ? clamp(Math.round(Number(pat.steps)), 4, 32, bars * 16) : (bars * 16);
        const notes = pat.notes.filter(n => n && typeof n === 'object' && Number.isFinite(Number(n.step))).map(n => ({
          step: Math.max(0, Math.min(31, Math.floor(Number(n.step)))),
          midi: clamp(Math.round(Number(n.midi ?? 60)), 12, 120, 60),
          dur: clamp(Number(n.dur ?? 1), 0.25, 16, 1),
          vel: clamp(Number(n.vel ?? 0.85), 0.05, 1.2, 0.85),
          prob: clamp(Number(n.prob ?? 1), 0.05, 1, 1),
          ratchet: [1, 2, 3, 4].includes(Number(n.ratchet)) ? Number(n.ratchet) : 1,
          ...(n.drumType ? { drumType: String(n.drumType) } : {})
        }));
        cpOut[stem] = {
          enabled: pat.enabled !== false,
          locked: Boolean(pat.locked),
          bars: steps > 16 ? 2 : bars,
          steps,
          notes
        };
        appliedFields.push(`customPatterns.${stem}`);
      }
      if (Object.keys(cpOut).length) normalized.customPatterns = cpOut;
    }
  }

  return { ok: rejected.length === 0, appliedFields, rejected, normalized };
}

export function createEmptyCustomPattern(bars, steps) {
  const b = bars === 2 ? 2 : 1;
  const st = steps !== undefined ? clamp(Math.round(steps), 4, 32, b * 16) : (b * 16);
  return { enabled: false, locked: false, bars: st > 16 ? 2 : b, steps: st, notes: [] };
}

export function ensureCustomPattern(stem) {
  if (!state.customPatterns || typeof state.customPatterns !== 'object') {
    state.customPatterns = {};
  }
  if (!state.customPatterns[stem]) {
    state.customPatterns[stem] = createEmptyCustomPattern(stem === 'lead' || stem === 'choir' ? 2 : 1);
  }
  const cp = state.customPatterns[stem];
  if (!cp.steps || !Number.isFinite(cp.steps)) {
    cp.steps = (cp.bars === 2 ? 32 : 16);
  }
  return cp;
}

// Capture the current generative pattern for any stem into editable DAW notes
export function captureGenerativePattern(stem, bars, section) {
  const bCount = bars === 2 ? 2 : 1;
  const notes = [];
  const sec = section || Arrangement.getCurrent().name;
  const chords = getActiveChords(state.keyRoot, state.scale, state.mutateSeed, state.progression, sec);
  const scale = getScaleNotes(state.keyRoot, state.scale, 4);

  if (stem === 'drums') {
    const dv = state.drums.voice;
    for (let bar = 0; bar < bCount; bar++) {
      for (let st = 0; st < 16; st++) {
        const gStep = bar * 16 + st;
        const addD = (midi, drumType, vel) => notes.push({ step: gStep, midi, dur: 1, vel: vel || 0.85, drumType });
        if (dv === 'festivalEDM') {
          if (st === 0 && bar === 0) addD(49, 'crash', 0.85);
          if (st % 4 === 0) addD(36, 'kick', 1.0);
          if (st === 4 || st === 12) { addD(39, 'clap', 0.92); addD(38, 'snare', 0.65); }
          if (st % 4 === 2) addD(46, 'ohat', 0.72);
          else if (st % 2 === 1) addD(42, 'hat', 0.50);
        } else if (dv === 'berlinRumble') {
          if (st % 4 === 0) addD(36, 'kick', 1.0);
          if (st === 4 || st === 12) addD(39, 'clap', 0.76);
          if (st % 4 === 2) addD(46, 'ohat', 0.68);
          else addD(42, 'hat', st % 2 === 1 ? 0.54 : 0.36);
        } else if (dv === 'melodicHouse') {
          if (st % 4 === 0) addD(36, 'kick', 0.95);
          if (st === 4 || st === 12) addD(39, 'clap', 0.80);
          if (st % 4 === 2) addD(46, 'ohat', 0.58);
          else if (st % 2 === 1) addD(42, 'hat', 0.44);
          if (st === 11) addD(45, 'tom', 0.65);
        } else if (dv === 'trapFuture') {
          if (st === 0 || st === 10 || (bar === 1 && st === 6)) addD(36, 'kick', 1.0);
          if (st === 8) { addD(38, 'snare', 0.92); addD(39, 'clap', 0.80); }
          if (st % 2 === 0 || st === 15) addD(st === 14 ? 46 : 42, st === 14 ? 'ohat' : 'hat', 0.55);
        } else if (dv === 'techno909') {
          if (st % 4 === 0) addD(36, 'kick', 1.0);
          if (st === 4 || st === 12) addD(38, 'snare', 0.82);
          if (st % 4 === 2) addD(46, 'ohat', 0.64);
          else if (st % 2 === 1) addD(42, 'hat', 0.45);
        } else if (dv === 'industrial') {
          if (st % 4 === 0) addD(36, 'kick', 1.0);
          if (st === 4 || st === 12) addD(38, 'snare', 0.90);
          if (st % 2 === 1) addD(st % 4 === 3 ? 46 : 42, st % 4 === 3 ? 'ohat' : 'hat', 0.58);
        } else if (dv === 'dnbBreak') {
          if (st === 0 || st === 10) addD(36, 'kick', 1.0);
          if (st === 4 || st === 12 || (bar === 1 && st === 15)) addD(38, 'snare', 0.88);
          if (st % 2 === 0 || st === 7) addD(st === 6 ? 46 : 42, st === 6 ? 'ohat' : 'hat', 0.56);
        } else if (dv === 'ukGarage') {
          if (st === 0 || st === 10) addD(36, 'kick', 0.95);
          if (st === 4 || st === 12) addD(38, 'snare', 0.82);
          if (st % 2 === 0 || st === 3 || st === 11) addD(st === 6 ? 46 : 42, st === 6 ? 'ohat' : 'hat', 0.52);
        } else if (dv === 'phonk') {
          if (st === 0 || st === 6 || st === 10) addD(36, 'kick', 1.0);
          if (st === 8) addD(38, 'snare', 0.88);
          if (st % 2 === 0 || st === 15) addD(42, 'hat', 0.55);
        } else if (dv === 'metalKit') {
          if (st === 0 && bar === 0) addD(49, 'crash', 0.82);
          if (st % 2 === 0) addD(36, 'kick', 0.95);
          if (st === 4 || st === 12) addD(38, 'snare', 0.88);
          if (st % 2 === 1) addD(st === 14 ? 46 : 42, st === 14 ? 'ohat' : 'hat', 0.48);
        } else if (dv === 'breakcore') {
          const h1 = Math.abs(Math.sin(bar * 127.1 + st * 311.7) * 43758.5453) % 1;
          const h2 = Math.abs(Math.sin(bar * 269.5 + st * 183.3) * 28001.8384) % 1;
          if (st === 0 || h1 < 0.20) addD(36, 'kick', 0.95);
          if (st === 4 || st === 12 || h2 < 0.16) addD(38, 'snare', 0.86);
          if (h1 > 0.35) addD(h2 > 0.8 ? 46 : 42, h2 > 0.8 ? 'ohat' : 'hat', 0.46);
        } else if (dv === 'boomBap') {
          if (st === 0 || st === 7 || st === 10) addD(36, 'kick', 1.0);
          if (st === 4 || st === 12) addD(38, 'snare', 0.90);
          if (st % 2 === 0) addD(42, 'hat', 0.48);
          else if (st === 15) addD(46, 'ohat', 0.52);
        } else if (dv === 'brushKit') {
          if (st === 0 || st === 8) addD(36, 'kick', 0.65);
          if (st === 4 || st === 12 || st === 14) addD(38, 'snare', st === 14 ? 0.45 : 0.55);
          if (st % 2 === 1) addD(42, 'hat', 0.32);
        } else if (dv === 'dembowKit') {
          if (st === 0 || st === 3 || st === 6 || st === 8 || st === 11 || st === 14) addD(36, 'kick', 0.95);
          if (st === 4 || st === 12) addD(38, 'snare', 0.72);
          if (st % 2 === 0) addD(42, 'hat', 0.40);
        } else if (dv === 'oneDrop') {
          if (st === 8 || (bar === 1 && st === 14)) addD(36, 'kick', st === 8 ? 0.96 : 0.62);
          if (st === 8) addD(37, 'snare', 0.72);
          if (st % 2 === 0) addD(st === 6 ? 46 : 42, st === 6 ? 'ohat' : 'hat', 0.40);
        } else if (dv === 'cumbiaKit') {
          if (st === 0 || st === 6 || st === 8 || st === 14) addD(36, 'kick', st % 8 === 0 ? 0.92 : 0.72);
          if (st === 4 || st === 12) addD(37, 'snare', 0.62);
          if (st % 4 === 2 || st % 4 === 3) addD(42, 'hat', 0.44);
        } else {
          if (st === 0 || st === 7 || st === 10) addD(36, 'kick', st === 0 ? 1.0 : 0.74);
          if (st === 4 || st === 12) addD(38, 'snare', 0.80);
          if (st % 2 === 0) addD(42, 'hat', 0.45);
        }
      }
    }
  } else if (stem === 'perc') {
    const pv = state.perc.voice;
    for (let bar = 0; bar < bCount; bar++) {
      for (let st = 0; st < 16; st++) {
        const gStep = bar * 16 + st;
        if (pv === 'phonkCowbell' && (st === 0 || st === 3 || st === 6 || st === 10 || st === 14)) {
          notes.push({ step: gStep, midi: 56, dur: 1, vel: 0.85, drumType: 'cowbell' });
        } else if ((pv === 'tribalConga' || pv === 'bongoSync' || pv === 'tablaTap') && (st === 0 || st === 3 || st === 7 || st === 10 || st === 14)) {
          notes.push({ step: gStep, midi: 45, dur: 1, vel: 0.80, drumType: 'perc' });
        } else if (pv === 'fingerSnap' && (st === 4 || st === 12)) {
          notes.push({ step: gStep, midi: 39, dur: 1, vel: 0.82, drumType: 'perc' });
        } else if (pv === 'tambourine' && (st % 2 === 1)) {
          notes.push({ step: gStep, midi: 54, dur: 1, vel: 0.72, drumType: 'perc' });
        } else if ((pv === 'woodblock' || pv === 'metalPipe' || pv === 'tapeClick') && (st === 0 || st === 6 || st === 10 || st === 14)) {
          notes.push({ step: gStep, midi: 76, dur: 1, vel: 0.78, drumType: 'perc' });
        } else if (pv === 'laserZap' && (st === 6 || st === 14)) {
          notes.push({ step: gStep, midi: 81, dur: 1, vel: 0.84, drumType: 'perc' });
        } else if (pv === 'taiko' && (st === 0 || st === 8 || st === 14)) {
          notes.push({ step: gStep, midi: 45, dur: 2, vel: 0.90, drumType: 'tom' });
        } else if (pv === 'anvilSlam' && (st === 0 || st === 8 || st === 14)) {
          notes.push({ step: gStep, midi: 57, dur: 1, vel: 0.92, drumType: 'perc' });
        } else if (pv === 'dubSiren' && (st === 0 || st === 14)) {
          notes.push({ step: gStep, midi: st === 0 ? 79 : 37, dur: 1, vel: 0.80, drumType: 'perc' });
        } else if (pv === 'orchestraHit' && st === 0) {
          notes.push({ step: gStep, midi: 55, dur: 2, vel: 0.92, drumType: 'perc' });
        } else if (pv === 'scratchHit' && (st === 0 || st === 8)) {
          notes.push({ step: gStep, midi: 74, dur: 1, vel: 0.82, drumType: 'perc' });
        } else if (st % 4 === 2 || st === 14) {
          notes.push({ step: gStep, midi: 56, dur: 1, vel: 0.72, drumType: 'perc' });
        }
      }
    }
  } else if (stem === 'bass') {
    const bv = state.bass.voice;
    for (let bar = 0; bar < bCount; bar++) {
      const root = chords[bar % chords.length][0] - 12;
      for (let st = 0; st < 16; st++) {
        const gStep = bar * 16 + st;
        if (bv === 'offbeatEDM') {
          if (st % 4 === 2 || st === 0) notes.push({ step: gStep, midi: root + ((st === 6 || st === 14) ? 12 : 0), dur: 2, vel: 0.88 });
        } else if (bv === 'rollingTrance') {
          if (st % 4 !== 0) notes.push({ step: gStep, midi: root + (st === 15 ? 12 : 0), dur: 1, vel: 0.85 });
        } else if (bv === 'acid303' || bv === 'synthwavePluck') {
          if (st % 2 === 0) notes.push({ step: gStep, midi: root + (st % 4 === 2 ? 12 : 0), dur: 2, vel: 0.88 });
        } else if (bv === 'slapBass' || bv === 'fmBass') {
          if (st === 0 || st === 3 || st === 6 || st === 10 || st === 12) notes.push({ step: gStep, midi: root + ((st === 6 || st === 12) ? 12 : 0), dur: 1, vel: 0.88 });
        } else if (bv === 'uprightBass') {
          if (st % 4 === 0) notes.push({ step: gStep, midi: root + (st === 4 ? 7 : (st === 8 ? 12 : (st === 12 ? 7 : 0))), dur: 3, vel: 0.85 });
        } else if (st === 0 || st === 10 || (bv === 'neuroGrowl' && st === 6)) {
          notes.push({ step: gStep, midi: root, dur: 4, vel: 0.90 });
        }
      }
    }
  } else if (stem === 'chords') {
    const cv = state.chords.voice;
    for (let bar = 0; bar < bCount; bar++) {
      const chord = chords[bar % chords.length];
      const trigSteps = cv === 'tranceGate' ? [0, 3, 6, 8, 11, 14]
        : (cv === 'dubStab' ? [0, 6, 12]
          : (cv === 'houseOrgan' ? [0, 3, 6, 11]
            : (cv === 'futureSwell' ? [0, 8] : [0])));
      const dur = cv === 'tranceGate' || cv === 'dubStab' ? 2 : (cv === 'futureSwell' ? 6 : 8);
      trigSteps.forEach(st => {
        chord.forEach(m => notes.push({ step: bar * 16 + st, midi: m, dur, vel: 0.80 }));
      });
    }
  } else if (stem === 'lead') {
    const motif = getLeadMotif(state.mutateSeed, state.lead.density !== undefined ? state.lead.density : 0.55, sec);
    for (let bar = 0; bar < bCount; bar++) {
      const chord = chords[bar % chords.length];
      for (let st = 0; st < 16; st++) {
        const cell = motif[(bar % 2) * 16 + st];
        if (cell) {
          notes.push({
            step: bar * 16 + st,
            midi: leadNoteForCell(cell, chord, scale),
            dur: Math.max(1, Math.round(cell.durSteps)),
            vel: cell.accent ? 0.92 : 0.78
          });
        }
      }
    }
  } else if (stem === 'arp') {
    let idx = 0;
    const stepInc = (state.arp.voice === 'trance16th' || state.arp.voice === 'acidSeq') ? 1 : 2;
    for (let bar = 0; bar < bCount; bar++) {
      const chord = chords[bar % chords.length];
      const seq = [chord[0] - 12].concat(chord, [chord[0] + 12, chord[0] + 24, chord[0] + 12], chord.slice().reverse());
      for (let st = 0; st < 16; st += stepInc) {
        const m = seq[idx % seq.length];
        notes.push({ step: bar * 16 + st, midi: m, dur: 1, vel: 0.80 });
        idx++;
      }
    }
  } else if (stem === 'bells') {
    for (let bar = 0; bar < bCount; bar++) {
      [0, 6, 12].forEach((st, i) => {
        notes.push({ step: bar * 16 + st, midi: scale[(bar * 3 + i * 2) % scale.length] + 12, dur: 4, vel: 0.78 });
      });
    }
  } else if (stem === 'choir') {
    const cv = state.choir.voice;
    for (let bar = 0; bar < bCount; bar++) {
      if (cv === 'edmVocalChops' || cv === 'vocalChops') {
        const steps = bar % 2 === 0 ? [0, 3, 6, 10, 14] : [0, 3, 6, 11, 14];
        steps.forEach((st, i) => {
          const m = scale[(i + bar * 2) % scale.length] + (bar % 2 === 1 && st >= 10 ? 12 : 0);
          notes.push({ step: bar * 16 + st, midi: m, dur: 2, vel: 0.85 });
        });
      } else if (cv === 'vocalStabs') {
        [6, 14].forEach(st => {
          notes.push({ step: bar * 16 + st, midi: scale[st === 6 ? 2 : 0] + (st === 14 ? 12 : 0), dur: 2, vel: 0.88 });
        });
      } else {
        chords[bar % chords.length].slice(0, 3).forEach(m => {
          notes.push({ step: bar * 16, midi: m, dur: 8, vel: 0.76 });
        });
      }
    }
  }

  return { enabled: true, locked: false, bars: bCount, steps: bCount * 16, notes };
}

export function captureFullSnapshot(stems, bars) {
  const targetStems = Array.isArray(stems) && stems.length
    ? stems
    : ['drums', 'bass', 'chords', 'lead', 'arp', 'bells', 'choir', 'perc'];
  const sec = Arrangement.getCurrent().name;
  const patterns = {};
  targetStems.forEach(stem => {
    const b = bars === 1 || bars === 2 ? bars : (stem === 'lead' || stem === 'choir' ? 2 : 1);
    const existing = state.customPatterns && state.customPatterns[stem];
    if (existing && existing.enabled && Array.isArray(existing.notes) && existing.notes.length) {
      patterns[stem] = JSON.parse(JSON.stringify(existing));
    } else {
      patterns[stem] = captureGenerativePattern(stem, b, sec);
    }
  });
  return {
    vibeName: state.vibeName || 'Untitled Vibe',
    seed: state.mutateSeed || 0,
    progression: state.progression || 'auto',
    section: sec,
    capturedAt: Date.now(),
    patterns
  };
}

// =========================================================================
// SAVED TRACKS LIBRARY (localStorage persistence + JSON pack export/import)
// =========================================================================
const SAVED_TRACKS_KEY = 'vibestudio_saved_tracks_v1';

export const SavedTracks = (() => {
  function readAll() {
    try {
      const raw = JSON.parse(localStorage.getItem(SAVED_TRACKS_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch (e) {
      return [];
    }
  }

  function writeAll(list) {
    try { localStorage.setItem(SAVED_TRACKS_KEY, JSON.stringify(list)); } catch (e) {}
  }

  function list() {
    return readAll();
  }

  function saveCurrent(customName) {
    const name = String(customName || state.vibeName || 'Untitled Track').trim().slice(0, 48) || 'Untitled Track';
    const snap = JSON.parse(JSON.stringify(state));
    snap.vibeName = name;
    const items = readAll();
    const entry = {
      id: 'trk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      name,
      bpm: Math.round(clamp(snap.bpm, 40, 300, 100)),
      key: (KEY_NAMES[snap.keyRoot || 0] || 'C') + ' ' + String(snap.scale || 'minor').replace('_', ' '),
      savedAt: Date.now(),
      state: snap
    };
    items.unshift(entry);
    writeAll(items.slice(0, 40));
    return entry;
  }

  function rename(id, newName) {
    const clean = String(newName || '').trim().slice(0, 48);
    if (!clean) return false;
    const items = readAll();
    const item = items.find(t => t.id === id);
    if (!item) return false;
    item.name = clean;
    if (item.state) item.state.vibeName = clean;
    writeAll(items);
    return true;
  }

  function remove(id) {
    const items = readAll().filter(t => t.id !== id);
    writeAll(items);
    return items;
  }

  function get(id) {
    return readAll().find(t => t.id === id) || null;
  }

  function exportPackJson() {
    return JSON.stringify({ app: 'VibeStudio', version: '2.14.0', tracks: readAll() }, null, 2);
  }

  function importPackJson(rawJson) {
    const parsed = JSON.parse(String(rawJson || ''));
    const incoming = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.tracks) ? parsed.tracks : []);
    if (!incoming.length) throw new Error('No tracks found in JSON file.');
    const cur = readAll();
    const existingIds = new Set(cur.map(t => t.id));
    let added = 0;
    incoming.forEach(item => {
      if (!item || !item.state || typeof item.state !== 'object') return;
      const id = (item.id && !existingIds.has(item.id))
        ? item.id
        : ('trk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6));
      existingIds.add(id);
      cur.unshift({
        id,
        name: String(item.name || item.state.vibeName || 'Imported Track').slice(0, 48),
        bpm: Math.round(clamp(item.state.bpm, 40, 300, 100)),
        key: item.key || ((KEY_NAMES[item.state.keyRoot || 0] || 'C') + ' ' + String(item.state.scale || 'minor').replace('_', ' ')),
        savedAt: item.savedAt || Date.now(),
        state: item.state
      });
      added++;
    });
    writeAll(cur.slice(0, 60));
    return added;
  }

  return { list, saveCurrent, rename, remove, get, exportPackJson, importPackJson };
})();

// #vibe= Hash Codec
export function encodeVibeHash(obj) {
  return '#vibe=' + btoa(unescape(encodeURIComponent(JSON.stringify(obj))));
}

export function decodeVibeHash(hash) {
  const h = String(hash || '');
  if (!h.startsWith('#vibe=')) return null;
  return JSON.parse(decodeURIComponent(escape(atob(h.slice(6)))));
}

// =========================================================================
// 2. ARRANGEMENT ENGINE
// =========================================================================
export const Arrangement = (() => {
  const seq = [
    { name: 'GROOVE', bars: 8 },
    { name: 'BUILD', bars: 4 },
    { name: 'DROP', bars: 8 },
    { name: 'BREAKDOWN', bars: 4 }
  ];
  let idx = 0, bar = 0;
  function getCurrent() {
    const s = seq[idx];
    return { name: s.name, bar, total: s.bars, progress: bar / Math.max(1, s.bars) };
  }
  function onBar(auto) {
    bar++;
    if (bar >= seq[idx].bars) { bar = 0; if (auto) idx = (idx + 1) % seq.length; }
    return getCurrent();
  }
  function forceSection(name) {
    const found = seq.findIndex(s => s.name === name);
    if (found !== -1) { idx = found; bar = 0; }
    return getCurrent();
  }
  return { getCurrent, onBar, forceSection };
})();
