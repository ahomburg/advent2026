/* ================================================================
   WEIHNACHTSMARKT – Quer durchs Gedränge
   3D-First-Person-Spiel in eigener WebGL-Engine (keine Abhängigkeiten).

   Ziel: Vom Markteingang durch das Menschengedränge zu Hans' Camper
   am anderen Ende des Marktes kommen. Man prallt an Menschen ab und
   muss die Lücken finden. ☕ Glühwein gibt einen kurzen Speed-Kick.
   ================================================================ */

(() => {
'use strict';

/* ---------------- Konstanten ---------------- */

const KORR_W = 4.5;        // begehbare Halbbreite (Buden bei |x| >= 5)
const Z_ZIEL = -79;        // Ziellinie (halbe Strecke – dichtes Gedränge!)
const SZENE_LETZTE = -92;  // wie weit der Boden gebaut wird
const ZEIT_PAR = 45;        // Sekunden, unter denen es Zeit-Bonus gibt
const ZEIT_BONUS_PRO_SEK = 5;
const REMPLER_KOSTEN = 3;
const LSKEY = 'weihnachtsmarkt_best';
const LSKEY_PTS = 'weihnachtsmarkt_bestpts';

/* ---------------- DOM ---------------- */

const canvas = document.getElementById('game');
const el = id => document.getElementById(id);
const hudTime = el('hud-time'), hudScore = el('hud-score'), hudBumps = el('hud-bumps'),
      hudCrowd = el('hud-crowd'), hud = el('hud'), progFill = el('progress-fill'),
      progStar = el('progress-star'), kickEl = el('kick'), muteFlag = el('mute-flag');
const gameWrap = el('game-wrap');
const ovStart = el('overlay-start'), ovWin = el('overlay-win'), ovPause = el('overlay-pause');

/* Vignette + Glühwein-Warmschein (per JS erzeugt) */
const vignette = document.createElement('div');
vignette.style.cssText =
  'position:absolute;inset:0;pointer-events:none;z-index:3;' +
  'background:radial-gradient(ellipse at center, transparent 55%, rgba(4,8,14,.55) 100%);';
const warm = document.createElement('div');
warm.style.cssText =
  'position:absolute;inset:0;pointer-events:none;z-index:3;opacity:0;transition:opacity .5s;' +
  'background:radial-gradient(ellipse at center, transparent 40%, rgba(232,98,60,.28) 100%);';
/* Crash-Effekt: kurzer roter Rand-Blitz bei Remplern */
const crash = document.createElement('div');
crash.style.cssText =
  'position:absolute;inset:0;pointer-events:none;z-index:3;opacity:0;' +
  'background:radial-gradient(ellipse at center, rgba(255,90,70,.10) 0%, rgba(198,69,31,.5) 100%);';
function crashFlash() {
  try { crash.animate([{ opacity: 0.8 }, { opacity: 0 }], { duration: 300, easing: 'ease-out' }); }
  catch (_) { crash.style.opacity = '0'; }
}

/* ---------------- Mathe (mat4, column-major) ---------------- */

function m4Mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] +
                    a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
function m4Persp(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), m = new Float32Array(16);
  m[0] = f / aspect; m[5] = f;
  m[10] = (far + near) / (near - far); m[11] = -1;
  m[14] = 2 * far * near / (near - far);
  return m;
}
function m4T(x, y, z) { const m = new Float32Array(16); m[0]=m[5]=m[10]=m[15]=1; m[12]=x; m[13]=y; m[14]=z; return m; }
function m4Ry(a) { const m = new Float32Array(16), c = Math.cos(a), s = Math.sin(a);
  m[0]=c; m[2]=-s; m[5]=1; m[8]=s; m[10]=c; m[15]=1; return m; }
function m4Rx(a) { const m = new Float32Array(16), c = Math.cos(a), s = Math.sin(a);
  m[0]=1; m[5]=c; m[6]=s; m[9]=-s; m[10]=c; m[15]=1; return m; }
function m4View(eye, yaw, pitch) {
  // V = Ry(yaw) * Rx(-pitch) * T(-eye)
  return m4Mul(m4Ry(yaw), m4Mul(m4Rx(-pitch), m4T(-eye[0], -eye[1], -eye[2])));
}
function m4Model(x, y, z, ry) {
  const m = new Float32Array(16), c = Math.cos(ry), s = Math.sin(ry);
  m[0]=c; m[2]=-s; m[5]=1; m[8]=s; m[10]=c; m[12]=x; m[13]=y; m[14]=z; m[15]=1;
  return m;
}
function m4ModelS(x, y, z, ry, s) {
  const m = new Float32Array(16), c = Math.cos(ry), sn = Math.sin(ry);
  m[0]=c*s; m[2]=-sn*s; m[5]=s; m[8]=sn*s; m[10]=c*s; m[12]=x; m[13]=y; m[14]=z; m[15]=1;
  return m;
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = (a, b) => a + Math.random() * (b - a);
const rndi = n => Math.floor(Math.random() * n);
const pick = arr => arr[rndi(arr.length)];

/* ---------------- WebGL Setup ---------------- */

const gl = canvas.getContext('webgl', { antialias: true }) ||
           canvas.getContext('experimental-webgl');
if (!gl) {
  ovStart.querySelector('.overlay-card').innerHTML =
    '<h2 class="ch-h2">Oh nein 😢</h2><p>Dein Browser unterstützt kein WebGL.</p>';
  return;
}

const DPR = Math.min(window.devicePixelRatio || 1, 1.75);
function resize() {
  const w = Math.floor(canvas.clientWidth * DPR), h = Math.floor(canvas.clientHeight * DPR);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w; canvas.height = h;
    gl.viewport(0, 0, w, h);
  }
}
window.addEventListener('resize', resize);

/* ---------------- Shader / Programme ---------------- */

function makeProgram(vs, fs, attribs) {
  function sh(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(s) + '\n' + src);
    return s;
  }
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
  attribs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

const progScene = makeProgram(`
  attribute vec3 aPos; attribute vec3 aColor;
  uniform mat4 uProj, uView, uModel;
  uniform vec3 uTint; uniform float uAlpha;
  varying vec3 vCol; varying float vDist;
  void main() {
    vec4 wp = uModel * vec4(aPos, 1.0);
    vec4 vp = uView * wp;
    gl_Position = uProj * vp;
    vCol = aColor * uTint;
    vDist = length(vp.xyz);
  }`, `
  precision highp float;
  varying vec3 vCol; varying float vDist;
  uniform vec3 uFogCol; uniform float uFogDen; uniform int uFogMode; uniform float uAlpha;
  void main() {
    vec3 c = vCol;
    if (uFogMode == 1) {
      float f = vDist * uFogDen;
      f = 1.0 - exp(-f * f);
      c = mix(c, uFogCol, f);
    } else if (uFogMode == 2) {
      float f = vDist * uFogDen * 1.2;
      c *= exp(-f * f);
    }
    gl_FragColor = vec4(c, uAlpha);
  }`, ['aPos', 'aColor']);

const progTex = makeProgram(`
  attribute vec3 aPos; attribute vec2 aUV;
  uniform mat4 uProj, uView, uModel;
  varying vec2 vUV; varying float vDist;
  void main() {
    vec4 wp = uModel * vec4(aPos, 1.0);
    vec4 vp = uView * wp;
    gl_Position = uProj * vp;
    vUV = aUV;
    vDist = length(vp.xyz);
  }`, `
  precision highp float;
  varying vec2 vUV; varying float vDist;
  uniform sampler2D uTex; uniform vec3 uTint;
  uniform vec3 uFogCol; uniform float uFogDen;
  void main() {
    vec3 c = texture2D(uTex, vUV).rgb * uTint;
    float f = vDist * uFogDen;
    f = 1.0 - exp(-f * f);
    gl_FragColor = vec4(mix(c, uFogCol, f), 1.0);
  }`, ['aPos', 'aUV']);

const progPts = makeProgram(`
  attribute vec3 aPos; attribute vec2 aData;
  uniform mat4 uProj, uView; uniform float uScale;
  varying float vA;
  void main() {
    vec4 vp = uView * vec4(aPos, 1.0);
    gl_Position = uProj * vp;
    float d = max(length(vp.xyz), 0.001);
    gl_PointSize = clamp(uScale * aData.x / d, 1.0, 40.0);
    float fd = d * 0.0084;
    vA = aData.y * exp(-fd * fd);
  }`, `
  precision highp float;
  varying float vA; uniform vec3 uCol;
  void main() {
    float a = smoothstep(0.5, 0.12, length(gl_PointCoord - 0.5)) * vA;
    gl_FragColor = vec4(uCol, a);
  }`, ['aPos', 'aData']);

const S = {
  proj: gl.getUniformLocation(progScene, 'uProj'), view: gl.getUniformLocation(progScene, 'uView'),
  model: gl.getUniformLocation(progScene, 'uModel'), tint: gl.getUniformLocation(progScene, 'uTint'),
  alpha: gl.getUniformLocation(progScene, 'uAlpha'), fogCol: gl.getUniformLocation(progScene, 'uFogCol'),
  fogDen: gl.getUniformLocation(progScene, 'uFogDen'), fogMode: gl.getUniformLocation(progScene, 'uFogMode'),
  aPos: 0, aColor: 1,
};
const T = {
  proj: gl.getUniformLocation(progTex, 'uProj'), view: gl.getUniformLocation(progTex, 'uView'),
  model: gl.getUniformLocation(progTex, 'uModel'), tex: gl.getUniformLocation(progTex, 'uTex'),
  tint: gl.getUniformLocation(progTex, 'uTint'), fogCol: gl.getUniformLocation(progTex, 'uFogCol'),
  fogDen: gl.getUniformLocation(progTex, 'uFogDen'), aPos: 0, aUV: 1,
};
const P = {
  proj: gl.getUniformLocation(progPts, 'uProj'), view: gl.getUniformLocation(progPts, 'uView'),
  scale: gl.getUniformLocation(progPts, 'uScale'), col: gl.getUniformLocation(progPts, 'uCol'),
  aPos: 0, aData: 1,
};

const FOG_COL = [0.035, 0.055, 0.095];
const FOG_DEN = 0.016;

/* ---------------- Lichter & Baking ---------------- */

const lights = [];                 // {x,y,z,r,g,b,int,range}
const lgrid = new Map();           // Zellen → Lichtindizes
const LCELL = 5;
function addLight(x, y, z, r, g, b, int, range) {
  const i = lights.push({ x, y, z, r, g, b, int, range }) - 1;
  const key = Math.floor(x / LCELL) + ',' + Math.floor(z / LCELL);
  (lgrid.get(key) || lgrid.set(key, []).get(key)).push(i);
}
function nearbyLights(x, z, out) {
  out.length = 0;
  const cx = Math.floor(x / LCELL), cz = Math.floor(z / LCELL);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const a = lgrid.get((cx + i) + ',' + (cz + j));
    if (a) for (let k = 0; k < a.length; k++) out.push(lights[a[k]]);
  }
  return out;
}
const AMB_UP = [0.105, 0.12, 0.17], AMB_DN = [0.03, 0.032, 0.05];
const MOON_DIR = [-0.32, 0.78, 0.55]; // normalisiert genug
const MOON_COL = [0.13, 0.16, 0.25];

function bakeLight(x, y, z, nx, ny, nz, cr, cg, cb, tmp) {
  const t = ny * 0.5 + 0.5;
  let r = cr * (AMB_DN[0] + (AMB_UP[0] - AMB_DN[0]) * t),
      g = cg * (AMB_DN[1] + (AMB_UP[1] - AMB_DN[1]) * t),
      b = cb * (AMB_DN[2] + (AMB_UP[2] - AMB_DN[2]) * t);
  const ndl = Math.max(0, nx * MOON_DIR[0] + ny * MOON_DIR[1] + nz * MOON_DIR[2]);
  r += cr * MOON_COL[0] * ndl; g += cg * MOON_COL[1] * ndl; b += cb * MOON_COL[2] * ndl;
  nearbyLights(x, z, tmp);
  for (let i = 0; i < tmp.length; i++) {
    const L = tmp[i];
    const dx = L.x - x, dy = L.y - y, dz = L.z - z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d >= L.range || d < 1e-4) continue;
    let q = 1 - d / L.range; q = q * q * L.int;
    const nl = Math.max(0, (dx * nx + dy * ny + dz * nz) / d);
    const w = q * (0.32 + 0.68 * nl);
    r += cr * L.r * w; g += cg * L.g * w; b += cb * L.b * w;
  }
  return [r, g, b];
}
function tintAt(x, y, z, tmp) {
  let r = AMB_UP[0] + 0.05, g = AMB_UP[1] + 0.05, b = AMB_UP[2] + 0.06;
  nearbyLights(x, z, tmp);
  for (let i = 0; i < tmp.length; i++) {
    const L = tmp[i];
    const dx = L.x - x, dy = L.y - y, dz = L.z - z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= L.range * L.range) continue;
    const q = (1 - Math.sqrt(d2) / L.range) ** 2 * L.int * 0.8;
    r += L.r * q; g += L.g * q; b += L.b * q;
  }
  return [Math.min(r, 1.9), Math.min(g, 1.9), Math.min(b, 1.9)];
}

/* ---------------- Geometrie-Builder ----------------
   ctx = { v: [], g: [], h: [], bake: bool }
   v = beleuchtet (gebacken), g = leuchtend, h = Halo (additiv).
   Format: [x,y,z, r,g,b] pro Vertex.                       */

const _tmpL = [];

function tri(ctx, x1,y1,z1, x2,y2,z2, x3,y3,z3, nx,ny,nz, r,g,b) {
  const arr = ctx.target;
  if (ctx.emissive) {
    arr.push(x1,y1,z1, r,g,b, x2,y2,z2, r,g,b, x3,y3,z3, r,g,b);
    return;
  }
  const t = _tmpL;
  let c;
  c = ctx.bake ? bakeLight(x1,y1,z1, nx,ny,nz, r,g,b, t) : [r*ctx.shade, g*ctx.shade, b*ctx.shade];
  arr.push(x1,y1,z1, c[0],c[1],c[2]);
  c = ctx.bake ? bakeLight(x2,y2,z2, nx,ny,nz, r,g,b, t) : [r*ctx.shade, g*ctx.shade, b*ctx.shade];
  arr.push(x2,y2,z2, c[0],c[1],c[2]);
  c = ctx.bake ? bakeLight(x3,y3,z3, nx,ny,nz, r,g,b, t) : [r*ctx.shade, g*ctx.shade, b*ctx.shade];
  arr.push(x3,y3,z3, c[0],c[1],c[2]);
}

/* kleine Hilfs-Wrapper: setzen ctx.target/emissive/shade je nach opts */
function withMode(ctx, opts, fn) {
  const e = opts && (opts.e || opts.halo);
  ctx.emissive = !!e;
  ctx.target = opts && opts.halo ? ctx.h : (e ? ctx.g : ctx.v);
  const oldShade = ctx.shade;
  if (opts && opts.shade !== undefined) ctx.shade = opts.shade;
  fn();
  ctx.shade = oldShade;
}

function pushTri(ctx, x1,y1,z1, x2,y2,z2, x3,y3,z3, r,g,b, opts, nx,ny,nz) {
  withMode(ctx, opts, () => {
    let ux = x2-x1, uy = y2-y1, uz = z2-z1, vx = x3-x1, vy = y3-y1, vz = z3-z1;
    let cx = uy*vz-uz*vy, cy = uz*vx-ux*vz, cz = ux*vy-uy*vx;
    const l = Math.hypot(cx,cy,cz) || 1;
    if (nx === undefined) { nx = cx/l; ny = cy/l; nz = cz/l; }
    tri(ctx, x1,y1,z1, x2,y2,z2, x3,y3,z3, nx,ny,nz, r,g,b);
  });
}

function pushQuad(ctx, p, r,g,b, opts) {
  // p = [x1,y1,z1, x2,y2,z2, x3,y3,z3, x4,y4,z4] (im Uhrzeigersinn von vorn)
  withMode(ctx, opts, () => {
    let ux = p[3]-p[0], uy = p[4]-p[1], uz = p[5]-p[2];
    let vx = p[9]-p[0], vy = p[10]-p[1], vz = p[11]-p[2];
    let nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx;
    const l = Math.hypot(nx,ny,nz) || 1; nx/=l; ny/=l; nz/=l;
    tri(ctx, p[0],p[1],p[2], p[3],p[4],p[5], p[6],p[7],p[8], nx,ny,nz, r,g,b);
    tri(ctx, p[0],p[1],p[2], p[6],p[7],p[8], p[9],p[10],p[11], nx,ny,nz, r,g,b);
  });
}

function pushBox(ctx, cx, cy, cz, sx, sy, sz, ry, r, g, b, opts) {
  withMode(ctx, opts, () => {
    const hx = sx/2, hy = sy/2, hz = sz/2, c = Math.cos(ry || 0), s = Math.sin(ry || 0);
    function corner(lx, ly, lz) { return [cx + lx*c + lz*s, cy + ly, cz - lx*s + lz*c]; }
    const v = [];
    for (let ix = -1; ix <= 1; ix += 2) for (let iy = -1; iy <= 1; iy += 2)
      for (let iz = -1; iz <= 1; iz += 2) v.push(corner(ix*hx, iy*hy, iz*hz));
    // Indizes: 0(---) 1(--) 2(-+) ... Reihenfolge: ix, iy, iz Schleifen
    // v[i]: ix=±1,iy=±1,iz=±1 → Index (ix>0?4:0)+(iy>0?2:0)+(iz>0?1:0)
    const I = (ix,iy,iz) => (ix>0?4:0)+(iy>0?2:0)+(iz>0?1:0);
    function face(a, b, cIdx, d, nx, ny, nz) {
      const shade = ctx.bake ? 1 :
        (ny > 0.5 ? 1.12 : ny < -0.5 ? 0.5 : nz > 0.5 ? 1.0 : nz < -0.5 ? 0.72 :
         nx > 0.5 ? 0.88 : 0.78);
      const old = ctx.shade; ctx.shade = shade * (ctx.bake ? 1 : 1);
      const P = v[a], Q = v[b], Rr = v[cIdx], Ss = v[d];
      if (!ctx.bake) {
        const sh = shade;
        ctx.target.push(P[0],P[1],P[2], r*sh,g*sh,b*sh, Q[0],Q[1],Q[2], r*sh,g*sh,b*sh,
          Rr[0],Rr[1],Rr[2], r*sh,g*sh,b*sh);
        ctx.target.push(P[0],P[1],P[2], r*sh,g*sh,b*sh, Rr[0],Rr[1],Rr[2], r*sh,g*sh,b*sh,
          Ss[0],Ss[1],Ss[2], r*sh,g*sh,b*sh);
      } else {
        tri(ctx, P[0],P[1],P[2], Q[0],Q[1],Q[2], Rr[0],Rr[1],Rr[2], nx,ny,nz, r,g,b);
        tri(ctx, P[0],P[1],P[2], Rr[0],Rr[1],Rr[2], Ss[0],Ss[1],Ss[2], nx,ny,nz, r,g,b);
      }
      ctx.shade = old;
    }
    face(I(-1,1,-1), I(1,1,-1), I(1,1,1), I(-1,1,1), 0,1,0);          // oben
    face(I(-1,-1,1), I(1,-1,1), I(1,-1,-1), I(-1,-1,-1), 0,-1,0);     // unten
    face(I(-1,-1,1), I(-1,1,1), I(1,1,1), I(1,-1,1), 0,0,1);          // +z
    face(I(1,-1,-1), I(1,1,-1), I(-1,1,-1), I(-1,-1,-1), 0,0,-1);     // -z
    face(I(1,-1,1), I(1,1,1), I(1,1,-1), I(1,-1,-1), 1,0,0);          // +x
    face(I(-1,-1,-1), I(-1,1,-1), I(-1,1,1), I(-1,-1,1), -1,0,0);     // -x
  });
}

function pushBeam(ctx, x1,y1,z1, x2,y2,z2, rad, r, g, b, opts) {
  withMode(ctx, opts, () => {
    let dx = x2-x1, dy = y2-y1, dz = z2-z1;
    const l = Math.hypot(dx,dy,dz) || 1; dx/=l; dy/=l; dz/=l;
    // side = cross(dir, up) – mit Fallback bei senkrechter Richtung
    const ay = Math.abs(dx) + Math.abs(dz);
    let ux, uy, uz;
    if (ay > 1e-5) { ux = -dz; uy = 0; uz = dx; } else { ux = 1; uy = 0; uz = 0; }
    const ul = Math.hypot(ux, uy, uz) || 1; ux/=ul; uy/=ul; uz/=ul;
    // up2 = cross(side, dir)
    const vx = uy*dz - uz*dy, vy = uz*dx - ux*dz, vz = ux*dy - uy*dx;
    const A = [x1 - ux*rad - vx*rad, y1 - uy*rad - vy*rad, z1 - uz*rad - vz*rad];
    const B = [x1 + ux*rad - vx*rad, y1 + uy*rad - vy*rad, z1 + uz*rad - vz*rad];
    const C = [x1 + ux*rad + vx*rad, y1 + uy*rad + vy*rad, z1 + uz*rad + vz*rad];
    const D = [x1 - ux*rad + vx*rad, y1 - uy*rad + vy*rad, z1 - uz*rad + vz*rad];
    const E = [x2 - ux*rad - vx*rad, y2 - uy*rad - vy*rad, z2 - uz*rad - vz*rad];
    const F = [x2 + ux*rad - vx*rad, y2 + uy*rad - vy*rad, z2 + uz*rad - vz*rad];
    const G = [x2 + ux*rad + vx*rad, y2 + uy*rad + vy*rad, z2 + uz*rad + vz*rad];
    const H = [x2 - ux*rad + vx*rad, y2 - uy*rad + vy*rad, z2 - uz*rad + vz*rad];
    function q(a, b, c, d, nx, ny, nz) {
      if (!ctx.bake) {
        const ndl = ny > 0.5 ? 1.12 : ny < -0.5 ? 0.5 : 0.82;
        ctx.target.push(a[0],a[1],a[2], r*ndl,g*ndl,b*ndl, b[0],b[1],b[2], r*ndl,g*ndl,b*ndl,
          c[0],c[1],c[2], r*ndl,g*ndl,b*ndl);
        ctx.target.push(a[0],a[1],a[2], r*ndl,g*ndl,b*ndl, c[0],c[1],c[2], r*ndl,g*ndl,b*ndl,
          d[0],d[1],d[2], r*ndl,g*ndl,b*ndl);
      } else {
        tri(ctx, a[0],a[1],a[2], b[0],b[1],b[2], c[0],c[1],c[2], nx,ny,nz, r,g,b);
        tri(ctx, a[0],a[1],a[2], c[0],c[1],c[2], d[0],d[1],d[2], nx,ny,nz, r,g,b);
      }
    }
    q(A,B,F,E, -ux,-uy,-uz); q(B,C,G,F, ux,uy,uz); q(C,D,H,G, vx,vy,vz); q(D,A,E,H, -vx,-vy,-vz);
  });
}

function pushSphere(ctx, cx, cy, cz, rad, segs, rings, r, g, b, opts) {
  withMode(ctx, opts, () => {
    const sy = opts && opts.sy !== undefined ? opts.sy : 1;
    for (let i = 0; i < segs; i++) {
      const a0 = i / segs * Math.PI * 2, a1 = (i + 1) / segs * Math.PI * 2;
      for (let j = 0; j < rings; j++) {
        const e0 = j / rings * Math.PI, e1 = (j + 1) / rings * Math.PI;
        const p = (a, e) => {
          const ce = Math.cos(e), se = Math.sin(e);
          return [cx + rad * ce * Math.cos(a), cy + rad * se * sy, cz + rad * ce * Math.sin(a)];
        };
        const nrm = p => { // genäherte Normale (mit sy)
          const nx = (p[0]-cx)/rad, ny = (p[1]-cy)/(rad*sy), nz = (p[2]-cz)/rad;
          const l = Math.hypot(nx,ny,nz) || 1;
          return [nx/l, ny/l, nz/l];
        };
        const A = p(a0,e0), B = p(a1,e0), C = p(a1,e1), D = p(a0,e1);
        if (ctx.emissive) {
          const arr = ctx.target;
          arr.push(A[0],A[1],A[2], r,g,b, B[0],B[1],B[2], r,g,b, C[0],C[1],C[2], r,g,b);
          arr.push(A[0],A[1],A[2], r,g,b, C[0],C[1],C[2], r,g,b, D[0],D[1],D[2], r,g,b);
        } else if (ctx.bake) {
          const nA = nrm(A), nB = nrm(B), nC = nrm(C), nD = nrm(D);
          tri(ctx, A[0],A[1],A[2], B[0],B[1],B[2], C[0],C[1],C[2], nA[0],nA[1],nA[2], r,g,b);
          tri(ctx, A[0],A[1],A[2], C[0],C[1],C[2], D[0],D[1],D[2], nA[0],nA[1],nA[2], r,g,b);
          // (Normale pro Vertex genauer, aber für Baking reicht A)
        } else {
          const arr = ctx.target;
          arr.push(A[0],A[1],A[2], r,g,b, B[0],B[1],B[2], r,g,b, C[0],C[1],C[2], r,g,b);
          arr.push(A[0],A[1],A[2], r,g,b, C[0],C[1],C[2], r,g,b, D[0],D[1],D[2], r,g,b);
        }
      }
    }
  });
}

function pushCone(ctx, cx, cy, cz, rad, h, segs, r, g, b, opts) {
  withMode(ctx, opts, () => {
    const apex = [cx, cy + h, cz];
    for (let i = 0; i < segs; i++) {
      const a0 = i / segs * Math.PI * 2, a1 = (i + 1) / segs * Math.PI * 2;
      const A = [cx + rad * Math.cos(a0), cy, cz + rad * Math.sin(a0)];
      const B = [cx + rad * Math.cos(a1), cy, cz + rad * Math.sin(a1)];
      // Normale geneigt
      const mx = (A[0]+B[0])/2 - cx, mz = (A[2]+B[2])/2 - cz;
      const nl = Math.hypot(mx, h, mz) || 1;
      const nx = mx/nl, ny = rad/nl, nz = mz/nl;
      if (ctx.emissive || !ctx.bake) {
        const arr = ctx.target;
        arr.push(A[0],A[1],A[2], r,g,b, B[0],B[1],B[2], r,g,b, apex[0],apex[1],apex[2], r,g,b);
      } else {
        tri(ctx, A[0],A[1],A[2], B[0],B[1],B[2], apex[0],apex[1],apex[2], nx,ny,nz, r,g,b);
      }
    }
  });
}

function pushDisc(ctx, cx, cy, cz, rad, nx, ny, nz, segs, r, g, b, opts) {
  withMode(ctx, opts, () => {
    const l = Math.hypot(nx, ny, nz) || 1; nx/=l; ny/=l; nz/=l;
    let ux = -nz, uy = 0, uz = nx; // cross(n, up) genähert
    if (Math.hypot(ux, uy, uz) < 1e-4) { ux = 1; uy = 0; uz = 0; }
    const ul = Math.hypot(ux, uy, uz); ux/=ul; uy/=ul; uz/=ul;
    const vx = ny*uz - nz*uy, vy = nz*ux - nx*uz, vz = nx*uy - ny*ux;
    for (let i = 0; i < segs; i++) {
      const a0 = i / segs * Math.PI * 2, a1 = (i + 1) / segs * Math.PI * 2;
      const p = a => [cx + (ux*Math.cos(a) + vx*Math.sin(a)) * rad,
                      cy + (uy*Math.cos(a) + vy*Math.sin(a)) * rad,
                      cz + (uz*Math.cos(a) + vz*Math.sin(a)) * rad];
      const A = p(a0), B = p(a1);
      const arr = ctx.target;
      arr.push(cx,cy,cz, r,g,b, A[0],A[1],A[2], r,g,b, B[0],B[1],B[2], r,g,b);
    }
  });
}

function mkVBO(arr) {
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
  return buf;
}

/* ================================================================
   STATISCHE SZENE
   ================================================================ */

const scene = { v: [], g: [], h: [], bake: true, emissive: false, target: null, shade: 1 };
const SZ = scene;
const WARM = [1.0, 0.8, 0.52];
const BULB_COLORS = [
  [1.0, 0.82, 0.55], [1.0, 0.82, 0.55], [1.0, 0.82, 0.55], [1.0, 0.82, 0.55],
  [1.0, 0.25, 0.22], [1.0, 0.82, 0.55], [0.3, 1.0, 0.5], [1.0, 0.82, 0.55],
  [0.45, 0.7, 1.0], [1.0, 0.82, 0.55], [1.0, 0.5, 0.8], [1.0, 0.82, 0.55],
];

/* ---- Boden: Kopfsteinpflaster mit gebackenen Lichtpools ---- */
(function buildGround() {
  const TS = 1.5;
  for (let tz = 12; tz > SZENE_LETZTE; tz -= TS) {
    for (let tx = -7.5; tx < 7.5; tx += TS) {
      let cr, cg, cb;
      const q = Math.random();
      if (q < 0.08) { cr = 0.20; cg = 0.16; cb = 0.13; }   // wärmere Platten
      else if (q < 0.2) { cr = 0.10; cg = 0.10; cb = 0.13; }
      else { cr = 0.135; cg = 0.135; cb = 0.165; }
      const f = 0.9 + Math.random() * 0.2;
      cr *= f; cg *= f; cb *= f;
      const x0 = tx, x1 = tx + TS, z0 = tz - TS, z1 = tz;
      pushQuad(SZ, [x0,0,z1, x1,0,z1, x1,0,z0, x0,0,z0], cr, cg, cb, {});
    }
  }
  // Schneeränder an den Budenfronten
  pushBox(SZ, -5.35, 0.07, -39, 0.75, 0.14, 78, 0, 0.72, 0.76, 0.85, {});
  pushBox(SZ,  5.35, 0.07, -39, 0.75, 0.14, 78, 0, 0.72, 0.76, 0.85, {});
})();

/* ---- Buden links & rechts ---- */
const STALL_SIGN = ['Glühwein · 3€', 'Punsch', 'Bratwurst', 'Reibekuchen', 'Zimtsterne',
  'Maronen', 'Kekse', 'Baumschmuck', 'Lametten', 'Handschuhe', 'Kakao', 'Schlittenfahrt'];
const ROOF_COLS = [[0.42, 0.09, 0.09], [0.1, 0.3, 0.14], [0.1, 0.18, 0.4], [0.45, 0.28, 0.1]];
const signQuads = []; // {text, tex, pos:[x,y,z], w, h, n:[..], }
(function buildStalls() {
  let idx = 0;
  for (let z = -4; z > -72; z -= 8.8, idx++) {
    const side = idx % 2 === 0 ? 1 : -1;   // +1 = rechte Bude (x>0)
    const front = side * 5.0, back = side * 8.0;
    const wood = [0.16, 0.09, 0.045];
    const roof = pick(ROOF_COLS);
    // Theke
    pushBox(SZ, side * 6.1, 0.5, z - 1.4, 2.4, 1.0, 3.2, 0, wood[0], wood[1], wood[2], {});
    // Thekenplatte
    pushBox(SZ, side * 6.0, 1.03, z - 1.4, 2.8, 0.07, 3.5, 0, 0.3, 0.2, 0.11, {});
    // Rückwand
    pushBox(SZ, side * 7.7, 1.4, z - 1.4, 0.14, 2.8, 3.4, 0, 0.13, 0.08, 0.04, {});
    // Pfosten vorne
    pushBox(SZ, front - side * 0.12, 1.6, z - 3.0, 0.16, 3.2, 0.16, 0, wood[0], wood[1], wood[2], {});
    pushBox(SZ, front - side * 0.12, 1.6, z + 0.2, 0.16, 3.2, 0.16, 0, wood[0], wood[1], wood[2], {});
    // Dach (geneigt, von vorn hoch nach hinten runter)
    const yF = 2.9, yB = 2.45;
    const fy = 0.12;
    const rev = side < 0; // linke Seite: Quad-Winding umdrehen, damit Normale nach oben zeigt
    const q1 = [front - side*fy, yF, z - 3.3, front - side*fy, yF, z + 0.5,
                side * 6.55, yF + 0.75, z + 0.5, side * 6.55, yF + 0.75, z - 3.3];
    const q2 = [side * 6.55, yF + 0.75, z - 3.3, side * 6.55, yF + 0.75, z + 0.5,
                back, yB, z + 0.5, back, yB, z - 3.3];
    const rrev = q => rev ? [q[0],q[1],q[2], q[9],q[10],q[11], q[6],q[7],q[8], q[3],q[4],q[5]] : q;
    pushQuad(SZ, rrev(q1), roof[0], roof[1], roof[2], {});
    pushQuad(SZ, rrev(q2), roof[0] * 0.55, roof[1] * 0.55, roof[2] * 0.6, {});
    // Dach-Unterseite (damit kein Durchscheinen)
    pushQuad(SZ, [front - side*fy, yF, z + 0.5, front - side*fy, yF, z - 3.3,
                  side * 6.55, yF + 0.75 - 0.04, z - 3.3, side * 6.55, yF + 0.75 - 0.04, z + 0.5],
             0.05, 0.04, 0.05, {});
    // Innenraum: warme Leuchtfläche hinter der Theke
    pushQuad(SZ, [side * 7.55, 0.35, z - 3.0, side * 7.55, 0.35, z + 0.2,
                  side * 7.55, 2.4, z + 0.2, side * 7.55, 2.4, z - 3.0],
             1.15, 0.82, 0.45, { e: 1 });
    // Ware auf der Theke
    for (let k = 0; k < 3; k++) {
      const wr = pick([[0.5, 0.3, 0.1], [0.55, 0.12, 0.12], [0.15, 0.4, 0.2], [0.8, 0.6, 0.2]]);
      pushBox(SZ, side * rnd(5.6, 6.8), 1.16, z - rnd(2.6, -0.2) - 1.4 + rnd(-0.3, 0.3),
              rnd(0.25, 0.45), rnd(0.15, 0.3), rnd(0.25, 0.4), 0, wr[0], wr[1], wr[2], {});
    }
    // Licht der Bude
    addLight(side * 6.4, 1.5, z - 1.4, 1, 0.72, 0.4, 1.15, 7.5);
    // Schild über der Front
    signQuads.push({ text: STALL_SIGN[idx % STALL_SIGN.length],
      pos: [front - side * 0.1, 2.15, z - 1.4], w: 2.4, h: 0.55,
      n: [-side, 0, 0] });
  }
})();

/* ---- Lichterketten quer über den Weg, Längsketten & 2. Ebene ---- */
function chainBulb(m, colIdx) {
  const col = BULB_COLORS[colIdx % BULB_COLORS.length];
  pushSphere(SZ, m[0], m[1] - 0.09, m[2], 0.05, 6, 4, col[0] * 1.6, col[1] * 1.6, col[2] * 1.6, { e: 1 });
  pushSphere(SZ, m[0], m[1] - 0.09, m[2], 0.26, 5, 3, col[0], col[1], col[2], { halo: 1 });
  return col;
}
(function buildChains() {
  let ci = 0;
  for (let z = -6; z > -70; z -= 8) {
    const y0 = 3.15, sag = 0.5;
    const N = 11;
    for (let i = 0; i < N; i++) {
      const t0 = i / N, t1 = (i + 1) / N;
      const pt = t => [ -5 + 10 * t, y0 - Math.sin(Math.PI * t) * sag, z ];
      const a = pt(t0), b = pt(t1);
      pushBeam(SZ, a[0], a[1], a[2], b[0], b[1], b[2], 0.022, 0.05, 0.05, 0.06, {});
      // Glühbirnen an Zwischhängepunkten
      if (i % 2 === 1) continue;
      const tm = (t0 + t1) / 2;
      const m = pt(tm);
      const col = chainBulb(m, Math.abs(Math.round(z)) + i);
      if (i % 6 === 0) addLight(m[0], m[1] - 0.09, m[2], col[0], col[1], col[2], 0.75, 5.5);
    }
    // Aufhängungen an den Buden
    pushBox(SZ, -5.1, y0 - 0.2, z, 0.1, 1.6, 0.1, 0, 0.1, 0.1, 0.12, {});
    pushBox(SZ, 5.1, y0 - 0.2, z, 0.1, 1.6, 0.1, 0, 0.1, 0.1, 0.12, {});

    // zweite Ebene: kleinere Kette zwischen den großen, höher & weniger Durchhang
    const z2 = z - 4, y2 = 3.55, sag2 = 0.32;
    for (let i = 0; i < 11; i++) {
      const t0 = i / 11, t1 = (i + 1) / 11;
      const pt2 = t => [ -5 + 10 * t, y2 - Math.sin(Math.PI * t) * sag2, z2 ];
      const a = pt2(t0), b = pt2(t1);
      pushBeam(SZ, a[0], a[1], a[2], b[0], b[1], b[2], 0.016, 0.04, 0.04, 0.05, {});
      if (i % 3 !== 1) continue;
      const m = pt2((t0 + t1) / 2);
      const col = chainBulb(m, ci++);
      if (i % 6 === 2) addLight(m[0], m[1] - 0.09, m[2], col[0], col[1], col[2], 0.55, 4.5);
    }

    // Längskette am Rand: nur ein Kabel mit kleinen Leuchtpunkten
    for (const side of [-1, 1]) {
      const zA = z - 8, zB = z; // Abschnitt zwischen zwei Querketten
      const yL = 3.05, sagL = 0.18;
      for (let i = 0; i < 9; i++) {
        const t0 = i / 9, t1 = (i + 1) / 9;
        const pt = t => [ side * 4.95, yL - Math.sin(Math.PI * t) * sagL, zA + (zB - zA) * t ];
        const a = pt(t0), b = pt(t1);
        pushBeam(SZ, a[0], a[1], a[2], b[0], b[1], b[2], 0.016, 0.04, 0.04, 0.05, {});
        if (i % 3 !== 1) continue;
        const m = pt((t0 + t1) / 2);
        const col = BULB_COLORS[ci++ % BULB_COLORS.length];
        // kleiner Leuchtpunkt direkt am Kabel (ohne Halo, ohne Birne)
        pushSphere(SZ, m[0], m[1] - 0.03, m[2], 0.032, 5, 3,
          col[0] * 1.7, col[1] * 1.7, col[2] * 1.7, { e: 1 });
        if (i % 6 === 2) addLight(m[0], m[1] - 0.03, m[2], col[0], col[1], col[2], 0.45, 3.5);
      }
    }
  }
})();

/* ---- Geschmückte Tannenbäume zwischen den Ständen ---- */
const TANNEN_GRUEN = [0.05, 0.14, 0.09];
function pushTanne(x, z, h, seed) {
  // Stamm
  pushBox(SZ, x, h * 0.06, z, 0.18, h * 0.14, 0.18, 0, 0.18, 0.11, 0.06, {});
  // zwei bis drei Kegel-Etagen
  const etagen = h > 2 ? 3 : 2;
  let y = 0, rad = h * 0.42;
  for (let e = 0; e < etagen; e++) {
    const eh = h * (0.42 - e * 0.08);
    pushCone(SZ, x, y, z, rad, eh, 8, TANNEN_GRUEN[0], TANNEN_GRUEN[1], TANNEN_GRUEN[2], {});
    y += eh * 0.62;
    rad *= 0.66;
  }
  // Schneekappe
  pushCone(SZ, x, h * 0.78, z, rad * 0.9, h * 0.12, 7, 0.55, 0.6, 0.68, {});
  // bunte Kugeln mit Halo
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + seed;
    const yy = h * (0.2 + 0.09 * k);
    const rr = h * 0.32 * (1 - k / 10);
    const col = BULB_COLORS[(k + seed) % BULB_COLORS.length];
    pushSphere(SZ, x + Math.cos(a) * rr, yy, z + Math.sin(a) * rr, 0.06, 5, 3,
      col[0] * 1.5, col[1] * 1.5, col[2] * 1.5, { e: 1 });
    pushSphere(SZ, x + Math.cos(a) * rr, yy, z + Math.sin(a) * rr, 0.2, 4, 3,
      col[0], col[1], col[2], { halo: 1 });
  }
  // Sternspitze
  pushSphere(SZ, x, h * 0.98, z, 0.07, 6, 4, 1.7, 1.4, 0.5, { e: 1 });
  pushSphere(SZ, x, h * 0.98, z, 0.24, 4, 3, 1.2, 0.9, 0.3, { halo: 1 });
  addLight(x, h * 0.6, z, 1, 0.8, 0.5, 0.45, 4.5);
}
(function buildTannen() {
  // in den Lücken zwischen den Buden, knapp außerhalb der Laufbahn
  let s = 0;
  for (const side of [-1, 1]) {
    for (let z = -14; z > -66; z -= 17.6) {
      pushTanne(side * 4.85, z + rnd(-1.5, 1.5), rnd(1.5, 2.2), s++);
    }
  }
  // zwei größere Wächter am Ziel
  pushTanne(-4.9, -76.5, 2.6, s++);
  pushTanne(4.9, -76.5, 2.6, s++);
})();

/* ---- Eingangsportal ---- */
signQuads.push({ text: 'WEIHNACHTSMARKT', pos: [0, 3.55, -0.2], w: 7.2, h: 0.95, n: [0, 0, 1] });
(function buildArch() {
  for (const side of [-1, 1]) {
    pushBox(SZ, side * 5.2, 2.1, 0, 0.35, 4.2, 0.35, 0, 0.15, 0.09, 0.045, {});
    addLight(side * 3, 3.4, 0, 1, 0.8, 0.5, 0.9, 6);
  }
  pushBeam(SZ, -5.2, 4.2, 0, 5.2, 4.2, 0, 0.12, 0.15, 0.09, 0.045, {});
  // Girlande mit Birnen am Portal
  for (let i = 0; i <= 12; i++) {
    const t = i / 12, x = -5 + 10 * t;
    const y = 4.05 - Math.sin(Math.PI * t) * 0.45;
    const col = BULB_COLORS[i % BULB_COLORS.length];
    pushSphere(SZ, x, y, -0.1, 0.055, 6, 4, col[0] * 1.6, col[1] * 1.6, col[2] * 1.6, { e: 1 });
    pushSphere(SZ, x, y, -0.1, 0.3, 5, 3, col[0], col[1], col[2], { halo: 1 });
  }
})();

/* ---- Zielbereich: Banner, Tannenbaum, Lagerfeuer, Camper ---- */
signQuads.push({ text: 'ZIEL \u00b7 HANS\u2019 CAMPER \u26d1', pos: [0, 2.9, -78], w: 6.4, h: 0.8, n: [0, 0, 1] });
(function buildGoal() {
  // Banner-Pfosten
  for (const side of [-1, 1])
    pushBox(SZ, side * 4.7, 1.5, -78, 0.18, 3.0, 0.18, 0, 0.15, 0.09, 0.045, {});
  pushBeam(SZ, -4.7, 3.0, -78, 4.7, 3.0, -78, 0.09, 0.15, 0.09, 0.045, {});

  // Großer Weihnachtsbaum
  const TX = 0, TZ = -82;
  const TREE = [0.05, 0.13, 0.09];
  const cones = [[3.0, 3.2, 0], [2.4, 2.9, 2.9], [1.8, 2.6, 5.4], [1.2, 2.2, 7.7], [0.65, 1.6, 9.6]];
  for (const [rad, h, y] of cones) pushCone(SZ, TX, y, TZ, rad, h, 10, TREE[0], TREE[1], TREE[2], {});
  pushBox(SZ, TX, -0.4, TZ, 0.5, 0.8, 0.5, 0, 0.2, 0.12, 0.06, {});
  // Kugeln & Lichter am Baum
  const BALL = [[1, 0.25, 0.25], [0.3, 1, 0.5], [1, 0.85, 0.4], [0.5, 0.7, 1], [1, 0.45, 0.75], [1, 1, 0.85]];
  for (let i = 0; i < 26; i++) {
    const ci = rndi(cones.length);
    const a = Math.random() * Math.PI * 2;
    const [rad, h, y] = cones[ci];
    const rr = rad * rnd(0.15, 0.85);
    const yy = y + h * rnd(0.15, 0.9);
    const xx = TX + Math.cos(a) * rr, zz = TZ + Math.sin(a) * rr;
    const col = BALL[i % BALL.length];
    pushSphere(SZ, xx, yy, zz, 0.09, 5, 3, col[0] * 1.5, col[1] * 1.5, col[2] * 1.5, { e: 1 });
    pushSphere(SZ, xx, yy, zz, 0.3, 4, 3, col[0], col[1], col[2], { halo: 1 });
    if (i % 3 === 0) addLight(xx, yy, zz, col[0], col[1], col[2], 0.45, 4.5);
  }
  // Stern oben
  pushSphere(SZ, TX, 11.7, TZ, 0.24, 8, 5, 1.8, 1.6, 0.6, { e: 1 });
  pushSphere(SZ, TX, 11.7, TZ, 0.85, 6, 4, 1.2, 0.9, 0.3, { halo: 1 });
  addLight(TX, 11.5, TZ, 1, 0.85, 0.4, 0.9, 11);

  // Lagerfeuer (vor dem Baum)
  const FX = 0, FZ = -74;
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2;
    pushBeam(SZ, FX + Math.cos(a) * 0.5, 0.12, FZ + Math.sin(a) * 0.5,
             FX - Math.cos(a) * 0.4, 0.32, FZ - Math.sin(a) * 0.4, 0.07, 0.2, 0.13, 0.07, {});
  }
  // Steine um das Feuer
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2;
    pushSphere(SZ, FX + Math.cos(a) * 0.95, 0.1, FZ + Math.sin(a) * 0.95, 0.16, 5, 3, 0.22, 0.22, 0.25, {});
  }
  addLight(FX, 0.8, FZ, 1, 0.6, 0.25, 1.7, 13);

  // Hans' Camper hinter dem Ziel
  const CX = 3.4, CZ = -87, CY = 0;
  pushBox(SZ, CX, CY + 1.35, CZ, 2.3, 1.9, 5.0, 0, 0.93, 0.9, 0.82, {});       // Aufbau creme
  pushBox(SZ, CX, CY + 0.62, CZ + 0.1, 2.15, 0.85, 5.6, 0, 0.78, 0.75, 0.68, {}); // Fahrerhaus
  pushBox(SZ, CX, CY + 2.1, CZ, 2.32, 0.28, 4.4, 0, 0.86, 0.3, 0.18, {});        // roter Streifen
  pushQuad(SZ, [CX - 1.16, CY + 1.1, CZ + 2.45, CX + 1.16, CY + 1.1, CZ + 2.45,
                CX + 1.16, CY + 2.0, CZ + 2.45, CX - 1.16, CY + 2.0, CZ + 2.45],
           1.0, 0.78, 0.4, { e: 1 });                                          // warmes Fenster
  for (const dz of [-1.6, -3.3]) {
    pushSphere(SZ, CX - 1.05, CY + 0.45, CZ + dz, 0.42, 8, 5, 0.08, 0.08, 0.09, { sy: 1 });
    pushSphere(SZ, CX + 1.05, CY + 0.45, CZ + dz, 0.42, 8, 5, 0.08, 0.08, 0.09, {});
  }
  // kleine Fahne
  pushBeam(SZ, CX, CY + 2.3, CZ - 2.6, CX, CY + 3.9, CZ - 2.6, 0.03, 0.5, 0.4, 0.2, {});
  pushQuad(SZ, [CX, CY + 3.7, CZ - 2.6, CX, CY + 3.7, CZ - 2.95,
                CX, CY + 3.35, CZ - 2.95, CX, CY + 3.35, CZ - 2.6], 0.85, 0.25, 0.2, {});
})();

/* ---- Kulisse: dunkle Bäume hinter den Buden ---- */
(function buildBackdrop() {
  for (let z = -2; z > -86; z -= rnd(4, 7)) {
    for (const side of [-1, 1]) {
      if (Math.random() < 0.25) continue;
      const x = side * rnd(9.5, 16);
      const h = rnd(3, 6), r = rnd(1.0, 2.0);
      pushCone(SZ, x, 0, z, r, h, 7, 0.035, 0.075, 0.055, {});
      if (Math.random() < 0.3) {
        const col = pick(BULB_COLORS);
        const xx = x + rnd(-r*0.6, r*0.6), zz = z + rnd(-r*0.6, r*0.6);
        pushSphere(SZ, xx, rnd(0.8, h), zz, 0.05, 4, 3, col[0]*1.4, col[1]*1.4, col[2]*1.4, { e: 1 });
      }
    }
  }
})();

/* ---- Himmel, Mond, Sterne ---- */
(function buildSky() {
  const R = 130, CY = 0, CZ = -40, SEG = 20;
  const top = [0.008, 0.014, 0.032], hor = [0.045, 0.06, 0.10];
  for (let i = 0; i < SEG; i++) {
    const a0 = i / SEG * Math.PI * 2, a1 = (i + 1) / SEG * Math.PI * 2;
    const p = (a, y) => [Math.cos(a) * R, y, CZ + Math.sin(a) * R];
    const A = p(a0, 0), B = p(a1, 0), C = p(a1, 90), D = p(a0, 90);
    // als "leuchtend" direkt einfügen (keine Beleuchtung nötig)
    const arr = scene.g;
    const c = (yy) => { const t = yy / 90;
      return [hor[0] + (top[0]-hor[0])*t, hor[1] + (top[1]-hor[1])*t, hor[2] + (top[2]-hor[2])*t]; };
    const c0 = c(0), c1 = c(90);
    arr.push(A[0],A[1],A[2], c0[0],c0[1],c0[2], B[0],B[1],B[2], c0[0],c0[1],c0[2],
             C[0],C[1],C[2], c1[0],c1[1],c1[2]);
    arr.push(A[0],A[1],A[2], c0[0],c0[1],c0[2], C[0],C[1],C[2], c1[0],c1[1],c1[2],
             D[0],D[1],D[2], c1[0],c1[1],c1[2]);
  }
  // Deckel
  pushDisc(SZ, 0, 90, CZ, 130, 0, -1, 0, 18, top[0], top[1], top[2], { e: 1 });
  // Mond
  const MX = 42, MY = 62, MZ = -68;
  let nx = 0 - MX, ny = 12 - MY, nz = -40 - MZ;
  const nl = Math.hypot(nx, ny, nz); nx/=nl; ny/=nl; nz/=nl;
  pushDisc(SZ, MX, MY, MZ, 4.6, nx, ny, nz, 14, 0.92, 0.93, 0.85, { e: 1 });
  pushDisc(SZ, MX, MY, MZ, 8.5, nx, ny, nz, 12, 0.5, 0.55, 0.6, { halo: 1 });
})();

const vboScene = mkVBO(scene.v);
const vboGlow = mkVBO(scene.g);
const vboHalo = mkVBO(scene.h);

/* ---- Schilder (Canvas-Texturen) ---- */
const signMeshes = [];
gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
function makeTextTex(text, w, h, bg, fg, font) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d');
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  c.strokeStyle = fg; c.lineWidth = 6; c.strokeRect(6, 6, w - 12, h - 12);
  c.fillStyle = fg;
  c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(text, w / 2, h / 2 + 3);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.generateMipmap(gl.TEXTURE_2D);
  return tex;
}
(function buildSigns() {
  for (const s of signQuads) {
    const isBig = s.w > 4;
    const tex = makeTextTex(s.text,
      isBig ? 1024 : 512, isBig ? 256 : 128,
      isBig ? '#1d3a24' : '#3a2312',
      '#FFF3CE',
      '700 ' + (isBig ? 120 : 64) + 'px Nunito, Verdana, sans-serif');
    // Quad im Raum, +u nach rechts aus Betrachtersicht
    const nx = s.n[0], ny = s.n[1], nz = s.n[2];
    // right = cross(up, n) mit up=(0,1,0) → (nz, 0, -nx)
    let rx = nz, rz = -nx;
    const rl = Math.hypot(rx, rz) || 1; rx/=rl; rz/=rl;
    const hw = s.w / 2, hh = s.h / 2;
    // Ecken
    const pTL = [s.pos[0] - rx*hw, s.pos[1] + hh, s.pos[2] - rz*hw];
    const pTR = [s.pos[0] + rx*hw, s.pos[1] + hh, s.pos[2] + rz*hw];
    const pBR = [s.pos[0] + rx*hw, s.pos[1] - hh, s.pos[2] + rz*hw];
    const pBL = [s.pos[0] - rx*hw, s.pos[1] - hh, s.pos[2] - rz*hw];
    const uTL = [0, 1], uTR = [1, 1], uBR = [1, 0], uBL = [0, 0];
    const verts = [];
    const push = (p, u) => verts.push(p[0], p[1], p[2], u[0], u[1]);
    push(pTL, uTL); push(pBL, uBL); push(pTR, uTR);
    push(pTR, uTR); push(pBL, uBL); push(pBR, uBR);
    signMeshes.push({ tex, buf: mkVBO([]), verts });
  }
  // VBOs erst nach Sammeln erzeugen (mkVBO bindet den Buffer)
  for (const m of signMeshes) {
    gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.verts), gl.STATIC_DRAW);
    delete m.verts;
  }
})();

/* ---- Beschwerden: "Hey!", "Autsch!" ... über den Köpfen Angerempelter ---- */
const COMPLAINTS = ['Hey!', 'Autsch!', 'Ups!', 'Pass doch auf!', 'Oh!', 'Entschuldige!', 'Na so was!'];
const complaintMeshes = COMPLAINTS.map(text => {
  const tex = makeTextTex(text, 256, 96, '#22333B', '#FFF6E3',
    '700 44px Nunito, Verdana, sans-serif');
  // kleine Quad-Plakette (0.78 × 0.29), normal +z, zentriert am Ursprung
  const w = 0.78, h = 0.29;
  const pTL = [-w / 2, h / 2, 0], pTR = [w / 2, h / 2, 0],
        pBR = [w / 2, -h / 2, 0], pBL = [-w / 2, -h / 2, 0];
  const verts = [];
  const push = (p, u) => verts.push(p[0], p[1], p[2], u[0], u[1]);
  push(pTL, [0, 1]); push(pBL, [0, 0]); push(pTR, [1, 1]);
  push(pTR, [1, 1]); push(pBL, [0, 0]); push(pBR, [1, 0]);
  return { tex, buf: mkVBO(verts), count: 6 };
});

/* ================================================================
   MENSCHENMENGE
   ================================================================ */

const COAT_COLS = [
  [0.55, 0.1, 0.1], [0.12, 0.35, 0.15], [0.1, 0.2, 0.45], [0.45, 0.3, 0.12],
  [0.5, 0.15, 0.4], [0.85, 0.8, 0.75], [0.2, 0.2, 0.25], [0.7, 0.45, 0.1], [0.35, 0.5, 0.55],
];
const SCARF_COLS = [[0.9, 0.2, 0.2], [0.9, 0.75, 0.3], [0.3, 0.7, 0.4], [0.9, 0.5, 0.7], [0.6, 0.85, 1.0]];
const PANTS_COLS = [[0.1, 0.12, 0.2], [0.15, 0.1, 0.08], [0.12, 0.14, 0.13], [0.25, 0.2, 0.15]];
const SKIN_COLS = [[0.95, 0.8, 0.65], [0.85, 0.68, 0.52], [0.98, 0.88, 0.75], [0.7, 0.52, 0.38]];

let people = [];
let crowdCount = 120;

function buildPersonMesh() {
  const ctx = { v: [], g: [], h: [], bake: false, emissive: false, target: null, shade: 1 };
  const h = rnd(1.5, 1.88);
  const legL = h * 0.44, bodyL = h * 0.40, headR = 0.115 * (h / 1.7);
  const pants = pick(PANTS_COLS), coat = pick(COAT_COLS), scarf = pick(SCARF_COLS),
        skin = pick(SKIN_COLS), hatCol = pick(SCARF_COLS);
  const sw = rnd(0.42, 0.5), sd = rnd(0.26, 0.32);
  // Beine
  pushBox(ctx, 0, legL / 2, 0.03, sw - 0.08, legL, sd - 0.06, 0, pants[0], pants[1], pants[2], {});
  // Körper (Mantel)
  pushBox(ctx, 0, legL + bodyL / 2, 0, sw, bodyL, sd, 0, coat[0], coat[1], coat[2], {});
  // Schal
  pushBox(ctx, 0, legL + bodyL - 0.03, -0.01, sw + 0.03, 0.09, sd + 0.03, 0,
          scarf[0], scarf[1], scarf[2], { shade: 1.1 });
  // Kopf
  const headY = legL + bodyL + headR * 0.85;
  pushSphere(ctx, 0, headY, 0, headR, 7, 5, skin[0], skin[1], skin[2], {});
  // Mütze (60 % Beanie, 40 % Santa)
  if (Math.random() < 0.75) {
    if (Math.random() < 0.4) {
      pushCone(ctx, 0, headY + headR * 0.5, 0, headR * 1.25, 0.32, 8, 0.75, 0.12, 0.12, {});
      pushSphere(ctx, 0, headY + headR * 0.5 + 0.36, 0, 0.05, 5, 3, 0.92, 0.92, 0.9, {});
    } else {
      pushSphere(ctx, 0, headY + headR * 0.35, 0, headR * 1.22, 7, 4, hatCol[0], hatCol[1], hatCol[2], { sy: 0.7 });
    }
  }
  // Glühweinbecher in der Hand (30 %)
  if (Math.random() < 0.3) {
    const mx = sw / 2 + 0.02, mz = -sd / 2 - 0.08;
    pushBox(ctx, mx, legL + bodyL * 0.45, mz, 0.09, 0.11, 0.09, 0, 0.9, 0.55, 0.2, { e: 1, shade: 1 });
  }
  ctx.v.push(...ctx.g); // leuchtende Teile (Becher) mit in ein Mesh
  return { buf: mkVBO(ctx.v), count: ctx.v.length / 6, height: h };
}

function buildCrowd(n) {
  for (const p of people) gl.deleteBuffer(p.buf);
  people = [];
  const placed = [];
  function free(x, z, min) {
    for (const p of placed) {
      const dx = p.x - x, dz = p.z - z;
      if (dx * dx + dz * dz < min * min) return false;
    }
    return true;
  }
  const nWander = Math.round(n * 0.15);
  const nChat = Math.round(n * 0.3);
  const nStand = n - nWander - nChat;

  // Einzelgänger
  for (let i = 0; i < nStand; i++) {
    for (let t = 0; t < 30; t++) {
      const x = rnd(-4.1, 4.1), z = rnd(-70, -7);
      if (!free(x, z, 0.85)) continue;
      placed.push({ x, z });
      const mesh = buildPersonMesh();
      people.push({ ...mesh, x, z, homeX: x, homeZ: z,
        rot: rnd(-Math.PI, Math.PI), phase: rnd(0, Math.PI * 2),
        nx: 0, nz: 0, kind: 'stand' });
      break;
    }
  }
  // Plauder-Grüppchen
  let made = 0, tries = 0;
  while (made < nChat && tries++ < 500) {
    const size = 2 + rndi(3);
    const cx = rnd(-3.6, 3.6), cz = rnd(-68, -10);
    if (!free(cx, cz, 1.2)) continue;
    for (let k = 0; k < size && made < nChat; k++) {
      const a = k / size * Math.PI * 2 + rnd(-0.3, 0.3);
      const x = cx + Math.cos(a) * rnd(0.5, 0.75), z = cz + Math.sin(a) * rnd(0.5, 0.75);
      if (Math.abs(x) > 4.2) continue;
      placed.push({ x, z });
      const mesh = buildPersonMesh();
      const toCenter = Math.atan2(-(cx - x), -(cz - z)); // Blick zum Zentrum
      people.push({ ...mesh, x, z, homeX: x, homeZ: z,
        rot: toCenter, phase: rnd(0, Math.PI * 2),
        nx: 0, nz: 0, kind: 'chat', chatA: rnd(0, 1) });
      made++;
    }
  }
  // Schlendrer
  for (let i = 0; i < nWander; i++) {
    const mesh = buildPersonMesh();
    people.push({ ...mesh, x: rnd(-3.5, 3.5), z: rnd(-70, -8),
      lane: rnd(-3.5, 3.5), homeX: 0, homeZ: 0,
      rot: 0, dir: Math.random() < 0.5 ? 1 : -1, speed: rnd(0.35, 0.75),
      phase: rnd(0, Math.PI * 2), nx: 0, nz: 0, kind: 'wander', pause: 0 });
  }
  hudCrowd.textContent = '👥 ' + people.length;
}

/* ================================================================
   SAMMELBAR: Bratwurst, Glühwein, Kekse, Zimtstern (Punkte!)
   ================================================================ */

const ITEM_TYPES = [
  { key: 'gluhwein', label: 'Glühwein', emoji: '☕', pts: 25, kick: true,
    col: [1.0, 0.62, 0.22], n: 5 },
  { key: 'bratwurst', label: 'Bratwurst', emoji: '🌭', pts: 20,
    col: [0.95, 0.5, 0.2], n: 5 },
  { key: 'keks', label: 'Kekse', emoji: '🍪', pts: 15,
    col: [0.95, 0.8, 0.5], n: 5 },
  { key: 'stern', label: 'Zimtstern', emoji: '⭐', pts: 40,
    col: [1.0, 0.85, 0.35], n: 3 },
];
const ITEMS_GESAMT = ITEM_TYPES.reduce((s, t) => s + t.n, 0);

function itemCtx() {
  return { v: [], g: [], h: [], bake: false, emissive: false, target: null, shade: 1 };
}
const itemMeshes = {};
(function buildItemMeshes() {
  // ☕ Glühwein: Becher mit Henkel
  {
    const c = itemCtx();
    pushBox(c, 0, 0.07, 0, 0.12, 0.14, 0.12, 0, 0.85, 0.45, 0.16, { e: 1 });
    pushBox(c, 0.075, 0.07, 0, 0.05, 0.1, 0.05, 0, 0.7, 0.4, 0.15, { e: 1 });
    itemMeshes.gluhwein = { buf: mkVBO(c.g), count: c.g.length / 6 };
  }
  // 🌭 Bratwurst im Brötchen
  {
    const c = itemCtx();
    pushBox(c, 0, 0.09, 0, 0.26, 0.07, 0.07, 0, 0.75, 0.35, 0.14, { e: 1 });
    pushBox(c, -0.06, 0.055, 0, 0.16, 0.05, 0.1, 0, 0.85, 0.7, 0.42, { e: 1 });
    pushBox(c, 0.06, 0.055, 0, 0.16, 0.05, 0.1, 0, 0.85, 0.7, 0.42, { e: 1 });
    itemMeshes.bratwurst = { buf: mkVBO(c.g), count: c.g.length / 6 };
  }
  // 🍪 Keks mit Schokostückchen
  {
    const c = itemCtx();
    pushBox(c, 0, 0.06, 0, 0.17, 0.035, 0.17, 0, 0.9, 0.72, 0.42, { e: 1 });
    for (const dx of [-0.04, 0.04]) for (const dz of [-0.04, 0.04])
      pushBox(c, dx, 0.085, dz, 0.03, 0.02, 0.03, 0, 0.35, 0.2, 0.1, { e: 1 });
    itemMeshes.keks = { buf: mkVBO(c.g), count: c.g.length / 6 };
  }
  // ⭐ Zimtstern: goldener Doppelkegel
  {
    const c = itemCtx();
    pushCone(c, 0, 0.04, 0, 0.09, 0.17, 6, 1.4, 1.1, 0.4, { e: 1 }); // Spitze nach oben
    const m = itemCtx();
    pushCone(m, 0, 0.04, 0, 0.09, 0.17, 6, 1.4, 1.1, 0.4, { e: 1 });
    for (let i = 0; i < m.g.length; i += 6) m.g[i + 1] = 0.08 - m.g[i + 1]; // an y=0.04 spiegeln
    c.g.push(...m.g);
    itemMeshes.stern = { buf: mkVBO(c.g), count: c.g.length / 6 };
  }
})();
const haloUnit = (() => {
  const ctx = { v: [], g: [], h: [], bake: false, emissive: false, target: null, shade: 1 };
  pushSphere(ctx, 0, 0, 0, 1, 6, 4, 1, 0.65, 0.3, { halo: 1 });
  return { buf: mkVBO(ctx.h), count: ctx.h.length / 6 };
})();

let items = [];
function placeItems() {
  items = [];
  let i = 0;
  for (const type of ITEM_TYPES) {
    for (let k = 0; k < type.n; k++, i++) {
      // gleichmäßig über die Strecke verteilt (z: -8 … -71), mit Jitter
      const z = -8 - (i + 0.5) / ITEMS_GESAMT * 63 + rnd(-3, 3);
      let x = rnd(-3.5, 3.5), ok = false;
      for (let t = 0; t < 40 && !ok; t++) {
        x = rnd(-3.5, 3.5);
        ok = people.every(p => (p.x - x) ** 2 + (p.z - z) ** 2 > 1.0) &&
             items.every(m => (m.x - x) ** 2 + (m.z - z) ** 2 > 2.0);
      }
      items.push({ type, x, z, taken: false, phase: rnd(0, Math.PI * 2) });
    }
  }
}

/* ================================================================
   SCHNEE & STERNE (Punkte)
   ================================================================ */

const SNOWN = 550;
const snow = { arr: new Float32Array(SNOWN * 5), buf: gl.createBuffer(), pts: [] };
for (let i = 0; i < SNOWN; i++)
  snow.pts.push({ x: rnd(-12, 12), y: rnd(0, 10), z: rnd(-85, 6),
    sp: rnd(0.5, 1.2), ph: rnd(0, 9), sz: rnd(0.05, 0.09) });
const starBuf = (() => {
  const a = [];
  for (let i = 0; i < 320; i++) {
    const az = Math.random() * Math.PI * 2, el = rnd(0.15, 1.5);
    const R = 135, cx = 0, cz = -80;
    a.push(cx + Math.cos(az) * Math.cos(el) * R, Math.sin(el) * R, cz + Math.sin(az) * Math.cos(el) * R,
            rnd(9, 26), rnd(0.35, 1));
  }
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW);
  return buf;
})();
const STAR_COUNT = 320;

function updateSnow(dt, t, px, pz) {
  for (let i = 0; i < SNOWN; i++) {
    const p = snow.pts[i];
    p.y -= p.sp * dt;
    p.x += Math.sin(t * 0.7 + p.ph) * 0.35 * dt;
    if (p.y < -0.1) {
      p.y = rnd(6, 11);
      p.x = px + rnd(-14, 14);
      p.z = pz + rnd(-24, 10);
    }
    // Platzhalter-Recycling, falls zu weit weg
    if (Math.abs(p.z - pz) > 30) p.z = pz - rnd(2, 26);
    const o = i * 5;
    snow.arr[o] = p.x; snow.arr[o + 1] = p.y; snow.arr[o + 2] = p.z;
    snow.arr[o + 3] = p.sz; snow.arr[o + 4] = 0.8;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, snow.buf);
  gl.bufferData(gl.ARRAY_BUFFER, snow.arr, gl.DYNAMIC_DRAW);
}

/* ================================================================
   FEUER (dynamisch)
   ================================================================ */

const fireMesh = (() => {
  const ctx = { v: [], g: [], h: [], bake: false, emissive: false, target: null, shade: 1 };
  pushCone(ctx, 0, 0.05, 0, 0.32, 0.85, 7, 1, 0.62, 0.18, { e: 1 });
  pushCone(ctx, 0.12, 0.05, 0.06, 0.2, 0.55, 6, 1, 0.8, 0.3, { e: 1 });
  return { buf: mkVBO(ctx.g), count: ctx.g.length / 6 };
})();

/* ================================================================
   SPIELER & EINGABE
   ================================================================ */

const player = {
  x: 0, z: 2.5, vx: 0, vz: 0,
  yaw: 0, pitch: 0, bob: 0, shake: 0, kick: 0,
};
let nowT = 0; // Render-Uhr (RAF), u. a. für Beschwerde-Plaketten
const R_P = 0.36;          // Spieler-Radius
const R_M = 0.31;          // Menschen-Radius

const keys = {};
let pointerLocked = false, dragging = false, lastMX = 0, lastMY = 0;
let touchMove = { x: 0, y: 0 }, lookTouch = null;

window.addEventListener('keydown', e => {
  if (e.repeat) return;
  keys[e.code] = true;
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyR') restart();
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyP' && state === 'playing') togglePause();
});
window.addEventListener('keyup', e => { keys[e.code] = false; });

canvas.addEventListener('mousedown', e => {
  if (state !== 'playing') return;
  if (!pointerLocked) {
    try { canvas.requestPointerLock(); } catch (_) {}
    dragging = true; lastMX = e.clientX; lastMY = e.clientY;
  }
});
window.addEventListener('mouseup', () => { dragging = false; });
document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas;
});
window.addEventListener('mousemove', e => {
  if (state !== 'playing') return;
  let dx = 0, dy = 0;
  if (pointerLocked) { dx = e.movementX; dy = e.movementY; }
  else if (dragging) { dx = e.clientX - lastMX; dy = e.clientY - lastMY; lastMX = e.clientX; lastMY = e.clientY; }
  else return;
  player.yaw += dx * 0.0024;
  player.pitch = clamp(player.pitch - dy * 0.0024, -1.3, 1.3);
});

/* ---- Touch ---- */
const isTouch = 'ontouchstart' in window;
if (isTouch) {
  document.body.classList.add('touch');
  const ui = document.createElement('div');
  ui.id = 'touch-ui';
  ui.innerHTML = '<div id="stick-zone"><div id="stick-base"><div id="stick-knob"></div></div></div>' +
                 '<div id="look-zone"></div>';
  document.getElementById('game-wrap').appendChild(ui);
  const zone = ui.querySelector('#stick-zone'), base = ui.querySelector('#stick-base'),
        knob = ui.querySelector('#stick-knob'), look = ui.querySelector('#look-zone');
  let stickId = null, sx = 0, sy = 0;
  zone.addEventListener('touchstart', e => {
    const t = e.changedTouches[0];
    stickId = t.identifier; sx = t.clientX; sy = t.clientY;
    base.style.left = (sx - 60) + 'px'; base.style.bottom = 'auto'; base.style.top = (sy - 60) + 'px';
    e.preventDefault();
  });
  zone.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) if (t.identifier === stickId) {
      let dx = t.clientX - sx, dy = t.clientY - sy;
      const l = Math.hypot(dx, dy);
      if (l > 55) { dx *= 55 / l; dy *= 55 / l; }
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      touchMove.x = dx / 55; touchMove.y = -dy / 55;
    }
    e.preventDefault();
  }, { passive: false });
  const stickEnd = e => {
    for (const t of e.changedTouches) if (t.identifier === stickId) {
      stickId = null; touchMove.x = 0; touchMove.y = 0;
      knob.style.transform = 'translate(-50%,-50%)';
      base.style.top = 'auto'; base.style.bottom = '28px'; base.style.left = '24px';
    }
  };
  zone.addEventListener('touchend', stickEnd);
  zone.addEventListener('touchcancel', stickEnd);
  let lookId = null, lx = 0, ly = 0;
  look.addEventListener('touchstart', e => {
    const t = e.changedTouches[0];
    lookId = t.identifier; lx = t.clientX; ly = t.clientY;
    e.preventDefault();
  });
  look.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) if (t.identifier === lookId) {
      player.yaw += (t.clientX - lx) * 0.005;
      player.pitch = clamp(player.pitch - (t.clientY - ly) * 0.005, -1.3, 1.3);
      lx = t.clientX; ly = t.clientY;
    }
    e.preventDefault();
  }, { passive: false });
  const lookEnd = e => { for (const t of e.changedTouches) if (t.identifier === lookId) lookId = null; };
  look.addEventListener('touchend', lookEnd);
  look.addEventListener('touchcancel', lookEnd);
}

/* ================================================================
   AUDIO (WebAudio, generiert)
   ================================================================ */

let actx = null, master = null, muted = false, lastStep = 0;
function audio() {
  if (!actx) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      actx = new AC();
      master = actx.createGain();
      master.gain.value = 0.5;
      master.connect(actx.destination);
    } catch (_) { actx = null; return null; }
  }
  try { if (actx.state === 'suspended') actx.resume(); } catch (_) {}
  return actx;
}
function tone(freq, dur, type, vol, slide) {
  if (muted) return;
  try {
    const a = audio(); if (!a) return;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, a.currentTime + dur);
    g.gain.value = vol;
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
    o.connect(g); g.connect(master);
    o.start(); o.stop(a.currentTime + dur);
  } catch (_) {}
}
function noise(dur, vol, freq) {
  if (muted) return;
  try {
    const a = audio(); if (!a) return;
    const n = a.sampleRate * dur, buf = a.createBuffer(1, n, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = a.createBufferSource(); src.buffer = buf;
    const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = a.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(master);
    src.start();
  } catch (_) {}
}
function sfxPling() { tone(880, 0.18, 'triangle', 0.25, 1400); setTimeout(() => tone(1320, 0.22, 'triangle', 0.2), 70); }
function sfxKnall() {
  // Crash: dumpfer, tiefer Knall
  if (muted) return;
  noise(0.16, 0.6, 260);
  tone(110, 0.2, 'sine', 0.42, 45);
}
function sfxMurren() {
  // der Angerempelte mosert hörbar: tiefes genervtes Gemurmel
  if (muted) return;
  const base = 90 + rndi(4) * 24;
  const steps = 3 + rndi(3);
  for (let i = 0; i < steps; i++) {
    const f = base * (0.8 + Math.random() * 0.5);
    setTimeout(() => tone(f, 0.1, 'sawtooth', 0.12, f * 0.7), i * 90 + rndi(50));
  }
}
function sfxStep(now) { if (now - lastStep < 0.32) return; lastStep = now; noise(0.07, 0.11, 1600); }
function sfxWin() {
  [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.35, 'triangle', 0.3), i * 140));
}
function toggleMute() {
  muted = !muted;
  muteFlag.classList.toggle('hidden', !muted);
}

/* ================================================================
   SPIELZUSTAND
   ================================================================ */

let state = 'start';   // start | playing | won
let paused = false;
let time = 0, bumps = 0, score = 0, itemsGot = 0;
let best = null, bestPts = null;
try {
  const b = parseFloat(localStorage.getItem(LSKEY));
  if (isFinite(b)) best = b;
} catch (_) {}
try {
  const p = parseInt(localStorage.getItem(LSKEY_PTS), 10);
  if (isFinite(p)) bestPts = p;
} catch (_) {}

/* Punkte-Popup (+20 🌭 ...) */
function floatText(txt) {
  const d = document.createElement('div');
  d.className = 'pts-float';
  d.textContent = txt;
  gameWrap.appendChild(d);
  setTimeout(() => d.remove(), 1150);
}

function fmt(t) {
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return m + ':' + (s < 10 ? '0' : '') + s;
}

function restart() {
  player.x = 0; player.z = 2.5; player.vx = 0; player.vz = 0;
  player.yaw = 0; player.pitch = 0; player.kick = 0; player.shake = 0;
  time = 0; bumps = 0; score = 0; itemsGot = 0;
  hudTime.textContent = '0:00';
  hudScore.textContent = '✨ 0';
  hudBumps.textContent = '💥 0';
  progFill.style.width = '0%';
  progStar.style.left = '0%';
  hudSec = -1;
  for (const w of people) if (w.kind === 'wander') { w.z = rnd(-70, -8); w.pause = 0; }
  placeItems();
  warm.style.opacity = '0';
  kickEl.classList.add('hidden');
  ovWin.classList.add('hidden');
  ovPause.classList.add('hidden');
  paused = false;
  if (state === 'start' || state === 'won') {
    state = 'playing';
    hud.classList.remove('hidden');
    ovStart.classList.add('hidden');
  }
}

el('btn-start').addEventListener('click', () => {
  audio();
  restart();
  if (!isTouch) { try { canvas.requestPointerLock(); } catch (_) {} }
});
el('btn-again').addEventListener('click', () => {
  restart();
  if (!isTouch) { try { canvas.requestPointerLock(); } catch (_) {} }
});
function togglePause() {
  paused = !paused;
  ovPause.classList.toggle('hidden', !paused);
  if (!paused && !isTouch) { try { canvas.requestPointerLock(); } catch (_) {} }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'playing' && !paused) togglePause();
});

/* ================================================================
   PHYSIK
   ================================================================ */

function physics(dt) {
  // Eingabe → Wunschrichtung
  let ix = 0, iz = 0;
  if (keys['KeyW'] || keys['ArrowUp']) iz += 1;
  if (keys['KeyS'] || keys['ArrowDown']) iz -= 1;
  if (keys['KeyA'] || keys['ArrowLeft']) ix -= 1;
  if (keys['KeyD'] || keys['ArrowRight']) ix += 1;
  if (isTouch) { ix += touchMove.x; iz += touchMove.y; }
  const il = Math.hypot(ix, iz);
  if (il > 1) { ix /= il; iz /= il; }

  const sprint = keys['ShiftLeft'] || keys['ShiftRight'];
  let maxSp = (sprint ? 5.2 : 3.1) * (player.kick > 0 ? 1.38 : 1);
  const fx = Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  const rx = Math.cos(player.yaw), rz = Math.sin(player.yaw);
  const wx = fx * iz + rx * ix, wz = fz * iz + rz * ix;

  const ACC = 26;
  player.vx += wx * ACC * dt;
  player.vz += wz * ACC * dt;
  // Dämpfung
  const damp = Math.exp(-7.5 * dt);
  player.vx *= damp; player.vz *= damp;
  const sp = Math.hypot(player.vx, player.vz);
  if (sp > maxSp) { player.vx *= maxSp / sp; player.vz *= maxSp / sp; }

  player.x += player.vx * dt;
  player.z += player.vz * dt;

  // Kopf-Bob & Schritte
  if (sp > 0.4) {
    player.bob += dt * (4 + sp * 1.6);
    sfxStep(performance.now() / 1000);
  }

  // Budengrenzen
  if (player.x < -KORR_W) { player.x = -KORR_W; player.vx = Math.max(0, player.vx) * 0.2; }
  if (player.x > KORR_W) { player.x = KORR_W; player.vx = Math.min(0, player.vx) * 0.2; }

  // Lagerfeuer: nicht reinlaufen!
  {
    const fdx = player.x - 0, fdz = player.z + 74;
    const fd = Math.hypot(fdx, fdz), fmin = 1.15 + R_P;
    if (fd < fmin && fd > 1e-4) {
      const nxn = fdx / fd, nzn = fdz / fd;
      player.x = nxn * fmin; player.z = -74 + nzn * fmin;
      const vn = player.vx * nxn + player.vz * nzn;
      if (vn < 0) { player.vx -= nxn * vn * 1.4; player.vz -= nzn * vn * 1.4; }
    }
  }

  // Kollision mit Menschen: abprallen & freiraum suchen
  for (const p of people) {
    let px = p.x + p.nx, pz = p.z + p.nz;
    if (p.kind === 'wander' && p.pause <= 0) {
      // Schlendrer bewegen sich
      p.z += p.dir * p.speed * dt;
      if (p.z < -71) { p.z = -71; p.dir = 1; }
      if (p.z > -7) { p.z = -7; p.dir = -1; }
      p.x += (p.lane - p.x) * dt * 0.8;
      p.rot = p.dir > 0 ? Math.PI : 0;
      px = p.x + p.nx; pz = p.z + p.nz;
    }
    const dx = player.x - px, dz = player.z - pz;
    const d2 = dx * dx + dz * dz;
    const minD = R_P + R_M;
    if (d2 < minD * minD && d2 > 1e-6) {
      const d = Math.sqrt(d2);
      let nxn = dx / d, nzn = dz / d;
      // Spieler rausdrücken
      player.x = px + nxn * minD;
      player.z = pz + nzn * minD;
      // Abprall (Reflexion mit Restitution) – merklich zurückfedern
      const vn = player.vx * nxn + player.vz * nzn;
      if (vn < 0) {
        const rest = 0.85;
        player.vx -= nxn * vn * (1 + rest);
        player.vz -= nzn * vn * (1 + rest);
        const imp = -vn;
        if (imp > 0.9) {
          bumps++;
          score = Math.max(0, score - REMPLER_KOSTEN);
          hudScore.textContent = '✨ ' + score;
          hudBumps.textContent = '💥 ' + bumps;
          player.shake = Math.min(0.7, player.shake + imp * 0.09);
          crashFlash();
          sfxKnall();
          sfxMurren();
          // der Angerempelte mosert: Plakette über dem Kopf
          p.complainUntil = nowT + 1.7;
          p.complainIdx = rndi(complaintMeshes.length);
        }
      }
      // Mensch wird leicht weggestoßen und federt zurück
      p.nx += -nxn * 0.05; p.nz += -nzn * 0.05;
      p.nx = clamp(p.nx, -0.3, 0.3); p.nz = clamp(p.nz, -0.3, 0.3);
      if (p.kind === 'wander') p.pause = 1.2;
    }
    // Nudge-Feder
    p.nx *= Math.exp(-5 * dt); p.nz *= Math.exp(-5 * dt);
    if (p.kind === 'wander' && p.pause > 0) p.pause -= dt;
  }

  // Sammelbares einsammeln (Glühwein, Bratwurst, Kekse, Zimtstern)
  for (const it of items) {
    if (it.taken) continue;
    const dx = player.x - it.x, dz = player.z - it.z;
    if (dx * dx + dz * dz < 0.6 * 0.6) {
      it.taken = true; itemsGot++;
      score += it.type.pts;
      hudScore.textContent = '✨ ' + score;
      floatText('+' + it.type.pts + ' ' + it.type.emoji);
      if (it.type.kick) {
        player.kick = 5;
        kickEl.classList.remove('hidden');
        warm.style.opacity = '1';
        setTimeout(() => { kickEl.classList.add('hidden'); if (player.kick <= 0) warm.style.opacity = '0'; }, 900);
      }
      sfxPling();
    }
  }
  if (player.kick > 0) {
    player.kick -= dt;
    if (player.kick <= 0) warm.style.opacity = '0';
  }

  // Ziellinie erreicht?
  if (player.z <= Z_ZIEL) win();
}

function win() {
  state = 'won';
  sfxWin();
  // Zeit-Bonus: unter ZEIT_PAR Sekunden gibt es Punkte pro Sekunde
  const zeitBonus = Math.max(0, Math.round((ZEIT_PAR - time) * ZEIT_BONUS_PRO_SEK));
  const total = score + zeitBonus;
  let bestNote = '';
  let newTime = false, newPts = false;
  if (best === null || time < best) {
    best = time;
    try { localStorage.setItem(LSKEY, String(best)); } catch (_) {}
    newTime = true;
  }
  if (bestPts === null || total > bestPts) {
    bestPts = total;
    try { localStorage.setItem(LSKEY_PTS, String(bestPts)); } catch (_) {}
    newPts = true;
  }
  if (newPts) bestNote = '⭐ Neuer Punkte-Rekord: ' + bestPts + '!';
  else bestNote = 'Punkte-Rekord: ' + bestPts + ' · Bestzeit: ' + fmt(best);
  if (newTime) bestNote += ' (⭐ Neue Bestzeit: ' + fmt(best) + ')';
  el('win-stats').innerHTML =
    `<div class="win-stat"><span class="big">${total}</span><span class="lbl">Gesamtpunkte</span></div>` +
    `<div class="win-stat"><span class="big">${fmt(time)}</span><span class="lbl">Zeit</span></div>` +
    `<div class="win-stat"><span class="big">✨ ${score}</span><span class="lbl">Gesammelt (${itemsGot}/${ITEMS_GESAMT})</span></div>` +
    `<div class="win-stat"><span class="big">⏱ +${zeitBonus}</span><span class="lbl">Zeit-Bonus</span></div>` +
    `<div class="win-stat"><span class="big">💥 ${bumps}</span><span class="lbl">Rempler (−${bumps * REMPLER_KOSTEN})</span></div>`;
  el('win-best').textContent = bestNote;
  ovWin.classList.remove('hidden');
  if (document.pointerLockElement) document.exitPointerLock();
}

/* ================================================================
   RENDERING
   ================================================================ */

const ident = new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
const _proj = new Float32Array(16);

function bindSceneAttribs(buf) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.vertexAttribPointer(S.aPos, 3, gl.FLOAT, false, 24, 0);
  gl.vertexAttribPointer(S.aColor, 3, gl.FLOAT, false, 24, 12);
}
function setSceneModel(m) { gl.uniformMatrix4fv(S.model, false, m); }

function drawSceneCommon(vp) {
  gl.useProgram(progScene);
  gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
  gl.uniformMatrix4fv(S.proj, false, _proj);
  gl.uniformMatrix4fv(S.view, false, vp);
  gl.uniform3fv(S.fogCol, FOG_COL);
  gl.uniform1f(S.fogDen, FOG_DEN);
  gl.uniform3f(S.tint, 1, 1, 1);
}

function render(t) {
  resize();
  const aspect = canvas.width / canvas.height;
  _proj.set(m4Persp(70 * Math.PI / 180, aspect, 0.1, 400));

  const shakeX = (Math.random() - 0.5) * player.shake * 0.05,
        shakeY = (Math.random() - 0.5) * player.shake * 0.05;
  const eyeY = 1.62 + Math.sin(player.bob) * 0.045 +
               Math.min(0.02, Math.hypot(player.vx, player.vz) * 0.004);
  const vp = m4View([player.x, eyeY, player.z], player.yaw + shakeX, player.pitch + shakeY);

  gl.clearColor(FOG_COL[0], FOG_COL[1], FOG_COL[2], 1);
  gl.enable(gl.DEPTH_TEST);
  gl.depthMask(true);
  gl.disable(gl.BLEND);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  drawSceneCommon(vp);

  // Statische beleuchtete Szene
  gl.uniform1i(S.fogMode, 1);
  gl.uniform1f(S.alpha, 1);
  setSceneModel(ident);
  bindSceneAttribs(vboScene);
  gl.drawArrays(gl.TRIANGLES, 0, scene.v.length / 6);

  // Statisch leuchtende Sachen (Birnen, Schilderhintergrund, Himmel, Mond)
  setSceneModel(ident);
  bindSceneAttribs(vboGlow);
  gl.uniform1f(S.fogDen, FOG_DEN * 0.25); // Lichter reichen viel weiter in die Nacht
  gl.uniform1i(S.fogMode, 2);   // ferne Lichter weichen in die Dunkelheit zurück
  gl.drawArrays(gl.TRIANGLES, 0, scene.g.length / 6);

  // Schilder (Texturen)
  gl.useProgram(progTex);
  gl.uniformMatrix4fv(T.proj, false, _proj);
  gl.uniformMatrix4fv(T.view, false, vp);
  gl.uniformMatrix4fv(T.model, false, ident);
  gl.uniform3fv(T.fogCol, FOG_COL);
  gl.uniform1f(T.fogDen, FOG_DEN);
  gl.uniform3f(T.tint, 1.12, 1.05, 0.9);
  gl.uniform1i(T.tex, 0);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  for (const m of signMeshes) {
    gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
    gl.vertexAttribPointer(T.aPos, 3, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(T.aUV, 2, gl.FLOAT, false, 20, 12);
    gl.bindTexture(gl.TEXTURE_2D, m.tex);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  // Menschen
  gl.useProgram(progScene);
  gl.uniformMatrix4fv(S.proj, false, _proj);
  gl.uniformMatrix4fv(S.view, false, vp);
  gl.uniform1f(S.fogDen, FOG_DEN);
  gl.uniform1i(S.fogMode, 1);
  gl.uniform1f(S.alpha, 1);
  const _lt = [];
  for (const p of people) {
    const sway = p.kind === 'chat'
      ? Math.sin(t * 0.8 + p.phase) * 0.22 + p.chatA * 0.5
      : Math.sin(t * 0.5 + p.phase) * 0.12;
    const bob = Math.abs(Math.sin(t * 1.9 + p.phase)) * 0.012;
    const x = p.x + p.nx, z = p.z + p.nz;
    // nur nahe Menschen zeichnen
    const dz = z - player.z, dx2 = x - player.x;
    if (dx2 * dx2 + dz * dz > 2100) continue;
    const tint = tintAt(x, 1.1, z, _lt);
    gl.uniform3fv(S.tint, tint);
    setSceneModel(m4Model(x, bob, z, p.rot + sway));
    bindSceneAttribs(p.buf);
    gl.drawArrays(gl.TRIANGLES, 0, p.count);
  }

  // Beschwerden Angerempelter: Plakette über dem Kopf, zum Spieler gedreht
  gl.useProgram(progTex);
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform1i(T.tex, 0);
  for (const p of people) {
    if (p.complainUntil === undefined || nowT >= p.complainUntil) continue;
    const x = p.x + p.nx, z = p.z + p.nz;
    const dx2 = x - player.x, dz = z - player.z;
    if (dx2 * dx2 + dz * dz > 900) continue;
    const yaw = Math.atan2(player.x - x, player.z - z);
    const wob = Math.sin(nowT * 6 + p.phase) * 0.04;
    gl.uniformMatrix4fv(T.model, false, m4Model(x, p.height + 0.55 + wob, z, yaw));
    const m = complaintMeshes[p.complainIdx % complaintMeshes.length];
    gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
    gl.vertexAttribPointer(T.aPos, 3, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(T.aUV, 2, gl.FLOAT, false, 20, 12);
    gl.bindTexture(gl.TEXTURE_2D, m.tex);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
  gl.useProgram(progScene);

  // Sammelbares (leuchtet, dreht sich, schwebt)
  gl.uniform1i(S.fogMode, 2);
  for (const it of items) {
    if (it.taken) continue;
    const bob = Math.sin(t * 2 + it.phase) * 0.06 + 1.0;
    const c = it.type.col;
    gl.uniform3f(S.tint, c[0] * 1.7, c[1] * 1.7, c[2] * 1.7);
    const mesh = itemMeshes[it.type.key];
    setSceneModel(m4Model(it.x, bob, it.z, t * 1.4 + it.phase));
    bindSceneAttribs(mesh.buf);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  // Lagerfeuer (flackernd)
  const fl = 0.85 + Math.sin(t * 11) * 0.12 + Math.sin(t * 23.7) * 0.06;
  gl.uniform3f(S.tint, 2.4 * fl, 1.3 * fl, 0.5 * fl);
  setSceneModel(m4ModelS(0, 0.1, -74, 0, 0.9 + fl * 0.25));
  bindSceneAttribs(fireMesh.buf);
  gl.drawArrays(gl.TRIANGLES, 0, fireMesh.count);

  // ---- Halos (additiv) ----
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
  gl.depthMask(false);
  gl.uniform1f(S.fogDen, FOG_DEN * 0.25);
  gl.uniform1f(S.alpha, 0.33);
  setSceneModel(ident);
  bindSceneAttribs(vboHalo);
  gl.drawArrays(gl.TRIANGLES, 0, scene.h.length / 6);

  // Feuer-Halo & Item-Halos
  gl.uniform3f(S.tint, 1.2 * fl, 0.55 * fl, 0.2 * fl);
  setSceneModel(m4ModelS(0, 0.75, -74, 0, 0.9 + fl * 0.3));
  bindSceneAttribs(haloUnit.buf);
  gl.drawArrays(gl.TRIANGLES, 0, haloUnit.count);
  gl.uniform1f(S.alpha, 0.22);
  for (const it of items) {
    if (it.taken) continue;
    const bob = Math.sin(t * 2 + it.phase) * 0.06 + 1.0;
    const c = it.type.col;
    gl.uniform3f(S.tint, c[0], c[1], c[2]);
    setSceneModel(m4ModelS(it.x, bob + 0.06, it.z, 0, 0.42));
    gl.drawArrays(gl.TRIANGLES, 0, haloUnit.count);
  }

  // ---- Schnee & Sterne (Punkte) ----
  gl.useProgram(progPts);
  gl.uniformMatrix4fv(P.proj, false, _proj);
  gl.uniformMatrix4fv(P.view, false, vp);
  gl.uniform1f(P.scale, canvas.height / (2 * Math.tan(35 * Math.PI / 180)));
  gl.uniform3f(P.col, 0.85, 0.9, 1.0);
  gl.bindBuffer(gl.ARRAY_BUFFER, snow.buf);
  gl.vertexAttribPointer(P.aPos, 3, gl.FLOAT, false, 20, 0);
  gl.vertexAttribPointer(P.aData, 2, gl.FLOAT, false, 20, 12);
  gl.drawArrays(gl.POINTS, 0, SNOWN);

  gl.uniform3f(P.col, 0.9, 0.93, 1.0);
  gl.bindBuffer(gl.ARRAY_BUFFER, starBuf);
  gl.vertexAttribPointer(P.aPos, 3, gl.FLOAT, false, 20, 0);
  gl.vertexAttribPointer(P.aData, 2, gl.FLOAT, false, 20, 12);
  gl.drawArrays(gl.POINTS, 0, STAR_COUNT);

  gl.disable(gl.BLEND);
  gl.depthMask(true);
}

/* ================================================================
   HAUPTSCHLEIFE
   ================================================================ */

const urlParams = new URLSearchParams(location.search);
crowdCount = clamp(parseInt(urlParams.get('menschen'), 10) || 144, 20, 240);
buildCrowd(crowdCount);
placeItems();

if ((best !== null && isFinite(best)) || bestPts !== null) {
  const bl = el('best-line');
  const teile = [];
  if (bestPts !== null) teile.push('⭐ Punkte-Rekord: ' + bestPts);
  if (best !== null && isFinite(best)) teile.push('Bestzeit: ' + fmt(best));
  bl.textContent = teile.join(' · ');
  bl.classList.remove('hidden');
}

document.getElementById('game-wrap').appendChild(vignette);
document.getElementById('game-wrap').appendChild(warm);
gameWrap.appendChild(crash);

let lastT = 0, hudSec = -1;
function loop(ts) {
  requestAnimationFrame(loop);
  const t = ts / 1000;
  nowT = t;
  const dt = Math.min(0.05, t - lastT || 0.016);
  lastT = t;

  if (state === 'playing' && !paused) {
    time += dt;
    physics(dt);
    // HUD
    const sec = Math.floor(time);
    if (sec !== hudSec) { hudSec = sec; hudTime.textContent = fmt(time); }
    const prog = clamp(-player.z / -Z_ZIEL, 0, 1) * 100;
    progFill.style.width = prog + '%';
    progStar.style.left = prog + '%';
  }
  player.shake *= Math.exp(-6 * dt);

  updateSnow(dt, t, player.x, player.z);
  render(t);
}
resize();
requestAnimationFrame(loop);

})();
