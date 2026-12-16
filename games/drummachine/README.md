# Beat-Camper – Camper-Hans Drummachine 🥁

Türchen 19: Eine Drummachine mit 8 Pads, die in einem Loop verschiedene Beats
aufnehmen kann. Eigenständig lauffähig (einfach `index.html` im Browser öffnen)
und im Adventskalender per `typ: "spiel"` eingebettet.

## Features

- **8 Pads**, komplett synthetisiert mit der Web Audio API – keine Sounddateien:
  ⛺ Camper-Kick, 🔨 Zeltstock-Knall, 👏 Feuer-Klatscher, ☕ Tassen-Chick,
  💨 Dampf-Pfiff, 🌧️ Regentropfen, 🔔 Kuhglocke, 🍳 Kochtopf-Crash
- **16-Schritt-Loop** mit Raster-Editor und Schritt-Markierung im Takt
- **⏺ Aufnahme-Modus:** Pads live spielen (Maus oder Tasten 1–8), die Hits
  werden automatisch im Takt gerastert (Quantisierung) in den Loop aufgenommen
- **4 Beat-Slots:** verschiedene Beats aufnehmen, live umschalten, duplizieren,
  leeren – im 🔗 Ketten-Modus laufen alle nacheinander
- **4 fertige Beats** (Lagerfeuer, Camper-Disco, Gänse-Marsch, Regen-Groove)
- Tempo (60–180 BPM) und Lautstärke regelbar; Beats + Einstellungen werden in
  `localStorage` gespeichert (nur lokal, keine Cookies)
- Camper-Hans-CI: nur `ch-*`-Klassen und `--ch-*`-Tokens; `prefers-reduced-motion`
  wird respektiert

## Bedienung

| Taste | Funktion |
|---|---|
| `1`–`8` | Pad spielen |
| `Leertaste` | Loop starten/stoppen |
| `R` | Aufnahme ein/aus |

## Testen

```bash
node test-smoke.js
```
