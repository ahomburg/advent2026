# 🎅🛷 Weihnachtsmann-Simulator – Die große Lieferfahrt

3D-**First-Person**-Schlittenflug-Spiel: Du *bist* der Weihnachtsmann und fliegst
mit deinem Rentiergespann (Rudolph vorne, rote Nase leuchtet) durch eine
verschneite Stadt in der Nacht.

- **Route folgen:** goldene Tore in der richtigen Reihenfolge durchfliegen –
  der Kompass oben zeigt immer das nächste Ziel.
- **Nicht crashen:** Häuser, Kirchtürme und Tannen stehen überall – wer
  reinfliegt (oder in den Schnee rast), verliert eines von 3 Leben und startet
  am letzten Tor neu.
- **Geschenke ausliefern:** Häuser mit **goldener Leuchtsäule** haben einen
  Schornstein. Kurz davor `LEERTASTE` drücken, das Geschenk fällt in den
  Schornstein → +150 Punkte, +3 s Zeit. 12 Lieferungen sind die Quote.
- **Ziel:** erst wenn die Quote erfüllt ist, öffnet sich das goldene Ziel-Tor
  am Ende der Route. Sieg gibt +500 Bonus plus Restzeit × 25.

Alles komplett **ohne externe Bibliotheken**: eigene Perspektiv-Projektion
(Canvas 2D, Painter's Algorithmus mit Near-Clipping und Nebel), dazu
prozedural gebaute Stadt (deterministischer Seed), Schnee-Streaks,
Sterne, Mond, Rentier-Gespann im Cockpit und WebAudio-Schellenglocken.

## Steuerung

| Taste | Aktion |
|---|---|
| ◀ ▶ bzw. A D | lenken |
| ▲ ▼ bzw. W S | steigen / sinken |
| SHIFT | Turbo ⚡ (mehr Punkte pro Tor) |
| LEERTASTE | Geschenk abwerfen 🎁 |
| P | Pause |
| M | Ton an/aus |
| R | Neustart |

Auf Touch-Geräten erscheinen Bildschirm-Buttons.

## Dateien

- `index.html` – Seite + HUD + Overlays
- `style.css` – Look
- `js/game.js` – Engine + Spiellogik (kommentiert)
- `test-smoke.js` – Headless-Smoke-Test

## Test

```bash
node test-smoke.js
```

Prüft Welt-Aufbau, Tor-/Geschenk-/Crash-/Sieg-/Timeout-Logik, DOM-IDs und
lässt einen Bot die komplette Route fliegen (muss gewinnen). `render()`
wird mit gecallten Canvas-Mocks ausgeführt.
