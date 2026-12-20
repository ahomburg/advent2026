/* Dev-Tool: bettet die beiden GLBs als Base64 in js/models-b64.js ein.
   Nötig, weil der Kalender auch per Doppelklick (file://) läuft – dort darf
   kein fetch() auf lokale Dateien ausgeführt werden, <script> aber schon.
   Nach Änderungen an den GLBs neu ausführen:
     node embed-model.js */
"use strict";
const fs = require("fs");
const path = require("path");

const sauna = fs.readFileSync(path.join(__dirname, "..", "..", "assets", "Sauna", "sauna.glb"));
const hans = fs.readFileSync(path.join(__dirname, "..", "dancing-hans", "models", "Hans_dance.glb"));

const out = path.join(__dirname, "js", "models-b64.js");
const js = `/* AUTO-GENERIERT von embed-model.js – nicht per Hand bearbeiten!
   sauna.glb (${sauna.length} Bytes) und Hans_dance.glb (${hans.length} Bytes) als Base64,
   damit das Spiel auch über file:// (Doppelklick auf index.html) geladen werden kann. */
(function (root) {
  root.SAUNA_GLB_B64 = "${sauna.toString("base64")}";
  root.HANS_GLB_B64 = "${hans.toString("base64")}";
})(typeof self !== "undefined" ? self : globalThis);
`;
fs.writeFileSync(out, js);
console.log("wrote", out, "-", sauna.length + hans.length, "Bytes GLB ->", js.length, "Zeichen");
