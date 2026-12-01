# Hans Climb Racing – X-mas Edition 🚐💨❄️

Ein 2D-Physik-Rennspiel im Stil von *Hill Climb Racing* als Browsergame –
mit **Camper Hans** als Fahrer, gebaut im offiziellen Camper-Hans-Stil
(CI aus `../camper-hans-ci`).

**Stichworte:** Hügel · Marshmallows · Tank · sanft überschlagen · Schnee

## X-mas Edition

Diese Version ist winterlich aufgepeppt – die Physik blieb unverändert:

- **Schneefall** über der ganzen Szene (110 Flocken, deterministisch,
  mit Wind-Schwingen und Kamera-Parallaxe; ruht bei `prefers-reduced-motion`)
- **Verschneite Strecke**: Schneeband statt Gras, eisige Fern- und
  verschneite Nahhügel
- **Weihnachtsdeko**: Bäume mit Lichterkette, Stern und Schneehaube,
  Geschenke statt Blumen, Schneehauben auf den Büschen
- **Schneekappe** auf dem Camper-Dach
- Winterliche Texte (Titel, Start-Overlay, Crash-Meldung)

## Spielen

Entweder `index.html` direkt im Browser öffnen – oder sauber über einen
lokalen Server:

```bash
python -m http.server 8123
# dann http://localhost:8123/index.html
```

## Steuerung

| Eingabe | Wirkung |
|---|---|
| `→` / `D` oder Gas-Pedal | Gas geben (in der Luft: Nase hoch) |
| `←` / `A` oder Bremse | Bremsen / rückwärts (in der Luft: Nase runter) |
| `P` / `Esc` | Pause |
| `R` | Neustart |

## Spielziel & Regeln

- **Distanz** fahren (Meter zählen!), **Marshmallows** (weiß) und **Beeren** (pink, 5 Punkte) sammeln.
- Rote **Kanister** füllen den Tank um +35 % – ohne Treibstoff geht nichts mehr.
- Berührt **Hans' Kopf** den Boden, ist das Rennen vorbei. **Kippt der Camper auf das Dach** („aufschaukeln" an Hügeln, zu viel Gas beim Wheelie), hat Hans ebenfalls verloren.
- Die **Bestmarke** wird im Browser gespeichert (`localStorage`).
- **Bestenliste:** Die 5 besten Fahrer werden mit Namen gespeichert. Schaffst du es
  unter die Top 5 (mehr als 0 m!), darfst du dich nach dem Rennen eintragen.
- **Marshmallow-Konto:** Gesammelte Marshmallows bleiben über alle Runden erhalten
  (auch über einen Crash hinaus) – auch bei Beeren: eine Beere zählt fünffach.
- **Werkstatt (Store):** Tausche Marshmallows gegen neue Fahrzeuge –
  Camper Hans (0), Waldschrat (150, grüner SUV mit Geweih), Offroad King
  (400, Offroad-Motorrad mit Hans drauf) und Beeren-Bus (900, eine saftige
  Himbeere auf Rädern). Alle im Camper-Hans-Stil, alles rein optisch –
  die Physik bleibt gleich.
- Das Terrain wird prozedural erzeugt und wird mit der Distanz steiler (max. ca. 51° – mit Anlauf schaffbar).

## Physik-Engine (eigene 2D-Physik, keine Bibliothek)

- **Raycast-Federung** pro Rad: Newton-Iteration findet die Federlänge am Boden. Unterdämpft – der Camper **schaukelt** nach Landungen nach.
- **Sprungschanzen:** deterministisch platzierte cos²-Rampen (κ ≈ 0,02) – ab ca. 9–15 m/s **hebt der Camper ab** und fliegt über die Kuppen.
- **Starrkörper-Chassis**: Masse + Trägheitsmoment, semiplizite Euler-Integration (240 Hz Teilschritte). Kurzer Radstand + geringes Trägheitsmoment → kippfreudig.
- **Antrieb mit Traktionsgrenze**: Fahrkraft ≤ µ · Radlast → Wheeler bei Lastwechsel, Durchdrehen an steilen Hängen.
- **Umkippe-Physik**: Wheelie-Moment + Luftrotation – Vollgas am Hügeln kippt den Camper hinten über; liegt er (Kopf am Boden oder auf dem Dach), hat Hans verloren.
- **Impulsbasierte Kollisionen** für Karosserie-Punkte (Stoßstangen, Dachkanten) mit Tangentialreibung.
- Quadratischer Luftwiderstand begrenzt die Höchstgeschwindigkeit auf ≈ 25 m/s.

## Projektstruktur

```text
hans-climb-racing/
├── index.html          Spiel-Seite (Camper-Hans-Komponenten, HUD, Overlays)
├── js/game.js          Physik + Spiellogik + Rendering + Sound
├── css/camper-hans.css CI-Stylesheet (aus camper-hans-ci, unverändert)
├── images/             CI-Assets (Logos, Hans-Figuren – unverändert)
└── test-smoke.js       Headless-Physik-Smoke-Test (Node)
```

## Tests

```bash
node test-smoke.js          # Physik: Settling, Fahren, Bremsen, Crash, Stabilität
node --check js/game.js     # Syntax
```

Zusätzlich hat die Seite einen eingebauten Selbsttest (DOM + Rendering), der
headless läuft:

```bash
msedge --headless=new --virtual-time-budget=12000 --dump-dom \
  "http://localhost:8123/index.html?selftest=1"
# Ergebnis steht danach im <title>: SELFTEST state=running|finite=true|…
```

## CI-Hinweise

- Alle Farben, Abstände und Fonts kommen aus `tokens/camper-hans.tokens.json`
  (via `css/camper-hans.css` bzw. direkt als `--ch-*`-Werte im Canvas).
- Hans wird nicht verzerrt oder umgefärbt: Im Camper-Fenster sitzt er als
  Fahrer mit **Kopf & Schultern** (Crop aus `hans-standing.png`, auf
  Nutzerwunsch – kein kompletter Hans im Fahrzeug).
- Berry ist – wie in der CI vorgesehen – den Spiel-Items vorbehalten.
- Keine Gradients (Ausnahme: Streifenmuster im Tank-Balken bei knappem Tank).
