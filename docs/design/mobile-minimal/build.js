// Bygger skjermbildene (HTML -> PNG) og oversikten. Kjør: NODE_PATH=/opt/node-tools/node_modules node build.js
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const OUT = __dirname;

const CSS = `
@font-face{font-family:'InterL';src:local('Inter'),url('file:///usr/share/fonts/opentype/inter/Inter-Regular.otf');}
:root{--bg:#F2F2F7;--card:#fff;--label:#000;--sec:#6C6C70;--sep:rgba(60,60,67,.18);--blue:#0063D1;--red:#CC0016;--amber:#8A5600;
--redTint:#FDECEE;--redInk:#B8001A;--map1:#E8EBE4;--map2:#CFE0EE;--map3:#D9DDD3;--tab:rgba(249,249,249,.82);--fill:rgba(118,118,128,.12);}
.dark{--bg:#000;--card:#1C1C1E;--label:#fff;--sec:#A1A1A8;--sep:rgba(84,84,88,.6);--blue:#4DA3FF;--red:#FF6B63;--amber:#FFD60A;
--redTint:#3A1619;--redInk:#FF8A84;--map1:#26292A;--map2:#1B2F3F;--map3:#2D312F;--tab:rgba(28,28,30,.82);--fill:rgba(118,118,128,.24);}
*{box-sizing:border-box;margin:0;padding:0}
body{background:transparent;font-family:Inter,'InterL',system-ui,sans-serif;-webkit-font-smoothing:antialiased;font-feature-settings:'cv11','ss03'}
.phone{width:417px;height:876px;padding:12px;border-radius:64px;background:linear-gradient(145deg,#4a4a4f,#1a1a1c 40%,#3b3b40);box-shadow:0 0 0 1px #0008,0 24px 48px #0004}
.screen{position:relative;width:393px;height:852px;border-radius:52px;overflow:hidden;background:var(--bg);color:var(--label)}
.island{position:absolute;top:11px;left:50%;margin-left:-63px;width:126px;height:37px;border-radius:20px;background:#000;z-index:30}
.status{position:absolute;top:0;left:0;right:0;height:54px;z-index:25;display:flex;justify-content:space-between;align-items:center;padding:6px 34px 0 52px;font-weight:600;font-size:17px;letter-spacing:-.01em}
.status .r{display:flex;gap:6px;align-items:center}
.home{position:absolute;bottom:8px;left:50%;margin-left:-67px;width:134px;height:5px;border-radius:3px;background:var(--label);z-index:30}
.scroll{position:absolute;inset:0;padding:54px 16px 0}
.nav{position:absolute;top:54px;left:0;right:0;height:44px;display:flex;align-items:center;justify-content:space-between;padding:0 16px;font-size:17px;color:var(--blue);z-index:20;letter-spacing:-.01em}
.nav b{color:var(--label);font-weight:600;position:absolute;left:0;right:0;text-align:center;pointer-events:none}
.large{font-size:34px;font-weight:700;letter-spacing:-.03em;line-height:1.1}
.sec{color:var(--sec)}
.list{background:var(--card);border-radius:14px;overflow:hidden}
.row{display:flex;align-items:center;gap:14px;padding:14px 16px;position:relative}
.row+.row::before{content:'';position:absolute;top:0;left:16px;right:0;height:.5px;background:var(--sep)}
.row.ic+.row.ic::before{left:58px}
.t1{font-size:17px;font-weight:600;letter-spacing:-.015em;line-height:1.25}
.t2{font-size:15px;line-height:1.3;color:var(--sec);margin-top:2px;letter-spacing:-.01em}
.lv{font-weight:600}.lv.r{color:var(--red)}.lv.y{color:var(--amber)}.lv.g{color:var(--sec)}
.cap{font-size:13px;font-weight:500;letter-spacing:.02em;color:var(--sec);text-transform:uppercase;padding:0 16px 7px}
.tab{position:absolute;bottom:0;left:0;right:0;height:83px;background:var(--tab);backdrop-filter:blur(24px) saturate(180%);border-top:.5px solid var(--sep);display:flex;padding:7px 24px 0;z-index:20}
.tab div{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;font-size:10px;font-weight:500;color:var(--sec);letter-spacing:.01em}
.tab div.on{color:var(--blue)}
.btn{display:block;text-align:center;background:var(--blue);color:#fff;font-size:17px;font-weight:600;border-radius:14px;height:54px;line-height:54px;letter-spacing:-.01em}
.dark .btn{color:#000}
.blue{color:var(--blue)}
svg{display:block;flex:none}
`;

const ico = {
  red: s=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24"><polygon points="8,2 16,2 22,8 22,16 16,22 8,22 2,16 2,8" fill="var(--red)"/><rect x="11" y="6.5" width="2" height="7.5" rx="1" fill="#fff" class="ex"/><circle cx="12" cy="17.4" r="1.2" fill="#fff"/></svg>`,
  yel: s=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24"><path d="M12 3.2 L21.6 19.6 H2.4 Z" fill="#FFCC00" stroke="#FFCC00" stroke-width="2.4" stroke-linejoin="round"/><rect x="11" y="9" width="2" height="5.5" rx="1" fill="#3a2a00"/><circle cx="12" cy="17" r="1.1" fill="#3a2a00"/></svg>`,
  chk: s=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#8E8E93"/><path d="M7.5 12.3l3 3 6-6.4" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  pin: s=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24"><path d="M12 22s7-6.6 7-12a7 7 0 10-14 0c0 5.4 7 12 7 12z" fill="#8E8E93"/><circle cx="12" cy="10" r="2.6" fill="#fff"/></svg>`,
  chev: `<svg width="8" height="14" viewBox="0 0 8 14"><path d="M1 1l6 6-6 6" stroke="#8E8E93" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  back: `<svg width="12" height="20" viewBox="0 0 12 20"><path d="M10 2L2 10l8 8" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};
const status = `<div class="status"><span>14:32</span><span class="r">
<svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>
<svg width="17" height="12" viewBox="0 0 17 12" fill="currentColor"><path d="M8.5 2.3c2.3 0 4.4.9 6 2.4l1.2-1.3A10.4 10.4 0 008.5.5C5.7.5 3.1 1.6 1.3 3.4l1.2 1.3a8.5 8.5 0 016-2.4zM8.5 6c1.3 0 2.5.5 3.4 1.3l1.2-1.3A7 7 0 008.5 4.2 7 7 0 003.9 6l1.2 1.3A5 5 0 018.5 6zM8.5 9.6a2 2 0 011.4.6L8.5 11.7 7.1 10.2a2 2 0 011.4-.6z"/></svg>
<svg width="27" height="13" viewBox="0 0 27 13"><rect x=".5" y=".5" width="22" height="12" rx="3.5" fill="none" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="19" height="9" rx="2.2" fill="currentColor"/><rect x="24" y="4.2" width="2" height="4.6" rx="1" fill="currentColor" opacity=".45"/></svg></span></div>`;
const frame = (inner, cls='', extra='') => `<!doctype html><html lang="nb"><head><meta charset="utf-8"><style>${CSS}${extra}</style></head><body class="${cls}"><div class="phone"><div class="screen ${cls}"><div class="island"></div>${inner}<div class="home"></div></div></div></body></html>`;

const tabs = `<div class="tab">
<div class="on"><svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3.5 12L13 4l9.5 8v9.5h-6.5v-6h-5v6H3.5z" fill="currentColor"/></svg>Oversikt</div>
<div><svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M13 3.5l2.6 6 6.4.6-4.8 4.3 1.4 6.3L13 17.4 7.4 20.7l1.4-6.3L4 10.1l6.4-.6z" stroke-linejoin="round"/></svg>Forslag</div>
<div><svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="13" cy="13" r="3.4"/><path d="M13 2.8v3M13 20.2v3M2.8 13h3M20.2 13h3M5.8 5.8l2.1 2.1M18.1 18.1l2.1 2.1M5.8 20.2l2.1-2.1M18.1 7.9l2.1-2.1"/></svg>Innstillinger</div></div>`;

function oversikt(dark){
  const r=(i,n,l,lc,rest)=>`<div class="row ic">${i}<div><div class="t1">${n}</div><div class="t2"><span class="lv ${lc}">${l}</span>${rest?' · '+rest:''}</div></div></div>`;
  return frame(`${status}<div class="scroll" style="padding-top:62px">
<div class="large" style="margin-top:30px">Oversikt</div>
<div class="t2" style="margin-top:6px;font-size:15px">Oppdatert 14:32</div>
<div style="display:flex;align-items:center;gap:8px;margin-top:22px;font-size:15px;color:var(--sec)"><span style="width:7px;height:7px;border-radius:50%;background:var(--red)"></span>1 krever tiltak nå · 1 må vurderes</div>
<div class="list" style="margin-top:14px">
${r(ico.red(28),'Båten','Rødt','r','Stormflo i kveld 18–23')}
${r(ico.yel(28),'Hytta på Geilo','Gult','y','Sterk vind lørdag')}
${r(ico.chk(28),'Hjemme','Ingen varsler','g','')}
${r(ico.pin(28),'Bobilen','Ingen varsler','g','')}
</div>
<div class="blue" style="margin:22px 16px 0;font-size:17px;font-weight:500;display:flex;gap:8px;align-items:center"><svg width="18" height="18" viewBox="0 0 18 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M9 2v14M2 9h14"/></svg>Legg til objekt</div>
</div>${tabs}`, dark?'dark':'');
}

const mapSvg = (w,h,extra='') => `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="position:absolute;inset:0"><rect width="${w}" height="${h}" fill="var(--map1)"/>
<path d="M0 ${h*.58} C ${w*.25} ${h*.5}, ${w*.4} ${h*.78}, ${w*.62} ${h*.66} S ${w*.92} ${h*.35}, ${w} ${h*.42} V${h} H0Z" fill="var(--map2)"/>
<path d="M${w*.05} ${h*.12} L${w*.34} ${h*.06} L${w*.3} ${h*.3} L${w*.08} ${h*.34}Z M${w*.55} ${h*.1} L${w*.9} ${h*.05} L${w*.94} ${h*.22} L${w*.6} ${h*.26}Z" fill="var(--map3)"/>
<g stroke="#fff" stroke-opacity=".7" stroke-width="3" fill="none"><path d="M0 ${h*.3} L${w} ${h*.2}"/><path d="M${w*.45} 0 L${w*.5} ${h*.55}"/></g>${extra}</svg>`;

function objekt(){
  return frame(`${status}<div class="nav"><span style="display:flex;gap:6px;align-items:center">${ico.back}Oversikt</span><span style="font-weight:500">Rediger</span></div>
<div class="scroll" style="padding-top:106px">
<div class="large" style="font-size:34px">Båten</div>
<div class="t2" style="margin-top:4px">Båt · Bjørvika, Oslo</div>
<div style="margin-top:18px;background:var(--redTint);border-radius:16px;padding:16px 18px;display:flex;gap:14px;align-items:center">${ico.red(36)}<div><div style="font-size:22px;font-weight:700;letter-spacing:-.02em;color:var(--redInk)">Rødt</div><div style="font-size:15px;margin-top:1px">Tiltak er sterkt anbefalt</div></div></div>
<div class="cap" style="margin-top:24px">Varsler</div>
<div class="list">
<div class="row ic">${ico.red(24)}<div><div class="t1">Stormflo</div><div class="t2"><span class="lv r">Rødt</span> · I kveld 18–23</div></div></div>
<div class="row ic">${ico.yel(24)}<div><div class="t1">Sterk vind</div><div class="t2"><span class="lv y">Gult</span> · Kommer lørdag 09–15</div></div></div>
</div>
<div class="list" style="margin-top:16px">
<div class="row" style="justify-content:space-between"><span style="font-size:17px">Status</span><span class="sec" style="font-size:17px">Overvåkes · 14:32</span></div>
<div class="row" style="justify-content:space-between"><span style="font-size:17px">Overvåker 4 situasjoner</span>${ico.chev}</div>
</div>
<div style="margin-top:16px;height:150px;border-radius:14px;position:relative;overflow:hidden">${mapSvg(361,150,`<g transform="translate(180.5 62)"><path d="M0 32s13-12 13-22a13 13 0 10-26 0c0 10 13 22 13 22z" fill="var(--label)"/><circle cy="10" r="4.5" fill="var(--card)"/></g>`)}</div>
</div>`);
}

function varsel(){
  const ck=t=>`<div style="display:flex;gap:12px;align-items:flex-start;font-size:17px;line-height:1.3"><svg width="22" height="22" viewBox="0 0 22 22" style="margin-top:0"><circle cx="11" cy="11" r="9.5" fill="none" stroke="#8E8E93" stroke-width="1.6"/></svg><span>${t}</span></div>`;
  return frame(`${status}<div class="nav"><span style="display:flex;gap:6px;align-items:center">${ico.back}Båten</span></div>
<div class="scroll" style="padding-top:100px;padding-bottom:0">
<div style="display:flex;gap:8px;align-items:center">${ico.red(22)}<span class="lv r" style="font-size:17px">Rødt nivå</span></div>
<div style="font-size:28px;font-weight:700;letter-spacing:-.025em;line-height:1.15;margin-top:10px">Stormflo, Indre Oslofjord</div>
<div class="t2" style="margin-top:8px">03.12 18:00–23:00 · MET: oransje</div>
<div style="font-size:17px;line-height:1.38;margin-top:16px">Vannstanden ventes å stige om lag 1,5 m over normalen. Lavtliggende områder ved sjøen kan oversvømmes.</div>
<div class="cap" style="margin-top:24px;padding:0 0 12px">Anbefalte tiltak</div>
<div style="display:flex;flex-direction:column;gap:12px">${ck('Flytt båten til skjermet havn')}${ck('Doble fortøyningene')}${ck('Ta løst utstyr med i land')}</div>
<div style="margin-top:20px;background:var(--redTint);border-radius:14px;padding:14px 16px;font-size:15px;line-height:1.35"><b style="color:var(--redInk)">Råd for Båten</b><br>Fortøy med ekstra slakk, så båten følger vannstanden opp.</div>
<div style="margin-top:16px;font-size:15px"><span class="blue">varsom.no</span> <span class="sec">·</span> <span class="blue">yr.no</span></div>
<div style="margin-top:8px;font-size:15px;font-weight:600;line-height:1.35">Ved fare for liv og helse: ring 110, 112 eller 113.</div>
</div>
<div style="position:absolute;left:0;right:0;bottom:0;padding:14px 16px 30px;background:var(--tab);backdrop-filter:blur(24px) saturate(180%);border-top:.5px solid var(--sep);z-index:20">
<div class="btn">Mottatt</div><div style="text-align:center;font-size:12px;color:var(--sec);margin-top:10px">Data fra MET og NVE · Oppdatert 14:32</div></div>`);
}

function lock(){
  const m=(t,w)=>`<div style="padding:15px 20px;font-size:17px;font-weight:${w};letter-spacing:-.01em;position:relative;color:#fff">${t}</div>`;
  const html=frame(`${status}<div style="position:absolute;inset:0;background:radial-gradient(120% 70% at 20% 0%,#3b4b8f 0%,#1e2350 45%,#0b0d1f 100%)"></div>
<div style="position:absolute;top:96px;left:0;right:0;text-align:center;color:#fff"><div style="font-size:19px;font-weight:500;opacity:.85">torsdag 3. desember</div><div style="font-size:92px;font-weight:600;letter-spacing:-.04em;line-height:1;margin-top:2px">14:32</div></div>
<div style="position:absolute;top:330px;left:12px;right:12px;color:#fff">
<div style="background:rgba(60,60,70,.62);backdrop-filter:blur(30px);border-radius:24px;padding:14px 16px;display:flex;gap:12px">
<div style="width:38px;height:38px;border-radius:9px;background:#CC0016;display:flex;align-items:center;justify-content:center;flex:none"><svg width="24" height="24" viewBox="0 0 24 24"><polygon points="8,2 16,2 22,8 22,16 16,22 8,22 2,16 2,8" fill="#fff"/><rect x="11" y="6.5" width="2" height="7.5" rx="1" fill="#CC0016"/><circle cx="12" cy="17.4" r="1.2" fill="#CC0016"/></svg></div>
<div style="flex:1"><div style="display:flex;justify-content:space-between;font-size:13px;opacity:.85"><span>VARSLINGSAPP</span><span>nå</span></div>
<div style="font-size:16px;font-weight:600;margin-top:3px;letter-spacing:-.01em">Rødt varsel: Stormflo – Båten</div>
<div style="font-size:15px;margin-top:2px;opacity:.9">Indre Oslofjord i kveld 18–23. Tiltak er sterkt anbefalt.</div>
<div style="margin-top:8px;font-size:12px;font-weight:600;display:inline-block;padding:3px 9px;border-radius:10px;background:rgba(255,255,255,.2)">Tidssensitivt</div></div></div>
<div style="margin-top:10px;margin-left:40px;width:260px;background:rgba(50,50,60,.72);backdrop-filter:blur(30px);border-radius:16px;overflow:hidden">
${m('Mottatt',600)}<div style="height:.5px;background:rgba(255,255,255,.2)"></div>${m('Åpne varsel',400)}<div style="height:.5px;background:rgba(255,255,255,.2)"></div>${m('Demp i 1 time',400)}</div></div>`,'dark');
  return html.replace('background:var(--bg)','background:#000');
}

function legg(){
  return frame(`${status}<div class="nav"><span style="display:flex;gap:6px;align-items:center">${ico.back}Tilbake</span><span class="sec" style="font-size:15px">Steg 2 av 3</span></div>
<div class="scroll" style="padding-top:106px">
<div class="large" style="font-size:30px">Hvor er Bjørnvika?</div>
<div class="list" style="margin-top:18px"><div class="row" style="gap:10px;padding:12px 14px"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="#8E8E93" stroke-width="2" stroke-linecap="round"><circle cx="7.5" cy="7.5" r="5.5"/><path d="M12 12l4 4"/></svg><span style="font-size:17px;letter-spacing:-.02em;white-space:nowrap">69°18'51.5"N 16°07'09.8"E</span></div></div>
<div style="display:flex;gap:8px;margin:10px 4px 0;font-size:13px;line-height:1.35;color:var(--sec)"><svg width="14" height="14" viewBox="0 0 24 24" style="margin-top:2px"><circle cx="12" cy="12" r="11" fill="#8E8E93"/><path d="M7.5 12.3l3 3 6-6.4" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Tolket som 69.31431, 16.11939 (grader, minutter og sekunder)</span></div>
<div style="margin-top:16px;height:350px;border-radius:16px;position:relative;overflow:hidden">${mapSvg(361,350,`<polygon points="95,110 215,80 290,150 250,250 130,265 80,190" fill="#0063D1" fill-opacity=".22" stroke="#0063D1" stroke-width="2.5" stroke-linejoin="round"/>${[[95,110],[215,80],[290,150],[250,250],[130,265],[80,190]].map(p=>`<circle cx="${p[0]}" cy="${p[1]}" r="6" fill="#fff" stroke="#0063D1" stroke-width="2.5"/>`).join('')}`)}
<div style="position:absolute;left:10px;top:10px;display:flex;background:var(--tab);backdrop-filter:blur(20px);border-radius:10px;padding:3px;font-size:14px;font-weight:500"><span style="padding:6px 14px;color:var(--sec)">Punkt</span><span style="padding:6px 14px;border-radius:8px;background:var(--card);font-weight:600;box-shadow:0 1px 3px #0003">Område</span></div>
<div style="position:absolute;right:10px;top:10px;background:var(--tab);backdrop-filter:blur(20px);border-radius:10px;padding:9px 12px;font-size:14px;font-weight:500;color:var(--blue)">Polygon ⌄</div></div>
<div style="margin-top:12px;font-size:15px;color:var(--sec);text-align:center">Areal 12.4 km² av maks 2500 km²</div>
</div>
<div style="position:absolute;left:16px;right:16px;bottom:34px"><div class="btn">Fortsett</div></div>`);
}

const screens = [
  ['01-oversikt-lys', oversikt(false), 'Oversikt (lys): ett nivå per objekt'],
  ['02-oversikt-moerk', oversikt(true), 'Oversikt (mørk)'],
  ['03-objekt', objekt(), 'Objekt: nivå, varsler, status'],
  ['04-varsel', varsel(), 'Varsel: det viktigste, og «Mottatt»'],
  ['05-laaseskjerm', lock(), 'Låseskjerm: varsel og «Mottatt»'],
  ['06-legg-til-objekt', legg(), 'Legg til objekt: ett smart felt'],
];

(async()=>{
  const b = await chromium.launch();
  const ctx = await b.newContext({viewport:{width:417,height:876},deviceScaleFactor:2});
  const p = await ctx.newPage();
  for (const [n,h] of screens){
    fs.writeFileSync(path.join(OUT,n+'.html'),h);
    await p.goto('file://'+path.join(OUT,n+'.html'));
    await p.evaluate(()=>document.fonts.ready);
    await p.screenshot({path:path.join(OUT,n+'.png'),omitBackground:true});
  }
  const ov = `<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box;margin:0}body{font-family:Inter,sans-serif;background:#E9E9EE;padding:56px 48px 52px;width:2698px}
h1{font-size:44px;letter-spacing:-.03em;font-weight:700;color:#111}p.s{font-size:20px;color:#55555a;margin:8px 0 40px}
.g{display:flex;gap:20px}.c{width:417px}.c img{width:417px;height:876px;display:block}.c div{font-size:18px;color:#222;text-align:center;margin-top:16px;line-height:1.35;padding:0 8px}</style>
<h1>Varslingsapp – minimalistisk iOS-utkast</h1><p class="s">Ett nivå per objekt, tre faner, tydelige handlinger. Rødt og gult bare der det er varsel, blått bare for handlinger.</p>
<div class="g">${screens.map(([n,,c])=>`<div class="c"><img src="${n}.png"><div>${c}</div></div>`).join('')}</div>`;
  fs.writeFileSync(path.join(OUT,'overview.html'),ov);
  const q = await (await b.newContext({viewport:{width:2698,height:1200},deviceScaleFactor:1.5})).newPage();
  await q.goto('file://'+path.join(OUT,'overview.html'));
  await q.waitForTimeout(300);
  await q.screenshot({path:path.join(OUT,'00-oversikt-alle.png'),fullPage:true});
  await b.close();
})();
