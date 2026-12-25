// =========================================================================
// AETHER STUDIO CLOUDFLARE WORKER — ZERO-KEY AI CONDUCTOR + REMOTE MCP RELAY
// Free-tier eligible: Workers AI + SQLite-backed Durable Objects
// =========================================================================

const SYSTEM_PROMPT = `You are VibeStudio v2.7.0 AI Conductor. Return ONLY valid JSON (no markdown, no explanation) matching:
{"vibeName":"short title","conductorNote":"1-line note","bpm":40-300,"keyRoot":0-11,"scale":"minor"|"dorian"|"phrygian"|"harmonic_minor"|"melodic_minor"|"lydian"|"mixolydian"|"pentatonic"|"major","progression":"auto"|"anthemic_minor"|"melodic_house"|"emotional_edm"|"berlin_hypnotic"|"festival_drop"|"future_lift"|"andalusian"|"progressive_afterlife"|"euphoric_uplift"|"dark_acid"|"deep_liquid"|"synthwave_drive","swing":0-0.25,
"drums":{"voice":"lofi"|"techno909"|"festivalEDM"|"berlinRumble"|"melodicHouse"|"trapFuture"|"phonk"|"dnbBreak"|"industrial"|"ukGarage"|"metalKit"|"breakcore"|"boomBap"|"brushKit"|"dembowKit","vol":0-1,"mute":false},
"bass":{"voice":"sub808"|"reese"|"offbeatEDM"|"rollingTrance"|"acid303"|"neuroGrowl"|"synthwavePluck"|"clippedPhonk808"|"djentBass"|"slapBass"|"slide808"|"pureSub"|"wobbleBass"|"uprightBass","vol":0-1,"mute":false},
"chords":{"voice":"rhodes"|"supersaw"|"tranceGate"|"futureSwell"|"darkDrone"|"dubStab"|"houseOrgan"|"tapeBrass"|"grandPiano"|"trancePiano"|"nylonPluck"|"stringSection"|"strumGuitar","vol":0-1,"mute":false},
"lead":{"voice":"flute"|"talkboxLead"|"acidLead"|"retroSquare"|"karplusPluck"|"chiptune"|"synthGuitar"|"supersawLead"|"saxLead"|"theremin"|"nylonLead"|"grandPiano"|"vocalLead","vol":0-1,"mute":false,"density":0.2-0.85},
"arp":{"voice":"trance16th"|"synthwaveArp"|"acidSeq"|"glassArp"|"cyberPulse"|"harpGliss","vol":0-1,"mute":false,"density":0.3-0.85},
"bells":{"voice":"kalimba"|"cyberChime"|"tubularBell"|"glassMarimba"|"musicBox"|"vibraphone","vol":0-1,"mute":false},
"choir":{"voice":"edmVocalChops"|"vocalStabs"|"vocalChops"|"whisperPad"|"darkOoh"|"vocoderDrone"|"gregorian"|"formantChoir","vol":0-1,"mute":false},
"perc":{"voice":"shakerRim"|"phonkCowbell"|"glitchClicks"|"tribalConga"|"riserHits"|"taiko"|"orchestraHit"|"scratchHit","vol":0-1,"mute":false,"density":0.3-0.8},
"atmo":{"voice":"rain"|"subRumble"|"cyberCity"|"underwaterSonar"|"arcticWind"|"spaceshipHum"|"forestFloor","vol":0,"mute":true},
"fx":{"filter":0.3-0.95,"resonance":0-0.6,"reverb":0.2-0.9,"delay":0.1-0.7,"chorus":0-0.8,"phaser":0-0.8,"sidechain":0-0.85,"overdrive":0-0.7,"autoPan":0-0.7,"bitcrush":0-0.4,"vinyl":0,"rain":0},
"palette":{"primary":"#hex","secondary":"#hex","accent":"#hex","bg":"#05060b"},
"visual":{"mode":"scene"|"procedural"|"world","scene":"lofi_room"|"midnight_drive"|"orbital_cabin","warp":0-5,"generator":0-5,"speed":0.4-1.4,"reactivity":0.7-1.4}}`;

const VOICE_CATALOG_NOTE =
  'Valid scales: minor|dorian|phrygian|lydian|mixolydian|harmonic_minor|melodic_minor|pentatonic|major. ' +
  'Valid progressions: auto|anthemic_minor|melodic_house|emotional_edm|berlin_hypnotic|festival_drop|future_lift|andalusian|progressive_afterlife|euphoric_uplift|dark_acid|deep_liquid|synthwave_drive (or custom degree array like [0,5,3,4]). ' +
  'Voices by stem — drums: lofi|techno909|festivalEDM|berlinRumble|melodicHouse|trapFuture|phonk|dnbBreak|industrial|ukGarage|metalKit|breakcore|boomBap|brushKit|dembowKit; ' +
  'bass: sub808|reese|offbeatEDM|rollingTrance|acid303|neuroGrowl|synthwavePluck|clippedPhonk808|djentBass|slapBass|slide808|pureSub|wobbleBass|uprightBass; ' +
  'chords: rhodes|supersaw|tranceGate|futureSwell|darkDrone|dubStab|houseOrgan|tapeBrass|grandPiano|trancePiano|nylonPluck|stringSection|strumGuitar; ' +
  'lead: flute|talkboxLead|acidLead|retroSquare|karplusPluck|chiptune|synthGuitar|supersawLead|saxLead|theremin|nylonLead|grandPiano|vocalLead; ' +
  'arp: trance16th|synthwaveArp|acidSeq|glassArp|cyberPulse|harpGliss; ' +
  'bells: kalimba|cyberChime|tubularBell|glassMarimba|musicBox|vibraphone; ' +
  'choir: edmVocalChops|vocalStabs|vocalChops|whisperPad|darkOoh|vocoderDrone|gregorian|formantChoir; ' +
  'perc: shakerRim|phonkCowbell|glitchClicks|tribalConga|riserHits|taiko|orchestraHit|scratchHit; ' +
  'atmo: rain|subRumble|cyberCity|underwaterSonar|arcticWind|spaceshipHum|forestFloor (keep vol 0 / muted for clean electronic tracks). ' +
  'Visual worlds: neon_rain|tunnel_pulse|liquid_plasma|cyber_grid|astral_void|fractal_core|deep_chamber. ' +
  'Animated scenes (mode: "scene"): lofi_room|midnight_drive|orbital_cabin.';

const MCP_TOOLS = [
  {
    name: 'get_session_state',
    description: 'Read the live Aether Studio synthesizer, mixer, FX, visual, arrangement, playback state, preset list, and full valid voice/scale/world catalog from the connected browser tab.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'apply_vibe',
    description: 'Apply a complete or partial Aether Studio vibe JSON patch to the live tab with smooth disposable track-bus crossfade. TIMING: while playing, the patch lands on the next bar-quantized swap and the result echoes the PRE-swap vibe name — wait ~5-10 seconds, then confirm with get_session_state before reporting what changed or re-applying. ' + VOICE_CATALOG_NOTE,
    inputSchema: {
      type: 'object',
      properties: {
        vibe: {
          type: 'object',
          description: 'Partial or full Aether vibe patch (vibeName, conductorNote, bpm 40-300, keyRoot 0-11, scale, progression, longEvolution boolean, swing 0-0.35, stems drums/bass/chords/lead/arp/bells/choir/perc/atmo, fx, palette {primary,secondary,accent,bg}, visual {mode: scene|procedural|world, scene: lofi_room|midnight_drive|orbital_cabin, warp 0-5, generator 0-5, world, speed, reactivity}).'
        }
      },
      required: ['vibe']
    }
  },
  {
    name: 'load_preset',
    description: 'Load one of the 10 built-in curated presets by id or name (midnight_lofi, warehouse_techno, dark_phonk, liquid_jungle, acid_dungeon, cybernetic_ambient, ukg_2step, polyphia_tribute, festival_anthem, sub_cathedral).',
    inputSchema: {
      type: 'object',
      properties: {
        preset: { type: 'string', description: 'Preset id or name.' }
      },
      required: ['preset']
    }
  },
  {
    name: 'set_stem',
    description: 'Update voice, volume (0-1), mute, solo, or density on one of the 9 synth stems. For the drums stem you may also pass kickMap: {GROOVE|BUILD|DROP|BREAKDOWN: 2|4|8|16|32|64 or an array of those rates per bar} — sets the kick rate per section live on ANY drum kit (preserving that kit\'s own kick tone; metalKit keeps its built-in default DROP [32,16,32,8] when unset; other kits fall back to built-in kicks for unnamed sections). Pass kickMap: null or {} to clear. For the arp stem you may pass rateMap in the same shape on any arp voice (pass null or {} to clear back to legacy voice rates). ' + VOICE_CATALOG_NOTE,
    inputSchema: {
      type: 'object',
      properties: {
        stem: { type: 'string', enum: ['drums', 'bass', 'chords', 'lead', 'arp', 'bells', 'choir', 'perc', 'atmo'] },
        voice: { type: 'string', description: 'Exact voice ID for the chosen stem (see description).' },
        vol: { type: 'number', minimum: 0, maximum: 1 },
        mute: { type: 'boolean' },
        solo: { type: 'boolean' },
        density: { type: 'number', minimum: 0, maximum: 1 },
        kickMap: {
          type: ['object', 'null'],
          description: 'Drums stem only: per-section kick rate map ({GROOVE, BUILD, DROP, BREAKDOWN} -> 2|4|8|16|32|64 or per-bar array of rates). Pass null or {} to clear.'
        },
        rateMap: {
          type: ['object', 'null'],
          description: 'Arp stem only: per-section arp rate map ({GROOVE, BUILD, DROP, BREAKDOWN} -> 2|4|8|16|32|64 or per-bar array of rates). Pass null or {} to clear.'
        }
      },
      required: ['stem']
    }
  },
  {
    name: 'set_fx',
    description: 'Update one or more Audio FX Rack channels: filter (0.08-1), resonance (0-1), reverb (0-1), delay (0-0.85), chorus (0-1), phaser (0-1), sidechain (0-1), overdrive (0-1), autoPan (0-1), bitcrush (0-1), vinyl (0-1), rain (0-1). Keep rain and vinyl at 0 for clean electronic tracks.',
    inputSchema: {
      type: 'object',
      properties: {
        fx: { type: 'object', description: 'Key/value pairs of FX parameters.' }
      },
      required: ['fx']
    }
  },
  {
    name: 'set_visuals',
    description: 'Update visuals (mode: scene|procedural|world, scene: lofi_room|midnight_drive|orbital_cabin, warp: 0-5 [Polar Tunnel, Kaleidoscope, Liquid Ripple, Hyperbolic Fold, Orbital Spiral, Retro Perspective], generator: 0-5 [Plasma Waves, Liquid Rings, Neon Grid, Tunnel Orbs, Aurora Ribbons, Fractal Interference], world: neon_rain|tunnel_pulse|liquid_plasma|cyber_grid|astral_void|fractal_core|deep_chamber, speed 0.2-2, reactivity 0.2-2, maxBrightness 0.35-1) and/or 4-color palette ({primary, secondary, accent, bg} hex strings). Also accepts visual.customShader: a full GLSL ES 1.00 fragment shader (must declare precision and the standard uniforms u_res, u_time, u_sub, u_mid, u_high, u_kick, u_bright, u_speed, u_react, u_c1, u_c2, u_c3, u_bg; write gl_FragColor). A non-empty customShader takes over the visuals; a failed compile rolls back and clears it — verify with get_session_state. Send an empty string to clear it. Note: Auto-VJ never clears a live custom shader or exits an Animated Scene.',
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
  return clean || 'DEFAULT';
}

async function generateVibeWithAI(promptText, aiGlslEnabled, env) {
  const sys = aiGlslEnabled
    ? SYSTEM_PROMPT.replace('}}', ',"customShader":"optional WebGL1 GLSL ES 1.00 fragment shader"}}')
    : SYSTEM_PROMPT;

  // 1. Primary: Owner's free-tier GEMINI_API_KEY secret if configured (with automatic fallback to Workers AI)
  let geminiErr = null;
  if (env.GEMINI_API_KEY) {
    try {
      const model = env.GEMINI_MODEL || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptText }] }],
          systemInstruction: { parts: [{ text: sys }] },
          generationConfig: { responseMimeType: 'application/json', temperature: 0.85 }
        })
      });
      if (!res.ok) {
        const detail = (await res.text().catch(() => '')).slice(0, 140);
        throw new Error(`Gemini backend HTTP ${res.status}${detail ? ': ' + detail : ''}`);
      }
      const data = await res.json();
      const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const parsed = extractJsonObject(raw);
      if (!aiGlslEnabled && parsed.visual) parsed.visual.customShader = '';
      return { vibe: parsed, engine: `gemini:${model}` };
    } catch (err) {
      geminiErr = err;
      // Fall through automatically to Cloudflare Workers AI if bound
    }
  }

  // 2. Fallback (or primary when no Gemini secret set): Built-in Cloudflare Workers AI
  if (!env.AI) {
    throw geminiErr || new Error('Neither GEMINI_API_KEY nor Cloudflare Workers AI binding is configured.');
  }
  const model = env.WORKERS_AI_MODEL || '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
  const result = await env.AI.run(model, {
    messages: [
      { role: 'system', content: sys },
      { role: 'user', content: `Generate an Aether Studio JSON vibe for: ${promptText}. Return ONLY raw JSON.` }
    ],
    response_format: { type: 'json_object' },
    max_tokens: 1100,
    temperature: 0.8
  });
  const raw = typeof result === 'string' ? result : (result?.response ?? result?.choices?.[0]?.message?.content ?? result);
  const parsed = extractJsonObject(raw);
  if (!aiGlslEnabled && parsed.visual) parsed.visual.customShader = '';
  return { vibe: parsed, engine: `workers-ai:${model}`, fallbackFromGemini: Boolean(geminiErr) };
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
      return jsonResponse({
        ok: true,
        service: 'aether-studio-relay',
        version: '2.7.0',
        aiEngine: env.GEMINI_API_KEY ? 'gemini' : (env.AI ? 'workers-ai' : 'none'),
        mcp: true
      }, 200, cors);
    }

    // 2. Zero-Key In-App AI Conductor Endpoint (with per-IP daily quota via Durable Object)
    if (url.pathname === '/api/vibe' && request.method === 'POST') {
      try {
        const body = await request.json().catch(() => ({}));
        const prompt = String(body.prompt || '').trim().slice(0, 600);
        const aiGlslEnabled = Boolean(body.aiGlslEnabled);
        if (!prompt) return jsonResponse({ error: 'Prompt is required.' }, 400, cors);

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

        const out = await generateVibeWithAI(prompt, aiGlslEnabled, env);
        return jsonResponse({
          vibe: out.vibe,
          engine: out.engine,
          remaining: rl.remaining
        }, 200, cors);
      } catch (err) {
        return jsonResponse({ error: (err && err.message) || 'AI generation failed' }, 500, cors);
      }
    }

    // 3. Browser Tab WebSocket Endpoint: /ws/:room
    if (url.pathname.startsWith('/ws/')) {
      const room = sanitizeRoomId(url.pathname.slice(4));
      const stub = env.ROOMS.get(env.ROOMS.idFromName('ROOM:' + room));
      return stub.fetch(request);
    }

    // 4. Room Status Endpoint: /room/:room/status
    if (url.pathname.startsWith('/room/') && url.pathname.endsWith('/status')) {
      const room = sanitizeRoomId(url.pathname.slice(6, -7));
      const stub = env.ROOMS.get(env.ROOMS.idFromName('ROOM:' + room));
      const res = await stub.fetch('https://internal/status');
      const data = await res.json();
      return jsonResponse(data, 200, cors);
    }

    // 5. Remote MCP Streamable HTTP Endpoint: /mcp?room=AETH-XXXX or /mcp/:room
    if (url.pathname === '/mcp' || url.pathname.startsWith('/mcp/')) {
      const roomFromPath = url.pathname.startsWith('/mcp/') ? url.pathname.slice(5) : '';
      const room = sanitizeRoomId(url.searchParams.get('room') || roomFromPath);
      if (request.method === 'GET') {
        return jsonResponse({
          protocol: 'mcp-streamable-http',
          server: 'aether-studio-mcp',
          version: '2.7.0',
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
// SQLITE-BACKED DURABLE OBJECT: ROOM WEBSOCKET BRIDGE + RATE LIMITER
// =========================================================================
export class AetherRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.pending = new Map();
    this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS rate_limits (
          ip TEXT NOT NULL,
          day TEXT NOT NULL,
          count INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (ip, day)
        );
      `);
    });
  }

  async fetch(request) {
    const url = new URL(request.url);

    // Rate-limit counter (SQLite persisted per UTC day)
    if (url.pathname === '/ratelimit' && request.method === 'POST') {
      const { ip, limit } = await request.json();
      const day = new Date().toISOString().slice(0, 10);
      const rows = [...this.ctx.storage.sql.exec(
        'SELECT count FROM rate_limits WHERE ip = ? AND day = ?', ip, day
      )];
      const cur = rows.length ? Number(rows[0].count) : 0;
      if (cur >= limit) {
        return jsonResponse({ allowed: false, remaining: 0 }, 200);
      }
      this.ctx.storage.sql.exec(
        'INSERT INTO rate_limits (ip, day, count) VALUES (?, ?, 1) ON CONFLICT(ip, day) DO UPDATE SET count = count + 1',
        ip, day
      );
      return jsonResponse({ allowed: true, remaining: Math.max(0, limit - (cur + 1)) }, 200);
    }

    // Room WebSocket connection status
    if (url.pathname === '/status') {
      const sockets = this.ctx.getWebSockets();
      return jsonResponse({ connectedClients: sockets.length }, 200);
    }

    // Browser Tab WebSocket upgrade
    if (request.headers.get('Upgrade') === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      try { server.serializeAttachment({ lastSeen: Date.now() }); } catch (e) {}
      try {
        server.send(JSON.stringify({ type: 'welcome', connected: true }));
      } catch (e) {}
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
            serverInfo: { name: 'aether-studio-mcp', version: '2.7.0' },
            instructions: 'You are connected to a live Aether Studio browser synthesizer. Call get_session_state first to inspect the current vibe, then use apply_vibe, set_stem, set_fx, set_visuals, transport_control, or export_midi to live-jam. Changes made while playing land on a bar-quantized crossfade swap: wait ~5-10 seconds and re-read get_session_state to verify what actually applied before reporting it.'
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
        const sockets = this.ctx.getWebSockets();
        if (!sockets.length) {
          return jsonResponse({
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: 'No Aether Studio browser tab is currently connected to this room code. Open Aether Studio, click "Connect AI", and make sure Live MCP Bridge is toggled ON.' }]
            }
          }, 200);
        }

        try {
          const reply = await this.dispatchWithFallback(sockets, toolName, args);
          return jsonResponse({
            jsonrpc: '2.0',
            id,
            result: {
              isError: Boolean(reply.error),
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

  // Pick the freshest live socket: stamp every tab message with lastSeen
  // (pings arrive every ~25s), prune sockets quiet for >75s, and if the
  // freshest socket times out, fall through to the next one instead of
  // failing the call. Dead sockets used to pile up forever and the
  // last-registered one was trusted blindly — the zombie-bridge bug.
  async dispatchWithFallback(sockets, tool, args) {
    const now = Date.now();
    const fresh = [];
    for (const ws of sockets) {
      let lastSeen = 0;
      try { lastSeen = (ws.deserializeAttachment() || {}).lastSeen || 0; } catch (e) {}
      if (lastSeen && now - lastSeen > 75000) {
        try { ws.close(1001, 'stale'); } catch (e) {}
        continue;
      }
      fresh.push(ws);
    }
    if (!fresh.length) {
      throw new Error('All VibeStudio browser tab connections were stale and pruned. Please ensure the tab is open.');
    }
    let lastErr = null;
    for (let i = fresh.length - 1; i >= 0; i--) {
      try {
        return await this.dispatchToBrowser(fresh[i], tool, args);
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('Timed out waiting for Aether Studio browser tab.');
  }

  dispatchToBrowser(ws, tool, args) {
    const reqId = 'req_' + Math.random().toString(36).slice(2) + '_' + Date.now();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(reqId);
        reject(new Error('Timed out waiting for Aether Studio browser tab.'));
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
      try { ws.serializeAttachment({ lastSeen: Date.now() }); } catch (e) {}
      const msg = JSON.parse(typeof message === 'string' ? message : new TextDecoder().decode(message));
      if (msg.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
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
  }
}
