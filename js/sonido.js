/* sonido.js · Efectos de sonido de la transformación, generados al momento (sin archivos).
 *
 * Los navegadores no dejan sonar nada hasta que la persona toca la página,
 * así que el audio se activa con el primer clic o tecla.
 *
 * API (objeto global `Sonido`):
 *   Sonido.activo / Sonido.alternar()        encender o apagar (se recuerda)
 *   Sonido.carga(sube, segundos)             zumbido que crece (o se apaga) al empezar
 *   Sonido.pieza(etapa)                      "clanc" metálico de una pieza que encaja
 *   Sonido.final(sube, etapa)                golpe final (y acorde si sube)
 *   Sonido.chispa()                          chisporroteo eléctrico
 *   Sonido.gesto(tipo, volumen)              efectos de los gestos (aire, roce, golpe, palmada, cachete,
 *                                            clac, servo, suspiro, grada, aterriza, y la guitarra:
 *                                            acorde:X, muteo:X, nota:N, final:X)
 *   Sonido.empezarGesto() / cortarGestos()   abre un canal limpio para un gesto / apaga el anterior
 */
(function () {
  'use strict';

  const CLAVE = 'forja.sonido';
  // Antes la web se llamaba «Performance»: lo guardado con el nombre antiguo se pasa al nuevo (nadie pierde su ajuste)
  if (localStorage.getItem(CLAVE) === null && localStorage.getItem('performance.sonido') !== null) {
    localStorage.setItem(CLAVE, localStorage.getItem('performance.sonido'));
    localStorage.removeItem('performance.sonido');
  }
  let ctx = null, salida = null, eco = null;
  let activo = localStorage.getItem(CLAVE) !== '0';

  function preparar() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4;
    salida = ctx.createGain();
    salida.gain.value = activo ? 0.7 : 0;
    salida.connect(comp).connect(ctx.destination);
    // Reverberación: un eco sintético que da "sala grande"
    eco = ctx.createConvolver();
    const largo = ctx.sampleRate * 2.4, ir = ctx.createBuffer(2, largo, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < largo; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / largo) ** 3;
    }
    eco.buffer = ir;
    const ecoVol = ctx.createGain();
    ecoVol.gain.value = 0.35;
    eco.connect(ecoVol).connect(salida);
  }
  // (en iPhone el audio solo se desbloquea con ciertos toques, como touchend o click: se escuchan todos)
  ['pointerdown', 'keydown', 'touchstart', 'touchend', 'click'].forEach(ev => window.addEventListener(ev, preparar, { passive: true }));

  const listo = () => activo && ctx && ctx.state === 'running';

  // Utilidades: ruido blanco, envolventes y conexiones con eco
  let ruidoBuf = null;
  function ruido() {
    if (!ruidoBuf) {
      ruidoBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = ruidoBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ctx.createBufferSource();
    s.buffer = ruidoBuf; s.loop = true;
    return s;
  }
  function vol(t0, pico, ataque, caida, sost = 0) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(pico, t0 + ataque);
    if (sost) g.gain.setValueAtTime(pico, t0 + ataque + sost);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + ataque + sost + caida);
    return g;
  }
  function aSalida(nodo, conEco = 0.5) {
    nodo.connect(salida);
    if (conEco) { const e = ctx.createGain(); e.gain.value = conEco; nodo.connect(e).connect(eco); }
  }
  function parar(fuente, t) { fuente.start(ctx.currentTime); fuente.stop(t); }

  /* ---------- Efectos ---------- */
  function carga(sube, dur) {
    if (!listo()) return;
    const t = ctx.currentTime, fin = t + dur;
    // Dos sierras desafinadas que suben (o bajan) de tono, a través de un filtro que se abre
    const filtro = ctx.createBiquadFilter();
    filtro.type = 'lowpass'; filtro.Q.value = 6;
    filtro.frequency.setValueAtTime(sube ? 180 : 2600, t);
    filtro.frequency.exponentialRampToValueAtTime(sube ? 3200 : 120, fin);
    const g = vol(t, 0.18, dur * 0.85, dur * 0.25);
    filtro.connect(g); aSalida(g, 0.4);
    for (const det of [-9, 7]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.detune.value = det;
      o.frequency.setValueAtTime(sube ? 55 : 220, t);
      o.frequency.exponentialRampToValueAtTime(sube ? 220 : 38, fin);
      o.connect(filtro); parar(o, fin + dur * 0.3);
    }
    // Soplido de aire
    const r = ruido(), bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(sube ? 300 : 4000, t);
    bp.frequency.exponentialRampToValueAtTime(sube ? 5000 : 200, fin);
    const gr = vol(t, 0.12, dur * 0.9, dur * 0.2);
    r.connect(bp).connect(gr); aSalida(gr, 0.6);
    parar(r, fin + dur * 0.3);
    if (!sube) for (let i = 0; i < 6; i++) setTimeout(chispa, (0.15 + Math.random() * 0.8) * dur * 1000);
  }

  function pieza(etapa = 3) {
    if (!listo()) return;
    const t = ctx.currentTime;
    // Golpe metálico: parciales inarmónicos que se apagan rápido + un golpe grave
    const base = 520 + Math.random() * 260 + etapa * 30;
    for (const [k, a] of [[1, 0.16], [2.76, 0.09], [5.4, 0.05], [8.9, 0.025]]) {
      const o = ctx.createOscillator();
      o.type = 'sine'; o.frequency.value = base * k;
      const g = vol(t, a, 0.002, 0.18 + 0.25 / k);
      o.connect(g); aSalida(g, 0.35); parar(o, t + 0.6);
    }
    const r = ruido(), bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 2800; bp.Q.value = 3;
    const gr = vol(t, 0.25, 0.001, 0.05);
    r.connect(bp).connect(gr); aSalida(gr, 0.2); parar(r, t + 0.1);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.18);
    const go = vol(t, 0.35, 0.003, 0.2);
    o.connect(go); aSalida(go, 0.1); parar(o, t + 0.3);
  }

  function final(sube, etapa = 3) {
    if (!listo()) return;
    const t = ctx.currentTime;
    // Golpe grave que cae de tono
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(sube ? 120 : 90, t);
    o.frequency.exponentialRampToValueAtTime(32, t + 1.2);
    const g = vol(t, 0.7, 0.005, 1.3);
    o.connect(g); aSalida(g, 0.3); parar(o, t + 1.5);
    const r = ruido(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(5000, t); lp.frequency.exponentialRampToValueAtTime(150, t + 0.8);
    const gr = vol(t, 0.35, 0.003, 0.9);
    r.connect(lp).connect(gr); aSalida(gr, 0.7); parar(r, t + 1.2);

    if (sube) {
      // Acorde brillante que se abre; más notas cuanto más alta la etapa
      const notas = [220, 277.18, 329.63, 440, 554.37, 659.25, 880];
      const n = Math.min(notas.length, 3 + Math.ceil(etapa / 2));
      for (let i = 0; i < n; i++) {
        for (const det of [-6, 6]) {
          const s = ctx.createOscillator();
          s.type = i % 2 ? 'triangle' : 'sine';
          s.frequency.value = notas[i]; s.detune.value = det;
          const gs = vol(t + 0.05 + i * 0.04, 0.05, 0.25, 2.6, 0.4);
          s.connect(gs); aSalida(gs, 0.9); parar(s, t + 4);
        }
      }
    } else {
      // Tono disonante que se hunde
      for (const f of [98, 103.8]) {
        const s = ctx.createOscillator();
        s.type = 'square';
        s.frequency.setValueAtTime(f, t); s.frequency.exponentialRampToValueAtTime(f * 0.5, t + 1.6);
        const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 700;
        const gs = vol(t, 0.08, 0.05, 1.6);
        s.connect(lp2).connect(gs); aSalida(gs, 0.6); parar(s, t + 2);
      }
    }
  }

  let ultimaChispa = 0;
  function chispa(volumen = 0.22) {
    if (!listo()) return;
    const t = ctx.currentTime;
    if (t - ultimaChispa < 0.05) return;
    ultimaChispa = t;
    // Ráfaga de chasquidos eléctricos
    const n = 4 + Math.floor(Math.random() * 6);
    for (let i = 0; i < n; i++) {
      const ti = t + Math.random() * 0.18;
      const r = ruido(), hp = ctx.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = 1500 + Math.random() * 3000;
      const g = vol(ti, volumen * (0.4 + Math.random() * 0.6), 0.001, 0.012 + Math.random() * 0.03);
      r.connect(hp).connect(g); aSalida(g, 0.15);
      r.start(ti); r.stop(ti + 0.06);
    }
    const z = ctx.createOscillator();
    z.type = 'sawtooth'; z.frequency.value = 60 + Math.random() * 60;
    const gz = vol(t, volumen * 0.25, 0.005, 0.15);
    z.connect(gz); aSalida(gz, 0); parar(z, t + 0.2);
  }

  /* ---------- Gestos ----------
   * Cada gesto suena por su propio canal: al empezar otro gesto, el anterior se apaga en un
   * instante, así nunca se mezclan. Sin tonos puros agudos (nada de pitidos): golpes, aire,
   * telas, grada y una guitarra eléctrica de verdad (cuerdas pulsadas sintetizadas). */
  let canal = null;
  function nuevoCanal() {
    cortarGestos();
    canal = ctx.createGain(); canal.gain.value = 1;
    canal.connect(salida);
    // Eco propio del canal: al cortar el gesto también se corta su cola de eco
    const sala = ctx.createConvolver(); sala.buffer = eco.buffer;
    const salaVol = ctx.createGain(); salaVol.gain.value = 0.35;
    sala.connect(salaVol).connect(canal);
    canal._eco = sala;
  }
  function cortarGestos() {
    if (!ctx || !canal) return;
    const t = ctx.currentTime;
    const g = canal;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.linearRampToValueAtTime(0, t + 0.08);
    setTimeout(() => g.disconnect(), 300);
    canal = null; guitarraSonando = null;
  }
  function aCanal(nodo, conEco = 0.12) {
    if (!canal) nuevoCanal();
    nodo.connect(canal);
    if (conEco) { const e = ctx.createGain(); e.gain.value = conEco; nodo.connect(e).connect(canal._eco); }
  }
  // Ruido filtrado con envolvente (la base de casi todos los efectos)
  function rafaga(t, { tipo = 'bandpass', f = 1000, q = 0.8, hasta = null, pico, ataque = 0.002, caida, eco = 0.12, paso = null }) {
    const r = ruido(), fl = ctx.createBiquadFilter();
    fl.type = tipo; fl.Q.value = q;
    fl.frequency.setValueAtTime(f, t);
    if (hasta) fl.frequency.exponentialRampToValueAtTime(hasta, t + ataque + caida);
    let nodo = r.connect(fl);
    if (paso) { const p2 = ctx.createBiquadFilter(); p2.type = 'highpass'; p2.frequency.value = paso; nodo = nodo.connect(p2); }
    const g = vol(t, pico, ataque, caida);
    nodo.connect(g); aCanal(g, eco);
    r.start(t, Math.random() * 1.5); r.stop(t + ataque + caida + 0.05);
  }
  // Golpe sordo de cuerpo (sinusoide muy corta y grave: se oye como "pum", no como un tono)
  function pum(t, desde, hasta, dur, pico) {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(desde, t);
    o.frequency.exponentialRampToValueAtTime(hasta, t + dur);
    const g = vol(t, pico, 0.003, dur);
    o.connect(g); aCanal(g, 0.05); o.start(t); o.stop(t + dur + 0.05);
  }
  const azar = (a, b) => a + Math.random() * (b - a);

  /* --- Guitarra eléctrica: cuerdas de Karplus-Strong + distorsión + pantalla de altavoz --- */
  const cuerdas = new Map();
  function cuerda(f, dur) {
    const clave = f.toFixed(2) + '/' + dur;
    if (cuerdas.has(clave)) return cuerdas.get(clave);
    const sr = ctx.sampleRate, n = Math.floor(sr * dur), N = Math.max(2, Math.round(sr / f));
    const d = new Float32Array(n);
    // Púa: ráfaga de ruido suavizado (más cálido)
    let prev = 0;
    for (let i = 0; i < N && i < n; i++) { const r = Math.random() * 2 - 1; prev = prev * 0.45 + r * 0.55; d[i] = prev; }
    const k = 0.4985 * (1 - 0.6 / f);   // las graves se apagan algo más despacio
    for (let i = N; i < n; i++) d[i] = k * (d[i - N] + d[i - N - 1 < 0 ? 0 : i - N - 1]) * 1.0;
    cuerdas.set(clave, d);
    return d;
  }
  let curvaDist = null;
  function distorsion() {
    if (!curvaDist) {
      curvaDist = new Float32Array(2048);
      for (let i = 0; i < 2048; i++) { const x = i / 1023.5 - 1; curvaDist[i] = Math.tanh(x * 5) * 0.9; }
    }
    const w = ctx.createWaveShaper(); w.curve = curvaDist; w.oversample = '4x';
    return w;
  }
  let guitarraSonando = null;
  // notas: frecuencias que suenan a la vez (rasgueo); dur: segundos; v: volumen; mute: apagada con la palma
  function guitarra(t, notas, dur, v, { mute = false, abajo = true } = {}) {
    // La nota anterior se corta en seco al tocar la siguiente (como al apagar las cuerdas con la mano)
    if (guitarraSonando) {
      const g = guitarraSonando.gain;
      g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + 0.025);
    }
    const sr = ctx.sampleRate, n = Math.floor(sr * dur);
    const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    const orden = abajo ? notas : notas.slice().reverse();
    orden.forEach((f, i) => {
      const c = cuerda(f, dur), desfase = Math.floor(i * 0.011 * sr);
      for (let j = 0; j + desfase < n; j++) d[j + desfase] += c[j] * (0.55 + 0.15 * i);
    });
    const src = ctx.createBufferSource(); src.buffer = buf;
    const pre = ctx.createGain(); pre.gain.value = mute ? 1.4 : 2.6;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 90;
    const cuerpo = ctx.createBiquadFilter(); cuerpo.type = 'peaking'; cuerpo.frequency.value = 700; cuerpo.Q.value = 0.8; cuerpo.gain.value = 4;
    const altavoz = ctx.createBiquadFilter(); altavoz.type = 'lowpass'; altavoz.frequency.value = mute ? 1300 : 3600; altavoz.Q.value = 0.7;
    const altavoz2 = ctx.createBiquadFilter(); altavoz2.type = 'lowpass'; altavoz2.frequency.value = 5200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.085 * v, t + 0.004);
    g.gain.setTargetAtTime(0.0001, t + (mute ? 0.06 : dur * 0.55), mute ? 0.03 : dur * 0.13);
    src.connect(hp).connect(pre).connect(distorsion()).connect(cuerpo).connect(altavoz).connect(altavoz2).connect(g);
    aCanal(g, 0.18);
    src.start(t); src.stop(t + dur);
    guitarraSonando = g;
  }
  // Acordes de quinta («power chords») y notas sueltas del solo (Mi menor pentatónica)
  const NOTA = m => 440 * 2 ** ((m - 69) / 12);
  const QUINTA = raiz => [NOTA(raiz), NOTA(raiz + 7), NOTA(raiz + 12)];
  const ACORDES = { E: QUINTA(40), G: QUINTA(43), A: QUINTA(45), D: QUINTA(38) };
  const SOLO = [64, 67, 69, 71, 74, 76, 79];

  const GESTOS = {
    // Movimiento rápido de brazos: «fuu» de aire, grave y suave
    aire(t, v) { rafaga(t, { f: 380, hasta: 1100, q: 0.7, pico: 0.09 * v, ataque: 0.1, caida: 0.18 }); },
    // Roce de la ropa al moverse
    roce(t, v) { rafaga(t, { f: 2200, hasta: 1400, q: 0.6, pico: 0.09 * v, ataque: 0.04, caida: 0.14, paso: 900 }); },
    // Rodilla contra el suelo
    golpe(t, v) {
      pum(t, 110, 45, 0.22, 0.42 * v);
      rafaga(t, { tipo: 'lowpass', f: 700, q: 0.5, pico: 0.16 * v, caida: 0.1 });
    },
    // Manos que dan en la cabeza o en el brazo: palmada seca
    palmada(t, v) {
      rafaga(t, { f: azar(1300, 1700), q: 0.9, pico: 0.3 * v, caida: 0.06, paso: 600 });
      pum(t, 150, 90, 0.05, 0.1 * v);
    },
    // Cachetazo en el culo: más carnoso y con «chas» (cada uno un poco distinto)
    cachete(t, v) {
      rafaga(t, { f: azar(1700, 2400), q: 0.7, pico: 0.36 * v, caida: azar(0.045, 0.06), paso: 500 });
      rafaga(t, { tipo: 'highpass', f: 3800, q: 0.5, pico: 0.12 * v, caida: 0.018 });
      pum(t, azar(190, 220), 85, 0.06, 0.22 * v);
    },
    // Taconazo de firmes: golpe seco de bota
    clac(t, v) {
      pum(t, 140, 60, 0.08, 0.32 * v);
      rafaga(t, { tipo: 'lowpass', f: 3000, q: 0.4, pico: 0.2 * v, caida: 0.035 });
    },
    // La armadura se tensa: siseo hidráulico + golpe grave (sin zumbidos)
    servo(t, v) {
      rafaga(t, { f: 2600, hasta: 1500, q: 0.5, pico: 0.06 * v, ataque: 0.05, caida: 0.32, paso: 1200 });
      pum(t, 85, 50, 0.22, 0.24 * v);
    },
    // Resoplido de disgusto o de calma: aire que baja
    suspiro(t, v) { rafaga(t, { f: 800, hasta: 280, q: 0.6, pico: 0.11 * v, ataque: 0.25, caida: 0.6 }); },
    // Grada que ruge
    grada(t, v, dur = 3.0) {
      const r = ruido(), bp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.5;
      lp.type = 'lowpass'; lp.frequency.setValueAtTime(800, t); lp.frequency.linearRampToValueAtTime(2400, t + 1.2);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.1 * v, t + 1.1);
      g.gain.setValueAtTime(0.1 * v, t + dur * 0.5);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      // Oleaje suave de la grada (sobre la envolvente, sin cortes)
      const ola = ctx.createGain(), lfo = ctx.createOscillator(), prof = ctx.createGain();
      ola.gain.value = 1; lfo.frequency.value = 1.7; prof.gain.value = 0.15;
      lfo.connect(prof).connect(ola.gain);
      r.connect(bp).connect(lp).connect(g).connect(ola); aCanal(ola, 0.35);
      r.start(t); r.stop(t + dur + 0.1); lfo.start(t); lfo.stop(t + dur + 0.1);
    },
    // Aterrizaje del salto: golpe grande y retumbo corto
    aterriza(t, v) {
      pum(t, 100, 32, 0.4, 0.5 * v);
      rafaga(t, { tipo: 'lowpass', f: 1600, hasta: 150, q: 0.5, pico: 0.26 * v, caida: 0.36 });
    },
    // Guitarra: «acorde:E» (rasgueo), «muteo:E» (apagado con la palma), «nota:3» (nota del solo),
    // «final:E» (acorde final que se queda sonando)
    acorde(t, v, a) { guitarra(t, ACORDES[a] || ACORDES.E, 0.9, v); },
    muteo(t, v, a) { guitarra(t, ACORDES[a] || ACORDES.E, 0.25, v * 0.8, { mute: true }); },
    nota(t, v, i) { guitarra(t, [NOTA(SOLO[Number(i) % SOLO.length])], 0.5, v * 0.9); },
    final(t, v, a) { guitarra(t, ACORDES[a] || ACORDES.E, 2.6, v, { abajo: true }); },
  };
  // tipo puede llevar un dato tras «:» (p. ej. «acorde:A»)
  function gesto(tipo, volumen = 1) {
    if (!listo()) return;
    const [nombre, dato] = tipo.split(':');
    if (!GESTOS[nombre]) return;
    GESTOS[nombre](ctx.currentTime, volumen, dato);
  }
  // Un gesto nuevo: se apaga lo que quede sonando del anterior y se abre un canal limpio
  function empezarGesto() { if (ctx && salida) nuevoCanal(); }

  function alternar() {
    activo = !activo;
    localStorage.setItem(CLAVE, activo ? '1' : '0');
    preparar();
    if (salida) salida.gain.setTargetAtTime(activo ? 0.7 : 0, ctx.currentTime, 0.05);
    return activo;
  }

  window.Sonido = {
    get activo() { return activo; },
    alternar, carga, pieza, final, chispa, gesto, empezarGesto, cortarGestos,
  };
})();
