// Original soundtrack for the promo, synthesized from scratch (no samples, no licensed music).
// Every hit is placed on the same timings as promo/scene.html.
// Usage: node promo/soundtrack.mjs  →  promo/out/soundtrack.wav (48 kHz stereo, 16-bit)
import fs from 'node:fs';
import path from 'node:path';

const SR = 48000;
const DUR = 28;
const N = SR * DUR;
const L = new Float32Array(N), R = new Float32Array(N);       // dry master
const ML = new Float32Array(N), MR = new Float32Array(N);     // music bus (gets ducked by the kick)
const VL = new Float32Array(N), VR = new Float32Array(N);     // reverb send

// ---------- scene timings (mirror promo/scene.html) ----------
const SC = { A: 0, B: 3.4, C: 7.4, D: 13.4, E: 17.6, F: 20.4, G: 23.0 };
const DROP = 5.8;               // "WHAT IF you hadn't?" lands
const BPM = 120, BEAT = 60 / BPM, BAR = BEAT * 4;
const OUTRO = SC.G;             // drums stop, final chord

// ---------- helpers ----------
let seed = 1234567;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
const idx = (t) => Math.round(t * SR);
const pan = (p) => [Math.cos((p + 1) * Math.PI / 4), Math.sin((p + 1) * Math.PI / 4)];
function put(bufL, bufR, i, v, p = 0) { if (i < 0 || i >= N) return; const [a, b] = pan(p); bufL[i] += v * a; bufR[i] += v * b; }

// Chamberlin state-variable filter
function svf() { let lo = 0, bp = 0; return (x, fc, q = 0.7) => { const f = 2 * Math.sin(Math.PI * Math.min(fc, SR / 6) / SR); const hp = x - lo - q * bp; bp += f * hp; lo += f * bp; return { lo, bp, hp }; }; }

// ---------- instruments ----------
function kick(t0, amp = 0.9, len = 0.42) {
  const n = idx(len); let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = 44 + 120 * Math.exp(-t / 0.045);
    ph += 2 * Math.PI * f / SR;
    const env = Math.exp(-t / (len * 0.38));
    const click = i < 90 ? rnd() * 0.35 * (1 - i / 90) : 0;
    put(L, R, idx(t0) + i, (Math.sin(ph) * env + click) * amp);
  }
}
function hat(t0, amp = 0.12, p = 0.25, len = 0.05) {
  const f = svf(); const n = idx(len);
  for (let i = 0; i < n; i++) { const { hp } = f(rnd(), 7000, 0.5); put(L, R, idx(t0) + i, hp * Math.exp(-i / SR / (len * 0.3)) * amp, p); }
}
function clap(t0, amp = 0.32) {
  const f = svf(); const n = idx(0.25);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const bursts = t < 0.03 ? (Math.floor(t / 0.01) % 2 === 0 ? 1 : 0.3) : 1;
    const { bp } = f(rnd(), 1400, 0.9);
    const v = bp * bursts * Math.exp(-t / 0.07) * amp;
    put(L, R, idx(t0) + i, v); put(VL, VR, idx(t0) + i, v * 0.5);
  }
}
function tone(t0, freq, len, { amp = 0.2, p = 0, decay = 0.4, attack = 0.004, harm = 0.25, send = 0.4, bus = 'dry', glide = 0 } = {}) {
  const n = idx(len); let ph = 0, ph2 = 0;
  const [bl, br] = bus === 'music' ? [ML, MR] : [L, R];
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = freq * Math.pow(2, glide * t / len);
    ph += 2 * Math.PI * f / SR; ph2 += 2 * Math.PI * f * 3 / SR;
    const env = Math.min(1, t / attack) * Math.exp(-t / decay) * (i > n - 200 ? (n - i) / 200 : 1);
    const v = (Math.sin(ph) + harm * Math.sin(ph2) * Math.exp(-t / (decay * 0.3))) * env * amp;
    put(bl, br, idx(t0) + i, v, p); put(VL, VR, idx(t0) + i, v * send, p);
  }
}
// detuned saw stack through a low-pass, for the pad and bass
function sawVoice(t0, freq, len, { amp = 0.05, cutoff = 900, cutoffEnd, attack = 0.6, release = 0.8, detune = 0.006, p = 0, send = 0.6, q = 0.4 } = {}) {
  const n = idx(len + release); const f1 = svf(), f2 = svf();
  const phs = [0, 0, 0];
  const dets = [1 - detune, 1, 1 + detune];
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let s = 0;
    for (let k = 0; k < 3; k++) { phs[k] = (phs[k] + freq * dets[k] / SR) % 1; s += phs[k] * 2 - 1; }
    s /= 3;
    const fc = cutoffEnd ? cutoff + (cutoffEnd - cutoff) * Math.min(1, t / len) : cutoff;
    const y = f2(f1(s, fc, q).lo, fc, q).lo;
    const env = Math.min(1, t / attack) * (t > len ? Math.exp(-(t - len) / (release * 0.35)) : 1);
    put(ML, MR, idx(t0) + i, y * env * amp, p); put(VL, VR, idx(t0) + i, y * env * amp * send, p);
  }
}
function noiseSweep(t0, len, { from = 300, to = 6000, amp = 0.25, q = 0.6, shape = 'hann', p0 = -0.6, p1 = 0.6, send = 0.3 } = {}) {
  const f = svf(); const n = idx(len);
  for (let i = 0; i < n; i++) {
    const k = i / n;
    const fc = from * Math.pow(to / from, k);
    const { bp } = f(rnd(), fc, q);
    const env = shape === 'rise' ? Math.pow(k, 2.2) : Math.sin(Math.PI * k) ** 2;
    const v = bp * env * amp;
    put(L, R, idx(t0) + i, v, p0 + (p1 - p0) * k); put(VL, VR, idx(t0) + i, v * send);
  }
}
const whoosh = (tCut, amp = 0.22) => noiseSweep(tCut - 0.32, 0.55, { from: 400, to: 5000, amp, q: 0.5 });
function impact(t0, amp = 1) {
  kick(t0, 1.0 * amp, 0.7);
  tone(t0, 41.2, 1.8, { amp: 0.45 * amp, decay: 0.7, harm: 0, send: 0.1 });       // sub E1
  const f = svf(); const n = idx(1.2);
  for (let i = 0; i < n; i++) { const t = i / SR; const { lo } = f(rnd(), 2400 * Math.exp(-t / 0.3) + 120, 0.6); const v = lo * Math.exp(-t / 0.28) * 0.5 * amp; put(L, R, idx(t0) + i, v, rnd() * 0.3); put(VL, VR, idx(t0) + i, v * 0.8); }
}
const click = (t0, amp = 0.09, p = 0) => { const f = svf(); for (let i = 0; i < idx(0.018); i++) { const { bp } = f(rnd(), 3200, 0.5); put(L, R, idx(t0) + i, bp * Math.exp(-i / SR / 0.004) * amp, p); } };
const pop = (t0, freq = 880, amp = 0.22, p = 0) => tone(t0, freq, 0.35, { amp, decay: 0.09, glide: 0.6, harm: 0.1, send: 0.35, p });

// ---------- arrangement ----------
// A minor: Am – F – C – G, two bars each before the drop's 4-chord loop
const CH = { Am: [57, 60, 64], F: [53, 57, 60], C: [55, 60, 64], G: [55, 59, 62] };
const ROOT = { Am: 45, F: 41, C: 48, G: 43 };
const LOOP = ['Am', 'F', 'C', 'G'];

// intro bed: dark filtered Am that opens up toward the drop
for (const m of CH.Am) sawVoice(0, midi(m - 12), DROP - 0.1, { amp: 0.08, cutoff: 260, cutoffEnd: 1500, attack: 1.4, release: 0.3, p: (m % 3 - 1) * 0.5 });
sawVoice(0, midi(33), DROP - 0.1, { amp: 0.07, cutoff: 160, attack: 1.0, release: 0.2, detune: 0.002, send: 0 });

// logo build (scene A)
tone(0.15, midi(69), 0.8, { amp: 0.06, decay: 0.3, send: 0.6, p: -0.4 });           // trunk starts
pop(0.62, midi(81), 0.2);                                                             // decision node pops
[0.78, 0.9, 1.0].forEach((t, i) => tone(t, midi([76, 79, 84][i]), 1.2, { amp: 0.07, decay: 0.5, send: 0.8, p: [-0.5, 0, 0.5][i] })); // branches split
tone(1.47, midi(88), 2.2, { amp: 0.11, decay: 0.9, harm: 0.4, send: 0.9, p: 0.5 });   // orange end dot: bell
kick(1.42, 0.55, 0.5);                                                                // wordmark lands
noiseSweep(2.2, 0.8, { from: 2000, to: 9000, amp: 0.05, p0: 0.3, p1: -0.3 });         // tagline shimmer
whoosh(SC.B);

// hook (scene B)
tone(3.58, midi(57), 1.4, { amp: 0.22, decay: 0.6, harm: 0.35, send: 0.5 });          // "You held."
tone(4.38, midi(64), 1.6, { amp: 0.2, decay: 0.9, glide: -1.0, harm: 0.2, send: 0.6 }); // "It fell 26%." pitch falls
noiseSweep(4.55, DROP - 4.55, { from: 200, to: 9000, amp: 0.22, shape: 'rise', q: 0.35 }); // riser into the drop
tone(4.55, 180, DROP - 4.55, { amp: 0.05, decay: 99, glide: 2.4, harm: 0, send: 0.4 });
impact(DROP);

// groove from the drop to the end card
const kicks = [];
for (let b = 0, t = DROP; t < OUTRO - 0.01; b++, t = DROP + b * BEAT) {
  const bar = Math.floor(b / 4), beat = b % 4;
  const breakdown = t >= SC.E - BAR / 2 && t < SC.E;                 // short breath before the themes scene
  if (b > 0 && !breakdown) { kick(t, 0.62); kicks.push(t); }
  if (!breakdown) hat(t + BEAT / 2, 0.11, 0.3);
  if (t > SC.C && !breakdown) hat(t + BEAT * 0.25, 0.04, -0.3), hat(t + BEAT * 0.75, 0.05, -0.3);
  if ((beat === 1 || beat === 3) && t > SC.C - 0.1 && !breakdown) clap(t);
  if (beat === 0) {
    const ch = LOOP[bar % 4];
    const len = Math.min(BAR, OUTRO - t);
    for (const m of CH[ch]) sawVoice(t, midi(m), len - 0.05, { amp: 0.042, cutoff: 1300, attack: 0.25, release: 0.5, p: (m % 3 - 1) * 0.6 });
    for (let e = 0; e < 8 && t + e * BEAT / 2 < OUTRO - 0.05; e++) {                              // eighth-note bass
      const tt = t + e * BEAT / 2;
      if (tt >= SC.E - BAR / 2 && tt < SC.E) continue;
      sawVoice(tt, midi(ROOT[ch] - 12 + (e === 7 ? 12 : 0)), BEAT / 2 - 0.06, { amp: 0.085, cutoff: 520, attack: 0.004, release: 0.04, detune: 0.003, send: 0, q: 0.6 });
    }
  }
}

// scene C: replay ticks, chips
whoosh(SC.C);
for (let t = SC.C + 0.6; t < SC.C + 0.6 + 150 / 30; t += 0.1) click(t, 0.035 + 0.02 * ((t * 10) % 2 < 1 ? 1 : 0), 0.4);
pop(SC.C + 2.6, midi(76), 0.24, 0.5);    // "Sell 60%"
pop(SC.C + 4.3, midi(81), 0.24, 0.6);    // "Buy back 100%"

// scene D: question swaps + branches resolve upward (A minor pentatonic)
whoosh(SC.D);
for (let k = 1; k < 5; k++) click(SC.D + 0.2 + k * 0.68, 0.07, -0.2);
pop(SC.D + 0.8, midi(69), 0.2);                                             // decision node
const PENTA = [69, 72, 74, 76, 79, 81];
for (let i = 0; i < 6; i++) tone(SC.D + 1.0 + i * 0.16 + 0.9, midi(PENTA[5 - i] + 12), 1.0, { amp: 0.075, decay: 0.35, send: 0.7, p: 0.6 - i * 0.2 });

// scene E: themes wipe
noiseSweep(SC.E - 0.5, 0.5, { from: 150, to: 2500, amp: 0.12, shape: 'rise' });
impact(SC.E, 0.55);
noiseSweep(SC.E + 1.0, 0.9, { from: 600, to: 7000, amp: 0.14, p0: -0.8, p1: 0.8 });   // dark → paper

// scene F: wallet
whoosh(SC.F);
for (let i = 0; i < 4; i++) tone(SC.F + 0.35 + i * 0.09, midi([76, 79, 83, 88][i]), 0.5, { amp: 0.05, decay: 0.2, send: 0.7, p: -0.5 + i * 0.3 });

// scene G: end card
noiseSweep(SC.G - 1.2, 1.2, { from: 200, to: 10000, amp: 0.2, shape: 'rise', q: 0.35 });
impact(SC.G, 1);
for (const m of [45, 57, 60, 64, 69, 72]) sawVoice(SC.G, midi(m), 3.6, { amp: 0.035, cutoff: 2200, cutoffEnd: 500, attack: 0.02, release: 1.3, p: (m % 5 - 2) * 0.3, send: 0.9 });
tone(SC.G + 0.36, midi(88), 3.0, { amp: 0.1, decay: 1.2, harm: 0.4, send: 0.9, p: 0.4 });    // "if?" bell
for (let c = 0; c < 22; c++) click(SC.G + 1.0 + c / 22, 0.07 + 0.03 * ((c * 7) % 3) / 2, (c / 22 - 0.5) * 0.6);   // URL typing
noiseSweep(SC.G + 2.0, 0.7, { from: 3000, to: 12000, amp: 0.06, p0: -0.5, p1: 0.5 });          // underline
tone(SC.G + 2.05, midi(93), 2.0, { amp: 0.05, decay: 0.8, send: 1 });

// ---------- mix ----------
// sidechain the music bus to the kick for the pumping feel
for (let i = 0; i < N; i++) {
  const t = i / SR;
  let duck = 1;
  for (let k = kicks.length - 1; k >= 0; k--) { const d = t - kicks[k]; if (d >= 0) { duck = 1 - 0.55 * Math.exp(-d / 0.11); break; } }
  L[i] += ML[i] * duck; R[i] += MR[i] * duck;
}
// Schroeder reverb on the send bus
function reverb(inp, combs, aps) {
  const out = new Float32Array(N);
  for (const [d, g] of combs) { const buf = new Float32Array(d); let j = 0, lp = 0; for (let i = 0; i < N; i++) { const y = buf[j]; lp = y * 0.7 + lp * 0.3; buf[j] = inp[i] + lp * g; j = (j + 1) % d; out[i] += y; } }
  for (const [d, g] of aps) { const buf = new Float32Array(d); let j = 0; for (let i = 0; i < N; i++) { const b = buf[j]; const y = -out[i] * g + b; buf[j] = out[i] + b * g; j = (j + 1) % d; out[i] = y; } }
  return out;
}
const s = SR / 44100;
const RL = reverb(VL, [[1557, .84], [1617, .84], [1491, .84], [1422, .84]].map(([d, g]) => [Math.round(d * s), g]), [[225, .5], [556, .5]].map(([d, g]) => [Math.round(d * s), g]));
const RR = reverb(VR, [[1580, .84], [1640, .84], [1514, .84], [1445, .84]].map(([d, g]) => [Math.round(d * s), g]), [[248, .5], [579, .5]].map(([d, g]) => [Math.round(d * s), g]));
for (let i = 0; i < N; i++) { L[i] += RL[i] * 0.22; R[i] += RR[i] * 0.22; }

// gentle bus compression via soft clip, fades, normalize to -1 dBFS
let peak = 0;
for (let i = 0; i < N; i++) {
  const t = i / SR;
  const fade = Math.min(1, t / 0.05) * Math.min(1, (DUR - t) / 1.2);
  L[i] = Math.tanh(L[i] * 1.2) * fade; R[i] = Math.tanh(R[i] * 1.2) * fade;
  peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
}
const g = 0.89 / peak;

// ---------- write WAV ----------
const data = Buffer.alloc(N * 4);
for (let i = 0; i < N; i++) {
  data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * g)) * 32767), i * 4);
  data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * g)) * 32767), i * 4 + 2);
}
const h = Buffer.alloc(44);
h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(SR, 24);
h.writeUInt32LE(SR * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
const out = path.resolve('promo/out/soundtrack.wav');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.concat([h, data]));
console.log('wrote', out);
