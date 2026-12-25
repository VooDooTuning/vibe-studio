import { clamp, state, Arrangement } from './state.js?v=2.10.1';
import { MidiState } from './midi-viz.js?v=2.10.1';

// =========================================================================
// ANIMATED SCENES ENGINE v2.10.0 (PAINTED LO-FI ROOM + PROCEDURAL SETS)
// =========================================================================
export const SCENES = [
  { id: 'lofi_room', name: 'Lo-Fi Synth Room (Painted)' },
  { id: 'midnight_drive', name: 'Midnight Highway Drift' },
  { id: 'orbital_cabin', name: 'Orbital Synth Cabin' }
];

export const SceneEngine = (() => {
  // Preload our painted Lo-Fi Synth Producer room artwork
  const roomImg = new Image();
  let roomImgReady = false;
  roomImg.onload = () => { roomImgReady = true; };
  roomImg.src = './assets/lofi-room.jpg?v=2.10.1';

  // Deterministic particle pools (zero per-frame GC churn)
  const rainDrops = Array.from({ length: 85 }, (_, i) => ({
    x: (Math.sin(i * 12.9898) * 43758.5453) % 1,
    y: (Math.sin(i * 78.233) * 24634.6345) % 1,
    spd: 0.35 + ((i * 37) % 100) / 140,
    len: 0.025 + ((i * 53) % 100) / 2200
  })).map(d => ({ x: Math.abs(d.x), y: Math.abs(d.y), spd: d.spd, len: d.len }));

  const dustMotes = Array.from({ length: 24 }, (_, i) => ({
    x: 0.62 + ((i * 17) % 36) / 100,
    y: 0.35 + ((i * 29) % 42) / 100,
    r: 1.0 + (i % 3) * 0.7,
    phase: i * 1.37,
    spd: 0.25 + (i % 5) * 0.12
  }));

  const stars = Array.from({ length: 130 }, (_, i) => ({
    x: Math.abs((Math.sin(i * 91.7 + 1.3) * 43758.5453) % 1),
    y: Math.abs((Math.sin(i * 47.3 + 4.1) * 19341.2817) % 1),
    z: 0.25 + ((i * 23) % 100) / 130,
    tw: i * 0.83
  }));

  // Exact mapped coordinates on our 1344x756 painted Lo-Fi Synth Room artwork
  const FAIRY_BULBS = [
    [0.701, 0.138], [0.718, 0.159], [0.736, 0.172], [0.761, 0.179], [0.788, 0.168],
    [0.812, 0.146], [0.839, 0.095], [0.881, 0.138], [0.918, 0.147], [0.941, 0.150],
    [0.971, 0.128], [0.927, 0.316], [0.950, 0.340], [0.961, 0.382], [0.980, 0.409]
  ];

  const SKYLINE_LIGHTS = [
    [0.102, 0.345], [0.175, 0.370], [0.228, 0.435], [0.260, 0.460],
    [0.372, 0.408], [0.438, 0.338], [0.462, 0.390], [0.135, 0.430]
  ];

  function hexToRgba(hex, alpha) {
    const h = String(hex || '#38bdf8').replace('#', '');
    const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0');
    const n = parseInt(full.slice(0, 6), 16) || 0;
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
  }

  // -------------------------------------------------------------------------
  // SCENE 1: PAINTED LO-FI SYNTH ROOM + LIVE 60FPS REACTIVE OVERLAYS
  // -------------------------------------------------------------------------
  function renderLofiRoom(ctx, w, h, t, tel, speed, react, bright) {
    const pal = state.palette;
    const arr = Arrangement.getCurrent();
    const bpm = clamp(state.bpm, 40, 300, 76);
    const beatPhase = (t * bpm) / 60;
    const headBob = Math.sin(beatPhase * Math.PI) * 0.5 + 0.5;
    const rainLvl = Math.max(state.fx.rain || 0, (!state.atmo.mute && state.atmo.voice === 'rain') ? state.atmo.vol : 0);

    ctx.fillStyle = pal.bg || '#070812';
    ctx.fillRect(0, 0, w, h);

    // Subtle camera breathing + microscopic kick pulse (keeps image & overlays 100% locked!)
    const imgW = roomImgReady ? roomImg.naturalWidth : 1344;
    const imgH = roomImgReady ? roomImg.naturalHeight : 756;
    const baseScale = Math.max(w / imgW, h / imgH);
    const zoom = 1.032 + tel.kick * 0.009 * react + Math.sin(t * 0.42) * 0.004;
    const drawW = imgW * baseScale * zoom;
    const drawH = imgH * baseScale * zoom;
    const panX = (w - drawW) * 0.5 + Math.sin(t * 0.36) * (w * 0.004);
    const panY = (h - drawH) * 0.5 + Math.cos(t * 0.28) * (h * 0.003) - headBob * (tel.sub * 2.2 * react);

    const ix = nx => panX + nx * drawW;
    const iy = ny => panY + ny * drawH;
    const sw = nw => nw * drawW;
    const sh = nh => nh * drawH;

    // 1. Base painted artwork
    if (roomImgReady) {
      ctx.drawImage(roomImg, panX, panY, drawW, drawH);
    } else {
      const bgGrad = ctx.createLinearGradient(0, 0, w, h);
      bgGrad.addColorStop(0, '#0f172a');
      bgGrad.addColorStop(1, '#1e1b4b');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);
    }

    // 2. Window rain & skyline bokeh shimmer (clipped cleanly to the window glass area)
    ctx.save();
    ctx.beginPath();
    ctx.rect(ix(0.075), iy(0.0), sw(0.422), sh(0.54));
    ctx.clip();

    // Subtle distant skyline twinkle
    SKYLINE_LIGHTS.forEach(([lx, ly], idx) => {
      const tw = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * (1.8 + idx * 0.4) + idx * 2.1));
      const rad = sw(0.007 + tel.high * 0.005 * react);
      const g = ctx.createRadialGradient(ix(lx), iy(ly), 0, ix(lx), iy(ly), rad);
      g.addColorStop(0, idx % 2 === 0 ? `rgba(253,224,71,${0.32 * tw})` : hexToRgba(pal.primary, 0.34 * tw));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(ix(lx), iy(ly), rad, 0, Math.PI * 2); ctx.fill();
    });

    // Live rain streaks scaled by state.fx.rain (gentle ambient mist even at 0.05)
    const activeRain = Math.max(rainLvl, 0.06);
    const dropCount = Math.floor(14 + activeRain * 70);
    ctx.lineCap = 'round';
    for (let i = 0; i < dropCount; i++) {
      const d = rainDrops[i];
      const ry = (d.y + t * d.spd * (0.55 + activeRain * 0.85) * speed) % 1.0;
      const rx = (d.x + ry * 0.08) % 1.0;
      const x1 = ix(0.075 + rx * 0.422);
      const y1 = iy(ry * 0.54);
      const len = sh(d.len * (0.7 + activeRain * 0.9));
      ctx.strokeStyle = `rgba(186,220,255,${0.12 + activeRain * 0.28})`;
      ctx.lineWidth = Math.max(0.8, sw(0.0009));
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - len * 0.16, y1 + len);
      ctx.stroke();
    }

    // Occasional soft distant cloud lightning flash on big DROP kicks when raining
    if (rainLvl > 0.15 && arr.name === 'DROP' && tel.kick > 0.82) {
      ctx.fillStyle = hexToRgba(pal.primary, (tel.kick - 0.8) * 0.45);
      ctx.fillRect(ix(0.075), iy(0.0), sw(0.422), sh(0.54));
    }
    ctx.restore();

    // 3. Live CRT Oscilloscope Screen (x: 0.157..0.236, y: 0.578..0.715)
    ctx.save();
    const crtX = ix(0.156), crtY = iy(0.579), crtW = sw(0.081), crtH = sh(0.136);
    ctx.translate(crtX + crtW * 0.5, crtY + crtH * 0.5);
    ctx.rotate(-0.042);
    // Dark phosphor screen backdrop so the live waveform replaces the static wave cleanly
    const scrGrad = ctx.createRadialGradient(0, 0, crtW * 0.05, 0, 0, crtW * 0.72);
    scrGrad.addColorStop(0, 'rgba(12, 42, 54, 0.92)');
    scrGrad.addColorStop(1, 'rgba(4, 15, 22, 0.96)');
    ctx.fillStyle = scrGrad;
    ctx.beginPath();
    ctx.roundRect(-crtW * 0.48, -crtH * 0.47, crtW * 0.96, crtH * 0.94, Math.max(4, sw(0.006)));
    ctx.fill();
    ctx.clip();

    // Faint phosphor grid
    ctx.strokeStyle = hexToRgba(pal.primary, 0.14);
    ctx.lineWidth = 0.8;
    for (let gx = -3; gx <= 3; gx++) {
      const px = (gx / 4) * crtW * 0.48;
      ctx.beginPath(); ctx.moveTo(px, -crtH * 0.5); ctx.lineTo(px, crtH * 0.5); ctx.stroke();
    }
    for (let gy = -2; gy <= 2; gy++) {
      const py = (gy / 3) * crtH * 0.48;
      ctx.beginPath(); ctx.moveTo(-crtW * 0.5, py); ctx.lineTo(crtW * 0.5, py); ctx.stroke();
    }

    // Real-time reactive CRT waveform
    const amp = crtH * (0.14 + tel.sub * 0.24 * react + tel.kick * 0.12 * react);
    ctx.strokeStyle = pal.primary || '#38bdf8';
    ctx.shadowColor = pal.primary || '#38bdf8';
    ctx.shadowBlur = Math.max(4, sw(0.008));
    ctx.lineWidth = Math.max(1.4, sw(0.0017));
    ctx.beginPath();
    const pts = 36;
    for (let i = 0; i <= pts; i++) {
      const u = i / pts;
      const px = (u - 0.5) * crtW * 0.9;
      const w1 = Math.sin(u * Math.PI * 5.0 - t * (5.0 + speed * 3.0));
      const w2 = Math.sin(u * Math.PI * 11.0 + t * 8.5) * (0.25 + tel.mid * 0.7 * react);
      const w3 = Math.cos(u * Math.PI * 19.0 - t * 14.0) * (tel.high * 0.45 * react);
      const py = (w1 * 0.65 + w2 * 0.25 + w3 * 0.15) * amp;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();

    // 4. Cassette Deck Dual Analog VU Meters (L & R bouncing needles!)
    const vuCenters = [
      { cx: ix(0.330), cy: iy(0.692), val: clamp(0.18 + tel.sub * 0.85 * react + tel.kick * 0.25, 0.1, 1, 0.2) },
      { cx: ix(0.357), cy: iy(0.688), val: clamp(0.15 + tel.mid * 0.85 * react + tel.high * 0.35, 0.1, 1, 0.2) }
    ];
    vuCenters.forEach(vu => {
      const r = sw(0.011);
      // Warm VU lamp glow
      const g = ctx.createRadialGradient(vu.cx, vu.cy - r * 0.4, 0, vu.cx, vu.cy - r * 0.4, r * 1.4);
      g.addColorStop(0, `rgba(255,210,125,${0.25 + vu.val * 0.25})`);
      g.addColorStop(1, 'rgba(255,180,80,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(vu.cx, vu.cy - r * 0.4, r * 1.4, 0, Math.PI * 2); ctx.fill();
      // Needle
      const ang = -Math.PI * 0.78 + vu.val * Math.PI * 0.56;
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.9)';
      ctx.lineWidth = Math.max(1.1, sw(0.0011));
      ctx.beginPath();
      ctx.moveTo(vu.cx, vu.cy);
      ctx.lineTo(vu.cx + Math.cos(ang) * r, vu.cy + Math.sin(ang) * r);
      ctx.stroke();
    });

    // 5. Mini Synthesizer Step-Sequencer Chasing LEDs (locked to live 16-step playhead!)
    const ph = MidiState.getPlayhead();
    const activeLed = ph.step % 8;
    for (let i = 0; i < 8; i++) {
      const frac = i / 7;
      const lx = ix(0.372 + frac * 0.182);
      const ly = iy(0.772 + frac * 0.072);
      const lit = (i === activeLed);
      const rad = sw(lit ? 0.0065 : 0.003);
      const col = lit ? (i % 4 === 0 ? pal.accent : pal.primary) : pal.secondary;
      const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, rad);
      g.addColorStop(0, hexToRgba(col, lit ? 0.95 : 0.3));
      g.addColorStop(1, hexToRgba(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(lx, ly, rad, 0, Math.PI * 2); ctx.fill();
    }

    // 6. Rising Translucent Coffee Mug Steam (x: 0.415, y: 0.655)
    ctx.save();
    for (let s = 0; s < 4; s++) {
      const prog = (t * 0.28 + s * 0.25) % 1.0;
      const sx = ix(0.410 + (s % 2) * 0.008) + Math.sin(prog * 5.0 + s * 2.0) * sw(0.007);
      const sy = iy(0.655 - prog * 0.095);
      const alpha = Math.sin(prog * Math.PI) * 0.22;
      const rad = sw(0.007 + prog * 0.014);
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad);
      g.addColorStop(0, `rgba(241, 245, 249, ${alpha})`);
      g.addColorStop(1, 'rgba(241, 245, 249, 0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(sx, sy, rad, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    // 7. Producer Glowing Headphone Ring Aura (pulsing cleanly on Kick!)
    const hpX = ix(0.681), hpY = iy(0.371);
    const hpR = sw(0.024 + tel.kick * 0.022 * react + tel.sub * 0.01 * react);
    const hpGrad = ctx.createRadialGradient(hpX, hpY, sw(0.005), hpX, hpY, hpR);
    hpGrad.addColorStop(0, hexToRgba(pal.primary, 0.35 + tel.kick * 0.45 * react));
    hpGrad.addColorStop(0.5, hexToRgba(pal.accent, 0.14 + tel.kick * 0.2 * react));
    hpGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = hpGrad;
    ctx.beginPath(); ctx.arc(hpX, hpY, hpR, 0, Math.PI * 2); ctx.fill();

    // 8. Articulated Desk Lamp Warm Glow Cone + Floating Golden Dust Motes
    const lampX = ix(0.808), lampY = iy(0.448);
    const lampPulse = 0.22 + tel.sub * 0.14 * react + tel.kick * 0.10 * react;
    const lampGrad = ctx.createRadialGradient(lampX, lampY, sw(0.01), lampX - sw(0.05), lampY + sh(0.14), sw(0.28));
    lampGrad.addColorStop(0, `rgba(255, 226, 150, ${lampPulse})`);
    lampGrad.addColorStop(0.45, `rgba(251, 180, 75, ${lampPulse * 0.42})`);
    lampGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = lampGrad;
    ctx.beginPath(); ctx.arc(lampX - sw(0.04), lampY + sh(0.12), sw(0.28), 0, Math.PI * 2); ctx.fill();

    // Drifting golden dust motes in the lamp light
    dustMotes.forEach(m => {
      const mx = ix(m.x + Math.sin(t * m.spd + m.phase) * 0.015);
      const my = iy(m.y - ((t * 0.012 * m.spd + m.phase) % 0.18));
      const ma = 0.18 + 0.25 * (0.5 + 0.5 * Math.sin(t * 2.1 + m.phase));
      ctx.fillStyle = `rgba(254, 240, 178, ${ma})`;
      ctx.beginPath(); ctx.arc(mx, my, m.r * (drawW / 1344), 0, Math.PI * 2); ctx.fill();
    });

    // 9. Bookshelf Fairy Lights Twinkle (sparkles on high frequencies)
    FAIRY_BULBS.forEach(([bx, by], idx) => {
      const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * (2.2 + (idx % 4) * 0.7) + idx * 1.9));
      const rad = sw(0.011 + tel.high * 0.012 * react) * tw;
      const g = ctx.createRadialGradient(ix(bx), iy(by), 0, ix(bx), iy(by), rad);
      g.addColorStop(0, `rgba(255, 242, 188, ${0.58 * tw})`);
      g.addColorStop(0.5, `rgba(251, 191, 36, ${0.22 * tw})`);
      g.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(ix(bx), iy(by), rad, 0, Math.PI * 2); ctx.fill();
    });

    // 10. Subtle palette ambient color-grade so presets harmonize with the room
    const moodGrad = ctx.createLinearGradient(0, 0, w, h);
    moodGrad.addColorStop(0, hexToRgba(pal.primary, 0.07 + tel.sub * 0.06 * react));
    moodGrad.addColorStop(1, hexToRgba(pal.accent, 0.06 + tel.kick * 0.07 * react));
    ctx.fillStyle = moodGrad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    // Soft cinema vignette & brightness cap
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.45, Math.min(w, h) * 0.32, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(2,4,10,${clamp(0.45 + (1 - bright) * 0.35, 0.25, 0.75, 0.45)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }

  // -------------------------------------------------------------------------
  // SCENE 2: MIDNIGHT HIGHWAY DRIFT (PROCEDURAL 60FPS RETRO COCKPIT)
  // -------------------------------------------------------------------------
  function renderMidnightDrive(ctx, w, h, t, tel, speed, react, bright) {
    const pal = state.palette;
    const bpm = clamp(state.bpm, 40, 300, 132);
    const roadSpeed = (bpm / 120) * (0.8 + speed * 0.65);
    const horizY = h * 0.47;
    const sway = Math.sin(t * 0.65) * w * 0.018;
    const rainLvl = Math.max(state.fx.rain || 0, (!state.atmo.mute && state.atmo.voice === 'rain') ? state.atmo.vol : 0);

    // 1. Deep Synthwave Night Sky
    const sky = ctx.createLinearGradient(0, 0, 0, horizY);
    sky.addColorStop(0, pal.bg || '#06030d');
    sky.addColorStop(0.65, hexToRgba(pal.secondary, 0.38));
    sky.addColorStop(1, hexToRgba(pal.accent, 0.55));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, horizY + 2);

    // Twinkling stars
    stars.slice(0, 65).forEach(s => {
      const sy = s.y * horizY * 0.78;
      const tw = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 2.5 + s.tw));
      ctx.fillStyle = `rgba(255,255,255,${tw * 0.65})`;
      ctx.fillRect(s.x * w, sy, 1.5 * s.z, 1.5 * s.z);
    });

    // 2. Giant Audio-Reactive Retro Sun / Moon on Horizon
    const sunX = w * 0.5 + sway * 0.4;
    const sunY = horizY - h * 0.08;
    const sunR = Math.min(w, h) * (0.14 + tel.sub * 0.032 * react + tel.kick * 0.025 * react);
    ctx.save();
    ctx.shadowColor = pal.accent || '#f472b6';
    ctx.shadowBlur = 30 + tel.kick * 25 * react;
    const sunGrad = ctx.createLinearGradient(sunX, sunY - sunR, sunX, sunY + sunR);
    sunGrad.addColorStop(0, pal.accent || '#fde047');
    sunGrad.addColorStop(0.55, pal.primary || '#f472b6');
    sunGrad.addColorStop(1, pal.secondary || '#a855f7');
    ctx.fillStyle = sunGrad;
    ctx.beginPath(); ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // Retro horizontal scanline slices across lower half of sun
    ctx.fillStyle = pal.bg || '#06030d';
    for (let i = 0; i < 6; i++) {
      const sy = sunY + sunR * (0.15 + i * 0.14);
      const shSlice = sunR * (0.025 + i * 0.012);
      ctx.fillRect(sunX - sunR - 2, sy, sunR * 2 + 4, shSlice);
    }

    // 3. Parallax Mountain & City Skyline Silhouette
    ctx.fillStyle = '#090614';
    ctx.beginPath();
    ctx.moveTo(0, horizY);
    for (let x = 0; x <= 24; x++) {
      const u = x / 24;
      const peak = Math.abs(Math.sin(u * 9.5 + 0.6)) * h * 0.085 + Math.abs(Math.cos(u * 17.0)) * h * 0.035;
      const centerDip = 1.0 - 0.65 * Math.exp(-Math.pow((u - 0.5) * 4.5, 2));
      ctx.lineTo(u * w, horizY - peak * centerDip);
    }
    ctx.lineTo(w, horizY);
    ctx.closePath();
    ctx.fill();

    // Horizon neon bloom bar
    const hGlow = ctx.createLinearGradient(0, horizY - 12, 0, horizY + 24);
    hGlow.addColorStop(0, 'rgba(0,0,0,0)');
    hGlow.addColorStop(0.45, hexToRgba(pal.primary, 0.55 + tel.kick * 0.35 * react));
    hGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hGlow;
    ctx.fillRect(0, horizY - 12, w, 36);

    // 4. Perspective Endless Neon Highway
    const roadGrad = ctx.createLinearGradient(0, horizY, 0, h);
    roadGrad.addColorStop(0, '#0c081a');
    roadGrad.addColorStop(1, '#040308');
    ctx.fillStyle = roadGrad;
    ctx.fillRect(0, horizY, w, h - horizY);

    // Side cyber-grid lines flanking the highway
    ctx.strokeStyle = hexToRgba(pal.secondary, 0.32 + tel.mid * 0.25 * react);
    ctx.lineWidth = 1.2;
    const vanishX = w * 0.5 + sway;
    for (let i = -8; i <= 8; i++) {
      if (Math.abs(i) <= 1) continue;
      ctx.beginPath();
      ctx.moveTo(vanishX + i * w * 0.025, horizY);
      ctx.lineTo(vanishX + i * w * 0.24, h);
      ctx.stroke();
    }
    // Scrolling horizontal perspective stripes
    for (let i = 0; i < 12; i++) {
      const z = ((i / 12) + (t * roadSpeed * 0.45)) % 1.0;
      const y = horizY + Math.pow(z, 2.3) * (h - horizY);
      ctx.strokeStyle = hexToRgba(pal.primary, z * (0.28 + tel.sub * 0.35 * react));
      ctx.lineWidth = 0.8 + z * 2.0;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    // Asphalt highway trapezoid
    ctx.fillStyle = '#090912';
    ctx.beginPath();
    ctx.moveTo(vanishX - w * 0.03, horizY);
    ctx.lineTo(vanishX + w * 0.03, horizY);
    ctx.lineTo(vanishX + w * 0.34, h);
    ctx.lineTo(vanishX - w * 0.34, h);
    ctx.closePath();
    ctx.fill();

    // Glowing highway edges + passing dashed center lines & overhead streetlights
    ctx.strokeStyle = hexToRgba(pal.primary, 0.85);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(vanishX - w * 0.03, horizY); ctx.lineTo(vanishX - w * 0.34, h);
    ctx.moveTo(vanishX + w * 0.03, horizY); ctx.lineTo(vanishX + w * 0.34, h);
    ctx.stroke();

    for (let i = 0; i < 8; i++) {
      const z = ((i / 8) + (t * roadSpeed * 0.9)) % 1.0;
      const z2 = Math.min(1.0, z + 0.055);
      const y1 = horizY + Math.pow(z, 2.2) * (h - horizY);
      const y2 = horizY + Math.pow(z2, 2.2) * (h - horizY);
      ctx.strokeStyle = hexToRgba(pal.accent, z * 0.9);
      ctx.lineWidth = 1.5 + z * 4.5;
      ctx.beginPath(); ctx.moveTo(vanishX, y1); ctx.lineTo(vanishX, y2); ctx.stroke();

      // Passing neon streetlamps
      const lampSpread = w * (0.045 + Math.pow(z, 2.1) * 0.38);
      const lampY = horizY - Math.pow(z, 1.8) * h * 0.24;
      const lr = 2 + z * 16;
      [-1, 1].forEach(side => {
        const lx = vanishX + side * lampSpread;
        const g = ctx.createRadialGradient(lx, lampY, 0, lx, lampY, lr * 1.8);
        g.addColorStop(0, hexToRgba(side < 0 ? pal.primary : pal.accent, z * 0.8));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(lx, lampY, lr * 1.8, 0, Math.PI * 2); ctx.fill();
      });
    }

    // 5. Windshield Rain & Gentle Wiper when fx.rain > 0.01
    if (rainLvl > 0.01) {
      const count = Math.floor(15 + rainLvl * 60);
      ctx.strokeStyle = `rgba(200,230,255,${0.18 + rainLvl * 0.35})`;
      ctx.lineWidth = 1.1;
      for (let i = 0; i < count; i++) {
        const d = rainDrops[i];
        const ry = (d.y + t * d.spd * 1.3) % 0.72;
        const rx = d.x;
        ctx.beginPath();
        ctx.moveTo(rx * w, ry * h);
        ctx.lineTo(rx * w + (rx - 0.5) * 18, ry * h + 18);
        ctx.stroke();
      }
    }

    // 6. Retro Sports Car Cockpit Dashboard + Live 16-Band Center EQ
    const dashY = h * 0.70;
    ctx.fillStyle = '#07080f';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, dashY + h * 0.03);
    ctx.quadraticCurveTo(w * 0.25, dashY - h * 0.03, w * 0.5, dashY);
    ctx.quadraticCurveTo(w * 0.75, dashY - h * 0.03, w, dashY + h * 0.03);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    // Neon rim along dashboard top
    ctx.strokeStyle = hexToRgba(pal.primary, 0.45 + tel.kick * 0.35 * react);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, dashY + h * 0.03);
    ctx.quadraticCurveTo(w * 0.25, dashY - h * 0.03, w * 0.5, dashY);
    ctx.quadraticCurveTo(w * 0.75, dashY - h * 0.03, w, dashY + h * 0.03);
    ctx.stroke();

    // Center Dash Live 16-Band Audio EQ
    const eqW = Math.min(w * 0.32, 320), eqH = h * 0.085;
    const eqX = (w - eqW) * 0.5, eqY = dashY + h * 0.025;
    ctx.fillStyle = 'rgba(2, 6, 18, 0.85)';
    ctx.strokeStyle = hexToRgba(pal.primary, 0.35);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(eqX - 8, eqY - 6, eqW + 16, eqH + 12, 8); ctx.fill(); ctx.stroke();
    const bars = 16;
    const bw = eqW / bars;
    for (let i = 0; i < bars; i++) {
      const band = i < 5 ? tel.sub : (i < 11 ? tel.mid : tel.high);
      const wave = 0.22 + 0.78 * Math.abs(Math.sin(t * 7.0 + i * 0.65));
      const bh = clamp((0.12 + band * 0.95 * react * wave + tel.kick * 0.22) * eqH, 3, eqH, 6);
      ctx.fillStyle = i % 3 === 0 ? pal.accent : (i % 2 === 0 ? pal.primary : pal.secondary);
      ctx.fillRect(eqX + i * bw + 2, eqY + eqH - bh, Math.max(2, bw - 4), bh);
    }

    // Left-side silhouetted steering wheel (gently swaying!)
    const swX = w * 0.23, swY = h * 0.84, swR = Math.min(w, h) * 0.16;
    ctx.save();
    ctx.translate(swX, swY);
    ctx.rotate(Math.sin(t * 0.65) * 0.12);
    ctx.strokeStyle = '#111424';
    ctx.lineWidth = Math.max(8, swR * 0.14);
    ctx.beginPath(); ctx.arc(0, 0, swR, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    ctx.strokeStyle = hexToRgba(pal.primary, 0.35);
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, swR, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
    ctx.restore();

    // Subtle brightness cap vignette
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.45, Math.min(w, h) * 0.28, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(2,3,8,${clamp(0.4 + (1 - bright) * 0.35, 0.25, 0.75, 0.4)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }

  // -------------------------------------------------------------------------
  // SCENE 3: ORBITAL SYNTH CABIN (STARSHIP DECK + RINGED PLANET + HOLO SCOPE)
  // -------------------------------------------------------------------------
  function renderOrbitalCabin(ctx, w, h, t, tel, speed, react, bright) {
    const pal = state.palette;
    const arr = Arrangement.getCurrent();
    const warpMul = arr.name === 'DROP' ? 2.6 : (arr.name === 'BUILD' ? 1.7 : 1.0);

    // 1. Deep Space + Layered Aurora Nebula
    ctx.fillStyle = pal.bg || '#03050e';
    ctx.fillRect(0, 0, w, h);

    const neb1 = ctx.createRadialGradient(w * 0.28, h * 0.32, 10, w * 0.32, h * 0.36, Math.max(w, h) * 0.52);
    neb1.addColorStop(0, hexToRgba(pal.secondary, 0.28 + tel.sub * 0.18 * react));
    neb1.addColorStop(0.55, hexToRgba(pal.primary, 0.12));
    neb1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = neb1;
    ctx.fillRect(0, 0, w, h);

    const neb2 = ctx.createRadialGradient(w * 0.75, h * 0.28, 10, w * 0.72, h * 0.3, Math.max(w, h) * 0.45);
    neb2.addColorStop(0, hexToRgba(pal.accent, 0.22 + tel.mid * 0.16 * react));
    neb2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = neb2;
    ctx.fillRect(0, 0, w, h);

    // 2. Parallax Starfield (streaks subtly during DROP!)
    stars.forEach(s => {
      const drift = (t * 0.015 * s.z * speed * warpMul);
      const sx = ((s.x + drift) % 1.0) * w;
      const sy = s.y * h * 0.76;
      const tw = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 2.2 + s.tw));
      ctx.strokeStyle = `rgba(226, 240, 255, ${tw * (0.4 + s.z * 0.55)})`;
      ctx.lineWidth = Math.max(1.0, s.z * 2.0);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - (warpMul > 1.2 ? s.z * warpMul * 5.5 : 1.2), sy);
      ctx.stroke();
    });

    // 3. Drifting Ringed Gas Giant Planet
    const px = w * 0.54 + Math.sin(t * 0.12) * w * 0.025;
    const py = h * 0.34 + Math.cos(t * 0.09) * h * 0.015;
    const pr = Math.min(w, h) * (0.14 + tel.sub * 0.015 * react);

    // Back half of planetary rings
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-0.28);
    ctx.strokeStyle = hexToRgba(pal.primary, 0.35 + tel.high * 0.25 * react);
    ctx.lineWidth = pr * 0.16;
    ctx.beginPath(); ctx.ellipse(0, 0, pr * 2.25, pr * 0.45, 0, Math.PI, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = hexToRgba(pal.accent, 0.22);
    ctx.lineWidth = pr * 0.06;
    ctx.beginPath(); ctx.ellipse(0, 0, pr * 2.6, pr * 0.54, 0, Math.PI, Math.PI * 2); ctx.stroke();
    ctx.restore();

    // Planet sphere with lit crescent + shadow
    const pGrad = ctx.createRadialGradient(px - pr * 0.35, py - pr * 0.35, pr * 0.1, px, py, pr);
    pGrad.addColorStop(0, pal.primary || '#7dd3fc');
    pGrad.addColorStop(0.55, pal.secondary || '#312e81');
    pGrad.addColorStop(1, '#04050e');
    ctx.fillStyle = pGrad;
    ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();

    // Atmospheric rim glow
    ctx.strokeStyle = hexToRgba(pal.primary, 0.5 + tel.kick * 0.35 * react);
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.stroke();

    // Front half of planetary rings
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-0.28);
    ctx.strokeStyle = hexToRgba(pal.primary, 0.52 + tel.high * 0.28 * react);
    ctx.lineWidth = pr * 0.16;
    ctx.beginPath(); ctx.ellipse(0, 0, pr * 2.25, pr * 0.45, 0, 0, Math.PI); ctx.stroke();
    ctx.restore();

    // 4. Holographic Audio Ring Projected Above Console
    const hx = w * 0.25, hy = h * 0.52, hr = Math.min(w, h) * 0.085;
    ctx.save();
    ctx.strokeStyle = hexToRgba(pal.primary, 0.65);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const mod = 1.0 + Math.sin(a * 6 + t * 4) * (0.08 + tel.mid * 0.26 * react) + Math.cos(a * 12 - t * 6) * (tel.high * 0.16 * react);
      const rr = hr * mod + tel.kick * 8 * react;
      const vx = hx + Math.cos(a) * rr, vy = hy + Math.sin(a) * rr * 0.85;
      if (i === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // 5. Starship Cabin Viewport Struts & Console Foreground
    ctx.strokeStyle = '#090d1a';
    ctx.lineWidth = Math.max(12, w * 0.018);
    ctx.beginPath();
    ctx.moveTo(w * 0.16, 0); ctx.lineTo(w * 0.06, h * 0.72);
    ctx.moveTo(w * 0.84, 0); ctx.lineTo(w * 0.94, h * 0.72);
    ctx.stroke();

    // Console silhouette + rhythmic blinking LEDs synced to MidiState step
    const conY = h * 0.71;
    ctx.fillStyle = '#060914';
    ctx.beginPath();
    ctx.moveTo(0, h); ctx.lineTo(0, conY);
    ctx.lineTo(w * 0.18, conY - h * 0.025);
    ctx.lineTo(w * 0.82, conY - h * 0.025);
    ctx.lineTo(w, conY); ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = hexToRgba(pal.primary, 0.4 + tel.sub * 0.3 * react);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, conY); ctx.lineTo(w * 0.18, conY - h * 0.025);
    ctx.lineTo(w * 0.82, conY - h * 0.025); ctx.lineTo(w, conY);
    ctx.stroke();

    const ph = MidiState.getPlayhead();
    for (let i = 0; i < 16; i++) {
      const lx = w * (0.24 + (i / 15) * 0.52);
      const ly = conY + h * 0.012;
      const on = (i === ph.step);
      ctx.fillStyle = on ? (pal.accent || '#f472b6') : hexToRgba(pal.primary, i % 4 === 0 ? 0.42 : 0.18);
      ctx.beginPath(); ctx.arc(lx, ly, on ? 4.2 : 2.2, 0, Math.PI * 2); ctx.fill();
    }

    const vig = ctx.createRadialGradient(w * 0.5, h * 0.42, Math.min(w, h) * 0.3, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(2,4,10,${clamp(0.42 + (1 - bright) * 0.35, 0.25, 0.75, 0.42)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }

  function renderScene(ctx, w, h, sceneId, t, tel) {
    if (!ctx) return;
    const v = state.visual;
    const speed = clamp(v.speed, 0.2, 2.0, 0.85);
    const react = clamp(v.reactivity, 0.2, 2.0, 1.0);
    const bright = clamp(v.maxBrightness, 0.35, 1.0, 0.82);
    if (sceneId === 'midnight_drive') {
      renderMidnightDrive(ctx, w, h, t, tel, speed, react, bright);
    } else if (sceneId === 'orbital_cabin') {
      renderOrbitalCabin(ctx, w, h, t, tel, speed, react, bright);
    } else {
      renderLofiRoom(ctx, w, h, t, tel, speed, react, bright);
    }
  }

  return { SCENES, renderScene };
})();
