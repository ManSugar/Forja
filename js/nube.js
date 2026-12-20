/* ==================================================================
 * NUBE: inicio de sesión y guardado de los datos de cada usuario
 * ------------------------------------------------------------------
 * Usa Firebase (de Google):
 *   - Authentication: cuentas con correo y contraseña.
 *   - Firestore: la base de datos. Cada cuenta tiene hasta 3 PARTIDAS, cada una con sus datos:
 *
 *       usuarios/{id cuenta}                          → { ultimaPartida }  (la última partida usada)
 *       usuarios/{id cuenta}/partidas/{id partida}    → { nombre, json, nivel, creada, ultimoUso }
 *           .../partidas/{id partida}/registros/{semana} → fichas del registro semanal de esa partida
 *
 *     (Las cuentas de antes guardaban todo en el campo "json" de usuarios/{id cuenta} y el registro en
 *     usuarios/{id cuenta}/registros. Nube.migrar() lo pasa a una primera partida.)
 *
 *   Nube.disponible               ¿hay configuración de Firebase?
 *   Nube.alCambiarSesion(fn)      fn(usuario | null) al entrar o salir
 *   Nube.entrar(correo, clave)    iniciar sesión
 *   Nube.registrar(correo, clave) crear cuenta (y entrar)
 *   Nube.salir()                  cerrar sesión
 *
 *   Partidas:
 *   Nube.cargarCuenta()           { ultimaPartida, antiguo } (antiguo: datos del sistema de antes, o null)
 *   Nube.listarPartidas()         [{ id, nombre, nivel, ultimoUso }]
 *   Nube.crearPartida(nombre)     crea una partida vacía y devuelve su id
 *   Nube.migrar(nombre, json, nivel)  pasa los datos de antes a una partida nueva; devuelve su id
 *   Nube.olvidarAntiguo()         borra los datos de antes de la cuenta (ya están en una partida)
 *   Nube.usarPartida(id)          a partir de ahora se lee y guarda en esa partida (y se recuerda)
 *   Nube.borrarPartida(id)        borra la partida y su registro semanal
 *
 *   De la partida en uso:
 *   Nube.cargar()                 sus datos (o null si está vacía)
 *   Nube.guardar(datos, nivel)    guarda sus datos (el nivel, para la lista de partidas)
 *   Nube.cargarRegistros()        sus fichas semanales
 *   Nube.crearRegistro(id, ficha) añade una ficha semanal nueva (las reglas de Firestore solo dejan
 *                                 crearlas: nunca cambiarlas; solo se borran al borrar la partida)
 *   Nube.mensajeError(error)      texto en español para un error
 * ================================================================== */

(function () {
  // Para las pruebas automáticas se puede inyectar una nube falsa
  if (window.NubeFalsa) { window.Nube = window.NubeFalsa; return; }

  const config = window.FIREBASE_CONFIG;
  const disponible = !!(config && config.apiKey && window.firebase);

  let auth = null, db = null;
  if (disponible) {
    firebase.initializeApp(config);
    auth = firebase.auth();
    db = firebase.firestore();
    // La sesión dura lo que dure la pestaña abierta: al volver a entrar
    // en la web hay que identificarse otra vez.
    auth.setPersistence(firebase.auth.Auth.Persistence.SESSION).catch(() => {});
  }

  let partidaId = null;   // la partida en uso
  const ahora = () => firebase.firestore.FieldValue.serverTimestamp();
  const cuenta = () => db.collection('usuarios').doc(auth.currentUser.uid);
  const partida = (id = partidaId) => {
    if (!id) throw { code: 'sin-partida' };
    return cuenta().collection('partidas').doc(id);
  };

  const ERRORES = {
    'auth/invalid-email': 'Ese correo no es válido.',
    'auth/missing-password': 'Escribe tu contraseña.',
    'auth/invalid-credential': 'Correo o contraseña incorrectos.',
    'auth/wrong-password': 'Correo o contraseña incorrectos.',
    'auth/user-not-found': 'Correo o contraseña incorrectos.',
    'auth/email-already-in-use': 'Ya existe una cuenta con ese correo. Inicia sesión.',
    'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres.',
    'auth/too-many-requests': 'Demasiados intentos. Espera un poco y vuelve a probar.',
    'auth/network-request-failed': 'Sin conexión. Revisa tu internet.',
    'auth/operation-not-allowed': 'El acceso con correo y contraseña no está activado en Firebase.',
    'permission-denied': 'Firebase ha rechazado el guardado. Revisa las reglas de Firestore.',
    'unavailable': 'Sin conexión con la base de datos.',
    'not-found': 'Esa partida ya no existe.',
    'sin-partida': 'No hay ninguna partida cargada.',
  };

  window.Nube = {
    disponible,
    alCambiarSesion(fn) {
      if (!disponible) { fn(null); return; }
      auth.onAuthStateChanged(u => fn(u ? { uid: u.uid, correo: u.email } : null));
    },
    entrar: (correo, clave) => auth.signInWithEmailAndPassword(correo, clave),
    registrar: (correo, clave) => auth.createUserWithEmailAndPassword(correo, clave),
    salir: () => { partidaId = null; return auth.signOut(); },

    /* ---------- Partidas ---------- */
    async cargarCuenta() {
      const d = await cuenta().get();
      const c = d.exists ? d.data() : {};
      return { ultimaPartida: c.ultimaPartida || null, antiguo: typeof c.json === 'string' ? c.json : null };
    },
    async listarPartidas() {
      const q = await cuenta().collection('partidas').get();
      return q.docs.map(d => {
        const p = d.data({ serverTimestamps: 'estimate' });
        return { id: d.id, nombre: p.nombre || '', nivel: Number.isFinite(p.nivel) ? p.nivel : null,
          ultimoUso: p.ultimoUso ? p.ultimoUso.toDate() : null };
      });
    },
    async crearPartida(nombre) {
      const ref = cuenta().collection('partidas').doc();
      await ref.set({ nombre, json: 'null', nivel: null, creada: ahora(), ultimoUso: ahora() });
      return ref.id;
    },
    // Los datos de antes van a una partida nueva. Orden pensado para no perder nada si algo falla:
    // 1) se copia el registro semanal, 2) se crea la partida, 3) se quitan los datos de antes.
    async migrar(nombre, json, nivel) {
      const ref = cuenta().collection('partidas').doc();
      const antiguos = await cuenta().collection('registros').get();
      for (const r of antiguos.docs) await ref.collection('registros').doc(r.id).set(r.data());
      await ref.set({ nombre, json, nivel, creada: ahora(), ultimoUso: ahora() });
      await this.olvidarAntiguo();
      return ref.id;
    },
    olvidarAntiguo() {
      const borrar = firebase.firestore.FieldValue.delete();
      return cuenta().set({ json: borrar, actualizado: borrar }, { merge: true });
    },
    async usarPartida(id) {
      partidaId = id;
      await Promise.all([
        cuenta().set({ ultimaPartida: id }, { merge: true }),
        partida(id).update({ ultimoUso: ahora() }),
      ]);
    },
    // Primero la partida y después sus fichas: las reglas solo dejan borrar fichas de una partida que ya no existe
    async borrarPartida(id) {
      if (id === partidaId) partidaId = null;
      await partida(id).delete();
      const fichas = await partida(id).collection('registros').get();
      await Promise.all(fichas.docs.map(f => f.ref.delete()));
    },

    /* ---------- La partida en uso ---------- */
    async cargar() {
      const d = await partida().get();
      if (!d.exists) throw { code: 'not-found' };
      try { return JSON.parse(d.data().json); } catch (e) { return null; }
    },
    guardar(datos, nivel = null) {
      // Se guarda como texto JSON: así Firestore acepta cualquier forma de los datos.
      // update (y no set): si la partida se ha borrado, falla en vez de volver a crearla a medias.
      return partida().update({ json: JSON.stringify(datos), nivel, ultimoUso: ahora() });
    },
    // Registro semanal: cada semana es un documento aparte dentro de la partida
    async cargarRegistros() {
      const q = await partida().collection('registros').get();
      return q.docs.map(d => d.data());
    },
    crearRegistro(id, ficha) {
      return partida().collection('registros').doc(id).set({ ...ficha, creado: ahora() });
    },
    mensajeError: e => ERRORES[e && e.code] || `Algo ha fallado (${(e && (e.code || e.message)) || 'error'}).`,
  };
})();
