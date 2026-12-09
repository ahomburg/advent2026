/* ============================================================
   Würfelpuzzle 3D – Renderer & Interaktion (Camper-Hans Edition)
   Eigenes Canvas-3D ohne Bibliotheken: Perspektiv-Projektion per
   Orbit-Kamera, Tiefe via Painter's Algorithm (Flächen nach
   Blicktiefe sortiert). Teile greifen, ziehen, drehen, kippen.
   ============================================================ */
"use strict";

(function () {

  var WP = window.WPLogik;
  var N = WP.N;

  /* ---------- DOM ---------- */
  var canvas = document.getElementById('brett');
  var ctx = canvas.getContext('2d');
  var fortschrittEl = document.getElementById('fortschritt-anzeige');
  var zeitEl = document.getElementById('zeit-anzeige');
  var zugEl = document.getElementById('zug-anzeige');
  var teilInfoEl = document.getElementById('teil-info');
  var siegEl = document.getElementById('sieg');
  var siegTextEl = document.getElementById('sieg-text');

  /* ---------- Spielzustand ---------- */
  var teile = [];          /* { def, zellen: Orientierung, origin: [x,y,z] } */
  var auswahl = -1;
  var drag = null;          /* { index, level, maxLevel, offset, vorher, gueltig } */
  var orbit = null;         /* { x, y } letzte Mausposition beim Ansicht-Drehen */
  var letzteMaus = [0, 0];
  var zuege = 0;
  var startZeit = null;
  var endeZeit = null;
  var geloest = false;
  var hinweisGenutzt = false;
  var hinweisBis = 0;
  var loesungsCache = null;
  var fehlerFlash = 0;
  var infoTimeout = null;

  /* Auslege-Plätze rund um den Rahmen (Ursprünge) */
  var SLOTS = [
    [-6, 0, 0], [-6, 0, 4], [6, 0, 0], [6, 0, 4],
    [-1, 0, -5], [2, 0, -5], [1, 0, 6]
  ];
  var BEREICH = { minX: -7, maxX: 10, minZ: -6, maxZ: 9 }; /* Boden-Grenzen */

  /* ---------- Kamera ---------- */
  var kam = { ziel: [1.5, 1.0, 1.5], yaw: 0.72, pitch: 0.62, dist: 17 };
  var focal = 600;
  var breite = 800, hoehe = 500;
  var licht = normalisiere([0.45, 0.85, 0.3]);

  /* ---------- Würfel-Seiten (Normalen + Ecken als Würfel-Offsets) ---------- */
  var SEITEN = [
    { n: [ 1, 0, 0], e: [[1,0,0],[1,1,0],[1,1,1],[1,0,1]] },
    { n: [-1, 0, 0], e: [[0,0,0],[0,0,1],[0,1,1],[0,1,0]] },
    { n: [ 0, 1, 0], e: [[0,1,0],[0,1,1],[1,1,1],[1,1,0]] },
    { n: [ 0,-1, 0], e: [[0,0,0],[1,0,0],[1,0,1],[0,0,1]] },
    { n: [ 0, 0, 1], e: [[0,0,1],[1,0,1],[1,1,1],[0,1,1]] },
    { n: [ 0, 0,-1], e: [[0,0,0],[0,1,0],[1,1,0],[1,0,0]] }
  ];

  /* ============================================================
     Vektoren & Projektion
     ============================================================ */

  function normalisiere(v) {
    var l = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / l, v[1] / l, v[2] / l];
  }
  function punkt(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function kamera() {
    var cp = Math.cos(kam.pitch), sp = Math.sin(kam.pitch);
    var cy = Math.cos(kam.yaw), sy = Math.sin(kam.yaw);
    var eye = [kam.ziel[0] + kam.dist * cp * sy,
               kam.ziel[1] + kam.dist * sp,
               kam.ziel[2] + kam.dist * cp * cy];
    var fwd = normalisiere([kam.ziel[0] - eye[0], kam.ziel[1] - eye[1], kam.ziel[2] - eye[2]]);
    var right = normalisiere([-fwd[2], 0, fwd[0]]);
    var up = [
      right[1] * fwd[2] - right[2] * fwd[1],
      right[2] * fwd[0] - right[0] * fwd[2],
      right[0] * fwd[1] - right[1] * fwd[0]
    ];
    return { eye: eye, fwd: fwd, right: right, up: up };
  }

  /* Weltpunkt → Bildschirm; gibt { x, y, z } zurück, z = Blicktiefe */
  function projiziere(kamB, p) {
    var v = [p[0] - kamB.eye[0], p[1] - kamB.eye[1], p[2] - kamB.eye[2]];
    var z = punkt(v, kamB.fwd);
    if (z < 0.2) return { x: 0, y: 0, z: -1 }; /* hinter der Kamera */
    var sx = punkt(v, kamB.right) * focal / z;
    var sy = punkt(v, kamB.up) * focal / z;
    return { x: breite / 2 + sx, y: hoehe / 2 - sy, z: z };
  }

  /* Bildschirm → Strahl (Richtung) */
  function strahl(kamB, mx, my) {
    var a = (mx - breite / 2) / focal;
    var b = (hoehe / 2 - my) / focal;
    return normalisiere([
      kamB.fwd[0] + kamB.right[0] * a + kamB.up[0] * b,
      kamB.fwd[1] + kamB.right[1] * a + kamB.up[1] * b,
      kamB.fwd[2] + kamB.right[2] * a + kamB.up[2] * b
    ]);
  }

  /* Strahl ∩ waagerechte Ebene y = ebeneY */
  function strahlEbene(mx, my, ebeneY) {
    var kamB = kamera();
    var d = strahl(kamB, mx, my);
    if (d[1] >= -0.001) return null;
    var t = (ebeneY - kamB.eye[1]) / d[1];
    return [kamB.eye[0] + d[0] * t, ebeneY, kamB.eye[2] + d[2] * t];
  }

  /* ============================================================
     Teil-Helfer
     ============================================================ */

  function durchschnitt(zellen) {
    var s = [0, 0, 0], i;
    for (i = 0; i < zellen.length; i++) {
      s[0] += zellen[i][0]; s[1] += zellen[i][1]; s[2] += zellen[i][2];
    }
    return [s[0] / zellen.length, s[1] / zellen.length, s[2] / zellen.length];
  }

  function bbox(zellen) {
    var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxY = 0, i;
    for (i = 0; i < zellen.length; i++) {
      if (zellen[i][0] < minX) minX = zellen[i][0];
      if (zellen[i][0] > maxX) maxX = zellen[i][0];
      if (zellen[i][1] > maxY) maxY = zellen[i][1];
      if (zellen[i][2] < minZ) minZ = zellen[i][2];
      if (zellen[i][2] > maxZ) maxZ = zellen[i][2];
    }
    return { minX: minX, maxX: maxX, maxY: maxY, minZ: minZ, maxZ: maxZ,
             w: maxX - minX + 1, d: maxZ - minZ + 1, h: maxY + 1 };
  }

  /* Teil-Weltzentrum (Mittelpunkt der Würfelchen-Zentren) */
  function teilZentrum(t) {
    var avg = durchschnitt(t.zellen);
    return [t.origin[0] + avg[0] + 0.5, t.origin[1] + avg[1] + 0.5, t.origin[2] + avg[2] + 0.5];
  }

  /* Steht das Teil (an origin) komplett im Rahmen-Bereich x/z? */
  function xzImRahmen(zellen, origin) {
    var z = WP.absolut(zellen, origin), i;
    for (i = 0; i < z.length; i++) {
      if (z[i][0] < 0 || z[i][0] >= N || z[i][2] < 0 || z[i][2] >= N) return false;
    }
    return true;
  }

  /* Kollision des Teils index mit allen anderen? */
  function kollidiertMitAnderen(index, zellen, origin) {
    var i;
    for (i = 0; i < teile.length; i++) {
      if (i === index) continue;
      if (WP.kollidiert(zellen, origin, teile[i].zellen, teile[i].origin)) return true;
    }
    return false;
  }

  function platzierungen() {
    return teile.map(function (t) { return { zellen: t.zellen, origin: t.origin }; });
  }

  /* ============================================================
     Auflegen & Mischen
     ============================================================ */

  function mischen() {
    var i, j, tmp;
    var reihenfolge = [];
    for (i = 0; i < SLOTS.length; i++) reihenfolge.push(i);
    for (i = reihenfolge.length - 1; i > 0; i--) {
      j = Math.floor(Math.random() * (i + 1));
      tmp = reihenfolge[i]; reihenfolge[i] = reihenfolge[j]; reihenfolge[j] = tmp;
    }
    teile = WP.TEILE.map(function (def, i) {
      var orients = WP.orientierungen(def.zellen);
      var zellen = orients[Math.floor(Math.random() * orients.length)];
      var slot = SLOTS[reihenfolge[i]];
      return { def: def, zellen: zellen, origin: [slot[0], 0, slot[2]] };
    });
    drag = null;
    auswahl = -1;
    zuege = 0;
    startZeit = null;
    endeZeit = null;
    geloest = false;
    hinweisBis = 0;
    siegEl.classList.add('hidden');
    zeigeTeilInfo();
    updateHud();
  }

  /* ============================================================
     Greifen, Ziehen, Drehen, Ablegen
     ============================================================ */

  /* Oberstes Teil unter dem Mauszeiger suchen */
  function pickTeil(mx, my) {
    var kamB = kamera(), best = -1, bestZ = -Infinity;
    for (var i = 0; i < teile.length; i++) {
      var t = teile[i];
      var bb = bbox(t.zellen);
      for (var c = 0; c < t.zellen.length; c++) {
        var zelle = t.zellen[c];
        var x0 = t.origin[0] + zelle[0], y0 = t.origin[1] + zelle[1], z0 = t.origin[2] + zelle[2];
        var ecken = [[x0,y0,z0],[x0+1,y0,z0],[x0,y0+1,z0],[x0+1,y0+1,z0],
                     [x0,y0,z0+1],[x0+1,y0,z0+1],[x0,y0+1,z0+1],[x0+1,y0+1,z0+1]];
        var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, mitteZ = 0;
        var sichtbar = false;
        for (var e = 0; e < 8; e++) {
          var p = projiziere(kamB, ecken[e]);
          if (p.z < 0) { sichtbar = true; break; }
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
          mitteZ += p.z;
        }
        if (sichtbar) continue;
        if (mx >= minX - 2 && mx <= maxX + 2 && my >= minY - 2 && my <= maxY + 2) {
          if (mitteZ / 8 > bestZ) { bestZ = mitteZ / 8; best = i; }
        }
      }
    }
    return best;
  }

  function greifen(mx, my) {
    var i = pickTeil(mx, my);
    if (i < 0) return false;
    var t = teile[i];
    var zentrum = teilZentrum(t);
    var schnitt = strahlEbene(mx, my, zentrum[1]);
    if (!schnitt) return false;
    var bb = bbox(t.zellen);
    drag = {
      index: i,
      level: t.origin[1],
      maxLevel: N - bb.h,
      offset: [schnitt[0] - zentrum[0], schnitt[2] - zentrum[2]],
      vorher: t.origin.slice(),
      gueltig: true
    };
    auswahl = i;
    if (!startZeit) startZeit = Date.now();
    ton(360, 0.05);
    geisterUrsprung(mx, my);
    zeigeTeilInfo();
    return true;
  }

  /* Ziel-Ursprung beim Ziehen: folgt der Maus, rastet ins Raster ein.
     Beim Ziehen darf das Teil frei in der Höhe schweben (Mausrad);
     die Boden-Regel greift erst beim Loslassen. */
  function geisterUrsprung(mx, my) {
    if (!drag) return;
    var t = teile[drag.index];
    var avg = durchschnitt(t.zellen);
    var bb = bbox(t.zellen);
    var level = clamp(drag.level, 0, N - bb.h);
    var schnitt = strahlEbene(mx, my, level + avg[1] + 0.5);
    var origin;
    if (!schnitt) {
      origin = t.origin.slice();
    } else {
      var ax = schnitt[0] - drag.offset[0] - avg[0] - 0.5;
      var az = schnitt[2] - drag.offset[1] - avg[2] - 0.5;
      origin = [
        clamp(Math.round(ax), BEREICH.minX, BEREICH.maxX - bb.w),
        level,
        clamp(Math.round(az), BEREICH.minZ, BEREICH.maxZ - bb.d)
      ];
    }
    t.origin = origin;
    drag.gueltig = !kollidiertMitAnderen(drag.index, t.zellen, origin);
  }

  function loslassen() {
    if (!drag) return;
    var t = teile[drag.index];
    /* Außerhalb des Rahmens gibt es keinen Halt in der Luft → auf den Boden */
    var ziel = t.origin.slice();
    if (!xzImRahmen(t.zellen, ziel)) ziel[1] = 0;
    if (drag.gueltig && !kollidiertMitAnderen(drag.index, t.zellen, ziel)) {
      t.origin = ziel;
      zuege++;
      ton(200, 0.09, 'triangle', 0.12);
    } else {
      t.origin = drag.vorher;
      fehlerFlash = Date.now();
      ton(110, 0.18, 'square', 0.08);
    }
    drag = null;
    updateHud();
    pruefeSieg();
  }

  /* Teil drehen (y) oder kippen (x) – gezogenes oder gewähltes Teil */
  function dreheTeil(achse) {
    var i = drag ? drag.index : auswahl;
    if (i < 0 || i >= teile.length) {
      zeigeInfo('Erst ein Teil anklicken oder greifen! 🙂');
      return;
    }
    var t = teile[i];
    var neueZellen = WP.drehe(t.zellen, achse);
    if (drag) {
      t.zellen = neueZellen;
      var bb = bbox(neueZellen);
      drag.maxLevel = N - bb.h;
      drag.level = clamp(drag.level, 0, drag.maxLevel);
      geisterUrsprung(letzteMaus[0], letzteMaus[1]);
    } else {
      var origin = t.origin.slice();
      if (!xzImRahmen(neueZellen, origin)) origin[1] = 0;
      if (kollidiertMitAnderen(i, neueZellen, origin)) {
        fehlerFlash = Date.now();
        ton(110, 0.15, 'square', 0.08);
        zeigeInfo('Hier ist kein Platz zum Drehen – erst frei ziehen!');
        return;
      }
      t.zellen = neueZellen;
      t.origin = origin;
      zuege++;
      updateHud();
      pruefeSieg();
    }
    ton(460, 0.04, 'square', 0.06);
    zeigeTeilInfo();
  }

  /* Gewähltes Teil eine Ebene heben/senken (nur im Rahmen) */
  function ebeneAendern(schritt) {
    var i = drag ? drag.index : auswahl;
    if (i < 0 || i >= teile.length) {
      zeigeInfo('Erst ein Teil anklicken oder greifen! 🙂');
      return;
    }
    var t = teile[i];
    var bb = bbox(t.zellen);
    var neu = t.origin[1] + schritt;
    if (drag) {
      drag.level = clamp(drag.level + schritt, 0, N - bb.h);
      geisterUrsprung(letzteMaus[0], letzteMaus[1]);
    } else {
      if (!xzImRahmen(t.zellen, t.origin)) {
        zeigeInfo('Nur im Rahmen kann man stapeln – erst dorthin ziehen!');
        return;
      }
      if (neu < 0 || neu + bb.h > N) return;
      var origin = t.origin.slice();
      origin[1] = neu;
      if (kollidiertMitAnderen(i, t.zellen, origin)) {
        fehlerFlash = Date.now();
        ton(110, 0.15, 'square', 0.08);
        return;
      }
      t.origin = origin;
      zuege++;
      updateHud();
      pruefeSieg();
    }
    ton(schritt > 0 ? 500 : 300, 0.05, 'triangle', 0.07);
  }

  /* ============================================================
     Sieg & HUD
     ============================================================ */

  function pruefeSieg() {
    if (geloest) return;
    if (!WP.istGeloest(platzierungen())) return;
    geloest = true;
    endeZeit = Date.now();
    konfettiStart();
    siegTextEl.textContent =
      'Du hast den Würfel aus allen 7 Teilen gebaut – in ' + zuege + ' Zügen und ' +
      zeitText() + (hinweisGenutzt ? ' (mit Lösungshilfe 💡).' : '.');
    siegEl.classList.remove('hidden');
    jingle();
    updateHud();
  }

  function zeitSekunden() {
    if (!startZeit) return 0;
    return Math.floor(((endeZeit || Date.now()) - startZeit) / 1000);
  }

  function zeitText() {
    var s = zeitSekunden();
    var m = Math.floor(s / 60);
    return m + ':' + ('0' + (s % 60)).slice(-2);
  }

  function updateHud() {
    var stand = WP.rahmenStand(platzierungen());
    fortschrittEl.textContent = '🎯 ' + stand + ' / ' + (N * N * N);
    zugEl.textContent = '🧲 ' + zuege + ' Züge';
    zeitEl.textContent = '⏱️ ' + zeitText();
  }

  function zeigeTeilInfo() {
    var t = (drag ? teile[drag.index] : (auswahl >= 0 ? teile[auswahl] : null));
    if (!t) {
      teilInfoEl.innerHTML = 'Kein Teil gewählt – greif eins mit der Maus! ✋';
      return;
    }
    teilInfoEl.innerHTML =
      '<span class="chip" style="background:' + t.def.farbe + '"></span>' +
      t.def.name + ' · ' + t.zellen.length + ' Würfelchen' +
      (drag ? ' · Mausrad = hoch/runter · R = drehen · F = kippen' : ' · R/F = drehen/kippen');
  }

  function zeigeInfo(text) {
    teilInfoEl.textContent = text;
    if (infoTimeout) clearTimeout(infoTimeout);
    infoTimeout = setTimeout(zeigeTeilInfo, 2200);
  }

  /* ============================================================
     Lösungshilfe
     ============================================================ */

  function zeigeLoesung() {
    if (!loesungsCache) loesungsCache = WP.loese();
    if (!loesungsCache) return;
    hinweisGenutzt = true;
    hinweisBis = Date.now() + 8000;
    zeigeInfo('Ein möglicher Aufbau – schau genau hin! 👀');
    ton(660, 0.08, 'triangle', 0.08);
  }

  /* ============================================================
     Zeichnen
     ============================================================ */

  function hexRgb(hex) {
    return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  }

  function schattiert(hex, n) {
    var rgb = hexRgb(hex);
    var hell = 0.5 + 0.5 * Math.max(0, n[0] * licht[0] + n[1] * licht[1] + n[2] * licht[2]);
    return 'rgb(' + Math.round(rgb[0] * hell) + ',' + Math.round(rgb[1] * hell) + ',' + Math.round(rgb[2] * hell) + ')';
  }

  var schnee = [];
  var konfetti = [];

  function schneeInit() {
    schnee = [];
    for (var i = 0; i < 70; i++) {
      schnee.push({
        x: Math.random() * breite, y: Math.random() * hoehe,
        r: 1 + Math.random() * 2.2, vy: 0.15 + Math.random() * 0.35,
        ph: Math.random() * Math.PI * 2, a: 0.15 + Math.random() * 0.3
      });
    }
  }

  function konfettiStart() {
    konfetti = [];
    var farben = WP.TEILE.map(function (t) { return t.farbe; });
    for (var i = 0; i < 130; i++) {
      var winkel = Math.random() * Math.PI * 2;
      var tempo = 2 + Math.random() * 5;
      konfetti.push({
        x: breite / 2, y: hoehe / 2,
        vx: Math.cos(winkel) * tempo, vy: Math.sin(winkel) * tempo - 3,
        c: farben[i % farben.length], leben: 1
      });
    }
  }

  /* Flächen eines Teils als Zeichen-Aufträge sammeln */
  function sammleFlaechen(liste, t, origin, stil) {
    var zellenSet = {};
    var i, c;
    for (i = 0; i < t.zellen.length; i++) zellenSet[t.zellen[i].join(',')] = true;
    for (i = 0; i < t.zellen.length; i++) {
      var zelle = t.zellen[i];
      for (var s = 0; s < SEITEN.length; s++) {
        var seite = SEITEN[s];
        var nx = zelle[0] + seite.n[0], ny = zelle[1] + seite.n[1], nz = zelle[2] + seite.n[2];
        if (zellenSet[nx + ',' + ny + ',' + nz]) continue; /* innere Fläche */
        var punkte = [], tiefe = 0, ok = true;
        for (var e = 0; e < 4; e++) {
          var ek = seite.e[e];
          var p = [origin[0] + zelle[0] + ek[0], origin[1] + zelle[1] + ek[1], origin[2] + zelle[2] + ek[2]];
          var pr = stil.proj(p);
          if (pr.z < 0) { ok = false; break; }
          punkte.push(pr);
          tiefe += pr.z;
        }
        if (!ok) continue;
        liste.push({ art: 'flaeche', tiefe: tiefe / 4, punkte: punkte, seite: seite, stil: stil, teil: t });
      }
    }
  }

  function zeichne() {
    var i, j, p;
    var jetzt = Date.now();
    var kamB = kamera();
    var projekt = function (p) { return projiziere(kamB, p); };

    /* Hintergrund-Schnee */
    ctx.clearRect(0, 0, breite, hoehe);
    for (i = 0; i < schnee.length; i++) {
      var f = schnee[i];
      f.y += f.vy;
      f.ph += 0.01;
      f.x += Math.sin(f.ph) * 0.3;
      if (f.y > hoehe + 4) { f.y = -4; f.x = Math.random() * breite; }
      ctx.globalAlpha = f.a;
      ctx.fillStyle = '#FFFDF5';
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    /* Boden */
    function polygon(weltPunkte, fuellung) {
      ctx.beginPath();
      for (var k = 0; k < weltPunkte.length; k++) {
        var pr = projekt(weltPunkte[k]);
        if (k === 0) ctx.moveTo(pr.x, pr.y); else ctx.lineTo(pr.x, pr.y);
      }
      ctx.closePath();
      ctx.fillStyle = fuellung;
      ctx.fill();
    }
    polygon([[BEREICH.minX, 0, BEREICH.minZ], [BEREICH.maxX, 0, BEREICH.minZ],
             [BEREICH.maxX, 0, BEREICH.maxZ], [BEREICH.minX, 0, BEREICH.maxZ]],
            'rgba(255, 246, 227, 0.045)');
    polygon([[-0.6, 0, -0.6], [N + 0.6, 0, -0.6], [N + 0.6, 0, N + 0.6], [-0.6, 0, N + 0.6]],
            'rgba(255, 246, 227, 0.07)');

    /* Schatten aller Würfelchen auf den Boden */
    for (i = 0; i < teile.length; i++) {
      var t = teile[i];
      var istGeist = drag && drag.index === i;
      for (j = 0; j < t.zellen.length; j++) {
        var z2 = t.zellen[j];
        var x0 = t.origin[0] + z2[0], z0 = t.origin[2] + z2[2];
        polygon([[x0, 0.01, z0], [x0 + 1, 0.01, z0], [x0 + 1, 0.01, z0 + 1], [x0, 0.01, z0 + 1]],
                istGeist ? 'rgba(10, 20, 25, 0.18)' : 'rgba(10, 20, 25, 0.3)');
      }
    }

    /* Zeichen-Aufträge: Rahmen-Gitter + alle Flächen, gemeinsam sortiert */
    var liste = [];

    /* Gitterlinien des 3x3x3-Rahmens */
    var linien = [];
    var k;
    for (k = 0; k <= N; k++) {
      for (j = 0; j <= N; j++) {
        linien.push([[0, k, j], [N, k, j]]);
        linien.push([[k, 0, j], [k, N, j]]);
        linien.push([[k, j, 0], [k, j, N]]);
      }
    }
    for (i = 0; i < linien.length; i++) {
      var a = projekt(linien[i][0]), b = projekt(linien[i][1]);
      if (a.z < 0 || b.z < 0) continue;
      liste.push({ art: 'linie', tiefe: (a.z + b.z) / 2, a: a, b: b,
                   stark: istKante(linien[i]) });
    }

    /* Lösungs-Hilfe als halbtransparente Würfelchen */
    if (jetzt < hinweisBis && loesungsCache) {
      var puls = 0.65 + 0.35 * Math.sin(jetzt / 260);
      for (i = 0; i < loesungsCache.length; i++) {
        var lo = loesungsCache[i];
        var lt = { zellen: lo.zellen };
        sammleFlaechen(liste, lt, lo.origin, {
          proj: projekt,
          fuellung: function (n) { return 'rgba(255, 253, 245,' + (0.14 * puls).toFixed(3) + ')'; },
          rand: function (n) { return 'rgba(255, 203, 60, ' + (0.35 * puls).toFixed(3) + ')'; },
          alpha: 1, randBreite: 1.5, markiert: false
        });
      }
    }

    /* Teile */
    var fehlerRot = jetzt - fehlerFlash < 350;
    for (i = 0; i < teile.length; i++) {
      t = teile[i];
      var geist = drag && drag.index === i;
      var farbe = t.def.farbe;
      if (geist) {
        var gueltig = drag.gueltig;
        sammleFlaechen(liste, t, t.origin, {
          proj: projekt,
          fuellung: function (n) { return gueltig ? 'rgba(255, 253, 245, 0.16)' : 'rgba(232, 98, 60, 0.3)'; },
          rand: function (n) { return gueltig ? schattiert(farbe, n) : 'rgba(232, 98, 60, 0.9)'; },
          alpha: 0.75, randBreite: 2, markiert: true
        });
      } else {
        var markiert = i === auswahl || (drag && drag.index === i);
        sammleFlaechen(liste, t, t.origin, {
          proj: projekt,
          fuellung: function (n) { return schattiert(farbe, n); },
          rand: null, alpha: 1, randBreite: 0,
          markiert: markiert && !geloest
        });
      }
    }

    liste.sort(function (x, y) { return y.tiefe - x.tiefe; });

    for (i = 0; i < liste.length; i++) {
      var d = liste[i];
      if (d.art === 'linie') {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = d.stark ? 'rgba(255, 246, 227, 0.4)' : 'rgba(255, 246, 227, 0.16)';
        ctx.lineWidth = d.stark ? 1.6 : 1;
        ctx.beginPath();
        ctx.moveTo(d.a.x, d.a.y);
        ctx.lineTo(d.b.x, d.b.y);
        ctx.stroke();
        continue;
      }
      var st = d.stil;
      ctx.globalAlpha = st.alpha;
      ctx.beginPath();
      ctx.moveTo(d.punkte[0].x, d.punkte[0].y);
      for (j = 1; j < 4; j++) ctx.lineTo(d.punkte[j].x, d.punkte[j].y);
      ctx.closePath();
      ctx.fillStyle = st.fuellung(d.seite.n);
      ctx.fill();
      if (st.rand) {
        ctx.strokeStyle = st.rand(d.seite.n);
        ctx.lineWidth = st.randBreite;
        ctx.stroke();
      } else if (st.markiert) {
        ctx.strokeStyle = fehlerRot ? 'rgba(232, 98, 60, 0.8)' : 'rgba(255, 253, 245, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    /* Konfetti */
    for (i = konfetti.length - 1; i >= 0; i--) {
      var kf = konfetti[i];
      kf.x += kf.vx; kf.y += kf.vy;
      kf.vy += 0.12; kf.vx *= 0.995;
      kf.leben -= 0.006;
      if (kf.leben <= 0 || kf.y > hoehe + 10) { konfetti.splice(i, 1); continue; }
      ctx.globalAlpha = Math.min(1, kf.leben * 2);
      ctx.fillStyle = kf.c;
      ctx.fillRect(kf.x, kf.y, 5, 5);
    }
    ctx.globalAlpha = 1;

    requestAnimationFrame(zeichne);
  }

  /* Ist die Linie eine der 12 Außenkanten des großen Würfels? */
  function istKante(linie) {
    var a = linie[0], b = linie[1];
    function amRand(v) { return v === 0 || v === N; }
    var gleich = [a[0] === b[0], a[1] === b[1], a[2] === b[2]];
    if (gleich.filter(Boolean).length !== 2) return false;
    var randAchse = 0;
    for (var i = 0; i < 3; i++) if (!gleich[i]) randAchse = i;
    /* Die beiden festen Koordinaten müssen am Rand (0 oder N) liegen */
    var idx = [0, 1, 2].filter(function (k) { return k !== randAchse; });
    return amRand(a[idx[0]]) && amRand(a[idx[1]]);
  }

  /* ============================================================
     Ton (WebAudio, dezent)
     ============================================================ */

  var audioCtx = null;
  var tonAn = true;

  function ton(freq, dauer, typ, vol) {
    if (!tonAn) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      var o = audioCtx.createOscillator();
      var g = audioCtx.createGain();
      o.type = typ || 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(vol || 0.1, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + (dauer || 0.1));
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start();
      o.stop(audioCtx.currentTime + (dauer || 0.1) + 0.02);
    } catch (e) { /* Audio nicht verfügbar – egal */ }
  }

  function jingle() {
    var noten = [523, 659, 784, 1047];
    noten.forEach(function (n, i) {
      setTimeout(function () { ton(n, 0.22, 'triangle', 0.1); }, i * 140);
    });
  }

  /* ============================================================
     Ereignisse
     ============================================================ */

  function mausPosition(e) {
    var r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  canvas.addEventListener('pointerdown', function (e) {
    if (e.button === 2) return;
    letzteMaus = mausPosition(e);
    canvas.setPointerCapture(e.pointerId);
    if (!greifen(letzteMaus[0], letzteMaus[1])) {
      orbit = { x: e.clientX, y: e.clientY };
      canvas.classList.remove('greift');
    } else {
      canvas.classList.add('greift');
    }
    e.preventDefault();
  });

  canvas.addEventListener('pointermove', function (e) {
    letzteMaus = mausPosition(e);
    if (drag) {
      geisterUrsprung(letzteMaus[0], letzteMaus[1]);
    } else if (orbit) {
      kam.yaw -= (e.clientX - orbit.x) * 0.006;
      kam.pitch = clamp(kam.pitch + (e.clientY - orbit.y) * 0.005, 0.12, 1.5);
      orbit = { x: e.clientX, y: e.clientY };
    }
  });

  canvas.addEventListener('pointerup', function (e) {
    if (drag) loslassen();
    orbit = null;
    canvas.classList.remove('greift');
  });

  canvas.addEventListener('pointercancel', function () {
    if (drag) {
      teile[drag.index].origin = drag.vorher;
      drag = null;
    }
    orbit = null;
    canvas.classList.remove('greift');
  });

  canvas.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    if (drag) dreheTeil('y');
  });

  canvas.addEventListener('wheel', function (e) {
    e.preventDefault();
    if (drag) {
      drag.level = clamp(drag.level + (e.deltaY < 0 ? 1 : -1), 0, drag.maxLevel);
      geisterUrsprung(letzteMaus[0], letzteMaus[1]);
      ton(e.deltaY < 0 ? 500 : 300, 0.04, 'triangle', 0.05);
    } else {
      kam.dist = clamp(kam.dist * (1 + e.deltaY * 0.001), 9, 34);
    }
  }, { passive: false });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'r' || e.key === 'R') dreheTeil('y');
    else if (e.key === 'f' || e.key === 'F') dreheTeil('x');
  });

  document.getElementById('btn-mischen').addEventListener('click', function () {
    mischen();
    ton(300, 0.08, 'triangle', 0.08);
  });
  document.getElementById('btn-drehen').addEventListener('click', function () { dreheTeil('y'); });
  document.getElementById('btn-kippen').addEventListener('click', function () { dreheTeil('x'); });
  document.getElementById('btn-hoch').addEventListener('click', function () { ebeneAendern(1); });
  document.getElementById('btn-runter').addEventListener('click', function () { ebeneAendern(-1); });
  document.getElementById('btn-hilfe').addEventListener('click', zeigeLoesung);
  document.getElementById('btn-ton').addEventListener('click', function () {
    tonAn = !tonAn;
    this.textContent = tonAn ? '🔊 Ton' : '🔇 Ton';
  });
  document.getElementById('btn-nochmal').addEventListener('click', function () {
    mischen();
    ton(300, 0.08, 'triangle', 0.08);
  });

  /* ---------- Größe ---------- */
  function groesseAnpassen() {
    var dpr = window.devicePixelRatio || 1;
    breite = canvas.clientWidth || 800;
    hoehe = canvas.clientHeight || 500;
    canvas.width = Math.round(breite * dpr);
    canvas.height = Math.round(hoehe * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    focal = Math.min(breite * 0.9, hoehe * 1.15);
    schneeInit();
  }
  window.addEventListener('resize', groesseAnpassen);

  /* ---------- Start ---------- */
  groesseAnpassen();
  mischen();
  setInterval(function () {
    if (startZeit && !geloest) zeitEl.textContent = '⏱️ ' + zeitText();
  }, 500);
  requestAnimationFrame(zeichne);

  /* Minimaler Einblick für automatische Tests (test-smoke/Integration) */
  window.__wpDebug = {
    teile: function () { return teile; },
    drag: function () { return drag; },
    kam: kam
  };

})();
