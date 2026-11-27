// missions.js — the three sorties of Merpati Express. Each mission is a
// route of golden rings and landings over the archipelago, with its own
// fuel load and weather, scored on time, rings and landing quality.

import { RUNWAY, STRIP } from './terrain.js';

export const RING_RADIUS = 14;

export const MISSIONS = [
  {
    id: 'ring-run',
    name: 'Ring Run',
    blurb: 'Thread all 8 golden rings over the islands, then bring her home.',
    fuel: 100,
    wind: [0, 0, 0],
    start: { x: RUNWAY.x, y: 6.5, z: RUNWAY.z - 240, yaw: 0, speed: 0, throttle: 0, airborne: false },
    rings: [
      { x: 0, y: 95, z: 900, yaw: 0 },
      { x: 320, y: 95, z: 1350, yaw: 0.5 },
      { x: 900, y: 120, z: 1250, yaw: 1.2 },
      { x: 1250, y: 150, z: -200, yaw: 2.6 },
      // Round the volcano's south flank, clear of its cone and its slope:
      // the old ring sat 24 m UNDER the hillside and could never be flown.
      { x: 950, y: 160, z: -1250, yaw: 3.1 },
      { x: 300, y: 100, z: -1250, yaw: -2.2 },
      { x: -700, y: 85, z: -950, yaw: -1.4 },
      { x: -350, y: 95, z: 150, yaw: -0.6 },
    ],
    finish: { kind: 'land', strip: 'main', label: 'Land on the main runway' },
  },
  {
    id: 'island-hop',
    name: 'Island Hop',
    blurb: 'Land on the short west strip, then hop back to the main runway.',
    fuel: 100,
    wind: [2, 0, 0],
    start: { x: RUNWAY.x, y: 6.5, z: RUNWAY.z - 240, yaw: 0, speed: 0, throttle: 0, airborne: false },
    rings: [
      { x: -300, y: 80, z: 300, yaw: -0.8 },
      { x: -850, y: 70, z: -400, yaw: -1.6 },
    ],
    finish: { kind: 'hop', label: 'Land west strip, then main runway' },
  },
  {
    id: 'storm-courier',
    name: 'Storm Courier',
    blurb: 'A mail run in a crosswind on half a tank. No second chances.',
    fuel: 55,
    wind: [7, 0, -3],
    start: { x: RUNWAY.x, y: 6.5, z: RUNWAY.z - 240, yaw: 0, speed: 0, throttle: 0, airborne: false },
    rings: [
      { x: 150, y: 90, z: 1000, yaw: 0.3 },
      { x: 800, y: 130, z: 700, yaw: 1.0 },
      { x: 1350, y: 150, z: -300, yaw: 2.4 },
      { x: 900, y: 120, z: -1300, yaw: -2.6 },
      { x: -200, y: 90, z: -1100, yaw: -1.9 },
      { x: -1100, y: 95, z: -500, yaw: -1.2 },
    ],
    finish: { kind: 'land', strip: 'west', label: 'Land on the west strip' },
  },
];

export function createMissionState(def) {
  return {
    def,
    ringIndex: 0,
    ringsPassed: 0,
    elapsed: 0,
    started: false,
    score: 0,
    landings: 0,
    hopped: false,
    done: false,
    failed: false,
    message: '',
    messageUntil: 0,
  };
}

function ringDistance(f, ring) {
  const dx = f.pos[0] - ring.x, dy = f.pos[1] - ring.y, dz = f.pos[2] - ring.z;
  return Math.hypot(dx, dy, dz);
}

// Advance the mission by one frame. Returns an event for the UI/audio:
// 'ring' | 'landed' | 'complete' | 'fuel' | null.
export function updateMission(m, f, dt, now) {
  if (m.done || m.failed) return null;
  if (m.started) m.elapsed += dt;

  // Fuel out while airborne with no runway under the wheels: the sortie ends.
  if (f.fuel <= 0 && f.airborne) {
    m.failed = true;
    return 'fuel';
  }

  // Next ring: pass within the hoop and it turns green.
  const ring = m.def.rings[m.ringIndex];
  if (ring && f.airborne && ringDistance(f, ring) < RING_RADIUS) {
    m.ringIndex++;
    m.ringsPassed++;
    m.score += 150;
    if (m.ringIndex < m.def.rings.length) {
      m.message = `Ring ${m.ringsPassed}/${m.def.rings.length} — nice flying!`;
      m.messageUntil = now + 2.2;
      return 'ring';
    }
    m.message = 'All rings cleared — bring her in!';
    m.messageUntil = now + 3;
    return 'ring';
  }

  // Landing objectives.
  if (f.lastTouchdown && !f.airborne && f.onGround) {
    const td = f.lastTouchdown;
    f.lastTouchdown = null;
    if (m.def.finish.kind === 'land') {
      const wantWest = m.def.finish.strip === 'west';
      const here = wantWest
        ? Math.hypot(f.pos[0] - STRIP.x, f.pos[2] - STRIP.z) < 260
        : Math.hypot(f.pos[0] - RUNWAY.x, f.pos[2] - RUNWAY.z) < 380;
      if (m.ringIndex >= m.def.rings.length && here) {
        m.done = true;
        m.score += td.quality === 'perfect' ? 500 : 250;
        m.score += Math.max(0, Math.round(1200 - m.elapsed * 2));
        m.score += Math.round(f.fuel * 4);
        return 'complete';
      }
      m.message = 'Wrong field — check the mission panel.';
      m.messageUntil = now + 2.5;
      return 'landed';
    }
    if (m.def.finish.kind === 'hop') {
      const onWest = Math.hypot(f.pos[0] - STRIP.x, f.pos[2] - STRIP.z) < 260;
      const onMain = Math.hypot(f.pos[0] - RUNWAY.x, f.pos[2] - RUNWAY.z) < 380;
      if (!m.hopped && onWest && m.ringIndex >= m.def.rings.length) {
        m.hopped = true;
        m.score += td.quality === 'perfect' ? 400 : 200;
        m.message = 'West strip down! Now hop home to the main runway.';
        m.messageUntil = now + 3;
        return 'landed';
      }
      if (m.hopped && onMain) {
        m.done = true;
        m.score += td.quality === 'perfect' ? 500 : 250;
        m.score += Math.max(0, Math.round(1200 - m.elapsed * 2));
        m.score += Math.round(f.fuel * 4);
        return 'complete';
      }
      m.message = 'Not the strip the mission needs.';
      m.messageUntil = now + 2.5;
      return 'landed';
    }
  }
  return null;
}

export function nextRing(m) {
  return m.def.rings[m.ringIndex] || null;
}

export function missionObjective(m) {
  if (m.done) return 'Mission complete!';
  if (m.failed) return 'Mission failed';
  const ring = nextRing(m);
  if (ring) return `Ring ${m.ringIndex + 1}/${m.def.rings.length}`;
  return m.def.finish.label;
}
