// animate_glb.js — adds joint-pivot node hierarchy + looping "Dance" animation to Hans_rig_rest.glb.
// sculta space (Z-up, faces +X) -> glTF space (Y-up): (x,y,z)_s -> (x, z, -y)_g  (= R_x(-90 deg)).
// Usage: node animate_glb.js
const fs = require('fs');

const SRC = 'Hans_rig_rest.glb';
const DST = 'Hans_dance.glb';

// ---------- quaternion helpers (x,y,z,w) ----------
function qAxis(ax, ay, az, deg) {
  const r = (deg * Math.PI) / 360, s = Math.sin(r);
  return [ax * s, ay * s, az * s, Math.cos(r)];
}
function qMul(a, b) {
  return [
    a[3]*b[0] + a[0]*b[3] + a[1]*b[2] - a[2]*b[1],
    a[3]*b[1] - a[0]*b[2] + a[1]*b[3] + a[2]*b[0],
    a[3]*b[2] + a[0]*b[1] - a[1]*b[0] + a[2]*b[3],
    a[3]*b[3] - a[0]*b[0] - a[1]*b[1] - a[2]*b[2],
  ];
}
function qConj(q) { return [-q[0], -q[1], -q[2], q[3]]; }
// euler (deg, sculta axes) -> quat, applying X then Y then Z
function qEuler(rx, ry, rz) {
  return qMul(qAxis(0, 0, 1, rz), qMul(qAxis(0, 1, 0, ry), qAxis(1, 0, 0, rx)));
}
const Q_M = qAxis(1, 0, 0, -90);           // sculta->glTF basis change
const Q_M_INV = qConj(Q_M);
function toGlbQuat(qs) { return qMul(Q_M, qMul(qs, Q_M_INV)); }
function toGlbVec(v) { return [v[0], v[2], -v[1]]; }

// ---------- parse GLB ----------
const buf = fs.readFileSync(SRC);
const jsonLen = buf.readUInt32LE(12);
const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
const binStart = 20 + jsonLen + 8;
const binLen = buf.readUInt32LE(12 + 8 + jsonLen);
const bin = buf.slice(binStart, binStart + binLen);

const nodeIdx = {};
json.nodes.forEach((n, i) => { nodeIdx[n.name] = i; });

// ---------- pivot hierarchy ----------
// local translations in glTF space (converted from sculta pivots)
const P = {
  ShL:  [0, 0.25, 1.26], ShR:  [0, -0.25, 1.26],
  ElL:  [0, 0.25, 1.06], ElR:  [0, -0.25, 1.06],
  HipL: [0, 0.115, 0.80], HipR: [0, -0.115, 0.80],
  KnL:  [0, 0.115, 0.44], KnR:  [0, -0.115, 0.44],
  Neck: [0, 0, 1.33],
};
const neg = v => v.map(x => -x);

function addNode(name, translation, children) {
  const n = { name };
  if (translation) n.translation = translation;
  if (children && children.length) n.children = children;
  json.nodes.push(n);
  return json.nodes.length - 1;
}

const iRoot = addNode('HansRoot', null, []);
const iShL = addNode('ShPivotL', toGlbVec(P.ShL), []);
const iShLOff = addNode('ShOffsetL', toGlbVec(neg(P.ShL)), []);
const iElL = addNode('ElPivotL', toGlbVec(P.ElL), []);
const iElLOff = addNode('ElOffsetL', toGlbVec(neg(P.ElL)), []);
const iShR = addNode('ShPivotR', toGlbVec(P.ShR), []);
const iShROff = addNode('ShOffsetR', toGlbVec(neg(P.ShR)), []);
const iElR = addNode('ElPivotR', toGlbVec(P.ElR), []);
const iElROff = addNode('ElOffsetR', toGlbVec(neg(P.ElR)), []);
const iHipL = addNode('HipPivotL', toGlbVec(P.HipL), []);
const iHipLOff = addNode('HipOffsetL', toGlbVec(neg(P.HipL)), []);
const iKnL = addNode('KneePivotL', toGlbVec(P.KnL), []);
const iKnLOff = addNode('KneeOffsetL', toGlbVec(neg(P.KnL)), []);
const iHipR = addNode('HipPivotR', toGlbVec(P.HipR), []);
const iHipROff = addNode('HipOffsetR', toGlbVec(neg(P.HipR)), []);
const iKnR = addNode('KneePivotR', toGlbVec(P.KnR), []);
const iKnROff = addNode('KneeOffsetR', toGlbVec(neg(P.KnR)), []);
const iNeck = addNode('NeckPivot', toGlbVec(P.Neck), []);
const iNeckOff = addNode('NeckOffset', toGlbVec(neg(P.Neck)), []);

const kids = (names) => names.map(n => {
  if (!(n in nodeIdx)) throw new Error('missing part: ' + n);
  return nodeIdx[n];
});

json.nodes[iShL].children = [iShLOff];
json.nodes[iShLOff].children = [...kids(['sleeve_L', 'sleeve_cuff_L', 'sleeve_stripes_L']), iElL];
json.nodes[iElL].children = [iElLOff];
json.nodes[iElLOff].children = kids(['forearm_L', 'tattoos_L', 'hand_L', 'suitcase', 'case_handle', 'case_latches', 'case_trim']);
json.nodes[iShR].children = [iShROff];
json.nodes[iShROff].children = [...kids(['sleeve_R', 'sleeve_cuff_R', 'sleeve_stripes_R']), iElR];
json.nodes[iElR].children = [iElROff];
json.nodes[iElROff].children = kids(['forearm_R', 'tattoos_R', 'hand_R']);
json.nodes[iHipL].children = [iHipLOff];
json.nodes[iHipLOff].children = [...kids(['pantleg_L', 'cuff_L']), iKnL];
json.nodes[iKnL].children = [iKnLOff];
json.nodes[iKnLOff].children = kids(['calf_L', 'foot_L', 'sole_L', 'sandal_L']);
json.nodes[iHipR].children = [iHipROff];
json.nodes[iHipROff].children = [...kids(['pantleg_R', 'cuff_R']), iKnR];
json.nodes[iKnR].children = [iKnROff];
json.nodes[iKnROff].children = kids(['calf_R', 'foot_R', 'sole_R', 'sandal_R']);
json.nodes[iNeck].children = [iNeckOff];
json.nodes[iNeckOff].children = kids(['head', 'nose', 'ears', 'hair', 'brows', 'mustache', 'glasses', 'eyes', 'pupils', 'mouth']);

const staticParts = ['torso', 'shirt_stripes', 'buttons', 'pockets', 'suspenders', 'clips',
  'belt', 'buckle', 'belt_loops', 'hips', 'fly', 'collar', 'collar_flaps', 'neck'];
json.nodes[iRoot].children = [...kids(staticParts), iShL, iShR, iHipL, iHipR, iNeck];
json.scenes[0].nodes = [iRoot];

// ---------- animation ----------
const { duration, keys } = JSON.parse(fs.readFileSync('keys.json', 'utf8'));
const times = keys.map(k => k.t);
const JOINTS = [
  { node: iShL,  e: k => [k.SHLX || 0, k.SHLY || 0, k.SHLZ || 0] },
  { node: iShR,  e: k => [k.SHRX || 0, k.SHRY || 0, k.SHRZ || 0] },
  { node: iElL,  e: k => [k.ELLX || 0, k.ELLY || 0, k.ELLZ || 0] },
  { node: iElR,  e: k => [k.ELRX || 0, k.ELRY || 0, k.ELRZ || 0] },
  { node: iHipL, e: k => [k.HPLX || 0, k.HPLY || 0, k.HPLZ || 0] },
  { node: iHipR, e: k => [k.HPRX || 0, k.HPRY || 0, k.HPRZ || 0] },
  { node: iKnL,  e: k => [k.KNLX || 0, k.KNLY || 0, k.KNLZ || 0] },
  { node: iKnR,  e: k => [k.KNRX || 0, k.KNRY || 0, k.KNRZ || 0] },
  { node: iNeck, e: k => [k.NKLX || 0, k.NKLY || 0, k.NKLZ || 0] },
];

// append animation data to BIN
const chunks = [];
let offset = bin.length;
function appendBuf(bytes) {
  const pad = (4 - (offset % 4)) % 4;
  if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad; }
  chunks.push(bytes);
  const off = offset;
  offset += bytes.length;
  return off;
}
function addAccessor(data /*Float32Array*/, type, count, withMinMax) {
  const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const byteOffset = appendBuf(bytes);
  json.bufferViews.push({ buffer: 0, byteOffset, byteLength: bytes.length });
  const acc = { bufferView: json.bufferViews.length - 1, componentType: 5126, count, type };
  if (withMinMax) {
    const comps = type === 'VEC4' ? 4 : type === 'VEC3' ? 3 : 1;
    const min = Array(comps).fill(Infinity), max = Array(comps).fill(-Infinity);
    for (let i = 0; i < count; i++) for (let c = 0; c < comps; c++) {
      const v = data[i * comps + c];
      if (v < min[c]) min[c] = v;
      if (v > max[c]) max[c] = v;
    }
    acc.min = min; acc.max = max;
  }
  json.accessors.push(acc);
  return json.accessors.length - 1;
}

const timesAcc = addAccessor(new Float32Array(times), 'SCALAR', times.length, true);
const samplers = [], channels = [];
function addChannel(node, path, data, type) {
  const outAcc = addAccessor(data, type, keys.length, false);
  samplers.push({ input: timesAcc, output: outAcc, interpolation: 'LINEAR' });
  channels.push({ sampler: samplers.length - 1, target: { node, path } });
}
for (const j of JOINTS) {
  const quats = [];
  for (const k of keys) {
    const [rx, ry, rz] = j.e(k);
    quats.push(...toGlbQuat(qEuler(rx, ry, rz)));
  }
  addChannel(j.node, 'rotation', new Float32Array(quats), 'VEC4');
}
// root translation + rotation
const rootT = [], rootQ = [];
for (const k of keys) {
  rootT.push(...toGlbVec([0, k.RTY || 0, k.RTZ || 0]));
  rootQ.push(...toGlbQuat(qEuler(0, 0, k.RRZ || 0)));
}
addChannel(iRoot, 'translation', new Float32Array(rootT), 'VEC3');
addChannel(iRoot, 'rotation', new Float32Array(rootQ), 'VEC4');

json.animations = [{ name: 'Dance', samplers, channels }];

// ---------- rebuild GLB ----------
const newBin = Buffer.concat([bin, ...chunks]);
json.buffers[0].byteLength = newBin.length;
let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
if (jsonPad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);
const binPad = (4 - (newBin.length % 4)) % 4;
const binOut = binPad ? Buffer.concat([newBin, Buffer.alloc(binPad)]) : newBin;

const total = 12 + 8 + jsonBuf.length + 8 + binOut.length;
const out = Buffer.alloc(total);
out.write('glTF', 0, 'ascii');
out.writeUInt32LE(2, 4);
out.writeUInt32LE(total, 8);
out.writeUInt32LE(jsonBuf.length, 12);
out.write('JSON', 16, 'ascii');
jsonBuf.copy(out, 20);
let p = 20 + jsonBuf.length;
out.writeUInt32LE(binOut.length, p);
out.write('BIN\0', p + 4, 'ascii');
binOut.copy(out, p + 8);
fs.writeFileSync(DST, out);
console.log('wrote', DST, out.length, 'bytes;', json.nodes.length, 'nodes,', channels.length, 'animation channels,', keys.length, 'keys');
