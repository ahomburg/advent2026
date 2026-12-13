/* Smoke-Test: game.js ohne Browser ausführen (Logik + Engine-Pipeline).
   Szenario 1: 4-Kurven-Kreis um den Christbaum.
   Szenario 2: große Ovalrunde aus 4 Kurven + 8 geraden Schienen.
   Danach 3D-Fahrt, Umbau, Kameras. Kein Netz, kein Browser. */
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

/* ---------- Frames treiben & Assertions ---------- */
let t = 0;
function frame(dt) { t += dt * 1000; const cb = rafCb; rafCb = null; cb(t); }
const assert = (cond, msg) => { if (!cond) throw new Error("FEHLER: " + msg); console.log("ok – " + msg); };

/* Planung läuft im Hintergrund (darf keine Exception werfen) */
frame(0.016); frame(0.016);

/* Start-Overlay wegklicken */
els["btn-start"].click();
assert(els["overlay-start"].classList.contains("hidden"), "Start-Overlay schließt");
assert(els["cnt-c"].textContent === 12 && els["cnt-s"].textContent === 12, "Kiste: 12 Kurven + 12 Gerade");

/* ---------- Szenario 1: Kreis nur aus 4 Kurven ----------
   Zielrotationen: (2,2)=O+S, (3,2)=S+W, (2,3)=N+O, (3,3)=W+N  */
assert(G.place(2, 2, "C"), "Kurve 1 setzen");
assert(G.rotate(2, 2), "Kurve 1 drehen (auf O+S)");
assert(G.place(3, 2, "C"), "Kurve 2 setzen (koppelt automatisch an W)");
assert(G.place(2, 3, "C"), "Kurve 3 setzen (koppelt automatisch an N)");
assert(G.place(3, 3, "C"), "Kurve 4 setzen (koppelt an N+W)");
assert(G.railsCount() === 4, "4 Schienen liegen");
assert(els["cnt-c"].textContent === 8, "8 Kurven übrig");
if (!G.loopClosed())
  throw new Error("Kreis wird nicht als geschlossen erkannt (Verbindungslogik kaputt)");
console.log("ok – 4-Kurven-Kreis geschlossen erkannt");
assert(!els["btn-play"].disabled, "Play-Button freigeschaltet");
const l1 = G.state.loop;
assert(l1.total > 9.3 && l1.total < 9.5, "Kreis-Länge ≈ 9,4 m, ist " + l1.total.toFixed(2));

/* ---------- Szenario 2: Ovalrunde mit Kurven + Geraden ---------- */
G.reset();
assert(G.railsCount() === 0 && !G.loopClosed(), "Brett leer geräumt");

/* Kurven an den Ecken: (1,1)=O+S, (4,1)=S+W, (4,4)=W+N, (1,4)=N+O */
G.place(1, 1, "C"); G.rotate(1, 1);                       // r0 -> r1 (O+S)
G.place(4, 1, "C"); G.rotate(4, 1); G.rotate(4, 1);       // r0 -> r2 (S+W)
G.place(4, 4, "C"); G.rotate(4, 4); G.rotate(4, 4); G.rotate(4, 4); // r0 -> r3 (W+N)
G.place(1, 4, "C");                                        // r0 = N+O passt
/* Gerade Schienen an den Seiten (auto-gekoppelt) */
G.place(2, 1, "S"); G.place(3, 1, "S");      // oben, E-W
G.place(2, 4, "S"); G.place(3, 4, "S");      // unten, E-W
G.place(1, 2, "S"); G.place(1, 3, "S");     // links, N-S
G.place(4, 2, "S"); G.place(4, 3, "S");     // rechts, N-S
assert(G.railsCount() === 12, "Ovalrunde: 12 Schienen (4 Kurven + 8 Gerade)");
assert(els["cnt-c"].textContent === 8 && els["cnt-s"].textContent === 4, "Kiste richtig abgezählt (8 Kurven, 4 Gerade)");
if (!G.loopClosed())
  throw new Error("Ovalrunde wird nicht als geschlossen erkannt (Gerade kaputt?)");
console.log("ok – Ovalrunde mit geraden Schienen geschlossen erkannt");
const l2 = G.state.loop;
const expect2 = 8 * 3.0 + 4 * (Math.PI * 1.5 / 2); // 8 Felder + 4 Viertelkreise
assert(Math.abs(l2.total - expect2) < 0.15, "Oval-Länge ≈ " + expect2.toFixed(1) + " m, ist " + l2.total.toFixed(2));
assert(Math.abs(l2.cgx - 3) < 0.01 && Math.abs(l2.cgy - 3) < 0.01, "Oval um den Christbaum zentriert");

/* ---------- 3D-Fahrt auf der Ovalrunde ---------- */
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
assert(G.remove(3, 1), "Gerade Schiene zurück in die Kiste");
assert(!G.loopClosed(), "Runde offen nach Abbau");
assert(els["btn-play"].disabled, "Play-Button wieder gesperrt");
assert(G.place(3, 1, "S"), "Gerade Schiene erneut gesetzt");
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

/* ---------- Stück-Auswahl per Tastatur 1/2 ---------- */
docKey({ key: "2", preventDefault: noop });
assert(G.state.sel === "S", "Taste 2 wählt gerade Schiene");
docKey({ key: "1", preventDefault: noop });
assert(G.state.sel === "C", "Taste 1 wählt Kurve");

console.log("\n✅ Smoke-Test bestanden: Kurven, Gerade, Kreis + Oval, 3D-Fahrt, Umbau, Kameras.");
