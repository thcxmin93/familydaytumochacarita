/* Exportar el mes desde TUMO 360 al portfolio.
   Se usa desde el botón (marcador) estando en 360.ba.tumo.world/event-graph con el mes elegido.
   1. Lee todos los eventos del mes (cada taller y horario).
   2. Para cada chico con archivos subidos, los baja.
   3. Los sube al repositorio de GitHub (sin crear una rama, así no se publica nada)
      y arranca el proceso automático, que arma la vista previa del mes. */
(async function () {
  'use strict';
  if (window.__exportando) return alert('La exportación ya está corriendo en esta pestaña.');
  const REPO = 'thcxmin93/familydaytumochacarita';
  const API = 'https://api.github.com/repos/' + REPO;
  let PARTE = 20 * 1024 * 1024; // tamaño de cada paquete que se sube
  const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const MON = { Jan:0, Feb:1, Mar:2, Apr:3, May:4, Jun:5, Jul:6, Aug:7, Sep:8, Oct:9, Nov:10, Dec:11 };
  const DISC = { '#747b35':'modelado', '#9f306e':'dibujo', '#f1592b':'cine', '#8dc641':'videojuegos', '#722772':'musica', '#1baebe':'fotografia', '#a2a475':'programacion' };

  if (!/360\.ba\.tumo\.world$/.test(location.hostname) || !/event-graph/.test(location.pathname))
    return alert('Abrí TUMO 360 en "Event graph" (el calendario de eventos) con el mes que querés exportar, y tocá el botón de nuevo.');

  // ---------- panel ----------
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;z-index:99999;right:20px;bottom:20px;width:380px;max-height:70vh;overflow:auto;background:#fff;color:#111;border-radius:18px;box-shadow:0 20px 60px rgba(0,0,0,.35);font:14px/1.45 system-ui,sans-serif;padding:18px 20px;border-top:6px solid #5EB656';
  box.innerHTML = '<b style="font-size:17px">Exportar al portfolio</b><div id="__exst" style="margin-top:8px"></div><div style="height:8px;background:#eee;border-radius:9px;margin:12px 0;overflow:hidden"><i id="__exbar" style="display:block;height:100%;width:0;background:#5EB656;transition:width .3s"></i></div><div id="__exlog" style="font-size:12px;color:#555;white-space:pre-wrap"></div>';
  document.body.appendChild(box);
  const st = t => (box.querySelector('#__exst').textContent = t);
  const bar = p => (box.querySelector('#__exbar').style.width = Math.round(p * 100) + '%');
  const log = t => { const l = box.querySelector('#__exlog'); l.textContent += t + '\n'; };
  const close = () => { const b = document.createElement('button'); b.textContent = 'Cerrar'; b.style.cssText = 'margin-top:12px;padding:8px 16px;border-radius:99px;border:0;background:#2C4C29;color:#fff;cursor:pointer'; b.onclick = () => box.remove(); box.appendChild(b); };

  // ---------- eventos del mes ----------
  const ev = {};
  document.querySelectorAll('[data-event-id]').forEach(e => {
    const id = e.dataset.eventId;
    let col = (e.dataset.skillColor || '').trim();
    const k = col.startsWith('[') ? 'ia' : DISC[col.toLowerCase()];
    if (!k) return;
    const d = e.dataset.eventScheduleSessionDate || ''; // "Mon 08:30, Oct 5, 2026"
    const m = d.match(/^(\w{3} \d{2}:\d{2}), (\w{3}) (\d+), (\d{4})/);
    if (!ev[id]) ev[id] = { id, k, slots: new Set(), fechas: [] };
    if (m) { ev[id].slots.add(m[1]); ev[id].fechas.push(new Date(+m[4], MON[m[2]], +m[3])); }
  });
  const eventos = Object.values(ev);
  if (!eventos.length) { st('No encontré eventos en esta página. ¿Elegiste el mes arriba a la izquierda?'); close(); return; }
  const primera = new Date(Math.min(...eventos.flatMap(e => e.fechas)));
  // el mes del taller es el mes en el que cae la mayoría de las clases
  const cuenta = {};
  eventos.forEach(e => e.fechas.forEach(f => { const c = f.getFullYear() + '-' + String(f.getMonth() + 1).padStart(2, '0'); cuenta[c] = (cuenta[c] || 0) + 1; }));
  const mesId = Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0][0];
  const [anio, mm] = mesId.split('-').map(Number);
  const mesNombre = MESES[mm - 1];

  // de a una disciplina, de la más liviana a la más pesada
  const ORDEN = [['programacion','Programación'],['dibujo','Dibujo'],['musica','Música'],['ia','IA generativa'],['modelado','Modelado 3D'],['videojuegos','Videojuegos'],['fotografia','Fotografía'],['cine','Cine']];
  const hechas = JSON.parse(localStorage.getItem('portfolio_hechas_' + mesId) || '[]');
  const sug = ORDEN.findIndex(([k]) => !hechas.includes(k));
  const elegida = prompt(`Exportar ${mesNombre.toUpperCase()} ${anio}: ¿qué disciplina? (de a una, de la más liviana a la más pesada)\n\n` +
    ORDEN.map(([k, n], j) => `${j + 1}. ${n}${hechas.includes(k) ? '  ✓ ya exportada' : ''}`).join('\n') + '\n\nEscribí el número:', String(sug < 0 ? 1 : sug + 1));
  const disc = ORDEN[parseInt(elegida, 10) - 1];
  if (!disc) { box.remove(); return; }
  const DK = disc[0];
  eventos.splice(0, eventos.length, ...eventos.filter(e => e.k === DK));
  if (!eventos.length) { alert('No encontré eventos de ' + disc[1] + ' en este mes.'); box.remove(); return; }
  box.querySelector('b').textContent = 'Exportar al portfolio · ' + disc[1];
  const CRUDO = mesId + '-' + DK;

  // ---------- clave de GitHub (se guarda solo en este navegador) ----------
  let token = localStorage.getItem('portfolio_gh_token');
  const espera = ms => new Promise(r => setTimeout(r, ms));
  const gh = async (path, opt = {}) => {
    // Si internet o GitHub fallan un momento, se reintenta (hasta ~15 minutos) en vez de cortar todo.
    // GitHub a veces frena las subidas grandes seguidas (403/429) o responde 401 de forma pasajera:
    // en ese caso se espera y se vuelve a probar; solo se pide otra clave si de verdad dejó de servir.
    let r;
    for (let intento = 0; ; intento++) {
      try {
        r = await fetch(API + path, { ...opt, headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', ...(opt.headers || {}) } });
        if (r.status === 401 && intento < 3) {
          const prueba = await fetch(API, { headers: { Authorization: 'Bearer ' + token } }).catch(() => null);
          if (!prueba || prueba.status !== 401) throw new Error('GitHub 401 pasajero');
        }
        if ((r.status >= 500 || r.status === 403 || r.status === 429) && intento < 12) {
          const reset = +r.headers.get('x-ratelimit-reset'), ra = +r.headers.get('retry-after');
          const ms = ra ? ra * 1000 : (reset && r.headers.get('x-ratelimit-remaining') === '0') ? Math.max(5000, reset * 1000 - Date.now()) : 0;
          if (ms) { log('· GitHub pidió esperar ' + Math.round(ms / 1000) + ' s…'); await espera(Math.min(ms, 15 * 60000)); continue; }
          throw new Error('GitHub ' + r.status);
        }
        break;
      } catch (err) {
        if (intento >= 12) throw err;
        const seg = Math.min(90, 5 * 2 ** Math.min(intento, 5));
        log('· GitHub no respondió (' + (err.message || err) + '), reintento en ' + seg + ' s…');
        await espera(seg * 1000);
      }
    }
    if (r.status === 401) { localStorage.removeItem('portfolio_gh_token'); throw new Error('La clave de GitHub no sirve o venció. Tocá el botón de nuevo y pegá una nueva.'); }
    if (!r.ok) throw new Error('GitHub respondió ' + r.status + ': ' + (await r.text()).slice(0, 200));
    return r.status === 204 ? null : r.json();
  };
  if (!token) {
    token = (prompt('Pegá la clave de GitHub del portfolio (está en la página de instrucciones). Se guarda solo en este navegador.') || '').trim();
    if (!token) { box.remove(); return; }
    localStorage.setItem('portfolio_gh_token', token);
  }
  window.__exportando = true;
  window.addEventListener('beforeunload', e => { if (window.__exportando) { e.preventDefault(); e.returnValue = ''; } });

  try {
    st('Probando la clave de GitHub…');
    await gh('');

    // ---------- retomar una exportación cortada ----------
    const CLAVE = 'portfolio_export_' + CRUDO;
    let guardado = null;
    try { guardado = JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) {}
    if (guardado && !confirm(`Hay una exportación de ${disc[1]} de ${mesNombre} que se cortó (${guardado.partes.length} paquetes ya subidos).\n\nAceptar: seguir desde donde quedó.\nCancelar: empezar de cero.`)) guardado = null;

    // ---------- inventario ----------
    const inv = guardado ? guardado.inv : [];
    let i = 0;
    if (!guardado) for (const e of eventos) {
      i++; st(`Leyendo eventos (${i}/${eventos.length})…`); bar(i / eventos.length * 0.15);
      const html = await (await fetch('/event/media?id=' + e.id)).text();
      const d = new DOMParser().parseFromString(html, 'text/html');
      const users = [];
      for (const tr of d.querySelectorAll('tr.user-row[data-id]')) {
        const name = (tr.querySelector('.user-name') || {}).textContent || '';
        const status = (tr.dataset.status || '').replace(/^s-/, '');
        users.push({ name: name.trim(), status, uid: tr.dataset.id, subido: tr.dataset.upload === 'uploaded', files: [] });
      }
      const DIA = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      inv.push({ k: e.k, slots: [...e.slots].sort((a, b) => DIA.indexOf(a.slice(0, 3)) - DIA.indexOf(b.slice(0, 3)) || a.localeCompare(b)).join('/'), event: e.id, users });
    }

    // lista de archivos de cada chico (de a uno: TUMO 360 no deja pedir varios a la vez)
    // solo los que terminaron el taller (Completed): son los únicos que se muestran en la página
    const conArchivos = guardado ? [] : inv.flatMap(e => e.users.filter(u => u.subido && u.status === 'completed').map(u => [e, u]));
    i = 0;
    for (const [e, u] of conArchivos) {
      i++; st(`Buscando archivos (${i}/${conArchivos.length})…`); bar(0.15 + i / conArchivos.length * 0.15);
      const html = await (await fetch(`/event/get-user-media?eventId=${e.event}&userId=${u.uid}`, { headers: { 'X-Requested-With': 'XMLHttpRequest' } })).text();
      const d = new DOMParser().parseFromString(html, 'text/html');
      d.querySelectorAll('a.mg-thumbnail[data-src]').forEach(a => {
        const fid = (a.dataset.src.match(/id=([0-9a-f]+)/) || [])[1];
        if (fid) u.files.push({ name: a.dataset.title || a.textContent.trim(), type: a.dataset.type || '', id: fid });
      });
      // links que agregaron (por ejemplo itch.io)
      d.querySelectorAll('.files-table a[href^="http"], .links-table a[href^="http"]').forEach(a => u.files.push({ name: a.textContent.trim() || a.href, type: 'link', url: a.href }));
    }

    // ---------- bajar y empaquetar ----------
    // solo se bajan los tipos de archivo que se muestran en la página de cada disciplina
    // (por ejemplo, en Videojuegos solo el video: el juego está en itch.io y el .unitypackage no se usa)
    const IMG = 'jpg jpeg png webp gif bmp tif tiff heic', VID = 'mp4 mov m4v webm avi mkv', AUD = 'mp3 wav m4a aac ogg flac aif aiff';
    const SIRVE = { dibujo: IMG + ' pdf', fotografia: IMG + ' pdf', cine: VID, musica: AUD, videojuegos: VID, ia: IMG + ' ' + VID + ' pdf',
      programacion: 'gif mp4 mov webm js html css py txt', modelado: IMG + ' pdf obj fbx glb gltf' };
    const sirve = (k, n) => (SIRVE[k] || '').split(' ').includes((n.split('.').pop() || '').toLowerCase());
    // Dibujo: si un chico no subió ninguna imagen ni PDF pero sí un archivo de Photoshop (.psd), se baja ese
    const ext = n => (n.split('.').pop() || '').toLowerCase();
    const elegir = (e, u) => {
      const ok = u.files.filter(f => f.id && sirve(e.k, f.name));
      if (!ok.length && e.k === 'dibujo') return u.files.filter(f => f.id && ext(f.name) === 'psd');
      return ok;
    };
    const todos = inv.flatMap(e => e.users.flatMap(u => elegir(e, u).map(f => [e, u, f])))
      .sort((a, b) => (a[0].k === 'cine') - (b[0].k === 'cine'));   // Cine al final: son los más pesados y los que más fallan
    let parte = [], tam = 0, offset = 0, nParte = 0, subidos = 0, cola = Promise.resolve(), errorSubida = null;
    const partes = guardado ? guardado.partes : [];
    if (guardado) {
      PARTE = guardado.pb || 40 * 1024 * 1024;   // mismo tamaño de paquete que la vez anterior
      // lo que ya quedó entero en los paquetes subidos no se vuelve a bajar
      nParte = partes.length; offset = nParte * PARTE;
      todos.forEach(([e, u, f]) => { if (f.offset !== undefined && f.offset + f.size <= offset) subidos++; else { delete f.offset; delete f.size; } });
    }
    const guardar = (idx) => { try { localStorage.setItem(CLAVE, JSON.stringify({ inv, pb: PARTE, partes: partes.slice(0, idx + 1) })); } catch (e) {} };
    // separa lo bajado en paquetes de 40 MB y los va subiendo a GitHub en segundo plano
    const subir = async (trozo, idx) => {
      const b64 = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result.split(',')[1]); fr.onerror = rej; fr.readAsDataURL(trozo); });
      const blob = await gh('/git/blobs', { method: 'POST', body: JSON.stringify({ content: b64, encoding: 'base64' }) });
      partes[idx] = { path: `crudo/${mesId}/parte-${String(idx).padStart(3, '0')}.bin`, sha: blob.sha };
      guardar(idx);
    };
    const cortar = (final) => {
      while (tam >= PARTE || (final && tam > 0)) {
        const todo = new Blob(parte); const corte = Math.min(PARTE, todo.size);
        const trozo = todo.slice(0, corte), resto = todo.slice(corte), idx = nParte++;
        parte = resto.size ? [resto] : []; tam = resto.size;
        cola = cola.then(() => errorSubida || subir(trozo, idx)).catch(err => { errorSubida = errorSubida || err; });
      }
    };
    i = 0;
    for (const [e, u, f] of todos) {
      i++; st(`Bajando archivos (${i}/${todos.length})…`); bar(0.3 + i / todos.length * 0.65);
      if (errorSubida) throw errorSubida;   // si GitHub dejó de aceptar los paquetes, se frena enseguida (no al final)
      if (f.offset !== undefined) continue;   // ya estaba subido (exportación retomada)
      let ok = false;
      for (let intento = 1; intento <= 3 && !ok; intento++) {
      try {
        // se baja mostrando cuánto lleva; si se queda trabado más de 90 segundos, se saltea
        const ctl = new AbortController();
        let quieto = setTimeout(() => ctl.abort(), 90000);
        const r = await fetch('/file/get?id=' + f.id, { signal: ctl.signal });
        if (!r.ok) throw new Error(r.status);
        const total = +r.headers.get('content-length') || 0;
        // Cine: si otro chico del mismo grupo ya subió el mismo corto (mismo tamaño), no se baja de nuevo
        const igual = e.k === 'cine' && total && e.users.flatMap(x => x.files).find(g => g !== f && g.size === total && g.offset !== undefined);
        if (igual) { ctl.abort(); clearTimeout(quieto); f.offset = igual.offset; f.size = igual.size; subidos++; throw { igual: true }; }
        const rd = r.body.getReader(), trozos = [];
        let lleva = 0;
        for (;;) {
          const { done, value } = await rd.read();
          if (done) break;
          trozos.push(value); lleva += value.length;
          clearTimeout(quieto); quieto = setTimeout(() => ctl.abort(), 90000);
          if (lleva > 2000 * 1024 * 1024) { ctl.abort(); throw new Error('muy pesado'); }
          st(`Bajando archivos (${i}/${todos.length})… ${f.name.slice(0, 30)} · ${Math.round(lleva / 1048576)}${total ? ' de ' + Math.round(total / 1048576) : ''} MB`);
        }
        clearTimeout(quieto);
        const b = new Blob(trozos);
        f.offset = offset; f.size = b.size; offset += b.size; subidos++;
        parte.push(b); tam += b.size;
        // la subida a GitHub sigue en segundo plano mientras se baja lo próximo
        if (tam >= PARTE) cortar(false);
        ok = true;
      } catch (err) {
        if (err && err.igual) { ok = true; break; }
        if (err.message === 'muy pesado' || intento === 3) { log('· no se pudo bajar' + (err.name === 'AbortError' ? ' (se trabó)' : err.message === 'muy pesado' ? ' (pesa más de 2 GB)' : '') + ': ' + u.name + ' / ' + f.name); break; }
        await espera(3000 * intento);
      }
      }
      if (i % 25 === 0) await cola;   // no acumular demasiado en memoria
    }
    cortar(true); st('Terminando de subir a GitHub…'); await cola;
    if (errorSubida) throw errorSubida;

    // ---------- guardar en GitHub y arrancar el proceso ----------
    st('Guardando en GitHub…'); bar(0.97);
    const inventario = { mes: mesId, nombre: mesNombre, anio, partes: partes.length, parte_bytes: PARTE, exportado: new Date().toISOString(), eventos: inv };
    const invB = await gh('/git/blobs', { method: 'POST', body: JSON.stringify({ content: JSON.stringify(inventario), encoding: 'utf-8' }) });
    const tree = await gh('/git/trees', { method: 'POST', body: JSON.stringify({ tree: [...partes, { path: `crudo/${mesId}/inventario.json`, sha: invB.sha }].map(p => ({ path: p.path, mode: '100644', type: 'blob', sha: p.sha })) }) });
    const commit = await gh('/git/commits', { method: 'POST', body: JSON.stringify({ message: 'Exportación de TUMO 360: ' + mesNombre + ' ' + anio, tree: tree.sha, parents: [] }) });
    const ref = 'refs/crudo/' + CRUDO;
    if (partes.some(p => !p || !p.sha)) throw new Error('faltó subir algún paquete; tocá el botón de nuevo y elegí seguir');
    const ex = await fetch(API + '/git/ref/' + ref.slice(5), { headers: { Authorization: 'Bearer ' + token } });
    if (ex.ok) await gh('/git/' + ref, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: true }) });
    else await gh('/git/refs', { method: 'POST', body: JSON.stringify({ ref, sha: commit.sha }) });
    // se confirma que quedó guardado antes de arrancar el proceso
    const ok = await fetch(API + '/git/ref/' + ref.slice(5), { headers: { Authorization: 'Bearer ' + token } });
    if (!ok.ok) throw new Error('GitHub no guardó la exportación (' + ok.status + '). Tocá el botón de nuevo y elegí seguir.');
    await gh('/actions/workflows/mes.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { mes: mesId, disciplina: DK } }) });

    localStorage.removeItem(CLAVE);
    localStorage.setItem('portfolio_hechas_' + mesId, JSON.stringify([...new Set([...hechas, DK])]));
    bar(1);
    st(`¡Listo ${disc[1]}! Se subieron ${subidos} archivos. Ya podés tocar el botón para la próxima disciplina.`);
    log('\nAhora GitHub la achica y la publica sola en la página (entre 5 y 30 minutos). Mientras tanto, en esa disciplina se ve el cartel "Próximamente".');
  } catch (err) {
    st('Se cortó: ' + err.message + '. Lo que ya se subió queda guardado: tocá el botón de nuevo para seguir desde ahí.');
  } finally {
    window.__exportando = false; close();
  }
})();
