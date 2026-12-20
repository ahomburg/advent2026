/* ============================================================
   Hans the Worm 🪱 – Willy-the-Worm-Klon (Camper-Hans-Edition)
   Türchen 22 des Adventskalenders.

   Klon des Klassikers „Willy the Worm" (1985):
   - Plattformen + Leitern, Hans klettert von unten nach oben
     zum Zelt und entzündet das Lagerfeuer (≈ die Glocke läuten).
   - FallenEiszapfen ❄️ (statt Äpfel) und rutschende Baumstämme 🪵
     (statt Blöcke) müssen vermieden werden – 8 Level.
   - Marshmallows 🍬 geben Punkte, 3 Herzen ❤️, Bestwert im
     localStorage. Kein CDN, keine Abhängigkeiten, Canvas 2D.

   Keine Abhängigkeiten, kein Build, kein Server nötig.
   ============================================================ */
"use strict";

/* ---------------- Utilities ---------------- */

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
const TAU = Math.PI * 2;
const now = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());

const el = (id) => document.getElementById(id);
const boardCanvas = el("board");
const ctx = boardCanvas.getContext("2d");
const badgeLevel = el("badge-level"), badgeScore = el("badge-score");
const badgeLives = el("badge-lives"), badgeBest = el("badge-best");
const overlayStart = el("overlay-start"), overlayMsg = el("overlay-msg");
const msgEmoji = el("msg-emoji"), msgTitle = el("msg-title"), msgText = el("msg-text");
const btnStart = el("btn-start"), btnMsg = el("btn-msg");
const hintEl = el("hint");

/* ---------------- Spielfeld-Konstanten ---------------- */

const TILE = 44, COLS = 14, ROWS = 14;
const W = TILE * COLS, H = TILE * ROWS;
const PLATFORM_ROWS = [13, 11, 9, 7, 5, 3];

/* ---------------- Die 8 Level ---------------- */

/* platforms: [Zeile, x0, x1] (Kacheln, inklusive)
   ladders: { col, top } – verbindet Plattformzeile top und top+2
   goal/start/marsh: { col, row } (row = Plattformzeile, auf der steht)
   blocks: Baumstämme, patrouillieren zwischen x0..x1 auf Zeile row
   icicleMs: Abstand zwischen Eiszapfen, icicleSpeed: Fallgeschw. (Kacheln/s) */

const LEVELS = [
  { name: "Erster Aufstieg",
    platforms: [[13,0,13],[11,0,13],[9,0,13],[7,0,13],[5,0,13],[3,0,13]],
    ladders: [{col:2,top:11},{col:11,top:9},{col:4,top:7},{col:9,top:5},{col:6,top:3}],
    goal: {col:7,row:3}, start: {col:7,row:13},
    marsh: [{col:0,row:13},{col:13,row:11},{col:6,row:9},{col:1,row:5}],
    blocks: [],
    icicleMs: 2600, icicleSpeed: 4.0, ballMs: 4000, ballSpeed: 2.6, ballSpawn: 0, ballMax: 3 },

  { name: "Die erste Lücke",
    platforms: [[13,0,13],[11,0,5],[11,8,13],[9,0,13],[7,2,10],[5,0,4],[5,8,13],[3,0,13]],
    ladders: [{col:2,top:11},{col:5,top:9},{col:11,top:9},{col:4,top:7},{col:10,top:5},{col:2,top:5},{col:3,top:3}],
    goal: {col:1,row:3}, start: {col:7,row:13},
    marsh: [{col:0,row:11},{col:12,row:9},{col:3,row:7},{col:11,row:5}],
    blocks: [{row:9,x0:0,x1:13,speed:1.7,phase:0}],
    icicleMs: 2100, icicleSpeed: 4.2, ballMs: 3600, ballSpeed: 2.8, ballSpawn: 13, ballMax: 3 },

  { name: "Zickzack",
    platforms: [[13,0,13],[11,0,6],[11,8,13],[9,1,12],[7,0,5],[7,7,13],[5,0,3],[5,10,13],[3,0,13]],
    ladders: [{col:4,top:11},{col:10,top:11},{col:1,top:9},{col:12,top:9},{col:2,top:7},{col:11,top:7},{col:1,top:5},{col:12,top:5},{col:2,top:3},{col:12,top:3}],
    goal: {col:7,row:3}, start: {col:7,row:13},
    marsh: [{col:0,row:11},{col:9,row:9},{col:4,row:7},{col:11,row:5}],
    blocks: [{row:9,x0:1,x1:12,speed:1.9,phase:0},{row:7,x0:7,x1:13,speed:2.1,phase:0.5}],
    icicleMs: 1800, icicleSpeed: 4.4, ballMs: 3200, ballSpeed: 3.0, ballSpawn: 0, ballMax: 4 },

  { name: "Eiszapfen-Gasse",
    platforms: [[13,0,13],[11,1,12],[9,0,4],[9,7,13],[7,0,9],[5,4,13],[3,0,7],[3,10,13]],
    ladders: [{col:6,top:11},{col:2,top:9},{col:12,top:9},{col:8,top:7},{col:0,top:7},{col:6,top:5},{col:5,top:3}],
    goal: {col:1,row:3}, start: {col:3,row:13},
    marsh: [{col:10,row:11},{col:2,row:9},{col:7,row:7},{col:13,row:5}],
    blocks: [{row:7,x0:0,x1:9,speed:2.2,phase:0},{row:11,x0:1,x1:12,speed:1.8,phase:0.3}],
    icicleMs: 1500, icicleSpeed: 4.6, ballMs: 2800, ballSpeed: 3.2, ballSpawn: 13, ballMax: 4 },

  { name: "Sägepicker",
    platforms: [[13,0,13],[11,0,8],[9,4,13],[7,0,10],[5,3,13],[3,0,11]],
    ladders: [{col:6,top:11},{col:4,top:9},{col:7,top:9},{col:8,top:7},{col:5,top:5},{col:10,top:5},{col:4,top:3},{col:9,top:3}],
    goal: {col:0,row:3}, start: {col:1,row:13},
    marsh: [{col:0,row:11},{col:12,row:9},{col:2,row:7},{col:12,row:5}],
    blocks: [{row:9,x0:4,x1:13,speed:2.4,phase:0},{row:5,x0:3,x1:13,speed:2.0,phase:0.5}],
    icicleMs: 1300, icicleSpeed: 4.8, ballMs: 2400, ballSpeed: 3.4, ballSpawn: 11, ballMax: 4 },

  { name: "Baumstamm-Allee",
    platforms: [[13,0,13],[11,2,13],[9,0,11],[7,2,13],[5,0,11],[3,2,13]],
    ladders: [{col:5,top:11},{col:9,top:11},{col:3,top:9},{col:10,top:9},{col:5,top:7},{col:8,top:7},{col:3,top:5},{col:10,top:5},{col:5,top:3},{col:9,top:3}],
    goal: {col:13,row:3}, start: {col:0,row:13},
    marsh: [{col:13,row:11},{col:0,row:9},{col:13,row:7},{col:0,row:5}],
    blocks: [{row:11,x0:2,x1:13,speed:2.6,phase:0},{row:7,x0:2,x1:13,speed:2.6,phase:0.33},{row:5,x0:0,x1:11,speed:2.2,phase:0.66}],
    icicleMs: 1200, icicleSpeed: 5.0, ballMs: 2000, ballSpeed: 3.6, ballSpawn: 2, ballMax: 5 },

  { name: "Frostiger Grat",
    platforms: [[13,0,13],[11,0,4],[11,9,13],[9,2,11],[7,0,6],[7,10,13],[5,2,8],[3,0,13]],
    ladders: [{col:2,top:11},{col:11,top:11},{col:4,top:9},{col:10,top:9},{col:5,top:7},{col:11,top:7},{col:6,top:5},{col:4,top:3}],
    goal: {col:0,row:3}, start: {col:6,row:13},
    marsh: [{col:0,row:11},{col:11,row:9},{col:12,row:7},{col:3,row:5}],
    blocks: [{row:9,x0:2,x1:11,speed:2.8,phase:0},{row:5,x0:2,x1:8,speed:3.0,phase:0.5}],
    icicleMs: 1000, icicleSpeed: 5.2, ballMs: 1700, ballSpeed: 3.8, ballSpawn: 13, ballMax: 5 },

  { name: "Gipfelsturm",
    platforms: [[13,0,13],[11,0,3],[11,6,9],[11,12,13],[9,0,13],[7,1,7],[7,9,13],[5,0,4],[5,8,13],[3,0,13]],
    ladders: [{col:1,top:11},{col:7,top:11},{col:13,top:11},{col:3,top:9},{col:8,top:9},{col:12,top:9},{col:4,top:7},{col:11,top:7},{col:2,top:5},{col:10,top:5},{col:1,top:3},{col:12,top:3}],
    goal: {col:6,row:3}, start: {col:6,row:13},
    marsh: [{col:2,row:11},{col:8,row:11},{col:0,row:9},{col:6,row:7},{col:3,row:5}],
    blocks: [{row:9,x0:0,x1:13,speed:3.2,phase:0},{row:7,x0:1,x1:7,speed:3.0,phase:0.25},{row:7,x0:9,x1:13,speed:3.4,phase:0.6},{row:5,x0:8,x1:13,speed:3.2,phase:0.4}],
    icicleMs: 800, icicleSpeed: 5.4, ballMs: 1400, ballSpeed: 4.2, ballSpawn: 13, ballMax: 6 },
];

/* ---------------- Level-Geometrie (abgeleitet) ---------------- */

/* Plattform-Segmente je Zeile, fürs Laufen & Kollidieren */
function segAt(level, row, col) {
  for (const p of level.platforms)
    if (p[0] === row && col >= p[1] && col <= p[2]) return p;
  return null;
}

function ladderAt(level, col, top) {
  for (const l of level.ladders) if (l.col === col && l.top === top) return l;
  return null;
}

/* Läuft Spieler (auf row) in Richtung dx über col hinaus? → Kante = Kachel x0/x1 */
function walkBounds(level, row, x) {
  const col = clamp(Math.floor(x / TILE), 0, COLS - 1);
  const seg = segAt(level, row, col);
  if (!seg) return null;
  return { x0: seg[1], x1: seg[2] };
}

/* Spalten, über denen Eiszapfen sinnvoll fallen (irgendeine Plattform darunter) */
function icicleColumns(level) {
  const cols = new Set();
  for (const p of level.platforms)
    for (let c = p[1]; c <= p[2]; c++) cols.add(c);
  return [...cols];
}

/* ---------------- Level prüfen (für Tests) ---------------- */

function validateLevel(level) {
  const errors = [];
  const onPlat = (t, what) => {
    if (!segAt(level, t.row, t.col)) errors.push(what + " (" + t.col + "," + t.row + ") steht auf keiner Plattform");
  };
  onPlat(level.goal, "Ziel");
  onPlat(level.start, "Start");
  for (const m of level.marsh) onPlat(m, "Marshmallow");
  for (const l of level.ladders) {
    if (!segAt(level, l.top, l.col))
      errors.push("Leiter (" + l.col + ", top " + l.top + ") oben ohne Plattform");
    if (!segAt(level, l.top + 2, l.col))
      errors.push("Leiter (" + l.col + ", top " + l.top + ") unten ohne Plattform");
  }
  for (const b of level.blocks) {
    const seg = segAt(level, b.row, b.x0);
    if (!seg) errors.push("Baumstamm-Zeile " + b.row + " ohne Plattform bei x0");
    else if (b.x0 < seg[1] || b.x1 > seg[2])
      errors.push("Baumstamm (" + b.row + ") läuft über Plattformrand");
    if (!segAt(level, b.row, b.x1)) errors.push("Baumstamm-Zeile " + b.row + " ohne Plattform bei x1");
  }
  if (!segAt(level, 3, level.ballSpawn))
    errors.push("Schneeball-Spawnpunkt (" + level.ballSpawn + ") liegt auf keiner Plattform");
  if (!(level.ballMs > 0) || !(level.ballSpeed > 0) || !(level.ballMax > 0))
    errors.push("Schneeball-Parameter unvollständig");
  if (!findPath(level, level.start, level.goal))
    errors.push("Ziel ist vom Start aus nicht erreichbar");
  for (const m of level.marsh)
    if (!findPath(level, level.start, m)) errors.push("Marshmallow (" + m.col + "," + m.row + ") nicht erreichbar");
  return errors;
}

/* BFS über Plattform-Segmente + Leitern: Weg von a nach b? */
function findPath(level, a, b) {
  /* Knoten = Plattform-Segmente; Kante = Leiter zwischen Zeilen top/top+2 */
  const segs = level.platforms.map((p, i) => ({ p, i }));
  const adj = segs.map(() => []);
  for (const l of level.ladders) {
    const ia = segs.findIndex((s) => s.p[0] === l.top && l.col >= s.p[1] && l.col <= s.p[2]);
    const ib = segs.findIndex((s) => s.p[0] === l.top + 2 && l.col >= s.p[1] && l.col <= s.p[2]);
    if (ia >= 0 && ib >= 0) { adj[ia].push(ib); adj[ib].push(ia); }
  }
  const findSeg = (t) => segs.findIndex((s) => s.p[0] === t.row && t.col >= s.p[1] && t.col <= s.p[2]);
  const sa = findSeg(a), sb = findSeg(b);
  if (sa < 0 || sb < 0) return null;
  const prev = new Array(segs.length).fill(-1);
  const queue = [sa];
  prev[sa] = sa;
  while (queue.length) {
    const cur = queue.shift();
    if (cur === sb) break;
    for (const nx of adj[cur])
      if (prev[nx] < 0) { prev[nx] = cur; queue.push(nx); }
  }
  if (prev[sb] < 0) return null;
  const path = [];
  let cur = sb;
  while (cur !== sa) { path.push(segs[cur].p); cur = prev[cur]; }
  path.push(segs[sa].p);
  return path.reverse();
}

/* ---------------- Spielzustand ---------------- */

const LS_KEY = "advent2026-hans-worm";
const WALK_SPEED = 3.4 * TILE;      // px/s
const CLIMB_SPEED = 2.3 * TILE;
const P_HALF_W = TILE * 0.36;
const P_HEIGHT = TILE * 1.12;
const BALL_R = TILE * 0.42;         // Schneeball-Radius
const BALL_G = 900;                // Fall-Beschleunigung px/s²
const BALL_LADDER_CHANCE = 0.7;    // Wahrscheinlichkeit, an einer Leiter herunterzufallen

let levelIdx = 0;
let score = 0, lives = 3, best = 0;
let mode = "start";                  // start | play | dying | done | over | won | pause
let freezeT = 0;                     // Timer für Zwischenzustände
let levelTime = 0;
let icicleTimer = 0;
let levelIntro = 0;

const player = { x: 0, y: 0, row: 13, state: "walk", dir: 1, anim: 0, ladder: null };
let icicles = [];                   // {x, y, vy}
let logs = [];                      // {row, x, dir, speed, x0, x1}
let balls = [];                      // Schneebälle {x, y, row, dir, speed, state, vy, fallCol, angle}
let ballTimer = 0;
let marsh = [];                      // {col, row, taken}
let shards = [];                     // Splitter-Partikel {x,y,vx,vy,t}
const keys = { left: false, right: false, up: false, down: false };

function loadBest() {
  try { best = parseInt(localStorage.getItem(LS_KEY) || "0", 10) || 0; } catch (e) { best = 0; }
}
function saveBest() {
  try { localStorage.setItem(LS_KEY, String(best)); } catch (e) { /* egal */ }
}

function level() { return LEVELS[levelIdx]; }

function spawnX(col) { return col * TILE + TILE / 2; }

function setupLevel(idx) {
  levelIdx = idx;
  const lv = LEVELS[idx];
  player.x = spawnX(lv.start.col);
  player.y = lv.start.row * TILE;
  player.row = lv.start.row;
  player.state = "walk";
  player.dir = 1;
  icicles = [];
  shards = [];
  balls = [];
  ballTimer = 1400;                 /* erster Schneeball kommt bald */
  icicleTimer = 500;
  levelTime = 0;
  levelIntro = 1.6;
  logs = lv.blocks.map((b) => ({
    row: b.row, speed: b.speed,
    x0: b.x0 * TILE + TILE / 2, x1: b.x1 * TILE + TILE / 2,
    x: (b.x0 + (b.x1 - b.x0) * b.phase) * TILE + TILE / 2,
    dir: 1, w: TILE * 0.95,
  }));
  marsh = lv.marsh.map((m) => ({ col: m.col, row: m.row, taken: false }));
  updateBadge();
}

function updateBadge() {
  badgeLevel.textContent = "Level " + (levelIdx + 1) + " / " + LEVELS.length;
  badgeScore.textContent = "🏕️ " + score + " Punkte";
  badgeLives.textContent = lives > 0 ? "❤️".repeat(lives) : "💔";
  badgeBest.textContent = "🏆 Best: " + Math.max(best, score);
}

function addScore(n) {
  score += n;
  updateBadge();
}

/* ---------------- Eingabe ---------------- */

function setKey(name, down) {
  if (name in keys) keys[name] = down;
}

document.addEventListener("keydown", (e) => {
  const k = e.key;
  let used = true;
  if (k === "ArrowLeft" || k === "a" || k === "A") setKey("left", true);
  else if (k === "ArrowRight" || k === "d" || k === "D") setKey("right", true);
  else if (k === "ArrowUp" || k === "w" || k === "W") setKey("up", true);
  else if (k === "ArrowDown" || k === "s" || k === "S") setKey("down", true);
  else if (k === "p" || k === "P") togglePause();
  else if (k === "Enter" && !overlayStart.classList.contains("hidden")) startGame();
  else if (k === "Enter" && !overlayMsg.classList.contains("hidden")) btnMsg.click();
  else used = false;
  if (used) e.preventDefault();
});
document.addEventListener("keyup", (e) => {
  const k = e.key;
  if (k === "ArrowLeft" || k === "a" || k === "A") setKey("left", false);
  else if (k === "ArrowRight" || k === "d" || k === "D") setKey("right", false);
  else if (k === "ArrowUp" || k === "w" || k === "W") setKey("up", false);
  else if (k === "ArrowDown" || k === "s" || k === "S") setKey("down", false);
});

/* Touch-Knöpfe */
function bindTouch(id, name) {
  const b = el(id);
  b.addEventListener("pointerdown", (e) => { e.preventDefault(); setKey(name, true); });
  b.addEventListener("pointerup", () => setKey(name, false));
  b.addEventListener("pointercancel", () => setKey(name, false));
  b.addEventListener("pointerleave", () => setKey(name, false));
}
bindTouch("t-left", "left");
bindTouch("t-right", "right");
bindTouch("t-up", "up");
bindTouch("t-down", "down");

/* ---------------- Overlays ---------------- */

let msgCb = null;
function showMsg(emoji, title, text, btnLabel, cb) {
  msgEmoji.textContent = emoji;
  msgTitle.textContent = title;
  msgText.textContent = text;
  btnMsg.textContent = btnLabel;
  msgCb = cb;
  overlayMsg.classList.remove("hidden");
}
btnMsg.addEventListener("click", () => { if (msgCb) msgCb(); });
function hideMsg() { overlayMsg.classList.add("hidden"); }

function startGame() {
  overlayStart.classList.add("hidden");
  hideMsg();
  score = 0;
  lives = 3;
  setupLevel(0);
  mode = "play";
  updateBadge();
}

function togglePause() {
  if (mode === "play") {
    mode = "pause";
    showMsg("⏸️", "Pause", "Hans macht Verschnaufpause am Baum – weiter geht's mit einem Klick.", "▶ Weiterspielen", () => { hideMsg(); mode = "play"; });
  } else if (mode === "pause") {
    hideMsg();
    mode = "play";
  }
}

function levelDone() {
  mode = "done";
  freezeT = 0;
  const bonus = 400 + lives * 100;
  addScore(bonus);
  beep(523, 0.12); setTimeout(() => beep(659, 0.12), 120); setTimeout(() => beep(784, 0.12), 240); setTimeout(() => beep(1046, 0.25), 360);
  const last = levelIdx === LEVELS.length - 1;
  if (last) {
    if (score > best) { best = score; saveBest(); }
    mode = "won";
    showMsg("🏆", "Gipfel gestürmt!", "Alle " + LEVELS.length + " Level geschafft! Hans sitzt jetzt am Lagerfeuer mit " + score + " Punkten. Bestwert: " + best + ".", "🔄 Nochmal spielen", () => startGame());
  } else {
    showMsg("🔥", "Lagerfeuer entzündet!", "Level " + (levelIdx + 1) + " geschafft! +" + bonus + " Punkte (inkl. Herz-Bonus). Nächster Level: „" + LEVELS[levelIdx + 1].name + "“.", "▶ Level " + (levelIdx + 2), () => { hideMsg(); setupLevel(levelIdx + 1); mode = "play"; });
  }
  updateBadge();
}

function hitPlayer() {
  if (mode !== "play") return false;
  lives--;
  updateBadge();
  beep(110, 0.3, "sawtooth");
  if (lives <= 0) {
    mode = "over";
    if (score > best) { best = score; saveBest(); }
    showMsg("🥶", "Eiskalt erwischt!", "Hans ist abgerutscht – alle Herzen weg. Punkte: " + score + (score >= best ? " – neuer Bestwert! 🏆" : " (Bestwert: " + best + ")") + ".", "🔄 Neuer Versuch", () => startGame());
  } else {
    mode = "dying";
    freezeT = 1.0;
  }
  return true;
}

/* ---------------- Kollision ---------------- */

function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

function playerRect() {
  return { x: player.x - P_HALF_W, y: player.y - P_HEIGHT, w: P_HALF_W * 2, h: P_HEIGHT };
}

/* ---------------- Simulation ---------------- */

function spawnBall() {
  const lv = level();
  const b = {
    x: spawnX(lv.ballSpawn), y: 3 * TILE - BALL_R, row: 3,
    dir: Math.random() < 0.5 ? -1 : 1, speed: lv.ballSpeed,
    state: "roll", vy: 0, fallCol: lv.ballSpawn, angle: 0,
  };
  balls.push(b);
  return b;
}

/* Ein Schneeball: rollt, fällt an Lücken/Leitern und landet auf der
   nächsten Plattform – am Boden rollt er zur Wand und verschwindet. */
function updateBall(b, dt, lv) {
  if (b.state === "roll") {
    b.x += b.dir * b.speed * TILE * dt;
    b.angle += (b.dir * b.speed * TILE * dt) / BALL_R;
    /* An einer Leiter zufällig hinunter (wie die Fässer bei Donkey Kong) */
    const ladder = lv.ladders.find((l) =>
      l.top === b.row && Math.abs(b.x - spawnX(l.col)) < TILE * 0.45);
    if (ladder && Math.random() < BALL_LADDER_CHANCE) {
      b.state = "fall"; b.vy = 0; b.fallCol = ladder.col; b.x = spawnX(ladder.col);
      return;
    }
    /* Plattform unter dem Ball weg? (Lücke) → fallen lassen */
    const col = clamp(Math.floor(b.x / TILE), 0, COLS - 1);
    const seg = segAt(lv, b.row, col);
    if (!seg) {
      b.state = "fall"; b.vy = 0; b.fallCol = col;
      return;
    }
    /* Wand: am Boden verschwinden, sonst abprallen */
    const lo = seg[1] * TILE, hi = (seg[2] + 1) * TILE;
    if (b.x < lo + BALL_R) {
      if (seg[1] === 0) {
        if (b.row === 13) { b.dead = true; return; }
        b.x = lo + BALL_R; b.dir = 1;
      }
    } else if (b.x > hi - BALL_R) {
      if (seg[2] === COLS - 1) {
        if (b.row === 13) { b.dead = true; return; }
        b.x = hi - BALL_R; b.dir = -1;
      }
    }
  } else if (b.state === "fall") {
    b.vy += BALL_G * dt;
    b.y += b.vy * dt;
    /* Nächste Plattform unter der Fallspalte suchen (von oben nach unten) */
    const col = clamp(b.fallCol, 0, COLS - 1);
    for (let ri = PLATFORM_ROWS.length - 1; ri >= 0; ri--) {
      const r2 = PLATFORM_ROWS[ri];          /* aufsteigend: 5, 7, 9, … */
      if (r2 <= b.row) continue;
      if (!segAt(lv, r2, col)) continue;
      const platTop = r2 * TILE;
      if (b.y + BALL_R >= platTop) {
        b.y = platTop - BALL_R;
        b.row = r2;
        b.state = "roll";
        b.dir = Math.random() < 0.5 ? -1 : 1;
        return;
      }
      break;   /* nächste freie Ebene liegt noch unter uns – weiterfallen */
    }
    if (b.y - BALL_R > H) b.dead = true;
  }
}

function spawnIcicle(col) {
  const lv = level();
  const cols = icicleColumns(lv);
  const c = (col === undefined || col === null) ? cols[Math.floor(Math.random() * cols.length)] : col;
  icicles.push({ x: spawnX(c), y: -TILE * 0.6, vy: lv.icicleSpeed * TILE });
  return icicles[icicles.length - 1];
}

function update(dt) {
  if (mode === "dying") {
    freezeT -= dt;
    if (freezeT <= 0) {
      const lv = level();
      player.x = spawnX(lv.start.col);
      player.y = lv.start.row * TILE;
      player.row = lv.start.row;
      player.state = "walk";
      icicles = [];
      balls = [];
      for (const lg of logs) lg.x = lg.x0 + ((lg.x - lg.x0 + 7 * TILE) % (lg.x1 - lg.x0));
      mode = "play";
    }
    return;
  }
  if (mode !== "play") return;

  const lv = level();
  levelTime += dt;
  if (levelIntro > 0) levelIntro -= dt;

  /* --- Spieler --- */
  if (player.state === "walk") {
    let dx = 0;
    if (keys.left) dx -= 1;
    if (keys.right) dx += 1;
    if (dx !== 0) {
      player.dir = dx;
      /* Auf dem aktuellen Plattform-Segment bleiben – Lücken blockieren */
      const col0 = clamp(Math.floor(player.x / TILE), 0, COLS - 1);
      const seg = segAt(lv, player.row, col0);
      player.x += dx * WALK_SPEED * dt;
      player.anim += dt * 10;
      if (seg)
        player.x = clamp(player.x, seg[1] * TILE + P_HALF_W, (seg[2] + 1) * TILE - P_HALF_W);
      else
        player.x = clamp(player.x, P_HALF_W, W - P_HALF_W);
    } else {
      player.anim = 0;
    }
    /* Leiter suchen: hoch (top = row-2) oder runter (top = row, führt zu row+2) */
    const tryLadder = (top) => {
      const near = lv.ladders.find((l) =>
        l.top === top && Math.abs(player.x - spawnX(l.col)) < TILE * 0.7 &&
        segAt(lv, l.top, l.col) && segAt(lv, l.top + 2, l.col));
      if (near) { player.ladder = near; player.x = spawnX(near.col); player.state = "climb"; return true; }
      return false;
    };
    if (keys.up && player.row - 2 >= 0) tryLadder(player.row - 2);
    else if (keys.down && player.row + 2 <= ROWS - 1) tryLadder(player.row);
  } else if (player.state === "climb") {
    const l = player.ladder;
    const topY = l.top * TILE, botY = (l.top + 2) * TILE;
    let dy = 0;
    if (keys.up) dy -= 1;
    if (keys.down) dy += 1;
    player.y += dy * CLIMB_SPEED * dt;
    player.y = clamp(player.y, topY, botY);
    if (player.y <= topY) { player.row = l.top; player.state = "walk"; player.ladder = null; }
    else if (player.y >= botY) { player.row = l.top + 2; player.state = "walk"; player.ladder = null; }
  }

  /* --- Eiszapfen --- */
  icicleTimer -= dt * 1000;
  if (icicleTimer <= 0) {
    spawnIcicle();
    icicleTimer = lv.icicleMs * (0.75 + Math.random() * 0.5);
  }
  for (const ic of icicles) ic.y += ic.vy * dt;
  /* Auf Plattform zerschellen */
  icicles = icicles.filter((ic) => {
    const col = Math.floor(ic.x / TILE);
    const row = Math.floor((ic.y + TILE * 0.5) / TILE);
    const seg = PLATFORM_ROWS.includes(row) ? segAt(lv, row, col) : null;
    const platY = row * TILE;
    if (seg && ic.y + TILE * 0.55 >= platY && ic.y < platY + TILE) {
      for (let i = 0; i < 5; i++)
        shards.push({ x: ic.x, y: platY, vx: (Math.random() - 0.5) * 90, vy: -Math.random() * 120, t: 0.5 });
      beep(180, 0.06, "triangle");
      return false;
    }
    return ic.y < H + TILE;
  });
  for (const s of shards) { s.t -= dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 300 * dt; }
  shards = shards.filter((s) => s.t > 0);

  /* --- Baumstämme --- */
  for (const lg of logs) {
    lg.x += lg.dir * lg.speed * TILE * dt;
    if (lg.x > lg.x1) { lg.x = lg.x1; lg.dir = -1; }
    if (lg.x < lg.x0) { lg.x = lg.x0; lg.dir = 1; }
  }

  /* --- Schneebälle --- */
  ballTimer -= dt * 1000;
  if (ballTimer <= 0 && balls.length < lv.ballMax) {
    spawnBall();
    ballTimer = lv.ballMs * (0.75 + Math.random() * 0.5);
  }
  for (const b of balls) updateBall(b, dt, lv);
  balls = balls.filter((b) => !b.dead);

  /* --- Marshmallows --- */
  const pr = playerRect();
  for (const m of marsh) {
    if (m.taken) continue;
    const mx = spawnX(m.col) - TILE * 0.3, my = m.row * TILE - TILE * 0.85;
    if (rectsOverlap(pr.x, pr.y, pr.w, pr.h, mx, my, TILE * 0.6, TILE * 0.65)) {
      m.taken = true;
      addScore(50);
      beep(880, 0.1);
    }
  }

  /* --- Treffer --- */
  for (const ic of icicles) {
    if (rectsOverlap(pr.x, pr.y, pr.w, pr.h, ic.x - TILE * 0.28, ic.y, TILE * 0.56, TILE * 0.75)) {
      hitPlayer();
      return;
    }
  }
  for (const lg of logs) {
    if (rectsOverlap(pr.x, pr.y, pr.w, pr.h, lg.x - lg.w / 2, lg.row * TILE - TILE * 0.92, lg.w, TILE * 0.92)) {
      hitPlayer();
      return;
    }
  }
  for (const b of balls) {
    if (rectsOverlap(pr.x, pr.y, pr.w, pr.h, b.x - BALL_R, b.y - BALL_R, BALL_R * 2, BALL_R * 2)) {
      hitPlayer();
      return;
    }
  }

  /* --- Ziel --- */
  const g = lv.goal;
  if (player.row === g.row && Math.abs(player.x - spawnX(g.col)) < TILE * 0.8) {
    levelDone();
  }
}

/* ---------------- Sound ---------------- */

let AC = null;
function beep(freq, dur, type, vol) {
  try {
    if (typeof window === "undefined") return;
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type || "square";
    o.frequency.value = freq;
    g.gain.setValueAtTime((vol || 0.5) * 0.15, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + (dur || 0.1));
    o.connect(g); g.connect(AC.destination);
    o.start(); o.stop(AC.currentTime + (dur || 0.1));
  } catch (e) { /* kein Audio – egal */ }
}

/* ---------------- Zeichnen ---------------- */

const imgStand = (typeof Image !== "undefined") ? new Image() : null;
const imgWalk = (typeof Image !== "undefined") ? new Image() : null;
if (imgStand) imgStand.src = "images/character/hans-standing.png";
if (imgWalk) imgWalk.src = "images/character/hans-walking.png";

const stars = [];
(function initStars() {
  let seed = 22;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let i = 0; i < 40; i++) stars.push({ x: rnd() * W, y: rnd() * H * 0.6, r: 0.5 + rnd() * 1.3 });
})();

function drawHans(t) {
  const h = P_HEIGHT, w = TILE * 0.72;
  const px = player.x, py = player.y;
  ctx.save();
  ctx.translate(px, py);
  ctx.scale(player.dir < 0 ? -1 : 1, 1);
  const walking = player.state === "walk" && (keys.left || keys.right);
  const img = walking && imgWalk && imgWalk.complete && imgWalk.naturalWidth > 0
    ? imgWalk : (imgStand && imgStand.complete && imgStand.naturalWidth > 0 ? imgStand : null);
  if (img) {
    ctx.drawImage(img, -w / 2, -h, w, h);
  } else {
    /* Fallback: kleiner Camper */
    ctx.fillStyle = "#e8b04b";
    ctx.fillRect(-w / 2, -h * 0.75, w, h * 0.75);
    ctx.fillStyle = "#f2c8a0";
    ctx.beginPath(); ctx.arc(0, -h * 0.78, w * 0.3, 0, TAU); ctx.fill();
    ctx.fillStyle = "#c0392b";
    ctx.fillRect(-w * 0.4, -h * 0.95, w * 0.8, h * 0.12);
  }
  ctx.restore();
  if (mode === "dying") {
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t * 30);
    ctx.fillStyle = "#ff5040";
    ctx.beginPath(); ctx.arc(px, py - h * 0.5, w * 0.7, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawTent(lv, t) {
  const g = lv.goal;
  const gx = spawnX(g.col), gy = g.row * TILE;
  /* Zelt */
  ctx.fillStyle = "#d95f2b";
  ctx.beginPath();
  ctx.moveTo(gx - TILE * 0.95, gy);
  ctx.lineTo(gx, gy - TILE * 1.5);
  ctx.lineTo(gx + TILE * 0.95, gy);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#7a3416";
  ctx.beginPath();
  ctx.moveTo(gx - TILE * 0.32, gy);
  ctx.lineTo(gx, gy - TILE * 0.62);
  ctx.lineTo(gx + TILE * 0.32, gy);
  ctx.closePath(); ctx.fill();
  /* Lagerfeuer flackert */
  const fl = 0.7 + 0.3 * Math.sin(t * 9) + 0.1 * Math.sin(t * 23);
  ctx.fillStyle = "rgba(255,150,40," + (0.25 * fl) + ")";
  ctx.beginPath(); ctx.arc(gx, gy - TILE * 0.1, TILE * 1.4, 0, TAU); ctx.fill();
  ctx.fillStyle = "#ff9a2a";
  ctx.beginPath();
  ctx.moveTo(gx - TILE * 0.22, gy);
  ctx.quadraticCurveTo(gx, gy - TILE * 0.7 * fl, gx + TILE * 0.22, gy);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ffd76a";
  ctx.beginPath();
  ctx.moveTo(gx - TILE * 0.1, gy);
  ctx.quadraticCurveTo(gx, gy - TILE * 0.42 * fl, gx + TILE * 0.1, gy);
  ctx.closePath(); ctx.fill();
}

function draw(t) {
  const lv = level();
  /* Hintergrund */
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#0d1a2e");
  grad.addColorStop(1, "#1b2f47");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  for (const s of stars) { ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill(); }

  /* Plattformen */
  for (const p of lv.platforms) {
    const y = p[0] * TILE, x = p[1] * TILE, w = (p[2] - p[1] + 1) * TILE;
    ctx.fillStyle = "#5d422e";
    ctx.fillRect(x, y, w, TILE * 0.34);
    ctx.fillStyle = "#eaf2fb";
    ctx.fillRect(x, y, w, TILE * 0.12);
  }
  /* Leitern */
  for (const l of lv.ladders) {
    const x = spawnX(l.col), y0 = l.top * TILE, y1 = (l.top + 2) * TILE;
    ctx.strokeStyle = "#8a6b46";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - TILE * 0.26, y0); ctx.lineTo(x - TILE * 0.26, y1);
    ctx.moveTo(x + TILE * 0.26, y0); ctx.lineTo(x + TILE * 0.26, y1);
    for (let i = 1; i <= 5; i++) {
      const yy = y0 + ((y1 - y0) * i) / 6;
      ctx.moveTo(x - TILE * 0.26, yy); ctx.lineTo(x + TILE * 0.26, yy);
    }
    ctx.stroke();
  }
  /* Marshmallows */
  for (const m of marsh) {
    if (m.taken) continue;
    const mx = spawnX(m.col), my = m.row * TILE;
    ctx.fillStyle = "#fdf6ee";
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(mx - TILE * 0.28, my - TILE * 0.9, TILE * 0.56, TILE * 0.6, 6) : ctx.rect(mx - TILE * 0.28, my - TILE * 0.9, TILE * 0.56, TILE * 0.6);
    ctx.fill();
    ctx.strokeStyle = "#d9c9b4"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "#3b2a1c";
    ctx.fillRect(mx - 1.5, my - TILE * 0.3, 3, TILE * 0.3);
  }
  /* Eiszapfen */
  for (const ic of icicles) {
    ctx.fillStyle = "#bfe6ff";
    ctx.beginPath();
    ctx.moveTo(ic.x - TILE * 0.24, ic.y);
    ctx.lineTo(ic.x + TILE * 0.24, ic.y);
    ctx.lineTo(ic.x, ic.y + TILE * 0.7);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.fillRect(ic.x - TILE * 0.18, ic.y, TILE * 0.1, TILE * 0.3);
  }
  /* Splitter */
  ctx.fillStyle = "#cfeaff";
  for (const s of shards) { ctx.fillRect(s.x - 1.5, s.y - 1.5, 3, 3); }
  /* Schneebälle */
  for (const b of balls) {
    ctx.fillStyle = "#f4f9ff";
    ctx.beginPath(); ctx.arc(b.x, b.y, BALL_R, 0, TAU); ctx.fill();
    ctx.strokeStyle = "#c6d8ea"; ctx.lineWidth = 2; ctx.stroke();
    /* Roll-Markierung: zwei Punkte, die mit dem Ball rotieren */
    ctx.fillStyle = "#b8cbe0";
    for (const off of [0, Math.PI / 2]) {
      const a = b.angle + off;
      ctx.beginPath();
      ctx.arc(b.x + Math.cos(a) * BALL_R * 0.55, b.y + Math.sin(a) * BALL_R * 0.55, 2.6, 0, TAU);
      ctx.fill();
    }
  }
  /* Baumstämme */
  for (const lg of logs) {
    const y = lg.row * TILE;
    ctx.fillStyle = "#7c5230";
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(lg.x - lg.w / 2, y - TILE * 0.92, lg.w, TILE * 0.86, 10) : ctx.rect(lg.x - lg.w / 2, y - TILE * 0.92, lg.w, TILE * 0.86);
    ctx.fill();
    ctx.fillStyle = "#9c6f47";
    ctx.beginPath(); ctx.arc(lg.x - lg.w / 2 + 6, y - TILE * 0.49, 5, 0, TAU); ctx.fill();
    ctx.fillStyle = "#5d3c22";
    for (let k = -1; k <= 1; k++) ctx.fillRect(lg.x + k * lg.w * 0.22 - 2, y - TILE * 0.92, 4, TILE * 0.86);
  }
  drawTent(lv, t);
  drawHans(t);

  /* Level-Intro */
  if (levelIntro > 0 && (mode === "play" || mode === "dying")) {
    ctx.globalAlpha = clamp(levelIntro, 0, 1);
    ctx.fillStyle = "rgba(10,18,30,0.65)";
    ctx.fillRect(0, H / 2 - 44, W, 88);
    ctx.fillStyle = "#ffe9c9";
    ctx.font = "700 28px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Level " + (levelIdx + 1) + ": " + lv.name, W / 2, H / 2 + 10);
    ctx.globalAlpha = 1;
  }
}

/* ---------------- Render-Loop ---------------- */

let lastT = now();
function frame() {
  const t = now();
  let dt = (t - lastT) / 1000;
  lastT = t;
  dt = Math.min(dt, 0.05);
  if (mode === "play" || mode === "dying") update(dt);
  draw(t / 1000);
}

btnStart.addEventListener("click", startGame);

/* ---------------- Boot ---------------- */

function boot() {
  loadBest();
  setupLevel(0);
  mode = "start";
  updateBadge();
  let rafId = 0;
  let errShown = false;
  const loop = () => {
    try { frame(); } catch (err) {
      if (!errShown) { errShown = true; hintEl.textContent = "⚠️ " + (err && err.message ? err.message : err); }
      if (typeof console !== "undefined" && console.error) console.error(err);
    }
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);
}

try {
  boot();
} catch (err) {
  if (typeof console !== "undefined" && console.error) console.error(err);
  if (hintEl) hintEl.textContent = "⚠️ " + (err && err.message ? err.message : "Spiel konnte nicht starten.");
}

/* ---------------- Export für Smoke-Tests ---------------- */

const API = {
  TILE, COLS, ROWS, LEVELS, PLATFORM_ROWS, WALK_SPEED, CLIMB_SPEED,
  segAt, walkBounds, icicleColumns, validateLevel, findPath, rectsOverlap,
  startGame, setupLevel, level: level, player: () => player,
  setKey, update, spawnIcicle, icicles: () => icicles, logs: () => logs, marsh: () => marsh,
  spawnBall, balls: () => balls, updateBall, BALL_R, BALL_LADDER_CHANCE,
  hitPlayer, levelDone, togglePause,
  mode: () => mode, score: () => score, lives: () => lives, best: () => best,
  levelIdx: () => levelIdx, levelTime: () => levelTime,
  loadBest, saveBest,
};
if (typeof window !== "undefined") window.__hansWorm = API;
if (typeof module !== "undefined" && module.exports) module.exports = API;
