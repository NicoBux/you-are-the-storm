{
const NF = 201, T0 = Date.UTC(2026, 11, 6, 0, 0), DT = 30 * 60 * 1000;
const $ = id => document.getElementById(id);
const stage = $('stage'), cv = $('gl'), strip = $('strip'), sctx = strip.getContext('2d');

// ---------- palettes ----------
const PAL = {
  rave: [[0, '#04030c'], [.3, '#140f3d'], [.5, '#123f7a'], [.64, '#18a7b8'], [.76, '#3ff0d0'], [.86, '#ff4fa3'], [.95, '#ffd1ec'], [1, '#ffffff']],
  gray: [[0, '#000000'], [1, '#ffffff']],
  ice:  [[0, '#01040b'], [.4, '#0b2547'], [.7, '#4f9fd8'], [.88, '#bfe8ff'], [1, '#ffffff']],
  ember:[[0, '#000000'], [.4, '#2a0723'], [.62, '#a3124f'], [.8, '#ff6a1a'], [.92, '#ffd27a'], [1, '#fffbe8']]
};
function lut(stops) {
  const out = new Uint8Array(256 * 4), hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  for (let i = 0; i < 256; i++) {
    const x = i / 255; let k = 0; while (k < stops.length - 2 && x > stops[k + 1][0]) k++;
    const [x0, c0] = stops[k], [x1, c1] = stops[k + 1], f = Math.min(1, Math.max(0, (x - x0) / (x1 - x0)));
    const a = hex(c0), b = hex(c1);
    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(a[c] + (b[c] - a[c]) * f);
    out[i * 4 + 3] = 255;
  }
  return out;
}

// ---------- WebGL ----------
const gl = cv.getContext('webgl', { antialias: false, preserveDrawingBuffer: false });
let ctx2 = null, U = () => null, bindFrame = () => {}, setPal = () => {};
if (gl) {
const VS = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
const FS = `precision mediump float;uniform sampler2D A,B,L;uniform float m,pulse,turb,tm,heat;uniform vec2 sc,pan;
uniform vec4 vx[4];uniform vec4 bl[6];uniform vec3 bolt;varying vec2 v;
void main(){vec2 uv=(v-.5)*sc+.5;if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.){gl_FragColor=vec4(0.,0.,0.,1.);return;}
uv.y=1.-uv.y;
// crowd feedbacks. uv is now floor/image space: x right, y down
vec2 q=uv-pan;
for(int i=0;i<4;i++){vec2 d=q-vx[i].xy;float a=vx[i].z*exp(-dot(d,d)/.012);float c=cos(a),s=sin(a);q=vx[i].xy+vec2(c*d.x-s*d.y,s*d.x+c*d.y);}
q+=turb*.006*vec2(sin(q.y*37.+tm*1.7)+sin(q.x*19.-tm*1.1+q.y*11.),sin(q.x*41.-tm*1.3)+sin(q.y*23.+tm*.9-q.x*7.));
q=clamp(q,0.,1.);
float x=mix(texture2D(A,q).r,texture2D(B,q).r,m);
x=clamp(x*(1.+.6*pulse)+.12*pulse*x,0.,1.);
x=clamp(x+heat*.45*x*(1.-x),0.,1.);
float g=0.;for(int i=0;i<6;i++){vec2 d=uv-bl[i].xy;g+=bl[i].z*exp(-dot(d,d)/(bl[i].w*bl[i].w+1e-5));}
float lump=.7+.3*sin(uv.x*90.+tm*.6)*sin(uv.y*83.-tm*.5);
x=clamp(x+min(g,1.)*lump*(1.-x)*.85,0.,1.);
vec3 col=texture2D(L,vec2(x,.5)).rgb;
vec2 dl=uv-bolt.xy;col+=vec3(.75,.85,1.)*bolt.z*exp(-dot(dl,dl)/.0016);
gl_FragColor=vec4(col,1.);}`;
function sh(t, s) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }
const prog = gl.createProgram();
gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
const ap = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 0, 0);
U = n => gl.getUniformLocation(prog, n);
function tex(unit) {
  const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  return t;
}
const texA = tex(0), texB = tex(1), texL = tex(2);
gl.uniform1i(U('A'), 0); gl.uniform1i(U('B'), 1); gl.uniform1i(U('L'), 2);
setPal = function (name) { gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texL); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, lut(PAL[name])); }
setPal('rave');
let curA = -1, curB = -1;
bindFrame = function (unit, i, which) {
  if (which === 'A' ? curA === i : curB === i) return;
  gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, unit ? texB : texA);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, frames[i]);
  if (which === 'A') curA = i; else curB = i;
}

} else ctx2 = cv.getContext('2d');   // fallback: plain grey crossfade, no palettes

// ---------- frames ----------
const frames = new Array(NF);
let loaded = 0;
async function loadFrames() {
  const jobs = [];
  for (let i = 0; i < NF; i++) jobs.push(async () => {
    const r = await fetch('assets/frames/f' + String(i).padStart(3, '0') + '.jpg');
    frames[i] = await createImageBitmap(await r.blob());
    loaded++; $('load').textContent = 'Loading frames… ' + loaded + ' of ' + NF;
  });
  let next = 0; const worker = async () => { while (next < jobs.length) await jobs[next++](); };
  await Promise.all([1, 2, 3, 4, 5, 6].map(worker));
  $('load').remove();
}

// ---------- audio analysis ----------
const HR = 11025 / 256;            // analysis frames per second
let stripBg = null;
let track = null;                  // {buf, energy, low, kicks, bpm, beat0, dur}
async function renderMono(buf, lowpass) {
  const n = Math.ceil(buf.duration * 11025), oc = new OfflineAudioContext(1, n, 11025);
  const s = oc.createBufferSource(); s.buffer = buf;
  if (lowpass) { const f = oc.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 140; f.Q.value = 0.8; s.connect(f); f.connect(oc.destination); }
  else s.connect(oc.destination);
  s.start(); return (await oc.startRendering()).getChannelData(0);
}
function rmsFrames(x) {
  const n = Math.floor(x.length / 256), out = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let j = i * 256, e = j + 256; j < e; j++) s += x[j] * x[j]; out[i] = Math.sqrt(s / 256); }
  return out;
}
function pct(a, p) { const s = Float32Array.from(a).sort(); return s[Math.floor(p * (s.length - 1))] || 1e-6; }
function flux(r) {
  const o = new Float32Array(r.length);
  for (let i = 1; i < r.length; i++) o[i] = Math.max(0, r[i] - r[i - 1]);
  // subtract a local mean so sustained loudness doesn't count as onsets
  const w = 16, out = new Float32Array(r.length); let s = 0;
  for (let i = 0; i < o.length; i++) { s += o[i]; if (i >= 2 * w) s -= o[i - 2 * w]; const m = s / Math.min(i + 1, 2 * w); const j = i - w; if (j >= 0) out[j] = Math.max(0, o[j] - m); }
  return out;
}
const at = (a, x) => { const i = Math.floor(x); if (i < 0 || i >= a.length - 1) return 0; const f = x - i; return a[i] * (1 - f) + a[i + 1] * f; };
function tempo(o) {
  const N = Math.min(o.length, Math.round(HR * 240)), st = Math.max(0, Math.floor((o.length - N) / 2));
  let best = 0, bpm = 128;
  for (let b = 70; b <= 190; b += 0.1) {
    const L = 60 * HR / b; let s = 0;
    for (let i = st; i < st + N - 2 * L - 2; i++) s += o[i] * (at(o, i + L) + 0.5 * at(o, i + 2 * L));
    const pref = Math.exp(-0.5 * Math.pow(Math.log2(b / 128) / 0.6, 2));   // gentle preference for dance tempos
    s *= pref; if (s > best) { best = s; bpm = b; }
  }
  return bpm;
}
function phase(o, bpm) {
  const P = 60 * HR / bpm; let best = -1, ph = 0;
  for (let p = 0; p < P; p += 0.25) { let s = 0; for (let x = p; x < o.length - 1; x += P) s += at(o, x); if (s > best) { best = s; ph = p; } }
  return ph / HR;
}
function findKicks(lo, sens) {
  let m = 0, v = 0; for (const x of lo) m += x; m /= lo.length; for (const x of lo) v += (x - m) ** 2; const sd = Math.sqrt(v / lo.length);
  const th = m + sens * sd, out = []; let last = -1e9;
  for (let i = 3; i < lo.length - 3; i++) {
    const x = lo[i]; if (x < th) continue;
    let pk = true; for (let k = -3; k <= 3; k++) if (lo[i + k] > x) { pk = false; break; }
    if (pk && i - last > 0.11 * HR) { out.push(i / HR); last = i; }
  }
  return out;
}
async function analyze(buf) {
  $('trackInfo').textContent = 'Analysing the track…';
  const full = rmsFrames(await renderMono(buf, false)), low = rmsFrames(await renderMono(buf, true));
  const p95 = pct(full, 0.95), energy = new Float32Array(full.length);
  let e = 0; for (let i = 0; i < full.length; i++) { e += (full[i] / p95 - e) * 0.15; energy[i] = Math.min(1.25, e); }
  const lp = pct(low, 0.95), lowN = low.map(x => x / lp), fl = flux(lowN), ff = flux(full.map(x => x / p95));
  const on = fl.map((x, i) => x + 0.4 * ff[i]);
  const bpm = tempo(on), beat0 = phase(fl, bpm);
  return { buf, energy, fl, on, bpm, beat0, dur: buf.duration, kicks: findKicks(fl, +$('sens').value) };
}

// ---------- transport ----------
let actx = null, src = null, playing = false, startAt = 0, offset = 0, demoT0 = performance.now() / 1000, demoBpm = 128;
function now() {
  if (!track) return performance.now() / 1000 - demoT0;
  if (!playing) return offset;
  return ((actx.currentTime - startAt) % track.dur + track.dur) % track.dur;
}
function start(at) {
  if (!track) return;
  stop(); src = actx.createBufferSource(); src.buffer = track.buf; src.loop = true; src.connect(actx.destination);
  src.start(0, at); startAt = actx.currentTime - at; playing = true; $('play').textContent = 'Pause'; $('play').classList.add('on');
}
function stop() { if (src) { try { src.stop(); } catch (e) {} src.disconnect(); src = null; } if (playing) offset = now(); playing = false; $('play').textContent = 'Play'; $('play').classList.remove('on'); }
$('play').addEventListener('click', async () => {
  if (!track) { $('trackInfo').textContent = 'Load an audio file first. The demo pulse keeps running meanwhile.'; return; }
  await actx.resume(); playing ? stop() : start(offset);
});
async function useAudio(bytes, name, autoplay) {
  actx = actx || new (window.AudioContext || window.webkitAudioContext)();
  stop(); const buf = await actx.decodeAudioData(bytes);
  track = await analyze(buf); offset = 0; tPrev = 0;
  $('trackInfo').textContent = name + ' · ' + fmtDur(track.dur) + ' · ' + track.kicks.length + ' kicks found';
  showBpm(); drawStrip(); if (autoplay) start(0);
}
$('file').addEventListener('change', async ev => {
  const f = ev.target.files[0]; if (!f) return;
  try { await useAudio(await f.arrayBuffer(), f.name, true); }
  catch (e) { track = null; $('trackInfo').textContent = 'Could not read that file as audio. Try an MP3, WAV or AAC file.'; }
});
// built-in track: loaded with the page, starts when Play is pressed
(async () => {
  try {
    $('trackInfo').textContent = 'Loading the built-in track, TERRAIN…';
    const r = await fetch('assets/audio/track.mp3'); if (!r.ok) throw 0;
    await useAudio(await r.arrayBuffer(), 'TERRAIN (built in). Press Play', false);
  } catch (e) { if (!track) $('trackInfo').textContent = 'No track loaded. A silent 128 BPM demo pulse drives the loop.'; }
})();
const fmtDur = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const bpmNow = () => track ? track.bpm : demoBpm;
function setBpm(b) { if (track) track.bpm = b; else demoBpm = b; showBpm(); drawStrip(); }
function showBpm() { $('bpmV').textContent = bpmNow().toFixed(1); }
$('half').addEventListener('click', () => setBpm(bpmNow() / 2));
$('dbl').addEventListener('click', () => setBpm(bpmNow() * 2));
$('tap').addEventListener('click', () => { const t = now(); if (track) { track.beat0 = t; drawStrip(); } else demoT0 = performance.now() / 1000; tPrev = now(); });
strip.addEventListener('click', ev => {
  if (!track) return; const r = strip.getBoundingClientRect(), t = (ev.clientX - r.left) / r.width * track.dur;
  tPrev = t; playing ? start(t) : (offset = t);
});

// ---------- features at time t ----------
function beatsAt(t) { const spb = 60 / bpmNow(); return (t - (track ? track.beat0 : 0)) / spb; }
function energyAt(t) {
  if (!track) { const b = beatsAt(t), sect = Math.floor(b / 32) % 4; return [0.35, 0.7, 0.2, 1][sect] * (0.85 + 0.15 * Math.exp(-6 * (b % 1))); }
  return track.energy[Math.min(track.energy.length - 1, Math.max(0, Math.floor(t * HR)))] || 0;
}
function kicksBetween(a, b) {
  if (!track) return Math.max(0, Math.floor(beatsAt(b)) - Math.floor(beatsAt(a)));
  if (b < a) return 0; let n = 0; for (const k of track.kicks) if (k > a && k <= b) n++; return n;
}

// ---------- UI state ----------
let mode = 'beat';
for (const m of ['beat', 'energy', 'kick']) $('m-' + m).addEventListener('click', () => setMode(m));
function setMode(m) { mode = m; for (const k of ['beat', 'energy', 'kick']) { $('m-' + k).classList.toggle('on', k === m); $('p-' + k).classList.toggle('show', k === m); } }
const vals = { base: v => v + ' fps', swing: v => Math.round(v * 100) + '%', fpk: v => v, sens: v => v, pulse: v => Math.round(v * 100) + '%' };
for (const k in vals) { const up = () => $(k + 'V').textContent = vals[k](+$(k).value); $(k).addEventListener('input', up); up(); }
$('sens').addEventListener('change', () => { if (track) { track.kicks = findKicks(track.fl, +$('sens').value); drawStrip(); $('trackInfo').textContent = $('trackInfo').textContent.replace(/\d+ kicks found/, track.kicks.length + ' kicks found'); } });
$('pal').addEventListener('change', e => setPal(e.target.value));
$('fs').addEventListener('click', () => { const r = (stage.requestFullscreen || stage.webkitRequestFullscreen).call(stage); if (r && r.catch) r.catch(() => {}); });
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.code === 'Space') { e.preventDefault(); $('play').click(); }
  else if (e.key === 'f' || e.key === 'F') $('fs').click();
  else if ((e.key === 'h' || e.key === 'H') && window.Crowd) Crowd.handsUp();
  else if ((e.key === 's' || e.key === 'S') && window.Crowd) Crowd.surge();
  else if (e.key === '1') setMode('beat'); else if (e.key === '2') setMode('energy'); else if (e.key === '3') setMode('kick');
});

// ---------- energy strip ----------
function drawStrip() {
  const w = strip.clientWidth, h = strip.clientHeight, d = devicePixelRatio || 1;
  strip.width = w * d; strip.height = h * d; sctx.setTransform(d, 0, 0, d, 0, 0); sctx.clearRect(0, 0, w, h);
  if (!track) { sctx.fillStyle = '#8796ab'; sctx.font = '14px Archivo, sans-serif'; sctx.fillText('Load a track to see its energy, beat grid and kicks here.', 14, h / 2 + 5); return; }
  const E = track.energy, n = E.length;
  sctx.fillStyle = 'rgba(53,214,208,.55)'; sctx.beginPath(); sctx.moveTo(0, h);
  for (let x = 0; x < w; x++) { let m = 0; for (let i = Math.floor(x / w * n), e = Math.floor((x + 1) / w * n); i < e; i++) m = Math.max(m, E[i]); sctx.lineTo(x, h - 4 - Math.min(1, m / 1.1) * (h - 12)); }
  sctx.lineTo(w, h); sctx.fill();
  const spb = 60 / track.bpm, pxb = spb / track.dur * w;
  if (pxb > 3) { sctx.fillStyle = 'rgba(255,255,255,.08)'; for (let t = track.beat0 % spb; t < track.dur; t += spb) sctx.fillRect(t / track.dur * w, 0, 1, h); }
  sctx.fillStyle = 'rgba(255,79,163,.85)'; for (const k of track.kicks) sctx.fillRect(k / track.dur * w, 0, 1, 7);
  stripBg = sctx.getImageData(0, 0, strip.width, strip.height);
}
function drawHead(t) {
  if (!track || !stripBg) return; sctx.putImageData(stripBg, 0, 0);
  const w = strip.clientWidth, x = t / track.dur * w; sctx.fillStyle = '#fff'; sctx.fillRect(x - 1, 0, 2, strip.clientHeight);
}
const ro = new ResizeObserver(() => { resize(); drawStrip(); }); ro.observe(stage); ro.observe(strip);
function resize() { const d = Math.min(devicePixelRatio || 1, 2); cv.width = Math.round(stage.clientWidth * d); cv.height = Math.round(stage.clientHeight * d); }

// ---------- playback engine ----------
let pos = 0, tPrev = 0, kickRem = 0, last = performance.now(), rateS = 0;
const stepped = b => { const k = Math.floor(b), f = b - k, e = Math.min(1, f / 0.14); return k - 1 + (1 - Math.pow(1 - e, 3)); };
function frameIndex(p) {
  if ($('pp').checked) { const P = 2 * (NF - 1), q = ((p % P) + P) % P, r = q <= NF - 1 ? q : P - q, i = Math.min(NF - 2, Math.floor(r)); return [i, i + 1, r - i]; }
  const r = ((p % NF) + NF) % NF, i = Math.floor(r); return [i, (i + 1) % NF, r - i];
}
const fmtUTC = ms => { const d = new Date(ms); return d.getUTCDate() + ' Dec ' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + ' UTC'; };

function tick(nowMs) {
  const dt = Math.min(0.1, (nowMs - last) / 1000); last = nowMs;
  const t = now(); let dT = t - tPrev;
  const jumped = dT < -0.001 || dT > 0.5;                       // loop wrap or seek
  if (jumped) dT = 0;
  const running = !track || playing;
  const before = pos;
  if (running && !jumped) {
    if (mode === 'beat') {
      const fpb = +$('fpb').value, b0 = beatsAt(tPrev), b1 = beatsAt(t);
      pos += ($('step').checked ? stepped(b1) - stepped(b0) : b1 - b0) * fpb;
    } else if (mode === 'energy') {
      const base = +$('base').value, sw = +$('swing').value, e = energyAt(t);
      pos += base * ((1 - sw) + sw * 2.6 * Math.pow(e, 1.6)) * dT;
    } else {
      kickRem += kicksBetween(tPrev, t) * +$('fpk').value;
      const mv = kickRem * (1 - Math.exp(-dt / 0.07)); pos += mv; kickRem -= mv;
    }
  }
  // crowd feedbacks: the crowd scales how fast the storm moves (see crowd.js)
  const C = window.Crowd;
  if (C) { C.tick(dt, { energy: energyAt(t), beats: beatsAt(t), running }, nowMs / 1000); if (running && !jumped) pos = before + (pos - before) * C.fx.rateMul; }
  tPrev = t;
  if (dt > 0) rateS += ((pos - before) / dt - rateS) * Math.min(1, dt * 4);

  if (loaded === NF) {
    const [i0, i1, f] = frameIndex(pos), xf = $('xfade').checked;
    bindFrame(0, i0, 'A'); bindFrame(1, xf ? i1 : i0, 'B');
    const ar = cv.width / cv.height, fill = $('fit').value === 'fill';
    const sc = fill ? (ar > 1 ? [1, 1 / ar] : [ar, 1]) : (ar > 1 ? [ar, 1] : [1, 1 / ar]);
    const b = beatsAt(t), pulse = running ? +$('pulse').value * Math.exp(-6 * (b - Math.floor(b))) * (0.4 + 0.6 * Math.min(1, energyAt(t))) : 0;
    if (gl) {
      gl.viewport(0, 0, cv.width, cv.height);
      gl.uniform1f(U('m'), xf ? f : 0); gl.uniform1f(U('pulse'), pulse); gl.uniform2f(U('sc'), sc[0], sc[1]);
      const X = C ? C.fx : null;
      gl.uniform1f(U('tm'), (nowMs / 1000) % 1000);
      gl.uniform1f(U('turb'), X ? X.turb : 0); gl.uniform1f(U('heat'), X ? X.heat : 0);
      gl.uniform2f(U('pan'), X ? X.pan[0] : 0, X ? X.pan[1] : 0);
      gl.uniform4fv(U('vx[0]'), X ? X.vort : new Float32Array(16));
      gl.uniform4fv(U('bl[0]'), X ? X.bursts : new Float32Array(24));
      gl.uniform3f(U('bolt'), X ? X.bolt[0] : 0, X ? X.bolt[1] : 0, X ? X.bolt[2] : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else {
      const W = cv.width, H = cv.height;
      const side = fill ? Math.max(W, H) : Math.min(W, H), x = (W - side) / 2, y = (H - side) / 2;
      ctx2.globalAlpha = 1; ctx2.fillStyle = '#000'; ctx2.fillRect(0, 0, W, H);
      ctx2.drawImage(frames[i0], x, y, side, side);
      if (xf && f > 0) { ctx2.globalAlpha = f; ctx2.drawImage(frames[i1], x, y, side, side); }
      if (pulse > 0) { ctx2.globalAlpha = pulse * 0.25; ctx2.fillStyle = '#fff'; ctx2.fillRect(0, 0, W, H); }
      ctx2.globalAlpha = 1;
    }
    $('stamp').textContent = fmtUTC(T0 + (i0 + (f > 0.5 && xf ? 1 : 0)) * DT) + ' · frame ' + (i0 + 1) + ' of ' + NF;
    $('rate').textContent = Math.abs(rateS).toFixed(1) + ' frames/s · ' + (Math.abs(rateS) * 0.5).toFixed(1) + ' storm-hours per second';
  }
  drawHead(t);
  requestAnimationFrame(tick);
}
resize(); drawStrip(); showBpm();
loadFrames().catch(() => { $('load').textContent = 'Could not load the satellite frames.'; });
requestAnimationFrame(tick);
}
