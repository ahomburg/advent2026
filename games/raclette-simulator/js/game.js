/* ============================================================
   Raclette-Simulator – Türchen 21 des Adventskalenders 🧀♨️

   3D-First-Person-Raclette am Tisch mit eigener Mini-WebGL-Engine
   (keine Abhängigkeiten, kein Build, kein Server nötig).

   Spiel: 90 Sekunden. Pfännchen auswählen, Zutaten hineingeben
   (Käse nicht vergessen!), bei goldbraunem Käse servieren.
   Perfekt = 5 Punkte, gut = 3, roh = 1, zu dunkel = 0,
   angebrannt = -2. Highscore liegt im localStorage.

   Teil 1 (RacletteLogic) ist reine Logik ohne DOM/WebGL und wird
   in test-smoke.js in Node getestet.
   ============================================================ */
"use strict";

/* ============================================================
   TEIL 1 – Reine Spiellogik (läuft auch in Node)
   ============================================================ */

const RACLETTE_CFG = {
  ROUND_TIME: 90,      // s pro Runde
  COOK_TIME: 12,       // s bis der Käse durch ist (cook 0 -> 100) – nur AUF dem Gerät
  PERFECT_LO: 70,      // ab hier "perfekt"
  PERFECT_HI: 95,      // bis hier perfekt
  BURNT: 115,          // ab hier angebrannt
  MAX_TOPPINGS: 2,     // Belagstücke pro Pfännchen
  PAN_COUNT: 8,
  DEVICE_SLOTS: 4,     // Plätze auf dem Grill
};

const INGREDIENTS = [
  { id: "cheese",   label: "🧀 Käse",     type: "cheese", count: 8, color: [1.0, 0.85, 0.30] },
  { id: "potato",   label: "🥔 Kartoffel", type: "top",   count: 6, color: [0.78, 0.62, 0.42] },
  { id: "ham",      label: "🍖 Schinken",  type: "top",   count: 6, color: [0.95, 0.55, 0.55] },
  { id: "onion",    label: "🧅 Zwiebel",   type: "top",   count: 6, color: [0.92, 0.86, 0.97] },
  { id: "pickle",   label: "🥒 Gurke",    type: "top",   count: 6, color: [0.42, 0.72, 0.30] },
  { id: "mushroom", label: "🍄 Pilze",     type: "top",   count: 6, color: [0.66, 0.56, 0.46] },
];

function zoneFor(cook) {
  const c = RACLETTE_CFG;
  if (cook < c.PERFECT_LO) return { pts: 3, q: "gut 🧀" };   // servieren geht ab cook 40
  if (cook <= c.PERFECT_HI) return { pts: 5, q: "PERFEKT! 🔥" };
  return { pts: 0, q: "zu dunkel, so mag es nur Tina 😬" };
}

class RacletteLogic {
  constructor(opts) {
    opts = opts || {};
    this.rand = opts.rand || Math.random;
    this.cfg = RACLETTE_CFG;
    this.ingredients = INGREDIENTS.map(i => ({ ...i }));
    this.reset();
  }

  reset() {
    this.state = "idle";          // idle | playing | over
    this.t = 0;
    this.timeLeft = this.cfg.ROUND_TIME;
    this.score = 0;
    this.served = 0;
    this.perfect = 0;
    this.burntCount = 0;
    this.selected = null;
    this.pans = [];
    for (let i = 0; i < this.cfg.PAN_COUNT; i++) {
      this.pans.push({ cheese: false, toppings: [], cook: 0, burnt: false,
        placed: false, slot: -1 });
    }
    this.slots = [];              // Belegung der Grill-Plätze (Pfännchen-Index)
    for (let i = 0; i < this.cfg.DEVICE_SLOTS; i++) this.slots.push(null);
    this.ingredients.forEach(i => { i.count = INGREDIENTS.find(x => x.id === i.id).count; });
    this.events = [];
  }

  _emit(e) { this.events.push(e); }

  start() {
    if (this.state === "playing") return;
    this.reset();
    this.state = "playing";
    this._emit({ type: "start" });
  }

  /* Gefülltes Pfännchen (Käse ist Pflicht!) auf das Gerät stellen */
  deviceClick() {
    if (this.state !== "playing") return;
    if (this.selected === null) { this._emit({ type: "needPan" }); return; }
    const pan = this.pans[this.selected];
    if (!pan || pan.placed || pan.burnt) return;
    if (!pan.cheese) { this._emit({ type: "noCheese" }); return; }
    const slot = this.slots.indexOf(null);
    if (slot < 0) { this._emit({ type: "deviceFull" }); return; }
    const idx = this.selected;
    this.slots[slot] = idx;
    pan.placed = true;
    pan.slot = slot;
    this.selected = null;
    this._emit({ type: "place", pan: idx, slot });
  }

  /* Grill-Platz wieder freigeben */
  _freeSlot(pan) {
    if (pan.placed) { this.slots[pan.slot] = null; pan.placed = false; pan.slot = -1; }
  }

  panClick(i) {
    if (this.state !== "playing") return;
    const pan = this.pans[i];
    if (!pan) return;
    if (pan.burnt) {                       // angebranntes Pfännchen sauber machen
      pan.burnt = false; pan.cheese = false; pan.toppings = []; pan.cook = 0;
      this._freeSlot(pan);
      this._emit({ type: "clear", pan: i });
      return;
    }
    if (pan.placed) {
      if (pan.cook >= 40) {                // fertig: direkt vom Grill servieren
        const z = zoneFor(pan.cook);
        this.score += z.pts;
        this.served++;
        if (z.pts === 5) this.perfect++;
        this._emit({ type: "serve", pan: i, pts: z.pts, q: z.q, cook: pan.cook });
        this._freeSlot(pan);
        pan.cheese = false; pan.toppings = []; pan.cook = 0;
        if (this.selected === i) this.selected = null;
      } else {                             // noch nicht fertig: zurück auf den Tisch
        this._freeSlot(pan);
        this._emit({ type: "takeoff", pan: i });
      }
      return;
    }
    if ((pan.cheese || pan.toppings.length) && pan.cook >= 40) {
      // servieren (Pfännchen war zwischendurch vom Grill genommen)
      let z;
      if (!pan.cheese) z = { pts: 0, q: "ohne Käse?! 😅" };
      else z = zoneFor(pan.cook);
      this.score += z.pts;
      this.served++;
      if (z.pts === 5) this.perfect++;
      this._emit({ type: "serve", pan: i, pts: z.pts, q: z.q, cook: pan.cook });
      pan.cheese = false; pan.toppings = []; pan.cook = 0;
      if (this.selected === i) this.selected = null;
      return;
    }
    this.selected = (this.selected === i) ? null : i;   // (ab)wählen
    this._emit({ type: "select", pan: this.selected });
  }

  addIngredient(ingId) {
    if (this.state !== "playing") return;
    const ing = this.ingredients.find(i => i.id === ingId);
    if (!ing || ing.count <= 0) return;
    if (this.selected === null) { this._emit({ type: "needPan" }); return; }
    const pan = this.pans[this.selected];
    if (pan.burnt) return;
    if (ing.type === "cheese" && pan.cheese) return;                 // max 1 Käse
    if (ing.type === "top" && pan.toppings.length >= this.cfg.MAX_TOPPINGS) return;
    ing.count--;
    if (ing.type === "cheese") pan.cheese = true; else pan.toppings.push(ingId);
    this._emit({ type: "add", ing: ingId, pan: this.selected, left: ing.count });
  }

  update(dt) {
    if (this.state !== "playing") return;
    this.t += dt;
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.state = "over";
      this._emit({ type: "over" });
      return;
    }
    const rate = 100 / this.cfg.COOK_TIME;   // cook-Punkte pro Sekunde
    this.pans.forEach((p, i) => {
      if (p.burnt || !p.cheese || !p.placed) return;   // gart nur AUF dem Gerät
      p.cook += rate * dt;
      if (p.cook >= this.cfg.BURNT) {
        p.cook = this.cfg.BURNT;
        p.burnt = true;
        this.burntCount++;
        this.score -= 2;
        this._emit({ type: "burnt", pan: i, pts: -2 });
      }
    });
  }

  rating() {
    const s = this.score;
    if (s < 10) return "Raclette-Anfänger 🥶";
    if (s < 25) return "Ganz ok 🧀";
    if (s < 45) return "Raclette-Profi ♨️";
    return "Raclette-Meister 🏆";
  }
}

globalThis.RacletteSim = { RacletteLogic, RACLETTE_CFG, INGREDIENTS };

/* ============================================================
   TEIL 2 – Browser: Mini-WebGL-Engine + UI
   ============================================================ */

const IS_BROWSER = typeof document !== "undefined" &&
  typeof document.getElementById === "function" &&
  !!document.getElementById("game");

if (IS_BROWSER) {
  initBrowser();
}

function initBrowser() {

/* ---------------- Utilities ---------------- */

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function lerpC(c1, c2, t) { return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)]; }

const el = (id) => document.getElementById(id);
const canvas = el("game");
const confettiCanvas = el("confetti");
const hud = el("hud"), hudScore = el("hud-score"), hudTime = el("hud-time"), hudMsg = el("hud-msg");
const btnSound = el("btn-sound");
const ovlTitle = el("ovl-title"), ovlEnd = el("ovl-end");
const endEmoji = el("end-emoji"), endTitle = el("end-title"), endText = el("end-text");
const btnStart = el("btn-start"), btnAgain = el("btn-again");

/* ---------------- Mat4 ---------------- */

function m4Ident() { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); }
function m4Mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k*4+r] * b[c*4+k];
    o[c*4+r] = s;
  }
  return o;
}
function m4Persp(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  return new Float32Array([f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)*nf,-1, 0,0,2*far*near*nf,0]);
}
function m4LookAt(eye, center, up) {
  let zx = eye[0]-center[0], zy = eye[1]-center[1], zz = eye[2]-center[2];
  let l = Math.hypot(zx, zy, zz) || 1; zx/=l; zy/=l; zz/=l;
  let xx = up[1]*zz - up[2]*zy, xy = up[2]*zx - up[0]*zz, xz = up[0]*zy - up[1]*zx;
  l = Math.hypot(xx, xy, xz) || 1; xx/=l; xy/=l; xz/=l;
  const yx = zy*xz - zz*xy, yy = zz*xx - zx*xz, yz = zx*xy - zy*xx;
  return new Float32Array([
    xx, yx, zx, 0,  xy, yy, zy, 0,  xz, yz, zz, 0,
    -(xx*eye[0]+xy*eye[1]+xz*eye[2]),
    -(yx*eye[0]+yy*eye[1]+yz*eye[2]),
    -(zx*eye[0]+zy*eye[1]+zz*eye[2]), 1
  ]);
}
function m4T(x, y, z) { const m = m4Ident(); m[12]=x; m[13]=y; m[14]=z; return m; }
function m4RotY(a) { const c=Math.cos(a), s=Math.sin(a); return new Float32Array([c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]); }
function m4RotX(a) { const c=Math.cos(a), s=Math.sin(a); return new Float32Array([1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]); }
function m4Compose(x, y, z, ry, rx) {
  let m = m4T(x, y, z);
  if (ry) m = m4Mul(m, m4RotY(ry));
  if (rx) m = m4Mul(m, m4RotX(rx));
  return m;
}
function m4Apply(m, p) {
  const x=p[0], y=p[1], z=p[2];
  return [
    m[0]*x + m[4]*y + m[8]*z + m[12],
    m[1]*x + m[5]*y + m[9]*z + m[13],
    m[2]*x + m[6]*y + m[10]*z + m[14],
    m[3]*x + m[7]*y + m[11]*z + m[15]
  ];
}

/* ---------------- WebGL ---------------- */

const gl = canvas.getContext("webgl", { antialias: true }) ||
           canvas.getContext("experimental-webgl", { antialias: true });
if (!gl) {
  document.querySelector(".ovl-card").innerHTML =
    "<h1>😕 Keine 3D-Unterstützung</h1><p>Dein Browser kann leider kein WebGL.</p>";
  return;
}

const VERT = `
attribute vec3 aPos; attribute vec3 aNormal; attribute vec2 aUV;
uniform mat4 uProj, uView, uModel;
varying vec3 vN; varying vec2 vUV; varying vec3 vW;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vW = w.xyz; vN = mat3(uModel) * aNormal; vUV = aUV;
  gl_Position = uProj * uView * w;
}`;
const FRAG = `
precision mediump float;
varying vec3 vN; varying vec2 vUV; varying vec3 vW;
uniform vec3 uColor; uniform float uUseTex; uniform sampler2D uTex;
uniform vec3 uLightDir; uniform vec3 uAmbient; uniform vec3 uEmissive;
uniform vec3 uFogColor; uniform float uFogNear, uFogFar; uniform vec3 uCamPos;
void main() {
  vec3 base = uColor;
  if (uUseTex > 0.5) base *= texture2D(uTex, vUV).rgb;
  vec3 n = normalize(vN);
  float diff = max(dot(n, normalize(-uLightDir)), 0.0);
  vec3 col = base * (uAmbient + vec3(diff) * (vec3(1.0) - uAmbient)) + uEmissive;
  float d = distance(uCamPos, vW);
  float f = clamp((d - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
  gl_FragColor = vec4(mix(col, uFogColor, f), 1.0);
}`;

function compile(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error("Shader: " + gl.getShaderInfoLog(s));
  return s;
}
const prog = gl.createProgram();
gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
gl.linkProgram(prog);
if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("Link: " + gl.getProgramInfoLog(prog));
gl.useProgram(prog);
const U = {};
["uProj","uView","uModel","uColor","uUseTex","uTex","uLightDir","uAmbient",
 "uEmissive","uFogColor","uFogNear","uFogFar","uCamPos"].forEach(n => { U[n] = gl.getUniformLocation(prog, n); });
const A = { aPos: gl.getAttribLocation(prog, "aPos"), aNormal: gl.getAttribLocation(prog, "aNormal"), aUV: gl.getAttribLocation(prog, "aUV") };

gl.enable(gl.DEPTH_TEST);
gl.disable(gl.CULL_FACE);

/* ---------------- Meshes ---------------- */

function boxData(w, h, d) {
  const x=w/2, y=h/2, z=d/2, p=[], n=[], uv=[], idx=[];
  function face(corners, normal) {
    const base = p.length / 3;
    corners.forEach(c => { p.push(c[0], c[1], c[2]); n.push(normal[0], normal[1], normal[2]); });
    uv.push(0,0, 1,0, 1,1, 0,1);
    idx.push(base, base+1, base+2, base, base+2, base+3);
  }
  face([[-x,-y, z],[ x,-y, z],[ x, y, z],[-x, y, z]], [0,0,1]);
  face([[ x,-y,-z],[-x,-y,-z],[-x, y,-z],[ x, y,-z]], [0,0,-1]);
  face([[ x,-y, z],[ x,-y,-z],[ x, y,-z],[ x, y, z]], [1,0,0]);
  face([[-x,-y,-z],[-x,-y, z],[-x, y, z],[-x, y,-z]], [-1,0,0]);
  face([[-x, y, z],[ x, y, z],[ x, y,-z],[-x, y,-z]], [0,1,0]);
  face([[-x,-y,-z],[ x,-y,-z],[ x,-y, z],[-x,-y, z]], [0,-1,0]);
  const k = 1 / 0.9;
  for (let i = 0; i < uv.length; i++) uv[i] *= k;
  return { p: new Float32Array(p), n: new Float32Array(n), uv: new Float32Array(uv), idx: new Uint16Array(idx) };
}
function planeData(w, h) {
  const x=w/2, y=h/2;
  return {
    p: new Float32Array([-x,-y,0, x,-y,0, x,y,0, -x,y,0]),
    n: new Float32Array([0,0,1, 0,0,1, 0,0,1, 0,0,1]),
    uv: new Float32Array([0,0, 1,0, 1,1, 0,1]),
    idx: new Uint16Array([0,1,2, 0,2,3])
  };
}
function cylData(r, h, seg) {
  const p=[], n=[], uv=[], idx=[];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    p.push(r*c, -h/2, r*s, r*c, h/2, r*s);
    n.push(c, 0, s, c, 0, s);
    uv.push(i/seg, 0, i/seg, 1);
  }
  for (let i = 0; i < seg; i++) { const b = i*2; idx.push(b, b+1, b+2, b+1, b+3, b+2); }
  for (const [y, ny] of [[h/2, 1], [-h/2, -1]]) {
    const base = p.length / 3;
    p.push(0, y, 0); n.push(0, ny, 0); uv.push(0.5, 0.5);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      p.push(r*Math.cos(a), y, r*Math.sin(a)); n.push(0, ny, 0);
      uv.push(0.5+0.5*Math.cos(a), 0.5+0.5*Math.sin(a));
    }
    for (let i = 0; i < seg; i++) { if (ny > 0) idx.push(base, base+1+i, base+2+i); else idx.push(base, base+2+i, base+1+i); }
  }
  return { p: new Float32Array(p), n: new Float32Array(n), uv: new Float32Array(uv), idx: new Uint16Array(idx) };
}

function coneData(r, h, seg) {
  const p=[], n=[], uv=[], idx=[];
  const slope = r / Math.hypot(r, h);
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    p.push(r*c, 0, r*s, 0, h, 0);
    n.push(c, slope, s, 0, 1, 0);
    uv.push(i/seg, 0, i/seg, 1);
  }
  for (let i = 0; i < seg; i++) { const b = i*2; idx.push(b, b+1, b+2); }
  const base = p.length / 3;
  p.push(0, 0, 0); n.push(0, -1, 0); uv.push(0.5, 0.5);
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    p.push(r*Math.cos(a), 0, r*Math.sin(a)); n.push(0, -1, 0);
    uv.push(0.5+0.5*Math.cos(a), 0.5+0.5*Math.sin(a));
  }
  for (let i = 0; i < seg; i++) idx.push(base, base+2+i, base+1+i);
  return { p: new Float32Array(p), n: new Float32Array(n), uv: new Float32Array(uv), idx: new Uint16Array(idx) };
}

const meshCache = new Map();
function getMesh(kind, a, b, c) {
  const key = kind + "|" + a + "|" + b + "|" + (c || 0);
  if (meshCache.has(key)) return meshCache.get(key);
  const data = kind === "box" ? boxData(a, b, c)
    : kind === "plane" ? planeData(a, b)
    : kind === "cone" ? coneData(a, b, c || 14)
    : cylData(a, b, c || 20);
  const m = { count: data.idx.length };
  m.vp = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, m.vp); gl.bufferData(gl.ARRAY_BUFFER, data.p, gl.STATIC_DRAW);
  m.vn = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, m.vn); gl.bufferData(gl.ARRAY_BUFFER, data.n, gl.STATIC_DRAW);
  m.vt = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, m.vt); gl.bufferData(gl.ARRAY_BUFFER, data.uv, gl.STATIC_DRAW);
  m.ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.idx, gl.STATIC_DRAW);
  meshCache.set(key, m);
  return m;
}

/* ---------------- Texturen ---------------- */

function makeTex(draw, w, h) {
  const c = document.createElement("canvas");
  c.width = w || 256; c.height = h || 256;
  draw(c.getContext("2d"), c.width, c.height);
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);   // sonst stehen Texturen auf dem Kopf
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  t.canvas = c;
  return t;
}
function updateTex(t, draw) {
  const c = t.canvas;
  draw(c.getContext("2d"), c.width, c.height);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function labelTex(text, fontPx) {
  return makeTex((ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(24,12,5,.82)";
    roundRect(ctx, 4, 4, w - 8, h - 8, 20); ctx.fill();
    ctx.strokeStyle = "rgba(255,215,94,.95)"; ctx.lineWidth = 5;
    roundRect(ctx, 4, 4, w - 8, h - 8, 20); ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.font = "bold " + (fontPx || 44) + "px Verdana, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2, h / 2 + 2);
  }, 320, 96);
}
function woodDraw(base) {
  return (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 40) {
      const shade = 0.88 + Math.random() * 0.24;
      ctx.fillStyle = "rgba(0,0,0," + (1 - shade) * 0.5 + ")";
      ctx.fillRect(x, 0, 2, h);
      ctx.fillStyle = "rgba(255,235,200," + Math.max(0, shade - 0.88) + ")";
      ctx.fillRect(x + 2, 0, 38, h);
      ctx.strokeStyle = "rgba(60,35,10,.18)";
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        const gx = x + 5 + Math.random() * 30;
        ctx.moveTo(gx, 0);
        ctx.bezierCurveTo(gx + 3, h*0.3, gx - 3, h*0.6, gx + 2, h);
        ctx.stroke();
      }
    }
  };
}
const texWood = makeTex(woodDraw("#8a5a2e"));
const texWoodDark = makeTex(woodDraw("#5e3a1c"));
const texTable = makeTex(woodDraw("#a06a35"), 512, 256);
// Schneeboden (große Fläche, kachelfrei per CLAMP + ruhiges Rauschen)
const texSnowGround = makeTex((ctx, w, h) => {
  ctx.fillStyle = "#e9eef8"; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 500; i++) {
    ctx.fillStyle = "rgba(255,255,255," + (0.25 + Math.random() * 0.75).toFixed(2) + ")";
    ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = "rgba(178,196,228,.35)";
    ctx.beginPath();
    ctx.arc(Math.random() * w, Math.random() * h, 4 + Math.random() * 12, 0, 7);
    ctx.fill();
  }
}, 512, 512);
// Vollmond (Hintergrund exakt in Himmelsfarbe, damit keine Kante sichtbar ist)
const texMoon = makeTex((ctx, w, h) => {
  ctx.fillStyle = "#0e1329"; ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w/2, h/2, w*0.10, w/2, h/2, w*0.32);
  g.addColorStop(0, "#fff8da"); g.addColorStop(0.85, "#f2e6b4"); g.addColorStop(1, "rgba(242,230,180,0)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(w/2, h/2, w*0.32, 0, 7); ctx.fill();
  ctx.fillStyle = "rgba(205,195,155,.6)";
  [[0.42, 0.40, 7], [0.58, 0.55, 5], [0.50, 0.62, 4], [0.37, 0.57, 3]].forEach(c => {
    ctx.beginPath(); ctx.arc(w*c[0], h*c[1], c[2], 0, 7); ctx.fill();
  });
}, 256, 256);
// Schriftzug auf dem Gehäuse (Hintergrund = Gehäusefarbe)
function badgeTex(text) {
  return makeTex((ctx, w, h) => {
    ctx.fillStyle = "#17171a"; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#c9ccd4";
    ctx.font = "bold " + Math.floor(h * 0.62) + "px Verdana, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2, h / 2 + 2);
  }, 512, 96);
}

/* ---------------- Sound ---------------- */

const Snd = {
  ctx: null, muted: false,
  ac() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
    return this.ctx;
  },
  noise(dur, freq, gain) {
    if (this.muted || !this.ac()) return;
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq; f.Q.value = 0.8;
    const g = ctx.createGain(); g.gain.value = gain;
    src.connect(f); f.connect(g); g.connect(ctx.destination);
    src.start();
  },
  tone(freq, dur, type, gain, slideTo) {
    if (this.muted || !this.ac()) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = type || "sine"; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain || 0.15, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  },
  sizzle() { this.noise(0.06, 2200 + Math.random() * 2000, 0.05); },
  plop() { this.tone(520, 0.07, "triangle", 0.12, 300); },
  ding() { this.tone(1047, 0.18, "sine", 0.16); setTimeout(() => this.tone(1319, 0.25, "sine", 0.14), 110); },
  buzz() { this.tone(180, 0.35, "sawtooth", 0.14, 90); },
  click() { this.tone(660, 0.05, "square", 0.05); },
  end() { [523, 659, 784].forEach((f, i) => setTimeout(() => this.tone(f, 0.25, "triangle", 0.15), i * 160)); }
};

/* ---------------- Szene ---------------- */

const scene = [];
function addBox(cx, cy, cz, w, h, d, color, opts) {
  opts = opts || {};
  const o = { mesh: getMesh("box", w, h, d), model: m4Compose(cx, cy, cz, opts.ry || 0, opts.rx || 0),
    color, tex: opts.tex || null, emissive: opts.emissive || [0, 0, 0], visible: opts.visible !== false };
  scene.push(o);
  return o;
}
function addPlane(cx, cy, cz, w, h, color, opts) {
  opts = opts || {};
  const o = { mesh: getMesh("plane", w, h), model: m4Compose(cx, cy, cz, opts.ry || 0, opts.rx || 0),
    color, tex: opts.tex || null, emissive: opts.emissive || [0, 0, 0], visible: opts.visible !== false };
  scene.push(o);
  return o;
}
function addCyl(cx, cy, cz, r, h, color, opts) {
  opts = opts || {};
  const o = { mesh: getMesh("cyl", r, h, opts.seg || 20), model: m4Compose(cx, cy, cz, opts.ry || 0, opts.rx || 0),
    color, tex: opts.tex || null, emissive: opts.emissive || [0, 0, 0], visible: opts.visible !== false };
  scene.push(o);
  return o;
}
function addCone(cx, cy, cz, r, h, color, opts) {
  opts = opts || {};
  const o = { mesh: getMesh("cone", r, h, opts.seg || 14), model: m4Compose(cx, cy, cz, opts.ry || 0, opts.rx || 0),
    color, tex: opts.tex || null, emissive: opts.emissive || [0, 0, 0], visible: opts.visible !== false };
  scene.push(o);
  return o;
}
function addLabel(x, y, z, text, w, fontPx) {
  w = w || 1.0;
  const o = addPlane(x, y, z, w, w * 96 / 320, [1, 1, 1],
    { tex: labelTex(text, fontPx), emissive: [0.14, 0.12, 0.10] });
  o.billboard = [x, y, z];
  return o;
}

/* --- Freistehende Winter-Szene: KEINE Wände, keine Decke, keine Küche ---
   Schneeboden soweit das Auge reicht, Sternenhimmel, Vollmond, Tannen,
   Schneefall – und mittendrin der Raclette-Tisch. */
const TABLE_TOP = 0.93;                 // Oberkante Tischplatte
const SKY = [0.055, 0.075, 0.16];       // Nachtblau (Clear + Fog)
const snowParts = [];                  // Schneeflocken (im Frame-Loop animiert)
let candleFlame = null;                // Kerzenflamme (flackert im Frame-Loop)

(function buildEnvironment() {
  // Schneeboden
  const ground = addPlane(0, -0.015, 0, 60, 60, [0.88, 0.91, 1.0],
    { tex: texSnowGround, rx: -Math.PI / 2 });

  // Schneehügel
  [[-2.1, -2.7, 1.5], [2.7, -2.1, 1.1], [1.9, 3.1, 1.7], [-3.1, 3.5, 1.3], [4.8, 0.8, 1.9]]
    .forEach(([x, z, r]) => addCyl(x, 0, z, r, 0.14, [0.93, 0.95, 1.0], { seg: 16 }));

  // Tannen mit Schneekappen
  [[-3.6, -3.2, 1.1], [3.1, -4.4, 0.9], [-4.7, 1.8, 1.3], [4.5, 2.5, 0.8],
   [-2.6, -5.7, 1.0], [5.7, -1.7, 1.2], [2.3, 5.3, 0.7], [-3.3, 4.7, 1.0]]
    .forEach(([x, z, s]) => {
      addBox(x, 0.3 * s, z, 0.14 * s, 0.6 * s, 0.14 * s, [0.24, 0.15, 0.08]);
      addCone(x, 0.75 * s, z, 0.62 * s, 1.0 * s, [0.10, 0.24, 0.15]);
      addCone(x, 1.25 * s, z, 0.46 * s, 0.85 * s, [0.12, 0.27, 0.17]);
      addCone(x, 1.70 * s, z, 0.30 * s, 0.70 * s, [0.13, 0.30, 0.19]);
      addCone(x, 2.05 * s, z, 0.13 * s, 0.28 * s, [0.92, 0.95, 1.0]);   // Schneekappe
    });

  // Sterne (ohne Nebel, damit sie funkelnd hell bleiben)
  for (let i = 0; i < 90; i++) {
    const a = Math.random() * Math.PI * 2, d = 12 + Math.random() * 6;
    const star = addBox(Math.cos(a) * d, 4 + Math.random() * 12, Math.sin(a) * d,
      0.06, 0.06, 0.06, [1, 1, 1], { emissive: [0.75, 0.82, 1.0] });
    star.noFog = true;
  }
  // Vollmond
  const moon = addPlane(-5.5, 7.5, -13, 1.7, 1.7, [1, 1, 1],
    { tex: texMoon, emissive: [0.55, 0.55, 0.48] });
  moon.billboard = [-5.5, 7.5, -13];
  moon.noFog = true;

  // Schneefall um den Tisch
  for (let i = 0; i < 70; i++) {
    const x = (Math.random() - 0.5) * 9, y = Math.random() * 3.2, z = (Math.random() - 0.5) * 9;
    const o = addPlane(x, y, z, 0.035, 0.035, [0.95, 0.97, 1.0], { emissive: [0.5, 0.55, 0.65] });
    o.billboard = [x, y, z];
    snowParts.push({ o, x, y, z, v: 0.22 + Math.random() * 0.3, ph: Math.random() * 7 });
  }
})();

/* --- Freistehender Holztisch (von allen Seiten frei sichtbar) --- */
(function buildTable() {
  addBox(0, TABLE_TOP - 0.04, 0, 2.7, 0.08, 1.9, [1, 1, 1], { tex: texTable });   // Platte
  // vier Beine + zwei Querstreben
  [[-1.22, -0.78], [1.22, -0.78], [-1.22, 0.78], [1.22, 0.78]].forEach(c =>
    addBox(c[0], (TABLE_TOP - 0.08) / 2, c[1], 0.09, TABLE_TOP - 0.08, 0.09, [1, 1, 1], { tex: texWoodDark }));
  [-0.78, 0.78].forEach(z =>
    addBox(0, 0.38, z, 2.35, 0.07, 0.07, [1, 1, 1], { tex: texWoodDark }));
})();

/* --- Raclette-Gerät (Nachbau von assets/raclette/Raclette.glb):
   Füße, Gehäuse, Tragegriffe, Metallrahmen, Steinplatte mit Grillrippen,
   vorne Drehknopf mit Marker, Heiz-LED und RACLETTE-Schriftzug. --- */
const DEV = { x: 0, z: -0.25 };
(function buildDevice() {
  const X = DEV.x, Z = DEV.z, T = TABLE_TOP, front = Z + 0.25;
  // Gummi-Füße
  [[-0.30, -0.16], [0.30, -0.16], [-0.30, 0.16], [0.30, 0.16]].forEach(c =>
    addCyl(X + c[0], T + 0.005, Z + c[1], 0.016, 0.01, [0.05, 0.05, 0.06], { seg: 10 }));
  // Gehäuse + Tragegriffe links/rechts
  addBox(X, T + 0.058, Z, 0.72, 0.09, 0.50, [0.09, 0.09, 0.10]);
  addBox(X - 0.375, T + 0.07, Z, 0.03, 0.05, 0.14, [0.10, 0.10, 0.11]);
  addBox(X + 0.375, T + 0.07, Z, 0.03, 0.05, 0.14, [0.10, 0.10, 0.11]);
  // Metallrahmen + Steinplatte
  addBox(X, T + 0.108, Z, 0.68, 0.025, 0.46, [0.52, 0.55, 0.58]);
  addBox(X, T + 0.128, Z, 0.64, 0.02, 0.42, [0.52, 0.52, 0.50]);
  // Grillrippen auf dem Stein
  for (let k = 0; k < 7; k++)
    addBox(X, T + 0.143, Z - 0.18 + k * 0.06, 0.60, 0.007, 0.008, [0.14, 0.14, 0.15]);
  // Front: Drehknopf + Marker, Heiz-LED, Schriftzug
  addCyl(X + 0.20, T + 0.058, front + 0.012, 0.022, 0.024, [0.12, 0.12, 0.13],
    { seg: 16, rx: Math.PI / 2 });
  addBox(X + 0.20, T + 0.058, front + 0.027, 0.005, 0.016, 0.003, [0.92, 0.92, 0.90]);
  addBox(X + 0.05, T + 0.058, front + 0.004, 0.028, 0.02, 0.014, [0.9, 0.08, 0.05],
    { emissive: [1.0, 0.14, 0.05] });
  addPlane(X - 0.15, T + 0.06, front + 0.004, 0.30, 0.056, [1, 1, 1], { tex: badgeTex("RACLETTE") });
})();

/* --- 8 Pfännchen (2 Reihen à 4), Stahlrand + dunkle Innenfläche,
   Holzgriff zeigt von Gerät weg (vorn zum Spieler, hinten nach hinten).
   Jedes Pfännchen ist eine Gruppe und kann zwischen Tisch und Grill
   hin- und herwandern (setPanPos). --- */
const PAN_X = [-0.33, -0.11, 0.11, 0.33];
const PAN_ROWS = [
  { z: DEV.z + 0.42, dir: 1 },    // vorn: Griffe zum Spieler
  { z: DEV.z - 0.42, dir: -1 },   // hinten: Griffe nach hinten
];
const DEV_SLOTS = [               // 4 Grill-Plätze, MITTEN auf der Steinplatte
  { x: -0.16, z: -0.11, yaw: -Math.PI / 2 },   // hinten links, Griff nach links außen
  { x:  0.16, z: -0.11, yaw:  Math.PI / 2 },   // hinten rechts, Griff nach rechts außen
  { x: -0.16, z:  0.11, yaw: -Math.PI / 2 },   // vorne links
  { x:  0.16, z:  0.11, yaw:  Math.PI / 2 },   // vorne rechts
];
const DEV_LIFT = 0.138;           // Oberkante Steinplatte – Pfännchen steht direkt auf
const panObjs = [];               // { pan, food, top1, top2, pos, parts, home }

function buildPanGroup(cx, cz, dir) {
  const T = TABLE_TOP, parts = [];
  const part = (mesh, dx, dy, dz, opts) => {
    opts = opts || {};
    parts.push({ o: mesh, dx, dy, dz, ry: opts.ry || 0, rx: opts.rx || 0, ring: !!opts.ring });
  };
  // dezenter Ring um jedes Pfännchen (am Tisch, auf dem Grill versteckt)
  part(addCyl(cx, T + 0.058, cz, 0.125, 0.012, [1, 1, 1], { seg: 24, emissive: [0.28, 0.26, 0.22] }),
    0, 0.058, 0, { ring: true });
  part(addCyl(cx, T + 0.028, cz, 0.108, 0.055, [0.62, 0.64, 0.68], { seg: 20 }), 0, 0.028, 0);  // Stahlrand
  const pan = addCyl(cx, T + 0.043, cz, 0.088, 0.03, [0.10, 0.10, 0.11], { seg: 20 });
  part(pan, 0, 0.043, 0);
  const food = addBox(cx, T + 0.055, cz, 0.14, 0.035, 0.14, [1, 0.85, 0.3], { visible: false });
  part(food, 0, 0.055, 0);
  const top1 = addBox(cx - 0.028, T + 0.078, cz - 0.022, 0.06, 0.022, 0.06, [0.9, 0.6, 0.5], { visible: false });
  part(top1, -0.028, 0.078, -0.022);
  const top2 = addBox(cx + 0.03, T + 0.078, cz + 0.026, 0.06, 0.022, 0.06, [0.5, 0.7, 0.4], { visible: false });
  part(top2, 0.03, 0.078, 0.026);
  // Metallhals + Holzgriff
  part(addBox(cx, T + 0.05, cz + dir * 0.125, 0.035, 0.02, 0.05, [0.62, 0.64, 0.68]),
    0, 0.05, dir * 0.125);
  part(addBox(cx, T + 0.052, cz + dir * 0.19, 0.03, 0.024, 0.09, [0.55, 0.36, 0.19]),
    0, 0.052, dir * 0.19);
  return { pan, food, top1, top2, parts, home: { x: cx, z: cz } };
}

PAN_ROWS.forEach(row => PAN_X.forEach(px => {
  const g = buildPanGroup(DEV.x + px, row.z, row.dir);
  g.pos = [g.home.x, TABLE_TOP + 0.06, g.home.z];
  panObjs.push(g);
}));

/* Pfännchen-Gruppe an Weltposition setzen (yaw dreht den Griff mit) */
function setPanPos(i, x, z, baseY, yaw) {
  const g = panObjs[i];
  g.pos = [x, baseY + 0.06, z];
  g.parts.forEach(p => {
    p.o.model = m4Mul(m4Mul(m4T(x, baseY, z), m4RotY(yaw)),
      m4Compose(p.dx, p.dy, p.dz, p.ry, p.rx));
    if (p.ring) p.o.visible = yaw === 0;      // Ring nur am Tisch zeigen
  });
}
/* Visuelle Position aus dem Logik-Zustand ableiten */
function syncPanPos(i) {
  const p = logic.pans[i];
  if (p.placed) {
    const s = DEV_SLOTS[p.slot];
    setPanPos(i, DEV.x + s.x, DEV.z + s.z, TABLE_TOP + DEV_LIFT, s.yaw);
  } else {
    setPanPos(i, panObjs[i].home.x, panObjs[i].home.z, TABLE_TOP, 0);
  }
}

const ringObj = addCyl(0, TABLE_TOP + 0.062, 0, 0.14, 0.014, [1, 1, 1],
  { seg: 24, visible: false, emissive: [0.7, 0.85, 1.0] });

/* --- Zutaten-Schälchen (3 links, 3 rechts) MIT Schildern direkt neben
   den Pfännchen-Reihen: Schälchen an der äußeren Tischflanke, das Schild
   schwebt auf Pfännchen-Höhe knapp über dem Schälchenrand – nicht mehr
   hoch in der Luft – und ist selbst mit klickbar. --- */
const ingObjs = {};   // id -> { bowlPos, sample, labelObj, labelTexRef }
const ING_POS = [];
INGREDIENTS.forEach((ing, i) => {
  const left = i < 3;
  const x = left ? -0.95 : 0.95;          // außen, direkt neben die Pfännchen
  const z = -0.10 - 0.25 * (i % 3);       // etwas vor der hinteren Pfännchenreihe nach vorn gestaffelt
  ING_POS.push({ id: ing.id, pos: [x, TABLE_TOP + 0.07, z], r: 0.17 });   // Schälchen
  ING_POS.push({ id: ing.id, pos: [x, 1.08, z], r: 0.12 });               // Schild
  addCyl(x, TABLE_TOP + 0.035, z, 0.11, 0.07, [0.85, 0.87, 0.9]);
  const sample = addBox(x, TABLE_TOP + 0.065, z, 0.11, 0.05, 0.11, ing.color);
  // kompaktes Schild: nur Emoji + Vorrat (volle Namen überlappen sich sonst)
  const emoji = ing.label.split(" ")[0];
  const label = addLabel(x, 1.08, z, emoji + "×" + ing.count, 0.26, 56);
  ingObjs[ing.id] = { sample, labelObj: label, tex: label.tex, base: emoji, pos: [x, TABLE_TOP + 0.07, z] };
});

/* --- Teller für servierte Raclettes (vorn rechts) --- */
const PLATE = { x: 0.40, z: 0.60 };
addCyl(PLATE.x, TABLE_TOP + 0.01, PLATE.z, 0.17, 0.02, [0.92, 0.93, 0.95]);
const servedStack = [];
function addServedVisual() {
  if (servedStack.length >= 14) return;
  const i = servedStack.length;
  const o = addBox(PLATE.x + (Math.random() - 0.5) * 0.1, TABLE_TOP + 0.03 + i * 0.022,
    PLATE.z + (Math.random() - 0.5) * 0.1,
    0.14, 0.02, 0.14, [1, 0.72, 0.25], { ry: Math.random() });
  servedStack.push(o);
}

/* --- Stimmungsvolle Kerze (vorn links, flackert im Frame-Loop) --- */
(function buildCandle() {
  const x = -0.80, z = 0.55, T = TABLE_TOP;
  addCyl(x, T + 0.008, z, 0.05, 0.016, [0.16, 0.16, 0.18], { seg: 16 });   // Unterteller
  addCyl(x, T + 0.065, z, 0.026, 0.10, [0.98, 0.96, 0.90], { seg: 12 });   // Kerze
  candleFlame = addBox(x, T + 0.135, z, 0.018, 0.03, 0.018, [1, 0.85, 0.4],
    { emissive: [1.0, 0.6, 0.2] });
})();
function clearServedVisuals() {
  servedStack.forEach(o => { o.visible = false; scene.splice(scene.indexOf(o), 1); });
  servedStack.length = 0;
}

/* ---------------- Picking ---------------- */

const cam = { yaw: 0, pitch: -0.3 };
const CAM_POS = [0, 1.55, 1.15];   // Stehend vor dem freistehenden Tisch

function projectPoint(p, proj, view, w, h) {
  const v = m4Apply(view, [p[0], p[1], p[2], 1]);
  const c = m4Apply(proj, v);
  if (c[3] <= 0.001) return null;
  const nx = c[0]/c[3], ny = c[1]/c[3], nz = c[2]/c[3];
  if (nz < -1 || nz > 1) return null;
  return { x: (nx*0.5 + 0.5) * w, y: (1 - (ny*0.5 + 0.5)) * h };
}

let dragging = false, dragX = 0, dragY = 0, downX = 0, downY = 0, downT = 0;
canvas.addEventListener("pointerdown", (e) => {
  dragging = true; dragX = e.clientX; dragY = e.clientY;
  downX = e.clientX; downY = e.clientY; downT = performance.now();
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (!dragging) return;
  // Freistehende Szene: Rundumblick ohne Yaw-Begrenzung
  cam.yaw = cam.yaw - (e.clientX - dragX) * 0.0052;
  cam.pitch = clamp(cam.pitch - (e.clientY - dragY) * 0.0052, -1.1, 0.6);
  dragX = e.clientX; dragY = e.clientY;
});
canvas.addEventListener("pointerup", (e) => {
  dragging = false;
  if (Math.hypot(e.clientX - downX, e.clientY - downY) < 7 && performance.now() - downT < 500) {
    handleClick(e.clientX, e.clientY);
  }
});

function handleClick(cx, cy) {
  if (logic.state !== "playing") return;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const proj = m4Persp(1.1, w / h, 0.05, 30);
  const eye = CAM_POS;
  const f = [Math.sin(cam.yaw)*Math.cos(cam.pitch), Math.sin(cam.pitch), -Math.cos(cam.yaw)*Math.cos(cam.pitch)];
  const view = m4LookAt(eye, [eye[0]+f[0], eye[1]+f[1], eye[2]+f[2]], [0,1,0]);

  const picks = [];
  ING_POS.forEach(p => picks.push({ id: "ing:" + p.id, pos: p.pos, r: p.r }));
  panObjs.forEach((p, i) => picks.push({ id: "pan:" + i, pos: p.pos, r: 0.13 }));
  // Gerät: 3 Trefferpunkte, damit die ganze Grillfläche klickbar ist
  [-0.28, 0, 0.28].forEach(dx =>
    picks.push({ id: "dev", pos: [DEV.x + dx, TABLE_TOP + 0.12, DEV.z], r: 0.16 }));

  let best = null, bestD = 1e9;
  picks.forEach(p => {
    const s = projectPoint(p.pos, proj, view, w, h);
    if (!s) return;
    const d = Math.hypot(s.x - cx, s.y - cy);
    const dist = Math.hypot(p.pos[0]-eye[0], p.pos[1]-eye[1], p.pos[2]-eye[2]) || 0.001;
    const rr = clamp(p.r * (h * 0.5) / (dist * 0.6), 30, 110);
    if (d < rr && d < bestD) { best = p; bestD = d; }
  });
  if (!best) return;
  Snd.click();
  if (best.id.indexOf("ing:") === 0) logic.addIngredient(best.id.slice(4));
  else if (best.id.indexOf("pan:") === 0) logic.panClick(parseInt(best.id.slice(4), 10));
  else if (best.id === "dev") logic.deviceClick();
}

/* ---------------- HUD / Overlays ---------------- */

let msgTimer = null;
function showMsg(text, ms) {
  hudMsg.textContent = text;
  hudMsg.classList.add("show");
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => hudMsg.classList.remove("show"), ms || 1800);
}
let bestScore = 0;
try { bestScore = parseInt(localStorage.getItem("raclette-highscore") || "0", 10) || 0; } catch (e) {}

function ratingText() { return logic.rating(); }

function showEnd() {
  ovlEnd.classList.remove("hidden");
  endEmoji.textContent = "🧀🎉";
  endTitle.textContent = "Runde vorbei!";
  if (logic.score > bestScore) {
    bestScore = logic.score;
    try { localStorage.setItem("raclette-highscore", String(bestScore)); } catch (e) {}
  }
  endText.innerHTML = "Du hast <strong>⭐ " + logic.score + " Punkte</strong> gemacht – " +
    logic.served + " Raclettes serviert, davon " + logic.perfect + " perfekt 🔥<br>" +
    "Bestwert: ⭐ " + bestScore + "<br><span style='font-size:1.2em'>" + ratingText() + "</span>";
  Snd.end();
  startConfetti();
}

/* ---------------- Confetti ---------------- */

let confetti = null;
function startConfetti() {
  const ctx = confettiCanvas.getContext("2d");
  confettiCanvas.width = confettiCanvas.clientWidth;
  confettiCanvas.height = confettiCanvas.clientHeight;
  const colors = ["#ffd75e", "#ff9d2e", "#7dff9a", "#ff6a6a", "#fff"];
  confetti = { parts: [], until: performance.now() + 4000, ctx };
  for (let i = 0; i < 120; i++) {
    confetti.parts.push({
      x: Math.random() * confettiCanvas.width,
      y: -20 - Math.random() * confettiCanvas.height * 0.5,
      w: 6 + Math.random() * 6, h: 8 + Math.random() * 8,
      vy: 1.6 + Math.random() * 2.6, vx: -1 + Math.random() * 2,
      rot: Math.random() * 7, vr: -0.1 + Math.random() * 0.2,
      color: colors[i % colors.length]
    });
  }
}
function drawConfetti(now) {
  if (!confetti) return;
  const ctx = confetti.ctx;
  ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
  if (now > confetti.until) { confetti = null; return; }
  confetti.parts.forEach(p => {
    p.y += p.vy; p.x += p.vx + Math.sin(p.y * 0.05); p.rot += p.vr;
    if (p.y > confettiCanvas.height + 20) p.y = -20;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    ctx.fillStyle = p.color; ctx.fillRect(-p.w/2, -p.h/2, p.w, p.h);
    ctx.restore();
  });
}

/* ---------------- Logik + Events ---------------- */

const logic = new RacletteLogic();
const CFG = RACLETTE_CFG;

function updateIngLabel(id) {
  const io = ingObjs[id];
  const ing = logic.ingredients.find(i => i.id === id);
  updateTex(io.tex, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = ing.count > 0 ? "rgba(24,12,5,.82)" : "rgba(60,20,10,.82)";
    roundRect(ctx, 4, 4, w - 8, h - 8, 20); ctx.fill();
    ctx.strokeStyle = ing.count > 0 ? "rgba(255,215,94,.95)" : "rgba(255,90,90,.8)";
    ctx.lineWidth = 5;
    roundRect(ctx, 4, 4, w - 8, h - 8, 20); ctx.stroke();
    ctx.fillStyle = ing.count > 0 ? "#fff" : "#ffb3a0";
    ctx.font = "bold 56px Verdana, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(io.base + "×" + Math.max(0, ing.count), w / 2, h / 2 + 2);
  });
  io.sample.visible = ing.count > 0;
}

function cookColor(cook) {
  const c = CFG;
  if (cook < c.PERFECT_LO) return lerpC([1, 0.85, 0.3], [1, 0.62, 0.18], cook / c.PERFECT_LO);
  if (cook <= c.PERFECT_HI) return lerpC([1, 0.62, 0.18], [1, 0.45, 0.08], (cook - c.PERFECT_LO) / (c.PERFECT_HI - c.PERFECT_LO));
  return lerpC([1, 0.45, 0.08], [0.12, 0.08, 0.05], clamp((cook - c.PERFECT_HI) / (c.BURNT - c.PERFECT_HI), 0, 1));
}

function syncPanVisual(i) {
  const p = logic.pans[i], v = panObjs[i];
  v.food.visible = p.cheese;
  v.top1.visible = p.toppings.length >= 1;
  v.top2.visible = p.toppings.length >= 2;
  if (p.toppings.length >= 1) v.top1.color = INGREDIENTS.find(x => x.id === p.toppings[0]).color;
  if (p.toppings.length >= 2) v.top2.color = INGREDIENTS.find(x => x.id === p.toppings[1]).color;
  if (p.cheese) v.food.color = p.burnt ? [0.12, 0.08, 0.05] : cookColor(p.cook);
  v.pan.emissive = [0, 0, 0];
}

function processEvents() {
  while (logic.events.length) {
    const e = logic.events.shift();
    if (e.type === "add") {
      Snd.plop();
      syncPanVisual(e.pan);
      updateIngLabel(e.ing);
      showMsg("➕ " + INGREDIENTS.find(i => i.id === e.ing).label + " im Pfännchen!");
    } else if (e.type === "needPan") {
      showMsg("Erst ein Pfännchen anklicken! 👆");
    } else if (e.type === "noCheese") {
      Snd.buzz();
      showMsg("🧀 Ohne Käse geht's nicht auf den Grill!");
    } else if (e.type === "deviceFull") {
      Snd.buzz();
      showMsg("♨️ Grill ist voll – erst ein Pfännchen servieren!", 2000);
    } else if (e.type === "place") {
      Snd.plop();
      syncPanPos(e.pan);
      if (logic.selected === null) ringObj.visible = false;
      showMsg("🥘 Ab auf den Grill – jetzt heißt es warten! ♨️", 2000);
    } else if (e.type === "takeoff") {
      Snd.plop();
      syncPanPos(e.pan);
      showMsg("⏳ Noch nicht fertig – Pfännchen zurück auf den Tisch!", 1800);
    } else if (e.type === "select") {
      if (e.pan === null) { ringObj.visible = false; }
      else {
        ringObj.visible = true;
        ringObj.model = m4Compose(panObjs[e.pan].pos[0], TABLE_TOP + 0.062, panObjs[e.pan].pos[2], 0, 0);
      }
    } else if (e.type === "serve") {
      if (e.pts >= 5) { Snd.ding(); showMsg("🔥 " + e.q + "  +" + e.pts, 1600); }
      else if (e.pts > 0) { Snd.plop(); showMsg(e.q + "  +" + e.pts, 1400); }
      else { Snd.buzz(); showMsg(e.q + "  +" + e.pts, 1400); }
      syncPanVisual(e.pan);
      syncPanPos(e.pan);      // Pfännchen vom Grill zurück auf den Tisch
      addServedVisual();
      hudScore.textContent = "⭐ " + logic.score;
      if (logic.selected === null) ringObj.visible = false;
    } else if (e.type === "burnt") {
      Snd.buzz();
      syncPanVisual(e.pan);
      showMsg("🔥 Angebrannt! −2 – Pfännchen anklicken zum Saubermachen", 2200);
      hudScore.textContent = "⭐ " + logic.score;
    } else if (e.type === "clear") {
      Snd.plop();
      syncPanVisual(e.pan);
      syncPanPos(e.pan);      // sauberes Pfännchen zurück auf den Tisch
      showMsg("🧽 Pfännchen wieder sauber!");
    } else if (e.type === "start") {
      hudScore.textContent = "⭐ 0";
    } else if (e.type === "over") {
      showEnd();
    }
  }
}

/* ---------------- Reset / Start ---------------- */

function resetGame() {
  logic.reset();
  clearServedVisuals();
  panObjs.forEach((v, i) => {
    v.food.visible = false; v.top1.visible = false; v.top2.visible = false; v.pan.emissive = [0, 0, 0];
    syncPanPos(i);           // alle Pfännchen zurück auf den Tisch
  });
  ringObj.visible = false;
  INGREDIENTS.forEach(i => updateIngLabel(i.id));
  hudScore.textContent = "⭐ 0";
  hudTime.textContent = "⏱ " + CFG.ROUND_TIME;
  hudTime.classList.remove("warn");
  ovlEnd.classList.add("hidden");
  hud.classList.remove("hidden");
  showMsg("♨️ Grill läuft – guten Appetit!", 2200);
}

btnStart.addEventListener("click", () => { Snd.ac(); ovlTitle.classList.add("hidden"); resetGame(); logic.start(); });
btnAgain.addEventListener("click", () => { Snd.click(); resetGame(); logic.start(); });
btnSound.addEventListener("click", () => {
  Snd.muted = !Snd.muted;
  btnSound.textContent = Snd.muted ? "🔇" : "🔊";
});

/* ---------------- Render-Loop ---------------- */

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth * dpr, h = canvas.clientHeight * dpr;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  if (confettiCanvas.width !== canvas.clientWidth) {
    confettiCanvas.width = confettiCanvas.clientWidth;
    confettiCanvas.height = confettiCanvas.clientHeight;
  }
  gl.viewport(0, 0, canvas.width, canvas.height);
}
window.addEventListener("resize", resize);

const STYLE = { lightDir: [0.30, -1, 0.50], ambient: [0.40, 0.43, 0.55], fog: SKY.slice(), clear: [SKY[0], SKY[1], SKY[2], 1] };
const FOG_NEAR = 3.5, FOG_FAR = 16.0;

let lastT = performance.now();
function frame() {
  requestAnimationFrame(frame);
  resize();
  const nowMs = performance.now();
  const dt = clamp((nowMs - lastT) / 1000, 0, 0.1);
  lastT = nowMs;

  logic.update(dt);
  processEvents();

  // Schneefall + Kerzenflackern
  snowParts.forEach(s => {
    s.y -= s.v * dt;
    s.x += Math.sin(nowMs * 0.0012 + s.ph) * dt * 0.18;
    if (s.y < 0.02) {
      s.y = 2.6 + Math.random() * 1.4;
      s.x = (Math.random() - 0.5) * 9;
      s.z = (Math.random() - 0.5) * 9;
    }
    s.o.billboard[0] = s.x; s.o.billboard[1] = s.y; s.o.billboard[2] = s.z;
  });
  if (candleFlame) {
    const fl = 0.72 + 0.22 * Math.sin(nowMs * 0.011) + 0.10 * Math.sin(nowMs * 0.0031 + 1.7);
    candleFlame.emissive = [1.0 * fl + 0.25, 0.62 * fl, 0.18 * fl];
  }

  // Pfännchen-Visuals animieren (nur auf dem Grill gart der Käse;
  // er bräunt sichtbar und das Pfännchen pulsiert, sobald er perfekt ist)
  let anyCooking = false;
  logic.pans.forEach((p, i) => {
    if (!p.cheese || !p.placed) return;
    anyCooking = true;
    if (!p.burnt) panObjs[i].food.color = cookColor(p.cook);
    const inPerfect = !p.burnt && p.cook >= CFG.PERFECT_LO && p.cook <= CFG.PERFECT_HI;
    panObjs[i].pan.emissive = inPerfect
      ? [0.45 + 0.3 * Math.sin(nowMs * 0.008), 0.3 + 0.2 * Math.sin(nowMs * 0.008), 0.08]
      : [0, 0, 0];
  });
  if (anyCooking && Math.random() < dt * 5) Snd.sizzle();

  // HUD-Zeit
  if (logic.state === "playing") {
    const t = Math.ceil(logic.timeLeft);
    hudTime.textContent = "⏱ " + t;
    hudTime.classList.toggle("warn", t <= 10);
  }

  // Render
  const w = canvas.width, h = canvas.height;
  gl.clearColor(STYLE.clear[0], STYLE.clear[1], STYLE.clear[2], 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const proj = m4Persp(1.1, w / h, 0.05, 30);
  const eye = CAM_POS;
  const f = [Math.sin(cam.yaw)*Math.cos(cam.pitch), Math.sin(cam.pitch), -Math.cos(cam.yaw)*Math.cos(cam.pitch)];
  const view = m4LookAt(eye, [eye[0]+f[0], eye[1]+f[1], eye[2]+f[2]], [0,1,0]);

  gl.useProgram(prog);
  gl.uniformMatrix4fv(U.uProj, false, proj);
  gl.uniformMatrix4fv(U.uView, false, view);
  gl.uniform3fv(U.uLightDir, STYLE.lightDir);
  gl.uniform3fv(U.uAmbient, STYLE.ambient);
  gl.uniform3fv(U.uFogColor, STYLE.fog);
  gl.uniform1f(U.uFogNear, FOG_NEAR);
  gl.uniform1f(U.uFogFar, FOG_FAR);
  gl.uniform3fv(U.uCamPos, eye);
  gl.uniform1i(U.uTex, 0);

  scene.forEach(o => {
    if (!o.visible) return;
    if (o.billboard) o.model = m4Compose(o.billboard[0], o.billboard[1], o.billboard[2], -cam.yaw, 0);
    // Sterne & Mond pulsieren nicht in den Nebel
    if (o.noFog) { gl.uniform1f(U.uFogNear, 9999); gl.uniform1f(U.uFogFar, 10000); }
    else { gl.uniform1f(U.uFogNear, FOG_NEAR); gl.uniform1f(U.uFogFar, FOG_FAR); }
    gl.uniformMatrix4fv(U.uModel, false, o.model);
    gl.uniform3fv(U.uColor, o.color);
    gl.uniform3fv(U.uEmissive, o.emissive);
    if (o.tex) {
      gl.uniform1f(U.uUseTex, 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, o.tex);
    } else gl.uniform1f(U.uUseTex, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, o.mesh.vp);
    gl.enableVertexAttribArray(A.aPos);
    gl.vertexAttribPointer(A.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, o.mesh.vn);
    gl.enableVertexAttribArray(A.aNormal);
    gl.vertexAttribPointer(A.aNormal, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, o.mesh.vt);
    gl.enableVertexAttribArray(A.aUV);
    gl.vertexAttribPointer(A.aUV, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, o.mesh.ib);
    gl.drawElements(gl.TRIANGLES, o.mesh.count, gl.UNSIGNED_SHORT, 0);
  });

  drawConfetti(nowMs);
}

resize();
requestAnimationFrame(frame);

} /* Ende initBrowser */
