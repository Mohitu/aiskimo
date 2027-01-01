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
  let back = null;

  function paint(id) {
    const t = TOOLS[id];
    if (!t || !box || !ov) return false;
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
    box.innerHTML = '<button type="button" class="cl" aria-label="Close">' + X + '</button><div class="pn l"><div class="mt"><p class="ey">' + (t.r ? '#' + t.r + ' · ' : '') + (TYPE[t.ty] || '') + '</p><h2 id="mdt">' + esc(t.n) + '</h2><p class="de">' + esc(t.d || '') + '</p>' + (t.c ? ((t.cov == null || t.cov < 60) ? LIMITED : STRONG) : '') + '</div><div class="card rgs">' + rings + '</div>' + deep + mid + '<div class="mf"><a class="btn bl" href="' + url + '">View safety report</a><p>Last checked ' + esc(checked) + '. Automated checks, not a penetration test or certification.</p></div></div>' + right;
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
  if (ov && box) {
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
  }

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
  const AI_SAMPLE={"total":1234567,"days":[["2026-11-02",7795,933,2494,1395,5685],["2026-11-03",8118,994,2345,1450,6010],["2026-11-04",8465,1076,2392,1444,5992],["2026-11-05",7611,1074,2550,1349,5920],["2026-11-06",8201,1070,2433,1394,5540],["2026-11-07",6200,813,2043,1091,4450],["2026-11-08",6140,848,1889,1140,4224],["2026-11-09",8232,1221,2643,1511,6039],["2026-11-10",8626,1267,2744,1493,6646],["2026-11-11",9498,1394,3000,1632,6425],["2026-11-12",8426,1248,2728,1452,6427],["2026-11-13",8558,1247,2833,1450,5678],["2026-11-14",7458,1150,2151,1201,4653],["2026-11-15",7318,1100,2456,1218,4727],["2026-11-16",8428,1486,3120,1549,6664],["2026-11-17",8788,1513,3353,1726,7023],["2026-11-18",9098,1569,3086,1611,6600],["2026-11-19",9762,1544,3237,1661,6582],["2026-11-20",8560,1623,2927,1630,6332],["2026-11-21",7198,1346,2537,1314,5330],["2026-11-22",8010,1427,2558,1414,5459],["2026-11-23",9344,1778,3603,1774,7025],["2026-11-24",9571,2043,3455,1749,7868],["2026-11-25",10850,1956,3630,1755,7328],["2026-11-26",9608,2011,3538,1846,7508],["2026-11-27",9558,1917,3755,1734,6827],["2026-11-28",8361,1752,2886,1406,5323],["2026-11-29",8643,1748,2899,1397,6036],["2026-11-30",10951,2338,3754,2011,7725],["2026-12-01",11621,2362,4064,1861,8118],["2026-12-02",10637,2594,4108,2089,8710],["2026-12-03",10712,2521,4243,1931,8409],["2026-12-04",10107,2410,3781,1972,7580],["2026-12-05",9075,2127,3500,2334,6397],["2026-12-06",9411,1997,3197,2919,6373],["2026-12-07",11434,2766,4279,3025,8829],["2026-12-08",12119,3277,4626,2449,8836],["2026-12-09",13238,3888,5065,2243,9449],["2026-12-10",11655,3335,4576,2275,8994],["2026-12-11",12656,3307,4488,2093,8818],["2026-12-12",11681,2565,4119,1867,6912],["2026-12-13",12847,2439,4480,1820,6772],["2026-12-14",21276,3259,6081,2363,9394],["2026-12-15",22295,3440,6649,2444,10001],["2026-12-16",21818,3695,6996,2421,10716],["2026-12-17",18810,3572,6651,2472,11389],["2026-12-18",14057,3812,6699,3164,11635],["2026-12-19",11697,3433,5410,3251,9053],["2026-12-20",10564,3913,4666,2608,8031],["2026-12-21",12734,5104,5825,2427,10863],["2026-12-22",14753,5149,5693,2666,10633],["2026-12-23",14933,4664,5873,2654,10431],["2026-12-24",15437,4360,6782,2580,10671],["2026-12-25",15771,4466,6395,2512,9841],["2026-12-26",12496,3720,6233,2682,7630],["2026-12-27",12681,4111,6359,3045,8042],["2026-12-28",14135,6187,8767,3396,11218],["2026-12-29",15696,7296,8267,2640,11009],["2026-12-30",15540,6548,7970,2761,11975],["2026-12-31",15502,5849,7375,2850,10599]],"hours":[1890,1710,1604,1522,1688,1930,2204,2410,2655,2380,2291],"bots":{"7":[["GPTBot","OpenAI",39710],["ChatGPT-User","OpenAI",26710],["ClaudeBot","Anthropic",24437],["OAI-SearchBot","OpenAI",14255],["Claude-User","Anthropic",13869],["PerplexityBot","Perplexity",6109]],"30":[["GPTBot","OpenAI",162149],["ClaudeBot","Anthropic",99784],["ChatGPT-User","OpenAI",87960],["OAI-SearchBot","OpenAI",58207],["Claude-User","Anthropic",45671],["PerplexityBot","Perplexity",24946]]},"checks":{"7":{"pass":11491,"caution":4505,"block":1413,"unknown":2443},"30":{"pass":34857,"caution":13665,"block":4285,"unknown":7411}}};
  // Live AI stats. Uses AI_SAMPLE (marked "Sample data") until data-live returns real numbers.
  // The small ticks only run on sample data: real figures are never simulated.
  function aiStats(r){
    const $=s=>r.querySelector(s), $$=s=>[...r.querySelectorAll(s)], f=n=>Math.round(n).toLocaleString('en-AU'), NS='http://www.w3.org/2000/svg', KEYS=['crawlers','mcp','assistants','api'];
    const short=n=>n>=1e6?+(n/1e6).toFixed(1)+'M':n>=1e3?+(n/1e3).toFixed(n<1e4?1:0)+'K':String(n), day=(d,l)=>new Date(d+'T00:00:00Z').toLocaleDateString('en-AU',{timeZone:'UTC',day:'numeric',month:l?'long':'short'});
    const calm=matchMedia('(prefers-reduced-motion:reduce)').matches; let D=JSON.parse(JSON.stringify(AI_SAMPLE)), R=30, sample=true, first=true, start=D.total, shape='';
    const sum=(a,i)=>a.reduce((n,x)=>n+(i?x[i]:x[1]+x[2]+x[3]+x[4]),0), last=(n,o=0)=>D.days.slice(Math.max(0,D.days.length-n-o),D.days.length-o);
    const el=(t,a,p)=>{ const e=document.createElementNS(NS,t); for(const k in a) e.setAttribute(k,a[k]); p&&p.append(e); return e; };
    // huge number: each digit rolls
    const od=$('[data-od]'), strip=()=>{ const s=document.createElement('span'), i=document.createElement('span'); for(let d=0;d<10;d++){ const b=document.createElement('b'); b.textContent=d; i.append(b); } s.append(i); return s; };
    const roll=n=>{ const t=f(n), sh=t.replace(/\\d/g,'0'), fresh=sh!==shape, ds=t.replace(/\\D/g,'');
      if(fresh){ shape=sh; od.textContent=''; od.classList.remove('live'); for(const c of t){ if(c===','){ const e=document.createElement('em'); e.textContent=','; od.append(e); } else od.append(strip()); } od.style.setProperty('--len',Math.max(4,ds.length+(t.split(',').length-1)*.42).toFixed(2)); }
      const set=()=>[...od.querySelectorAll(':scope>span>span')].forEach((e,i)=>{ e.style.transitionDelay=fresh?i*70+'ms':'0ms'; e.style.transform='translateY(-'+ds[i]+'em)'; });
      if(fresh&&!calm){ od.offsetHeight; requestAnimationFrame(()=>requestAnimationFrame(set)); setTimeout(()=>od.classList.add('live'),2700); } else set(); $('[data-total]').textContent=t; };
    // smooth line that never overshoots the data
    const path=p=>{ if(p.length<2) return ''; const n=p.length,m=[],d=[]; for(let i=0;i<n-1;i++) d.push((p[i+1][1]-p[i][1])/(p[i+1][0]-p[i][0])); m[0]=d[0]; m[n-1]=d[n-2]; for(let i=1;i<n-1;i++) m[i]=d[i-1]*d[i]<=0?0:2*d[i-1]*d[i]/(d[i-1]+d[i]); let s='M'+p[0].map(v=>v.toFixed(1)); for(let i=0;i<n-1;i++){ const h=(p[i+1][0]-p[i][0])/3; s+='C'+[p[i][0]+h,p[i][1]+m[i]*h,p[i+1][0]-h,p[i+1][1]-m[i+1]*h,p[i+1][0],p[i+1][1]].map(v=>v.toFixed(1)); } return s; };
    const nice=m=>{ const e=10**Math.floor(Math.log10(m||1)); return [1,1.5,2,2.5,3,4,5,6,8,10].map(x=>x*e).find(x=>x>=m); };
    const tip=$('[data-tip]'), say=(x,y,v,l)=>{ tip.hidden=false; tip.textContent=''; [].concat(v).forEach(t=>{ const b=document.createElement('b'); b.textContent=t; tip.append(b); }); tip.append(l); const w=tip.offsetWidth; tip.style.transform='translate('+Math.max(8,Math.min(innerWidth-w-8,x-w/2))+'px,'+(y-tip.offsetHeight-14)+'px)'; }, hush=()=>{ tip.hidden=true; };
    let uid=0; const pre='g'+Math.random().toString(36).slice(2,7);
    const line=(box,rows,val,o)=>{ const W=box.clientWidth, H=box.clientHeight; if(!W) return; box.textContent=''; const s=el('svg',{viewBox:'0 0 '+W+' '+H,'aria-hidden':'true'},box), L=o.axis?44:0, B=o.axis?22:rows.length<2?10:0, T=o.axis?10:12, Rg=o.axis?10:14, v=rows.map(val), v2=o.val2&&rows.every(x=>Number.isFinite(o.val2(x)))?rows.map(o.val2):null, top=o.axis?nice(Math.max(...v,...(v2||[]),1)):Math.max(...v,1)*1.04, lo=o.axis?0:Math.min(...v)*.72, X=i=>rows.length<2?(L+W-Rg)/2:L+i*(W-L-Rg)/(rows.length-1), Y=n=>T+(H-T-B)*(1-(n-lo)/((top-lo)||1)), p=v.map((n,i)=>[X(i),Y(n)]), p2=v2&&v2.map((n,i)=>[X(i),Y(n)]);
      if(o.axis){ [0,.5,1].forEach(q=>{ const y=Y(top*q); el('line',{x1:L,x2:W,y1:y,y2:y,stroke:'#fff','stroke-opacity':q?.22:.5},s); const t=el('text',{x:0,y:y+4,fill:'#fff'},s); t.textContent=short(top*q); }); const n=rows.length, at=n>10?[0,Math.round((n-1)/2),n-1]:n>2?[0,Math.floor(n/2),n-1]:[0]; at.forEach((i,j)=>{ const t=el('text',{x:X(i),y:H-3,fill:'#fff','text-anchor':j===0?'start':i===n-1?'end':'middle'},s); t.textContent=day(rows[i][0]); }); }
      const g=pre+(uid++), lg=el('linearGradient',{id:g,x1:0,x2:0,y1:0,y2:1},el('defs',{},s)); el('stop',{offset:0,'stop-color':o.c,'stop-opacity':o.axis?.42:.2},lg); el('stop',{offset:1,'stop-color':o.c,'stop-opacity':o.axis?.04:.02},lg);
      const d=path(p), e=p[p.length-1], anim=first&&!calm; if(d){ el('path',{d:d+'L'+e[0]+','+(H-B)+'L'+p[0][0]+','+(H-B)+'Z',fill:'url(#'+g+')',class:anim?'fa':''},s); el('path',{d,fill:'none',stroke:o.c,'stroke-width':o.axis?3:2.5,'stroke-linecap':'round','stroke-linejoin':'round',pathLength:1,class:anim?'dr':''},s); }
      if(p2){ const z=p2[p2.length-1], k=anim?'fa':''; if(p2.length>1) el('path',{d:path(p2),fill:'none',stroke:o.c2,'stroke-width':3,'stroke-linecap':'round','stroke-linejoin':'round','stroke-dasharray':'5 7',class:k},s); el('circle',{cx:z[0],cy:z[1],r:6,fill:o.c2,stroke:o.bg,'stroke-width':2.5,class:k},s); }
      el('circle',{cx:e[0],cy:e[1],r:o.axis?6:5,fill:o.c,stroke:o.bg,'stroke-width':2.5,class:anim?'fa':''},s);
      const cur=el('g',{visibility:'hidden'},s), cl=el('line',{y1:T,y2:H-B,stroke:o.c,'stroke-opacity':.7},cur), cd=el('circle',{r:6,fill:o.c,stroke:o.bg,'stroke-width':2.5},cur), ce=p2&&el('circle',{r:6,fill:o.c2,stroke:o.bg,'stroke-width':2.5},cur); let at=rows.length-1;
      const go=i=>{ at=Math.max(0,Math.min(rows.length-1,i)); const q=box.getBoundingClientRect(), k=q.width/W; cur.setAttribute('visibility','visible'); cl.setAttribute('x1',p[at][0]); cl.setAttribute('x2',p[at][0]); cd.setAttribute('cx',p[at][0]); cd.setAttribute('cy',p[at][1]); if(ce){ ce.setAttribute('cx',p2[at][0]); ce.setAttribute('cy',p2[at][1]); } say(q.left+p[at][0]*k,q.top+Math.min(p[at][1],p2?p2[at][1]:1e9)*k,p2?[f(v[at])+' AI',f(v2[at])+' human']:f(v[at]),day(rows[at][0],1)); }, out=()=>{ cur.setAttribute('visibility','hidden'); hush(); };
      box.onpointermove=ev=>{ const q=box.getBoundingClientRect(), x=(ev.clientX-q.left)*W/q.width; go(Math.round((x-L)/((W-L-Rg)/Math.max(1,rows.length-1)))); }; box.onpointerdown=box.onpointermove; box.onpointerleave=out; box.onblur=out; box.onkeydown=ev=>{ if(ev.key==='ArrowLeft'||ev.key==='ArrowRight'){ ev.preventDefault(); go(at+(ev.key==='ArrowLeft'?-1:1)); } }; if(o.axis) box.onfocus=()=>{ if(box.matches(':focus-visible')) go(at); };
      box.setAttribute('aria-label',o.name+', last '+rows.length+' days. From '+f(v[0])+' on '+day(rows[0][0],1)+' to '+f(v[v.length-1])+' on '+day(rows[rows.length-1][0],1)+'. Highest '+f(Math.max(...v))+'.'+(v2?' '+o.name2+': from '+f(v2[0])+' to '+f(v2[v2.length-1])+', highest '+f(Math.max(...v2))+'.':'')); };
    const hours=()=>{ const box=$('[data-hours]'), W=box.clientWidth, H=box.clientHeight, n=D.hours.length-1, B=20, slot=W/24, bw=Math.min(24,slot-2), top=Math.max(...D.hours,1)*1.05; if(!W) return; box.textContent=''; const s=el('svg',{viewBox:'0 0 '+W+' '+H,'aria-hidden':'true'},box), hh=i=>i===0?'12 am':i<12?i+' am':i===12?'12 pm':i-12+' pm';
      el('line',{x1:0,x2:W,y1:H-B+.5,y2:H-B+.5,stroke:'#DCE4F0'},s);
      for(let i=0;i<24;i++){ const x=i*slot+(slot-bw)/2, v=D.hours[i]; if(v===undefined){ el('rect',{x,y:H-B-5,width:bw,height:3,rx:1.5,fill:'#E4EBF6'},s); } else { const h=Math.max(3,(H-B-4)*v/top), c=Math.min(4,bw/2,h); const q=el('path',{d:'M'+x+','+(H-B)+'v'+-(h-c)+'q0,'+-c+' '+c+','+-c+'h'+(bw-2*c)+'q'+c+',0 '+c+','+c+'v'+(h-c)+'z',fill:i===n?'#2F6BE8':'#9DBDF8',class:first&&!calm?'gr':''},s); q.style.animationDelay=i*28+'ms'; const t=el('rect',{x:i*slot,y:0,width:slot,height:H-B,fill:'transparent'},s), on=()=>{ const b=q.getBoundingClientRect(); say(b.left+b.width/2,b.top,f(v),hh(i)+(i===n?', so far':'')); }; t.onpointerenter=on; t.onpointerdown=on; t.onpointerleave=hush; } }
      [0,6,12,18].forEach(i=>{ const t=el('text',{x:i*slot+(slot-bw)/2,y:H-3,fill:'#5A606B'},s); t.textContent=hh(i); }); $('[data-today]').textContent=f(D.hours.reduce((a,b)=>a+b,0)); box.setAttribute('aria-label','AI visits per hour today: '+D.hours.map((v,i)=>hh(i)+' '+f(v)).join(', ')); };
    const delta=(a,b)=>{ if(!b) return null; const p=(a-b)/b*100; return [(p>=0?'▲ ':'▼ ')+Math.abs(p).toFixed(0)+'%',p>=0]; }, pill=(e,x,t)=>{ if(!x){ e.textContent=''; e.className=''; return; } e.className='up'+(x[1]?'':' dn'); e.textContent=x[0]+(t||''); };
    const mile=()=>{ const g=[100,500,1e3,5e3,1e4,5e4,1e5,25e4,5e5,1e6,2e6,5e6,1e7,25e6,5e7,1e8].find(x=>x>D.total)||1e9, word=g>=1e6?g/1e6+' million':f(g), p=D.total/g*100, pace=sum(last(7))/Math.min(7,D.days.length||1), left=Math.ceil((g-D.total)/pace); $('[data-mt]').textContent='Road to '+word; $('[data-mp]').textContent=p.toFixed(1)+'%'; $('[data-mb]').style.width=p+'%'; const k=$('[data-mk]'); k.textContent=''; [0,.5,1].forEach(q=>{ const s=document.createElement('span'); s.textContent=short(g*q); k.append(s); }); $('[data-me]').textContent=D.days.length<7?f(g-D.total)+' to go.':f(g-D.total)+' to go. About '+left+(left===1?' day':' days')+' at this week’s pace.'; };
    const charts=()=>{ line($('[data-chart]'),last(R),x=>x[1]+x[2]+x[3]+x[4],{axis:1,c:'#fff',bg:'#2459D0',name:'AI visits per day',val2:x=>x[5],c2:'#8FF3E4',name2:'Human visits per day'}); $$('[data-src]').forEach(w=>{ const i=KEYS.indexOf(w.dataset.src)+1; line(w.querySelector('[data-spark]'),last(R),x=>x[i],{c:getComputedStyle(w).getPropertyValue('--c').trim(),bg:'#fff',name:w.querySelector('h3').textContent+' per day'}); }); hours(); };
    const draw=()=>{ const a=last(R), full=D.days.length>=2*R, b=full?last(R,R):[]; const gr=delta(sum(a),full&&sum(b)); pill($('[data-delta]'),gr&&['AI '+gr[0],gr[1]],' on the '+R+' days before');
      const hu=a.length>0&&a.every(x=>Number.isFinite(x[5])); $('[data-aa]').textContent='avg '+f(sum(a)/a.length); $('[data-hl]').hidden=!hu; $('[data-ha]').textContent=hu?'avg '+f(sum(a,5)/a.length):'';
      $$('[data-src]').forEach(w=>{ const i=KEYS.indexOf(w.dataset.src)+1; w.querySelector('[data-v]').textContent=f(sum(a,i)); pill(w.querySelector('[data-d]'),delta(sum(a,i),full&&sum(b,i))); });
      $$('[data-rl]').forEach(e=>e.textContent='Last '+R+' days'); const bs=D.bots[R]||[], ol=$('[data-bots]'); ol.textContent=''; bs.slice(0,6).forEach(([n,v,c])=>{ const li=document.createElement('li'), s=document.createElement('span'), bb=document.createElement('b'), em=document.createElement('em'), i=document.createElement('i'); bb.textContent=n; s.append(bb,' '+v); em.textContent=f(c); i.style.width=c/bs[0][2]*100+'%'; li.append(s,em,i); ol.append(li); });
      const c=D.checks[R]; $('[data-ck]').textContent=f(Object.values(c).reduce((x,y)=>x+y,0)); for(const k in c){ $('[data-vd='+k+']').textContent=f(c[k]); $('[data-vb='+k+']').style.flexGrow=c[k]; }
      const tb=$('[data-tb]'); tb.textContent=''; [...a].reverse().forEach(x=>{ const tr=document.createElement('tr'); [day(x[0],1),...x.slice(1,5).map(f),f(sum([x])),Number.isFinite(x[5])?f(x[5]):'Not counted'].forEach(t=>{ const td=document.createElement('td'); td.textContent=t; tr.append(td); }); tb.append(tr); });
      mile(); charts(); };
    $$('[data-r]').forEach(b=>b.addEventListener('click',()=>{ R=+b.dataset.r; $$('[data-r]').forEach(x=>x.setAttribute('aria-pressed',x===b)); draw(); }));
    const since=()=>{ const n=D.total-start, e=$('[data-since]'); e.hidden=n<1; e.textContent='+'+f(n)+' since you opened this page'; };
    const ok=j=>j&&Number.isFinite(j.total)&&Array.isArray(j.days)&&j.days.length&&j.days.every(x=>x.length===5||x.length===6)&&Array.isArray(j.hours)&&j.hours.length&&j.bots&&j.checks&&j.checks[7]&&j.checks[30];
    const load=async()=>{ if(!/^http/.test(location.protocol)) return; try{ const x=await fetch(r.dataset.live,{headers:{accept:'application/json'}}); if(!x.ok) return; const j=await x.json(); if(!ok(j)) return; if(sample){ sample=false; start=j.total; $('[data-sample]').style.display='none'; } D=j; roll(D.total); draw(); since(); }catch(e){} };
    roll(D.total); draw(); setTimeout(()=>{ first=false; },1900); if(r.dataset.live) load();
    let w=r.clientWidth; new ResizeObserver(()=>{ if(Math.abs(r.clientWidth-w)>1){ w=r.clientWidth; charts(); } }).observe(r); addEventListener('scroll',hush,{passive:true});
    const id=setInterval(()=>{ if(!r.isConnected) return clearInterval(id); if(document.hidden||!sample||calm) return; const n=1+Math.floor(Math.random()*3); D.total+=n; D.hours[D.hours.length-1]+=n; roll(D.total); since(); mile(); if(tip.hidden) hours(); },3200);
    if(r.dataset.live) setInterval(()=>{ if(r.isConnected&&!document.hidden&&!sample) load(); },20000);
  }
  document.querySelectorAll('.st8').forEach(aiStats);
  // category sponsor follows the type filter
  (()=>{ const wall=document.querySelector('.w2'), c=document.querySelector('[data-cs]'); if(!wall||!c) return; const set=()=>{ c.className='cs8 '+((wall.className.match(/on-\\w+/)||['on-all'])[0]); }; set(); new MutationObserver(set).observe(wall,{attributes:true,attributeFilter:['class']}); })();
})();
`;
