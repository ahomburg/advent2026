/* Integrations-Test: komplette 2-Spieler-Partien mit Zufallswürfeln
   Aufruf: node test-runde.js
   Spielt mehrere komplette Partien (beide Spieler mit Zufallsentscheidungen)
   durch und prüft, dass jede regulär endet – ohne zu crashen oder
   steckenzubleiben. */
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

/* ---------- komplette Partien spielen ---------- */
const MAX_SCHRITTE = 6000;

function spielePartie(nr) {
  documentStub.getElementById("name-1"); // Stubs für die Namensfelder anlegen
  documentStub.getElementById("name-2");
  els["name-1"].value = "Camper";
  els["name-2"].value = "Rentier";
  api.initSpiel();
  let schritte = 0;
  while (schritte < MAX_SCHRITTE) {
    const st = api.getState();
    if (st.phase === "ende") return schritte;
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
      default: return -1; // unbekannte Phase = hängen geblieben
    }
    schritte++;
  }
  return -2; // nicht regulär beendet
}

console.log("Komplette Partien:");
for (let i = 1; i <= 5; i++) {
  const ergebnis = spielePartie(i);
  const st = api.getState();
  if (ergebnis >= 0) {
    const stand = vm.runInContext("SPIELER.map(s => s.name + ': ' + s.geld + (s.pleite ? ' (pleite)' : ''))", ctx);
    pruefe(true, `Partie ${i} endete regulär nach ${ergebnis} Aktionen in Runde ${st.RUNDEN} – ${stand.join(" · ")}`);
  } else {
    pruefe(false, `Partie ${i} ist hängen geblieben (Code ${ergebnis})`);
  }
}

/* ---------- Ergebnis ---------- */
console.log(fehler === 0 ? "\nAlle Runden-Tests bestanden ✅" : "\n" + fehler + " Runden-Test(s) fehlgeschlagen ❌");
process.exit(fehler === 0 ? 0 : 1);
