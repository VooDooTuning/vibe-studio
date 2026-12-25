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
  { id: 'midnight_lofi', vibeName: 'Midnight Lo-Fi', conductorNote: 'Revamped late-night jazz lo-fi — dusty boom-bap, walking upright bass, warm Rhodes, sax lead, harp accents & gentle droplet rain', bpm: 78, keyRoot: 2, scale: 'dorian', progression: 'melodic_house', swing: 0.14, mutateSeed: 12,
    drums: { voice: 'boomBap', vol: 0.68, mute: false }, bass: { voice: 'uprightBass', vol: 0.72, mute: false }, chords: { voice: 'rhodes', vol: 0.80, mute: false },
    lead: { voice: 'saxLead', vol: 0.48, mute: false, density: 0.44 }, arp: { voice: 'harpGliss', vol: 0.26, mute: false, density: 0.42, rateMap: { GROOVE: 4, BUILD: 8, DROP: 8, BREAKDOWN: 4 } },
    bells: { voice: 'vibraphone', vol: 0.38, mute: false }, choir: { voice: 'whisperPad', vol: 0.22, mute: false },
    perc: { voice: 'shakerRim', vol: 0.34, mute: false, density: 0.45 }, atmo: { voice: 'rain', vol: 0.22, mute: false },
    fx: makeFx({ filter: 0.68, resonance: 0.16, reverb: 0.56, delay: 0.34, chorus: 0.24, sidechain: 0.14, overdrive: 0.08, autoPan: 0.22, vinyl: 0.14, rain: 0.24 }),
    palette: { primary: '#38bdf8', secondary: '#818cf8', accent: '#fbbf24', bg: '#05060b' }, visual: makeVis({ mode: 'scene', scene: 'lofi_room', world: 'neon_rain', warp: 0, generator: 0, speed: 0.72, reactivity: 0.95 }) },

  { id: 'warehouse_techno', vibeName: 'Warehouse Techno', conductorNote: 'Revamped peak-time Berlin techno — rumble kick with dynamic DROP rate map, rolling trance bass, trance-gate chords, acid lead & club vocal stabs', bpm: 134, keyRoot: 5, scale: 'phrygian', progression: 'berlin_hypnotic', swing: 0, mutateSeed: 3,
    drums: { voice: 'berlinRumble', vol: 0.92, mute: false, kickMap: { GROOVE: 4, BUILD: 8, DROP: [4, 4, 8, 4] } }, bass: { voice: 'rollingTrance', vol: 0.84, mute: false }, chords: { voice: 'tranceGate', vol: 0.54, mute: false },
    lead: { voice: 'acidLead', vol: 0.56, mute: false, density: 0.62 }, arp: { voice: 'cyberPulse', vol: 0.54, mute: false, density: 0.78, rateMap: { GROOVE: 8, BUILD: 16, DROP: 16, BREAKDOWN: 8 } },
    bells: { voice: 'tubularBell', vol: 0.22, mute: false }, choir: { voice: 'vocalStabs', vol: 0.46, mute: false },
    perc: { voice: 'glitchClicks', vol: 0.44, mute: false, density: 0.48 }, atmo: { voice: 'subRumble', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.86, resonance: 0.38, reverb: 0.48, delay: 0.40, sidechain: 0.74, overdrive: 0.38, phaser: 0.20, autoPan: 0.22 }),
    palette: { primary: '#22d3ee', secondary: '#a855f7', accent: '#f43f5e', bg: '#05060b' }, visual: makeVis({ mode: 'world', world: 'tunnel_pulse', warp: 0, generator: 3, speed: 1.15, reactivity: 1.25 }) },

  { id: 'dark_phonk', vibeName: 'Dark Phonk Drift', conductorNote: 'Final, Will-tweaked — orchestra-hit stabs where the cowbell lived, cyber pulse arp at full blast, muffled 2am car-stereo grit', bpm: 140, keyRoot: 0, scale: 'harmonic_minor', swing: 0.06, mutateSeed: 58,
    drums: { voice: 'phonk', vol: 0.90, mute: false }, bass: { voice: 'clippedPhonk808', vol: 0.85, mute: false }, chords: { voice: 'darkDrone', vol: 0.30, mute: false },
    lead: { voice: 'retroSquare', vol: 0.0, mute: true, density: 0.50 }, arp: { voice: 'cyberPulse', vol: 1.00, mute: false, density: 0.50 },
    bells: { voice: 'tubularBell', vol: 0.08, mute: false }, choir: { voice: 'darkOoh', vol: 0.25, mute: false },
    perc: { voice: 'orchestraHit', vol: 1.00, mute: false, density: 0.95 }, atmo: { voice: 'subRumble', vol: 0.28, mute: false },
    fx: makeFx({ filter: 0.62, resonance: 0.30, reverb: 0.38, delay: 0.30, sidechain: 0.40, overdrive: 0.60, bitcrush: 0.28, vinyl: 0.25 }),
    palette: { primary: '#34d399', secondary: '#6366f1', accent: '#38bdf8', bg: '#020814' }, visual: makeVis({ world: 'neon_rain', warp: 4, generator: 3, speed: 0.9, reactivity: 1.15 }) },

  { id: 'liquid_jungle', vibeName: 'Telemetry Lullaby', conductorNote: 'A lullaby for machines — brushed kit, pure sine sub, Rhodes & a theremin drifting over harp glissandi and forest air', bpm: 96, keyRoot: 9, scale: 'lydian', swing: 0.04,
    drums: { voice: 'brushKit', vol: 0.45, mute: false }, bass: { voice: 'pureSub', vol: 0.60, mute: false }, chords: { voice: 'rhodes', vol: 0.60, mute: false },
    lead: { voice: 'theremin', vol: 0.55, mute: false, density: 0.35 }, arp: { voice: 'harpGliss', vol: 0.75, mute: false, density: 0.90 },
    bells: { voice: 'musicBox', vol: 0.35, mute: false }, choir: { voice: 'gregorian', vol: 0.40, mute: false },
    perc: { voice: 'shakerRim', vol: 0.35, mute: false, density: 0.50 }, atmo: { voice: 'forestFloor', vol: 0.45, mute: false },
    fx: makeFx({ filter: 0.70, resonance: 0.25, reverb: 0.70, delay: 0.45, chorus: 0.30, phaser: 0.20, sidechain: 0.15, autoPan: 0.35, rain: 0.20 }),
    palette: { primary: '#7dd3fc', secondary: '#a78bfa', accent: '#f0abfc', bg: '#050510' }, visual: makeVis({ world: 'neon_rain', warp: 2, generator: 2, speed: 0.5, reactivity: 0.7 }) },

  { id: 'acid_dungeon', vibeName: 'Acid Dungeon 303', conductorNote: 'Squelchy 303 bassline, acid sequencer, house organ & 909 rave', bpm: 138, keyRoot: 0, scale: 'phrygian', swing: 0,
    drums: { voice: 'techno909', vol: 0.86, mute: false }, bass: { voice: 'acid303', vol: 0.90, mute: false }, chords: { voice: 'houseOrgan', vol: 0.54, mute: false },
    lead: { voice: 'acidLead', vol: 0.64, mute: false, density: 0.72 }, arp: { voice: 'acidSeq', vol: 0.66, mute: false, density: 0.84 },
    bells: { voice: 'cyberChime', vol: 0.28, mute: false }, choir: { voice: 'vocalChops', vol: 0.32, mute: true },
    perc: { voice: 'riserHits', vol: 0.50, mute: false, density: 0.45 }, atmo: { voice: 'subRumble', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.90, resonance: 0.52, reverb: 0.38, delay: 0.42, overdrive: 0.44, phaser: 0.32, sidechain: 0.55 }),
    palette: { primary: '#a3e635', secondary: '#e879f9', accent: '#22d3ee', bg: '#030b06' }, visual: makeVis({ world: 'fractal_core', warp: 1, generator: 5, speed: 1.20, reactivity: 1.25 }) },

  { id: 'cybernetic_ambient', vibeName: 'Cybernetic Ambient', conductorNote: 'Reinvented — a machine room at 3am: faint lofi pulse, string section & theremin over a spaceship hum', bpm: 68, keyRoot: 0, scale: 'minor', swing: 0.02,
    drums: { voice: 'lofi', vol: 0.25, mute: false }, bass: { voice: 'pureSub', vol: 0.55, mute: false }, chords: { voice: 'stringSection', vol: 0.55, mute: false },
    lead: { voice: 'theremin', vol: 0.50, mute: false, density: 0.30 }, arp: { voice: 'glassArp', vol: 0.55, mute: false, density: 0.60 },
    bells: { voice: 'vibraphone', vol: 0.40, mute: false }, choir: { voice: 'vocoderDrone', vol: 0.55, mute: false },
    perc: { voice: 'glitchClicks', vol: 0.25, mute: false, density: 0.30 }, atmo: { voice: 'spaceshipHum', vol: 0.50, mute: false },
    fx: makeFx({ filter: 0.65, resonance: 0.20, reverb: 0.85, delay: 0.55, chorus: 0.35, phaser: 0.15, sidechain: 0.05, autoPan: 0.45, bitcrush: 0.08 }),
    palette: { primary: '#22d3ee', secondary: '#2dd4bf', accent: '#f59e0b', bg: '#030608' }, visual: makeVis({ world: 'fractal_core', warp: 2, generator: 1, speed: 0.35, reactivity: 0.6 }) },

  { id: 'ukg_2step', vibeName: 'UK Garage 2-Step', conductorNote: 'Revamped shuffled London 2-step — slap bass bounce, house organ stabs, formant vocal singer, EDM vocal chops & midnight highway cockpit', bpm: 132, keyRoot: 7, scale: 'dorian', progression: 'euphoric_uplift', swing: 0.18, mutateSeed: 19,
    drums: { voice: 'ukGarage', vol: 0.88, mute: false }, bass: { voice: 'slapBass', vol: 0.82, mute: false }, chords: { voice: 'houseOrgan', vol: 0.72, mute: false },
    lead: { voice: 'vocalLead', vol: 0.52, mute: false, density: 0.56 }, arp: { voice: 'glassArp', vol: 0.38, mute: false, density: 0.55, rateMap: { GROOVE: 8, BUILD: 16, DROP: 16, BREAKDOWN: 4 } },
    bells: { voice: 'vibraphone', vol: 0.36, mute: false }, choir: { voice: 'edmVocalChops', vol: 0.60, mute: false },
    perc: { voice: 'tribalConga', vol: 0.48, mute: false, density: 0.58 }, atmo: { voice: 'cyberCity', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.86, resonance: 0.22, reverb: 0.44, delay: 0.36, chorus: 0.28, sidechain: 0.48, autoPan: 0.26 }),
    palette: { primary: '#38bdf8', secondary: '#f472b6', accent: '#a7f3d0', bg: '#050812' }, visual: makeVis({ mode: 'scene', scene: 'midnight_drive', world: 'neon_rain', warp: 2, generator: 3, speed: 0.95, reactivity: 1.1 }) },

  { id: 'polyphia_tribute', vibeName: 'Playing Muse', conductorNote: 'Polyphia tribute — E harmonic minor trap-metal: synth-guitar shred, acid riff sequencer & dotted delay, gold on black', bpm: 148, keyRoot: 4, scale: 'harmonic_minor', swing: 0.03, mutateSeed: 11,
    drums: { voice: 'trapFuture', vol: 0.85, mute: false }, bass: { voice: 'synthwavePluck', vol: 0.80, mute: false }, chords: { voice: 'darkDrone', vol: 0.30, mute: false },
    lead: { voice: 'synthGuitar', vol: 0.65, mute: false, density: 0.80 }, arp: { voice: 'acidSeq', vol: 0.50, mute: false, density: 0.85 },
    bells: { voice: 'musicBox', vol: 0.35, mute: false }, choir: { voice: 'whisperPad', vol: 0.0, mute: true },
    perc: { voice: 'glitchClicks', vol: 0.40, mute: false, density: 0.50 }, atmo: { voice: 'cyberCity', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.90, resonance: 0.18, reverb: 0.35, delay: 0.42, chorus: 0.35, phaser: 0.10, sidechain: 0.35, overdrive: 0.30, autoPan: 0.30, bitcrush: 0.05 }),
    palette: { primary: '#e8e3d8', secondary: '#8a8d93', accent: '#d4af37', bg: '#0a0a0c' }, visual: makeVis({ world: 'fractal_core', warp: 1, generator: 5, speed: 1.2, reactivity: 1.3 }) },

  { id: 'festival_anthem', vibeName: 'For Tim', conductorNote: 'Avicii tribute — E major festival progressive house: grand piano chords, supersaw lead, spoofed formant singer, full sidechain pump', bpm: 126, keyRoot: 4, scale: 'major', swing: 0.0, mutateSeed: 4,
    drums: { voice: 'festivalEDM', vol: 0.85, mute: false }, bass: { voice: 'offbeatEDM', vol: 0.8, mute: false }, chords: { voice: 'grandPiano', vol: 0.75, mute: false },
    lead: { voice: 'supersawLead', vol: 0.7, mute: false, density: 0.65 }, arp: { voice: 'trance16th', vol: 0.4, mute: false, density: 0.6 },
    bells: { voice: 'vibraphone', vol: 0.3, mute: false }, choir: { voice: 'formantChoir', vol: 0.45, mute: false },
    perc: { voice: 'riserHits', vol: 0.5, mute: false, density: 0.5 }, atmo: { voice: 'cyberCity', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.95, resonance: 0.12, reverb: 0.4, delay: 0.3, chorus: 0.2, phaser: 0.05, sidechain: 0.55, overdrive: 0.08, autoPan: 0.15 }),
    palette: { primary: '#7dd3fc', secondary: '#f0abfc', accent: '#fde68a', bg: '#070b16' }, visual: makeVis({ world: 'cyber_grid', warp: 1, generator: 0, speed: 1.1, reactivity: 1.3 }) },

  { id: 'sub_cathedral', vibeName: 'Sub Cathedral', conductorNote: 'C minor dub mass at 72 BPM — pure sine sub you feel in your chest, dub stabs, gregorian choir, theremin drifting over a spaceship hum', bpm: 72, keyRoot: 0, scale: 'minor', swing: 0.04, mutateSeed: 2,
    drums: { voice: 'lofi', vol: 0.6, mute: false }, bass: { voice: 'pureSub', vol: 0.95, mute: false }, chords: { voice: 'dubStab', vol: 0.55, mute: false },
    lead: { voice: 'theremin', vol: 0.4, mute: false, density: 0.4 }, arp: { voice: 'glassArp', vol: 0.3, mute: false, density: 0.4 },
    bells: { voice: 'tubularBell', vol: 0.35, mute: false }, choir: { voice: 'gregorian', vol: 0.55, mute: false },
    perc: { voice: 'taiko', vol: 0.5, mute: false, density: 0.4 }, atmo: { voice: 'spaceshipHum', vol: 0.35, mute: false },
    fx: makeFx({ filter: 0.7, resonance: 0.25, reverb: 0.7, delay: 0.5, chorus: 0.15, phaser: 0.1, sidechain: 0.2, overdrive: 0.05, autoPan: 0.2 }),
    palette: { primary: '#818cf8', secondary: '#312e81', accent: '#c7d2fe', bg: '#030308' }, visual: makeVis({ world: 'astral_void', warp: 2, generator: 4, speed: 0.5, reactivity: 1.0 }) }
];

export const PROMPT_POOLS = {
  settings: [
    'abandoned Tokyo arcade at 3 AM', 'deep-sea hydrothermal vent', 'neon rain highway in 2089',
    'brutalist concrete Berlin bunker', 'orbiting glass space station', 'misty Kyoto bamboo shrine',
    'submerged obsidian cathedral', 'sun-bleached desert radio tower', 'frozen Arctic research outpost',
    'underground London subway tunnel', 'bioluminescent cavern', 'retro VHS basement studio',
    'holographic night market', 'zero-gravity botanical dome', 'stormy Pacific cargo ship',
    'gothic candlelit observatory', 'neon-drenched Osaka rooftop', 'midnight mountain drift pass'
  ],
  subgenres: [
    'dark phonk drift', 'liquid jungle DnB', 'Berlin dub techno', 'astral dungeon synth',
    'hypnotic acid 303 rave', 'UK garage 2-step', 'industrial EBM', 'outrun 1984 synthwave',
    'midnight dusty lo-fi', 'deep space ambient', 'neurofunk bass music', 'glitch hop',
    'hyper-trance', 'cyberpunk electro', 'minimal microhouse', 'vaporwave dreamscape'
  ],
  hooks: [
    'squelching resonant 303 acid slides', 'clipped 808 sub with pitched cowbell',
    'Karplus-Strong plucked koto melodies', 'wide detuned supersaw swells',
    'swept 4-stage dub phaser stabs', 'rhythmic formant vocal chops',
    'delicate detuned music box arps', 'distorted FM metallic clangs',
    'warm tape-drifting Rhodes chords', 'fast 16th-note trance arpeggios',
    'overdriven cyberpunk synth-guitar riffs', 'FM neuro growl basslines',
    'dark cathedral tubular bells', 'classic percussive M1 house organ',
    'micro-glitch laser zaps and clicks', 'talkbox vocoder harmonic drones'
  ],
  visuals: [
    'kaleidoscope neon tunnel', 'bioluminescent liquid plasma', 'CRT scanline retro grid',
    'hypnotic fractal interference', 'aurora ribbons in deep space', 'polar warp starfield',
    'hyperbolic folded geometry', 'cybernetic wireframe horizon', 'pulsing obsidian rings',
    'chromatic orbital spiral', 'glowing acid rain trails', 'liquid chrome ripples'
  ]
};

export function generateCombinatorialPrompt() {
  const bpm = Math.floor(72 + Math.random() * 102);
  return `${pick(PROMPT_POOLS.subgenres)} set in a ${pick(PROMPT_POOLS.settings)} at ${bpm} BPM, featuring ${pick(PROMPT_POOLS.hooks)}, with ${pick(PROMPT_POOLS.visuals)} visuals`;
}

export function generateChaosVibe() {
  const archetypes = [
    { name: 'Festival EDM', bpm: [126, 132], scales: ['major', 'minor', 'dorian'], drums: ['festivalEDM', 'melodicHouse'], bass: ['offbeatEDM', 'rollingTrance'], chords: ['grandPiano', 'trancePiano', 'tranceGate', 'supersaw'], lead: ['supersawLead', 'vocalLead', 'talkboxLead', 'synthGuitar'], arp: ['trance16th', 'synthwaveArp'], choir: ['formantChoir', 'edmVocalChops', 'vocalStabs'], perc: ['riserHits', 'shakerRim'], sc: 0.72, clean: true },
    { name: 'Berlin Techno', bpm: [134, 146], scales: ['phrygian', 'minor', 'melodic_minor'], drums: ['berlinRumble', 'techno909', 'industrial'], bass: ['rollingTrance', 'acid303', 'reese'], chords: ['darkDrone', 'dubStab', 'tranceGate'], lead: ['acidLead', 'talkboxLead', 'synthGuitar'], arp: ['cyberPulse', 'acidSeq'], choir: ['vocalStabs', 'vocoderDrone'], perc: ['glitchClicks', 'riserHits'], sc: 0.72, clean: true },
    { name: 'Melodic House', bpm: [120, 128], scales: ['melodic_minor', 'dorian', 'lydian'], drums: ['melodicHouse', 'festivalEDM'], bass: ['rollingTrance', 'offbeatEDM', 'slapBass'], chords: ['supersaw', 'grandPiano', 'rhodes', 'houseOrgan'], lead: ['saxLead', 'karplusPluck', 'vocalLead', 'flute'], arp: ['synthwaveArp', 'glassArp', 'harpGliss'], choir: ['edmVocalChops', 'formantChoir', 'vocalChops'], perc: ['shakerRim', 'tribalConga'], sc: 0.60, clean: true },
    { name: 'Tech Metal', bpm: [152, 220], scales: ['harmonic_minor', 'phrygian'], drums: ['metalKit', 'industrial'], bass: ['djentBass', 'reese'], chords: ['darkDrone', 'stringSection', 'nylonPluck'], lead: ['synthGuitar', 'nylonLead', 'retroSquare'], arp: ['acidSeq', 'cyberPulse'], choir: ['gregorian', 'darkOoh'], perc: ['taiko', 'orchestraHit', 'glitchClicks'], sc: 0.35, clean: true },
    { name: 'Dubstep Wobble', bpm: [140, 150], scales: ['phrygian', 'minor'], drums: ['trapFuture', 'dnbBreak'], bass: ['wobbleBass', 'neuroGrowl', 'pureSub'], chords: ['darkDrone', 'supersaw'], lead: ['talkboxLead', 'acidLead', 'vocalLead'], arp: ['cyberPulse', 'trance16th'], choir: ['vocalStabs', 'edmVocalChops'], perc: ['riserHits', 'orchestraHit', 'glitchClicks'], sc: 0.68, clean: true },
    { name: 'Midnight Phonk', bpm: [130, 148], scales: ['harmonic_minor', 'phrygian'], drums: ['phonk', 'boomBap', 'trapFuture'], bass: ['clippedPhonk808', 'slide808', 'sub808'], chords: ['darkDrone', 'grandPiano', 'tapeBrass'], lead: ['retroSquare', 'grandPiano', 'synthGuitar'], arp: ['acidSeq', 'cyberPulse'], choir: ['darkOoh', 'vocalStabs'], perc: ['orchestraHit', 'phonkCowbell', 'scratchHit'], sc: 0.45, clean: true },
    { name: 'Breakcore Jungle', bpm: [168, 195], scales: ['dorian', 'minor', 'phrygian'], drums: ['breakcore', 'dnbBreak'], bass: ['neuroGrowl', 'reese', 'pureSub'], chords: ['rhodes', 'stringSection', 'tapeBrass'], lead: ['karplusPluck', 'theremin', 'vocalLead'], arp: ['trance16th', 'acidSeq', 'harpGliss'], choir: ['edmVocalChops', 'formantChoir'], perc: ['glitchClicks', 'shakerRim'], sc: 0.35, clean: true },
    { name: 'UKG / Latin Bounce', bpm: [96, 134], scales: ['mixolydian', 'dorian', 'minor'], drums: ['ukGarage', 'dembowKit'], bass: ['slapBass', 'sub808', 'slide808'], chords: ['houseOrgan', 'strumGuitar', 'nylonPluck', 'rhodes'], lead: ['saxLead', 'nylonLead', 'karplusPluck'], arp: ['glassArp', 'harpGliss'], choir: ['vocalChops', 'edmVocalChops'], perc: ['tribalConga', 'shakerRim', 'scratchHit'], sc: 0.40, clean: true },
    { name: 'Dusty Lo-Fi / Jazz', bpm: [68, 92], scales: ['lydian', 'dorian', 'pentatonic'], drums: ['brushKit', 'boomBap', 'lofi'], bass: ['uprightBass', 'pureSub', 'sub808'], chords: ['rhodes', 'grandPiano', 'strumGuitar'], lead: ['flute', 'saxLead', 'theremin', 'grandPiano'], arp: ['harpGliss', 'glassArp'], choir: ['gregorian', 'whisperPad'], perc: ['shakerRim', 'taiko', 'scratchHit'], sc: 0.14, clean: false }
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
    bells: { voice: pick(['kalimba', 'cyberChime', 'tubularBell', 'glassMarimba', 'musicBox', 'vibraphone']), vol: 0.40, mute: Math.random() < 0.4 },
    choir: { voice: pick(arch.choir), vol: 0.56, mute: Math.random() < 0.25 },
    perc: { voice: pick(arch.perc), vol: 0.52, mute: false, density: +(0.4 + Math.random() * 0.35).toFixed(2) },
    atmo: { voice: pick(['rain', 'subRumble', 'cyberCity', 'underwaterSonar', 'arcticWind', 'spaceshipHum', 'forestFloor']), vol: arch.clean ? 0.0 : 0.20, mute: arch.clean },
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

export function createEmptyCustomPattern(bars) {
  return { enabled: false, locked: false, bars: bars === 2 ? 2 : 1, notes: [] };
}

export function ensureCustomPattern(stem) {
  if (!state.customPatterns || typeof state.customPatterns !== 'object') {
    state.customPatterns = {};
  }
  if (!state.customPatterns[stem]) {
    state.customPatterns[stem] = createEmptyCustomPattern(stem === 'lead' || stem === 'choir' ? 2 : 1);
  }
  return state.customPatterns[stem];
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
        } else if (pv === 'tribalConga' && (st === 0 || st === 3 || st === 7 || st === 10 || st === 14)) {
          notes.push({ step: gStep, midi: 45, dur: 1, vel: 0.80, drumType: 'tom' });
        } else if (pv === 'taiko' && (st === 0 || st === 8 || st === 14)) {
          notes.push({ step: gStep, midi: 45, dur: 2, vel: 0.90, drumType: 'tom' });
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
        } else if (bv === 'slapBass') {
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

  return { enabled: true, locked: false, bars: bCount, notes };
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
    return JSON.stringify({ app: 'VibeStudio', version: '2.10.0', tracks: readAll() }, null, 2);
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
