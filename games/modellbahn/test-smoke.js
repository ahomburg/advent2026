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

/* AudioContext-Mock: alle WebAudio-Parameter als no-ops – damit läuft der
   komplette Dampf-Sound-Pfad (Tschuffs, schuuuu, Pfeife, Roll-Brummen) im Test. */
const audioParam = () => ({
  value: 0,
  setValueAtTime() {}, linearRampToValueAtTime() {},
  exponentialRampToValueAtTime() {}, setTargetAtTime() {},
});
const audioNode = () => {
  const n = { connect() { return n; }, start() {}, stop() {}, loop: false, buffer: null, type: "" };
  return n;
};
class MockAudioContext {
  constructor() { this.currentTime = 0; this.state = "running"; this.sampleRate = 44100; this.destination = { connect() {} }; }
  resume() {}
  createGain() { return Object.assign(audioNode(), { gain: audioParam() }); }
  createOscillator() { return Object.assign(audioNode(), { frequency: audioParam() }); }
  createBiquadFilter() { return Object.assign(audioNode(), { frequency: audioParam(), Q: audioParam() }); }
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
  createBufferSource() { return audioNode(); }
}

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
  AudioContext: MockAudioContext,
  webkitAudioContext: undefined,
  requestAnimationFrame: cb => { rafCb = cb; return 1; },
};
global.AudioContext = MockAudioContext;   // für das typeof-Check in game.js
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
const W = (r) => ({ t: "W", r });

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

/* ---------- Szenario 4: Oval mit Weiche + Stumpfgleis ---------- */
G.reset();
G.place(1, 1, C(1)); G.place(4, 1, C(2)); G.place(4, 4, C(3)); G.place(1, 4, C(0));
G.place(2, 1, S(1)); G.place(2, 4, S(1)); G.place(3, 4, S(1));
G.place(1, 2, S(0)); G.place(1, 3, S(0)); G.place(4, 2, S(0)); G.place(4, 3, S(0));
G.place(3, 1, W(0));   // Weiche auf der Oval-Oberkante: Gerade W–O, Abzweig nach Nord
G.place(3, 0, C(1));   // Stumpfgleis nach Norden (totes Ende)
assert(G.railsCount() === 13, "Oval mit Weiche + Stumpfgleis: 13 Schienen");
assert(G.switchPos(3, 1) === "straight", "Weiche startet auf geradeaus");
if (!G.loopClosed())
  throw new Error("Oval durch Weiche (geradeaus) wird nicht als geschlossen erkannt");
console.log("ok – Oval durch Weiche geschlossen, Stumpfgleis darf zusätzlich liegen");
const l4 = P.loop;
assert(Math.abs(l4.total - (8 * 3.0 + 4 * Math.PI * 1.5 / 2)) < 0.15, "Oval-Länge ≈ 33,4 m");
assert(Math.abs(l4.cgx - 3) < 0.01 && Math.abs(l4.cgy - 3) < 0.01, "Oval um den Christbaum zentriert");

/* Weichenstellung in der Planung wechseln */
assert(G.toggle(3, 1), "Weiche in 2D umstellen");
assert(G.switchPos(3, 1) === "branch", "Weiche steht auf Abzweig");
assert(!G.loopClosed(), "Abzweig ins Stumpfgleis: Runde offen");
assert(els["btn-play"].disabled, "Play gesperrt bei offener Runde");
assert(G.route(3, 1, 3) === null, "Normale Weiche: aus Westen befahrbar nur geradeaus (Abzweig sperrt)");
assert(G.toggle(3, 1), "Weiche zurückstellen");
assert(G.loopClosed(), "Runde wieder geschlossen");
assert(G.route(3, 1, 3).seq[0].exit === 1, "Normale Weiche geradeaus: von West nach Ost");

/* ---------- Szenario 5: 3D – Weiche aufs Stumpfgleis: Zug fährt nach und hält ---------- */
/* Zweite Weiche in die Unterkante: Gerade O–W, Abzweig nach Süd (ins Leere) */
G.remove(3, 4);
G.place(3, 4, W(2));
assert(G.switchPos(3, 4) === "straight", "Weiche unten startet auf geradeaus");
els["btn-play"].click();
frame(0.016);
assert(G.state.mode === "ride", "3D-Fahrt läuft");
assert(G.toggle3d(3, 1) === true, "3D-Weiche auf Abzweig umgestellt (bleibt gestellt!)");
assert(G.switchPos(3, 1) === "branch", "Weiche steht auf Abzweig – kein automatisches Zurückklappen mehr");
assert(G.ride.loop.closed === false, "Runde offen – Zug fährt die offene Strecke Richtung Stumpfgleis");
assert(G.stopped() === false, "Zug rollt noch");
const p0 = G.posAt();
for (let i = 0; i < 240; i++) frame(1 / 60);
const p1 = G.posAt();
assert(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 1, "Zug folgt der offenen Strecke");
/* kurz vor das Ende setzen und anhalten lassen */
G.ride.dist = G.ride.loop.total - 0.02;
frame(1 / 60); frame(1 / 60);
assert(G.stopped() === true, "Zug hält am Ende des Stumpfgleises");
const pEnd = G.posAt();
for (let i = 0; i < 60; i++) frame(1 / 60);
const pEnd2 = G.posAt();
assert(Math.hypot(pEnd.x - pEnd2.x, pEnd.z - pEnd2.z) < 1e-9, "Zug bleibt stehen, solange kein Gleis weiterführt");
/* Weiche zurückstellen: Der Zug steckt im Stumpf – er bleibt stehen */
assert(G.toggle3d(3, 1) === true, "Weiche zurück auf geradeaus gestellt");
assert(G.switchPos(3, 1) === "straight", "Weiche steht wieder auf geradeaus");
assert(G.stopped() === true, "Zug im Stumpfgleis: er kommt dort nicht raus und bleibt stehen");

/* ---------- Szenario 6: 3D – unterbrochene Runde: Zug hält und fährt nach Rückstellung weiter ---------- */
els["btn-plan"].click();
frame(0.016);
assert(G.state.mode === "plan", "Zurück in die Planung");
/* Innenkreis um den Christbaum: Zellen (2,2) (3,2) (2,3) (3,3) */
G.place(2, 2, C(1)); G.place(3, 2, C(2)); G.place(2, 3, C(0)); G.place(3, 3, C(3));
assert(G.loopClosed() && Math.abs(P.loop.total - l4.total) < 0.01,
  "Innenkreis dazu – Oval bleibt die aktive Runde");
els["btn-play"].click();
frame(0.016);
assert(G.state.mode === "ride", "3D-Fahrt läuft wieder");
/* Weiche unten auf Abzweig – die Runde reißt auf: der Zug rollt bis zur Kante und hält */
assert(G.toggle3d(3, 4) === true, "Weiche unten auf Abzweig gestellt");
assert(G.switchPos(3, 4) === "branch", "Weiche unten steht auf Abzweig");
assert(G.ride.loop.closed === false, "Runde ist aufgebrochen – offene Strecke");
G.ride.dist = G.ride.loop.total - 0.02;
frame(1 / 60); frame(1 / 60);
assert(G.stopped() === true, "Zug hält, wo das Gleis nicht weiterführt");
const pWait = G.posAt();
/* Weiche zurückstellen → geschlossene Runde → Zug fährt wieder */
assert(G.toggle3d(3, 4) === true, "Weiche unten zurück auf geradeaus");
assert(G.stopped() === false, "Zug nimmt die Fahrt wieder auf");
for (let i = 0; i < 300; i++) frame(1 / 60);
const pGo = G.posAt();
assert(Math.hypot(pGo.x - pWait.x, pGo.z - pWait.z) > 1, "Zug rollt nach der Rückstellung wieder los");
for (let i = 0; i < 2000; i++) frame(1 / 60);
assert(G.round() >= 2, "Zug dreht wieder volle Runden (Runde " + G.round() + ")");
assert(G.state.mode === "ride", "Kein Absturz beim Reroute");
frame(0.016); frame(0.016);

/* ---------- Umbau, Kamera & ESC ---------- */
els["btn-cam"].click();
frame(0.016);
assert(G.ride.cam === "chase", "Zug-Kamera aktiv");
els["btn-cam"].click();
frame(0.016);
assert(G.ride.cam === "drone", "Drohnen-Kamera wieder aktiv");
docKey({ key: "Escape", preventDefault: noop });
frame(0.016);
assert(G.state.mode === "plan", "ESC kehrt zur Planung zurück");
assert(G.remove(3, 0), "Stumpfgleis entfernen");
assert(G.loopClosed(), "Oval bleibt geschlossen");

/* ---------- Kisten-Auswahl per Tasten 1–0 ---------- */
docKey({ key: "7", preventDefault: noop });
assert(P.sel.t === "W" && P.sel.r === 0, "Taste 7 wählt Weiche ↑");
docKey({ key: "0", preventDefault: noop });
assert(P.sel.t === "W" && P.sel.r === 3, "Taste 0 wählt Weiche ←");
docKey({ key: "6", preventDefault: noop });
assert(P.sel.t === "S" && P.sel.r === 0, "Taste 6 wählt Gerade ↕");
docKey({ key: "5", preventDefault: noop });
assert(P.sel.t === "S" && P.sel.r === 1, "Taste 5 wählt Gerade ↔");
docKey({ key: "3", preventDefault: noop });
assert(P.sel.t === "C" && P.sel.r === 2, "Taste 3 wählt Kurve SW");
docKey({ key: "1", preventDefault: noop });
assert(P.sel.t === "C" && P.sel.r === 0, "Taste 1 wählt Kurve NO");

/* ---------- Szenario 7: Gegen-Weichen – Abzweig in die andere Fahrtrichtung ---------- */
G.reset();
/* Oval wie Szenario 4, aber oben eine GEGEN-Weiche: gleiche Gerade ↔, gleicher
   Abzweig nach Nord – der Bogen liegt aber in der Nordwest- statt Nordost-Ecke,
   damit der Abzweig aus Westen (Fahrtrichtung Ost) befahrbar ist. */
G.place(1, 1, C(1)); G.place(4, 1, C(2)); G.place(4, 4, C(3)); G.place(1, 4, C(0));
G.place(2, 1, S(1)); G.place(2, 4, S(1)); G.place(3, 4, S(1));
G.place(1, 2, S(0)); G.place(1, 3, S(0)); G.place(4, 2, S(0)); G.place(4, 3, S(0));
G.place(3, 1, { t: "W", r: 0, flip: true });   // Gegen-Weiche ↖ auf der Oval-Oberkante
G.place(3, 0, C(1));                          // Stumpfgleis nach Norden
assert(G.switchPos(3, 1) === "straight", "Gegen-Weiche startet auf geradeaus");
if (!G.loopClosed())
  throw new Error("Oval durch Gegen-Weiche (geradeaus) wird nicht als geschlossen erkannt");
console.log("ok – Oval durch Gegen-Weiche geschlossen (geradeaus identisch zur normalen Weiche)");

assert(G.toggle(3, 1), "Gegen-Weiche auf Abzweig stellen");
assert(!G.loopClosed(), "Gegen-Weiche aufs Stumpfgleis: Runde offen");
const gRoute = G.route(3, 1, 3);   // von Westen in die Gegen-Weiche
assert(gRoute && gRoute.seq.length === 2, "Gegen-Weiche aus Westen befahrbar: Abzweig + Stumpfgleis");
assert(gRoute.seq[0].exit === 0, "Abzweig führt nach Nord");
assert(gRoute.seq[1].rail.x === 3 && gRoute.seq[1].rail.y === 0 && gRoute.seq[1].exit === 1,
  "Route läuft ins Stumpfgleis und endet nach Ost");
const arcMid = gRoute.pts.some(p => Math.hypot(p.gx - 3.3536, p.gy - 1.3536) < 0.03);
assert(arcMid, "Abzweig-Bogen liegt in der Nordwest-Ecke (gespiegelte Geometrie)");
assert(!gRoute.pts.some(p => Math.abs(p.gy - 1.5) < 1e-6 && p.gx > 3 && p.gx < 4),
  "Auf Abzweig führt keine Gerade durch die Zelle – nur der Spiegelbogen");
assert(G.toggle(3, 1), "Gegen-Weiche zurück auf geradeaus");
assert(G.loopClosed(), "Zurück auf geradeaus: Runde wieder geschlossen");
assert(G.route(3, 1, 3).seq[0].exit === 1, "Gegen-Weiche geradeaus: von West nach Ost");

/* 3D: Gegen-Weiche umstellen – der Zug (aus Ost kommend) hält VOR der Weiche,
   denn der Abzweig ist nur noch aus West befahrbar; zurückgestellt fährt er weiter. */
els["btn-play"].click();
frame(0.016);
assert(G.state.mode === "ride", "3D-Fahrt mit Gegen-Weiche läuft");
assert(G.toggle3d(3, 1) === true, "Gegen-Weiche in 3D auf Abzweig umgestellt");
assert(G.switchPos(3, 1) === "branch", "Gegen-Weiche bleibt auf Abzweig gestellt");
assert(G.ride.loop.closed === false, "Runde aufgebrochen – offene Strecke bis vor die Weiche");
G.ride.dist = G.ride.loop.total - 0.02;
frame(1 / 60); frame(1 / 60);
assert(G.stopped() === true, "Aus Ost kommend hält der Zug vor der Weiche – Abzweig nur aus West befahrbar");
const pW = G.posAt();
assert(G.toggle3d(3, 1) === true, "Gegen-Weiche zurück auf geradeaus");
assert(G.stopped() === false, "Weiche wieder geradeaus: Zug nimmt die Fahrt wieder auf");
for (let i = 0; i < 2000; i++) frame(1 / 60);
const pG2 = G.posAt();
assert(Math.hypot(pG2.x - pW.x, pG2.z - pW.z) > 1, "Zug rollt nach der Rückstellung wieder los");
assert(G.round() >= 2, "Zug dreht wieder volle Runden (Runde " + G.round() + ")");
els["btn-plan"].click();
frame(0.016);
assert(G.state.mode === "plan", "Zurück in die Planung");

/* Kisten-Auswahl: Gegen-Weichen per Tasten Q–R */
docKey({ key: "q", preventDefault: noop });
assert(P.sel.t === "W" && P.sel.r === 0 && P.sel.flip === true, "Taste Q wählt Gegen-Weiche ↖");
docKey({ key: "W", preventDefault: noop });
assert(P.sel.t === "W" && P.sel.r === 1 && P.sel.flip === true, "Taste W wählt Gegen-Weiche ↗");
docKey({ key: "e", preventDefault: noop });
assert(P.sel.t === "W" && P.sel.r === 2 && P.sel.flip === true, "Taste E wählt Gegen-Weiche ↘");
docKey({ key: "r", preventDefault: noop });
assert(P.sel.t === "W" && P.sel.r === 3 && P.sel.flip === true, "Taste R wählt Gegen-Weiche ↙");
docKey({ key: "0", preventDefault: noop });
assert(P.sel.t === "W" && P.sel.r === 3 && !P.sel.flip, "Taste 0 wählt weiterhin die normale Weiche ←");

/* ---------- Szenario 8: Dampf-Sound – tuff tuff & schuuuu (AudioContext-Mock) ---------- */
els["btn-play"].click();
frame(0.016);
assert(G.state.mode === "ride", "3D-Fahrt für den Sound-Test läuft");
assert(G.audio.ctx && G.audio.on, "Audio-Kontext läuft, Ton an");
const ivS = G.chuffInterval();
assert(ivS > 0.2 && ivS < 0.62,
  "Tschuff-Takt folgt dem Fahrtempo (" + ivS.toFixed(2) + " s bei Tempo " + G.ride.speed.toFixed(2) + ")");
/* „Audio-Uhr“ vergehen lassen – Tschuffs müssen laufend geplant werden */
const c0 = G.audio.chuffs;
G.audio.ctx.currentTime += 3;
frame(0.016); frame(0.016);
assert(G.audio.chuffs > c0, "Tschuffs laufen im Takt (tuff tuff): " + (G.audio.chuffs - c0) + " neue geplant");
/* Halt: Takt pausiert, der Brems-Dampfstoß (schuuuu) darf nicht werfen */
G.ride.stopped = true;
const cS = G.audio.chuffs;
G.audio.ctx.currentTime += 3;
frame(0.016); frame(0.016);
assert(G.audio.chuffs === cS, "Halt = Takt pausiert, keine Tschuffs mehr");
G.ride.stopped = false;
/* Ton stumm schalten und wieder an */
els["btn-sound"].click();
assert(G.audio.on === false && els["btn-sound"].textContent === "🔇 Stumm", "Ton aus (Stumm)");
G.audio.ctx.currentTime += 2;
frame(0.016);
els["btn-sound"].click();
assert(G.audio.on === true && els["btn-sound"].textContent === "🔊 Ton", "Ton wieder an");
docKey({ key: "Escape", preventDefault: noop });
frame(0.016);
assert(G.state.mode === "plan", "Sound-Test: zurück in die Planung");

/* ---------- Szenario 9: Fahrstand – Zugpfeife & Drehrad (Fahrregler) ---------- */
els["btn-play"].click();
frame(0.016);
assert(G.state.mode === "ride", "3D-Fahrt für den Fahrstand-Test läuft");
/* Pfeifen-Button (und Taste P) */
const w0 = G.audio.whistles;
els["btn-whistle"].click();
assert(G.audio.whistles === w0 + 1, "Pfeifen-Button betätigt die Zugpfeife");
docKey({ key: "p", preventDefault: noop });
assert(G.audio.whistles === w0 + 2, "Taste P pfeift ebenfalls");
/* Drehrad: manuelles Tempo */
assert(G.ride.manual === false, "Start im Auto-Fahrer-Modus");
G.throttle(2.2);
assert(G.ride.manual === true, "Drehrad stellt auf manuellen Fahrmodus um");
for (let i = 0; i < 240; i++) frame(1 / 60);
assert(G.ride.speed > 2.0, "Zug beschleunigt aufs Handtempo (ist " + G.ride.speed.toFixed(2) + " m/s)");
assert(els["hud-speed"].textContent.indexOf(String(Math.round(G.ride.speed * 22))) >= 0,
  "km/h-Anzeige im HUD folgt dem Tempo (" + els["hud-speed"].textContent + ")");
assert(els["throttle-readout"].textContent.indexOf("km/h") >= 0,
  "Drehrad-Anzeige zeigt Tempo (" + els["throttle-readout"].textContent + ")");
/* Runter auf 0: Zug rollt aus, Takt pausiert */
G.throttle(0);
for (let i = 0; i < 240; i++) frame(1 / 60);
assert(G.ride.speed < 0.15, "Drehrad auf Stopp: Zug rollt aus (ist " + G.ride.speed.toFixed(2) + " m/s)");
const cStill = G.audio.chuffs;
G.audio.ctx.currentTime += 2;
frame(0.016); frame(0.016);
assert(G.audio.chuffs === cStill, "Stehender Zug tschufft nicht");
/* Doppelklick-Logik: Auto-Fahrer übernimmt wieder */
G.autoThrottle();
assert(G.ride.manual === false, "Auto-Fahrer ist wieder am Regler");
for (let i = 0; i < 240; i++) frame(1 / 60);
assert(G.ride.speed > 0.8 && G.ride.speed <= 1.5, "Tempo kehrt zum Auto-Takt zurück (ist " + G.ride.speed.toFixed(2) + " m/s)");
docKey({ key: "Escape", preventDefault: noop });
frame(0.016);
assert(G.state.mode === "plan", "Fahrstand-Test: zurück in die Planung");

/* ---------- Szenario 10: Teilen – Anlage als Code (Matrix → String) ---------- */
G.reset();
assert(G.encode() === ["000000", "000000", "000000", "000000", "000000", "000000"].join("|"),
  "Leeres Brett → 6 Zeilen à 6 Nullen, mit | getrennt");
/* Oval mit Weiche auf Abzweig + Stumpfgleis – alles muss im Code landen */
G.place(1, 1, C(1)); G.place(4, 1, C(2)); G.place(4, 4, C(3)); G.place(1, 4, C(0));
G.place(2, 1, S(1)); G.place(2, 4, S(1)); G.place(3, 4, S(1));
G.place(1, 2, S(0)); G.place(1, 3, S(0)); G.place(4, 2, S(0)); G.place(4, 3, S(0));
G.place(3, 1, W(0));   // Weiche auf der Oval-Oberkante
G.toggle(3, 1);        // auf Abzweig – die Stellung muss erhalten bleiben
const code10 = G.encode();
const plain10 = code10.replace(/\|/g, "");
assert(code10 === "000000|025f30|060060|060060|015540|000000",
  "Code zeilenweise lesbar: 6 Zeilen à 6 Zeichen, mit | getrennt");
assert(/^[0-9a-z|]+$/.test(code10), "Code besteht nur aus Ziffern, a,b,c … und |");
assert(plain10[7] === "2", "Feld (1,1) = Kurve SO → Ziffer 2");
assert(plain10[9] === "f", "Feld (3,1) = Weiche ↑ auf Abzweig → Buchstabe f (Ziffern reichen nicht)");
assert(plain10.indexOf("0") >= 0, "Leere Felder bleiben 0 im Code");
G.reset();
assert(G.railsCount() === 0, "Brett leergefegt");
assert(G.decode(code10) === true, "Code lädt die Anlage zurück aufs Brett");
assert(G.decode(plain10) === true, "Code ohne | Trenner wird auch akzeptiert");
assert(G.railsCount() === 12, "12 Schienen wiederhergestellt");
assert(G.switchPos(3, 1) === "branch", "Weichenstellung (Abzweig) im Code erhalten");
assert(G.encode() === code10, "Round-Trip: erneut encodieren ergibt denselben Code");
assert(!G.loopClosed(), "Runde offen wie im Original (Weiche auf Abzweig)");
assert(G.toggle(3, 1) && G.loopClosed(), "Weiche zurückgestellt – geladene Anlage ist fahrklar");
/* Zeilenumbrüche/Leerzeichen im Code werden ignoriert */
assert(G.decode(code10.slice(0, 20) + "\n" + code10.slice(20) + " ") === true,
  "Code mit Leerzeichen/Zeilenumbrüchen wird akzeptiert");
assert(G.encode() === code10, "Bereinigter Code ergibt dieselbe Anlage");
/* Gegen-Weiche (flip) im Code */
assert(G.decode("b00000|000000|000000|000000|000000|000000") === true,
  "Einzelne Gegen-Weiche aus Code geladen");
const flipRail = P.rails.get("0,0");
assert(flipRail && flipRail.flip === true, "Gegen-Weiche (flip) bleibt im Code erhalten");
assert(G.encode()[0] === "b", "Gegen-Weiche → Buchstabe b");
/* Ungültige Codes werden abgewiesen und ändern nichts */
assert(G.decode("abc") === false, "Zu kurzer Code wird abgelehnt");
assert(G.decode(code10 + "0") === false, "Zu langer Code wird abgelehnt");
assert(G.decode(plain10.slice(0, 35) + "!") === false, "Unbekanntes Zeichen wird abgelehnt");
assert(G.railsCount() === 1, "Ungültige Codes lassen das Brett unangetastet");
/* Teilen-Overlay: Code zeigen, Feedback, laden, Fehlerfall */
els["btn-share"].click();
assert(!els["overlay-share"].classList.contains("hidden"), "Teilen-Overlay öffnet");
assert(els["share-code"].value === G.encode(), "Code-Feld zeigt den Anlagen-Code");
els["btn-share-copy"].click();
assert(els["share-msg"].textContent.length > 0, "Code-Kopieren gibt Feedback");
const url10 = G.shareURL();
assert(decodeURIComponent(url10).indexOf("?bahn=" + G.encode()) >= 0,
  "Teilen-Link trägt die aktuelle Anlage als ?bahn=… ('|' URL-kodiert)");
els["btn-share-link"].click();
assert(els["share-msg"].textContent.length > 0, "Link-Kopieren gibt Feedback");
/* Code ins Feld einfügen und laden */
els["share-code"].value = code10;
els["btn-share-load"].click();
assert(G.railsCount() === 12 && !G.loopClosed(), "Anlage aus dem Eingabefeld geladen (Weiche auf Abzweig)");
assert(els["overlay-share"].classList.contains("hidden"), "Overlay schließt nach dem Laden");
/* Ungültiger Code im Overlay: bleibt offen, Meldung, Anlage unverändert */
els["btn-share"].click();
els["share-code"].value = "kaputt";
els["btn-share-load"].click();
assert(!els["overlay-share"].classList.contains("hidden"), "Ungültiger Code: Overlay bleibt offen");
assert(els["share-msg"].textContent.length > 0, "Fehlermeldung erscheint");
assert(G.railsCount() === 12, "Ungültiger Code im Overlay ändert die Anlage nicht");
els["btn-share-close"].click();
assert(els["overlay-share"].classList.contains("hidden"), "Schließen-Button schließt das Overlay");

console.log("\n✅ Smoke-Test bestanden: Kurven, Gerade, Weichen + Gegen-Weichen (2D + 3D-Reroute), Dampf-Sound, Pfeife & Fahrregler, Kreis/Oval/Ring, Endlos-Kiste, Kameras, Teilen (Anlagen-Code).");
