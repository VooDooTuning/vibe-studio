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

const CHORD_PROGRESSIONS = [
  [0, 5, 3, 4], // Classic Minor / Anthemic (i-VI-IV-V)
  [0, 3, 5, 2], // Melodic House (i-iv-VI-III)
  [0, 4, 5, 3], // Emotional EDM (i-v-VI-iv)
  [0, 0, 1, 0], // Hypnotic Berlin Techno (i-i-bII-i)
  [5, 3, 0, 4], // Festival EDM Drop (VI-IV-i-V)
  [3, 4, 5, 0], // Future Bass Lift (IV-V-VI-i)
  [0, 6, 5, 4], // Andalusian / Dark Trance (i-VII-VI-V)
  [0, 2, 3, 5], // Progressive Afterlife (i-III-iv-VI)
  [0, 5, 2, 6], // Euphoric Uplifting (i-VI-III-VII)
  [0, 1, 0, 6], // Dark Acid / Industrial (i-bII-i-VII)
  [3, 0, 4, 5], // Deep Liquid (iv-i-v-VI)
  [0, 2, 5, 4]  // Synthwave Drive (i-III-VI-V)
];

export function getChords(root, scaleName, seed) {
  const notes = getScaleNotes(root, scaleName, 3);
  const s = Math.abs(Math.floor(seed || 0));
  const degs = CHORD_PROGRESSIONS[s % CHORD_PROGRESSIONS.length];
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

// Deterministic 32-step (2-bar) call-and-response melody motif generator
export function getLeadMotif(seed, density) {
  let a = ((Math.abs(Math.floor(seed || 0)) + 1) * 2654435761) >>> 0;
  const rand = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const d = clamp(density, 0.2, 0.95, 0.55);
  const motifs = [
    [0, 3, 6, 10, 12, 14],     // Syncopated EDM hook
    [0, 2, 4, 6, 10, 14],      // Driving house/techno riff
    [0, 3, 4, 8, 11, 14],      // Future bass bounce
    [0, 2, 6, 8, 10, 12],      // Anthemic trance lead
    [0, 4, 6, 9, 12, 14]       // Liquid/melodic phrase
  ];
  const baseSteps = motifs[Math.floor(rand() * motifs.length)];
  const phrase1 = new Array(16).fill(null);
  let curDeg = Math.floor(rand() * 3); // Start on tonic/3rd/5th area
  const leaps = [-2, -1, 0, 1, 2, 3, -1, 1, 2];

  for (let i = 0; i < baseSteps.length; i++) {
    const st = baseSteps[i];
    if (i > 0 && rand() > (0.35 + d * 0.65)) continue;
    if (i > 0) curDeg = Math.max(0, Math.min(6, curDeg + leaps[Math.floor(rand() * leaps.length)]));
    const oct = (i === baseSteps.length - 1 && rand() < 0.3) ? 12 : 0;
    const nextSt = baseSteps[i + 1] !== undefined ? baseSteps[i + 1] : 16;
    const durSteps = Math.max(1.2, Math.min(3.5, (nextSt - st) * 0.85));
    phrase1[st] = { deg: curDeg, oct, durSteps, accent: i === 0 || st === 8 };
  }

  // Bar 2: Response mirrors opening call, then varies resolution
  const out = new Array(32).fill(null);
  for (let i = 0; i < 16; i++) out[i] = phrase1[i];
  for (let i = 0; i < 16; i++) {
    const src = phrase1[i];
    if (!src) continue;
    if (i < 8) {
      out[16 + i] = Object.assign({}, src);
    } else {
      const shift = i >= 12 ? (rand() < 0.5 ? -1 : 1) : (rand() < 0.4 ? 2 : 0);
      out[16 + i] = {
        deg: Math.max(0, Math.min(6, src.deg + shift)),
        oct: (i >= 12 && rand() < 0.35) ? 12 : src.oct,
        durSteps: src.durSteps,
        accent: src.accent
      };
    }
  }
  return out;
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
    mode: 'procedural', world: 'neon_rain', warp: 0, generator: 0,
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
  { id: 'midnight_lofi', vibeName: 'Midnight Lo-Fi', conductorNote: 'Warm Rhodes, dusty lofi kit, kalimba & gentle rain', bpm: 76, keyRoot: 2, scale: 'dorian', swing: 0.14,
    drums: { voice: 'lofi', vol: 0.72, mute: false }, bass: { voice: 'sub808', vol: 0.70, mute: false }, chords: { voice: 'rhodes', vol: 0.78, mute: false },
    lead: { voice: 'flute', vol: 0.35, mute: false, density: 0.38 }, arp: { voice: 'glassArp', vol: 0.28, mute: true, density: 0.40 },
    bells: { voice: 'kalimba', vol: 0.44, mute: false }, choir: { voice: 'whisperPad', vol: 0.20, mute: true },
    perc: { voice: 'shakerRim', vol: 0.38, mute: false, density: 0.45 }, atmo: { voice: 'rain', vol: 0.24, mute: false },
    fx: makeFx({ filter: 0.64, reverb: 0.52, delay: 0.30, chorus: 0.28, sidechain: 0.15, overdrive: 0.10, vinyl: 0.16, rain: 0.18 }),
    palette: { primary: '#38bdf8', secondary: '#818cf8', accent: '#f472b6', bg: '#05060b' }, visual: makeVis({ world: 'neon_rain', warp: 0, generator: 0, speed: 0.65, reactivity: 0.85 }) },

  { id: 'warehouse_techno', vibeName: 'Warehouse Techno', conductorNote: 'Punchy 909 kick, Reese sub, cyber pulse arp & sidechain', bpm: 132, keyRoot: 5, scale: 'phrygian', swing: 0,
    drums: { voice: 'techno909', vol: 0.88, mute: false }, bass: { voice: 'reese', vol: 0.82, mute: false }, chords: { voice: 'darkDrone', vol: 0.48, mute: false },
    lead: { voice: 'acidLead', vol: 0.54, mute: false, density: 0.62 }, arp: { voice: 'cyberPulse', vol: 0.56, mute: false, density: 0.75 },
    bells: { voice: 'cyberChime', vol: 0.24, mute: false }, choir: { voice: 'darkOoh', vol: 0.22, mute: true },
    perc: { voice: 'riserHits', vol: 0.48, mute: false, density: 0.40 }, atmo: { voice: 'subRumble', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.84, resonance: 0.35, reverb: 0.42, delay: 0.38, sidechain: 0.65, overdrive: 0.34, phaser: 0.15 }),
    palette: { primary: '#22d3ee', secondary: '#a855f7', accent: '#f43f5e', bg: '#05060b' }, visual: makeVis({ world: 'tunnel_pulse', warp: 0, generator: 3, speed: 1.15, reactivity: 1.2 }) },

  { id: 'dark_phonk', vibeName: 'Dark Phonk Drift', conductorNote: 'Clipped 808 sub, phonk cowbell, tubular bell & warm drive', bpm: 140, keyRoot: 0, scale: 'harmonic_minor', swing: 0.05,
    drums: { voice: 'phonk', vol: 0.86, mute: false }, bass: { voice: 'clippedPhonk808', vol: 0.88, mute: false }, chords: { voice: 'darkDrone', vol: 0.38, mute: false },
    lead: { voice: 'retroSquare', vol: 0.58, mute: false, density: 0.55 }, arp: { voice: 'acidSeq', vol: 0.32, mute: true, density: 0.50 },
    bells: { voice: 'tubularBell', vol: 0.42, mute: false }, choir: { voice: 'darkOoh', vol: 0.34, mute: false },
    perc: { voice: 'phonkCowbell', vol: 0.55, mute: false, density: 0.62 }, atmo: { voice: 'subRumble', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.76, reverb: 0.36, delay: 0.24, bitcrush: 0.20, overdrive: 0.55, sidechain: 0.45 }),
    palette: { primary: '#ef4444', secondary: '#9333ea', accent: '#f97316', bg: '#0d0305' }, visual: makeVis({ world: 'liquid_plasma', warp: 2, generator: 1, speed: 1.05, reactivity: 1.25 }) },

  { id: 'submerged_dub', vibeName: 'Submerged Dub Chamber', conductorNote: 'Resonant dub stabs, 4-stage phaser, deep sub & stereo delay', bpm: 122, keyRoot: 9, scale: 'minor', swing: 0.06,
    drums: { voice: 'techno909', vol: 0.80, mute: false }, bass: { voice: 'sub808', vol: 0.84, mute: false }, chords: { voice: 'dubStab', vol: 0.74, mute: false },
    lead: { voice: 'karplusPluck', vol: 0.42, mute: false, density: 0.38 }, arp: { voice: 'glassArp', vol: 0.38, mute: false, density: 0.45 },
    bells: { voice: 'glassMarimba', vol: 0.34, mute: false }, choir: { voice: 'whisperPad', vol: 0.30, mute: false },
    perc: { voice: 'shakerRim', vol: 0.42, mute: false, density: 0.55 }, atmo: { voice: 'underwaterSonar', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.60, resonance: 0.38, reverb: 0.66, delay: 0.64, phaser: 0.72, chorus: 0.35, sidechain: 0.45 }),
    palette: { primary: '#2dd4bf', secondary: '#0284c7', accent: '#a7f3d0', bg: '#020a0d' }, visual: makeVis({ world: 'deep_chamber', warp: 3, generator: 4, speed: 0.72, reactivity: 1.0 }) },

  { id: 'neon_hyper_synth', vibeName: 'Neon Hyper-Synth', conductorNote: 'Supersaw chords, 16th synthwave arp, vocal chops & heavy pump', bpm: 128, keyRoot: 5, scale: 'minor', swing: 0,
    drums: { voice: 'techno909', vol: 0.84, mute: false }, bass: { voice: 'synthwavePluck', vol: 0.84, mute: false }, chords: { voice: 'supersaw', vol: 0.80, mute: false },
    lead: { voice: 'synthGuitar', vol: 0.58, mute: false, density: 0.60 }, arp: { voice: 'synthwaveArp', vol: 0.66, mute: false, density: 0.82 },
    bells: { voice: 'cyberChime', vol: 0.50, mute: false }, choir: { voice: 'vocalChops', vol: 0.52, mute: false },
    perc: { voice: 'riserHits', vol: 0.52, mute: false, density: 0.45 }, atmo: { voice: 'cyberCity', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.90, reverb: 0.48, delay: 0.38, chorus: 0.52, sidechain: 0.80, overdrive: 0.42, autoPan: 0.50 }),
    palette: { primary: '#f472b6', secondary: '#38bdf8', accent: '#fde047', bg: '#080412' }, visual: makeVis({ world: 'cyber_grid', warp: 5, generator: 2, speed: 1.15, reactivity: 1.3 }) },

  { id: 'liquid_jungle', vibeName: 'Liquid Jungle', conductorNote: '172 BPM DnB breakbeat, neuro growl bass & glass marimba', bpm: 172, keyRoot: 4, scale: 'dorian', swing: 0.02,
    drums: { voice: 'dnbBreak', vol: 0.86, mute: false }, bass: { voice: 'neuroGrowl', vol: 0.78, mute: false }, chords: { voice: 'tapeBrass', vol: 0.68, mute: false },
    lead: { voice: 'karplusPluck', vol: 0.46, mute: false, density: 0.48 }, arp: { voice: 'trance16th', vol: 0.44, mute: false, density: 0.68 },
    bells: { voice: 'glassMarimba', vol: 0.46, mute: false }, choir: { voice: 'vocalChops', vol: 0.38, mute: false },
    perc: { voice: 'shakerRim', vol: 0.48, mute: false, density: 0.65 }, atmo: { voice: 'arcticWind', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.88, reverb: 0.58, delay: 0.44, chorus: 0.40, sidechain: 0.35, autoPan: 0.40 }),
    palette: { primary: '#34d399', secondary: '#6366f1', accent: '#38bdf8', bg: '#020814' }, visual: makeVis({ world: 'astral_void', warp: 4, generator: 4, speed: 1.12, reactivity: 1.15 }) },

  { id: 'acid_dungeon', vibeName: 'Acid Dungeon 303', conductorNote: 'Squelchy 303 bassline, acid sequencer, house organ & 909 rave', bpm: 138, keyRoot: 0, scale: 'phrygian', swing: 0,
    drums: { voice: 'techno909', vol: 0.86, mute: false }, bass: { voice: 'acid303', vol: 0.90, mute: false }, chords: { voice: 'houseOrgan', vol: 0.54, mute: false },
    lead: { voice: 'acidLead', vol: 0.64, mute: false, density: 0.72 }, arp: { voice: 'acidSeq', vol: 0.66, mute: false, density: 0.84 },
    bells: { voice: 'cyberChime', vol: 0.28, mute: false }, choir: { voice: 'vocalChops', vol: 0.32, mute: true },
    perc: { voice: 'riserHits', vol: 0.50, mute: false, density: 0.45 }, atmo: { voice: 'subRumble', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.90, resonance: 0.52, reverb: 0.38, delay: 0.42, overdrive: 0.44, phaser: 0.32, sidechain: 0.55 }),
    palette: { primary: '#a3e635', secondary: '#e879f9', accent: '#22d3ee', bg: '#030b06' }, visual: makeVis({ world: 'fractal_core', warp: 1, generator: 5, speed: 1.20, reactivity: 1.25 }) },

  { id: 'cybernetic_ambient', vibeName: 'Cybernetic Ambient', conductorNote: 'Tape brass, detuned music box, tubular bells & vocoder drone', bpm: 78, keyRoot: 2, scale: 'harmonic_minor', swing: 0.04,
    drums: { voice: 'lofi', vol: 0.30, mute: true }, bass: { voice: 'sub808', vol: 0.56, mute: false }, chords: { voice: 'tapeBrass', vol: 0.76, mute: false },
    lead: { voice: 'karplusPluck', vol: 0.54, mute: false, density: 0.42 }, arp: { voice: 'glassArp', vol: 0.46, mute: false, density: 0.52 },
    bells: { voice: 'musicBox', vol: 0.64, mute: false }, choir: { voice: 'vocoderDrone', vol: 0.62, mute: false },
    perc: { voice: 'tribalConga', vol: 0.32, mute: true, density: 0.35 }, atmo: { voice: 'arcticWind', vol: 0.20, mute: false },
    fx: makeFx({ filter: 0.72, reverb: 0.86, delay: 0.56, chorus: 0.62, phaser: 0.22, autoPan: 0.55, sidechain: 0.0 }),
    palette: { primary: '#f59e0b', secondary: '#818cf8', accent: '#fde047', bg: '#07040e' }, visual: makeVis({ world: 'astral_void', warp: 4, generator: 0, speed: 0.48, reactivity: 0.8 }) },

  { id: 'ukg_2step', vibeName: 'UK Garage 2-Step', conductorNote: 'Shuffled 2-step hats, house organ chords, vocal chops & sub808', bpm: 132, keyRoot: 7, scale: 'dorian', swing: 0.18,
    drums: { voice: 'ukGarage', vol: 0.86, mute: false }, bass: { voice: 'sub808', vol: 0.84, mute: false }, chords: { voice: 'houseOrgan', vol: 0.72, mute: false },
    lead: { voice: 'chiptune', vol: 0.36, mute: true, density: 0.45 }, arp: { voice: 'glassArp', vol: 0.42, mute: false, density: 0.55 },
    bells: { voice: 'kalimba', vol: 0.40, mute: false }, choir: { voice: 'vocalChops', vol: 0.64, mute: false },
    perc: { voice: 'tribalConga', vol: 0.56, mute: false, density: 0.62 }, atmo: { voice: 'cyberCity', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.84, reverb: 0.44, delay: 0.34, chorus: 0.36, sidechain: 0.42, autoPan: 0.35 }),
    palette: { primary: '#38bdf8', secondary: '#f472b6', accent: '#a7f3d0', bg: '#050812' }, visual: makeVis({ world: 'neon_rain', warp: 2, generator: 3, speed: 0.95, reactivity: 1.1 }) },

  { id: 'industrial_ebm', vibeName: 'Industrial EBM', conductorNote: 'Metallic FM clangs, neuro bass, glitch clicks & vocoder drone', bpm: 136, keyRoot: 1, scale: 'phrygian', swing: 0, mutateSeed: 9,
    drums: { voice: 'industrial', vol: 0.74, mute: false }, bass: { voice: 'neuroGrowl', vol: 0.84, mute: false }, chords: { voice: 'darkDrone', vol: 0.52, mute: false },
    lead: { voice: 'synthGuitar', vol: 0.56, mute: false, density: 0.58 }, arp: { voice: 'cyberPulse', vol: 0.60, mute: false, density: 0.78 },
    bells: { voice: 'tubularBell', vol: 0.36, mute: false }, choir: { voice: 'vocoderDrone', vol: 0.48, mute: false },
    perc: { voice: 'glitchClicks', vol: 0.5, mute: false, density: 0.62 }, atmo: { voice: 'subRumble', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.82, resonance: 0.42, reverb: 0.46, delay: 0.34, overdrive: 0.62, bitcrush: 0.28, sidechain: 0.58 }),
    palette: { primary: '#f97316', secondary: '#ef4444', accent: '#fde047', bg: '#090404' }, visual: makeVis({ world: 'fractal_core', warp: 1, generator: 5, speed: 1.25, reactivity: 1.3 }) },

  { id: 'festival_edm', vibeName: 'Festival EDM Drop', conductorNote: 'Big-room kick/clap, offbeat EDM bass, trance-gated chords & vocal chops', bpm: 128, keyRoot: 5, scale: 'minor', swing: 0, mutateSeed: 4,
    drums: { voice: 'festivalEDM', vol: 0.90, mute: false }, bass: { voice: 'offbeatEDM', vol: 0.86, mute: false }, chords: { voice: 'tranceGate', vol: 0.78, mute: false },
    lead: { voice: 'talkboxLead', vol: 0.62, mute: false, density: 0.66 }, arp: { voice: 'trance16th', vol: 0.52, mute: false, density: 0.76 },
    bells: { voice: 'cyberChime', vol: 0.34, mute: false }, choir: { voice: 'edmVocalChops', vol: 0.68, mute: false },
    perc: { voice: 'riserHits', vol: 0.56, mute: false, density: 0.50 }, atmo: { voice: 'cyberCity', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.92, resonance: 0.24, reverb: 0.52, delay: 0.40, chorus: 0.48, sidechain: 0.82, overdrive: 0.32, autoPan: 0.45 }),
    palette: { primary: '#38bdf8', secondary: '#f472b6', accent: '#fde047', bg: '#050612' }, visual: makeVis({ world: 'cyber_grid', warp: 0, generator: 2, speed: 1.22, reactivity: 1.35 }) },

  { id: 'berlin_rumble', vibeName: 'Berlin Rumble Techno', conductorNote: 'Peak-time rumble kick, rolling 16th bass, acid hooks & club vocal stabs', bpm: 138, keyRoot: 6, scale: 'phrygian', swing: 0, mutateSeed: 3,
    drums: { voice: 'berlinRumble', vol: 0.92, mute: false }, bass: { voice: 'rollingTrance', vol: 0.86, mute: false }, chords: { voice: 'darkDrone', vol: 0.44, mute: false },
    lead: { voice: 'acidLead', vol: 0.58, mute: false, density: 0.62 }, arp: { voice: 'cyberPulse', vol: 0.56, mute: false, density: 0.80 },
    bells: { voice: 'tubularBell', vol: 0.22, mute: true }, choir: { voice: 'vocalStabs', vol: 0.64, mute: false },
    perc: { voice: 'glitchClicks', vol: 0.48, mute: false, density: 0.46 }, atmo: { voice: 'subRumble', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.86, resonance: 0.40, reverb: 0.44, delay: 0.36, sidechain: 0.72, overdrive: 0.44, phaser: 0.18 }),
    palette: { primary: '#ef4444', secondary: '#22d3ee', accent: '#f97316', bg: '#060309' }, visual: makeVis({ world: 'tunnel_pulse', warp: 0, generator: 3, speed: 1.28, reactivity: 1.35 }) },

  { id: 'melodic_afterlife', vibeName: 'Melodic Afterlife', conductorNote: 'Hypnotic melodic house groove, rolling bass, wide chords & emotive vocal chops', bpm: 124, keyRoot: 9, scale: 'melodic_minor', swing: 0.04, mutateSeed: 7,
    drums: { voice: 'melodicHouse', vol: 0.84, mute: false }, bass: { voice: 'rollingTrance', vol: 0.82, mute: false }, chords: { voice: 'supersaw', vol: 0.72, mute: false },
    lead: { voice: 'karplusPluck', vol: 0.56, mute: false, density: 0.55 }, arp: { voice: 'synthwaveArp', vol: 0.54, mute: false, density: 0.72 },
    bells: { voice: 'glassMarimba', vol: 0.36, mute: false }, choir: { voice: 'edmVocalChops', vol: 0.64, mute: false },
    perc: { voice: 'shakerRim', vol: 0.48, mute: false, density: 0.58 }, atmo: { voice: 'arcticWind', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.80, resonance: 0.26, reverb: 0.68, delay: 0.50, chorus: 0.46, sidechain: 0.64, overdrive: 0.18, autoPan: 0.52 }),
    palette: { primary: '#818cf8', secondary: '#22d3ee', accent: '#f472b6', bg: '#04050f' }, visual: makeVis({ world: 'astral_void', warp: 4, generator: 4, speed: 0.92, reactivity: 1.15 }) },

  { id: 'future_bass_anthem', vibeName: 'Future Bass Anthem', conductorNote: 'Half-time trap rolls, booming 808s, future chord swells & sliced vocal chops', bpm: 150, keyRoot: 2, scale: 'minor', swing: 0.03, mutateSeed: 5,
    drums: { voice: 'trapFuture', vol: 0.88, mute: false }, bass: { voice: 'clippedPhonk808', vol: 0.86, mute: false }, chords: { voice: 'futureSwell', vol: 0.84, mute: false },
    lead: { voice: 'talkboxLead', vol: 0.60, mute: false, density: 0.60 }, arp: { voice: 'glassArp', vol: 0.48, mute: false, density: 0.65 },
    bells: { voice: 'musicBox', vol: 0.42, mute: false }, choir: { voice: 'edmVocalChops', vol: 0.72, mute: false },
    perc: { voice: 'riserHits', vol: 0.54, mute: false, density: 0.48 }, atmo: { voice: 'cyberCity', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.90, resonance: 0.22, reverb: 0.58, delay: 0.42, chorus: 0.54, sidechain: 0.76, overdrive: 0.26, autoPan: 0.48 }),
    palette: { primary: '#f472b6', secondary: '#a855f7', accent: '#38bdf8', bg: '#090414' }, visual: makeVis({ world: 'liquid_plasma', warp: 2, generator: 0, speed: 1.05, reactivity: 1.3 }) },

  { id: 'psytrance_vortex', vibeName: 'Psytrance Vortex', conductorNote: '142 BPM rolling 16th K-b-b-b psy bass, trance-gated synths & acid stabs', bpm: 142, keyRoot: 7, scale: 'phrygian', swing: 0, mutateSeed: 6,
    drums: { voice: 'berlinRumble', vol: 0.88, mute: false }, bass: { voice: 'rollingTrance', vol: 0.90, mute: false }, chords: { voice: 'tranceGate', vol: 0.62, mute: false },
    lead: { voice: 'acidLead', vol: 0.62, mute: false, density: 0.72 }, arp: { voice: 'acidSeq', vol: 0.64, mute: false, density: 0.86 },
    bells: { voice: 'cyberChime', vol: 0.38, mute: false }, choir: { voice: 'vocalStabs', vol: 0.56, mute: false },
    perc: { voice: 'riserHits', vol: 0.52, mute: false, density: 0.55 }, atmo: { voice: 'subRumble', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.92, resonance: 0.48, reverb: 0.46, delay: 0.48, phaser: 0.36, sidechain: 0.78, overdrive: 0.36, autoPan: 0.62 }),
    palette: { primary: '#a3e635', secondary: '#22d3ee', accent: '#e879f9', bg: '#040a08' }, visual: makeVis({ world: 'fractal_core', warp: 1, generator: 5, speed: 1.32, reactivity: 1.35 }) },

  { id: 'lydian_drift', vibeName: 'Lydian Drift', conductorNote: 'Weightless A-lydian float — Rhodes, glass arp & sonar deep in the astral void', bpm: 76, keyRoot: 9, scale: 'lydian', swing: 0.03, mutateSeed: 3,
    drums: { voice: 'lofi', vol: 0.32, mute: false }, bass: { voice: 'sub808', vol: 0.55, mute: false }, chords: { voice: 'rhodes', vol: 0.68, mute: false },
    lead: { voice: 'flute', vol: 0.40, mute: false, density: 0.30 }, arp: { voice: 'glassArp', vol: 0.30, mute: false, density: 0.35 },
    bells: { voice: 'glassMarimba', vol: 0.35, mute: false }, choir: { voice: 'whisperPad', vol: 0.55, mute: false },
    perc: { voice: 'glitchClicks', vol: 0.20, mute: false, density: 0.30 }, atmo: { voice: 'underwaterSonar', vol: 0.18, mute: false },
    fx: makeFx({ filter: 0.65, resonance: 0.10, reverb: 0.80, delay: 0.55, chorus: 0.30, phaser: 0.12, sidechain: 0.05, autoPan: 0.50 }),
    palette: { primary: '#7c3aed', secondary: '#2563eb', accent: '#a5f3fc', bg: '#02020a' }, visual: makeVis({ world: 'astral_void', warp: 4, generator: 4, speed: 0.45, reactivity: 0.80 }) },

  { id: 'mixolydian_funk', vibeName: 'Mixolydian Funk Jam', conductorNote: 'G mixolydian jam — talkbox lead, house organ & congas riding the flat-7 funk', bpm: 118, keyRoot: 7, scale: 'mixolydian', swing: 0.16, mutateSeed: 4,
    drums: { voice: 'melodicHouse', vol: 0.80, mute: false }, bass: { voice: 'synthwavePluck', vol: 0.75, mute: false }, chords: { voice: 'houseOrgan', vol: 0.70, mute: false },
    lead: { voice: 'talkboxLead', vol: 0.55, mute: false, density: 0.55 }, arp: { voice: 'cyberPulse', vol: 0.35, mute: false, density: 0.50 },
    bells: { voice: 'kalimba', vol: 0.35, mute: false }, choir: { voice: 'vocalStabs', vol: 0.50, mute: false },
    perc: { voice: 'tribalConga', vol: 0.55, mute: false, density: 0.60 }, atmo: { voice: 'cyberCity', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.85, resonance: 0.15, reverb: 0.35, delay: 0.30, chorus: 0.30, sidechain: 0.45, overdrive: 0.15, autoPan: 0.30 }),
    palette: { primary: '#f97316', secondary: '#f43f5e', accent: '#facc15', bg: '#0d0503' }, visual: makeVis({ world: 'cyber_grid', warp: 0, generator: 2, speed: 1.0, reactivity: 1.1 }) },

  { id: 'ascending_minor', vibeName: 'Ascending Minor', conductorNote: 'D melodic minor melodic techno — rolling bass, plucked lead & wide reverb tails', bpm: 122, keyRoot: 2, scale: 'melodic_minor', swing: 0.02, mutateSeed: 9,
    drums: { voice: 'melodicHouse', vol: 0.85, mute: false }, bass: { voice: 'rollingTrance', vol: 0.80, mute: false }, chords: { voice: 'futureSwell', vol: 0.65, mute: false },
    lead: { voice: 'karplusPluck', vol: 0.55, mute: false, density: 0.55 }, arp: { voice: 'trance16th', vol: 0.50, mute: false, density: 0.70 },
    bells: { voice: 'musicBox', vol: 0.28, mute: false }, choir: { voice: 'vocalChops', vol: 0.45, mute: false },
    perc: { voice: 'shakerRim', vol: 0.45, mute: false, density: 0.55 }, atmo: { voice: 'arcticWind', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.82, resonance: 0.22, reverb: 0.62, delay: 0.48, chorus: 0.40, sidechain: 0.60, overdrive: 0.12, autoPan: 0.40 }),
    palette: { primary: '#2dd4bf', secondary: '#3b82f6', accent: '#e879f9', bg: '#030812' }, visual: makeVis({ world: 'deep_chamber', warp: 1, generator: 5, speed: 0.95, reactivity: 1.1 }) },

  { id: 'polyphia_tribute', vibeName: 'Playing Muse', conductorNote: 'Polyphia tribute, rebuilt with Voice Pack 1 — nylon pluck chords & nylon lead (Tim Hensons actual strings), slap bass, harp arps, trap-metal kit, gold on black', bpm: 148, keyRoot: 4, scale: 'harmonic_minor', swing: 0.03, mutateSeed: 11,
    drums: { voice: 'trapFuture', vol: 0.85, mute: false }, bass: { voice: 'slapBass', vol: 0.85, mute: false }, chords: { voice: 'nylonPluck', vol: 0.60, mute: false },
    lead: { voice: 'nylonLead', vol: 0.70, mute: false, density: 0.80 }, arp: { voice: 'harpGliss', vol: 0.45, mute: false, density: 0.80 },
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
  { id: 'drill_sermon', vibeName: 'Drill Sermon', conductorNote: 'F# minor drill — sliding 808s under a dark grand-piano lead, eerie music box, scratch stabs', bpm: 142, keyRoot: 6, scale: 'minor', swing: 0.06, mutateSeed: 9,
    drums: { voice: 'trapFuture', vol: 0.85, mute: false }, bass: { voice: 'slide808', vol: 0.95, mute: false }, chords: { voice: 'darkDrone', vol: 0.35, mute: false },
    lead: { voice: 'grandPiano', vol: 0.7, mute: false, density: 0.6 }, arp: { voice: 'cyberPulse', vol: 0.35, mute: false, density: 0.5 },
    bells: { voice: 'musicBox', vol: 0.4, mute: false }, choir: { voice: 'darkOoh', vol: 0.3, mute: false },
    perc: { voice: 'scratchHit', vol: 0.5, mute: false, density: 0.6 }, atmo: { voice: 'subRumble', vol: 0.25, mute: false },
    fx: makeFx({ filter: 0.8, resonance: 0.2, reverb: 0.45, delay: 0.25, chorus: 0.05, phaser: 0.0, sidechain: 0.3, overdrive: 0.15, autoPan: 0.1, bitcrush: 0.05 }),
    palette: { primary: '#94a3b8', secondary: '#475569', accent: '#e2e8f0', bg: '#05070a' }, visual: makeVis({ world: 'deep_chamber', warp: 2, generator: 3, speed: 0.9, reactivity: 1.2 }) },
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
    { name: 'Festival EDM', bpm: [126, 132], scales: ['minor', 'dorian'], drums: ['festivalEDM', 'melodicHouse'], bass: ['offbeatEDM', 'rollingTrance'], chords: ['tranceGate', 'supersaw'], lead: ['talkboxLead', 'synthGuitar', 'retroSquare'], arp: ['trance16th', 'synthwaveArp'], choir: ['edmVocalChops', 'vocalStabs'], perc: ['riserHits', 'shakerRim'], sc: 0.78, clean: true },
    { name: 'Berlin Techno', bpm: [134, 144], scales: ['phrygian', 'minor'], drums: ['berlinRumble', 'techno909', 'industrial'], bass: ['rollingTrance', 'acid303', 'reese'], chords: ['darkDrone', 'dubStab', 'tranceGate'], lead: ['acidLead', 'talkboxLead', 'synthGuitar'], arp: ['cyberPulse', 'acidSeq'], choir: ['vocalStabs', 'vocoderDrone'], perc: ['glitchClicks', 'riserHits'], sc: 0.72, clean: true },
    { name: 'Melodic House', bpm: [120, 126], scales: ['minor', 'dorian'], drums: ['melodicHouse', 'festivalEDM'], bass: ['rollingTrance', 'offbeatEDM'], chords: ['supersaw', 'rhodes', 'houseOrgan'], lead: ['karplusPluck', 'talkboxLead', 'flute'], arp: ['synthwaveArp', 'glassArp'], choir: ['edmVocalChops', 'vocalChops'], perc: ['shakerRim', 'tribalConga'], sc: 0.62, clean: true },
    { name: 'Future Bass', bpm: [142, 156], scales: ['minor', 'dorian'], drums: ['trapFuture', 'phonk'], bass: ['clippedPhonk808', 'sub808'], chords: ['futureSwell', 'supersaw'], lead: ['talkboxLead', 'chiptune', 'karplusPluck'], arp: ['glassArp', 'trance16th'], choir: ['edmVocalChops', 'vocalChops'], perc: ['riserHits', 'glitchClicks'], sc: 0.74, clean: true },
    { name: 'Midnight Phonk', bpm: [130, 146], scales: ['harmonic_minor', 'phrygian'], drums: ['phonk', 'industrial'], bass: ['clippedPhonk808', 'sub808'], chords: ['darkDrone', 'tapeBrass'], lead: ['retroSquare', 'synthGuitar'], arp: ['acidSeq', 'cyberPulse'], choir: ['darkOoh', 'vocalStabs'], perc: ['phonkCowbell', 'glitchClicks'], sc: 0.48, clean: true },
    { name: 'Liquid Jungle', bpm: [164, 174], scales: ['dorian', 'minor'], drums: ['dnbBreak'], bass: ['neuroGrowl', 'reese', 'sub808'], chords: ['rhodes', 'tapeBrass', 'supersaw'], lead: ['karplusPluck', 'flute'], arp: ['trance16th', 'glassArp'], choir: ['edmVocalChops', 'vocalChops'], perc: ['shakerRim', 'tribalConga'], sc: 0.35, clean: true },
    { name: 'UKG 2-Step', bpm: [128, 136], scales: ['dorian', 'minor'], drums: ['ukGarage'], bass: ['sub808', 'offbeatEDM'], chords: ['houseOrgan', 'rhodes'], lead: ['karplusPluck', 'talkboxLead'], arp: ['glassArp', 'synthwaveArp'], choir: ['edmVocalChops', 'vocalStabs'], perc: ['tribalConga', 'shakerRim'], sc: 0.42, clean: true },
    { name: 'Dusty Lo-Fi', bpm: [72, 88], scales: ['dorian', 'pentatonic'], drums: ['lofi'], bass: ['sub808'], chords: ['rhodes', 'tapeBrass'], lead: ['flute', 'karplusPluck'], arp: ['glassArp'], choir: ['whisperPad', 'vocalChops'], perc: ['shakerRim', 'tribalConga'], sc: 0.15, clean: false }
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
    swing: arch.name === 'UKG 2-Step' ? 0.16 : (arch.name === 'Dusty Lo-Fi' ? 0.12 : 0),
    drums: { voice: pick(arch.drums), vol: 0.86, mute: false },
    bass: { voice: pick(arch.bass), vol: 0.84, mute: false },
    chords: { voice: pick(arch.chords), vol: 0.72, mute: false },
    lead: { voice: pick(arch.lead), vol: 0.56, mute: Math.random() < 0.2, density: +(0.4 + Math.random() * 0.4).toFixed(2) },
    arp: { voice: pick(arch.arp), vol: 0.52, mute: Math.random() < 0.25, density: +(0.45 + Math.random() * 0.4).toFixed(2) },
    bells: { voice: pick(['kalimba', 'cyberChime', 'tubularBell', 'glassMarimba', 'musicBox']), vol: 0.40, mute: Math.random() < 0.4 },
    choir: { voice: pick(arch.choir), vol: 0.56, mute: Math.random() < 0.25 },
    perc: { voice: pick(arch.perc), vol: 0.52, mute: false, density: +(0.4 + Math.random() * 0.35).toFixed(2) },
    atmo: { voice: pick(['rain', 'subRumble', 'cyberCity', 'underwaterSonar', 'arcticWind']), vol: arch.clean ? 0.0 : 0.20, mute: arch.clean },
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
state.autoArrange = true;
state.barQuantize = true;
state.paletteLocked = false;
state.mutateSeed = 0;
state.soloStem = null;
state.customPatterns = {};

export function createEmptyCustomPattern(bars) {
  return { enabled: false, bars: bars === 2 ? 2 : 1, notes: [] };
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
export function captureGenerativePattern(stem, bars) {
  const bCount = bars === 2 ? 2 : 1;
  const notes = [];
  const chords = getChords(state.keyRoot, state.scale, state.mutateSeed);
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
    const motif = getLeadMotif(state.mutateSeed, state.lead.density !== undefined ? state.lead.density : 0.55);
    for (let bar = 0; bar < bCount; bar++) {
      for (let st = 0; st < 16; st++) {
        const cell = motif[(bar % 2) * 16 + st];
        if (cell) {
          notes.push({
            step: bar * 16 + st,
            midi: scale[cell.deg % scale.length] + cell.oct,
            dur: Math.max(1, Math.round(cell.durSteps)),
            vel: cell.accent ? 0.92 : 0.78
          });
        }
      }
    }
  } else if (stem === 'arp') {
    let idx = 0;
    for (let bar = 0; bar < bCount; bar++) {
      const chord = chords[bar % chords.length];
      for (let st = 0; st < 16; st += 2) {
        const m = chord[idx % chord.length] + (idx % 8 >= 4 ? 12 : 0);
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

  return { enabled: true, bars: bCount, notes };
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
      bpm: Math.round(clamp(snap.bpm, 55, 180, 100)),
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
    return JSON.stringify({ app: 'VibeStudio', version: '2.6.0', tracks: readAll() }, null, 2);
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
        bpm: Math.round(clamp(item.state.bpm, 55, 180, 100)),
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
