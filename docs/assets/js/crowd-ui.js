// Controls for the crowd panel, the floor map, and the optional crowd overlay on the stage.
{
const $ = id => document.getElementById(id);
const C = window.Crowd, O = C.opts;
const floor = $('floor'), fctx = floor.getContext('2d');
const ov = $('crowdOverlay'), octx = ov.getContext('2d'), stage = $('stage');

// ---------- controls ----------
function showSource() {
  document.querySelector('.csim').hidden = O.source !== 'sim';
  document.querySelector('.clive').hidden = O.source !== 'live';
}
$('cSource').addEventListener('change', e => {
  O.source = e.target.value; showSource();
  if (O.source !== 'live') C.disconnect();
});
$('cConnect').addEventListener('click', () => C.connect($('cUrl').value.trim()));
$('cScen').addEventListener('change', e => C.setScenario(e.target.value));
const cnt = () => { $('cCountV').textContent = $('cCount').value; C.setCount(+$('cCount').value); };
$('cCount').addEventListener('input', cnt); cnt();
$('cHands').addEventListener('click', () => C.handsUp());
$('cSurge').addEventListener('click', () => C.surge());
$('cClock').addEventListener('change', e => { O.clock = e.target.value; $('cClockReset').hidden = O.clock !== 'fast'; });
$('cClockReset').addEventListener('click', () => C.resetClock());
$('cOverlay').addEventListener('change', e => { ov.style.display = e.target.checked ? 'block' : 'none'; });
for (const k of ['pressure', 'momentum', 'convection', 'steer', 'heat']) {
  const box = $('fx-' + k), amt = $('amt-' + k);
  const up = () => { O[k].on = box.checked; O[k].amt = +amt.value; amt.disabled = !box.checked; };
  box.addEventListener('change', up); amt.addEventListener('input', up); up();
}
$('fx-lightning').addEventListener('change', e => { O.lightning.on = e.target.checked; });
O.source = $('cSource').value; O.clock = $('cClock').value; O.lightning.on = $('fx-lightning').checked;
showSource();

floor.addEventListener('click', ev => {
  if (O.source !== 'sim') return;
  const r = floor.getBoundingClientRect();
  C.gather((ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height);
  $('cScen').value = 'floor';
});

// ---------- drawing ----------
const fmtClock = h => String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.floor((h % 1) * 60)).padStart(2, '0');
// draws the crowd into a square of side s at (x0, y0)
function drawCrowd(ctx, x0, y0, s, onStage) {
  const f = C.frame, G = C.G;
  if (!onStage) {                                   // density cells
    let mx = 1; for (const d of C.density) mx = Math.max(mx, d);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const d = C.density[j * G + i]; if (!d) continue;
      ctx.fillStyle = 'rgba(53,214,208,' + (0.08 + 0.3 * d / mx).toFixed(3) + ')';
      ctx.fillRect(x0 + i * s / G, y0 + j * s / G, s / G, s / G);
    }
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.moveTo(x0, y0 + s * 11 / 30); ctx.lineTo(x0 + s, y0 + s * 11 / 30); ctx.stroke(); ctx.setLineDash([]);
  }
  // people
  if (O.source === 'sim') for (const a of C.sim.agents) {
    ctx.fillStyle = a.hands > 0 ? '#ff4fa3' : (onStage ? 'rgba(255,255,255,.7)' : '#dce6f2');
    ctx.beginPath(); ctx.arc(x0 + a.x * s, y0 + a.y * s, a.hands > 0 ? 3 : 2, 0, 6.283); ctx.fill();
  } else if (f && f.points) for (const [x, y] of f.points) {
    ctx.fillStyle = onStage ? 'rgba(255,255,255,.7)' : '#dce6f2'; ctx.beginPath(); ctx.arc(x0 + x * s, y0 + y * s, 2, 0, 6.283); ctx.fill();
  }
  // pressure centres
  const V = C.fx.vort;
  for (let k = 0; k < 4; k++) {
    const w = Math.abs(C.slots[k].s); if (w < 0.03) continue;
    ctx.strokeStyle = 'rgba(53,214,208,' + Math.min(1, 0.3 + w).toFixed(2) + ')'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x0 + V[k * 4] * s, y0 + V[k * 4 + 1] * s, 6 + 22 * w, 0, 6.283); ctx.stroke();
  }
  // bursts
  for (const b of C.bursts) {
    ctx.strokeStyle = 'rgba(255,79,163,' + Math.max(0, 1 - b.age / 6).toFixed(2) + ')';
    ctx.beginPath(); ctx.arc(x0 + b.x * s, y0 + b.y * s, 4 + b.age * 6, 0, 6.283); ctx.stroke();
  }
  // centroid
  if (f && f.centroid) {
    const [cx, cy] = f.centroid; ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0 + cx * s - 5, y0 + cy * s); ctx.lineTo(x0 + cx * s + 5, y0 + cy * s); ctx.moveTo(x0 + cx * s, y0 + cy * s - 5); ctx.lineTo(x0 + cx * s, y0 + cy * s + 5); ctx.stroke();
  }
}
let lastStats = 0;
function draw(t) {
  const d = devicePixelRatio || 1, W = floor.clientWidth, H = floor.clientHeight;
  if (floor.width !== W * d) { floor.width = W * d; floor.height = H * d; }
  fctx.setTransform(d, 0, 0, d, 0, 0); fctx.clearRect(0, 0, W, H);
  if (O.source !== 'off') drawCrowd(fctx, 0, 0, W, false);
  else { fctx.fillStyle = '#8796ab'; fctx.font = '13px Archivo, sans-serif'; fctx.fillText('Crowd input is off.', 12, H / 2); }

  if (ov.style.display === 'block') {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (ov.width !== Math.round(w * d)) { ov.width = Math.round(w * d); ov.height = Math.round(h * d); }
    octx.setTransform(d, 0, 0, d, 0, 0); octx.clearRect(0, 0, w, h);
    const fill = $('fit').value === 'fill', side = fill ? Math.max(w, h) : Math.min(w, h);
    if (O.source !== 'off') drawCrowd(octx, (w - side) / 2, (h - side) / 2, side, true);
  }

  if (t - lastStats > 250) {
    lastStats = t; const X = C.fx;
    const ws = O.source === 'live' ? C.wsState : '';
    if (O.source === 'live') $('cWs').textContent = ws === 'connected' ? 'Connected.' : ws === 'closed' ? 'Not connected.' : ws.charAt(0).toUpperCase() + ws.slice(1) + '.';
    $('crowdStats').textContent = O.source === 'off' ? 'No crowd input.' :
      X.people + ' people · motion ' + Math.round(X.motion * 100) + '% · heat ' + Math.round(X.heat * 100) + '% · ' +
      'loop ×' + X.rateMul.toFixed(2) + ' · night clock ' + fmtClock(X.clockH);
  }
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
}
