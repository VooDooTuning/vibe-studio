// =========================================================================
// AETHER STUDIO CLOUDFLARE WORKER — ZERO-KEY AI CONDUCTOR + REMOTE MCP RELAY
// Free-tier eligible: Workers AI + SQLite-backed Durable Objects
// =========================================================================

const SYSTEM_PROMPT = `You are VibeStudio v2.14.0 AI Conductor. Return ONLY valid JSON (no markdown, no explanation) matching:
{"vibeName":"short title","conductorNote":"1-line note","bpm":40-300,"keyRoot":0-11,"scale":"minor"|"dorian"|"phrygian"|"harmonic_minor"|"melodic_minor"|"lydian"|"mixolydian"|"pentatonic"|"major","progression":"auto"|"anthemic_minor"|"melodic_house"|"emotional_edm"|"berlin_hypnotic"|"festival_drop"|"future_lift"|"andalusian"|"progressive_afterlife"|"euphoric_uplift"|"dark_acid"|"deep_liquid"|"synthwave_drive","swing":0-0.25,
"drums":{"voice":"lofi"|"techno909"|"festivalEDM"|"berlinRumble"|"melodicHouse"|"trapFuture"|"phonk"|"dnbBreak"|"industrial"|"ukGarage"|"metalKit"|"breakcore"|"boomBap"|"brushKit"|"dembowKit"|"oneDrop"|"cumbiaKit","vol":0-1,"mute":false},
"bass":{"voice":"sub808"|"reese"|"offbeatEDM"|"rollingTrance"|"acid303"|"neuroGrowl"|"synthwavePluck"|"clippedPhonk808"|"djentBass"|"slapBass"|"slide808"|"pureSub"|"wobbleBass"|"uprightBass"|"fmBass"|"dubSub"|"tubaOompah"|"chainsawBass","vol":0-1,"mute":false},
"chords":{"voice":"rhodes"|"supersaw"|"tranceGate"|"futureSwell"|"darkDrone"|"dubStab"|"houseOrgan"|"tapeBrass"|"grandPiano"|"trancePiano"|"nylonPluck"|"stringSection"|"strumGuitar"|"reggaeSkank"|"argentChug","vol":0-1,"mute":false},
"lead":{"voice":"flute"|"talkboxLead"|"acidLead"|"retroSquare"|"karplusPluck"|"chiptune"|"synthGuitar"|"supersawLead"|"saxLead"|"theremin"|"nylonLead"|"grandPiano"|"vocalLead"|"melodica"|"accordion"|"hellScream","vol":0-1,"mute":false,"density":0.2-0.85},
"arp":{"voice":"trance16th"|"synthwaveArp"|"acidSeq"|"glassArp"|"cyberPulse"|"harpGliss"|"chipArp"|"kotoArp"|"lofiKeysArp"|"dubPingArp","vol":0-1,"mute":false,"density":0.3-0.85},
"bells":{"voice":"kalimba"|"cyberChime"|"tubularBell"|"glassMarimba"|"musicBox"|"vibraphone"|"handpan"|"chipBell"|"celesta"|"windChime","vol":0-1,"mute":false},
"choir":{"voice":"edmVocalChops"|"vocalStabs"|"vocalChops"|"whisperPad"|"darkOoh"|"vocoderDrone"|"gregorian"|"formantChoir"|"angelicAhh"|"vocoderChords","vol":0-1,"mute":false},
"perc":{"voice":"shakerRim"|"bongoSync"|"woodblock"|"fingerSnap"|"tambourine"|"tablaTap"|"tapeClick"|"glitchClicks"|"tribalConga"|"riserHits"|"taiko"|"orchestraHit"|"scratchHit"|"laserZap"|"metalPipe"|"phonkCowbell"|"dubSiren"|"anvilSlam","vol":0-1,"mute":false,"density":0.3-0.8},
"atmo":{"voice":"rain"|"subRumble"|"cyberCity"|"underwaterSonar"|"arcticWind"|"spaceshipHum"|"forestFloor"|"fireplace"|"oceanSurf"|"hellForge","vol":0,"mute":true},
"fx":{"filter":0.3-0.95,"resonance":0-0.6,"reverb":0.2-0.9,"delay":0.1-0.7,"chorus":0-0.8,"phaser":0-0.8,"sidechain":0-0.85,"overdrive":0-0.7,"autoPan":0-0.7,"bitcrush":0-0.4,"vinyl":0,"rain":0},
"palette":{"primary":"#hex","secondary":"#hex","accent":"#hex","bg":"#05060b"},
"visual":{"mode":"scene"|"procedural"|"world","scene":"lofi_room"|"midnight_drive"|"orbital_cabin"|"hellfire_arena","warp":0-5,"generator":0-5,"speed":0.4-1.4,"reactivity":0.7-1.4}}
Rule: pick perc.voice to match the genre and reserve phonkCowbell strictly for phonk/drift. Recipes: Reggae/Dub=oneDrop+dubSub+reggaeSkank+melodica+dubSiren (74-86 BPM, swing 0.12-0.18, delay 0.45-0.65); Cumbia/Latin=cumbiaKit+tubaOompah+accordion (90-108 BPM) or Reggaeton=dembowKit+nylonPluck+bongoSync; Argent DOOM Metal=metalKit+chainsawBass+argentChug+hellScream+anvilSlam+hellForge (120-165 BPM, hellfire_arena).`;

const VOICE_CATALOG_NOTE =
  'Valid scales: minor|dorian|phrygian|lydian|mixolydian|harmonic_minor|melodic_minor|pentatonic|major. ' +
  'Valid progressions: auto|anthemic_minor|melodic_house|emotional_edm|berlin_hypnotic|festival_drop|future_lift|andalusian|progressive_afterlife|euphoric_uplift|dark_acid|deep_liquid|synthwave_drive (or custom degree array like [0,5,3,4]). ' +
  'Voices by stem — drums: lofi|techno909|festivalEDM|berlinRumble|melodicHouse|trapFuture|phonk|dnbBreak|industrial|ukGarage|metalKit|breakcore|boomBap|brushKit|dembowKit|oneDrop|cumbiaKit; ' +
  'bass: sub808|reese|offbeatEDM|rollingTrance|acid303|neuroGrowl|synthwavePluck|clippedPhonk808|djentBass|slapBass|slide808|pureSub|wobbleBass|uprightBass|fmBass|dubSub|tubaOompah|chainsawBass; ' +
  'chords: rhodes|supersaw|tranceGate|futureSwell|darkDrone|dubStab|houseOrgan|tapeBrass|grandPiano|trancePiano|nylonPluck|stringSection|strumGuitar|reggaeSkank|argentChug; ' +
  'lead: flute|talkboxLead|acidLead|retroSquare|karplusPluck|chiptune|synthGuitar|supersawLead|saxLead|theremin|nylonLead|grandPiano|vocalLead|melodica|accordion|hellScream; ' +
  'arp: trance16th|synthwaveArp|acidSeq|glassArp|cyberPulse|harpGliss|chipArp|kotoArp|lofiKeysArp|dubPingArp; ' +
  'bells: kalimba|cyberChime|tubularBell|glassMarimba|musicBox|vibraphone|handpan|chipBell|celesta|windChime; ' +
  'choir: edmVocalChops|vocalStabs|vocalChops|whisperPad|darkOoh|vocoderDrone|gregorian|formantChoir|angelicAhh|vocoderChords; ' +
  'perc: shakerRim|bongoSync|woodblock|fingerSnap|tambourine|tablaTap|tapeClick|glitchClicks|tribalConga|riserHits|taiko|orchestraHit|scratchHit|laserZap|metalPipe|phonkCowbell|dubSiren|anvilSlam (reserve phonkCowbell for phonk/drift); ' +
  'atmo: rain|subRumble|cyberCity|underwaterSonar|arcticWind|spaceshipHum|forestFloor|fireplace|oceanSurf|hellForge (keep vol 0 / muted for clean electronic tracks). ' +
  'Visual worlds: neon_rain|tunnel_pulse|liquid_plasma|cyber_grid|astral_void|fractal_core|deep_chamber. ' +
  'Animated scenes (mode: "scene"): lofi_room|midnight_drive|orbital_cabin|hellfire_arena.';

const MCP_TOOLS = [
  {
    name: 'list_voices',
    description: 'List the complete canonical menu of valid voices per stem (with labels, style tags, and supported live controls like kickMap, snareMap, hatMap, rateMap, euclidean, breathe, fade, density, customPatterns, polymeter), plus valid scales, progressions, FX ranges, visual scenes/worlds/warps/generators, and presets. Call this before picking unfamiliar voices so apply_vibe/set_stem never reject.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'get_session_state',
    description: 'Read the live VibeStudio synthesizer, mixer, FX, sectionFX, activeFades, recording state, visual, arrangement, playback state, guest watch code, preset list, and full valid voice/scale/world catalog from the connected browser tab.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'apply_vibe',
    description: 'Atomically validate and apply a complete or partial VibeStudio vibe JSON patch. IMPORTANT: stems are FLAT keys inside vibe ({vibe:{drums:{...}, bass:{...}}}) — NEVER nest under a "stems" key! Strict validation: if ANY field is invalid (wrong voice ID, unknown FX key, locked palette, failed GLSL shader), NOTHING is applied and a per-field rejected[] report is returned. Supports stems (voice, vol, mute, density, kickMap, snareMap, hatMap, rateMap, euclidean, breathe), fx, sectionFX ({enabled, filterSweep, densityScale, fxThrow}), palette, visual, and customPatterns ({stem:{enabled, locked, bars:1|2, steps:4-32, notes:[{step, midi, dur, vel, prob, ratchet, drumType?}]}}). Note: omitting customPatterns resets them to {}; use set_stem for small tweaks. Pass immediate:true to skip bar-quantize delay. ' + VOICE_CATALOG_NOTE,
    inputSchema: {
      type: 'object',
      properties: {
        vibe: {
          type: 'object',
          description: 'Partial or full VibeStudio vibe patch (vibeName, conductorNote, bpm 40-300, keyRoot 0-11, scale, progression, longEvolution, swing 0-0.35, sectionFX, stems drums/bass/chords/lead/arp/bells/choir/perc/atmo, fx, palette, visual, customPatterns).'
        },
        immediate: { type: 'boolean', description: 'Apply immediately instead of waiting for the next bar boundary (default false).' }
      },
      required: ['vibe']
    }
  },
  {
    name: 'load_preset',
    description: 'Load one of the 10 built-in curated presets by id or name (midnight_lofi, liquid_jungle [Telemetry Lullaby], polyphia_tribute [Playing Muse], neon_outrun, skyline_edm, concrete_rap, obsidian_darktrap, berlin_bunker, velvet_dnb, orbital_ambient). Handles suspended/half-awake tabs immediately and returns applied/scheduled status.',
    inputSchema: {
      type: 'object',
      properties: {
        preset: { type: 'string', description: 'Preset id or name.' },
        immediate: { type: 'boolean', description: 'Apply immediately instead of waiting for next bar (default false).' }
      },
      required: ['preset']
    }
  },
  {
    name: 'set_stem',
    description: 'Atomically validate and update voice, volume (0-1), mute, solo, density, breathe LFO ({depth: 0-0.9, bars: 0.5-32} or null), Euclidean rhythm on perc/arp ({hits, steps: 2-32, rot?} or null), kickMap/snareMap/hatMap on drums, or rateMap on arp. BREAKDOWN rule (Option B): BREAKDOWN stays drums-out by default; if drums.kickMap/snareMap/hatMap explicitly defines BREAKDOWN, ONLY those mapped pieces play in breakdowns at their mapped rate while unmapped pieces and bass stay out. ' + VOICE_CATALOG_NOTE,
    inputSchema: {
      type: 'object',
      properties: {
        stem: { type: 'string', enum: ['drums', 'bass', 'chords', 'lead', 'arp', 'bells', 'choir', 'perc', 'atmo'] },
        voice: { type: 'string', description: 'Exact voice ID for the chosen stem (call list_voices for exact IDs).' },
        vol: { type: 'number', minimum: 0, maximum: 1 },
        mute: { type: 'boolean' },
        solo: { type: 'boolean' },
        density: { type: 'number', minimum: 0, maximum: 1 },
        kickMap: {
          type: ['object', 'null'],
          description: 'Drums stem only: per-section kick rate map ({GROOVE, BUILD, DROP, BREAKDOWN} -> 2|4|8|16|32|64 or per-bar array). Explicit BREAKDOWN plays kick-only in breakdowns. Pass null to clear.'
        },
        snareMap: {
          type: ['object', 'null'],
          description: 'Drums stem only: per-section snare rate map ({GROOVE, BUILD, DROP, BREAKDOWN} -> 2|4|8|16|32|64 or per-bar array). Fires in active kit tone (metalKit keeps clang); suppresses built-in snare in mapped sections. Pass null to clear.'
        },
        hatMap: {
          type: ['object', 'null'],
          description: 'Drums stem only: per-section hi-hat rate map ({GROOVE, BUILD, DROP, BREAKDOWN} -> 2|4|8|16|32|64 or per-bar array). Suppresses built-in hats in mapped sections. Pass null to clear.'
        },
        rateMap: {
          type: ['object', 'null'],
          description: 'Arp stem only: per-section arp rate map ({GROOVE, BUILD, DROP, BREAKDOWN} -> 2|4|8|16|32|64 or per-bar array). Pass null to clear.'
        },
        euclidean: {
          type: ['object', 'null'],
          description: 'Perc or Arp stem only: Euclidean rhythm { hits: int, steps: 2..32, rot?: int }. Pass null to clear.'
        },
        breathe: {
          type: ['object', 'null'],
          description: 'Any stem: smooth bar-synced volume LFO { depth: 0..0.9, bars: 0.5..32 }. Pass null to clear.'
        }
      },
      required: ['stem']
    }
  },
  {
    name: 'fade_stem',
    description: 'Smoothly fade a stem volume from its current level to targetVol (0-1) over N bars (0.25-32) using a musical cosine curve. Automatically unmutes the stem when fading up unless unmute:false.',
    inputSchema: {
      type: 'object',
      properties: {
        stem: { type: 'string', enum: ['drums', 'bass', 'chords', 'lead', 'arp', 'bells', 'choir', 'perc', 'atmo'] },
        targetVol: { type: 'number', minimum: 0, maximum: 1, description: 'Destination volume (0..1).' },
        bars: { type: 'number', minimum: 0.25, maximum: 32, description: 'Fade duration in bars (default 4).' },
        unmute: { type: 'boolean', description: 'Automatically unmute stem when fading up (default true).' },
        muteAtZero: { type: 'boolean', description: 'Auto-mute stem once fade reaches 0 (default false).' }
      },
      required: ['stem', 'targetVol']
    }
  },
  {
    name: 'set_fx',
    description: 'Atomically validate and update Audio FX Rack channels (filter 0.08-1, resonance, reverb, delay 0-0.85, chorus, phaser, sidechain, overdrive, autoPan, bitcrush, vinyl, rain) and/or non-drum arrangement sectionFX levers ({enabled, filterSweep 0-1, densityScale 0-1, fxThrow 0-1}). Rejects unknown keys or out-of-range values with no silent drops.',
    inputSchema: {
      type: 'object',
      properties: {
        fx: { type: 'object', description: 'Key/value pairs of FX parameters.' },
        sectionFX: { type: 'object', description: 'Optional non-drum arrangement section levers: { enabled, filterSweep, densityScale, fxThrow }.' }
      }
    }
  },
  {
    name: 'set_visuals',
    description: 'Atomically validate and update visuals (mode: scene|procedural|world, scene: lofi_room|midnight_drive|orbital_cabin|hellfire_arena, warp: 0-5, generator: 0-5, world: neon_rain|tunnel_pulse|liquid_plasma|cyber_grid|astral_void|fractal_core|deep_chamber, speed 0.2-2, reactivity 0.2-2, maxBrightness 0.35-1) and/or 4-color palette ({primary, secondary, accent, bg} hex strings). Custom GLSL shaders (visual.customShader) are synchronously compiled & validated BEFORE applying — a compile error rejects atomically and returns the exact GLSL error instead of silently rolling back.',
    inputSchema: {
      type: 'object',
      properties: {
        visual: { type: 'object' },
        palette: { type: 'object' }
      }
    }
  },
  {
    name: 'transport_control',
    description: 'Control playback, arrangement sections (GROOVE, BUILD, DROP, BREAKDOWN), pattern mutation, or offline chaos vibe.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['play', 'pause', 'toggle', 'section', 'mutate', 'chaos'] },
        section: { type: 'string', enum: ['GROOVE', 'BUILD', 'DROP', 'BREAKDOWN'] }
      },
      required: ['action']
    }
  },
  {
    name: 'export_midi',
    description: 'Trigger a multi-track Standard MIDI File (.mid, SMF Type 1, 480 TPQ) download in the connected Aether Studio tab.',
    inputSchema: {
      type: 'object',
      properties: {
        bars: { type: 'number', enum: [4, 8] },
        scope: { type: 'string', enum: ['unmuted', 'all'] }
      }
    }
  },
  {
    name: 'snapshot_to_daw',
    description: 'MIDI -> DAW round-trip step 1: capture the live generated patterns into an isolated offline DAW draft without disturbing live playback. Returns staged stem names and note counts.',
    inputSchema: {
      type: 'object',
      properties: {
        stems: {
          type: 'array',
          items: { type: 'string', enum: ['drums', 'bass', 'chords', 'lead', 'arp', 'bells', 'choir', 'perc'] },
          description: 'Optional subset of stems to snapshot (defaults to all 8 musical stems).'
        },
        bars: { type: 'number', enum: [1, 2], description: 'Optional pattern length override (1 or 2 bars).' },
        openTab: { type: 'boolean', description: 'Whether to open the DAW tab in the browser UI (default true).' }
      }
    }
  },
  {
    name: 'push_daw_to_live',
    description: 'MIDI -> DAW round-trip step 2: push staged DAW draft patterns into live playback as custom patterns (pattern-locked by default so Mutate and Long-Form Evolution will not re-roll them).',
    inputSchema: {
      type: 'object',
      properties: {
        stems: {
          type: 'array',
          items: { type: 'string', enum: ['drums', 'bass', 'chords', 'lead', 'arp', 'bells', 'choir', 'perc'] },
          description: 'Optional subset of draft stems to push (defaults to edited/all staged stems).'
        },
        lock: { type: 'boolean', description: 'Lock pushed stems against Mutate and Long-Form Evolution (default true).' },
        forceAll: { type: 'boolean', description: 'Push all staged stems even if only a subset was edited (default true).' }
      }
    }
  }
];

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '*';
  const allowed = String(env.ALLOWED_ORIGINS || '*').trim();
  let allowOrigin = '*';
  if (allowed !== '*') {
    const list = allowed.split(',').map(s => s.trim()).filter(Boolean);
    allowOrigin = list.includes(origin) ? origin : list[0] || '*';
  } else if (origin && origin !== 'null') {
    allowOrigin = origin;
  }
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Session-Id, Accept',
    'Access-Control-Expose-Headers': 'Mcp-Session-Id',
    'Vary': 'Origin'
  };
}

function jsonResponse(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, headers || {})
  });
}

function extractJsonObject(rawText) {
  if (rawText && typeof rawText === 'object' && !Array.isArray(rawText)) return rawText;
  const cleaned = String(rawText || '').replace(/```json\s*/gi, '').replace(/```/g, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch (e) {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('Model returned non-JSON output.');
  }
}

function sanitizeRoomId(raw) {
  const clean = String(raw || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
  if (!clean) return 'DEFAULT';
  if (clean.startsWith('WATCH-')) return 'VIBE-' + clean.slice(6);
  if (clean.startsWith('GUEST-')) return 'VIBE-' + clean.slice(6);
  return clean;
}

// Isolate-level 2-minute circuit-breaker for overloaded (503/429/timeout) Gemini models
const MODEL_COOLDOWN_MS = 120000;
const modelCooldownUntil = new Map();

function getGeminiWaterfall(env) {
  const list = [
    String(env.GEMINI_MODEL || 'gemini-helium').trim(),
    String(env.GEMINI_MID_MODEL || 'gemini-3.6-flash').trim(),
    String(env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash-lite').trim(),
    'gemini-3.1-flash-lite'
  ].filter(Boolean);
  return Array.from(new Set(list));
}

function thinkingLevelForModel(model) {
  return /helium|^gemini-4|3\.8-flash/i.test(String(model || '')) ? 'low' : 'minimal';
}

function timeoutMsForModel(model, hasImage) {
  const extra = hasImage ? 4000 : 0;
  if (/helium|^gemini-4/i.test(model)) return 12000 + extra;
  if (/3\.6-flash|3\.8-flash/i.test(model)) return 9000 + extra;
  return 7000 + extra;
}

function extractInteractionText(data) {
  if (!data || typeof data !== 'object') return '';
  if (typeof data.output_text === 'string' && data.output_text.trim()) return data.output_text;
  if (Array.isArray(data.steps)) {
    for (let i = data.steps.length - 1; i >= 0; i--) {
      const st = data.steps[i];
      if (!st || !Array.isArray(st.content)) continue;
      const txt = st.content.filter(c => c && c.type === 'text' && typeof c.text === 'string').map(c => c.text).join('\n').trim();
      if (txt) return txt;
    }
  }
  if (Array.isArray(data.outputs)) {
    const txt = data.outputs.filter(o => o && o.type === 'text' && typeof o.text === 'string').map(o => o.text).join('\n').trim();
    if (txt) return txt;
  }
  const candParts = data.candidates?.[0]?.content?.parts;
  if (Array.isArray(candParts)) {
    const txt = candParts.filter(p => p && !p.thought && typeof p.text === 'string').map(p => p.text).join('\n').trim();
    if (txt) return txt;
  }
  return '';
}

async function generateVibeWithAI(promptText, aiGlslEnabled, env, imagePayload, rlStub, mode, currentVibeJson) {
  const sys = aiGlslEnabled
    ? SYSTEM_PROMPT.replace('}}', ',"customShader":"optional WebGL1 GLSL ES 1.00 fragment shader"}}')
    : SYSTEM_PROMPT;

  const hasImage = Boolean(imagePayload && typeof imagePayload.data === 'string' && imagePayload.data.length > 20);
  const isModify = mode === 'modify' && Boolean(currentVibeJson);
  const textPrompt = isModify
    ? `MODIFY MODE — Current VibeStudio track JSON:\n${currentVibeJson}\n\nUser modification request: ${promptText}\n\nPreserve the current track's core musical identity (keyRoot, scale, progression, bpm, voices, palette, visual) EXCEPT for what is needed to fulfill the user's modification request. Return the complete updated VibeStudio JSON object (adjust vibeName slightly if helpful). Return ONLY raw JSON.`
    : `Generate a VibeStudio JSON vibe for: ${promptText}. Return ONLY raw JSON.`;
  const imgTextPrompt = isModify
    ? `MODIFY MODE — Current VibeStudio track JSON:\n${currentVibeJson}\n\nAnalyze this image and modify the current track to reflect its mood/colors/atmosphere while keeping the track's core musical structure where appropriate. Additional guidance: ${promptText || 'Blend the image mood into the current track.'}\nReturn the complete updated VibeStudio JSON object. Return ONLY raw JSON.`
    : `Analyze this image's mood, colors, lighting, and atmosphere, and compose a cohesive VibeStudio 9-stem track + 4-color palette + matching visual that brings this image to life. Return ONLY raw JSON. Additional user guidance: ${promptText || 'Match the image aesthetic naturally.'}`;

  // 1. Primary Waterfall: Gemini Helium (low thinking, 12s cap) -> Gemini 3.6 Flash (minimal, 9s cap)
  //    -> Gemini 3.5 Flash-Lite -> Gemini 3.1 Flash-Lite (with 2-min 503/timeout cooldown)
  const startedAt = Date.now();
  let geminiErr = null;
  const tierNotes = [];
  if (env.GEMINI_API_KEY) {
    const models = getGeminiWaterfall(env);
    const inputPayload = hasImage
      ? [
          { type: 'image', data: imagePayload.data, mime_type: imagePayload.mimeType || 'image/jpeg' },
          { type: 'text', text: imgTextPrompt }
        ]
      : textPrompt;

    const nowMs = Date.now();
    let candidateModels = models.filter(m => {
      const until = modelCooldownUntil.get(m) || 0;
      if (until > nowMs) {
        tierNotes.push(`${m}: skipped (503/timeout cooldown ${Math.ceil((until - nowMs) / 1000)}s)`);
        return false;
      }
      return true;
    });
    // If every Gemini tier is on cooldown, still try the one closest to recovery (critical for multimodal)
    if (!candidateModels.length && models.length) {
      const earliest = [...models].sort((a, b) => (modelCooldownUntil.get(a) || 0) - (modelCooldownUntil.get(b) || 0))[0];
      candidateModels = [earliest];
    }

    for (const model of candidateModels) {
      const timeoutMs = timeoutMsForModel(model, hasImage);
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort('timeout'), timeoutMs);
      try {
        const res = await fetch('https://generativelanguage.googleapis.com/v1/interactions', {
          method: 'POST',
          signal: ac.signal,
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': env.GEMINI_API_KEY,
            'Api-Revision': '2026-05-20'
          },
          body: JSON.stringify({
            model,
            store: false,
            system_instruction: sys,
            input: inputPayload,
            generation_config: {
              thinking_level: thinkingLevelForModel(model),
              max_output_tokens: aiGlslEnabled ? 1800 : 950
            }
          })
        });
        clearTimeout(timer);
        if (!res.ok) {
          const detail = (await res.text().catch(() => '')).slice(0, 140);
          if (res.status === 503 || res.status === 429) {
            const until = Date.now() + MODEL_COOLDOWN_MS;
            modelCooldownUntil.set(model, until);
            if (rlStub) rlStub.fetch('https://internal/cooldown', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, until }) }).catch(() => {});
          }
          throw new Error(`Gemini (${model}) HTTP ${res.status}${detail ? ': ' + detail : ''}`);
        }
        const data = await res.json();
        const raw = extractInteractionText(data);
        const parsed = extractJsonObject(raw);
        if (!aiGlslEnabled && parsed.visual) parsed.visual.customShader = '';
        if (modelCooldownUntil.has(model)) {
          modelCooldownUntil.delete(model);
          if (rlStub) rlStub.fetch('https://internal/cooldown', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, until: 0 }) }).catch(() => {});
        }
        return { vibe: parsed, engine: `gemini:${model}`, multimodal: hasImage, tierNotes, latencyMs: Date.now() - startedAt };
      } catch (err) {
        clearTimeout(timer);
        const isTimeout = Boolean(ac.signal.aborted || (err && (err.name === 'AbortError' || err.name === 'TimeoutError')));
        if (isTimeout) {
          const until = Date.now() + MODEL_COOLDOWN_MS;
          modelCooldownUntil.set(model, until);
          if (rlStub) rlStub.fetch('https://internal/cooldown', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, until }) }).catch(() => {});
          geminiErr = new Error(`Gemini (${model}) timed out after ${Math.round(timeoutMs / 1000)}s`);
        } else {
          geminiErr = err;
        }
        tierNotes.push(`${model}: ${(geminiErr && geminiErr.message) ? geminiErr.message.slice(0, 90) : 'failed'}`);
      }
    }
  }

  if (hasImage) {
    throw new Error(
      geminiErr
        ? `Image-to-Vibe failed on Gemini tiers (${geminiErr.message}). Try again shortly or add your own free Gemini Helium BYOK key in Settings.`
        : 'Image-to-Vibe requires a Gemini API key (either set GEMINI_API_KEY on the Worker or paste your own free Google AI Studio key in Settings → Gemini BYOK).'
    );
  }

  // 2. Fallback (or primary when no Gemini secret set): Built-in Cloudflare Workers AI
  if (!env.AI) {
    throw geminiErr || new Error('Neither GEMINI_API_KEY nor Cloudflare Workers AI binding is configured.');
  }
  const model = env.WORKERS_AI_MODEL || '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
  const result = await env.AI.run(model, {
    messages: [
      { role: 'system', content: sys },
      { role: 'user', content: textPrompt }
    ],
    response_format: { type: 'json_object' },
    max_tokens: 1100,
    temperature: 0.8
  });
  const raw = typeof result === 'string' ? result : (result?.response ?? result?.choices?.[0]?.message?.content ?? result);
  const parsed = extractJsonObject(raw);
  if (!aiGlslEnabled && parsed.visual) parsed.visual.customShader = '';
  return { vibe: parsed, engine: `workers-ai:${model}`, fallbackFromGemini: Boolean(geminiErr), tierNotes, latencyMs: Date.now() - startedAt };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    // 1. Health & Capability Check
    if (url.pathname === '/' || url.pathname === '/health') {
      const waterfall = env.GEMINI_API_KEY
        ? [...getGeminiWaterfall(env).map(m => `gemini:${m}`), `workers-ai:${env.WORKERS_AI_MODEL || '@cf/meta/llama-3.3-70b-instruct-fp8-fast'}`]
        : [env.AI ? `workers-ai:${env.WORKERS_AI_MODEL || '@cf/meta/llama-3.3-70b-instruct-fp8-fast'}` : 'none'];
      return jsonResponse({
        ok: true,
        service: 'aether-studio-relay',
        version: '2.9.2',
        aiEngine: env.GEMINI_API_KEY ? `gemini:${env.GEMINI_MODEL || 'gemini-helium'}` : (env.AI ? 'workers-ai' : 'none'),
        aiWaterfall: waterfall,
        multimodal: Boolean(env.GEMINI_API_KEY),
        guestRooms: true,
        mcp: true
      }, 200, cors);
    }

    // 2. Zero-Key In-App AI Conductor Endpoint (supports text + optional base64 Image-to-Vibe)
    if (url.pathname === '/api/vibe' && request.method === 'POST') {
      try {
        const body = await request.json().catch(() => ({}));
        const prompt = String(body.prompt || '').trim().slice(0, 600);
        const aiGlslEnabled = Boolean(body.aiGlslEnabled);
        let mode = body.mode === 'modify' ? 'modify' : 'new';
        let currentVibeJson = '';
        if (mode === 'modify' && body.currentVibe && typeof body.currentVibe === 'object') {
          try {
            currentVibeJson = JSON.stringify(body.currentVibe).slice(0, 4000);
          } catch (e) {
            currentVibeJson = '';
          }
        }
        if (mode === 'modify' && !currentVibeJson) mode = 'new';
        let imagePayload = null;
        if (body.image && typeof body.image === 'object' && typeof body.image.data === 'string') {
          const mime = String(body.image.mimeType || 'image/jpeg').toLowerCase();
          if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
            return jsonResponse({ error: 'Unsupported image format. Use JPEG, PNG, or WebP.' }, 400, cors);
          }
          if (body.image.data.length > 2200000) {
            return jsonResponse({ error: 'Image too large after encoding. Please pick a smaller image.' }, 413, cors);
          }
          imagePayload = { mimeType: mime, data: body.image.data };
        }
        if (!prompt && !imagePayload) return jsonResponse({ error: 'Prompt or image is required.' }, 400, cors);

        const ip = request.headers.get('CF-Connecting-IP') || 'local';
        const limit = Math.max(5, parseInt(env.DAILY_IP_LIMIT || '30', 10) || 30);
        const rlStub = env.ROOMS.get(env.ROOMS.idFromName('RATE_LIMIT_GLOBAL'));
        const rlRes = await rlStub.fetch('https://internal/ratelimit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ip, limit })
        });
        const rl = await rlRes.json();
        if (!rl.allowed) {
          return jsonResponse({
            error: `Daily free Cloud AI limit (${limit}/day) reached. Use offline ⚡ Chaos or add your own key in Settings.`,
            remaining: 0
          }, 429, cors);
        }
        // Seed isolate cooldown map from shared SQLite Durable Object state (zero extra hop)
        if (rl.cooldowns && typeof rl.cooldowns === 'object') {
          const nowSeed = Date.now();
          for (const [m, until] of Object.entries(rl.cooldowns)) {
            if (Number(until) > nowSeed) modelCooldownUntil.set(m, Math.max(modelCooldownUntil.get(m) || 0, Number(until)));
          }
        }

        const out = await generateVibeWithAI(prompt, aiGlslEnabled, env, imagePayload, rlStub, mode, currentVibeJson);
        return jsonResponse({
          vibe: out.vibe,
          mode,
          engine: out.engine,
          latencyMs: out.latencyMs || 0,
          multimodal: Boolean(out.multimodal),
          fallbackFromGemini: Boolean(out.fallbackFromGemini),
          tierNotes: out.tierNotes || [],
          remaining: rl.remaining
        }, 200, cors);
      } catch (err) {
        return jsonResponse({ error: (err && err.message) || 'AI generation failed' }, 500, cors);
      }
    }

    // 3. Browser Tab WebSocket Endpoint: /ws/:room (?role=host|guest; WATCH-XXXX forces guest)
    if (url.pathname.startsWith('/ws/')) {
      const rawRoom = url.pathname.slice(4);
      const forceGuest = /^(WATCH|GUEST)-/i.test(rawRoom) || url.searchParams.get('role') === 'guest';
      const room = sanitizeRoomId(rawRoom);
      const stub = env.ROOMS.get(env.ROOMS.idFromName('ROOM:' + room));
      const fwdUrl = new URL(request.url);
      if (forceGuest) fwdUrl.searchParams.set('role', 'guest');
      return stub.fetch(new Request(fwdUrl.toString(), request));
    }

    // 4. Room Status Endpoint: /room/:room/status
    if (url.pathname.startsWith('/room/') && url.pathname.endsWith('/status')) {
      const room = sanitizeRoomId(url.pathname.slice(6, -7));
      const stub = env.ROOMS.get(env.ROOMS.idFromName('ROOM:' + room));
      const res = await stub.fetch('https://internal/status');
      const data = await res.json();
      return jsonResponse(data, 200, cors);
    }

    // 5. Remote MCP Streamable HTTP Endpoint: /mcp?room=VIBE-XXXX or /mcp/:room
    if (url.pathname === '/mcp' || url.pathname.startsWith('/mcp/')) {
      const roomFromPath = url.pathname.startsWith('/mcp/') ? url.pathname.slice(5) : '';
      const rawRoom = url.searchParams.get('room') || roomFromPath;
      if (/^(WATCH|GUEST)-/i.test(String(rawRoom || ''))) {
        return jsonResponse({ error: 'WATCH-/GUEST- codes are view-only and cannot execute MCP controls.' }, 403, cors);
      }
      const room = sanitizeRoomId(rawRoom);
      if (request.method === 'GET') {
        return jsonResponse({
          protocol: 'mcp-streamable-http',
          server: 'aether-studio-mcp',
          version: '2.9.1',
          room,
          endpoint: `${url.origin}/mcp?room=${room}`,
          tools: MCP_TOOLS.map(t => t.name)
        }, 200, cors);
      }
      if (request.method === 'POST') {
        const stub = env.ROOMS.get(env.ROOMS.idFromName('ROOM:' + room));
        const res = await stub.fetch('https://internal/mcp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: await request.text()
        });
        const text = await res.text();
        return new Response(text, {
          status: res.status,
          headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, cors)
        });
      }
    }

    return jsonResponse({ error: 'Not found' }, 404, cors);
  }
};

// =========================================================================
// SQLITE-BACKED DURABLE OBJECT: ROOM WEBSOCKET BRIDGE + GUEST FANOUT + RATE LIMITER
// =========================================================================
export class AetherRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.pending = new Map();
    this.lastSyncPayload = null;
    this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS rate_limits (
          ip TEXT NOT NULL,
          day TEXT NOT NULL,
          count INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (ip, day)
        );
        CREATE TABLE IF NOT EXISTS model_cooldowns (
          model TEXT PRIMARY KEY,
          until INTEGER NOT NULL
        );
      `);
    });
  }

  getSocketMeta(ws) {
    try { return ws.deserializeAttachment() || {}; } catch (e) { return {}; }
  }

  notifyGuestCount() {
    const sockets = this.ctx.getWebSockets();
    let guests = 0;
    const hosts = [];
    for (const s of sockets) {
      const m = this.getSocketMeta(s);
      if (m.role === 'guest') guests++;
      else hosts.push(s);
    }
    const payload = JSON.stringify({ type: 'guest_count', count: guests });
    for (const h of hosts) {
      try { h.send(payload); } catch (e) {}
    }
  }

  async fetch(request) {
    const url = new URL(request.url);

    // Shared-edge Gemini model 503/timeout cooldown writer
    if (url.pathname === '/cooldown' && request.method === 'POST') {
      const { model, until } = await request.json().catch(() => ({}));
      const cleanModel = String(model || '').trim().slice(0, 80);
      if (cleanModel) {
        if (Number(until) > Date.now()) {
          this.ctx.storage.sql.exec(
            'INSERT INTO model_cooldowns (model, until) VALUES (?, ?) ON CONFLICT(model) DO UPDATE SET until = excluded.until',
            cleanModel, Math.round(Number(until))
          );
        } else {
          this.ctx.storage.sql.exec('DELETE FROM model_cooldowns WHERE model = ?', cleanModel);
        }
      }
      return jsonResponse({ ok: true }, 200);
    }

    // Rate-limit counter + active shared model cooldowns (SQLite persisted)
    if (url.pathname === '/ratelimit' && request.method === 'POST') {
      const { ip, limit } = await request.json();
      const day = new Date().toISOString().slice(0, 10);
      const nowMs = Date.now();
      const cooldownRows = [...this.ctx.storage.sql.exec(
        'SELECT model, until FROM model_cooldowns WHERE until > ?', nowMs
      )];
      const cooldowns = {};
      for (const r of cooldownRows) cooldowns[r.model] = Number(r.until);
      const rows = [...this.ctx.storage.sql.exec(
        'SELECT count FROM rate_limits WHERE ip = ? AND day = ?', ip, day
      )];
      const cur = rows.length ? Number(rows[0].count) : 0;
      if (cur >= limit) {
        return jsonResponse({ allowed: false, remaining: 0, cooldowns }, 200);
      }
      this.ctx.storage.sql.exec(
        'INSERT INTO rate_limits (ip, day, count) VALUES (?, ?, 1) ON CONFLICT(ip, day) DO UPDATE SET count = count + 1',
        ip, day
      );
      return jsonResponse({ allowed: true, remaining: Math.max(0, limit - (cur + 1)), cooldowns }, 200);
    }

    // Room WebSocket connection status
    if (url.pathname === '/status') {
      const sockets = this.ctx.getWebSockets();
      let hostClients = 0, guestClients = 0;
      for (const s of sockets) {
        if (this.getSocketMeta(s).role === 'guest') guestClients++;
        else hostClients++;
      }
      return jsonResponse({ connectedClients: sockets.length, hostClients, guestClients }, 200);
    }

    // Browser Tab WebSocket upgrade
    if (request.headers.get('Upgrade') === 'websocket') {
      const role = url.searchParams.get('role') === 'guest' ? 'guest' : 'host';
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      try { server.serializeAttachment({ role, lastSeen: Date.now() }); } catch (e) {}
      try {
        server.send(JSON.stringify({ type: 'welcome', connected: true, role }));
        if (role === 'guest' && this.lastSyncPayload) {
          server.send(this.lastSyncPayload);
        }
      } catch (e) {}
      this.notifyGuestCount();
      return new Response(null, { status: 101, webSocket: client });
    }

    // MCP JSON-RPC 2.0 handler
    if (url.pathname === '/mcp' && request.method === 'POST') {
      let rpc;
      try {
        rpc = await request.json();
      } catch (e) {
        return jsonResponse({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400);
      }

      const id = rpc.id !== undefined ? rpc.id : null;
      const method = rpc.method;

      if (method === 'notifications/initialized') {
        return new Response(null, { status: 202 });
      }
      if (method === 'ping') {
        return jsonResponse({ jsonrpc: '2.0', id, result: {} }, 200);
      }
      if (method === 'initialize') {
        return jsonResponse({
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2025-03-26',
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: 'aether-studio-mcp', version: '2.9.1' },
            instructions:
              'You are connected to a live VibeStudio browser synthesizer. Call list_voices (includes full producerGuide & voice IDs) and get_session_state first. ' +
              'ALL mutation tools validate atomically and return appliedFields/rejected — if rejected is non-empty, NOTHING was applied; fix and resend. Bar-quantized swaps return the old vibe name immediately; wait 5-15s and verify with get_session_state (or pass immediate:true). ' +
              'PRODUCER PLAYBOOK — ' +
              'MIX & GAIN: Run 4-7 stems active (up to 8 for dense metal/EDM; all 9 = mud unless disciplined; sparse is a sound). Proven vols: drums 0.8-0.95 (0.66-0.74 bg), bass 0.85-1.0, chords 0.3-0.6, lead 0.5-0.8, arp 0.4-1.0, bells 0.1-0.45, choir 0.25-0.5, perc 0.2-0.5, atmo 0.3-0.5 (keep atmo/vinyl/rain 0 for clean club/EDM/rap). Mud = chords+choir+atmo all >0.5 with reverb >0.6. Punch = bass ~1.0, sidechain 0.4-0.6, filter 0.55-0.7. ' +
              'VOICES & FX: Go-to pairings: metalKit+djentBass (tech-metal), metalKit+chainsawBass+argentChug+hellScream+anvilSlam+hellForge (Argent DOOM metal, 120-165 BPM, hellfire_arena), phonk+clippedPhonk808 (dark phonk), berlinRumble+rollingTrance (techno), boomBap+uprightBass+rhodes (lofi), festivalEDM+offbeatEDM+supersaw+edmVocalChops (EDM), dnbBreak+reese+lofiKeysArp (liquid DnB), techno909+fmBass+tapeBrass+vocoderChords (synthwave), oneDrop+dubSub+reggaeSkank+melodica+dubSiren (reggae/dub, 74-86 BPM, swing 0.12-0.18, delay 0.45-0.65), cumbiaKit+tubaOompah+accordion (cumbia/norteño, 90-108 BPM) or dembowKit+nylonPluck+bongoSync (reggaeton), rhodes+angelicAhh+handpan+oceanSurf/fireplace (ambient). tubularBell is quiet (0.08-0.2 seasoning); orchestraHit is loud (accent, not bed); phonkCowbell strictly for phonk/drift; acidSeq & synthGuitar cut hard (density 0.5-0.8); slow/floating vibes use rhodes (never futureSwell). Dirt that breathes: overdrive 0.55-0.72 + bitcrush 0.22-0.28 + filter ~0.6 (OD+bitcrush both >0.7 eats bass). Haze: reverb 0.55-0.68 + delay 0.3-0.55. Phaser 0.5-0.62 smears unison hits into a phasey wash deliberately. ' +
              'MOVEMENT: Swing 0-0.02 metal/techno, 0.05-0.06 phonk/lofi, up to 0.18 funk (metal never swings). kickMap/snareMap/hatMap (drums) and rateMap (arp) map {GROOVE,BUILD,DROP,BREAKDOWN}->2|4|8|16|32|64 or per-bar arrays; BREAKDOWN is drums-out unless a piece is explicitly mapped there (plays only mapped pieces). Combine kickMap:32 + snareMap:32 for native unison blast beats, or hatMap:{BUILD:16} for rolls. Euclidean on perc/arp: start {3,8} or {5,16}. breathe {depth:0.2-0.35, bars:8-16} on bells/chords/atmo for slow swells. sectionFX {filterSweep:0.7-0.8, densityScale:0.65-0.75, fxThrow:0.7-0.8} makes drumless/ambient vibes build & drop. Prefer fade_stem (4-8 bars) over hard cuts. transport_control "section" restarts the named section. ' +
              'DAW customPatterns: Default to the generator (sections, kit maps, unison blast beats & evolution live there). Hand-write customPatterns when needed (polymeter steps 4-32, exact motifs, prob/ratchets) and set locked:true so mutate/longEvolution will not re-roll them. Note: a drums customPattern replaces the generated drum block (ignores sections & kit maps); max 2 bars (32 steps). ' +
              'ROOKIE MISTAKES TO AVOID: (1) Stems are FLAT keys inside {vibe:{drums:..., bass:...}} — NEVER nest under a "stems" key. (2) Any apply_vibe omitting customPatterns resets them to {} — re-include them or use set_stem. (3) Match visual scene to genre (lofi_room, midnight_drive, orbital_cabin, hellfire_arena) or worlds (neon_rain, fractal_core, etc.) with 4-hex dark-bg palette. (4) NEVER call export_midi unless the user explicitly asks. (5) Respect user-locked stems/patterns and protected presets; jam like a producer (1-2 deliberate changes at a time, let bars play out).'
          }
        }, 200);
      }
      if (method === 'tools/list') {
        return jsonResponse({
          jsonrpc: '2.0',
          id,
          result: { tools: MCP_TOOLS }
        }, 200);
      }
      if (method === 'tools/call') {
        const params = rpc.params || {};
        const toolName = params.name;
        const args = params.arguments || {};
        const hostSockets = this.ctx.getWebSockets().filter(s => this.getSocketMeta(s).role !== 'guest');
        if (!hostSockets.length) {
          return jsonResponse({
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: 'No host VibeStudio browser tab is currently connected to this room code. Open VibeStudio, click "Connect AI", and make sure Live MCP Bridge is toggled ON.' }]
            }
          }, 200);
        }

        try {
          const reply = await this.dispatchWithFallback(hostSockets, toolName, args);
          const isToolReject = Boolean(reply.error) || Boolean(reply.data && reply.data.applied === false);
          return jsonResponse({
            jsonrpc: '2.0',
            id,
            result: {
              isError: isToolReject,
              content: [{ type: 'text', text: typeof reply.data === 'string' ? reply.data : JSON.stringify(reply.error ? { error: reply.error } : reply.data, null, 2) }]
            }
          }, 200);
        } catch (err) {
          return jsonResponse({
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: (err && err.message) || 'Browser tab did not respond in time.' }]
            }
          }, 200);
        }
      }

      return jsonResponse({
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: 'Method not found: ' + method }
      }, 200);
    }

    return jsonResponse({ error: 'Not found' }, 404);
  }

  async dispatchWithFallback(sockets, tool, args) {
    const now = Date.now();
    const fresh = [];
    for (const ws of sockets) {
      const meta = this.getSocketMeta(ws);
      if (meta.role === 'guest') continue;
      const lastSeen = meta.lastSeen || 0;
      if (lastSeen && now - lastSeen > 75000) {
        try { ws.close(1001, 'stale'); } catch (e) {}
        continue;
      }
      fresh.push(ws);
    }
    if (!fresh.length) {
      throw new Error('All host VibeStudio browser tab connections were stale and pruned. Please ensure the tab is open.');
    }
    let lastErr = null;
    for (let i = fresh.length - 1; i >= 0; i--) {
      try {
        return await this.dispatchToBrowser(fresh[i], tool, args);
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('Timed out waiting for VibeStudio browser tab.');
  }

  dispatchToBrowser(ws, tool, args) {
    const reqId = 'req_' + Math.random().toString(36).slice(2) + '_' + Date.now();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(reqId);
        reject(new Error('Timed out waiting for VibeStudio browser tab.'));
      }, 8000);
      this.pending.set(reqId, { resolve, reject, timer });
      try {
        ws.send(JSON.stringify({ type: 'tool_call', id: reqId, tool, args }));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(reqId);
        reject(err);
      }
    });
  }

  async webSocketMessage(ws, message) {
    try {
      const meta = this.getSocketMeta(ws);
      const role = meta.role === 'guest' ? 'guest' : 'host';
      try { ws.serializeAttachment({ role, lastSeen: Date.now() }); } catch (e) {}
      const rawText = typeof message === 'string' ? message : new TextDecoder().decode(message);
      const msg = JSON.parse(rawText);
      if (msg.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        return;
      }
      // Guests are strictly view-only: ignore any non-ping message from guest sockets
      if (role === 'guest') return;

      if (msg.type === 'state_sync') {
        this.lastSyncPayload = rawText;
        for (const s of this.ctx.getWebSockets()) {
          if (this.getSocketMeta(s).role === 'guest') {
            try { s.send(rawText); } catch (e) {}
          }
        }
        return;
      }
      if (msg.type === 'tool_result' && msg.id && this.pending.has(msg.id)) {
        const entry = this.pending.get(msg.id);
        clearTimeout(entry.timer);
        this.pending.delete(msg.id);
        entry.resolve(msg);
      }
    } catch (e) {}
  }

  async webSocketClose(ws) {
    try { ws.close(); } catch (e) {}
    this.notifyGuestCount();
  }
}
