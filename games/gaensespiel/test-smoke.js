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

/* ---------- 1) Reine Logik ---------- */
console.log("Logik-Tests (logic.js):");
const L = require(path.join(__dirname, "js", "logic.js"));

pruefe(L.ZIEL_FELD === 63, "Ziel ist Feld 63");
pruefe(L.wuerfle(() => 0) === 1 && L.wuerfle(() => 0.99) === 6, "Würfel liefert 1–6");

/* Rückfedern am Ziel */
pruefe(L.zielFeld(60, 3) === 63, "60 + 3 = 63 (exakt gelandet)");
pruefe(L.zielFeld(61, 6) === 59, "61 + 6 federt zurück auf 59");
pruefe(L.zielFeld(62, 1) === 63, "62 + 1 = 63");

/* Feld-Effekte */
pruefe(L.feldEffekt(9).aktion === "gans" && L.feldEffekt(54).aktion === "gans", "Gänse auf 9,18,27,36,45,54");
pruefe(L.feldEffekt(23).aktion === "normal", "23 ist ein Normalfeld");
pruefe(L.feldEffekt(6).aktion === "bruecke" && L.feldEffekt(6).ziel === 12, "Brücke (6) -> 12");
pruefe(L.feldEffekt(42).aktion === "spring" && L.feldEffekt(42).ziel === 30, "Dunkelwald (42) -> 30");
pruefe(L.feldEffekt(58).aktion === "start" && L.feldEffekt(58).ziel === 0, "Sturm (58) -> Zelt");
pruefe(L.feldEffekt(19).dauer === 1 && L.feldEffekt(31).dauer === 2 && L.feldEffekt(52).dauer === 2, "Pausen: 19=1, 31=2, 52=2");
pruefe(L.feldEffekt(63).aktion === "ziel", "63 ist das Ziel");

/* Neue Felder der Camper-Edition */
pruefe(L.feldEffekt(8).aktion === "bonus" && L.feldEffekt(26).aktion === "bonus", "Bonus-Würfe auf 8 und 26");
pruefe(L.feldEffekt(14).ziel === 18 && L.feldEffekt(40).ziel === 45 && L.feldEffekt(56).ziel === 60, "Glücks-Sprünge: 14→18, 40→45, 56→60");
pruefe(L.feldEffekt(22).ziel === 17 && L.feldEffekt(47).ziel === 43, "Pech-Sprünge: 22→17, 47→43");
pruefe(L.feldEffekt(34).dauer === 1, "Biberdamm (34) = 1 Zug Pause");

/* Namen */
pruefe(L.nameOk("Hans") && !L.nameOk("  ") && !L.nameOk(""), "Namen: gefüllt ok, leer nicht ok");
pruefe(!L.nameOk("x".repeat(25)) && L.nameOk("x".repeat(20)), "Namen: max. 20 Zeichen");

/* Zug-Simulation */
let r = L.zugSimulieren({ pos: 0 }, 4, null);
pruefe(r.pos === 4 && r.pause === 0 && r.ereignisse.length === 1, "Normaler Zug 0 -> 4");

r = L.zugSimulieren({ pos: 3 }, 6, null);            /* Landet auf Gans 9 -> nochmal 6 -> 15 */
pruefe(r.pos === 15 && r.ereignisse.some(e => e.typ === "gans"), "Gans 9: nochmal 6 -> 15");

r = L.zugSimulieren({ pos: 0 }, 6, null);            /* Brücke 6 -> 12 */
pruefe(r.pos === 12 && r.ereignisse.some(e => e.typ === "bruecke"), "Brücke 6 -> 12");

r = L.zugSimulieren({ pos: 30 }, 1, null);            /* 31: Kenter-Boot */
pruefe(r.pos === 31 && r.pause === 2 && r.ereignisse.some(e => e.typ === "pause"), "31 = 2 Züge Pause");

r = L.zugSimulieren({ pos: 41 }, 1, null);            /* 42: Dunkelwald */
pruefe(r.pos === 30 && r.ereignisse.some(e => e.typ === "spring"), "42 -> zurück auf 30");

r = L.zugSimulieren({ pos: 57 }, 1, null);            /* 58: Sturm */
pruefe(r.pos === 0 && r.ereignisse.some(e => e.typ === "start"), "58 -> zurück zum Zelt");

r = L.zugSimulieren({ pos: 60 }, 3, null);            /* Exakt aufs Ziel */
pruefe(r.pos === 63 && r.ereignisse.some(e => e.typ === "ziel"), "60+3 = Gewinn auf 63");

r = L.zugSimulieren({ pos: 60 }, 5, null);            /* Rückfedern: 63-2 = 61 */
pruefe(r.pos === 61, "60+5 federt zurück auf 61");

/* Verdrängen: Landet man auf dem anderen Spieler, fliegt dieser ins Zelt */
r = L.zugSimulieren({ pos: 10 }, 3, { name: "Greta", pos: 13 });
pruefe(r.pos === 13 && r.ereignisse.some(e => e.typ === "verdraengt"), "Landen auf Mitspieler wirft ihn ins Zelt");

/* Gans schiebt mit derselben Augenzahl weiter: 48 + 6 -> 54 (Gans) -> 60 */
r = L.zugSimulieren({ pos: 48 }, 6, null);
pruefe(r.pos === 60 && r.ereignisse.filter(e => e.typ === "gans").length === 1, "Gans 54 schiebt 48+6 weiter auf 60");

/* Pause beim Gegner bleibt unangetastet, wenn man woanders landet */
r = L.zugSimulieren({ pos: 5 }, 5, { name: "Greta", pos: 13 });
pruefe(r.pos === 10 && !r.ereignisse.some(e => e.typ === "verdraengt"), "Kein Verdrängen bei Vorbeizug");

/* Bonus-Wurf: 7 + 1 = 8 (Gänse-Turbo) – derselbe Spieler nochmal */
r = L.zugSimulieren({ pos: 7 }, 1, null);
pruefe(r.pos === 8 && r.bonus === true && r.ereignisse.some(e => e.typ === "bonus"), "8 = nochmal würfeln");

/* Sprung auf ein Gänse-Feld schiebt weiter: 13 + 1 = 14 (Marshmallow) → 18 (Gans) → 19 */
r = L.zugSimulieren({ pos: 13 }, 1, null);
pruefe(r.pos === 19 && r.ereignisse.some(e => e.typ === "spring") && r.ereignisse.some(e => e.typ === "gans"),
  "Marshmallow (14) → Gans 18 schiebt auf 19");

/* Grillduft-Kette: 39 + 1 = 40 → 45 (Gans) → 46 */
r = L.zugSimulieren({ pos: 39 }, 1, null);
pruefe(r.pos === 46, "Grillduft (40) → Gans 45 schiebt auf 46");

/* Pech-Sprung: 21 + 1 = 22 (Bienenstock) → zurück auf 17 */
r = L.zugSimulieren({ pos: 21 }, 1, null);
pruefe(r.pos === 17 && !r.bonus, "Bienenstock (22) wirft zurück auf 17");

/* ---------- Komplette Spiele simulieren (bricht immer ab?) ---------- */
console.log("Monte-Carlo: 200 komplette Spiele mit Zufallswürfeln");
let alleZuEnde = true, maxWuerfe = 0;
for (let s = 0; s < 200; s++) {
  const p = [ { name: "A", pos: 0, pause: 0 }, { name: "B", pos: 0, pause: 0 } ];
  let i = 0, wuerfe = 0;
  while (wuerfe < 2000) {
    if (p[i].pause > 0) { p[i].pause--; i = 1 - i; continue; }
    const res = L.zugSimulieren(p[i], L.wuerfle(), p[1 - i]);
    p[i].pos = res.pos; p[i].pause = res.pause;
    /* Verdrängen des Mitspielers nachziehen (wie in der UI) */
    if (res.ereignisse.some(e => e.typ === "verdraengt")) { p[1 - i].pos = 0; }
    wuerfe++;
    if (res.pos === 63) { break; }
    if (!res.bonus) { i = 1 - i; }   /* Bonus-Wurf: derselbe Spieler nochmal */
  }
  if (wuerfe >= 2000) { alleZuEnde = false; }
  maxWuerfe = Math.max(maxWuerfe, wuerfe);
}
pruefe(alleZuEnde, "Alle 200 Spiele enden mit einem Sieger");
pruefe(maxWuerfe < 300, "Spieldauer im Rahmen (max " + maxWuerfe + " Würfe)");

/* ---------- 2) UI-Init mit DOM-Mocks ---------- */
console.log("UI-Smoke-Test (game.js im Mock-DOM):");

function makeNode(id) {
  const node = {
    id: id || "", children: [], style: {}, dataset: {}, title: "",
    textContent: "", _classes: new Set(),
    classList: {
      add: c => node._classes.add(c),
      remove: c => node._classes.delete(c),
      toggle: (c, on) => { on ? node._classes.add(c) : node._classes.delete(c); },
      contains: c => node._classes.has(c)
    },
    addEventListener: () => {},
    setAttribute: () => {},
    appendChild: c => { node.children.push(c); return c; },
    insertBefore: c => { node.children.unshift(c); return c; },
    removeChild: c => { const i = node.children.indexOf(c); if (i >= 0) node.children.splice(i, 1); },
    remove: () => {},
    get firstChild() { return node.children[0] || null; },
    get lastChild() { return node.children[node.children.length - 1] || null; },
    get offsetWidth() { return 50; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 50, height: 50 }),
    set innerHTML(h) { node._inner = h; },
    get innerHTML() { return node._inner || ""; }
  };
  return node;
}
const nodes = {};
const documentMock = {
  getElementById: id => nodes[id] || (nodes[id] = makeNode(id)),
  createElement: tag => makeNode("<" + tag + ">"),
  createElementNS: (ns, tag) => makeNode("<" + tag + ">"),
  body: makeNode("body")
};
const windowMock = {
  addEventListener: () => {},
  GaenseLogik: L
};

/* game.js ist eine IIFE und braucht sofort window/document: eigene VM-Sandbox */
const code = fs.readFileSync(path.join(__dirname, "js", "game.js"), "utf8");
const sandbox = {
  window: windowMock,
  document: documentMock,
  setTimeout: setTimeout, setInterval: setInterval, clearInterval: clearInterval,
  Date, Math, Promise, requestAnimationFrame: () => {},
  parseFloat, console
};
sandbox.window.AudioContext = undefined;
vm.createContext(sandbox);
try {
  vm.runInContext(code + "\n", sandbox, { filename: "game.js" });
  pruefe(true, "game.js initialisiert ohne Fehler (Brett, Figuren, Buttons)");
} catch (err) {
  pruefe(false, "game.js initialisiert ohne Fehler – Abbruch: " + err.message);
}

/* Brett-Struktur: Straßen-SVG + 63 Felder im Zickzack gezeichnet */
const brett = nodes["brett"];
pruefe(brett && brett.children.length === 64, "Straßen-SVG + 63 Felder wurden erzeugt");
const strassenSvg = brett.children[0];
pruefe(strassenSvg.children.length === 2, "Straße besteht aus Band + Mittelstreifen (2 Pfade)");
const erste = brett.children[1], neunte = brett.children[9], zehnte = brett.children[10];
pruefe(String(erste.style.gridColumn) === "1" && String(erste.style.gridRow) === "7", "Feld 1 unten links (Zickzack)");
pruefe(String(neunte.style.gridColumn) === "9", "Feld 1–9 verläuft nach rechts");
pruefe(String(zehnte.style.gridColumn) === "9", "Feld 10 startet rechts (Schlange)");
const ziel = brett.children[63];
pruefe(ziel._classes.has("feld-ziel"), "Feld 63 trägt die Ziel-Optik");

console.log(fehler === 0 ? "\nAlle Tests bestanden ✅" : "\n" + fehler + " Test(s) fehlgeschlagen ❌");
process.exit(fehler === 0 ? 0 : 1);
