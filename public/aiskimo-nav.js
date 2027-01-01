// every search box opens the results page
document.querySelectorAll('form[role=search],.hs').forEach(f=>{ const i=f.querySelector('input'), go=()=>{ if(i.value.trim()) location.href='search.html?q='+encodeURIComponent(i.value.trim()); };
  if(f.closest('.shd')) return; f.addEventListener('submit',e=>{ e.preventDefault(); go(); }); if(f.matches('.hs')) i.addEventListener('keydown',e=>{ if(e.key==='Enter') go(); }); });
