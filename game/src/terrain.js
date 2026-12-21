// The glacier canyon: a winding ice floor between rock walls, built from
// layered sine ridges so it is identical on every load with no asset files.
// The home strip and every station apron are levelled into the heightfield.
import { STATIONS } from './missions.js';

export const HOME_STRIP = { x: 0, z: 0, length: 760, width: 64, heading: 0 };

// Deterministic hash noise in [0,1) for scattering props and tint jitter.
export function hashNoise(a, b) {
  let h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

// The canyon centreline meanders east and west as it runs north.
export function canyonCentreX(z) {
  return 500 * Math.sin(z * 0.00045) + 140 * Math.sin(z * 0.0013 + 1.7);
}

function ridgeNoise(x, z) {
  return Math.sin(x * 0.0016 + z * 0.0009) * 0.55
       + Math.sin(x * 0.0007 - z * 0.0019 + 2.1) * 0.30
       + Math.sin((x + z) * 0.0034) * 0.15;
}

// Raw height before aprons are levelled: flat-ish glacier floor near the
// centreline, walls climbing steeply beyond about 700 m from it, and the
// whole valley rising gently toward both ends so the world feels enclosed.
function rawHeight(x, z) {
  const off = Math.abs(x - canyonCentreX(z));
  const wall = Math.max(0, off - 680);
  let h = Math.pow(wall / 900, 1.55) * 620;
  h += Math.max(0, off - 380) * 0.055;                       // shoulder slope
  h += ridgeNoise(x, z) * (14 + Math.min(150, wall * 0.16)); // crags on the walls
  h += Math.max(0, Math.abs(z) - 8200) * 0.09;               // valley head / tail
  h += Math.sin(x * 0.004 + z * 0.0022) * 2.2;               // sastrugi ripples
  h += Math.max(0, z) * 0.0016;                              // glacier rises north
  return h;
}

const smoothstep = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Levelled height: blend the raw canyon toward each station pad and toward
// the home ice strip (a long rectangle), so landings have somewhere honest.
export function terrainHeight(x, z) {
  let h = rawHeight(x, z);
  for (const s of Object.values(STATIONS)) {
    const d = Math.hypot(x - s.x, z - s.z);
    if (d < 460) h = h + (s.pad - h) * (1 - smoothstep(190, 460, d));
  }
  const dx = Math.abs(x - HOME_STRIP.x), dz = Math.abs(z - HOME_STRIP.z);
  const stripBlend = (1 - smoothstep(HOME_STRIP.width * 1.4, HOME_STRIP.width * 4.2, dx))
                   * (1 - smoothstep(HOME_STRIP.length * 0.52, HOME_STRIP.length * 0.85, dz));
  if (stripBlend > 0) h = h + (0 - h) * stripBlend;
  return h;
}

// Surface kind for colouring: blue glacier ice on the floor, snow on the
// shoulders, bare rock where the walls steepen, dark scree near the tops.
export function surfaceKind(x, z, h) {
  const off = Math.abs(x - canyonCentreX(z));
  const slope = Math.abs(terrainHeight(x + 40, z) - h) + Math.abs(terrainHeight(x, z + 40) - h);
  if (h > 330 || slope > 26) return 'rock';
  if (off < 560 && h < 46) return hashNoise(Math.floor(x / 160), Math.floor(z / 160)) > 0.72 ? 'snow' : 'ice';
  if (slope > 13) return 'scree';
  return 'snow';
}

// Pine stands cling to the lower shoulders. Positions are generated per
// grid cell from the hash, so the forest is endless and free to store.
export function pinesInCell(cellX, cellZ) {
  const trees = [];
  const n = hashNoise(cellX, cellZ);
  if (n < 0.42) return trees;
  const count = 2 + Math.floor(hashNoise(cellZ, cellX * 3) * 5);
  for (let i = 0; i < count; i++) {
    const x = cellX * 300 + hashNoise(cellX * 7 + i, cellZ) * 300;
    const z = cellZ * 300 + hashNoise(cellX, cellZ * 7 + i) * 300;
    const off = Math.abs(x - canyonCentreX(z));
    if (off < 620 || off > 1750) continue;
    const h = terrainHeight(x, z);
    if (h > 210) continue;
    trees.push({ x, z, h, size: 13 + hashNoise(i, cellX + cellZ) * 12 });
  }
  return trees;
}

// Is this point on the home ice strip (with a little margin)?
export function onHomeStrip(x, z) {
  return Math.abs(x - HOME_STRIP.x) < HOME_STRIP.width * 0.62
      && Math.abs(z - HOME_STRIP.z) < HOME_STRIP.length * 0.52;
}
