const $=(s,r)=>r.querySelector(s), $$=(s,r)=>[...r.querySelectorAll(s)], tg=(e,c,on)=>e&&e.classList.toggle(c,on);
function init(r,q0){
  const press=(g,b)=>g.forEach(x=>x.setAttribute('aria-pressed',x===b));
  // copy buttons
  $$('[data-copy]',r).forEach(b=>b.addEventListener('click',async()=>{
    const code=$('code',b.parentElement);
    const t=b.dataset.copy||(code&&code.textContent)||'', s=$('span',b); if(!s) return;
    const was=b.dataset.w||(b.dataset.w=s.textContent); let ok=false;
    try{ await navigator.clipboard.writeText(t); ok=true; }catch(e){ const a=document.createElement('textarea'); a.value=t; a.style.cssText='position:fixed;opacity:0'; document.body.appendChild(a); a.select(); try{ ok=document.execCommand('copy'); }catch(e2){} a.remove(); b.focus(); }
    s.textContent=ok?'Copied':'Select and copy'; tg(b,'done',ok); setTimeout(()=>{ s.textContent=was; tg(b,'done',false); },1800);
  }));
  // tabs
  $$('[data-tabs]',r).forEach(w=>{ const bs=$$('[data-tab]',w); bs.forEach(b=>b.addEventListener('click',()=>{ press(bs,b); $$('[data-pane]',w).forEach(p=>tg(p,'hide',p.dataset.pane!==b.dataset.tab)); })); });
  // use case: filter and pages
  const ug=$('.ug',r);
  if(ug){ const PER=27, tiles=$$('.tt',ug), fs=$$('[data-f]',r), ps=$$('.pgn [data-p]',r); let f='all', p=1;
    const draw=()=>{ const m=tiles.filter(t=>f==='all'||t.dataset.ty===f), far=p>3, on=far?[]:m.slice((p-1)*PER,p*PER), last=f==='all'?40:Math.ceil(m.length/PER);
      tiles.forEach(t=>{ tg(t,'hide',!on.includes(t)); tg(t,'t3',p===1&&on.indexOf(t)>-1&&on.indexOf(t)<3); }); tg($('[data-far]',r),'hide',!far);
      const cnt=$('[data-cnt]',r); if(cnt){ const fb=fs.find(b=>b.dataset.f===f); cnt.textContent=f==='all'?((p-1)*PER+1).toLocaleString('en-AU')+' to '+Math.min(p*PER,1064).toLocaleString('en-AU')+' of 1,064 tools':on.length+' shown in '+(fb?fb.textContent.trim():f); }
      ps.forEach(b=>{ const n=+b.dataset.p; if(n===p) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current'); tg(b,'hide',n>last); });
      tg($('.pgn span',r),'hide',last<40); tg($('.pgn',r),'hide',last<2);
      const prev=$('[data-go=prev]',r), next=$('[data-go=next]',r);
      if(prev) prev.disabled=p===1; if(next) next.disabled=p>=last; };
    const go=n=>{ p=n; draw(); const key=$('.key',r); if(key) key.scrollIntoView({block:'center'}); };
    fs.forEach(b=>b.addEventListener('click',()=>{ f=b.dataset.f; p=1; press(fs,b); draw(); }));
    ps.forEach(b=>b.addEventListener('click',()=>go(+b.dataset.p)));
    const prev=$('[data-go=prev]',r), next=$('[data-go=next]',r);
    if(prev) prev.addEventListener('click',()=>go(p===40?3:p-1));
    if(next) next.addEventListener('click',()=>go(p===3?40:p+1)); }
  // scoring: weights and label picker
  const wb=$$('[data-w]',r), wd=$$('[data-d]',r); wb.forEach(b=>b.addEventListener('click',()=>{ $$('.q',r).forEach(x=>x.setAttribute('aria-pressed',x.dataset.w===b.dataset.w)); wd.forEach(d=>tg(d,'hide',d.dataset.d!==b.dataset.w));
    if(b.matches('.wb button')){ const li=b.parentElement, was=$('.wdi',li); $$('.wdi',r).forEach(x=>x.remove()); $$('.wb button',r).forEach(x=>x.setAttribute('aria-expanded',false)); if(!was){ const src=wd.find(d=>d.dataset.d===b.dataset.w); if(!src||!li) return; const c=document.createElement('div'); c.className='wdi'; c.innerHTML=src.innerHTML; li.append(c); b.setAttribute('aria-expanded',true); } } }));
  const t=$('[data-t]',r);
  if(t){ const c=$('[data-c]',r), x=$('[data-x]',r); t.value=88; if(c) c.value=80;
    const draw=()=>{ const v=+t.value, cov=c?+c.value:80, high=!!(x&&x.checked), k=high?'high':cov<60?'limited':v>=85?'strong':v>=70?'good':'caution'; $$('[data-l]',r).forEach(l=>tg(l,'hide',l.dataset.l!==k)); const rv=$('[data-rv]',r), tv=$('[data-tv]',r), cv=$('[data-cv]',r), ring=$('[data-ring]',r), pin=$('[data-pin]',r); if(rv) rv.textContent=v; if(tv) tv.textContent=v; if(cv) cv.textContent=cov+'%'; if(ring) ring.style.setProperty('--v',v); if(pin) pin.style.left=((v-50)*2)+'%'; };
    [t,c,x].filter(Boolean).forEach(e=>e.addEventListener('input',draw)); if(x) x.addEventListener('change',draw); draw(); }
  // submit form
  const fm=$('[data-form]',r);
  if(fm){ const ok=$('[data-ok]',r), el=n=>fm.elements[n], url=v=>{ try{ const u=new URL(v); return /^https?:$/.test(u.protocol)&&u.hostname.includes('.'); }catch(e){ return false; } };
    const rules={ name:v=>v?'':'Add the tool name.', site:v=>!v?'Add the website address.':url(v)?'':'Use a full address, such as https://example.com.', repo:v=>!v||(url(v)&&/^https?:\/\/(www\.)?github\.com\/[^/]+\/[^/]+/.test(v))?'':'Use a repo address, such as https://github.com/name/repo.', cat:v=>v?'':'Choose a category.', email:v=>!v?'Add an email address.':/^\S+@\S+\.\S+$/.test(v)?'':'Check the email address.' };
    const test=n=>{ const field=el(n); if(!field) return true; const m=rules[n](field.value.trim()), d=$('[data-fd='+n+']',fm); if(!d) return !m; tg(d,'bad',!!m); const er=$('.er',d); if(er) er.textContent=m; field.setAttribute('aria-invalid',!!m); return !m; };
    Object.keys(rules).forEach(n=>{ const field=el(n); if(!field) return; field.addEventListener('blur',()=>{ if(field.value) test(n); }); field.addEventListener('input',()=>{ const d=$('[data-fd='+n+']',fm); if(d&&d.classList.contains('bad')) test(n); }); });
    const done=(n,e)=>{ const on=$('[data-on]',r), oe=$('[data-oe]',r); if(on) on.textContent=n; if(oe) oe.textContent=e; tg(fm,'hide',true); tg(ok,'hide',false); };
    fm.addEventListener('submit',async e=>{ e.preventDefault(); const bad=Object.keys(rules).filter(n=>!test(n)); if(bad.length){ const f0=el(bad[0]); if(f0) f0.focus(); return; }
      const name=el('name').value.trim(), email=el('email').value.trim(), site=el('site').value.trim(), repo=el('repo').value.trim(), cat=el('cat').value;
      const kind=cat==='MCP servers'?'mcp_server':cat==='Agents'?'agent':'tool';
      const categories=cat&&cat!=='Other'?[cat.toLowerCase().replace(/\s+/g,'-')]:['saas'];
      try{
        const res=await fetch('/api/trust/listings',{method:'POST',headers:{'content-type':'application/json','accept':'application/json'},body:JSON.stringify({name,description:name+' listing submitted via AIskimo.',url:site,kind,categories,githubUrl:repo||undefined,submittedBy:'human',contactEmail:email})});
        if(!res.ok){ const err=await res.json().catch(()=>({})); const msg=err?.error?.message||'Submission failed. Try again.'; const d=$('[data-fd=name]',fm); tg(d,'bad',true); const er=d&&$('.er',d); if(er) er.textContent=msg; el('name').focus(); return; }
        done(name,email); if(ok) ok.focus();
      }catch(err){ const d=$('[data-fd=name]',fm); tg(d,'bad',true); const er=d&&$('.er',d); if(er) er.textContent='Network error. Try again.'; el('name').focus(); }
    });
    const again=$('[data-again]',r); if(again) again.addEventListener('click',()=>{ fm.reset(); tg(ok,'hide',true); tg(fm,'hide',false); const name=el('name'); if(name) name.focus(); });
    if(q0==='success') done('Botpress','you@example.com'); }
  // search (requires the search chrome; permission hubs reuse .srl without .shd)
  const sl=$('.srl',r), shd=$('.shd',r), inp=shd&&$('input',shd);
  if(sl&&shd&&inp){ const rows=$$('li',sl), fs=$$('[data-f]',r); let f='all';
    const draw=()=>{ const q=inp.value.trim(), w=q.toLowerCase().split(/\s+/).filter(Boolean), hit=rows.filter(x=>w.every(y=>(x.dataset.h||'').includes(y))), none=!hit.length;
      fs.forEach(b=>{ const k=b.dataset.f, n=k==='all'?hit.length:hit.filter(x=>x.dataset.ty===k).length; const em=$('em',b); if(em) em.textContent=n; tg(b,'zero',!n&&k!=='all'); if(k===f&&!n) f='all'; }); const active=fs.find(b=>b.dataset.f===f); if(active) press(fs,active);
      rows.forEach(x=>tg(x,'hide',!hit.includes(x)||(f!=='all'&&x.dataset.ty!==f)));
      rows.forEach(x=>tg(x,'fst',x===rows.find(y=>!y.classList.contains('hide'))));
      const nEl=$('[data-n]',r), wEl=$('[data-w]:not(button)',r), qEl=$('[data-q]',r), q2=$('[data-q2]',r);
      if(nEl) nEl.textContent=hit.length; if(wEl) wEl.textContent=(hit.length===1?'result':'results'); if(qEl) qEl.textContent=q||'everything'; if(q2) q2.textContent=q;
      tg($('[data-res]',r),'hide',none); tg($('[data-empty]',r),'hide',!none); };
    inp.value=q0||''; inp.addEventListener('input',draw); fs.forEach(b=>b.addEventListener('click',()=>{ f=b.dataset.f; draw(); })); draw();
    const form=$('form',shd); if(form) form.addEventListener('submit',e=>{ e.preventDefault(); draw(); }); }
}
init(document.body, new URLSearchParams(location.search).get('q') || '');
