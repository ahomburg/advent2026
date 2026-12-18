/* ============================================================
   Dancing Hans – Hans' Tanzfläche 💃🕺
   Türchen 20 des Adventskalenders.

   - Lädt models/Hans_dance.glb (in sculta gebaut, Pivot-Hierarchie
     aus animate_glb.js) mit einem minimalen GLB-Parser – kein CDN,
     keine Abhängigkeiten, eigene Mini-WebGL-Engine.
   - 9 Moves (Keyframes auf den Pivot-Nodes) können in beliebiger
     Reihenfolge an die Tanzfolge angehängt werden; Hans tanzt die
     Folge endlos im Loop (jeder Move startet/endet in Neutralpose).
   - 3D-Bühne: Tanzfläche, Discolichter, Discokugel, Schneefall.
   - Beat: WebAudio-Kick/Hihat im Tempo (abschaltbar).
   ============================================================ */
(function () {
"use strict";
const root = typeof self !== "undefined" ? self : globalThis;
const Core = (typeof module !== "undefined" && module.exports)
  ? require("./dance-core.js")
  : root.HansCore;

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

/* ---------------- Shader ---------------- */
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
uniform vec3 uColor, uCam, uFog;
uniform float uEmissive, uSpec, uShine;
uniform vec3 uLightPos[3];
uniform vec3 uLightColor[3];
void main() {
  vec3 n = normalize(vN);
  vec3 amb = uColor * (0.34 + 0.20 * max(n.y, 0.0)
    + 0.28 * max(dot(n, normalize(vec3(-0.3, 1.0, -0.25))), 0.0) * vec3(0.8, 0.85, 1.0));
  vec3 col = amb;
  vec3 V = normalize(uCam - vWp);
  for (int i = 0; i < 3; i++) {
    vec3 Ld = uLightPos[i] - vWp;
    float d = length(Ld);
    vec3 L = Ld / d;
    float att = 1.0 / (1.0 + 0.42 * d * d);
    float diff = max(dot(n, L), 0.0);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(n, H), 0.0), uShine) * uSpec;
    col += uLightColor[i] * att * (uColor * diff + vec3(spec));
  }
  col += uColor * uEmissive;
  float fog = 1.0 - exp(-0.045 * length(uCam - vWp));
  gl_FragColor = vec4(mix(col, uFog, fog), 1.0);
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
      alpha: opts.alpha != null ? opts.alpha : 1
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
    gl.uniform3fv(U.uColor, mesh.color);
    gl.uniform1f(U.uEmissive, mesh.emissive);
    gl.uniform1f(U.uSpec, mesh.spec);
    gl.uniform1f(U.uShine, mesh.shine);
    gl.uniform1f(U.uPointSize, pointSize || 1);
    gl.uniform3fv(U.uCam, cam);
    gl.uniform3fv(U.uLightPos, lights.pos);
    gl.uniform3fv(U.uLightColor, lights.color);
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
  return { gl, prog, U, makeMesh, draw, resize,
    setPV(proj, view, fog) {
      gl.useProgram(prog);
      gl.uniformMatrix4fv(U.uProj, false, proj);
      gl.uniformMatrix4fv(U.uView, false, view);
      gl.uniform3fv(U.uFog, fog);
    },
    clear(r, g, b) { gl.clearColor(r, g, b, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); }
  };
}

/* ---------------- Procedurale Geometrie ---------------- */
function discMesh(r, seg, y, color, opts) {
  const pos = [0, y, 0], nrm = [0, 1, 0], idx = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
    nrm.push(0, 1, 0);
  }
  for (let i = 1; i <= seg; i++) idx.push(0, i, i === seg ? 1 : i + 1);
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint16Array(idx), color, opts };
}
function ringMesh(r0, r1, seg, y, color, opts) {
  const pos = [], nrm = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    pos.push(Math.cos(a) * r0, y, Math.sin(a) * r0);
    pos.push(Math.cos(a) * r1, y, Math.sin(a) * r1);
    nrm.push(0, 1, 0, 0, 1, 0);
  }
  for (let i = 0; i < seg; i++) {
    const k = i * 2;
    idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint16Array(idx), color, opts };
}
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
function pointsMesh(pts, color, opts) {
  const pos = [], nrm = [];
  for (const p of pts) { pos.push(p[0], p[1], p[2]); nrm.push(0, 1, 0); }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: null, color, opts };
}

/* ---------------- Zustand ---------------- */
const LS_KEY = "dancing-hans-v1";
const state = {
  seq: Core.DEFAULT_SEQUENCE.slice(),
  playing: false,
  animTime: 0,
  speedPct: 100,
  sound: true,
  lastMoveId: null,
  loopShown: -1
};
function save() {
  try {
    root.localStorage.setItem(LS_KEY, JSON.stringify({
      seq: state.seq, speedPct: state.speedPct, sound: state.sound
    }));
  } catch (e) { /* lokal nicht verfügbar – egal */ }
}
function load() {
  try {
    const raw = root.localStorage.getItem(LS_KEY);
    if (!raw) return;
    const d = JSON.parse(raw);
    if (Array.isArray(d.seq) && d.seq.every(id => Core.MOVE_BY_ID[id])) state.seq = d.seq;
    if (typeof d.speedPct === "number") state.speedPct = clamp(d.speedPct, 50, 200);
    if (typeof d.sound === "boolean") state.sound = d.sound;
  } catch (e) { /* egal */ }
}
const speed = () => state.speedPct / 100;

/* ---------------- UI ---------------- */
function addMove(id) {
  if (!Core.MOVE_BY_ID[id]) return;
  state.seq.push(id);
  renderSeq();
  save();
}
function removeAt(i) {
  if (i < 0 || i >= state.seq.length) return;
  state.seq.splice(i, 1);
  renderSeq();
  save();
}
function clearSeq() {
  state.seq = [];
  state.playing = false;
  state.animTime = 0;
  state.lastMoveId = null;
  syncPlayBtn();
  renderSeq();
  save();
}
function randomize() {
  state.seq = Core.randomSequence(null, 4, 8);
  state.animTime = 0;
  state.lastMoveId = null;
  if (!state.playing) { state.playing = true; syncPlayBtn(); }
  renderSeq();
  save();
}
function setPlaying(p) {
  state.playing = p;
  if (p) startBeat(); else stopBeat();
  syncPlayBtn();
}

function buildMoves() {
  const wrap = el("moves");
  wrap.innerHTML = "";
  for (const m of Core.MOVES) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "move-btn";
    b.title = m.name + " zur Folge hinzufügen (Taste " + m.taste + ")";
    b.innerHTML = '<span class="move-emoji">' + m.emoji + '</span>' +
                  '<span class="move-name">' + m.name + '</span>' +
                  '<span class="move-key">' + m.taste + '</span>';
    b.addEventListener("click", () => addMove(m.id));
    wrap.appendChild(b);
  }
}
function renderSeq() {
  const wrap = el("seq");
  wrap.innerHTML = "";
  const empty = el("seq-empty");
  if (!state.seq.length) {
    wrap.appendChild(empty);
    empty.style.display = "";
  } else {
    state.seq.forEach((id, i) => {
      const m = Core.MOVE_BY_ID[id];
      const c = document.createElement("button");
      c.type = "button";
      c.className = "seq-chip";
      c.dataset.idx = i;
      c.title = m.name + " – Klick entfernt ihn aus der Folge";
      c.innerHTML = '<span class="seq-num">' + (i + 1) + '</span>' + m.emoji + " " + m.name + " ✖";
      c.addEventListener("click", () => removeAt(i));
      wrap.appendChild(c);
    });
  }
  el("seq-count").textContent = state.seq.length + (state.seq.length === 1 ? " Move" : " Moves");
}
function syncPlayBtn() {
  el("btn-play").textContent = state.playing ? "⏸ Pause" : "▶ Tanzen!";
}
function syncSoundBtn() {
  el("btn-sound").textContent = state.sound ? "🔊 Beat an" : "🔇 Beat aus";
}
function bindUI() {
  el("btn-play").addEventListener("click", () => setPlaying(!state.playing));
  el("btn-stop").addEventListener("click", () => {
    state.playing = false; state.animTime = 0; state.lastMoveId = null;
    stopBeat(); syncPlayBtn();
  });
  el("btn-clear").addEventListener("click", clearSeq);
  el("btn-random").addEventListener("click", randomize);
  el("btn-sound").addEventListener("click", () => {
    state.sound = !state.sound;
    if (state.sound && state.playing) startBeat(); else stopBeat();
    syncSoundBtn(); save();
  });
  const sp = el("speed");
  sp.value = state.speedPct;
  el("speed-wert").textContent = state.speedPct;
  sp.addEventListener("input", () => {
    state.speedPct = +sp.value;
    el("speed-wert").textContent = sp.value;
    save();
  });
  root.addEventListener("keydown", (e) => {
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    const m = Core.MOVES.find(m => m.taste === e.key);
    if (m) { addMove(m.id); e.preventDefault(); return; }
    if (e.key === " ") { setPlaying(!state.playing); e.preventDefault(); }
    else if (e.key === "Backspace") { removeAt(state.seq.length - 1); e.preventDefault(); }
  });
}

/* ---------------- Beat (WebAudio) ----------------
   16-Step-Disco-Groove über 2 Takte (32 Steps), alles live synthetisiert:
   Kick (four-on-the-floor + Syncopation), Snare auf 2 & 4, geschlossene +
   offene Hats, Bassline (A/F, Oktavsprünge), leichter Swing auf den
   ungeraden 16teln. Beim Move-Wechsel gibt's einen Crash. */
let actx = null, beatTimer = null, nextStep = 0, stepCount = 0, noiseBuf = null;
const STEPS = 32;
const KICK  = [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0.8,0,
               1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0.8,0];
const SNARE = [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0.5,
               0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0.5];
const HAT   = [0.9,0,0.5,0, 0.9,0,0.5,0, 0.9,0,0.5,0, 0.9,0,0.5,0,
               0.9,0,0.5,0, 0.9,0,0.5,0, 0.9,0,0.5,0, 0.9,0,0.5,0];
const OHAT  = [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0,
               0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0];
const BASS  = [55,0,55,0, 110,0,55,0, 55,0,55,0, 110,0,110,0,
               43.65,0,43.65,0, 87.31,0,43.65,0, 43.65,0,43.65,0, 87.31,0,87.31,0];
const SWING = 0.35; // Anteil eines 16tels, um den ungerade Steps nach hinten rutschen

function ensureAudio() {
  if (!actx) {
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return false;
    actx = new AC();
    const len = Math.floor(actx.sampleRate * 0.6);
    noiseBuf = actx.createBuffer(1, len, actx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  if (actx.state === "suspended") actx.resume();
  return true;
}
function noise(t, filterType, freq, peak, dur, q) {
  const s = actx.createBufferSource(); s.buffer = noiseBuf;
  s.playbackRate.value = 0.9 + Math.random() * 0.2;
  const f = actx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q || 1;
  const g = actx.createGain();
  g.gain.setValueAtTime(peak, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(actx.destination);
  s.start(t); s.stop(t + dur + 0.05);
}
function kick(t, v) {
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(150, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.11);
  g.gain.setValueAtTime(0.6 * v, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
  o.connect(g); g.connect(actx.destination);
  o.start(t); o.stop(t + 0.2);
}
function snare(t, v) {
  noise(t, "bandpass", 1800, 0.32 * v, 0.13, 0.8);
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = "triangle"; o.frequency.value = 190;
  g.gain.setValueAtTime(0.22 * v, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
  o.connect(g); g.connect(actx.destination);
  o.start(t); o.stop(t + 0.1);
}
function hat(t, v, open) {
  noise(t, "highpass", 7500, (open ? 0.17 : 0.11) * v, open ? 0.22 : 0.045);
}
function bass(t, freq, dur) {
  const o = actx.createOscillator(), g = actx.createGain(), lp = actx.createBiquadFilter();
  o.type = "sawtooth"; o.frequency.value = freq;
  lp.type = "lowpass"; lp.frequency.setValueAtTime(900, t);
  lp.frequency.exponentialRampToValueAtTime(220, t + dur);
  g.gain.setValueAtTime(0.24, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(lp); lp.connect(g); g.connect(actx.destination);
  o.start(t); o.stop(t + dur + 0.05);
}
function crash(t) {
  noise(t, "bandpass", 4200, 0.22, 0.9, 0.6);
  noise(t, "highpass", 8000, 0.12, 0.5);
}
function playStep(step, t) {
  if (KICK[step]) kick(t, KICK[step]);
  if (SNARE[step]) snare(t, SNARE[step]);
  if (HAT[step]) hat(t, HAT[step], false);
  if (OHAT[step]) hat(t, OHAT[step], true);
  if (BASS[step]) bass(t, BASS[step], 0.125 / speed() * 1.9);
}
function startBeat() {
  if (!state.sound || !ensureAudio()) return;
  stopBeat();
  nextStep = actx.currentTime + 0.06;
  stepCount = 0;
  beatTimer = setInterval(() => {
    const sd = 0.125 / speed(); // 16tel-Schrittweite (0.5 s pro Beat / 4)
    while (nextStep < actx.currentTime + 0.3) {
      const t = nextStep + (stepCount % 2 ? SWING * sd : 0);
      playStep(stepCount % STEPS, t);
      nextStep += sd;
      stepCount++;
    }
  }, 80);
}
function stopBeat() {
  if (beatTimer) { clearInterval(beatTimer); beatTimer = null; }
}

/* ---------------- Schneefall (2D-Overlay) ---------------- */
const snow = { flakes: [], canvas: null, ctx: null };
function snowInit(canvas) {
  snow.canvas = canvas;
  snow.ctx = canvas.getContext("2d");
  snow.flakes = [];
  for (let i = 0; i < 90; i++) {
    snow.flakes.push({
      x: Math.random(), y: Math.random(),
      r: 0.8 + Math.random() * 2.2,
      v: 0.02 + Math.random() * 0.05,
      ph: Math.random() * Math.PI * 2
    });
  }
}
function snowResize() {
  const c = snow.canvas;
  if (!c) return;
  const dpr = Math.min(root.devicePixelRatio || 1, 2);
  const w = Math.round(c.clientWidth * dpr);
  const h = Math.round(c.clientHeight * dpr);
  if (c.width !== w || c.height !== h) { // nur bei Änderung – sonst wird das Canvas geleert
    c.width = w; c.height = h;
  }
}
function snowTick(dt, t) {
  const ctx = snow.ctx, c = snow.canvas;
  if (!ctx || !c || !c.width) return;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  for (const f of snow.flakes) {
    f.y += f.v * dt;
    f.x += Math.sin(t * 0.001 + f.ph) * 0.0006;
    if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
    ctx.beginPath();
    ctx.arc(f.x * c.width, f.y * c.height, f.r * (c.width / 700), 0, Math.PI * 2);
    ctx.fill();
  }
}

/* ---------------- Hauptprogramm ---------------- */
async function loadModelBytes() {
  try {
    const res = await root.fetch("models/Hans_dance.glb");
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.arrayBuffer();
  } catch (fetchErr) {
    const b64 = root.HANS_GLB_B64;
    if (!b64) throw fetchErr;
    const atobFn = root.atob || (typeof atob !== "undefined" ? atob : null);
    if (!atobFn) throw fetchErr;
    const bin = atobFn(b64);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }
}

async function boot() {
  load();
  const canvas = el("gl");
  const renderer = createRenderer(canvas);
  const loading = el("stage-loading");
  if (!renderer) {
    loading.textContent = "😢 WebGL wird nicht unterstützt – Hans kann hier nicht tanzen.";
    return;
  }
  const { gl } = renderer;

  // Modell laden: erst per fetch (wenn über HTTP served), sonst das
  // eingebettete Base64-Modell (js/hans-model.js) – das funktioniert auch
  // über file:// (Doppelklick auf index.html), wo fetch() blockiert wird.
  const buf = await loadModelBytes();
  const parsed = Core.parseGLB(buf);
  const tree = Core.buildTree(parsed);

  // Draw-Items: Modell
  const items = [];
  for (const node of tree.nodes) {
    if (node.mesh == null) continue;
    for (const prim of parsed.meshes[node.mesh]) {
      const mesh = renderer.makeMesh(prim.pos, prim.nrm, prim.idx, prim.color, {
        spec: 0.15 + prim.metallic * 0.75,
        shine: 6 + Math.pow(1 - prim.roughness, 2) * 90
      });
      items.push({ mesh, node });
    }
  }

  // Bühne
  const I = Core.m4.ident();
  const stage = [];
  const mk = (geo) => renderer.makeMesh(geo.pos, geo.nrm, geo.idx, geo.color, geo.opts);
  stage.push({ mesh: mk(discMesh(2.6, 56, 0, [0.13, 0.11, 0.24], { spec: 0.5, shine: 60 })), model: I });
  stage.push({ mesh: mk(ringMesh(2.6, 2.8, 56, 0.005, [0.2, 0.9, 1.0], { emissive: 0.9, spec: 0.8, shine: 90 })), model: I });
  stage.push({ mesh: mk(discMesh(1.5, 48, 0.004, [0.45, 0.2, 0.75], { emissive: 0.35, spec: 0.6, shine: 70 })), model: I });
  const ball = mk(sphereMesh(0.24, 10, 14, [0.9, 0.95, 1.0], { emissive: 1.0, spec: 1, shine: 120 }));
  stage.push({ mesh: ball, model: Core.m4.trs([0, 3.0, 0], null, null) });
  // Sterne
  const starPts = [];
  let seed = 42;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 120; i++) {
    const th = rnd() * Math.PI * 2, ph = Math.acos(1 - rnd() * 0.9);
    const r = 9 + rnd() * 3;
    starPts.push([Math.sin(ph) * Math.cos(th) * r, Math.cos(ph) * r + 1, Math.sin(ph) * Math.sin(th) * r]);
  }
  const stars = mk(pointsMesh(starPts, [1, 1, 1], { emissive: 1.2, mode: "points" }));
  stage.push({ mesh: stars, model: I, points: true });

  // Discolicht-Kugeln (Positionen werden pro Frame gesetzt)
  const orbGeo = sphereMesh(0.09, 8, 10, [1, 1, 1], { emissive: 1.4 });
  const orbMeshes = [0, 1, 2].map(() =>
    renderer.makeMesh(orbGeo.pos, orbGeo.nrm, orbGeo.idx, [1, 1, 1], orbGeo.opts));
  const LIGHT_COLORS = [
    [1.0, 0.30, 0.65],
    [0.25, 0.75, 1.0],
    [1.0, 0.85, 0.30]
  ];

  loading.classList.add("hidden");

  // UI
  buildMoves();
  renderSeq();
  syncPlayBtn();
  syncSoundBtn();
  bindUI();
  snowInit(el("snow"));

  // Kamera
  const cam = { yaw: 0.7, pitch: 0.34, dist: 3.6, target: [0, 0.92, 0], dragging: false, px: 0, py: 0, auto: true };
  canvas.addEventListener("pointerdown", (e) => {
    cam.dragging = true; cam.px = e.clientX; cam.py = e.clientY; cam.auto = false;
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!cam.dragging) return;
    cam.yaw -= (e.clientX - cam.px) * 0.008;
    cam.pitch = clamp(cam.pitch + (e.clientY - cam.py) * 0.006, 0.08, 1.2);
    cam.px = e.clientX; cam.py = e.clientY;
  });
  canvas.addEventListener("pointerup", () => { cam.dragging = false; });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    cam.dist = clamp(cam.dist * (e.deltaY > 0 ? 1.1 : 0.9), 2.0, 7);
  }, { passive: false });
  root.addEventListener("resize", () => { renderer.resize(); snowResize(); });

  function applyPose(pose) {
    for (const name of Object.keys(pose)) {
      const n = tree.byName[name];
      if (!n) continue;
      if (pose[name].q) n.q = pose[name].q;
      if (pose[name].t) n.t = pose[name].t;
    }
  }

  function updateHud() {
    const cm = Core.currentMove(state.seq, state.animTime, speed());
    const hud = el("hud-move");
    const id = cm.move ? cm.move.id : null;
    if (id !== state.lastMoveId) {
      state.lastMoveId = id;
      hud.textContent = cm.move ? cm.move.emoji + " " + cm.move.name : "🕺 bereit";
      if (cm.move && state.playing && state.sound && actx) crash(actx.currentTime + 0.02);
      const chips = el("seq").querySelectorAll(".seq-chip");
      chips.forEach(c => c.classList.remove("seq-active"));
      if (cm.move) {
        const idx = state.seq.indexOf(cm.move.id);
        if (chips[idx]) chips[idx].classList.add("seq-active");
      }
    }
    if (cm.loop !== state.loopShown) {
      state.loopShown = cm.loop;
      el("hud-loop").textContent = "🔁 Loop " + (cm.loop + 1);
    }
  }

  let last = root.performance.now();
  function frame(now) {
    root.requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1;
    if (dt < 0) dt = 0;

    if (state.playing) state.animTime += dt;
    applyPose(Core.samplePose(state.seq, state.animTime, speed()));
    tree.updateAll();
    updateHud();

    // Kamera
    if (cam.auto && !cam.dragging) cam.yaw += dt * 0.12;
    const eye = [
      cam.target[0] + Math.cos(cam.pitch) * Math.sin(cam.yaw) * cam.dist,
      cam.target[1] + Math.sin(cam.pitch) * cam.dist,
      cam.target[2] + Math.cos(cam.pitch) * Math.cos(cam.yaw) * cam.dist
    ];
    const proj = perspective(50, canvas.width / Math.max(1, canvas.height), 0.1, 60);
    const view = lookAt(eye, cam.target, [0, 1, 0]);

    // Lichter (Disco, kreisen)
    const t = now / 1000;
    const lightPos = [], lightCol = [];
    for (let i = 0; i < 3; i++) {
      const a = t * 0.9 + (i * Math.PI * 2) / 3;
      const p = [Math.cos(a) * 2.1, 2.7 + Math.sin(t * 1.6 + i * 2.1) * 0.35, Math.sin(a) * 2.1];
      lightPos.push(p[0], p[1], p[2]);
      lightCol.push(LIGHT_COLORS[i][0], LIGHT_COLORS[i][1], LIGHT_COLORS[i][2]);
    }

    renderer.resize();
    renderer.setPV(proj, view, [0.045, 0.05, 0.11]);
    renderer.clear(0.045, 0.05, 0.11);
    const lights = { pos: new Float32Array(lightPos), color: new Float32Array(lightCol) };

    for (const s of stage) {
      if (s.points) renderer.draw(s.mesh, s.model, eye, lights, 2.5);
      else renderer.draw(s.mesh, s.model, eye, lights, 1);
    }
    // Licht-Kugeln an den Licht-Positionen
    for (let i = 0; i < 3; i++) {
      const p = [lightPos[i * 3], lightPos[i * 3 + 1], lightPos[i * 3 + 2]];
      const m = orbMeshes[i];
      m.color = LIGHT_COLORS[i];
      renderer.draw(m, Core.m4.trs(p, null, null), eye, lights, 1);
    }
    // Hans
    for (const it of items) renderer.draw(it.mesh, it.node.world, eye, lights, 1);

    snowResize();
    snowTick(dt, now);
  }
  root.requestAnimationFrame(frame);

  // Autostart: Hans tanzt sofort (visuell), Beat erst nach erster Interaktion
  state.playing = true;
  syncPlayBtn();

  root.DANCING_HANS = {
    Core, state, tree, parsed,
    addMove, removeAt, clearSeq, randomize, setPlaying,
    sample: (t) => Core.samplePose(state.seq, t, speed()),
    currentMove: (t) => Core.currentMove(state.seq, t, speed())
  };
}

if (typeof document !== "undefined") {
  boot().catch(err => {
    const l = document.getElementById("stage-loading");
    if (l) l.textContent = "😢 Laden fehlgeschlagen (" + (err && err.message ? err.message : err) + ") – bitte Seite neu laden (Strg+F5). Details siehe Konsole (F12).";
    console.error(err);
  });
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { Core, state };
}
})();
