/* Almacenamiento del estado del sorteo (localStorage + IndexedDB para el plano) y utilidades. */
(function () {
  'use strict';

  const CLAVE = 'sorteoLotes.estado.v1';

  function configInicial() {
    return {
      titulo: 'Loteo Malvinas Argentinas',
      subtitulo: 'Municipalidad de Zapala — Sorteo Público',
      meta: 300,
      mostrarTarjeta: true,
      duracionTarjeta: 5,
      mostrarUltimos: true,
      mostrarNumerosLote: true
    };
  }

  function estadoInicial() {
    return {
      version: 1,
      seq: 1,
      config: configInicial(),
      personas: [],          // [{num, nombre, dni}]
      personasEjemplo: false,
      asignaciones: {},      // { "manzana-lote": {num, ts} }
      vista: { modo: 'general', manzana: null },
      evento: null,
      planoId: 'ejemplo',
      planoNombre: 'Plano de ejemplo'
    };
  }

  function cargar() {
    try {
      const t = localStorage.getItem(CLAVE);
      if (!t) return null;
      const e = JSON.parse(t);
      const base = estadoInicial();
      return Object.assign(base, e, { config: Object.assign(configInicial(), e.config || {}) });
    } catch (err) {
      console.error('No se pudo leer el estado guardado', err);
      return null;
    }
  }

  function guardar(estado) {
    try {
      localStorage.setItem(CLAVE, JSON.stringify(estado));
      return true;
    } catch (err) {
      console.error('No se pudo guardar el estado', err);
      return false;
    }
  }

  /* ---------- IndexedDB (para el SVG del plano, que puede ser grande) ---------- */
  function abrirDB() {
    return new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error('IndexedDB no disponible'));
      const r = indexedDB.open('sorteoLotes', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('archivos');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function idb(modo, fn) {
    const db = await abrirDB();
    return new Promise((res, rej) => {
      const tx = db.transaction('archivos', modo);
      const q = fn(tx.objectStore('archivos'));
      q.onsuccess = () => res(q.result === undefined ? null : q.result);
      q.onerror = () => rej(q.error);
    });
  }

  window.Almacen = {
    CLAVE,
    estadoInicial,
    configInicial,
    cargar,
    guardar,
    leerSVG: () => idb('readonly', s => s.get('plano')).catch(() => null),
    guardarSVG: (obj) => idb('readwrite', s => s.put(obj, 'plano')),
    borrarSVG: () => idb('readwrite', s => s.delete('plano')).catch(() => null)
  };

  /* ---------- Utilidades ---------- */
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  window.Util = {
    esc: (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC[c]),
    sinAcentos: (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(),
    descargar(nombre, contenido, tipo) {
      const blob = contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo || 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = nombre;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    },
    hora(ts) {
      const d = new Date(ts);
      return d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    },
    fechaHora(ts) {
      const d = new Date(ts);
      return d.toLocaleDateString('es-AR') + ' ' + d.toLocaleTimeString('es-AR');
    },
    sello() {
      const d = new Date(), p = n => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
    },
    /* Lee un archivo de texto probando UTF-8 y, si falla, Windows-1252 (CSV de Excel). */
    leerTexto(archivo) {
      return archivo.arrayBuffer().then(buf => {
        try { return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^\ufeff/, ''); }
        catch (e) { return new TextDecoder('windows-1252').decode(buf); }
      });
    }
  };
})();
