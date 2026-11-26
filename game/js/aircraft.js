// aircraft.js — the Merpati, a low-poly single-prop island hopper in red and
// white. Local space: nose points along +Z, wings span X, up is +Y.
// Geometry only; the flight model (flight.js) and renderer (render.js) move it.

import { buildBox, buildCone, buildCylinder, buildSphere, concatMeshes } from './geometry.js';

const WHITE = [0.93, 0.93, 0.90];
const RED = [0.78, 0.16, 0.14];
const DARK = [0.15, 0.16, 0.18];
const GLASS = [0.15, 0.35, 0.55];
const YELLOW = [0.95, 0.75, 0.15];

// Rotate a mesh's positions and normals about the X axis (used to lay the
// Y-axis cylinders along the fuselage's Z axis).
function rotateXMesh(mesh, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const out = new Float32Array(mesh);
  for (let i = 0; i < out.length; i += 9) {
    const y = out[i + 1], z = out[i + 2];
    out[i + 1] = y * c - z * s;
    out[i + 2] = y * s + z * c;
    const ny = out[i + 4], nz = out[i + 5];
    out[i + 4] = ny * c - nz * s;
    out[i + 5] = ny * s + nz * c;
  }
  return out;
}

// Rotate a mesh about the Z axis (used to lay the propeller across the nose).
function rotateZMesh(mesh, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const out = new Float32Array(mesh);
  for (let i = 0; i < out.length; i += 9) {
    const x = out[i], y = out[i + 1];
    out[i] = x * c - y * s;
    out[i + 1] = x * s + y * c;
    const nx = out[i + 3], ny = out[i + 4];
    out[i + 3] = nx * c - ny * s;
    out[i + 4] = nx * s + ny * c;
  }
  return out;
}

export function buildAircraft() {
  const parts = [];

  // Fuselage: white tube from tail (-3.6) to nose (+3.2), red nose cap.
  const body = rotateXMesh(buildCylinder(0, 0, 0, 0.85, 0.55, 6.8, 12, WHITE), Math.PI / 2);
  parts.push(body);
  const nose = rotateXMesh(buildCone(0, 0, 0, 0.85, 1.4, 12, RED), Math.PI / 2);
  // buildCone sits with base at cy; shift it forward by translating its verts.
  for (let i = 0; i < nose.length; i += 9) nose[i + 2] += 3.4;
  parts.push(nose);
  // Tail cone tapering to the tail.
  const tail = rotateXMesh(buildCylinder(0, 0, 0, 0.55, 0.28, 1.6, 10, WHITE), Math.PI / 2);
  for (let i = 0; i < tail.length; i += 9) tail[i + 2] -= 3.8;
  parts.push(tail);

  // Cockpit canopy: a squashed dark-glass dome on top of the nose half.
  // (Scale around the dome's own centre, never the origin, so it keeps
  // its height and actually pokes out of the fuselage.)
  const canopy = buildSphere(0, 0.7, 1.4, 0.85, 6, 10, GLASS);
  for (let i = 0; i < canopy.length; i += 9) {
    canopy[i] *= 0.9;
    canopy[i + 1] = 0.7 + (canopy[i + 1] - 0.7) * 0.7;
  }
  parts.push(canopy);

  // Main wings: white, with red tips and a thin blue stripe.
  parts.push(buildBox(0, -0.05, 0.4, 12.4, 0.22, 2.1, WHITE));
  parts.push(buildBox(-5.9, -0.05, 0.4, 0.9, 0.24, 2.1, RED));
  parts.push(buildBox(5.9, -0.05, 0.4, 0.9, 0.24, 2.1, RED));
  parts.push(buildBox(0, 0.08, 0.4, 12.4, 0.05, 0.5, [0.2, 0.4, 0.7]));
  // Wingtip navigation lights: red left, green right.
  parts.push(buildSphere(-6.2, -0.05, 0.4, 0.16, 5, 6, [1, 0.15, 0.1]));
  parts.push(buildSphere(6.2, -0.05, 0.4, 0.16, 5, 6, [0.15, 1, 0.3]));

  // Tail: horizontal stabiliser and a red vertical fin.
  parts.push(buildBox(0, 0.15, -3.9, 4.2, 0.16, 1.3, WHITE));
  parts.push(buildBox(0, 0.95, -3.9, 0.18, 1.7, 1.5, RED));

  // Landing gear: two wheels and a tail wheel.
  for (const sx of [-1.1, 1.1]) {
    parts.push(buildBox(sx, -0.75, 0.9, 0.14, 0.7, 0.14, DARK));
    const wheel = rotateZMesh(buildCylinder(0, 0, 0, 0.34, 0.34, 0.22, 10, DARK), Math.PI / 2);
    for (let i = 0; i < wheel.length; i += 9) { wheel[i] += sx; wheel[i + 1] -= 1.15; wheel[i + 2] += 0.9; }
    parts.push(wheel);
  }

  // Propeller: hub plus two blades, spinning around Z in front of the nose.
  const propParts = [];
  propParts.push(buildSphere(0, 0, 0, 0.28, 6, 8, DARK));
  propParts.push(buildBox(0, 1.15, 0, 0.22, 2.1, 0.1, DARK));
  propParts.push(buildBox(0, -1.15, 0, 0.22, 2.1, 0.1, DARK));
  propParts.push(buildBox(0, 1.15, 0, 0.26, 0.5, 0.12, YELLOW));
  propParts.push(buildBox(0, -1.15, 0, 0.26, 0.5, 0.12, YELLOW));
  const prop = concatMeshes(propParts);
  // Just ahead of the nose-cone apex (apex sits at z = 4.8).
  for (let i = 0; i < prop.length; i += 9) prop[i + 2] += 4.95;

  return { body: concatMeshes(parts), prop };
}
