/**
 * Progressive-enhancement UI: typeahead, type filter, report modal, use-chip More.
 * Served as /aiskimo-ui.js from the Worker (and copied into public/).
 */

export const AISKIMO_UI_JS = `(() => {
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Use-case chips: More / Fewer on small screens
  document.querySelectorAll('.use-chips-shell').forEach((shell) => {
    const btn = shell.querySelector('.use-chips-more');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const open = shell.classList.toggle('is-expanded');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.textContent = open ? 'Fewer' : 'More';
    });
  });

  // Type filter for directory pills
  const pillGrid = document.querySelector('[data-type-grid]');
  const filters = document.querySelectorAll('.type-filter');
  if (pillGrid && filters.length) {
    filters.forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.getAttribute('data-type') || 'all';
        const wasOn = btn.classList.contains('on') && type !== 'all';
        filters.forEach((b) => b.classList.remove('on'));
        if (wasOn) {
          filters[0] && filters[0].classList.add('on');
          pillGrid.classList.remove('is-filtering');
          pillGrid.querySelectorAll('.dir-pill').forEach((p) => p.classList.remove('is-dim'));
          return;
        }
        btn.classList.add('on');
        if (type === 'all') {
          pillGrid.classList.remove('is-filtering');
          pillGrid.querySelectorAll('.dir-pill').forEach((p) => p.classList.remove('is-dim'));
          return;
        }
        pillGrid.classList.add('is-filtering');
        pillGrid.querySelectorAll('.dir-pill').forEach((p) => {
          const match = p.getAttribute('data-tool-type') === type;
          p.classList.toggle('is-dim', !match);
        });
      });
    });
  }

  // Typeahead (cached JSON index)
  let suggestIndex = null;
  let suggestPromise = null;
  async function loadSuggest() {
    if (suggestIndex) return suggestIndex;
    if (suggestPromise) return suggestPromise;
    suggestPromise = fetch('/api/trust/suggest.json', { credentials: 'omit' })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((data) => {
        suggestIndex = Array.isArray(data.items) ? data.items : [];
        return suggestIndex;
      })
      .catch(() => {
        suggestIndex = [];
        return suggestIndex;
      });
    return suggestPromise;
  }

  function renderSuggest(listEl, items, q) {
    if (!items.length || !q) {
      listEl.hidden = true;
      listEl.innerHTML = '';
      return;
    }
    const needle = q.toLowerCase();
    const hits = [];
    for (let i = 0; i < items.length && hits.length < 5; i++) {
      const it = items[i];
      const hay = (it.name + ' ' + (it.tags || '') + ' ' + (it.desc || '')).toLowerCase();
      if (hay.indexOf(needle) !== -1) hits.push(it);
    }
    if (!hits.length) {
      listEl.hidden = true;
      listEl.innerHTML = '';
      return;
    }
    listEl.innerHTML = hits
      .map((it) => {
        const score = it.trust == null ? 'n/a' : String(it.trust);
        return '<li role="option"><a href="/tools/' + encodeURIComponent(it.slug) + '/safety" data-report-modal data-slug="' + it.slug + '"><span>' + escape(it.name) + '</span><span class="suggest-score">' + score + '</span></a></li>';
      })
      .join('');
    listEl.hidden = false;
  }

  function escape(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  document.querySelectorAll('[data-typeahead]').forEach((wrap) => {
    const input = wrap.querySelector('input[type="search"]');
    const list = wrap.querySelector('.hero-suggest');
    if (!input || !list) return;
    let t = 0;
    input.addEventListener('input', () => {
      const q = input.value.trim();
      window.clearTimeout(t);
      t = window.setTimeout(async () => {
        const items = await loadSuggest();
        renderSuggest(list, items, q);
      }, reduceMotion ? 0 : 120);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        list.hidden = true;
      }
    });
  });

  // Report modal
  const modal = document.getElementById('report-modal');
  const modalBody = document.getElementById('report-modal-body');
  const dialog = modal && modal.querySelector('.report-modal-dialog');
  let lastFocus = null;
  const fragmentCache = new Map();

  function closeModal() {
    if (!modal) return;
    modal.hidden = true;
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  async function openModal(slug, trigger) {
    if (!modal || !modalBody || !slug) return;
    lastFocus = trigger || document.activeElement;
    modal.hidden = false;
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    modalBody.innerHTML = '<p class="muted">Loading report…</p>';
    if (dialog) dialog.focus();
    try {
      let html = fragmentCache.get(slug);
      if (!html) {
        const res = await fetch('/tools/' + encodeURIComponent(slug) + '/safety?fragment=1', {
          headers: { Accept: 'text/html' },
          credentials: 'omit',
        });
        html = res.ok ? await res.text() : '<p class="muted">Could not load report.</p>';
        if (res.ok) fragmentCache.set(slug, html);
      }
      modalBody.innerHTML = html;
      const closeBtn = modal.querySelector('.report-modal-close');
      if (closeBtn) closeBtn.focus();
    } catch (err) {
      modalBody.innerHTML = '<p class="muted">Could not load report.</p>';
    }
  }

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (t.closest('[data-modal-close]')) {
      e.preventDefault();
      closeModal();
      return;
    }
    const link = t.closest('a[data-report-modal]');
    if (!link) return;
    // Progressive enhancement: keep real navigation for modified clicks / no JS path.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const slug = link.getAttribute('data-slug');
    if (!slug) return;
    e.preventDefault();
    openModal(slug, link);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal && !modal.hidden) {
      e.preventDefault();
      closeModal();
    }
  });

  // Focus trap while modal open
  document.addEventListener(
    'keydown',
    (e) => {
      if (!modal || modal.hidden || e.key !== 'Tab' || !dialog) return;
      const focusables = dialog.querySelectorAll(
        'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
      );
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    },
    true,
  );
})();
`;
