// ===== Pruebas automáticas (mismo código que mudae-tests.js) =====
window.runMudaeTests = async function (opts = {}) {
  const PFX = '🧪TEST ';
  const $ = id => document.getElementById(id);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const rows = []; let ok = 0, fail = 0, skip = 0;
  const rec = (g, n, st, info = '') => { rows.push({ grupo: g, prueba: n, estado: st, detalle: info }); if (st === 'OK') ok++; else if (st === 'FALLA') fail++; else skip++; };
  const check = (g, n, cond, info = '') => rec(g, n, cond ? 'OK' : 'FALLA', cond ? '' : String(info));
  const skipT = (g, n, why) => rec(g, n, 'OMITIDA', why);
  const safe = async (g, n, fn) => { try { await fn(); } catch (e) { rec(g, n, 'FALLA', 'Error: ' + (e && e.message || e)); } };

  // --- entorno: respuestas automáticas a confirm/prompt y portapapeles capturado ---
  const origConfirm = window.confirm, origPrompt = window.prompt;
  const keep = opts.keep !== undefined ? !!opts.keep : origConfirm.call(window, '¿Quieres CONSERVAR los personajes y listas de prueba al terminar para verlos tú mismo?\n\nAceptar = conservar (página principal y pestaña Listas)\nCancelar = borrarlos al terminar');
  const clipDesc = Object.getOwnPropertyDescriptor(Navigator.prototype, 'clipboard');
  let clip = null;
  window.confirm = () => true;
  try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { clip = t; } } }); } catch (e) {}

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fxOff = [...document.body.classList].filter(c => c.startsWith('fx-'));
  const noAnim = reduce || fxOff.length ? (reduce ? 'movimiento reducido activado' : 'efectos desactivados en Configuración (' + fxOff.join(', ') + ')') : '';
  const cards = () => [...document.querySelectorAll('#list .item')];
  const byName = n => cards().find(c => c.querySelector('.item-name').title === n);
  const cs = (el, ps) => getComputedStyle(el, ps || null);
  const anim = (el, ps) => cs(el, ps).animationName || '';
  const gridColumns = el => {
    const columns = cs(el).gridTemplateColumns;
    const repeat = /^repeat\((\d+),/.exec(columns);
    return repeat ? Number(repeat[1]) : columns.split(/\s+/).length;
  };
  const tab = t => { document.querySelector(`.tab[data-tab="${t}"]`).click(); return sleep(60); };
  const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const answerPrompt = async value => {
    await sleep(20);
    const dialog = document.querySelector('.app-confirm-backdrop.open input');
    if (dialog) {
      dialog.value = value;
      dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await sleep(100);
      return;
    }
    const legacyDialog = document.querySelector('dialog.prompt-dialog');
    const promptDialog = legacyDialog;
    if (!promptDialog) throw new Error('no se abrió el diálogo de texto');
    promptDialog.querySelector('input').value = value;
    promptDialog.querySelector('input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await sleep(100);
  };
  const acceptDeleteConfirm = async () => {
    await sleep(20);
    if ($('appConfirmBackdrop').classList.contains('open')) {
      $('appConfirmAcceptBtn').click();
      await sleep(40);
    }
  };
  const overlayDrag = async (type, target, transfer, side = 'center') => {
    target.scrollIntoView({ block: 'center' });
    for (let i = 0; i < 20 && target.classList.contains('io-off'); i++) await sleep(30);
    target.classList.remove('io-off');
    await sleep(30);
    const overlay = [...document.body.children].find(el =>
      el.getAttribute('aria-hidden') === 'true' && el.style.position === 'fixed' && el.style.zIndex === '20');
    if (!overlay || overlay.style.display === 'none') throw new Error('la capa de arrastre no está activa');
    const rect = target.getBoundingClientRect();
    const x = rect.left + rect.width * (side === 'before' ? 0.25 : side === 'after' ? 0.75 : 0.5);
    const y = rect.top + rect.height / 2;
    const event = new DragEvent(type, {
      bubbles: true, cancelable: true, dataTransfer: transfer, clientX: x, clientY: y
    });
    overlay.dispatchEvent(event);
    if (target.closest('#list') && type === 'dragover' && !document.querySelector('.drop-marker')?.style.display?.includes('block')) {
      target.dispatchEvent(event);
    }
    return event;
  };

  const TEST_IMG = 'https://picsum.photos/id/237/536/354'; // imagen de las tarjetas de prueba
  async function addChar(o) {
    $('addManualQuickBtn').click(); await sleep(25);
    $('editName').value = o.name; $('editKakera').value = o.kakera ?? ''; $('editRank').value = o.rank ?? '';
    $('editSeries').value = o.series ?? ''; $('editImage').value = o.image ?? TEST_IMG; $('editValue').value = o.value ?? '';
    $('saveEditBtn').click(); await sleep(25);
    return byName(o.name);
  }
  async function addWish(o) {
    $('wishAddBtn').click(); await sleep(25);
    $('editName').value = o.name; $('editKakera').value = o.kakera ?? ''; $('editRank').value = o.rank ?? '';
    $('editSeries').value = o.series ?? ''; $('editImage').value = o.image ?? ''; $('editValue').value = o.value ?? '';
    $('editWishSw').checked = !!o.starwish;
    $('saveEditBtn').click(); await sleep(25);
    return [...document.querySelectorAll('#wishGrid .item[data-wid]')]
      .find(card => card.querySelector('.item-name').title === o.name);
  }
  async function deleteCard(c) {
    c.querySelector('[data-action="open-edit"]').click(); await sleep(15);
    $('deleteInModalBtn').click(); await sleep(15);
    await acceptDeleteConfirm();
  }
  async function cleanup() {
    document.querySelectorAll('.modal-backdrop.open').forEach(m => m.classList.remove('open'));
    const state = JSON.parse(window.__mudaeState.snapshot());
    const cleanWishlist = state.wishlist.filter(w => !String(w.text || '').startsWith(PFX));
    if (cleanWishlist.length !== state.wishlist.length) {
      state.wishlist = cleanWishlist;
      window.__mudaeState.restore(JSON.stringify(state));
    }
    await tab('lists');
    for (let g = 0; g < 50; g++) { const b = [...document.querySelectorAll('#listsBox .lcard')].find(s => s.querySelector('h3').textContent.includes(PFX)); if (!b) break; b.querySelector('[data-lact="delete"]').click(); await acceptDeleteConfirm(); await sleep(20); }
    await tab('main');
    for (let g = 0; g < 300; g++) { const c = cards().find(x => x.querySelector('.item-name').title.startsWith(PFX)); if (!c) break; await deleteCard(c); }
    const testTags = (JSON.parse(window.__mudaeState.snapshot()).customTags || []).filter(tag => tag.startsWith(PFX));
    if (testTags.length) {
      $('manageTagsMainBtn').click(); await sleep(20);
      for (const tag of testTags) {
        const row = [...document.querySelectorAll('#tagManagerList .tag-manager-row')]
          .find(el => el.querySelector('.tag-manager-name').textContent === tag);
        if (row) { row.querySelector('[data-tag-delete]').click(); await acceptDeleteConfirm(); await sleep(20); }
      }
      $('closeTagManagerBtn').click();
    }
    document.querySelectorAll('.modal-backdrop.open').forEach(m => m.classList.remove('open'));
  }

  async function showcase(name, prefix) {
    await tab('lists');
    $('newListName').value = PFX + name; $('newListBtn').click(); await sleep(40);
    const sec = [...document.querySelectorAll('#listsBox .lcard')].find(s => s.querySelector('h3').textContent.includes(PFX + name));
    if (!sec) return;
    $('targetList').value = sec.dataset.list;
    const ids = cards().filter(c => c.querySelector('.item-name').title.startsWith(PFX + prefix)).map(c => c.dataset.id);
    for (const id of ids) { const b = document.querySelector(`#poolGrid [data-act="add"][data-id="${id}"]`); if (b) { b.click(); await sleep(12); } }
    await tab('main');
  }
  window.mudaeLimpiarPruebas = async () => { const c = window.confirm; window.confirm = () => true; try { await cleanup(); console.log('🧹 Personajes y listas de prueba borrados.'); } finally { window.confirm = c; } };

  console.log('%c🧪 Iniciando validaciones…', 'font-weight:bold;font-size:14px');
  await cleanup(); // restos de ejecuciones anteriores
  if (cards().some(c => c.hidden)) console.warn('Hay filtros activos: algunas pruebas de filtros se omitirán.');

  // ================= 1. ESTRUCTURA =================
  const need = ['addManualQuickBtn', 'bulkText', 'importBtn', 'editName', 'editKakera', 'editRank', 'editSeries', 'editImage', 'editValue', 'editTagsToggleBtn', 'editTagCount', 'editTagPopover', 'editTagOptions', 'manageTagsMainBtn', 'tagManagerBackdrop', 'tagManagerInput', 'tagManagerSaveBtn', 'tagManagerList', 'appConfirmBackdrop', 'appConfirmMessage', 'appConfirmCancelBtn', 'appConfirmSaveBtn', 'appConfirmAcceptBtn', 'saveEditBtn', 'deleteInModalBtn',
    'newListName', 'newListBtn', 'targetList', 'poolGrid', 'listsBox', 'verifyBtn', 'verifyBackdrop', 'sizeRange', 'selCopyBtn', 'selSeriesBtn', 'seriesList', 'tierBar', 'groupBtn', 'runTestsBtn', 'testBackdrop', 'testMode'];
  need.forEach(id => check('Estructura', '#' + id + ' existe', !!$(id), 'no se encontró'));
  check('Búsqueda', 'Ubicar es el modo predeterminado', !!document.querySelector('#searchModeSeg [data-smode="find"].active'));
  check('Estructura', 'se quitó el orden global de listas', !$('listOrderSelect'));
  ['main', 'wishlist', 'lists', 'tutorial'].forEach(t => check('Estructura', 'pestaña ' + t, !!document.querySelector(`.tab[data-tab="${t}"]`)));
  await safe('Etiquetas', 'acceso desde Principal', async () => {
    $('manageTagsMainBtn').click(); await sleep(20);
    check('Etiquetas', 'abre la gestión sin abrir un personaje', $('tagManagerBackdrop').classList.contains('open') && !$('editModalBackdrop').classList.contains('open'));
    $('closeTagManagerBtn').click();
  });

  await safe('Rendimiento', 'opción de optimización automática', async () => {
    await tab('main');
    const option = document.querySelector('input[data-opt="compactPerf"]');
    if (!option) return check('Rendimiento', 'opción disponible en Configuración', false, 'no se encontró');
    check('Rendimiento', 'opción disponible en Configuración', true);
    const backgroundAttachments = getComputedStyle(document.body).backgroundAttachment.split(',').map(value => value.trim());
    check('Rendimiento', 'el fondo no mantiene capas fijas durante el scroll', backgroundAttachments.every(value => value !== 'fixed'), backgroundAttachments.join(', '));
    check('Rendimiento', 'la textura del fondo se desplaza con la página', getComputedStyle(document.body, '::before').position !== 'fixed');
    const original = window.__mudaeState.snapshot();
    const oldSize = $('sizeRange').value, oldSort = $('sortSelect').value;
    const oldSizeStorage = localStorage.getItem('mudae-size'), oldOpts = localStorage.getItem('mudae-opts');
    const oldEnabled = option.checked, count = 151;
    const oldGroupMode = $('groupBtn').classList.contains('on');
    const items = Array.from({ length: count }, (_, i) => ({
      id: i + 1, text: `${PFX}Rendimiento ${i + 1}`, image: '', value: '', kakera: '', rank: '', series: '', tags: []
    }));
    try {
      if (oldGroupMode) { $('groupBtn').click(); await sleep(20); }
      window.__mudaeState.restore(JSON.stringify({ items, nextId: count + 1, lists: [], nextListId: 1, wishlist: [], nextWishId: 1, pocket: [] }));
      $('sizeRange').value = 100;
      $('sizeRange').dispatchEvent(new Event('input', { bubbles: true }));
      option.checked = true;
      option.dispatchEvent(new Event('change', { bubbles: true }));
      check('Rendimiento', 'se activa con 151 tarjetas pequeñas', document.body.classList.contains('compact-card-effects'));
      option.checked = false;
      option.dispatchEvent(new Event('change', { bubbles: true }));
      check('Rendimiento', 'se desactiva desde Configuración', !document.body.classList.contains('compact-card-effects'));
      check('Rendimiento', 'se guarda la preferencia', JSON.parse(localStorage.getItem('mudae-opts') || '{}').compactPerf === false);
      const source = document.querySelector('#list .item[data-id="1"]');
      const target = document.querySelector('#list .item[data-id="2"]');
      const stableSelectionCard = document.querySelector('#list .item[data-id="3"]');
      $('selectAllCb').checked = true;
      $('selectAllCb').dispatchEvent(new Event('change', { bubbles: true }));
      const selectAllPreservedNode = stableSelectionCard.isConnected && document.querySelector('#list .item[data-id="3"]') === stableSelectionCard && stableSelectionCard.classList.contains('selected');
      $('selectAllCb').checked = false;
      $('selectAllCb').dispatchEvent(new Event('change', { bubbles: true }));
      check('Rendimiento', 'seleccionar todo conserva y actualiza las tarjetas existentes', selectAllPreservedNode && stableSelectionCard.isConnected && !stableSelectionCard.classList.contains('selected'));
      source.classList.add('io-off');
      const offscreenContentVisibility = getComputedStyle(source).contentVisibility;
      source.classList.add('dragging');
      document.body.classList.add('is-dragging');
      const dragContentVisibility = getComputedStyle(source).contentVisibility;
      const dragSourceOpacity = getComputedStyle(source).opacity;
      document.body.classList.remove('is-dragging');
      source.classList.remove('io-off', 'dragging');
      check('Rendimiento', 'Principal difiere el contenido de tarjetas fuera de pantalla', offscreenContentVisibility === 'auto', offscreenContentVisibility);
      check('Rendimiento', 'Principal mantiene visible la tarjeta arrastrada', dragContentVisibility === 'visible', dragContentVisibility);
      check('Rendimiento', 'el clon de arrastre no se superpone con la tarjeta original', dragSourceOpacity === '0', dragSourceOpacity);
      const transfer = new DataTransfer();
      const dispatchDrag = (type, card, movementX = 0) => card.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer, movementX }));
      dispatchDrag('dragstart', source);
      const targetOver = await overlayDrag('dragover', target, transfer);
      const marker = document.querySelector('.drop-marker');
      check('Rendimiento', 'muestra el destino de soltado', !!marker && marker.style.display === 'block',
        `prevented=${targetOver.defaultPrevented}; display=${marker && marker.style.display}; target=${target.className}`);
      const orderBeforeDrop = [...document.querySelectorAll('#list .item')].map(card => card.dataset.id);
      check('Rendimiento', 'Principal conserva el orden hasta soltar', orderBeforeDrop.indexOf('1') < orderBeforeDrop.indexOf('2'));
      await overlayDrag('dragover', source, transfer);
      check('Rendimiento', 'oculta el destino al pasar sobre la tarjeta arrastrada', !!marker && marker.style.display === 'none');
      await overlayDrag('drop', source, transfer);
      dispatchDrag('dragend', source);
      const unchangedOrder = [...document.querySelectorAll('#list .item')].map(card => card.dataset.id);
      check('Rendimiento', 'ignora el soltado sobre la tarjeta arrastrada', unchangedOrder.indexOf('1') < unchangedOrder.indexOf('2'));
      dispatchDrag('dragstart', source);
      await overlayDrag('dragover', target, transfer);
      await overlayDrag('drop', target, transfer);
      dispatchDrag('dragend', source);
      const domOrder = [...document.querySelectorAll('#list .item')].map(card => card.dataset.id);
      const savedOrder = JSON.parse(window.__mudaeState.snapshot()).items.map(item => String(item.id));
      check('Rendimiento', 'el drop válido actualiza el orden en datos y tarjetas', domOrder.indexOf('2') < domOrder.indexOf('1') && savedOrder.indexOf('2') < savedOrder.indexOf('1'), `DOM: ${domOrder.slice(0, 3).join(', ')}; datos: ${savedOrder.slice(0, 3).join(', ')}`);
      check('Rendimiento', 'reordenar conserva los nodos y evita reconstruir las 151 tarjetas', source.isConnected && document.querySelector('#list .item[data-id="1"]') === source);
      const stableMainCard = document.querySelector('#list .item[data-id="3"]');
      window.__mudaeState.restore(window.__mudaeState.snapshot());
      check('Rendimiento', 'una actualización sin cambios conserva las tarjetas de Principal', stableMainCard.isConnected && document.querySelector('#list .item[data-id="3"]') === stableMainCard);
      await sleep(300);
      document.querySelector('#list .item[data-id="4"]').click();
      $('pocketAddSelBtn').click();
      const pocketNode = document.querySelector('#pocketGrid .pocket-card[data-pocket-id="4"]');
      check('Rendimiento', 'meter un personaje al bolsillo conserva las otras tarjetas', stableMainCard.isConnected && document.querySelector('#list .item[data-id="3"]') === stableMainCard && !!pocketNode);
      if (pocketNode) pocketNode.querySelector('.pocket-rm').click();
      check('Rendimiento', 'sacar un personaje del bolsillo conserva las otras tarjetas', stableMainCard.isConnected && document.querySelector('#list .item[data-id="3"]') === stableMainCard && !document.querySelector('#pocketGrid .pocket-card[data-pocket-id="4"]'));

      const effectItems = items.map(item => ({ ...item, kakera: '900', rank: '1' }));
      $('sizeRange').value = 140;
      $('sizeRange').dispatchEvent(new Event('input', { bubbles: true }));
      option.checked = true;
      option.dispatchEvent(new Event('change', { bubbles: true }));
      window.__mudaeState.restore(JSON.stringify({
        items: effectItems, nextId: count + 1,
        lists: [{ id: 1, name: `${PFX}Lista de rendimiento`, members: effectItems.map(item => item.id), sort: 'manual' }],
        nextListId: 2, wishlist: [], nextWishId: 1, pocket: []
      }));
      await tab('lists');
      const poolSparks = document.querySelector('#poolGrid .item.mini .sparks');
      const listSparks = document.querySelector('#listsBox .item.mini .sparks');
      check('Rendimiento', 'pausa efectos decorativos en Listas con 151 personajes', document.body.classList.contains('compact-card-effects') && poolSparks && listSparks && getComputedStyle(poolSparks).display === 'none' && getComputedStyle(listSparks).display === 'none');
      const compactBeforeDragTest = document.body.classList.contains('compact-card-effects');
      document.body.classList.remove('compact-card-effects');
      document.body.classList.add('is-dragging-list');
      const listDragCard = document.querySelector('#listsBox .item.mini');
      const listDragSparks = document.querySelector('#listsBox .item.mini .sparks');
      const listDragBefore = listDragCard && getComputedStyle(listDragCard, '::before');
      const listDragEffectsDisabled = listDragCard && (listDragBefore.animationName === 'none' || listDragBefore.animationPlayState === 'paused') &&
        listDragSparks && getComputedStyle(listDragSparks).display === 'none';
      document.body.classList.remove('is-dragging-list');
      if (compactBeforeDragTest) document.body.classList.add('compact-card-effects');
      check('Rendimiento', 'desactiva los efectos de Listas durante el arrastre', !!listDragEffectsDisabled);
      const listSurfaces = ['#poolDrop', '#listsBox .lcard', '#listsBox .lhead']
        .map(selector => document.querySelector(selector))
        .filter(Boolean);
      check('Rendimiento', 'desactiva el desenfoque costoso en Listas con 151 personajes',
        listSurfaces.length === 3 && listSurfaces.every(surface => getComputedStyle(surface).backdropFilter === 'none'),
        listSurfaces.map(surface => getComputedStyle(surface).backdropFilter).join(', '));
    } finally {
      window.__mudaeState.restore(original);
      $('sortSelect').value = oldSort;
      $('sortSelect').dispatchEvent(new Event('change', { bubbles: true }));
      $('sizeRange').value = oldSize;
      $('sizeRange').dispatchEvent(new Event('input', { bubbles: true }));
      option.checked = oldEnabled;
      option.dispatchEvent(new Event('change', { bubbles: true }));
      if (oldGroupMode) { $('groupBtn').click(); await sleep(20); }
      if (oldSizeStorage === null) localStorage.removeItem('mudae-size'); else localStorage.setItem('mudae-size', oldSizeStorage);
      if (oldOpts === null) localStorage.removeItem('mudae-opts'); else localStorage.setItem('mudae-opts', oldOpts);
      await sleep(150);
      await tab('main');
    }
  });

  await safe('Historial', 'deshacer y rehacer describen la acción', async () => {
    await tab('main');
    const name = PFX + 'Historial';
    const card = await addChar({ name });
    if (!card) return check('Historial', 'crear personaje de prueba', false, 'no se creó');
    $('undoBtn').click(); await sleep(30);
    check('Historial', 'deshacer identifica el personaje añadido',
      $('toast').textContent === `Deshecho: se añadió «${name}» a Principal.` && !byName(name), $('toast').textContent);
    $('redoBtn').click(); await sleep(30);
    check('Historial', 'rehacer identifica el personaje añadido',
      $('toast').textContent === `Rehecho: se añadió «${name}» a Principal.` && !!byName(name), $('toast').textContent);
    $('undoBtn').click(); await sleep(30);
    check('Historial', 'la prueba deja el personaje fuera de Principal', !byName(name));
  });

  await safe('Selectores', 'menús filtrables de perfil y orden', async () => {
    const profile = $('profileSelect');
    const profileUI = profile && profile.parentElement;
    const profileSearch = profileUI && profileUI.querySelector('.select-search');
    const profileTrigger = profileUI && profileUI.querySelector('.select-trigger');
    check('Selectores', 'perfil usa el menú visual', !!profileSearch && !!profileTrigger);
    if (profileSearch && profileTrigger) {
      profileTrigger.click();
      profileSearch.value = profile.options[profile.selectedIndex]?.textContent.trim().split(/\s+/).slice(1).join(' ').toLowerCase() || '';
      profileSearch.dispatchEvent(new Event('input', { bubbles: true }));
      check('Selectores', 'perfil permite filtrar opciones', [...profileUI.querySelectorAll('.select-option:not([hidden])')].some(option => option.dataset.value === profile.value));
      profileTrigger.click();
    }

    const sort = $('sortSelect');
    const sortUI = sort && sort.parentElement;
    const sortSearch = sortUI && sortUI.querySelector('.select-search');
    const sortTrigger = sortUI && sortUI.querySelector('.select-trigger');
    check('Selectores', 'orden usa el menú visual', !!sortSearch && !!sortTrigger);
    if (sortSearch && sortTrigger) {
      sortTrigger.click();
      sortSearch.value = 'kakera';
      sortSearch.dispatchEvent(new Event('input', { bubbles: true }));
      check('Selectores', 'orden permite filtrar opciones', sortUI.querySelectorAll('.select-option:not([hidden])').length === 2);
      sortTrigger.click();
    }

    await tab('wishlist');
    const wishSort = $('wishSort');
    const wishUI = wishSort && wishSort.parentElement;
    const wishSearch = wishUI && wishUI.querySelector('.select-search');
    const wishTrigger = wishUI && wishUI.querySelector('.select-trigger');
    check('Selectores', 'orden de Deseados tiene buscador compacto', !!wishSearch && !!wishTrigger);
    if (wishSearch && wishTrigger) {
      wishTrigger.click();
      check('Selectores', 'buscador de orden no se estira verticalmente', wishSearch.getBoundingClientRect().height <= 40, wishSearch.getBoundingClientRect().height);
      check('Selectores', 'barra de Deseados se eleva solo con el menú abierto', document.querySelector('.wish-topbar').classList.contains('select-layer-open'));
      wishTrigger.click();
      check('Selectores', 'barra de Deseados baja al cerrar el menú', !document.querySelector('.wish-topbar').classList.contains('select-layer-open'));
    }
    await tab('main');
  });

  // ================= 2. CREAR / EDITAR PERSONAJES =================
  await safe('Personajes', 'crear manual', async () => {
    const c = await addChar({ name: PFX + 'Alfa', kakera: '1,234', rank: '4567', series: 'Serie Uno', image: TEST_IMG, value: '77' });
    check('Personajes', 'la tarjeta aparece', !!c);
    check('Personajes', 'kakera con separador de miles', c && c.querySelector('.badge.kakera').textContent.includes('1,234'), c && c.querySelector('.badge.kakera').textContent);
    check('Personajes', 'rank con #', c && c.querySelector('.badge.rank').textContent.includes('#4,567'), c && c.querySelector('.badge.rank').textContent);
    check('Personajes', 'la serie se ve en la tarjeta', c && !!c.querySelector('.ser') && c.querySelector('.ser').textContent.includes('Serie Uno'));
    check('Personajes', 'imagen asignada', c && !!c.querySelector('img'));
    if (matchMedia('(max-width:700px)').matches && c) {
      c.click();
      const actions = c.querySelector('.card-actions');
      const actionVisibility = actions && getComputedStyle(actions).visibility;
      check('Móvil', 'las acciones aparecen al tocar una tarjeta', c.classList.contains('mobile-actions-open') && actionVisibility === 'visible', `clase=${c.classList.contains('mobile-actions-open')}; visibilidad=${actionVisibility}`);
      document.body.click();
      check('Móvil', 'las acciones se ocultan al tocar fuera', !c.classList.contains('mobile-actions-open'));
      c.click(); document.body.click();
    }
    const imageWrap = c && c.querySelector('.image-wrap');
    const cardRect = c && c.getBoundingClientRect();
    const imageRect = imageWrap && imageWrap.getBoundingClientRect();
    check('Personajes', 'imagen alineada al borde de la tarjeta', !!imageWrap && Math.abs(imageRect.left - cardRect.left) < 1 && Math.abs(imageRect.width - cardRect.width) < 1 && cs(imageWrap).borderRadius === cs(c).borderRadius);
    c.querySelector('[data-action="open-edit"]').click(); await sleep(15);
    check('Personajes', 'editar: nombre persiste', $('editName').value === PFX + 'Alfa');
    check('Personajes', 'editar: serie persiste', $('editSeries').value === 'Serie Uno', $('editSeries').value);
    check('Personajes', 'editar: número de imagen persiste', $('editValue').value === '77');
    check('Personajes', 'sugerencias de serie (datalist)', !![...document.querySelectorAll('#seriesOptions option')].find(o => o.value === 'Serie Uno'));
    $('editSeries').value = 'Serie Dos'; $('saveEditBtn').click(); await sleep(25);
    const c2 = byName(PFX + 'Alfa');
    check('Personajes', 'cambiar la serie funciona', c2 && c2.querySelector('.ser').textContent.includes('Serie Dos'));
    check('Personajes', 'la serie nueva aparece en el filtro de series', $('seriesList').textContent.includes('Serie Dos'));
    c2.querySelector('[data-action="open-edit"]').click(); await sleep(15);
    $('editSeries').value = ''; $('saveEditBtn').click(); await sleep(25);
    check('Personajes', 'quitar la serie funciona', !byName(PFX + 'Alfa').querySelector('.ser'));
  });
  await safe('Personajes', 'añadir sin guardar y borrar', async () => {
    const before = cards().length;
    $('addManualQuickBtn').click(); await sleep(25);
    check('Personajes', 'el modal de añadir se abre', $('editModalBackdrop').classList.contains('open'));
    $('deleteInModalBtn').click(); await sleep(25);
    check('Personajes', 'descarta el formulario vacío sin advertencia', !$('appConfirmBackdrop').classList.contains('open') && !$('editModalBackdrop').classList.contains('open'));
    check('Personajes', 'no añade tarjetas al descartar', cards().length === before, `antes ${before}, ahora ${cards().length}`);
  });
  await safe('Personajes', 'advertir al salir con cambios sin guardar', async () => {
    const card = cards().find(item => item.querySelector('.item-name').title.startsWith(PFX));
    if (!card) return check('Personajes', 'hay un personaje de prueba para editar', false);
    const originalName = card.querySelector('.item-name').title;
    card.querySelector('[data-action="open-edit"]').click(); await sleep(20);
    $('editName').value += ' cambio pendiente';
    $('cancelEditBtn').click(); await sleep(20);
    check('Personajes', 'muestra la advertencia dentro de la página', $('appConfirmBackdrop').classList.contains('open') && $('appConfirmMessage').textContent.includes('sin guardar'));
    check('Personajes', 'ofrece guardar desde la advertencia', !$('appConfirmSaveBtn').hidden && $('appConfirmSaveBtn').textContent === 'Guardar cambios');
    $('appConfirmCancelBtn').click(); await sleep(20);
    check('Personajes', 'permite seguir editando si se cancela la salida', !$('appConfirmBackdrop').classList.contains('open') && $('editModalBackdrop').classList.contains('open'));
    $('cancelEditBtn').click(); await sleep(20);
    $('appConfirmAcceptBtn').click(); await sleep(20);
    check('Personajes', 'sale al confirmar el descarte', !$('editModalBackdrop').classList.contains('open'));
    const savedCard = cards().find(item => item.querySelector('.item-name').title.startsWith(PFX));
    savedCard.querySelector('[data-action="open-edit"]').click(); await sleep(20);
    $('editName').value += ' guardado';
    const savedName = $('editName').value;
    $('cancelEditBtn').click(); await sleep(20);
    $('appConfirmSaveBtn').click(); await sleep(30);
    check('Personajes', 'guarda y cierra desde la advertencia', !$('appConfirmBackdrop').classList.contains('open') && !$('editModalBackdrop').classList.contains('open') && JSON.parse(window.__mudaeState.snapshot()).items.some(item => item.text === savedName));
    const changedCard = byName(savedName);
    changedCard.querySelector('[data-action="open-edit"]').click(); await sleep(20);
    $('editName').value = originalName;
    $('saveEditBtn').click(); await sleep(25);
    check('Personajes', 'restaura el personaje de prueba después de comprobar el guardado', !!byName(originalName));
  });
  await safe('Etiquetas', 'crear, renombrar, asignar y quitar', async () => {
    $('manageTagsMainBtn').click(); await sleep(20);
    const managerInput = $('tagManagerInput');
    managerInput.value = `  ${PFX}Grupo   favorito  `;
    $('tagManagerSaveBtn').click(); await sleep(20);
    managerInput.value = `${PFX}Intercambio`;
    $('tagManagerSaveBtn').click(); await sleep(20);
    check('Etiquetas', 'crea etiquetas desde la gestión global', JSON.parse(window.__mudaeState.snapshot()).customTags.includes(PFX + 'Grupo favorito') && JSON.parse(window.__mudaeState.snapshot()).customTags.includes(PFX + 'Intercambio'));
    managerInput.value = `${PFX}Etiqueta pendiente`;
    $('closeTagManagerBtn').click(); await sleep(20);
    check('Etiquetas', 'muestra la advertencia de etiqueta dentro de la página', $('appConfirmBackdrop').classList.contains('open') && $('appConfirmMessage').textContent.includes('etiqueta sin guardar'));
    $('appConfirmCancelBtn').click(); await sleep(20);
    check('Etiquetas', 'mantiene abierto el gestor si se cancela el descarte', !$('appConfirmBackdrop').classList.contains('open') && $('tagManagerBackdrop').classList.contains('open') && managerInput.value === PFX + 'Etiqueta pendiente');
    $('closeTagManagerBtn').click(); await sleep(20);
    $('appConfirmAcceptBtn').click(); await sleep(20);
    check('Etiquetas', 'descarta la etiqueta pendiente al salir', !$('tagManagerBackdrop').classList.contains('open') && !JSON.parse(window.__mudaeState.snapshot()).customTags.includes(PFX + 'Etiqueta pendiente'));
    $('manageTagsMainBtn').click(); await sleep(20);
    managerInput.value = `${PFX}Etiqueta guardada`;
    $('closeTagManagerBtn').click(); await sleep(20);
    $('appConfirmSaveBtn').click(); await sleep(30);
    check('Etiquetas', 'guarda la etiqueta y cierra desde la advertencia', !$('appConfirmBackdrop').classList.contains('open') && !$('tagManagerBackdrop').classList.contains('open') && JSON.parse(window.__mudaeState.snapshot()).customTags.includes(PFX + 'Etiqueta guardada'));
    const alpha = byName(PFX + 'Alfa');
    if (!alpha) return check('Etiquetas', 'conserva el personaje Alfa para las pruebas de etiquetas', false, cards().map(item => item.querySelector('.item-name').title).join(' | '));
    alpha.querySelector('[data-action="open-edit"]').click(); await sleep(20);
    const tagOption = name => [...$('editTagOptions').querySelectorAll('[data-edit-tag-index]')]
      .find(button => button.querySelector('.edit-tag-option-name').textContent === name);
    check('Etiquetas', 'el editor no reserva espacio debajo para las etiquetas', !$('editModalBackdrop').querySelector('.tag-editor'));
    check('Etiquetas', 'el selector empieza cerrado junto al nombre', $('editTagPopover').hidden && $('editTagsToggleBtn').getAttribute('aria-expanded') === 'false');
    $('editTagsToggleBtn').click();
    check('Etiquetas', 'el botón abre la lista de etiquetas', !$('editTagPopover').hidden && $('editTagsToggleBtn').getAttribute('aria-expanded') === 'true');
    check('Etiquetas', 'la lista muestra opciones pulsables', !!tagOption(PFX + 'Grupo favorito') && !!tagOption(PFX + 'Intercambio'));
    if (tagOption(PFX + 'Grupo favorito')) tagOption(PFX + 'Grupo favorito').click();
    if (tagOption(PFX + 'Intercambio')) tagOption(PFX + 'Intercambio').click();
    check('Etiquetas', 'pulsar opciones las asigna al personaje', tagOption(PFX + 'Grupo favorito')?.getAttribute('aria-pressed') === 'true' && tagOption(PFX + 'Intercambio')?.getAttribute('aria-pressed') === 'true');
    check('Etiquetas', 'el contador refleja las etiquetas asignadas', $('editTagCount').textContent === '2');
    $('saveEditBtn').click(); await sleep(30);
    let savedAlpha = JSON.parse(window.__mudaeState.snapshot()).items.find(item => item.text === PFX + 'Alfa');
    check('Etiquetas', 'guarda las etiquetas elegidas', savedAlpha && savedAlpha.tags.join('|') === PFX + 'Grupo favorito|' + PFX + 'Intercambio', savedAlpha && savedAlpha.tags.join('|'));
    $('manageTagsMainBtn').click(); await sleep(20);
    const exchangeRow = [...$('tagManagerList').querySelectorAll('.tag-manager-row')]
      .find(row => row.querySelector('.tag-manager-name').textContent === PFX + 'Intercambio');
    if (exchangeRow) exchangeRow.querySelector('[data-tag-edit]').click();
    $('tagManagerInput').value = `${PFX}Intercambio editado`;
    $('tagManagerSaveBtn').click(); await sleep(20);
    savedAlpha = JSON.parse(window.__mudaeState.snapshot()).items.find(item => item.text === PFX + 'Alfa');
    check('Etiquetas', 'renombrar actualiza las asignaciones existentes', savedAlpha && savedAlpha.tags.includes(PFX + 'Intercambio editado') && !savedAlpha.tags.includes(PFX + 'Intercambio'));
    $('closeTagManagerBtn').click();

    const other = await addChar({ name: PFX + 'TagReuse', image: '' });
    other.querySelector('[data-action="open-edit"]').click(); await sleep(20);
    $('editTagsToggleBtn').click();
    const reusableOption = tagOption(PFX + 'Grupo favorito');
    check('Etiquetas', 'muestra las etiquetas globales para reutilizarlas', !!reusableOption);
    if (reusableOption) reusableOption.click();
    $('saveEditBtn').click(); await sleep(30);
    let savedOther = JSON.parse(window.__mudaeState.snapshot()).items.find(item => item.text === PFX + 'TagReuse');
    check('Etiquetas', 'asigna una etiqueta existente', savedOther && savedOther.tags.join('|') === PFX + 'Grupo favorito', savedOther && savedOther.tags.join('|'));

    byName(PFX + 'TagReuse').querySelector('[data-action="open-edit"]').click(); await sleep(20);
    $('editTagsToggleBtn').click();
    const assignedOption = tagOption(PFX + 'Grupo favorito');
    check('Etiquetas', 'muestra el estado asignado al reabrir el editor', assignedOption && assignedOption.getAttribute('aria-pressed') === 'true');
    if (assignedOption) assignedOption.click();
    $('saveEditBtn').click(); await sleep(30);
    let tagState = JSON.parse(window.__mudaeState.snapshot());
    savedOther = tagState.items.find(item => item.text === PFX + 'TagReuse');
    const alphaAfterLocalRemove = tagState.items.find(item => item.text === PFX + 'Alfa');
    check('Etiquetas', 'permite quitar una etiqueta asignada', savedOther && savedOther.tags.length === 0, savedOther && savedOther.tags.join('|'));
    check('Etiquetas', 'quitarla localmente conserva la etiqueta en otros personajes', alphaAfterLocalRemove && alphaAfterLocalRemove.tags.includes(PFX + 'Grupo favorito'));

    byName(PFX + 'TagReuse').querySelector('[data-action="open-edit"]').click(); await sleep(20);
    $('editTagsToggleBtn').click();
    const reusableTag = tagOption(PFX + 'Grupo favorito');
    if (reusableTag) reusableTag.click();
    $('saveEditBtn').click(); await sleep(30);
    $('manageTagsMainBtn').click(); await sleep(20);
    const groupRow = [...$('tagManagerList').querySelectorAll('.tag-manager-row')]
      .find(row => row.querySelector('.tag-manager-name').textContent === PFX + 'Grupo favorito');
    check('Etiquetas', 'ofrece eliminar etiquetas desde la gestión global', !!groupRow);
    if (groupRow) { groupRow.querySelector('[data-tag-delete]').click(); await acceptDeleteConfirm(); }
    await sleep(40);
    const stateAfterGlobalDelete = JSON.parse(window.__mudaeState.snapshot());
    const alphaAfterGlobalDelete = stateAfterGlobalDelete.items.find(item => item.text === PFX + 'Alfa');
    savedOther = stateAfterGlobalDelete.items.find(item => item.text === PFX + 'TagReuse');
    check('Etiquetas', 'eliminación global quita asignaciones y catálogo', alphaAfterGlobalDelete && !alphaAfterGlobalDelete.tags.includes(PFX + 'Grupo favorito') && savedOther && !savedOther.tags.includes(PFX + 'Grupo favorito') && !stateAfterGlobalDelete.customTags.includes(PFX + 'Grupo favorito'));
    $('closeTagManagerBtn').click();
  });
  await safe('Personajes', 'importar texto', async () => {
    $('bulkText').value = `${PFX}Imp1 - Serie Imp 120 ka\n#2,500 - ${PFX}Imp2 345 ka - ${TEST_IMG}`;
    $('importBtn').click(); await sleep(60);
    check('Personajes', 'importa 2 personajes', !!byName(PFX + 'Imp1') && !!byName(PFX + 'Imp2'));
    const c = byName(PFX + 'Imp2');
    check('Personajes', 'importa rank y kakera', c && c.querySelector('.badge.rank')?.textContent.includes('2,500') && c.querySelector('.badge.kakera')?.textContent.includes('345'));
  });

  // ================= 3. BRILLOS (kakera) =================
  const KT = [[0, 0], [99, 0], [100, 1], [199, 1], [200, 2], [299, 2], [300, 3], [399, 3], [400, 4], [499, 4], [500, 5], [599, 5], [600, 6], [699, 6], [700, 7], [799, 7], [800, 8], [899, 8], [900, 9], [1500, 9]];
  for (const [k, t] of KT) await addChar({ name: `${PFX}K${k}`, kakera: String(k), rank: '' });
  KT.forEach(([k, t]) => {
    const c = byName(`${PFX}K${k}`), m = c && (c.className.match(/tier-(\d)/) || [])[1];
    check('Brillos', `${k} kakera → nivel ${t}`, c && (Number(m || 0) === t), `clase: ${c && c.className}`);
  });
  // La ventana principal solo anima las tarjetas cercanas a la pantalla: hay que acercarlas antes de medir sus efectos
  const reveal = async c => {
    if (!c || !c.scrollIntoView) return;
    c.scrollIntoView({ block: 'center' });
    for (let i = 0; i < 12 && c.classList.contains('io-off'); i++) await sleep(30);
    c.classList.remove('io-off');
    await sleep(100);
  };
  for (let t = 1; t <= 9; t++) {
    const c = byName(`${PFX}K${t * 100}`); if (!c) continue;
    await reveal(c);
    const g = `Efectos nivel ${t}`;
    const cardGlow = cs(c).boxShadow !== 'none' || (t > 1 && cs(c, '::before').boxShadow !== 'none');
    check(g, 'borde/halo', cardGlow);
    check(g, 'insignia 💎 coloreada', cs(c.querySelector('.badge.kakera')).backgroundColor !== 'rgba(12, 10, 22, 0.769)');
    if (noAnim) { skipT(g, 'animaciones', noAnim); continue; }
    if (t >= 2) check(g, 'aura que respira', anim(c, '::before').includes('kbreathe'), anim(c, '::before'));
    if (t >= 4) check(g, 'destello diagonal', anim(c.querySelector('.image-wrap'), '::after').includes('kstreak'));
    if (t >= 6) check(g, 'reflejo en la insignia', anim(c.querySelector('.badge.kakera')).includes('kshine'));
    if (t === 7) check(g, 'chispitas titilando', anim(c.querySelector('.image-wrap'), '::before').includes('ktwinkle'));
    if (t === 8) check(g, '5 estrellas', c.querySelectorAll('.sparks i.star').length === 5, c.querySelectorAll('.sparks i.star').length);
    if (t === 9) check(g, '18 brasas', c.querySelectorAll('.sparks i:not(.star)').length === 18, c.querySelectorAll('.sparks i:not(.star)').length);
    if (t < 8) check(g, 'sin partículas', !c.querySelector('.sparks i'));
  }

  // ================= 4. RANK =================
  const RT = [[1, 1], [10, 1], [11, 2], [100, 2], [101, 3], [500, 3], [501, 4], [1000, 4], [1001, 5], [5000, 5], [5001, 6], [15000, 6], [15001, 7], [40000, 7], [40001, 8], [80000, 8], [80001, 9], [120000, 9], [120001, 10], [152836, 10]];
  for (const [r] of RT) await addChar({ name: `${PFX}R${r}`, rank: String(r), kakera: '' });
  RT.forEach(([r, t]) => {
    const c = byName(`${PFX}R${r}`), m = c && (c.className.match(/rk-(\d+)/) || [])[1];
    check('Rank', `rank ${r.toLocaleString('en')} → nivel ${t}`, c && Number(m) === t, `clase: ${c && c.className}`);
  });
  const rankRep = { 1: 1, 2: 11, 3: 101, 4: 501, 5: 1001, 6: 5001, 7: 15001, 8: 40001, 9: 80001, 10: 120001 };
  for (const t of Object.keys(rankRep).map(Number)) {
    const c = byName(`${PFX}R${rankRep[t]}`); if (!c) continue;
    await reveal(c);
    const b = c.querySelector('.badge.rank'), g = `Efectos rank ${t}`;
    check(g, 'insignia con tooltip «Top %»', /Top/.test(b.title), b.title);
    check(g, 'borde fino', parseFloat(cs(b).borderTopWidth) > 0, cs(b).borderTopWidth);
    if (t === 5) check(g, 'fondo tintado', cs(b).backgroundColor !== 'rgba(12, 10, 22, 0.769)', cs(b).backgroundColor);
    if (t === 3 || t === 4) check(g, 'resplandor fijo', cs(b).boxShadow !== 'none');
    if (noAnim) { if (t <= 2) skipT(g, 'animaciones', noAnim); continue; }
    if (t === 1) { check(g, 'pulso de luz', anim(b).includes('rkpulse'), anim(b)); check(g, 'chispas alrededor', b.querySelectorAll('.rs').length > 0); }
    if (t === 2) { check(g, 'pulso de luz', anim(b).includes('rkpulse'), anim(b)); check(g, 'punto que orbita', anim(b, '::after').includes('rorbit'), anim(b, '::after')); }
  }
  check('Rank', 'tutorial menciona niveles de rank', $('viewTutorial').textContent.includes('Mítico') && $('viewTutorial').textContent.includes('Wey quien eres'));
  check('Brillos', 'tutorial menciona niveles de brillo', $('viewTutorial').textContent.includes('Ópalo') && $('viewTutorial').textContent.includes('Rubí'));

  if (keep) { await safe('Demo', 'listas de ejemplo', async () => { await showcase('Demo brillos', 'K'); await showcase('Demo rank', 'R'); }); }

  // ================= 5. SELECCIÓN, COPIAR Y SERIE MASIVA =================
  await safe('Selección', 'copiar con « - »', async () => {
    byName(PFX + 'K100').click(); await sleep(20); byName(PFX + 'K200').click(); await sleep(20);
    check('Selección', 'aparece Copiar seleccionados', !$('selCopyBtn').hidden);
    clip = null; $('selCopyBtn').click(); await sleep(30);
    check('Selección', 'nombres separados por « $ »', clip === `${PFX}K100 $${PFX}K200`, JSON.stringify(clip));
    $('selSeriesBtn').click(); await answerPrompt('Serie Masiva');
    for (let i = 0; i < 20 &&
      (!byName(PFX + 'K100')?.querySelector('.ser')?.textContent.includes('Serie Masiva') ||
       !byName(PFX + 'K200')?.querySelector('.ser')?.textContent.includes('Serie Masiva')); i++) await sleep(100);
    const selectedSeries = [PFX + 'K100', PFX + 'K200'].map(name => byName(name)?.querySelector('.ser')?.textContent || '');
    check('Selección', 'asignar serie a seleccionados',
      selectedSeries.every(series => series.includes('Serie Masiva')),
      `${selectedSeries.join(' | ')}; tarjetas=${cards().map(card => card.querySelector('.item-name').title).filter(name => name.includes('K100') || name.includes('K200')).join(', ')}`);
    byName(PFX + 'K100').click(); await sleep(15); byName(PFX + 'K200').click(); await sleep(15);
  });

  // ================= 6. FILTROS =================
  await safe('Filtros', 'ocultar y mostrar por brillo', async () => {
    if (cards().some(c => c.hidden)) return skipT('Filtros', 'brillo', 'hay filtros activos');
    const chip = document.querySelector('#tierBar [data-key="k:tier-3"]');
    if (!chip) return skipT('Filtros', 'brillo', 'no encontré el botón del filtro');
    chip.click(); await sleep(40);
    check('Filtros', 'oculta el nivel 3', cards().filter(c => /tier-3\b/.test(c.className)).every(c => c.hidden) && !byName(PFX + 'K100').hidden);
    document.querySelector('#tierBar [data-key="k:tier-3"]').click(); await sleep(40);
    check('Filtros', 'vuelve a mostrarlo', cards().every(c => !c.hidden));
    const r = document.querySelector('#tierBar [data-key="r:1"]');
    if (r) { r.click(); await sleep(40); check('Filtros', 'oculta rank 1', cards().filter(c => /rk-1\b/.test(c.className)).every(c => c.hidden)); document.querySelector('#tierBar [data-key="r:1"]').click(); await sleep(40); check('Filtros', 'rank 1 vuelve', cards().every(c => !c.hidden)); }
  });
  await safe('Filtros', 'buscador por nombre', async () => {
    const filterMode = document.querySelector('#searchModeSeg [data-smode="filter"]');
    if (!filterMode.classList.contains('active')) filterMode.click();
    const f = $('filterInput'); f.value = PFX + 'K900'; f.dispatchEvent(new Event('input', { bubbles: true })); await sleep(40);
    check('Filtros', 'filtra por nombre', cards().filter(c => !c.hidden).length === 1);
    f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); await sleep(40);
    check('Filtros', 'limpiar muestra todo', cards().every(c => !c.hidden));
    document.querySelector('#searchModeSeg [data-smode="find"]').click();
  });

  // ================= 7. DESEADOS =================
  await safe('Deseados', 'crear, editar, etiquetar y filtrar', async () => {
    await tab('wishlist');
    const wishCards = () => [...document.querySelectorAll('#wishGrid .item[data-wid]')];
    const wishByName = name => wishCards().find(card => card.querySelector('.item-name').title === name);
    const wishNames = () => wishCards().map(card => card.querySelector('.item-name').title);
    const wishState = () => JSON.parse(window.__mudaeState.snapshot()).wishlist;

    const alpha = await addWish({ name: PFX + 'Wish Alpha', kakera: '900', rank: '10', series: 'Serie Beta', starwish: true });
    const beta = await addWish({ name: PFX + 'Wish Beta', kakera: '100', rank: '5000', series: 'Serie Alpha' });
    const gamma = await addWish({ name: PFX + 'Wish Gamma', kakera: '500', rank: '100', series: 'Serie Alpha', starwish: true });
    const delta = await addWish({ name: PFX + 'Wish Delta', kakera: '300', rank: '1000', series: 'Serie Gamma' });
    check('Deseados', 'añadir personajes manualmente', !!alpha && !!beta && !!gamma && !!delta && wishCards().length === 4);
    check('Deseados', 'persiste kakera, rank, serie y Starwish', !!wishState().find(w =>
      w.text === PFX + 'Wish Alpha' && w.kakera === '900' && w.rank === '10' &&
      w.series === 'Serie Beta' && w.starwish));

    wishByName(PFX + 'Wish Alpha').querySelector('[data-wact="edit"]').click(); await sleep(20);
    $('editTagsToggleBtn').click();
    const tagOption = [...$('editTagOptions').querySelectorAll('[data-edit-tag-index]')]
      .find(button => button.querySelector('.edit-tag-option-name').textContent === PFX + 'Etiqueta guardada');
    if (tagOption) tagOption.click();
    $('editName').value = PFX + 'Wish Alpha editado';
    $('editKakera').value = '950';
    $('editWishSw').checked = false;
    $('saveEditBtn').click(); await sleep(30);
    const edited = wishByName(PFX + 'Wish Alpha editado');
    check('Deseados', 'editar nombre, kakera y Starwish', !!edited &&
      wishState().some(w => w.text === PFX + 'Wish Alpha editado' && w.kakera === '950' && !w.starwish));
    check('Deseados', 'etiquetar un deseado', !!edited && edited.querySelector('.item-tag')?.textContent === PFX + 'Etiqueta guardada');

    $('wishSearch').value = 'Serie Alpha';
    $('wishSearch').dispatchEvent(new Event('input', { bubbles: true })); await sleep(30);
    check('Deseados', 'buscar por serie', wishCards().length === 2 && wishCards().every(card => card.querySelector('.ser').textContent === 'Serie Alpha'));
    $('wishSearch').value = PFX + 'Wish Delta';
    $('wishSearch').dispatchEvent(new Event('input', { bubbles: true })); await sleep(30);
    check('Deseados', 'buscar por nombre', wishCards().length === 1 && wishCards()[0].querySelector('.item-name').title === PFX + 'Wish Delta');
    $('wishSearch').value = '';
    $('wishSearch').dispatchEvent(new Event('input', { bubbles: true })); await sleep(30);

    $('wishSwFilterBtn').click(); await sleep(30);
    check('Deseados', 'filtrar solo Starwish', wishCards().length === 1 && wishCards()[0].querySelector('.item-name').title === PFX + 'Wish Gamma');
    $('wishSwFilterBtn').click(); await sleep(30);
    check('Deseados', 'desactivar filtro Starwish', wishCards().length === 4);

    const sortCases = [
      ['starwish', [PFX + 'Wish Gamma', PFX + 'Wish Alpha editado', PFX + 'Wish Delta', PFX + 'Wish Beta']],
      ['az', [PFX + 'Wish Alpha editado', PFX + 'Wish Beta', PFX + 'Wish Delta', PFX + 'Wish Gamma']],
      ['za', [PFX + 'Wish Gamma', PFX + 'Wish Delta', PFX + 'Wish Beta', PFX + 'Wish Alpha editado']],
      ['kakera-desc', [PFX + 'Wish Alpha editado', PFX + 'Wish Gamma', PFX + 'Wish Delta', PFX + 'Wish Beta']],
      ['kakera-asc', [PFX + 'Wish Beta', PFX + 'Wish Delta', PFX + 'Wish Gamma', PFX + 'Wish Alpha editado']],
      ['rank-asc', [PFX + 'Wish Alpha editado', PFX + 'Wish Gamma', PFX + 'Wish Delta', PFX + 'Wish Beta']],
      ['rank-desc', [PFX + 'Wish Beta', PFX + 'Wish Delta', PFX + 'Wish Gamma', PFX + 'Wish Alpha editado']],
      ['series-az', [PFX + 'Wish Beta', PFX + 'Wish Gamma', PFX + 'Wish Alpha editado', PFX + 'Wish Delta']],
      ['series-za', [PFX + 'Wish Delta', PFX + 'Wish Alpha editado', PFX + 'Wish Beta', PFX + 'Wish Gamma']],
      ['series-desc', [PFX + 'Wish Beta', PFX + 'Wish Gamma', PFX + 'Wish Alpha editado', PFX + 'Wish Delta']],
      ['series-asc', [PFX + 'Wish Alpha editado', PFX + 'Wish Delta', PFX + 'Wish Beta', PFX + 'Wish Gamma']]
    ];
    for (const [value, expected] of sortCases) {
      $('wishSort').value = value;
      $('wishSort').dispatchEvent(new Event('change', { bubbles: true })); await sleep(30);
      check('Deseados', `ordenar por ${value}`, JSON.stringify(wishNames()) === JSON.stringify(expected), wishNames().join(' | '));
    }
    check('Deseados', 'ordenar guarda el estado', JSON.stringify(wishState().map(w => w.text)) === JSON.stringify(sortCases.at(-1)[1]));

    const source = wishByName(PFX + 'Wish Beta');
    const target = wishByName(PFX + 'Wish Alpha editado');
    const transfer = new DataTransfer();
    source.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: transfer }));
    await sleep(20);
    const beforeDrag = wishNames().join('\u0001');
    await overlayDrag('dragover', target, transfer);
    check('Deseados', 'el arrastre conserva el orden hasta soltar', wishNames().join('\u0001') === beforeDrag);
    await overlayDrag('drop', target, transfer);
    source.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: transfer }));
    await sleep(40);
    check('Deseados', 'reordenar conserva el nodo arrastrado', source.isConnected && wishByName(PFX + 'Wish Beta') === source);
    const wishDomText = wishNames();
    const wishStateText = wishState().map(w => w.text);
    check('Deseados', 'reordenar actualiza el estado',
      JSON.stringify(wishDomText) === JSON.stringify(wishStateText),
      `DOM=${wishDomText.join(' | ')}; datos=${wishStateText.join(' | ')}`);

    $('wishSort').value = 'manual';
    clip = null; $('wishCopyCmdBtn').click(); await sleep(20);
    check('Deseados', 'copiar comandos usa el orden visible', clip === '$wish ' + wishNames().join(' $'), JSON.stringify(clip));

    if (matchMedia('(max-width:700px)').matches) {
      const mobileCard = wishByName(PFX + 'Wish Beta');
      mobileCard.click(); await sleep(20);
      check('Móvil', 'acciones de Deseados aparecen al tocar', mobileCard.classList.contains('mobile-actions-open'));
      document.body.click(); await sleep(20);
      check('Móvil', 'acciones de Deseados se cierran fuera', !mobileCard.classList.contains('mobile-actions-open'));
    }

    $('wishVerifyBtn').click(); await sleep(30);
    check('Deseados', 'Verificar lista abre el contexto de deseados', $('verifyBackdrop').classList.contains('open') &&
      $('verifyTitle').textContent === 'Verificar lista de deseados');
    $('verifyText').value = `${PFX}Wish Beta 999 ka\n${PFX}Wish Missing 200 ka`;
    $('verifyRunBtn').click(); await sleep(30);
    check('Deseados', 'verificación detecta faltantes y datos distintos', $('verifyResults').textContent.includes('Faltan en la página (1)') &&
      $('verifyResults').textContent.includes('Datos distintos o incompletos (1)'));
    $('vAddMissing').click(); await sleep(30);
    check('Deseados', 'añadir faltantes desde la verificación', !!wishByName(PFX + 'Wish Missing'));
    $('vApplyDiff').click(); await sleep(30);
    check('Deseados', 'actualizar datos desde la verificación', wishState().find(w => w.text === PFX + 'Wish Beta')?.kakera === '999');
    $('vDelExtra').click(); await acceptDeleteConfirm(); await sleep(30);
    check('Deseados', 'eliminar sobrantes desde la verificación', wishNames().join('|') === `${PFX}Wish Beta|${PFX}Wish Missing`);
    esc(); await sleep(30);
    check('Deseados', 'cerrar la verificación restaura la página', !$('verifyBackdrop').classList.contains('open'));

    const claimCard = wishByName(PFX + 'Wish Beta');
    claimCard.querySelector('[data-wact="claim"]').click(); await sleep(40);
    check('Deseados', 'Obtenido mueve el personaje a Principal', !wishByName(PFX + 'Wish Beta') && !!byName(PFX + 'Wish Beta'));
    const missingCard = wishByName(PFX + 'Wish Missing');
    missingCard.querySelector('[data-wact="del"]').click(); await acceptDeleteConfirm(); await sleep(30);
    check('Deseados', 'quitar personaje de Deseados', !wishByName(PFX + 'Wish Missing'));
    check('Deseados', 'la lista queda vacía al eliminar los elementos de prueba', wishCards().length === 0);
  });

  // ================= 8. LISTAS =================
  await safe('Listas', 'ciclo completo', async () => {
    await tab('lists');
    $('newListName').value = PFX + 'Lista A'; $('newListBtn').click(); await sleep(50);
    const sec = () => [...document.querySelectorAll('#listsBox .lcard')].find(s => s.querySelector('h3').textContent.includes(PFX + 'Lista A'));
    check('Listas', 'se crea la lista', !!sec());
    if (matchMedia('(max-width:700px)').matches && sec()) {
      const actions = sec().querySelector('.lhead-actions');
      check('Móvil', 'acciones de lista usan tres columnas', getComputedStyle(actions).display === 'grid' && gridColumns(actions) === 3);
      check('Móvil', 'texto de controles no se parte por letras', [...actions.querySelectorAll('.btn')].every(button => getComputedStyle(button).wordBreak === 'normal'));
    }
    $('newListName').value = ''; $('newListBtn').click(); await sleep(20);
    const n0 = document.querySelectorAll('#listsBox .lcard').length;
    check('Listas', 'nombre vacío no crea lista', document.querySelectorAll('#listsBox .lcard').length === n0);
    const lid = sec().dataset.list; $('targetList').value = lid;
    const ids = ['K100', 'K200', 'K300'].map(k => { const c = byName(PFX + k); return c && c.dataset.id; });
    const zone = () => sec().querySelector('.dropzone');
    const poolCard = document.querySelector(`#poolGrid .item.mini[data-id="${ids[0]}"]`);
    const poolTransfer = new DataTransfer();
    const dispatchPoolDrag = async (type, target, side = 'center') => {
      if (type === 'dragstart' || type === 'dragend') {
        target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: poolTransfer }));
        if (type === 'dragstart') await sleep(20);
      } else {
        await overlayDrag(type, target, poolTransfer, side);
      }
    };
    await dispatchPoolDrag('dragstart', poolCard);
    await dispatchPoolDrag('dragover', zone());
    await dispatchPoolDrag('drop', zone());
    await dispatchPoolDrag('dragend', poolCard);
    check('Listas', 'arrastrar desde Personajes añade a la lista sin reemplazar la tarjeta del panel', poolCard && poolCard.isConnected && document.querySelector(`#poolGrid .item.mini[data-id="${ids[0]}"]`) === poolCard && zone().querySelector(`.item.mini[data-id="${ids[0]}"]`)?.dataset.src === lid);
    const secondPoolCard = document.querySelector(`#poolGrid .item.mini[data-id="${ids[1]}"]`);
    const secondAddButton = document.querySelector(`#poolGrid [data-act="add"][data-id="${ids[1]}"]`);
    if (secondAddButton) { secondAddButton.click(); await sleep(30); }
    check('Listas', 'añadir con ➕ conserva la tarjeta del panel', secondPoolCard && secondPoolCard.isConnected && document.querySelector(`#poolGrid .item.mini[data-id="${ids[1]}"]`) === secondPoolCard);
    for (const id of ids.slice(2)) { const b = document.querySelector(`#poolGrid [data-act="add"][data-id="${id}"]`); if (b) { b.click(); await sleep(30); } }
    const poolDuplicate = document.querySelector(`#poolGrid .item.mini[data-id="${ids[2]}"]`);
    const beforeCard = zone().querySelector(`.item.mini[data-id="${ids[1]}"]`);
    await dispatchPoolDrag('dragstart', poolDuplicate);
    await dispatchPoolDrag('dragover', beforeCard, 'before');
    await dispatchPoolDrag('drop', beforeCard, 'before');
    await dispatchPoolDrag('dragend', poolDuplicate);
    check('Listas', 'el drop desde Personajes conserva el orden y evita duplicados', [...zone().querySelectorAll('.item.mini')].map(card => card.dataset.id).join() === [ids[0], ids[2], ids[1]].join());
    check('Listas', 'agregar con ➕ (3 personajes)', zone().querySelectorAll('.item.mini').length === 3, zone().querySelectorAll('.item.mini').length);
    document.querySelector(`#poolGrid [data-act="add"][data-id="${ids[0]}"]`).click(); await sleep(30);
    check('Listas', 'no duplica personajes', zone().querySelectorAll('.item.mini').length === 3);
    const stableListCard = zone().querySelector(`.item.mini[data-id="${ids[0]}"]`);
    sec().querySelector('[data-lact="selall"]').click();
    const selectionPreservedCards = stableListCard.isConnected && zone().querySelector(`.item.mini[data-id="${ids[0]}"]`) === stableListCard && poolCard.isConnected && document.querySelector(`#poolGrid .item.mini[data-id="${ids[0]}"]`) === poolCard;
    sec().querySelector('[data-lact="selall"]').click();
    check('Listas', 'seleccionar todo no reconstruye las tarjetas de lista ni del panel', selectionPreservedCards);
    const reorderCard = async (from, to) => {
      const dt = new DataTransfer();
      from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
      await sleep(20);
      const before = listedIds().join();
      await overlayDrag('dragover', to, dt);
      const during = listedIds().join();
      await overlayDrag('drop', to, dt);
      from.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
      await sleep(40);
      return { before, during };
    };
    const cardById = id => zone().querySelector(`.item.mini[data-id="${id}"]`);
    const listedIds = () => [...zone().querySelectorAll('.item.mini')].map(card => card.dataset.id);
    const reorderedNode = cardById(ids[2]);
    const reorder = await reorderCard(cardById(ids[2]), cardById(ids[0]));
    check('Listas', 'el orden de la lista no cambia durante el arrastre', reorder.during === reorder.before);
    check('Listas', 'arrastrar dentro de una lista reordena las tarjetas', listedIds().join() === [ids[2], ids[0], ids[1]].join(), listedIds().join());
    check('Listas', 'reordenar conserva los nodos de las tarjetas', reorderedNode.isConnected && cardById(ids[2]) === reorderedNode);
    await reorderCard(cardById(ids[2]), cardById(ids[1]));
    check('Listas', 'el orden manual se puede restaurar con otro arrastre', listedIds().join() === ids.join(), listedIds().join());
    await sleep(230);
    const cp = sec().querySelector('[data-lact="copyall"]');
    check('Listas', 'botón Copiar todos siempre visible', cp && !cp.hidden);
    clip = null; cp.click(); await sleep(30);
    check('Listas', 'copia TODA la lista separada por « $ »', clip === `${PFX}K100 $${PFX}K200 $${PFX}K300`, JSON.stringify(clip));
    const mini = zone().querySelectorAll('.item.mini');
    mini[0].click(); await sleep(20); zone().querySelectorAll('.item.mini')[1].click(); await sleep(20);
    clip = null; sec().querySelector('[data-lact="copyall"]').click(); await sleep(30);
    check('Listas', 'con selección sigue copiando todos', clip === `${PFX}K100 $${PFX}K200 $${PFX}K300`, JSON.stringify(clip));
    sec().querySelector('[data-lact="unsel"]').click(); await sleep(40);
    check('Listas', 'quitar seleccionados', zone().querySelectorAll('.item.mini').length === 1);
    sec()?.querySelector('[data-lact="rename"]').click(); await answerPrompt(PFX + 'Lista B');
    check('Listas', 'renombrar', !![...document.querySelectorAll('#listsBox h3')].find(h => h.textContent.includes(PFX + 'Lista B')));
    const pillCount = [...document.querySelectorAll('#targetList option')].some(o => o.textContent.includes(PFX + 'Lista B'));
    check('Listas', 'selector de lista destino actualizado', pillCount);
    const secB = [...document.querySelectorAll('#listsBox .lcard')].find(s => s.querySelector('h3').textContent.includes(PFX + 'Lista B'));
    if (!keep) {
      secB.querySelector('[data-lact="delete"]').click(); await acceptDeleteConfirm(); await sleep(40);
      check('Listas', 'eliminar lista', ![...document.querySelectorAll('#listsBox h3')].some(h => h.textContent.includes(PFX + 'Lista B')));
    } else skipT('Listas', 'eliminar lista', 'conservando pruebas: se deja «Lista B» para que la veas');
    check('Listas', 'los personajes siguen en la página', !!byName(PFX + 'K100'));
    await tab('main');
  });

  // ================= 8. VENTANAS EMERGENTES =================
  await safe('Ventanas', 'verificar lista', async () => {
    $('verifyBtn').click(); await sleep(60);
    check('Ventanas', 'se abre', $('verifyBackdrop').classList.contains('open'));
    check('Ventanas', 'guía con $mmsii-a-kr', document.querySelectorAll('#verifyBackdrop .vguide li').length === 1 && document.querySelector('#verifyBackdrop .vguide code')?.textContent.trim() === '$mmsii-a-kr');
    check('Ventanas', 'botones Copiar compactos', [...document.querySelectorAll('#verifyBackdrop .vguide .btn')].every(b => b.offsetHeight <= 40), [...document.querySelectorAll('#verifyBackdrop .vguide .btn')].map(b => b.offsetHeight));
    check('Ventanas', 'detección siempre automática (sin selector)', $('verifyMode').value === 'auto' && $('verifyMode').type === 'hidden');
    check('Ventanas', 'sin desenfoque (mejor rendimiento)', (cs($('verifyBackdrop')).backdropFilter || 'none') === 'none');
    check('Ventanas', 'modo ventana abierta activo', document.body.classList.contains('modal-open'));
    const hot = cards().find(c => /tier-[2-9]/.test(c.className));
    if (hot && !noAnim) check('Ventanas', 'animaciones pausadas con la ventana abierta', /paused/.test(cs(hot, '::before').animationPlayState), cs(hot, '::before').animationPlayState);
    $('verifyText') && ($('verifyText').value = `${PFX}Fantasma 100 ka`);
    esc(); await sleep(40);
    check('Ventanas', 'Escape la cierra', !$('verifyBackdrop').classList.contains('open'));
    check('Ventanas', 'animaciones se reanudan', !document.body.classList.contains('modal-open'));
  });
  await safe('Ventanas', 'editar orden', async () => {
    const A = PFX + 'K300', B = PFX + 'K100', C = PFX + 'K200';
    $('orderBtn').click(); await sleep(40);
    check('Orden', 'se abre la ventana', $('orderBackdrop').classList.contains('open'));
    const type = v => { $('orderText').value = v; $('orderText').dispatchEvent(new Event('input', { bubbles: true })); };
    type('');
    check('Orden', 'Aplicar desactivado sin texto', $('orderApplyBtn').disabled);
    type(`#1 - ${A} 300 ka\n#2 - ${B} 100 ka\n${C}\n${PFX}NoExiste`); await sleep(30);
    check('Orden', 'cuenta coincidencias y no encontrados', /3 coinciden/.test($('orderInfo').textContent) && /1 del texto/.test($('orderInfo').textContent), $('orderInfo').textContent);
    $('orderApplyBtn').click(); await sleep(60);
    const names = cards().map(c => c.querySelector('.item-name').title);
    check('Orden', 'reordena según el texto', names[0] === A && names[1] === B && names[2] === C, names.slice(0, 4).join(' | '));
    $('orderBtn').click(); await sleep(30);
    type(`$sm ${C} $${B}`); await sleep(30);
    $('orderApplyBtn').click(); await sleep(60);
    const n2 = cards().map(c => c.querySelector('.item-name').title);
    check('Orden', 'acepta comandos $sm', n2[0] === C && n2[1] === B, n2.slice(0, 3).join(' | '));
    $('orderText').value = '';
  });
  await safe('Ventanas', 'configuración', async () => {
    const b = $('settingsBtn'); if (!b) return skipT('Ventanas', 'configuración', 'no existe');
    window.scrollTo(0, 0); await sleep(20);
    b.click(); await sleep(40);
    check('Ventanas', 'configuración se abre', $('settingsBackdrop').classList.contains('open'));
    const backdrop = $('settingsBackdrop');
    const covered = [document.querySelector('.header-actions'), document.querySelector('.list-controls')].filter(el => {
      const r = el.getBoundingClientRect();
      return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    }).every(el => {
      const r = el.getBoundingClientRect();
      const x = Math.max(0, Math.min(innerWidth - 1, (r.left + r.right) / 2));
      const y = Math.max(0, Math.min(innerHeight - 1, (r.top + r.bottom) / 2));
      return backdrop.contains(document.elementFromPoint(x, y));
    });
    check('Ventanas', 'configuración queda por encima de la cabecera y los controles', covered);
    esc(); await sleep(40);
    check('Ventanas', 'configuración se cierra', !$('settingsBackdrop').classList.contains('open'));
  });
  await safe('Configuración', 'mostrar serie y confirmación de borrado', async () => {
    const seriesOption = document.querySelector('input[data-opt="series"]');
    check('Configuración', 'existe la opción para mostrar series', !!seriesOption);
    if (seriesOption) {
      const old = seriesOption.checked;
      $('settingsBtn').click(); await sleep(20);
      seriesOption.checked = !old;
      seriesOption.dispatchEvent(new Event('change', { bubbles: true }));
      $('settingsCloseBtn').click(); await sleep(30);
      check('Configuración', 'oculta o muestra el nombre de serie',
        document.body.classList.contains('hide-series') === !seriesOption.checked,
        `body=${document.body.className}; checked=${seriesOption.checked}`);
      $('settingsBtn').click(); await sleep(20);
      seriesOption.checked = old;
      seriesOption.dispatchEvent(new Event('change', { bubbles: true }));
      $('settingsCloseBtn').click(); await sleep(30);
    }
    const before = cards().length;
    $('clearBtn').click(); await sleep(40);
    check('Configuración', 'Borrar todo usa el confirmador interno',
      $('appConfirmBackdrop').classList.contains('open') &&
      $('appConfirmTitle').textContent === 'Confirmar eliminación' &&
      $('appConfirmSaveBtn').hidden);
    $('appConfirmCancelBtn').click(); await sleep(30);
    check('Configuración', 'cancelar Borrar todo conserva las tarjetas', cards().length === before);
  });

  // ================= 9. TEMA / SLIDER =================
  await safe('Tema', 'slider sigue el color de acento', async () => {
    const root = document.documentElement, prev = root.style.getPropertyValue('--accent');
    const pct = input => `${(Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min)) * 100}%`;
    check('Tema', 'ambos sliders muestran su progreso inicial',
      $('sizeRange').style.getPropertyValue('--pct') === pct($('sizeRange')) &&
      $('wishSizeRange').style.getPropertyValue('--pct') === pct($('wishSizeRange')));
    root.style.setProperty('--accent', '#00ff00'); await sleep(30);
    const track = [...document.styleSheets]
      .filter(sheet => sheet.href && sheet.href.startsWith(location.origin))
      .flatMap(sheet => [...sheet.cssRules])
      .find(rule => rule.selectorText && rule.selectorText.includes('#sizeRange::-webkit-slider-runnable-track'));
    const fill = track && track.style.background;
    check('Tema', 'el relleno del slider usa el color de acento', !!fill && fill.includes('var(--accent)'), fill || 'no se encontró el estilo del carril');
    if (prev) root.style.setProperty('--accent', prev); else root.style.removeProperty('--accent');
    const old = $('sizeRange').value;
    $('sizeRange').value = (Number($('sizeRange').min) + Number($('sizeRange').max)) / 2;
    $('sizeRange').dispatchEvent(new Event('input', { bubbles: true }));
    check('Tema', 'el relleno avanza con el valor', $('sizeRange').style.getPropertyValue('--pct') === pct($('sizeRange')), $('sizeRange').style.getPropertyValue('--pct'));
    $('sizeRange').value = old; $('sizeRange').dispatchEvent(new Event('input', { bubbles: true }));
  });

  // ================= 10. PESTAÑAS SIN SCROLLBAR =================
  await safe('Pestañas', 'sin scrollbar', async () => {
    const t = document.querySelector('.tabs'), st = cs(t);
    check('Pestañas', 'scrollbar oculto', st.scrollbarWidth === 'none', st.scrollbarWidth);
    check('Pestañas', 'sin desbordamiento vertical', t.scrollHeight <= t.clientHeight, `scrollH=${t.scrollHeight} clientH=${t.clientHeight}`);
  });

  // ================= 11. EFECTOS EN LISTAS + OPCIÓN DE CONFIGURACIÓN =================
  const SA = PFX + 'Serie A', SB = PFX + 'Serie B', SC = PFX + 'Serie C';
  const SDATA = [['SA1', 950, 5, SA], ['SB1', 450, 300, SB], ['SA2', 800, 50, SA], ['SB2', 120, 2000, SB], ['SC1', 300, 90, SC], ['SB3', 650, 700, SB], ['SN', 100, 5000, '']];
  for (const [n, k, r, ser] of SDATA) await addChar({ name: PFX + n, kakera: String(k), rank: String(r), series: ser });
  const fxRaw0 = localStorage.getItem('mudae-fx');
  const where0 = (document.querySelector('#fxWhere .active') || {}).dataset?.fxw || 'both';
  const sw0 = { shine: $('fxShine').checked, rank: $('fxRank').checked };
  const setWhere = async w => { $('settingsBtn').click(); await sleep(30); document.querySelector(`#fxWhere [data-fxw="${w}"]`).click(); await sleep(30); $('settingsCloseBtn').click(); await sleep(30); };
  const setSw = async (id, on) => { if ($(id).checked !== on) { $('settingsBtn').click(); await sleep(30); $(id).click(); await sleep(30); $('settingsCloseBtn').click(); await sleep(30); } };
  const miniOf = (sel, name) => [...document.querySelectorAll(sel + ' .item')].find(c => {
    const nameEl = c.querySelector('.item-name');
    return (nameEl?.title || nameEl?.textContent.trim()) === name;
  });
  const auraOn = c => { const a = cs(c, '::before'); return a.display !== 'none' && (a.animationName || '').includes('kbreathe'); };
  const rankOn = c => { const b = c.querySelector('.badge.rank'); return cs(b).animationName !== 'none' && cs(b, '::after').display !== 'none'; };
  await safe('Efectos en listas', 'configuración', async () => {
    check('Efectos en listas', 'existe el selector «dónde mostrar»', document.querySelectorAll('#fxWhere [data-fxw]').length === 5);
    await tab('lists');
    $('newListName').value = PFX + 'Efectos'; $('newListBtn').click(); await sleep(40);
    const sec = [...document.querySelectorAll('#listsBox .lcard')].find(x => x.querySelector('h3').textContent.includes(PFX + 'Efectos'));
    if (!sec) return check('Efectos en listas', 'crear lista de prueba', false, 'no se creó');
    $('targetList').value = sec.dataset.list;
    for (const n of ['SA1', 'SA2', 'SB1']) { const c = byName(PFX + n) || miniOf('#poolGrid', PFX + n); const id = c && c.dataset.id; const b = id && document.querySelector(`#poolGrid [data-act="add"][data-id="${id}"]`); if (b) { b.click(); await sleep(15); } }
    await tab('main');
    if (reduce) return skipT('Efectos en listas', 'animaciones', 'movimiento reducido activado');
    await setSw('fxShine', true); await setSw('fxRank', true);
    const exp = { both: [true, true, true], main: [true, false, false], lists: [false, true, false], wishlist: [false, false, true], none: [false, false, false] };
    for (const w of ['both', 'main', 'lists', 'wishlist', 'none']) {
      await setWhere(w);
      check('Efectos en listas', `«${w}»: Deseados ${exp[w][2] ? 'con' : 'sin'} efectos`, !document.body.classList.contains('fx-off-wishlist') === exp[w][2]);
      await tab('main'); const m = byName(PFX + 'SA1'); await reveal(m);
      const mainOn = !!m && auraOn(m) && rankOn(m) && cs(m.querySelector('.sparks')).display !== 'none';
      await tab('lists');
      const pool = miniOf('#poolGrid', PFX + 'SA1'), zone = miniOf('.dropzone', PFX + 'SA1');
      if (pool) await reveal(pool); // el panel solo anima lo que se ve
      const poolOn = !!pool && auraOn(pool) && rankOn(pool) && cs(pool.querySelector('.sparks')).display !== 'none';
      if (zone) await reveal(zone);
      const zoneOn = !!zone && auraOn(zone) && rankOn(zone) && cs(zone.querySelector('.sparks')).display !== 'none';
      check('Efectos en listas', `«${w}»: Principal ${exp[w][0] ? 'con' : 'sin'} efectos`, mainOn === exp[w][0], `mainOn=${mainOn}`);
      check('Efectos en listas', `«${w}»: panel Personajes ${exp[w][1] ? 'con' : 'sin'} efectos`, poolOn === exp[w][1], `poolOn=${poolOn}`);
      check('Efectos en listas', `«${w}»: listas ${exp[w][1] ? 'con' : 'sin'} efectos`, zoneOn === exp[w][1], `zoneOn=${zoneOn}`);
      check('Efectos en listas', `«${w}»: se guarda la preferencia`, (JSON.parse(localStorage.getItem('mudae-fx') || '{}')).where === w, localStorage.getItem('mudae-fx'));
      await tab('main');
    }
    await setWhere('both'); await tab('lists');
    const z8 = miniOf('.dropzone', PFX + 'SA2'), z9 = miniOf('.dropzone', PFX + 'SA1');
    if (z8 && z9) {
      check('Efectos en listas', 'Topacio en lista: solo estrellas (3, versión ligera)', z8.querySelectorAll('.sparks i.star').length === 3 && z8.querySelectorAll('.sparks i:not(.star)').length === 0);
      check('Efectos en listas', 'Rubí en lista: solo partículas que suben (8, versión ligera)', z9.querySelectorAll('.sparks i:not(.star)').length === 8 && z9.querySelectorAll('.sparks i.star').length === 0);
      check('Efectos en listas', 'Mítico en lista: chispas en la insignia', z9.querySelectorAll('.badge.rank .rs').length >= 10);
    }
    // seleccionada: sin efectos
    if (z9) { z9.click(); await sleep(30); const zz = miniOf('.dropzone', PFX + 'SA1'); check('Efectos en listas', 'tarjeta seleccionada sin aura', !!zz && cs(zz, '::before').display === 'none'); zz && zz.click(); await sleep(20); }
    await tab('main');
  });
  // restaurar la configuración del usuario
  await safe('Efectos en listas', 'restaurar configuración', async () => {
    await setWhere(where0); await setSw('fxShine', sw0.shine); await setSw('fxRank', sw0.rank);
    if (fxRaw0 === null) localStorage.removeItem('mudae-fx'); else localStorage.setItem('mudae-fx', fxRaw0);
    check('Efectos en listas', 'configuración restaurada', true);
  });

  // ================= 12. ORDENAR POR SERIE =================
  const mine = () => cards().map(c => c.querySelector('.item-name').title).filter(n => n.startsWith(PFX + 'S') && /^🧪TEST S[ABCN]\d?$/.test(n));
  const undoBtn = () => $('undoBtn') || [...document.querySelectorAll('button')].find(b => /Deshacer/.test(b.textContent));
  const sortCheck = async (val, expectSeries) => {
    const before = cards().map(c => c.querySelector('.item-name').title);
    const pre = mine();
    $('sortSelect').value = val; $('sortSelect').dispatchEvent(new Event('change', { bubbles: true })); await sleep(60);
    const got = mine();
    const seriesOf = n => (SDATA.find(d => PFX + d[0] === n) || [])[3] || '';
    const order = [...new Set(got.map(seriesOf))];
    check('Orden por serie', `${val}: orden de series`, JSON.stringify(order) === JSON.stringify(expectSeries), order.join(' | '));
    const stable = SDATA.every(([n, , , ser]) => { const f = x => x.filter(y => seriesOf(y) === ser); return JSON.stringify(f(got)) === JSON.stringify(f(pre)); });
    check('Orden por serie', `${val}: dentro de cada serie se conserva el orden`, stable, got.join(','));
    check('Orden por serie', `${val}: sin serie al final`, seriesOf(got[got.length - 1]) === '', got.join(','));
    // restaurar tu orden real con «Deshacer»
    if (cards().map(c => c.querySelector('.item-name').title).join('\u0001') !== before.join('\u0001')) { const u = undoBtn(); if (u) { u.click(); await sleep(60); } }
    check('Orden por serie', `${val}: tu orden se restaura`, cards().map(c => c.querySelector('.item-name').title).join('\u0001') === before.join('\u0001'));
  };
  await safe('Orden por serie', 'opciones', async () => {
    const vals = [...$('sortSelect').options].map(o => o.value);
    check('Orden por serie', 'el menú tiene las 4 opciones de serie', ['series-az', 'series-za', 'series-desc', 'series-asc'].every(v => vals.includes(v)), vals.join(','));
    await sortCheck('series-az', [SA, SB, SC, '']);
    await sortCheck('series-za', [SC, SB, SA, '']);
    await sortCheck('series-desc', [SB, SA, SC, '']);
    await sortCheck('series-asc', [SC, SA, SB, '']);
    $('sortSelect').value = 'manual';
  });

  // ================= 13. BOLSILLO =================
  await safe('Bolsillo', 'estado vacío y tarjetas', async () => {
    await tab('main');
    const c = await addChar({ name: PFX + 'Pocket' });
    if (!c) return check('Bolsillo', 'crear tarjeta de prueba', false, 'no se creó');
    c.click(); await sleep(20);
    $('pocketAddSelBtn').click(); await sleep(30);
    const grid = $('pocketGrid');
    const strayText = [...grid.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
    check('Bolsillo', 'oculta instrucción al tener tarjetas', !grid.querySelector('.pocket-empty') && !strayText);
    check('Bolsillo', 'muestra la tarjeta añadida', grid.querySelectorAll('.pocket-card').length === 1);
    $('pocketClearBtn').click(); await sleep(30);
    check('Bolsillo', 'restaura instrucción al vaciarse', !!grid.querySelector('.pocket-empty') && grid.querySelectorAll('.pocket-card').length === 0);
  });

  // ================= 14. AGRUPAR SERIES =================
  const dragCard = async (from, to) => {
    const dt = new DataTransfer();
    from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await sleep(20);
    const rect = to.getBoundingClientRect();
    const point = { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
    to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, ...point }));
    await sleep(30);
    to.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, ...point }));
    from.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await sleep(80);
  };
  const gcards = () => [...document.querySelectorAll('#list .item.group')];
  const gOf = ser => gcards().find(c => (c.querySelector('.item-name').title || '') === ser);
  await safe('Agrupar series', 'agrupar, mover y abrir', async () => {
    const btn = $('groupBtn');
    check('Agrupar series', 'existe el botón', !!btn);
    if (!btn) return;
    const orderBefore = cards().map(c => c.querySelector('.item-name').title);
    btn.click(); await sleep(80);
    const a = gOf(SA), b = gOf(SB);
    check('Agrupar series', 'el botón cambia a «Abrir series»', /Abrir/.test(btn.textContent) && btn.classList.contains('on'), btn.textContent);
    check('Agrupar series', 'una tarjeta por serie con el número de personajes', !!a && !!b && a.dataset.n === '2' && b.dataset.n === '3', `${a && a.dataset.n} / ${b && b.dataset.n}`);
    const c1 = gOf(SC), ns = gOf('Sin serie');
    check('Agrupar series', 'la serie de 1 personaje también tiene su tarjeta', !!c1 && c1.dataset.n === '1', c1 && c1.dataset.n);
    check('Agrupar series', 'los personajes sin serie van juntos en «Sin serie»', !!ns && Number(ns.dataset.n) >= 1, ns && ns.dataset.n);
    check('Agrupar series', 'todas las tarjetas tienen el mismo diseño (ninguna suelta)', cards().length > 0 && cards().every(c => c.classList.contains('group')), cards().filter(c => !c.classList.contains('group')).length + ' sueltas');
    check('Agrupar series', 'ya no se ven sueltos los personajes agrupados', !byName(PFX + 'SA1') && !byName(PFX + 'SB1') && !byName(PFX + 'SC1') && !byName(PFX + 'SN'));
    check('Agrupar series', 'el nombre de la serie se ve en la tarjeta', /Serie A/.test(a.querySelector('.item-name').textContent) && /personaje/.test(a.querySelector('.item-name').textContent));
    { const m = /(\d+)\s+de\s+(\d+)/.exec($('tierSum').textContent.replace(/\s+/g, ' '));
      if (cards().some(c => c.hidden)) skipT('Agrupar series', 'el resumen cuenta personajes, no tarjetas', 'hay filtros activos');
      else check('Agrupar series', 'el resumen cuenta personajes, no tarjetas', !!m && m[1] === m[2], $('tierSum').textContent); }
    // seleccionar con un clic
    a.click(); await sleep(30);
    check('Agrupar series', 'clic en la tarjeta de serie selecciona a sus personajes', gOf(SA).classList.contains('selected') && $('selCount').textContent.trim() === '2', $('selCount').textContent);
    gOf(SA).click(); await sleep(30);
    check('Agrupar series', 'segundo clic los deselecciona', !gOf(SA).classList.contains('selected'));
    // abrir sin mover: vuelve exactamente a donde estaban
    btn.click(); await sleep(80);
    check('Agrupar series', 'abrir sin mover no cambia el orden', cards().map(c => c.querySelector('.item-name').title).join('\u0001') === orderBefore.join('\u0001'));
    // agrupar, mover la serie A después de la B y abrir
    btn.click(); await sleep(80);
    const posA = gcards().indexOf(gOf(SA)), posB = gcards().indexOf(gOf(SB));
    const from = posA < posB ? gOf(SA) : gOf(SB), to = posA < posB ? gOf(SB) : gOf(SA);
    const firstSer = posA < posB ? SA : SB, secondSer = posA < posB ? SB : SA;
    await dragCard(from, to);
    const nowG = gcards().map(c => c.querySelector('.item-name').title).filter(t => t === SA || t === SB);
    check('Agrupar series', 'la tarjeta de serie se puede mover', nowG[0] === secondSer && nowG[1] === firstSer, nowG.join(' | '));
    btn.click(); await sleep(80);
    const seriesOf = n => (SDATA.find(d => PFX + d[0] === n) || [])[3] || '';
    const seq = cards().map(c => c.querySelector('.item-name').title).filter(n => /^🧪TEST S[AB]\d$/.test(n)).map(seriesOf);
    check('Agrupar series', 'al abrir, los personajes quedan en la nueva posición de su tarjeta', seq.join('|') === [...Array(seq.filter(x => x === secondSer).length).fill(secondSer), ...Array(seq.filter(x => x === firstSer).length).fill(firstSer)].join('|'), seq.join('|'));
    check('Agrupar series', 'el botón vuelve a «Agrupar series»', /Agrupar/.test(btn.textContent) && !btn.classList.contains('on'));
    // restaurar tu orden real
    let u = undoBtn(); if (u) { u.click(); await sleep(60); }
    check('Agrupar series', 'tu orden se restaura con Deshacer', cards().map(c => c.querySelector('.item-name').title).join('\u0001') === orderBefore.join('\u0001'));
        // ordenar con las series agrupadas (kakera) y abrir: los personajes siguen el orden de sus tarjetas
    btn.click(); await sleep(80);
    const sortG = async (val) => { $('sortSelect').value = val; $('sortSelect').dispatchEvent(new Event('change', { bubbles: true })); await sleep(80); };
    const seriesOf2 = n => (SDATA.find(d => PFX + d[0] === n) || [])[3] || '';
    const mineSeq = () => cards().map(c => c.querySelector('.item-name').title).filter(n => /^🧪TEST S[ABC]\d$/.test(n));
    for (const [val, expSeries, expInner] of [
      ['kakera-desc', [SA, SB, SC], ['SA1', 'SA2', 'SB3', 'SB1', 'SB2', 'SC1']],
      ['kakera-asc', [SC, SB, SA], ['SC1', 'SB2', 'SB1', 'SB3', 'SA2', 'SA1']]
    ]) {
      await sortG(val);
      const gOrder = gcards().map(c => c.querySelector('.item-name').title).filter(t => [SA, SB, SC].includes(t));
      check('Agrupar series', `${val} agrupado: las tarjetas se ordenan por kakera total`, JSON.stringify(gOrder) === JSON.stringify(expSeries), gOrder.join(' | '));
      btn.click(); await sleep(80);
      const seq = mineSeq().map(n => n.replace(PFX, ''));
      check('Agrupar series', `${val}: al abrir, los personajes ya están en su posición sin mover nada`, JSON.stringify(seq) === JSON.stringify(expInner), seq.join(','));
      const ser = mineSeq().map(seriesOf2), contiguous = [...new Set(ser)].every(x => ser.indexOf(x) === ser.lastIndexOf(x) - (ser.filter(y => y === x).length - 1));
      check('Agrupar series', `${val}: cada serie queda junta`, contiguous, ser.join('|'));
      u = undoBtn(); if (u) { u.click(); await sleep(60); }
      btn.click(); await sleep(80);
    }
    btn.click(); await sleep(80); // vuelve a la vista normal
    u = undoBtn(); if (cards().map(c => c.querySelector('.item-name').title).join('\u0001') !== orderBefore.join('\u0001') && u) { u.click(); await sleep(60); }
    check('Agrupar series', 'tu orden se restaura (3)', cards().map(c => c.querySelector('.item-name').title).join('\u0001') === orderBefore.join('\u0001'));
    // mover en conjunto a los que no tienen serie
    btn.click(); await sleep(80);
    const all = gcards(), nsc = gOf('Sin serie'), nsLast = all[all.length - 1] === nsc;
    await dragCard(nsc, nsLast ? all[0] : all[all.length - 1]); // al final, o al inicio si ya estaba al final
    await sleep(350);
    btn.click(); await sleep(80);
    const stateNames = JSON.parse(window.__mudaeState.snapshot()).items.map(item => item.text);
    const iN = stateNames.indexOf(PFX + 'SN');
    const others = ['SA1', 'SA2', 'SB1', 'SB2', 'SB3', 'SC1'].map(n => stateNames.indexOf(PFX + n));
    check('Agrupar series', 'los personajes sin serie se mueven en conjunto', iN >= 0 && (nsLast ? others.every(i => iN < i) : others.every(i => iN > i)), `SN=${iN} otros=${others.join(',')}`);
    u = undoBtn(); if (u) { u.click(); await sleep(60); }
    check('Agrupar series', 'tu orden se restaura (2)', cards().map(c => c.querySelector('.item-name').title).join('\u0001') === orderBefore.join('\u0001'));
  });
  if ($('groupBtn') && $('groupBtn').classList.contains('on')) { $('groupBtn').click(); await sleep(60); }

  // ================= LIMPIEZA Y RESULTADO =================
  if (!keep) await cleanup();
  window.confirm = origConfirm; window.prompt = origPrompt;
  try { delete navigator.clipboard; if (clipDesc) Object.defineProperty(Navigator.prototype, 'clipboard', clipDesc); } catch (e) {}
  console.table(rows.filter(r => r.estado !== 'OK'));
  const msg = `✅ ${ok} correctas   ❌ ${fail} con fallas   ⏭️ ${skip} omitidas   (total ${rows.length})`;
  console.log('%c' + msg, `font-weight:bold;font-size:14px;color:${fail ? '#ff6b5c' : '#5fe3a1'}`);
  if (!fail) console.log('Todo en orden 🎉');
  if (keep) console.log('%c📌 Se conservaron los personajes y listas de prueba (prefijo «🧪TEST »). Míralos en Principal y en la pestaña Listas («Demo brillos» y «Demo rank»). Para borrarlos: await mudaeLimpiarPruebas()', 'color:#ffcb5c;font-weight:bold');
  window.__mudaeTests = { ok, fail, skip, rows };
  return window.__mudaeTests;
};
