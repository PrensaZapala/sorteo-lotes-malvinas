/* Motor del plano: carga un SVG, detecta manzanas y lotes por su id, dibuja etiquetas
   (número de lote, tilde, número y nombre del adjudicatario) y anima el zoom.

   Convención de ids en el SVG:
     Lote:      M12-L05      (manzana 12, lote 5)       también vale "M12_L5", "Mz12-L5", "Manzana12-Lote5"
     Comercial: M12-L05-C    (o class="comercial", o data-comercial="1")
     Manzana:   M12          (opcional: contorno de la manzana)
   Alternativa: atributos data-manzana="12" data-lote="5" en el elemento del lote. */
(function () {
  'use strict';

  const SVGNS = 'http://www.w3.org/2000/svg';
  const SEP = '[\\s_.\\-]*';
  const RE_LOTE = new RegExp(`^M(?:z|anzana)?${SEP}(\\d+[A-Za-z]?)${SEP}L(?:ote)?${SEP}(\\d+[A-Za-z]?)(?:${SEP}(C|COM|COMERCIAL))?$`, 'i');
  const RE_MANZANA = new RegExp(`^M(?:z|anzana)?${SEP}(\\d+[A-Za-z]?)$`, 'i');
  const EXCLUIR_ATTR = /^(xmlns.*|width|height|viewbox|x|y|version|preserveaspectratio|id|baseprofile|enable-background|xml:.*)$/i;
  const FUENTE = '"Sofia Sans", "Segoe UI", "Helvetica Neue", Arial, sans-serif';

  const norm = s => String(s).trim().replace(/^0+(?=\d)/, '').toUpperCase();
  const clave = (m, l) => `${m}-${l}`;
  const cmpNat = (a, b) => String(a).localeCompare(String(b), 'es', { numeric: true });
  const r3 = n => Math.round(n * 1000) / 1000;

  function crear(tag, attrs, padre) {
    const e = document.createElementNS(SVGNS, tag);
    if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (padre) padre.appendChild(e);
    return e;
  }
  function texto(padre, cls, txt, x, y, size, extra) {
    const t = crear('text', Object.assign({ class: cls, x: r3(x), y: r3(y), 'font-size': r3(size) }, extra || {}), padre);
    t.textContent = txt;
    return t;
  }
  function union(a, b) {
    if (!a) return b; if (!b) return a;
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
  }

  /* Medición de texto con canvas (ancho por unidad de tamaño de fuente). */
  const ctx = document.createElement('canvas').getContext('2d');
  const cacheAncho = new Map();
  function ancho(txt, peso) {
    const k = peso + '|' + txt;
    let w = cacheAncho.get(k);
    if (w === undefined) {
      ctx.font = `${peso} 100px ${FUENTE}`;
      w = ctx.measureText(txt).width / 100;
      cacheAncho.set(k, w);
    }
    return w;
  }
  function partirEnDos(nombre, peso) {
    const pal = nombre.split(/\s+/).filter(Boolean);
    if (pal.length < 2) return [nombre];
    let mejor = null, mejorW = Infinity;
    for (let i = 1; i < pal.length; i++) {
      const a = pal.slice(0, i).join(' '), b = pal.slice(i).join(' ');
      const w = Math.max(ancho(a, peso), ancho(b, peso));
      if (w < mejorW) { mejorW = w; mejor = [a, b]; }
    }
    return mejor;
  }
  const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  class Plano {
    constructor(cont, op) {
      this.cont = cont;
      this.op = op || {};
      this.lotes = new Map();
      this.manzanas = new Map();
      this.firmas = new Map();
      this.advertencias = [];
      this.vb = null;
      this.vbTotal = null;
      this.vistaActual = { modo: 'general', manzana: null };
      this._anim = null;
      this._animTimer = null;
      cont.style.overflow = 'hidden';
      if (window.ResizeObserver) new ResizeObserver(() => this._reajustar()).observe(cont);
      else window.addEventListener('resize', () => this._reajustar());

      cont.addEventListener('click', (e) => {
        const mh = e.target.closest ? e.target.closest('[data-mz-hit]') : null;
        if (mh && this.op.onClickManzana) return this.op.onClickManzana(mh.getAttribute('data-mz-hit'));
        const t = e.target.closest ? e.target.closest('[data-clave]') : null;
        if (t && this.op.onClickLote) return this.op.onClickLote(t.getAttribute('data-clave'));
        const b = e.target.closest ? e.target.closest('[data-manzana-borde]') : null;
        if (b && this.op.onClickManzana) this.op.onClickManzana(b.getAttribute('data-manzana-borde'));
      });
      cont.addEventListener('mousemove', (e) => {
        const mh = e.target.closest ? e.target.closest('[data-mz-hit]') : null;
        if (mh) {
          const m = mh.getAttribute('data-mz-hit');
          if (this._hover !== 'M:' + m) {
            this._hover = 'M:' + m;
            if (this.op.onHoverManzana) this.op.onHoverManzana(m);
            else if (this.op.onHover) this.op.onHover(null);
          }
          return;
        }
        const t = e.target.closest ? e.target.closest('[data-clave]') : null;
        const k = t ? t.getAttribute('data-clave') : null;
        if (k !== this._hover) {
          this._hover = k;
          if (this.op.onHover) this.op.onHover(k);
        }
      });
      cont.addEventListener('mouseleave', () => {
        this._hover = null;
        if (this.op.onHover) this.op.onHover(null);
      });
    }

    /* ---------------- Carga ---------------- */
    cargar(textoSVG) {
      const doc = new DOMParser().parseFromString(textoSVG, 'image/svg+xml');
      if (doc.getElementsByTagName('parsererror').length) throw new Error('El archivo no es un SVG válido.');
      const orig = doc.documentElement;
      if (!orig || orig.localName !== 'svg') throw new Error('El archivo no contiene un elemento <svg>.');

      this._cancelarAnim();
      this.cont.textContent = '';
      this.lotes = new Map(); this.manzanas = new Map(); this.firmas = new Map(); this.advertencias = [];
      this._sel = null; this._marco = null;

      const svg = crear('svg', { class: 'plano-svg' + (this.op.interactivo ? ' interactivo' : ''), preserveAspectRatio: 'xMidYMid meet' });
      const contenido = crear('g', { class: 'plano-contenido' }, svg);
      for (const at of Array.from(orig.attributes)) {
        if (!EXCLUIR_ATTR.test(at.name)) { try { contenido.setAttribute(at.name, at.value); } catch (e) { /* */ } }
      }
      for (const n of Array.from(orig.childNodes)) contenido.appendChild(document.importNode(n, true));
      const overlay = crear('g', { class: 'plano-overlay' }, svg);
      this.capaLotes = crear('g', { class: 'capa-lotes' }, overlay);
      this.capaHoverMz = crear('g', { class: 'capa-hover-mz' }, overlay);
      this.capaManzanas = crear('g', { class: 'capa-manzanas' }, overlay);
      this.capaEfectos = crear('g', { class: 'capa-efectos' }, overlay);
      this.cont.appendChild(svg);
      this.svg = svg; this.contenido = contenido; this.overlay = overlay;

      let vb = null;
      const vbAttr = orig.getAttribute('viewBox');
      if (vbAttr) {
        const p = vbAttr.trim().split(/[\s,]+/).map(Number);
        if (p.length === 4 && p.every(isFinite) && p[2] > 0 && p[3] > 0) vb = { x: p[0], y: p[1], w: p[2], h: p[3] };
      }
      svg.setAttribute('viewBox', vb ? `${vb.x} ${vb.y} ${vb.w} ${vb.h}` : '0 0 100 100');
      if (!vb) {
        const b = contenido.getBBox();
        vb = { x: b.x, y: b.y, w: b.width || 100, h: b.height || 100 };
      }

      // Detección de lotes y manzanas
      for (const elm of contenido.querySelectorAll('[id],[data-lote]')) {
        const id = elm.getAttribute('id') || '';
        const dl = elm.getAttribute('data-lote'), dm = elm.getAttribute('data-manzana');
        let m, l, com = false, mt;
        if (dl && dm) { m = norm(dm); l = norm(dl); }
        else if ((mt = RE_LOTE.exec(id))) { m = norm(mt[1]); l = norm(mt[2]); com = !!mt[3]; }
        else if ((mt = RE_MANZANA.exec(id))) {
          const mz = this._manzana(norm(mt[1]));
          mz.borde = elm;
          elm.classList.add('manzana-borde');
          elm.setAttribute('data-manzana-borde', mz.id);
          continue;
        } else continue;
        com = com || /(^|\s)comercial(\s|$)/i.test(elm.getAttribute('class') || '') ||
          /^(1|true|si|sí)$/i.test(elm.getAttribute('data-comercial') || '');
        const k = clave(m, l);
        if (this.lotes.has(k)) { this.advertencias.push(`Lote repetido: manzana ${m}, lote ${l} (id "${id}")`); continue; }
        elm.classList.add('lote');
        if (com) elm.classList.add('comercial');
        elm.setAttribute('data-clave', k);
        this.lotes.set(k, { clave: k, manzana: m, lote: l, comercial: com, el: elm, bbox: null, lbl: null, lblIn: null });
        this._manzana(m).lotes.push(k);
      }

      for (const lote of this.lotes.values()) {
        lote.bbox = this._bbox(lote.el);
        lote.lbl = crear('g', { class: 'lbl', 'data-lbl': lote.clave }, this.capaLotes);
        lote.lblIn = crear('g', { class: 'lbl-in' }, lote.lbl);
      }

      // Manzanas ordenadas, con su recuadro y rótulo para la vista general
      const ordenadas = Array.from(this.manzanas.values()).filter(mz => mz.lotes.length).sort((a, b) => cmpNat(a.id, b.id));
      this.manzanas = new Map();
      for (const mz of ordenadas) {
        mz.lotes.sort((a, b) => cmpNat(this.lotes.get(a).lote, this.lotes.get(b).lote));
        let b = mz.borde ? this._bbox(mz.borde) : null;
        for (const k of mz.lotes) b = union(b, this.lotes.get(k).bbox);
        mz.bbox = b;
        mz.comerciales = mz.lotes.filter(k => this.lotes.get(k).comercial).length;
        if (b) {
          const rx = mz.borde ? parseFloat(mz.borde.getAttribute('rx')) || 0 : 0;
          const ry = mz.borde ? parseFloat(mz.borde.getAttribute('ry')) || rx : 0;
          mz.rx = rx; mz.ry = ry;
          if (this.op.interactivo) {
            const hitAttrs = { class: 'mz-hit', 'data-mz-hit': mz.id, x: r3(b.x), y: r3(b.y), width: r3(b.w), height: r3(b.h) };
            if (rx > 0) { hitAttrs.rx = r3(rx); hitAttrs.ry = r3(ry || rx); }
            crear('rect', hitAttrs, this.capaHoverMz);
          }
          const s = Math.min(b.w, b.h) * 0.44;
          const g = crear('g', { class: 'lbl-manzana' + (mz.comerciales === mz.lotes.length ? ' comercial' : ''), transform: `translate(${r3(b.x + b.w / 2)} ${r3(b.y + b.h / 2)})`, 'stroke-width': r3(s * 0.1) }, this.capaManzanas);
          const titulo = mz.comerciales === mz.lotes.length ? 'COMERCIAL' : 'MANZANA';
          const sT = Math.min(s * 0.25, (b.w * 0.86) / ancho(titulo, 800));
          texto(g, 'lm-titulo', titulo, 0, -s * 0.68, sT);
          texto(g, 'lm-num', mz.id, 0, -s * 0.02, Math.min(s * 0.96, (b.w * 0.84) / ancho(mz.id, 800)));
          mz.lblProg = texto(g, 'lm-prog', '', 0, s * 0.72, Math.min(s * 0.29, (b.w * 0.88) / ancho('22 / 22 sorteados', 700)));
          mz.lblG = g;
        }
        this.manzanas.set(mz.id, mz);
      }

      this.vbTotal = vb;
      this.vb = null;
      this.irA(this.vistaActual, false);
      return this.resumen();
    }

    resumen() {
      let com = 0;
      for (const l of this.lotes.values()) if (l.comercial) com++;
      return { lotes: this.lotes.size, manzanas: this.manzanas.size, comerciales: com, advertencias: this.advertencias.slice() };
    }

    _manzana(id) {
      let mz = this.manzanas.get(id);
      if (!mz) { mz = { id, lotes: [], borde: null, bbox: null }; this.manzanas.set(id, mz); }
      return mz;
    }

    /* Caja del elemento en coordenadas del overlay (tiene en cuenta transformaciones anidadas). */
    _bbox(elm) {
      let b;
      try { b = elm.getBBox(); } catch (e) { return null; }
      const m1 = elm.getScreenCTM ? elm.getScreenCTM() : null;
      const m0 = this.overlay.getScreenCTM();
      if (!m1 || !m0) return { x: b.x, y: b.y, w: b.width, h: b.height };
      const m = m0.inverse().multiply(m1);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]]) {
        const p = new DOMPoint(x, y).matrixTransform(m);
        x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
      }
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }

    /* ---------------- Estado (sorteados, etiquetas) ---------------- */
    aplicarEstado(estado, personas, opc) {
      if (!this.svg) return;
      const asig = estado.asignaciones || {};
      const mostrarNum = !estado.config || estado.config.mostrarNumerosLote !== false;
      const ocultar = (opc && opc.ocultar) || null;
      for (const lote of this.lotes.values()) {
        const a = lote.clave === ocultar ? null : asig[lote.clave];
        const p = a ? personas.get(a.num) : null;
        const firma = a ? `A|${a.num}|${p ? p.nombre : ''}|${mostrarNum}` : `L|${mostrarNum}`;
        lote.el.classList.toggle('sorteado', !!a);
        lote.lbl.classList.toggle('sorteado', !!a);
        if (this.firmas.get(lote.clave) !== firma) {
          this.firmas.set(lote.clave, firma);
          this._etiqueta(lote, a, p, mostrarNum);
        }
      }
      for (const mz of this.manzanas.values()) {
        if (!mz.lblProg) continue;
        let n = 0;
        for (const k of mz.lotes) if (asig[k] && k !== ocultar) n++;
        mz.lblProg.textContent = n ? `${n} / ${mz.lotes.length} sorteados` : `${mz.lotes.length} lotes`;
        mz.lblG.classList.toggle('completa', n === mz.lotes.length);
        mz.lblG.classList.toggle('con-avance', n > 0);
      }
    }

    _etiqueta(lote, asig, persona, mostrarNum) {
      const g = lote.lblIn;
      while (g.firstChild) g.firstChild.remove();
      const b = lote.bbox;
      if (!b || b.w <= 0 || b.h <= 0) return;
      const rot = b.h > b.w * 1.15;
      const L = rot ? b.h : b.w;   // largo (dirección del texto)
      const T = rot ? b.w : b.h;   // ancho disponible para las filas
      lote.lbl.setAttribute('transform', `translate(${r3(b.x + b.w / 2)} ${r3(b.y + b.h / 2)})${rot ? ' rotate(-90)' : ''}`);
      const maxW = L * 0.87, maxH = T * 0.91;
      const filas = [];

      if (!asig) {
        if (mostrarNum) filas.push({ cls: 'lbl-num-lote', txt: lote.lote, size: Math.min(T * 0.64, L * 0.36), peso: 800 });
        if (lote.comercial) filas.push({ cls: 'lbl-com', txt: 'COMERCIAL', size: T * 0.16, peso: 800 });
      } else {
        const sup = [mostrarNum ? `LOTE ${lote.lote}` : null, lote.comercial ? 'COM.' : null].filter(Boolean).join(' · ');
        if (sup) filas.push({ cls: 'lbl-lote', txt: sup, size: T * 0.16, peso: 800 });
        filas.push({ cls: 'lbl-persona', txt: `N° ${asig.num}`, size: T * 0.38, peso: 800, check: true });
        const nombre = persona ? persona.nombre : '(sin datos en el padrón)';
        const nom = T * 0.23;
        const s1 = Math.min(nom, maxW / ancho(nombre, 700));
        let lineas = [nombre], sN = s1;
        if (s1 < nom * 0.92) {
          const dos = partirEnDos(nombre, 700);
          if (dos.length === 2) {
            const s2 = Math.min(nom, maxW / Math.max(ancho(dos[0], 700), ancho(dos[1], 700)));
            if (s2 > s1 * 1.08) { lineas = dos; sN = s2; }
          }
        }
        for (const ln of lineas) filas.push({ cls: 'lbl-nombre', txt: ln, size: sN, peso: 700 });
      }
      if (!filas.length) return;

      // Ajuste de ancho por fila y de alto total
      for (const f of filas) {
        const w = ancho(f.txt, f.peso) + (f.check ? 1.32 : 0);
        f.size = Math.min(f.size, maxW / w);
      }
      let total = filas.reduce((s, f) => s + f.size * 1.16, 0);
      if (total > maxH) { const k = maxH / total; filas.forEach(f => { f.size *= k; }); total = maxH; }

      let y = -total / 2;
      for (const f of filas) {
        const h = f.size * 1.16, cy = y + h / 2;
        if (f.check) {
          const tw = f.size * (ancho(f.txt, f.peso) + 1.35);
          const x0 = -tw / 2, s = f.size, cx = x0 + s * 0.5;
          // El tilde se mantiene derecho aunque el texto esté girado
          const gi = crear('g', rot ? { transform: `rotate(90 ${r3(cx)} ${r3(cy)})` } : {}, g);
          crear('circle', { class: 'lbl-check-fondo', cx: r3(cx), cy: r3(cy), r: r3(s * 0.5) }, gi);
          crear('path', {
            class: 'lbl-check', 'stroke-width': r3(s * 0.13),
            d: `M${r3(cx - s * 0.24)} ${r3(cy + s * 0.01)} L${r3(cx - s * 0.06)} ${r3(cy + s * 0.19)} L${r3(cx + s * 0.25)} ${r3(cy - s * 0.18)}`
          }, gi);
          texto(g, f.cls, f.txt, x0 + s * 1.35, cy, s, { style: 'text-anchor:start' });
        } else {
          texto(g, f.cls, f.txt, 0, cy, f.size);
        }
        y += h;
      }
    }

    /* ---------------- Selección y efectos ---------------- */
    _formaLote(lote, cls) {
      const b = lote.bbox;
      const mz = this.manzanas.get(lote.manzana);
      const r = mz && mz.rx > 0 && mz.bbox ? Math.min(mz.rx, b.w / 2, b.h / 2) : 0;
      if (r > 0) {
        const mb = mz.bbox, eps = 0.6;
        const izq = Math.abs(b.x - mb.x) < eps;
        const der = Math.abs((b.x + b.w) - (mb.x + mb.w)) < eps;
        const arr = Math.abs(b.y - mb.y) < eps;
        const abj = Math.abs((b.y + b.h) - (mb.y + mb.h)) < eps;
        const tl = izq && arr ? r : 0, tr = der && arr ? r : 0;
        const br = der && abj ? r : 0, bl = izq && abj ? r : 0;
        if (tl || tr || br || bl) {
          const x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
          const d = [
            `M${r3(x0 + tl)} ${r3(y0)}`,
            `L${r3(x1 - tr)} ${r3(y0)}`,
            tr ? `A${r3(tr)} ${r3(tr)} 0 0 1 ${r3(x1)} ${r3(y0 + tr)}` : '',
            `L${r3(x1)} ${r3(y1 - br)}`,
            br ? `A${r3(br)} ${r3(br)} 0 0 1 ${r3(x1 - br)} ${r3(y1)}` : '',
            `L${r3(x0 + bl)} ${r3(y1)}`,
            bl ? `A${r3(bl)} ${r3(bl)} 0 0 1 ${r3(x0)} ${r3(y1 - bl)}` : '',
            `L${r3(x0)} ${r3(y0 + tl)}`,
            tl ? `A${r3(tl)} ${r3(tl)} 0 0 1 ${r3(x0 + tl)} ${r3(y0)}` : '',
            'Z'
          ].filter(Boolean).join(' ');
          return crear('path', { class: cls, d }, this.capaEfectos);
        }
      }
      return crear('rect', { class: cls, x: r3(b.x), y: r3(b.y), width: r3(b.w), height: r3(b.h) }, this.capaEfectos);
    }

    seleccionar(k) {
      if (this._marco) { this._marco.remove(); this._marco = null; }
      if (this._sel) this._sel.el.classList.remove('seleccionado');
      this._sel = k ? this.lotes.get(k) || null : null;
      if (this._sel && this._sel.bbox) {
        this._marco = this._formaLote(this._sel, 'marco-sel');
        this._sel.el.classList.add('seleccionado');
      }
    }

    pulsar(k) {
      const lote = this.lotes.get(k);
      if (!lote || !lote.bbox) return;
      const anillo = this._formaLote(lote, 'anillo');
      lote.lbl.classList.remove('nuevo'); void lote.lbl.getBoundingClientRect(); lote.lbl.classList.add('nuevo');
      lote.el.classList.add('nuevo');
      setTimeout(() => { anillo.remove(); lote.lbl.classList.remove('nuevo'); lote.el.classList.remove('nuevo'); }, 4500);
    }

    /* ---------------- Vistas y zoom (acelerado por GPU) ---------------- */
    _cancelarAnim() {
      if (this._anim) { try { this._anim.cancel(); } catch (e) { /* */ } this._anim = null; }
      if (this._animTimer) { clearTimeout(this._animTimer); this._animTimer = null; }
      if (this.svg) { this.svg.style.transform = ''; this.svg.style.willChange = ''; }
    }

    _aplicarClasesVista() {
      if (!this.svg) return;
      const foco = this.vistaActual.manzana;
      this.svg.classList.toggle('vista-general', !foco);
      this.svg.classList.toggle('vista-manzana', !!foco);
      this.svg.classList.toggle('foco', !!foco);
      for (const lote of this.lotes.values()) {
        const on = lote.manzana === foco;
        lote.el.classList.toggle('en-foco', on);
        lote.lbl.classList.toggle('en-foco', on);
      }
      for (const mz of this.manzanas.values()) if (mz.borde) mz.borde.classList.toggle('en-foco', mz.id === foco);
    }

    irA(vista, animar) {
      const esMz = vista && vista.modo === 'manzana' && this.manzanas.has(vista.manzana);
      this.vistaActual = { modo: esMz ? 'manzana' : 'general', manzana: esMz ? vista.manzana : null };
      if (!this.svg) return 0;
      const destino = this._rectVista(this.vistaActual);
      if (animar === false || !this.vb) {
        this._cancelarAnim();
        this._aplicarClasesVista();
        this._setVB(destino);
        return 0;
      }
      return this._animarA(destino);
    }

    _rectVista(v) {
      let r = this.vbTotal;
      if (v.modo === 'manzana') {
        const mz = this.manzanas.get(v.manzana);
        if (mz && mz.bbox) {
          const b = mz.bbox;
          const p = this.op.interactivo ? Math.max(b.w, b.h) * 0.06 : Math.min(b.w, b.h) * 0.065;
          r = { x: b.x - p, y: b.y - p, w: b.w + 2 * p, h: b.h + 2 * p };
        }
      }
      return this._aspecto(r);
    }

    _aspecto(r) {
      const cw = this.cont.clientWidth || 16, ch = this.cont.clientHeight || 9;
      const asp = cw / ch;
      let { x, y, w, h } = r;
      if (w / h < asp) { const nw = h * asp; x -= (nw - w) / 2; w = nw; }
      else { const nh = w / asp; y -= (nh - h) / 2; h = nh; }
      return { x, y, w, h };
    }

    _setVB(r) {
      this.vb = r;
      this.svg.setAttribute('viewBox', `${r3(r.x)} ${r3(r.y)} ${r3(r.w)} ${r3(r.h)}`);
    }

    _reajustar() {
      if (!this.svg || this._anim) return;
      this._setVB(this._rectVista(this.vistaActual));
    }

    _animarA(b) {
      this._cancelarAnim();
      const a = this.vb;
      const dist = Math.hypot((b.x + b.w / 2) - (a.x + a.w / 2), (b.y + b.h / 2) - (a.y + a.h / 2));
      if (dist < 1e-4 && Math.abs(Math.log(b.w / a.w)) < 1e-3) {
        this._aplicarClasesVista();
        this._setVB(b);
        return 0;
      }

      const cw = this.cont.clientWidth || 1, ch = this.cont.clientHeight || 1;
      const eps = 1e-2;
      const bDentroDeA = b.x >= a.x - eps && b.y >= a.y - eps && b.x + b.w <= a.x + a.w + eps && b.y + b.h <= a.y + a.h + eps;
      const aDentroDeB = a.x >= b.x - eps && a.y >= b.y - eps && a.x + a.w <= b.x + b.w + eps && a.y + a.h <= b.y + b.h + eps;

      // Elegimos un viewBox de referencia fijo para que la animación corra 100% en GPU sin re-rasterizar por frame
      const ref = bDentroDeA ? a : (aDentroDeB ? b : this._aspecto(union(a, b)));
      if (ref !== a) this._setVB(ref);

      const tf = (r) => {
        const s = ref.w / r.w;
        const tx = -((r.x - ref.x) / r.w) * cw;
        const ty = -((r.y - ref.y) / r.h) * ch;
        return `translate3d(${r3(tx)}px, ${r3(ty)}px, 0) scale(${s.toFixed(5)})`;
      };

      const dur = (bDentroDeA || aDentroDeB) ? 680 : 750;
      const svg = this.svg;
      svg.style.transformOrigin = '0 0';
      svg.style.willChange = 'transform';

      const finalizar = () => {
        this._cancelarAnim();
        this._aplicarClasesVista();
        this._setVB(this._rectVista(this.vistaActual));
      };

      if (svg.animate) {
        const anim = svg.animate(
          [{ transform: tf(a) }, { transform: tf(b) }],
          { duration: dur, easing: 'cubic-bezier(0.35, 0, 0.15, 1)', fill: 'forwards' }
        );
        this._anim = anim;
        anim.onfinish = finalizar;
        // Respaldo por si la pestaña está en segundo plano
        this._animTimer = setTimeout(() => { if (this._anim === anim) finalizar(); }, dur + 180);
      } else {
        finalizar();
        return 0;
      }
      return dur;
    }
  }

  window.Plano = Plano;
})();
