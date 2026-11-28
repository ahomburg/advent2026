/* Gänsespiel – Camper-Hans Edition · UI-Controller
   Nutzt die reine Logik aus js/logic.js (window.GaenseLogik). */
"use strict";
(function () {

  var L = window.GaenseLogik;
  var FELD_BREITE = 9;            /* 9 Spalten x 7 Reihen = 63 Felder im Zickzack */
  var WUERFEL_GESICHT = ["\u2680", "\u2681", "\u2682", "\u2683", "\u2684", "\u2685"];
  var TOKENS = ["\uD83D\uDE90", "\uD83E\uDD7E"];   /* 🚐 🥾 */
  var HANS_SPRUECHE = [
    "Zelt auf, Lächeln an!",
    "Würfelglück und Zeltduft – mehr braucht ein Camper nicht!",
    "Der Weg ist das Ziel – außer das Ziel ist das Lagerfeuer.",
    "Gänse beißen nicht, sie schubsen nur.",
    "Draußen ist der beste Ort!",
    "Erst das Marshmallow, dann die Welt."
  ];


  var MOTIVATION = [
    "{name}, die Gänse drücken dir die Daumen! 🦢",
    "Stark gehalten, {name} – weiter so!",
    "Kein Stress, {name}: Auch ein Regenschauer zieht vorbei!",
    "Hans glaubt an dich, {name}!",
    "Volle Konzentration aufs Lagerfeuer, {name}!",
    "Zeltduft und Würfelglück, {name}!",
    "Egal wie's läuft: Draußen ist der beste Ort!",
    "Traumwetter für einen starken Zug, {name}!"
  ];
  /* ---------- Zustand ---------- */
  var spieler = [
    { name: "", pos: 0, pause: 0, wuerfe: 0 },
    { name: "", pos: 0, pause: 0, wuerfe: 0 }
  ];
  var dran = 0;
  var beschaeftigt = false;        /* Animation läuft – keine Eingaben */
  var tonAn = true;
  var audioCtx = null;

  /* ---------- DOM ---------- */
  function el(id) { return document.getElementById(id); }
  var felder = [];                /* felder[n] = Zellen-Element für Feld n (1–63) */

  /* ---------- Sound (kleine WebAudio-Piepser) ---------- */
  function ton(freq, dauer, typ, when) {
    if (!tonAn) { return; }
    try {
      if (!audioCtx) { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
      var t = audioCtx.currentTime + (when || 0);
      var o = audioCtx.createOscillator();
      var g = audioCtx.createGain();
      o.type = typ || "triangle";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dauer);
      o.connect(g).connect(audioCtx.destination);
      o.start(t);
      o.stop(t + dauer);
    } catch (e) { /* Ton ist nice-to-have */ }
  }
  var sounds = {
    wuerfel: function () { for (var i = 0; i < 5; i++) { ton(220 + i * 40, 0.05, "square", i * 0.07); } },
    schritt: function () { ton(660, 0.05, "square"); },
    glueck:  function () { ton(523, 0.12); ton(659, 0.12, "triangle", 0.11); ton(784, 0.16, "triangle", 0.22); },
    gans:    function () { ton(740, 0.09, "sawtooth"); ton(880, 0.09, "sawtooth", 0.1); },
    pech:    function () { ton(311, 0.18, "sawtooth"); ton(207, 0.28, "sawtooth", 0.16); },
    sieg:    function () { [523, 659, 784, 1046].forEach(function (f, i) { ton(f, 0.22, "triangle", i * 0.15); }); }
  };

  /* ---------- Brett bauen ---------- */
  function brettBauen() {
    var brett = el("brett");
    felder = [null];
    for (var n = 1; n <= 63; n++) {
      var zelle = document.createElement("div");
      zelle.className = "feld";
      zelle.dataset.feld = n;

      var eff = L.feldEffekt(n);
      var symbol = "";
      if (eff.aktion === "gans") { zelle.classList.add("feld-gans"); symbol = "🦢"; }
      else if (eff.farbe) {
        zelle.classList.add("feld-" + eff.farbe);
        symbol = eff.emoji || "";
      }
      zelle.innerHTML = '<span class="nummer">' + n + '</span>' +
                        (symbol ? '<span class="symbol">' + symbol + '</span>' : "");
      if (eff.text) { zelle.title = "Feld " + n + " – " + eff.name + ": " + eff.text; }

      /* Zickzack-Position: unten Reihe 1–9 links→rechts, dann schlangenlinien nach oben */
      var reiheVonUnten = Math.floor((n - 1) / FELD_BREITE);
      var spalte = (n - 1) % FELD_BREITE;
      if (reiheVonUnten % 2 === 1) { spalte = FELD_BREITE - 1 - spalte; }
      zelle.style.gridRow = (6 - reiheVonUnten + 1);
      zelle.style.gridColumn = (spalte + 1);
      brett.appendChild(zelle);
      felder.push(zelle);
    }
  }

  /* ---------- Straße: schlängelt sich hinter den Feldern vom Start ins Ziel ---------- */
  var strassePfade = [];
  var strasseWackler = [];

  function strasseWacklerBauen() {
    /* kleine Zufalls-Biegungen: Start, Feld 1 und Ziel bleiben exakt */
    strasseWackler = [{ dx: 0, dy: 0 }, { dx: 0, dy: 0 }];
    for (var n = 2; n <= 62; n++) {
      strasseWackler.push({
        dx: (Math.random() - .5) * 11,
        dy: (Math.random() - .5) * 7
      });
    }
    strasseWackler.push({ dx: 0, dy: 0 });
  }

  function strasseBauen() {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("id", "strasse");
    ["strasse-band", "strasse-mitte"].forEach(function (klasse) {
      var p = document.createElementNS("http://www.w3.org/2000/svg", "path");
      p.setAttribute("class", klasse);
      svg.appendChild(p);
      strassePfade.push(p);
    });
    el("brett").insertBefore(svg, el("brett").firstChild);
    strasseWacklerBauen();
  }

  function strasseZeichnen() {
    if (!strassePfade.length) { return; }
    var b = el("brett").getBoundingClientRect();
    function mitte(node, wackler) {
      var r = node.getBoundingClientRect();
      return (r.left + r.width / 2 - b.left + (wackler ? wackler.dx : 0)) + "," +
             (r.top + r.height / 2 - b.top + (wackler ? wackler.dy : 0));
    }
    var punkte = [mitte(el("start-banner"), strasseWackler[0])];
    for (var n = 1; n <= 63; n++) {
      punkte.push(mitte(felder[n], strasseWackler[n] || { dx: 0, dy: 0 }));
    }
    var d = "M " + punkte.join(" L ");
    strassePfade.forEach(function (p) { p.setAttribute("d", d); });
  }

  /* ---------- Figuren positionieren ---------- */
  var figuren = [];

  function figurenBauen() {
    var aussen = el("brett-aussen");
    for (var i = 0; i < 2; i++) {
      var fig = document.createElement("div");
      fig.className = "figur figur-" + i;
      fig.textContent = TOKENS[i];
      aussen.appendChild(fig);
      figuren.push(fig);
    }
    positionFiguren(true);
  }

  function zielElement(pos) {
    return pos === 0 ? el("start-banner") : felder[pos];
  }

  function figurAuf(fig, pos, dauer) {
    var ziel = zielElement(pos);
    /* Am Start-Banner Größe an Feld 1 orientieren (Banner ist breit) */
    var groesse = (pos === 0 && felder[1]) ? felder[1] : ziel;
    var aussen = el("brett-aussen");
    var aRect = aussen.getBoundingClientRect();
    var zRect = ziel.getBoundingClientRect();
    var gRect = groesse.getBoundingClientRect();
    fig.style.transitionDuration = (dauer || 0.13) + "s";
    fig.style.width = gRect.width * 0.8 + "px";
    fig.style.height = gRect.width * 0.8 + "px";
    fig.style.left = (zRect.left - aRect.left + zRect.width * 0.14) + "px";
    fig.style.top = (zRect.top - aRect.top + zRect.height * 0.1) + "px";
  }

  function positionFiguren(sofort) {
    for (var i = 0; i < 2; i++) {
      figurAuf(figuren[i], spieler[i].pos, sofort ? 0 : 0.13);
    }
  }

  /* Leichte Versetzung, wenn beide auf demselben Feld stehen */
  function ueberlappungAnpassen() {
    if (spieler[0].pos === spieler[1].pos) {
      /* nur kosmetisch: zweite Figur etwas versetzen */
      var fig = figuren[1];
      fig.style.left = (parseFloat(fig.style.left) + zielElement(spieler[1].pos).offsetWidth * 0.14) + "px";
      fig.style.top = (parseFloat(fig.style.top) + 0) + "px";
    }
  }

  /* ---------- Popup / Toast ---------- */
  function hudAktualisieren() {
    for (var i = 0; i < 2; i++) {
      el("hud-name-" + i).textContent = spieler[i].name;
      el("karte-" + i).classList.toggle("dran", i === dran);
    }
  }

  /* Hans-Kommentar: zentriertes Popup, zeigt immer nur den letzten Kommentar,
     verschwindet automatisch und ist wegklickbar */
  var popupTimer = null;
  function logEintrag(text, klasse) {
    var popup = el("hans-popup");
    el("hans-popup-text").textContent = text;
    popup.className = klasse || "";
    popup.classList.remove("hidden");
    if (popupTimer) { clearTimeout(popupTimer); }
    popupTimer = setTimeout(popupSchliessen, 6500);
  }
  function popupSchliessen() {
    if (popupTimer) { clearTimeout(popupTimer); popupTimer = null; }
    el("hans-popup").classList.add("hidden");
  }

  function toast(text, klasse) {
    var t = document.createElement("div");
    t.className = "toast" + (klasse ? " " + klasse : "");
    t.textContent = text;
    el("toasts").appendChild(t);
    setTimeout(function () { t.remove(); }, 2200);
  }

  function feldPulsieren(pos) {
    var zelle = zielElement(pos);
    zelle.classList.remove("aktiv-feld");
    void zelle.offsetWidth;
    zelle.classList.add("aktiv-feld");
  }

  /* ---------- Würfeln / Zug ---------- */
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function wuerfelAnimation(augen) {
    var w = el("wuerfel");
    w.classList.add("wuerfelt");
    sounds.wuerfel();
    var start = Date.now();
    return new Promise(function (done) {
      var id = setInterval(function () {
        w.textContent = WUERFEL_GESICHT[Math.floor(Math.random() * 6)];
        if (Date.now() - start > 520) {
          clearInterval(id);
          w.textContent = WUERFEL_GESICHT[augen - 1];
          w.classList.remove("wuerfelt");
          done();
        }
      }, 70);
    });
  }

  function wuerfelSperren() { el("wuerfel").classList.add("gesperrt"); }
  function wuerfelFreigeben() { el("wuerfel").classList.remove("gesperrt"); }

  /* Bewegt eine Figur Feld für Feld; am Ziel (63) federt sie zurück */
  async function schreiten(fig, von, augen) {
    var pos = von;
    for (var i = 0; i < augen; i++) {
      if (pos < 63 && i < (63 - von)) { pos = pos + 1; } else { pos = pos - 1; }
      figurAuf(fig, Math.max(0, Math.min(63, pos)));
      sounds.schritt();
      await sleep(140);
    }
  }

  async function zugAbspielen() {
    var i = dran;
    var sp = spieler[i];
    var anderer = spieler[1 - i];
    var augen = L.wuerfle();
    sp.wuerfe++;

    await wuerfelAnimation(augen);
    wuerfelSperren();

    var ergebnis = L.zugSimulieren(sp, augen, anderer);
    var ereignisse = ergebnis.ereignisse;

    for (var k = 0; k < ereignisse.length; k++) {
      var ev = ereignisse[k];
      if (ev.typ === "schritt") {
        await schreiten(figuren[i], ev.von, ev.augen);
      } else if (ev.typ === "gans") {
        sounds.gans();
        toast("🦢 Gans! Nochmal " + ev.augen + " weiter", "gans");
        logEintrag("🦢 Gänse schubsen " + sp.name + " nochmal " + ev.augen + " weiter!", "gans");
        feldPulsieren(ev.von);
        await sleep(350);
        await schreiten(figuren[i], ev.von, ev.augen);
      } else if (ev.typ === "verdraengt") {
        sounds.pech();
        toast("UPS! " + ev.spieler + " muss zurück ins Zelt", "pech");
        logEintrag("↩️ " + sp.name + " springt auf " + ev.spieler + " – der fliegt zurück ins Zelt!", "pech");
        await sleep(250);
        figurAuf(figuren[1 - i], 0, 0.5);
        await sleep(550);
        anderer.pos = 0;
      } else if (ev.typ === "bruecke" || ev.typ === "spring" || ev.typ === "start") {
        sounds.pech();
        toast((ev.emoji ? ev.emoji + " " : "") + ev.name, ev.freude ? "glueck" : "pech");
        logEintrag(ev.text, ev.freude ? "glueck" : "pech");
        feldPulsieren(ev.von);
        await sleep(400);
        figurAuf(figuren[i], ev.nach, 0.45);
        await sleep(500);
        sp.pos = ev.nach;
      } else if (ev.typ === "pause") {
        sounds.pech();
        toast(ev.name + " – " + ev.dauer + " Zug" + (ev.dauer > 1 ? "e" : "") + " Pause", "pech");
        logEintrag(ev.text, "pech");
        feldPulsieren(ev.feld);
        sp.pause = ev.dauer;
        await sleep(500);
      } else if (ev.typ === "bonus") {
        sounds.glueck();
        toast((ev.emoji ? ev.emoji + " " : "") + ev.name + " – nochmal würfeln!", "glueck");
        logEintrag(ev.text, "glueck");
        feldPulsieren(ev.feld);
        await sleep(400);
      } else if (ev.typ === "ziel") {
        feldPulsieren(63);
      }
    }

    sp.pos = ergebnis.pos;
    ueberlappungAnpassen();
    hudAktualisieren();

    if (ergebnis.pos === 63) {
      await sieg(i);
      return;
    }

    if (ergebnis.bonus) {
      logEintrag(sp.name + " darf nochmal würfeln!", "glueck");
      wuerfelFreigeben();
      return;                     /* derselbe Spieler bleibt dran */
    }


    /* ab und zu ein motivierender Spruch, wenn nichts Besonderes passiert ist */
    if (ereignisse.length === 1 && Math.random() < 0.3) {
      logEintrag(MOTIVATION[Math.floor(Math.random() * MOTIVATION.length)].replace("{name}", sp.name), "glueck");
    }
    dran = 1 - i;
    naechsterZugStarten();
  }

  async function naechsterZugStarten() {
    var sp = spieler[dran];
    if (sp.pause > 0) {
      hudAktualisieren();
      wuerfelSperren();
      logEintrag(sp.name + " verschnauft noch (" + sp.pause + " Zug" + (sp.pause > 1 ? "e" : "") + " Pause).", "pech");
      await sleep(900);
      sp.pause--;
      dran = 1 - dran;
      await naechsterZugStarten();
      return;
    }
    hudAktualisieren();
    wuerfelFreigeben();
  }

  function klickWuerfeln() {
    if (beschaeftigt) { return; }
    popupSchliessen();
    beschaeftigt = true;
    wuerfelSperren();
    zugAbspielen().then(function () { beschaeftigt = false; });
  }

  /* ---------- Sieg ---------- */
  async function sieg(i) {
    var sp = spieler[i];
    sounds.sieg();
    hudAktualisieren();
    logEintrag("🏕️ " + sp.name + " hat das Lagerfeuer genau getroffen und gewinnt!", "glueck");
    el("sieger-spruch").textContent = sp.name + " hat das Lagerfeuer erreicht – " +
      HANS_SPRUECHE[Math.floor(Math.random() * HANS_SPRUECHE.length)] + " — Hans";
    el("sieg-stats").innerHTML =
      "🎉 <b>" + sp.name + "</b> gewinnt nach <b>" + sp.wuerfe + " Würfen</b>!" +
      " &nbsp;·&nbsp; " + spieler[1 - i].name + ": " + spieler[1 - i].wuerfe + " Würfe";
    el("overlay-sieg").classList.remove("hidden");
    konfetti(60);
  }

  function konfetti(n) {
    var emojis = ["🎊", "⛺", "🔥", "🦢", "🍢", "✨"];
    for (var i = 0; i < n; i++) {
      var s = document.createElement("span");
      s.className = "konfetti";
      s.textContent = emojis[Math.floor(Math.random() * emojis.length)];
      s.style.left = (Math.random() * 100) + "vw";
      s.style.animationDuration = (2.2 + Math.random() * 2.4) + "s";
      s.style.animationDelay = (Math.random() * 0.8) + "s";
      document.body.appendChild(s);
      setTimeout(function (knoten) { return function () { knoten.remove(); }; }(s), 6000);
    }
  }

  /* ---------- Start / Neustart ---------- */
  function spielStarten() {
    var n1 = el("name1").value.trim();
    var n2 = el("name2").value.trim();
    if (!L.nameOk(n1) || !L.nameOk(n2)) {
      el("start-fehler").classList.remove("hidden");
      if (!n1) { el("name1").classList.add("ch-shake"); setTimeout(function () { el("name1").classList.remove("ch-shake"); }, 500); }
      if (!n2) { el("name2").classList.add("ch-shake"); setTimeout(function () { el("name2").classList.remove("ch-shake"); }, 500); }
      return;
    }
    el("start-fehler").classList.add("hidden");
    if (n1 === n2) { n2 += " (2)"; }
    spieler[0].name = n1;
    spieler[1].name = n2;
    for (var i = 0; i < 2; i++) {
      spieler[i].pos = 0; spieler[i].pause = 0; spieler[i].wuerfe = 0;
    }
    dran = 0;
    popupSchliessen();
    logEintrag("Zelt auf für " + n1 + " und " + n2 + "! " + HANS_SPRUECHE[Math.floor(Math.random() * HANS_SPRUECHE.length)], "glueck");
    el("panel-start").classList.add("hidden");
    el("kopf").classList.remove("nicht-im-spiel");
    el("spiel").classList.remove("hidden");
    positionFiguren(true);
    strasseWacklerBauen();
    requestAnimationFrame(strasseZeichnen);
    hudAktualisieren();
    wuerfelFreigeben();
  }

  function neustart() {
    el("overlay-sieg").classList.add("hidden");
    for (var i = 0; i < 2; i++) { spieler[i].pos = 0; spieler[i].pause = 0; spieler[i].wuerfe = 0; }
    dran = 0;
    positionFiguren(true);
    strasseWacklerBauen();
    requestAnimationFrame(strasseZeichnen);
    hudAktualisieren();
    wuerfelFreigeben();
    logEintrag("Neue Runde – Zelt auf!", "glueck");
  }

  /* ---------- Ton ---------- */
  function tonUmschalten() {
    tonAn = !tonAn;
    el("btn-ton").textContent = tonAn ? "\uD83D\uDD0A" : "\uD83D\uDD07";
  }

  /* ---------- Init ---------- */
  brettBauen();
  strasseBauen();
  figurenBauen();
  el("btn-start").addEventListener("click", spielStarten);
  el("wuerfel").addEventListener("click", klickWuerfeln);
  el("hans-popup").addEventListener("click", popupSchliessen);
  el("btn-nochmal").addEventListener("click", neustart);
  el("btn-ton").addEventListener("click", tonUmschalten);
  [el("name1"), el("name2")].forEach(function (input) {
    input.addEventListener("keydown", function (e) { if (e.key === "Enter") { spielStarten(); } });
  });
  window.addEventListener("keydown", function (e) {
    var sichtbar = !el("spiel").classList.contains("hidden");
    var siegOffen = !el("overlay-sieg").classList.contains("hidden");
    if (e.key === " " && sichtbar && !siegOffen) {
      e.preventDefault();
      klickWuerfeln();
    }
  });
  window.addEventListener("resize", function () {
    for (var i = 0; i < 2; i++) { figurAuf(figuren[i], spieler[i].pos, 0); }
    strasseZeichnen();
  });

})();
