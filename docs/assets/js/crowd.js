// Crowd input for the storm.
//
// A crowd source (the simulator below, or later a live feed from an overhead camera) sends
// "crowd frames": where people are, how much they move, and discrete events such as a burst of
// raised hands. The feedback engine turns those frames into slow, smoothed values that the
// renderer in main.js reads from Crowd.fx every animation frame.
//
// Floor coordinates are 0..1 on both axes, x to the right and y down, as seen by a camera looking
// straight down. They map onto the square satellite frame (top of the floor = top of the image).
//
// Crowd frame (also the JSON a live feed sends, one message per frame, ideally 10-15 per second):
// {
//   "t": 12.3,                        seconds, any clock
//   "people": 42,                     head count
//   "points": [[x, y], ...],          optional, one per detected person (or blob centre)
//   "density": {"w":12,"h":12,"v":[...]}  optional, people per cell, row-major; used if no points
//   "motion": 0.31,                   0..1, how much the room is moving (frame difference / flow)
//   "centroid": [x, y],               optional, computed from points if missing
//   "events": [{"kind": "burst", "x": 0.4, "y": 0.6, "strength": 0.8}]
// }
// Event kinds: "burst" (hands up / jump cluster), "surge" (sudden rise in motion). Others are ignored.
window.Crowd = (() => {
  const G = 12;                                   // density grid size
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const ease = (cur, tgt, dt, tau) => cur + (tgt - cur) * (1 - Math.exp(-dt / tau));
  const EQUATOR_Y = 11 / 30;                      // frame spans 11°N (top) to 19°S (bottom)

  // ---------- options (the UI writes these) ----------
  const opts = {
    source: 'sim',                                // 'off' | 'sim' | 'live'
    clock: 'fast',                                // 'real' | 'fast' (1 minute = 1 hour from 21:00)
    pressure: { on: true, amt: 0.5 },
    momentum: { on: true, amt: 0.5 },
    convection: { on: true, amt: 0.6 },
    lightning: { on: true },
    steer: { on: false, amt: 0.5 },
    heat: { on: true, amt: 0.5 }
  };

  // ---------- feedback engine ----------
  const fx = {
    rateMul: 1, turb: 0, pan: [0, 0], heat: 0,
    vort: new Float32Array(16),                   // 4 × (x, y, twist, unused)
    bursts: new Float32Array(24),                 // 6 × (x, y, amp, radius)
    bolt: [0, 0, 0],                              // x, y, intensity
    clockH: 21, people: 0, motion: 0
  };
  let frame = null, frameAge = 1e9;
  const density = new Float32Array(G * G);
  const slots = [0, 1, 2, 3].map(() => ({ x: 0.5, y: 0.5, s: 0, tx: 0.5, ty: 0.5, ts: 0, had: false }));
  const bursts = [];                              // {x, y, strength, age}
  let motionS = 0, surge = 0, panX = 0, panY = 0, energyInt = 0, heatS = 0, fastClock0 = performance.now() / 1000;
  let bolt = null, nextBoltCheck = 0;

  function ingest(f) {
    frame = f; frameAge = 0;
    // density grid: from points if we have them, else from the frame's own grid
    density.fill(0);
    if (f.points && f.points.length) {
      for (const [x, y] of f.points) {
        const gx = clamp(x, 0, 0.9999) * G, gy = clamp(y, 0, 0.9999) * G;
        density[(gy | 0) * G + (gx | 0)] += 1;
      }
    } else if (f.density && f.density.v) {
      const { w, h, v } = f.density;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++)
        density[Math.min(G - 1, (j * G / h) | 0) * G + Math.min(G - 1, (i * G / w) | 0)] += v[j * w + i] || 0;
    }
    const people = f.people != null ? f.people : (f.points ? f.points.length : 0);
    // clusters: local maxima of the 3×3 box sum
    const box = new Float32Array(G * G);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      let s = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < G && y < G) s += density[y * G + x]; }
      box[j * G + i] = s;
    }
    const found = [], need = Math.max(5, 0.18 * people);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const s = box[j * G + i]; if (s < need) continue;
      let peak = true;
      for (let b = -1; b <= 1 && peak; b++) for (let a = -1; a <= 1; a++) {
        if (!a && !b) continue; const x = i + a, y = j + b;
        if (x >= 0 && y >= 0 && x < G && y < G && (box[y * G + x] > s || (box[y * G + x] === s && y * G + x < j * G + i))) { peak = false; break; }
      }
      if (!peak) continue;
      let cx = 0, cy = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < G && y < G) { const d = density[y * G + x]; cx += (x + 0.5) * d; cy += (y + 0.5) * d; } }
      found.push({ x: cx / s / G, y: cy / s / G, s: clamp((s - 0.6 * need) / (0.3 * Math.max(people, 12)), 0, 1) });
    }
    found.sort((a, b) => b.s - a.s); found.length = Math.min(found.length, 4);
    // match clusters to the 4 vortex slots so each vortex keeps its place and eases
    const free = slots.slice(); for (const sl of slots) { sl.had = sl.ts > 0 || sl.s >= 0.02; sl.ts = 0; }
    for (const c of found) {
      let best = null, bd = 0.06;               // within ~0.25 of the floor
      for (const sl of free) { if (!sl.had) continue; const d = (sl.tx - c.x) ** 2 + (sl.ty - c.y) ** 2; if (d < bd) { bd = d; best = sl; } }
      if (!best) best = free.filter(sl => !sl.had).reduce((m, sl) => (!m || sl.s < m.s ? sl : m), null);
      if (!best) break;
      if (!best.had) { best.x = c.x; best.y = c.y; }
      best.tx = c.x; best.ty = c.y; best.ts = c.s; free.splice(free.indexOf(best), 1);
    }
    for (const e of f.events || []) {
      if (e.kind === 'burst' && bursts.length < 6) bursts.push({ x: clamp(+e.x, 0, 1), y: clamp(+e.y, 0, 1), strength: clamp(+e.strength || 0.6, 0, 1), age: 0 });
      if (e.kind === 'surge') surge = Math.max(surge, clamp(+e.strength || 0.7, 0, 1));
    }
    fx.people = people;
  }

  function clockHours(nowS) {
    if (opts.clock === 'real') { const d = new Date(); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; }
    return ((21 + (nowS - fastClock0) / 60) % 24 + 24) % 24;   // 1 real minute = 1 hour, starting 21:00
  }
  // the room's warm-up curve: rises from 21:00, peaks at midnight, settles after
  function nightCurve(h) {
    const x = ((h - 21) % 24 + 24) % 24;          // hours since 21:00
    if (x <= 3) return Math.pow(x / 3, 1.6);
    if (x <= 5) return 1 - 0.55 * (x - 3) / 2;
    return x < 15 ? 0.45 * Math.max(0, 1 - (x - 5) / 4) : 0;
  }

  function step(dt, nowS) {
    frameAge += dt;
    const live = opts.source !== 'off' && frame && frameAge < 3;
    const motion = live ? clamp(+frame.motion || 0, 0, 1) : 0;
    motionS = ease(motionS, Math.max(motion, surge), dt, 2.5);
    surge = Math.max(0, surge - dt * 0.25);
    fx.motion = motionS;

    // pressure: crowd clusters twist the cloud field like low-pressure centres
    const P = opts.pressure;
    for (let k = 0; k < 4; k++) {
      const sl = slots[k];
      sl.x = ease(sl.x, sl.tx, dt, 3); sl.y = ease(sl.y, sl.ty, dt, 3);
      sl.s = ease(sl.s, live ? sl.ts : 0, dt, sl.ts > sl.s ? 6 : 10);   // spin up slowly, spin down slower
      const hemi = sl.y < EQUATOR_Y ? 1 : -1;                          // cyclones turn opposite ways across the equator
      fx.vort[k * 4] = sl.x; fx.vort[k * 4 + 1] = sl.y;
      fx.vort[k * 4 + 2] = P.on ? hemi * sl.s * P.amt * 0.9 : 0;
    }

    // momentum: room motion speeds the loop up and stirs fine turbulence
    const M = opts.momentum;
    fx.rateMul = M.on ? clamp(1 + M.amt * (1.6 * motionS - 0.5), 0.5, 1.8) : 1;
    fx.turb = M.on ? M.amt * motionS : 0;

    // steer: the storm drifts a little toward where the crowd stands
    const S = opts.steer, c = live && frame.centroid ? frame.centroid : null;
    const tx = S.on && c ? (c[0] - 0.5) * 0.09 * S.amt : 0, ty = S.on && c ? (c[1] - 0.5) * 0.09 * S.amt : 0;
    panX = ease(panX, tx, dt, 14); panY = ease(panY, ty, dt, 14);
    fx.pan[0] = panX; fx.pan[1] = panY;

    // heat: night clock plus how hard the room has danced, a slow build peaking at midnight
    const h = clockHours(nowS), dH = opts.clock === 'real' ? dt / 3600 : dt / 60;
    fx.clockH = h;
    energyInt += (motion - energyInt) * clamp(dH / 0.33, 0, 1);       // ~20 minutes of night memory
    const H = opts.heat;
    heatS = ease(heatS, H.on ? H.amt * clamp(0.6 * nightCurve(h) + 0.6 * energyInt, 0, 1) : 0, dt, 4);
    fx.heat = heatS;
    if (H.on) fx.rateMul *= 1 + 0.15 * heatS;

    // convection: bursts grow like overshooting cloud tops, then fade
    const C = opts.convection;
    for (let k = bursts.length - 1; k >= 0; k--) { bursts[k].age += dt; if (bursts[k].age > 6) bursts.splice(k, 1); }
    fx.bursts.fill(0);
    bursts.forEach((b, k) => {
      const a = b.age, env = a < 0.8 ? 1 - Math.pow(1 - a / 0.8, 3) : Math.exp(-(a - 0.8) / 1.6);
      fx.bursts[k * 4] = b.x; fx.bursts[k * 4 + 1] = b.y;
      fx.bursts[k * 4 + 2] = C.on ? env * b.strength * C.amt : 0;
      fx.bursts[k * 4 + 3] = 0.04 + 0.07 * Math.min(1, a / 2.5) * (0.6 + 0.4 * b.strength);
    });
    // lightning: brief flickers inside young, strong bursts
    if (bolt) { bolt.t += dt; if (bolt.t > bolt.len) bolt = null; }
    if (!bolt && nowS > nextBoltCheck && C.on && opts.lightning.on) {
      nextBoltCheck = nowS + 0.15;
      const b = bursts.find(b => b.age > 0.3 && b.age < 2.5 && b.strength > 0.45);
      if (b && Math.random() < 0.18) bolt = { x: b.x + (Math.random() - 0.5) * 0.05, y: b.y + (Math.random() - 0.5) * 0.05, t: 0, len: 0.09 + Math.random() * 0.12, s: b.strength };
    }
    if (bolt) { const flick = bolt.t < bolt.len * 0.35 ? 1 : (Math.random() < 0.5 ? 0.35 : 0.9); fx.bolt[0] = bolt.x; fx.bolt[1] = bolt.y; fx.bolt[2] = flick * 0.55 * bolt.s * C.amt; }
    else fx.bolt[2] = 0;
  }

  // ---------- simulated crowd ----------
  // Agents on the floor dance harder when the track is loud, bounce on beats, and raise their
  // hands on drops. The sim plays the part of the camera pipeline: it emits the same crowd
  // frames, including the hands-up "burst" events a person detector would produce.
  const sim = {
    n: 60, scenario: 'floor', agents: [], attract: { x: 0.5, y: 0.3 }, t: 0,
    lastBeat: 0, eFast: 0, eSlow: 0, dropCool: 0, cellCool: new Float32Array(G * G), pendingEvents: [], emitT: 0
  };
  const STAGE = { x: 0.5, y: 0.12 };
  const TWIN = [{ x: 0.36, y: 0.3 }, { x: 0.62, y: 0.66 }];          // roughly where the two cyclones sit
  function makeAgent() {
    return {
      x: 0.15 + Math.random() * 0.7, y: 0.15 + Math.random() * 0.7, vx: 0, vy: 0,
      ox: Math.random() + Math.random() + Math.random() - 1.5, oy: Math.random() + Math.random() + Math.random() - 1.5, // personal offset around the group centre
      excite: 0.3 + Math.random() * 0.7, group: Math.random() < 0.5 ? 0 : 1,
      wander: { x: Math.random(), y: Math.random(), t: Math.random() * 20 }, hands: 0
    };
  }
  function setCount(n) { sim.n = n; while (sim.agents.length < n) sim.agents.push(makeAgent()); sim.agents.length = n; }
  setCount(sim.n);
  function home(a, t) {
    switch (sim.scenario) {
      case 'drift': return { x: a.wander.x * 0.8 + 0.1, y: a.wander.y * 0.8 + 0.1, r: 0.02 };
      case 'twin': {
        const c = TWIN[a.group], ang = t * 0.35 * (a.group ? -1 : 1) + Math.atan2(a.oy, a.ox), r = 0.05 + 0.09 * Math.hypot(a.ox, a.oy) / 1.4;
        return { x: c.x + Math.cos(ang) * r, y: c.y + Math.sin(ang) * r, r: 0.01 };
      }
      case 'migrate': {
        const ang = t * 2 * Math.PI / 90, cx = 0.5 + 0.26 * Math.cos(ang), cy = 0.5 + 0.26 * Math.sin(ang);
        return { x: cx + a.ox * 0.1, y: cy + a.oy * 0.1, r: 0.02 };
      }
      default: {                                   // 'floor': packed toward the stage or a chosen spot
        const c = sim.attract;
        return { x: c.x + a.ox * 0.2, y: c.y + Math.abs(a.oy) * 0.28, r: 0.02 };
      }
    }
  }
  function handsUp(cx, cy, radius, prob) {
    for (const a of sim.agents) if (Math.hypot(a.x - cx, a.y - cy) < radius && Math.random() < prob * (0.5 + a.excite * 0.5)) a.hands = 1.6 + Math.random() * 1.5;
  }
  function densest() {
    let best = { x: 0.5, y: 0.5 }, bn = -1;
    for (const a of sim.agents) { let n = 0; for (const b of sim.agents) if (Math.abs(a.x - b.x) < 0.1 && Math.abs(a.y - b.y) < 0.1) n++; if (n > bn) { bn = n; best = a; } }
    return { x: best.x, y: best.y };
  }
  function simStep(dt, music) {
    sim.t += dt; const t = sim.t, E = clamp(music.energy, 0, 1.25), A = sim.agents;
    // drops: fast energy jumps well above the slow average
    sim.eFast = ease(sim.eFast, E, dt, 0.4); sim.eSlow = ease(sim.eSlow, E, dt, 8);
    sim.dropCool -= dt;
    if (music.running && sim.dropCool <= 0 && sim.eFast > 0.65 && sim.eFast - sim.eSlow > 0.22) {
      sim.dropCool = 12; const c = densest(); handsUp(c.x, c.y, 0.25, 0.7);
      sim.pendingEvents.push({ kind: 'surge', strength: 0.8 });
    }
    // beats: everyone bounces a little, louder track = bigger bounce
    const beat = Math.floor(music.beats), onBeat = music.running && beat !== sim.lastBeat; sim.lastBeat = beat;
    const scen = sim.scenario, calm = scen === 'drift' ? 0.35 : 1;
    for (const a of A) {
      a.wander.t -= dt; if (a.wander.t < 0) { a.wander.t = 10 + Math.random() * 25; a.wander.x = clamp(a.x + (Math.random() - 0.5) * 0.5, 0, 1); a.wander.y = clamp(a.y + (Math.random() - 0.5) * 0.5, 0, 1); }
      const hm = home(a, t);
      let fx_ = (hm.x - a.x) * 0.9, fy_ = (hm.y - a.y) * 0.9;
      for (const b of A) {                         // personal space
        if (b === a) continue; const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
        if (d2 < 0.0009 && d2 > 1e-8) { const d = Math.sqrt(d2), k = (0.03 - d) / 0.03 * 1.2; fx_ += dx / d * k; fy_ += dy / d * k; }
      }
      const dance = (music.running ? 0.1 + 0.9 * E : 0.15) * a.excite * calm;
      const ph = a.excite * 40; fx_ += (Math.sin(t * (1.3 + a.excite) + ph) * 0.5 + (Math.random() - 0.5) * 1.4) * dance; fy_ += (Math.cos(t * (1.1 + a.excite) + ph * 1.7) * 0.5 + (Math.random() - 0.5) * 1.4) * dance;
      if (onBeat) { const ang = Math.random() * 6.283; a.vx += Math.cos(ang) * 0.05 * dance; a.vy += Math.sin(ang) * 0.05 * dance; }
      a.vx = (a.vx + fx_ * dt) * Math.exp(-dt * 2.2); a.vy = (a.vy + fy_ * dt) * Math.exp(-dt * 2.2);
      a.x = clamp(a.x + a.vx * dt, 0.02, 0.98); a.y = clamp(a.y + a.vy * dt, 0.02, 0.98);
      a.hands = Math.max(0, a.hands - dt);
    }
    // a few spontaneous hands at loud moments
    if (music.running && E > 0.8 && Math.random() < dt * 0.25) { const a = A[(Math.random() * A.length) | 0]; if (a) handsUp(a.x, a.y, 0.08, 0.6); }

    // emit a crowd frame at ~15 Hz, like a camera would
    sim.emitT -= dt; if (sim.emitT > 0) return; sim.emitT = 1 / 15;
    let sp = 0, cx = 0, cy = 0; for (const a of A) { sp += Math.hypot(a.vx, a.vy); cx += a.x; cy += a.y; }
    const n = Math.max(1, A.length), motion = clamp(sp / n / 0.15, 0, 1);
    // hands-up detector: 3+ raised hands in one cell (with its neighbours) fires a burst
    const cnt = new Float32Array(G * G);
    for (const a of A) if (a.hands > 0) cnt[(clamp(a.y, 0, 0.999) * G | 0) * G + (clamp(a.x, 0, 0.999) * G | 0)]++;
    const events = sim.pendingEvents.splice(0);
    for (let k = 0; k < G * G; k++) sim.cellCool[k] = Math.max(0, sim.cellCool[k] - 1 / 15);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      let s = 0, sx = 0, sy = 0, cool = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < G && y < G) { s += cnt[y * G + x]; sx += (x + 0.5) * cnt[y * G + x]; sy += (y + 0.5) * cnt[y * G + x]; cool = Math.max(cool, sim.cellCool[y * G + x]); } }
      if (s >= 3 && cnt[j * G + i] > 0 && !cool) {
        events.push({ kind: 'burst', x: sx / s / G, y: sy / s / G, strength: clamp(s / 8, 0.3, 1) });
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < G && y < G) sim.cellCool[y * G + x] = 5; }
      }
    }
    ingest({ t, people: A.length, points: A.map(a => [a.x, a.y]), motion, centroid: [cx / n, cy / n], events });
  }

  // ---------- live feed (camera pipeline over WebSocket) ----------
  let ws = null, wsState = 'closed';
  function connect(url) {
    disconnect();
    try { ws = new WebSocket(url); } catch (e) { wsState = 'bad address'; return; }
    wsState = 'connecting';
    ws.onopen = () => { wsState = 'connected'; };
    ws.onclose = () => { wsState = 'closed'; ws = null; };
    ws.onerror = () => { wsState = 'no feed at ' + url; };
    ws.onmessage = ev => { if (opts.source !== 'live') return; try { ingest(JSON.parse(ev.data)); } catch (e) {} };
  }
  function disconnect() { if (ws) { ws.onclose = null; ws.close(); ws = null; } wsState = 'closed'; }

  // ---------- public ----------
  return {
    opts, fx, sim, G, density, slots,
    get frame() { return frame; },
    get bursts() { return bursts; },
    get wsState() { return wsState; },
    setCount, connect, disconnect, ingest,
    resetClock() { fastClock0 = performance.now() / 1000; energyInt = 0; },
    setScenario(s) { sim.scenario = s; if (s === 'floor') sim.attract = { ...STAGE, y: 0.18 }; },
    gather(x, y) { sim.scenario = 'floor'; sim.attract = { x: clamp(x, 0.1, 0.9), y: clamp(y, 0.05, 0.8) }; },
    handsUp() { const c = densest(); handsUp(c.x, c.y, 0.22, 0.85); },
    surge() { sim.pendingEvents.push({ kind: 'surge', strength: 0.9 }); for (const a of sim.agents) { a.vx += (Math.random() - 0.5) * 0.25; a.vy += (Math.random() - 0.5) * 0.25; } },
    // called by main.js once per animation frame
    tick(dt, music, nowS) {
      if (opts.source === 'sim') simStep(dt, music);
      step(dt, nowS);
    }
  };
})();
