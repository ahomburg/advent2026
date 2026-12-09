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
    style: {},
    listeners: {},
    classList: makeClassList(),
    appendChild(c) { el.children.push(c); return c; },
    addEventListener(ev, fn) { (el.listeners[ev] = el.listeners[ev] || []).push(fn); },
    click() { (el.listeners.click || []).forEach(fn => fn.call(el)); }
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
  createElement: tag => makeEl(tag)
};

const sandbox = {
  document: documentStub,
  Math, Array, Date,
  console,
  setInterval: () => 1,
  clearInterval: () => {}
};

/* ---------- Script aus index.html laden ---------- */
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const m = html.match(/<script>([\s\S]*?)<\/script>/);
pruefe(!!m, "index.html enthält ein Inline-Script");

const ctx = vm.createContext(sandbox);
vm.runInContext(m[1], ctx, { filename: "schiebepuzzle-inline.js" });

const api = vm.runInContext(`({
  solvedBrett,
  istGeloest,
  verschiebe,
  klickAufFeld,
  pruefeSieg,
  mische,
  render,
  getBrett: () => brett.slice(),
  getState: () => ({ zuege, geloest, nummernAn }),
  setState: (b, z, g) => { brett = b.slice(); zuege = z; geloest = g; }
})`, ctx);

function kacheln() { return els.brett.children; }
function istPermutation(b) {
  const sortiert = b.slice().sort((x, y) => x - y);
  for (let i = 0; i < 16; i++) if (sortiert[i] !== i) return false;
  return true;
}

/* ---------- 1) Startzustand ---------- */
console.log("Startzustand:");
pruefe(istPermutation(api.getBrett()), "Brett ist eine Permutation von 0–15");
pruefe(!api.istGeloest(api.getBrett()), "nach dem Start nicht gelöst (gemischt)");
pruefe(kacheln().length === 16, "Brett rendert 16 Kacheln");
pruefe(kacheln().filter(k => k.className.indexOf("leer") >= 0).length === 1, "genau eine Lücke");
pruefe(kacheln().every(k => k.style.backgroundSize === "400% 400%" || k.className.indexOf("leer") >= 0),
  "alle Kacheln zeigen einen 1/4-Motiv-Ausschnitt");

/* ---------- 2) Mischen: immer lösbar ---------- */
console.log("Mischen:");
let allePermutation = true, nieGeloest = true;
for (let r = 0; r < 50; r++) {
  api.mische();
  const b = api.getBrett();
  if (!istPermutation(b)) allePermutation = false;
  if (api.istGeloest(b)) nieGeloest = false;
  if (api.getState().zuege !== 0) allePermutation = false;
}
pruefe(allePermutation, "50 Mischungen: immer eine gültige Permutation");
pruefe(nieGeloest, "50 Mischungen: nie zufällig gelöst");

/* ---------- 3) Verschiebe-Logik ---------- */
console.log("Verschiebe-Logik:");
api.setState(api.solvedBrett(), 0, false);
/* Lücke ist bei 15: Nachbar 11 (gleiche Spalte) muss rutschen */
pruefe(api.verschiebe(11) === true, "Nachbar-Kachel rutscht in die Lücke");
let b = api.getBrett();
pruefe(b[11] === 15 && b[15] === 11, "Lücke und Kachel tauschen die Plätze");
/* Nicht angrenzende Kachel in gleicher Spalte: komplette Spalte rutscht */
api.setState(api.solvedBrett(), 0, false);
pruefe(api.verschiebe(3) === true, "Kachel in derselben Spalte wird geschoben");
b = api.getBrett();
pruefe(b[3] === 15 && b[7] === 3 && b[11] === 7 && b[15] === 11,
  "alle Kacheln zwischen Klick und Lücke rutschen mit");
/* Diagonale: verboten */
api.setState(api.solvedBrett(), 0, false);
pruefe(api.verschiebe(10) === false, "diagonale Kachel lässt sich nicht schieben");
/* Lücke selbst: verboten */
pruefe(api.verschiebe(15) === false, "auf die Lücke klicken tut nichts");

/* ---------- 4) Klick-Zähler ---------- */
console.log("Klick-Zähler:");
api.setState(api.solvedBrett(), 0, false);
api.klickAufFeld(11); /* Lücke rutscht von 15 auf 11 */
api.klickAufFeld(15); /* und von 11 zurück auf 15 – zwei Züge */
pruefe(api.getState().zuege === 2, "jeder erfolgreiche Zug zählt");
const brettVorher = api.getBrett();
api.klickAufFeld(10); /* diagonal – darf nichts ändern */
pruefe(JSON.stringify(api.getBrett()) === JSON.stringify(brettVorher),
  "diagonaler Klick verändert nichts");
api.setState(api.solvedBrett(), 0, false);
api.klickAufFeld(10);
pruefe(api.getState().zuege === 0, "fehlgeschlagene Züge zählen nicht");

/* ---------- 5) Sieg-Erkennung ---------- */
console.log("Sieg-Erkennung:");
api.setState(api.solvedBrett(), 1, false);
api.pruefeSieg();
pruefe(api.getState().geloest === true, "gelöstes Brett wird erkannt");
api.render();
pruefe(!els.sieg.classList.contains("hidden"), "Sieg-Karte wird angezeigt");
pruefe(els["sieg-text"].textContent.indexOf("1 Zug") >= 0, "Sieg-Text nennt die Züge");
api.setState(api.solvedBrett(), 0, false);
api.pruefeSieg();
api.render();
pruefe(els.sieg.classList.contains("hidden"), "ohne Züge kein Sieges-Rummel");

/* ---------- 6) Nummern-Hilfe ---------- */
console.log("Nummern-Hilfe:");
els["btn-nummern"].click();
pruefe(api.getState().nummernAn === true, "Nummern werden eingeschaltet");
pruefe(els.brett.classList.contains("nummer"), "Brett trägt die Nummern-Klasse");
els["btn-nummern"].click();
pruefe(api.getState().nummernAn === false, "Nummern werden wieder ausgeschaltet");

/* ---------- 7) Neu-mischen-Button ---------- */
console.log("Neu mischen:");
const stand = api.getBrett();
els["btn-mischen"].click();
pruefe(JSON.stringify(api.getBrett()) !== JSON.stringify(stand), "Mischen wirbelt alles durcheinander");
pruefe(api.getState().zuege === 0, "Zugzähler startet nach dem Mischen bei 0");

/* ---------- Ergebnis ---------- */
console.log(fehler === 0 ? "\nAlle Tests bestanden ✅" : "\n" + fehler + " Test(s) fehlgeschlagen ❌");
process.exit(fehler === 0 ? 0 : 1);
