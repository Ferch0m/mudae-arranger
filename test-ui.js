(() => {
  const $ = id => document.getElementById(id);
  const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
  let mode = store.get('mudae-testmode'); if (!['revert', 'clean', 'keep'].includes(mode)) mode = 'revert';
  let snap = null, last = null, running = false;
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const syncMode = () => document.querySelectorAll('#testMode [data-tm]').forEach(b => { const on = b.dataset.tm === mode; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
  syncMode();
  $('testMode').addEventListener('click', e => { const b = e.target.closest('[data-tm]'); if (!b) return; mode = b.dataset.tm; store.set('mudae-testmode', mode); syncMode(); });

  function show(res, kept) {
    last = res;
    const bad = res.rows.filter(r => r.estado === 'FALLA'), skip = res.rows.filter(r => r.estado === 'OMITIDA');
    $('testSummary').innerHTML = `<span class="chip good">✅ ${res.ok} correctas</span><span class="chip ${res.fail ? 'bad' : ''}">❌ ${res.fail} con fallas</span><span class="chip">⏭️ ${res.skip} omitidas</span><span class="chip">Total ${res.rows.length}</span>`;
    const row = r => `<div class="trow ${r.estado === 'FALLA' ? 'fail' : ''}"><span>${r.estado === 'OK' ? '✅' : r.estado === 'FALLA' ? '❌' : '⏭️'}</span><span><span class="g">${esc(r.grupo)}</span> · ${esc(r.prueba)}</span>${r.detalle ? `<span class="d">${esc(r.detalle)}</span>` : ''}</div>`;
    $('testFails').innerHTML = bad.length ? `<div class="section-title">Fallas (${bad.length})</div>` + bad.map(row).join('') : '<div class="trow"><span>🎉</span><span><b>Todo en orden.</b> Las comprobaciones pasaron.</span></div>'
      + (skip.length ? `<div class="hint" style="margin-top:6px">${skip.length} omitida${skip.length > 1 ? 's' : ''}: ${esc([...new Set(skip.map(r => r.detalle))].join(' · '))}</div>` : '');
    $('testAllBox').innerHTML = res.rows.map(row).join('');
    $('testAll').open = false;
    $('testRevertBtn').hidden = !kept; $('testCleanBtn').hidden = !kept;
    $('testNote').textContent = kept ? 'Se conservaron los personajes y listas de prueba (prefijo «🧪TEST »). Míralos en Principal y en Listas. Cuando termines, revierte los cambios o bórralos.'
      : mode === 'revert' ? 'Tu lista quedó exactamente como estaba antes de la prueba.' : 'Se borraron los personajes y listas de prueba.';
    $('testBackdrop').classList.add('open');
  }

  async function run() {
    if (running) return; running = true;
    document.querySelectorAll('.modal-backdrop.open').forEach(m => m.classList.remove('open'));
    snap = window.__mudaeState.snapshot();
    $('testRunning').hidden = false;
    let res, kept = false;
    try {
      res = await window.runMudaeTests({ keep: mode === 'keep' });
      if (mode === 'revert') window.__mudaeState.restore(snap);
      kept = mode === 'keep';
    } catch (e) {
      try { window.__mudaeState.restore(snap); } catch (e2) {}
      res = { ok: 0, fail: 1, skip: 0, rows: [{ grupo: 'Script', prueba: 'error inesperado', estado: 'FALLA', detalle: String(e && e.stack || e) }] };
    } finally { $('testRunning').hidden = true; running = false; }
    show(res, kept);
  }
  $('runTestsBtn').addEventListener('click', run);
  $('testAgainBtn').addEventListener('click', () => { $('testBackdrop').classList.remove('open'); if (!$('testRevertBtn').hidden && snap) { try { window.__mudaeState.restore(snap); } catch (e) {} } run(); });
  $('testCloseBtn').addEventListener('click', () => $('testBackdrop').classList.remove('open'));
  $('testBackdrop').addEventListener('click', e => { if (e.target === $('testBackdrop')) $('testBackdrop').classList.remove('open'); });
  $('testRevertBtn').addEventListener('click', () => {
    if (!snap) return;
    window.__mudaeState.restore(snap);
    $('testRevertBtn').hidden = true; $('testCleanBtn').hidden = true;
    $('testNote').textContent = 'Listo: tu lista quedó exactamente como estaba antes de la prueba.';
    toast('Cambios de la prueba revertidos ↩️');
  });
  $('testCleanBtn').addEventListener('click', async () => {
    $('testBackdrop').classList.remove('open');
    await window.mudaeLimpiarPruebas();
    $('testRevertBtn').hidden = true; $('testCleanBtn').hidden = true;
    $('testNote').textContent = 'Se borraron los personajes y listas de prueba.';
    $('testBackdrop').classList.add('open');
  });
  $('testCopyBtn').addEventListener('click', () => {
    if (!last) return;
    copyText(`Pruebas Mudae Arranger: ${last.ok} correctas, ${last.fail} con fallas, ${last.skip} omitidas\n` + last.rows.filter(r => r.estado !== 'OK').map(r => `${r.estado} | ${r.grupo} | ${r.prueba} | ${r.detalle}`).join('\n'));
  });
})();
