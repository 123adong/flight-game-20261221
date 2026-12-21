// Frostline Medic — mission board data.
// Six medicine runs out of Kestrel Ice Strip, one free-flight sandbox,
// three pilot grades, and the light of six different polar hours.
// Every station, cargo and callsign below is invented for this game.

// The ice stations scattered along the glacier canyon. Coordinates are
// metres east (x) and north (z) of the home strip; `pad` is the flat
// snow apron height the terrain is levelled to around each camp.
export const STATIONS = {
  kestrel:  { name: 'Kestrel Ice Strip', short: 'KESTREL', x: 0,     z: 0,     pad: 0,  huts: 5, tint: '#e4572e' },
  rookery:  { name: 'Rookery Camp',      short: 'ROOKERY', x: 330,   z: 1850,  pad: 4,  huts: 3, tint: '#f2a03d' },
  sastrugi: { name: 'Sastrugi Post',     short: 'SASTRUGI',x: 470,   z: 3450,  pad: 8,  huts: 4, tint: '#39c2a5' },
  crevasse: { name: 'Crevasse Watch',    short: 'CREVASSE',x: -330,  z: -1750, pad: 3,  huts: 3, tint: '#5aa9e6' },
  aurora:   { name: 'Aurora Observatory',short: 'AURORA',  x: 300,   z: 5350,  pad: 14, huts: 4, tint: '#9b7ede' },
  meltwater:{ name: 'Meltwater Hut',     short: 'MELTWATER',x: -520, z: -3450, pad: 6,  huts: 2, tint: '#e6c85a' },
  terminus: { name: 'Terminus Depot',    short: 'TERMINUS',x: -60,   z: 7150,  pad: 20, huts: 6, tint: '#e4572e' },
  blueice:  { name: 'Blue Ice Drill Site',short:'BLUE ICE',x: 620,   z: -5400, pad: 10, huts: 3, tint: '#39c2a5' },
};

// Light palettes, one per polar hour. The renderer lerps nothing between
// them: each mission is a single held moment of arctic light.
export const SKIES = {
  auroraNight: { label: 'Aurora night', top:'#04101f', mid:'#0a2440', horizon:'#17506b', fog:'#123a52',
    snow:'#a9c9de', ice:'#84bcd8', rock:'#33475e', pine:'#12352e', sun:'#eaf4ff', sunY:0.16, aurora:1, stars:1, lamp:1 },
  firstLight: { label: 'First light', top:'#274b73', mid:'#5d84a8', horizon:'#f4b183', fog:'#9db4c6',
    snow:'#eef4fa', ice:'#9fd0e8', rock:'#5b6a7a', pine:'#1d463a', sun:'#ffd9a0', sunY:0.30, aurora:0.25, stars:0.25, lamp:0.7 },
  blueDay: { label: 'Blue day', top:'#2f6fb4', mid:'#6fa8d8', horizon:'#cfe8f7', fog:'#bcd9ee',
    snow:'#ffffff', ice:'#a8dcf2', rock:'#6b7c8c', pine:'#20503f', sun:'#fff6da', sunY:0.55, aurora:0, stars:0, lamp:0.15 },
  longDusk: { label: 'Long dusk', top:'#1d2a52', mid:'#4a4a7d', horizon:'#ef8f6b', fog:'#7d7ba3',
    snow:'#d9dceF', ice:'#7fb2d9', rock:'#454e66', pine:'#17382f', sun:'#ffb27d', sunY:0.22, aurora:0.45, stars:0.5, lamp:0.9 },
  stormGrey: { label: 'Storm grey', top:'#3c4a57', mid:'#647482', horizon:'#aebec9', fog:'#93a7b5',
    snow:'#e8eef2', ice:'#93c3d9', rock:'#525f6b', pine:'#24443a', sun:'#e8eef2', sunY:0.42, aurora:0, stars:0, lamp:0.5 },
  midnightSun: { label: 'Midnight sun', top:'#35608f', mid:'#7d9fc0', horizon:'#f7cf9a', fog:'#c3d2de',
    snow:'#fbf3e6', ice:'#a5d6ea', rock:'#67788a', pine:'#1f4c3c', sun:'#ffe3ae', sunY:0.36, aurora:0.1, stars:0.1, lamp:0.3 },
};

// A mission is an ordered list of drop stations, then home to land.
// `cargo` is what the pod carries, `wind` the crosswind in knots,
// `fuel` the litres aboard, `par` the target time in seconds.
export const MISSIONS = [
  { id:'first-call', title:'First Call', sky:'firstLight', drops:['rookery'],
    cargo:'Antibiotics for a feverish cook', wind:4, fuel:150, par:150,
    brief:'One pod, one camp, home for breakfast. Learn the canyon.' },
  { id:'two-camps', title:'Two Camps Waiting', sky:'blueDay', drops:['crevasse','rookery'],
    cargo:'Insulin, south then north', wind:7, fuel:170, par:240,
    brief:'A southbound drop, a turn in the narrows, then north again.' },
  { id:'aurora-run', title:'Aurora Observatory Run', sky:'auroraNight', drops:['sastrugi','aurora'],
    cargo:'Frostbite kits under the lights', wind:6, fuel:190, par:300,
    brief:'Fly the green ribbons. The observatory flare is your beacon.' },
  { id:'meltwater', title:'Meltwater Emergency', sky:'longDusk', drops:['crevasse','meltwater','blueice'],
    cargo:'A surgeon’s pack, three ways', wind:10, fuel:200, par:360,
    brief:'Dusk, a gusting crosswind, and three southern camps.' },
  { id:'terminus', title:'Terminus Lifeline', sky:'midnightSun', drops:['rookery','sastrugi','aurora','terminus'],
    cargo:'Blood plasma to the end of the ice', wind:9, fuel:230, par:430,
    brief:'The whole canyon, northbound, in gold midnight light.' },
  { id:'storm-relief', title:'Storm Relief', sky:'stormGrey', drops:['blueice','crevasse','sastrugi','terminus'],
    cargo:'Everything the depot could spare', wind:15, fuel:240, par:520,
    brief:'Grey sky, hard wind, four drops. For steady hands.' },
  { id:'free-flight', title:'Free Flight — Canyon Patrol', sky:'auroraNight', drops:[],
    cargo:'Empty pod bay, full tank', wind:5, fuel:260, par:0,
    brief:'No cargo, no clock. Chase the aurora, land when you like.' },
];

// Pilot grades scale the drop target, the wind, the fuel and the score.
export const GRADES = [
  { id:'rookie', label:'Rookie', targetScale:1.5, windScale:0.6, fuelScale:1.25, scoreScale:0.8,
    note:'Wide target rings, gentle wind' },
  { id:'bush', label:'Bush Pilot', targetScale:1.0, windScale:1.0, fuelScale:1.0, scoreScale:1.0,
    note:'The standard Frostline contract' },
  { id:'ace', label:'Expedition Ace', targetScale:0.65, windScale:1.5, fuelScale:0.85, scoreScale:1.6,
    note:'Tight rings, hard wind, thin fuel' },
];

export const missionById = (id) => MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
export const gradeById = (id) => GRADES.find((g) => g.id === id) ?? GRADES[1];
