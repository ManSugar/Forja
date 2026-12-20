/* paisaje.js · Lo que se ve a través de la cristalera del gimnasio.
 *
 * El gimnasio (assets/img/fondo-gimnasio.jpg) es SIEMPRE el mismo: plataforma, pesas, pilares, medalla…
 * Solo cambia el paisaje tras el cristal. Cada paisaje es una capa transparente del mismo tamaño que el
 * fondo (assets/img/paisajes/ventana-<id>.webp) que se pone encima; Nueva York es el fondo original,
 * sin capa. Como ambas capas comparten tamaño y posición, holograma.js las encuadra a la vez.
 *
 * Las capas se generan con herramientas/componer_paisajes.py.
 *
 * API (objeto global `Paisaje`):
 *   Paisaje.lista            [{ id, nombre }]
 *   Paisaje.actual           el paisaje elegido
 *   Paisaje.siguiente()      pasa al siguiente (se recuerda)
 */
(function () {
  'use strict';

  const CLAVE = 'forja.paisaje';
  // Antes la web se llamaba «Performance»: lo guardado con el nombre antiguo se pasa al nuevo (nadie pierde su ajuste)
  if (localStorage.getItem(CLAVE) === null && localStorage.getItem('performance.paisaje') !== null) {
    localStorage.setItem(CLAVE, localStorage.getItem('performance.paisaje'));
    localStorage.removeItem('performance.paisaje');
  }
  const lista = [
    { id: 'nueva-york', nombre: 'Nueva York, USA', capa: null },
    { id: 'cudillero', nombre: 'Cudillero, España', capa: 'assets/img/paisajes/ventana-cudillero.webp' },
    { id: 'valladolid', nombre: 'Valladolid, España', capa: 'assets/img/paisajes/ventana-valladolid.webp' },
    { id: 'viena', nombre: 'Viena, Austria', capa: 'assets/img/paisajes/ventana-viena.webp' },
  ];

  let indice = Math.max(0, lista.findIndex(p => p.id === localStorage.getItem(CLAVE)));
  const precargadas = {};

  // Precarga la capa antes de ponerla, para que el cristal no se quede vacío un instante
  function cargar(p) {
    if (!p.capa) return Promise.resolve();
    if (!precargadas[p.id]) {
      precargadas[p.id] = new Promise(listo => {
        const img = new Image();
        img.onload = img.onerror = listo;
        img.src = p.capa;
      });
    }
    return precargadas[p.id];
  }

  function aplicar() {
    const p = lista[indice];
    const escenario = document.getElementById('escenario');
    // Ruta absoluta: una url() relativa dentro de una variable CSS se resolvería desde css/styles.css
    // (donde se usa la variable), no desde index.html, y la imagen no se encontraría.
    const url = p.capa ? new URL(p.capa, document.baseURI).href : null;
    if (escenario) escenario.style.setProperty('--paisaje', url ? `url("${url}")` : 'none');
    const b = document.getElementById('boton-paisaje');
    if (b) {
      // «PAISAJE:» va aparte para poder quitarlo en pantallas estrechas
      b.innerHTML = `<span class="pref">PAISAJE: </span>${p.nombre.split(',')[0].toUpperCase()}`;
      b.title = `Paisaje tras la cristalera: ${p.nombre}. Pulsa para cambiarlo`;
    }
  }

  function siguiente() {
    indice = (indice + 1) % lista.length;
    const elegido = indice;
    localStorage.setItem(CLAVE, lista[indice].id);
    return cargar(lista[indice]).then(() => { if (elegido === indice) aplicar(); });
  }

  function iniciar() {
    aplicar();
    const b = document.getElementById('boton-paisaje');
    if (b) b.addEventListener('click', siguiente);
    // Precarga el resto en segundo plano para que el cambio sea inmediato
    setTimeout(() => lista.forEach(cargar), 2500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();

  window.Paisaje = {
    lista: lista.map(({ id, nombre }) => ({ id, nombre })),
    get actual() { const { id, nombre } = lista[indice]; return { id, nombre }; },
    siguiente,
  };
})();
