// Synthesized sound only — no audio files. A puttering radial engine and
// slipstream wind follow throttle and airspeed; chimes, horns, thumps and
// a quiet aurora pad for the menus are all built from oscillators/noise.
let ctx = null, master = null, engineOsc = null, engineGain = null;
let windSource = null, windGain = null, padTimer = 0;
export let muted = false;

function ensureContext() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
  // Engine: two detuned saws through a lowpass, pitch set per frame.
  const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 420;
  engineGain = ctx.createGain(); engineGain.gain.value = 0;
  engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 55;
  const sub = ctx.createOscillator(); sub.type = 'square'; sub.frequency.value = 28;
  const subGain = ctx.createGain(); subGain.gain.value = 0.5;
  engineOsc.connect(filter); sub.connect(subGain); subGain.connect(filter);
  filter.connect(engineGain); engineGain.connect(master);
  engineOsc.start(); sub.start(); engineOsc._sub = sub;
  // Wind: looped filtered noise.
  const len = ctx.sampleRate * 2, buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  windSource = ctx.createBufferSource(); windSource.buffer = buffer; windSource.loop = true;
  const band = ctx.createBiquadFilter(); band.type = 'bandpass'; band.frequency.value = 700; band.Q.value = 0.6;
  windGain = ctx.createGain(); windGain.gain.value = 0;
  windSource.connect(band); band.connect(windGain); windGain.connect(master);
  windSource.start();
  return true;
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.8;
  return muted;
}

// Called every frame while flying; silent until a user gesture unlocks audio.
export function updateEngineSound(throttle, speed, airborne, dt) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const rpm = 48 + throttle * 95 + speed * 0.35;
  engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
  engineOsc._sub.frequency.setTargetAtTime(rpm / 2, t, 0.08);
  engineGain.gain.setTargetAtTime(0.015 + throttle * 0.075, t, 0.1);
  windGain.gain.setTargetAtTime(airborne ? Math.min(0.16, speed * 0.0019) : speed * 0.0006, t, 0.15);
  padTimer -= dt;
}

function tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
  if (!ensureContext() || muted) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(vol, t + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain); gain.connect(master); osc.start(t); osc.stop(t + dur + 0.05);
}

export const uiClick = () => tone(660, 0.09, 'triangle', 0.10);
export const podReleased = () => tone(920, 0.7, 'sine', 0.10, 340);          // falling whistle
export const chutePop = () => tone(220, 0.16, 'triangle', 0.14, 130);
export const deliveryChime = (bullseye) => {                                  // brighter for centre hits
  tone(784, 0.5, 'sine', 0.16); tone(1175, 0.65, 'sine', 0.14, null, 0.09);
  if (bullseye) tone(1568, 0.9, 'sine', 0.13, null, 0.18);
};
export const deliveryMiss = () => tone(311, 0.55, 'triangle', 0.13, 233);
export const stallHorn = () => { tone(440, 0.22, 'square', 0.05); tone(440, 0.22, 'square', 0.05, null, 0.3); };
export const touchdownThump = (hard) => tone(hard ? 70 : 95, hard ? 0.5 : 0.3, 'sine', hard ? 0.3 : 0.18, 45);
export const takeoffChime = () => { tone(523, 0.4, 'triangle', 0.1); tone(784, 0.55, 'triangle', 0.1, null, 0.1); };

export function crashNoise() {
  if (!ensureContext() || muted) return;
  const len = ctx.sampleRate * 0.9, buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buffer;
  const low = ctx.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 500;
  const gain = ctx.createGain(); gain.gain.value = 0.5;
  src.connect(low); low.connect(gain); gain.connect(master); src.start();
  tone(90, 1.1, 'sine', 0.3, 38);
}

// Slow aurora pad on menus: two soft chords alternating every few seconds.
export function menuPad(dt) {
  if (!ctx || muted) return;
  padTimer -= dt;
  if (padTimer > 0) return;
  padTimer = 4.2;
  const chord = Math.random() > 0.5 ? [220, 277, 330] : [196, 247, 294];
  for (const f of chord) tone(f, 4.4, 'sine', 0.035);
}
export const unlockAudio = () => ensureContext();
