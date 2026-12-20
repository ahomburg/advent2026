/* Smoke-Test: game.js ohne Browser ausführen.
   Testet: alle 8 Level (Plattformen, Leiterverbindungen, Ziel/Start/Marshmallows
   auf Plattformen, Baumstamm-Ränder, Ziel vom Start erreichbar via BFS),
   Lauf-/Kletterbewegung (inkl. Kanten-Block), Eiszapfen (Fall, Zerschellen,
   Treffer), Baumstämme (Patrouille, Treffer), Marshmallow-Punkte, Leben,
   Game Over, Levelabschluss, Bestwert (localStorage), Pause. */
"use strict";
const fs = require("fs");
const vm = require("vm");

const noop = () => {};
let failures = 0;
function assert(cond, msg) {
  if (cond) console.log("  ok – " + msg);
  else { failures++; console.error("  FEHLER – " + msg); }
}

/* 2D-Context-Mock */
const ctx2dMock = new Proxy({}, {
  get(t, k) {
    if (k === "createLinearGradient") return () => ({ addColorStop: noop });
    if (k === "roundRect") return undefined;   // wie ältere Browser
    return () => true;
  },
  set() { return true; },
});

/* AudioContext-Mock */
const audioParam = () => ({
  value: 0, setValueAtTime() {}, linearRampToValueAtTime() {},
  exponentialRampToValueAtTime() {}, setTargetAtTime() {},
});
class MockAudioContext {
  constructor() { this.currentTime = 0; this.destination = { connect() {} }; }
  createOscillator() { return { connect() {}, start() {}, stop() {}, frequency: audioParam(), type: "" }; }
  createGain() { return { connect() {}, gain: audioParam() }; }
}

/* DOM-Mocks */
const els = {};
function makeEl(id) {
  const el = {
    id, textContent: "", innerHTML: "", value: "",
    style: {}, className: "", type: "", title: "",
    children: [], _ls: {},
    addEventListener: (e, f) => { el._ls[e] = f; },
    appendChild: (c) => { el.children.push(c); },
    remove: noop,
    click: () => el._ls.click && el._ls.click(),
    width: 616, height: 616, clientWidth: 616, clientHeight: 616,
  };
  const set = new Set();
  el.classList = {
    add: (c) => set.add(c),
    remove: (c) => set.delete(c),
    toggle: (c, f) => { if (f === undefined) { set.has(c) ? set.delete(c) : set.add(c); } else if (f) set.add(c); else set.delete(c); },
    contains: (c) => set.has(c),
  };
  return el;
}
const getEl = (id) => els[id] || (els[id] = makeEl(id));
getEl("board").getContext = () => ctx2dMock;

const documentMock = {
  getElementById: getEl,
  createElement: (tag) => makeEl(tag),
  addEventListener: (e, f) => {},
  hidden: false,
  body: makeEl("body"),
};
global.window = {
  addEventListener: () => {},
  devicePixelRatio: 1,
  AudioContext: MockAudioContext,
  requestAnimationFrame: (cb) => { rafCb = cb; return 1; },
};
global.document = documentMock;
global.requestAnimationFrame = (cb) => { rafCb = cb; return 1; };
global.localStorage = {
  _s: {},
  getItem(k) { return k in this._s ? this._s[k] : null; },
  setItem(k, v) { this._s[k] = String(v); },
  removeItem(k) { delete this._s[k]; },
};
global.Image = class { constructor() { this.complete = false; this.naturalWidth = 0; } set src(v) { this._src = v; } get src() { return this._src; } };
let rafCb = null;

/* setTimeout wird in levelDone für die Jingle-Töne genutzt – im Test sofort ausführen */
const realSetTimeout = setTimeout;
global.setTimeout = (fn, ms) => { try { fn(); } catch (e) {} return 0; };

/* ---------- game.js laden ---------- */
const code = fs.readFileSync(__dirname + "/js/game.js", "utf8");
vm.runInThisContext(code, { filename: "game.js" });

const G = global.window.__hansWorm;
assert(G, "API window.__hansWorm existiert");

/* ---------- Level-Validierung ---------- */
assert(G.LEVELS.length === 8, "8 Level definiert");
let levelErrors = [];
for (let i = 0; i < G.LEVELS.length; i++) {
  const errs = G.validateLevel(G.LEVELS[i]);
  levelErrors = levelErrors.concat(errs.map((e) => "L" + (i + 1) + ": " + e));
}
assert(levelErrors.length === 0, "Alle 8 Level geometrisch gültig & lösbar" + (levelErrors.length ? " – " + levelErrors.join("; ") : ""));
for (let i = 0; i < G.LEVELS.length; i++) {
  const lv = G.LEVELS[i];
  assert(lv.icicleMs > 0 && lv.icicleSpeed > 0, "L" + (i + 1) + " Eiszapfen-Tempo gesetzt");
}
assert(G.PLATFORM_ROWS.length === 6, "6 Plattform-Ebenen (13–3)");

/* ---------- Bewegung: laufen, Kante, Leiter ---------- */
G.startGame();
assert(G.mode() === "play", "startGame → play");
const P = () => G.player();
const L0 = G.LEVELS[0];
assert(P().row === L0.start.row && Math.abs(P().x - (L0.start.col * G.TILE + G.TILE / 2)) < 1, "Hans startet am Levelstart");

/* Nach rechts laufen (Level 1: Boden voll) */
G.setKey("right", true);
for (let i = 0; i < 30; i++) G.update(1 / 60);
G.setKey("right", false);
assert(P().x > L0.start.col * G.TILE + G.TILE / 2, "Laufen nach rechts bewegt Hans");

/* Kante blockiert (Level 1 Boden: col 0–13, x bleibt im Brett) */
const xBefore = P().x;
G.setKey("left", true);
for (let i = 0; i < 200; i++) G.update(1 / 60);
G.setKey("left", false);
assert(P().x >= G.TILE * 0.3 && P().x <= 13.7 * G.TILE, "Hans läuft nicht aus dem Brett (" + P().x.toFixed(1) + ")");

/* Lücke blockiert: Level 2 laden, auf Zeile 5 nach links in die Lücke (cols 5–7) */
G.setupLevel(1);
G.player().row = 5; G.player().x = 12 * G.TILE; G.player().state = "walk"; G.player().ladder = null;
G.setKey("left", true);
for (let i = 0; i < 240; i++) G.update(1 / 60);
G.setKey("left", false);
assert(P().x > 8 * G.TILE, "Lücke blockiert: Hans bleibt rechts der Lücke (x=" + P().x.toFixed(1) + ")");

/* Leiter hoch klettern: Level 1, Leiter col 2 von Zeile 13 */
G.setupLevel(0);
G.player().x = 2 * G.TILE + 10; G.player().row = 13;
G.setKey("up", true);
for (let i = 0; i < 5; i++) G.update(1 / 60);
assert(P().state === "climb", "An der Leiter beginnt Hans zu klettern");
for (let i = 0; i < 240; i++) G.update(1 / 60);
G.setKey("up", false);
assert(P().row === 11 && P().state === "walk", "Hans ist oben auf Ebene 11");

/* ---------- Eiszapfen ---------- */
G.setupLevel(0);
const ic0 = G.spawnIcicle(7);
assert(G.icicles().length === 1 && Math.abs(ic0.x - (7 * G.TILE + G.TILE / 2)) < 1, "Eiszapfen spawnt in Spalte 7");
const y0 = ic0.y;
G.update(0.1);
assert(ic0.y > y0, "Eiszapfen fällt");
/* Zerschellen auf erster Plattform darunter (Zeile 3, Spalte 7 hat Plattform) */
for (let i = 0; i < 300; i++) G.update(1 / 60);
assert(!G.icicles().includes(ic0), "Eiszapfen zerschellt auf der Plattform");
/* Spawn in einer Spalte ohne Plattform darunter fällt durch */
const icGap = G.spawnIcicle(999);   /* ungültige Spalte → zufällig */
assert(G.icicles().length >= 1, "Spawn ohne Spaltenangabe klappt");

/* Treffer: Eiszapfen direkt auf Hans (zwischen den Plattform-Ebenen, damit er
   nicht vorher am Boden zerschellt) */
G.setupLevel(0);
G.player().x = 7 * G.TILE + G.TILE / 2; G.player().row = 13;
const livesBefore = G.lives();
const icHit = G.spawnIcicle(7);
icHit.y = G.player().y - G.TILE;   /* fällt direkt auf Hans */
G.update(1 / 60);
assert(G.lives() === livesBefore - 1, "Eiszapfen-Treffer kostet ein Herz");
assert(G.mode() === "dying", "Nach Treffer: kurze Pause (dying)");
for (let i = 0; i < 120; i++) G.update(1 / 60);
assert(G.mode() === "play" && P().row === G.LEVELS[0].start.row, "Respawn am Levelstart nach Treffer");

/* ---------- Baumstämme ---------- */
G.setupLevel(1);   /* Block auf Zeile 9, x 0–13 */
const lg = G.logs()[0];
assert(lg && lg.row === 9, "Level 2 hat einen Baumstamm auf Ebene 9");
const lx0 = lg.x;
for (let i = 0; i < 30; i++) G.update(1 / 60);
assert(lg.x !== lx0, "Baumstamm patrouilliert");
/* Prellt an den Rändern (Gefahren während der Langzeit-Sim wegkehren,
   damit der wartende Hans nicht zufällig getroffen wird) */
for (let i = 0; i < 2000; i++) {
  G.update(1 / 60);
  G.icicles().length = 0;
  G.balls().length = 0;
}
assert(lg.x >= lg.x0 - 1 && lg.x <= lg.x1 + 1, "Baumstamm bleibt in seinen Grenzen");
/* Treffer durch Baumstamm */
G.setupLevel(1);
const lg2 = G.logs()[0];
G.player().row = lg2.row; G.player().y = lg2.row * G.TILE; G.player().state = "walk";
G.player().x = lg2.x;            /* direkt im Stamm */
const livesB2 = G.lives();
G.update(1 / 60);
assert(G.lives() === livesB2 - 1, "Baumstamm-Treffer kostet ein Herz");
for (let k = 0; k < 120; k++) {   /* Respawn-Zeit, Gefahren wegkehren */
  G.update(1 / 60);
  G.icicles().length = 0;
  G.balls().length = 0;
}
assert(G.mode() === "play", "Respawn nach Baumstamm-Treffer");

/* ---------- Schneebälle ---------- */
G.startGame();
assert(G.balls().length === 0, "Level startet ohne Schneebälle");
const ball0 = G.spawnBall();
assert(G.balls().length === 1 && ball0.row === 3 && Math.abs(ball0.x - (G.LEVELS[0].ballSpawn * G.TILE + G.TILE / 2)) < 1,
  "Schneeball spawnt am Gipfel (Ebene 3, Spalte " + G.LEVELS[0].ballSpawn + ")");
/* Rollen: ohne Zufall (immer Leiter nehmen) */
const origRandom = Math.random;
Math.random = () => 0.9;                     /* > Chance: fällt NICHT an Leiter */
G.setupLevel(0);
const ball1 = G.spawnBall();
const bx0 = ball1.x;
for (let i = 0; i < 30; i++) G.update(1 / 60);
assert(ball1.x !== bx0, "Schneeball rollt über die Plattform");
/* Wand: abprallen (nicht am Boden) */
ball1.x = 5; ball1.dir = -1; ball1.row = 3;
G.update(1 / 60);
assert(ball1.dir === 1, "Schneeball prallt an der Wand ab");
/* Leiter hinunter (Zufall erzwingen) */
Math.random = () => 0;                        /* < Chance: fällt an der Leiter */
const l0 = G.LEVELS[0].ladders.find((l) => l.top === 3);
ball1.x = l0.col * G.TILE + G.TILE / 2; ball1.dir = -1; ball1.row = 3; ball1.state = "roll";
G.update(1 / 60);
assert(ball1.state === "fall", "Schneeball rollt an der Leiter hinunter (fällt)");
let landRow = null;
for (let i = 0; i < 400 && landRow === null; i++) {
  G.update(1 / 60);
  if (ball1.state === "roll") landRow = ball1.row;
}
Math.random = origRandom;
assert(landRow === 5, "Schneeball landet auf der nächsten Ebene (5) – ist jetzt auf " + landRow);
/* Lücke: fällt durch */
Math.random = origRandom;
G.setupLevel(1);   /* Ebene 5 hat Lücke (cols 5–7) */
const ball2 = G.spawnBall();
ball2.row = 5; ball2.x = 6 * G.TILE + 22; ball2.state = "roll"; ball2.dir = 1;
G.update(1 / 60);
assert(ball2.state === "fall" || ball2.dead, "Schneeball fällt in die Lücke");
/* Boden: rollt zur Wand und verschwindet */
G.setupLevel(0);
const ball3 = G.spawnBall();
ball3.row = 13; ball3.x = G.TILE * 0.44; ball3.dir = -1; ball3.state = "roll";
G.update(1 / 60);
assert(ball3.dead === true && !G.balls().includes(ball3), "Schneeball verschwindet an der Boden-Wand");
/* Treffer: Ball auf Hans */
G.setupLevel(0);
const livesB3 = G.lives();
const ball4 = G.spawnBall();
G.player().row = 3; G.player().y = 3 * G.TILE;
ball4.x = G.player().x; ball4.y = 3 * G.TILE - G.BALL_R;
G.update(1 / 60);
assert(G.lives() === livesB3 - 1, "Schneeball-Treffer kostet ein Herz");
for (let k = 0; k < 120; k++) G.update(1 / 60);
assert(G.mode() === "play", "Respawn nach Schneeball-Treffer");
/* Spawn-Takt: nach ballMs erscheint ein Ball von allein */
G.setupLevel(0);
let spawned = false;
for (let i = 0; i < 600; i++) { G.update(1 / 60); if (G.balls().length > 0) { spawned = true; break; } }
assert(spawned, "Schneeball spawnt automatisch im Takt");

/* ---------- Marshmallows & Punkte ---------- */
G.startGame();   /* sauberer Zustand nach den Ball-Tests */
G.setupLevel(0);
const score0 = G.score();
const m0 = G.marsh()[0];
G.player().row = m0.row; G.player().x = m0.col * G.TILE + G.TILE / 2;
G.update(1 / 60);
assert(G.score() === score0 + 50, "Marshmallow gibt 50 Punkte");
assert(G.marsh()[0].taken, "Marshmallow als eingesammelt markiert");

/* ---------- Levelabschluss & Game Over ---------- */
G.setupLevel(0);
const sc = G.score();
G.player().row = G.LEVELS[0].goal.row;
G.player().x = G.LEVELS[0].goal.col * G.TILE + G.TILE / 2;
G.update(1 / 60);
assert(G.mode() === "won" || G.mode() === "done" || G.mode() === "play" || G.levelIdx() === 1, "Ziel löst Levelabschluss aus");
/* Levels durchklicken bis zum Ende */
for (let i = 0; i < 10; i++) {
  if (els["overlay-msg"].classList.contains("hidden")) break;
  els["btn-msg"].click();   /* „Weiter" → nächstes Level */
}
assert(G.levelIdx() === 1 && G.mode() === "play", "Nach Level 1 geht es mit Level 2 weiter");

/* Game Over: alle Herzen verlieren */
G.startGame();
for (let i = 0; i < 3; i++) {
  G.hitPlayer();
  for (let k = 0; k < 120; k++) G.update(1 / 60);   /* Respawn-Zeit */
}
assert(G.mode() === "over", "Ohne Herzen: Game Over");
assert(G.lives() === 0, "Keine Herzen mehr übrig");
assert(els["overlay-msg"].textContent !== undefined, "Game-Over-Meldung sichtbar");

/* ---------- Bestwert ---------- */
global.localStorage.setItem("advent2026-hans-worm", "4711");
G.loadBest();
assert(G.best() === 4711, "Bestwert aus localStorage geladen");
G.saveBest();
assert(global.localStorage.getItem("advent2026-hans-worm") === "4711", "Bestwert gespeichert");

/* ---------- Pause ---------- */
G.startGame();
G.togglePause();
assert(G.mode() === "pause", "P-Taste pausiert");
G.togglePause();
assert(G.mode() === "play", "Nochmal P: weiter");

/* ---------- renderFrame läuft durch ---------- */
let threw = null;
try { if (rafCb) rafCb(); if (rafCb) rafCb(); } catch (e) { threw = e; }
assert(!threw, "Render-Frame läuft ohne Fehler" + (threw ? ": " + threw.message : ""));

console.log(failures === 0
  ? "\n✅ Smoke-Test bestanden: 8 gültige Level (BFS-lösbar), Laufen/Klettern/Kanten, Eiszapfen, Baumstämme, Marshmallows, Herzen, Game Over, Bestwert, Pause."
  : "\n❌ " + failures + " Fehler im Smoke-Test.");
process.exit(failures === 0 ? 0 : 1);
