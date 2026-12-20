/* ==================================================================
 * RADAR: hexágono con los 6 pilares (como las cartas de fútbol)
 * ------------------------------------------------------------------
 *   Radar.svg([{ nombre, valor }])   valor = nota del pilar, de 1 a 99
 *
 * 0 queda en el centro y 99 en el borde. La figura rellena llega más
 * o menos lejos en cada punta según la nota de ese pilar.
 * ================================================================== */

(function () {
  const R = 70;                 // radio del borde (99)
  const MAX = 99;
  const C = 120;                // centro del dibujo (viewBox 240 × 240)

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const punto = (i, n, r) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;   // la primera faceta, arriba
    return [C + Math.cos(a) * r, C + Math.sin(a) * r];
  };
  const poligono = (n, r) => Array.from({ length: n }, (_, i) => punto(i, n, r).map(v => v.toFixed(1)).join(',')).join(' ');
  // Los nombres largos («Estudios y trabajo») se parten en dos líneas
  const lineas = t => {
    if (t.length <= 12) return [t];
    const p = t.split(' ');
    const corte = Math.ceil(p.length / 2);
    return [p.slice(0, corte).join(' '), p.slice(corte).join(' ')];
  };

  function svg(pilares) {
    const n = pilares.length;
    if (n < 3) return '';
    const radio = v => (Math.max(0, Math.min(MAX, v ?? 0)) / MAX) * R;

    // Anillos de 25, 50 y 75
    const anillos = [25, 50, 75].map(v =>
      `<polygon points="${poligono(n, radio(v))}" class="rd-anillo"/>`).join('');
    const ejes = pilares.map((_, i) => {
      const [x, y] = punto(i, n, R);
      return `<line x1="${C}" y1="${C}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" class="rd-eje"/>`;
    }).join('');

    const pts = pilares.map((f, i) => punto(i, n, Math.max(radio(f.valor), 2)));
    const figura = pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ');
    const vertices = pts.map(([x, y], i) =>
      `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" class="rd-vertice"/>`).join('');

    const etiquetas = pilares.map((f, i) => {
      const [x, y] = punto(i, n, R + 20);
      const ancla = Math.abs(x - C) < 4 ? 'middle' : x > C ? 'start' : 'end';
      const ls = lineas(f.nombre);
      const extra = (ls.length - 1) * 12;
      // Arriba, el texto sube para no tapar el hexágono
      const dy = (y < C - 10 ? -4 - extra : y > C + 10 ? 10 : 3);
      const nombre = ls.map((l, k) => `<tspan x="${x.toFixed(1)}" dy="${k ? 12 : 0}">${esc(l)}</tspan>`).join('');
      return `<text x="${x.toFixed(1)}" y="${(y + dy).toFixed(1)}" text-anchor="${ancla}" class="rd-nombre">${nombre}</text>
        <text x="${x.toFixed(1)}" y="${(y + dy + extra + 13).toFixed(1)}" text-anchor="${ancla}" class="rd-valor">${f.valor ?? '—'}</text>`;
    }).join('');

    return `
      <svg viewBox="0 0 240 240" class="radar-svg" role="img" aria-label="Radar de tus pilares">
        <defs>
          <radialGradient id="rd-relleno" cx="50%" cy="50%" r="50%">
            <stop offset="0" stop-color="var(--holo)" stop-opacity="0.15"/>
            <stop offset="1" stop-color="var(--holo)" stop-opacity="0.5"/>
          </radialGradient>
        </defs>
        <polygon points="${poligono(n, R)}" class="rd-fondo"/>
        ${anillos}${ejes}
        <polygon points="${figura}" class="rd-figura" fill="url(#rd-relleno)"/>
        ${vertices}
        ${etiquetas}
      </svg>`;
  }

  window.Radar = { svg };
})();
