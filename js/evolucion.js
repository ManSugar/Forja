/* evolucion.js · Las etapas por las que pasa el holograma según el nivel.
 *
 * Lo usan la cabecera (nombre de la etapa, cuánto falta para la siguiente)
 * y el holograma (qué piezas de armadura lleva puestas).
 */
(function () {
  'use strict';

  const ETAPAS = [
    { desde: 0, hasta: 19, romano: 'I', nombre: 'Chatarra' },
    { desde: 20, hasta: 39, romano: 'II', nombre: 'Renacer' },
    { desde: 40, hasta: 49, romano: 'III', nombre: 'Forjado' },
    { desde: 50, hasta: 59, romano: 'IV', nombre: 'Vanguardia' },
    { desde: 60, hasta: 69, romano: 'V', nombre: 'Ignición' },
    { desde: 70, hasta: 79, romano: 'VI', nombre: 'Coloso' },
    { desde: 80, hasta: 89, romano: 'VII', nombre: 'Centinela' },
    { desde: 90, hasta: 99, romano: 'VIII', nombre: 'Omega' },
  ];

  const etapaDe = nivel => {
    const n = Math.max(0, Math.min(100, Math.round(nivel)));
    let i = ETAPAS.length - 1;
    while (i > 0 && n < ETAPAS[i].desde) i--;
    return i;
  };

  window.Evolucion = { ETAPAS, etapaDe };
})();
