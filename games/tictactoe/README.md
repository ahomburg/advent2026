# Tic Tac Toe – Camper-Hans Chaos-Edition ⚡

Tic Tac Toe mit **Chaos-Sonderregel** für den Adventskalender – komplett standalone,
keine Abhängigkeiten, kein Build, kein Server nötig.

## Spielprinzip

- **2 Spieler** oder **gegen den Computer** (Minimax-KI – der Computer spielt perfekt).
- **Sonderregel:** Jeder **3. Zug** löst ein zufälliges Chaos-Ereignis aus:
  - 🔄 **Stein kippt um:** Ein zufälliger Stein wechselt die Farbe (X ↔ O).
  - 💥 **Stein explodiert:** Ein zufälliger Stein fliegt vom Brett.
  - ✨ **Doppelwurf:** Der aktuelle Spieler bekommt einen Extrastein auf ein freies Feld.
- Nach jedem Chaos-Ereignis wird erneut auf einen Sieger geprüft – ein umgekippter
  Stein kann die Runde entscheiden!
- Punkte werden pro Runde im Scoreboard gezählt (X / Unentschieden / O).

## Dateien

| Datei | Zweck |
|---|---|
| `index.html` | Spiel + Logik (vanilla JS, inline) |
| `style.css` | Spiel-spezifische Styles, nutzt `css/camper-hans.css` |
| `css/camper-hans.css` | Kopie des Design-Systems (Version siehe Datei-Header) |
| `images/logos/` | Hans-Logos (Sticker im Kopf) |

## Im Adventskalender

Eingetragen in `config/advent.config.js` als Türchen 11 (typ `"spiel"`):

```js
spiel: "games/tictactoe/index.html"
```

Das Spiel wird im Kalender per iframe im Overlay geöffnet (Esc schließt).
