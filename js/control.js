/* Panel de control del sorteo */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const U = window.Util;

  /* ---------------- Estado ---------------- */
  let estado = Almacen.cargar() || Almacen.estadoInicial();
  if (!estado.personas || !estado.personas.length) {
    estado.personas = generarPersonasEjemplo();
    estado.personasEjemplo = true;
  }
  let personasMap = new Map(), asignadoA = new Map(), busquedaIdx = new Map();
  let svgTexto = null;
  let seleccion = null;
  let vistaAplicada = '';
  let ultimoHola = 0;
  let ventanaProy = null;

  function reindexar() {
    personasMap = new Map(estado.personas.map(p => [p.num, p]));
    busquedaIdx = new Map(estado.personas.map(p => [p.num, U.sinAcentos(p.nombre + ' ' + (p.dni || ''))]));
    asignadoA = new Map();
    for (const [k, a] of Object.entries(estado.asignaciones)) asignadoA.set(a.num, k);
  }

  const plano = new Plano($('mapa'), { interactivo: true, onClickLote, onClickManzana: (m) => enfocarManzana(m), onHover, onHoverManzana });
  const canal = new Canal(onMensaje);

  /* ---------------- Comunicación con la proyección ---------------- */
  function onMensaje(m) {
    if (m.tipo !== 'hola') return;
    ultimoHola = Date.now();
    actualizarConexion();
    if (m.seq > estado.seq) { estado.seq = m.seq + 1; Almacen.guardar(estado); }
    if (m.planoId !== estado.planoId) enviarPlano();
    if (m.seq !== estado.seq || m.planoId !== estado.planoId) enviarEstado();
  }
  function enviarEstado() { canal.enviar({ tipo: 'estado', estado }); }
  function enviarPlano() { if (svgTexto) canal.enviar({ tipo: 'plano', planoId: estado.planoId, svg: svgTexto }); }
  function actualizarConexion() {
    const ok = Date.now() - ultimoHola < 9500;
    const el = $('estado-proy');
    el.classList.toggle('conectada', ok);
    el.querySelector('span').textContent = ok ? 'Proyección conectada' : 'Proyección sin conectar';
  }
  setInterval(actualizarConexion, 2000);

  async function abrirProyeccion() {
    let opciones = 'width=1280,height=720';
    try {
      if ('getScreenDetails' in window) {
        const sd = await window.getScreenDetails();
        const otra = sd.screens.find(s => s !== sd.currentScreen);
        if (otra) opciones = `left=${otra.availLeft},top=${otra.availTop},width=${otra.availWidth},height=${otra.availHeight}`;
      }
    } catch (e) { /* sin permiso: se abre en la pantalla actual */ }
    ventanaProy = window.open('proyeccion.html', 'proyeccionSorteoLotes', opciones);
    if (!ventanaProy) { toast('El navegador bloqueó la ventana emergente. Permití las ventanas emergentes para este archivo.', true); return; }
    canal.agregarDestino(ventanaProy);
    try { ventanaProy.focus(); } catch (e) { /* */ }
    toast('Arrastrá la ventana de proyección al proyector y hacé doble clic en ella para pantalla completa.');
  }

  /* ---------------- Cambios de estado ---------------- */
  function commit(evento) {
    estado.seq++;
    estado.evento = evento ? Object.assign({ seq: estado.seq }, evento) : null;
    if (!Almacen.guardar(estado)) toast('⚠ No se pudo guardar en el navegador (¿modo incógnito o sin espacio?)', true);
    enviarEstado();
    render();
  }

  const lotesDe = mz => { const m = plano.manzanas.get(mz); return m ? m.lotes : []; };
  const libre = k => !estado.asignaciones[k];
  const primerLibre = mz => lotesDe(mz).find(libre) || null;
  function siguienteLibre(k) {
    const l = plano.lotes.get(k); if (!l) return null;
    const lista = lotesDe(l.manzana), i = lista.indexOf(k);
    for (let j = 1; j <= lista.length; j++) {
      const c = lista[(i + j) % lista.length];
      if (c !== k && libre(c)) return c;
    }
    return null;
  }
  function desc(k) {
    const l = plano.lotes.get(k);
    if (l) return `Mz ${l.manzana} · Lote ${l.lote}`;
    const [m, lo] = k.split('-');
    return `Mz ${m} · Lote ${lo}`;
  }

  function enfocarManzana(mz, loteSel) {
    if (!mz || !plano.manzanas.has(mz)) return vistaGeneral();
    $('info-hover').textContent = '';
    const mismo = estado.vista.modo === 'manzana' && estado.vista.manzana === mz;
    const actualValido = seleccion && plano.lotes.get(seleccion) && plano.lotes.get(seleccion).manzana === mz;
    seleccion = loteSel || (actualValido ? seleccion : primerLibre(mz) || lotesDe(mz)[0]);
    if (mismo) render();
    else { estado.vista = { modo: 'manzana', manzana: mz }; commit({ tipo: 'vista' }); }
    $('inp-num').focus();
  }
  function vistaGeneral() {
    seleccion = null;
    $('info-hover').textContent = '';
    if (estado.vista.modo === 'general') return render();
    estado.vista = { modo: 'general', manzana: null };
    commit({ tipo: 'vista' });
  }

  function onClickLote(k) {
    const l = plano.lotes.get(k); if (!l) return;
    if (estado.vista.modo !== 'manzana' || estado.vista.manzana !== l.manzana) enfocarManzana(l.manzana, estado.vista.modo === 'general' ? null : k);
    else { seleccion = k; render(); $('inp-num').focus(); }
  }
  function onHoverManzana(m) {
    const mz = plano.manzanas.get(m); if (!mz) return;
    const n = mz.lotes.filter(k => estado.asignaciones[k]).length;
    $('info-hover').textContent = `Manzana ${mz.id}${mz.comerciales === mz.lotes.length ? ' (Comercial)' : ''} — ${n} de ${mz.lotes.length} lotes sorteados · clic para acercar`;
  }
  function onHover(k) {
    if (!k) { $('info-hover').textContent = ''; return; }
    const l = plano.lotes.get(k), a = estado.asignaciones[k];
    let t = `Manzana ${l.manzana} · Lote ${l.lote}${l.comercial ? ' · Comercial' : ''}`;
    if (a) { const p = personasMap.get(a.num); t += ` — N° ${a.num} ${p ? p.nombre : ''}`; }
    else t += ' — disponible';
    $('info-hover').textContent = t;
  }

  function validar() {
    const v = $('inp-num').value.trim();
    const n = parseInt(v, 10);
    if (!seleccion) return { ok: false, tipo: 'info', msg: estado.vista.modo === 'general' ? 'Elegí la manzana a sortear (en la lista, el plano o el selector).' : 'Elegí un lote.' };
    if (estado.asignaciones[seleccion]) return { ok: false, tipo: 'info', msg: 'Este lote ya fue sorteado. Elegí otro lote libre.' };
    if (!v) return { ok: false, tipo: 'info', msg: 'Ingresá el número que salió sorteado.' };
    if (!/^\d+$/.test(v)) return { ok: false, tipo: 'error', msg: 'Ingresá solamente números.' };
    if (!personasMap.has(n)) return { ok: false, tipo: 'error', msg: `El N° ${n} no figura en el padrón.` };
    if (asignadoA.has(n)) return { ok: false, tipo: 'error', msg: `El N° ${n} ya tiene asignado el lote ${desc(asignadoA.get(n))}.` };
    return { ok: true, n, persona: personasMap.get(n) };
  }
  function actualizarPrevia() {
    const r = validar(), vp = $('vista-previa');
    if (r.ok) {
      const l = plano.lotes.get(seleccion);
      vp.className = 'vista-previa ok';
      vp.innerHTML = `<div class="vp-num">N° ${r.n}${r.persona.dni ? ' · DNI ' + U.esc(r.persona.dni) : ''}</div>
        <div class="vp-nombre">${U.esc(r.persona.nombre)}</div>
        <div class="vp-det">→ Manzana ${U.esc(l.manzana)} · Lote ${U.esc(l.lote)}${l.comercial ? ' (comercial)' : ''} — Enter para confirmar</div>`;
    } else {
      vp.className = 'vista-previa ' + r.tipo;
      vp.textContent = r.msg;
    }
    $('btn-confirmar').disabled = !r.ok;
    return r;
  }

  function confirmar() {
    const r = actualizarPrevia();
    if (!r.ok) return;
    const k = seleccion;
    estado.asignaciones[k] = { num: r.n, ts: Date.now() };
    seleccion = siguienteLibre(k);
    $('inp-num').value = '';
    commit({ tipo: 'asignado', clave: k });
    plano.pulsar(k);
    const total = Object.keys(estado.asignaciones).length;
    toast(`✔ ${desc(k)} → N° ${r.n} ${r.persona.nombre}`);
    if (total === Number(estado.config.meta)) setTimeout(() => toast(`🎉 Se alcanzó la meta de ${total} lotes sorteados.`), 2500);
    $('inp-num').focus();
  }

  function quitar(k) {
    const a = estado.asignaciones[k]; if (!a) return;
    const p = personasMap.get(a.num);
    if (!confirm(`¿Quitar la asignación del ${desc(k)}?\n\nN° ${a.num} — ${p ? p.nombre : ''}\n\nEl lote vuelve a quedar disponible.`)) return;
    delete estado.asignaciones[k];
    const l = plano.lotes.get(k);
    seleccion = k;
    if (l && (estado.vista.modo !== 'manzana' || estado.vista.manzana !== l.manzana)) estado.vista = { modo: 'manzana', manzana: l.manzana };
    commit({ tipo: 'quitado', clave: k });
  }
  function deshacer() {
    const ult = Object.entries(estado.asignaciones).sort((a, b) => b[1].ts - a[1].ts)[0];
    if (!ult) return toast('No hay asignaciones para deshacer.');
    quitar(ult[0]);
  }

  /* ---------------- Render ---------------- */
  function render() {
    reindexar();
    plano.aplicarEstado(estado, personasMap);
    const vk = JSON.stringify(estado.vista);
    if (vk !== vistaAplicada) { plano.irA(estado.vista, vistaAplicada !== ''); vistaAplicada = vk; }
    if (seleccion && !plano.lotes.has(seleccion)) seleccion = null;
    plano.seleccionar(seleccion);
    renderResumen();
    renderManzanas();
    renderAsignar();
    renderPersonas();
    renderResultados();
    renderAvisos();
  }

  function renderResumen() {
    const total = Object.keys(estado.asignaciones).length;
    const meta = Number(estado.config.meta) || 1;
    $('res-sorteados').textContent = total;
    $('res-meta').textContent = meta;
    $('res-barra').style.width = Math.min(100, (total / meta) * 100) + '%';
    const r = plano.resumen();
    let com = 0;
    for (const k in estado.asignaciones) { const l = plano.lotes.get(k); if (l && l.comercial) com++; }
    $('res-det').innerHTML = `Lotes en el plano: <b>${r.lotes}</b> (${r.comerciales} comerciales)<br>
      Comerciales sorteados: <b>${com}</b> de ${r.comerciales}<br>
      Personas en padrón: <b>${estado.personas.length}</b> · sin lote: <b>${estado.personas.length - asignadoA.size}</b>`;
  }

  function renderManzanas() {
    const foco = estado.vista.manzana;
    const html = [];
    for (const mz of plano.manzanas.values()) {
      const n = mz.lotes.filter(k => estado.asignaciones[k]).length, t = mz.lotes.length;
      const cls = ['mz', mz.id === foco ? 'activa' : '', n === t ? 'completa' : '', mz.comerciales === t ? 'comercial' : ''].join(' ');
      html.push(`<button class="${cls}" data-mz="${U.esc(mz.id)}" title="Manzana ${U.esc(mz.id)}${mz.comerciales ? ' · ' + mz.comerciales + ' comerciales' : ''}"><b>${U.esc(mz.id)}</b><small>${n}/${t}</small><i style="width:${(n / t) * 100}%"></i></button>`);
    }
    $('lista-manzanas').innerHTML = html.join('') || '<div class="vacio">El plano no tiene lotes identificados.</div>';
    $('titulo-vista').textContent = foco ? `Manzana ${foco}` : 'Vista general';
  }

  function renderAsignar() {
    const foco = estado.vista.manzana;
    const selM = $('sel-manzana');
    selM.innerHTML = '<option value="">— Vista general —</option>' +
      Array.from(plano.manzanas.values()).map(mz => {
        const n = mz.lotes.filter(k => estado.asignaciones[k]).length;
        return `<option value="${U.esc(mz.id)}">Manzana ${U.esc(mz.id)} (${n}/${mz.lotes.length})</option>`;
      }).join('');
    selM.value = foco || '';
    const selL = $('sel-lote');
    selL.innerHTML = foco ? lotesDe(foco).map(k => {
      const l = plano.lotes.get(k), a = estado.asignaciones[k];
      return `<option value="${U.esc(k)}">Lote ${U.esc(l.lote)}${l.comercial ? ' (C)' : ''} — ${a ? '✔ N° ' + a.num : 'libre'}</option>`;
    }).join('') : '<option value="">—</option>';
    selL.disabled = !foco;
    selL.value = seleccion || '';

    const el = $('estado-lote');
    const a = seleccion ? estado.asignaciones[seleccion] : null;
    if (a) {
      const p = personasMap.get(a.num);
      el.innerHTML = `<div class="asig"><div>✔ <b>${U.esc(desc(seleccion))}</b> asignado a<br><b>N° ${a.num}</b> — ${U.esc(p ? p.nombre : '(no está en el padrón)')}</div><button class="btn peligro" data-quitar="${U.esc(seleccion)}">Quitar</button></div>`;
    } else if (seleccion) {
      const l = plano.lotes.get(seleccion);
      el.innerHTML = `Lote seleccionado: <b>${U.esc(desc(seleccion))}</b>${l.comercial ? ' · <b style="color:#9a5800">COMERCIAL</b>' : ''}`;
    } else el.innerHTML = '';
    $('inp-num').disabled = !seleccion || !!a;
    actualizarPrevia();
  }

  let tBuscar = null;
  function renderPersonas() {
    const q = U.sinAcentos($('buscar').value.trim());
    const f = $('filtro').value;
    let lista = estado.personas;
    if (f === 'pendientes') lista = lista.filter(p => !asignadoA.has(p.num));
    else if (f === 'sorteados') lista = lista.filter(p => asignadoA.has(p.num));
    if (q) {
      if (/^\d+$/.test(q)) lista = lista.filter(p => String(p.num).startsWith(q) || busquedaIdx.get(p.num).includes(q));
      else lista = lista.filter(p => busquedaIdx.get(p.num).includes(q));
    }
    $('cant-personas').textContent = `${lista.length} de ${estado.personas.length} personas`;
    $('lista-personas').innerHTML = lista.map(p => {
      const k = asignadoA.get(p.num);
      return `<div class="fila-persona${k ? ' asignada' : ''}" data-num="${p.num}" title="${k ? 'Ver su lote' : 'Usar este número'}"><b>${p.num}</b><span>${U.esc(p.nombre)}</span>${k ? `<em>✔ ${U.esc(desc(k))}</em>` : ''}</div>`;
    }).join('') || '<div class="vacio">Sin resultados</div>';
  }

  function renderResultados() {
    const lista = Object.entries(estado.asignaciones).sort((a, b) => a[1].ts - b[1].ts);
    $('cant-res').textContent = lista.length;
    $('lista-resultados').innerHTML = lista.map(([k, a], i) => {
      const p = personasMap.get(a.num), l = plano.lotes.get(k);
      return `<div class="fila-res" data-clave="${U.esc(k)}"><span class="ord">#${i + 1}</span><span class="ub${l && l.comercial ? ' com' : ''}">${U.esc(desc(k))}</span><span class="per">N° ${a.num} — ${U.esc(p ? p.nombre : '?')}</span><time>${U.hora(a.ts)}</time><button class="btn peligro" data-quitar="${U.esc(k)}" title="Quitar asignación">✕</button></div>`;
    }).reverse().join('') || '<div class="vacio">Todavía no hay lotes sorteados.</div>';
  }

  function renderAvisos() {
    const av = [];
    if (estado.personasEjemplo) av.push('⚠ Padrón de EJEMPLO — cargá el real en Configuración');
    if (estado.planoId === 'ejemplo') av.push('⚠ Plano de EJEMPLO');
    const huerfanas = Object.keys(estado.asignaciones).filter(k => !plano.lotes.has(k)).length;
    if (huerfanas) av.push(`⚠ ${huerfanas} asignaciones de lotes que no están en el plano`);
    $('avisos').innerHTML = av.map(t => `<span class="aviso">${U.esc(t)}</span>`).join('');
  }

  let tToast = null;
  function toast(msg, error) {
    const t = $('toast');
    t.textContent = msg;
    t.className = 'toast visible' + (error ? ' error' : '');
    clearTimeout(tToast);
    tToast = setTimeout(() => { t.className = 'toast'; }, error ? 6000 : 3500);
  }

  /* ---------------- Eventos de la interfaz ---------------- */
  $('btn-proyeccion').onclick = abrirProyeccion;
  $('btn-general').onclick = vistaGeneral;
  $('btn-confirmar').onclick = confirmar;
  $('btn-deshacer').onclick = deshacer;
  $('btn-csv').onclick = exportarCSV;
  $('avisos').onclick = abrirConfig;
  $('lista-manzanas').onclick = e => { const b = e.target.closest('[data-mz]'); if (b) enfocarManzana(b.dataset.mz); };
  $('sel-manzana').onchange = e => enfocarManzana(e.target.value);
  $('sel-lote').onchange = e => { seleccion = e.target.value || null; render(); $('inp-num').focus(); };
  $('inp-num').addEventListener('input', actualizarPrevia);
  $('inp-num').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); confirmar(); } });
  $('buscar').addEventListener('input', () => { clearTimeout(tBuscar); tBuscar = setTimeout(renderPersonas, 120); });
  $('filtro').onchange = renderPersonas;

  document.addEventListener('click', e => {
    const q = e.target.closest('[data-quitar]');
    if (q) { e.stopPropagation(); quitar(q.dataset.quitar); }
  }, true);

  $('lista-personas').onclick = e => {
    const f = e.target.closest('[data-num]'); if (!f) return;
    const n = Number(f.dataset.num), k = asignadoA.get(n);
    if (k) { const l = plano.lotes.get(k); if (l) enfocarManzana(l.manzana, k); return; }
    if (!seleccion || estado.asignaciones[seleccion]) return toast('Primero elegí un lote libre.');
    $('inp-num').value = n; actualizarPrevia(); $('inp-num').focus();
  };
  $('lista-resultados').onclick = e => {
    const f = e.target.closest('[data-clave]'); if (!f) return;
    const l = plano.lotes.get(f.dataset.clave); if (l) enfocarManzana(l.manzana, f.dataset.clave);
  };
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
    document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('activa', x === b));
    $('tab-personas').classList.toggle('oculto', b.dataset.tab !== 'personas');
    $('tab-resultados').classList.toggle('oculto', b.dataset.tab !== 'resultados');
  });
  $('form-agregar').onsubmit = e => {
    e.preventDefault();
    const n = parseInt($('ag-num').value, 10), nom = $('ag-nombre').value.trim();
    if (!n || !nom) return;
    if (personasMap.has(n)) return toast(`El N° ${n} ya existe: ${personasMap.get(n).nombre}`, true);
    estado.personas.push({ num: n, nombre: nom, dni: '' });
    estado.personas.sort((a, b) => a.num - b.num);
    $('ag-num').value = ''; $('ag-nombre').value = '';
    commit({ tipo: 'padron' });
    toast(`Se agregó N° ${n} — ${nom}`);
  };

  /* ---------------- Exportaciones ---------------- */
  function exportarCSV() {
    const filas = [['Orden', 'Manzana', 'Lote', 'Tipo', 'N° sorteado', 'Apellido y nombre', 'DNI', 'Fecha y hora']];
    Object.entries(estado.asignaciones).sort((a, b) => a[1].ts - b[1].ts).forEach(([k, a], i) => {
      const l = plano.lotes.get(k), p = personasMap.get(a.num) || {};
      const [m, lo] = k.split('-');
      filas.push([i + 1, l ? l.manzana : m, l ? l.lote : lo, l && l.comercial ? 'Comercial' : 'Vivienda', a.num, p.nombre || '', p.dni || '', U.fechaHora(a.ts)]);
    });
    const csv = '\ufeff' + filas.map(f => f.map(c => { const s = String(c == null ? '' : c); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(';')).join('\r\n');
    U.descargar(`resultados-sorteo_${U.sello()}.csv`, csv, 'text/csv;charset=utf-8');
  }
  function descargarRespaldo() {
    const r = { tipo: 'respaldo-sorteo-lotes', fecha: new Date().toISOString(), config: estado.config, personas: estado.personas, personasEjemplo: estado.personasEjemplo, asignaciones: estado.asignaciones, vista: estado.vista };
    U.descargar(`respaldo-sorteo_${U.sello()}.json`, JSON.stringify(r, null, 1), 'application/json');
  }

  /* ---------------- Configuración ---------------- */
  const dlg = $('dlg-config');
  function abrirConfig() {
    const c = estado.config;
    $('cfg-titulo').value = c.titulo; $('cfg-subtitulo').value = c.subtitulo;
    $('cfg-meta').value = c.meta; $('cfg-duracion').value = c.duracionTarjeta;
    $('cfg-tarjeta').checked = c.mostrarTarjeta; $('cfg-ultimos').checked = c.mostrarUltimos;
    $('cfg-numeros').checked = c.mostrarNumerosLote;
    $('cfg-padron-info').className = 'ayuda';
    $('cfg-padron-info').textContent = `Padrón actual: ${estado.personas.length} personas${estado.personasEjemplo ? ' (EJEMPLO)' : ''}.`;
    infoPlano();
    dlg.showModal();
  }
  function infoPlano(extra) {
    const r = plano.resumen();
    const el = $('cfg-plano-info');
    el.innerHTML = `Plano actual: <b>${U.esc(estado.planoNombre || '')}</b> — ${r.manzanas} manzanas, <b>${r.lotes}</b> lotes, <b>${r.comerciales}</b> comerciales.` +
      (r.advertencias.length ? `<br><span class="error">${r.advertencias.slice(0, 8).map(U.esc).join('<br>')}${r.advertencias.length > 8 ? '<br>…' : ''}</span>` : '') +
      (extra ? `<br>${extra}` : '');
  }
  $('btn-config').onclick = abrirConfig;
  const cfgCampos = {
    'cfg-titulo': (v) => { estado.config.titulo = v.value; },
    'cfg-subtitulo': (v) => { estado.config.subtitulo = v.value; },
    'cfg-meta': (v) => { estado.config.meta = Math.max(1, parseInt(v.value, 10) || 1); },
    'cfg-duracion': (v) => { estado.config.duracionTarjeta = Math.max(1, parseFloat(v.value) || 5); },
    'cfg-tarjeta': (v) => { estado.config.mostrarTarjeta = v.checked; },
    'cfg-ultimos': (v) => { estado.config.mostrarUltimos = v.checked; },
    'cfg-numeros': (v) => { estado.config.mostrarNumerosLote = v.checked; }
  };
  for (const id in cfgCampos) $(id).addEventListener('change', e => { cfgCampos[id](e.target); commit({ tipo: 'config' }); });

  function parsearPadron(texto) {
    const res = [], errores = [], vistos = new Set(), duplicados = [];
    texto.split(/\r?\n/).forEach((linea, i) => {
      const t = linea.trim();
      if (!t) return;
      let campos;
      if (t.includes('\t')) campos = t.split('\t');
      else if (t.includes(';')) campos = t.split(';');
      else if (/^\s*\d+\s*,/.test(t)) { const j = t.indexOf(','); campos = [t.slice(0, j), t.slice(j + 1)]; }
      else { const m = /^(\d+)\s*[-–.:)]?\s+(.+)$/.exec(t); campos = m ? [m[1], m[2]] : [t]; }
      campos = campos.map(c => c.trim().replace(/^"(.*)"$/, '$1').trim());
      if (!/^\d+$/.test(campos[0]) && campos.length > 1 && /^\d+$/.test(campos[1])) campos = [campos[1], campos[0], ...campos.slice(2)];
      const num = /^\d+$/.test(campos[0]) ? parseInt(campos[0], 10) : NaN;
      const nombre = (campos[1] || '').replace(/\s+/g, ' ');
      if (isNaN(num) || !nombre) { if (res.length || /\d/.test(t)) errores.push(i + 1); return; }
      if (vistos.has(num)) { duplicados.push(num); return; }
      vistos.add(num);
      res.push({ num, nombre, dni: (campos[2] || '').replace(/[^\dA-Za-z]/g, '') });
    });
    res.sort((a, b) => a.num - b.num);
    return { personas: res, errores, duplicados };
  }
  $('cfg-padron-archivo').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    $('cfg-padron').value = await U.leerTexto(f);
    e.target.value = '';
    previsualizarPadron();
  };
  function previsualizarPadron() {
    const r = parsearPadron($('cfg-padron').value);
    const el = $('cfg-padron-info');
    el.className = 'ayuda ' + (r.personas.length ? 'ok' : 'error');
    el.innerHTML = `Se detectaron <b>${r.personas.length}</b> personas` +
      (r.personas.length ? ` (N° ${r.personas[0].num} al ${r.personas[r.personas.length - 1].num})` : '') +
      (r.duplicados.length ? `<br>⚠ Números repetidos (se tomó el primero): ${r.duplicados.slice(0, 15).join(', ')}${r.duplicados.length > 15 ? '…' : ''}` : '') +
      (r.errores.length ? `<br>⚠ Líneas no reconocidas: ${r.errores.slice(0, 15).join(', ')}${r.errores.length > 15 ? '…' : ''}` : '');
    return r;
  }
  $('cfg-padron').addEventListener('input', () => { clearTimeout(tBuscar); tBuscar = setTimeout(previsualizarPadron, 300); });
  $('cfg-padron-aplicar').onclick = () => {
    const r = previsualizarPadron();
    if (!r.personas.length) return;
    const nums = new Set(r.personas.map(p => p.num));
    const faltan = Object.values(estado.asignaciones).filter(a => !nums.has(a.num)).map(a => a.num);
    let msg = `¿Reemplazar el padrón actual (${estado.personas.length} personas) por el nuevo (${r.personas.length} personas)?`;
    if (faltan.length) msg += `\n\n⚠ Hay ${faltan.length} lotes ya asignados a números que NO están en el nuevo padrón: ${faltan.slice(0, 10).join(', ')}`;
    if (!confirm(msg)) return;
    estado.personas = r.personas;
    estado.personasEjemplo = false;
    commit({ tipo: 'padron' });
    $('cfg-padron').value = '';
    $('cfg-padron-info').className = 'ayuda ok';
    $('cfg-padron-info').textContent = `✔ Padrón cargado: ${r.personas.length} personas.`;
  };
  $('cfg-padron-ejemplo').onclick = () => {
    if (!confirm('¿Reemplazar el padrón por el de EJEMPLO (700 personas ficticias)?')) return;
    estado.personas = generarPersonasEjemplo(); estado.personasEjemplo = true;
    commit({ tipo: 'padron' });
    $('cfg-padron-info').textContent = 'Padrón de ejemplo cargado.';
  };

  function usarPlano(texto, id, nombre) {
    const anterior = svgTexto;
    try {
      const r = plano.cargar(texto);
      if (!r.lotes) throw new Error('No se encontró ningún lote. Revisá que los lotes tengan ids del tipo "M12-L05" (ver LEEME).');
      svgTexto = texto;
      estado.planoId = id; estado.planoNombre = nombre;
      if (estado.vista.modo === 'manzana' && !plano.manzanas.has(estado.vista.manzana)) estado.vista = { modo: 'general', manzana: null };
      vistaAplicada = '';
      firmasReset();
      return r;
    } catch (err) {
      if (anterior) plano.cargar(anterior);
      vistaAplicada = '';
      render();
      throw err;
    }
  }
  function firmasReset() { /* el plano nuevo ya empieza sin firmas */ }

  $('cfg-plano-archivo').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    e.target.value = '';
    try {
      const texto = await U.leerTexto(f);
      const id = `${f.name}|${f.size}|${Date.now()}`;
      const r = usarPlano(texto, id, f.name);
      let extra = `<span class="ok">✔ Plano cargado correctamente.</span>`;
      try { await Almacen.guardarSVG({ id, nombre: f.name, texto }); }
      catch (err) { extra = '<span class="error">⚠ El plano se cargó pero no se pudo guardar en el navegador: habrá que volver a cargarlo si se cierra la aplicación.</span>'; }
      commit({ tipo: 'plano' });
      enviarPlano(); enviarEstado();
      infoPlano(extra);
      toast(`Plano cargado: ${r.lotes} lotes en ${r.manzanas} manzanas.`);
    } catch (err) {
      infoPlano(`<span class="error">✖ ${U.esc(err.message)}</span>`);
    }
  };
  $('cfg-plano-ejemplo').onclick = async () => {
    if (!confirm('¿Volver al plano de EJEMPLO?')) return;
    usarPlano(generarPlanoEjemplo(), 'ejemplo', 'Plano de ejemplo');
    await Almacen.borrarSVG();
    commit({ tipo: 'plano' });
    enviarPlano(); enviarEstado();
    infoPlano();
  };
  $('cfg-plano-descargar').onclick = () => U.descargar('plano-ejemplo.svg', generarPlanoEjemplo(), 'image/svg+xml');

  $('cfg-respaldo').onclick = descargarRespaldo;
  $('cfg-csv').onclick = exportarCSV;
  $('cfg-restaurar').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    e.target.value = '';
    try {
      const r = JSON.parse(await U.leerTexto(f));
      if (r.tipo !== 'respaldo-sorteo-lotes') throw new Error('El archivo no es un respaldo de esta aplicación.');
      const n = Object.keys(r.asignaciones || {}).length;
      if (!confirm(`¿Restaurar el respaldo del ${new Date(r.fecha).toLocaleString('es-AR')}?\n\n${(r.personas || []).length} personas y ${n} lotes asignados.\nSe reemplazarán los datos actuales.`)) return;
      estado.config = Object.assign(Almacen.configInicial(), r.config || {});
      estado.personas = r.personas || [];
      estado.personasEjemplo = !!r.personasEjemplo;
      estado.asignaciones = r.asignaciones || {};
      estado.vista = r.vista || { modo: 'general', manzana: null };
      seleccion = null;
      commit({ tipo: 'restaurado' });
      dlg.close();
      toast('✔ Respaldo restaurado.');
    } catch (err) { toast('No se pudo restaurar: ' + err.message, true); }
  };
  $('cfg-borrar').onclick = () => {
    const n = Object.keys(estado.asignaciones).length;
    if (!n) return toast('No hay asignaciones.');
    const r = prompt(`Se van a borrar las ${n} asignaciones realizadas.\nSe recomienda descargar un respaldo antes.\n\nEscribí BORRAR para confirmar:`);
    if ((r || '').trim().toUpperCase() !== 'BORRAR') return;
    estado.asignaciones = {};
    estado.vista = { modo: 'general', manzana: null };
    seleccion = null;
    commit({ tipo: 'borrado' });
    toast('Se borraron todas las asignaciones.');
  };

  window.addEventListener('beforeunload', () => Almacen.guardar(estado));

  /* ---------------- Inicio ---------------- */
  (async function iniciar() {
    let texto = null;
    if (estado.planoId !== 'ejemplo') {
      const s = await Almacen.leerSVG();
      if (s && s.texto) { texto = s.texto; estado.planoId = s.id; estado.planoNombre = s.nombre; }
    }
    try {
      if (!texto) throw null;
      usarPlano(texto, estado.planoId, estado.planoNombre);
    } catch (e) {
      if (e) console.error(e);
      usarPlano(generarPlanoEjemplo(), 'ejemplo', 'Plano de ejemplo');
    }
    if (estado.vista.modo === 'manzana') seleccion = primerLibre(estado.vista.manzana);
    Almacen.guardar(estado);
    render();
    enviarPlano(); enviarEstado();
  })();
})();
