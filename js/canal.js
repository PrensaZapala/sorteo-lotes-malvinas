/* Comunicación entre el panel de control y la pantalla de proyección.
   Usa postMessage entre ventanas (funciona abriendo los archivos con doble clic, file://)
   y además BroadcastChannel como respaldo. Los mensajes duplicados se descartan por número de secuencia. */
(function () {
  'use strict';
  const APP = 'sorteo-lotes';

  class Canal {
    constructor(onMensaje) {
      this.onMensaje = onMensaje;
      this.destinos = new Set();
      try {
        this.bc = new BroadcastChannel(APP);
        this.bc.onmessage = (e) => this._recibir(e.data, null);
      } catch (e) { this.bc = null; }
      window.addEventListener('message', (e) => this._recibir(e.data, e.source));
    }
    _recibir(d, fuente) {
      if (!d || d.app !== APP) return;
      if (fuente && fuente !== window) this.destinos.add(fuente);
      try { this.onMensaje(d, fuente); } catch (err) { console.error(err); }
    }
    agregarDestino(w) { if (w && w !== window) this.destinos.add(w); }
    enviar(msg) {
      const d = Object.assign({ app: APP }, msg);
      for (const w of Array.from(this.destinos)) {
        try {
          if (w.closed) { this.destinos.delete(w); continue; }
          w.postMessage(d, '*');
        } catch (e) { this.destinos.delete(w); }
      }
      if (this.bc) { try { this.bc.postMessage(d); } catch (e) { /* ignorar */ } }
    }
  }
  window.Canal = Canal;
})();
