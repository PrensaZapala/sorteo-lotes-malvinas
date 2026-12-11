/* Plano y padrón de EJEMPLO para probar la aplicación hasta tener el SVG definitivo de AutoCAD.
   531 lotes: 23 manzanas rectangulares de 22 lotes + 1 manzana comercial (22 lotes) + 1 manzana chica de 3 lotes.
   Manzanas con esquinas redondeadas (sin clipPath para máximo rendimiento) y paleta Loteo Malvinas Argentinas. */
(function () {
  'use strict';

  /* Genera un rectángulo o un path con esquinas redondeadas selectivas (tl, tr, br, bl). */
  function formaRect(x, y, w, h, tl, tr, br, bl, attrs) {
    if (!tl && !tr && !br && !bl) {
      return `<rect ${attrs} x="${x}" y="${y}" width="${w}" height="${h}"/>`;
    }
    const x1 = x + w, y1 = y + h;
    const d = [
      `M${x + tl} ${y}`,
      `L${x1 - tr} ${y}`,
      tr ? `A${tr} ${tr} 0 0 1 ${x1} ${y + tr}` : '',
      `L${x1} ${y1 - br}`,
      br ? `A${br} ${br} 0 0 1 ${x1 - br} ${y1}` : '',
      `L${x + bl} ${y1}`,
      bl ? `A${bl} ${bl} 0 0 1 ${x} ${y1 - bl}` : '',
      `L${x} ${y + tl}`,
      tl ? `A${tl} ${tl} 0 0 1 ${x + tl} ${y}` : '',
      'Z'
    ].filter(Boolean).join(' ');
    return `<path ${attrs} d="${d}"/>`;
  }

  function generarPlanoEjemplo() {
    const LW = 10, LD = 25;            // ancho y fondo del lote
    const MW = 11 * LW, MH = 2 * LD;   // manzana 110 x 50
    const R = 5;                       // radio de las esquinas redondeadas de cada manzana
    const CALLE = 16, AV = 28, MARGEN = 34;
    const COLS = 5, FILAS = 5;
    const xCol = c => MARGEN + c * (MW + CALLE);
    const yFila = f => MARGEN + f * (MH + CALLE) + (f >= 2 ? AV - CALLE : 0);
    const W = MARGEN * 2 + COLS * MW + (COLS - 1) * CALLE;
    const H = MARGEN * 2 + FILAS * MH + (FILAS - 1) * CALLE + (AV - CALLE);
    const pad = n => String(n).padStart(2, '0');
    const o = [];

    o.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm">`);
    o.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="#e6eff6"/>`);

    // Avenida
    const yAv = yFila(2) - AV;
    o.push(`<rect x="0" y="${yAv}" width="${W}" height="${AV}" fill="#d5e3f0"/>`);
    o.push(`<rect x="0" y="${yAv + AV / 2 - 1.3}" width="${W}" height="2.6" rx="1.3" fill="#73a56b"/>`);

    // Nombres de calles
    const txt = (x, y, t, rot) => `<text x="${x}" y="${y}" font-family="Sofia Sans, Segoe UI, Arial" font-size="4.2" font-weight="600" fill="#567aba" text-anchor="middle" dominant-baseline="central" letter-spacing="0.6"${rot ? ` transform="rotate(-90 ${x} ${y})"` : ''}>${t}</text>`;
    o.push(txt(W / 2, yAv + AV / 2 - 6.5, 'AV. DE LOS PIONEROS'));
    o.push(txt(W / 2, yAv + AV / 2 + 6.5, 'AV. DE LOS PIONEROS'));
    const vert = ['LOS AROMOS', 'LAS ACACIAS', 'LOS CEIBOS', 'LOS JACARANDÁS'];
    vert.forEach((n, i) => {
      const x = xCol(i) + MW + CALLE / 2;
      o.push(txt(x, yFila(0) + MH / 2, n, true));
      o.push(txt(x, yFila(3) + MH + CALLE / 2, n, true));
    });
    const hor = [['SAN MARTÍN', 0], ['BELGRANO', 2], ['SARMIENTO', 3], ['MORENO', 4]];
    hor.forEach(([n, f]) => {
      o.push(txt(xCol(1) + MW / 2, yFila(f) - CALLE / 2, n));
      o.push(txt(xCol(3) + MW / 2, yFila(f) - CALLE / 2, n));
    });
    o.push(txt(MARGEN / 2, H / 2, 'RUTA PROVINCIAL', true));

    // Norte
    const nx = W - MARGEN / 2, ny = MARGEN / 2;
    o.push(`<g><circle cx="${nx}" cy="${ny}" r="9" fill="#fff" stroke="#567aba" stroke-width="0.7"/><path d="M${nx} ${ny - 7} L${nx + 3.5} ${ny + 4} L${nx} ${ny + 2} L${nx - 3.5} ${ny + 4} Z" fill="#1e3d7f"/><text x="${nx}" y="${ny + 6.6}" font-family="Sofia Sans, Segoe UI, Arial" font-size="3.6" font-weight="bold" text-anchor="middle" fill="#1e3d7f">N</text></g>`);

    let n = 0;
    for (let f = 0; f < FILAS; f++) {
      for (let c = 0; c < COLS; c++) {
        n++;
        const x = xCol(c), y = yFila(f), m = pad(n);
        // Sombra suave debajo de la manzana redondeada
        o.push(`<rect x="${x + 0.8}" y="${y + 1.1}" width="${MW}" height="${MH}" rx="${R}" ry="${R}" fill="#bdd0e2" opacity="0.55"/>`);
        if (n === 25) {
          // Manzana chica: 3 lotes (lote 1 con esquinas izq redondeadas) y espacio verde (esquinas der redondeadas)
          for (let l = 1; l <= 3; l++) {
            const tl = l === 1 ? R : 0, bl = l === 1 ? R : 0;
            o.push(formaRect(x + (l - 1) * 14, y, 14, MH, tl, 0, 0, bl, `id="M${m}-L${pad(l)}" fill="#ffffff" stroke="#7d98c2" stroke-width="0.4"`));
          }
          o.push(formaRect(x + 42, y, MW - 42, MH, 0, R, R, 0, `fill="#b7d9b0" stroke="#7d98c2" stroke-width="0.4"`));
          for (let i = 0; i < 9; i++) {
            const tx = x + 50 + (i % 3) * 20 + (Math.floor(i / 3) % 2) * 6, ty = y + 10 + Math.floor(i / 3) * 15;
            o.push(`<circle cx="${tx}" cy="${ty}" r="3.4" fill="#31a753" opacity="0.72" stroke="#1e7438" stroke-width="0.35"/>`);
          }
          o.push(`<text x="${x + 76}" y="${y + MH / 2}" font-family="Sofia Sans, Segoe UI, Arial" font-size="4" font-weight="bold" fill="#1e6032" text-anchor="middle" dominant-baseline="central">ESPACIO VERDE</text>`);
        } else {
          const com = n === 13 ? '-C' : '';
          for (let i = 0; i < 11; i++) {
            const lSup = i + 1, lInf = 22 - i;
            o.push(formaRect(x + i * LW, y, LW, LD, i === 0 ? R : 0, i === 10 ? R : 0, 0, 0, `id="M${m}-L${pad(lSup)}${com}" fill="#ffffff" stroke="#7d98c2" stroke-width="0.4"`));
            o.push(formaRect(x + i * LW, y + LD, LW, LD, 0, 0, i === 10 ? R : 0, i === 0 ? R : 0, `id="M${m}-L${pad(lInf)}${com}" fill="#ffffff" stroke="#7d98c2" stroke-width="0.4"`));
          }
        }
        // Contorno exterior redondeado encima de los lotes
        o.push(`<rect id="M${m}" x="${x}" y="${y}" width="${MW}" height="${MH}" rx="${R}" ry="${R}" fill="none" stroke="#1e3d7f" stroke-width="1" pointer-events="none"/>`);
      }
    }
    o.push('</svg>');
    return o.join('\n');
  }

  const NOMBRES = ['María', 'José', 'Juan', 'Ana', 'Carlos', 'Laura', 'Jorge', 'Silvia', 'Luis', 'Marta', 'Miguel', 'Claudia',
    'Roberto', 'Patricia', 'Daniel', 'Graciela', 'Sergio', 'Mónica', 'Ricardo', 'Andrea', 'Diego', 'Verónica', 'Pablo',
    'Natalia', 'Martín', 'Gabriela', 'Fernando', 'Romina', 'Alejandro', 'Florencia', 'Hugo', 'Lucía', 'Raúl', 'Valeria',
    'Gustavo', 'Carolina', 'Marcelo', 'Paola', 'Facundo', 'Soledad', 'Matías', 'Agustina', 'Nicolás', 'Camila', 'Ramón',
    'Rosa', 'Héctor', 'Beatriz', 'Oscar', 'Noelia', 'Emanuel', 'Milagros', 'Walter', 'Julieta', 'Cristian', 'Belén'];
  const SEGUNDOS = ['Alberto', 'Inés', 'Esteban', 'Belén', 'Andrés', 'Sofía', 'Gabriel', 'Elena', 'Ignacio', 'Victoria', 'Ezequiel', 'Del Carmen', 'Fernanda', 'Antonio'];
  const APELLIDOS = ['González', 'Rodríguez', 'Gómez', 'Fernández', 'López', 'Díaz', 'Martínez', 'Pérez', 'García', 'Sánchez',
    'Romero', 'Sosa', 'Álvarez', 'Torres', 'Ruiz', 'Ramírez', 'Flores', 'Acosta', 'Benítez', 'Medina', 'Suárez', 'Herrera',
    'Aguirre', 'Pereyra', 'Gutiérrez', 'Giménez', 'Molina', 'Silva', 'Castro', 'Rojas', 'Ortiz', 'Núñez', 'Luna', 'Juárez',
    'Cabrera', 'Ríos', 'Ferreyra', 'Godoy', 'Morales', 'Domínguez', 'Moreno', 'Peralta', 'Vega', 'Carrizo', 'Quiroga',
    'Castillo', 'Ledesma', 'Muñoz', 'Ojeda', 'Ponce', 'Vera', 'Vázquez', 'Villalba', 'Cardozo', 'Navarro', 'Ramos', 'Arias',
    'Coronel', 'Córdoba', 'Figueroa', 'Correa', 'Cáceres', 'Vargas', 'Maldonado', 'Mansilla', 'Farías', 'Rivero', 'Paz'];

  function generarPersonasEjemplo() {
    let s = 20261211;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const pick = a => a[Math.floor(rnd() * a.length)];
    const nums = Array.from({ length: 800 }, (_, i) => i + 1);
    for (let i = nums.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [nums[i], nums[j]] = [nums[j], nums[i]]; }
    return nums.slice(0, 700).sort((a, b) => a - b).map(num => {
      let ap = pick(APELLIDOS); if (rnd() < 0.25) ap += ' ' + pick(APELLIDOS);
      let no = pick(NOMBRES); if (rnd() < 0.4) no += ' ' + pick(SEGUNDOS);
      return { num, nombre: `${ap.toUpperCase()}, ${no}`, dni: String(20000000 + Math.floor(rnd() * 25000000)) };
    });
  }

  window.generarPlanoEjemplo = generarPlanoEjemplo;
  window.generarPersonasEjemplo = generarPersonasEjemplo;
})();
