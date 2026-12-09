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
    tagName: (tag || "div").toUpperCase(),
    children: [],
    className: "",
    textContent: "",
    disabled: false,
    listeners: {},
    classList: makeClassList(),
    appendChild(c) { el.children.push(c); return c; },
    prepend(c) { el.children.unshift(c); return c; },
    addEventListener(ev, fn) { (el.listeners[ev] = el.listeners[ev] || []).push(fn); },
    click() { (el.listeners.click || []).forEach(fn => fn()); }
  };
  let inner = "";
  Object.defineProperty(el, "innerHTML", {
    get: () => inner,
    set: v => { inner = v; if (v === "") el.children = []; }
  });
  return el;
}

const els = {};
["board", "status", "log", "scoreX", "scoreO", "scoreD", "mode2p", "modeAI", "reset"]
  .forEach(id => { els[id] = makeEl("div"); });

const timeouts = [];
const documentStub = {
  getElementById: id => { if (!els[id]) els[id] = makeEl("div"); return els[id]; },
  createElement: tag => makeEl(tag)
};

const sandbox = {
  document: documentStub,
  Math,
  Array,
  Infinity,
  console,
  setTimeout: (fn, ms) => { timeouts.push(fn); return timeouts.length; }
};

/* ---------- Script aus index.html laden ---------- */
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const m = html.match(/<script>([\s\S]*?)<\/script>/);
pruefe(!!m, "index.html enthält ein Inline-Script");

const ctx = vm.createContext(sandbox);
vm.runInContext(m[1], ctx, { filename: "tictactoe-inline.js" });

/* let-Variablen des Scripts sind nicht am Kontextobjekt –
   deshalb Zugriffshelfer im selben Kontext nachschieben. */
const api = vm.runInContext(`({
  init,
  setMode,
  minimax,
  endRound,
  getState: () => ({ board, current, moveCount, gameOver, scores }),
  setState: (b, mc, c) => { board = b.slice(); moveCount = mc; current = c; gameOver = false; }
})`, ctx);

function zellen() { return els.board.children; }
function klick(i) { zellen()[i].click(); }
function flushTimeouts() { while (timeouts.length) timeouts.shift()(); }
function txt(el) { return String(el.textContent); }

/* ---------- 1) Start ---------- */
console.log("Start & Rendern:");
pruefe(zellen().length === 9, "Brett hat 9 Zellen");
pruefe(zellen().every(c => !c.disabled), "alle Zellen sind frei");
pruefe(els.status.textContent === "Spieler X ist am Zug", "X beginnt");
pruefe(txt(els.scoreX) === "0" && txt(els.scoreO) === "0" && txt(els.scoreD) === "0", "Alle Scores = 0");

/* ---------- 2) Züge & Spielerverwaltung ---------- */
console.log("Züge & Spielerverwaltung:");
api.init();
klick(0);
pruefe(zellen()[0].textContent === "X" && zellen()[0].disabled, "Zug 0 setzt X");
pruefe(els.status.textContent === "Spieler O ist am Zug", "danach ist O am Zug");
klick(0);
pruefe(zellen().filter(c => c.textContent).length === 1, "belegtes Feld ist gesperrt");

/* ---------- 3) Chaos-Ereignis jedes 3. Zug ---------- */
console.log("Chaos-Ereignisse:");
api.init();
const origRandom = Math.random;
Math.random = () => 0.999; /* bonusStone wählt das letzte freie Feld */
klick(2); /* X */
klick(3); /* O */
klick(4); /* X – moveCount 3 -> Chaos */
Math.random = origRandom;
pruefe(zellen().filter(c => c.textContent === "X").length === 3,
  "Bonusstein: X hat nach Zug 3 drei Steine (Extrastein inkl.)");
pruefe(els.log.children.some(d => d.textContent.indexOf("CHAOS") >= 0), "Chaos wurde ins Log geschrieben");

/* ---------- 4) Siegererkennung & Score ---------- */
console.log("Sieger & Score:");
api.init();
Math.random = () => 0.999; /* deterministisch: bonusStone setzt X auf letztes freies Feld (8) */
klick(0); klick(3); /* X, O */
klick(1);           /* X, Zug 3 -> Chaos: Bonusstein X auf Feld 8 (kein Sieger) */
klick(4);           /* O */
klick(2);           /* X: 0-1-2 */
Math.random = origRandom;
pruefe(els.status.textContent.indexOf("Spieler X gewinnt") >= 0, "X gewinnt mit 0-1-2 (Chaos bleibt ergebnislos)");
pruefe(txt(els.scoreX) === "1", "Score X = 1");
pruefe(zellen().every(c => c.disabled), "alle Zellen nach Rundenende gesperrt");
pruefe(zellen().filter(c => c.className.indexOf("win") >= 0).length === 3, "Siegerlinie wird hervorgehoben");

api.init();
api.endRound(null);
pruefe(txt(els.scoreD) === "1" && els.status.textContent.indexOf("Unentschieden") >= 0,
  "endRound(null) zählt Unentschieden");

/* ---------- 5) Moduswechsel & KI ---------- */
console.log("Moduswechsel & KI:");
api.setMode(true);
pruefe(els.modeAI.classList.contains("active"), "KI-Modus ist aktiv");
klick(0); /* X-Zug -> KI ist am Zug */
flushTimeouts();
pruefe(zellen().filter(c => c.textContent === "O").length === 1, "KI (O) hat nach Timeout gezogen");

/* KI blockiert: X auf 0 und 4 -> bester O-Zug ist Feld 8 */
api.init();
api.setState(["X", "", "", "", "X", "", "", "", ""], 2, "O");
const board = api.getState().board;
let bestScore = -Infinity, bestMove = -1;
for (let i = 0; i < 9; i++) if (board[i] === "") {
  const b = board.slice();
  b[i] = "O";
  const s = api.minimax(b, 0, false);
  if (s > bestScore) { bestScore = s; bestMove = i; }
}
pruefe(bestMove === 8, "Minimax blockiert die Diagonale (nimmt Feld 8)");

/* Minimax-Bewertung: O kann mit einem Zug (Feld 2) gewinnen -> 10 - Tiefe 1 = 9 */
pruefe(api.minimax(["O", "O", "", "X", "", "", "", "", ""], 0, true) === 9, "Minimax bewertet O-Sieg in einem Zug mit 9");

api.setMode(false);
pruefe(els.mode2p.classList.contains("active"), "zurück zum 2-Spieler-Modus");

/* ---------- 6) Reset ---------- */
console.log("Reset:");
klick(0); klick(1); klick(2); /* X, O, X – Runde läuft */
els.reset.click();
pruefe(zellen().every(c => c.textContent === "" && !c.disabled), "Neue Runde: Brett leer und frei");
pruefe(els.status.textContent === "Spieler X ist am Zug", "X beginnt nach Reset");

/* ---------- Ergebnis ---------- */
console.log(fehler === 0 ? "\nAlle Tests bestanden ✅" : "\n" + fehler + " Test(s) fehlgeschlagen ❌");
process.exit(fehler === 0 ? 0 : 1);
