/* Pantalla de proyección: solo muestra, todo se maneja desde el panel de control. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const U = window.Util;

  let estado = null;
  let planoIdCargado = null;
  let personasMap = new Map();
  let vistaAplicada = '';
  let revelando = null;      // lote cuyo resultado se está anunciando (se oculta en el plano hasta que termina el cartel)
  let ultimoRevelado = null;
  let tRevelar = null, tTarjeta = null;
  let ultimoTotal = -1;

  const plano = new Plano($('mapa'), { interactivo: false });
  const canal = new Canal(onMensaje);
  if (window.opener) canal.agregarDestino(window.opener);

  function hola() { canal.enviar({ tipo: 'hola', seq: estado ? estado.seq : 0, planoId: planoIdCargado }); }

  function onMensaje(m) {
    if (m.tipo === 'estado' && m.estado) recibirEstado(m.estado);
    else if (m.tipo === 'plano' && m.svg && m.planoId !== planoIdCargado) cargarPlano(m.svg, m.planoId);
  }

  function recibirEstado(e) {
    if (estado && e.seq <= estado.seq) return;
    const previo = estado;
    estado = e;
    personasMap = new Map((e.personas || []).map(p => [p.num, p]));
    if (e.planoId !== planoIdCargado) { asegurarPlano(e.planoId); return; }
    aplicar(previo);
  }

  async function asegurarPlano(id) {
    if (id === 'ejemplo') return cargarPlano(generarPlanoEjemplo(), 'ejemplo');
    hola();
    const s = await Almacen.leerSVG();
    if (s && s.id === id && planoIdCargado !== id) cargarPlano(s.texto, id);
  }

  function cargarPlano(texto, id) {
    try {
      plano.cargar(texto);
      planoIdCargado = id;
      vistaAplicada = '';
      revelando = null;
      if (estado && estado.planoId === id) aplicar(null);
    } catch (err) { console.error('No se pudo cargar el plano', err); }
  }

  /* ---------------- Aplicar estado ---------------- */
  function aplicar(previo) {
    const cfg = estado.config || {};
    document.body.classList.toggle('sin-ultimos', cfg.mostrarUltimos === false);
    $('titulo').textContent = cfg.titulo || 'Sorteo de Lotes';
    $('subtitulo').textContent = cfg.subtitulo || '';
    document.title = (cfg.titulo || 'Sorteo de Lotes') + ' — Proyección';
    $('espera').classList.add('oculto');

    const ev = estado.evento;
    const nuevaAsig = !!(previo && ev && ev.seq === estado.seq && ev.tipo === 'asignado' &&
      estado.asignaciones[ev.clave] && !(previo.asignaciones || {})[ev.clave]);
    if (nuevaAsig) {
      if (revelando) terminarRevelado(false);
      revelando = ev.clave;
    }
    if (revelando && !estado.asignaciones[revelando]) cancelarRevelado();

    pintar();

    const vk = JSON.stringify(estado.vista);
    let demora = 0;
    if (vk !== vistaAplicada) {
      demora = plano.irA(estado.vista, !!previo && vistaAplicada !== '') || 0;
      vistaAplicada = vk;
    }
    if (nuevaAsig) {
      clearTimeout(tRevelar);
      const k = ev.clave;
      tRevelar = setTimeout(() => revelar(k), demora ? demora + 150 : 80);
    }
  }

  function pintar() {
    plano.aplicarEstado(estado, personasMap, { ocultar: revelando });
    const cfg = estado.config || {};
    const total = Object.keys(estado.asignaciones).filter(k => k !== revelando).length;
    const cn = $('cont-num');
    cn.textContent = total;
    if (ultimoTotal >= 0 && total > ultimoTotal) { cn.classList.remove('salto'); void cn.offsetWidth; cn.classList.add('salto'); }
    ultimoTotal = total;
    $('cont-meta').textContent = cfg.meta || 300;

    // Indicador de manzana
    const ind = $('indicador');
    const mz = estado.vista && estado.vista.modo === 'manzana' ? plano.manzanas.get(estado.vista.manzana) : null;
    const claveInd = mz ? 'mz-' + mz.id : 'gen';
    const n = mz ? mz.lotes.filter(k => estado.asignaciones[k] && k !== revelando).length : 0;
    if (ind.dataset.clave !== claveInd) {
      ind.dataset.clave = claveInd;
      ind.innerHTML = mz ? `<div class="mz">MANZANA ${U.esc(mz.id)}</div><small id="ind-det"></small>` : '<div class="gen">Plano general del barrio</div>';
    }
    if (mz) $('ind-det').textContent = `${n} de ${mz.lotes.length} lotes sorteados` + (mz.comerciales === mz.lotes.length ? ' · Comercial' : '');

    // Últimos sorteados (5 tarjetas grandes para lectura a distancia sin cortes)
    const lista = Object.entries(estado.asignaciones).filter(([k]) => k !== revelando).sort((a, b) => b[1].ts - a[1].ts).slice(0, 5);
    $('lista-ultimos').innerHTML = lista.map(([k, a]) => {
      const l = plano.lotes.get(k), p = personasMap.get(a.num);
      const [m, lo] = k.split('-');
      return `<li class="${l && l.comercial ? 'com' : ''}${k === ultimoRevelado ? ' nuevo' : ''}">
        <div class="ub">Mz <b>${U.esc(l ? l.manzana : m)}</b>Lote <b>${U.esc(l ? l.lote : lo)}</b></div>
        <div class="num">✔ N° ${a.num}</div>
        <div class="nom">${U.esc(p ? p.nombre : '')}</div></li>`;
    }).join('') || '<li class="vacio">Todavía no hay lotes sorteados.</li>';
    ultimoRevelado = null;
  }

  /* ---------------- Cartel de resultado ---------------- */
  function revelar(k) {
    if (revelando !== k || !estado.asignaciones[k]) return;
    const cfg = estado.config || {};
    if (cfg.mostrarTarjeta === false) return terminarRevelado(true);
    const a = estado.asignaciones[k], l = plano.lotes.get(k), p = personasMap.get(a.num);
    $('t-ubic').textContent = l ? `Manzana ${l.manzana} · Lote ${l.lote}` : k;
    $('t-num').textContent = `N° ${a.num}`;
    $('t-nombre').textContent = p ? p.nombre : '';
    const t = $('tarjeta');
    t.classList.toggle('com', !!(l && l.comercial));
    t.classList.remove('visible'); void t.offsetWidth; t.classList.add('visible');
    clearTimeout(tTarjeta);
    tTarjeta = setTimeout(() => terminarRevelado(true), Math.max(1, Number(cfg.duracionTarjeta) || 5) * 1000);
  }
  function terminarRevelado(conEfecto) {
    clearTimeout(tTarjeta); clearTimeout(tRevelar);
    $('tarjeta').classList.remove('visible');
    const k = revelando;
    revelando = null;
    if (!estado) return;
    ultimoRevelado = k;
    pintar();
    if (k && conEfecto) setTimeout(() => plano.pulsar(k), 250);
  }
  function cancelarRevelado() {
    clearTimeout(tTarjeta); clearTimeout(tRevelar);
    $('tarjeta').classList.remove('visible');
    revelando = null;
  }
  $('tarjeta').addEventListener('click', () => terminarRevelado(true));

  /* ---------------- Pantalla completa y cursor ---------------- */
  function alternarPantallaCompleta() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => { /* */ });
  }
  $('btn-fs').onclick = (e) => { e.stopPropagation(); alternarPantallaCompleta(); };
  document.addEventListener('dblclick', alternarPantallaCompleta);
  document.addEventListener('keydown', (e) => { if (e.key === 'f' || e.key === 'F') alternarPantallaCompleta(); });
  let tMouse = null;
  document.addEventListener('mousemove', () => {
    document.body.classList.add('mouse-activo');
    document.body.classList.remove('sin-cursor');
    clearTimeout(tMouse);
    tMouse = setTimeout(() => { document.body.classList.remove('mouse-activo'); document.body.classList.add('sin-cursor'); }, 2500);
  });

  /* ---------------- Inicio ---------------- */
  window.addEventListener('storage', (e) => {
    if (e.key === Almacen.CLAVE && e.newValue) { try { recibirEstado(JSON.parse(e.newValue)); } catch (err) { /* */ } }
  });

  const params = new URLSearchParams(location.search);
  if (params.has('demo')) {
    // Vista de demostración (sin panel de control), útil para probar el aspecto.
    const d = Almacen.estadoInicial();
    d.personas = generarPersonasEjemplo();
    const nums = d.personas.map(p => p.num);
    let i = 0, ts = Date.now() - 100000;
    for (let m = 1; m <= 8; m++) for (let l = 1; l <= (m === 7 ? 15 : 22); l++) d.asignaciones[`${m}-${l}`] = { num: nums[(i++ * 37) % nums.length], ts: ts += 1000 };
    d.vista = params.get('demo') === 'general' ? { modo: 'general', manzana: null } : { modo: 'manzana', manzana: params.get('demo') || '7' };
    recibirEstado(d);
  } else {
    const local = Almacen.cargar();
    if (local) recibirEstado(local);
    hola();
    setInterval(hola, 4000);
  }
})();
