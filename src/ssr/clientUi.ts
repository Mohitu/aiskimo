/**
 * Design v2 script.js behaviour: modal (two-panel fold), search, type filter, More/Fewer.
 * Served as /aiskimo-ui.js. TOOLS come from window.__AISKIMO_TOOLS__ (SSR-injected lite map)
 * with full check details lazy-loaded from window.__AISKIMO_TOOLS_SRC__.
 * Form .frm posts to /api/trust/review-leads (no preventDefault).
 */

export const AISKIMO_UI_JS = `(() => {
  const TOOLS = window.__AISKIMO_TOOLS__ || {};
  const TYPE = {"plat":"Models and platforms","code":"Coding tools","agent":"Agents","mcp":"MCP servers","sec":"Security tools","media":"Voice and image","data":"Search and data","prod":"Productivity"};
  const CHECKS = [["vuln","Known vulnerabilities and malicious code","Vulnerabilities"],["auth","Authentication and access control","Sign-in"],["perm","Permissions and least privilege","Permissions"],["tls","Transport security","Transport"],["maint","Maintenance","Upkeep"],["dep","Dependencies and release integrity","Dependencies"],["web","Web security configuration","Web config"],["pub","Publisher identity","Publisher"],["train","Training and sharing","Training"],["data","Data collection, retention and deletion","Data handling"],["priv","Privacy policy","Privacy"],["disc","Security and incident disclosure","Disclosure"],["own","Ownership and change transparency","Ownership"]];
  const STRONG = '<span class="st strong"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M8 1.5 13.5 3.6V7.6c0 3.3-2.3 5.7-5.5 6.9C4.8 13.300 2.500 10.900 2.500 7.600V3.600Z"></path><path d="M5.500 7.900 7.300 9.700 10.700 6.200"></path></svg>Strong</span>';
  const LIMITED = '<span class="st limited"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><circle cx="8" cy="8" r="6" stroke-dasharray="2.600 2.200"></circle><path d="M5.500 8H10.500"></path></svg>Limited evidence</span>';
  const X = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M3.500 3.500 12.500 12.500M12.500 3.500 3.500 12.500"></path></svg>';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  let toolsLoad = null;
  function loadTools() {
    if (toolsLoad) return toolsLoad;
    const src = window.__AISKIMO_TOOLS_SRC__;
    if (!src) { toolsLoad = Promise.resolve(); return toolsLoad; }
    toolsLoad = fetch(src, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : {}))
      .then((data) => { if (data && typeof data === 'object') Object.assign(TOOLS, data); })
      .catch(() => {});
    return toolsLoad;
  }
  if (window.__AISKIMO_TOOLS_SRC__) {
    if ('requestIdleCallback' in window) requestIdleCallback(() => { loadTools(); }, { timeout: 2500 });
    else setTimeout(() => { loadTools(); }, 1);
  }

  const ov = $('.ov');
  const box = $('.fold');
  if (!ov || !box) return;
  let back = null;

  function paint(id) {
    const t = TOOLS[id];
    if (!t) return false;
    back = document.activeElement;
    const slug = t.slug || String(t.n || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const url = '/tools/' + encodeURIComponent(slug) + '/safety';
    const ring = (c, v, l, x) => '<div class="slab ' + c + '" style="--v:' + v + '"><span>' + l + '</span><b>' + x + '</b></div>';
    let mid = '<p class="nt">All 13 checks, with the evidence behind each one, are in the safety report for this listing.</p>';
    let right = '';
    let rings = ring(t.ty, t.s, 'Trust', t.s);
    if (t.c) {
      const n = t.sec === 'n/a';
      rings += ring('sc' + (n ? ' none' : ''), n ? 0 : t.sec, 'Security', n ? 'Not scored' : t.sec);
      const cov = t.cov == null ? 0 : t.cov;
      mid = '<div class="card"><div class="cov"><div class="covh"><span>Evidence</span><b>' + cov + '% coverage</b></div><div class="bar"><i style="width:' + cov + '%"></i><u></u></div></div><div class="halves"><span>Security checks</span><span>Trust checks</span></div><div class="map" role="img" aria-label="Map of 13 checks, listed in full beside it">' + CHECKS.map(([k]) => '<span class="c ' + k + ' ' + t.c[k][0] + '"></span>').join('') + '</div></div>';
      right = '<div class="pn r"><h3>13 checks</h3>' + [['fail', 'High concern'], ['warn', 'Needs attention'], ['unknown', 'Not checked'], ['pass', 'Passed']].map(([s, l]) => {
        const r = CHECKS.filter(([k]) => t.c[k] && t.c[k][0] === s);
        return r.length ? '<section><h4>' + l + ' · ' + r.length + '</h4><ul class="card ls">' + r.map(([k, nm]) => '<li class="' + s + '"><i></i><div><strong>' + esc(nm) + '</strong><span>' + esc(t.c[k][1]) + '</span></div></li>').join('') + '</ul></section>' : '';
      }).join('') + '</div>';
    }
    const checked = t.checked || 'Unknown';
    box.className = 'fold' + (t.c ? '' : ' one');
    const deep = '<a class="dp8" href="' + url + '#contact"><b>Deep review</b><span>Maker? Get the US$10 package</span><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M3 8H13M9 4 13 8 9 12"></path></svg></a>';
    box.innerHTML = '<button type="button" class="cl" aria-label="Close">' + X + '</button><div class="pn l"><div class="mt"><p class="ey">' + (t.r ? '#' + t.r + ' · ' : '') + (TYPE[t.ty] || '') + '</p><h2 id="mdt">' + esc(t.n) + '</h2><p class="de">' + esc(t.d || '') + '</p>' + (t.c ? ((t.cov == null || t.cov < 60) ? LIMITED : STRONG) : '') + '</div><div class="card rgs">' + rings + '</div>' + mid + deep + '<div class="mf"><a class="btn bl" href="' + url + '">View safety report</a><p>Last checked ' + esc(checked) + '. Automated checks, not a penetration test or certification.</p></div></div>' + right;
    ov.hidden = false;
    box.scrollTop = 0;
    box.focus();
    document.body.style.overflow = 'hidden';
    return true;
  }

  function show(id) {
    if (paint(id) && TOOLS[id] && TOOLS[id].c) return;
    loadTools().then(() => { paint(id); });
  }

  function hide() {
    ov.hidden = true;
    document.body.style.overflow = '';
    if (back && back.focus) back.focus();
  }

  document.addEventListener('click', (e) => {
    const o = e.target.closest('[data-open]');
    if (o) {
      e.preventDefault();
      show(o.dataset.open);
      const resEl = $('.res');
      if (resEl) resEl.hidden = true;
    }
  });
  ov.addEventListener('click', (e) => {
    if (e.target === ov || e.target.closest('.cl')) hide();
  });
  ov.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hide();
    if (e.key === 'Tab') {
      const f = $$('button,a[href]', box);
      const a = document.activeElement;
      if (!f.length) return;
      if (e.shiftKey && (a === f[0] || a === box)) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });

  const res = $('.res');
  const q = $('.sb input');
  if (q && res) {
    q.addEventListener('input', () => {
      const v = q.value.trim().toLowerCase();
      res.hidden = !v;
      if (!v) return;
      const h = Object.entries(TOOLS).filter(([, t]) => (t.n + ' ' + (t.d || '') + ' ' + (t.u || '') + ' ' + (TYPE[t.ty] || '')).toLowerCase().includes(v)).slice(0, 5);
      res.innerHTML = h.length
        ? h.map(([k, t]) => '<button type="button" class="' + t.ty + '" data-open="' + esc(k) + '"><i></i><span>' + esc(t.n) + '</span><b>' + t.s + '</b></button>').join('')
        : '<p>No match. Try the full directory.</p>';
    });
  }

  // Header search: keep native GET; hero search form submits to /search.
  // Contact form posts to /api/trust/review-leads - do not preventDefault.

  const moreBtn = $('.use .more');
  if (moreBtn) {
    moreBtn.addEventListener('click', (e) => {
      const on = $('.use').classList.toggle('all');
      e.target.textContent = on ? 'Fewer' : 'More';
      e.target.setAttribute('aria-expanded', on);
    });
  }

  const w = $('.w2');
  if (w) {
    $$('.key [data-type]').forEach((b) => {
      b.addEventListener('click', (e) => {
        if (b.tagName === 'A') e.preventDefault();
        const on = b.getAttribute('aria-pressed') === 'true' && b.dataset.type !== 'all';
        const t = on ? 'all' : b.dataset.type;
        $$('.key [data-type]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.type === t ? 'true' : 'false'));
        w.className = 'w2 on-' + t + (w.classList.contains('in') ? ' in' : '');
      });
    });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((es, o) => {
        if (es.some((x) => x.isIntersecting)) { o.disconnect(); w.classList.add('in'); }
      }).observe(w);
    } else {
      w.classList.add('in');
    }
  }
})();
`;
