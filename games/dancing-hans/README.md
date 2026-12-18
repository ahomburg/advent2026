# Dancing Hans 💃🕺

Türchen 20: 3D-Hans (gebaut in **sculta**, `images/character/dancing-hans/Hans_dance.glb`)
tanzt auf einer Disco-Bühne – **du bestimmst die Reihenfolge der Moves**, und Hans
tanzt deine Folge **endlos im Loop**.

## Spielprinzip

- **9 Moves** stehen als Buttons (oder Tasten **1–9**) zur Verfügung:
  👋 Winken links · 🖐️ Winken rechts · 🙌 Arme hoch · 🦵 Kick links · 🦶 Kick rechts ·
  💃 Hüftschwung · 🧎 Kniebeuge · 🌀 Drehung · ⭐ Jubel
- Klick auf einen Move (oder Taste) hängt ihn an die **Tanzfolge** an.
  Klick auf einen Baustein in der Folge entfernt ihn wieder, **⌫** löscht den letzten.
- **▶ Tanzen!** / **⏸ Pause** (oder **Leertaste**) startet/stoppt den endlosen Loop,
  **⏹ Stopp** setzt Hans in die Neutralpose zurück, **🎲 Zufalls-Tanz** würfelt eine
  Folge (4–8 Moves), **🗑 Leeren** räumt ab.
- **Tempo-Slider** (50–200 %) skaliert die Geschwindigkeit, **🔊 Beat** schaltet den
  WebAudio-Beat (Kick + Hihat) an/aus.
- Folge, Tempo und Sound-Einstellung werden in `localStorage` gespeichert.
- Kamera: langsam auto-rotierend; **Ziehen** dreht, **Mausrad** zoomt.

## Technisches

- **Kein CDN, keine Abhängigkeiten:** eigener Mini-GLB-Parser (`js/dance-core.js`)
  liest das Modell (Dreiecks-Meshes, POSITION/NORMAL, baseColorFactor –
  keine Texturen/Skins/Extensions) und baut die Pivot-Hierarchie aus sculta nach.
- **Laden auch über `file://`:** Der Kalender läuft per Doppelklick auf `index.html`,
  da darf kein `fetch()` auf lokale Dateien laufen. Deshalb wird zuerst
  `models/Hans_dance.glb` per `fetch` geladen (wenn über HTTP served) und bei Fehler
  auf das eingebettete Base64-Modell `js/hans-model.js` zurückgegriffen.
  Nach Änderungen am GLB neu einbetten: `node embed-model.js`.
- **Moves** sind Keyframes (Euler-Winkel in Grad) auf den Pivot-Nodes
  (`ShPivotL/R`, `ElPivotL/R`, `HipPivotL/R`, `KneePivotL/R`, `NeckPivot`, `HansRoot`).
  Jeder Move startet und endet in der Neutralpose – deshalb ist der Loop nahtlos.
  Achsen: Hans schaut +X, oben ist +Y; `ShPivotL.x` hebt den linken Arm zur Seite,
  `HipPivotL.z` kickt das linke Bein nach vorne, `HansRoot.ty` = Sprunghöhe,
  `HansRoot.ry` = Drehung um Y.
- **3D:** rohes WebGL (Blinn-Phong, 3 kreisende Punktlichter + Mondlicht + Fog),
  Bühne aus prozeduraler Geometrie (Tanzfläche, Leuchtring, Discokugel, Lichtkugeln,
  Sterne), Schneefall als 2D-Canvas-Overlay.
- **Beat:** WebAudio-16-Step-Sequenzer (2 Takte à 16 Steps, alles live synthetisiert):
  Kick four-on-the-floor + Syncopation, Snare auf 2 & 4, geschlossene/offene Hats,
  Bassline (A/F mit Oktavsprüngen), Swing auf den ungeraden 16teln – skaliert mit dem
  Tempo-Regler. Beim Move-Wechsel gibt's einen Crash.

## Dev-Tool: Posen rendern ohne Browser

```
node render-pose.js pose.png 0.3 "winkenL" 1 front   # Zeit, Folge, Tempo, Kamera (iso|front|side)
```

rendert Hans + Pose softwareseitig nach PNG (z. B. zum Prüfen neuer Moves aus sculta).

## Testen

```
node test-smoke.js
```

parst das echte GLB, prüft Move-Validierung, nahtlosen Loop, Tempo-Skalierung und
bootet `game.js` komplett mit DOM-/WebGL-Mocks (UI-Aktionen, Frame-Loop).
