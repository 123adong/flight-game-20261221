// Flight model for the Ptarmigan, Frostline's ski-equipped rescue plane.
// Throttle against drag and gravity, banked coordinated turns, control
// authority that fades with airspeed, a buffet-and-drop stall, crosswind
// drift with gusts, finite fuel, falling medicine pods, and graded
// landings judged on sink rate, alignment and bank.
import { terrainHeight, onHomeStrip } from './terrain.js';

export const STALL_SPEED = 24;        // m/s, about 47 knots
export const MAX_SPEED = 86;
export const POD_TARGET_RADIUS = 95;  // metres, before grade scaling

export function freshAircraft(fuelLitres) {
  return {
    x: 0, y: 2.2, z: -300,            // parked at the south end of the strip
    yaw: 0, pitch: 0, roll: 0,        // radians; yaw 0 = north
    speed: 0, throttle: 0, verticalSpeed: 0,
    fuel: fuelLitres, hull: 100,
    airborne: false, stalled: false, engineOn: true,
    sinkAtTouchdown: 0, bounceCount: 0,
  };
}

export function headingVector(plane) {
  const cp = Math.cos(plane.pitch);
  return { x: Math.sin(plane.yaw) * cp, y: Math.sin(plane.pitch), z: Math.cos(plane.yaw) * cp };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// One physics step. `input` carries pitch/roll/rudder in [-1,1] and
// throttleDelta; `weather` carries wind knots and a gust phase.
// Returns events: 'takeoff' | 'touchdown' | 'crash' | 'stall-start' …
export function stepFlight(plane, input, weather, dt) {
  const events = [];
  const wasStalled = plane.stalled;
  const authority = clamp(plane.speed / 46, 0.12, 1);   // controls bite with speed

  // Throttle lever and engine.
  plane.throttle = clamp(plane.throttle + input.throttleDelta * dt, 0, 1);
  if (plane.fuel <= 0) { plane.engineOn = false; plane.throttle = 0; }
  if (plane.engineOn) plane.fuel = Math.max(0, plane.fuel - dt * (0.35 + plane.throttle * 2.6));

  // Attitude: stick moves pitch and bank toward commanded angles.
  const pitchTarget = input.pitch * 0.42;
  const rollTarget = input.roll * 0.95;
  plane.pitch += (pitchTarget - plane.pitch) * Math.min(1, dt * (1.6 + authority * 2.2));
  plane.roll += (rollTarget - plane.roll) * Math.min(1, dt * (1.8 + authority * 2.4));
  if (!plane.airborne) { plane.roll *= Math.max(0, 1 - dt * 6); plane.pitch = clamp(plane.pitch, -0.02, plane.speed > 26 ? 0.3 : 0.02); }

  // Banked turn plus a whisper of rudder; both need airspeed.
  if (plane.airborne) {
    const turnRate = 9.81 * Math.tan(clamp(plane.roll, -1.1, 1.1)) / Math.max(26, plane.speed);
    plane.yaw += (turnRate + input.rudder * 0.22 * authority) * dt;
  } else {
    plane.yaw += input.rudder * clamp(plane.speed / 30, 0, 1) * 0.5 * dt;  // ski steering
  }

  // Energy: thrust, quadratic drag, gravity along the flight path, brake.
  const thrust = plane.engineOn ? plane.throttle * 13.5 : 0;
  const drag = 0.00155 * plane.speed * plane.speed + (input.brake ? 4.2 : 0);
  const gravityAlongPath = plane.airborne ? 9.81 * Math.sin(plane.pitch) : 0;
  plane.speed = clamp(plane.speed + (thrust - drag - gravityAlongPath) * dt, 0, MAX_SPEED);
  if (!plane.airborne && plane.throttle < 0.05) plane.speed = Math.max(0, plane.speed - dt * (input.brake ? 9 : 2.2));

  // Stall: below flying speed the nose drops and the plane mushes down.
  plane.stalled = plane.airborne && plane.speed < STALL_SPEED;
  if (plane.stalled && !wasStalled) events.push('stall-start');
  if (plane.stalled) plane.pitch -= dt * 0.55;

  // Move through the air, drifting with the crosswind and its gusts.
  const fwd = headingVector(plane);
  const gust = Math.sin(weather.gustPhase) * 0.45 + Math.sin(weather.gustPhase * 2.7) * 0.25;
  const windMs = weather.windKnots * 0.514 * (1 + gust * 0.5);
  const windX = windMs * Math.cos(weather.windFrom), windZ = windMs * Math.sin(weather.windFrom);
  const liftSink = plane.stalled ? -(STALL_SPEED - plane.speed) * 0.55 : 0;
  plane.verticalSpeed = fwd.y * plane.speed + liftSink;
  plane.x += (fwd.x * plane.speed + (plane.airborne ? windX : 0)) * dt;
  plane.z += (fwd.z * plane.speed + (plane.airborne ? windZ : 0)) * dt;
  if (plane.airborne) plane.y += plane.verticalSpeed * dt;

  // Ground contact: liftoff, touchdown judgement, or a crash.
  const ground = terrainHeight(plane.x, plane.z);
  const skiHeight = ground + 2.2;
  if (!plane.airborne) {
    plane.y = skiHeight;
    if (plane.speed > 30 && plane.pitch > 0.06) { plane.airborne = true; events.push('takeoff'); }
  } else if (plane.y <= skiHeight) {
    plane.sinkAtTouchdown = -plane.verticalSpeed;
    const verdict = judgeTouchdown(plane, ground);
    if (verdict === 'crash') { plane.y = skiHeight; events.push('crash'); }
    else {
      plane.y = skiHeight; plane.airborne = false; plane.pitch = Math.min(plane.pitch, 0.03);
      if (verdict === 'bounce') { plane.airborne = true; plane.y += 3; plane.pitch = 0.12; plane.bounceCount++; }
      events.push(verdict === 'bounce' ? 'bounce' : 'touchdown');
    }
  }
  return events;
}

// How a touchdown ends: gentle and aligned rolls out, hard bounces,
// steep / fast / banked / into a slope wrecks the Ptarmigan.
export function judgeTouchdown(plane, groundHere) {
  const sink = -plane.verticalSpeed;
  const ahead = terrainHeight(plane.x + Math.sin(plane.yaw) * 60, plane.z + Math.cos(plane.yaw) * 60);
  const slopeAhead = (ahead - groundHere) / 60;
  if (sink > 7.5 || Math.abs(plane.roll) > 0.62 || slopeAhead > 0.34) return 'crash';
  if (plane.speed > 58 && sink > 3.4) return 'crash';
  if (sink > 4.6) return 'bounce';
  return 'landed';
}

// Landing grade for the debrief, 0..2000 points, with a pilot's verdict.
export function gradeLanding(plane) {
  const sink = Math.max(0, plane.sinkAtTouchdown);
  const alignErr = Math.abs(Math.sin(plane.yaw));            // strip runs north–south
  const onStrip = onHomeStrip(plane.x, plane.z);
  let points = 2000 - sink * 260 - alignErr * 700 - Math.abs(plane.roll) * 500 - plane.bounceCount * 220;
  if (!onStrip) points = Math.min(points, 500);
  points = Math.max(0, Math.round(points));
  const verdict = !onStrip ? 'Down on the glacier, short of the strip'
    : points >= 1650 ? 'A feather on the ice — the camp applauds'
    : points >= 1200 ? 'Smooth ski landing'
    : points >= 750 ? 'Firm, but the medicine survived'
    : 'Down, somehow. The skis will need work';
  return { points, verdict, onStrip };
}

// --- Medicine pods -------------------------------------------------------
// A pod leaves with the plane's velocity, arcs under gravity, drifts a
// little with the wind, and pops its orange chute below 120 m AGL.
export function releasePod(plane, stationId) {
  const fwd = headingVector(plane);
  return { stationId, x: plane.x, y: plane.y - 2, z: plane.z,
    vx: fwd.x * plane.speed, vy: fwd.y * plane.speed - 1, vz: fwd.z * plane.speed,
    chute: false, landed: false, missMetres: 0 };
}

export function stepPod(pod, weather, dt) {
  if (pod.landed) return;
  const ground = terrainHeight(pod.x, pod.z);
  if (!pod.chute && pod.y - ground < 120) pod.chute = true;
  const dragK = pod.chute ? 1.6 : 0.06;
  pod.vx += (-pod.vx * dragK + weather.windKnots * 0.2) * dt;
  pod.vz += (-pod.vz * dragK) * dt;
  pod.vy += (-9.81 - pod.vy * (pod.chute ? 1.9 : 0.04)) * dt;
  if (pod.chute) pod.vy = Math.max(pod.vy, -6.5);
  pod.x += pod.vx * dt; pod.y += pod.vy * dt; pod.z += pod.vz * dt;
  if (pod.y <= ground + 1) { pod.y = ground + 1; pod.landed = true; }
}

// Score a landed pod against its station target ring.
export function scorePod(pod, station, targetRadius) {
  const miss = Math.hypot(pod.x - station.x, pod.z - station.z);
  pod.missMetres = Math.round(miss);
  if (miss > targetRadius * 2.6) return { points: 0, label: `Lost in the snow, ${pod.missMetres} m out` };
  if (miss > targetRadius) return { points: 250, label: `Recovered by sledge, ${pod.missMetres} m out` };
  const points = Math.round(1000 + 600 * (1 - miss / targetRadius));
  const label = miss < targetRadius * 0.22 ? `Dead centre at ${station.name}!`
    : miss < targetRadius * 0.6 ? `Inside the ring at ${station.name}`
    : `Just inside the ring at ${station.name}`;
  return { points, label };
}
