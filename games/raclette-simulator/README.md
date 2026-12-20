# Raclette-Simulator 🧀♨️ – Türchen 21

3D-Raclette in **First-Person-Ansicht** mit eigener Mini-WebGL-Engine –
keine Abhängigkeiten, kein Build, kein Server nötig.

Die Szene steht komplett im Freien: ein **freistehender Holztisch** auf einem
Schneefeld bei Nacht – Sternenhimmel, Vollmond, Tannen und Schneefall ringsum,
**keine Wände**.

## Spielprinzip

Vor dir auf dem Tisch steht das **Raclette-Gerät mit 8 Pfännchen** (2 Reihen à 4),
daneben 6 Zutaten-Schälchen (Käse, Kartoffel, Schinken, Zwiebel, Gurke, Pilze)
und ein Teller. In **90 Sekunden** so viele perfekte Raclettes wie möglich:

1. **Pfännchen anklicken** → es leuchtet ein Ring auf.
2. **Zutat anklicken** → landet im ausgewählten Pfännchen (max 1 Käse + 2 Beläge).
3. **Gerät anklicken** → das gefüllte Pfännchen wandert auf den Grill
   (**Käse ist Pflicht** – ohne Käse bleibt es auf dem Tisch; der Grill hat
   **4 Plätze** und ist schnell voll).
4. **Warten …** der Käse gart nur **auf dem Gerät** (Bräunegrad steigt sichtbar,
   das Pfännchen pulsiert, sobald er **goldbraun/perfekt** ist). Zu frühes
   Anklicken nimmt das Pfännchen unverbraucht zurück auf den Tisch.
5. **Pfännchen auf dem Grill anklicken** → servieren & punkten
   (ab Bräunegrad 40): gut +3, **perfekt +5 🔥**, zu dunkel +0,
   **angebrannt −2** (blockiert den Grillplatz, bis man es anklickt =
   sauber machen).

Highscore wird im `localStorage` gespeichert (`raclette-highscore`).

## Technik

- `js/game.js` – Teil 1: reine Spiellogik (`RacletteLogic`, ohne DOM/WebGL, wird in
  Node getestet), Teil 2: Mini-WebGL-Engine (eigene Mat4-Mathe, Box/Cylinder/Cone/Plane,
  Canvas-Texturen: Holz, Schneeboden, Mond, RACLETTE-Schriftzug, dynamische
  Zutaten-Schilder mit Vorrat), freistehende Winterszene ohne Wände (Sterne und Mond
  ohne Nebel-Überblendung), animierter Schneefall und Kerzenflackern, Ego-Kamera mit
  Drag-Steuerung (360°-Rundumblick), Picking per Projektion, HUD, Overlays, WebAudio
  (Sizzeln, Plopp, Ding, Buzz), Konfetti.
- Das 3D-Raclette-Gerät ist der Nachbau von `assets/raclette/Raclette.glb`:
  Gehäuse mit Gummi-Füßen und Tragegriffen, Metallrahmen, Steinplatte mit
  Grillrippen, vorne Drehknopf mit Marker, Heiz-LED und Schriftzug;
  die 8 Pfännchen (2 Reihen à 4) haben Stahlrand + Holzgriff.
- `test-smoke.js` – Logik-Test in Node: `node test-smoke.js`
