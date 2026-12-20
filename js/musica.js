/* musica.js · Música de fondo de la web, en bucle (assets/audio/musica-epica.mp3).
 *
 * - Va con el botón SONIDO: con «SONIDO: SÍ» suena y con «SONIDO: NO» se para (como los efectos).
 * - El control «MÚSICA» regula su volumen; se recuerda entre visitas.
 * - Los navegadores no dejan sonar nada hasta que la persona toca la página: empieza con el primer
 *   clic o tecla, subiendo poco a poco.
 * - El volumen va por Web Audio para que funcione también en iPhone y iPad.
 *
 * API (objeto global `Musica`):
 *   Musica.sincronizar()     suena o se para según el botón SONIDO
 *   Musica.volumen(v)        cambia el volumen (0 a 1) y lo recuerda
 *   Musica.sonando           ¿está sonando?
 */
(function () {
  'use strict';

  const ARCHIVO = 'assets/audio/musica-epica.mp3';
  const CLAVE = 'forja.volumen-musica';
  // Antes la web se llamaba «Performance»: lo guardado con el nombre antiguo se pasa al nuevo (nadie pierde su ajuste)
  if (localStorage.getItem(CLAVE) === null && localStorage.getItem('performance.volumen-musica') !== null) {
    localStorage.setItem(CLAVE, localStorage.getItem('performance.volumen-musica'));
    localStorage.removeItem('performance.volumen-musica');
  }
  const VOLUMEN_INICIAL = 0.35;

  const audio = new Audio(ARCHIVO);
  audio.loop = true;
  audio.preload = 'auto';

  const guardado = parseFloat(localStorage.getItem(CLAVE));
  let volumen = Number.isFinite(guardado) ? Math.min(1, Math.max(0, guardado)) : VOLUMEN_INICIAL;
  let tocado = false;        // ¿ya ha tocado la página? (antes no se puede reproducir)
  let parar = null;          // temporizador para pausar al terminar de bajar el volumen

  // El oído percibe el volumen de forma no lineal: al cuadrado, el control se nota igual en todo su recorrido
  const real = v => v * v;

  /* El volumen se controla con Web Audio (un «mando de ganancia»), no con audio.volume: en iPhone y
   * iPad Safari no deja cambiar audio.volume (siempre suena al máximo). Abriendo la web como archivo
   * (file://) Web Audio no puede leer la música, y ahí se usa audio.volume como antes. */
  let ctx = null, ganancia = null;
  function prepararAudio() {
    if (ctx || location.protocol === 'file:') { if (ctx && ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
      ganancia = ctx.createGain();
      ganancia.gain.value = 0;
      ctx.createMediaElementSource(audio).connect(ganancia).connect(ctx.destination);
      audio.volume = 1;
    } catch (e) { ctx = null; ganancia = null; }
  }
  // Pone el volumen; con «segundos» lo cambia poco a poco
  function ponerVolumen(destino, segundos = 0) {
    if (ganancia) {
      const g = ganancia.gain, t = ctx.currentTime;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      if (segundos > 0) g.linearRampToValueAtTime(destino, t + segundos);
      else g.setValueAtTime(destino, t);
    } else if (segundos > 0) {
      // Sin Web Audio: a pasitos con audio.volume
      const inicio = audio.volume, pasos = Math.max(1, Math.round(segundos * 30));
      let i = 0;
      const paso = setInterval(() => {
        i++;
        audio.volume = Math.min(1, Math.max(0, inicio + (destino - inicio) * (i / pasos)));
        if (i >= pasos) clearInterval(paso);
      }, 1000 / 30);
    } else audio.volume = destino;
  }

  function sincronizar() {
    const debeSonar = tocado && window.Sonido && Sonido.activo;
    clearTimeout(parar); parar = null;
    if (debeSonar) {
      prepararAudio();
      if (audio.paused) {
        ponerVolumen(0);
        audio.play().then(() => ponerVolumen(real(volumen), 1.5)).catch(() => {});
      } else ponerVolumen(real(volumen), 0.3);
    } else if (!audio.paused) {
      ponerVolumen(0, 0.4);
      parar = setTimeout(() => audio.pause(), 450);
    }
    pintarControl();
  }

  function cambiarVolumen(v) {
    volumen = Math.min(1, Math.max(0, v));
    localStorage.setItem(CLAVE, String(volumen));
    if (!audio.paused && !parar) ponerVolumen(real(volumen), 0.05);
    pintarControl();
  }

  function pintarControl() {
    const control = document.getElementById('volumen-musica');
    if (!control) return;
    control.value = Math.round(volumen * 100);
    control.style.setProperty('--relleno', `${Math.round(volumen * 100)}%`);
    // Con el sonido apagado el control se ve atenuado (se puede mover igualmente)
    control.closest('.control-volumen')?.classList.toggle('apagado', !(window.Sonido && Sonido.activo));
  }

  function iniciar() {
    // Empieza con el primer clic o tecla en la página
    // (en iPhone el audio solo se desbloquea con ciertos toques: se escuchan varios tipos)
    const EVENTOS = ['pointerdown', 'touchend', 'click', 'keydown'];
    const primerToque = () => {
      tocado = true;
      sincronizar();
      EVENTOS.forEach(ev => window.removeEventListener(ev, primerToque, true));
    };
    EVENTOS.forEach(ev => window.addEventListener(ev, primerToque, true));
    // Si el navegador suspende el audio (por ejemplo al volver de otra app), se reanuda al tocar
    ['touchend', 'click'].forEach(ev => window.addEventListener(ev, () => { if (ctx && ctx.state === 'suspended') ctx.resume(); }, true));

    // Botón SONIDO: main.js cambia el estado en su clic; se mira justo después
    document.getElementById('boton-sonido')?.addEventListener('click', () => setTimeout(sincronizar, 0));

    const control = document.getElementById('volumen-musica');
    if (control) control.addEventListener('input', e => cambiarVolumen(Number(e.target.value) / 100));
    pintarControl();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();

  window.Musica = {
    sincronizar, volumen: cambiarVolumen,
    get sonando() { return !audio.paused; },
    get nivel() { return ganancia ? ganancia.gain.value : audio.volume; },
  };
})();
