# Performance

*by SugarMan*

Web (y, con el tiempo, app) de **mejora personal global**: forma física, notas de la Universidad y lo que vaya surgiendo. La construyo poco a poco, decidiendo yo cada paso.

**Qué es:** cada semana apuntas cómo te ha ido en tus **facetas** (gimnasio, sueño, estudios, dinero…),
agrupadas en **6 pilares**. Con eso se calcula tu **nivel** (de 0 a 99; todos empiezan en el 30) y tu
**personaje 3D**, que está en un gimnasio futurista, evoluciona contigo: de robot averiado a armadura completa,
con 8 etapas y su medalla. Tiene cuentas de usuario, hasta 3 **partidas** por cuenta (como el modo carrera
de FIFA), un **registro semanal** que no se puede cambiar, gestos, música y paisajes para la cristalera.
Funciona en ordenador, tablet y móvil.

## Tecnologías

- **HTML**: el contenido y la estructura de cada página.
- **CSS**: el diseño (colores, tamaños, colocación).
- **JavaScript**: la lógica (lo que hace que la web reaccione).

Sin frameworks: solo archivos que el navegador entiende directamente. Para las cuentas de usuario
y para guardar los datos de cada persona se usa **Firebase** (de Google, gratis para este uso).

## Estructura de carpetas

```
performance/
├── index.html         → Página de inicio (lo primero que se abre)
├── css/
│   └── styles.css     → Estilos de toda la web
├── js/
│   ├── firebase-config.js → Los datos de TU proyecto de Firebase (hay que rellenarlo)
│   ├── nube.js        → Inicio de sesión y guardado de los datos de cada usuario
│   ├── radar.js       → El gráfico de radar de los 6 pilares
│   ├── evolucion.js   → Las 8 etapas del personaje según el nivel
│   ├── sonido.js      → Sonidos de la transformación y de los gestos (se generan al momento, sin archivos)
│   ├── musica.js      → Música de fondo en bucle y su volumen
│   ├── medallas.js    → La medalla de cada etapa (imágenes de assets/img/medallas)
│   ├── cuerpo.js      → Esculpe el cuerpo del personaje (hombre/mujer, manos y cabeza-máscara)
│   ├── gestos.js      → Los gestos del personaje (poses clave animadas con código)
│   ├── holograma.js   → La escena 3D: traje, armadura, suelo mojado, luces, efectos y animación
│   └── main.js        → Sesión, perfil, pilares, facetas, semanas, nivel, historial y primer inicio
├── assets/
│   ├── audio/
│   │   └── musica-epica.mp3   → Música de fondo
│   └── img/
│       └── fondo-gimnasio.jpg → Fondo del escenario (el personaje se pone sobre su plataforma)
├── .gitignore
└── README.md
```

## Conectar Firebase (una sola vez)

Sin esto la web muestra «Falta conectar Firebase» y no deja entrar.

1. Entra en <https://console.firebase.google.com> con tu cuenta de Google y pulsa **Crear un proyecto**
   (por ejemplo, «performance-sugarman»). Google Analytics no hace falta.
2. **Cuentas con correo y contraseña:** menú *Compilación → Authentication → Comenzar →
   Sign-in method → Correo electrónico/contraseña → Habilitar → Guardar*.
3. **Base de datos:** menú *Compilación → Firestore Database → Crear base de datos*. Elige una
   ubicación en Europa (por ejemplo `eur3`) y empieza en **modo de producción**.
4. **Reglas de seguridad** (cada persona solo puede leer y escribir SUS partidas; las fichas del
   registro semanal solo se pueden crear: nunca cambiar, y solo se borran al borrar su partida):
   en Firestore, pestaña *Reglas*, sustituye todo por esto y pulsa **Publicar**:

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /usuarios/{uid} {
         // La cuenta: recuerda la última partida usada
         allow read, write: if request.auth != null && request.auth.uid == uid;

         // Registro del sistema antiguo (antes de las partidas): solo se lee, para pasarlo a la primera partida
         match /registros/{semana} {
           allow read: if request.auth != null && request.auth.uid == uid;
         }

         // Partidas: hasta 3 por cuenta, cada una con todos sus datos
         match /partidas/{partida} {
           allow read, write: if request.auth != null && request.auth.uid == uid;

           // Registro semanal de la partida: se lee y se crea, nunca se cambia.
           // Solo se puede borrar cuando su partida ya no existe (al borrar la partida entera).
           match /registros/{semana} {
             allow read, create: if request.auth != null && request.auth.uid == uid;
             allow update: if false;
             allow delete: if request.auth != null && request.auth.uid == uid
               && !exists(/databases/$(database)/documents/usuarios/$(uid)/partidas/$(partida));
           }
         }
       }
     }
   }
   ```

5. **Datos del proyecto:** ⚙ *Configuración del proyecto → Tus apps →* icono `</>` (web). Ponle un
   nombre, no marques Hosting y pulsa *Registrar app*. Copia el objeto `firebaseConfig` que aparece
   y pégalo en `js/firebase-config.js` como valor de `window.FIREBASE_CONFIG`.
   **Ojo:** este proyecto ya trae puestos los datos del Firebase de SugarMan. Si copias el proyecto para
   hacer tu propia web, sustitúyelos por los de TU proyecto de Firebase (si no, usarías el suyo).

Esos datos no son secretos: lo que protege la información son las reglas del paso 4.

## Cómo verla en tu ordenador

1. Abre la carpeta del proyecto en VS Code.
2. Instala la extensión **Live Server**, clic derecho en `index.html` → *Open with Live Server*.
   Así la web se abre como `http://127.0.0.1:5500` (mejor que el doble clic en el archivo, porque
   Firebase funciona de forma más fiable con una dirección `http://`) y se recarga sola al guardar.
3. Para usarla desde el móvil u otro ordenador, publícala (siguiente apartado).

## Publicar en internet (GitHub Pages, gratis)

1. Sube el proyecto a GitHub (el repositorio tiene que ser **público** para usar Pages gratis).
2. En GitHub, en el repositorio: *Settings → Pages → Build and deployment → Source: Deploy from a branch*,
   rama **main** y carpeta **/ (root)** → *Save*. En uno o dos minutos la web queda en
   `https://TU-USUARIO.github.io/Performance/`.
3. En Firebase: *Authentication → Configuración (Settings) → Dominios autorizados → Agregar dominio* y
   escribe `TU-USUARIO.github.io`. Sin esto la web se abre, pero no deja iniciar sesión.
4. Cada vez que subas cambios a la rama main, la web publicada se actualiza sola.

Publicar el código no pone en riesgo los datos: la configuración de Firebase no es secreta (ver arriba)
y las reglas del paso 4 hacen que cada persona solo pueda ver y cambiar lo suyo.

## Hoja de ruta

- [x] Estructura inicial de carpetas y archivos
- [x] Personaje 3D animado (hombre o mujer): traje oscuro con líneas de luz que evoluciona hasta una armadura negra y plateada
- [x] Inicio de sesión con correo y contraseña; los datos de cada usuario se guardan en la nube
- [x] Perfil: nombre, fecha de nacimiento (la edad se calcula sola), altura, peso de partida y sexo, mostrados junto al holograma
- [x] Peso actual automático: el último apuntado en «Bajar de peso» o «Ganar masa muscular»
- [x] Registro semanal en la nube (no se puede cambiar ni borrar), en la pestaña «Registro»
- [x] Fondo: gimnasio de noche con el personaje sobre la plataforma circular
- [x] Animación de inicio: todos empiezan en el nivel 30
- [x] 6 pilares con nota de 1 a 99 (estilo carta de FIFA) y de 1 a 3 facetas en cada uno
- [x] Gráfico de radar con la nota de cada pilar
- [x] Facetas a medida: plantillas (gimnasio, peso, resultados médicos, notas, sueño…) o desde cero, con reglas propias
- [x] Historial de semanas
- [x] Evolución del holograma: de robot averiado a armadura completa, con transformación en directo y sonido

## Partidas

Como el modo carrera de FIFA: cada cuenta tiene **hasta 3 partidas**, cada una con su nombre y su propio
progreso (perfil, facetas, notas, nivel, historial y registro semanal). Lo que se hace en una no afecta a las demás.

- Al crear la cuenta, lo primero es ponerle nombre a la partida; después se rellenan los datos dentro de ella.
- Al iniciar sesión se carga directamente la última partida usada.
- En *Perfil → Elegir partida* se ven las partidas (nombre, nivel y último uso) y se puede cargar, crear
  (si hay menos de 3) o borrar (pide confirmación: se pierde todo su progreso, también su registro).
- Siempre tiene que haber una partida: si borras la última, hay que crear otra para seguir.
- Las cuentas de antes de las partidas: la primera vez que entran, sus datos pasan a una partida a la que
  se le pone nombre.

En Firebase: `usuarios/{tu id}` guarda la última partida usada y cada partida está en
`usuarios/{tu id}/partidas/{partida}` (con su registro semanal dentro).

## Cómo funciona el nivel

Hay **6 pilares**, iguales para todos: Forma física, Salud, Descanso, Estudios y trabajo, Mente y
hábitos, y Dinero. Cada pilar tiene una **nota entera de 1 a 99** (como una carta de FIFA) y todos
empiezan en **30**.

Dentro de cada pilar eliges **de 1 a 3 facetas** (plantillas o con tu propio nombre). Cada semana un
pilar puede subir o bajar **como mucho 6 puntos**, repartidos entre sus facetas:

| Facetas en el pilar | Lo que da cada una a la semana |
|---|---|
| 1 | de −6 a +6 |
| 2 | de −3 a +3 |
| 3 | de −2 a +2 |

Cada faceta tiene tramos (los decides tú; las plantillas traen unos de ejemplo). Si cambias el número
de facetas de un pilar, sus tramos se reajustan solos al nuevo rango, redondeando a números enteros.
Lo que no se apunta una semana cuenta 0.

El **nivel** es la media de los 6 pilares, redondeada a número entero. Ejemplo: si todos están en 30 y
una semana perfecta sumas +6 en cada pilar, todos quedan en 36 y el nivel es 36.

Las semanas ya pasadas se quedan como estaban: si cambias facetas o tramos, solo cuenta a partir de la
semana actual (cada semana guarda una copia de las reglas con las que se puntuó).

El **radar** junto al holograma muestra la nota de cada pilar.

## Semanas

Las semanas van de lunes a domingo y se cuentan desde que creas la partida: la semana en que la creas
es la **Semana 1** (aunque la crees, por ejemplo, un martes). Puedes apuntar tus datos cualquier día
de la semana, pero se recomienda hacerlo el domingo, que es cuando termina.
Cuando la semana termina queda **cerrada**: se puede ver con la flecha ‹, pero ya no se puede cambiar
(su ficha ya está guardada en el Registro, que no se puede modificar).

## Edad, peso y registro semanal

- **Edad:** se guarda la fecha de nacimiento y la edad se calcula sola (el día del cumpleaños sube un año).
- **Peso:** el del perfil es el peso de partida. El peso actual es el último que apuntes en la faceta
  «Bajar de peso» o «Ganar masa muscular»; si no tienes ninguna, sigue siendo el de partida.
- Los dos se ven bajo tu nombre, junto al personaje («SUJETO»).
- **Registro:** al empezar cada semana se guarda una ficha de la semana terminada (fechas, nota de los
  6 pilares, nivel y peso) en `usuarios/{tu id}/partidas/{partida}/registros/{semana}`. Las reglas de Firebase (paso 4)
  no dejan cambiarlas ni borrarlas. Si pasas semanas sin entrar, al volver se crea una por cada semana.
  Se ven en la pestaña «Registro», de la más reciente a la más antigua.

Hay tres tipos de faceta:

| Tipo | Qué se apunta | Ejemplo |
|---|---|---|
| Número | Un número por semana; cada tramo suma o resta | Gimnasio (con 3 facetas): 0 días −2 · 1 día −1 · 2 días ±0 · 3 días +1 · 4 o más +2 |
| Cambio semanal | Una medida; puntúa cuánto ha cambiado desde la última vez | Bajar de peso: −1 kg o más +2 · … · +0,8 kg o más −2 |
| Opciones | Una opción de una lista | Resultados médicos: todo en rango +2 · … · preocupantes −2 |

Los pilares y las plantillas están al principio de `js/main.js` (`PILARES` y `PLANTILLAS`; los tramos de las plantillas están en la escala de −2 a +2).

## Evolución del personaje

El personaje cambia según el nivel (`js/holograma.js`, siguiendo la lámina de referencia LVL 2 … LVL 8):

- **I · Chatarra:** el traje del II, pero débil y demacrado: más delgado, encorvado, gastado y con luces que fallan.
- **II · Renacer:** traje negro liso con líneas de luz y ojos.
- **III · Forjado:** armadura fina (peto, hombreras, brazos, guanteletes, muslos, rodillas, espinilleras y botas).
- **IV · Vanguardia:** casco, cuello, cinturón y núcleo hexagonal de luz en el pecho.
- **V · Ignición:** armadura más gruesa, ranuras de luz encendidas y bolsas en el cinturón.
- **VI · Coloso:** más volumen, luces circulares en los hombros y bordes iluminados.
- **VII · Centinela:** aletas de luz en los hombros y el casco.
- **VIII · Omega:** pinchos grandes en los hombros, cresta en el casco, cuchillas en los antebrazos y aura.

El color de sus luces se elige en «Perfil», en cualquier nivel.
Cada vez que se entra en una etapa nueva (subiendo o bajando) hay una **transformación en directo**:
el personaje se pone de frente, un anillo de luz lo recorre soldando (o soltando) piezas con chispas
y sonido metálico, y termina con un golpe, una onda en el suelo y una tarjeta con el nombre de la etapa.

| Etapa | Nivel |
|---|---|
| I · Chatarra | 0–19 |
| II · Renacer | 20–39 |
| III · Forjado | 40–49 |
| IV · Vanguardia | 50–59 |
| V · Ignición | 60–69 |
| VI · Coloso | 70–79 |
| VII · Centinela | 80–89 |
| VIII · Omega | 90–99 |

Cada etapa tiene su **medalla** (imágenes en `assets/img/medallas/`, recortadas de la lámina con
`herramientas/recortar_medallas.py`), que se muestra al lado del personaje con el nivel debajo.

En la **lona** que cuelga en el fondo del gimnasio salen, al estilo de las lonas de campeones de la NBA,
las etapas que has **superado** (pasar de una etapa a la siguiente) con su medalla y la semana en que lo
lograste, la más reciente arriba. Si bajas a una etapa, esa y las de encima salen de la lona hasta que
las vuelvas a superar. Mientras no hayas superado ninguna, se ve la lona original de la imagen.
Arriba en la lona sale siempre, en pequeño, el **nombre de la partida** que tienes cargada.
En la pestaña **Evolución** se pueden ver todas las etapas (vista previa) sin cambiar el nivel.
El botón *SONIDO* silencia los efectos y la música; los navegadores solo dejan sonar audio después del
primer clic. La música de fondo (`assets/audio/musica-epica.mp3`) suena en bucle y su volumen se regula
con la barra *MÚSICA*.

## Entrar y salir del gimnasio

- **Cerrar sesión:** la plataforma se abre bajo sus pies como un diafragma, con luz que sube desde abajo.
  El personaje mira el hueco, asiente, coge impulso, salta y cae por él; la plataforma se cierra con un
  destello y entonces se cierra la sesión. Se va «al mundo a progresar» durante la semana.
- **Iniciar sesión** (con el formulario): la plataforma se abre, sube levitando desde abajo, la plataforma
  se cierra bajo él y se posa en el suelo. Si recargas la página con la sesión abierta, ya está dentro.
- Está hecho en `js/holograma.js` (compuerta y tiempos, `SECUENCIAS`) y `js/gestos.js` (el movimiento del
  cuerpo: `salida` y `llegada`). Todo lo que baja del suelo se recorta, por eso parece que se hunde.

## Gestos

Debajo del personaje hay una fila de botones (solo iconos). Cada etapa desbloquea un gesto nuevo (la II y la última, dos);
los que aún no tienes salen con candado. Están hechos con código en `js/gestos.js`: cada gesto es una
lista de poses clave y un pequeño solucionador coloca el esqueleto (manos y pies con cinemática
inversa, apoyo automático en el suelo). Cada uno lleva sus sonidos, hechos para ese gesto (golpes, aire,
cachetazos, grada, guitarra eléctrica…). Cada gesto suena por su propio canal: si lanzas otro, lo que
quedara sonando del anterior se apaga, así nunca se mezclan.

| Etapa | Gesto |
|---|---|
| I | Manos a la cabeza |
| II | De rodillas a erguido |
| II | Cachetazos en el culo, como un loco (de lado, cada vez más rápido y un doble final con salto) |
| III | «Calma, calma» |
| IV | Sacar músculo |
| V | Saludo militar |
| VI | Mano a la oreja («no os oigo») |
| VII | Salto con giro y celebración |
| VIII | Dos cortes de manga |
| VIII | Guitarra imaginaria: riff con cabeceo, solo echado hacia atrás, molinillo y acorde final |


## Créditos

- Esqueleto y animaciones: modelo *Xbot* de los ejemplos de [three.js](https://threejs.org) (personaje de Mixamo), que se carga desde internet.
- Motor 3D: three.js 0.147.
- Cuentas y base de datos: Firebase (Authentication y Firestore).
- Tipografías: Orbitron y Rajdhani (Google Fonts).
- Música de fondo: «Epic Music» de HitsLab, de [Pixabay](https://pixabay.com/music/) (licencia de Pixabay: uso libre) (`assets/audio/musica-epica.mp3`).
- Paisajes de la cristalera (Cudillero, Valladolid y Viena): imágenes generadas con inteligencia artificial.
- Efectos de sonido: generados con código en el navegador (`js/sonido.js`), sin archivos.
