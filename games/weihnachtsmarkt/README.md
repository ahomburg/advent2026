# Weihnachtsmarkt – Quer durchs Gedränge 🎄

Ein 3D-First-Person-Spiel in einer **eigenen kleinen WebGL-Engine** – keine Abhängigkeiten,
kein Build, kein Server nötig. Quer durch den abendlichen Weihnachtsmarkt, vom
Eingangsportal bis zu Hans' Camper am anderen Ende – und dazwischen: **furchtbar viele
Menschen**.

## Spielprinzip

- Du startest am **Markteingang** (Portal mit WEIHNACHTSMARKT-Schild).
- Ziel: die **Ziellinie bei Hans' Camper** am Ende des Marktes erreichen
  (großer Weihnachtsbaum + Lagerfeuer als Leuchtfeuer).
- Der Weg führt durchs Gedränge: **Stehende, Plaudergrüppchen und Schlendrer**.
- **Physik:** An Menschen prallst du ab (Reflexion mit Restitution) – du musst die
  Lücken finden. Rempler werden gezählt, die Kamera wackelt kurz.
- **Rempler-Effekt:** Bei jedem Zusammenstoß prallst du merklich zurück, der
  Bildrand blitzt auf und es gibt einen **dumpfen Knall** – und der Angerempelte
  **mosert hörbar und sichtbar**: tiefes Genurgle plus Sprechblasen-Plakette überm
  Kopf („Hey!", „Autsch!", „Pass doch auf!" …).
- **Punkte:** Untwegs sammelst du Leckereien, und wer schnell ist, kassiert Bonus:

| Sammelbares | Punkte | Extra |
|---|---|---|
| ☕ Glühwein | 25 | 5 s **Glühwein-Kick** (+38 % Tempo) |
| 🌭 Bratwurst | 20 | – |
| 🍪 Kekse | 15 | – |
| ⭐ Zimtstern | 40 | selten! |

- **Zeit-Bonus:** Ankunft unter 45 Sekunden → **+5 Punkte pro Sekunde** darunter.
- **💥 Rempler-Malus:** Jeder Zusammenstoß kostet 3 Punkte.
- **Punkte-Rekord und Bestzeit** werden lokal gespeichert (localStorage).
- Der Fortschrittsbalken oben zeigt, wie weit du schon bist.

## Stimmung

Abend, dunkel, Nebel, Mond und Sterne – Buden links und rechts mit warmem
Innenlicht, **Lichterketten quer über den Weg** (eine große und eine kleinere Ebene
höher dazwischen) sowie **Lichterketten am Rand**: ein Kabel mit kleinen
Leuchtpunkten entlang beider Budenfronten.
Dazu **geschmückte Tannenbäume** mit Schneekappen, bunten Kugeln und Sternspitze
in den Lücken zwischen den Buden, Schneefall, Kulissen-Bäume hinter den Buden und
Schneeränder am Weg. Am Ende leuchten der große Weihnachtsbaum und Hans' Lagerfeuer.

## Steuern

| Taste | Wirkung |
|---|---|
| `W`/`A`/`S`/`D` oder Pfeiltasten | Laufen / umsehen |
| `Maus` | Umsehen (Klick fängt die Maus; alternativ ziehen bei gedrückter Taste) |
| `Shift` | Rennen |
| `R` | Neustart |
| `P` | Pause |
| `M` | Ton an/aus |

**Handy/Tablet:** linke Bildschirmhälfte = Lauf-Joystick, rechte Hälfte = umsehen.

## Gedränge

Die Strecke ist bewusst kompakt (~80 m) – mit **144 Menschen** heißt das: richtig
dichtes Gedränge. Zusammensetzung der Menge: ca. 55 % Einzelgänger, 30 %
Plaudergrüppchen (stehen im Kreis, wippen), 15 % Schlendrer (laufen langsam den
Weg auf und ab und warten, wenn jemand im Weg steht).

Für Tests: `index.html?menschen=200` setzt die Menschenzahl beim Start.

## Technik (kurz)

- Eigene WebGL-Engine (WebGL 1, 3 kleine Shader-Programme), keine externen Bibliotheken.
- Statische Szene wird **einmal mit Licht gebacken** (Vertex-Colors): Lichterketten-
  Birnen, Buden-Innenlicht, Feuer und Baumlichter stecken als Punktlichter in einem
  räumlichen Gitter; der Nebel macht die Tiefe.
- Menschen: pro Person ein kleines Mesh (Mantel, Schal, Kopf, Mütze, evtl. Glühwein),
  Tint pro Frame aus umliegenden Lichtern, wippen/pendeln leicht.
- Schnee & Sterne als GPU-Punkte; Buden-Schilder als Canvas-Texturen.
- Ton komplett per WebAudio generiert (Schritte, Rempler, Glühwein-Pling, Ziel-Jingle).

## Spielen

Einfach `index.html` im Browser öffnen (Doppelklick genügt) – oder über Türchen 8
im Adventskalender. Für die Türchen-Tests: `index.html?datum=2026-12-08` am Kalender
oder `testmodus: true` in `config/advent.config.js`.

## Smoke-Test

`test-smoke.js` spielt das Spiel komplett headless durch: `node test-smoke.js`
startet, läuft (mit Stau-Ausweich-Logik) bis zum Ziel und prüft Punkteanzeige,
Zeit-Bonus und Ziel-Overlay – erwartet `SMOKE-OK ...` am Ende.
