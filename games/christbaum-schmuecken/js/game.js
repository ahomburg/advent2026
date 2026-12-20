/* ============================================================
   Christbaum schmücken – 3D 🎄
   Türchen 22 des Adventskalenders.

   - In der Mitte steht ein großer Christbaum (4 Kegelschichten),
     rundherum Nachtlandschaft mit Mond, Sternen, Geschenken
     und Schneemann – eigene Mini-WebGL-Engine, kein CDN.
   - Links die Schmuckkiste: Kugeln (6 Farben), Kerzen (3 Farben),
     Stern + Entfernen-Modus. Auswählen und auf den Baum klicken.
   - Rechtsklick (oder 🧹) entfernt Schmuck an der angeklickten Stelle.
   - 💡 Lichterkette: blinkende Birnchen am Baum.
   - 💾 Teilen: Baum als kurzen Code oder Link (?baum=…) – Freunde
     sehen genau deinen Baum. Speicherung lokal (localStorage).

   Keine Abhängigkeiten, kein Build, kein Server nötig.
   ============================================================ */
"use strict";

/* ---------------- Utilities ---------------- */

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
const TAU = Math.PI * 2;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const now = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());

/* ---------------- DOM ---------------- */

const el = (id) => document.getElementById(id);
const sceneCanvas = el("scene"), snowCanvas = el("snow");
const paletteList = el("palette-list");
const badgeCount = el("badge-count"), badgeLights = el("badge-lights");
const btnLights = el("btn-lights"), btnReset = el("btn-reset"), btnShare = el("btn-share");
const overlayShare = el("overlay-share"), overlayStart = el("overlay-start");
const shareCodeEl = el("share-code"), shareMsgEl = el("share-msg");
const btnShareCopy = el("btn-share-copy"), btnShareLink = el("btn-share-link");
const btnShareLoad = el("btn-share-load"), btnShareClose = el("btn-share-close");
const btnStart = el("btn-start");
const hintEl = el("hint");

/* ---------------- Konstanten: Baum & Schmuck ---------------- */

/* 4 Kegelschichten des Baums: Basis-Höhe y0, Radius r, Höhe h */
const TREE_LAYERS = [
  { y0: 0.35, r: 1.55, h: 1.15 },
  { y0: 1.25, r: 1.25, h: 1.05 },
  { y0: 2.05, r: 0.92, h: 0.95 },
  { y0: 2.80, r: 0.58, h: 0.95 },
];
const TREE_TOP = TREE_LAYERS[3].y0 + TREE_LAYERS[3].h;   // 3.75 – Spitze
const TREE_GREENS = [
  [0.10, 0.32, 0.16],
  [0.12, 0.37, 0.18],
  [0.14, 0.42, 0.20],
  [0.17, 0.47, 0.23],
];

const KUGEL_COLORS = [
  [0.83, 0.16, 0.16],  // rot
  [0.96, 0.77, 0.26],  // gold
  [0.16, 0.43, 0.83],  // blau
  [0.18, 0.68, 0.31],  // grün
  [0.61, 0.31, 0.83],  // lila
  [0.87, 0.90, 0.93],  // silber
];
const KERZE_COLORS = [
  [0.95, 0.93, 0.88],  // weiß
  [0.78, 0.18, 0.18],  // rot
  [0.16, 0.43, 0.83],  // blau
];
const STERN_COLOR = [1.0, 0.84, 0.30];

/* Die Schmuckkiste links. p = Index in dieser Liste (wird im Code kodiert). */
const PALETTE = [
  { t: "kugel", c: 0, emoji: "🔴", name: "Kugel rot" },
  { t: "kugel", c: 1, emoji: "🟡", name: "Kugel gold" },
  { t: "kugel", c: 2, emoji: "🔵", name: "Kugel blau" },
  { t: "kugel", c: 3, emoji: "🟢", name: "Kugel grün" },
  { t: "kugel", c: 4, emoji: "🟣", name: "Kugel lila" },
  { t: "kugel", c: 5, emoji: "⚪", name: "Kugel silber" },
  { t: "kerze", c: 0, emoji: "🕯️", name: "Kerze weiß" },
  { t: "kerze", c: 1, emoji: "🟥", name: "Kerze rot" },
  { t: "kerze", c: 2, emoji: "🟦", name: "Kerze blau" },
  { t: "stern", c: 0, emoji: "⭐", name: "Stern gold" },
  { t: "remove", emoji: "🧹", name: "Entfernen" },
];
const PALETTE_REMOVE = PALETTE.length - 1;

const state = {
  ornaments: [],        // { p, l, a, u } – p=Palette-Index, l=Schicht, a=Winkel, u=Höhe in Schicht
  sel: 0,               // gewähltes Schmuckstück
  lights: false,
};

/* ---------------- Kamera ---------------- */

const cam = { yaw: 0.7, pitch: 0.34, dist: 8.5, target: [0, 1.75, 0] };
let lastInteract = 0;
const FOV = (55 * Math.PI) / 180;

function camEye() {
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  return [
    cam.target[0] + cam.dist * cp * Math.sin(cam.yaw),
    cam.target[1] + cam.dist * sp,
    cam.target[2] + cam.dist * cp * Math.cos(cam.yaw),
  ];
}

/* Strahl aus Kamera durch Pixel (ndcX/ndcY in [-1,1]) – ohne Matrix-Invertierung */
function screenRay(ndcX, ndcY, aspect) {
  const eye = camEye();
  let f = [cam.target[0] - eye[0], cam.target[1] - eye[1], cam.target[2] - eye[2]];
  const fl = Math.hypot(...f); f = f.map((v) => v / fl);
  let r = [-f[2], 0, f[0]];                       // right = f × up, up=(0,1,0)
  const rl = Math.hypot(...r) || 1; r = r.map((v) => v / rl);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]; // up = right × f
  const t = Math.tan(FOV / 2);
  const d = [
    f[0] + r[0] * ndcX * t * aspect + u[0] * ndcY * t,
    f[1] + r[1] * ndcX * t * aspect + u[1] * ndcY * t,
    f[2] + r[2] * ndcX * t * aspect + u[2] * ndcY * t,
  ];
  const dl = Math.hypot(...d);
  return { o: eye, d: d.map((v) => v / dl) };
}

/* Rückprojektion eines Weltpunkts in NDC ([-1,1]) – für Tests & Genauigkeitscheck */
function projectNDC(p, aspect) {
  const a = aspect || (sceneCanvas.width / Math.max(1, sceneCanvas.height)) || 1;
  const proj = m4Persp(FOV, a, 0.1, 120);
  const view = m4LookAt(camEye(), cam.target);
  const m = (mtx, v) => [
    mtx[0] * v[0] + mtx[4] * v[1] + mtx[8] * v[2] + mtx[12],
    mtx[1] * v[0] + mtx[5] * v[1] + mtx[9] * v[2] + mtx[13],
    mtx[2] * v[0] + mtx[6] * v[1] + mtx[10] * v[2] + mtx[14],
    mtx[3] * v[0] + mtx[7] * v[1] + mtx[11] * v[2] + mtx[15],
  ];
  const vp = m(view, [p[0], p[1], p[2], 1]);
  const cp = m(proj, vp);
  if (cp[3] <= 0) return null;
  return [cp[0] / cp[3], cp[1] / cp[3]];
}

/* ---------------- Raycast: Strahl ∩ Baumkegel ---------------- */

/* Liefert { t, l, a, u } des nächsten Treffers auf einer Kegelschicht oder null. */
function rayTree(ray) {
  let best = null;
  for (let l = 0; l < TREE_LAYERS.length; l++) {
    const L = TREE_LAYERS[l];
    const y1 = L.y0 + L.h, k = L.r / L.h;          // Kegel: x²+z² = k²(y1-y)²
    const ox = ray.o[0], oy = ray.o[1], oz = ray.o[2];
    const dx = ray.d[0], dy = ray.d[1], dz = ray.d[2];
    const A = dx * dx + dz * dz - k * k * dy * dy;
    const B = 2 * (ox * dx + oz * dz + k * k * (y1 - oy) * dy);
    const C = ox * ox + oz * oz - k * k * (y1 - oy) * (y1 - oy);
    let disc = B * B - 4 * A * C;
    if (disc < 0 || Math.abs(A) < 1e-9) continue;
    disc = Math.sqrt(disc);
    for (const t of [(-B - disc) / (2 * A), (-B + disc) / (2 * A)]) {
      if (t < 0.05) continue;
      const y = oy + t * dy;
      if (y < L.y0 - 0.02 || y > y1 + 0.02) continue;
      if (!best || t < best.t) {
        const x = ox + t * dx, z = oz + t * dz;
        best = { t, l, a: Math.atan2(z, x), u: clamp((y - L.y0) / L.h, 0, 1) };
      }
    }
  }
  /* Spitze oben: Kugel um den Apex – dort landet der Stern */
  if (!best) {
    const hit = raySphere(ray, [0, TREE_TOP, 0], 0.30);
    if (hit) {
      const hx = ray.o[0] + ray.d[0] * hit, hz = ray.o[2] + ray.d[2] * hit;
      best = { t: hit, l: 3, a: Math.atan2(hz, hx), u: 1 };
    }
  }
  return best;
}

/* Strahl ∩ Kugel: kleinstes t > 0 oder null */
function raySphere(ray, c, r) {
  const oc = [c[0] - ray.o[0], c[1] - ray.o[1], c[2] - ray.o[2]];   // center - origin
  const tca = oc[0] * ray.d[0] + oc[1] * ray.d[1] + oc[2] * ray.d[2];
  if (tca < 0) return null;
  const d2 = oc[0] * oc[0] + oc[1] * oc[1] + oc[2] * oc[2] - tca * tca;
  if (d2 > r * r) return null;
  const t = tca - Math.sqrt(r * r - d2);
  return t > 0.05 ? t : null;
}

/* ---------------- Ornament-Positionen ---------------- */

/* Punkt auf der Kegeloberfläche der Schicht l */
function layerPoint(l, ang, u) {
  const L = TREE_LAYERS[l];
  const y = L.y0 + u * L.h;
  const rad = L.r * (1 - u);
  return [Math.cos(ang) * rad, y, Math.sin(ang) * rad];
}

/* Aufhängepunkt (leicht nach außen versetzt) */
function attachPoint(o) {
  const p = layerPoint(o.l, o.a, o.u);
  return [p[0] + Math.cos(o.a) * 0.035, p[1], p[2] + Math.sin(o.a) * 0.035];
}

/* Weltposition des Ornaments (Mitte) – für Raycast beim Entfernen */
function ornamentPos(o) {
  const P = attachPoint(o);
  const item = PALETTE[o.p];
  if (item.t === "kugel") return [P[0], P[1] - 0.17, P[2]];
  if (item.t === "kerze") return [P[0], P[1] + 0.10, P[2]];
  return P;
}

/* ---------------- Aktionen ---------------- */

function placeAtRay(ray) {
  const hit = rayTree(ray);
  if (!hit) return null;
  const o = { p: state.sel, l: hit.l, a: hit.a, u: clamp(hit.u, 0.04, 0.99) };
  state.ornaments.push(o);
  afterChange();
  blip(660 + (o.p % 5) * 60);
  return o;
}

function removeNearest(ray) {
  let bestT = Infinity, bestI = -1;
  for (let i = 0; i < state.ornaments.length; i++) {
    const t = raySphere(ray, ornamentPos(state.ornaments[i]), 0.18);
    if (t !== null && t < bestT) { bestT = t; bestI = i; }
  }
  if (bestI < 0) return false;
  state.ornaments.splice(bestI, 1);
  afterChange();
  blip(220);
  return true;
}

function resetTree() {
  state.ornaments = [];
  afterChange();
  blip(180);
}

function afterChange() {
  rebuildOrnaments();
  updateBadge();
  saveLocal();
}

function updateBadge() {
  badgeCount.textContent = "✨ " + state.ornaments.length + (state.ornaments.length === 1 ? " Schmuckstück" : " Schmuckstücke");
}

function setLights(on) {
  state.lights = !!on;
  btnLights.classList.toggle("active", state.lights);
  badgeLights.textContent = state.lights ? "💡 Lichterkette an" : "💡 Lichterkette aus";
  saveLocal();
}

/* ---------------- Teilen: Code ↔ Ornamente ---------------- */

/* 3 Base64url-Zeichen pro Ornament: n = ((p*4 + l)*8 + uq)*48 + aq  (uq 0..7, aq 0..47) */
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const AQ_STEPS = 48, UQ_STEPS = 8;

function encodeOrnaments() {
  let s = "";
  for (const o of state.ornaments) {
    const aq = Math.round(((o.a % TAU) / TAU) * AQ_STEPS) % AQ_STEPS;
    const uq = clamp(Math.round(o.u * UQ_STEPS), 0, UQ_STEPS - 1);
    const n = ((o.p * TREE_LAYERS.length + o.l) * UQ_STEPS + uq) * AQ_STEPS + aq;
    s += B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  return s;
}

function decodeOrnaments(input) {
  if (typeof input !== "string") return false;
  const code = input.replace(/[\s]/g, "");
  if (code.length === 0 || code.length % 3 !== 0) return false;
  const out = [];
  for (let i = 0; i < code.length; i += 3) {
    const c0 = B64.indexOf(code[i]), c1 = B64.indexOf(code[i + 1]), c2 = B64.indexOf(code[i + 2]);
    if (c0 < 0 || c1 < 0 || c2 < 0) return false;
    const n = (c0 << 12) | (c1 << 6) | c2;
    const aq = n % AQ_STEPS;
    const rest = Math.floor(n / AQ_STEPS);
    const uq = rest % UQ_STEPS;
    const rest2 = Math.floor(rest / UQ_STEPS);
    const l = rest2 % TREE_LAYERS.length;
    const p = Math.floor(rest2 / TREE_LAYERS.length);
    if (p >= PALETTE_REMOVE) return false;                 // "remove" ist kein Schmuck
    if (p < 0 || l < 0) return false;
    out.push({ p, l, a: (aq / AQ_STEPS) * TAU, u: (uq + 0.5) / UQ_STEPS });
  }
  return out;
}

function loadOrnaments(list) {
  state.ornaments = list.slice();
  afterChange();
}

function shareURL() {
  const code = encodeOrnaments();
  let base = "";
  try { base = window.location.href.split(/[?#]/)[0]; } catch (e) { /* Tests */ }
  return (base || "") + "?baum=" + code;
}

/* ---------------- localStorage ---------------- */

const LS_KEY = "advent2026-christbaum";

function saveLocal() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify({ code: encodeOrnaments(), lights: state.lights }));
  } catch (e) { /* privatmodus etc. */ }
}

function loadLocal() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    const list = decodeOrnaments(data.code || "");
    if (!list) return false;
    state.ornaments = list;
    setLights(!!data.lights);
    rebuildOrnaments();
    updateBadge();
    return true;
  } catch (e) { return false; }
}

function loadSharedFromURL() {
  let code = null;
  try { code = new URLSearchParams(window.location.search).get("baum"); } catch (e) { return false; }
  if (!code) return false;
  const list = decodeOrnaments(code);
  if (!list) return false;
  loadOrnaments(list);
  overlayStart.classList.add("hidden");   // geteilter Baum direkt zeigen
  return true;
}

/* ---------------- Mini-WebGL-Engine ---------------- */

let gl = null, prog = null, aPos = 0, aNorm = 0, aCol = 0;
const u = {};

function m4Persp(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), m = new Float32Array(16);
  m[0] = f / aspect; m[5] = f;
  m[10] = (far + near) / (near - far); m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  return m;
}
function m4LookAt(eye, target) {
  const up = [0, 1, 0];
  let fx = target[0] - eye[0], fy = target[1] - eye[1], fz = target[2] - eye[2];
  const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
  let sx = fy * up[2] - fz * up[1], sy = fz * up[0] - fx * up[2], sz = fx * up[1] - fy * up[0];
  const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
  const ux = sy * fz - sz * fy, uy = sz * fx - sx * fz, uz = sx * fy - sy * fx;
  const m = new Float32Array(16);
  m[0] = sx; m[1] = ux; m[2] = -fx; m[3] = 0;
  m[4] = sy; m[5] = uy; m[6] = -fy; m[7] = 0;
  m[8] = sz; m[9] = uz; m[10] = -fz; m[11] = 0;
  m[12] = -(sx * eye[0] + sy * eye[1] + sz * eye[2]);
  m[13] = -(ux * eye[0] + uy * eye[1] + uz * eye[2]);
  m[14] = fx * eye[0] + fy * eye[1] + fz * eye[2];
  m[15] = 1;
  return m;
}

const VS = `
attribute vec3 aPos; attribute vec3 aNorm; attribute vec3 aCol;
uniform mat4 uProj; uniform mat4 uView; uniform mat4 uModel;
varying vec3 vCol; varying float vDist;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vec4 vp = uView * wp;
  vDist = length(vp.xyz);
  vCol = aCol;
  gl_Position = uProj * vp;
}`;

const FS = `
precision mediump float;
varying vec3 vCol; varying float vDist;
uniform vec3 uFogCol; uniform float uFogK;
void main() {
  float f = clamp(1.0 - exp(-uFogK * vDist * vDist), 0.0, 1.0);
  gl_FragColor = vec4(mix(vCol, uFogCol, f), 1.0);
}`;

const SKY = [0.045, 0.07, 0.135];

function initGL() {
  gl = sceneCanvas.getContext("webgl", { antialias: true }) ||
       sceneCanvas.getContext("experimental-webgl");
  if (!gl) throw new Error("WebGL nicht verfügbar");

  function sh(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);

  aPos = gl.getAttribLocation(prog, "aPos");
  aNorm = gl.getAttribLocation(prog, "aNorm");
  aCol = gl.getAttribLocation(prog, "aCol");
  for (const n of ["uProj", "uView", "uModel", "uFogCol", "uFogK"])
    u[n] = gl.getUniformLocation(prog, n);

  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(SKY[0], SKY[1], SKY[2], 1);
  gl.uniform3f(u.uFogCol, SKY[0], SKY[1], SKY[2]);
  gl.uniform1f(u.uFogK, 0.0012);
}

/* ---------------- Licht & Mesh-Bauer (Shading wird in die Vertexfarben gebacken) ---------------- */

const LDIR = (() => {
  const v = [-0.45, 0.78, 0.42], l = Math.hypot(...v);
  return v.map((x) => x / l);
})();
const AMB = [0.36, 0.39, 0.50];
const DIF = [0.55, 0.58, 0.64];
const GLOW = { p: [0, TREE_TOP + 0.35, 0], col: [1.0, 0.86, 0.6], int: 0.9, range: 7.0 };

function shade(px, py, pz, nx, ny, nz, c, em) {
  if (em) return [c[0], c[1], c[2]];
  const ndl = Math.max(0, nx * LDIR[0] + ny * LDIR[1] + nz * LDIR[2]);
  const dx = px - GLOW.p[0], dy = py - GLOW.p[1], dz = pz - GLOW.p[2];
  const d = Math.hypot(dx, dy, dz);
  const s = GLOW.int * Math.max(0, 1 - d / GLOW.range);
  const s2 = s * s;
  return [
    clamp(c[0] * (AMB[0] + DIF[0] * ndl + GLOW.col[0] * s2 * 1.4), 0, 1),
    clamp(c[1] * (AMB[1] + DIF[1] * ndl + GLOW.col[1] * s2 * 1.4), 0, 1),
    clamp(c[2] * (AMB[2] + DIF[2] * ndl + GLOW.col[2] * s2 * 1.4), 0, 1),
  ];
}

function newCtx() { return { a: [] }; }
function pushV(ctx, x, y, z, nx, ny, nz, r, g, b) {
  ctx.a.push(x, y, z, nx, ny, nz, r, g, b);
}
function pushTri(ctx, p1, p2, p3, n, c, em) {
  for (const p of [p1, p2, p3]) {
    const s = shade(p[0], p[1], p[2], n[0], n[1], n[2], c, em);
    pushV(ctx, p[0], p[1], p[2], n[0], n[1], n[2], s[0], s[1], s[2]);
  }
}
function pushQuad(ctx, p1, p2, p3, p4, n, c, em) {
  pushTri(ctx, p1, p2, p3, n, c, em);
  pushTri(ctx, p1, p3, p4, n, c, em);
}

function pushBox(ctx, cx, cy, cz, sx, sy, sz, ry, c, em) {
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  const co = Math.cos(ry || 0), si = Math.sin(ry || 0);
  const pt = (lx, ly, lz) => [cx + lx * co + lz * si, cy + ly, cz - lx * si + lz * co];
  const nr = (lx, ly, lz) => [lx * co + lz * si, ly, -lx * si + lz * co];
  const faces = [
    { c: [[hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz], [-hx, -hy, hz]], n: [1, 0, 0] },
    { c: [[-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz], [hx, -hy, -hz]], n: [-1, 0, 0] },
    { c: [[-hx, hy, hz], [-hx, hy, -hz], [hx, hy, -hz], [hx, hy, hz]], n: [0, 1, 0] },
    { c: [[-hx, -hy, -hz], [-hx, -hy, hz], [hx, -hy, hz], [hx, -hy, -hz]], n: [0, -1, 0] },
    { c: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]], n: [0, 0, 1] },
    { c: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]], n: [0, 0, -1] },
  ];
  for (const f of faces)
    pushQuad(ctx, pt(...f.c[0]), pt(...f.c[1]), pt(...f.c[2]), pt(...f.c[3]), nr(...f.n), c, em);
}

function pushDiscY(ctx, cx, y, cz, r, segs, c, em) {
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * TAU, a1 = ((i + 1) / segs) * TAU;
    pushTri(ctx,
      [cx, y, cz],
      [cx + Math.cos(a0) * r, y, cz + Math.sin(a0) * r],
      [cx + Math.cos(a1) * r, y, cz + Math.sin(a1) * r],
      [0, 1, 0], c, em);
  }
}

function pushCylY(ctx, cx, y0, cz, r, h, segs, c, em) {
  const y1 = y0 + h;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * TAU, a1 = ((i + 1) / segs) * TAU;
    const am = (a0 + a1) / 2;
    pushQuad(ctx,
      [cx + Math.cos(a0) * r, y0, cz + Math.sin(a0) * r],
      [cx + Math.cos(a1) * r, y0, cz + Math.sin(a1) * r],
      [cx + Math.cos(a1) * r, y1, cz + Math.sin(a1) * r],
      [cx + Math.cos(a0) * r, y1, cz + Math.sin(a0) * r],
      [Math.cos(am), 0, Math.sin(am)], c, em);
  }
  pushDiscY(ctx, cx, y1, cz, r, segs, c, em);
}

function pushConeY(ctx, cx, yBase, cz, r, h, segs, c, em) {
  const apex = [cx, yBase + h, cz];
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * TAU, a1 = ((i + 1) / segs) * TAU;
    const p0 = [cx + Math.cos(a0) * r, yBase, cz + Math.sin(a0) * r];
    const p1 = [cx + Math.cos(a1) * r, yBase, cz + Math.sin(a1) * r];
    const am = (a0 + a1) / 2;
    const nl = Math.hypot(Math.cos(am) * h, r, Math.sin(am) * h) || 1;
    const n = [Math.cos(am) * h / nl, r / nl, Math.sin(am) * h / nl];
    pushQuad(ctx, p0, p1, apex, apex, n, c, em);
  }
}

function pushConeX(ctx, xBase, cy, cz, r, h, segs, c, em) {
  const apex = [xBase + h, cy, cz];
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * TAU, a1 = ((i + 1) / segs) * TAU;
    const p0 = [xBase, cy + Math.cos(a0) * r, cz + Math.sin(a0) * r];
    const p1 = [xBase, cy + Math.cos(a1) * r, cz + Math.sin(a1) * r];
    const am = (a0 + a1) / 2;
    const nl = Math.hypot(r, Math.cos(am) * h, Math.sin(am) * h) || 1;
    const n = [r / nl, Math.cos(am) * h / nl, Math.sin(am) * h / nl];
    pushQuad(ctx, p0, p1, apex, apex, n, c, em);
  }
}

function pushSphereY(ctx, cx, cy, cz, r, segs, rings, c, em, sy) {
  const syy = sy || 1;
  for (let i = 0; i < rings; i++) {
    const t0 = (i / rings) * Math.PI, t1 = ((i + 1) / rings) * Math.PI;
    for (let j = 0; j < segs; j++) {
      const a0 = (j / segs) * TAU, a1 = ((j + 1) / segs) * TAU;
      const p = (t, a) => [
        cx + Math.sin(t) * Math.cos(a) * r, cy + Math.cos(t) * r * syy, cz + Math.sin(t) * Math.sin(a) * r];
      const q = [p(t0, a0), p(t0, a1), p(t1, a1), p(t1, a0)];
      const nrm = (pt) => [(pt[0] - cx) / r, (pt[1] - cy) / (r * syy), (pt[2] - cz) / r];
      pushQuad(ctx, q[0], q[1], q[2], q[3], nrm(q[0]), c, em);
    }
  }
}

/* Flacher 5-Zacken-Stern in der XY-Ebene, gedreht um ry, Dicke entlang Z */
function pushStar(ctx, cx, cy, cz, R, ry, c, em) {
  const co = Math.cos(ry), si = Math.sin(ry);
  const loc = (x, y, z) => [cx + x * co + z * si, cy + y, cz - x * si + z * co];
  const d = 0.02;
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? R : R * 0.45;
    pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
  }
  const c0f = loc(0, 0, d), c0b = loc(0, 0, -d);
  for (let i = 0; i < 10; i++) {
    const p1 = pts[i], p2 = pts[(i + 1) % 10];
    const f1 = loc(p1[0], p1[1], d), f2 = loc(p2[0], p2[1], d);
    const b1 = loc(p1[0], p1[1], -d), b2 = loc(p2[0], p2[1], -d);
    const nz = [si, 0, co];                 // Front-Normale = +Z gedreht
    pushTri(ctx, c0f, f1, f2, nz, c, em);
    pushTri(ctx, c0b, b2, b1, [-nz[0], -nz[1], -nz[2]], c, em);
    pushQuad(ctx, f1, f2, b2, b1, [0, 1, 0], c, em);
  }
}

function mkMesh(ctx) {
  const arr = new Float32Array(ctx.a);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
  return { vbo, n: arr.length / 9 };
}

function drawMesh(mesh) {
  if (!mesh) return;
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
  gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 36, 0);
  gl.vertexAttribPointer(aNorm, 3, gl.FLOAT, false, 36, 12);
  gl.vertexAttribPointer(aCol, 3, gl.FLOAT, false, 36, 24);
  gl.enableVertexAttribArray(aPos);
  gl.enableVertexAttribArray(aNorm);
  gl.enableVertexAttribArray(aCol);
  gl.uniformMatrix4fv(u.uModel, false, IDENT);
  gl.drawArrays(gl.TRIANGLES, 0, mesh.n);
}

const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

/* ---------------- Statische Welt ---------------- */

let worldMesh = null;

function buildWorld() {
  if (worldMesh && gl) gl.deleteBuffer(worldMesh.vbo);
  const ctx = newCtx();
  const rng = mulberry32(20261222);

  /* verschneiter Boden */
  pushDiscY(ctx, 0, 0, 0, 18, 44, [0.74, 0.81, 0.91], false);

  /* Sterne am Himmel */
  for (let i = 0; i < 90; i++) {
    const a = rng() * TAU, e = 0.15 + rng() * 1.2, r = 34;
    const y = Math.sin(e) * r, rad = Math.cos(e) * r;
    const b = 0.6 + rng() * 0.4;
    pushSphereY(ctx, Math.cos(a) * rad, y, Math.sin(a) * rad, 0.07 + rng() * 0.06, 5, 3, [b, b, b * 1.05], true);
  }
  /* Mond */
  pushSphereY(ctx, -13, 15, -19, 1.7, 12, 8, [1.0, 0.96, 0.82], true);

  /* Christbaum: Stamm + 4 Schichten */
  pushCylY(ctx, 0, 0, 0, 0.17, 0.55, 10, [0.32, 0.22, 0.13], false);
  for (let l = 0; l < TREE_LAYERS.length; l++) {
    const L = TREE_LAYERS[l];
    pushConeY(ctx, 0, L.y0, 0, L.r, L.h, 22, TREE_GREENS[l], false);
  }

  /* Geschenke rund um den Baum */
  const gifts = [
    [2.3, 0, 1.2, 0.55, 0.4, 0.55, 0.5, [0.75, 0.2, 0.2]],
    [-2.1, 0, 1.6, 0.45, 0.35, 0.45, 0.9, [0.2, 0.4, 0.8]],
    [1.8, 0, -2.2, 0.5, 0.3, 0.5, 0.2, [0.85, 0.6, 0.15]],
    [-1.7, 0, -2.0, 0.4, 0.45, 0.4, 1.3, [0.5, 0.25, 0.65]],
  ];
  for (const g of gifts) {
    pushBox(ctx, g[0], g[1] + g[4] / 2, g[2], g[3], g[4], g[5], g[6], g[7], false);
    pushBox(ctx, g[0], g[1] + g[4] + 0.015, g[2], g[3] * 0.3, 0.03, g[5] * 0.3, g[6], [0.95, 0.85, 0.4], false);
  }

  /* Schneemann */
  pushSphereY(ctx, 4.3, 0.45, 2.6, 0.45, 10, 6, [0.92, 0.95, 1.0], false);
  pushSphereY(ctx, 4.3, 1.1, 2.6, 0.32, 10, 6, [0.92, 0.95, 1.0], false);
  pushSphereY(ctx, 4.3, 1.62, 2.6, 0.22, 10, 6, [0.92, 0.95, 1.0], false);
  pushConeX(ctx, 4.3, 1.62, 2.6 - 0.22, 0.05, 0.22, 8, [0.95, 0.5, 0.1], false);

  worldMesh = mkMesh(ctx);
}

/* ---------------- Dynamische Meshes: Schmuck + Lichter + Flammen ---------------- */

let ornamentsMesh = null, dynMesh = null;

function buildOrnamentGeo(ctx, o) {
  const item = PALETTE[o.p];
  const P = attachPoint(o);
  if (item.t === "kugel") {
    const col = KUGEL_COLORS[item.c];
    pushCylY(ctx, P[0], P[1] - 0.055, P[2], 0.008, 0.055, 5, [0.8, 0.8, 0.85], false); // Aufhänger
    pushCylY(ctx, P[0], P[1] - 0.085, P[2], 0.028, 0.03, 6, [0.85, 0.7, 0.25], false);   // Kappe
    pushSphereY(ctx, P[0], P[1] - 0.17, P[2], 0.11, 10, 6, col, false);                  // Kugel
  } else if (item.t === "kerze") {
    const col = KERZE_COLORS[item.c];
    pushCylY(ctx, P[0], P[1], P[2], 0.035, 0.16, 8, col, false);       // Kerzenkörper
    pushCylY(ctx, P[0], P[1] + 0.16, P[2], 0.008, 0.03, 5, [0.1, 0.08, 0.06], false); // Docht
  } else if (item.t === "stern") {
    pushStar(ctx, P[0], P[1] + 0.02, P[2], 0.17, Math.PI / 2 - o.a, STERN_COLOR, true);
  }
}

function rebuildOrnaments() {
  if (!gl) return;
  if (ornamentsMesh) gl.deleteBuffer(ornamentsMesh.vbo);
  const ctx = newCtx();
  for (const o of state.ornaments) buildOrnamentGeo(ctx, o);
  ornamentsMesh = mkMesh(ctx);
}

/* Lichterkette + Kerzenflammen – wird jeden Frame neu gebaut (Blinken/Flackern) */
function rebuildDyn(t) {
  if (!gl) return;
  if (dynMesh) gl.deleteBuffer(dynMesh.vbo);
  const ctx = newCtx();
  if (state.lights) {
    let i = 0;
    for (let l = 0; l < TREE_LAYERS.length; l++) {
      for (const u of [0.3, 0.7]) {
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * TAU + l * 0.31;
          const p = layerPoint(l, a, u);
          const on = ((k + l * 3 + Math.floor(t * 2.5)) % 4) !== 3;
          if (!on) { i++; continue; }
          const col = i % 3 === 0 ? [1.0, 0.78, 0.35] : i % 3 === 1 ? [1.0, 0.4, 0.35] : [0.45, 1.0, 0.55];
          pushSphereY(ctx, p[0] + Math.cos(a) * 0.05, p[1] + 0.02, p[2] + Math.sin(a) * 0.05, 0.035, 5, 3, col, true);
          i++;
        }
      }
    }
  }
  /* Flammen über den Kerzen */
  for (let i = 0; i < state.ornaments.length; i++) {
    const o = state.ornaments[i];
    if (PALETTE[o.p].t !== "kerze") continue;
    const P = attachPoint(o);
    const fl = 1.5 + 0.5 * Math.sin(t * 13 + i * 2.1);
    pushSphereY(ctx, P[0], P[1] + 0.22, P[2], 0.032, 5, 3, [1.0, 0.72, 0.22], true, fl);
    pushSphereY(ctx, P[0], P[1] + 0.215, P[2], 0.015, 4, 2, [1.0, 0.95, 0.7], true);
  }
  dynMesh = mkMesh(ctx);
}

/* ---------------- Render-Loop ---------------- */

function resize() {
  const dpr = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
  const w = sceneCanvas.clientWidth || sceneCanvas.width || 800;
  const h = sceneCanvas.clientHeight || sceneCanvas.height || 600;
  sceneCanvas.width = Math.round(w * dpr);
  sceneCanvas.height = Math.round(h * dpr);
  snowCanvas.width = sceneCanvas.width;
  snowCanvas.height = sceneCanvas.height;
  if (gl) gl.viewport(0, 0, sceneCanvas.width, sceneCanvas.height);
}

function frame() {
  const t = now() / 1000;
  if (t - lastInteract > 4 && !drag) cam.yaw += 0.0016;   // langsames Drehen im Leerlauf

  const aspect = sceneCanvas.width / Math.max(1, sceneCanvas.height);
  const proj = m4Persp(FOV, aspect, 0.1, 120);
  const view = m4LookAt(camEye(), cam.target);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix4fv(u.uProj, false, proj);
  gl.uniformMatrix4fv(u.uView, false, view);
  drawMesh(worldMesh);
  drawMesh(ornamentsMesh);
  rebuildDyn(t);
  drawMesh(dynMesh);
  drawSnow(t);
}

/* ---------------- Schnee (2D-Overlay) ---------------- */

const flakes = [];
function initFlakes() {
  const rng = mulberry32(24122026);
  flakes.length = 0;
  for (let i = 0; i < 130; i++)
    flakes.push({ x: rng(), y: rng(), r: 0.8 + rng() * 2.2, s: 0.008 + rng() * 0.02, ph: rng() * TAU });
}

function drawSnow(t) {
  const c = snowCanvas.getContext("2d");
  if (!c) return;
  const dpr = snowCanvas.width / Math.max(1, snowCanvas.clientWidth || snowCanvas.width);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, snowCanvas.width, snowCanvas.height);
  c.fillStyle = "rgba(255,255,255,0.85)";
  const w = snowCanvas.width, h = snowCanvas.height;
  for (const f of flakes) {
    const y = ((f.y + t * f.s) % 1) * h;
    const x = (f.x + Math.sin(t * 0.7 + f.ph) * 0.01) * w;
    c.beginPath();
    c.arc(x, y, f.r * dpr, 0, TAU);
    c.fill();
  }
}

/* ---------------- Sound: kurzer Pling ---------------- */

let AC = null;
function blip(freq) {
  try {
    if (typeof window === "undefined") return;
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = "sine";
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.12, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + 0.25);
    o.connect(g); g.connect(AC.destination);
    o.start(); o.stop(AC.currentTime + 0.25);
  } catch (e) { /* kein Audio – egal */ }
}

/* ---------------- Eingabe: Kamera + Platzieren ---------------- */

let drag = null;

function eventRay(e) {
  const rect = sceneCanvas.getBoundingClientRect();
  const w = rect.width || 1, h = rect.height || 1;
  const ndcX = ((e.clientX - rect.left) / w) * 2 - 1;
  const ndcY = -(((e.clientY - rect.top) / h) * 2 - 1);
  return screenRay(ndcX, ndcY, w / h);
}

function handleClick(e, isRight) {
  const ray = eventRay(e);
  if (isRight || state.sel === PALETTE_REMOVE) {
    if (!removeNearest(ray)) hintFlash("Dort hängt kein Schmuck 🤷");
  } else {
    if (!placeAtRay(ray)) hintFlash("Klick auf den Baum 🌲 – nicht daneben!");
  }
}

let hintTimer = 0;
function hintFlash(msg) {
  hintEl.textContent = msg;
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => {
    hintEl.textContent = "Ziehen = Kamera drehen 🖱️ · Mausrad = Zoom · Schmuck links wählen und auf den Baum klicken · Rechtsklick entfernt Schmuck · 💾 Baum als Code/Link teilen";
  }, 2200);
}

function bindInput() {
  sceneCanvas.addEventListener("pointerdown", (e) => {
    drag = { x: e.clientX, y: e.clientY, moved: false };
    if (sceneCanvas.setPointerCapture) { try { sceneCanvas.setPointerCapture(e.pointerId); } catch (err) {} }
    lastInteract = now() / 1000;
  });
  sceneCanvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
    if (drag.moved) {
      cam.yaw -= dx * 0.005;
      cam.pitch = clamp(cam.pitch + dy * 0.005, 0.06, 1.25);
      drag.x = e.clientX; drag.y = e.clientY;
      lastInteract = now() / 1000;
    }
  });
  sceneCanvas.addEventListener("pointerup", (e) => {
    if (drag && !drag.moved) handleClick(e, false);
    drag = null;
  });
  sceneCanvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    handleClick(e, true);
  });
  sceneCanvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    cam.dist = clamp(cam.dist * (1 + e.deltaY * 0.001), 5, 16);
    lastInteract = now() / 1000;
  }, { passive: false });

  window.addEventListener("resize", resize);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closeShare(); return; }
    if (e.key === "l" || e.key === "L") setLights(!state.lights);
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= 9) selectPalette(n - 1);
    if (e.key === "0") selectPalette(9);
  });
}

/* ---------------- Palette (Schmuckkiste links) ---------------- */

const paletteBtns = [];

function buildPalette() {
  PALETTE.forEach((p, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "palette-btn" + (p.t === "remove" ? " palette-btn-wide" : "");
    btn.title = p.name;
    const em = document.createElement("span");
    em.textContent = p.emoji;
    const label = document.createElement("span");
    label.className = "palette-label";
    label.textContent = p.name;
    btn.appendChild(em);
    btn.appendChild(label);
    btn.addEventListener("click", () => selectPalette(idx));
    paletteList.appendChild(btn);
    paletteBtns.push(btn);
  });
  updatePaletteUI();
}

function selectPalette(idx) {
  if (idx < 0 || idx >= PALETTE.length) return;
  state.sel = idx;
  updatePaletteUI();
}

function updatePaletteUI() {
  paletteBtns.forEach((btn, idx) =>
    btn.classList.toggle("palette-btn-active", idx === state.sel));
}

/* ---------------- Teilen-Overlay ---------------- */

function openShare() {
  shareCodeEl.value = encodeOrnaments();
  shareMsgEl.textContent = "";
  overlayShare.classList.remove("hidden");
}
function closeShare() { overlayShare.classList.add("hidden"); }
function shareFeedback(text) { shareMsgEl.textContent = text; }

function copyToClipboard(text, okMsg) {
  const fallback = () => {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus && ta.focus();
      ta.select && ta.select();
      const done = document.execCommand && document.execCommand("copy");
      ta.remove && ta.remove();
      shareFeedback(done ? okMsg : "⚠️ Automatisches Kopieren klappt hier nicht – Code markieren und Strg+C drücken!");
    } catch (e) {
      shareFeedback("⚠️ Automatisches Kopieren klappt hier nicht – Code markieren und Strg+C drücken!");
    }
  };
  if (typeof navigator === "object" && navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => shareFeedback(okMsg), fallback);
  } else {
    fallback();
  }
}

function loadFromShare() {
  const list = decodeOrnaments(shareCodeEl.value);
  if (list) {
    loadOrnaments(list);
    closeShare();
    hintFlash("📦 Christbaum aus dem Code geladen – viel Spaß damit! 🎄");
  } else {
    shareFeedback("⚠️ Das ist kein gültiger Baum-Code – kopiere den kompletten Code aus der Box oben.");
  }
}

btnShare.addEventListener("click", openShare);
btnShareClose.addEventListener("click", closeShare);
overlayShare.addEventListener("click", (e) => { if (e.target === overlayShare) closeShare(); });
btnShareCopy.addEventListener("click", () => copyToClipboard(encodeOrnaments(), "📋 Code kopiert – schick ihn an deine Freunde! 🎁"));
btnShareLink.addEventListener("click", () => copyToClipboard(shareURL(), "🔗 Link kopiert – öffnet den Baum direkt beim Empfänger! 🎄"));
btnShareLoad.addEventListener("click", loadFromShare);

btnLights.addEventListener("click", () => setLights(!state.lights));
btnReset.addEventListener("click", () => { resetTree(); hintFlash("🔄 Baum abgeräumt – fang von vorne an!"); });
btnStart.addEventListener("click", () => overlayStart.classList.add("hidden"));

/* ---------------- Boot ---------------- */

function boot() {
  buildPalette();
  initGL();
  buildWorld();
  rebuildOrnaments();
  initFlakes();
  resize();
  bindInput();
  if (!loadSharedFromURL()) loadLocal();
  updateBadge();
  btnLights.classList.toggle("active", state.lights);
  badgeLights.textContent = state.lights ? "💡 Lichterkette an" : "💡 Lichterkette aus";

  let rafId = 0;
  let frameErrorShown = false;
  const loop = () => {
    try {
      frame();
    } catch (err) {
      /* Render-Fehler sichtbar machen, Loop am Leben halten */
      if (!frameErrorShown && hintEl) {
        frameErrorShown = true;
        hintEl.textContent = "⚠️ Render-Fehler: " + (err && err.message ? err.message : err);
      }
      if (typeof console !== "undefined" && console.error) console.error(err);
    }
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);
}

try {
  boot();
} catch (err) {
  /* z. B. kein WebGL: Fehlermeldung statt schwarzem Bild */
  if (typeof console !== "undefined" && console.error) console.error(err);
  if (typeof document !== "undefined" && hintEl)
    hintEl.textContent = "⚠️ " + (err && err.message ? err.message : "3D konnte nicht starten.");
}

/* ---------------- Export für Smoke-Tests ---------------- */

const API = {
  PALETTE, TREE_LAYERS, TREE_TOP, state, cam,
  encode: encodeOrnaments,
  decode: decodeOrnaments,
  shareURL,
  placeAtRay, removeNearest, resetTree, setLights, selectPalette,
  rayTree, raySphere, screenRay, projectNDC, layerPoint, attachPoint, ornamentPos,
  loadOrnaments, saveLocal, loadLocal, loadSharedFromURL,
  frame, resize,
  worldBuilt: () => !!worldMesh,
  ornamentMeshBuilt: () => !!ornamentsMesh,
};
if (typeof window !== "undefined") window.__christbaum = API;
if (typeof module !== "undefined" && module.exports) module.exports = API;
