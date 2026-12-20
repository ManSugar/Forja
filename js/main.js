/* main.js · La lógica de la web.
 *
 *  - Sesión: hay que entrar con correo y contraseña (Firebase, ver nube.js).
 *  - Perfil: nombre, fecha de nacimiento (la edad se calcula sola), altura, peso de partida, sexo y aspecto.
 *    El peso actual es el último apuntado en «Bajar de peso» o «Ganar masa muscular».
 *  - Registro: al terminar cada semana se guarda en la nube una ficha que ya no se puede cambiar.
 *  - 6 pilares fijos (Forma física, Salud, Descanso, Estudios y trabajo, Mente y hábitos, Dinero).
 *    Cada pilar tiene una nota de 1 a 99; todos empiezan en 30.
 *  - Facetas: de 1 a 3 por pilar (plantillas o nombre libre).
 *  - Semanas: cada pilar sube o baja como mucho 6 puntos. Esos 6 se reparten entre sus facetas:
 *    1 faceta = −6 a +6 · 2 facetas = −3 a +3 cada una · 3 facetas = −2 a +2 cada una.
 *  - Nivel = media de los 6 pilares, redondeada a número entero.
 *
 * Los datos de cada usuario se guardan en Firestore (nube.js).
 */
'use strict';

/* ==================================================================
 * 1. CONFIGURACIÓN
 * ================================================================== */

const NIVEL_INICIAL = 30;      // todos los pilares empiezan aquí
const NOTA_MIN = 1, NOTA_MAX = 99;
const MAX_PILAR = 6;           // cada pilar sube o baja como mucho 6 a la semana
const MIN_FACETAS = 1, MAX_FACETAS = 3;   // facetas por pilar
const RANGO_PLANTILLA = 2;     // las plantillas traen sus tramos en la escala de −2 a +2

// Los 6 pilares, iguales para todos (en este orden salen en el radar)
const PILARES = [
  { id: 'fisica', nombre: 'Forma física' },
  { id: 'salud', nombre: 'Salud' },
  { id: 'descanso', nombre: 'Descanso' },
  { id: 'estudios', nombre: 'Estudios y trabajo' },
  { id: 'mente', nombre: 'Mente y hábitos' },
  { id: 'dinero', nombre: 'Dinero' },
];
const nombrePilar = id => PILARES.find(p => p.id === id)?.nombre || '';

// Cuánto puede dar cada faceta según cuántas tenga su pilar: 1 → ±6, 2 → ±3, 3 → ±2
const rangoPara = n => Math.floor(MAX_PILAR / clamp(n, MIN_FACETAS, MAX_FACETAS));

const ICONOS = {
  pesa: '<svg viewBox="0 0 24 24"><path d="M6.5 6v12M17.5 6v12M3 9.5v5M21 9.5v5M6.5 12h11"/></svg>',
  libro: '<svg viewBox="0 0 24 24"><path d="M2 5h7a3 3 0 0 1 3 3v12a3 3 0 0 0-3-3H2zM22 5h-7a3 3 0 0 0-3 3v12a3 3 0 0 1 3-3h7z"/></svg>',
  bascula: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 9a5 5 0 0 1 8 0M12 9l1.5-2"/></svg>',
  corazon: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-9-9a4.6 4.6 0 0 1 9-3 4.6 4.6 0 0 1 9 3c-2 4.6-9 9-9 9z"/><path d="M6 12h3l1.5-2.5 2 5L14 12h4"/></svg>',
  gota: '<svg viewBox="0 0 24 24"><path d="M12 3s6 6.4 6 11a6 6 0 0 1-12 0c0-4.6 6-11 6-11z"/></svg>',
  luna: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
  pasos: '<svg viewBox="0 0 24 24"><path d="M7 4c1.7 0 3 2 3 4.5S9 13 7.5 13 5 11.5 5 8.5 5.3 4 7 4zM6 15.5h3V18a1.5 1.5 0 0 1-3 0zM17 8c1.7 0 2 3 2 5.5S17.5 18 16 18s-2.5-2-2.5-4S15.3 8 17 8z"/></svg>',
  hucha: '<svg viewBox="0 0 24 24"><path d="M5 11a7 6 0 0 1 13-2h2v4l-2 1-1 3h-2v-1.5H9V18H7l-1-3a5 5 0 0 1-1-4z"/><path d="M10 6.5h4"/></svg>',
  pantalla: '<svg viewBox="0 0 24 24"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18.5h3"/></svg>',
  hoja: '<svg viewBox="0 0 24 24"><path d="M4 20c0-9 6-15 16-16-1 10-7 16-16 16zM4 20 12 12"/></svg>',
  check: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>',
  estrella: '<svg viewBox="0 0 24 24"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>',
  rayo: '<svg viewBox="0 0 24 24"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>',
  maletin: '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2M3 12h18"/></svg>',
  perfil: '<svg viewBox="0 0 24 24"><circle cx="12" cy="7" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/></svg>',
  semana: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 14h3"/></svg>',
  facetas: '<svg viewBox="0 0 24 24"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>',
  evolucion: '<svg viewBox="0 0 24 24"><path d="M12 3l7 4v5c0 4.5-3 8-7 9-4-1-7-4.5-7-9V7z"/><path d="M9 12l2 2 4-4"/></svg>',
  historial: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 2.6-6.4L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></svg>',
  registro: '<svg viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.5h6V4M8.5 9h7M8.5 13h7M8.5 17h4"/></svg>',
};
const ICONOS_FACETA = ['pesa', 'libro', 'bascula', 'corazon', 'gota', 'luna', 'pasos', 'hucha', 'pantalla', 'hoja', 'check', 'estrella', 'rayo', 'maletin'];

const TIPOS = {
  numero: { nombre: 'Número', ayuda: 'Apuntas un número cada semana (días, nota, horas…) y cada tramo suma o resta.' },
  cambio: { nombre: 'Cambio semanal', ayuda: 'Apuntas una medida (por ejemplo tu peso) y puntúa cuánto ha cambiado respecto a la última vez.' },
  opciones: { nombre: 'Opciones', ayuda: 'Eliges una opción de una lista (por ejemplo, cómo han salido unos análisis).' },
};

/* Plantillas de facetas: el punto de partida. Las reglas se pueden cambiar después.
 * reglas: tramos en orden; se usa el primero cuyo "hasta" sea >= que el valor.
 * resto: efecto si el valor supera el último tramo.
 * Los efectos están en la escala de −2 a +2: al usarlas se ajustan al rango de su pilar. */
const PLANTILLAS = [
  { id: 'gimnasio', pilar: 'fisica', nombre: 'Gimnasio', icono: 'pesa', tipo: 'numero', unidad: 'días', min: 0, max: 7, paso: 1,
    pregunta: '¿Cuántos días has entrenado esta semana?',
    reglas: [{ hasta: 0, delta: -2 }, { hasta: 1, delta: -1 }, { hasta: 2, delta: 0 }, { hasta: 3, delta: 1 }], resto: 2 },
  { id: 'peso-bajar', pilar: 'fisica', nombre: 'Bajar de peso', icono: 'bascula', tipo: 'cambio', unidad: 'kg', min: 20, max: 300, paso: 0.1,
    pregunta: '¿Cuánto pesas esta semana?',
    reglas: [{ hasta: -1, delta: 2 }, { hasta: -0.3, delta: 1 }, { hasta: 0.2, delta: 0 }, { hasta: 0.8, delta: -1 }], resto: -2 },
  { id: 'peso-subir', pilar: 'fisica', nombre: 'Ganar masa muscular', icono: 'bascula', tipo: 'cambio', unidad: 'kg', min: 20, max: 300, paso: 0.1,
    pregunta: '¿Cuánto pesas esta semana?',
    reglas: [{ hasta: -0.5, delta: -2 }, { hasta: -0.1, delta: -1 }, { hasta: 0.1, delta: 0 }, { hasta: 0.6, delta: 2 }], resto: 1 },
  { id: 'analitica', pilar: 'salud', nombre: 'Resultados médicos', icono: 'corazon', tipo: 'opciones',
    pregunta: '¿Cómo han salido tus análisis o tu revisión? (rellénalo solo las semanas que tengas resultados)',
    opciones: [{ texto: 'Todo en rango', delta: 2 }, { texto: 'Algún valor algo alterado', delta: 0 }, { texto: 'Varios valores alterados', delta: -1 }, { texto: 'Resultados preocupantes', delta: -2 }] },
  { id: 'colesterol', pilar: 'salud', nombre: 'Colesterol', icono: 'gota', tipo: 'numero', unidad: 'mg/dL', min: 50, max: 500, paso: 1,
    pregunta: 'Colesterol total de tu última analítica',
    reglas: [{ hasta: 199, delta: 1 }, { hasta: 239, delta: 0 }], resto: -2 },
  { id: 'glucemia', pilar: 'salud', nombre: 'Glucemia', icono: 'gota', tipo: 'numero', unidad: 'mg/dL', min: 40, max: 500, paso: 1,
    pregunta: '¿Cuál ha sido tu glucemia media esta semana?',
    reglas: [{ hasta: 159, delta: 2 }, { hasta: 180, delta: 1 }, { hasta: 200, delta: 0 }, { hasta: 220, delta: -1 }], resto: -2 },
  { id: 'tension', pilar: 'salud', nombre: 'Tensión arterial', icono: 'corazon', tipo: 'numero', unidad: 'mmHg', min: 60, max: 250, paso: 1,
    pregunta: 'Tensión sistólica (la "alta") media de la semana',
    reglas: [{ hasta: 89, delta: -1 }, { hasta: 120, delta: 1 }, { hasta: 129, delta: 0 }, { hasta: 139, delta: -1 }], resto: -2 },
  { id: 'sueno', pilar: 'descanso', nombre: 'Sueño', icono: 'luna', tipo: 'numero', unidad: 'h/noche', min: 0, max: 14, paso: 0.5,
    pregunta: '¿Cuántas horas has dormido de media cada noche?',
    reglas: [{ hasta: 5, delta: -2 }, { hasta: 6, delta: -1 }, { hasta: 6.5, delta: 0 }, { hasta: 9, delta: 1 }], resto: 0 },
  { id: 'pasos', pilar: 'fisica', nombre: 'Pasos', icono: 'pasos', tipo: 'numero', unidad: 'mil/día', min: 0, max: 50, paso: 0.5,
    pregunta: '¿Cuántos miles de pasos has dado de media al día?',
    reglas: [{ hasta: 3, delta: -2 }, { hasta: 5, delta: -1 }, { hasta: 7, delta: 0 }, { hasta: 10, delta: 1 }], resto: 2 },
  { id: 'agua', pilar: 'salud', nombre: 'Agua', icono: 'gota', tipo: 'numero', unidad: 'L/día', min: 0, max: 6, paso: 0.25,
    pregunta: '¿Cuántos litros de agua has bebido de media al día?',
    reglas: [{ hasta: 1, delta: -1 }, { hasta: 1.75, delta: 0 }], resto: 1 },
  { id: 'notas', pilar: 'estudios', nombre: 'Calificaciones', icono: 'libro', tipo: 'numero', unidad: 'sobre 10', min: 0, max: 10, paso: 0.1,
    pregunta: 'Nota media de los exámenes o entregas de esta semana (déjalo vacío si no has tenido)',
    reglas: [{ hasta: 2.9, delta: -2 }, { hasta: 4.9, delta: -1 }, { hasta: 5.9, delta: 0 }, { hasta: 7.9, delta: 1 }], resto: 2 },
  { id: 'estudio', pilar: 'estudios', nombre: 'Horas de estudio', icono: 'libro', tipo: 'numero', unidad: 'h/semana', min: 0, max: 80, paso: 0.5,
    pregunta: '¿Cuántas horas has estudiado esta semana?',
    reglas: [{ hasta: 2, delta: -2 }, { hasta: 5, delta: -1 }, { hasta: 9, delta: 0 }, { hasta: 15, delta: 1 }], resto: 2 },
  { id: 'objetivos', pilar: 'estudios', nombre: 'Objetivos de trabajo', icono: 'maletin', tipo: 'opciones',
    pregunta: '¿Has cumplido tus objetivos de trabajo de la semana?',
    opciones: [{ texto: 'Todos', delta: 2 }, { texto: 'La mayoría', delta: 1 }, { texto: 'La mitad', delta: 0 }, { texto: 'Pocos o ninguno', delta: -2 }] },
  { id: 'lectura', pilar: 'mente', nombre: 'Lectura', icono: 'libro', tipo: 'numero', unidad: 'páginas', min: 0, max: 3000, paso: 10,
    pregunta: '¿Cuántas páginas has leído esta semana?',
    reglas: [{ hasta: 0, delta: -1 }, { hasta: 49, delta: 0 }, { hasta: 149, delta: 1 }], resto: 2 },
  { id: 'pantalla', pilar: 'mente', nombre: 'Tiempo de pantalla', icono: 'pantalla', tipo: 'numero', unidad: 'h/día', min: 0, max: 24, paso: 0.5,
    pregunta: 'Media diaria de uso del móvil (míralo en los ajustes del teléfono)',
    reglas: [{ hasta: 2, delta: 2 }, { hasta: 4, delta: 1 }, { hasta: 6, delta: 0 }, { hasta: 8, delta: -1 }], resto: -2 },
  { id: 'meditacion', pilar: 'descanso', nombre: 'Meditación', icono: 'hoja', tipo: 'numero', unidad: 'días', min: 0, max: 7, paso: 1,
    pregunta: '¿Cuántos días has meditado esta semana?',
    reglas: [{ hasta: 0, delta: -1 }, { hasta: 2, delta: 0 }, { hasta: 4, delta: 1 }], resto: 2 },
  { id: 'sin-fumar', pilar: 'salud', nombre: 'Días sin fumar', icono: 'rayo', tipo: 'numero', unidad: 'días', min: 0, max: 7, paso: 1,
    pregunta: '¿Cuántos días de esta semana no has fumado?',
    reglas: [{ hasta: 3, delta: -2 }, { hasta: 5, delta: -1 }, { hasta: 6, delta: 0 }], resto: 2 },
  { id: 'habito', pilar: 'mente', nombre: 'Hábito propio', icono: 'check', tipo: 'opciones',
    pregunta: '¿Has cumplido tu hábito esta semana?',
    opciones: [{ texto: 'Sí, todos los días', delta: 2 }, { texto: 'Casi siempre', delta: 1 }, { texto: 'A medias', delta: 0 }, { texto: 'No', delta: -1 }] },
  { id: 'ahorro', pilar: 'dinero', nombre: 'Ahorro', icono: 'hucha', tipo: 'numero', unidad: '€', min: -100000, max: 100000, paso: 10,
    pregunta: '¿Cuánto has ahorrado esta semana? (en negativo si has tirado de ahorros)',
    reglas: [{ hasta: -1, delta: -2 }, { hasta: 0, delta: -1 }, { hasta: 49, delta: 0 }, { hasta: 149, delta: 1 }], resto: 2 },
];

// El cuerpo del personaje (el resto del aspecto lo marca la etapa)
const ASPECTO = [
  { id: 'sexo', etiqueta: 'Cuerpo', valores: [['hombre', 'Hombre'], ['mujer', 'Mujer']] },
];

// Color de las luces del personaje (se elige en «Perfil», en cualquier nivel). La interfaz usa siempre el cian.
const COLOR_INTERFAZ = '#39e6ff';
const COLORES = {
  blanco: { nombre: 'Blanco', hex: '#f2f8ff' },
  cian: { nombre: 'Cian', hex: '#39e6ff' },
  azul: { nombre: 'Azul', hex: '#4f8cff' },
  violeta: { nombre: 'Violeta', hex: '#a978ff' },
  verde: { nombre: 'Verde', hex: '#3dffb0' },
  oro: { nombre: 'Oro', hex: '#ffc857' },
  rosa: { nombre: 'Rosa', hex: '#ff6fbf' },
};

// Las etapas del holograma (de robot averiado a la armadura final) están en evolucion.js
const { ETAPAS, etapaDe } = window.Evolucion;

const PERFIL_DEFECTO = {
  nombre: '', nacimiento: '', altura: '', peso: '', nivelInicial: NIVEL_INICIAL,
  sexo: 'hombre', color: 'blanco',
};

const PESTANAS = [
  { id: 'semana', nombre: 'Semana', icono: 'semana' },
  { id: 'facetas', nombre: 'Facetas', icono: 'facetas' },
  { id: 'perfil', nombre: 'Perfil', icono: 'perfil' },
  { id: 'evolucion', nombre: 'Evolución', icono: 'evolucion' },
  { id: 'historial', nombre: 'Historial', icono: 'historial' },
  { id: 'registro', nombre: 'Registro', icono: 'registro' },
];

/* ==================================================================
 * 2. DATOS GUARDADOS
 * datos = {
 *   version: 2,
 *   configurado: true/false,
 *   alta: '2026-12-14' (lunes de la semana en que se eligieron las facetas: desde ahí se guarda el registro),
 *   perfil: {...},
 *   facetas: [ { id, pilar, rango, nombre, icono, pregunta, tipo, unidad, min, max, paso, reglas, resto, opciones } ],
 *   semanas: { '2026-W51': { lunes: '2026-12-14', valores: { idFaceta: valor }, reglas: { idFaceta: {...} } } }
 * }
 * rango: lo que puede dar la faceta ahora mismo (6, 3 o 2, según las facetas de su pilar).
 * semanas[...].reglas: copia de las reglas con las que se puntuó cada faceta esa semana.
 *   Así, si luego cambias facetas o tramos, las semanas ya apuntadas no cambian.
 * ================================================================== */

const VERSION_DATOS = 2;       // 2 = sistema de pilares
const copia = o => JSON.parse(JSON.stringify(o));
const nuevoId = () => 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// Orden de las plantillas dentro de cada pilar
const ORDEN_PLANTILLAS = ['gimnasio', 'pasos', 'peso-bajar', 'peso-subir', 'glucemia', 'colesterol', 'tension', 'analitica', 'agua', 'sin-fumar',
  'sueno', 'meditacion', 'notas', 'estudio', 'objetivos', 'lectura', 'pantalla', 'habito', 'ahorro'];
const plantillasDe = pilar => ORDEN_PLANTILLAS.map(id => PLANTILLAS.find(p => p.id === id)).filter(p => p.pilar === pilar);

function facetaDesdePlantilla(p, id) {
  const f = copia(p);
  f.plantilla = p.id;
  f.id = id || nuevoId();
  f.rango = RANGO_PLANTILLA;
  return f;
}

// Datos de un usuario nuevo
const datosVacios = () => ({ version: VERSION_DATOS, configurado: false, alta: '', inicioVisto: false, perfil: { ...PERFIL_DEFECTO }, facetas: [], semanas: {} });

// Completa lo que falte en unos datos leídos de la nube.
// Las cuentas del sistema antiguo (6 facetas sueltas) empiezan de cero: se conserva solo el perfil.
function desdeNube(d) {
  if (!d) return datosVacios();
  const perfil = { ...PERFIL_DEFECTO, ...d.perfil, nivelInicial: NIVEL_INICIAL };
  delete perfil.edad;            // antes se guardaba la edad; ahora se calcula con la fecha de nacimiento
  if (d.version !== VERSION_DATOS) return { ...datosVacios(), inicioVisto: !!d.inicioVisto, perfil };
  return { version: VERSION_DATOS, configurado: !!d.configurado, alta: d.alta || '', inicioVisto: !!d.inicioVisto, perfil,
    facetas: d.facetas || [], semanas: d.semanas || {} };
}

let datos = datosVacios();
let usuario = null;            // { uid, correo } del usuario con sesión
let animandoInicio = false;    // true mientras suena la animación del nivel 30

// Guardar en la nube: se agrupan los cambios seguidos en un solo envío
let temporizadorGuardar = null, sesionActiva = false;
function guardar() {
  if (!sesionActiva) return;
  clearTimeout(temporizadorGuardar);
  temporizadorGuardar = setTimeout(guardarYa, 700);
}
function guardarYa() {
  if (!sesionActiva || temporizadorGuardar === null) return Promise.resolve();
  clearTimeout(temporizadorGuardar); temporizadorGuardar = null;
  // El nivel se guarda aparte para enseñarlo en la lista de partidas
  const nivel = datos.inicioVisto ? calcular().nivel : null;
  return Nube.guardar(datos, nivel).catch(e => aviso(`No se ha podido guardar: ${Nube.mensajeError(e)}`));
}
document.addEventListener('visibilitychange', () => { if (document.hidden) guardarYa(); });
window.addEventListener('pagehide', guardarYa);


/* ==================================================================
 * 3. FECHAS Y SEMANAS
 * ================================================================== */

function lunesDe(fecha) {
  const d = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}
function sumarDias(fecha, n) { const d = new Date(fecha); d.setDate(d.getDate() + n); return d; }
function numeroSemana(lunes) {
  const jueves = sumarDias(lunes, 3);
  return Math.floor(Math.round((jueves - new Date(jueves.getFullYear(), 0, 1)) / 86400000) / 7) + 1;
}
// Número de semana DENTRO DE LA PARTIDA: la semana (de lunes a domingo) en que empieza es la Semana 1.
// (claveDe sigue usando la semana del año: es como se guardan los datos y no cambia.)
function inicioPartida() {
  const fechas = [datos.alta, ...Object.values(datos.semanas).map(s => s.lunes)].filter(Boolean).sort();
  return fechas.length ? lunesDe(deIso(fechas[0])) : LUNES_HOY;
}
const semanaDePartida = lunes => Math.round((lunesDe(lunes) - inicioPartida()) / (7 * 86400000)) + 1;
const claveDe = lunes => `${sumarDias(lunes, 3).getFullYear()}-W${String(numeroSemana(lunes)).padStart(2, '0')}`;
const fechaCorta = f => f.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');
const textoSemana = lunes => `${fechaCorta(lunes)} – ${fechaCorta(sumarDias(lunes, 6))}`;
const isoFecha = f => `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
const deIso = s => { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d); };

const LUNES_HOY = lunesDe(new Date());
let lunesSel = LUNES_HOY;

/* ==================================================================
 * 4. REGLAS Y NIVEL
 * ================================================================== */

const num = v => Number(v).toLocaleString('es-ES', { maximumFractionDigits: 2 });
const conSigno = v => (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v));
const formatoDelta = d => (d > 0 ? `+${d}` : d < 0 ? `−${Math.abs(d)}` : '±0');
const signo = d => (d === null || d === undefined ? '' : String(Math.sign(d)));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function leerNumero(texto) {
  const t = String(texto).trim().replace(/\s/g, '').replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

// Tramos de una faceta numérica en texto: [{ texto, delta }]
function tramos(f) {
  if (f.tipo === 'opciones') return (f.opciones || []).map(o => ({ texto: o.texto, delta: o.delta }));
  const u = f.unidad ? ` ${f.unidad}` : '';
  const fmt = v => (f.tipo === 'cambio' ? conSigno(v) : num(v));
  const r = f.reglas || [];
  // Si los tramos caen en valores "redondos" (días, páginas, notas con un decimal…) se escriben como
  // "0 días", "1–2 días", "3–4,9", "8 o más". Si no, como "Hasta…", "Más de… hasta…".
  const alineado = f.paso > 0 && r.every(t => Math.abs((t.hasta - (f.min || 0)) / f.paso - Math.round((t.hasta - (f.min || 0)) / f.paso)) < 1e-6);
  const inc = Number.isInteger(f.paso) && r.every(t => Number.isInteger(t.hasta)) ? 1 : alineado ? f.paso : null;
  if (f.tipo === 'numero' && inc) {
    const uni = v => (f.unidad ? ` ${v === 1 && /s$/.test(f.unidad) && f.unidad.length > 3 ? f.unidad.slice(0, -1) : f.unidad}` : '');
    const out = r.map((t, i) => {
      const desde = i === 0 ? Math.min(Number.isFinite(f.min) ? f.min : t.hasta, t.hasta) : Math.round((r[i - 1].hasta + inc) * 1000) / 1000;
      let texto;
      if (desde >= t.hasta) texto = `${num(t.hasta)}${uni(t.hasta)}`;
      else if (i === 0) texto = `Hasta ${num(t.hasta)}${uni(t.hasta)}`;
      else texto = `${num(desde)}–${num(t.hasta)}${uni(t.hasta)}`;
      return { texto, delta: t.delta };
    });
    const ultimo = r.length ? Math.round((r[r.length - 1].hasta + inc) * 1000) / 1000 : null;
    out.push({ texto: r.length ? `${num(ultimo)}${uni(ultimo)} o más` : 'Cualquier valor', delta: f.resto ?? 0 });
    return out;
  }
  const out = r.map((t, i) => ({
    texto: i === 0 ? `Hasta ${fmt(t.hasta)}${u}` : `Más de ${fmt(r[i - 1].hasta)} hasta ${fmt(t.hasta)}${u}`,
    delta: t.delta,
  }));
  out.push({ texto: r.length ? `Más de ${fmt(r[r.length - 1].hasta)}${u}` : 'Cualquier valor', delta: f.resto ?? 0 });
  return out;
}

// Índice del tramo que corresponde a un número
function tramoDe(f, x) {
  const r = f.reglas || [];
  const i = r.findIndex(t => x <= t.hasta);
  return i === -1 ? r.length : i;
}

// Media de los 6 pilares, siempre redondeada a número entero
const nivelDe = notas => Math.round(PILARES.reduce((suma, p) => suma + notas[p.id], 0) / PILARES.length);

/* Recorre todas las semanas en orden y calcula la nota de cada pilar y el nivel.
 * Cada faceta se puntúa con las reglas guardadas en esa semana (si las hay).
 * Devuelve { nivel, notas: { idPilar: nota },
 *   filas: [{ clave, lunes, total, nivel, pilares: { idPilar: { delta, nota } }, detalle: { idFaceta: { valor, delta, cambio, tramo } } }] } */
function calcular() {
  const notas = Object.fromEntries(PILARES.map(p => [p.id, NIVEL_INICIAL]));
  let nivel = nivelDe(notas);
  const anterior = {}; // último valor de las facetas de tipo "cambio"
  const filas = Object.keys(datos.semanas).sort().map(clave => {
    const s = datos.semanas[clave];
    const detalle = {};
    const suma = Object.fromEntries(PILARES.map(p => [p.id, 0]));
    for (const base of datos.facetas) {
      const v = s.valores ? s.valores[base.id] : undefined;
      if (v === undefined || v === null) continue;
      const f = { ...base, ...(s.reglas?.[base.id] || {}) };
      let delta = null, cambio = null, tramo = null;
      if (f.tipo === 'opciones') {
        const o = (f.opciones || [])[v];
        if (o) { delta = o.delta; tramo = v; }
      } else if (f.tipo === 'cambio') {
        if (anterior[f.id] !== undefined) {
          cambio = Math.round((v - anterior[f.id]) * 100) / 100;
          tramo = tramoDe(f, cambio);
          delta = tramos(f)[tramo].delta;
        }
        anterior[f.id] = v;
      } else {
        tramo = tramoDe(f, v);
        delta = tramos(f)[tramo].delta;
      }
      if (delta !== null) delta = clamp(delta, -f.rango, f.rango);
      detalle[f.id] = { valor: v, delta, cambio, tramo };
      if (delta !== null && suma[f.pilar] !== undefined) suma[f.pilar] += delta;
    }
    // Cada pilar: como mucho ±6 a la semana, y su nota siempre entre 1 y 99
    const pilares = {};
    for (const p of PILARES) {
      const antes = notas[p.id];
      notas[p.id] = clamp(antes + clamp(suma[p.id], -MAX_PILAR, MAX_PILAR), NOTA_MIN, NOTA_MAX);
      pilares[p.id] = { delta: notas[p.id] - antes, nota: notas[p.id] };
    }
    const nivelAntes = nivel;
    nivel = nivelDe(notas);
    return { clave, lunes: s.lunes, total: nivel - nivelAntes, nivel, pilares, detalle };
  });
  return { nivel, notas, filas };
}

/* ---------- Reparto de los 6 puntos entre las facetas de un pilar ---------- */

// Redondeo a entero (los .5 se alejan del cero, igual para positivos y negativos)
const redondear = x => (Math.sign(x) * Math.round(Math.abs(x))) || 0;

// Pasa los efectos de una faceta de su rango actual a otro (ej.: de ±2 a ±6 multiplica por 3)
function escalar(f, nuevo) {
  const viejo = f.rango || RANGO_PLANTILLA;
  if (viejo === nuevo) return f;
  const e = d => clamp(redondear((Number(d) || 0) * nuevo / viejo), -nuevo, nuevo);
  (f.reglas || []).forEach(r => { r.delta = e(r.delta); });
  (f.opciones || []).forEach(o => { o.delta = e(o.delta); });
  f.resto = e(f.resto ?? 0);
  f.rango = nuevo;
  return f;
}

// Ajusta las facetas en uso de un pilar al rango que les toca (1 → ±6, 2 → ±3, 3 → ±2)
function reajustarPilar(pilar) {
  const enUso = activas().filter(f => f.pilar === pilar);
  enUso.forEach(f => escalar(f, rangoPara(enUso.length)));
  actualizarSemanaActual();
}

// Copia de las reglas de una faceta, para guardarla dentro de una semana
const reglasCopia = f => copia({ tipo: f.tipo, reglas: f.reglas || [], resto: f.resto ?? 0, opciones: f.opciones || [], rango: f.rango });

// La semana en curso siempre se puntúa con las reglas de ahora; las pasadas se quedan como estaban
function actualizarSemanaActual() {
  const s = datos.semanas[claveDe(LUNES_HOY)];
  if (!s) return;
  s.reglas = s.reglas || {};
  for (const id of Object.keys(s.valores || {})) {
    const f = datos.facetas.find(x => x.id === id);
    if (f) s.reglas[id] = reglasCopia(f);
  }
}

const rangoDe = n => ETAPAS[etapaDe(n)].nombre;

// Último valor de una faceta "cambio" ANTES de la semana indicada
function valorAnterior(f, clave) {
  const claves = Object.keys(datos.semanas).filter(k => k < clave).sort().reverse();
  for (const k of claves) {
    const v = datos.semanas[k].valores?.[f.id];
    if (v !== undefined && v !== null) return { valor: v, clave: k, lunes: datos.semanas[k].lunes };
  }
  return null;
}

/* ==================================================================
 * 5. CAMBIAR VALORES DE LA SEMANA
 * ================================================================== */

const valorSemana = id => datos.semanas[claveDe(lunesSel)]?.valores?.[id];
// Una semana pasada está cerrada: ya se guardó en el Registro (que no se puede cambiar), así que solo se
// puede ver. Se mira la fecha real de ahora (no la de cuando se abrió la web) por si cambia la semana con
// la web abierta.
const semanaCerrada = () => claveDe(lunesSel) < claveDe(lunesDe(new Date()));

function ponerValor(id, valor) {
  if (semanaCerrada()) { aviso('Esa semana ya terminó: se puede ver, pero no cambiar'); return; }
  const clave = claveDe(lunesSel);
  const antes = calcular().nivel;
  const semana = datos.semanas[clave] || { lunes: isoFecha(lunesSel), valores: {} };
  semana.valores = semana.valores || {};
  semana.reglas = semana.reglas || {};
  if (valor === null || valor === undefined) { delete semana.valores[id]; delete semana.reglas[id]; }
  else {
    semana.valores[id] = valor;
    // Se guardan las reglas con las que se puntúa (en una semana pasada se respetan las que ya tuviera)
    const f = datos.facetas.find(x => x.id === id);
    if (!semana.reglas[id] || clave >= claveDe(LUNES_HOY)) semana.reglas[id] = reglasCopia(f);
  }
  if (Object.keys(semana.valores).length) datos.semanas[clave] = semana;
  else delete datos.semanas[clave];
  guardar();
  const despues = calcular().nivel;
  pintarCabecera();
  if (antes !== despues) aviso(`Nivel ${antes} → ${despues}`);
}

/* ==================================================================
 * 6. CABECERA Y AVISOS
 * ================================================================== */

const $ = (sel, raiz = document) => raiz.querySelector(sel);
const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];
const escapar = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let nivelMostrado = null;

// Edad a partir de la fecha de nacimiento ('AAAA-MM-DD'): el día del cumpleaños sube un año
function edadDe(nacimiento, hoy = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nacimiento || '')) return null;
  const [a, m, d] = nacimiento.split('-').map(Number);
  let edad = hoy.getFullYear() - a;
  if (hoy.getMonth() + 1 < m || (hoy.getMonth() + 1 === m && hoy.getDate() < d)) edad--;
  return edad >= 0 && edad < 130 ? edad : null;
}

/* Peso de una semana: el último apuntado (hasta esa semana) en «Bajar de peso» o «Ganar masa muscular».
 * Si todavía no hay ninguno, el peso de partida del perfil. */
const PLANTILLAS_PESO = ['peso-bajar', 'peso-subir'];
function pesoEn(clave) {
  const ids = datos.facetas.filter(f => PLANTILLAS_PESO.includes(f.plantilla)).map(f => f.id);
  const claves = Object.keys(datos.semanas).filter(k => k <= clave).sort().reverse();
  for (const k of claves) {
    for (const id of ids) {
      const v = datos.semanas[k].valores?.[id];
      if (Number.isFinite(v)) return v;
    }
  }
  const partida = leerNumero(datos.perfil.peso ?? '');
  return Number.isFinite(partida) ? partida : null;
}
const pesoActual = () => pesoEn(claveDe(LUNES_HOY));

// Edad, altura, peso actual y sexo, en pequeño bajo el nombre
function textoDatos(p) {
  const partes = [];
  const edad = edadDe(p.nacimiento);
  if (edad !== null) partes.push(`${edad} años`);
  if (p.altura) partes.push(`${p.altura} cm`);
  const peso = pesoActual();
  if (peso !== null) partes.push(`${num(peso)} kg`);
  partes.push(p.sexo === 'mujer' ? 'Mujer' : 'Hombre');
  return partes.join(' · ');
}

function pintarCabecera() {
  const calculo = calcular();
  // Hasta que se ve la animación de inicio, el holograma está a 0
  const nivel = datos.inicioVisto ? calculo.nivel : 0;
  const filas = calculo.filas;
  const nombre = datos.perfil.nombre.trim() || 'Sin nombre';
  $('#cab-nombre').textContent = nombre;
  $('#semana-actual').textContent = `SEMANA ${semanaDePartida(LUNES_HOY)} · ${textoSemana(LUNES_HOY).toUpperCase()}`;
  $('#hud-sujeto').textContent = nombre;
  $('#hud-datos').textContent = datos.perfil.nombre.trim() ? textoDatos(datos.perfil) : '';
  pintarRadar();
  $('#cab-rango').textContent = rangoDe(nivel);
  const siguiente = ETAPAS[etapaDe(nivel) + 1];
  $('#cab-proxima').textContent = siguiente
    ? `${siguiente.desde - nivel} ${siguiente.desde - nivel === 1 ? 'nivel' : 'niveles'} para «${siguiente.nombre}»`
    : 'Forma final alcanzada';
  document.documentElement.dataset.etapa = etapaDe(nivel);
  pintarMedalla();
  etapaReal = etapaDe(nivel);
  pintarGestos();
  $('#nivel-relleno').style.width = `${nivel}%`;
  $('.nivel-barra').setAttribute('aria-valuenow', nivel);
  $('#hud-sync').textContent = `${nivel}%`;
  animarNumero($('#nivel-num'), nivel, animandoInicio ? 2900 : 700);
  document.documentElement.style.setProperty('--nivel-color', nivel < 25 ? '#ff4d6d' : nivel < 45 ? '#ffb347' : 'var(--holo)');

  const fila = filas.find(f => f.clave === claveDe(LUNES_HOY));
  const chip = $('#nivel-delta');
  chip.textContent = fila ? `${formatoDelta(fila.total)} esta semana` : 'Sin datos esta semana';
  chip.dataset.signo = fila ? signo(fila.total) : '';

  // Los 6 pilares con lo que han subido o bajado esta semana
  $('#hud-semana').innerHTML = PILARES.map(p => {
    const d = fila?.pilares[p.id]?.delta;
    const tiene = d !== undefined;
    return `<div><span>${p.nombre}</span><b data-signo="${tiene ? signo(d) : ''}">${tiene ? formatoDelta(d) : '—'}</b></div>`;
  }).join('');

  pintarLona(calculo.filas);
  Holograma.actualizarNivel(nivel, !datos.inicioVisto);
}

/* ---------- Lona estilo NBA: etapas superadas ----------
 * Una etapa cuenta como superada cuando pasas de ella a la siguiente (como empiezas en el nivel 30,
 * Chatarra solo aparece si bajas a ella y vuelves a subir). Si bajas a una etapa, esa y las de
 * encima dejan de estar superadas. Se guarda la semana en que se superó cada una. */
function etapasSuperadas(filas) {
  if (!datos.inicioVisto) return [];
  const superadas = new Map();   // etapa → clave de la semana
  let etapa = etapaDe(NIVEL_INICIAL);
  for (const f of filas) {
    const e = etapaDe(f.nivel);
    if (e > etapa) for (let i = etapa; i < e; i++) superadas.set(i, f.clave);
    else if (e < etapa) for (const i of [...superadas.keys()]) if (i >= e) superadas.delete(i);
    etapa = e;
  }
  return [...superadas].sort((a, b) => b[0] - a[0]);   // la más reciente (la más alta) arriba
}

// Nombre de la partida arriba en la lona (más pequeño si es largo, para que quepa)
function pintarNombreLona() {
  const el = $('#lona-nombre');
  const nombre = partidaActual?.nombre || '';
  el.hidden = !nombre;
  el.textContent = nombre;
  el.style.setProperty('--tam', nombre.length <= 12 ? 0.95 : nombre.length <= 20 ? 0.78 : 0.64);
}
// La lona de etapas deja arriba el hueco justo para el nombre (una o dos líneas, según quepa)
if (window.ResizeObserver) {
  new ResizeObserver(() => $('#lona').style.setProperty('--alto-nombre', $('#lona-nombre').offsetHeight + 'px')).observe($('#lona-nombre'));
}

let lonaVista = null;
function pintarLona(filas) {
  pintarNombreLona();
  const lista = etapasSuperadas(filas);
  const clave = JSON.stringify(lista);
  if (clave === lonaVista) return;
  lonaVista = clave;
  const el = $('#lona');
  el.classList.toggle('con-etapas', lista.length > 0);
  el.innerHTML = lista.length ? `
    <div class="lona-tela">
      <div class="lona-cab">ETAPAS<small>SUPERADAS</small></div>
      <div class="lona-raya"></div>
      <ol class="lona-lista ${lista.length <= 2 ? 'una' : ''}">
        ${lista.map(([i, semana]) => {
          const [anio, num] = semana.split('-W');
          return `<li><span class="lona-medalla">${Medallas.html(i)}</span>
            <span class="lona-semana">SEM ${Number(num)} <small>${anio}</small></span></li>`;
        }).join('')}
      </ol>
    </div>` : '';
}

// Botones de gestos bajo el personaje: uno nuevo por etapa (los demás, con candado).
// En la vista previa de una etapa se pueden probar los gestos de esa etapa.
const CANDADO = '<svg class="gesto-candado" viewBox="0 0 12 12" aria-hidden="true"><rect x="2" y="5.2" width="8" height="5.8" rx="1.2"/><path d="M4 5.2 V3.8 a2 2 0 0 1 4 0 V5.2" fill="none"/></svg>';
let etapaGestos = null, etapaReal = 0;
function pintarGestos() {
  const etapa = etapaPrevia ?? etapaReal;
  if (!window.Gestos || etapa === etapaGestos) return;
  etapaGestos = etapa;
  $('#gestos').innerHTML = Gestos.LISTA.map(g => {
    const libre = etapa >= g.etapa;
    return `<button type="button" class="gesto" data-gesto="${g.id}" aria-label="${libre ? g.nombre : 'Bloqueado'}" ${libre ? '' : 'disabled'}>${Gestos.icono(g.id)}${libre ? '' : CANDADO}</button>`;
  }).join('');
}
$('#gestos').addEventListener('click', e => {
  const b = e.target.closest('.gesto');
  if (!b || b.disabled) return;
  if (Holograma.gesto(b.dataset.gesto)) {
    b.classList.remove('lanzado');
    void b.offsetWidth;
    b.classList.add('lanzado');
  }
});

// Radar junto al holograma: la nota de cada pilar (de 1 a 99)
function pintarRadar() {
  const el = $('#radar');
  const listo = datos.inicioVisto && datos.configurado;
  el.hidden = !listo;
  if (!listo) return;
  const { notas } = calcular();
  $('#radar-arte').innerHTML = Radar.svg(PILARES.map(p => ({ nombre: p.nombre, valor: notas[p.id] })));
}

function animarNumero(el, destino, duracion = 700) {
  const origen = nivelMostrado ?? destino;
  nivelMostrado = destino;
  const inicio = performance.now();
  const paso = ahora => {
    const t = Math.min(1, (ahora - inicio) / duracion);
    el.textContent = Math.round(origen + (destino - origen) * (1 - (1 - t) ** 3));
    if (t < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}

let temporizadorAviso;
function aviso(texto) {
  const el = $('#aviso');
  el.textContent = texto;
  el.classList.add('visible');
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => el.classList.remove('visible'), 2200);
}

function aplicarPerfil() {
  const hex = COLOR_INTERFAZ;
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(',');
  document.documentElement.style.setProperty('--holo', hex);
  document.documentElement.style.setProperty('--holo-rgb', rgb);
  Holograma.actualizarPerfil(datos.perfil, (COLORES[datos.perfil.color] || COLORES.blanco).hex);
}

/* ==================================================================
 * 7. PANEL: PESTAÑAS Y VISTAS
 * ================================================================== */

let pestana = 'semana';
let subvista = null;     // en "Facetas": null (lista), 'galeria' o 'editor'
let borrador = null;     // faceta que se está editando
let borradorEsNueva = false;

function pintarPestanas() {
  $('#pestanas').innerHTML = PESTANAS.map(p => `
    <button class="pestana ${p.id === pestana ? 'activa' : ''}" role="tab" aria-selected="${p.id === pestana}" data-pestana="${p.id}">
      ${ICONOS[p.icono]}<span>${p.nombre}</span>
    </button>`).join('');
}

function pintarPanel() {
  const vistas = { semana: vistaSemana, facetas: vistaFacetas, perfil: vistaPerfil, evolucion: vistaEvolucion, historial: vistaHistorial, registro: vistaRegistro };
  $('#panel-cuerpo').innerHTML = `<section class="vista">${vistas[pestana]()}</section>`;
}

function irA(id) {
  pestana = id;
  subvista = null;
  pintarPestanas();
  pintarPanel();
  $('#panel-cuerpo').scrollTop = 0;
}

/* ---------- Vista: Semana ---------- */
function selectorSemana() {
  const esActual = claveDe(lunesSel) === claveDe(LUNES_HOY);
  const esPrimera = lunesSel <= inicioPartida();
  return `
    <div class="semana">
      <button data-accion="semana" data-dir="-1" aria-label="Semana anterior" ${esPrimera ? 'disabled' : ''}>‹</button>
      <div><strong>Semana ${semanaDePartida(lunesSel)}</strong><span>${esActual ? 'Esta semana · ' : ''}${textoSemana(lunesSel)}</span></div>
      <button data-accion="semana" data-dir="1" aria-label="Semana siguiente" ${esActual ? 'disabled' : ''}>›</button>
    </div>`;
}

function estadoFaceta(f) {
  const clave = claveDe(lunesSel);
  const fila = calcular().filas.find(x => x.clave === clave);
  const d = fila?.detalle[f.id];
  const v = valorSemana(f.id);
  let nota;
  if (f.tipo === 'cambio') {
    const ant = valorAnterior(f, clave);
    if (!ant) nota = v === undefined ? 'Tu primer registro será el punto de partida.' : 'Punto de partida: a partir de la próxima semana se compara con este valor.';
    else nota = `Anterior: ${num(ant.valor)} ${escapar(f.unidad)} (semana ${semanaDePartida(deIso(ant.lunes))})` +
      (d && d.cambio !== null ? ` · Cambio: <b>${conSigno(d.cambio)} ${escapar(f.unidad)}</b>` : '');
  } else if (v === undefined) {
    nota = 'Sin apuntar esta semana: no suma ni resta.';
  } else {
    nota = d && d.tramo !== null ? `Tramo: ${escapar(tramos(f)[d.tramo].texto)}` : '';
  }
  const delta = d?.delta ?? null;
  return { nota, delta };
}

function tarjetaFaceta(f) {
  const v = valorSemana(f.id);
  const { nota, delta } = estadoFaceta(f);
  const cerrada = semanaCerrada();
  const off = cerrada ? 'disabled' : '';
  let entrada;
  if (f.tipo === 'opciones') {
    entrada = `<div class="chips">${(f.opciones || []).map((o, i) =>
      `<button class="chip ${v === i ? 'activa' : ''}" data-accion="opcion" data-indice="${i}" ${off}>${escapar(o.texto)}</button>`).join('')}</div>`;
  } else {
    entrada = `
      <div class="numero">
        <button data-accion="restar" aria-label="Restar" ${off}>−</button>
        <input type="text" inputmode="decimal" autocomplete="off" data-campo="valor" value="${v === undefined ? '' : num(v).replace(/\./g, '')}" placeholder="—" aria-label="${escapar(f.nombre)}" ${off}>
        <span class="unidad">${escapar(f.unidad || '')}</span>
        <button data-accion="sumar" aria-label="Sumar" ${off}>+</button>
      </div>`;
  }
  return `
    <article class="faceta" data-faceta="${f.id}">
      <header class="faceta-cab">
        <span class="faceta-icono">${ICONOS[f.icono] || ICONOS.estrella}</span>
        <div><h3>${escapar(f.nombre)}</h3><p>${escapar(f.pregunta)}</p></div>
        <strong class="insignia" data-signo="${signo(delta)}">${delta === null ? '—' : formatoDelta(delta)}</strong>
      </header>
      ${entrada}
      <p class="faceta-nota">${nota}${v !== undefined && !cerrada ? ' <button class="enlace" data-accion="borrar-valor">Borrar</button>' : ''}</p>
    </article>`;
}

// Nota de cada pilar tras una semana (si esa semana no tiene datos, la última que haya antes)
function notasEn(clave) {
  const filas = calcular().filas.filter(x => x.clave <= clave);
  const ultima = filas[filas.length - 1];
  return Object.fromEntries(PILARES.map(p => [p.id, ultima ? ultima.pilares[p.id].nota : NIVEL_INICIAL]));
}

// Cabecera de un pilar en la semana: nombre, lo que ha subido o bajado y su nota
function cabeceraPilar(p) {
  const clave = claveDe(lunesSel);
  const fila = calcular().filas.find(x => x.clave === clave);
  const d = fila ? fila.pilares[p.id].delta : null;
  return `<h3>${p.nombre}</h3>
    <b class="pilar-delta" data-signo="${signo(d)}">${d === null ? '—' : formatoDelta(d)}</b>
    <strong class="pilar-nota">${notasEn(clave)[p.id]}</strong>`;
}

function resumenSemana() {
  const fila = calcular().filas.find(x => x.clave === claveDe(lunesSel));
  return fila
    ? `<span>Cambio de nivel</span><strong data-signo="${signo(fila.total)}">${formatoDelta(fila.total)}</strong><span class="resumen-nivel">Nivel tras la semana: <b>${fila.nivel}</b></span>`
    : '<span>Aún no has apuntado nada esta semana.</span>';
}

// Facetas en uso (las quitadas no salen en la semana, pero su historial se conserva)
const activas = () => datos.facetas.filter(f => !f.pausada);
const activasDe = pilar => activas().filter(f => f.pilar === pilar);

function vistaSemana() {
  if (!datos.configurado) {
    return '<div class="vista-cab"><h2>Tu semana</h2><p>Primero elige tus facetas.</p></div>';
  }
  return `
    <div class="vista-cab"><h2>Tu semana</h2><p>Apunta cómo te ha ido. Lo que dejes vacío cuenta 0.
      Puedes apuntar tus datos cualquier día de la semana (de lunes a domingo), pero te recomendamos hacerlo el <b>domingo</b>, que es cuando termina.</p></div>
    ${selectorSemana()}
    ${semanaCerrada() ? '<p class="semana-cerrada">🔒 Esta semana ya terminó y está guardada en tu <b>Registro</b>: puedes verla, pero no cambiarla.</p>' : ''}
    ${PILARES.map(p => `
      <section class="pilar">
        <header class="pilar-cab" data-pilar="${p.id}">${cabeceraPilar(p)}</header>
        <div class="lista">${activasDe(p.id).map(tarjetaFaceta).join('') ||
          `<p class="vacio">Sin facetas. <button class="enlace" data-accion="ir-galeria" data-pilar="${p.id}">Añade una</button></p>`}</div>
      </section>`).join('')}
    <div class="resumen" id="resumen-semana">${resumenSemana()}</div>`;
}

// Actualiza notas, insignias y totales sin repintar los campos (para no perder el foco)
function refrescarSemana() {
  for (const f of activas()) {
    const card = $(`.faceta[data-faceta="${f.id}"]`);
    if (!card) continue;
    const { nota, delta } = estadoFaceta(f);
    const ins = $('.insignia', card);
    ins.textContent = delta === null ? '—' : formatoDelta(delta);
    ins.dataset.signo = signo(delta);
    const v = valorSemana(f.id);
    $('.faceta-nota', card).innerHTML = nota + (v !== undefined ? ' <button class="enlace" data-accion="borrar-valor">Borrar</button>' : '');
  }
  for (const p of PILARES) {
    const cab = $(`.pilar-cab[data-pilar="${p.id}"]`);
    if (cab) cab.innerHTML = cabeceraPilar(p);
  }
  const r = $('#resumen-semana');
  if (r) r.innerHTML = resumenSemana();
}

/* ---------- Vista: Facetas (lista, galería y editor) ---------- */
function resumenReglas(f) {
  return tramos(f).map(t => `<span class="mini" data-signo="${signo(t.delta)}">${escapar(t.texto)} <b>${formatoDelta(t.delta)}</b></span>`).join('');
}

// Texto del rango de cada faceta según cuántas tenga el pilar
const textoRango = r => `de −${r} a +${r}`;

function vistaFacetas() {
  if (subvista === 'galeria') return vistaGaleria();
  if (subvista === 'editor') return vistaEditor();
  const quitadas = datos.facetas.filter(f => f.pausada);
  const fichaFaceta = (f, puedeQuitar) => `
        <li>
          <div class="lf-cab">
            <span class="faceta-icono">${ICONOS[f.icono] || ICONOS.estrella}</span>
            <div><strong>${escapar(f.nombre)}</strong><span>${TIPOS[f.tipo].nombre}${f.unidad && f.tipo !== 'opciones' ? ' · ' + escapar(f.unidad) : ''}</span></div>
            <button class="boton-sec" data-accion="editar" data-id="${f.id}">Editar</button>
            ${puedeQuitar ? `<button class="boton-sec" data-accion="quitar-faceta" data-id="${f.id}">Quitar</button>` : ''}
          </div>
          <div class="lf-reglas">${resumenReglas(f)}</div>
        </li>`;
  return `
    <div class="vista-cab">
      <h2>Tus facetas</h2>
      <p>En cada pilar eliges de ${MIN_FACETAS} a ${MAX_FACETAS} facetas. Cada pilar sube o baja como mucho ${MAX_PILAR} puntos a la semana, repartidos entre sus facetas: con 1, de −6 a +6; con 2, de −3 a +3 cada una; con 3, de −2 a +2 cada una.</p>
    </div>
    ${PILARES.map(p => {
      const lista = activasDe(p.id);
      return `
      <div class="grupo pilar-bloque">
        <span class="etq">${p.nombre} <small class="contador ${lista.length >= MIN_FACETAS ? 'ok' : ''}">${lista.length} / ${MAX_FACETAS}</small></span>
        <p class="ayuda">${lista.length ? `Cada faceta da ${textoRango(rangoPara(lista.length))} a la semana.` : 'Necesita al menos una faceta.'}</p>
        <ul class="lista-facetas">${lista.map(f => fichaFaceta(f, lista.length > MIN_FACETAS)).join('')}</ul>
        ${lista.length < MAX_FACETAS ? `<button class="boton-sec" data-accion="ir-galeria" data-pilar="${p.id}">+ Añadir faceta</button>` : ''}
      </div>`;
    }).join('')}
    ${quitadas.length ? `
      <div class="grupo quitadas">
        <span class="etq">Quitadas</span>
        <p class="ayuda">No salen en tu semana, pero guardan su historial. Puedes volver a añadirlas cuando quieras.</p>
        <ul class="lista-facetas">
          ${quitadas.map(f => `
            <li class="pausada">
              <div class="lf-cab">
                <span class="faceta-icono">${ICONOS[f.icono] || ICONOS.estrella}</span>
                <div><strong>${escapar(f.nombre)}</strong><span>${nombrePilar(f.pilar)} · ${TIPOS[f.tipo].nombre}</span></div>
                <button class="boton-sec" data-accion="reactivar-faceta" data-id="${f.id}">Volver a añadir</button>
                <button class="peligro mini-peligro" data-accion="borrar-faceta" data-id="${f.id}">Borrar</button>
              </div>
            </li>`).join('')}
        </ul>
      </div>` : ''}`;
}

// Galería para añadir una faceta a un pilar: sus plantillas o una desde cero
let pilarGaleria = null;
function vistaGaleria() {
  const pilar = pilarGaleria;
  const usadas = new Set(activas().map(f => f.plantilla));
  const enPausa = new Set(datos.facetas.filter(f => f.pausada).map(f => f.plantilla));
  return `
    <button class="volver" data-accion="volver">‹ Volver</button>
    <div class="vista-cab"><h2>Añadir faceta a «${nombrePilar(pilar)}»</h2><p>Parte de una plantilla y cámbiala a tu gusto, o crea una desde cero.</p></div>
    <button class="plantilla desde-cero" data-accion="desde-cero">
      <span class="faceta-icono">${ICONOS.estrella}</span>
      <div><strong>Crear desde cero</strong><span>Tú decides qué medir y cómo puntúa</span></div>
    </button>
    <div class="galeria">
      ${plantillasDe(pilar).map(p => `
        <button class="plantilla" data-accion="usar-plantilla" data-id="${p.id}">
          <span class="faceta-icono">${ICONOS[p.icono]}</span>
          <div><strong>${p.nombre}</strong><span>${TIPOS[p.tipo].nombre}${p.unidad ? ' · ' + p.unidad : ''}</span></div>
          ${usadas.has(p.id) ? '<em>Ya la tienes</em>' : enPausa.has(p.id) ? '<em>Quitada · recupérala</em>' : ''}
        </button>`).join('')}
    </div>`;
}

// ¿Se puede añadir otra faceta a este pilar? (máximo 3 en uso)
function hayHueco(pilar) {
  if (activasDe(pilar).length < MAX_FACETAS) return true;
  aviso(`«${nombrePilar(pilar)}» ya tiene ${MAX_FACETAS} facetas. Quita una para añadir otra.`);
  return false;
}

// Faceta con nombre libre: 5 respuestas (se pueden cambiar en «Editar»). Efectos en la escala de −2 a +2.
function facetaLibre(nombre, pilar) {
  return { id: nuevoId(), pilar, rango: RANGO_PLANTILLA, nombre, icono: 'estrella', pregunta: `¿Cómo te ha ido en «${nombre}» esta semana?`, tipo: 'opciones',
    unidad: '', min: 0, max: 100, paso: 1, reglas: [], resto: 0,
    opciones: [{ texto: 'Muy bien', delta: 2 }, { texto: 'Bien', delta: 1 }, { texto: 'Normal', delta: 0 }, { texto: 'Mal', delta: -1 }, { texto: 'Muy mal', delta: -2 }] };
}

function nuevaFacetaVacia(pilar) {
  return { id: nuevoId(), pilar, rango: RANGO_PLANTILLA, nombre: '', icono: 'estrella', pregunta: '', tipo: 'numero', unidad: '', min: 0, max: 100, paso: 1,
    reglas: [{ hasta: 0, delta: -1 }, { hasta: 5, delta: 0 }], resto: 1,
    opciones: [{ texto: 'Bien', delta: 1 }, { texto: 'Regular', delta: 0 }, { texto: 'Mal', delta: -1 }] };
}

function selectorDelta(valor, accion, extra = '') {
  return `
    <div class="delta">
      <button data-accion="${accion}" data-paso="-1" ${extra} aria-label="Restar efecto">−</button>
      <b data-signo="${signo(valor)}">${formatoDelta(valor)}</b>
      <button data-accion="${accion}" data-paso="1" ${extra} aria-label="Sumar efecto">+</button>
    </div>`;
}

function vistaEditor() {
  const f = borrador;
  const numerica = f.tipo !== 'opciones';
  const u = f.unidad ? ` ${escapar(f.unidad)}` : '';
  return `
    <button class="volver" data-accion="volver">‹ Volver</button>
    <div class="vista-cab"><h2>${borradorEsNueva ? 'Nueva faceta' : 'Editar faceta'}</h2>
      <p>Pilar: <b>${nombrePilar(f.pilar)}</b> · cada tramo puede dar ${textoRango(f.rango)}. Los cambios cuentan desde esta semana: las anteriores se quedan como estaban.</p></div>

    <label class="grupo"><span class="etq">Nombre</span>
      <input class="entrada-texto" data-campo="nombre" maxlength="32" value="${escapar(f.nombre)}" placeholder="Ej.: Correr, Inglés, Glucosa…"></label>

    <div class="grupo"><span class="etq">Icono</span>
      <div class="iconos">${ICONOS_FACETA.map(i => `<button class="icono-op ${f.icono === i ? 'activa' : ''}" data-accion="icono" data-icono="${i}" aria-label="${i}">${ICONOS[i]}</button>`).join('')}</div></div>

    <label class="grupo"><span class="etq">Pregunta de cada semana</span>
      <input class="entrada-texto" data-campo="pregunta" maxlength="140" value="${escapar(f.pregunta)}" placeholder="Ej.: ¿Cuántos kilómetros has corrido?"></label>

    <div class="grupo"><span class="etq">Tipo</span>
      <div class="chips">${Object.entries(TIPOS).map(([k, t]) => `<button class="chip ${f.tipo === k ? 'activa' : ''}" data-accion="tipo" data-tipo="${k}">${t.nombre}</button>`).join('')}</div>
      <p class="ayuda">${TIPOS[f.tipo].ayuda}</p></div>

    ${numerica ? `
      <div class="fila-campos">
        <label><span class="etq">Unidad</span><input class="entrada-texto" data-campo="unidad" maxlength="12" value="${escapar(f.unidad)}" placeholder="kg, días…"></label>
        <label><span class="etq">Mínimo</span><input class="entrada-texto" data-campo="min" inputmode="decimal" value="${num(f.min).replace(/\./g, '')}"></label>
        <label><span class="etq">Máximo</span><input class="entrada-texto" data-campo="max" inputmode="decimal" value="${num(f.max).replace(/\./g, '')}"></label>
        <label><span class="etq">Paso</span><input class="entrada-texto" data-campo="paso" inputmode="decimal" value="${num(f.paso).replace(/\./g, '')}"></label>
      </div>
      <div class="grupo"><span class="etq">Reglas ${f.tipo === 'cambio' ? '(según cuánto cambie respecto a la última vez)' : ''}</span>
        ${f.tipo === 'cambio' ? '<p class="ayuda">Usa números negativos para bajadas. Ej.: «hasta −1» = has bajado 1 o más.</p>' : ''}
        <div class="reglas-editor">
          ${f.reglas.map((r, i) => `
            <div class="regla-fila">
              <span>${i === 0 ? 'Hasta' : 'Hasta'}</span>
              <input class="entrada-texto corta" data-campo="hasta" data-indice="${i}" inputmode="decimal" value="${num(r.hasta).replace(/\./g, '')}">
              <span class="u">${u}</span>
              ${selectorDelta(r.delta, 'delta-regla', `data-indice="${i}"`)}
              <button class="quitar" data-accion="quitar-regla" data-indice="${i}" aria-label="Quitar tramo">×</button>
            </div>`).join('')}
          <div class="regla-fila resto">
            <span>${f.reglas.length ? 'Más que eso' : 'Cualquier valor'}</span>
            ${selectorDelta(f.resto ?? 0, 'delta-resto')}
          </div>
        </div>
        <button class="boton-sec" data-accion="anadir-regla">+ Añadir tramo</button>
      </div>` : `
      <div class="grupo"><span class="etq">Opciones</span>
        <div class="reglas-editor">
          ${f.opciones.map((o, i) => `
            <div class="regla-fila">
              <input class="entrada-texto" data-campo="opcion" data-indice="${i}" maxlength="40" value="${escapar(o.texto)}" placeholder="Texto de la opción">
              ${selectorDelta(o.delta, 'delta-opcion', `data-indice="${i}"`)}
              <button class="quitar" data-accion="quitar-opcion" data-indice="${i}" aria-label="Quitar opción">×</button>
            </div>`).join('')}
        </div>
        <button class="boton-sec" data-accion="anadir-opcion">+ Añadir opción</button>
      </div>`}

    <div class="vista-previa"><span class="etq">Así puntuará</span><div class="lf-reglas">${resumenReglas(normalizar(copia(f)))}</div></div>
    <p class="error" id="error-editor" role="alert"></p>
    <div class="acciones">
      <button class="boton" data-accion="guardar-faceta">Guardar</button>
      ${borradorEsNueva ? '' : '<button class="peligro" data-accion="eliminar-faceta">Borrar del todo</button>'}
    </div>`;
}

// Ordena los tramos y limpia datos antes de guardar
function normalizar(f) {
  const lim = d => clamp(Number(d) || 0, -f.rango, f.rango);
  (f.reglas || []).forEach(r => { r.delta = lim(r.delta); });
  (f.opciones || []).forEach(o => { o.delta = lim(o.delta); });
  f.resto = lim(f.resto);
  if (f.tipo !== 'opciones') {
    f.reglas = (f.reglas || []).filter(r => Number.isFinite(r.hasta)).sort((a, b) => a.hasta - b.hasta);
    if (!Number.isFinite(f.min)) f.min = 0;
    if (!Number.isFinite(f.max)) f.max = 100;
    if (!Number.isFinite(f.paso) || f.paso <= 0) f.paso = 1;
  }
  return f;
}

function validar(f) {
  if (!f.nombre.trim()) return 'Ponle un nombre a la faceta.';
  if (f.tipo === 'opciones') {
    if ((f.opciones || []).filter(o => o.texto.trim()).length < 2) return 'Añade al menos dos opciones con texto.';
  } else {
    if (f.min >= f.max) return 'El mínimo tiene que ser menor que el máximo.';
    if ((f.reglas || []).some(r => !Number.isFinite(r.hasta))) return 'Revisa los números de los tramos.';
  }
  return '';
}

/* ---------- Vista: Perfil ---------- */
// Color de las luces del personaje (en cualquier nivel)
function bloqueAspecto(p) {
  return `
    <div class="grupo"><span class="etq">Color de tus luces</span>
      <div class="chips">${Object.entries(COLORES).map(([v, c]) => `<button class="muestra ${p.color === v ? 'activa' : ''}" data-accion="aspecto" data-opcion="color" data-valor="${v}" style="--c:${c.hex}" title="${c.nombre}" aria-label="${c.nombre}"></button>`).join('')}</div>
    </div>`;
}

// Nombre, fecha de nacimiento, altura, peso de partida y sexo: lo primero que se pide
function bloqueDatos(p, attr) {
  const campoNum = (id, etq, extra) => `
      <label class="grupo"><span class="etq">${etq}</span>
        <input class="entrada-texto" ${attr}="${id}" type="number" ${extra} placeholder="—" value="${escapar(String(p[id] ?? ''))}"></label>`;
  return `
    <label class="grupo"><span class="etq">Nombre</span>
      <input class="entrada-texto ${attr === 'data-asis' ? 'grande' : ''}" ${attr}="nombre" maxlength="24" autocomplete="off" placeholder="Tu nombre" value="${escapar(p.nombre)}"></label>
    <div class="datos-personales">
      <label class="grupo"><span class="etq">Fecha de nacimiento</span>
        <input class="entrada-texto" ${attr}="nacimiento" type="date" min="1900-01-01" max="${isoFecha(new Date())}" value="${escapar(p.nacimiento || '')}"></label>
      ${campoNum('altura', 'Altura (cm)', 'inputmode="numeric" min="80" max="250"')}
      ${campoNum('peso', 'Peso de partida (kg)', 'inputmode="decimal" min="20" max="300" step="0.1"')}
    </div>
    <div class="grupo"><span class="etq">Sexo</span>
      <div class="chips">${ASPECTO[0].valores.map(([v, t]) => `<button class="chip ${p.sexo === v ? 'activa' : ''}" data-accion="${attr === 'data-asis' ? 'asis-aspecto' : 'aspecto'}" data-opcion="sexo" data-valor="${v}">${t}</button>`).join('')}</div>
    </div>`;
}

// Edad y peso actual (se calculan solos), bajo los datos del perfil
function vistaPerfil() {
  const p = datos.perfil;
  return `
    <div class="vista-cab"><h2>Tu perfil</h2><p>Tu personaje eres tú dentro de la web: estos son tus datos.</p></div>
    <p class="sesion-info">Sesión iniciada como <b>${escapar(usuario?.correo || '')}</b>
      <br>Partida: <b>${escapar(partidaActual?.nombre || '')}</b></p>
    ${bloqueDatos(p, 'data-perfil')}
    ${bloqueAspecto(p)}
    <div class="acciones">
      <button class="boton-sec" data-accion="elegir-partida">Elegir partida</button>
      <button class="boton-sec" data-accion="cerrar-sesion">Cerrar sesión</button>
      <button class="peligro" data-accion="reiniciar-todo">Empezar de cero</button>
    </div>`;
}

/* ---------- Vista: Evolución ---------- */
let etapaPrevia = null;   // etapa que se está previsualizando (null = la tuya)

function vistaEvolucion() {
  const nivel = calcular().nivel;
  const tuya = etapaDe(nivel);
  return `
    <div class="vista-cab"><h2>Evolución</h2><p>Cada etapa tiene su forma y su medalla. Al entrar en una nueva, tu holograma se transforma en directo.</p></div>
    <ol class="etapas">
      ${ETAPAS.map((e, i) => `
        <li class="etapa ${i === tuya ? 'tuya' : ''} ${i < tuya ? 'superada' : ''} ${i === etapaPrevia ? 'viendo' : ''}">
          <span class="etapa-medalla">${Medallas.html(i)}</span>
          <div class="etapa-info">
            <strong>${e.nombre}</strong>
            <span class="etapa-rango">Nivel ${e.desde}–${e.hasta}${i === tuya ? ' · <b>Estás aquí</b>' : i > tuya ? ` · faltan ${e.desde - nivel}` : ''}</span>
          </div>
          <button class="boton-sec" data-accion="ver-etapa" data-etapa="${i}">${i === etapaPrevia ? 'Viendo' : 'Ver'}</button>
        </li>`).join('')}
    </ol>
    ${etapaPrevia !== null ? '<button class="boton" data-accion="salir-previa">Volver a mi nivel</button>' : ''}`;
}

function previsualizar(etapa) {
  etapaPrevia = etapa;
  Holograma.previsualizar(etapa);
  const aviso = $('#aviso-previa');
  aviso.hidden = etapa === null;
  if (etapa !== null) $('#aviso-previa-etapa').textContent = ETAPAS[etapa].nombre.toUpperCase();
  if (pestana === 'evolucion') pintarPanel();
  pintarMedalla();
  pintarGestos();
}

/* ---------- Medalla junto al personaje ---------- */
let medallaVista = null, medallaPendiente = false, temporizadorMedalla;
// (ya = true: la transformación ha dado su golpe final y la medalla cambia aunque estuviera esperando)
function pintarMedalla(ya) {
  // Sin una partida cargada (sesión cerrada o mientras llegan los datos de Firebase) no hay medalla:
  // si no, se veía un momento la de Chatarra al iniciar sesión
  $('#medalla').classList.toggle('sin-partida', !sesionActiva);
  if (medallaPendiente && !ya) return;
  const nivel = datos.inicioVisto ? calcular().nivel : 0;
  const etapa = etapaPrevia ?? etapaDe(nivel);
  const e = ETAPAS[etapa];
  const cinta = etapaPrevia !== null ? `${e.desde}–${e.hasta}` : `NIVEL ${nivel}`;
  const clave = `${etapa}|${cinta}`;
  if (clave === medallaVista) return;
  const cambiaEtapa = medallaVista !== null && medallaVista.split('|')[0] !== String(etapa);
  medallaVista = clave;
  const caja = $('#medalla');
  $('#medalla-arte').innerHTML = Medallas.html(etapa, cinta);
  $('#medalla-nombre').textContent = e.nombre;
  caja.dataset.etapa = etapa;
  if (cambiaEtapa) {
    caja.classList.remove('nueva');
    void caja.offsetWidth;
    caja.classList.add('nueva');
  }
}

/* ---------- Tarjeta de transformación ---------- */
let temporizadorEvo;
function mostrarEvolucion({ a, sube }) {
  const e = ETAPAS[a];
  if (animandoInicio) {     // la animación de inicio ya pone su propio texto
    clearTimeout(temporizadorMedalla);
    medallaPendiente = true;
    temporizadorMedalla = setTimeout(() => { medallaPendiente = false; pintarMedalla(true); }, 2900);
    return;
  }
  $('#evo-tag').textContent = sube ? 'EVOLUCIÓN' : 'REGRESIÓN';
  $('#evo-etapa').textContent = `ETAPA ${e.romano}`;
  $('#evo-nombre').textContent = e.nombre;
  // La medalla cambia justo en el golpe final de la transformación
  clearTimeout(temporizadorMedalla);
  medallaPendiente = true;
  temporizadorMedalla = setTimeout(() => { medallaPendiente = false; pintarMedalla(true); }, 2900);
  for (const el of [$('#evo'), $('#evo-flash')]) {
    el.dataset.sentido = sube ? 'sube' : 'baja';
    el.classList.remove('activa');
    void el.offsetWidth;            // reinicia la animación CSS
    el.classList.add('activa');
  }
  clearTimeout(temporizadorEvo);
  temporizadorEvo = setTimeout(() => $('#evo').classList.remove('activa'), 6200);
}

/* ---------- Vista: Historial ---------- */
function textoValor(f, d) {
  if (f.tipo === 'opciones') return escapar(f.opciones?.[d.valor]?.texto ?? '—');
  if (f.tipo === 'cambio') return `${num(d.valor)} ${escapar(f.unidad)}` + (d.cambio !== null ? ` (${conSigno(d.cambio)})` : ' (inicio)');
  return `${num(d.valor)} ${escapar(f.unidad)}`;
}

function vistaHistorial() {
  const { filas } = calcular();
  const cab = `<div class="vista-cab"><h2>Historial</h2><p>Cada semana registrada y cómo ha movido tus pilares y tu nivel. Todos los pilares empezaron en ${NIVEL_INICIAL}.</p></div>`;
  if (!filas.length) return `${cab}<p class="vacio">Todavía no hay semanas registradas. Rellena la pestaña «Semana» y aquí verás cómo evoluciona tu nivel.</p>`;
  return `${cab}
    <ol class="historial">
      ${filas.slice().reverse().map(fila => {
        const lunes = deIso(fila.lunes);
        return `<li>
          <div class="h-cab">
            <div><strong>Semana ${semanaDePartida(lunes)}</strong><span>${textoSemana(lunes)}</span></div>
            <b data-signo="${signo(fila.total)}">${formatoDelta(fila.total)}</b>
          </div>
          <div class="h-detalle">
            ${PILARES.map(p => `<span>${p.nombre}: <b>${fila.pilares[p.id].nota}</b> <em data-signo="${signo(fila.pilares[p.id].delta)}">${formatoDelta(fila.pilares[p.id].delta)}</em></span>`).join('')}
          </div>
          <div class="h-detalle">
            ${datos.facetas.filter(f => fila.detalle[f.id]).map(f => {
              const d = fila.detalle[f.id];
              return `<span>${escapar(f.nombre)}: ${textoValor(f, d)} <em data-signo="${signo(d.delta)}">${d.delta === null ? '' : formatoDelta(d.delta)}</em></span>`;
            }).join('')}
          </div>
          <div class="h-nivel"><div class="h-barra"><i style="width:${fila.nivel}%"></i></div><span>Nivel ${fila.nivel}</span></div>
        </li>`;
      }).join('')}
    </ol>
    <button class="peligro" data-accion="borrar-historial">Borrar todo el historial</button>`;
}

/* ---------- Vista: Registro (fichas semanales guardadas en la nube) ---------- */
function vistaRegistro() {
  const cab = `<div class="vista-cab"><h2>Registro</h2><p>Al terminar cada semana se guarda una ficha con la nota de tus 6 pilares, tu nivel y tu peso. Las fichas no se pueden cambiar ni borrar (solo se borran si borras la partida entera).</p></div>`;
  const error = errorRegistros ? `<p class="error">No se ha podido leer o guardar el registro: ${escapar(errorRegistros)} Comprueba las reglas de Firebase (los pasos están en el README).</p>` : '';
  const lista = registros.slice().sort((a, b) => (a.semana < b.semana ? 1 : -1));
  if (!lista.length) return `${cab}${error}<p class="vacio">Todavía no hay ninguna semana terminada. La primera ficha se guardará cuando empiece la semana que viene.</p>`;
  return `${cab}${error}
    <ol class="historial">
      ${lista.map(r => {
        const lunes = deIso(r.desde);
        return `<li>
          <div class="h-cab">
            <div><strong>Semana ${semanaDePartida(lunes)}</strong><span>${textoSemana(lunes)} ${lunes.getFullYear()}</span></div>
            <b>Nivel ${r.nivel}</b>
          </div>
          <div class="h-detalle">
            ${PILARES.map(p => `<span>${p.nombre}: <b>${r.pilares?.[p.id] ?? '—'}</b></span>`).join('')}
            <span>Peso: <b>${Number.isFinite(r.peso) ? `${num(r.peso)} kg` : '—'}</b></span>
          </div>
        </li>`;
      }).join('')}
    </ol>`;
}

/* ---------- Registro semanal: crear las fichas de las semanas terminadas ---------- */
let registros = [];         // fichas leídas de la nube
let errorRegistros = '';

// La ficha de una semana: fechas, nota de cada pilar, nivel y peso
function fichaDe(lunes) {
  const clave = claveDe(lunes);
  const notas = notasEn(clave);
  return { semana: clave, desde: isoFecha(lunes), hasta: isoFecha(sumarDias(lunes, 6)), pilares: notas, nivel: nivelDe(notas), peso: pesoEn(clave) };
}

// Crea las fichas que falten: desde la semana en que empezaste hasta la anterior a esta.
// Las que ya existen no se tocan (Firebase, además, no deja cambiarlas).
async function registrarSemanas() {
  if (!sesionActiva || !datos.configurado || !Nube.cargarRegistros) return;
  try {
    registros = await Nube.cargarRegistros();
    errorRegistros = '';
    const hechas = new Set(registros.map(r => r.semana));
    const inicios = [datos.alta, ...Object.values(datos.semanas).map(s => s.lunes)].filter(Boolean).sort();
    if (inicios.length) {
      let lunes = deIso(inicios[0]);
      for (let i = 0; i < 1000 && claveDe(lunes) < claveDe(LUNES_HOY); i++, lunes = sumarDias(lunes, 7)) {
        if (hechas.has(claveDe(lunes))) continue;
        const ficha = fichaDe(lunes);
        await Nube.crearRegistro(ficha.semana, ficha);
        registros.push(ficha);
      }
    }
  } catch (e) {
    errorRegistros = Nube.mensajeError(e);
  }
  if (pestana === 'registro') pintarPanel();
}

// Vuelve a poner en uso una faceta quitada (con su historial)
function reactivar(f) {
  delete f.pausada;
  reajustarPilar(f.pilar);
  guardar(); subvista = null; pintarPanel(); pintarCabecera();
  aviso(`«${f.nombre}» vuelve a estar en uso, con su historial`);
}

// Borra una faceta y todos sus datos (no se puede deshacer)
function borrarFaceta(f) {
  if (f && !f.pausada && activasDe(f.pilar).length <= MIN_FACETAS) { aviso(`«${nombrePilar(f.pilar)}» necesita al menos una faceta`); return; }
  if (!f || !confirm(`¿Borrar del todo «${f.nombre}»? Se perderá su historial y tu nivel se recalculará. Si solo quieres dejar de usarla, mejor «Quitar».`)) return;
  datos.facetas = datos.facetas.filter(x => x.id !== f.id);
  for (const s of Object.values(datos.semanas)) { if (s.valores) delete s.valores[f.id]; if (s.reglas) delete s.reglas[f.id]; }
  if (!f.pausada) reajustarPilar(f.pilar);
  guardar(); subvista = null; pintarPanel(); pintarCabecera();
}

/* ==================================================================
 * 8. EVENTOS DEL PANEL
 * ================================================================== */

$('#pestanas').addEventListener('click', e => {
  const b = e.target.closest('[data-pestana]');
  if (b) irA(b.dataset.pestana);
});

$('#cab-nombre').addEventListener('click', () => irA('perfil'));

$('#panel-cuerpo').addEventListener('click', e => {
  const b = e.target.closest('[data-accion]');
  if (!b) return;
  const d = b.dataset;
  const card = b.closest('.faceta');
  const faceta = card ? datos.facetas.find(f => f.id === card.dataset.faceta) : null;

  switch (d.accion) {
    // Semana
    case 'semana':
      lunesSel = sumarDias(lunesSel, 7 * Number(d.dir));
      pintarPanel();
      break;
    case 'opcion': {
      const i = Number(d.indice);
      ponerValor(faceta.id, valorSemana(faceta.id) === i ? null : i);
      pintarPanel();
      break;
    }
    case 'sumar':
    case 'restar': {
      const actual = valorSemana(faceta.id);
      const base = actual ?? (faceta.tipo === 'cambio' ? valorAnterior(faceta, claveDe(lunesSel))?.valor : undefined);
      // Sin valor previo: se empieza en el mínimo (o en 0 si el mínimo es negativo; o en un valor típico si es una medida)
      const inicio = faceta.min < 0 ? 0 : faceta.min;
      let v = base !== undefined ? base + (d.accion === 'sumar' ? faceta.paso : -faceta.paso)
        : faceta.tipo === 'cambio' ? Math.round(faceta.min + (faceta.max - faceta.min) * 0.2)
        : d.accion === 'sumar' ? inicio + faceta.paso : inicio;
      v = clamp(Math.round(v * 1000) / 1000, faceta.min, faceta.max);
      ponerValor(faceta.id, v);
      $('input', card).value = num(v).replace(/\./g, '');
      refrescarSemana();
      break;
    }
    case 'borrar-valor':
      ponerValor(faceta.id, null);
      pintarPanel();
      break;

    // Facetas
    case 'ir-galeria':
      pilarGaleria = d.pilar;
      if (!hayHueco(pilarGaleria)) break;
      pestana = 'facetas'; subvista = 'galeria'; pintarPestanas(); pintarPanel(); $('#panel-cuerpo').scrollTop = 0;
      break;
    case 'ir-facetas': irA('facetas'); break;
    case 'volver':
      subvista = subvista === 'editor' && borradorEsNueva ? 'galeria' : null;
      pintarPanel();
      break;
    case 'usar-plantilla': {
      const plantilla = PLANTILLAS.find(p => p.id === d.id);
      if (!hayHueco(plantilla.pilar)) break;
      const quitada = datos.facetas.find(f => f.pausada && f.plantilla === d.id);
      if (quitada) { reactivar(quitada); break; }
      // La nueva faceta ya viene ajustada al rango que tendrá el pilar con ella
      borrador = escalar(facetaDesdePlantilla(plantilla), rangoPara(activasDe(plantilla.pilar).length + 1));
      borrador.opciones = borrador.opciones || nuevaFacetaVacia(plantilla.pilar).opciones;
      borrador.reglas = borrador.reglas || [];
      borradorEsNueva = true; subvista = 'editor'; pintarPanel(); $('#panel-cuerpo').scrollTop = 0;
      break;
    }
    case 'desde-cero':
      if (!hayHueco(pilarGaleria)) break;
      borrador = escalar(nuevaFacetaVacia(pilarGaleria), rangoPara(activasDe(pilarGaleria).length + 1));
      borradorEsNueva = true; subvista = 'editor'; pintarPanel(); $('#panel-cuerpo').scrollTop = 0;
      break;
    case 'editar':
      borrador = copia(datos.facetas.find(f => f.id === d.id));
      borrador.opciones = borrador.opciones || nuevaFacetaVacia(borrador.pilar).opciones;
      borrador.reglas = borrador.reglas || [];
      borradorEsNueva = false; subvista = 'editor'; pintarPanel(); $('#panel-cuerpo').scrollTop = 0;
      break;
    case 'icono': borrador.icono = d.icono; pintarPanel(); break;
    case 'tipo': borrador.tipo = d.tipo; pintarPanel(); break;
    case 'delta-regla': borrador.reglas[d.indice].delta = clamp(borrador.reglas[d.indice].delta + Number(d.paso), -borrador.rango, borrador.rango); pintarPanel(); break;
    case 'delta-resto': borrador.resto = clamp((borrador.resto ?? 0) + Number(d.paso), -borrador.rango, borrador.rango); pintarPanel(); break;
    case 'delta-opcion': borrador.opciones[d.indice].delta = clamp(borrador.opciones[d.indice].delta + Number(d.paso), -borrador.rango, borrador.rango); pintarPanel(); break;
    case 'quitar-regla': borrador.reglas.splice(Number(d.indice), 1); pintarPanel(); break;
    case 'quitar-opcion': borrador.opciones.splice(Number(d.indice), 1); pintarPanel(); break;
    case 'anadir-regla': {
      const ult = borrador.reglas[borrador.reglas.length - 1];
      borrador.reglas.push({ hasta: ult ? ult.hasta + (borrador.paso || 1) : 0, delta: 0 });
      pintarPanel();
      break;
    }
    case 'anadir-opcion': borrador.opciones.push({ texto: '', delta: 0 }); pintarPanel(); break;
    case 'guardar-faceta': {
      const f = normalizar(copia(borrador));
      if (f.tipo === 'opciones') f.opciones = f.opciones.filter(o => o.texto.trim());
      const error = validar(f);
      if (error) { $('#error-editor').textContent = error; return; }
      if (!f.pregunta.trim()) f.pregunta = f.nombre;
      const i = datos.facetas.findIndex(x => x.id === f.id);
      if (i === -1 && !hayHueco(f.pilar)) return;
      if (i === -1) datos.facetas.push(f); else datos.facetas[i] = f;
      // Al añadir una, las demás facetas del pilar se reajustan a su nuevo rango
      if (i === -1) reajustarPilar(f.pilar); else actualizarSemanaActual();
      guardar();
      subvista = null;
      pintarPanel(); pintarCabecera();
      aviso(borradorEsNueva ? `Faceta «${f.nombre}» añadida. En «${nombrePilar(f.pilar)}» cada faceta da ${textoRango(f.rango)}` : 'Cambios guardados');
      break;
    }
    case 'eliminar-faceta':
      borrarFaceta(borrador);
      break;
    case 'borrar-faceta':
      borrarFaceta(datos.facetas.find(f => f.id === d.id));
      break;
    case 'quitar-faceta': {
      const f = datos.facetas.find(x => x.id === d.id);
      if (activasDe(f.pilar).length <= MIN_FACETAS) { aviso(`«${nombrePilar(f.pilar)}» necesita al menos una faceta`); break; }
      f.pausada = true;
      reajustarPilar(f.pilar);
      guardar(); pintarPanel(); pintarCabecera();
      aviso(`«${f.nombre}» quitada. Su historial se guarda`);
      break;
    }
    case 'reactivar-faceta': {
      const f = datos.facetas.find(x => x.id === d.id);
      if (hayHueco(f.pilar)) reactivar(f);
      break;
    }

    // Evolución
    case 'ver-etapa': previsualizar(Number(d.etapa)); break;
    case 'salir-previa': previsualizar(null); break;

    // Perfil
    case 'aspecto':
      datos.perfil[d.opcion] = d.valor;
      guardar(); aplicarPerfil(); pintarPanel();
      break;
    case 'elegir-partida':
      abrirPartidas('elegir');
      break;
    case 'cerrar-sesion':
      // Primero el personaje se va por la plataforma ("al mundo a progresar") y después se cierra la sesión
      if (document.body.classList.contains('saliendo')) break;
      guardarYa();
      document.body.classList.add('saliendo');
      Holograma.salir().then(() => {
        document.body.classList.remove('saliendo');
        Nube.salir();
      });
      break;
    case 'reiniciar-todo':
      if (!confirm('Se borrarán tu perfil, tus facetas y todo tu historial. ¿Seguro?')) return;
      datos = datosVacios();
      temporizadorGuardar = 0; guardarYa();
      empezarFlujo();
      break;

    // Historial
    case 'borrar-historial':
      if (!confirm(`¿Borrar todas las semanas? Tus pilares y tu nivel volverán a ${NIVEL_INICIAL}.`)) return;
      datos.semanas = {};
      guardar(); pintarCabecera(); pintarPanel();
      break;
  }
});

$('#panel-cuerpo').addEventListener('input', e => {
  const t = e.target, campo = t.dataset.campo;
  if (t.dataset.perfil) {
    datos.perfil[t.dataset.perfil] = t.value;
    guardar(); pintarCabecera();
    return;
  }
  if (!campo) return;

  // Valor semanal de una faceta numérica
  if (campo === 'valor') {
    const card = t.closest('.faceta');
    const f = datos.facetas.find(x => x.id === card.dataset.faceta);
    const v = leerNumero(t.value);
    if (v === undefined) return;
    ponerValor(f.id, v === null ? null : clamp(v, f.min, f.max));
    refrescarSemana();
    return;
  }

  // Editor de facetas (sin repintar, para no perder el foco)
  if (!borrador) return;
  const i = Number(t.dataset.indice);
  if (campo === 'nombre' || campo === 'pregunta' || campo === 'unidad') borrador[campo] = t.value;
  else if (['min', 'max', 'paso'].includes(campo)) { const v = leerNumero(t.value); if (v !== undefined && v !== null) borrador[campo] = v; }
  else if (campo === 'hasta') { const v = leerNumero(t.value); if (v !== undefined && v !== null) borrador.reglas[i].hasta = v; }
  else if (campo === 'opcion') borrador.opciones[i].texto = t.value;
  const vp = $('.vista-previa .lf-reglas');
  if (vp) vp.innerHTML = resumenReglas(normalizar(copia(borrador)));
});

// Al salir de un campo numérico de la semana, se muestra el valor ya ajustado
$('#panel-cuerpo').addEventListener('change', e => {
  if (e.target.dataset.campo === 'valor') {
    const card = e.target.closest('.faceta');
    const v = valorSemana(card.dataset.faceta);
    e.target.value = v === undefined ? '' : num(v).replace(/\./g, '');
  }
});

/* ==================================================================
 * 9. INICIO DE SESIÓN
 * Sin sesión no se puede usar nada: la pantalla de acceso tapa la web.
 * ================================================================== */

let modoAcceso = 'entrar';     // 'entrar' o 'registro'
let entrandoAhora = false;
let errorAlEntrar = '';        // por qué no se ha podido entrar (se enseña al volver al formulario)     // true si la sesión empieza porque se acaba de entrar con el formulario

function bloquearWeb(si) {
  for (const el of [$('.cabecera'), $('.layout')]) el.inert = si;
  document.body.classList.toggle('sin-sesion', si);
}

function pintarAcceso(error = '') {
  const registro = modoAcceso === 'registro';
  $('#acceso').innerHTML = `
    <div class="acceso-caja" role="dialog" aria-modal="true" aria-label="${registro ? 'Crear cuenta' : 'Iniciar sesión'}">
      <div class="acceso-marca">
        <span class="marca-logo" aria-hidden="true"></span>
        <span class="marca-texto"><span>PERFORMANCE</span><small>by SugarMan</small></span>
      </div>
      <h2>${registro ? 'Crear cuenta' : 'Iniciar sesión'}</h2>
      ${Nube.disponible ? '' : '<p class="error">Falta conectar Firebase: pega los datos de tu proyecto en <b>js/firebase-config.js</b> (los pasos están en el README).</p>'}
      <form class="acceso-form" id="form-acceso" novalidate>
        <label class="grupo"><span class="etq">Correo electrónico</span>
          <input class="entrada-texto" type="email" name="correo" autocomplete="email" placeholder="tu@correo.com" required></label>
        <label class="grupo"><span class="etq">Contraseña${registro ? ' (mínimo 6 caracteres)' : ''}</span>
          <input class="entrada-texto" type="password" name="clave" autocomplete="${registro ? 'new-password' : 'current-password'}" required></label>
        <p class="error" id="error-acceso" role="alert">${escapar(error)}</p>
        <button class="boton" type="submit" ${Nube.disponible ? '' : 'disabled'}>${registro ? 'Crear cuenta' : 'Entrar'}</button>
      </form>
      <p class="acceso-cambio">${registro ? '¿Ya tienes cuenta?' : '¿No tienes cuenta?'}
        <button class="enlace" type="button" data-accion="cambiar-acceso">${registro ? 'Inicia sesión' : 'Crear cuenta'}</button></p>
    </div>`;
}

// error: mensaje que se enseña en el formulario (p. ej. por qué se ha cerrado la sesión)
function mostrarAcceso(error = '') {
  bloquearWeb(true);
  $('#acceso').hidden = false;
  pintarAcceso(error);
  setTimeout(() => $('#acceso [name="correo"]')?.focus(), 50);
}

$('#acceso').addEventListener('click', e => {
  if (e.target.closest('[data-accion="cambiar-acceso"]')) {
    modoAcceso = modoAcceso === 'entrar' ? 'registro' : 'entrar';
    pintarAcceso();
    $('#acceso [name="correo"]').focus();
  }
});

$('#acceso').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target;
  const correo = form.correo.value.trim(), clave = form.clave.value;
  const error = $('#error-acceso');
  if (!correo || !clave) { error.textContent = 'Escribe tu correo y tu contraseña.'; return; }
  const boton = $('button[type="submit"]', form);
  boton.disabled = true; boton.textContent = 'Conectando…'; error.textContent = '';
  entrandoAhora = true;
  try {
    if (modoAcceso === 'registro') await Nube.registrar(correo, clave);
    else await Nube.entrar(correo, clave);
    // Lo demás lo hace Nube.alCambiarSesion
  } catch (err) {
    entrandoAhora = false;
    error.textContent = Nube.mensajeError(err);
    boton.disabled = false; boton.textContent = modoAcceso === 'registro' ? 'Crear cuenta' : 'Entrar';
  }
});

// Se llama al entrar y al salir de la sesión
async function alCambiarSesion(u) {
  usuario = u;
  if (!u) {
    Holograma.ponerFuera();
    sesionActiva = false;
    datos = datosVacios();
    partidas = []; partidaActual = null; cerrarPartidas(); pintarNombreLona();
    registros = []; errorRegistros = '';
    cerrarAsistente();
    aplicarPerfil(); pintarCabecera(); irA('semana');
    modoAcceso = 'entrar';
    mostrarAcceso(errorAlEntrar);
    errorAlEntrar = '';
    return;
  }
  // Al entrar con el formulario, el personaje llega por la plataforma; al recargar ya está dentro
  llegaAlCargar = entrandoAhora;
  entrandoAhora = false;
  try {
    const cuenta = await Nube.cargarCuenta();
    partidas = await Nube.listarPartidas();
    $('#acceso').hidden = true;
    if (cuenta.antiguo && !partidas.length) {
      // Datos del sistema de antes (sin partidas): se pasan a una primera partida con el nombre que elija
      datosAntiguos = cuenta.antiguo;
      abrirPartidas('migrar');
      return;
    }
    if (cuenta.antiguo) Nube.olvidarAntiguo().catch(() => {});   // ya se pasaron a una partida
    if (!partidas.length) { abrirPartidas('crear'); return; }
    // La última partida usada (o, si ya no existe, la usada más recientemente)
    const ultima = partidas.find(p => p.id === cuenta.ultimaPartida) || ordenarPartidas(partidas)[0];
    await cargarPartida(ultima.id);
  } catch (err) {
    // Se cierra la sesión; el mensaje se guarda para enseñarlo cuando vuelva a salir el formulario
    // (si no, al cerrarse la sesión el formulario se pintaría de nuevo y el error desaparecería)
    errorAlEntrar = `No se han podido cargar tus datos: ${Nube.mensajeError(err)}`;
    console.error('Error al cargar los datos de Firebase:', err);
    Nube.salir();
  }
}

/* ---------- Partidas (como el modo carrera: nueva / cargar / borrar) ----------
 * Cada cuenta tiene de 1 a 3 partidas; cada una con su perfil, facetas, semanas y registro.
 * La pantalla de partidas tiene tres modos:
 *   'elegir' → lista para cargar, crear o borrar (se abre con «Elegir partida» en Perfil)
 *   'crear'  → poner nombre a una partida nueva (si no hay ninguna, es obligatorio para seguir)
 *   'migrar' → hay datos del sistema de antes: se les pone nombre y pasan a la primera partida */
const MAX_PARTIDAS = 3;
const MAX_NOMBRE_PARTIDA = 30;
let partidas = [];             // [{ id, nombre, nivel, ultimoUso }] de la cuenta
let partidaActual = null;      // la partida cargada: { id, nombre }
let datosAntiguos = null;      // texto JSON de los datos de antes, mientras no se pasen a una partida
let llegaAlCargar = false;     // la próxima partida que se cargue llega con la animación de la plataforma
let modoPartidas = 'elegir';

const ordenarPartidas = lista => lista.slice().sort((a, b) => (b.ultimoUso?.getTime() || 0) - (a.ultimoUso?.getTime() || 0));
const partidaCargada = () => !!partidaActual && partidas.some(p => p.id === partidaActual.id);

// Carga una partida y la pone en uso: su personaje, sus datos y su registro
async function cargarPartida(id) {
  await guardarYa();                 // lo pendiente de la partida anterior, antes de cambiar
  await Nube.usarPartida(id);
  datos = desdeNube(await Nube.cargar());
  partidaActual = { id, nombre: partidas.find(p => p.id === id)?.nombre || '' };
  pintarNombreLona();
  sesionActiva = true;
  if (!datos.alta) { datos.alta = isoFecha(LUNES_HOY); guardar(); }   // la Semana 1 es la de su creación
  if (etapaPrevia !== null) previsualizar(null);
  registros = []; errorRegistros = '';
  lunesSel = LUNES_HOY;
  cerrarPartidas();
  $('#acceso').hidden = true;
  bloquearWeb(false);
  if (llegaAlCargar) {
    llegaAlCargar = false;
    Holograma.llegar();
    empezarFlujo();
  } else {
    // Cambio directo, sin animación: el personaje de esta partida aparece ya en su etapa
    Holograma.ponerFuera();
    empezarFlujo();
    Holograma.ponerDentro();
  }
  registrarSemanas();
}

function abrirPartidas(modo) {
  modoPartidas = modo;
  bloquearWeb(true);
  $('#partidas').hidden = false;
  pintarPartidas();
}

function cerrarPartidas() {
  $('#partidas').hidden = true;
}

function fechaUso(d) {
  return d ? d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
}

function pintarPartidas(error = '') {
  const modo = modoPartidas;
  const lista = ordenarPartidas(partidas);
  const llenas = partidas.length >= MAX_PARTIDAS;
  // Formulario para poner nombre a una partida (nueva o con los datos de antes)
  const formulario = (boton) => `
    <form class="acceso-form" id="form-partida" novalidate>
      <label class="grupo"><span class="etq">Nombre de la partida</span>
        <input class="entrada-texto" name="nombre" maxlength="${MAX_NOMBRE_PARTIDA}" autocomplete="off" placeholder="Por ejemplo: Proyecto junio" required></label>
      <p class="error" id="error-partida" role="alert">${escapar(error)}</p>
      <button class="boton" type="submit">${boton}</button>
    </form>`;
  let cuerpo;
  if (modo === 'migrar') {
    cuerpo = `
      <h2>Ponle nombre a tu partida</h2>
      <p class="vacio">Ahora puedes tener hasta ${MAX_PARTIDAS} partidas, cada una con su progreso. Todo lo que ya tenías
        (perfil, facetas, semanas y registro) pasa a tu primera partida: solo falta su nombre.</p>
      ${formulario('Guardar partida')}`;
  } else if (modo === 'crear') {
    cuerpo = `
      <h2>Nueva partida</h2>
      <p class="vacio">Ponle un nombre a tu partida. Después rellenarás tus datos dentro de ella.</p>
      ${formulario('Crear partida')}
      ${partidas.length ? '<button class="enlace" type="button" data-partida="lista">Volver a la lista</button>' : ''}`;
  } else {
    const enUso = partidaCargada() ? partidaActual.id : null;
    cuerpo = `
      <h2>Elegir partida</h2>
      <p class="vacio">${partidas.length} de ${MAX_PARTIDAS} partidas. Cada una guarda su propio progreso.</p>
      <ul class="partidas-lista">
        ${lista.map(p => `
          <li class="${p.id === enUso ? 'en-uso' : ''}">
            <div class="partida-datos">
              <strong>${escapar(p.nombre)}</strong>
              <span>Nivel <b>${p.nivel ?? '—'}</b> · Último uso: ${fechaUso(p.ultimoUso)}</span>
            </div>
            <div class="partida-botones">
              ${p.id === enUso ? '<span class="partida-etq">EN USO</span>' : `<button class="boton-sec" type="button" data-partida="cargar" data-id="${p.id}">Cargar</button>`}
              <button class="peligro" type="button" data-partida="borrar" data-id="${p.id}">Borrar</button>
            </div>
          </li>`).join('')}
      </ul>
      <p class="error" id="error-partida" role="alert">${escapar(error)}</p>
      ${llenas
        ? `<p class="vacio">Ya tienes ${MAX_PARTIDAS} partidas: borra una para crear otra.</p>`
        : '<button class="boton" type="button" data-partida="nueva">Nueva partida</button>'}
      ${enUso ? '<button class="enlace" type="button" data-partida="cerrar">Volver</button>' : '<p class="vacio">Carga una partida para seguir.</p>'}`;
  }
  $('#partidas').innerHTML = `<div class="acceso-caja partidas-caja" role="dialog" aria-modal="true" aria-label="Partidas">${cuerpo}</div>`;
  setTimeout(() => $('#partidas [name="nombre"]')?.focus(), 50);
}

// Comprueba el nombre de una partida: obligatorio, hasta 30 caracteres y distinto de los demás
function errorNombrePartida(nombre) {
  if (!nombre) return 'Escribe un nombre para la partida.';
  if (nombre.length > MAX_NOMBRE_PARTIDA) return `Como mucho ${MAX_NOMBRE_PARTIDA} caracteres.`;
  if (partidas.some(p => p.nombre.trim().toLowerCase() === nombre.toLowerCase())) return 'Ya tienes una partida con ese nombre.';
  return '';
}

$('#partidas').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target;
  const nombre = form.nombre.value.trim();
  const fallo = errorNombrePartida(nombre);
  if (fallo) { $('#error-partida').textContent = fallo; return; }
  if (modoPartidas !== 'migrar' && partidas.length >= MAX_PARTIDAS) { $('#error-partida').textContent = `Ya tienes ${MAX_PARTIDAS} partidas.`; return; }
  const boton = $('button[type="submit"]', form);
  boton.disabled = true; boton.textContent = 'Guardando…';
  try {
    let id;
    if (modoPartidas === 'migrar') {
      // El nivel de los datos de antes, para la lista de partidas
      const previos = desdeNube(JSON.parse(datosAntiguos));
      const guardados = datos; datos = previos;
      const nivel = previos.inicioVisto ? calcular().nivel : null;
      datos = guardados;
      id = await Nube.migrar(nombre, datosAntiguos, nivel);
      datosAntiguos = null;
    } else {
      id = await Nube.crearPartida(nombre);
    }
    partidas = await Nube.listarPartidas();
    await cargarPartida(id);
  } catch (err) {
    pintarPartidas(Nube.mensajeError(err));
  }
});

$('#partidas').addEventListener('click', async e => {
  const b = e.target.closest('[data-partida]');
  if (!b) return;
  const id = b.dataset.id;
  try {
    switch (b.dataset.partida) {
      case 'cerrar':
        cerrarPartidas(); bloquearWeb(false);
        break;
      case 'nueva':
        modoPartidas = 'crear'; pintarPartidas();
        break;
      case 'lista':
        modoPartidas = 'elegir'; pintarPartidas();
        break;
      case 'cargar':
        b.disabled = true; b.textContent = 'Cargando…';
        await cargarPartida(id);
        break;
      case 'borrar': {
        const p = partidas.find(x => x.id === id);
        if (!p || !confirm(`¿Borrar la partida «${p.nombre}»? Se perderá todo su progreso: perfil, facetas, semanas y registro. No se puede deshacer.`)) return;
        const esLaActual = partidaActual && partidaActual.id === id;
        if (esLaActual) {
          // Deja de guardar en ella antes de borrarla
          clearTimeout(temporizadorGuardar); temporizadorGuardar = null;
          sesionActiva = false;
          partidaActual = null;
          pintarNombreLona();
        }
        b.disabled = true; b.textContent = 'Borrando…';
        await Nube.borrarPartida(id);
        partidas = partidas.filter(x => x.id !== id);
        if (esLaActual) Holograma.ponerFuera();
        // Siempre debe haber una partida: si no queda ninguna hay que crear otra
        modoPartidas = partidas.length ? 'elegir' : 'crear';
        pintarPartidas();
        aviso(`Partida «${p.nombre}» borrada`);
        break;
      }
    }
  } catch (err) {
    pintarPartidas(Nube.mensajeError(err));
  }
});

// Según lo que le falte al usuario: perfil (+ animación) → facetas de cada pilar → la web
function empezarFlujo() {
  nivelMostrado = null;
  aplicarPerfil(); pintarCabecera(); irA('semana');
  if (!datos.perfil.nombre.trim() || !datos.inicioVisto) abrirAsistente('perfil');
  else if (!datos.configurado) abrirAsistente('facetas');
  else { cerrarAsistente(); aviso(`Hola, ${datos.perfil.nombre}`); }
}

/* ==================================================================
 * 10. PRIMER INICIO: PERFIL → ANIMACIÓN DEL NIVEL 30 → FACETAS DE CADA PILAR
 * ================================================================== */

// seleccion: plantillas elegidas (ids) · libres: [{ pilar, nombre }] con nombre propio
const asistente = { paso: 'perfil', perfil: { ...PERFIL_DEFECTO }, seleccion: new Set(), libres: [] };
const elegidasEn = pilar => plantillasDe(pilar).filter(p => asistente.seleccion.has(p.id)).length +
  asistente.libres.filter(l => l.pilar === pilar).length;
const pilaresListos = () => PILARES.filter(p => elegidasEn(p.id) >= MIN_FACETAS).length;

function pintarAsistente() {
  const a = asistente;
  const pasos = [['perfil', 'Tu perfil'], ['facetas', 'Tus facetas']];
  let cuerpo, puedeSeguir, pista = '';
  if (a.paso === 'perfil') {
    cuerpo = `
      <h2>Bienvenido a <span>Performance</span></h2>
      <p class="intro">Cuéntanos quién eres. Podrás cambiarlo cuando quieras en la pestaña «Perfil».</p>
      ${bloqueDatos(a.perfil, 'data-asis')}`;
    puedeSeguir = a.perfil.nombre.trim().length > 0;
  } else {
    cuerpo = `
      <h2>Elige tus <span>facetas</span></h2>
      <p class="intro">Tus 6 pilares empiezan en ${NIVEL_INICIAL}. En cada uno elige de ${MIN_FACETAS} a ${MAX_FACETAS} facetas: plantillas o con el nombre que quieras.</p>
      ${PILARES.map(p => {
        const n = elegidasEn(p.id), lleno = n >= MAX_FACETAS;
        const libres = a.libres.map((l, i) => ({ ...l, i })).filter(l => l.pilar === p.id);
        return `
        <div class="grupo">
          <span class="etq">${p.nombre} <small class="contador ${n >= MIN_FACETAS ? 'ok' : ''}">${n} / ${MAX_FACETAS}</small></span>
          <div class="galeria">
            ${plantillasDe(p.id).map(t => `
              <button class="plantilla ${a.seleccion.has(t.id) ? 'activa' : ''}" data-accion="elegir-plantilla" data-id="${t.id}">
                <span class="faceta-icono">${ICONOS[t.icono]}</span>
                <div><strong>${t.nombre}</strong><span>${TIPOS[t.tipo].nombre}${t.unidad ? ' · ' + t.unidad : ''}</span></div>
              </button>`).join('')}
          </div>
          <form class="libre" data-pilar="${p.id}">
            <input class="entrada-texto" data-asis="libre" maxlength="32" autocomplete="off" placeholder="Con tu propio nombre" ${lleno ? 'disabled' : ''}>
            <button class="boton-sec" type="submit" ${lleno ? 'disabled' : ''}>Añadir</button>
          </form>
          ${libres.length ? `<div class="chips">${libres.map(l => `<button class="chip activa" data-accion="quitar-libre" data-indice="${l.i}" title="Quitar">${escapar(l.nombre)} ×</button>`).join('')}</div>` : ''}
        </div>`;
      }).join('')}`;
    puedeSeguir = pilaresListos() === PILARES.length;
    pista = `${pilaresListos()} / ${PILARES.length} pilares`;
  }
  $('#bienvenida').innerHTML = `
    <div class="asis-caja" role="dialog" aria-modal="true" aria-label="Configuración inicial">
      <ol class="asis-pasos">${pasos.map(([id, t], i) => `<li class="${id === a.paso ? 'activa' : a.paso === 'facetas' && id === 'perfil' ? 'hecha' : ''}"><b>${i + 1}</b>${t}</li>`).join('')}</ol>
      <div class="asis-cuerpo">${cuerpo}</div>
      <div class="asis-pie">
        <span></span>
        <span class="asis-pista ${a.paso === 'facetas' && puedeSeguir ? 'ok' : ''}">${pista}</span>
        <button class="boton" data-accion="asis-siguiente" ${puedeSeguir ? '' : 'disabled'}>${a.paso === 'perfil' ? 'Continuar' : 'Empezar'}</button>
      </div>
    </div>`;
}

function repintarAsistente() {
  const scroll = $('.asis-cuerpo')?.scrollTop || 0;
  pintarAsistente();
  $('.asis-cuerpo').scrollTop = scroll;
}

function abrirAsistente(paso) {
  asistente.paso = paso;
  asistente.perfil = { ...datos.perfil };
  if (paso === 'facetas') { asistente.seleccion = new Set(); asistente.libres = []; }
  $('#bienvenida').hidden = false;
  document.body.classList.add('con-asistente');
  pintarAsistente();
  setTimeout(() => $(paso === 'perfil' ? '[data-asis="nombre"]' : '[data-asis="libre"]')?.focus(), 50);
}

function cerrarAsistente() {
  $('#bienvenida').hidden = true;
  document.body.classList.remove('con-asistente');
}

$('#bienvenida').addEventListener('click', e => {
  const b = e.target.closest('[data-accion]');
  if (!b) return;
  const a = asistente, d = b.dataset;
  if (d.accion === 'elegir-plantilla') {
    const pilar = PLANTILLAS.find(p => p.id === d.id).pilar;
    if (!a.seleccion.has(d.id) && elegidasEn(pilar) >= MAX_FACETAS) { aviso(`«${nombrePilar(pilar)}» ya tiene ${MAX_FACETAS}. Quita una para elegir otra.`); return; }
    a.seleccion.has(d.id) ? a.seleccion.delete(d.id) : a.seleccion.add(d.id);
    repintarAsistente();
    return;
  }
  if (d.accion === 'quitar-libre') { a.libres.splice(Number(d.indice), 1); repintarAsistente(); return; }
  if (d.accion === 'asis-aspecto') {
    a.perfil[d.opcion] = d.valor;
    datos.perfil = { ...datos.perfil, ...a.perfil };
    aplicarPerfil(); pintarCabecera();
    repintarAsistente();
    return;
  }
  if (d.accion === 'asis-siguiente') {
    if (a.paso === 'perfil') {
      datos.perfil = { ...datos.perfil, ...a.perfil };
      guardar();
      cerrarAsistente();
      if (datos.inicioVisto) { abrirAsistente('facetas'); return; }
      reproducirInicio().then(() => abrirAsistente('facetas'));
      return;
    }
    // Terminar: las facetas de cada pilar, ya ajustadas a su rango (1 → ±6, 2 → ±3, 3 → ±2)
    datos.facetas = PILARES.flatMap(p => [
      ...plantillasDe(p.id).filter(t => a.seleccion.has(t.id)).map(t => normalizar(facetaDesdePlantilla(t))),
      ...a.libres.filter(l => l.pilar === p.id).map(l => facetaLibre(l.nombre, p.id)),
    ]);
    PILARES.forEach(p => reajustarPilar(p.id));
    datos.alta = datos.alta || isoFecha(LUNES_HOY);
    datos.configurado = true;
    guardar();
    cerrarAsistente();
    pintarCabecera(); irA('semana');
    aviso('¡Listo! Ya puedes puntuar tu semana');
  }
});

$('#bienvenida').addEventListener('submit', e => {
  e.preventDefault();
  const form = e.target, pilar = form.dataset.pilar;
  const nombre = $('[data-asis="libre"]', form).value.trim();
  if (!nombre || !pilar) return;
  if (elegidasEn(pilar) >= MAX_FACETAS) { aviso(`«${nombrePilar(pilar)}» ya tiene ${MAX_FACETAS}.`); return; }
  asistente.libres.push({ pilar, nombre });
  repintarAsistente();
  $(`form[data-pilar="${pilar}"] [data-asis="libre"]`)?.focus();
});

$('#bienvenida').addEventListener('input', e => {
  const campo = e.target.dataset.asis;
  if (!campo || campo === 'libre') return;
  asistente.perfil[campo] = e.target.value;
  if (campo === 'nombre') $('[data-accion="asis-siguiente"]').disabled = !e.target.value.trim();
  datos.perfil[campo] = e.target.value;
  pintarCabecera();
});

$('#bienvenida').addEventListener('keydown', e => {
  if (e.key === 'Enter' && asistente.paso === 'perfil' && e.target.dataset.asis && asistente.perfil.nombre.trim()) {
    $('[data-accion="asis-siguiente"]').click();
  }
});

/* ---------- Animación de inicio: empiezas en el nivel 30 ---------- */

function reproducirInicio() {
  return new Promise(fin => {
    animandoInicio = true;
    const el = $('#inicio-anim');
    const etapa = ETAPAS[etapaDe(NIVEL_INICIAL)];
    $('#inicio-nivel').textContent = `NIVEL ${NIVEL_INICIAL} · ${etapa.nombre.toUpperCase()}`;
    el.hidden = false;
    el.classList.remove('activa', 'golpe');
    void el.offsetWidth;
    el.classList.add('activa');

    // Contador de 0 a 30 mientras el holograma se transforma
    const num = $('#inicio-num'), t0 = performance.now(), DUR = 2900;
    const contar = ahora => {
      const t = Math.min(1, (ahora - t0) / DUR);
      num.textContent = Math.round(NIVEL_INICIAL * (1 - (1 - t) ** 3));
      if (t < 1) requestAnimationFrame(contar);
    };
    requestAnimationFrame(contar);

    // Sin 3D, el sonido lo pone esta animación (con 3D lo pone la transformación)
    const con3D = $('#escenario').classList.contains('listo');
    if (!con3D) { Sonido.carga(true, 2.4); setTimeout(() => Sonido.final(true, etapaDe(NIVEL_INICIAL)), 2900); }

    datos.inicioVisto = true;
    guardar();
    pintarCabecera();          // el holograma pasa de 0 a 30: transformación con sonido

    setTimeout(() => el.classList.add('golpe'), DUR);
    setTimeout(() => {
      el.classList.remove('activa', 'golpe');
      el.hidden = true;
      animandoInicio = false;
      fin();
    }, DUR + 3600);
  });
}

/* ==================================================================
 * 11. ARRANQUE
 * ================================================================== */

const hayHolograma = Holograma.iniciar($('#holo'), $('#escenario'), {
  alCargar: () => $('#escenario').classList.add('listo'),
  alError: () => $('#escenario').classList.add('sin-3d'),
  alTransformar: mostrarEvolucion,
});

// Sonido de las transformaciones (se recuerda si lo apagas)
function pintarBotonSonido() {
  const b = $('#boton-sonido');
  b.textContent = Sonido.activo ? 'SONIDO: SÍ' : 'SONIDO: NO';
  b.setAttribute('aria-pressed', String(Sonido.activo));
}
$('#boton-sonido').addEventListener('click', () => { Sonido.alternar(); pintarBotonSonido(); });
pintarBotonSonido();
$('#salir-previa').addEventListener('click', () => previsualizar(null));
if (!hayHolograma) $('#escenario').classList.add('sin-3d');

aplicarPerfil();
pintarPestanas();
pintarPanel();
pintarCabecera();

// Cada minuto se mira si ha cambiado el día: la edad se recalcula (cumpleaños) y,
// si empieza una semana nueva, se guarda todo y se recarga la web (así se crea la ficha de la semana terminada)
let diaVisto = isoFecha(new Date());
setInterval(() => {
  const hoy = isoFecha(new Date());
  if (hoy === diaVisto) return;
  diaVisto = hoy;
  if (claveDe(lunesDe(new Date())) !== claveDe(LUNES_HOY)) {
    clearTimeout(temporizadorGuardar);
    const recargar = () => location.reload();
    if (sesionActiva) Nube.guardar(datos).then(recargar, recargar); else recargar();
    return;
  }
  pintarCabecera();
  if (pestana === 'perfil') pintarPanel();
}, 60000);

// Nada se puede usar hasta iniciar sesión
mostrarAcceso();
Nube.alCambiarSesion(alCambiarSesion);
