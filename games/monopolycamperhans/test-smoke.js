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
    dataset: {},
    listeners: {},
    classList: makeClassList(),
    appendChild(c) { el.children.push(c); return c; },
    querySelectorAll() { return el.children; },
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
vm.runInContext(m[1], ctx, { filename: "monopolycamperhans-inline.js" });

const api = vm.runInContext(`({
  FELDER, GRUPPEN, EREIGNIS, GEMEINSCHAFT,
  initSpiel, bewegeUm, ziehe, kaufe, lehneKaufAb, feldErgebnis,
  mieteFuer, gruppeKomplett, buildbar, baueFeld, botKauft,
  zahle, kautionZahlen, zugBeenden, pruefeEnde, getState,
  setSpieler: () => SPIELER, setFelder: () => FELDER
})`, ctx);

/* ---------- 1) Spielfeld-Daten ---------- */
console.log("Spielfeld-Daten:");
pruefe(api.FELDER.length === 40, "genau 40 Felder vorhanden");
const zaehle = t => api.FELDER.filter(f => f.t === t).length;
pruefe(zaehle("str") === 22, "22 Straßen");
pruefe(zaehle("bahn") === 4, "4 Bahnhöfe");
pruefe(zaehle("werk") === 2, "2 Werke");
pruefe(zaehle("steuer") === 2, "2 Steuerfelder");
pruefe(zaehle("ereignis") === 3, "3 Ereignisfelder");
pruefe(zaehle("gemeinschaft") === 3, "3 Gemeinschaftsfelder");
pruefe(["los", "auszeit", "rast", "gefaengnis"].every(t => zaehle(t) === 1), "4 Eckfelder");
pruefe(api.GRUPPEN.length === 8, "8 Farb-Gruppen definiert");
const strOk = api.FELDER.filter(f => f.t === "str").every(f =>
  f.p > 0 && f.g >= 0 && f.g < 8 && Array.isArray(f.m) && f.m.length === 6);
pruefe(strOk, "jede Straße hat Preis, Gruppe und 6 Mietstufen");
const ecken = [0, 10, 20, 30].every(i => ["los", "auszeit", "rast", "gefaengnis"].includes(api.FELDER[i].t));
pruefe(ecken, "Ecken liegen korrekt (LOS, Zelt, Rastplatz, Zurück ins Zelt)");

/* ---------- 2) Karten ---------- */
console.log("Karten:");
pruefe(api.EREIGNIS.length >= 8, "mindestens 8 Ereignis-Karten");
pruefe(api.GEMEINSCHAFT.length >= 8, "mindestens 8 Gemeinschafts-Karten");
const kartenOk = [...api.EREIGNIS, ...api.GEMEINSCHAFT].every(k =>
  typeof k.text === "string" && k.text.length > 10 && (k.aktion === undefined || typeof k.aktion === "function"));
pruefe(kartenOk, "jede Karte hat Text und (optional) eine Aktion");

/* ---------- 3) Spielstart ---------- */
console.log("Spielstart:");
api.initSpiel(2);
const SPIELER = api.setSpieler();
const FELDER = api.setFelder();
pruefe(SPIELER.length === 3, "1 Mensch + 2 Bots = 3 Spieler");
pruefe(SPIELER.every(s => s.geld === 1500 && s.pos === 0), "alle starten mit 1.500 Talern auf LOS");
pruefe(!SPIELER[0].istBot && SPIELER[1].istBot && SPIELER[2].istBot, "Spieler 0 ist der Mensch, 1+2 Bots");
pruefe(FELDER.every(f => f.besitzer == null && f.tannen === 0), "alle Felder initially ohne Besitzer");
pruefe(api.getState().phase === "bereit" && api.getState().aktiver === 0, "Mensch startet in Phase 'bereit'");

/* ---------- 4) Bewegung & LOS-Gehalt ---------- */
console.log("Bewegung:");
SPIELER[0].pos = 38;
api.bewegeUm(SPIELER[0], 5);
pruefe(SPIELER[0].pos === 3, "38 + 5 Würfel = Feld 3 (Lichterweg)");
pruefe(SPIELER[0].geld === 1700, "Über LOS gibt es 200 Taler");

/* ---------- 5) Kaufen ---------- */
console.log("Kaufen:");
SPIELER[0].pos = 1; // Tannenallee, 60 Taler
vm.runInContext("phase = 'bereit'", ctx);
api.feldErgebnis();
pruefe(api.getState().phase === "kauf", "unbewohntes Straßenfeld öffnet Kauf-Phase");
api.kaufe();
pruefe(FELDER[1].besitzer === 0, "Tannenallee gehört jetzt dem Menschen");
pruefe(SPIELER[0].geld === 1640, "Kaufpreis (60) wurde abgezogen");
pruefe(api.getState().phase === "zugende", "nach dem Kauf ist der Zug zu Ende");

/* ---------- 6) Miete ---------- */
console.log("Miete:");
FELDER[3].besitzer = 1; // Bot besitzt Lichterweg
SPIELER[0].pos = 3;
SPIELER[0].geld = 1000;
api.feldErgebnis();
pruefe(SPIELER[0].geld === 996, "einfache Miete für Lichterweg (4) wurde gezahlt");
pruefe(SPIELER[1].geld === 1504, "Miete ging an den Bot");
FELDER[1].besitzer = 1; // Bot besitzt jetzt beide braunen Straßen
SPIELER[0].pos = 3;
api.feldErgebnis();
pruefe(SPIELER[0].geld === 988, "doppelte Miete bei kompletter Farb-Gruppe (8)");
pruefe(api.mieteFuer(1, 7) === 4, "mieteFuer prüft Doppel-Miete korrekt");

FELDER[12].besitzer = 2;
pruefe(api.mieteFuer(12, 5) === 20, "ein Werk: 4× Würfelsumme");
FELDER[28].besitzer = 2;
pruefe(api.mieteFuer(12, 5) === 50, "zwei Werke: 10× Würfelsumme");
FELDER[5].besitzer = 1;
pruefe(api.mieteFuer(5, 7) === 25, "ein Bahnhof: 25 Taler");
FELDER[15].besitzer = 1;
pruefe(api.mieteFuer(5, 7) === 50, "zwei Bahnhöfe: 50 Taler");

/* ---------- 7) Bauen ---------- */
console.log("Bauen:");
FELDER[6].besitzer = 0;
FELDER[8].besitzer = 0;
FELDER[9].besitzer = 0; // komplette Himmelblau-Gruppe für Menschen
pruefe(api.gruppeKomplett(0, 1), "Gruppe 1 ist komplett");
vm.runInContext("phase = 'zugende'", ctx);
pruefe(api.buildbar(6, 0), "Bauen auf Maronenweg ist erlaubt");
api.baueFeld(6);
pruefe(FELDER[6].tannen === 1 && SPIELER[0].geld === 988 - 50, "Tanne gebaut, 50 Taler bezahlt");
pruefe(api.mieteFuer(6, 7) === 30, "Miete mit 1 Tanne = 30");
pruefe(!api.buildbar(6, 0) && api.buildbar(8, 0), "Gleichmaß-Regel: erst die anderen Felder");
FELDER[6].tannen = 5;
pruefe(api.mieteFuer(6, 7) === 550, "Hütte = höchste Miete (550)");
FELDER[6].tannen = 1;
pruefe(!api.buildbar(6, 1), "Bots können nicht auf fremden Straßen bauen");

/* ---------- 8) Pleite & Spielende ---------- */
console.log("Pleite:");
api.initSpiel(1);
const S2 = api.setSpieler();
const F2 = api.setFelder();
F2[1].besitzer = 1;
F2[3].besitzer = 1;
F2[6].besitzer = 0; // Menschen-Straße
F2[6].tannen = 2;
S2[0].besitzHelfer = true;
S2[0].pos = 3;
S2[0].geld = 3;
api.feldErgebnis();
pruefe(S2[0].pleite, "wer nicht zahlen kann, ist pleite");
pruefe(F2[6].besitzer == null && F2[6].tannen === 0, "Besitz der Pleite geht zurück an die Bank");
pruefe(F2[1].besitzer === 1, "Besitz des Siegers bleibt natürlich erhalten");
pruefe(api.getState().phase === "ende", "bei menschlicher Pleite endet das Spiel");
const endeTitel = els["ende-titel"].textContent;
pruefe(endeTitel.indexOf("gewinnt") >= 0, "Ende-Panel nennt einen Gewinner");

/* ---------- 9) Auszeit-Zelt ---------- */
console.log("Auszeit-Zelt:");
api.initSpiel(1);
const S3 = api.setSpieler();
S3[0].auszeit = true;
S3[0].pos = 10;
vm.runInContext("phase = 'bereit'", ctx);
api.ziehe(1, 3);
pruefe(S3[0].auszeit && S3[0].auszeitRunden === 1 && api.getState().phase === "zugende", "kein Pasch: 1. Versuch verstreicht");
vm.runInContext("phase = 'bereit'", ctx);
api.ziehe(1, 3);
pruefe(S3[0].auszeitRunden === 2, "zweiter Fehlversuch");
vm.runInContext("phase = 'bereit'", ctx);
api.ziehe(1, 3);
pruefe(!S3[0].auszeit && S3[0].geld === 1450, "3. Versuch: 50 Taler Kaution, dann frei");
pruefe(S3[0].pos === 14, "Camper zieht nach der Kaution (10 + 4 = 14)");
S3[0].auszeit = true;
S3[0].pos = 10;
S3[0].geld = 100;
vm.runInContext("phase = 'bereit'", ctx);
api.kautionZahlen();
pruefe(!S3[0].auszeit && S3[0].geld === 50, "Kaution per Knopf: frei für 50 Taler");

/* ---------- 10) Pasch-Regeln ---------- */
console.log("Pasch:");
api.initSpiel(1);
const S4 = api.setSpieler();
vm.runInContext("phase = 'bereit'", ctx);
api.ziehe(2, 2);
pruefe(api.getState().doppel === true && api.getState().paschZaehler === 1, "Pasch zählt und erlaubt Zusatzwurf");
api.zugBeenden();
pruefe(api.getState().aktiver === 0 && api.getState().phase === "bereit", "nach Pasch ist derselbe Spieler nochmal dran");
vm.runInContext("phase = 'bereit'", ctx);
api.ziehe(2, 2);
api.zugBeenden();
vm.runInContext("phase = 'bereit'", ctx);
api.ziehe(2, 2);
pruefe(S4[0].auszeit && S4[0].pos === 10, "3 Pasch in Folge: direkt ins Auszeit-Zelt");

/* ---------- 11) Bot-Entscheidungen ---------- */
console.log("Bots:");
const bot = S4[1];
pruefe(api.botKauft({ geld: 500 }, { p: 200 }) === true, "Bot kauft bei genug Geld");
pruefe(api.botKauft({ geld: 230 }, { p: 200 }) === false, "Bot hält Rücklage von 100 Talern");
pruefe(api.botKauft({ geld: 120 }, { p: 100 }) === true, "günstige Felder (≤100) kauft der Bot trotzdem");

/* ---------- Ergebnis ---------- */
console.log(fehler === 0 ? "\nAlle Tests bestanden ✅" : "\n" + fehler + " Test(s) fehlgeschlagen ❌");
process.exit(fehler === 0 ? 0 : 1);
