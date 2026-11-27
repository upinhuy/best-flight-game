// render.js — the WebGL renderer for Merpati Express. One lambert shader
// with distance fog, a chase camera and a cockpit camera, and a draw list
// for the world, the rings and the Merpati herself. No textures, no
// libraries: every pixel comes from the meshes this game builds.

import { mat4Identity, mat4Multiply, mat4Perspective, mat4LookAt, mat4Translate, mat4Scale, mat4FromEuler, clamp, lerp } from './vecmath.js';
import { buildTorus } from './geometry.js';
import { forwardVector } from './flight.js';

const VERT = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec3 aColor;
uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProj;
uniform mat3 uNormalMat;
varying vec3 vColor;
varying vec3 vNormal;
varying float vDist;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vec4 view = uView * world;
  vDist = -view.z;
  vColor = aColor;
  vNormal = normalize(uNormalMat * aNormal);
  gl_Position = uProj * view;
}`;

const FRAG = `
precision mediump float;
varying vec3 vColor;
varying vec3 vNormal;
varying float vDist;
uniform vec3 uSunDir;
uniform vec3 uFogColor;
void main() {
  float lambert = max(dot(normalize(vNormal), normalize(uSunDir)), 0.0);
  vec3 lit = vColor * (0.5 + 0.5 * lambert);
  // Fog starts far out so distant islands stay recognisable instead of
  // washing into pale ghosts a kilometre away.
  float fog = smoothstep(1000.0, 3800.0, vDist);
  gl_FragColor = vec4(mix(lit, uFogColor, fog), 1.0);
}`;

function compileShader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error('shader: ' + gl.getShaderInfoLog(s));
  }
  return s;
}

function uploadMesh(gl, data) {
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  return { buf, count: data.length / 9 };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: false });
    if (!this.gl) throw new Error('WebGL is not available in this browser');
    const gl = this.gl;
    const prog = gl.createProgram();
    gl.attachShader(prog, compileShader(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compileShader(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('program: ' + gl.getProgramInfoLog(prog));
    }
    gl.useProgram(prog);
    this.prog = prog;
    this.loc = {
      pos: gl.getAttribLocation(prog, 'aPos'),
      normal: gl.getAttribLocation(prog, 'aNormal'),
      color: gl.getAttribLocation(prog, 'aColor'),
      model: gl.getUniformLocation(prog, 'uModel'),
      view: gl.getUniformLocation(prog, 'uView'),
      proj: gl.getUniformLocation(prog, 'uProj'),
      normalMat: gl.getUniformLocation(prog, 'uNormalMat'),
      sunDir: gl.getUniformLocation(prog, 'uSunDir'),
      fogColor: gl.getUniformLocation(prog, 'uFogColor'),
    };
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    this.meshes = new Map();
    this._ringCache = new Map();
    this.chasePos = [0, 60, -40];
    this.propAngle = 0;
    this.cloudOffset = 0;
  }

  // Snap the chase camera behind the plane (used when a mission starts or
  // a screenshot scene is staged, so the first frame is already framed).
  // Close and a touch to the side: a three-quarter rear view, so the red
  // nose and the glass canopy read and the Merpati fills the frame.
  snapCamera(flight) {
    const b = this.basis(flight);
    this.chasePos = [
      flight.pos[0] - b.fwd[0] * 17 + b.up[0] * 5.5 + b.right[0] * 3.5,
      flight.pos[1] - b.fwd[1] * 17 + b.up[1] * 5.5 + b.right[1] * 3.5,
      flight.pos[2] - b.fwd[2] * 17 + b.up[2] * 5.5 + b.right[2] * 3.5,
    ];
  }

  meshFor(data) {
    let m = this.meshes.get(data);
    if (!m) { m = uploadMesh(this.gl, data); this.meshes.set(data, m); }
    return m;
  }

  drawMesh(data, model) {
    const gl = this.gl;
    const m = this.meshFor(data);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
    gl.vertexAttribPointer(this.loc.pos, 3, gl.FLOAT, false, 36, 0);
    gl.vertexAttribPointer(this.loc.normal, 3, gl.FLOAT, false, 36, 12);
    gl.vertexAttribPointer(this.loc.color, 3, gl.FLOAT, false, 36, 24);
    gl.enableVertexAttribArray(this.loc.pos);
    gl.enableVertexAttribArray(this.loc.normal);
    gl.enableVertexAttribArray(this.loc.color);
    gl.uniformMatrix4fv(this.loc.model, false, model);
    // Rotation-only normal matrix: the upper 3x3 of the model matrix.
    const nm = new Float32Array([
      model[0], model[1], model[2],
      model[4], model[5], model[6],
      model[8], model[9], model[10],
    ]);
    gl.uniformMatrix3fv(this.loc.normalMat, false, nm);
    gl.drawArrays(gl.TRIANGLES, 0, m.count);
  }

  // Basis vectors of the plane: forward from yaw/pitch, right and up rolled
  // around the forward axis by the bank angle.
  basis(f) {
    const fwd = forwardVector(f);
    const worldUp = [0, 1, 0];
    let right = [
      fwd[2] * worldUp[1] - fwd[1] * worldUp[2],
      fwd[0] * worldUp[2] - fwd[2] * worldUp[0],
      fwd[1] * worldUp[0] - fwd[0] * worldUp[1],
    ];
    // cross(fwd, up) with fwd=(0,0,1),up=(0,1,0) gives (-1,0,0); flip it.
    right = [-right[0], -right[1], -right[2]];
    const rl = Math.hypot(right[0], right[1], right[2]) || 1;
    right = [right[0] / rl, right[1] / rl, right[2] / rl];
    let up = [
      right[1] * fwd[2] - right[2] * fwd[1],
      right[2] * fwd[0] - right[0] * fwd[2],
      right[0] * fwd[1] - right[1] * fwd[0],
    ];
    // Roll the up/right pair around the forward axis.
    const c = Math.cos(f.roll), s = Math.sin(f.roll);
    const upR = [
      up[0] * c + right[0] * s,
      up[1] * c + right[1] * s,
      up[2] * c + right[2] * s,
    ];
    const rightR = [
      right[0] * c - up[0] * s,
      right[1] * c - up[1] * s,
      right[2] * c - up[2] * s,
    ];
    return { fwd, right: rightR, up: upR };
  }

  draw(world, aircraft, flight, mission, opts) {
    const gl = this.gl;
    const dt = opts.dt;
    const w = this.canvas.width, h = this.canvas.height;
    gl.viewport(0, 0, w, h);
    gl.clearColor(0.50, 0.73, 0.92, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const proj = mat4Perspective((62 * Math.PI) / 180, w / h, 0.5, 6000);
    const b = this.basis(flight);
    let eye, target, upVec;

    if (opts.camera === 'cockpit') {
      // Sit low over the canopy so the red nose cone reads at the bottom
      // of the frame: the eye is just above the glass dome, close enough
      // that the nose tip (4.8 m ahead) sits inside the field of view.
      // The propeller is hidden in this view: it would sweep the lens.
      eye = [
        flight.pos[0] + b.fwd[0] * 1.2 + b.up[0] * 1.5,
        flight.pos[1] + b.fwd[1] * 1.2 + b.up[1] * 1.5,
        flight.pos[2] + b.fwd[2] * 1.2 + b.up[2] * 1.5,
      ];
      target = [
        flight.pos[0] + b.fwd[0] * 60,
        flight.pos[1] + b.fwd[1] * 60,
        flight.pos[2] + b.fwd[2] * 60,
      ];
      upVec = b.up;
    } else {
      // Chase: hover behind and above, easing toward the plane.
      const want = [
        flight.pos[0] - b.fwd[0] * 17 + b.up[0] * 5.5 + b.right[0] * 3.5,
        flight.pos[1] - b.fwd[1] * 17 + b.up[1] * 5.5 + b.right[1] * 3.5,
        flight.pos[2] - b.fwd[2] * 17 + b.up[2] * 5.5 + b.right[2] * 3.5,
      ];
      const k = 1 - Math.exp(-4.5 * dt);
      this.chasePos = [
        lerp(this.chasePos[0], want[0], k),
        lerp(this.chasePos[1], want[1], k),
        lerp(this.chasePos[2], want[2], k),
      ];
      if (this.chasePos[1] < 3) this.chasePos[1] = 3;
      eye = this.chasePos;
      target = [
        flight.pos[0] + b.fwd[0] * 18,
        flight.pos[1] + b.fwd[1] * 18,
        flight.pos[2] + b.fwd[2] * 18,
      ];
      // Roll the camera a little with the plane, never all the way.
      upVec = [
        b.up[0] * 0.35,
        b.up[1] * 0.35 + 0.65,
        b.up[2] * 0.35,
      ];
    }
    const view = mat4LookAt(eye, target, upVec);

    gl.uniformMatrix4fv(this.loc.view, false, view);
    gl.uniformMatrix4fv(this.loc.proj, false, proj);
    gl.uniform3f(this.loc.sunDir, -0.45, 0.8, 0.3);
    gl.uniform3f(this.loc.fogColor, 0.68, 0.80, 0.92);

    const ident = mat4Identity();
    this.drawMesh(world.terrain, ident);
    this.drawMesh(world.sea, ident);
    this.drawMesh(world.runway, ident);
    this.drawMesh(world.strip, ident);
    this.drawMesh(world.town, ident);
    this.drawMesh(world.landmarks, ident);

    // Clouds drift slowly with the wind.
    this.cloudOffset += dt * 1.5;
    const cloudModel = mat4Translate(this.cloudOffset % 400 - 200, 0, 0);
    this.drawMesh(world.clouds.mesh, cloudModel);

    // Rings: the next one gold, passed ones green, the rest pale.
    for (let i = 0; i < mission.def.rings.length; i++) {
      const ring = mission.def.rings[i];
      const passed = i < mission.ringIndex;
      const isNext = i === mission.ringIndex;
      const color = passed ? [0.2, 0.8, 0.35] : isNext ? [1, 0.72, 0.08] : [0.75, 0.78, 0.8];
      const model = mat4Multiply(
        mat4Translate(ring.x, ring.y, ring.z),
        mat4FromEuler(ring.yaw, 0, 0),
      );
      // The next ring pulses gently so the pilot can spot it from afar.
      const pulse = isNext ? 1 + Math.sin(opts.time * 3) * 0.03 : 1;
      const scaled = mat4Multiply(model, mat4Scale(pulse, pulse, pulse));
      this.drawMesh(this.ringMeshData(color), scaled);
    }

    // The Merpati: body at the flight attitude, propeller spinning.
    // (No propeller in the cockpit view — it would sweep across the lens.)
    const model = mat4Multiply(
      mat4Translate(flight.pos[0], flight.pos[1], flight.pos[2]),
      this.modelFromBasis(b),
    );
    this.drawMesh(aircraft.body, model);
    if (opts.camera !== 'cockpit') {
      this.propAngle += dt * (4 + flight.throttle * 42 + flight.speed * 0.35);
      const propModel = mat4Multiply(model, mat4FromEuler(0, 0, this.propAngle));
      this.drawMesh(aircraft.prop, propModel);
    }
  }

  // A torus mesh tinted with the given colour (cached per colour).
  ringMeshData(color) {
    const key = color.join(',');
    let m = this._ringCache.get(key);
    if (!m) {
      m = buildTorus(14, 1.1, 28, 8, color);
      this._ringCache.set(key, m);
    }
    return m;
  }

  // Rotation matrix whose columns are the plane's right, up and forward axes.
  modelFromBasis(b) {
    const m = new Float32Array(16);
    m[0] = b.right[0]; m[1] = b.right[1]; m[2] = b.right[2]; m[3] = 0;
    m[4] = b.up[0]; m[5] = b.up[1]; m[6] = b.up[2]; m[7] = 0;
    m[8] = b.fwd[0]; m[9] = b.fwd[1]; m[10] = b.fwd[2]; m[11] = 0;
    m[12] = 0; m[13] = 0; m[14] = 0; m[15] = 1;
    return m;
  }
}
