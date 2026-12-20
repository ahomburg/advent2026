/* Smoke-Test: game.js ohne Browser ausführen (nur RacletteLogic, Teil 1).
   Testet: Runde/Timer, Pfännchen-Wahl, Zutaten-Limits, Bräun-Zonen,
   Servieren/Punkte, Angebrannt, Rating. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const code = fs.readFileSync(path.join(__dirname, "js", "game.js"), "utf8");
const sandbox = { console, Math, JSON };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(code, sandbox, { filename: "game.js" });

const { RacletteLogic, RACLETTE_CFG } = sandbox.RacletteSim;
if (!RacletteLogic) { console.error("FEHLER: RacletteSim nicht exportiert"); process.exit(1); }

const C = RACLETTE_CFG;
let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log("  PASS  " + name); }
  else { failed++; console.log("  FAIL  " + name + (extra ? " -> " + extra : "")); }
}
function adv(l, seconds, step) {
  step = step || 0.1;
  for (let t = 0; t < seconds; t += step) l.update(step);
}
function cookTo(l, target) {           // Pfännchen 0 (auf dem Grill) auf cook-Level bringen
  const rate = 100 / C.COOK_TIME;
  adv(l, (target - l.pans[0].cook) / rate);
}
function fillAndPlace(l, i, ing) {     // Pfännchen i wählen, Käse (+Belag) rein, auf den Grill
  l.panClick(i); l.addIngredient("cheese");
  if (ing) l.addIngredient(ing);
  l.deviceClick();
}

console.log("Raclette-Simulator – Logik-Smoke-Test\n");

/* 1) Basis: Start, Timer, Rundenende */
{
  const l = new RacletteLogic();
  l.start();
  check("start -> playing", l.state === "playing");
  adv(l, C.ROUND_TIME + 1);
  check("nach 90 s Runde vorbei", l.state === "over");
  check("over-Event", l.events.some(e => e.type === "over"));
}

/* 2) Ohne Pfännchen-Wahl keine Zutat */
{
  const l = new RacletteLogic();
  l.start();
  l.addIngredient("cheese");
  check("Zutat ohne Pfännchen abgelehnt", l.pans.every(p => !p.cheese));
  check("needPan-Event", l.events.some(e => e.type === "needPan"));
}

/* 3) Perfekter Raclette: Käse rein, AUF DEN GRILL, bis cook ~80, servieren = 5 Punkte */
{
  const l = new RacletteLogic();
  l.start();
  l.panClick(0);                       // Pfännchen 0 wählen
  check("Pfännchen gewählt", l.selected === 0);
  l.addIngredient("cheese");
  check("Käse im Pfännchen", l.pans[0].cheese === true);
  check("Käse-Vorrat 8 -> 7", l.ingredients.find(i => i.id === "cheese").count === 7);
  adv(l, 2);
  check("ohne Grill gart nichts", l.pans[0].cook === 0, l.pans[0].cook);
  l.deviceClick();                     // auf das Gerät stellen
  check("Pfännchen auf dem Grill", l.pans[0].placed === true && l.pans[0].slot === 0);
  check("place-Event", l.events.some(e => e.type === "place"));
  check("nach dem Stellen nichts mehr gewählt", l.selected === null);
  cookTo(l, 80);
  check("cook ~80", Math.abs(l.pans[0].cook - 80) < 2, l.pans[0].cook);
  l.panClick(0);                       // servieren
  check("perfekt serviert: +5", l.score === 5, l.score);
  check("served=1, perfect=1", l.served === 1 && l.perfect === 1);
  check("Pfännchen leer & wieder auf dem Tisch",
    l.pans[0].cheese === false && l.pans[0].cook === 0 && l.pans[0].placed === false);
  check("Grill-Platz wieder frei", l.slots.every(s => s === null));
}

/* 4) Zonen: gut (40-70) / perfekt (70-95) / zu dunkel (95-115) – alles auf dem Grill */
{
  const l = new RacletteLogic();
  l.start();
  fillAndPlace(l, 1);                  // Pfännchen 1 mit Käse auf den Grill
  adv(l, 55 / (100 / C.COOK_TIME));    // gart nur das Pfännchen AUF dem Grill
  l.panClick(1);
  check("gut = 3 Punkte", l.score === 3, l.score);
  fillAndPlace(l, 2);
  adv(l, (80 - l.pans[2].cook) / (100 / C.COOK_TIME));
  l.panClick(2);
  check("perfekt = 5 Punkte", l.score === 8, l.score);
  fillAndPlace(l, 3);
  adv(l, (100 - l.pans[3].cook) / (100 / C.COOK_TIME));
  l.panClick(3);
  check("zu dunkel = 0 Punkte", l.score === 8, l.score);
}

/* 5) Käse ist Pflicht: ohne Käse nicht auf den Grill, Gerät ohne Auswahl */
{
  const l = new RacletteLogic();
  l.start();
  l.deviceClick();                     // kein Pfännchen gewählt
  check("Gerät ohne Auswahl -> needPan", l.events.some(e => e.type === "needPan"));
  l.panClick(0); l.addIngredient("ham");   // nur Belag, kein Käse
  l.deviceClick();
  check("ohne Käse nicht auf den Grill", l.pans[0].placed === false);
  check("noCheese-Event", l.events.some(e => e.type === "noCheese"));
  l.addIngredient("cheese");
  l.deviceClick();
  check("mit Käse auf den Grill", l.pans[0].placed === true);
  adv(l, 2.4);                        // kurz garen (cook ~20)
  l.panClick(0);                       // cook<40 -> zurück auf den Tisch
  check("zu früh: zurück auf den Tisch", l.pans[0].placed === false && l.pans[0].cheese === true);
  check("takeoff-Event", l.events.some(e => e.type === "takeoff"));
  check("Bräune bleibt beim Runternehmen (~20)", l.pans[0].cook > 15 && l.pans[0].cook < 30, l.pans[0].cook);
  l.panClick(0);                       // neu wählen
  l.deviceClick();                     // geht wieder drauf
  check("wieder auf den Grill stellbar", l.pans[0].placed === true && l.pans[0].slot === 0);
  adv(l, (30 - l.pans[0].cook) / (100 / C.COOK_TIME));   // gart weiter
  check("gart auf dem Grill weiter", l.pans[0].cook >= 29, l.pans[0].cook);
}

/* 5b) Grill hat nur 4 Plätze */
{
  const l = new RacletteLogic();
  l.start();
  for (let i = 0; i < 5; i++) fillAndPlace(l, i);
  check("4 Plätze belegt", l.slots.filter(s => s !== null).length === 4);
  check("5. Pfännchen abgelehnt", l.pans[4].placed === false);
  check("deviceFull-Event", l.events.some(e => e.type === "deviceFull"));
  l.panClick(0);                       // noch roh: zurück auf den Tisch -> Platz frei
  fillAndPlace(l, 5);                  // neues Pfännchen (5 ist noch unverbraucht) auf den Platz
  check("nach Runternehmen wieder Platz", l.pans[5].placed === true);
}

/* 6) Angebrannt: ab BURNT -2 (auf dem Grill), Slot blockiert bis sauber */
{
  const l = new RacletteLogic();
  l.start();
  fillAndPlace(l, 0);
  adv(l, (C.BURNT + 2) / (100 / C.COOK_TIME));
  check("Pfännchen angebrannt", l.pans[0].burnt === true);
  check("-2 Punkte fürs Anbrennen", l.score === -2, l.score);
  check("burntCount=1", l.burntCount === 1);
  check("angebrannt bleibt auf dem Grill (blockiert Platz)", l.pans[0].placed === true);
  l.panClick(0);
  check("Klick auf angebranntes -> sauber & runter vom Grill",
    l.pans[0].burnt === false && l.pans[0].cheese === false && l.pans[0].placed === false);
  check("Platz danach frei", l.slots.every(s => s === null));
}

/* 7) Limits: max 1 Käse, max 2 Beläge, Vorrat begrenzt */
{
  const l = new RacletteLogic();
  l.start();
  l.panClick(0);
  l.addIngredient("cheese");
  l.addIngredient("cheese");           // zweiter Käse abgelehnt
  check("nur 1 Käse pro Pfännchen", l.ingredients.find(i => i.id === "cheese").count === 7);
  l.addIngredient("ham"); l.addIngredient("onion"); l.addIngredient("pickle");
  check("max 2 Beläge", l.pans[0].toppings.length === 2, JSON.stringify(l.pans[0].toppings));
  // Pilz-Vorrat (6) über Pfännchen mit Platz aufbrauchen (max 2 Beläge/Pfännchen)
  let guard = 0;
  while (l.ingredients.find(i => i.id === "mushroom").count > 0 && guard++ < 20) {
    const idx = l.pans.findIndex(p => !p.burnt && p.toppings.length < 2);
    l.panClick(idx);
    l.addIngredient("mushroom");
  }
  check("Pilz-Vorrat max 6", l.ingredients.find(i => i.id === "mushroom").count === 0);
  const totalShrooms = l.pans.reduce((s, p) => s + p.toppings.filter(t => t === "mushroom").length, 0);
  check("alle 6 Pilze in Pfännchen", totalShrooms === 6, totalShrooms);
  const idxEmpty = l.pans.findIndex(p => p.toppings.length === 0);
  l.panClick(idxEmpty);
  l.addIngredient("mushroom");
  check("leere Zutat abgelehnt", l.pans[idxEmpty].toppings.filter(t => t === "mushroom").length === 0);
}

/* 8) Reset */
{
  const l = new RacletteLogic();
  l.start(); l.panClick(0); l.addIngredient("cheese"); l.deviceClick(); adv(l, 5);
  l.reset();
  check("reset: idle, score 0, Pfännchen leer & vom Grill, Vorrat voll",
    l.state === "idle" && l.score === 0 &&
    l.pans.every(p => !p.cheese && !p.placed) && l.slots.every(s => s === null) &&
    l.ingredients.every(i => i.count === 8 || i.count === 6));
}

/* 9) Rating-Grenzen */
{
  const l = new RacletteLogic();
  l.score = 5;  check("5 Punkte = Anfänger", /Anfänger/.test(l.rating()));
  l.score = 20; check("20 Punkte = ok", /ok/.test(l.rating()));
  l.score = 30; check("30 Punkte = Profi", /Profi/.test(l.rating()));
  l.score = 50; check("50 Punkte = Meister", /Meister/.test(l.rating()));
}

/* ============================================================
   TEIL 2 – Browser-Smoke mit DOM/WebGL-Mocks (wie modellbahn):
   game.js komplett ausführen, Frames rendern, per simulierten
   Pointer-Klicks eine komplette Runde spielen.
   ============================================================ */
console.log("\nBrowser-Smoke (gemockt):");

(function browserSmoke() {
  const noop = () => {};
  const ctx2d = () => new Proxy({}, {
    get(t, k) {
      if (k === "createLinearGradient" || k === "createRadialGradient") return () => ({ addColorStop: noop });
      return () => {};
    }, set() { return true; }
  });
  const glMock = new Proxy({}, {
    get(t, k) {
      if (k === "getShaderParameter" || k === "getProgramParameter") return () => true;
      if (k === "getShaderInfoLog" || k === "getProgramInfoLog") return () => "";
      if (k === "getUniformLocation") return () => ({});
      if (k === "getAttribLocation") return () => 1;
      if (k === "createBuffer" || k === "createTexture" || k === "createShader" || k === "createProgram") return () => ({});
      return () => {};
    }, set() { return true; }
  });
  const handlers = {};
  function makeEl(id) {
    return {
      id, style: {}, value: "", textContent: "", innerHTML: "",
      clientWidth: 800, clientHeight: 600, width: 800, height: 600,
      classList: {
        _s: new Set(),
        add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
        toggle(c, f) { if (f === undefined) { this._s.has(c) ? this._s.delete(c) : this._s.add(c); } else if (f) this._s.add(c); else this._s.delete(c); },
        contains(c) { return this._s.has(c); }
      },
      addEventListener(type, fn) { (handlers[id] = handlers[id] || {})[type] = fn; },
      setPointerCapture() {}, focus() {}, appendChild() {},
      getContext(kind) { return kind === "2d" ? ctx2d() : glMock; },
      querySelector() { return makeEl("q" + Math.random()); },
    };
  }
  const els = {};
  let tNow = 0, rafCb = null;
  const sandbox2 = {
    console, Math, JSON, setTimeout, clearTimeout,
    document: {
      getElementById(id) { return els[id] || (els[id] = makeEl(id)); },
      createElement() { return makeEl("c" + Math.random()); },
      querySelector() { return makeEl("qs"); },
    },
    performance: { now: () => tNow },
    requestAnimationFrame: (cb) => { rafCb = cb; },
    localStorage: { getItem: () => null, setItem: noop },
  };
  sandbox2.window = sandbox2;
  sandbox2.window.devicePixelRatio = 1;
  sandbox2.window.addEventListener = noop;
  sandbox2.globalThis = sandbox2;
  vm.createContext(sandbox2);
  vm.runInContext(code, sandbox2, { filename: "game.js" });

  function frames(n, dtMs) {
    for (let i = 0; i < n; i++) { tNow += dtMs; const cb = rafCb; rafCb = null; if (cb) cb(); }
  }
  function click(id) { const h = handlers[id]; if (h && h.click) h.click({}); }
  function canvasClick(x, y) {
    handlers["game"].pointerdown({ clientX: x, clientY: y, pointerId: 1 });
    handlers["game"].pointerup({ clientX: x, clientY: y, pointerId: 1 });
  }

  click("btn-start"); frames(5, 16);
  check("Start blendet HUD ein", !els["hud"].classList.contains("hidden"));
  check("Titel-Overlay zu", els["ovl-title"].classList.contains("hidden"));
  check("Zeit-Anzeige startet bei 90", /90/.test(els["hud-time"].textContent), els["hud-time"].textContent);

  // Pfännchen in der Mitte wählen (projiziert ca. 433,316), dann das Käse-Schälchen
  // (links außen, weiter vorn am Tisch, projiziert ca. 57,356)
  canvasClick(433, 316); frames(1, 0);
  canvasClick(57, 356); frames(1, 0);
  check("Käse landet im ausgewählten Pfännchen",
    /Käse im Pfännchen/.test(els["hud-msg"].textContent), els["hud-msg"].textContent);

  // Gerät anklicken -> gefülltes Pfännchen wandert auf den Grill.
  // Genau die projizierte Geräte-Mitte treffen (Kamera-Standardblick),
  // damit der Klick kein anderes Pfännchen (de)selektiert.
  canvasClick(400, 321); frames(1, 0);
  check("Gerät-Klick stellt Pfännchen auf den Grill",
    /Ab auf den Grill/.test(els["hud-msg"].textContent),
    els["hud-msg"].textContent);

  // ~10 s auf dem Grill garen (cook ~80), dann das Pfännchen dort anklicken = servieren.
  // Es steht auf Grill-Platz 0, Mitte der Steinplatte (projiziert ca. 350,287).
  frames(100, 100);
  canvasClick(350, 287); frames(1, 0);
  check("Servieren gibt Punkte", /⭐ [1-9]/.test(els["hud-score"].textContent),
    els["hud-score"].textContent + " / " + els["hud-msg"].textContent);

  // Runde ablaufen lassen
  frames(950, 100);
  check("End-Overlay sichtbar", !els["ovl-end"].classList.contains("hidden"));
  check("Titel 'Runde vorbei!'", /vorbei/.test(els["end-title"].textContent), els["end-title"].textContent);
  check("End-Text enthält Score", /Punkte/.test(els["end-text"].innerHTML), els["end-text"].innerHTML);

  click("btn-again"); frames(5, 0);
  check("Nochmal: End-Overlay zu, Score 0",
    els["ovl-end"].classList.contains("hidden") && /⭐ 0/.test(els["hud-score"].textContent));
})();

console.log("\n" + passed + " bestanden, " + failed + " fehlgeschlagen");
process.exit(failed ? 1 : 0);
