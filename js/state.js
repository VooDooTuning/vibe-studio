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
  harmonic_minor: [0, 2, 3, 5, 7, 8, 11],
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

export function getChords(root, scaleName, seed) {
  const notes = getScaleNotes(root, scaleName, 3);
  const degs = seed % 3 === 0 ? [0, 5, 3, 4] : (seed % 3 === 1 ? [0, 3, 5, 2] : [0, 4, 5, 3]);
  return degs.map(d => {
    const i0 = d % notes.length, i1 = (d + 2) % notes.length, i2 = (d + 4) % notes.length, i3 = (d + 6) % notes.length;
    return [
      notes[i0],
      notes[i1] + (i1 < i0 ? 12 : 0),
      notes[i2] + (i2 < i0 ? 12 : 0),
      notes[i3] + (i3 < i0 ? 12 : 0)
    ];
  });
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
    perc: { voice: 'phonkCowbell', vol: 0.76, mute: false, density: 0.72 }, atmo: { voice: 'subRumble', vol: 0.0, mute: true },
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

  { id: 'industrial_ebm', vibeName: 'Industrial EBM', conductorNote: 'Metallic FM clangs, neuro bass, glitch clicks & vocoder drone', bpm: 136, keyRoot: 1, scale: 'phrygian', swing: 0,
    drums: { voice: 'industrial', vol: 0.88, mute: false }, bass: { voice: 'neuroGrowl', vol: 0.84, mute: false }, chords: { voice: 'darkDrone', vol: 0.52, mute: false },
    lead: { voice: 'synthGuitar', vol: 0.56, mute: false, density: 0.58 }, arp: { voice: 'cyberPulse', vol: 0.60, mute: false, density: 0.78 },
    bells: { voice: 'tubularBell', vol: 0.36, mute: false }, choir: { voice: 'vocoderDrone', vol: 0.48, mute: false },
    perc: { voice: 'glitchClicks', vol: 0.62, mute: false, density: 0.70 }, atmo: { voice: 'subRumble', vol: 0.0, mute: true },
    fx: makeFx({ filter: 0.82, resonance: 0.42, reverb: 0.46, delay: 0.34, overdrive: 0.62, bitcrush: 0.28, sidechain: 0.58 }),
    palette: { primary: '#f97316', secondary: '#ef4444', accent: '#fde047', bg: '#090404' }, visual: makeVis({ world: 'fractal_core', warp: 1, generator: 5, speed: 1.25, reactivity: 1.3 }) }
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
    { name: 'Cyber Techno', bpm: [126, 138], scales: ['phrygian', 'minor'], drums: ['techno909', 'industrial'], bass: ['reese', 'acid303', 'neuroGrowl'], chords: ['darkDrone', 'dubStab', 'supersaw'], lead: ['acidLead', 'synthGuitar', 'retroSquare'], arp: ['cyberPulse', 'acidSeq', 'trance16th'], perc: ['riserHits', 'glitchClicks'], sc: 0.62, clean: true },
    { name: 'Midnight Phonk', bpm: [130, 146], scales: ['harmonic_minor', 'phrygian'], drums: ['phonk', 'industrial'], bass: ['clippedPhonk808', 'sub808'], chords: ['darkDrone', 'tapeBrass'], lead: ['retroSquare', 'synthGuitar'], arp: ['acidSeq', 'cyberPulse'], perc: ['phonkCowbell', 'glitchClicks'], sc: 0.48, clean: true },
    { name: 'Liquid Jungle', bpm: [164, 174], scales: ['dorian', 'minor'], drums: ['dnbBreak'], bass: ['neuroGrowl', 'reese', 'sub808'], chords: ['rhodes', 'tapeBrass', 'supersaw'], lead: ['karplusPluck', 'flute'], arp: ['trance16th', 'glassArp'], perc: ['shakerRim', 'tribalConga'], sc: 0.35, clean: true },
    { name: 'Neon Outrun', bpm: [106, 126], scales: ['minor', 'dorian'], drums: ['techno909', 'lofi'], bass: ['synthwavePluck', 'reese'], chords: ['supersaw', 'tapeBrass'], lead: ['synthGuitar', 'chiptune', 'retroSquare'], arp: ['synthwaveArp', 'trance16th'], perc: ['riserHits', 'shakerRim'], sc: 0.65, clean: true },
    { name: 'UKG 2-Step', bpm: [128, 136], scales: ['dorian', 'minor'], drums: ['ukGarage'], bass: ['sub808', 'reese'], chords: ['houseOrgan', 'rhodes'], lead: ['karplusPluck', 'chiptune'], arp: ['glassArp', 'synthwaveArp'], perc: ['tribalConga', 'shakerRim'], sc: 0.42, clean: true },
    { name: 'Dusty Lo-Fi', bpm: [72, 88], scales: ['dorian', 'pentatonic'], drums: ['lofi'], bass: ['sub808'], chords: ['rhodes', 'tapeBrass'], lead: ['flute', 'karplusPluck'], arp: ['glassArp'], perc: ['shakerRim', 'tribalConga'], sc: 0.15, clean: false }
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
    swing: arch.name === 'UKG 2-Step' ? 0.16 : (arch.name === 'Dusty Lo-Fi' ? 0.12 : 0),
    drums: { voice: pick(arch.drums), vol: 0.84, mute: false },
    bass: { voice: pick(arch.bass), vol: 0.82, mute: false },
    chords: { voice: pick(arch.chords), vol: 0.68, mute: false },
    lead: { voice: pick(arch.lead), vol: 0.52, mute: Math.random() < 0.25, density: +(0.35 + Math.random() * 0.4).toFixed(2) },
    arp: { voice: pick(arch.arp), vol: 0.52, mute: Math.random() < 0.2, density: +(0.45 + Math.random() * 0.4).toFixed(2) },
    bells: { voice: pick(['kalimba', 'cyberChime', 'tubularBell', 'glassMarimba', 'musicBox']), vol: 0.42, mute: Math.random() < 0.35 },
    choir: { voice: pick(['whisperPad', 'darkOoh', 'vocalChops', 'vocoderDrone']), vol: 0.44, mute: Math.random() < 0.35 },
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
state.barQuantize = false;
state.paletteLocked = false;
state.mutateSeed = 0;
state.soloStem = null;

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
