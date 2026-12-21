// Hand-rolled 3D on canvas 2D: aurora sky, a flat-shaded glacier canyon,
// pine shoulders, lit station huts, flare-marked drop rings, the ice strip
// with edge lights, falling pods, and the Ptarmigan built from polygons.
// No libraries, no image assets — every pixel is computed here.
import { STATIONS } from './missions.js';
import { terrainHeight, surfaceKind, pinesInCell, hashNoise, HOME_STRIP } from './terrain.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const colourCache = new Map();
function rgb(hex) {
  if (!colourCache.has(hex)) {
    const n = parseInt(hex.slice(1), 16);
    colourCache.set(hex, [n >> 16 & 255, n >> 8 & 255, n & 255]);
  }
  return colourCache.get(hex);
}
// Shade a hex colour by light, then blend toward fog by distance.
function shaded(hex, light, fogHex, fogAmt) {
  const [r, g, b] = rgb(hex), [fr, fg, fb] = rgb(fogHex), f = clamp(fogAmt, 0, 1);
  const mix = (c, fc) => Math.round(clamp(c * light, 0, 255) * (1 - f) + fc * f);
  return `rgb(${mix(r, fr)},${mix(g, fg)},${mix(b, fb)})`;
}

// Camera basis from yaw/pitch/roll; project() returns null behind camera.
export function makeCamera(cam, width, height) {
  const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
  const sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
  const sr = Math.sin(cam.roll), cr = Math.cos(cam.roll);
  const focal = height * 1.02;
  return {
    focal, width, height,
    project(x, y, z) {
      const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
      const right = dx * cy - dz * sy;
      const up = -dx * sy * sp + dy * cp - dz * cy * sp;
      const fwd = dx * sy * cp + dy * sp + dz * cy * cp;
      if (fwd < 6) return null;
      const sx = right * cr - up * sr, sy2 = right * sr + up * cr;
      return { x: width / 2 + focal * sx / fwd, y: height / 2 - focal * sy2 / fwd, depth: fwd, scale: focal / fwd };
    },
  };
}

function polygon(ctx, points, fill) {
  if (points.some((p) => !p)) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}

// Sky: gradient, stars, aurora ribbons with hanging streaks, moon/sun.
export function drawSky(ctx, w, h, sky, camYaw, time, seed) {
  const grad = ctx.createLinearGradient(0, 0, 0, h * 0.72);
  grad.addColorStop(0, sky.top); grad.addColorStop(0.55, sky.mid); grad.addColorStop(1, sky.horizon);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
  const horizonY = h * 0.52;
  if (sky.stars > 0) {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 190; i++) {
      const sx = ((hashNoise(i, seed) * 1.4 - camYaw * 0.06) % 1 + 1) % 1 * w;
      const sy = hashNoise(seed, i * 3) * h * 0.48;
      ctx.globalAlpha = sky.stars * (0.35 + hashNoise(i * 7, seed) * 0.65) * (1 - sy / (h * 0.55));
      const r = hashNoise(i, i) > 0.92 ? 1.8 : 1;
      ctx.fillRect(sx, sy, r, r);
    }
    ctx.globalAlpha = 1;
  }
  // Aurora: three translucent ribbons undulating across the upper sky.
  if (sky.aurora > 0.02) {
    const ribbons = [['#3dffa0', 0.10, 0.16], ['#2fd4c4', 0.17, 0.11], ['#8a6bff', 0.05, 0.07]];
    ribbons.forEach(([colour, baseY, amp], band) => {
      ctx.beginPath();
      for (let x = -40; x <= w + 40; x += 28) {
        const y = h * baseY + Math.sin(x * 0.004 + time * 0.22 + band * 1.9) * h * amp * 0.5
                + Math.sin(x * 0.011 - time * 0.13 + band) * h * 0.025;
        x === -40 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      for (let x = w + 40; x >= -40; x -= 28) {
        const y = h * (baseY + 0.095) + Math.sin(x * 0.004 + time * 0.22 + band * 1.9) * h * amp * 0.5;
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      const g = ctx.createLinearGradient(0, h * baseY, 0, h * (baseY + 0.2));
      g.addColorStop(0, colour + '00'); g.addColorStop(0.35, colour); g.addColorStop(1, colour + '00');
      ctx.globalAlpha = sky.aurora * (band === 0 ? 0.20 : 0.12);
      ctx.fillStyle = g; ctx.fill(); ctx.globalAlpha = 1;
    });
  }
  // Moon or low sun with a soft halo, fixed to the north-east sky.
  const sunX = w * (0.72 - ((camYaw % (Math.PI * 2)) / (Math.PI * 2)) * 0.4);
  const sunY = horizonY - h * sky.sunY;
  const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, h * 0.22);
  halo.addColorStop(0, sky.sun); halo.addColorStop(0.18, sky.sun + '55'); halo.addColorStop(1, sky.sun + '00');
  ctx.fillStyle = halo; ctx.fillRect(sunX - h * 0.22, sunY - h * 0.22, h * 0.44, h * 0.44);
  ctx.beginPath(); ctx.arc(sunX, sunY, h * 0.028, 0, Math.PI * 2); ctx.fillStyle = sky.sun; ctx.fill();
}

// Terrain mesh: a snapped grid around the camera, painter-sorted far to
// near, flat-shaded by surface kind, height and east-facing slope.
export function drawTerrain(ctx, camera, cam, sky) {
  const step = 92, cells = 26;
  const baseX = Math.round(cam.x / step) * step, baseZ = Math.round(cam.z / step) * step;
  const verts = new Map();
  const vertex = (ix, iz) => {
    const key = ix + ':' + iz;
    if (!verts.has(key)) {
      const x = baseX + ix * step, z = baseZ + iz * step;
      const y = terrainHeight(x, z);
      verts.set(key, { x, y, z, p: camera.project(x, y, z) });
    }
    return verts.get(key);
  };
  const quads = [];
  for (let ix = -cells; ix < cells; ix++) for (let iz = -cells; iz < cells; iz++) {
    const a = vertex(ix, iz), b = vertex(ix + 1, iz), c = vertex(ix + 1, iz + 1), d = vertex(ix, iz + 1);
    if (!a.p || !b.p || !c.p || !d.p) continue;
    const depth = (a.p.depth + b.p.depth + c.p.depth + d.p.depth) / 4;
    if (depth > 3400) continue;
    quads.push({ a, b, c, d, depth });
  }
  quads.sort((p, q) => q.depth - p.depth);
  const palette = { ice: sky.ice, snow: sky.snow, rock: sky.rock, scree: '#77879a' };
  for (const q of quads) {
    const cx = (q.a.x + q.c.x) / 2, cz = (q.a.z + q.c.z) / 2, cy = (q.a.y + q.c.y) / 2;
    const kind = surfaceKind(cx, cz, cy);
    const eastSlope = clamp((q.b.y - q.a.y) / step, -1, 1);
    const jitter = 0.975 + hashNoise(Math.round(cx / step), Math.round(cz / step)) * 0.05;
    const light = clamp(0.82 + eastSlope * 0.35 + Math.min(0.25, cy / 900), 0.45, 1.12) * jitter;
    const fogAmt = clamp((q.depth - 900) / 2400, 0, 0.92);
    polygon(ctx, [q.a.p, q.b.p, q.c.p, q.d.p], shaded(palette[kind], light, sky.fog, fogAmt));
  }
}

// A simple lit hut: walls, pitched roof, glowing windows, chimney smoke.
function drawHut(ctx, camera, x, z, baseY, size, tint, sky, time, seed) {
  const w = size, d = size * 0.78, hgt = size * 0.52;
  const corner = (dx, dy, dz) => camera.project(x + dx, baseY + dy, z + dz);
  const faces = [
    { pts: [[-w/2,0,d/2],[w/2,0,d/2],[w/2,hgt,d/2],[-w/2,hgt,d/2]], light: 0.95 },
    { pts: [[w/2,0,d/2],[w/2,0,-d/2],[w/2,hgt,-d/2],[w/2,hgt,d/2]], light: 0.72 },
    { pts: [[-w/2,0,-d/2],[-w/2,0,d/2],[-w/2,hgt,d/2],[-w/2,hgt,-d/2]], light: 0.6 },
  ];
  const centre = camera.project(x, baseY + hgt, z);
  if (!centre || centre.depth > 2600) return;
  for (const f of faces) polygon(ctx, f.pts.map(([dx,dy,dz]) => corner(dx,dy,dz)),
    shaded(tint, f.light, sky.fog, clamp((centre.depth - 800) / 2200, 0, 0.9)));
  // Snow-loaded pitched roof.
  polygon(ctx, [corner(-w/2-2,hgt,d/2+2), corner(w/2+2,hgt,d/2+2), corner(0,hgt+size*0.34,0)], shaded('#ffffff', 1, sky.fog, clamp((centre.depth-800)/2200,0,0.9)));
  polygon(ctx, [corner(w/2+2,hgt,d/2+2), corner(w/2+2,hgt,-d/2-2), corner(0,hgt+size*0.34,0)], shaded('#dfeaf4', 0.9, sky.fog, clamp((centre.depth-800)/2200,0,0.9)));
  polygon(ctx, [corner(-w/2-2,hgt,-d/2-2), corner(-w/2-2,hgt,d/2+2), corner(0,hgt+size*0.34,0)], shaded('#c9d9e8', 0.85, sky.fog, clamp((centre.depth-800)/2200,0,0.9)));
  // Lit windows.
  if (sky.lamp > 0.1 && centre.depth < 1500) {
    ctx.fillStyle = `rgba(255,196,86,${0.55 + sky.lamp * 0.45})`;
    for (const dx of [-w * 0.26, w * 0.18]) {
      const win = corner(dx, hgt * 0.55, d / 2 + 0.3);
      if (win) { const s = Math.max(1.5, win.scale * 2.4); ctx.fillRect(win.x - s/2, win.y - s/2, s, s * 1.25); }
    }
  }
}

// Home ice strip: polished blue ice, centreline dashes, threshold bars,
// amber edge lights, a windsock streaming in the crosswind, hangar huts.
export function drawHomeStrip(ctx, camera, sky, time, windKnots) {
  const { x, z, length, width } = HOME_STRIP;
  const corner = (dx, dz, dy = 0.4) => camera.project(x + dx, terrainHeight(x + dx, z + dz) + dy, z + dz);
  polygon(ctx, [corner(-width/2,-length/2), corner(width/2,-length/2), corner(width/2,length/2), corner(-width/2,length/2)],
    shaded('#4fa8d8', 1.05, sky.fog, 0.05));
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    const a = corner(side * width / 2, -length / 2, 0.7), b = corner(side * width / 2, length / 2, 0.7);
    if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  }
  for (let dz = -length / 2 + 40; dz < length / 2 - 30; dz += 64) {   // centreline
    const a = corner(0, dz, 0.7), b = corner(0, dz + 34, 0.7);
    if (a && b) { ctx.lineWidth = Math.max(1, a.scale * 1.6); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  }
  for (const end of [-1, 1]) for (let i = -2; i <= 2; i++) {          // threshold bars
    const a = corner(i * 11 - 3, end * (length / 2 - 26), 0.7), b = corner(i * 11 + 3, end * (length / 2 - 26), 0.7);
    const c = corner(i * 11 + 3, end * (length / 2 - 62), 0.7), d = corner(i * 11 - 3, end * (length / 2 - 62), 0.7);
    polygon(ctx, [a, b, c, d], 'rgba(255,255,255,0.9)');
  }
  for (let dz = -length / 2; dz <= length / 2; dz += 76) for (const side of [-1, 1]) {  // edge lights
    const p = corner(side * (width / 2 + 5), dz, 1.6);
    if (!p) continue;
    const r = clamp(p.scale * 1.5, 1.2, 5);
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.1, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,176,66,${0.16 + sky.lamp * 0.2})`; ctx.fill();
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fillStyle = '#ffc46b'; ctx.fill();
  }
  // Windsock east of the strip.
  const poleBase = camera.project(x + 70, 0, z - 120), poleTop = camera.project(x + 70, 15, z - 120);
  if (poleBase && poleTop) {
    ctx.strokeStyle = '#dfe9f2'; ctx.lineWidth = Math.max(1, poleTop.scale * 0.5);
    ctx.beginPath(); ctx.moveTo(poleBase.x, poleBase.y); ctx.lineTo(poleTop.x, poleTop.y); ctx.stroke();
    const flap = Math.sin(time * 6) * 0.12, droop = clamp(1 - windKnots / 18, 0.08, 0.8);
    const tip = camera.project(x + 70 + 11, 15 - droop * 6 + flap * 4, z - 120 + 3);
    if (tip) polygon(ctx, [poleTop, tip, { x: poleTop.x, y: poleTop.y + Math.max(2, poleTop.scale * 1.6) }], '#e4572e');
  }
  drawHut(ctx, camera, x - 105, z - 190, 0, 34, '#b5533c', sky, time, 1);
  drawHut(ctx, camera, x - 118, z - 120, 0, 24, '#7a8b99', sky, time, 2);
  drawHut(ctx, camera, x + 112, z + 210, 0, 26, '#46617a', sky, time, 3);
}

// A station camp plus, for the active target, concentric drop rings and a
// column of orange flare smoke so it reads from kilometres away.
export function drawStation(ctx, camera, station, sky, time, isTarget, targetRadius) {
  for (let i = 0; i < station.huts; i++) {
    const ang = i * 2.4 + station.x * 0.01, dist = 46 + (i % 3) * 34;
    drawHut(ctx, camera, station.x + Math.cos(ang) * dist, station.z + Math.sin(ang) * dist * 0.8,
      station.pad, 17 + (i % 2) * 6, station.tint, sky, time, i);
  }
  // Radio mast with a blinking red beacon.
  const mastBase = camera.project(station.x + 26, station.pad, station.z - 20);
  const mastTop = camera.project(station.x + 26, station.pad + 34, station.z - 20);
  if (mastBase && mastTop && mastTop.depth < 2800) {
    ctx.strokeStyle = 'rgba(220,235,245,0.8)'; ctx.lineWidth = Math.max(1, mastTop.scale * 0.4);
    ctx.beginPath(); ctx.moveTo(mastBase.x, mastBase.y); ctx.lineTo(mastTop.x, mastTop.y); ctx.stroke();
    if (Math.sin(time * 2.4 + station.x) > 0) {
      ctx.beginPath(); ctx.arc(mastTop.x, mastTop.y, clamp(mastTop.scale * 1.6, 1.6, 5), 0, Math.PI * 2);
      ctx.fillStyle = '#ff4d4d'; ctx.fill();
    }
  }
  if (!isTarget) return;
  for (const [radius, colour, widthM] of [[targetRadius, '#ffb03a', 3.2], [targetRadius * 0.55, '#ffffff', 2.2], [targetRadius * 0.2, '#e4572e', 2.6]]) {
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= 40; i++) {
      const a = i / 40 * Math.PI * 2;
      const px = station.x + Math.cos(a) * radius, pz = station.z + Math.sin(a) * radius;
      const p = camera.project(px, terrainHeight(px, pz) + 1.2, pz);
      if (!p) { started = false; continue; }
      started ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); started = true;
    }
    ctx.strokeStyle = colour; ctx.lineWidth = clamp(camera.focal / Math.max(200, Math.hypot(station.x, station.z)) * widthM, 1.6, 7);
    ctx.globalAlpha = 0.92; ctx.stroke(); ctx.globalAlpha = 1;
  }
  // Flare smoke column, drifting and pulsing.
  for (let i = 0; i < 16; i++) {
    const rise = ((time * 14 + i * 17) % 260);
    const p = camera.project(station.x + rise * 0.14 + Math.sin(time + i) * 3, station.pad + 6 + rise, station.z);
    if (!p) continue;
    const r = clamp(p.scale * (5 + rise * 0.055), 2, 46);
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,${118 + Math.floor(rise * 0.3)},40,${0.34 * (1 - rise / 280)})`; ctx.fill();
  }
  const flare = camera.project(station.x, station.pad + 4, station.z);
  if (flare) {
    ctx.beginPath(); ctx.arc(flare.x, flare.y, clamp(flare.scale * 3, 2.5, 9), 0, Math.PI * 2);
    ctx.fillStyle = '#ffd23a'; ctx.fill();
  }
}

// Pine shoulders: two stacked triangles per tree, depth-sorted.
export function drawPines(ctx, camera, cam, sky) {
  const trees = [];
  const cx = Math.floor(cam.x / 300), cz = Math.floor(cam.z / 300);
  for (let ix = cx - 6; ix <= cx + 6; ix++) for (let iz = cz - 6; iz <= cz + 6; iz++)
    for (const t of pinesInCell(ix, iz)) {
      const p = camera.project(t.x, t.h, t.z);
      if (p && p.depth < 2100) trees.push({ ...t, p });
    }
  trees.sort((a, b) => b.p.depth - a.p.depth);
  for (const t of trees) {
    const top = camera.project(t.x, t.h + t.size, t.z);
    const mid = camera.project(t.x, t.h + t.size * 0.45, t.z);
    if (!top || !mid) continue;
    const halfW = clamp(t.p.scale * t.size * 0.34, 1, 60);
    const fog = clamp((t.p.depth - 700) / 1800, 0, 0.9);
    polygon(ctx, [{ x: t.p.x - halfW, y: t.p.y }, { x: t.p.x + halfW, y: t.p.y }, mid], shaded(sky.pine, 0.85, sky.fog, fog));
    polygon(ctx, [{ x: mid.x - halfW * 0.66, y: mid.y }, { x: mid.x + halfW * 0.66, y: mid.y }, top], shaded(sky.pine, 1.05, sky.fog, fog));
    // Snow cap.
    polygon(ctx, [{ x: top.x - halfW * 0.2, y: top.y + (mid.y - top.y) * 0.34 },
                  { x: top.x + halfW * 0.2, y: top.y + (mid.y - top.y) * 0.34 }, top],
      shaded('#ffffff', 0.95, sky.fog, fog));
  }
}

// Falling medicine pod: orange crate, and a striped chute once it pops.
export function drawPod(ctx, camera, pod, sky) {
  const p = camera.project(pod.x, pod.y, pod.z);
  if (!p || p.depth > 2400) return;
  const s = clamp(p.scale * 2.6, 2, 30);
  if (pod.chute && !pod.landed) {
    const canopyY = p.y - s * 3.4;
    ctx.beginPath(); ctx.arc(p.x, canopyY, s * 2.5, Math.PI, 0); ctx.closePath();
    ctx.fillStyle = '#e4572e'; ctx.fill();
    ctx.beginPath(); ctx.arc(p.x, canopyY, s * 1.5, Math.PI, 0); ctx.closePath();
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.strokeStyle = 'rgba(240,248,255,0.85)'; ctx.lineWidth = 1;
    for (const dx of [-2.4, -0.8, 0.8, 2.4]) {
      ctx.beginPath(); ctx.moveTo(p.x + dx * s, canopyY); ctx.lineTo(p.x, p.y - s * 0.6); ctx.stroke();
    }
  }
  ctx.fillStyle = '#e4572e'; ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s * 0.82);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(p.x - s * 0.09, p.y - s * 0.36, s * 0.18, s * 0.56);   // medic cross
  ctx.fillRect(p.x - s * 0.3, p.y - s * 0.17, s * 0.6, s * 0.18);
}

// The Ptarmigan: high-wing bush plane on skis, orange over cream, built
// from shaded polygons in local space (x right, y up, z forward).
export function planeLocalToWorld(plane, lx, ly, lz) {
  const cr = Math.cos(plane.roll), sr = Math.sin(plane.roll);
  let x = lx * cr + ly * sr, y = -lx * sr + ly * cr, z = lz;              // roll
  const cp = Math.cos(plane.pitch), sp = Math.sin(plane.pitch);
  const y2 = y * cp + z * sp, z2 = -y * sp + z * cp; y = y2; z = z2;      // pitch
  const cy = Math.cos(plane.yaw), sy = Math.sin(plane.yaw);
  return { x: plane.x + x * cy + z * sy, y: plane.y + y, z: plane.z - x * sy + z * cy };
}

export function drawAircraft(ctx, camera, plane, sky, time) {
  const P = (lx, ly, lz) => { const w = planeLocalToWorld(plane, lx, ly, lz); return camera.project(w.x, w.y, w.z); };
  const cream = '#f4ead8', orange = '#e4572e', teal = '#17617a', dark = '#22303c';
  const faces = [];
  const face = (pts, colour, light) => {
    const projected = pts.map(([x, y, z]) => P(x, y, z));
    if (projected.some((p) => !p)) return;
    faces.push({ projected, colour, light, depth: projected.reduce((s, p) => s + p.depth, 0) / projected.length });
  };
  // Fuselage: tapered octagonal tube from nose (z 5.2) to tail (z -5.6).
  const rings = [[5.2, 0.95, 0.15], [3.4, 1.18, 0.35], [0.6, 1.22, 0.4], [-2.6, 0.92, 0.55], [-5.6, 0.34, 0.95]];
  const ringPoint = ([z, r, cy], i) => { const a = i / 8 * Math.PI * 2 + Math.PI / 8; return [Math.cos(a) * r, cy + Math.sin(a) * r * 0.92, z]; };
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < 8; i++) {
    const top = Math.sin(i / 8 * Math.PI * 2) > 0.3;
    face([ringPoint(rings[r], i), ringPoint(rings[r], i + 1), ringPoint(rings[r + 1], i + 1), ringPoint(rings[r + 1], i)],
      top && r > 0 ? orange : cream, 0.72 + (i % 4) * 0.11);
  }
  // High wing with slight dihedral, orange tips; struts down to the skis.
  for (const side of [-1, 1]) {
    face([[side * 0.7, 1.55, 2.5], [side * 7.6, 2.05, 2.1], [side * 7.6, 2.05, 0.4], [side * 0.7, 1.55, 0.5]], cream, side > 0 ? 1.02 : 0.88);
    face([[side * 6.1, 1.94, 2.18], [side * 7.6, 2.05, 2.1], [side * 7.6, 2.05, 0.4], [side * 6.1, 1.94, 0.42]], orange, 1.0);
    face([[side * 0.7, 1.5, 0.5], [side * 7.6, 2.0, 0.4], [side * 7.6, 1.86, 0.4], [side * 0.7, 1.36, 0.5]], teal, 0.8);
  }
  // Tailplane and tall fin with a white medic cross.
  face([[-3.1, 1.15, -5.2], [3.1, 1.15, -5.2], [2.7, 1.15, -6.3], [-2.7, 1.15, -6.3]], cream, 0.95);
  face([[0, 1.0, -4.4], [0, 3.3, -5.5], [0, 3.3, -6.4], [0, 1.0, -6.4]], orange, 0.92);
  // Canopy glass.
  face([[-0.85, 1.15, 3.3], [0.85, 1.15, 3.3], [0.78, 1.85, 1.4], [-0.78, 1.85, 1.4]], '#9fd8ef', 1.12);
  face([[-0.85, 1.15, 3.3], [-0.78, 1.85, 1.4], [-0.9, 1.2, 0.6]], '#6fb6d9', 0.95);
  face([[0.85, 1.15, 3.3], [0.9, 1.2, 0.6], [0.78, 1.85, 1.4]], '#6fb6d9', 0.85);
  // Skis and their struts — she lands on ice, not wheels.
  for (const side of [-1, 1]) {
    face([[side * 1.35, -1.85, 3.6], [side * 1.75, -1.85, 3.6], [side * 1.75, -1.7, -0.6], [side * 1.35, -1.7, -0.6]], dark, 0.9);
    face([[side * 1.35, -1.85, 3.6], [side * 1.75, -1.85, 3.6], [side * 1.6, -1.35, 4.5]], orange, 1.0);
  }
  faces.sort((a, b) => b.depth - a.depth);
  for (const f of faces) polygon(ctx, f.projected, shaded(f.colour, f.light, sky.fog, 0.02));
  // Struts, prop disc and nav lights drawn as strokes/dots on top.
  ctx.strokeStyle = 'rgba(34,48,60,0.9)';
  for (const side of [-1, 1]) {
    const a = P(side * 0.9, -0.6, 1.8), b = P(side * 4.6, 1.8, 1.5), c = P(side * 1.55, -1.75, 1.6);
    if (a && b) { ctx.lineWidth = Math.max(1, a.scale * 0.14); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    if (a && c) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke(); }
  }
  const nose = P(0, 0.25, 5.7), propTop = P(0, 2.35, 5.7), propSide = P(2.1, 0.25, 5.7);
  if (nose && propTop && propSide) {
    ctx.beginPath();
    ctx.ellipse(nose.x, nose.y, Math.abs(propSide.x - nose.x) + 2, Math.abs(propTop.y - nose.y) + 2, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(220,235,245,0.20)'; ctx.fill();
    ctx.strokeStyle = 'rgba(240,248,255,0.4)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(nose.x, nose.y, Math.max(2, nose.scale * 0.32), 0, Math.PI * 2);
    ctx.fillStyle = orange; ctx.fill();
  }
  const lights = [[-7.6, 2.05, 1.2, '#ff4d4d'], [7.6, 2.05, 1.2, '#3dffa0']];
  if (Math.sin(time * 5) > 0.4) lights.push([0, 3.35, -5.9, '#ffffff']);
  for (const [lx, ly, lz, colour] of lights) {
    const p = P(lx, ly, lz); if (!p) continue;
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 0.22, 1.6, 5), 0, Math.PI * 2);
    ctx.fillStyle = colour; ctx.fill();
  }
}
