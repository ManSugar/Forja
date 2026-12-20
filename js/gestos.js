/* gestos.js · Gestos y bailes del personaje, animados con código (sin archivos de animación).
 *
 * Cada gesto es una lista de "poses clave" en el tiempo. Entre una clave y la siguiente
 * se interpolan los parámetros de la pose y, en cada fotograma, un pequeño "solucionador"
 * coloca el esqueleto:
 *   - tronco, cuello y cabeza: giros en grados,
 *   - brazos y piernas: se dice dónde va la mano (o el tobillo) y hacia dónde apunta el codo
 *     (o la rodilla), y se calcula el resto (cinemática inversa de dos huesos),
 *   - los pies se apoyan solos en el suelo (o en la rodilla, si está arrodillado).
 *
 * Convenciones (personaje mirando a cámara, +Z hacia delante, +Y arriba):
 *   giros [x, y, z] en grados: x>0 inclina hacia delante · y>0 gira hacia su izquierda ·
 *   z>0 ladea hacia su derecha. En brazos y piernas, la x de las posiciones es "hacia fuera"
 *   del lado de ese brazo, así un mismo valor sirve para los dos lados.
 *
 * API (objeto global `Gestos`):
 *   Gestos.LISTA                 [{ id, etapa, nombre }] en orden de desbloqueo
 *   Gestos.icono(id)             dibujo SVG del botón
 *   Gestos.crear(modelo)         { id: { clip, sonidos: [[segundo, tipo, volumen]] } }
 *   Gestos.sonidos(id)           la lista de sonidos de un gesto
 *                                (también 'salida' y 'llegada': irse y llegar por la plataforma al
 *                                cerrar e iniciar sesión; no tienen botón)
 */
(function () {
  'use strict';

  const LISTA = [
    { id: 'cabeza', etapa: 0, nombre: 'Manos a la cabeza' },
    { id: 'superacion', etapa: 1, nombre: 'Levantarse' },
    { id: 'cachetes', etapa: 1, nombre: 'Cachetazos' },
    { id: 'calma', etapa: 2, nombre: 'Calma' },
    { id: 'fuerza', etapa: 3, nombre: 'Fuerza' },
    { id: 'saludo', etapa: 4, nombre: 'Saludo militar' },
    { id: 'oreja', etapa: 5, nombre: 'No os oigo' },
    { id: 'siu', etapa: 6, nombre: 'Celebración' },
    { id: 'cortes', etapa: 7, nombre: 'Cortes de manga' },
    { id: 'guitarra', etapa: 7, nombre: 'Guitarra imaginaria' },
  ];

  // Animaciones sin botón: las lanza holograma.js al cerrar e iniciar sesión
  const ESPECIALES = [{ id: 'salida' }, { id: 'llegada' }];

  /* ==================================================================
   * 1. ICONOS (24×24, trazo del color del texto)
   * ================================================================== */
  const CABEZA = '<circle cx="12" cy="4.6" r="2.2"/>';
  const PIERNAS = '<path d="M12 14 L9.2 21 M12 14 L14.8 21"/>';
  const TRONCO = '<path d="M12 7 V14"/>';
  const DIBUJOS = {
    cabeza: CABEZA + TRONCO + PIERNAS + '<path d="M12 8.6 L7.4 7.4 L9.9 3.6 M12 8.6 L16.6 7.4 L14.1 3.6"/>',
    superacion: '<circle cx="10.5" cy="6.4" r="2.1"/><path d="M10.5 8.8 V14.4 M10.5 14.4 H15 V20.4 M10.5 14.4 L8.6 20.4 H5 M10.5 10 L13.6 12.6"/><path d="M17.4 8.6 L19.4 6.4 L21.4 8.6 M19.4 6.6 V12.6"/>',
    calma: CABEZA + TRONCO + PIERNAS + '<path d="M12 8.8 L7.6 12.2 M12 8.8 L16.4 12.2 M4.6 12.2 H8.4 M15.6 12.2 H19.4"/><path d="M6.5 15 V17 M17.5 15 V17" stroke-dasharray="1 1.2"/>',
    fuerza: CABEZA + TRONCO + PIERNAS + '<path d="M12 8.6 H6.8 V5.4 M12 8.6 H17.2 V5.4"/><circle cx="6.8" cy="4.5" r="1.2"/><circle cx="17.2" cy="4.5" r="1.2"/>',
    saludo: CABEZA + TRONCO + '<path d="M12 14 L10.4 21 M12 14 L13.6 21 M12 8.6 L7.6 7.2 L10.2 3.4 M12 8.6 L14 14.8"/>',
    oreja: CABEZA + TRONCO + PIERNAS + '<path d="M12 8.6 L16.8 7.4 L14.9 4.2 M12 8.6 L7.8 12.8"/><path d="M18.3 2.6 Q19.8 4.6 18.3 6.6 M20.4 1.6 Q22.6 4.6 20.4 7.6"/>',
    siu: CABEZA + '<path d="M12 7 V13.6 M12 13.6 L7 21 M12 13.6 L17 21 M12 8.8 L5.6 13.4 M12 8.8 L18.4 13.4"/><path d="M8.2 1.6 Q12 -0.4 15.8 1.6 M15.8 1.6 L14.3 0.6 M15.8 1.6 L14.7 3"/>',
    cortes: CABEZA + TRONCO + PIERNAS + '<path d="M12 8.6 L7.2 10.6 L7.2 5.4 M12 8.6 L9.6 11.8 L7.6 10.4"/><circle cx="7.2" cy="4.4" r="1.2"/>',
    // De perfil, inclinado, con el culo hacia fuera y la mano dándole (las rayitas son el «chas»)
    cachetes: '<circle cx="8.6" cy="5" r="2.1"/><path d="M9.8 7 L13.6 11.8 M13.6 11.8 L11.6 16.4 L12.8 21 M13.6 11.8 L16.2 16.6 L15.6 21 M11 8.4 L13.4 9.6 L17 11"/><path d="M18.6 8.6 L20.2 7.4 M19.4 11 H21.4 M18.6 13.4 L20.2 14.6" stroke-width="1.3"/>',
    // Guitarra invisible: mástil en diagonal, una mano en el mástil y la otra rasgueando
    guitarra: CABEZA + '<path d="M12 7 V13.6 M12 13.6 L8.6 21 M12 13.6 L15.4 21 M12 8.8 L6.4 9.4 L4.6 7.8 M12 8.8 L14.4 12.6 L13.2 13.8"/><path d="M3.4 6.4 L16.4 14.6" stroke-dasharray="1.4 1.3" stroke-width="1.2"/><path d="M18.4 3.4 V7.4 a1.2 1.2 0 1 1 -1.2 -1.2 M18.4 3.4 L20.6 2.8" stroke-width="1.3"/>',
  };
  function icono(id) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${DIBUJOS[id] || ''}</svg>`;
  }

  /* ==================================================================
   * 2. POSES
   * ================================================================== */
  const esObjeto = o => o && typeof o === 'object' && !Array.isArray(o);
  // Mezcla profunda: lo de "b" sustituye a lo de "a"
  function mezclar(a, b) {
    const r = Array.isArray(a) ? a.slice() : { ...a };
    for (const k in b) r[k] = esObjeto(b[k]) && esObjeto(a[k]) ? mezclar(a[k], b[k]) : b[k];
    return r;
  }

  // Brazo colgando relajado, palma hacia el muslo
  const BRAZO = { hombro: [0, 0, 0], mano: { ref: 'pecho', pos: [0.05, -0.535, 0.01], codo: [0.25, 0, -1] }, giro: 0, muneca: [0, 0, 0], dedos: 0.3, orient: null };
  const PIERNA = { pie: [0, 0, 0], rodilla: [0.12, 0, 1], pieRot: [0, 6, 0], dedosPie: 0 };
  const NEUTRA = {
    cadera: { pos: [0, 0, 0], rot: [0, 0, 0] }, salto: 0,
    torso: [0, 0, 0], cuello: [0, 0, 0], cabeza: [0, 0, 0],
    I: BRAZO, D: BRAZO, pI: PIERNA, pD: PIERNA,
  };
  const P = (...cambios) => cambios.reduce((acc, c) => mezclar(acc, c), NEUTRA);
  // Atajo para poner lo mismo en los dos brazos (o piernas)
  const ambos = (b, extra = {}) => ({ I: b, D: b, ...extra });

  /* ==================================================================
   * 3. LOS GESTOS (tiempos en segundos)
   * ================================================================== */
  const G = {};

  /* ---- I · Manos a la cabeza: disconformidad ---- */
  {
    const manos = (y, z, codoY) => ambos({ mano: { ref: 'cabeza', pos: [0.085, y, z], codo: [1, codoY, 0.35] }, orient: { dedos: [-0.25, 1, -0.1], palma: [-1, 0, 0] }, dedos: 0.2 });
    const A = P(manos(0.075, 0.005, 0.2), { torso: [-7, 0, 0], cabeza: [-16, 0, 0], cuello: [-6, 0, 0], cadera: { pos: [0, 0, -0.03] } });
    const B = P(A, { cabeza: [-10, 16, 4] });
    const C = P(A, { cabeza: [-10, -16, -4] });
    const D = P(manos(0.07, 0.02, 0.05), { torso: [14, 0, 0], cabeza: [24, 0, 0], cuello: [10, 0, 0], cadera: { pos: [0, -0.02, 0] } });
    const E = P(D, { torso: [16, 6, 0], cabeza: [26, 10, 0] });
    G.cabeza = {
      claves: [
        { t: 0, pose: P() },
        { t: 0.42, pose: A, ease: 'sale' },
        { t: 0.75, pose: B }, { t: 1.05, pose: C }, { t: 1.33, pose: B }, { t: 1.6, pose: A },
        { t: 2.15, pose: D }, { t: 2.65, pose: E },
        { t: 3.0, pose: D },
        { t: 3.6, pose: P({ torso: [4, 0, 0], cabeza: [10, 0, 0] }) },
        { t: 4.1, pose: P() },
      ],
      sonidos: [[0.38, 'palmada', 0.7], [2.0, 'suspiro', 1.2]],
    };
  }

  /* ---- II · De rodillas a erguido: superación ---- */
  {
    const rodilla = {
      cadera: { pos: [0, -0.47, -0.02], rot: [0, -8, 0] },
      torso: [26, 0, 0], cuello: [10, 0, 0], cabeza: [26, 0, 0],
      pI: { pie: [0.02, 0, 0.36], rodilla: [0.25, 0, 1] },
      pD: { pie: [0.02, 0.05, -0.42], pieRot: [58, 0, 0], dedosPie: -58, rodilla: [0.1, -0.2, 1] },
      I: { mano: { ref: 'pecho', pos: [0.12, -0.43, 0.32], codo: [0.6, 0, -1] }, dedos: 0.5 },
      D: { mano: { ref: 'suelo', pos: [0.2, 0.04, 0.12], codo: [0.6, 0, -1] }, dedos: 1, giro: -20 },
    };
    const K1 = P(rodilla);
    const K2 = P(rodilla, { cabeza: [-4, 0, 0], cuello: [-2, 0, 0], torso: [18, 0, 0] });
    const medio = P({
      cadera: { pos: [0, -0.22, 0.02] }, torso: [16, 0, 0], cabeza: [-6, 0, 0],
      pI: { pie: [0.02, 0, 0.2], rodilla: [0.2, 0, 1] }, pD: { pie: [0.02, 0.02, -0.18], pieRot: [20, 0, 0], dedosPie: -20 },
      I: { mano: { ref: 'pecho', pos: [0.1, -0.45, 0.25], codo: [0.5, 0, -1] }, dedos: 0.8 },
      D: { mano: { ref: 'pecho', pos: [0.1, -0.48, 0.12], codo: [0.5, 0, -1] }, dedos: 0.8 },
    });
    const erguido = P({
      torso: [-9, 0, 0], cuello: [-4, 0, 0], cabeza: [-10, 0, 0],
      pI: { pie: [0.06, 0, 0] }, pD: { pie: [0.06, 0, 0] },
      I: { mano: { ref: 'pecho', pos: [0.13, -0.5, -0.04], codo: [0.6, 0, -1] }, dedos: 1, giro: -10 },
      D: { mano: { ref: 'pecho', pos: [0.13, -0.5, -0.04], codo: [0.6, 0, -1] }, dedos: 1, giro: -10 },
    });
    const puno = P(erguido, {
      D: { mano: { ref: 'pecho', pos: [0.08, 0.5, 0.12], codo: [0.8, -0.2, -0.2] }, giro: -60, dedos: 1 },
      cabeza: [-16, -6, 0],
    });
    G.superacion = {
      claves: [
        { t: 0, pose: P() },
        { t: 0.7, pose: K1, ease: 'sale' },
        { t: 1.9, pose: K1 },
        { t: 2.35, pose: K2 },
        { t: 3.0, pose: medio },
        { t: 3.5, pose: erguido, ease: 'sale' },
        { t: 3.85, pose: puno, ease: 'rebote' },
        { t: 4.8, pose: P(puno, { D: { mano: { pos: [0.08, 0.53, 0.14] } } }) },
        { t: 5.5, pose: P() },
      ],
      sonidos: [[0.62, 'golpe', 1], [3.05, 'aire', 0.7], [3.8, 'servo', 0.8]],
    };
  }

  /* ---- II · Cachetazos en el culo, como un loco ---- */
  {
    // De lado (tres cuartos de espaldas), la pelvis echada atrás para sacar culo; mira a cámara por encima del hombro
    const lado = { cadera: { pos: [0, -0.06, -0.02], rot: [26, 118, 0] }, torso: [-12, -26, 0], cuello: [-4, -30, 0], cabeza: [-8, -46, -6],
      pI: { pie: [0.1, 0, 0.08], pieRot: [0, 14, 0] }, pD: { pie: [0.1, 0, -0.04], pieRot: [0, 14, 0] } };
    // La mano en el culo (pega) o echada atrás para coger impulso (carga)
    const pega = (k = 0) => ({ hombro: [0, 0, 0], mano: { ref: 'pecho', pos: [-0.04, -0.5 - k, -0.1], codo: [0.7, 0.3, -1] }, orient: { dedos: [-0.1, -1, -0.1], palma: [-0.3, 0, 1] }, dedos: 0.08 });
    const carga = { hombro: [0, 0, 6], mano: { ref: 'pecho', pos: [0.17, -0.42, -0.28], codo: [0.8, 0.1, -1] }, orient: { dedos: [0.3, -0.8, -0.4], palma: [-0.3, -0.3, 1] }, dedos: 0.08 };
    const meneo = (z, s) => ({ cadera: { pos: [0, -0.06 - s, -0.02], rot: [26, 118, z] }, salto: s });
    const golpeD = (z = 6, s = 0) => P(lado, meneo(z, s), { D: pega(), I: carga, cabeza: [-12, -50, -10] });
    const golpeI = (z = -6, s = 0) => P(lado, meneo(z, s), { I: pega(0.02), D: carga, cabeza: [-4, -42, -2] });
    const claves = [
      { t: 0, pose: P() },
      { t: 0.45, pose: P(lado, { D: carga, I: carga }), ease: 'sale' },
    ];
    const sonidos = [];
    // Cada vez más rápido: «como un loco»
    let t = 0.72, paso = 0.3;
    for (let i = 0; i < 13; i++) {
      const der = i % 2 === 0;
      claves.push({ t, pose: der ? golpeD(6, i > 6 ? 0.03 : 0) : golpeI(-6, i > 6 ? 0.03 : 0), ease: 'entra' });
      sonidos.push([t, 'cachete', 0.85 + Math.min(i, 8) * 0.02]);
      paso = Math.max(0.17, paso * 0.9);
      t += paso;
    }
    // Final: salto y cachetazo doble con las dos manos
    const preDoble = P(lado, { D: carga, I: carga, salto: 0.12, cadera: { pos: [0, -0.02, -0.02], rot: [8, 118, 0] }, torso: [-10, -26, 0], cabeza: [-16, -48, -6] });
    const doble = P(lado, { D: pega(), I: pega(0.02), cadera: { pos: [0, -0.1, -0.03], rot: [24, 118, 0] }, torso: [-4, -26, 0], cabeza: [-14, -52, -10] });
    claves.push({ t: t + 0.12, pose: preDoble, ease: 'sale' });
    claves.push({ t: t + 0.36, pose: doble, ease: 'entra' });
    sonidos.push([t + 0.36, 'cachete', 1.25]);
    claves.push({ t: t + 1.0, pose: P(doble, { cabeza: [-22, -56, -14] }) });
    claves.push({ t: t + 1.75, pose: P() });
    G.cachetes = { claves, sonidos };
  }

  /* ---- III · Calma, calma ---- */
  {
    const arriba = (dz = 0) => ambos({ mano: { ref: 'pecho', pos: [0.06, -0.17, 0.38 + dz], codo: [0.45, -0.5, -1] }, orient: { dedos: [-0.15, -0.05, 1], palma: [0, -1, 0] }, dedos: 0 });
    const abajo = ambos({ mano: { ref: 'pecho', pos: [0.08, -0.27, 0.37], codo: [0.45, -0.5, -1] }, orient: { dedos: [-0.15, 0.15, 1], palma: [0, -1, 0.1] }, dedos: 0 });
    const U = P(arriba(), { cadera: { pos: [0, -0.03, 0] }, torso: [6, 0, 0], cabeza: [8, 0, 0] });
    const D = P(abajo, { cadera: { pos: [0, -0.085, 0] }, torso: [9, 0, 0], cabeza: [14, 0, 0], pI: { pie: [0.05, 0, 0] }, pD: { pie: [0.05, 0, 0] } });
    const U2 = P(U, { pI: { pie: [0.05, 0, 0] }, pD: { pie: [0.05, 0, 0] } });
    G.calma = {
      claves: [
        { t: 0, pose: P() },
        { t: 0.5, pose: U },
        { t: 0.85, pose: D, ease: 'sale' },
        { t: 1.2, pose: U2 },
        { t: 1.55, pose: D, ease: 'sale' },
        { t: 1.9, pose: U2 },
        { t: 2.3, pose: P(D, { cabeza: [20, 0, 0] }), ease: 'sale' },
        { t: 3.0, pose: P(D, { cabeza: [6, 0, 0] }) },
        { t: 3.7, pose: P() },
      ],
      sonidos: [[0.72, 'roce', 0.8], [1.42, 'roce', 0.8], [2.2, 'suspiro', 0.7]],
    };
  }

  /* ---- IV · Sacar músculo (doble bíceps) ---- */
  {
    const flex = (k = 0) => ambos({ hombro: [0, 0, 10], mano: { ref: 'pecho', pos: [0.2 - k, 0.23, 0.06], codo: [1, -0.45, -0.15] }, giro: -55, muneca: [0, 0, -30], dedos: 1 });
    const pies = { pI: { pie: [0.1, 0, 0], pieRot: [0, 14, 0] }, pD: { pie: [0.1, 0, 0], pieRot: [0, 14, 0] } };
    const prep = P(pies, { cadera: { pos: [0, -0.06, 0] }, torso: [8, 0, 0], cabeza: [10, 0, 0],
      I: { mano: { pos: [0.12, -0.42, 0.14] }, dedos: 1 }, D: { mano: { pos: [0.12, -0.42, 0.14] }, dedos: 1 } });
    const F = P(pies, flex(), { cadera: { pos: [0, -0.03, 0] }, torso: [-8, 0, 0], cabeza: [-6, 0, 0] });
    const Fi = P(F, flex(0.03), { torso: [-8, 12, 0], cabeza: [-4, 22, 0] });
    const Fd = P(F, flex(0.03), { torso: [-8, -12, 0], cabeza: [-4, -22, 0] });
    G.fuerza = {
      claves: [
        { t: 0, pose: P() },
        { t: 0.45, pose: prep },
        { t: 0.85, pose: F, ease: 'rebote' },
        { t: 1.45, pose: Fi }, { t: 2.05, pose: Fd },
        { t: 2.55, pose: F },
        { t: 3.0, pose: P(F, flex(0.04)) },
        { t: 3.7, pose: P() },
      ],
      sonidos: [[0.8, 'servo', 1], [1.45, 'servo', 0.5], [2.05, 'servo', 0.5]],
    };
  }

  /* ---- V · Saludo militar ---- */
  {
    const firmes = P({
      torso: [-5, 0, 0], cabeza: [-3, 0, 0],
      pI: { pie: [-0.06, 0, 0.01], pieRot: [0, 12, 0] }, pD: { pie: [-0.06, 0, 0.01], pieRot: [0, 12, 0] },
      I: { mano: { pos: [0.02, -0.55, 0.0], codo: [0.2, 0, -1] }, dedos: 0.05, muneca: [0, 0, 0] },
      D: { mano: { pos: [0.02, -0.55, 0.0], codo: [0.2, 0, -1] }, dedos: 0.05, muneca: [0, 0, 0] },
    });
    const saludo = P(firmes, {
      D: { hombro: [0, 0, 8], mano: { ref: 'cabeza', pos: [0.17, 0.06, 0.1], codo: [1, 0, 0.15] }, orient: { dedos: [-0.6, 0.45, 0.65], palma: [0.25, -1, 0] }, dedos: 0 },
      cabeza: [-5, 0, 0],
    });
    G.saludo = {
      claves: [
        { t: 0, pose: P() },
        { t: 0.4, pose: firmes, ease: 'sale' },
        { t: 0.8, pose: saludo, ease: 'sale' },
        { t: 2.3, pose: P(saludo, { cabeza: [-6, 0, 0] }) },
        { t: 2.6, pose: firmes, ease: 'sale' },
        { t: 3.1, pose: firmes },
        { t: 3.7, pose: P() },
      ],
      sonidos: [[0.38, 'clac', 1], [0.75, 'roce', 0.9], [2.55, 'roce', 0.7], [3.0, 'clac', 0.6]],
    };
  }

  /* ---- VI · «No os oigo»: mano a la oreja ---- */
  {
    const oreja = (inc = 0) => P({
      cadera: { pos: [0, -0.02, 0], rot: [0, -6, 0] },
      torso: [6 + inc, -10, 9 + inc], cuello: [0, -6, 4], cabeza: [4, -18, 14 + inc],
      D: { hombro: [0, 0, 6], mano: { ref: 'cabeza', pos: [0.13, 0.01, 0.03], codo: [1, 0.2, -0.1] }, orient: { dedos: [0, 1, 0.05], palma: [0, 0, 1] }, dedos: 0.35 },
      I: { mano: { ref: 'pecho', pos: [0.32, -0.32, 0.22], codo: [0.3, -1, -0.4] }, orient: { dedos: [1, 0.05, 0.4], palma: [0, 1, 0] }, dedos: 0.2 },
      pI: { pie: [0.06, 0, 0] }, pD: { pie: [0.06, 0, 0] },
    });
    const llama = P(oreja(3), { I: { dedos: 0.85, mano: { pos: [0.3, -0.29, 0.25] } } });
    G.oreja = {
      claves: [
        { t: 0, pose: P() },
        { t: 0.6, pose: oreja() },
        { t: 1.3, pose: oreja(4) },
        { t: 1.6, pose: llama }, { t: 1.9, pose: oreja(4) }, { t: 2.2, pose: llama }, { t: 2.5, pose: oreja(4) },
        { t: 3.2, pose: oreja(2) },
        { t: 3.9, pose: P() },
      ],
      sonidos: [[0.55, 'grada', 1]],
    };
  }

  /* ---- VII · Celebración: salto con giro y aterrizaje con los brazos abiertos ---- */
  {
    const espaldas = P({ cadera: { rot: [0, 180, 0] } });
    const agacha = P({
      cadera: { pos: [0, -0.2, 0], rot: [0, 180, 0] }, torso: [24, 0, 0], cabeza: [-6, 0, 0],
      pI: { pie: [0.04, 0, 0.02] }, pD: { pie: [0.04, 0, 0.02] },
      I: { mano: { pos: [0.12, -0.45, -0.28], codo: [0.2, 0, -1] }, dedos: 0.4 },
      D: { mano: { pos: [0.12, -0.45, -0.28], codo: [0.2, 0, -1] }, dedos: 0.4 },
    });
    const aire = giro => P({
      cadera: { rot: [0, giro, 0] }, torso: [-6, 0, 0], cabeza: [-10, 0, 0],
      pI: { pie: [0.03, 0.12, -0.05], rodilla: [0.1, 0, 1] }, pD: { pie: [0.03, 0.12, -0.05], rodilla: [0.1, 0, 1] },
      I: { mano: { pos: [0.3, 0.2, 0.1], codo: [0.4, -1, -0.3] }, dedos: 0.2 },
      D: { mano: { pos: [0.3, 0.2, 0.1], codo: [0.4, -1, -0.3] }, dedos: 0.2 },
    });
    const brazosAbajo = ambos({ mano: { ref: 'pecho', pos: [0.38, -0.4, -0.06], codo: [0.3, 0, -1] }, orient: { dedos: [0.7, -0.65, -0.1], palma: [0.2, -0.2, 1] }, dedos: 0.1 });
    const piernasAbiertas = { pI: { pie: [0.2, 0, 0.02], pieRot: [0, 18, 0] }, pD: { pie: [0.2, 0, 0.02], pieRot: [0, 18, 0] } };
    const aterriza = P(brazosAbajo, piernasAbiertas, { cadera: { pos: [0, -0.17, 0], rot: [0, 360, 0] }, torso: [6, 0, 0], cabeza: [-4, 0, 0] });
    const siu = P(brazosAbajo, piernasAbiertas, { cadera: { pos: [0, -0.07, 0], rot: [0, 360, 0] }, torso: [-14, 0, 0], cuello: [-6, 0, 0], cabeza: [-16, 0, 0],
      I: { mano: { pos: [0.42, -0.36, -0.1] } }, D: { mano: { pos: [0.42, -0.36, -0.1] } } });
    G.siu = {
      claves: [
        { t: 0, pose: P() },
        { t: 0.55, pose: P(espaldas, { salto: 0.08 }) },
        { t: 0.7, pose: espaldas },
        { t: 1.05, pose: agacha },
        { t: 1.25, pose: P(aire(200), { salto: 0.2 }), ease: 'sale' },
        { t: 1.5, pose: P(aire(290), { salto: 0.42 }), ease: 'sale' },
        { t: 1.78, pose: P(aire(350), { salto: 0.18 }), ease: 'entra' },
        { t: 1.9, pose: aterriza, ease: 'entra' },
        { t: 2.25, pose: siu, ease: 'sale' },
        { t: 3.6, pose: P(siu, { torso: [-16, 0, 0], cabeza: [-20, 0, 0] }) },
        { t: 4.5, pose: P({ cadera: { rot: [0, 360, 0] } }) },
      ],
      sonidos: [[1.12, 'aire', 1], [1.88, 'aterriza', 1], [2.3, 'grada', 1.2]],
    };
  }

  /* ---- VIII · Dos cortes de manga ---- */
  {
    // Brazo que "corta": codo delante, antebrazo arriba y puño cerrado
    const corte = { hombro: [0, 0, 4], mano: { ref: 'pecho', pos: [0.1, 0.18, 0.33], codo: [0.25, -1, 0.2] }, giro: -80, muneca: [0, 0, -12], dedos: 1 };
    const preCorte = { mano: { ref: 'pecho', pos: [0.1, -0.2, 0.36], codo: [0.25, -1, 0.2] }, giro: -80, dedos: 1 };
    // Mano que golpea el brazo contrario por dentro del codo
    const golpe = { mano: { ref: 'codo', pos: [0.075, 0.05, 0.01], codo: [0.6, -0.4, -1] }, orient: { dedos: [-0.85, 0, 0.5], palma: [0, -1, 0] }, dedos: 0 };
    const preGolpe = { mano: { ref: 'pecho', pos: [0.22, -0.12, 0.16], codo: [0.6, -0.4, -1] }, orient: { dedos: [-0.5, 0.2, 0.8], palma: [0, -1, 0] }, dedos: 0 };
    const base = { cadera: { pos: [0, -0.04, 0] }, pI: { pie: [0.07, 0, 0.02] }, pD: { pie: [0.07, 0, -0.03] }, torso: [8, 0, 0] };
    const D1a = P(base, { D: preCorte, I: preGolpe, torso: [4, 10, 0] });
    const D1 = P(base, { D: corte, I: golpe, torso: [10, -14, 0], cabeza: [-10, 12, 0] });
    const D1b = P(D1, { D: { mano: { pos: [0.1, 0.24, 0.31] } } });
    const I1a = P(base, { I: preCorte, D: preGolpe, torso: [4, -10, 0] });
    const I1 = P(base, { I: corte, D: golpe, torso: [10, 14, 0], cabeza: [-10, -12, 0] });
    const I1b = P(I1, { I: { mano: { pos: [0.1, 0.24, 0.31] } } });
    G.cortes = {
      claves: [
        { t: 0, pose: P() },
        { t: 0.45, pose: D1a },
        { t: 0.68, pose: D1, ease: 'rebote' },
        { t: 1.0, pose: D1b }, { t: 1.25, pose: D1 }, { t: 1.5, pose: D1b },
        { t: 1.95, pose: I1a },
        { t: 2.18, pose: I1, ease: 'rebote' },
        { t: 2.5, pose: I1b }, { t: 2.75, pose: I1 }, { t: 3.0, pose: I1b },
        { t: 3.7, pose: P() },
      ],
      sonidos: [[0.36, 'aire', 0.5], [0.68, 'palmada', 1], [1.86, 'aire', 0.5], [2.18, 'palmada', 1]],
    };
  }

  /* ---- VIII · Guitarra imaginaria: riff, solo, molinillo y acorde final ---- */
  {
    // Postura de rockero: piernas abiertas, rodillas dobladas
    const rock = { cadera: { pos: [0, -0.09, 0], rot: [0, 12, 0] }, pI: { pie: [0.15, 0, 0.06], pieRot: [0, 20, 0] }, pD: { pie: [0.15, 0, -0.04], pieRot: [0, 24, 0] } };
    // Mano izquierda en el mástil (a su izquierda, por delante); los dedos «pisan» cuerdas
    const mastil = (x = 0.3, dedos = [0.3, 0.6, 0.5, 0.65, 0.7]) => ({ hombro: [0, 0, 6], mano: { ref: 'pecho', pos: [x, -0.14, 0.3], codo: [0.5, -1, -0.5] }, orient: { dedos: [0.35, 0.55, 0.4], palma: [-0.3, -0.2, -1] }, dedos });
    // Mano derecha rasgueando sobre la barriga (y: arriba o abajo del rasgueo)
    const pua = (y = 0) => ({ mano: { ref: 'pecho', pos: [-0.04, -0.4 + y, 0.24], codo: [0.6, -0.2, -1] }, orient: { dedos: [-0.6, -0.5, 0.5], palma: [0.2, 0, -1] }, dedos: [0.9, 0.95, 0.95, 0.95, 0.95] });
    const DEDOS_B = [0.3, 0.75, 0.35, 0.8, 0.5];
    const R = (y, cab, dedos, extra = {}) => P(rock, { I: mastil(0.3, dedos), D: pua(y), torso: [10, 8, 0], cuello: [6, 0, 0], cabeza: [cab, 6, 0] }, extra);
    const arriba = (cab, d) => R(0.1, cab, d), abajo = (cab, d) => R(-0.05, cab, d);
    // Solo: echado hacia atrás, la mano sube por el mástil y rasgueo pequeñito
    const solo = (y, dedos, x = 0.22) => P(rock, { I: mastil(x, dedos), D: pua(y), torso: [-14, 10, 0], cuello: [-8, 0, 0], cabeza: [-18, 10, -6], cadera: { pos: [0, -0.06, -0.02] } });
    // Molinillo: el brazo derecho arriba del todo y baja de golpe al acorde final
    const molino = P(rock, { I: mastil(0.3), D: { hombro: [0, 0, 18], mano: { ref: 'pecho', pos: [0.06, 0.58, 0.12], codo: [1, 0, -0.3] }, orient: null, giro: -60, dedos: 0.95 }, torso: [-10, 10, 0], cabeza: [-20, 8, 0], salto: 0.1 });
    const finalP = P(rock, { I: mastil(0.32), D: pua(-0.16), cadera: { pos: [0, -0.16, 0], rot: [0, 12, 0] }, torso: [22, 8, 0], cuello: [8, 0, 0], cabeza: [26, 4, 0] });
    const golpes = [], sonidos = [];
    // Riff: Mi Mi Sol La · Mi Mi Re Mi (corcheas con la cabeza marcando el ritmo)
    const riff = ['E', 'E', 'G', 'A', 'E', 'E', 'D', 'E'];
    let t = 0.75;
    riff.forEach((a, i) => {
      const cab = i % 2 ? 4 : 22;   // cabeceo: abajo en cada tiempo
      golpes.push({ t: t - 0.12, pose: arriba(cab - 10, i % 2 ? DEDOS_B : undefined) });
      golpes.push({ t, pose: abajo(cab, i % 2 ? DEDOS_B : undefined), ease: 'sale' });
      sonidos.push([t, (i === 1 || i === 5 ? 'muteo:' : 'acorde:') + a, 1]);
      t += 0.24;
    });
    // Solo: notas rápidas subiendo
    const notas = [0, 1, 2, 3, 2, 3, 4, 5, 6];
    t = 2.85;
    notas.forEach((n, i) => {
      golpes.push({ t, pose: solo(i % 2 ? 0.02 : -0.03, i % 2 ? DEDOS_B : [0.3, 0.4, 0.8, 0.5, 0.7], 0.27 - i * 0.012) });
      sonidos.push([t, 'nota:' + n, 0.9]);
      t += 0.14;
    });
    G.guitarra = {
      claves: [
        { t: 0, pose: P() },
        { t: 0.55, pose: arriba(0) },
        ...golpes,
        { t: 4.4, pose: molino, ease: 'sale' },
        { t: 4.72, pose: finalP, ease: 'entra' },
        { t: 6.0, pose: P(finalP, { cabeza: [18, 4, 0], torso: [18, 8, 0] }) },
        { t: 6.9, pose: P() },
      ],
      sonidos: [...sonidos, [4.72, 'final:E', 1.1]],
    };
  }

  /* ---- Salida (cerrar sesión): mira la plataforma abrirse, asiente, salta y cae por el hueco ----
   * La compuerta de la plataforma la dibuja holograma.js con los mismos tiempos. */
  {
    const pies = { pI: { pie: [0.04, 0, 0] }, pD: { pie: [0.04, 0, 0] } };
    const firme = P(pies, { torso: [-3, 0, 0], cabeza: [-2, 0, 0] });
    const mira = P(pies, { torso: [5, 0, 0], cuello: [8, 0, 0], cabeza: [24, 0, 0] });
    const decide = P(pies, { torso: [-6, 0, 0], cabeza: [-6, 0, 0], I: { dedos: 1 }, D: { dedos: 1 } });
    const asiente = P(decide, { cabeza: [10, 0, 0] });
    // Coge impulso: se agacha con los brazos atrás
    const carga = P({
      cadera: { pos: [0, -0.24, 0.02] }, torso: [22, 0, 0], cuello: [-4, 0, 0], cabeza: [-10, 0, 0],
      pI: { pie: [0.05, 0, 0.02] }, pD: { pie: [0.05, 0, 0.02] },
      I: { mano: { pos: [0.12, -0.42, -0.3], codo: [0.2, 0, -1] }, dedos: 0.7 },
      D: { mano: { pos: [0.12, -0.42, -0.3], codo: [0.2, 0, -1] }, dedos: 0.7 },
    });
    // En el aire: cuerpo estirado, brazos arriba y puntas de los pies hacia abajo (como un salto al agua de pie)
    const vuelo = salto => P(ambos({ mano: { ref: 'pecho', pos: [0.05, 0.6, 0.05], codo: [1, 0, -0.2] }, dedos: 0.15 }), {
      salto, torso: [-4, 0, 0], cabeza: [-8, 0, 0],
      pI: { pie: [0.02, 0, 0], pieRot: [40, 0, 0] }, pD: { pie: [0.02, 0, 0], pieRot: [40, 0, 0] },
    });
    G.salida = {
      claves: [
        { t: 0, pose: P() },
        { t: 0.5, pose: firme },
        { t: 1.0, pose: mira },
        { t: 1.6, pose: mira },
        { t: 2.0, pose: decide },
        { t: 2.3, pose: asiente }, { t: 2.55, pose: decide },
        { t: 2.95, pose: carga, ease: 'sale' },
        { t: 3.2, pose: vuelo(0.32), ease: 'sale' },
        { t: 3.42, pose: vuelo(0.5), ease: 'sale' },
        { t: 3.72, pose: vuelo(0), ease: 'entra' },
        { t: 4.05, pose: vuelo(-2.8), ease: 'lineal' },
        { t: 4.3, pose: vuelo(-2.8) },
      ],
      sonidos: [[2.8, 'roce', 0.8], [3.15, 'aire', 1], [3.75, 'aire', 0.8]],
    };
  }

  /* ---- Llegada (iniciar sesión): sube levitando por el hueco, flota y se posa en la plataforma ---- */
  {
    const levita = (salto, abre = 0) => P({
      salto, torso: [-4, 0, 0], cabeza: [-7, 0, 0],
      I: { mano: { pos: [0.2 + abre, -0.44, 0.06], codo: [0.6, 0, -1] }, dedos: 0.2 },
      D: { mano: { pos: [0.2 + abre, -0.44, 0.06], codo: [0.6, 0, -1] }, dedos: 0.2 },
      pI: { pie: [0.01, 0, 0], pieRot: [34, 0, 0] }, pD: { pie: [0.01, 0, 0], pieRot: [34, 0, 0] },
    });
    const posa = P({ cadera: { pos: [0, -0.12, 0] }, torso: [7, 0, 0], cabeza: [-2, 0, 0], pI: { pie: [0.04, 0, 0] }, pD: { pie: [0.04, 0, 0] },
      I: { mano: { pos: [0.1, -0.5, 0.04] }, dedos: 0.6 }, D: { mano: { pos: [0.1, -0.5, 0.04] }, dedos: 0.6 } });
    G.llegada = {
      claves: [
        { t: 0, pose: levita(-2.7) },
        { t: 1.6, pose: levita(0.38, 0.04), ease: 'sale' },
        { t: 2.1, pose: levita(0.43, 0.05) },
        { t: 2.6, pose: levita(0.37, 0.05) },
        { t: 3.25, pose: P(levita(0.0, 0.02), { pI: { pieRot: [0, 6, 0] }, pD: { pieRot: [0, 6, 0] } }), ease: 'suave' },
        { t: 3.55, pose: posa, ease: 'sale' },
        { t: 4.25, pose: P() },
      ],
      sonidos: [[0.15, 'aire', 0.7], [3.2, 'aterriza', 0.55]],
    };
  }

  /* ==================================================================
   * 4. INTERPOLACIÓN
   * ================================================================== */
  const FACILIDAD = {
    suave: u => u * u * u * (u * (u * 6 - 15) + 10),
    sale: u => 1 - (1 - u) ** 3,
    entra: u => u * u * u,
    lineal: u => u,
    rebote: u => { const c = 1.9; return 1 + (c + 1) * (u - 1) ** 3 + c * (u - 1) ** 2; },
  };

  function interpolar(a, b, e) {
    if (a == null && b == null) return null;
    if (a == null || b == null) return { mezclaO: [a, b, e] };
    if (typeof a === 'number') return a + (b - a) * e;
    if (Array.isArray(a)) return a.map((v, i) => v + (b[i] - v) * e);
    if (esObjeto(a)) {
      if (a.ref !== undefined) return { mezcla: [a, b, e] };
      const r = {};
      for (const k in a) r[k] = interpolar(a[k], b[k], e);
      return r;
    }
    return e < 0.5 ? a : b;
  }

  function normalizar(p) {
    for (const lado of ['I', 'D']) {
      const d = p[lado].dedos;
      if (typeof d === 'number') p[lado] = { ...p[lado], dedos: [d, d, d, d, d] };
    }
    return p;
  }

  /* ==================================================================
   * 5. SOLUCIONADOR DEL ESQUELETO
   * ================================================================== */
  function crearSolucionador(modelo) {
    const T = THREE, RAD = Math.PI / 180;
    const huesos = {}, padre = {}, off = {};
    modelo.traverse(o => { if (o.isBone) huesos[o.name.replace(/^mixamorig:?/, '')] = o; });
    for (const n in huesos) {
      const b = huesos[n];
      padre[n] = b.parent && b.parent.isBone ? b.parent.name.replace(/^mixamorig:?/, '') : null;
      off[n] = b.position.clone().multiplyScalar(0.01);   // el armazón está a escala 0.01 (cm → m)
    }
    const nombres = Object.keys(huesos);
    const lq = {}, wq = {}, wp = {};
    const caderaReposo = off.Hips.clone();
    const tmpQ = new T.Quaternion(), tmpE = new T.Euler(), tmpM = new T.Matrix4();
    const v = () => new T.Vector3();

    const euler = (r, s = 1) => new T.Quaternion().setFromEuler(tmpE.set(r[0] * RAD, r[1] * RAD * s, r[2] * RAD * s, 'YXZ'));
    const espejo = (p, s) => new T.Vector3(p[0] * s, p[1], p[2]);

    function poner(n, q) {
      const p = padre[n];
      lq[n] = q.clone();
      wq[n] = wq[p].clone().multiply(q);
      wp[n] = off[n].clone().applyQuaternion(wq[p]).add(wp[p]);
    }
    function ponerMundo(n, q) {
      const p = padre[n];
      lq[n] = wq[p].clone().invert().multiply(q);
      wq[n] = q.clone();
      wp[n] = off[n].clone().applyQuaternion(wq[p]).add(wp[p]);
    }
    // Corrección por si el hueso hijo no está exactamente en el eje supuesto
    const correccion = {};
    function corr(n, hijo, eje) {
      if (!correccion[n]) correccion[n] = new T.Quaternion().setFromUnitVectors(off[hijo].clone().normalize(), eje);
      return correccion[n];
    }

    // Dos huesos: devuelve dirección del primero y del segundo
    function ik(A, Tg, L1, L2, polo) {
      const d = Tg.clone().sub(A);
      let dist = d.length();
      const dir = dist > 1e-6 ? d.divideScalar(dist) : new T.Vector3(0, -1, 0);
      dist = Math.min(Math.max(dist, Math.abs(L1 - L2) + 1e-3), L1 + L2 - 1e-4);
      const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
      const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
      const pp = polo.clone().sub(dir.clone().multiplyScalar(polo.dot(dir)));
      if (pp.lengthSq() < 1e-8) pp.set(0, 0, -1).sub(dir.clone().multiplyScalar(-dir.z));
      pp.normalize();
      const E = A.clone().addScaledVector(dir, a).addScaledVector(pp, h);
      const Tc = A.clone().addScaledVector(dir, dist);
      const d1 = E.clone().sub(A).normalize(), d2 = Tc.sub(E).normalize();
      // Hacia dónde se dobla el segundo hueso respecto al primero
      const dobla = d2.clone().sub(d1.clone().multiplyScalar(d2.dot(d1)));
      if (dobla.lengthSq() < 1e-8) dobla.copy(pp).negate().sub(d1.clone().multiplyScalar(-pp.dot(d1)));
      dobla.normalize();
      return { d1, d2, dobla };
    }
    const base = (X, Y, Z) => new T.Quaternion().setFromRotationMatrix(tmpM.makeBasis(X, Y, Z));

    function objetivo(lado, m) {
      if (m.mezcla) {
        const [a, b, e] = m.mezcla;
        return objetivo(lado, a).lerp(objetivo(lado, b), e);
      }
      const s = lado === 'Left' ? 1 : -1, otro = lado === 'Left' ? 'Right' : 'Left';
      const o = espejo(m.pos, s);
      switch (m.ref) {
        case 'cabeza': return o.applyQuaternion(wq.Head).add(wp.Head);
        case 'codo': return o.applyQuaternion(wq.Spine2).add(wp[otro + 'ForeArm']);
        case 'suelo': return o.applyQuaternion(guinada).add(new T.Vector3(wp.Hips.x, 0, wp.Hips.z));
        default: return o.applyQuaternion(wq.Spine2).add(wp[lado + 'Arm']);
      }
    }
    const polo = (lado, m) => {
      if (m.mezcla) { const [a, b, e] = m.mezcla; return polo(lado, a).lerp(polo(lado, b), e); }
      return espejo(m.codo, lado === 'Left' ? 1 : -1).applyQuaternion(wq.Spine2).normalize();
    };

    // Orientación de la mano: hacia dónde apuntan los dedos y hacia dónde mira la palma
    // (en el marco del pecho, con x "hacia fuera")
    function orientMano(o, s) {
      const X = espejo(o.dedos, s).applyQuaternion(wq.Spine2).normalize();
      const Yp = espejo(o.palma, s).applyQuaternion(wq.Spine2).negate();
      const Y = Yp.sub(X.clone().multiplyScalar(Yp.dot(X))).normalize();
      const Xs = X.clone().multiplyScalar(s);
      // La mano izquierda tiene los dedos en +X local; la derecha en −X
      return base(Xs, Y, Xs.clone().cross(Y));
    }

    const DEDOS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'];
    const CURVA = [78, 100, 68];
    function brazo(lado, b) {
      const s = lado === 'Left' ? 1 : -1, L = lado;
      poner(L + 'Shoulder', euler(b.hombro, s));
      const A = off[L + 'Arm'].clone().applyQuaternion(wq[L + 'Shoulder']).add(wp[L + 'Shoulder']);
      wp[L + 'Arm'] = A;   // (objetivo() la usa como origen del brazo)
      const r = ik(A, objetivo(L, b.mano), off[L + 'ForeArm'].length(), off[L + 'Hand'].length(), polo(L, b.mano));
      const ejeX = new T.Vector3(s, 0, 0);
      const X1 = r.d1.clone().multiplyScalar(s), Z1 = r.dobla, Y1 = Z1.clone().cross(X1);
      ponerMundo(L + 'Arm', base(X1, Y1, Z1).multiply(corr(L + 'Arm', L + 'ForeArm', ejeX)));
      const X2 = r.d2.clone().multiplyScalar(s), Z2 = X2.clone().cross(Y1);
      const qAnte = base(X2, Y1, Z2).multiply(corr(L + 'ForeArm', L + 'Hand', ejeX));
      // Orientación de la mano: la pedida (orient) o la que sale de girar el antebrazo (giro)
      const porGiro = () => qAnte.clone().multiply(tmpQ.setFromAxisAngle(ejeX, b.giro * RAD * s));
      const deOrient = o => (o ? orientMano(o, s) : porGiro());
      let qMano;
      if (b.orient && b.orient.mezclaO) {
        const [oa, ob, e] = b.orient.mezclaO;
        qMano = deOrient(oa).slerp(deOrient(ob), e);
      } else qMano = deOrient(b.orient);
      // El giro sobre el eje del antebrazo se reparte a medias entre antebrazo y muñeca
      // (así la malla no se retuerce en un solo punto)
      const rel = qAnte.clone().invert().multiply(qMano);
      const giro = new T.Quaternion(rel.x, 0, 0, rel.w).normalize();
      qAnte.multiply(new T.Quaternion().slerp(giro, 0.5));
      ponerMundo(L + 'ForeArm', qAnte);
      ponerMundo(L + 'Hand', qMano.multiply(euler(b.muneca, s)));
      // Dedos: se cierran hacia la palma
      DEDOS.forEach((d, k) => {
        const c = b.dedos[k];
        if (d === 'Thumb') {
          if (huesos[L + 'HandThumb1']) {
            poner(L + 'HandThumb1', euler([38 * c, 28 * c, -6 * c], s));
            poner(L + 'HandThumb2', euler([0, 12 * c, -26 * c], s));
            poner(L + 'HandThumb3', euler([0, 0, -34 * c], s));
          }
          return;
        }
        for (let i = 1; i <= 3; i++) if (huesos[`${L}Hand${d}${i}`]) poner(`${L}Hand${d}${i}`, euler([0, 0, -CURVA[i - 1] * c], s));
      });
    }

    let guinada = new T.Quaternion();
    function pierna(lado, p) {
      const s = lado === 'Left' ? 1 : -1, L = lado;
      const A = off[L + 'UpLeg'].clone().applyQuaternion(wq.Hips).add(wp.Hips);
      wp[L + 'UpLeg'] = A;
      // Tobillo: su sitio en reposo (bajo la cadera) + el desplazamiento pedido, girado con el cuerpo
      const rel = new T.Vector3(off[L + 'UpLeg'].x + p.pie[0] * s, 0.084 + p.pie[1], -0.022 - caderaReposo.z + p.pie[2]);
      const Tg = rel.applyQuaternion(guinada).add(new T.Vector3(wp.Hips.x, 0, wp.Hips.z));
      const r = ik(A, Tg, off[L + 'Leg'].length(), off[L + 'Foot'].length(), espejo(p.rodilla, s).applyQuaternion(guinada).normalize());
      const abajo = new T.Vector3(0, -1, 0);
      const Y1 = r.d1.clone().negate(), Z1 = r.dobla.clone().negate(), X1 = Y1.clone().cross(Z1);
      ponerMundo(L + 'UpLeg', base(X1, Y1, Z1).multiply(corr(L + 'UpLeg', L + 'Leg', abajo)));
      const Y2 = r.d2.clone().negate(), Z2 = X1.clone().cross(Y2);
      ponerMundo(L + 'Leg', base(X1, Y2, Z2).multiply(corr(L + 'Leg', L + 'Foot', abajo)));
      ponerMundo(L + 'Foot', guinada.clone().multiply(euler(p.pieRot, s)));
      poner(L + 'ToeBase', euler([p.dedosPie, 0, 0], s));
      if (huesos[L + 'Toe_End']) poner(L + 'Toe_End', new T.Quaternion());
    }

    // Punto más bajo del cuerpo (pies, talones, rodillas) para apoyarlo en el suelo
    function puntoMasBajo() {
      let m = 1e9;
      for (const L of ['Left', 'Right']) {
        if (wp[L + 'Toe_End']) m = Math.min(m, wp[L + 'Toe_End'].y);
        m = Math.min(m, wp[L + 'ToeBase'].y);
        const talon = new T.Vector3(0, -0.084, -0.04).applyQuaternion(wq[L + 'Foot']).add(wp[L + 'Foot']);
        m = Math.min(m, talon.y);
        m = Math.min(m, wp[L + 'Leg'].y - 0.05);
      }
      return m;
    }

    function resolver(pose, t) {
      for (const n of nombres) { lq[n] = null; }
      const rc = pose.cadera.rot;
      guinada = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), rc[1] * RAD);
      wq.Hips = euler(rc);
      lq.Hips = wq.Hips.clone();
      wp.Hips = caderaReposo.clone().add(new T.Vector3(...pose.cadera.pos).applyQuaternion(guinada));
      // Respiración: un leve vaivén del pecho
      const resp = Math.sin(t * Math.PI * 2 / 3.2) * 0.9;
      const tr = pose.torso;
      poner('Spine', euler([tr[0] * 0.3 + resp * 0.3, tr[1] * 0.3, tr[2] * 0.3]));
      poner('Spine1', euler([tr[0] * 0.35 + resp * 0.3, tr[1] * 0.35, tr[2] * 0.35]));
      poner('Spine2', euler([tr[0] * 0.35 - resp * 0.2, tr[1] * 0.35, tr[2] * 0.35]));
      poner('Neck', euler(pose.cuello));
      poner('Head', euler(pose.cabeza));
      for (const n of ['HeadTop_End', 'LeftEye', 'RightEye']) if (huesos[n]) poner(n, new T.Quaternion());
      // El brazo que golpea el codo del otro se resuelve después
      const refI = (pose.I.mano.mezcla ? pose.I.mano.mezcla.slice(0, 2) : [pose.I.mano]).some(m => m.ref === 'codo');
      if (refI) { brazo('Right', pose.D); brazo('Left', pose.I); } else { brazo('Left', pose.I); brazo('Right', pose.D); }
      pierna('Left', pose.pI);
      pierna('Right', pose.pD);
      // Apoyar en el suelo (+ salto)
      const dy = -puntoMasBajo() + pose.salto;
      wp.Hips.y += dy;
      for (const n of nombres) if (!lq[n]) lq[n] = new T.Quaternion();
      return { lq, cadera: wp.Hips.clone().divideScalar(0.01) };
    }

    return { resolver, nombres, huesos };
  }

  /* ==================================================================
   * 6. CREAR LOS CLIPS
   * ================================================================== */
  function crear(modelo) {
    const T = THREE;
    const sol = crearSolucionador(modelo);
    const FPS = 30;
    const res = {};
    for (const g of [...LISTA, ...ESPECIALES]) {
      const def = G[g.id];
      const claves = def.claves.map(k => ({ t: k.t, ease: k.ease || 'suave', pose: normalizar(mezclar(NEUTRA, k.pose)) }));
      const dur = claves[claves.length - 1].t;
      const n = Math.round(dur * FPS) + 1;
      const tiempos = new Float32Array(n);
      const rot = {}; sol.nombres.forEach(nm => { rot[nm] = new Float32Array(n * 4); });
      const pos = new Float32Array(n * 3);
      let j = 0;
      for (let i = 0; i < n; i++) {
        const t = Math.min(i / FPS, dur);
        tiempos[i] = t;
        while (j < claves.length - 2 && t > claves[j + 1].t) j++;
        const a = claves[j], b = claves[j + 1];
        const u = Math.min(1, Math.max(0, (t - a.t) / Math.max(1e-6, b.t - a.t)));
        const pose = interpolar(a.pose, b.pose, FACILIDAD[b.ease](u));
        const r = sol.resolver(pose, t);
        for (const nm of sol.nombres) r.lq[nm].toArray(rot[nm], i * 4);
        r.cadera.toArray(pos, i * 3);
      }
      // Evitar saltos de signo entre cuaterniones seguidos (giros de más de 180°)
      for (const nm of sol.nombres) {
        const q = rot[nm];
        for (let i = 1; i < n; i++) {
          const d = q[i * 4] * q[i * 4 - 4] + q[i * 4 + 1] * q[i * 4 - 3] + q[i * 4 + 2] * q[i * 4 - 2] + q[i * 4 + 3] * q[i * 4 - 1];
          if (d < 0) for (let c = 0; c < 4; c++) q[i * 4 + c] *= -1;
        }
      }
      const pistas = sol.nombres.map(nm => new T.QuaternionKeyframeTrack(`${sol.huesos[nm].name}.quaternion`, tiempos, rot[nm]));
      pistas.push(new T.VectorKeyframeTrack(`${sol.huesos.Hips.name}.position`, tiempos, pos));
      res[g.id] = { clip: new T.AnimationClip('gesto_' + g.id, dur, pistas), sonidos: def.sonidos || [] };
    }
    return res;
  }

  window.Gestos = { LISTA, icono, crear, sonidos: id => (G[id] ? G[id].sonidos : []) };
})();
