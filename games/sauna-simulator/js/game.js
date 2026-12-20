/* ============================================================
   Sauna-Simulator – Türchen 23 des Adventskalenders 🧖🔥

   Super langweilig by design: Man sitzt 15 Minuten in der Sauna
   (assets/Sauna/sauna.glb) und tut NICHTS. 3D-Hans (aus Dancing Hans,
   games/dancing-hans/models/Hans_dance.glb) sitzt mit auf der oberen
   Bank und schwitzt. Wer länger als 16 Minuten bleibt, verbrennt.

   - Kein CDN, keine Abhängigkeiten: GLB-Parser + Mini-WebGL-Engine
     (aus games/dancing-hans übernommen), Modelle per fetch mit
     Base64-Fallback (js/models-b64.js) – läuft auch über file://.
   - Reine Spiellogik liegt in js/sauna-logic.js (UMD, Node-testbar).
   - Zeitraffer zum Testen: index.html?tempo=60 (1 s = 60 Spielsekunden)
   ============================================================ */
(function () {
"use strict";
const root = typeof self !== "undefined" ? self : globalThis;
const Core = root.HansCore;          // js/dance-core.js (../dancing-hans/js/dance-core.js)
const Logic = root.SaunaLogic;        // js/sauna-logic.js

const el = id => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const DEG = Math.PI / 180;

/* ---------------- Mat4: Projection / LookAt ---------------- */
function perspective(fovDeg, aspect, near, far) {
  const f = 1 / Math.tan(fovDeg * DEG / 2);
  const nf = 1 / (near - far);
  return [
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0
  ];
}
function lookAt(eye, ctr, up) {
  const z = norm3([eye[0]-ctr[0], eye[1]-ctr[1], eye[2]-ctr[2]]);
  const x = norm3(cross3(up, z));
  const y = cross3(z, x);
  return [
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -(x[0]*eye[0]+x[1]*eye[1]+x[2]*eye[2]),
    -(y[0]*eye[0]+y[1]*eye[1]+y[2]*eye[2]),
    -(z[0]*eye[0]+z[1]*eye[1]+z[2]*eye[2]),
    1
  ];
}
function norm3(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0]/l, v[1]/l, v[2]/l]; }
function cross3(a, b) { return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]; }

/* ---------------- Shader (uColor als vec4 – Glas hat Alpha) ---------------- */
const VS = `
attribute vec3 aPos; attribute vec3 aNrm;
uniform mat4 uProj, uView, uModel;
uniform float uPointSize;
varying vec3 vN; varying vec3 vWp;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWp = wp.xyz;
  vN = mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz) * aNrm;
  gl_Position = uProj * uView * wp;
  gl_PointSize = uPointSize;
}`;
const FS = `
precision mediump float;
varying vec3 vN; varying vec3 vWp;
uniform vec4 uColor;
uniform vec3 uCam, uFog;
uniform float uEmissive, uSpec, uShine;
uniform vec3 uLightPos[3];
uniform vec3 uLightColor[3];
void main() {
  vec3 n = normalize(vN);
  vec3 amb = uColor.rgb * (0.30 + 0.22 * max(n.y, 0.0)
    + 0.30 * max(dot(n, normalize(vec3(-0.2, 1.0, 0.3))), 0.0) * vec3(1.0, 0.85, 0.65));
  vec3 col = amb;
  vec3 V = normalize(uCam - vWp);
  for (int i = 0; i < 3; i++) {
    vec3 Ld = uLightPos[i] - vWp;
    float d = length(Ld);
    vec3 L = Ld / d;
    float att = 1.0 / (1.0 + 0.55 * d * d);
    float diff = max(dot(n, L), 0.0);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(n, H), 0.0), uShine) * uSpec;
    col += uLightColor[i] * att * (uColor.rgb * diff + vec3(spec));
  }
  col += uColor.rgb * uEmissive;
  float fog = 1.0 - exp(-0.018 * length(uCam - vWp));
  gl_FragColor = vec4(mix(col, uFog, fog), uColor.a);
}`;

/* ---------------- Mini-Renderer ---------------- */
function createRenderer(canvas) {
  const gl = canvas.getContext("webgl", { antialias: true }) ||
             canvas.getContext("experimental-webgl");
  if (!gl) return null;
  function sh(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw new Error("Shader: " + gl.getShaderInfoLog(s));
    return s;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
    throw new Error("Link: " + gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const U = {};
  ["uProj","uView","uModel","uColor","uCam","uFog","uEmissive","uSpec","uShine",
   "uPointSize","uLightPos","uLightColor"].forEach(n => { U[n] = gl.getUniformLocation(prog, n); });
  const aPos = gl.getAttribLocation(prog, "aPos");
  const aNrm = gl.getAttribLocation(prog, "aNrm");
  gl.enableVertexAttribArray(aPos);
  gl.enableVertexAttribArray(aNrm);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  function makeMesh(pos, nrm, idx, color, opts) {
    opts = opts || {};
    const m = {
      count: idx ? idx.length : pos.length / 3,
      mode: opts.mode === "points" ? gl.POINTS : (opts.mode != null ? opts.mode : gl.TRIANGLES),
      color: color || [0.8, 0.8, 0.8, 1],
      emissive: opts.emissive || 0,
      spec: opts.spec != null ? opts.spec : 0.25,
      shine: opts.shine != null ? opts.shine : 24,
      noDepthWrite: !!opts.noDepthWrite
    };
    m.posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, m.posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
    m.nrmBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, m.nrmBuf);
    gl.bufferData(gl.ARRAY_BUFFER, nrm || new Float32Array(pos.length).fill(1), gl.STATIC_DRAW);
    if (idx) {
      m.idxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.idxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    }
    return m;
  }
  function draw(mesh, model, cam, lights, pointSize) {
    gl.uniformMatrix4fv(U.uModel, false, model);
    gl.uniform4fv(U.uColor, mesh.color);
    gl.uniform1f(U.uEmissive, mesh.emissive);
    gl.uniform1f(U.uSpec, mesh.spec);
    gl.uniform1f(U.uShine, mesh.shine);
    gl.uniform1f(U.uPointSize, pointSize || 1);
    gl.uniform3fv(U.uCam, cam);
    gl.uniform3fv(U.uLightPos, lights.pos);
    gl.uniform3fv(U.uLightColor, lights.color);
    gl.depthMask(!mesh.noDepthWrite);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuf);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.nrmBuf);
    gl.vertexAttribPointer(aNrm, 3, gl.FLOAT, false, 0, 0);
    if (mesh.idxBuf) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idxBuf);
      gl.drawElements(mesh.mode, mesh.count, gl.UNSIGNED_SHORT, 0);
    } else {
      gl.drawArrays(mesh.mode, 0, mesh.count);
    }
    gl.depthMask(true);
  }
  function resize() {
    const dpr = Math.min(root.devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * dpr);
    const h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w; canvas.height = h;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  return { gl, makeMesh, draw, resize,
    setPV(proj, view, fog) {
      gl.useProgram(prog);
      gl.uniformMatrix4fv(U.uProj, false, proj);
      gl.uniformMatrix4fv(U.uView, false, view);
      gl.uniform3fv(U.uFog, fog);
    },
    clear(r, g, b) { gl.clearColor(r, g, b, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); }
  };
}

/* ---------------- Geometrie-Helfer ---------------- */
function sphereMesh(r, lat, lon, color, opts) {
  const pos = [], nrm = [], idx = [];
  for (let i = 0; i <= lat; i++) {
    const th = (i / lat) * Math.PI;
    for (let j = 0; j <= lon; j++) {
      const ph = (j / lon) * Math.PI * 2;
      const x = Math.sin(th) * Math.cos(ph), y = Math.cos(th), z = Math.sin(th) * Math.sin(ph);
      pos.push(x * r, y * r, z * r);
      nrm.push(x, y, z);
    }
  }
  for (let i = 0; i < lat; i++) for (let j = 0; j < lon; j++) {
    const a = i * (lon + 1) + j, b = a + lon + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint16Array(idx), color, opts };
}

/* ---------------- Modelle laden (fetch mit Base64-Fallback für file://) ---------------- */
async function loadBytes(httpPath, b64) {
  try {
    const res = await root.fetch(httpPath);
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.arrayBuffer();
  } catch (fetchErr) {
    if (!b64) throw fetchErr;
    const atobFn = root.atob || (typeof atob !== "undefined" ? atob : null);
    if (!atobFn) throw fetchErr;
    const bin = atobFn(b64);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8.buffer;
  }
}

/* Emissive-Stärke pro Primitive aus dem GLB-JSON (KHR_materials_emissive_strength) */
function emissiveMap(parsed) {
  const map = new Map(); // meshIdx -> [emissiveStrength pro Prim]
  (parsed.json.meshes || []).forEach((mesh, mi) => {
    map.set(mi, (mesh.primitives || []).map(p => {
      const m = p.material != null ? parsed.json.materials[p.material] : null;
      if (!m) return 0;
      let s = 1;
      const ext = m.extensions && m.extensions.KHR_materials_emissive_strength;
      if (ext && typeof ext.emissiveStrength === "number") s = ext.emissiveStrength;
      const f = m.emissiveFactor || [0, 0, 0];
      const lum = 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
      return lum > 0 ? s : 0;
    }));
  });
  return map;
}

/* ---------------- Sound (WebAudio, alles synthetisiert) ---------------- */
let actx = null, noiseBuf = null, rumbleGain = null, soundOn = true;
function ensureAudio() {
  if (!actx) {
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return false;
    actx = new AC();
    const len = Math.floor(actx.sampleRate * 1.2);
    noiseBuf = actx.createBuffer(1, len, actx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { // Brown-ish Noise für Ofen-Grundrauschen
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.2;
    }
  }
  if (actx.state === "suspended") actx.resume();
  return true;
}
function startRumble() {
  if (!ensureAudio() || rumbleGain) return;
  const src = actx.createBufferSource();
  src.buffer = noiseBuf; src.loop = true;
  const lp = actx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 320;
  rumbleGain = actx.createGain(); rumbleGain.gain.value = 0.05;
  src.connect(lp); lp.connect(rumbleGain); rumbleGain.connect(actx.destination);
  src.start();
}
function stopRumble() {
  if (rumbleGain) { try { rumbleGain.gain.value = 0; } catch (e) {} rumbleGain = null; }
}
function pop(t, freq, peak, dur) { // Ofen-Knistern
  const s = actx.createBufferSource(); s.buffer = noiseBuf;
  s.playbackRate.value = 1.5 + Math.random();
  const f = actx.createBiquadFilter(); f.type = "bandpass";
  f.frequency.value = freq; f.Q.value = 2.5;
  const g = actx.createGain();
  g.gain.setValueAtTime(peak, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(actx.destination);
  s.start(t); s.stop(t + dur + 0.05);
}
function hiss(t) { // leises Aufguss-Zischen
  const s = actx.createBufferSource(); s.buffer = noiseBuf;
  const f = actx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 5200;
  const g = actx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.06, t + 0.15);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
  s.connect(f); f.connect(g); g.connect(actx.destination);
  s.start(t); s.stop(t + 1);
}
function chime() { // 15 Minuten geschafft
  if (!ensureAudio()) return;
  const t = actx.currentTime;
  [[523.25, 0], [659.25, 0.18], [783.99, 0.36]].forEach(([f, dt]) => {
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = "sine"; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t + dt);
    g.gain.exponentialRampToValueAtTime(0.22, t + dt + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.9);
    o.connect(g); g.connect(actx.destination);
    o.start(t + dt); o.stop(t + dt + 1);
  });
}
function burnBuzz() { // Verbrannt: absteigender Sägezahn + Rauschen
  if (!ensureAudio()) return;
  const t = actx.currentTime;
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = "sawtooth";
  o.frequency.setValueAtTime(220, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 1.3);
  g.gain.setValueAtTime(0.25, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
  o.connect(g); g.connect(actx.destination);
  o.start(t); o.stop(t + 1.5);
  pop(t, 900, 0.3, 0.8);
  pop(t + 0.2, 500, 0.25, 0.9);
}

/* ---------------- Dampf (2D-Overlay) ---------------- */
const steam = { flakes: [], canvas: null, ctx: null };
function steamInit(canvas) {
  steam.canvas = canvas;
  steam.ctx = canvas.getContext("2d");
  steam.flakes = [];
}
function steamResize() {
  const c = steam.canvas;
  if (!c) return;
  const dpr = Math.min(root.devicePixelRatio || 1, 2);
  const w = Math.round(c.clientWidth * dpr);
  const h = Math.round(c.clientHeight * dpr);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
}
function steamTick(dt, heat) {
  const ctx = steam.ctx, c = steam.canvas;
  if (!ctx || !c || !c.width) return;
  // Spawn-Rate steigt mit der Temperatur
  const want = Math.round(8 + heat * 46);
  while (steam.flakes.length < want) {
    steam.flakes.push({
      x: 0.15 + Math.random() * 0.7,
      y: 1.05 + Math.random() * 0.1,
      r: 0.02 + Math.random() * 0.05,
      v: 0.05 + Math.random() * 0.09 + heat * 0.05,
      drift: Math.random() * Math.PI * 2,
      a: 0.05 + Math.random() * 0.12 + heat * 0.1
    });
  }
  if (steam.flakes.length > want) steam.flakes.length = want;
  ctx.clearRect(0, 0, c.width, c.height);
  for (const f of steam.flakes) {
    f.y -= f.v * dt;
    f.x += Math.sin(f.y * 9 + f.drift) * 0.0012;
    if (f.y < -0.12) { f.y = 1.08; f.x = 0.15 + Math.random() * 0.7; }
    ctx.beginPath();
    ctx.fillStyle = "rgba(255,250,240," + f.a.toFixed(3) + ")";
    ctx.arc(f.x * c.width, f.y * c.height, f.r * c.width, 0, Math.PI * 2);
    ctx.fill();
  }
}

/* ---------------- Zustand ---------------- */
const LS_KEY = "sauna-simulator-v1";
const state = {
  running: false,      // Timer läuft
  over: false,         // Runde vorbei (win/burned)
  t: 0,                // Saunazeit in Spielsekunden
  tempo: 1,
  wins: 0, burns: 0,
  lastStatusIdx: -1,
  flashMsg: null, flashUntil: 0
};
function save() {
  try {
    root.localStorage.setItem(LS_KEY, JSON.stringify({ wins: state.wins, burns: state.burns, sound: soundOn }));
  } catch (e) { /* egal */ }
}
function load() {
  try {
    const raw = root.localStorage.getItem(LS_KEY);
    if (!raw) return;
    const d = JSON.parse(raw);
    if (typeof d.wins === "number") state.wins = d.wins;
    if (typeof d.burns === "number") state.burns = d.burns;
    if (typeof d.sound === "boolean") soundOn = d.sound;
  } catch (e) { /* egal */ }
}

/* ---------------- Hauptprogramm ---------------- */
async function boot() {
  load();
  state.tempo = Logic.tempoFromSearch(root.location ? root.location.search : "");

  const canvas = el("gl");
  const renderer = createRenderer(canvas);
  const loading = el("stage-loading");
  if (!renderer) {
    loading.textContent = "😢 WebGL wird nicht unterstützt – die Sauna bleibt hier kalt.";
    return;
  }

  /* Modelle laden */
  const [saunaBuf, hansBuf] = await Promise.all([
    loadBytes("../../assets/Sauna/sauna.glb", root.SAUNA_GLB_B64),
    loadBytes("../dancing-hans/models/Hans_dance.glb", root.HANS_GLB_B64)
  ]);
  const saunaParsed = Core.parseGLB(saunaBuf);
  const saunaTree = Core.buildTree(saunaParsed);
  const hansParsed = Core.parseGLB(hansBuf);
  const hansTree = Core.buildTree(hansParsed);
  saunaTree.updateAll();
  hansTree.updateAll();

  const emMap = emissiveMap(saunaParsed);

  /* Draw-Items: Sauna (Glas extra, wird zuletzt gezeichnet) */
  const saunaItems = [], glassItems = [];
  for (const node of saunaTree.nodes) {
    if (node.mesh == null) continue;
    const ems = emMap.get(node.mesh) || [];
    for (let pi = 0; pi < saunaParsed.meshes[node.mesh].length; pi++) {
      const prim = saunaParsed.meshes[node.mesh][pi];
      const isGlass = node.name === "glass";
      const mesh = renderer.makeMesh(prim.pos, prim.nrm, prim.idx, prim.color, {
        spec: 0.15 + prim.metallic * 0.75,
        shine: 6 + Math.pow(1 - prim.roughness, 2) * 90,
        emissive: ems[pi] || 0,
        noDepthWrite: isGlass
      });
      const item = { mesh, node, baseEmissive: ems[pi] || 0 };
      (isGlass ? glassItems : saunaItems).push(item);
    }
  }
  // Ofen-Fenster merken fürs Flackern
  const fireItem = saunaItems.find(it => it.node.name === "stove_window") || null;

  /* Draw-Items: Hans */
  const hansItems = [];
  for (const node of hansTree.nodes) {
    if (node.mesh == null) continue;
    for (const prim of hansParsed.meshes[node.mesh]) {
      const mesh = renderer.makeMesh(prim.pos, prim.nrm, prim.idx, prim.color, {
        spec: 0.15 + prim.metallic * 0.75,
        shine: 6 + Math.pow(1 - prim.roughness, 2) * 90
      });
      hansItems.push({ mesh, node, baseColor: prim.color.slice() });
    }
  }

  /* Glow-Kugel um die Lampe + ums Ofenfeuer */
  const glowGeo = sphereMesh(1, 10, 14, [1, 0.8, 0.5], { emissive: 0.9, spec: 0, shine: 1 });
  const lampGlow = renderer.makeMesh(glowGeo.pos, glowGeo.nrm, glowGeo.idx, [1, 0.8, 0.5, 0.18], { emissive: 0.9, noDepthWrite: true });
  const fireGlow = renderer.makeMesh(glowGeo.pos, glowGeo.nrm, glowGeo.idx, [1, 0.4, 0.1, 0.30], { emissive: 1.2, noDepthWrite: true });

  loading.classList.add("hidden");
  steamInit(el("steam"));

  /* ---------- Hans: Sitzpose ---------- */
  const HANS_POS = { x: -0.25, y: 0.12, z: 0.98, ryDeg: 90 }; // obere Bank, Blick Richtung Glastür (-Z)
  function applySitPose(t) {
    const b = Logic.breath(t);
    for (const j of Core.JOINTS) {
      const n = hansTree.byName[j];
      if (!n) continue;
      const e = Logic.SIT_POSE[j] || [0, 0, 0];
      let rx = e[0], rz = e[2];
      if (j === "ShPivotL" || j === "ShPivotR") rz = e[2] + b.shZ;
      if (j === "NeckPivot") rx = e[0] + b.neckX;
      n.q = Core.quatFromEulerDeg(rx, e[1], rz);
    }
    const rootN = hansTree.byName[Core.ROOT];
    if (rootN) {
      rootN.t = [HANS_POS.x, HANS_POS.y + b.ty, HANS_POS.z];
      rootN.q = Core.quatFromEulerDeg(0, HANS_POS.ryDeg, 0);
    }
    hansTree.updateAll();
  }

  /* ---------- Kamera: fester Standpunkt in der Sauna, Ziehen = Umschauen ---------- */
  const cam = {
    eye: [0.55, 1.55, -0.72],
    baseYaw: Math.atan2(-0.25 - 0.55, 0.98 - -0.72), // Blick auf Hans
    basePitch: Math.atan2(1.05 - 1.55, Math.hypot(-0.25 - 0.55, 0.98 + 0.72)),
    yaw: 0, pitch: 0, dragging: false, px: 0, py: 0, auto: true
  };
  cam.yaw = cam.baseYaw; cam.pitch = cam.basePitch;
  canvas.addEventListener("pointerdown", (e) => {
    cam.dragging = true; cam.px = e.clientX; cam.py = e.clientY; cam.auto = false;
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!cam.dragging) return;
    cam.yaw = clamp(cam.yaw - (e.clientX - cam.px) * 0.006, cam.baseYaw - 1.0, cam.baseYaw + 1.0);
    cam.pitch = clamp(cam.pitch + (e.clientY - cam.py) * 0.005, cam.basePitch - 0.55, cam.basePitch + 0.55);
    cam.px = e.clientX; cam.py = e.clientY;
  });
  canvas.addEventListener("pointerup", () => { cam.dragging = false; });
  root.addEventListener("resize", () => { renderer.resize(); steamResize(); });

  /* ---------- UI ---------- */
  const btnDoor = el("btn-door");
  function syncSoundBtn() { el("btn-sound").textContent = soundOn ? "🔊" : "🔇"; }
  function syncDoor() {
    const st = Logic.stateAt(state.t);
    btnDoor.classList.toggle("pulse", st === "done" && !state.over);
    btnDoor.textContent = st === "done" ? "🚪 Raus! Geschafft!" : "🚪 Raus aus der Sauna";
  }
  function flash(msg) {
    state.flashMsg = msg;
    state.flashUntil = state.t + 4;
    el("hud-status").textContent = msg;
  }
  function onDoor() {
    if (!state.running || state.over) return;
    const a = Logic.doorAction(state.t);
    if (a.kind === "win") return endRound(true);
    flash(a.message); // early oder burned (burned macht endRound eh gleich)
  }
  function endRound(won) {
    state.over = true;
    state.running = false;
    stopRumble();
    if (won) {
      state.wins++;
      chime();
      el("win-text").innerHTML =
        "Du hast brav <strong>15:00</strong> geschwitzt und <strong>nichts getan</strong>. " +
        "Hans ist stolz auf dich." +
        (state.wins + state.burns > 1 ? " (Gänge bisher: " + state.wins + " gewonnen, " + state.burns + " verbrannt)" : "") +
        " 🧖";
      el("ovl-win").classList.remove("hidden");
    } else {
      state.burns++;
      burnBuzz();
      el("burn-text").innerHTML =
        "Du bist länger als <strong>16:00</strong> in der " + Math.round(Logic.temperature(state.t)) +
        "&nbsp;°C heißen Sauna geblieben. Hans auch. Alle beide. 🔥" +
        (state.wins + state.burns > 1 ? " (Gänge bisher: " + state.wins + " gewonnen, " + state.burns + " verbrannt)" : "");
      el("ovl-burn").classList.remove("hidden");
    }
    save();
    syncDoor();
  }
  function reset() {
    state.t = 0; state.over = false; state.running = true; state.lastStatusIdx = -1;
    el("ovl-win").classList.add("hidden");
    el("ovl-burn").classList.add("hidden");
    startRumble();
    syncDoor();
  }
  el("btn-start").addEventListener("click", () => {
    el("ovl-title").classList.add("hidden");
    state.running = true;
    if (soundOn) startRumble();
    syncSoundBtn();
    syncDoor();
  });
  el("btn-door").addEventListener("click", onDoor);
  el("btn-win-again").addEventListener("click", reset);
  el("btn-burn-again").addEventListener("click", reset);
  el("btn-sound").addEventListener("click", () => {
    soundOn = !soundOn;
    if (soundOn && state.running) startRumble(); else stopRumble();
    syncSoundBtn(); save();
  });
  syncSoundBtn();

  /* ---------- HUD ---------- */
  function updateHud() {
    el("hud-time").textContent = Logic.formatTime(state.t);
    const pct = clamp(state.t / Logic.SIT_SECONDS, 0, 1) * 100;
    el("hud-progress-fill").style.width = pct + "%";
    const T = Logic.temperature(state.t);
    el("thermo-fill").style.height = clamp((T - 60) / 0.8, 5, 100) + "%";
    el("thermo-label").textContent = Math.round(T) + " °C";
    el("heat-vignette").style.opacity = (Math.pow(Logic.heatFactor(state.t), 2) * 0.85).toFixed(3);
    const idx = Math.floor(state.t / 7) % Logic.BORING_LINES.length;
    if (idx !== state.lastStatusIdx && state.t >= state.flashUntil) {
      state.lastStatusIdx = idx;
      el("hud-status").textContent = Logic.boringLine(state.t);
    }
    if (state.flashMsg && state.t < state.flashUntil) {
      el("hud-status").textContent = state.flashMsg;
    }
    syncDoor();
  }

  /* ---------- Hauptschleife ---------- */
  let last = root.performance.now();
  let hissAt = 6;
  function frame(now) {
    root.requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1;
    if (dt < 0) dt = 0;

    if (state.running && !state.over) {
      state.t += dt * state.tempo;
      if (Logic.stateAt(state.t) === "burned") endRound(false);
    }

    applySitPose(state.t);

    // Kamera: leichter Auto-Schwenk, bis der Nutzer zieht
    if (cam.auto && !cam.dragging) cam.yaw = cam.baseYaw + Math.sin(now * 0.00021) * 0.10;
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const dir = [cp * Math.sin(cam.yaw), sp, cp * Math.cos(cam.yaw)];
    const eye = cam.eye;
    const target = [eye[0] + dir[0], eye[1] + dir[1], eye[2] + dir[2]];
    const proj = perspective(55, canvas.width / Math.max(1, canvas.height), 0.05, 30);
    const view = lookAt(eye, target, [0, 1, 0]);

    // Lichter: warme Lampe, flackerndes Ofenfeuer, kühles Mondlicht durchs Glas
    const tSec = now / 1000;
    const flick = 0.75 + 0.25 * Math.sin(tSec * 11.3) * Math.sin(tSec * 5.7) + Math.sin(tSec * 23.7) * 0.08;
    const lightPos = new Float32Array([
      0.0, 2.02, -0.35,          // Lampe
      0.85, 0.50, 0.45,           // Ofenfeuer
      0.0, 1.5, -1.05             // Glas/Mond
    ]);
    const lightCol = new Float32Array([
      1.15, 0.82, 0.48,           // warm
      1.1 * flick, 0.42 * flick, 0.10 * flick, // Feuer
      0.16, 0.22, 0.32            // kühl
    ]);
    const lights = { pos: lightPos, color: lightCol };

    renderer.resize();
    renderer.setPV(proj, view, [0.10, 0.065, 0.04]);
    renderer.clear(0.10, 0.065, 0.04);

    for (const it of saunaItems) {
      if (it === fireItem) it.mesh.emissive = it.baseEmissive * (0.8 + 0.5 * flick);
      renderer.draw(it.mesh, it.node.world, eye, lights, 1);
    }
    // Hans (rötet mit der Hitze)
    const heat = Logic.heatFactor(state.t);
    const burned = Logic.stateAt(state.t) === "burned";
    for (const it of hansItems) {
      const c = it.baseColor;
      if (burned) {
        it.mesh.color = [c[0]*0.25+0.03, c[1]*0.12, c[2]*0.10, c[3]]; // verkohlt
      } else if (heat > 0) {
        it.mesh.color = [
          c[0] + (1.0 - c[0]) * heat * 0.75,
          c[1] + (0.18 - c[1]) * heat,
          c[2] + (0.08 - c[2]) * heat,
          c[3]
        ];
      } else {
        it.mesh.color = c;
      }
      renderer.draw(it.mesh, it.node.world, eye, lights, 1);
    }
    // Glas zuletzt (Alpha-Blending)
    for (const it of glassItems) renderer.draw(it.mesh, it.node.world, eye, lights, 1);
    // Glows
    renderer.draw(lampGlow, Core.m4.trs([0, 2.05, -0.35], null, [0.16, 0.16, 0.16]), eye, lights, 1);
    renderer.draw(fireGlow, Core.m4.trs([0.85, 0.42, 0.56], null, [0.30 * (0.8 + 0.4 * flick), 0.30 * (0.8 + 0.4 * flick), 0.30 * (0.8 + 0.4 * flick)]), eye, lights, 1);

    // Ofen-Knistern + gelegentliches Zischen
    if (soundOn && actx && state.running && !state.over) {
      const tA = actx.currentTime;
      if (Math.random() < dt * 7) pop(tA, 500 + Math.random() * 1400, 0.05 + Math.random() * 0.07, 0.05 + Math.random() * 0.06);
      if (state.t > hissAt) { hiss(tA); hissAt = state.t + 7 + Math.random() * 9; }
    }

    updateHud();
    steamResize();
    steamTick(dt, heat);
  }
  root.requestAnimationFrame(frame);

  root.SAUNA_SIM = { state, Logic, Core, hansTree, saunaTree, applySitPose, endRound, reset };
}

if (typeof document !== "undefined") {
  boot().catch(err => {
    const l = document.getElementById("stage-loading");
    if (l) l.textContent = "😢 Laden fehlgeschlagen (" + (err && err.message ? err.message : err) + ") – bitte Seite neu laden (Strg+F5). Details siehe Konsole (F12).";
    console.error(err);
  });
}
})();
