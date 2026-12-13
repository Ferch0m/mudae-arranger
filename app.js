// Funciones globales útiles
function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 2500);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast(`Copiado al portapapeles`);
  } catch {
    const area = document.createElement('textarea');
    area.value = text; document.body.appendChild(area); area.select();
    document.execCommand('copy'); area.remove();
    toast(`Copiado al portapapeles`);
  }
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-copy-text]');
  if (button) copyText(button.dataset.copyText);
});
document.addEventListener('error', event => {
  const image = event.target;
  if (!(image instanceof HTMLImageElement)) return;
  const fallback = image.dataset.imageFallback;
  if (fallback === 'visibility') image.classList.add('image-fallback-hidden');
  else {
    image.hidden = true;
    if (fallback === 'placeholder' && image.nextElementSibling) image.nextElementSibling.hidden = false;
  }
}, true);

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[ch]));
}

(() => {
  const STORAGE_KEY = 'mudaeArranger.v3';
  const PROFILES_META_KEY = 'mudaeArranger.profiles.v1';
  let profilesMeta = { activeId: 'default', profiles: [{ id: 'default', name: 'Principal' }] };
  try {
    const pm = JSON.parse(localStorage.getItem(PROFILES_META_KEY) || 'null');
    if (pm && Array.isArray(pm.profiles) && pm.profiles.length) profilesMeta = pm;
  } catch (e) {}
  if (!profilesMeta.profiles.some(p => p.id === profilesMeta.activeId)) profilesMeta.activeId = profilesMeta.profiles[0].id;
  const profileStorageKey = id => id === 'default' ? STORAGE_KEY : 'mudaeArranger.profile.' + id;
  function saveProfilesMeta() { try { localStorage.setItem(PROFILES_META_KEY, JSON.stringify(profilesMeta)); } catch (e) {} }

  let items = [];
  let customTags = [];
  let nextId = 1;
  let draggedIds = [];
  let hoverTimer = null;
  let hoverTargetId = null;
  let lists = [];
  let nextListId = 1;
  let wishlist = [];
  let nextWishId = 1;
  let wishOnlyStarwish = false;
  let pocket = [];
  let pocketDragIds = [];
  let droppedInPocket = false;
  let lastDragEnd = 0;
  let activeTab = 'main';
  let searchFilterMode = false;
  let undoStack = [];
  let redoStack = [];
  let restoringSnap = false;
  let lastSnap = null;
  let spotId = null;

  const list = document.getElementById('list');
  const mobileCardActions = window.matchMedia('(max-width:700px)');
  document.addEventListener('click', event => {
    if (!mobileCardActions.matches || !(event.target instanceof Element)) return;
    const target = event.target;
    const card = target.closest('.item, .pocket-card');
    const action = target.closest('.card-actions button, .pocket-rm');
    document.querySelectorAll('.mobile-actions-open').forEach(open => {
      if (open !== card || action) open.classList.remove('mobile-actions-open');
    });
    if (!card || action || !card.querySelector('.card-actions, .pocket-rm')) return;
    card.classList.toggle('mobile-actions-open');
  });
  const confirmDelete = msg => confirmInPage(msg, { title: 'Confirmar eliminación', saveText: '', discardText: 'Eliminar', cancelText: 'Cancelar' }).then(a => a === 'discard');
  const ask = msg => (typeof opts === 'undefined' || opts.confirm) ? confirmDelete(msg) : true;
  const appConfirmBackdrop = document.getElementById('appConfirmBackdrop');
  const appConfirmTitle = document.getElementById('appConfirmTitle');
  const appConfirmMessage = document.getElementById('appConfirmMessage');
  const appConfirmCancelBtn = document.getElementById('appConfirmCancelBtn');
  const appConfirmSaveBtn = document.getElementById('appConfirmSaveBtn');
  const appConfirmAcceptBtn = document.getElementById('appConfirmAcceptBtn');
  let appConfirmResolve = null;
  let appConfirmReturnFocus = null;
  function promptInPage(title, value = '') {
    const bd = document.createElement('div');
    bd.className = 'modal-backdrop app-confirm-backdrop open';
    bd.innerHTML = '<section class="modal app-confirm-modal" role="dialog" aria-modal="true"><h2></h2><label class="hint"></label><input type="text" autocomplete="off"><div class="modal-actions app-confirm-actions"><button class="btn" type="button" data-r="cancel">Cancelar</button><button class="btn primary" type="button" data-r="ok">Aceptar</button></div></section>';
    bd.querySelector('h2').textContent = title.startsWith('Serie') ? 'Asignar serie' : 'Cambiar nombre';
    bd.querySelector('label').textContent = title;
    const input = bd.querySelector('input');
    input.value = value;
    input.setAttribute('aria-label', title);
    const returnFocus = document.activeElement;
    document.body.appendChild(bd);
    input.focus(); input.select();
    return new Promise(resolve => {
      const done = ok => { bd.remove(); try { returnFocus && returnFocus.focus(); } catch (e) {} resolve(ok ? input.value : null); };
      // Escape y Enter se resuelven aquí y no llegan a la ventana que está detrás
      bd.addEventListener('keydown', e => {
        e.stopPropagation();
        if (e.key === 'Escape') done(false);
        else if (e.key === 'Enter') { e.preventDefault(); done(true); }
      });
      bd.addEventListener('click', e => {
        if (e.target === bd) return done(false);
        const r = e.target.closest('[data-r]');
        if (r) done(r.dataset.r === 'ok');
      });
    });
  }
  function finishAppConfirm(action) {
    if (!appConfirmResolve) return;
    const resolve = appConfirmResolve;
    const returnFocus = appConfirmReturnFocus;
    appConfirmResolve = null;
    appConfirmReturnFocus = null;
    appConfirmBackdrop.classList.remove('open');
    appConfirmBackdrop.setAttribute('aria-hidden', 'true');
    if (action === 'cancel' && returnFocus && returnFocus.isConnected) returnFocus.focus();
    resolve(action);
  }
  function confirmInPage(message, { title = 'Cambios sin guardar', saveText = 'Guardar cambios', discardText = 'Salir sin guardar', cancelText = 'Seguir editando' } = {}) {
    if (appConfirmResolve) return Promise.resolve('cancel');
    appConfirmTitle.textContent = title;
    appConfirmMessage.textContent = message;
    appConfirmCancelBtn.textContent = cancelText;
    appConfirmSaveBtn.textContent = saveText;
    appConfirmSaveBtn.hidden = !saveText;
    appConfirmAcceptBtn.textContent = discardText;
    appConfirmReturnFocus = document.activeElement;
    appConfirmBackdrop.classList.add('open');
    appConfirmBackdrop.setAttribute('aria-hidden', 'false');
    return new Promise(resolve => {
      appConfirmResolve = resolve;
      appConfirmCancelBtn.focus();
    });
  }
  appConfirmCancelBtn.addEventListener('click', () => finishAppConfirm('cancel'));
  appConfirmSaveBtn.addEventListener('click', () => finishAppConfirm('save'));
  appConfirmAcceptBtn.addEventListener('click', () => finishAppConfirm('discard'));
  appConfirmBackdrop.addEventListener('click', event => {
    if (event.target === appConfirmBackdrop) finishAppConfirm('cancel');
  });
  appConfirmBackdrop.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const focusables = [appConfirmCancelBtn, ...(appConfirmSaveBtn.hidden ? [] : [appConfirmSaveBtn]), appConfirmAcceptBtn];
    const index = focusables.indexOf(document.activeElement);
    if (event.shiftKey && index <= 0) { event.preventDefault(); focusables[focusables.length - 1].focus(); }
    else if (!event.shiftKey && index === focusables.length - 1) { event.preventDefault(); focusables[0].focus(); }
  });
  const fileInput = document.getElementById('fileInput');
  const projectInput = document.getElementById('projectInput');

  // Base de Datos local
  const DB_NAME = 'MudaeArrangerDB';
  const DB_STORE = 'estado';
  let dbPromise = null;
  let saveChain = Promise.resolve();

  function openDB() {
    if (!('indexedDB' in window)) return Promise.reject(new Error('IndexedDB no disponible'));
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains(DB_STORE)) request.result.createObjectStore(DB_STORE);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    }
    return dbPromise;
  }

  function getSavedState(key = profileStorageKey(profilesMeta.activeId)) {
    return openDB().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readonly');
      const request = tx.objectStore(DB_STORE).get(key);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    }));
  }

  function putSavedState(state, key = profileStorageKey(profilesMeta.activeId)) {
    return openDB().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).put(state, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    }));
  }

  function deleteSavedState(key) {
    try { localStorage.removeItem(key); } catch (e) {}
    return openDB().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    })).catch(() => {});
  }

  function currentState() {
    return {
      items: items.map(({ selected, ...r }) => ({ ...r, selected: false })),
      nextId, lists, nextListId,
      wishlist, nextWishId,
      pocket, customTags
    };
  }

  function saveItems({ skipUI = false, lightweightUI = false, updateExport = false } = {}) {
    const key = profileStorageKey(profilesMeta.activeId);
    const snapshot = currentState();
    saveChain = saveChain.then(() => putSavedState(snapshot, key)).catch(() => {
      try { localStorage.setItem(key, JSON.stringify(snapshot)); } catch (e) {}
    });
    if (!skipUI) {
      if (!lightweightUI || updateExport) updateExportPreview();
      updateSelectionUI();
      if (!lightweightUI && !document.getElementById('viewLists').hidden) renderLists();
      if (!lightweightUI && !document.getElementById('viewWishlist').hidden) renderWishlist();
      renderPocket();
    }
    pushUndo(snapshot, JSON.stringify(snapshot));
    if (!skipUI && !lightweightUI) { updateStats(); applyFilter(); }
    return saveChain;
  }

  function hydrateState(saved) {
    if (!saved || !Array.isArray(saved.items)) {
      items = []; nextId = 1; lists = []; nextListId = 1;
      wishlist = []; nextWishId = 1;
      pocket = [];
      customTags = [];
      return false;
    }
    items = saved.items.map((item, i) => ({
      id: Number(item.id) || i + 1,
      text: String(item.text ?? ''),
      image: String(item.image ?? ''),
      value: String(item.value ?? ''),
      kakera: String(item.kakera ?? ''),
      rank: String(item.rank ?? ''),
      series: String(item.series ?? ''),
      tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
      selected: false
    })).map(fixItem);
    nextId = Math.max(Number(saved.nextId) || 1, ...items.map(x => x.id + 1), 1);
    loadLists(saved);
    wishlist = Array.isArray(saved.wishlist) ? saved.wishlist.map((w, i) => ({
      id: Number(w.id) || i + 1,
      text: String(w.text ?? ''),
      image: String(w.image ?? ''),
      value: String(w.value ?? ''),
      kakera: String(w.kakera ?? ''),
      rank: String(w.rank ?? ''),
      series: String(w.series ?? ''),
      tags: Array.isArray(w.tags) ? w.tags.map(String) : [],
      starwish: !!w.starwish
    })).map(fixItem) : [];
    nextWishId = Math.max(Number(saved.nextWishId) || 1, ...wishlist.map(x => x.id + 1), 1);
    pocket = Array.isArray(saved.pocket) ? saved.pocket.map(Number).filter(id => items.some(i => i.id === id)) : [];
    customTags = normalizeTagNames(saved.customTags || []);
    syncCustomTagsWithAssignments();
    return name;
  }

  async function loadSavedState(key = profileStorageKey(profilesMeta.activeId)) {
    let saved = null;
    try { saved = await getSavedState(key); } catch (e) {}
    if (!saved) {
      try { saved = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) {}
    }
    return hydrateState(saved);
  }

  function loadLists(saved) {
    lists = Array.isArray(saved.lists) ? saved.lists.map((l, i) => ({
      id: Number(l.id) || i + 1, name: String(l.name || 'Lista'), members: (l.members || []).map(Number),
      sort: ['az', 'za', 'kakera-desc', 'kakera-asc', 'rank-asc', 'rank-desc', 'series-az'].includes(l.sort) ? l.sort : 'manual'
    })) : [];
    nextListId = Math.max(Number(saved.nextListId) || 1, ...lists.map(l => l.id + 1), 1);
  }
  function getList(id) { return lists.find(l => l.id === Number(id)); }

  let itemIndexSource = null;
  let itemIndex = new Map();
  function getItem(id) {
    if (itemIndexSource !== items || itemIndex.size !== items.length) {
      itemIndex = new Map();
      items.forEach(item => { if (!itemIndex.has(item.id)) itemIndex.set(item.id, item); });
      itemIndexSource = items;
    }
    return itemIndex.get(Number(id));
  }

  // Números con separador de miles: 1.000, 1,000, 1 000 -> "1000"
  const digitsOnly = v => String(v ?? '').replace(/\D/g, '');
  const fmtNum = v => { const d = digitsOnly(v); return d ? Number(d).toLocaleString('en-US') : ''; };
  // Comparación solo por nombre: sin mayúsculas, espacios dobles ni caracteres invisibles
  const normName = t => String(t ?? '').normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  function normalizeTagNames(tags) {
    const seen = new Set();
    return (Array.isArray(tags) ? tags : []).map(rawTag => String(rawTag).replace(/\s+/g, ' ').trim()).filter(name => {
      const key = normName(name);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  function syncCustomTagsWithAssignments() {
    customTags = normalizeTagNames([
      ...customTags,
      ...items.flatMap(item => item.tags || []),
      ...wishlist.flatMap(item => item.tags || [])
    ]);
  }

  // PARSER DE LÍNEAS: soporta rank, kakera con separador de miles, imagen y serie
  //   #1,072 - Nombre 1,268 ka - https://...      ($mmsii-kr)
  //   Nombre 1.268 ka - https://...               ($mmsii-k)
  //   Nombre - Serie 1,268 ka                     ($mmsa+-k)
  //   #1,072 - Nombre - Serie 1,268 ka            ($mmsa+-kr)
  // Limpia lo que añade Mudae al copiar (sobre todo en celular):
  //   **#122** - Nombre **82** ka   |   \#122   |   82 :kakera:   |   <:kakera:4698358>   |   <https://...>
  function cleanImportText(raw) {
    return String(raw ?? '')
      .replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
      .replace(/<a?:kakera:\d*>/gi, ' ka ')            // emoji personalizado en bruto
      .replace(/:kakera:/gi, ' ka ')                     // emoji copiado como texto
      .replace(/\\([*_#~`>\[\]()<-])/g, '$1')           // escapes de markdown: \# \* \_
      .replace(/\*+/g, '')                               // negritas ** (también sueltas)
      .replace(/<(https?:\/\/[^>\s]+)>/g, '$1')          // enlaces entre < >
      .replace(/\s+/g, ' ')
      .trim();
  }
  const SERIES_HEAD_RE = /^(.+?)\s+[-–—]\s+\d[\d.,]*\s*\/\s*\d[\d.,]*$/;

  function parseImportLine(line, currentSeries = '') {
    let text = cleanImportText(line);
    if (!text) return null;
    let image = '', kakera = '', rank = '', series = currentSeries || '', starwish = false;

    const urlMatch = text.match(/\s*[-–—]?\s*(https?:\/\/\S+)\s*$/);
    if (urlMatch) {
        image = urlMatch[1];
        text = text.slice(0, urlMatch.index).trim();
    }

    const kaMatch = text.match(/\s+(\d[\d.,\u00a0\u202f]*)\s*ka\s*$/i);
    if (kaMatch) {
        kakera = digitsOnly(kaMatch[1]);
        text = text.slice(0, kaMatch.index).trim();
    }

    // Rank: "#122 - Nombre", "#1,072: Nombre" o "#122 Nombre"
    const rankMatch = text.match(/^#\s*(\d[\d.,\u00a0\u202f]*)\s*(?:[-–—:]\s*|\s+(?=\S))/);
    if (rankMatch) {
        rank = fmtNum(rankMatch[1]);
        text = text.slice(rankMatch[0].length).trim();
    }

    // Starwish marker (⭐ / 🌟 / :star:) al final del nombre en $wlsii-a-kr
    const swMatch = text.match(/\s*(?:⭐|🌟|:star:|★)\s*$/i);
    if (swMatch) {
        starwish = true;
        text = text.slice(0, swMatch.index).trim();
    }

    // Serie inline ("Nombre - Serie") solo cuando no viene ya de un encabezado de serie ($mmsii-a-kr / $wlsii-a-kr)
    if (!currentSeries) {
      const serMatch = text.match(/^(.+?)\s+[-–—]\s+(.+)$/);
      if (serMatch) {
          text = serMatch[1].trim();
          series = serMatch[2].trim();
      }
    }

    if (!text) return null;
    return { text, image, kakera, rank, series, starwish, value: '', selected: false };
  }

  // Parsea bloques completos de $mmsii-a-kr, $wlsii-a-kr, $sm, $w o listas clásicas
  function parseImportBlock(rawText) {
    const trimmed = String(rawText || '').trim();
    if (!trimmed) return [];
    if (/^\$sm\s+/i.test(trimmed)) {
      const blocks = trimmed.split(/^\s*\$sm\s+/im).map(b => b.trim()).filter(Boolean).reverse();
      return blocks.flatMap(b => b.split(/\s+\$/)).map(n => parseImportLine(n)).filter(Boolean);
    }
    if (/^\$(?:wish|w)\s+/i.test(trimmed)) {
      const blocks = trimmed.split(/^\s*\$(?:wish|w)\s+/im).map(b => b.trim()).filter(Boolean);
      return blocks.flatMap(b => b.split(/\s+\$/)).map(n => parseImportLine(n)).filter(Boolean);
    }

    const rawLines = trimmed.split(/\r?\n/);
    // Si hay "Total value:" antes de los personajes, ignorar el título/nombre de usuario que viene arriba (incluso multilínea)
    let startIdx = 0;
    for (let i = 0; i < Math.min(rawLines.length, 20); i++) {
      const cl = cleanImportText(rawLines[i]).replace(/[_`>]/g, '').trim();
      if (!cl) continue;
      if (/^#\s*\d/.test(cl) || /https?:\/\//.test(cl) || SERIES_HEAD_RE.test(cl)) break;
      if (/^(total\s*value|valor\s*total)\s*:/i.test(cl)) { startIdx = i + 1; break; }
    }

    const out = [];
    let currentSeries = '';
    for (let i = startIdx; i < rawLines.length; i++) {
      const cl = cleanImportText(rawLines[i]);
      if (!cl || isHeaderLine(rawLines[i])) continue;
      // Encabezado de serie en $mmsii-a-kr / $wlsii-a-kr: "Adventure Time - 3/80" o "🤔 - 10/87"
      if (!/^#/.test(cl) && !/https?:\/\//.test(cl) && !/\bka\s*$/i.test(cl)) {
        const sm = cl.match(SERIES_HEAD_RE);
        if (sm) { currentSeries = sm[1].trim(); continue; }
      }
      const p = parseImportLine(rawLines[i], currentSeries);
      if (p) out.push(p);
    }
    return out;
  }

  // Corrige personajes guardados con el error anterior ("Nombre 1,052 ka" dentro del nombre)
  function fixItem(it) {
    const m = String(it.text).match(/^(.*\S)\s+(\d[\d.,]*)\s*ka$/i);
    if (m) { it.text = m[1].trim(); if (!it.kakera) it.kakera = digitsOnly(m[2]); }
    it.kakera = digitsOnly(it.kakera);
    return it;
  }

  // --- AGRUPAR POR SERIE (vista) ---
  // items sigue siendo la lista real; la vista agrupada solo junta en una tarjeta a los personajes de
  // una misma serie (también los que no tienen serie y las series de un solo personaje).
  // Al mover una tarjeta de serie, sus personajes se reubican juntos.
  let groupMode = false;
  const groupMap = new Map();
  let groupOrderAtStart = '';
  function buildSlots() {
    const slots = [], byKey = new Map();
    const pocketIds = new Set(pocket);
    items.forEach(i => {
      if (pocketIds.has(i.id)) return;
      const k = serKey(i);
      let g = byKey.get(k);
      if (!g) { g = { group: true, key: k, name: (i.series || '').trim() || 'Sin serie', members: [], id: -(byKey.size + 1) }; byKey.set(k, g); slots.push(g); groupMap.set(g.id, g); }
      g.members.push(i);
    });
    return slots;
  }
  function groupCardHTML(g) {
    const imgs = g.members.filter(m => m.image).slice(0, 4);
    const cover = imgs.length
      ? `<div class="gcover n${imgs.length}">${imgs.map(m => `<img referrerpolicy="no-referrer" src="${escapeHTML(m.image)}" loading="lazy" decoding="async" data-image-fallback="visibility">`).join('')}</div>`
      : `<div class="image-placeholder">Sin imagen</div>`;
    const ka = g.members.reduce((a, m) => a + num(m.kakera), 0);
    const all = g.members.every(m => m.selected);
    return `
      <article class="item group ${all ? 'selected' : ''}" draggable="true" data-id="${g.id}" data-gkey="${escapeHTML(g.key)}" data-n="${g.members.length}">
        <div class="image-wrap">
          ${cover}
          <div class="badges">
            <span class="badge gcount" title="Personajes en esta serie">${g.members.length}</span>
            ${ka ? `<span class="badge kakera" title="Kakera total de la serie"><i class="ic ic-gem" aria-hidden="true"></i> ${escapeHTML(fmtNum(ka))}</span>` : ''}
          </div>
          <div class="item-name" title="${escapeHTML(g.name)}">${escapeHTML(g.name)}<span class="ser">${g.members.length} ${g.members.length === 1 ? 'personaje' : 'personajes'}</span></div>
        </div>
      </article>`;
  }
  function itemTagsHTML(item) {
    const tags = Array.isArray(item.tags) ? item.tags.filter(Boolean) : [];
    return tags.length ? `<div class="item-tags">${tags.map(t => `<span class="item-tag" title="${escapeHTML(t)}">${escapeHTML(t)}</span>`).join('')}</div>` : '';
  }
  function itemCardHTML(item) {
    return `

      <article class="item io-off ${item.selected ? 'selected' : ''} ${tierOf(item)} rk-${rankTier(item)}" draggable="true" data-id="${item.id}">
        <div class="image-wrap">
          ${item.image
            ? `<img referrerpolicy="no-referrer" src="${escapeHTML(item.image)}" loading="lazy" decoding="async" data-image-fallback="placeholder">
               <div class="image-placeholder" hidden>Imagen rota</div>`
            : `<div class="image-placeholder">Sin imagen</div>`}
          <div class="badges">
            ${item.rank ? `<span class="badge rank" title="${escapeHTML(rankTitle(item))}">#${escapeHTML(item.rank)}${rankSparks(item)}</span>` : ''}
            ${item.kakera ? `<span class="badge kakera"><i class="ic ic-gem" aria-hidden="true"></i> ${escapeHTML(fmtNum(item.kakera))}</span>` : ''}
          </div>
          <div class="card-actions">
            <button class="card-btn" data-action="copy-changeimg" data-id="${item.id}" title="Copiar comando $changeimg individual"><i class="ic ic-photo-swap" aria-hidden="true"></i></button>
            <button class="card-btn" data-action="open-edit" data-id="${item.id}" title="Editar"><i class="ic ic-edit" aria-hidden="true"></i></button>
          </div>
          <div class="item-name" title="${escapeHTML(item.text)}"><span class="nm">${escapeHTML(item.text) || 'Sin nombre'}</span>${item.series ? `<span class="ser" title="${escapeHTML(item.series)}">${escapeHTML(item.series)}</span>` : ''}</div>
          ${itemTagsHTML(item)}
        </div>
        ${sparksHTML(item)}
      </article>`;
  }
  function mainCardRenderKey(item) {
    return JSON.stringify([item.text, item.image, item.kakera, item.rank, item.series, item.tags, !!item.selected, tierOf(item), rankTier(item)]);
  }
  function makeMainCard(item) {
    const template = document.createElement('template');
    template.innerHTML = itemCardHTML(item).trim();
    const card = template.content.firstElementChild;
    card.dataset.renderKey = mainCardRenderKey(item);
    return card;
  }
  function unwatchMain(card) {
    if (mainIO) mainIO.unobserve(card);
    mainObserved.delete(card);
    mainVisible.delete(card);
  }
  function syncMainCards(mainItems) {
    list.querySelector('.empty')?.remove();
    const existing = new Map([...list.children]
      .filter(card => card.matches('.item[data-id]'))
      .map(card => [Number(card.dataset.id), card]));
    const wanted = new Set(mainItems.map(item => item.id));
    existing.forEach((card, id) => {
      if (!wanted.has(id)) {
        unwatchMain(card);
        card.remove();
        existing.delete(id);
      }
    });

    const added = [];
    for (const item of mainItems) {
      let card = existing.get(item.id);
      if (!card || card.dataset.renderKey !== mainCardRenderKey(item)) {
        const fresh = makeMainCard(item);
        if (card) {
          unwatchMain(card);
          card.replaceWith(fresh);
        }
        added.push(fresh);
        card = fresh;
        existing.set(item.id, card);
      }
    }

    let cursor = list.firstElementChild;
    for (const item of mainItems) {
      const card = existing.get(item.id);
      if (cursor === card) cursor = cursor.nextElementSibling;
      else list.insertBefore(card, cursor);
    }
    return added;
  }
  function showMainEmpty(message) {
    list.querySelectorAll('.item').forEach(unwatchMain);
    list.innerHTML = `<div class="empty"><strong>${message}</strong>${items.length ? 'Arrástralos aquí o vacíalo para devolverlos a Principal.' : 'Importa la lista de Mudae para empezar.'}</div>`;
  }
  function syncGroupBtn() {
    const b = document.getElementById('groupBtn');
    b.classList.toggle('on', groupMode); b.setAttribute('aria-pressed', String(groupMode));
    b.textContent = groupMode ? 'Abrir series' : 'Agrupar series';
  }
  document.getElementById('groupBtn').addEventListener('click', () => {
    if (!groupMode) {
      if (!items.length) return toast('No hay personajes para agrupar.');
      groupMode = true; syncGroupBtn(); render();
      const n = groupMap.size;
      toast(`${n} grupo${n > 1 ? 's' : ''} de serie. Muévelos como cualquier tarjeta y pulsa «Abrir series».`);
    } else {
      groupMode = false; syncGroupBtn(); render();
      toast('Series abiertas.');
    }
  });

  function render() {
    if (!items.length) {
      showMainEmpty('Tu lista está vacía');
      watchMain();
      saveItems();
      return;
    }
    const pocketIds = new Set(pocket);
    const mainItems = items.filter(i => !pocketIds.has(i.id));
    if (!mainItems.length) {
      showMainEmpty('Todos tus personajes están en el bolsillo');
      watchMain();
      saveItems();
      return;
    }

    computeCuts();
    if (groupMode) {
      groupMap.clear();
      list.innerHTML = buildSlots().map(sl => sl.group ? groupCardHTML(sl) : itemCardHTML(sl.item)).join('');
      watchMain();
    } else {
      const added = syncMainCards(mainItems);
      watchMain(added);
    }
    saveItems();
  }

  function renderPocketAware({ updateExport = false } = {}) {
    if (groupMode) { render(); return; }
    const pocketIds = new Set(pocket);
    const mainItems = items.filter(i => !pocketIds.has(i.id));
    if (!mainItems.length) {
      showMainEmpty(items.length ? 'Todos tus personajes están en el bolsillo' : 'Tu lista está vacía');
      watchMain();
      saveItems({ lightweightUI: true, updateExport });
      applyFilter([]);
      return;
    }
    list.querySelector('.empty')?.remove();
    const added = syncMainCards(mainItems);
    watchMain(added);
    saveItems({ lightweightUI: true, updateExport });
    applyFilter(added);
  }

  // Solo las tarjetas cercanas a la pantalla animan sus efectos y se dibujan (el resto queda en pausa).
  // Así el arrastre no depende de cuántas tarjetas tengas: con 154 solo trabajan ~las visibles.
  let mainIO = null;
  const mainVisible = new Set();
  const mainObserved = new Set();
  let compactCardOptimization = true;
  function syncCompactCardEffects() {
    const compactMain = Number($('sizeRange').value) <= (isMobSize() ? 2 : 120) && list.querySelectorAll('.item').length >= 150;
    const compactLists = items.length >= 150;
    const compact = compactCardOptimization && (compactMain || compactLists);
    document.body.classList.toggle('compact-card-effects', compact);
  }
  function watchMain(cardsToObserve = null) {
    const cards = cardsToObserve ? new Set(cardsToObserve) : new Set(list.querySelectorAll('.item'));
    if (!('IntersectionObserver' in window)) {
      mainVisible.clear();
      mainObserved.clear();
      list.querySelectorAll('.item').forEach(c => { c.classList.remove('io-off'); mainVisible.add(c); });
      syncCompactCardEffects();
      return;
    }
    if (!mainIO) mainIO = new IntersectionObserver(es => {
      for (const en of es) {
        const el = en.target;
        if (!mainObserved.has(el)) continue;
        el.classList.toggle('io-off', !en.isIntersecting);
        if (en.isIntersecting) mainVisible.add(el);
        else mainVisible.delete(el);
      }
    }, { rootMargin: '900px 0px' });
    if (!cardsToObserve) {
      for (const card of mainObserved) {
        if (cards.has(card)) continue;
        unwatchMain(card);
      }
    }
    for (const card of cards) {
      if (mainObserved.has(card)) continue;
      mainObserved.add(card);
      mainIO.observe(card);
    }
    syncCompactCardEffects();
  }

  // --- SELECCIÓN Y CLICS ---
  document.getElementById('selectAllCb').addEventListener('change', (e) => {
    const checked = e.target.checked;
    const pocketIds = new Set(pocket);
    items.forEach(i => { i.selected = pocketIds.has(i.id) ? false : checked; });
    list.querySelectorAll('.item').forEach(card => {
      if (card.classList.contains('group')) {
        const group = groupMap.get(Number(card.dataset.id));
        card.classList.toggle('selected', !!group && group.members.length > 0 && group.members.every(item => item.selected));
      } else {
        const item = getItem(card.dataset.id);
        card.classList.toggle('selected', !!item && item.selected);
      }
    });
    updateSelectionUI();
  });

  list.addEventListener('click', e => {
    const btn = e.target.closest('button[data-action]');
    if(btn) {
        const id = Number(btn.dataset.id);
        const action = btn.dataset.action;

        if(action === 'open-edit') {
            openEditModal(id);
        } else if (action === 'copy-changeimg') {
            const item = getItem(id);
            if(!item) return;
            if(!String(item.value).trim()) {
                toast('Añade primero el número de imagen en la edición del personaje.');
                openEditModal(id);
                return;
            }
            copyText(`$changeimg ${item.text} $${item.value}`);
        }
        return;
    }

    if (Date.now() - lastDragEnd < 260) return;
    const card = e.target.closest('.item');
    if(card && card.classList.contains('group')) {
        const g = groupMap.get(Number(card.dataset.id));
        if (g) {
            const on = !g.members.every(m => m.selected);
            g.members.forEach(m => { m.selected = on; });
            card.classList.toggle('selected', on);
            updateSelectionUI();
        }
        return;
    }
    if(card) {
        const id = Number(card.dataset.id);
        const item = getItem(id);
        if(item) {
            item.selected = !item.selected;
            if(item.selected) card.classList.add('selected');
            else card.classList.remove('selected');
            updateSelectionUI();
        }
    }
  });

  function updateSelectionUI() {
    const pocketIds = new Set(pocket);
    let selectedCount = 0, mainCount = 0;
    items.forEach(item => {
      if (item.selected) selectedCount++;
      if (!pocketIds.has(item.id)) mainCount++;
    });
    const btn = document.getElementById('deleteSelectedBtn');
    const cb = document.getElementById('selectAllCb');
    document.getElementById('deselectBtn').style.display = selectedCount > 0 ? 'inline-flex' : 'none';

    if(selectedCount > 0) {
        btn.style.display = 'inline-flex';
        btn.textContent = `Borrar Seleccionados (${selectedCount})`;
    } else {
        btn.style.display = 'none';
    }

    if(mainCount > 0 && selectedCount === mainCount) {
        cb.checked = true;
        cb.indeterminate = false;
    } else if (selectedCount > 0) {
        cb.checked = false;
        cb.indeterminate = true;
    } else {
        cb.checked = false;
        cb.indeterminate = false;
    }
    const any = selectedCount > 0;
    const ssb = document.getElementById('selSeriesBtn'); if (ssb) ssb.hidden = !any;
    const sb = document.getElementById('selBar'); if (sb) sb.classList.toggle('on', any);
    document.body.classList.toggle('sel-on', any);
    const sc = document.getElementById('selCount'); if (sc) sc.textContent = selectedCount;
  }

  document.getElementById('deselectBtn').addEventListener('click', () => {
    items.forEach(i => i.selected = false);
    document.getElementById('selectAllCb').checked = false;
    list.querySelectorAll('.item.selected').forEach(card => card.classList.remove('selected'));
    render();
    updateSelectionUI();
    toast('Selección quitada.');
  });

  document.getElementById('deleteSelectedBtn').addEventListener('click', async () => {
    const toDelete = items.filter(i => i.selected).length;
    if(await ask(`¿Eliminar ${toDelete} tarjetas seleccionadas?`)) {
        items = items.filter(i => !i.selected);
        document.getElementById('selectAllCb').checked = false;
        render();
        toast('Tarjetas eliminadas.');
    }
  });

  // --- ORDENAMIENTO AUTOMÁTICO ---
  document.getElementById('sortSelect').addEventListener('change', (e) => {
     const criteria = e.target.value;
     if (criteria === 'manual') return;

     const sc = new Map(); items.forEach(i => { const k = serKey(i); sc.set(k, (sc.get(k) || 0) + 1); });
     const serCmp = (a, b) => {
         const ka = serKey(a), kb = serKey(b);
         if (ka === kb) return 0;                 // misma serie: se conserva el orden actual
         if (!ka) return 1; if (!kb) return -1;   // sin serie siempre al final
         const byName = ka.localeCompare(kb, 'es', { sensitivity: 'base' });
         switch (criteria) {
             case 'series-az': return byName;
             case 'series-za': return -byName;
             case 'series-desc': return (sc.get(kb) - sc.get(ka)) || byName;
             default: return (sc.get(ka) - sc.get(kb)) || byName;
         }
     };
     items.sort((a, b) => {
         if (criteria.startsWith('series-')) return serCmp(a, b);
         const nameA = (a.text || '').toLowerCase();
         const nameB = (b.text || '').toLowerCase();
         const kakeraA = parseInt((a.kakera || '').replace(/\D/g, '')) || 0;
         const kakeraB = parseInt((b.kakera || '').replace(/\D/g, '')) || 0;

         const rankA = a.rank ? parseInt((a.rank || '').replace(/\D/g, '')) : Infinity;
         const rankB = b.rank ? parseInt((b.rank || '').replace(/\D/g, '')) : Infinity;

         switch(criteria) {
             case 'az': return nameA.localeCompare(nameB);
             case 'za': return nameB.localeCompare(nameA);
             case 'kakera-desc': return kakeraB - kakeraA;
             case 'kakera-asc': return kakeraA - kakeraB;
             case 'rank-asc': return rankA - rankB;
             case 'rank-desc':
                 if(rankA === Infinity && rankB === Infinity) return 0;
                 if(rankA === Infinity) return 1;
                 if(rankB === Infinity) return -1;
                 return rankB - rankA;
             default: return 0;
         }
     });

     // Con las series agrupadas, el orden se aplica a las tarjetas de serie (kakera total, mejor rank, nombre...)
     // y los personajes quedan guardados en ese orden: al abrir las series ya están en su posición.
     if (groupMode && !criteria.startsWith('series-')) {
         groupMap.clear();
         const slots = buildSlots();
         const ksum = g => g.members.reduce((a, m) => a + num(m.kakera), 0);
         const ranks = g => g.members.map(m => num(m.rank)).filter(Boolean);
         const best = g => { const r = ranks(g); return r.length ? Math.min(...r) : Infinity; };
         const worst = g => { const r = ranks(g); return r.length ? Math.max(...r) : Infinity; };
         const n3 = (x, y) => x === y ? 0 : x < y ? -1 : 1;
         const byName = (a, b) => a.key.localeCompare(b.key, 'es', { sensitivity: 'base' });
         const noLast = (a, b) => (a.key === '') - (b.key === '');
         const cmpG = {
             'az': (a, b) => noLast(a, b) || byName(a, b),
             'za': (a, b) => noLast(a, b) || byName(b, a),
             'kakera-desc': (a, b) => n3(ksum(b), ksum(a)),
             'kakera-asc': (a, b) => n3(ksum(a), ksum(b)),
             'rank-asc': (a, b) => n3(best(a), best(b)),
             'rank-desc': (a, b) => { const x = worst(a), y = worst(b); return x === y ? 0 : x === Infinity ? 1 : y === Infinity ? -1 : y - x; }
         }[criteria];
         if (cmpG) slots.sort((a, b) => cmpG(a, b) || byName(a, b));
         items = slots.flatMap(g => g.members);
     }

     render();
     toast('Lista reordenada');
  });

  // --- MODAL DE EDICIÓN / AÑADIR MANUAL (Principal y Deseados) ---
  const modalBackdrop = document.getElementById('editModalBackdrop');
  let currentEditId = null;
  let modalMode = 'edit-main'; // 'edit-main' | 'add-main' | 'edit-wish' | 'add-wish'
  let editInitialState = null;
  let editTagNames = [];
  let editTagCatalog = [];
  const editTagToggleBtn = document.getElementById('editTagsToggleBtn');
  const editTagPopover = document.getElementById('editTagPopover');
  const editTagOptions = document.getElementById('editTagOptions');
  const tagManagerBackdrop = document.getElementById('tagManagerBackdrop');
  const tagManagerInput = document.getElementById('tagManagerInput');
  let tagManagerEditingKey = null;

  function getEditFormState() {
    return {
      name: document.getElementById('editName').value,
      kakera: document.getElementById('editKakera').value,
      rank: document.getElementById('editRank').value,
      series: document.getElementById('editSeries').value,
      image: document.getElementById('editImage').value,
      value: document.getElementById('editValue').value,
      tags: editTagNames.slice(),
      starwish: document.getElementById('editWishSw').checked
    };
  }

  function hasUnsavedEditChanges() {
    return !!editInitialState && JSON.stringify(getEditFormState()) !== JSON.stringify(editInitialState);
  }

  async function requestCloseEditModal() {
    if (hasUnsavedEditChanges()) {
      const action = await confirmInPage('Hay cambios sin guardar en este personaje. ¿Quieres guardarlos antes de salir?');
      if (action === 'cancel') return;
      if (action === 'save') {
        saveEdit();
        return;
      }
    }
    closeEditModal();
  }

  function refreshEditTagCatalog() {
    const counts = new Map();
    customTags.forEach(name => counts.set(normName(name), { name, count: 0 }));
    [...items, ...wishlist].forEach(record => {
      const seen = new Set();
      (record.tags || []).forEach(rawTag => {
        const name = String(rawTag).replace(/\s+/g, ' ').trim();
        const key = normName(name);
        if (!key || seen.has(key)) return;
        seen.add(key);
        const current = counts.get(key);
        counts.set(key, { name: current ? current.name : name, count: (current ? current.count : 0) + 1 });
      });
    });
    editTagCatalog = [...counts.values()].sort((a, b) =>
      a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
  }

  function setEditTagNames(tags) {
    const seen = new Set();
    editTagNames = (Array.isArray(tags) ? tags : []).map(rawTag => {
      const name = String(rawTag).replace(/\s+/g, ' ').trim();
      const key = normName(name);
      if (!key || seen.has(key)) return null;
      seen.add(key);
      const existing = editTagCatalog.find(tag => normName(tag.name) === key);
      return existing ? existing.name : name;
    }).filter(Boolean);
    document.getElementById('editTags').value = JSON.stringify(editTagNames);
    renderEditTagEditor();
  }

  function renderEditTagEditor() {
    const selectedKeys = new Set(editTagNames.map(normName));
    document.getElementById('editTagCount').textContent = String(editTagNames.length);
    editTagOptions.innerHTML = editTagCatalog.map((tag, index) => {
      const selected = selectedKeys.has(normName(tag.name));
      return `<button class="edit-tag-option${selected ? ' active' : ''}" type="button" data-edit-tag-index="${index}" aria-pressed="${selected}" aria-label="${selected ? 'Quitar' : 'Agregar'} ${escapeHTML(tag.name)}">
        <span class="edit-tag-option-name">${escapeHTML(tag.name)}</span>
        <span class="edit-tag-option-state" aria-hidden="true">${selected ? '<i class="ic ic-check" aria-hidden="true"></i>' : '<i class="ic ic-plus" aria-hidden="true"></i>'}</span>
      </button>`;
    }).join('') || '<span class="edit-tag-empty">No hay etiquetas disponibles. Puedes crearlas desde «Gestionar etiquetas».</span>';
  }

  function renderTagManager() {
    refreshEditTagCatalog();
    const list = document.getElementById('tagManagerList');
    const tags = [...customTags].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
    document.getElementById('tagManagerCount').textContent = `${tags.length} etiqueta${tags.length === 1 ? '' : 's'}`;
    list.innerHTML = tags.map((tag, index) => {
      const key = normName(tag);
      const usage = [...items, ...wishlist].filter(record => (record.tags || []).some(name => normName(name) === key)).length;
      return `<div class="tag-manager-row">
        <span class="tag-manager-name" title="${escapeHTML(tag)}">${escapeHTML(tag)}</span>
        <small class="tag-manager-usage">${usage} ${usage === 1 ? 'personaje' : 'personajes'}</small>
        <span class="tag-manager-actions">
          <button class="btn small" type="button" data-tag-edit="${index}" aria-label="Renombrar ${escapeHTML(tag)}" title="Renombrar"><i class="ic ic-edit" aria-hidden="true"></i></button>
          <button class="btn small danger" type="button" data-tag-delete="${index}" aria-label="Eliminar ${escapeHTML(tag)}" title="Eliminar"><i class="ic ic-trash" aria-hidden="true"></i></button>
        </span>
      </div>`;
    }).join('') || '<div class="tag-manager-empty">Aún no hay etiquetas. Crea una arriba; luego podrás asignarla desde cada personaje.</div>';
  }

  function closeEditTagPicker() {
    editTagPopover.hidden = true;
    editTagToggleBtn.setAttribute('aria-expanded', 'false');
  }

  function toggleEditTagPicker() {
    const shouldOpen = editTagPopover.hidden;
    if (shouldOpen) {
      refreshEditTagCatalog();
      renderEditTagEditor();
    }
    editTagPopover.hidden = !shouldOpen;
    editTagToggleBtn.setAttribute('aria-expanded', String(shouldOpen));
  }

  function openTagManager() {
    renderTagManager();
    document.getElementById('tagManagerError').textContent = '';
    tagManagerBackdrop.classList.add('open');
    setTimeout(() => tagManagerInput.focus(), 20);
  }

  function resetTagManagerForm() {
    tagManagerEditingKey = null;
    tagManagerInput.value = '';
    document.getElementById('tagManagerError').textContent = '';
    document.getElementById('tagManagerSaveBtn').textContent = 'Crear etiqueta';
    document.getElementById('tagManagerCancelEditBtn').hidden = true;
  }

  async function closeTagManager() {
    if (hasUnsavedTagManagerChanges()) {
      const action = await confirmInPage('Hay una etiqueta sin guardar. ¿Quieres guardarla antes de salir?', {
        saveText: 'Guardar etiqueta',
        discardText: 'Salir sin guardar'
      });
      if (action === 'cancel') return;
      if (action === 'save' && !saveManagedTag()) return;
    }
    tagManagerBackdrop.classList.remove('open');
    resetTagManagerForm();
    refreshEditTagCatalog();
    if (modalBackdrop.classList.contains('open')) setEditTagNames(editTagNames);
  }

  function hasUnsavedTagManagerChanges() {
    const name = tagManagerInput.value.replace(/\s+/g, ' ').trim();
    if (!tagManagerEditingKey) return !!name;
    const original = customTags.find(tag => normName(tag) === tagManagerEditingKey);
    return !original || name !== original;
  }

  async function cancelTagManagerEdit() {
    if (hasUnsavedTagManagerChanges()) {
      const action = await confirmInPage('Hay cambios sin guardar en esta etiqueta. ¿Quieres guardarlos antes de continuar?', {
        saveText: 'Guardar cambios',
        discardText: 'Descartar cambios'
      });
      if (action === 'cancel') return;
      if (action === 'save') {
        saveManagedTag();
        return;
      }
    }
    resetTagManagerForm();
  }

  function saveManagedTag() {
    const name = tagManagerInput.value.replace(/\s+/g, ' ').trim();
    const error = document.getElementById('tagManagerError');
    if (!name) {
      error.textContent = 'Escribe un nombre para la etiqueta.';
      tagManagerInput.focus();
      return false;
    }
    const oldName = tagManagerEditingKey
      ? customTags.find(tag => normName(tag) === tagManagerEditingKey)
      : null;
    if (tagManagerEditingKey && !oldName) {
      resetTagManagerForm();
      error.textContent = 'La etiqueta ya no está disponible. Actualicé la lista.';
      renderTagManager();
      return false;
    }
    const key = normName(name);
    const duplicate = customTags.find(tag => normName(tag) === key && normName(tag) !== tagManagerEditingKey);
    if (duplicate) {
      error.textContent = `Ya existe «${duplicate}».`;
      tagManagerInput.focus();
      return false;
    }
    if (oldName) {
      const oldKey = normName(oldName);
      customTags = customTags.map(tag => normName(tag) === oldKey ? name : tag);
      [...items, ...wishlist].forEach(record => {
        record.tags = (record.tags || []).map(tag => normName(tag) === oldKey ? name : tag);
      });
      if (modalBackdrop.classList.contains('open')) {
        editTagNames = editTagNames.map(tag => normName(tag) === oldKey ? name : tag);
      }
      toast(`Etiqueta «${oldName}» renombrada.`);
    } else {
      customTags = normalizeTagNames([...customTags, name]);
      toast(`Etiqueta «${name}» creada.`);
    }
    saveItems();
    refreshEditTagCatalog();
    if (modalBackdrop.classList.contains('open')) setEditTagNames(editTagNames);
    resetTagManagerForm();
    renderTagManager();
    return name;
  }

  async function deleteManagedTag(index) {
    const tag = [...customTags].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }))[index];
    if (!tag) return;
    const key = normName(tag);
    const affected = [...items, ...wishlist].filter(record =>
      (record.tags || []).some(name => normName(name) === key));
    if (!await ask(`¿Eliminar «${tag}» y quitarla de ${affected.length} personaje${affected.length === 1 ? '' : 's'} en Principal y Deseados? Esta acción se puede deshacer.`)) return;
    customTags = customTags.filter(name => normName(name) !== key);
    affected.forEach(record => { record.tags = (record.tags || []).filter(name => normName(name) !== key); });
    if (modalBackdrop.classList.contains('open')) {
      editTagNames = editTagNames.filter(name => normName(name) !== key);
    }
    if (tagManagerEditingKey === key) resetTagManagerForm();
    saveItems();
    refreshEditTagCatalog();
    if (modalBackdrop.classList.contains('open')) setEditTagNames(editTagNames);
    renderTagManager();
    toast(`Etiqueta «${tag}» eliminada.`);
  }

  editTagToggleBtn.addEventListener('click', toggleEditTagPicker);
  document.getElementById('manageTagsMainBtn').addEventListener('click', openTagManager);
  editTagOptions.addEventListener('click', event => {
    const option = event.target.closest('[data-edit-tag-index]');
    if (!option) return;
    const tag = editTagCatalog[Number(option.dataset.editTagIndex)];
    if (!tag) return;
    const key = normName(tag.name);
    setEditTagNames(editTagNames.some(name => normName(name) === key)
      ? editTagNames.filter(name => normName(name) !== key)
      : [...editTagNames, tag.name]);
  });
  document.addEventListener('click', event => {
    if (!editTagPopover.hidden && !event.target.closest('.edit-name-row')) closeEditTagPicker();
  });
  document.getElementById('tagManagerSaveBtn').addEventListener('click', saveManagedTag);
  tagManagerInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); saveManagedTag(); }
  });
  document.getElementById('tagManagerCancelEditBtn').addEventListener('click', cancelTagManagerEdit);
  document.getElementById('closeTagManagerBtn').addEventListener('click', closeTagManager);
  document.getElementById('closeTagManagerIcon').addEventListener('click', closeTagManager);
  tagManagerBackdrop.addEventListener('click', event => {
    if (event.target === tagManagerBackdrop) closeTagManager();
  });
  document.getElementById('tagManagerList').addEventListener('click', async event => {
    const edit = event.target.closest('[data-tag-edit]');
    if (edit) {
      let tag = [...customTags].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }))[Number(edit.dataset.tagEdit)];
      if (!tag) return;
      if (hasUnsavedTagManagerChanges()) {
        const editingKey = tagManagerEditingKey;
        const action = await confirmInPage('Hay cambios sin guardar en esta etiqueta. ¿Quieres guardarlos antes de editar otra?', {
          saveText: 'Guardar cambios',
          discardText: 'Descartar cambios'
        });
        if (action === 'cancel') return;
        if (action === 'save') {
          const saved = saveManagedTag();
          if (!saved) return;
          if (editingKey === normName(tag)) tag = saved;
        }
      }
      tag = customTags.find(name => normName(name) === normName(tag));
      if (!tag) return;
      tagManagerEditingKey = normName(tag);
      tagManagerInput.value = tag;
      document.getElementById('tagManagerError').textContent = '';
      document.getElementById('tagManagerSaveBtn').textContent = 'Guardar nombre';
      document.getElementById('tagManagerCancelEditBtn').hidden = false;
      tagManagerInput.focus();
      tagManagerInput.select();
      return;
    }
    const remove = event.target.closest('[data-tag-delete]');
    if (remove) deleteManagedTag(Number(remove.dataset.tagDelete));
  });

  function fillSeriesDatalist() {
    const allSer = [...items, ...wishlist].map(i => (i.series || '').trim()).filter(Boolean);
    document.getElementById('seriesOptions').innerHTML = [...new Set(allSer)].sort((a, b) => a.localeCompare(b)).map(v => `<option value="${escapeHTML(v)}">`).join('');
  }
  function openEditModal(id) {
    const item = getItem(id);
    if(!item) return;
    modalMode = 'edit-main';
    currentEditId = id;
    document.getElementById('modalTitle').textContent = 'Editar personaje';
    document.getElementById('saveEditBtn').textContent = 'Guardar cambios';
    document.getElementById('deleteInModalBtn').textContent = 'Eliminar esta tarjeta'; document.getElementById('deleteInModalBtn').hidden = false;
    document.getElementById('editWishSwWrap').hidden = true;
    document.getElementById('editId').value = id;
    document.getElementById('editName').value = item.text || '';
    document.getElementById('editKakera').value = item.kakera || '';
    document.getElementById('editRank').value = item.rank || '';
    document.getElementById('editImage').value = item.image || '';
    document.getElementById('editSeries').value = item.series || '';
    closeEditTagPicker();
    refreshEditTagCatalog();
    setEditTagNames(item.tags || []);
    fillSeriesDatalist();
    document.getElementById('editValue').value = item.value || '';
    editInitialState = getEditFormState();
    modalBackdrop.classList.add('open');
  }

  function openAddModal(target) {
    const isWish = target === 'wish';
    modalMode = isWish ? 'add-wish' : 'add-main';
    currentEditId = null;
    document.getElementById('modalTitle').textContent = isWish ? 'Añadir a deseados' : 'Añadir personaje';
    document.getElementById('saveEditBtn').textContent = isWish ? 'Añadir a deseados' : 'Añadir personaje';
    document.getElementById('deleteInModalBtn').textContent = 'Descartar'; document.getElementById('deleteInModalBtn').hidden = true;
    document.getElementById('editWishSwWrap').hidden = !isWish;
    document.getElementById('editWishSw').checked = false;
    document.getElementById('editId').value = '';
    document.getElementById('editName').value = '';
    document.getElementById('editKakera').value = '';
    document.getElementById('editRank').value = '';
    document.getElementById('editImage').value = '';
    document.getElementById('editSeries').value = '';
    closeEditTagPicker();
    refreshEditTagCatalog();
    setEditTagNames([]);
    fillSeriesDatalist();
    document.getElementById('editValue').value = '';
    editInitialState = getEditFormState();
    modalBackdrop.classList.add('open');
    setTimeout(() => document.getElementById('editName').focus(), 20);
  }

  function openWishEditModal(id) {
    const w = wishlist.find(x => x.id === Number(id));
    if (!w) return;
    modalMode = 'edit-wish';
    currentEditId = id;
    document.getElementById('modalTitle').textContent = 'Editar deseado';
    document.getElementById('saveEditBtn').textContent = 'Guardar cambios';
    document.getElementById('deleteInModalBtn').textContent = 'Eliminar de deseados'; document.getElementById('deleteInModalBtn').hidden = false;
    document.getElementById('editWishSwWrap').hidden = false;
    document.getElementById('editWishSw').checked = !!w.starwish;
    document.getElementById('editId').value = id;
    document.getElementById('editName').value = w.text || '';
    document.getElementById('editKakera').value = w.kakera || '';
    document.getElementById('editRank').value = w.rank || '';
    document.getElementById('editImage').value = w.image || '';
    document.getElementById('editSeries').value = w.series || '';
    closeEditTagPicker();
    refreshEditTagCatalog();
    setEditTagNames(w.tags || []);
    fillSeriesDatalist();
    document.getElementById('editValue').value = w.value || '';
    editInitialState = getEditFormState();
    modalBackdrop.classList.add('open');
  }

  function closeEditModal() {
    closeEditTagPicker();
    modalBackdrop.classList.remove('open');
    currentEditId = null;
    editInitialState = null;
  }

  document.getElementById('cancelEditBtn').addEventListener('click', requestCloseEditModal);
  modalBackdrop.addEventListener('click', e => { if(e.target === modalBackdrop) requestCloseEditModal(); });

  function saveEdit() {
    const name = document.getElementById('editName').value.trim();
    const kakera = digitsOnly(document.getElementById('editKakera').value);
    const rank = fmtNum(document.getElementById('editRank').value);
    const series = document.getElementById('editSeries').value.trim();
    const image = document.getElementById('editImage').value.trim();
    const value = document.getElementById('editValue').value.trim();
    const tags = editTagNames.slice();
    const starwish = !!document.getElementById('editWishSw').checked;

    if (modalMode === 'add-main') {
      if (!name) {
        toast('Escribe un nombre para el personaje.');
        return false;
      }
      items.push({ id: nextId++, text: name, image, kakera, rank, series, value, tags, selected: false });
      render();
      toast(`"${name}" añadido a Principal`);
    } else if (modalMode === 'edit-main') {
      const item = getItem(currentEditId);
      if (item) {
        item.text = name; item.kakera = kakera; item.rank = rank;
        item.series = series; item.image = image; item.value = value;
        item.tags = tags;
        render();
        toast('Cambios guardados');
      }
    } else if (modalMode === 'add-wish') {
      if (!name) {
        toast('Escribe un nombre para el personaje.');
        return false;
      }
      wishlist.push({ id: nextWishId++, text: name, image, kakera, rank, series, value, tags, starwish });
      saveItems(); renderWishlist();
      toast(`"${name}" añadido a deseados.`);
    } else if (modalMode === 'edit-wish') {
      const w = wishlist.find(x => x.id === Number(currentEditId));
      if (w) {
        w.text = name; w.kakera = kakera; w.rank = rank;
        w.series = series; w.image = image; w.value = value; w.starwish = starwish;
        w.tags = tags;
        saveItems(); renderWishlist();
        toast('Cambios guardados');
      }
    }
    closeEditModal();
    return true;
  }

  document.getElementById('saveEditBtn').addEventListener('click', saveEdit);

  document.getElementById('deleteInModalBtn').addEventListener('click', async () => {
    if (modalMode === 'add-main' || modalMode === 'add-wish') {
      requestCloseEditModal();
      return;
    }
    if (modalMode === 'edit-wish') {
      if (await ask('¿Eliminar este personaje de deseados?')) {
        wishlist = wishlist.filter(w => w.id !== Number(currentEditId));
        saveItems(); renderWishlist();
        closeEditModal();
        toast('Eliminado de deseados.');
      }
      return;
    }
    if(await ask('¿Eliminar esta tarjeta?')) {
        items = items.filter(i => i.id !== Number(currentEditId));
        render();
        closeEditModal();
        toast('Tarjeta eliminada');
    }
  });

  document.getElementById('uploadImgBtn').addEventListener('click', () => {
    fileInput.value = '';
    fileInput.click();
  });

  fileInput.addEventListener('change', () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) return toast('Selecciona una imagen.');
    const reader = new FileReader();
    reader.onload = () => {
      document.getElementById('editImage').value = reader.result;
      toast('Imagen subida temporalmente.');
    };
    reader.readAsDataURL(file);
  });

  function extractLines(rawText) {
    if (/^\$sm\s/.test(rawText)) {
      const blocks = rawText.split(/^\s*\$sm\s+/m).map(b => b.trim()).filter(Boolean).reverse();
      return blocks.flatMap(b => b.split(/\s+\$/)).map(n => n.trim()).filter(Boolean);
    }
    return rawText.split(/\r?\n/).filter(l => l.trim() && !isHeaderLine(l));
  }

  // Cabecera que Mudae envía solo en el primer mensaje del DM; no son personajes
  //   ferch0m's harem / AVG: 10,142 / Top 15 value: 7,479 / Total value: 9,216
  const HEADER_RES = [
    /^.{1,80}['\u2019\u2018`]s\s+(harem|wishlist)\b/i,
    /^(avg|average|promedio)\s*:/i,
    /^top\s*\d+\s*value\s*:/i,
    /^(total\s*value|valor\s*total)\s*:/i,
    /^(avg|average)\s*value\s*:/i,
    /^page\s+\d+\s*(\/|of)\s*\d+\s*$/i
  ];
  function isHeaderLine(line) {
    const t = cleanImportText(line).replace(/[_`>]/g, '').trim();
    return HEADER_RES.some(re => re.test(t));
  }

  // --- BOTONES PRINCIPALES (IMPORTAR y ACTUALIZAR) ---
  document.getElementById('importBtn').addEventListener('click', () => {
    const rawText = document.getElementById('bulkText').value.trim();
    if (!rawText) return toast('Pega texto para importar.');

    const parsedList = parseImportBlock(rawText);

    let countAdded = 0;
    let countUpdated = 0;

    parsedList.forEach(parsed => {
      if(parsed) {
          const existingItem = items.find(i => normName(i.text) === normName(parsed.text));

          if (existingItem) {
              if (parsed.kakera) existingItem.kakera = parsed.kakera;
              if (parsed.rank) existingItem.rank = parsed.rank;
              if (parsed.image) existingItem.image = parsed.image;
              if (parsed.series) existingItem.series = parsed.series;
              countUpdated++;
          } else {
              items.push({ id: nextId++, ...parsed });
              countAdded++;
          }
      }
    });

    document.getElementById('bulkText').value = '';
    render();

    if (countAdded > 0 && countUpdated > 0) {
        toast(`Añadidos: ${countAdded} | Actualizados: ${countUpdated}`);
    } else if (countAdded > 0) {
        toast(`Se importaron ${countAdded} personajes.`);
    } else if (countUpdated > 0) {
        toast(`Se actualizaron ${countUpdated} personajes.`);
    } else {
        toast('No se encontró información válida para importar.');
    }
  });

  document.getElementById('addManualQuickBtn').addEventListener('click', () => openAddModal('main'));

  document.getElementById('clearBtn').addEventListener('click', async () => {
    if (!await confirmDelete('¿Seguro que quieres borrar TODO?')) return;
    items = [];
    nextId = 1;
    document.getElementById('selectAllCb').checked = false;
    render();
    toast('Todo borrado.');
  });


  // --- ARRASTRAR Y SOLTAR MÚLTIPLE ---
  let hoverTargetEl = null;
  let draggedNodesCache = [];
  let dragOriginNode = null;
  let mainMoveRaf = 0, mainMoveTimer = 0, mainMoveToken = 0, lastMainMoveAt = 0;
  let pendingMainTarget = null;
  function cancelQueuedMainMove() {
    mainMoveToken++;
    if (mainMoveRaf) cancelAnimationFrame(mainMoveRaf);
    if (mainMoveTimer) clearTimeout(mainMoveTimer);
    mainMoveRaf = 0;
    mainMoveTimer = 0;
    pendingMainTarget = null;
  }
  function scheduleMainMove(target) {
    pendingMainTarget = target;
    if (mainMoveRaf || mainMoveTimer) return;
    const token = ++mainMoveToken;
    const flush = () => {
      if (token !== mainMoveToken) return;
      mainMoveRaf = 0;
      const currentTarget = pendingMainTarget;
      pendingMainTarget = null;
      if (currentTarget && draggedIds && draggedIds.length) {
        lastMainMoveAt = performance.now();
        moveCardsToTarget(currentTarget, true);
      }
    };
    if (document.visibilityState === 'hidden') {
      queueMicrotask(flush);
      return;
    }
    const scheduleFrame = () => {
      mainMoveTimer = 0;
      if (token === mainMoveToken) mainMoveRaf = requestAnimationFrame(flush);
    };
    const delay = lastMainMoveAt ? Math.max(0, 50 - (performance.now() - lastMainMoveAt)) : 0;
    if (delay) mainMoveTimer = setTimeout(scheduleFrame, delay);
    else scheduleFrame();
  }
  function clearHover(cancelMove = true) {
    if (cancelMove) cancelQueuedMainMove();
    clearTimeout(hoverTimer); hoverTimer = null; hoverTargetId = null;
    if (hoverTargetEl) { hoverTargetEl.classList.remove('over'); hoverTargetEl = null; }
  }
  function getVisibleMainCards() {
    const out = [];
    for (const c of mainVisible) {
      if (c.isConnected && !c.hidden && !c.classList.contains('pocket-placeholder')) out.push(c);
    }
    return out;
  }

  // FLIP con Web Animations evita los reflows forzados y limita el trabajo a tarjetas visibles.
  const flipAnimations = new WeakMap();
  function flipCards(cards, oldRects) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const vh = window.innerHeight + 250, moves = [];
    for (const card of cards) {
      const key = card.dataset.id ?? card.dataset.wid;
      if (!card.isConnected || card.hidden || card.classList.contains('io-off') || card.classList.contains('dragging') || !oldRects.has(key)) continue;
      const previous = flipAnimations.get(card);
      if (previous) {
        previous.cancel();
        flipAnimations.delete(card);
      }
      const old = oldRects.get(key);
      const now = card.getBoundingClientRect();
      const dx = old.left - now.left, dy = old.top - now.top;
      if ((Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) && now.bottom > -250 && now.top < vh) {
        moves.push({ card, dx, dy, transform: getComputedStyle(card).transform });
      }
    }
    for (const { card, dx, dy, transform } of moves) {
      if (typeof card.animate !== 'function') continue;
      const base = transform === 'none' ? '' : ` ${transform}`;
      const animation = card.animate(
        [
          { transform: `translate3d(${dx}px, ${dy}px, 0)${base}` },
          { transform: transform === 'none' ? 'none' : transform }
        ],
        { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' }
      );
      flipAnimations.set(card, animation);
      animation.onfinish = () => {
        if (flipAnimations.get(card) !== animation) return;
        flipAnimations.delete(card);
        animation.cancel();
      };
    }
  }

  function moveCardsToTarget(targetCard, immediate = false) {
    if (immediate) {
      cancelQueuedMainMove();
      clearTimeout(hoverTimer); hoverTimer = null;
    }
    if (!draggedIds || !draggedIds.length || !targetCard || !targetCard.isConnected) return;
    if (draggedIds.includes(Number(targetCard.dataset.id))) return;
    const draggedNodes = draggedNodesCache.length
      ? draggedNodesCache
      : draggedIds.map(id => list.querySelector(`.item[data-id="${id}"]`)).filter(Boolean);
    if (!draggedNodes.length) return;

    const visibleCards = getVisibleMainCards();
    const targetIndex = visibleCards.indexOf(targetCard);
    const maxAnimatedCards = 8;
    let visible = visibleCards;
    if (visibleCards.length > maxAnimatedCards) {
      const start = targetIndex < 0
        ? 0
        : Math.max(0, Math.min(targetIndex - Math.floor(maxAnimatedCards / 2), visibleCards.length - maxAnimatedCards));
      visible = visibleCards.slice(start, start + maxAnimatedCards);
    }
    if (!visible.includes(targetCard) && !targetCard.hidden) {
      targetCard.classList.remove('io-off');
      if (visible.length === maxAnimatedCards) visible[visible.length - 1] = targetCard;
      else visible.push(targetCard);
    }
    for (const card of draggedNodesCache) {
      if (!visible.includes(card) && !card.hidden && visible.length < maxAnimatedCards) visible.push(card);
    }
    targetCard.classList.remove('io-off');
    const oldRects = new Map(visible.map(card => [card.dataset.id, card.getBoundingClientRect()]));
    const beforeTarget = !!(draggedNodes[0].compareDocumentPosition(targetCard) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (beforeTarget) targetCard.after(...draggedNodes);
    else targetCard.before(...draggedNodes);

    flipCards(visible, oldRects);
    targetCard.classList.remove('over');
  }

  // --- ARRASTRE LIGERO (listas grandes) ---
  // Con muchas tarjetas, reordenar el DOM en cada movimiento fuerza recalcular estilos y diseño de toda la grilla
  // y la tarjeta que sigue al cursor se queda atrás. En su lugar se muestra una barra indicadora y el movimiento
  // real se hace una sola vez al soltar.
  const LIGHT_DRAG_MIN = 0; // 0 = el arrastre ligero se usa siempre (antes: solo con 250 o más tarjetas)
  let dragLight = false;
  let dropMarkerTarget = null;
  let dropMarkerEl = null;
  function hideDropMarker() { dropMarkerTarget = null; if (dropMarkerEl) dropMarkerEl.style.display = 'none'; }
  function placeDropMarker(target, forceAfter) {
    if (!dropMarkerEl) {
      dropMarkerEl = document.createElement('div');
      dropMarkerEl.setAttribute('aria-hidden', 'true'); dropMarkerEl.className = 'drop-marker';
      Object.assign(dropMarkerEl.style, { position: 'fixed', left: '0', top: '0', width: '5px', borderRadius: '3px', background: 'var(--accent)', boxShadow: '0 0 0 2px rgba(0,0,0,.7), 0 0 0 3.5px rgba(255,255,255,.9), 0 0 12px 2px var(--accent)', pointerEvents: 'none', zIndex: 299, willChange: 'transform' });
      document.body.appendChild(dropMarkerEl);
    }
    const r = target.getBoundingClientRect();
    const first = draggedNodesCache[0] || dragOriginNode;
    const after = typeof forceAfter === 'boolean' ? forceAfter : !!(first && (first.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING));
    dropMarkerTarget = target;
    const h = r.height + 'px';
    const tr = `translate3d(${after ? r.right + 5 : r.left - 7}px, ${r.top}px, 0)`;
    if (dropMarkerEl._h !== h) { dropMarkerEl.style.height = h; dropMarkerEl._h = h; }
    if (dropMarkerEl._t !== tr) { dropMarkerEl.style.transform = tr; dropMarkerEl._t = tr; }
    if (dropMarkerEl.style.display !== 'block') dropMarkerEl.style.display = 'block';
  }
  // Capa transparente: el navegador encuentra la capa al instante en vez de recorrer cientos de tarjetas para
  // saber qué hay bajo el cursor. El destino se calcula con coordenadas (solo tarjetas visibles).
  // Va por debajo del panel del bolsillo (z-index 44), que sigue recibiendo sus soltados.
  let dragOverlay = null;
  const mainCtl = {};
  let overlayCtl = mainCtl;
  function showDragOverlay(ctl) {
    overlayCtl = ctl || mainCtl;
    if (!dragOverlay) {
      dragOverlay = document.createElement('div');
      dragOverlay.setAttribute('aria-hidden', 'true');
      dragOverlay.style.cssText = 'position:fixed;inset:0;z-index:20;display:none';
      dragOverlay.addEventListener('dragover', e => {
        if (overlayCtl !== mainCtl) return overlayCtl.over(e);
        if (!draggedIds.length) return;
        e.preventDefault(); e.dataTransfer.dropEffect = 'move';
        const target = findNearestCard(list, '.item', e.clientX, e.clientY);
        if (!target || draggedIds.includes(Number(target.dataset.id))) { hideDropMarker(); return; }
        hoverTargetId = Number(target.dataset.id);
        hoverTargetEl = target;
        placeDropMarker(target);
      });
      dragOverlay.addEventListener('drop', e => {
        if (overlayCtl !== mainCtl) return overlayCtl.drop(e);
        if (!draggedIds.length) return;
        e.preventDefault();
        const t = dropMarkerTarget;
        if (t && t.isConnected && !draggedIds.includes(Number(t.dataset.id))) moveCardsToTarget(t, true);
      });
      document.body.appendChild(dragOverlay);
    }
    dragOverlay.style.display = 'block';
  }
  function endLightDrag() {
    if (dragOverlay) dragOverlay.style.display = 'none';
    hideDropMarker(); overlayCtl = mainCtl;
    if (dragLight) { dragLight = false; document.body.classList.remove('drag-light'); }
  }

  // --- IMAGEN DE ARRASTRE PROPIA ---
  // Chrome/Edge desvanecen (y aclaran) la imagen nativa de arrastre cuando la tarjeta es grande.
  // Se oculta la nativa y se dibuja una copia del mismo tamaño y con transparencia fija (.7) que sigue al cursor.
  const BLANK_IMG = new Image(); BLANK_IMG.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  let dragGhost = null;
  let dragGhostClass = null;
  let ghostW = 0, ghostH = 0, ghostRaf = 0, ghostX = 0, ghostY = 0;
  function paintGhost() { ghostRaf = 0; if (dragGhost) dragGhost.style.transform = `translate3d(${ghostX - ghostW / 2}px, ${ghostY - ghostH / 2}px, 0) rotate(-3deg)`; }
  function moveDragGhost(x, y) { if (!dragGhost) return; ghostX = x; ghostY = y; if (!ghostRaf) ghostRaf = requestAnimationFrame(paintGhost); }
  function startDragGhost(e, card) {
    endDragGhost();
    if (!e.isTrusted) return; // el arrastre táctil ya dibuja su propia tarjeta
    try { e.dataTransfer.setDragImage(BLANK_IMG, 0, 0); } catch (err) { return; }
    const g = card.cloneNode(true);
    g.classList.remove('dragging', 'over', 'selected', 'io-off', 'card-found');
    g.querySelectorAll('.sparks,.rs,.card-actions').forEach(n => n.remove());
    g.classList.add('drag-ghost'); g.removeAttribute('data-id'); g.removeAttribute('draggable');
    Object.assign(g.style, { position: 'fixed', left: '0', top: '0', width: card.offsetWidth + 'px', zIndex: 300, pointerEvents: 'none', opacity: '.78', margin: '0', transition: 'none', animation: 'none', cursor: 'grabbing', boxShadow: '0 10px 18px rgba(0,0,0,.45)', willChange: 'transform', contain: 'layout style paint' });
    document.body.appendChild(g); dragGhost = g; ghostW = g.offsetWidth; ghostH = g.offsetHeight;
    dragGhostClass = card.closest('#viewLists') ? 'is-dragging-list' : 'is-dragging';
    document.body.classList.add(dragGhostClass);
    moveDragGhost(e.clientX, e.clientY);
  }
  function endDragGhost() { if (dragGhostClass) document.body.classList.remove(dragGhostClass); dragGhostClass = null; if (ghostRaf) { cancelAnimationFrame(ghostRaf); ghostRaf = 0; } if (dragGhost) { dragGhost.remove(); dragGhost = null; } }
  document.addEventListener('dragover', e => { if (dragGhost) moveDragGhost(e.clientX, e.clientY); }, true);
  // 'drag' (en la tarjeta de origen) se dispara más seguido que 'dragover' y mantiene el fantasma pegado al cursor
  document.addEventListener('drag', e => { if (dragGhost && (e.clientX || e.clientY)) moveDragGhost(e.clientX, e.clientY); }, true);
  document.addEventListener('drop', endDragGhost, true);
  document.addEventListener('dragend', endDragGhost, true);

  // Autoscroll de la página al arrastrar tarjetas con el mouse (la capa de arrastre bloquea el autoscroll nativo)
  (function () {
    let raf = 0, py = -1;
    const EDGE = 90, MAX = 22;
    const tick = () => {
      if (!raf) return;
      if (py >= 0) {
        const h = window.innerHeight;
        if (py < EDGE) window.scrollBy(0, -Math.ceil(MAX * (EDGE - py) / EDGE));
        else if (py > h - EDGE) window.scrollBy(0, Math.ceil(MAX * (py - (h - EDGE)) / EDGE));
      }
      raf = requestAnimationFrame(tick);
    };
    const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; py = -1; };
    document.addEventListener('dragstart', e => { if (!e.isTrusted) return; py = -1; if (!raf) raf = requestAnimationFrame(tick); }, true);
    document.addEventListener('dragover', e => { if (raf) py = e.clientY; }, true);
    document.addEventListener('drag', e => { if (raf && (e.clientX || e.clientY)) py = e.clientY; }, true);
    document.addEventListener('dragend', stop, true);
    document.addEventListener('drop', stop, true);
  })();

  list.addEventListener('dragstart', e => {
    const card = e.target.closest('.item');
    if (!card) { e.preventDefault(); return; }

    dragOriginNode = card;
    droppedInPocket = false;
    dragLight = list.children.length >= LIGHT_DRAG_MIN;
    document.body.classList.toggle('drag-light', dragLight);
    if (dragLight) setTimeout(() => { if (dragLight) showDragOverlay(); }, 0);
    const sortSelect = document.getElementById('sortSelect');
    sortSelect.value = 'manual';
    syncEnhancedSelect(sortSelect);

    const id = Number(card.dataset.id);
    const item = getItem(id);

    if (groupMode) {
        groupOrderAtStart = [...list.querySelectorAll('.item')].map(c => c.dataset.id).join();
        draggedIds = card.classList.contains('selected')
            ? [...list.querySelectorAll('.item.selected')].filter(c => !c.hidden).map(c => Number(c.dataset.id))
            : [id];
    } else if (item && item.selected) {
        // Solo arrastra personajes seleccionados que están visibles (evita arrastrar selecciones ocultas/fantasma)
        draggedIds = items.filter(i => {
          if (!i.selected) return false;
          const el = list.querySelector(`.item[data-id="${i.id}"]`);
          return el && !el.hidden;
        }).map(i => i.id);
        if (!draggedIds.includes(id)) draggedIds = [id];
    } else {
        draggedIds = [id];
    }

    // Cachear nodos arrastrados en orden DOM (evita buscarlos en cada movimiento)
    const idSet = new Set(draggedIds);
    draggedNodesCache = [];
    for (const c of list.children) {
      if (c.classList.contains('item') && idSet.has(Number(c.dataset.id))) draggedNodesCache.push(c);
    }

    // La clase .dragging se aplica después de que el navegador captura la imagen del arrastre;
    // así la imagen que sigue al cursor siempre se ve opaca, sin importar el tamaño de la tarjeta.
    const dragNow = draggedNodesCache.slice();
    setTimeout(() => {
        if (!draggedIds.length) return;
        for (const c of dragNow) c.classList.add('dragging');
    }, 0);

    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData('text/plain', JSON.stringify(draggedIds));
    startDragGhost(e, card);
  });

  function findNearestCard(container, selector, x, y) {
    let best = null, bestDist = Infinity;
    const pool = container === list ? getVisibleMainCards() : container === wishGrid ? getVisibleWishCards() : container.querySelectorAll(selector);
    for (const c of pool) {
      if (c.hidden || c.classList.contains('io-off')) continue;
      const r = c.getBoundingClientRect();
      const dx = Math.max(r.left - x, 0, x - r.right);
      const dy = Math.max(r.top - y, 0, y - r.bottom);
      const d = dx * dx + dy * dy;
      if (d < bestDist) { bestDist = d; best = c; }
    }
    return bestDist <= 180 * 180 ? best : null;
  }

  const pocketPh = document.createElement('article');
  pocketPh.className = 'item pocket-placeholder';
  pocketPh.dataset.id = 'pocket-ph';
  pocketPh.setAttribute('aria-hidden', 'true');
  pocketPh.innerHTML = '<div class="image-wrap"><div class="image-placeholder">Soltar aquí</div></div>';
  let pocketHoverTimer = null;
  let pocketHoverKey = null;
  let pocketHoverEl = null;

  function clearPocketHover() {
    clearTimeout(pocketHoverTimer); pocketHoverTimer = null; pocketHoverKey = null;
    if (pocketHoverEl) { pocketHoverEl.classList.remove('over'); pocketHoverEl = null; }
  }

  function placePocketPh(target, placeAfter) {
    if (!pocketDragIds.length) return;
    if (!target) {
      if (!pocketPh.parentNode) {
        const emptyEl = list.querySelector('.empty');
        if (emptyEl) emptyEl.hidden = true;
        list.appendChild(pocketPh);
      }
      return;
    }
    if (!target.isConnected) return;
    if ((placeAfter && target.nextElementSibling === pocketPh) || (!placeAfter && target.previousElementSibling === pocketPh)) {
      target.classList.remove('over');
      return;
    }
    const vis = getVisibleMainCards();
    if (!vis.includes(target) && !target.hidden) vis.push(target);
    target.classList.remove('io-off');
    const oldRects = new Map();
    for (const card of vis) oldRects.set(card.dataset.id, card.getBoundingClientRect());
    if (placeAfter) target.after(pocketPh);
    else target.before(pocketPh);
    flipCards(vis, oldRects);
    target.classList.remove('over');
  }

  function removePocketPh(animate) {
    clearPocketHover();
    if (!pocketPh.parentNode) return;
    const emptyEl = list.querySelector('.empty');
    if (emptyEl) emptyEl.hidden = false;
    if (!animate) { pocketPh.remove(); return; }
    const vis = getVisibleMainCards();
    for (const card of [pocketPh.previousElementSibling, pocketPh.nextElementSibling]) {
      if (card && card.matches('.item:not(.pocket-placeholder)') && !vis.includes(card)) {
        card.classList.remove('io-off');
        vis.push(card);
      }
    }
    const oldRects = new Map();
    for (const card of vis) oldRects.set(card.dataset.id, card.getBoundingClientRect());
    pocketPh.remove();
    flipCards(vis, oldRects);
  }

  list.addEventListener('dragover', e => {
    if (pocketDragIds.length) {
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      if (e.target.closest('.pocket-placeholder')) { clearPocketHover(); return; }
      const target = e.target.closest('.item:not(.pocket-placeholder)') || findNearestCard(list, '.item:not(.pocket-placeholder)', e.clientX, e.clientY);
      if (!target) {
        if (pocketHoverKey !== 'end') {
          clearPocketHover();
          pocketHoverKey = 'end';
          pocketHoverTimer = setTimeout(() => { pocketHoverTimer = null; placePocketPh(null, false); }, 140);
        }
        return;
      }
      const r = target.getBoundingClientRect();
      const placeAfter = e.clientX > r.left + r.width / 2;
      if ((placeAfter && target.nextElementSibling === pocketPh) || (!placeAfter && target.previousElementSibling === pocketPh)) {
        clearPocketHover();
        return;
      }
      const key = target.dataset.id + ':' + (placeAfter ? 'a' : 'b');
      if (pocketHoverKey === key) return;
      clearPocketHover();
      pocketHoverKey = key;
      pocketHoverEl = target;
      target.classList.add('over');
      pocketHoverTimer = setTimeout(() => { pocketHoverTimer = null; placePocketPh(target, placeAfter); }, 140);
      return;
    }
    const target = e.target.closest('.item');
    if (!target || !draggedIds || draggedIds.length === 0) return;
    const targetId = Number(target.dataset.id);
    if (draggedIds.includes(targetId)) return;

    e.preventDefault(); e.dataTransfer.dropEffect = 'move';

    if (dragLight) {
      if (hoverTargetId !== targetId) { clearHover(false); hoverTargetId = targetId; hoverTargetEl = target; }
      placeDropMarker(target);
      return;
    }

    if (hoverTargetId === targetId) return;
    clearHover(false); hoverTargetId = targetId; hoverTargetEl = target;
    target.classList.add('over');

    const fastMove = Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0) > 12;
    if (fastMove) { scheduleMainMove(target); }
    else {
      cancelQueuedMainMove();
      hoverTimer = setTimeout(() => { hoverTimer = null; moveCardsToTarget(target, true); }, 140);
    }
  });

  list.addEventListener('dragleave', e => {
    if (pocketDragIds.length && !list.contains(e.relatedTarget)) clearPocketHover();
    const card = e.target.closest('.item');
    if (card && !card.contains(e.relatedTarget)) {
      card.classList.remove('over');
      if (hoverTargetId === Number(card.dataset.id)) clearHover(false);
    }
  });

  const onListDrop = e => {
    if (pocketDragIds.length) {
      e.preventDefault();
      const pendingPocketMove = !!pocketHoverTimer;
      clearPocketHover();
      list.querySelectorAll('.item.over').forEach(c => c.classList.remove('over'));
      const ids = pocketDragIds.slice();
      pocketDragIds = [];
      const moving = ids.map(getItem).filter(Boolean);
      let nextCard = null;
      if (pocketPh.parentNode === list && !pendingPocketMove) {
        let sib = pocketPh.nextElementSibling;
        while (sib && (!sib.classList.contains('item') || sib.classList.contains('pocket-placeholder'))) sib = sib.nextElementSibling;
        nextCard = sib;
      } else {
        const target = e.target.closest('.item:not(.pocket-placeholder)') || findNearestCard(list, '.item:not(.pocket-placeholder)', e.clientX, e.clientY);
        if (target) {
          const r = target.getBoundingClientRect();
          nextCard = e.clientX > r.left + r.width / 2 ? target.nextElementSibling : target;
        }
      }
      removePocketPh(false);
      if (moving.length) {
        const moveSet = new Set(moving.map(m => m.id));
        let nextItemId = null;
        if (nextCard && nextCard.classList.contains('item')) {
          if (nextCard.classList.contains('group')) {
            const g = groupMap.get(Number(nextCard.dataset.id));
            if (g && g.members.length) nextItemId = g.members[0].id;
          } else {
            nextItemId = Number(nextCard.dataset.id);
          }
        }
        const rest = items.filter(i => !moveSet.has(i.id));
        const idx = nextItemId !== null ? rest.findIndex(i => i.id === nextItemId) : -1;
        if (idx < 0) rest.push(...moving);
        else rest.splice(idx, 0, ...moving);
        items = rest;
        pocket = pocket.filter(id => !moveSet.has(id));
        document.getElementById('sortSelect').value = 'manual';
        renderPocketAware({ updateExport: true });
        toast(moving.length === 1 ? `Movido "${moving[0].text}" desde el bolsillo` : `${moving.length} personajes movidos desde el bolsillo`);
      }
      return;
    }
    if (!draggedIds || draggedIds.length === 0) return;
    e.preventDefault();
    const target = e.target.closest('.item');
    const dropTarget = (dragLight && dropMarkerTarget && dropMarkerTarget.isConnected) ? dropMarkerTarget : target;
    if (dropTarget && !draggedIds.includes(Number(dropTarget.dataset.id))) moveCardsToTarget(dropTarget, true);
  };
  list.addEventListener('drop', onListDrop);
  function finishMainDrag() {
    endLightDrag(); clearHover();
    [...draggedNodesCache, dragOriginNode, hoverTargetEl].filter(Boolean).forEach(c => c.classList.remove('dragging', 'over'));
    draggedIds = []; draggedNodesCache = []; dragOriginNode = null;
  }
  // Arrastre ligero desde el bolsillo: capa transparente + marcador (sin mover tarjetas mientras se arrastra)
  const pocketCtl = {
    over(e) {
      if (!pocketDragIds.length) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      const t = findNearestCard(list, '.item', e.clientX, e.clientY);
      if (!t) { hideDropMarker(); return; }
      const r = t.getBoundingClientRect();
      placeDropMarker(t, e.clientX > r.left + r.width / 2);
    },
    drop(e) {
      if (!pocketDragIds.length) return;
      hideDropMarker();
      onListDrop(e);
      endLightDrag();
    }
  };

  list.addEventListener('dragend', () => {
    lastDragEnd = Date.now();
    endLightDrag();
    const cleanupNodes = new Set([...draggedNodesCache, dragOriginNode, hoverTargetEl].filter(Boolean));
    clearHover();
    cleanupNodes.forEach(card => card.classList.remove('dragging', 'over'));
    draggedIds = [];
    draggedNodesCache = [];
    dragOriginNode = null;
    if (droppedInPocket) { droppedInPocket = false; return; }

    const pocketIds = new Set(pocket);
    const inPocket = items.filter(i => pocketIds.has(i.id));
    let currentItems, orderChanged;
    if (groupMode) {
        const cards = [...list.querySelectorAll('.item:not(.pocket-placeholder)')];
        orderChanged = cards.map(c => c.dataset.id).join() !== groupOrderAtStart;
        const flat = cards.flatMap(c => {
            if (c.classList.contains('group')) { const g = groupMap.get(Number(c.dataset.id)); return g ? g.members : []; }
            const it = getItem(c.dataset.id); return it ? [it] : [];
        });
        // solo se reubican los personajes si realmente se movió una tarjeta
        currentItems = orderChanged && flat.length === (items.length - inPocket.length) ? [...flat, ...inPocket] : items;
        if (currentItems === items) orderChanged = false;
    } else {
        const domItems = [...list.querySelectorAll('.item:not(.pocket-placeholder)')].map(card => getItem(card.dataset.id)).filter(Boolean);
        currentItems = [...domItems, ...inPocket];
        orderChanged = items.some((item, i) => item.id !== currentItems[i]?.id);
    }
    if (!orderChanged) return;
    items = currentItems;
    // El guardado y el historial serializan toda la lista: se hace después de soltar para evitar el tirón.
    setTimeout(() => { updateExportPreview(); saveItems({ skipUI: true }); }, 300);
    toast('Orden actualizado y guardado.');
  });

  // --- EXPORTACIÓN ($SM) EN PARTES DE MÁX. 1900 CARACTERES ---
  const SM_LIMIT = 1900;
  let exportParts = [];
  let exportPreviewDirty = true;

  // Mudae pone el último $sm ejecutado al principio de la lista.
  // Se arman las partes en el orden de la lista y se invierten: la parte 1 es la que se pega primero.
  function buildParts() {
    const names = items.map(i => i.text.trim()).filter(Boolean);
    const chunks = [];
    let cur = '';
    for (const n of names) {
      const next = cur ? cur + ' $' + n : '$sm ' + n;
      if (cur && next.length > SM_LIMIT) { chunks.push(cur); cur = '$sm ' + n; }
      else cur = next;
    }
    if (cur) chunks.push(cur);
    return chunks.reverse();
  }

  // Vista corta de una parte: solo los 3 primeros personajes (al copiar va el comando completo).
  function previewPart(t) {
    const names = t.slice(4).split(' $');
    return '$sm ' + names.slice(0, 3).join(' $') + (names.length > 3 ? ' …' : '');
  }

  function updateExportPreview() {
    const box = document.getElementById('exportParts');
    if (!box) return;
    exportParts = buildParts();
    const fc = document.getElementById('smFabCount');
    if (fc) { fc.textContent = exportParts.length; fc.hidden = !exportParts.length; }
    if (!smPanel.classList.contains('open')) {
      exportPreviewDirty = true;
      return;
    }
    exportPreviewDirty = false;
    if (!exportParts.length) { box.innerHTML = '<div class="hint" style="margin-top:10px">Aún no hay personajes para exportar.</div>'; return; }
    const total = exportParts.length;
    box.innerHTML = exportParts.map((t, i) => `
      <div class="part">
        <div class="part-head">
          <div><strong>Parte ${i + 1} de ${total}</strong> <span>${total === 1 ? 'Pégala en Discord' : i === 0 ? 'Pégala primero' : i === total - 1 ? 'Pégala al final' : 'Pégalo despues'}</span></div>
          <div style="display:flex;align-items:center;gap:10px"><span>${t.length} / ${SM_LIMIT}</span><button class="btn small primary" data-part="${i}">Copiar</button></div>
        </div>
        <div class="part-preview">${escapeHTML(previewPart(t))}</div>
        <div class="bar"><i style="width:${Math.min(100, t.length / SM_LIMIT * 100)}%"></i></div>
      </div>`).join('');
  }

  document.getElementById('exportParts').addEventListener('click', e => {
    const btn = e.target.closest('button[data-part]');
    if (!btn) return;
    copyText(exportParts[Number(btn.dataset.part)] || '');
    const old = btn.textContent; btn.textContent = 'Copiado';
    setTimeout(() => { btn.textContent = old; }, 1500);
  });

  const smPanel = document.getElementById('exportEditorSection'), smFab = document.getElementById('toggleExportBtn');
  function setSmOpen(on) {
    smPanel.classList.toggle('open', on);
    smFab.classList.toggle('on', on);
    smFab.setAttribute('aria-expanded', String(on));
    if (on && exportPreviewDirty) updateExportPreview();
  }
  smFab.addEventListener('click', () => setSmOpen(!smPanel.classList.contains('open')));
  document.getElementById('smCloseBtn').addEventListener('click', () => setSmOpen(false));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && smPanel.classList.contains('open') && !document.querySelector('.modal-backdrop.open')) setSmOpen(false); });
  // Cerrar al tocar fuera del panel
  document.addEventListener('pointerdown', e => {
    if (!smPanel.classList.contains('open')) return;
    if (smPanel.contains(e.target) || smFab.contains(e.target)) return;
    if (e.target.closest('.modal-backdrop, .toast')) return;
    setSmOpen(false);
  });

  document.getElementById('exportFormattedBtn').addEventListener('click', () => {
    const txt = exportParts.map((t, i) => `--- Parte ${i + 1} de ${exportParts.length} ---\n${t}`).join('\n\n');
    const url = URL.createObjectURL(new Blob([txt], {type:'text/plain;charset=utf-8'}));
    const a = document.createElement('a'); a.href = url; a.download = 'mudae-sm-comandos.txt'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  // --- PROYECTOS JSON ---
  const saveProjBd = document.getElementById('saveProjBackdrop');
  document.getElementById('exportProjectBtn').addEventListener('click', () => {
    const n = document.getElementById('saveProjName');
    if (!n.value) n.value = 'mudae-' + new Date().toISOString().slice(0, 10);
    saveProjBd.classList.add('open'); n.focus(); n.select();
  });
  document.getElementById('saveProjCancel').addEventListener('click', () => saveProjBd.classList.remove('open'));
  saveProjBd.addEventListener('click', e => { if (e.target === saveProjBd) saveProjBd.classList.remove('open'); });
  document.getElementById('saveProjGo').addEventListener('click', () => {
    const on = id => document.getElementById(id).checked;
    if (!['spItems', 'spLists', 'spWish', 'spPocket', 'spTags'].some(on)) return toast('Elige al menos una sección.');
    const st = currentState(), state = { items: on('spItems') ? st.items : [], nextId: st.nextId };
    if (on('spLists')) { state.lists = st.lists; state.nextListId = st.nextListId; }
    if (on('spWish')) { state.wishlist = st.wishlist; state.nextWishId = st.nextWishId; }
    if (on('spPocket')) state.pocket = st.pocket;
    if (on('spTags')) state.customTags = st.customTags;
    const base = String(document.getElementById('saveProjName').value || '').trim().replace(/\.json$/i, '').replace(/[\\/:*?"<>|]+/g, '_') || 'proyecto';
    const url = URL.createObjectURL(new Blob([JSON.stringify(state)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = base + '.json'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    saveProjBd.classList.remove('open');
  });

  document.getElementById('importProjectBtn').addEventListener('click', () => projectInput.click());
  projectInput.addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const saved = JSON.parse(ev.target.result);
        if (!saved || !Array.isArray(saved.items)) throw new Error("Inválido");
        hydrateState(saved);
        document.getElementById('sortSelect').value = 'manual';
        render(); toast('Proyecto cargado.');
      } catch (err) { toast('Error al leer el archivo.'); }
    };
    reader.readAsText(file);
    projectInput.value = '';
  });


  // --- PESTAÑAS ---
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
    activeTab = t.dataset.tab;
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === t));
    document.getElementById('viewMain').hidden = activeTab !== 'main';
    document.getElementById('viewLists').hidden = activeTab !== 'lists';
    document.getElementById('viewWishlist').hidden = activeTab !== 'wishlist';
    document.getElementById('viewTutorial').hidden = activeTab !== 'tutorial';
    if (activeTab === 'lists') renderLists();
    if (activeTab === 'wishlist') renderWishlist();
    syncPocketVisibility();
  }));

  // --- LISTAS PERSONALIZADAS ---
  const lSel = new Set(); // selección dentro de listas: 'idLista:idPersonaje'
  function miniCard(item, listId) {
    return `<article class="item mini ${tierOf(item)} rk-${rankTier(item)}${listId && lSel.has(listId + ':' + item.id) ? ' selected' : ''}${listId ? '' : ' io-off'}" draggable="true" data-id="${item.id}" data-src="${listId}">
      <div class="image-wrap">
        ${item.image ? `<img referrerpolicy="no-referrer" src="${escapeHTML(item.image)}" loading="lazy" decoding="async" data-image-fallback="hide">` : `<div class="image-placeholder">Sin imagen</div>`}
        <div class="badges">${item.rank ? `<span class="badge rank" title="${escapeHTML(rankTitle(item))}">#${escapeHTML(item.rank)}${rankSparks(item)}</span>` : ''}${item.kakera ? `<span class="badge kakera"><i class="ic ic-gem" aria-hidden="true"></i> ${escapeHTML(fmtNum(item.kakera))}</span>` : ''}</div>
        <div class="card-actions">
          <button class="card-btn" data-act="copy" data-id="${item.id}" title="Copiar nombre"><i class="ic ic-copy" aria-hidden="true"></i></button>
          ${listId ? '' : `<button class="card-btn" data-act="add" data-id="${item.id}" title="Añadir a la lista elegida"><i class="ic ic-plus" aria-hidden="true"></i></button>`}
          ${listId ? `<button class="card-btn" data-act="remove" data-id="${item.id}" data-list="${listId}" title="Quitar de la lista"><i class="ic ic-x" aria-hidden="true"></i></button>` : ''}
        </div>
        <div class="item-name" title="${escapeHTML(item.text)}"><span class="nm">${escapeHTML(item.text) || 'Sin nombre'}</span>${item.series ? `<span class="ser" title="${escapeHTML(item.series)}">${escapeHTML(item.series)}</span>` : ''}</div>${itemTagsHTML(item)}
      </div>${sparksHTML(item, true)}</article>`;
  }

  function pruneSel() {
    [...lSel].forEach(k => { const [l, i] = k.split(':').map(Number); const L = getList(l); if (!L || !L.members.includes(i)) lSel.delete(k); });
  }
  function selCountOf(listId) { return [...lSel].filter(k => k.startsWith(listId + ':')).length; }
  function itemRenderKey(item) {
    return JSON.stringify([item.text, item.image, item.kakera, item.rank, item.series, item.tags, tierOf(item), rankTier(item)]);
  }
  function makeMiniCard(item, listId) {
    const template = document.createElement('template');
    template.innerHTML = miniCard(item, listId).trim();
    const card = template.content.firstElementChild;
    card.dataset.renderKey = itemRenderKey(item);
    return card;
  }
  function unwatchMiniCard(card) {
    if (Number(card.dataset.src)) {
      if (listsIO) listsIO.unobserve(card);
      listsObserved.delete(card);
      listVisible.delete(card);
    } else {
      if (poolIO) poolIO.unobserve(card);
      poolObserved.delete(card);
      poolVisible.delete(card);
    }
  }
  function syncMiniCards(grid, members, listId) {
    const emptyEl = grid.querySelector(listId ? '.dz-empty' : '#poolEmpty');
    const existing = new Map([...grid.children]
      .filter(card => card.matches('.item.mini'))
      .map(card => [Number(card.dataset.id), card]));
    const wanted = new Set(members.map(item => item.id));
    existing.forEach((card, id) => {
      if (!wanted.has(id)) { unwatchMiniCard(card); card.remove(); existing.delete(id); }
    });
    for (const item of members) {
      let card = existing.get(item.id);
      if (!card || card.dataset.renderKey !== itemRenderKey(item)) {
        const fresh = makeMiniCard(item, listId);
        if (card) { unwatchMiniCard(card); card.replaceWith(fresh); }
        card = fresh;
        existing.set(item.id, card);
      }
    }
    let cursor = grid.firstElementChild;
    for (const item of members) {
      const card = existing.get(item.id);
      while (cursor && !cursor.matches('.item.mini')) cursor = cursor.nextElementSibling;
      if (cursor === card) cursor = cursor.nextElementSibling;
      else grid.insertBefore(card, cursor || emptyEl);
    }
    if (emptyEl) emptyEl.hidden = members.length > 0;
  }
  function refreshListSel(onlyListIds = null) {
    const sections = onlyListIds
      ? [...new Set(onlyListIds)].map(id => viewLists.querySelector(`.lcard[data-list="${Number(id)}"]`)).filter(Boolean)
      : viewLists.querySelectorAll('.lcard');
    sections.forEach(sec => {
      const id = Number(sec.dataset.list), n = selCountOf(id);
      const b = sec.querySelector('[data-lact="unsel"]'), a = sec.querySelector('[data-lact="selall"]');
      if (b) { b.hidden = !n; b.textContent = `Quitar seleccionados (${n})`; }
      const total = getList(id) ? getList(id).members.length : 0;
      if (a) a.textContent = n && n === total ? 'Deseleccionar' : 'Seleccionar todo';
    });
    const lbar = document.getElementById('listSelBar');
    if (lbar) {
      lbar.classList.toggle('on', lSel.size > 0);
      const lc = document.getElementById('listSelCount');
      if (lc) lc.textContent = `${lSel.size} selecc.`;
    }
  }
  let poolIO = null, listsIO = null;
  const poolObserved = new WeakSet(), listsObserved = new WeakSet();
  const poolVisible = new Set(), listVisible = new Set();
  let poolSort = 'manual';
  try {
    poolSort = localStorage.getItem('mudae-list-pool-sort') || 'manual';
  } catch (e) {}
  function watchPool() {
    const grid = document.getElementById('poolGrid');
    const cards = grid.querySelectorAll('.item.mini');
    if (!('IntersectionObserver' in window)) { cards.forEach(c => { c.classList.remove('io-off'); poolVisible.add(c); }); return; }
    if (!poolIO) poolIO = new IntersectionObserver(es => es.forEach(en => {
      en.target.classList.toggle('io-off', !en.isIntersecting);
      if (en.isIntersecting) poolVisible.add(en.target); else poolVisible.delete(en.target);
    }), { root: document.getElementById('poolDrop'), rootMargin: '160px 0px' });
    cards.forEach(c => { if (!poolObserved.has(c)) { poolObserved.add(c); poolIO.observe(c); } });
  }
  function watchListCard(card) {
    if (!('IntersectionObserver' in window)) { card.classList.remove('io-off'); listVisible.add(card); return; }
    if (!listsIO) listsIO = new IntersectionObserver(es => es.forEach(en => {
      en.target.classList.toggle('io-off', !en.isIntersecting);
      if (en.isIntersecting) listVisible.add(en.target); else listVisible.delete(en.target);
    }), { rootMargin: '180px 0px' });
    if (!listsObserved.has(card)) { listsObserved.add(card); listsIO.observe(card); }
  }
  function watchListCards() {
    document.querySelectorAll('#listsBox .dropzone .item.mini').forEach(watchListCard);
  }
  function sortItems(itemsToSort, mode) {
    const values = itemsToSort.slice();
    const name = i => (i.text || '').toLocaleLowerCase('es');
    const series = i => (i.series || '').trim().toLocaleLowerCase('es');
    const seriesKey = i => series(i) || `\u0000${i.id}`;
    const counts = new Map();
    if (mode === 'series-desc' || mode === 'series-asc') {
      values.forEach(i => { const key = seriesKey(i); counts.set(key, (counts.get(key) || 0) + 1); });
    }
    values.sort((a, b) => {
      const ka = num(a.kakera), kb = num(b.kakera);
      const ra = a.rank ? num(a.rank) : Infinity, rb = b.rank ? num(b.rank) : Infinity;
      switch (mode) {
        case 'az': return name(a).localeCompare(name(b), 'es');
        case 'za': return name(b).localeCompare(name(a), 'es');
        case 'kakera-desc': return kb - ka || name(a).localeCompare(name(b), 'es');
        case 'kakera-asc': return ka - kb || name(a).localeCompare(name(b), 'es');
        case 'rank-asc': return ra - rb || name(a).localeCompare(name(b), 'es');
        case 'rank-desc': return (ra === rb ? 0 : ra === Infinity ? 1 : rb === Infinity ? -1 : rb - ra) || name(a).localeCompare(name(b), 'es');
        case 'series-az': return series(a).localeCompare(series(b), 'es') || name(a).localeCompare(name(b), 'es');
        case 'series-za': return series(b).localeCompare(series(a), 'es') || name(a).localeCompare(name(b), 'es');
        case 'series-desc': return (counts.get(seriesKey(b)) - counts.get(seriesKey(a))) || series(a).localeCompare(series(b), 'es') || name(a).localeCompare(name(b), 'es');
        case 'series-asc': return (counts.get(seriesKey(a)) - counts.get(seriesKey(b))) || series(a).localeCompare(series(b), 'es') || name(a).localeCompare(name(b), 'es');
        default: return 0;
      }
    });
    return values;
  }
  function renderListHeader(l, count) {
    const nsel = selCountOf(l.id);
    return `<h3>${escapeHTML(l.name)} <span class="hint">${count}</span></h3>
      <div class="lhead-actions">
        <select class="sort-select lhead-sort" data-lsort="${l.id}" aria-label="Ordenar lista ${escapeHTML(l.name)}">
          <option value="manual" ${l.sort === 'manual' ? 'selected' : ''}>Orden manual</option>
          <option value="az" ${l.sort === 'az' ? 'selected' : ''}>Nombre: A–Z</option>
          <option value="za" ${l.sort === 'za' ? 'selected' : ''}>Nombre: Z–A</option>
          <option value="kakera-desc" ${l.sort === 'kakera-desc' ? 'selected' : ''}>Kakera (mayor a menor)</option>
          <option value="kakera-asc" ${l.sort === 'kakera-asc' ? 'selected' : ''}>Kakera (menor a mayor)</option>
          <option value="rank-asc" ${l.sort === 'rank-asc' ? 'selected' : ''}>Rank: mejor a peor</option>
          <option value="rank-desc" ${l.sort === 'rank-desc' ? 'selected' : ''}>Rank: peor a mejor</option>
          <option value="series-az" ${l.sort === 'series-az' ? 'selected' : ''}>Serie: A–Z</option>
          <option value="series-za" ${l.sort === 'series-za' ? 'selected' : ''}>Serie: Z–A</option>
          <option value="series-desc" ${l.sort === 'series-desc' ? 'selected' : ''}>Serie: más personajes</option>
          <option value="series-asc" ${l.sort === 'series-asc' ? 'selected' : ''}>Serie: menos personajes</option>
        </select>
        <button class="btn small" data-lact="selall" data-list="${l.id}">${nsel && nsel === count ? 'Deseleccionar' : 'Seleccionar todo'}</button>
        <button class="btn small" data-lact="copyall" data-list="${l.id}" title="Copia los nombres de toda la lista separados por ' $'">Copiar todos</button>
        <button class="btn small danger" data-lact="unsel" data-list="${l.id}" ${nsel ? '' : 'hidden'}>Quitar seleccionados (${nsel})</button>
        <button class="btn small" data-lact="random" data-list="${l.id}" title="Elige al azar un personaje que aún no está en esta lista">Personaje aleatorio</button>
        <button class="btn small" data-lact="export" data-list="${l.id}" title="Exportar esta lista como PDF o imagen"><i class="ic ic-export" aria-hidden="true"></i> Exportar</button>
        <button class="btn small" data-lact="rename" data-list="${l.id}">Renombrar</button>
        <button class="btn small danger" data-lact="delete" data-list="${l.id}">Eliminar lista</button>
      </div>`;
  }
  function renderListSection(listItem) {
    const section = refreshListHeader(listItem);
    if (!section) return false;
    const zone = section.querySelector('.dropzone');
    const members = listItem.members.map(getItem).filter(Boolean);
    syncMiniCards(zone, members, listItem.id);
    refreshDropZoneEmpty(zone);
    zone.querySelectorAll('.item.mini').forEach(watchListCard);
    refreshListSel([listItem.id]);
    return true;
  }
  function renderTargetListSelect() {
    const target = document.getElementById('targetList');
    const previous = target.value;
    target.innerHTML = lists.map(l => `<option value="${l.id}">${escapeHTML(l.name)}</option>`).join('') || '<option value="">Crea una lista primero</option>';
    if (previous && getList(previous)) target.value = previous;
  }
  function renderLists({ poolOnly = false, skipPool = false } = {}) {
    computeCuts(); pruneSel();
    if (!poolOnly) renderTargetListSelect();

    if (!skipPool) {
      const poolGrid = document.getElementById('poolGrid');
      let poolEmpty = document.getElementById('poolEmpty');
      if (!poolEmpty) {
        poolEmpty = document.createElement('div');
        poolEmpty.className = 'hint';
        poolEmpty.id = 'poolEmpty';
        poolEmpty.style.gridColumn = '1/-1';
        poolEmpty.textContent = 'Sin personajes.';
        poolGrid.appendChild(poolEmpty);
      }
      const poolItems = poolSort === 'manual' ? items.slice() : sortItems(items, poolSort);
      syncMiniCards(poolGrid, poolItems, 0);
      document.getElementById('poolSort').value = poolSort;
      filterPool();
      watchPool();
      syncEnhancedSelect(document.getElementById('poolSort'));
    }
    if (poolOnly) return;

    const box = document.getElementById('listsBox');
    const existing = new Map([...box.children]
      .filter(sec => sec.matches('.lcard'))
      .map(sec => [Number(sec.dataset.list), sec]));
    const ordered = lists.slice();
    const wanted = new Set(ordered.map(l => l.id));
    existing.forEach((sec, id) => {
      if (!wanted.has(id)) { sec.remove(); existing.delete(id); }
    });
    let empty = box.querySelector(':scope > .empty');
    if (!ordered.length) {
      if (!empty) {
        empty = document.createElement('div');
        empty.className = 'empty';
        empty.innerHTML = '<strong>Aún no hay listas</strong>Crea una con un nombre, por ejemplo «Favoritos».';
        box.appendChild(empty);
      }
      refreshListSel();
      enhanceSortSelects(box);
      syncEnhancedSelect(document.getElementById('poolSort'));
      return;
    }
    if (empty) empty.remove();
    let cursor = box.firstElementChild;
    for (const l of ordered) {
      const mem = l.members.map(getItem).filter(Boolean);
      let section = existing.get(l.id);
      if (!section) {
        const template = document.createElement('template');
        template.innerHTML = `<section class="panel lcard" data-list="${l.id}"><div class="lhead"></div><div class="dropzone mgrid" data-list="${l.id}"><div class="hint dz-empty">Arrastra personajes aquí</div></div></section>`;
        section = template.content.firstElementChild;
        existing.set(l.id, section);
      }
      section.querySelector('.lhead').innerHTML = renderListHeader(l, mem.length);
      syncMiniCards(section.querySelector('.dropzone'), mem, l.id);
      if (cursor === section) cursor = cursor.nextElementSibling;
      else box.insertBefore(section, cursor);
    }
    refreshListSel();
    watchListCards();
    enhanceSortSelects(box);
    if (skipPool) syncEnhancedSelect(document.getElementById('poolSort'));
  }

  function refreshListHeader(listItem) {
    const section = viewLists.querySelector(`.lcard[data-list="${Number(listItem.id)}"]`);
    if (!section) return null;
    section.querySelector('.lhead').innerHTML = renderListHeader(listItem, listItem.members.length);
    enhanceSortSelects(section);
    return section;
  }

  function refreshDropZoneEmpty(zone) {
    const empty = zone && zone.querySelector('.dz-empty');
    if (empty) empty.hidden = !!zone.querySelector('.item.mini');
  }

  function removeListCardNode(card) {
    unwatchMiniCard(card);
    card.remove();
  }

  function createList() {
    const input = document.getElementById('newListName');
    const name = input.value.trim();
    if (!name) return toast('Escribe un nombre para la lista.');
    lists.push({ id: nextListId++, name, members: [] });
    input.value = '';
    saveItems({ skipUI: true });
    renderLists({ skipPool: true });
  }
  document.getElementById('newListBtn').addEventListener('click', createList);
  document.getElementById('newListName').addEventListener('keydown', e => { if (e.key === 'Enter') createList(); });
  const poolTags = new Set();
  const poolTagBtn = document.getElementById('poolTagBtn'), poolTagMenu = document.getElementById('poolTagMenu');
  function renderPoolTagMenu() {
    const counts = new Map();
    items.forEach(it => (it.tags || []).forEach(t => counts.set(t, (counts.get(t) || 0) + 1)));
    [...poolTags].forEach(t => { if (!counts.has(t)) poolTags.delete(t); });
    const tags = [...counts].sort((a, b) => a[0].localeCompare(b[0], 'es', { sensitivity: 'base' }));
    poolTagMenu.innerHTML = tags.length
      ? `<div class="pool-tag-head"><b>Etiquetas</b><button type="button" class="fl" data-clear>Limpiar</button></div><div class="pool-tag-list">${tags.map(([t, n]) => `<button type="button" class="tag-filter${poolTags.has(t) ? ' on' : ''}" data-tag="${escapeHTML(t)}" aria-pressed="${poolTags.has(t)}">${escapeHTML(t)} · ${n}</button>`).join('')}</div>`
      : '<div class="hint">Aún no hay etiquetas. Créalas en Principal.</div>';
    poolTagBtn.classList.toggle('on', poolTags.size > 0);
    poolTagBtn.dataset.count = poolTags.size || '';
  }
  poolTagBtn.addEventListener('click', () => {
    const open = poolTagMenu.hidden;
    if (open) renderPoolTagMenu();
    poolTagMenu.hidden = !open;
    poolTagBtn.setAttribute('aria-expanded', String(open));
  });
  poolTagMenu.addEventListener('click', e => {
    if (e.target.closest('[data-clear]')) poolTags.clear();
    else { const b = e.target.closest('[data-tag]'); if (!b) return; poolTags.has(b.dataset.tag) ? poolTags.delete(b.dataset.tag) : poolTags.add(b.dataset.tag); }
    renderPoolTagMenu(); filterPool();
  });
  document.addEventListener('click', e => { if (!poolTagMenu.hidden && !e.target.closest('.pool-find')) { poolTagMenu.hidden = true; poolTagBtn.setAttribute('aria-expanded', 'false'); } });
  function filterPool() {
    const q = document.getElementById('poolSearch').value.trim().toLowerCase();
    let vis = 0;
    document.querySelectorAll('#poolGrid .item.mini').forEach(c => {
      const it = getItem(c.dataset.id);
      const show = !!it && (!q || (it.text || '').toLowerCase().includes(q) || (it.series || '').toLowerCase().includes(q)) && [...poolTags].every(t => (it.tags || []).includes(t));
      c.hidden = !show;
      if (show) vis++;
    });
    const emp = document.getElementById('poolEmpty');
    if (emp) emp.hidden = vis > 0;
  }
  function sortListMembers(l, mode) {
    l.sort = mode;
    if (mode !== 'manual') l.members = sortItems(l.members.map(getItem).filter(Boolean), mode).map(item => item.id);
  }
  const viewLists = document.getElementById('viewLists');
  document.getElementById('poolSearch').addEventListener('input', filterPool);
  document.getElementById('poolSort').addEventListener('change', e => {
    poolSort = e.target.value;
    try { localStorage.setItem('mudae-list-pool-sort', poolSort); } catch (err) {}
    renderLists({ poolOnly: true });
  });
  viewLists.addEventListener('change', e => {
    if (e.target.id === 'poolSort') return;
    const select = e.target.closest('select[data-lsort]');
    if (!select) return;
    const l = getList(select.dataset.lsort);
    if (!l) return;
    sortListMembers(l, select.value);
    saveItems({ skipUI: true });
    if (!renderListSection(l)) renderLists({ skipPool: true });
  });

  viewLists.addEventListener('click', async e => {
    const cb = e.target.closest('button[data-act]');
    if (cb) {
      const item = getItem(cb.dataset.id);
      if (cb.dataset.act === 'copy' && item) copyText(item.text);
      if (cb.dataset.act === 'add') {
        const l = getList(document.getElementById('targetList').value);
        if (!l) return toast('Crea una lista primero.');
        if (l.members.includes(Number(cb.dataset.id))) return toast('Ya está en esa lista.');
        l.members.push(Number(cb.dataset.id));
        sortListMembers(l, l.sort || 'manual');
        saveItems({ skipUI: true });
        if (!renderListSection(l)) renderLists({ skipPool: true });
        toast(`Añadido a "${l.name}"`);
      }
      if (cb.dataset.act === 'remove') {
        const l = getList(cb.dataset.list);
        if (l) {
          const id = Number(cb.dataset.id);
          l.members = l.members.filter(m => m !== id);
          lSel.delete(l.id + ':' + id);
          saveItems({ skipUI: true });
          if (!renderListSection(l)) renderLists({ skipPool: true });
        }
      }
      return;
    }
    const card = e.target.closest('.dropzone .item.mini');
    if (card && !e.target.closest('button')) {
      if (Date.now() - lastDragEnd < 260) return;
      const key = card.dataset.src + ':' + card.dataset.id;
      if (lSel.has(key)) lSel.delete(key); else lSel.add(key);
      card.classList.toggle('selected', lSel.has(key));
      refreshListSel();
      return;
    }
    const lb = e.target.closest('button[data-lact]');
    if (!lb) return;
    const l = getList(lb.dataset.list);
    if (!l) return;
    if (lb.dataset.lact === 'copyall') {
      const names = l.members.map(getItem).filter(Boolean).map(i => i.text);
      names.length ? copyText(names.join(' $')) : toast('La lista está vacía.');
      return;
    }
    if (lb.dataset.lact === 'selall') {
      const all = l.members.length && selCountOf(l.id) === l.members.length;
      const section = lb.closest('.lcard');
      l.members.forEach(m => {
        const key = l.id + ':' + m;
        if (all) lSel.delete(key); else lSel.add(key);
        const card = section.querySelector(`.dropzone .item[data-id="${m}"]`);
        if (card) card.classList.toggle('selected', !all);
      });
      refreshListHeader(l);
      refreshListSel([l.id]);
      return;
    }
    if (lb.dataset.lact === 'unsel') {
      const ids = l.members.filter(m => lSel.has(l.id + ':' + m));
      l.members = l.members.filter(m => !ids.includes(m));
      ids.forEach(m => lSel.delete(l.id + ':' + m));
      saveItems({ skipUI: true });
      if (!renderListSection(l)) renderLists({ skipPool: true });
      toast(`${ids.length} quitados de "${l.name}"`); return;
    }
    if (lb.dataset.lact === 'random') { spotlight(null, l.id); return; }
    if (lb.dataset.lact === 'rename') {
      const name = (await promptInPage('Nuevo nombre de la lista:', l.name) || '').trim();
      if (name) {
        l.name = name;
        saveItems({ skipUI: true });
        renderTargetListSelect();
        if (!renderListSection(l)) renderLists({ skipPool: true });
      }
    } else if (lb.dataset.lact === 'delete' && await ask(`¿Eliminar la lista "${l.name}"? Los personajes no se borran.`)) {
      lists = lists.filter(x => x.id !== l.id);
      saveItems({ skipUI: true });
      renderLists({ skipPool: true });
    }
  });

  // Arrastre dentro de listas: igual que en la pestaña principal
  // (varios seleccionados a la vez, las tarjetas se reacomodan mientras arrastras)
  let lDrag = null, lHoverId = null, lHoverCard = null, lHoverTimer = null, lOverZone = null;
  const lDragCleanup = new Set();
  let lMoveRaf = 0, lMoveToken = 0, pendingListMove = null;
  const dropZone = e => e.target.closest('.dropzone, #poolDrop');
  const zoneCards = z => [...z.querySelectorAll('.item.mini')];
  function cancelQueuedListMove() {
    lMoveToken++;
    if (lMoveRaf) cancelAnimationFrame(lMoveRaf);
    lMoveRaf = 0;
    pendingListMove = null;
  }
  function scheduleListMove(zone, target) {
    pendingListMove = { zone, target };
    if (lMoveRaf) return;
    const token = ++lMoveToken;
    const flush = () => {
      if (token !== lMoveToken) return;
      lMoveRaf = 0;
      const move = pendingListMove;
      pendingListMove = null;
      if (move && lDrag && move.zone.contains(move.target)) lMoveToTarget(move.zone, move.target);
    };
    if (document.visibilityState === 'hidden') queueMicrotask(flush);
    else lMoveRaf = requestAnimationFrame(flush);
  }
  function lClearHover() {
    cancelQueuedListMove();
    clearTimeout(lHoverTimer); lHoverTimer = null; lHoverId = null;
    if (lHoverCard) lHoverCard.classList.remove('over');
    lHoverCard = null;
  }
  function lMoveToTarget(zone, target) {
    cancelQueuedListMove();
    if (!lDrag || !target || !target.isConnected) return;
    const nodes = lDrag.nodes.filter(card => zone.contains(card));
    if (!nodes.length || nodes.includes(target)) return;
    const movingDown = !!(nodes[0].compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING);
    const rangeStart = movingDown ? nodes[0] : target;
    const rangeEnd = movingDown ? target : nodes[nodes.length - 1];
    const visible = new Set([...listVisible].filter(card => {
      if (!card.isConnected || !zone.contains(card)) return false;
      const afterStart = card === rangeStart || !!(rangeStart.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING);
      const beforeEnd = card === rangeEnd || !!(card.compareDocumentPosition(rangeEnd) & Node.DOCUMENT_POSITION_FOLLOWING);
      return afterStart && beforeEnd;
    }));
    for (const card of [target, ...nodes]) {
      if (!visible.has(card)) card.classList.remove('io-off');
      visible.add(card);
    }
    const movingNodes = new Set(nodes);
    const candidates = [...visible]
      .filter(card => !movingNodes.has(card))
      .sort((a, b) => {
        const position = a.compareDocumentPosition(b);
        if (position & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
        if (position & Node.DOCUMENT_POSITION_PRECEDING) return 1;
        return 0;
      });
    const maxAnimatedCards = 24;
    const targetIndex = candidates.indexOf(target);
    const start = targetIndex < 0
      ? 0
      : Math.max(0, Math.min(targetIndex - Math.floor(maxAnimatedCards / 2), candidates.length - maxAnimatedCards));
    const visibleCards = candidates.length > maxAnimatedCards
      ? candidates.slice(start, start + maxAnimatedCards)
      : candidates;
    const old = new Map(visibleCards.map(card => [card.dataset.id, card.getBoundingClientRect()]));
    if (movingDown) target.after(...nodes); else target.before(...nodes);
    flipCards(visibleCards, old);
    target.classList.remove('over');
  }
  viewLists.addEventListener('dragstart', e => {
    const c = e.target.closest('.item.mini');
    if (!c) return;
    const id = Number(c.dataset.id), src = Number(c.dataset.src);
    let ids = [id];
    if (src && lSel.has(src + ':' + id) && getList(src)) ids = getList(src).members.filter(m => lSel.has(src + ':' + m));
    const sourceZone = src
      ? viewLists.querySelector(`.dropzone[data-list="${src}"]`)
      : document.getElementById('poolGrid');
    const drag = {
      ids,
      src,
      nodes: ids.map(itemId => sourceZone && sourceZone.querySelector(`.item[data-id="${itemId}"]`)).filter(Boolean)
    };
    lDrag = drag;
    lDragCleanup.clear();
    drag.nodes.forEach(node => lDragCleanup.add(node));
    setTimeout(() => {
      if (lDrag !== drag) return;
      drag.nodes.forEach(node => node.classList.add('dragging'));
    }, 0);
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData('text/plain', JSON.stringify(ids));
    startDragGhost(e, c);
    setTimeout(() => { if (lDrag === drag) showDragOverlay(listCtl); }, 0);
  });
  viewLists.addEventListener('dragover', e => {
    const z = dropZone(e);
    if (!lDrag || !z) return;
    const target = e.target.closest('.item.mini');
    const same = z.classList.contains('dropzone') && Number(z.dataset.list) === lDrag.src;
    if (same) {
      if (lOverZone) { lOverZone.classList.remove('over'); lOverZone = null; }
      if (!target || !z.contains(target) || lDrag.ids.includes(Number(target.dataset.id))) { e.preventDefault(); return; }
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      const tid = Number(target.dataset.id);
      if (lHoverId === tid) return;
      lClearHover(); lHoverId = tid; lHoverCard = target; target.classList.add('over');
      const fast = Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0) > 12;
      if (fast) scheduleListMove(z, target);
      else lHoverTimer = setTimeout(() => { lHoverTimer = null; lMoveToTarget(z, target); }, 140);
      return;
    }
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    if (lOverZone && lOverZone !== z) lOverZone.classList.remove('over');
    lOverZone = z;
    if (!z.classList.contains('over')) z.classList.add('over');
    if (target && z.contains(target) && lHoverId !== Number(target.dataset.id)) {
      lClearHover(); lHoverId = Number(target.dataset.id); lHoverCard = target; target.classList.add('over');
    }
  });
  viewLists.addEventListener('dragleave', e => {
    const z = dropZone(e);
    if (z && z.classList.contains('over')) {
      const r = z.getBoundingClientRect();
      const inside = e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom;
      if (!inside && !z.contains(e.relatedTarget)) {
        z.classList.remove('over');
        if (lOverZone === z) lOverZone = null;
      }
    }
    const c = e.target.closest('.item.mini');
    if (c && !c.contains(e.relatedTarget)) {
      if (lHoverCard === c || lHoverId === Number(c.dataset.id)) lClearHover();
      else c.classList.remove('over');
    }
  });
  viewLists.addEventListener('dragend', () => {
    lastDragEnd = Date.now();
    endLightDrag(); lPick = null;
    const cleanupNodes = new Set([...lDragCleanup, lHoverCard, lOverZone].filter(Boolean));
    lClearHover();
    const d = lDrag; lDrag = null;
    cleanupNodes.forEach(node => node.classList.remove('dragging', 'over'));
    lDragCleanup.clear();
    lOverZone = null;
    if (d && d.src) {
      const l = getList(d.src), z = viewLists.querySelector(`.dropzone[data-list="${d.src}"]`);
      if (l && z) {
        const order = zoneCards(z).map(c => Number(c.dataset.id));
        if (order.length && order.join() !== l.members.join()) {
          l.members = order;
          l.sort = 'manual';
          const sortSelect = z.closest('.lcard').querySelector('[data-lsort]');
          if (sortSelect) { sortSelect.value = 'manual'; syncEnhancedSelect(sortSelect); }
          saveItems({ skipUI: true });
          toast('Orden actualizado y guardado.');
        }
      }
    }
  });
  viewLists.addEventListener('drop', e => {
    const z = dropZone(e);
    if (!lDrag || !z) return;
    e.preventDefault();
    lDropAt(z, e.target.closest('.item.mini'));
  });
  function lDropAt(z, tgtCard) {
    const { ids, src, nodes } = lDrag;
    const same = z.classList.contains('dropzone') && Number(z.dataset.list) === src;
    if (same) {
      const t = tgtCard;
      if (t && z.contains(t) && !ids.includes(Number(t.dataset.id))) lMoveToTarget(z, t);
      return; // el orden se guarda en dragend
    }
    lDrag = null;
    if (!src && z.id === 'poolDrop') return;
    const s = src ? getList(src) : null;
    const changedListIds = [];
    let needsFullRender = false;
    if (z.id === 'poolDrop') {
      if (s) {
        s.members = s.members.filter(m => !ids.includes(m));
        ids.forEach(m => lSel.delete(src + ':' + m));
        nodes.forEach(removeListCardNode);
        const sourceSection = refreshListHeader(s);
        if (sourceSection) refreshDropZoneEmpty(sourceSection.querySelector('.dropzone'));
        else needsFullRender = true;
        changedListIds.push(s.id);
      }
    } else {
      const dest = getList(z.dataset.list);
      if (!dest) return;
      dest.sort = 'manual';
      const tgt = tgtCard;
      const before = tgt && z.contains(tgt) ? Number(tgt.dataset.id) : null;
      if (s) {
        s.members = s.members.filter(m => !ids.includes(m));
        ids.forEach(m => lSel.delete(src + ':' + m));
        nodes.forEach(removeListCardNode);
        const sourceSection = refreshListHeader(s);
        if (sourceSection) refreshDropZoneEmpty(sourceSection.querySelector('.dropzone'));
        else needsFullRender = true;
        changedListIds.push(s.id);
      }
      dest.members = dest.members.filter(m => !ids.includes(m));
      const idx = before !== null ? dest.members.indexOf(before) : -1;
      dest.members.splice(idx < 0 ? dest.members.length : idx, 0, ...ids);
      const destSection = refreshListHeader(dest);
      if (destSection) {
        const zone = destSection.querySelector('.dropzone');
        ids.forEach(id => {
          const existing = zone.querySelector(`.item.mini[data-id="${id}"]`);
          if (existing) removeListCardNode(existing);
        });
        const beforeCard = before !== null && !ids.includes(before)
          ? zone.querySelector(`.item.mini[data-id="${before}"]`)
          : null;
        const fragment = document.createDocumentFragment();
        const newCards = ids.map(getItem).filter(Boolean).map(item => makeMiniCard(item, dest.id));
        newCards.forEach(card => fragment.appendChild(card));
        zone.insertBefore(fragment, beforeCard);
        newCards.forEach(watchListCard);
        refreshDropZoneEmpty(zone);
      } else {
        needsFullRender = true;
      }
      changedListIds.push(dest.id);
    }
    if (needsFullRender) renderLists();
    else refreshListSel(changedListIds);
    saveItems({ skipUI: true });
  }
  // Arrastre ligero en Listas: capa transparente + marcador; el movimiento real ocurre una sola vez al soltar
  let lPick = null;
  const lNearest = (cards, x, y, maxD) => {
    let best = null, bd = Infinity, br = null;
    for (const c of cards) {
      if (c.hidden) continue;
      const r = c.getBoundingClientRect();
      const dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom);
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = c; br = r; }
    }
    return best && bd <= maxD * maxD ? { el: best, r: br } : null;
  };
  function lZoneAt(x, y) {
    for (const z of viewLists.querySelectorAll('.dropzone, #poolDrop')) {
      const r = z.getBoundingClientRect();
      if (r.width && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return z;
    }
    return null;
  }
  const listCtl = {
    over(e) {
      if (!lDrag) return;
      const z = lZoneAt(e.clientX, e.clientY);
      if (lOverZone && lOverZone !== z) { lOverZone.classList.remove('over'); lOverZone = null; }
      lPick = null;
      if (!z) { hideDropMarker(); return; }
      const isPool = z.id === 'poolDrop';
      if (isPool && !lDrag.src) { hideDropMarker(); return; } // soltar en Personajes lo que viene de Personajes: no hace nada
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      if (isPool) { if (lOverZone !== z) { z.classList.add('over'); lOverZone = z; } hideDropMarker(); return; } // el panel no ordena: sin barra
      const same = z.classList.contains('dropzone') && Number(z.dataset.list) === lDrag.src;
      const all = zoneCards(z);
      const cards = all.filter(c => !lDrag.ids.includes(Number(c.dataset.id)));
      const near = lNearest(same ? all : cards, e.clientX, e.clientY, same ? 1e6 : 160);
      if (same) {
        // sobre la propia tarjeta agarrada: se queda donde estaba
        if (!near || lDrag.ids.includes(Number(near.el.dataset.id))) { hideDropMarker(); return; }
        lPick = { z, card: near.el };
        const first = lDrag.nodes[0];
        placeDropMarker(near.el, !!(first && (first.compareDocumentPosition(near.el) & Node.DOCUMENT_POSITION_FOLLOWING)));
        return;
      }
      if (lOverZone !== z) { z.classList.add('over'); lOverZone = z; }
      if (!near) { hideDropMarker(); return; }
      const after = e.clientX > near.r.left + near.r.width / 2;
      lPick = { z, card: after ? (cards[cards.indexOf(near.el) + 1] || null) : near.el };
      placeDropMarker(near.el, after);
    },
    drop(e) {
      if (!lDrag) return;
      const pick = lPick; lPick = null;
      const z = pick ? pick.z : lZoneAt(e.clientX, e.clientY);
      hideDropMarker();
      if (lOverZone) { lOverZone.classList.remove('over'); lOverZone = null; }
      if (!z) return;
      e.preventDefault();
      lDropAt(z, pick ? pick.card : null);
      endLightDrag();
    }
  };

  // --- GUARDAR / CARGAR LISTAS (por nombre de personaje) ---
  document.getElementById('saveListsBtn').addEventListener('click', () => {
    if (!lists.length) return toast('No hay listas para guardar.');
    const data = { type: 'mudae-listas', lists: lists.map(l => ({ name: l.name, members: l.members.map(getItem).filter(Boolean).map(i => ({ name: i.text, image: i.image || '', kakera: i.kakera || '', rank: i.rank || '' })) })) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'listas_mudae.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  const listsInput = document.getElementById('listsInput');
  document.getElementById('loadListsBtn').addEventListener('click', () => listsInput.click());
  listsInput.addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const data = JSON.parse(ev.target.result);
        if (!data || !Array.isArray(data.lists)) throw new Error('Inválido');
        const key = t => String(t || '').trim().toLowerCase();
        let added = 0, merged = 0, created = 0, filled = 0;
        data.lists.forEach(l => {
          const name = String(l.name || '').trim();
          if (!name) return;
          const ids = (l.members || []).map(m => {
            const o = typeof m === 'string' ? { name: m } : (m || {});
            const nm = String(o.name || '').trim();
            if (!nm) return null;
            const img = String(o.image || '').trim(), ka = digitsOnly(o.kakera), rk = o.rank ? fmtNum(o.rank) : '';
            let it = items.find(i => key(i.text) === key(nm));
            if (!it) {
              it = { id: nextId++, text: nm, image: img, kakera: ka, rank: rk, series: '', value: '', selected: false };
              items.push(it); created++;
            } else {
              let f = false;
              if (!it.image && img) { it.image = img; f = true; }
              if (!it.kakera && ka) { it.kakera = ka; f = true; }
              if (!it.rank && rk) { it.rank = rk; f = true; }
              if (f) filled++;
            }
            return it.id;
          }).filter(id => id !== null);
          let target = lists.find(x => key(x.name) === key(name));
          if (target) merged++; else { target = { id: nextListId++, name, members: [] }; lists.push(target); added++; }
          ids.forEach(id => { if (!target.members.includes(id)) target.members.push(id); });
        });
        render();
        toast(`Listas nuevas: ${added} · combinadas: ${merged}` + (created ? ` · ${created} personajes creados` : '') + (filled ? ` · ${filled} completados` : ''));
      } catch (err) { toast('Error al leer el archivo de listas.'); }
    };
    reader.readAsText(file);
    listsInput.value = '';
  });

  // --- VERIFICAR LISTA (acepta $mmsii-k, $mmsii-kr, $mmsa+-k, $mmsa+-kr y $sm) ---
  const verifyBackdrop = document.getElementById('verifyBackdrop');
  const norm = normName;
  let verifySource = 'main';
  const verifyItems = () => verifySource === 'wishlist' ? wishlist : items;
  function coverageHTML() {
    const source = verifyItems();
    const n = source.length;
    if (!n) return '<span class="vchip">Esta lista está vacía; puedes añadir los personajes de la salida.</span>';
    const c = f => source.filter(i => i[f]).length;
    return [
      ['<i class="ic ic-image" aria-hidden="true"></i>', 'imagen', c('image')],
      ['<i class="ic ic-gem" aria-hidden="true"></i>', 'kakera', c('kakera')],
      ['', 'rank', c('rank')],
      ['', 'serie', c('series')]
    ].map(([ico, what, have]) => `<span class="vchip ${have === n ? 'ok' : 'warn'}">${have === n ? '<i class="ic ic-check" aria-hidden="true"></i>' : '<i class="ic ic-warn" aria-hidden="true"></i>'} ${ico ? `${ico} ` : ''}${what} ${have}/${n}${have < n ? ` (faltan ${n - have})` : ''}</span>`).join('');
  }
  function refreshCoverage() { document.getElementById('verifyCoverage').innerHTML = coverageHTML(); }
  function openVerify(source) {
    verifySource = source;
    document.getElementById('verifyTitle').textContent = source === 'wishlist' ? 'Verificar lista de deseados' : 'Verificar lista';
    document.getElementById('verifyHint').textContent = source === 'wishlist'
      ? 'Pega la salida de $wlsii-a-kr o comandos $wish para comparar faltantes, sobrantes y datos de la lista de deseados.'
      : 'Pega la salida de cualquiera de estos comandos (o varias juntas) y se compara con Principal: faltantes, sobrantes y datos distintos.';
    document.getElementById('verifyText').placeholder = source === 'wishlist'
      ? 'Pega la salida de $wlsii-a-kr o comandos $wish...'
      : '#1,072 - Ghostface 268 ka - https://...\n#1,072 - Ghostface - Scream 268 ka\no $sm Personaje 1 $Personaje 2';
    document.getElementById('verifyResults').innerHTML = '';
    refreshCoverage();
    verifyBackdrop.classList.add('open');
  }
  document.getElementById('verifyBtn').addEventListener('click', () => openVerify('main'));
  document.getElementById('wishVerifyBtn').addEventListener('click', () => openVerify('wishlist'));
  document.getElementById('verifyCloseBtn').addEventListener('click', () => verifyBackdrop.classList.remove('open'));
  verifyBackdrop.addEventListener('click', e => { if (e.target === verifyBackdrop) verifyBackdrop.classList.remove('open'); });

  function detectKind(st) {
    if (st.rank && st.series) return '$mmsa+-kr';
    if (st.rank) return '$mmsii-kr';
    if (st.series) return '$mmsa+-k';
    if (st.kakera || st.image) return '$mmsii-k';
    return '$sm (solo nombres)';
  }

  let verifyMissing = [];
  function runVerify() {
    const source = verifyItems();
    let raw = document.getElementById('verifyText').value.trim();
    const mode = document.getElementById('verifyMode').value;
    if (mode === 'sm' && raw && !/^\$sm\s/.test(raw)) raw = '$sm ' + raw;
    const pasted = parseImportBlock(raw).filter(p => p && p.text);
    refreshCoverage();
    if (!pasted.length) return toast('Pega una lista para verificar.');

    // juntar por nombre (se pueden pegar varios comandos a la vez)
    const map = new Map(), order = [];
    pasted.forEach(p => {
      const k = norm(p.text);
      if (!map.has(k)) { map.set(k, { ...p }); order.push(k); return; }
      const m = map.get(k);
      ['kakera', 'rank', 'series', 'image'].forEach(f => { if (!m[f] && p[f]) m[f] = p[f]; });
    });
    const st = { lines: pasted.length, kakera: 0, rank: 0, series: 0, image: 0 };
    map.forEach(m => ['kakera', 'rank', 'series', 'image'].forEach(f => { if (m[f]) st[f]++; }));

    const inPage = new Set(source.map(i => norm(i.text)));
    verifyMissing = order.filter(k => !inPage.has(k)).map(k => map.get(k));
    const extra = source.filter(i => !map.has(norm(i.text)));

    // datos distintos o incompletos
    const diffs = [];
    source.forEach(it => {
      const p = map.get(norm(it.text)); if (!p) return;
      const ch = [];
      if (p.kakera && digitsOnly(p.kakera) !== digitsOnly(it.kakera)) ch.push({ f: 'kakera', t: `Kakera ${it.kakera || '—'} → ${p.kakera}` });
      if (p.rank && digitsOnly(p.rank) !== digitsOnly(it.rank)) ch.push({ f: 'rank', t: `# ${it.rank || '—'} → ${p.rank}` });
      if (p.series && p.series !== it.series) ch.push({ f: 'series', t: `${it.series || '—'} → ${p.series}` });
      if (p.image) {
        const curImg = (it.image || '').trim(), newImg = p.image.trim();
        if (!curImg) ch.push({ f: 'image', t: 'sin imagen → se completa' });
        else if (curImg !== newImg) ch.push({ f: 'image', t: 'imagen distinta → se actualiza' });
      }
      if (ch.length) diffs.push({ it, p, ch });
    });

    // orden
    const pageKeys = source.filter(i => map.has(norm(i.text))).map(i => norm(i.text));
    const pastedKeys = order.filter(k => inPage.has(k));

    const box = document.getElementById('verifyResults');
    const detected = `<div class="vstat vfull"><span class="vchip">Detectado: ${detectKind(st)}</span><span class="vchip">${st.lines} líneas</span><span class="vchip"><i class="ic ic-gem" aria-hidden="true"></i> ${st.kakera}</span><span class="vchip">Rank: ${st.rank}</span><span class="vchip">Series: ${st.series}</span><span class="vchip"><i class="ic ic-image" aria-hidden="true"></i> ${st.image}</span></div>`;
    const expect = { k: ['kakera', '$mmsii-k'], kr: ['rank', '$mmsii-kr'], series: ['series', '$mmsa+-k'] }[mode];
    const warn = expect && !st[expect[0]] ? `<div class="vwarn">No encontré ${expect[0] === 'rank' ? 'ranks (#)' : expect[0] === 'series' ? 'series' : 'kakera'} en lo que pegaste. ¿Seguro que es la salida de ${expect[1]}? Si tu formato es distinto, elige "Detectar automáticamente".</div>` : '';

    const allGood = !verifyMissing.length && !extra.length && !diffs.length;
    let html = detected + warn;
    if (allGood) {
      html += `<div class="vok"><i class="ic ic-check" aria-hidden="true"></i> La página coincide con lo que pegaste (${pastedKeys.length} personajes)</div>`;
    } else {
      html += `<div class="hint" style="margin-top:6px">Pegados: ${map.size} · Lista: ${source.length}</div>
      <div class="vcols">
        <div class="vbox"><h3>Faltan en la página (${verifyMissing.length})</h3>
          <div class="vlist">${verifyMissing.map(p => `<span>${escapeHTML(p.text)}</span>`).join('') || '<span class="hint">Ninguno</span>'}</div>
          ${verifyMissing.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn small" id="vCopyMissing">Copiar nombres</button><button class="btn small primary" id="vAddMissing">Añadir faltantes</button></div>` : ''}
        </div>
        <div class="vbox"><h3>Sobran en la página (${extra.length})</h3>
          <div class="vlist">${extra.map(i => `<label><input type="checkbox" class="vx" value="${i.id}" checked style="accent-color:var(--accent)"> ${escapeHTML(i.text)}</label>`).join('') || '<span class="hint">Ninguno</span>'}</div>
          ${extra.length ? `<button class="btn small danger" id="vDelExtra">Eliminar seleccionados</button>` : ''}
        </div>
      </div>
      <div class="vbox vfull"><h3>Datos distintos o incompletos (${diffs.length})</h3>
        <div class="vdiff">${diffs.map(d => `<label><input type="checkbox" class="vd" value="${d.it.id}" checked style="accent-color:var(--accent)"><span>${escapeHTML(d.it.text)}<small>${d.ch.map(c => escapeHTML(c.t)).join(' · ')}</small></span></label>`).join('') || '<span class="hint">Todos los datos coinciden</span>'}</div>
        ${diffs.length ? `<button class="btn small primary" id="vApplyDiff">Actualizar tarjetas con lo pegado</button>` : ''}
      </div>
`;
    }
    box.innerHTML = html;

    document.getElementById('vCopyMissing')?.addEventListener('click', () => copyText(verifyMissing.map(p => p.text).join('\n')));
    document.getElementById('vAddMissing')?.addEventListener('click', () => {
      if (verifySource === 'wishlist') verifyMissing.forEach(p => wishlist.push({ id: nextWishId++, ...p, starwish: !!p.starwish, tags: [] }));
      else verifyMissing.forEach(p => items.push({ id: nextId++, ...p, tags: [] }));
      if (verifySource === 'wishlist') { saveItems(); renderWishlist(); } else render();
      runVerify(); toast('Personajes añadidos.');
    });
    document.getElementById('vDelExtra')?.addEventListener('click', async () => {
      const ids = [...box.querySelectorAll('.vx:checked')].map(c => Number(c.value));
      if (!ids.length) return toast('No hay personajes seleccionados.');
      if (!await ask(`¿Eliminar ${ids.length} personajes de la página?`)) return;
      if (verifySource === 'wishlist') wishlist = wishlist.filter(i => !ids.includes(i.id));
      else items = items.filter(i => !ids.includes(i.id));
      if (verifySource === 'wishlist') { saveItems(); renderWishlist(); } else render();
      runVerify(); toast('Personajes eliminados.');
    });
    document.getElementById('vApplyDiff')?.addEventListener('click', () => {
      const ids = new Set([...box.querySelectorAll('.vd:checked')].map(c => Number(c.value)));
      let n = 0;
      diffs.forEach(d => {
        if (!ids.has(d.it.id)) return;
        d.ch.forEach(c => { d.it[c.f] = d.p[c.f]; });
        n++;
      });
      if (!n) return toast('No hay personajes seleccionados.');
      if (verifySource === 'wishlist') { saveItems(); renderWishlist(); } else render();
      runVerify(); toast(`${n} tarjetas actualizadas.`);
    });
  }
  document.getElementById('verifyRunBtn').addEventListener('click', runVerify);

  // --- EXTRAS: deshacer, estadísticas, filtro, diversión ---
  const num = v => Number(String(v || '').replace(/\D/g, '')) || 0;
  // Brillo por kakera: de 100 a 199, de 200 a 299 ... 900 o más
  function computeCuts() {}
  const KCUTS = [100, 200, 300, 400, 500, 600, 700, 800, 900];
  const tierOf = i => { const k = num(i.kakera); let t = 0; KCUTS.forEach((c, n) => { if (k >= c) t = n + 1; }); return t ? 'tier-' + t : ''; };
  const TIERS = [
    { k: '', n: 'Sin brillo', c: '#6f6a8d', d: 'Menos de 100 ka' },
    { k: 'tier-1', n: 'Ópalo', c: '#cfd8ff', d: '100 a 199 ka' },
    { k: 'tier-2', n: 'Zafiro', c: '#6fe0ff', d: '200 a 299 ka' },
    { k: 'tier-3', n: 'Esmeralda', c: '#5fe3a1', d: '300 a 399 ka' },
    { k: 'tier-4', n: 'Amatista', c: '#b98cff', d: '400 a 499 ka' },
    { k: 'tier-5', n: 'Peridoto', c: '#c6f56a', d: '500 a 599 ka' },
    { k: 'tier-6', n: 'Cuarzo rosa', c: '#ff7ad9', d: '600 a 699 ka' },
    { k: 'tier-7', n: 'Ámbar', c: '#ff9f43', d: '700 a 799 ka' },
    { k: 'tier-8', n: 'Topacio', c: '#ffcb5c', d: '800 a 899 ka' },
    { k: 'tier-9', n: 'Rubí', c: '#ff6b5c', d: '900 ka o más' }
  ];
  const RANKS = [
    { k: 0, n: 'Sin rank', c: '#6f6a8d', d: 'Sin rank' },
    { k: 1, n: 'Mítico', c: '#fff0a0', d: 'Rank 1 a 10' },
    { k: 2, n: 'Superestrella', c: '#ffd24d', d: 'Rank 11 a 100' },
    { k: 3, n: 'Estrella', c: '#ffa94d', d: 'Rank 101 a 500' },
    { k: 4, n: 'Famoso', c: '#ff7f6b', d: 'Rank 501 a 1,000' },
    { k: 5, n: 'Popular', c: '#ff8fab', d: 'Rank 1,001 a 5,000' },
    { k: 6, n: 'Conocido', c: '#9ad0ff', d: 'Rank 5,001 a 15,000' },
    { k: 7, n: 'Poco visto', c: '#6fe0e0', d: 'Rank 15,001 a 40,000' },
    { k: 8, n: 'Desconocido', c: '#c4c0e0', d: 'Rank 40,001 a 80,000' },
    { k: 9, n: 'De nicho', c: '#a9d8b8', d: 'Rank 80,001 a 120,000' },
    { k: 10, n: 'Wey quien eres', c: '#7ee2a8', d: 'Rank 120,001 en adelante' }
  ];
  const RANK_TOTAL = 152836;
  const RCUTS = [10, 100, 500, 1000, 5000, 15000, 40000, 80000, 120000];
  const rankTier = i => { const r = num(i.rank); if (!r) return 0; const n = RCUTS.findIndex(c => r <= c); return n < 0 ? 10 : n + 1; };
  const rankTitle = i => { const r = num(i.rank); if (!r) return ''; const pct = Math.min(100, r / RANK_TOTAL * 100); return `${RANKS[rankTier(i)].n} · Top ${pct.toFixed(pct < 1 ? 2 : 1)}%`; };
  const $ = id => document.getElementById(id);

  function syncEnhancedSelect(select) {
    const enhanced = select && select._enhancedSelect;
    if (!enhanced) return;
    const selected = select.selectedOptions[0];
    enhanced.trigger.textContent = selected ? selected.textContent.trim() : 'Seleccionar';
    enhanced.list.innerHTML = [...select.options].map(option => `
      <button type="button" class="search-row select-option" role="option"
        data-value="${escapeHTML(option.value)}" aria-selected="${option.selected}"
        ${option.disabled ? 'disabled' : ''}>
        <span class="search-meta"><b>${escapeHTML(option.textContent.trim())}</b></span>
        <span class="search-pos">${option.selected ? '<i class="ic ic-check" aria-hidden="true"></i>' : ''}</span>
      </button>`).join('');
    enhanced.empty.hidden = select.options.length > 0;
  }

  function setSelectLayerOpen(wrapper, isOpen) {
    wrapper.closest('.lcard')?.classList.toggle('select-layer-open', isOpen);
    wrapper.closest('.lhead')?.classList.toggle('select-layer-open', isOpen);
    wrapper.closest('.header-actions,.list-controls,.wish-topbar')?.classList.toggle('select-layer-open', isOpen);
  }

  function enhanceSelect(select) {
    if (!select.matches('#profileSelect,.sort-select') || select.id === 'targetList') return;
    if (select._enhancedSelect) { syncEnhancedSelect(select); return; }

    const wrapper = document.createElement('div');
    wrapper.className = `select-enhancer${select.id === 'profileSelect' ? ' profile-enhancer' : ' order-enhancer'}${select.id === 'poolSort' ? ' pool-sort-enhancer' : ''}`;
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'select-trigger';
    trigger.setAttribute('aria-label', select.getAttribute('aria-label') || 'Seleccionar opción');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    const menu = document.createElement('div');
    menu.className = 'select-menu';
    menu.hidden = true;
    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'select-search';
    search.placeholder = 'Buscar opción...';
    search.setAttribute('aria-label', 'Buscar opciones');
    const list = document.createElement('div');
    list.className = 'select-options';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', select.getAttribute('aria-label') || 'Opciones');
    const empty = document.createElement('div');
    empty.className = 'select-empty hint';
    empty.textContent = 'Sin coincidencias.';
    empty.hidden = true;
    menu.append(search, list, empty);
    select.parentNode.insertBefore(wrapper, select);
    wrapper.append(select, trigger, menu);
    select.classList.add('enhanced-native-select');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');
    select._enhancedSelect = { wrapper, trigger, menu, search, list, empty };
    syncEnhancedSelect(select);

    function close(focusTrigger) {
      menu.hidden = true;
      wrapper.classList.remove('open');
      wrapper.classList.remove('open-up');
      setSelectLayerOpen(wrapper, false);
      trigger.setAttribute('aria-expanded', 'false');
      search.value = '';
      list.querySelectorAll('.select-option').forEach(option => { option.hidden = false; });
      empty.hidden = true;
      if (focusTrigger) trigger.focus();
    }

    function open() {
      document.querySelectorAll('.select-enhancer.open').forEach(other => {
        if (other !== wrapper) {
          other.classList.remove('open');
          other.classList.remove('open-up');
          setSelectLayerOpen(other, false);
          const otherMenu = other.querySelector('.select-menu');
          const otherTrigger = other.querySelector('.select-trigger');
          const otherSearch = other.querySelector('.select-search');
          if (otherMenu) otherMenu.hidden = true;
          if (otherTrigger) otherTrigger.setAttribute('aria-expanded', 'false');
          if (otherSearch) otherSearch.value = '';
          other.querySelectorAll('.select-option').forEach(option => { option.hidden = false; });
        }
      });
      syncEnhancedSelect(select);
      menu.hidden = false;
      wrapper.classList.add('open');
      setSelectLayerOpen(wrapper, true);
      const triggerRect = trigger.getBoundingClientRect();
      const menuHeight = menu.getBoundingClientRect().height;
      const spaceBelow = window.innerHeight - triggerRect.bottom;
      wrapper.classList.toggle('open-up', menuHeight > spaceBelow && triggerRect.top > spaceBelow);
      trigger.setAttribute('aria-expanded', 'true');
      search.focus();
    }

    trigger.addEventListener('click', () => menu.hidden ? open() : close(false));
    trigger.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        open();
        const options = [...list.querySelectorAll('.select-option:not([hidden]):not(:disabled)')];
        (event.key === 'ArrowUp' ? options[options.length - 1] : options[0])?.focus();
      }
    });
    menu.addEventListener('click', event => {
      const option = event.target.closest('.select-option');
      if (!option || option.disabled) return;
      select.value = option.dataset.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      syncEnhancedSelect(select);
      close(true);
    });
    search.addEventListener('input', () => {
      const query = search.value.trim().toLocaleLowerCase();
      const options = [...list.querySelectorAll('.select-option')];
      let shown = 0;
      options.forEach(option => {
        option.hidden = !option.textContent.toLocaleLowerCase().includes(query);
        if (!option.hidden) shown++;
      });
      empty.hidden = shown > 0;
    });
    search.addEventListener('keydown', event => {
      const options = [...list.querySelectorAll('.select-option:not([hidden]):not(:disabled)')];
      if (event.key === 'Escape') { event.preventDefault(); close(true); }
      else if (event.key === 'ArrowDown' && options.length) { event.preventDefault(); options[0].focus(); }
      else if (event.key === 'Enter' && options.length) { event.preventDefault(); options[0].click(); }
    });
    wrapper.addEventListener('focusout', event => {
      if (!wrapper.contains(event.relatedTarget) && !menu.hidden) close(false);
    });
    list.addEventListener('keydown', event => {
      const options = [...list.querySelectorAll('.select-option:not([hidden]):not(:disabled)')];
      const index = options.indexOf(event.target.closest('.select-option'));
      let next = -1;
      if (event.key === 'ArrowDown') next = Math.min(index + 1, options.length - 1);
      else if (event.key === 'ArrowUp') next = Math.max(index - 1, 0);
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = options.length - 1;
      else if (event.key === 'Escape') { event.preventDefault(); close(true); }
      if (next >= 0) { event.preventDefault(); options[next]?.focus(); }
    });
    select.addEventListener('change', () => syncEnhancedSelect(select));
  }

  function enhanceSortSelects(root = document) {
    if (root.matches && root.matches('#profileSelect,.sort-select')) enhanceSelect(root);
    root.querySelectorAll('#profileSelect,.sort-select').forEach(enhanceSelect);
  }

  document.addEventListener('pointerdown', event => {
    const wrapper = document.querySelector('.select-enhancer.open');
    if (!wrapper || wrapper.contains(event.target)) return;
    wrapper.classList.remove('open');
    wrapper.classList.remove('open-up');
    setSelectLayerOpen(wrapper, false);
    const menu = wrapper.querySelector('.select-menu');
    const trigger = wrapper.querySelector('.select-trigger');
    const search = wrapper.querySelector('.select-search');
    if (menu) menu.hidden = true;
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
    if (search) search.value = '';
    wrapper.querySelectorAll('.select-option').forEach(option => { option.hidden = false; });
  });

  // --- CHISPAS (partículas) para los niveles más altos ---
  // Posiciones fijas por personaje (semilla = id) para que no cambien al re-renderizar.
  function seeded(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function sparksHTML(item, mini) {
    const t = Number((tierOf(item).match(/\d+/) || [0])[0]);
    if (t < 8) return '';
    const r = seeded(item.id * 7919 + 13), top = t === 9;
    const cols = top ? ['#ff6b5c', '#ff9f43', '#ffd24d', '#fff0a0'] : ['#ffcb5c', '#ffd98a', '#fff0a0'];
    const n = top ? (mini ? 8 : 18) : 0, rise = [110, 220];
    let h = '';
    for (let i = 0; i < n; i++) {
      const d = 1.5 + r() * 1.7;
      h += `<i style="--x:${(6 + r() * 88).toFixed(0)}%;--dx:${((r() - .5) * 46).toFixed(0)}px;--dy:-${(rise[0] + r() * (rise[1] - rise[0])).toFixed(0)}px;--s:${(3 + r() * 3.2).toFixed(1)}px;--d:${d.toFixed(2)}s;--dl:-${(r() * d).toFixed(2)}s;--c:${cols[Math.floor(r() * cols.length)]}"></i>`;
    }
    for (let i = 0; i < (top ? 0 : (mini ? 3 : 5)); i++) {
      const d = 1.6 + r() * 1.6;
      h += `<i class="star" style="--x:${(8 + r() * 80).toFixed(0)}%;--y:${(8 + r() * 78).toFixed(0)}%;--s:${(8 + r() * 7).toFixed(0)}px;--d:${d.toFixed(2)}s;--dl:-${(r() * d).toFixed(2)}s;--c:${cols[Math.floor(r() * cols.length)]}"></i>`;
    }
    return `<div class="sparks" aria-hidden="true">${h}</div>`;
  }
  function rankSparks(item) {
    if (rankTier(item) !== 1) return '';
    const r = seeded(item.id * 104729 + 7);
    let h = '';
    for (let i = 0; i < 14; i++) {
      const ang = (-50 + r() * 180) * Math.PI / 180, dist = 20 + r() * 26, d = 1.1 + r() * 1.1;
      h += `<i class="rs" style="--dx:${(Math.cos(ang) * dist).toFixed(1)}px;--dy:${(Math.sin(ang) * dist).toFixed(1)}px;--s:${(2.8 + r() * 2).toFixed(1)}px;--d:${d.toFixed(2)}s;--dl:-${(r() * d).toFixed(2)}s"></i>`;
    }
    return h;
  }

  function describeHistoryChange(before, after) {
    const changes = [];
    const itemFields = ['text', 'image', 'kakera', 'rank', 'series', 'value', 'tags', 'starwish'];
    const fieldNames = {
      text: 'nombre', image: 'imagen', kakera: 'kakera', rank: 'rank',
      series: 'serie', value: 'número de imagen', tags: 'etiquetas', starwish: 'Starwish'
    };
    const itemName = item => `«${item.text || 'Sin nombre'}»`;
    const countPeople = count => `${count} ${count === 1 ? 'personaje' : 'personajes'}`;
    const sameOrder = (a, b) => a.length === b.length && a.every((id, index) => id === b[index]);
    const sameMembers = (a, b) => a.length === b.length && a.every(id => b.includes(id));

    const beforeItems = before.items || [];
    const afterItems = after.items || [];
    const beforeItemMap = new Map(beforeItems.map(item => [item.id, item]));
    const afterItemMap = new Map(afterItems.map(item => [item.id, item]));
    const addedItems = afterItems.filter(item => !beforeItemMap.has(item.id));
    const removedItems = beforeItems.filter(item => !afterItemMap.has(item.id));

    if (addedItems.length) {
      changes.push(addedItems.length === 1
        ? `se añadió ${itemName(addedItems[0])} a Principal`
        : `se añadieron ${countPeople(addedItems.length)} a Principal`);
    }
    if (removedItems.length) {
      changes.push(removedItems.length === 1
        ? `se eliminó ${itemName(removedItems[0])} de Principal`
        : `se eliminaron ${countPeople(removedItems.length)} de Principal`);
    }

    const editedItems = afterItems.map(item => {
      const previous = beforeItemMap.get(item.id);
      if (!previous) return null;
      const fields = itemFields.filter(field => JSON.stringify(previous[field]) !== JSON.stringify(item[field]));
      return fields.length ? { previous, item, fields } : null;
    }).filter(Boolean);
    if (editedItems.length === 1) {
      const { previous, item, fields } = editedItems[0];
      if (fields.length === 1 && fields[0] === 'text') {
        changes.push(`se cambió el nombre de ${itemName(previous)} a ${itemName(item)}`);
      } else {
        changes.push(`se editaron los datos de ${itemName(item)} (${fields.map(field => fieldNames[field]).join(', ')})`);
      }
    } else if (editedItems.length > 1) {
      changes.push(`se actualizaron los datos de ${countPeople(editedItems.length)}`);
    }

    const beforeItemIds = beforeItems.map(item => item.id);
    const afterItemIds = afterItems.map(item => item.id);
    if (sameMembers(beforeItemIds, afterItemIds) && !sameOrder(beforeItemIds, afterItemIds)) {
      changes.push('se cambió el orden de Principal');
    }

    const beforeLists = before.lists || [];
    const afterLists = after.lists || [];
    const beforeListMap = new Map(beforeLists.map(list => [list.id, list]));
    const afterListMap = new Map(afterLists.map(list => [list.id, list]));
    const addedLists = afterLists.filter(list => !beforeListMap.has(list.id));
    const removedLists = beforeLists.filter(list => !afterListMap.has(list.id));
    if (addedLists.length === 1) changes.push(`se creó la lista «${addedLists[0].name}»`);
    else if (addedLists.length > 1) changes.push(`se crearon ${addedLists.length} listas`);
    if (removedLists.length === 1) changes.push(`se eliminó la lista «${removedLists[0].name}»`);
    else if (removedLists.length > 1) changes.push(`se eliminaron ${removedLists.length} listas`);
    afterLists.forEach(list => {
      const previous = beforeListMap.get(list.id);
      if (!previous) return;
      if (previous.name !== list.name) {
        changes.push(`se renombró la lista «${previous.name}» a «${list.name}»`);
        return;
      }
      if (previous.sort !== list.sort) {
        changes.push(`se cambió el orden de la lista «${list.name}»`);
        return;
      }
      const previousMembers = previous.members || [];
      const currentMembers = list.members || [];
      if (!sameOrder(previousMembers, currentMembers)) {
        if (sameMembers(previousMembers, currentMembers)) {
          changes.push(`se reordenó la lista «${list.name}»`);
        } else {
          const addedMembers = currentMembers.filter(id => !previousMembers.includes(id));
          const removedMembers = previousMembers.filter(id => !currentMembers.includes(id));
          if (addedMembers.length && !removedMembers.length) {
            changes.push(`se añadieron ${countPeople(addedMembers.length)} a «${list.name}»`);
          } else if (removedMembers.length && !addedMembers.length) {
            changes.push(`se quitaron ${countPeople(removedMembers.length)} de «${list.name}»`);
          } else {
            changes.push(`se actualizaron los personajes de «${list.name}»`);
          }
        }
      }
    });

    const beforeWishes = before.wishlist || [];
    const afterWishes = after.wishlist || [];
    const beforeWishMap = new Map(beforeWishes.map(item => [item.id, item]));
    const afterWishMap = new Map(afterWishes.map(item => [item.id, item]));
    const addedWishes = afterWishes.filter(item => !beforeWishMap.has(item.id));
    const removedWishes = beforeWishes.filter(item => !afterWishMap.has(item.id));
    if (addedWishes.length === 1) changes.push(`se añadió ${itemName(addedWishes[0])} a Deseados`);
    else if (addedWishes.length > 1) changes.push(`se añadieron ${countPeople(addedWishes.length)} a Deseados`);
    if (removedWishes.length === 1) changes.push(`se quitó ${itemName(removedWishes[0])} de Deseados`);
    else if (removedWishes.length > 1) changes.push(`se quitaron ${countPeople(removedWishes.length)} de Deseados`);
    const editedWishes = afterWishes.filter(item => {
      const previous = beforeWishMap.get(item.id);
      return previous && itemFields.some(field => JSON.stringify(previous[field]) !== JSON.stringify(item[field]));
    });
    if (editedWishes.length === 1) changes.push(`se editaron los datos de ${itemName(editedWishes[0])} en Deseados`);
    else if (editedWishes.length > 1) changes.push(`se actualizaron los datos de ${countPeople(editedWishes.length)} en Deseados`);
    const beforeWishIds = beforeWishes.map(item => item.id);
    const afterWishIds = afterWishes.map(item => item.id);
    if (sameMembers(beforeWishIds, afterWishIds) && !sameOrder(beforeWishIds, afterWishIds)) {
      changes.push('se reordenó la lista de Deseados');
    }

    const beforePocket = before.pocket || [];
    const afterPocket = after.pocket || [];
    const addedToPocket = afterPocket.filter(id => !beforePocket.includes(id));
    const removedFromPocket = beforePocket.filter(id => !afterPocket.includes(id));
    if (addedToPocket.length) {
      changes.push(addedToPocket.length === 1
        ? 'se añadió un personaje al Bolsillo'
        : `se añadieron ${countPeople(addedToPocket.length)} al Bolsillo`);
    }
    if (removedFromPocket.length) {
      changes.push(removedFromPocket.length === 1
        ? 'se sacó un personaje del Bolsillo'
        : `se sacaron ${countPeople(removedFromPocket.length)} del Bolsillo`);
    }
    if (sameMembers(beforePocket, afterPocket) && !sameOrder(beforePocket, afterPocket)) {
      changes.push('se reordenó el Bolsillo');
    }

    return changes.slice(0, 3).join('; ') || 'se actualizaron los datos del proyecto';
  }

  function pushUndo(state = currentState(), serialized = null) {
    if (restoringSnap) return;
    const snap = serialized || JSON.stringify(state);
    if (snap === lastSnap) return;
    if (lastSnap) { undoStack.push(lastSnap); if (undoStack.length > 30) undoStack.shift(); }
    redoStack = []; // un cambio nuevo invalida lo que se podía rehacer
    lastSnap = snap;
  }
  function applySnap(snap, st = JSON.parse(snap)) {
    restoringSnap = true;
    try {
      items = st.items.map(i => ({ ...i, selected: false }));
      nextId = st.nextId; lists = st.lists; nextListId = st.nextListId;
      if (Array.isArray(st.wishlist)) wishlist = st.wishlist;
      if (st.nextWishId) nextWishId = st.nextWishId;
      if (Array.isArray(st.pocket)) pocket = st.pocket;
      customTags = normalizeTagNames(st.customTags || []);
      syncCustomTagsWithAssignments();
      lastSnap = snap;
      render();
      if (modalBackdrop.classList.contains('open')) {
        refreshEditTagCatalog();
        const record = modalMode === 'edit-main'
          ? getItem(currentEditId)
          : modalMode === 'edit-wish'
            ? wishlist.find(item => item.id === Number(currentEditId))
            : null;
        setEditTagNames(record ? record.tags : editTagNames);
      }
    } finally { restoringSnap = false; }
  }
  function undo() {
    const snap = undoStack.pop();
    if (!snap) return toast('No hay nada que deshacer.');
    const previousState = JSON.parse(snap);
    const change = describeHistoryChange(previousState, currentState());
    if (lastSnap) { redoStack.push(lastSnap); if (redoStack.length > 30) redoStack.shift(); }
    applySnap(snap, previousState);
    toast(`Deshecho: ${change}.`);
  }
  function redo() {
    const snap = redoStack.pop();
    if (!snap) return toast('No hay nada que rehacer.');
    const nextState = JSON.parse(snap);
    const change = describeHistoryChange(currentState(), nextState);
    if (lastSnap) { undoStack.push(lastSnap); if (undoStack.length > 30) undoStack.shift(); }
    applySnap(snap, nextState);
    toast(`Rehecho: ${change}.`);
  }
  $('redoBtn').addEventListener('click', redo);
  $('undoBtn').addEventListener('click', undo);
  // Usado por el botón «Pruebas» de Configuración: foto exacta de tu lista y restauración
  window.__mudaeState = {
    snapshot: () => JSON.stringify(currentState()),
    restore: snap => {
      const st = JSON.parse(snap);
      items = st.items.map(i => ({ ...i, selected: false }));
      nextId = st.nextId; lists = st.lists; nextListId = st.nextListId;
      if (Array.isArray(st.wishlist)) wishlist = st.wishlist;
      if (st.nextWishId) nextWishId = st.nextWishId;
      if (Array.isArray(st.pocket)) pocket = st.pocket;
      customTags = normalizeTagNames(st.customTags || []);
      syncCustomTagsWithAssignments();
      if (groupMode) { groupMode = false; syncGroupBtn(); }
      $('sortSelect').value = 'manual';
      render();
    }
  };

  function dupIds() {
    const seen = new Set(), d = [];
    items.forEach(i => { const k = normName(i.text); if (seen.has(k)) d.push(i.id); else seen.add(k); });
    return d;
  }
  function updateStats() {
    const tot = items.reduce((a, i) => a + num(i.kakera), 0);
    const noImg = items.filter(i => !i.image).length, dups = dupIds().length;
    $('stats').innerHTML = [
      `<span class="chip">${items.length} ${items.length === 1 ? 'personaje' : 'personajes'}</span>`,
      `<span class="chip"><i class="ic ic-gem" aria-hidden="true"></i> ${tot.toLocaleString('es')} Kakera</span>`,
      noImg ? `<span class="chip"><i class="ic ic-image" aria-hidden="true"></i> ${noImg} sin imagen</span>` : '',
      dups ? `<button class="chip" id="dupBtn" title="Selecciona las copias repetidas">${dups} repetidos · seleccionar</button>` : '',
    ].join('');
    try { renderTierBar(); } catch (e) {}
    try { renderSeriesList(); } catch (e) {}
    try { renderTagBar(); } catch (e) {}
  }
  $('stats').addEventListener('click', e => {
    if (!e.target.closest('#dupBtn')) return;
    const d = new Set(dupIds());
    items.forEach(i => { i.selected = d.has(i.id); });
    render(); toast(`${d.size} repetidos seleccionados. Ya puedes borrarlos.`);
  });

  let hiddenTiers = new Set();
  const seriesSel = new Set();
  const selectedTags = new Set();
  const serKey = i => normName(i.series);
  try { hiddenTiers = new Set(JSON.parse(localStorage.getItem('mudae-hidden-v2') || '[]')); } catch (e) {}
  function applyFilter(cardsToFilter = null) {
    const q = searchFilterMode ? $('filterInput').value.trim().toLowerCase() : '';
    const hide = it => !it || (!!q && !it.text.toLowerCase().includes(q) && !(it.tags || []).some(t => t.toLowerCase().includes(q))) || hiddenTiers.has('k:' + tierOf(it)) || hiddenTiers.has('r:' + rankTier(it)) || (seriesSel.size > 0 && !seriesSel.has(serKey(it))) || (selectedTags.size > 0 && !(it.tags || []).some(t => selectedTags.has(t)));
    const cards = cardsToFilter || document.querySelectorAll('#list .item');
    cards.forEach(c => {
      if (c.classList.contains('group')) {
        const g = groupMap.get(Number(c.dataset.id));
        const n = g ? g.members.filter(m => !hide(m)).length : 0;
        c.hidden = !n; c.dataset.vis = String(n);
        return;
      }
      c.hidden = hide(getItem(c.dataset.id));
    });
    updateTierSummary();
  }
  const store0 = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
  let tierOpen = store0.get('mudae-tier-open');
  tierOpen = tierOpen === null ? window.matchMedia('(min-width:701px)').matches : tierOpen === '1';
  function tierCounts() {
    const k = {}, r = {};
    items.forEach(i => { const a = tierOf(i), b = rankTier(i); k[a] = (k[a] || 0) + 1; r[b] = (r[b] || 0) + 1; });
    return { k, r };
  }
  function tierSummaryHTML() {
    const total = items.length;
    const shown = [...document.querySelectorAll('#list .item')].filter(c => !c.hidden).reduce((a, c) => a + (c.classList.contains('group') ? Number(c.dataset.vis || c.dataset.n) : 1), 0);
    const filtered = hiddenTiers.size > 0 || $('filterInput').value.trim();
    return `<span class="lbl">Mostrando </span><b>${shown}</b> de ${total}${seriesSel.size ? ` · ${seriesSel.size} serie${seriesSel.size > 1 ? 's' : ''}` : ''}${hiddenTiers.size ? ` · ${hiddenTiers.size} oculto${hiddenTiers.size > 1 ? 's' : ''}` : ''}`;
  }
  function updateTierSummary() { const el = $('tierSum'); if (el) el.innerHTML = tierSummaryHTML(); }
  function renderTierBar() {
    const cnt = tierCounts();
    const chip = (t, pre, group, n) => {
      const off = hiddenTiers.has(pre + t.k);
      return `<button class="tchip ${off ? 'off' : 'on'}${n ? '' : ' empty-tier'}" data-key="${pre}${t.k}" style="--tc:${t.c}" aria-pressed="${!off}" title="${t.d}">
        <span class="tsw ${group === 'k' ? 'gem' : 'dot2'}"></span>
        <span class="tx"><b>${t.n}</b><small>${t.d}</small></span>
        <span class="tn">${n}</span><span class="tchk"><i class="ic ic-check" aria-hidden="true"></i></span></button>`;
    };
    const group = (title, hint, arr, pre, counts) => `<div class="fgroup">
      <div class="fgroup-head"><h3>${title}<small> · ${hint}</small></h3>
        <div class="fmini"><button class="fl" data-all="${pre}">Todos</button><button class="fl" data-none="${pre}">Ninguno</button></div></div>
      <div class="tgrid">${arr.map(t => chip(t, pre, pre === 'k:' ? 'k' : 'r', counts[pre === 'k:' ? t.k : t.k] || 0)).join('')}</div></div>`;
    $('tierBar').innerHTML = `<div class="fpanel${tierOpen ? ' open' : ''}">
      <button class="fhead" id="tierToggle" aria-expanded="${tierOpen}">
        <span>Filtrar por brillo y rank</span>
        <span class="fsum" id="tierSum">${tierSummaryHTML()}</span>
        <span class="chev"><i class="ic ic-chevron" aria-hidden="true"></i></span></button>
      <div class="fbody" ${tierOpen ? '' : 'hidden'}>
        ${group('Brillo', 'según kakera', TIERS, 'k:', cnt.k)}
        ${group('Rank', 'según popularidad', RANKS, 'r:', cnt.r)}
        ${hiddenTiers.size ? '<button class="btn small" data-key="all">Mostrar todo</button>' : ''}
      </div></div>`;
  }
  $('tierBar').addEventListener('click', e => {
    if (e.target.closest('#tierToggle')) {
      tierOpen = !tierOpen; store0.set('mudae-tier-open', tierOpen ? '1' : '0'); togglePanel($('tierBar').querySelector('.fpanel'), tierOpen, $('tierToggle')); return;
    }
    const all = e.target.closest('[data-all]'), none = e.target.closest('[data-none]');
    if (all || none) {
      const pre = (all || none).dataset.all || (all || none).dataset.none;
      const arr = pre === 'k:' ? TIERS : RANKS;
      arr.forEach(t => { if (all) hiddenTiers.delete(pre + t.k); else hiddenTiers.add(pre + t.k); });
    } else {
      const b = e.target.closest('[data-key]'); if (!b) return;
      const k = b.dataset.key;
      if (k === 'all') hiddenTiers.clear(); else if (hiddenTiers.has(k)) hiddenTiers.delete(k); else hiddenTiers.add(k);
    }
    try { localStorage.setItem('mudae-hidden-v2', JSON.stringify([...hiddenTiers])); } catch (err) {}
    renderTierBar(); applyFilter();
  });
  renderTierBar();

  // --- FILTRO POR SERIE (lista vertical) ---
  let seriesOpen = store0.get('mudae-series-open') === '1';
  let seriesQuery = '';
  const SORTS = { az: 'A - Z', za: 'Z - A', desc: 'Mayor a menor', asc: 'Menor a mayor' };
  let seriesSort = store0.get('mudae-series-sort');
  if (!SORTS[seriesSort]) seriesSort = 'az';
  function seriesCounts() {
    const m = new Map();
    items.forEach(i => {
      const k = serKey(i);
      const e = m.get(k) || { key: k, name: (i.series || '').trim() || 'Sin serie', n: 0 };
      e.n++; m.set(k, e);
    });
    const byName = (a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
    const cmp = { az: byName, za: (a, b) => byName(b, a), desc: (a, b) => b.n - a.n || byName(a, b), asc: (a, b) => a.n - b.n || byName(a, b) }[seriesSort];
    // «Sin serie» siempre queda al final
    return [...m.values()].sort((a, b) => (a.key === '') - (b.key === '') || cmp(a, b));
  }
  function seriesSummary() {
    return seriesSel.size ? `<b>${seriesSel.size}</b> seleccionada${seriesSel.size > 1 ? 's' : ''}` : 'Todas';
  }
  function renderSeriesList() {
    const box = $('seriesList'); if (!box) return;
    const all = seriesCounts();
    [...seriesSel].forEach(k => { if (!all.some(s => s.key === k)) seriesSel.delete(k); });
    const q = normName(seriesQuery);
    const rows = all.filter(s => !q || normName(s.name).includes(q));
    const top = box.scrollTop;
    box.innerHTML = rows.map(s => `<button class="srow${seriesSel.has(s.key) ? ' on' : ''}" data-skey="${escapeHTML(s.key)}" aria-pressed="${seriesSel.has(s.key)}"><span class="tchk"><i class="ic ic-check" aria-hidden="true"></i></span><span class="sn" title="${escapeHTML(s.name)}">${escapeHTML(s.name)}</span><span class="sc">${s.n}</span></button>`).join('')
      || '<div class="hint" style="padding:8px">No hay series que coincidan.</div>';
    box.scrollTop = top;
    const sum = $('seriesSum'); if (sum) sum.innerHTML = seriesSummary();
    const clr = $('seriesClear'); if (clr) clr.hidden = !seriesSel.size;
  }
  function renderSeriesBar() {
    const bar = $('seriesBar'); if (!bar) return;
    bar.innerHTML = `<div class="fpanel${seriesOpen ? ' open' : ''}" id="seriesPanel">
      <button class="fhead" id="seriesToggle" aria-expanded="${seriesOpen}">
        <span>Filtrar por serie</span>
        <span class="fsum" id="seriesSum">${seriesSummary()}</span>
        <span class="chev"><i class="ic ic-chevron" aria-hidden="true"></i></span></button>
      <div class="fbody" ${seriesOpen ? '' : 'hidden'}>
        <div class="fgroup-head" style="margin:0"><input type="search" class="sfind" id="seriesFind" placeholder="Buscar serie..." value="${escapeHTML(seriesQuery)}">
          <div class="fmini"><button class="fl" id="seriesClear" ${seriesSel.size ? '' : 'hidden'}>Limpiar</button></div></div>
        <div class="ssort" id="seriesSortBar"><span class="hint">Ordenar:</span>${Object.entries(SORTS).map(([k, n]) => `<button class="fl${k === seriesSort ? ' active' : ''}" data-ssort="${k}" aria-pressed="${k === seriesSort}" title="${k === 'desc' ? 'Más personajes primero' : k === 'asc' ? 'Menos personajes primero' : 'Orden alfabético'}">${n}</button>`).join('')}</div>
        <div class="slist" id="seriesList"></div>
      </div></div>`;
    renderSeriesList();
  }
  $('seriesBar').addEventListener('click', e => {
    if (e.target.closest('#seriesToggle')) { seriesOpen = !seriesOpen; store0.set('mudae-series-open', seriesOpen ? '1' : '0'); togglePanel($('seriesPanel'), seriesOpen, $('seriesToggle')); return; }
    const so = e.target.closest('[data-ssort]');
    if (so) {
      seriesSort = so.dataset.ssort; store0.set('mudae-series-sort', seriesSort);
      $('seriesSortBar').querySelectorAll('[data-ssort]').forEach(b => { const on = b.dataset.ssort === seriesSort; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
      const l = $('seriesList'); if (l) l.scrollTop = 0;
      renderSeriesList(); return;
    }
    if (e.target.closest('#seriesClear')) { seriesSel.clear(); renderSeriesList(); applyFilter(); return; }
    const row = e.target.closest('.srow'); if (!row) return;
    const k = row.dataset.skey;
    if (seriesSel.has(k)) seriesSel.delete(k); else seriesSel.add(k);
    renderSeriesList(); applyFilter();
  });
  $('seriesBar').addEventListener('input', e => {
    if (e.target.id !== 'seriesFind') return;
    seriesQuery = e.target.value; renderSeriesList();
  });
  renderSeriesBar();

  let tagOpen = store0.get('mudae-tags-open') === '1';
  function renderTagBar() {
    const bar = $('tagBar');
    if (!bar) return;
    const counts = new Map();
    items.forEach(item => (item.tags || []).forEach(tag => counts.set(tag, (counts.get(tag) || 0) + 1)));
    [...selectedTags].forEach(tag => { if (!counts.has(tag)) selectedTags.delete(tag); });
    if (!counts.size) { bar.innerHTML = ''; return; }
    const tags = [...counts].sort((a, b) => a[0].localeCompare(b[0], 'es', { sensitivity: 'base' }));
    bar.innerHTML = `<div class="fpanel${tagOpen ? ' open' : ''}">
      <button class="fhead" type="button" data-tags-toggle aria-expanded="${tagOpen}">
        <span>Filtrar por etiquetas</span><span class="fsum">${selectedTags.size ? `<b>${selectedTags.size}</b> seleccionada${selectedTags.size > 1 ? 's' : ''}` : 'Todas'}</span><span class="chev"><i class="ic ic-chevron" aria-hidden="true"></i></span>
      </button>
      <div class="fbody" ${tagOpen ? '' : 'hidden'}>
        <div class="fgroup-head"><h3>Etiquetas personalizadas</h3><div class="fmini"><button class="fl" type="button" data-tags-clear>Limpiar</button></div></div>
        <div class="tag-filters">${tags.map(([tag, n]) => `<button type="button" class="tag-filter${selectedTags.has(tag) ? ' on' : ''}" data-tag="${escapeHTML(tag)}" aria-pressed="${selectedTags.has(tag)}">${escapeHTML(tag)} · ${n}</button>`).join('')}</div>
      </div></div>`;
  }
  $('tagBar').addEventListener('click', e => {
    if (e.target.closest('[data-tags-toggle]')) {
      tagOpen = !tagOpen;
      store0.set('mudae-tags-open', tagOpen ? '1' : '0');
      togglePanel($('tagBar').querySelector('.fpanel'), tagOpen, $('tagBar').querySelector('[data-tags-toggle]'));
      return;
    }
    if (e.target.closest('[data-tags-clear]')) selectedTags.clear();
    else {
      const b = e.target.closest('[data-tag]');
      if (!b) return;
      if (selectedTags.has(b.dataset.tag)) selectedTags.delete(b.dataset.tag);
      else selectedTags.add(b.dataset.tag);
    }
    renderTagBar(); applyFilter();
  });
  renderTagBar();

  // --- ANIMACIONES: abrir/cerrar paneles de filtros y apartados del tutorial ---
  const animOn = () => !document.body.classList.contains('no-ui-anim') && !window.matchMedia('(prefers-reduced-motion:reduce)').matches;
  function togglePanel(panel, open, btn) {
    const body = panel && panel.querySelector('.fbody'); if (!body) return;
    if (btn) btn.setAttribute('aria-expanded', String(open));
    body.classList.remove('opening', 'closing');
    if (!animOn()) { panel.classList.toggle('open', open); body.hidden = !open; return; }
    if (open) {
      panel.classList.add('open'); body.hidden = false;
      body.style.setProperty('--h', (body.scrollHeight + 2) + 'px');
      body.classList.add('opening');
      const fin = e => { if (e.target !== body) return; body.removeEventListener('animationend', fin); body.classList.remove('opening'); };
      body.addEventListener('animationend', fin);
    } else {
      body.style.setProperty('--h', body.offsetHeight + 'px');
      panel.classList.remove('open');
      body.classList.add('closing');
      const done = e => { if (e.target !== body) return; body.removeEventListener('animationend', done); body.classList.remove('closing'); if (!panel.classList.contains('open')) body.hidden = true; };
      body.addEventListener('animationend', done);
    }
  }
  document.querySelectorAll('.tut details').forEach(d => {
    const sum = d.querySelector('summary'), body = d.querySelector('.tbody');
    sum.addEventListener('click', e => {
      e.preventDefault();
      if (!animOn()) { d.open = !d.open; return; }
      if (d._a) { const wasClosing = d._closing; d._a.cancel(); d._a = null; d._closing = false; d.classList.remove('closing'); body.style.overflow = ''; if (wasClosing) return; }
      const st = getComputedStyle(body), pt = st.paddingTop, pb = st.paddingBottom;
      body.style.overflow = 'hidden';
      if (!d.open) {
        d.open = true;
        const h = body.offsetHeight;
        const a = d._a = body.animate([{ height: '0px', opacity: 0, paddingTop: '0px', paddingBottom: '0px' }, { height: h + 'px', opacity: 1, paddingTop: pt, paddingBottom: pb }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
        a.onfinish = a.oncancel = () => { body.style.overflow = ''; if (d._a === a) d._a = null; };
      } else {
        const h = body.offsetHeight;
        d._closing = true; d.classList.add('closing');
        const a = d._a = body.animate([{ height: h + 'px', opacity: 1, paddingTop: pt, paddingBottom: pb }, { height: '0px', opacity: 0, paddingTop: '0px', paddingBottom: '0px' }], { duration: 250, easing: 'ease', fill: 'forwards' });
        a.onfinish = () => { d.open = false; d._closing = false; d.classList.remove('closing'); if (d._a === a) d._a = null; a.cancel(); body.style.overflow = ''; };
      }
    });
  });
  $('filterInput').addEventListener('input', () => applyFilter());

  $('selCopyBtn').addEventListener('click', () => copyText(items.filter(i => i.selected).map(i => i.text).join(' $')));
  // --- EDITAR ORDEN CON TEXTO DE MUDAE ---
  function orderPlan() {
    const raw = $('orderText').value.trim();
    const pasted = raw ? parseImportBlock(raw) : [];
    const idx = new Map();
    items.forEach(i => { const k = normName(i.text); if (!idx.has(k)) idx.set(k, []); idx.get(k).push(i); });
    const used = new Set(), ordered = [], missing = [];
    pasted.forEach(p => {
      const arr = idx.get(normName(p.text));
      if (!arr) { missing.push(p.text); return; }
      const it = arr.find(x => !used.has(x.id));
      if (it) { used.add(it.id); ordered.push(it); }
    });
    return { lines: pasted.length, ordered, missing, rest: items.filter(i => !used.has(i.id)) };
  }
  function renderOrderInfo() {
    const pl = orderPlan();
    $('orderApplyBtn').disabled = !pl.ordered.length;
    $('orderInfo').innerHTML = !pl.lines ? '' :
      `<span class="vchip"><i class="ic ic-check" aria-hidden="true"></i> ${pl.ordered.length} coinciden</span>` +
      (pl.missing.length ? `<span class="vchip" title="${escapeHTML(pl.missing.slice(0, 15).join(', '))}"><i class="ic ic-warn" aria-hidden="true"></i> ${pl.missing.length} del texto no están en la página</span>` : '') +
      (pl.rest.length ? `<span class="vchip"><i class="ic ic-down-right" aria-hidden="true"></i> ${pl.rest.length} irán al final</span>` : '');
  }
  $('orderBtn').addEventListener('click', () => { $('orderBackdrop').classList.add('open'); renderOrderInfo(); });
  $('orderText').addEventListener('input', renderOrderInfo);
  $('orderCloseBtn').addEventListener('click', () => $('orderBackdrop').classList.remove('open'));
  $('orderBackdrop').addEventListener('click', e => { if (e.target.id === 'orderBackdrop') e.target.classList.remove('open'); });
  $('orderApplyBtn').addEventListener('click', () => {
    const pl = orderPlan();
    if (!pl.ordered.length) return toast('No encontré personajes del texto en la página.');
    items = [...pl.ordered, ...pl.rest];
    const so = $('sortSelect'); if (so) so.value = 'manual';
    $('orderBackdrop').classList.remove('open');
    render();
    toast(`Orden aplicado a ${pl.ordered.length} personajes (Ctrl+Z para deshacer)`);
  });

  $('selSeriesBtn').addEventListener('click', async () => {
    const sel = items.filter(i => i.selected);
    if (!sel.length) return;
    const v = await promptInPage(`Serie para ${sel.length} personaje${sel.length > 1 ? 's' : ''} seleccionado${sel.length > 1 ? 's' : ''} (déjalo vacío para quitar la serie):`, sel[0].series || '');
    if (v === null) return;
    sel.forEach(i => { i.series = v.trim(); });
    render(); toast(v.trim() ? `Serie asignada: ${v.trim()}` : 'Serie quitada');
  });
  (() => { const mo = new MutationObserver(() => document.body.classList.toggle('modal-open', !!document.querySelector('.modal-backdrop.open'))); document.querySelectorAll('.modal-backdrop').forEach(b => mo.observe(b, { attributes: true, attributeFilter: ['class'] })); })();
  const moveSel = top => {
    const sel = items.filter(i => i.selected), rest = items.filter(i => !i.selected);
    items = top ? [...sel, ...rest] : [...rest, ...sel];
    render();
  };

  let spotSrc = null;
  // Personajes disponibles para una lista: todos los que todavía no están en ella
  const availableFor = l => items.filter(i => !l.members.includes(i.id));
  function updateSpotAdd() {
    const row = $('spotAddRow'), btn = $('spotAddBtn'), l = spotSrc && getList(spotSrc);
    row.hidden = !l;
    if (!l) return;
    const added = l.members.includes(spotId);
    btn.disabled = added;
    btn.textContent = added ? `Añadido a «${l.name}»` : `Añadir a «${l.name}»`;
  }
  function spotlight(_pool, srcListId) {
    // Con lista: sortea entre los personajes que NO están en esa lista. «Otro» repite sobre la misma lista.
    if (srcListId) spotSrc = srcListId;
    const l = spotSrc && getList(spotSrc);
    if (spotSrc && !l) { spotSrc = null; return toast('Esa lista ya no existe.'); }
    const arr = l ? availableFor(l) : items;
    if (!arr.length) return toast(l ? `No hay personajes disponibles: todos están en «${l.name}».` : 'No hay personajes.');
    let it; do { it = arr[Math.floor(Math.random() * arr.length)]; } while (arr.length > 1 && it.id === spotId);
    spotId = it.id;
    $('spotCard').innerHTML = `${it.image ? `<img referrerpolicy="no-referrer" src="${escapeHTML(it.image)}" alt="">` : ''}<h3>${escapeHTML(it.text)}</h3>
      <div class="hint">${it.rank ? '#' + escapeHTML(it.rank) + ' · ' + escapeHTML(rankTitle(it)) + '  ' : ''}${it.kakera ? '<i class="ic ic-gem" aria-hidden="true"></i> ' + escapeHTML(fmtNum(it.kakera)) : ''}${it.series ? '<br>' + escapeHTML(it.series) : ''}</div>`;
    updateSpotAdd();
    $('spotBackdrop').classList.add('open');
  }
  $('spotAddBtn').addEventListener('click', () => {
    const l = spotSrc && getList(spotSrc), it = getItem(spotId);
    if (!l || !it) return;
    if (l.members.includes(it.id)) return toast(`Ya está en «${l.name}».`);
    l.members.push(it.id); saveItems(); updateSpotAdd(); toast(`Añadido a «${l.name}»`);
  });
  $('spotNextBtn').addEventListener('click', () => spotlight());
  $('spotCopyBtn').addEventListener('click', () => { const it = getItem(spotId); if (it) copyText(it.text); });
  $('spotCloseBtn').addEventListener('click', () => $('spotBackdrop').classList.remove('open'));
  $('spotBackdrop').addEventListener('click', e => { if (e.target.id === 'spotBackdrop') e.target.classList.remove('open'); });

  const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
  function isMobSize() { return matchMedia('(max-width:700px)').matches; }
  if (isMobSize()) { ['sizeRange', 'wishSizeRange'].forEach(id => { const r = $(id); r.min = 1; r.max = 5; r.step = 1; }); }
  const setSize = v => {
    if (isMobSize()) { v = Math.min(5, Math.max(1, Math.round(Number(v)) || 5)); $('list').style.setProperty('--cols', 8 - v); $('sizeRange').value = v; $('sizeRange').style.setProperty('--pct', ((v - 1) / 4 * 100) + '%'); syncCompactCardEffects(); return; }
 $('list').style.setProperty('--cw', v + 'px'); $('sizeRange').value = v; $('sizeRange').style.setProperty('--pct', ((v - Number($('sizeRange').min)) / (Number($('sizeRange').max) - Number($('sizeRange').min)) * 100) + '%'); syncCompactCardEffects(); };
  $('sizeRange').addEventListener('input', e => { setSize(e.target.value); store.set(isMobSize() ? 'mudae-size-m' : 'mudae-size', e.target.value); });
  const setAccent = (a, i) => { document.documentElement.style.setProperty('--accent', a); document.documentElement.style.setProperty('--accent-ink', i); };
  $('dots').addEventListener('click', e => {
    const d = e.target.closest('.dot'); if (!d) return;
    setAccent(d.dataset.a, d.dataset.i); store.set('mudae-accent', d.dataset.a + '|' + d.dataset.i);
  });
  setSize(store.get(isMobSize() ? 'mudae-size-m' : 'mudae-size') || (isMobSize() ? 5 : $('sizeRange').value));
  if (store.get('mudae-accent')) setAccent(...store.get('mudae-accent').split('|'));

  // --- CONFIGURACIÓN: tema, color de acento y efectos ---
  const DEFAULT_ACCENT = ['#ff6f9c', '#2a0d19'];
  const D = { '--ink': '#efecfa', '--muted': '#9d98b8' };
  const THEMES = {
    noche:  { n: 'Noche',  v: { ...D, '--bg': '#15131f', '--panel': '#1e1b2e', '--panel2': '#262239', '--line': '#332e4d', '--inset': '#14111f', '--glow': '#43205a66', '--scroll': '#110f1a', '--hover': '#2f2a47' } },
    negro:  { n: 'Negro',  v: { ...D, '--bg': '#09090d', '--panel': '#131319', '--panel2': '#1b1b24', '--line': '#2a2a38', '--inset': '#0b0b10', '--glow': '#20203a55', '--scroll': '#08080b', '--hover': '#24242f' } },
    oceano: { n: 'Océano', v: { ...D, '--bg': '#0e1520', '--panel': '#152131', '--panel2': '#1c2c42', '--line': '#2a3f5c', '--inset': '#0c131c', '--glow': '#1a4a6e66', '--scroll': '#0a1018', '--hover': '#243750' } },
    bosque: { n: 'Bosque', v: { ...D, '--bg': '#111a15', '--panel': '#19261f', '--panel2': '#203229', '--line': '#2d4638', '--inset': '#0e1511', '--glow': '#1d5a3a66', '--scroll': '#0b110e', '--hover': '#294036' } },
    vino:   { n: 'Vino',   v: { ...D, '--bg': '#1a1115', '--panel': '#251920', '--panel2': '#30212a', '--line': '#4a2f3f', '--inset': '#150d11', '--glow': '#5a1d3a66', '--scroll': '#110a0d', '--hover': '#3b2833' } },
    blanco:   { n: 'Blanco',   light: 1, v: { '--ink': '#1d1a2b', '--muted': '#6a6682', '--bg': '#f5f5f9', '--panel': '#ffffff', '--panel2': '#eeeef5', '--line': '#d9d8e6', '--inset': '#fafafd', '--glow': '#ffd6e655', '--scroll': '#e6e5ef', '--hover': '#e4e3ef' } },
    crema:    { n: 'Crema',    light: 1, v: { '--ink': '#2b2418', '--muted': '#7a6f58', '--bg': '#f7f1e6', '--panel': '#fffaf0', '--panel2': '#f0e8d8', '--line': '#ddd0b8', '--inset': '#fffdf7', '--glow': '#ffe2a855', '--scroll': '#ebe2d0', '--hover': '#e8dec9' } },
    cielo:    { n: 'Cielo',    light: 1, v: { '--ink': '#14243a', '--muted': '#5a6d86', '--bg': '#eef4fb', '--panel': '#ffffff', '--panel2': '#e6eef8', '--line': '#cddbed', '--inset': '#f7faff', '--glow': '#bfe0ff66', '--scroll': '#dde7f3', '--hover': '#dce7f5' } },
    menta:    { n: 'Menta',    light: 1, v: { '--ink': '#14281e', '--muted': '#5a7566', '--bg': '#eef6f1', '--panel': '#ffffff', '--panel2': '#e4f0e8', '--line': '#c9ddd0', '--inset': '#f7fcf9', '--glow': '#bff0d466', '--scroll': '#dbeae1', '--hover': '#d9eadf' } },
    lavanda:  { n: 'Lavanda',  light: 1, v: { '--ink': '#231a3a', '--muted': '#6b5f88', '--bg': '#f3effa', '--panel': '#ffffff', '--panel2': '#ebe5f6', '--line': '#d8cdec', '--inset': '#faf8fe', '--glow': '#dcc8ff66', '--scroll': '#e3dcf0', '--hover': '#e1d9f1' } }
  };
  const themeBtn = (k, t) => `<button class="theme-btn" data-theme="${k}"><i style="background:linear-gradient(135deg,${t.v['--bg']} 50%,${t.v['--panel2']} 50%)"></i>${t.n}</button>`;
  $('themes').innerHTML =
    `<div class="theme-label">Automático</div><div class="themes-grid"><button class="theme-btn" data-theme="auto"><i style="background:linear-gradient(135deg,#15131f 50%,#f5f5f9 50%)"></i>Sistema</button></div>` +
    `<div class="theme-label">Oscuros</div><div class="themes-grid">${Object.entries(THEMES).filter(([, t]) => !t.light).map(([k, t]) => themeBtn(k, t)).join('')}</div>` +
    `<div class="theme-label">Claros</div><div class="themes-grid">${Object.entries(THEMES).filter(([, t]) => t.light).map(([k, t]) => themeBtn(k, t)).join('')}</div>`;
  const lightQuery = window.matchMedia('(prefers-color-scheme: light)');
  let currentTheme = 'noche';
  function setTheme(name) {
    currentTheme = (name === 'auto' || THEMES[name]) ? name : 'noche';
    const key = currentTheme === 'auto' ? (lightQuery.matches ? 'blanco' : 'noche') : currentTheme;
    const t = THEMES[key];
    Object.entries(t.v).forEach(([k, v]) => document.documentElement.style.setProperty(k, v));
    document.documentElement.classList.toggle('light', !!t.light);
    document.documentElement.style.colorScheme = t.light ? 'light' : 'dark';
    $('themes').querySelectorAll('.theme-btn').forEach(b => b.classList.toggle('active', b.dataset.theme === currentTheme));
  }
  $('themes').addEventListener('click', e => {
    const b = e.target.closest('.theme-btn'); if (!b) return;
    setTheme(b.dataset.theme); store.set('mudae-theme', b.dataset.theme);
  });
  if (lightQuery.addEventListener) lightQuery.addEventListener('change', () => { if (currentTheme === 'auto') setTheme('auto'); });
  setTheme(store.get('mudae-theme') || 'noche');

  // Color de acento: marcar el activo y permitir uno personalizado
  const inkFor = hex => {
    const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#1a1020' : '#ffffff';
  };
  function markAccent() {
    const cur = (document.documentElement.style.getPropertyValue('--accent').trim() || DEFAULT_ACCENT[0]).toLowerCase();
    $('dots').querySelectorAll('.dot').forEach(d => d.classList.toggle('active', d.dataset.a === cur));
    if (/^#[0-9a-f]{6}$/.test(cur)) $('accentCustom').value = cur;
  }
  $('dots').addEventListener('click', e => { if (e.target.closest('.dot')) markAccent(); });
  $('accentCustom').addEventListener('input', e => {
    const c = e.target.value; setAccent(c, inkFor(c)); store.set('mudae-accent', c + '|' + inkFor(c)); markAccent();
  });
  markAccent();

  // Efectos de brillo (kakera) y de rank: se pueden apagar por separado o ambos
  const fx = { shine: true, rank: true, where: 'both' };
  try { const v = JSON.parse(store.get('mudae-fx') || 'null'); if (v) { fx.shine = v.shine !== false; fx.rank = v.rank !== false; if (['both', 'main', 'lists', 'wishlist', 'none'].includes(v.where)) fx.where = v.where; } } catch (e) {}
  function applyFx() {
    document.body.classList.toggle('fx-no-shine', !fx.shine);
    document.body.classList.toggle('fx-no-rank', !fx.rank);
    document.body.classList.toggle('fx-off-main', fx.where === 'lists' || fx.where === 'wishlist' || fx.where === 'none');
    document.body.classList.toggle('fx-off-lists', fx.where === 'main' || fx.where === 'wishlist' || fx.where === 'none');
    document.body.classList.toggle('fx-off-wishlist', fx.where === 'main' || fx.where === 'lists' || fx.where === 'none');
    $('fxShine').checked = fx.shine; $('fxRank').checked = fx.rank;
    document.querySelectorAll('#fxWhere [data-fxw]').forEach(b => { const on = b.dataset.fxw === fx.where; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
  }
  $('fxWhere').addEventListener('click', e => {
    const b = e.target.closest('[data-fxw]'); if (!b) return;
    fx.where = b.dataset.fxw; store.set('mudae-fx', JSON.stringify(fx)); applyFx();
  });
  [['fxShine', 'shine'], ['fxRank', 'rank']].forEach(([id, k]) => $(id).addEventListener('change', () => {
    fx[k] = $(id).checked; store.set('mudae-fx', JSON.stringify(fx)); applyFx();
  }));
  applyFx();

  // Opciones generales (tarjetas, animaciones, confirmaciones)
  const OPT_DEFAULTS = { ui: true, names: true, rank: true, ka: true, actions: false, tags: false, mobileCompact: true, compactPerf: true, confirm: true, series: true };
  const opts = { ...OPT_DEFAULTS };
  try { Object.assign(opts, JSON.parse(store.get('mudae-opts') || '{}')); } catch (e) {}
  function applyOpts() {
    const c = document.body.classList;
    compactCardOptimization = opts.compactPerf !== false;
    c.toggle('no-ui-anim', !opts.ui); c.toggle('hide-names', !opts.names);
    c.toggle('hide-rank', !opts.rank); c.toggle('hide-ka', !opts.ka); c.toggle('show-actions', !!opts.actions);
    c.toggle('hide-tags', !opts.tags); c.toggle('hide-series', !opts.series); c.toggle('mobile-compact', !!opts.mobileCompact);
    document.querySelectorAll('input[data-opt]').forEach(i => { i.checked = !!opts[i.dataset.opt]; });
    syncCompactCardEffects();
  }
  document.querySelectorAll('input[data-opt]').forEach(i => i.addEventListener('change', () => {
    opts[i.dataset.opt] = i.checked; store.set('mudae-opts', JSON.stringify(opts)); applyOpts();
  }));
  applyOpts();

  // Abrir / cerrar / restablecer
  const settingsBackdrop = $('settingsBackdrop');
  const SET_KEYS = ['mudae-theme', 'mudae-accent', 'mudae-fx', 'mudae-opts'];
  let setSnap = null;
  const takeSnap = () => ({ store: SET_KEYS.map(k => store.get(k)), theme: currentTheme, fx: { ...fx }, opts: { ...opts },
    accent: ['--accent', '--accent-ink'].map(p => document.documentElement.style.getPropertyValue(p)) });
  const closeSettings = () => settingsBackdrop.classList.remove('open');
  async function requestCloseSettings() {
    const now = takeSnap(), same = k => JSON.stringify(now[k]) === JSON.stringify(setSnap[k]);
    if (['theme', 'fx', 'opts', 'accent'].every(same)) return closeSettings();
    const action = await confirmInPage('Cambiaste la configuración. ¿Quieres guardar los cambios?');
    if (action === 'cancel') return;
    if (action !== 'save') {
      SET_KEYS.forEach((k, i) => { const v = setSnap.store[i]; try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} });
      setAccent(...setSnap.accent); setTheme(setSnap.theme); Object.assign(fx, setSnap.fx); Object.assign(opts, setSnap.opts);
      applyFx(); applyOpts(); markAccent();
    }
    closeSettings();
  }
  $('settingsBtn').addEventListener('click', () => { markAccent(); setSnap = takeSnap(); settingsBackdrop.classList.add('open'); });
  $('settingsCloseBtn').addEventListener('click', closeSettings);
  $('settingsXBtn').addEventListener('click', requestCloseSettings);
  settingsBackdrop.addEventListener('click', e => { if (e.target === settingsBackdrop) requestCloseSettings(); });
  $('settingsResetBtn').addEventListener('click', () => {
    ['mudae-theme', 'mudae-accent', 'mudae-fx'].forEach(k => { try { localStorage.removeItem(k); } catch (e) {} });
    try { localStorage.removeItem('mudae-opts'); } catch (e) {}
    setAccent(...DEFAULT_ACCENT); setTheme('noche'); fx.shine = fx.rank = true; fx.where = 'both'; applyFx(); markAccent();
    Object.assign(opts, OPT_DEFAULTS); applyOpts();
    toast('Configuración restablecida');
  });

  document.addEventListener('keydown', e => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (mod && k === 'z' && !e.shiftKey && !typing) { e.preventDefault(); undo(); }
    else if (mod && (k === 'y' || (k === 'z' && e.shiftKey)) && !typing) { e.preventDefault(); redo(); }
    else if (e.key === '/' && !typing) { e.preventDefault(); $('filterInput').focus(); }
    else if (e.key === 'Escape') {
      if (appConfirmBackdrop.classList.contains('open')) finishAppConfirm('cancel');
      else if (tagManagerBackdrop.classList.contains('open')) closeTagManager();
      else if (modalBackdrop.classList.contains('open')) requestCloseEditModal();
      else if (settingsBackdrop.classList.contains('open')) requestCloseSettings();
      else document.querySelectorAll('.modal-backdrop.open').forEach(m => m.classList.remove('open'));
    }
  });

  // --- BARRA DE SELECCIÓN (celular/tablet) ---
  $('selBar').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.sb) $(b.dataset.sb).click();
  });

  // --- ARRASTRE TÁCTIL (mantener presionado) ---
  (function () {
    try { new DataTransfer(); new DragEvent('x'); } catch (e) { return; }
    let timer, scroller, src, box, ghost, dt, active = false, sx = 0, sy = 0, px = 0, py = 0, over = null, lastTouch = 0, justDragged = 0;
    const fire = (type, target, rel) => target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: px, clientY: py, relatedTarget: rel || null, dataTransfer: dt }));
    const place = () => { ghost.style.left = (px - ghost.offsetWidth / 2) + 'px'; ghost.style.top = (py - ghost.offsetHeight / 2) + 'px'; };
    let touchDragClass = null;
    const cleanup = () => { clearTimeout(timer); clearInterval(scroller); if (ghost) ghost.remove(); ghost = null; active = false; over = null; if (touchDragClass) document.body.classList.remove(touchDragClass); touchDragClass = null; };

    // Evita que el navegador inicie su propio arrastre nativo tras un toque
    document.addEventListener('dragstart', e => { if (e.isTrusted && Date.now() - lastTouch < 1500) { e.preventDefault(); e.stopPropagation(); } }, true);
    document.addEventListener('contextmenu', e => { if (Date.now() - lastTouch < 1500 && e.target.closest('.item')) e.preventDefault(); });
    document.addEventListener('click', e => { if (Date.now() - justDragged < 500) { e.stopPropagation(); e.preventDefault(); } }, true);

    function begin() {
      dt = new DataTransfer(); active = true;
      touchDragClass = box && box.id === 'viewLists' ? 'is-dragging-list' : 'is-dragging';
      document.body.classList.add(touchDragClass);
      fire('dragstart', src);
      ghost = src.cloneNode(true);
      ghost.classList.remove('dragging', 'over');
      Object.assign(ghost.style, { position: 'fixed', width: src.offsetWidth + 'px', zIndex: 300, pointerEvents: 'none', opacity: '.92', margin: '0', transition: 'none', transform: 'scale(.92) rotate(-3deg)' });
      document.body.appendChild(ghost); place();
      if (navigator.vibrate) navigator.vibrate(12);
      scroller = setInterval(() => { if (py < 90) window.scrollBy(0, -14); else if (py > innerHeight - 90) window.scrollBy(0, 14); }, 16);
    }

    document.addEventListener('touchstart', e => {
      lastTouch = Date.now();
      const c = e.touches.length === 1 && e.target.closest('.item[draggable="true"], .pocket-card[draggable="true"]');
      if (!c || e.target.closest('button')) return;
      src = c; box = c.closest('#list, #viewLists, #wishGrid, #pocketGrid');
      sx = px = e.touches[0].clientX; sy = py = e.touches[0].clientY;
      timer = setTimeout(begin, 300);
    }, { passive: true });

    document.addEventListener('touchmove', e => {
      const t = e.touches[0]; px = t.clientX; py = t.clientY;
      if (!active) { if (Math.hypot(px - sx, py - sy) > 10) clearTimeout(timer); return; }
      e.preventDefault(); place();
      const el = document.elementFromPoint(px, py);
      if (el !== over) { if (over) fire('dragleave', over, el); over = el; }
      if (el) fire('dragover', el);
    }, { passive: false });

    const finish = drop => e => {
      clearTimeout(timer);
      if (!active) return;
      if (e.cancelable) e.preventDefault();
      const el = document.elementFromPoint(px, py);
      if (drop && el) fire('drop', el);
      fire('dragend', box);
      justDragged = Date.now(); cleanup();
    };
    document.addEventListener('touchend', finish(true));
    document.addEventListener('touchcancel', finish(false));
  })();


  // =====================================================================
  // EXPORTAR ORDEN COMO PDF / IMAGEN(ES)
  // Se dibuja en canvas (sin imágenes remotas, así nunca se "ensucia" el canvas por CORS).
  // Muestra posición, nombre, serie, kakera, rank y los efectos (brillo por kakera y nivel de rank).
  // Si hay muchos personajes se divide en varias páginas.
  // =====================================================================
  const REP = { W: 1240, H: 1754, M: 40, ROW: 112, CGAP: 16, COLS: 5, CTOP1: 358, CTOPN: 124, TOP1: 372, TOPN: 112, BOT: 54 };
  const FONT = "'Nunito','Segoe UI',system-ui,sans-serif";
  function repRoundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function repFit(c, text, maxW) { text = String(text ?? ''); if (c.measureText(text).width <= maxW) return text; while (text.length > 1 && c.measureText(text + '…').width > maxW) text = text.slice(0, -1); return text.trimEnd() + '…'; }
  function tierInfo(item) { const k = tierOf(item); return TIERS.find(t => t.k === k) || TIERS[0]; }
  function repStats(arr, withRank) {
    const totalKa = arr.reduce((a, i) => a + num(i.kakera), 0);
    const st = { count: arr.length, totalKa };
    if (withRank) {
      const ranks = arr.map(i => num(i.rank)).filter(r => r > 0).sort((a, b) => a - b);
      const top = ranks.slice(0, 15);
      st.ranked = ranks.length; st.topN = top.length;
      st.sumTop = top.reduce((a, b) => a + b, 0);
      st.avg = ranks.length ? Math.round(ranks.reduce((a, b) => a + b, 0) / ranks.length) : 0;
    }
    return st;
  }
  const nf = n => Number(n).toLocaleString('en-US');

  // Carga de imágenes: directo (CORS) -> proxies de imágenes con CORS -> marcador. Así el canvas no se 'ensucia'.
  const imgCache = new Map();
  function loadImgEl(src) {
    return new Promise(res => {
      const im = new Image(); im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer';
      const t = setTimeout(() => { im.onload = im.onerror = null; res(null); }, 15000);
      im.onload = () => { clearTimeout(t); res(im); };
      im.onerror = () => { clearTimeout(t); res(null); };
      im.src = src;
    });
  }
  async function loadReportImage(url) {
    if (!url) return null;
    if (imgCache.has(url)) return imgCache.get(url);
    const tries = /^data:/i.test(url) ? [url] : [
      url,
      'https://wsrv.nl/?output=jpg&w=240&url=' + encodeURIComponent(url),
      'https://images.weserv.nl/?output=jpg&w=240&url=' + encodeURIComponent(url),
      'https://corsproxy.io/?' + encodeURIComponent(url)
    ];
    let im = null;
    for (const t of tries) { im = await loadImgEl(t); if (im) break; }
    imgCache.set(url, im);
    return im;
  }
  async function preloadReportImages(arr) {
    const urls = [...new Set(arr.map(i => i.image).filter(Boolean))], map = new Map();
    let done = 0, next = 0, ok = 0;
    const worker = async () => {
      while (next < urls.length) {
        const u = urls[next++]; const im = await loadReportImage(u);
        if (im) { map.set(u, im); ok++; }
        done++; toast(`Cargando imágenes ${done}/${urls.length}…`);
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, urls.length) }, worker));
    return { map, total: urls.length, ok };
  }


  // Dibuja una card como en la ventana principal: imagen, nombre, insignias y efectos (brillo por kakera / nivel de rank)
  function drawReportCard(c, it, pos, x, y, w, h, im, P) {
    const t = Number((tierOf(it).match(/\d+/) || [0])[0]), ti = TIERS[t], rt = rankTier(it), ri = RANKS[rt];
    const rnd = seeded(it.id * 7919 + 13), R = 16;
    const glow = [0, 0, 14, 18, 22, 26, 30, 36, 42, 48][t] || 0;
    // halo + fondo
    c.save();
    if (glow) { c.shadowColor = ti.c; c.shadowBlur = glow; }
    c.fillStyle = P.PANEL2; repRoundRect(c, x, y, w, h, R); c.fill();
    c.restore();
    // contenido recortado
    c.save(); repRoundRect(c, x, y, w, h, R); c.clip();
    if (im) {
      const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, k = Math.max(w / iw, h / ih), sw = w / k, sh = h / k;
      c.drawImage(im, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
    } else {
      c.fillStyle = P.PANEL2; c.fillRect(x, y, w, h); c.fillStyle = P.MUTED; c.font = `700 15px ${FONT}`; c.textAlign = 'center';
      c.fillText(it.image ? 'Sin carga' : 'Sin imagen', x + w / 2, y + h / 2); c.textAlign = 'left';
    }
    // tinte de color y brillo diagonal según el nivel
    if (t >= 2) { const g = c.createLinearGradient(x, y + h, x, y); g.addColorStop(0, ti.c + '55'); g.addColorStop(.45, ti.c + '00'); c.fillStyle = g; c.fillRect(x, y, w, h); }
    if (t >= 4) {
      const g = c.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.42, 'rgba(255,255,255,0)'); g.addColorStop(.5, `rgba(255,255,255,${(0.1 + t * 0.03).toFixed(2)})`); g.addColorStop(.58, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(x, y, w, h);
    }
    // chispas (niveles altos)
    if (t >= 7) {
      const cols = t === 9 ? ['#ff6b5c', '#ff9f43', '#ffd24d', '#fff0a0'] : ['#ffcb5c', '#ffd98a', '#fff0a0'], nP = t === 9 ? 22 : t === 8 ? 12 : 7;
      for (let i = 0; i < nP; i++) {
        const px = x + 8 + rnd() * (w - 16), py = y + h * (0.25 + rnd() * 0.7), r = 1.6 + rnd() * 2.4, col = cols[Math.floor(rnd() * cols.length)];
        c.save(); c.shadowColor = col; c.shadowBlur = 8; c.fillStyle = col; c.beginPath(); c.arc(px, py, r, 0, 7); c.fill(); c.restore();
      }
      for (let i = 0; i < (t >= 8 ? 4 : 2); i++) {
        const px = x + 14 + rnd() * (w - 28), py = y + 40 + rnd() * (h - 120), r = 6 + rnd() * 6;
        c.save(); c.shadowColor = '#fff0a0'; c.shadowBlur = 10; c.fillStyle = '#fff6c8'; c.beginPath();
        for (let q = 0; q < 8; q++) { const a = q * Math.PI / 4 - Math.PI / 2, rr = q % 2 ? r * .28 : r; c.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr); }
        c.closePath(); c.fill(); c.restore();
      }
    }
    // nombre + serie abajo
    const gh = 118, g2 = c.createLinearGradient(0, y + h - gh, 0, y + h); g2.addColorStop(0, 'rgba(12,10,22,0)'); g2.addColorStop(1, 'rgba(12,10,22,.95)');
    c.fillStyle = g2; c.fillRect(x, y + h - gh, w, gh);
    c.textAlign = 'center'; c.fillStyle = '#fff'; c.font = `800 18px ${FONT}`;
    const words = String(it.text || 'Sin nombre').split(' '); const lines = []; let cur = '';
    words.forEach(wd => { const tr = cur ? cur + ' ' + wd : wd; if (c.measureText(tr).width > w - 20 && cur) { lines.push(cur); cur = wd; } else cur = tr; });
    if (cur) lines.push(cur);
    const shown = lines.slice(0, 2); if (lines.length > 2) shown[1] = repFit(c, shown[1] + ' ' + lines.slice(2).join(' '), w - 20);
    const hasSer = !!it.series, base = y + h - 12 - (hasSer ? 20 : 0) - (shown.length - 1) * 22;
    shown.forEach((ln, i) => c.fillText(repFit(c, ln, w - 20), x + w / 2, base + i * 22));
    if (hasSer) { c.fillStyle = 'rgba(255,255,255,.7)'; c.font = `700 13px ${FONT}`; c.fillText(repFit(c, it.series, w - 20), x + w / 2, y + h - 14); }
    c.textAlign = 'left';
    // insignias: rank y kakera
    const badge = (bx, by, txt, color, o2) => {
      c.font = `800 ${o2.fs || 15}px ${FONT}`; const bw = c.measureText(txt).width + 16, bh = 25;
      c.save(); if (o2.glow) { c.shadowColor = o2.glow; c.shadowBlur = 10; }
      if (o2.gold) { const g = c.createLinearGradient(bx, by, bx + bw, by); g.addColorStop(0, '#ffd24d'); g.addColorStop(.5, '#fffbe0'); g.addColorStop(1, '#ffd24d'); c.fillStyle = g; }
      else c.fillStyle = o2.bg || 'rgba(12,10,22,.78)';
      repRoundRect(c, bx, by, bw, bh, 7); c.fill(); c.restore();
      if (o2.border) { c.strokeStyle = o2.border; c.lineWidth = 1.6; repRoundRect(c, bx, by, bw, bh, 7); c.stroke(); }
      c.fillStyle = color; c.fillText(txt, bx + 8, by + bh - 7); return bw;
    };
    let by = y + 8;
    if (it.rank) {
      const strong = rt >= 1 && rt <= 4;
      badge(x + 8, by, '#' + nf(num(it.rank)), rt === 1 ? '#2a1c00' : ri.c, { fs: rt === 1 ? 17 : rt === 2 ? 16 : 15, gold: rt === 1, border: rt === 1 ? '#fff6c8' : (strong ? ri.c : ri.c + '88'), glow: strong ? ri.c : null });
      by += 30;
      if (rt === 1) { // destellos del rank mítico
        const rr = seeded(it.id * 104729 + 7);
        for (let i = 0; i < 9; i++) { const a = (-50 + rr() * 180) * Math.PI / 180, d = 26 + rr() * 30; c.fillStyle = '#fff6c8'; c.beginPath(); c.arc(x + 30 + Math.cos(a) * d, y + 20 + Math.sin(a) * d, 1.2 + rr() * 1.8, 0, 7); c.fill(); }
      }
    }
    if (it.kakera) badge(x + 8, by, '💎 ' + nf(num(it.kakera)), P.KA, { border: t >= 4 ? ti.c : null, glow: t >= 6 ? ti.c : null });
    // número de posición (arriba a la derecha)
    c.font = `800 14px ${FONT}`; const ps = '#' + pos + '', pw = c.measureText(ps).width + 14;
    c.fillStyle = 'rgba(12,10,22,.7)'; repRoundRect(c, x + w - pw - 8, y + 8, pw, 24, 12); c.fill();
    c.fillStyle = 'rgba(255,255,255,.85)'; c.fillText(ps, x + w - pw - 1, y + 25);
    c.restore();
    // borde de color según el brillo
    c.strokeStyle = t ? ti.c : P.LINE; c.lineWidth = t >= 4 ? 3.5 : t ? 2.5 : 2; repRoundRect(c, x, y, w, h, R); c.stroke();
  }

  function drawReportPage(arr, o, pageIdx, pages, from, to) {
    const { W, H, M } = REP, S = 1;
    const cv = document.createElement('canvas'); cv.width = W * S; cv.height = H * S;
    const c = cv.getContext('2d');
    const cs = getComputedStyle(document.documentElement);
    const col = (v, d) => (cs.getPropertyValue(v).trim() || d);
    const BG = col('--bg', '#15131f'), PANEL = col('--panel', '#1e1b2e'), PANEL2 = col('--panel2', '#262239'), INK = col('--ink', '#efecfa'),
          MUTED = col('--muted', '#9d98b8'), LINE = col('--line', '#332e4d'), ACC = col('--accent', '#ff6f9c'), KA = col('--ka', '#6fe0ff'), RK = col('--rank', '#ffcb5c');
    c.fillStyle = BG; c.fillRect(0, 0, W, H);
    c.textBaseline = 'alphabetic';
    let y = 0;
    if (pageIdx === 0) {
      // Cabecera con resumen
      c.fillStyle = PANEL; repRoundRect(c, M, M, W - 2 * M, 296, 22); c.fill();
      c.strokeStyle = LINE; c.lineWidth = 2; c.stroke();
      c.fillStyle = INK; c.font = `900 46px ${FONT}`; c.fillText(repFit(c, o.title, W - 2 * M - 60), M + 30, M + 70);
      c.fillStyle = MUTED; c.font = `700 19px ${FONT}`;
      c.fillText(o.subtitle + ' · ' + new Date().toLocaleDateString('es'), M + 30, M + 102);
      const boxes = [['Personajes', nf(o.st.count), INK], ['Kakera total', nf(o.st.totalKa) + ' ka', KA]];
      if (o.withRank) {
        boxes.push([`Suma rank top ${o.st.topN || 15}`, o.st.topN ? '#' + nf(o.st.sumTop) : '—', RK]);
        boxes.push([`Promedio rank (${nf(o.st.ranked)} con rank)`, o.st.ranked ? '#' + nf(o.st.avg) : '—', RK]);
      }
      const gap = 16, bw = (W - 2 * M - 60 - gap * (boxes.length - 1)) / boxes.length, by = M + 128;
      boxes.forEach((b, i) => {
        const bx = M + 30 + i * (bw + gap);
        c.fillStyle = PANEL2; repRoundRect(c, bx, by, bw, 132, 16); c.fill();
        c.fillStyle = MUTED; c.font = `800 17px ${FONT}`; c.fillText(repFit(c, b[0], bw - 30), bx + 18, by + 36);
        c.fillStyle = b[2]; c.font = `900 ${o.withRank ? 34 : 42}px ${FONT}`; c.fillText(repFit(c, b[1], bw - 30), bx + 18, by + 92);
      });
      y = REP.TOP1;
    } else {
      c.fillStyle = INK; c.font = `900 30px ${FONT}`; c.fillText(repFit(c, o.title, 760), M, M + 38);
      c.fillStyle = MUTED; c.font = `700 17px ${FONT}`;
      c.fillText(`${nf(o.st.count)} personajes · ${nf(o.st.totalKa)} ka`, M, M + 66);
      y = REP.TOPN;
    }
    if (o.layout === 'cards') {
      const COLS = o.cols || REP.COLS, gx = REP.CGAP, cw = (W - 2 * M - gx * (COLS - 1)) / COLS, ch = Math.round(cw * 14 / 9);
      const gy0 = pageIdx === 0 ? REP.CTOP1 : REP.CTOPN;
      for (let n = from; n < to; n++) {
        const k = n - from, cx = M + (k % COLS) * (cw + gx), cy = gy0 + Math.floor(k / COLS) * (ch + gx);
        drawReportCard(c, arr[n], n + 1, cx, cy, cw, ch, o.imgs && o.imgs.get(arr[n].image), { PANEL2, LINE, MUTED, KA });
      }
    } else {
    // Encabezado de columnas
    const X = { pos: M + 16, img: M + 54, name: M + 140, ka: 720, rk: 830, fx1: 922, fx2: 1066 };
    c.fillStyle = MUTED; c.font = `800 15px ${FONT}`;
    c.fillText('#', X.pos, y - 12); c.fillText('IMG', X.img + 8, y - 12); c.fillText('PERSONAJE · SERIE', X.name, y - 12); c.fillText('KAKERA', X.ka, y - 12);
    c.fillText('RANK', X.rk, y - 12); c.fillText('BRILLO', X.fx1, y - 12); c.fillText('NIVEL RANK', X.fx2, y - 12);
    c.strokeStyle = LINE; c.lineWidth = 2; c.beginPath(); c.moveTo(M, y); c.lineTo(W - M, y); c.stroke();
    // Filas
    for (let n = from; n < to; n++) {
      const it = arr[n], ry = y + 8 + (n - from) * REP.ROW, mid = ry + REP.ROW / 2;
      const ti = tierInfo(it), ri = RANKS[rankTier(it)];
      if ((n - from) % 2 === 0) { c.fillStyle = '#ffffff08'; repRoundRect(c, M, ry, W - 2 * M, REP.ROW - 6, 12); c.fill(); }
      // franja y halo del color del brillo
      if (ti.k) {
        const g = c.createLinearGradient(M, 0, M + 360, 0); g.addColorStop(0, ti.c + '40'); g.addColorStop(1, ti.c + '00');
        c.fillStyle = g; repRoundRect(c, M, ry, 360, REP.ROW - 6, 12); c.fill();
      }
      c.fillStyle = ti.k ? ti.c : LINE; repRoundRect(c, M, ry + 4, 6, REP.ROW - 14, 3); c.fill();
      c.fillStyle = MUTED; c.font = `800 18px ${FONT}`; c.fillText(String(n + 1), X.pos, mid + 6);
      // miniatura (recorte tipo 'cover' con esquinas redondeadas)
      { const tw = 68, th = 98, tx = X.img, ty = ry + (REP.ROW - 6 - th) / 2, im = o.imgs && o.imgs.get(it.image);
        c.save(); repRoundRect(c, tx, ty, tw, th, 9); c.clip();
        if (im) {
          const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, k = Math.max(tw / iw, th / ih), sw = tw / k, sh = th / k;
          c.drawImage(im, (iw - sw) / 2, (ih - sh) / 2, sw, sh, tx, ty, tw, th);
        } else {
          c.fillStyle = PANEL2; c.fillRect(tx, ty, tw, th); c.fillStyle = MUTED; c.font = `700 11px ${FONT}`; c.textAlign = 'center';
          c.fillText(it.image ? 'sin carga' : 'sin img', tx + tw / 2, ty + th / 2 + 4); c.textAlign = 'left';
        }
        c.restore();
        c.strokeStyle = ti.k ? ti.c : LINE; c.lineWidth = 2; repRoundRect(c, tx, ty, tw, th, 9); c.stroke(); }
      c.fillStyle = INK; c.font = `800 22px ${FONT}`; c.fillText(repFit(c, it.text || 'Sin nombre', X.ka - X.name - 20), X.name, mid - 3);
      c.fillStyle = MUTED; c.font = `700 15px ${FONT}`; c.fillText(repFit(c, it.series || 'Sin serie', X.ka - X.name - 20), X.name, mid + 17);
      c.font = `900 21px ${FONT}`;
      c.fillStyle = it.kakera ? KA : MUTED; c.fillText(it.kakera ? nf(num(it.kakera)) + ' ka' : '—', X.ka, mid + 7);
      c.fillStyle = it.rank ? RK : MUTED; c.fillText(it.rank ? '#' + nf(num(it.rank)) : '—', X.rk, mid + 7);
      // Chips de efectos
      const chip = (x, w, label, color, on, star) => {
        c.fillStyle = on ? color + '26' : '#ffffff08'; repRoundRect(c, x, mid - 17, w, 34, 17); c.fill();
        c.strokeStyle = on ? color : LINE; c.lineWidth = 2; c.stroke();
        c.fillStyle = on ? color : MUTED; c.font = `800 15px ${FONT}`; c.textAlign = 'center';
        c.fillText(repFit(c, (star ? '★ ' : '') + label, w - 16), x + w / 2, mid + 5); c.textAlign = 'left';
      };
      chip(X.fx1 - 4, 132, ti.k ? ti.n : 'Sin brillo', ti.c, !!ti.k, ti.k === 'tier-8' || ti.k === 'tier-9');
      chip(X.fx2 - 4, 128, it.rank ? ri.n : 'Sin rank', ri.c, !!it.rank, rankTier(it) === 1);
    }
    }
    // Pie
    c.fillStyle = MUTED; c.font = `700 15px ${FONT}`;
    c.fillText('Mudae Arranger', M, H - 26);
    c.textAlign = 'right'; c.fillText(`Página ${pageIdx + 1} / ${pages} · ${from + 1}–${to} de ${arr.length}`, W - M, H - 26); c.textAlign = 'left';
    return cv;
  }

  function buildReportCanvases(arr, o) {
    let first, rest;
    if (o.layout === 'cards') {
      const ch = Math.round(((REP.W - 2 * REP.M - REP.CGAP * (REP.COLS - 1)) / REP.COLS) * 14 / 9), step = ch + REP.CGAP;
      first = Math.floor((REP.H - REP.CTOP1 - REP.BOT + REP.CGAP) / step) * REP.COLS;
      rest = Math.floor((REP.H - REP.CTOPN - REP.BOT + REP.CGAP) / step) * REP.COLS;
    } else {
      first = Math.floor((REP.H - REP.TOP1 - REP.BOT) / REP.ROW); rest = Math.floor((REP.H - REP.TOPN - REP.BOT) / REP.ROW);
    }
    const ranges = [[0, Math.min(arr.length, first)]]; let i = ranges[0][1];
    while (i < arr.length) { ranges.push([i, Math.min(arr.length, i + rest)]); i += rest; }
    return ranges.map((r, idx) => drawReportPage(arr, o, idx, ranges.length, r[0], r[1]));
  }

  function dlBlob(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const safeName = t => String(t || 'lista').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w\-]+/g, '_').replace(/^_+|_+$/g, '') || 'lista';
  const canvasBlob = (cv, type, q) => new Promise(res => cv.toBlob(res, type, q));

  // El solape entre mosaicos oculta las costuras que algunos visores dibujan al teselar imágenes grandes.
  async function buildPdf(canvases) {
    const enc = new TextEncoder(), parts = [], offsets = [];
    let len = 0, nextObj = 3;
    const push = d => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); len += b.length; };
    const obj = (n, d) => { offsets[n] = len; push(`${n} 0 obj\n`); push(d); push('\nendobj\n'); };
    const PW = 595.28, PH = 841.89, tileSize = 256, bleed = 2, pages = [];
    for (const cv of canvases) {
      const page = { pageId: nextObj++, contentId: nextObj++, width: cv.width, height: cv.height, tiles: [] };
      for (let y = 0; y < cv.height; y += tileSize) {
        for (let x = 0; x < cv.width; x += tileSize) {
          const sx = Math.max(0, x - bleed), sy = Math.max(0, y - bleed);
          const ex = Math.min(cv.width, x + tileSize + bleed), ey = Math.min(cv.height, y + tileSize + bleed);
          const tileCanvas = document.createElement('canvas');
          tileCanvas.width = ex - sx; tileCanvas.height = ey - sy;
          tileCanvas.getContext('2d').drawImage(cv, sx, sy, tileCanvas.width, tileCanvas.height, 0, 0, tileCanvas.width, tileCanvas.height);
          const blob = await canvasBlob(tileCanvas, 'image/jpeg', 1);
          if (!blob) throw new Error('No se pudo codificar un bloque de la página PDF.');
          page.tiles.push({ x: sx, y: sy, width: tileCanvas.width, height: tileCanvas.height, jpg: new Uint8Array(await blob.arrayBuffer()), id: nextObj++ });
          tileCanvas.width = 0; tileCanvas.height = 0;
        }
      }
      pages.push(page);
    }

    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map(p => `${p.pageId} 0 R`).join(' ')}] >>`);
    for (const page of pages) {
      const xobjects = page.tiles.map((tile, i) => `/Im${i} ${tile.id} 0 R`).join(' ');
      obj(page.pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << ${xobjects} >> >> /Contents ${page.contentId} 0 R >>`);
      const content = page.tiles.map((tile, i) => {
        const x = tile.x / page.width * PW, y = PH - (tile.y + tile.height) / page.height * PH;
        const w = tile.width / page.width * PW, h = tile.height / page.height * PH;
        return `q ${w} 0 0 ${h} ${x} ${y} cm /Im${i} Do Q`;
      }).join('\n');
      obj(page.contentId, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
      for (const tile of page.tiles) {
        offsets[tile.id] = len;
        push(`${tile.id} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${tile.width} /Height ${tile.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${tile.jpg.length} >>\nstream\n`);
        push(tile.jpg); push('\nendstream\nendobj\n');
      }
    }
    const total = nextObj, xref = len;
    let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
    for (let n = 1; n < total; n++) x += String(offsets[n]).padStart(10, '0') + ' 00000 n \n';
    push(x + `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    return new Blob(parts, { type: 'application/pdf' });
  }

  async function exportReport(arr, o, kind) {
    if (!arr.length) return toast('No hay personajes para exportar.');
    toast('Generando ' + (kind === 'pdf' ? 'PDF' : 'imagen') + '…');
    try {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      await new Promise(r => setTimeout(r, 30));
      o.st = repStats(arr, o.withRank);
      const pre = await preloadReportImages(arr); o.imgs = pre.map;
      const cvs = buildReportCanvases(arr, o), base = safeName(o.title);
      if (kind === 'pdf') {
        dlBlob(await buildPdf(cvs), base + '.pdf');
        toast(`PDF listo (${cvs.length} página${cvs.length > 1 ? 's' : ''})` + (pre.total > pre.ok ? ` · ${pre.total - pre.ok} imágenes no cargaron.` : '.'));
      } else {
        for (let i = 0; i < cvs.length; i++) {
          dlBlob(await canvasBlob(cvs[i], 'image/png'), cvs.length > 1 ? `${base}_${String(i + 1).padStart(2, '0')}.png` : base + '.png');
          if (i < cvs.length - 1) await new Promise(r => setTimeout(r, 350));
        }
        toast((cvs.length > 1 ? `${cvs.length} imágenes descargadas (si faltan, permite descargas múltiples)` : 'Imagen lista') + (pre.total > pre.ok ? ` · ${pre.total - pre.ok} no cargaron.` : '.'));
      }
    } catch (err) { console.error(err); toast('No se pudo generar el archivo.'); }
  }

  // --- Ventana de exportación (un solo botón: formato + diseño) ---
  const expBackdrop = document.getElementById('expBackdrop');
  let expCtx = null, expPrefs = { fmt: 'pdf', layout: 'cards', order: 'current', reverse: false, cols: 5 };
  try { Object.assign(expPrefs, JSON.parse(localStorage.getItem('mudae-export') || '{}')); } catch (e) {}
  function syncExpUI() {
    document.querySelectorAll('#expFmt .expopt').forEach(b => b.classList.toggle('active', b.dataset.fmt === expPrefs.fmt));
    document.querySelectorAll('#expLayout .expopt').forEach(b => b.classList.toggle('active', b.dataset.lay === expPrefs.layout));
    const so = document.getElementById('expOrder');
    if (so) so.value = [...so.options].some(o => o.value === expPrefs.order) ? expPrefs.order : 'current';
    syncEnhancedSelect(so);
    const cs = document.getElementById('expCols'), cr = document.getElementById('expColsRow');
    if (cs) cs.value = String(expPrefs.cols || 5);
    if (cr) cr.style.display = expPrefs.layout === 'cards' ? '' : 'none'; schedulePreview();
  }

  // Ordena una copia de la lista solo para exportar (no toca el orden real de las tarjetas)
  function sortForExport(arr, mode, reverse) {
    const out = arr.slice();
    const kk = i => num(i.kakera);
    const rk = i => i.rank ? num(i.rank) : Infinity;
    const nm = i => (i.text || '').toLowerCase();
    if (mode && mode !== 'current') {
      if (mode.startsWith('series-')) {
        const sc = new Map(); out.forEach(i => { const k = serKey(i); sc.set(k, (sc.get(k) || 0) + 1); });
        const byName = (ka, kb) => ka.localeCompare(kb, 'es', { sensitivity: 'base' });
        out.sort((a, b) => {
          const ka = serKey(a), kb = serKey(b);
          if (ka === kb) return 0;                 // misma serie: se conserva el orden actual
          if (!ka) return 1; if (!kb) return -1;   // sin serie al final
          if (mode === 'series-az') return byName(ka, kb);
          if (mode === 'series-za') return byName(kb, ka);
          if (mode === 'series-desc') return (sc.get(kb) - sc.get(ka)) || byName(ka, kb);
          return (sc.get(ka) - sc.get(kb)) || byName(ka, kb);
        });
      } else {
        out.sort((a, b) => {
          switch (mode) {
            case 'az': return nm(a).localeCompare(nm(b));
            case 'za': return nm(b).localeCompare(nm(a));
            case 'kakera-desc': return kk(b) - kk(a);
            case 'kakera-asc': return kk(a) - kk(b);
            case 'rank-asc': { const x = rk(a), y = rk(b); return x === y ? 0 : x - y; }
            case 'rank-desc': { const x = rk(a), y = rk(b); if (x === Infinity && y === Infinity) return 0; if (x === Infinity) return 1; if (y === Infinity) return -1; return y - x; }
            default: return 0;
          }
        });
      }
    }
    return reverse ? out.reverse() : out;
  }
  // --- Vista previa de la primera página ---
  let prevTimer = 0, prevToken = 0;
  function schedulePreview() { clearTimeout(prevTimer); prevTimer = setTimeout(renderPreview, 250); }
  async function renderPreview() {
    const box = document.getElementById('expPreview');
    if (!box || !expCtx || !expBackdrop.classList.contains('open')) return;
    const tk = ++prevToken;
    box.classList.add('loading');
    try {
      const arr = sortForExport(expCtx.arr(), expPrefs.order, false);
      if (!arr.length) { box.innerHTML = ''; return; }
      const o = { title: expCtx.title, subtitle: expCtx.subtitle, withRank: expCtx.withRank, layout: expPrefs.layout, cols: expPrefs.cols };
      o.st = repStats(arr, o.withRank);
      let first, rest;
      if (o.layout === 'cards') {
        const COLS = o.cols || REP.COLS;
        const ch = Math.round(((REP.W - 2 * REP.M - REP.CGAP * (COLS - 1)) / COLS) * 14 / 9), step = ch + REP.CGAP;
        first = Math.floor((REP.H - REP.CTOP1 - REP.BOT + REP.CGAP) / step) * COLS;
        rest = Math.floor((REP.H - REP.CTOPN - REP.BOT + REP.CGAP) / step) * COLS;
      } else {
        first = Math.floor((REP.H - REP.TOP1 - REP.BOT) / REP.ROW); rest = Math.floor((REP.H - REP.TOPN - REP.BOT) / REP.ROW);
      }
      const to = Math.min(arr.length, first), pages = 1 + Math.ceil(Math.max(0, arr.length - to) / rest);
      const imgs = new Map();
      await Promise.all([...new Set(arr.slice(0, to).map(i => i.image).filter(Boolean))].map(async u => { const im = await loadReportImage(u); if (im) imgs.set(u, im); }));
      if (tk !== prevToken) return;
      o.imgs = imgs;
      const cv = drawReportPage(arr, o, 0, pages, 0, to);
      if (tk !== prevToken) return;
      const img = new Image(); img.alt = 'Vista previa de la primera página'; img.src = cv.toDataURL('image/jpeg', 0.8);
      box.innerHTML = ''; box.appendChild(img);
      const cap = document.createElement('div'); cap.className = 'hint'; cap.textContent = `Página 1 de ${pages}`; box.appendChild(cap);
    } catch (e) { console.error(e); }
    finally { if (tk === prevToken) box.classList.remove('loading'); }
  }
  function openExport(ctx) {
    expCtx = ctx;
    const n = ctx.arr().length;
    document.getElementById('expInfo').textContent = `${ctx.title} · ${n} personaje${n === 1 ? '' : 's'}` + (ctx.withRank ? ' · incluye suma del top 15 y promedio de rank' : '');
    syncExpUI(); expBackdrop.classList.add('open');
  }
  document.getElementById('expFmt').addEventListener('click', e => { const b = e.target.closest('[data-fmt]'); if (!b) return; expPrefs.fmt = b.dataset.fmt; syncExpUI(); });
  document.getElementById('expLayout').addEventListener('click', e => { const b = e.target.closest('[data-lay]'); if (!b) return; expPrefs.layout = b.dataset.lay; syncExpUI(); });
  document.getElementById('expOrder').addEventListener('change', e => { expPrefs.order = e.target.value; schedulePreview(); });
  document.getElementById('expCols').addEventListener('change', e => { expPrefs.cols = +e.target.value || 5; schedulePreview(); });
  document.getElementById('expCancelBtn').addEventListener('click', () => expBackdrop.classList.remove('open'));
  expBackdrop.addEventListener('click', e => { if (e.target === expBackdrop) expBackdrop.classList.remove('open'); });
  document.getElementById('expGoBtn').addEventListener('click', () => {
    if (!expCtx) return;
    try { localStorage.setItem('mudae-export', JSON.stringify(expPrefs)); } catch (e) {}
    expBackdrop.classList.remove('open');
    exportReport(sortForExport(expCtx.arr(), expPrefs.order, false), { title: expCtx.title, subtitle: expCtx.subtitle, withRank: expCtx.withRank, layout: expPrefs.layout, cols: expPrefs.cols }, expPrefs.fmt);
  });
  document.getElementById('exportOpenBtn').addEventListener('click', () =>
    openExport({ title: 'Mi harem', subtitle: 'Orden actual', withRank: true, arr: () => items.slice() }));
  document.getElementById('listsBox').addEventListener('click', e => {
    const b = e.target.closest('button[data-lact="export"]'); if (!b) return;
    const l = getList(b.dataset.list); if (!l) return;
    openExport({ title: l.name, subtitle: 'Lista', withRank: false, arr: () => l.members.map(getItem).filter(Boolean) });
  });

  // =====================================================================
  // BÚSQUEDA RÁPIDA CON LISTA DESPLEGABLE (encontrar sin ocultar los demás)
  // =====================================================================
  const searchDD = $('searchDropdown');
  const searchModeSeg = $('searchModeSeg');
  function syncSearchModeUI() {
    searchModeSeg.querySelectorAll('button[data-smode]').forEach(b => {
      const on = (b.dataset.smode === 'filter') === searchFilterMode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    $('filterInput').placeholder = searchFilterMode
      ? 'Buscar personajes...'
      : 'Buscar para ubicar...';
  }
  searchModeSeg.addEventListener('click', e => {
    const b = e.target.closest('button[data-smode]');
    if (!b) return;
    // En celular se ve un solo botón: tocarlo alterna entre Ubicar y Filtrar.
    const toggle = b.classList.contains('active') && matchMedia('(max-width:700px)').matches;
    searchFilterMode = toggle ? !searchFilterMode : b.dataset.smode === 'filter';
    syncSearchModeUI();
    applyFilter();
    renderSearchDropdown();
    $('filterInput').focus();
  });
  syncSearchModeUI();
  function renderSearchDropdown() {
    const raw = $('filterInput').value.trim();
    if (!raw || !items.length) { searchDD.hidden = true; searchDD.innerHTML = ''; return; }
    const q = raw.toLowerCase();
    const matches = [];
    for (let idx = 0; idx < items.length; idx++) {
      const it = items[idx];
      if ((it.text || '').toLowerCase().includes(q) || (it.series || '').toLowerCase().includes(q)) {
        matches.push({ it, pos: idx + 1 });
        if (matches.length >= 16) break;
      }
    }
    if (!matches.length) {
      searchDD.innerHTML = '<div class="hint" style="padding:8px 10px">Sin coincidencias.</div>';
      searchDD.hidden = false;
      return;
    }
    searchDD.innerHTML = matches.map(({ it, pos }) => `
      <button type="button" class="search-row" data-jump-id="${it.id}">
        ${it.image ? `<img class="search-thumb" referrerpolicy="no-referrer" src="${escapeHTML(it.image)}" alt="">` : `        <span class="search-thumb empty-th">—</span>`}
        <span class="search-meta">
          <b>${escapeHTML(it.text || 'Sin nombre')}</b>
          <small>${it.series ? escapeHTML(it.series) : 'Sin serie'}${it.kakera ? ' · <i class="ic ic-gem" aria-hidden="true"></i> ' + escapeHTML(fmtNum(it.kakera)) : ''}${it.rank ? ' · #' + escapeHTML(it.rank) : ''}</small>
        </span>
        <span class="search-pos">#${pos}</span>
      </button>`).join('');
    searchDD.hidden = false;
  }
  function jumpToCard(id) {
    const it = getItem(id);
    if (!it) return;
    $('filterInput').value = '';
    searchDD.hidden = true;
    applyFilter();
    if (pocket.includes(id)) {
      pocketCollapsed = false; syncPocketCollapsed();
      toast(`"${it.text}" está en el bolsillo.`);
      return;
    }
    let el = null;
    if (groupMode) {
      const gkey = serKey(it);
      el = [...list.querySelectorAll('.item.group')].find(c => c.dataset.gkey === gkey);
    } else {
      el = list.querySelector(`.item[data-id="${id}"]`);
    }
    if (!el) return;
    if (el.hidden) {
      // Si estaba oculto por filtro de brillo/rank/serie, avisamos
      toast('Este personaje está oculto por un filtro activo.');
      return;
    }
    el.classList.remove('io-off');
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('card-found');
    void el.offsetWidth;
    el.classList.add('card-found');
    clearTimeout(el._foundTimer);
    el._foundTimer = setTimeout(() => el.classList.remove('card-found'), 2400);
  }
  $('filterInput').addEventListener('input', renderSearchDropdown);
  $('filterInput').addEventListener('focus', renderSearchDropdown);
  function selectSearchOption(id) {
    const it = getItem(id);
    if (!it) return;
    if (searchFilterMode) {
      $('filterInput').value = it.text || '';
      searchDD.hidden = true;
      applyFilter();
      if (pocket.includes(id)) {
        pocketCollapsed = false; syncPocketCollapsed();
        toast(`"${it.text}" está en el bolsillo.`);
      }
      return;
    }
    jumpToCard(id);
  }
  searchDD.addEventListener('click', e => {
    const row = e.target.closest('[data-jump-id]');
    if (!row) return;
    selectSearchOption(Number(row.dataset.jumpId));
  });
  document.addEventListener('pointerdown', e => {
    if (!searchDD.hidden && !e.target.closest('#searchWrap')) searchDD.hidden = true;
  });
  $('filterInput').addEventListener('keydown', e => {
    if (e.key === 'Escape') { searchDD.hidden = true; }
    else if (e.key === 'Enter' && !searchDD.hidden) {
      const first = searchDD.querySelector('[data-jump-id]');
      if (first) { e.preventDefault(); selectSearchOption(Number(first.dataset.jumpId)); }
    }
  });

  // =====================================================================
  // BOLSILLO (POCKET) PARA PRINCIPAL Y LISTAS
  // =====================================================================
  const pocketWrap = $('pocketWrap');
  const pocketPanel = $('pocketPanel');
  const pocketOpenTab = $('pocketOpenTab');
  const pocketGrid = $('pocketGrid');
  let pocketCollapsed = true;
  let pocketAutoOpenTimer = null;

  function syncPocketCollapsed() {
    pocketWrap.classList.toggle('collapsed', pocketCollapsed);
    store.set('mudae-pocket-collapsed', pocketCollapsed ? '1' : '0');
  }
  function syncPocketVisibility() {
    pocketWrap.hidden = activeTab !== 'main' && activeTab !== 'lists';
  }
  function addToPocket(ids) {
    const pocketIds = new Set(pocket);
    const valid = ids.map(Number).filter(id => getItem(id) && !pocketIds.has(id));
    if (!valid.length) return toast('Ya están en el bolsillo.');
    valid.forEach(id => { const it = getItem(id); if (it) it.selected = false; });
    pocket.push(...valid);
    renderPocketAware();
    toast(valid.length === 1 ? `"${getItem(valid[0]).text}" añadido al bolsillo.` : `${valid.length} personajes añadidos al bolsillo.`);
  }
  function renderPocket() {
    pocket = pocket.filter(id => !!getItem(id));
    $('pocketCount').textContent = pocket.length;
    $('pocketTabCount').textContent = pocket.length;
    const pn = pocket.length;
    pocketWrap.dataset.n = pn > 36 ? 'xl' : pn > 15 ? 'l' : pn > 6 ? 'm' : 's';
    if (!pocket.length) {
      pocketGrid.classList.add('empty-pk');
      pocketGrid.querySelectorAll('.pocket-card').forEach(card => card.remove());
      if (!pocketGrid.querySelector('.pocket-empty')) {
        const empty = document.createElement('div');
        empty.className = 'pocket-empty';
        empty.textContent = 'Arrastra personajes aquí o pulsa Añadir para moverlos fácilmente.';
        pocketGrid.appendChild(empty);
      }
      return;
    }
    pocketGrid.classList.remove('empty-pk');
    pocketGrid.querySelector('.pocket-empty')?.remove();
    const existing = new Map([...pocketGrid.children]
      .filter(card => card.matches('.pocket-card'))
      .map(card => [Number(card.dataset.pocketId), card]));
    const wanted = new Set(pocket);
    existing.forEach((card, id) => {
      if (!wanted.has(id)) { card.remove(); existing.delete(id); }
    });
    const orderedCards = pocket.map(id => {
      const it = getItem(id);
      if (!it) return null;
      const key = JSON.stringify([it.text, it.image, it.kakera, it.rank, it.tags, tierOf(it)]);
      let card = existing.get(it.id);
      if (card && card.dataset.renderKey === key) return card;
      const template = document.createElement('template');
      template.innerHTML = `<article class="pocket-card ${tierOf(it)}" draggable="true" data-pocket-id="${it.id}" title="${escapeHTML(it.text)} — Arrastra para soltar en su nueva posición">
        <div class="image-wrap">
          ${it.image ? `<img referrerpolicy="no-referrer" src="${escapeHTML(it.image)}" decoding="async" data-image-fallback="hide">` : `<div class="image-placeholder pocket-placeholder-copy">Sin img</div>`}
          <div class="badges">
            ${it.rank ? `<span class="badge rank">#${escapeHTML(it.rank)}</span>` : ''}
            ${it.kakera ? `<span class="badge kakera"><i class="ic ic-gem" aria-hidden="true"></i> ${escapeHTML(fmtNum(it.kakera))}</span>` : ''}
          </div>
          <button type="button" class="pocket-rm" data-pk-rm="${it.id}" title="Sacar del bolsillo"><i class="ic ic-x" aria-hidden="true"></i></button>
          <div class="item-name">${escapeHTML(it.text || 'Sin nombre')}</div>
          ${itemTagsHTML(it)}
        </div>
      </article>`.trim();
      const fresh = template.content.firstElementChild;
      fresh.dataset.renderKey = key;
      if (card) card.replaceWith(fresh);
      else existing.set(it.id, fresh);
      return fresh;
    });
    let cursor = pocketGrid.firstElementChild;
    for (const card of orderedCards) {
      if (!card) continue;
      if (cursor === card) cursor = cursor.nextElementSibling;
      else pocketGrid.insertBefore(card, cursor);
    }
  }

  let pocketBig = store.get('mudae-pocket-big') === '1';
  function syncPocketBig() { pocketWrap.classList.toggle('big', pocketBig); store.set('mudae-pocket-big', pocketBig ? '1' : '0'); }
  syncPocketBig();
  $('pocketExpandBtn').addEventListener('click', () => { pocketBig = !pocketBig; syncPocketBig(); });
  $('pocketHideBtn').addEventListener('click', () => { pocketCollapsed = true; syncPocketCollapsed(); });
  pocketOpenTab.addEventListener('click', () => { pocketCollapsed = false; syncPocketCollapsed(); });
  $('pocketClearBtn').addEventListener('click', () => {
    if (!pocket.length) return toast('El bolsillo ya está vacío.');
    pocket = [];
    renderPocketAware();
    toast('Bolsillo vaciado: personajes devueltos a Principal.');
  });
  function addSelectedToPocket() {
    const ids = items.filter(i => i.selected).map(i => i.id);
    if (!ids.length) return toast('Selecciona al menos un personaje primero.');
    addToPocket(ids);
  }
  $('pocketAddSelBtn').addEventListener('click', addSelectedToPocket);
  $('selPocketBtn').addEventListener('click', addSelectedToPocket);
  $('listSelClearBtn').addEventListener('click', () => {
    lSel.clear();
    viewLists.querySelectorAll('.item.selected').forEach(c => c.classList.remove('selected'));
    renderLists();
    refreshListSel();
    toast('Selección en listas quitada.');
  });

  pocketGrid.addEventListener('click', e => {
    const rm = e.target.closest('[data-pk-rm]');
    if (rm) {
      const id = Number(rm.dataset.pkRm);
      pocket = pocket.filter(x => x !== id);
      renderPocketAware();
      return;
    }
  });

  // Arrastrar DESDE el bolsillo
  pocketGrid.addEventListener('dragstart', e => {
    const card = e.target.closest('.pocket-card');
    if (!card) return;
    const id = Number(card.dataset.pocketId);
    if (activeTab === 'lists') {
      // En Listas, soltar una card del bolsillo en una lista la AÑADE (sigue en el bolsillo)
      lDrag = { ids: [id], src: 0, nodes: [], fromPocket: true };
      e.dataTransfer.effectAllowed = 'copyMove';
      e.dataTransfer.setData('text/plain', JSON.stringify([id]));
      startDragGhost(e, card);
      setTimeout(() => { if (lDrag && lDrag.fromPocket) showDragOverlay(listCtl); }, 0);
      return;
    }
    pocketDragIds = [id];
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData('text/plain', JSON.stringify(pocketDragIds));
    startDragGhost(e, card);
    setTimeout(() => { if (pocketDragIds.length) showDragOverlay(pocketCtl); }, 0);
  });
  pocketGrid.addEventListener('dragend', () => {
    endLightDrag();
    if (lDrag && lDrag.fromPocket) { lDrag = null; lPick = null; if (lOverZone) { lOverZone.classList.remove('over'); lOverZone = null; } }
    pocketDragIds = [];
    removePocketPh(true);
    list.querySelectorAll('.item.over').forEach(c => c.classList.remove('over'));
  });

  // Arrastrar HACIA el bolsillo (panel abierto o pestaña lateral oculta)
  function getIncomingDragIds() {
    if (pocketDragIds.length) return [];
    if (lDrag && lDrag.ids && lDrag.ids.length) return lDrag.fromPocket ? [] : lDrag.ids.slice();
    if (draggedIds && draggedIds.length) {
      if (groupMode) {
        return draggedIds.flatMap(id => {
          const g = groupMap.get(id);
          return g ? g.members.map(m => m.id) : (getItem(id) ? [id] : []);
        });
      }
      return draggedIds.slice();
    }
    return [];
  }
  function wirePocketDropTarget(el, autoExpand) {
    el.addEventListener('dragover', e => {
      if (pocketDragIds.length) { removePocketPh(true); return; }
      const incoming = getIncomingDragIds();
      if (!incoming.length) return;
      e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move';
      el.classList.add('over');
      if (autoExpand && pocketCollapsed && !pocketAutoOpenTimer && !noAutoOpen()) {
        pocketAutoOpenTimer = setTimeout(() => { pocketAutoOpenTimer = null; pocketCollapsed = false; syncPocketCollapsed(); }, 280);
      }
    });
    el.addEventListener('dragleave', e => {
      if (!el.contains(e.relatedTarget)) {
        el.classList.remove('over');
        clearTimeout(pocketAutoOpenTimer); pocketAutoOpenTimer = null;
      }
    });
    el.addEventListener('drop', e => {
      clearTimeout(pocketAutoOpenTimer); pocketAutoOpenTimer = null;
      el.classList.remove('over');
      const incoming = getIncomingDragIds();
      if (!incoming.length) return;
      e.preventDefault();
      e.stopPropagation();
      droppedInPocket = true;
      addToPocket(incoming);
    });
  }
  wirePocketDropTarget(pocketPanel, false);
  wirePocketDropTarget(pocketOpenTab, true);
  // Zona de soltado por coordenadas: funciona con el bolsillo abierto o cerrado, sin depender de qué elemento quede debajo
  // En móvil/táctil el bolsillo cerrado NO se abre al pasar una card por encima (aun así se puede soltar dentro)
  const noAutoOpen = () => matchMedia('(max-width:700px), (pointer:coarse)').matches;
  let pocketOverEl = null;
  function clearPocketZone() {
    clearTimeout(pocketAutoOpenTimer); pocketAutoOpenTimer = null;
    if (pocketOverEl) { pocketOverEl.classList.remove('over'); pocketOverEl = null; }
  }
  function pocketZoneEl(x, y) {
    if (pocketWrap.hidden) return null;
    if (pocketCollapsed) {
      const r = pocketOpenTab.getBoundingClientRect();
      return (x <= r.right + 56 && y >= r.top - 44 && y <= r.bottom + 44) ? pocketOpenTab : null;
    }
    const r = pocketPanel.getBoundingClientRect();
    return (x >= r.left - 8 && x <= r.right + 8 && y >= r.top - 8 && y <= r.bottom + 8) ? pocketPanel : null;
  }
  document.addEventListener('dragover', e => {
    if (pocketDragIds.length || !getIncomingDragIds().length) return;
    const el = pocketZoneEl(e.clientX, e.clientY);
    if (!el) { clearPocketZone(); return; }
    e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move';
    hideDropMarker();
    if (pocketOverEl !== el) { clearPocketZone(); pocketOverEl = el; el.classList.add('over'); }
    if (pocketCollapsed && !pocketAutoOpenTimer && !noAutoOpen()) pocketAutoOpenTimer = setTimeout(() => { pocketAutoOpenTimer = null; pocketCollapsed = false; syncPocketCollapsed(); }, 450);
  }, true);
  document.addEventListener('drop', e => {
    if (pocketDragIds.length) return;
    const incoming = getIncomingDragIds();
    if (!incoming.length || !pocketZoneEl(e.clientX, e.clientY)) return;
    e.preventDefault(); e.stopPropagation();
    clearPocketZone();
    finishMainDrag();
    if (lDrag) {
      lDragCleanup.forEach(n => n.classList.remove('dragging', 'over')); lDragCleanup.clear();
      lClearHover(); lPick = null;
      if (lOverZone) { lOverZone.classList.remove('over'); lOverZone = null; }
      lDrag = null;
    }
    droppedInPocket = true;
    addToPocket(incoming);
  }, true);
  document.addEventListener('dragend', clearPocketZone, true);
  syncPocketCollapsed();
  syncPocketVisibility();

  // =====================================================================
  // PESTAÑA DESEADOS (WISHLIST)
  // =====================================================================
  const wishGrid = $('wishGrid');
  let wishIO = null;
  const wishVisible = new Set();
  let wishDragId = null;
  let wishDragNode = null;
  let wishHoverTimer = null;
  let wishHoverTargetId = null;
  let wishHoverTargetEl = null;
  let lastWishMoveTime = 0;

  function watchWish() {
    if (wishIO) { wishIO.disconnect(); wishIO = null; }
    wishVisible.clear();
    const cards = wishGrid.querySelectorAll('.item');
    if (!('IntersectionObserver' in window)) { cards.forEach(c => { c.classList.remove('io-off'); wishVisible.add(c); }); return; }
    wishIO = new IntersectionObserver(es => {
      for (const en of es) {
        const el = en.target;
        el.classList.toggle('io-off', !en.isIntersecting);
        if (en.isIntersecting) wishVisible.add(el);
        else wishVisible.delete(el);
      }
    }, { rootMargin: '450px 0px' });
    cards.forEach(c => wishIO.observe(c));
  }

  function filteredWishlist() {
    const q = ($('wishSearch').value || '').trim().toLowerCase();
    return wishlist.filter(w => {
      if (wishOnlyStarwish && !w.starwish) return false;
      if (q && !(w.text || '').toLowerCase().includes(q) && !(w.series || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function wishCardHTML(w) {
    return `
      <article class="item io-off ${wishSel.has(w.id) ? 'selected' : ''} ${w.starwish ? 'is-starwish' : ''} ${tierOf(w)} rk-${rankTier(w)}" draggable="true" data-wid="${w.id}">
        <div class="image-wrap">
          ${w.image
            ? `<img referrerpolicy="no-referrer" src="${escapeHTML(w.image)}" decoding="async" data-image-fallback="placeholder">
               <div class="image-placeholder" hidden>Imagen rota</div>`
            : `<div class="image-placeholder">Sin imagen</div>`}
          <div class="badges">
            ${w.starwish ? `<span class="badge starwish" title="Starwish ($sw)"><i class="ic ic-star" aria-hidden="true"></i> Starwish</span>` : ''}
            ${w.rank ? `<span class="badge rank" title="${escapeHTML(rankTitle(w))}">#${escapeHTML(w.rank)}${rankSparks(w)}</span>` : ''}
            ${w.kakera ? `<span class="badge kakera"><i class="ic ic-gem" aria-hidden="true"></i> ${escapeHTML(fmtNum(w.kakera))}</span>` : ''}
          </div>
          <div class="card-actions">
            <button class="card-btn" data-wact="claim" data-wid="${w.id}" title="¡Obtenido! Pasar a Principal"><i class="ic ic-claim" aria-hidden="true"></i></button>
            <button class="card-btn" data-wact="copy" data-wid="${w.id}" title="Copiar comando $wish"><i class="ic ic-copy" aria-hidden="true"></i></button>
            <button class="card-btn" data-wact="edit" data-wid="${w.id}" title="Editar"><i class="ic ic-edit" aria-hidden="true"></i></button>
            <button class="card-btn" data-wact="del" data-wid="${w.id}" title="Quitar de deseados"><i class="ic ic-x" aria-hidden="true"></i></button>
          </div>
          <div class="item-name" title="${escapeHTML(w.text)}">${escapeHTML(w.text) || 'Sin nombre'}${w.series ? `<span class="ser" title="${escapeHTML(w.series)}">${escapeHTML(w.series)}</span>` : ''}</div>
              ${itemTagsHTML(w)}
        </div>
        ${sparksHTML(w)}
      </article>`;
  }

  const wishSel = new Set();
  function updateWishSel() {
    const n = wishSel.size;
    $('wishSelBar').classList.toggle('on', n > 0);
    $('wishSelCount').textContent = `${n} seleccionado${n === 1 ? '' : 's'}`;
  }
  $('wishSelClearBtn').addEventListener('click', () => {
    wishSel.clear(); wishGrid.querySelectorAll('.item.selected').forEach(c => c.classList.remove('selected')); updateWishSel();
  });
  $('wishSelDelBtn').addEventListener('click', async () => {
    const ids = [...wishSel];
    if (!ids.length || !(await ask(`¿Quitar ${ids.length} personaje${ids.length > 1 ? 's' : ''} de deseados?`))) return;
    wishlist = wishlist.filter(x => !wishSel.has(x.id));
    wishSel.clear(); saveItems(); renderWishlist();
    toast('Quitados de deseados.');
  });
  function renderWishlist() {
    [...wishSel].forEach(id => { if (!wishlist.some(w => w.id === id)) wishSel.delete(id); });
    setTimeout(updateWishSel, 0);
    computeCuts();
    const swBtn = $('wishSwFilterBtn');
    if (swBtn) {
      swBtn.classList.toggle('on', wishOnlyStarwish);
      swBtn.setAttribute('aria-pressed', String(wishOnlyStarwish));
    }
    const arr = filteredWishlist();
    const totKa = arr.reduce((a, w) => a + num(w.kakera), 0);
    const totSw = wishlist.filter(w => w.starwish).length;
    $('wishStats').innerHTML = `<span class="chip">${arr.length} ${arr.length === 1 ? 'deseado' : 'deseados'}</span>${totSw ? `<span class="chip"><i class="ic ic-star" aria-hidden="true"></i> ${totSw} Starwish</span>` : ''}<span class="chip"><i class="ic ic-gem" aria-hidden="true"></i> ${totKa.toLocaleString('es')} ka</span>`;

    if (!arr.length) {
      wishGrid.innerHTML = '<div class="empty"><strong>Sin personajes deseados aquí</strong>Importa el resultado de $wlsii-a-kr o añade personajes manualmente desde el panel izquierdo.</div>';
      return;
    }
    wishGrid.innerHTML = arr.map(wishCardHTML).join('');
    watchWish();
  }

  $('wishImportBtn').addEventListener('click', () => {
    const raw = $('wishBulkText').value.trim();
    if (!raw) return toast('Pega el texto que quieres importar a tus deseados.');
    const parsedList = parseImportBlock(raw);
    let added = 0, updated = 0;
    parsedList.forEach(p => {
      if (!p || !p.text) return;
      const ex = wishlist.find(w => normName(w.text) === normName(p.text));
      if (ex) {
        if (p.kakera) ex.kakera = p.kakera;
        if (p.rank) ex.rank = p.rank;
        if (p.image) ex.image = p.image;
        if (p.series) ex.series = p.series;
        if (p.starwish) ex.starwish = true;
        updated++;
      } else {
        wishlist.push({ id: nextWishId++, text: p.text, image: p.image, kakera: p.kakera, rank: p.rank, series: p.series, value: '', starwish: !!p.starwish });
        added++;
      }
    });
    $('wishBulkText').value = '';
    saveItems(); renderWishlist();
    if (added && updated) toast(`Se añadieron ${added} personajes a la lista y se actualizaron ${updated}.`);
    else if (added) toast(`Se añadieron ${added} personajes a deseados.`);
    else if (updated) toast(`Se actualizaron ${updated} personajes de deseados.`);
    else toast('No se encontró información válida.');
  });

  $('wishAddBtn').addEventListener('click', () => openAddModal('wish'));
  $('wishSearch').addEventListener('input', renderWishlist);
  $('wishSwFilterBtn').addEventListener('click', () => { wishOnlyStarwish = !wishOnlyStarwish; renderWishlist(); });

  $('wishSort').addEventListener('change', e => {
    const c = e.target.value;
    if (c === 'manual') return;
    const seriesCounts = new Map();
    wishlist.forEach(item => {
      const key = normName(item.series);
      seriesCounts.set(key, (seriesCounts.get(key) || 0) + 1);
    });
    wishlist.sort((a, b) => {
      const nA = (a.text || '').toLowerCase(), nB = (b.text || '').toLowerCase();
      const kA = num(a.kakera), kB = num(b.kakera);
      const rA = a.rank ? num(a.rank) : Infinity, rB = b.rank ? num(b.rank) : Infinity;
      switch (c) {
        case 'starwish': return (b.starwish ? 1 : 0) - (a.starwish ? 1 : 0) || kB - kA;
        case 'az': return nA.localeCompare(nB);
        case 'za': return nB.localeCompare(nA);
        case 'kakera-desc': return kB - kA;
        case 'kakera-asc': return kA - kB;
        case 'rank-asc': return rA - rB;
        case 'rank-desc': return rA === rB ? 0 : rA === Infinity ? 1 : rB === Infinity ? -1 : rB - rA;
        case 'series-az': return (a.series || 'zzz').localeCompare(b.series || 'zzz', 'es', { sensitivity: 'base' });
        case 'series-za': return (b.series || 'zzz').localeCompare(a.series || 'zzz', 'es', { sensitivity: 'base' });
        case 'series-desc':
        case 'series-asc': {
          const countDiff = (seriesCounts.get(normName(a.series)) || 0) - (seriesCounts.get(normName(b.series)) || 0);
          return (c === 'series-desc' ? -countDiff : countDiff) || (a.series || 'zzz').localeCompare(b.series || 'zzz', 'es', { sensitivity: 'base' });
        }
        default: return 0;
      }
    });
    saveItems(); renderWishlist();
    toast('Lista de deseados ordenada.');
  });

  const setWishSize = v => {
    const input = $('wishSizeRange');
    input.value = v;
    const size = Number(input.value), min = Number(input.min), max = Number(input.max);
    if (isMobSize()) wishGrid.style.setProperty('--wcols', 8 - Math.min(5, Math.max(1, size))); else wishGrid.style.setProperty('--wcw', size + 'px');
    input.style.setProperty('--pct', ((size - min) / (max - min) * 100) + '%');
  };
  $('wishSizeRange').addEventListener('input', e => { setWishSize(e.target.value); store.set(isMobSize() ? 'mudae-wish-size-m' : 'mudae-wish-size', e.target.value); });
  setWishSize(store.get(isMobSize() ? 'mudae-wish-size-m' : 'mudae-wish-size') || (isMobSize() ? 5 : $('wishSizeRange').value));

  $('wishCopyCmdBtn').addEventListener('click', () => {
    const arr = filteredWishlist().map(w => w.text.trim()).filter(Boolean);
    if (!arr.length) return toast('No hay personajes deseados para copiar.');
    copyText('$wish ' + arr.join(' $'));
  });
  $('wishClearBtn').addEventListener('click', async () => {
    if (!wishlist.length) return toast('La lista de deseados ya está vacía.');
    if (!await confirmDelete('¿Seguro que quieres vaciar toda la lista de deseados?')) return;
    wishlist = [];
    saveItems(); renderWishlist();
    toast('Lista de deseados vaciada.');
  });
  $('wishExportBtn').addEventListener('click', () =>
    openExport({ title: 'Mis deseados', subtitle: 'Lista de deseados', withRank: false, arr: () => filteredWishlist() }));

  wishGrid.addEventListener('click', async e => {
    const btn = e.target.closest('button[data-wact]');
    if (!btn) {
      const card = e.target.closest('.item[data-wid]');
      if (!card || e.target.closest('a,input,select')) return;
      const wid = Number(card.dataset.wid);
      if (wishSel.has(wid)) wishSel.delete(wid); else wishSel.add(wid);
      card.classList.toggle('selected', wishSel.has(wid));
      updateWishSel();
      return;
    }
    const id = Number(btn.dataset.wid);
    const w = wishlist.find(x => x.id === id);
    if (!w) return;
    const act = btn.dataset.wact;
    if (act === 'edit') { openWishEditModal(id); }
    else if (act === 'copy') { copyText('$wish ' + w.text); }
    else if (act === 'del') {
      if (await ask(`¿Quitar "${w.text}" de deseados?`)) {
        wishlist = wishlist.filter(x => x.id !== id);
        saveItems(); renderWishlist();
        toast('Quitado de deseados.');
      }
    } else if (act === 'claim') {
      if (!items.some(i => normName(i.text) === normName(w.text))) {
        items.push({ id: nextId++, text: w.text, image: w.image, kakera: w.kakera, rank: w.rank, series: w.series, value: w.value || '', selected: false });
      }
      wishlist = wishlist.filter(x => x.id !== id);
      render(); renderWishlist();
      toast(`"${w.text}" movido a Principal.`);
    }
  });

  // Drag & drop reorder en Deseados (con animación FLIP para hacer espacio y tiempo de espera)
  function clearWishHover() {
    clearTimeout(wishHoverTimer); wishHoverTimer = null; wishHoverTargetId = null;
    if (wishHoverTargetEl) { wishHoverTargetEl.classList.remove('over'); wishHoverTargetEl = null; }
  }
  function getVisibleWishCards() {
    const out = [];
    for (const c of wishVisible) {
      if (c.isConnected && !c.hidden) out.push(c);
    }
    return out;
  }
  function moveWishCardToTarget(targetCard) {
    if (wishDragId === null || !targetCard) return;
    if (Number(targetCard.dataset.wid) === wishDragId) return;
    const nowT = performance.now();
    const wait = 32 - (nowT - lastWishMoveTime);
    if (wait > 0) {
      clearTimeout(wishHoverTimer);
      wishHoverTimer = setTimeout(() => { moveWishCardToTarget(targetCard); }, wait + 2);
      return;
    }
    lastWishMoveTime = nowT;

    const srcNode = (wishDragNode && wishDragNode.isConnected)
      ? wishDragNode
      : wishGrid.querySelector(`.item[data-wid="${wishDragId}"]`);
    if (!srcNode) return;

    const vis = getVisibleWishCards();
    if (!vis.includes(targetCard) && !targetCard.hidden) {
      targetCard.classList.remove('io-off');
      vis.push(targetCard);
    }
    if (!vis.includes(srcNode) && !srcNode.hidden) {
      srcNode.classList.remove('io-off');
      vis.push(srcNode);
    }
    const oldRects = new Map();
    for (const card of vis) oldRects.set(card.dataset.wid, card.getBoundingClientRect());

    const beforeTarget = !!(srcNode.compareDocumentPosition(targetCard) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (beforeTarget) targetCard.after(srcNode);
    else targetCard.before(srcNode);

    flipCards(vis, oldRects);
    targetCard.classList.remove('over');
  }

  wishGrid.addEventListener('dragstart', e => {
    const card = e.target.closest('.item[data-wid]');
    if (!card) return;
    wishDragId = Number(card.dataset.wid);
    wishDragNode = card;
    $('wishSort').value = 'manual';
    setTimeout(() => { if (wishDragId !== null) card.classList.add('dragging'); }, 0);
    setTimeout(() => { if (wishDragId !== null) showDragOverlay(wishCtl); }, 0);
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData('text/plain', String(wishDragId));
    startDragGhost(e, card);
  });
  wishGrid.addEventListener('dragover', e => {
    if (wishDragId === null) return;
    const target = e.target.closest('.item[data-wid]');
    if (!target) return;
    const targetId = Number(target.dataset.wid);
    if (targetId === wishDragId) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';

    if (wishHoverTargetId === targetId) return;
    clearWishHover();
    wishHoverTargetId = targetId;
    wishHoverTargetEl = target;
    target.classList.add('over');

    const fastMove = Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0) > 12;
    if (fastMove) { moveWishCardToTarget(target); }
    else { wishHoverTimer = setTimeout(() => { moveWishCardToTarget(target); }, 140); }
  });
  wishGrid.addEventListener('dragleave', e => {
    const card = e.target.closest('.item[data-wid]');
    if (card && !card.contains(e.relatedTarget)) {
      card.classList.remove('over');
      if (wishHoverTargetId === Number(card.dataset.wid)) clearWishHover();
    }
  });
  wishGrid.addEventListener('drop', e => {
    if (wishDragId === null) return;
    e.preventDefault();
    const target = e.target.closest('.item[data-wid]');
    if (target && Number(target.dataset.wid) !== wishDragId) {
      clearWishHover();
      lastWishMoveTime = 0;
      moveWishCardToTarget(target);
    }
  });
  let wishPick = null;
  const wishCtl = {
    over(e) {
      if (wishDragId === null) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      const t = findNearestCard(wishGrid, '.item[data-wid]', e.clientX, e.clientY);
      if (!t || Number(t.dataset.wid) === wishDragId) { wishPick = null; hideDropMarker(); return; }
      wishPick = t;
      placeDropMarker(t, !!(wishDragNode && (wishDragNode.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)));
    },
    drop(e) {
      if (wishDragId === null) return;
      e.preventDefault();
      const t = wishPick; wishPick = null; hideDropMarker();
      endLightDrag();
      if (t && t.isConnected && Number(t.dataset.wid) !== wishDragId) { clearWishHover(); lastWishMoveTime = 0; moveWishCardToTarget(t); }
    }
  };
  wishGrid.addEventListener('dragend', () => {
    endLightDrag();
    if (wishDragId === null) return;
    lastDragEnd = Date.now();
    clearWishHover();
    wishDragId = null;
    wishDragNode = null;
    wishGrid.querySelectorAll('.dragging,.over').forEach(c => c.classList.remove('dragging', 'over'));
    const domIds = [...wishGrid.querySelectorAll('.item[data-wid]')].map(c => Number(c.dataset.wid));
    const prevOrder = wishlist.map(w => w.id).join();
    if (domIds.length === wishlist.length) {
      wishlist = domIds.map(id => wishlist.find(w => w.id === id)).filter(Boolean);
    } else if (domIds.length) {
      const idSet = new Set(domIds);
      let k = 0;
      wishlist = wishlist.map(w => idSet.has(w.id) ? wishlist.find(x => x.id === domIds[k++]) : w);
    }
    const changed = wishlist.map(w => w.id).join() !== prevOrder;
    if (changed) {
      saveItems({ skipUI: true });
      toast('Orden de deseados actualizado y guardado.');
    }
  });

  // =====================================================================
  // PERFILES MÚLTIPLES
  // =====================================================================
  const profileSelect = $('profileSelect');
  const profilesBackdrop = $('profilesBackdrop');

  function renderProfileSelect() {
    profileSelect.innerHTML = profilesMeta.profiles.map(p =>
      `<option value="${escapeHTML(p.id)}">${escapeHTML(p.name)}</option>`
    ).join('');
    profileSelect.value = profilesMeta.activeId;
    syncEnhancedSelect(profileSelect);
  }

  async function renderProfilesModal() {
    const box = $('profileList');
    const rows = await Promise.all(profilesMeta.profiles.map(async p => {
      const isAct = p.id === profilesMeta.activeId;
      let st = null;
      if (isAct) {
        st = { items, lists, wishlist };
      } else {
        try { st = await getSavedState(profileStorageKey(p.id)); } catch (e) {}
        if (!st) { try { st = JSON.parse(localStorage.getItem(profileStorageKey(p.id)) || 'null'); } catch (e) {} }
      }
      const nChars = st && Array.isArray(st.items) ? st.items.length : 0;
      const nLists = st && Array.isArray(st.lists) ? st.lists.length : 0;
      const nWish = st && Array.isArray(st.wishlist) ? st.wishlist.length : 0;
      const grip = profilesMeta.profiles.length > 1
        ? `<button type="button" class="profile-grip" aria-label="Arrastrar para ordenar el perfil ${escapeHTML(p.name)}" title="Arrastra para ordenar (o usa ↑ ↓)"><svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="3.5" r="1.4"/><circle cx="10.5" cy="3.5" r="1.4"/><circle cx="5.5" cy="8" r="1.4"/><circle cx="10.5" cy="8" r="1.4"/><circle cx="5.5" cy="12.5" r="1.4"/><circle cx="10.5" cy="12.5" r="1.4"/></svg></button>`
        : '';
      return `<div class="profile-row${isAct ? ' active' : ''}" data-pid="${escapeHTML(p.id)}">
        ${grip}
        <div class="profile-info">
          <b>${escapeHTML(p.name)}${isAct ? ' (Activo)' : ''}</b>
          <small>${nChars} ${nChars === 1 ? 'personaje' : 'personajes'} · ${nLists} ${nLists === 1 ? 'lista' : 'listas'} · ${nWish} ${nWish === 1 ? 'deseado' : 'deseados'}</small>
        </div>
        <div class="profile-btns">
          ${isAct ? '' : `<button type="button" class="btn small primary" data-pact="switch">Usar</button>`}
          <button type="button" class="btn small" data-pact="dup" title="Duplicar perfil"><i class="ic ic-copy" aria-hidden="true"></i></button>
          <button type="button" class="btn small" data-pact="rename" title="Renombrar"><i class="ic ic-edit" aria-hidden="true"></i></button>
          ${profilesMeta.profiles.length > 1 ? `<button type="button" class="btn small danger" data-pact="del" title="Eliminar perfil"><i class="ic ic-trash" aria-hidden="true"></i></button>` : ''}
        </div>
      </div>`;
    }));
    box.innerHTML = rows.join('');
  }

  async function switchProfile(newId) {
    if (newId === profilesMeta.activeId) return;
    if (!profilesMeta.profiles.some(p => p.id === newId)) return;
    await saveChain;
    profilesMeta.activeId = newId;
    saveProfilesMeta();
    undoStack = []; redoStack = []; lastSnap = null;
    lSel.clear(); seriesSel.clear();
    if (groupMode) { groupMode = false; syncGroupBtn(); }
    $('sortSelect').value = 'manual';
    syncEnhancedSelect($('sortSelect'));
    $('filterInput').value = '';
    wishOnlyStarwish = false;
    await loadSavedState(profileStorageKey(newId));
    renderProfileSelect();
    render();
    const prof = profilesMeta.profiles.find(p => p.id === newId);
    toast(`Perfil cambiado a "${prof ? prof.name : newId}"`);
  }

  profileSelect.addEventListener('change', e => switchProfile(e.target.value));
  $('profilesBtn').addEventListener('click', () => { renderProfilesModal(); profilesBackdrop.classList.add('open'); });
  $('profilesCloseBtn').addEventListener('click', () => profilesBackdrop.classList.remove('open'));
  profilesBackdrop.addEventListener('click', e => { if (e.target === profilesBackdrop) profilesBackdrop.classList.remove('open'); });

  async function createNewProfile() {
    const inp = $('newProfileName');
    const name = inp.value.trim();
    if (!name) return toast('Escribe un nombre para el perfil.');
    const id = 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    profilesMeta.profiles.push({ id, name });
    saveProfilesMeta();
    inp.value = '';
    await switchProfile(id);
    renderProfilesModal();
  }
  $('createProfileBtn').addEventListener('click', createNewProfile);
  $('newProfileName').addEventListener('keydown', e => { if (e.key === 'Enter') createNewProfile(); });

  $('profileList').addEventListener('click', async e => {
    const btn = e.target.closest('[data-pact]');
    if (!btn) return;
    const row = btn.closest('.profile-row');
    const pid = row && row.dataset.pid;
    const prof = profilesMeta.profiles.find(p => p.id === pid);
    if (!prof) return;
    const act = btn.dataset.pact;
    if (act === 'switch') {
      await switchProfile(pid);
      renderProfilesModal();
    } else if (act === 'rename') {
      const name = (await promptInPage('Nuevo nombre del perfil:', prof.name) || '').trim();
      if (name) { prof.name = name; saveProfilesMeta(); renderProfileSelect(); renderProfilesModal(); toast('Perfil renombrado'); }
    } else if (act === 'dup') {
      await saveChain;
      let st = null;
      if (pid === profilesMeta.activeId) st = currentState();
      else {
        try { st = await getSavedState(profileStorageKey(pid)); } catch (err) {}
        if (!st) { try { st = JSON.parse(localStorage.getItem(profileStorageKey(pid)) || 'null'); } catch (err) {} }
      }
      const nid = 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
      profilesMeta.profiles.push({ id: nid, name: prof.name + ' (copia)' });
      saveProfilesMeta();
      if (st) await putSavedState(JSON.parse(JSON.stringify(st)), profileStorageKey(nid)).catch(() => {
        try { localStorage.setItem(profileStorageKey(nid), JSON.stringify(st)); } catch (err) {}
      });
      renderProfileSelect(); renderProfilesModal();
      toast('Perfil duplicado.');
    } else if (act === 'del') {
      if (profilesMeta.profiles.length <= 1) return toast('Debe quedar al menos un perfil.');
      if (!await confirmDelete(`¿Eliminar el perfil "${prof.name}" y todos sus datos? No se puede deshacer.`)) return;
      const wasActive = pid === profilesMeta.activeId;
      profilesMeta.profiles = profilesMeta.profiles.filter(p => p.id !== pid);
      if (wasActive) profilesMeta.activeId = profilesMeta.profiles[0].id;
      saveProfilesMeta();
      await deleteSavedState(profileStorageKey(pid));
      if (wasActive) {
        undoStack = []; redoStack = []; lastSnap = null;
        await loadSavedState(profileStorageKey(profilesMeta.activeId));
        render();
      }
      renderProfileSelect(); renderProfilesModal();
      toast('Perfil eliminado');
    }
  });

  // Ordenar perfiles arrastrando (mouse, táctil y teclado)
  (function initProfileSort() {
    const box = $('profileList');
    let drag = null;

    function commitOrder() {
      const byId = new Map(profilesMeta.profiles.map(p => [p.id, p]));
      const next = [...box.querySelectorAll('.profile-row')].map(r => byId.get(r.dataset.pid)).filter(Boolean);
      if (next.length !== profilesMeta.profiles.length) return;
      if (!next.some((p, i) => p !== profilesMeta.profiles[i])) return;
      profilesMeta.profiles = next;
      saveProfilesMeta();
      renderProfileSelect();
    }

    function moveRow(y) {
      const row = drag.row;
      let prev = row.previousElementSibling;
      while (prev) {
        const r = prev.getBoundingClientRect();
        if (y < r.top + r.height / 2) { box.insertBefore(row, prev); prev = row.previousElementSibling; } else break;
      }
      let next = row.nextElementSibling;
      while (next) {
        const r = next.getBoundingClientRect();
        if (y > r.top + r.height / 2) { box.insertBefore(row, next.nextElementSibling); next = row.nextElementSibling; } else break;
      }
    }

    function loop() {
      if (!drag) return;
      const r = box.getBoundingClientRect();
      if (drag.y < r.top + 28) box.scrollTop -= 8;
      else if (drag.y > r.bottom - 28) box.scrollTop += 8;
      moveRow(drag.y);
      drag.raf = requestAnimationFrame(loop);
    }

    function endDrag() {
      if (!drag) return;
      cancelAnimationFrame(drag.raf);
      drag.row.classList.remove('dragging');
      box.classList.remove('sorting');
      drag = null;
      commitOrder();
    }

    box.addEventListener('pointerdown', e => {
      const grip = e.target.closest('.profile-grip');
      if (!grip || drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const row = grip.closest('.profile-row');
      if (!row) return;
      e.preventDefault();
      drag = { row, grip, y: e.clientY, raf: 0 };
      row.classList.add('dragging');
      box.classList.add('sorting');
      try { grip.setPointerCapture(e.pointerId); } catch (_) {}
      drag.raf = requestAnimationFrame(loop);
    });
    box.addEventListener('pointermove', e => { if (drag) drag.y = e.clientY; });
    box.addEventListener('pointerup', endDrag);
    box.addEventListener('pointercancel', endDrag);
    box.addEventListener('lostpointercapture', endDrag);

    box.addEventListener('keydown', e => {
      const grip = e.target.closest('.profile-grip');
      if (!grip || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      const row = grip.closest('.profile-row');
      if (e.key === 'ArrowUp' && row.previousElementSibling) box.insertBefore(row, row.previousElementSibling);
      else if (e.key === 'ArrowDown' && row.nextElementSibling) box.insertBefore(row.nextElementSibling, row);
      else return;
      grip.focus();
      commitOrder();
    });
  })();

  // Inicializar
  (async () => {
    enhanceSortSelects();
    renderProfileSelect();
    await loadSavedState();
    render();
    renderPocket();
  })();
})();

;document.addEventListener('click', e => {
  const b = e.target.closest('[data-mobtoggle]');
  if (!b) return;
  const k = b.dataset.mobtoggle, on = document.body.classList.toggle('mob-' + k);
  document.querySelectorAll('[data-mobtoggle="' + k + '"]').forEach(x => x.setAttribute('aria-pressed', String(on)));
});

;(() => {
  const $ = id => document.getElementById(id);
  const mob = () => matchMedia('(max-width:700px)').matches;
  // Listas (móvil): tocar el título despliega sus acciones y la deja como destino del ➕
  document.addEventListener('click', e => {
    const h = e.target.closest('#viewLists .lhead h3');
    if (!h || !mob()) return;
    const card = h.closest('.lcard');
    if (!card) return;
    if (card.classList.toggle('acts-open')) {
      const t = $('targetList');
      if (t && [...t.options].some(o => o.value === card.dataset.list)) t.value = card.dataset.list;
    }
  });
  // Ventana emergente «Nueva lista»
  const bd = $('newListBackdrop'), inp = $('newListNameM');
  if (!bd) return;
  const close = () => bd.classList.remove('open');
  $('newListOpenBtn').addEventListener('click', () => { inp.value = ''; bd.classList.add('open'); setTimeout(() => inp.focus(), 50); });
  $('nlCancel').addEventListener('click', close);
  bd.addEventListener('click', e => { if (e.target === bd) close(); });
  const create = () => { $('newListName').value = inp.value; $('newListBtn').click(); close(); };
  $('nlCreate').addEventListener('click', create);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') create(); });
  $('nlSave').addEventListener('click', () => { close(); $('saveListsBtn').click(); });
  $('nlLoad').addEventListener('click', () => { close(); $('loadListsBtn').click(); });
})();



;(() => {
  const $ = id => document.getElementById(id);
  const pool = $('poolDrop'), btn = $('poolToggleBtn'), tag = $('poolViewing'), box = $('listsBox');
  if (!pool || !btn) return;
  const KEY = 'mudae-pool-closed';
  const mob = () => matchMedia('(max-width:700px)').matches;
  // La lista «a la vista» es la primera que asoma bajo el panel; también es el destino del ➕.
  function update() {
    if (!mob() || $('viewLists').hidden || pool.classList.contains('closed')) { tag.hidden = true; return; }
    tag.hidden = false;
    const cards = [...box.querySelectorAll('.lcard')];
    if (!cards.length) { tag.hidden = true; return; }
    const edge = pool.getBoundingClientRect().bottom + 40;
    const card = cards.find(c => c.getBoundingClientRect().bottom > edge) || cards[cards.length - 1];
    const h = card.querySelector('.lhead h3');
    const name = h && h.firstChild ? h.firstChild.textContent.trim() : '';
    const text = 'Viendo: ' + name;
    if (tag.textContent !== text) tag.textContent = text;
    const t = $('targetList');
    if (t && t.value !== card.dataset.list && [...t.options].some(o => o.value === card.dataset.list)) t.value = card.dataset.list;
  }
  let queued = false;
  const later = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; update(); }); };
  function setClosed(on) {
    pool.classList.toggle('closed', on);
    btn.setAttribute('aria-expanded', String(!on));
    try { localStorage.setItem(KEY, on ? '1' : ''); } catch (e) {}
    later();
  }
  btn.addEventListener('click', () => setClosed(!pool.classList.contains('closed')));
  window.addEventListener('scroll', later, { passive: true });
  window.addEventListener('resize', later);
  document.addEventListener('click', later);
  new MutationObserver(later).observe(box, { childList: true, subtree: true });
  let saved = false; try { saved = localStorage.getItem(KEY) === '1'; } catch (e) {}
  setClosed(saved);
})();



// Al sacar algo del bolsillo, el panel se aparta para dejar ver dónde se va a soltar.
;(() => {
  const wrap = document.getElementById('pocketWrap'), panel = document.getElementById('pocketPanel'), grid = document.getElementById('pocketGrid');
  let fromPocket = false;
  const end = () => { fromPocket = false; document.body.classList.remove('pk-out', 'pk-inside'); };
  grid.addEventListener('dragstart', e => { if (e.target.closest('.pocket-card')) fromPocket = true; });
  document.addEventListener('dragover', e => {
    if (document.body.classList.contains('pk-out')) return;
    const r = panel.getBoundingClientRect();
    const inside = !wrap.classList.contains('collapsed') && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    document.body.classList.toggle('pk-inside', inside);
    if (fromPocket && !inside) document.body.classList.add('pk-out');
  }, true);
  document.addEventListener('dragend', end, true);
  document.addEventListener('drop', () => setTimeout(end, 0), true);
  grid.addEventListener('dragend', end);
})();
