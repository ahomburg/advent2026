# Modellbahn – Rund um den Christbaum 🚂🎄

Türchen 18: ein Modellbahn-Spiel in zwei Phasen – **2D planen, 3D fahren**.
Alles in einer **eigenen kleinen WebGL-Engine** – keine Abhängigkeiten, kein Build,
kein Server nötig.

## Spielprinzip

### Phase 1 – Planung (Vogelperspektive, Canvas 2D)

- Der Spieler bekommt eine **Kiste mit 4 gebogenen Schienen** (90°-Kurven).
- Klick aufs Raster = Schiene setzen (die Rotation koppelt sich automatisch an
  bereits liegende Nachbarschienen an, wenn möglich).
- Erneuter Klick auf eine Schiene = **drehen** 🔁, Rechtsklick = zurück in die Kiste.
- **Offene Enden blinken rot** – Ziel: ein **geschlossener Kreis um den Christbaum**
  in der Brettmitte. Der Mini-Zug 🚂 fährt zur Belohnung schon in der 2D-Vorschau.
- Der **Play-Button** wird erst aktiv, wenn die Schienen einen geschlossenen
  Kreis bilden.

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
  Rasterzellen-Kanten; der Bogen ist ein Viertelkreis um die gemeinsame Ecke
  (Radius = halbe Zelle). Geschlossen ist der Kreis, wenn die Verbindungskette
  einmal komplett herumläuft und alle Schienen erfasst.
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
