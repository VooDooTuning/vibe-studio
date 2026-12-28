import { clamp, pick, hexToRgb01, PALETTE_PRESETS, state } from './state.js?v=2.14.2';
import { AudioEngine } from './audio-engine.js?v=2.14.2';
import { SCENES, SceneEngine } from './scenes.js?v=2.14.2';

// =========================================================================
// 6. WEBGL1 / GLSL ES 1.00 VISUAL ENGINE + ANIMATED SCENES + 2D FALLBACK (v2.12.0)
// =========================================================================
export const VisualEngine = (() => {
  let hooks = {
    onSyncUI: () => {},
    onToast: () => {}
  };

  function setHooks(next) {
    hooks = Object.assign(hooks, next || {});
  }

  const WARPS = ['Polar Tunnel', 'Kaleidoscope', 'Liquid Ripple', 'Hyperbolic Fold', 'Orbital Spiral', 'Retro Perspective'];
  const GENS = ['Plasma Waves', 'Liquid Rings', 'Neon Grid', 'Tunnel Orbs', 'Aurora Ribbons', 'Fractal Interference'];
  const WORLDS = [
    { id: 'neon_rain', name: 'Neon Rain' },
    { id: 'tunnel_pulse', name: 'Tunnel Pulse' },
    { id: 'liquid_plasma', name: 'Liquid Plasma' },
    { id: 'cyber_grid', name: 'Cyber Grid' },
    { id: 'astral_void', name: 'Astral Void' },
    { id: 'fractal_core', name: 'Fractal Core' },
    { id: 'deep_chamber', name: 'Deep Chamber' }
  ];

  let canvas, sceneCanvas, gl = null, ctx2d = null, sceneCtx = null, rendererLabel = 'initializing';
  let activeProgram = null, activeKey = '', startTime = performance.now();
  const progCache = new Map();
  let quadBuf = null;

  // Lite Visuals (v2.8.3, tablet saver): OFF by default. Persisted per device.
  let liteMode = false;
  try { liteMode = localStorage.getItem('vibeLiteVisuals') === '1'; } catch (e) {}
  let lastLiteDraw = 0;
  let lastSceneDraw = 0;
  function setLiteMode(on) {
    liteMode = !!on;
    try { localStorage.setItem('vibeLiteVisuals', liteMode ? '1' : '0'); } catch (e) {}
    lastLiteDraw = 0;
    lastSceneDraw = 0;
    resize();
  }

  const VERT_SRC = 'attribute vec2 a_pos; void main(){ gl_Position = vec4(a_pos, 0.0, 1.0); }';

  // Shared cinematic post-process header (ACES tonemap + subtle analog grain + soft vignette)
  const COMMON_HEAD = `
    precision mediump float;
    uniform vec2 u_res;
    uniform float u_time, u_sub, u_mid, u_high, u_kick, u_bright, u_speed, u_react;
    uniform float u_warp, u_gen;
    uniform vec3 u_c1, u_c2, u_c3, u_bg;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    vec3 finishColor(vec3 col, vec2 uv, float cap) {
      float vig = 1.0 - smoothstep(0.45, 1.38, length(uv));
      col *= (0.72 + 0.34 * vig);
      col += (hash21(gl_FragCoord.xy + fract(u_time) * 61.0) - 0.5) * 0.018;
      col = max(col, vec3(0.0));
      col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
      return clamp(col, 0.0, cap);
    }
  `;

  // Upgraded Procedural Synth Shader (v2.10.0): beat-locked camera punch, sharper bloom, seamless warps
  const PROC_FRAG = COMMON_HEAD + `
    void main() {
      vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / max(min(u_res.x, u_res.y), 1.0);
      float t = u_time * (0.4 + u_speed * 0.65);
      float punch = 1.0 - u_kick * 0.065 * u_react;
      vec2 zuv = uv * punch;
      float r = length(zuv);
      float a = atan(zuv.y, zuv.x);
      vec2 p = zuv;

      if (u_warp < 0.5) {
        float ang = cos(a * 2.0) * 0.65 + sin(a) * 0.35;
        p = vec2(ang, 0.46 / max(r, 0.075) - t * 0.65);
      } else if (u_warp < 1.5) {
        float sector = 1.04719755;
        float ka = abs(mod(abs(a), sector) - sector * 0.5);
        p = vec2(cos(ka), sin(ka)) * r * (1.2 + u_kick * 0.22 * u_react);
      } else if (u_warp < 2.5) {
        p += 0.15 * vec2(sin(zuv.y * 5.2 + t), cos(zuv.x * 5.2 - t * 1.1));
      } else if (u_warp < 3.5) {
        p = abs(zuv) / max(dot(zuv, zuv), 0.11) - vec2(0.8 + 0.22 * sin(t));
      } else if (u_warp < 4.5) {
        float sa = a + r * 3.2 - t * 0.75;
        p = vec2(cos(sa), sin(sa)) * r;
      } else {
        float z = max(abs(zuv.y) + 0.17, 0.17);
        p = vec2(zuv.x / z, 1.0 / z + t * 1.45);
      }

      float v1 = 0.0, v2 = 0.0, glow = 0.0;
      if (u_gen < 0.5) {
        v1 = 0.5 + 0.5 * sin(p.x * 4.2 + t + sin(p.y * 3.1 - t));
        v2 = 0.5 + 0.5 * cos(p.y * 5.2 - t * 1.3 + u_mid * 2.5 * u_react);
        glow = pow(clamp(v1 * v2, 0.0, 1.0), 2.4);
      } else if (u_gen < 1.5) {
        float ring = sin(length(p) * 11.0 - t * 3.2 - u_sub * 4.0 * u_react);
        v1 = 0.5 + 0.5 * ring;
        v2 = 0.5 + 0.5 * cos(p.x * 4.0 - p.y * 4.0 + t);
        glow = 0.06 / max(abs(ring), 0.08);
      } else if (u_gen < 2.5) {
        vec2 g = abs(fract(p * 3.0) - 0.5);
        float line = min(g.x, g.y);
        v1 = smoothstep(0.065, 0.008, line);
        glow = 0.024 / max(line, 0.02);
        v2 = 0.5 + 0.5 * sin(p.y * 3.0 - t * 2.0);
      } else if (u_gen < 3.5) {
        vec2 q = fract(p * 2.2) - 0.5;
        float d = length(q);
        v1 = 0.12 / max(d, 0.055);
        glow = 0.045 / max(d * d, 0.02);
        v2 = 0.5 + 0.5 * sin(r * 6.0 - t * 2.0);
      } else if (u_gen < 4.5) {
        float wave = sin(p.x * 3.5 + t) * 0.35 + sin(p.x * 7.0 - t * 1.4) * 0.15;
        float dist = abs(p.y - wave);
        v1 = 0.11 / max(dist, 0.045);
        glow = 0.035 / max(dist, 0.025);
        v2 = 0.5 + 0.5 * sin(p.x * 2.2 + t);
      } else {
        vec2 z = p * 0.85;
        float acc = 0.0;
        for (int i = 0; i < 4; i++) {
          z = abs(z) / max(dot(z, z), 0.14) - vec2(0.72 + 0.12 * sin(t * 0.6));
          acc += exp(-length(z) * 2.6);
        }
        v1 = clamp(acc * 0.48, 0.0, 1.5);
        v2 = 0.5 + 0.5 * sin(length(z) * 4.2 + t);
        glow = pow(clamp(acc * 0.36, 0.0, 1.2), 2.0);
      }

      vec3 col = mix(u_bg, u_c1, clamp(v1 * 0.78, 0.0, 1.0));
      col = mix(col, u_c2, clamp(v2 * 0.56, 0.0, 1.0));
      col += u_c3 * glow * (0.48 + u_kick * 0.95 * u_react + u_high * 0.72);
      col *= (0.86 + u_sub * 0.48 * u_react);
      gl_FragColor = vec4(finishColor(col, uv, u_bright), 1.0);
    }
  `;

  // 7 Truly Bespoke WebGL1 Curated World Shaders (fixes old .replace() bug + showcase polish!)
  const WORLD_FRAGS = {
    neon_rain: COMMON_HEAD + `
      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / max(min(u_res.x, u_res.y), 1.0);
        float t = u_time * (0.45 + u_speed * 0.7);
        vec3 col = mix(u_bg, u_c2 * 0.35, clamp(0.55 - uv.y * 0.7, 0.0, 1.0));
        // Layered falling rain curtains + neon bokeh
        for (int l = 0; l < 3; l++) {
          float fl = float(l) + 1.0;
          vec2 gv = vec2(uv.x * (14.0 + fl * 9.0), uv.y * (3.2 + fl * 1.4) + t * (1.2 + fl * 0.75));
          vec2 id = floor(gv);
          vec2 f = fract(gv) - 0.5;
          float rnd = hash21(id + fl * 17.0);
          float streak = smoothstep(0.08, 0.01, abs(f.x - (rnd - 0.5) * 0.5)) * smoothstep(0.45, -0.45, f.y);
          float drop = smoothstep(0.14, 0.02, length(vec2(f.x - (rnd - 0.5) * 0.5, f.y + 0.32)));
          vec3 lc = mix(u_c1, u_c3, step(0.55, rnd));
          col += lc * (streak * 0.32 + drop * (0.55 + u_high * 0.7 * u_react)) / fl;
        }
        // Wet horizon city reflection glow
        float horizon = exp(-abs(uv.y + 0.22) * 5.5);
        col += mix(u_c1, u_c3, 0.5 + 0.5 * sin(uv.x * 4.0 + t)) * horizon * (0.45 + u_sub * 0.6 * u_react + u_kick * 0.45 * u_react);
        gl_FragColor = vec4(finishColor(col, uv, u_bright), 1.0);
      }
    `,
    tunnel_pulse: COMMON_HEAD + `
      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / max(min(u_res.x, u_res.y), 1.0);
        float t = u_time * (0.5 + u_speed * 0.85);
        vec2 p = uv * (1.0 - u_kick * 0.08 * u_react);
        float r = max(length(p), 0.045);
        float a = atan(p.y, p.x);
        float z = 0.55 / r - t * 1.3;
        float ring = abs(fract(z * 1.6) - 0.5);
        float ribs = 0.5 + 0.5 * cos(a * 6.0 + sin(z * 2.0) * 1.4);
        float neonRing = 0.035 / max(ring, 0.02);
        float core = exp(-r * 3.8);
        vec3 col = u_bg + u_c1 * neonRing * (0.5 + 0.5 * ribs) * smoothstep(0.05, 0.6, r);
        col += u_c2 * pow(ribs, 2.0) * 0.38 * smoothstep(0.1, 0.9, r);
        col += u_c3 * (core * (0.7 + u_kick * 1.1 * u_react) + neonRing * 0.35 * u_mid * u_react);
        gl_FragColor = vec4(finishColor(col, uv, u_bright), 1.0);
      }
    `,
    liquid_plasma: COMMON_HEAD + `
      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / max(min(u_res.x, u_res.y), 1.0);
        float t = u_time * (0.35 + u_speed * 0.55);
        vec2 p = uv * 2.4;
        for (int i = 1; i < 5; i++) {
          float fi = float(i);
          p.x += (0.45 / fi) * sin(fi * p.y + t * 1.1 + u_sub * 1.4 * u_react);
          p.y += (0.45 / fi) * cos(fi * p.x - t * 0.9 + u_mid * 1.2 * u_react);
        }
        float w1 = 0.5 + 0.5 * sin(p.x + p.y);
        float w2 = 0.5 + 0.5 * cos(p.x - p.y + t);
        float crest = pow(clamp(w1 * w2, 0.0, 1.0), 2.5);
        vec3 col = mix(u_bg, u_c1, w1 * 0.85);
        col = mix(col, u_c2, w2 * 0.65);
        col += u_c3 * crest * (0.65 + u_kick * 0.95 * u_react + u_high * 0.5);
        gl_FragColor = vec4(finishColor(col, uv, u_bright), 1.0);
      }
    `,
    cyber_grid: COMMON_HEAD + `
      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / max(min(u_res.x, u_res.y), 1.0);
        float t = u_time * (0.5 + u_speed * 0.85);
        float hy = -0.02;
        vec3 col = mix(u_bg, u_c2 * 0.45, smoothstep(0.6, hy, uv.y));
        // Glowing retro synthwave sun above horizon
        float sunD = length(uv - vec2(0.0, 0.22));
        float sunR = 0.23 + u_sub * 0.04 * u_react + u_kick * 0.03 * u_react;
        float sunMask = smoothstep(sunR + 0.01, sunR - 0.01, sunD);
        float scan = step(0.22, fract((uv.y - 0.02) * 26.0)) + step(0.22, uv.y);
        vec3 sunCol = mix(u_c3, u_c1, clamp((uv.y - 0.02) * 2.4, 0.0, 1.0));
        col += sunCol * sunMask * clamp(scan, 0.0, 1.0) * 1.15;
        col += u_c3 * exp(-sunD * 3.8) * (0.45 + u_kick * 0.4 * u_react);
        // Perspective neon grid floor below horizon
        if (uv.y < hy) {
          float z = 0.28 / max(hy - uv.y, 0.015);
          vec2 gp = vec2(uv.x * z, z + t * 2.4);
          vec2 g = abs(fract(gp * 0.85) - 0.5);
          float line = min(g.x, g.y);
          float gridGlow = (0.022 / max(line, 0.015)) * exp(-z * 0.14);
          col = mix(u_bg, u_c1, clamp(gridGlow * 0.85, 0.0, 1.0));
          col += u_c3 * gridGlow * (0.35 + u_kick * 0.65 * u_react);
        }
        col += u_c1 * exp(-abs(uv.y - hy) * 22.0) * (0.85 + u_sub * 0.6 * u_react);
        gl_FragColor = vec4(finishColor(col, uv, u_bright), 1.0);
      }
    `,
    astral_void: COMMON_HEAD + `
      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / max(min(u_res.x, u_res.y), 1.0);
        float t = u_time * (0.28 + u_speed * 0.45);
        float r = length(uv);
        float a = atan(uv.y, uv.x);
        // Deep spiral nebula ribbons
        float arm1 = 0.5 + 0.5 * sin(a * 2.0 + r * 5.5 - t * 1.1);
        float arm2 = 0.5 + 0.5 * cos(a * 3.0 - r * 4.2 + t * 0.8 + u_mid * 1.5 * u_react);
        float cloud = exp(-r * 1.45) * (arm1 * 0.6 + arm2 * 0.5);
        vec3 col = u_bg + u_c1 * cloud * 0.95 + u_c2 * exp(-r * 1.1) * arm2 * 0.65;
        // Twinkling star grid
        vec2 sg = fract(uv * 11.0 + vec2(t * 0.08, -t * 0.05)) - 0.5;
        vec2 sid = floor(uv * 11.0 + vec2(t * 0.08, -t * 0.05));
        float rnd = hash21(sid);
        float star = smoothstep(0.09, 0.01, length(sg - (rnd - 0.5) * 0.45)) * step(0.68, rnd);
        float tw = 0.5 + 0.5 * sin(t * 4.5 + rnd * 25.0);
        col += mix(vec3(1.0), u_c3, 0.4) * star * tw * (0.9 + u_high * 1.1 * u_react);
        col += u_c3 * exp(-r * 5.0) * (0.55 + u_kick * 0.8 * u_react);
        gl_FragColor = vec4(finishColor(col, uv, u_bright), 1.0);
      }
    `,
    fractal_core: COMMON_HEAD + `
      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / max(min(u_res.x, u_res.y), 1.0);
        float t = u_time * (0.35 + u_speed * 0.55);
        float c = cos(t * 0.25), s = sin(t * 0.25);
        vec2 z = mat2(c, -s, s, c) * uv * (1.15 - u_kick * 0.09 * u_react);
        float acc = 0.0, trap = 10.0;
        for (int i = 0; i < 5; i++) {
          z = abs(z) / max(dot(z, z), 0.12) - vec2(0.78 + 0.14 * sin(t * 0.7), 0.68 + 0.12 * cos(t * 0.5));
          float d = length(z);
          acc += exp(-d * 2.8);
          trap = min(trap, abs(z.x) + abs(z.y));
        }
        float edge = 0.08 / max(trap, 0.04);
        vec3 col = mix(u_bg, u_c1, clamp(acc * 0.42, 0.0, 1.0));
        col += u_c2 * clamp(edge * 0.35, 0.0, 1.0);
        col += u_c3 * pow(clamp(acc * 0.32, 0.0, 1.2), 2.0) * (0.55 + u_kick * 0.9 * u_react + u_high * 0.6);
        gl_FragColor = vec4(finishColor(col, uv, u_bright), 1.0);
      }
    `,
    deep_chamber: COMMON_HEAD + `
      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / max(min(u_res.x, u_res.y), 1.0);
        float t = u_time * (0.3 + u_speed * 0.5);
        vec2 p = uv;
        float caust = 0.0;
        for (int i = 1; i < 5; i++) {
          float fi = float(i);
          float w = sin(p.x * (2.6 * fi) + t * (0.8 + fi * 0.25) + cos(p.y * 3.1 * fi - t));
          caust += 0.045 / max(abs(w), 0.06);
        }
        float waveY = sin(uv.x * 3.2 + t) * 0.14 + sin(uv.x * 6.8 - t * 1.3) * 0.06;
        float rib = 0.05 / max(abs(uv.y - waveY), 0.035);
        vec3 col = mix(u_bg, u_c2, clamp(caust * 0.25, 0.0, 0.85));
        col += u_c1 * rib * (0.55 + u_sub * 0.7 * u_react);
        col += u_c3 * caust * (0.14 + u_kick * 0.25 * u_react + u_mid * 0.22 * u_react);
        gl_FragColor = vec4(finishColor(col, uv, u_bright), 1.0);
      }
    `
  };

  function compileProgram(fragSrc) {
    if (!gl) return null;
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, VERT_SRC); gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) { const e = gl.getShaderInfoLog(vs); gl.deleteShader(vs); throw new Error('VS: ' + e); }
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, fragSrc); gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) { const e = gl.getShaderInfoLog(fs); gl.deleteShader(vs); gl.deleteShader(fs); throw new Error('Shader: ' + e); }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { const e = gl.getProgramInfoLog(prog); gl.deleteProgram(prog); throw new Error('Link: ' + e); }
    return prog;
  }

  // Synchronous GLSL validation for MCP set_visuals / apply_vibe (Fix #1: zero silent drops!)
  function validateCustomShader(rawSrc) {
    const cleaned = String(rawSrc || '').replace(/```[a-z]*\n?/gi, '').replace(/```/g, '').trim();
    if (!cleaned) return { ok: true, cleared: true, cleaned: '' };
    if (cleaned.indexOf('void main') === -1) {
      return { ok: false, error: 'Custom GLSL fragment shader is missing void main().' };
    }
    if (!gl) {
      return { ok: false, error: 'WebGL1 context is unavailable in this browser tab (running 2D fallback).' };
    }
    try {
      const tempProg = compileProgram(cleaned);
      if (activeProgram && activeKey.startsWith('custom:')) gl.deleteProgram(activeProgram);
      activeProgram = tempProg;
      activeKey = 'custom:' + cleaned.length + ':' + cleaned.slice(-24);
      return { ok: true, cleaned };
    } catch (err) {
      return { ok: false, error: (err && err.message) ? err.message : 'GLSL compile/link failed.' };
    }
  }

  function ensureProgram() {
    if (!gl) return null;
    const v = state.visual;
    if (v.customShader && v.customShader.trim()) {
      const cleaned = v.customShader.replace(/```[a-z]*\n?/gi, '').replace(/```/g, '').trim();
      const cKey = 'custom:' + cleaned.length + ':' + cleaned.slice(-24);
      if (activeKey === cKey && activeProgram) return activeProgram;
      try {
        if (cleaned.indexOf('void main') === -1) throw new Error('Missing void main()');
        const tempProg = compileProgram(cleaned);
        if (activeProgram && activeKey.startsWith('custom:')) gl.deleteProgram(activeProgram);
        activeProgram = tempProg; activeKey = cKey;
        return activeProgram;
      } catch (err) {
        window.__showAetherError('Custom AI GLSL failed (' + err.message.slice(0, 70) + ') — rolled back', 5000);
        state.visual.customShader = ''; state.visual.mode = 'procedural';
      }
    }
    const key = v.mode === 'world' ? ('world:' + v.world) : 'procedural';
    if (activeKey === key && activeProgram) return activeProgram;
    if (progCache.has(key)) { activeProgram = progCache.get(key); activeKey = key; return activeProgram; }
    try {
      const src = v.mode === 'world' ? (WORLD_FRAGS[v.world] || WORLD_FRAGS.neon_rain) : PROC_FRAG;
      const prog = compileProgram(src);
      progCache.set(key, prog); activeProgram = prog; activeKey = key;
      return prog;
    } catch (err) { switchTo2DFallback('GLSL compile error'); return null; }
  }

  function switchTo2DFallback(reason) {
    gl = null; ctx2d = canvas.getContext('2d'); rendererLabel = '2D Fallback (' + reason + ')';
  }

  function resize() {
    if (!canvas) return;
    const isMob = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
    const q = state.visual.quality || 'auto';
    const dpr = Math.min(window.devicePixelRatio || 1, q === 'ultra' ? 2 : (q === 'saver' || isMob ? 1 : 1.5));
    let w = Math.floor(window.innerWidth * dpr), h = Math.floor(window.innerHeight * dpr);
    if (q === 'saver' || (q === 'auto' && isMob)) {
      const maxDim = 960;
      if (Math.max(w, h) > maxDim) { const s = maxDim / Math.max(w, h); w = Math.floor(w * s); h = Math.floor(h * s); }
    }
    if (liteMode) {
      const maxDim = 360;
      if (Math.max(w, h) > maxDim) { const s = maxDim / Math.max(w, h); w = Math.floor(w * s); h = Math.floor(h * s); }
    }
    canvas.width = Math.max(1, w); canvas.height = Math.max(1, h);
    if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
    if (sceneCanvas) {
      let sw = Math.floor(window.innerWidth * dpr);
      let sh = Math.floor(window.innerHeight * dpr);
      const sceneMaxDim = liteMode ? 360 : ((q === 'saver' || (q === 'auto' && isMob)) ? 960 : (q === 'auto' ? 1344 : 0));
      if (sceneMaxDim > 0 && Math.max(sw, sh) > sceneMaxDim) {
        const s = sceneMaxDim / Math.max(sw, sh);
        sw = Math.floor(sw * s);
        sh = Math.floor(sh * s);
      }
      sceneCanvas.width = Math.max(1, sw);
      sceneCanvas.height = Math.max(1, sh);
    }
  }

  function init() {
    canvas = document.getElementById('visCanvas');
    sceneCanvas = document.getElementById('sceneCanvas');
    if (sceneCanvas) sceneCtx = sceneCanvas.getContext('2d', { alpha: false });
    try {
      gl = canvas.getContext('webgl', { antialias: false, powerPreference: 'default' }) || canvas.getContext('experimental-webgl');
      if (!gl) throw new Error('No WebGL');
      quadBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      rendererLabel = 'WebGL1 + Scenes';
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); switchTo2DFallback('context lost'); });
    } catch (e) { switchTo2DFallback('no WebGL'); }
    resize();
    requestAnimationFrame(render);
  }

  function render2D(t, tel) {
    if (!ctx2d) return;
    const w = canvas.width, h = canvas.height, pal = state.palette;
    ctx2d.fillStyle = pal.bg || '#05060b'; ctx2d.fillRect(0, 0, w, h);
    const cx = w * 0.5, cy = h * 0.5, baseR = Math.min(w, h) * (0.22 + tel.sub * 0.18 + tel.kick * 0.12);
    const grad = ctx2d.createRadialGradient(cx, cy, baseR * 0.1, cx, cy, baseR * 2.2);
    grad.addColorStop(0, pal.accent || '#f472b6'); grad.addColorStop(0.5, pal.primary || '#38bdf8'); grad.addColorStop(1, 'transparent');
    ctx2d.globalAlpha = clamp(state.visual.maxBrightness, 0.3, 0.9, 0.8);
    ctx2d.fillStyle = grad; ctx2d.beginPath();
    ctx2d.arc(cx + Math.sin(t) * 30, cy + Math.cos(t * 0.8) * 30, baseR * 2.2, 0, Math.PI * 2);
    ctx2d.fill(); ctx2d.globalAlpha = 1.0;
  }

  function render() {
    requestAnimationFrame(render);
    if (document.hidden) return;
    if (liteMode) {
      const nowMs = performance.now();
      if (nowMs - lastLiteDraw < 250) return;
      lastLiteDraw = nowMs;
    }
    const v = state.visual, pal = state.palette, tel = AudioEngine.getTelemetry();
    const t = liteMode ? (performance.now() - startTime) * 0.00005 : (performance.now() - startTime) * 0.001;
    const eTel = liteMode
      ? { sub: 0, mid: 0, high: 0, kick: 0, bassSub: 0, bassFreq: 55, bassHit: 0 }
      : tel;
    const hasCustomShader = Boolean(v.customShader && v.customShader.trim());
    const useScene = !hasCustomShader && v.mode === 'scene' && Boolean(sceneCtx);

    if (sceneCanvas && canvas) {
      sceneCanvas.classList.toggle('hidden', !useScene);
      canvas.classList.toggle('hidden', useScene);
    }

    if (useScene) {
      if (!liteMode && (v.quality || 'auto') !== 'ultra') {
        const nowMs = performance.now();
        if (nowMs - lastSceneDraw < 32) return;
        lastSceneDraw = nowMs;
      }
      SceneEngine.renderScene(sceneCtx, sceneCanvas.width, sceneCanvas.height, v.scene || 'lofi_room', t, eTel);
      return;
    }

    if (gl) {
      try {
        const prog = ensureProgram();
        if (!prog) { render2D(t, eTel); return; }
        gl.useProgram(prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
        const loc = gl.getAttribLocation(prog, 'a_pos');
        if (loc >= 0) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0); }
        const c1 = hexToRgb01(pal.primary), c2 = hexToRgb01(pal.secondary), c3 = hexToRgb01(pal.accent), bg = hexToRgb01(pal.bg);
        const u = n => gl.getUniformLocation(prog, n);
        gl.uniform2f(u('u_res'), canvas.width, canvas.height);
        gl.uniform1f(u('u_time'), t);
        gl.uniform1f(u('u_sub'), eTel.sub); gl.uniform1f(u('u_mid'), eTel.mid); gl.uniform1f(u('u_high'), eTel.high); gl.uniform1f(u('u_kick'), eTel.kick);
        gl.uniform1f(u('u_bright'), clamp(v.maxBrightness, 0.35, 1.0, 0.82));
        gl.uniform1f(u('u_speed'), clamp(v.speed, 0.2, 2.0, 0.85));
        gl.uniform1f(u('u_react'), clamp(v.reactivity, 0.2, 2.0, 1.0));
        gl.uniform1f(u('u_warp'), v.warp || 0); gl.uniform1f(u('u_gen'), v.generator || 0);
        gl.uniform3f(u('u_c1'), c1[0], c1[1], c1[2]); gl.uniform3f(u('u_c2'), c2[0], c2[1], c2[2]);
        gl.uniform3f(u('u_c3'), c3[0], c3[1], c3[2]); gl.uniform3f(u('u_bg'), bg[0], bg[1], bg[2]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } catch (err) { switchTo2DFallback('render error'); }
    } else { render2D(t, eTel); }
  }

  function mutateProcedural(silent) {
    // Auto-VJ (silent=true) must not wipe a live custom AI shader or yank the user out of an Animated Scene.
    if (silent && state.visual.customShader && state.visual.customShader.trim()) return;
    if (silent && state.visual.mode === 'scene') return;
    if (state.visual.mode === 'scene') {
      // Manual mutate while in Animated Scene: keep the scene, just mutate music seed & unlocked palette
      state.mutateSeed = (state.mutateSeed + 1) % 100;
      if (!state.paletteLocked) {
        const p = pick(PALETTE_PRESETS);
        state.palette = { primary: p.primary, secondary: p.secondary, accent: p.accent, bg: p.bg };
      }
      if (!silent) hooks.onSyncUI();
      return;
    }
    state.visual.customShader = '';
    state.visual.mode = 'procedural';
    state.visual.warp = Math.floor(Math.random() * WARPS.length);
    state.visual.generator = Math.floor(Math.random() * GENS.length);
    state.mutateSeed = (state.mutateSeed + 1) % 100;
    if (!state.paletteLocked) {
      const p = pick(PALETTE_PRESETS);
      state.palette = { primary: p.primary, secondary: p.secondary, accent: p.accent, bg: p.bg };
    }
    if (!silent) hooks.onSyncUI();
  }

  function resetVisuals() {
    state.visual.customShader = ''; state.visual.mode = 'scene'; state.visual.scene = 'lofi_room';
    state.visual.warp = 0; state.visual.generator = 0; activeKey = '';
    hooks.onSyncUI();
    hooks.onToast('Visuals reset to Lo-Fi Synth Room');
  }

  return {
    setHooks, init, resize, mutateProcedural, resetVisuals, validateCustomShader,
    setLiteMode, isLiteMode: () => liteMode,
    WARPS, GENS, WORLDS, SCENES,
    getRendererLabel: () => (state.visual.mode === 'scene' && !(state.visual.customShader && state.visual.customShader.trim()) ? 'Animated Scene (2D)' : rendererLabel)
  };
})();
