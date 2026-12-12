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
    value: "",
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
  mieteFuer, gruppeKomplett, buildbar, baueFeld,
  zahle, kautionZahlen, zugBeenden, pruefeEnde, getState,
  setSpieler: () => SPIELER, setFelder: () => FELDER
})`, ctx);

/* ---------- 1) Spielfeld-Daten (16 Felder, 5x5) ---------- */
console.log("Spielfeld-Daten:");
pruefe(api.FELDER.length === 16, "genau 16 Felder vorhanden (5×5-Brett)");
const zaehle = t => api.FELDER.filter(f => f.t === t).length;
pruefe(zaehle("str") === 6, "6 Straßen");
pruefe(zaehle("bahn") === 2, "2 Bahnhöfe");
pruefe(zaehle("steuer") === 2, "2 Steuerfelder");
pruefe(zaehle("ereignis") === 1, "1 Ereignisfeld");
pruefe(zaehle("gemeinschaft") === 1, "1 Gemeinschaftsfeld");
pruefe(["los", "auszeit", "rast", "gefaengnis"].every(t => zaehle(t) === 1), "4 Eckfelder");
pruefe(api.GRUPPEN.length === 3, "3 Farb-Gruppen definiert");
const strOk = api.FELDER.filter(f => f.t === "str").every(f =>
  f.p > 0 && f.g >= 0 && f.g < 3 && Array.isArray(f.m) && f.m.length === 6);
pruefe(strOk, "jede Straße hat Preis, Gruppe und 6 Mietstufen");
const gruppenGross = [0, 1, 2].every(g => api.FELDER.filter(f => f.t === "str" && f.g === g).length === 2);
pruefe(gruppenGross, "jede Farb-Gruppe hat genau 2 Straßen");
const ecken = [0, 4, 8, 12].every(i => ["los", "auszeit", "rast", "gefaengnis"].includes(api.FELDER[i].t));
pruefe(ecken, "Ecken liegen korrekt (LOS, Zelt, Rastplatz, Zurück ins Zelt)");

/* ---------- 2) Karten ---------- */
console.log("Karten:");
pruefe(api.EREIGNIS.length >= 8, "mindestens 8 Ereignis-Karten");
pruefe(api.GEMEINSCHAFT.length >= 8, "mindestens 8 Gemeinschafts-Karten");
const kartenOk = [...api.EREIGNIS, ...api.GEMEINSCHAFT].every(k =>
  typeof k.text === "string" && k.text.length > 10 && (k.aktion === undefined || typeof k.aktion === "function"));
pruefe(kartenOk, "jede Karte hat Text und (optional) eine Aktion");

/* ---------- 3) Spielstart (2 Spieler, hot-seat) ---------- */
console.log("Spielstart:");
documentStub.getElementById("name-1"); // Stubs für die Namensfelder anlegen
documentStub.getElementById("name-2");
els["name-1"].value = "Anna";
els["name-2"].value = "Ben";
api.initSpiel();
const SPIELER = api.setSpieler();
const FELDER = api.setFelder();
pruefe(SPIELER.length === 2, "genau 2 Spieler");
pruefe(SPIELER[0].name === "Anna" && SPIELER[1].name === "Ben", "Spielernamen werden übernommen");
pruefe(SPIELER[0].emoji === "🚐" && SPIELER[1].emoji === "🦌", "Spieler 1 = 🚐, Spieler 2 = 🦌");
pruefe(SPIELER.every(s => s.geld === 1500 && s.pos === 0), "beide starten mit 1.500 Talern auf LOS");
pruefe(FELDER.every(f => f.besitzer == null && f.tannen === 0), "alle Felder initially ohne Besitzer");
pruefe(api.getState().phase === "bereit" && api.getState().aktiver === 0, "Spieler 1 startet in Phase 'bereit'");

/* ---------- 4) Bewegung & LOS-Gehalt ---------- */
console.log("Bewegung:");
SPIELER[0].pos = 15;
api.bewegeUm(SPIELER[0], 2);
pruefe(SPIELER[0].pos === 1, "15 + 2 Würfel = Feld 1 (Tannenallee)");
pruefe(SPIELER[0].geld === 1700, "Über LOS gibt es 200 Taler");

/* ---------- 5) Kaufen ---------- */
console.log("Kaufen:");
SPIELER[0].pos = 1; // Tannenallee, 60 Taler
vm.runInContext("phase = 'bereit'", ctx);
api.feldErgebnis();
pruefe(api.getState().phase === "kauf", "unbewohntes Straßenfeld öffnet Kauf-Phase");
api.kaufe();
pruefe(FELDER[1].besitzer === 0, "Tannenallee gehört jetzt Spieler 1");
pruefe(SPIELER[0].geld === 1640, "Kaufpreis (60) wurde abgezogen");
pruefe(api.getState().phase === "zugende", "nach dem Kauf ist der Zug zu Ende");

/* ---------- 6) Miete ---------- */
console.log("Miete:");
FELDER[3].besitzer = 1; // Spieler 2 besitzt Lichterweg
SPIELER[0].pos = 3;
SPIELER[0].geld = 1000;
api.feldErgebnis();
pruefe(SPIELER[0].geld === 996, "einfache Miete für Lichterweg (4) wurde gezahlt");
pruefe(SPIELER[1].geld === 1504, "Miete ging an Spieler 2");
FELDER[1].besitzer = 1; // Spieler 2 besitzt jetzt beide braunen Straßen
SPIELER[0].pos = 3;
api.feldErgebnis();
pruefe(SPIELER[0].geld === 988, "doppelte Miete bei kompletter Farb-Gruppe (8)");
pruefe(api.mieteFuer(1, 7) === 8, "mieteFuer prüft Doppel-Miete korrekt");

FELDER[6].besitzer = 1; // Hans’ Werkstatt
pruefe(api.mieteFuer(6, 7) === 25, "ein Bahnhof: 25 Taler");
FELDER[9].besitzer = 1; // Skilift
pruefe(api.mieteFuer(6, 7) === 50, "zwei Bahnhöfe: 50 Taler");

/* ---------- 7) Bauen ---------- */
console.log("Bauen:");
FELDER[5].besitzer = 0;
FELDER[7].besitzer = 0; // komplette rote Gruppe für Spieler 1
pruefe(api.gruppeKomplett(0, 1), "rote Gruppe ist komplett");
vm.runInContext("phase = 'zugende'", ctx);
pruefe(api.buildbar(5, 0), "Bauen auf Glühweinbude ist erlaubt");
api.baueFeld(5);
pruefe(FELDER[5].tannen === 1 && SPIELER[0].geld === 988 - 100, "Tanne gebaut, 100 Taler bezahlt");
pruefe(api.mieteFuer(5, 7) === 40, "Miete mit 1 Tanne = 40");
pruefe(!api.buildbar(5, 0) && api.buildbar(7, 0), "Gleichmaß-Regel: erst das andere Feld der Gruppe");
FELDER[5].tannen = 5;
pruefe(api.mieteFuer(5, 7) === 600, "Hütte = höchste Miete (600)");
FELDER[5].tannen = 1;
pruefe(!api.buildbar(5, 1), "Spieler 2 kann nicht auf fremden Straßen bauen");

/* ---------- 8) Pleite & Spielende ---------- */
console.log("Pleite:");
api.initSpiel();
const S2 = api.setSpieler();
const F2 = api.setFelder();
F2[3].besitzer = 1;
F2[1].besitzer = 0; // eigenes Feld von Spieler 1
F2[1].tannen = 2;
S2[0].pos = 3;
S2[0].geld = 3;
api.feldErgebnis();
pruefe(S2[0].pleite, "wer nicht zahlen kann, ist pleite");
pruefe(F2[1].besitzer == null && F2[1].tannen === 0, "Besitz der Pleite geht zurück an die Bank");
pruefe(F2[3].besitzer === 1, "Besitz des Siegers bleibt natürlich erhalten");
pruefe(api.getState().phase === "ende", "bei Pleite endet das Spiel sofort");
pruefe(els["ende-titel"].textContent.indexOf("Ben") >= 0, "Ende-Panel nennt Spieler 2 (Ben) als Gewinner");

/* ---------- 9) Auszeit-Zelt ---------- */
console.log("Auszeit-Zelt:");
api.initSpiel();
const S3 = api.setSpieler();
S3[0].auszeit = true;
S3[0].pos = 4;
vm.runInContext("phase = 'bereit'", ctx);
api.ziehe(1, 3);
pruefe(S3[0].auszeit && S3[0].auszeitRunden === 1 && api.getState().phase === "zugende", "kein Pasch: 1. Versuch verstreicht");
vm.runInContext("phase = 'bereit'", ctx);
api.ziehe(1, 3);
pruefe(S3[0].auszeitRunden === 2, "zweiter Fehlversuch");
vm.runInContext("phase = 'bereit'", ctx);
api.ziehe(1, 3);
pruefe(!S3[0].auszeit && S3[0].geld === 1450, "3. Versuch: 50 Taler Kaution, dann frei");
pruefe(S3[0].pos === 8, "Camper zieht nach der Kaution (4 + 4 = 8, Rastplatz)");
S3[0].auszeit = true;
S3[0].pos = 4;
S3[0].geld = 100;
vm.runInContext("phase = 'bereit'", ctx);
api.kautionZahlen();
pruefe(!S3[0].auszeit && S3[0].geld === 50, "Kaution per Knopf: frei für 50 Taler");

/* ---------- 10) Pasch-Regeln ---------- */
console.log("Pasch:");
api.initSpiel();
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
pruefe(S4[0].auszeit && S4[0].pos === 4, "3 Pasch in Folge: direkt ins Auszeit-Zelt");

/* ---------- 11) Spielerwechsel (Hot-Seat) ---------- */
console.log("Spielerwechsel:");
api.initSpiel();
const S5 = api.setSpieler();
vm.runInContext("phase = 'bereit'", ctx);
api.ziehe(1, 3);
api.zugBeenden();
pruefe(api.getState().aktiver === 1, "nach Spieler 1 ist Spieler 2 dran");
api.zugBeenden();
pruefe(api.getState().aktiver === 0 && api.getState().RUNDEN === 2, "Runde zählt hoch, wenn Spieler 1 wieder dran ist");

/* ---------- Ergebnis ---------- */
console.log(fehler === 0 ? "\nAlle Tests bestanden ✅" : "\n" + fehler + " Test(s) fehlgeschlagen ❌");
process.exit(fehler === 0 ? 0 : 1);
