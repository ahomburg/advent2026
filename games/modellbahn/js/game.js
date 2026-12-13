/* ============================================================
   Modellbahn – Rund um den Christbaum 🚂🎄
   Türchen 18 des Adventskalenders.

   1) 2D-Planung (Vogelperspektive, Canvas 2D):
      Schienenkiste links: 4 Kurven (je Richtung) + Gerade (↔/↕),
      jede Schiene genau ein Feld, endlos Material – daraus eine
      geschlossene Runde um den Christbaum stecken.
   2) Play → 3D-Ansicht (eigene Mini-WebGL-Engine, kein CDN):
      Der Zug fährt endlos um den Christbaum – bei Nacht + Schnee.

   Keine Abhängigkeiten, kein Build, kein Server nötig.
   ============================================================ */
"use strict";

/* ---------------- Utilities ---------------- */

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }

/* Deterministischer Zufall (Landschaft sieht immer gleich aus) */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const el = (id) => document.getElementById(id);
const planCanvas = el("plan"), rideCanvas = el("ride"), snowCanvas = el("snowfx");
const planScreen = el("plan-screen"), rideScreen = el("ride-screen"), overlayStart = el("overlay-start");
const btnStart = el("btn-start"), btnPlay = el("btn-play"), btnReset = el("btn-reset");
const btnCam = el("btn-cam"), btnSound = el("btn-sound"), btnPlan = el("btn-plan");
const hudRound = el("hud-round"), hudSpeed = el("hud-speed"), hudMsg = el("hud-msg");
const statusBadge = el("plan-status-badge"), statusEl = el("plan-status");
const paletteList = el("palette-list");

/* ---------------- Konstanten & Zustand ---------------- */

const COLS = 6, ROWS = 6;          // Planungsraster
const CELL = 3.0;                  // Weltmeter pro Rasterzelle
const RAIL_R = CELL / 2;           // Kurvenradius (Welt)
const GAUGE_OFF = 0.34;            // Gleis halber Abstand (Spurweite 0,68)
const ARC_STEPS = 16;              // Samples pro 90°-Bogen

/* Himmelsrichtungen. */
const DIRS = [
  { name: "N", dx: 0, dy: -1 },
  { name: "E", dx: 1, dy: 0 },
  { name: "S", dx: 0, dy: 1 },
  { name: "W", dx: -1, dy: 0 },
];
const OPP = [2, 3, 0, 1]; // N<->S, E<->W

/* Schienenkiste: 4 Kurven (je Richtung) + Gerade waagerecht/senkrecht.
   Jede Schiene ist genau ein Feld groß – endlos entnehmbar. */
const PALETTE = [
  { t: "C", r: 0, name: "Kurve NO", key: "1" },  // verbindet Nord+Ost
  { t: "C", r: 1, name: "Kurve SO", key: "2" },  // verbindet Ost+Süd
  { t: "C", r: 2, name: "Kurve SW", key: "3" },  // verbindet Süd+West
  { t: "C", r: 3, name: "Kurve NW", key: "4" },  // verbindet West+Nord
  { t: "S", r: 1, name: "Gerade ↔", key: "5" },  // verbindet Ost+West
  { t: "S", r: 0, name: "Gerade ↕", key: "6" },  // verbindet Nord+Süd
];

const state = {
  mode: "plan",            // 'plan' | 'ride'
  rails: new Map(),        // "x,y" -> {x, y, t: 'C'|'S', r}
  sel: PALETTE[0],         // ausgewählte Schiene aus der Kiste
  hover: null,             // {x, y} – Zelle unterm Mauszeiger
  loop: null,              // geschlossene Runde (nach computeLoop)
  planTime: 0,             // Animationszeit (Planung)
};

const key = (x, y) => x + "," + y;

/* Verbindungen einer Schiene (Kantennummern).
   Kurve:   Rotation r verbindet Kanten r und (r+1)%4  (immer 90°, ein Feld)
   Gerade:  r=0 verbindet N+S, r=1 verbindet E+W       (ein Feld) */
function connsOf(rail) {
  if (rail.t === "S") return rail.r === 0 ? [0, 2] : [1, 3];
  return [rail.r, (rail.r + 1) % 4];
}

function rotCount(t) { return t === "S" ? 2 : 4; }

/* Endpunkt einer Kante (Gitterkoordinaten, y nach unten) */
function edgeMid(x, y, d) {
  switch (d) {
    case 0: return { gx: x + 0.5, gy: y };        // N
    case 1: return { gx: x + 1, gy: y + 0.5 };    // E
    case 2: return { gx: x + 0.5, gy: y + 1 };    // S
    default: return { gx: x, gy: y + 0.5 };       // W
  }
}

/* Ecke, die die beiden verbundenen Kanten einer Kurve gemeinsam haben:
   der Viertelkreisbogen um diese Ecke verbindet die beiden Kantenmitten. */
function cornerOf(x, y, r) {
  switch (r) {
    case 0: return { gx: x + 1, gy: y };        // N+E -> Ecke NO
    case 1: return { gx: x + 1, gy: y + 1 };    // E+S -> Ecke SO
    case 2: return { gx: x, gy: y + 1 };        // S+W -> Ecke SW
    default: return { gx: x, gy: y };           // W+N -> Ecke NW
  }
}

/* ---------------- Schienen-Logik ---------------- */

function railAt(x, y) { return state.rails.get(key(x, y)); }

/* Schiene aus der Kiste setzen – genau die ausgewählte Form, endlos Material */
function placeRail(x, y, piece) {
  if (state.mode !== "plan") return false;
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return false;
  if (railAt(x, y)) return false;
  const p = piece || state.sel;
  state.rails.set(key(x, y), { x, y, t: p.t, r: p.r });
  planChanged();
  return true;
}

function rotateRail(x, y) {
  const rail = railAt(x, y);
  if (!rail) return false;
  rail.r = (rail.r + 1) % rotCount(rail.t);
  planChanged();
  return true;
}

function removeRail(x, y) {
  const rail = railAt(x, y);
  if (!rail) return false;
  state.rails.delete(key(x, y));
  planChanged();
  return true;
}

function resetPlan() {
  state.rails.clear();
  planChanged();
}

/* Geschlossener Kreis? Läuft die Verbindungskette einmal komplett herum? */
function computeLoop() {
  if (state.rails.size === 0) return null;
  const first = state.rails.values().next().value;

  for (const startEntry of connsOf(first)) {
    const seq = [];
    let cur = first, entry = startEntry, closed = false, guard = 0;
    do {
      const cs = connsOf(cur);
      const exit = cs[0] === entry ? cs[1] : cs[0];
      seq.push({ rail: cur, entry, exit });
      const nx = cur.x + DIRS[exit].dx, ny = cur.y + DIRS[exit].dy;
      const next = railAt(nx, ny);
      const facing = OPP[exit];
      if (!next) break;
      if (next === first && facing === startEntry) { closed = true; break; }
      if (!connsOf(next).includes(facing)) break;
      cur = next; entry = facing;
    } while (++guard < state.rails.size * 2 + 4);

    if (closed && seq.length === state.rails.size) return buildPath(seq, startEntry);
  }
  return null;
}

/* Pfad aus der Sequenz sampeln (Gitterkoordinaten + Welt-Längen) */
function buildPath(seq, startEntry) {
  const pts = [];
  const lens = [0];
  let total = 0;

  const firstMid = edgeMid(seq[0].rail.x, seq[0].rail.y, startEntry);
  pts.push({ gx: firstMid.gx, gy: firstMid.gy });

  for (const step of seq) {
    const { rail, entry, exit } = step;
    const mOut = edgeMid(rail.x, rail.y, exit);
    if (rail.t === "S") {
      // Gerade Schiene: eine Strecke von Kante zu Kante (genau ein Feld)
      pts.push({ gx: mOut.gx, gy: mOut.gy });
      continue;
    }
    // Kurve: 90°-Bogen um die gemeinsame Ecke (genau ein Feld)
    const mIn = edgeMid(rail.x, rail.y, entry);
    const C = cornerOf(rail.x, rail.y, rail.r);
    const aIn = Math.atan2(mIn.gy - C.gy, mIn.gx - C.gx);
    const aOut = Math.atan2(mOut.gy - C.gy, mOut.gx - C.gx);
    let delta = aOut - aIn;
    while (delta > Math.PI) delta -= 2 * Math.PI;
    while (delta < -Math.PI) delta += 2 * Math.PI;
    for (let i = 1; i <= ARC_STEPS; i++) {
      const th = aIn + delta * (i / ARC_STEPS);
      pts.push({ gx: C.gx + 0.5 * Math.cos(th), gy: C.gy + 0.5 * Math.sin(th) });
    }
  }

  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    total += Math.hypot(b.gx - a.gx, b.gy - a.gy) * CELL;
    lens.push(total);
  }
  // Mittelpunkt des Kreises (bbox-Zentrum) – die 3D-Welt wird darum zentriert,
  // damit der Christbaum immer in der Mitte der Anlage steht.
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.gx < minX) minX = p.gx; if (p.gx > maxX) maxX = p.gx;
    if (p.gy < minY) minY = p.gy; if (p.gy > maxY) maxY = p.gy;
  }
  const cgx = (minX + maxX) / 2, cgy = (minY + maxY) / 2;

  // Schließpunkt = Startpunkt: kleine Restlänge des Bogens weglassen
  return { seq, pts, lens, total: lens[lens.length - 1], cgx, cgy };
}

/* Position & Richtung auf dem Pfad (Weltkoordinaten, y = Höhe) */
function posAt(loop, dist) {
  const d = ((dist % loop.total) + loop.total) % loop.total;
  const { pts, lens } = loop;
  let i = 1;
  while (i < lens.length - 1 && lens[i] < d) i++;
  const t = (d - lens[i - 1]) / (lens[i] - lens[i - 1] || 1);
  const a = pts[i - 1], b = pts[i];
  const wx = lerp(a.gx, b.gx, t) - loop.cgx;
  const wz = lerp(a.gy, b.gy, t) - loop.cgy;
  const dxw = (b.gx - a.gx), dzw = (b.gy - a.gy);
  const len = Math.hypot(dxw, dzw) || 1;
  return {
    x: wx * CELL, z: wz * CELL,
    tx: dxw / len, tz: dzw / len,
    yaw: Math.atan2(-dzw / len, dxw / len),
  };
}

function loopClosed() { return state.loop !== null; }

/* Gitterkoordinaten -> Weltkoordinaten (zentriert am geplanten Kreis) */
function toWorld(loop, gx, gy) {
  return { x: (gx - loop.cgx) * CELL, z: (gy - loop.cgy) * CELL };
}

/* ---------------- Planungs-UI (Status/Buttons) ---------------- */

function planChanged() {
  state.loop = computeLoop();
  updatePaletteUI();
  if (state.loop) {
    statusBadge.textContent = "✅ Runde geschlossen!";
    statusBadge.className = "ch-badge ch-badge-forest";
    statusEl.textContent = "Die Runde ist geschlossen – drück auf Play und der Zug startet seine ewige Fahrt! 🚂✨";
    statusEl.className = "plan-status ok";
  } else {
    statusBadge.textContent = "⬜ Runde noch offen";
    statusBadge.className = "ch-badge";
    statusEl.textContent = state.rails.size === 0
      ? "Wähle links eine Schiene und klick sie aufs Brett – baue eine geschlossene Runde um den Christbaum!"
      : "Gut gesetzt! Verbinde die offenen roten Enden …";
    statusEl.className = "plan-status";
  }
  btnPlay.disabled = !state.loop;
}

/* ---------------- 2D-Zeichnung (Planung) ---------------- */

const pctx = planCanvas.getContext("2d");
let planW = 0, planH = 0, cellPx = 40, boardOx = 0, boardOy = 0;

function resizePlan() {
  const wrap = planCanvas.parentElement;
  const w = Math.max(240, wrap.clientWidth - 4);
  const h = Math.max(200, wrap.clientHeight - 4);
  const dpr = window.devicePixelRatio || 1;
  planCanvas.width = Math.round(w * dpr);
  planCanvas.height = Math.round(h * dpr);
  planCanvas.style.width = w + "px";
  planCanvas.style.height = h + "px";
  pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  planW = w; planH = h;
  cellPx = Math.min((w - 24) / COLS, (h - 24) / ROWS);
  boardOx = (w - cellPx * COLS) / 2;
  boardOy = (h - cellPx * ROWS) / 2;
}

function cellFromEvent(e) {
  const rect = planCanvas.getBoundingClientRect();
  const px = (e.clientX !== undefined ? e.clientX - rect.left : e.offsetX);
  const py = (e.clientY !== undefined ? e.clientY - rect.top : e.offsetY);
  return {
    x: Math.floor((px - boardOx) / cellPx),
    y: Math.floor((py - boardOy) / cellPx),
  };
}

function gx2px(gx) { return boardOx + gx * cellPx; }
function gy2px(gy) { return boardOy + gy * cellPx; }

/* Eine Schiene in ihre Zelle zeichnen (genau ein Feld).
   ctx = Zielkontext, cell = Pixelgröße einer Zelle, ox/oy = linke obere Ecke der Zelle. */
function renderRail(ctx, rail, cell, ox, oy, alpha, pulse) {
  const px = (gx) => ox + (gx - rail.x) * cell;
  const py = (gy) => oy + (gy - rail.y) * cell;
  const [a, b] = connsOf(rail);
  const mA = edgeMid(rail.x, rail.y, a), mB = edgeMid(rail.x, rail.y, b);
  const ax = px(mA.gx), ay = py(mA.gy);
  const bx = px(mB.gx), by = py(mB.gy);

  // Geometrie: Gerade (Richtung + Senkrechte) oder 90°-Bogen (Zentrum + Winkel)
  let straight = null, arc = null;
  if (rail.t === "S") {
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    straight = { ux: dx / len, uy: dy / len };
  } else {
    const C = cornerOf(rail.x, rail.y, rail.r);
    const cx = px(C.gx), cy = py(C.gy);
    const R = 0.5 * cell;
    const aA = Math.atan2(mA.gy - C.gy, mA.gx - C.gx);
    const aB = Math.atan2(mB.gy - C.gy, mB.gx - C.gx);
    let d = aB - aA;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    arc = { cx, cy, R, aA, d };
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = "butt";

  // Schotterbett
  ctx.strokeStyle = "#b7ae9c";
  ctx.lineWidth = cell * 0.42;
  ctx.beginPath();
  if (straight) { ctx.moveTo(ax, ay); ctx.lineTo(bx, by); }
  else ctx.arc(arc.cx, arc.cy, arc.R, arc.aA, arc.aA + arc.d, arc.d < 0);
  ctx.stroke();

  // Schwellen
  ctx.strokeStyle = "#7c5a38";
  ctx.lineWidth = cell * 0.085;
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    ctx.beginPath();
    if (straight) {
      const sx = ax + (bx - ax) * t, sy = ay + (by - ay) * t;
      ctx.moveTo(sx - straight.uy * cell * 0.2, sy + straight.ux * cell * 0.2);
      ctx.lineTo(sx + straight.uy * cell * 0.2, sy - straight.ux * cell * 0.2);
    } else {
      const th = arc.aA + arc.d * t;
      const cos = Math.cos(th), sin = Math.sin(th);
      ctx.moveTo(arc.cx + cos * (arc.R - cell * 0.2), arc.cy + sin * (arc.R - cell * 0.2));
      ctx.lineTo(arc.cx + cos * (arc.R + cell * 0.2), arc.cy + sin * (arc.R + cell * 0.2));
    }
    ctx.stroke();
  }

  // Schienen (glänzend)
  ctx.strokeStyle = "#5d6470";
  ctx.lineWidth = Math.max(1.6, cell * 0.045);
  for (const off of [-0.07, 0.07]) {
    ctx.beginPath();
    if (straight) {
      ctx.moveTo(ax - straight.uy * off * cell, ay + straight.ux * off * cell);
      ctx.lineTo(bx - straight.uy * off * cell, by + straight.ux * off * cell);
    } else {
      ctx.arc(arc.cx, arc.cy, arc.R + off * cell, arc.aA, arc.aA + arc.d, arc.d < 0);
    }
    ctx.stroke();
  }

  // Offene (nicht angekoppelte) Enden rot pulsierend markieren
  if (pulse) {
    for (const dd of connsOf(rail)) {
      const nb = railAt(rail.x + DIRS[dd].dx, rail.y + DIRS[dd].dy);
      if (!(nb && connsOf(nb).includes(OPP[dd]))) {
        const m = edgeMid(rail.x, rail.y, dd);
        ctx.fillStyle = "rgba(230, 60, 60," + (0.55 + 0.35 * Math.sin(state.planTime * 5)) + ")";
        ctx.beginPath();
        ctx.arc(px(m.gx), py(m.gy), cell * 0.09, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

function drawRail(ctx, rail, alpha, pulse) {
  renderRail(ctx, rail, cellPx, gx2px(rail.x), gy2px(rail.y), alpha, pulse);
}

function drawPlan(dt) {
  state.planTime += dt;
  const w = planW, h = planH;
  pctx.clearRect(0, 0, w, h);

  // Brett
  const bx = boardOx, by = boardOy, bs = cellPx;
  const grad = pctx.createLinearGradient(bx, by, bx, by + bs * ROWS);
  grad.addColorStop(0, "#f2f6fc");
  grad.addColorStop(1, "#dbe6f3");
  pctx.fillStyle = grad;
  pctx.strokeStyle = "#9fb4cc";
  pctx.lineWidth = 2;
  roundRect(pctx, bx - 6, by - 6, bs * COLS + 12, bs * ROWS + 12, 12);
  pctx.fill();
  pctx.stroke();

  // Raster
  pctx.strokeStyle = "rgba(110,140,175,0.16)";
  pctx.lineWidth = 1;
  for (let i = 0; i <= COLS; i++) {
    pctx.beginPath(); pctx.moveTo(gx2px(i), by); pctx.lineTo(gx2px(i), by + bs * ROWS); pctx.stroke();
  }
  for (let j = 0; j <= ROWS; j++) {
    pctx.beginPath(); pctx.moveTo(bx, gy2px(j)); pctx.lineTo(bx + bs * COLS, gy2px(j)); pctx.stroke();
  }

  // Christbaum in der Mitte (Brettmitte = Punkt (COLS/2, ROWS/2))
  const tgx = COLS / 2, tgy = ROWS / 2;
  const tx = gx2px(tgx), ty = gy2px(tgy);
  const glow = pctx.createRadialGradient(tx, ty, 0, tx, ty, bs * 1.15);
  glow.addColorStop(0, "rgba(255, 214, 130, 0.5)");
  glow.addColorStop(1, "rgba(255, 214, 130, 0)");
  pctx.fillStyle = glow;
  pctx.beginPath(); pctx.arc(tx, ty, bs * 1.15, 0, Math.PI * 2); pctx.fill();
  pctx.font = Math.round(bs * 1.05) + "px serif";
  pctx.textAlign = "center";
  pctx.textBaseline = "middle";
  pctx.fillText("🎄", tx, ty);
  pctx.font = Math.round(bs * 0.42) + "px serif";
  pctx.fillText("🎁", tx - bs * 0.42, ty + bs * 0.38);
  pctx.fillText("🎁", tx + bs * 0.42, ty + bs * 0.34);

  // Geister-Vorschau der ausgewählten Schiene
  if (state.hover && !railAt(state.hover.x, state.hover.y)) {
    renderRail(pctx, { x: state.hover.x, y: state.hover.y, t: state.sel.t, r: state.sel.r },
      cellPx, gx2px(state.hover.x), gy2px(state.hover.y), 0.32, false);
  }

  // Schienen
  for (const rail of state.rails.values()) drawRail(pctx, rail, 1, true);

  // Mini-Zug auf geschlossenem Kreis
  if (state.loop) {
    const d = (state.planTime * 0.12) % 1;
    const p = posAt(state.loop, d * state.loop.total);
    const px = gx2px(p.x / CELL + state.loop.cgx), py = gy2px(p.z / CELL + state.loop.cgy);
    pctx.save();
    pctx.translate(px, py);
    pctx.rotate(Math.atan2(p.tz, p.tx));
    pctx.font = Math.round(bs * 0.5) + "px serif";
    pctx.textAlign = "center";
    pctx.textBaseline = "middle";
    pctx.fillText("🚂", 0, 0);
    pctx.restore();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* ---------------- Planungs-Input ---------------- */

planCanvas.addEventListener("mousemove", (e) => {
  const c = cellFromEvent(e);
  state.hover = (c.x >= 0 && c.y >= 0 && c.x < COLS && c.y < ROWS) ? c : null;
});
planCanvas.addEventListener("mouseleave", () => { state.hover = null; });
planCanvas.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  if (state.mode !== "plan") return;
  const c = cellFromEvent(e);
  removeRail(c.x, c.y);
});
planCanvas.addEventListener("click", (e) => {
  if (state.mode !== "plan") return;
  const c = cellFromEvent(e);
  if (c.x < 0 || c.y < 0 || c.x >= COLS || c.y >= ROWS) return;
  if (railAt(c.x, c.y)) rotateRail(c.x, c.y);
  else placeRail(c.x, c.y, state.sel);
});

/* ============================================================
   3D: Mini-WebGL-Engine
   ============================================================ */

let gl = null, prog = null, aPos = 0, aNorm = 0, aCol = 0;
const u = {}; // Uniform-Locations

function m4Persp(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), m = new Float32Array(16);
  m[0] = f / aspect; m[5] = f;
  m[10] = (far + near) / (near - far); m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  return m;
}
function m4LookAt(eye, target) {
  const up = [0, 1, 0];
  let fx = target[0] - eye[0], fy = target[1] - eye[1], fz = target[2] - eye[2];
  const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
  let sx = fy * up[2] - fz * up[1], sy = fz * up[0] - fx * up[2], sz = fx * up[1] - fy * up[0];
  const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
  const ux = sy * fz - sz * fy, uy = sz * fx - sx * fz, uz = sx * fy - sy * fx;
  const m = new Float32Array(16);
  m[0] = sx; m[1] = ux; m[2] = -fx; m[3] = 0;
  m[4] = sy; m[5] = uy; m[6] = -fy; m[7] = 0;
  m[8] = sz; m[9] = uz; m[10] = -fz; m[11] = 0;
  m[12] = -(sx * eye[0] + sy * eye[1] + sz * eye[2]);
  m[13] = -(ux * eye[0] + uy * eye[1] + uz * eye[2]);
  m[14] = fx * eye[0] + fy * eye[1] + fz * eye[2];
  m[15] = 1;
  return m;
}
function m4Model(x, y, z, ry, s) {
  const m = new Float32Array(16), c = Math.cos(ry), sn = Math.sin(ry), sc = s || 1;
  m[0] = c * sc; m[2] = -sn * sc; m[5] = sc; m[8] = sn * sc; m[10] = c * sc; m[15] = 1;
  m[12] = x; m[13] = y; m[14] = z;
  return m;
}

const VS = `
attribute vec3 aPos; attribute vec3 aNorm; attribute vec3 aCol;
uniform mat4 uProj; uniform mat4 uView; uniform mat4 uModel;
varying vec3 vCol; varying float vDist;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vec4 vp = uView * wp;
  vDist = length(vp.xyz);
  vCol = aCol;
  gl_Position = uProj * vp;
}`;

const FS = `
precision mediump float;
varying vec3 vCol; varying float vDist;
uniform vec3 uFogCol; uniform float uFogK;
void main() {
  float f = clamp(1.0 - exp(-uFogK * vDist * vDist), 0.0, 1.0);
  gl_FragColor = vec4(mix(vCol, uFogCol, f), 1.0);
}`;

function initGL() {
  gl = rideCanvas.getContext("webgl", { antialias: true }) ||
       rideCanvas.getContext("experimental-webgl");
  if (!gl) throw new Error("WebGL nicht verfügbar");

  function sh(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);

  aPos = gl.getAttribLocation(prog, "aPos");
  aNorm = gl.getAttribLocation(prog, "aNorm");
  aCol = gl.getAttribLocation(prog, "aCol");
  for (const n of ["uProj", "uView", "uModel", "uFogCol", "uFogK"])
    u[n] = gl.getUniformLocation(prog, n);

  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0.045, 0.07, 0.135, 1);
  gl.uniform3f(u.uFogCol, 0.045, 0.07, 0.135);
  gl.uniform1f(u.uFogK, 0.0016);
}

function resizeRide() {
  const dpr = window.devicePixelRatio || 1;
  const w = rideCanvas.clientWidth || rideCanvas.width;
  const h = rideCanvas.clientHeight || rideCanvas.height;
  rideCanvas.width = Math.round(w * dpr);
  rideCanvas.height = Math.round(h * dpr);
  snowCanvas.width = rideCanvas.width;
  snowCanvas.height = rideCanvas.height;
  if (gl) gl.viewport(0, 0, rideCanvas.width, rideCanvas.height);
}

/* ---------------- Licht & Mesh-Bauer ---------------- */

const LDIR = (() => {
  const v = [-0.45, 0.78, 0.42], l = Math.hypot(...v);
  return v.map(x => x / l);
})();
const AMB = [0.34, 0.37, 0.47];
const DIF = [0.60, 0.62, 0.66];
const STAR = { p: [0, 1.95, 0], col: [1.0, 0.86, 0.6], int: 1.15, range: 6.5 };

function shade(px, py, pz, nx, ny, nz, c, em) {
  if (em) return [c[0], c[1], c[2]];
  const ndl = Math.max(0, nx * LDIR[0] + ny * LDIR[1] + nz * LDIR[2]);
  const dx = px - STAR.p[0], dy = py - STAR.p[1], dz = pz - STAR.p[2];
  const d = Math.hypot(dx, dy, dz);
  const s = STAR.int * Math.max(0, 1 - d / STAR.range);
  const s2 = s * s;
  return [
    clamp(c[0] * (AMB[0] + DIF[0] * ndl + STAR.col[0] * s2 * 1.5), 0, 1),
    clamp(c[1] * (AMB[1] + DIF[1] * ndl + STAR.col[1] * s2 * 1.5), 0, 1),
    clamp(c[2] * (AMB[2] + DIF[2] * ndl + STAR.col[2] * s2 * 1.5), 0, 1),
  ];
}

function newCtx() { return { a: [] }; }

function pushV(ctx, x, y, z, nx, ny, nz, r, g, b) {
  ctx.a.push(x, y, z, nx, ny, nz, r, g, b);
}

function pushQuad(ctx, p1, p2, p3, p4, n, c, em) {
  const tris = [p1, p2, p3, p1, p3, p4];
  for (const p of tris) {
    const s = shade(p[0], p[1], p[2], n[0], n[1], n[2], c, em);
    pushV(ctx, p[0], p[1], p[2], n[0], n[1], n[2], s[0], s[1], s[2]);
  }
}

function pushBox(ctx, cx, cy, cz, sx, sy, sz, ry, c, em) {
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  const co = Math.cos(ry || 0), si = Math.sin(ry || 0);
  const pt = (lx, ly, lz) => [cx + lx * co + lz * si, cy + ly, cz - lx * si + lz * co];
  const nr = (lx, ly, lz) => [lx * co + lz * si, ly, -lx * si + lz * co];
  const faces = [
    { c: [[hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz], [-hx, -hy, hz]], n: [1, 0, 0] },
    { c: [[-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz], [hx, -hy, -hz]], n: [-1, 0, 0] },
    { c: [[-hx, hy, hz], [-hx, hy, -hz], [hx, hy, -hz], [hx, hy, hz]], n: [0, 1, 0] },
    { c: [[-hx, -hy, -hz], [-hx, -hy, hz], [hx, -hy, hz], [hx, -hy, -hz]], n: [0, -1, 0] },
    { c: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]], n: [0, 0, 1] },
    { c: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]], n: [0, 0, -1] },
  ];
  for (const f of faces)
    pushQuad(ctx, pt(...f.c[0]), pt(...f.c[1]), pt(...f.c[2]), pt(...f.c[3]), nr(...f.n), c, em);
}

function pushDiscY(ctx, cx, y, cz, r, segs, c, em) {
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
    pushQuad(ctx,
      [cx, y, cz],
      [cx + Math.cos(a0) * r, y, cz + Math.sin(a0) * r],
      [cx + Math.cos(a1) * r, y, cz + Math.sin(a1) * r],
      [cx, y, cz], [0, 1, 0], c, em);
  }
}

function pushCylY(ctx, cx, y0, cz, r, h, segs, c, em) {
  const y1 = y0 + h;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
    const p00 = [cx + Math.cos(a0) * r, y0, cz + Math.sin(a0) * r];
    const p01 = [cx + Math.cos(a0) * r, y1, cz + Math.sin(a0) * r];
    const p11 = [cx + Math.cos(a1) * r, y1, cz + Math.sin(a1) * r];
    const p10 = [cx + Math.cos(a1) * r, y0, cz + Math.sin(a1) * r];
    pushQuad(ctx, p00, p10, p11, p01, [Math.cos((a0 + a1) / 2), 0, Math.sin((a0 + a1) / 2)], c, em);
  }
  pushDiscY(ctx, cx, y1, cz, r, segs, c, em);
}

function pushCylX(ctx, cx, cy, cz, r, len, segs, c, em) {
  const hx = len / 2;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
    const p00 = [cx - hx, cy + Math.cos(a0) * r, cz + Math.sin(a0) * r];
    const p01 = [cx + hx, cy + Math.cos(a0) * r, cz + Math.sin(a0) * r];
    const p11 = [cx + hx, cy + Math.cos(a1) * r, cz + Math.sin(a1) * r];
    const p10 = [cx - hx, cy + Math.cos(a1) * r, cz + Math.sin(a1) * r];
    pushQuad(ctx, p00, p10, p11, p01, [0, Math.cos((a0 + a1) / 2), Math.sin((a0 + a1) / 2)], c, em);
  }
}

function pushCylZ(ctx, cx, cy, cz, r, w, segs, c, em) {
  const hz = w / 2;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
    const p00 = [cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cz - hz];
    const p01 = [cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cz + hz];
    const p11 = [cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, cz + hz];
    const p10 = [cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, cz - hz];
    pushQuad(ctx, p00, p10, p11, p01, [Math.cos((a0 + a1) / 2), Math.sin((a0 + a1) / 2), 0], c, em);
  }
}

function pushConeY(ctx, cx, yBase, cz, r, h, segs, c, em) {
  const sign = h >= 0 ? 1 : -1;
  const apex = [cx, yBase + h, cz];
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
    const p0 = [cx + Math.cos(a0) * r, yBase, cz + Math.sin(a0) * r];
    const p1 = [cx + Math.cos(a1) * r, yBase, cz + Math.sin(a1) * r];
    const am = (a0 + a1) / 2;
    const nl = Math.hypot(Math.cos(am) * h, r, Math.sin(am) * h) || 1;
    const n = [sign * Math.cos(am) * h / nl, sign * r / nl, sign * Math.sin(am) * h / nl];
    pushQuad(ctx, p0, p1, apex, apex, n, c, em);
  }
}

function pushConeX(ctx, xBase, cy, cz, r, h, segs, c, em) {
  const sign = h >= 0 ? 1 : -1;
  const apex = [xBase + h, cy, cz];
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
    const p0 = [xBase, cy + Math.cos(a0) * r, cz + Math.sin(a0) * r];
    const p1 = [xBase, cy + Math.cos(a1) * r, cz + Math.sin(a1) * r];
    const am = (a0 + a1) / 2;
    const nl = Math.hypot(r, Math.cos(am) * h, Math.sin(am) * h) || 1;
    const n = [sign * r / nl, sign * Math.cos(am) * h / nl, sign * Math.sin(am) * h / nl];
    pushQuad(ctx, p0, p1, apex, apex, n, c, em);
  }
}

function pushSphereY(ctx, cx, cy, cz, r, segs, rings, c, em) {
  for (let i = 0; i < rings; i++) {
    const t0 = (i / rings) * Math.PI, t1 = ((i + 1) / rings) * Math.PI;
    for (let j = 0; j < segs; j++) {
      const p0 = (t, a) => [
        cx + Math.sin(t) * Math.cos(a) * r, cy + Math.cos(t) * r, cz + Math.sin(t) * Math.sin(a) * r];
      const a0 = (j / segs) * Math.PI * 2, a1 = ((j + 1) / segs) * Math.PI * 2;
      const q = [p0(t0, a0), p0(t0, a1), p0(t1, a1), p0(t1, a0)];
      const nrm = (p) => [(p[0] - cx) / r, (p[1] - cy) / r, (p[2] - cz) / r];
      const n = nrm(q[0]);
      pushQuad(ctx, q[0], q[1], q[2], q[3], n, c, em);
    }
  }
}

function mkMesh(ctx) {
  const arr = new Float32Array(ctx.a);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
  return { vbo, n: arr.length / 9 };
}

function drawMesh(mesh, model) {
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
  gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 36, 0);
  gl.vertexAttribPointer(aNorm, 3, gl.FLOAT, false, 36, 12);
  gl.vertexAttribPointer(aCol, 3, gl.FLOAT, false, 36, 24);
  gl.enableVertexAttribArray(aPos);
  gl.enableVertexAttribArray(aNorm);
  gl.enableVertexAttribArray(aCol);
  gl.uniformMatrix4fv(u.uModel, false, model);
  gl.drawArrays(gl.TRIANGLES, 0, mesh.n);
}

const IDENT = m4Model(0, 0, 0, 0);

/* ---------------- 3D-Welt bauen ---------------- */

let worldMesh = null, smokeMesh = null;
const vehicleMeshes = [];   // [loco, wagon1, wagon2, wagon3]
const VEHICLE_OFFSETS = [0, -1.55, -3.1, -4.65];

function buildWorld(loop) {
  if (worldMesh && gl) gl.deleteBuffer(worldMesh.vbo); // alte Anlage freigeben
  const ctx = newCtx();
  const rng = mulberry32(20261218);

  // Boden: Schneewiese
  pushDiscY(ctx, 0, 0, 0, 30, 48, [0.87, 0.9, 0.96], false);
  // Funkeln im Schnee
  for (let i = 0; i < 130; i++) {
    const a = rng() * Math.PI * 2, r = 1.2 + rng() * 27;
    pushDiscY(ctx, Math.cos(a) * r, 0.012, Math.sin(a) * r, 0.03 + rng() * 0.04, 4,
      [0.95, 0.97, 1.0], true);
  }

  // Gleis aus dem geplanten Pfad
  const pts = loop.pts.map(p => toWorld(loop, p.gx, p.gy));
  const N = pts.length;
  // Laufende Gleislänge – für gleichmäßige Schwellen (0,45 m Abstand)
  const cum = [0];
  for (let i = 0; i < N; i++) {
    const a = pts[i], b = pts[(i + 1) % N];
    cum.push(cum[i] + Math.hypot(b.x - a.x, b.z - a.z));
  }
  let nextSleeper = 0.2;
  for (let i = 0; i < N; i++) {
    const a = pts[i], b = pts[(i + 1) % N];
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1e-6;
    const ux = dx / len, uz = dz / len;
    const px = uz, pz = -ux;            // Senkrecht
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    const yaw = Math.atan2(-uz, ux);

    // Schotterbett (Deckfläche)
    const e = len / 2 + 0.03;
    pushQuad(ctx,
      [mx - ux * e - px * 0.62, 0.045, mz - uz * e - pz * 0.62],
      [mx + ux * e - px * 0.62, 0.045, mz + uz * e - pz * 0.62],
      [mx + ux * e + px * 0.62, 0.045, mz + uz * e + pz * 0.62],
      [mx - ux * e + px * 0.62, 0.045, mz - uz * e + pz * 0.62],
      [0, 1, 0], [0.37, 0.35, 0.32], false);

    // Schienen
    pushBox(ctx, mx + px * GAUGE_OFF, 0.16, mz + pz * GAUGE_OFF, len + 0.03, 0.11, 0.09, yaw, [0.72, 0.75, 0.8], false);
    pushBox(ctx, mx - px * GAUGE_OFF, 0.16, mz - pz * GAUGE_OFF, len + 0.03, 0.11, 0.09, yaw, [0.72, 0.75, 0.8], false);

    // Schwellen im festen Abstand (unabhängig von Kurve/Gerade)
    if (cum[i] >= nextSleeper) {
      pushBox(ctx, mx, 0.075, mz, 0.17, 0.06, 0.95, yaw, [0.42, 0.28, 0.16], false);
      nextSleeper += 0.45;
    }
  }

  // Christbaum in der Mitte
  pushCylY(ctx, 0, 0, 0, 0.13, 0.62, 8, [0.36, 0.24, 0.13], false);
  const treeTiers = [
    { r: 0.66, h: 0.8, y: 0.55 },
    { r: 0.48, h: 0.7, y: 1.05 },
    { r: 0.3, h: 0.6, y: 1.5 },
  ];
  for (const t of treeTiers) pushConeY(ctx, 0, t.y, 0, t.r, t.h, 12, [0.13, 0.4, 0.22], false);
  // Stern (leuchtet)
  pushConeY(ctx, 0, 1.98, 0, 0.14, 0.26, 6, [1.0, 0.88, 0.55], true);
  pushConeY(ctx, 0, 2.24, 0, 0.14, -0.26, 6, [1.0, 0.88, 0.55], true);
  // Christbaumkugeln
  const ballCols = [[0.95, 0.2, 0.2], [1.0, 0.8, 0.25], [0.3, 0.55, 1.0], [0.95, 0.45, 0.7]];
  let ballIdx = 0;
  for (const t of treeTiers) {
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + t.y;
      const rr = t.r * 0.8;
      pushSphereY(ctx, Math.cos(a) * rr, t.y + t.h * 0.35, Math.sin(a) * rr, 0.075, 8, 5,
        ballCols[ballIdx++ % ballCols.length], true);
    }
  }

  // Geschenke unterm Baum
  const gifts = [
    { x: 0.55, z: 0.35, c: [0.8, 0.18, 0.18] },
    { x: -0.6, z: 0.25, c: [0.16, 0.45, 0.3] },
    { x: 0.1, z: -0.62, c: [0.2, 0.35, 0.75] },
  ];
  for (const g of gifts) {
    pushBox(ctx, g.x, 0.14, g.z, 0.3, 0.28, 0.3, 0.4, g.c, false);
    pushBox(ctx, g.x, 0.285, g.z, 0.32, 0.045, 0.1, 0.4, [0.95, 0.85, 0.6], false);
  }

  // Schneemann als Zuschauer (außerhalb des Kreises)
  const sx = 3.6, sz = -0.4;
  pushSphereY(ctx, sx, 0.4, sz, 0.42, 10, 6, [0.92, 0.94, 0.98], false);
  pushSphereY(ctx, sx, 0.95, sz, 0.3, 10, 6, [0.94, 0.96, 0.99], false);
  pushSphereY(ctx, sx, 1.32, sz, 0.21, 8, 5, [0.95, 0.97, 1.0], false);
  pushConeX(ctx, sx - 0.2, 1.33, sz, 0.05, -0.24, 6, [0.95, 0.55, 0.15], false);
  pushSphereY(ctx, sx - 0.08, 1.38, sz - 0.09, 0.028, 4, 3, [0.05, 0.05, 0.08], false);
  pushSphereY(ctx, sx - 0.08, 1.38, sz + 0.09, 0.028, 4, 3, [0.05, 0.05, 0.08], false);
  pushBox(ctx, sx, 1.56, sz, 0.16, 0.12, 0.16, 0, [0.45, 0.15, 0.1], false);

  worldMesh = mkMesh(ctx);
}

/* ---------------- Zug bauen ---------------- */

function buildVehicles() {
  // Lokomotive (Advent-Express)
  let c = newCtx();
  const RED = [0.72, 0.12, 0.11], DARK = [0.16, 0.17, 0.2], WARM = [1.0, 0.82, 0.5];
  pushBox(c, 0, 0.28, 0, 1.06, 0.1, 0.56, 0, DARK, false);                       // Rahmen
  pushCylX(c, 0.08, 0.52, 0, 0.2, 0.62, 12, RED, false);                         // Kessel
  pushCylX(c, 0.36, 0.52, 0, 0.225, 0.06, 12, [0.8, 0.7, 0.4], false);            // Kesselring
  pushBox(c, -0.32, 0.62, 0, 0.34, 0.42, 0.5, 0, RED, false);                    // Führerhaus
  pushBox(c, -0.32, 0.68, 0, 0.26, 0.17, 0.53, 0, WARM, true);                   // Führerhaus-Fenster (leuchtet)
  pushBox(c, -0.32, 0.86, 0, 0.42, 0.05, 0.56, 0, DARK, false);                  // Dach
  pushCylY(c, 0.3, 0.72, 0, 0.062, 0.24, 8, DARK, false);                       // Schornstein
  pushBox(c, 0.5, 0.44, 0, 0.05, 0.14, 0.18, 0, [1.0, 0.96, 0.82], true);        // Scheinwerfer
  pushBox(c, 0.5, 0.2, 0, 0.14, 0.16, 0.5, -0.5, [0.55, 0.12, 0.1], false);      // Rammbalken
  for (const wx of [-0.28, 0.3]) for (const wz of [-0.28, 0.28])
    pushCylZ(c, wx, 0.18, wz, 0.13, 0.06, 10, [0.1, 0.1, 0.12], false);
  vehicleMeshes[0] = mkMesh(c);

  // Wagen 1: grüner Personenwagen mit warmen Fenstern
  c = newCtx();
  pushBox(c, 0, 0.26, 0, 1.0, 0.08, 0.52, 0, DARK, false);
  pushBox(c, 0, 0.52, 0, 0.92, 0.44, 0.5, 0, [0.15, 0.42, 0.24], false);
  pushBox(c, 0, 0.58, 0, 0.66, 0.16, 0.53, 0, WARM, true);
  pushBox(c, 0, 0.77, 0, 1.0, 0.05, 0.55, 0, [0.2, 0.32, 0.2], false);
  for (const wx of [-0.3, 0.3]) for (const wz of [-0.28, 0.28])
    pushCylZ(c, wx, 0.18, wz, 0.12, 0.06, 10, [0.1, 0.1, 0.12], false);
  vehicleMeshes[1] = mkMesh(c);

  // Wagen 2: Flachwagen mit Tannenbäumchen
  c = newCtx();
  pushBox(c, 0, 0.28, 0, 1.0, 0.14, 0.5, 0, [0.4, 0.27, 0.15], false);
  pushBox(c, 0, 0.38, 0, 1.02, 0.03, 0.1, 0, DARK, false);
  pushCylY(c, 0, 0.4, 0, 0.05, 0.14, 6, [0.32, 0.2, 0.1], false);
  pushConeY(c, 0, 0.5, 0, 0.24, 0.52, 10, [0.14, 0.42, 0.24], false);
  pushConeY(c, 0, 0.98, 0, 0.06, 0.12, 6, [1.0, 0.88, 0.55], true);
  pushSphereY(c, 0.14, 0.68, 0.06, 0.05, 6, 4, [0.95, 0.2, 0.2], true);
  pushSphereY(c, -0.12, 0.78, 0.08, 0.05, 6, 4, [0.3, 0.55, 1.0], true);
  for (const wx of [-0.3, 0.3]) for (const wz of [-0.28, 0.28])
    pushCylZ(c, wx, 0.18, wz, 0.12, 0.06, 10, [0.1, 0.1, 0.12], false);
  vehicleMeshes[2] = mkMesh(c);

  // Wagen 3: roter Caboose (Zugschluss)
  c = newCtx();
  pushBox(c, 0, 0.26, 0, 1.0, 0.08, 0.52, 0, DARK, false);
  pushBox(c, 0, 0.52, 0, 0.92, 0.44, 0.5, 0, [0.68, 0.14, 0.13], false);
  pushBox(c, 0, 0.58, 0, 0.66, 0.16, 0.53, 0, WARM, true);
  pushBox(c, 0, 0.8, 0, 0.3, 0.16, 0.34, 0, [0.6, 0.12, 0.11], false);          // Kanzel
  pushBox(c, 0, 0.8, 0, 0.18, 0.1, 0.36, 0, WARM, true);
  pushBox(c, 0, 0.89, 0, 0.38, 0.05, 0.4, 0, DARK, false);
  for (const wx of [-0.3, 0.3]) for (const wz of [-0.28, 0.28])
    pushCylZ(c, wx, 0.18, wz, 0.12, 0.06, 10, [0.1, 0.1, 0.12], false);
  vehicleMeshes[3] = mkMesh(c);

  // Rauch-Puff (ein kleines Mesh, mehrfach gezeichnet)
  const sc = newCtx();
  pushSphereY(sc, 0, 0, 0, 1.0, 8, 5, [0.78, 0.8, 0.85], true);
  smokeMesh = mkMesh(sc);
}

/* ---------------- 3D-Fahrt: Zustand ---------------- */

const ride = {
  loop: null,
  dist: 0,
  round: 1,
  speed: 1.05,
  cam: "drone",             // 'drone' | 'chase'
  droneAng: 0.9,
  droneRadius: 8.5,
  camEye: [6, 4, 6],
  camTarget: [0, 0.7, 0],
  puffs: [],
  puffTimer: 0,
  time: 0,
};

function rideSpeed() {
  return Math.min(1.05 + (ride.round - 1) * 0.07, 1.5);
}

function startRide() {
  if (!state.loop) return false;
  if (!gl) initGL();
  if (!worldMesh) { buildWorld(state.loop); buildVehicles(); }
  else { buildWorld(state.loop); }  // Anlage kann neu geplant worden sein
  ride.loop = state.loop;
  ride.dist = 0; ride.round = 1; ride.speed = rideSpeed();
  ride.puffs = []; ride.puffTimer = 0;
  ride.cam = "drone";
  ride.droneAng = 0.9;
  updateCamBtn();
  hudRound.textContent = "🌀 Runde 1";
  hudSpeed.textContent = "🚂 " + Math.round(ride.speed * 22) + " km/h";
  showMsg("Der Advent-Express fährt endlos um den Christbaum! 🎄🚂", 6);
  state.mode = "ride";
  planScreen.classList.add("hidden");
  rideScreen.classList.remove("hidden");
  resizeRide();
  audioStart();
  return true;
}

function stopRide() {
  state.mode = "plan";
  rideScreen.classList.add("hidden");
  planScreen.classList.remove("hidden");
  audioStop();
  resizePlan();
}

let msgTimer = 0;
function showMsg(text, secs) {
  hudMsg.textContent = text;
  msgTimer = secs || 4;
}

/* ---------------- 3D-Update & Render ---------------- */

function updateRide(dt) {
  ride.time += dt;
  ride.speed = rideSpeed();
  const prevDist = ride.dist;
  ride.dist += ride.speed * dt;
  const lapsDone = Math.floor(ride.dist / ride.loop.total);
  if (Math.floor(prevDist / ride.loop.total) < lapsDone) {
    ride.round++;
    hudRound.textContent = "🌀 Runde " + ride.round;
    hudSpeed.textContent = "🚂 " + Math.round(ride.speed * 22) + " km/h";
    if (ride.round === 5) showMsg("Schneemann winkt! 👋 Fünf Runden geschafft!", 5);
    else if (ride.round === 10) showMsg("Zehn Runden! Der Christbaum glitzert vor Freude ✨", 5);
    else if (ride.round === 25) showMsg("25 Runden – du bist offiziell Lokführer! 🎖️", 5);
  }

  // Rauch aus dem Schornstein
  ride.puffTimer -= dt;
  if (ride.puffTimer <= 0) {
    ride.puffTimer = 0.42;
    const p = posAt(ride.loop, ride.dist);
    // Schornstein liegt lokal bei (0.3, 0.96) → in Weltkoordinaten drehen
    const ca = Math.cos(p.yaw), sa = Math.sin(p.yaw);
    const lx = 0.3, lz = 0;
    ride.puffs.push({
      x: p.x + lx * ca + lz * sa,
      y: 0.98, z: p.z - lx * sa + lz * ca,
      age: 0,
    });
  }
  for (const p of ride.puffs) { p.age += dt; p.y += dt * 0.4; }
  ride.puffs = ride.puffs.filter(p => p.age < 3.2);

  // Kamera
  let eye, target;
  if (ride.cam === "chase") {
    const p = posAt(ride.loop, ride.dist);
    const back = 2.4, ahead = 2.0;
    eye = [p.x - p.tx * back, 1.25, p.z - p.tz * back];
    target = [p.x + p.tx * ahead, 0.45, p.z + p.tz * ahead];
  } else {
    ride.droneAng += dt * 0.07;
    const r = ride.droneRadius;
    eye = [Math.cos(ride.droneAng) * r, r * 0.55, Math.sin(ride.droneAng) * r];
    target = [0, 0.7, 0];
  }
  const k = 1 - Math.exp(-dt * 4.5);
  for (let i = 0; i < 3; i++) {
    ride.camEye[i] = lerp(ride.camEye[i], eye[i], k);
    ride.camTarget[i] = lerp(ride.camTarget[i], target[i], k);
  }

  if (msgTimer > 0) { msgTimer -= dt; if (msgTimer <= 0) hudMsg.textContent = ""; }
}

function renderRide() {
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  const aspect = rideCanvas.width / Math.max(1, rideCanvas.height);
  gl.uniformMatrix4fv(u.uProj, false, m4Persp(50 * Math.PI / 180, aspect, 0.05, 120));
  gl.uniformMatrix4fv(u.uView, false, m4LookAt(ride.camEye, ride.camTarget));

  drawMesh(worldMesh, IDENT);

  // Fahrzeuge
  for (let i = 0; i < vehicleMeshes.length; i++) {
    const p = posAt(ride.loop, ride.dist + VEHICLE_OFFSETS[i]);
    drawMesh(vehicleMeshes[i], m4Model(p.x, 0, p.z, p.yaw));
  }

  // Rauch
  for (const p of ride.puffs) {
    const s = 0.05 + p.age * 0.055;
    const fade = p.age > 2.4 ? Math.max(0.05, (3.2 - p.age) / 0.8) : 1;
    drawMesh(smokeMesh, m4Model(p.x, p.y, p.z, 0, s * fade));
  }
}

/* ---------------- Schneefall & Sterne (2D-Overlay) ---------------- */

const sctx = snowCanvas.getContext("2d");
const flakes = [];
const stars = [];
(function initFlakes() {
  const rng = mulberry32(777);
  for (let i = 0; i < 140; i++)
    flakes.push({ x: rng(), y: rng(), v: 0.5 + rng() * 1.1, s: 0.8 + rng() * 2.2, ph: rng() * 6.28 });
  for (let i = 0; i < 90; i++)
    stars.push({ x: rng(), y: rng() * 0.7, tw: rng() * 6.28, s: rng() < 0.15 ? 2.2 : 1.1 });
})();

function drawSnow(dt) {
  const w = snowCanvas.width, h = snowCanvas.height;
  sctx.clearRect(0, 0, w, h);
  if (snowOff) return;

  // Sterne
  sctx.fillStyle = "#ffffff";
  for (const st of stars) {
    st.tw += dt * 2;
    const a = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(st.tw));
    sctx.globalAlpha = a;
    sctx.fillRect(st.x * w, st.y * h, st.s, st.s);
  }
  // Mond
  sctx.globalAlpha = 0.9;
  const mg = sctx.createRadialGradient(w * 0.82, h * 0.16, 4, w * 0.82, h * 0.16, 46);
  mg.addColorStop(0, "rgba(255,246,214,0.95)");
  mg.addColorStop(0.25, "rgba(255,246,214,0.55)");
  mg.addColorStop(1, "rgba(255,246,214,0)");
  sctx.fillStyle = mg;
  sctx.beginPath(); sctx.arc(w * 0.82, h * 0.16, 46, 0, Math.PI * 2); sctx.fill();
  sctx.fillStyle = "#fff6d6";
  sctx.beginPath(); sctx.arc(w * 0.82, h * 0.16, 13, 0, Math.PI * 2); sctx.fill();

  // Schneeflocken
  sctx.fillStyle = "#ffffff";
  for (const f of flakes) {
    f.y += f.v * dt * 0.12;
    f.ph += dt;
    if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
    sctx.globalAlpha = 0.55 + 0.3 * Math.sin(f.ph * 2);
    sctx.beginPath();
    sctx.arc((f.x + Math.sin(f.ph * 0.7) * 0.006) * w, f.y * h, f.s, 0, Math.PI * 2);
    sctx.fill();
  }
  sctx.globalAlpha = 1;
}

let snowOff = false;

/* ---------------- Sound (WebAudio, klein & synthetisch) ---------------- */

const audio = { ctx: null, master: null, on: true, nextEvent: 0, tick: 0 };

function audioInit() {
  if (audio.ctx || typeof AudioContext === "undefined" && typeof webkitAudioContext === "undefined") return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  audio.ctx = new AC();
  audio.master = audio.ctx.createGain();
  audio.master.gain.value = 0.35;
  audio.master.connect(audio.ctx.destination);
}

function audioStart() {
  audioInit();
  if (!audio.ctx) return;
  if (audio.ctx.state === "suspended") audio.ctx.resume();
  audio.on = true; audio.tick = 0; audio.nextEvent = 0;
  btnSound.textContent = "🔊 Ton";
}

function audioStop() { audio.on = false; }

function bell(t, freq, vol) {
  const c = audio.ctx;
  const o = c.createOscillator(), g = c.createGain();
  o.type = "triangle";
  o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
  o.connect(g); g.connect(audio.master);
  o.start(t); o.stop(t + 0.45);
}

function chuff(t) {
  const c = audio.ctx;
  const dur = 0.14;
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = "lowpass"; f.frequency.value = 420;
  const g = c.createGain();
  g.gain.setValueAtTime(0.5, t);
  g.gain.exponentialRampToValueAtTime(0.01, t + dur);
  src.connect(f); f.connect(g); g.connect(audio.master);
  src.start(t);
}

function audioUpdate() {
  if (!audio.ctx || !audio.on) return;
  const now = audio.ctx.currentTime;
  if (audio.nextEvent < now) audio.nextEvent = now + 0.02;
  while (audio.nextEvent < now + 0.15) {
    const t = audio.nextEvent;
    chuff(t);
    if (audio.tick % 2 === 0) {
      // Jingle Bells: zwei Glocken pro Schlag
      bell(t, 1568, 0.16);
      bell(t + 0.09, 1318, 0.13);
    }
    audio.tick++;
    audio.nextEvent += 0.42;
  }
}

/* ---------------- Kamera-/UI-Events (3D) ---------------- */

function updateCamBtn() {
  btnCam.textContent = ride.cam === "drone" ? "🎥 Zug-Kamera" : "🎥 Drohne";
}

btnCam.addEventListener("click", () => {
  ride.cam = ride.cam === "drone" ? "chase" : "drone";
  updateCamBtn();
});

btnSound.addEventListener("click", () => {
  if (!audio.ctx) { audioInit(); }
  audio.on = !audio.on;
  if (audio.on) audioStart();
  btnSound.textContent = audio.on ? "🔊 Ton" : "🔇 Stumm";
});

btnPlan.addEventListener("click", stopRide);

let dragging = false, lastX = 0;
rideCanvas.addEventListener("pointerdown", (e) => {
  dragging = true; lastX = e.clientX;
  rideCanvas.classList.add("dragging");
  rideCanvas.setPointerCapture && rideCanvas.setPointerCapture(e.pointerId);
});
rideCanvas.addEventListener("pointermove", (e) => {
  if (!dragging) return;
  ride.droneAng += (e.clientX - lastX) * 0.006;
  lastX = e.clientX;
});
rideCanvas.addEventListener("pointerup", () => { dragging = false; rideCanvas.classList.remove("dragging"); });
rideCanvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  ride.droneRadius = clamp(ride.droneRadius + Math.sign(e.deltaY) * 0.7, 4.5, 16);
}, { passive: false });

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && state.mode === "ride") stopRide();
  if (e.key === "c" || e.key === "C") { ride.cam = ride.cam === "drone" ? "chase" : "drone"; updateCamBtn(); }
});

/* ---------------- Buttons: Play / Reset / Start ---------------- */

btnPlay.addEventListener("click", () => { startRide(); });
/* ---------------- Schienenkiste (Palette links) ---------------- */

const paletteBtns = [];

function buildPalette() {
  const size = 56, dpr = window.devicePixelRatio || 1;
  PALETTE.forEach((p, idx) => {
    const btn = document.createElement("button");
    btn.className = "palette-btn" + (idx === 0 ? " palette-btn-active" : "");
    btn.type = "button";
    btn.title = p.name + " – Taste " + p.key;

    const cv = document.createElement("canvas");
    cv.width = Math.round(size * dpr);
    cv.height = Math.round(size * dpr);
    const c = cv.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Mini-Brett: Zellhintergrund + Rasterandeutung
    c.fillStyle = "#e7eef7";
    c.fillRect(0, 0, size, size);
    c.strokeStyle = "rgba(110,140,175,0.25)";
    c.lineWidth = 1;
    c.strokeRect(0.5, 0.5, size - 1, size - 1);
    renderRail(c, { x: 0, y: 0, t: p.t, r: p.r }, size, 0, 0, 1, false);

    const label = document.createElement("span");
    label.className = "palette-label";
    label.textContent = p.name;
    btn.appendChild(cv);
    btn.appendChild(label);
    btn.addEventListener("click", () => selectPalette(idx));
    paletteList.appendChild(btn);
    paletteBtns.push(btn);
  });
}

function selectPalette(idx) {
  state.sel = PALETTE[idx];
  updatePaletteUI();
}

function updatePaletteUI() {
  paletteBtns.forEach((btn, idx) =>
    btn.classList.toggle("palette-btn-active", state.sel === PALETTE[idx]));
}

btnReset.addEventListener("click", () => { if (state.mode === "plan") resetPlan(); });

/* Schienenauswahl per Tasten 1–6 */
document.addEventListener("keydown", (e) => {
  if (state.mode !== "plan") return;
  const idx = Number(e.key) - 1;
  if (idx >= 0 && idx < PALETTE.length) selectPalette(idx);
});

btnStart.addEventListener("click", () => {
  overlayStart.classList.add("hidden");
  audioStart();
});

window.addEventListener("resize", () => {
  resizePlan();
  if (state.mode === "ride") resizeRide();
});

/* ---------------- Hauptschleife ---------------- */

let lastT = 0;
function frame(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
  lastT = t;
  if (state.mode === "plan") {
    drawPlan(dt);
  } else {
    updateRide(dt);
    audioUpdate();
    renderRide();
    drawSnow(dt);
  }
  window.requestAnimationFrame(frame);
}

/* ---------------- Los geht's ---------------- */

buildPalette();
resizePlan();
planChanged();
window.requestAnimationFrame(frame);

/* ---------------- Test-Hook (Smoke-Test) ---------------- */
window.__modellbahn = {
  state,
  place: placeRail,
  rotate: rotateRail,
  remove: removeRail,
  reset: resetPlan,
  railsCount: () => state.rails.size,
  loopClosed,
  startRide,
  stopRide,
  posAt: () => posAt(ride.loop, ride.dist),
  round: () => ride.round,
  ride,
};
