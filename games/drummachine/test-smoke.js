/* Smoke-Test: Logik und UI-Init ohne Browser ausführen
   Aufruf: node test-smoke.js */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

let fehler = 0;
function pruefe(bedingung, text) {
  if (bedingung) { console.log("  OK  " + text); }
  else { fehler++; console.error("  FEHLER  " + text); }
}

/* ---------- Mini-DOM-Stub ---------- */
function makeClassList() {
  const set = new Set();
  return {
    add: (...c) => c.forEach(x => set.add(x)),
    remove: (...c) => c.forEach(x => set.delete(x)),
    toggle: (c, force) => {
      const an = force === undefined ? !set.has(c) : !!force;
      an ? set.add(c) : set.delete(c);
      return an;
    },
    contains: c => set.has(c)
  };
}

function makeEl(tag) {
  const el = {
    children: [],
    className: "",
    textContent: "",
    type: "",
    value: "",
    style: {},
    listeners: {},
    classList: makeClassList(),
    appendChild(c) { el.children.push(c); return c; },
    addEventListener(ev, fn) { (el.listeners[ev] = el.listeners[ev] || []).push(fn); },
    setAttribute() {},
    click() { (el.listeners.click || []).forEach(fn => fn.call(el)); },
    druecken() { (el.listeners.pointerdown || []).forEach(fn => fn.call(el)); }
  };
  Object.defineProperty(el, "tagName", { value: (tag || "DIV").toUpperCase() });
  let inner = "";
  Object.defineProperty(el, "innerHTML", {
    get: () => inner,
    set: v => { inner = v; if (v === "") el.children = []; }
  });
  return el;
}

const els = {};
const documentStub = {
  getElementById: id => { if (!els[id]) { els[id] = makeEl("div"); } return els[id]; },
  createElement: tag => makeEl(tag),
  addEventListener() {}
};

const sandbox = {
  document: documentStub,
  Math, Array, Date, JSON, parseInt, parseFloat, isNaN,
  console,
  setInterval: () => 1,
  clearInterval: () => {},
  setTimeout: () => 1,
  clearTimeout: () => {}
};
/* localStorage bewusst NICHT definieren – der Code muss ohne weiterlaufen */

/* ---------- Script aus index.html laden ---------- */
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const m = html.match(/<script>([\s\S]*?)<\/script>/);
pruefe(!!m, "index.html enthält ein Inline-Script");

const ctx = vm.createContext(sandbox);
vm.runInContext(m[1], ctx, { filename: "beatcamper-inline.js" });

const api = vm.runInContext(`({
  PADS, SCHRITTE, PRESETS,
  schrittAusAnteil, umschalten, setzeSchritt, waehleBeat, leereBeat,
  kopiereBeat, ketteWeiter, ladePreset, setzeBpm,
  schlagPad, starteLoop, stoppeLoop, toggleAufnahme, toggleKette,
  getBeats: () => beats.map(b => b.map(z => z.slice())),
  getBeat: () => aktiverBeat,
  getBpm: () => bpm,
  getSpielend: () => spielend,
  getAufnahme: () => aufnahme,
  getKette: () => kette,
  render, schrittMarkieren,
  getPads: () => padEls,
  getZellen: () => zellen,
  setAufnahme: (v) => { aufnahme = v; },
  setSpielend: (v) => { spielend = v; }
})`, ctx);

function rasterLeer(b) {
  return b.every(zeile => zeile.every(w => w === 0));
}
function anzahlSchlaege(b) {
  return b.reduce((summe, zeile) => summe + zeile.reduce((a, w) => a + w, 0), 0);
}

/* ---------- 1) Startzustand ---------- */
console.log("Startzustand:");
pruefe(api.PADS.length === 8, "genau 8 Pads definiert");
pruefe(api.SCHRITTE === 16, "Loop hat 16 Schritte");
pruefe(api.getPads().length === 8, "UI rendert 8 Pad-Buttons");
pruefe(api.getZellen().length === 8 && api.getZellen().every(z => z.length === 16),
  "Raster rendert 8 Zeilen à 16 Zellen");
pruefe(api.getBeats().length === 4, "4 Beat-Slots vorhanden");
pruefe(api.getBeats().every(rasterLeer), "startet mit 4 leeren Beats");
pruefe(els["beat-buttons"].children.length === 4, "Beat-Slot-Buttons werden gebaut");

/* ---------- 2) Raster-Klicks ---------- */
console.log("Raster-Klicks:");
const zelle00 = api.getZellen()[0][0];
zelle00.click();
pruefe(api.getBeats()[0][0][0] === 1, "Klick setzt den Schritt im Raster");
pruefe(zelle00.classList.contains("an"), "Zelle zeigt sich als aktiv");
zelle00.click();
pruefe(api.getBeats()[0][0][0] === 0, "zweiter Klick nimmt den Schritt raus");
pruefe(!zelle00.classList.contains("an"), "Zelle zeigt sich als inaktiv");
pruefe(api.umschalten(0, 2, 7) === true && api.getBeats()[0][2][7] === 1,
  "umschalten() arbeitet pad- und schrittgenau");
pruefe(api.umschalten(0, 8, 3) === false, "ungültiges Pad wird abgelehnt");
pruefe(api.umschalten(0, 0, 16) === false, "ungültiger Schritt wird abgelehnt");
pruefe(api.umschalten(9, 0, 0) === false, "ungültiger Beat wird abgelehnt");

/* ---------- 3) Quantisierung ---------- */
console.log("Quantisierung (schrittAusAnteil):");
pruefe(api.schrittAusAnteil(0) === 0, "Loop-Start → Schritt 0");
pruefe(api.schrittAusAnteil(0.51) === 8, "Loop-Mitte (0.51) → Schritt 8");
pruefe(api.schrittAusAnteil(0.125) === 2, "0.125 → Schritt 2");
pruefe(api.schrittAusAnteil(0.99) === 0, "kurz vor Loop-Ende (0.99) → Schritt 0 (nächster Takt)");
pruefe(api.schrittAusAnteil(1.5) === 8, "Anteil > 1 wird umgerechnet (1.5 → 0.5)");
pruefe(api.schrittAusAnteil(-0.01) === 0, "negative Anteile sind erlaubt");

/* ---------- 4) Live-Aufnahme in den Loop ---------- */
console.log("Live-Aufnahme:");
api.starteLoop();
pruefe(api.getSpielend() === true, "Start schaltet den Loop an (auch ohne Audio-Engine)");
api.toggleAufnahme();
pruefe(api.getAufnahme() === true, "Aufnahme-Modus geht an");
api.schlagPad(0, 0.51);
pruefe(api.getBeats()[0][0][8] === 1, "Kick-Hit bei 0.51 landet gerastert in Schritt 8");
api.schlagPad(1, 0.125);
pruefe(api.getBeats()[0][1][2] === 1, "Snare-Hit bei 0.125 landet in Schritt 2");
pruefe(api.getZellen()[0][8].classList.contains("an"), "aufgenommener Schritt leuchtet im Raster");
api.toggleAufnahme();
pruefe(api.getAufnahme() === false, "Aufnahme-Modus geht aus");
api.schlagPad(2, 0.25);
pruefe(api.getBeats()[0][2][4] === 0, "ohne Aufnahme verändert ein Pad-Hit den Beat nicht");
api.toggleAufnahme();
api.stoppeLoop();
api.schlagPad(4, 0.5);
pruefe(api.getBeats()[0][4][8] === 0, "ohne laufenden Loop wird ebenfalls nicht aufgenommen");
pruefe(api.getSpielend() === false, "Stop schaltet den Loop aus");

/* ---------- 5) Verschiedene Beats in 4 Slots ---------- */
console.log("Beat-Slots:");
/* Beat 1 wurde oben bespielt – Beat 2 getrennt aufnehmen */
api.waehleBeat(1);
pruefe(api.getBeat() === 1, "Beat 2 lässt sich auswählen");
pruefe(api.getZellen()[0][8].classList.contains("an") === false,
  "Raster zeigt den Inhalt des gewählten Beats");
api.setAufnahme(true); api.setSpielend(true);
api.schlagPad(6, 0);
api.schlagPad(6, 0.5);
pruefe(api.getBeats()[1][6][0] === 1 && api.getBeats()[1][6][8] === 1,
  "Beat 2 nimmt eigene Hits auf");
pruefe(api.getBeats()[0][6][0] === 0 && api.getBeats()[0][0][8] === 1,
  "Beat 1 bleibt unberührt – beide Beats sind verschieden");
api.setAufnahme(false); api.setSpielend(false);

/* Duplizieren: Beat 2 → Beat 3 */
const beat2 = api.getBeats()[1];
api.waehleBeat(1);
api.kopiereBeat();
pruefe(api.getBeat() === 2, "Duplizieren wählt den Ziel-Slot (Beat 3)");
pruefe(JSON.stringify(api.getBeats()[2]) === JSON.stringify(beat2),
  "Beat 3 ist eine Kopie von Beat 2");

/* Leeren */
api.leereBeat();
pruefe(rasterLeer(api.getBeats()[2]), "Leeren macht den aktiven Beat leer");
pruefe(!rasterLeer(api.getBeats()[1]), "andere Beats bleiben erhalten");

/* Slot-Buttons (dynamisch gebaut → echte Kinder des Containers) */
const beatButtons = els["beat-buttons"].children;
beatButtons[0].click();
pruefe(api.getBeat() === 0, "Beat-Button wählt den Slot");
els["btn-clear"].click();
pruefe(rasterLeer(api.getBeats()[0]), "Leeren-Button leert den aktiven Beat");
els["btn-copy"].click();
pruefe(api.getBeat() === 1, "Duplizieren-Button kopiert in den nächsten Slot");

/* ---------- 6) Ketten-Modus ---------- */
console.log("Ketten-Modus:");
api.waehleBeat(3);
pruefe(api.toggleKette() === true, "Kette lässt sich einschalten");
pruefe(api.ketteWeiter() === 0, "nach Beat 4 kommt Beat 1");
pruefe(api.ketteWeiter() === 1 && api.ketteWeiter() === 2 && api.ketteWeiter() === 3,
  "Kette läuft zyklisch durch alle 4 Beats");
pruefe(api.toggleKette() === false, "Kette lässt sich ausschalten");

/* ---------- 7) Presets ---------- */
console.log("Presets:");
api.waehleBeat(0);
pruefe(api.ladePreset(1) === true, "Preset 'Camper-Disco' lässt sich laden");
const disco = api.getBeats()[0];
pruefe(disco[0][0] === 1 && disco[0][4] === 1 && disco[0][8] === 1 && disco[0][12] === 1,
  "Disco: Kick auf allen Vierteln");
pruefe(disco[1][4] === 1 && disco[1][12] === 1, "Disco: Snare auf 2 und 4");
pruefe(disco[3][0] === 1 && disco[3][2] === 1, "Disco: Hi-Hat spielt 16tel");
pruefe(disco[7][0] === 1 && disco[7][3] === 0, "Disco: Crash nur am Anfang");
pruefe(anzahlSchlaege(disco) > 10, "Preset ist ein voller Beat");
pruefe(api.ladePreset(0) === true, "Preset 'Lagerfeuer' lässt sich laden");
pruefe(anzahlSchlaege(api.getBeats()[0]) < anzahlSchlaege(disco),
  "Lagerfeuer-Beat ist entspannter als Disco");
pruefe(api.ladePreset(99) === false, "ungültiges Preset wird abgelehnt");

/* ---------- 8) Tempo ---------- */
console.log("Tempo:");
pruefe(api.setzeBpm(120) === 120, "Tempo 120 wird übernommen");
pruefe(api.setzeBpm(999) === 180, "Tempo wird auf 180 begrenzt");
pruefe(api.setzeBpm(5) === 60, "Tempo wird auf mindestens 60 begrenzt");
pruefe(els["bpm-wert"] !== undefined, "BPM-Anzeige existiert");
pruefe(typeof api.setzeBpm(100) === "number", "Tempo-Regler-Logik läuft ohne Audio-Engine");

/* ---------- 9) Transport-Buttons ---------- */
console.log("Transport-Buttons:");
els["btn-start"].click();
pruefe(api.getSpielend() === true, "Start-Button startet den Loop");
els["btn-start"].click();
pruefe(api.getSpielend() === false, "Start-Button stoppt den Loop erneut");
els["btn-rec"].click();
pruefe(api.getAufnahme() === true, "Aufnahme-Button schaltet die Aufnahme an");
els["btn-rec"].click();
pruefe(api.getAufnahme() === false, "Aufnahme-Button schaltet die Aufnahme aus");
els["btn-kette"].click();
pruefe(api.getKette() === true, "Kette-Button schaltet den Ketten-Modus an");
els["btn-kette"].click();
pruefe(api.getKette() === false, "Kette-Button schaltet den Ketten-Modus aus");

/* Pads per „Tastendruck“ (pointerdown) */
api.setAufnahme(true); api.setSpielend(true);
api.getPads()[5].druecken();
pruefe(api.getBeats()[0][5][0] === 1, "Pad-Klick spielt und nimmt den Hit auf");
api.setAufnahme(false); api.setSpielend(false);

/* ---------- Ergebnis ---------- */
console.log(fehler === 0 ? "\nAlle Tests bestanden ✅" : "\n" + fehler + " Test(s) fehlgeschlagen ❌");
process.exit(fehler === 0 ? 0 : 1);
