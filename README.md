# Frostline Medic — Ice Station Rescue

[![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![Rank](https://make.fun/badge/best-flight-game-20261220-1200/123adong/flight-game-20261221/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard)
[![Reward](https://make.fun/badge/best-flight-game-20261220-1200/123adong/flight-game-20261221/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)

You fly the **Ptarmigan**, a ski-equipped bush plane in orange and cream,
on the Frostline medicine rounds: up a glacier canyon under the aurora,
past pine shoulders and rock walls, to ice stations that can only be
reached by air. There is nowhere to land at the camps — you **drop the
medicine pods** into the flare rings, leading the target as the pod arcs
and its orange chute pops, then bring her home to the Kestrel ice strip
and grease the skis down between the amber edge lights.

## Play

Open `game/index.html` in a desktop browser (fully offline, no build
step), or run `node serve.ts` and open the printed address.

- **Shift / Ctrl** (or **+ / −**, mouse wheel) throttle · **↑ / W · ↓ / S**
  climb / descend · **← → / A D** bank to turn · **Q / E** rudder and ski
  steering
- **F** drop a medicine pod · **Space** air brake · **C** chase ⇄ cockpit
  camera · **H** help · **R** restart · **Esc** pause · **M** mute
- **Mouse** hold to steer gently, click mission cards and menus

## What's inside

- **6 medicine missions + a free-flight patrol** — First Call, Two Camps
  Waiting, Aurora Observatory Run, Meltwater Emergency, Terminus
  Lifeline and Storm Relief — each with its own cargo, polar light
  (aurora night, first light, blue day, long dusk, storm grey, midnight
  sun), crosswind, fuel load, par time and 1–4 pod drops, plus 3 pilot
  grades (Rookie / Bush Pilot / Expedition Ace) that change target-ring
  size, wind, fuel and score multiplier. Two spare pods ride along: a
  pod lost in the snow means a go-around, not a failed mission.
- **A real flight model:** throttle against drag and gravity, banked
  coordinated turns, control authority that fades with airspeed, a stall
  with buffet, horn and nose-drop, gusting crosswind drift, finite fuel
  with a dead-engine glide, bounces, hull damage, and graded ski
  landings ("A feather on the ice" to "Down, somehow") judged on sink
  rate, alignment and bank.
- **Scoring with decisions:** up to 1,600 per pod (1,000 in the ring plus
  up to 600 for dead centre), 250 for a sledge-recovered near miss,
  landing grade up to 2,000, time-under-par and fuel-remaining bonuses,
  gold/silver/bronze medals and per-mission best scores in localStorage.
- **A hand-rolled 3D glacier canyon on canvas 2D** (no libraries, no
  assets): flat-shaded ice floor and rock walls with distance fog, aurora
  ribbons and stars, pine forests with snow caps, eight station camps
  with lit windows and blinking radio masts, flare-smoke columns over the
  active drop ring, and the home ice strip with centreline, threshold
  bars, edge lights and a streaming windsock.
- **The Ptarmigan herself** is built from shaded polygons — tapered
  fuselage, high dihedral wing with orange tips, struts, skis with
  upturned toes, spinning prop disc, navigation lights and tail strobe —
  seen from a banking chase camera or a **cockpit with six lit gauges**
  (knots, horizon, feet, heading, climb, fuel), yoke and throttle
  quadrant.
- **A full instrument HUD:** speed and altitude tapes with AGL readout,
  compass ribbon with a gold guidance bug, objective pill, glacier
  minimap, throttle/fuel bars, stall/terrain/fuel warnings, delivery
  flashes and a coach who hints contextually ("Fast for a drop —
  throttle back…").
- **Synthesized sound only:** a puttering radial engine and slipstream
  wind that follow throttle and airspeed, the falling whistle and chute
  pop of a pod, delivery chimes that ring higher for dead-centre drops,
  stall horn, touchdown thump, crash noise and a quiet aurora pad on the
  menus. All mutable with **M**.

Every name, camp, cargo and pixel is original to this game. No
libraries, no network requests, no external assets.

## Layout

- `game/` — the static game (`index.html` + `src/` ES modules:
  `missions.js` missions/grades/skies, `terrain.js` glacier-canyon
  heightfield, `physics.js` flight model, pods and landing judgement,
  `scenery.js` 3D projection and scenery, `instruments.js` HUD, cockpit
  and screens, `sound.js` WebAudio synthesis, `main.js` controller and
  screenshot staging).
- `main.ts` — copies `game/` + `screenshots/` to `/output` (or
  `MAKEFUN_OUTPUT_DIR`) and writes `dossier.json` via
  `vendor/makefun-game.ts`.
- `serve.ts` — tiny local static server for `game/`.
- `screenshots/` — four real renders (`?shot=chase|title|cockpit|landing`
  staging): aurora pod-drop in chase view, the mission board, cockpit
  gauges on final, and the approach to the Kestrel ice strip.
