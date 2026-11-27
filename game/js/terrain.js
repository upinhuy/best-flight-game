// terrain.js — the Kepulauan Merpati archipelago: a procedural heightmap island
// chain, sea, runway, town, lighthouse, volcano, trees and drifting clouds.
// One fixed seed, so the world is identical on every load and every screenshot.

import { mulberry32, clamp, smoothstep } from './vecmath.js';
import { buildBox, buildCone, buildCylinder, buildGrid, buildSphere, concatMeshes } from './geometry.js';

export const WORLD_SIZE = 4200;          // world spans -2100..2100 m on X and Z
export const SEA_LEVEL = 0;
export const RUNWAY = { x: 0, z: 420, heading: 0, length: 620, width: 46 };
export const STRIP = { x: -1150, z: -900, heading: 0.6, length: 380, width: 34 };

const rand = mulberry32(20261126);

// --- Heightfield ------------------------------------------------------------
// Value-noise heightmap: a few island bumps on a rolling base, flattened
// around the runway and the short strip so both are landable.
function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 2 - 1;
}

function valueNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sz;
}

function fbm(x, z) {
  return valueNoise(x, z) * 0.55 + valueNoise(x * 2.1, z * 2.1) * 0.3 + valueNoise(x * 4.3, z * 4.3) * 0.15;
}

function islandBump(x, z, cx, cz, radius, height) {
  const d = Math.hypot(x - cx, z - cz) / radius;
  if (d >= 1) return 0;
  return height * (1 - d * d) * (1 - d * d);
}

function flatNear(x, z, cx, cz, radius) {
  const d = Math.hypot(x - cx, z - cz);
  return smoothstep(radius * 0.55, radius, d); // 0 inside the flat zone, 1 outside
}

export function groundHeight(x, z) {
  const half = WORLD_SIZE / 2;
  const edge = smoothstep(half, half * 0.72, Math.max(Math.abs(x), Math.abs(z)));
  // Rolling base high enough that the islands read as broad land with real
  // beaches, not thin ridges poking out of the sea: most open ground sits
  // 4-24 m up, so the sea shows in the channels and around the coast.
  let h = 10 + fbm(x * 0.004, z * 0.004) * 14;
  h += islandBump(x, z, 0, 420, 1150, 70);        // main island (runway)
  h += islandBump(x, z, -1150, -900, 780, 80);   // west island (short strip)
  h += islandBump(x, z, 1250, -1050, 700, 170);  // volcano island
  h += islandBump(x, z, 1350, 1150, 620, 40);    // north-east islet
  h += islandBump(x, z, -1500, 1250, 520, 30);   // south-west islet
  h *= edge;
  // Flatten the two landing areas so a touchdown reads as a landing, not a crash.
  const fr = flatNear(x, z, RUNWAY.x, RUNWAY.z, 420);
  const fs = flatNear(x, z, STRIP.x, STRIP.z, 300);
  const flat = Math.min(fr, fs);
  return 4.5 + (h - 4.5) * flat;
}

// --- Colours ----------------------------------------------------------------
const GRASS = [0.32, 0.62, 0.26];
const GRASS_DRY = [0.55, 0.62, 0.28];
const SAND = [0.87, 0.78, 0.55];
const ROCK = [0.45, 0.42, 0.40];
const SEA = [0.05, 0.30, 0.55];
const RUNWAY_GREY = [0.22, 0.23, 0.25];
const RUNWAY_LINE = [0.92, 0.92, 0.85];

function terrainColor(x, z, h) {
  if (h < 7) return SAND;
  if (h > 95) return ROCK;
  const n = fbm(x * 0.02 + 7, z * 0.02 - 3) * 0.5 + 0.5;
  return [
    GRASS[0] + (GRASS_DRY[0] - GRASS[0]) * n,
    GRASS[1] + (GRASS_DRY[1] - GRASS[1]) * n,
    GRASS[2] + (GRASS_DRY[2] - GRASS[2]) * n,
  ];
}

// --- Meshes -----------------------------------------------------------------
export function buildTerrainMesh() {
  const N = 110; // grid cells per side
  const half = WORLD_SIZE / 2;
  const step = WORLD_SIZE / N;
  const out = [];
  for (let iz = 0; iz < N; iz++) {
    for (let ix = 0; ix < N; ix++) {
      const x0 = -half + ix * step, x1 = x0 + step;
      const z0 = -half + iz * step, z1 = z0 + step;
      const h00 = groundHeight(x0, z0), h10 = groundHeight(x1, z0);
      const h01 = groundHeight(x0, z1), h11 = groundHeight(x1, z1);
      const c = terrainColor((x0 + x1) / 2, (z0 + z1) / 2, (h00 + h10 + h01 + h11) / 4);
      // Two triangles per cell, flat-shaded via geometry helpers' normal calc.
      const a = [x0, h00, z0], b = [x1, h10, z0], d = [x1, h11, z1], e = [x0, h01, z1];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = e[0] - a[0], vy = e[1] - a[1], vz = e[2] - a[2];
      // Normal from v x u (not u x v): the old order pointed DOWN, so the
      // lambert term was always 0 and the ground shaded at half light.
      let nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      // Wound so the front face points UP: the old order (a,b,d / a,d,e)
      // faced down, so backface culling erased flat ground and the sea
      // from any camera above it — only slopes facing the camera showed.
      for (const p of [a, d, b, a, e, d]) out.push(p[0], p[1], p[2], nx, ny, nz, c[0], c[1], c[2]);
    }
  }
  return new Float32Array(out);
}

function buildRunwayStrip(r) {
  // Dark asphalt slab, white centre dashes and threshold bars, slightly
  // above the flattened ground so it never z-fights the terrain.
  const y = 5.6;
  const dx = Math.sin(r.heading), dz = Math.cos(r.heading);
  const px = Math.cos(r.heading), pz = -Math.sin(r.heading);
  const L = r.length / 2, W = r.width / 2;
  const corner = (along, across) => [
    r.x + dx * along + px * across,
    y,
    r.z + dz * along + pz * across,
  ];
  const slab = [];
  const a = corner(-L, -W), b = corner(L, -W), c = corner(L, W), d = corner(-L, W);
  const pushQ = (p, q, s, t, col) => {
    for (const pt of [p, q, s, p, s, t]) slab.push(pt[0], pt[1], pt[2], 0, 1, 0, col[0], col[1], col[2]);
  };
  pushQ(a, b, c, d, RUNWAY_GREY);
  // Centre dashes.
  for (let s = -L + 30; s < L - 30; s += 60) {
    pushQ(corner(s, -2), corner(s + 30, -2), corner(s + 30, 2), corner(s, 2), RUNWAY_LINE);
  }
  // Threshold bars at both ends.
  for (const end of [-L + 14, L - 26]) {
    pushQ(corner(end, -W + 6), corner(end + 12, -W + 6), corner(end + 12, W - 6), corner(end, W - 6), RUNWAY_LINE);
  }
  return new Float32Array(slab);
}

function buildTown() {
  const parts = [];
  const palette = [
    [0.85, 0.55, 0.45], [0.95, 0.85, 0.60], [0.60, 0.75, 0.85],
    [0.85, 0.70, 0.55], [0.70, 0.60, 0.75], [0.90, 0.60, 0.55],
  ];
  for (let i = 0; i < 26; i++) {
    const x = 180 + rand() * 560;
    const z = 620 + rand() * 420;
    const w = 22 + rand() * 26, d = 22 + rand() * 26, h = 16 + rand() * 34;
    const y = groundHeight(x, z);
    const c = palette[i % palette.length];
    parts.push(buildBox(x, y + h / 2, z, w, h, d, c));
    // Pitched roof.
    parts.push(buildCone(x, y + h, z, Math.max(w, d) * 0.72, 10 + rand() * 8, 4, [0.55, 0.25, 0.20]));
  }
  // Control tower beside the runway.
  parts.push(buildCylinder(150, groundHeight(150, 240) + 26, 240, 9, 11, 52, 10, [0.85, 0.85, 0.80]));
  parts.push(buildCylinder(150, groundHeight(150, 240) + 56, 240, 12, 10, 10, 10, [0.25, 0.45, 0.70]));
  return concatMeshes(parts);
}

function buildLandmarks() {
  const parts = [];
  // Lighthouse on the north-east islet, white with a red top.
  const lx = 1350, lz = 1150, ly = groundHeight(lx, lz);
  parts.push(buildCylinder(lx, ly + 22, lz, 5, 7, 44, 10, [0.93, 0.93, 0.88]));
  parts.push(buildCylinder(lx, ly + 47, lz, 6.5, 6.5, 6, 10, [0.75, 0.20, 0.18]));
  parts.push(buildSphere(lx, ly + 53, lz, 4.5, 6, 8, [1.0, 0.9, 0.4]));
  // Volcano cone on the south-east island. The crater is a dark bowl SUNK
  // into the apex (never a disc floating on top), with a glowing lava disc
  // inside it and a smoke plume rising above — so the mountain reads as a
  // volcano, not a tent. A smaller shoulder cone breaks the perfect
  // triangle silhouette on the south-west flank.
  const vx = 1250, vz = -1050, vy = groundHeight(vx, vz);
  parts.push(buildCone(vx, vy - 40, vz, 260, 190, 12, [0.42, 0.38, 0.36]));
  parts.push(buildCone(vx - 190, vy - 105, vz + 140, 130, 95, 10, [0.48, 0.44, 0.40]));
  parts.push(buildCylinder(vx, vy + 138, vz, 30, 38, 8, 12, [0.16, 0.14, 0.13]));
  parts.push(buildCylinder(vx, vy + 143, vz, 23, 23, 2, 12, [1.0, 0.45, 0.12]));
  // Smoke plume: grey puffs stacked above the crater, widening as they rise.
  const smokeY = [vy + 168, vy + 196, vy + 228, vy + 264];
  const smokeR = [16, 21, 27, 34];
  for (let i = 0; i < 4; i++) {
    parts.push(buildSphere(vx + (i % 2 ? 8 : -6), smokeY[i], vz + (i % 2 ? -4 : 7), smokeR[i], 5, 7, [0.82, 0.82, 0.84]));
  }
  // Palm trees scattered on the main island and the west island.
  for (let i = 0; i < 70; i++) {
    const cx = i < 40 ? -400 + rand() * 900 : -1500 + rand() * 700;
    const cz = i < 40 ? 100 + rand() * 800 : -1200 + rand() * 600;
    const y = groundHeight(cx, cz);
    if (y < 7) continue;
    parts.push(buildCylinder(cx, y + 7, cz, 1.1, 1.6, 14, 6, [0.45, 0.32, 0.20]));
    parts.push(buildCone(cx, y + 14, cz, 7, 9, 6, [0.20, 0.55, 0.25]));
  }
  return concatMeshes(parts);
}

export function buildClouds() {
  // Puffy low-poly cloud blobs drifting slowly; positions are fixed here,
  // the renderer animates them by offsetting X with time.
  const parts = [];
  for (let i = 0; i < 16; i++) {
    const x = -1900 + rand() * 3800;
    const z = -1900 + rand() * 3800;
    const y = 300 + rand() * 130;
    const s = 26 + rand() * 30;
    parts.push(buildSphere(x, y, z, s, 5, 7, [1, 1, 1]));
    parts.push(buildSphere(x + s * 0.8, y - s * 0.15, z, s * 0.7, 5, 7, [1, 1, 1]));
    parts.push(buildSphere(x - s * 0.8, y - s * 0.1, z + s * 0.2, s * 0.65, 5, 7, [1, 1, 1]));
  }
  return { mesh: concatMeshes(parts), count: 16 };
}

export function buildWorld() {
  return {
    terrain: buildTerrainMesh(),
    sea: buildGrid(-WORLD_SIZE / 2, -WORLD_SIZE / 2, WORLD_SIZE / 2, WORLD_SIZE / 2, SEA_LEVEL + 0.4, SEA),
    runway: buildRunwayStrip(RUNWAY),
    strip: buildRunwayStrip(STRIP),
    town: buildTown(),
    landmarks: buildLandmarks(),
    clouds: buildClouds(),
  };
}
