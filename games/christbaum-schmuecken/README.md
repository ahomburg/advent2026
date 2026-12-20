# Christbaum schmücken – 3D 🎄

Türchen 22: ein 3D-Christbaum zum Selbst-Schmücken – alles in einer **eigenen kleinen
WebGL-Engine** (keine Abhängigkeiten, kein CDN, kein Build, kein Server nötig).

## Spielprinzip

- In der Mitte der nächtlichen Szene steht ein **großer Christbaum aus 4 Kegelschichten** –
  noch ganz ohne Schmuck 🌲. Rundherum: Mond, Sterne, Schneefall, Geschenke und ein Schneemann.
- **Links die Schmuckkiste:** 6 Kugeln (rot, gold, blau, grün, lila, silber), 3 Kerzen
  (weiß, rot, blau), ein goldener Stern ⭐ und ein Entfernen-Modus 🧹.
- **Schmuck wählen und auf den Baum klicken:** Per Raycast wird der Klick auf die
  Baumkegel umgerechnet – Kugeln hängen am Ast, Kerzen stehen auf dem Zweig, der Stern
  landet auf der Spitze.
- **Rechtsklick** (oder 🧹-Modus + Klick) entfernt den Schmuck an der angeklickten Stelle.
- **💡 Lichterkette** schaltet blinkende Birnchen am Baum an/aus (Taste `L`).
- **Kamera:** Ziehen dreht, Mausrad zoomt; nach 4 s Leerlauf dreht der Baum langsam von selbst.

## Christbaum teilen 💾

- Jedes Schmuckstück wird als **3 Zeichen Code** kodiert (Palette, Schicht, Winkel, Höhe).
- **💾 Teilen** öffnet ein Overlay: **Code kopieren** (an Freunde schicken) oder
  **Link kopieren** – der Link enthält `?baum=<Code>` und öffnet beim Empfänger
  **genau deinen geschmückten Baum**.
- Umgekehrt kann ein erhaltener Code im Overlay geladen werden (**📥 Code laden**).
- Der eigene Baum wird zusätzlich im **localStorage** gespeichert und ist beim
  nächsten Besuch wieder da.

## Technik

- `index.html` + `style.css` + `js/game.js` – Mini-WebGL-Engine mit in die Vertexfarben
  gebackenem Licht (Umgebung + Sonne/Mond + warme Spitzen-Lichtquelle), Fog, 2D-Schnee-Overlay.
- Raycast: analytischer Schnitt Strahl ∩ Kegel für Platzieren, Strahl ∩ Kugel fürs Entfernen.
- `test-smoke.js`: `node test-smoke.js` – testet Palette, Platzieren/Entfernen, Code-Rundtrip,
  ungültige Codes, Teilen-Link/URL, localStorage, Lichterkette und den Render-Loop (Mock-WebGL).
