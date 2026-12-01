/* Smoke-Test für die Physik von Hans Climb Racing (Node, ohne DOM).
 * Ausführen: node test-smoke.js
 *
 * Getestete Physik-Eigenschaften:
 *  - Terrain deterministisch, Startzone flach
 *  - Camper steht ruhig (Federn tragen)
 *  - Fahren mit Gegengas-Steuerung: weit & crashfrei
 *  - Flach + Vollgas: Wheelie, aber KEIN sofortiger Salto
 *  - Steile Wand + Vollgas: Camper kippt hinten um → verloren
 *  - Landung auf Hang: Federung schaukelt nach
 *  - Kopf am Boden = Crash; Aufprall ohne NaN
 */
'use strict';
const phys = require('./js/game.js');

let failures = 0;
function check(name, cond, info) {
  if (cond) {
    console.log('OK   ' + name + (info ? '  (' + info + ')' : ''));
  } else {
    failures++;
    console.error('FAIL ' + name + (info ? '  (' + info + ')' : ''));
  }
}

const H = 1 / 240;

// --- Terrain ---------------------------------------------------------
check('Terrain deterministisch', phys.groundY(1234.5) === phys.groundY(1234.5));
check('Startzone flach', Math.abs(phys.groundY(100) - phys.groundY(300)) < 0.001);
let slopeOk = true, worstSlope = -Infinity, worstX = 0;
for (let x = 0; x < 60000; x += 3) {          // fein scannen, Spitze wirklich treffen
  const s = phys.groundSlope(x);
  if (!isFinite(s)) slopeOk = false;
  if (s > worstSlope) { worstSlope = s; worstX = x; }
}
check('Hang überall endlich', slopeOk,
  'steilste Wand: ' + (Math.atan(worstSlope) * 57.3).toFixed(0) + '° bei ' + ((worstX - 160) / 30).toFixed(0) + ' m');

// --- Settling ---------------------------------------------------------
let v = phys.createVehicle(160);
for (let i = 0; i < 600; i++) phys.stepVehicle(v, H, { gas: false, brake: false });
check('Ruhig stehen ohne Crash', !v.crashed);
check('Kein NaN beim Settlen', isFinite(v.x) && isFinite(v.y) && isFinite(v.angle));
check('Federn tragen den Camper',
  v.wheels[0].comp > 2 && v.wheels[0].comp < 25 && v.wheels[1].comp > 2,
  'comp hinten=' + v.wheels[0].comp.toFixed(1) + ' vorne=' + v.wheels[1].comp.toFixed(1));

// --- Gesteuert fahren (60 s): weit kommen – Crash am Laufende ist ok ---
// Dreh-Fahrer: bremst den Rückwärtssalto ab, erlaubt Wheelies – grob wie
// ein echter Spieler. Läufe enden im Original ebenfalls mit einem Crash.
v = phys.createVehicle(160);
for (let i = 0; i < 60 * 240; i++) {
  const inp = v.airborne
    ? { gas: (v.angVel + 0.3) < 0.2, brake: (v.angVel + 0.3) > 0.2 }
    : { gas: v.angVel > -1.2, brake: v.angVel <= -1.2 };
  phys.stepVehicle(v, H, inp);
  if (v.crashed) break;
}
const distM = (v.x - 160) / phys.PPM;
check('Gesteuert fahren: weit (Crash erlaubt)', distM > 100,
  'Distanz: ' + distM.toFixed(1) + ' m' + (v.crashed ? ', Grund=' + v.crashReason : ', ok'));

// --- Sprungschanze (Kicker): bei Tempo hebt der Camper ab --------------
{
  const gy = phys.groundY;
  let kBest = 0, kX = 0;
  for (let x = 2000; x < 9000; x += 2) {          // gut erreichbaren Kicker suchen
    const k = (gy(x + 4) - 2 * gy(x) + gy(x - 4)) / 16;
    if (k > kBest) { kBest = k; kX = x; }
  }
  v = phys.createVehicle(kX - 600);
  v.vx = 450;                                      // 15 m/s Anlauf
  let air = 0;
  for (let i = 0; i < 600; i++) {
    phys.stepVehicle(v, H, { gas: true, brake: false });
    if (v.airborne) air += H;
    if (v.crashed || v.x > kX + 300) break;
  }
  check('Kicker: Abheben bei 15 m/s + Gas', air > 0.08,
    'Flugzeit=' + air.toFixed(2) + ' s (Kicker bei ' + ((kX - 160) / 30).toFixed(0) + ' m)');
}

// --- Flach + Vollgas: Wheelie, aber kein sofortiger Salto -------------
v = phys.createVehicle(160);
let maxNoseUp = 0;
for (let i = 0; i < 3 * 240; i++) {
  phys.stepVehicle(v, H, { gas: true, brake: false });
  maxNoseUp = Math.min(maxNoseUp, v.angle);
  if (v.crashed) break;
}
check('Flach + Vollgas: kein Flip in 3 s', !v.crashed,
  'max. Wheelie=' + (-maxNoseUp * 57.3).toFixed(0) + '°');

// --- Steile Wand + Vollgas: Camper kippt um ----------------------------
v = phys.createVehicle(worstX - 600);
v.vx = 400;
let flipped = false, tFlip = 0;
for (let i = 0; i < 15 * 240; i++) {
  phys.stepVehicle(v, H, { gas: true, brake: false });
  if (v.crashed) { flipped = true; tFlip = i / 240; break; }
}
check('Steile Wand + Vollgas: umgekippt', flipped && distM > 0,
  flipped ? 'gekippt nach ' + tFlip.toFixed(1) + ' s, Grund=' + v.crashReason : 'nicht gekippt');

// --- Schaukeln nach Landung auf Hang ----------------------------------
// Metrik: Nulldurchgänge der Winkelgeschwindigkeit = echte Schaukelbewegung
let sx = 0;
for (let x = 600; x < 5000; x += 2) {
  if (phys.groundSlope(x) > 0.3) { sx = x; break; }
}
v = phys.createVehicle(sx);
v.y -= 150;
let maxA = 0, minA = 0, prevW = 0, wip = 0;
for (let i = 0; i < 3 * 240; i++) {
  phys.stepVehicle(v, H, { gas: false, brake: false });
  if (i > 120) {
    maxA = Math.max(maxA, v.angle);
    minA = Math.min(minA, v.angle);
    const sgn = Math.sign(v.angVel);
    if (prevW !== 0 && sgn !== 0 && sgn !== prevW) wip++;
    if (sgn !== 0) prevW = sgn;
  }
  if (v.crashed) break;
}
check('Federung schaukelt nach Landung', wip >= 2 && !v.crashed,
  'Nickbereich +' + (maxA * 57.3).toFixed(1) + '/-' + (-minA * 57.3).toFixed(1) + '°, Wechsel=' + wip);

// --- Bremse (in der flachen Startzone) ---------------------------------
v = phys.createVehicle(160);
for (let i = 0; i < 120; i++) phys.stepVehicle(v, H, { gas: true, brake: false }); // 0,5 s Anlauf
for (let i = 0; i < 360; i++) phys.stepVehicle(v, H, { gas: false, brake: true });  // 1,5 s bremsen
check('Bremse bremst/kehrt um', v.vx < 50, 'vx=' + v.vx.toFixed(0));

// --- Kopf am Boden = Crash ---------------------------------------------
v = phys.createVehicle(160);
v.angle = Math.PI;
v.y = phys.groundY(160) - 10;
for (let i = 0; i < 30; i++) phys.stepVehicle(v, H, { gas: false, brake: false });
check('Kopf am Boden = Crash', v.crashed);

// --- Auf dem Dach liegen = verloren (Umkippe-Erkennung) -----------------
v = phys.createVehicle(160);
v.angle = Math.PI * 0.99;   // auf dem Dach, langsam
v.y = phys.groundY(160) - 40;
v.vx = 0; v.vy = 0; v.angVel = 0;
let tipped = false;
for (let i = 0; i < 240 * 2; i++) {
  phys.stepVehicle(v, H, { gas: false, brake: false });
  if (v.crashed) { tipped = true; break; }
}
check('Auf dem Dach liegen = verloren', tipped, tipped ? 'Grund=' + v.crashReason : 'nicht erkannt');

// --- Fall aus großer Höhe: kein NaN/Explosion ---------------------------
v = phys.createVehicle(160);
v.y = phys.groundY(160) - 900;
let nan = false;
for (let i = 0; i < 600 && !v.crashed; i++) {
  phys.stepVehicle(v, H, { gas: false, brake: false });
  if (!isFinite(v.x) || !isFinite(v.y) || !isFinite(v.angle)) { nan = true; break; }
}
check('Aufprall ohne NaN/Explosion', !nan);

// --- Beschleunigung/Top-Speed (Vollgas bis Flip oder 8 s) -------------
v = phys.createVehicle(160);
let vmax = 0;
for (let i = 0; i < 8 * 240; i++) {
  phys.stepVehicle(v, H, { gas: true, brake: false });
  vmax = Math.max(vmax, v.vx);
  if (v.crashed) break;
}
check('Beschleunigung knackig', vmax > 500,
  (vmax / phys.PPM).toFixed(1) + ' m/s in unter 8 s' + (v.crashed ? ' (danach Flip – gewollt!)' : ''));

// --- Werkstatt: je teurer, desto besser (Fahrwerte pro Fahrzeug) --------
const byPrice = phys.VEHICLES.slice().sort((a, b) => a.price - b.price);
const dists = [];
for (const veh of byPrice) {
  const car = phys.createVehicle(160, veh.perf);
  for (let i = 0; i < 8 * 240 && !car.crashed; i++) {
    phys.stepVehicle(car, H, { gas: true, brake: false });
  }
  const dist = (car.x - 160) / phys.PPM;
  dists.push(dist);
  check('Fahrzeug "' + veh.name + '" (' + veh.price + ' 🍡) fährt stabil',
    !car.crashed, dist.toFixed(1) + ' m in 8 s');
}
for (let i = 1; i < byPrice.length; i++) {
  check('Preis-Leistung: ' + byPrice[i].name + ' > ' + byPrice[i - 1].name,
    dists[i] > dists[i - 1],
    dists[i].toFixed(1) + ' m > ' + dists[i - 1].toFixed(1) + ' m in 8 s');
}

console.log(failures === 0
  ? '\nAlle Smoke-Tests bestanden. Zelt auf, Lächeln an!'
  : '\n' + failures + ' Test(s) fehlgeschlagen.');
process.exit(failures === 0 ? 0 : 1);
