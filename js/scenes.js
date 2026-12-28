import { clamp, STEM_COLORS, state, Arrangement } from './state.js?v=2.14.1';
import { MidiState } from './midi-viz.js?v=2.14.1';
import { AudioEngine } from './audio-engine.js?v=2.14.1';

// =========================================================================
// ANIMATED SCENES ENGINE v2.12.2 (4 PAINTED ANIME/LO-FI/METAL SETS + MIDI-LIT KEYS + LOW-HZ BASS SCOPE)
// =========================================================================
export const SCENES = [
  { id: 'lofi_room', name: 'Lo-Fi Synth Room (Painted)' },
  { id: 'midnight_drive', name: 'Midnight Highway Drift (Painted)' },
  { id: 'orbital_cabin', name: 'Orbital Synth Cabin (Painted)' },
  { id: 'hellfire_arena', name: 'Hellfire Metal Pit (Painted)' }
];

export const SceneEngine = (() => {
  function loadArt(path) {
    const img = new Image();
    const entry = { img, ready: false };
    img.onload = () => { entry.ready = true; };
    img.src = path;
    return entry;
  }

  const artRoom = loadArt('./assets/lofi-room.jpg?v=2.14.1');
  const artDrive = loadArt('./assets/midnight-drive.jpg?v=2.14.1');
  const artOrbit = loadArt('./assets/orbital-cabin.jpg?v=2.14.1');
  const artHell = loadArt('./assets/hellfire-arena.jpg?v=2.14.1');

  // Deterministic particle pools (zero per-frame GC churn)
  const rainDrops = Array.from({ length: 90 }, (_, i) => ({
    x: Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1),
    y: Math.abs((Math.sin(i * 78.233) * 24634.6345) % 1),
    spd: 0.35 + ((i * 37) % 100) / 140,
    len: 0.025 + ((i * 53) % 100) / 2200
  }));

  const dustMotes = Array.from({ length: 24 }, (_, i) => ({
    x: 0.62 + ((i * 17) % 36) / 100,
    y: 0.35 + ((i * 29) % 42) / 100,
    r: 1.0 + (i % 3) * 0.7,
    phase: i * 1.37,
    spd: 0.25 + (i % 5) * 0.12
  }));

  const stars = Array.from({ length: 140 }, (_, i) => ({
    x: Math.abs((Math.sin(i * 91.7 + 1.3) * 43758.5453) % 1),
    y: Math.abs((Math.sin(i * 47.3 + 4.1) * 19341.2817) % 1),
    z: 0.25 + ((i * 23) % 100) / 130,
    tw: i * 0.83
  }));

  const embers = Array.from({ length: 70 }, (_, i) => ({
    x: 0.05 + (Math.abs((Math.sin(i * 43.7 + 2.1) * 31337.91) % 1) * 0.63),
    y: 0.05 + (Math.abs((Math.sin(i * 61.3 + 0.7) * 29713.43) % 1) * 0.67),
    spd: 0.14 + ((i * 31) % 100) / 280,
    r: 1.0 + (i % 4) * 0.65,
    phase: i * 1.13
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

  // Chromatic semitone layout for 2-octave synth keyboard lighting (25 keys: C..C+24)
  // Maps pitch class (0..11) -> { whiteIdx, isBlack }
  const PC_LAYOUT = [
    { w: 0, black: false },  // C
    { w: 0.65, black: true },// C#
    { w: 1, black: false },  // D
    { w: 1.65, black: true },// D#
    { w: 2, black: false },  // E
    { w: 3, black: false },  // F
    { w: 3.65, black: true },// F#
    { w: 4, black: false },  // G
    { w: 4.65, black: true },// G#
    { w: 5, black: false },  // A
    { w: 5.65, black: true },// A#
    { w: 6, black: false }   // B
  ];

  function hexToRgba(hex, alpha) {
    const h = String(hex || '#38bdf8').replace('#', '');
    const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0');
    const n = parseInt(full.slice(0, 6), 16) || 0;
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
  }

  // Collect currently sounding melodic/harmonic MIDI notes from the live soundtrack
  function getLiveMidiKeys() {
    const active = new Map(); // foldedMidi (0..28) -> { color, strength }
    if (!AudioEngine.isPlaying()) return active;
    const now = AudioEngine.getClockTime();
    const evs = MidiState.events;
    const MELODIC = new Set(['bass', 'chords', 'lead', 'arp', 'bells', 'choir']);
    for (let i = evs.length - 1; i >= 0; i--) {
      const e = evs[i];
      if (!e || !MELODIC.has(e.stem)) continue;
      if (e.time > now + 0.04) continue;
      const tail = e.time + Math.max(0.14, Math.min(e.dur, 1.4));
      if (tail < now - 0.06) {
        if (now - e.time > 3.5) break;
        continue;
      }
      // Fold MIDI pitch into 2-octave keyboard range (C3=48 .. E5=76)
      let m = Math.round(e.midi || 60);
      while (m < 48) m += 12;
      while (m > 76) m -= 12;
      const keyIdx = m - 48; // 0..28 (17 white keys)
      const age = Math.max(0, now - e.time);
      const decay = clamp(1 - age / Math.max(0.18, Math.min(e.dur + 0.08, 1.5)), 0.15, 1, 0.8);
      const strength = clamp(decay * (e.vel || 0.8), 0.15, 1, 0.8);
      const prev = active.get(keyIdx);
      if (!prev || strength > prev.strength) {
        active.set(keyIdx, { color: STEM_COLORS[e.stem] || state.palette.primary || '#38bdf8', strength });
      }
    }
    return active;
  }

  // Draw a perspective-correct MIDI-lit keyboard inside any 4-corner quad:
  // tl = back-left, tr = back-right, br = front-right, bl = front-left
  function drawPerspectiveMidiKeys(ctx, tl, tr, br, bl, whiteCount, activeKeys, sw) {
    if (!activeKeys || !activeKeys.size) return;
    const lerpPt = (u, v) => {
      const tx = tl[0] + (tr[0] - tl[0]) * u;
      const ty = tl[1] + (tr[1] - tl[1]) * u;
      const bx = bl[0] + (br[0] - bl[0]) * u;
      const by = bl[1] + (br[1] - bl[1]) * u;
      return [tx + (bx - tx) * v, ty + (by - ty) * v];
    };

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    activeKeys.forEach((info, keyIdx) => {
      const oct = Math.floor(keyIdx / 12);
      const pc = PC_LAYOUT[keyIdx % 12];
      const wPos = oct * 7 + pc.w;
      if (wPos < 0 || wPos >= whiteCount) return;

      const u0 = pc.black ? (wPos - 0.28) / whiteCount : (wPos + 0.06) / whiteCount;
      const u1 = pc.black ? (wPos + 0.34) / whiteCount : (wPos + 0.94) / whiteCount;
      const v0 = pc.black ? 0.02 : 0.06;
      const v1 = pc.black ? 0.58 : 0.98;

      const p0 = lerpPt(u0, v0);
      const p1 = lerpPt(u1, v0);
      const p2 = lerpPt(u1, v1);
      const p3 = lerpPt(u0, v1);

      ctx.shadowColor = info.color;
      ctx.shadowBlur = Math.max(6, sw(0.012));
      ctx.fillStyle = hexToRgba(info.color, (pc.black ? 0.85 : 0.68) * info.strength);
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      ctx.lineTo(p2[0], p2[1]);
      ctx.lineTo(p3[0], p3[1]);
      ctx.closePath();
      ctx.fill();

      // Bright inner LED glint near the back hinge of the pressed key
      const cPt = lerpPt((u0 + u1) * 0.5, pc.black ? 0.3 : 0.55);
      const rad = Math.max(4, sw(0.012));
      const glow = ctx.createRadialGradient(cPt[0], cPt[1], 0, cPt[0], cPt[1], rad);
      glow.addColorStop(0, `rgba(255,255,255,${0.55 * info.strength})`);
      glow.addColorStop(0.45, hexToRgba(info.color, 0.38 * info.strength));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(cPt[0], cPt[1], rad, 0, Math.PI * 2); ctx.fill();
    });
    ctx.restore();
  }

  // Draw a crisp CRT oscilloscope tuned STRICTLY to low-Hz bass & kick energy (20-260 Hz)
  function drawLowHzBassScope(ctx, cx, cy, crtW, crtH, rot, t, tel, speed, react, pal, sw, skew) {
    ctx.save();
    ctx.translate(cx, cy);
    if (rot) ctx.rotate(rot);
    if (skew && (skew.x || skew.y)) ctx.transform(1, skew.y || 0, skew.x || 0, 1, 0, 0);

    const scrGrad = ctx.createRadialGradient(0, 0, crtW * 0.05, 0, 0, crtW * 0.72);
    scrGrad.addColorStop(0, 'rgba(10, 36, 48, 0.94)');
    scrGrad.addColorStop(1, 'rgba(4, 13, 20, 0.97)');
    ctx.fillStyle = scrGrad;
    ctx.beginPath();
    ctx.roundRect(-crtW * 0.48, -crtH * 0.47, crtW * 0.96, crtH * 0.94, Math.max(4, sw(0.006)));
    ctx.fill();
    ctx.clip();

    // Phosphor grid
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

    // Strictly low-Hz bass amplitude (calm line on highs, deep weighty wave on bass/kick!)
    const lowEnergy = clamp((tel.bassSub !== undefined ? tel.bassSub : tel.sub) * 0.78 + tel.kick * 0.34, 0, 1.25, 0);
    const amp = crtH * (0.03 + lowEnergy * 0.34 * react);
    const bFreq = clamp(tel.bassFreq || 55, 32, 160, 55);
    const cycles = clamp(1.35 + (bFreq - 36) / 65, 1.3, 3.2, 2.0); // Smooth, slow low-Hz cycles

    // Soft phosphor afterglow trace
    ctx.strokeStyle = hexToRgba(pal.primary || '#38bdf8', 0.35);
    ctx.lineWidth = Math.max(3.2, sw(0.0036));
    ctx.beginPath();
    const pts = 40;
    for (let i = 0; i <= pts; i++) {
      const u = i / pts;
      const px = (u - 0.5) * crtW * 0.90;
      const env = Math.sin(u * Math.PI); // Smooth tapered window
      const w1 = Math.sin(u * Math.PI * 2 * cycles - t * (3.2 + speed * 1.8));
      const w2 = Math.sin(u * Math.PI * 4 * cycles - t * 5.0) * (0.16 * lowEnergy);
      const py = (w1 * 0.86 + w2 * 0.14) * amp * (0.35 + 0.65 * env);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Crisp core trace
    ctx.strokeStyle = pal.primary || '#38bdf8';
    ctx.shadowColor = pal.primary || '#38bdf8';
    ctx.shadowBlur = Math.max(5, sw(0.009));
    ctx.lineWidth = Math.max(1.5, sw(0.0018));
    ctx.stroke();

    // Tiny "LOW Hz" phosphor badge
    ctx.shadowBlur = 0;
    ctx.fillStyle = hexToRgba(pal.primary || '#38bdf8', 0.55);
    ctx.font = `600 ${Math.max(7, Math.round(crtH * 0.11))}px monospace`;
    ctx.fillText(`${Math.round(bFreq)}Hz SUB`, -crtW * 0.42, -crtH * 0.31);
    ctx.restore();
  }

  function coverTransform(art, w, h, zoom, offX, offY) {
    const imgW = art.ready ? art.img.naturalWidth : 1344;
    const imgH = art.ready ? art.img.naturalHeight : 756;
    const baseScale = Math.max(w / imgW, h / imgH);
    const drawW = imgW * baseScale * zoom;
    const drawH = imgH * baseScale * zoom;
    const panX = (w - drawW) * 0.5 + offX;
    const panY = (h - drawH) * 0.5 + offY;
    return {
      drawW, drawH, panX, panY,
      ix: nx => panX + nx * drawW,
      iy: ny => panY + ny * drawH,
      sw: nw => nw * drawW,
      sh: nh => nh * drawH
    };
  }

  // -------------------------------------------------------------------------
  // SCENE 1: PAINTED LO-FI SYNTH ROOM (MIDI-LIT KEYBOARD + LOW-HZ BASS CRT)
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

    const zoom = 1.032 + tel.kick * 0.009 * react + Math.sin(t * 0.42) * 0.004;
    const tr = coverTransform(
      artRoom, w, h, zoom,
      Math.sin(t * 0.36) * (w * 0.004),
      Math.cos(t * 0.28) * (h * 0.003) - headBob * (tel.sub * 2.2 * react)
    );
    const { ix, iy, sw, sh, panX, panY, drawW, drawH } = tr;

    // 1. Base painted artwork
    if (artRoom.ready) {
      ctx.drawImage(artRoom.img, panX, panY, drawW, drawH);
    } else {
      const bgGrad = ctx.createLinearGradient(0, 0, w, h);
      bgGrad.addColorStop(0, '#0f172a'); bgGrad.addColorStop(1, '#1e1b4b');
      ctx.fillStyle = bgGrad; ctx.fillRect(0, 0, w, h);
    }

    // 2. Window rain & skyline bokeh shimmer
    ctx.save();
    ctx.beginPath();
    ctx.rect(ix(0.075), iy(0.0), sw(0.422), sh(0.54));
    ctx.clip();

    SKYLINE_LIGHTS.forEach(([lx, ly], idx) => {
      const tw = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * (1.8 + idx * 0.4) + idx * 2.1));
      const rad = sw(0.007 + tel.high * 0.005 * react);
      const g = ctx.createRadialGradient(ix(lx), iy(ly), 0, ix(lx), iy(ly), rad);
      g.addColorStop(0, idx % 2 === 0 ? `rgba(253,224,71,${0.32 * tw})` : hexToRgba(pal.primary, 0.34 * tw));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(ix(lx), iy(ly), rad, 0, Math.PI * 2); ctx.fill();
    });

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
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - len * 0.16, y1 + len); ctx.stroke();
    }

    if (rainLvl > 0.15 && arr.name === 'DROP' && tel.kick > 0.82) {
      ctx.fillStyle = hexToRgba(pal.primary, (tel.kick - 0.8) * 0.45);
      ctx.fillRect(ix(0.075), iy(0.0), sw(0.422), sh(0.54));
    }
    ctx.restore();

    // 3. Back-of-Desk CRT Oscilloscope — tuned strictly to Low-Hz Bass & Kick!
    drawLowHzBassScope(
      ctx,
      ix(0.156) + sw(0.0405),
      iy(0.579) + sh(0.068),
      sw(0.081),
      sh(0.136),
      -0.042,
      t, tel, speed, react, pal, sw
    );

    // 4. Dual Cassette Deck Analog VU Meter Needles
    const vuMeters = [
      { cx: ix(0.332), cy: iy(0.692), lvl: clamp(tel.bassSub * 0.85 + tel.kick * 0.45, 0, 1, 0) },
      { cx: ix(0.356), cy: iy(0.691), lvl: clamp(tel.mid * 0.9 + tel.high * 0.4, 0, 1, 0) }
    ];
    vuMeters.forEach(m => {
      const ang = -Math.PI * 0.78 + m.lvl * Math.PI * 0.56;
      const nLen = sh(0.017);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.9)';
      ctx.lineWidth = Math.max(1.0, sw(0.0011));
      ctx.beginPath(); ctx.moveTo(m.cx, m.cy); ctx.lineTo(m.cx + Math.cos(ang) * nLen, m.cy + Math.sin(ang) * nLen); ctx.stroke();
    });

    // 5. Real MIDI-Lit Synth Keyboard (lights exact white/black keys from live MidiState!)
    const activeMidiKeys = getLiveMidiKeys();
    drawPerspectiveMidiKeys(
      ctx,
      [ix(0.423), iy(0.750)], // back-left
      [ix(0.625), iy(0.816)], // back-right
      [ix(0.604), iy(0.838)], // front-right
      [ix(0.408), iy(0.766)], // front-left
      17,
      activeMidiKeys,
      sw
    );

    // Subtle synth front-panel step LEDs synced to beat
    const curStep = MidiState.getPlayhead().step || 0;
    for (let s = 0; s < 8; s++) {
      const frac = s / 7;
      const lx = ix(0.382 + frac * 0.168);
      const ly = iy(0.779 + frac * 0.068);
      const active = (curStep % 8) === s;
      const glowR = sw(active ? 0.0085 : 0.0038);
      const col = active ? (pal.accent || '#f472b6') : (s % 2 === 0 ? pal.primary : pal.secondary);
      const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, glowR);
      g.addColorStop(0, hexToRgba(col, active ? 0.9 : 0.25));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(lx, ly, glowR, 0, Math.PI * 2); ctx.fill();
    }

    // 6. Coffee Mug Rising Steam
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const phase = (t * 0.55 + i * 0.33) % 1;
      const sx = ix(0.415 + (i - 1) * 0.008) + Math.sin(t * 2.1 + i * 2) * sw(0.005);
      const sy = iy(0.665 - phase * 0.09);
      const alpha = Math.sin(phase * Math.PI) * 0.28;
      ctx.strokeStyle = `rgba(226,232,240,${alpha})`;
      ctx.lineWidth = Math.max(1.5, sw(0.0028 * (1 + phase * 0.7)));
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(sx + Math.sin(t * 2.6 + i) * sw(0.008), sy - sh(0.025), sx - Math.cos(t * 2.0 + i) * sw(0.006), sy - sh(0.05));
      ctx.stroke();
    }
    ctx.restore();

    // 7. Kick-Reactive Headphone Ring Aura
    const hpX = ix(0.676), hpY = iy(0.362);
    const hpR = sw(0.028 + tel.kick * 0.018 * react + tel.bassSub * 0.01 * react);
    const hpGrad = ctx.createRadialGradient(hpX, hpY, sw(0.008), hpX, hpY, hpR);
    hpGrad.addColorStop(0, hexToRgba(pal.primary, 0.34 + tel.kick * 0.38 * react));
    hpGrad.addColorStop(0.55, hexToRgba(pal.accent, 0.14 + tel.kick * 0.22 * react));
    hpGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hpGrad;
    ctx.beginPath(); ctx.arc(hpX, hpY, hpR, 0, Math.PI * 2); ctx.fill();

    // 8. Desk Lamp Warm Glow + Floating Dust Motes
    const lampX = ix(0.805), lampY = iy(0.445);
    const lampPulse = 0.22 + 0.06 * Math.sin(t * 1.4) + tel.bassSub * 0.12 * react;
    const lampGrad = ctx.createRadialGradient(lampX, lampY, sw(0.01), lampX, lampY, sw(0.24));
    lampGrad.addColorStop(0, `rgba(253, 224, 140, ${lampPulse})`);
    lampGrad.addColorStop(0.45, `rgba(251, 146, 60, ${lampPulse * 0.42})`);
    lampGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lampGrad;
    ctx.beginPath(); ctx.arc(lampX, lampY, sw(0.24), 0, Math.PI * 2); ctx.fill();

    for (let i = 0; i < dustMotes.length; i++) {
      const m = dustMotes[i];
      const mx = ix(m.x + Math.sin(t * m.spd + m.phase) * 0.018);
      const my = iy(m.y - ((t * 0.012 * m.spd + m.phase * 0.1) % 0.18));
      const tw = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * 1.7 + m.phase));
      ctx.fillStyle = `rgba(254, 240, 180, ${0.28 * tw})`;
      ctx.beginPath(); ctx.arc(mx, my, m.r * (w / 1280), 0, Math.PI * 2); ctx.fill();
    }

    // 9. Bookshelf Fairy Lights Twinkle
    FAIRY_BULBS.forEach(([fx, fy], idx) => {
      const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * (2.2 + (idx % 4) * 0.45) + idx * 1.3));
      const r = sw(0.012 + tel.high * 0.008 * react);
      const g = ctx.createRadialGradient(ix(fx), iy(fy), 0, ix(fx), iy(fy), r);
      g.addColorStop(0, `rgba(255, 242, 178, ${0.42 * tw})`);
      g.addColorStop(0.5, `rgba(251, 191, 36, ${0.18 * tw})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(ix(fx), iy(fy), r, 0, Math.PI * 2); ctx.fill();
    });

    // 10. Subtle Palette Mood Grading & Brightness Cap
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const tint = ctx.createLinearGradient(0, 0, w, h);
    tint.addColorStop(0, hexToRgba(pal.primary, 0.07 + tel.bassSub * 0.05 * react));
    tint.addColorStop(1, hexToRgba(pal.accent, 0.06 + tel.kick * 0.05 * react));
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    if (bright < 0.99) {
      ctx.fillStyle = `rgba(2, 4, 10, ${clamp(1 - bright, 0, 0.62, 0.15)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  // -------------------------------------------------------------------------
  // SCENE 2: PAINTED MIDNIGHT HIGHWAY DRIFT (LIVE ROAD, SUN, RAIN & DASH EQ)
  // -------------------------------------------------------------------------
  function renderMidnightDrive(ctx, w, h, t, tel, speed, react, bright) {
    const pal = state.palette;
    const arr = Arrangement.getCurrent();
    const bpm = clamp(state.bpm, 40, 300, 114);
    const roadSpeed = (bpm / 60) * (0.85 + speed * 0.55) * (arr.name === 'DROP' ? 1.35 : 1.0);
    const rainLvl = Math.max(state.fx.rain || 0, (!state.atmo.mute && state.atmo.voice === 'rain') ? state.atmo.vol : 0);

    ctx.fillStyle = pal.bg || '#060312';
    ctx.fillRect(0, 0, w, h);

    // Subtle suspension sway + kick boost
    const swayX = Math.sin(t * 0.9) * (w * 0.0045);
    const swayY = Math.sin(t * 3.8) * (h * 0.0018) - tel.kick * (h * 0.004 * react);
    const zoom = 1.035 + tel.kick * 0.011 * react;
    const tr = coverTransform(artDrive, w, h, zoom, swayX, swayY);
    const { ix, iy, sw, sh, panX, panY, drawW, drawH } = tr;

    // 1. Base painted 1980s JDM cockpit artwork
    if (artDrive.ready) {
      ctx.drawImage(artDrive.img, panX, panY, drawW, drawH);
    } else {
      ctx.fillStyle = '#090314'; ctx.fillRect(0, 0, w, h);
    }

    // 2. Clipped Panoramic Windshield Overlay (Stars, Synthwave Sun, Scrolling Road, Rain)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ix(0.078), iy(0.088));
    ctx.lineTo(ix(0.922), iy(0.088));
    ctx.lineTo(ix(0.840), iy(0.458));
    ctx.lineTo(ix(0.160), iy(0.458));
    ctx.closePath();
    ctx.clip();

    const horizX = ix(0.500), horizY = iy(0.314);

    // Atmospheric twilight sky tint + twinkling stars above hills
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const skyGlow = ctx.createRadialGradient(horizX, horizY, sw(0.01), horizX, horizY, sw(0.38));
    skyGlow.addColorStop(0, hexToRgba(pal.accent || '#f59e0b', 0.34 + tel.bassSub * 0.22 * react));
    skyGlow.addColorStop(0.45, hexToRgba(pal.primary || '#ec4899', 0.20 + tel.mid * 0.14 * react));
    skyGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = skyGlow;
    ctx.fillRect(ix(0.07), iy(0.08), sw(0.86), sh(0.28));

    // Twinkling night sky stars
    for (let i = 0; i < 55; i++) {
      const s = stars[i];
      const sx = ix(0.10 + s.x * 0.80);
      const sy = iy(0.095 + s.y * 0.185);
      // Skip directly over the rearview mirror silhouette
      if (sx > ix(0.415) && sx < ix(0.585) && sy > iy(0.112) && sy < iy(0.205)) continue;
      const tw = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * 2.2 + s.tw));
      ctx.fillStyle = `rgba(226, 232, 240, ${0.48 * tw})`;
      ctx.beginPath(); ctx.arc(sx, sy, Math.max(0.8, sw(0.0012 * s.z)), 0, Math.PI * 2); ctx.fill();
    }

    // Audio-reactive Synthwave Horizon Sun (tucked cleanly below rearview mirror!)
    const sunR = sh(0.072 + tel.bassSub * 0.016 * react + tel.kick * 0.01 * react);
    const sunY = horizY - sunR * 0.28;
    ctx.save();
    ctx.beginPath();
    ctx.rect(ix(0.08), iy(0.202), sw(0.84), horizY - iy(0.202));
    ctx.clip();
    const sunG = ctx.createLinearGradient(horizX, sunY - sunR, horizX, sunY + sunR);
    sunG.addColorStop(0, pal.accent || '#fde047');
    sunG.addColorStop(0.55, pal.primary || '#ec4899');
    sunG.addColorStop(1, pal.secondary || '#22d3ee');
    ctx.fillStyle = sunG;
    ctx.beginPath(); ctx.arc(horizX, sunY, sunR, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.restore();

    // Moving perspective highway neon lane dashes & roadside light poles (y = 0.314 .. 0.458)
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const roadH = iy(0.460) - horizY;
    for (let i = 0; i < 12; i++) {
      const z = ((i / 12) + (t * roadSpeed * 0.48)) % 1;
      const z2 = z * z;
      const py = horizY + z2 * roadH;
      const dashLen = Math.max(2, z2 * sh(0.042));
      const dashW = Math.max(1.2, z2 * sw(0.009));

      // Glowing center dashed stripe
      ctx.strokeStyle = hexToRgba(pal.accent || '#fde047', 0.25 + z * 0.65);
      ctx.lineWidth = dashW;
      ctx.beginPath(); ctx.moveTo(horizX, py); ctx.lineTo(horizX, py + dashLen); ctx.stroke();

      // Side glowing highway reflectors / passing neon light streaks
      const spread = sw(0.032 + z2 * 0.36);
      const streakLen = sw(0.008 + z2 * 0.035);
      ctx.strokeStyle = hexToRgba(pal.secondary || '#22d3ee', 0.2 + z * 0.58);
      ctx.lineWidth = Math.max(1.2, z2 * 3.5);
      ctx.beginPath(); ctx.moveTo(horizX - spread, py); ctx.lineTo(horizX - spread - streakLen * 0.5, py + dashLen * 0.8); ctx.stroke();
      ctx.strokeStyle = hexToRgba(pal.primary || '#ec4899', 0.2 + z * 0.58);
      ctx.beginPath(); ctx.moveTo(horizX + spread, py); ctx.lineTo(horizX + spread + streakLen * 0.5, py + dashLen * 0.8); ctx.stroke();
    }

    // Horizon neon road sheen
    const sheenG = ctx.createLinearGradient(horizX, horizY, horizX, iy(0.458));
    sheenG.addColorStop(0, hexToRgba(pal.primary || '#ec4899', 0.24 + tel.kick * 0.22 * react));
    sheenG.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sheenG;
    ctx.beginPath();
    ctx.moveTo(horizX - sw(0.06), horizY);
    ctx.lineTo(horizX + sw(0.06), horizY);
    ctx.lineTo(horizX + sw(0.26), iy(0.458));
    ctx.lineTo(horizX - sw(0.26), iy(0.458));
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Windshield rain streaks when rain FX is active
    if (rainLvl > 0.02) {
      const cnt = Math.floor(18 + rainLvl * 65);
      ctx.lineCap = 'round';
      for (let i = 0; i < cnt; i++) {
        const d = rainDrops[i];
        const ry = (d.y + t * d.spd * (0.9 + rainLvl) * speed) % 1;
        const x1 = ix(0.10 + d.x * 0.80);
        const y1 = iy(0.09 + ry * 0.36);
        const len = sh(0.018 + rainLvl * 0.028);
        ctx.strokeStyle = `rgba(186,230,253,${0.14 + rainLvl * 0.32})`;
        ctx.lineWidth = Math.max(0.8, sw(0.001));
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 + (x1 - horizX) * 0.04, y1 + len); ctx.stroke();
      }
    }
    ctx.restore();

    // 3. Live Digital Instrument Cluster Behind Steering Wheel (x=0.224..0.380, y=0.498..0.578)
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const barsLeft = 10;
    const gx0 = ix(0.256), gy0 = iy(0.556), gw = sw(0.052), gh = sh(0.046);
    for (let b = 0; b < barsLeft; b++) {
      const frac = b / (barsLeft - 1);
      const val = clamp((frac < 0.4 ? tel.bassSub : (frac < 0.75 ? tel.mid : tel.high)) * (0.75 + 0.55 * Math.sin(t * 7 + b * 1.1)) * react, 0.08, 1, 0.2);
      const bh = gh * val;
      ctx.fillStyle = hexToRgba(frac < 0.65 ? (pal.secondary || '#22d3ee') : (pal.primary || '#ec4899'), 0.65);
      ctx.fillRect(gx0 + frac * gw, gy0 - bh, Math.max(2, gw / barsLeft - 1.5), bh);
    }
    // Kick RPM glow pulse on cluster right side
    const rpmR = sw(0.036 + tel.kick * 0.018 * react);
    const rpmG = ctx.createRadialGradient(ix(0.340), iy(0.542), 0, ix(0.340), iy(0.542), rpmR);
    rpmG.addColorStop(0, hexToRgba(pal.primary || '#ec4899', 0.35 + tel.kick * 0.35 * react));
    rpmG.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rpmG;
    ctx.beginPath(); ctx.arc(ix(0.340), iy(0.542), rpmR, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // 4. Center Console 16-Band Live Audio EQ Display (x=0.437..0.568, y=0.648..0.690)
    ctx.save();
    const eqX = ix(0.440), eqY = iy(0.651), eqW = sw(0.124), eqH = sh(0.035);
    ctx.fillStyle = 'rgba(4, 9, 18, 0.86)';
    ctx.fillRect(eqX, eqY, eqW, eqH);
    const activeMidi = getLiveMidiKeys();
    const bands = 16;
    const bw = eqW / bands;
    for (let i = 0; i < bands; i++) {
      const f = i / bands;
      const baseLvl = f < 0.32 ? tel.bassSub : (f < 0.68 ? tel.mid : tel.high);
      const midiHit = activeMidi.size ? 0.18 * ((i % 3 === (MidiState.getPlayhead().step % 3)) ? 1 : 0.3) : 0;
      const mag = clamp((baseLvl * (0.65 + 0.55 * Math.sin(t * 8.2 + i * 0.85)) + midiHit) * react, 0.08, 1, 0.15);
      const bh = eqH * 0.84 * mag;
      const col = i < 5 ? (pal.secondary || '#22d3ee') : (i < 11 ? (pal.primary || '#ec4899') : (pal.accent || '#fde047'));
      ctx.fillStyle = col;
      ctx.shadowColor = col; ctx.shadowBlur = 4;
      ctx.fillRect(eqX + i * bw + 1, eqY + eqH - bh - 2, Math.max(1.5, bw - 2.2), bh);
    }
    ctx.restore();

    // 5. Rearview Mirror subtle neon reflection + overall palette mood tint
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const mirG = ctx.createRadialGradient(ix(0.50), iy(0.16), 0, ix(0.50), iy(0.16), sw(0.07));
    mirG.addColorStop(0, hexToRgba(pal.primary || '#ec4899', 0.14 + tel.kick * 0.16 * react));
    mirG.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = mirG;
    ctx.fillRect(ix(0.422), iy(0.122), sw(0.156), sh(0.072));
    ctx.restore();

    if (bright < 0.99) {
      ctx.fillStyle = `rgba(2, 4, 10, ${clamp(1 - bright, 0, 0.62, 0.15)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  // -------------------------------------------------------------------------
  // SCENE 3: PAINTED ORBITAL SYNTH CABIN (VIEWPORT SPACE, MIDI KEYS, BASS CRT)
  // -------------------------------------------------------------------------
  function renderOrbitalCabin(ctx, w, h, t, tel, speed, react, bright) {
    const pal = state.palette;
    const arr = Arrangement.getCurrent();
    const isWarp = arr.name === 'DROP';

    ctx.fillStyle = pal.bg || '#02040b';
    ctx.fillRect(0, 0, w, h);

    // Subtle zero-G cabin float + kick pulse
    const zoom = 1.032 + tel.kick * 0.008 * react + Math.sin(t * 0.35) * 0.004;
    const tr = coverTransform(
      artOrbit, w, h, zoom,
      Math.sin(t * 0.32) * (w * 0.004),
      Math.cos(t * 0.26) * (h * 0.003)
    );
    const { ix, iy, sw, sh, panX, panY, drawW, drawH } = tr;

    // 1. Base painted Orbital Synth Cabin artwork
    if (artOrbit.ready) {
      ctx.drawImage(artOrbit.img, panX, panY, drawW, drawH);
    } else {
      ctx.fillStyle = '#03050c'; ctx.fillRect(0, 0, w, h);
    }

    // 2. Clipped Panoramic Starship Viewport (Live Parallax Stars, Warp, Aurora & Ringed Planet)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ix(0.195), iy(0.138));
    ctx.lineTo(ix(0.805), iy(0.138));
    ctx.lineTo(ix(0.850), iy(0.215));
    ctx.lineTo(ix(0.850), iy(0.560));
    ctx.lineTo(ix(0.810), iy(0.628));
    ctx.lineTo(ix(0.190), iy(0.628));
    ctx.lineTo(ix(0.150), iy(0.560));
    ctx.lineTo(ix(0.150), iy(0.215));
    ctx.closePath();
    ctx.clip();

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // Undulating cosmic aurora nebula ribbons
    for (let r = 0; r < 2; r++) {
      const grad = ctx.createLinearGradient(ix(0.15), iy(0.18 + r * 0.16), ix(0.85), iy(0.45 + r * 0.12));
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.35, hexToRgba(r === 0 ? pal.primary : pal.secondary, 0.16 + tel.mid * 0.16 * react));
      grad.addColorStop(0.7, hexToRgba(pal.accent, 0.14 + tel.high * 0.14 * react));
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      const baseY = iy(0.28 + r * 0.15);
      ctx.moveTo(ix(0.14), baseY + sh(0.2));
      for (let x = 0; x <= 20; x++) {
        const u = x / 20;
        const px = ix(0.14 + u * 0.72);
        const py = baseY + Math.sin(u * 5.2 + t * (0.45 + r * 0.25) * speed) * sh(0.055 * (1 + tel.bassSub * 0.6));
        ctx.lineTo(px, py);
      }
      ctx.lineTo(ix(0.86), baseY + sh(0.2));
      ctx.closePath();
      ctx.fill();
    }

    // Parallax starfield (stretches into warp-streaks during DROP!)
    const vcx = ix(0.50), vcy = iy(0.37);
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const sx = ix(0.14 + ((s.x + t * 0.008 * s.z * speed) % 1) * 0.72);
      const sy = iy(0.13 + s.y * 0.50);
      const tw = 0.35 + 0.65 * Math.sin(t * 2.5 + s.tw);
      if (isWarp) {
        const dx = (sx - vcx) * (0.045 + tel.kick * 0.05 * react);
        const dy = (sy - vcy) * (0.045 + tel.kick * 0.05 * react);
        ctx.strokeStyle = hexToRgba(pal.primary || '#38bdf8', 0.55 * tw);
        ctx.lineWidth = Math.max(1.0, sw(0.0014 * s.z));
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + dx, sy + dy); ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(226, 240, 255, ${0.72 * tw})`;
        ctx.beginPath(); ctx.arc(sx, sy, Math.max(0.8, sw(0.0014 * s.z)), 0, Math.PI * 2); ctx.fill();
      }
    }

    // Drifting Ringed Gas Giant outside the viewport
    const pX = ix(0.675 + Math.sin(t * 0.08) * 0.015);
    const pY = iy(0.355 + Math.cos(t * 0.06) * 0.012);
    const pR = sh(0.095 + tel.bassSub * 0.01 * react);
    const pGlow = ctx.createRadialGradient(pX, pY, pR * 0.6, pX, pY, pR * 1.9);
    pGlow.addColorStop(0, hexToRgba(pal.primary || '#38bdf8', 0.24 + tel.bassSub * 0.14 * react));
    pGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = pGlow;
    ctx.beginPath(); ctx.arc(pX, pY, pR * 1.9, 0, Math.PI * 2); ctx.fill();

    // Planet body (normal blend so it occludes stars behind it)
    ctx.globalCompositeOperation = 'source-over';
    const pGrad = ctx.createRadialGradient(pX - pR * 0.35, pY - pR * 0.32, pR * 0.1, pX, pY, pR);
    pGrad.addColorStop(0, pal.secondary || '#818cf8');
    pGrad.addColorStop(0.58, pal.primary || '#1e3a8a');
    pGrad.addColorStop(1, '#040712');
    ctx.fillStyle = pGrad;
    ctx.beginPath(); ctx.arc(pX, pY, pR, 0, Math.PI * 2); ctx.fill();

    // Tilted luminous planetary rings
    ctx.save();
    ctx.translate(pX, pY);
    ctx.rotate(-0.26);
    ctx.strokeStyle = hexToRgba(pal.accent || '#fbbf24', 0.55);
    ctx.lineWidth = Math.max(2.2, sh(0.008));
    ctx.beginPath(); ctx.ellipse(0, 0, pR * 1.95, pR * 0.42, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = hexToRgba(pal.primary || '#38bdf8', 0.32);
    ctx.lineWidth = Math.max(1.2, sh(0.004));
    ctx.beginPath(); ctx.ellipse(0, 0, pR * 2.25, pR * 0.50, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    // Subtle viewport glass diagonal sheen
    ctx.globalCompositeOperation = 'screen';
    const glassG = ctx.createLinearGradient(ix(0.15), iy(0.13), ix(0.55), iy(0.62));
    glassG.addColorStop(0, 'rgba(255,255,255,0.05)');
    glassG.addColorStop(0.5, 'rgba(255,255,255,0.0)');
    glassG.addColorStop(1, 'rgba(186,230,253,0.03)');
    ctx.fillStyle = glassG;
    ctx.fillRect(ix(0.14), iy(0.13), sw(0.72), sh(0.50));
    ctx.restore();
    ctx.restore();

    // 3. Re-stamp warm amber cabin desk lamp glow (which sits slightly in front of bottom-left viewport edge)
    const lampX = ix(0.270), lampY = iy(0.602);
    const lampPulse = 0.24 + 0.06 * Math.sin(t * 1.5) + tel.bassSub * 0.12 * react;
    const lampG = ctx.createRadialGradient(lampX, lampY, sw(0.006), lampX, lampY, sw(0.15));
    lampG.addColorStop(0, `rgba(254, 240, 160, ${lampPulse * 1.2})`);
    lampG.addColorStop(0.45, `rgba(251, 146, 60, ${lampPulse * 0.45})`);
    lampG.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lampG;
    ctx.beginPath(); ctx.arc(lampX, lampY, sw(0.15), 0, Math.PI * 2); ctx.fill();

    // 4. Real MIDI-Lit Straight-On Console Synth Keyboard (x=0.314..0.525, y=0.816..0.852)
    const activeMidiKeys = getLiveMidiKeys();
    drawPerspectiveMidiKeys(
      ctx,
      [ix(0.320), iy(0.816)],
      [ix(0.520), iy(0.816)],
      [ix(0.526), iy(0.850)],
      [ix(0.314), iy(0.850)],
      17,
      activeMidiKeys,
      sw
    );

    // 5. Recessed Right-Side Console Low-Hz Bass CRT Oscilloscope (x=0.706..0.781, y=0.702..0.795)
    drawLowHzBassScope(
      ctx,
      ix(0.744),
      iy(0.749),
      sw(0.075),
      sh(0.094),
      0.06,
      t, tel, speed, react, pal, sw
    );

    // 6. Twin Console Analog VU Meter Needles (center rack x=0.443..0.486, y=0.690..0.714)
    const vuNeedles = [
      { cx: ix(0.454), cy: iy(0.713), lvl: clamp(tel.bassSub * 0.9 + tel.kick * 0.4, 0, 1, 0) },
      { cx: ix(0.476), cy: iy(0.713), lvl: clamp(tel.mid * 0.85 + tel.high * 0.4, 0, 1, 0) }
    ];
    vuNeedles.forEach(m => {
      const ang = -Math.PI * 0.78 + m.lvl * Math.PI * 0.56;
      const nLen = sh(0.017);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.92)';
      ctx.lineWidth = Math.max(1.0, sw(0.0012));
      ctx.beginPath(); ctx.moveTo(m.cx, m.cy); ctx.lineTo(m.cx + Math.cos(ang) * nLen, m.cy + Math.sin(ang) * nLen); ctx.stroke();
    });

    // 7. Subtle modular synth step LEDs along top edge of synth controller
    const curStep = MidiState.getPlayhead().step || 0;
    for (let s = 0; s < 16; s++) {
      const lx = ix(0.305 + (s / 15) * 0.212);
      const ly = iy(0.788);
      const on = curStep === s;
      const r = sw(on ? 0.006 : 0.0025);
      const col = on ? (pal.accent || '#fbbf24') : (pal.primary || '#38bdf8');
      const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, r);
      g.addColorStop(0, hexToRgba(col, on ? 0.95 : 0.22));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(lx, ly, r, 0, Math.PI * 2); ctx.fill();
    }

    if (bright < 0.99) {
      ctx.fillStyle = `rgba(2, 4, 10, ${clamp(1 - bright, 0, 0.62, 0.15)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  // -------------------------------------------------------------------------
  // SCENE 4: PAINTED HELLFIRE METAL PIT (CYBERDEMON, LAVA DRUMS, SLAYER, MIDI KEYS)
  // -------------------------------------------------------------------------
  function renderHellfireArena(ctx, w, h, t, tel, speed, react, bright) {
    const pal = state.palette;
    const arr = Arrangement.getCurrent();
    const isDrop = arr.name === 'DROP';
    const curStep = MidiState.getPlayhead().step || 0;
    const bassP = clamp(tel.bassSub * 0.85 + tel.kick * 0.45, 0, 1.4, 0);
    const kickHit = tel.kick > 0.55 ? (tel.kick - 0.55) / 0.45 : 0;

    ctx.fillStyle = pal.bg || '#080407';
    ctx.fillRect(0, 0, w, h);

    // Heavy-metal kick punch zoom + subtle screen micro-shake
    const shakeX = kickHit > 0 ? Math.sin(t * 95) * w * 0.0038 * kickHit * react : 0;
    const shakeY = kickHit > 0 ? Math.cos(t * 112) * h * 0.0042 * kickHit * react : 0;
    const zoom = 1.036 + tel.kick * 0.016 * react + Math.sin(t * 0.45) * 0.004;
    const tr = coverTransform(
      artHell, w, h, zoom,
      Math.sin(t * 0.4) * (w * 0.003) + shakeX,
      Math.cos(t * 0.35) * (h * 0.0025) + shakeY
    );
    const { ix, iy, sw, sh, panX, panY, drawW, drawH } = tr;

    // 1. Base painted illustration
    if (artHell.ready) {
      ctx.drawImage(artHell.img, panX, panY, drawW, drawH);
    } else {
      const bgGrad = ctx.createLinearGradient(0, 0, w, h);
      bgGrad.addColorStop(0, '#1a0608'); bgGrad.addColorStop(1, '#080407');
      ctx.fillStyle = bgGrad; ctx.fillRect(0, 0, w, h);
    }

    // 1b. Music-synced Doomguy head bob / nod (zero-seam upward/expanding beat-pop anchored at neck)
    const bpmHell = clamp(state.bpm, 40, 300, 136);
    const beatNod = 0.5 + 0.5 * Math.sin(((t * bpmHell) / 60) * Math.PI * 2);
    const nodAmt = clamp(beatNod * (0.25 + tel.bassSub * 0.40) + tel.kick * 0.50, 0, 1.0, 0) * react;
    const nodY = -sh(0.006 * nodAmt);
    const nodRot = -0.022 * nodAmt;
    if (artHell.ready && nodAmt > 0.005) {
      const pivX = ix(0.762), pivY = iy(0.452);
      ctx.save();
      ctx.translate(pivX, pivY + nodY);
      ctx.rotate(nodRot);
      ctx.scale(1 + 0.016 * nodAmt, 1 + 0.026 * nodAmt);
      ctx.translate(-pivX, -pivY);
      ctx.beginPath();
      ctx.moveTo(ix(0.768), iy(0.236));
      ctx.bezierCurveTo(ix(0.798), iy(0.236), ix(0.816), iy(0.246), ix(0.822), iy(0.262));
      ctx.bezierCurveTo(ix(0.836), iy(0.292), ix(0.841), iy(0.330), ix(0.838), iy(0.365));
      ctx.bezierCurveTo(ix(0.833), iy(0.398), ix(0.814), iy(0.422), ix(0.790), iy(0.435));
      ctx.bezierCurveTo(ix(0.768), iy(0.448), ix(0.742), iy(0.456), ix(0.724), iy(0.452));
      ctx.bezierCurveTo(ix(0.711), iy(0.436), ix(0.706), iy(0.408), ix(0.706), iy(0.382));
      ctx.bezierCurveTo(ix(0.705), iy(0.348), ix(0.708), iy(0.312), ix(0.715), iy(0.285));
      ctx.bezierCurveTo(ix(0.724), iy(0.254), ix(0.744), iy(0.236), ix(0.768), iy(0.236));
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(artHell.img, panX, panY, drawW, drawH);
      ctx.restore();
    }

    // 2. Volcanic Chasm Atmosphere (lava river glow, sky hell-lightning, rising embers)
    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // Undulating molten lava river glow (0.15..0.58, 0.52..0.70)
    const lavaPulse = 0.22 + 0.08 * Math.sin(t * 2.1) + bassP * 0.24 * react;
    const lavaG = ctx.createRadialGradient(ix(0.365), iy(0.61), sw(0.02), ix(0.365), iy(0.61), sw(0.24));
    lavaG.addColorStop(0, `rgba(255, 165, 52, ${lavaPulse})`);
    lavaG.addColorStop(0.5, `rgba(239, 68, 68, ${lavaPulse * 0.52})`);
    lavaG.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lavaG;
    ctx.fillRect(ix(0.12), iy(0.46), sw(0.49), sh(0.26));

    // DROP hell-lightning crimson/orange sky flash on heavy kicks
    if (isDrop && tel.kick > 0.78) {
      const fl = clamp((tel.kick - 0.76) * 0.9, 0, 0.36, 0);
      const skyG = ctx.createRadialGradient(ix(0.38), iy(0.08), sw(0.02), ix(0.38), iy(0.18), sw(0.45));
      skyG.addColorStop(0, `rgba(255, 190, 92, ${fl})`);
      skyG.addColorStop(0.5, `rgba(239, 68, 68, ${fl * 0.55})`);
      skyG.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = skyG;
      ctx.fillRect(ix(0.04), iy(0.0), sw(0.65), sh(0.46));
    }

    // 3. Cyberdemon Live Musical Animation
    // Flanking gothic pillar hellfire equalizer bars
    const pillarBars = 6;
    const drawPillarEQ = (xBase, yBot, sideSign) => {
      for (let i = 0; i < pillarBars; i++) {
        const f = i / (pillarBars - 1);
        const srcLvl = f < 0.4 ? tel.bassSub : (f < 0.75 ? tel.mid : tel.high);
        const mag = clamp(srcLvl * (0.65 + 0.55 * Math.sin(t * 7.5 + i * 1.15 + sideSign)) * react, 0.10, 1.0, 0.12);
        const bx = ix(xBase + f * 0.052);
        const bh = sh(0.26 * mag);
        const bw = Math.max(2.5, sw(0.0055));
        const g = ctx.createLinearGradient(bx, iy(yBot), bx, iy(yBot) - bh);
        g.addColorStop(0, 'rgba(239, 68, 68, 0.65)');
        g.addColorStop(0.6, 'rgba(249, 115, 22, 0.55)');
        g.addColorStop(1, 'rgba(253, 224, 71, 0.25)');
        ctx.fillStyle = g;
        ctx.fillRect(bx, iy(yBot) - bh, bw, bh);
      }
    };
    drawPillarEQ(0.082, 0.515, 0);
    drawPillarEQ(0.582, 0.515, 2.1);

    // Glowing crimson cyber-eyes (headbang shimmer synced to kick)
    const eyeBob = Math.sin(((t * clamp(state.bpm, 40, 300, 136)) / 60) * Math.PI) * sh(0.003) * Math.min(1, 0.4 + tel.kick * 0.9);
    const eyeR = sw(0.011 + tel.kick * 0.008 * react + tel.mid * 0.004 * react);
    [[0.369, 0.161], [0.388, 0.162]].forEach(([ex, ey]) => {
      const gx = ix(ex), gy = iy(ey) + eyeBob;
      const eg = ctx.createRadialGradient(gx, gy, 0, gx, gy, eyeR);
      eg.addColorStop(0, `rgba(255, 240, 210, ${clamp(0.75 + tel.kick * 0.25, 0, 1, 0.85)})`);
      eg.addColorStop(0.35, `rgba(239, 68, 68, ${clamp(0.65 + tel.kick * 0.35, 0, 1, 0.7)})`);
      eg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = eg;
      ctx.beginPath(); ctx.arc(gx, gy, eyeR, 0, Math.PI * 2); ctx.fill();
    });

    // Chest plasma reactor core + pulsing shock rings
    const coreX = ix(0.376), coreY = iy(0.272);
    const coreR = sw(0.036 + bassP * 0.028 * react);
    const cg = ctx.createRadialGradient(coreX, coreY, sw(0.004), coreX, coreY, coreR);
    cg.addColorStop(0, 'rgba(255, 250, 210, 0.92)');
    cg.addColorStop(0.32, `rgba(249, 115, 22, ${clamp(0.55 + tel.kick * 0.35, 0, 0.95, 0.65)})`);
    cg.addColorStop(0.68, `rgba(220, 38, 38, ${clamp(0.28 + tel.bassSub * 0.26, 0, 0.65, 0.35)})`);
    cg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.arc(coreX, coreY, coreR, 0, Math.PI * 2); ctx.fill();

    // Expanding reactor plasma ring on bass hits
    const ringPhase = (t * (clamp(state.bpm, 40, 300, 136) / 60)) % 1;
    if (bassP > 0.15 || isDrop) {
      ctx.strokeStyle = `rgba(251, 146, 60, ${(1 - ringPhase) * clamp(0.18 + bassP * 0.42, 0, 0.65, 0.25)})`;
      ctx.lineWidth = Math.max(1.2, sw(0.0022 * (1 - ringPhase * 0.6)));
      ctx.beginPath(); ctx.arc(coreX, coreY, sw(0.014 + ringPhase * 0.055 * (0.65 + bassP * 0.5)), 0, Math.PI * 2); ctx.stroke();
    }

    // Twin Volcanic Hell-Drums pounding animation (alternating left/right on steps + kick/bassHit!)
    const hitEnergy = clamp(Math.max(tel.kick, tel.bassHit || 0), 0, 1.3, 0);
    const beatParity = Math.floor(curStep / 2) % 2;
    const hellDrums = [
      { cx: ix(0.256), cy: iy(0.495), active: beatParity === 0 ? 1.0 : 0.42, rx: sw(0.044), ry: sh(0.017) },
      { cx: ix(0.492), cy: iy(0.467), active: beatParity === 1 ? 1.0 : 0.42, rx: sw(0.046), ry: sh(0.018) }
    ];
    hellDrums.forEach((d, idx) => {
      const pwr = clamp(0.22 + hitEnergy * d.active * react, 0, 1.2, 0.25);
      const flare = ctx.createRadialGradient(d.cx, d.cy, d.rx * 0.1, d.cx, d.cy, d.rx * (1.2 + pwr * 0.75));
      flare.addColorStop(0, `rgba(254, 240, 138, ${clamp(0.32 + pwr * 0.48, 0, 0.88, 0.4)})`);
      flare.addColorStop(0.48, `rgba(249, 115, 22, ${clamp(0.24 + pwr * 0.34, 0, 0.68, 0.3)})`);
      flare.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = flare;
      ctx.beginPath(); ctx.ellipse(d.cx, d.cy, d.rx * (1.25 + pwr * 0.75), d.ry * (2.4 + pwr * 1.4), 0, 0, Math.PI * 2); ctx.fill();

      // Shockwave ellipse rising off the drumhead
      const waveP = (t * (clamp(state.bpm, 40, 300, 136) / 60) + idx * 0.5) % 1;
      ctx.strokeStyle = `rgba(253, 186, 116, ${(1 - waveP) * clamp(0.22 + pwr * 0.46, 0, 0.72, 0.3)})`;
      ctx.lineWidth = Math.max(1.2, sw(0.0022));
      ctx.beginPath();
      ctx.ellipse(d.cx, d.cy - waveP * sh(0.032), d.rx * (0.65 + waveP * 1.25), d.ry * (0.65 + waveP * 1.25), 0, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Rising glowing embers across the volcanic chasm
    const emberSpeedMul = (isDrop ? 1.85 : 1.0) * (0.65 + speed * 0.6 + tel.kick * 0.55);
    for (let i = 0; i < embers.length; i++) {
      const e = embers[i];
      const pyFrac = (e.y - ((t * e.spd * 0.22 * emberSpeedMul + e.phase * 0.07) % 0.68) + 0.68) % 0.68;
      const ex = ix(e.x + Math.sin(t * 2.1 + e.phase) * 0.015);
      const ey = iy(0.05 + pyFrac);
      const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 4.2 + e.phase));
      const rad = Math.max(0.8, e.r * (w / 1280) * (1 + tel.kick * 0.45 * react));
      ctx.fillStyle = i % 3 === 0 ? `rgba(254, 240, 138, ${0.72 * tw})` : `rgba(249, 115, 22, ${0.65 * tw})`;
      ctx.beginPath(); ctx.arc(ex, ey, rad, 0, Math.PI * 2); ctx.fill();
    }

    // 4. Slayer Visor & Headphone Earcup Glow Pulse (tracks head bob)
    const visorG = ctx.createRadialGradient(ix(0.722), iy(0.398) + nodY, 0, ix(0.722), iy(0.398) + nodY, sw(0.042 + tel.kick * 0.016 * react));
    visorG.addColorStop(0, `rgba(251, 191, 36, ${0.28 + tel.mid * 0.25 * react})`);
    visorG.addColorStop(0.55, `rgba(249, 115, 22, ${0.14 + tel.kick * 0.16 * react})`);
    visorG.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = visorG;
    ctx.beginPath(); ctx.arc(ix(0.722), iy(0.398) + nodY, sw(0.042 + tel.kick * 0.016 * react), 0, Math.PI * 2); ctx.fill();

    const earG = ctx.createRadialGradient(ix(0.768), iy(0.366) + nodY, sw(0.004), ix(0.768), iy(0.366) + nodY, sw(0.032 + tel.kick * 0.018 * react));
    earG.addColorStop(0, `rgba(249, 115, 22, ${0.22 + tel.kick * 0.34 * react})`);
    earG.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = earG;
    ctx.beginPath(); ctx.arc(ix(0.768), iy(0.366) + nodY, sw(0.032 + tel.kick * 0.018 * react), 0, Math.PI * 2); ctx.fill();

    // Reactive drum pad glow on the synth console (right of keyboard)
    const padG = ctx.createRadialGradient(ix(0.628), iy(0.722), sw(0.006), ix(0.628), iy(0.722), sw(0.056 + tel.kick * 0.024 * react));
    padG.addColorStop(0, `rgba(249, 115, 22, ${0.24 + tel.kick * 0.42 * react})`);
    padG.addColorStop(0.6, `rgba(239, 68, 68, ${0.12 + tel.bassSub * 0.22 * react})`);
    padG.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = padG;
    ctx.beginPath(); ctx.arc(ix(0.628), iy(0.722), sw(0.056 + tel.kick * 0.024 * react), 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // 5. Foreground Console: Low-Hz Bass CRT Oscilloscope (crimson/amber tint)
    const crtPal = {
      primary: '#fb923c',
      secondary: '#ef4444',
      accent: '#fde047'
    };
    drawLowHzBassScope(
      ctx,
      ix(0.246),
      iy(0.768),
      sw(0.080),
      sh(0.118),
      0,
      t, tel, speed, react, crtPal, sw,
      { x: 0.13, y: -0.19 }
    );

    // 6. Real MIDI-Lit Synth Keyboard (slanted perspective quad)
    const activeMidiKeys = getLiveMidiKeys();
    drawPerspectiveMidiKeys(
      ctx,
      [ix(0.398), iy(0.870)], // back-left
      [ix(0.666), iy(0.768)], // back-right
      [ix(0.666), iy(0.818)], // front-right
      [ix(0.431), iy(0.935)], // front-left
      17,
      activeMidiKeys,
      sw
    );

    // 7. 16-Step Red Console LED Chaser
    for (let s = 0; s < 16; s++) {
      const u = s / 15;
      const lx = ix(0.382 + u * (0.562 - 0.382));
      const ly = iy(0.770 + u * (0.710 - 0.770));
      const on = curStep === s;
      const r = sw(on ? 0.0075 : 0.003);
      const col = on ? '#fde047' : '#ef4444';
      const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, r);
      g.addColorStop(0, hexToRgba(col, on ? 0.95 : 0.25));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(lx, ly, r, 0, Math.PI * 2); ctx.fill();
    }

    // 8. Subtle Palette Mood Grading & Brightness Cap
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const tint = ctx.createLinearGradient(0, 0, w, h);
    tint.addColorStop(0, hexToRgba(pal.primary || '#ef4444', 0.05 + tel.bassSub * 0.05 * react));
    tint.addColorStop(1, hexToRgba(pal.accent || '#f97316', 0.04 + tel.kick * 0.04 * react));
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    if (bright < 0.99) {
      ctx.fillStyle = `rgba(2, 4, 10, ${clamp(1 - bright, 0, 0.62, 0.15)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  function renderScene(ctx, w, h, sceneId, t, tel) {
    if (!ctx || !Number.isFinite(w) || !Number.isFinite(h) || w < 2 || h < 2) return;
    const rawTel = tel || {};
    const safeTel = {
      sub: clamp(rawTel.sub, 0, 2, 0),
      mid: clamp(rawTel.mid, 0, 2, 0),
      high: clamp(rawTel.high, 0, 2, 0),
      kick: clamp(rawTel.kick, 0, 2, 0),
      bassSub: clamp(rawTel.bassSub !== undefined ? rawTel.bassSub : rawTel.sub, 0, 2, 0),
      bassFreq: clamp(rawTel.bassFreq, 20, 260, 55),
      bassHit: clamp(rawTel.bassHit, 0, 2, 0)
    };
    const safeT = Number.isFinite(t) ? t : 0;
    const speed = clamp(state.visual.speed, 0.2, 2.0, 0.85);
    const react = clamp(state.visual.reactivity, 0.2, 2.0, 1.0);
    const bright = clamp(state.visual.maxBrightness, 0.35, 1.0, 0.85);
    if (sceneId === 'midnight_drive') {
      renderMidnightDrive(ctx, w, h, safeT, safeTel, speed, react, bright);
    } else if (sceneId === 'orbital_cabin') {
      renderOrbitalCabin(ctx, w, h, safeT, safeTel, speed, react, bright);
    } else if (sceneId === 'hellfire_arena') {
      renderHellfireArena(ctx, w, h, safeT, safeTel, speed, react, bright);
    } else {
      renderLofiRoom(ctx, w, h, safeT, safeTel, speed, react, bright);
    }
  }

  return { SCENES, renderScene };
})();
