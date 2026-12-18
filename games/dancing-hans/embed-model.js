/* Dev-Tool: bettet models/Hans_dance.glb als Base64 in js/hans-model.js ein.
   Nötig, weil der Kalender auch per Doppelklick (file://) läuft – dort darf
   kein fetch() auf lokale Dateien ausgeführt werden, <script> aber schon.
   Nach Änderungen am GLB neu ausführen:
     node embed-model.js */
"use strict";
const fs = require("fs");
const path = require("path");

const glb = fs.readFileSync(path.join(__dirname, "models", "Hans_dance.glb"));
const b64 = glb.toString("base64");
const out = path.join(__dirname, "js", "hans-model.js");
const js = `/* AUTO-GENERIERT von embed-model.js – nicht per Hand bearbeiten!
   Hans_dance.glb (${glb.length} Bytes) als Base64, damit das Spiel auch
   über file:// (Doppelklick auf index.html) geladen werden kann. */
(function (root) {
  root.HANS_GLB_B64 = "${b64}";
})(typeof self !== "undefined" ? self : globalThis);
`;
fs.writeFileSync(out, js);
console.log("wrote", out, "-", glb.length, "Bytes GLB ->", b64.length, "Base64-Zeichen");
