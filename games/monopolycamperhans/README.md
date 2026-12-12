# Weihnachts-Monopoly – Camper Hans Edition 🎩

Klassisches Monopoly mit Camper Hans – ganz im Adventsstil: Kaufe
Weihnachtsmarkt, Glühweinbude und Hans’ Traumcamping-Platz, baue Tannen 🎄
und Hütten 🏕️ und treibe deine Gegner in den Ruin.

Komplett standalone: keine Abhängigkeiten, kein Build, kein Server nötig.

## Spielprinzip

- **40-Felder-Brett** im klassischen Monopoly-Layout (11×11-Raster).
- **1 menschlicher Spieler (Du 🚐) gegen 1–3 Bot-Gegner** (Rudi Rentier 🦌,
  Frosty ⛄, Pingu 🐧).
- **Würfeln & ziehen:** 2 Würfel, Pasch = nochmal würfeln (3 Pasch = Auszeit!),
  über LOS gibt es 200 Taler.
- **Kaufen & Mieten:** 22 Straßen in 8 Farb-Gruppen, 4 „Bahnhöfe“
  (Hans’ Werkstatt, Skilift, Wanderparkplatz, Rasthof Nordpol), 2 Werke
  (Stromanschluss, WLAN & Dusche), Steuern.
- **Bauen:** Wer eine komplette Farb-Gruppe besitzt, darf Tannen 🎄 bauen
  (gleichmäßig, max. 4) – die 5. Stufe ist die Hütte 🏕️. Mieten steigen dramatisch.
- **Karten:** Je 10 ❄️ Ereignis- und 🎁 Gemeinschaftskarten mit Camping- und
  Weihnachtsüberraschungen.
- **Auszeit-Zelt ⛺ (Gefängnis):** Pasch würfeln, 50 Taler Kaution zahlen –
  oder nach 3 Versuchen zahlen und würfeln.
- **Spielende:** Letzter mit Talern gewinnt. Zusatz-Ende nach 60 Runden
  (der Glühwein wird sonst kalt) – dann gewinnt der Reichste.

## Besitz zeigen sich durch

- Farbige Rahmen um die Felder (Spielerfarbe)
- Tannen/Hütten im Feld
- Alle Figuren stehen als Emoji im Feld

## Dateien

| Datei | Zweck |
|---|---|
| `index.html` | Brett, Regeln, komplette Spiellogik (vanilla JS, inline) |
| `style.css` | Brett-Raster, Felder, Tokens, Modals; nutzt `css/camper-hans.css` |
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
