/* Smoke-Test: game.js ohne Browser ausführen (Logik + Engine-Pipeline).
   Testet: Schienenkiste (4 Kurvenrichtungen + 2 Gerade, endlos Material),
   exakte Platzierung, Kreis + Oval + großer Ring, 3D-Fahrt, Umbau, Kameras. */
"use strict";
const fs = require("fs");
const vm = require("vm");

const noop = () => {};

/* WebGL-Mock: jede Methode no-op, kritische Rückgaben truthy */
const glMock = new Proxy({}, {
  get(t, k) {
    if (k === "getShaderParameter" || k === "getProgramParameter") return () => true;
    if (k === "getShaderInfoLog" || k === "getProgramInfoLog") return () => "";
    if (k === "getUniformLocation") return () => true;
    if (k === "getAttribLocation") return () => 1;
    return () => true;
  },
  set() { return true; },
});
const ctx2dMock = new Proxy({}, {
  get(t, k) {
    if (k === "createLinearGradient" || k === "createRadialGradient")
      return () => ({ addColorStop: noop });
    return () => true;
  },
  set() { return true; },
});

const listeners = { window: {}, document: {} };

function makeEl(id) {
  const el = {
    id, textContent: "", innerHTML: "",
    style: {}, className: "", type: "",
    _ls: {},
    addEventListener: (e, f) => { el._ls[e] = f; },
    appendChild: noop,
    remove: noop,
    click: () => el._ls.click && el._ls.click(),
    width: 0, height: 0, clientWidth: 0, clientHeight: 0,
    parentElement: { clientWidth: 1000, clientHeight: 700 },
  };
  const set = new Set();
  el.classList = {
    add: c => set.add(c),
    remove: c => set.delete(c),
    toggle: (c, f) => {
      if (f === undefined) { set.has(c) ? set.delete(c) : set.add(c); }
      else if (f) set.add(c); else set.delete(c);
    },
    contains: c => set.has(c),
  };
  return el;
}

const els = {};
const getEl = id => els[id] || (els[id] = makeEl(id));

function makeCanvas(id, ctx) {
  const c = getEl(id);
  c.getContext = () => ctx;
  c.clientWidth = 1000; c.clientHeight = 700;
  c.width = 1000; c.height = 700;
  return c;
}
makeCanvas("plan", ctx2dMock);
makeCanvas("ride", glMock);
makeCanvas("snowfx", ctx2dMock);

const documentMock = {
  getElementById: getEl,
  createElement: tag => tag === "canvas"
    ? { width: 0, height: 0, getContext: () => ctx2dMock }
    : makeEl(tag),
  addEventListener: (e, f) => { (listeners.document[e] = listeners.document[e] || []).push(f); },
  hidden: false,
  body: makeEl("body"),
};
/* Alle registrierten keydown-Handler feuern (wie im Browser) */
const docKey = (e) => (listeners.document.keydown || []).forEach(f => f(e));

let rafCb = null;
global.window = {
  addEventListener: (e, f) => { listeners.window[e] = f; },
  devicePixelRatio: 1,
  AudioContext: undefined,
  webkitAudioContext: undefined,
  requestAnimationFrame: cb => { rafCb = cb; return 1; },
};
global.document = documentMock;
global.requestAnimationFrame = cb => { rafCb = cb; return 1; };

/* ---------- game.js laden ---------- */
const code = fs.readFileSync(__dirname + "/js/game.js", "utf8");
vm.runInThisContext(code, { filename: "game.js" });

const G = global.window.__modellbahn;
const P = G.state; // { rails, sel, ... }

/* ---------- Frames treiben & Assertions ---------- */
let t = 0;
function frame(dt) { t += dt * 1000; const cb = rafCb; rafCb = null; cb(t); }
const assert = (cond, msg) => { if (!cond) throw new Error("FEHLER: " + msg); console.log("ok – " + msg); };
const C = (r) => ({ t: "C", r });
const S = (r) => ({ t: "S", r });

/* Planung läuft im Hintergrund (darf keine Exception werfen) */
frame(0.016); frame(0.016);

/* Start-Overlay wegklicken */
els["btn-start"].click();
assert(els["overlay-start"].classList.contains("hidden"), "Start-Overlay schließt");
assert(P.sel.t === "C" && P.sel.r === 0, "Erste Schiene in der Kiste ausgewählt (Kurve NO)");

/* ---------- Szenario 1: Kreis nur aus 4 Kurven ---------- */
G.place(2, 2, C(1));  // O+S
G.place(3, 2, C(2));  // S+W
G.place(2, 3, C(0));  // N+O
G.place(3, 3, C(3));  // W+N
assert(G.railsCount() === 4, "4 Kurven liegen");
if (!G.loopClosed())
  throw new Error("Kreis wird nicht als geschlossen erkannt (Verbindungslogik kaputt)");
console.log("ok – 4-Kurven-Kreis geschlossen erkannt");
const l1 = P.loop;
assert(l1.total > 9.3 && l1.total < 9.5, "Kreis-Länge ≈ 9,4 m, ist " + l1.total.toFixed(2));
assert(!els["btn-play"].disabled, "Play-Button freigeschaltet");

/* ---------- Szenario 2: Ovalrunde mit Kurven + Geraden ---------- */
G.reset();
G.place(1, 1, C(1)); G.place(4, 1, C(2)); G.place(4, 4, C(3)); G.place(1, 4, C(0));
G.place(2, 1, S(1)); G.place(3, 1, S(1));   // oben, E-W
G.place(2, 4, S(1)); G.place(3, 4, S(1));   // unten, E-W
G.place(1, 2, S(0)); G.place(1, 3, S(0));   // links, N-S
G.place(4, 2, S(0)); G.place(4, 3, S(0));   // rechts, N-S
assert(G.railsCount() === 12, "Ovalrunde: 12 Schienen (4 Kurven + 8 Gerade)");
if (!G.loopClosed())
  throw new Error("Ovalrunde wird nicht als geschlossen erkannt (Gerade kaputt?)");
console.log("ok – Ovalrunde mit geraden Schienen geschlossen erkannt");
const l2 = P.loop;
const expect2 = 8 * 3.0 + 4 * (Math.PI * 1.5 / 2);
assert(Math.abs(l2.total - expect2) < 0.15, "Oval-Länge ≈ " + expect2.toFixed(1) + " m, ist " + l2.total.toFixed(2));
assert(Math.abs(l2.cgx - 3) < 0.01 && Math.abs(l2.cgy - 3) < 0.01, "Oval um den Christbaum zentriert");

/* Drehen einer platzierten Schiene: Runde bricht auf und schließt wieder */
assert(G.rotate(3, 1), "Gerade drehen");
assert(!G.loopClosed(), "Runde nach Drehen offen");
assert(G.rotate(3, 1), "Gerade zurückdrehen");
assert(G.loopClosed(), "Runde wieder geschlossen");

/* ---------- Szenario 3: großer Ring – endlos Material ---------- */
G.reset();
G.place(0, 0, C(1)); G.place(5, 0, C(2)); G.place(5, 5, C(3)); G.place(0, 5, C(0));
for (let x = 1; x <= 4; x++) { G.place(x, 0, S(1)); G.place(x, 5, S(1)); }
for (let y = 1; y <= 4; y++) { G.place(0, y, S(0)); G.place(5, y, S(0)); }
assert(G.railsCount() === 20, "Großer Ring: 20 Schienen (4 Kurven + 16 Gerade) – endlos Material");
if (!G.loopClosed())
  throw new Error("Großer Ring wird nicht als geschlossen erkannt");
console.log("ok – großer Ring ums ganze Brett geschlossen (Endlos-Kiste bestanden)");
const l3 = P.loop;
assert(Math.abs(l3.total - (16 * 3.0 + 4 * Math.PI * 1.5 / 2)) < 0.3, "Ring-Länge plausibel, ist " + l3.total.toFixed(2));

/* ---------- 3D-Fahrt (wieder auf dem Oval) ---------- */
G.reset();
G.place(1, 1, C(1)); G.place(4, 1, C(2)); G.place(4, 4, C(3)); G.place(1, 4, C(0));
G.place(2, 1, S(1)); G.place(3, 1, S(1)); G.place(2, 4, S(1)); G.place(3, 4, S(1));
G.place(1, 2, S(0)); G.place(1, 3, S(0)); G.place(4, 2, S(0)); G.place(4, 3, S(0));
els["btn-play"].click();
frame(0.016);
const p0 = G.posAt();
const secs = Math.ceil(l2.total / G.ride.speed) + 1;
for (let i = 0; i < secs * 60; i++) frame(1 / 60);
const p1 = G.posAt();
assert(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.1, "Zug hat sich bewegt");
assert(G.round() >= 2, "Zug hat mindestens eine Runde gedreht (Runde " + G.round() + ")");
assert(els["hud-round"].textContent.includes("Runde"), "HUD zeigt Rundenzahl");

/* ---------- Umbau während der Fahrt ---------- */
els["btn-plan"].click();
frame(0.016);
assert(G.state.mode === "plan", "Zurück in die Planung");
assert(G.remove(3, 1), "Gerade Schiene entfernen");
assert(!G.loopClosed(), "Runde offen nach Abbau");
assert(els["btn-play"].disabled, "Play-Button wieder gesperrt");
assert(G.place(3, 1, S(1)), "Gerade Schiene erneut gesetzt");
assert(G.loopClosed(), "Runde wieder geschlossen");

/* ---------- Kamera & ESC ---------- */
els["btn-play"].click();
frame(0.016); frame(0.016);
els["btn-cam"].click();
frame(0.016);
assert(G.ride.cam === "chase", "Zug-Kamera aktiv");
els["btn-cam"].click();
frame(0.016);
assert(G.ride.cam === "drone", "Drohnen-Kamera wieder aktiv");
docKey({ key: "Escape", preventDefault: noop });
frame(0.016);
assert(G.state.mode === "plan", "ESC kehrt zur Planung zurück");

/* ---------- Kisten-Auswahl per Tasten 1–6 ---------- */
docKey({ key: "6", preventDefault: noop });
assert(P.sel.t === "S" && P.sel.r === 0, "Taste 6 wählt Gerade ↕");
docKey({ key: "5", preventDefault: noop });
assert(P.sel.t === "S" && P.sel.r === 1, "Taste 5 wählt Gerade ↔");
docKey({ key: "3", preventDefault: noop });
assert(P.sel.t === "C" && P.sel.r === 2, "Taste 3 wählt Kurve SW");
docKey({ key: "1", preventDefault: noop });
assert(P.sel.t === "C" && P.sel.r === 0, "Taste 1 wählt Kurve NO");

console.log("\n✅ Smoke-Test bestanden: Kiste, exakte Platzierung, Kreis/Oval/Ring, 3D-Fahrt, Umbau, Kameras.");
