# Hans the Worm 🪱 – Willy-the-Worm-Klon (Camper-Hans-Edition)

Türchen 22: ein Klon des Klassikers **„Willy the Worm"** (1985) –
Donkey-Kong-Prinzip mit Camper Hans in der Hauptrolle.
Canvas 2D, keine Abhängigkeiten, kein CDN, kein Build, kein Server nötig.

## Spielprinzip

- Hans startet **unten** und klettert über **Plattformen und Leitern** nach oben
  (wie Willy zur Glocke) – oben wartet das **Zelt mit dem Lagerfeuer** 🔥.
  Wer es erreicht, entzündet das Feuer: **Level geschafft!**
- **Eiszapfen** ❄️ (statt der Äpfel im Original) fallen von oben und zerschellen
  auf den Plattformen – durch Lücken rutschen sie auf tiefere Ebenen durch.
- **Schneebälle** ⛄ rollen vom Gipfel herab (wie die Fässer bei Donkey Kong):
  Sie patrouillieren auf den Ebenen, prallen an Wänden ab, fallen an Leitern
  und durch Lücken immer weiter nach unten – bis sie am Boden die Wand
  erreichen und verschwinden. Pro Level gibt es bis zu 3–6 Bälle gleichzeitig.
- **Baumstämme** 🪵 (statt der Blöcke im Original) patrouillieren auf Plattformen
  hin und her – Timing ist alles.
- **Marshmallows** 🍬 auf dem Weg geben **+50 Punkte**.
- **3 Herzen** ❤️: Ein Treffer kostet ein Herz und setzt Hans zurück an den Start
  des Levels. Ohne Herzen: Game Over (mit Punkten und Bestwert).
- **8 Level** mit steigendem Tempo („Erster Aufstieg" bis „Gipfelsturm"),
  danach ist der Gipfel gestürmt 🏆.
- Levelabschluss: **+400 Punkte + 100 pro übrigem Herz**.
- **Bestwert** wird im localStorage gespeichert (`advent2026-hans-worm`).

## Steuerung

- **Pfeiltasten** oder **WASD**: ◀ ▶ laufen, ▲ ▼ Leiter klettern
  (Lücken blockieren – wie im Original kein Springen)
- Auf Touch-Geräten: die **Knöpfe unten** ◀ ▲ ▼ ▶
- **P** = Pause, **Enter** = Start/Weiter

## Technik

- `index.html` + `style.css` + `js/game.js` – Canvas-2D-Spiel mit
  datengetriebenen Leveln (Plattform-Segmente, Leitern, Block-Patrouillen,
  Eiszapfen-Intervalle), WebAudio-Piepser, Hans-Sprites aus
  `images/character/` (mit gezeichnetem Fallback).
- Level sind **BFS-validiert**: Ziel und alle Marshmallows sind vom Start aus
  erreichbar, jede Leiter verbindet echte Plattformen.
- `test-smoke.js`: `node test-smoke.js` – testet alle 8 Level (Geometrie +
  Lösbarkeit), Laufen/Klettern/Kantenblock, Eiszapfen (Fall, Zerschellen,
  Treffer), Schneebälle (Rollen, Wandabprall, Leiter-/Lücken-Fall, Landen,
  Boden-Despawn, Treffer, Spawn-Takt), Baumstämme (Patrouille, Grenzen,
  Treffer), Marshmallows, Herzen, Game Over, Levelwechsel, Bestwert und Pause.
