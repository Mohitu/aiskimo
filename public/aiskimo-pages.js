const $=(s,r)=>r.querySelector(s), $$=(s,r)=>[...r.querySelectorAll(s)], tg=(e,c,on)=>e&&e.classList.toggle(c,on);
function init(r,q0){
  const press=(g,b)=>g.forEach(x=>x.setAttribute('aria-pressed',x===b));
  // copy buttons
  $$('[data-copy]',r).forEach(b=>b.addEventListener('click',async()=>{
    const t=b.dataset.copy||$('code',b.parentElement).textContent, s=$('span',b), was=b.dataset.w||(b.dataset.w=s.textContent); let ok=false;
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
      $('[data-cnt]',r).textContent=f==='all'?((p-1)*PER+1).toLocaleString('en-AU')+' to '+Math.min(p*PER,1064).toLocaleString('en-AU')+' of 1,064 tools':on.length+' shown in '+fs.find(b=>b.dataset.f===f).textContent.trim();
      ps.forEach(b=>{ const n=+b.dataset.p; if(n===p) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current'); tg(b,'hide',n>last); });
      tg($('.pgn span',r),'hide',last<40); tg($('.pgn',r),'hide',last<2); $('[data-go=prev]',r).disabled=p===1; $('[data-go=next]',r).disabled=p>=last; };
    const go=n=>{ p=n; draw(); $('.key',r).scrollIntoView({block:'center'}); };
    fs.forEach(b=>b.addEventListener('click',()=>{ f=b.dataset.f; p=1; press(fs,b); draw(); }));
    ps.forEach(b=>b.addEventListener('click',()=>go(+b.dataset.p)));
    $('[data-go=prev]',r).addEventListener('click',()=>go(p===40?3:p-1)); $('[data-go=next]',r).addEventListener('click',()=>go(p===3?40:p+1)); }
  // scoring: weights and label picker
  const wb=$$('[data-w]',r), wd=$$('[data-d]',r); wb.forEach(b=>b.addEventListener('click',()=>{ $$('.q',r).forEach(x=>x.setAttribute('aria-pressed',x.dataset.w===b.dataset.w)); wd.forEach(d=>tg(d,'hide',d.dataset.d!==b.dataset.w));
    if(b.matches('.wb button')){ const li=b.parentElement, was=$('.wdi',li); $$('.wdi',r).forEach(x=>x.remove()); $$('.wb button',r).forEach(x=>x.setAttribute('aria-expanded',false)); if(!was){ const c=document.createElement('div'); c.className='wdi'; c.innerHTML=wd.find(d=>d.dataset.d===b.dataset.w).innerHTML; li.append(c); b.setAttribute('aria-expanded',true); } } }));
  const t=$('[data-t]',r);
  if(t){ const c=$('[data-c]',r), x=$('[data-x]',r); t.value=88; c.value=80;
    const draw=()=>{ const v=+t.value, k=x.checked?'high':+c.value<60?'limited':v>=85?'strong':v>=70?'good':'caution'; $$('[data-l]',r).forEach(l=>tg(l,'hide',l.dataset.l!==k)); $('[data-rv]',r).textContent=v; $('[data-tv]',r).textContent=v; $('[data-cv]',r).textContent=c.value+'%'; $('[data-ring]',r).style.setProperty('--v',v); $('[data-pin]',r).style.left=((v-50)*2)+'%'; };
    [t,c,x].forEach(e=>e.addEventListener('input',draw)); x.addEventListener('change',draw); draw(); }
  // submit form
  const fm=$('[data-form]',r);
  if(fm){ const ok=$('[data-ok]',r), el=n=>fm.elements[n], url=v=>{ try{ const u=new URL(v); return /^https?:$/.test(u.protocol)&&u.hostname.includes('.'); }catch(e){ return false; } };
    const rules={ name:v=>v?'':'Add the tool name.', site:v=>!v?'Add the website address.':url(v)?'':'Use a full address, such as https://example.com.', repo:v=>!v||(url(v)&&/^https?:\/\/(www\.)?github\.com\/[^/]+\/[^/]+/.test(v))?'':'Use a repo address, such as https://github.com/name/repo.', cat:v=>v?'':'Choose a category.', email:v=>!v?'Add an email address.':/^\S+@\S+\.\S+$/.test(v)?'':'Check the email address.' };
    const test=n=>{ const m=rules[n](el(n).value.trim()), d=$('[data-fd='+n+']',fm); tg(d,'bad',!!m); $('.er',d).textContent=m; el(n).setAttribute('aria-invalid',!!m); return !m; };
    Object.keys(rules).forEach(n=>{ el(n).addEventListener('blur',()=>{ if(el(n).value) test(n); }); el(n).addEventListener('input',()=>{ if($('[data-fd='+n+']',fm).classList.contains('bad')) test(n); }); });
    const done=(n,e)=>{ $('[data-on]',r).textContent=n; $('[data-oe]',r).textContent=e; tg(fm,'hide',true); tg(ok,'hide',false); };
    fm.addEventListener('submit',async e=>{ e.preventDefault(); const bad=Object.keys(rules).filter(n=>!test(n)); if(bad.length){ el(bad[0]).focus(); return; }
      const name=el('name').value.trim(), email=el('email').value.trim(), site=el('site').value.trim(), repo=el('repo').value.trim(), cat=el('cat').value;
      const kind=cat==='MCP servers'?'mcp_server':cat==='Agents'?'agent':'tool';
      const categories=cat&&cat!=='Other'?[cat.toLowerCase().replace(/\s+/g,'-')]:['saas'];
      try{
        const res=await fetch('/api/trust/listings',{method:'POST',headers:{'content-type':'application/json','accept':'application/json'},body:JSON.stringify({name,description:name+' listing submitted via AIskimo.',url:site,kind,categories,githubUrl:repo||undefined,submittedBy:'human',contactEmail:email})});
        if(!res.ok){ const err=await res.json().catch(()=>({})); const msg=err?.error?.message||'Submission failed. Try again.'; const d=$('[data-fd=name]',fm); tg(d,'bad',true); $('.er',d).textContent=msg; el('name').focus(); return; }
        done(name,email); ok.focus();
      }catch(err){ const d=$('[data-fd=name]',fm); tg(d,'bad',true); $('.er',d).textContent='Network error. Try again.'; el('name').focus(); }
    });
    $('[data-again]',r).addEventListener('click',()=>{ fm.reset(); tg(ok,'hide',true); tg(fm,'hide',false); el('name').focus(); });
    if(q0==='success') done('Botpress','you@example.com'); }
  // search
  const sl=$('.srl',r);
  if(sl){ const inp=$('.shd input',r), rows=$$('li',sl), fs=$$('[data-f]',r); let f='all';
    const draw=()=>{ const q=inp.value.trim(), w=q.toLowerCase().split(/\s+/).filter(Boolean), hit=rows.filter(x=>w.every(y=>x.dataset.h.includes(y))), none=!hit.length;
      fs.forEach(b=>{ const k=b.dataset.f, n=k==='all'?hit.length:hit.filter(x=>x.dataset.ty===k).length; $('em',b).textContent=n; tg(b,'zero',!n&&k!=='all'); if(k===f&&!n) f='all'; }); press(fs,fs.find(b=>b.dataset.f===f));
      rows.forEach(x=>tg(x,'hide',!hit.includes(x)||(f!=='all'&&x.dataset.ty!==f)));
      rows.forEach(x=>tg(x,'fst',x===rows.find(y=>!y.classList.contains('hide')))); $('[data-n]',r).textContent=hit.length; $('[data-w]:not(button)',r).textContent=(hit.length===1?'result':'results'); $('[data-q]',r).textContent=q||'everything'; $('[data-q2]',r).textContent=q; tg($('[data-res]',r),'hide',none); tg($('[data-empty]',r),'hide',!none); };
    inp.value=q0||''; inp.addEventListener('input',draw); fs.forEach(b=>b.addEventListener('click',()=>{ f=b.dataset.f; draw(); })); draw(); $('.shd form',r).addEventListener('submit',e=>{ e.preventDefault(); draw(); }); }
}
init(document.body,new URLSearchParams(location.search).get('q')||(document.querySelector('.srl')?'memory':''));
