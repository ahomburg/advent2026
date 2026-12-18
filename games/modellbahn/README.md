# Modellbahn – Rund um den Christbaum 🚂🎄

Türchen 18: ein Modellbahn-Spiel in zwei Phasen – **2D planen, 3D fahren**.
Alles in einer **eigenen kleinen WebGL-Engine** – keine Abhängigkeiten, kein Build,
kein Server nötig.

## Spielprinzip

### Phase 1 – Planung (Vogelperspektive, Canvas 2D)

- Links steht die **Schienenkiste**: **4 Kurven** (in jede Richtung: NO, SO, SW, NW),
  **Gerade** (waagerecht ↔ und senkrecht ↕) und **8 Weichen** – je Abzweigrichtung
  (↑ → ↓ ←) eine normale Weiche und eine **Gegen-Weiche** (↖ ↗ ↘ ↙) mit gleichem
  Abzweig, aber Bogen in der anderen Zell-Ecke – für die **andere Fahrtrichtung**.
  Jede Schiene ist **genau ein Feld groß**, das Material ist **endlos**.
- Form per Klick auf die Kiste oder Tasten **1–0** (Kurven, Gerade, Weichen)
  bzw. **Q–R** (Gegen-Weichen) wählen, dann aufs Brett klicken.
  Erneuter Klick auf eine Schiene **dreht** 🔁 sie, Klick auf eine **Weiche wechselt
  ihre Stellung** (grünes Lämpchen = geradeaus, oranges = Abzweig), Rechtsklick
  **entfernt** sie.
- **Offene Enden blinken rot** – Ziel: eine **geschlossene Runde um den Christbaum**.
  Nebengleise an Weichen (z. B. ein Stumpfgleis) dürfen mit auf dem Brett liegen.
  Der Mini-Zug 🚂 fährt zur Belohnung schon in der 2D-Vorschau.
- Der **Play-Button** wird erst aktiv, wenn die Schienen eine geschlossene Runde bilden.

### Phase 2 – Play (3D-Fahrt, WebGL)

- Die geplante Anlage wird in eine 3D-Nachtszene gebaut: **alle** gelegten Gleise
  (auch Nebengleise) mit Schwellen und Schotter, Christbaum mit Lichterkugeln und
  Stern, Geschenke, Schneemann.
- Der **Advent-Express** (Lok + 3 Wagen, u. a. Flachwagen mit Bäumchen) fährt
  **endlos** seine Runden – mit „tuff tuff“-Tschuffs im Fahrtempo, langen
  „schuuuu“-Dampfstößen, weicher Zugpfeife und Rauch aus dem Schornstein.
- **Weichen umschalten 🔀:** Jede Weiche hat in der 3D-Ansicht einen kleinen Hebel
  mit Lampe (grün = geradeaus, orange = Abzweig). Ein Klick stellt sie um – die
  Stellung **bleibt immer erhalten**. Der Zug wird nahtlos auf die aktive Route
  **umgebucht** (nächster Punkt auf dem neuen Gleisverlauf): Läuft die Route
  einmal herum, dreht er weiter seine Runden; endet sie (z. B. Abzweig in ein
  Stumpfgleis), **rollt er bis zur Endkante nach und bleibt einfach stehen** –
  bis die Weiche zurückgestellt wird und die Fahrt automatisch weitergeht.
- **Fahrstand (unten Mitte):** Der **📣 Pfeifen-Button** (oder Taste `P`)
  betätigt die Zugpfeife. Das **Drehrad** ist der Fahrregler: Drehen stellt
  das Tempo von 0 bis ca. 55 km/h selbst ein – der Zeiger folgt dabei der
  Hand, und die km/h-Anzeige läuft mit. **Doppelklick aufs Drehrad** gibt
  das Tempo zurück an den Auto-Fahrer (der pro Runde etwas schneller wird).
- **Zwei Kameras** (Button oder Taste `C`): Drohne (Auto-Orbit, Ziehen drehen,
  Mausrad zoomen) und Zug-Kamera (Verfolgungsfahrt).
- `ESC` oder ✏️ = zurück zur Planung; die Anlage kann jederzeit umgebaut werden.

## Anlage speichern & teilen 💾

Über **💾 Teilen / Laden** (Planungsansicht) lässt sich die eigene Anlage als
kompakter **Code** speichern und mit anderen teilen:

- Die **6×6-Matrix** wird zeilenweise in einen **String** geschrieben – **je
  Zeichen ein Feld**, die **Zeilen mit `|` getrennt** (menschenlesbar).
  `0` = leeres Feld, die Gleistypen bekommen **Ziffern 1–9** – reichen die
  Ziffern nicht, geht es mit **a, b, c …** weiter. Beispiel (Oval mit Weiche
  auf Abzweig):

  ```
  000000|025f30|060060|060060|015540|000000
  ```
- Symboltabelle (Kleinbuchstaben gelten für die Stellung *Abzweig* bzw. die
  Gegen-Weichen):

  | Zeichen | Bedeutung |
  |---|---|
  | `0` | leeres Feld |
  | `1`–`4` | Kurve NO / SO / SW / NW |
  | `5`, `6` | Gerade ↔ / ↕ |
  | `7`–`9`, `a` | Weiche ↑ → ↓ ← (geradeaus) |
  | `b`–`e` | Gegen-Weiche ↖ ↗ ↘ ↙ (geradeaus) |
  | `f`–`i` | Weiche ↑ → ↓ ← auf **Abzweig** |
  | `j`–`m` | Gegen-Weiche ↖ ↗ ↘ ↙ auf **Abzweig** |

- **📋 Code kopieren** legt den Code in die Zwischenablage, **📥 Code laden**
  baut die Anlage aus einem eingefügten Code wieder auf. Der Trenner `|`,
  Leerzeichen und Zeilenumbrüche stören nicht – ein Code ohne Trenner
  funktioniert genauso. Ungültige Codes werden abgewiesen und lassen
  das Brett unangetastet.
- **🔗 Link kopieren** erzeugt eine URL mit `?bahn=<Code>` – öffnet der
  Empfänger den Link, steht die Anlage sofort auf dem Brett.

## Technisches

- **Geometrie-Modell:** Jede Kurve verbindet die Mittelpunkte zweier benachbarter
  Rasterzellen-Kanten (90°-Bogen um die gemeinsame Ecke, Radius = halbe Zelle);
  jede Gerade verbindet zwei gegenüberliegende Kantenmitten (genau ein Feld).
  Geschlossen ist die Runde, wenn die Verbindungskette einmal komplett herumläuft
  und alle Schienen erfasst.
- **3D:** rohes WebGL mit eingebaketem Licht (Mond + warmer Christbaum-Stern),
  Distanznebel, pro Frame nur Modell-Matrizen – komplett abhängigkeitsfrei.
- **Schnee/Sterne/Mond:** 2D-Canvas-Overlay über dem WebGL-Canvas.
- **Sound:** WebAudio-Synthesizer – Dampf-Tschuffs im Tempo des Zuges (4 pro
  Radumdrehung), gelegentliche „schuuuu“-Dampfstöße, Roll-Brummen, Zugpfeife
  (Abfahrt & Jubiläums-Runden) – alles live gerechnet, keine Audio-Dateien.
- `test-smoke.js`: spielbarer Smoke-Test ohne Browser (`node test-smoke.js`).

## Testen

```
node test-smoke.js
```

baut den Kreis automatisch, startet die Fahrt und prüft, dass der Zug tatsächlich
Runden dreht – inklusive Anlagen-Code (Round-Trip Encode/Decode, Overlay,
ungültige Codes).
