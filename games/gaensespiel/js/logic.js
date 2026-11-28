/* Gänsespiel – Camper-Hans Edition · Reine Spiellogik (ohne DOM)
   Traditionelles "Spiel der Gänse" mit 63 Feldern, für zwei Spieler.
   Läuft im Browser (window.GaenseLogik) und unter Node (module.exports). */
"use strict";

var ZIEL_FELD = 63;
var GAENSE_FELDER = [9, 18, 27, 36, 45, 54];

/* Spezialfelder der Camper-Hans-Edition (klassische Rollen, Camping-Themen) */
var FELDER = {
  6:  { aktion: "bruecke", ziel: 12, emoji: "🌉", name: "Brücke", farbe: "sky",
        text: "Brücke über den Bach – rüber und weiter zu Feld 12!" },
  8:  { aktion: "bonus", emoji: "🔭", name: "Gänse-Turbo", farbe: "sky",
        text: "Fernglas entdeckt: Die Gänse geben Gas – du darfst nochmal würfeln!" },
  14: { aktion: "spring", ziel: 18, emoji: "🍡", name: "Marshmallow-Regen", farbe: "sun",
        text: "Marshmallow-Regen! Getroffen vom süßen Glück – vor zu Feld 18." },
  19: { aktion: "pause", dauer: 1, emoji: "🔥", name: "Lagerfeuer", farbe: "sun",
        text: "Lagerfeuer-Pause: Das Stockbrot muss erst gar werden – 1 Zug aussetzen." },
  22: { aktion: "spring", ziel: 17, emoji: "🐝", name: "Bienenstock", farbe: "fire",
        text: "Wumm! Wutbrummeln im Bienenstock – hopp, zurück zu Feld 17." },
  26: { aktion: "bonus", emoji: "🥤", name: "Picknick-Rast", farbe: "sun",
        text: "Limo und Kekse am Wegrand – gestärkt darfst du nochmal würfeln!" },
  31: { aktion: "pause", dauer: 2, emoji: "🚣", name: "Kenter-Boot", farbe: "lake",
        text: "Ups, Kajak gekentert! Erst mal schwimmen – 2 Züge aussetzen." },
  34: { aktion: "pause", dauer: 1, emoji: "🦫", name: "Biberdamm-Stau", farbe: "wood",
        text: "Stau am Biberdamm! Warten, bis das Holz weggeräumt ist – 1 Zug aussetzen." },
  40: { aktion: "spring", ziel: 45, emoji: "🌭", name: "Grillduft", farbe: "fire",
        text: "Hmm, Grillwürstchen! Der Duft zieht dich vor zu Feld 45." },
  42: { aktion: "spring", ziel: 30, emoji: "🌲", name: "Dunkelwald", farbe: "wood",
        text: "Im Dunkelwald verlaufen – zurück zu Feld 30!" },
  47: { aktion: "spring", ziel: 43, emoji: "🌧️", name: "Regenschauer", farbe: "lake",
        text: "Plötzlicher Schauer! Zelt sichern – zurück zu Feld 43." },
  52: { aktion: "pause", dauer: 2, emoji: "🦟", name: "Moskito-Alarm", farbe: "berry",
        text: "Moskito-Alarm im Zelt! Jucken und kratzen – 2 Züge aussetzen." },
  56: { aktion: "spring", ziel: 60, emoji: "⛰️", name: "Bergpfad", farbe: "wood",
        text: "Steiler Trail mit Blick überm Tal – Abkürzung vor zu Feld 60!" },
  58: { aktion: "start", ziel: 0, emoji: "⛈️", name: "Sturm", farbe: "fire",
        text: "Sturm! Das Zelt ist umgeflogen – zurück zum Start-Banner!" }
};

/* Würfelt eine Augenzahl 1–6; rnd nur für Tests injizierbar */
function wuerfle(rnd) {
  var r = rnd || Math.random;
  return 1 + Math.floor(r() * 6);
}

/* Ziel-Feld bei normaler Bewegung; bei Überschreiten des Ziels federt die
   Figur um die zuvielen Augen zurück (klassische Gänsespiel-Regel). */
function zielFeld(von, augen, ziel) {
  var z = (typeof ziel === "number") ? ziel : ZIEL_FELD;
  var p = von + augen;
  return p <= z ? p : z - (p - z);
}

/* Effekt eines Feldes: Gans, Spezialfeld oder Normalfeld */
function feldEffekt(pos) {
  if (pos === ZIEL_FELD) {
    return { aktion: "ziel", farbe: "ziel", emoji: "🏕️", name: "Lagerfeuer",
             text: "Das große Lagerfeuer! Wer hier genau landet, gewinnt." };
  }
  if (GAENSE_FELDER.indexOf(pos) !== -1) {
    return { aktion: "gans", emoji: "🦢", name: "Gans",
             text: "Flatternde Gänse schubsen dich gleich nochmal weiter!" };
  }
  if (FELDER[pos]) { return FELDER[pos]; }
  return { aktion: "normal" };
}

/* Validiert die Spielernamen (nicht leer nach Trim, max. 20 Zeichen) */
function nameOk(name) {
  return typeof name === "string" && name.trim().length > 0 && name.trim().length <= 20;
}

/* Simuliert einen kompletten Zug inkl. Folgen (nur Logik, für Tests):
   Liefert Ereignis-Liste: {typ:'schritt'|'gans'|'bruecke'|'pause'|..., von, nach} */
function zugSimulieren(spieler, augen, anderer) {
  var ereignisse = [];
  var pause = 0;
  var bonus = false;
  var pos = zielFeld(spieler.pos, augen);
  ereignisse.push({ typ: "schritt", von: spieler.pos, nach: pos, augen: augen });

  /* Klassiker: Landet man auf dem anderen Spieler, fliegt dieser zurück zum Zelt */
  function verdraengen(stand) {
    if (anderer && anderer.pos === stand && stand !== 0) {
      ereignisse.push({ typ: "verdraengt", spieler: anderer.name, von: stand, nach: 0 });
    }
  }
  verdraengen(pos);

  /* Gänse-Ketten: nochmal dieselbe Augenzahl ziehen */
  var schutz = 0;
  while (feldEffekt(pos).aktion === "gans" && schutz < 10) {
    schutz++;
    var neu = zielFeld(pos, augen);
    ereignisse.push({ typ: "gans", von: pos, nach: neu, augen: augen });
    pos = neu;
    verdraengen(pos);
  }

  var eff = feldEffekt(pos);
  if (eff.aktion === "bruecke" || eff.aktion === "spring" || eff.aktion === "start") {
    ereignisse.push({ typ: eff.aktion, von: pos, nach: eff.ziel, name: eff.name,
                      emoji: eff.emoji, text: eff.text, freude: eff.ziel > pos });
    pos = eff.ziel;
    verdraengen(pos);
    /* Auf dem Sprung-Ziel kann erneut eine Gans warten – sicherheitshalber
       einmal weiterschieben (nur einmal, um Endlosschleifen zu vermeiden) */
    if (feldEffekt(pos).aktion === "gans") {
      var neu2 = zielFeld(pos, augen);
      ereignisse.push({ typ: "gans", von: pos, nach: neu2, augen: augen });
      pos = neu2;
      verdraengen(pos);
    }
  } else if (eff.aktion === "pause") {
    pause = eff.dauer;
    ereignisse.push({ typ: "pause", feld: pos, dauer: eff.dauer, name: eff.name, text: eff.text });
  } else if (eff.aktion === "bonus") {
    bonus = true;
    ereignisse.push({ typ: "bonus", feld: pos, name: eff.name, emoji: eff.emoji, text: eff.text });
  } else if (eff.aktion === "ziel") {
    ereignisse.push({ typ: "ziel", feld: pos });
  }

  return { pos: pos, pause: pause, bonus: bonus, ereignisse: ereignisse };
}

/* ---------- Export ---------- */
var GaenseLogik = {
  ZIEL_FELD: ZIEL_FELD,
  GAENSE_FELDER: GAENSE_FELDER,
  FELDER: FELDER,
  wuerfle: wuerfle,
  zielFeld: zielFeld,
  feldEffekt: feldEffekt,
  nameOk: nameOk,
  zugSimulieren: zugSimulieren
};

if (typeof module !== "undefined" && module.exports) {
  module.exports = GaenseLogik;
}
if (typeof window !== "undefined") {
  window.GaenseLogik = GaenseLogik;
}
