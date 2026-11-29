/* Smoke-Test: game.js ohne Browser ausführen (Engine/Logik/Physik).
   Führt game.js mit DOM-/WebGL-Mocks aus, klickt "Los geht's", läuft
   5 Sekunden nach vorn und prüft HUD-Zustände. Kein Netz, kein Browser. */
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
    return () => true;
  },
  set() { return true; },
});
const ctx2dMock = new Proxy({}, {
  get() { return () => true; },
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
    width: 0, height: 0,
  };
  const set = new Set(["hidden"]);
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

const canvasMock = getEl("game");
canvasMock.clientWidth = 1280; canvasMock.clientHeight = 720;
canvasMock.width = 1280; canvasMock.height = 720;
canvasMock.getContext = () => glMock;
canvasMock.requestPointerLock = noop;

const documentMock = {
  getElementById: getEl,
  createElement: tag => tag === "canvas"
    ? { width: 0, height: 0, getContext: () => ctx2dMock }
    : makeEl(tag),
  addEventListener: (e, f) => { listeners.document[e] = f; },
  pointerLockElement: null,
  exitPointerLock: noop,
  hidden: false,
  body: makeEl("body"),
};

let rafCb = null;
global.window = {
  addEventListener: (e, f) => { listeners.window[e] = f; },
  devicePixelRatio: 1,
  AudioContext: undefined, webkitAudioContext: undefined,
};
global.document = documentMock;
global.localStorage = { _s: {}, getItem(k) { return this._s[k] || null; }, setItem(k, v) { this._s[k] = v; } };
global.requestAnimationFrame = cb => { rafCb = cb; return 1; };
global.performance = { now: () => Date.now() };
global.location = { search: "" };

/* ---------- game.js laden ---------- */
const code = fs.readFileSync(__dirname + "/js/game.js", "utf8");
vm.runInThisContext(code, { filename: "game.js" });

/* ---------- Frames treiben & Assertions ---------- */
let t = 0;
function frame(dt) { t += dt * 1000; const cb = rafCb; rafCb = null; cb(t); }

// Vor dem Start läuft die Renderpipeline (darf keine Exception werfen)
frame(0.016); frame(0.016);

// Start-Button klicken
els["btn-start"].click();

// 5 Sekunden laufen (W gedrückt)
listeners.window.keydown({ code: "KeyW", repeat: false, preventDefault: noop });
for (let i = 0; i < 300; i++) frame(0.0167);
listeners.window.keyup({ code: "KeyW" });

if (els["hud-time"].textContent === "0:00")
  throw new Error("Zeit läuft nicht (hud-time bleibt 0:00)");
const prog = els["progress-fill"].style.width;
if (!prog || prog === "0%")
  throw new Error("Fortschrittsbalken bleibt bei 0% – Spieler bewegt sich nicht?");
if (!els["hud-crowd"].textContent.includes("👥"))
  throw new Error("Menschenzahl wird nicht angezeigt");
if (!els["hud-score"].textContent.includes("✨"))
  throw new Error("Punkteanzeige fehlt");

// Neustart
listeners.window.keydown({ code: "KeyR", repeat: false, preventDefault: noop });
frame(0.016);

// ---- End-to-End: Richtig durchspielen bis zum Ziel ----
// Simuliert einen Spieler: sprinten, bei Stau seitlich ausweichen.
listeners.window.keydown({ code: "KeyW", repeat: false, preventDefault: noop });
listeners.window.keydown({ code: "ShiftLeft", repeat: false, preventDefault: noop });

let stuckFrames = 0, side = 0, frames = 0;
while (els["overlay-win"].classList.contains("hidden") && frames < 9000) {
  frame(0.0167);
  frames++;
  if (frames % 120 === 0) {
    // Stau erkannt? → kurz seitlich schlängeln
    stuckFrames++;
    side = stuckFrames % 2 === 0 ? "KeyA" : "KeyD";
    listeners.window.keydown({ code: side, repeat: false, preventDefault: noop });
    for (let s = 0; s < 20; s++) frame(0.0167);
    listeners.window.keyup({ code: side });
  }
  if (els["overlay-win"] && !els["overlay-win"].classList.contains("hidden")) break;
}
listeners.window.keyup({ code: "KeyW" });

if (els["overlay-win"].classList.contains("hidden"))
  throw new Error("Ziel wurde nach " + (frames / 60).toFixed(1) + " s nicht erreicht");

const stats = els["win-stats"].innerHTML;
if (!stats.includes("Gesamtpunkte"))
  throw new Error("Win-Statistik ohne Gesamtpunkte: " + stats);
if (!stats.includes("Zeit-Bonus"))
  throw new Error("Win-Statistik ohne Zeit-Bonus");
if (!els["hud-score"].textContent.startsWith("✨"))
  throw new Error("Punktezähler fehlt: " + els["hud-score"].textContent);

console.log("SMOKE-OK: Zeit =", els["hud-time"].textContent,
  "| Fortschritt =", prog,
  "| Crowd =", els["hud-crowd"].textContent,
  "| Punkte =", els["hud-score"].textContent,
  "| Ziel nach", (frames / 60).toFixed(1) + "s (simuliert)");
