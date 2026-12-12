# Jugendwort-Quiz – Camper-Hans Edition 🤙

Hans öffnet sein **Slang-Sommercamp**: 8 Fragen zu echten Jugendwörtern des
Jahres – von „YOLO“ (2012) bis „mid“ (2024) – mit Bedeutung, Herkunft und den
Geschichten dahinter.

Komplett standalone: keine Abhängigkeiten, kein Build, kein Server nötig.

## Spielprinzip

- **8 Fragen** zu Jugendwörtern des Jahres (Multiple Choice, 4 Optionen).
- Nach jeder Antwort erklärt Hans die **Bedeutung und Geschichte** – hier lernt
  man beim Rätseln wirklich etwas.
- **1× Hans-Flüsterhilfe** pro Runde: Er schmeißt zwei falsche Antworten raus.
- Am Ende gibt es einen **Rang** – vom „Babo-Status“ 🏆 bis „Cringe … aber nur
  ein bisschen“ 😅.
- Die letzte Frage ist eine **Bonus-Frage** für Slang-Detektive: Welches Wort
  war wirklich mal Jugendwort des Jahres? 🕵️

## Die Fragen (Spoiler!)

| Jugendwort | Jahr | Thema |
|---|---|---|
| „YOLO!“ | 2012 | You only live once |
| „Babo“ | 2013 | der Boss, der Anführer |
| „Läuft bei dir!“ | 2014 | (ironisches) Kompliment |
| „Smombie“ | 2015 | Smartphone-Zombie |
| „Cringe“ | 2021 | fremdschämend peinlich |
| „Ich geh Netflix going to.“ | 2023 | englische Grammatik im Deutschen |
| „Das Essen ist auf mid.“ | 2024 | mittelmäßig |
| 🕵️ Bonus-Frage | 2016 | „flynn sein“ = genervt sein (echtes Siegerwort!) |

## Dateien

| Datei | Zweck |
|---|---|
| `index.html` | Quiz + Logik (vanilla JS, inline) |
| `style.css` | Spiel-spezifische Styles, nutzt `css/camper-hans.css` |
| `css/camper-hans.css` | Kopie des Design-Systems (Version siehe Datei-Header) |
| `images/logos/` | Hans-Logos (Sticker im Kopf) |
| `test-smoke.js` | Smoke-Test: `node test-smoke.js` |

## Im Adventskalender

Eingetragen in `config/advent.config.js` als Türchen 15 (typ `"spiel"`):

```js
spiel: "games/jugendwortquiz/index.html"
```

Das Spiel wird im Kalender per iframe im Overlay geöffnet (Esc schließt).
