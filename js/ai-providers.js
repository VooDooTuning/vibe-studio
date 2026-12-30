import { AetherRelay } from './relay.js?v=2.15.0';

// =========================================================================
// MULTI-AI CONDUCTOR: CLOUD WATERFALL (HELIUM -> FLASH-LITE -> WORKERS AI) + BYOK + IMAGE-TO-VIBE
// =========================================================================

const STORAGE_KEY = 'aether_v251_ai_settings';
const LEGACY_KEY = 'aether_v250_settings';

export const AI_PROVIDERS = {
  cloud: {
    id: 'cloud',
    label: 'VibeStudio Cloud (Free — No API Key)',
    keyPlaceholder: '',
    defaultModel: 'auto (Gemini Helium → Flash-Lite → Workers AI)',
    needsBaseUrl: false,
    needsKey: false,
    keyRequired: false,
    isCloud: true
  },
  gemini: {
    id: 'gemini',
    label: 'Gemini (Google AI Studio — BYOK)',
    keyPlaceholder: 'AIza...',
    defaultModel: 'gemini-helium',
    quickModels: ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
    needsBaseUrl: false,
    needsKey: true,
    keyRequired: true
  },
  claude: {
    id: 'claude',
    label: 'Claude (Anthropic — BYOK)',
    keyPlaceholder: 'sk-ant-...',
    defaultModel: 'claude-3-5-sonnet-latest',
    needsBaseUrl: false,
    needsKey: true,
    keyRequired: true
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter (BYOK)',
    keyPlaceholder: 'sk-or-v1-...',
    defaultModel: 'google/gemini-2.5-flash',
    needsBaseUrl: false,
    needsKey: true,
    keyRequired: true
  },
  custom: {
    id: 'custom',
    label: 'Custom OpenAI-Compatible (BYOK)',
    keyPlaceholder: 'sk-... (optional for local)',
    defaultModel: 'gpt-4o-mini',
    defaultBaseUrl: 'https://api.openai.com/v1',
    needsBaseUrl: true,
    needsKey: true,
    keyRequired: false
  }
};

function makeDefaultConfig() {
  return {
    provider: 'cloud',
    aiGlslEnabled: false,
    providers: {
      cloud: { apiKey: '', model: AI_PROVIDERS.cloud.defaultModel },
      gemini: { apiKey: '', model: AI_PROVIDERS.gemini.defaultModel },
      claude: { apiKey: '', model: AI_PROVIDERS.claude.defaultModel },
      openrouter: { apiKey: '', model: AI_PROVIDERS.openrouter.defaultModel },
      custom: { baseUrl: AI_PROVIDERS.custom.defaultBaseUrl, apiKey: '', model: AI_PROVIDERS.custom.defaultModel }
    }
  };
}

function normalizeCustomUrl(baseUrl) {
  const clean = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (/\/chat\/completions$/i.test(clean)) return clean;
  return clean + '/chat/completions';
}

function extractJsonObject(rawText) {
  const cleaned = String(rawText || '').replace(/```json\s*/gi, '').replace(/```/g, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch (e) {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('Model did not return valid JSON.');
  }
}

function buildSystemPrompt(aiGlslEnabled) {
  return `You are VibeStudio v2.14.0 AI Conductor. Return ONLY valid JSON matching:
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
"visual":{"mode":"scene"|"procedural"|"world","scene":"lofi_room"|"midnight_drive"|"orbital_cabin"|"hellfire_arena","warp":0-5,"generator":0-5,"speed":0.4-1.4,"reactivity":0.7-1.4${aiGlslEnabled ? ',"customShader":"optional WebGL1 GLSL ES 1.00 fragment shader"' : ''}}}
Rule: match perc.voice to the genre and reserve phonkCowbell strictly for phonk/drift. Recipes: Reggae/Dub=oneDrop+dubSub+reggaeSkank+melodica+dubSiren (74-86 BPM, swing 0.12-0.18, delay 0.45-0.65); Cumbia/Latin=cumbiaKit+tubaOompah+accordion (90-108 BPM) or Reggaeton=dembowKit+nylonPluck+bongoSync; Argent DOOM Metal=metalKit+chainsawBass+argentChug+hellScream+anvilSlam+hellForge (120-165 BPM, hellfire_arena).`;
}

async function parseErrorDetail(res) {
  try {
    const text = await res.text();
    try {
      const obj = JSON.parse(text);
      return obj?.error?.message || obj?.error || obj?.message || text.slice(0, 140);
    } catch (e) {
      return text.slice(0, 140);
    }
  } catch (e) {
    return '';
  }
}

function diagnoseHttpError(providerId, status, detail) {
  const msg = String(detail || '');
  if (status === 401 || status === 403) {
    return `Invalid API key or unauthorized (${status})${msg ? ': ' + msg : ''}`;
  }
  if (status === 404 || /model.*not found|does not exist|not_found/i.test(msg)) {
    return `Bad model name or endpoint (${status})${msg ? ': ' + msg : ''}`;
  }
  if (status === 400 && /api key|key_invalid|invalid_api_key/i.test(msg)) {
    return `Invalid API key (${status}): ${msg}`;
  }
  if (status === 400 && /model/i.test(msg)) {
    return `Bad model name (${status}): ${msg}`;
  }
  if (status === 429) {
    return msg || 'Rate limit or daily quota exceeded (429).';
  }
  return `${AI_PROVIDERS[providerId]?.label || providerId} HTTP ${status}${msg ? ': ' + msg : ''}`;
}

function diagnoseFetchError(providerId, err) {
  if (err && err.name === 'TypeError') {
    const hint = providerId === 'custom'
      ? 'Ensure the endpoint allows browser CORS (Access-Control-Allow-Origin) and is reachable.'
      : 'Browser CORS rejection or network unreachable.';
    return `CORS / Network error — ${hint}`;
  }
  return (err && err.message) ? err.message : String(err || 'Request failed');
}

export const AIConductor = (() => {
  let cfg = makeDefaultConfig();

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        if (saved.provider && AI_PROVIDERS[saved.provider]) cfg.provider = saved.provider;
        if (typeof saved.aiGlslEnabled === 'boolean') cfg.aiGlslEnabled = saved.aiGlslEnabled;
        if (saved.providers && typeof saved.providers === 'object') {
          Object.keys(AI_PROVIDERS).forEach(pid => {
            if (saved.providers[pid]) {
              cfg.providers[pid] = Object.assign({}, cfg.providers[pid], saved.providers[pid]);
            }
          });
        }
        return;
      }
      const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
      if (legacy && typeof legacy === 'object') {
        if (legacy.geminiKey) cfg.providers.gemini.apiKey = legacy.geminiKey;
        if (legacy.geminiModel) cfg.providers.gemini.model = legacy.geminiModel;
        if (typeof legacy.aiGlslEnabled === 'boolean') cfg.aiGlslEnabled = legacy.aiGlslEnabled;
      }
    } catch (e) {}
  }
  load();

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg)); } catch (e) {}
  }

  function getConfig() {
    return {
      provider: cfg.provider,
      aiGlslEnabled: cfg.aiGlslEnabled,
      providers: {
        cloud: Object.assign({}, cfg.providers.cloud),
        gemini: Object.assign({}, cfg.providers.gemini),
        claude: Object.assign({}, cfg.providers.claude),
        openrouter: Object.assign({}, cfg.providers.openrouter),
        custom: Object.assign({}, cfg.providers.custom)
      }
    };
  }

  function saveConfig(next) {
    if (!next || typeof next !== 'object') return;
    if (next.provider && AI_PROVIDERS[next.provider]) cfg.provider = next.provider;
    if (typeof next.aiGlslEnabled === 'boolean') cfg.aiGlslEnabled = next.aiGlslEnabled;
    if (next.providers && typeof next.providers === 'object') {
      Object.keys(AI_PROVIDERS).forEach(pid => {
        if (next.providers[pid]) {
          cfg.providers[pid] = Object.assign({}, cfg.providers[pid], next.providers[pid]);
        }
      });
    }
    persist();
  }

  let lastMeta = null;

  function buildUserPrompt(promptText, mode, currentVibe, hasImage) {
    const isModify = mode === 'modify' && currentVibe && typeof currentVibe === 'object';
    if (isModify) {
      let snap = '';
      try { snap = JSON.stringify(currentVibe).slice(0, 4000); } catch (e) { snap = ''; }
      if (snap) {
        if (hasImage) {
          return `MODIFY MODE — Current VibeStudio track JSON:\n${snap}\n\nAnalyze this image and modify the current track to reflect its mood/colors/atmosphere while keeping the track's core musical structure where appropriate. Additional guidance: ${promptText || 'Blend the image mood into the current track.'}\nReturn the complete updated VibeStudio JSON object. Return ONLY raw JSON.`;
        }
        return `MODIFY MODE — Current VibeStudio track JSON:\n${snap}\n\nUser modification request: ${promptText}\n\nPreserve the current track's core musical identity (keyRoot, scale, progression, bpm, voices, palette, visual) EXCEPT for what is needed to fulfill the user's modification request. Return the complete updated VibeStudio JSON object (adjust vibeName slightly if helpful). Return ONLY raw JSON.`;
      }
    }
    if (hasImage) {
      return `Analyze this image's mood, colors, lighting, and atmosphere, and compose a cohesive VibeStudio 9-stem track + 4-color palette + matching visual that brings this image to life. Additional guidance: ${promptText || 'Match the image aesthetic naturally.'}`;
    }
    return promptText;
  }

  async function callCloudRelay(promptText, aiGlslEnabled, overrideRelayUrl, imagePayload, mode, currentVibe) {
    const base = (overrideRelayUrl || AetherRelay.getRelayUrl() || '').trim().replace(/\/+$/, '');
    if (!base) {
      throw new Error('Aether Cloud Relay URL is not configured yet. Set it in Connect AI or switch to a BYOK provider.');
    }
    const t0 = performance.now();
    try {
      const safeMode = mode === 'modify' ? 'modify' : 'new';
      const payload = { prompt: promptText, aiGlslEnabled: Boolean(aiGlslEnabled), mode: safeMode };
      if (safeMode === 'modify' && currentVibe && typeof currentVibe === 'object') payload.currentVibe = currentVibe;
      if (imagePayload && imagePayload.data) payload.image = imagePayload;
      const res = await fetch(base + '/api/vibe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error(diagnoseHttpError('cloud', res.status, await parseErrorDetail(res)));
      const data = await res.json();
      if (!data || !data.vibe) throw new Error('Cloud Relay returned empty vibe.');
      lastMeta = {
        engine: data.engine || 'cloud',
        latencyMs: data.latencyMs || Math.round(performance.now() - t0),
        fallbackFromGemini: Boolean(data.fallbackFromGemini)
      };
      return data.vibe;
    } catch (err) {
      if (err && err.name === 'TypeError') {
        throw new Error('Cannot reach Aether Cloud Relay. Check network or Relay URL.');
      }
      throw err;
    }
  }

  async function callProvider(providerId, pCfg, sysPrompt, userPrompt, isPing, imagePayload) {
    const meta = AI_PROVIDERS[providerId];
    if (!meta) throw new Error('Unknown AI provider: ' + providerId);

    const apiKey = String(pCfg.apiKey || '').trim();
    const model = String(pCfg.model || meta.defaultModel || '').trim();
    if (meta.keyRequired && !apiKey) {
      throw new Error(`Enter your ${meta.label} API key in Settings.`);
    }
    if (!model) {
      throw new Error('Enter a valid Model ID.');
    }

    const hasImage = Boolean(!isPing && imagePayload && imagePayload.data);
    const imgText = userPrompt;

    try {
      if (providerId === 'gemini') {
        const res = await fetch('https://generativelanguage.googleapis.com/v1/interactions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
            'Api-Revision': '2026-05-20'
          },
          body: JSON.stringify({
            model,
            store: false,
            ...(sysPrompt ? { system_instruction: sysPrompt } : {}),
            input: hasImage
              ? [
                  { type: 'image', data: imagePayload.data, mime_type: imagePayload.mimeType || 'image/jpeg' },
                  { type: 'text', text: imgText }
                ]
              : userPrompt,
            generation_config: (() => {
              const tLvl = /helium|^gemini-4|3\.8-flash/i.test(model) ? 'low' : 'minimal';
              return isPing
                ? { max_output_tokens: 16, thinking_level: tLvl }
                : { max_output_tokens: 1400, thinking_level: tLvl };
            })()
          })
        });
        if (!res.ok) throw new Error(diagnoseHttpError(providerId, res.status, await parseErrorDetail(res)));
        const data = await res.json();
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
          return data.outputs.filter(o => o && o.type === 'text' && typeof o.text === 'string').map(o => o.text).join('\n').trim();
        }
        const candParts = data.candidates?.[0]?.content?.parts;
        if (Array.isArray(candParts)) {
          return candParts.filter(p => p && !p.thought && typeof p.text === 'string').map(p => p.text).join('\n').trim();
        }
        return '';
      }

      if (providerId === 'claude') {
        const content = hasImage
          ? [
              { type: 'image', source: { type: 'base64', media_type: imagePayload.mimeType || 'image/jpeg', data: imagePayload.data } },
              { type: 'text', text: imgText }
            ]
          : userPrompt;
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true'
          },
          body: JSON.stringify({
            model,
            max_tokens: isPing ? 16 : 1400,
            temperature: isPing ? 0 : 0.85,
            ...(sysPrompt ? { system: sysPrompt } : {}),
            messages: [{ role: 'user', content }]
          })
        });
        if (!res.ok) throw new Error(diagnoseHttpError(providerId, res.status, await parseErrorDetail(res)));
        const data = await res.json();
        return data.content?.[0]?.text || '';
      }

      if (providerId === 'openrouter' || providerId === 'custom') {
        const url = providerId === 'openrouter'
          ? 'https://openrouter.ai/api/v1/chat/completions'
          : normalizeCustomUrl(pCfg.baseUrl);
        if (!url) throw new Error('Enter a Base URL for your Custom OpenAI-Compatible endpoint.');

        const headers = { 'Content-Type': 'application/json' };
        if (apiKey) headers['Authorization'] = 'Bearer ' + apiKey;
        if (providerId === 'openrouter') {
          if (typeof window !== 'undefined' && window.location && window.location.origin) {
            headers['HTTP-Referer'] = window.location.origin;
          }
          headers['X-Title'] = 'VibeStudio';
        }

        const messages = [];
        if (sysPrompt) messages.push({ role: 'system', content: sysPrompt });
        if (hasImage) {
          messages.push({
            role: 'user',
            content: [
              { type: 'text', text: imgText },
              { type: 'image_url', image_url: { url: `data:${imagePayload.mimeType || 'image/jpeg'};base64,${imagePayload.data}` } }
            ]
          });
        } else {
          messages.push({ role: 'user', content: userPrompt });
        }

        const res = await fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model,
            messages,
            max_tokens: isPing ? 16 : 1400,
            temperature: isPing ? 0 : 0.85
          })
        });
        if (!res.ok) throw new Error(diagnoseHttpError(providerId, res.status, await parseErrorDetail(res)));
        const data = await res.json();
        return data.choices?.[0]?.message?.content || '';
      }

      throw new Error('Unsupported AI provider.');
    } catch (err) {
      if (err && err.name === 'TypeError') {
        throw new Error(diagnoseFetchError(providerId, err));
      }
      throw err;
    }
  }

  async function generateVibe(promptText, opts) {
    const imagePayload = opts && opts.image ? opts.image : null;
    const mode = (opts && opts.mode === 'modify') ? 'modify' : 'new';
    const currentVibe = (opts && opts.currentVibe && typeof opts.currentVibe === 'object') ? opts.currentVibe : null;
    const providerId = cfg.provider;
    if (providerId === 'cloud') {
      return callCloudRelay(promptText, cfg.aiGlslEnabled, null, imagePayload, mode, currentVibe);
    }
    const pCfg = cfg.providers[providerId] || {};
    const sysPrompt = buildSystemPrompt(cfg.aiGlslEnabled);
    const userPrompt = buildUserPrompt(promptText, mode, currentVibe, Boolean(imagePayload && imagePayload.data));
    const t0 = performance.now();
    const raw = await callProvider(providerId, pCfg, sysPrompt, userPrompt, false, imagePayload);
    const parsed = extractJsonObject(raw);
    if (!cfg.aiGlslEnabled && parsed.visual) parsed.visual.customShader = '';
    lastMeta = {
      engine: `${providerId}:${pCfg.model || AI_PROVIDERS[providerId].defaultModel}`,
      latencyMs: Math.round(performance.now() - t0),
      fallbackFromGemini: false
    };
    return parsed;
  }

  async function testConnection(overrideProvider, overrideCfg) {
    const providerId = overrideProvider || cfg.provider;
    if (providerId === 'cloud') {
      const health = await AetherRelay.checkHealth();
      if (health.ok) {
        return { ok: true, latencyMs: health.latencyMs, provider: 'cloud', detail: `Engine: ${health.aiEngine || 'workers-ai'}` };
      }
      return { ok: false, error: health.error || 'Relay unreachable', provider: 'cloud' };
    }
    const pCfg = overrideCfg || cfg.providers[providerId] || {};
    const t0 = performance.now();
    try {
      await callProvider(providerId, pCfg, '', 'Reply with OK', true);
      const latencyMs = Math.max(1, Math.round(performance.now() - t0));
      return { ok: true, latencyMs, provider: providerId };
    } catch (err) {
      return {
        ok: false,
        error: (err && err.message) ? err.message : String(err || 'Connection failed'),
        provider: providerId
      };
    }
  }

  return { getConfig, saveConfig, generateVibe, testConnection, getLastMeta: () => lastMeta };
})();
