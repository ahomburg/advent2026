/* ============================================================
   Dancing Hans – Core (UMD: Browser + Node)
   ------------------------------------------------------------
   - Minimaler GLB-Parser (nur das, was Hans_dance.glb braucht:
     Dreiecks-Meshes, POSITION/NORMAL, baseColorFactor – keine
     Texturen, keine Skins, keine Extensions)
   - Mat4/Quat-Mathe
   - Tanz-Moves (Keyframes auf den Pivot-Nodes aus sculta)
   - Sequenzer: Move-Liste endlos loopen + Pose samplen
   ============================================================ */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.HansCore = api;
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";

  /* ---------------- Mat4 (column-major) ---------------- */
  const m4 = {
    ident() { return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; },
    mul(a, b) {
      const o = new Array(16).fill(0);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
        for (let k = 0; k < 4; k++) o[c*4+r] += a[k*4+r] * b[c*4+k];
      return o;
    },
    trs(t, q, s) {
      const x = q ? q[0] : 0, y = q ? q[1] : 0, z = q ? q[2] : 0, w = q ? q[3] : 1;
      const sx = s ? s[0] : 1, sy = s ? s[1] : 1, sz = s ? s[2] : 1;
      const x2=x+x, y2=y+y, z2=z+z;
      const xx=x*x2, xy=x*y2, xz=x*z2, yy=y*y2, yz=y*z2, zz=z*z2;
      const wx=w*x2, wy=w*y2, wz=w*z2;
      return [
        (1-(yy+zz))*sx, (xy+wz)*sx,   (xz-wy)*sx,   0,
        (xy-wz)*sy,     (1-(xx+zz))*sy, (yz+wx)*sy, 0,
        (xz+wy)*sz,     (yz-wx)*sz,    (1-(xx+yy))*sz, 0,
        t ? t[0] : 0,   t ? t[1] : 0,  t ? t[2] : 0, 1
      ];
    },
    apply(m, v) {
      return [
        m[0]*v[0] + m[4]*v[1] + m[8]*v[2]  + m[12],
        m[1]*v[0] + m[5]*v[1] + m[9]*v[2]  + m[13],
        m[2]*v[0] + m[6]*v[1] + m[10]*v[2] + m[14]
      ];
    }
  };

  /* ---------------- Quats ---------------- */
  function quatFromEulerDeg(rx, ry, rz) {
    const r = d => (d * Math.PI) / 180;
    const cx = Math.cos(r(rx)/2), sx = Math.sin(r(rx)/2);
    const cy = Math.cos(r(ry)/2), sy = Math.sin(r(ry)/2);
    const cz = Math.cos(r(rz)/2), sz = Math.sin(r(rz)/2);
    const qx = [sx,0,0,cx], qy = [0,sy,0,cy], qz = [0,0,sz,cz];
    const mul = (a,b) => [
      a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],
      a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],
      a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],
      a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
    return mul(qz, mul(qy, qx)); // Z, dann Y, dann X (wie in animate_glb.js)
  }
  function quatAxisYDeg(deg) { return quatFromEulerDeg(0, deg, 0); }
  function slerp(a, b, t) {
    let d = a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3];
    let bb = b;
    if (d < 0) { d = -d; bb = [-b[0],-b[1],-b[2],-b[3]]; }
    if (d > 0.9995) {
      const o = [
        a[0]+(bb[0]-a[0])*t, a[1]+(bb[1]-a[1])*t,
        a[2]+(bb[2]-a[2])*t, a[3]+(bb[3]-a[3])*t];
      const l = Math.hypot(o[0],o[1],o[2],o[3]) || 1;
      return [o[0]/l, o[1]/l, o[2]/l, o[3]/l];
    }
    const th = Math.acos(Math.min(1, d));
    const sa = Math.sin((1-t)*th)/Math.sin(th), sb = Math.sin(t*th)/Math.sin(th);
    return [
      a[0]*sa + bb[0]*sb, a[1]*sa + bb[1]*sb,
      a[2]*sa + bb[2]*sb, a[3]*sa + bb[3]*sb];
  }
  const NEUTRAL_Q = [0, 0, 0, 1];

  /* ---------------- GLB-Parser ---------------- */
  function parseGLB(buffer) {
    // akzeptiert ArrayBuffer, Uint8Array oder (in Node) Buffer – ohne Node-APIs
    const u8 = buffer instanceof ArrayBuffer ? new Uint8Array(buffer)
      : ArrayBuffer.isView(buffer)
        ? new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
        : new Uint8Array(buffer);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (u8.length < 20 || u8[0] !== 0x67 || u8[1] !== 0x6C || u8[2] !== 0x54 || u8[3] !== 0x46)
      throw new Error("kein GLB");
    const jsonLen = dv.getUint32(12, true);
    const json = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + jsonLen)));
    const binStart = 20 + jsonLen + 8;
    const bin = u8.subarray(binStart);
    const bdv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);

    function acc(i) {
      const a = json.accessors[i];
      const bv = json.bufferViews[a.bufferView];
      const off = (bv.byteOffset || 0) + (a.byteOffset || 0);
      const comps = a.type === "VEC4" ? 4 : a.type === "VEC3" ? 3 : 1;
      const stride = bv.byteStride || comps * 4;
      const out = new Float32Array(a.count * comps);
      for (let k = 0; k < a.count; k++) {
        const o = off + k * stride;
        for (let c = 0; c < comps; c++) out[k*comps+c] = bdv.getFloat32(o + c*4, true);
      }
      return out;
    }
    function accU16(i) {
      const a = json.accessors[i];
      const bv = json.bufferViews[a.bufferView];
      const off = (bv.byteOffset || 0) + (a.byteOffset || 0);
      const out = new Uint16Array(a.count);
      for (let k = 0; k < a.count; k++) out[k] = bdv.getUint16(off + k*2, true);
      return out;
    }
    const nodes = json.nodes.map(n => ({
      name: n.name || "",
      t: n.translation ? n.translation.slice() : [0,0,0],
      q: n.rotation ? n.rotation.slice() : [0,0,0,1],
      s: n.scale ? n.scale.slice() : [1,1,1],
      children: n.children || [],
      mesh: n.mesh != null ? n.mesh : null
    }));
    const meshes = (json.meshes || []).map(m => m.primitives.map(p => {
      const mat = json.materials && json.materials[p.material];
      const pbr = mat && mat.pbrMetallicRoughness;
      return {
        pos: acc(p.attributes.POSITION),
        nrm: p.attributes.NORMAL != null ? acc(p.attributes.NORMAL) : null,
        idx: p.indices != null ? accU16(p.indices) : null,
        color: pbr && pbr.baseColorFactor ? pbr.baseColorFactor.slice() : [0.8,0.8,0.8,1],
        metallic: pbr && pbr.metallicFactor != null ? pbr.metallicFactor : 0,
        roughness: pbr && pbr.roughnessFactor != null ? pbr.roughnessFactor : 0.5
      };
    }));
    return { json, nodes, meshes, roots: (json.scenes[0].nodes || []) };
  }

  /* Node-Hierarchie aufbauen (für Renderer + Pose-Anwendung) */
  function buildTree(parsed) {
    const nodes = parsed.nodes.map(n => ({
      name: n.name, t: n.t.slice(), q: n.q.slice(), s: n.s.slice(),
      children: [], mesh: n.mesh, parent: null, world: m4.ident()
    }));
    parsed.nodes.forEach((n, i) => {
      n.children.forEach(c => { nodes[c].parent = nodes[i]; nodes[i].children.push(nodes[c]); });
    });
    const byName = {};
    nodes.forEach(n => { byName[n.name] = n; });
    const roots = parsed.roots.map(i => nodes[i]);
    function updateWorld(node, parentWorld) {
      node.world = m4.mul(parentWorld, m4.trs(node.t, node.q, node.s));
      for (const c of node.children) updateWorld(c, node.world);
    }
    function updateAll() { for (const r of roots) updateWorld(r, m4.ident()); }
    return { nodes, byName, roots, updateAll };
  }

  /* ---------------- Tanz-Moves ----------------
     Achsen (glTF, Hans schaut +X, oben +Y, seine linke Seite = -Z):
     - Glied hängt nach unten (0,-1,0): Rotation um Z schwingt vor/zurück (+X),
       Rotation um X schwingt seitlich (±Z).
     - shL.x positiv  = linker Arm zur Seite heben (Richtung -Z)
     - shR.x negativ  = rechter Arm zur Seite heben (Richtung +Z)
     - hip z positiv  = Bein nach vorne kicken
     Keyframes: t in [0..1], Gelenke als Euler-Winkel in Grad (rx,ry,rz),
     ty = Root-Höhe (Sprung), ry = Root-Drehung um Y.
     Jeder Move startet und endet in der Neutral-Pose -> nahtloser Loop. */
  const JOINTS = [
    "ShPivotL", "ShPivotR", "ElPivotL", "ElPivotR",
    "HipPivotL", "HipPivotR", "KneePivotL", "KneePivotR", "NeckPivot"
  ];
  const ROOT = "HansRoot";

  const MOVES = [
    { id: "winkenL", name: "Winken links", emoji: "👋", taste: "1", dur: 0.8,
      keys: [
        { t: 0 },
        { t: 0.2,  ShPivotL: [95,0,0],  ElPivotL: [0,0,-15], NeckPivot: [0,0,-8] },
        { t: 0.4,  ShPivotL: [95,0,0],  ElPivotL: [0,0,-55], NeckPivot: [0,0,-8] },
        { t: 0.6,  ShPivotL: [95,0,0],  ElPivotL: [0,0,-15], NeckPivot: [0,0,-8] },
        { t: 0.8,  ShPivotL: [95,0,0],  ElPivotL: [0,0,-55], NeckPivot: [0,0,-8] },
        { t: 1 }
      ] },
    { id: "winkenR", name: "Winken rechts", emoji: "🖐️", taste: "2", dur: 0.8,
      keys: [
        { t: 0 },
        { t: 0.2,  ShPivotR: [-95,0,0], ElPivotR: [0,0,15], NeckPivot: [0,0,8] },
        { t: 0.4,  ShPivotR: [-95,0,0], ElPivotR: [0,0,55], NeckPivot: [0,0,8] },
        { t: 0.6,  ShPivotR: [-95,0,0], ElPivotR: [0,0,15], NeckPivot: [0,0,8] },
        { t: 0.8,  ShPivotR: [-95,0,0], ElPivotR: [0,0,55], NeckPivot: [0,0,8] },
        { t: 1 }
      ] },
    { id: "armeHoch", name: "Arme hoch!", emoji: "🙌", taste: "3", dur: 0.8,
      keys: [
        { t: 0 },
        { t: 0.3, ShPivotL: [150,0,0], ShPivotR: [-150,0,0], ElPivotL: [-12,0,0], ElPivotR: [12,0,0], ty: 0.08 },
        { t: 0.5, ShPivotL: [168,0,0], ShPivotR: [-168,0,0], ElPivotL: [-18,0,0], ElPivotR: [18,0,0], ty: 0.16 },
        { t: 0.7, ShPivotL: [150,0,0], ShPivotR: [-150,0,0], ElPivotL: [-12,0,0], ElPivotR: [12,0,0], ty: 0.08 },
        { t: 1 }
      ] },
    { id: "kickL", name: "Kick links", emoji: "🦵", taste: "4", dur: 0.7,
      keys: [
        { t: 0 },
        { t: 0.35, HipPivotL: [0,0,75], KneePivotL: [0,0,-95], ShPivotR: [-28,0,0], ry: 14 },
        { t: 0.6,  HipPivotL: [0,0,45], KneePivotL: [0,0,-40], ShPivotR: [-18,0,0], ry: 7 },
        { t: 1 }
      ] },
    { id: "kickR", name: "Kick rechts", emoji: "🦶", taste: "5", dur: 0.7,
      keys: [
        { t: 0 },
        { t: 0.35, HipPivotR: [0,0,75], KneePivotR: [0,0,-95], ShPivotL: [28,0,0], ry: -14 },
        { t: 0.6,  HipPivotR: [0,0,45], KneePivotR: [0,0,-40], ShPivotL: [18,0,0], ry: -7 },
        { t: 1 }
      ] },
    { id: "hueftschwung", name: "Hüftschwung", emoji: "💃", taste: "6", dur: 0.9,
      keys: [
        { t: 0 },
        { t: 0.25, ry: 26, HipPivotL: [0,0,16], HipPivotR: [0,0,-12], ShPivotL: [22,0,0], ShPivotR: [-8,0,0] },
        { t: 0.5,  ry: 0,  HipPivotL: [0,0,0],  HipPivotR: [0,0,0],  ShPivotL: [0,0,0],  ShPivotR: [0,0,0] },
        { t: 0.75, ry: -26, HipPivotL: [0,0,-12], HipPivotR: [0,0,16], ShPivotL: [-8,0,0], ShPivotR: [22,0,0] },
        { t: 1 }
      ] },
    { id: "kniebeuge", name: "Kniebeuge", emoji: "🧎", taste: "7", dur: 0.9,
      keys: [
        { t: 0 },
        { t: 0.5, HipPivotL: [0,0,38], HipPivotR: [0,0,38], KneePivotL: [0,0,-58], KneePivotR: [0,0,-58],
                  ShPivotL: [0,0,55], ShPivotR: [0,0,55], ty: -0.15 },
        { t: 1 }
      ] },
    { id: "drehung", name: "Drehung", emoji: "🌀", taste: "8", dur: 0.8,
      keys: [
        { t: 0 },
        { t: 0.15, ShPivotL: [55,0,0], ShPivotR: [-55,0,0], ry: 60 },
        { t: 0.85, ShPivotL: [55,0,0], ShPivotR: [-55,0,0], ry: 300 },
        { t: 1 }
      ] },
    { id: "jubel", name: "Jubel", emoji: "⭐", taste: "9", dur: 1.0,
      keys: [
        { t: 0 },
        { t: 0.3, ShPivotL: [160,0,0], ShPivotR: [-160,0,0], ty: 0.18, ry: 90 },
        { t: 0.6, ShPivotL: [160,0,0], ShPivotR: [-160,0,0], ty: 0.06, ry: 270 },
        { t: 1 }
      ] }
  ];
  const MOVE_BY_ID = {};
  MOVES.forEach(m => { MOVE_BY_ID[m.id] = m; });

  function validateMoves() {
    const errors = [];
    const known = {};
    JOINTS.forEach(j => { known[j] = true; });
    known[ROOT] = true;
    for (const m of MOVES) {
      if (!(m.dur > 0)) errors.push(m.id + ": ungültige Dauer");
      for (const k of m.keys) {
        if (k.t < 0 || k.t > 1) errors.push(m.id + ": Key t außerhalb [0,1]");
        for (const key of Object.keys(k)) {
          if (key === "t" || key === "ty" || key === "ry") continue;
          if (!known[key]) errors.push(m.id + ": unbekanntes Gelenk " + key);
          else if (!Array.isArray(k[key]) || k[key].length !== 3)
            errors.push(m.id + ": " + key + " braucht [rx,ry,rz]");
        }
      }
      const ts = m.keys.map(k => k.t);
      for (let i = 1; i < ts.length; i++)
        if (ts[i] <= ts[i-1]) errors.push(m.id + ": Keys nicht aufsteigend");
    }
    return errors;
  }

  /* ---------------- Sequenzer ---------------- */
  const DEFAULT_SEQUENCE = ["winkenL", "hueftschwung", "kickL", "kickR", "armeHoch", "winkenR"];

  function sequenceDuration(seq) {
    return seq.reduce((sum, id) => sum + (MOVE_BY_ID[id] ? MOVE_BY_ID[id].dur : 0), 0);
  }

  // Vorberechnete Timeline: [{move, start, dur}]
  function buildTimeline(seq) {
    const tl = [];
    let t = 0;
    for (const id of seq) {
      const m = MOVE_BY_ID[id];
      if (!m) continue;
      tl.push({ move: m, start: t, dur: m.dur });
      t += m.dur;
    }
    return { tl, total: t };
  }

  /* Pose zur Zeit timeSec (speed = Tempo-Multiplikator) samplen.
     Rückgabe: { "ShPivotL": {q:[x,y,z,w]}, ..., "HansRoot": {q:…, t:[0,ty,0]} } */
  function samplePose(seq, timeSec, speed) {
    const { tl, total } = buildTimeline(seq);
    const pose = {};
    for (const j of JOINTS) pose[j] = { q: NEUTRAL_Q.slice() };
    pose[ROOT] = { q: NEUTRAL_Q.slice(), t: [0, 0, 0] };
    if (!tl.length || total <= 0) return pose;

    let tau = (timeSec * (speed || 1)) % total;
    if (tau < 0) tau += total;

    let seg = tl[tl.length - 1];
    for (const s of tl) { if (tau >= s.start) seg = s; else break; }

    const u = Math.min(1, Math.max(0, (tau - seg.start) / seg.dur));
    const keys = seg.move.keys;
    let k0 = keys[0], k1 = keys[keys.length - 1];
    for (let i = 0; i < keys.length - 1; i++) {
      if (u >= keys[i].t && u <= keys[i+1].t) { k0 = keys[i]; k1 = keys[i+1]; break; }
    }
    const span = k1.t - k0.t;
    const f = span > 0 ? (u - k0.t) / span : 1;

    for (const j of JOINTS) {
      const e0 = k0[j] || [0,0,0];
      const e1 = k1[j] || [0,0,0];
      pose[j].q = slerp(quatFromEulerDeg(e0[0], e0[1], e0[2]),
                        quatFromEulerDeg(e1[0], e1[1], e1[2]), f);
    }
    const ty0 = k0.ty || 0, ty1 = k1.ty || 0;
    const ry0 = k0.ry || 0, ry1 = k1.ry || 0;
    pose[ROOT].t = [0, ty0 + (ty1 - ty0) * f, 0];
    pose[ROOT].q = slerp(quatAxisYDeg(ry0), quatAxisYDeg(ry1), f);
    return pose;
  }

  /* Aktueller Move + Loop-Zahl zur Zeit timeSec */
  function currentMove(seq, timeSec, speed) {
    const { tl, total } = buildTimeline(seq);
    if (!tl.length || total <= 0) return { move: null, loop: 0 };
    let tau = (timeSec * (speed || 1)) % total;
    if (tau < 0) tau += total;
    const loop = Math.floor((timeSec * (speed || 1)) / total);
    let seg = tl[tl.length - 1];
    for (const s of tl) { if (tau >= s.start) seg = s; else break; }
    return { move: seg.move, loop: Math.max(0, loop) };
  }

  /* Zufalls-Sequenz (mind. 1 Move) */
  function randomSequence(rng, minLen, maxLen) {
    const rand = rng || Math.random;
    const len = Math.max(1, Math.floor(minLen + rand() * (maxLen - minLen + 1)));
    const out = [];
    for (let i = 0; i < len; i++) out.push(MOVES[Math.floor(rand() * MOVES.length)].id);
    return out;
  }

  return {
    m4, quatFromEulerDeg, slerp, NEUTRAL_Q,
    parseGLB, buildTree,
    JOINTS, ROOT, MOVES, MOVE_BY_ID, DEFAULT_SEQUENCE,
    validateMoves, sequenceDuration, buildTimeline,
    samplePose, currentMove, randomSequence
  };
});
