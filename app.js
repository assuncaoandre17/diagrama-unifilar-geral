(() => {
  const viewer = document.getElementById('viewer');
  const diagramLayer = document.getElementById('diagramLayer');
  const highlight = document.getElementById('highlight');
  const loading = document.getElementById('loading');
  const hint = document.getElementById('hint');
  const zoomLabel = document.getElementById('zoomLabel');
  const status = document.getElementById('status');
  const minimap = document.getElementById('minimap');
  const minimapRect = document.getElementById('minimapRect');
  const searchInput = document.getElementById('search');
  const searchResults = document.getElementById('searchResults');
  const clearSearch = document.getElementById('clearSearch');

  let meta = null;
  let cx = 0, cy = 0, scale = 0.05, fitScale = 0.05;
  let interacted = false;
  let highlightBox = null;
  const pointers = new Map();
  let lastPinch = null;
  let lastTap = 0;

  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const escapeHtml = s => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const normalize = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  function viewport() {
    const r = viewer.getBoundingClientRect();
    return { w: Math.max(1, r.width), h: Math.max(1, r.height) };
  }

  function computeFitScale() {
    if (!meta) return 0.05;
    const { w, h } = viewport();
    return Math.min(w / meta.width, h / meta.height) * 0.985;
  }

  function clampCenter() {
    if (!meta) return;
    const { w, h } = viewport();
    const visibleW = w / scale;
    const visibleH = h / scale;
    const marginX = Math.min(meta.width * 0.08, visibleW * 0.35);
    const marginY = Math.min(meta.height * 0.12, visibleH * 0.35);
    if (visibleW >= meta.width + marginX * 2) cx = meta.width / 2;
    else cx = clamp(cx, visibleW / 2 - marginX, meta.width - visibleW / 2 + marginX);
    if (visibleH >= meta.height + marginY * 2) cy = meta.height / 2;
    else cy = clamp(cy, visibleH / 2 - marginY, meta.height - visibleH / 2 + marginY);
  }

  function render() {
    if (!meta) return;
    fitScale = computeFitScale();
    scale = clamp(scale, fitScale * 0.72, 2.4);
    clampCenter();
    const { w, h } = viewport();
    const left = cx - w / (2 * scale);
    const top = cy - h / (2 * scale);
    const right = cx + w / (2 * scale);
    const bottom = cy + h / (2 * scale);
    diagramLayer.style.width = `${meta.width}px`;
    diagramLayer.style.height = `${meta.height}px`;
    diagramLayer.style.transform = `translate(${w / 2 - cx * scale}px, ${h / 2 - cy * scale}px) scale(${scale})`;

    if (highlightBox) {
      const x = (highlightBox.x * meta.width - left) * scale;
      const y = (highlightBox.y * meta.height - top) * scale;
      const bw = Math.max(18, highlightBox.w * meta.width * scale);
      const bh = Math.max(18, highlightBox.h * meta.height * scale);
      highlight.hidden = false;
      highlight.style.left = `${x - 5}px`;
      highlight.style.top = `${y - 5}px`;
      highlight.style.width = `${bw + 10}px`;
      highlight.style.height = `${bh + 10}px`;
    } else {
      highlight.hidden = true;
    }

    const mm = minimap.getBoundingClientRect();
    const vx0 = clamp(left / meta.width, 0, 1), vx1 = clamp(right / meta.width, 0, 1);
    const vy0 = clamp(top / meta.height, 0, 1), vy1 = clamp(bottom / meta.height, 0, 1);
    minimapRect.style.left = `${vx0 * mm.width}px`;
    minimapRect.style.top = `${vy0 * mm.height}px`;
    minimapRect.style.width = `${Math.max(4, (vx1 - vx0) * mm.width)}px`;
    minimapRect.style.height = `${Math.max(4, (vy1 - vy0) * mm.height)}px`;
    zoomLabel.textContent = `${Math.round(scale / fitScale * 100)}%`;
    const zoomLabelFloat = document.getElementById('zoomLabelFloat');
    if (zoomLabelFloat) zoomLabelFloat.textContent = zoomLabel.textContent;
  }

  function fit() {
    if (!meta) return;
    fitScale = computeFitScale();
    scale = fitScale;
    cx = meta.width / 2;
    cy = meta.height / 2;
    render();
  }

  function fitBox(box, padding = 1.18) {
    if (!meta) return;
    const { w, h } = viewport();
    const bw = Math.max(1, box.w * meta.width);
    const bh = Math.max(1, box.h * meta.height);
    scale = clamp(Math.min(w / (bw * padding), h / (bh * padding)), computeFitScale() * 0.72, 2.4);
    cx = (box.x + box.w / 2) * meta.width;
    cy = (box.y + box.h / 2) * meta.height;
    interacted = true;
    render();
  }

  function zoomAt(clientX, clientY, factor) {
    if (!meta) return;
    const rect = viewer.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const { w, h } = viewport();
    const worldX = cx + (px - w / 2) / scale;
    const worldY = cy + (py - h / 2) / scale;
    const newScale = clamp(scale * factor, computeFitScale() * 0.72, 2.4);
    cx = worldX - (px - w / 2) / newScale;
    cy = worldY - (py - h / 2) / newScale;
    scale = newScale;
    interacted = true;
    render();
  }

  function zoomCenter(factor) {
    const r = viewer.getBoundingClientRect();
    zoomAt(r.left + r.width / 2, r.top + r.height / 2, factor);
  }

  viewer.addEventListener('wheel', e => {
    e.preventDefault();
    zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0016));
    hint.classList.add('fade');
  }, { passive: false });

  viewer.addEventListener('pointerdown', e => {
    if (e.target.closest('.minimap')) return;
    viewer.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    viewer.classList.add('dragging');
    hint.classList.add('fade');
    const now = Date.now();
    if (pointers.size === 1 && now - lastTap < 320) {
      zoomAt(e.clientX, e.clientY, 1.9);
      lastTap = 0;
    } else {
      lastTap = now;
    }
  });

  viewer.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId) || !meta) return;
    const prev = pointers.get(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      cx -= (e.clientX - prev.x) / scale;
      cy -= (e.clientY - prev.y) / scale;
      interacted = true;
      render();
    } else if (pointers.size === 2) {
      const pts = [...pointers.values()];
      const center = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinch) {
        cx -= (center.x - lastPinch.center.x) / scale;
        cy -= (center.y - lastPinch.center.y) / scale;
        render();
        if (lastPinch.dist > 0) zoomAt(center.x, center.y, dist / lastPinch.dist);
      }
      lastPinch = { center, dist };
    }
  });

  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinch = null;
    if (pointers.size === 0) viewer.classList.remove('dragging');
  }
  viewer.addEventListener('pointerup', endPointer);
  viewer.addEventListener('pointercancel', endPointer);

  minimap.addEventListener('pointerdown', e => {
    e.stopPropagation();
    if (!meta) return;
    const r = minimap.getBoundingClientRect();
    cx = clamp((e.clientX - r.left) / r.width, 0, 1) * meta.width;
    cy = clamp((e.clientY - r.top) / r.height, 0, 1) * meta.height;
    if (scale <= fitScale * 1.05) scale = fitScale * 4;
    interacted = true;
    render();
  });

  document.getElementById('zoomIn').addEventListener('click', () => zoomCenter(1.45));
  document.getElementById('zoomOut').addEventListener('click', () => zoomCenter(1 / 1.45));
  document.getElementById('fit').addEventListener('click', () => { highlightBox = null; fit(); });
  // Tela cheia: tenta a do sistema e, se o navegador não permitir
  // (ex.: Safari do iPhone), usa o modo imersivo da própria página,
  // escondendo cabeçalho e ferramentas para o desenho ocupar a tela.
  const fullscreenButton = document.getElementById('fullscreen');
  let immersive = false;
  let pseudoFullscreen = false;

  function setImmersive(on) {
    immersive = on;
    document.body.classList.toggle('immersive', on);
    fullscreenButton.textContent = on ? 'Sair da tela cheia' : 'Tela cheia';
    setTimeout(render, 60);
  }

  async function enterFullscreen() {
    setImmersive(true);
    pseudoFullscreen = true;
    try {
      const el = document.documentElement;
      const request = el.requestFullscreen || el.webkitRequestFullscreen;
      if (!request) return;
      await request.call(el);
      pseudoFullscreen = false;
    } catch (_) {
      // Sem tela cheia do sistema: o modo imersivo já está valendo.
    }
    setTimeout(render, 80);
  }

  async function exitFullscreenMode() {
    setImmersive(false);
    pseudoFullscreen = false;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
    } catch (_) { /* já saiu */ }
    setTimeout(render, 80);
  }

  fullscreenButton.addEventListener('click', () => {
    if (immersive) exitFullscreenMode();
    else enterFullscreen();
  });
  document.getElementById('exitFullscreenFloat').addEventListener('click', exitFullscreenMode);
  document.getElementById('zoomInFloat').addEventListener('click', () => zoomCenter(1.45));
  document.getElementById('zoomOutFloat').addEventListener('click', () => zoomCenter(1 / 1.45));
  document.getElementById('fitFloat').addEventListener('click', () => { highlightBox = null; fit(); });
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && immersive && !pseudoFullscreen) setImmersive(false);
    setTimeout(render, 80);
  });

  const views = {
    geral: null,
    legendas: { x: 0.940, y: 0.218, w: 0.057, h: 0.702 },
    selo: { x: 0.802, y: 0.902, w: 0.195, h: 0.088 }
  };
  document.querySelectorAll('[data-view]').forEach(btn => {
    btn.addEventListener('click', () => {
      const view = views[btn.dataset.view];
      highlightBox = null;
      if (!view) fit(); else fitBox(view, 1.04);
    });
  });

  // Busca no texto extraído do PDF
  let words = null;
  let wordsPromise = null;
  async function loadWords() {
    if (words) return words;
    if (!wordsPromise) {
      wordsPromise = fetch('words.json')
        .then(r => { if (!r.ok) throw new Error('words'); return r.json(); })
        .then(data => {
          words = data.map(([text, x, y, w, h]) => ({ text, x, y, w, h, norm: normalize(text) }));
          return words;
        });
    }
    return wordsPromise;
  }

  function contextFor(item) {
    const near = words
      .filter(w => Math.abs((w.y + w.h / 2) - (item.y + item.h / 2)) < 0.007 && Math.abs((w.x + w.w / 2) - (item.x + item.w / 2)) < 0.018)
      .sort((a, b) => a.x - b.x)
      .map(w => w.text);
    return [...new Set(near)].slice(0, 10).join(' ');
  }

  function findResults(query) {
    const tokens = normalize(query).split(/\s+/).filter(Boolean);
    if (!tokens.length || !words) return [];
    let results = [];
    if (tokens.length === 1) {
      results = words.filter(w => w.norm.includes(tokens[0]));
    } else {
      const first = words.filter(w => w.norm.includes(tokens[0]));
      for (const a of first) {
        const parts = [a];
        let ok = true;
        for (const token of tokens.slice(1)) {
          const found = words.find(w => w.norm.includes(token) &&
            Math.abs((w.y + w.h / 2) - (a.y + a.h / 2)) < 0.012 &&
            Math.abs((w.x + w.w / 2) - (a.x + a.w / 2)) < 0.035);
          if (!found) { ok = false; break; }
          parts.push(found);
        }
        if (ok) {
          const x = Math.min(...parts.map(p => p.x));
          const y = Math.min(...parts.map(p => p.y));
          const x2 = Math.max(...parts.map(p => p.x + p.w));
          const y2 = Math.max(...parts.map(p => p.y + p.h));
          results.push({ text: parts.map(p => p.text).join(' '), x, y, w: x2 - x, h: y2 - y });
        }
      }
    }
    const seen = new Set();
    const score = r => {
      if (tokens.length !== 1) return 0;
      const clean = normalize(r.text).replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
      if (clean === tokens[0]) return 0;
      if (clean.startsWith(tokens[0])) return 1;
      return 2;
    };
    return results.filter(r => {
      const key = `${normalize(r.text)}|${r.x.toFixed(4)}|${r.y.toFixed(4)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).sort((a, b) => score(a) - score(b) || a.x - b.x || a.y - b.y);
  }

  let searchTimer = null;
  async function runSearch() {
    const q = searchInput.value.trim();
    clearSearch.hidden = !q;
    if (q.length < 2) { searchResults.hidden = true; return; }
    searchResults.hidden = false;
    searchResults.innerHTML = '<div class="search-summary">Buscando no desenho…</div>';
    try {
      await loadWords();
      if (searchInput.value.trim() !== q) return;
      const results = findResults(q);
      if (!results.length) {
        searchResults.innerHTML = `<div class="search-summary">Nenhum resultado para “${escapeHtml(q)}”. Tente um código ou parte do nome.</div>`;
        return;
      }
      const shown = results.slice(0, 60);
      searchResults.innerHTML =
        `<div class="search-summary">${results.length} resultado${results.length === 1 ? '' : 's'} para “${escapeHtml(q)}”${results.length > shown.length ? ` — mostrando os primeiros ${shown.length}` : ''}</div>` +
        shown.map((r, i) => `<button class="result" type="button" data-result="${i}"><strong>${escapeHtml(r.text)}</strong><span>${escapeHtml(contextFor(r))}</span></button>`).join('');
      searchResults.querySelectorAll('[data-result]').forEach(btn => {
        btn.addEventListener('click', () => {
          const r = shown[Number(btn.dataset.result)];
          highlightBox = { x: r.x, y: r.y, w: r.w, h: r.h };
          const { w } = viewport();
          const target = clamp((w * 0.30) / Math.max(20, r.w * meta.width), 0.42, 1.55);
          scale = Math.max(scale, target);
          cx = (r.x + r.w / 2) * meta.width;
          cy = (r.y + r.h / 2) * meta.height;
          interacted = true;
          searchResults.hidden = true;
          status.textContent = `Resultado localizado: ${r.text}`;
          render();
        });
      });
    } catch (_) {
      searchResults.innerHTML = '<div class="search-summary">Não foi possível carregar o índice de busca.</div>';
    }
  }

  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(runSearch, 180);
  });
  searchInput.addEventListener('focus', () => { loadWords().catch(() => {}); if (searchInput.value.trim().length >= 2) runSearch(); });
  clearSearch.addEventListener('click', () => {
    searchInput.value = '';
    clearSearch.hidden = true;
    searchResults.hidden = true;
    highlightBox = null;
    render();
    searchInput.focus();
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('.search-box')) searchResults.hidden = true;
  });

  // Painel de informações
  const drawer = document.getElementById('infoDrawer');
  const scrim = document.getElementById('scrim');
  function setDrawer(open) {
    drawer.classList.toggle('open', open);
    drawer.setAttribute('aria-hidden', String(!open));
    scrim.hidden = !open;
  }
  document.getElementById('infoButton').addEventListener('click', () => setDrawer(true));
  document.getElementById('closeInfo').addEventListener('click', () => setDrawer(false));
  scrim.addEventListener('click', () => setDrawer(false));

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { setDrawer(false); searchResults.hidden = true; }
    if (e.target === searchInput) return;
    if (e.key === '/' ) { e.preventDefault(); searchInput.focus(); }
    if (e.key === '+' || e.key === '=') zoomCenter(1.35);
    if (e.key === '-') zoomCenter(1 / 1.35);
    if (e.key === '0') fit();
  });

  new ResizeObserver(() => {
    if (!meta) return;
    if (!interacted) fit(); else render();
  }).observe(viewer);

  // Acesso offline (PWA): guarda o site, o desenho, a busca e o PDF no aparelho.
  const installButton = document.getElementById('installButton');
  const toast = document.getElementById('toast');
  const toastText = document.getElementById('toastText');
  let installPrompt = null;
  let toastTimer = null;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

  function showToast(message) {
    toastText.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 14000);
  }
  document.getElementById('toastClose').addEventListener('click', () => { toast.hidden = true; });

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    installButton.textContent = 'Offline pronto ✓';
    showToast('Aplicativo instalado. Depois do primeiro carregamento completo, o diagrama funciona sem internet pelo ícone na tela inicial.');
  });

  installButton.addEventListener('click', async () => {
    if (isStandalone) {
      showToast('Você já está usando o aplicativo instalado. O diagrama, a busca e o PDF ficam guardados neste aparelho para uso offline.');
      return;
    }
    if (installPrompt) {
      installPrompt.prompt();
      const choice = await installPrompt.userChoice.catch(() => null);
      installPrompt = null;
      if (!choice || choice.outcome !== 'accepted') {
        showToast('Sem problema: o diagrama já fica guardado neste aparelho depois de abrir o site com internet. Para ter o ícone, use “Instalar aplicativo” ou “Adicionar à tela inicial” no menu do navegador.');
      }
      return;
    }
    const isApple = /iphone|ipad|ipod/i.test(navigator.userAgent);
    showToast(isApple
      ? 'No iPhone: abra este site no Safari, toque em Compartilhar e depois em “Adicionar à Tela de Início”. Abra uma vez com internet para baixar o diagrama; depois ele funciona offline pelo ícone.'
      : 'Para instalar: abra o menu do navegador e toque em “Instalar aplicativo” ou “Adicionar à tela inicial”. Abra uma vez com internet para baixar o diagrama (cerca de 5 MB); depois ele funciona offline pelo ícone.');
  });

  if ('serviceWorker' in navigator) {
    const markOfflineReady = () => {
      installButton.textContent = isStandalone ? 'Offline pronto ✓' : 'Instalar / offline ✓';
      installButton.title = 'Diagrama guardado neste aparelho para uso offline';
    };
    navigator.serviceWorker.addEventListener('controllerchange', markOfflineReady);
    navigator.serviceWorker.register('service-worker.js')
      .then(registration => {
        if (registration.active) markOfflineReady();
        const worker = registration.installing || registration.waiting;
        if (worker) {
          worker.addEventListener('statechange', () => {
            if (worker.state === 'activated') markOfflineReady();
          });
        }
        return navigator.serviceWorker.ready;
      })
      .then(markOfflineReady)
      .catch(() => { /* o site continua funcionando online normalmente */ });
  }

  // Dados do desenho embutidos como reserva: mesmo se o diagram.json não
  // carregar (por exemplo, numa abertura offline parcial), o mapa e o zoom funcionam.
  const FALLBACK_META = {
    width: 16384,
    height: 4334,
    slices: [1, 2, 3, 4, 5, 6, 7, 8].map((n, i) => ({
      file: `diagrama-parte-${n}.webp`,
      x: i * 2048,
      width: 2048
    }))
  };

  function initDiagram(data) {
    if (meta) return;
    meta = data && data.slices ? data : FALLBACK_META;
    let loaded = 0;
    for (const slice of meta.slices) {
      const img = document.createElement('img');
      img.alt = '';
      img.decoding = 'async';
      img.draggable = false;
      img.style.left = `${slice.x}px`;
      img.style.top = '0px';
      img.style.width = `${slice.width + 1}px`;
      img.style.height = `${meta.height}px`;
      img.addEventListener('load', () => {
        loaded += 1;
        if (loaded >= 2) loading.hidden = true;
      }, { once: true });
      img.src = slice.file;
      diagramLayer.appendChild(img);
    }
    fit();
    setTimeout(() => { loading.hidden = true; }, 3500);
  }

  fetch('diagram.json')
    .then(r => { if (!r.ok) throw new Error('diagram'); return r.json(); })
    .then(initDiagram)
    .catch(() => initDiagram(FALLBACK_META));
})();
