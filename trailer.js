/* Intro (ca. 10,5 s) für die Erdkugel.
   Beim Laden schweben nur die Buchstaben B, H und T im Dunkeln. Leertaste startet den Intro,
   Leertaste oder Esc bricht ihn ab (Esc vor dem Start springt direkt zur fertigen Welt).
   Ablauf: Buchstaben fliegen zur Erde zusammen, rote Druckpunkte entstehen,
   die vier Rahmen lösen sie auf. Kein Text, kein Effekt-Feuerwerk.
   Ton: tiefe Klänge, Herzschlag, aufgelöster Schluss, keine hohen Töne. */

const TON = true;        // false = ohne Ton (der Ablauf bleibt gleich)
const MIT_INTRO = true;  // false = Seite startet sofort mit Erde, ohne Wartezustand

// Sekunden, in denen je ein Druckpunkt entsteht (wird dichter)
const BLASEN = [4.3, 4.8, 5.2, 5.5, 5.75, 5.95, 6.1, 6.22, 6.32, 6.4];

// [Sekunde, Aktion, Wert, Dauer]
const DREHBUCH = [
  [0.0, "druckAuto", false],
  [0.0, "wartenAus", 0.8],        // B, H, T lösen sich, die übrigen Buchstaben kommen dazu
  [1.2, "aufbau", 1, 3.0],        // Buchstaben fliegen zur Kugel
  [4.3, "zoom", 0.93, 2.2],       // leichter Druck: Kamera geht näher
  [6.45, "hud", true],            // Rahmen und Linien kommen
  [6.5, "haltSkala", 0.5],        // Linien lösen schneller
  [6.6, "zoom", 1.0, 2.4],
  [9.6, "druckAuto", true],       // danach läuft die Seite normal weiter
  [10.5, "ende"]
];
BLASEN.forEach(s => DREHBUCH.push([s, "blase"]));

(() => {
  const globeCanvas = document.getElementById("globe");
  const rimEl = document.getElementById("rim"), haloEl = document.getElementById("halo");
  const api = () => window.GLOBE_API || null;
  const clamp01 = x => Math.max(0, Math.min(1, x));

  const el = css => {
    const d = document.createElement("div");
    d.style.cssText = "position:fixed;display:none;pointer-events:none;" + css;
    document.body.appendChild(d);
    return d;
  };
  const sperre = el("inset:0;z-index:44");
  sperre.style.pointerEvents = "auto";

  let laeuft = false, t0 = 0, index = 0, plan = [], fahrt = null, aufbau = null;
  let grundZoom = 1, baseCamZ = 0, zaehler = 0, warteAus = null, warten = false;
  let audioCtx = null, out = null, hall = null, rauschen = null, schlaege = [];

  /* ---------- Klang ---------- */
  const hz = n => 440 * Math.pow(2, (n - 69) / 12);

  const huelle = (t, peak, len, ziel, att = 0.008) => {
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    g.connect(ziel);
    return g;
  };

  function ton(t, note, len, peak, typ = "sine", cutoff = 1200, ziel = out, detune = 0, att = 0.008) {
    const o = audioCtx.createOscillator(), f = audioCtx.createBiquadFilter();
    o.type = typ; o.frequency.value = hz(note); o.detune.value = detune;
    f.type = "lowpass"; f.frequency.value = cutoff;
    o.connect(f); f.connect(huelle(t, peak, len, ziel, att));
    o.start(t); o.stop(t + len + 0.05);
  }

  // Rauschen, das von freq nach bisFreq wandert und zum Ende anschwillt (Anlauf)
  function noise(t, len, peak, typ, freq, bisFreq, ziel = out) {
    const s = audioCtx.createBufferSource(), f = audioCtx.createBiquadFilter(), g = audioCtx.createGain();
    s.buffer = rauschen; s.loop = true; f.type = typ; f.Q.value = 0.8;
    f.frequency.setValueAtTime(freq, t);
    if (bisFreq) f.frequency.exponentialRampToValueAtTime(bisFreq, t + len);
    g.gain.setValueAtTime(0.0001, t);
    if (bisFreq) {
      g.gain.exponentialRampToValueAtTime(peak, t + len - 0.03);
      g.gain.linearRampToValueAtTime(0, t + len);
    } else {
      g.gain.linearRampToValueAtTime(peak, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    }
    s.connect(f); f.connect(g); g.connect(ziel);
    s.start(t); s.stop(t + len + 0.05);
  }

  function kick(t, peak = 1) {
    const o = audioCtx.createOscillator();
    o.frequency.setValueAtTime(165, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.12);
    o.connect(huelle(t, peak, 0.5, out));
    o.start(t); o.stop(t + 0.55);
    noise(t, 0.05, peak * 0.2, "lowpass", 420, 0, out);
    schlaege.push(t);
  }

  function pop(t, i) {
    const o = audioCtx.createOscillator();
    o.frequency.setValueAtTime(190 + i * 8, t);
    o.frequency.exponentialRampToValueAtTime(70, t + 0.1);
    o.connect(huelle(t, 0.4, 0.2, out));
    o.start(t); o.stop(t + 0.25);
    noise(t, 0.06, 0.12, "lowpass", 600, 0, out);
  }

  // Nach dem Einschlag, kurz und tief: D, G, D. Warme Flächen, ein kleiner aufsteigender Lauf pro Akkord.
  const AKKORDE = [
    { dt: 0,   pad: [38, 45, 50], arp: [45, 50, 54], bass: 38 },
    { dt: 0.8, pad: [43, 50, 55], arp: [47, 50, 55], bass: 43 },
    { dt: 1.6, pad: [38, 45, 50], arp: [50, 54, 57], bass: 38 }
  ];
  function hoffnung(t) {
    AKKORDE.forEach(c => {
      const s = t + c.dt;
      c.pad.forEach(n => [-6, 6].forEach(d => ton(s, n, 1.3, 0.07, "triangle", 800, hall, d, 0.25)));
      ton(s, c.bass, 1.1, 0.3, "sine", 300, out, 0, 0.04);
      c.arp.forEach((n, i) => {
        ton(s + i * 0.2, n, 1.0, 0.16, "triangle", 800, out, -4, 0.01);
        ton(s + i * 0.2, n, 1.0, 0.1, "sine", 600, hall, 4, 0.01);
      });
    });
  }

  function boom(t) {
    kick(t, 1.1);
    ton(t, 26, 3.0, 0.6, "sine", 200, out);
    ton(t, 38, 1.6, 0.25, "sawtooth", 420, out, 0, 0.02);
    noise(t, 2.0, 0.28, "lowpass", 700, 0, hall);
  }

  function vertonen(T) {
    // Drohne: Grundton D, darunter eine dunkle Reibung (Es), die sich bei 6,5 s auflöst
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.0001, T);
    g.gain.linearRampToValueAtTime(0.9, T + 1.4);
    g.gain.setValueAtTime(0.9, T + 6.0);
    g.gain.linearRampToValueAtTime(0.2, T + 6.4);      // Atem holen
    g.gain.linearRampToValueAtTime(0.7, T + 6.7);
    g.gain.linearRampToValueAtTime(0.0001, T + 9.4);
    g.connect(out);
    const f = audioCtx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(80, T);
    f.frequency.exponentialRampToValueAtTime(650, T + 6.3);
    f.frequency.setValueAtTime(260, T + 6.5);
    f.frequency.exponentialRampToValueAtTime(200, T + 9.4);
    f.connect(g);
    [[26, "sine", 0, 6], [38, "sawtooth", -9, 10.5], [38, "sawtooth", 9, 10.5], [39, "sawtooth", 0, 6.5]].forEach(([n, typ, d, ende]) => {
      const o = audioCtx.createOscillator();
      o.type = typ; o.frequency.value = hz(n); o.detune.value = d;
      const gg = audioCtx.createGain(); gg.gain.value = typ === "sine" ? 0.6 : 0.1;
      o.connect(gg); gg.connect(typ === "sine" ? g : f);
      o.start(T); o.stop(T + ende);
    });
    // das tiefe D bleibt auch nach 6,5 s
    const o2 = audioCtx.createOscillator(), g2 = audioCtx.createGain();
    o2.frequency.value = hz(26); g2.gain.value = 0.6; o2.connect(g2); g2.connect(g);
    o2.start(T + 6.0); o2.stop(T + 10.5);

    // Anlauf der Buchstaben
    noise(T + 1.3, 2.8, 0.3, "bandpass", 110, 1000, out);
    // Herzschlag wird schneller (Lub-Dub)
    [1.3, 2.3, 3.2, 4.0, 4.7, 5.3, 5.8, 6.2].forEach((s, i) => {
      kick(T + s, 0.85);
      if (i < 6) kick(T + s + 0.22, 0.5);
    });
    // treibender Bass, Filter öffnet sich
    for (let i = 0; i < 14; i++) {
      ton(T + 2.7 + i * 0.25, i % 2 ? 38 : 26, 0.2, 0.12 + i * 0.012, "sawtooth", 150 + i * 35, out);
    }
    // Druckpunkte
    BLASEN.forEach((s, i) => pop(T + s, i));
    // Anlauf zur Auflösung, dann Stille, dann der Einsatz
    noise(T + 5.6, 0.9, 0.35, "bandpass", 150, 1200, out);
    boom(T + 6.5);
    hoffnung(T + 6.5);

    out.gain.setValueAtTime(0.85, T + 8.9);
    out.gain.linearRampToValueAtTime(0, T + 9.7);
    schlaege.sort((a, b) => a - b);
  }

  // Jede aufgelöste Blase lässt den aktuellen Akkord weich aufblühen (kein einzelner Ton)
  function aufloesungsTon() {
    if (!laeuft || !audioCtx || !TON) return;
    const t = audioCtx.currentTime + 0.01, s = t - t0 - 6.5;
    let c = AKKORDE[0];
    AKKORDE.forEach(a => { if (s >= a.dt) c = a; });
    const n = c.arp[zaehler++ % c.arp.length];
    ton(t, n, 1.2, 0.08, "triangle", 700, hall, 0, 0.2);
  }

  function soundStart() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    audioCtx = audioCtx || new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    const comp = audioCtx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 6;
    const tief = audioCtx.createBiquadFilter();
    tief.type = "lowpass"; tief.frequency.value = 2400;
    out = audioCtx.createGain(); out.gain.value = TON ? 0.85 : 0;
    out.connect(tief); tief.connect(comp); comp.connect(audioCtx.destination);
    const rate = audioCtx.sampleRate;
    rauschen = audioCtx.createBuffer(1, rate, rate);
    const d = rauschen.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const impuls = audioCtx.createBuffer(2, rate * 2.5, rate);
    for (let c = 0; c < 2; c++) {
      const k = impuls.getChannelData(c);
      for (let i = 0; i < k.length; i++) k[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / k.length, 3);
    }
    hall = audioCtx.createConvolver(); hall.buffer = impuls;
    const hg = audioCtx.createGain(); hg.gain.value = 0.6;
    hall.connect(hg); hg.connect(out);
    schlaege = [];
    return true;
  }

  /* ---------- Regie ---------- */
  const AKTIONEN = {
    wartenAus: sek => { warteAus = { ab: audioCtx.currentTime, sek }; },
    zoom: (ziel, sek) => {
      if (!sek) { grundZoom = ziel; fahrt = null; }
      else fahrt = { von: grundZoom, ziel, ab: audioCtx.currentTime, sek };
    },
    aufbau: (v, sek) => { aufbau = { ab: audioCtx.currentTime, sek }; },
    blase: () => api()?.spawn?.(),
    druckAuto: an => api()?.setPressure?.(Boolean(an)),
    haltSkala: v => api()?.setHoldScale?.(v),
    hud: an => api()?.setHud?.(Boolean(an)),
    ende: () => stoppen()
  };

  function startzustand() {
    const g = api();
    g?.setHud?.(false);
    g?.boost?.(0.14);
    g?.clearBubbles?.();
    g?.setAssemble?.(0);
    g?.setWait?.(1);
    g?.setPressure?.(false);
    g?.setHoldScale?.(1);
    rimEl.style.opacity = haloEl.style.opacity = 0;
  }

  function endzustand() {        // die Seite ist danach bedienbar, Rahmen bleiben sichtbar
    const g = api();
    if (g) g.onResolve = null;
    g?.setAssemble?.(1);
    g?.setWait?.(0);
    warten = false;
    g?.setPressure?.(true);
    g?.setHoldScale?.(1);
    g?.setHud?.(true);
    if (g?.camera && baseCamZ) { g.camera.position.z = baseCamZ; g.camera.updateProjectionMatrix(); }
    rimEl.style.opacity = haloEl.style.opacity = "";
    if (globeCanvas) globeCanvas.style.filter = "";
  }

  function warteZustand() {      // Seite beim Laden: nur B, H, T im Dunkeln
    const g = api();
    if (!g) return;
    warten = true;
    g.setHud?.(false); g.clearBubbles?.(); g.setPressure?.(false);
    g.setAssemble?.(0); g.setWait?.(1);
    rimEl.style.opacity = haloEl.style.opacity = 0;
  }

  function starten() {
    if (!soundStart()) return;
    warten = false;
    const g = api();
    if (g?.getBaseZ) baseCamZ = g.getBaseZ();
    startzustand();
    if (g) g.onResolve = aufloesungsTon;
    plan = [...DREHBUCH].sort((a, b) => a[0] - b[0]);
    index = 0; zaehler = 0; aufbau = null; warteAus = null; fahrt = null; grundZoom = 1;
    t0 = audioCtx.currentTime + 0.1; laeuft = true;
    if (TON) vertonen(t0);
    sperre.style.display = "block";
    requestAnimationFrame(tick);
  }

  function stoppen() {
    laeuft = false;
    try { out?.disconnect(); } catch (_) {}
    sperre.style.display = "none";
    endzustand();
  }

  function tick() {
    if (!laeuft) return;
    const jetzt = audioCtx.currentTime, t = jetzt - t0, g = api();
    while (laeuft && index < plan.length && plan[index][0] <= t) {
      const [, name, wert, dauer] = plan[index++];
      try { AKTIONEN[name](wert, dauer); } catch (err) { console.warn("Aktion übersprungen:", name, err); }
    }
    if (!laeuft) return;

    if (fahrt) {
      const q = clamp01((jetzt - fahrt.ab) / fahrt.sek);
      grundZoom = fahrt.von + (fahrt.ziel - fahrt.von) * q * q * (3 - 2 * q);
      if (q === 1) fahrt = null;
    }
    if (warteAus) {
      const q = clamp01((jetzt - warteAus.ab) / warteAus.sek);
      g?.setWait?.(1 - q);
      if (q === 1) warteAus = null;
    }
    if (aufbau) {
      const q = clamp01((jetzt - aufbau.ab) / aufbau.sek);
      g?.setAssemble?.(q);
      const r = clamp01((q - 0.55) / 0.45);          // Rand und Schein erst, wenn die Kugel steht
      rimEl.style.opacity = haloEl.style.opacity = r * r * (3 - 2 * r);
      if (q === 1) aufbau = null;
    }

    while (schlaege.length > 1 && schlaege[1] <= jetzt) schlaege.shift();
    const puls = schlaege.length && schlaege[0] <= jetzt ? Math.exp(-(jetzt - schlaege[0]) * 9) : 0;
    if (g?.camera && baseCamZ) {
      g.camera.position.z = baseCamZ * grundZoom * (1 - 0.012 * puls);
      g.camera.updateProjectionMatrix();
    }
    if (globeCanvas) globeCanvas.style.filter = `brightness(${1 + 0.18 * puls})`;
    requestAnimationFrame(tick);
  }

  if (MIT_INTRO) warteZustand();

  addEventListener("keydown", e => {
    if (e.code === "Space" && !e.repeat) {
      e.preventDefault();
      laeuft ? stoppen() : starten();
    } else if (e.key === "Escape") {
      if (laeuft) stoppen(); else if (warten) endzustand();
    }
  });
})();
