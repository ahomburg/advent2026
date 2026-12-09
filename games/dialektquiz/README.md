# Dialekt-Quiz – Camper-Hans Edition 🗣️

Hans tingelt mit dem Camper durch ganz Deutschland – und kommt überall mit einem
anderen Zungenschlag ins Lager. **Errate, aus welcher Ecke sein Camping-Spruch kommt!**

Komplett standalone: keine Abhängigkeiten, kein Build, kein Server nötig.

## Spielprinzip

- **8 Fragen pro Runde**, neu gemischt aus **12 Dialekten**.
- Hans ruft einen Camping-Spruch im Dialekt – du wählst die Region aus
  **4 Antwortmöglichkeiten**.
- Nach der Antwort zeigt Hans die **Auflösung** mit hochdeutscher Übersetzung
  und einer kleinen Dialekt-Kunde.
- **1× Hans-Flüsterhilfe** pro Runde: Hans schmeißt zwei falsche Antworten raus.
- **🔊 Vorlesen-Funktion:** Falls der Browser `speechSynthesis` unterstützt,
  liest Hans den Dialekt vor (bewusst langsam – schließlich Dialekt!).
- Am Ende gibt es einen **Rang** – vom „Dialekt-Detektiv vom Dienst“ 🏆 bis
  „Halblangsam, aber zeltfest“ ⛺.

## Die 12 Dialekte

| Region | Erkennungszeichen |
|---|---|
| 🥨 Bayern | „Griaß God“, „Maß“, Endungen auf -a |
| 🍜 Schwaben | „gell?“ an jedem Satzende |
| 🎿 Sachsen | unendlich gedehnte Vokale („Zeld“, „umm“) |
| 🍺 Köln (Kölsch) | alles mit Ö: „Kütt“, „Föhr“ |
| ⚒️ Ruhrgebiet | wegfallendes T: „maachen wer“, „kriegsse“ |
| 🍎 Hessen | „Äbbelwoi“, „ebbes“ |
| 🐻 Berlin | „Ick“, „det“, aus G wird J |
| 🍷 Pfalz | „ens“, „mid“, Saumagen |
| 🇦🇹 Österreich | „Servas“, Marille, Verkleinerungen auf -l |
| ⛵ Nordseeküste (Platt) | „Moin“, „slaat up“, „kaken“ |
| 🥨 Franken | „a bissla“, „ädds“, Schäuferle |
| 🇨🇭 Schweiz | alles auf „-li“: Zältli, Füürli |

Alle Sprüche sind frei erfunden, aber dialect-typisch eingefärbt – das Quiz will
Spielspaß, keine Sprachwissenschaft. 😄

## Dateien

| Datei | Zweck |
|---|---|
| `index.html` | Quiz + Logik (vanilla JS, inline) |
| `style.css` | Spiel-spezifische Styles, nutzt `css/camper-hans.css` |
| `css/camper-hans.css` | Kopie des Design-Systems (Version siehe Datei-Header) |
| `images/logos/` | Hans-Logos (Sticker im Kopf) |
| `test-smoke.js` | Smoke-Test: `node test-smoke.js` |

## Im Adventskalender

Eingetragen in `config/advent.config.js` als Türchen 9 (typ `"spiel"`):

```js
spiel: "games/dialektquiz/index.html"
```

Das Spiel wird im Kalender per iframe im Overlay geöffnet (Esc schließt).
