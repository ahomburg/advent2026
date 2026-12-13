/* Smoke-Test: game.js ohne Browser ausführen (Logik + Engine-Pipeline).
   Baut den 4-Kurven-Kreis um den Christbaum, startet die 3D-Fahrt und
   prüft, dass der Zug tatsächlich Runden dreht. Kein Netz, kein Browser. */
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
    style: {},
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
  addEventListener: (e, f) => { listeners.document[e] = f; },
  hidden: false,
  body: makeEl("body"),
};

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

/* ---------- Frames treiben & Assertions ---------- */
let t = 0;
function frame(dt) { t += dt * 1000; const cb = rafCb; rafCb = null; cb(t); }
const assert = (cond, msg) => { if (!cond) throw new Error("FEHLER: " + msg); console.log("ok – " + msg); };

/* Planung läuft im Hintergrund (darf keine Exception werfen) */
frame(0.016); frame(0.016);

/* Start-Overlay wegklicken */
els["btn-start"].click();
assert(els["overlay-start"].classList.contains("hidden"), "Start-Overlay schließt");

/* --- 1) Kreis um den Christbaum bauen ---
   Zielrotationen: (2,2)=O+S, (3,2)=S+W, (2,3)=N+O, (3,3)=W+N  */
assert(G.place(2, 2), "Erste Schiene setzen");
assert(G.rotate(2, 2), "Erste Schiene drehen (auf O+S)");
assert(G.place(3, 2), "Zweite Schiene setzen (koppelt automatisch an W)");
assert(G.place(2, 3), "Dritte Schiene setzen (koppelt automatisch an N)");
assert(G.place(3, 3), "Vierte Schiene setzen (koppelt an N+W)");
assert(G.railsCount() === 4, "Alle 4 Schienen liegen");
assert(els["plan-inventory"].textContent.includes("0 übrig"), "Kiste ist leer");

if (!G.loopClosed())
  throw new Error("Kreis wird nicht als geschlossen erkannt (Verbindungslogik kaputt)");
console.log("ok – Kreis geschlossen erkannt");
assert(!els["btn-play"].disabled, "Play-Button freigeschaltet");

/* --- 2) 3D-Fahrt starten --- */
els["btn-play"].click();
frame(0.016);
const p0 = G.posAt();
const total = G.ride.loop.total;
assert(total > 9 && total < 10, "Gleislänge ≈ 9,4 m (Viertelkreis-Geometrie), ist " + total.toFixed(2));

/* --- 3) Endlos fahren: mehr als eine Runde --- */
const secs = Math.ceil(total / G.ride.speed) + 1;
for (let i = 0; i < secs * 60; i++) frame(1 / 60);
const p1 = G.posAt();
assert(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.1, "Zug hat sich bewegt");
assert(G.round() >= 2, "Zug hat mindestens eine Runde gedreht (Runde " + G.round() + ")");
assert(els["hud-round"].textContent.includes("Runde"), "HUD zeigt Rundenzahl");
assert(els["hud-speed"].textContent.includes("km/h"), "HUD zeigt Tempo");

/* --- 4) Zurück zur Planung, umbauen --- */
els["btn-plan"].click();
frame(0.016);
assert(G.state.mode === "plan", "Zurück in die Planung");
assert(G.remove(3, 3), "Schiene zurück in die Kiste");
assert(!G.loopClosed(), "Kreis offen nach Abbau");
assert(els["btn-play"].disabled, "Play-Button wieder gesperrt");
assert(G.place(3, 3), "Schiene erneut gesetzt");
assert(G.loopClosed(), "Kreis wieder geschlossen");

/* --- 5) Erneut fahren (Wiedereinstieg) --- */
els["btn-play"].click();
frame(0.016); frame(0.016);
for (let i = 0; i < 120; i++) frame(1 / 60);
assert(G.round() >= 1, "Zweite Fahrt läuft");

/* --- 6) Kamera umschalten --- */
els["btn-cam"].click();
frame(0.016);
assert(G.ride.cam === "chase", "Zug-Kamera aktiv");
els["btn-cam"].click();
frame(0.016);
assert(G.ride.cam === "drone", "Drohnen-Kamera wieder aktiv");

/* --- 7) ESC in die Planung --- */
listeners.document.keydown({ key: "Escape", preventDefault: noop });
frame(0.016);
assert(G.state.mode === "plan", "ESC kehrt zur Planung zurück");

console.log("\n✅ Smoke-Test bestanden: Planung, Kreis-Erkennung, 3D-Fahrt, Umbau, Kameras.");
