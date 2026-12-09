# Schiebepuzzle – Hans’ Weihnachtsmobil 🧩

Ein klassisches **15-Puzzle (4×4)** mit einem weihnachtlichen Camper-Motiv –
komplett standalone: keine Abhängigkeiten, kein Build, kein Server nötig.

## Spielprinzip

- 15 Kacheln + eine Lücke: Schiebe die Kacheln so, dass das Motiv wieder
  komplett zusammensteht.
- **Komfort-Steuerung:** Klick auf eine Kachel in derselben **Reihe oder
  Spalte** wie die Lücke schiebt alle Kacheln dazwischen auf einen Zug.
- **Zug- und Zeitanzeige** (Uhr startet mit dem ersten Zug).
- **Nummern-Hilfe:** Auf Knopfdruck zeigen die Kacheln ihre Zielposition (1–15).
- **Vorschau:** Das fertige Motiv hängt klein im Kopf des Spiels.
- **Immer lösbar:** Gemischt wird ausschließlich über legale Züge vom
  gelösten Zustand aus – unlösbare Stellungen können gar nicht entstehen.

## Das Motiv

`motiv.svg` ist eine handgezeichnete Vektor-Szene in den Camper-Hans-Farben:
Hans’ roter Camper mit Dach-Lichterkette und Fensterkranz bei Nacht, Mond,
Sterne, Schneeflocken, Weihnachtsbaum mit Kugeln, Geschenke und ein
Schneemann. Die Kacheln zeigen Ausschnitte davon per `background-position`
(`400% 400%` bei 4×4).

## Dateien

| Datei | Zweck |
|---|---|
| `index.html` | Spiel + Logik (vanilla JS, inline) |
| `motiv.svg` | Das Puzzle-Motiv (Quadrat, 600×600) |
| `style.css` | Spiel-spezifische Styles, nutzt `css/camper-hans.css` |
| `css/camper-hans.css` | Kopie des Design-Systems (Version siehe Datei-Header) |
| `images/logos/` | Hans-Logos (Sticker im Kopf) |
| `test-smoke.js` | Smoke-Test: `node test-smoke.js` |

## Im Adventskalender

Eingetragen in `config/advent.config.js` als Türchen 13 (typ `"spiel"`):

```js
spiel: "games/schiebepuzzle/index.html"
```

Das Spiel wird im Kalender per iframe im Overlay geöffnet (Esc schließt).
