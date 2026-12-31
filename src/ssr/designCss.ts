/**
 * Round 23 - Apple / iOS design language over the Claude Design layout structure.
 * Layout (arch, mosaic .pN, evidence map, modal, directory) preserved; visual tokens replaced.
 */
export const DESIGN_CSS = `/* iOS fonts: SF Pro via local(), Inter self-hosted fallback - never download Apple font files */
@font-face{font-family:Inter;font-style:normal;font-weight:400;font-display:swap;src:url("/fonts/inter-400.woff2") format("woff2")}
@font-face{font-family:Inter;font-style:normal;font-weight:500;font-display:swap;src:url("/fonts/inter-500.woff2") format("woff2")}
@font-face{font-family:Inter;font-style:normal;font-weight:600;font-display:swap;src:url("/fonts/inter-600.woff2") format("woff2")}
@font-face{font-family:Inter;font-style:normal;font-weight:700;font-display:swap;src:url("/fonts/inter-700.woff2") format("woff2")}
[hidden]{display:none!important}
body{margin:0;background:#F5F5F7}
a{color:#007AFF;text-decoration:none}
a:hover{color:#007AFF}
/* No underlines on chrome/tiles/tags; body-copy links underline on hover only */
.pg a,.pg a:hover,.pg a:focus-visible,.pg a:visited{text-decoration:none}
.pg .prose a:hover,.pg .lead a:hover,.pg .mf a:hover,.pg .foot .fl4 a:hover,.pg .lk:hover{text-decoration:underline}
a.tile,a.tile:hover,a.tile:focus-visible,a.tile:visited,
a.b,a.b:hover,a.b:focus-visible,a.b:visited{text-decoration:none!important;color:inherit}
a.tile *,a.b *{text-decoration:none!important}
.pg{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","SF Pro Display",Inter,system-ui,sans-serif;color:#1D1D1F;background:#F5F5F7;font-size:17px;line-height:1.47;position:relative;overflow-x:clip;-webkit-font-smoothing:antialiased}
.pg *{box-sizing:border-box}.pg button{font-family:inherit}
.pg p,.pg h1,.pg h2,.pg h3,.pg ul,.pg dl,.pg dd{margin:0;padding:0}.pg ul{list-style:none}
.pg :focus-visible{outline:3px solid rgba(0,122,255,.45);outline-offset:2px}
.wrap{max-width:1440px;margin:0 auto;padding:0 48px}
.mono{font-family:"SF Mono",ui-monospace,Menlo,monospace}
/* Type tokens - iOS system colours; pale fills by default */
.plat{--d:#5856D6;--m:#EEEDFB;--p:#F3F2FC;--t:#1D1D1F;--f:#fff;--ch:rgba(88,86,214,.12)}
.code{--d:#007AFF;--m:#E5F1FF;--p:#F0F7FF;--t:#1D1D1F;--f:#fff;--ch:rgba(0,122,255,.12)}
.agent{--d:#AF52DE;--m:#F6EAFB;--p:#F9F3FC;--t:#1D1D1F;--f:#fff;--ch:rgba(175,82,222,.12)}
.mcp{--d:#30B0C7;--m:#E5F6F9;--p:#F0F9FB;--t:#1D1D1F;--f:#fff;--ch:rgba(48,176,199,.12)}
.sec{--d:#FF2D55;--m:#FFE6EC;--p:#FFF2F5;--t:#1D1D1F;--f:#fff;--ch:rgba(255,45,85,.12)}
.media{--d:#FF9500;--m:#FFF1E0;--p:#FFF7ED;--t:#1D1D1F;--f:#1D1D1F;--ch:rgba(255,149,0,.14)}
.data{--d:#34C759;--m:#E8F8EC;--p:#F1FAF3;--t:#1D1D1F;--f:#1D1D1F;--ch:rgba(52,199,89,.14)}
.prod{--d:#00C7BE;--m:#E0F9F7;--p:#EFFAFA;--t:#1D1D1F;--f:#1D1D1F;--ch:rgba(0,199,190,.14)}
/* header - frosted glass */
.hdr{position:sticky;top:0;z-index:20;background:rgba(255,255,255,.72);-webkit-backdrop-filter:saturate(180%) blur(20px);backdrop-filter:saturate(180%) blur(20px);border-bottom:1px solid rgba(0,0,0,.06)}
.hdr .wrap{display:flex;align-items:center;gap:24px;height:56px}
.logo{display:flex;align-items:center;gap:10px;text-decoration:none;color:#1D1D1F;font-weight:700;font-size:21px;letter-spacing:-.02em}
.logo:hover{color:#1D1D1F;text-decoration:none}.logo img{width:36px;height:30px;object-fit:contain}
.hs{display:flex;align-items:center;gap:8px;flex:0 1 300px;height:40px;padding:0 14px;border:1px solid rgba(0,0,0,.06);border-radius:999px;background:rgba(255,255,255,.72);-webkit-backdrop-filter:saturate(180%) blur(16px);backdrop-filter:saturate(180%) blur(16px);color:#6E6E73;box-shadow:0 1px 2px rgba(0,0,0,.04)}
.hs input{border:0;background:none;font:inherit;font-size:15px;color:#1D1D1F;width:100%;min-width:0;outline:none}
.hs:focus-within,.sb:focus-within{outline:3px solid rgba(0,122,255,.35);outline-offset:1px}
input::placeholder,textarea::placeholder{color:#6E6E73;opacity:1}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:0 16px;border-radius:980px;border:1px solid rgba(0,0,0,.06);background:#fff;color:#1D1D1F;font-size:15px;font-weight:600;text-decoration:none;cursor:pointer;white-space:nowrap;transition:transform .2s ease,box-shadow .2s ease,background .2s ease}
.btn:hover{text-decoration:none;transform:translateY(-1px);box-shadow:0 8px 24px rgba(0,0,0,.06)}.btn.k{background:#1D1D1F;border-color:#1D1D1F;color:#fff}.btn.k:hover{background:#000;color:#fff}
.btn.bl{background:#007AFF;border-color:#007AFF;color:#fff}.btn.bl:hover{background:#0066D6;color:#fff}
.act{margin-left:auto;display:flex;gap:10px}
/* bricks / arch chips - pale tint + coloured dot; underline on hover only */
.b{display:inline-flex;align-items:center;gap:9px;flex:1 1 auto;height:44px;padding:0 12px;border:1px solid rgba(0,0,0,.06);border-radius:12px;font-size:14px;font-weight:500;letter-spacing:-.01em;cursor:pointer;white-space:nowrap;text-align:left;text-decoration:none;color:#1D1D1F;background:var(--p);transition:transform .2s ease,box-shadow .2s ease,opacity .2s ease,filter .2s ease}
.b:hover,.b:focus-visible{text-decoration:none;transform:translateY(-1px);box-shadow:0 8px 24px rgba(0,0,0,.06);color:#1D1D1F}
.b i{width:8px;height:8px;border-radius:50%;flex:none;background:var(--d);opacity:1}
.b b{margin-left:auto;padding-left:6px;font:600 13px/1 "SF Mono",ui-monospace,Menlo,monospace;font-variant-numeric:tabular-nums;text-decoration:none!important}
.b.hi,.b.md,.b.lo{background:var(--p);color:#1D1D1F}
.b.hi i{box-shadow:0 0 0 3px color-mix(in srgb,var(--d) 22%,transparent)}
@keyframes lay{from{opacity:0;transform:translateY(-12px)}}
.hero .b{animation:lay .32s ease backwards}
/* hero */
.hero{padding-top:6px;position:relative;z-index:2}.pg .sb input:focus-visible,.pg .hs input:focus-visible{outline:0}
.stack{display:grid;max-width:1760px;margin:0 auto;padding:0 6px}
.wall,.copy{grid-area:1/1}
.wall{display:flex;flex-direction:column;gap:6px}
.cr{display:flex;gap:6px;height:44px}
.fl{flex:1 1 0;min-width:0;display:flex;flex-wrap:wrap;gap:6px;height:44px;overflow:hidden}
.gp{flex:none}
.copy{justify-self:center;width:min(860px,100%);padding-top:126px;text-align:center;display:flex;flex-direction:column;align-items:center;pointer-events:none;position:relative;z-index:2}
.copy>*{pointer-events:auto}
.eye{font:500 12px/16px "SF Mono",ui-monospace,Menlo,monospace;letter-spacing:.06em;color:#007AFF;text-transform:uppercase}
.pg h1{font-size:64px;line-height:1.05;font-weight:700;letter-spacing:-.03em;color:#1D1D1F;margin-top:20px;text-wrap:balance}
.sub{font-size:19px;line-height:1.47;color:#6E6E73;max-width:660px;margin-top:18px!important;text-wrap:pretty}
.sf{position:relative;width:100%;margin-top:28px}
.sb{display:flex;align-items:center;gap:12px;height:64px;padding:0 10px 0 22px;background:rgba(255,255,255,.9);border:1px solid rgba(0,0,0,.06);border-radius:999px;box-shadow:0 1px 2px rgba(0,0,0,.04),0 8px 24px rgba(0,0,0,.06);color:#6E6E73;-webkit-backdrop-filter:saturate(180%) blur(16px);backdrop-filter:saturate(180%) blur(16px)}
.sb input{flex:1;min-width:0;border:0;outline:0;background:none;font:inherit;font-size:17px;color:#1D1D1F}
.sb .btn{min-height:48px;padding:0 24px;font-size:16px;border-radius:999px}
.res{position:absolute;left:0;right:0;top:72px;background:rgba(255,255,255,.92);border:1px solid rgba(0,0,0,.06);border-radius:18px;box-shadow:0 8px 24px rgba(0,0,0,.08);padding:8px;z-index:5;text-align:left;-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px)}
.res button{display:flex;width:100%;align-items:center;gap:12px;min-height:44px;padding:0 14px;border:0;background:none;border-radius:12px;font-size:15px;cursor:pointer;color:#1D1D1F;text-decoration:none}
.res button:hover{background:#F5F5F7}.res i{width:10px;height:10px;border-radius:50%;background:var(--d)}.res b{margin-left:auto;font:600 14px "SF Mono",ui-monospace,Menlo,monospace;font-variant-numeric:tabular-nums;text-decoration:none}
.res p{padding:12px 14px!important;color:#6E6E73}
/* use-case chips - iOS capsules */
.use{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:18px;padding:4px;background:transparent}
.use a,.use button{display:inline-flex;align-items:center;min-height:36px;padding:0 14px;border:0;border-radius:999px;background:#E5E5EA;color:#1D1D1F;font-size:14px;font-weight:500;text-decoration:none;cursor:pointer;transition:background .2s ease,box-shadow .2s ease,transform .2s ease}
.use a:hover,.use button:hover{background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.04),0 4px 12px rgba(0,0,0,.06);text-decoration:none;transform:translateY(-1px)}
.use a.on,.use a[aria-current="page"],.use button[aria-pressed="true"]{background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.04),0 4px 12px rgba(0,0,0,.08)}
.use .more{display:none}
/* section head */
.band{padding-top:72px}
.sh{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;flex-wrap:wrap;margin-bottom:24px}
.pg h2{font-size:40px;line-height:1.1;font-weight:700;letter-spacing:-.025em;color:#1D1D1F}
.sh p{font-size:17px;color:#6E6E73;margin-top:8px}
.lk{display:inline-flex;align-items:center;gap:8px;min-height:44px;font-weight:600;font-size:15px;color:#007AFF;text-decoration:none}.lk:hover{text-decoration:underline}
/* tiles */
.mos{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));grid-auto-rows:minmax(62px,auto);gap:10px}
/* Directory / search / use: responsive cards, never 12 skinny 1-col tracks */
.mos.list{grid-template-columns:repeat(auto-fill,minmax(260px,1fr));grid-auto-rows:auto;align-items:stretch}
.mos.list .tile{grid-area:auto!important;min-width:0;width:100%;min-height:160px}
.mos.list .tile.sm{min-height:140px}.mos.list .tile.me{min-height:200px}
.tile{position:relative;overflow:hidden;border-radius:20px;padding:20px;display:flex;flex-direction:column;min-width:0;text-decoration:none!important;color:#1D1D1F;background:#fff;border:1px solid rgba(0,0,0,.06);box-shadow:0 1px 2px rgba(0,0,0,.04);transition:transform .2s ease,box-shadow .2s ease}
.tile:hover,.tile:focus-visible,.tile:visited{text-decoration:none!important;color:#1D1D1F;transform:translateY(-1px);box-shadow:0 8px 24px rgba(0,0,0,.06)}
.tile .top{display:flex;justify-content:space-between;gap:14px;align-items:flex-start}
.tile h3,.tile .ds,.tile .rk,.tile .chip,.tile .st,.tile .nums,.tile .ft,.tile .rep,.tile .slab,.tile .slab b{text-decoration:none!important}
.hd{min-width:0}.rk{font:500 12px/18px "SF Mono",ui-monospace,Menlo,monospace;color:#6E6E73;opacity:1}
.pg h3{font-weight:700;letter-spacing:-.02em;overflow-wrap:anywhere;color:#1D1D1F}
.open{all:unset;cursor:pointer}.open::after{content:"";position:absolute;inset:0;border-radius:20px}
.pg .open:focus-visible{outline:0}.open:focus-visible::after{outline:3px solid rgba(0,122,255,.45);outline-offset:-4px}
/* Trust badge - pale type tint, dark tabular score; full sat only on hero */
.slab{flex:none;display:flex;flex-direction:column;background:var(--p);color:#1D1D1F;margin:-20px -20px 0 0;border-bottom-left-radius:18px;border:1px solid rgba(0,0,0,.04);border-top:0;border-right:0}
.slab>span{font:500 11px/14px "SF Mono",ui-monospace,Menlo,monospace;letter-spacing:.04em;text-transform:uppercase;color:#6E6E73}
.slab b{font-weight:600;letter-spacing:-.02em;font-variant-numeric:tabular-nums;text-decoration:none!important;color:#1D1D1F}
.ds{color:#6E6E73;text-decoration:none!important}
.nums{display:flex;gap:22px}.nums dt{font:500 11.5px/16px "SF Mono",ui-monospace,Menlo,monospace;color:#6E6E73}.nums dd{font-size:17px;line-height:22px;font-weight:600;letter-spacing:-.02em;white-space:nowrap;font-variant-numeric:tabular-nums;text-decoration:none}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chip{display:inline-flex;align-items:center;height:26px;padding:0 10px;border-radius:10px;font-size:12.5px;font-weight:500;background:#E5E5EA;color:#1D1D1F;white-space:nowrap}
/* iOS status */
.st{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px 0 8px;border-radius:10px;font-size:13px;font-weight:600;white-space:nowrap;border:1.5px solid transparent}
.st.strong{background:#34C759;color:#fff}.st.good{background:#007AFF;color:#fff}.st.caution{background:#FF9500;color:#1D1D1F}.st.limited{background:#fff;color:#6E6E73;border:1.5px dashed #8E8E93}.st.high{background:#FF3B30;color:#fff}
.cov{flex:1;min-width:0;max-width:340px}.covh{display:flex;justify-content:space-between;gap:10px;font:500 11.5px/16px "SF Mono",ui-monospace,Menlo,monospace;color:#6E6E73}.covh b{font-weight:500;color:#1D1D1F}
/* iOS progress */
.bar{position:relative;height:4px;margin-top:8px;border-radius:999px;background:#E5E5EA;box-shadow:none}
.bar i{position:absolute;inset:0 auto 0 0;background:#007AFF;border-radius:999px}.bar u{position:absolute;left:60%;top:-3px;bottom:-3px;width:2px;background:#1D1D1F;border-radius:1px;opacity:.35}
/* evidence treemap - pale, rounded, soft glyphs */
.map{display:grid;grid-template-columns:repeat(20,minmax(0,1fr));grid-template-rows:repeat(10,minmax(0,1fr));gap:2px;width:100%;aspect-ratio:2.5/1}
.c{border-radius:8px;overflow:hidden;padding:4px 7px;min-width:0;min-height:0;font-size:12px;line-height:15px;font-weight:600;display:flex;gap:5px;align-items:flex-start}
.c em{font-style:normal;white-space:nowrap}
.c.web{align-items:center;padding-top:0;padding-bottom:0}
.pass.c{background:rgba(52,199,89,.14);color:#1D1D1F}.warn.c{background:rgba(255,149,0,.16);color:#1D1D1F}.fail.c{background:rgba(255,59,48,.14);color:#1D1D1F}
.unknown.c{background:#F5F5F7;color:#6E6E73;box-shadow:inset 0 0 0 1px rgba(0,0,0,.06)}
.pass.c::before{content:"✓"}.warn.c::before{content:"!"}.fail.c::before{content:"×"}.unknown.c::before{content:"?"}
.vuln{grid-area:1/1/6/6}.auth{grid-area:1/6/5/11}.perm{grid-area:5/6/9/11}.tls{grid-area:6/1/8/6}.maint{grid-area:8/1/10/6}.web{grid-area:10/1/11/6}.dep{grid-area:9/6/11/11}.pub{grid-area:1/11/5/16}.data.c{grid-area:5/11/9/16}.own{grid-area:9/11/11/16}.priv{grid-area:1/16/4/21}.train{grid-area:4/16/8/21}.disc{grid-area:8/16/11/21}
.mk{font:500 11.5px/16px "SF Mono",ui-monospace,Menlo,monospace;color:#6E6E73;margin-top:8px!important}
.fs-l{display:flex;flex-direction:column;gap:10px}
.f{display:grid;grid-template-columns:auto minmax(0,1fr);gap:10px;align-items:start}.f div{display:flex;flex-direction:column;font-size:15px;line-height:1.4}.f div>span{color:#6E6E73}
.fs{display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 7px;border-radius:8px;font:500 11.5px/1 "SF Mono",ui-monospace,Menlo,monospace}
.fs.pass{background:rgba(52,199,89,.16);color:#1D1D1F}.fs.warn{background:rgba(255,149,0,.18);color:#1D1D1F}.fs.fail{background:rgba(255,59,48,.16);color:#1D1D1F}.fs.unknown{background:#fff;color:#6E6E73;box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)}
.fs.pass::before{content:"✓"}.fs.warn::before{content:"!"}.fs.fail::before{content:"×"}.fs.unknown::before{content:"?"}
.ft{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px}
.rep{position:relative;z-index:1;display:inline-flex;align-items:center;gap:6px;min-height:28px;font-size:14px;font-weight:600;text-decoration:none!important;margin-left:auto;color:#007AFF}
/* size variants - pale type wash; #1 hero may use saturated slab */
.lg{background:#fff;gap:16px}.lg .ft{margin-top:auto}
.lg h3{font-size:28px;line-height:1.15}.lg .slab{padding:14px 18px 12px}.lg .slab b{font-size:48px;line-height:46px}.lg .row{display:flex;gap:28px;align-items:flex-start}
.lg.xl{padding:28px;gap:20px}.lg.xl h3{font-size:42px;line-height:1.1;letter-spacing:-.03em}.lg.xl .ds{font-size:17px;line-height:1.47}.lg.xl .slab{margin:-28px -28px 0 0;padding:20px 28px 18px;background:var(--d);color:var(--f);border:0}
.lg.xl .slab>span{color:color-mix(in srgb,var(--f) 78%,transparent)}.lg.xl .slab b{font-size:84px;line-height:78px;color:var(--f)}
.me{background:var(--m);gap:10px;border-color:transparent}.me h3{font-size:22px;line-height:1.2}.me .slab{padding:10px 14px 8px;background:rgba(255,255,255,.55)}.me .slab b{font-size:32px;line-height:32px}.me .ds,.me .nums dt{color:#6E6E73}.me .btm{margin-top:auto;display:flex;flex-direction:column;gap:12px}.me .chip{background:rgba(255,255,255,.72)}
.sm{background:var(--p);color:#1D1D1F;padding:16px;justify-content:space-between;gap:10px;border-color:transparent}.sm h3{font-size:17px;line-height:1.25}.sm .slab{margin:0;background:none;border:0;text-align:right}.sm .slab>span{color:#6E6E73}.sm .slab b{font-size:26px;line-height:26px;color:#1D1D1F}.sm .chip{background:rgba(255,255,255,.7);color:#1D1D1F}
/* lower wall */
.key{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px;padding:4px;background:#E5E5EA;border-radius:14px;width:fit-content;max-width:100%}
.key button{display:inline-flex;align-items:center;gap:8px;min-height:36px;padding:0 14px;border-radius:12px;border:0;background:transparent;font-size:14px;font-weight:500;color:#1D1D1F;cursor:pointer;transition:background .2s ease,box-shadow .2s ease}
.key button:hover{background:rgba(255,255,255,.55)}.key button[aria-pressed="true"]{background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.04),0 4px 12px rgba(0,0,0,.06);color:#1D1D1F}
.key i{width:10px;height:10px;border-radius:50%;background:var(--d,#8E8E93)}
.w2{display:flex;flex-wrap:wrap;gap:6px}
.w2.on-plat .b:not(.plat){opacity:.22}
.w2.on-code .b:not(.code){opacity:.22}
.w2.on-agent .b:not(.agent){opacity:.22}
.w2.on-mcp .b:not(.mcp){opacity:.22}
.w2.on-sec .b:not(.sec){opacity:.22}
.w2.on-media .b:not(.media){opacity:.22}
.w2.on-data .b:not(.data){opacity:.22}
.w2.on-prod .b:not(.prod){opacity:.22}
.w2.in .b{animation:lay .32s ease backwards}.w2.in .b:nth-child(n+1){animation-delay:0ms}.w2.in .b:nth-child(n+4){animation-delay:40ms}.w2.in .b:nth-child(n+7){animation-delay:80ms}.w2.in .b:nth-child(n+10){animation-delay:120ms}.w2.in .b:nth-child(n+13){animation-delay:160ms}.w2.in .b:nth-child(n+16){animation-delay:200ms}.w2.in .b:nth-child(n+19){animation-delay:240ms}.w2.in .b:nth-child(n+22){animation-delay:280ms}.w2.in .b:nth-child(n+25){animation-delay:320ms}.w2.in .b:nth-child(n+28){animation-delay:360ms}.w2.in .b:nth-child(n+31){animation-delay:400ms}.w2.in .b:nth-child(n+34){animation-delay:440ms}.w2.in .b:nth-child(n+37){animation-delay:480ms}.w2.in .b:nth-child(n+40){animation-delay:520ms}.w2.in .b:nth-child(n+43){animation-delay:560ms}.w2.in .b:nth-child(n+46){animation-delay:600ms}.w2.in .b:nth-child(n+49){animation-delay:640ms}.w2.in .b:nth-child(n+52){animation-delay:680ms}.w2.in .b:nth-child(n+55){animation-delay:720ms}.w2.in .b:nth-child(n+58){animation-delay:760ms}.w2.in .b:nth-child(n+61){animation-delay:800ms}.w2.in .b:nth-child(n+64){animation-delay:840ms}.w2.in .b:nth-child(n+67){animation-delay:880ms}.w2.in .b:nth-child(n+70){animation-delay:920ms}.w2.in .b:nth-child(n+73){animation-delay:960ms}.w2.in .b:nth-child(n+76){animation-delay:1000ms}
.more2{display:flex;justify-content:center;margin-top:24px}
/* contact */
.ct{margin-top:88px;background:#007AFF;border-radius:22px;padding:56px;display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:56px;color:#fff;box-shadow:0 8px 24px rgba(0,122,255,.2)}
.ct h2{color:#fff}.ct .lead{font-size:17px;line-height:1.47;color:rgba(255,255,255,.92);margin-top:18px}.ct a{color:#fff}.ct :focus-visible{outline-color:#fff}
.frm{background:#fff;color:#1D1D1F;border-radius:20px;padding:28px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;box-shadow:0 1px 2px rgba(0,0,0,.04)}
.frm label{display:flex;flex-direction:column;gap:6px;font-size:14px;font-weight:600;color:#1D1D1F}.wd{grid-column:1/-1}
.frm input:not([type=checkbox]),.frm textarea{font:inherit;font-weight:400;font-size:16px;color:#1D1D1F;border:1px solid rgba(0,0,0,.08);border-radius:12px;padding:11px 14px;min-height:48px;width:100%;background:#F5F5F7}
.frm textarea{min-height:104px;resize:vertical}
.frm .ck{flex-direction:row;gap:12px;font-weight:400;line-height:21px;align-items:flex-start}.ck input{width:22px;height:22px;flex:none;margin:0;accent-color:#007AFF}
.fb{display:flex;align-items:center;gap:16px;flex-wrap:wrap}.fb p{flex:1 1 220px;font-size:14px;color:#6E6E73}
.cl1{display:flex;flex-direction:column;justify-content:space-between;gap:20px}.em{font-size:22px;font-weight:700;letter-spacing:-.02em;text-underline-offset:5px;text-decoration-thickness:1px}
/* footer */
.foot{margin-top:72px;border-top:1px solid rgba(0,0,0,.06);background:#fff}
.foot .wrap{padding-top:40px;padding-bottom:40px;display:grid;grid-template-columns:minmax(0,4fr) minmax(0,8fr);gap:48px}
.foot p{font-size:14px;color:#6E6E73;margin-top:12px;max-width:340px}
.fl4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:24px}.fl4 a{display:flex;align-items:center;min-height:36px;color:#1D1D1F;text-decoration:none;font-size:14.5px}.fl4 a:hover{color:#007AFF;text-decoration:underline}
/* modal - desktop card / mobile sheet */
.ov{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.32);-webkit-backdrop-filter:saturate(180%) blur(12px);backdrop-filter:saturate(180%) blur(12px);display:flex;align-items:center;justify-content:center;padding:24px;animation:fade .2s ease}
@keyframes fade{from{opacity:0}}@keyframes up{from{opacity:0;transform:translateY(18px)}}
.md0{width:min(940px,100%);max-height:min(92vh,860px);overflow:auto;background:#fff;border-radius:22px;animation:up .2s ease;display:flex;flex-direction:column;outline:none;box-shadow:0 8px 40px rgba(0,0,0,.18);position:relative}
.md0::before{content:"";display:none;width:36px;height:5px;border-radius:999px;background:#C7C7CC;margin:8px auto 0;flex:none}
.mh{display:flex;gap:20px;align-items:stretch;border-bottom:1px solid rgba(0,0,0,.06)}
.mh .slab{margin:0;padding:22px 26px;border-radius:0;justify-content:center;min-width:142px;background:var(--p);color:#1D1D1F;border:0}.mh .slab b{font-size:72px;line-height:68px}
.mt{flex:1;min-width:0;padding:22px 0;display:flex;flex-direction:column;gap:8px;align-items:flex-start}.mt h2{font-size:32px;line-height:1.15;letter-spacing:-.025em}.mt p{color:#6E6E73}
.cl{width:36px;height:36px;margin:16px 16px 0 0;flex:none;display:grid;place-items:center;border-radius:999px;border:0;background:#E5E5EA;color:#1D1D1F;cursor:pointer}.cl:hover{background:#D1D1D6}
.mb{padding:24px 26px 26px;display:flex;flex-direction:column;gap:22px}
.mb .row{display:flex;gap:36px;align-items:flex-start;flex-wrap:wrap}.mb .nums dd{font-size:22px;line-height:28px}.mb .cov{flex:1 1 260px;max-width:none}
.halves{display:grid;grid-template-columns:1fr 1fr;font:500 12px/16px "SF Mono",ui-monospace,Menlo,monospace;color:#6E6E73;margin-bottom:8px}
.mb .fs-l{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 28px}
.mf{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;border-top:1px solid rgba(0,0,0,.06);padding-top:18px}.mf p{font-size:13.5px;color:#6E6E73;flex:1 1 300px}
.nt{background:#F5F5F7;border-radius:16px;padding:18px 20px!important}
.lb{display:none}
.safety-report .slab{border-radius:18px}
@media (max-width:1279px){.fl{display:none}.gp{display:none}.wall{gap:6px}.copy{grid-area:auto;order:2;padding:40px 24px 0}.stack{display:flex;flex-direction:column}.wall{order:3;margin-top:32px}.wall .cr:has(.gp){display:none}.lb{display:flex;flex-wrap:wrap;gap:6px}.wall .full{display:none}
.mos:not(.list){display:flex;flex-wrap:wrap}.mos:not(.list) .lg{flex:1 1 100%}.mos:not(.list) .me{flex:1 1 320px;min-height:210px}.mos:not(.list) .sm{flex:1 1 180px;min-height:120px}
.mos.list{grid-template-columns:repeat(auto-fill,minmax(260px,1fr))}}
@media (max-width:760px){.wrap{padding:0 16px}.hdr .wrap{gap:8px;height:52px}.logo{font-size:18px;gap:7px}.logo img{width:28px;height:24px}.hs{display:none}.act{gap:6px}.act .btn{padding:0 12px;font-size:13px}
.copy{padding:28px 10px 0}.pg h1{font-size:40px;line-height:1.08;margin-top:14px}.sub{font-size:17px;line-height:1.47;margin-top:14px!important}.sf{margin-top:22px}.sb{height:56px;padding:0 7px 0 16px;gap:8px}.sb input{font-size:16px;text-overflow:ellipsis}.sb .btn{min-height:44px;padding:0 16px;font-size:15px}
.use a,.use button{min-height:40px}.use .x{display:none}.use.all .x{display:inline-flex}.use .more{display:inline-flex;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.04);color:#007AFF}
.w2 .b:nth-child(n+17){display:none}.lb .b:nth-child(n+22){display:none}.p18,.p19,.p21,.p22,.p23{display:none}.me .chip:nth-child(n+2){display:none}.lg:not(.xl) .f:nth-child(n+2){display:none}.key{flex-wrap:nowrap;overflow-x:auto;margin-right:-16px;padding:4px 16px 4px 4px;max-width:none}.key button{flex:none}.wall{margin-top:28px}.b{padding:0 10px;gap:7px}.band{padding-top:48px}.pg h2{font-size:32px;line-height:1.1}.sh{gap:8px;margin-bottom:16px}
.mos:not(.list) .tile,.mos:not(.list) .me,.mos:not(.list) .sm{flex:1 1 100%;min-height:0}
.mos.list{grid-template-columns:minmax(0,1fr)}
.lg,.lg.xl{padding:20px;gap:16px}.lg.xl h3{font-size:30px;line-height:1.12}.lg.xl .slab{margin:-20px -20px 0 0;padding:14px 18px 12px}.lg.xl .slab b{font-size:56px;line-height:52px}.lg h3{font-size:24px;line-height:1.15}.lg.xl .ds{font-size:16px;line-height:1.47}
.lg .row{flex-direction:column;gap:14px}.lg .cov,.cov{width:100%;max-width:none;flex:none}.rep{margin-left:0;min-height:44px;width:100%}
.map{aspect-ratio:1.8/1}.c{padding:3px 5px}.c em{display:none}
.ct{margin-top:64px;padding:28px 16px 16px;gap:24px;grid-template-columns:minmax(0,1fr)}.ct>div:first-child{padding:0 6px}.frm{grid-template-columns:minmax(0,1fr);padding:18px}.fb .btn{width:100%}
.foot .wrap{grid-template-columns:minmax(0,1fr);gap:24px;padding-top:32px}.fl4{grid-template-columns:repeat(2,minmax(0,1fr));gap:0 16px}.fl4 a{min-height:44px}
.ov{padding:0;align-items:flex-end}.md0{max-height:94vh;border-radius:20px 20px 0 0;animation:up .2s ease}.md0::before{display:block}.mh{gap:14px}.mh .slab{min-width:92px;padding:16px 14px}.mh .slab b{font-size:48px;line-height:46px}.mt{padding:16px 0}.mt h2{font-size:24px;line-height:1.15}.cl{margin:12px 12px 0 0}.mb{padding:18px 16px 20px;gap:18px}.mb .fs-l{grid-template-columns:minmax(0,1fr);gap:14px}.mb .row{gap:14px}}
@media (prefers-reduced-motion:reduce){.pg *,.pg *::before{animation:none!important;transition:none!important}}
@media (min-width:1280px){.p1{grid-area:1/1/11/7}.p2{grid-area:1/7/6/13}.p3{grid-area:6/7/11/11}.p4{grid-area:6/11/8/13}.p5{grid-area:8/11/11/13}.p6{grid-area:11/1/15/5}.p9{grid-area:11/5/14/9}.p8{grid-area:11/9/13/11}.p11{grid-area:11/11/13/13}.p7{grid-area:13/9/16/13}.p10{grid-area:14/5/18/9}.p14{grid-area:15/1/18/5}.p13{grid-area:16/9/18/11}.p15{grid-area:16/11/18/13}.p12{grid-area:18/1/21/6}.p16{grid-area:18/6/21/10}.p17{grid-area:18/10/21/13}.p18{grid-area:21/1/23/3}.p19{grid-area:21/3/23/5}.p20{grid-area:21/5/23/7}.p21{grid-area:21/7/23/9}.p22{grid-area:21/9/23/11}.p23{grid-area:21/11/23/13}}
.sheet{width:1440px;box-sizing:border-box;padding:64px;display:flex;flex-direction:column;gap:56px}
.sheet h2.g{font-size:26px;line-height:30px;margin-bottom:20px}.g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:56px}
.cap{font:500 12.5px/18px "SF Mono",ui-monospace,Menlo,monospace;color:#6E6E73;margin-bottom:10px!important}
.ln{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.bdg{display:flex;flex-direction:column;gap:10px;align-items:flex-start}.bdg .slab{margin:0;border-radius:14px;padding:14px 18px 12px;min-width:104px}.bdg .slab b{font-size:52px;line-height:50px}
.tb .st{justify-self:start}.tb{display:grid;grid-template-columns:170px 120px 1fr;gap:14px 20px;align-items:center;font-size:15px;color:#6E6E73}
`;
