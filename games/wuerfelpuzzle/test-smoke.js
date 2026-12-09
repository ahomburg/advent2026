/* Smoke-Test: Logik und Dateien ohne Browser prüfen.
   Aufruf: node test-smoke.js */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const WP = require("./js/logic.js");

let fehler = 0;
function pruefe(bedingung, text) {
  if (bedingung) { console.log("  OK  " + text); }
  else { fehler++; console.error("  FEHLER  " + text); }
}

/* ---------- 1: Teile & Würfelchen ---------- */
pruefe(Array.isArray(WP.TEILE) && WP.TEILE.length === 7, "Es gibt genau 7 Teile");
pruefe(WP.TEILE.reduce((s, t) => s + t.zellen.length, 0) === 27,
  "Die Teile haben zusammen 27 Würfelchen (3x3x3)");

/* Jedes Teil: Zellen eindeutig und zusammenhängend (Nachbar-Zellen) */
WP.TEILE.forEach(t => {
  const set = new Set(t.zellen.map(c => c.join(",")));
  pruefe(set.size === t.zellen.length, `Teil ${t.id}: keine doppelten Zellen`);
  const zusammenhaengend = t.zellen.every(a =>
    t.zellen.some(b => a !== b &&
      Math.abs(a[0]-b[0]) + Math.abs(a[1]-b[1]) + Math.abs(a[2]-b[2]) === 1));
  pruefe(zusammenhaengend, `Teil ${t.id}: Zellen sind verbunden`);
});

/* Alle Teile haben unterschiedliche Formen */
const formen = new Set(WP.TEILE.map(t => WP.schluessel(WP.normalisiere(t.zellen))));
pruefe(formen.size === 7, "Alle 7 Teile sind unterschiedlich");

/* ---------- 2: Orientierungen & Drehungen ---------- */
WP.TEILE.forEach(t => {
  const n = WP.orientierungen(t.zellen).length;
  pruefe(n >= 4 && n <= 24, `Teil ${t.id}: ${n} Raumdrehungen (plausibel)`);
});

const v = [[0,0,0],[1,0,0],[0,1,0]];
let gedreht = v;
for (let i = 0; i < 4; i++) gedreht = WP.drehe(gedreht, "y");
pruefe(WP.schluessel(gedreht) === WP.schluessel(WP.normalisiere(v)),
  "4x Drehen um y ergibt wieder die Ausgangsform");
let gekippt = v;
for (let i = 0; i < 4; i++) gekippt = WP.drehe(gekippt, "x");
pruefe(WP.schluessel(gekippt) === WP.schluessel(WP.normalisiere(v)),
  "4x Kippen um x ergibt wieder die Ausgangsform");

/* ---------- 3: Kollision & Rahmen ---------- */
pruefe(WP.kollidiert([[0,0,0]], [0,0,0], [[0,0,0]], [0,0,0]), "Gleiche Zelle kollidiert");
pruefe(!WP.kollidiert([[0,0,0]], [0,0,0], [[0,0,0]], [1,0,0]), "Verschiedene Zellen kollidieren nicht");
pruefe(WP.imRahmen([[0,0,0],[2,2,2]], [0,0,0]), "3x3x3-Teil passt genau in den Rahmen");
pruefe(!WP.imRahmen([[0,0,0]], [0,0,3]), "Zelle außerhalb wird erkannt");
pruefe(WP.rahmenStand([{ zellen: [[0,0,0]], origin: [0,0,0] },
                        { zellen: [[0,0,0]], origin: [1,1,1] }]) === 2,
  "rahmenStand zählt belegte Rahmen-Zellen");

/* ---------- 4: Solver ---------- */
const t0 = Date.now();
const loesung = WP.loese();
pruefe(!!loesung, "Der Solver findet eine Lösung");
pruefe(Date.now() - t0 < 3000, "Der Solver ist schnell (< 3 s)");
if (loesung) {
  pruefe(loesung.length === 7, "Die Lösung benutzt alle 7 Teile");
  const ids = new Set(loesung.map(p => p.id));
  pruefe(ids.size === 7, "Jedes Teil kommt in der Lösung genau einmal vor");
  let kollision = false, rahmenOk = true;
  for (let i = 0; i < loesung.length; i++) {
    if (!WP.imRahmen(loesung[i].zellen, loesung[i].origin)) rahmenOk = false;
    for (let j = i + 1; j < loesung.length; j++) {
      if (WP.kollidiert(loesung[i].zellen, loesung[i].origin,
                        loesung[j].zellen, loesung[j].origin)) kollision = true;
    }
  }
  pruefe(rahmenOk, "Lösung: Alle Teile liegen im 3x3x3-Rahmen");
  pruefe(!kollision, "Lösung: Keine Überlappungen");
  pruefe(WP.istGeloest(loesung), "Lösung: istGeloest sagt true (27/27)");
}

/* ---------- 5: Dateien & Syntax ---------- */
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
["js/logic.js", "js/spiel.js", "css/camper-hans.css", "style.css",
 "images/logos/logo-hans-emblem.png"].forEach(f => {
  pruefe(fs.existsSync(path.join(__dirname, f)), `Datei vorhanden: ${f}`);
});
["js/logic.js", "js/spiel.js"].forEach(f => {
  const code = fs.readFileSync(path.join(__dirname, f), "utf8");
  try { new vm.Script(code, { filename: f }); pruefe(true, `Syntax ok: ${f}`); }
  catch (e) { pruefe(false, `Syntax ok: ${f} (${e.message})`); }
});
["brett", "fortschritt-anzeige", "zeit-anzeige", "zug-anzeige", "teil-info", "sieg",
 "btn-mischen", "btn-drehen", "btn-kippen", "btn-hoch", "btn-runter",
 "btn-hilfe", "btn-ton", "btn-nochmal"].forEach(id => {
  pruefe(html.includes('id="' + id + '"'), `HTML enthält #${id}`);
});

/* ---------- 6: UI-Integration (spiel.js mit DOM-/Canvas-Stubs) ----------
   Wie beim Schiebepuzzle-Smoke-Test läuft die Spiel-Logik headless:
   Renderer zeichnet, Teile lassen sich greifen/ziehen/drehen und eine
   komplette Lösung bis zur Sieg-Karte wird per Pointer-Events gespielt. */
function makeKlassListe() {
  const set = new Set();
  return {
    add: (...c) => c.forEach(x => set.add(x)),
    remove: (...c) => c.forEach(x => set.delete(x)),
    contains: c => set.has(c)
  };
}

let uiFuellungen = 0, uiStriche = 0, uiNaN = 0;
const uiCtx = {
  fillStyle: "", strokeStyle: "", lineWidth: 1, globalAlpha: 1,
  clearRect() {}, beginPath() {}, closePath() {},
  moveTo(x, y) { if (!isFinite(x) || !isFinite(y)) uiNaN++; },
  lineTo(x, y) { if (!isFinite(x) || !isFinite(y)) uiNaN++; },
  arc(x, y) { if (!isFinite(x) || !isFinite(y)) uiNaN++; },
  fill() { uiFuellungen++; },
  stroke() { uiStriche++; },
  fillRect() {}, setTransform() {}
};

function makeEl(id) {
  const el = {
    id, listeners: {}, textContent: "", _innerHTML: "",
    classList: makeKlassListe(), style: {},
    clientWidth: 1000, clientHeight: 600, width: 0, height: 0,
    getContext: () => uiCtx,
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    setPointerCapture() {}, releasePointerCapture() {},
    addEventListener(ev, fn) { (el.listeners[ev] = el.listeners[ev] || []).push(fn); }
  };
  Object.defineProperty(el, "innerHTML", {
    get: () => el._innerHTML,
    set: v => { el._innerHTML = String(v); }
  });
  return el;
}

const uiEls = {};
const uiDokument = {
  listeners: {},
  getElementById(id) { if (!uiEls[id]) uiEls[id] = makeEl(id); return uiEls[id]; },
  addEventListener(ev, fn) { (uiDokument.listeners[ev] = uiDokument.listeners[ev] || []).push(fn); }
};

const rafQueue = [];
const sandbox = {
  console, Math, Date, JSON,
  document: uiDokument,
  devicePixelRatio: 1,
  setTimeout: fn => { try { fn(); } catch (e) {} },   // sofort ausführen
  clearTimeout() {},
  setInterval: () => 0,
  addEventListener() {},
  requestAnimationFrame: fn => { rafQueue.push(fn); return rafQueue.length; }
};
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, "js/logic.js"), "utf8"), sandbox, { filename: "js/logic.js" });
vm.runInContext(fs.readFileSync(path.join(__dirname, "js/spiel.js"), "utf8"), sandbox, { filename: "js/spiel.js" });

const dbg = sandbox.__wpDebug;
pruefe(!!dbg, "spiel.js läuft mit DOM-Stubs (kein Crash beim Start)");

function frame(n) { for (let i = 0; i < n; i++) { const q = rafQueue.splice(0); q.forEach(fn => fn()); } }
frame(5);
pruefe(uiFuellungen > 200, `Renderer zeichnet Flächen (${uiFuellungen} Füllungen)`);
pruefe(uiStriche > 100, `Renderer zeichnet Gitter- und Teilkanten (${uiStriche} Striche)`);
pruefe(uiNaN === 0, "Keine ungültigen (NaN-)Koordinaten beim Zeichnen");

/* Unabhängig nachgebaute Projektion, um Mauspositionen zu berechnen */
const B = 1000, H = 600;
const focal = Math.min(B * 0.9, H * 1.15);
function norm(v) { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; }
function skalar(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function proj(p) {
  const kam = dbg.kam;
  const cp = Math.cos(kam.pitch), sp = Math.sin(kam.pitch);
  const cy = Math.cos(kam.yaw), sy = Math.sin(kam.yaw);
  const eye = [kam.ziel[0] + kam.dist * cp * sy, kam.ziel[1] + kam.dist * sp, kam.ziel[2] + kam.dist * cp * cy];
  const fwd = norm([kam.ziel[0] - eye[0], kam.ziel[1] - eye[1], kam.ziel[2] - eye[2]]);
  const right = norm([-fwd[2], 0, fwd[0]]);
  const up = [right[1] * fwd[2] - right[2] * fwd[1],
              right[2] * fwd[0] - right[0] * fwd[2],
              right[0] * fwd[1] - right[1] * fwd[0]];
  const v = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
  const z = skalar(v, fwd);
  return [B / 2 + skalar(v, right) * focal / z, H / 2 - skalar(v, up) * focal / z];
}
function avgVon(zellen) {
  const s = [0, 0, 0];
  zellen.forEach(c => { s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; });
  return [s[0] / zellen.length, s[1] / zellen.length, s[2] / zellen.length];
}
function feuer(id, ev, props) {
  (uiEls[id].listeners[ev] || []).forEach(fn =>
    fn(Object.assign({ preventDefault() {}, button: 0, pointerId: 1 }, props)));
}
function taste(key) { (uiDokument.listeners.keydown || []).forEach(fn => fn({ key })); }
function greife(index) {
  const t = dbg.teile()[index];
  const a = avgVon(t.zellen);
  const s = proj([t.origin[0] + a[0] + 0.5, t.origin[1] + a[1] + 0.5, t.origin[2] + a[2] + 0.5]);
  feuer("brett", "pointerdown", { clientX: s[0], clientY: s[1] });
  return !!dbg.drag() && dbg.drag().index === index;
}
function zieheNach(origin) {
  const t = dbg.teile()[dbg.drag().index];
  const a = avgVon(t.zellen);
  const s = proj([origin[0] + a[0] + 0.5, origin[1] + a[1] + 0.5, origin[2] + a[2] + 0.5]);
  feuer("brett", "pointermove", { clientX: s[0], clientY: s[1] });
}

/* --- Greifen, ziehen, ablegen --- */
pruefe(greife(0), "Teil 0 lässt sich an seiner Position greifen");
pruefe(dbg.drag() !== null && dbg.drag().gueltig, "Geist ist nach dem Greifen gültig");
zieheNach([-3, 0, -3]);
feuer("brett", "pointerup", {});
pruefe(dbg.teile()[0].origin.join(",") === "-3,0,-3",
  "Teil liegt nach dem Zug am Zielort (" + dbg.teile()[0].origin.join(",") + ")");
pruefe(uiEls["zug-anzeige"].textContent.indexOf("1") >= 0, "Zug-Zähler zählt den Zug");

/* --- Kollision (Zielposition so konstruieren, dass Zellen exakt überlappen) --- */
const t0Abs = dbg.teile()[0];
const t1Kandidat = dbg.teile()[1];
/* je eine Boden-Zelle (y=0) beider Teile aufeinanderlegen → garantiert Überlappung */
const z0 = t0Abs.zellen.find(c => c[1] === 0);
const z1 = t1Kandidat.zellen.find(c => c[1] === 0);
const kollisionsZiel = [t0Abs.origin[0] + z0[0] - z1[0], 0,
                        t0Abs.origin[2] + z0[2] - z1[2]];
pruefe(WP.kollidiert(t1Kandidat.zellen, kollisionsZiel, t0Abs.zellen, t0Abs.origin),
  "Kollisions-Zielposition überlappt wirklich");
const standVorher = dbg.teile()[1].origin.join(",");
if (greife(1)) {
  zieheNach(kollisionsZiel);
  pruefe(dbg.drag() && !dbg.drag().gueltig, "Überlappung mit anderem Teil wird erkannt");
  feuer("brett", "pointerup", {});
  pruefe(dbg.teile()[1].origin.join(",") === standVorher,
    "Bei Kollision springt das Teil zurück (" + dbg.teile()[1].origin.join(",") + ")");
} else {
  pruefe(false, "Teil 1 für Kollisionstest greifbar");
}

/* --- Drehen per Taste (am gezogenen Teil) --- */
pruefe(greife(1), "Teil 1 für Dreh-Test greifen");
const vorDreh = dbg.teile()[1].zellen.map(c => c.join(",")).join(";");
taste("r");
pruefe(dbg.teile()[1].zellen.map(c => c.join(",")).join(";") ===
  WP.drehe(vorDreh.split(";").map(c => c.split(",").map(Number)), "y").map(c => c.join(",")).join(";"),
  "R-Taste dreht das gezogene Teil um 90 Grad");
feuer("brett", "pointerup", {});

/* --- Komplettes Spiel bis zur Sieg-Karte --- */
const loesung2 = WP.loese();
let endToEndOk = true;
for (const p of loesung2) {
  const idx = dbg.teile().findIndex(t => t.def.id === p.id);
  if (idx < 0 || !greife(idx)) { endToEndOk = false; pruefe(false, `Teil ${p.id} greifbar`); break; }
  /* Orientierung über R/F-Tasten erreichen (Rotationen erzeugen die volle Drehgruppe) */
  const ziel = WP.schluessel(WP.normalisiere(p.zellen));
  let gefunden = WP.schluessel(dbg.teile()[idx].zellen) === ziel;
  for (let versuch = 0; versuch < 300 && !gefunden; versuch++) {
    taste(Math.random() < 0.5 ? "r" : "f");
    gefunden = WP.schluessel(dbg.teile()[idx].zellen) === ziel;
  }
  if (!gefunden) { endToEndOk = false; pruefe(false, `Orientierung für Teil ${p.id} erreichbar`); break; }
  /* Höhe per Mausrad, dann Zielposition anfahren */
  let sicherheit = 0;
  while (dbg.teile()[idx].origin[1] < p.origin[1] && sicherheit++ < 10) {
    feuer("brett", "wheel", { deltaY: -1 });
  }
  zieheNach(p.origin.slice());
  if (dbg.teile()[idx].origin.join(",") !== p.origin.join(",")) {
    endToEndOk = false;
    pruefe(false, `Teil ${p.id} landet auf ${p.origin.join(",")} (ist: ${dbg.teile()[idx].origin.join(",")})`);
    break;
  }
  feuer("brett", "pointerup", {});
}
if (endToEndOk) {
  frame(3);
  pruefe(!uiEls["sieg"].classList.contains("hidden"), "Sieg-Karte erscheint nach vollständiger Lösung");
  pruefe(uiEls["fortschritt-anzeige"].textContent.indexOf("27") >= 0,
    "Fortschritt zeigt 27/27: " + uiEls["fortschritt-anzeige"].textContent);
}

/* ---------- Ergebnis ---------- */
console.log(fehler === 0 ? "\nAlles gut! 🎲" : `\n${fehler} Fehler!`);
process.exit(fehler === 0 ? 0 : 1);
