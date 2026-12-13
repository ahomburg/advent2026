/* ============================================================
   Weihnachtsmann-Simulator – Die große Lieferfahrt
   ------------------------------------------------------------
   3D-First-Person-Schlittenflug komplett ohne externe
   Bibliotheken: eigene Perspektiv-Projektion + Painter's
   Algorithmus auf einem Canvas-2D-Kontext.
   Für den Smoke-Test (node test-smoke.js) läuft die Logik
   headless: window.Sleigh exposing Game-State, Input, update.
   ============================================================ */
"use strict";

/* ---------- Mini-Helfer ---------- */
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

/* deterministischer Zufall (Welt-Aufbau) */
function mulberry32(seed) {
  let s = seed >>> 0;
  return function () {
    s |= 0; s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- Konfiguration ---------- */
const CFG = {
  tori: 18,            // Tore auf der Route (plus goldenes Ziel)
  torDist: 200,        // Abstand zwischen Toren
  quote: 12,           // auszuliefernde Geschenke
  zeit: 110,           // Startzeit in Sekunden
  leben: 3,
  speedBase: 42,       // Normaltempo
  speedTurbo: 76,      // Turbo
  steerRate: 1.55,      // Lenkgeschwindigkeit rad/s
  climbRate: 22,       // Steig-/Sinkgeschwindigkeit
  fogDist: 720,        // Sichtweite
  near: 0.6,           // Near-Clipping
  seed: 20261217,      // Welt-Seed
};

/* ---------- Zustand ---------- */
const G = {
  state: "title",      // title | play | pause | over | win
  t: 0,
  x: 0, y: 30, z: -80, yaw: 0, pitch: 0, vy: 0,
  speed: CFG.speedBase,
  score: 0, time: CFG.zeit, lives: CFG.leben, delivered: 0,
  gateIdx: 0, invuln: 0, shake: 0, flash: 0,
  bells: 0, bellHi: false,
  gifts: [],            // fallende Geschenke
  popups: [],            // schwebende Punkte-Texte
  msgTimer: 0,
};

const Input = {
  left: false, right: false, up: false, down: false,
  turbo: false, dropPressed: false,
};

const World = { houses: [], trees: [], gates: [], route: [] };

/* ---------- Sound (WebAudio, dezent) ---------- */
const Sound = {
  ctx: null, master: null, muted: false,
  init() {
    if (this.ctx || typeof AudioContext === "undefined") return;
    try {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);
    } catch (e) { this.ctx = null; }
  },
  tone(freq, dur, type, vol, when) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + (when || 0);
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type || "triangle"; o.frequency.value = freq;
    g.gain.setValueAtTime(vol || 0.5, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g); g.connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  },
  bell(hi)  { this.tone(hi ? 1568 : 1046, 0.14, "triangle", 0.16); },
  ding()    { this.tone(1318, 0.25, "sine", 0.4); this.tone(1976, 0.3, "sine", 0.3, 0.07); },
  gift()    { [1046, 1318, 1568].forEach((f, i) => this.tone(f, 0.22, "square", 0.12, i * 0.09)); },
  roof()    { this.tone(784, 0.18, "triangle", 0.2); },
  crash() {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = "sawtooth"; o.frequency.setValueAtTime(220, t0);
    o.frequency.exponentialRampToValueAtTime(40, t0 + 0.5);
    g.gain.setValueAtTime(0.5, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.55);
    o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + 0.6);
  },
  toggle() { this.muted = !this.muted; return this.muted; },
};

/* ============================================================
   Welt-Aufbau
   ============================================================ */
function initWorld(seed) {
  const rnd = mulberry32(seed);
  World.houses = []; World.trees = []; World.gates = []; World.route = [];

  /* --- Route: geschlängelter Pfad durch die Stadt --- */
  let x = 0, z = 0, yaw = 0;
  World.route.push({ x, z, yaw });
  for (let i = 0; i < CFG.tori; i++) {
    let turn = (rnd() - 0.5) * 1.1;
    if (x > 240) turn = -Math.abs(turn) - 0.05;
    else if (x < -240) turn = Math.abs(turn) + 0.05;
    yaw = clamp(yaw + turn, -1.05, 1.05);
    x += Math.sin(yaw) * CFG.torDist;
    z += Math.cos(yaw) * CFG.torDist;
    World.gates.push({ x, z, alt: 14 + rnd() * 26, yaw, passed: false, finish: false });
    World.route.push({ x, z, yaw });
  }
  /* goldenes Ziel-Tor */
  x += Math.sin(yaw) * CFG.torDist * 0.8;
  z += Math.cos(yaw) * CFG.torDist * 0.8;
  World.gates.push({ x, z, alt: 26, yaw, passed: false, finish: true });
  World.route.push({ x, z, yaw });

  /* --- Häuser entlang der Segmente --- */
  const palette = ["#8a5a44", "#7d6a8a", "#5f7d8a", "#8a7d5f", "#7a4a3a", "#6a6a7d"];
  let giftCount = 0;
  for (let i = 0; i < World.route.length - 1; i++) {
    const a = World.route[i], b = World.route[i + 1];
    const segYaw = Math.atan2(b.x - a.x, b.z - a.z);
    const rx = Math.cos(segYaw), rz = -Math.sin(segYaw);   // Quervektor
    const n = 3 + Math.floor(rnd() * 3);                   // 3-5 Häuser je Segment
    for (let k = 0; k < n; k++) {
      const t = 0.15 + rnd() * 0.7;
      const bx = a.x + (b.x - a.x) * t, bz = a.z + (b.z - a.z) * t;
      const side = rnd() < 0.5 ? -1 : 1;
      const off = 15 + rnd() * 30;
      const hx = bx + rx * off * side, hz = bz + rz * off * side;
      const w = 9 + rnd() * 8, d = 9 + rnd() * 8, h = 7 + rnd() * 13;
      const house = {
        x: hx, z: hz, w, d, h, roof: 3 + rnd() * 4,
        col: palette[Math.floor(rnd() * palette.length)],
        seed: Math.floor(rnd() * 1e9),
        gift: false, done: false, chim: null, tower: false,
      };
      World.houses.push(house);
    }
    /* ein Kirchturm pro 5. Segment – hoch und fies */
    if (i > 0 && i % 5 === 2) {
      const side = rnd() < 0.5 ? -1 : 1, off = 26 + rnd() * 8;
      World.houses.push({
        x: a.x + (b.x - a.x) * 0.5 + rx * off * side,
        z: a.z + (b.z - a.z) * 0.5 + rz * off * side,
        w: 8, d: 8, h: 30 + rnd() * 8, roof: 8,
        col: "#8d8d9e", seed: 1, gift: false, done: false, chim: null, tower: true,
      });
    }
  }

  /* Geschenk-Häuser markieren (jedes 2., bis Quote+8 erreicht) */
  for (let i = 0; i < World.houses.length && giftCount < CFG.quote + 8; i += 2) {
    const h = World.houses[i];
    if (h.tower || h.roof < 3) continue;
    h.gift = true;
    h.chim = { x: h.x + (mulberry32(h.seed)() - 0.5) * h.w * 0.4,
               z: h.z + (mulberry32(h.seed + 1)() - 0.5) * h.d * 0.4 };
    giftCount++;
  }

  /* --- Tannen überall im Korridor --- */
  const lastZ = World.route[World.route.length - 1].z;
  for (let i = 0; i < 340; i++) {
    const tx = (rnd() * 2 - 1) * 330;
    const tz = -120 + rnd() * (lastZ + 350);
    /* nicht auf der Route und nicht in Häusern */
    let ok = true;
    for (let s = 0; s < World.route.length - 1 && ok; s++) {
      const a = World.route[s], b = World.route[s + 1];
      if (distPointSeg(tx, tz, a.x, a.z, b.x, b.z) < 11) ok = false;
    }
    for (let hi = 0; hi < World.houses.length && ok; hi++) {
      const h = World.houses[hi];
      if (Math.abs(tx - h.x) < h.w / 2 + 5 && Math.abs(tz - h.z) < h.d / 2 + 5) ok = false;
    }
    if (!ok) continue;
    World.trees.push({ x: tx, z: tz, h: 9 + rnd() * 6, r: 2.2 + rnd() * 1.4 });
  }
}

/* Abstand Punkt→Strecke (2D) */
function distPointSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz || 1;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1);
  const cx = ax + dx * t - px, cz = az + dz * t - pz;
  return Math.sqrt(cx * cx + cz * cz);
}

/* ============================================================
   Spiel-Steuerung (Ablauf)
   ============================================================ */
function reset() {
  initWorld(CFG.seed);
  G.x = 0; G.y = 32; G.z = -80; G.yaw = 0; G.pitch = 0; G.vy = 0;
  G.speed = CFG.speedBase;
  G.score = 0; G.time = CFG.zeit; G.lives = CFG.leben; G.delivered = 0;
  G.gateIdx = 0; G.invuln = 0; G.shake = 0; G.flash = 0;
  G.gifts = []; G.popups = []; G.msgTimer = 0;
  initSnow();
}

function startPlay() {
  reset();
  Input.left = Input.right = Input.up = Input.down = Input.turbo = false;
  Input.dropPressed = false;
  G.state = "play";
  $("ovl-title").classList.add("hidden");
  $("ovl-end").classList.add("hidden");
  $("ovl-pause").classList.add("hidden");
  $("hud").classList.remove("hidden");
  Sound.init();
}

function gameOver() {
  G.state = "over";
  $("end-emoji").textContent = "💥";
  $("end-title").textContent = "Autsch – Lieferfahrt vorbei!";
  $("end-stats").innerHTML =
    "Punkte: <strong>" + G.score + "</strong> &nbsp;·&nbsp; 🎁 ausgeliefert: <strong>" +
    G.delivered + "/" + CFG.quote + "</strong> &nbsp;·&nbsp; Tore: <strong>" +
    Math.max(0, G.gateIdx) + "/" + CFG.tori + "</strong>";
  $("ovl-end").classList.remove("hidden");
}

function winGame() {
  G.state = "win";
  G.score += 500 + Math.round(Math.max(0, G.time)) * 25;
  $("end-emoji").textContent = "🎄🎉";
  $("end-title").textContent = "Geschafft – alle Geschenke sind da!";
  $("end-stats").innerHTML =
    "Endpunktzahl: <strong>" + G.score + "</strong> (inkl. +500 Ziel-Bonus und Restzeit × 25)<br>" +
    "🎁 ausgeliefert: <strong>" + G.delivered + "</strong> &nbsp;·&nbsp; Restzeit: <strong>" +
    Math.round(G.time) + "s</strong>";
  $("ovl-end").classList.remove("hidden");
}

function showMsg(text, color) {
  const el = $("hud-msg");
  el.textContent = text;
  el.style.color = color || "#fff";
  el.classList.add("show");
  G.msgTimer = 1.8;
}

/* ============================================================
   Update (Physik/Logik)
   ============================================================ */
function update(dt) {
  G.t += dt;
  updateSnow(dt);
  updatePopups(dt);
  G.shake = Math.max(0, G.shake - dt * 2.2);
  G.flash = Math.max(0, G.flash - dt * 1.6);
  if (G.msgTimer > 0) {
    G.msgTimer -= dt;
    if (G.msgTimer <= 0) $("hud-msg").classList.remove("show");
  }
  if (G.state !== "play") { Input.dropPressed = false; return; }

  G.invuln = Math.max(0, G.invuln - dt);

  /* --- Steuerung --- */
  const steer = (Input.right ? 1 : 0) - (Input.left ? 1 : 0);
  G.yaw += steer * CFG.steerRate * dt * (Input.turbo ? 0.82 : 1);
  const climb = (Input.up ? 1 : 0) - (Input.down ? 1 : 0);
  G.vy = lerp(G.vy, climb * CFG.climbRate, 1 - Math.exp(-6 * dt));
  G.y = clamp(G.y + G.vy * dt, 1.5, 95);

  const target = Input.turbo ? CFG.speedTurbo : CFG.speedBase;
  G.speed = lerp(G.speed, target, 1 - Math.exp(-(Input.turbo ? 2.4 : 1.5) * dt));
  G.x += Math.sin(G.yaw) * G.speed * dt;
  G.z += Math.cos(G.yaw) * G.speed * dt;

  /* Kamera-Pitch aus Steigen/Sinken (Gefühl) */
  const tp = clamp(G.vy / CFG.climbRate, -1, 1) * 0.2;
  G.pitch = lerp(G.pitch, tp, 1 - Math.exp(-4 * dt));

  /* --- Zeit --- */
  G.time -= dt;
  if (G.time <= 0) { G.time = 0; gameOver(); return; }

  /* --- Tore --- */
  checkGates();

  /* --- Geschenke --- */
  handleGifts(dt);

  /* --- Kollisionen --- */
  checkCollisions();

  /* --- Schellenglocken je nach Tempo --- */
  G.bells -= dt;
  if (G.bells <= 0 && G.speed > 30) {
    G.bellHi = !G.bellHi;
    Sound.bell(G.bellHi);
    G.bells = Input.turbo ? 0.2 : 0.3;
  }
}

function checkGates() {
  const gate = World.gates[G.gateIdx];
  if (!gate) return;
  const dx = gate.x - G.x, dz = gate.z - G.z;
  const d2 = dx * dx + dz * dz;

  if (d2 < 13 * 13 && Math.abs(G.y - gate.alt) < 12) {
    if (gate.finish) {
      if (G.delivered >= CFG.quote) { winGame(); return; }
      if (G.t - (G.finishWarn || -10) > 4) {
        G.finishWarn = G.t;
        showMsg("Noch " + (CFG.quote - G.delivered) + " 🎁 ausliefern – dann Ziel!", "#ffd75e");
        Sound.roof();
      }
      return;
    }
    gate.passed = true;
    G.gateIdx++;
    const bonus = Input.turbo ? 75 : 50;
    G.score += bonus; G.time += 2;
    addPopup(gate.x, gate.alt + 8, gate.z, "Tor! +" + bonus, "#ffd75e");
    Sound.ding();
    return;
  }

  /* Tor weit verpasst (weit dahinter) → überspringen, kein Softlock */
  const fwd = Math.sin(G.yaw) * dx + Math.cos(G.yaw) * dz;   // Tor voraus (+) / hinter uns (-)
  if (fwd < -45 && !gate.finish) {
    gate.passed = true;
    G.gateIdx++;
    showMsg("Tor verpasst – volle Konzentration! 😬", "#ffb0b0");
  }
}

function handleGifts(dt) {
  /* Abwurf */
  if (Input.dropPressed) {
    Input.dropPressed = false;
    G.gifts.push({
      x: G.x, y: G.y - 1.2, z: G.z,
      vx: Math.sin(G.yaw) * G.speed * 0.06,
      vz: Math.cos(G.yaw) * G.speed * 0.06,
      vy: G.vy * 0.3 - 2, spin: 0,
    });
    Sound.tone(520, 0.1, "square", 0.12);
  }

  /* Flug + Landung */
  for (let i = G.gifts.length - 1; i >= 0; i--) {
    const g = G.gifts[i];
    g.vy -= 26 * dt;
    g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt;
    g.spin += dt * 6;
    if (g.y <= 0.2) { G.gifts.splice(i, 1); addPopup(g.x, 3, g.z, "Verfehlt 😬", "#ffb0b0"); continue; }
    /* Einschlag auf Haus? */
    for (const h of World.houses) {
      const top = h.h + h.roof;
      if (Math.abs(g.x - h.x) < h.w / 2 + 1 && Math.abs(g.z - h.z) < h.d / 2 + 1 &&
          g.y <= top + 0.5 && g.y > top - 3) {
        G.gifts.splice(i, 1);
        if (h.gift && !h.done) {
          const cd = (g.x - h.chim.x) ** 2 + (g.z - h.chim.z) ** 2;
          if (cd < 12.25) {
            h.done = true; G.delivered++; G.score += 150; G.time += 3;
            addPopup(g.x, top + 5, g.z, "In den Schornstein! +150 🎁", "#7dff9a");
            Sound.gift();
          } else {
            G.score += 75;
            addPopup(g.x, top + 5, g.z, "Auf dem Dach – fast! +75", "#ffe08a");
            Sound.roof();
          }
        } else {
          addPopup(g.x, top + 5, g.z, "+25", "#cfd8ff");
          G.score += 25; Sound.roof();
        }
        break;
      }
    }
  }
}

function checkCollisions() {
  if (G.invuln > 0) return;
  const r = 1.8;
  if (G.y < 2.5) { crash("In den Schnee gerast! 💥"); return; }
  for (const h of World.houses) {
    if (Math.abs(h.x - G.x) > 40 || Math.abs(h.z - G.z) > 40) continue;
    if (G.y < h.h + h.roof + r &&
        Math.abs(G.x - h.x) < h.w / 2 + r &&
        Math.abs(G.z - h.z) < h.d / 2 + r) {
      crash(h.tower ? "Kirchturm erwischt! ⛪💥" : "Volltreffer am Haus! 💥");
      return;
    }
  }
  for (const t of World.trees) {
    if (Math.abs(t.z - G.z) > 30) continue;
    const dx = t.x - G.x, dz = t.z - G.z;
    if (G.y < t.h && dx * dx + dz * dz < (t.r + 1.2) * (t.r + 1.2)) {
      crash("Tannen-Anrempeler! 🌲💥");
      return;
    }
  }
}

function crash(msg) {
  G.lives--;
  G.shake = 1; G.flash = 1;
  Sound.crash();
  showMsg(msg, "#ff8a8a");
  if (G.lives <= 0) { gameOver(); return; }
  /* Respawn am letzten Tor */
  const last = World.gates[Math.max(0, G.gateIdx - 1)];
  G.x = last.x; G.z = last.z - 10; G.y = Math.max(24, last.alt + 8);
  G.yaw = last.yaw; G.vy = 0; G.speed = CFG.speedBase;
  G.invuln = 2.5;
}

/* schwebende Punkte-Texte */
function addPopup(x, y, z, text, color) {
  G.popups.push({ x, y, z, text, color, life: 1.4 });
}
function updatePopups(dt) {
  for (let i = G.popups.length - 1; i >= 0; i--) {
    const p = G.popups[i];
    p.life -= dt; p.y += dt * 5;
    if (p.life <= 0) G.popups.splice(i, 1);
  }
}

/* ============================================================
   Kamera / Projektion
   ============================================================ */
const CAM = {
  x: 0, y: 0, z: 0, yaw: 0, pitch: 0,
  sinY: 0, cosY: 1, sinP: 0, cosP: 1, rightX: 1, rightZ: 0,
  f: 1.2, W: 100, H: 100,
};

function camUpdate() {
  CAM.x = G.x; CAM.y = G.y; CAM.z = G.z; CAM.yaw = G.yaw; CAM.pitch = G.pitch;
  CAM.sinY = Math.sin(G.yaw); CAM.cosY = Math.cos(G.yaw);
  CAM.sinP = Math.sin(G.pitch); CAM.cosP = Math.cos(G.pitch);
  CAM.rightX = Math.cos(G.yaw); CAM.rightZ = -Math.sin(G.yaw);
}

/* Weltpunkt → Kameraraum (x rechts, y hoch, z voraus) */
function toCam(wx, wy, wz, out) {
  const dx = wx - CAM.x, dy = wy - CAM.y, dz = wz - CAM.z;
  const zc = dx * CAM.sinY + dz * CAM.cosY;
  out.x = dx * CAM.rightX + dz * CAM.rightZ;
  out.y = dy * CAM.cosP - zc * CAM.sinP;
  out.z = zc * CAM.cosP + dy * CAM.sinP;
  return out;
}

/* Clipping an der Near-Ebene (Sutherland–Hodgman) */
function clipNear(pts) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const ain = a.z >= CFG.near, bin = b.z >= CFG.near;
    if (ain) out.push(a);
    if (ain !== bin) {
      const t = (CFG.near - a.z) / (b.z - a.z);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: CFG.near });
    }
  }
  return out;
}

function projX(cp) { return CAM.W / 2 + cp.x * (CAM.f * CAM.H / cp.z); }
function projY(cp) { return CAM.H / 2 - cp.y * (CAM.f * CAM.H / cp.z); }

/* Polygon (Kameraraum) → Bildschirm; null falls unsichtbar */
function polyToScreen(camPts) {
  const clipped = clipNear(camPts);
  if (clipped.length < 3) return null;
  const scr = [];
  for (const p of clipped) scr.push([projX(p), projY(p)]);
  /* komplett außerhalb? */
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const s of scr) {
    if (s[0] < minX) minX = s[0]; if (s[0] > maxX) maxX = s[0];
    if (s[1] < minY) minY = s[1]; if (s[1] > maxY) maxY = s[1];
  }
  if (maxX < -50 || minX > CAM.W + 50 || maxY < -50 || minY > CAM.H + 50) return null;
  return scr;
}

/* Nebel: Farbe Richtung Horizont-Dunst mischen */
const FOG = [46, 62, 106];
function fogged(hex, dist, shade) {
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16),
        b = parseInt(hex.slice(5, 7), 16);
  const t = clamp(dist / CFG.fogDist, 0, 1);
  const s = shade === undefined ? 1 : shade;
  return "rgb(" +
    Math.round(lerp(r * s, FOG[0], t)) + "," +
    Math.round(lerp(g * s, FOG[1], t)) + "," +
    Math.round(lerp(b * s, FOG[2], t)) + ")";
}

/* ============================================================
   Rendering
   ============================================================ */
let canvas, ctx;
let stars = [], snow = [];

function initStars() {
  stars = [];
  const rnd = mulberry32(99);
  for (let i = 0; i < 130; i++) {
    stars.push({ az: rnd() * TAU, el: 0.08 + rnd() * 1.15, s: 0.6 + rnd() * 1.6 });
  }
}

function initSnow() {
  snow = [];
  for (let i = 0; i < 90; i++) {
    snow.push(newSnowflake(true));
  }
}
function newSnowflake(anywhere) {
  return {
    x: G.x + (Math.random() * 2 - 1) * 60 + Math.sin(G.yaw) * (anywhere ? Math.random() * 90 : 70),
    y: G.y + (Math.random() * 2 - 1) * 45,
    z: G.z + Math.cos(G.yaw) * (anywhere ? Math.random() * 90 - 20 : 75) + (Math.random() * 2 - 1) * 30,
    px: 0, py: 0, pz: 0, vy: -3 - Math.random() * 3,
  };
}
function updateSnow(dt) {
  for (const f of snow) {
    f.px = f.x; f.py = f.y; f.pz = f.z;
    f.y += f.vy * dt;
    const dx = f.x - G.x, dz = f.z - G.z;
    if (dx * dx + dz * dz > 110 * 110 || f.y < G.y - 55) {
      Object.assign(f, newSnowflake(false));
      f.px = f.x; f.py = f.y; f.pz = f.z;
    }
  }
}

function resize() {
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
  CAM.W = canvas.clientWidth; CAM.H = canvas.clientHeight;
  canvas.width = Math.round(CAM.W * dpr);
  canvas.height = Math.round(CAM.H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function render() {
  camUpdate();
  ctx.save();
  if (G.shake > 0) {
    ctx.translate((Math.random() - 0.5) * G.shake * 26, (Math.random() - 0.5) * G.shake * 26);
  }
  drawSky();
  drawGround();
  drawRoute();

  /* sichtbare Objekte einsammeln, nach Tiefe sortieren */
  const items = [];
  collectHouses(items);
  collectTrees(items);
  collectGates(items);
  collectGifts(items);
  items.sort((a, b) => b.depth - a.depth);
  for (const it of items) it.fn();

  drawSnow3D();
  drawPopups();
  if (G.state === "play" || G.state === "pause") drawCockpit();
  ctx.restore();
  drawVignette();
  updateHUD();
}

/* ---------- Himmel & Boden ---------- */
function drawSky() {
  const W = CAM.W, H = CAM.H;
  const horizon = H / 2 + CAM.f * H * Math.tan(G.pitch);
  const grd = ctx.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
  grd.addColorStop(0, "#05081a");
  grd.addColorStop(0.75, "#101a40");
  grd.addColorStop(1, "#232e57");
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, W, clamp(horizon, 0, H));

  /* Sterne */
  ctx.fillStyle = "#fff";
  for (const s of stars) {
    const d = { x: Math.sin(s.az) * Math.cos(s.el), y: Math.sin(s.el), z: Math.cos(s.az) * Math.cos(s.el) };
    const xc = d.x * CAM.rightX + d.z * CAM.rightZ;
    const yc = d.y * CAM.cosP - d.z * CAM.sinP;
    const zc = d.z * CAM.cosP + d.y * CAM.sinP;
    if (zc <= 0.1) continue;
    const sx = W / 2 + CAM.f * H * xc / zc, sy = H / 2 - CAM.f * H * yc / zc;
    if (sx < 0 || sx > W || sy < 0 || sy > horizon) continue;
    ctx.globalAlpha = 0.5 + 0.5 * Math.sin(G.t * 2 + s.az * 7);
    ctx.fillRect(sx, sy, s.s, s.s);
  }
  ctx.globalAlpha = 1;

  /* Mond */
  const maz = 0.7, mel = 0.55;
  const md = { x: Math.sin(maz) * Math.cos(mel), y: Math.sin(mel), z: Math.cos(maz) * Math.cos(mel) };
  const mxc = md.x * CAM.rightX + md.z * CAM.rightZ;
  const myc = md.y * CAM.cosP - md.z * CAM.sinP;
  const mzc = md.z * CAM.cosP + md.y * CAM.sinP;
  if (mzc > 0.05) {
    const sx = W / 2 + CAM.f * H * mxc / mzc, sy = H / 2 - CAM.f * H * myc / mzc, mr = H * 0.055;
    const glow = ctx.createRadialGradient(sx, sy, mr * 0.4, sx, sy, mr * 3);
    glow.addColorStop(0, "rgba(240,240,220,.5)");
    glow.addColorStop(1, "rgba(240,240,220,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(sx - mr * 3, sy - mr * 3, mr * 6, mr * 6);
    ctx.fillStyle = "#f4f2dd";
    ctx.beginPath(); ctx.arc(sx, sy, mr, 0, TAU); ctx.fill();
    ctx.fillStyle = "rgba(200,200,180,.5)";
    ctx.beginPath(); ctx.arc(sx - mr * 0.3, sy - mr * 0.2, mr * 0.22, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(sx + mr * 0.25, sy + mr * 0.3, mr * 0.15, 0, TAU); ctx.fill();
  }
}

function drawGround() {
  const W = CAM.W, H = CAM.H;
  const horizon = clamp(H / 2 + CAM.f * H * Math.tan(G.pitch), 0, H);
  const grd = ctx.createLinearGradient(0, horizon, 0, H);
  grd.addColorStop(0, "#2e3a62");     /* Dunst am Horizont */
  grd.addColorStop(0.25, "#c9d8ee");
  grd.addColorStop(1, "#eef4fd");
  ctx.fillStyle = grd;
  ctx.fillRect(0, horizon, W, H - horizon);
}

/* Route am Boden (goldene Linie) */
function drawRoute() {
  const pts = [];
  let pen = false;
  for (const r of World.route) {
    const cp = { x: 0, y: 0, z: 0 };
    toCam(r.x, 0.4, r.z, cp);
    if (cp.z < CFG.near || cp.z > CFG.fogDist) { pen = false; continue; }
    const sx = projX(cp), sy = projY(cp);
    if (!pen) { pts.push([sx, sy, true]); pen = true; }
    else pts.push([sx, sy, false]);
  }
  if (pts.length < 2) return;
  ctx.strokeStyle = "rgba(255,215,94,.4)";
  ctx.lineWidth = 4;
  ctx.setLineDash([18, 14]);
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    if (pts[i][2] || i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
    else ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

/* ---------- Objekte sammeln ---------- */
function collectHouses(items) {
  for (const h of World.houses) {
    const dx = h.x - CAM.x, dz = h.z - CAM.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist > CFG.fogDist + 120) continue;
    const zc = dx * CAM.sinY + dz * CAM.cosY;
    const xc = dx * CAM.rightX + dz * CAM.rightZ;
    if (zc < -40 || Math.abs(xc) > zc * 0.9 + 80) continue;
    addHouse(items, h);
  }
}

/* Fläche einsammeln: Tiefe = Kamera-z des Flächenschwerpunkts.
   fogDist für den Nebel wird aus dem Schwerpunkt-Abstand berechnet. */
function pushFace(items, worldPts, fillFor, extraFn) {
  let mz = 0, mwx = 0, mwy = 0, mwz = 0;
  const camPts = [];
  for (const pt of worldPts) {
    const o = { x: 0, y: 0, z: 0 };
    toCam(pt[0], pt[1], pt[2], o);
    camPts.push(o);
    mz += o.z; mwx += pt[0]; mwy += pt[1]; mwz += pt[2];
  }
  const depth = mz / worldPts.length;
  if (depth < -10) return;
  const dist = Math.sqrt((mwx / worldPts.length - CAM.x) ** 2 +
                         (mwz / worldPts.length - CAM.z) ** 2);
  items.push({
    depth,
    fn: () => {
      const scr = polyToScreen(camPts);
      if (!scr) return;
      if (fillFor) fillScreenPoly(scr, fillFor(dist));
      if (extraFn) extraFn(scr, dist);
    },
  });
}

function addHouse(items, h) {
  const x0 = h.x - h.w / 2, x1 = h.x + h.w / 2;
  const z0 = h.z - h.d / 2, z1 = h.z + h.d / 2;
  const y0 = 0, y1 = h.h, apex = h.h + h.roof;

  /* 4 Wände */
  const walls = [
    { p: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], sh: 1.0 },   // +z
    { p: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], sh: 0.62 }, // -z
    { p: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], sh: 0.82 }, // +x
    { p: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], sh: 0.55 }, // -x
  ];
  for (const wl of walls) {
    pushFace(items, wl.p, dist => fogged(h.col, dist, wl.sh), (scr, dist) => {
      if (!h.tower) drawWindows(scr, wl, h, dist);
    });
  }

  /* Dach: 4 Dreiecke zur Spitze */
  const apexP = [h.x, apex, h.z];
  const roofBase = [
    [[x0, y1, z0], [x1, y1, z0]], [[x1, y1, z0], [x1, y1, z1]],
    [[x1, y1, z1], [x0, y1, z1]], [[x0, y1, z1], [x0, y1, z0]],
  ];
  const roofShades = [0.7, 0.9, 1.05, 0.78];
  const roofCol = h.tower ? "#4a4a5e" : "#7a2f2a";
  for (let i = 0; i < 4; i++) {
    pushFace(items, [roofBase[i][0], roofBase[i][1], apexP],
             dist => fogged(roofCol, dist, roofShades[i]));
  }

  /* Schornstein + Leuchtfeuer für Geschenk-Häuser */
  if (h.gift) {
    const cx = h.chim.x, cz = h.chim.z;
    const cw = 1.7, chTop = apex + 1.6;
    pushFace(items, [
      [cx - cw, apex - 1, cz - cw], [cx + cw, apex - 1, cz - cw],
      [cx + cw, chTop, cz - cw], [cx - cw, chTop, cz - cw],
    ], dist => fogged("#d8d8e2", dist, 0.9));
    pushFace(items, [
      [cx - cw, apex - 1, cz + cw], [cx + cw, apex - 1, cz + cw],
      [cx + cw, chTop, cz + cw], [cx - cw, chTop, cz + cw],
    ], dist => fogged("#c2c2d2", dist, 0.75));
    /* Leuchtsäule */
    pushFace(items, [
      [cx - 1.1, chTop, cz - 1.1], [cx + 1.1, chTop, cz + 1.1],
      [cx + 1.1, 62, cz + 1.1], [cx - 1.1, 62, cz - 1.1],
    ], null, (scr) => {
      ctx.globalAlpha = h.done ? 0.12 : 0.28 + 0.14 * Math.sin(G.t * 5);
      fillScreenPoly(scr, h.done ? "rgba(120,220,150,1)" : "rgba(255,215,94,1)");
      ctx.globalAlpha = 1;
    });
  }
}

/* Fenster in eine Wand malen (nach dem Wand-Polygon, gleiche Ebene) */
function drawWindows(scr, wl, h, dist) {
  const rnd = mulberry32(h.seed);
  const rows = clamp(Math.floor(h.h / 4.5), 1, 4);
  const horiz = Math.hypot(wl.p[1][0] - wl.p[0][0], wl.p[1][2] - wl.p[0][2]);
  const cols = clamp(Math.floor(horiz / 4.5), 1, 4);
  const size = clamp(CAM.f * CAM.H * 0.8 / Math.max(dist, 1), 1.5, 26);
  ctx.fillStyle = fogged("#ffd98a", dist, 0.95);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (rnd() <= 0.42) continue;   /* dunkles Fenster */
      const u = (c + 0.5) / cols, v = 1 - (r + 0.65) / rows;
      /* bilineare Interpolation der Wandecken in WELT-Koordinaten */
      const wx = lerp(lerp(wl.p[0][0], wl.p[1][0], u), lerp(wl.p[3][0], wl.p[2][0], u), v);
      const wy = lerp(lerp(wl.p[0][1], wl.p[1][1], u), lerp(wl.p[3][1], wl.p[2][1], u), v);
      const wz = lerp(lerp(wl.p[0][2], wl.p[1][2], u), lerp(wl.p[3][2], wl.p[2][2], u), v);
      const o = { x: 0, y: 0, z: 0 };
      toCam(wx, wy, wz, o);
      if (o.z < CFG.near) continue;
      const sx = projX(o), sy = projY(o);
      if (sx < -20 || sx > CAM.W + 20 || sy < -20 || sy > CAM.H + 20) continue;
      ctx.fillRect(sx - size / 2, sy - size * 0.6, size, size * 1.2);
    }
  }
}

function fillScreenPoly(scr, fill) {
  ctx.fillStyle = fill;
  ctx.strokeStyle = fill;   /* Nahtstellen zwischen Flächen vermeiden */
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(scr[0][0], scr[0][1]);
  for (let i = 1; i < scr.length; i++) ctx.lineTo(scr[i][0], scr[i][1]);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function collectTrees(items) {
  for (const t of World.trees) {
    const dx = t.x - CAM.x, dz = t.z - CAM.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist > CFG.fogDist) continue;
    const zc = dx * CAM.sinY + dz * CAM.cosY;
    const xc = dx * CAM.rightX + dz * CAM.rightZ;
    if (zc < -20 || Math.abs(xc) > zc * 0.9 + 60) continue;
    items.push({
      depth: dist,
      fn: () => {
        const base = { x: 0, y: 0, z: 0 }, top = { x: 0, y: 0, z: 0 };
        toCam(t.x, 0, t.z, base); toCam(t.x, t.h, t.z, top);
        if (base.z < CFG.near) return;
        const s = CAM.f * CAM.H / base.z;
        const sx = CAM.W / 2 + base.x * s, sy = CAM.H / 2 - base.y * s;
        const hpx = (base.y - top.y) * s;
        if (hpx < 1.5 || sx < -60 || sx > CAM.W + 60 || sy > CAM.H + 60) return;
        const wpx = t.r * 2 * s;
        const fog = clamp(dist / CFG.fogDist, 0, 1);
        /* Stamm */
        ctx.fillStyle = fogged("#4a3220", dist, 0.9);
        ctx.fillRect(sx - wpx * 0.07, sy - hpx * 0.25, wpx * 0.14, hpx * 0.25);
        /* Tannen-Silhouette: 2 Etagen */
        ctx.fillStyle = fogged("#1e4a2e", dist, 1);
        ctx.beginPath();
        ctx.moveTo(sx, sy - hpx);
        ctx.lineTo(sx - wpx * 0.5, sy - hpx * 0.45);
        ctx.lineTo(sx + wpx * 0.5, sy - hpx * 0.45);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = fogged("#2a5e3a", dist, 1);
        ctx.beginPath();
        ctx.moveTo(sx, sy - hpx * 0.85);
        ctx.lineTo(sx - wpx * 0.4, sy - hpx * 0.2);
        ctx.lineTo(sx + wpx * 0.4, sy - hpx * 0.2);
        ctx.closePath(); ctx.fill();
        /* Schnee-Haube */
        if (fog < 0.8) {
          ctx.fillStyle = fogged("#e8f1fd", dist, 1);
          ctx.beginPath();
          ctx.moveTo(sx, sy - hpx);
          ctx.lineTo(sx - wpx * 0.18, sy - hpx * 0.68);
          ctx.lineTo(sx + wpx * 0.18, sy - hpx * 0.68);
          ctx.closePath(); ctx.fill();
        }
      },
    });
  }
}

function collectGates(items) {
  for (let i = 0; i < World.gates.length; i++) {
    const gt = World.gates[i];
    const dx = gt.x - CAM.x, dz = gt.z - CAM.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist > CFG.fogDist + 200) continue;
    const isNext = i === G.gateIdx;
    if (!isNext && gt.passed && dist > 150) continue;   /* alte Tore nur nah zeigen */
    items.push({ depth: dist, fn: () => drawGate(gt, dist, isNext) });
  }
}

function drawGate(gt, dist, isNext) {
  const r = gt.finish ? 15 : 11;
  const camPts = [];
  const rx = Math.cos(gt.yaw), rz = -Math.sin(gt.yaw);
  const n = 26;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const wx = gt.x + rx * Math.sin(a) * r;
    const wz = gt.z + rz * Math.sin(a) * r;
    const wy = gt.alt + Math.cos(a) * r;
    const o = { x: 0, y: 0, z: 0 };
    toCam(wx, wy, wz, o);
    camPts.push(o);
  }
  const clipped = clipNear(camPts);
  if (clipped.length < 3) return;
  const scr = clipped.map(p => [projX(p), projY(p)]);
  const lw = clamp(CAM.f * CAM.H * 0.22 / Math.max(dist, 1), 1, 12);

  let col;
  if (gt.finish) col = G.delivered >= CFG.quote ? "#ffd75e" : "#8a93b8";
  else if (isNext) col = "#ffd75e";
  else if (gt.passed) col = "rgba(120,200,140,.5)";
  else col = "rgba(255,215,94,.45)";

  ctx.save();
  if (isNext || gt.finish) { ctx.shadowColor = col; ctx.shadowBlur = 14; }
  ctx.strokeStyle = col;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.moveTo(scr[0][0], scr[0][1]);
  for (let i = 1; i < scr.length; i++) ctx.lineTo(scr[i][0], scr[i][1]);
  ctx.closePath();
  ctx.globalAlpha = isNext ? 0.75 + 0.25 * Math.sin(G.t * 6) : 1;
  ctx.stroke();
  ctx.restore();
  ctx.globalAlpha = 1;

  /* Ziel-Fahne */
  if (gt.finish && dist < 400 && camPts[0].z >= CFG.near) {
    ctx.fillStyle = G.delivered >= CFG.quote ? "#ffd75e" : "#8a93b8";
    ctx.font = "bold " + clamp(CAM.f * CAM.H * 2.6 / dist, 10, 60) + "px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("🏁", projX(camPts[0]), projY(camPts[0]) - lw * 2);
  }
}

function collectGifts(items) {
  for (const g of G.gifts) {
    const dx = g.x - CAM.x, dz = g.z - CAM.z, dy = g.y - CAM.y;
    const dist = Math.sqrt(dx * dx + dz * dz + dy * dy);
    items.push({
      depth: dist,
      fn: () => {
        const o = { x: 0, y: 0, z: 0 };
        toCam(g.x, g.y, g.z, o);
        if (o.z < CFG.near) return;
        const s = CAM.f * CAM.H / o.z;
        const sx = CAM.W / 2 + o.x * s, sy = CAM.H / 2 - o.y * s;
        const size = clamp(1.2 * s, 2, 40);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(Math.sin(g.spin) * 0.6);
        ctx.fillStyle = "#c33";
        ctx.fillRect(-size / 2, -size / 2, size, size);
        ctx.fillStyle = "#ffd75e";
        ctx.fillRect(-size * 0.08, -size / 2, size * 0.16, size);
        ctx.fillRect(-size / 2, -size * 0.08, size, size * 0.16);
        ctx.restore();
      },
    });
  }
}

function drawSnow3D() {
  ctx.strokeStyle = "rgba(255,255,255,.65)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (const f of snow) {
    const a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 };
    toCam(f.x, f.y, f.z, a);
    toCam(f.px, f.py, f.pz, b);
    if (a.z < CFG.near || b.z < CFG.near) continue;
    if (a.z > 120) continue;
    const ax = projX(a), ay = projY(a), bx = projX(b), by = projY(b);
    if ((ax < 0 && bx < 0) || (ax > CAM.W && bx > CAM.W) ||
        (ay < 0 && by < 0) || (ay > CAM.H && by > CAM.H)) continue;
    ctx.moveTo(bx, by); ctx.lineTo(ax, ay);
  }
  ctx.stroke();
}

function drawPopups() {
  ctx.textAlign = "center";
  for (const p of G.popups) {
    const o = { x: 0, y: 0, z: 0 };
    toCam(p.x, p.y, p.z, o);
    if (o.z < CFG.near) continue;
    const s = CAM.f * CAM.H / o.z;
    const sx = CAM.W / 2 + o.x * s, sy = CAM.H / 2 - o.y * s;
    const size = clamp(CAM.f * CAM.H * 0.55 / o.z * 8, 12, 34);
    ctx.globalAlpha = clamp(p.life, 0, 1);
    ctx.font = "bold " + size + "px 'Comic Sans MS', sans-serif";
    ctx.fillStyle = "#000";
    ctx.fillText(p.text, sx + 2, sy + 2);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, sx, sy);
  }
  ctx.globalAlpha = 1;
}

/* ---------- Cockpit (Ego-Perspektive) ---------- */
function drawCockpit() {
  const W = CAM.W, H = CAM.H;
  const spd = G.speed / CFG.speedTurbo;
  const bob = Math.sin(G.t * 9) * 4 * spd + Math.sin(G.t * 13) * 2;
  const sway = Math.sin(G.t * 7) * 0.018 * W * spd;
  const blink = G.invuln > 0 && Math.floor(G.t * 8) % 2 === 0;

  /* Rentier-Gespann vor uns */
  const dy1 = H * 0.40 + bob * 0.5, dy2 = H * 0.44 + bob * 0.5;
  const ds = clamp(H * 0.0033, 1.4, 4.2);
  drawDeer(W / 2 - W * 0.13 + sway, dy1, ds * 0.92, G.t, false);
  drawDeer(W / 2 + W * 0.13 + sway * 0.8, dy2, ds, G.t + 0.6, true);

  /* Zügel von den Handschuhen zu den Rentieren */
  ctx.strokeStyle = "#5a3a1a";
  ctx.lineWidth = clamp(H * 0.006, 2, 5);
  ctx.beginPath();
  ctx.moveTo(W / 2 - W * 0.14, H * 0.98);
  ctx.quadraticCurveTo(W / 2 - W * 0.13, dy1 + H * 0.05, W / 2 - W * 0.13 + sway + H * 0.03, dy1 + H * 0.02);
  ctx.moveTo(W / 2 + W * 0.14, H * 0.98);
  ctx.quadraticCurveTo(W / 2 + W * 0.13, dy2 + H * 0.05, W / 2 + W * 0.13 + sway * 0.8 - H * 0.03, dy2 + H * 0.02);
  ctx.stroke();

  /* Schlitten-Bord vorne (rot mit Goldkante) */
  const grd = ctx.createLinearGradient(0, H * 0.8, 0, H);
  grd.addColorStop(0, blink ? "#d96060" : "#b3242c");
  grd.addColorStop(1, "#7e1119");
  ctx.fillStyle = grd;
  ctx.beginPath();
  ctx.moveTo(-30, H + 30);
  ctx.bezierCurveTo(W * 0.12, H * 0.76, W * 0.88, H * 0.76, W + 30, H + 30);
  ctx.lineTo(W + 30, H + 40); ctx.lineTo(-30, H + 40);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#f4c95d";
  ctx.lineWidth = clamp(H * 0.008, 3, 7);
  ctx.beginPath();
  ctx.moveTo(-30, H + 28);
  ctx.bezierCurveTo(W * 0.12, H * 0.76, W * 0.88, H * 0.76, W + 30, H + 28);
  ctx.stroke();
  /* goldene Locke */
  ctx.beginPath();
  ctx.arc(W * 0.07, H * 0.85, clamp(H * 0.02, 10, 22), -2.6, 1.2);
  ctx.stroke();

  /* Santa-Handschuhe */
  drawMitten(W / 2 - W * 0.14, H * 1.0, H * 0.05);
  drawMitten(W / 2 + W * 0.14, H * 1.0, H * 0.05);

  /* Turbo-Speedlines */
  if (Input.turbo) {
    ctx.strokeStyle = "rgba(255,255,255,.35)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + G.t * 3;
      const r1 = H * 0.45, r2 = H * (0.5 + 0.08 * Math.sin(G.t * 20 + i));
      ctx.moveTo(W / 2 + Math.cos(a) * r1 * 1.4, H * 0.55 + Math.sin(a) * r1);
      ctx.lineTo(W / 2 + Math.cos(a) * r2 * 1.4, H * 0.55 + Math.sin(a) * r2);
    }
    ctx.stroke();
  }
}

function drawDeer(x, y, s, ph, lead) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const gallop = Math.sin(ph * 10);

  /* Beine */
  ctx.strokeStyle = "#241610";
  ctx.lineWidth = 4.5; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-14, 2); ctx.lineTo(-14 + gallop * 8, 24);
  ctx.moveTo(-7, 2);  ctx.lineTo(-7 - gallop * 8, 24);
  ctx.moveTo(9, 2);   ctx.lineTo(9 - gallop * 8, 24);
  ctx.moveTo(16, 2);  ctx.lineTo(16 + gallop * 8, 24);
  ctx.stroke();

  /* Körper */
  ctx.fillStyle = "#4a2f1d";
  ctx.beginPath(); ctx.ellipse(0, 0, 22, 10, 0, 0, TAU); ctx.fill();
  /* Bauch hell */
  ctx.fillStyle = "#6a4a30";
  ctx.beginPath(); ctx.ellipse(0, 4, 16, 5, 0, 0, TAU); ctx.fill();
  /* Hals + Kopf */
  ctx.fillStyle = "#4a2f1d";
  ctx.beginPath();
  ctx.moveTo(14, -3); ctx.lineTo(24, -15); ctx.lineTo(29, -10); ctx.lineTo(18, 3);
  ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.ellipse(27, -16, 7, 5, -0.5, 0, TAU); ctx.fill();
  /* Geweih */
  ctx.strokeStyle = "#d8c39a"; ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(29, -20); ctx.lineTo(33, -31); ctx.moveTo(31, -25); ctx.lineTo(37, -29);
  ctx.moveTo(28, -20); ctx.lineTo(25, -31); ctx.moveTo(27, -25); ctx.lineTo(22, -29);
  ctx.stroke();
  /* Nase */
  if (lead) {
    const glow = ctx.createRadialGradient(32, -13, 1, 32, -13, 12);
    glow.addColorStop(0, "rgba(255,60,60,.9)");
    glow.addColorStop(1, "rgba(255,60,60,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(20, -25, 24, 24);
    ctx.fillStyle = "#ff3b3b";
    ctx.beginPath(); ctx.arc(32, -13, 3.2, 0, TAU); ctx.fill();
  } else {
    ctx.fillStyle = "#2a1a10";
    ctx.beginPath(); ctx.arc(31, -13, 2.4, 0, TAU); ctx.fill();
  }
  /* roter Schalensaal */
  ctx.strokeStyle = "#c33"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(16, -2); ctx.lineTo(21, 0); ctx.stroke();
  ctx.restore();
}

function drawMitten(x, y, r) {
  ctx.fillStyle = "#d9d9e4";
  ctx.beginPath(); ctx.arc(x, y - r * 0.3, r * 0.75, 0, TAU); ctx.fill();
  ctx.fillStyle = "#c22";
  ctx.beginPath(); ctx.arc(x, y + r * 0.35, r, 0, TAU); ctx.fill();
}

/* ---------- Vignette / Flash ---------- */
function drawVignette() {
  const W = CAM.W, H = CAM.H;
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 0.95);
  vg.addColorStop(0, "rgba(0,0,20,0)");
  vg.addColorStop(1, "rgba(0,0,20,.42)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
  if (G.flash > 0) {
    ctx.fillStyle = "rgba(255,40,40," + (G.flash * 0.45) + ")";
    ctx.fillRect(0, 0, W, H);
  }
}

/* ---------- HUD ---------- */
let hudCache = {};
function updateHUD() {
  if (G.state !== "play" && G.state !== "pause") return;
  const c = hudCache;
  const set = (id, txt) => { if (c[id] !== txt) { c[id] = txt; $(id).textContent = txt; } };

  set("hud-score", "⭐ " + G.score);
  set("hud-lives", "❤️".repeat(Math.max(0, G.lives)) || "💔");
  set("hud-gifts", "🎁 " + G.delivered + "/" + CFG.quote);
  set("hud-speed", Math.round(G.speed * 1.9) + " km/h" + (Input.turbo ? " ⚡" : ""));
  set("hud-mute", Sound.muted ? "🔇 (M)" : "🔊 (M)");

  const tEl = $("hud-time");
  const tTxt = Math.ceil(G.time) + "s";
  if (c.time !== tTxt) { c.time = tTxt; tEl.textContent = tTxt; }
  tEl.classList.toggle("warn", G.time < 15);

  /* Kompass: nächstes Ziel */
  let tx, tz, label;
  const gate = World.gates[G.gateIdx];
  if (gate && !gate.finish) { tx = gate.x; tz = gate.z; label = "TOR"; }
  else if (G.delivered < CFG.quote) {
    /* Geschenkhaus suchen */
    let best = null, bd = 1e18;
    for (const h of World.houses) {
      if (!h.gift || h.done) continue;
      const d2 = (h.x - G.x) ** 2 + (h.z - G.z) ** 2;
      if (d2 < bd) { bd = d2; best = h; }
    }
    if (best) { tx = best.x; tz = best.z; label = "🎁"; }
    else { tx = gate ? gate.x : G.x; tz = gate ? gate.z : G.z; label = "TOR"; }
  } else if (gate) { tx = gate.x; tz = gate.z; label = "🏁"; }

  if (tx !== undefined) {
    const bearing = Math.atan2(tx - G.x, tz - G.z);
    const diff = bearing - G.yaw;
    const deg = Math.atan2(Math.sin(diff), Math.cos(diff)) * 180 / Math.PI;
    $("hud-compass").textContent = label === "🎁" ? "🎁" : (label === "🏁" ? "🏁" : "➤");
    $("hud-compass").style.transform = "rotate(" + Math.round(deg) + "deg)";
    const d = Math.round(Math.sqrt((tx - G.x) ** 2 + (tz - G.z) ** 2));
    set("hud-dist", label + " in " + d + "m");
  }

  /* Abwurf-Prompt */
  let prompt = null;
  for (const h of World.houses) {
    if (!h.gift || h.done) continue;
    const dx = h.x - G.x, dz = h.z - G.z;
    if (dx * dx + dz * dz < 30 * 30 && G.y > h.h + h.roof - 2 && G.y < h.h + h.roof + 32) {
      prompt = true; break;
    }
  }
  const pEl = $("hud-prompt");
  const show = !!prompt && G.state === "play";
  if (c.prompt !== show) { c.prompt = show; pEl.classList.toggle("hidden", !show); }
}

/* ============================================================
   Eingabe
   ============================================================ */
const KEYMAP = {
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right",
  ArrowUp: "up", KeyW: "up",
  ArrowDown: "down", KeyS: "down",
  ShiftLeft: "turbo", ShiftRight: "turbo",
};
function attachInput() {
  window.addEventListener("keydown", e => {
    if (e.repeat) { e.preventDefault(); return; }
    if (KEYMAP[e.code] !== undefined) {
      Input[KEYMAP[e.code]] = true;
      e.preventDefault();
    }
    if (e.code === "Space") {
      if (G.state === "title") startPlay();
      else if (G.state === "over" || G.state === "win") startPlay();
      else Input.dropPressed = true;
      e.preventDefault();
    }
    if (e.code === "KeyM") {
      Sound.init(); Sound.toggle();
    }
    if (e.code === "KeyP") {
      if (G.state === "play") { G.state = "pause"; $("ovl-pause").classList.remove("hidden"); }
      else if (G.state === "pause") { G.state = "play"; $("ovl-pause").classList.add("hidden"); }
    }
    if (e.code === "KeyR" && G.state !== "title") startPlay();
    if (e.code === "Enter" && (G.state === "title" || G.state === "over" || G.state === "win")) startPlay();
  });
  window.addEventListener("keyup", e => {
    if (KEYMAP[e.code] !== undefined) Input[KEYMAP[e.code]] = false;
  });

  $("btn-start").addEventListener("click", startPlay);
  $("btn-again").addEventListener("click", startPlay);

  /* Touch-Buttons */
  if ("ontouchstart" in window) {
    $("touch").classList.remove("hidden");
    const bind = (id, prop) => {
      const el = $(id);
      el.addEventListener("touchstart", e => { e.preventDefault(); Input[prop] = true; }, { passive: false });
      el.addEventListener("touchend", e => { e.preventDefault(); Input[prop] = false; }, { passive: false });
    };
    bind("t-left", "left"); bind("t-right", "right");
    bind("t-up", "up"); bind("t-down", "down"); bind("t-turbo", "turbo");
    $("t-drop").addEventListener("touchstart", e => {
      e.preventDefault();
      if (G.state === "title" || G.state === "over" || G.state === "win") startPlay();
      else Input.dropPressed = true;
    }, { passive: false });
  }

  window.addEventListener("resize", resize);
}

/* ============================================================
   Boot & Loop
   ============================================================ */
let lastTs = 0;
function loop(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  update(dt);
  render();
  requestAnimationFrame(loop);
}

function boot() {
  canvas = $("game");
  ctx = canvas.getContext("2d");
  resize();
  initStars();
  reset();
  attachInput();
  $("hud").classList.add("hidden");
  requestAnimationFrame(loop);
}

/* DOM-ready abwarten (oder sofort starten) */
if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else if (typeof window !== "undefined") {
    boot();
  }
}

/* Hook für den Smoke-Test */
if (typeof window !== "undefined") {
  window.Sleigh = { G, Input, World, CFG, Sound, update, render, reset, startPlay, initWorld, gameOver, winGame, boot };
}
