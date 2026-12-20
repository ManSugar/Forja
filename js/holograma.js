/* holograma.js · El personaje 3D del centro de la página.
 *
 * Cómo está hecho:
 *  - Cuerpo: esculpido en cuerpo.js (hombre o mujer, con una cabeza-máscara sin rasgos) y pegado
 *    al esqueleto animado del maniquí Xbot (de los ejemplos de three.js), que aporta el movimiento.
 *  - Traje: material sólido (grafito mate) con líneas de luz que se encienden etapa a etapa.
 *    El color de la luz va del naranja (etapa I) al blanco (etapa VIII, color elegible).
 *  - Armadura: el mismo cuerpo, hinchado un poco hacia fuera. El shader recorta cada placa por
 *    zonas y le pone metal negro, paneles plateados, juntas, biseles y ranuras de luz.
 *  - Escena: la imagen del gimnasio (assets/img/fondo-gimnasio.jpg) va de fondo, detrás del lienzo 3D
 *    transparente. La cámara se encuadra para que el personaje quede de pie sobre la plataforma
 *    circular de la imagen, con una sombra suave. Encima: focos de estudio, polvo en el aire,
 *    resplandor (bloom) y un acabado de cine (tono, viñeta y grano) solo sobre el personaje.
 *  - Evolución (evolucion.js): al cambiar de etapa hay una transformación en directo: un frente
 *    de luz recorre el cuerpo y, a su paso, se sueldan (o se desprenden) las piezas, con sonido.
 *
 * API pública (objeto global `Holograma`):
 *   Holograma.iniciar(canvas, contenedor, { alCargar, alError, alTransformar }) → true si hay 3D
 *   Holograma.actualizarPerfil(perfil, hexColorFormaFinal)
 *   Holograma.actualizarNivel(nivel, silencioso)
 *   Holograma.previsualizar(etapa | null)    enseña otra etapa (null = volver a la real)
 *   Holograma.gesto(id)                      el personaje hace un gesto (ver gestos.js)
 *   Holograma.salir()   → Promise           se abre la plataforma, salta y cae por ella; luego sale por
 *                                            otra compuerta al otro lado de la cristalera y corre 2 s (cerrar sesión)
 *   Holograma.llegar()  → Promise           se abre la plataforma y sube levitando (iniciar sesión)
 *   Holograma.ponerDentro() / ponerFuera()   está (o no) en el gimnasio, al momento
 */
(function () {
  'use strict';

  const SIN_3D = { iniciar: () => false, actualizarPerfil() {}, actualizarNivel() {}, previsualizar() {}, gesto: () => false, _fijar() {},
    salir: () => Promise.resolve(), llegar: () => Promise.resolve(), ponerDentro() {}, ponerFuera() {} };
  if (!window.THREE || !THREE.GLTFLoader) { window.Holograma = SIN_3D; return; }

  const MODELO_URLS = [
    'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r147/examples/models/gltf/Xbot.glb',
    'https://raw.githubusercontent.com/mrdoob/three.js/r147/examples/models/gltf/Xbot.glb',
  ];

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  // Color en sRGB (#rrggbb) → valores lineales (la escena trabaja en lineal y se corrige al final)
  const lineal = hex => new THREE.Color(hex).convertSRGBToLinear();

  /* ==================================================================
   * 1. ETAPAS
   * ================================================================== */
  // Color de las líneas de luz en cada etapa: naranja → ámbar → amarillo → blanco
  const colorFinal = lineal('#f2f8ff');      // color de las luces que elige el usuario (en todas las etapas)

  // Aspecto de cada etapa (como la lámina de referencia, LVL 2 … LVL 8):
  //  I Chatarra   el traje del II, pero débil y demacrado: más delgado, encorvado, gastado, luces que fallan
  //  II Renacer   traje negro liso con líneas de luz y ojos (LVL 2)
  //  III Forjado  armadura fina: peto, abdomen, hombreras, brazos, guanteletes, muslos, rodillas, espinillas, botas (LVL 3)
  //  IV Vanguardia casco, cuello, cinturón, pelvis, codos y núcleo hexagonal de luz en el pecho (LVL 4)
  //  V Ignición   armadura más gruesa, ranuras de luz encendidas y bolsas en el cinturón (LVL 5)
  //  VI Coloso    más volumen, luces circulares en los hombros, bordes de las placas iluminados (LVL 6)
  //  VII Centinela aletas de luz en hombros y casco (LVL 7)
  //  VIII Omega   pinchos grandes en los hombros, cresta en el casco, cuchillas en los antebrazos y aura (LVL 8)
  //
  // Piezas de armadura (las zonas están en GLSL_ZONAS) y en qué etapa aparece cada una
  //  0 antebrazos  1 espinilleras  2 guanteletes  3 botas  4 hombreras  5 cinturón  6 peto
  //  7 brazos  8 muslos  9 abdomen  10 pelvis  11 rodillas  12 codos  13 cuello  14 casco
  const PIEZA_DESDE = [2, 2, 2, 2, 2, 3, 2, 2, 2, 2, 3, 2, 3, 3, 3];
  // Grosor de la armadura en cada etapa (se multiplica por el de cada zona): de placas finas a voluminosa
  const GROSOR = [1, 1, 0.75, 0.95, 1.12, 1.3, 1.5, 1.7];
  // Delgadez del cuerpo (metros que se hunde el traje): solo la etapa I, débil y demacrada
  const FLACO = [0.0085, 0, 0, 0, 0, 0, 0, 0];
  const PIEZA_ALTURA = [1.44, 0.3, 1.44, 0.06, 1.46, 0.98, 1.34, 1.44, 0.7, 1.08, 0.9, 0.52, 1.44, 1.56, 1.72];

  // Ajustes generales de cada etapa (se mezclan poco a poco)
  //  brillo: fuerza de las luces · parpadeo: luz inestable · triste: postura caída
  //  velocidad: ritmo de la animación · energia: partículas de energía · aura/flotar: forma final
  const AJUSTES = [
    { brillo: 0.55, parpadeo: 1.0, triste: 1.0, velocidad: 0.62, energia: 0, aura: 0, flotar: 0 },
    { brillo: 1.0, parpadeo: 0.25, triste: 0, velocidad: 0.85, energia: 0, aura: 0, flotar: 0 },
    { brillo: 1.1, parpadeo: 0, triste: 0, velocidad: 0.9, energia: 0, aura: 0, flotar: 0 },
    { brillo: 1.2, parpadeo: 0, triste: 0, velocidad: 1, energia: 0.15, aura: 0, flotar: 0 },
    { brillo: 1.35, parpadeo: 0, triste: 0, velocidad: 1.05, energia: 0.3, aura: 0, flotar: 0 },
    { brillo: 1.5, parpadeo: 0, triste: 0, velocidad: 1.1, energia: 0.45, aura: 0, flotar: 0 },
    { brillo: 1.7, parpadeo: 0, triste: 0, velocidad: 1.2, energia: 0.75, aura: 0, flotar: 0 },
    { brillo: 2.0, parpadeo: 0, triste: 0, velocidad: 1.35, energia: 1, aura: 1, flotar: 0.06 },
  ];

  const objetivo = { ...AJUSTES[1], escala: 1, zoom: 0 };
  const actual = { ...objetivo };

  /* ==================================================================
   * 2. VALORES COMPARTIDOS POR LOS MATERIALES
   * ================================================================== */
  const U = {
    uTime: { value: 0 },
    // Transformación: altura (en el mundo) del frente de luz y sentido (+1 sube, −1 baja)
    uFrente: { value: 1e3 },
    uSentido: { value: 1 },
    // Piezas de armadura puestas antes (A) y después (B) del frente
    uPzA: { value: new Array(16).fill(0) },
    uPzB: { value: new Array(16).fill(0) },
    uEtA: { value: 0 }, uEtB: { value: 0 },                          // etapa
    uLuzA: { value: new THREE.Color() }, uLuzB: { value: new THREE.Color() },   // color de la luz
    uBrillo: { value: 1 },
    uParpadeo: { value: 0 },
    uCarga: { value: 0 },          // brillo de "carga" durante la transformación
    uOla: { value: -9 },           // altura de la ola de energía que recorre el cuerpo
    uLuz: { value: new THREE.Color() },   // color de luz actual (para efectos)
    uGrA: { value: 1 }, uGrB: { value: 1 },          // grosor de la armadura antes y después del frente
    uFlacoA: { value: 0 }, uFlacoB: { value: 0 },    // delgadez del cuerpo antes y después del frente
  };

  // Las luces del personaje son del color que elige el usuario, en cualquier etapa
  const colorLuz = () => colorFinal.clone();

  /* ==================================================================
   * 3. SHADERS
   * ================================================================== */
  const GLSL_COMUN = /* glsl */`
    uniform float uPzA[16];
    uniform float uPzB[16];
    uniform float uFrente;
    uniform float uSentido;
    uniform float uEtA;
    uniform float uEtB;
    uniform vec3 uLuzA;
    uniform vec3 uLuzB;
    uniform float uBrillo;
    uniform float uParpadeo;
    uniform float uCarga;
    uniform float uOla;
    uniform float uTime;

    float hash11(float n) { return fract(sin(n) * 43758.5453123); }
    float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
    float ruido3(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
                 mix(mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
    }

    // 1 si en este punto (del mundo) ya se ve el estado nuevo: el frente es irregular, como una soldadura
    float frenteJ(vec3 w) { return (ruido3(w * 26.0) - 0.5) * 0.05 + (ruido3(w * 90.0) - 0.5) * 0.012; }
    float nuevoEstado(vec3 w) {
      float y = w.y + frenteJ(w);
      return uSentido > 0.0 ? step(y, uFrente) : step(uFrente, y);
    }
    float bordeFrente(vec3 w) {
      float d = w.y + frenteJ(w) - uFrente;
      return exp(-d * d * 1400.0);
    }
    float banda(float v, float a, float b) { return min(v - a, b - v); }
    float seg(vec2 p, vec2 a, vec2 b) {
      vec2 pa = p - a, ba = b - a;
      float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
      return length(pa - ba * h);
    }
    // Línea de luz: núcleo nítido (antialias con fwidth) + halo suave
    float nucleo(float d, float w) { float aa = min(fwidth(d), w) + 1e-5; return 1.0 - smoothstep(w - aa, w + aa, d); }
    // Ola de energía que sube por el cuerpo (etapas altas)
    float ola(vec3 w) { float d = w.y - uOla; return exp(-d * d * 60.0); }
  `;

  // Zonas de cada pieza de armadura en la pose en T (metros; > 0 dentro, el valor es la distancia al borde)
  const GLSL_ZONAS = /* glsl */`
    float zona(int i, vec3 p) {
      float ax = abs(p.x);
      bool cabeza = p.y > 1.6 && ax < 0.13;
      bool brazo = ax > 0.2 && p.y > 1.3 && !cabeza;
      bool pierna = p.y < 0.84;
      bool tronco = !brazo && !pierna && !cabeza;
      float NO = -1.0;
      if (i == 0) return brazo ? banda(ax, 0.477, 0.662) : NO;                       // antebrazo
      if (i == 1) return pierna ? banda(p.y, 0.138, 0.462) : NO;                     // espinillera
      if (i == 2) return brazo ? ax - 0.668 : NO;                                    // guantelete
      if (i == 3) return pierna ? 0.13 - p.y : NO;                                   // bota
      if (i == 4) {                                                                  // hombrera
        float d = 0.104 - length(vec3(ax, p.y, p.z) - vec3(0.205, 1.452, -0.045));
        return min(d, min(p.y - 1.372, ax - 0.112));
      }
      if (i == 5) return tronco ? banda(p.y, 0.956, 1.0) : NO;                       // cinturón
      if (i == 6) {                                                                  // peto
        if (!tronco) return NO;
        float d = min(banda(p.y, 1.172, 1.505), 0.205 - ax);
        float cuello = length(vec2(p.x, p.z + 0.02)) - 0.074;
        return p.y > 1.43 ? min(d, cuello) : d;
      }
      if (i == 7) return brazo ? banda(ax, 0.268, 0.41) : NO;                        // brazo
      if (i == 8) return pierna ? banda(p.y, 0.577, 0.835) : NO;                     // muslo
      if (i == 9) return tronco ? banda(p.y, 1.006, 1.165) : NO;                     // abdomen
      if (i == 10) return tronco ? banda(p.y, 0.845, 0.95) : NO;                     // pelvis
      if (i == 11) return pierna ? banda(p.y, 0.468, 0.571) : NO;                    // rodilla
      if (i == 12) return brazo ? banda(ax, 0.416, 0.471) : NO;                      // codo
      if (i == 13) return cabeza ? NO : min(banda(p.y, 1.512, 1.63), 0.098 - length(vec2(p.x, p.z + 0.02)));  // cuello
      if (i == 14) return cabeza ? p.y - 1.6 : NO;                                   // casco
      return NO;
    }

    // La pieza de armadura que cubre este punto (si hay varias, la de borde más lejano)
    float armadura(vec3 p, float nuevo, out float id, out float cambia) {
      float mejor = -1.0;
      id = -1.0; cambia = 0.0;
      for (int i = 0; i < 15; i++) {
        float s = mix(uPzA[i], uPzB[i], nuevo);
        if (s > 0.5) {
          float d = zona(i, p);
          if (d > mejor) { mejor = d; id = float(i); cambia = abs(uPzA[i] - uPzB[i]); }
        }
      }
      return mejor;
    }
  `;

  // Líneas de luz del traje: cada una se enciende a partir de una etapa.
  // Las que aún no se han encendido se ven como surcos oscuros (se "intuye" lo que vendrá).
  const GLSL_LINEAS = /* glsl */`
    // Devuelve la distancia a la línea encendida más cercana (dLuz) y a cualquier línea (dSurco)
    void lineasTraje(vec3 p, float et, out float dLuz, out float dSurco, out float idLuz) {
      float ax = abs(p.x);
      bool fr = p.z > 0.035, at = p.z < -0.045, arriba = p.y > 1.448;
      bool cabeza = p.y > 1.6 && ax < 0.13;
      dLuz = 1.0; dSurco = 1.0; idLuz = 0.0;
      vec2 xy = vec2(ax, p.y), xz = vec2(ax, p.z);
      for (int i = 0; i < 14; i++) {
        float d = 1.0, desde = 9.0;
        if (i == 0)  { desde = 0.0; if (fr && !cabeza) d = seg(xy, vec2(0.045, 1.418), vec2(0.168, 1.452)); }                 // clavícula
        if (i == 1)  { desde = 0.0; if (fr) d = abs(length((xy - vec2(0.085, 0.522)) / vec2(1.0, 1.25)) - 0.032); }        // rodilla
        if (i == 2)  { desde = 0.0; if (p.z > -0.01 && p.y < 0.9) d = seg(xy, vec2(0.152, 0.87), vec2(0.118, 0.64)); }      // muslo exterior
        if (i == 3)  { desde = 1.0; if (fr && p.y < 1.25) d = seg(xy, vec2(0.122, 1.22), vec2(0.1, 1.02)); }                // costado del abdomen
        if (i == 4)  { desde = 1.0; if (arriba) d = seg(xz, vec2(0.49, -0.028), vec2(0.64, -0.058)); }                       // antebrazo
        if (i == 5)  { desde = 1.0; if (fr && p.y < 0.47) d = seg(xy, vec2(0.096, 0.43), vec2(0.088, 0.17)); }              // espinilla
        if (i == 6)  { desde = 1.0; if (fr && p.y > 1.2 && p.y < 1.4) d = abs(length((xy - vec2(0.082, 1.338)) / vec2(1.0, 0.85)) - 0.074) + step(1.345, p.y) * step(ax, 0.13); } // pectoral
        if (i == 7)  { desde = 2.0; if (arriba) d = seg(xz, vec2(0.25, -0.02), vec2(0.4, -0.03)); }                          // brazo
        if (i == 8)  { desde = 2.0; if (fr) d = min(seg(xy, vec2(0.0, 1.17), vec2(0.06, 1.245)), seg(xy, vec2(0.0, 1.015), vec2(0.05, 1.06))); } // galones del abdomen
        if (i == 9)  { desde = 3.0; if (at && !cabeza) d = seg(xy, vec2(0.03, 1.48), vec2(0.03, 1.02)); }                   // espalda
        if (i == 10) { desde = 3.0; if (fr) d = seg(xy, vec2(0.165, 0.965), vec2(0.06, 0.875)); }                           // cadera en V
        if (i == 11) { desde = 4.0; if (at && p.y < 0.5) d = seg(xy, vec2(0.096, 0.44), vec2(0.084, 0.2)); }                // gemelo
        if (i == 12) { desde = 4.0; if (!cabeza && p.y > 1.49) d = seg(vec2(length(vec2(p.x, p.z + 0.01)), p.y), vec2(0.058, 1.6), vec2(0.07, 1.5)) ; }  // cuello
        if (i == 13) { desde = 5.0; if (arriba) d = seg(xz, vec2(0.72, -0.045), vec2(0.8, -0.045)); }                        // dorso de la mano
        dSurco = min(dSurco, d);
        if (et >= desde - 0.01 && d < dLuz) { dLuz = d; idLuz = float(i); }
      }
    }

    // Ojos de la máscara: dos rendijas inclinadas (como un ceño)
    float ojos(vec3 p) {
      if (p.z < 0.05 || p.y < 1.66 || p.y > 1.75) return 1.0;
      vec2 q = vec2(abs(p.x), p.y);
      return seg(q, vec2(0.014, 1.703), vec2(0.047, 1.714));
    }
  `;

  // Detalles de cada placa: paneles plateados, juntas y ranuras de luz
  const GLSL_DETALLES = /* glsl */`
    void detalles(float id, vec3 p, out float plata, out float ranura, out float luz) {
      float ax = abs(p.x);
      bool fr = p.z > 0.02;
      vec2 xy = vec2(ax, p.y), xz = vec2(ax, p.z);
      plata = 0.0; ranura = 1.0; luz = 1.0;
      if (id < 0.5) {                     // antebrazo: anillo plateado y ranura encima
        float b = abs(ax - 0.6) - 0.016;
        plata = step(b, 0.0);
        ranura = min(abs(b), p.y > 1.448 ? abs(p.z + 0.075) : 1.0);
        if (p.y > 1.448) luz = seg(xz, vec2(0.5, -0.032), vec2(0.555, -0.046));
      } else if (id < 1.5) {              // espinillera: arista plateada delante y ranura al lado
        float r = abs(ax - 0.083) - 0.012;
        plata = step(r, 0.0) * step(0.0, p.z);
        ranura = min(p.z > 0.0 ? abs(r) : 1.0, abs(p.y - 0.29));
        if (p.z > 0.02) luz = seg(xy, vec2(0.11, 0.405), vec2(0.104, 0.33));
      } else if (id < 2.5) {              // guantelete: nudillos plateados
        plata = step(0.785, ax) * step(1.442, p.y);
        ranura = min(abs(ax - 0.705), abs(ax - 0.785));
      } else if (id < 3.5) {              // bota: puntera y talón plateados
        plata = step(p.z, -0.06) * step(p.y, 0.11);
        ranura = min(abs(p.y - 0.085), min(abs(p.z - 0.07), abs(p.z + 0.06)));
      } else if (id < 4.5) {              // hombrera: casquete plateado y ranura delantera
        float r = length(vec3(ax, p.y, p.z) - vec3(0.205, 1.452, -0.045));
        plata = step(0.072, r) * step(1.47, p.y);
        ranura = abs(r - 0.072);
        if (fr) luz = seg(xy, vec2(0.165, 1.468), vec2(0.225, 1.44));
      } else if (id < 5.5) {              // cinturón: hebilla plateada
        plata = step(ax, 0.034) * step(0.0, p.z);
        ranura = p.z > 0.0 ? abs(ax - 0.034) : 1.0;
      } else if (id < 6.5) {              // peto: costados plateados, línea central y galones de luz
        plata = step(0.128, ax);
        // Surcos en V que dan aspecto anguloso al pecho
        ranura = min(abs(ax - 0.128), fr ? min(ax, min(abs(p.y - 1.215 - ax * 0.55), abs(p.y - 1.29 - ax * 0.9))) : abs(p.y - 1.33));
        if (fr) luz = min(seg(xy, vec2(0.032, 1.405), vec2(0.098, 1.37)), seg(xy, vec2(0.04, 1.36), vec2(0.088, 1.335)));
        else luz = seg(xy, vec2(0.05, 1.44), vec2(0.05, 1.3));
      } else if (id < 7.5) {              // brazo: cara de arriba plateada
        plata = step(1.462, p.y);
        ranura = abs(p.y - 1.462);
      } else if (id < 8.5) {              // muslo: panel exterior plateado y ranura delantera
        float b = ax - 0.116 - (0.835 - p.y) * 0.06;
        plata = step(0.0, b);
        ranura = min(abs(b), min(abs(p.y - 0.7), p.z > 0.0 ? abs(p.y - 0.62 - (ax - 0.04) * 0.8) : 1.0));
        if (p.z > 0.03) luz = seg(xy, vec2(0.075, 0.8), vec2(0.088, 0.69));
      } else if (id < 9.5) {              // abdomen: tres placas negras
        float f = (p.y - 1.006) / 0.053;
        ranura = abs(f - floor(f + 0.5)) * 0.053;
        if (p.z > 0.0) ranura = min(ranura, ax);
      } else if (id < 10.5) {             // pelvis: V plateada
        ranura = min(abs(p.y - 0.9), p.z > 0.0 ? abs(ax - (0.95 - p.y) * 0.9) : 1.0);
      } else if (id < 11.5) {             // rodilla: rótula plateada con una V de luz
        plata = 1.0;
        ranura = abs(p.y - 0.52) + step(0.0, -p.z);
        if (p.z > 0.02) luz = seg(vec2(abs(ax - 0.085), p.y), vec2(0.0, 0.505), vec2(0.024, 0.535));
      } else if (id < 12.5) {             // codo: articulación acanalada
        float f = ax * 90.0;
        ranura = abs(f - floor(f + 0.5)) / 90.0;
      } else if (id < 13.5) {             // cuello acanalado
        float f = p.y * 70.0;
        ranura = abs(f - floor(f + 0.5)) / 70.0;
      } else {                            // casco: laterales plateados, cresta y visor de luz
        plata = step(0.058, ax) * step(p.z, 0.05);
        ranura = min(abs(ax - 0.058) + step(0.05, p.z), p.y > 1.74 ? ax : 1.0);
        if (p.z > 0.045) luz = seg(xy, vec2(0.012, 1.702), vec2(0.052, 1.716));
      }
    }
  `;

  /* ------------------------------------------------------------------
   * Material del TRAJE: grafito sólido con líneas de luz
   * ------------------------------------------------------------------ */
  const CAB_VERT = /* glsl */`
    uniform mat4 uLocal2Bind;
    uniform float uInflarArm;
    uniform float uFrente;
    uniform float uSentido;
    uniform float uGrA;
    uniform float uGrB;
    uniform float uFlacoA;
    uniform float uFlacoB;
    // Si este vértice ya está en el estado nuevo de la transformación (con la altura de la pose de reposo)
    float nuevoV(vec3 p) { return uSentido > 0.0 ? step(p.y, uFrente) : step(uFrente, p.y); }
    // Delgadez: el traje se hunde (menos en la cabeza y las manos, para que no se deformen)
    float flaco(vec3 p) {
      float k = mix(uFlacoA, uFlacoB, nuevoV(p));
      float ax = abs(p.x);
      k *= 1.0 - 0.65 * smoothstep(1.56, 1.62, p.y) * step(ax, 0.14);
      k *= 1.0 - 0.75 * smoothstep(0.62, 0.68, ax) * step(1.3, p.y);
      return k;
    }
    varying vec3 vBindP;
    varying vec3 vBindN;
    varying vec3 vMundoP;
    // Paneles en relieve: escalones de unos milímetros con el borde achaflanado (la malla los suaviza)
    float escalon(float d, float alto) { return alto * smoothstep(-0.004, 0.004, d); }
    float relieve(vec3 p) {
      float ax = abs(p.x);
      float r = 0.0;
      bool brazo = ax > 0.2 && p.y > 1.3 && p.y < 1.6;
      bool pierna = p.y < 0.84;
      bool tronco = !brazo && !pierna && p.y < 1.6;
      if (brazo) {
        r += escalon(0.02 - abs(ax - 0.6), 0.004);                                      // anillo del antebrazo
        r += escalon(p.y - 1.462, 0.004) * step(0.268, ax) * step(ax, 0.41);           // cara alta del brazo
        r += escalon(ax - 0.785, 0.003) * step(1.442, p.y);                             // nudillos
      }
      if (pierna) {
        r += escalon(0.014 - abs(ax - 0.083), 0.005) * step(0.0, p.z) * step(0.14, p.y) * step(p.y, 0.46);   // arista de la espinillera
        r += escalon(ax - 0.116 - (0.835 - p.y) * 0.06, 0.005) * step(0.577, p.y);                          // panel del muslo
        r += escalon(0.04 - length(vec2(p.y - 0.52, ax - 0.085)), 0.006) * step(0.0, p.z);                  // rótula
        r += escalon(-0.06 - p.z, 0.004) * step(p.y, 0.11);                                                 // talón
      }
      if (tronco) {
        r += escalon(ax - 0.128, 0.004) * step(1.17, p.y) * step(p.y, 1.5);             // costados del peto
        float f = fract((p.y - 1.006) / 0.053);
        r += 0.0028 * smoothstep(0.1, 0.3, f) * smoothstep(0.9, 0.7, f) * step(1.006, p.y) * step(p.y, 1.165); // placas del abdomen
      }
      float rh = length(vec3(ax, p.y, p.z) - vec3(0.205, 1.452, -0.045));
      r += escalon(rh - 0.072, 0.005) * step(1.47, p.y) * step(ax, 0.32);               // casquete de la hombrera
      return r;
    }
    // Grosor de la armadura en cada zona (continuo, para que las placas no se rajen)
    float inflado(vec3 p) {
      float ax = abs(p.x);
      float g = 0.0125;
      g = mix(g, 0.0045, smoothstep(0.64, 0.69, ax) * step(1.3, p.y));                                   // manos
      g += 0.016 * (1.0 - smoothstep(0.03, 0.11, length(vec3(ax, p.y, p.z) - vec3(0.205, 1.47, -0.045))));  // hombreras
      g += 0.006 * (1.0 - smoothstep(0.0, 0.11, length(vec2(ax - 0.07, p.y - 1.34)))) * step(0.0, p.z);     // pectorales
      g += 0.005 * (1.0 - smoothstep(0.0, 0.06, length(vec2(p.y - 0.52, p.z - 0.04)))) * step(p.y, 0.84);  // rodillas
      g += 0.004 * smoothstep(0.58, 0.8, p.y) * step(p.y, 0.84);                                           // muslos
      g = mix(g, 0.0075, step(1.6, p.y) * step(ax, 0.13));                                                 // casco
      return g + relieve(p);
    }

  `;

  const TRAJE_FRAG_CAB = /* glsl */`
    varying vec3 vBindP;
    varying vec3 vBindN;
    varying vec3 vMundoP;
    ${GLSL_COMUN}
    ${GLSL_LINEAS}
    float gRough; vec3 gEmis; float gSurco; float gLuzD; float gId; float gEt; vec3 gLuz; float gTrans;
  `;

  const TRAJE_COLOR = /* glsl */`
    vec3 w = vMundoP;
    float nuevo = nuevoEstado(w);
    gEt = mix(uEtA, uEtB, nuevo);
    gLuz = mix(uLuzA, uLuzB, nuevo);
    gTrans = step(0.5, abs(uEtA - uEtB)) * bordeFrente(w);
    vec3 p = vBindP;
    float ax = abs(p.x);
    float dSurco;
    lineasTraje(p, gEt, gLuzD, dSurco, gId);
    gSurco = dSurco;
    // Dos tonos: hombros y pecho algo más claros (como un traje de compresión técnico)
    float claro = smoothstep(1.2, 1.32, p.y) * (1.0 - smoothstep(0.3, 0.42, ax)) * step(p.y, 1.6);
    vec3 base = mix(vec3(0.012, 0.013, 0.015), vec3(0.03, 0.032, 0.036), claro);
    // Textura fina del tejido
    float tej = ruido3(p * 420.0) * 0.5 + ruido3(p * 160.0) * 0.5;
    diffuseColor.rgb = base * (0.85 + 0.3 * tej);
    gRough = 0.42 + 0.14 * tej - 0.12 * claro;
    // Etapa I (Chatarra): traje gastado y sucio, con manchas de polvo, desgarros y arañazos
    float gastado = 1.0 - smoothstep(0.5, 1.0, gEt);
    if (gastado > 0.0) {
      float mancha = smoothstep(0.45, 0.8, ruido3(p * 18.0) * 0.6 + ruido3(p * 55.0) * 0.4);
      float aranazo = smoothstep(0.93, 0.99, ruido3(vec3(p.x * 300.0, p.y * 18.0, p.z * 300.0)));
      float roto = smoothstep(0.78, 0.84, ruido3(p * 30.0 + 7.0));
      vec3 polvo = vec3(0.034, 0.031, 0.028);
      vec3 sucio = mix(base * 1.1, polvo, mancha * 0.7);
      sucio = mix(sucio, vec3(0.07, 0.068, 0.065), aranazo * 0.7);
      sucio = mix(sucio, vec3(0.004), roto);
      diffuseColor.rgb = mix(diffuseColor.rgb, sucio, gastado);
      gRough = mix(gRough, 0.75 + 0.15 * mancha, gastado);
    }
  `;

  const TRAJE_NORMAL = /* glsl */`
    {
      // Surcos: las líneas se hunden un poco en el tejido
      float w = 0.0034;
      float surco = 1.0 - smoothstep(w * 0.4, w * 1.4, gSurco);
      vec2 gs = vec2(dFdx(gSurco), dFdy(gSurco));
      if (dot(gs, gs) > 1e-14) normal = normalize(normal + vec3(normalize(gs) * surco * 0.45, 0.0));
      diffuseColor.rgb *= 1.0 - 0.6 * surco;

      // Parpadeo (luz inestable de la primera etapa): cada línea falla a su ritmo
      float fallo = step(0.8, hash11(floor(uTime * 9.0) + gId * 7.3)) * (0.75 + 0.25 * hash11(gId + floor(uTime * 23.0)));
      float vivo = 1.0 - uParpadeo * fallo;
      float pulso = 0.9 + 0.1 * sin(uTime * 2.2 + vBindP.y * 6.0);
      float olaE = ola(vMundoP);
      float k = (uBrillo * pulso + olaE * 2.5 + uCarga * 0.8) * vivo;

      // Las líneas vistas de canto se apagan (si no, se ven a trozos)
      float rasante = smoothstep(0.12, 0.4, abs(dot(normal, normalize(vViewPosition))));
      float linea = nucleo(gLuzD, w * 0.42) * rasante;
      float halo = exp(-gLuzD * 520.0) * 0.35 * rasante;
      float dOjo = ojos(vBindP);
      float ojo = nucleo(dOjo, 0.0034) + exp(-dOjo * 400.0) * 0.4;
      // En la etapa I los ojos están apagados y fallan como las líneas
      float ojoK = mix(0.35 * vivo, 1.0, smoothstep(0.5, 1.0, gEt));
      gEmis = gLuz * ((linea * 4.0 + halo) * k + ojo * 5.0 * max(k, 0.6) * ojoK);
      // Borde de la transformación
      gEmis += (gLuz * 2.5 + vec3(1.5)) * gTrans;
      diffuseColor.rgb = mix(diffuseColor.rgb, gLuz * 0.3, linea);
    }
  `;

  /* ------------------------------------------------------------------
   * Material de la ARMADURA: metal negro brillante con paneles plateados
   * ------------------------------------------------------------------ */
  const ARM_FRAG_CAB = /* glsl */`
    varying vec3 vBindP;
    varying vec3 vBindN;
    varying vec3 vMundoP;
    ${GLSL_COMUN}
    ${GLSL_ZONAS}
    ${GLSL_DETALLES}
    float gRough; float gMetal; vec3 gEmis; float gBorde; float gRanura; float gLuzD; float gEt; float gId; float gTrans; vec3 gLuz; float gPlata;
  `;

  const ARM_COLOR = /* glsl */`
    vec3 wA = vMundoP;
    float nuevo = nuevoEstado(wA);
    gEt = mix(uEtA, uEtB, nuevo);
    gLuz = mix(uLuzA, uLuzB, nuevo);
    float cambia;
    gBorde = armadura(vBindP, nuevo, gId, cambia);
    if (gBorde <= 0.0) discard;
    gTrans = cambia * bordeFrente(wA);
    float plata, ranura, luzD;
    detalles(gId, vBindP, plata, ranura, luzD);
    // Etapa VI (Coloso) en adelante: luz circular en la cara delantera de cada hombrera
    if (gId > 3.5 && gId < 4.5 && vBindP.z > 0.0 && gEt > 4.5)
      luzD = min(luzD, abs(length(vec2(abs(vBindP.x) - 0.215, vBindP.y - 1.452)) - 0.028));
    // Los paneles plateados llegan con la etapa VI (Coloso); antes, todo es metal pavonado
    plata *= step(4.5, gEt);
    gPlata = plata;
    gRanura = ranura;
    gLuzD = luzD;
    // Metal negro: más pulido cuanto más alta la etapa. Plata: casi espejo.
    float pulido = smoothstep(2.0, 7.0, gEt);
    float mancha = ruido3(vBindP * 55.0);
    vec3 negro = mix(vec3(0.03, 0.031, 0.034), vec3(0.012, 0.012, 0.014), pulido) * (0.9 + 0.2 * mancha);
    vec3 plataC = vec3(0.7, 0.72, 0.75);
    diffuseColor.rgb = mix(negro, plataC, plata);
    gRough = mix(mix(0.38, 0.2, pulido) + 0.06 * mancha, 0.24 + 0.05 * mancha, plata);
    gMetal = mix(0.75, 1.0, plata);
  `;

  const ARM_NORMAL = /* glsl */`
    {
      // Bordes biselados: la normal se inclina hacia fuera cerca del borde de la placa
      float bisel = 1.0 - smoothstep(0.0, 0.0055, gBorde);
      vec2 gb = vec2(dFdx(gBorde), dFdy(gBorde));
      if (dot(gb, gb) > 1e-14) normal = normalize(normal - vec3(normalize(gb) * bisel * 0.9, 0.0));
      // Juntas entre láminas
      float surco = 1.0 - smoothstep(0.0007, 0.0019, gRanura);
      vec2 gr = vec2(dFdx(gRanura), dFdy(gRanura));
      if (dot(gr, gr) > 1e-14) normal = normalize(normal + vec3(normalize(gr) * surco * 0.6, 0.0));
      diffuseColor.rgb *= 1.0 - 0.85 * surco;
      gRough = mix(gRough, 0.85, surco);

      // Ranuras de luz: oscuras hasta la etapa V (Ignición), luego encendidas
      float enc = smoothstep(1.5, 2.0, gEt) * mix(0.55, 1.0, smoothstep(3.5, 4.0, gEt));
      float ranuraL = nucleo(gLuzD, 0.0024) * smoothstep(0.12, 0.4, abs(dot(normal, normalize(vViewPosition))));
      float pulso = 0.9 + 0.1 * sin(uTime * 2.6 + vBindP.y * 5.0);
      float k = uBrillo * pulso + ola(vMundoP) * 2.5 + uCarga * 0.8;
      diffuseColor.rgb = mix(diffuseColor.rgb, enc > 0.5 ? gLuz * 0.3 : vec3(0.0), ranuraL);
      gEmis = gLuz * (ranuraL * 4.5 + exp(-gLuzD * 600.0) * 0.3) * k * enc;
      // Filo de luz en el borde de las placas: aparece en Coloso y es más fuerte cuanto más alta la etapa
      gEmis += gLuz * (1.0 - smoothstep(0.0, 0.0018, gBorde)) * smoothstep(4.5, 7.0, gEt) * 0.9 * k;

      // Núcleo hexagonal de luz en el pecho (desde Vanguardia; crece en las etapas altas)
      if (gId > 5.5 && gId < 6.5 && vBindP.z > 0.03) {
        float r = mix(0.017, 0.03, smoothstep(3.0, 7.0, gEt));
        vec2 q = abs(vec2(vBindP.x, vBindP.y - 1.352));
        float dh = max(dot(q, vec2(0.8660254, 0.5)), q.y) - r;
        float enNucleo = smoothstep(2.5, 3.0, gEt);
        float dentro = 1.0 - smoothstep(-0.0015, 0.0008, dh);
        float aro = nucleo(abs(dh - 0.004), 0.0016);
        float halo = exp(-max(dh, 0.0) * 260.0) * 0.5;
        diffuseColor.rgb = mix(diffuseColor.rgb, gLuz * 0.4, dentro * enNucleo);
        gEmis += (gLuz * (dentro * 2.2 + aro * 3.0 + halo) + vec3(dentro * 0.9)) * k * enNucleo;
      }
      // Carga de la transformación y borde del frente de luz
      vec3 vista = normalize(vViewPosition);
      float fres = pow(1.0 - clamp(abs(dot(normal, vista)), 0.0, 1.0), 3.0);
      gEmis += gLuz * fres * uCarga * 0.8;
      gEmis += (gLuz * 3.0 + vec3(1.5)) * gTrans;
    }
  `;

  function materialTraje(up) {
    const m = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 0.1, roughness: 0.5, clearcoat: 0.15, clearcoatRoughness: 0.4,
      sheen: 0.4, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.08, 0.09, 0.1),
      envMap: entorno, envMapIntensity: 0.35,
    });
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U, up);
      sh.vertexShader = CAB_VERT + sh.vertexShader
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vBindP = (uLocal2Bind * vec4(position, 1.0)).xyz;
          vBindN = normalize(mat3(uLocal2Bind) * normal);
          transformed -= normal * flaco(vBindP);`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vMundoP = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
      sh.fragmentShader = TRAJE_FRAG_CAB + sh.fragmentShader
        .replace('#include <color_fragment>', TRAJE_COLOR)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + TRAJE_NORMAL)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = gEmis;');
    };
    m.extensions = { derivatives: true };
    m.customProgramCacheKey = () => 'traje-v2';
    return m;
  }

  function materialArmadura(up) {
    const m = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 0.85, roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.08,
      envMap: entorno, envMapIntensity: 1.0,
    });
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U, up);
      sh.vertexShader = CAB_VERT + sh.vertexShader
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vBindP = (uLocal2Bind * vec4(position, 1.0)).xyz;
          vBindN = normalize(mat3(uLocal2Bind) * normal);
          transformed += normal * inflado(vBindP) * mix(uGrA, uGrB, nuevoV(vBindP));`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vMundoP = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
      sh.fragmentShader = ARM_FRAG_CAB + sh.fragmentShader
        .replace('#include <color_fragment>', ARM_COLOR)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + ARM_NORMAL)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = gEmis;');
    };
    m.extensions = { derivatives: true };
    m.customProgramCacheKey = () => 'armadura-v2';
    return m;
  }

  /* ------------------------------------------------------------------
   * ACCESORIOS: aletas, pinchos, cresta, cuchillas y bolsas, pegados a los huesos.
   * Cada uno se ve entre dos etapas (desde–hasta) y aparece o se va con el frente de la transformación.
   * brillo: cuánto se ilumina con el color de las luces (las aletas son de "cristal de energía").
   * ------------------------------------------------------------------ */
  function materialAccesorio(desde, hasta, brillo, largo) {
    const m = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 0.85, roughness: 0.22, clearcoat: 0.8, clearcoatRoughness: 0.1,
      envMap: entorno, envMapIntensity: 1.0,
    });
    const extra = { uDesde: { value: desde }, uHasta: { value: hasta }, uBrilloAcc: { value: brillo }, uLargo: { value: largo } };
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U, extra);
      sh.vertexShader = 'varying vec3 vMundoP; varying vec3 vLocal;\n' + sh.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vLocal = position;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n vMundoP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = `varying vec3 vMundoP; varying vec3 vLocal;
        uniform float uDesde; uniform float uHasta; uniform float uBrilloAcc; uniform float uLargo;
        ${GLSL_COMUN}
        vec3 gEmis;
      ` + sh.fragmentShader
        .replace('#include <color_fragment>', `
          float nuevo = nuevoEstado(vMundoP);
          float et = mix(uEtA, uEtB, nuevo);
          if (et < uDesde - 0.01 || et > uHasta + 0.01) discard;
          vec3 luz = mix(uLuzA, uLuzB, nuevo);
          float punta = smoothstep(0.15, 1.0, vLocal.y / uLargo);
          diffuseColor.rgb = mix(vec3(0.02, 0.021, 0.025), luz * 0.35, uBrilloAcc * (0.35 + 0.65 * punta));
          float pulso = 0.9 + 0.1 * sin(uTime * 2.6 + vMundoP.y * 5.0);
          float k = uBrillo * pulso + ola(vMundoP) * 2.5 + uCarga * 0.8;
          gEmis = luz * uBrilloAcc * (0.45 + 1.9 * punta) * k;
          gEmis += (luz * 3.0 + vec3(1.5)) * step(0.5, abs(uEtA - uEtB)) * bordeFrente(vMundoP);`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = gEmis;');
    };
    m.customProgramCacheKey = () => 'accesorio-v1';
    return m;
  }

  // Aleta / pincho: rombo alargado y biselado, de la base (y = 0) a la punta (y = largo)
  function geoAleta(largo, ancho, grueso) {
    const f = new THREE.Shape();
    f.moveTo(0, 0);
    f.lineTo(ancho / 2, largo * 0.28);
    f.lineTo(ancho * 0.12, largo * 0.8);
    f.lineTo(0, largo);
    f.lineTo(-ancho * 0.12, largo * 0.8);
    f.lineTo(-ancho / 2, largo * 0.28);
    f.closePath();
    const g = new THREE.ExtrudeGeometry(f, { depth: grueso, bevelEnabled: true, bevelThickness: grueso * 0.45, bevelSize: Math.min(ancho, grueso) * 0.35, bevelSegments: 2, curveSegments: 1 });
    g.translate(0, 0, -grueso / 2);
    g.computeVertexNormals();
    return g;
  }

  // Bolsa del cinturón: caja de esquinas redondeadas
  function geoBolsa(ancho, alto, fondo) {
    const f = new THREE.Shape();
    const r = Math.min(ancho, alto) * 0.18, x = ancho / 2, y = alto / 2;
    f.moveTo(-x + r, -y); f.lineTo(x - r, -y); f.quadraticCurveTo(x, -y, x, -y + r);
    f.lineTo(x, y - r); f.quadraticCurveTo(x, y, x - r, y); f.lineTo(-x + r, y);
    f.quadraticCurveTo(-x, y, -x, y - r); f.lineTo(-x, -y + r); f.quadraticCurveTo(-x, -y, -x + r, -y);
    const g = new THREE.ExtrudeGeometry(f, { depth: fondo, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 4 });
    g.translate(0, 0, -fondo / 2);
    g.computeVertexNormals();
    return g;
  }

  /* Dónde va cada accesorio, en la pose de reposo (en T), en metros. Para el lado izquierdo (x > 0);
   * el derecho es su reflejo. giro = [x, y, z] en grados: z inclina la punta hacia fuera, x hacia atrás. */
  const ACCESORIOS = [
    // VII Centinela: dos aletas en cada hombro y una pequeña a cada lado del casco
    { hueso: 'Shoulder', desde: 6, hasta: 6, brillo: 1, forma: ['aleta', 0.14, 0.036, 0.012], pos: [0.2, 1.535, -0.07], giro: [-18, 0, -28] },
    { hueso: 'Shoulder', desde: 6, hasta: 6, brillo: 1, forma: ['aleta', 0.1, 0.03, 0.011], pos: [0.255, 1.515, -0.075], giro: [-14, 0, -58] },
    { hueso: 'Head', desde: 6, hasta: 6, brillo: 0.8, forma: ['aleta', 0.055, 0.02, 0.008], pos: [0.068, 1.72, -0.02], giro: [-35, 0, -55] },
    // VIII Omega: tres pinchos grandes en cada hombro, cresta en el casco y cuchillas en los antebrazos
    { hueso: 'Shoulder', desde: 7, hasta: 7, brillo: 1, forma: ['aleta', 0.24, 0.05, 0.016], pos: [0.19, 1.54, -0.07], giro: [-20, 0, -16] },
    { hueso: 'Shoulder', desde: 7, hasta: 7, brillo: 1, forma: ['aleta', 0.19, 0.045, 0.015], pos: [0.235, 1.53, -0.075], giro: [-16, 0, -42] },
    { hueso: 'Shoulder', desde: 7, hasta: 7, brillo: 1, forma: ['aleta', 0.13, 0.04, 0.014], pos: [0.275, 1.505, -0.075], giro: [-12, 0, -70] },
    { hueso: 'Head', desde: 7, hasta: 7, brillo: 1, forma: ['aleta', 0.12, 0.03, 0.011], pos: [0.045, 1.775, -0.015], giro: [-28, 0, -18] },
    { hueso: 'Head', desde: 7, hasta: 7, brillo: 1, forma: ['aleta', 0.075, 0.026, 0.01], pos: [0.072, 1.725, -0.02], giro: [-40, 0, -58] },
    { hueso: 'ForeArm', desde: 7, hasta: 7, brillo: 1, forma: ['aleta', 0.09, 0.03, 0.01], pos: [0.53, 1.49, -0.055], giro: [-30, 0, 30] },
    { hueso: 'ForeArm', desde: 7, hasta: 7, brillo: 1, forma: ['aleta', 0.07, 0.026, 0.009], pos: [0.6, 1.485, -0.06], giro: [-30, 0, 30] },
    // V Ignición y VI Coloso: bolsas en el cinturón (aspecto táctico)
    { hueso: 'Hips', desde: 4, hasta: 5, brillo: 0, forma: ['bolsa', 0.055, 0.065, 0.032], pos: [0.105, 0.935, 0.115], giro: [0, 22, 0] },
    { hueso: 'Hips', desde: 4, hasta: 5, brillo: 0, forma: ['bolsa', 0.048, 0.07, 0.034], pos: [0.178, 0.93, 0.03], giro: [0, 78, 0] },
  ];

  function crearAccesorios(hueso) {
    for (const a of ACCESORIOS) {
      const [tipo, largo, ancho, grueso] = a.forma;
      const geo = tipo === 'aleta' ? geoAleta(largo, ancho, grueso) : geoBolsa(largo, ancho, grueso);
      const mat = materialAccesorio(a.desde, a.hasta, a.brillo, tipo === 'aleta' ? largo : 1);
      for (const lado of [1, -1]) {
        const malla = new THREE.Mesh(geo, mat);
        malla.castShadow = true;
        malla.frustumCulled = false;
        malla.position.set(a.pos[0] * lado, a.pos[1], a.pos[2]);
        const r = THREE.MathUtils.degToRad;
        malla.rotation.set(r(a.giro[0]), r(a.giro[1]) * lado, r(a.giro[2]) * lado, 'YXZ');
        modelo.add(malla);
        malla.updateMatrixWorld(true);
        const nombre = a.hueso === 'Head' || a.hueso === 'Hips' ? a.hueso : (lado > 0 ? 'Left' : 'Right') + a.hueso;
        const h = hueso(nombre);
        if (h) h.attach(malla); else modelo.remove(malla);
      }
    }
  }

  /* ==================================================================
   * 4. ESCENA
   * ================================================================== */
  let renderer, compositor, bloom, pasoFinal, escena, camara, raiz, reloj, entorno = null;
  let modelo = null, mixer = null, acciones = {}, esqueleto = null, geoCuerpo = null;
  const gestos = {};
  let gestoActual = null;   // { accion, sonidos, sonados }
  const mallasCuerpo = [];    // las mallas que usan el cuerpo esculpido (traje, armadura, aura)
  const anclas = {};
  const huesos = {};
  let sombra, polvo, energia, chispas, anillo, onda, discoLevita, escotilla = null;
  let fuera = true;          // sin sesión el personaje no está en el gimnasio (se ha ido "al mundo")
  let perfilActual = null, perfilPendiente = null;
  let nivelPrevio = null;
  let giroVel = 0, arrastrando = false, ultimoX = 0, tiempoSinTocar = 99;
  let alTransformar = null;
  // Azul noche de la bruma lejana (tiñe un poco el personaje para que case con la imagen de fondo)
  const COLOR_FONDO = new THREE.Color(0.006, 0.012, 0.028);

  function prepararModelo(gltf) {
    modelo = gltf.scene;
    modelo.updateMatrixWorld(true);
    const fuentes = [];
    modelo.traverse(o => { if (o.isSkinnedMesh) fuentes.push(o); });
    const src = fuentes.find(f => /Surface/i.test(f.name)) || fuentes[0];
    esqueleto = src.skeleton;
    fuentes.forEach(f => { f.visible = false; });

    const pegar = (mat, orden) => {
      const m = new THREE.SkinnedMesh(new THREE.BufferGeometry(), mat);
      m.position.copy(src.position); m.quaternion.copy(src.quaternion); m.scale.copy(src.scale);
      m.bind(src.skeleton, src.bindMatrix);
      m.frustumCulled = false;
      m.renderOrder = orden;
      src.parent.add(m);
      mallasCuerpo.push(m);
      return m;
    };
    const up = { uLocal2Bind: { value: new THREE.Matrix4() } };
    const traje = pegar(materialTraje(up), 0);
    traje.castShadow = true;
    // Sombra: el traje tapa también las placas (la armadura apenas sobresale)
    pegar(materialArmadura(up), 1);

    // Anclas pegadas a huesos
    const hueso = nombre => modelo.getObjectByName(`mixamorig${nombre}`) || modelo.getObjectByName(`mixamorig:${nombre}`);
    for (const n of ['Head', 'Neck', 'Spine2', 'Hips']) huesos[n] = hueso(n);
    for (const [clave, nombre] of [['pieI', 'LeftFoot'], ['pieD', 'RightFoot'], ['pecho', 'Spine2']]) {
      const a = new THREE.Group();
      modelo.add(a);
      a.updateMatrixWorld(true);
      const h = hueso(nombre);
      if (h) h.attach(a);
      anclas[clave] = a;
    }
    // Aletas, pinchos, cresta, cuchillas y bolsas de las etapas altas (en la pose de reposo, antes de animar)
    crearAccesorios(hueso);

    // Animaciones
    mixer = new THREE.AnimationMixer(modelo);
    for (const clip of gltf.animations) acciones[clip.name] = mixer.clipAction(clip);
    if (acciones.idle) acciones.idle.play();
    for (const n of ['agree', 'headShake']) {
      if (acciones[n]) { acciones[n].setLoop(THREE.LoopOnce); acciones[n].clampWhenFinished = false; }
    }
    if (acciones.sad_pose) { acciones.sad_pose.play(); acciones.sad_pose.setEffectiveWeight(0); }
    // Gestos (botones bajo el personaje): clips creados con código
    if (window.Gestos) {
      try {
        const g = Gestos.crear(modelo);
        for (const id in g) {
          const a = mixer.clipAction(g[id].clip);
          a.setLoop(THREE.LoopOnce);
          a.clampWhenFinished = true;   // se queda en la última pose mientras vuelve al reposo
          gestos[id] = { accion: a, sonidos: g[id].sonidos };
        }
      } catch (err) { console.warn('Gestos no disponibles:', err); }
    }
    mixer.addEventListener('finished', e => {
      if (gestoActual && e.action === gestoActual.accion) gestoActual = null;
      // Tras caer por la compuerta ya no está en el gimnasio (no vuelve a ponerse de pie a la vista)
      if (gestos.salida && e.action === gestos.salida.accion) fuera = true;
      if (acciones.idle) e.action.crossFadeTo(acciones.idle.reset().play(), 0.45, false);
    });

    raiz.add(modelo);
    if (perfilPendiente) aplicarPerfil(...perfilPendiente);
    irAEtapa(etapaPedida(), true);
    if (secuencia.pendiente) {
      const { id, fin } = secuencia.pendiente;
      lanzarSecuencia(id).then(fin);
    }
  }

  function aplicarPerfil(p, hex) {
    if (hex) colorFinal.copy(lineal(hex));
    perfilPendiente = [p, hex];
    if (!modelo) return;
    const anterior = perfilActual;
    perfilActual = { ...p };
    objetivo.escala = p.sexo === 'mujer' ? 0.95 : 1;
    if (!anterior || anterior.sexo !== p.sexo) {
      const geo = CuerpoSDF.pesar(CuerpoSDF.crear({ mujer: p.sexo === 'mujer' ? 1 : 0, complexion: p.sexo === 'mujer' ? 0 : 0.35 }), esqueleto);
      for (const m of mallasCuerpo) m.geometry = geo;
      if (geoCuerpo) geoCuerpo.dispose();
      geoCuerpo = geo;
    }
    // El color elegido se ve al momento, en cualquier etapa
    if (etapaVista !== null && !trans.activa) { U.uLuzA.value.copy(colorFinal); U.uLuzB.value.copy(colorFinal); }
  }

  /* ---------- Entorno que se refleja en el metal: estudio oscuro con tiras de luz ---------- */
  function crearEntorno() {
    const pm = new THREE.PMREMGenerator(renderer);
    const sala = new THREE.Scene();
    sala.add(new THREE.Mesh(new THREE.BoxGeometry(14, 14, 14), new THREE.MeshBasicMaterial({ color: 0x020305, side: THREE.BackSide })));
    const panel = (w, h, pos, col, k) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(...pos);
      m.lookAt(0, 1, 0);
      sala.add(m);
    };
    panel(5, 0.9, [0, 6.2, 0.8], '#ffffff', 4.0);       // softbox cenital
    panel(0.35, 7, [-5.5, 1.5, -2.2], '#dbe8ff', 7.0);  // tira fina detrás a la izquierda (filo de luz)
    panel(0.35, 7, [5.5, 1.5, -2.2], '#dbe8ff', 7.0);   // tira fina detrás a la derecha
    panel(0.6, 6, [-4.5, 1.2, 3.8], '#ffffff', 2.2);    // tira delantera izquierda
    panel(3.0, 1.6, [2.6, 2.4, 5.0], '#ffffff', 1.4);   // relleno frontal suave
    panel(9, 0.25, [0, -0.6, -6], '#9fb6d6', 1.5);      // horizonte bajo
    entorno = pm.fromScene(sala, 0.02).texture;
    pm.dispose();
  }

  function crearLuces() {
    escena.add(new THREE.HemisphereLight(0x8090a8, 0x050505, 0.12));
    // Foco cenital que hace el charco de luz en el suelo y la sombra
    const foco = new THREE.SpotLight(0xffffff, 3.2, 14, 0.42, 0.6, 1.4);
    foco.position.set(0.4, 5.6, 1.6);
    foco.target.position.set(0, 0.8, 0);
    foco.castShadow = true;
    foco.shadow.mapSize.set(1024, 1024);
    foco.shadow.bias = -0.0004;
    foco.shadow.radius = 4;
    escena.add(foco, foco.target);
    // Luz principal suave desde delante
    const clave = new THREE.DirectionalLight(0xe8eeff, 0.45);
    clave.position.set(2.5, 3, 5);
    // Contraluces fríos: dibujan el filo de la silueta (como en las fotos de estudio)
    const contraI = new THREE.DirectionalLight(0xc8dcff, 2.0);
    contraI.position.set(-3.5, 2.5, -3.5);
    const contraD = new THREE.DirectionalLight(0xc8dcff, 1.6);
    contraD.position.set(3.5, 2.2, -3.2);
    escena.add(clave, contraI, contraD);
  }

  /* ---------- Sombra sobre la plataforma de la imagen de fondo ---------- */
  // Un suelo invisible que solo recoge la sombra del foco, más una sombra de contacto bajo los pies
  function crearSombra() {
    const g = new THREE.Group();
    const recibe = new THREE.Mesh(new THREE.CircleGeometry(1.6, 64), new THREE.ShadowMaterial({ opacity: 0.42, fog: false }));
    recibe.rotation.x = -Math.PI / 2;
    recibe.position.y = 0.001;
    recibe.receiveShadow = true;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const gr = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,0.85)');
    gr.addColorStop(0.45, 'rgba(0,0,0,0.38)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 128, 128);
    const contacto = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.75), new THREE.MeshBasicMaterial({
      color: 0x000000, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false, opacity: 0.75,
    }));
    contacto.rotation.x = -Math.PI / 2;
    contacto.position.y = 0.002;
    g.add(recibe, contacto);
    return { grupo: g, contacto };
  }

  /* ---------- Compuerta en la plataforma: se abre como un diafragma para irse o llegar ----------
   * Se dibuja encima de la plataforma de la imagen (achatada como ella, con su misma perspectiva).
   * Dentro del hueco, luz que sube desde abajo; al pasar el personaje, un haz de luz. */
  function crearEscotilla() {
    const u = { uLuz: U.uLuz, uTime: U.uTime, uApertura: { value: 0 }, uActivo: { value: 0 }, uBrillo: { value: 0 } };
    const g = new THREE.Group();
    g.scale.set(1, 1, 0.6);
    const tapa = new THREE.Mesh(new THREE.CircleGeometry(0.85, 128), new THREE.ShaderMaterial({
      uniforms: u, vertexShader: VS_UV, transparent: true, depthWrite: false,
      fragmentShader: `uniform vec3 uLuz; uniform float uTime; uniform float uApertura; uniform float uActivo; uniform float uBrillo;
        varying vec2 vUv;
        void main(){
          vec2 q = vUv - 0.5; float r = length(q) * 2.0;
          if (r > 1.0) discard;
          float ang = atan(q.y, q.x);
          float h = uApertura * 0.82;            // radio del hueco
          vec3 col; float a;
          if (r < h) {
            // Hueco: oscuro, con luz que sube desde el fondo
            float k = 1.0 - r / max(h, 1e-3);
            col = mix(vec3(0.004, 0.008, 0.016), uLuz * (1.2 + 2.5 * uBrillo), pow(k, 2.2) * (0.35 + 0.65 * uBrillo));
            a = 1.0;
          } else {
            // Láminas del diafragma: metal oscuro con juntas en espiral
            float junta = smoothstep(0.9, 1.0, fract(ang / 6.2831853 * 8.0 + r * 0.6));
            float bisel = smoothstep(0.0, 0.08, r - h);
            col = vec3(0.018, 0.022, 0.03) * (0.7 + 0.6 * bisel) + junta * vec3(0.12, 0.14, 0.17);
            a = uActivo * smoothstep(1.0, 0.94, r);
            float aro = exp(-pow((r - 0.965) * 70.0, 2.0)) * uActivo;   // aro de luz exterior
            col += uLuz * aro * 2.0;
            a = max(a, aro);
          }
          float filo = exp(-pow((r - h) * 90.0, 2.0)) * step(0.001, uApertura);   // filo de luz del hueco
          col += uLuz * filo * (2.5 + 2.0 * uBrillo);
          a = max(a, filo);
          gl_FragColor = vec4(col, a);
        }`,
    }));
    tapa.rotation.x = -Math.PI / 2;
    tapa.position.y = 0.004;
    // Haz de luz: más fuerte en el centro y difuminado hacia los bordes y hacia arriba
    const haz = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 2.4, 64, 1, true), new THREE.ShaderMaterial({
      uniforms: u, ...aditivo,
      vertexShader: `varying vec2 vUv; varying float vCara;
        void main(){ vUv = uv; vCara = abs(normalize(normalMatrix * normal).z);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uLuz; uniform float uBrillo; uniform float uTime; varying vec2 vUv; varying float vCara;
        void main(){
          float sube = pow(1.0 - vUv.y, 3.0);
          float vetas = 0.7 + 0.3 * sin(vUv.x * 62.83 + uTime * 3.0) * sin(vUv.y * 9.0 - uTime * 5.0);
          float a = sube * vetas * pow(vCara, 3.0) * uBrillo * 0.09;
          gl_FragColor = vec4(mix(uLuz, vec3(1.0), 0.5) * 1.3, a);
        }`,
    }));
    haz.position.y = 1.2;
    g.add(tapa, haz);
    g.visible = false;
    return { grupo: g, haz, u };
  }

  /* Secuencias de salida y llegada. Tiempos en segundos desde que empiezan:
   *   gesto: cuándo empieza la animación del cuerpo (gestos.js)
   *   apertura / activo / brillo / sombra: curvas [segundo, valor] de la compuerta y de la sombra
   *   sonidos: [segundo, tipo, volumen] · onda: cuándo sale la onda de luz al cerrarse */
  const SECUENCIAS = {
    salida: {
      dur: 5.7, gesto: 0, onda: 4.95,
      apertura: [[0, 0], [0.3, 0], [1.3, 1], [4.25, 1], [4.95, 0]],
      activo: [[0, 0], [0.3, 1], [5.05, 1], [5.6, 0]],
      brillo: [[0, 0], [0.7, 0.5], [3.6, 0.6], [3.9, 1.6], [4.3, 0.8], [4.95, 0]],
      sombra: [[0, 1], [3.1, 1], [3.3, 0]],
      sonidos: [[0.3, 'servo', 0.9], [4.9, 'golpe', 0.6]],
    },
    llegada: {
      dur: 5.5, gesto: 1.1, onda: 3.7,
      apertura: [[0, 0], [0.25, 0], [1.15, 1], [3.0, 1], [3.7, 0]],
      activo: [[0, 0], [0.2, 1], [3.85, 1], [4.4, 0]],
      brillo: [[0, 0], [0.5, 0.6], [1.2, 1.4], [2.6, 1.0], [3.2, 0.5], [3.7, 0]],
      sombra: [[0, 0], [4.0, 0], [4.4, 1]],
      sonidos: [[0.25, 'servo', 0.9], [3.66, 'golpe', 0.5]],
    },
  };
  // Valor de una curva en el segundo t (suavizado entre puntos)
  function curva(pts, t) {
    if (t <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      if (t <= pts[i][0]) {
        const [t0, v0] = pts[i - 1], [t1, v1] = pts[i];
        const u = (t - t0) / Math.max(1e-6, t1 - t0);
        return v0 + (v1 - v0) * u * u * (3 - 2 * u);
      }
    }
    return pts[pts.length - 1][1];
  }
  const secuencia = { id: null, t: 0, def: null, fin: null, gestoLanzado: false, sonados: 0, ondaHecha: false, pendiente: null };

  function lanzarSecuencia(id) {
    return new Promise(fin => {
      // Si el modelo aún no ha cargado, empieza en cuanto cargue
      if (!mixer || !gestos[id]) { secuencia.pendiente = { id, fin }; return; }
      if (secuencia.id && secuencia.fin) secuencia.fin();
      Object.assign(secuencia, { id, t: 0, def: SECUENCIAS[id], fin, gestoLanzado: false, sonados: 0, ondaHecha: false, pendiente: null });
      if (window.Sonido && Sonido.empezarGesto) Sonido.empezarGesto();
      if (id === 'llegada') fuera = true;        // aún no se ve: sube cuando se abre la compuerta
      // De frente a la cámara desde el principio
      if (raiz) { raiz.rotation.y = Math.round(raiz.rotation.y / (Math.PI * 2)) * Math.PI * 2; giroVel = 0; }
      tiempoSinTocar = -6;
    });
  }

  function avanzarSecuencia(dt) {
    const sq = secuencia;
    if (sq.congelada) return;
    if (!sq.id) { if (escotilla) escotilla.grupo.visible = false; return; }
    sq.t += dt;
    const d = sq.def, t = sq.t;
    if (!sq.gestoLanzado && t >= d.gesto) {
      sq.gestoLanzado = true;
      const g = gestos[sq.id];
      for (const k in gestos) if (gestos[k] !== g && gestos[k].accion.isRunning()) gestos[k].accion.stop();
      if (sq.id === 'llegada') {
        // Empieza ya bajo el suelo: sin fundido (si no, se vería a medio camino)
        for (const n in acciones) if (n !== 'sad_pose') acciones[n].stop();
        g.accion.reset().setEffectiveWeight(1).play();
        mixer.update(0);
        fuera = false;
      } else {
        for (const n in acciones) if (n !== 'sad_pose' && acciones[n].isRunning()) acciones[n].fadeOut(0.3);
        g.accion.reset().setEffectiveWeight(1).fadeIn(0.3).play();
      }
      gestoActual = { accion: g.accion, sonidos: g.sonidos, sonados: 0 };
    }
    // Compuerta
    const ap = curva(d.apertura, t), act = curva(d.activo, t);
    escotilla.u.uApertura.value = ap;
    escotilla.u.uActivo.value = act;
    escotilla.u.uBrillo.value = curva(d.brillo, t);
    escotilla.haz.scale.set(Math.max(ap, 0.001), 1, Math.max(ap, 0.001));
    escotilla.haz.visible = ap > 0.02;
    escotilla.grupo.visible = act > 0.001 || ap > 0.001;
    sombra.contacto.material.opacity *= curva(d.sombra, t);
    // Sonidos y onda de luz al cerrarse
    while (sq.sonados < d.sonidos.length && t >= d.sonidos[sq.sonados][0]) {
      const [, tipo, vol] = d.sonidos[sq.sonados++];
      if (window.Sonido && Sonido.gesto) Sonido.gesto(tipo, vol);
    }
    if (!sq.ondaHecha && t >= d.onda) {
      sq.ondaHecha = true;
      onda.u.uColor.value.copy(U.uLuz.value);
      onda.t = 0;
      destello = Math.max(destello, 0.35);
    }
    if (t >= d.dur) {
      if (sq.id === 'salida') fuera = true;
      const f = sq.fin;
      sq.id = null; sq.fin = null;
      escotilla.grupo.visible = false;
      if (f) f();
    }
  }

  /* ---------- Fuera del gimnasio: tras caer por la compuerta, sale al otro lado de la cristalera ----------
   * Último paso de cerrar sesión. Al otro lado del cristal (sea cual sea el paisaje) se abre otra compuerta,
   * pequeña por la distancia; el personaje sube por ella y corre 2 segundos. Mientras dura, el lienzo 3D
   * se recorta con la silueta del cristal (clase .exterior en el escenario), así queda detrás de los
   * montantes, el banderín y las plantas, como el propio paisaje.
   * Tiempos en segundos desde que empieza: */
  const EXTERIOR = {
    pieX: 640, pieY: 586,      // dónde se abre la compuerta, en píxeles de la imagen de fondo
    alto: 130,                 // lo que mide el personaje allí, en píxeles de la imagen (dentro mide 410)
    fondo: -5,                 // profundidad (z) a la que está en la escena 3D
    giro: Math.PI / 2 + 0.22,  // hacia dónde corre: a la derecha y un poco alejándose
    velocidad: 3.9,            // metros por segundo (de su tamaño) al correr
    abre: 0.45, sube: [0.95, 1.65], corre: 1.65, dur: 3.65,   // corre de 1.65 a 3.65: 2 segundos
    apertura: [[0, 0], [0.45, 0], [0.95, 1], [1.75, 1], [2.25, 0]],
    activo: [[0, 0], [0.3, 1], [2.3, 1], [2.75, 0]],
    brillo: [[0, 0], [0.7, 2.2], [1.3, 1.6], [1.75, 0.8], [2.25, 0]],
    sonidos: [[0.45, 'servo', 0.45], [0.95, 'aire', 0.5], [2.2, 'clac', 0.4]],
  };
  const exterior = { activo: false, t: 0, fin: null, sonados: 0, corriendo: false, base: null, k: 1, escotilla: null, luz: null, niebla: 0 };
  let encuadre = null;   // { s, offX, offY, w, h } del último encuadrar()

  // Punto de la escena 3D que se ve en el píxel (ix, iy) de la imagen de fondo, a la profundidad z
  function puntoDeImagen(ix, iy, z) {
    const { s, offX, offY, w, h } = encuadre;
    const nx = (offX + s * ix) / w * 2 - 1, ny = 1 - (offY + s * iy) / h * 2;
    const dir = new THREE.Vector3(nx, ny, 0.5).unproject(camara).sub(camara.position).normalize();
    return camara.position.clone().addScaledVector(dir, (z - camara.position.z) / dir.z);
  }

  function lanzarExterior() {
    return new Promise(fin => {
      if (!modelo || !encuadre || !acciones.run) { fin(); return; }
      if (!exterior.escotilla) {
        exterior.escotilla = crearEscotilla();
        escena.add(exterior.escotilla.grupo);
        // Luz que le acompaña fuera (allí no le llegan los focos del gimnasio)
        exterior.luz = new THREE.PointLight(0xe4ecff, 0, 0, 1);
        escena.add(exterior.luz);
      }
      // Dónde y a qué escala: los pies en (pieX, pieY) de la imagen y con la altura pedida
      const base = puntoDeImagen(EXTERIOR.pieX, EXTERIOR.pieY, EXTERIOR.fondo);
      const a = base.clone().project(camara), b = base.clone().add(new THREE.Vector3(0, 1, 0)).project(camara);
      const pxPorMetro = Math.abs(a.y - b.y) / 2 * encuadre.h / encuadre.s;
      const k = EXTERIOR.alto / (pxPorMetro * ALTURA_MODELO);
      Object.assign(exterior, { activo: true, t: 0, fin, sonados: 0, corriendo: false, base, k });

      const e = exterior.escotilla;
      e.grupo.position.copy(base);
      e.grupo.scale.setScalar(k);
      e.grupo.visible = false;
      raiz.position.set(base.x, base.y - 2.2 * k, base.z);   // empieza bajo el suelo de fuera
      raiz.scale.setScalar(k);
      raiz.rotation.y = 0;
      renderer.clippingPlanes[0].constant = -base.y + 0.03 * k;   // el suelo de fuera recorta lo que hay debajo
      if (fondoEl) fondoEl.classList.add('exterior');
      // Menos bruma: a esa distancia la niebla azul lo fundiría con el paisaje
      exterior.niebla = escena.fog.density;
      escena.fog.density = 0.012;
      exterior.luz.intensity = 2.6;

      // Quieto (de pie) para subir; correrá después
      for (const id in gestos) gestos[id].accion.stop();
      gestoActual = null;
      for (const n in acciones) if (n !== 'sad_pose' && n !== 'idle') acciones[n].stop();
      if (acciones.idle) acciones.idle.reset().setEffectiveWeight(1).play();
      mixer.update(0);
    });
  }

  function terminarExterior() {
    const f = exterior.fin;
    Object.assign(exterior, { activo: false, fin: null, corriendo: false });
    if (exterior.escotilla) exterior.escotilla.grupo.visible = false;
    if (acciones.run) acciones.run.stop();
    if (acciones.idle) acciones.idle.reset().setEffectiveWeight(1).play();
    raiz.position.set(0, 0, 0);
    raiz.scale.setScalar(1);
    raiz.rotation.y = 0;
    renderer.clippingPlanes[0].constant = 0.03;
    if (fondoEl) fondoEl.classList.remove('exterior');
    if (exterior.luz) exterior.luz.intensity = 0;
    if (exterior.niebla) escena.fog.density = exterior.niebla;
    fuera = true;
    if (f) f();
  }

  function avanzarExterior(dt) {
    const x = exterior, d = EXTERIOR;
    if (!x.activo) return;
    x.t += dt;
    const t = x.t, e = x.escotilla, k = x.k;
    // Compuerta de fuera
    const ap = curva(d.apertura, t), act = curva(d.activo, t);
    e.u.uApertura.value = ap;
    e.u.uActivo.value = act;
    e.u.uBrillo.value = curva(d.brillo, t);
    e.haz.scale.set(Math.max(ap, 0.001), 1, Math.max(ap, 0.001));
    e.haz.visible = ap > 0.02;
    e.grupo.visible = act > 0.001 || ap > 0.001;
    while (x.sonados < d.sonidos.length && t >= d.sonidos[x.sonados][0]) {
      const [, tipo, vol] = d.sonidos[x.sonados++];
      if (window.Sonido && Sonido.gesto) Sonido.gesto(tipo, vol);
    }
    // Sube por el hueco
    fuera = t < d.sube[0];
    const u = clamp((t - d.sube[0]) / (d.sube[1] - d.sube[0]), 0, 1);
    const sube = 1 - (1 - u) ** 3;
    if (!x.corriendo) raiz.position.y = x.base.y - 2.2 * k * (1 - sube);
    // Y corre
    if (!x.corriendo && t >= d.corre) {
      x.corriendo = true;
      raiz.position.y = x.base.y;
      const corre = acciones.run.reset().setEffectiveWeight(1).play();
      if (acciones.idle) acciones.idle.crossFadeTo(corre, 0.25, false);
    }
    if (t >= d.sube[1] - 0.2) {
      // Se gira hacia donde va a correr
      raiz.rotation.y += (d.giro - raiz.rotation.y) * (1 - Math.exp(-dt * 9));
    }
    if (x.corriendo) {
      const v = d.velocidad * k * clamp((t - d.corre) / 0.3, 0, 1);   // arranca en 0.3 s
      raiz.position.x += Math.sin(raiz.rotation.y) * v * dt;
      raiz.position.z += Math.cos(raiz.rotation.y) * v * dt;
    }
    // La luz va con él: delante, un poco por encima
    x.luz.position.set(raiz.position.x, x.base.y + 1.6 * k, raiz.position.z + 1.8 * k);
    if (t >= d.dur) terminarExterior();
  }

  /* ---------- Encuadre: la imagen de fondo y la cámara, para que los pies caigan en la plataforma ---------- */
  // Medidas en píxeles de la imagen: su tamaño, el centro de la plataforma y lo que mide el personaje de pie
  const FONDO = { ancho: 1702, alto: 924, pieX: 848, pieY: 782, altura: 410 };
  const ALTURA_MODELO = 1.78;          // metros, de los pies a la coronilla
  let fondoEl = null;
  function encuadrar(w, h) {
    // La imagen cubre todo el escenario (como "cover"), centrada en la plataforma
    const s = Math.max(w / FONDO.ancho, h / FONDO.alto);
    const offX = clamp(w / 2 - s * FONDO.pieX, w - s * FONDO.ancho, 0);
    const offY = clamp((h - s * FONDO.alto) / 2, h - s * FONDO.alto, 0);
    if (fondoEl) {
      fondoEl.style.backgroundSize = `${(s * FONDO.ancho).toFixed(1)}px ${(s * FONDO.alto).toFixed(1)}px`;
      fondoEl.style.backgroundPosition = `${offX.toFixed(1)}px ${offY.toFixed(1)}px`;
      // Para colocar cosas encima de la imagen (la lona): escala y desplazamiento del fondo
      fondoEl.style.setProperty('--fondo-s', s.toFixed(4));
      fondoEl.style.setProperty('--fondo-x', `${offX.toFixed(1)}px`);
      fondoEl.style.setProperty('--fondo-y', `${offY.toFixed(1)}px`);
    }
    encuadre = { s, offX, offY, w, h };
    const pieX = offX + s * FONDO.pieX, pieY = offY + s * FONDO.pieY;
    // Cámara fija; con el zoom el personaje mide lo que toca y con el desplazamiento sus pies caen en la plataforma
    camara.aspect = w / h;
    camara.zoom = 1;
    camara.clearViewOffset();
    camara.position.set(0, 1.12, 5.6);
    camara.lookAt(0, 0.98, 0);
    camara.updateProjectionMatrix();
    camara.updateMatrixWorld();
    const aPantalla = y => { const v = new THREE.Vector3(0, y, 0).project(camara); return [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]; };
    camara.zoom = (s * FONDO.altura) / (aPantalla(0)[1] - aPantalla(ALTURA_MODELO)[1]);
    camara.updateProjectionMatrix();
    const [qx, qy] = aPantalla(0);
    camara.setViewOffset(w, h, qx - pieX, qy - pieY, w, h);
  }

  /* ---------- Polvo en el aire (se ve en el haz de luz) y partículas de energía ---------- */
  let texBrillo = null;
  function texturaBrillo() {
    if (texBrillo) return texBrillo;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    return (texBrillo = new THREE.CanvasTexture(c));
  }
  // Suma luz sin tocar la transparencia del lienzo (así no oscurece la imagen de fondo que hay detrás)
  const aditivo = {
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor,
    blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  };
  const VS_UV = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }';

  function crearPolvo(n = 420) {
    const pos = new Float32Array(n * 3), fase = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos.set([(Math.random() - 0.5) * 3.2, Math.random() * 3, (Math.random() - 0.5) * 2.4 - 0.3], i * 3);
      fase[i] = Math.random() * 100;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ size: 0.011, map: texturaBrillo(), color: new THREE.Color(0.5, 0.52, 0.58), ...aditivo, opacity: 0.55 });
    const p = new THREE.Points(geo, mat);
    p.frustumCulled = false;
    return { puntos: p, base: pos.slice(), fase };
  }

  function crearEnergia(n = 260) {
    const pos = new Float32Array(n * 3), vel = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = 0.22 + Math.sqrt(Math.random()) * 0.38;
      pos.set([Math.cos(a) * r, Math.random() * 2.2, Math.sin(a) * r], i * 3);
      vel[i] = 0.1 + Math.random() * 0.3;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ size: 0.016, map: texturaBrillo(), ...aditivo, opacity: 0 });
    mat.color = new THREE.Color();
    const p = new THREE.Points(geo, mat);
    p.frustumCulled = false;
    return { puntos: p, vel };
  }

  /* ==================================================================
   * 5. EFECTOS DE LA TRANSFORMACIÓN
   * ================================================================== */
  function crearChispas(N = 700) {
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({ size: 0.02, map: texturaBrillo(), vertexColors: true, ...aditivo });
    const puntos = new THREE.Points(geo, mat);
    puntos.frustumCulled = false;
    puntos.renderOrder = 5;
    return { puntos, N, vel: new Float32Array(N * 3), vida: new Float32Array(N), max: new Float32Array(N), base: new Float32Array(N * 3), i: 0 };
  }

  function emitirChispas(p, n, color, fuerza = 1) {
    const c = chispas;
    if (!c) return;
    for (let k = 0; k < n; k++) {
      const i = c.i = (c.i + 1) % c.N;
      const th = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, r = Math.sqrt(1 - u * u);
      const v = (0.4 + Math.random() * 1.3) * fuerza;
      c.vel.set([Math.cos(th) * r * v, (u * 0.6 + 0.7) * v, Math.sin(th) * r * v], i * 3);
      c.puntos.geometry.attributes.position.array.set([p.x, p.y, p.z], i * 3);
      c.vida[i] = c.max[i] = 0.3 + Math.random() * 0.7;
      const blanco = Math.random() * 0.5;
      c.base.set([(color.r + (1 - color.r) * blanco) * 2, (color.g + (1 - color.g) * blanco) * 2, (color.b + (1 - color.b) * blanco) * 2], i * 3);
    }
  }

  function moverChispas(dt) {
    const c = chispas;
    const pos = c.puntos.geometry.attributes.position, col = c.puntos.geometry.attributes.color;
    for (let i = 0; i < c.N; i++) {
      if (c.vida[i] <= 0) { if (col.array[i * 3] !== 0) col.array.fill(0, i * 3, i * 3 + 3); continue; }
      c.vida[i] -= dt;
      const j = i * 3;
      c.vel[j + 1] -= 3.8 * dt;
      pos.array[j] += c.vel[j] * dt;
      pos.array[j + 1] += c.vel[j + 1] * dt;
      pos.array[j + 2] += c.vel[j + 2] * dt;
      if (pos.array[j + 1] < 0.004) { pos.array[j + 1] = 0.004; c.vel[j + 1] *= -0.35; c.vel[j] *= 0.6; c.vel[j + 2] *= 0.6; }
      const f = Math.max(c.vida[i] / c.max[i], 0) ** 1.3;
      col.array[j] = c.base[j] * f; col.array[j + 1] = c.base[j + 1] * f; col.array[j + 2] = c.base[j + 2] * f;
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  // Anillo de escaneo holográfico que recorre el cuerpo durante la transformación
  function crearAnillo() {
    const u = { uLuz: U.uLuz, uFuerza: { value: 0 }, uTime: U.uTime };
    const g = new THREE.Group();
    const banda = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.22, 96, 1, true), new THREE.ShaderMaterial({
      uniforms: u, vertexShader: VS_UV, ...aditivo,
      fragmentShader: `uniform vec3 uLuz; uniform float uFuerza; uniform float uTime; varying vec2 vUv;
        void main(){
          float a = exp(-pow((vUv.y - 0.5) * 7.0, 2.0)) * (0.55 + 0.45 * sin(vUv.x * 6.2832 * 48.0 - uTime * 9.0));
          gl_FragColor = vec4(uLuz * 1.6 + 0.4, a * 0.5 * uFuerza);
        }`,
    }));
    const disco = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.62, 96), new THREE.ShaderMaterial({
      uniforms: u, vertexShader: VS_UV, ...aditivo,
      fragmentShader: `uniform vec3 uLuz; uniform float uFuerza; varying vec2 vUv;
        void main(){
          float d = length(vUv - 0.5) * 2.0;
          float a = exp(-pow((d - 0.75) * 9.0, 2.0)) * 0.6 + step(0.985, fract(d * 18.0)) * 0.15;
          gl_FragColor = vec4(uLuz * 1.5 + 0.3, a * uFuerza);
        }`,
    }));
    disco.rotation.x = -Math.PI / 2;
    g.add(banda, disco);
    g.visible = false;
    return { grupo: g, u };
  }

  // Onda que se expande por el suelo al terminar la transformación
  function crearOnda() {
    const u = { uColor: { value: new THREE.Color() }, uFuerza: { value: 0 } };
    const m = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 128), new THREE.ShaderMaterial({
      uniforms: u, vertexShader: VS_UV, ...aditivo,
      fragmentShader: `uniform vec3 uColor; uniform float uFuerza; varying vec2 vUv;
        void main(){ float d = length(vUv - 0.5) * 2.0; gl_FragColor = vec4(uColor * 2.0, smoothstep(0.88, 1.0, d) * uFuerza); }`,
    }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.012;
    m.visible = false;
    return { malla: m, u, t: -1 };
  }

  // Disco de energía bajo los pies (forma final, mientras levita)
  function crearDiscoLevita() {
    const u = { uLuz: U.uLuz, uFuerza: { value: 0 }, uTime: U.uTime };
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.42, 96), new THREE.ShaderMaterial({
      uniforms: u, vertexShader: VS_UV, ...aditivo,
      fragmentShader: `uniform vec3 uLuz; uniform float uFuerza; uniform float uTime; varying vec2 vUv;
        void main(){
          float d = length(vUv - 0.5) * 2.0;
          float ondas = 0.5 + 0.5 * sin(d * 40.0 - uTime * 6.0);
          float a = (1.0 - smoothstep(0.0, 1.0, d)) * (0.25 + 0.35 * ondas) + exp(-pow((d - 0.9) * 30.0, 2.0)) * 0.5;
          gl_FragColor = vec4(uLuz * 1.4, a * uFuerza);
        }`,
    }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.01;
    return { malla: m, u };
  }

  /* ---------- Transformación entre etapas ---------- */
  const trans = { activa: false, t: 0, dur: 4.3, de: null, a: 1, sube: true, silencioso: false, pendiente: null, golpes: [], final: false, yIni: 0, yFin: 0 };
  let etapaVista = null;          // etapa que se ve ahora (null = nada todavía)
  let etapaNivel = 1;             // etapa que corresponde al nivel
  let etapaPrevia = null;         // etapa de la vista previa (null = sin vista previa)
  const etapaPedida = () => etapaPrevia ?? etapaNivel;
  let destello = 0;

  function ponerEstado(cual, e) {
    const pz = U['uPz' + cual].value;
    for (let i = 0; i < 16; i++) pz[i] = e !== null && i < PIEZA_DESDE.length && e >= PIEZA_DESDE[i] ? 1 : 0;
    U['uEt' + cual].value = e ?? -1;
    U['uGr' + cual].value = e === null ? 1 : GROSOR[e];
    U['uFlaco' + cual].value = e === null ? 0 : FLACO[e];
    U['uLuz' + cual].value.copy(e === null ? new THREE.Color(0, 0, 0) : colorLuz(e));
  }

  function irAEtapa(e, silencioso = false) {
    if (!modelo) return;
    if (trans.activa) { trans.pendiente = { e, silencioso }; return; }
    if (e === etapaVista) return;
    const de = etapaVista;
    Object.assign(trans, {
      activa: true, t: 0, de, a: e, sube: de === null || e > de, silencioso,
      dur: silencioso ? 2.4 : 4.4, final: false, pendiente: null,
    });
    ponerEstado('A', de);
    ponerEstado('B', e);
    Object.assign(objetivo, AJUSTES[e]);
    const alto = 1.9 * actual.escala + actual.flotar + 0.08;
    trans.yIni = trans.sube ? -0.08 : alto;
    trans.yFin = trans.sube ? alto : -0.08;
    U.uSentido.value = trans.sube ? 1 : -1;
    U.uFrente.value = trans.yIni;
    trans.golpes = [];
    if (!silencioso) {
      for (let i = 0; i < PIEZA_DESDE.length; i++) if (U.uPzA.value[i] !== U.uPzB.value[i]) trans.golpes.push(PIEZA_ALTURA[i] * actual.escala);
      trans.golpes.sort((a, b) => trans.sube ? a - b : b - a);
      if (window.Sonido) Sonido.carga(trans.sube, 1.3);
      if (alTransformar) alTransformar({ de, a: e, sube: trans.sube });
    }
    ola.t = -1;
  }

  const _v = new THREE.Vector3();
  const ROJO = new THREE.Color(1, 0.12, 0.08);
  function avanzarTransformacion(dt) {
    if (!trans.activa) return;
    trans.t += dt;
    const s = trans.silencioso;
    const t0 = s ? 0.15 : 0.95, t1 = s ? 1.9 : 3.05;
    const u = clamp((trans.t - t0) / (t1 - t0), 0, 1);
    const suave = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
    U.uFrente.value = trans.yIni + (trans.yFin - trans.yIni) * suave;
    const yF = U.uFrente.value;
    const colorT = U.uLuzB.value;

    anillo.grupo.visible = u > 0 && u < 1;
    anillo.grupo.position.y = yF;
    anillo.u.uFuerza.value = Math.sin(Math.PI * u) ** 0.5 * (s ? 0.5 : 1);

    // "Soldadura": chispas a lo largo del frente y un golpe cada vez que se cruza una pieza
    if (u > 0 && u < 1 && !s && Math.random() < 0.9) {
      const a = Math.random() * Math.PI * 2, r = 0.1 + Math.random() * 0.16;
      emitirChispas(_v.set(Math.cos(a) * r, yF, Math.sin(a) * r), 2, colorT, 0.7);
    }
    while (trans.golpes.length && (trans.sube ? yF >= trans.golpes[0] : yF <= trans.golpes[0])) {
      trans.golpes.shift();
      if (window.Sonido) Sonido.pieza(trans.a);
      for (let k = 0; k < 3; k++) {
        const a = Math.random() * Math.PI * 2;
        emitirChispas(_v.set(Math.cos(a) * 0.18, yF, Math.sin(a) * 0.18), 9, colorT, 1);
      }
    }

    if (!s) {
      U.uCarga.value = trans.t < t0 ? trans.t / t0 : trans.t < t1 ? 1 : Math.max(0, 1 - (trans.t - t1) / 1.1);
      objetivo.zoom = trans.t < t1 + 0.5 ? 1 : 0;
      if (!trans.final && trans.t >= t1) {
        trans.final = true;
        destello = trans.sube ? 1.2 : 0.7;
        onda.t = 0;
        onda.u.uColor.value.copy(trans.sube ? colorT : ROJO);
        for (let k = 0; k < 6; k++) {
          const a = Math.random() * Math.PI * 2;
          emitirChispas(_v.set(Math.cos(a) * 0.3, 0.05, Math.sin(a) * 0.3), 10, trans.sube ? colorT : ROJO, 1.3);
        }
        if (window.Sonido) Sonido.final(trans.sube, trans.a);
        if (trans.sube && trans.a >= 5) ola.t = 0.2;   // remata con una ola de energía
      }
    } else {
      U.uCarga.value = 0;
    }

    if (trans.t >= trans.dur) {
      trans.activa = false;
      etapaVista = trans.a;
      ponerEstado('A', trans.a);
      U.uFrente.value = 1e3; U.uSentido.value = 1;
      U.uCarga.value = 0;
      objetivo.zoom = 0;
      anillo.grupo.visible = false;
      tiempoSinTocar = -2;
      const p = trans.pendiente;
      trans.pendiente = null;
      if (p) irAEtapa(p.e, p.silencioso);
      else if (etapaPedida() !== etapaVista) irAEtapa(etapaPedida());
    }
  }

  /* ---------- Ola de energía: recorre el cuerpo de los pies a la cabeza (etapas VI–VIII) ---------- */
  const ola = { t: -1, espera: 8 };
  function moverOla(dt) {
    if (ola.t < 0) {
      U.uOla.value = -9;
      if (etapaVista >= 5 && !trans.activa) {
        ola.espera -= dt;
        if (ola.espera <= 0) { ola.t = 0; ola.espera = 9 + Math.random() * 7; }
      }
      return;
    }
    ola.t += dt;
    U.uOla.value = -0.2 + ola.t * 1.6 * actual.escala;
    if (ola.t > 1.6) { ola.t = -1; U.uOla.value = -9; }
  }

  /* ---------- Etapa I: la energía falla (pequeñas descargas) ---------- */
  const fallo = { espera: 1.5 };
  function moverFallos(dt) {
    if (actual.parpadeo < 0.3 || trans.activa) return;
    fallo.espera -= dt;
    if (fallo.espera > 0) return;
    fallo.espera = 1.2 + Math.random() * 2.6;
    const lista = ['Neck', 'Spine2', 'Hips'].map(n => huesos[n]).filter(Boolean);
    const h = lista[Math.floor(Math.random() * lista.length)];
    if (h) emitirChispas(h.getWorldPosition(_v).add(new THREE.Vector3((Math.random() - 0.5) * 0.2, 0, 0.08)), 6, U.uLuz.value, 0.5);
    if (window.Sonido && etapaVista === 0 && !gestoActual) Sonido.chispa(0.06);
  }

  /* ==================================================================
   * 6. POSPROCESADO: resplandor + acabado de cine
   * ================================================================== */
  const SHADER_FINAL = {
    uniforms: { tDiffuse: { value: null }, uExpo: { value: 1.0 }, uTime: { value: 0 }, uDestello: { value: 0 } },
    vertexShader: VS_UV,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse; uniform float uExpo; uniform float uTime; uniform float uDestello;
      varying vec2 vUv;
      vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
      vec3 aSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        // Ligera aberración cromática hacia los bordes
        vec2 d = vUv - 0.5;
        float ab = dot(d, d) * 0.004;
        vec3 c;
        c.r = texture2D(tDiffuse, vUv + d * ab).r;
        c.g = texture2D(tDiffuse, vUv).g;
        c.b = texture2D(tDiffuse, vUv - d * ab).b;
        // Cuánto tapa el personaje (0 = se ve la imagen de fondo tal cual)
        float a = clamp(texture2D(tDiffuse, vUv).a, 0.0, 1.0);
        c = aces(c * (uExpo + uDestello * 0.6));
        c = aSRGB(c);
        // Viñeta
        c *= 1.0 - smoothstep(0.35, 0.95, length(d * vec2(1.1, 1.0))) * 0.55;
        // Grano de película (solo sobre el personaje)
        c += (h(vUv * 1000.0 + fract(uTime) * 91.0) - 0.5) * 0.025 * a;
        // Color "premultiplicado": las luces y brillos se suman a la imagen de fondo
        gl_FragColor = vec4(max(c, 0.0), a);
      }`,
  };

  /* ==================================================================
   * 7. ARRANQUE, BUCLE Y CONTROLES
   * ================================================================== */
  function cargarModelo(cb, i = 0) {
    if (i >= MODELO_URLS.length) { cb.alError && cb.alError(); return; }
    new THREE.GLTFLoader().load(MODELO_URLS[i],
      gltf => {
        prepararModelo(gltf);
        cb.alCargar && cb.alCargar();
        // Prepara en segundo plano el cuerpo del otro sexo para que el cambio sea instantáneo
        setTimeout(() => {
          if (!perfilActual) return;
          const mujer = perfilActual.sexo === 'mujer' ? 0 : 1;
          CuerpoSDF.crear({ mujer, complexion: mujer ? 0 : 0.35 });
        }, 3000);
      },
      undefined,
      () => cargarModelo(cb, i + 1));
  }

  function iniciar(canvas, contenedor, cb = {}) {
    try {
      // Lienzo transparente: detrás se ve la imagen de fondo del escenario
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    } catch (e) {
      return false;
    }
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.physicallyCorrectLights = false;
    alTransformar = cb.alTransformar || null;

    escena = new THREE.Scene();
    escena.background = null;
    escena.fog = new THREE.FogExp2(COLOR_FONDO.getHex(), 0.045);
    camara = new THREE.PerspectiveCamera(28, 1, 0.05, 60);
    raiz = new THREE.Group();
    escena.add(raiz);
    crearEntorno();
    crearLuces();
    sombra = crearSombra();
    escena.add(sombra.grupo);
    escotilla = crearEscotilla();
    escena.add(escotilla.grupo);
    // Nada del personaje se ve por debajo del suelo: así parece que se hunde (o sale) por la compuerta
    renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.03)];
    fondoEl = contenedor;
    polvo = crearPolvo();
    escena.add(polvo.puntos);
    energia = crearEnergia();
    escena.add(energia.puntos);
    chispas = crearChispas();
    escena.add(chispas.puntos);
    anillo = crearAnillo();
    escena.add(anillo.grupo);
    onda = crearOnda();
    escena.add(onda.malla);
    discoLevita = crearDiscoLevita();
    escena.add(discoLevita.malla);

    // Posprocesado en coma flotante (para que las luces potentes no se saturen) y con antialias
    const usaBloom = !!(THREE.EffectComposer && THREE.RenderPass && THREE.UnrealBloomPass && THREE.ShaderPass);
    if (usaBloom) {
      const gl2 = renderer.capabilities.isWebGL2;
      const rt = new THREE.WebGLRenderTarget(256, 256, { type: gl2 ? THREE.HalfFloatType : THREE.UnsignedByteType });
      if (gl2) rt.samples = 4;
      compositor = new THREE.EffectComposer(renderer, rt);
      compositor.addPass(new THREE.RenderPass(escena, camara));
      bloom = new THREE.UnrealBloomPass(new THREE.Vector2(512, 512), 0.6, 0.12, 1.5);   // radio corto: brillo pegado a las luces, sin halo
      // El brillo se suma a la luz pero no a la transparencia (si no, velaría la imagen de fondo)
      Object.assign(bloom.materialCopy, {
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor,
        blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      });
      compositor.addPass(bloom);
      pasoFinal = new THREE.ShaderPass(SHADER_FINAL);
      compositor.addPass(pasoFinal);
    } else {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.outputEncoding = THREE.sRGBEncoding;
    }

    const ajustar = () => {
      const w = contenedor.clientWidth, h = contenedor.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      if (compositor) { compositor.setPixelRatio(renderer.getPixelRatio()); compositor.setSize(w, h); }
      encuadrar(w, h);
    };
    new ResizeObserver(ajustar).observe(contenedor);
    ajustar();

    canvas.addEventListener('pointerdown', e => { arrastrando = true; ultimoX = e.clientX; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => {
      if (!arrastrando) return;
      const dx = e.clientX - ultimoX;
      ultimoX = e.clientX;
      raiz.rotation.y += dx * 0.01;
      giroVel = dx * 0.6;
      tiempoSinTocar = 0;
    });
    const soltar = () => { arrastrando = false; };
    canvas.addEventListener('pointerup', soltar);
    canvas.addEventListener('pointercancel', soltar);

    reloj = new THREE.Clock();
    renderer.setAnimationLoop(animar);
    cargarModelo(cb);
    return true;
  }

  const _c = new THREE.Color();
  function animar() {
    const dt = Math.min(reloj.getDelta(), 0.05);
    const t = reloj.elapsedTime;
    U.uTime.value = t;

    const s = 1 - Math.exp(-dt * 2.5);
    for (const k in actual) actual[k] += (objetivo[k] - actual[k]) * s;
    destello *= Math.exp(-dt * 2.8);
    U.uBrillo.value = actual.brillo;
    U.uParpadeo.value = actual.parpadeo;
    // Color de luz "actual" para los efectos (mezcla según el frente de la transformación)
    _c.copy(U.uLuzA.value).lerp(U.uLuzB.value, trans.activa ? clamp((trans.t - 0.95) / 2.1, 0, 1) : 1);
    U.uLuz.value.copy(_c);
    if (bloom) bloom.strength = 0.55 + destello * 0.8 + U.uCarga.value * 0.3;
    if (pasoFinal) { pasoFinal.uniforms.uTime.value = t; pasoFinal.uniforms.uDestello.value = destello; }

    // Giro: solo si nadie lo arrastra; durante la transformación o un gesto se pone de frente
    tiempoSinTocar += dt;
    const deFrente = gestoActual && !gestoActual.prueba && !arrastrando;
    if (deFrente) tiempoSinTocar = Math.min(tiempoSinTocar, 0);
    if (exterior.activo) {
      // Fuera del gimnasio el giro lo lleva avanzarExterior()
    } else if ((trans.activa && !trans.silencioso) || deFrente) {
      const frente = Math.round(raiz.rotation.y / (Math.PI * 2)) * Math.PI * 2;
      raiz.rotation.y += (frente - raiz.rotation.y) * (1 - Math.exp(-dt * 3.5));
      giroVel = 0;
    } else if (!arrastrando) {
      raiz.rotation.y += giroVel * dt;
      giroVel *= Math.exp(-dt * 3);
      if (tiempoSinTocar > 2.5) raiz.rotation.y += dt * 0.18;
    }

    // La cámara no se mueve (está encuadrada con la imagen de fondo en encuadrar())
    // Sombra de contacto: se aclara si el personaje levita (forma final)
    sombra.contacto.material.opacity = 0.75 * clamp(1 - actual.flotar * 8, 0.35, 1);
    // Sin sesión el personaje no está: ni él, ni su sombra, ni su energía
    if (modelo) modelo.visible = !fuera;
    // (fuera del gimnasio tampoco: la sombra y la energía se quedan en la plataforma de dentro)
    sombra.grupo.visible = !fuera && !exterior.activo;
    energia.puntos.visible = !fuera && !exterior.activo;

    if (modelo) {
      modelo.scale.setScalar(actual.escala);
      modelo.position.y = actual.flotar + Math.sin(t * 1.6) * 0.012 * actual.aura;
      // Durante un gesto, la pose triste (etapa I) se aparta
      const pesoGesto = gestoActual ? gestoActual.accion.getEffectiveWeight() : 0;
      if (acciones.sad_pose) acciones.sad_pose.setEffectiveWeight(exterior.activo ? 0 : actual.triste * (1 - pesoGesto));
      if (!secuencia.congelada) mixer.update(gestoActual ? dt : dt * (0.7 + 0.3 * Math.min(actual.velocidad, 1.3)));
      sonarGesto();
      moverFallos(dt);
      moverOla(dt);
      avanzarTransformacion(dt);
    }
    avanzarSecuencia(dt);
    avanzarExterior(dt);
    if (discoLevita) {
      discoLevita.u.uFuerza.value = actual.aura;
      discoLevita.malla.visible = actual.aura > 0.02 && !fuera && !exterior.activo;
    }

    // Onda del suelo
    if (onda.t >= 0) {
      onda.t += dt;
      const k = onda.t / 1.1;
      onda.malla.visible = k < 1;
      onda.malla.scale.setScalar(0.4 + k * 2.6);
      onda.u.uFuerza.value = (1 - k) ** 1.5;
      if (k >= 1) onda.t = -1;
    }

    // Polvo: flota despacio
    const pp = polvo.puntos.geometry.attributes.position;
    for (let i = 0; i < polvo.fase.length; i++) {
      const f = polvo.fase[i] + t * 0.15;
      pp.array[i * 3] = polvo.base[i * 3] + Math.sin(f) * 0.06;
      pp.array[i * 3 + 1] = (polvo.base[i * 3 + 1] + t * 0.02 + Math.sin(f * 0.7) * 0.04) % 3;
      pp.array[i * 3 + 2] = polvo.base[i * 3 + 2] + Math.cos(f * 0.8) * 0.05;
    }
    pp.needsUpdate = true;

    // Energía que sube alrededor del cuerpo (etapas altas)
    const pe = energia.puntos.geometry.attributes.position;
    const vel = (0.6 + actual.energia) * (1 + U.uCarga.value * 2.5);
    for (let i = 0; i < energia.vel.length; i++) {
      let y = pe.getY(i) + energia.vel[i] * dt * vel;
      if (y > 2.3) y = 0;
      pe.setY(i, y);
    }
    pe.needsUpdate = true;
    energia.puntos.rotation.y = t * 0.12;
    energia.puntos.material.opacity = Math.min(1, U.uCarga.value * 0.8);
    energia.puntos.material.color.copy(U.uLuz.value).multiplyScalar(1.6);

    moverChispas(dt);

    if (compositor) compositor.render(); else renderer.render(escena, camara);
  }

  /* ==================================================================
   * 8. FUNCIONES PÚBLICAS
   * ================================================================== */
  function actualizarPerfil(perfil, hex) { aplicarPerfil(perfil, hex); }

  function actualizarNivel(nivel, silencioso = false) {
    const n = clamp(nivel, 0, 100);
    const etapa = window.Evolucion ? Evolucion.etapaDe(n) : 1;
    // Si sube o baja sin cambiar de etapa: asiente o niega con la cabeza
    if (mixer && !silencioso && nivelPrevio !== null && n !== nivelPrevio && etapa === etapaNivel && etapaPrevia === null && !trans.activa) {
      const a = acciones[n > nivelPrevio ? 'agree' : 'headShake'];
      if (a && acciones.idle) { a.reset().play(); acciones.idle.crossFadeTo(a, 0.3, false); }
    }
    nivelPrevio = n;
    etapaNivel = etapa;
    if (etapaPrevia !== null) return;
    // Si no está en el gimnasio (o está llegando), cambia de etapa al momento y sin transformación
    if (fuera || secuencia.id === 'llegada') ponerEtapaYa(etapa); else irAEtapa(etapa, silencioso);
  }

  function ponerEtapaYa(e) {
    if (!modelo) return;
    trans.activa = false; trans.pendiente = null;
    etapaVista = e;
    ponerEstado('A', e); ponerEstado('B', e);
    Object.assign(objetivo, AJUSTES[e], { zoom: 0 });
    Object.assign(actual, objetivo);
    U.uFrente.value = 1e3; U.uCarga.value = 0;
    U.uLuz.value.copy(U.uLuzB.value);
    if (anillo) anillo.grupo.visible = false;
  }

  // Cerrar sesión: se abre la plataforma, salta y cae por ella; después sale al otro lado de la
  // cristalera y corre 2 segundos. Iniciar sesión: sube levitando.
  const salir = () => (fuera ? Promise.resolve() : lanzarSecuencia('salida').then(() => new Promise(r => setTimeout(r, 400))).then(lanzarExterior));
  const llegar = () => lanzarSecuencia('llegada');
  function ponerDentro() { if (secuencia.id !== 'llegada') fuera = false; }
  function ponerFuera() { if (secuencia.id !== 'salida') fuera = true; }

  // Lanza un gesto (id de Gestos.LISTA). Devuelve false si no se puede.
  function gesto(id) {
    const g = gestos[id];
    if (!g || !mixer || fuera || secuencia.id) return false;
    if (gestoActual && gestoActual.accion.isRunning() && gestoActual.accion.time < gestoActual.accion.getClip().duration - 0.3) return false;
    for (const n in acciones) if (n !== 'sad_pose' && acciones[n].isRunning()) acciones[n].fadeOut(0.3);
    for (const k in gestos) if (gestos[k] !== g && gestos[k].accion.isRunning()) gestos[k].accion.fadeOut(0.3);
    g.accion.reset().setEffectiveWeight(1).fadeIn(0.3).play();
    gestoActual = { accion: g.accion, sonidos: g.sonidos, sonados: 0 };
    // Canal de sonido limpio: lo que quedara sonando del gesto anterior se apaga
    if (window.Sonido && Sonido.empezarGesto) Sonido.empezarGesto();
    tiempoSinTocar = Math.min(tiempoSinTocar, 0);
    return true;
  }
  function sonarGesto() {
    const g = gestoActual;
    if (!g) return;
    while (g.sonados < g.sonidos.length && g.accion.time >= g.sonidos[g.sonados][0]) {
      const [, tipo, vol] = g.sonidos[g.sonados++];
      if (window.Sonido && Sonido.gesto) Sonido.gesto(tipo, vol);
    }
  }

  function previsualizar(etapa) {
    etapaPrevia = etapa === null || etapa === undefined ? null : clamp(etapa, 0, 7);
    irAEtapa(etapaPedida());
  }

  // Solo para pruebas: pone una etapa al instante, sin transformación
  function _fijar(e, giro = 0) {
    trans.activa = false; trans.pendiente = null;
    etapaPrevia = e; etapaVista = e;
    ponerEstado('A', e); ponerEstado('B', e);
    Object.assign(objetivo, AJUSTES[e], { zoom: 0 });
    Object.assign(actual, objetivo);
    U.uFrente.value = 1e3; U.uCarga.value = 0;
    U.uLuz.value.copy(U.uLuzB.value);
    if (anillo) anillo.grupo.visible = false;
    if (raiz) { raiz.rotation.y = giro; giroVel = 0; tiempoSinTocar = -1e9; }
  }
  // Solo para pruebas: congela un gesto en el segundo t
  function _gesto(id, t) {
    const g = gestos[id];
    if (!g) return false;
    mixer.stopAllAction();
    if (acciones.sad_pose) acciones.sad_pose.play();
    g.accion.reset().play();
    g.accion.setEffectiveWeight(1);
    g.accion.time = t;
    g.accion.paused = true;
    gestoActual = { accion: g.accion, sonidos: [], sonados: 0, prueba: true };
    mixer.update(0);
    return true;
  }

  // Solo para pruebas: congela la salida o la llegada en el segundo t
  function _secuencia(id, t) {
    if (!mixer || !gestos[id]) return false;
    secuencia.congelada = false;
    fuera = id !== 'salida';
    lanzarSecuencia(id);
    const paso = 1 / 30;
    for (let x = 0; x < t; x += paso) { avanzarSecuencia(paso); mixer.update(paso); }
    secuencia.congelada = true;
    return true;
  }

  // Solo para pruebas: estado de la salida al otro lado de la cristalera
  const _exterior = () => ({ activo: exterior.activo, t: exterior.t, k: exterior.k, base: exterior.base && exterior.base.toArray(),
    raiz: raiz.position.toArray(), fuera, visible: modelo && modelo.visible, corte: renderer.clippingPlanes[0].constant, encuadre });

  window.Holograma = { iniciar, actualizarPerfil, actualizarNivel, previsualizar, gesto, salir, llegar, ponerDentro, ponerFuera, _fijar, _gesto, _secuencia, _exterior };
})();
