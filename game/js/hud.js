// hud.js — the Merpati's instrument panel, drawn each frame on a 2D canvas
// over the 3D view: compass strip, airspeed and altitude tapes, an
// artificial horizon, throttle/fuel/damage gauges, the mission panel and
// pilot messages. The gauges are lit: bright on a dark glassy panel.

import { clamp } from './vecmath.js';
import { missionObjective, nextRing } from './missions.js';

export class Hud {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  resize(w, h) {
    this.canvas.width = w;
    this.canvas.height = h;
  }

  panel(x, y, w, h) {
    const c = this.ctx;
    c.fillStyle = 'rgba(8, 18, 30, 0.62)';
    c.strokeStyle = 'rgba(140, 200, 255, 0.45)';
    c.lineWidth = 1;
    c.beginPath();
    c.roundRect(x, y, w, h, 8);
    c.fill();
    c.stroke();
  }

  text(str, x, y, size, color, align = 'left', weight = '600') {
    const c = this.ctx;
    c.fillStyle = color;
    c.font = `${weight} ${size}px system-ui, sans-serif`;
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.fillText(str, x, y);
  }

  // Compass strip across the top: heading in degrees with cardinal ticks.
  drawCompass(headingDeg, w) {
    const c = this.ctx;
    const cx = w / 2, y = 30;
    this.panel(cx - 190, 12, 380, 38);
    c.save();
    c.beginPath();
    c.rect(cx - 186, 14, 372, 34);
    c.clip();
    for (let d = -60; d <= 60; d += 5) {
      const hdg = Math.round((headingDeg + d + 360) % 360);
      const x = cx + d * 3;
      const major = hdg % 30 === 0;
      c.strokeStyle = major ? '#cfe8ff' : 'rgba(180, 210, 240, 0.5)';
      c.lineWidth = major ? 2 : 1;
      c.beginPath();
      c.moveTo(x, y + (major ? -12 : -6));
      c.lineTo(x, y + 10);
      c.stroke();
      if (major) {
        const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[hdg] || String(hdg);
        this.text(label, x, y - 18, 11, '#cfe8ff', 'center');
      }
    }
    c.restore();
    this.text(String(Math.round(headingDeg)).padStart(3, '0') + '°', cx, y + 2, 20, '#ffffff', 'center', '700');
    // Centre caret.
    c.fillStyle = '#ffd34d';
    c.beginPath();
    c.moveTo(cx - 6, 12);
    c.lineTo(cx + 6, 12);
    c.lineTo(cx, 20);
    c.closePath();
    c.fill();
  }

  // Vertical tape: a labelled value scale with the current value boxed.
  drawTape(x, y, h, value, step, unit, format) {
    const c = this.ctx;
    const w = 74;
    this.panel(x, y, w, h);
    c.save();
    c.beginPath();
    c.rect(x + 2, y + 2, w - 4, h - 4);
    c.clip();
    const mid = y + h / 2;
    const pxPerUnit = (h - 40) / (step * 6);
    const base = Math.floor(value / step) * step;
    for (let v = base - step * 3; v <= base + step * 3; v += step) {
      const yy = mid - (v - value) * pxPerUnit;
      if (yy < y + 14 || yy > y + h - 14) continue;
      c.strokeStyle = 'rgba(200, 225, 250, 0.7)';
      c.beginPath();
      c.moveTo(x + w - 16, yy);
      c.lineTo(x + w - 6, yy);
      c.stroke();
      this.text(format(v), x + w - 20, yy, 11, '#cfe8ff', 'right');
    }
    c.restore();
    // Current-value box.
    c.fillStyle = '#0e2a44';
    c.strokeStyle = '#7fd0ff';
    c.beginPath();
    c.rect(x - 4, mid - 15, w + 8, 30);
    c.fill();
    c.stroke();
    this.text(format(value), x + w / 2, mid, 16, '#ffffff', 'center', '700');
    // Unit label at the top of the tape, clear of the gauges below.
    this.text(unit, x + w / 2, y + 10, 10, '#9fc6e8', 'center');
  }

  // Artificial horizon: a round gauge, sky above and ground below,
  // rotating with bank and sliding with pitch.
  drawHorizon(cx, cy, r, pitch, roll) {
    const c = this.ctx;
    this.panel(cx - r - 10, cy - r - 10, (r + 10) * 2, (r + 10) * 2);
    c.save();
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.clip();
    c.translate(cx, cy);
    c.rotate(-roll);
    const pitchPx = clamp(pitch, -0.6, 0.6) * r * 1.4;
    c.fillStyle = '#3f8fd2';
    c.fillRect(-r - 4, -r - 4 - pitchPx, (r + 4) * 2, r + 4);
    c.fillStyle = '#8a6a42';
    c.fillRect(-r - 4, -pitchPx, (r + 4) * 2, r + 4);
    // Pitch ladder lines.
    c.strokeStyle = 'rgba(255,255,255,0.75)';
    c.lineWidth = 1.5;
    for (const p of [-0.4, -0.2, 0.2, 0.4]) {
      const yy = -p * r * 1.4 - pitchPx;
      c.beginPath();
      c.moveTo(-r * 0.45, yy);
      c.lineTo(r * 0.45, yy);
      c.stroke();
    }
    // Horizon line.
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-r, -pitchPx);
    c.lineTo(r, -pitchPx);
    c.stroke();
    c.restore();
    // Fixed wings marker and rim.
    c.strokeStyle = '#ffd34d';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(cx - r * 0.55, cy);
    c.lineTo(cx - r * 0.2, cy);
    c.moveTo(cx + r * 0.2, cy);
    c.lineTo(cx + r * 0.55, cy);
    c.stroke();
    c.strokeStyle = 'rgba(140, 200, 255, 0.6)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.stroke();
  }

  drawBar(x, y, w, h, frac, color, label, valueText) {
    const c = this.ctx;
    this.text(label, x, y - 9, 11, '#cfe8ff');
    this.panel(x, y, w, h);
    const inner = clamp(frac, 0, 1) * (w - 6);
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x + 3, y + 3, Math.max(0, inner), h - 6, 3);
    c.fill();
    this.text(valueText, x + w + 8, y + h / 2, 12, '#ffffff', 'left', '700');
  }

  // Cockpit dashboard: a dark glass shelf across the bottom of the frame
  // with lit instruments — digital speed and altitude, the horizon gauge
  // in the middle, and the red nose tip at the very bottom centre.
  drawCockpitDashboard(f, w, h) {
    const c = this.ctx;
    c.fillStyle = 'rgba(8, 18, 30, 0.85)';
    c.fillRect(0, h - 128, w, 128);
    c.strokeStyle = 'rgba(140, 200, 255, 0.45)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(0, h - 128);
    c.lineTo(w, h - 128);
    c.stroke();
    // Red nose tip, bottom centre.
    c.fillStyle = '#c22a24';
    c.beginPath();
    c.moveTo(w / 2 - 30, h);
    c.lineTo(w / 2 - 12, h - 18);
    c.lineTo(w / 2 + 12, h - 18);
    c.lineTo(w / 2 + 30, h);
    c.closePath();
    c.fill();
    // Lit digital readouts: speed left, altitude right.
    this.text('SPEED', 40, h - 104, 11, '#9fc6e8');
    this.text(String(Math.round(f.speed * 3.6)), 40, h - 70, 30, '#ffffff', 'left', '700');
    this.text('km/h', 40, h - 42, 12, '#cfe8ff');
    this.text('ALT', w - 40, h - 104, 11, '#9fc6e8', 'right');
    this.text(String(Math.max(0, Math.round(f.pos[1]))), w - 40, h - 70, 30, '#ffffff', 'right', '700');
    this.text('m', w - 40, h - 42, 12, '#cfe8ff', 'right');
    // Horizon gauge in the middle of the shelf.
    this.drawHorizon(w / 2, h - 64, 52, f.pitch, f.roll);
  }

  draw(f, mission, w, h, now, camera = 'chase') {
    const c = this.ctx;
    c.clearRect(0, 0, w, h);
    const speedKmh = Math.round(f.speed * 3.6);
    const altM = Math.max(0, Math.round(f.pos[1]));
    const headingDeg = ((f.yaw * 180) / Math.PI % 360 + 360) % 360;

    this.drawCompass(headingDeg, w);

    // Mission panel, top-left: name, objective, next-ring distance, wind
    // and fuel load (the missions differ in both), score and clock.
    this.panel(14, 12, 300, 108);
    this.text(mission.def.name, 28, 32, 16, '#ffd34d', 'left', '700');
    this.text(missionObjective(mission), 28, 56, 13, '#ffffff');
    const ring = nextRing(mission);
    const extra = ring
      ? `Next ring ${Math.round(Math.hypot(f.pos[0] - ring.x, f.pos[1] - ring.y, f.pos[2] - ring.z))} m`
      : mission.done ? 'Mission complete!' : '—';
    this.text(extra, 28, 78, 12, '#9fc6e8');
    const wind = mission.def.wind || [0, 0, 0];
    const windMs = Math.round(Math.hypot(wind[0], wind[2]));
    this.text(`Wind ${windMs} m/s   •   Fuel load ${mission.def.fuel}%`, 28, 98, 12, '#9fc6e8');
    this.text(`SCORE ${mission.score}`, 300, 32, 15, '#ffffff', 'right', '700');
    const mm = Math.floor(mission.elapsed / 60);
    const ss = Math.floor(mission.elapsed % 60).toString().padStart(2, '0');
    this.text(`${mm}:${ss}`, 300, 56, 13, '#cfe8ff', 'right');

    if (camera === 'cockpit') {
      // Cockpit: the instruments live on a dashboard shelf across the
      // bottom — lit digital readouts and the horizon gauge on dark glass.
      this.drawCockpitDashboard(f, w, h);
    } else {
      // Tapes: airspeed left, altitude right.
      this.drawTape(14, h - 260, 220, speedKmh, 20, 'km/h', (v) => String(Math.round(v)));
      this.drawTape(w - 88, h - 260, 220, altM, 20, 'm ALT', (v) => String(Math.round(v)));

      // Artificial horizon, bottom centre.
      this.drawHorizon(w / 2, h - 78, 58, f.pitch, f.roll);
    }

    // Gauges: in cockpit mode they sit on the dashboard shelf, clear of
    // the altitude readout; in chase mode above the altitude tape.
    const gx = camera === 'cockpit' ? w - 560 : w - 260, gy = h - 118;
    this.drawBar(gx, gy, 150, 14, f.throttle, '#ff9d2e', 'THR', Math.round(f.throttle * 100) + '%');
    this.drawBar(gx, gy + 34, 150, 14, f.fuel / 100, f.fuel < 25 ? '#ff5a4d' : '#4dd07a', 'FUEL', Math.round(f.fuel) + '%');
    this.drawBar(gx, gy + 68, 150, 14, 1 - f.damage / 100, f.damage > 60 ? '#ff5a4d' : '#7fd0ff', 'HULL', Math.round(100 - f.damage) + '%');

    // Stall warning.
    if (f.airborne && f.speed < 30) {
      this.text('⚠ STALL — NOSE DOWN, FULL THROTTLE', w / 2, 84, 18, '#ff6a5a', 'center', '800');
    }
    if (f.fuel > 0 && f.fuel < 20 && f.airborne) {
      this.text('LOW FUEL — find a runway', w / 2, 110, 16, '#ffd34d', 'center', '700');
    }

    // Transient mission message: a small toast pill under the compass,
    // never big centre text over the scenery.
    if (mission.message && now < mission.messageUntil) {
      const msg = mission.message;
      this.ctx.font = '700 15px system-ui, sans-serif';
      const tw = this.ctx.measureText(msg).width;
      const px = w / 2 - tw / 2 - 14, py = 56;
      this.panel(px, py, tw + 28, 30);
      this.text(msg, w / 2, py + 15, 15, '#ffffff', 'center', '700');
    }

    // Controls hint, bottom-left.
    this.text('↑↓ pitch   ←→ bank   W/S throttle   C camera   P pause   M mute', 14, h - 14, 12, 'rgba(230, 242, 255, 0.85)');
  }
}
