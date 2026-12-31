/**
 * Design system from Claude Design components-single-file.html (export colours,
 * score badges, status chips, findings, coverage bar, evidence map, type tags).
 * Apple polish only: Geist fonts, frosted sticky header/search, 14-20px radii,
 * soft shadows, sheet modal, no underlines except body-copy hover, centered hero.
 */
export const DESIGN_CSS = `/* Export design system (components-single-file.html) + Apple polish: Geist, frost, radius, shadows, sheet */
@font-face{font-family:Geist;font-style:normal;font-weight:400;font-display:swap;src:url("/fonts/geist-400.woff2") format("woff2")}
@font-face{font-family:Geist;font-style:normal;font-weight:500;font-display:swap;src:url("/fonts/geist-500.woff2") format("woff2")}
@font-face{font-family:Geist;font-style:normal;font-weight:600;font-display:swap;src:url("/fonts/geist-600.woff2") format("woff2")}
@font-face{font-family:Geist;font-style:normal;font-weight:700;font-display:swap;src:url("/fonts/geist-700.woff2") format("woff2")}
@font-face{font-family:"Geist Mono";font-style:normal;font-weight:400;font-display:swap;src:url("/fonts/geist-mono-400.woff2") format("woff2")}
@font-face{font-family:"Geist Mono";font-style:normal;font-weight:500;font-display:swap;src:url("/fonts/geist-mono-500.woff2") format("woff2")}
@font-face{font-family:"Geist Mono";font-style:normal;font-weight:600;font-display:swap;src:url("/fonts/geist-mono-600.woff2") format("woff2")}
@font-face{font-family:"Geist Mono";font-style:normal;font-weight:700;font-display:swap;src:url("/fonts/geist-mono-700.woff2") format("woff2")}
[hidden]{display:none!important}


body{margin:0;background:#F4F7FA;font-family:Geist,ui-sans-serif,system-ui,sans-serif;font-weight:400;color:#10151C;-webkit-font-smoothing:antialiased;font-variant-numeric:tabular-nums}
a{color:#1E4FC0}a:hover{color:#16398C}
.pg{font-family:inherit;color:#10151C;background:#F4F7FA;font-size:17px;line-height:1.47;font-weight:400;position:relative;overflow-x:clip}
.pg *{box-sizing:border-box}.pg button{font-family:inherit}
.pg p,.pg h1,.pg h2,.pg h3,.pg ul,.pg dl,.pg dd{margin:0;padding:0}.pg ul{list-style:none}
.pg :focus-visible{outline:3px solid #2F6BE8;outline-offset:2px}
.wrap{max-width:1440px;margin:0 auto;padding:0 48px}

/* No underlines on chrome/tiles/tags; body-copy links underline on hover only */
.pg a,.pg a:hover,.pg a:focus-visible,.pg a:visited{text-decoration:none}
.pg .prose a:hover,.pg .lead a:hover,.pg .mf a:hover,.pg .foot .fl4 a:hover,.pg .lk:hover{text-decoration:underline}
a.tile,a.tile:hover,a.tile:focus-visible,a.tile:visited,a.b,a.b:hover,a.b:focus-visible,a.b:visited{text-decoration:none!important;color:inherit}
a.tile *,a.b *{text-decoration:none!important}
.tile .ds,.slab b,.nums dd,.rk,.b b{text-decoration:none!important}
.mono{font-family:"Geist Mono",ui-monospace,monospace}
.plat{--d:#12265C;--m:#CFDBFA;--p:#E9EFFD;--t:#12265C;--f:#fff;--ch:rgba(0,0,0,.2)}
.code{--d:#2F6BE8;--m:#CFE0FF;--p:#EBF2FF;--t:#1746A8;--f:#fff;--ch:rgba(0,0,0,.2)}
.agent{--d:#6A4FEA;--m:#DFD8FF;--p:#F1EEFF;--t:#4128B0;--f:#fff;--ch:rgba(0,0,0,.2)}
.mcp{--d:#087F8C;--m:#BDEEF0;--p:#E3F8F9;--t:#075A64;--f:#fff;--ch:rgba(0,0,0,.2)}
.sec{--d:#D42F6B;--m:#FFD3E1;--p:#FFEDF3;--t:#94133F;--f:#fff;--ch:rgba(0,0,0,.2)}
.media{--d:#5CC9F8;--m:#CDEFFF;--p:#E8F7FF;--t:#0B4F73;--f:#0B1F47;--ch:rgba(255,255,255,.55)}
.data{--d:#4ADBB8;--m:#C9F6E9;--p:#E6FBF5;--t:#07594A;--f:#0B1F47;--ch:rgba(255,255,255,.55)}
.prod{--d:#9DB4FF;--m:#E0E7FF;--p:#F0F3FF;--t:#2C3F96;--f:#0B1F47;--ch:rgba(255,255,255,.55)}
/* header */
.hdr{position:sticky;top:0;z-index:20;background:rgba(255,255,255,.72);-webkit-backdrop-filter:saturate(180%) blur(20px);backdrop-filter:saturate(180%) blur(20px);border-bottom:1px solid rgba(0,0,0,.06)}
.hdr .wrap{display:flex;align-items:center;gap:24px;height:72px}
.logo{display:flex;align-items:center;gap:10px;text-decoration:none;color:#111922;font-weight:600;font-size:23px;letter-spacing:-.042em}
.logo:hover{color:#111922}.logo img{width:42px;height:34px;object-fit:contain}
.hs{display:flex;align-items:center;gap:8px;flex:0 1 300px;height:40px;padding:0 14px;border:1px solid rgba(0,0,0,.06);border-radius:999px;background:rgba(255,255,255,.72);-webkit-backdrop-filter:saturate(180%) blur(16px);backdrop-filter:saturate(180%) blur(16px);color:#5C6875;box-shadow:0 1px 2px rgba(0,0,0,.04)}
.hs input{border:0;background:none;font:inherit;font-size:14px;color:#10151C;width:100%;min-width:0;outline:none}
.hs:focus-within,.sb:focus-within{outline:3px solid #2F6BE8;outline-offset:1px}
input::placeholder,textarea::placeholder{color:#5C6875;opacity:1}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 18px;border-radius:12px;border:1px solid #D7E1EE;background:#fff;color:#10151C;font-size:14.5px;font-weight:600;text-decoration:none;cursor:pointer;white-space:nowrap}
.btn:hover{border-color:#8FA6C4;color:#10151C}.btn.k{background:#10151C;border-color:#10151C;color:#fff}.btn.k:hover{background:#22303D;color:#fff}
.btn.bl{background:#2F6BE8;border-color:#2F6BE8;color:#fff}.btn.bl:hover{background:#1E4FC0;color:#fff}
.act{margin-left:auto;display:flex;gap:10px}
/* bricks */
.b{display:inline-flex;align-items:center;gap:9px;flex:1 1 auto;min-width:0;height:44px;padding:0 12px;border:0;border-radius:12px;font-size:14px;font-weight:500;letter-spacing:-.01em;cursor:pointer;white-space:nowrap;text-align:left;text-decoration:none;transition:filter .15s,transform .15s,opacity .2s,box-shadow .2s}
.b span{min-width:0;overflow:hidden;text-overflow:ellipsis}.b i{width:8px;height:8px;border-radius:2px;flex:none;background:currentColor;opacity:.75}
.b b{margin-left:auto;padding-left:6px;flex:none;font:600 13px "Geist Mono",ui-monospace,monospace;font-variant-numeric:tabular-nums}
.b.hi{background:var(--d);color:var(--f)}.b.md{background:var(--m);color:var(--t)}.b.lo{background:var(--p);color:var(--t)}
.b:hover{filter:brightness(.93);transform:translateY(-2px)}
@keyframes lay{from{opacity:0;transform:translateY(-22px)}}
.hero .b{animation:lay .42s cubic-bezier(.2,.8,.3,1) backwards}
/* hero */
.hero{padding-top:6px;position:relative;z-index:2}.pg .sb input:focus-visible,.pg .hs input:focus-visible{outline:0}
.hero{overflow-x:clip;width:100%}
.stack{display:grid;width:100%;max-width:1440px;margin:0 auto;padding:0 24px;box-sizing:border-box;min-width:0}
.wall,.copy{grid-area:1/1}
.wall{display:flex;flex-direction:column;gap:6px;width:100%;min-width:0;overflow:hidden}
.cr{display:flex;gap:6px;height:44px;width:100%;min-width:0}
.cr.full>.b{flex:1 1 0;min-width:0}
.fl{flex:1 1 0;min-width:0;display:flex;flex-wrap:nowrap;gap:6px;height:44px;overflow:hidden}
.fl>.b{flex:1 1 0;min-width:0}
.gp{flex:1 1 0;min-width:0}
.gp.g-sm{flex-grow:.52}.gp.g-md{flex-grow:.89}.gp.g-lg{flex-grow:.98}.gp.g-xl{flex-grow:1}
.copy{justify-self:center;align-self:start;width:min(720px,100%);max-width:100%;padding:126px 12px 0;text-align:center;display:flex;flex-direction:column;align-items:center;pointer-events:none;position:relative;z-index:2;box-sizing:border-box;min-width:0}
.copy>*{pointer-events:auto;max-width:100%}
.eye{font:500 12px/16px "Geist Mono",ui-monospace,monospace;letter-spacing:.07em;color:#1E4FC0}
.pg h1{font-size:clamp(40px,4.2vw,56px);line-height:1.08;font-weight:700;letter-spacing:-.03em;color:#111922;margin-top:20px;text-wrap:balance;max-width:100%;overflow-wrap:anywhere}
.sub{font-size:18px;line-height:28px;color:#4A5764;max-width:660px;margin-top:20px!important;text-wrap:pretty}
.sf{position:relative;width:100%;margin-top:28px}
.sb{display:flex;align-items:center;gap:12px;height:64px;padding:0 10px 0 22px;background:rgba(255,255,255,.92);border:1px solid rgba(0,0,0,.06);border-radius:18px;box-shadow:0 1px 2px rgba(16,38,72,.04),0 8px 24px rgba(16,38,72,.08);color:#5C6875;-webkit-backdrop-filter:saturate(180%) blur(16px);backdrop-filter:saturate(180%) blur(16px)}
.sb input{flex:1;min-width:0;border:0;outline:0;background:none;font:inherit;font-size:18px;color:#10151C}
.sb .btn{min-height:52px;padding:0 26px;font-size:16px}
.res{position:absolute;left:0;right:0;top:80px;background:#fff;border:1px solid #D7E1EE;border-radius:16px;box-shadow:0 24px 48px -18px rgba(16,38,72,.34);padding:8px;z-index:5;text-align:left}
.res button{display:flex;width:100%;align-items:center;gap:12px;min-height:44px;padding:0 14px;border:0;background:none;border-radius:9px;font-size:15px;cursor:pointer;color:#10151C}
.res button:hover{background:#F1F5FA}.res i{width:10px;height:10px;border-radius:3px;background:var(--d)}.res b{margin-left:auto;font:500 14px "Geist Mono",ui-monospace,monospace}
.res p{padding:12px 14px!important;color:#4A5764}
.use{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:18px}
.use a,.use button{display:inline-flex;align-items:center;min-height:40px;padding:0 15px;border:1px solid #D7E1EE;border-radius:99px;background:#fff;color:#22303D;font-size:14px;font-weight:500;text-decoration:none;cursor:pointer}
.use a:hover,.use button:hover{border-color:#2F6BE8;color:#1E4FC0}.use .more{display:none}
/* section head */
.band{padding-top:80px}
.sh{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;flex-wrap:wrap;margin-bottom:24px}
.pg h2{font-size:40px;line-height:44px;font-weight:600;letter-spacing:-.042em;color:#111922}
.sh p{font-size:16px;color:#4A5764;margin-top:8px}
.lk{display:inline-flex;align-items:center;gap:8px;min-height:44px;font-weight:600;font-size:15px;color:#1E4FC0;text-decoration:none}.lk:hover{text-decoration:underline}
/* tiles */
.mos{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));grid-auto-rows:minmax(62px,auto);gap:8px}
.mos.list{grid-template-columns:repeat(auto-fill,minmax(260px,1fr));grid-auto-rows:auto;align-items:stretch}
.mos.list .tile{grid-area:auto!important;min-width:0;width:100%;min-height:160px}
.mos.list .tile.sm{min-height:140px}.mos.list .tile.me{min-height:200px}

.tile{position:relative;overflow:hidden;border-radius:18px;padding:20px;display:flex;flex-direction:column;min-width:0;transition:transform .2s ease,box-shadow .2s ease}
.tile:hover,.tile:focus-visible{transform:translateY(-1px);box-shadow:0 8px 24px rgba(16,38,72,.12)}
.tile .top{display:flex;justify-content:space-between;gap:14px;align-items:flex-start}
.hd{min-width:0}.rk{font:500 13px/18px "Geist Mono",ui-monospace,monospace;opacity:.9}
.pg h3,.tile h3{font-weight:600;letter-spacing:-.02em;overflow-wrap:anywhere;color:inherit}
.open{all:unset;cursor:pointer}.open::after{content:"";position:absolute;inset:0;border-radius:14px}
.pg .open:focus-visible{outline:0}.open:focus-visible::after{outline:3px solid #2F6BE8;outline-offset:-4px}
.slab{flex:none;display:flex;flex-direction:column;background:var(--d);color:var(--f);margin:-20px -20px 0 0;border-bottom-left-radius:14px}
.slab>span{font:500 11px/14px "Geist Mono",ui-monospace,monospace;letter-spacing:.05em;text-transform:uppercase}
.slab b{font-weight:600;letter-spacing:-.05em}
.ds{color:#3A4653}
.nums{display:flex;gap:22px}.nums dt{font:500 11.5px/16px "Geist Mono",ui-monospace,monospace;color:#4A5764}.nums dd{font-size:17px;line-height:22px;font-weight:600;letter-spacing:-.02em;white-space:nowrap}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chip{display:inline-flex;align-items:center;height:26px;padding:0 10px;border-radius:99px;font-size:12.5px;font-weight:500;background:#EDF1F6;color:#22303D;white-space:nowrap}
.st{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px 0 8px;border-radius:9px;font-size:13px;font-weight:600;white-space:nowrap;border:1.5px solid transparent}
.st.strong{background:#1E4FC0;color:#fff}.st.good{background:#D8E6FF;color:#16398C}.st.caution{background:#F5B544;color:#2A1B00}.st.limited{background:#fff;color:#22303D;border:1.5px dashed #5C6875}.st.high{background:#8E1230;color:#fff}
.cov{flex:1;min-width:0;max-width:340px}.covh{display:flex;justify-content:space-between;gap:10px;font:500 11.5px/16px "Geist Mono",ui-monospace,monospace;color:#4A5764}.covh b{font-weight:500;color:#10151C}
.bar{position:relative;height:10px;margin-top:7px;border-radius:3px;background:repeating-linear-gradient(135deg,#fff 0 3px,#B9C6D6 3px 4.5px);box-shadow:inset 0 0 0 1px #8A9BB0}
.bar i{position:absolute;inset:0 auto 0 0;background:#2F6BE8;border-radius:3px 0 0 3px}.bar u{position:absolute;left:60%;top:-4px;bottom:-4px;width:2px;background:#10151C}
.map{display:grid;grid-template-columns:repeat(20,minmax(0,1fr));grid-template-rows:repeat(10,minmax(0,1fr));gap:3px;width:100%;aspect-ratio:2.5/1}
.c{border-radius:8px;overflow:hidden;padding:4px 7px;min-width:0;min-height:0;font-size:12px;line-height:15px;font-weight:600;display:flex;gap:5px;align-items:flex-start}
.c em{font-style:normal;white-space:nowrap}
.c.web{align-items:center;padding-top:0;padding-bottom:0}
.pass.c,.c.pass{background:#2F6BE8;color:#fff}.warn.c,.c.warn{background:#F5B544;color:#2A1B00}.fail.c,.c.fail{background:#8E1230;color:#fff}
.unknown.c,.c.unknown{background:repeating-linear-gradient(135deg,#fff 0 5px,#E3EAF2 5px 7px);color:#3A4653;box-shadow:inset 0 0 0 1px #A9B8CA}
.pass.c::before,.c.pass::before{content:"\u2713"}.warn.c::before,.c.warn::before{content:"!"}.fail.c::before,.c.fail::before{content:"\u00d7"}.unknown.c::before,.c.unknown::before{content:"?"}
.vuln{grid-area:1/1/6/6}.auth{grid-area:1/6/5/11}.perm{grid-area:5/6/9/11}.tls{grid-area:6/1/8/6}.maint{grid-area:8/1/10/6}.web{grid-area:10/1/11/6}.dep{grid-area:9/6/11/11}.pub{grid-area:1/11/5/16}.data.c{grid-area:5/11/9/16}.own{grid-area:9/11/11/16}.priv{grid-area:1/16/4/21}.train{grid-area:4/16/8/21}.disc{grid-area:8/16/11/21}
.mk{font:500 11.5px/16px "Geist Mono",ui-monospace,monospace;color:#4A5764;margin-top:8px!important}
.fs-l{display:flex;flex-direction:column;gap:10px}
.f{display:grid;grid-template-columns:auto minmax(0,1fr);gap:10px;align-items:start}.f div{display:flex;flex-direction:column;font-size:14px;line-height:19px}.f div>span{color:#4A5764}
.fs{display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 7px;border-radius:5px;font:500 11.5px/1 "Geist Mono",ui-monospace,monospace}
.fs.pass{background:#2F6BE8;color:#fff}.fs.warn{background:#F5B544;color:#2A1B00}.fs.fail{background:#8E1230;color:#fff}.fs.unknown{background:#fff;color:#3A4653;box-shadow:inset 0 0 0 1px #5C6875}
.fs.pass::before{content:"\u2713"}.fs.warn::before{content:"!"}.fs.fail::before{content:"\u00d7"}.fs.unknown::before{content:"?"}
.ft{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px}
.rep{position:relative;z-index:1;display:inline-flex;align-items:center;gap:6px;min-height:28px;font-size:14px;font-weight:600;text-decoration:none;margin-left:auto}.rep:hover{text-decoration:underline}
.lg{background:#fff;box-shadow:inset 0 0 0 1px #D7E1EE;gap:16px}.lg .ft{margin-top:auto}
.lg h3{font-size:30px;line-height:34px}.lg .slab{padding:14px 18px 12px}.lg .slab b{font-size:52px;line-height:50px}.lg .row{display:flex;gap:28px;align-items:flex-start}
.lg.xl{padding:28px;gap:20px}.lg.xl h3{font-size:46px;line-height:50px;letter-spacing:-.045em}.lg.xl .ds{font-size:18px;line-height:26px}.lg.xl .slab{margin:-28px -28px 0 0;padding:20px 28px 18px}.lg.xl .slab b{font-size:92px;line-height:84px}
.me{background:var(--m);gap:10px}.me h3{font-size:23px;line-height:27px}.me .slab{padding:10px 14px 8px}.me .slab b{font-size:34px;line-height:34px}.me .ds,.me .nums dt{color:#22303D}.me .btm{margin-top:auto;display:flex;flex-direction:column;gap:12px}.me .chip{background:rgba(255,255,255,.72)}
.sm{background:var(--d);color:var(--f);padding:16px;justify-content:space-between;gap:10px}.sm h3{font-size:18px;line-height:21px}.sm .slab{margin:0;background:none;text-align:right}.sm .slab b{font-size:28px;line-height:28px}.sm .chip{background:var(--ch);color:var(--f)}
/* lower wall */
.key{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px}
.key button{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;border-radius:12px;border:1px solid #D7E1EE;background:#fff;font-size:14px;font-weight:500;color:#22303D;cursor:pointer}
.key button:hover{border-color:#8FA6C4}.key button[aria-pressed="true"]{background:#10151C;border-color:#10151C;color:#fff}
.key i{width:12px;height:12px;border-radius:3px;background:var(--d,#fff)}
.w2{display:flex;flex-wrap:wrap;gap:6px}
@@F
.w2.in .b{animation:lay .42s cubic-bezier(.2,.8,.3,1) backwards}.w2.in .b:nth-child(n+1){animation-delay:0ms}.w2.in .b:nth-child(n+4){animation-delay:50ms}.w2.in .b:nth-child(n+7){animation-delay:100ms}.w2.in .b:nth-child(n+10){animation-delay:150ms}.w2.in .b:nth-child(n+13){animation-delay:200ms}.w2.in .b:nth-child(n+16){animation-delay:250ms}.w2.in .b:nth-child(n+19){animation-delay:300ms}.w2.in .b:nth-child(n+22){animation-delay:350ms}.w2.in .b:nth-child(n+25){animation-delay:400ms}.w2.in .b:nth-child(n+28){animation-delay:450ms}.w2.in .b:nth-child(n+31){animation-delay:500ms}.w2.in .b:nth-child(n+34){animation-delay:550ms}.w2.in .b:nth-child(n+37){animation-delay:600ms}.w2.in .b:nth-child(n+40){animation-delay:650ms}.w2.in .b:nth-child(n+43){animation-delay:700ms}.w2.in .b:nth-child(n+46){animation-delay:750ms}.w2.in .b:nth-child(n+49){animation-delay:800ms}.w2.in .b:nth-child(n+52){animation-delay:850ms}.w2.in .b:nth-child(n+55){animation-delay:900ms}.w2.in .b:nth-child(n+58){animation-delay:950ms}.w2.in .b:nth-child(n+61){animation-delay:1000ms}.w2.in .b:nth-child(n+64){animation-delay:1050ms}.w2.in .b:nth-child(n+67){animation-delay:1100ms}.w2.in .b:nth-child(n+70){animation-delay:1150ms}.w2.in .b:nth-child(n+73){animation-delay:1200ms}.w2.in .b:nth-child(n+76){animation-delay:1250ms}
.more2{display:flex;justify-content:center;margin-top:24px}
/* contact */
.ct{margin-top:88px;background:#2F6BE8;border-radius:22px;padding:56px;display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:56px;color:#fff}
.ct h2{color:#fff}.ct .lead{font-size:17px;line-height:27px;color:#fff;margin-top:18px}.ct a{color:#fff}.ct :focus-visible{outline-color:#10151C}
.frm{background:#fff;color:#10151C;border-radius:16px;padding:28px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.frm label{display:flex;flex-direction:column;gap:6px;font-size:14px;font-weight:600;color:#22303D}.wd{grid-column:1/-1}
.frm input:not([type=checkbox]),.frm textarea{font:inherit;font-weight:400;font-size:16px;color:#10151C;border:1px solid #8A9BB0;border-radius:12px;padding:11px 14px;min-height:48px;width:100%;background:#fff}
.frm textarea{min-height:104px;resize:vertical}
.frm .ck{flex-direction:row;gap:12px;font-weight:400;line-height:21px;align-items:flex-start}.ck input{width:22px;height:22px;flex:none;margin:0;accent-color:#2F6BE8}
.fb{display:flex;align-items:center;gap:16px;flex-wrap:wrap}.fb p{flex:1 1 220px;font-size:14px;color:#4A5764}
.cl1{display:flex;flex-direction:column;justify-content:space-between;gap:20px}.em{font-size:22px;font-weight:600;letter-spacing:-.02em;text-underline-offset:5px;text-decoration-thickness:1px}
/* footer */
.foot{margin-top:72px;border-top:1px solid #D7E1EE;background:#fff}
.foot .wrap{padding-top:40px;padding-bottom:40px;display:grid;grid-template-columns:minmax(0,4fr) minmax(0,8fr);gap:48px}
.foot p{font-size:14px;color:#4A5764;margin-top:12px;max-width:340px}
.fl4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:24px}.fl4 a{display:flex;align-items:center;min-height:36px;color:#22303D;text-decoration:none;font-size:14.5px}.fl4 a:hover{color:#1E4FC0;text-decoration:underline}
/* modal */
.ov{position:fixed;inset:0;z-index:50;background:rgba(14,27,61,.46);-webkit-backdrop-filter:saturate(180%) blur(12px);backdrop-filter:saturate(180%) blur(12px);display:flex;align-items:center;justify-content:center;padding:24px;animation:fade .2s ease;font-family:Geist,ui-sans-serif,system-ui,sans-serif;color:#10151C;-webkit-font-smoothing:antialiased}
@keyframes fade{from{opacity:0}}@keyframes up{from{opacity:0;transform:translateY(24px)}}
.md0{width:min(940px,100%);max-height:min(92vh,860px);overflow:auto;background:#fff;border-radius:20px;animation:up .2s ease;display:flex;flex-direction:column;outline:none;box-shadow:0 8px 40px rgba(16,38,72,.18);font-family:inherit;color:inherit;position:relative}
.mh{display:flex;gap:20px;align-items:stretch;border-bottom:1px solid #E4EAF2}
.mh .slab{margin:0;padding:22px 26px;border-radius:0;justify-content:center;min-width:142px}.mh .slab b{font-size:80px;line-height:74px}
.mt{flex:1;min-width:0;padding:22px 0;display:flex;flex-direction:column;gap:8px;align-items:flex-start}.mt h2{font-size:34px;line-height:38px}.mt p{color:#3A4653}
.cl{width:44px;height:44px;margin:16px 16px 0 0;flex:none;display:grid;place-items:center;border-radius:12px;border:1px solid #D7E1EE;background:#fff;color:#10151C;cursor:pointer}.cl:hover{background:#F1F5FA}
.mb{padding:24px 26px 26px;display:flex;flex-direction:column;gap:22px}
.mb .row{display:flex;gap:36px;align-items:flex-start;flex-wrap:wrap}.mb .nums dd{font-size:22px;line-height:28px}.mb .cov{flex:1 1 260px;max-width:none}
.halves{display:grid;grid-template-columns:1fr 1fr;font:500 12px/16px "Geist Mono",ui-monospace,monospace;color:#4A5764;margin-bottom:8px}
.mb .fs-l{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 28px}
.mf{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;border-top:1px solid #E4EAF2;padding-top:18px}.mf p{font-size:13.5px;color:#4A5764;flex:1 1 300px}
.nt{background:#F4F7FA;border-radius:14px;padding:18px 20px!important}
.lb{display:none}
@media (max-width:1279px){.fl{display:none}.gp{display:none}.wall{gap:6px}.copy{grid-area:auto;order:2;padding:40px 24px 0}.stack{display:flex;flex-direction:column}.wall{order:3;margin-top:32px}.wall .cr:has(.gp){display:none}.lb{display:flex;flex-wrap:wrap;gap:6px}.wall .full{display:none}
.mos{display:flex;flex-wrap:wrap}.lg{flex:1 1 100%}.me{flex:1 1 320px;min-height:210px}.sm{flex:1 1 180px;min-height:120px}}
.md0::before{content:"";display:none;width:36px;height:5px;border-radius:999px;background:#C7C7CC;margin:8px auto 0;flex:none}
@media (max-width:760px){.wrap{padding:0 16px}.hdr .wrap{gap:8px;height:64px}.logo{font-size:19px;gap:7px}.logo img{width:30px;height:25px}.hs{display:none}.act{gap:6px}.act .btn{padding:0 9px;font-size:12.5px}
.copy{padding:28px 10px 0}.pg h1{font-size:43px;line-height:44px;margin-top:14px}.sub{font-size:16px;line-height:25px;margin-top:14px!important}.sf{margin-top:22px}.sb{height:62px;padding:0 7px 0 14px;gap:8px;border-radius:16px}.sb input{font-size:16px;text-overflow:ellipsis}.sb .btn{min-height:48px;padding:0 16px;font-size:15px}
.use a,.use button{min-height:44px}.use .x{display:none}.use.all .x{display:inline-flex}.use .more{display:inline-flex;background:#E9F0FE;border-color:#BFD0E6;color:#16398C}
.w2 .b:nth-child(n+17){display:none}.lb .b:nth-child(n+22){display:none}.p18,.p19,.p21,.p22,.p23{display:none}.me .chip:nth-child(n+2){display:none}.lg:not(.xl) .f:nth-child(n+2){display:none}.key{flex-wrap:nowrap;overflow-x:auto;margin-right:-16px;padding:3px 16px 6px 3px}.key button{flex:none}.wall{margin-top:28px}.b{padding:0 10px;gap:7px}.band{padding-top:56px}.pg h2{font-size:32px;line-height:36px}.sh{gap:8px;margin-bottom:16px}
.tile,.me,.sm{flex:1 1 100%;min-height:0}.lg,.lg.xl{padding:20px;gap:16px}.lg.xl h3{font-size:34px;line-height:37px}.lg.xl .slab{margin:-20px -20px 0 0;padding:14px 18px 12px}.lg.xl .slab b{font-size:60px;line-height:56px}.lg h3{font-size:27px;line-height:31px}.lg.xl .ds{font-size:16px;line-height:24px}
.lg .row{flex-direction:column;gap:14px}.lg .cov,.cov{width:100%;max-width:none;flex:none}.rep{margin-left:0;min-height:44px;width:100%}
.map{aspect-ratio:1.8/1}.c{padding:3px 5px}.c em{display:none}
.ct{margin-top:64px;padding:28px 16px 16px;gap:24px;grid-template-columns:minmax(0,1fr)}.ct>div:first-child{padding:0 6px}.frm{grid-template-columns:minmax(0,1fr);padding:18px}.fb .btn{width:100%}
.foot .wrap{grid-template-columns:minmax(0,1fr);gap:24px;padding-top:32px}.fl4{grid-template-columns:repeat(2,minmax(0,1fr));gap:0 16px}.fl4 a{min-height:44px}
.ov{padding:0;align-items:flex-end}.md0{max-height:94vh;border-radius:20px 20px 0 0;animation:up .2s ease}.md0::before{display:block}.mh{gap:14px}.mh .slab{min-width:92px;padding:16px 14px}.mh .slab b{font-size:50px;line-height:50px}.mt{padding:16px 0}.mt h2{font-size:24px;line-height:28px}.cl{margin:12px 12px 0 0}.mb{padding:18px 16px 20px;gap:18px}.mb .fs-l{grid-template-columns:minmax(0,1fr);gap:14px}.mb .row{gap:14px}}
@media (prefers-reduced-motion:reduce){.pg *,.pg *::before{animation:none!important;transition:none!important}}
@media (min-width:1280px){.p1{grid-area:1/1/11/7}.p2{grid-area:1/7/6/13}.p3{grid-area:6/7/11/11}.p4{grid-area:6/11/8/13}.p5{grid-area:8/11/11/13}.p6{grid-area:11/1/15/5}.p9{grid-area:11/5/14/9}.p8{grid-area:11/9/13/11}.p11{grid-area:11/11/13/13}.p7{grid-area:13/9/16/13}.p10{grid-area:14/5/18/9}.p14{grid-area:15/1/18/5}.p13{grid-area:16/9/18/11}.p15{grid-area:16/11/18/13}.p12{grid-area:18/1/21/6}.p16{grid-area:18/6/21/10}.p17{grid-area:18/10/21/13}.p18{grid-area:21/1/23/3}.p19{grid-area:21/3/23/5}.p20{grid-area:21/5/23/7}.p21{grid-area:21/7/23/9}.p22{grid-area:21/9/23/11}.p23{grid-area:21/11/23/13}}
.sheet{width:1440px;box-sizing:border-box;padding:64px;display:flex;flex-direction:column;gap:56px}
.sheet h2.g{font-size:26px;line-height:30px;margin-bottom:20px}.g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:56px}
.cap{font:500 12.5px/18px "Geist Mono",ui-monospace,monospace;color:#4A5764;margin-bottom:10px!important}
.ln{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.bdg{display:flex;flex-direction:column;gap:10px;align-items:flex-start}.bdg .slab{margin:0;border-radius:14px;padding:14px 18px 12px;min-width:104px}.bdg .slab b{font-size:52px;line-height:50px}
.tb .st{justify-self:start}.tb{display:grid;grid-template-columns:170px 120px 1fr;gap:14px 20px;align-items:center;font-size:15px;color:#3A4653}
`;
