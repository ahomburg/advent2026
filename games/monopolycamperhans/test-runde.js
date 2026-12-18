/* Integrations-Test: Spielende nur bei Pleite
   Aufruf: node test-runde.js
   Prüft, dass das Spiel NICHT mehr nach 30 Runden endet, sondern erst,
   wenn ein Spieler pleite ist – und dass genau dann sofort Schluss ist. */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

let fehler = 0;
function pruefe(bedingung, text) {
  if (bedingung) { console.log("  OK  " + text); }
  else { fehler++; console.error("  FEHLER  " + text); }
}

/* ---------- Mini-DOM-Stub (wie test-smoke.js) ---------- */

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

const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const m = html.match(/<script>([\s\S]*?)<\/script>/);
pruefe(!!m, "index.html enthält ein Inline-Script");

const ctx = vm.createContext(sandbox);
vm.runInContext(m[1], ctx, { filename: "monopolycamperhans-runde.js" });

const api = vm.runInContext(`({
  initSpiel, ziehe, kaufe, lehneKaufAb, karteWeiter, zugBeenden, getState,
  baueFeld, buildbar
})`, ctx);

/* ---------- Partien mit Zufallsentscheidungen ---------- */

function startePartie() {
  documentStub.getElementById("name-1"); // Stubs für die Namensfelder anlegen
  documentStub.getElementById("name-2");
  els["name-1"].value = "Camper";
  els["name-2"].value = "Rentier";
  api.initSpiel();
}

// spielt bis das Spiel endet oder die Ziel-Runde überschritten ist;
// ohne Runden-Limit darf das Spiel von allein nicht enden
function spieleRunden(rundenZiel) {
  startePartie();
  let schritte = 0;
  const MAX_SCHRITTE = 20000;
  while (schritte < MAX_SCHRITTE) {
    const st = api.getState();
    if (st.phase === "ende") return { ende: true, haengen: false };
    if (st.RUNDEN > rundenZiel) return { ende: false, haengen: false };
    switch (st.phase) {
      case "bereit":   api.ziehe(); break;
      case "kauf":    Math.random() < 0.85 ? api.kaufe() : api.lehneKaufAb(); break;
      case "karte":    api.karteWeiter(); break;
      case "zugende": {
        // ab und zu bauen, wenn möglich
        for (let i = 0; i < 16 && Math.random() < 0.5; i++) {
          if (api.buildbar(i, st.aktiver)) api.baueFeld(i);
        }
        api.zugBeenden();
        break;
      }
      default: return { ende: false, haengen: true }; // unbekannte Phase = hängen geblieben
    }
    schritte++;
  }
  return { ende: false, haengen: true }; // nie beendet
}

console.log("Spielende nur bei Pleite:");

// 1) Mehrere Partien über 30 Runden hinaus: kein Ende nach 30 Runden mehr
for (let i = 1; i <= 3; i++) {
  const r = spieleRunden(40);
  const st = api.getState();
  if (!r.ende) {
    pruefe(!r.haengen && st.RUNDEN > 30 && st.phase !== "ende",
      `Partie ${i}: läuft nach Runde ${st.RUNDEN} weiter – kein Ende nach 30 Runden`);
  } else {
    const pleite = vm.runInContext("SPIELER.some(s => s.pleite)", ctx);
    pruefe(pleite && st.phase === "ende",
      `Partie ${i}: endete in Runde ${st.RUNDEN} ausschließlich durch Pleite`);
  }
}

// 2) Pleite beendet das Spiel sofort – der andere gewinnt
startePartie();
vm.runInContext("zahle(SPIELER[1], SPIELER[1].geld + 1)", ctx); // Spieler 2 kann nicht zahlen
const st = api.getState();
pruefe(st.phase === "ende", "Pleite beendet das Spiel sofort");
const sieger = vm.runInContext("SPIELER.find(s => !s.pleite).name", ctx);
pruefe(sieger === "Camper", `Spieler 1 (${sieger}) gewinnt, weil Spieler 2 pleite ist`);
pruefe(els["ende-titel"].textContent.includes("Camper") && els["ende-titel"].textContent.includes("gewinnt"),
  "Ende-Panel nennt Camper als Gewinner");
pruefe(els["ende-text"].textContent.includes("pleite"), "Ende-Text nennt die Pleite als Grund");

/* ---------- Ergebnis ---------- */
console.log(fehler === 0 ? "\nAlle Runden-Tests bestanden ✅" : "\n" + fehler + " Runden-Test(s) fehlgeschlagen ❌");
process.exit(fehler === 0 ? 0 : 1);
