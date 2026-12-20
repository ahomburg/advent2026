# Sauna-Simulator 🧖🔥 – Türchen 23

**Super langweilig by design:** Man sitzt **15 Minuten** in der Sauna und tut
**NICHTS**. Wer länger als **16 Minuten** bleibt, **verbrennt**. 🔥

Die Sauna ist das echte 3D-Modell aus `assets/Sauna/sauna.glb` (in sculta gebaut,
2,4 × 2,4 × 2,3 m, Glasfront, zwei Bankreihen, Holzofen mit feurigem Fenster,
Lampe, Thermometer). **3D-Hans** (aus `games/dancing-hans/models/Hans_dance.glb`)
sitzt mit auf der oberen Bank – in einer eigenen Sitzpose (Hüfte/Knie eingeknickt,
Arme auf den Knien) mit Atem-Animation.

## Spielprinzip

- **Titelbildschirm → „🧖 Hinsetzen & schwitzen"** startet den Saunagang.
- Dann einfach **nichts tun**: Timer zählt auf **15:00**, Thermometer steigt von
  80 °C auf 100 °C, Dampf wird dichter, Hans rötet sich mit der Hitze.
- **🚪 Raus aus der Sauna** vor 15:00 → „⏳ Noch M:SS – bleib sitzen!“ (kein Gewinn).
- **Ab 15:00** pulsiert die Tür „🚪 Raus! Geschafft!“ → Klick = **🎉 gewonnen**.
- **Ab 16:00** (130 °C) ist es vorbei: **🔥 VERBRANNT!** – Hans verkohlt, Sirene.
- Ziehen = Umschauen (bringt genau gar nichts). Statusmeldungen sind bewusst
  öde („Es ist warm.“, „Nichts passiert.“, …).
- Gewonnene/verbrannte Gänge werden in `localStorage` gezählt.

## Technik

- **Kein CDN, keine Abhängigkeiten:** eigener Mini-GLB-Parser + Mini-WebGL-Engine
  (Blinn-Phong, 3 Punktlichter: Lampe warm, Ofenfeuer flackernd, Mondlicht durchs
  Glas; Glas mit Alpha wird zuletzt gezeichnet), übernommen aus `dancing-hans`.
- **Laden auch über `file://`:** `sauna.glb` + `Hans_dance.glb` werden per `fetch`
  geladen (HTTP) und fallen auf die eingebetteten Base64-Modelle in `js/models-b64.js`
  zurück. Nach Änderungen an den GLBs neu einbetten: `node embed-model.js`.
- **Logik pur in `js/sauna-logic.js`** (UMD, ohne DOM/WebGL): Temperaturkurve,
  Zustände (sitting/done/burned), Tür-Aktion, Sitzpose, `?tempo=`-Zeitraffer.
- **Sound:** WebAudio komplett synthetisiert – Ofen-Grundrauschen (Brown Noise),
  Knistern-Pops, gelegentliches Aufguss-Zischen, Gewinn-Chime, Verbrenn-Sirene.
  🔊-Button oben rechts.
- **Zeitraffer zum Testen:** `index.html?tempo=60` – 1 echte Sekunde = 60
  Spielsekunden (15 Minuten in 15 Sekunden). Default ist echtes Tempo (1).

## Testen

```
node test-smoke.js
```

prüft die Logik (15:00/16:00-Grenzen, Temperatur, Tür-Aktionen, tempo-Param),
parst beide GLBs und checkt, dass Hans' Sitzpose stimmig auf der oberen Bank
landet (Hüfte auf Bankhöhe, Kopf unter der Decke).
