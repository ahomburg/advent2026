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
vm.runInContext(m[1], ctx, { filename: "dialektquiz-inline.js" });

/* const/let-Bindungen liegen im globalen Lexikon des Kontexts –
   Zugriffshelfer im selben Kontext nachschieben. */
const api = vm.runInContext(`({
  FRAGEN,
  ANZAHL_PRO_RUNDE,
  startQuiz,
  zeigeFrage,
  antwort,
  nutzeHinweis,
  weiter,
  rangFuer,
  getState: () => ({ idx, punkte, hinweisGenutzt, beantwortet, anzahl: fragenRunde.length })
})`, ctx);

function antwortButtons() { return els.optionen.children; }
function klickRichtig() {
  const st = api.getState();
  const btn = antwortButtons().find(b => b.textContent === api.FRAGEN.filter(f => f.region === b.textContent)[0] && true);
  /* einfacher: gesuchte Region = die der aktuellen Frage */
  const frage = vm.runInContext("fragenRunde[idx]", ctx);
  const b = antwortButtons().find(x => x.textContent === frage.region);
  b.click();
}
function klickFalsch() {
  const frage = vm.runInContext("fragenRunde[idx]", ctx);
  const b = antwortButtons().find(x => x.textContent !== frage.region);
  b.click();
}

/* ---------- 1) Fragen-Daten ---------- */
console.log("Fragen-Daten:");
pruefe(Array.isArray(api.FRAGEN) && api.FRAGEN.length === 12, "12 Dialekt-Fragen vorhanden");
pruefe(api.ANZAHL_PRO_RUNDE === 8, "8 Fragen pro Runde");
let datenOk = true, optionenOk = true, regionenEindeutig = true;
const regionen = new Set();
api.FRAGEN.forEach(f => {
  if (!f.dialekt || !f.hochdeutsch || !f.erklaerung || !f.emoji || !f.region) datenOk = false;
  if (!Array.isArray(f.optionen) || f.optionen.length !== 4) optionenOk = false;
  if (!f.optionen.includes(f.region)) optionenOk = false;
  if (new Set(f.optionen).size !== 4) optionenOk = false;
  regionen.add(f.region);
});
api.FRAGEN.forEach(f => { if (api.FRAGEN.filter(g => g.region === f.region).length > 1) regionenEindeutig = false; });
pruefe(datenOk, "jede Frage hat Dialekt, Übersetzung, Erklärung und Emoji");
pruefe(optionenOk, "jede Frage hat 4 eindeutige Optionen inkl. der richtigen Region");
pruefe(regionenEindeutig && regionen.size === 12, "12 verschiedene Regionen, keine Duplikate");

/* ---------- 2) Rundenstart ---------- */
console.log("Rundenstart:");
api.startQuiz();
const st = api.getState();
pruefe(st.anzahl === api.ANZAHL_PRO_RUNDE, "Runde hat 8 Fragen");
pruefe(els["frage-nummer"].textContent === "Frage 1 von 8", "Fragenzähler startet bei 1");
pruefe(antwortButtons().length === 4, "4 Antwort-Buttons gerendert");
pruefe(els["dialekt-text"].textContent.length > 10, "Dialekt-Spruch wird angezeigt");
pruefe(!els["panel-start"].classList.contains("hidden") === false || els["panel-quiz"].classList.contains("hidden") === false,
  "Quiz-Panel sichtbar");

/* ---------- 3) Richtig & Falsch antworten ---------- */
console.log("Antworten:");
klickRichtig();
pruefe(els["feedback-bewertung"].textContent.indexOf("Genau!") >= 0, "richtige Antwort wird gelobt");
pruefe(els["feedback-uebersetzung"].textContent.indexOf("Hans übersetzt") >= 0, "Übersetzung erscheint");
pruefe(els["punkte"].textContent.indexOf("1 Punkt") >= 0, "Punktezähler zeigt 1 Punkt");
pruefe(antwortButtons().every(b => b.disabled), "Buttons nach Antwort gesperrt");

api.weiter();
klickFalsch();
pruefe(els["feedback-bewertung"].textContent.indexOf("Richtig wäre") >= 0, "falsche Antwort nennt die richtige Region");
pruefe(els["punkte"].textContent.indexOf("1 Punkt") >= 0, "kein Punkt für falsche Antwort");
const richtigMarkiert = antwortButtons().filter(b => b.classList.contains("opt-richtig"));
pruefe(richtigMarkiert.length === 1, "richtige Antwort wird grün markiert");

/* ---------- 4) Hans-Flüsterhilfe ---------- */
console.log("Hans-Flüsterhilfe:");
api.weiter();
const vorHinweis = antwortButtons().filter(b => !b.disabled).length;
api.nutzeHinweis();
const nachHinweis = antwortButtons().filter(b => !b.disabled).length;
pruefe(nachHinweis === vorHinweis - 2, "zwei falsche Antworten fliegen raus (50:50)");
pruefe(antwortButtons().find(b => vm.runInContext("fragenRunde[idx].region", ctx) === b.textContent && !b.disabled) !== undefined,
  "die richtige Antwort bleibt wählbar");
api.nutzeHinweis();
pruefe(els["btn-hinweis"].disabled, "Hilfe nur 1x pro Runde");

/* ---------- 5) Runde durchspielen & Ergebnis ---------- */
console.log("Runde & Ergebnis:");
api.startQuiz();
let guard = 0;
while (api.getState().idx < api.getState().anzahl && els["panel-ende"].classList.contains("hidden")) {
  klickRichtig();
  api.weiter();
  if (++guard > 20) break;
}
pruefe(!els["panel-ende"].classList.contains("hidden"), "Ergebnis-Panel erscheint nach 8 Fragen");
pruefe(els["ergebnis-punkte"].textContent.indexOf("8 von 8") >= 0, "8 von 8 Dialekten erkannt");
pruefe(els["ergebnis-rang"].textContent.indexOf("Dialekt-Detektiv") >= 0, "Höchstrang bei Perfektion");

const rangNiedrig = api.rangFuer(2);
pruefe(rangNiedrig.indexOf("zeltfest") >= 0, "niedriger Rang ist zeltfest");
pruefe(api.rangFuer(5).indexOf("Solide") >= 0, "mittlerer Rang vorhanden");

els["btn-nochmal"].click();
pruefe(api.getState().anzahl === 8 && api.getState().idx === 0, "Neustart mischt eine neue Runde");
pruefe(!els["panel-quiz"].classList.contains("hidden"), "Quiz-Panel nach Neustart sichtbar");

/* ---------- Ergebnis ---------- */
console.log(fehler === 0 ? "\nAlle Tests bestanden ✅" : "\n" + fehler + " Test(s) fehlgeschlagen ❌");
process.exit(fehler === 0 ? 0 : 1);
