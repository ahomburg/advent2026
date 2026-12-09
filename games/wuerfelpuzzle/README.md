# Würfelpuzzle 3D – Camper-Hans Edition 🧊

Ein räumliches **Soma-Puzzle**: Sieben Teile (3 bis 4 Würfelchen, zusammen 27)
müssen so zusammengesetzt werden, dass sie genau den **3×3×3-Würfel** im
Gitter-Rahmen füllen. Komplett standalone: keine Bibliotheken, kein Build,
kein Server nötig – das 3D rendert eine eigene Canvas-Engine.

## Spielprinzip

- **Teil greifen und mit der Maus ziehen** – es folgt dem Zeiger und rastet
  ins Raster ein. Roter Umriss = Platz belegt, beim Loslassen springt es zurück.
- **Ansicht drehen:** Hintergrund (freie Fläche) ziehen dreht die Kamera um
  das Puzzle, Mausrad zoomt.
- **Höhe wechseln:** Mausrad während des Ziehens (oder ⬆/⬇-Knöpfe) – nur
  im Rahmen kann man stapeln, außerhalb landet alles auf dem Boden.
- **Drehen/Kippen:** `R` bzw. `F`, Rechtsklick beim Ziehen oder die Knöpfe
  ↻/⤺ drehen das gewählte Teil um 90°.
- **Ziel:** Alle 27 Rahmen-Zellen gefüllt (🎯 n/27 zeigt den Fortschritt).
  Danach Konfetti, Jingle und Hans' Siegeskarte.
- **Lösung-Hilfe:** 💡 zeigt für 8 Sekunden eine gültige Lösung als
  schimmernde Würfelchen (der eingebaute Solver rechnet sie live aus).

## Die 7 Teile

Die klassischen Soma-Teile: Winkelchen (3), Lange Ecke, T-Stück, Zickzack,
Schraube, Gegenschraube und Dreibein (je 4 Würfelchen) – in den
Camper-Hans-Farben Sonne, Wald, Lagerfeuer, Himmel, Beere, Holz und See.

## Steuerung (Überblick)

| Aktion | Eingabe |
|---|---|
| Teil bewegen | Teil greifen + Maus ziehen |
| Ansicht drehen | Freie Fläche ziehen |
| Zoomen | Mausrad (ohne Teil in der Hand) |
| Höher / tiefer | Mausrad beim Ziehen, ⬆ / ⬇ |
| Teil drehen / kippen | `R` / `F`, Rechtsklick, ↻ / ⤺ |
| Neu mischen | 🔀 (auch nach dem Sieg) |

## Dateien

| Datei | Zweck |
|---|---|
| `index.html` | Spielseite |
| `js/logic.js` | Soma-Logik: Teile, Drehungen, Kollision, Solver (in Node testbar) |
| `js/spiel.js` | 3D-Canvas-Engine, Kamera, Interaktion, HUD, Sound |
| `style.css` | Spiel-spezifische Styles, nutzt `css/camper-hans.css` |
| `css/camper-hans.css` | Kopie des Design-Systems |
| `images/logos/` | Hans-Logos (Sticker im Kopf) |
| `test-smoke.js` | Smoke-Test: `node test-smoke.js` |

## Im Adventskalender

Eingetragen in `config/advent.config.js` als Türchen 14 (typ `"spiel"`).
