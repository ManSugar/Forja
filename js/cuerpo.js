/* cuerpo.js · Esculpe el cuerpo del personaje (traje y cabeza-máscara).
 *
 * El cuerpo se describe como una suma de formas suaves (elipsoides y "conos redondeados"
 * para huesos y músculos) que se funden entre sí. A eso se le llama SDF: una función que
 * dice a qué distancia está cada punto del espacio de la piel. Luego se convierte en una
 * malla de triángulos ("surface nets") y se pega al esqueleto del maniquí para animarla.
 *
 * Todo está en metros y en la pose en T del esqueleto (brazos en cruz, mirando a +z).
 * Se define solo el lado izquierdo (x > 0): el derecho es su reflejo.
 *
 * API: CuerpoSDF.crear({ mujer: 0|1, complexion: -1..1 }) → THREE.BufferGeometry (cuerpo + manos + cabeza)
 *      CuerpoSDF.pesar(geometria, huesos) → añade skinIndex / skinWeight
 */
(function () {
  'use strict';

  /* ---------- Formas básicas ---------- */
  function elipsoide(c, r, k = 0.04) {
    const [cx, cy, cz] = c, [rx, ry, rz] = r;
    return {
      k,
      caja: [cx - rx, cy - ry, cz - rz, cx + rx, cy + ry, cz + rz],
      f(x, y, z) {
        const X = (x - cx) / rx, Y = (y - cy) / ry, Z = (z - cz) / rz;
        const k0 = Math.sqrt(X * X + Y * Y + Z * Z);
        const k1 = Math.sqrt((X / rx) ** 2 + (Y / ry) ** 2 + (Z / rz) ** 2);
        return k1 < 1e-9 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
      },
    };
  }

  // Cono con extremos redondeados (de "a" con radio r1 a "b" con radio r2)
  function cono(a, b, r1, r2, k = 0.03) {
    const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
    const l2 = bx * bx + by * by + bz * bz, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
    const m = Math.max(r1, r2);
    return {
      k,
      caja: [Math.min(a[0], b[0]) - m, Math.min(a[1], b[1]) - m, Math.min(a[2], b[2]) - m,
             Math.max(a[0], b[0]) + m, Math.max(a[1], b[1]) + m, Math.max(a[2], b[2]) + m],
      f(x, y, z) {
        const px = x - a[0], py = y - a[1], pz = z - a[2];
        const yy = px * bx + py * by + pz * bz;
        const zz = yy - l2;
        const qx = px * l2 - bx * yy, qy = py * l2 - by * yy, qz = pz * l2 - bz * yy;
        const x2 = qx * qx + qy * qy + qz * qz;
        const y2 = yy * yy * l2, z2 = zz * zz * l2;
        const kk = Math.sign(rr) * rr * rr * x2;
        if (Math.sign(zz) * a2 * z2 > kk) return Math.sqrt(x2 + z2) * il2 - r2;
        if (Math.sign(yy) * a2 * y2 < kk) return Math.sqrt(x2 + y2) * il2 - r1;
        return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
      },
    };
  }

  // Caja con esquinas redondeadas (la palma de la mano)
  function caja(c, h, r, k = 0.01) {
    return {
      k,
      caja: [c[0] - h[0] - r, c[1] - h[1] - r, c[2] - h[2] - r, c[0] + h[0] + r, c[1] + h[1] + r, c[2] + h[2] + r],
      f(x, y, z) {
        const qx = Math.abs(x - c[0]) - h[0], qy = Math.abs(y - c[1]) - h[1], qz = Math.abs(z - c[2]) - h[2];
        const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
        return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
      },
    };
  }

  // Unión suave: funde dos formas en una curva de radio k
  function smin(a, b, k) {
    if (k <= 0) return Math.min(a, b);
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
  }

  function evaluar(lista, x, y, z) {
    let d = 1e9;
    for (let i = 0; i < lista.length; i++) d = smin(d, lista[i].f(x, y, z), lista[i].k);
    return d;
  }

  /* ---------- La anatomía ---------- */
  function anatomia(mujer, c) {
    const L = (h, m) => h + (m - h) * mujer;  // valor de hombre → de mujer
    const g = 1 + 0.13 * c;                  // músculo según complexión
    const gr = 1 + 0.05 * Math.max(-c, 0);    // un pelín menos de volumen si es delgada (se usa dividiendo)
    const P = [
      // Tronco
      elipsoide([0, 0.975, 0.0], [L(0.138, 0.168), 0.105, L(0.098, 0.107)], 0),
      elipsoide([0, 1.14, 0.012], [L(0.132, 0.106) * g / gr, 0.12, L(0.096, 0.084) * g / gr], 0.07),
      elipsoide([0, 1.315, 0.0], [L(0.158, 0.13) * g, L(0.172, 0.16), L(0.106, 0.094) * g], 0.07),
      elipsoide([0, 1.425, -0.038], [L(0.13, 0.1) * g, 0.07, 0.072], 0.05),
      elipsoide([0, 1.05, 0.008], [L(0.136, 0.118) * g / gr, 0.09, L(0.096, 0.088) * g / gr], 0.06),
      cono([0.03, 1.5, -0.035], [L(0.15, 0.135), 1.458, -0.048], 0.045, 0.04, 0.05),
      cono([0, 1.42, -0.03], [0, 1.62, -0.004], L(0.064, 0.054) * (1 + 0.1 * c), L(0.051, 0.044), 0.04),
      // Hombro y brazo
      cono([0.02, 1.455, -0.022], [L(0.182, 0.158), 1.452, -0.045], 0.042, L(0.052, 0.044), 0.04),
      elipsoide([L(0.198, 0.172), 1.433, -0.048], [0.068, L(0.06, 0.05) * g, L(0.06, 0.05) * g], 0.045),
      elipsoide([0.105, 1.29, -0.045], [L(0.075, 0.05) * g, 0.13, 0.068], 0.05),
      cono([L(0.19, 0.175), 1.438, -0.05], [0.43, 1.438, -0.05], L(0.05, 0.042) * g, L(0.037, 0.032), 0.03),
      elipsoide([0.3, 1.442, -0.028], [0.088, L(0.039, 0.032) * g, L(0.035, 0.029) * g], 0.03),
      elipsoide([0.29, 1.443, -0.075], [0.095, L(0.036, 0.03) * g, L(0.031, 0.026) * g], 0.03),
      elipsoide([0.432, 1.438, -0.056], [0.038, 0.036, 0.037], 0.025),
      cono([0.43, 1.438, -0.05], [0.7, 1.438, -0.05], L(0.039, 0.033) * g, L(0.025, 0.022), 0.03),
      elipsoide([0.505, 1.443, -0.048], [0.085, L(0.036, 0.03) * g, L(0.033, 0.028) * g], 0.03),
      // Cadera y pierna
      elipsoide([0.07, 0.935, -0.055], [L(0.072, 0.09), L(0.088, 0.098), L(0.06, 0.078)], 0.045),
      elipsoide([L(0.096, 0.122), 0.905, 0.0], [L(0.066, 0.084), 0.095, 0.078], 0.05),
      cono([0.09, 0.93, 0.0], [0.083, 0.53, 0.012], L(0.078, 0.086) * g, L(0.05, 0.048), 0.03),
      elipsoide([0.092, 0.745, 0.034], [L(0.066, 0.064) * g, 0.165, L(0.058, 0.055) * g], 0.045),
      elipsoide([0.062, 0.82, 0.0], [0.034, 0.09, 0.05], 0.03),
      elipsoide([0.083, 0.532, 0.02], [0.046, 0.05, 0.046], 0.03),
      cono([0.083, 0.52, 0.008], [0.082, 0.09, -0.02], L(0.047, 0.044), L(0.03, 0.027), 0.03),
      elipsoide([0.083, 0.39, -0.03], [L(0.05, 0.046) * g, 0.11, L(0.048, 0.044) * g], 0.035),
      elipsoide([0.082, 0.085, -0.02], [0.03, 0.036, 0.034], 0.02),
      // Pie
      elipsoide([0.082, 0.04, -0.045], [0.033, 0.038, 0.038], 0.02),
      cono([0.082, 0.042, -0.04], [0.086, 0.026, 0.155], 0.034, 0.026, 0.025),
      elipsoide([0.086, 0.03, 0.108], [0.046, 0.029, 0.046], 0.025),
    ];
    if (mujer) {
      P.push(elipsoide([0.074, 1.302, 0.068], [0.06, 0.058, 0.056], 0.025));
    } else {
      P.push(elipsoide([0.068, 1.36, 0.06], [0.078, 0.056, 0.04 * g], 0.045));
    }
    return P;
  }

  // Mano izquierda (la derecha es su reflejo). Los dedos siguen los huesos del esqueleto
  // para poder cerrarse en puño: cada falange va de una articulación a la siguiente.
  // (La z de cada dedo se separa un poco de la del hueso: no cambia el giro y evita que se peguen.)
  const DEDOS_MANO = [
    // [y, z, x de cada articulación (nudillo → punta), radio]
    [1.433, -0.023, [0.802, 0.841, 0.870, 0.892], 0.0087],
    [1.438, -0.046, [0.807, 0.846, 0.875, 0.900], 0.009],
    [1.437, -0.069, [0.802, 0.836, 0.865, 0.889], 0.0085],
    [1.433, -0.091, [0.792, 0.830, 0.851, 0.869], 0.0076],
  ];
  const PULGAR = [[0.738, 1.422, -0.023], [0.770, 1.403, -0.005], [0.797, 1.388, 0.011], [0.814, 1.378, 0.021]];

  function anatomiaMano(mujer) {
    const s = mujer ? 0.88 : 1;                        // las manos de mujer, algo más finas
    const P = [
      cono([0.64, 1.438, -0.05], [0.715, 1.438, -0.054], 0.023 * s, 0.022 * s, 0),             // muñeca
      caja([0.762, 1.436, -0.057], [0.036, 0.0085 * s, 0.03 * s], 0.0095 * s, 0.012),           // palma
      elipsoide([0.748, 1.429, -0.024], [0.03, 0.013 * s, 0.018 * s], 0.012),                    // base del pulgar
    ];
    for (const [y, z, xs, r] of DEDOS_MANO) {
      for (let i = 0; i < 3; i++) {
        P.push(cono([xs[i], y, z], [xs[i + 1], y, z], r * s * (1 - i * 0.09), r * s * (0.93 - i * 0.1), i ? 0.003 : 0.006));
      }
    }
    const rp = [0.0135, 0.011, 0.0095, 0.008];
    for (let i = 0; i < 3; i++) P.push(cono(PULGAR[i], PULGAR[i + 1], rp[i] * s, rp[i + 1] * s, 0.005));
    return P;
  }

  // Cabeza-máscara sin rasgos: cráneo, cara en cuña, mentón, pómulos y una ceja en V
  function anatomiaCabeza(mujer) {
    const s = mujer ? 0.955 : 1;
    const c = [0, 1.695, 0.002];
    const S = (x, y, z) => [c[0] + x * s, c[1] + y * s, c[2] + z * s];
    const R = r => r * s;
    return [
      cono([0, 1.545, -0.012], S(0, -0.035, -0.012), R(0.054), R(0.05), 0),          // cuello (tapa la unión)
      elipsoide(S(0, 0.018, -0.01), [R(0.073), R(0.095), R(0.09)], 0),               // cráneo
      elipsoide(S(0, -0.032, 0.03), [R(0.058), R(0.07), R(0.066)], 0.05),            // cara
      cono(S(0, -0.055, 0.035), S(0, -0.103, 0.062), R(0.04), R(0.017), 0.04),        // mentón
      elipsoide(S(0.041, -0.012, 0.048), [R(0.024), R(0.018), R(0.03)], 0.03),        // pómulo
      cono(S(0.0, 0.02, 0.083), S(0.05, 0.032, 0.062), R(0.0115), R(0.0085), 0.022),  // ceja en V
      cono(S(0.0, 0.02, 0.083), S(0.0, -0.035, 0.093), R(0.011), R(0.009), 0.02),     // arista de la nariz
      elipsoide(S(0.068, -0.004, -0.012), [R(0.012), R(0.026), R(0.022)], 0.025),     // "oreja" (disco lateral)
    ];
  }

  /* ---------- De la función a la malla (surface nets) ---------- */
  function mallar(prims, min, max, paso, mitad) {
    const nx = Math.ceil((max[0] - min[0]) / paso) + 1;
    const ny = Math.ceil((max[1] - min[1]) / paso) + 1;
    const nz = Math.ceil((max[2] - min[2]) / paso) + 1;
    const campo = new Float32Array(nx * ny * nz).fill(1);
    const I = (i, j, k) => i + nx * (j + ny * k);

    // Solo se calcula cerca de las formas: el espacio se divide en bloques
    const B = 6, margen = 0.05;
    for (let bk = 0; bk < nz; bk += B) for (let bj = 0; bj < ny; bj += B) for (let bi = 0; bi < nx; bi += B) {
      const x0 = min[0] + bi * paso, x1 = min[0] + Math.min(bi + B, nx - 1) * paso;
      const y0 = min[1] + bj * paso, y1 = min[1] + Math.min(bj + B, ny - 1) * paso;
      const z0 = min[2] + bk * paso, z1 = min[2] + Math.min(bk + B, nz - 1) * paso;
      const ax0 = mitad ? (x0 < 0 && x1 > 0 ? 0 : Math.min(Math.abs(x0), Math.abs(x1))) : x0;
      const ax1 = mitad ? Math.max(Math.abs(x0), Math.abs(x1)) : x1;
      const cerca = prims.filter(p => p.caja[0] - margen <= ax1 && p.caja[3] + margen >= ax0 &&
        p.caja[1] - margen <= y1 && p.caja[4] + margen >= y0 && p.caja[2] - margen <= z1 && p.caja[5] + margen >= z0);
      if (!cerca.length) continue;
      for (let k = bk; k < Math.min(bk + B, nz); k++) for (let j = bj; j < Math.min(bj + B, ny); j++) for (let i = bi; i < Math.min(bi + B, nx); i++) {
        const x = min[0] + i * paso;
        campo[I(i, j, k)] = evaluar(cerca, mitad ? Math.abs(x) : x, min[1] + j * paso, min[2] + k * paso);
      }
    }

    // Un vértice por celda que cruza la piel
    const celda = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
    const C = (i, j, k) => i + (nx - 1) * (j + (ny - 1) * k);
    const pos = [];
    const esquinas = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
    const aristas = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const v = new Float32Array(8);
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let dentro = 0;
      for (let e = 0; e < 8; e++) {
        v[e] = campo[I(i + esquinas[e][0], j + esquinas[e][1], k + esquinas[e][2])];
        if (v[e] < 0) dentro++;
      }
      if (dentro === 0 || dentro === 8) continue;
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (const [a, b] of aristas) {
        if ((v[a] < 0) === (v[b] < 0)) continue;
        const t = v[a] / (v[a] - v[b]);
        sx += esquinas[a][0] + t * (esquinas[b][0] - esquinas[a][0]);
        sy += esquinas[a][1] + t * (esquinas[b][1] - esquinas[a][1]);
        sz += esquinas[a][2] + t * (esquinas[b][2] - esquinas[a][2]);
        n++;
      }
      celda[C(i, j, k)] = pos.length / 3;
      pos.push(min[0] + (i + sx / n) * paso, min[1] + (j + sy / n) * paso, min[2] + (k + sz / n) * paso);
    }

    // Caras: por cada arista de la rejilla que cruza la piel, un cuadrado con las 4 celdas vecinas
    const idx = [];
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const a = campo[I(i, j, k)] < 0;
      // eje x
      if (i < nx - 1 && a !== (campo[I(i + 1, j, k)] < 0)) quad(C(i, j - 1, k - 1), C(i, j, k - 1), C(i, j, k), C(i, j - 1, k), a);
      if (j < ny - 1 && a !== (campo[I(i, j + 1, k)] < 0)) quad(C(i - 1, j, k - 1), C(i - 1, j, k), C(i, j, k), C(i, j, k - 1), a);
      if (k < nz - 1 && a !== (campo[I(i, j, k + 1)] < 0)) quad(C(i - 1, j - 1, k), C(i, j - 1, k), C(i, j, k), C(i - 1, j, k), a);
    }
    function quad(c0, c1, c2, c3, invertir) {
      const q = [celda[c0], celda[c1], celda[c2], celda[c3]];
      if (q.some(x => x < 0)) return;
      if (invertir) idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
      else idx.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    }
    return { pos, idx };
  }

  // Acerca cada vértice a la piel exacta y calcula su normal con el gradiente
  function pulir(prims, pos, mitad) {
    const n = new Float32Array(pos.length);
    const e = 0.0008;
    const f = (x, y, z) => evaluar(prims, mitad ? Math.abs(x) : x, y, z);
    for (let i = 0; i < pos.length; i += 3) {
      let x = pos[i], y = pos[i + 1], z = pos[i + 2];
      for (let paso = 0; paso < 2; paso++) {
        const d = f(x, y, z);
        let gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e);
        const l = Math.hypot(gx, gy, gz) || 1;
        gx /= l; gy /= l; gz /= l;
        if (paso === 0) { x -= gx * d; y -= gy * d; z -= gz * d; }
        n[i] = gx; n[i + 1] = gy; n[i + 2] = gz;
      }
      pos[i] = x; pos[i + 1] = y; pos[i + 2] = z;
    }
    return n;
  }

  /* ---------- API ---------- */
  const cache = new Map();

  function crear({ mujer = 0, complexion = 0 } = {}) {
    const clave = `${mujer}|${complexion.toFixed(2)}`;
    if (cache.has(clave)) return cache.get(clave).clone();

    const cuerpo = anatomia(mujer, complexion);
    const A = mallar(cuerpo, [-0.705, -0.012, -0.175], [0.705, 1.64, 0.215], 0.0085, true);
    const nA = pulir(cuerpo, A.pos, true);

    // Manos con más detalle (izquierda y su reflejo)
    const mano = anatomiaMano(mujer);
    const H = mallar(mano, [0.655, 1.36, -0.112], [0.915, 1.48, 0.045], 0.0028, false);
    const nH = pulir(mano, H.pos, false);

    // Cabeza con detalle fino
    const cabeza = anatomiaCabeza(mujer);
    const C = mallar(cabeza, [-0.105, 1.54, -0.125], [0.105, 1.83, 0.13], 0.0032, true);
    const nC = pulir(cabeza, C.pos, true);

    const pos = [...A.pos], nor = [...nA], idx = [...A.idx];
    {
      const base = pos.length / 3;
      pos.push(...C.pos); nor.push(...nC);
      for (let i = 0; i < C.idx.length; i++) idx.push(base + C.idx[i]);
    }
    for (const lado of [1, -1]) {
      const base = pos.length / 3;
      for (let i = 0; i < H.pos.length; i += 3) {
        pos.push(H.pos[i] * lado, H.pos[i + 1], H.pos[i + 2]);
        nor.push(nH[i] * lado, nH[i + 1], nH[i + 2]);
      }
      for (let i = 0; i < H.idx.length; i += 3) {
        if (lado === 1) idx.push(base + H.idx[i], base + H.idx[i + 1], base + H.idx[i + 2]);
        else idx.push(base + H.idx[i], base + H.idx[i + 2], base + H.idx[i + 1]);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setIndex(idx);
    cache.set(clave, geo);
    return geo.clone();
  }

  // Pesos de piel: cada vértice se pega a los huesos más cercanos
  const SEGMENTOS = [
    ['Hips', 'Spine'], ['Spine', 'Spine1'], ['Spine1', 'Spine2'], ['Spine2', 'Neck'], ['Neck', 'Head'], ['Head', 'HeadTop_End'],
    ['LeftShoulder', 'LeftArm'], ['LeftArm', 'LeftForeArm'], ['LeftForeArm', 'LeftHand'], ['LeftHand', 'LeftHandMiddle1'],
    ['RightShoulder', 'RightArm'], ['RightArm', 'RightForeArm'], ['RightForeArm', 'RightHand'], ['RightHand', 'RightHandMiddle1'],
    ['LeftUpLeg', 'LeftLeg'], ['LeftLeg', 'LeftFoot'], ['LeftFoot', 'LeftToeBase'], ['LeftToeBase', 'LeftToe_End'],
    ['RightUpLeg', 'RightLeg'], ['RightLeg', 'RightFoot'], ['RightFoot', 'RightToeBase'], ['RightToeBase', 'RightToe_End'],
  ];
  // Falanges: cada dedo es una cadena propia (sus vértices no se mezclan con los del dedo de al lado)
  for (const lado of ['Left', 'Right']) {
    for (const d of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
      for (let i = 1; i <= 3; i++) SEGMENTOS.push([`${lado}Hand${d}${i}`, `${lado}Hand${d}${i + 1}`, lado + d]);
    }
  }

  function pesar(geo, esqueleto) {
    const porNombre = {};
    esqueleto.bones.forEach((b, i) => {
      const inv = esqueleto.boneInverses[i].clone().invert();
      porNombre[b.name.replace('mixamorig:', '').replace('mixamorig', '')] = { i, p: new THREE.Vector3().setFromMatrixPosition(inv) };
    });
    const segs = [];
    for (const [a, b, cadena] of SEGMENTOS) {
      const A = porNombre[a];
      if (!A) continue;
      if (cadena && !porNombre[b]) continue;
      let Bp;
      if (b && porNombre[b]) Bp = porNombre[b].p;
      else if (b === 'HeadTop_End') Bp = A.p.clone().add(new THREE.Vector3(0, 0.17, 0));
      else Bp = A.p.clone().add(new THREE.Vector3(Math.sign(A.p.x) * 0.09, 0, 0)); // la mano
      segs.push({ i: A.i, a: A.p, b: Bp, nombre: a, cadena: cadena || null, palma: /Hand$/.test(a) });
    }
    const hayDedos = segs.some(s => s.cadena);

    const pos = geo.attributes.position, n = pos.count;
    const sIdx = new Uint16Array(n * 4), sPes = new Float32Array(n * 4);
    const p = new THREE.Vector3(), ab = new THREE.Vector3(), ap = new THREE.Vector3();
    for (let v = 0; v < n; v++) {
      p.fromBufferAttribute(pos, v);
      const enMano = Math.abs(p.x) > 0.725;
      if (enMano && hayDedos) { pesarMano(p, segs, sIdx, sPes, v); continue; }
      const cand = [];
      for (const s of segs) {
        if (s.cadena) continue;
        // nada del lado contrario
        if (Math.abs(s.a.x) > 0.03 && Math.sign(s.a.x) !== Math.sign(p.x) && Math.abs(p.x) > 0.02) continue;
        ab.subVectors(s.b, s.a); ap.subVectors(p, s.a);
        const t = Math.max(0, Math.min(1, ap.dot(ab) / ab.lengthSq()));
        const d = ap.sub(ab.multiplyScalar(t)).length();
        cand.push([s.i, 1 / Math.pow(d * d + 1e-5, 2.2)]);
      }
      cand.sort((x, y) => y[1] - x[1]);
      const top = cand.slice(0, 4);
      // Manos (si el esqueleto no tiene dedos): rígidas, pegadas a su hueso
      if (enMano) { top.length = 1; }
      // La cabeza es rígida: va con su hueso
      if (p.y > 1.655 && porNombre.Head) { top.length = 0; top.push([porNombre.Head.i, 1]); }
      const total = top.reduce((s, c) => s + c[1], 0);
      top.forEach(([i, w], k) => { sIdx[v * 4 + k] = i; sPes[v * 4 + k] = w / total; });
    }
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(sIdx, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(sPes, 4));
    return geo;
  }

  // Vértices de la mano: van con la falange más cercana (y se funden solo con su vecina de la
  // misma cadena o con la palma), para que al cerrar el puño los dedos no se arrastren entre sí.
  const _ab = new THREE.Vector3(), _ap = new THREE.Vector3();
  function distSeg(p, s) {
    _ab.subVectors(s.b, s.a); _ap.subVectors(p, s.a);
    const t = Math.max(0, Math.min(1, _ap.dot(_ab) / _ab.lengthSq()));
    return _ap.sub(_ab.multiplyScalar(t)).length();
  }
  function pesarMano(p, segs, sIdx, sPes, v) {
    const lado = Math.sign(p.x);
    const mios = segs.filter(s => (s.cadena || s.palma) && Math.sign(s.a.x) === lado);
    let mejor = null, dMejor = 1e9;
    for (const s of mios) { const d = distSeg(p, s); if (d < dMejor) { dMejor = d; mejor = s; } }
    const cand = [];
    for (const s of mios) {
      if (s !== mejor && !(mejor.cadena ? (s.cadena === mejor.cadena || s.palma) : s.cadena)) continue;
      const d = distSeg(p, s);
      cand.push([s.i, 1 / Math.pow(d * d + 2e-6, 3)]);
    }
    cand.sort((x, y) => y[1] - x[1]);
    const top = cand.slice(0, 2);
    const total = top.reduce((s, c) => s + c[1], 0);
    top.forEach(([i, w], k) => { sIdx[v * 4 + k] = i; sPes[v * 4 + k] = w / total; });
  }

  window.CuerpoSDF = { crear, pesar };
})();
