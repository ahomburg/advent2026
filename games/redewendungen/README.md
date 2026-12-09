# Verrückte Redewendungen – Camper-Hans Edition 💬

Hans öffnet sein **Kuriositäten-Museum der deutschen Sprache**: 5 Fragen zu den
verrücktesten Redewendungen – Bedeutung, Herkunft und die Geschichten dahinter.

Komplett standalone: keine Abhängigkeiten, kein Build, kein Server nötig.

## Spielprinzip

- **5 Fragen** zu kuriosen deutschen Redewendungen (Multiple Choice, 4 Optionen).
- Nach jeder Antwort erklärt Hans die **Herkunft und Bedeutung** – hier lernt
  man beim Rätseln wirklich etwas.
- **1× Hans-Flüsterhilfe** pro Runde: Er schmeißt zwei falsche Antworten raus.
- Am Ende gibt es einen **Rang** – vom „Sprichwort-Sammler vom Dienst“ 🏆 bis
  „Du hast Tomaten auf den Augen“ ⛺.
- Die letzte Frage ist eine **Bonus-Emoji-Frage** für Sprach-Detektive. 🐻💃🎉

## Die Fragen (Spoiler!)

| Redewendung | Thema |
|---|---|
| „Der Blitz soll dich beim Scheißen treffen!“ | uralter, drastischer Fluch |
| „Schwein gehabt“ | Spottpreis für den schlechtesten Schützen |
| „Ich verstehe nur Bahnhof“ | kriegsmüde Soldaten im Ersten Weltkrieg |
| „Tomaten auf den Augen haben“ | Offensichtliches übersehen |
| 🐻 💃 🎉 | Bonus-Emoji-Frage: „Da steppt der Bär“ |

## Dateien

| Datei | Zweck |
|---|---|
| `index.html` | Quiz + Logik (vanilla JS, inline) |
| `style.css` | Spiel-spezifische Styles, nutzt `css/camper-hans.css` |
| `css/camper-hans.css` | Kopie des Design-Systems (Version siehe Datei-Header) |
| `images/logos/` | Hans-Logos (Sticker im Kopf) |
| `test-smoke.js` | Smoke-Test: `node test-smoke.js` |

## Im Adventskalender

Eingetragen in `config/advent.config.js` als Türchen 12 (typ `"spiel"`):

```js
spiel: "games/redewendungen/index.html"
```

Das Spiel wird im Kalender per iframe im Overlay geöffnet (Esc schließt).
