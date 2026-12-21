// Instruments and screens: speed/altitude tapes, compass ribbon with a
// guidance bug, warnings, minimap, the six-gauge cockpit, and the title,
// help, pause and debrief screens. All drawn on the same canvas.
import { MISSIONS, GRADES, STATIONS } from './missions.js';
import { terrainHeight } from './terrain.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const INK = '#eef6fc', DIM = '#a9c4d8', ACCENT = '#ffb03a', ORANGE = '#e4572e', PANEL = 'rgba(7,22,38,0.72)';

function panel(ctx, x, y, w, h, radius = 14) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = PANEL; ctx.fill();
  ctx.strokeStyle = 'rgba(150,200,235,0.35)'; ctx.lineWidth = 1; ctx.stroke();
}
function text(ctx, str, x, y, size, colour = INK, align = 'left', weight = 600) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}
// Truncate a string with an ellipsis to fit a pixel width at a font size.
function fitText(ctx, str, maxWidth, size, weight = 500) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  if (ctx.measureText(str).width <= maxWidth) return str;
  while (str.length > 4 && ctx.measureText(str + '…').width > maxWidth) str = str.slice(0, -1);
  return str.trimEnd() + '…';
}
const knots = (ms) => Math.round(ms * 1.944);
const feet = (m) => Math.round(m * 3.281);
export const headingDeg = (yaw) => ((Math.round(yaw * 180 / Math.PI) % 360) + 360) % 360;

// Vertical tape (airspeed left, altitude right) with a centre readout.
function drawTape(ctx, x, y, w, h, value, step, format, label, dangerBelow = null) {
  panel(ctx, x, y, w, h, 10);
  const centreY = y + h / 2, pxPerUnit = h / (step * 6);
  ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.clip();
  for (let v = Math.floor((value - step * 3.4) / step) * step; v < value + step * 3.4; v += step) {
    if (v < 0) continue;
    const ty = centreY - (v - value) * pxPerUnit;
    ctx.strokeStyle = dangerBelow !== null && v < dangerBelow ? '#ff6b5e' : 'rgba(200,225,245,0.6)';
    ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x + w - 16, ty); ctx.lineTo(x + w - 5, ty); ctx.stroke();
    text(ctx, format(v), x + w - 21, ty, 12, DIM, 'right', 500);
  }
  ctx.restore();
  ctx.beginPath(); ctx.roundRect(x + 4, centreY - 17, w - 8, 34, 7);
  ctx.fillStyle = 'rgba(10,38,60,0.95)'; ctx.fill();
  ctx.strokeStyle = ACCENT; ctx.lineWidth = 1.6; ctx.stroke();
  text(ctx, format(Math.round(value)), x + w / 2, centreY + 1, 19, INK, 'center', 800);
  ctx.beginPath(); ctx.roundRect(x + w / 2 - 30, y + 5, 60, 19, 6);
  ctx.fillStyle = 'rgba(10,38,60,0.92)'; ctx.fill();
  text(ctx, label, x + w / 2, y + 15, 10.5, DIM, 'center', 700);
}

// Compass ribbon across the top with cardinal points and a gold bug
// pointing at the current objective.
function drawCompass(ctx, w, plane, targetBearing) {
  const bw = Math.min(560, w * 0.46), x = w / 2 - bw / 2, y = 14, h = 40;
  panel(ctx, x, y, bw, h, 10);
  const heading = headingDeg(plane.yaw), pxPerDeg = bw / 110;
  ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, bw, h, 10); ctx.clip();
  for (let deg = 0; deg < 360; deg += 5) {
    const d = ((deg - heading + 540) % 360) - 180;
    if (Math.abs(d) > 62) continue;
    const tx = w / 2 + d * pxPerDeg;
    if (deg % 30 === 0) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] ?? String(deg / 10).padStart(2, '0');
      text(ctx, label, tx, y + 15, deg % 90 === 0 ? 15 : 12, deg === 0 ? ACCENT : INK, 'center', 800);
    }
    ctx.strokeStyle = 'rgba(200,225,245,0.55)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(tx, y + h - 4); ctx.lineTo(tx, y + h - (deg % 30 === 0 ? 13 : 8)); ctx.stroke();
  }
  if (targetBearing !== null) {
    let rel = ((targetBearing - heading + 540) % 360) - 180;
    const bx = clamp(w / 2 + rel * pxPerDeg, x + 12, x + bw - 12);
    ctx.beginPath(); ctx.moveTo(bx, y + h - 2); ctx.lineTo(bx - 7, y + h - 14); ctx.lineTo(bx + 7, y + h - 14);
    ctx.closePath(); ctx.fillStyle = ACCENT; ctx.fill();
  }
  ctx.restore();
  ctx.beginPath(); ctx.moveTo(w / 2, y + h + 1); ctx.lineTo(w / 2 - 8, y + h + 12); ctx.lineTo(w / 2 + 8, y + h + 12);
  ctx.closePath(); ctx.fillStyle = INK; ctx.fill();
  text(ctx, `${String(heading).padStart(3, '0')}°`, w / 2, y + h + 24, 13, INK, 'center', 800);
}

// Canyon minimap: glacier spine, stations, home strip, plane and target.
function drawMinimap(ctx, x, y, size, state) {
  panel(ctx, x, y, size, size, 12);
  const worldToMap = (wx, wz) => [x + size / 2 + wx * size / 4200, y + size / 2 - wz * size / 16000];
  ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, size, size, 12); ctx.clip();
  ctx.strokeStyle = 'rgba(127,196,232,0.5)'; ctx.lineWidth = size * 0.09; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let wz = -7800; wz <= 7800; wz += 400) {
    const [mx, my] = worldToMap(500 * Math.sin(wz * 0.00045), wz);
    wz === -7800 ? ctx.moveTo(mx, my) : ctx.lineTo(mx, my);
  }
  ctx.stroke();
  for (const s of Object.values(STATIONS)) {
    const [mx, my] = worldToMap(s.x, s.z);
    const isTarget = state.targetStation && s.name === state.targetStation.name;
    ctx.beginPath(); ctx.arc(mx, my, isTarget ? 6 : 3.4, 0, Math.PI * 2);
    ctx.fillStyle = isTarget ? ACCENT : '#cfe6f5'; ctx.fill();
    if (isTarget) { ctx.strokeStyle = ORANGE; ctx.lineWidth = 2; ctx.stroke(); }
  }
  const [px, py] = worldToMap(state.plane.x, state.plane.z);
  ctx.save(); ctx.translate(px, py); ctx.rotate(state.plane.yaw);
  ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6); ctx.closePath();
  ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.strokeStyle = ORANGE; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.restore(); ctx.restore();
  text(ctx, 'GLACIER CANYON', x + size / 2, y + 13, 9.5, DIM, 'center', 700);
  text(ctx, 'N ↑', x + size - 20, y + 13, 10, DIM, 'center', 700);
}

function bar(ctx, x, y, w, frac, colour, label, valueText) {
  text(ctx, label, x, y, 10.5, DIM, 'left', 700);
  ctx.beginPath(); ctx.roundRect(x + 52, y - 6, w, 12, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x + 52, y - 6, Math.max(0, w * clamp(frac, 0, 1)), 12, 6);
  ctx.fillStyle = colour; ctx.fill();
  text(ctx, valueText, x + 60 + w, y, 11.5, INK, 'left', 700);
}

// The full in-flight HUD. In cockpit mode the tapes give way to the gauges.
export function drawHud(ctx, w, h, state) {
  const { plane } = state;
  const target = state.targetStation;
  const targetBearing = target ? headingDeg(Math.atan2(target.x - plane.x, target.z - plane.z)) : null;
  drawCompass(ctx, w, plane, targetBearing);

  // Objective pill under the compass.
  const objective = state.objectiveText;
  ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
  const ow = ctx.measureText(objective).width + 44;
  panel(ctx, w / 2 - ow / 2, 86, ow, 34, 17);
  ctx.beginPath(); ctx.arc(w / 2 - ow / 2 + 20, 103, 6, 0, Math.PI * 2);
  ctx.fillStyle = ACCENT; ctx.fill();
  text(ctx, objective, w / 2 + 10, 104, 15, INK, 'center', 700);

  if (!state.cockpit) {
    drawTape(ctx, 18, h * 0.30, 92, h * 0.36, knots(plane.speed), 20, (v) => String(v), 'KNOTS', 47);
    drawTape(ctx, w - 110, h * 0.30, 92, h * 0.36, feet(plane.y), 200, (v) => v >= 1000 ? (v / 1000).toFixed(1) + 'k' : String(v), 'FEET');
    const agl = Math.max(0, plane.y - terrainHeight(plane.x, plane.z));
    panel(ctx, w - 110, h * 0.30 + h * 0.36 + 8, 92, 40, 10);
    text(ctx, 'AGL', w - 64, h * 0.30 + h * 0.36 + 20, 10, DIM, 'center', 700);
    text(ctx, `${feet(agl)} ft`, w - 64, h * 0.30 + h * 0.36 + 37, 15, agl < 120 && plane.airborne ? '#ff8a7a' : INK, 'center', 800);
  }

  // Centre reticle and flight-path marker.
  ctx.strokeStyle = 'rgba(238,246,252,0.85)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(w / 2, h / 2, 15, 0, Math.PI * 2); ctx.stroke();
  for (const [dx, dy] of [[-26, 0], [26, 0], [0, -26]]) {
    ctx.beginPath(); ctx.moveTo(w / 2 + dx * 0.62, h / 2 + dy * 0.62); ctx.lineTo(w / 2 + dx, h / 2 + dy); ctx.stroke();
  }

  // Target diamond with distance, clamped to the screen edge.
  if (state.targetScreen) {
    const tx = clamp(state.targetScreen.x, 70, w - 70), ty = clamp(state.targetScreen.y, 140, h - 150);
    ctx.save(); ctx.translate(tx, ty); ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = ACCENT; ctx.lineWidth = 2.6; ctx.strokeRect(-11, -11, 22, 22);
    ctx.restore();
    const dist = Math.hypot(target.x - plane.x, target.z - plane.z);
    text(ctx, `${target.short} · ${(dist / 1000).toFixed(1)} km`, tx, ty + 30, 13, ACCENT, 'center', 800);
  }

  // Warnings, flashing.
  const warnings = [];
  if (plane.stalled) warnings.push('STALL — NOSE DOWN, ADD POWER');
  const aglNow = plane.y - terrainHeight(plane.x, plane.z);
  if (plane.airborne && aglNow < 90 && plane.verticalSpeed < -6) warnings.push('TERRAIN — PULL UP');
  if (plane.fuel < 28 && plane.fuel > 0) warnings.push('LOW FUEL');
  if (plane.fuel <= 0) warnings.push('ENGINE OUT — GLIDE FOR THE ICE');
  warnings.forEach((msg, i) => {
    if (Math.sin(state.time * 7) < -0.25) return;
    ctx.font = '800 17px "Segoe UI", system-ui, sans-serif';
    const ww = ctx.measureText(msg).width + 36;
    ctx.beginPath(); ctx.roundRect(w / 2 - ww / 2, 132 + i * 40, ww, 32, 9);
    ctx.fillStyle = 'rgba(150,32,18,0.82)'; ctx.fill();
    text(ctx, msg, w / 2, 149 + i * 40, 17, '#ffe9e2', 'center', 800);
  });

  // Score, clock, pod bay — top left. Minimap — bottom right.
  panel(ctx, 18, 14, 196, 92, 12);
  text(ctx, 'SCORE', 34, 34, 10.5, DIM, 'left', 700);
  text(ctx, state.score.toLocaleString('en-US'), 34, 58, 26, INK, 'left', 800);
  const mins = Math.floor(state.elapsed / 60), secs = Math.floor(state.elapsed % 60);
  text(ctx, `${mins}:${String(secs).padStart(2, '0')}`, 34, 88, 14, DIM, 'left', 700);
  text(ctx, state.dropsTotal ? `PODS ${state.dropsDone}/${state.dropsTotal}` : 'PATROL', 196, 88, 13, ACCENT, 'right', 800);
  if (!state.cockpit) drawMinimap(ctx, w - 176, h - 176, 158, state);

  // Throttle / fuel / hull bars, bottom centre.
  const bx = w / 2 - 190, by = h - (state.cockpit ? 196 : 64);
  if (!state.cockpit) {
    panel(ctx, bx - 16, by - 18, 412, 58, 12);
    bar(ctx, bx, by, 210, plane.throttle, ACCENT, 'THROTTLE', `${Math.round(plane.throttle * 100)}%`);
    bar(ctx, bx, by + 24, 210, plane.fuel / state.fuelCapacity, plane.fuel < 28 ? '#ff6b5e' : '#3dffa0', 'FUEL', `${Math.round(plane.fuel)} L`);
  }

  // Coach hint and score flash.
  if (state.coach) text(ctx, state.coach, w / 2, state.cockpit ? h * 0.645 : h - 92, 15, '#d9ecf8', 'center', 600);
  if (state.flash && state.flashT > 0) {
    ctx.globalAlpha = clamp(state.flashT, 0, 1);
    text(ctx, state.flash, w / 2, h * 0.30, 30, ACCENT, 'center', 800);
    ctx.globalAlpha = 1;
  }
  text(ctx, state.muted ? 'MUTED (M)' : 'C camera · F drop pod · H help · Esc pause', 18, h - 20, 12, 'rgba(200,225,245,0.75)', 'left', 600);
}

// One round gauge with ticks, a needle and a digital readout under it.
function gauge(ctx, cx, cy, r, label, frac, readout, needleColour = '#ffb03a') {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#0b1c2c'; ctx.fill();
  ctx.strokeStyle = 'rgba(170,215,245,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
    ctx.strokeStyle = i >= 9 ? '#ff6b5e' : 'rgba(210,235,250,0.7)'; ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
    ctx.lineTo(cx + Math.cos(a) * r * 0.93, cy + Math.sin(a) * r * 0.93);
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = needleColour; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.11, 0, Math.PI * 2); ctx.fillStyle = '#dfeef8'; ctx.fill();
  text(ctx, label, cx, cy + r * 0.48, Math.max(10, r * 0.24), DIM, 'center', 700);
  text(ctx, readout, cx, cy + r + 15, Math.max(12, r * 0.3), INK, 'center', 800);
}

// Artificial horizon ball: sky/ice halves rolling with the plane.
function horizonGauge(ctx, cx, cy, r, plane) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy); ctx.rotate(-plane.roll);
  const pitchPx = clamp(plane.pitch, -0.6, 0.6) * r * 1.1;
  ctx.fillStyle = '#2f6fb4'; ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#d9e9f4'; ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(170,215,245,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = ACCENT; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx - r * 0.55, cy); ctx.lineTo(cx - r * 0.18, cy);
  ctx.moveTo(cx + r * 0.18, cy); ctx.lineTo(cx + r * 0.55, cy); ctx.stroke();
  text(ctx, 'HORIZON', cx, cy + r + 15, Math.max(12, r * 0.3), INK, 'center', 800);
}

// Cockpit: cowling, pillars, six lit gauges and the yoke over the world.
export function drawCockpit(ctx, w, h, state) {
  const { plane } = state;
  const dashY = h * 0.70;
  // Window pillars and glareshield.
  ctx.fillStyle = '#12222f';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w * 0.055, 0); ctx.lineTo(w * 0.16, dashY); ctx.lineTo(0, dashY + 30); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(w, 0); ctx.lineTo(w * 0.945, 0); ctx.lineTo(w * 0.84, dashY); ctx.lineTo(w, dashY + 30); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.roundRect(w * 0.10, dashY - 16, w * 0.80, 30, 14); ctx.fillStyle = '#162a3a'; ctx.fill();
  // Instrument panel.
  const grad = ctx.createLinearGradient(0, dashY, 0, h);
  grad.addColorStop(0, '#1b3347'); grad.addColorStop(1, '#0a1a29');
  ctx.fillStyle = grad; ctx.fillRect(0, dashY + 8, w, h - dashY);
  ctx.strokeStyle = 'rgba(150,200,235,0.4)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(0, dashY + 8); ctx.lineTo(w, dashY + 8); ctx.stroke();
  // Orange cowling humps either side of the nose.
  for (const side of [0, 1]) {
    ctx.beginPath();
    ctx.ellipse(side ? w * 0.93 : w * 0.07, dashY + 26, w * 0.10, 34, 0, Math.PI, 0);
    ctx.fillStyle = '#c24a24'; ctx.fill();
  }
  const cy = dashY + (h - dashY) * 0.42, r = Math.min(58, h * 0.082);
  const xs = [0.20, 0.335, 0.47, 0.605, 0.74, 0.865].map((f) => w * f);
  gauge(ctx, xs[0], cy, r, 'KNOTS', knots(plane.speed) / 170, `${knots(plane.speed)} kt`);
  horizonGauge(ctx, xs[1], cy, r, plane);
  gauge(ctx, xs[2], cy, r, 'FEET', feet(plane.y) / 6000, `${feet(plane.y).toLocaleString('en-US')} ft`);
  gauge(ctx, xs[3], cy, r, 'HEADING', headingDeg(plane.yaw) / 360, `${String(headingDeg(plane.yaw)).padStart(3, '0')}°`);
  gauge(ctx, xs[4], cy, r, 'CLIMB', 0.5 + plane.verticalSpeed / 24, `${plane.verticalSpeed >= 0 ? '+' : ''}${Math.round(plane.verticalSpeed * 197)} fpm`);
  gauge(ctx, xs[5], cy, r, 'FUEL', plane.fuel / state.fuelCapacity, `${Math.round(plane.fuel)} L`,
    plane.fuel < 28 ? '#ff6b5e' : '#3dffa0');
  // Yoke, turning with the bank, and a throttle quadrant at its right.
  const yokeX = w / 2, yokeY = h - 26;
  ctx.save(); ctx.translate(yokeX, yokeY); ctx.rotate(plane.roll * 0.85);
  ctx.strokeStyle = '#0c1620'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-72, -34); ctx.quadraticCurveTo(0, -64, 72, -34); ctx.stroke();
  ctx.lineWidth = 11; ctx.beginPath(); ctx.moveTo(0, -48); ctx.lineTo(0, 8); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, -48, 15, 0, Math.PI * 2); ctx.fillStyle = ORANGE; ctx.fill();
  text(ctx, '✚', 0, -47, 15, '#ffffff', 'center', 800);
  ctx.restore();
  const tqX = w * 0.665, tqY = h - 78;
  panel(ctx, tqX - 14, tqY - 34, 66, 92, 10);
  ctx.strokeStyle = 'rgba(210,235,250,0.5)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(tqX + 19, tqY + 34); ctx.lineTo(tqX + 19, tqY - 22); ctx.stroke();
  ctx.beginPath(); ctx.arc(tqX + 19, tqY + 34 - plane.throttle * 56, 11, 0, Math.PI * 2);
  ctx.fillStyle = ACCENT; ctx.fill();
  text(ctx, 'THR', tqX + 19, tqY + 50, 10, DIM, 'center', 700);
}

// Title / mission board. Returns clickable zones for the controller.
export function drawTitleScreen(ctx, w, h, state) {
  ctx.fillStyle = 'rgba(4,14,26,0.34)'; ctx.fillRect(0, 0, w, h);
  const zones = [];
  text(ctx, 'FROSTLINE MEDIC', 56, 70, 43, INK, 'left', 900);
  text(ctx, 'ICE STATION RESCUE', 58, 108, 20, ACCENT, 'left', 800);
  text(ctx, 'Fly the Ptarmigan up the glacier canyon. Drop the medicine', 58, 150, 16.5, '#d9ecf8', 'left', 500);
  text(ctx, 'pods inside the flare rings, then bring her home to the ice.', 58, 174, 16.5, '#d9ecf8', 'left', 500);
  // Grade selector.
  text(ctx, 'PILOT GRADE', 58, 222, 12, DIM, 'left', 800);
  GRADES.forEach((grade, i) => {
    const x = 58 + i * 172, y = 238, bw = 160, bh = 54;
    const active = state.gradeId === grade.id;
    ctx.beginPath(); ctx.roundRect(x, y, bw, bh, 11);
    ctx.fillStyle = active ? 'rgba(228,87,46,0.88)' : PANEL; ctx.fill();
    ctx.strokeStyle = active ? '#ffd9a0' : 'rgba(150,200,235,0.35)'; ctx.lineWidth = active ? 2 : 1; ctx.stroke();
    text(ctx, grade.label, x + bw / 2, y + 19, 15.5, INK, 'center', 800);
    text(ctx, fitText(ctx, grade.note, bw - 14, 10.5, 600), x + bw / 2, y + 39, 10.5, active ? '#ffe9d9' : DIM, 'center', 600);
    zones.push({ kind: 'grade', id: grade.id, x, y, w: bw, h: bh });
  });
  // Mission cards, two columns.
  const cardW = Math.min(372, (w - 640) / 2), cardH = 86;
  MISSIONS.forEach((mission, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = w - 56 - cardW * 2 - 14 + col * (cardW + 14), y = 52 + row * (cardH + 12);
    if (i === 6) { /* free flight spans the last row alone */ }
    const active = state.missionId === mission.id;
    ctx.beginPath(); ctx.roundRect(x, y, cardW, cardH, 13);
    ctx.fillStyle = active ? 'rgba(16,52,80,0.92)' : 'rgba(7,22,38,0.66)'; ctx.fill();
    ctx.strokeStyle = active ? ACCENT : 'rgba(150,200,235,0.3)'; ctx.lineWidth = active ? 2.4 : 1; ctx.stroke();
    text(ctx, mission.title, x + 18, y + 22, 17, INK, 'left', 800);
    const best = state.bests[mission.id];
    if (best) text(ctx, `BEST ${best.toLocaleString('en-US')}`, x + cardW - 16, y + 22, 12, ACCENT, 'right', 800);
    text(ctx, fitText(ctx, mission.brief, cardW - 32, 12.5), x + 18, y + 46, 12.5, DIM, 'left', 500);
    const drops = mission.drops.length ? `${mission.drops.length} pod${mission.drops.length > 1 ? 's' : ''}` : 'no cargo';
    text(ctx, fitText(ctx, `${drops} · wind ${mission.wind} kt · ${mission.cargo}`, cardW - 32, 12, 600), x + 18, y + 68, 12, '#9fd8c9', 'left', 600);
    zones.push({ kind: 'mission', id: mission.id, x, y, w: cardW, h: cardH });
  });
  // Selected mission detail + start button, lower left.
  const mission = MISSIONS.find((m) => m.id === state.missionId);
  panel(ctx, 56, 330, 500, 128, 14);
  text(ctx, mission.title.toUpperCase(), 78, 358, 15, ACCENT, 'left', 800);
  text(ctx, `Cargo: ${mission.cargo}`, 78, 386, 14.5, INK, 'left', 600);
  const route = mission.drops.length
    ? 'Route: ' + mission.drops.map((id) => STATIONS[id].name).join('  →  ') + '  →  land at Kestrel'
    : 'Route: wherever the aurora takes you — land at Kestrel to finish';
  text(ctx, route, 78, 412, 13, DIM, 'left', 500);
  text(ctx, mission.par ? `Par ${Math.floor(mission.par / 60)}:${String(mission.par % 60).padStart(2, '0')} · fuel ${mission.fuel} L · score ×${state.grade.scoreScale}` : `Fuel ${mission.fuel} L · no clock`, 78, 436, 13, DIM, 'left', 500);
  const sx = 56, sy = 478, sw = 500, sh = 62;
  const grad = ctx.createLinearGradient(sx, sy, sx, sy + sh);
  grad.addColorStop(0, '#f06a35'); grad.addColorStop(1, '#c7431f');
  ctx.beginPath(); ctx.roundRect(sx, sy, sw, sh, 14); ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = '#ffd9a0'; ctx.lineWidth = 1.6; ctx.stroke();
  text(ctx, '▶  START ENGINE — TAKE OFF', sx + sw / 2, sy + sh / 2 + 1, 21, '#ffffff', 'center', 900);
  zones.push({ kind: 'start', x: sx, y: sy, w: sw, h: sh });
  text(ctx, '↑↓ pitch · ←→ bank · Shift/Ctrl throttle · F drop pod · Space brake · C camera · H help · M mute', 56, h - 34, 13.5, 'rgba(217,236,248,0.9)', 'left', 600);
  text(ctx, 'Mouse: hold to steer, wheel for throttle, click cards to choose.', 56, h - 12, 12.5, DIM, 'left', 500);
  return zones;
}

export function drawHelpOverlay(ctx, w, h) {
  ctx.fillStyle = 'rgba(4,14,26,0.62)'; ctx.fillRect(0, 0, w, h);
  const bw = Math.min(680, w - 80), bh = 470, x = w / 2 - bw / 2, y = h / 2 - bh / 2;
  panel(ctx, x, y, bw, bh, 18);
  text(ctx, 'HOW TO FLY THE PTARMIGAN', w / 2, y + 42, 24, INK, 'center', 900);
  const lines = [
    ['Take off', 'Shift for full throttle, at 60 kt ease ↑ to lift off the ice'],
    ['Pitch / bank', '↑ ↓ or W S climb & descend · ← → or A D bank to turn'],
    ['Rudder', 'Q / E — also steers the skis while taxiing'],
    ['Throttle', 'Shift / Ctrl, + / −, or the mouse wheel'],
    ['Drop a pod', 'F — lead the ring: the pod arcs, then chutes down'],
    ['Air brake', 'Space — steepens the approach, slows the roll-out'],
    ['Camera', 'C — chase view ⇄ cockpit with six gauges'],
    ['Pause / restart', 'Esc pause · R restart the mission · M mute'],
    ['Mouse', 'Hold and move to steer gently; click menus'],
    ['Landing', 'Slow, flat and aligned with the strip. Sink under'],
    ['', '400 fpm for the applause; hard arrivals bounce or worse'],
    ['Stall', 'Below ~47 kt she buffets and drops her nose — lower it,'],
    ['', 'add power, and she flies again'],
  ];
  lines.forEach(([key, desc], i) => {
    text(ctx, key, x + 44, y + 92 + i * 27, 15, ACCENT, 'left', 800);
    text(ctx, desc, x + 196, y + 92 + i * 27, 15, INK, 'left', 500);
  });
  text(ctx, 'Press H or Esc to return', w / 2, y + bh - 28, 14, DIM, 'center', 600);
}

export function drawPauseOverlay(ctx, w, h, state) {
  ctx.fillStyle = 'rgba(4,14,26,0.55)'; ctx.fillRect(0, 0, w, h);
  const bw = 420, bh = 330, x = w / 2 - bw / 2, y = h / 2 - bh / 2;
  panel(ctx, x, y, bw, bh, 18);
  text(ctx, 'PAUSED', w / 2, y + 52, 32, INK, 'center', 900);
  text(ctx, `${state.mission.title} · score ${state.score.toLocaleString('en-US')}`, w / 2, y + 92, 15, DIM, 'center', 600);
  const zones = [];
  [['resume', '▶  Resume flight (Esc)'], ['restart', '↻  Restart mission (R)'],
   ['help', '?  Controls (H)'], ['menu', '☰  Back to mission board']].forEach(([kind, label], i) => {
    const bx = x + 56, by = y + 122 + i * 50, bwid = bw - 112, bhgt = 40;
    ctx.beginPath(); ctx.roundRect(bx, by, bwid, bhgt, 10);
    ctx.fillStyle = i === 0 ? 'rgba(228,87,46,0.9)' : 'rgba(20,48,72,0.9)'; ctx.fill();
    ctx.strokeStyle = 'rgba(150,200,235,0.4)'; ctx.lineWidth = 1; ctx.stroke();
    text(ctx, label, w / 2, by + bhgt / 2 + 1, 16, INK, 'center', 700);
    zones.push({ kind, x: bx, y: by, w: bwid, h: bhgt });
  });
  return zones;
}

// Debrief after a landing, a ditching on the glacier, or a crash.
export function drawResultsScreen(ctx, w, h, state) {
  ctx.fillStyle = 'rgba(4,14,26,0.5)'; ctx.fillRect(0, 0, w, h);
  const r = state.result, bw = 560, bh = 452, x = w / 2 - bw / 2, y = h / 2 - bh / 2;
  panel(ctx, x, y, bw, bh, 20);
  text(ctx, r.headline, w / 2, y + 50, 30, r.crashed ? '#ff8a7a' : INK, 'center', 900);
  text(ctx, r.subline, w / 2, y + 86, 15.5, DIM, 'center', 600);
  if (r.medal) text(ctx, r.medal, w / 2, y + 120, 19, ACCENT, 'center', 900);
  const rows = r.rows;
  rows.forEach(([label, value], i) => {
    const ry = y + 158 + i * 30;
    text(ctx, label, x + 52, ry, 15, DIM, 'left', 600);
    text(ctx, value, x + bw - 52, ry, 15.5, INK, 'right', 800);
    ctx.strokeStyle = 'rgba(150,200,235,0.16)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x + 52, ry + 15); ctx.lineTo(x + bw - 52, ry + 15); ctx.stroke();
  });
  const zones = [];
  [['again', '↻  Fly it again (R)'], ['menu', '☰  Mission board (Esc)']].forEach(([kind, label], i) => {
    const bx = x + 52 + i * ((bw - 104) / 2 + 8), by = y + bh - 72, bwid = (bw - 120) / 2, bhgt = 48;
    ctx.beginPath(); ctx.roundRect(bx, by, bwid, bhgt, 12);
    ctx.fillStyle = i === 0 ? 'rgba(228,87,46,0.92)' : 'rgba(20,48,72,0.92)'; ctx.fill();
    ctx.strokeStyle = 'rgba(150,200,235,0.4)'; ctx.stroke();
    text(ctx, label, bx + bwid / 2, by + bhgt / 2 + 1, 16, INK, 'center', 800);
    zones.push({ kind, x: bx, y: by, w: bwid, h: bhgt });
  });
  return zones;
}
