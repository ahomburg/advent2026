/* ============================================================
   Adventskalender – CONFIG-DATEI
   ------------------------------------------------------------
   Hier trägst du alle Türchen und Goodies ein. Einfach die
   Felder unten anpassen: Links, Rätsel, Witze, Aktionen …
   Kommentare (// ...) sind erlaubt.

   WICHTIG: Diese Datei nicht löschen und die Klammern am Ende
   nicht verändern. Nach dem Bearbeiten: Seite neu laden.
   ============================================================ */

window.ADVENT_CONFIG = {

  /* Jahr des Advents. null = automatisch das laufende Jahr. */
  jahr: null,

  /* TESTMODUS: true = alle 24 Türchen sofort offen (zum Vorab-Testen).
     Vor dem 1. Dezember wieder auf false stellen! */
  testmodus: true,

  /* Titel, der im Kopf der Seite angezeigt wird */
  titel: "Advents-Camping mit Hans",
  untertitel: "24 Türchen, ein goldenes Extra und eine große Überraschung am Ende!",

  /* Name deines Sohnes – wird in der Begrüßung und im Finale verwendet */
  name: "",

  /* Welches Türchen ist das goldene Bonus-Türchen?
     null = wird automatisch ausgewürfelt (aber immer gleich). */
  goldenTuerchen: 17,

  /* Fester Startmonat des Advents (12 = Dezember) */
  monat: 12,

  /* Zufalls-Seed fürs Mischen der Türchen – ändern für neue Anordnung */
  shuffleSeed: 2026,

  /* Sprüche, die Hans zufällig in den Türchen sagt */
  hansSprueche: [
    "Zelt auf, Lächeln an!",
    "Draußen ist der beste Ort.",
    "Kaffee ans Lagerfeuer, wir starten!",
    "Heute wird ein guter Tag – versprochen!",
    "Der beste URLAUB ist der, den man zuhause hat. Fast.",
    "Marshmallows schmecken am Feuer am besten!",
    "Immer der Nase nach – äh, dem Stern nach!"
  ],

  /* Die 24 Türchen. "nummer" = Tag im Dezember (1–24).
     typ: "link" (externer Link) | "spiel" (eingebettetes Spiel, z. B. games/hans-and-run)
          | "raetsel" (Frage + Antwort) | "witz" (Text) | "aktion" (Mitmach-Aktion ohne Link)
          | "video" (Video direkt im Türchen: lokale Datei oder YouTube-Link)
          | "youtube" (YouTube-Video als normale Embed-URL, z. B. https://www.youtube.com/embed/VIDEOID?si=…)
     Pflicht: nummer, titel, typ, emoji, sticker
     Optional: url + urlText, spiel (Pfad zur Spiel-HTML), video (lokale Datei in assets/,
               YouTube-Link wie https://www.youtube.com/watch?v=… oder Embed-URL bei typ "youtube"), text,
               frage + antwort, hansSpruch, farbe
     farbe: "sun" | "sky" | "forest" | "fire" | "wood" | "berry" */
  tuerchen: [
    { nummer: 1,  typ: "spiel",  titel: "Hans 'n Run – X-mas Edition", emoji: "🎮", sticker: "❄️", farbe: "forest",
      spiel: "games/hans-and-run/index.html",
      urlText: "▶ X-mas Edition spielen",
      text: "Hans' weihnachtliches Jump'n'Run – direkt hier im Türchen: lauf durch den Schnee, sammle Glocken, weich den Eiszapfen aus und rette das Zelt!",
      hansSpruch: "Zelt auf, Lächeln an – auch bei Schnee!" },

    { nummer: 2,  typ: "video",  titel: "Hans' Weihnachtslied 🎵", emoji: "🎵", sticker: "🎵", farbe: "sun",
      video: "assets/Weihnachten_mit_Camper_Hans.mp4",
      text: "Das phantastische Camper-Hans-Weihnachtslied – spielt direkt hier im Türchen!" },

    { nummer: 3,  typ: "raetsel", titel: "Latein-Rätsel: Quis sum?", emoji: "🏛️", sticker: "🐭", farbe: "sun",
      text: "Heute wird gerätselt – auf Lateinisch! Schwierigkeitsstufe: 2. Jahr Latein am Gymnasium. Viel Spaß beim Knobeln! 📜",
      frage: "Ein kleines Tier meldet sich auf Lateinisch zu Wort: „Sum parvus! In domo vivo. Caseum amo! Felis me non amat. Quis sum?“ – welches Tier ist das?",
      antwort: "„mus“ – die Maus! 🐭 Merke: murus = die Mauer, mus = die Maus – nicht verwechseln! 😄 Bonus-Wissen: „musculus“ heißt auf Deutsch „Mäuschen“ und „Muskel“ in einem! 💪",
      hansSpruch: "„Caseum amo!“ – selbst auf Lateinisch ist Käse das Größte!" },

    { nummer: 4,  typ: "spiel", titel: "Gänsespiel – Camper-Hans Edition", emoji: "🦢", sticker: "🦢", farbe: "forest",
      spiel: "games/gaensespiel/index.html",
      urlText: "▶ Gänsespiel spielen",
      text: "Das traditionelle Gänsespiel für zwei Spieler – Camper-Hans-Style: Tragt eure Namen ein, würfelt euch übers Brettl, lasst euch von Gänse-Feldern nochmal schubsen und passt auf vor Sturm, Kenter-Boot und Moskitos! Wer zuerst genau am Lagerfeuer landet, gewinnt. 🦢⛺",
      hansSpruch: "Würfelglück und Zeltduft – mehr braucht ein Camper nicht!" },

    { nummer: 5,  typ: "youtube",  titel: "Belohnungs-Video",        emoji: "🎬", sticker: "🎬", farbe: "sky",
      video: "https://www.youtube.com/embed/1BOiFRfp9vo?si=oxPAHsxacxknUagX",
      text: "Als Belohnung für Tür 4 gibt es ein besonderes Katzen-Video – Miau! 🍿",
      hansSpruch: "Die beste Belohnung? Ein Video, das man nicht wegklicken kann!" },

    { nummer: 6,  typ: "link",   titel: "Das gute Geschenk",     emoji: "💝", sticker: "🌍", farbe: "berry",
      url: "https://www.worldvision.de/spenden/das-gute-geschenk", urlText: "Gutes Geschenk aussuchen",
      text: "Heute dürft ihr euch etwas ganz Besonderes aussuchen: Sucht euch auf der Seite von World Vision ein „Gutes Geschenk“ aus – zum Beispiel Hühner, einen Ziegenbock oder Saatgut für eine Familie auf der anderen Seite der Welt. Mama und Papa zahlen! 🐐🌱",
      hansSpruch: "Das schönste Geschenk ist eines, das zweimal Freude macht!" },

    { nummer: 7,  typ: "spiel",  titel: "Hans Climb Racing – X-mas Edition", emoji: "🚐", sticker: "🛷", farbe: "forest",
      spiel: "games/hans-climb-racing/index.html",
      urlText: "▶ X-mas Edition starten",
      text: "Hans gibt Gas – mitten im Winter! 🚐❄️ Fahre über verschneite Hügel, sammle Marshmallows 🍬 und Beeren, tanke rote Kanister ⛽ – und kipp nicht aufs Dach! Deine Bestmarke wird gespeichert, und in der Werkstatt kannst du Marshmallows gegen neue Fahrzeuge tauschen.",
      hansSpruch: "Vollgas durch den Schnee – und den Kopf nie am Boden!" },

    { nummer: 8,  typ: "spiel",  titel: "Weihnachtsmarkt – Quer durchs Gedränge", emoji: "🎪", sticker: "🎄", farbe: "sun",
      spiel: "games/weihnachtsmarkt/index.html",
      urlText: "▶ Zum Weihnachtsmarkt!",
      text: "3D-First-Person: Schlängle dich bei Nacht durch den Weihnachtsmarkt – quer durchs Gedränge, vorbei an Buden, Lichterketten und geschmückten Tannen, bis zu Hans' Camper. Du prallst an Menschen ab – die mosern dann ordentlich! ✨ Punkte gibt's für ☕ Glühwein (mit Turbo-Kick), 🌭 Bratwurst, 🍪 Kekse und ⭐ Zimtsterne – und wer schnell ankommt, kassiert Zeit-Bonus.",
      hansSpruch: "Im Gedränge gilt dasselbe wie beim Rangieren: Lücke suchen, lächeln, durch!" },

    { nummer: 9,  typ: "spiel", titel: "Dialekt-Quiz – Woher redet Hans da?", emoji: "🗣️", sticker: "🥨", farbe: "sky",
      spiel: "games/dialektquiz/index.html",
      urlText: "▶ Dialekt-Jagd starten",
      text: "Hans tingelt mit dem Camper durch ganz Deutschland – und kommt überall mit einem anderen Zungenschlag ins Lager! ⚡ Errate bei 8 Fragen pro Runde, woher sein Camping-Spruch kommt: Bayerisch, Schwäbisch, Sächsisch, Kölsch, Ruhrpott, Hessisch, Berlinerisch, Pfälzisch, Österreichisch, Nordsee-Platt, Fränkisch oder Schweizerdütsch? Mit 1× Hans-Flüsterhilfe und Dialekt-Kunde nach jeder Antwort!",
      hansSpruch: "Griaß God, Moin un servas – so klingt Camping in ganz Deutschland!" },

    { nummer: 10, typ: "raetsel", titel: "Loch-Rätsel",            emoji: "🕳️", sticker: "🕳️",
      frage: "Je mehr du davon nimmst, desto größer wird es. Was ist das?",
      antwort: "Ein Loch! (KI ist so unfassbar dumm!)" },

    { nummer: 11, typ: "spiel", titel: "Tic Tac Toe – Chaos-Edition", emoji: "❌", sticker: "⚡", farbe: "sky",
      spiel: "games/tictactoe/index.html",
      urlText: "▶ Tic Tac Toe spielen",
      text: "Tic Tac Toe – aber wild! ⚡ Sonderregel: Jeder 3. Zug löst ein Chaos-Ereignis aus – Steine kippen um, explodieren oder es gibt einen Extrastein dazu. Spiel zu zweit oder gegen den Computer!",
      hansSpruch: "Am Lagerfeuer kippt schon mal ein Stein – Kopf hoch!" },

    { nummer: 12, typ: "spiel", titel: "Verrückte Redewendungen", emoji: "💬", sticker: "⚡", farbe: "sun",
      spiel: "games/redewendungen/index.html",
      urlText: "▶ Sprach-Expedition starten",
      text: "Hans öffnet sein Kuriositäten-Museum der deutschen Sprache! 💬 5 Fragen zu den verrücktesten Redewendungen: Was bedeutet es, wenn dich der Blitz beim Scheißen treffen soll? Woher kommt „Schwein gehabt“? Und warum versteht man nur Bahnhof? Mit Herkunfts-Geschichten, einer Bonus-Emoji-Frage und 1× Hans-Flüsterhilfe – hier lernt man beim Rätseln wirklich etwas!",
      hansSpruch: "Sprichwörtlich gesagt: Diese Tür ist goldwert – äh, schweinert!" },

    { nummer: 13, typ: "spiel", titel: "Schiebepuzzle – Hans’ Weihnachtsmobil", emoji: "🧩", sticker: "🚐", farbe: "berry",
      spiel: "games/schiebepuzzle/index.html",
      urlText: "▶ Schiebepuzzle starten",
      text: "Hans’ weihnachtlicher Camper ist zerbrochen – in 15 Kacheln! 🧩 Schiebe sie geschickt hin und her, bis der Camper mit Lichterkette, Weihnachtsbaum und Schneemann wieder komplett ist. Mit Zug- und Zeitanzeige, Nummern-Hilfe und Vorschau des Ziels – und immer lösbar, versprochen!",
      hansSpruch: "Vom Kachel-Schieben wird man warm – fast wie am Lagerfeuer!" },

    { nummer: 14, typ: "spiel", titel: "Würfelpuzzle 3D – Camper-Hans Edition", emoji: "🧊", sticker: "🧊", farbe: "sky",
      spiel: "games/wuerfelpuzzle/index.html",
      urlText: "▶ Jetzt puzzeln",
      text: "Sieben knifflige 3D-Teile – zusammengesetzt ergeben sie einen perfekten Würfel! 🧊 Greif die Teile mit der Maus, dreh sie geschickt im Raum und stapel sie in den Gitter-Rahmen. Mit drehbarer Ansicht, Höhen-Regler, Fortschritts-Zähler und einer Lösungshilfe für Nervige Momente.",
      hansSpruch: "Sieben Wirbel, ein Würfel – das ist doch wie Zeltpfosten-Aufbau im Dunkeln!" },

    { nummer: 15, typ: "spiel", titel: "Jugendwort-Quiz – Alter, was?!", emoji: "🤙", sticker: "🤙", farbe: "berry",
      spiel: "games/jugendwortquiz/index.html",
      urlText: "▶ Jugendwort-Quiz starten",
      text: "Sprichst du Jugendsprache? 🤙 8 Fragen zu echten Jugendwörtern des Jahres – von „YOLO!“ (2012) über „Babo“, „Smombie“ und „Cringe“ bis „mid“ (2024): Was bedeuten die Siegerwörter, woher kommen sie – und welches Wort war WIRKLICH mal Jugendwort des Jahres? Mit 1× Hans-Flüsterhilfe und Slang-Kunde nach jeder Antwort!",
      hansSpruch: "Läuft bei dir – aber bitte nicht im Zelt!" },

    { nummer: 16, typ: "spiel", titel: "Weihnachts-Monopoly – Camper Hans Edition", emoji: "🎩", sticker: "🚐", farbe: "wood",
      spiel: "games/monopolycamperhans/index.html",
      urlText: "▶ Monopoly starten",
      text: "Das große Weihnachts-Monopoly mit Camper Hans – für 2 Spieler am selben Bildschirm! 🎩🚐🦌 Auf dem kompakten 5×5-Brett: Tragt eure Namen ein, würfelt abwechselnd, kauft Plätzchenplätze und den Weihnachtsmarkt, baut Tannen 🎄 und Hütten 🏕️ – und wer die Mieten des anderen nicht mehr zahlen kann, hat verloren! Über LOS gibt's 200 Taler, aber Vorsicht vor der Keksdosen-Steuer und dem Auszeit-Zelt!",
      hansSpruch: "Immobilien sind wie Zelte: Wer das Lagerfeuer hat, hat das Sagen!" },

    { nummer: 17, typ: "spiel", titel: "Weihnachtsmann-Simulator ⭐", emoji: "🎅", sticker: "🛷", farbe: "sun",
      spiel: "games/weihnachtsmann-simulator/index.html",
      urlText: "▶ Schlitten starten!",
      text: "Das goldene Bonus-Türchen: DU bist der Weihnachtsmann! 🎅🛷 Flieg im 3D-First-Person-Modus deinen Schlitten mit Rentieren durch die verschneite Stadt – folge der goldenen Route durch die Tore, weiche Häusern, Kirchtürmen und Tannen aus und wirf 12 Geschenke in die leuchtenden Schornsteine, bevor die Zeit abläuft! Turbo mit SHIFT – ein Crash kostet ein Leben!",
      hansSpruch: "Auch bei 144 km/h im Schlitten: Gürtel gibt's nicht, aber Glück!" },

    { nummer: 18, typ: "spiel", titel: "Modellbahn – Rund um den Christbaum", emoji: "🚂", sticker: "🚂", farbe: "forest",
      spiel: "games/modellbahn/index.html",
      urlText: "▶ Modellbahn starten",
      text: "Heute wird gebaut und gefahren! 🚂 Links in der Schienenkiste liegen 4 Kurven (in jede Richtung), gerade Schienen (waagerecht & senkrecht) und 8 Weichen – je Richtung eine für jede Fahrtrichtung. Jede Schiene ist genau ein Feld groß und das Material ist endlos. Baue eine geschlossene Runde um den Christbaum, mit Abzweigen und Stumpfgleisen. Dann drück Play: Deine Anlage wird 3D und der Advent-Express fährt bei Nacht und Schneefall endlos seine Runden um den Baum! 🎄❄️ Und das Beste: Weichen stellst du in der 3D-Ansicht per Klick auf den Hebel um – der Zug nimmt sofort die neue Route!",
      hansSpruch: "Eine gute Anlage steht und fährt – wie ein Camper auf vier Rädern!" },

    { nummer: 19, typ: "spiel", titel: "Beat-Camper – Drummachine", emoji: "🥁", sticker: "🥁", farbe: "berry",
      spiel: "games/drummachine/index.html",
      urlText: "▶ Beat aufnehmen",
      text: "Hans’ Drummachine am Lagerfeuer! 🥁 8 Pads (Kick, Snare, Kuhglocke, Kochtopf-Crash …), ein 16-Schritt-Loop und ein ⏺ Aufnahme-Modus: Spiel einfach drauflos – deine Hits landen automatisch im Takt. In 4 Beat-Slots kannst du verschiedene Beats aufnehmen und live umschalten, im 🔗 Ketten-Modus laufen alle nacheinander. Alle Sounds werden live im Browser gerechnet, und es gibt fertige Beats zum Abstauben!",
      hansSpruch: "Wer am Lagerfeuer den Takt schlägt, dem friert nicht mal der Fuß ein!" },

    { nummer: 20, typ: "spiel",  titel: "Dancing Hans",           emoji: "💃", sticker: "🕺", farbe: "berry",
      spiel: "games/dancing-hans/index.html",
      urlText: "▶ Hans tanzen lassen",
      text: "Heute tanzt Hans! 💃🕺 In sculta gebauter 3D-Hans auf der Disco-Bühne: Klick dir aus 9 Moves (Winken, Kicks, Hüftschwung, Drehung, Jubel …) eine eigene Tanzfolge zusammen – Hans tanzt sie endlos im Loop! Mit Tempo-Regler, Zufalls-Tanz und Beat.",
      hansSpruch: "Wer tanzt, dem friert nicht mal der Bart ein!" },

    { nummer: 21, typ: "spiel",  titel: "Raclette-Simulator",     emoji: "🧀", sticker: "🧀", farbe: "fire",
      spiel: "games/raclette-simulator/index.html",
      urlText: "▶ Raclette!",
      text: "Heute wird geraclettet! 🧀♨️ Ein 3D-Raclette-Simulator in First-Person-Ansicht: Vor dir auf dem Tisch steht das Raclette-Gerät mit 8 Pfännchen. Wähle ein Pfännchen, leg Käse und Belag hinein und serviere, sobald der Käse goldbraun ist – perfekt gibt 5 Punkte, angebrannt −2! In 90 Sekunden so viele Raclettes wie möglich.",
      hansSpruch: "Käse nicht vergessen – sonst gibt's keine Punkte!" },

    { nummer: 22, typ: "spiel",  titel: "Hans the Worm",          emoji: "🪱", sticker: "🪱", farbe: "forest",
      spiel: "games/hans-the-worm/index.html",
      urlText: "▶ Los klettern!",
      text: "Ein Klon des Klassikers „Willy the Worm“ – als Camper-Hans-Edition! 🪱 Hans klettert über Plattformen und Leitern nach oben zum Zelt und entzündet das Lagerfeuer. Weiche dabei den Schneebällen ⛄, die vom Gipfel herabrollen, den gefallenen Eiszapfen ❄️ und den rutschenden Baumstämmen 🪵 aus, sammle Marshmallows 🍬 und stürme alle 8 Level – mit 3 Herzen ❤️ und Pfeiltasten (oder den Touch-Knöpfen).",
      hansSpruch: "Immer nach oben – da wo das Lagerfeuer wartet!" },

    { nummer: 23, typ: "spiel",  titel: "Sauna-Simulator",      emoji: "🧖", sticker: "🧖‍♂️", farbe: "fire",
      spiel: "games/sauna-simulator/index.html",
      urlText: "▶ In die Sauna!",
      text: "Hans sitzt schon in der Sauna – du musst einfach 15 Minuten schwitzen und NICHTS tun. Wer länger als 16 Minuten bleibt, verbrennt! 🔥",
      hansSpruch: "Schwitzen ist auch Sport. Irgendwie." },

    { nummer: 24, typ: "link",   titel: "DAS FINALE!",            emoji: "🎄", sticker: "🎄", farbe: "fire",
      url: "https://www.youtube.com/results?search_query=weihnachtsfilme+kurz+2026", urlText: "Finale-Video",
      text: "Heiligabend! Hans lädt dich zu einem besonderen Film ein – und danach wartet noch eine Überraschung auf dich …" }
  ],

  /* Die große Überraschung, wenn alle 24 Türchen offen sind */
  finale: {
    titel: "Geschafft – alle 24 Türchen!",
    emoji: "🔥",
    nachricht: "Du hast den ganzen Advent durchgehalten – Hans ist mächtig stolz auf dich! Hier ist dein Lagerfeuer-Moment:",
    url: "https://www.youtube.com/results?search_query=lagerfeuer+weihnachtslieder+2026",
    urlText: "Lagerfeuer-Playlist starten"
  }
};
