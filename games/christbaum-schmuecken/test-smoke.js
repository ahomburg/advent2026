/* Smoke-Test: game.js ohne Browser ausführen (Logik + Engine-Pipeline).
   Testet: Palette (Kugeln/Kerzen/Stern/Entfernen), Platzieren per Raycast
   auf die Baumkegel, Entfernen, Code-Kodierung (Rundtrip + ungültig),
   Teilen-Link (?baum=), localStorage, Lichterkette, Frame-Render. */
"use strict";
const fs = require("fs");
const vm = require("vm");

const noop = () => {};
let failures = 0;
function assert(cond, msg) {
  if (cond) console.log("  ok – " + msg);
  else { failures++; console.error("  FEHLER – " + msg); }
}

/* WebGL-Mock */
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
  get(t, k) { return () => true; },
  set() { return true; },
});

/* AudioContext-Mock */
const audioParam = () => ({
  value: 0,
  setValueAtTime() {}, linearRampToValueAtTime() {},
  exponentialRampToValueAtTime() {}, setTargetAtTime() {},
});
class MockAudioContext {
  constructor() { this.currentTime = 0; this.destination = { connect() {} }; }
  createOscillator() { return { connect() {}, start() {}, stop() {}, frequency: audioParam(), type: "" }; }
  createGain() { return { connect() {}, gain: audioParam() }; }
}

/* DOM-Mocks */
const listeners = { window: {}, document: {} };
const els = {};
function makeEl(id) {
  const el = {
    id, textContent: "", innerHTML: "", value: "",
    style: {}, className: "", type: "", title: "",
    children: [],
    _ls: {},
    addEventListener: (e, f) => { el._ls[e] = f; },
    appendChild: (c) => { el.children.push(c); },
    remove: noop,
    click: () => el._ls.click && el._ls.click(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 700 }),
    setPointerCapture: noop,
    width: 0, height: 0, clientWidth: 1000, clientHeight: 700,
    parentElement: { clientWidth: 1000, clientHeight: 700 },
  };
  const set = new Set();
  el.classList = {
    add: (c) => set.add(c),
    remove: (c) => set.delete(c),
    toggle: (c, f) => {
      if (f === undefined) { set.has(c) ? set.delete(c) : set.add(c); }
      else if (f) set.add(c); else set.delete(c);
    },
    contains: (c) => set.has(c),
  };
  return el;
}
const getEl = (id) => els[id] || (els[id] = makeEl(id));
getEl("scene").getContext = (kind) => (kind === "2d" ? ctx2dMock : glMock);
getEl("snow").getContext = () => ctx2dMock;

const documentMock = {
  getElementById: getEl,
  createElement: (tag) => makeEl(tag),
  addEventListener: (e, f) => { (listeners.document[e] = listeners.document[e] || []).push(f); },
  hidden: false,
  body: makeEl("body"),
};

let rafCb = null;
global.window = {
  addEventListener: (e, f) => { listeners.window[e] = f; },
  devicePixelRatio: 1,
  location: { href: "http://localhost/games/christbaum-schmuecken/index.html", search: "" },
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

/* ---------- game.js laden ---------- */
const code = fs.readFileSync(__dirname + "/js/game.js", "utf8");
vm.runInThisContext(code, { filename: "game.js" });

const G = global.window.__christbaum;
assert(G, "API window.__christbaum existiert");

/* ---------- Palette ---------- */
assert(els["palette-list"].children.length === 11, "Schmuckkiste hat 11 Einträge (10 Schmuck + Entfernen)");
assert(G.PALETTE.filter((p) => p.t === "kugel").length === 6, "6 Kugelfarben");
assert(G.PALETTE.filter((p) => p.t === "kerze").length === 3, "3 Kerzenfarben");
assert(G.PALETTE.some((p) => p.t === "stern"), "Stern in der Kiste");
assert(G.PALETTE.some((p) => p.t === "remove"), "Entfernen-Modus in der Kiste");

/* ---------- Raycast + Platzieren ---------- */
G.resetTree();
assert(G.state.ornaments.length === 0, "Baum startet leer");
const rayMitte = G.screenRay(0, 0, 1000 / 700);
const hit = G.rayTree(rayMitte);
assert(hit && hit.l >= 0 && hit.l < 4, "Raycast durch die Mitte trifft den Baum (Schicht " + (hit && hit.l) + ")");
const o1 = G.placeAtRay(rayMitte);
assert(o1 && G.state.ornaments.length === 1, "Platzieren per Klick: 1 Schmuckstück am Baum");

/* ---------- Klickposition = Ablageposition (kein Spiegelversatz) ---------- */
const ASP = 1000 / 700;
for (const [nx, ny] of [[0.0, 0.0], [0.45, 0.25], [-0.6, 0.1], [0.2, -0.5], [-0.35, 0.45]]) {
  const ray = G.screenRay(nx, ny, ASP);
  const P = [ray.o[0] + ray.d[0] * 5, ray.o[1] + ray.d[1] * 5, ray.o[2] + ray.d[2] * 5];
  const ndc = G.projectNDC(P, ASP);
  const ok = ndc && Math.abs(ndc[0] - nx) < 0.01 && Math.abs(ndc[1] - ny) < 0.01;
  assert(ok, "Rückprojektion stimmt: ndc(" + nx + "," + ny + ") → (" +
    (ndc ? ndc[0].toFixed(3) + "," + ndc[1].toFixed(3) : "null") + ")");
}
/* Ablageposition tatsächlich unterm Klick: Schmuck platzieren und Bildschirmposition prüfen */
G.resetTree();
const clickNdc = [0.05, 0.2];   // verifiziert: trifft Schicht 3
const rayKlick = G.screenRay(clickNdc[0], clickNdc[1], ASP);
const oKlick = G.placeAtRay(rayKlick);
assert(oKlick, "Klick (" + clickNdc.join(",") + ") trifft den Baum");
const apNdc = oKlick && G.projectNDC(G.attachPoint(oKlick), ASP);
assert(apNdc && Math.abs(apNdc[0] - clickNdc[0]) < 0.05 && Math.abs(apNdc[1] - clickNdc[1]) < 0.05,
  "Aufhängepunkt liegt am angeklickten Pixel (Klick " + clickNdc.join(",") + " → " +
  (apNdc ? apNdc.map((v) => v.toFixed(3)).join(",") : "null") + ")");
G.resetTree();

G.selectPalette(9); // ⭐ Stern – Strahl von oben auf die Spitze
const dTop = [0 - 0, G.TREE_TOP - 6, 0 - 6];
const dl = Math.hypot(...dTop);
const raySpitze = { o: [0, 6, 6], d: dTop.map((v) => v / dl) };
const o2 = G.placeAtRay(raySpitze);
assert(o2 && o2.l === 3 && o2.u > 0.9, "Stern landet oben auf der Baumspitze (Schicht 3, u=" + (o2 && o2.u.toFixed(2)) + ")");
G.selectPalette(0);

/* ---------- Entfernen ---------- */
G.selectPalette(0);
const o1b = G.placeAtRay(rayMitte);
assert(o1b, "Kugel für den Entfernen-Test platziert");
const before = G.state.ornaments.length;
const removed = G.removeNearest(rayMitte);
assert(removed && G.state.ornaments.length === before - 1, "Rechtsklick entfernt den getroffenen Schmuck");
assert(G.removeNearest(G.screenRay(0.98, 0.9, 1)) === false, "Entfernen ins Leere: false, Baum unverändert");

/* ---------- Code: Rundtrip ---------- */
G.resetTree();
const sample = [
  { p: 0, l: 0, a: 0.0, u: 0.5 },
  { p: 1, l: 2, a: 2.5, u: 0.9 },
  { p: 6, l: 1, a: 5.9, u: 0.1 },
  { p: 9, l: 3, a: 3.3, u: 1.0 },
  { p: 4, l: 3, a: 1.1, u: 0.3 },
];
G.loadOrnaments(sample);
const enc = G.encode();
assert(enc.length === sample.length * 3, "Code: 3 Zeichen pro Schmuckstück (" + enc.length + " Zeichen)");
const dec = G.decode(enc);
assert(Array.isArray(dec) && dec.length === sample.length, "Decode liefert wieder " + sample.length + " Stücke");
let ok = true;
for (let i = 0; i < sample.length; i++) {
  const a = sample[i], b = dec[i];
  if (a.p !== b.p || a.l !== b.l) ok = false;
  if (Math.abs(a.u - b.u) > 0.09) ok = false;   // u ist auf 8 Stufen quantisiert
  let da = Math.abs(((a.a - b.a) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
  if (da > 0.15) ok = false;
}
assert(ok, "Rundtrip: Palette, Schicht, Winkel und Höhe stimmen (quantisiert)");

/* ---------- Ungültige Codes ---------- */
assert(G.decode("abc!") === false, "Ungültige Zeichen → false");
assert(G.decode("ab") === false, "Ungerade Länge → false");
assert(G.decode("DwA") === false, "Code mit Entfernen-Eintrag → false");
assert(G.decode("") === false, "Leerer Code → false");

/* ---------- Teilen-Link & URL-Laden ---------- */
const url = G.shareURL();
assert(url.indexOf("?baum=") > 0 && url.indexOf(enc) > 0, "Teilen-Link enthält ?baum=<Code>");
global.window.location.search = "?baum=" + enc;
G.resetTree();
assert(G.loadSharedFromURL() === true && G.state.ornaments.length === sample.length, "Baum aus URL-Parameter laden");
global.window.location.search = "?baum=kaputt";
G.resetTree();
assert(G.loadSharedFromURL() === false && G.state.ornaments.length === 0, "Ungültiger URL-Code ändert nichts");
global.window.location.search = "";

/* ---------- localStorage ---------- */
G.loadOrnaments(sample);
G.saveLocal();
G.state.ornaments = [];   // Baum geleert, ohne zu speichern
assert(G.state.ornaments.length === 0, "Baum geleert (ohne Speichern)");
assert(G.loadLocal() === true && G.state.ornaments.length === sample.length, "localStorage stellt den Baum wieder her");
G.loadOrnaments(sample);   // für die folgenden Tests sicherstellen

/* ---------- Lichterkette ---------- */
G.setLights(true);
assert(G.state.lights === true && els["badge-lights"].textContent.indexOf("an") > 0, "Lichterkette an + Badge");
G.setLights(false);
assert(G.state.lights === false, "Lichterkette aus");

/* ---------- Frame rendern (Mock-Engine) ---------- */
let threw = null;
try { G.frame(); G.resize(); G.frame(); } catch (e) { threw = e; }
assert(!threw, "Frame + Resize laufen ohne Fehler durch die Mock-Engine" + (threw ? ": " + threw.message : ""));
assert(G.worldBuilt() === true, "Welt-Mesh wurde gebaut (Boot nicht in den Fehler-Catch gefallen)");
assert(!/^⚠️/.test(els["hint"].textContent), "Keine Fehlermeldung im Hint: " + JSON.stringify(els["hint"].textContent));
G.loadOrnaments(sample);
assert(G.ornamentMeshBuilt() === true, "Schmuck-Mesh wurde gebaut");

/* ---------- Badge ---------- */
assert(els["badge-count"].textContent.indexOf(String(sample.length)) > 0, "Badge zählt die Schmuckstücke");

/* ---------- Overlay-Buttons ---------- */
els["btn-share"].click();
assert(!els["overlay-share"].classList.contains("hidden"), "Teilen-Overlay öffnet");
assert(els["share-code"].value === G.encode(), "Code-Feld ist mit aktuellem Code vorbefüllt");
els["share-code"].value = "kaputt";
els["btn-share-load"].click();
assert(!els["overlay-share"].classList.contains("hidden"), "Ungültiger Code: Overlay bleibt offen");
assert(els["share-msg"].textContent.length > 0, "Fehlermeldung im Overlay");
els["share-code"].value = G.encode();
els["btn-share-load"].click();
assert(els["overlay-share"].classList.contains("hidden"), "Gültiger Code laden: Overlay schließt");
assert(G.state.ornaments.length === sample.length, "Baum nach Laden aus dem Feld korrekt");
els["btn-share-close"].click();
els["btn-start"].click();
assert(els["overlay-start"].classList.contains("hidden"), "Start-Overlay schließt");

console.log(failures === 0
  ? "\n✅ Smoke-Test bestanden: 3D-Baum, Schmuckkiste, Platzieren/Entfernen per Raycast, Lichterkette, Code/Link-Teilen, localStorage, Render-Loop."
  : "\n❌ " + failures + " Fehler im Smoke-Test.");
process.exit(failures === 0 ? 0 : 1);
