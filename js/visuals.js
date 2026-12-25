import { clamp, pick, hexToRgb01, PALETTE_PRESETS, state } from './state.js?v=2.9.0';
import { AudioEngine } from './audio-engine.js?v=2.9.0';

// =========================================================================
// 6. WEBGL1 / GLSL ES 1.00 VISUAL ENGINE + 2D FALLBACK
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

  let canvas, gl = null, ctx2d = null, rendererLabel = 'initializing';
  let activeProgram = null, activeKey = '', startTime = performance.now();
  const progCache = new Map();
  let quadBuf = null;

  // Lite Visuals (v2.8.3, Will's tablet saver): OFF by default. When ON, the
  // visualizer renders a calm near-static frame at tiny resolution and ~4fps,
  // with audio telemetry zeroed — for devices that can't run the full shader
  // show. Persisted per device in localStorage; audio is never touched.
  let liteMode = false;
  try { liteMode = localStorage.getItem('vibeLiteVisuals') === '1'; } catch (e) {}
  let lastLiteDraw = 0;
  function setLiteMode(on) {
    liteMode = !!on;
    try { localStorage.setItem('vibeLiteVisuals', liteMode ? '1' : '0'); } catch (e) {}
    lastLiteDraw = 0;
    resize();
  }

  const VERT_SRC = 'attribute vec2 a_pos; void main(){ gl_Position = vec4(a_pos, 0.0, 1.0); }';
  const PROC_FRAG = `
    precision mediump float;
    uniform vec2 u_res;
    uniform float u_time, u_sub, u_mid, u_high, u_kick, u_bright, u_speed, u_react;
    uniform float u_warp, u_gen;
    uniform vec3 u_c1, u_c2, u_c3, u_bg;

    vec3 toneMap(vec3 col, float cap) {
      col = max(col, vec3(0.0));
      col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
      return clamp(col, 0.0, cap);
    }

    void main() {
      vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / max(min(u_res.x, u_res.y), 1.0);
      float t = u_time * (0.4 + u_speed * 0.65);
      float r = length(uv);
      float a = atan(uv.y, uv.x);
      vec2 p = uv;

      if (u_warp < 0.5) {
        float ang = cos(a * 2.0) * 0.65 + sin(a) * 0.35;
        p = vec2(ang, 0.45 / max(r, 0.08) - t * 0.6);
      } else if (u_warp < 1.5) {
        float sector = 1.04719755;
        float ka = abs(mod(abs(a), sector) - sector * 0.5);
        p = vec2(cos(ka), sin(ka)) * r * (1.2 + u_kick * 0.25 * u_react);
      } else if (u_warp < 2.5) {
        p += 0.14 * vec2(sin(uv.y * 5.0 + t), cos(uv.x * 5.0 - t * 1.1));
      } else if (u_warp < 3.5) {
        p = abs(uv) / max(dot(uv, uv), 0.12) - vec2(0.8 + 0.2 * sin(t));
      } else if (u_warp < 4.5) {
        float sa = a + r * 3.0 - t * 0.7;
        p = vec2(cos(sa), sin(sa)) * r;
      } else {
        float z = max(abs(uv.y) + 0.18, 0.18);
        p = vec2(uv.x / z, 1.0 / z + t * 1.4);
      }

      float v1 = 0.0, v2 = 0.0;
      if (u_gen < 0.5) {
        v1 = 0.5 + 0.5 * sin(p.x * 4.0 + t + sin(p.y * 3.0 - t));
        v2 = 0.5 + 0.5 * cos(p.y * 5.0 - t * 1.3 + u_mid * 2.5 * u_react);
      } else if (u_gen < 1.5) {
        v1 = 0.5 + 0.5 * sin(length(p) * 10.0 - t * 3.0 - u_sub * 4.0 * u_react);
        v2 = 0.5 + 0.5 * cos(p.x * 4.0 - p.y * 4.0 + t);
      } else if (u_gen < 2.5) {
        vec2 g = abs(fract(p * 3.0) - 0.5);
        v1 = smoothstep(0.08, 0.01, min(g.x, g.y));
        v2 = 0.5 + 0.5 * sin(p.y * 3.0 - t * 2.0);
      } else if (u_gen < 3.5) {
        vec2 q = fract(p * 2.2) - 0.5;
        v1 = 0.14 / max(length(q), 0.06);
        v2 = 0.5 + 0.5 * sin(r * 6.0 - t * 2.0);
      } else if (u_gen < 4.5) {
        float wave = sin(p.x * 3.5 + t) * 0.35 + sin(p.x * 7.0 - t * 1.4) * 0.15;
        v1 = 0.12 / max(abs(p.y - wave), 0.05);
        v2 = 0.5 + 0.5 * sin(p.x * 2.0 + t);
      } else {
        vec2 z = p * 0.85;
        float acc = 0.0;
        for (int i = 0; i < 4; i++) {
          z = abs(z) / max(dot(z, z), 0.15) - vec2(0.72 + 0.12 * sin(t * 0.6));
          acc += exp(-length(z) * 2.5);
        }
        v1 = clamp(acc * 0.45, 0.0, 1.5);
        v2 = 0.5 + 0.5 * sin(length(z) * 4.0 + t);
      }

      vec3 col = mix(u_bg, u_c1, clamp(v1 * 0.75, 0.0, 1.0));
      col = mix(col, u_c2, clamp(v2 * 0.55, 0.0, 1.0));
      col += u_c3 * pow(clamp(v1 * v2, 0.0, 1.0), 2.0) * (0.55 + u_kick * 0.9 * u_react + u_high * 0.7);
      col *= (0.85 + u_sub * 0.45 * u_react);
      gl_FragColor = vec4(toneMap(col, u_bright), 1.0);
    }
  `;

  function buildWorldFrag(worldId) {
    const wMap = { neon_rain: [0, 4], tunnel_pulse: [0, 3], liquid_plasma: [2, 1], cyber_grid: [5, 2], astral_void: [4, 0], fractal_core: [1, 5], deep_chamber: [3, 4] };
    const pair = wMap[worldId] || [0, 0];
    return PROC_FRAG.replace('u_warp <', String(pair[0]) + '.0 <').replace('u_gen <', String(pair[1]) + '.0 <');
  }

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

  function ensureProgram() {
    if (!gl) return null;
    const v = state.visual;
    if (v.customShader && v.customShader.trim()) {
      if (activeKey === 'custom:' + v.customShader.length && activeProgram) return activeProgram;
      try {
        const cleaned = v.customShader.replace(/```[a-z]*\n?/gi, '').replace(/```/g, '').trim();
        if (cleaned.indexOf('void main') === -1) throw new Error('Missing void main()');
        const tempProg = compileProgram(cleaned);
        if (activeProgram && activeKey.startsWith('custom:')) gl.deleteProgram(activeProgram);
        activeProgram = tempProg; activeKey = 'custom:' + v.customShader.length;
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
      const prog = compileProgram(v.mode === 'world' ? buildWorldFrag(v.world) : PROC_FRAG);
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
      const maxDim = 720;
      if (Math.max(w, h) > maxDim) { const s = maxDim / Math.max(w, h); w = Math.floor(w * s); h = Math.floor(h * s); }
    }
    if (liteMode) {
      const maxDim = 360;
      if (Math.max(w, h) > maxDim) { const s = maxDim / Math.max(w, h); w = Math.floor(w * s); h = Math.floor(h * s); }
    }
    canvas.width = Math.max(1, w); canvas.height = Math.max(1, h);
    if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function init() {
    canvas = document.getElementById('visCanvas');
    try {
      gl = canvas.getContext('webgl', { antialias: false, powerPreference: 'default' }) || canvas.getContext('experimental-webgl');
      if (!gl) throw new Error('No WebGL');
      quadBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      rendererLabel = 'WebGL1';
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
    const eTel = liteMode ? { sub: 0, mid: 0, high: 0, kick: 0 } : tel;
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
    // Auto-VJ (silent=true, fired on DROP/BREAKDOWN section changes) must not
    // wipe a live custom AI shader or reshuffle its palette — an MCP-set
    // customShader is an explicit choice, not a pattern to evolve past.
    // Manual mutates (silent=false) keep the old behavior, shader clear included.
    if (silent && state.visual.customShader && state.visual.customShader.trim()) return;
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
    state.visual.customShader = ''; state.visual.mode = 'procedural';
    state.visual.warp = 0; state.visual.generator = 0; activeKey = '';
    hooks.onSyncUI();
    hooks.onToast('Visuals reset');
  }

  return { setHooks, init, resize, mutateProcedural, resetVisuals, setLiteMode, isLiteMode: () => liteMode, WARPS, GENS, WORLDS, getRendererLabel: () => rendererLabel };
})();
