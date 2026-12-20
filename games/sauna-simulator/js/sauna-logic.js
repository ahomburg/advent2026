/* ============================================================
   Sauna-Simulator – Spiellogik (UMD: Browser + Node)
   ------------------------------------------------------------
   Reine Logik, kein DOM/WebGL – wird in Node per test-smoke.js
   getestet und im Browser von game.js verwendet.

   Prinzip (bewusst super langweilig):
   - Man sitzt 15 Minuten (900 s) in der Sauna und tut NICHTS.
   - Nach 15 Minuten ist der Saunagang geschafft (Türchen gewonnen).
   - Wer länger als 16 Minuten (960 s) bleibt, verbrennt. 🔥
   ============================================================ */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SaunaLogic = api;
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";

  const SIT_SECONDS = 15 * 60;   // 900 s = geschafft
  const BURN_SECONDS = 16 * 60;  // 960 s = verbrannt
  const T_START = 80;           // °C beim Hinsetzen
  const T_AT_SIT = 100;          // °C nach 15 Minuten

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* Temperaturkurve in °C zur Saunazeit t (Spielsekunden) */
  function temperature(t) {
    t = Math.max(0, t);
    if (t <= SIT_SECONDS) return T_START + (T_AT_SIT - T_START) * (t / SIT_SECONDS);
    return T_AT_SIT + (t - SIT_SECONDS) * 0.5; // nach 15:00 steigt sie steil -> 130 °C bei 16:00
  }

  /* 0..1 – wie rot Hans vor Hitze wird (ab 85 °C zunehmend) */
  function heatFactor(t) {
    return clamp((temperature(t) - 85) / 35, 0, 1);
  }

  /* Zustand zur Saunazeit t */
  function stateAt(t) {
    if (t >= BURN_SECONDS) return "burned";
    if (t >= SIT_SECONDS) return "done";
    return "sitting";
  }

  /* mm:ss */
  function formatTime(s) {
    s = Math.max(0, Math.floor(s));
    const m = Math.floor(s / 60);
    const ss = s % 60;
    return m + ":" + String(ss).padStart(2, "0");
  }

  /* verbleibende Zeit bis 15:00 als mm:ss */
  function remaining(s) {
    return formatTime(Math.max(0, SIT_SECONDS - s));
  }

  /* Türaktion zur Saunazeit t */
  function doorAction(t) {
    const st = stateAt(t);
    if (st === "burned")
      return { kind: "burned", message: "🔥 Zu spät! länger als 16 Minuten – du verbrennst in der Sauna …" };
    if (st === "done")
      return { kind: "win", message: "🎉 15 Minuten geschafft! Raus aus der Sauna!" };
    return { kind: "early", message: "⏳ Noch " + remaining(t) + " – bleib sitzen und tu nichts!" };
  }

  /* Die bewusst langweiligen Statusmeldungen (alle ~7 s eine neue) */
  const BORING_LINES = [
    "Es ist warm.",
    "Hans schwitzt.",
    "Nichts passiert.",
    "Die Zeit vergeht. Langsam.",
    "Der Ofen knistert leise.",
    "Einfach sitzen. Nichts tun.",
    "Soooo langweilig.",
    "Nur noch ein bisschen sitzen.",
    "Atmen nicht vergessen.",
    "Der Dampf steigt auf.",
    "Hans guckt gelangweilt.",
    "Du tust nichts. Richtig so.",
    "Die Bank ist bequem. Mehr nicht.",
    "Schon wieder eine Minute um.",
    "Draußen ist es kalt. Draußen bleiben."
  ];
  function boringLine(t) {
    const i = Math.floor(Math.max(0, t) / 7) % BORING_LINES.length;
    return BORING_LINES[i];
  }

  /* Zeitraffer fürs Testen: ?tempo=60 in der URL (1 echte Sekunde = 60 Spielsekunden) */
  function tempoFromSearch(search) {
    let tempo = 1;
    try {
      const p = new URLSearchParams(search || "").get("tempo");
      if (p != null && p !== "") {
        const v = Number(p);
        if (isFinite(v) && v > 0) tempo = clamp(v, 0.1, 600);
      }
    } catch (e) { /* egal */ }
    return tempo;
  }

  /* Sitz-Pose für Hans (Euler-Winkel in Grad auf den Pivot-Nodes aus sculta,
     gleiche Konvention wie die Tanz-Moves in dance-core.js).
     Hip z positiv = Oberschenkel nach vorne (Sitzen), Knee z negativ = Wade
     nach hinten (eingeknickt), Sh z positiv = Arme nach vorne auf die Knie. */
  const SIT_POSE = {
    HipPivotL: [0, 0, 85], HipPivotR: [0, 0, 85],
    KneePivotL: [0, 0, -100], KneePivotR: [0, 0, -100],
    ShPivotL: [0, 0, 45], ShPivotR: [0, 0, 45],
    ElPivotL: [0, 0, -25], ElPivotR: [0, 0, -25],
    NeckPivot: [8, 0, 0]
  };
  /* Atmung: kleiner Offset, der langsam oszilliert */
  function breath(t) {
    const a = Math.sin(t * 2 * Math.PI * 0.22);       // ~14 Atemzüge/Min
    const b = Math.sin(t * 2 * Math.PI * 0.22 * 2 + 1.3);
    return { shZ: 2.5 * a, ty: 0.012 * a, neckX: 1.5 * b };
  }

  return {
    SIT_SECONDS, BURN_SECONDS, T_START, T_AT_SIT,
    clamp, temperature, heatFactor, stateAt,
    formatTime, remaining, doorAction,
    BORING_LINES, boringLine, tempoFromSearch,
    SIT_POSE, breath
  };
});
