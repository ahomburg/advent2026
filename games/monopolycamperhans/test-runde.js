/* Integrations-Test: komplette Spielrunden mit Zufallswürfeln durchspielen
   Aufruf: node test-runde.js
   Führt mehrere komplette Partien (Mensch mit Zufallsentscheidungen gegen
   Bots) durch und prüft, dass das Spiel immer regulär endet – ohne
   steckenzubleiben oder zu crashen. */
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
  initSpiel, ziehe, kaufe, lehneKaufAb, karteWeiter, zugBeenden, getState
})`, ctx);

/* ---------- komplette Partien spielen ---------- */
const MAX_SCHRITTE = 6000;

function spielePartie(botAnzahl, nr) {
  api.initSpiel(botAnzahl);
  let schritte = 0;
  while (schritte < MAX_SCHRITTE) {
    const st = api.getState();
    if (st.phase === "ende") return schritte;
    switch (st.phase) {
      case "bereit":  api.ziehe(); break;
      case "kauf":   Math.random() < 0.85 ? api.kaufe() : api.lehneKaufAb(); break;
      case "karte":  api.karteWeiter(); break;
      case "zugende": api.zugBeenden(); break;
      default: return -1; // unbekannte Phase = hängen geblieben
    }
    schritte++;
  }
  return -2; // Runde-Kappe gegriffen, aber Spiel lief nicht zu Ende? (RUNDEN-Kappe müsste greifen)
}

console.log("Komplette Partien:");
[1, 2, 3, 2, 3].forEach((bots, i) => {
  const ergebnis = spielePartie(bots, i + 1);
  const st = api.getState();
  const sieger = vm.runInContext("SPIELER.filter(s => !s.pleite).map(s => s.name)", ctx);
  if (ergebnis >= 0) {
    pruefe(true, `Partie ${i + 1} (${bots} Bot(s)) endete regulär nach ${ergebnis} Aktionen in Runde ${st.RUNDEN} – Sieger-Feld: ${sieger.join(", ")}`);
  } else {
    pruefe(false, `Partie ${i + 1} (${bots} Bot(s)) ist hängen geblieben (Code ${ergebnis})`);
  }
});

/* ---------- Ergebnis ---------- */
console.log(fehler === 0 ? "\nAlle Runden-Tests bestanden ✅" : "\n" + fehler + " Runden-Test(s) fehlgeschlagen ❌");
process.exit(fehler === 0 ? 0 : 1);
