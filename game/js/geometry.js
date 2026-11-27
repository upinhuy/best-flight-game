// geometry.js — mesh builders for Merpati Express. Every mesh is flat-shaded:
// positions, per-face normals and per-vertex colours, interleaved as
// [x, y, z, nx, ny, nz, r, g, b]. All geometry is generated in code;
// the game ships no model files.

function pushTri(out, a, b, c, color) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz) || 1;
  nx /= l; ny /= l; nz /= l;
  for (const p of [a, b, c]) out.push(p[0], p[1], p[2], nx, ny, nz, color[0], color[1], color[2]);
}

function pushQuad(out, a, b, c, d, color) {
  pushTri(out, a, b, c, color);
  pushTri(out, a, c, d, color);
}

// Axis-aligned box centred at (cx, cy, cz) with size (sx, sy, sz).
// Re-map every vertex's position and normal through fn(x, y, z).
// fn must be a pure rotation (axis swaps / sign flips) so the normals
// stay valid. Used to turn Y-axis primitives (cylinders, cones) into
// Z-axis or X-axis ones: a nose cone points forward, a wheel's axle
// runs across the fuselage.
export function xformVerts(verts, fn) {
  for (let i = 0; i < verts.length; i += 9) {
    const p = fn(verts[i], verts[i + 1], verts[i + 2]);
    verts[i] = p[0]; verts[i + 1] = p[1]; verts[i + 2] = p[2];
    const n = fn(verts[i + 3], verts[i + 4], verts[i + 5]);
    verts[i + 3] = n[0]; verts[i + 4] = n[1]; verts[i + 5] = n[2];
  }
  return verts;
}

export function buildBox(cx, cy, cz, sx, sy, sz, color) {
  const out = [];
  const x0 = cx - sx / 2, x1 = cx + sx / 2;
  const y0 = cy - sy / 2, y1 = cy + sy / 2;
  const z0 = cz - sz / 2, z1 = cz + sz / 2;
  pushQuad(out, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], color);
  pushQuad(out, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], color);
  pushQuad(out, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], color);
  pushQuad(out, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], color);
  pushQuad(out, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], color);
  pushQuad(out, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], color);
  return new Float32Array(out);
}

// Cylinder along Y, centred at (cx, cy, cz). topR/bottomR allow cones and frustums.
export function buildCylinder(cx, cy, cz, topR, bottomR, height, segments, color, topColor) {
  const out = [];
  const y0 = cy - height / 2, y1 = cy + height / 2;
  const tc = topColor || color;
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const x0 = Math.cos(a0), z0 = Math.sin(a0);
    const x1 = Math.cos(a1), z1 = Math.sin(a1);
    // Side wall: wound so the face points OUTWARD (up the wall first,
    // then around). The old order faced inward, so every cylinder in
    // the game — fuselage, nose cone, volcano, trees, lighthouse —
    // shaded flat grey at ambient light only and the red nose read grey.
    pushQuad(out,
      [cx + x0 * bottomR, y0, cz + z0 * bottomR],
      [cx + x0 * topR, y1, cz + z0 * topR],
      [cx + x1 * topR, y1, cz + z1 * topR],
      [cx + x1 * bottomR, y0, cz + z1 * bottomR], color);
    if (topR > 0.001) pushTri(out, [cx, y1, cz], [cx + x1 * topR, y1, cz + z1 * topR], [cx + x0 * topR, y1, cz + z0 * topR], tc);
    if (bottomR > 0.001) pushTri(out, [cx, y0, cz], [cx + x0 * bottomR, y0, cz + z0 * bottomR], [cx + x1 * bottomR, y0, cz + z1 * bottomR], color);
  }
  return new Float32Array(out);
}

// Cone along Y (a cylinder with top radius 0), base at cy.
export function buildCone(cx, cy, cz, radius, height, segments, color) {
  return buildCylinder(cx, cy + height / 2, cz, 0.001, radius, height, segments, color);
}

// Torus in the XY plane (hole along Z), centred at origin. Used for target rings.
export function buildTorus(radius, tube, radialSegments, tubeSegments, color) {
  const out = [];
  for (let i = 0; i < radialSegments; i++) {
    const a0 = (i / radialSegments) * Math.PI * 2;
    const a1 = ((i + 1) / radialSegments) * Math.PI * 2;
    for (let j = 0; j < tubeSegments; j++) {
      const b0 = (j / tubeSegments) * Math.PI * 2;
      const b1 = ((j + 1) / tubeSegments) * Math.PI * 2;
      const p = (a, b) => [
        (radius + tube * Math.cos(b)) * Math.cos(a),
        (radius + tube * Math.cos(b)) * Math.sin(a),
        tube * Math.sin(b),
      ];
      pushQuad(out, p(a0, b0), p(a1, b0), p(a1, b1), p(a0, b1), color);
    }
  }
  return new Float32Array(out);
}

// Low-poly sphere centred at (cx, cy, cz).
export function buildSphere(cx, cy, cz, radius, latSegments, lonSegments, color) {
  const out = [];
  const p = (lat, lon) => {
    const phi = (lat / latSegments) * Math.PI;
    const theta = (lon / lonSegments) * Math.PI * 2;
    return [
      cx + radius * Math.sin(phi) * Math.cos(theta),
      cy + radius * Math.cos(phi),
      cz + radius * Math.sin(phi) * Math.sin(theta),
    ];
  };
  for (let lat = 0; lat < latSegments; lat++) {
    for (let lon = 0; lon < lonSegments; lon++) {
      pushQuad(out, p(lat, lon), p(lat, lon + 1), p(lat + 1, lon + 1), p(lat + 1, lon), color);
    }
  }
  return new Float32Array(out);
}

// Flat grid in the XZ plane at height y, for the sea and the runway apron.
// Wound so the front face points UP: the old order (a,b,c) faced down,
// so backface culling erased the sea from any camera above it.
export function buildGrid(x0, z0, x1, z1, y, color) {
  const out = [];
  pushQuad(out, [x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], color);
  return new Float32Array(out);
}

export function concatMeshes(parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Float32Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

// Count of vertices (triangles * 3) in a mesh array.
export function vertexCount(mesh) { return mesh.length / 9; }
