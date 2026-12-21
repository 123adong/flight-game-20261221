// Frostline Medic — controller. Owns the game state, keyboard/mouse input,
// mission flow (take off → drop pods → land home), camera work, scoring,
// best-score storage, and the staged screenshot poses (?shot=…&seed=…).
import { MISSIONS, SKIES, STATIONS, missionById, gradeById } from './missions.js';
import { terrainHeight } from './terrain.js';
import { freshAircraft, stepFlight, releasePod, stepPod, scorePod, gradeLanding, POD_TARGET_RADIUS } from './physics.js';
import { makeCamera, drawSky, drawTerrain, drawHomeStrip, drawStation, drawPines, drawPod, drawAircraft } from './scenery.js';
import { drawHud, drawCockpit, drawTitleScreen, drawHelpOverlay, drawPauseOverlay, drawResultsScreen } from './instruments.js';
import * as sound from './sound.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') ?? 7) || 7;
let W = 1280, H = 720;

function fitCanvas() {
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', fitCanvas); fitCanvas();

const loadBest = (id) => { try { return Number(localStorage.getItem('frostline-best-' + id)) || 0; } catch { return 0; } };
const saveBest = (id, score) => { try { localStorage.setItem('frostline-best-' + id, String(score)); } catch { /* private mode */ } };

const state = {
  mode: 'title', helpReturn: 'title',
  missionId: 'aurora-run', gradeId: 'bush',
  mission: missionById('aurora-run'), grade: gradeById('bush'),
  plane: freshAircraft(190), fuelCapacity: 190,
  score: 0, elapsed: 0, time: 12.3,
  dropIndex: 0, dropsDone: 0, dropsTotal: 0, podsAboard: 0, pods: [], podScores: [],
  cockpit: false, muted: false, flash: '', flashT: 0, coach: '',
  cam: { x: 0, y: 60, z: -420, yaw: 0, pitch: -0.05, roll: 0 },
  zones: [], result: null, crashTimer: -1, landedTimer: -1, tookOff: false,
  bests: Object.fromEntries(MISSIONS.map((m) => [m.id, loadBest(m.id)])),
  targetStation: null, targetScreen: null, objectiveText: '',
};
const weather = () => ({
  windKnots: state.mission.wind * state.grade.windScale,
  windFrom: 1.15 + (state.mission.title.length % 5) * 0.22,   // mostly westerly
  gustPhase: state.time * 0.55,
});
const targetRadius = () => POD_TARGET_RADIUS * state.grade.targetScale;

function currentTarget() {
  if (state.dropIndex < state.mission.drops.length) return STATIONS[state.mission.drops[state.dropIndex]];
  return STATIONS.kestrel;
}
function refreshObjective() {
  state.targetStation = currentTarget();
  const t = state.targetStation;
  state.objectiveText = state.dropIndex < state.mission.drops.length
    ? `Drop the pod inside the ring at ${t.name}  (F)`
    : state.mission.drops.length ? 'All pods delivered — land on the Kestrel ice strip'
    : 'Canyon patrol — land at Kestrel when you are ready';
}
function flash(message) { state.flash = message; state.flashT = 2.6; }

function startMission() {
  state.mission = missionById(state.missionId);
  state.grade = gradeById(state.gradeId);
  state.fuelCapacity = Math.round(state.mission.fuel * state.grade.fuelScale);
  state.plane = freshAircraft(state.fuelCapacity);
  state.score = 0; state.elapsed = 0; state.dropIndex = 0; state.dropsDone = 0;
  state.dropsTotal = state.mission.drops.length;
  state.podsAboard = state.dropsTotal ? state.dropsTotal + 2 : 0;   // two spare pods
  state.pods = []; state.podScores = []; state.result = null;
  state.crashTimer = -1; state.landedTimer = -1; state.tookOff = false;
  state.cockpit = false; state.mode = 'flying';
  state.cam = { x: 0, y: 26, z: -390, yaw: 0, pitch: -0.04, roll: 0 };
  refreshObjective();
  flash(`${state.mission.title} — full throttle (Shift), lift off at 60 kt`);
  statusLine.textContent = `${state.mission.title} started. ${state.objectiveText}`;
  sound.unlockAudio(); sound.takeoffChime();
}

function finishMission(crashed, crashReason = '') {
  const plane = state.plane;
  const landing = crashed ? { points: 0, verdict: crashReason, onStrip: false } : gradeLanding(plane);
  const timeBonus = !crashed && state.mission.par && state.elapsed < state.mission.par
    ? Math.round((state.mission.par - state.elapsed) * 4) : 0;
  const fuelBonus = crashed ? 0 : Math.round(plane.fuel * 2);
  const deliveryPoints = state.podScores.reduce((s, p) => s + p, 0);
  state.score = Math.round((deliveryPoints + landing.points + timeBonus + fuelBonus) * state.grade.scoreScale);
  const allDelivered = state.dropsDone >= state.dropsTotal;
  const medal = crashed ? '' : state.score >= 5200 ? '★ GOLD — Frostline legend'
    : state.score >= 3600 ? '★ SILVER — the camps send thanks'
    : state.score >= 2000 ? '★ BRONZE — medicine delivered' : '';
  const mins = Math.floor(state.elapsed / 60), secs = Math.floor(state.elapsed % 60);
  state.result = {
    crashed, medal,
    headline: crashed ? 'The Ptarmigan is down' : allDelivered ? 'Mission complete' : 'Back on the ice',
    subline: landing.verdict,
    rows: [
      ['Medicine pods delivered', `${state.dropsDone} of ${state.dropsTotal} · ${deliveryPoints.toLocaleString('en-US')} pts`],
      ['Landing', crashed ? '—' : `${landing.points.toLocaleString('en-US')} pts`],
      ['Time', `${mins}:${String(secs).padStart(2, '0')}${state.mission.par ? ` (par ${Math.floor(state.mission.par / 60)}:${String(state.mission.par % 60).padStart(2, '0')})` : ''} · +${timeBonus}`],
      ['Fuel remaining', `${Math.round(plane.fuel)} L · +${fuelBonus}`],
      ['Grade multiplier', `×${state.grade.scoreScale} (${state.grade.label})`],
      ['FINAL SCORE', state.score.toLocaleString('en-US')],
    ],
  };
  if (state.score > (state.bests[state.mission.id] ?? 0)) {
    state.bests[state.mission.id] = state.score; saveBest(state.mission.id, state.score);
    state.result.subline += ' · New best score!';
  }
  state.mode = 'results';
  statusLine.textContent = `${state.result.headline}. Score ${state.score}.`;
}

function dropPod() {
  if (state.mode !== 'flying' || !state.plane.airborne) return;
  if (state.dropIndex >= state.mission.drops.length) { flash('Pod bay empty — head home to Kestrel'); return; }
  if (state.podsAboard <= 0) { flash('No pods left aboard'); return; }
  state.podsAboard--;
  state.pods.push(releasePod(state.plane, state.mission.drops[state.dropIndex]));
  flash('Pod away!');
  sound.podReleased();
}

// --- Input ---------------------------------------------------------------
const keys = new Set();
let mouseSteer = null;
window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
  if (e.repeat) return;
  keys.add(key); sound.unlockAudio();
  if (key === 'm') { state.muted = sound.toggleMute(); return; }
  if (state.mode === 'title') {
    if (key === 'enter') startMission();
    if (key === 'h') { state.helpReturn = 'title'; state.mode = 'help'; }
    const idx = MISSIONS.findIndex((m) => m.id === state.missionId);
    if (key === 'arrowdown' || key === 's') state.missionId = MISSIONS[Math.min(MISSIONS.length - 1, idx + 1)].id;
    if (key === 'arrowup' || key === 'w') state.missionId = MISSIONS[Math.max(0, idx - 1)].id;
    return;
  }
  if (state.mode === 'help') { if (key === 'h' || key === 'escape') state.mode = state.helpReturn; return; }
  if (state.mode === 'results') {
    if (key === 'r' || key === 'enter') startMission();
    if (key === 'escape') state.mode = 'title';
    return;
  }
  if (key === 'escape') state.mode = state.mode === 'paused' ? 'flying' : 'paused';
  if (state.mode === 'paused') {
    if (key === 'r') startMission();
    if (key === 'h') { state.helpReturn = 'paused'; state.mode = 'help'; }
    return;
  }
  if (key === 'c') { state.cockpit = !state.cockpit; sound.uiClick(); }
  if (key === 'f' || key === 'b') dropPod();
  if (key === 'h') { state.helpReturn = 'flying'; state.mode = 'help'; }
  if (key === 'r') startMission();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointerdown', (e) => {
  sound.unlockAudio();
  const zone = state.zones.find((z) => e.clientX >= z.x && e.clientX <= z.x + z.w && e.clientY >= z.y && e.clientY <= z.y + z.h);
  if (zone) { handleZone(zone); return; }
  if (state.mode === 'flying') mouseSteer = { x: e.clientX, y: e.clientY };
});
window.addEventListener('pointermove', (e) => { if (mouseSteer) { mouseSteer.x = e.clientX; mouseSteer.y = e.clientY; } });
window.addEventListener('pointerup', () => { mouseSteer = null; });
canvas.addEventListener('wheel', (e) => {
  if (state.mode === 'flying') state.plane.throttle = Math.min(1, Math.max(0, state.plane.throttle - Math.sign(e.deltaY) * 0.06));
}, { passive: true });

function handleZone(zone) {
  sound.uiClick();
  if (zone.kind === 'mission') state.missionId = zone.id;
  else if (zone.kind === 'grade') { state.gradeId = zone.id; state.grade = gradeById(zone.id); }
  else if (zone.kind === 'start' || zone.kind === 'again' || zone.kind === 'restart') startMission();
  else if (zone.kind === 'resume') state.mode = 'flying';
  else if (zone.kind === 'help') { state.helpReturn = state.mode; state.mode = 'help'; }
  else if (zone.kind === 'menu') state.mode = 'title';
}

// --- Simulation ----------------------------------------------------------
function readInput(dt) {
  const input = { pitch: 0, roll: 0, rudder: 0, throttleDelta: 0, brake: keys.has(' ') };
  if (keys.has('arrowup') || keys.has('w')) input.pitch += 1;
  if (keys.has('arrowdown') || keys.has('s')) input.pitch -= 1;
  if (keys.has('arrowright') || keys.has('d')) input.roll += 1;
  if (keys.has('arrowleft') || keys.has('a')) input.roll -= 1;
  if (keys.has('q')) input.rudder -= 1;
  if (keys.has('e')) input.rudder += 1;
  if (keys.has('shift') || keys.has('+') || keys.has('=')) input.throttleDelta += 0.55;
  if (keys.has('control') || keys.has('-') || keys.has('_')) input.throttleDelta -= 0.55;
  if (mouseSteer) {
    input.roll += Math.max(-1, Math.min(1, (mouseSteer.x - W / 2) / (W * 0.28)));
    input.pitch += Math.max(-1, Math.min(1, (H / 2 - mouseSteer.y) / (H * 0.28)));
  }
  return input;
}

function coachHint() {
  const plane = state.plane, target = state.targetStation;
  if (!state.tookOff) return plane.speed > 8 ? 'At 60 kt, ease ↑ to lift off' : 'Shift — full throttle down the ice';
  if (plane.stalled) return 'Stall! Lower the nose, add power';
  if (state.dropIndex < state.mission.drops.length && target) {
    const dist = Math.hypot(target.x - plane.x, target.z - plane.z);
    const agl = plane.y - terrainHeight(plane.x, plane.z);
    if (dist < 700 && agl > 260) return 'High over the ring — descend, pods drift';
    if (dist < 420 && plane.speed > 52) return 'Fast for a drop — throttle back, lead the ring';
    if (dist < 300) return 'Ring close — F to drop, aim ahead of it';
    return '';
  }
  const distHome = Math.hypot(plane.x, plane.z);
  if (distHome < 1600 && plane.airborne) {
    if (plane.speed > 46) return 'Fast on final — throttle back, Space brakes';
    return 'Line up with the edge lights, flare gently';
  }
  return '';
}

function simulate(dt) {
  state.elapsed += dt;
  const plane = state.plane;
  const events = stepFlight(plane, readInput(dt), weather(), dt);
  for (const event of events) {
    if (event === 'takeoff') { state.tookOff = true; flash('Airborne — the canyon is yours'); sound.takeoffChime(); }
    if (event === 'stall-start') sound.stallHorn();
    if (event === 'bounce') { plane.hull -= 12; flash('Bounce! Power on, go around'); sound.touchdownThump(true); }
    if (event === 'touchdown') {
      sound.touchdownThump(plane.sinkAtTouchdown > 3.2);
      if (plane.sinkAtTouchdown > 3.2) plane.hull -= 8;
      flash(state.dropIndex >= state.mission.drops.length ? 'Down — roll to a stop' : 'Down — throttle up to fly again, or stop here');
    }
    if (event === 'crash') { state.crashTimer = 1.4; plane.hull = 0; sound.crashNoise(); flash('Impact!'); }
  }
  // Pods fall, chute, land and score.
  for (const pod of state.pods) {
    const wasChute = pod.chute, wasLanded = pod.landed;
    stepPod(pod, weather(), dt);
    if (pod.chute && !wasChute) sound.chutePop();
    if (pod.landed && !wasLanded && !pod.scored) {
      pod.scored = true;
      const station = STATIONS[pod.stationId];
      const { points, label } = scorePod(pod, station, targetRadius());
      if (points > 0) {
        state.podScores.push(points); state.dropsDone++; state.dropIndex++;
        flash(`${label}  +${points}`); sound.deliveryChime(points >= 1450);
        refreshObjective();
      } else {
        flash(state.podsAboard > 0 ? `${label} — ${state.podsAboard} spare pod${state.podsAboard > 1 ? 's' : ''} aboard, go around`
          : `${label} — no pods left, bring her home`);
        sound.deliveryMiss();
        if (state.podsAboard <= 0) { state.dropIndex = state.mission.drops.length; refreshObjective(); }
      }
    }
  }
  state.coach = coachHint();
  if (state.flashT > 0) state.flashT -= dt;
  sound.updateEngineSound(plane.throttle, plane.speed, plane.airborne, dt);
  // Endings: crash wreck settles, or a full stop after the deliveries.
  if (state.crashTimer > 0) {
    state.crashTimer -= dt; plane.speed = Math.max(0, plane.speed - dt * 18);
    if (state.crashTimer <= 0) finishMission(true, 'The canyon keeps the wreck; the camp sends a sledge');
  } else if (state.tookOff && !plane.airborne && plane.speed < 3.5
             && state.dropIndex >= state.mission.drops.length) {
    finishMission(false);
  } else if (state.tookOff && !plane.airborne && plane.speed < 2 && plane.fuel <= 0) {
    finishMission(false);
  }
}

// Camera: smoothed chase behind the tail, or the pilot's own eyes.
function updateCamera(dt) {
  const plane = state.plane, cam = state.cam;
  if (state.cockpit) {
    const fwdX = Math.sin(plane.yaw), fwdZ = Math.cos(plane.yaw);
    cam.x = plane.x + fwdX * 2.6; cam.y = plane.y + 2.1; cam.z = plane.z + fwdZ * 2.6;
    cam.yaw = plane.yaw; cam.pitch = plane.pitch - 0.015; cam.roll = plane.roll;
    return;
  }
  const back = 36, up = 11.5;
  const wantX = plane.x - Math.sin(plane.yaw) * back;
  const wantZ = plane.z - Math.cos(plane.yaw) * back;
  const wantY = Math.max(plane.y + up, terrainHeight(wantX, wantZ) + 7);
  const k = Math.min(1, dt * 3.2);
  cam.x += (wantX - cam.x) * k; cam.y += (wantY - cam.y) * k; cam.z += (wantZ - cam.z) * k;
  let yawDiff = ((plane.yaw - cam.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  cam.yaw += yawDiff * Math.min(1, dt * 2.6);
  cam.pitch += ((plane.pitch * 0.72 - 0.10) - cam.pitch) * Math.min(1, dt * 3);
  cam.roll += (plane.roll * 0.55 - cam.roll) * Math.min(1, dt * 3.4);
}

// --- Rendering -----------------------------------------------------------
function renderWorld() {
  const sky = SKIES[state.mission.sky];
  drawSky(ctx, W, H, sky, state.cam.yaw, state.time, seed);
  const camera = makeCamera(state.cam, W, H);
  drawTerrain(ctx, camera, state.cam, sky);
  drawHomeStrip(ctx, camera, sky, state.time, weather().windKnots);
  for (const station of Object.values(STATIONS)) {
    if (station === STATIONS.kestrel) continue;
    const isTarget = state.mode !== 'title' && state.targetStation === station
      && state.dropIndex < state.mission.drops.length;
    drawStation(ctx, camera, station, sky, state.time, isTarget, targetRadius());
  }
  drawPines(ctx, camera, state.cam, sky);
  for (const pod of state.pods) drawPod(ctx, camera, pod, sky);
  if (!state.cockpit || state.mode === 'title') drawAircraft(ctx, camera, state.plane, sky, state.time);
  const target = state.targetStation;
  state.targetScreen = target && state.mode === 'flying'
    ? camera.project(target.x, target.pad + 26, target.z) : null;
  return camera;
}

function render() {
  state.zones = [];
  if (state.mode === 'title') {
    state.mission = missionById(state.missionId);
    renderWorld();
    state.zones = drawTitleScreen(ctx, W, H, state);
    return;
  }
  renderWorld();
  if (state.cockpit) drawCockpit(ctx, W, H, state);
  drawHud(ctx, W, H, state);
  if (state.mode === 'paused') state.zones = drawPauseOverlay(ctx, W, H, state);
  else if (state.mode === 'help') drawHelpOverlay(ctx, W, H);
  else if (state.mode === 'results') state.zones = drawResultsScreen(ctx, W, H, state);
}

// Scenic pose behind the title board: banked over the aurora canyon.
function stageTitleBackdrop() {
  state.mission = missionById(state.missionId);
  state.plane = freshAircraft(190);
  Object.assign(state.plane, { x: 240, y: 300, z: 1500, yaw: 0.12, pitch: 0.03, roll: -0.38, speed: 56, throttle: 0.8, airborne: true });
  state.targetStation = STATIONS.sastrugi; state.dropIndex = 0;
  state.cam = { x: 240 - Math.sin(0.12) * 40, y: 314, z: 1500 - Math.cos(0.12) * 40, yaw: 0.12, pitch: -0.09, roll: -0.2 };
}

// Staged screenshot poses: deterministic, frozen, ready-flagged.
function stageShot(name) {
  state.missionId = 'aurora-run'; state.gradeId = 'bush';
  state.mission = missionById('aurora-run'); state.grade = gradeById('bush');
  state.fuelCapacity = 190; state.time = 12.3; state.elapsed = 96;
  state.dropsTotal = 2; state.podsAboard = 3;
  if (name === 'title') { state.mode = 'title'; stageTitleBackdrop(); return; }
  state.mode = 'flying'; state.tookOff = true;
  const plane = freshAircraft(190); state.plane = plane;
  if (name === 'chase') {
    Object.assign(plane, { x: 196, y: 196, z: 2700, yaw: 0.04, pitch: 0.04, roll: -0.42, speed: 57, throttle: 0.82, fuel: 158, airborne: true });
    state.dropIndex = 0; state.dropsDone = 0; state.score = 0;
    state.pods = [{ stationId: 'sastrugi', x: 330, y: 148, z: 3020, vx: 8, vy: -7, vz: 42, chute: true, landed: false }];
    state.flash = 'Pod away — chute open'; state.flashT = 2;
    state.coach = 'Ring close — lead it, the pod drifts east';
  } else if (name === 'cockpit') {
    state.cockpit = true;
    Object.assign(plane, { x: 18, y: 86, z: -1080, yaw: -0.03, pitch: -0.055, roll: 0.1, speed: 39, throttle: 0.34, fuel: 121, airborne: true, verticalSpeed: -2.4 });
    state.dropIndex = 2; state.dropsDone = 2; state.score = 2840; state.podScores = [1420, 1420];
    state.coach = 'Line up with the edge lights, flare gently';
  } else { // landing — final approach in chase view
    Object.assign(plane, { x: 58, y: 58, z: -980, yaw: -0.06, pitch: -0.04, roll: 0.24, speed: 37, throttle: 0.3, fuel: 118, airborne: true, verticalSpeed: -2.1 });
    state.dropIndex = 2; state.dropsDone = 2; state.score = 2840; state.podScores = [1420, 1420];
    state.flash = 'Both camps supplied — bring her home'; state.flashT = 2;
    state.coach = 'Slow, flat, aligned — sink under 400 fpm';
  }
  refreshObjective();
  // Snap the camera to its pose instead of easing in.
  state.cam = { x: plane.x, y: plane.y + 11, z: plane.z - 36, yaw: plane.yaw, pitch: -0.1, roll: plane.roll * 0.55 };
  updateCamera(10);
}

let lastTimestamp = performance.now(), framesRendered = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  if (shotName) {
    render();
    if (++framesRendered === 3) window.__shotReady = true;
    requestAnimationFrame(frame);
    return;
  }
  state.time += dt;
  if (state.mode === 'title') { stageTitleBackdrop(); sound.menuPad(dt); }
  else if (state.mode === 'flying') { simulate(dt); updateCamera(dt); }
  render();
  requestAnimationFrame(frame);
}

if (shotName) stageShot(shotName);
else stageTitleBackdrop();
refreshObjective();
// Small read-only hook so automated playtests can verify state transitions.
window.__frostline = () => ({
  mode: state.mode, mission: state.mission.id, score: state.score,
  speed: Math.round(state.plane.speed), altitude: Math.round(state.plane.y),
  airborne: state.plane.airborne, cockpit: state.cockpit,
  dropsDone: state.dropsDone, dropsTotal: state.dropsTotal, podsAboard: state.podsAboard,
});
requestAnimationFrame(frame);
