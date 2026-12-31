/**
 * Progressive-enhancement UI: typeahead, type filter, report modal, use-chip More.
 * Served as /aiskimo-ui.js from the Worker (and copied into public/).
 */

export const AISKIMO_UI_JS = `(() => {
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Use-case chips: More / Fewer (design .use .more → .use.all)
  document.querySelectorAll('nav.use').forEach((nav) => {
    const btn = nav.querySelector('.more');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const open = nav.classList.toggle('all');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.textContent = open ? 'Fewer' : 'More';
    });
  });

  // Type filter: .key buttons toggle .w2.on-<type> (22% fade via CSS)
  const wall = document.querySelector('.w2');
  const keyBtns = document.querySelectorAll('.key button[data-type]');
  if (wall && keyBtns.length) {
    keyBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.getAttribute('data-type') || 'all';
        const wasOn = btn.getAttribute('aria-pressed') === 'true' && type !== 'all';
        const next = wasOn ? 'all' : type;
        keyBtns.forEach((b) => {
          b.setAttribute('aria-pressed', b.getAttribute('data-type') === next ? 'true' : 'false');
        });
        const keepIn = wall.classList.contains('in') ? ' in' : '';
        wall.className = 'w2 on-' + next + keepIn;
      });
    });
    if (!reduceMotion && 'IntersectionObserver' in window) {
      new IntersectionObserver((entries, obs) => {
        if (entries.some((e) => e.isIntersecting)) {
          obs.disconnect();
          wall.classList.add('in');
        }
      }).observe(wall);
    } else {
      wall.classList.add('in');
    }
  }

  // Typeahead against full lightweight suggest index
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

  function escape(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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
      const hay = ((it.name || '') + ' ' + (it.slug || '') + ' ' + (it.id || '')).toLowerCase();
      if (hay.indexOf(needle) !== -1) hits.push(it);
    }
    if (!hits.length) {
      listEl.hidden = true;
      listEl.innerHTML = '<p>No match. Try the full directory.</p>';
      listEl.hidden = false;
      return;
    }
    listEl.innerHTML = hits
      .map((it) => {
        const score = it.trust == null ? 'n/a' : String(it.trust);
        const ty = it.ty || 'prod';
        return (
          '<a class="' +
          ty +
          '" role="option" href="/tools/' +
          encodeURIComponent(it.slug) +
          '/safety" data-report-modal data-slug="' +
          escape(it.slug) +
          '"><i></i><span>' +
          escape(it.name) +
          '</span><b>' +
          score +
          '</b></a>'
        );
      })
      .join('');
    listEl.hidden = false;
  }

  function bindTypeahead(wrap) {
    const input = wrap.querySelector('input[type="search"]');
    if (!input) return;
    let list = wrap.querySelector('.res') || wrap.querySelector('.hero-suggest');
    if (!list) {
      list = document.createElement('div');
      list.className = 'res';
      list.hidden = true;
      wrap.appendChild(list);
    }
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
      if (e.key === 'Escape') list.hidden = true;
    });
  }

  document.querySelectorAll('[data-typeahead]').forEach(bindTypeahead);
  document.querySelectorAll('form.sf').forEach(bindTypeahead);

  // Report modal (design .ov / .md0 bottom sheet on mobile)
  const modal = document.getElementById('report-modal');
  const dialog = document.getElementById('report-modal-body');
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
    if (!modal || !dialog || !slug) return;
    lastFocus = trigger || document.activeElement;
    modal.hidden = false;
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    dialog.innerHTML = '<p class="nt">Loading report…</p>';
    dialog.focus();
    try {
      let html = fragmentCache.get(slug);
      if (!html) {
        const res = await fetch('/tools/' + encodeURIComponent(slug) + '/safety?fragment=1', {
          headers: { Accept: 'text/html' },
          credentials: 'omit',
        });
        html = res.ok ? await res.text() : '<p class="nt">Could not load report.</p>';
        if (res.ok) fragmentCache.set(slug, html);
      }
      dialog.innerHTML = html;
      dialog.scrollTop = 0;
      const closeBtn = dialog.querySelector('.cl,[data-modal-close]');
      if (closeBtn) closeBtn.focus();
    } catch (err) {
      dialog.innerHTML = '<p class="nt">Could not load report.</p>';
    }
  }

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (t.closest('[data-modal-close], .cl')) {
      if (modal && !modal.hidden) {
        e.preventDefault();
        closeModal();
      }
      return;
    }
    if (modal && !modal.hidden && t === modal) {
      closeModal();
      return;
    }
    const link = t.closest('a[data-report-modal]');
    if (!link) return;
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
      if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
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
