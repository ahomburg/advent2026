# Modellbahn – Rund um den Christbaum 🚂🎄

Türchen 18: ein Modellbahn-Spiel in zwei Phasen – **2D planen, 3D fahren**.
Alles in einer **eigenen kleinen WebGL-Engine** – keine Abhängigkeiten, kein Build,
kein Server nötig.

## Spielprinzip

### Phase 1 – Planung (Vogelperspektive, Canvas 2D)

- Die Kiste enthält **12 Kurvenschienen** (90°-Rundbögen) und **12 gerade Schienen** –
  jede belegt genau **ein Feld** des Rasters.
- Unten links per Button (oder Tasten `1`/`2`) zwischen **↩ Kurve** und **↔ Gerade**
  wechseln. Klick aufs Raster = Schiene setzen (die Rotation koppelt sich automatisch
  an bereits liegende Nachbarschienen an, wenn möglich).
- Erneuter Klick auf eine Schiene = **drehen** 🔁, Rechtsklick = zurück in die Kiste.
- **Offene Enden blinken rot** – Ziel: eine **geschlossene Runde um den Christbaum**
  in der Brettmitte, vom engen 4-Kurven-Kreis bis zur großen Ovalfahrt mit geraden
  Schienen. Der Mini-Zug 🚂 fährt zur Belohnung schon in der 2D-Vorschau.
- Der **Play-Button** wird erst aktiv, wenn die Schienen eine geschlossene Runde bilden.

### Phase 2 – Play (3D-Fahrt, WebGL)

- Die geplante Anlage wird in eine 3D-Nachtszene gebaut: Gleis mit Schwellen und
  Schotter, Christbaum mit Lichterkugeln und Stern, Geschenke, Schneemann.
- Der **Advent-Express** (Lok + 3 Wagen, u. a. Flachwagen mit Bäumchen) fährt
  **endlos** seine Runden – mit Glockenbimmeln, Tschuff-Takt und Rauch aus dem
  Schornstein.
- **Zwei Kameras** (Button oder Taste `C`): Drohne (Auto-Orbit, Ziehen drehen,
  Mausrad zoomen) und Zug-Kamera (Verfolgungsfahrt).
- `ESC` oder ✏️ = zurück zur Planung; die Anlage kann jederzeit umgebaut werden.

## Technisches

- **Geometrie-Modell:** Jede Kurve verbindet die Mittelpunkte zweier benachbarter
  Rasterzellen-Kanten (90°-Bogen um die gemeinsame Ecke, Radius = halbe Zelle);
  jede Gerade verbindet zwei gegenüberliegende Kantenmitten (genau ein Feld).
  Geschlossen ist die Runde, wenn die Verbindungskette einmal komplett herumläuft
  und alle Schienen erfasst.
- **3D:** rohes WebGL mit eingebaketem Licht (Mond + warmer Christbaum-Stern),
  Distanznebel, pro Frame nur Modell-Matrizen – komplett abhängigkeitsfrei.
- **Schnee/Sterne/Mond:** 2D-Canvas-Overlay über dem WebGL-Canvas.
- **Sound:** WebAudio-Synthesizer (Glocken + Dampf-Tschuff), kein Audio-Dateien.
- `test-smoke.js`: spielbarer Smoke-Test ohne Browser (`node test-smoke.js`).

## Testen

```
node test-smoke.js
```

baut den Kreis automatisch, startet die Fahrt und prüft, dass der Zug tatsächlich
Runden dreht.
