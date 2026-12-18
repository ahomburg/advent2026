/* Dev-Tool: rendert Hans_dance.glb + eine Pose softwareseitig nach PNG.
   Zum Anschauen von Posen/Moves ohne Browser:
     node render-pose.js out.png [zeitSek] [sequenz] [speed] [cam]
   Beispiele:
     node render-pose.js rest.png
     node render-pose.js pose.png 0.4 "winkenL" 1 front
     node render-pose.js pose.png 3.2 "winkenL,kickL,drehung" 1 side
   cam: iso (default) | front | side */
"use strict";
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const HansCore = require("./js/dance-core.js");

/* ---------- PNG-Writer (RGB8, unkomprimiert gefiltert) ---------- */
function crc32(buf) {
  let table = crc32.table;
  if (!table) {
    table = crc32.table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
  }
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = (c >>> 8) ^ table[(c ^ buf[i]) & 0xFF];
  return (c ^ -1) >>> 0;
}
function writePNG(file, W, H, rgb) {
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) {
    raw[y * (W * 3 + 1)] = 0;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      raw[y * (W * 3 + 1) + 1 + x * 3]     = rgb[i + 2];
      raw[y * (W * 3 + 1) + 2 + x * 3]     = rgb[i + 1];
      raw[y * (W * 3 + 1) + 3 + x * 3]     = rgb[i];
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  fs.writeFileSync(file, Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))
  ]));
}

const norm3 = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0]/l, v[1]/l, v[2]/l]; };
const cross3 = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];

function render(glbPath, outPath, seq, timeSec, speed, camPreset) {
  const parsed = HansCore.parseGLB(fs.readFileSync(glbPath));
  const tree = HansCore.buildTree(parsed);

  // Pose anwenden
  const pose = HansCore.samplePose(seq, timeSec || 0, speed || 1);
  for (const [name, p] of Object.entries(pose)) {
    const n = tree.byName[name];
    if (!n) continue;
    if (p.q) n.q = p.q.slice();
    if (p.t) n.t = p.t.slice();
  }
  tree.updateAll();

  // Dreiecke sammeln
  const tris = [];
  const visit = node => {
    if (node.mesh != null) {
      for (const prim of parsed.meshes[node.mesh]) {
        const w = node.world;
        const nm = [w[0], w[1], w[2], w[4], w[5], w[6], w[8], w[9], w[10]];
        const cnt = prim.idx ? prim.idx.length : prim.pos.length / 3;
        for (let i = 0; i < cnt; i += 3) {
          const ia = prim.idx ? prim.idx[i] : i;
          const ib = prim.idx ? prim.idx[i+1] : i+1;
          const ic = prim.idx ? prim.idx[i+2] : i+2;
          const tf = k => HansCore.m4.apply(w, [prim.pos[k*3], prim.pos[k*3+1], prim.pos[k*3+2]]);
          const nrmv = k => prim.nrm ? norm3([
            prim.nrm[k*3]*nm[0]+prim.nrm[k*3+1]*nm[3]+prim.nrm[k*3+2]*nm[6],
            prim.nrm[k*3]*nm[1]+prim.nrm[k*3+1]*nm[4]+prim.nrm[k*3+2]*nm[7],
            prim.nrm[k*3]*nm[2]+prim.nrm[k*3+1]*nm[5]+prim.nrm[k*3+2]*nm[8]]) : [0,1,0];
          tris.push({
            a: tf(ia), b: tf(ib), c: tf(ic),
            na: nrmv(ia), nb: nrmv(ib), nc: nrmv(ic),
            color: prim.color, metal: prim.metallic
          });
        }
      }
    }
    for (const c of node.children) visit(c);
  };
  for (const r of tree.roots) visit(r);

  // Bounding Box (nur Hans, ohne Boden)
  let mn = [1e9,1e9,1e9], mx = [-1e9,-1e9,-1e9];
  for (const t of tris) for (const p of [t.a, t.b, t.c])
    for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); }
  console.log("Hans bounds:", mn.map(v=>v.toFixed(2)).join(","), "|", mx.map(v=>v.toFixed(2)).join(","), "| tris:", tris.length);

  const W = 700, H = 700;
  const ctr = [(mn[0]+mx[0])/2, (mn[1]+mx[1])/2, (mn[2]+mx[2])/2];
  const size = Math.max(mx[0]-mn[0], mx[1]-mn[1], mx[2]-mn[2]);
  let camPos;
  if (camPreset === "front") camPos = [ctr[0] + size * 1.5, ctr[1] + size * 0.22, ctr[2]];
  else if (camPreset === "side") camPos = [ctr[0], ctr[1] + size * 0.22, ctr[2] + size * 1.5];
  else camPos = [ctr[0] + size * 0.95, ctr[1] + size * 0.6, ctr[2] + size * 0.95];
  const fwd = norm3([ctr[0]-camPos[0], ctr[1]-camPos[1], ctr[2]-camPos[2]]);
  const right = norm3(cross3(fwd, [0,1,0]));
  const up = cross3(right, fwd);
  const f = H * 1.05;

  const img = new Float32Array(W * H * 3);
  const zb = new Float32Array(W * H).fill(-1e9);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const g = y / H;
    img[(y*W+x)*3] = 14 + g*22; img[(y*W+x)*3+1] = 16 + g*24; img[(y*W+x)*3+2] = 34 + g*34;
  }
  // Boden
  const floorY = mn[1] - 0.02;
  const light = norm3([-0.4, -1, -0.35]);
  function drawTri(p0, p1, p2, color, emissive) {
    const pts = [p0, p1, p2].map(p => {
      const d = [p[0]-camPos[0], p[1]-camPos[1], p[2]-camPos[2]];
      const z = d[0]*fwd[0]+d[1]*fwd[1]+d[2]*fwd[2];
      const x = d[0]*right[0]+d[1]*right[1]+d[2]*right[2];
      const y = d[0]*up[0]+d[1]*up[1]+d[2]*up[2];
      return [W/2 + x*f/z, H/2 - y*f/z, z];
    });
    const [a, b, c] = pts;
    const fn = norm3(cross3([b[0]-a[0],b[1]-a[1],b[2]-a[2]],[c[0]-a[0],c[1]-a[1],c[2]-a[2]]));
    let shade = emissive ? 1 : Math.max(0.45, -fn[0]*light[0]-fn[1]*light[1]-fn[2]*light[2]) * 0.6 + 0.4;
    const minx = Math.max(0, Math.floor(Math.min(a[0],b[0],c[0])));
    const maxx = Math.min(W-1, Math.ceil(Math.max(a[0],b[0],c[0])));
    const miny = Math.max(0, Math.floor(Math.min(a[1],b[1],c[1])));
    const maxy = Math.min(H-1, Math.ceil(Math.max(a[1],b[1],c[1])));
    const area = (b[0]-a[0])*(c[1]-a[1]) - (c[0]-a[0])*(b[1]-a[1]);
    if (Math.abs(area) < 1e-6) return;
    for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) {
      const w0 = ((b[0]-x)*(c[1]-y) - (c[0]-x)*(b[1]-y)) / area;
      const w1 = ((c[0]-x)*(a[1]-y) - (a[0]-x)*(c[1]-y)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
      const z = w0*a[2] + w1*b[2] + w2*c[2];
      if (z <= 0) continue;
      const i = y * W + x;
      if (z > zb[i]) {
        zb[i] = z;
        img[i*3]   = Math.min(255, color[0]*255*shade);
        img[i*3+1] = Math.min(255, color[1]*255*shade);
        img[i*3+2] = Math.min(255, color[2]*255*shade);
      }
    }
  }
  // Boden-Disc
  const R = 2.4, SEG = 40;
  for (let i = 0; i < SEG; i++) {
    const a0 = (i / SEG) * Math.PI * 2, a1 = ((i+1) / SEG) * Math.PI * 2;
    drawTri([0, floorY, 0],
      [Math.cos(a0)*R, floorY, Math.sin(a0)*R],
      [Math.cos(a1)*R, floorY, Math.sin(a1)*R],
      [0.22, 0.18, 0.34], 0);
  }
  for (const t of tris) drawTri(t.a, t.b, t.c, t.color, 0);

  const rgb = new Uint8Array(W * H * 3);
  for (let i = 0; i < W * H * 3; i++) rgb[i] = Math.max(0, Math.min(255, Math.round(img[i])));
  writePNG(outPath, W, H, rgb);
  console.log("wrote", outPath);
}

const [, , out = "pose.png", timeArg, seqArg, speedArg, cam] = process.argv;
const seq = seqArg ? seqArg.split(",") : HansCore.DEFAULT_SEQUENCE;
const glb = path.join(__dirname, "models", "Hans_dance.glb");
console.log("seq:", seq.join(" "), "| t =", timeArg || "0", "| speed", speedArg || "1", "| cam", cam || "iso");
render(glb, out, seq, parseFloat(timeArg || "0"), parseFloat(speedArg || "1"), cam || "iso");
