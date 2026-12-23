// Heads-up display, title menu, countdown and results screens.
//
// The HUD is sized to stay readable when a screenshot is shrunk to a
// thumbnail: lap and position are the biggest numbers on screen, the held
// item sits in a labelled slot, and a progress rail on the right shows all
// eight karts between the start and the chequered flag. Menus register
// clickable buttons in `buttons` for the mouse handler in main.js.

import { VIEW, drawKartSprite } from './render.js';
import { ITEMS } from './items.js';
import { ordinal, formatTime } from './kart.js';
import { TRACKS } from './tracks.js';

export const buttons = []; // { id, x, y, w, h } rebuilt by each draw

const FONT = 'system-ui, "Segoe UI", Roboto, sans-serif';

function panel(ctx, x, y, w, h, fill = 'rgba(13,17,36,0.72)') {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function text(ctx, str, x, y, size, colour = '#ffffff', align = 'left', weight = 900) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(3, size * 0.14);
  ctx.strokeStyle = 'rgba(10,12,28,0.75)';
  ctx.strokeText(str, x, y);
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}

function button(ctx, id, x, y, w, h, label, accent = '#ff4757', size = 26) {
  buttons.push({ id, x, y, w, h });
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, size, '#ffffff', 'center');
}

// --- in-race HUD --------------------------------------------------------------
export function drawHUD(ctx, race, time) {
  const { width: W, height: H } = VIEW;
  const player = race.player;

  // Lap counter, top left — the number a screenshot must show.
  panel(ctx, 22, 20, 218, 92);
  text(ctx, 'LAP', 44, 48, 24, '#ffd166');
  text(ctx, `${player.lap}/${race.totalLaps}`, 128, 74, 58, '#ffffff');
  // Race clock and best lap under it.
  panel(ctx, 22, 122, 218, 62);
  text(ctx, formatTime(race.time), 44, 144, 30, '#ffffff');
  text(ctx, `BEST ${formatTime(player.bestLap)}`, 44, 170, 19, '#9fd8ff', 'left', 800);

  // Position, top right.
  panel(ctx, W - 240, 20, 218, 92);
  text(ctx, 'POS', W - 218, 48, 24, '#ffd166');
  const posColour = player.position === 1 ? '#ffd166' : '#ffffff';
  text(ctx, `${player.position}`, W - 128, 74, 62, posColour, 'center');
  text(ctx, `/8`, W - 62, 80, 34, '#c8d2e8', 'center');

  // Standings chips under the position: colour dot + name, player lit.
  const standings = race.standings();
  panel(ctx, W - 240, 122, 218, 8 * 27 + 14);
  standings.forEach((kart, i) => {
    const y = 122 + 20 + i * 27;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,71,87,0.35)';
      ctx.beginPath(); ctx.roundRect(W - 232, y - 12, 202, 24, 8); ctx.fill();
    }
    ctx.fillStyle = kart.racer.colour;
    ctx.beginPath(); ctx.arc(W - 212, y, 8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    text(ctx, `${i + 1} ${kart.racer.name}${kart.isPlayer ? ' (YOU)' : ''}`,
      W - 196, y + 1, 19, kart.isPlayer ? '#ffffff' : '#dbe4f5', 'left', 800);
  });

  // Progress rail: every kart between start and finish, right edge.
  const railX = W - 34;
  const railTop = 392;
  const railH = 252;
  ctx.fillStyle = 'rgba(13,17,36,0.55)';
  ctx.beginPath(); ctx.roundRect(railX - 13, railTop - 26, 26, railH + 52, 13); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(railX, railTop); ctx.lineTo(railX, railTop + railH); ctx.stroke();
  // Chequered finish cap.
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 2; c++) {
      ctx.fillStyle = (r + c) % 2 ? '#14161f' : '#f7f7f2';
      ctx.fillRect(railX - 9 + c * 9, railTop - 22 + r * 9, 9, 9);
    }
  }
  for (const kart of race.karts) {
    const t = Math.max(0, Math.min(1, kart.z / race.finishZ));
    const y = railTop + railH - t * railH;
    ctx.fillStyle = kart.racer.colour;
    ctx.beginPath(); ctx.arc(railX, y, kart.isPlayer ? 9 : 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(255,255,255,0.7)';
    ctx.lineWidth = kart.isPlayer ? 3 : 1.6;
    ctx.stroke();
  }

  // Item slot, bottom left: icon, name, and how to fire it.
  panel(ctx, 22, H - 128, 252, 106);
  text(ctx, 'ITEM', 44, H - 104, 20, '#ffd166');
  if (player.rouletteTime > 0) {
    const ids = Object.keys(ITEMS);
    const shown = ITEMS[ids[Math.floor(time * 14) % ids.length]];
    drawItemIcon(ctx, shown, 78, H - 58, 30);
    text(ctx, '···', 128, H - 58, 34, '#ffffff');
  } else if (player.item) {
    const item = ITEMS[player.item];
    const pulse = 1 + Math.sin(time * 6) * 0.06;
    drawItemIcon(ctx, item, 78, H - 58, 32 * pulse);
    text(ctx, item.name, 124, H - 70, 23, '#ffffff');
    text(ctx, 'SPACE to use', 124, H - 44, 18, '#9fd8ff', 'left', 800);
  } else if (player.shield) {
    drawItemIcon(ctx, ITEMS.shield, 78, H - 58, 32);
    text(ctx, 'Shield up!', 124, H - 58, 23, '#aef3ff');
  } else if (player.novaTime > 0) {
    drawItemIcon(ctx, ITEMS.nova, 78, H - 58, 32);
    text(ctx, 'NOVA!', 124, H - 58, 26, '#feca57');
  } else {
    text(ctx, 'grab a ? box', 44, H - 58, 23, '#aeb9d4', 'left', 800);
  }

  // Speed and drift/boost meter, bottom right.
  panel(ctx, W - 292, H - 128, 252, 106);
  const kmh = Math.round(player.speed * 0.021);
  text(ctx, `${kmh}`, W - 168, H - 88, 52, player.boostTime > 0 ? '#ffd166' : '#ffffff', 'center');
  text(ctx, 'km/h', W - 82, H - 76, 20, '#9fd8ff', 'center', 800);
  // Meter: drift charge fills blue then orange; boost drains gold.
  const meterX = W - 268;
  const meterW = 204;
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(meterX, H - 46, meterW, 14, 7); ctx.fill();
  let fill = 0;
  let colour = '#54c8ff';
  if (player.boostTime > 0) {
    fill = Math.min(1, player.boostTime / 1.7);
    colour = '#ffd166';
  } else if (player.driftDir !== 0) {
    fill = Math.min(1, player.driftTime / 1.55);
    colour = player.driftTime >= 1.55 ? '#ff9f43' : player.driftTime >= 0.7 ? '#54c8ff' : '#7a8db0';
  }
  if (fill > 0) {
    ctx.fillStyle = colour;
    ctx.beginPath(); ctx.roundRect(meterX, H - 46, meterW * fill, 14, 7); ctx.fill();
  }
  text(ctx, player.boostTime > 0 ? 'BOOST!' : player.driftDir !== 0 ? 'DRIFT…' : 'SHIFT = drift',
    meterX, H - 58, 16, '#dbe4f5', 'left', 800);

  // Centre announcements: FINAL LAP, GO, FINISH.
  if (race.messageTime > 0 && race.message) {
    const scale = 1 + Math.max(0, race.messageTime - 1.9) * 0.35;
    text(ctx, race.message, W / 2, 150, Math.round(64 * scale), '#ffd166', 'center');
  }
  if (player.onShortcut) {
    text(ctx, 'SHORTCUT!', W / 2, 216, 34, '#7df9ff', 'center');
  }
}

function drawItemIcon(ctx, item, x, y, r) {
  ctx.save();
  ctx.fillStyle = item.colour;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.round(r * 1.15)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(item.icon, x, y + 1);
  ctx.restore();
}

// --- countdown ------------------------------------------------------------------
export function drawCountdown(ctx, race) {
  const { width: W } = VIEW;
  const n = Math.ceil(race.countdown);
  // Start lights.
  panel(ctx, W / 2 - 118, 66, 236, 84);
  for (let i = 0; i < 3; i++) {
    const lit = n <= 3 - i;
    ctx.fillStyle = lit ? '#ff4757' : 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.arc(W / 2 - 64 + i * 64, 108, 24, 0, Math.PI * 2); ctx.fill();
    if (lit) {
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }
  if (n >= 1 && n <= 3) {
    text(ctx, `${n}`, W / 2, 238, 140, '#ffffff', 'center');
  }
  text(ctx, 'Hold ↑ / W for a launch boost!', W / 2, 664, 25, '#ffffff', 'center', 800);
}

// --- title menu -------------------------------------------------------------------
export function drawMenu(ctx, selectedTrack, time) {
  const { width: W, height: H } = VIEW;
  buttons.length = 0;
  // Dim the demo scene behind the menu.
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(10,13,34,0.42)');
  grad.addColorStop(0.62, 'rgba(10,13,34,0.10)');
  grad.addColorStop(1, 'rgba(10,13,34,0.66)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  text(ctx, 'LANTERN REEF', W / 2, 86, 84, '#ffd166', 'center');
  text(ctx, 'K A R T   G P', W / 2, 152, 54, '#ffffff', 'center');
  text(ctx, '8 karts · 3 laps · items, drifts and one glowing shortcut',
    W / 2, 198, 25, '#cfe8ff', 'center', 800);

  // Track cards.
  const cardW = 372;
  const cardH = 168;
  const startX = (W - (cardW * 3 + 28 * 2)) / 2;
  const cardY = 392;
  TRACKS.forEach((track, i) => {
    const x = startX + i * (cardW + 28);
    const selected = i === selectedTrack;
    buttons.push({ id: `track-${i}`, x, y: cardY, w: cardW, h: cardH });
    panel(ctx, x, cardY, cardW, cardH,
      selected ? 'rgba(255,71,87,0.88)' : 'rgba(13,17,36,0.78)');
    // Palette strip.
    const pal = track.palette;
    const strip = ctx.createLinearGradient(x, 0, x + cardW, 0);
    strip.addColorStop(0, pal.skyTop);
    strip.addColorStop(0.5, pal.skyLow);
    strip.addColorStop(1, pal.grassA);
    ctx.fillStyle = strip;
    ctx.beginPath(); ctx.roundRect(x + 14, cardY + 14, cardW - 28, 34, 10); ctx.fill();
    text(ctx, track.name, x + cardW / 2, cardY + 78, 34, '#ffffff', 'center');
    ctx.font = `700 18px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8eefc';
    wrapText(ctx, track.tagline, x + cardW / 2, cardY + 106, cardW - 40, 22);
    if (selected) text(ctx, '★ SELECTED', x + cardW / 2, cardY + cardH - 17, 18, '#ffe9a8', 'center', 800);
  });

  button(ctx, 'start', W / 2 - 190, 592, 380, 72, '🏁  START RACE', '#ff4757', 34);
  text(ctx, '←→ / A D steer · ↑ / W accelerate · ↓ / S brake · SHIFT drift · SPACE item · P pause · M mute',
    W / 2, 692, 21, '#ffffff', 'center', 800);
  void time;
}

function wrapText(ctx, str, x, y, maxWidth, lineHeight) {
  const words = str.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, yy);
      line = word;
      yy += lineHeight;
    } else line = trial;
  }
  if (line) ctx.fillText(line, x, yy);
}

// --- pause and results --------------------------------------------------------------
export function drawPause(ctx) {
  const { width: W, height: H } = VIEW;
  buttons.length = 0;
  ctx.fillStyle = 'rgba(8,10,26,0.62)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 260, 190, 520, 340);
  text(ctx, 'PAUSED', W / 2, 252, 56, '#ffffff', 'center');
  button(ctx, 'resume', W / 2 - 170, 306, 340, 60, '▶  RESUME', '#2ed573', 28);
  button(ctx, 'restart', W / 2 - 170, 382, 340, 60, '↻  RESTART', '#ffa502', 28);
  button(ctx, 'menu', W / 2 - 170, 458, 340, 60, '☰  TRACK MENU', '#57606f', 28);
}

export function drawResults(ctx, race, time) {
  const { width: W, height: H } = VIEW;
  buttons.length = 0;
  ctx.fillStyle = 'rgba(8,10,26,0.45)';
  ctx.fillRect(0, 0, W, H);
  const player = race.player;
  const won = player.position === 1;

  panel(ctx, W / 2 - 360, 54, 720, 512, 'rgba(11,15,34,0.90)');
  text(ctx, won ? '🏆 YOU WIN!' : `FINISHED ${ordinal(player.position).toUpperCase()}`,
    W / 2, 112, 58, won ? '#ffd166' : '#ffffff', 'center');
  text(ctx, `${race.def.name} · best lap ${formatTime(player.bestLap)}`,
    W / 2, 152, 24, '#9fd8ff', 'center', 800);

  // Podium karts for the top three.
  const standings = race.standings();
  const podium = [standings[1], standings[0], standings[2]];
  const podiumX = [W / 2 - 210, W / 2, W / 2 + 210];
  const podiumY = [364, 342, 370];
  const podiumW = [150, 190, 140];
  podium.forEach((kart, i) => {
    if (!kart) return;
    drawKartSprite(ctx, podiumX[i], podiumY[i], podiumW[i], kart.racer,
      { name: kart.racer.name, isPlayer: kart.isPlayer, time });
  });

  // Full standings with times.
  standings.forEach((kart, i) => {
    const y = 402 + i * 20;
    const label = `${i + 1}.  ${kart.racer.name}${kart.isPlayer ? ' (YOU)' : ''}`;
    text(ctx, label, W / 2 - 300, y, 20,
      kart.isPlayer ? '#ffd166' : '#e8eefc', 'left', 800);
    text(ctx, formatTime(race.projectedFinish(kart)), W / 2 + 300, y, 20,
      '#c8d2e8', 'right', 800);
  });

  button(ctx, 'restart', W / 2 - 330, 588, 300, 64, '↻  RACE AGAIN', '#ff4757', 28);
  button(ctx, 'next', W / 2 - 10, 588, 320, 64, 'NEXT TRACK  »', '#1e90ff', 28);
  button(ctx, 'menu', W / 2 - 150, 662, 300, 48, '☰  MENU', '#57606f', 24);
  void H;
}
