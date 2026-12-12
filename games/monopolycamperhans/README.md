# Weihnachts-Monopoly – Camper Hans Edition 🎩

Kompaktes Monopoly für **2 Spieler** (Hot-Seat am selben Bildschirm) mit
Camper Hans: Kaufe Weihnachtsmarkt, Glühweinbude und Hans’ Traumcamping-Platz,
baue Tannen 🎄 und Hütten 🏕️ und ruiniere den anderen Spieler mit saftigen
Mieten.

Komplett standalone: keine Abhängigkeiten, kein Build, kein Server nötig.

## Spielprinzip

- **5×5-Brett mit 16 Feldern** – schnell gespielt, alle Felder schön groß und
  lesbar. 6 Straßen in 3 Farb-Gruppen, 2 Bahnhöfe, 2 Steuerfelder,
  1 Ereignis- ❄️ und 1 Gemeinschaftsfeld 🎁, 4 Ecken.
- **2 Spieler gegeneinander:** Namen auf dem Startbildschirm eintragen –
  Spieler 1 fährt den Camper 🚐 (rot), Spieler 2 das Rentier 🦌 (blau).
- **Würfeln & ziehen:** 2 Würfel, Pasch = nochmal würfeln (3 Pasch = Auszeit!),
  über LOS gibt es 200 Taler.
- **Kaufen & Mieten:** Grundmiete, doppelte Miete bei kompletter Farb-Gruppe,
  Bahnhöfe bringen 25 Taler (beide im Besitz: 50 Taler).
- **Bauen:** Wer eine komplette Farb-Gruppe besitzt, darf Tannen 🎄 bauen
  (gleichmäßig, max. 4) – die 5. Stufe ist die Hütte 🏕️. Mieten steigen
  dramatisch.
- **Karten:** Je 10 Ereignis- und Gemeinschaftskarten mit Camping- und
  Weihnachtsüberraschungen.
- **Auszeit-Zelt ⛺ (Gefängnis):** Pasch würfeln, 50 Taler Kaution zahlen –
  oder nach 3 Versuchen zahlen und würfeln.
- **Spielende:** Wer pleite ist, verliert sofort. Zusatz-Ende nach 30 Runden
  (der Glühwein wird sonst kalt) – dann gewinnt der Reichste.

## Übersicht: Die 16 Felder

| # | Feld | # | Feld |
|---|---|---|---|
| 0 | 🔥 LOS | 8 | 🅿️ Rastplatz |
| 1 | Tannenallee (60) | 9 | Skilift (150) |
| 2 | ❄️ Ereignis | 10 | Silvester-Boulevard (250) |
| 3 | Lichterweg (60) | 11 | 🎁 Gemeinschaft |
| 4 | ⛺ Auszeit-Zelt | 12 | 🚨 Zurück ins Zelt! |
| 5 | Glühweinbude (120) | 13 | Hans’ Traumcamping-Platz (320) |
| 6 | Hans’ Werkstatt (150) | 14 | Keksdosen-Steuer (100) |
| 7 | Weihnachtsmarkt (140) | 15 | Zoll: Lebkuchen (100) |

## Dateien

| Datei | Zweck |
|---|---|
| `index.html` | Brett, Regeln, komplette Spiellogik (vanilla JS, inline) |
| `style.css` | Brett-Raster (5×5), Felder, Tokens, Modals; nutzt `css/camper-hans.css` |
| `css/camper-hans.css` | Kopie des Design-Systems (Version siehe Datei-Header) |
| `images/logos/` | Hans-Logos (Sticker im Kopf, Logo in der Brettmitte) |
| `test-smoke.js` | Smoke-Test: `node test-smoke.js` |
| `test-runde.js` | Integrations-Test: spielt komplette Partien durch, `node test-runde.js` |

## Im Adventskalender

Eingetragen in `config/advent.config.js` als Türchen 16 (typ `"spiel"`):

```js
spiel: "games/monopolycamperhans/index.html"
```

Das Spiel wird im Kalender per iframe im Overlay geöffnet (Esc schließt).
