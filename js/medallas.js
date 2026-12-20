/* medallas.js · La medalla de cada etapa del personaje.
 *
 * Son imágenes (assets/img/medallas/medalla-1.png … medalla-8.png, de I · Chatarra a VIII · Omega),
 * recortadas de la lámina de referencia con herramientas/recortar_medallas.py. Todas miden lo mismo,
 * así que se ven a la misma escala relativa que en la lámina.
 *
 * API (objeto global `Medallas`):
 *   Medallas.html(etapa, textoCinta) → la medalla; si hay textoCinta (p. ej. "NIVEL 52") va debajo
 */
(function () {
  'use strict';

  const NOMBRES = ['Chatarra', 'Renacer', 'Forjado', 'Vanguardia', 'Ignición', 'Coloso', 'Centinela', 'Omega'];

  function html(etapa, textoCinta = '') {
    const e = Math.max(0, Math.min(NOMBRES.length - 1, etapa));
    const img = `<img class="medalla-img" src="assets/img/medallas/medalla-${e + 1}.png" alt="Medalla ${NOMBRES[e]}" draggable="false">`;
    return textoCinta ? `${img}<span class="medalla-cinta">${textoCinta}</span>` : img;
  }

  // Se cargan ya, para que al cambiar de etapa la medalla nueva aparezca sin esperar
  NOMBRES.forEach((_, i) => { new Image().src = `assets/img/medallas/medalla-${i + 1}.png`; });

  window.Medallas = { html };
})();
