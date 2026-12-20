/* Smoke-Test für den Sauna-Simulator – läuft in Node:
     node test-smoke.js
   Prüft:
   1. Spiellogik (sauna-logic.js): Temperaturkurve, Zustände, Tür-Aktion,
      Zeitformat, Tempo-Parameter.
   2. Beide GLBs parsen (sauna.glb + Hans_dance.glb via dance-core.js).
   3. Hans' Sitzpose sitzt stimmig auf der oberen Bank der Sauna. */
"use strict";
const path = require("path");
const fs = require("fs");
const Logic = require("./js/sauna-logic.js");
const Core = require("../dancing-hans/js/dance-core.js");

let failures = 0;
function ok(cond, msg) {
  if (cond) console.log("  ✅ " + msg);
  else { failures++; console.error("  ❌ " + msg); }
}
function near(a, b, eps) { return Math.abs(a - b) <= eps; }

/* ---------- 1. Logik ---------- */
console.log("== Logik ==");
ok(Logic.SIT_SECONDS === 900 && Logic.BURN_SECONDS === 960, "15:00 = geschafft, 16:00 = verbrannt");
ok(near(Logic.temperature(0), 80, 1e-9), "Temperatur bei 0:00 = 80 °C");
ok(near(Logic.temperature(900), 100, 1e-9), "Temperatur bei 15:00 = 100 °C");
ok(Logic.temperature(960) > Logic.temperature(900), "nach 15:00 steigt die Temperatur steil (Verbrennen)");
ok(Logic.stateAt(0) === "sitting" && Logic.stateAt(899.9) === "sitting", "stateAt < 15:00 = sitting");
ok(Logic.stateAt(900) === "done" && Logic.stateAt(959) === "done", "stateAt 15:00..16:00 = done");
ok(Logic.stateAt(960) === "burned" && Logic.stateAt(5000) === "burned", "stateAt >= 16:00 = burned");
ok(Logic.doorAction(100).kind === "early" && /Noch 13:20/.test(Logic.doorAction(100).message), "Tür vor 15:00 = early mit Restzeit");
ok(Logic.doorAction(900).kind === "win", "Tür ab 15:00 = win");
ok(Logic.doorAction(960).kind === "burned", "Tür ab 16:00 = burned");
ok(Logic.formatTime(0) === "0:00" && Logic.formatTime(75) === "1:15" && Logic.formatTime(900) === "15:00", "formatTime mm:ss");
ok(Logic.remaining(830) === "1:10", "remaining");
ok(Logic.tempoFromSearch("") === 1 && Logic.tempoFromSearch("?tempo=60") === 60 && Logic.tempoFromSearch("?tempo=abc") === 1 && Logic.tempoFromSearch("?tempo=99999") === 600, "tempoFromSearch (Default 1, clamp 0.1..600)");
ok(Logic.boringLine(0) === Logic.BORING_LINES[0] && Logic.boringLine(7) === Logic.BORING_LINES[1], "boringLine rotiert");
ok(Logic.heatFactor(0) === 0 && Logic.heatFactor(900) > 0 && Logic.heatFactor(960) === 1, "heatFactor 0..1");
ok(Object.keys(Logic.SIT_POSE).every(j => Core.JOINTS.includes(j)), "SIT_POSE benutzt nur bekannte Gelenke");

/* ---------- 2. GLBs ---------- */
console.log("== GLBs ==");
const saunaParsed = Core.parseGLB(fs.readFileSync(path.join(__dirname, "..", "..", "assets", "Sauna", "sauna.glb")));
const hansParsed = Core.parseGLB(fs.readFileSync(path.join(__dirname, "..", "dancing-hans", "models", "Hans_dance.glb")));
ok(saunaParsed.roots.length === 34, "sauna.glb: 34 Root-Nodes");
const sNames = new Set(saunaParsed.nodes.map(n => n.name));
for (const n of ["glass", "stove_window", "bench_upper_seat", "lamp_bulb", "floor_planks", "ceiling_planks"])
  ok(sNames.has(n), "sauna.glb enthält " + n);
const glassNode = saunaParsed.nodes.find(n => n.name === "glass");
const glassPrim = saunaParsed.meshes[glassNode.mesh][0];
ok(glassPrim.color[3] < 1, "Glas hat Alpha < 1 (" + glassPrim.color[3] + ")");
ok(hansParsed.nodes.some(n => n.name === Core.ROOT), "Hans: Root " + Core.ROOT + " gefunden");
ok(Core.JOINTS.every(j => hansParsed.nodes.some(n => n.name === j)), "Hans: alle Pivot-Gelenke vorhanden");

/* ---------- 3. Sitzpose ---------- */
console.log("== Sitzpose ==");
const tree = Core.buildTree(hansParsed);
const HANS = { x: -0.25, y: 0.12, z: 0.98, ryDeg: 90 };
for (const j of Core.JOINTS) {
  const n = tree.byName[j];
  const e = Logic.SIT_POSE[j] || [0, 0, 0];
  n.q = Core.quatFromEulerDeg(e[0], e[1], e[2]);
}
const rootN = tree.byName[Core.ROOT];
rootN.t = [HANS.x, HANS.y, HANS.z];
rootN.q = Core.quatFromEulerDeg(0, HANS.ryDeg, 0);
tree.updateAll();
function world(name) {
  const n = tree.byName[name];
  return Core.m4.apply(n.world, [0, 0, 0]);
}
const hip = world("HipPivotL");
const knee = world("KneePivotL");
const neck = world("NeckPivot");
console.log("    Hüfte", hip.map(v => v.toFixed(2)).join(","), " Knie", knee.map(v => v.toFixed(2)).join(","), " Nacken", neck.map(v => v.toFixed(2)).join(","));
ok(near(hip[1], 0.8 + HANS.y, 0.02), "Hüfte auf Bankhöhe (y ≈ 0.92)");
ok(knee[1] < hip[1] && knee[2] < HANS.z, "Knie tiefer und vor der Hüfte (eingeknickt, Richtung Glastür)");
ok(neck[1] > 1.3 && neck[1] < 2.25, "Kopf unter der Saunadecke (y < 2.3), aber über der Bank");

/* ---------- 4. game.js: Boot mit DOM-/WebGL-Mocks ---------- */
console.log("== game.js: Boot mit Mocks ==");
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
    return () => true;
  },
  set() { return true; }
});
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
    click() { (this.listeners.click || []).forEach(f => f({})); },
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
global.location = { search: "?tempo=60" }; // Zeitraffer: 1 Frame (16,7 ms) = ~1 Spielsekunde
global.localStorage = {
  _m: {},
  getItem(k) { return k in this._m ? this._m[k] : null; },
  setItem(k, v) { this._m[k] = String(v); },
  removeItem(k) { delete this._m[k]; }
};
global.atob = (b64) => Buffer.from(b64, "base64").toString("binary");
global.fetch = (url) => Promise.resolve({
  ok: true, status: 200,
  arrayBuffer: () => {
    const b = fs.readFileSync(path.join(__dirname, url));
    return Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  }
});
let perfNow = 0;
global.performance = { now: () => perfNow };
const rafCbs = [];
global.requestAnimationFrame = (cb) => { rafCbs.push(cb); return rafCbs.length; };
const audioParam = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
function audioNode() {
  return { connect() { return this; }, start() {}, stop() {},
    frequency: audioParam(), gain: audioParam(), Q: audioParam(),
    playbackRate: audioParam(), type: "", buffer: null };
}
global.AudioContext = class {
  constructor() { this.sampleRate = 44100; this.state = "running"; this.destination = {}; }
  get currentTime() { return perfNow / 1000; }
  resume() { this.state = "running"; }
  createOscillator() { return audioNode(); }
  createGain() { return audioNode(); }
  createBiquadFilter() { return audioNode(); }
  createBufferSource() { return audioNode(); }
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
};
global.HansCore = Core;
global.SaunaLogic = Logic;
const consoleErrors = [];
const origErr = console.error;
console.error = (...a) => { consoleErrors.push(a.join(" ")); };

function runFrames(n) {
  for (let i = 0; i < n; i++) {
    const cb = rafCbs.shift();
    if (!cb) break;
    perfNow += 16.7;
    cb(perfNow);
  }
}

(async () => {
  require("./js/game.js");
  await new Promise(r => setTimeout(r, 150)); // boot() abwarten (fetch-Promises)
  ok(!!global.SAUNA_SIM, "SAUNA_SIM nach Boot exponiert");
  ok(consoleErrors.length === 0, "Boot ohne console.error" + (consoleErrors.length ? " -> " + consoleErrors[0] : ""));
  const api = global.SAUNA_SIM;
  ok(api.state.tempo === 60, "tempo=60 aus URL übernommen");
  ok(api.saunaTree.nodes.length === 34 && api.hansTree.byName.HansRoot, "beide Modelle im Boot geparst");

  // Start klicken, dann Frames laufen lassen (je Frame ~1 Spielsekunde)
  elCache["btn-start"].click();
  ok(api.state.running === true, "Start-Button startet den Saunagang");
  runFrames(300); // ~300 s
  ok(api.state.t > 250 && api.state.running, "Timer läuft (t=" + api.state.t.toFixed(1) + "s)");
  ok(Logic.stateAt(api.state.t) === "sitting", "noch sitting bei t≈300s");

  // Tür zu früh klicken -> early, kein Ende
  elCache["btn-door"].click();
  ok(api.state.over === false && api.state.running === true, "Tür vor 15:00 beendet nicht");
  ok(/Noch/.test(elCache["hud-status"].textContent), "Statusmeldung zeigt Restzeit: " + elCache["hud-status"].textContent);

  runFrames(610); // ~910 s gesamt -> done
  ok(api.state.t >= 900 && Logic.stateAt(api.state.t) === "done", "t=" + api.state.t.toFixed(1) + "s -> done");
  elCache["btn-door"].click();
  ok(api.state.over === true && api.state.wins === 1, "Tür nach 15:00 -> gewonnen (wins=1)");

  // Nochmal: bis 16:00 laufen lassen -> verbrannt
  elCache["btn-win-again"].click();
  ok(api.state.t === 0 && api.state.running === true, "Nochmal setzt zurück");
  runFrames(975); // ~975 s > 960
  ok(api.state.over === true && api.state.burns === 1, "länger als 16:00 -> verbrannt (burns=1)");
  ok(Logic.stateAt(api.state.t) === "burned", "Endzustand burned bei t=" + api.state.t.toFixed(1) + "s");

  runFrames(30);
  ok(consoleErrors.length === 0, "keine console.error während der Frames" + (consoleErrors.length ? " -> " + consoleErrors[0] : ""));

  /* ---------- Fallback: fetch schlägt fehl (file://) -> Base64 ---------- */
  require("./js/models-b64.js");
  ok(typeof global.SAUNA_GLB_B64 === "string" && typeof global.HANS_GLB_B64 === "string", "models-b64.js eingebettet");
  const origFetch = global.fetch;
  global.fetch = () => Promise.reject(new TypeError("Failed to fetch"));
  delete require.cache[require.resolve("./js/game.js")];
  require("./js/game.js");
  await new Promise(r => setTimeout(r, 150));
  ok(global.SAUNA_SIM && global.SAUNA_SIM.saunaTree.nodes.length === 34 && global.SAUNA_SIM.hansTree.byName.HansRoot,
     "Base64-Fallback lädt beide GLBs (file://-Szenario)");
  global.fetch = origFetch;
  console.error = origErr;

  /* ---------- Ergebnis ---------- */
  console.log(failures === 0 ? "\nALLES BESTANDEN 🎉" : "\n" + failures + " FEHLER ❌");
  process.exit(failures === 0 ? 0 : 1);
})().catch(e => { console.error = origErr; console.error(e); process.exit(1); });
