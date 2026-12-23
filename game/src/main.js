// Lantern Reef Kart GP — boot, screen flow and the main loop.
//
// Screens: title menu (with a live grid scene behind it) -> countdown ->
// race -> finish -> results, with pause over the race. The simulation steps
// at a fixed 60 Hz whatever the display does, and race events are turned
// into sound here so the simulation itself stays silent and testable.
//
// URL flags for the maker: ?shot=cover|grid|drift|finish|menu renders one
// staged frame, ?demo=1 lets the autopilot drive, ?test=1 runs a whole
// headless race and writes the summary into the page.

import { Race } from './race.js';
import { TRACKS } from './tracks.js';
import { drawScene } from './render.js';
import { drawHUD, drawMenu, drawCountdown, drawPause, drawResults, buttons } from './hud.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { useItem } from './items.js';
import { stageShot, autopilotControls, runHeadlessTest } from './shots.js';
import { ordinal } from './kart.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const input = new Input(canvas);
const sound = new SoundBank();

const params = new URLSearchParams(window.location.search);
const STEP = 1 / 60;

let screen = 'menu'; // menu | race | paused | results
let selectedTrack = 0;
let race = new Race(TRACKS[0], 41);
let raceSeed = 100;
const demo = params.has('demo');

function startRace(trackIndex) {
  selectedTrack = trackIndex;
  raceSeed += 17;
  race = new Race(TRACKS[trackIndex], raceSeed);
  screen = 'race';
  sound.ensure();
  status.textContent = `${TRACKS[trackIndex].name}: countdown. You start 8th of 8.`;
}

function toMenu() {
  screen = 'menu';
  race = new Race(TRACKS[selectedTrack], 41);
}

function handleButton(id) {
  sound.ensure();
  if (id === 'start') startRace(selectedTrack);
  else if (id.startsWith('track-')) {
    selectedTrack = Number(id.slice(6));
    race = new Race(TRACKS[selectedTrack], 41);
  } else if (id === 'resume') screen = 'race';
  else if (id === 'restart') startRace(selectedTrack);
  else if (id === 'next') startRace((selectedTrack + 1) % TRACKS.length);
  else if (id === 'menu') toMenu();
}

function playEvents() {
  for (const event of race.events) {
    switch (event.type) {
      case 'countBeep': sound.countBeep(); break;
      case 'go': sound.goBeep(); sound.launch(); break;
      case 'pickup': if (event.kart.isPlayer) sound.pickup(); break;
      case 'itemReady': if (event.kart.isPlayer) sound.itemReady(); break;
      case 'itemUse':
        if (event.kart.isPlayer && (event.item === 'boost' || event.item === 'nova')) sound.boost();
        break;
      case 'miniTurbo': if (event.kart.isPlayer) sound.miniTurbo(event.tier); break;
      case 'boostPad': if (event.kart.isPlayer) sound.boost(); break;
      case 'spin': if (event.kart.isPlayer) sound.hit(); break;
      case 'shieldPop': if (event.kart.isPlayer) sound.shieldPop(); break;
      case 'bump': sound.bump(); break;
      case 'wallScrape': if (event.kart.isPlayer) sound.bump(); break;
      case 'lap': sound.lap(); break;
      case 'playerFinish':
        sound.fanfare();
        status.textContent = `Finished ${ordinal(event.position)} of 8.`;
        break;
      default: break;
    }
  }
}

function update(dt) {
  // Edge-triggered actions.
  if (input.consume('mute')) {
    sound.ensure();
    status.textContent = sound.toggleMute() ? 'Sound off.' : 'Sound on.';
  }
  if (input.consume('click') && input.clickPoint) {
    const { x, y } = input.clickPoint;
    const hit = buttons.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    if (hit) handleButton(hit.id);
    else sound.ensure();
  }
  for (let i = 0; i < 3; i++) {
    if (input.consume(`track-${i + 1}`) && screen === 'menu') handleButton(`track-${i}`);
  }
  if (input.consume('confirm')) {
    if (screen === 'menu') startRace(selectedTrack);
    else if (screen === 'results') startRace(selectedTrack);
  }
  if (input.consume('pause')) {
    if (screen === 'race') screen = 'paused';
    else if (screen === 'paused') screen = 'race';
  }
  if (input.consume('restart') && screen !== 'menu') startRace(selectedTrack);
  if (input.consume('item') && screen === 'race' && race.phase === 'race') {
    useItem(race, race.player);
  }

  if (screen === 'race') {
    const controls = demo ? autopilotControls(race) : input.controls();
    if (demo && race.phase === 'countdown') controls.accel = true;
    if (demo && race.player.item && race.phase === 'race') useItem(race, race.player);
    race.step(dt, controls);
    playEvents();
    if (race.phase === 'results') screen = 'results';
  }
  sound.update(race, screen === 'race' && race.phase !== 'results');
}

function draw(time) {
  buttons.length = 0;
  drawScene(ctx, race, time);
  if (screen === 'menu') {
    drawMenu(ctx, selectedTrack, time);
  } else if (screen === 'results') {
    drawResults(ctx, race, time);
  } else {
    drawHUD(ctx, race, time);
    if (race.phase === 'countdown') drawCountdown(ctx, race);
    if (screen === 'paused') drawPause(ctx);
  }
}

// --- maker modes ---------------------------------------------------------------
if (params.has('test')) {
  const summaries = [0, 1, 2].map((i) => runHeadlessTest(i, 7));
  status.textContent = summaries.join(' | ');
  document.title = summaries[0];
  draw(12.34);
} else if (params.has('shot')) {
  const staged = stageShot(params.get('shot'));
  race = staged.race;
  screen = staged.screen;
  selectedTrack = TRACKS.indexOf(race.def);
  draw(12.34);
  status.textContent = `shot ${params.get('shot')} ready`;
  document.title = `shot-${params.get('shot')}-ready`;
} else {
  let last = performance.now();
  let accumulator = 0;
  const frame = (now) => {
    const elapsed = Math.min(0.1, (now - last) / 1000);
    last = now;
    accumulator += elapsed;
    while (accumulator >= STEP) {
      update(STEP);
      accumulator -= STEP;
    }
    draw(now / 1000);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
