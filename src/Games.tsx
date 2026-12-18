// MRKT NFT v69 Games: loaded only when the Games tab opens (keeps the app light)
import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { TI, TonIcon, SafePic, fmtTon, commentPayload } from './App';

// ================= Games hub (Portals-style) + Crash + 10 server-side games =================
const CRASH_GROWTH = 0.00006; // must match api/crash.js
const CRASH_MAX = 127; // must match api/crash.js
const CRASH_MIN_BET = 0.01; // must match api/crash.js
// Load test: only these Telegram user IDs see the button. Simulated players live only in that phone's app — nothing goes to the server, other players never see them.
const LOAD_TEST_IDS = [8410951796];
const SIM_FIRST = ['Alex','Max','Leo','Mia','Emma','Noah','Liam','Sofia','Daniel','Arman','Sara','Reza','Ali','Nika','Omid','Dima','Ivan','Olga','Kate','Lucas','Mateo','Yuki','Kenji','Ahmed','Omar','Lina','Zara','Ethan','Adam','Elif','Mehmet','Anna','Pavel','Artem','Milan','Hugo','Nina','Tara','Kian','Sam'];
const SIM_LAST = ['', '', '', ' K.', ' M.', ' R.', ' S.', ' T.', ' 💎', ' ✨', '_ton', '777', '.eth', ' 🐸', ' V.', ' A.'];
const simName = () => SIM_FIRST[Math.floor(Math.random() * SIM_FIRST.length)] + SIM_LAST[Math.floor(Math.random() * SIM_LAST.length)];
// Profile pictures for the simulated players: drawn on the phone (no downloads, no cost)
const SIM_AV_BG = [['#ff9a8b','#ff6a88'],['#a1c4fd','#5b8def'],['#84fab0','#2bb673'],['#fbc2eb','#a66bff'],['#fddb92','#f5a623'],['#89f7fe','#2e9cf0'],['#f6d365','#fda085'],['#c2e9fb','#6a8dff'],['#d4fc79','#61c26b'],['#ffecd2','#fc9f7c'],['#e0c3fc','#8e6bff'],['#43e97b','#1fb5a3'],['#30cfd0','#33508a'],['#ff758c','#c2185b'],['#5ee7df','#5b7cfa'],['#434343','#1a1a1a']];
const SIM_AV_EMO = ['🐸','🐱','🦊','🐼','🐻','🐯','🐵','🐶','🐰','🐨','🦁','🐧','🐙','🦄','🐲','👽','🤖','😎','🥷','🧑‍🚀','💎','🔥','🍀','⚡️','🌙','🎩','👑','🐳','🦋','🍕'];
const simAv = () => { const r = Math.random(); return { g: Math.floor(Math.random() * SIM_AV_BG.length), e: r < 0.62 ? SIM_AV_EMO[Math.floor(Math.random() * SIM_AV_EMO.length)] : '' }; };
const SimPic = ({ b, s }: { b: any; s: number }) => {
  const [c1, c2] = SIM_AV_BG[(b.av?.g || 0) % SIM_AV_BG.length];
  return <div className="rounded-full shrink-0 flex items-center justify-center overflow-hidden" style={{ width: s, height: s, background: `linear-gradient(135deg, ${c1}, ${c2})`, fontSize: b.av?.e ? s * 0.58 : s * 0.46, lineHeight: 1 }}>
    {b.av?.e ? <span>{b.av.e}</span> : <span className="font-extrabold text-white" style={{ textShadow: '0 1px 2px rgba(0,0,0,.25)' }}>{(b.name || 'P').charAt(0)}</span>}
  </div>;
};
const CRASH_LIST_MAX = 100; // rows drawn in the players list (biggest bets first); the header still shows the full count

// moving night sky behind the Crash plane
const hillY = (x: number, sd: number) => Math.sin(x * 0.011 + sd) * 0.5 + Math.sin(x * 0.027 + sd * 2.3) * 0.3 + Math.sin(x * 0.061 + sd * 5.1) * 0.2;
const wrap = (v: number, n: number) => ((v % n) + n) % n;
let skyCache: { W: number; H: number; c: HTMLCanvasElement } | null = null;
function drawCrashSky(g: CanvasRenderingContext2D, W: number, H: number, off: number) {
  // the still part of the sky is painted once and reused every frame (much less work per frame)
  if (!skyCache || skyCache.W !== W || skyCache.H !== H) {
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W)); c.height = Math.max(1, Math.round(H));
    const s = c.getContext('2d')!;
    const sky = s.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#0a1330'); sky.addColorStop(0.6, '#152a5e'); sky.addColorStop(1, '#24407e');
    s.fillStyle = sky; s.fillRect(0, 0, W, H);
    const glow = s.createRadialGradient(W * 0.82, H * 0.95, 0, W * 0.82, H * 0.95, H * 0.9); glow.addColorStop(0, 'rgba(120,180,255,.22)'); glow.addColorStop(1, 'rgba(120,180,255,0)');
    s.fillStyle = glow; s.fillRect(0, 0, W, H);
    skyCache = { W, H, c };
  }
  g.drawImage(skyCache.c, 0, 0, W, H);
  for (let i = 0; i < 38; i++) {
    const x = wrap(i * 97.3 - off * 0.05, W), y = (i * 53.7) % (H * 0.6);
    g.fillStyle = `rgba(255,255,255,${0.25 + ((i * 7) % 5) / 8})`; g.fillRect(x, y, i % 4 ? 1.2 : 2, i % 4 ? 1.2 : 2);
  }
  const layer = (color: string, base: number, amp: number, speed: number, sd: number) => {
    g.fillStyle = color; g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W + 12; x += 12) g.lineTo(x, base - amp * (0.5 + 0.5 * hillY(x + off * speed, sd)));
    g.lineTo(W, H); g.closePath(); g.fill();
  };
  layer('#1d3168', H * 0.72, H * 0.2, 0.12, 1.7);
  for (let i = 0; i < 6; i++) {
    const cx = wrap(i * 173 - off * 0.55, W + 180) - 90, cy = 26 + ((i * 47) % (H * 0.45));
    g.fillStyle = 'rgba(200,220,255,.07)';
    [[0, 0, 22], [22, 4, 16], [-20, 5, 15], [8, -10, 15]].forEach(([dx, dy, r]) => { g.beginPath(); g.arc(cx + dx, cy + dy, r, 0, Math.PI * 2); g.fill(); });
  }
  layer('#15264f', H * 0.86, H * 0.1, 0.35, 4.2);
  g.save(); g.setLineDash([3, 9]); g.lineDashOffset = off * 0.8; g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1.5;
  [0.3, 0.58].forEach(k => { g.beginPath(); g.moveTo(0, H * k); g.lineTo(W, H * k); g.stroke(); }); g.restore();
  layer('#0e1a3d', H - 4, 9, 0.9, 7.7);
}

const postApi = (url: string) => async (action: string, extra: any = {}) => {
  const initData = (window as any).Telegram?.WebApp?.initData || '';
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, initData, ...extra }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || 'Connection problem, try again');
  return j;
};
const crashApi = postApi('/api/crash');
const gamesApi = postApi('/api/games');
const fmtX = (m: number) => (m >= 100 ? m.toFixed(0) : m.toFixed(2)) + 'x';
const crashColor = (m: number) => (m < 1.5 ? '#ff5b5b' : m < 2 ? '#f5a623' : m < 10 ? '#3ddc84' : '#ffd23f');
const haptic = (t: 'light' | 'medium' | 'heavy' | 'success' | 'error') => {
  const h = (window as any).Telegram?.WebApp?.HapticFeedback;
  try { if (t === 'success' || t === 'error') h?.notificationOccurred(t); else h?.impactOccurred(t); } catch (_) {}
};
const WHEEL_SEGS = [0, 1.5, 0, 1.2, 0, 2, 0, 1.5, 0, 3, 0, 1.2, 0, 1.5, 0, 4.6, 0, 1.2, 0, 1.5]; // must match api/games.js
const PLINKO_MULTS = [22, 5, 2, 1.4, 0.6, 0.3, 0.6, 1.4, 2, 5, 22];
const PLAYER_COLORS = ['#3d8bff', '#ff5b8a', '#ffd23f', '#3ddc84', '#b06bff', '#ff8a3d', '#2ee6d6', '#ff5b5b', '#9fd356', '#f7a1ff'];

// ---- Sound: made in the browser with Web Audio (no files to load) ----
const sfx = (() => {
  let ac: AudioContext | null = null;
  let eng: any = null;
  const isOn = () => { try { return localStorage.getItem('mrkt_sound') !== 'off'; } catch { return true; } };
  const ctx = () => {
    if (!ac) { const A = (window as any).AudioContext || (window as any).webkitAudioContext; if (!A) return null; ac = new A(); }
    if (ac!.state === 'suspended') ac!.resume();
    return ac;
  };
  const tone = (freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.12, slideTo?: number, delay = 0) => {
    if (!isOn()) return; const a = ctx(); if (!a) return;
    const t = a.currentTime + delay; const o = a.createOscillator(); const g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  };
  const noiseBuf = (a: AudioContext, secs: number) => {
    const b = a.createBuffer(1, Math.floor(a.sampleRate * secs), a.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b;
  };
  const noise = (dur: number, vol: number, from: number, to: number) => {
    if (!isOn()) return; const a = ctx(); if (!a) return;
    const t = a.currentTime; const s = a.createBufferSource(); s.buffer = noiseBuf(a, dur);
    const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = a.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(a.destination); s.start(t); s.stop(t + dur);
  };
  const engineStop = () => {
    if (!eng) return; const a = ac!; const t = a.currentTime;
    try { eng.g.gain.cancelScheduledValues(t); eng.g.gain.setTargetAtTime(0.0001, t, 0.06); eng.parts.forEach((p: any) => p.stop(t + 0.4)); } catch (_) {}
    eng = null;
  };
  // buffer with its own volume curve: env(t) in 0..1
  const shapedNoise = (a: AudioContext, secs: number, env: (t: number) => number, brown = false) => {
    const n = Math.floor(a.sampleRate * secs); const b = a.createBuffer(2, n, a.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let last = 0;
      for (let i = 0; i < n; i++) {
        const w = Math.random() * 2 - 1; let v = w;
        if (brown) { last = (last + 0.02 * w) / 1.02; v = last * 3.5; }
        d[i] = v * env(i / a.sampleRate);
      }
    }
    return b;
  };
  let verb: ConvolverNode | null = null;
  const reverb = (a: AudioContext) => {
    if (verb) return verb; verb = a.createConvolver();
    verb.buffer = shapedNoise(a, 2.8, t => Math.pow(1 - t / 2.8, 3)); verb.connect(a.destination); return verb;
  };
  return {
    isOn, unlock: () => { ctx(); },
    setOn: (v: boolean) => { try { localStorage.setItem('mrkt_sound', v ? 'on' : 'off'); } catch (_) {} if (!v) engineStop(); },
    click: () => tone(700, 0.05, 'triangle', 0.06),
    tick: () => tone(1500, 0.03, 'sine', 0.05),
    coin: () => { tone(988, 0.09, 'square', 0.06); tone(1319, 0.3, 'square', 0.06, undefined, 0.08); },
    win: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.09, undefined, i * 0.09)); },
    lose: () => { tone(330, 0.18, 'sawtooth', 0.06, 220); tone(220, 0.35, 'sawtooth', 0.06, 110, 0.16); },
    spin: () => tone(1800 + Math.random() * 300, 0.025, 'square', 0.03),
    dice: () => { for (let i = 0; i < 5; i++) tone(300 + Math.random() * 400, 0.04, 'square', 0.04, undefined, i * 0.06); },
    flip: () => noise(0.5, 0.12, 6000, 800),
    // deep, heavy explosion: low boom + sub-bass thump + long rumble + room echo (no crackle)
    boom: () => {
      if (!isOn()) return; const a = ctx(); if (!a) return; const t = a.currentTime;
      const comp = a.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.002; comp.release.value = 0.4;
      const out = a.createGain(); out.gain.value = 0.95; comp.connect(out).connect(a.destination);
      const wet = a.createGain(); wet.gain.value = 0.32; out.connect(wet).connect(reverb(a));
      const body = a.createBufferSource(); body.buffer = shapedNoise(a, 2.6, x => (x < 0.008 ? x / 0.008 : Math.exp(-(x - 0.008) * 2.4)));
      const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.8; lp.frequency.setValueAtTime(1100, t); lp.frequency.exponentialRampToValueAtTime(90, t + 1.6);
      const bg = a.createGain(); bg.gain.value = 1.1; body.connect(lp).connect(bg).connect(comp); body.start(t);
      const o = a.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(72, t); o.frequency.exponentialRampToValueAtTime(26, t + 1.0);
      const og = a.createGain(); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(1.0, t + 0.012); og.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
      o.connect(og).connect(comp); o.start(t); o.stop(t + 1.4);
      const rum = a.createBufferSource(); rum.buffer = shapedNoise(a, 3.6, x => (x < 0.05 ? x / 0.05 : Math.exp(-(x - 0.05) * 1.1)), true);
      const rl = a.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 220;
      const rg = a.createGain(); rg.gain.value = 0.9; rum.connect(rl).connect(rg).connect(comp); rum.start(t + 0.02);
    },
    // piston propeller plane: low engine note chopped by the propeller, plus wind that grows with speed
    engineStart: () => {
      if (!isOn() || eng) return; const a = ctx(); if (!a) return;
      const comp = a.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 4; comp.connect(a.destination);
      const g = a.createGain(); g.gain.value = 0.0001; g.connect(comp);
      const chop = a.createGain(); chop.gain.value = 0.7; chop.connect(g);
      const lfo = a.createOscillator(); lfo.type = 'triangle'; lfo.frequency.value = 22;
      const depth = a.createGain(); depth.gain.value = 0.3; lfo.connect(depth).connect(chop.gain);
      const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1500; f.Q.value = 0.9; f.connect(chop);
      const o1 = a.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 110;
      const o2 = a.createOscillator(); o2.type = 'square'; o2.frequency.value = 220.7;
      const o3 = a.createOscillator(); o3.type = 'sawtooth'; o3.frequency.value = 331;
      const o2g = a.createGain(); o2g.gain.value = 0.35; const o3g = a.createGain(); o3g.gain.value = 0.18;
      o1.connect(f); o2.connect(o2g).connect(f); o3.connect(o3g).connect(f);
      const n = a.createBufferSource(); n.buffer = noiseBuf(a, 2); n.loop = true;
      const nf = a.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 700; nf.Q.value = 1.4;
      const ng = a.createGain(); ng.gain.value = 0.25; n.connect(nf).connect(ng).connect(f);
      const w = a.createBufferSource(); w.buffer = noiseBuf(a, 2); w.loop = true;
      const wf = a.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 2500; wf.Q.value = 0.6;
      const wg = a.createGain(); wg.gain.value = 0.03; w.connect(wf).connect(wg).connect(g);
      o1.start(); o2.start(); o3.start(); n.start(); w.start(); lfo.start();
      g.gain.setTargetAtTime(0.2, a.currentTime, 0.2);
      eng = { g, f, o1, o2, o3, lfo, wg, parts: [o1, o2, o3, n, w, lfo] };
    },
    engineSet: (m: number) => {
      if (!eng) return; const t = ac!.currentTime; const k = Math.log2(Math.max(1, m));
      eng.o1.frequency.setTargetAtTime(110 + k * 22, t, 0.2); eng.o2.frequency.setTargetAtTime(220.7 + k * 44, t, 0.2); eng.o3.frequency.setTargetAtTime(331 + k * 66, t, 0.2);
      eng.lfo.frequency.setTargetAtTime(22 + k * 5, t, 0.2); eng.f.frequency.setTargetAtTime(1500 + k * 300, t, 0.2);
      eng.wg.gain.setTargetAtTime(Math.min(0.1, 0.03 + k * 0.012), t, 0.3);
    },
    engineStop,
  };
})();

// ---- Portals propeller plane with Pepe pilot (vector, used by the Crash game) ----
// viewBox 240x140, nose (propeller) at x=228 y=74
const JET_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 140">
<defs>
<linearGradient id="fu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fd0ff"/><stop offset=".45" stop-color="#2f86f0"/><stop offset="1" stop-color="#0d3c9c"/></linearGradient>
<linearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5fb4ff"/><stop offset="1" stop-color="#1450b8"/></linearGradient>
<linearGradient id="tl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4aa6ff"/><stop offset="1" stop-color="#1a55c0"/></linearGradient>
</defs>
<ellipse cx="46" cy="80" rx="28" ry="7" fill="#1a4fb0" stroke="#0b2a66" stroke-width="2"/>
<path d="M38 70 L26 26 Q28 19 37 22 L76 64 Z" fill="url(#tl)" stroke="#0b2a66" stroke-width="2.2" stroke-linejoin="round"/>
<path d="M30 38 L39 26 L47 35 L34 47 Z" fill="#ffffff" opacity=".9"/>
<path d="M34 74 C44 52 96 46 156 46 C196 46 214 58 218 74 C214 92 192 102 156 102 C98 102 46 96 34 74 Z" fill="url(#fu)" stroke="#0b2a66" stroke-width="2.5"/>
<path d="M62 60 C92 51 150 49 188 55" stroke="#ffffff" stroke-opacity=".45" stroke-width="5" fill="none" stroke-linecap="round"/>
<path d="M48 90 C100 101 170 101 212 87" stroke="#ffffff" stroke-width="4.5" fill="none" opacity=".9"/>
<g fill="#cfe6ff" opacity=".7">${[70, 84, 98, 172, 186, 200].map(x => `<circle cx="${x}" cy="66" r="1.6"/>`).join('')}</g>
<ellipse cx="132" cy="50" rx="21" ry="6" fill="#071a3d"/>
<path d="M118 51 Q117 37 131 36 Q146 36 147 51 Z" fill="#6b4a2b" stroke="#3b2814" stroke-width="1.2"/>
<path d="M121 41 Q104 36 94 44 Q105 45 118 47 Z" fill="#ffffff" stroke="#c9d6ea" stroke-width="1"/>
<path d="M120 40 Q132 46 144 40 L145 45 Q132 51 119 45 Z" fill="#ffffff" stroke="#c9d6ea" stroke-width="1"/>
<ellipse cx="133" cy="27" rx="16" ry="12.5" fill="#5aa83c" stroke="#2f6b1e" stroke-width="1.6"/>
<path d="M117 21 Q117 5 132 4 Q148 4 150 15 Q134 10 117 21 Z" fill="#7a5230" stroke="#3b2814" stroke-width="1.2"/>
<ellipse cx="120" cy="28" rx="4" ry="6.5" fill="#7a5230" stroke="#3b2814" stroke-width="1"/>
<circle cx="128" cy="8.5" r="3.6" fill="#a8dcff" stroke="#2b1d10" stroke-width="1.6"/><circle cx="139" cy="7.5" r="3.6" fill="#a8dcff" stroke="#2b1d10" stroke-width="1.6"/>
<circle cx="130" cy="19" r="7" fill="#5aa83c" stroke="#2f6b1e" stroke-width="1.4"/><circle cx="142.5" cy="19.5" r="7" fill="#5aa83c" stroke="#2f6b1e" stroke-width="1.4"/>
<ellipse cx="130.5" cy="20" rx="5.2" ry="4.6" fill="#ffffff"/><ellipse cx="143" cy="20.5" rx="5.2" ry="4.6" fill="#ffffff"/>
<circle cx="132.5" cy="21" r="2.2" fill="#111111"/><circle cx="145" cy="21.5" r="2.2" fill="#111111"/>
<path d="M125 19.5 A5.5 5.5 0 0 1 136 19.5 Z" fill="#5aa83c" stroke="#2f6b1e" stroke-width="1.2"/>
<path d="M137.5 20 A5.5 5.5 0 0 1 148.5 20 Z" fill="#5aa83c" stroke="#2f6b1e" stroke-width="1.2"/>
<path d="M128 32.5 Q139 29 149 30.5 Q147 36.5 138 36.5 Q131 36.5 128 32.5 Z" fill="#b5523f" stroke="#6e2a20" stroke-width="1.2"/>
<path d="M129 33 Q139 33.2 148 31.2" stroke="#6e2a20" stroke-width="1.1" fill="none"/>
<path d="M111 50 A21 6 0 0 0 153 50" stroke="#e8f2ff" stroke-width="3" fill="none" stroke-linecap="round"/>
<path d="M156 49 L163 34 Q167 31 170 35 L172 49 Z" fill="#bfe6ff" fill-opacity=".55" stroke="#e3f3ff" stroke-width="1.5"/>
<text x="80" y="76" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="18" fill="#ffffff" stroke="#0b2a66" stroke-width="1" paint-order="stroke" text-anchor="middle">Portals</text>
<path d="M96 82 C112 76 170 76 188 84 C184 97 150 105 106 101 C91 99 87 88 96 82 Z" fill="url(#wg)" stroke="#0b2a66" stroke-width="2.2"/>
<path d="M166 80 L160 101 M175 81 L170 100" stroke="#ffffff" stroke-width="3" opacity=".9"/>
<path d="M104 86 C130 82 160 82 182 86" stroke="#ffffff" stroke-opacity=".35" stroke-width="3" fill="none"/>
<ellipse cx="213" cy="74" rx="7" ry="22" fill="#0d2f73" stroke="#071d4a" stroke-width="2"/>
<ellipse cx="228" cy="74" rx="3.5" ry="27" fill="#e6f0ff" opacity=".22"/>
<path d="M217 65 Q235 74 217 83 Z" fill="#ffffff" stroke="#9fb0c8" stroke-width="1.2"/>
</svg>`;
let jetImg: HTMLImageElement | null = null;
const getJet = () => { if (!jetImg && typeof Image !== 'undefined') { jetImg = new Image(); jetImg.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(JET_SVG); } return jetImg; };

// ---- Card artwork (vector, drawn in code) ----
function GameArt({ id }: { id: string }) {
  const S = (p: any) => <svg viewBox={id === 'crash' ? '0 0 400 180' : '0 0 200 200'} className="absolute inset-0 w-full h-full" preserveAspectRatio="xMidYMid slice">{p.children}</svg>;
  switch (id) {
    case 'crash': return <S>
      <defs><linearGradient id="ga-cr" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#fff" stopOpacity=".95" /></linearGradient></defs>
      {[[40, 30], [120, 18], [300, 150], [360, 60], [210, 40]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 2 ? 1.6 : 2.4} fill="#fff" opacity=".7" />)}
      <path d="M150 175 C 240 168, 300 120, 340 50 L 400 50 L 400 180 L 150 180 Z" fill="#fff" opacity=".1" />
      <path d="M150 175 C 240 168, 300 120, 340 50" stroke="url(#ga-cr)" strokeWidth="7" fill="none" strokeLinecap="round" />
      <image href={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(JET_SVG)} x="282" y="0" width="114" height="66" transform="rotate(-24 339 33)" />
    </S>;
    case 'arena': return <S>
      <circle cx="132" cy="80" r="56" fill="#0b3fa8" opacity=".5" />
      {[['#ffd23f', 0, 120], ['#ff5b5b', 120, 210], ['#3ddc84', 210, 290], ['#ff8bd8', 290, 360]].map(([c, a, b]: any, i) => {
        const R = 50, cx = 132, cy = 80, p = (d: number) => [cx + R * Math.cos((d - 90) * Math.PI / 180), cy + R * Math.sin((d - 90) * Math.PI / 180)];
        const [x1, y1] = p(a), [x2, y2] = p(b);
        return <path key={i} d={`M${cx} ${cy} L${x1} ${y1} A${R} ${R} 0 ${b - a > 180 ? 1 : 0} 1 ${x2} ${y2} Z`} fill={c} stroke="#1b4fd1" strokeWidth="2" />;
      })}
      <circle cx="132" cy="80" r="20" fill="#1b4fd1" stroke="#fff" strokeWidth="3" /><path d="M132 22 l-8 -12 h16 z" fill="#fff" />
      <path d="M124 72 l16 16 M140 72 l-16 16" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
    </S>;
    case 'snakes': return <S>
      {[0, 1, 2].map(r => [0, 1, 2, 3].map(c => <rect key={`${r}${c}`} x={10 + c * 48} y={92 + r * 30} width="42" height="24" rx="8" fill="#0f4a2e" opacity=".7" />))}
      <g transform="rotate(-14 62 62)"><rect x="34" y="34" width="56" height="56" rx="12" fill="#fff" /><g fill="#222">{[[48, 48], [76, 48], [62, 62], [48, 76], [76, 76]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5" />)}</g></g>
      <path d="M150 120 C 120 120, 120 92, 145 90 C 175 88, 178 60, 150 56 C 132 54, 132 40, 148 36" stroke="#5ac85a" strokeWidth="16" fill="none" strokeLinecap="round" />
      <path d="M150 120 C 120 120, 120 92, 145 90 C 175 88, 178 60, 150 56 C 132 54, 132 40, 148 36" stroke="#2f8f3a" strokeWidth="16" fill="none" strokeLinecap="round" strokeDasharray="4 10" opacity=".5" />
      <circle cx="152" cy="34" r="12" fill="#5ac85a" /><circle cx="156" cy="30" r="3" fill="#111" /><path d="M163 38 l10 3 m-10 -1 l9 6" stroke="#ff4d6d" strokeWidth="2" strokeLinecap="round" />
    </S>;
    case 'trading': return <S>
      {[30, 70, 110, 150].map(y => <line key={y} x1="0" x2="200" y1={y} y2={y} stroke="#fff" opacity=".06" />)}
      {[[20, 120, 16, '#3ddc84'], [50, 104, 22, '#3ddc84'], [80, 110, 12, '#ff5b5b'], [110, 82, 28, '#3ddc84'], [140, 62, 26, '#3ddc84'], [170, 34, 30, '#3ddc84']].map(([x, y, h, c]: any, i) =>
        <g key={i}><line x1={x + 9} x2={x + 9} y1={y - 8} y2={y + h + 8} stroke={c} strokeWidth="3" /><rect x={x} y={y} width="18" height={h} rx="3" fill={c} /></g>)}
      <path d="M20 128 L60 112 L90 116 L120 92 L150 72 L180 44" stroke="#c8ffd9" strokeWidth="3" fill="none" opacity=".8" />
    </S>;
    case 'wheel': return <S>
      <g transform="translate(110 78)">{Array.from({ length: 10 }).map((_, i) => <path key={i} d={`M0 0 L${62 * Math.cos(i * 0.628)} ${62 * Math.sin(i * 0.628)} A62 62 0 0 1 ${62 * Math.cos((i + 1) * 0.628)} ${62 * Math.sin((i + 1) * 0.628)} Z`} fill={i % 2 ? '#0f6d72' : ['#3ddc84', '#ffd23f', '#3d8bff', '#ff5b8a', '#b06bff'][(i / 2) % 5]} />)}
        <circle r="62" fill="none" stroke="#fff" strokeWidth="5" /><circle r="12" fill="#fff" /></g>
      <path d="M40 66 L72 78 L40 90 Z" fill="#fff" />
    </S>;
    case 'mines': return <S>
      <circle cx="78" cy="90" r="40" fill="#20263a" /><circle cx="66" cy="78" r="12" fill="#fff" opacity=".18" />
      <path d="M100 60 q 14 -18 30 -10" stroke="#c9a46a" strokeWidth="5" fill="none" /><circle cx="132" cy="50" r="7" fill="#ffd23f" /><circle cx="132" cy="50" r="13" fill="#ffd23f" opacity=".3" />
      <g transform="translate(118 64)"><path d="M0 18 L18 0 H52 L70 18 L35 62 Z" fill="#7fd3ff" stroke="#fff" strokeWidth="2" /><path d="M0 18 H70 M18 0 L28 18 L35 62 M52 0 L42 18 L35 62" stroke="#fff" strokeWidth="1.5" opacity=".7" fill="none" /></g>
    </S>;
    case 'escape': return <S>
      {Array.from({ length: 5 }).map((_, r) => Array.from({ length: r + 3 }).map((__, c) => <circle key={`${r}${c}`} cx={100 + (c - (r + 2) / 2) * 26} cy={28 + r * 24} r="4" fill="#fff" opacity=".75" />))}
      <circle cx="113" cy="70" r="11" fill="#ff5bd8" /><circle cx="109" cy="66" r="3" fill="#fff" opacity=".7" />
      <path d="M113 70 Q 100 48 92 22" stroke="#ff9cf0" strokeWidth="3" fill="none" strokeDasharray="3 5" />
      {[['#ff5b5b', 26], ['#ffd23f', 60], ['#3ddc84', 94], ['#ffd23f', 128], ['#ff5b5b', 162]].map(([c, x]: any) => <rect key={x} x={x - 14} y="150" width="28" height="12" rx="4" fill={c} opacity=".85" />)}
    </S>;
    case 'ladder': return <S>
      {[0, 1, 2].map(r => [0, 1, 2].map(c => {
        const st = (r === 2 && c === 0) || (r === 1 && c === 1) ? 'ok' : (r === 1 && c === 2) ? 'bad' : '';
        return <g key={`${r}${c}`}><rect x={26 + c * 52} y={18 + r * 50} width="44" height="40" rx="10" fill={st === 'ok' ? '#3ddc84' : st === 'bad' ? '#ff4d6d' : '#2a2370'} />
          {st === 'ok' && <path d={`M${38 + c * 52} ${38 + r * 50} l7 7 l14 -14`} stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" />}
          {st === 'bad' && <path d={`M${40 + c * 52} ${30 + r * 50} l16 16 m0 -16 l-16 16`} stroke="#fff" strokeWidth="4" strokeLinecap="round" />}</g>;
      }))}
    </S>;
    case 'coinflip': return <S>
      <ellipse cx="100" cy="150" rx="46" ry="8" fill="#000" opacity=".25" />
      <circle cx="100" cy="80" r="52" fill="#d99a1e" /><circle cx="100" cy="76" r="52" fill="#ffc83d" /><circle cx="100" cy="76" r="40" fill="none" stroke="#e0a526" strokeWidth="4" />
      <path d="M82 62 h36 l-18 32 z M100 62 v32" stroke="#a8700f" strokeWidth="4" fill="none" strokeLinejoin="round" />
      <path d="M62 54 a 46 46 0 0 1 30 -26" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".6" fill="none" />
    </S>;
    case 'blocks': return <S>
      {[[26, 70, '#ff8a3d'], [76, 46, '#b06bff'], [126, 70, '#3ddc84']].map(([x, y, c]: any, i) => <g key={i}>
        <rect x={x} y={y} width="50" height="50" rx="8" fill={c} /><rect x={x} y={y} width="50" height="14" rx="6" fill="#fff" opacity=".25" />
        <rect x={x + 21} y={y} width="8" height="50" fill="#fff" opacity=".5" /><text x={x + 25} y={y + 40} fontSize="22" fontWeight="900" fill="#fff" textAnchor="middle">?</text></g>)}
    </S>;
    case 'race': return <S>
      {[40, 72, 104].map((y, i) => <g key={y}><rect x="0" y={y} width="200" height="24" rx="12" fill="#fff" opacity=".08" /><circle cx={[150, 110, 80][i]} cy={y + 12} r="10" fill={['#ffd23f', '#3d8bff', '#ff5b8a'][i]} />
        <path d={`M${[150, 110, 80][i] - 16} ${y + 12} h-${[40, 30, 22][i]}`} stroke="#fff" strokeWidth="3" opacity=".35" strokeLinecap="round" /></g>)}
      <g>{Array.from({ length: 8 }).map((_, i) => <rect key={i} x={i % 2 ? 182 : 174} y={36 + i * 12} width="8" height="12" fill={i % 2 ? '#fff' : '#111'} />)}</g>
    </S>;
  }
  return null;
}

type GameCard = { id: string; title: string; tag: 'Solo' | 'PvP'; isNew?: boolean; bg: string; wide?: boolean };
const GAME_CARDS: GameCard[] = [
  { id: 'crash', title: 'Crash', tag: 'Solo', isNew: true, wide: true, bg: 'linear-gradient(135deg,#ff3d6e 0%,#7a2cff 55%,#1b1f4a 100%)' },
  { id: 'arena', title: 'Arena', tag: 'PvP', bg: 'linear-gradient(150deg,#2f8cff,#1b4fd1)' },
  { id: 'race', title: 'Race', tag: 'PvP', bg: 'linear-gradient(160deg,#9a45e8,#3d1470)' },
  { id: 'snakes', title: 'Snakes', tag: 'Solo', isNew: true, bg: 'linear-gradient(160deg,#1f7a4d,#0c3322)' },
  { id: 'trading', title: 'Trading', tag: 'Solo', isNew: true, bg: 'linear-gradient(160deg,#17694a,#0a2b20)' },
  { id: 'wheel', title: 'Wheel', tag: 'Solo', bg: 'linear-gradient(160deg,#16a37f,#0d5f8a)' },
  { id: 'mines', title: 'Mines', tag: 'Solo', isNew: true, bg: 'linear-gradient(160deg,#3d63e0,#1f2c75)' },
  { id: 'escape', title: 'Escape', tag: 'Solo', bg: 'linear-gradient(160deg,#5a2bd9,#120a3d)' },
  { id: 'ladder', title: 'Ladder', tag: 'Solo', bg: 'linear-gradient(160deg,#3b2a8a,#140c38)' },
  { id: 'coinflip', title: 'Coinflip', tag: 'Solo', bg: 'linear-gradient(160deg,#2b7bff,#0f2f75)' },
  { id: 'blocks', title: 'Blocks', tag: 'Solo', bg: 'linear-gradient(160deg,#4aa3ff,#1c4fb8)' },
];

type GameCtx = { balance: number | null; setBalance: (n: number) => void; openWallet: () => void; me: any; sound: boolean; toggleSound: () => void; onBack: () => void };

export default function GamesPage({ tgUser, activeAddress, onConnect, payWithWallet }: { tgUser: any; activeAddress: string; onConnect: () => void; payWithWallet: (tx: any) => Promise<any> }) {
  const [open, setOpen] = useState<string>('');
  const [balance, setBalance] = useState<number | null>(null);
  const [wallet, setWallet] = useState(false);
  const [sound, setSound] = useState(sfx.isOn());
  useEffect(() => { gamesApi('balance').then(j => setBalance(j.balance)).catch(() => {}); }, []);
  useEffect(() => { document.getElementById('mk-scroll')?.scrollTo(0, 0); if (!open) sfx.engineStop(); }, [open]);
  const ctx: GameCtx = {
    balance, setBalance, me: tgUser, sound,
    openWallet: () => setWallet(true),
    toggleSound: () => { const v = !sound; sfx.setOn(v); setSound(v); if (v) sfx.click(); },
    onBack: () => { sfx.click(); setOpen(''); },
  };
  const view = (() => {
    switch (open) {
      case 'crash': return <CrashGame ctx={ctx} />;
      case 'coinflip': return <CoinflipGame ctx={ctx} />;
      case 'trading': return <TradingGame ctx={ctx} />;
      case 'wheel': return <WheelGame ctx={ctx} />;
      case 'blocks': return <BlocksGame ctx={ctx} />;
      case 'escape': return <EscapeGame ctx={ctx} />;
      case 'mines': return <MinesGame ctx={ctx} />;
      case 'ladder': return <LadderGame ctx={ctx} />;
      case 'snakes': return <SnakesGame ctx={ctx} />;
      case 'arena': return <PotGame ctx={ctx} room="arena" />;
      case 'race': return <PotGame ctx={ctx} room="race" />;
    }
    return null;
  })();
  return (
    <>
      {view || (
        <div className="mk-up px-3.5 pt-4 pb-4">
          <div className="flex items-center gap-2 mb-3">
            <h1 className="text-[22px] font-extrabold tracking-tight flex-1">Games</h1>
            <SoundBtn ctx={ctx} />
            <BalancePill ctx={ctx} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            {GAME_CARDS.map((g, i) => (
              <button key={g.id} onClick={() => { sfx.unlock(); sfx.click(); haptic('light'); setOpen(g.id); }}
                className={`mk-press mk-up relative overflow-hidden rounded-[26px] text-left border-0 outline-none ${g.wide ? 'col-span-2 h-[160px]' : 'aspect-square'}`}
                style={{ background: g.bg, animationDelay: `${i * 35}ms` }}>
                <GameArt id={g.id} />
                <div className="absolute left-2.5 top-2.5 right-2.5 flex gap-1 flex-nowrap overflow-hidden">
                  {g.isNew && <span className="shrink-0 whitespace-nowrap h-[22px] px-2 rounded-full bg-[#ff5a1f] text-white text-[11px] font-extrabold flex items-center gap-0.5">🔥 NEW</span>}
                  <span className="shrink-0 whitespace-nowrap h-[22px] px-2 rounded-full bg-black/30 text-white text-[11px] font-extrabold flex items-center">{g.tag === 'PvP' ? '⚔ PvP' : 'Solo'}</span>
                </div>
                <div className={`absolute left-3.5 bottom-2.5 font-black text-white tracking-tight drop-shadow-[0_2px_6px_rgba(0,0,0,.5)] ${g.wide ? 'text-[38px]' : 'text-[28px]'}`}>{g.title}</div>
              </button>
            ))}
          </div>
        </div>
      )}
      {wallet && <WalletSheet ctx={ctx} activeAddress={activeAddress} onConnect={onConnect} payWithWallet={payWithWallet} onClose={() => setWallet(false)} />}
    </>
  );
}

function SoundBtn({ ctx }: { ctx: GameCtx }) {
  return <button onClick={ctx.toggleSound} aria-label="Sound" className="mk-press w-[38px] h-[38px] rounded-full bg-[#1c1f24] border border-white/15 flex items-center justify-center text-white outline-none">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" />{ctx.sound ? <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" /> : <path d="M17 9l5 6M22 9l-5 6" />}</svg>
  </button>;
}
function BalancePill({ ctx }: { ctx: GameCtx }) {
  return <button onClick={() => { sfx.click(); ctx.openWallet(); }} className="mk-press h-[38px] pl-3 pr-1.5 rounded-full bg-[#1c1f24] border border-white/15 flex items-center gap-1.5 text-white outline-none">
    <TonIcon size={16} /><span className="text-[15px] font-extrabold tabular-nums">{ctx.balance === null ? '…' : fmtTon(ctx.balance)}</span>
    <span className="w-[26px] h-[26px] rounded-full bg-[#2481cc] flex items-center justify-center text-[18px] font-bold leading-none">+</span>
  </button>;
}
function GameShell({ ctx, title, children }: { ctx: GameCtx; title: string; children: React.ReactNode }) {
  return (
    <div className="mk-up px-3.5 pt-3 pb-4">
      <div className="flex items-center gap-2">
        <button onClick={ctx.onBack} aria-label="Back" className="mk-press w-[38px] h-[38px] rounded-full bg-[#1c1f24] border border-white/15 flex items-center justify-center text-white outline-none">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <h1 className="text-[21px] font-extrabold tracking-tight flex-1 truncate">{title}</h1>
        <SoundBtn ctx={ctx} />
        <BalancePill ctx={ctx} />
      </div>
      {children}
      {title !== 'Crash' && <LiveBets ctx={ctx} game={title} />}
    </div>
  );
}
// Live bets list for the other games: simulated players (100–799), only on the owner's phone like in Crash; nothing goes to the server
const LIVE_LIST_MAX = 40;
function LiveBets({ ctx, game }: { ctx: GameCtx; game: string }) {
  const on = LOAD_TEST_IDS.includes(Number(ctx.me?.id));
  const [rows, setRows] = useState<any[]>([]);
  const [count, setCount] = useState(0);
  const [total, setTotal] = useState(0);
  useEffect(() => {
    if (!on) return;
    let seq = 0;
    const one = () => {
      const u = Math.random();
      const amount = Math.max(0.01, Math.round((u < 0.6 ? 0.01 + Math.random() * 0.5 : u < 0.92 ? 0.5 + Math.random() * 3 : 3 + Math.random() * 6) * 100) / 100);
      const mult = Math.random() < 0.47 ? 0 : Math.round((game === 'Coinflip' ? 1.96 : 1.1 + -Math.log(1 - Math.random() * 0.95) * 1.2) * 100) / 100;
      return { uid: 'lv' + (seq++), name: simName(), av: simAv(), amount, mult, win: Math.round(amount * mult * 100) / 100, sim: true };
    };
    let n = 100 + Math.floor(Math.random() * 700);
    let list = Array.from({ length: LIVE_LIST_MAX }, one);
    let sum = Math.round(n * (0.7 + Math.random() * 0.6) * 100) / 100;
    const push = () => { setRows(list.slice()); setCount(n); setTotal(Math.round(sum * 100) / 100); };
    push();
    const t = setInterval(() => {
      if (document.hidden) return;
      const k = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < k; i++) { const b = one(); list = [b, ...list].slice(0, LIVE_LIST_MAX); sum += b.amount; }
      n = Math.min(799, Math.max(100, n + Math.floor(Math.random() * 9) - 4));
      push();
    }, 1400);
    return () => clearInterval(t);
  }, [on, game]);
  if (!on) return null;
  return <>
    <div className="mt-4 flex items-center text-[13.5px] font-extrabold">Live bets <span className="ml-1 text-[#8794a8]">{count}</span><span className="ml-1.5 text-[11.5px] font-bold text-[#c3cbd6] inline-flex items-center">{total}<TI s={11} /></span></div>
    <div className="mt-2 rounded-[16px] bg-[#1a2230] overflow-hidden">
      {rows.map(b => <div key={b.uid} className="flex items-center gap-2 px-3 py-[7px] border-b border-white/5 last:border-0">
        <SimPic b={b} s={24} />
        <div className="flex-1 min-w-0 text-[12.5px] font-bold truncate">{b.name}</div>
        <div className="text-[12px] font-bold tabular-nums text-[#c3cbd6] flex items-center">{b.amount}<TI s={11} /></div>
        <div className="w-[70px] text-right text-[12px] font-extrabold tabular-nums" style={{ color: b.win > 0 ? '#3ddc84' : '#ff8a8a' }}>{b.win > 0 ? `+${b.win.toFixed(2)}` : 'lost'}</div>
      </div>)}
      {count > rows.length && <div className="py-2.5 text-center text-[12px] font-bold text-[#8794a8]">+{count - rows.length} more players</div>}
    </div>
  </>;
}
const fieldCls = 'w-full h-[46px] rounded-[12px] bg-[#1a2230] border border-white/10 px-3 text-[16px] font-bold text-white outline-none focus:border-[#2481cc] disabled:opacity-60';
function BetInput({ ctx, amount, setAmount, disabled, label = <span className="inline-flex items-center">Bet<TI s={11} /></span> }: { ctx: GameCtx; amount: string; setAmount: (s: string) => void; disabled?: boolean; label?: React.ReactNode }) {
  const set = (v: number) => setAmount(String(Math.max(0.01, Math.round(v * 100) / 100)));
  return <div>
    <div className="text-[12px] font-bold text-[#8794a8] mb-1">{label}</div>
    <div className="flex gap-1.5">
      <input disabled={disabled} inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} className={fieldCls} />
      {[['½', () => set(Number(amount) / 2)], ['2x', () => set(Number(amount) * 2)], ['Max', () => set(Math.min(10, ctx.balance || 0))]].map(([l, f]: any) => (
        <button key={l} disabled={disabled} onClick={() => { sfx.click(); f(); }} className="mk-press shrink-0 w-[48px] h-[46px] rounded-[12px] bg-[#1a2230] text-[13px] font-extrabold text-[#c3cbd6] border-0 disabled:opacity-50">{l}</button>
      ))}
    </div>
  </div>;
}
const BigBtn = ({ onClick, disabled, children, color = '#2481cc', text = '#fff' }: any) => (
  <button disabled={disabled} onClick={() => { sfx.unlock(); onClick(); }} className="mk-press w-full h-[54px] rounded-[16px] text-[17px] font-extrabold border-0 disabled:opacity-60" style={{ background: color, color: text }}>{children}</button>
);
function ResultBar({ res }: { res: { win: number; mult: number; amount?: number } | null }) {
  if (!res) return null;
  const won = res.win > 0;
  return <div className={`mk-pop mt-3 rounded-[14px] px-3.5 py-2.5 text-center text-[15px] font-extrabold ${won ? 'bg-[#3ddc84]/15 border border-[#3ddc84]/40 text-[#3ddc84]' : 'bg-[#ff5b5b]/12 border border-[#ff5b5b]/40 text-[#ff8a8a]'}`}>
    {won ? <>You won {res.win.toFixed(2)}<TI s={14} /> ({fmtX(res.mult)})</> : 'No luck this time'}
  </div>;
}
const ErrLine = ({ err }: { err: string }) => err ? <div className="mt-2 text-center text-[13px] font-semibold text-[#ff8a8a]">{err}</div> : null;
const FairIcon = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ filter: 'drop-shadow(0 1px 1.5px rgba(36,129,204,.45))' }}>
    <defs>
      <linearGradient id="mkShO" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8fd3ff" /><stop offset="1" stopColor="#1769b8" /></linearGradient>
      <linearGradient id="mkShI" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5fb8ff" /><stop offset=".55" stopColor="#2f8fe6" /><stop offset="1" stopColor="#1f6fc4" /></linearGradient>
      <linearGradient id="mkShG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".55" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
    </defs>
    <path d="M12 1.6c2.6 1.5 5.3 2.3 8.2 2.5.3 0 .5.3.5.6v6.6c0 5.3-3.5 9.6-8.4 11.1a1 1 0 0 1-.6 0C6.8 20.9 3.3 16.6 3.3 11.3V4.7c0-.3.2-.6.5-.6 2.9-.2 5.6-1 8.2-2.5Z" fill="url(#mkShO)" />
    <path d="M12 3.5c2.2 1.2 4.5 1.9 6.9 2.1v5.7c0 4.4-2.8 8-6.9 9.4-4.1-1.4-6.9-5-6.9-9.4V5.6c2.4-.2 4.7-.9 6.9-2.1Z" fill="url(#mkShI)" />
    <path d="M12 3.5c-2.2 1.2-4.5 1.9-6.9 2.1v4.3c2.3.6 4.6.2 6.9-1.3V3.5Z" fill="url(#mkShG)" />
    <path d="M12 3.5v17.2c4.1-1.4 6.9-5 6.9-9.4V5.6c-2.4-.2-4.7-.9-6.9-2.1Z" fill="#0b3f7a" fillOpacity=".16" />
  </svg>
);
const FairNote = () => <div className="mt-4 text-center text-[11.5px] leading-[16px] text-[#6f7c90] flex items-center justify-center gap-1"><FairIcon size={13} /> Results are made on the Portals server, never on your phone.</div>;
const finish = (ctx: GameCtx, j: any, setRes: any, amount?: number) => {
  if (typeof j.balance === 'number') ctx.setBalance(j.balance);
  setRes({ win: j.win || 0, mult: j.mult || 0, amount });
  if (j.win > 0) { sfx.win(); haptic('success'); } else { sfx.lose(); haptic('error'); }
};

// ---- Deposit / withdraw (shared balance for all games, via api/crash.js) ----
function WalletSheet({ ctx, activeAddress, onConnect, payWithWallet, onClose }: { ctx: GameCtx; activeAddress: string; onConnect: () => void; payWithWallet: (tx: any) => Promise<any>; onClose: () => void }) {
  const [tab, setTab] = useState<'deposit' | 'withdraw'>('deposit');
  const [depAmount, setDepAmount] = useState('1');
  const [depCode, setDepCode] = useState('');
  const [msg, setMsg] = useState<React.ReactNode>('');
  const [wd, setWd] = useState('');
  const [busy, setBusy] = useState(false);
  const startDeposit = async () => {
    if (!activeAddress) { onConnect(); return; }
    const ton = Number(depAmount);
    if (!(ton >= 0.01)) { setMsg('Minimum deposit 0.01'); return; }
    setBusy(true); setMsg('');
    try {
      const j = await crashApi('depositStart');
      setDepCode(j.code);
      await payWithWallet({ validUntil: Math.floor(Date.now() / 1000) + 600, network: '-239', messages: [{ address: j.wallet, amount: BigInt(Math.round(ton * 1e9)).toString(), payload: commentPayload(j.code) }] } as any);
      setMsg('Sent! Waiting for the blockchain…');
      for (let i = 0; i < 20; i++) {
        await new Promise(r => setTimeout(r, 4000));
        const c = await crashApi('depositCheck', { code: j.code });
        if (c.found) { ctx.setBalance(c.balance); setMsg(<>✅ {c.ton}<TI s={12} /> added to your balance</>); sfx.coin(); haptic('success'); setDepCode(''); return; }
      }
      setMsg('Not seen yet. Tap "Check again" in a minute.');
    } catch (e: any) { setMsg(e.message || 'Cancelled'); } finally { setBusy(false); }
  };
  const checkDeposit = async () => {
    if (!depCode) return; setBusy(true);
    try { const c = await crashApi('depositCheck', { code: depCode }); if (c.found) { ctx.setBalance(c.balance); setMsg(<>✅ {c.ton}<TI s={12} /> added</>); setDepCode(''); sfx.coin(); } else setMsg('Not seen yet, try again shortly.'); }
    catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };
  const withdraw = async () => {
    if (!activeAddress) { onConnect(); return; }
    setBusy(true); setMsg('');
    try { const j = await crashApi('withdraw', { amount: Number(wd), wallet: activeAddress }); ctx.setBalance(j.balance); setMsg(<>✅ Request {j.id} sent. <TI s={12} /> arrives after Portals approves it.</>); setWd(''); }
    catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };
  return createPortal(
    <div className="fixed inset-0 z-[70] bg-black/60 flex items-end justify-center mk-fade" onClick={() => !busy && onClose()}>
      <div className="mk-sheet-in w-full max-w-md bg-[#121820] rounded-t-[26px] border-t border-white/10 px-4 pt-4 pb-8" onClick={e => e.stopPropagation()}>
        <div className="mx-auto w-10 h-1.5 rounded-full bg-white/20 mb-3"></div>
        <div className="flex gap-1.5 p-1 rounded-[12px] bg-[#1a2230] mb-4">
          {(['deposit', 'withdraw'] as const).map(s => <button key={s} onClick={() => { setTab(s); setMsg(''); }} className={`flex-1 h-[36px] rounded-[9px] text-[14px] font-extrabold border-0 ${tab === s ? 'bg-[#2481cc] text-white' : 'bg-transparent text-[#8794a8]'}`}>{s === 'deposit' ? 'Deposit' : 'Withdraw'}</button>)}
        </div>
        {tab === 'deposit' ? (<>
          <div className="text-[13px] text-[#8794a8] mb-2">Send <TI s={12} /> from your wallet. It's added to your games balance once the blockchain confirms it.</div>
          <input inputMode="decimal" value={depAmount} onChange={e => setDepAmount(e.target.value.replace(/[^0-9.]/g, ''))} className={fieldCls} />
          <div className="mt-3"><BigBtn disabled={busy} onClick={startDeposit}>{activeAddress ? <>Deposit {depAmount || 0}<TI s={16} /></> : 'Connect wallet'}</BigBtn></div>
          {depCode && !busy && <button onClick={checkDeposit} className="mk-press mt-2 w-full h-[44px] rounded-[14px] bg-[#1a2230] text-[#8fc4ff] text-[14px] font-bold border-0">Check again</button>}
        </>) : (<>
          <div className="text-[13px] text-[#8794a8] mb-2">Balance: <b className="text-white">{fmtTon(ctx.balance || 0)}<TI s={12} /></b>. Sent to your connected wallet after Portals approves it.</div>
          <input inputMode="decimal" placeholder="Amount" value={wd} onChange={e => setWd(e.target.value.replace(/[^0-9.]/g, ''))} className={fieldCls} />
          <div className="mt-3"><BigBtn disabled={busy} onClick={withdraw}>{activeAddress ? 'Request withdrawal' : 'Connect wallet'}</BigBtn></div>
        </>)}
        {msg && <div className="mt-3 text-center text-[13px] font-semibold text-[#c3cbd6]">{msg}</div>}
      </div>
    </div>, document.body);
}

// ================= Crash =================
type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; kind: 'fire' | 'spark' | 'smoke' | 'ring' | 'debris' | 'puff'; rot?: number; vr?: number };
function CrashGame({ ctx }: { ctx: GameCtx }) {
  const [round, setRound] = useState<any>(null);
  const [bets, setBets] = useState<any[]>([]);
  const [hist, setHist] = useState<any[]>([]);
  const [amount, setAmount] = useState('1');
  const [auto, setAuto] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [mult, setMult] = useState(1);
  const [fair, setFair] = useState(false);
  const [win, setWin] = useState<{ mult: number; win: number } | null>(null);
  const offset = useRef(0);
  const roundRef = useRef<any>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const parts = useRef<Particle[]>([]);
  const seenRun = useRef(0);
  const lastPing = useRef(0);
  const [online, setOnline] = useState(0);
  const secsEl = useRef<HTMLDivElement>(null);
  const barEl = useRef<HTMLDivElement>(null);
  const shownPhase = useRef('');
  const [, force] = useState(0);
  const offTarget = useRef<number | null>(null);
  const runT = useRef({ id: 0, t: 0 });
  const lastSet = useRef(0);
  const lastMult = useRef(1);
  const multEl = useRef<HTMLDivElement>(null);
  const boomed = useRef(0);
  const lastJet = useRef({ x: 0, y: 0 });
  const lastAng = useRef(0);
  const lastTick = useRef(0);
  const bgOff = useRef(0);
  const lastPuff = useRef(0);
  const myId = ctx.me?.id;
  const myBet = bets.find(b => b.uid === myId);

  // ---- Load test (owner only, local simulation) ----
  const canLoadTest = LOAD_TEST_IDS.includes(Number(myId));
  const loadTest = canLoadTest;
  const [simBets, setSimBets] = useState<any[]>([]); // only the biggest joined bets (top rows)
  const [simCount, setSimCount] = useState(0);
  const [simTotal, setSimTotal] = useState(0);
  const sim = useRef<{ id: number; all: any[] }>({ id: 0, all: [] });
  useEffect(() => {
    if (!loadTest) { setSimBets([]); setSimCount(0); setSimTotal(0); sim.current = { id: 0, all: [] }; return; }
    const make = (n: number) => Array.from({ length: n }, (_, i) => {
      const u = Math.random();
      const amount = Math.max(CRASH_MIN_BET, Math.round((u < 0.55 ? 0.01 + Math.random() * 0.5 : u < 0.9 ? 0.5 + Math.random() * 3 : 3 + Math.random() * 7) * 100) / 100);
      const target = Math.random() < 0.15 ? 999 : Math.round((1.05 + -Math.log(1 - Math.random() * 0.97) * 1.6) * 100) / 100;
      return { uid: 'sim' + i, name: simName(), photo: '', av: simAv(), amount, target, joinAt: Math.random(), cashed: false, win: 0, sim: true };
    }).sort((a, b) => b.amount - a.amount); // sorted once, biggest first
    let lastSig = '';
    const t = setInterval(() => {
      if (document.hidden) return;
      const r = roundRef.current; if (!r) return;
      const now = Date.now() + offset.current;
      if (sim.current.id !== r.id) sim.current = { id: r.id, all: make(1000 + Math.floor(Math.random() * 1001)) };
      const all = sim.current.all;
      let m = 1;
      if (r.phase === 'crashed') m = r.crash;
      else if (now >= r.betEnd) m = Math.min(CRASH_MAX, Math.exp(CRASH_GROWTH * (now - r.betEnd)));
      const betProg = r.phase === 'betting' && now < r.betEnd ? Math.max(0, 1 - (r.betEnd - now) / 7000) : 1;
      let count = 0, total = 0, cashedN = 0; const top: any[] = [];
      for (const b of all) {
        if (b.joinAt > betProg) continue;
        if (!b.cashed && b.target <= m && (r.phase !== 'crashed' || b.target < r.crash)) { b.cashed = true; b.win = Math.round(b.amount * b.target * 100) / 100; }
        count++; total += b.amount; if (b.cashed) cashedN++;
        if (top.length < CRASH_LIST_MAX) top.push(b);
      }
      const sig = r.id + ':' + r.phase + ':' + count + ':' + cashedN;
      if (sig === lastSig) return; // nothing new = no redraw
      lastSig = sig;
      setSimBets(top.map(b => ({ ...b }))); setSimCount(count); setSimTotal(Math.round(total * 100) / 100);
    }, 400);
    return () => clearInterval(t);
  }, [loadTest]);
  const allCount = bets.length + (loadTest ? simCount : 0);
  const listBets = React.useMemo(() => {
    const all = loadTest ? [...bets, ...simBets] : bets;
    if (all.length <= CRASH_LIST_MAX && allCount <= CRASH_LIST_MAX) return all;
    const mine = all.find(b => b.uid === myId);
    return [...(mine ? [mine] : []), ...all.filter(b => b.uid !== myId).sort((a, b) => b.amount - a.amount).slice(0, CRASH_LIST_MAX - (mine ? 1 : 0))];
  }, [bets, simBets, loadTest, myId, allCount]);
  const allTotal = Math.round((bets.reduce((a, b) => a + Number(b.amount || 0), 0) + (loadTest ? simTotal : 0)) * 100) / 100;
  const serverNow = () => Date.now() + offset.current;
  const apply = (j: any) => {
    const cur = roundRef.current;
    if (j.round && cur && (j.round.id < cur.id || (j.round.id === cur.id && cur.phase === 'crashed' && j.round.phase !== 'crashed'))) return; // older answer arrived late
    if (j.round) { roundRef.current = j.round; setRound(j.round); }
    if (j.bets) setBets(j.bets);
    if (j.hist) setHist(j.hist);
    if (typeof j.balance === 'number') ctx.setBalance(j.balance);
  };

  // clock sync: keep the answer with the shortest round trip (most accurate), never change it mid-flight
  const clockSamples = useRef<{ rtt: number; off: number }[]>([]);
  const addClock = (j: any, t0: number, t1: number) => {
    if (!j?.now) return;
    const rtt = t1 - t0; const off = j.now + rtt / 2 - t1;
    const L = clockSamples.current; L.push({ rtt, off }); if (L.length > 10) L.shift();
    const best = L.reduce((a, b) => (b.rtt < a.rtt ? b : a));
    if (offTarget.current === null) offset.current = best.off;
    offTarget.current = best.off;
  };
  const isFlying = () => { const r = roundRef.current; return !!r && r.phase !== 'crashed' && Date.now() + offset.current >= r.betEnd; };

  useEffect(() => {
    let alive = true; let t: any; let extra: any;
    // a second, staggered "waiting" request during the flight, so one is always parked on the server when the plane crashes
    const watch = async () => {
      if (!alive) return;
      if (isFlying()) { crashApi('state', { wait: true, waitMs: 6000 }).then(j => { if (alive) apply(j); }).catch(() => {}); extra = setTimeout(watch, 3000); }
      else extra = setTimeout(watch, 250);
    };
    extra = setTimeout(watch, 250);
    let startedWatchFor = 0;
    const load = async (first = false) => {
      let wait = 1500;
      try {
        const prev = roundRef.current;
        const ping = Date.now() - lastPing.current > 5000; if (ping) lastPing.current = Date.now();
        const flying = isFlying();
        if (flying && prev && startedWatchFor !== prev.id) { startedWatchFor = prev.id; clearTimeout(extra); extra = setTimeout(watch, 3000); }
        const t0 = Date.now();
        const j = await crashApi('state', { withHist: first || !prev || prev.phase === 'crashed', withBal: first || (prev && prev.phase !== 'crashed'), wait: flying, waitMs: 6000, ping });
        const t1 = Date.now();
        if (!alive) return;
        if (!flying && !isFlying()) addClock(j, t0, t1);
        apply(j); setErr('');
        if (typeof j.online === 'number') setOnline(j.online);
        const r = roundRef.current || j.round; const now = Date.now() + offset.current;
        if (r.phase === 'betting') wait = Math.min(1500, Math.max(0, r.betEnd - now + 30));
        else if (r.phase === 'running') wait = 0;
        else if (!j.bets) wait = 300; // crash answer came alone: fetch final bets right after
        else wait = Math.max(300, (r.nextAt || now + 2000) - now + 150);
      } catch (e: any) { if (alive) setErr(e.message); wait = 3000; }
      if (alive) t = setTimeout(() => load(), wait);
    };
    load(true);
    return () => { alive = false; clearTimeout(t); clearTimeout(extra); sfx.engineStop(); };
  }, []);

  const explode = (x: number, y: number) => {
    const P = parts.current;
    P.push({ x, y, vx: 0, vy: 0, life: 0, max: 0.6, r: 8, kind: 'ring' });
    for (let i = 0; i < 26; i++) { const a = Math.random() * Math.PI * 2, s = 40 + Math.random() * 120; P.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0, max: 0.5 + Math.random() * 0.5, r: 10 + Math.random() * 18, kind: 'fire' }); }
    for (let i = 0; i < 40; i++) { const a = Math.random() * Math.PI * 2, s = 150 + Math.random() * 320; P.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, life: 0, max: 0.6 + Math.random() * 0.8, r: 1.5 + Math.random() * 2, kind: 'spark' }); }
    for (let i = 0; i < 10; i++) { const a = Math.random() * Math.PI * 2, s = 60 + Math.random() * 160; P.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 80, life: 0, max: 1.4 + Math.random(), r: 3 + Math.random() * 5, kind: 'debris', rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14 }); }
    for (let i = 0; i < 18; i++) { const a = Math.random() * Math.PI * 2, s = 10 + Math.random() * 50; P.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 25, life: -Math.random() * 0.2, max: 1.6 + Math.random() * 1.2, r: 12 + Math.random() * 14, kind: 'smoke' }); }
    const el = boxRef.current;
    if (el) { el.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(-7px,5px)' }, { transform: 'translate(6px,-6px)' }, { transform: 'translate(-4px,3px)' }, { transform: 'translate(2px,-2px)' }, { transform: 'translate(0,0)' }], { duration: 450, easing: 'ease-out' }); }
  };

  useEffect(() => {
    let raf = 0; let lastT = performance.now();
    const draw = (nowPerf: number) => {
      if (document.hidden) { lastT = nowPerf; raf = requestAnimationFrame(draw); return; }
      const dt = Math.min(0.05, (nowPerf - lastT) / 1000); lastT = nowPerf;
      const r0 = roundRef.current;
      // glide toward the newest server clock instead of jumping
      if (offTarget.current !== null && !(r0 && r0.phase !== 'crashed' && Date.now() + offset.current >= r0.betEnd)) offset.current += (offTarget.current - offset.current) * Math.min(1, dt * 2);
      const r = roundRef.current; const c = canvasRef.current;
      if (r && c) {
        const now = serverNow();
        let m = 1, t = 0;
        const crashed = r.phase === 'crashed';
        if (crashed) { m = r.crash; t = Math.log(Math.max(1, r.crash)) / CRASH_GROWTH; if (runT.current.id === r.id && runT.current.t > t) t = runT.current.t; }
        else if (now >= r.betEnd) { t = now - r.betEnd; if (runT.current.id === r.id && t < runT.current.t) t = runT.current.t; runT.current = { id: r.id, t }; m = Math.min(CRASH_MAX, Math.floor(Math.exp(CRASH_GROWTH * t) * 100) / 100); seenRun.current = r.id; }
        else if (r.betEnd - now < 3200 && Math.floor((r.betEnd - now) / 1000) !== lastTick.current) { lastTick.current = Math.floor((r.betEnd - now) / 1000); sfx.tick(); }
        if (multEl.current) multEl.current.textContent = fmtX(m);
        const ph = crashed ? 'c' + r.id : now >= r.betEnd ? 'r' + r.id : 'b' + r.id;
        if (ph !== shownPhase.current) { shownPhase.current = ph; force(x => x + 1); }
        if (!crashed && now < r.betEnd) {
          const left = Math.max(0, (r.betEnd - now) / 1000);
          if (secsEl.current) secsEl.current.textContent = left.toFixed(1) + 's';
          if (barEl.current) barEl.current.style.width = Math.min(100, (left / 7) * 100) + '%';
        }
        if (m !== lastMult.current && (crashed || m === 1 || nowPerf - lastSet.current > 120)) { lastSet.current = nowPerf; lastMult.current = m; setMult(m); }
        if (!crashed && now >= r.betEnd) { sfx.engineStart(); sfx.engineSet(m); } else sfx.engineStop();
        const dpr = Math.min(1.5, window.devicePixelRatio || 1); const W = c.clientWidth, H = c.clientHeight;
        if (c.width !== W * dpr) { c.width = W * dpr; c.height = H * dpr; }
        const g = c.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
        const running = !crashed && now >= r.betEnd;
        const speed = running ? 45 + 55 * Math.log2(Math.max(1, m)) : crashed ? 6 : 14;
        bgOff.current += speed * dt;
        drawCrashSky(g, W, H, bgOff.current);
        let drawPlane: null | (() => void) = null;
        if (t > 0) {
          const maxT = Math.max(8000, t * 1.25);
          const X = (tt: number) => 10 + (tt / maxT) * (W - 20 - 70);
          // curve rises quickly at first, then levels out, so the plane never points steeply up
          const D = (mm: number) => 1 - 1 / Math.max(1, mm); const dTop = Math.max(D(2), D(m) / 0.85);
          const Y = (mm: number) => H - 12 - (D(mm) / dTop) * (H - 75);
          const col = crashed ? '#ff5b5b' : '#3ddc84';
          const steps = 70;
          const trace = () => { g.beginPath(); g.moveTo(X(0), Y(1)); for (let i = 1; i <= steps; i++) { const tt = (t * i) / steps; g.lineTo(X(tt), Y(Math.exp(CRASH_GROWTH * tt))); } };
          trace(); const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, col + '55'); grad.addColorStop(1, col + '00');
          g.lineTo(X(t), H); g.lineTo(X(0), H); g.closePath(); g.fillStyle = grad; g.fill();
          trace(); g.strokeStyle = col; g.lineCap = 'round'; g.lineWidth = 10; g.globalAlpha = 0.18; g.stroke(); g.globalAlpha = 1; g.lineWidth = 4; g.stroke();
          const jx = X(t), jy = Y(Math.exp(CRASH_GROWTH * t));
          lastJet.current = { x: jx, y: jy };
          if (crashed && boomed.current !== r.id && seenRun.current === r.id) { boomed.current = r.id; const a = lastAng.current; explode(jx + Math.cos(a) * 36, jy + Math.sin(a) * 36); sfx.engineStop(); sfx.boom(); haptic('heavy'); }
          if (crashed && seenRun.current !== r.id) boomed.current = r.id;
          if (!crashed) {
            const t2 = Math.max(0, t - 150); const want = Math.max(-0.42, Math.min(0, Math.atan2(jy - Y(Math.exp(CRASH_GROWTH * t2)), jx - X(t2)))); const ang = lastAng.current + (want - lastAng.current) * Math.min(1, dt * 8); lastAng.current = ang;
            if (nowPerf - lastPuff.current > 65) {
              lastPuff.current = nowPerf;
              const bx = jx - Math.cos(ang) * 3, by = jy - Math.sin(ang) * 3;
              parts.current.push({ x: bx, y: by, vx: -25 - Math.random() * 20 - speed * 0.4, vy: (Math.random() - 0.5) * 12, life: 0, max: 0.8 + Math.random() * 0.5, r: 3.5 + Math.random() * 3, kind: 'puff' });
            }
            drawPlane = () => {
              g.save(); g.translate(jx, jy); g.rotate(ang);
              // smaller plane, its tail sits exactly on the end of the line
              const img = getJet(); if (img && img.complete) g.drawImage(img, -12, -29.6, 96, 56);
              const pa = nowPerf * 0.07, PX = 79, PY = 0;
              for (const o of [0, Math.PI]) { const sn = Math.cos(pa + o); g.fillStyle = '#1e2a40'; g.beginPath(); g.ellipse(PX - 1, PY + sn * 7, 1.6, Math.abs(sn) * 7 + 0.5, 0, 0, Math.PI * 2); g.fill(); }
              g.restore();
            };
          }
        }
        // explosion particles
        const P = parts.current;
        for (let i = P.length - 1; i >= 0; i--) {
          const p = P[i]; p.life += dt; if (p.life > p.max) { P.splice(i, 1); continue; } if (p.life < 0) continue;
          const k = p.life / p.max;
          if (p.kind === 'ring') { g.strokeStyle = `rgba(255,220,160,${1 - k})`; g.lineWidth = 4 * (1 - k) + 1; g.beginPath(); g.arc(p.x, p.y, 10 + k * 110, 0, Math.PI * 2); g.stroke(); continue; }
          p.x += p.vx * dt; p.y += p.vy * dt;
          if (p.kind === 'spark' || p.kind === 'debris') { p.vy += 380 * dt; p.vx *= 0.99; }
          else if (p.kind !== 'puff') { p.vx *= 0.92; p.vy *= 0.92; if (p.kind === 'smoke') p.vy -= 12 * dt; }
          if (p.kind === 'puff') {
            const rr = p.r * (1 + k * 1.8); g.fillStyle = `rgba(235,242,255,${0.55 * (1 - k)})`; g.beginPath(); g.arc(p.x, p.y, rr, 0, Math.PI * 2); g.fill();
          } else if (p.kind === 'fire') {
            const rr = p.r * (0.6 + k * 1.2); const fg = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr);
            fg.addColorStop(0, `rgba(255,255,210,${1 - k})`); fg.addColorStop(0.35, `rgba(255,170,40,${0.9 * (1 - k)})`); fg.addColorStop(1, 'rgba(200,40,0,0)');
            g.fillStyle = fg; g.beginPath(); g.arc(p.x, p.y, rr, 0, Math.PI * 2); g.fill();
          } else if (p.kind === 'spark') {
            g.strokeStyle = `rgba(255,${200 - k * 120},80,${1 - k})`; g.lineWidth = p.r; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); g.stroke();
          } else if (p.kind === 'debris') {
            p.rot! += p.vr! * dt; g.save(); g.translate(p.x, p.y); g.rotate(p.rot!); g.fillStyle = `rgba(${k < 0.3 ? '255,180,90' : '90,100,120'},${1 - k})`; g.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); g.restore();
          } else {
            const rr = p.r * (1 + k * 2.2); g.fillStyle = `rgba(70,70,80,${0.45 * (1 - k)})`; g.beginPath(); g.arc(p.x, p.y, rr, 0, Math.PI * 2); g.fill();
          }
        }
        if (drawPlane) (drawPlane as () => void)();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const localPhase = (() => { if (!round) return 'loading'; if (round.phase === 'betting' && serverNow() >= round.betEnd) return 'running'; return round.phase; })();
  const playerRows = React.useMemo(() => listBets.map(b => (
          <div key={b.uid} className="flex items-center gap-2 px-3 py-[7px] border-b border-white/5 last:border-0">
            {b.sim ? <SimPic b={b} s={24} /> : <SafePic src={b.photo} className="w-[24px] h-[24px] rounded-full object-cover" fallback={<div className="w-[24px] h-[24px] rounded-full bg-[#2481cc] flex items-center justify-center text-[11px] font-extrabold">{(b.name || 'P').charAt(0)}</div>} />}
            <div className="flex-1 min-w-0 text-[12.5px] font-bold truncate">{b.uid === myId ? 'You' : b.name}</div>
            <div className="text-[12px] font-bold tabular-nums text-[#c3cbd6] flex items-center">{b.amount}<TI s={11} /></div>
            <div className="w-[70px] text-right text-[12px] font-extrabold tabular-nums" style={{ color: b.cashed ? '#3ddc84' : localPhase === 'crashed' ? '#ff8a8a' : '#8794a8' }}>{b.cashed ? `+${b.win.toFixed(2)}` : localPhase === 'crashed' ? 'lost' : '—'}</div>
          </div>
        )), [listBets, localPhase, myId]);
  const autoHit = myBet && !myBet.cashed && myBet.auto && localPhase === 'running' && mult >= myBet.auto;
  const cashedAt = myBet?.cashed || (autoHit ? myBet.auto : 0);
  const autoSounded = useRef(0);
  useEffect(() => { if (autoHit && round && autoSounded.current !== round.id) { autoSounded.current = round.id; sfx.coin(); haptic('success'); } }, [autoHit]);

  const placeBet = async () => {
    setErr(''); setBusy(true);
    try { const j = await crashApi('bet', { amount: Number(amount), auto: Number(auto) || 0 }); ctx.setBalance(j.balance); sfx.click(); haptic('medium'); apply(await crashApi('state')); }
    catch (e: any) { setErr(e.message); haptic('error'); } finally { setBusy(false); }
  };
  const cashOut = async () => {
    setErr(''); setBusy(true);
    try { const j = await crashApi('cashout'); ctx.setBalance(j.balance); setWin({ mult: j.mult, win: j.win }); sfx.coin(); haptic('success'); setTimeout(() => setWin(null), 2500); apply(await crashApi('state')); }
    catch (e: any) { setErr(e.message); haptic('error'); } finally { setBusy(false); }
  };

  const secs = round && localPhase === 'betting' ? Math.max(0, (round.betEnd - serverNow()) / 1000) : 0;
  const bigColor = localPhase === 'crashed' ? '#ff5b5b' : cashedAt ? '#3ddc84' : '#fff';
  let btn: React.ReactNode;
  if (localPhase === 'betting' && !myBet) btn = <BigBtn disabled={busy} onClick={placeBet}>Bet {amount || 0}<TI s={16} /></BigBtn>;
  else if (localPhase === 'betting' && myBet) btn = <div className="w-full h-[54px] rounded-[16px] bg-[#1a2230] border border-[#2481cc]/40 text-[#8fc4ff] text-[15px] font-bold flex items-center justify-center">Bet placed · {myBet.amount}<TI s={13} />{myBet.auto ? ` · auto ${fmtX(myBet.auto)}` : ''}</div>;
  else if (localPhase === 'running' && myBet && !cashedAt) btn = <BigBtn disabled={busy} onClick={cashOut} color="#3ddc84" text="#06210f">Cash out {(myBet.amount * mult).toFixed(2)}<TI s={16} /></BigBtn>;
  else if (myBet && cashedAt) btn = <div className="w-full h-[54px] rounded-[16px] bg-[#3ddc84]/15 border border-[#3ddc84]/40 text-[#3ddc84] text-[15px] font-extrabold flex items-center justify-center">Won {(myBet.amount * cashedAt).toFixed(2)}<TI s={13} /> at {fmtX(cashedAt)}</div>;
  else if (localPhase === 'crashed' && myBet) btn = <div className="w-full h-[54px] rounded-[16px] bg-[#ff5b5b]/12 border border-[#ff5b5b]/40 text-[#ff8a8a] text-[15px] font-extrabold flex items-center justify-center">Lost {myBet.amount}<TI s={13} /></div>;
  else btn = <div className="w-full h-[54px] rounded-[16px] bg-[#1a2230] text-[#8794a8] text-[15px] font-bold flex items-center justify-center">Wait for the next round…</div>;

  return (
    <GameShell ctx={ctx} title="Crash">
      <div className="mt-2 flex gap-1.5 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
        {hist.map(h => <button key={h.id} onClick={() => setFair(true)} className="shrink-0 h-[28px] px-2.5 rounded-full bg-[#1a2230] text-[12.5px] font-extrabold tabular-nums border-0" style={{ color: crashColor(h.crash) }}>{fmtX(h.crash)}</button>)}
      </div>
      <div ref={boxRef} className="mt-2 relative h-[265px] rounded-[22px] overflow-hidden border border-white/10" style={{ background: 'radial-gradient(circle at 30% 20%,#23305a 0%,#121820 70%)' }}>
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          {localPhase === 'betting' ? (<>
            <div className="text-[14px] font-bold text-[#8794a8]">Next round in</div>
            <div ref={secsEl} className="text-[46px] font-black tabular-nums text-white">{secs.toFixed(1)}s</div>
            <div className="mt-1 w-[160px] h-[6px] rounded-full bg-white/10 overflow-hidden"><div ref={barEl} className="h-full bg-[#2481cc]" style={{ width: `${Math.min(100, (secs / 7) * 100)}%` }}></div></div>
          </>) : localPhase === 'loading' ? <div className="text-[15px] font-bold text-[#8794a8]">Loading…</div> : (<>
            <div className="text-[56px] font-black tabular-nums leading-none drop-shadow-[0_3px_12px_rgba(0,0,0,.5)]" style={{ color: bigColor }} ref={multEl}>{fmtX(mult)}</div>
            {localPhase === 'crashed' && <div className="mt-2 text-[15px] font-extrabold text-[#ff8a8a]">Crashed!</div>}
          </>)}
        </div>
        {win && <div className="mk-pop absolute left-1/2 -translate-x-1/2 top-3 px-4 py-2 rounded-full bg-[#3ddc84] text-[#06210f] text-[14px] font-extrabold">+{win.win.toFixed(2)}<TI s={13} /> · {fmtX(win.mult)}</div>}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <div>
          <div className="text-[11.5px] font-bold text-[#8794a8] mb-1 flex items-center">Bet<TI s={11} /></div>
          <div className="flex gap-1">
            <input disabled={!!myBet && localPhase === 'betting'} inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} className={fieldCls + ' !h-[40px] !px-2.5 min-w-0'} />
            {[['½', 0.5], ['2x', 2]].map(([l, k]: any) => <button key={l} disabled={!!myBet && localPhase === 'betting'} onClick={() => { sfx.click(); setAmount(String(Math.max(CRASH_MIN_BET, Math.round(Number(amount || 0) * k * 100) / 100))); }} className="mk-press shrink-0 w-[36px] h-[40px] rounded-[11px] bg-[#1a2230] text-[12.5px] font-extrabold text-[#c3cbd6] border-0 disabled:opacity-50">{l}</button>)}
          </div>
        </div>
        <div>
          <div className="text-[11.5px] font-bold text-[#8794a8] mb-1">Auto cash out (x)</div>
          <div className="flex gap-1">
            <input inputMode="decimal" placeholder="Off" value={auto} onChange={e => setAuto(e.target.value.replace(/[^0-9.]/g, ''))} className={fieldCls + ' !h-[40px] !px-2.5 min-w-0'} />
            {['2', '5'].map(v => <button key={v} onClick={() => { sfx.click(); setAuto(v); }} className="mk-press shrink-0 w-[36px] h-[40px] rounded-[11px] bg-[#1a2230] text-[12.5px] font-extrabold text-[#c3cbd6] border-0">{v}x</button>)}
          </div>
        </div>
      </div>
      <div className="mt-2.5 [&>*]:!h-[48px]">{btn}</div>
      <ErrLine err={err} />
      <div className="mt-3 flex items-center justify-between gap-2 whitespace-nowrap">
        <div className="min-w-0 flex items-center text-[13.5px] font-extrabold">Players <span className="ml-1 text-[#8794a8]">{allCount}</span>{allCount > 0 && <span className="ml-1.5 text-[11.5px] font-bold text-[#c3cbd6]">{allTotal}<TI s={11} /></span>}{online > 0 && <span className="ml-1.5 text-[11px] font-bold text-[#3ddc84]">● {online}</span>}</div>
        <button onClick={() => setFair(true)} className="mk-press shrink-0 h-[26px] px-2 rounded-full bg-[#1a2230] text-[11px] font-bold text-[#8fc4ff] border-0 inline-flex items-center gap-1 whitespace-nowrap"><FairIcon size={13} /> Provably fair</button>
      </div>
      <div className="mt-2 rounded-[16px] bg-[#1a2230] overflow-hidden">
        {allCount === 0 && <div className="py-6 text-center text-[13px] text-[#8794a8]">No bets yet this round</div>}
        {playerRows}
        {allCount > listBets.length && <div className="py-2.5 text-center text-[12px] font-bold text-[#8794a8]">+{allCount - listBets.length} more players</div>}
      </div>
      {fair && createPortal(
        <div className="fixed inset-0 z-[70] bg-black/60 flex items-end justify-center mk-fade" onClick={() => setFair(false)}>
          <div className="mk-sheet-in w-full max-w-md bg-[#121820] rounded-t-[26px] border-t border-white/10 px-4 pt-4 pb-8 max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="mx-auto w-10 h-1.5 rounded-full bg-white/20 mb-3"></div>
            <div className="text-[18px] font-extrabold mb-1 flex items-center gap-1.5"><FairIcon size={20} /> Provably fair</div>
            <div className="text-[13px] leading-[19px] text-[#8794a8]">Each round's crash point is made on the Portals server from a secret random key before betting opens. You see the key's fingerprint (SHA-256) during the round and the key itself after the crash, so you can check nothing changed.</div>
            {round && <div className="mt-3 rounded-[12px] bg-[#1a2230] px-3 py-2.5"><div className="text-[11px] font-bold text-[#8794a8]">Current round #{round.id} fingerprint</div><div className="text-[11px] font-mono break-all text-[#c3cbd6]">{round.hash}</div></div>}
            <div className="mt-3 space-y-2">
              {hist.slice(0, 10).map(h => (
                <div key={h.id} className="rounded-[12px] bg-[#1a2230] px-3 py-2.5">
                  <div className="flex justify-between text-[13px] font-extrabold"><span>#{h.id}</span><span style={{ color: crashColor(h.crash) }}>{fmtX(h.crash)}</span></div>
                  <div className="mt-1 text-[10.5px] font-mono break-all text-[#8794a8]">key: {h.seed}</div>
                </div>
              ))}
            </div>
          </div>
        </div>, document.body)}
    </GameShell>
  );
}

// ================= Coinflip =================
function CoinflipGame({ ctx }: { ctx: GameCtx }) {
  const [amount, setAmount] = useState('1'); const [side, setSide] = useState<'heads' | 'tails'>('heads');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [res, setRes] = useState<any>(null);
  const [rot, setRot] = useState(0);
  const play = async () => {
    setErr(''); setRes(null); setBusy(true);
    try {
      const j = await gamesApi('play', { game: 'coinflip', amount: Number(amount), side });
      sfx.flip(); const target = j.side === 'heads' ? 0 : 180; const base = Math.ceil(rot / 360) * 360 + 360 * 5;
      setRot(base + target);
      setTimeout(() => { finish(ctx, j, setRes); setBusy(false); }, 1700);
    } catch (e: any) { setErr(e.message); setBusy(false); }
  };
  const Face = ({ back }: { back?: boolean }) => (
    <div className="absolute inset-0 rounded-full flex items-center justify-center" style={{ backfaceVisibility: 'hidden', transform: back ? 'rotateY(180deg)' : undefined, background: back ? 'radial-gradient(circle at 35% 30%,#d6e4ff,#5b7fd6)' : 'radial-gradient(circle at 35% 30%,#ffe08a,#e0a526)', boxShadow: 'inset 0 0 0 8px rgba(255,255,255,.25), 0 10px 30px rgba(0,0,0,.4)' }}>
      {back ? <span className="text-[28px] font-black text-white">Portals</span> : <TonIcon size={84} />}
    </div>
  );
  return <GameShell ctx={ctx} title="Coinflip">
    <div className="mt-6 flex justify-center" style={{ perspective: 800 }}>
      <div className="relative w-[170px] h-[170px]" style={{ transformStyle: 'preserve-3d', transform: `rotateY(${rot}deg)`, transition: 'transform 1.6s cubic-bezier(.2,.8,.2,1)' }}><Face /><Face back /></div>
    </div>
    <div className="mt-6 grid grid-cols-2 gap-2">
      {(['heads', 'tails'] as const).map(s => <button key={s} disabled={busy} onClick={() => { sfx.click(); setSide(s); }} className={`mk-press h-[48px] rounded-[14px] text-[15px] font-extrabold border-2 ${side === s ? 'border-[#2481cc] bg-[#1a2230] text-white' : 'border-transparent bg-[#1a2230] text-[#8794a8]'}`}>{s === 'heads' ? <TonIcon size={15} /> : 'Portals'} · 1.94x</button>)}
    </div>
    <div className="mt-3"><BetInput ctx={ctx} amount={amount} setAmount={setAmount} disabled={busy} /></div>
    <div className="mt-3"><BigBtn disabled={busy} onClick={play}>{busy ? 'Flipping…' : <>Flip for {amount || 0}<TI s={16} /></>}</BigBtn></div>
    <ErrLine err={err} /><ResultBar res={res} /><FairNote />
  </GameShell>;
}

// ================= Trading =================
function TradingGame({ ctx }: { ctx: GameCtx }) {
  const [amount, setAmount] = useState('1'); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [res, setRes] = useState<any>(null);
  const [path, setPath] = useState<number[]>([100]); const [shown, setShown] = useState(1);
  const play = async (dir: 'up' | 'down') => {
    setErr(''); setRes(null); setBusy(true);
    try {
      const j = await gamesApi('play', { game: 'trading', amount: Number(amount), dir });
      setPath(j.candle.path); setShown(1);
      let i = 1; const iv = setInterval(() => { i++; setShown(i); sfx.tick(); if (i >= j.candle.path.length) { clearInterval(iv); finish(ctx, j, setRes); setBusy(false); } }, 160);
    } catch (e: any) { setErr(e.message); setBusy(false); }
  };
  const pts = path.slice(0, shown); const min = Math.min(94, ...path), max = Math.max(106, ...path);
  const X = (i: number) => 10 + (i / Math.max(12, path.length - 1)) * 300; const Y = (v: number) => 190 - ((v - min) / (max - min)) * 170;
  const last = pts[pts.length - 1]; const up = last >= 100;
  return <GameShell ctx={ctx} title="Trading">
    <div className="mt-3 rounded-[22px] overflow-hidden border border-white/10 bg-[#0d1f18]">
      <svg viewBox="0 0 320 200" className="w-full h-[220px]">
        {[40, 80, 120, 160].map(y => <line key={y} x1="0" x2="320" y1={y} y2={y} stroke="#fff" opacity=".06" />)}
        <line x1="0" x2="320" y1={Y(100)} y2={Y(100)} stroke="#fff" strokeDasharray="4 4" opacity=".35" />
        <polyline points={pts.map((v, i) => `${X(i)},${Y(v)}`).join(' ')} fill="none" stroke={up ? '#3ddc84' : '#ff5b5b'} strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={X(pts.length - 1)} cy={Y(last)} r="6" fill={up ? '#3ddc84' : '#ff5b5b'} />
      </svg>
    </div>
    <div className="mt-2 text-center text-[13px] font-bold text-[#8794a8]">Will the price close above or below the start?</div>
    <div className="mt-3"><BetInput ctx={ctx} amount={amount} setAmount={setAmount} disabled={busy} /></div>
    <div className="mt-3 grid grid-cols-2 gap-2">
      <BigBtn disabled={busy} onClick={() => play('up')} color="#3ddc84" text="#06210f">▲ Up · 1.94x</BigBtn>
      <BigBtn disabled={busy} onClick={() => play('down')} color="#ff5b5b">▼ Down · 1.94x</BigBtn>
    </div>
    <ErrLine err={err} /><ResultBar res={res} /><FairNote />
  </GameShell>;
}

// ================= Wheel =================
function WheelGame({ ctx }: { ctx: GameCtx }) {
  const [amount, setAmount] = useState('1'); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [res, setRes] = useState<any>(null);
  const [rot, setRot] = useState(0); const n = WHEEL_SEGS.length; const seg = 360 / n;
  const colorOf = (m: number) => m === 0 ? '#2a3346' : m < 1.5 ? '#3d8bff' : m < 2 ? '#3ddc84' : m < 3 ? '#ffd23f' : m < 4 ? '#ff8a3d' : '#ff5b8a';
  const play = async () => {
    setErr(''); setRes(null); setBusy(true);
    try {
      const j = await gamesApi('play', { game: 'wheel', amount: Number(amount) });
      const target = 360 - (j.index * seg + seg / 2); const base = Math.ceil(rot / 360) * 360 + 360 * 6;
      setRot(base + target);
      let k = 0; const iv = setInterval(() => { k++; sfx.spin(); if (k > 30) clearInterval(iv); }, 60 + k * 3);
      setTimeout(() => { finish(ctx, j, setRes); setBusy(false); }, 4200);
    } catch (e: any) { setErr(e.message); setBusy(false); }
  };
  return <GameShell ctx={ctx} title="Wheel">
    <div className="mt-4 relative mx-auto w-[280px] h-[280px]">
      <svg viewBox="-110 -110 220 220" className="w-full h-full" style={{ transform: `rotate(${rot}deg)`, transition: 'transform 4s cubic-bezier(.15,.85,.2,1)' }}>
        {WHEEL_SEGS.map((m, i) => { const a1 = (i * seg - 90) * Math.PI / 180, a2 = ((i + 1) * seg - 90) * Math.PI / 180, am = (a1 + a2) / 2;
          return <g key={i}><path d={`M0 0 L${100 * Math.cos(a1)} ${100 * Math.sin(a1)} A100 100 0 0 1 ${100 * Math.cos(a2)} ${100 * Math.sin(a2)} Z`} fill={colorOf(m)} stroke="#121820" strokeWidth="1.5" />
            <text x={72 * Math.cos(am)} y={72 * Math.sin(am)} fontSize="9" fontWeight="900" fill="#fff" textAnchor="middle" dominantBaseline="middle" transform={`rotate(${i * seg + seg / 2} ${72 * Math.cos(am)} ${72 * Math.sin(am)})`}>{m ? m + 'x' : '0'}</text></g>; })}
        <circle r="100" fill="none" stroke="#fff" strokeWidth="4" /><circle r="16" fill="#121820" stroke="#fff" strokeWidth="3" />
      </svg>
      <div className="absolute left-1/2 -translate-x-1/2 -top-1 w-0 h-0" style={{ borderLeft: '12px solid transparent', borderRight: '12px solid transparent', borderTop: '22px solid #fff', filter: 'drop-shadow(0 2px 4px rgba(0,0,0,.5))' }}></div>
    </div>
    <div className="mt-4"><BetInput ctx={ctx} amount={amount} setAmount={setAmount} disabled={busy} /></div>
    <div className="mt-3"><BigBtn disabled={busy} onClick={play}>{busy ? 'Spinning…' : <>Spin for {amount || 0}<TI s={16} /></>}</BigBtn></div>
    <ErrLine err={err} /><ResultBar res={res} /><FairNote />
  </GameShell>;
}

// ================= Blocks =================
function BlocksGame({ ctx }: { ctx: GameCtx }) {
  const [amount, setAmount] = useState('1'); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [res, setRes] = useState<any>(null);
  const [boxes, setBoxes] = useState<number[] | null>(null); const [pick, setPick] = useState(-1);
  const play = async (i: number) => {
    if (busy) return; setErr(''); setRes(null); setBoxes(null); setPick(i); setBusy(true); sfx.click();
    try { const j = await gamesApi('play', { game: 'blocks', amount: Number(amount), pick: i }); setTimeout(() => { setBoxes(j.boxes); finish(ctx, j, setRes); setBusy(false); }, 500); }
    catch (e: any) { setErr(e.message); setBusy(false); setPick(-1); }
  };
  const cols = ['#ff8a3d', '#b06bff', '#3ddc84'];
  return <GameShell ctx={ctx} title="Blocks">
    <div className="mt-6 text-center text-[13px] font-bold text-[#8794a8]">Pick a box: one has 2.4x, one 0.5x, one is empty</div>
    <div className="mt-4 grid grid-cols-3 gap-3">
      {[0, 1, 2].map(i => { const open = boxes !== null; const m = open ? boxes![i] : null;
        return <button key={i} onClick={() => play(i)} disabled={busy} className={`mk-press aspect-square rounded-[20px] border-[3px] flex flex-col items-center justify-center text-white font-black ${pick === i ? 'border-white' : 'border-transparent'} ${busy && pick === i && !open ? 'animate-pulse' : ''}`}
          style={{ background: open ? (m! >= 2 ? '#3ddc84' : m! > 0 ? '#3d8bff' : '#2a3346') : cols[i], transition: 'background .3s' }}>
          <span className="text-[34px]">{open ? (m! >= 2 ? '💎' : m! > 0 ? '🪙' : '💨') : '?'}</span>
          {open && <span className="text-[15px]">{m}x</span>}
        </button>; })}
    </div>
    <div className="mt-5"><BetInput ctx={ctx} amount={amount} setAmount={setAmount} disabled={busy} /></div>
    <ErrLine err={err} /><ResultBar res={res} /><FairNote />
  </GameShell>;
}

// ================= Escape (plinko) =================
function EscapeGame({ ctx }: { ctx: GameCtx }) {
  const [amount, setAmount] = useState('1'); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [res, setRes] = useState<any>(null);
  const [ball, setBall] = useState<{ x: number; y: number } | null>(null); const [bucket, setBucket] = useState(-1);
  const ROWS = 10, W = 320, gap = 27, top = 24;
  const pegX = (r: number, c: number) => W / 2 + (c - r / 2) * gap; const pegY = (r: number) => top + r * 24;
  const play = async () => {
    setErr(''); setRes(null); setBucket(-1); setBusy(true);
    try {
      const j = await gamesApi('play', { game: 'escape', amount: Number(amount) });
      let r = 0, c = 0; setBall({ x: W / 2, y: 6 });
      const step = () => {
        if (r === ROWS) { setBucket(j.bucket); setBall({ x: pegX(ROWS, c), y: pegY(ROWS) + 4 }); finish(ctx, j, setRes); setBusy(false); return; }
        c += j.path[r]; r++; setBall({ x: pegX(r, c) , y: pegY(r) - 10 }); sfx.tick(); setTimeout(step, 150);
      };
      setTimeout(step, 150);
    } catch (e: any) { setErr(e.message); setBusy(false); }
  };
  return <GameShell ctx={ctx} title="Escape">
    <div className="mt-3 rounded-[22px] overflow-hidden border border-white/10" style={{ background: 'radial-gradient(circle at 50% 0%,#3b1d8a,#120a3d)' }}>
      <svg viewBox={`0 0 ${W} 300`} className="w-full">
        {Array.from({ length: ROWS }).map((_, r) => Array.from({ length: r + 1 }).map((__, c) => <circle key={`${r}-${c}`} cx={pegX(r, c) } cy={pegY(r) + 4} r="3.5" fill="#fff" opacity=".7" />))}
        {PLINKO_MULTS.map((m, i) => <g key={i}><rect x={pegX(ROWS, i) - 13} y={pegY(ROWS) + 2} width="26" height="20" rx="5" fill={m >= 5 ? '#ff5b5b' : m >= 1.4 ? '#ffd23f' : '#3ddc84'} opacity={bucket === i ? 1 : 0.75} stroke={bucket === i ? '#fff' : 'none'} strokeWidth="2" />
          <text x={pegX(ROWS, i)} y={pegY(ROWS) + 15} fontSize="8.5" fontWeight="900" textAnchor="middle" fill="#1a1030">{m}</text></g>)}
        {ball && <circle cx={ball.x} cy={ball.y} r="8" fill="#ff5bd8" stroke="#fff" strokeWidth="2" style={{ transition: 'cx .15s ease-in, cy .15s ease-in' }} />}
      </svg>
    </div>
    <div className="mt-3"><BetInput ctx={ctx} amount={amount} setAmount={setAmount} disabled={busy} /></div>
    <div className="mt-3"><BigBtn disabled={busy} onClick={play}>{busy ? 'Dropping…' : <>Drop for {amount || 0}<TI s={16} /></>}</BigBtn></div>
    <ErrLine err={err} /><ResultBar res={res} /><FairNote />
  </GameShell>;
}

// ---- shared hook for step games (mines / ladder / snakes) ----
function useStepGame(ctx: GameCtx, game: string) {
  const [sess, setSess] = useState<any>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [res, setRes] = useState<any>(null); const [end, setEnd] = useState<any>(null);
  useEffect(() => { gamesApi('session', { game }).then(j => { setSess(j.session); ctx.setBalance(j.balance); }).catch(() => {}); }, []);
  const call = async (action: string, extra: any = {}) => {
    setErr(''); setBusy(true);
    try {
      const j = await gamesApi(action, { game, ...extra });
      if (action === 'start') { setRes(null); setEnd(null); }
      if (j.done) { setSess(null); setEnd(j); finish(ctx, j, setRes); }
      else { if (j.session) setSess(j.session); if (typeof j.balance === 'number') ctx.setBalance(j.balance); }
      return j;
    } catch (e: any) { setErr(e.message); haptic('error'); return null; } finally { setBusy(false); }
  };
  return { sess, busy, err, res, end, call, setEnd };
}

// ================= Mines =================
function MinesGame({ ctx }: { ctx: GameCtx }) {
  const [amount, setAmount] = useState('1'); const [mines, setMines] = useState(3);
  const { sess, busy, err, res, end, call } = useStepGame(ctx, 'mines');
  const opened: number[] = sess?.opened || end?.opened || [];
  const bombs: number[] = end?.reveal || [];
  const tap = async (i: number) => { if (!sess || busy || opened.includes(i)) return; const j = await call('move', { tile: i }); if (j && !j.done) { sfx.coin(); haptic('light'); } if (j?.done && !j.won) sfx.boom(); };
  return <GameShell ctx={ctx} title="Mines">
    {sess && <div className="mt-3 flex justify-between text-[13px] font-bold"><span className="text-[#8794a8]">Now <b className="text-[#3ddc84]">{fmtX(sess.mult)}</b></span><span className="text-[#8794a8]">Next <b className="text-white">{fmtX(sess.next)}</b></span></div>}
    <div className="mt-3 grid grid-cols-5 gap-2 p-2.5 rounded-[20px] bg-[#1a2230]">
      {Array.from({ length: 25 }).map((_, i) => { const isOpen = opened.includes(i), isBomb = bombs.includes(i), hit = end?.hit === i;
        return <button key={i} onClick={() => tap(i)} className="mk-press aspect-square rounded-[12px] border-0 flex items-center justify-center text-[24px]"
          style={{ background: hit ? '#ff4d6d' : isOpen ? '#3ddc84' : isBomb ? '#3a2030' : sess ? '#2a3a5c' : '#232c3d', transition: 'background .2s' }}>
          {isOpen ? '💎' : isBomb ? '💣' : ''}</button>; })}
    </div>
    {!sess ? (<>
      <div className="mt-3"><BetInput ctx={ctx} amount={amount} setAmount={setAmount} disabled={busy} /></div>
      <div className="mt-2.5 text-[12px] font-bold text-[#8794a8] mb-1">Mines</div>
      <div className="flex gap-1.5">{[1, 3, 5, 10, 24].map(m => <button key={m} onClick={() => { sfx.click(); setMines(m); }} className={`mk-press flex-1 h-[40px] rounded-[12px] text-[14px] font-extrabold border-2 ${mines === m ? 'border-[#2481cc] bg-[#1a2230] text-white' : 'border-transparent bg-[#1a2230] text-[#8794a8]'}`}>{m}</button>)}</div>
      <div className="mt-3"><BigBtn disabled={busy} onClick={() => call('start', { amount: Number(amount), mines })}>Start · {amount || 0}<TI s={16} /></BigBtn></div>
    </>) : (
      <div className="mt-3"><BigBtn disabled={busy || !sess.opened.length} onClick={() => call('cashout')} color="#3ddc84" text="#06210f">{sess.opened.length ? <>Cash out {(sess.amount * sess.mult).toFixed(2)}<TI s={16} /></> : 'Open a tile'}</BigBtn></div>
    )}
    <ErrLine err={err} /><ResultBar res={res} /><FairNote />
  </GameShell>;
}

// ================= Ladder =================
function LadderGame({ ctx }: { ctx: GameCtx }) {
  const [amount, setAmount] = useState('1');
  const { sess, busy, err, res, end, call } = useStepGame(ctx, 'ladder');
  const ROWS = 8; const row = sess?.row ?? (end ? (end.picks?.length ?? 0) : -1);
  const picks: number[] = sess?.picks || end?.picks || []; const bad: number[] = end?.reveal || [];
  const mult = (k: number) => Math.floor(0.97 * Math.pow(1.5, k) * 100) / 100;
  const tap = async (r: number, c: number) => { if (!sess || busy || r !== sess.row) return; const j = await call('move', { col: c }); if (j && !j.done) { sfx.coin(); haptic('light'); } };
  return <GameShell ctx={ctx} title="Ladder">
    <div className="mt-3 flex flex-col-reverse gap-1.5 p-2.5 rounded-[20px] bg-[#1a1440]">
      {Array.from({ length: ROWS }).map((_, r) => (
        <div key={r} className="flex items-center gap-1.5">
          <div className="w-[52px] text-[12px] font-extrabold tabular-nums text-[#8f86d6]">{fmtX(mult(r + 1))}</div>
          {[0, 1, 2].map(c => { const picked = picks[r] === c, isBad = bad.length && bad[r] === c, hit = end && !end.won && end.row === r && end.col === c, active = sess && r === sess.row;
            return <button key={c} onClick={() => tap(r, c)} className="mk-press flex-1 h-[38px] rounded-[10px] border-0 text-[18px] text-white font-black"
              style={{ background: hit ? '#ff4d6d' : picked ? '#3ddc84' : isBad ? '#4a2440' : active ? '#4a3bb8' : '#2a2370', boxShadow: active ? '0 0 0 2px #8f86ff inset' : undefined }}>
              {hit || isBad ? '✕' : picked ? '✓' : ''}</button>; })}
        </div>))}
    </div>
    {!sess ? (<>
      <div className="mt-3"><BetInput ctx={ctx} amount={amount} setAmount={setAmount} disabled={busy} /></div>
      <div className="mt-3"><BigBtn disabled={busy} onClick={() => call('start', { amount: Number(amount) })}>Start · {amount || 0}<TI s={16} /></BigBtn></div>
    </>) : (
      <div className="mt-3"><BigBtn disabled={busy || !sess.row} onClick={() => call('cashout')} color="#3ddc84" text="#06210f">{sess.row ? <>Cash out {(sess.amount * sess.mult).toFixed(2)}<TI s={16} /></> : 'Pick a tile in the bottom row'}</BigBtn></div>
    )}
    <ErrLine err={err} /><ResultBar res={res} /><FairNote />
  </GameShell>;
}

// ================= Snakes (dice) =================
function SnakesGame({ ctx }: { ctx: GameCtx }) {
  const [amount, setAmount] = useState('1'); const [die, setDie] = useState(6); const [rolling, setRolling] = useState(false);
  const { sess, busy, err, res, end, call } = useStepGame(ctx, 'snakes');
  const steps = sess?.steps ?? (end ? (end.rolls?.length || 1) - 1 : 0);
  const roll = async () => {
    setRolling(true); sfx.dice();
    const iv = setInterval(() => setDie(1 + Math.floor(Math.random() * 6)), 70);
    const j = await call('move');
    setTimeout(() => { clearInterval(iv); setRolling(false); if (j) { setDie(j.die); if (!j.done) { sfx.coin(); haptic('light'); } } }, 600);
  };
  const pips: Record<number, number[][]> = { 1: [[50, 50]], 2: [[28, 28], [72, 72]], 3: [[28, 28], [50, 50], [72, 72]], 4: [[28, 28], [72, 28], [28, 72], [72, 72]], 5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]], 6: [[28, 25], [72, 25], [28, 50], [72, 50], [28, 75], [72, 75]] };
  return <GameShell ctx={ctx} title="Snakes">
    <div className="mt-3 rounded-[22px] p-3 bg-[#0f3d29]">
      <div className="grid grid-cols-6 gap-1.5">
        {Array.from({ length: 18 }).map((_, i) => <div key={i} className="aspect-square rounded-[9px] flex items-center justify-center text-[16px]" style={{ background: i < steps ? '#3ddc84' : '#185c3c' }}>
          {end && !end.won && i === steps ? '🐍' : i === steps - 1 && sess ? '🟢' : ''}</div>)}
      </div>
      <div className="mt-4 flex justify-center">
        <svg viewBox="0 0 100 100" className={`w-[96px] h-[96px] ${rolling ? 'animate-spin' : ''}`} style={{ animationDuration: '.5s' }}>
          <rect x="4" y="4" width="92" height="92" rx="18" fill={end && !end.won ? '#ff4d6d' : '#fff'} />
          {pips[die].map(([x, y], k) => <circle key={k} cx={x} cy={y} r="8" fill={end && !end.won ? '#fff' : '#1b1b1b'} />)}
        </svg>
      </div>
      <div className="mt-2 text-center text-[12.5px] font-bold text-[#9fd8b8]">Roll 2–6 to climb, a 1 is a snake bite 🐍</div>
    </div>
    {sess && <div className="mt-3 flex justify-between text-[13px] font-bold"><span className="text-[#8794a8]">Now <b className="text-[#3ddc84]">{fmtX(sess.mult)}</b></span><span className="text-[#8794a8]">Next <b className="text-white">{fmtX(sess.next)}</b></span></div>}
    {!sess ? (<>
      <div className="mt-3"><BetInput ctx={ctx} amount={amount} setAmount={setAmount} disabled={busy} /></div>
      <div className="mt-3"><BigBtn disabled={busy} onClick={() => call('start', { amount: Number(amount) })}>Start · {amount || 0}<TI s={16} /></BigBtn></div>
    </>) : (
      <div className="mt-3 grid grid-cols-2 gap-2">
        <BigBtn disabled={busy || rolling} onClick={roll}>🎲 Roll</BigBtn>
        <BigBtn disabled={busy || rolling || !sess.steps} onClick={() => call('cashout')} color="#3ddc84" text="#06210f">{sess.steps ? `Take ${(sess.amount * sess.mult).toFixed(2)}` : 'Roll first'}</BigBtn>
      </div>
    )}
    <ErrLine err={err} /><ResultBar res={res} /><FairNote />
  </GameShell>;
}

// ================= Arena / Race (PvP pot) =================
function PotGame({ ctx, room }: { ctx: GameCtx; room: 'arena' | 'race' }) {
  const [round, setRound] = useState<any>(null); const [hist, setHist] = useState<any[]>([]);
  const [amount, setAmount] = useState('1'); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const [, force] = useState(0); const offset = useRef(0); const ref = useRef<any>(null); const doneSeen = useRef(0);
  const myId = ctx.me?.id;
  const apply = (j: any) => {
    if (j.round) { offset.current = j.round.now - Date.now(); ref.current = j.round; setRound(j.round);
      if (j.round.phase === 'done' && doneSeen.current !== j.round.id) { doneSeen.current = j.round.id; setTimeout(() => { if (j.round.winner === myId) { sfx.win(); haptic('success'); } else if (j.round.players.some((p: any) => p.uid === myId)) sfx.lose(); }, room === 'arena' ? 4600 : 5200); } }
    if (j.hist) setHist(j.hist); if (typeof j.balance === 'number') ctx.setBalance(j.balance);
  };
  useEffect(() => {
    let alive = true, t: any;
    const load = async (first = false) => {
      let wait = 3000;
      try {
        const prev = ref.current;
        const j = await gamesApi('potState', { game: room, withHist: first || (prev && prev.phase === 'done'), withBal: first || (prev && prev.phase === 'done') });
        if (!alive) return; apply(j); setErr('');
        const r = j.round, now = r.now;
        wait = r.phase === 'waiting' ? 3000 : r.phase === 'open' ? Math.max(300, Math.min(2000, r.endAt - now + 150)) : Math.max(500, r.nextAt - now + 200);
      } catch (e: any) { if (alive) setErr(e.message); }
      if (alive) t = setTimeout(() => load(), wait);
    };
    load(true);
    const tk = setInterval(() => force(x => x + 1), 250);
    return () => { alive = false; clearTimeout(t); clearInterval(tk); };
  }, []);
  const join = async () => {
    setErr(''); setBusy(true);
    try { const j = await gamesApi('potJoin', { game: room, amount: Number(amount) }); apply(j); sfx.coin(); haptic('medium'); }
    catch (e: any) { setErr(e.message); haptic('error'); } finally { setBusy(false); }
  };
  const players: any[] = round?.players || []; const total = round?.total || 0;
  const color = (i: number) => PLAYER_COLORS[i % PLAYER_COLORS.length];
  const left = round?.phase === 'open' ? Math.max(0, (round.endAt - (Date.now() + offset.current)) / 1000) : 0;
  const mine = players.find(p => p.uid === myId);
  const winnerIdx = round?.phase === 'done' ? players.findIndex(p => p.uid === round.winner) : -1;
  const spinDeg = round?.phase === 'done' ? 360 * 6 + (360 - (round.ticket / total) * 360) : 0;

  const header = round?.phase === 'done'
    ? <div className="text-[15px] font-extrabold text-[#ffd23f]">{winnerIdx >= 0 ? <>{players[winnerIdx].uid === myId ? 'You' : players[winnerIdx].name} won {round.prize}<TI s={14} /></> : ''}</div>
    : round?.phase === 'open' ? <div className="text-[15px] font-extrabold text-white">Starts in <span className="tabular-nums">{left.toFixed(0)}s</span></div>
    : <div className="text-[14px] font-bold text-[#8794a8]">Waiting for players — the timer starts with the first bet</div>;

  let a = 0;
  return <GameShell ctx={ctx} title={room === 'arena' ? 'Arena' : 'Race'}>
    <div className="mt-3 rounded-[22px] p-3 border border-white/10" style={{ background: room === 'arena' ? 'radial-gradient(circle at 50% 30%,#1f5cff,#0d1c4a)' : 'radial-gradient(circle at 50% 30%,#6b2bd9,#1d0c3d)' }}>
      <div className="text-center mb-2">{header}</div>
      {room === 'arena' ? (
        <div className="relative mx-auto w-[230px] h-[230px]">
          <svg viewBox="-110 -110 220 220" className="w-full h-full" style={{ transform: `rotate(${round?.phase === 'done' ? spinDeg : 0}deg)`, transition: round?.phase === 'done' ? 'transform 4.5s cubic-bezier(.15,.85,.2,1)' : 'none' }}>
            {players.length === 0 && <circle r="100" fill="#ffffff14" />}
            {players.length === 1 && <circle r="100" fill={color(0)} />}
            {players.length > 1 && players.map((p, i) => { const s = (p.amount / total) * 360, a1 = (a - 90) * Math.PI / 180, a2 = (a + s - 90) * Math.PI / 180; a += s;
              return <path key={p.uid} d={`M0 0 L${100 * Math.cos(a1)} ${100 * Math.sin(a1)} A100 100 0 ${s > 180 ? 1 : 0} 1 ${100 * Math.cos(a2)} ${100 * Math.sin(a2)} Z`} fill={color(i)} stroke="#0d1c4a" strokeWidth="2" />; })}
            <circle r="54" fill="#0d1c4a" />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <div className="text-[12px] font-bold text-[#8fb4ff]">Pot</div>
            <div className="text-[24px] font-black tabular-nums">{fmtTon(total)}</div>
            <TonIcon size={14} />
          </div>
          <div className="absolute left-1/2 -translate-x-1/2 -top-1 w-0 h-0" style={{ borderLeft: '11px solid transparent', borderRight: '11px solid transparent', borderTop: '20px solid #fff' }}></div>
        </div>
      ) : (
        <div className="space-y-2 py-1">
          {players.length === 0 && <div className="py-10 text-center text-[13px] text-[#b8a6e6]">No racers yet</div>}
          {players.map((p, i) => {
            const done = round?.phase === 'done'; const isW = p.uid === round?.winner;
            const seedish = ((p.uid * 9301 + round.id * 49297) % 233280) / 233280; const pos = done ? (isW ? 100 : 62 + seedish * 30) : 0;
            return <div key={p.uid} className="relative h-[40px] rounded-full bg-white/8 overflow-hidden" style={{ background: 'rgba(255,255,255,.07)' }}>
              <div className="absolute right-0 top-0 bottom-0 w-[8px]" style={{ background: 'repeating-linear-gradient(0deg,#fff 0 6px,#111 6px 12px)' }}></div>
              <div className="absolute top-1/2 -translate-y-1/2 flex items-center gap-1.5" style={{ left: `calc(${pos}% * 0.86)`, transition: done ? `left ${isW ? 4.8 : 5.2}s cubic-bezier(.35,.1,.25,1)` : 'none' }}>
                <SafePic src={p.photo} className="w-[32px] h-[32px] rounded-full object-cover border-2" fallback={<div className="w-[32px] h-[32px] rounded-full flex items-center justify-center text-[13px] font-extrabold border-2 border-white" style={{ background: color(i) }}>{(p.name || 'P').charAt(0)}</div>} />
              </div>
              <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-extrabold text-white/70">{((p.amount / total) * 100).toFixed(0)}%</div>
            </div>;
          })}
        </div>
      )}
    </div>
    <div className="mt-3"><BetInput ctx={ctx} amount={amount} setAmount={setAmount} disabled={busy || round?.phase === 'done'} label={mine ? <span className="inline-flex items-center">Add more (you have {mine.amount}<TI s={11} /> in)</span> : <span className="inline-flex items-center">Your bet<TI s={11} /></span>} /></div>
    <div className="mt-3"><BigBtn disabled={busy || round?.phase === 'done' || (round?.phase === 'open' && left < 2)} onClick={join}>{round?.phase === 'done' ? 'Next round soon…' : mine ? <>Add {amount || 0}<TI s={16} /></> : <>Join with {amount || 0}<TI s={16} /></>}</BigBtn></div>
    <ErrLine err={err} />
    <div className="mt-2 text-center text-[12px] text-[#8794a8]">Your chance = your share of the pot. Winner takes the pot minus 5%. Needs 2+ players, otherwise bets are refunded.</div>
    <div className="mt-4 text-[15px] font-extrabold">Players <span className="text-[#8794a8]">{players.length}</span></div>
    <div className="mt-2 rounded-[16px] bg-[#1a2230] overflow-hidden">
      {players.length === 0 && <div className="py-6 text-center text-[13px] text-[#8794a8]">Be the first to join</div>}
      {players.map((p, i) => <div key={p.uid} className="flex items-center gap-2.5 px-3 py-2.5 border-b border-white/5 last:border-0">
        <span className="w-[10px] h-[10px] rounded-full shrink-0" style={{ background: color(i) }}></span>
        <SafePic src={p.photo} className="w-[30px] h-[30px] rounded-full object-cover" fallback={<div className="w-[30px] h-[30px] rounded-full bg-[#2481cc] flex items-center justify-center text-[13px] font-extrabold">{(p.name || 'P').charAt(0)}</div>} />
        <div className="flex-1 min-w-0 text-[14px] font-bold truncate">{p.uid === myId ? 'You' : p.name}{round?.phase === 'done' && p.uid === round.winner ? ' 👑' : ''}</div>
        <div className="text-[13px] font-bold tabular-nums text-[#c3cbd6]">{p.amount}<TI s={12} /></div>
        <div className="w-[44px] text-right text-[12px] font-extrabold text-[#8794a8]">{((p.amount / total) * 100).toFixed(0)}%</div>
      </div>)}
    </div>
    {hist.length > 0 && <>
      <div className="mt-4 text-[15px] font-extrabold">Last winners</div>
      <div className="mt-2 rounded-[16px] bg-[#1a2230] overflow-hidden">
        {hist.slice(0, 6).map(h => <div key={h.id} className="flex items-center justify-between px-3 py-2 border-b border-white/5 last:border-0 text-[13px]">
          <span className="font-bold truncate">#{h.id} {h.winner}</span><span className="font-extrabold text-[#ffd23f] tabular-nums">{h.prize}<TI s={12} /> · {(h.chance * 100).toFixed(0)}%</span></div>)}
      </div>
    </>}
    <FairNote />
  </GameShell>;
}

