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
const btnWhistle = el("btn-whistle");
const throttleEl = el("throttle"), throttleKnob = el("throttle-knob"), throttleReadout = el("throttle-readout");
const hudRound = el("hud-round"), hudSpeed = el("hud-speed"), hudMsg = el("hud-msg");
const statusBadge = el("plan-status-badge"), statusEl = el("plan-status");
const paletteList = el("palette-list");
const btnShare = el("btn-share"), overlayShare = el("overlay-share");
const shareCodeEl = el("share-code"), shareMsgEl = el("share-msg");
const btnShareCopy = el("btn-share-copy"), btnShareLink = el("btn-share-link");
const btnShareLoad = el("btn-share-load"), btnShareClose = el("btn-share-close");

/* ---------------- Konstanten & Zustand ---------------- */

const COLS = 6, ROWS = 6;          // Planungsraster
const CELL = 3.0;                  // Weltmeter pro Rasterzelle
const RAIL_R = CELL / 2;           // Kurvenradius (Welt)
const GAUGE_OFF = 0.34;            // Gleis halber Abstand (Spurweite 0,68)
const ARC_STEPS = 28;              // Samples pro 90°-Bogen

/* Himmelsrichtungen. */
const DIRS = [
  { name: "N", dx: 0, dy: -1 },
  { name: "E", dx: 1, dy: 0 },
  { name: "S", dx: 0, dy: 1 },
  { name: "W", dx: -1, dy: 0 },
];
const OPP = [2, 3, 0, 1]; // N<->S, E<->W

/* Schienenkiste: 4 Kurven (je Richtung), Gerade (↔/↕), 4 Weichen (Abzweig je
   Richtung) und 4 Gegen-Weichen (gleicher Abzweig, aber der Bogen liegt in der
   anderen Zell-Ecke – für die andere Fahrtrichtung). Jede Schiene ist genau ein
   Feld groß – endlos entnehmbar. */
const PALETTE = [
  { t: "C", r: 0, name: "Kurve NO", key: "1" },  // verbindet Nord+Ost
  { t: "C", r: 1, name: "Kurve SO", key: "2" },  // verbindet Ost+Süd
  { t: "C", r: 2, name: "Kurve SW", key: "3" },  // verbindet Süd+West
  { t: "C", r: 3, name: "Kurve NW", key: "4" },  // verbindet West+Nord
  { t: "S", r: 1, name: "Gerade ↔", key: "5" },  // verbindet Ost+West
  { t: "S", r: 0, name: "Gerade ↕", key: "6" },  // verbindet Nord+Süd
  { t: "W", r: 0, name: "Weiche ↑", key: "7" },  // Gerade W–O, Abzweig nach Nord
  { t: "W", r: 1, name: "Weiche →", key: "8" },  // Gerade N–S, Abzweig nach Ost
  { t: "W", r: 2, name: "Weiche ↓", key: "9" },  // Gerade O–W, Abzweig nach Süd
  { t: "W", r: 3, name: "Weiche ←", key: "0" },  // Gerade S–N, Abzweig nach West
  { t: "W", r: 0, name: "Weiche ↖", key: "Q", flip: true },  // Gegen-Weiche zu ↑: Gerade W–O, Abzweig nach Nord (Bogen in der NW-Ecke)
  { t: "W", r: 1, name: "Weiche ↗", key: "W", flip: true },  // Gegen-Weiche zu →: Gerade N–S, Abzweig nach Ost (Bogen in der NO-Ecke)
  { t: "W", r: 2, name: "Weiche ↘", key: "E", flip: true },  // Gegen-Weiche zu ↓: Gerade O–W, Abzweig nach Süd (Bogen in der SO-Ecke)
  { t: "W", r: 3, name: "Weiche ↙", key: "R", flip: true },  // Gegen-Weiche zu ←: Gerade S–N, Abzweig nach West (Bogen in der SW-Ecke)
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

/* Verbindungen einer Schiene (Kantennummern, physisch – für Anzeige/Kopplung).
   Kurve:   Rotation r verbindet Kanten r und (r+1)%4           (immer 90°, ein Feld)
   Gerade:  r=0 verbindet N+S, r=1 verbindet E+W                (ein Feld)
   Weiche:  Kanten r (Abzweig), Wurzel, geradeaus.
            Normal:    Wurzel (r+1)%4, geradeaus (r+3)%4  → Bogen um Ecke r
            flip=true: Wurzel (r+3)%4, geradeaus (r+1)%4  → Bogen um Ecke (r+3)%4
            (gleicher Abzweig, aber für die andere Fahrtrichtung durch die Gerade) */
function connsOf(rail) {
  if (rail.t === "S") return rail.r === 0 ? [0, 2] : [1, 3];
  if (rail.t === "W") return rail.flip
    ? [rail.r, (rail.r + 3) % 4, (rail.r + 1) % 4]
    : [rail.r, (rail.r + 1) % 4, (rail.r + 3) % 4];
  return [rail.r, (rail.r + 1) % 4];
}

/* Aktive Route einer Schiene (2 Enden) – die Weiche wählt je nach Stellung:
   'branch' = Abzweig (r + Wurzel), 'straight' = geradeaus (Wurzel + gegenüber) */
function activeConns(rail) {
  if (rail.t !== "W") return connsOf(rail);
  const root = rail.flip ? (rail.r + 3) % 4 : (rail.r + 1) % 4;
  const through = rail.flip ? (rail.r + 1) % 4 : (rail.r + 3) % 4;
  return rail.pos === "branch" ? [rail.r, root] : [root, through];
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

/* Ecke, um die der (ggf. gespiegelte) Abzweig-Bogen einer Schiene läuft:
   Kurve und normale Weiche um Ecke r, Gegen-Weiche (flip) um Ecke (r+3)%4. */
function arcCorner(rail) {
  return cornerOf(rail.x, rail.y,
    (rail.t === "W" && rail.flip) ? (rail.r + 3) % 4 : rail.r);
}

/* ---------------- Schienen-Logik ---------------- */

function railAt(x, y) { return state.rails.get(key(x, y)); }

/* Schiene aus der Kiste setzen – genau die ausgewählte Form, endlos Material */
function placeRail(x, y, piece) {
  if (state.mode !== "plan") return false;
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return false;
  if (railAt(x, y)) return false;
  const p = piece || state.sel;
  const rec = { x, y, t: p.t, r: p.r };
  if (p.t === "W") {
    rec.pos = "straight";        // Weichen starten auf geradeaus
    if (p.flip) rec.flip = true; // Gegen-Weiche: Abzweig in der anderen Fahrtrichtung
  }
  state.rails.set(key(x, y), rec);
  planChanged();
  return true;
}

/* Weichenstellung umschalten (2D: Klick auf die Weiche; 3D: Hebel anklicken) */
function toggleSwitchPos(x, y) {
  const rail = railAt(x, y);
  if (!rail || rail.t !== "W") return false;
  rail.pos = rail.pos === "branch" ? "straight" : "branch";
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

/* Aktive Route ab einer Schiene in Fahrtrichtung verfolgen.
   Läuft die Kette einmal komplett herum → closed = true.
   Endet sie (kein anschließendes Gleis) → offene Strecke, der Zug hält am Ende.
   Nebenschienen (z. B. Stumpfgleise an einer Weiche) bleiben daneben liegen. */
function walkRoute(first, startEntry) {
  const seq = [];
  let cur = first, entry = startEntry, closed = false, guard = 0;
  do {
    const cs = activeConns(cur);
    const exit = cs[0] === entry ? cs[1] : cs[0];
    seq.push({ rail: cur, entry, exit });
    const next = railAt(cur.x + DIRS[exit].dx, cur.y + DIRS[exit].dy);
    const facing = OPP[exit];
    if (!next) break;
    if (next === first && facing === startEntry) { closed = true; break; }
    if (!activeConns(next).includes(facing)) break;
    cur = next; entry = facing;
  } while (++guard < state.rails.size * 2 + 4);
  return { seq, closed, startEntry };
}

/* Geschlossene Runde für die Planung: irgendeine Kette, die komplett herumläuft. */
function computeLoop() {
  if (state.rails.size === 0) return null;
  for (const first of state.rails.values()) {
    for (const startEntry of activeConns(first)) {
      const r = walkRoute(first, startEntry);
      if (r.closed) return buildPath(r.seq, r.startEntry, true);
    }
  }
  return null;
}

/* Pfad aus der Sequenz sampeln (Gitterkoordinaten + Welt-Längen).
   steps[] ordnet jeder durchfahrenen Schiene ihren Distanz-Bereich zu –
   darüber lässt sich later lokalisieren, auf welcher Schiene der Zug steht.
   center: optionales Zentrum (Weltkoordinaten bleiben dann fix, wichtig
   für offene Strecken, die nicht um das Brettmittelpunkt herum liegen). */
function buildPath(seq, startEntry, closed, center) {
  const pts = [];
  const lens = [0];
  const steps = [];
  let total = 0;

  const firstMid = edgeMid(seq[0].rail.x, seq[0].rail.y, startEntry);
  pts.push({ gx: firstMid.gx, gy: firstMid.gy });

  for (const step of seq) {
    const d0 = total;
    const { rail, entry, exit } = step;
    const mOut = edgeMid(rail.x, rail.y, exit);
    // Gerade Route: Gerade oder Weiche auf „geradeaus“ (kein Endpunkt ist der Abzweig)
    const straight = rail.t === "S" ||
      (rail.t === "W" && entry !== rail.r && exit !== rail.r);
    if (straight) {
      pts.push({ gx: mOut.gx, gy: mOut.gy });
      total += Math.hypot(mOut.gx - pts[pts.length - 2].gx, mOut.gy - pts[pts.length - 2].gy) * CELL;
      lens.push(total);
      steps.push({ step, d1: total });
      continue;
    }
    // Bogen: 90° um die gemeinsame Ecke (genau ein Feld) – Kurve oder Weichen-Abzweig
    const mIn = edgeMid(rail.x, rail.y, entry);
    const C = arcCorner(rail);
    const aIn = Math.atan2(mIn.gy - C.gy, mIn.gx - C.gx);
    const aOut = Math.atan2(mOut.gy - C.gy, mOut.gx - C.gx);
    let delta = aOut - aIn;
    while (delta > Math.PI) delta -= 2 * Math.PI;
    while (delta < -Math.PI) delta += 2 * Math.PI;
    for (let i = 1; i <= ARC_STEPS; i++) {
      const th = aIn + delta * (i / ARC_STEPS);
      pts.push({ gx: C.gx + 0.5 * Math.cos(th), gy: C.gy + 0.5 * Math.sin(th) });
      total += Math.hypot(pts[pts.length - 1].gx - pts[pts.length - 2].gx,
        pts[pts.length - 1].gy - pts[pts.length - 2].gy) * CELL;
      lens.push(total);
    }
    steps.push({ step, d1: total });
  }

  // Mittelpunkt des Kreises (bbox-Zentrum) – die 3D-Welt wird darum zentriert,
  // damit der Christbaum immer in der Mitte der Anlage steht.
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.gx < minX) minX = p.gx; if (p.gx > maxX) maxX = p.gx;
    if (p.gy < minY) minY = p.gy; if (p.gy > maxY) maxY = p.gy;
  }
  let cgx = (minX + maxX) / 2, cgy = (minY + maxY) / 2;
  if (center) { cgx = center.cgx; cgy = center.cgy; }

  // Schließpunkt = Startpunkt: kleine Restlänge des Bogens weglassen
  return { seq, pts, lens, steps, closed: !!closed, total: lens[lens.length - 1], cgx, cgy };
}

/* Position & Richtung auf dem Pfad (Weltkoordinaten, y = Höhe).
   Geschlossene Runde: endlos (Modulo). Offene Strecke: am Ende halten.
   Die Richtung wird über ein kleines Fenster um die Position gemittelt –
   sonst springt der Kurs an jeder Segmentgrenze der Bogen-Samples in
   Stufen (ruckelige Drehung), jetzt dreht sich der Zug fließend. */
function posAt(loop, dist) {
  const total = loop.total;
  const wrap = (v) => loop.closed
    ? ((v % total) + total) % total
    : clamp(v, 0, total);
  const d = wrap(dist);
  const p = posOnPath(loop, d);
  const eps = 0.14;   // halbe Fensterbreite (m) für die Kursmittelung
  const a = posOnPath(loop, wrap(d - eps));
  const b = posOnPath(loop, wrap(d + eps));
  let dx = b.x - a.x, dz = b.z - a.z;
  if (Math.hypot(dx, dz) < 1e-6) {         // offene Strecke: Ende erreicht
    const a2 = posOnPath(loop, wrap(d - 2 * eps));
    dx = a.x - a2.x; dz = a.z - a2.z;
  }
  const len = Math.hypot(dx, dz) || 1;
  const tx = dx / len, tz = dz / len;
  return { x: p.x, z: p.z, tx, tz, yaw: Math.atan2(-tz, tx) };
}

/* Nur die Position auf dem Pfad (Weltkoordinaten) – ohne Richtung. */
function posOnPath(loop, d) {
  const { pts, lens } = loop;
  let i = 1;
  while (i < lens.length - 1 && lens[i] < d) i++;
  const t = (d - lens[i - 1]) / (lens[i] - lens[i - 1] || 1);
  const a = pts[i - 1], b = pts[i];
  return {
    x: (lerp(a.gx, b.gx, t) - loop.cgx) * CELL,
    z: (lerp(a.gy, b.gy, t) - loop.cgy) * CELL,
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

/* ---------------- Anlagen-Code: Matrix als String (Teilen & Speichern) ---------------- */

/* Die 6×6-Matrix wird zeilenweise in einen String geschrieben: JEDES Zeichen
   ist ein Feld, die Zeilen sind mit '|' getrennt – so bleibt der Code für
   Menschen lesbar. '0' = leeres Feld, die Gleistypen bekommen Ziffern 1–9 –
   reichen die Ziffern nicht, geht es mit a, b, c … weiter.
   Reihenfolge: 4 Kurven, 2 Gerade, 4 Weichen, 4 Gegen-Weichen, danach
   dieselben Weichen in Stellung „Abzweig“ – so bleibt beim Teilen auch
   die Weichenstellung erhalten. */
const CODE_EMPTY = "0";
const CODE_SYMBOLS = "123456789abcdefghijklmnopqrstuvwxyz";
const CODE_TYPES = [
  { t: "C", r: 0 }, { t: "C", r: 1 }, { t: "C", r: 2 }, { t: "C", r: 3 },   // 1–4: Kurven
  { t: "S", r: 1 }, { t: "S", r: 0 },                                          // 5–6: Gerade ↔ ↕
  { t: "W", r: 0 }, { t: "W", r: 1 }, { t: "W", r: 2 }, { t: "W", r: 3 },    // 7–9, a: Weichen
  { t: "W", r: 0, flip: true }, { t: "W", r: 1, flip: true },                  // b–e: Gegen-Weichen
  { t: "W", r: 2, flip: true }, { t: "W", r: 3, flip: true },
  { t: "W", r: 0, pos: "branch" }, { t: "W", r: 1, pos: "branch" },           // f–i: Weichen auf Abzweig
  { t: "W", r: 2, pos: "branch" }, { t: "W", r: 3, pos: "branch" },
  { t: "W", r: 0, flip: true, pos: "branch" },                                 // j–m: Gegen-Weichen auf Abzweig
  { t: "W", r: 1, flip: true, pos: "branch" },
  { t: "W", r: 2, flip: true, pos: "branch" },
  { t: "W", r: 3, flip: true, pos: "branch" },
];

/* Typ-Index einer platzierten Schiene (−1 = unbekannt) */
function codeIndexOf(rail) {
  for (let i = 0; i < CODE_TYPES.length; i++) {
    const p = CODE_TYPES[i];
    if (p.t !== rail.t || p.r !== rail.r) continue;
    if (rail.t === "W") {
      if (!!p.flip !== !!rail.flip) continue;
      const branch = (rail.pos || "straight") === "branch";
      if ((p.pos === "branch") !== branch) continue;
    }
    return i;
  }
  return -1;
}

/* Anlage → Code: 6 Zeilen à 6 Zeichen, mit '|' getrennt (menschenlesbar) */
function encodePlan() {
  const rows = [];
  for (let y = 0; y < ROWS; y++) {
    let row = "";
    for (let x = 0; x < COLS; x++) {
      const rail = railAt(x, y);
      const idx = rail ? codeIndexOf(rail) : -1;
      row += idx >= 0 ? CODE_SYMBOLS[idx] : CODE_EMPTY;
    }
    rows.push(row);
  }
  return rows.join("|");
}

/* Code → Anlage. '|' (Zeilentrenner), Leerzeichen & Zeilenumbrüche werden
   ignoriert – der Code funktioniert also auch ohne Trenner.
   Ungültige Codes lassen das Brett unangetastet (false). */
function decodePlan(input) {
  if (typeof input !== "string") return false;
  const code = input.toLowerCase().replace(/[\s._|-]/g, "");
  if (code.length !== COLS * ROWS) return false;
  const rails = new Map();
  for (let i = 0; i < code.length; i++) {
    if (code[i] === CODE_EMPTY) continue;
    const idx = CODE_SYMBOLS.indexOf(code[i]);
    if (idx < 0 || idx >= CODE_TYPES.length) return false;
    const p = CODE_TYPES[idx];
    const x = i % COLS, y = Math.floor(i / COLS);
    const rec = { x, y, t: p.t, r: p.r };
    if (p.t === "W") {
      rec.pos = p.pos === "branch" ? "branch" : "straight";
      if (p.flip) rec.flip = true;
    }
    rails.set(key(x, y), rec);
  }
  state.rails = rails;
  planChanged();
  return true;
}

/* Teilen-Link: gleiche Seite + ?bahn=<Code> – öffnet beim Empfänger die Anlage.
   '|' wird URL-kodiert (%7C), damit der Link überall funktioniert. */
function shareURL() {
  const code = encodePlan();
  let base = "";
  try { base = window.location.href.split(/[?#]/)[0]; } catch (e) { /* kein location (Tests) */ }
  return (base || "") + "?bahn=" + encodeURIComponent(code);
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
   ctx = Zielkontext, cell = Pixelgröße einer Zelle, ox/oy = linke obere Ecke der Zelle.
   Weichen zeichnen beide Äste – der inaktive blasser – plus Stellungs-Lämpchen. */
function renderRail(ctx, rail, cell, ox, oy, alpha, pulse) {
  const px = (gx) => ox + (gx - rail.x) * cell;
  const py = (gy) => oy + (gy - rail.y) * cell;
  const conns = connsOf(rail);

  // Routen: Indexpaare in conns + Faktor (1 = aktiv, <1 = inaktiv/blass)
  const routes = [];
  if (rail.t === "W") {
    const pos = rail.pos || "straight";
    routes.push({ pair: [1, 2], f: pos === "straight" ? 1 : 0.35 }); // Wurzel–geradeaus
    routes.push({ pair: [0, 1], f: pos === "branch" ? 1 : 0.35 });   // Wurzel–Abzweig
  } else {
    routes.push({ pair: [0, 1], f: 1 });
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = "butt";

  for (const rt of routes) {
    const ga = conns[rt.pair[0]], gb = conns[rt.pair[1]];
    const mA = edgeMid(rail.x, rail.y, ga), mB = edgeMid(rail.x, rail.y, gb);
    const ax = px(mA.gx), ay = py(mA.gy);
    const bx = px(mB.gx), by = py(mB.gy);
    const f = alpha * rt.f;

    // Geometrie: gegenüberliegende Kanten = gerade, sonst 90°-Bogen
    const straight = ((gb - ga + 4) % 4) === 2;
    let arc = null, ux = 0, uy = 0;
    if (straight) {
      const dx = bx - ax, dy = by - ay;
      const len = Math.hypot(dx, dy) || 1;
      ux = dx / len; uy = dy / len;
    } else {
      const C = arcCorner(rail);
      const cx = px(C.gx), cy = py(C.gy);
      const R = 0.5 * cell;
      const aA = Math.atan2(mA.gy - C.gy, mA.gx - C.gx);
      const aB = Math.atan2(mB.gy - C.gy, mB.gx - C.gx);
      let d = aB - aA;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      arc = { cx, cy, R, aA, d };
    }

    // Schotterbett
    ctx.globalAlpha = f;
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
        ctx.moveTo(sx - uy * cell * 0.2, sy + ux * cell * 0.2);
        ctx.lineTo(sx + uy * cell * 0.2, sy - ux * cell * 0.2);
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
        ctx.moveTo(ax - uy * off * cell, ay + ux * off * cell);
        ctx.lineTo(bx - uy * off * cell, by + ux * off * cell);
      } else {
        ctx.arc(arc.cx, arc.cy, arc.R + off * cell, arc.aA, arc.aA + arc.d, arc.d < 0);
      }
      ctx.stroke();
    }
  }

  // Weichen-Stellungslämpchen am Abzweig (grün = geradeaus, orange = Abzweig)
  if (rail.t === "W") {
    const C = arcCorner(rail);
    const lgx = rail.x + 0.5 + (C.gx - rail.x - 0.5) * 0.45;
    const lgy = rail.y + 0.5 + (C.gy - rail.y - 0.5) * 0.45;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = (rail.pos || "straight") === "branch" ? "#ff9d00" : "#2fae52";
    ctx.beginPath();
    ctx.arc(px(lgx), py(lgy), Math.max(3, cell * 0.085), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Offene (nicht angekoppelte) Enden rot pulsierend markieren
  if (pulse) {
    ctx.globalAlpha = alpha;
    for (const dd of conns) {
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
    renderRail(pctx, { x: state.hover.x, y: state.hover.y, t: state.sel.t, r: state.sel.r, flip: state.sel.flip },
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
  const rail = railAt(c.x, c.y);
  if (rail && rail.t === "W") toggleSwitchPos(c.x, c.y); // Weiche: Stellung wechseln
  else if (rail) rotateRail(c.x, c.y);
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
function m4Mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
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
let leverMesh = null, lampGreen = null, lampAmber = null;
let worldLoopCenter = null;   // Zentrum der Runde, für die die 3D-Welt gebaut wurde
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

  // Gleis: ALLE gelegten Schienen (auch Nebengleise an Weichen)
  const segments = [];
  for (const rail of state.rails.values()) {
    const conns = connsOf(rail);
    const seg = (cA, cB, arcGeom) => {
      const mA = edgeMid(rail.x, rail.y, cA), mB = edgeMid(rail.x, rail.y, cB);
      const ptsG = [{ gx: mA.gx, gy: mA.gy }];
      if (arcGeom) {
        const C = arcCorner(rail);
        const aIn = Math.atan2(mA.gy - C.gy, mA.gx - C.gx);
        const aOut = Math.atan2(mB.gy - C.gy, mB.gx - C.gx);
        let d = aOut - aIn;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        for (let i = 1; i <= ARC_STEPS; i++) {
          const th = aIn + d * (i / ARC_STEPS);
          ptsG.push({ gx: C.gx + 0.5 * Math.cos(th), gy: C.gy + 0.5 * Math.sin(th) });
        }
      } else {
        ptsG.push({ gx: mB.gx, gy: mB.gy });
      }
      segments.push(ptsG);
    };
    if (rail.t === "W") {
      seg(conns[1], conns[2], false);            // Wurzel – geradeaus
      seg(conns[1], conns[0], true);             // Wurzel – Abzweig (90°)
    } else {
      const straight = rail.t === "S";
      seg(conns[0], conns[1], !straight);
    }
  }

  // Laufende Gleislänge – für gleichmäßige Schwellen (0,45 m Abstand)
  let cumPos = 0, nextSleeper = 0.2;
  for (const segG of segments) {
    for (let i = 1; i < segG.length; i++) {
      const a = toWorld(loop, segG[i - 1].gx, segG[i - 1].gy);
      const b = toWorld(loop, segG[i].gx, segG[i].gy);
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
      if (cumPos >= nextSleeper) {
        pushBox(ctx, mx, 0.075, mz, 0.17, 0.06, 0.95, yaw, [0.42, 0.28, 0.16], false);
        nextSleeper += 0.45;
      }
      cumPos += len;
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
  worldLoopCenter = { cgx: loop.cgx, cgy: loop.cgy };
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

  // Weichenhebel (Post + Griff) und Stellungslampen (grün = geradeaus, orange = Abzweig)
  const lv = newCtx();
  pushBox(lv, 0, 0.08, 0, 0.1, 0.16, 0.1, 0, [0.22, 0.22, 0.25], false);
  pushCylY(lv, 0, 0.16, 0, 0.028, 0.2, 6, [0.6, 0.6, 0.66], false);
  pushSphereY(lv, 0, 0.36, 0, 0.045, 6, 4, [0.75, 0.76, 0.8], false);
  leverMesh = mkMesh(lv);
  const lg = newCtx();
  pushSphereY(lg, 0, 0, 0, 0.085, 10, 6, [0.25, 0.95, 0.45], true);
  lampGreen = mkMesh(lg);
  const la = newCtx();
  pushSphereY(la, 0, 0, 0, 0.085, 10, 6, [1.0, 0.62, 0.08], true);
  lampAmber = mkMesh(la);
}

/* ---------------- 3D-Fahrt: Zustand ---------------- */

const ride = {
  loop: null,
  dist: 0,
  round: 1,
  speed: 1.05,
  manual: false,          // true = Tempo kommt vom Drehrad statt vom Auto-Fahrer
  speedManual: 1.05,      // vom Drehrad gewähltes Zieltempo (m/s)
  stopped: false,          // Zug hält (Gleisende erreicht oder Fahrstraße weg)
  cam: "drone",             // 'drone' | 'chase'
  droneAng: 0.9,
  droneRadius: 8.5,
  camEye: [6, 4, 6],
  camTarget: [0, 0.7, 0],
  puffs: [],
  puffTimer: 0,
  time: 0,
  prevPhase: 0,     // Rundenphasen-Zähler (für Rundenzählung bei Weichen-Umstellung)
  skipWrap: false,
  pv: null,         // Projektionsmatrix (Proj × View) fürs Klick-Picking
};

function rideSpeed() {
  return Math.min(1.05 + (ride.round - 1) * 0.07, 1.5);
}

/* Zieltempo: Auto-Fahrer (pro Runde etwas schneller) oder Drehrad */
function targetSpeed() {
  return ride.manual ? ride.speedManual : rideSpeed();
}

/* ---------------- Fahrregler (Drehrad) & Zugpfeife ---------------- */

const SPEED_MAX = 2.5;      // volle Kanne (m/s) ≈ 55 km/h
const KNOB_RANGE = 135;     // Zeigerwinkel: -135° (Stopp) bis +135° (Vollgas)

function throttleAngleFor(speed) {
  return -KNOB_RANGE + clamp(speed / SPEED_MAX, 0, 1) * 2 * KNOB_RANGE;
}
function speedForThrottleAngle(ang) {
  return clamp((ang + KNOB_RANGE) / (2 * KNOB_RANGE), 0, 1) * SPEED_MAX;
}

/* Drehrad per Hook/Drag auf ein Zieltempo stellen (manueller Fahrmodus) */
function setManualSpeed(v) {
  ride.manual = true;
  ride.speedManual = clamp(v, 0, SPEED_MAX);
}

/* Doppelklick aufs Drehrad: Auto-Fahrer übernimmt wieder */
function autoThrottle() {
  ride.manual = false;
}

/* Zeigerstellung + km/h-Anzeige des Drehrads (jeden Frame aktualisiert) */
function updateThrottleUI() {
  const ang = throttleAngleFor(ride.manual ? ride.speedManual : ride.speed);
  throttleKnob.style.transform = "translate(-50%, -100%) rotate(" + ang + "deg)";
  throttleReadout.textContent =
    Math.round(ride.speed * 22) + " km/h" + (ride.manual ? "" : " · Auto");
}

/* Pfeife manuell betätigen (Button oder Taste P) */
function whistleManual() {
  if (audio.ctx && audio.ctx.state === "suspended") audio.ctx.resume();
  playWhistle(0.85, 0.12);
}

btnWhistle.addEventListener("click", whistleManual);

/* Drehrad drehen: Zeiger folgt dem Finger, Tempo wird direkt gestellt */
let throttling = false;
throttleEl.addEventListener("pointerdown", (e) => {
  throttling = true;
  ride.manual = true;
  throttleEl.classList.add("dragging");
  throttleEl.setPointerCapture && throttleEl.setPointerCapture(e.pointerId);
  applyThrottleFromEvent(e);
});
throttleEl.addEventListener("pointermove", (e) => {
  if (!throttling) return;
  applyThrottleFromEvent(e);
});
throttleEl.addEventListener("pointerup", () => {
  throttling = false;
  throttleEl.classList.remove("dragging");
});
throttleEl.addEventListener("dblclick", () => {
  autoThrottle();
  showMsg("🤖 Auto-Fahrer übernimmt wieder das Tempo!", 4);
});

function applyThrottleFromEvent(e) {
  const rect = throttleEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
  // Winkel um die Radmitte: 0° = oben, rechts = +
  let ang = Math.atan2(e.clientX - cx, cy - e.clientY) * 180 / Math.PI;
  setManualSpeed(speedForThrottleAngle(clamp(ang, -KNOB_RANGE, KNOB_RANGE)));
}

function startRide() {
  if (!state.loop) return false;
  if (!gl) initGL();
  if (!worldMesh) { buildWorld(state.loop); buildVehicles(); }
  else { buildWorld(state.loop); }  // Anlage kann neu geplant worden sein
  ride.loop = state.loop;
  ride.dist = 0; ride.round = 1; ride.speed = rideSpeed(); ride.stopped = false;
  ride.puffs = []; ride.puffTimer = 0;
  ride.prevPhase = 0; ride.skipWrap = false;
  ride.cam = "drone";
  ride.droneAng = 0.9;
  updateCamBtn();
  hudRound.textContent = "🌀 Runde 1";
  ride.manual = false;          // frische Fahrt: Auto-Fahrer am Regler
  ride.speedManual = 1.05;
  hudSpeed.textContent = "🚂 " + Math.round(ride.speed * 22) + " km/h";
  showMsg("Der Advent-Express fährt endlos um den Christbaum! 🎄🚂", 6);
  state.mode = "ride";
  planScreen.classList.add("hidden");
  rideScreen.classList.remove("hidden");
  resizeRide();
  audioStart();
  playDeparture();   // „tü – tüüüü!“
  return true;
}

function stopRide() {
  state.mode = "plan";
  rideScreen.classList.add("hidden");
  planScreen.classList.remove("hidden");
  audioStop();
  planChanged();   // Weichen wurden evtl. in 3D umgestellt → Runde neu bewerten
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
  // Zieltempo weich anfahren – kein Geschwindigkeitssprung.
  // Auto-Fahrer: pro Runde etwas schneller. Drehrad: folgt flink der Hand.
  ride.speed += (targetSpeed() - ride.speed) *
    (1 - Math.exp(-dt * (ride.manual ? 6 : 1.6)));
  if (!ride.stopped) {
    ride.dist += ride.speed * dt;
    // Offene Strecke (Weiche ins Leere gestellt): am Ende einfach stehen bleiben
    if (!ride.loop.closed && ride.dist >= ride.loop.total) {
      ride.dist = ride.loop.total;
      ride.stopped = true;
      playSchuu(1.5, 0.14);   // Brems-Dampfstoß: „schuuuu …“
      showMsg("🛑 Hier endet das Gleis – der Zug bleibt stehen. Weiche zurückstellen, dann fährt er weiter! 🔀", 6);
    }
  }
  // Rundenzählung über Phasen-Wrap (nur auf geschlossener Runde)
  if (ride.loop.closed) {
    const total = ride.loop.total;
    const phase = ((ride.dist % total) + total) % total;
    if (phase < ride.prevPhase && !ride.skipWrap) {
      ride.round++;
      hudRound.textContent = "🌀 Runde " + ride.round;
      if (ride.round === 5) { showMsg("Schneemann winkt! 👋 Fünf Runden geschafft!", 5); playWhistle(0.8, 0.11); }
      else if (ride.round === 10) { showMsg("Zehn Runden! Der Christbaum glitzert vor Freude ✨", 5); playWhistle(0.8, 0.11); }
      else if (ride.round === 25) { showMsg("25 Runden – du bist offiziell Lokführer! 🎖️", 5); playWhistle(1.2, 0.12); }
    }
    ride.skipWrap = false;
    ride.prevPhase = phase;
  }

  // Rauch aus dem Schornstein
  ride.puffTimer -= dt;
  if (ride.puffTimer <= 0) {
    ride.puffTimer = chuffInterval();   // Rauch im Takt der Tschuffs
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

  // HUD & Fahrstand: Tempo-Anzeige + Drehrad-Zeiger jeden Frame aktuell
  hudSpeed.textContent = "🚂 " + Math.round(ride.speed * 22) + " km/h" + (ride.manual ? " ✋" : "");
  updateThrottleUI();
}

function renderRide() {
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  const aspect = rideCanvas.width / Math.max(1, rideCanvas.height);
  const proj = m4Persp(50 * Math.PI / 180, aspect, 0.05, 120);
  const view = m4LookAt(ride.camEye, ride.camTarget);
  gl.uniformMatrix4fv(u.uProj, false, proj);
  gl.uniformMatrix4fv(u.uView, false, view);
  ride.pv = m4Mul(proj, view);   // fürs Klick-Picking der Weichen

  drawMesh(worldMesh, IDENT);

  // Fahrzeuge
  for (let i = 0; i < vehicleMeshes.length; i++) {
    const p = posAt(ride.loop, ride.dist + VEHICLE_OFFSETS[i]);
    drawMesh(vehicleMeshes[i], m4Model(p.x, 0, p.z, p.yaw));
  }

  // Weichenhebel mit Stellungslampe (anklickbar)
  if (leverMesh) {
    for (const rail of state.rails.values()) {
      if (rail.t !== "W") continue;
      const lp = leverWorldPos(rail);
      drawMesh(leverMesh, m4Model(lp.x, 0, lp.z, 0));
      drawMesh(rail.pos === "branch" ? lampAmber : lampGreen, m4Model(lp.x, 0.46, lp.z, 0));
    }
  }

  // Rauch
  for (const p of ride.puffs) {
    const s = 0.05 + p.age * 0.055;
    const fade = p.age > 2.4 ? Math.max(0.05, (3.2 - p.age) / 0.8) : 1;
    const grow = Math.min(1, p.age / 0.25);   // weich einblenden statt aufploppen
    drawMesh(smokeMesh, m4Model(p.x, p.y, p.z, 0, s * fade * grow));
  }
}

/* Position des Weichenhebels (Weltkoordinaten, in Richtung Abzweig versetzt) */
function leverWorldPos(rail) {
  const loop = ride.loop || state.loop;
  const C = arcCorner(rail);
  const lgx = rail.x + 0.5 + (C.gx - rail.x - 0.5) * 0.55;
  const lgy = rail.y + 0.5 + (C.gy - rail.y - 0.5) * 0.55;
  return toWorld(loop, lgx, lgy);
}

/* ---------------- Weichen in 3D umschalten (Klick auf den Hebel) ---------------- */

/* Nächstliegender Punkt auf dem Pfad (mit Projektion auf die Segmente) */
function nearestLoopDist(loop, gx, gy) {
  let best = 0, bestD = Infinity;
  for (let i = 1; i < loop.pts.length; i++) {
    const a = loop.pts[i - 1], b = loop.pts[i];
    const abx = b.gx - a.gx, aby = b.gy - a.gy;
    const l2 = abx * abx + aby * aby || 1e-9;
    const t = clamp(((gx - a.gx) * abx + (gy - a.gy) * aby) / l2, 0, 1);
    const dx = a.gx + abx * t - gx, dy = a.gy + aby * t - gy;
    const dd = dx * dx + dy * dy;
    if (dd < bestD) { bestD = dd; best = loop.lens[i - 1] + t * (loop.lens[i] - loop.lens[i - 1]); }
  }
  return best;
}

/* Zug-Front: Schritt (Schiene + Eintritts-Kante), in dem die Lok gerade steht */
function frontStep() {
  const L = ride.loop;
  const d = clamp(ride.dist, 0, L.total);
  for (const st of L.steps)
    if (d <= st.d1) return st.step;
  return L.steps[L.steps.length - 1].step;
}

/* Schienen HINTER der Zug-Front sammeln – über den bisher gefahrenen Pfad,
   damit die Wagen auch auf einer offenen Strecke einen Platz haben. */
function walkBack(firstStep, maxSteps) {
  const oldSteps = new Map();
  for (const st of ride.loop.steps) oldSteps.set(key(st.step.rail.x, st.step.rail.y), st.step);
  const back = [];
  let cur = firstStep.rail, out = firstStep.entry;
  for (let i = 0; i < maxSteps; i++) {
    const nb = railAt(cur.x + DIRS[out].dx, cur.y + DIRS[out].dy);
    const facing = OPP[out];
    if (!nb || !connsOf(nb).includes(facing)) break;
    let entryEdge = null;
    const cs = activeConns(nb);
    if (cs.includes(facing)) entryEdge = cs[0] === facing ? cs[1] : cs[0];
    const old = oldSteps.get(key(nb.x, nb.y));
    if (old && old.exit === facing && connsOf(nb).includes(old.entry)) entryEdge = old.entry;
    if (entryEdge === null) break;   // hinter dem Zug ist die Kette unterbrochen
    back.push({ rail: nb, entry: entryEdge, exit: facing });
    cur = nb; out = entryEdge;
  }
  return back.reverse();   // Reihenfolge: hinten → vorne
}

/* Zug nahtlos auf einen neuen Pfad umbuchen: nächstliegender Punkt der Front */
function rebookPath(path) {
  const p = posAt(ride.loop, ride.dist);
  const gx = p.x / CELL + ride.loop.cgx;
  const gy = p.z / CELL + ride.loop.cgy;
  ride.loop = path;
  ride.dist = nearestLoopDist(path, gx, gy);
  if (path.closed) {
    ride.prevPhase = ((ride.dist % path.total) + path.total) % path.total;
    ride.skipWrap = true;
  }
}

/* Weiche während der Fahrt umschalten: Die Stellung bleibt IMMER gestellt.
   Der Zug folgt der aktiven Route – endet sie, hält er einfach und wartet,
   bis die Fahrstraße wieder geschlossen ist. */
function toggleSwitch3D(rail) {
  if (state.mode !== "ride") return false;
  rail.pos = rail.pos === "branch" ? "straight" : "branch";
  const posName = rail.pos === "branch" ? "Abzweig" : "geradeaus";

  const front = frontStep();
  // Weiche direkt unter der Zug-Front weggeklappt → der Zug kann nicht weiter
  if (!activeConns(front.rail).includes(front.entry)) {
    ride.stopped = true;
    showMsg("🛑 Die Weiche führt vom Zug weg – er bleibt stehen, bis sie zurückgestellt ist!", 4.5);
    return true;
  }

  const fw = walkRoute(front.rail, front.entry);

  // Route läuft einmal herum → nahtlos auf die neue Runde umbuchen
  if (fw.closed) {
    const loop = buildPath(fw.seq, fw.startEntry, true);
    // Welt neu bauen, falls die neue Runde woanders liegt
    if (!worldLoopCenter || worldLoopCenter.cgx !== loop.cgx || worldLoopCenter.cgy !== loop.cgy)
      buildWorld(loop);
    rebookPath(loop);
    ride.stopped = false;
    showMsg("🔀 Weiche umgestellt: " + posName, 3);
    return true;
  }

  // Keine geschlossene Runde mehr: offene Strecke bis zur Endkante – der Zug
  // rollt nach und hält dort. Wagen hinter der Front bleiben auf ihrem Gleis.
  const seq = walkBack(front, 4).concat(fw.seq);
  const center = worldLoopCenter || { cgx: ride.loop.cgx, cgy: ride.loop.cgy };
  const path = buildPath(seq, seq[0].entry, false, center);
  const p = posAt(ride.loop, ride.dist);
  const nd = nearestLoopDist(path, p.x / CELL + ride.loop.cgx, p.z / CELL + ride.loop.cgy);
  if (path.total - nd < 0.05) {
    // Die Front bekäme keinen Meter mehr: einfach stehen bleiben (altes Gleis behalten)
    ride.stopped = true;
    showMsg("🛑 Der Zug kann nicht weiter – er bleibt einfach stehen!", 4.5);
    return true;
  }
  ride.loop = path;
  ride.dist = nd;
  ride.stopped = false;
  showMsg("🔀 Weiche umgestellt: " + posName + " – vorausgefahren bis zum Gleisende!", 4);
  return true;
}

/* Klick (ohne Drag) → nächste Weiche ansteuern */
function tryPickSwitch(clientX, clientY) {
  if (state.mode !== "ride" || !ride.pv) return;
  const rect = rideCanvas.getBoundingClientRect();
  const cx = clientX - rect.left, cy = clientY - rect.top;
  const w = rect.width, h = rect.height;
  let best = null, bestD = Math.max(36, Math.min(w, h) * 0.05);
  const m = ride.pv;
  for (const rail of state.rails.values()) {
    if (rail.t !== "W") continue;
    const lp = leverWorldPos(rail);
    const X = m[0] * lp.x + m[4] * 0.45 + m[8] * lp.z + m[12];
    const Y = m[1] * lp.x + m[5] * 0.45 + m[9] * lp.z + m[13];
    const Wd = m[3] * lp.x + m[7] * 0.45 + m[11] * lp.z + m[15];
    if (Wd <= 0) continue;   // hinter der Kamera
    const sx = (X / Wd * 0.5 + 0.5) * w;
    const sy = (1 - (Y / Wd * 0.5 + 0.5)) * h;
    const d = Math.hypot(sx - cx, sy - cy);
    if (d < bestD) { bestD = d; best = rail; }
  }
  if (best) toggleSwitch3D(best);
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
/* Dampflok-Sound statt Glocken-Gedudel: rhythmische „tuff tuff“-Tschuffs
   im Tempo des Zuges (4 pro Radumdrehung), dazu alle paar Takte ein langer
   Dampfstoß „schuuuu“, ein leises Roll-Brummen während der Fahrt, eine
   weiche Zugpfeife bei Abfahrt & Runden-Jubiläen und ein Dampfstoß
   beim Bremsen am Gleisende. Alles live gerechnet – keine Dateien. */

const audio = {
  ctx: null, master: null, on: true,
  nextEvent: 0, tick: 0,    // Tschuff-Planung (4er-Takt pro Radumdrehung)
  chuffs: 0,               // gezählte Tschuffs (für Tests)
  whistles: 0,             // gezählte Pfeifen (für Tests)
  rollGain: null,           // Roll-Brummen (Lautstärke folgt dem Tempo)
};

function audioInit() {
  if (audio.ctx || typeof AudioContext === "undefined" && typeof webkitAudioContext === "undefined") return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  audio.ctx = new AC();
  audio.master = audio.ctx.createGain();
  audio.master.gain.value = 0.35;
  audio.master.connect(audio.ctx.destination);

  // Roll-Brummen: leises tiefes Dauerrauschen (Räder auf Schienen),
  // läuft lautlos mit – die Lautstärke steuert audioUpdate() ans Tempo
  const len = Math.floor(audio.ctx.sampleRate * 1.5);
  const buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = clamp(last + (Math.random() * 2 - 1) * 0.03, -1, 1);
    d[i] = last * 0.9;
  }
  const src = audio.ctx.createBufferSource();
  src.buffer = buf; src.loop = true;
  const f = audio.ctx.createBiquadFilter();
  f.type = "lowpass"; f.frequency.value = 160;
  audio.rollGain = audio.ctx.createGain();
  audio.rollGain.gain.value = 0;
  src.connect(f); f.connect(audio.rollGain); audio.rollGain.connect(audio.master);
  src.start(0);
}

function audioStart() {
  audioInit();
  if (!audio.ctx) return;
  if (audio.ctx.state === "suspended") audio.ctx.resume();
  audio.on = true; audio.tick = 0; audio.nextEvent = 0;
  btnSound.textContent = "🔊 Ton";
}

function audioStop() {
  audio.on = false;
  if (audio.rollGain) audio.rollGain.gain.value = 0;
}

/* Tschuff-Takt: 4 pro Radumdrehung – schneller Zug = schneller Takt */
function chuffInterval() {
  return clamp(0.46 * (1.05 / Math.max(0.25, ride.speed)), 0.2, 0.62);
}

/* Ein „tuff“: dumpfer Tiefton-Impuls plus hauchiger Dampfstoß */
function chuff(t, vol) {
  const c = audio.ctx;
  const dur = 0.16;
  // Tiefton (Kolben-Dumpf)
  const o = c.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(115, t);
  o.frequency.exponentialRampToValueAtTime(52, t + dur);
  const og = c.createGain();
  og.gain.setValueAtTime(0.4 * vol, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(og); og.connect(audio.master);
  o.start(t); o.stop(t + dur + 0.02);
  // Dampf-Hauch
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = "bandpass"; f.frequency.value = 320 + Math.random() * 160; f.Q.value = 0.9;
  const g = c.createGain();
  g.gain.setValueAtTime(0.24 * vol, t);
  g.gain.exponentialRampToValueAtTime(0.01, t + dur);
  src.connect(f); f.connect(g); g.connect(audio.master);
  src.start(t);
}

/* Langer Dampfstoß „schuuuu“: weicher Druckaufbau, steigend, langer Ausklang */
function schuu(t, dur, vol) {
  const c = audio.ctx;
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) {
    const x = i / d.length;
    d[i] = (Math.random() * 2 - 1) * Math.min(1, x * 18) * Math.pow(1 - x, 1.3);
  }
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = "bandpass"; f.Q.value = 1.0;
  f.frequency.setValueAtTime(850, t);
  f.frequency.linearRampToValueAtTime(2400, t + dur);   // steigt: „schuuuUUU“
  const g = c.createGain();
  g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(audio.master);
  src.start(t);
}

/* Weiche Zugpfeife „tüüüü“: Zwei-Chord-Ton mit Vibrato */
function whistle(t, dur, vol) {
  const c = audio.ctx;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.06);
  g.gain.setValueAtTime(vol, t + dur * 0.65);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  g.connect(audio.master);
  const lfo = c.createOscillator();
  lfo.frequency.value = 6.5;
  const lg = c.createGain(); lg.gain.value = 5;
  lfo.connect(lg);
  for (const f0 of [740, 988]) {          // Zweiklang, leicht schwebend
    const o = c.createOscillator();
    o.type = "sine"; o.frequency.value = f0;
    lg.connect(o.frequency);
    o.connect(g);
    o.start(t); o.stop(t + dur + 0.05);
  }
  lfo.start(t); lfo.stop(t + dur + 0.05);
}

/* Abfahrts-Pfeife: „tü – tüüüü!“ */
function playDeparture() {
  if (!audio.ctx || !audio.on) return;
  const t = audio.ctx.currentTime + 0.02;
  whistle(t, 0.26, 0.1);
  whistle(t + 0.4, 0.85, 0.12);
}

/* Pfeife jetzt (z. B. bei Runden-Jubiläen) */
function playWhistle(dur, vol) {
  if (!audio.ctx || !audio.on) return;
  audio.whistles++;
  whistle(audio.ctx.currentTime + 0.02, dur, vol);
}

/* Dampfstoß jetzt (z. B. Bremsen am Gleisende) */
function playSchuu(dur, vol) {
  if (!audio.ctx || !audio.on) return;
  schuu(audio.ctx.currentTime + 0.05, dur, vol);
}

function audioUpdate() {
  if (!audio.ctx || !audio.on) return;
  const now = audio.ctx.currentTime;
  // Roll-Brummen ans Tempo koppeln – stehender Zug ist leise
  if (audio.rollGain) {
    const moving = !ride.stopped && ride.speed > 0.05;
    const target = !moving ? 0 : 0.035 + 0.045 * (ride.speed / 1.5);
    audio.rollGain.gain.setTargetAtTime(target, now, 0.25);
  }
  const iv = chuffInterval();
  if (audio.nextEvent < now) audio.nextEvent = now + 0.02;
  while (audio.nextEvent < now + 0.15) {
    const t = audio.nextEvent;
    if (!ride.stopped && ride.speed > 0.05) {
      // 4er-Takt pro Radumdrehung, 1. Beat betont: tuff-tuff-tuff-tuff
      const beat = audio.tick % 4;
      chuff(t, beat === 0 ? 1 : beat === 2 ? 0.85 : 0.7);
      audio.chuffs++;
      // Nach jedem 4. Takt: ab und zu ein langer „schuuuu“-Dampfstoß
      if (beat === 3 && (audio.tick >> 2) % 4 === 3)
        schuu(t + iv * 0.5, 1.0 + Math.random() * 0.4, 0.11);
    }
    audio.tick++;
    audio.nextEvent += iv;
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

let dragging = false, lastX = 0, dragDist = 0;
rideCanvas.addEventListener("pointerdown", (e) => {
  dragging = true; lastX = e.clientX; dragDist = 0;
  rideCanvas.classList.add("dragging");
  rideCanvas.setPointerCapture && rideCanvas.setPointerCapture(e.pointerId);
});
rideCanvas.addEventListener("pointermove", (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX;
  dragDist += Math.abs(dx);
  ride.droneAng += dx * 0.006;
  lastX = e.clientX;
});
rideCanvas.addEventListener("pointerup", (e) => {
  if (dragging && dragDist < 6) tryPickSwitch(e.clientX, e.clientY); // Klick ohne Drag = Weiche
  dragging = false;
  rideCanvas.classList.remove("dragging");
});
rideCanvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  ride.droneRadius = clamp(ride.droneRadius + Math.sign(e.deltaY) * 0.7, 4.5, 16);
}, { passive: false });

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && state.mode === "ride") stopRide();
  if (e.key === "c" || e.key === "C") { ride.cam = ride.cam === "drone" ? "chase" : "drone"; updateCamBtn(); }
  if ((e.key === "p" || e.key === "P") && state.mode === "ride") whistleManual();   // Zugpfeife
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
    btn.title = p.name + " – Taste " + p.key +
      (p.flip ? " (Gegen-Weiche: gleicher Abzweig, aber für die andere Fahrtrichtung)" : "");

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
    renderRail(c, { x: 0, y: 0, t: p.t, r: p.r, flip: p.flip }, size, 0, 0, 1, false);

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

/* ---------------- Teilen-Overlay: Code kopieren / laden ---------------- */

function openShare() {
  if (state.mode !== "plan") return;
  shareCodeEl.value = encodePlan();
  shareMsgEl.textContent = "";
  overlayShare.classList.remove("hidden");
}

function closeShare() { overlayShare.classList.add("hidden"); }

function shareFeedback(text) { shareMsgEl.textContent = text; }

/* Text in die Zwischenablage – mit Fallback für ältere Browser / file:// */
function copyToClipboard(text, okMsg) {
  const fallback = () => {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus && ta.focus();
      ta.select && ta.select();
      const done = document.execCommand && document.execCommand("copy");
      ta.remove && ta.remove();
      shareFeedback(done ? okMsg : "⚠️ Automatisches Kopieren klappt hier nicht – Code markieren und Strg+C drücken!");
    } catch (e) {
      shareFeedback("⚠️ Automatisches Kopieren klappt hier nicht – Code markieren und Strg+C drücken!");
    }
  };
  if (typeof navigator === "object" && navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => shareFeedback(okMsg), fallback);
  } else {
    fallback();
  }
}

/* Eingefügten Code laden (überschreibt die aktuelle Anlage) */
function loadFromShare() {
  const val = shareCodeEl.value;
  if (decodePlan(val)) {
    closeShare();
    statusEl.textContent = "📦 Anlage aus dem Code geladen – fertig zum Fahren! 🚂";
  } else {
    shareFeedback("⚠️ Das ist kein gültiger Anlagen-Code – nötig: 6 Zeilen à 6 Zeichen aus 0–9 und a–m (mit | getrennt).");
  }
}

/* Geteilte Anlage direkt aus der URL laden (?bahn=<Code>) */
function loadSharedFromURL() {
  let code = null;
  try {
    code = new URLSearchParams(window.location.search).get("bahn");
  } catch (e) { return; }   // kein location (z. B. Test-Umgebung)
  if (code && decodePlan(code)) {
    overlayStart.classList.add("hidden");   // geteilte Anlage direkt zeigen
  }
}

btnShare.addEventListener("click", openShare);
btnShareClose.addEventListener("click", closeShare);
overlayShare.addEventListener("click", (e) => { if (e.target === overlayShare) closeShare(); });
btnShareCopy.addEventListener("click", () => copyToClipboard(encodePlan(), "📋 Code kopiert – schick ihn an deine Freunde!"));
btnShareLink.addEventListener("click", () => copyToClipboard(shareURL(), "🔗 Link kopiert – öffnet die Anlage direkt beim Empfänger!"));
btnShareLoad.addEventListener("click", loadFromShare);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !overlayShare.classList.contains("hidden")) closeShare();
});

/* Schienenauswahl per Tasten 1–0 (Kurven/Gerade/Weichen) und Q–R (Gegen-Weichen) */
document.addEventListener("keydown", (e) => {
  if (state.mode !== "plan") return;
  const k = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  const idx = PALETTE.findIndex(p => p.key === k);
  if (idx >= 0) selectPalette(idx);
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
loadSharedFromURL();   // geteilte Anlage aus ?bahn=<Code> laden
window.requestAnimationFrame(frame);

/* ---------------- Test-Hook (Smoke-Test) ---------------- */
window.__modellbahn = {
  state,
  place: placeRail,
  rotate: rotateRail,
  remove: removeRail,
  toggle: toggleSwitchPos,
  toggle3d: (x, y) => {
    const rail = railAt(x, y);
    return (rail && rail.t === "W") ? toggleSwitch3D(rail) : false;
  },
  switchPos: (x, y) => {
    const rail = railAt(x, y);
    return rail && rail.t === "W" ? rail.pos : null;
  },
  /* Route ab einer Schiene verfolgen (für Tests): Pfad inkl. Geometrie */
  route: (x, y, entry) => {
    const rail = railAt(x, y);
    if (!rail || !activeConns(rail).includes(entry)) return null;
    const w = walkRoute(rail, entry);
    return buildPath(w.seq, w.startEntry, w.closed);
  },
  stopped: () => ride.stopped,
  reset: resetPlan,
  railsCount: () => state.rails.size,
  loopClosed,
  startRide,
  stopRide,
  posAt: () => posAt(ride.loop, ride.dist),
  round: () => ride.round,
  ride,
  audio,                              // Sound-Zustand (Tests)
  chuffInterval,                      // Takt im Fahrtempo (Tests)
  throttle: setManualSpeed,           // Drehrad: Zieltempo stellen (Tests)
  autoThrottle,                       // Drehrad: zurück zum Auto-Fahrer (Tests)
  encode: encodePlan,                 // Anlage → Code-String (Tests)
  decode: decodePlan,                 // Code-String → Anlage (Tests)
  shareURL,                           // Teilen-Link mit ?bahn= (Tests)
};
