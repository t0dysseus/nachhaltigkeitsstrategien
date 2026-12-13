/* Trailer (1:30): Leertaste startet, Leertaste oder Esc bricht ab */

// ===== DREHBUCH: [Sekunde, Aktion, Wert, Dauer] =====  (ein Takt = 2 s)
const DREHBUCH = [
  // Prolog
  [ 0,   "schwarz"], [ 0, "zoom", 1.9, 0], [ 0.3, "einblenden", 6], [ 0.3, "zoom", 1.15, 8],
  [ 1,   "titel", "Was, wenn ein Weg …"],
  [ 4.5, "titel", "… keine Rückseite hat?"],
  // Akt 1: Möbiusband
  [ 8,   "blitz"], [ 8, "titel", "Das Möbiusband"], [ 8, "zoom", 0.85, 1], [ 8, "verdrillung", 0],
  [12,   "titel", ""], [12, "verdrillung", 3],
  [16,   "kugel", true], [16, "titel", "Eine Fläche. Kein Ende."], [16, "zoom", 0.7, 6],
  [22,   "titel", ""],
  // Akt 2: Hack-Format
  [24,   "blitz"], [24, "titel", "Unser Format: Hacken"], [24, "zoom", 1.0, 1], [24, "pulse", true],
  [28,   "titel", "Ausprobieren."], [28, "herumtollen", true],
  [32,   "titel", "Zerschneiden."], [32, "schnitt", true],
  [36,   "titel", "Neu denken."], [36, "schnitt", false], [36, "zittern", true],
  [40,   "titel", ""], [40, "klein", true], [40, "pulse", false], [40, "herumtollen", false], [40, "kugel", false], [40, "zoom", 0.6, 4],
  // Drop
  [44,   "blitz"], [44, "klein", false], [44, "zittern", false], [44, "kamerafahrt", true], [44, "titel", "Steig ein."],
  [47,   "titel", ""],
  [52,   "kamerafahrt", false], [52, "zoom", 1.0, 1],
  // Generatoren
  [54,   "blitz"], [54, "karten", true], [54, "titel", "Unsere Generatoren"],
  [58,   "gross", 1], [58, "titel", "Möbius-Generator"],
  [62,   "blitz"], [62, "gross", 2], [62, "titel", "Plakat-Generator"],
  [66,   "blitz"], [66, "gross", 3], [66, "titel", "Kompetenznachweis-Generator"],
  [70,   "karten", false], [70, "titel", ""],
  // Finale
  [72,   "blitz"], [72, "buchstaben", "RAUM"], [72, "zoom", 0.9, 2],
  [76,   "titel", "Räume für jeden"],
  [84,   "blitz"], [84, "titel", "Transformationsweg"], [84, "zoom", 1.2, 5],
  [87,   "ausblenden", 3],
  [90.5, "ende"]
];

// ===== Abspiel-Logik und Sound =====
(() => {
  const el = css => {
    const d = document.createElement("div");
    d.style.cssText = "position:fixed;display:none;pointer-events:none;" + css;
    d.addEventListener("click", e => e.stopPropagation());
    document.body.appendChild(d);
    return d;
  };
  const sperre = el("inset:0;z-index:44"); sperre.style.pointerEvents = "auto";
  const blende = el("inset:0;z-index:45;background:#000");
  const blitz = el("inset:0;z-index:47;background:#bfefff;opacity:0");
  const titel = el("left:0;right:0;bottom:8vh;z-index:46;text-align:center;padding:0 4vw;font:700 clamp(28px,6vw,76px) var(--atk);color:var(--ink);text-shadow:0 0 6px #000,0 0 14px #000,0 0 30px var(--neon)");

  const WORT = LETTER_SEQUENCE.slice();
  let laeuft = false, t0 = 0, index = 0, plan = [], fahrt = null, grundZoom = 1, takt = 0;
  let out, duck, rauschen;

  // ----- Synthesizer -----
  const hz = n => 440 * Math.pow(2, (n - 69) / 12);
  const huelle = (t, peak, len, ziel) => {
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    g.connect(ziel);
    return g;
  };
  function ton(t, note, len, peak, typ = "sawtooth", cutoff = 2000, ziel = duck, detune = 0) {
    const o = audioCtx.createOscillator(), f = audioCtx.createBiquadFilter();
    o.type = typ; o.frequency.value = hz(note); o.detune.value = detune;
    f.type = "lowpass"; f.frequency.value = cutoff;
    o.connect(f); f.connect(huelle(t, peak, len, ziel));
    o.start(t); o.stop(t + len + 0.05);
  }
  function noise(t, len, peak, typ, freq, bisFreq) {
    const s = audioCtx.createBufferSource(), f = audioCtx.createBiquadFilter();
    s.buffer = rauschen; s.loop = true; f.type = typ;
    f.frequency.setValueAtTime(freq, t);
    const g = huelle(t, peak, len, out);
    if (bisFreq) { // Riser: anschwellen
      f.frequency.exponentialRampToValueAtTime(bisFreq, t + len);
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + len - 0.02);
      g.gain.linearRampToValueAtTime(0, t + len);
    }
    s.connect(f); f.connect(g);
    s.start(t); s.stop(t + len + 0.05);
  }
  function kick(t, peak = 0.9) {
    const o = audioCtx.createOscillator();
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(43, t + 0.13);
    o.connect(huelle(t, peak, 0.4, out));
    o.start(t); o.stop(t + 0.45);
    duck.gain.setValueAtTime(0.25, t); // Sidechain-Pumpen
    duck.gain.linearRampToValueAtTime(1, t + 0.3);
  }
  function boom(t) {
    kick(t, 1.1);
    ton(t, 28, 2.5, 0.6, "sine", 200, out);
    noise(t, 1.6, 0.35, "lowpass", 3000);
  }

  // Ein Takt (4 Schläge zu 0,5 s), Akkorde Em, C, G, D
  function spieleTakt(n, t) {
    const grund = [40, 36, 43, 38][n % 4], moll = n % 4 === 0;
    const akkord = [0, moll ? 3 : 4, 7].map(i => grund + 24 + i);
    const drop = n >= 22 && n < 36, pause = n === 20 || n === 21;
    if (n < 45) akkord.forEach(a => [-12, 12].forEach(d => ton(t, a, 2.2, drop ? 0.05 : 0.035, "sawtooth", drop ? 3000 : 900, duck, d)));
    if ([4, 12, 22, 27, 31, 36, 42].includes(n)) boom(t);
    if (n < 4) { kick(t, 0.6); kick(t + 0.3, 0.35); }
    if (n === 3 || n === 11) noise(t, 2, 0.25, "highpass", 300, 7000);
    if (n === 20) noise(t, 4, 0.4, "highpass", 200, 9000);
    if (n === 21) for (let i = 0; i < 16; i++) noise(t + i * 0.125 * (i < 14 ? 1 : 0.99), 0.1, 0.08 + i * 0.015, "bandpass", 1800);
    if (n >= 4 && n < 42 && !pause) {
      for (let b = 0; b < 4; b++) {
        const s = t + b * 0.5;
        if (n < 36 || b % 2 === 0) kick(s);
        noise(s + 0.25, 0.09, 0.12, "highpass", 8000);
        if (drop) { noise(s + 0.125, 0.04, 0.06, "highpass", 9000); noise(s + 0.375, 0.04, 0.06, "highpass", 9000); }
        if (n >= 12 && n < 36 && b % 2) noise(s, 0.22, 0.4, "bandpass", 1600);
        if (n < 36) {
          ton(s + 0.25, grund, 0.22, 0.3, "sawtooth", drop ? 900 : 450);
          ton(s + 0.25, grund - 12, 0.22, 0.35, "sine");
        }
      }
    }
    if (n >= 12 && n < 42 && !pause)
      for (let i = 0; i < 16; i++) ton(t + i * 0.125, akkord[i % 3] + (i % 8 > 3 ? 24 : 12), 0.12, drop ? 0.07 : 0.04, "square", 3500);
    if (drop) [[0, 2], [0.75, 1], [1.5, 0]].forEach(([d, i]) => [-9, 9].forEach(c => ton(t + d, akkord[i] + 12, 0.6, 0.09, "sawtooth", 4000, duck, c)));
  }

  function soundStart() {
    const comp = audioCtx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 6;
    out = audioCtx.createGain(); out.gain.value = 0.8;
    duck = audioCtx.createGain(); duck.connect(out);
    out.connect(comp); comp.connect(audioCtx.destination);
    rauschen = audioCtx.createBuffer(1, audioCtx.sampleRate, audioCtx.sampleRate);
    const d = rauschen.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  // ----- Regie -----
  const taste = key => dispatchEvent(new KeyboardEvent("keydown", { key }));
  const blenden = (ziel, sek = 1) => { blende.style.transition = "opacity " + sek + "s"; blende.style.opacity = ziel; };
  const verdrillen = wert => { twistStart = twistValue; twistTarget = wert; twistElapsed = 0; };
  const wort = text => LETTER_SEQUENCE.splice(0, LETTER_SEQUENCE.length, ...text);

  const AKTIONEN = {
    schwarz: () => { blende.style.transition = "none"; blende.style.opacity = 1; void blende.offsetWidth; },
    einblenden: sek => blenden(0, sek),
    ausblenden: sek => { blenden(1, sek); out.gain.setTargetAtTime(0, audioCtx.currentTime, sek / 3); },
    blitz: () => blitz.animate([{ opacity: 0.8 }, { opacity: 0 }], { duration: 450, easing: "ease-out" }),
    titel: text => {
      titel.textContent = text;
      if (text) titel.animate([{ opacity: 0, transform: "scale(1.5)" }, { opacity: 1, transform: "scale(1)" }], { duration: 350, easing: "cubic-bezier(.2,1,.3,1)" });
    },
    zoom: (ziel, sek) => {
      if (!sek) { grundZoom = ziel; fahrt = null; }
      else fahrt = { von: grundZoom, ziel, ab: audioCtx.currentTime, sek };
    },
    drehung: an => { spin = an; },
    buchstaben: text => { wort(text.toUpperCase()); toggleTextSequence(true); },
    verdrillung: verdrillen,
    zittern: an => { tremorActive = an; },
    klein: an => { kleinTarget = an ? 1 : 0; if (an) textPhase = "idle"; },
    schnitt: an => { cutTarget = an ? 1 : 0; },
    kugel: an => { ball.visible = an; ballPhase = 0; },
    pulse: an => { if (pulsesActive !== an) taste("p"); },
    herumtollen: an => { if (roamActive !== an) taste("r"); },
    kamerafahrt: an => { rideTarget = an ? 1 : 0; },
    karten: an => { if (qOpen !== an) triggerQ(an); },
    gross: nr => toggleBig(nr), // 0 bis 3
    ende: () => stoppen()
  };

  function grundzustand() {
    if (qOpen) triggerQ(false);
    AKTIONEN.pulse(false);
    ball.visible = false; cutTarget = 0; rideTarget = 0;
    wort(WORT);
    taste("w");
    verdrillen(3);
    zf = grundZoom = 1; fahrt = null; spin = true; rx = R0; ry = 0;
    canvas.style.filter = "";
    if (helpOpen) toggleHelp(false);
  }

  function starten() {
    if (!ensureAudio()) return;
    grundzustand();
    soundStart();
    plan = [...DREHBUCH].sort((a, b) => a[0] - b[0]);
    index = 0; takt = 0; t0 = audioCtx.currentTime + 0.15; laeuft = true;
    sperre.style.display = blende.style.display = titel.style.display = blitz.style.display = "block";
    titel.textContent = "";
    requestAnimationFrame(tick);
  }

  function stoppen() {
    laeuft = false;
    out.disconnect();
    sperre.style.display = blende.style.display = titel.style.display = blitz.style.display = "none";
    grundzustand();
  }

  function tick() {
    if (!laeuft) return;
    const jetzt = audioCtx.currentTime, t = jetzt - t0; // Bild folgt der Audio-Uhr
    while (takt < 45 && takt * 2 < t + 0.3) { spieleTakt(takt, t0 + takt * 2); takt++; }
    while (laeuft && index < plan.length && plan[index][0] <= t) {
      const [, name, wert, dauer] = plan[index++];
      if (AKTIONEN[name]) AKTIONEN[name](wert, dauer);
      else console.warn("Unbekannte Aktion:", name);
    }
    if (!laeuft) return;
    if (fahrt) {
      const q = Math.min(1, Math.max(0, (jetzt - fahrt.ab) / fahrt.sek));
      grundZoom = fahrt.von + (fahrt.ziel - fahrt.von) * q * q * (3 - 2 * q);
      if (q === 1) fahrt = null;
    }
    // Bild pumpt im Takt der Kick
    const puls = t >= 8 && t < 84 && !(t >= 40 && t < 44) ? Math.exp(-(t % (t < 72 ? 0.5 : 1)) * 12) : 0;
    zf = grundZoom * (1 - 0.07 * puls);
    canvas.style.filter = "brightness(" + (1 + 0.6 * puls) + ")";
    requestAnimationFrame(tick);
  }

  addEventListener("keydown", e => {
    if (e.code === "Space" && !e.repeat) {
      e.preventDefault();
      laeuft ? stoppen() : starten();
    } else if (e.key === "Escape" && laeuft) stoppen();
  });
})();
