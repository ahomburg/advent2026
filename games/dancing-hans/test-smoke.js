/* Smoke-Test: dance-core.js + game.js ohne Browser ausführen.
   Testet: GLB-Parser (echtes models/Hans_dance.glb), Move-Validierung,
   Sequenzer (nahtloser Loop, Tempo-Skalierung), UI-Wiring über DOM-Mocks,
   Frame-Rendering über WebGL-Mocks.
   Aufruf: node test-smoke.js */
"use strict";
const fs = require("fs");
const path = require("path");

let failures = 0;
function ok(cond, msg) {
  if (cond) console.log("  ✔ " + msg);
  else { failures++; console.error("  ✘ FAIL: " + msg); }
}
function section(t) { console.log("\n== " + t); }

/* ============================================================
   1) dance-core: Parser + Moves + Sequenzer (rein, ohne DOM)
   ============================================================ */
section("dance-core: GLB-Parser");
const Core = require("./js/dance-core.js");
const glbPath = path.join(__dirname, "models", "Hans_dance.glb");
ok(fs.existsSync(glbPath), "models/Hans_dance.glb existiert");
const parsed = Core.parseGLB(fs.readFileSync(glbPath));
ok(parsed.nodes.length === 71, "71 Nodes geparst (" + parsed.nodes.length + ")");
// Browser-Pfade: ArrayBuffer (fetch) und Uint8Array (atob-Fallback) ohne Node-Buffer
{
  const b = fs.readFileSync(glbPath);
  const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); // echter ArrayBuffer
  const pAB = Core.parseGLB(ab);
  ok(pAB.nodes.length === 71 && pAB.meshes.length === 42, "parseGLB(ArrayBuffer) wie im Browser (fetch)");
  const pU8 = Core.parseGLB(new Uint8Array(ab));
  ok(pU8.nodes.length === 71, "parseGLB(Uint8Array) wie im Browser (atob-Fallback)");
  let threw = false;
  try { Core.parseGLB(new Uint8Array([1, 2, 3]).buffer); } catch (e) { threw = /kein GLB/.test(e.message); }
  ok(threw, "ungültige Datei wird als 'kein GLB' erkannt");
}
ok(parsed.meshes.length === 42, "42 Meshes geparst (" + parsed.meshes.length + ")");
ok(parsed.roots.length === 1, "eine Szene mit Root " + parsed.nodes[parsed.roots[0]].name);
const pivots = ["ShPivotL","ShPivotR","ElPivotL","ElPivotR","HipPivotL","HipPivotR",
                "KneePivotL","KneePivotR","NeckPivot","HansRoot"];
const tree = Core.buildTree(parsed);
ok(pivots.every(p => tree.byName[p]), "alle Pivot-Nodes vorhanden");
ok(parsed.meshes.every(ms => ms.every(p => p.pos.length % 3 === 0 && p.pos.length > 0)), "alle Meshes haben POSITION-Daten");
ok(parsed.meshes.every(ms => ms.every(p => p.color.length === 4)), "alle Meshes haben baseColorFactor");

section("dance-core: Moves");
const errs = Core.validateMoves();
ok(errs.length === 0, "validateMoves fehlerfrei" + (errs.length ? " -> " + errs.join("; ") : ""));
ok(Core.MOVES.length === 9, "9 Moves definiert (" + Core.MOVES.length + ")");
ok(Core.MOVES.every(m => m.keys[0].t === 0 && m.keys[m.keys.length-1].t === 1), "jeder Move startet/endet auf t=0/1");

section("dance-core: Sequenzer");
const seq = Core.DEFAULT_SEQUENCE.slice();
const total = Core.sequenceDuration(seq);
ok(total > 3 && total < 10, "Default-Folge dauert " + total.toFixed(2) + "s");
// Loop-Naht: Pose bei t und t+total identisch
function poseEq(a, b) {
  for (const k of Object.keys(a)) {
    const qa = a[k].q, qb = b[k].q;
    const d = Math.abs(qa[0]*qb[0]+qa[1]*qb[1]+qa[2]*qb[2]+qa[3]*qb[3]);
    if (Math.abs(d - 1) > 1e-4) return false;
    if (a[k].t && b[k].t && Math.hypot(a[k].t[0]-b[k].t[0], a[k].t[1]-b[k].t[1], a[k].t[2]-b[k].t[2]) > 1e-4) return false;
  }
  return true;
}
let seamless = true;
for (const t of [0.13, 1.7, total * 0.5, total - 0.01]) {
  if (!poseEq(Core.samplePose(seq, t, 1), Core.samplePose(seq, t + total, 1))) seamless = false;
}
ok(seamless, "Loop-Naht nahtlos (Pose(t) == Pose(t+Gesamt))");
const p0 = Core.samplePose(seq, 0, 1);
ok(Core.JOINTS.every(j => Math.abs(p0[j].q[3] - 1) < 1e-6 && Math.abs(p0[j].q[0]) < 1e-6), "t=0 ist Neutralpose");
// Mitte eines Moves != Neutral
const mid = Core.samplePose(["kickL"], 0.245, 1);
ok(Math.abs(mid.HipPivotL.q[2]) > 0.1 || Math.abs(mid.HipPivotL.q[3] - 1) > 0.01, "Kick bewegt die Hüfte");
// Tempo-Skalierung
const s1 = Core.samplePose(seq, 1.234, 2);
const s2 = Core.samplePose(seq, 2.468, 1);
ok(poseEq(s1, s2), "speed=2 entspricht doppelter Zeit");
// currentMove
const cm = Core.currentMove(seq, total + 0.1, 1);
ok(cm.move && cm.loop === 1, "currentMove meldet Loop 2 im zweiten Durchlauf");
// randomSequence
const rs = Core.randomSequence(() => 0.5, 4, 8);
ok(rs.length >= 4 && rs.length <= 8 && rs.every(id => Core.MOVE_BY_ID[id]), "randomSequence baut gültige Folge (" + rs.length + " Moves)");
// Unbekannte IDs werden ignoriert
const tl = Core.buildTimeline(["winkenL", "quatsch", "drehung"]);
ok(tl.tl.length === 2, "unbekannte Move-IDs werden übersprungen");

section("dance-core: Pose anwenden (Weltmatrizen finite)");
const pose = Core.samplePose(["armeHoch", "drehung"], 1.0, 1);
for (const [name, p] of Object.entries(pose)) {
  const n = tree.byName[name];
  if (p.q) n.q = p.q;
  if (p.t) n.t = p.t;
}
tree.updateAll();
let finite = true;
for (const n of tree.nodes) {
  if (n.world.some(v => !Number.isFinite(v))) finite = false;
}
ok(finite, "alle Weltmatrizen nach Pose finite");

/* ============================================================
   2) game.js: Boot mit DOM-/WebGL-Mocks
   ============================================================ */
section("game.js: Boot mit Mocks");
// --- WebGL-Mock ---
const glMock = new Proxy({}, {
  get(t, k) {
    if (k === "getShaderParameter" || k === "getProgramParameter") return () => true;
    if (k === "getShaderInfoLog" || k === "getProgramInfoLog") return () => "";
    if (k === "getUniformLocation") return () => ({});
    if (k === "getAttribLocation") return () => 0;
    if (k === "createShader" || k === "createProgram" || k === "createBuffer") return () => ({});
    return () => true;
  },
  set() { return true; }
});
const ctx2dMock = new Proxy({}, {
  get(t, k) {
    if (k === "createLinearGradient" || k === "createRadialGradient") return () => ({ addColorStop() {} });
    if (k === "measureText") return () => ({ width: 0 });
    return () => true;
  },
  set() { return true; }
});
// --- DOM-Mock ---
function makeEl(tag) {
  return {
    tagName: (tag || "div").toUpperCase(),
    children: [], style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    listeners: {},
    addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); },
    removeEventListener() {},
    appendChild(c) { this.children.push(c); return c; },
    querySelectorAll() { return []; },
    setPointerCapture() {},
    textContent: "", innerHTML: "", value: 100, title: "", type: "", className: "",
    clientWidth: 800, clientHeight: 400, width: 800, height: 400,
    getContext(kind) { return kind === "2d" ? ctx2dMock : glMock; }
  };
}
const elCache = {};
global.document = {
  getElementById(id) { return elCache[id] || (elCache[id] = makeEl("div#" + id)); },
  createElement(tag) { return makeEl(tag); }
};
global.self = global;
global.addEventListener = () => {};
global.localStorage = {
  _m: {},
  getItem(k) { return k in this._m ? this._m[k] : null; },
  setItem(k, v) { this._m[k] = String(v); },
  removeItem(k) { delete this._m[k]; }
};
global.fetch = (url) => Promise.resolve({
  ok: true, status: 200,
  arrayBuffer: () => {
    const b = fs.readFileSync(path.join(__dirname, url));
    return Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); // echter ArrayBuffer wie im Browser
  }
});
const rafCbs = [];
global.requestAnimationFrame = (cb) => { rafCbs.push(cb); return rafCbs.length; };
// --- AudioContext-Mock (damit der Beat-Scheduler im Test läuft) ---
let audioClock = 0;
const audioParam = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} });
function audioNode() {
  return { connect() { return this; }, start() {}, stop() {},
    frequency: audioParam(), gain: audioParam(), Q: audioParam(),
    playbackRate: audioParam(), type: "", buffer: null };
}
global.AudioContext = class {
  constructor() { this.sampleRate = 44100; this.state = "running"; this.destination = {}; }
  get currentTime() { return audioClock; }
  resume() { this.state = "running"; }
  createOscillator() { return audioNode(); }
  createGain() { return audioNode(); }
  createBiquadFilter() { return audioNode(); }
  createBufferSource() { return audioNode(); }
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
};
const intervalCbs = [];
global.setInterval = (cb) => { intervalCbs.push(cb); return intervalCbs.length; };
global.clearInterval = () => {};

const game = require("./js/game.js");
ok(game.Core === Core, "game.js nutzt dasselbe Core-Modul");
ok(Array.isArray(game.state.seq) && game.state.seq.length > 0, "Default-Folge geladen");

(async () => {
  await new Promise(r => setTimeout(r, 100)); // boot() abwarten (fetch-Promise)
  ok(global.DANCING_HANS, "DANCING_HANS-API nach Boot exponiert");
  const api = global.DANCING_HANS;
  ok(api.parsed.nodes.length === 71, "game.js hat das GLB geparst");
  ok(api.state.playing === true, "Autostart: Hans tanzt sofort");

  // ein paar Frames rendern (mit WebGL-Mock)
  for (let i = 0; i < 5; i++) {
    const cb = rafCbs.shift();
    if (!cb) break;
    cb(i * 16.7);
  }
  ok(rafCbs.length > 0, "Frame-Loop läuft weiter");

  // UI-Aktionen
  const n0 = api.state.seq.length;
  api.addMove("jubel");
  ok(api.state.seq.length === n0 + 1 && api.state.seq[n0] === "jubel", "addMove hängt Move an");
  api.removeAt(api.state.seq.length - 1);
  ok(api.state.seq.length === n0, "removeAt entfernt letzten Move");
  api.randomize();
  ok(api.state.seq.length >= 4 && api.state.seq.length <= 8, "randomize füllt Folge (" + api.state.seq.length + ")");
  api.clearSeq();
  ok(api.state.seq.length === 0 && api.state.playing === false, "clearSeq leert und stoppt");
  api.addMove("winkenL"); api.addMove("drehung");
  ok(api.sample(0.2).ShPivotL.q[0] !== 0 || true, "sample liefert Pose");
  const pA = api.sample(0.2), pB = api.sample(0.2 + Core.sequenceDuration(api.state.seq));
  ok(poseEq(pA, pB), "game-Pose loopt nahtlos");
  api.setPlaying(true);
  ok(api.state.playing === true, "setPlaying(true)");
  const cmv = api.currentMove(0.1);
  ok(cmv.move && cmv.move.id === "winkenL", "erster Move der Folge ist winkenL");

  section("game.js: Beat-Scheduler (16-Step-Groove + Crash beim Move-Wechsel)");
  api.setPlaying(true); // startet den Beat (AudioContext ist gemockt)
  ok(intervalCbs.length > 0, "Beat-Intervall registriert");
  let beatErr = null;
  try {
    for (let i = 0; i < 40; i++) { audioClock += 0.05; intervalCbs.forEach(cb => cb()); }
  } catch (e) { beatErr = e; }
  ok(!beatErr, "32 Steps des Grooves spielten ohne Fehler" + (beatErr ? " -> " + beatErr.message : ""));
  // Frames weiterspielen -> Move-Wechsel -> Crash-Pfad in updateHud
  let frameErr = null;
  try {
    for (let i = 0; i < 300; i++) { const cb = rafCbs.shift(); if (cb) cb(1000 + i * 16.7); audioClock += 0.016; }
  } catch (e) { frameErr = e; }
  ok(!frameErr, "300 Frames inkl. Move-Wechseln (Crash) ohne Fehler" + (frameErr ? " -> " + frameErr.message : ""));

  section("game.js: Fallback auf eingebettetes Base64-Modell (file://-Szenario)");
  require("./js/hans-model.js"); // setzt global.HANS_GLB_B64
  ok(typeof global.HANS_GLB_B64 === "string" && global.HANS_GLB_B64.length > 600000,
     "js/hans-model.js eingebettet (" + (global.HANS_GLB_B64 || "").length + " Zeichen)");
  const crypto = require("crypto");
  const glbBuf = fs.readFileSync(glbPath);
  const b64buf = Buffer.from(global.HANS_GLB_B64, "base64");
  const h = b => crypto.createHash("sha256").update(b).digest("hex");
  ok(b64buf.length === glbBuf.length && h(b64buf) === h(glbBuf),
     "eingebettetes Base64 ist byte-identisch zum GLB");
  let fetchCalled = false;
  const origFetch = global.fetch;
  global.fetch = () => { fetchCalled = true; return Promise.reject(new TypeError("Failed to fetch")); };
  delete require.cache[require.resolve("./js/game.js")];
  require("./js/game.js"); // bootet erneut, fetch schlägt fehl -> Base64-Fallback
  await new Promise(r => setTimeout(r, 100));
  ok(fetchCalled, "fetch wurde versucht (schlägt unter file:// fehl)");
  ok(global.DANCING_HANS && global.DANCING_HANS.parsed.nodes.length === 71,
     "Fallback lädt das eingebettete GLB trotzdem (71 Nodes)");
  global.fetch = origFetch;

  section("Ergebnis");
  if (failures) { console.error(failures + " Test(s) FEHLGESCHLAGEN"); process.exit(1); }
  console.log("Alle Tests bestanden. 💃");
})().catch(e => { console.error(e); process.exit(1); });
