/* Hans Climb Racing – Camper-Hans-Edition
 * 2D-Physik-Rennspiel im Stil von Hill Climb Racing.
 * Alle Farben/Werte stammen aus der Camper-Hans-CI (tokens/camper-hans.tokens.json).
 * Physik: Raycast-Federung (pro Rad), Starrkörper-Chassis, Antrieb mit
 * Traktionsbegrenzung, Luftrotation – semiplizite Euler-Integration.
 */
(function () {
  'use strict';

  // ------------------------------------------------------------------
  // CI-Farben (aus tokens/camper-hans.tokens.json – nichts erfinden!)
  // ------------------------------------------------------------------
  var C = {
    cream: '#FFF6E3', paper: '#FFFDF5', night: '#22333B', nightSoft: '#4E5D66',
    forest: '#4E9F3D', forestDark: '#37762B', forestSoft: '#E4F2DC',
    sky: '#6FC3E8', lake: '#2F7FA6', skySoft: '#E1F3FB',
    sun: '#FFCB3C', sunDark: '#F0AE1F', sunSoft: '#FFF3CE',
    campfire: '#E8623C', campfireDark: '#C6451F', fireSoft: '#FCE3D9',
    wood: '#8B5A2B', woodDark: '#6E431F', woodSoft: '#F3E6D7',
    berry: '#B14E8D', berrySoft: '#F9E1F1',
    snow: '#FFFFFF'                       // X-mas Edition: frischer Pulverschnee
  };

  // ------------------------------------------------------------------
  // Konstanten
  // ------------------------------------------------------------------
  var W = 1280, H = 720;
  var GRAV = 2200;              // px/s²  (y zeigt nach unten)
  var PPM = 30;                 // Pixel pro Meter
  var FLAT_END = 900;           // flache Startzone (sanfter Übergang)
  var H_BASE = 470;             // Bodenhöhe in der Startzone

  // Fahrzeug – sehr schaukelfreudig und leicht kippbar (Nutzerwunsch):
  // sehr weiche Federung, kurzer Radstand, wenig Trägheit, viel Wheelie-Moment
  var MASS = 1.0, INERTIA = 1000;
  var REST = 30, MAX_COMP = 24, DROOP = 10;
  var K_SUSP = 110, C_SUSP = 7; // straff, aber unterdämpft: schaukelt, kippt nicht sofort
  var ENGINE_PW = 2000;         // Antriebskraft pro Rad (punchig)
  var MU = 1.3;                 // Traktionsgrenze: Fahr = min(ENGINE, MU*Last)
                                 // MU 1.3 → knackige Beschleunigung, kletterbar bis ca. 52°
  var ROLL_K = 1.5, ROLL_MAX = 250; // sanfte Rollreibung – der Camper rollt aus
  var AIR_TILT = 8.0, GROUND_TILT = 3.0;
  var DRIVE_TORQUE_K = 0.85;    // Wheelie-Moment: kippt erst bei grobem Gas am Hang
  var DRAG_LIN = 0.06, DRAG_QUAD = 0.0028; // Top-Speed ≈ 900 px/s (≈ 30 m/s)
  var WHEEL_R = 26;

  // ------------------------------------------------------------------
  // Hilfsfunktionen
  // ------------------------------------------------------------------
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function smoothstep(a, b, x) {
    var t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function hash(n) { // deterministischer Pseudozufall in 0..1
    var s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  }

  // ------------------------------------------------------------------
  // Terrain (deterministisch, Schwierigkeit wächst mit x)
  // ------------------------------------------------------------------
  function groundRaw(x) {
    // Sanfter Start (Schwierigkeit erst nach 1500 m voll), mit der Distanz
    // schärfere Kuppen. Die winzige "Ripple"-Welle (λ≈126 px, nur 2–3 px
    // hoch, optisch kaum sichtbar) erhöht die Kuppenkrümmung so, dass der
    // Camper bei Tempo wirklich abhebt (v²·κ > g): früh ab ~15 m/s,
    // spät ab ~12 m/s. Steigungen: früh ca. 33°, global ca. 51°.
    var d = Math.min(1.2, Math.max(0, x) / 45000);
    var h = 0;
    h += Math.sin(x * 0.0032) * 100 * (1 + d * 0.8);
    h += Math.sin(x * 0.013 + 2.1) * 24 * (0.35 + d * 0.45);
    h += Math.sin(x * 0.028 + 5.2) * 8 * (0.55 + d * 0.3);
    h += Math.sin(x * 0.05 + 1.9) * (2.2 + d * 0.9);   // Krümmungs-Ripple
    return h;
  }
  // Sprungschanzen (Kicker): sanfter Anstieg (Steigung ≤ 0,3 – Tempo bleibt
  // erhalten), dahinter eine scharfe Abrisskante (≥ 45°). Am Kante weicht
  // der Boden schneller zurück, als der Camper fallen kann → er hebt
  // ab ~5 m/s zuverlässig ab, mit Tempo richtig weit.
  var RAMP_PERIOD = 700;
  function rampHeight(x) {
    if (x < 1400) return 0;                 // erste Schanze erst bei ~41 m
    var idx = Math.floor(x / RAMP_PERIOD);
    var r1 = hash(idx * 17.3);
    if (r1 < 0.7) return 0;                  // 70 % der Zellen bekommen eine Schanze
    var cx = idx * RAMP_PERIOD + 150 + r1 * 300; // komplett in der Zelle
    var hgt = 16 + hash(idx * 9.1) * 10;      // 16–26 px hoch
    var wL = hgt * 5;                          // sanfter Anstieg (max. Steigung 0,3)
    var wR = 30;                               // scharfe Abrisskante (≥ 45°)
    // Entscheidung pro Schanze, nicht pro x – sonst Klippen:
    // Basis um die Schanze muss ruhig sein, Anfahrt nicht steil aufwärts.
    if (Math.abs(baseSlopeRaw(cx)) > 0.35) return 0;
    if (baseSlopeRaw(cx - wL * 0.5) < -0.2) return 0;
    var dx2 = x - cx;
    if (dx2 < -wL || dx2 > wR) return 0;
    if (dx2 <= 0) {
      var t = (dx2 + wL) / wL;                 // 0..1
      return hgt * t * t * (3 - 2 * t);        // sanfter Anstieg (smoothstep)
    }
    var t2 = Math.cos(dx2 / wR * Math.PI / 2); // 1..0, scharfer Abfall
    return hgt * t2 * t2;
  }
  function baseSlopeRaw(x) {
    var d = Math.min(1.2, Math.max(0, x) / 45000);
    return Math.cos(x * 0.0032) * 100 * 0.0032 * (1 + d * 0.8)
      + Math.cos(x * 0.013 + 2.1) * 24 * 0.013 * (0.35 + d * 0.45)
      + Math.cos(x * 0.028 + 5.2) * 8 * 0.028 * (0.55 + d * 0.3)
      + Math.cos(x * 0.05 + 1.9) * 0.05 * (2.2 + d * 0.9);
  }
  function groundY(x) {
    var blend = smoothstep(FLAT_END - 220, FLAT_END, x);
    return H_BASE + groundRaw(x) * blend - rampHeight(x) * blend;
  }
  function groundSlope(x) {
    return (groundY(x + 2) - groundY(x - 2)) / 4;
  }

  // ------------------------------------------------------------------
  // Fahrzeug
  // ------------------------------------------------------------------
  function createVehicle(x, perf) {
    var p = perf || {
      engine: ENGINE_PW, mu: MU, rollK: ROLL_K,
      kSusp: K_SUSP, cSusp: C_SUSP,
      airTilt: AIR_TILT, groundTilt: GROUND_TILT, dragQuad: DRAG_QUAD,
      torqueK: DRIVE_TORQUE_K
    };
    // Ruhelage: statische Federverkürzung = M*GRAV / (2*kSusp), Baseline 10
    var comp0 = MASS * GRAV / (2 * p.kSusp);
    var y = groundY(x) - (30 /*Anker ly*/ + (REST - comp0) /*Federlänge*/ + WHEEL_R);
    return {
      x: x, y: y, vx: 0, vy: 0, angle: 0, angVel: 0,
      mass: MASS, inertia: INERTIA, perf: p,
      crashed: false, crashReason: '', tipTimer: 0,
      throttle: 0, airborne: false, airTime: 0,
      headLx: 12, headLy: -42,
      wheels: [
        { lx: -40, ly: 30, r: WHEEL_R, comp: comp0, load: 0, spin: 0, spinV: 0,
          contact: false, cx: 0, cy: 0, dv: REST, px: 0, py: 0, tx: 1, ty: 0 },
        { lx: 44, ly: 30, r: WHEEL_R, comp: comp0, load: 0, spin: 0, spinV: 0,
          contact: false, cx: 0, cy: 0, dv: REST, px: 0, py: 0, tx: 1, ty: 0 }
      ]
    };
  }

  // Starrkörper-Impuls des Chassis gegen den Boden (an Punkt px,py).
  // Löst Durchdringung auf und dämpft die Annäherungsgeschwindigkeit.
  function chassisImpulse(v, px, py, restitution) {
    var m = groundSlope(px), L = Math.sqrt(1 + m * m);
    var nx = m / L, ny = -1 / L;            // Boden-Normale (nach oben)
    var pen = py - groundY(px);
    if (pen <= 0) return false;
    v.x += nx * pen * 0.5;
    v.y += ny * pen * 0.5;
    var rx = px - v.x, ry = py - v.y;
    var vpx = v.vx - v.angVel * ry;
    var vpy = v.vy + v.angVel * rx;
    var vn = vpx * nx + vpy * ny;
    if (vn < 0) {
      var rxn = rx * ny - ry * nx;          // (r × n)
      var k = 1 / v.mass + (rxn * rxn) / v.inertia;
      var J = -(1 + restitution) * vn / k;
      v.vx += J * nx / v.mass;
      v.vy += J * ny / v.mass;
      v.angVel += J * rxn / v.inertia;
      // Tangentialreibung: Rutschen statt überschlagen
      var tx = -ny, ty = nx;               // Tangente zur Normalen
      var vt = vpx * tx + vpy * ty;
      if (vt !== 0) {
        var rxt = rx * ty - ry * tx;       // (r × t)
        var kt = 1 / v.mass + (rxt * rxt) / v.inertia;
        var Jt = -0.6 * vt / kt;           // 60 % der Tangentialgeschwindigkeit weg
        v.vx += Jt * tx / v.mass;
        v.vy += Jt * ty / v.mass;
        v.angVel += Jt * rxt / v.inertia;
      }
    }
    return true;
  }

  // Raycast-Federung für ein Rad: sucht die Federlänge dHit, bei der das
  // Rad den Boden berührt, und liefert Kontaktpunkt + Kraftdaten.
  function wheelSuspension(v, w, h) {
    var c = Math.cos(v.angle), s = Math.sin(v.angle);
    var ax = v.x + w.lx * c - w.ly * s;     // Ankerpunkt (weltweit)
    var ay = v.y + w.lx * s + w.ly * c;
    var downx = -s, downy = c;              // lokale "nach unten"-Achse

    // Federlänge bei Ruhelage testen: berührt der Boden das Rad dort?
    var px0 = ax + downx * REST, py0 = ay + downy * REST;
    var m0 = groundSlope(px0), L0 = Math.sqrt(1 + m0 * m0);
    var pen0 = ((py0 - groundY(px0)) / L0) + w.r;

    var dHit = REST;
    if (pen0 < 0) {
      w.contact = false;
      w.comp = 0;
      w.load = 0;
      w.dv = REST + DROOP;                  // Rad hängt in der Luft
      w.cx = ax; w.cy = ay;
      w.px = px0; w.py = py0;
      return false;
    }

    // Newton-Iteration: pen(dHit) = 0
    var d = REST;
    for (var i = 0; i < 6; i++) {
      var px = ax + downx * d, py = ay + downy * d;
      var m = groundSlope(px), L = Math.sqrt(1 + m * m);
      var pen = ((py - groundY(px)) / L) + w.r;
      if (Math.abs(pen) < 0.5) break;
      var g = (downy - m * downx) / L;     // Gefälle von pen entlang des Strahls
      if (Math.abs(g) < 0.2) g = g >= 0 ? 0.2 : -0.2;
      d -= pen / g;
      if (d < -20) { d = -20; break; }
      if (d > REST + 60) { d = REST + 60; break; }
    }
    dHit = d;

    var newComp = clamp(REST + 2 - dHit, 0, MAX_COMP + 8);
    var cv = (newComp - w.comp) / h;        // Federgeschwindigkeit
    w.comp = newComp;
    w.dv = clamp(dHit, -20, REST + DROOP);
    w.cx = ax; w.cy = ay;
    w.px = ax + downx * dHit;               // Radmitte bei Kontakt
    w.py = ay + downy * dHit;
    var mt = groundSlope(w.px), Lt = Math.sqrt(1 + mt * mt);
    w.tx = 1 / Lt; w.ty = mt / Lt;         // Tangente in +x-Richtung
    w.contact = true;
    w.load = Math.max(0, v.perf.kSusp * w.comp + v.perf.cSusp * cv);
    return true;
  }

  // Ein Physik-Teilschritt. input = { gas: bool, brake: bool }
  function stepVehicle(v, h, input) {
    if (v.crashed) return;
    var drive = (input.gas ? 1 : 0) - (input.brake ? 1 : 0);
    var c = Math.cos(v.angle), s = Math.sin(v.angle);
    var upx = s, upy = -c;                  // lokale "nach oben"-Achse
    var Fx = 0, Fy = v.mass * GRAV, T = 0;
    var anyContact = false;

    for (var i = 0; i < v.wheels.length; i++) {
      var w = v.wheels[i];
      var contact = wheelSuspension(v, w, h);
      if (contact) {
        anyContact = true;
        // Federkraft auf das Chassis am Anker, entlang "oben"
        var Fsusp = w.load;
        Fx += upx * Fsusp; Fy += upy * Fsusp;
        T += (w.cx - v.x) * (upy * Fsusp) - (w.cy - v.y) * (upx * Fsusp);

        // Geschwindigkeit des Kontaktpunkts
        var rx = w.px - v.x, ry = w.py - v.y;
        var vpx = v.vx - v.angVel * ry;
        var vpy = v.vy + v.angVel * rx;
        var vt = vpx * w.tx + vpy * w.ty;  // tangentiale Geschwindigkeit

        // Antrieb mit Traktionsgrenze + Rollwiderstand
        var Fdrive = drive !== 0
          ? clamp(drive * v.perf.engine, -v.perf.mu * w.load, v.perf.mu * w.load)
          : 0;
        var Froll = -clamp(vt * v.perf.rollK, -ROLL_MAX, ROLL_MAX);
        var Ft = Fdrive + Froll;
        Fx += w.tx * Ft; Fy += w.ty * Ft;
        T += v.perf.torqueK * (rx * (w.ty * Ft) - ry * (w.tx * Ft));
        w.spinV = vt / w.r;

        // Durchschlagen: harter Bodenkontakt
        if (w.comp > MAX_COMP) {
          var mB = groundSlope(w.px), LB = Math.sqrt(1 + mB * mB);
          chassisImpulse(v, w.px - mB * w.r / LB, w.py + w.r / LB, 0.15);
        }
      } else {
        w.spinV *= (1 - 1.5 * h);
      }
      w.spin += w.spinV * h;
    }

    // Rotation: Gas = Nase hoch, Bremse = Nase runter (wie im Vorbild)
    var tilt = (input.brake ? 1 : 0) - (input.gas ? 1 : 0);
    T += tilt * (anyContact ? v.perf.groundTilt : v.perf.airTilt) * v.inertia;

    // Integration (semiplizit Euler)
    v.vx += Fx / v.mass * h;
    v.vy += Fy / v.mass * h;
    v.angVel += T / v.inertia * h;
    var drag = 1 - 0.06 * h;
    v.vx *= drag; v.vy *= drag;
    var sp = Math.hypot(v.vx, v.vy);
    if (sp > 0) {
      var qd = Math.max(0, 1 - (v.perf.dragQuad * sp / v.mass) * h);
      v.vx *= qd; v.vy *= qd;
    }
    if (!anyContact) v.angVel *= 1 - 0.25 * h;
    v.x += v.vx * h;
    v.y += v.vy * h;
    v.angle += v.angVel * h;

    v.airborne = !anyContact;
    v.throttle = drive;

    // Karosserie-Punkte gegen den Boden: Stoßstangen + Dachkanten
    chassisImpulse(v, v.x + 74 * c - 10 * s, v.y + 74 * s + 10 * c, 0.1);
    chassisImpulse(v, v.x - 74 * c - 10 * s, v.y - 74 * s + 10 * c, 0.1);
    chassisImpulse(v, v.x + 36 * c + 40 * s, v.y + 36 * s - 40 * c, 0.1);
    chassisImpulse(v, v.x - 36 * c + 40 * s, v.y - 36 * s - 40 * c, 0.1);

    // Hans' Kopf berührt den Boden → Rennen vorbei
    var hx = v.x + v.headLx * c - v.headLy * s;
    var hy = v.y + v.headLx * s + v.headLy * c;
    if (hy > groundY(hx) - 4) {
      v.crashed = true;
      v.crashReason = 'head';
    }

    // Umgekippt: Camper liegt/seitet (>115°) und bewegt sich kaum → verloren.
    // (Absichtlich ohne Radkontakt-Abfrage: auf dem Dach sind die Räder frei.)
    var norm = Math.atan2(Math.sin(v.angle), Math.cos(v.angle));
    if (Math.abs(norm) > 2.0 &&
        Math.abs(v.vx) < 60 && Math.abs(v.angVel) < 0.8) {
      v.tipTimer += h;
      if (v.tipTimer > 0.7) {
        v.crashed = true;
        v.crashReason = v.crashReason || 'inverted';
      }
    } else {
      v.tipTimer = 0;
    }

    // Sicherheitsnetz
    if (!isFinite(v.x) || !isFinite(v.y) || !isFinite(v.angle)) v.crashed = true;
    if (v.y > groundY(v.x) + 600) v.crashed = true;
  }

  // ------------------------------------------------------------------
  // Werkstatt: Fahrzeuge (Farbpaletten nur aus den CI-Tokens).
  // Fahrwerte (perf) steigen mit dem Preis: teurer = mehr Beschleunigung,
  // mehr Grip, höheres Topspeed, stabiler gedämpfte Federung, besser
  // kontrollierbares Wheelie-Moment (torqueK sinkt → kippt seltener).
  // Steht vor dem Test-Export, damit auch Node-Smoke-Tests sie prüfen.
  // ------------------------------------------------------------------
  var VEHICLES = [
    { id: 'camper', name: 'Camper Hans', price: 0, type: 'van',
      label: 'Camper Hans',
      desc: 'Der treue weiße Wohnmobil-Klassiker.',
      body: C.paper, skirt: C.forest, stripe: C.sun, tent: C.forest,
      perf: { engine: 2000, mu: 1.3, rollK: 1.5,
              kSusp: 110, cSusp: 7,
              airTilt: 8.0, groundTilt: 3.0, dragQuad: 0.0028, torqueK: 0.85 } },
    { id: 'waldschrat', name: 'Waldschrat', price: 150, type: 'suv',
      label: 'Waldschrat',
      desc: 'Grüner SUV mit Geweih – König der Waldwege.',
      body: C.forest, skirt: C.forestDark, stripe: C.wood, tent: C.woodDark,
      perf: { engine: 2300, mu: 1.45, rollK: 1.3,
              kSusp: 120, cSusp: 9,
              airTilt: 9.0, groundTilt: 3.4, dragQuad: 0.0024, torqueK: 0.72 } },
    { id: 'seeblick', name: 'Offroad King', price: 400, type: 'bike',
      label: 'Offroad King',
      desc: 'Super cooles Offroad-Motorrad – Hans fährt vorne.',
      body: C.sun, skirt: C.wood, stripe: C.campfire, tent: C.wood,
      perf: { engine: 2600, mu: 1.6, rollK: 1.1,
              kSusp: 135, cSusp: 11,
              airTilt: 10.5, groundTilt: 3.8, dragQuad: 0.0020, torqueK: 0.62 } },
    { id: 'beerenbus', name: 'Beeren-Bus', price: 900, type: 'berry',
      label: 'Beeren-Bus',
      desc: 'Eine saftige Himbeere auf Rädern.',
      body: C.berry, skirt: C.berry, stripe: C.paper, tent: C.forest,
      perf: { engine: 3000, mu: 1.8, rollK: 0.9,
              kSusp: 150, cSusp: 13,
              airTilt: 12.0, groundTilt: 4.2, dragQuad: 0.0016, torqueK: 0.52 } }
  ];

  // ------------------------------------------------------------------
  // Export für Tests (Node ohne DOM)
  // ------------------------------------------------------------------
  if (typeof window === 'undefined' || !window.document) {
    if (typeof module !== 'undefined' && module.exports) {
      module.exports = {
        groundY: groundY, groundSlope: groundSlope,
        createVehicle: createVehicle, stepVehicle: stepVehicle,
        VEHICLES: VEHICLES,
        C: C, PPM: PPM, GRAV: GRAV
      };
    }
    return;
  }

  // ==================================================================
  // Ab hier: Spiel-Layer (DOM, Rendering, Items, Sound, HUD)
  // ==================================================================
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  function $(id) { return document.getElementById(id); }

  var STATE = 'start'; // start | running | paused | over
  var startX = 160;
  var vehicle = createVehicle(startX);
  var input = { gas: false, brake: false };

  var fuel = 100, mallows = 0;
  var best = { dist: 0, mallows: 0 };
  try {
    var raw = localStorage.getItem('ch-hans-climb-best');
    if (raw) best = JSON.parse(raw);
  } catch (e) { /* localStorage nicht verfügbar – egal */ }

  // Bestenliste: Top 5 mit Namen
  var LB_KEY = 'ch-hans-climb-board';
  var board = [];
  try {
    var rawBoard = localStorage.getItem(LB_KEY);
    if (rawBoard) board = JSON.parse(rawBoard);
  } catch (e) { /* egal */ }
  function saveBoard() {
    try { localStorage.setItem(LB_KEY, JSON.stringify(board)); } catch (e) {}
  }
  function renderBoard(highlightIndex) {
    var ol = $('lb-list');
    if (!ol) return;
    ol.innerHTML = '';
    if (board.length === 0) {
      var empty = document.createElement('li');
      empty.className = 'lb-empty';
      empty.textContent = 'Noch keine Einträge – fahr los und schreib Camping-Geschichte!';
      ol.appendChild(empty);
      return;
    }
    for (var i = 0; i < board.length; i++) {
      var e = board[i];
      var li = document.createElement('li');
      li.className = 'lb-entry' + (i === highlightIndex ? ' lb-fresh' : '');
      var badge = document.createElement('span');
      badge.className = 'ch-badge' + (i === 0 ? ' ch-badge-sun' : '');
      badge.textContent = '#' + (i + 1);
      var name = document.createElement('b');
      name.textContent = e.name;
      var result = document.createElement('span');
      result.className = 'lb-result';
      result.textContent = e.dist + ' m · ' + e.mallows + ' Marshmallows';
      li.appendChild(badge);
      li.appendChild(name);
      li.appendChild(result);
      ol.appendChild(li);
    }
  }
  function boardQualifies(dist) {
    return dist > 0 && (board.length < 5 || dist > board[board.length - 1].dist);
  }
  function boardInsertIndex(dist) {
    var i = 0;
    while (i < board.length && board[i].dist >= dist) i++;
    return i;
  }
  var pendingEntry = null;

  // Marshmallow-Konto: bleibt über alle Runden hinweg erhalten
  var WALLET_KEY = 'ch-hans-climb-wallet';
  var walletTotal = 0;
  try {
    var rawWallet = localStorage.getItem(WALLET_KEY);
    if (rawWallet) walletTotal = JSON.parse(rawWallet).mallows || 0;
  } catch (e) { /* egal */ }
  function saveWallet() {
    try { localStorage.setItem(WALLET_KEY, JSON.stringify({ mallows: walletTotal })); } catch (e) {}
  }
  function updateWalletHUD() {
    var el = $('wallet-total');
    if (el) el.textContent = walletTotal;
  }

  // Werkstatt: Garage-Zustand (Fahrzeugdaten siehe VEHICLES oben)
  var GARAGE_KEY = 'ch-hans-climb-garage';
  var garage = { owned: ['camper'], selected: 'camper' };
  try {
    var rawGarage = localStorage.getItem(GARAGE_KEY);
    if (rawGarage) {
      var g = JSON.parse(rawGarage);
      if (g && g.owned instanceof Array) garage = g;
      if (garage.owned.indexOf('camper') === -1) garage.owned.unshift('camper');
    }
  } catch (e) { /* egal */ }
  function saveGarage() {
    try { localStorage.setItem(GARAGE_KEY, JSON.stringify(garage)); } catch (e) {}
  }
  function vehicleById(id) {
    for (var i = 0; i < VEHICLES.length; i++) {
      if (VEHICLES[i].id === id) return VEHICLES[i];
    }
    return VEHICLES[0];
  }
  function currentVehicle() {
    return vehicleById(garage.selected);
  }
  function buyOrSelect(id) {
    if (garage.selected === id) return;
    var veh = vehicleById(id);
    if (garage.owned.indexOf(id) !== -1) {
      garage.selected = id;
      saveGarage();
      renderStore();
    } else if (walletTotal >= veh.price) {
      walletTotal -= veh.price;
      garage.owned.push(id);
      garage.selected = id;
      saveWallet(); saveGarage();
      renderStore();
      sndBerry();
    }
  }
  function renderStore() {
    updateWalletHUD();
    var grid = $('store-grid');
    if (!grid) return;
    grid.innerHTML = '';
    for (var i = 0; i < VEHICLES.length; i++) {
      var veh = VEHICLES[i];
      var owned = garage.owned.indexOf(veh.id) !== -1;
      var selected = garage.selected === veh.id;
      var card = document.createElement('div');
      card.className = 'ch-card' + (selected ? ' ch-card-sun' : '');

      var cv = document.createElement('canvas');
      cv.width = 220; cv.height = 120;
      cv.className = 'store-preview';
      cv.setAttribute('aria-label', 'Vorschau: ' + veh.name);
      card.appendChild(cv);

      var h = document.createElement('h3');
      h.className = 'ch-h3';
      h.textContent = veh.name;
      card.appendChild(h);

      var p = document.createElement('p');
      p.className = 'ch-lead';
      p.style.fontSize = 'var(--ch-text-sm)';
      p.textContent = veh.desc;
      card.appendChild(p);

      // Fahrwerte: Verbesserung gegenüber dem Camper (Basis-Fahrzeug)
      var base = VEHICLES[0].perf, pf = veh.perf;
      var stats = document.createElement('p');
      stats.style.fontSize = 'var(--ch-text-sm)';
      stats.style.margin = '0 0 var(--ch-space-2xs) 0';
      if (veh.id === 'camper') {
        stats.textContent = 'Basis-Fahrzeug – alle anderen messen sich daran.';
      } else {
        stats.textContent =
          '⚡ +' + Math.round((pf.engine / base.engine - 1) * 100) + ' % Beschleunigung' +
          ' · 🛞 +' + Math.round((pf.mu / base.mu - 1) * 100) + ' % Grip' +
          ' · 💨 +' + Math.round((base.dragQuad / pf.dragQuad - 1) * 100) + ' % Topspeed' +
          ' · 🪂 stabilere Federung';
      }
      card.appendChild(stats);

      var price = document.createElement('span');
      price.className = 'ch-badge' + (owned ? ' ch-badge-forest' : ' ch-badge-wood');
      price.textContent = owned ? ' ✔ gehört dir' : veh.price + ' 🍡';
      price.style.transform = 'rotate(-1deg)';
      card.appendChild(price);

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ch-btn ch-btn-sm';
      if (selected) {
        btn.classList.add('ch-btn-sun');
        btn.textContent = 'Ausgewählt ✓';
        btn.disabled = true;
      } else if (owned) {
        btn.classList.add('ch-btn-primary');
        btn.textContent = 'Auswählen';
        btn.addEventListener('click', (function (vid) {
          return function () { buyOrSelect(vid); };
        })(veh.id));
      } else if (walletTotal >= veh.price) {
        btn.classList.add('ch-btn-primary');
        btn.textContent = 'Kaufen · ' + veh.price + ' 🍡';
        btn.addEventListener('click', (function (vid) {
          return function () { buyOrSelect(vid); };
        })(veh.id));
      } else {
        btn.classList.add('ch-btn-ghost');
        btn.textContent = 'Noch ' + (veh.price - walletTotal) + ' 🍡 nötig';
        btn.disabled = true;
      }
      card.appendChild(btn);

      grid.appendChild(card);
      drawPreview(cv, veh);
    }
  }
  function drawPreview(cv, veh) {
    var g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    g.save();
    g.translate(cv.width / 2, cv.height / 2 + 6);
    g.scale(0.6, 0.6);
    drawStaticWheel(g, -40, 50);
    drawStaticWheel(g, 44, 50);
    drawVehicleShape(g, veh);
    g.restore();
  }

  // Items & Spawner ---------------------------------------------------
  var items = []; // { type: 'mallow'|'berry'|'fuel', x, y, taken }
  var nextMallowX = 420, nextFuelX = 1500, nextBerryX = 2600;
  function spawnAhead() {
    var limit = vehicle.x + 2600;
    while (nextMallowX < limit) {
      var n = 4 + Math.floor(hash(nextMallowX) * 3);
      for (var i = 0; i < n; i++) {
        var ix = nextMallowX + i * 46;
        var arc = Math.sin((i / (n - 1)) * Math.PI) * 42;
        items.push({ type: 'mallow', x: ix, y: groundY(ix) - 48 - arc, taken: false });
      }
      nextMallowX += n * 46 + 320 + hash(nextMallowX * 1.7) * 380;
    }
    while (nextFuelX < limit) {
      items.push({ type: 'fuel', x: nextFuelX, y: groundY(nextFuelX) - 26, taken: false });
      nextFuelX += 1700 + hash(nextFuelX * 2.3) * 900;
    }
    while (nextBerryX < limit) {
      items.push({ type: 'berry', x: nextBerryX, y: groundY(nextBerryX) - 70, taken: false });
      nextBerryX += 2200 + hash(nextBerryX * 3.1) * 2600;
    }
    var prune = cameraX - (W / 2) / camScale - 200;
    items = items.filter(function (it) { return !it.taken && it.x > prune; });
  }

  var particles = [];
  function puff(x, y, color, r) {
    if (particles.length > 120) return;
    particles.push({
      x: x, y: y,
      vx: (Math.random() - 0.5) * 90, vy: -40 - Math.random() * 70,
      r: r, life: 0.6, t: 0, color: color
    });
  }

  // Kamera -------------------------------------------------------------
  var cameraX = vehicle.x + 30, cameraY = vehicle.y - 320, camScale = 1.0;
  // Sichtbarer Weltbereich (cameraX/cameraY = Bildmitte bzw. Fokuszeile)
  function viewLeft() { return cameraX - (W / 2) / camScale - 80; }
  function viewRight() { return cameraX + (W / 2) / camScale + 80; }
  function updateCamera(dt) {
    var speed = Math.min(Math.abs(vehicle.vx), 900);
    // Nur leichter Vorlauf: Fahrzeug bleibt auch bei Tempo nahe der Mitte
    var tx = vehicle.x + 30 + speed * 0.1;
    // Fokus knapp über dem Camper; Boden bleibt beim Fliegen unten sichtbar
    var ty = Math.max(vehicle.y - 40,
      groundY(vehicle.x) - (H * 0.55) / camScale);
    var f = 1 - Math.exp(-dt * 5);
    cameraX += (tx - cameraX) * f;
    cameraY += (ty - cameraY) * f;
    var targetScale = clamp(1.08 - speed * 0.0002, 0.85, 1.08);
    camScale += (targetScale - camScale) * (1 - Math.exp(-dt * 2));
  }

  // Sound (WebAudio, wird beim ersten Klick initialisiert) --------------
  var audio = { ctx: null, master: null, engine: null, engineGain: null, muted: false };
  function initAudio() {
    if (audio.ctx) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audio.ctx = new AC();
      audio.master = audio.ctx.createGain();
      audio.master.gain.value = audio.muted ? 0 : 1;
      audio.master.connect(audio.ctx.destination);
      var osc = audio.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 50;
      var lp = audio.ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 420;
      var g = audio.ctx.createGain(); g.gain.value = 0;
      osc.connect(lp); lp.connect(g); g.connect(audio.master);
      osc.start();
      audio.engine = osc; audio.engineGain = g;
    } catch (e) { audio.ctx = null; }
  }
  function blip(freq, dur, type, vol, when) {
    if (!audio.ctx || audio.muted) return;
    var t0 = audio.ctx.currentTime + (when || 0);
    var o = audio.ctx.createOscillator();
    o.type = type || 'square';
    o.frequency.value = freq;
    var g = audio.ctx.createGain();
    g.gain.setValueAtTime(vol || 0.08, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + (dur || 0.1));
    o.connect(g); g.connect(audio.master);
    o.start(t0); o.stop(t0 + (dur || 0.1) + 0.02);
  }
  function sndCoin() { blip(988, 0.08, 'square', 0.05); blip(1319, 0.12, 'square', 0.05, 0.06); }
  function sndBerry() { blip(660, 0.09, 'triangle', 0.07); blip(880, 0.09, 'triangle', 0.07, 0.08); blip(1175, 0.14, 'triangle', 0.07, 0.16); }
  function sndFuel() { blip(523, 0.1, 'square', 0.06); blip(784, 0.16, 'square', 0.06, 0.09); }
  function sndCrash() { blip(196, 0.4, 'sawtooth', 0.12); blip(147, 0.5, 'sawtooth', 0.1, 0.05); }
  function updateEngineSound() {
    if (!audio.engine) return;
    var speed = Math.min(Math.abs(vehicle.vx), 1200);
    var on = STATE === 'running';
    audio.engine.frequency.value = 45 + speed * 0.11 + ((input.gas || input.brake) ? 22 : 0);
    audio.engineGain.gain.value = on
      ? (0.025 + ((input.gas || input.brake) ? 0.03 : 0) + speed * 0.00002)
      : 0;
  }

  // HUD -----------------------------------------------------------------
  var elDist = $('stat-dist'), elMallow = $('stat-mallow'), elBest = $('stat-best');
  var elMallowStat = elMallow.parentElement;
  var elFuelBar = $('fuel-bar'), elFuelProgress = $('fuel-progress');
  var elBadge = $('badge-status');
  var elStageCard = document.querySelector('.ch-card.ch-card-tight');
  function pulse(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }
  function updateHUD() {
    elDist.textContent = Math.max(0, Math.floor((vehicle.x - startX) / PPM));
    elMallow.textContent = mallows;
    elBest.textContent = best.dist;
    var pct = clamp(fuel, 0, 100);
    elFuelBar.style.width = pct + '%';
    elFuelProgress.setAttribute('aria-valuenow', String(Math.round(pct)));
    elFuelBar.classList.toggle('low', pct < 25);
  }

  // Overlays -------------------------------------------------------------
  var ovStart = $('overlay-start'), ovPause = $('overlay-pause'), ovOver = $('overlay-over');
  function show(el, on) { el.hidden = !on; }

  var quotes = [
    'Hans sagt: Kopf oben – beim nächsten Mal!',
    'Hans sagt: Der Weg ist das Ziel. Und der Weg war steil.',
    'Hans sagt: Jeder Camper darf mal rutschen.',
    'Hans sagt: Pause, Kaffee, dann nochmal!'
  ];

  function gameOver(title, text) {
    if (STATE === 'over') return;
    STATE = 'over';
    sndCrash();
    pulse(elStageCard, 'ch-shake');
    saveWallet();                       // Marshmallow-Konto dieser Runde sichern
    renderStore();                     // Werkstatt-Preise/Buttons aktualisieren
    var dist = Math.max(0, Math.floor((vehicle.x - startX) / PPM));
    var record = dist > best.dist;
    if (record) {
      best.dist = dist;
      best.mallows = Math.max(best.mallows, mallows);
      try { localStorage.setItem('ch-hans-climb-best', JSON.stringify(best)); } catch (e) {}
    }
    $('over-title').textContent = title;
    $('over-text').textContent = text;
    $('over-stats').textContent =
      'Du bist ' + dist + ' m gekommen und hast ' + mallows + ' Marshmallows eingesammelt.';
    $('badge-record').hidden = !record;
    if (record) pulse($('badge-record'), 'ch-bounce');
    $('over-quote').textContent = quotes[Math.floor(Math.random() * quotes.length)];
    show(ovOver, true);

    // Bestenlisten-Eintrag anbieten, wenn die Fahrt unter die Top 5 reicht
    if (boardQualifies(dist)) {
      pendingEntry = { dist: dist, mallows: mallows };
      $('entry-rank').textContent =
        'Du kommst auf Platz ' + (boardInsertIndex(dist) + 1) + ' der Bestenliste!';
      show($('entry-box'), true);
      setTimeout(function () { $('entry-name').focus(); }, 60);
    } else {
      pendingEntry = null;
      show($('entry-box'), false);
    }

    elBadge.textContent = 'Vorbei';
    elBadge.className = 'ch-badge ch-badge-fire';
    updateHUD();
  }

  function resetGame() {
    // Gedrückt gebliebene Tasten (z. B. Gas beim Crash, keyup ging während des
    // Overlays verloren) dürfen beim Neustart nicht weiterwirken.
    input.gas = false; input.brake = false;
    vehicle = createVehicle(startX, currentVehicle().perf);
    fuel = 100; mallows = 0;
    items = []; particles = [];
    nextMallowX = 420; nextFuelX = 1500; nextBerryX = 2600;
    cameraX = vehicle.x + 30;
    cameraY = vehicle.y - 320;
    camScale = 1.0;
    spawnAhead();
    updateHUD();
  }

  function startRun() {
    initAudio();
    if (audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume();
    resetGame();
    STATE = 'running';
    show(ovStart, false); show(ovOver, false); show(ovPause, false);
    pendingEntry = null;
    show($('entry-box'), false);
    elBadge.textContent = 'Unterwegs';
    elBadge.className = 'ch-badge ch-badge-forest';
  }

  function togglePause() {
    if (STATE === 'running') {
      STATE = 'paused';
      show(ovPause, true);
      elBadge.textContent = 'Pause';
      elBadge.className = 'ch-badge ch-badge-sun';
    } else if (STATE === 'paused') {
      STATE = 'running';
      show(ovPause, false);
      elBadge.textContent = 'Unterwegs';
      elBadge.className = 'ch-badge ch-badge-forest';
    }
  }

  // Bestmarke zurücksetzen (Knopf oder index.html?reset=1)
  function resetBest() {
    best = { dist: 0, mallows: 0 };
    try { localStorage.setItem('ch-hans-climb-best', JSON.stringify(best)); } catch (e) {}
    updateHUD();
  }

  // Eingabe ----------------------------------------------------------------
  // Tastatursteuerung pausieren, während der Spieler in ein Feld tippt
  // (z. B. Namenseingabe der Bestenliste) – sonst schluckt "A" die Bremse.
  function isTypingTarget(e) {
    return e.target && (e.target.tagName === 'INPUT' ||
      e.target.tagName === 'TEXTAREA' || e.target.isContentEditable);
  }
  document.addEventListener('keydown', function (e) {
    if (isTypingTarget(e)) return;
    switch (e.key) {
      case 'ArrowRight': case 'd': case 'D':
        input.gas = true; e.preventDefault(); break;
      case 'ArrowLeft': case 'a': case 'A':
        input.brake = true; e.preventDefault(); break;
      case 'p': case 'P':
        if (STATE === 'running' || STATE === 'paused') togglePause(); break;
      case 'r': case 'R':
        if (STATE !== 'start') startRun(); break;
      case ' ':
        if (STATE === 'start') { startRun(); e.preventDefault(); }
        break;
      case 'Escape':
        if (STATE === 'running') togglePause(); break;
    }
  });
  document.addEventListener('keyup', function (e) {
    // Loslassen immer verarbeiten – auch wenn gerade ein Eingabefeld (z. B. die
    // Bestenlisten-Namenseingabe nach einem Crash) den Fokus hat. Sonst bleibt
    // der letzte Tastenbefehl "hängen" und das Fahrzeug fährt beim Neustart los.
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') input.gas = false;
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') input.brake = false;
  });
  function bindPedal(el, prop) {
    var set = function (on) {
      return function (ev) { ev.preventDefault(); input[prop] = on; el.blur(); };
    };
    el.addEventListener('pointerdown', set(true));
    el.addEventListener('pointerup', set(false));
    el.addEventListener('pointerleave', set(false));
    el.addEventListener('pointercancel', set(false));
    el.addEventListener('keydown', function (ev) {
      if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); input[prop] = true; }
    });
    el.addEventListener('keyup', function (ev) {
      if (ev.key === ' ' || ev.key === 'Enter') input[prop] = false;
    });
    el.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
  }
  bindPedal($('pedal-gas'), 'gas');
  bindPedal($('pedal-brake'), 'brake');

  $('btn-start').addEventListener('click', startRun);
  $('btn-restart').addEventListener('click', startRun);
  $('btn-resume').addEventListener('click', togglePause);
  $('btn-pause').addEventListener('click', function () {
    if (STATE === 'running' || STATE === 'paused') togglePause();
  });
  $('btn-mute').addEventListener('click', function () {
    audio.muted = !audio.muted;
    if (audio.master) audio.master.gain.value = audio.muted ? 0 : 1;
    this.textContent = audio.muted ? '🔇 Ton aus' : '🔊 Ton an';
    this.setAttribute('aria-pressed', String(audio.muted));
  });
  $('btn-reset-best').addEventListener('click', function () {
    resetBest();
    this.blur();
  });
  // Bestenliste: Eintrag speichern
  function savePendingEntry() {
    if (!pendingEntry) return;
    var name = ($('entry-name').value || '').trim() || 'Hans';
    var entry = { name: name, dist: pendingEntry.dist, mallows: pendingEntry.mallows };
    var idx = boardInsertIndex(entry.dist);
    board.splice(idx, 0, entry);
    if (board.length > 5) board.length = 5;
    saveBoard();
    pendingEntry = null;
    show($('entry-box'), false);
    renderBoard(idx);
  }
  $('btn-save-entry').addEventListener('click', savePendingEntry);
  $('entry-name').addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter') { ev.preventDefault(); savePendingEntry(); }
  });
  $('btn-clear-board').addEventListener('click', function () {
    board = [];
    saveBoard();
    renderBoard();
    this.blur();
  });
  // index.html?reset=1 löscht die Bestmarke einmalig beim Laden
  if (window.location.search.indexOf('reset=1') !== -1) {
    resetBest();
    try {
      window.history.replaceState(null, '', window.location.pathname);
    } catch (e) { /* file:// ohne history-API – egal */ }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && STATE === 'running') togglePause();
  });
  window.addEventListener('pagehide', saveWallet);

  // Spiel-Logik (pro Frame) -------------------------------------------------
  var lowFuelWarned = false;
  function updateGame(dt) {
    var h = 1 / 240;
    var steps = Math.min(16, Math.max(1, Math.ceil(dt / h)));
    var sh = dt / steps;
    for (var i = 0; i < steps; i++) {
      stepVehicle(vehicle, sh, input);
      if (vehicle.crashed) break;
    }

    spawnAhead();
    updateCamera(dt);

    // Items einsammellen
    for (var k = 0; k < items.length; k++) {
      var it = items[k];
      if (it.taken) continue;
      var dx = it.x - vehicle.x, dy = it.y - vehicle.y;
      var reach = it.type === 'fuel' ? 60 : 52;
      if (dx * dx + dy * dy < reach * reach) {
        it.taken = true;
        if (it.type === 'mallow') {
          mallows++; walletTotal += 1; sndCoin(); pulse(elMallowStat, 'ch-bounce');
          updateWalletHUD();
        } else if (it.type === 'berry') {
          mallows += 5; walletTotal += 5; sndBerry(); pulse(elMallowStat, 'ch-bounce');
          updateWalletHUD();
        } else {
          fuel = clamp(fuel + 35, 0, 100); sndFuel();
          pulse(elFuelProgress, 'ch-bounce');
          lowFuelWarned = fuel > 25 ? false : lowFuelWarned;
        }
      }
    }

    // Treibstoff
    var usage = 0.35 + ((input.gas || input.brake) ? 2.6 : 0);
    fuel = clamp(fuel - usage * dt, 0, 100);
    if (fuel < 25 && !lowFuelWarned) {
      lowFuelWarned = true;
      blip(880, 0.12, 'square', 0.06); blip(880, 0.12, 'square', 0.06, 0.2);
    }
    if (fuel <= 0) {
      gameOver('Trocken wie Hans\' Kaffeekanne',
        'Der Tank ist leer! Ab hier heißt es: schieben oder nochmal.');
    } else if (vehicle.crashed) {
      if (vehicle.crashReason === 'inverted') {
        gameOver('Umgekippt!',
          'Der Camper liegt auf dem Dach – Hans hat aufgegeben und winkt mit den Beinen.');
      } else {
        gameOver('Ups!',
          'Hans ist mit dem Kopf voran im Schnee gelandet. Lag vielleicht an der Glätte.');
      }
    }

    // Partikel
    for (var p = particles.length - 1; p >= 0; p--) {
      var pt = particles[p];
      pt.t += dt;
      if (pt.t > pt.life) { particles.splice(p, 1); continue; }
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      pt.vy += 60 * dt;
    }
    if (vehicle.crashed) {
      // ein paar "Sterne" am Crashpunkt
      for (var s = 0; s < 6; s++) {
        puff(vehicle.x + (Math.random() - 0.5) * 120,
             vehicle.y - 20 + (Math.random() - 0.5) * 60,
             s % 2 ? C.sun : C.sunSoft, 6 + Math.random() * 5);
      }
    } else {
      for (var wi = 0; wi < vehicle.wheels.length; wi++) {
        var w = vehicle.wheels[wi];
        if (w.contact && ((input.gas || input.brake) || Math.abs(w.spinV * w.r) > 420)) {
          if (Math.random() < 0.5) {
            puff(w.px, w.py + w.r * 0.7, C.woodSoft, 5 + Math.random() * 6);
          }
        }
      }
      if (input.gas && Math.random() < 0.25) {
        var c1 = Math.cos(vehicle.angle), s1 = Math.sin(vehicle.angle);
        puff(vehicle.x - 74 * c1 + 6 * s1, vehicle.y - 74 * s1 - 6 * c1 + 10,
             C.skySoft, 4);
      }
    }

    updateEngineSound();
    updateHUD();
  }

  // ======================================================================
  // Rendering
  // ======================================================================
  var hansImg = new Image();
  hansImg.src = 'images/character/hans-standing.png';
  // Fahrer-Ausschnitt: nur Kopf & Schulter (Nutzerwunsch; Quelle 383x631,
  // Kopf liegt bei x 116..238 / y 29..170 laut Bildanalyse)
  var HANS_CROP = { x: 105, y: 20, w: 155, h: 155 };

  var clouds = [];
  for (var ci = 0; ci < 6; ci++) {
    clouds.push({ x: hash(ci * 7.3) * 3000, y: 40 + hash(ci * 3.1) * 160, s: 0.7 + hash(ci * 9.7) * 0.9 });
  }
  var time = 0;

  // Schneeflocken (X-mas Edition) – deterministisch via hash(), fallen immer,
  // auch im Menü und in der Pause. Bei prefers-reduced-motion deaktiviert.
  var snowOK = true;
  try {
    snowOK = !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (e) { /* matchMedia fehlt → schneien lassen */ }
  var flakes = [];
  for (var fi = 0; fi < 110; fi++) {
    flakes.push({
      x: hash(fi * 2.9) * W, y: hash(fi * 5.3) * H,
      r: 1.6 + hash(fi * 7.1) * 2.4,           // Größe = Tiefenebene
      v: 30 + hash(fi * 3.7) * 60,             // Fallgeschwindigkeit
      ph: hash(fi * 9.2) * 6.28,               // Schwingungsphase (Treiben)
      par: 0.15 + hash(fi * 4.6) * 0.35        // Parallaxe zur Kamera
    });
  }
  var lastCamX = cameraX;
  function stepSnow(dt) {
    var wind = Math.sin(time * 0.5) * 16;
    var camDX = cameraX - lastCamX; lastCamX = cameraX;
    for (var si = 0; si < flakes.length; si++) {
      var fl = flakes[si];
      fl.y += fl.v * dt;
      fl.x += (Math.sin(time * 1.7 + fl.ph) * 12 + wind) * dt - camDX * fl.par;
      if (fl.y > H + 10) { fl.y = -10; fl.x = (fl.x * 1.3 + 137) % W; }
      if (fl.x < -20) fl.x += W + 40; else if (fl.x > W + 20) fl.x -= W + 40;
    }
  }
  function drawSnow() {
    if (!snowOK) return;
    ctx.fillStyle = C.snow;
    for (var si = 0; si < flakes.length; si++) {
      var fl = flakes[si];
      ctx.globalAlpha = 0.45 + fl.r * 0.16;
      ctx.beginPath(); ctx.arc(fl.x, fl.y, fl.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawSky() {
    ctx.fillStyle = C.sky;
    ctx.fillRect(0, 0, W, H);
    // Sonne (Sticker-Stil)
    ctx.fillStyle = C.sun;
    ctx.strokeStyle = C.night; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(1120, 110, 52, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Wolken (driften langsam)
    ctx.fillStyle = C.paper;
    for (var i = 0; i < clouds.length; i++) {
      var cl = clouds[i];
      var sx = ((cl.x - cameraX * 0.25 - time * 8) % 3600 + 3600) % 3600 - 600;
      if (sx < -300 || sx > W + 300) continue;
      var sy = cl.y - cameraY * 0.06;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(cl.s, cl.s);
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.arc(38, 8, 26, 0, Math.PI * 2);
      ctx.arc(-38, 10, 24, 0, Math.PI * 2);
      ctx.arc(6, 16, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // Ferne Hügellinien (flache Farben, ohne Gradient) – winterlich: eisige
    // Fernhügel und verschneite Nahhügel (X-mas Edition)
    ctx.fillStyle = C.skySoft;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (var x = 0; x <= W; x += 20) {
      var wx = x + cameraX * 0.5;
      var hy = 430 - cameraY * 0.2 + Math.sin(wx * 0.002) * 70 + Math.sin(wx * 0.006 + 1) * 30;
      ctx.lineTo(x, hy);
    }
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    ctx.fillStyle = C.paper;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (var x2 = 0; x2 <= W; x2 += 20) {
      var wx2 = x2 + cameraX * 0.7;
      var hy2 = 500 - cameraY * 0.1 + Math.sin(wx2 * 0.003 + 2) * 50 + Math.sin(wx2 * 0.008) * 18;
      ctx.lineTo(x2, hy2);
    }
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  }

  function drawTerrain() {
    var left = viewLeft(), right = viewRight();
    var bottom = cameraY + (H * 0.62) / camScale + 60;
    // Erde
    ctx.fillStyle = C.wood;
    ctx.beginPath();
    ctx.moveTo(left, groundY(left));
    for (var x = left; x <= right; x += 7) ctx.lineTo(x, groundY(x));
    ctx.lineTo(right, bottom); ctx.lineTo(left, bottom);
    ctx.closePath(); ctx.fill();
    // dunklere Erdschicht
    ctx.fillStyle = C.woodDark;
    ctx.beginPath();
    ctx.moveTo(left, groundY(left) + 60);
    for (var x3 = left; x3 <= right; x3 += 7) ctx.lineTo(x3, groundY(x3) + 60);
    ctx.lineTo(right, bottom); ctx.lineTo(left, bottom);
    ctx.closePath(); ctx.fill();
    // Schneeband (X-mas Edition): frisch präparierte Piste statt Gras
    ctx.fillStyle = C.snow;
    ctx.beginPath();
    ctx.moveTo(left, groundY(left));
    for (var x4 = left; x4 <= right; x4 += 7) ctx.lineTo(x4, groundY(x4));
    for (var x5 = right; x5 >= left; x5 -= 7) ctx.lineTo(x5, groundY(x5) - 20);
    ctx.closePath(); ctx.fill();
    // dicke Kontur (Sticker-Look)
    ctx.strokeStyle = C.night; ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(left, groundY(left));
    for (var x6 = left; x6 <= right; x6 += 7) ctx.lineTo(x6, groundY(x6));
    ctx.stroke();
  }

  function drawDecorations() {
    var cell = 150;
    var from = Math.floor(viewLeft() / cell);
    var to = Math.ceil(viewRight() / cell);
    for (var i = from; i <= to; i++) {
      var r = hash(i * 13.7);
      var x = i * cell + r * 90;
      var y = groundY(x);
      if (r < 0.34) {                       // Baum
        var hgt = 46 + hash(i * 4.4) * 34;
        ctx.fillStyle = C.woodDark;
        ctx.strokeStyle = C.night; ctx.lineWidth = 3;
        ctx.fillRect(x - 4, y - hgt, 9, hgt + 6);
        ctx.strokeRect(x - 4, y - hgt, 9, hgt + 6);
        ctx.fillStyle = C.forestDark;
        ctx.beginPath();
        ctx.arc(x, y - hgt - 6, 20, 0, Math.PI * 2);
        ctx.arc(x - 13, y - hgt + 6, 13, 0, Math.PI * 2);
        ctx.arc(x + 13, y - hgt + 6, 13, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        // Weihnachtsbaum: Lichterkette, Stern und Schneehaube (X-mas Edition)
        var lightCols = [C.sun, C.berry, C.campfire];
        for (var li = 0; li < 5; li++) {
          ctx.fillStyle = lightCols[li % 3];
          ctx.beginPath();
          ctx.arc(x - 10 + li * 5, y - hgt - 10 + Math.abs(li - 2) * 6, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = C.sun;
        ctx.strokeStyle = C.night; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y - hgt - 27, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = C.paper;
        ctx.beginPath();
        ctx.arc(x - 5, y - hgt - 13, 7, 0, Math.PI * 2);
        ctx.arc(x + 6, y - hgt - 11, 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (r < 0.46) {                // Zelt
        ctx.fillStyle = C.campfire;
        ctx.strokeStyle = C.night; ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x - 20, y + 4);
        ctx.lineTo(x, y - 26);
        ctx.lineTo(x + 20, y + 4);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = C.paper;
        ctx.beginPath();
        ctx.moveTo(x - 7, y + 4);
        ctx.lineTo(x, y - 12);
        ctx.lineTo(x + 7, y + 4);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
      } else if (r < 0.62) {                // Geschenke unterm Baum (X-mas Edition)
        for (var f = 0; f < 2; f++) {
          var gx = x + f * 18 + hash(i * 8 + f) * 10;
          var gy = groundY(gx) - 8;
          ctx.fillStyle = (f % 2) ? C.berry : C.campfire;
          ctx.strokeStyle = C.night; ctx.lineWidth = 3;
          ctx.fillRect(gx - 8, gy - 14, 16, 14);
          ctx.strokeRect(gx - 8, gy - 14, 16, 14);
          ctx.fillStyle = C.paper;                 // Schleifenband
          ctx.fillRect(gx - 2, gy - 14, 4, 14);
          ctx.fillStyle = C.sun;                   // Schleife
          ctx.beginPath();
          ctx.arc(gx - 3, gy - 14, 3.5, 0, Math.PI * 2);
          ctx.arc(gx + 3, gy - 14, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (r < 0.72) {                // Busch
        ctx.fillStyle = C.forestSoft;
        ctx.strokeStyle = C.night; ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y - 8, 12, 0, Math.PI * 2);
        ctx.arc(x + 12, y - 4, 9, 0, Math.PI * 2);
        ctx.arc(x - 12, y - 4, 9, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = C.paper;                   // Schneehaube (X-mas Edition)
        ctx.beginPath();
        ctx.arc(x - 2, y - 15, 8, 0, Math.PI * 2);
        ctx.arc(x + 12, y - 10, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function roundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawItems() {
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.taken || it.x < viewLeft() - 40 || it.x > viewRight() + 40) continue;
      var bob = Math.sin(time * 3 + it.x * 0.05) * 4;
      ctx.strokeStyle = C.night;
      if (it.type === 'mallow') {
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(it.x, it.y + 26); ctx.lineTo(it.x, it.y + 6); ctx.stroke();
        ctx.fillStyle = C.paper;
        roundedRect(it.x - 9, it.y - 7 + bob, 18, 15, 5);
        ctx.fill(); ctx.stroke();
      } else if (it.type === 'berry') {
        ctx.lineWidth = 3;
        ctx.fillStyle = C.berry;
        ctx.beginPath(); ctx.arc(it.x, it.y + bob, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = C.forest;
        ctx.beginPath();
        ctx.ellipse(it.x + 4, it.y - 9 + bob, 5, 2.5, -0.5, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = C.paper;
        ctx.beginPath(); ctx.arc(it.x - 3, it.y - 3 + bob, 2.2, 0, Math.PI * 2); ctx.fill();
      } else {                              // Fuel-Kanister
        ctx.lineWidth = 3;
        ctx.fillStyle = C.campfire;
        roundedRect(it.x - 11, it.y - 13 + bob, 22, 26, 4);
        ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(it.x - 5, it.y - 13 + bob); ctx.lineTo(it.x + 5, it.y - 13 + bob); ctx.stroke();
        ctx.fillStyle = C.paper;
        roundedRect(it.x - 6, it.y - 4 + bob, 12, 10, 2);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = C.night;
        ctx.font = '700 9px Nunito, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('F', it.x, it.y + 1 + bob);
      }
    }
  }

  function drawWheel(w) {
    var c = Math.cos(vehicle.angle), s = Math.sin(vehicle.angle);
    var wx = w.cx + (-s) * w.dv, wy = w.cy + c * w.dv;
    // Federbein
    ctx.strokeStyle = C.night; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(w.cx, w.cy); ctx.lineTo(wx, wy); ctx.stroke();
    // Reifen
    ctx.fillStyle = C.night;
    ctx.beginPath(); ctx.arc(wx, wy, w.r, 0, Math.PI * 2); ctx.fill();
    // Felge
    ctx.fillStyle = C.paper;
    ctx.beginPath(); ctx.arc(wx, wy, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = C.night; ctx.lineWidth = 3; ctx.stroke();
    // Speichen
    ctx.lineWidth = 3;
    for (var i = 0; i < 4; i++) {
      var a = w.spin + i * Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + Math.cos(a) * 9, wy + Math.sin(a) * 9);
      ctx.stroke();
    }
    ctx.fillStyle = C.sun;
    ctx.beginPath(); ctx.arc(wx, wy, 3.5, 0, Math.PI * 2); ctx.fill();
  }

  function drawStaticWheel(g, x, y) {
    g.strokeStyle = C.night; g.lineWidth = 5;
    g.beginPath(); g.moveTo(x, 30); g.lineTo(x, y); g.stroke();
    g.fillStyle = C.night;
    g.beginPath(); g.arc(x, y, WHEEL_R, 0, Math.PI * 2); g.fill();
    g.fillStyle = C.paper;
    g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.fill();
    g.strokeStyle = C.night; g.lineWidth = 3; g.stroke();
    g.fillStyle = C.sun;
    g.beginPath(); g.arc(x, y, 3.5, 0, Math.PI * 2); g.fill();
  }

  // roundedRect auf einem beliebigen Kontext (die Spiel-Version nutzt `ctx`)
  function roundedRectOn(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  // Wohnmobil-Karosserie in lokale Koordinaten (für Spiel UND Store-Vorschau).
  // pal = { body, skirt, stripe, tent } aus den CI-Tokens.
  function drawVanBody(g, pal) {
    g.lineWidth = 4;
    g.strokeStyle = C.night;

    // Hohe Box mit gerundetem Heck, flachem Dach und schräger Front
    g.fillStyle = pal.body;
    g.beginPath();
    g.moveTo(-72, 36);
    g.lineTo(-75, -22);
    g.arcTo(-75, -34, -64, -34, 10);
    g.lineTo(30, -36);
    g.lineTo(66, -14);
    g.arcTo(74, -6, 74, 4, 8);
    g.lineTo(74, 22);
    g.arcTo(74, 36, 64, 36, 8);
    g.lineTo(-64, 36);
    g.arcTo(-72, 36, -72, 28, 8);
    g.closePath();
    g.fill(); g.stroke();

    // Unterbau/Stoßfänger
    g.fillStyle = pal.skirt;
    g.beginPath();
    g.moveTo(-73, 20);
    g.lineTo(74, 20);
    g.lineTo(74, 26);
    g.arcTo(74, 36, 64, 36, 8);
    g.lineTo(-64, 36);
    g.arcTo(-72, 36, -72, 28, 8);
    g.closePath();
    g.fill();
    g.lineWidth = 3; g.stroke();
    g.lineWidth = 4;

    // Zierstreifen
    g.fillStyle = pal.stripe;
    roundedRectOn(g, -71, 12, 143, 5, 2.5);
    g.fill();
    g.lineWidth = 2.5; g.stroke();
    g.lineWidth = 4;

    // Schneekappe auf dem Dach (X-mas Edition)
    g.fillStyle = C.snow;
    roundedRectOn(g, -66, -45, 94, 10, 5);
    g.fill();
    g.lineWidth = 3; g.stroke();
    g.lineWidth = 4;

    // Windschutzscheibe (schräg, wie beim Transporter)
    g.save();
    g.translate(47, -21);
    g.rotate(0.55);
    g.fillStyle = C.sky;
    roundedRectOn(g, -15, -13, 30, 24, 5);
    g.fill();
    g.lineWidth = 3; g.stroke();
    g.restore();

    // Fahrerfenster mit Hans (nur Kopf & Schulter)
    g.fillStyle = C.skySoft;
    roundedRectOn(g, -33, -29, 38, 32, 8);
    g.fill();
    g.lineWidth = 3; g.stroke();
    if (hansImg.complete && hansImg.naturalWidth > 0) {
      g.drawImage(hansImg,
        HANS_CROP.x, HANS_CROP.y, HANS_CROP.w, HANS_CROP.h,
        -32, -29, 33, 33);
    }

    // Wohnbereich-Fenster hinten
    g.fillStyle = C.skySoft;
    roundedRectOn(g, -69, -26, 26, 18, 5);
    g.fill();
    g.lineWidth = 3; g.stroke();

    // Dach: Klimaanlage + Reling + Zeltrolle
    g.fillStyle = C.paper;
    roundedRectOn(g, -60, -44, 26, 10, 3);
    g.fill();
    g.lineWidth = 3; g.stroke();
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(-32, -40); g.lineTo(24, -40); g.stroke();
    g.fillStyle = pal.tent;
    g.beginPath(); g.ellipse(-12, -46, 22, 7, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath();
    g.moveTo(8, -40); g.lineTo(10, -32);
    g.moveTo(-32, -40); g.lineTo(-34, -32);
    g.stroke();
    g.lineWidth = 4;

    // Scheinwerfer + Rücklicht
    g.fillStyle = C.sun; g.lineWidth = 2;
    g.beginPath(); g.arc(69, -2, 6.5, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = C.campfire;
    roundedRectOn(g, -79, -22, 6, 12, 2); g.fill(); g.stroke();

    // Türlinie + Griff
    g.strokeStyle = C.night; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(5, 3); g.lineTo(5, 32); g.stroke();
    g.fillStyle = C.night;
    roundedRectOn(g, 8, 6, 7, 3, 1.5); g.fill();

    // Beschriftung in Hans' Handschrift
    g.fillStyle = C.night;
    g.font = '700 15px Caveat, cursive';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(pal.label || 'Camper Hans', 38, 28);
  }

  function drawVehicle() {
    var v = vehicle;
    drawWheel(v.wheels[0]);
    drawWheel(v.wheels[1]);

    ctx.save();
    ctx.translate(v.x, v.y);
    ctx.rotate(v.angle);
    drawVehicleShape(ctx, currentVehicle());
    ctx.restore();
  }

  // Dispatcher: jedes Fahrzeug zeichnet seine eigene Karosserie
  function drawVehicleShape(g, veh) {
    if (veh.type === 'suv') drawSuvBody(g, veh);
    else if (veh.type === 'berry') drawBerryBody(g, veh);
    else if (veh.type === 'bike') drawBikeBody(g, veh);
    else drawVanBody(g, veh);
  }

  // Beeren-Bus: eine saftige Himbeere auf Rädern.
  // Beerenkörper + Steinchen-Reihen (Drupeletten), Stiel & Blätter oben.
  function drawBerryBody(g, pal) {
    g.lineWidth = 4;
    g.strokeStyle = C.night;

    // Beerenkörper
    g.fillStyle = pal.body;
    g.beginPath();
    g.moveTo(-64, 2);
    g.bezierCurveTo(-70, -26, -42, -36, 0, -36);
    g.bezierCurveTo(42, -36, 70, -26, 64, 2);
    g.quadraticCurveTo(0, 18, -64, 2);
    g.closePath();
    g.fill(); g.stroke();

    // Steinchen in Reihen
    g.fillStyle = C.berrySoft;
    g.lineWidth = 2;
    var rows = [
      { y: -26, xs: [-38, -13, 13, 38] },
      { y: -12, xs: [-50, -25, 0, 25, 50] },
      { y: 2, xs: [-40, -14, 14, 40] }
    ];
    for (var r = 0; r < rows.length; r++) {
      for (var i = 0; i < rows[r].xs.length; i++) {
        g.beginPath();
        g.arc(rows[r].xs[i], rows[r].y, 9, 0, Math.PI * 2);
        g.fill(); g.stroke();
      }
    }
    g.lineWidth = 4;

    // Stiel + Blätter (Kelch) oben
    g.fillStyle = C.wood;
    roundedRectOn(g, -2.5, -48, 5, 14, 2);
    g.fill();
    g.lineWidth = 2.5; g.stroke();
    g.fillStyle = C.forest;
    g.lineWidth = 2.5;
    g.beginPath(); g.ellipse(-13, -40, 12, 5, -0.35, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(13, -40, 12, 5, 0.35, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(0, -44, 13, 5, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.lineWidth = 4;

    // Scheinwerfer + Rücklicht
    g.fillStyle = C.sun; g.lineWidth = 2;
    g.beginPath(); g.arc(60, -10, 5.5, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = C.campfire;
    roundedRectOn(g, -68, -12, 5, 11, 2); g.fill(); g.stroke();

    // Namensschild
    g.fillStyle = C.paper;
    roundedRectOn(g, -30, 5, 60, 15, 7);
    g.fill();
    g.lineWidth = 3; g.stroke();
    g.fillStyle = C.night;
    g.font = '700 13px Caveat, cursive';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('Beeren-Bus', 0, 13);
  }

  // Offroad King: cooles Cross-Motorrad mit Hans vorne auf dem Sitz.
  function drawBikeBody(g, pal) {
    g.strokeStyle = C.night;

    // Rahmenrohre
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(30, -26); g.lineTo(46, 46);        // Frontgabel
    g.moveTo(34, 2); g.lineTo(-28, 8);          // Unterbau
    g.moveTo(-18, 8); g.lineTo(-40, 46);        // Schwinge
    g.moveTo(30, -20); g.lineTo(-8, -14);       // Oberrohr
    g.stroke();

    // Motorblock mit Pappe-Bolzen
    g.fillStyle = C.night;
    roundedRectOn(g, -22, 4, 32, 18, 4);
    g.fill();
    g.fillStyle = C.paper;
    g.beginPath(); g.arc(-12, 13, 2.5, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(0, 13, 2.5, 0, Math.PI * 2); g.fill();

    // Auspuff (Nacht-Outline + Papier-Füllung)
    g.beginPath(); g.moveTo(-20, 20); g.lineTo(-38, 30); g.strokeStyle = C.night;
    g.lineWidth = 6; g.stroke();
    g.strokeStyle = C.paper; g.lineWidth = 3; g.stroke();

    // Tank (Sonne) mit Flamme (Campfire)
    g.save();
    g.translate(8, -20);
    g.rotate(-0.12);
    g.fillStyle = pal.body;
    roundedRectOn(g, -14, -8, 34, 15, 7);
    g.fill();
    g.lineWidth = 3; g.stroke();
    g.fillStyle = pal.stripe;
    g.beginPath(); g.ellipse(2, 0, 5, 3.5, 0, 0, Math.PI * 2); g.fill();
    g.restore();

    // Sitz
    g.fillStyle = C.night;
    g.strokeStyle = C.night;
    roundedRectOn(g, -34, -22, 26, 9, 4);
    g.fill();
    g.lineWidth = 3; g.stroke();

    // Kotflügel (Nacht-Outline + Holz-Füllung)
    g.strokeStyle = C.night; g.lineWidth = 8;
    g.beginPath(); g.arc(44, 50, 33, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
    g.beginPath(); g.arc(-40, 50, 33, Math.PI * 1.2, Math.PI * 1.8); g.stroke();
    g.strokeStyle = pal.tent; g.lineWidth = 4.5;
    g.beginPath(); g.arc(44, 50, 33, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
    g.beginPath(); g.arc(-40, 50, 33, Math.PI * 1.2, Math.PI * 1.8); g.stroke();

    // Lenker + Scheinwerfer + Rücklicht
    g.strokeStyle = C.night; g.lineWidth = 4;
    g.beginPath(); g.moveTo(28, -26); g.lineTo(36, -36); g.stroke();
    g.fillStyle = C.sun;
    g.beginPath(); g.arc(38, -30, 4.5, 0, Math.PI * 2); g.fill();
    g.lineWidth = 2; g.stroke();
    g.fillStyle = C.campfire;
    roundedRectOn(g, -47, -14, 5, 9, 2); g.fill(); g.stroke();

    // Hans sitzt vorne auf dem Bike (Kopf & Schulter, leicht vorgebeugt)
    if (hansImg.complete && hansImg.naturalWidth > 0) {
      g.save();
      g.translate(-16, -44);
      g.rotate(-0.12);
      g.drawImage(hansImg,
        HANS_CROP.x, HANS_CROP.y, HANS_CROP.w, HANS_CROP.h,
        -17, -16, 34, 34);
      g.restore();
    }
  }

  // Geweih am Kühler (Nacht-Outline + Holz-Füllung = Sticker-Stil)
  function drawAntlers(g) {
    function paths(p) {
      p.beginPath();
      // vordere Hauptstange
      p.moveTo(64, 2);
      p.quadraticCurveTo(70, -16, 66, -36);
      p.moveTo(67, -14); p.lineTo(76, -24);
      p.moveTo(66.5, -22); p.lineTo(75, -34);
      p.moveTo(66, -30); p.lineTo(71, -42);
      // hintere Stange (Geweihpaar in der Seitenansicht)
      p.moveTo(59, 0);
      p.quadraticCurveTo(62, -14, 59, -32);
      p.moveTo(61.5, -12); p.lineTo(66, -22);
      p.moveTo(60, -20); p.lineTo(65, -30);
      p.moveTo(59.5, -26); p.lineTo(62, -38);
    }
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = C.night; g.lineWidth = 8; paths(g); g.stroke();
    g.strokeStyle = C.wood; g.lineWidth = 5; paths(g); g.stroke();
    g.lineCap = 'butt'; g.lineJoin = 'miter';
  }

  // SUV-Karosserie (Waldschrat): kurzer hoher Kasten, steile Front,
  // Radkästen, Dachrelings und ein Geweih vorne dran.
  function drawSuvBody(g, pal) {
    g.lineWidth = 4;
    g.strokeStyle = C.night;

    // Karosserie
    g.fillStyle = pal.body;
    g.beginPath();
    g.moveTo(-56, 28);
    g.lineTo(-58, -20);
    g.arcTo(-58, -32, -48, -32, 9);
    g.lineTo(20, -34);
    g.lineTo(46, -14);
    g.arcTo(64, -8, 66, 0, 8);
    g.lineTo(66, 18);
    g.arcTo(66, 28, 56, 28, 7);
    g.lineTo(-46, 28);
    g.arcTo(-56, 28, -56, 20, 7);
    g.closePath();
    g.fill(); g.stroke();

    // Radkästen (Nacht-Halbkreise über den Rädern)
    g.fillStyle = C.night;
    g.beginPath(); g.arc(-40, 50, 32, Math.PI, Math.PI * 2); g.closePath(); g.fill();
    g.beginPath(); g.arc(44, 50, 32, Math.PI, Math.PI * 2); g.closePath(); g.fill();

    // Schweller zwischen den Rädern + Zierstreifen
    g.fillStyle = pal.skirt;
    roundedRectOn(g, -14, 18, 30, 10, 4);
    g.fill();
    g.lineWidth = 3; g.stroke();
    g.lineWidth = 4;
    g.fillStyle = pal.stripe;
    roundedRectOn(g, -50, 12, 106, 4, 2);
    g.fill();
    g.lineWidth = 2.5; g.stroke();
    g.lineWidth = 4;

    // Windschutzscheibe (steil)
    g.save();
    g.translate(32, -22);
    g.rotate(0.65);
    g.fillStyle = C.sky;
    roundedRectOn(g, -11, -11, 23, 21, 5);
    g.fill();
    g.lineWidth = 3; g.stroke();
    g.restore();

    // Fahrerfenster mit Hans (nur Kopf & Schulter)
    g.fillStyle = C.skySoft;
    roundedRectOn(g, -33, -28, 38, 30, 8);
    g.fill();
    g.lineWidth = 3; g.stroke();
    if (hansImg.complete && hansImg.naturalWidth > 0) {
      g.drawImage(hansImg,
        HANS_CROP.x, HANS_CROP.y, HANS_CROP.w, HANS_CROP.h,
        -32, -27, 33, 31);
    }

    // kleines Heckfensterr
    g.fillStyle = C.skySoft;
    roundedRectOn(g, -56, -27, 18, 17, 4);
    g.fill();
    g.lineWidth = 3; g.stroke();

    // Dachrelings
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-46, -38); g.lineTo(12, -38);
    g.moveTo(-40, -38); g.lineTo(-40, -34);
    g.moveTo(6, -38); g.lineTo(6, -34);
    g.stroke();
    g.lineWidth = 4;

    // Geweih vorne dran
    drawAntlers(g);

    // Scheinwerfer + Nebellicht + Rücklicht
    g.fillStyle = C.sun; g.lineWidth = 2;
    g.beginPath(); g.arc(62, -4, 5, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = C.fireSoft;
    g.beginPath(); g.arc(60, 8, 3.5, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = C.campfire;
    roundedRectOn(g, -61, -20, 5, 11, 2); g.fill(); g.stroke();

    // Beschriftung in Hans' Handschrift
    g.fillStyle = C.night;
    g.font = '700 15px Caveat, cursive';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(pal.label || 'Camper Hans', -14, 5);
  }

  function drawParticles() {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      var a = 1 - p.t / p.life;
      ctx.globalAlpha = a * 0.8;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.5 + a * 0.7), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function render() {
    drawSky();
    ctx.save();
    ctx.translate(W / 2, H * 0.42);
    ctx.scale(camScale, camScale);
    ctx.translate(-cameraX, -cameraY);
    drawTerrain();
    drawDecorations();
    drawItems();
    drawVehicle();
    drawParticles();
    ctx.restore();

    drawSnow();   // Schneefall (X-mas Edition) – über der Welt, unter dem HUD-Text

    if (STATE === 'running' && fuel < 25 && Math.sin(time * 6) > -0.2) {
      ctx.fillStyle = C.campfire;
      ctx.font = '700 26px Lora, serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.strokeStyle = C.night; ctx.lineWidth = 4;
      ctx.strokeText('Tank wird knapp!', W / 2, 60);
      ctx.fillText('Tank wird knapp!', W / 2, 60);
    }
  }

  // ---------------------------------------------------------------------
  // Hauptschleife
  // ---------------------------------------------------------------------
  var last = 0;
  function frame(ts) {
    var dt = Math.min(0.05, (ts - last) / 1000 || 0.016);
    last = ts;
    time += dt;
    stepSnow(dt);   // Schnee fällt immer, auch in Menü und Pause
    if (STATE === 'running') {
      updateGame(dt);
      if (vehicle.airborne) vehicle.airTime += dt; else vehicle.airTime = 0;
    } else {
      updateEngineSound();
    }
    render();
    requestAnimationFrame(frame);
  }

  // Initialisierung
  spawnAhead();
  updateHUD();
  renderBoard();
  renderStore();

  // Mini-Debug-/Selbsttest-Zugriff (index.html?selftest=1)
  window.__hansClimb = {
    getState: function () { return STATE; },
    getVehicle: function () { return vehicle; },
    getFuel: function () { return fuel; }
  };
  if (window.location.search.indexOf('selftest=1') !== -1) {
    window.addEventListener('load', function () {
      setTimeout(function () {
        var r = [];
        try {
          var savedWallet = localStorage.getItem(WALLET_KEY);  // Konto nicht anfassen
          startRun();
          input.gas = true;                    // volle Fahrt – Kamera unter Fahrt prüfen
          for (var i = 0; i < 600; i++) updateGame(1 / 60); // 10 s Spiel
          input.gas = false;
          // Regression "hängende Taste nach Crash": Beim Neustart müssen Gas und
          // Bremse zurückgesetzt sein – auch wenn der keyup im Overlay verloren ging.
          input.gas = true; input.brake = true;
          startRun();
          r.push('inputClearedOnRestart=' + (!input.gas && !input.brake));
          // Regression: keyup während der Bestenlisten-Namenseingabe (Fokus auf
          // INPUT) muss die Taste trotzdem lösen, sonst bleibt Gas dauerhaft an.
          var stNameEl = $('entry-name');
          stNameEl.focus();
          input.gas = true;
          stNameEl.dispatchEvent(new KeyboardEvent('keyup', { key: 'd', bubbles: true }));
          r.push('keyupWhileTypingClears=' + !input.gas);
          if (savedWallet) localStorage.setItem(WALLET_KEY, savedWallet);
          else localStorage.removeItem(WALLET_KEY);
          r.push('state=' + STATE);
          r.push('x=' + Math.round(vehicle.x));
          r.push('crashed=' + vehicle.crashed);
          r.push('finite=' + (isFinite(vehicle.x) && isFinite(vehicle.y) && isFinite(vehicle.angle)));
          r.push('items=' + items.length);
          r.push('overlayOverHidden=' + ovOver.hidden);
          // Rahmenprobe (rechnet die Kamera zurück, klappt auch unter file://):
          // Boden über die volle Bildbreite sichtbar? Fahrzeug im Bild?
          var res = [], allGroundVisible = true;
          for (var sx = 0; sx <= W; sx += 160) {
            var wx = cameraX + (sx - W / 2) / camScale;
            var gy = (groundY(wx) - cameraY) * camScale + H * 0.42;
            res.push(Math.round(gy));
            if (gy < 0 || gy > H) allGroundVisible = false;
          }
          var carSx = (vehicle.x - cameraX) * camScale + W / 2;
          var carSy = (vehicle.y - cameraY) * camScale + H * 0.42;
          r.push('groundY=' + res.join(','));
          r.push('car=' + Math.round(carSx) + ',' + Math.round(carSy));
          // Canvas-Position auf der Seite (fuer Screenshot-Verifikation)
          var rect = canvas.getBoundingClientRect();
          r.push('rect=' + Math.round(rect.left) + ',' + Math.round(rect.top) + ',' +
            (rect.width / W).toFixed(3));
          r.push('framing=' + (allGroundVisible &&
            carSx > 40 && carSx < W - 40 && carSy > 60 && carSy < H - 80));
        } catch (e) {
          r.push('ERROR=' + e.message);
        }
        document.title = 'SELFTEST ' + r.join('|');
      }, 50);
    });
  }

  // Werkstatt-Ende-zu-Ende-Test (index.html?storetest=1):
  // Store rendert, Kauf/auswahl funktioniert, "A" tippt im Namensfeld.
  if (window.location.search.indexOf('storetest=1') !== -1) {
    window.addEventListener('load', function () {
      setTimeout(function () {
        var r = [];
        try {
          var savedWallet = localStorage.getItem(WALLET_KEY);
          var savedGarage = localStorage.getItem(GARAGE_KEY);
          r.push('storeCards=' + $('store-grid').children.length);
          // Kauf simulieren: genug Marshmallows, teuerstes Fahrzeug
          walletTotal = 1000;
          buyOrSelect('beerenbus');
          r.push('selected=' + garage.selected);
          r.push('walletAfterBuy=' + walletTotal);
          r.push('currentVehicle=' + currentVehicle().id);
          // Tastaturfix: "A" im Namensfeld darf NICHT die Bremse auslösen
          var nameEl = $('entry-name');
          nameEl.focus();
          nameEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
          r.push('brakeWhileTyping=' + input.brake);
          nameEl.value = 'Anna';              // tippen geht durch
          r.push('typed=' + nameEl.value);
          // Position der Waldschrat-Vorschau (2. Karte) für Screenshot-Probe
          var suvCv = $('store-grid').children[1].querySelector('canvas');
          var sr = suvCv.getBoundingClientRect();
          r.push('suvRect=' + Math.round(sr.left) + ',' + Math.round(sr.top) + ',' +
            (sr.width / suvCv.width).toFixed(3));
          // Positionen von Offroad King (3.) und Beeren-Bus (4.)
          var bikeCv = $('store-grid').children[2].querySelector('canvas');
          var br = bikeCv.getBoundingClientRect();
          r.push('bikeRect=' + Math.round(br.left) + ',' + Math.round(br.top) + ',' +
            (br.width / bikeCv.width).toFixed(3));
          var berryCv = $('store-grid').children[3].querySelector('canvas');
          var rr = berryCv.getBoundingClientRect();
          r.push('berryRect=' + Math.round(rr.left) + ',' + Math.round(rr.top) + ',' +
            (rr.width / berryCv.width).toFixed(3));
          // Aufräumen: alten Zustand wiederherstellen
          if (savedWallet) localStorage.setItem(WALLET_KEY, savedWallet);
          else localStorage.removeItem(WALLET_KEY);
          if (savedGarage) localStorage.setItem(GARAGE_KEY, savedGarage);
          else localStorage.removeItem(GARAGE_KEY);
          r.push('restored=true');
        } catch (e) {
          r.push('ERROR=' + e.message);
        }
        document.title = 'STORETEST ' + r.join('|');
      }, 50);
    });
  }

  // Bestenlisten-Ende-zu-Ende-Test (index.html?boardtest=1):
  // Crash erzwingen → Eingabefeld erscheint → Eintrag speichern → Liste rendert.
  if (window.location.search.indexOf('boardtest=1') !== -1) {
    window.addEventListener('load', function () {
      setTimeout(function () {
        var r = [];
        try {
          var saved = localStorage.getItem(LB_KEY);    // alten Zustand merken
          var savedWalletB = localStorage.getItem(WALLET_KEY);
          startRun();
          vehicle.x += 1500;                          // 50 m "gefahren"
          vehicle.angle = Math.PI;                    // auf dem Dach
          vehicle.y = groundY(vehicle.x) - 40;
          for (var i = 0; i < 120; i++) updateGame(1 / 60);
          r.push('state=' + STATE);
          r.push('entryVisible=' + !$('entry-box').hidden);
          $('entry-name').value = 'TestFahrer';
          savePendingEntry();
          r.push('entries=' + $('lb-list').children.length);
          r.push('first=' + $('lb-list').children[0].textContent.trim());
          // aufräumen: gespeicherte Bestenliste & Konto wiederherstellen
          if (saved) localStorage.setItem(LB_KEY, saved);
          else localStorage.removeItem(LB_KEY);
          if (savedWalletB) localStorage.setItem(WALLET_KEY, savedWalletB);
          else localStorage.removeItem(WALLET_KEY);
          r.push('restored=true');
        } catch (e) {
          r.push('ERROR=' + e.message);
        }
        document.title = 'BOARDTEST ' + r.join('|');
      }, 50);
    });
  }

  requestAnimationFrame(frame);
})();
