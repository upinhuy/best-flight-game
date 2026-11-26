// flight.js — the Merpati's flight model. Arcade at heart, but throttle and
// turn discipline matter: climb bleeds speed, a slow wing stalls, a banked
// turn is the only way around, and a landing is judged on speed, sink rate
// and wings-level. Units are metres, seconds and radians.

import { clamp, lerp } from './vecmath.js';
import { groundHeight, RUNWAY, STRIP, SEA_LEVEL } from './terrain.js';

export const STALL_SPEED = 26;   // m/s — below this the wing stops flying
export const MAX_SPEED = 96;     // m/s at full throttle, level flight
export const GEAR_HEIGHT = 1.2;  // wheels touch this far below the origin

export function createFlight() {
  return {
    pos: [RUNWAY.x, 6.5, RUNWAY.z - 240],
    yaw: 0, pitch: 0, roll: 0,
    speed: 0,
    throttle: 0,
    fuel: 100,
    damage: 0,
    airborne: false,
    onGround: true,
    verticalSpeed: 0,
    wind: [0, 0, 0],
    crashed: false,
    landed: false,
    lastTouchdown: null,
  };
}

// Forward unit vector from yaw/pitch (yaw 0 = +Z, pitch > 0 = nose up).
export function forwardVector(f) {
  const cp = Math.cos(f.pitch);
  return [Math.sin(f.yaw) * cp, Math.sin(f.pitch), Math.cos(f.yaw) * cp];
}

function nearStrip(f, strip) {
  const dx = f.pos[0] - strip.x, dz = f.pos[2] - strip.z;
  const along = dx * Math.sin(strip.heading) + dz * Math.cos(strip.heading);
  const across = dx * Math.cos(strip.heading) - dz * Math.sin(strip.heading);
  return Math.abs(along) < strip.length / 2 && Math.abs(across) < strip.width / 2;
}

export function onAnyRunway(f) {
  return nearStrip(f, RUNWAY) || nearStrip(f, STRIP);
}

// One physics step. input: { pitch: -1..1 (up positive), roll: -1..1
// (right positive), throttleUp, throttleDown, brake }. Returns an event
// string ('takeoff' | 'touchdown' | 'rough' | 'crash' | 'ditch' | null).
export function stepFlight(f, input, dt) {
  if (f.crashed) return null;
  let event = null;

  // --- Throttle ------------------------------------------------------------
  if (input.throttleUp) f.throttle = clamp(f.throttle + dt * 0.45, 0, 1);
  if (input.throttleDown) f.throttle = clamp(f.throttle - dt * 0.6, 0, 1);
  if (f.fuel <= 0) f.throttle = 0;

  // --- Attitude ------------------------------------------------------------
  const agility = f.airborne ? 1 : 0.25;
  f.pitch = clamp(f.pitch + input.pitch * 0.85 * agility * dt, -0.55, 0.55);
  f.roll = clamp(f.roll + input.roll * 1.7 * agility * dt, -1.15, 1.15);
  // Gentle auto-levelling when the stick is centred: a forgiving trainer.
  if (Math.abs(input.roll) < 0.05 && f.airborne) {
    f.roll = lerp(f.roll, 0, Math.min(1, 0.55 * dt));
  }
  // A banked turn yaws the nose around; a level plane flies straight.
  // Positive roll banks right, and banking right turns the nose right.
  f.yaw += f.roll * 0.55 * clamp(f.speed / 60, 0.25, 1) * dt;

  // --- Speed ---------------------------------------------------------------
  const target = 16 + f.throttle * (MAX_SPEED - 16);
  let accel = (target - f.speed) * 0.22;
  accel -= Math.sin(f.pitch) * 13; // climbing costs speed, diving gains it
  if (input.brake) accel -= 14;
  f.speed = clamp(f.speed + accel * dt, 0, MAX_SPEED + 12);

  // --- Lift, stall and sink ------------------------------------------------
  const fwd = forwardVector(f);
  let vx = fwd[0] * f.speed;
  let vy = fwd[1] * f.speed;
  let vz = fwd[2] * f.speed;
  if (f.speed < STALL_SPEED && f.airborne) {
    const deficit = (STALL_SPEED - f.speed) / STALL_SPEED;
    vy -= deficit * 16;              // the nose drops, the wing mushes
    f.pitch = lerp(f.pitch, -0.18, Math.min(1, deficit * 1.4 * dt));
  }
  vx += f.wind[0]; vy += f.wind[1]; vz += f.wind[2];

  f.pos[0] += vx * dt;
  f.pos[1] += vy * dt;
  f.pos[2] += vz * dt;
  f.verticalSpeed = vy;

  // Keep the plane inside the world; the sea beyond is out of bounds.
  const B = 2050;
  f.pos[0] = clamp(f.pos[0], -B, B);
  f.pos[2] = clamp(f.pos[2], -B, B);

  // --- Fuel ----------------------------------------------------------------
  f.fuel = Math.max(0, f.fuel - (0.12 + f.throttle * 0.55) * dt);

  // --- Ground --------------------------------------------------------------
  const ground = groundHeight(f.pos[0], f.pos[2]);
  const clearance = f.pos[1] - ground;
  if (clearance <= GEAR_HEIGHT) {
    const wasAirborne = f.airborne;
    const sink = -vy;
    const onStrip = onAnyRunway(f);
    const wingsLevel = Math.abs(f.roll) < 0.28 && Math.abs(f.pitch) < 0.3;
    if (ground < SEA_LEVEL + 1 && !onStrip) {
      f.crashed = true;
      event = 'ditch';
    } else if (onStrip && sink < 5.5 && wingsLevel && f.speed < 62) {
      // A real landing: wheels kiss, the plane rolls out.
      f.pos[1] = ground + GEAR_HEIGHT;
      f.airborne = false;
      f.onGround = true;
      if (wasAirborne) {
        f.lastTouchdown = { sink, speed: f.speed, quality: sink < 2.2 ? 'perfect' : 'ok' };
        event = 'touchdown';
      }
      // Rolling friction; the plane can lift off again with throttle.
      f.speed = Math.max(0, f.speed - (input.brake ? 22 : 7) * dt);
      if (f.speed > 34 && f.pitch > 0.12) {
        f.airborne = true;
        f.onGround = false;
        event = 'takeoff';
      }
    } else if (sink < 4 && wingsLevel && f.speed < 42) {
      // A rough field landing: survivable, but the airframe remembers it.
      f.pos[1] = ground + GEAR_HEIGHT;
      f.airborne = false;
      f.onGround = true;
      if (wasAirborne) {
        f.damage = Math.min(100, f.damage + 12);
        f.lastTouchdown = { sink, speed: f.speed, quality: 'rough' };
        event = 'rough';
      }
      f.speed = Math.max(0, f.speed - 18 * dt);
    } else {
      // Too fast, too steep, too banked, or into a hillside: the flight ends.
      f.crashed = true;
      event = 'crash';
    }
  } else if (f.speed > STALL_SPEED + 4) {
    f.airborne = true;
    f.onGround = false;
  }

  if (f.damage >= 100) f.crashed = true;
  return event;
}

export function resetFlight(f, mission) {
  const s = mission.start;
  f.pos = [s.x, s.y, s.z];
  f.yaw = s.yaw; f.pitch = 0; f.roll = 0;
  f.speed = s.speed || 0;
  f.throttle = s.throttle || 0;
  f.fuel = mission.fuel ?? 100;
  f.damage = 0;
  f.airborne = s.airborne || false;
  f.onGround = !f.airborne;
  f.verticalSpeed = 0;
  f.wind = mission.wind || [0, 0, 0];
  f.crashed = false;
  f.landed = false;
  f.lastTouchdown = null;
}
