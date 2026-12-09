/* ============================================================
   Würfelpuzzle 3D – Logik (ohne DOM, auch in Node testbar)
   Soma-Würfel: 7 Teile (1×3 + 6×4 Würfelchen = 27),
   richtig zusammengesetzt ergeben sie einen 3×3×3-Würfel.
   ============================================================ */
"use strict";

var WPLogik = (function () {

  var N = 3; /* Kantenlänge des Zielwürfels */

  /* ---------- Soma-Teile (Normalform: min x/y/z = 0) ---------- */
  var TEILE = [
    { id: "V", name: "Winkelchen", farbe: "#FFCB3C", zellen: [[0,0,0],[1,0,0],[0,1,0]] },
    { id: "L", name: "Lange Ecke", farbe: "#4E9F3D", zellen: [[0,0,0],[1,0,0],[2,0,0],[0,0,1]] },
    { id: "T", name: "T-Stück",   farbe: "#E8623C", zellen: [[0,0,0],[1,0,0],[2,0,0],[1,0,1]] },
    { id: "Z", name: "Zickzack",  farbe: "#6FC3E8", zellen: [[0,0,0],[1,0,0],[1,0,1],[2,0,1]] },
    { id: "S", name: "Schraube",  farbe: "#B14E8D", zellen: [[0,0,0],[1,0,0],[1,1,0],[1,1,1]] },
    { id: "A", name: "Gegenschraube", farbe: "#8B5A2B", zellen: [[1,0,0],[0,0,0],[0,1,0],[0,1,1]] },
    { id: "D", name: "Dreibein",  farbe: "#2F7FA6", zellen: [[0,0,0],[1,0,0],[0,0,1],[0,1,0]] }
  ];

  /* ---------- Zellen-Helfer ---------- */

  function kopie(zellen) {
    return zellen.map(function (c) { return c.slice(); });
  }

  /* Zellen sortieren + auf min 0 verschieben (kanonische Normalform) */
  function normalisiere(zellen) {
    var z = kopie(zellen);
    var minX = Infinity, minY = Infinity, minZ = Infinity, i;
    for (i = 0; i < z.length; i++) {
      if (z[i][0] < minX) minX = z[i][0];
      if (z[i][1] < minY) minY = z[i][1];
      if (z[i][2] < minZ) minZ = z[i][2];
    }
    for (i = 0; i < z.length; i++) {
      z[i][0] -= minX; z[i][1] -= minY; z[i][2] -= minZ;
    }
    z.sort(function (a, b) {
      return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
    });
    return z;
  }

  function schluessel(zellen) {
    return zellen.map(function (c) { return c.join(","); }).join(";");
  }

  /* 90°-Drehung um eine Achse durch den Ursprung, danach normalisiert.
     "y" = nach rechts drehen (Grundriss), "x" = nach hinten kippen, "z" = Rollen */
  function drehe(zellen, achse) {
    var z = kopie(zellen), i;
    for (i = 0; i < z.length; i++) {
      var x = z[i][0], y = z[i][1], w = z[i][2];
      if (achse === "y") { z[i] = [w, y, -x]; }
      else if (achse === "x") { z[i] = [x, -w, y]; }
      else { z[i] = [-y, x, w]; }
    }
    return normalisiere(z);
  }

  /* Alle 24 Raumdrehungen als Normalformen (Duplikate entfernt) */
  function orientierungen(zellen) {
    var seen = {}, liste = [], stapele = [normalisiere(zellen)], i, j;
    for (i = 0; i < stapele.length; i++) {
      var z = stapele[i];
      var k = schluessel(z);
      if (seen[k]) continue;
      seen[k] = true;
      liste.push(z);
      /* Drehungen um y (4x), kombiniert mit Kippern um x/z – Breitensuche
         über alle Drehungen erreicht so alle 24 Orientierungen. */
      var nexts = [drehe(z, "y"), drehe(z, "x"), drehe(z, "z")];
      for (j = 0; j < nexts.length; j++) stapele.push(nexts[j]);
    }
    return liste;
  }

  /* ---------- Platzierungs-Helfer ---------- */

  /* Absolute Zellen: origin + Zellen des Teils */
  function absolut(zellen, origin) {
    return zellen.map(function (c) {
      return [c[0] + origin[0], c[1] + origin[1], c[2] + origin[2]];
    });
  }

  function zellenIndex(c) { return c[0] + c[1] * 100 + c[2] * 10000; }

  function kollidiert(zellenA, originA, zellenB, originB) {
    var bSet = {}, i;
    var b = absolut(zellenB, originB);
    for (i = 0; i < b.length; i++) bSet[zellenIndex(b[i])] = true;
    var a = absolut(zellenA, originA);
    for (i = 0; i < a.length; i++) {
      if (bSet[zellenIndex(a[i])]) return true;
    }
    return false;
  }

  /* Alle Würfelchen innerhalb des 3x3x3-Rahmens? */
  function imRahmen(zellen, origin) {
    var z = absolut(zellen, origin), i;
    for (i = 0; i < z.length; i++) {
      if (z[i][0] < 0 || z[i][0] >= N || z[i][1] < 0 || z[i][1] >= N || z[i][2] < 0 || z[i][2] >= N) return false;
    }
    return true;
  }

  /* Wie viele Rahmen-Zellen sind belegt (Duplikate zählen einmal)? */
  function rahmenStand(teilPlatzierungen) {
    var set = {}, i, j;
    for (i = 0; i < teilPlatzierungen.length; i++) {
      var p = teilPlatzierungen[i];
      var z = absolut(p.zellen, p.origin);
      for (j = 0; j < z.length; j++) {
        var c = z[j];
        if (c[0] >= 0 && c[0] < N && c[1] >= 0 && c[1] < N && c[2] >= 0 && c[2] < N) {
          set[zellenIndex(c)] = true;
        }
      }
    }
    return Object.keys(set).length;
  }

  function istGeloest(teilPlatzierungen) {
    return rahmenStand(teilPlatzierungen) === N * N * N;
  }

  /* ---------- Lösungs-Solver (für die Lösungs-Hilfe) ----------
     Backtracking über alle noch freien Teile: Jedes noch nicht
     verwendete Teil darf die erste freie Rahmenzelle belegen
     (alle Orientierungen, alle Zellen des Teils als Treffer).
     Vollständig und dadurch garantiert erfolgreich, weil der
     Soma-Würfel lösbar ist (siehe test-smoke.js). */
  function loese() {
    var grid = {}, loesung = [], benutzt = [];
    /* Orientierungen je Teil einmal vorberechnen */
    var orients = TEILE.map(function (t) { return orientierungen(t.zellen); });

    function passt(zellen, origin) {
      var z = absolut(zellen, origin), i;
      for (i = 0; i < z.length; i++) {
        if (z[i][0] < 0 || z[i][0] >= N || z[i][1] < 0 || z[i][1] >= N ||
            z[i][2] < 0 || z[i][2] >= N) return false;
        if (grid[zellenIndex(z[i])]) return false;
      }
      return true;
    }

    function setze(zellen, origin, wert) {
      var z = absolut(zellen, origin), i;
      for (i = 0; i < z.length; i++) grid[zellenIndex(z[i])] = wert;
    }

    /* Suche füllt immer die erste freie Rahmenzelle (scannt x, dann y,
       dann z) – das macht das Backtracking blitzschnell. */
    function ersteLeereZelle() {
      for (var y = 0; y < N; y++) {
        for (var x = 0; x < N; x++) {
          for (var z2 = 0; z2 < N; z2++) {
            if (!grid[zellenIndex([x, y, z2])]) return [x, y, z2];
          }
        }
      }
      return null;
    }

    function suche() {
      if (loesung.length >= TEILE.length) return true;
      var frei = ersteLeereZelle();
      if (!frei) return false;
      for (var ti = 0; ti < TEILE.length; ti++) {
        if (benutzt[ti]) continue;
        var teilOrients = orients[ti];
        for (var oi = 0; oi < teilOrients.length; oi++) {
          var zellen = teilOrients[oi];
          for (var ci = 0; ci < zellen.length; ci++) {
            var origin = [frei[0] - zellen[ci][0],
                          frei[1] - zellen[ci][1],
                          frei[2] - zellen[ci][2]];
            if (origin[0] < 0 || origin[1] < 0 || origin[2] < 0) continue;
            if (!passt(zellen, origin)) continue;
            setze(zellen, origin, true);
            benutzt[ti] = true;
            loesung.push({ id: TEILE[ti].id, zellen: kopie(zellen), origin: origin.slice() });
            if (suche()) return true;
            loesung.pop();
            benutzt[ti] = false;
            setze(zellen, origin, false);
          }
        }
      }
      return false;
    }

    if (!suche()) return null;
    return loesung.map(function (p) { return { id: p.id, zellen: p.zellen, origin: p.origin }; });
  }

  return {
    N: N,
    TEILE: TEILE,
    kopie: kopie,
    normalisiere: normalisiere,
    schluessel: schluessel,
    drehe: drehe,
    orientierungen: orientierungen,
    absolut: absolut,
    kollidiert: kollidiert,
    imRahmen: imRahmen,
    rahmenStand: rahmenStand,
    istGeloest: istGeloest,
    loese: loese
  };

})();

/* Node-Kompatibilität für den Smoke-Test */
if (typeof module !== "undefined" && module.exports) {
  module.exports = WPLogik;
}
