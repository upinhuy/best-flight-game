// main.js — Merpati Express bootstrap: input, game loop, screens
// (title / flying / paused / crashed / complete) and the ?shot= staging
// hooks the screenshots are taken with. The game itself lives in
// flight.js, terrain.js, render.js, hud.js, missions.js and audio.js.

import { createFlight, stepFlight, resetFlight } from './flight.js';
import { buildWorld, RUNWAY } from './terrain.js';
import { buildAircraft } from './aircraft.js';
import { Renderer } from './render.js';
import { Hud } from './hud.js';
import { MISSIONS, createMissionState, updateMission } from './missions.js';
import { GameAudio } from './audio.js';

// Headless test hook: any script error lands in the DOM where --dump-dom sees it.
window.addEventListener('error', (e) => {
  document.body.dataset.error = String(e.message || e.error);
});

const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const world = buildWorld();
const aircraft = buildAircraft();
const renderer = new Renderer(glCanvas);
const hud = new Hud(hudCanvas);
const audio = new GameAudio();

let missionIndex = 0;
let mission = createMissionState(MISSIONS[0]);
let flight = createFlight();
let state = 'title'; // title | playing | paused | crashed | complete
let camera = 'chase';
let time = 0;
let lastTs = 0;
let crashReason = '';
let shotMode = null;
let shotFreeze = false; // staged screenshots: hold the pose, no physics

const keys = new Set();
const $ = (id) => document.getElementById(id);

function show(id, on) {
  const el = $(id);
  if (el) el.style.display = on ? 'flex' : 'none';
}

function setScreen(name) {
  state = name;
  show('title-screen', name === 'title');
  show('pause-screen', name === 'paused');
  show('end-screen', name === 'crashed' || name === 'complete');
}

function startMission(index) {
  missionIndex = index;
  mission = createMissionState(MISSIONS[index]);
  flight = createFlight();
  resetFlight(flight, mission.def);
  mission.started = true;
  mission.message = mission.def.blurb;
  mission.messageUntil = time + 2.8;
  renderer.snapCamera(flight);
  setScreen('playing');
  audio.ensure();
}

// Staged scenes for the screenshots: the real game running, the plane
// placed mid-flight so every shot shows the game at its best. Physics is
// frozen for the photo (shotFreeze): the pose, the camera and the HUD are
// exactly what a pilot sees mid-flight, held still so the frame can be
// composed — and the mission toast is hidden, so no text covers the scene.
function applyShot(n) {
  shotMode = n;
  shotFreeze = true;
  startMission(0);
  mission.message = '';
  mission.messageUntil = 0;
  const f = flight;
  if (n === 1) {
    // Cover: chase view, rings ahead over the main island.
    f.pos = [0, 90, 620]; f.yaw = 0.08; f.pitch = 0.02; f.roll = 0.1;
    f.speed = 58; f.throttle = 0.68; f.airborne = true; f.onGround = false;
    mission.ringIndex = 0; mission.elapsed = 41; mission.score = 150;
    camera = 'chase';
  } else if (n === 2) {
    // Cockpit: instruments lit, the next golden ring dead ahead and the
    // smoking volcano behind it — plane, ring and volcano on one line.
    f.pos = [1250, 130, 300]; f.yaw = 3.14159; f.pitch = -0.04; f.roll = 0.05;
    f.speed = 62; f.throttle = 0.72; f.airborne = true; f.onGround = false;
    mission.ringIndex = 3; mission.ringsPassed = 3; mission.elapsed = 150; mission.score = 600;
    camera = 'cockpit';
  } else if (n === 3) {
    // Low pass down the runway, town and tower on the right. The plane
    // starts right over the runway centre (flat ground 4.5 m) so it
    // cannot clip the hills that ring the strip. The next ring is the
    // first one, dead ahead past the runway end.
    f.pos = [0, 25, 480]; f.yaw = 0; f.pitch = 0.02; f.roll = 0.06;
    f.speed = 52; f.throttle = 0.6; f.airborne = true; f.onGround = false;
    mission.ringIndex = 0; mission.ringsPassed = 0; mission.elapsed = 210; mission.score = 1250;
    camera = 'chase';
  } else {
    // Banking turn over the town, the lighthouse islet and the next ring
    // ahead: the bank reads in the horizon gauge and in the airframe.
    f.pos = [300, 120, 700]; f.yaw = 1.17; f.pitch = 0.04; f.roll = 0.5;
    f.speed = 62; f.throttle = 0.7; f.airborne = true; f.onGround = false;
    mission.ringIndex = 1; mission.ringsPassed = 1; mission.elapsed = 95; mission.score = 320;
    camera = 'chase';
  }
  renderer.snapCamera(f);
}

function endFlight(reason, title) {
  const details = {
    crash: 'Too fast, too steep, or too banked for the ground below. Land wings-level, slow, on a runway next time.',
    ditch: 'The Merpati is not a boat — the sea swallows a ditching plane.',
    fuel: 'The tank ran dry. A glider still flies: pick a field and land it.',
    complete: 'All rings, both landings, fuel to spare. The islands salute you.',
  };
  crashReason = reason;
  $('end-title').textContent = title;
  $('end-detail').textContent = details[reason] || reason;
  $('end-score').textContent = `Score: ${mission.score}   •   Rings ${mission.ringsPassed}/${mission.def.rings.length}   •   Time ${Math.floor(mission.elapsed / 60)}:${String(Math.floor(mission.elapsed % 60)).padStart(2, '0')}`;
  setScreen(reason === 'complete' ? 'complete' : 'crashed');
}

function readInput() {
  return {
    pitch: (keys.has('ArrowUp') ? 1 : 0) + (keys.has('ArrowDown') ? -1 : 0),
    roll: (keys.has('ArrowRight') ? 1 : 0) + (keys.has('ArrowLeft') ? -1 : 0),
    throttleUp: keys.has('KeyW'),
    throttleDown: keys.has('KeyS'),
    brake: keys.has('Space'),
  };
}

function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000 || 0.016));
  lastTs = ts;
  time += dt;

  if (state === 'playing' && !shotFreeze) {
    const ev = stepFlight(flight, readInput(), dt);
    const mev = updateMission(mission, flight, dt, time);
    if (ev === 'takeoff') {
      mission.message = 'Airborne! Gear up, eyes on the next ring.';
      mission.messageUntil = time + 2.5;
    }
    if (ev === 'touchdown') {
      audio.thud(false);
      if (flight.lastTouchdown) {
        const perfect = flight.lastTouchdown.quality === 'perfect';
        mission.score += perfect ? 120 : 40;
        mission.message = perfect ? 'Perfect landing! +120' : 'Wheels down — nice and smooth.';
        mission.messageUntil = time + 2.5;
      }
    }
    if (ev === 'rough') audio.thud(true);
    if (ev === 'crash' || ev === 'ditch') {
      audio.crash();
      endFlight(ev, ev === 'ditch' ? 'Ditched in the sea' : 'Crashed');
    }
    if (mev === 'ring') audio.ringChime();
    if (mev === 'complete') {
      audio.fanfare();
      endFlight('complete', 'Mission complete!');
    }
    if (mev === 'fuel') {
      endFlight('fuel', 'Out of fuel');
    }
    audio.updateEngine(flight.throttle, flight.speed);
  }

  // Title screen: a slow orbit around the parked plane.
  if (state === 'title') {
    flight.yaw += dt * 0.12;
  }

  renderer.draw(world, aircraft, flight, mission, { dt, time, camera });
  if (state !== 'title') {
    hud.draw(flight, mission, glCanvas.width, glCanvas.height, time, camera);
  }
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  glCanvas.width = w;
  glCanvas.height = h;
  hud.resize(w, h);
}
window.addEventListener('resize', resize);
resize();

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  if (e.repeat) return;
  keys.add(e.code);
  audio.ensure();
  if (e.code === 'Enter') {
    if (state === 'title') startMission(missionIndex);
    else if (state === 'crashed' || state === 'complete') startMission(missionIndex);
  }
  if (e.code === 'KeyC' && state === 'playing') {
    camera = camera === 'chase' ? 'cockpit' : 'chase';
  }
  if (e.code === 'KeyP' && (state === 'playing' || state === 'paused')) {
    setScreen(state === 'playing' ? 'paused' : 'playing');
  }
  if (e.code === 'KeyM') audio.setMuted(!audio.muted);
  if (e.code === 'KeyR' && state === 'playing') {
    resetFlight(flight, mission.def);
    mission = createMissionState(mission.def);
    mission.started = true;
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

// Title-screen mission picker.
document.querySelectorAll('[data-mission]').forEach((btn) => {
  btn.addEventListener('click', () => {
    missionIndex = Number(btn.dataset.mission);
    document.querySelectorAll('[data-mission]').forEach((b) => b.classList.toggle('picked', b === btn));
    $('mission-blurb').textContent = MISSIONS[missionIndex].blurb;
  });
});
$('fly-button').addEventListener('click', () => startMission(missionIndex));
$('resume-button').addEventListener('click', () => setScreen('playing'));
$('retry-button').addEventListener('click', () => startMission(missionIndex));
$('title-button').addEventListener('click', () => {
  flight = createFlight();
  mission = createMissionState(MISSIONS[missionIndex]);
  setScreen('title');
});
glCanvas.addEventListener('click', () => audio.ensure());

// Test hook: live flight and mission state for automated playtests.
// (Read-only view; the game itself never calls it.)
window.__merpati = {
  get flight() { return flight; },
  get mission() { return mission; },
  get state() { return state; },
  get camera() { return camera; },
};

// Boot: a ?shot= param jumps straight into a staged mid-flight scene.
const shot = new URLSearchParams(window.location.search).get('shot');
if (shot) {
  applyShot(Number(shot) || 1);
} else {
  setScreen('title');
}

requestAnimationFrame(frame);
