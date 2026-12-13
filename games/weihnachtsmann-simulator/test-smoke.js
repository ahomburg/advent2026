/* Smoke-Test: game.js ohne Browser ausfuehren (Logik/Physik/Render-Pfad) */
"use strict";
const fs = require("fs");
const vm = require("vm");

let failures = 0;
function check(name, ok, info) {
  console.log((ok ? "OK   " : "FAIL ") + name + (info ? " – " + info : ""));
  if (!ok) failures++;
}

/* ---------- DOM/Browser-Mocks ---------- */
const noop = () => {};
const makeCtx = () => new Proxy({}, {
  get(t, k) {
    if (k === "canvas") return makeCtx();
    return (...a) => ({ addColorStop: noop, width: 100 });
  },
  set() { return true; },
});
const makeEl = id => ({
  id, textContent: "", innerHTML: "", style: {},
  classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
  addEventListener: noop, appendChild: noop, remove: noop,
});
const els = {};
const documentMock = {
  readyState: "loading",
  getElementById: id => els[id] || (els[id] = makeEl(id)),
  addEventListener: noop,
  createElement: tag => tag === "canvas"
    ? { width: 0, height: 0, getContext: () => makeCtx() }
    : makeEl(tag),
};
const canvasMock = {
  clientWidth: 1280, clientHeight: 720, width: 1280, height: 720,
  getContext: () => makeCtx(),
  addEventListener: noop, style: {},
};
els["game"] = canvasMock;

const windowMock = {
  devicePixelRatio: 1,
  addEventListener: noop,
  requestAnimationFrame: noop,
  AudioContext: undefined,     // Sound im Headless-Test deaktiviert
};

const sandbox = {
  console, Math, document: documentMock, window: windowMock,
  requestAnimationFrame: noop, performance: { now: () => 0 },
  setTimeout, clearTimeout,
};
vm.createContext(sandbox);

/* ---------- game.js laden ---------- */
const code = fs.readFileSync("js/game.js", "utf8");
vm.runInContext(code, sandbox, { filename: "js/game.js" });

const S = windowMock.Sleigh;
check("window.Sleigh exposes API", !!S && !!S.G && !!S.update, typeof S);

const { G, Input, World, CFG } = S;

/* 1. Welt-Aufbau */
S.boot();   // Canvas-Mock anbinden, Welt bauen (rAF ist noop → kein Loop)
check("boot() ohne Browser lauffähig", true);

check("Route: " + (CFG.tori + 1) + " Tore", World.gates.length === CFG.tori + 1,
  "gates=" + World.gates.length);
check("Ziel-Tor ist das letzte", World.gates[World.gates.length - 1].finish === true);
check("Route schreitet fort (z wächst)", World.gates[3].z > World.gates[0].z &&
  World.gates[CFG.tori].z > World.gates[3].z);

const giftHouses = World.houses.filter(h => h.gift);
check("Genug Geschenk-Häuser (≥ Quote+5)", giftHouses.length >= CFG.quote + 5,
  "gift=" + giftHouses.length);
check("Geschenk-Häuser haben Schornstein", giftHouses.every(h => h.chim));
check("Bäume vorhanden", World.trees.length > 100, "trees=" + World.trees.length);

/* Tannen nicht direkt auf der Route */
let treesOnRoute = 0;
for (const t of World.trees) {
  for (let s = 0; s < World.route.length - 1; s++) {
    const a = World.route[s], b = World.route[s + 1];
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
    const u = Math.max(0, Math.min(1, ((t.x - a.x) * dx + (t.z - a.z) * dz) / l2));
    const cx = a.x + dx * u - t.x, cz = a.z + dz * u - t.z;
    if (cx * cx + cz * cz < 8 * 8) { treesOnRoute++; break; }
  }
}
check("Keine Tannen direkt auf der Route (<8m)", treesOnRoute === 0, "aufRoute=" + treesOnRoute);

/* 2. Bot-Flug über die komplette Route */
{
  S.startPlay();
  G.lives = 99;
  let frames = 0, maxFrames = 60 * 200, crashes = 0, lastLives = 99;
  for (; frames < maxFrames; frames++) {
    const gate = World.gates[G.gateIdx];
    if (!gate) break;
    /* Ziel: Tor – oder abweichend dazu ein anstehender Schornstein */
    let tgtX = gate.x, tgtZ = gate.z, targetY = gate.alt;
    let dropFd = 0, dropping = false;
    for (const h of World.houses) {
      if (!h.gift || h.done) continue;
      const fd = (h.chim.x - G.x) * Math.sin(G.yaw) + (h.chim.z - G.z) * Math.cos(G.yaw);
      const lat = (h.chim.x - G.x) * Math.cos(G.yaw) - (h.chim.z - G.z) * Math.sin(G.yaw);
      if (fd > 2 && fd < 90 && Math.abs(lat) < 60) {
        tgtX = h.chim.x; tgtZ = h.chim.z; targetY = h.h + h.roof + 8;
        dropFd = fd; dropping = true;
        break;
      }
    }
    const bearing = Math.atan2(tgtX - G.x, tgtZ - G.z);
    const diff = Math.atan2(Math.sin(bearing - G.yaw), Math.cos(bearing - G.yaw));
    Input.left = diff < -0.03; Input.right = diff > 0.03;
    Input.turbo = Math.abs(diff) < 0.06 && !dropping;
    Input.up = G.y < targetY - 1.5; Input.down = G.y > targetY + 1.5;
    if (dropping && dropFd > 1.5 && dropFd < 5.5) {
      Input.turbo = false;
      Input.dropPressed = true;
    }
    S.update(1 / 60);
    if (G.lives < lastLives) { crashes++; lastLives = G.lives; }
    if (G.state === "win" || G.state === "over") break;
  }
  check("Bot folgt der Route: alle Tore", G.gateIdx >= CFG.tori,
    "tore=" + G.gateIdx + "/" + CFG.tori + " frames=" + frames + " crashes=" + crashes +
    " geschenke=" + G.delivered + " state=" + G.state);
  check("Bot liefert Geschenke aus", G.delivered >= 1, "delivered=" + G.delivered);
}

/* 3. Geschenk-Auslieferung deterministisch */
{
  S.startPlay();
  G.lives = 99;
  const h = World.houses.find(x => x.gift && !x.done);
  G.x = h.chim.x; G.z = h.chim.z; G.y = h.h + h.roof + 10;
  G.invuln = 0; G.vy = 0;
  Input.dropPressed = true;
  for (let i = 0; i < 120; i++) S.update(1 / 60);
  check("Geschenk landet im Schornstein (+1 Lieferung)", G.delivered === 1,
    "delivered=" + G.delivered + " score=" + G.score);
  check("Schornstein-Treffer gibt +150 Punkte", G.score >= 150, "score=" + G.score);
}

/* 4. Crash + Respawn */
{
  S.startPlay();
  G.lives = 3;
  const h = World.houses.find(x => !x.tower);
  G.x = h.x; G.z = h.z; G.y = h.h * 0.5; G.invuln = 0; G.vy = 0;
  const zBefore = G.z;
  S.update(1 / 60);
  check("Crash kostet ein Leben", G.lives === 2, "lives=" + G.lives);
  check("Respawn nach Crash (Position resetiert)", G.invuln > 0 && G.z !== zBefore);
  /* Unverwundbarkeit verhindert Doppel-Crash */
  const lives = G.lives;
  S.update(1 / 60); S.update(1 / 60);
  check("Kein Doppel-Crash durch Unverwundbarkeit", G.lives === lives);
}

/* 5. Game Over bei 0 Leben */
{
  S.startPlay();
  G.lives = 1; G.invuln = 0;
  const h = World.houses.find(x => !x.tower);
  G.x = h.x; G.z = h.z; G.y = h.h * 0.5;
  S.update(1 / 60);
  check("Game Over nach letztem Leben", G.state === "over", G.state);
}

/* 6. Sieg: Quote erfüllt + Ziel-Tor */
{
  S.startPlay();
  G.lives = 99;
  G.delivered = CFG.quote;
  G.gateIdx = World.gates.length - 1;          /* alle Tore passiert */
  const fin = World.gates[World.gates.length - 1];
  G.x = fin.x; G.z = fin.z; G.y = fin.alt;
  G.yaw = fin.yaw; G.invuln = 0;
  const scoreBefore = G.score;
  S.update(1 / 60);
  check("Sieg am Ziel mit erfüllter Quote", G.state === "win", G.state);
  check("Sieg-Bonus wird vergeben", G.score > scoreBefore + 400, G.score + " > " + scoreBefore);
}

/* 7. Ziel ohne Quote → KEIN Sieg, Warnung */
{
  S.startPlay();
  G.delivered = 0;
  G.gateIdx = World.gates.length - 1;          /* Route absolviert … */
  const fin = World.gates[World.gates.length - 1];
  G.x = fin.x; G.z = fin.z; G.y = fin.alt;
  S.update(1 / 60);
  check("Ziel ohne Quote blockiert", G.state === "play" && G.finishWarn > 0, "state=" + G.state);
}

/* 8. Zeitablauf → Game Over */
{
  S.startPlay();
  G.time = 0.01;
  S.update(1 / 60);
  check("Zeitablauf beendet das Spiel", G.state === "over", G.state);
}

/* 9. Bodenkontakt crasht */
{
  S.startPlay();
  G.lives = 3; G.invuln = 0; G.y = 1.6; G.vy = -5;
  S.update(1 / 60);
  check("Schnee-Rutschen crasht", G.lives === 2, "lives=" + G.lives);
}

/* 10. Tor-Logik: Punkte + Zeitbonus */
{
  S.startPlay();
  G.lives = 99;
  const gate = World.gates[0];
  G.x = gate.x; G.z = gate.z; G.y = gate.alt;
  const scoreBefore = G.score, timeBefore = G.time;
  S.update(1 / 60);
  check("Tor-Durchflug: +50 Punkte", G.score === scoreBefore + 50, G.score + "");
  check("Tor-Durchflug: +2s Zeit",
    G.time > timeBefore + 2 - 0.05 && G.time <= timeBefore + 2, G.time + "");
  check("Nächstes Tor aktiv", G.gateIdx === 1, "gateIdx=" + G.gateIdx);
}

/* 11. Render-Pfad läuft headless durch (Mocks) */
{
  let ok = true;
  try {
    for (let i = 0; i < 30; i++) { S.update(1 / 60); S.render(); }
  } catch (e) { ok = false; console.log("   Render-Fehler: " + e.message); }
  check("render() 30 Frames ohne Exception", ok);
}

/* 12. DOM-Integritaet: alle in JS referenzierten IDs existieren in index.html */
const html = fs.readFileSync("index.html", "utf8");
const jsIds = [...new Set([
  ...[...code.matchAll(/\$\("([^"]+)"\)/g)].map(m => m[1]),
  ...[...code.matchAll(/getElementById\("([^"]+)"\)/g)].map(m => m[1]),
])];
const missingIds = jsIds.filter(id => !html.includes('id="' + id + '"'));
check("Alle referenzierten DOM-IDs existieren (" + jsIds.length + ")", missingIds.length === 0,
  missingIds.join(", "));

console.log("");
console.log(failures === 0 ? "ALLE TESTS BESTANDEN" : failures + " TEST(S) FEHLGESCHLAGEN");
process.exit(failures === 0 ? 0 : 1);
