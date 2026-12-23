// Pseudo-3D rendering: sky, segment road, scenery, karts, items, effects.
//
// The road is drawn segment by segment from the camera outward, each
// segment projected with a simple pinhole model; scenery, item boxes,
// projectiles and rival karts are then painted far-to-near so nearer
// objects overlap farther ones. Everything is vector shapes on canvas 2D —
// no image files — so the art is original and the game loads offline.

import { SEGMENT_LENGTH, ROAD_HALF_WIDTH } from './tracks.js';

export const VIEW = { width: 1280, height: 720 };
const CAMERA_HEIGHT = 1020;
const CAMERA_DEPTH = 0.86;
const CAMERA_BACK = 880;      // camera sits this far behind the player kart
const GRID_CAMERA_BACK = 1560; // pulled back on the grid so all 8 karts show
const DRAW_SEGMENTS = 210;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

// --- colour helpers ---------------------------------------------------------
const rgbCache = new Map();
function rgb(hex) {
  if (!rgbCache.has(hex)) {
    rgbCache.set(hex, [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16),
    ]);
  }
  return rgbCache.get(hex);
}
/** Blend a palette colour toward the fog colour by t (0..1), cached. */
const fogCache = new Map();
function fogged(hex, fogHex, t) {
  if (t <= 0.02) return hex;
  const key = `${hex}|${fogHex}|${Math.round(t * 24)}`;
  if (!fogCache.has(key)) {
    const a = rgb(hex);
    const b = rgb(fogHex);
    fogCache.set(key, `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], t))).join(',')})`);
  }
  return fogCache.get(key);
}

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// --- sky and backdrop -------------------------------------------------------
let skyShift = 0;
let cameraBack = CAMERA_BACK;
let lastCamRace = null;
let lastSkyRace = null;
let lastSkyTime = 0;

function drawSky(ctx, race, time) {
  const { width: W, height: H } = VIEW;
  const pal = race.def.palette;
  if (race !== lastSkyRace) { lastSkyRace = race; skyShift = 0; lastSkyTime = time; }
  const dt = clamp(time - lastSkyTime, 0, 0.1);
  lastSkyTime = time;
  const speedPct = race.player.speed / 6720;
  skyShift -= race.track.curveAt(race.player.z) * speedPct * dt * 26;

  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.58);
  grad.addColorStop(0, pal.skyTop);
  grad.addColorStop(0.55, pal.skyMid);
  grad.addColorStop(1, pal.skyLow);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Stars on the night and dusk tracks.
  if (race.def.id !== 'lantern-reef') {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 90; i++) {
      const sx = ((i * 173.3 + skyShift * 0.4) % W + W) % W;
      const sy = (i * 97.7) % (H * 0.34);
      const r = (i % 3) * 0.7 + 0.8;
      ctx.globalAlpha = 0.35 + ((i * 37) % 10) / 16;
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // Aurora ribbons over Frostberry Pines.
  if (race.def.id === 'frostberry-pines') {
    for (let band = 0; band < 3; band++) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 32) {
        const y = 52 + band * 34 + Math.sin(x * 0.006 + time * 0.35 + band * 1.7) * 22;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = band === 1 ? 'rgba(120,255,190,0.34)' : 'rgba(90,220,255,0.22)';
      ctx.lineWidth = 17 - band * 4;
      ctx.stroke();
    }
  }

  // Sun (or moon) with a halo, drifting against the corners.
  const sunX = W * 0.72 + (skyShift % 240);
  const sunY = H * 0.30;
  const halo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 190);
  halo.addColorStop(0, pal.sun);
  halo.addColorStop(0.25, 'rgba(255,220,150,0.35)');
  halo.addColorStop(1, 'rgba(255,220,150,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.fillStyle = pal.sunCore;
  ctx.beginPath(); ctx.arc(sunX, sunY, race.def.id === 'frostberry-pines' ? 34 : 46, 0, Math.PI * 2); ctx.fill();

  // Clouds.
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  for (let i = 0; i < 7; i++) {
    const cx = (((i * 331 + skyShift * (0.7 + i * 0.12) + time * 3) % (W + 360)) + W + 360) % (W + 360) - 180;
    const cy = 46 + (i * 53) % 150;
    const s = 0.7 + (i % 3) * 0.35;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 74 * s, 20 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 44 * s, cy + 6 * s, 52 * s, 16 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 48 * s, cy + 8 * s, 46 * s, 14 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Two silhouette ridge layers, then the ground base the road sits on.
  const ridge = (baseY, amp, colour, shift, seed) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(0, H * 0.58);
    for (let x = 0; x <= W; x += 24) {
      const y = baseY
        - Math.abs(Math.sin((x + shift) * 0.0042 + seed)) * amp
        - Math.sin((x + shift) * 0.011 + seed * 2) * amp * 0.32;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H * 0.58);
    ctx.closePath();
    ctx.fill();
  };
  ridge(H * 0.52, 92, pal.far, skyShift * 1.6, 1.3);
  ridge(H * 0.555, 58, pal.near, skyShift * 3.2, 4.1);
  ctx.fillStyle = pal.sea;
  ctx.fillRect(0, H * 0.555, W, H * 0.045);
  ctx.fillStyle = fogged(pal.grassB, pal.fog, 0.25);
  ctx.fillRect(0, H * 0.58, W, H * 0.42);
}

// --- road -------------------------------------------------------------------
function projectSegment(race, seg, camZ, camX, camY, centreX, nextCentreX, lapBase) {
  const { width: W, height: H } = VIEW;
  let z1 = lapBase + seg.z1;
  if (z1 < camZ - SEGMENT_LENGTH) z1 += race.track.length;
  const z2 = z1 + SEGMENT_LENGTH;
  const dz1 = z1 - camZ;
  const dz2 = z2 - camZ;
  if (dz2 <= 8) { seg.screen = null; return; }
  const s1 = CAMERA_DEPTH / Math.max(8, dz1);
  const s2 = CAMERA_DEPTH / dz2;
  seg.screen = {
    x1: W / 2 + s1 * (centreX - camX) * (W / 2),
    y1: H / 2 - s1 * (seg.y1 - camY) * (H / 2),
    w1: s1 * ROAD_HALF_WIDTH * (W / 2),
    x2: W / 2 + s2 * (nextCentreX - camX) * (W / 2),
    y2: H / 2 - s2 * (seg.y2 - camY) * (H / 2),
    w2: s2 * ROAD_HALF_WIDTH * (W / 2),
    s1, s2, dz1, dz2,
  };
}

/** Screen point at a fraction along a segment and a lateral road offset. */
function pointOn(seg, frac, lateral) {
  const s = seg.screen;
  const scale = lerp(s.s1, s.s2, frac);
  return {
    x: lerp(s.x1, s.x2, frac) + scale * lateral * ROAD_HALF_WIDTH * (VIEW.width / 2),
    y: lerp(s.y1, s.y2, frac),
    scale,
    roadW: lerp(s.w1, s.w2, frac),
  };
}

function drawRoadSegment(ctx, race, seg, fogT) {
  const { width: W } = VIEW;
  const pal = race.def.palette;
  const s = seg.screen;
  const band = seg.band;

  const grassBand = Math.floor(seg.index / 6) % 2;
  ctx.fillStyle = fogged(grassBand ? pal.grassA : pal.grassB, pal.fog, fogT);
  ctx.fillRect(0, s.y2, W, Math.max(1, s.y1 - s.y2));

  // The glowing shortcut lane beyond the right edge.
  if (seg.shortcut) {
    const glow = 0.72 + Math.sin(performance.now() * 0.006 + seg.index) * 0.2;
    ctx.globalAlpha = glow;
    polygon(ctx,
      s.x1 + s.w1 * 0.52, s.y1, s.x1 + s.w1 * 1.66, s.y1,
      s.x2 + s.w2 * 1.66, s.y2, s.x2 + s.w2 * 0.52, s.y2,
      fogged('#12d6c3', pal.fog, fogT));
    ctx.globalAlpha = 1;
    if (band === 0) {
      polygon(ctx,
        s.x1 + s.w1 * 0.92, s.y1, s.x1 + s.w1 * 1.24, s.y1,
        s.x2 + s.w2 * 1.08, s.y2, s.x2 + s.w2 * 1.08, s.y2,
        fogged('#eafffb', pal.fog, fogT));
    }
  }

  polygon(ctx, s.x1 - s.w1 * 1.16, s.y1, s.x1 + s.w1 * 1.16, s.y1,
    s.x2 + s.w2 * 1.16, s.y2, s.x2 - s.w2 * 1.16, s.y2,
    fogged(band ? pal.rumbleA : pal.rumbleB, pal.fog, fogT));
  polygon(ctx, s.x1 - s.w1, s.y1, s.x1 + s.w1, s.y1,
    s.x2 + s.w2, s.y2, s.x2 - s.w2, s.y2,
    fogged(band ? pal.roadA : pal.roadB, pal.fog, fogT));

  // Edge lines keep the track readable at speed.
  for (const side of [-0.965, 0.965]) {
    polygon(ctx,
      s.x1 + s.w1 * (side - 0.028), s.y1, s.x1 + s.w1 * (side + 0.028), s.y1,
      s.x2 + s.w2 * (side + 0.028), s.y2, s.x2 + s.w2 * (side - 0.028), s.y2,
      fogged('#ffffff', pal.fog, fogT));
  }
  if (band === 0) {
    for (const lane of [-0.34, 0.34]) {
      polygon(ctx,
        s.x1 + s.w1 * (lane - 0.022), s.y1, s.x1 + s.w1 * (lane + 0.022), s.y1,
        s.x2 + s.w2 * (lane + 0.022), s.y2, s.x2 + s.w2 * (lane - 0.022), s.y2,
        fogged(pal.lane, pal.fog, fogT));
    }
  }

  if (seg.startLine) {
    // Chequered start/finish strip across the road.
    const cols = 8;
    for (let c = 0; c < cols; c++) {
      const a = -1 + (c / cols) * 2;
      const b = -1 + ((c + 1) / cols) * 2;
      polygon(ctx,
        s.x1 + s.w1 * a, s.y1, s.x1 + s.w1 * b, s.y1,
        s.x2 + s.w2 * b, s.y2, s.x2 + s.w2 * a, s.y2,
        (c + seg.index) % 2 ? '#14161f' : '#f7f7f2');
    }
  }

  if (seg.boostPad) {
    // Cyan chevron boost pad.
    const midY1 = s.y1;
    const midY2 = s.y2;
    polygon(ctx,
      s.x1 - s.w1 * 0.6, midY1, s.x1 + s.w1 * 0.6, midY1,
      s.x2 + s.w2 * 0.6, midY2, s.x2 - s.w2 * 0.6, midY2,
      fogged('#0e7ea8', pal.fog, fogT));
    polygon(ctx,
      s.x1 - s.w1 * 0.42, midY1, s.x1, lerp(midY1, midY2, 0.72), s.x1 + s.w1 * 0.42, midY1,
      s.x1, lerp(midY1, midY2, 0.34),
      fogged('#7df9ff', pal.fog, fogT));
  }
}

// --- scenery sprites ----------------------------------------------------------
const SPRITE_SIZE = {
  lantern: [520, 2.3], palm: [1080, 1.45], coral: [820, 0.82], rock: [920, 0.62],
  cactus: [640, 1.75], mesa: [2050, 0.52], pine: [980, 1.95], crystal: [760, 1.25],
  snowman: [620, 1.5], shortcutSign: [980, 1.05],
};

function drawScenery(ctx, kind, x, y, w, flip, time) {
  const h = w * (SPRITE_SIZE[kind]?.[1] ?? 1);
  ctx.save();
  ctx.translate(x, y);
  if (flip) ctx.scale(-1, 1);
  const u = w / 100; // unit
  switch (kind) {
    case 'lantern': {
      ctx.fillStyle = '#3a2c4a';
      ctx.fillRect(-3 * u, -78 * u, 6 * u, 78 * u);
      ctx.fillRect(-16 * u, -4 * u, 32 * u, 5 * u);
      const glow = ctx.createRadialGradient(0, -92 * u, 2, 0, -92 * u, 46 * u);
      glow.addColorStop(0, 'rgba(255,205,110,0.85)');
      glow.addColorStop(1, 'rgba(255,205,110,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, -92 * u, 46 * u, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffdf9e';
      roundRect(ctx, -15 * u, -108 * u, 30 * u, 34 * u, 9 * u); ctx.fill();
      ctx.fillStyle = '#e64545';
      ctx.beginPath();
      ctx.moveTo(-21 * u, -106 * u); ctx.lineTo(0, -124 * u); ctx.lineTo(21 * u, -106 * u);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c0392b';
      ctx.fillRect(-17 * u, -76 * u, 34 * u, 5 * u);
      break;
    }
    case 'palm': {
      ctx.strokeStyle = '#7a5230';
      ctx.lineWidth = 9 * u;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(10 * u, -55 * u, 26 * u, -96 * u);
      ctx.stroke();
      ctx.strokeStyle = '#1e9e62';
      ctx.lineWidth = 6.5 * u;
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * (0.08 + i * 0.15);
        ctx.beginPath();
        ctx.moveTo(26 * u, -96 * u);
        ctx.quadraticCurveTo(
          26 * u + Math.cos(a) * 34 * u, -96 * u - Math.sin(a) * 30 * u - 8 * u,
          26 * u + Math.cos(a) * 52 * u, -96 * u - Math.sin(a) * 22 * u + 16 * u);
        ctx.stroke();
      }
      ctx.fillStyle = '#8a5a2b';
      ctx.beginPath(); ctx.arc(20 * u, -90 * u, 6 * u, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(32 * u, -89 * u, 6 * u, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'coral': {
      ctx.lineCap = 'round';
      const branch = (bx, by, len, ang, width, colour) => {
        if (len < 9 * u) return;
        const ex = bx + Math.cos(ang) * len;
        const ey = by + Math.sin(ang) * len;
        ctx.strokeStyle = colour;
        ctx.lineWidth = width;
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ex, ey); ctx.stroke();
        branch(ex, ey, len * 0.72, ang - 0.5, width * 0.7, colour);
        branch(ex, ey, len * 0.72, ang + 0.45, width * 0.7, colour);
      };
      branch(-14 * u, 0, 34 * u, -Math.PI / 2 - 0.25, 10 * u, '#ff6b9d');
      branch(14 * u, 0, 30 * u, -Math.PI / 2 + 0.3, 9 * u, '#ff9f43');
      branch(0, 0, 26 * u, -Math.PI / 2, 8 * u, '#f368e0');
      break;
    }
    case 'rock': {
      ctx.fillStyle = '#6d6a7d';
      ctx.beginPath();
      ctx.moveTo(-50 * u, 0); ctx.lineTo(-34 * u, -34 * u); ctx.lineTo(-6 * u, -52 * u);
      ctx.lineTo(28 * u, -44 * u); ctx.lineTo(50 * u, -14 * u); ctx.lineTo(50 * u, 0);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#8b88a0';
      ctx.beginPath();
      ctx.moveTo(-34 * u, -34 * u); ctx.lineTo(-6 * u, -52 * u);
      ctx.lineTo(10 * u, -30 * u); ctx.lineTo(-14 * u, -16 * u);
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'cactus': {
      ctx.fillStyle = '#1e9e62';
      const column = (cx, cy, cw, ch) => {
        roundRect(ctx, cx - cw / 2, cy - ch, cw, ch, cw / 2); ctx.fill();
      };
      column(0, 0, 30 * u, 118 * u);
      column(-30 * u, -52 * u, 20 * u, 52 * u);
      ctx.fillRect(-30 * u, -62 * u, 22 * u, 14 * u);
      column(30 * u, -70 * u, 20 * u, 62 * u);
      ctx.fillRect(8 * u, -80 * u, 22 * u, 14 * u);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(-9 * u, -112 * u, 6 * u, 104 * u);
      ctx.fillStyle = '#ff6b9d';
      ctx.beginPath(); ctx.arc(0, -122 * u, 8 * u, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath(); ctx.arc(0, -122 * u, 3.5 * u, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'mesa': {
      const strata = ['#a34a32', '#c05f3a', '#d97b4a', '#b5522f'];
      for (let i = 0; i < 4; i++) {
        const inset = i * 7 * u;
        const top = -(i + 1) * 13 * u;
        ctx.fillStyle = strata[i];
        ctx.beginPath();
        ctx.moveTo(-50 * u + inset, top + 13 * u);
        ctx.lineTo(-42 * u + inset, top);
        ctx.lineTo(42 * u - inset, top);
        ctx.lineTo(50 * u - inset, top + 13 * u);
        ctx.closePath(); ctx.fill();
      }
      break;
    }
    case 'pine': {
      ctx.fillStyle = '#5a4030';
      ctx.fillRect(-5 * u, -26 * u, 10 * u, 26 * u);
      const layers = [[52, -18, -78], [42, -58, -122], [30, -98, -162]];
      for (const [half, base, tip] of layers) {
        ctx.fillStyle = '#17614a';
        ctx.beginPath();
        ctx.moveTo(-half * u, base * u); ctx.lineTo(0, tip * u); ctx.lineTo(half * u, base * u);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.moveTo(-half * 0.42 * u, (base + (tip - base) * 0.58) * u);
        ctx.lineTo(0, tip * u);
        ctx.lineTo(half * 0.42 * u, (base + (tip - base) * 0.58) * u);
        ctx.lineTo(0, (base + (tip - base) * 0.72) * u);
        ctx.closePath(); ctx.fill();
      }
      break;
    }
    case 'crystal': {
      const shard = (bx, height, lean, colour) => {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.moveTo(bx - 13 * u, 0);
        ctx.lineTo(bx + lean * u, -height * u);
        ctx.lineTo(bx + 13 * u, 0);
        ctx.closePath(); ctx.fill();
      };
      shard(-24 * u, 62, -10, 'rgba(84,200,255,0.8)');
      shard(2 * u, 104, 6, 'rgba(140,235,255,0.92)');
      shard(28 * u, 74, 14, 'rgba(70,170,240,0.85)');
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.arc(6 * u, -88 * u, 3 * u, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'snowman': {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(0, -26 * u, 27 * u, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(0, -72 * u, 19 * u, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e64545';
      ctx.fillRect(-19 * u, -58 * u, 38 * u, 9 * u);
      ctx.fillRect(8 * u, -52 * u, 10 * u, 26 * u);
      ctx.fillStyle = '#22304a';
      ctx.beginPath(); ctx.arc(-7 * u, -76 * u, 2.6 * u, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(7 * u, -76 * u, 2.6 * u, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff9f43';
      ctx.beginPath();
      ctx.moveTo(0, -70 * u); ctx.lineTo(20 * u, -66 * u); ctx.lineTo(0, -63 * u);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#7a5230';
      ctx.lineWidth = 4 * u;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-22 * u, -38 * u); ctx.lineTo(-44 * u, -58 * u); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(22 * u, -38 * u); ctx.lineTo(44 * u, -52 * u); ctx.stroke();
      break;
    }
    case 'shortcutSign': {
      ctx.fillStyle = '#3a2c4a';
      ctx.fillRect(-4 * u, -62 * u, 8 * u, 62 * u);
      ctx.fillStyle = '#0b6e63';
      roundRect(ctx, -50 * u, -104 * u, 100 * u, 44 * u, 8 * u); ctx.fill();
      ctx.strokeStyle = '#7df9ff';
      ctx.lineWidth = 3.5 * u;
      roundRect(ctx, -50 * u, -104 * u, 100 * u, 44 * u, 8 * u); ctx.stroke();
      if (w > 56) {
        ctx.fillStyle = '#eafffb';
        ctx.font = `900 ${Math.round(17 * u)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('SHORTCUT', 0, -90 * u);
        ctx.font = `900 ${Math.round(20 * u)}px system-ui, sans-serif`;
        ctx.fillText('»»', 0, -70 * u);
      }
      break;
    }
    default:
      break;
  }
  void h;
  void time;
  ctx.restore();
}

// --- karts --------------------------------------------------------------------
/**
 * Draw one kart from behind, centred at (x, y) with y at the tyre contact
 * patch and w the overall width. Used for rivals (projected) and the player
 * (large, bottom centre), so both read as the same machine.
 */
export function drawKartSprite(ctx, x, y, w, racer, opts = {}) {
  const {
    steer = 0, driftDir = 0, spinAngle = 0, shield = false, nova = false,
    boost = false, name = null, isPlayer = false, time = 0, driftTier = 0,
  } = opts;
  const h = w * 0.74;
  ctx.save();
  ctx.translate(x, y);

  // Shadow.
  ctx.fillStyle = 'rgba(10,12,30,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, -h * 0.015, w * 0.52, h * 0.10, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(spinAngle + steer * 0.04 + driftDir * 0.095);
  ctx.translate(0, -h / 2);
  const u = w / 100;

  if (nova) {
    const glow = ctx.createRadialGradient(0, 0, u * 8, 0, 0, u * 68);
    glow.addColorStop(0, 'rgba(254,202,87,0.75)');
    glow.addColorStop(1, 'rgba(254,202,87,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, u * 68, 0, Math.PI * 2); ctx.fill();
  }
  if (boost) {
    // Exhaust flames.
    for (const side of [-1, 1]) {
      const flick = 0.8 + Math.sin(time * 47 + side * 2) * 0.25;
      const grad = ctx.createLinearGradient(0, 32 * u, 0, 32 * u + 19 * u * flick);
      grad.addColorStop(0, '#fff3c4');
      grad.addColorStop(0.4, '#ff9f43');
      grad.addColorStop(1, 'rgba(230,69,69,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(side * 16 * u - 7 * u, 32 * u);
      ctx.lineTo(side * 16 * u, 32 * u + 20 * u * flick);
      ctx.lineTo(side * 16 * u + 7 * u, 32 * u);
      ctx.closePath(); ctx.fill();
    }
  }
  if (driftTier > 0) {
    // Drift sparks at the rear tyres: blue for tier 1, orange for tier 2.
    ctx.fillStyle = driftTier >= 2 ? '#ff9f43' : '#54c8ff';
    for (let i = 0; i < 14; i++) {
      const side = i % 2 ? -1 : 1;
      const t = ((time * 3.1 + i * 0.37) % 1);
      const sx = side * (40 * u + t * 26 * u);
      const sy = h * 0.42 - t * 16 * u + Math.sin(i * 7.3) * 4 * u;
      ctx.globalAlpha = 1 - t;
      ctx.beginPath(); ctx.arc(sx, sy, (2.6 - t * 1.6) * u, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Front tyres and nose cone, farther away so they sit higher and smaller.
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#191c26';
    roundRect(ctx, side * 34 * u - 7 * u, -19 * u, 14 * u, 21 * u, 6 * u); ctx.fill();
    ctx.fillStyle = '#2e3348';
    roundRect(ctx, side * 34 * u - 3.5 * u, -15 * u, 7 * u, 13 * u, 3 * u); ctx.fill();
  }
  ctx.fillStyle = shade(racer.colour, 14);
  ctx.beginPath();
  ctx.moveTo(-13 * u, -21 * u); ctx.lineTo(13 * u, -21 * u);
  ctx.lineTo(20 * u, 3 * u); ctx.lineTo(-20 * u, 3 * u);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = racer.trim;
  ctx.beginPath();
  ctx.moveTo(-4 * u, -21 * u); ctx.lineTo(4 * u, -21 * u);
  ctx.lineTo(6 * u, 3 * u); ctx.lineTo(-6 * u, 3 * u);
  ctx.closePath(); ctx.fill();

  // Rear tyres: wide, low, with trim-coloured hubs.
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#14161f';
    roundRect(ctx, side * 40 * u - 12 * u, 1 * u, 24 * u, 32 * u, 9 * u); ctx.fill();
    ctx.fillStyle = '#2e3348';
    roundRect(ctx, side * 40 * u - 7 * u, 7 * u, 14 * u, 20 * u, 6 * u); ctx.fill();
    ctx.fillStyle = racer.trim;
    ctx.beginPath(); ctx.arc(side * 40 * u, 17 * u, 4.6 * u, 0, Math.PI * 2); ctx.fill();
  }

  // Spoiler wing on struts, behind the driver's shoulders.
  ctx.fillStyle = '#2e3348';
  for (const side of [-1, 1]) ctx.fillRect(side * 19 * u - 2.5 * u, -13 * u, 5 * u, 15 * u);
  ctx.fillStyle = shade(racer.colour, -20);
  roundRect(ctx, -37 * u, -20 * u, 74 * u, 8 * u, 3.5 * u); ctx.fill();
  ctx.fillStyle = racer.trim;
  roundRect(ctx, -37 * u, -20 * u, 74 * u, 3 * u, 1.5 * u); ctx.fill();
  for (const side of [-1, 1]) {
    ctx.fillStyle = shade(racer.colour, -34);
    roundRect(ctx, side * 37 * u - 2.5 * u, -24 * u, 5 * u, 15 * u, 2 * u); ctx.fill();
  }

  // Low wide body shell with a centre stripe.
  const bodyGrad = ctx.createLinearGradient(0, -8 * u, 0, 34 * u);
  bodyGrad.addColorStop(0, shade(racer.colour, 18));
  bodyGrad.addColorStop(1, shade(racer.colour, -40));
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-39 * u, 31 * u);
  ctx.lineTo(-35 * u, 3 * u);
  ctx.quadraticCurveTo(-33 * u, -6 * u, -19 * u, -7 * u);
  ctx.lineTo(19 * u, -7 * u);
  ctx.quadraticCurveTo(33 * u, -6 * u, 35 * u, 3 * u);
  ctx.lineTo(39 * u, 31 * u);
  ctx.quadraticCurveTo(0, 36 * u, -39 * u, 31 * u);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = racer.trim;
  ctx.beginPath();
  ctx.moveTo(-7 * u, -7 * u); ctx.lineTo(7 * u, -7 * u);
  ctx.lineTo(10 * u, 33 * u); ctx.lineTo(-10 * u, 33 * u);
  ctx.closePath(); ctx.fill();
  // Side pods with a trim flash.
  for (const side of [-1, 1]) {
    ctx.fillStyle = shade(racer.colour, -28);
    roundRect(ctx, side * 29 * u - 9 * u, 1 * u, 18 * u, 25 * u, 7 * u); ctx.fill();
    ctx.fillStyle = racer.trim;
    roundRect(ctx, side * 29 * u - 9 * u, 1 * u, 18 * u, 4.5 * u, 2 * u); ctx.fill();
  }
  // Exhaust pipes.
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#9aa3b8';
    roundRect(ctx, side * 16 * u - 5 * u, 26 * u, 10 * u, 9 * u, 3 * u); ctx.fill();
    ctx.fillStyle = '#3c4257';
    ctx.beginPath(); ctx.arc(side * 16 * u, 30.5 * u, 3.2 * u, 0, Math.PI * 2); ctx.fill();
  }
  // Number roundel with the racer's initial, on the rear bodywork.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(0, 16 * u, 10 * u, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#22263a';
  ctx.font = `900 ${Math.round(14 * u)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(racer.name[0], 0, 16.5 * u);

  // Seat back, then the driver in a suit a shade lighter than the kart.
  ctx.fillStyle = '#23273c';
  roundRect(ctx, -18 * u, -24 * u, 36 * u, 30 * u, 9 * u); ctx.fill();
  ctx.fillStyle = shade(racer.colour, 34);
  roundRect(ctx, -13.5 * u, -21 * u, 27 * u, 24 * u, 9 * u); ctx.fill();
  ctx.fillStyle = racer.trim;
  ctx.fillRect(-13.5 * u, -8 * u, 27 * u, 4 * u);
  // Arms reaching forward to the wheel.
  ctx.strokeStyle = shade(racer.colour, 34);
  ctx.lineWidth = 7.5 * u;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 12 * u, -16 * u);
    ctx.quadraticCurveTo(side * 23 * u, -14 * u, side * 21 * u, -21 * u);
    ctx.stroke();
  }
  // Steering wheel rim peeking past the shoulders.
  ctx.strokeStyle = '#191c26';
  ctx.lineWidth = 3.6 * u;
  ctx.beginPath(); ctx.arc(0, -19 * u, 12.5 * u, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();

  // Helmet: shell colour, centre stripe, dark goggle strap around the back.
  ctx.save();
  ctx.beginPath(); ctx.arc(0, -28 * u, 12 * u, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = racer.helmet;
  ctx.fillRect(-12 * u, -40 * u, 24 * u, 24 * u);
  ctx.fillStyle = racer.colour;
  ctx.fillRect(-3.6 * u, -40 * u, 7.2 * u, 24 * u);
  ctx.fillStyle = 'rgba(20,24,40,0.82)';
  ctx.fillRect(-12 * u, -30.5 * u, 24 * u, 5.5 * u);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.ellipse(-5 * u, -35 * u, 4.5 * u, 2.6 * u, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(20,24,40,0.35)';
  ctx.lineWidth = 1.6 * u;
  ctx.beginPath(); ctx.arc(0, -28 * u, 12 * u, 0, Math.PI * 2); ctx.stroke();

  if (shield) {
    ctx.strokeStyle = 'rgba(120,230,255,0.9)';
    ctx.lineWidth = 3 * u;
    ctx.fillStyle = 'rgba(120,220,255,0.16)';
    ctx.beginPath(); ctx.arc(0, -h * 0.06, 52 * u, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2 * u;
    ctx.beginPath(); ctx.arc(0, -h * 0.06, 46 * u, Math.PI * 1.15, Math.PI * 1.55); ctx.stroke();
  }
  ctx.restore();

  if (name && w > 96) {
    ctx.save();
    ctx.font = `800 ${Math.max(12, Math.min(21, Math.round(w * 0.09)))}px system-ui, sans-serif`;
    const tw = ctx.measureText(name).width + 18;
    const ny = y - h - Math.max(16, w * 0.13);
    ctx.fillStyle = isPlayer ? 'rgba(255,71,87,0.92)' : 'rgba(16,20,38,0.72)';
    roundRect(ctx, x - tw / 2, ny - 13, tw, 24, 12); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, x, ny);
    ctx.restore();
  }
}

const shadeCache = new Map();
function shade(hex, amount) {
  const key = `${hex}|${amount}`;
  if (!shadeCache.has(key)) {
    const [r, g, b] = rgb(hex);
    const f = (v) => clamp(Math.round(v + amount), 0, 255);
    shadeCache.set(key, `rgb(${f(r)},${f(g)},${f(b)})`);
  }
  return shadeCache.get(key);
}

// --- items in the world -------------------------------------------------------
function drawItemBox(ctx, x, y, w, time, seed) {
  const bob = Math.sin(time * 3.4 + seed) * w * 0.07;
  const squash = 0.82 + Math.abs(Math.sin(time * 2.6 + seed)) * 0.18;
  ctx.save();
  ctx.translate(x, y - w * 0.62 + bob);
  ctx.scale(squash, 1);
  const grad = ctx.createLinearGradient(0, -w / 2, 0, w / 2);
  grad.addColorStop(0, '#8ef6ff');
  grad.addColorStop(0.5, '#38b6ff');
  grad.addColorStop(1, '#7a5cff');
  ctx.fillStyle = grad;
  roundRect(ctx, -w / 2, -w / 2, w, w, w * 0.18); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = Math.max(2, w * 0.055);
  roundRect(ctx, -w / 2, -w / 2, w, w, w * 0.18); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.round(w * 0.66)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, w * 0.04);
  ctx.restore();
  // Ground shadow.
  ctx.fillStyle = 'rgba(10,12,30,0.30)';
  ctx.beginPath();
  ctx.ellipse(x, y, w * 0.42, w * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawProjectile(ctx, x, y, w, kind, time) {
  ctx.save();
  ctx.translate(x, y - w * 0.5);
  const colour = kind === 'seeker' ? '#f368e0' : '#54a0ff';
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, w * 0.95);
  glow.addColorStop(0, colour);
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, w * 0.95, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.arc(0, 0, w * 0.42, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath(); ctx.arc(-w * 0.13, -w * 0.15, w * 0.15, 0, Math.PI * 2); ctx.fill();
  if (kind === 'seeker') {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, w * 0.07);
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.58, time * 6, time * 6 + Math.PI * 1.3);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSlick(ctx, x, y, w, time) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(14,90,64,0.88)';
  ctx.beginPath(); ctx.ellipse(0, 0, w * 0.55, w * 0.17, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(29,209,161,0.85)';
  for (let i = 0; i < 5; i++) {
    const a = i * 1.35 + Math.sin(time * 2 + i) * 0.2;
    ctx.beginPath();
    ctx.ellipse(Math.cos(a) * w * 0.3, Math.sin(a) * w * 0.07, w * 0.16, w * 0.06, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawGantry(ctx, race, seg) {
  const s = seg.screen;
  if (!s) return;
  const left = pointOn(seg, 0, -1.28);
  const right = pointOn(seg, 0, 1.28);
  const postH = s.s1 * 1750 * (VIEW.height / 2);
  if (postH < 24) return;
  ctx.fillStyle = '#2b2f45';
  const postW = Math.max(3, postH * 0.045);
  ctx.fillRect(left.x - postW / 2, left.y - postH, postW, postH);
  ctx.fillRect(right.x - postW / 2, right.y - postH, postW, postH);
  const bannerH = postH * 0.24;
  const bannerY = left.y - postH;
  ctx.fillStyle = '#14161f';
  ctx.fillRect(left.x, bannerY, right.x - left.x, bannerH);
  // Chequer trim.
  const cols = 16;
  const cw = (right.x - left.x) / cols;
  for (let c = 0; c < cols; c++) {
    ctx.fillStyle = c % 2 ? '#14161f' : '#f7f7f2';
    ctx.fillRect(left.x + c * cw, bannerY, cw, bannerH * 0.22);
    ctx.fillStyle = c % 2 ? '#f7f7f2' : '#14161f';
    ctx.fillRect(left.x + c * cw, bannerY + bannerH * 0.78, cw, bannerH * 0.22);
  }
  ctx.fillStyle = '#ffd166';
  ctx.font = `900 ${Math.round(bannerH * 0.52)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(race.def.name.toUpperCase(), (left.x + right.x) / 2, bannerY + bannerH * 0.52);
  // Pennant flags on the posts.
  for (const px of [left.x, right.x]) {
    ctx.fillStyle = '#ff4757';
    ctx.beginPath();
    ctx.moveTo(px, bannerY - postH * 0.10);
    ctx.lineTo(px + postH * 0.16, bannerY - postH * 0.055);
    ctx.lineTo(px, bannerY - postH * 0.01);
    ctx.closePath(); ctx.fill();
  }
}

// --- whole scene ----------------------------------------------------------------
export function drawScene(ctx, race, time) {
  const { width: W, height: H } = VIEW;
  const track = race.track;
  const player = race.player;
  drawSky(ctx, race, time);

  // Ease the camera from the wide grid view into the race view at GO.
  if (race !== lastCamRace) {
    lastCamRace = race;
    cameraBack = race.phase === 'countdown' ? GRID_CAMERA_BACK : CAMERA_BACK;
  }
  const targetBack = race.phase === 'countdown' ? GRID_CAMERA_BACK : CAMERA_BACK;
  cameraBack += (targetBack - cameraBack) * 0.045;
  const camZ = player.z - cameraBack;
  const camX = player.x * ROAD_HALF_WIDTH;
  const camY = CAMERA_HEIGHT + track.heightAt(camZ + 420);
  const lapBase = Math.floor(camZ / track.length) * track.length;
  const baseSeg = track.segmentAt(camZ);

  // Project the visible stretch of road.
  let centreX = 0;
  let dCentre = 0;
  const visible = [];
  for (let i = 0; i < DRAW_SEGMENTS; i++) {
    const seg = track.segments[(baseSeg.index + i) % track.count];
    const nextCentre = centreX + dCentre + seg.curve;
    projectSegment(race, seg, camZ, camX, camY, centreX, nextCentre, lapBase);
    seg.fogT = Math.pow(i / DRAW_SEGMENTS, 1.6) * 0.82;
    visible.push(seg);
    centreX = nextCentre;
    dCentre += seg.curve;
  }

  // Paint road near-to-far, clipping each strip under the previous crest.
  let maxY = H;
  for (const seg of visible) {
    seg.clip = maxY;
    const s = seg.screen;
    if (!s || s.dz1 <= 8 || s.y2 >= s.y1 || s.y2 >= maxY) continue;
    drawRoadSegment(ctx, race, seg, seg.fogT);
    maxY = s.y1;
  }

  // Paint everything standing on the road, far-to-near. Entities behind
  // the player (a box row just before the start line, say) are culled by
  // their wrapped gap so nothing looms huge at the camera.
  const segIndexOf = (z) => track.segmentAt(z).index;
  const relGap = (z) => {
    let gap = (z - player.z) % track.length;
    if (gap > track.length / 2) gap -= track.length;
    if (gap < -track.length / 2) gap += track.length;
    return gap;
  };
  const inView = (z) => relGap(z) > -250 && relGap(z) < DRAW_SEGMENTS * SEGMENT_LENGTH;
  for (let i = visible.length - 1; i >= 0; i--) {
    const seg = visible[i];
    const s = seg.screen;
    if (!s || s.dz2 <= 8) continue;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, Math.min(H, seg.clip + 2));
    ctx.clip();
    ctx.globalAlpha = 1 - seg.fogT * 0.75;

    for (const sprite of seg.sprites) {
      if (sprite.kind === 'gantry') { drawGantry(ctx, race, seg); continue; }
      const p = pointOn(seg, 0.5, sprite.offset);
      const worldW = (SPRITE_SIZE[sprite.kind]?.[0] ?? 700) * sprite.scale;
      const w = p.scale * worldW * (W / 2);
      if (w < 3) continue;
      drawScenery(ctx, sprite.kind, p.x, p.y, w, sprite.flip, time);
    }

    for (const box of race.boxes) {
      if (box.timer > 0 || segIndexOf(box.z) !== seg.index || !inView(box.z)) continue;
      const p = pointOn(seg, 0.5, box.x);
      const w = p.scale * 460 * (W / 2);
      if (w > 4) drawItemBox(ctx, p.x, p.y, w, time, box.z * 0.01 + box.x);
    }
    for (const hazard of race.hazards) {
      if (segIndexOf(hazard.z) !== seg.index || !inView(hazard.z)) continue;
      const frac = (((hazard.z % SEGMENT_LENGTH) + SEGMENT_LENGTH) % SEGMENT_LENGTH) / SEGMENT_LENGTH;
      const p = pointOn(seg, frac, hazard.x);
      const w = p.scale * 720 * (W / 2);
      if (w > 4) drawSlick(ctx, p.x, p.y, w, time);
    }
    for (const proj of race.projectiles) {
      if (segIndexOf(proj.z) !== seg.index || !inView(proj.z)) continue;
      const frac = (((proj.z % SEGMENT_LENGTH) + SEGMENT_LENGTH) % SEGMENT_LENGTH) / SEGMENT_LENGTH;
      const p = pointOn(seg, frac, proj.x);
      const w = p.scale * 300 * (W / 2);
      if (w > 4) drawProjectile(ctx, p.x, p.y, w, proj.kind, time);
    }

    const kartsHere = race.karts
      .filter((k) => !k.isPlayer && segIndexOf(k.z) === seg.index && k.z > player.z - 420)
      .sort((a, b) => b.z - a.z);
    for (const kart of kartsHere) {
      const frac = (((kart.z % SEGMENT_LENGTH) + SEGMENT_LENGTH) % SEGMENT_LENGTH) / SEGMENT_LENGTH;
      const p = pointOn(seg, frac, kart.x);
      const w = p.scale * 800 * (W / 2);
      if (w < 5) continue;
      const bounce = Math.abs(Math.sin(time * 17 + kart.slot * 2.2)) * w * 0.012
        * (kart.speed / PLAYER_SPEED_REF);
      drawKartSprite(ctx, p.x, p.y - bounce, w, kart.racer, {
        steer: kart.steer,
        driftDir: kart.driftDir,
        spinAngle: kart.spinTime > 0 ? kart.spinAngle : 0,
        shield: kart.shield,
        nova: kart.novaTime > 0,
        boost: kart.boostTime > 0,
        name: kart.racer.name,
        time,
        driftTier: kart.driftTime >= 1.55 ? 2 : kart.driftTime >= 0.7 ? 1 : 0,
      });
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // Boost speed lines at the screen edges.
  if (player.boostTime > 0 && race.phase === 'race') {
    ctx.strokeStyle = 'rgba(255,255,255,0.13)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 10; i++) {
      const side = i % 2 ? 1 : -1;
      const y = ((i * 137 + time * 900) % H);
      const len = 34 + (i % 3) * 16;
      const x = side < 0 ? 12 + (i % 3) * 26 : W - 12 - (i % 3) * 26;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - side * len * 0.24, y + len);
      ctx.stroke();
    }
  }

  // The player's kart, large at bottom centre.
  const shake = player.offRoad && player.speed > 900
    ? Math.sin(time * 43) * 4 : 0;
  const bounce = Math.abs(Math.sin(time * 15)) * 3 * (player.speed / PLAYER_SPEED_REF);
  drawKartSprite(
    ctx,
    W / 2 + player.steer * 34 + player.driftDir * 26,
    H - 30 - bounce + shake,
    336,
    player.racer,
    {
      steer: player.steer,
      driftDir: player.driftDir,
      spinAngle: player.spinTime > 0 ? player.spinAngle : 0,
      shield: player.shield,
      nova: player.novaTime > 0,
      boost: player.boostTime > 0,
      name: null,
      isPlayer: true,
      time,
      driftTier: player.driftTime >= 1.55 ? 2 : player.driftTime >= 0.7 ? 1 : 0,
    },
  );

  // Confetti over everything at the finish.
  for (const c of race.confetti) {
    ctx.save();
    ctx.translate(c.x * W, c.y * H);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.colour;
    ctx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
    ctx.restore();
  }
}

const PLAYER_SPEED_REF = 6720;
