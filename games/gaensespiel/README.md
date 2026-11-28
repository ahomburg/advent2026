# 🦢 Gänsespiel – Camper-Hans Edition

Das traditionelle "Spiel der Gänse" mit 63 Feldern für **zwei Spieler** – im
Camper-Hans-Stil. Beide geben zuerst ihren Namen ein, dann wird gewürfelt.

## Starten

- Doppelklick auf `index.html` (läuft komplett lokal, kein Server nötig)
- Oder eingebettet im Adventskalender: Türchen 5 (`typ: "spiel"` in
  `config/advent.config.js`)

## Regeln (Kurzfassung)

- 🎲 Abwechselnd würfeln und ziehen. Wer **genau** auf Feld 63 (Lagerfeuer)
  kommt, gewinnt – zu viel gewürfelt heißt zurückfedern.
- 🦢 **Gänse-Felder (9, 18, 27, 36, 45, 54):** die Gänse schubsen dich mit
  derselben Augenzahl nochmal weiter.
- 🌉 Brücke (6) → vor zu 12 · 🔭 Gänse-Turbo (8) → nochmal würfeln ·
  🍡 Marshmallow-Regen (14) → vor zu 18 · 🔥 Lagerfeuer (19) → 1 Zug Pause ·
  🐝 Bienenstock (22) → zurück zu 17 · 🥤 Picknick-Rast (26) → nochmal würfeln ·
  🚣 Kenter-Boot (31) → 2 Züge Pause · 🦫 Biberdamm-Stau (34) → 1 Zug Pause ·
  🌭 Grillduft (40) → vor zu 45 · 🌲 Dunkelwald (42) → zurück zu 30 ·
  🌧️ Regenschauer (47) → zurück zu 43 · 🦟 Moskito-Alarm (52) → 2 Züge Pause ·
  ⛰️ Bergpfad (56) → vor zu 60 · ⛈️ Sturm (58) → zurück zum Start-Banner.
- ↩️ Landest du auf dem anderen Spieler, muss der zurück zum Start.
- Die Straße im Brett sucht sich pro Runde zufällig kleine Biegungen.

## Ordner

```
gaensespiel/
├── index.html        – Seite (Namenseingabe, Brett, HUD, Hans-Kommentar-Popup, Sieg-Overlay)
├── style.css         – Spielspezifische Stile (baut auf ch-* Klassen auf)
├── css/camper-hans.css – CI-Stylesheet (unverändert aus der CI)
├── js/logic.js       – reine Spiellogik (Browser + Node, getestet)
├── js/game.js        – UI-Controller (Brett, Figuren, Animation, Sound)
├── images/logos/     – Hans-Logos (aus der CI)
└── test-smoke.js     – Smoke-Test: `node test-smoke.js`
```
