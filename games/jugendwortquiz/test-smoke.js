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
    disabled: false,
    hidden: false,
    type: "",
    listeners: {},
    classList: makeClassList(),
    appendChild(c) { el.children.push(c); return c; },
    querySelectorAll(sel) { return el.children.filter(c => c.tagName === "BUTTON"); },
    addEventListener(ev, fn) { (el.listeners[ev] = el.listeners[ev] || []).push(fn); },
    click() { (el.listeners.click || []).forEach(fn => fn()); }
  };
  Object.defineProperty(el, "tagName", { value: (tag || "SECTION").toUpperCase() });
  let inner = "";
  Object.defineProperty(el, "innerHTML", {
    get: () => inner,
    set: v => { inner = v; if (v === "") el.children = []; }
  });
  return el;
}

const els = {};
const documentStub = {
  getElementById: id => { if (!els[id]) { els[id] = makeEl("section"); } return els[id]; },
  createElement: () => makeEl("button")
};

const sandbox = { document: documentStub, Math, Array, console, setTimeout: () => 0 };

/* ---------- Script aus index.html laden ---------- */
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const m = html.match(/<script>([\s\S]*?)<\/script>/);
pruefe(!!m, "index.html enthält ein Inline-Script");

const ctx = vm.createContext(sandbox);
vm.runInContext(m[1], ctx, { filename: "jugendwortquiz-inline.js" });

const api = vm.runInContext(`({
  FRAGEN,
  startQuiz,
  antwort,
  nutzeHinweis,
  weiter,
  rangFuer,
  getState: () => ({ idx, punkte, hinweisGenutzt, beantwortet })
})`, ctx);

function antwortButtons() { return els.optionen.children; }
function aktuelleFrage() { return vm.runInContext("FRAGEN[idx]", ctx); }
function klickRichtig() {
  antwortButtons().find(b => b.textContent === aktuelleFrage().richtig).click();
}
function klickFalsch() {
  antwortButtons().find(b => b.textContent !== aktuelleFrage().richtig).click();
}

/* ---------- 1) Fragen-Daten ---------- */
console.log("Fragen-Daten:");
pruefe(Array.isArray(api.FRAGEN) && api.FRAGEN.length === 8, "genau 8 Fragen vorhanden");
let datenOk = true, optionenOk = true;
api.FRAGEN.forEach(f => {
  if (!f.anzeige || !f.frage || !f.richtig || !f.erklaerung || !f.hans) datenOk = false;
  if (!Array.isArray(f.optionen) || f.optionen.length !== 4) optionenOk = false;
  if (!f.optionen.includes(f.richtig)) optionenOk = false;
  if (new Set(f.optionen).size !== 4) optionenOk = false;
});
pruefe(datenOk, "jede Frage hat Anzeige, Frage, Erklärung und Hans-Spruch");
pruefe(optionenOk, "jede Frage hat 4 eindeutige Optionen inkl. der richtigen Antwort");
pruefe(api.FRAGEN[0].anzeige.indexOf("YOLO") >= 0, "Frage 1 ist YOLO (2012)");
pruefe(api.FRAGEN[7].frage.indexOf("WIRKLICH") >= 0, "Frage 8 ist die Bonus-Frage");
const jahreOk = api.FRAGEN.slice(0, 7).every(f => /Jugendwort des Jahres \d{4}/.test(f.frage));
pruefe(jahreOk, "jede Hauptfrage nennt ihr Sieger-Jahr");

/* ---------- 2) Rundenstart ---------- */
console.log("Rundenstart:");
api.startQuiz();
pruefe(els["frage-nummer"].textContent === "Frage 1 von 8", "Fragenzähler startet bei 1 von 8");
pruefe(antwortButtons().length === 4, "4 Antwort-Buttons gerendert");
pruefe(els["anzeige-text"].textContent === api.FRAGEN[0].anzeige, "Jugendwort wird angezeigt");
pruefe(!els["panel-quiz"].classList.contains("hidden"), "Quiz-Panel sichtbar");

/* ---------- 3) Richtig & Falsch antworten ---------- */
console.log("Antworten:");
klickRichtig();
pruefe(els["feedback-bewertung"].textContent.indexOf("Richtig!") >= 0, "richtige Antwort wird gelobt");
pruefe(els["feedback-erklaerung"].textContent.length > 20, "Erklärung erscheint");
pruefe(els["feedback-hans"].textContent.indexOf("Hans sagt") >= 0, "Hans meldet sich zu Wort");
pruefe(els["punkte"].textContent.indexOf("1 Punkt") >= 0, "Punktezähler zeigt 1 Punkt");
pruefe(antwortButtons().every(b => b.disabled), "Buttons nach Antwort gesperrt");

api.weiter();
klickFalsch();
pruefe(els["feedback-bewertung"].textContent.indexOf("Richtig ist") >= 0, "falsche Antwort nennt die richtige Lösung");
pruefe(els["punkte"].textContent.indexOf("1 Punkt") >= 0, "kein Punkt für falsche Antwort");
pruefe(antwortButtons().filter(b => b.classList.contains("opt-richtig")).length === 1,
  "richtige Antwort wird grün markiert");

/* ---------- 4) Hans-Flüsterhilfe ---------- */
console.log("Hans-Flüsterhilfe:");
api.weiter();
const vorHinweis = antwortButtons().filter(b => !b.disabled).length;
api.nutzeHinweis();
pruefe(antwortButtons().filter(b => !b.disabled).length === vorHinweis - 2, "zwei falsche Antworten fliegen raus (50:50)");
pruefe(antwortButtons().find(b => b.textContent === aktuelleFrage().richtig && !b.disabled) !== undefined,
  "die richtige Antwort bleibt wählbar");
api.nutzeHinweis();
pruefe(els["btn-hinweis"].disabled, "Hilfe nur 1x pro Runde");

/* ---------- 5) Runde durchspielen & Ergebnis ---------- */
console.log("Runde & Ergebnis:");
api.startQuiz();
let guard = 0;
while (els["panel-ende"].classList.contains("hidden")) {
  klickRichtig();
  api.weiter();
  if (++guard > 20) break;
}
pruefe(!els["panel-ende"].classList.contains("hidden"), "Ergebnis-Panel erscheint nach 8 Fragen");
pruefe(els["ergebnis-punkte"].textContent.indexOf("8 von 8") >= 0, "8 von 8 Jugendwörtern geknackt");
pruefe(els["ergebnis-rang"].textContent.indexOf("Babo") >= 0, "Höchstrang bei Perfektion");
pruefe(api.rangFuer(6).indexOf("mid") >= 0, "mittlerer Rang vorhanden");
pruefe(api.rangFuer(1).indexOf("Cringe") >= 0, "niedriger Rang ist cringe – aber nett gemeint");

els["btn-nochmal"].click();
pruefe(api.getState().idx === 0 && api.getState().punkte === 0, "Neustart setzt zurück");
pruefe(!els["panel-quiz"].classList.contains("hidden"), "Quiz-Panel nach Neustart sichtbar");

/* ---------- Ergebnis ---------- */
console.log(fehler === 0 ? "\nAlle Tests bestanden ✅" : "\n" + fehler + " Test(s) fehlgeschlagen ❌");
process.exit(fehler === 0 ? 0 : 1);
