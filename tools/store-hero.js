// The first two store screenshots (used by make-store-art.js): full-bleed battle moments with a big two-line title.
// Honest play, same rule as make-shorts.js: its mid-game save (T4, frontier wave ~35-38), waves 30-32, health and enemies untouched.
//   run  = a crowd caught in a bomb's chain blast · boss = the enraged boss firing its beam at the triangle
// Only the overlay buttons are hidden and the floating numbers thinned; the picture is brightened a little in the composition.
const fs=require('fs'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,'make-shorts.js'),'utf8');
const {SAVE,VIRTUAL_CLOCK,PAGE_HELPERS}=new Function('const FPS=30;'+src.slice(src.indexOf('const DONE='),src.indexOf('async function render('))+';return {SAVE,VIRTUAL_CLOCK,PAGE_HELPERS};')();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// seed 55 was the best of 8 tried for both (2026-12-25); after a balance change put more seeds back and look again. pick = which of the 6 frames
const SCENES={run:{wave:34,seeds:[55],pick:1},boss:{wave:30,seeds:[55],pick:0}};

async function openScene(b,game,seed,wave,lang){
  const p=await b.newPage();p.on('pageerror',e=>console.log('page error:',e.message));
  await p.setViewport({width:360,height:640,deviceScaleFactor:4,isMobile:true});await p.evaluateOnNewDocument(VIRTUAL_CLOCK);
  const S={...SAVE,settings:{...SAVE.settings,lang,langV2:1},tatSlots:5,equipped:['twin','arc','nova','logic_bomb','goo_bomb']};
  await p.goto(game);await p.evaluate(s=>{saveLocked=true;localStorage.setItem('tt3',JSON.stringify(s));},S);await p.reload();
  await p.evaluate(()=>{__step(60);toast=()=>{};});await sleep(300);
  await p.evaluate(()=>{for(const id of ['splash','boot']){const e=document.getElementById(id);if(e)e.dispatchEvent(new Event('pointerdown'));}});await sleep(900);
  await p.evaluate(s=>{let r=s;Math.random=()=>{r=(r*16807)%2147483647;return r/2147483647;};},seed);await p.evaluate(PAGE_HELPERS);
  await p.click('#mPlay');await p.evaluate(w=>{__step(20);waveNum=w-1;waveTimer=.01;},wave);
  return p;
}
// how good is this moment: enemies in the part of the picture the title leaves free; the boss scene also needs its beam
const SCORE=`window.__score=boss=>{const n=enemies.filter(e=>e.hp>0&&e.y>GH*.27&&e.y<GH*.74).length;if(!boss)return n;
  const bo=enemies.find(e=>e.boss&&e.hp>0);return bo&&bo.y>GH*.33&&bo.y<GH*.6&&beams.some(x=>x.life>.85)?n+1:0;}`;
// first pass finds each seed's best moment, second pass replays the best seed (seeded randomness + virtual clock = same play)
// and writes <dir>/hero-<name>.png (1440x2560)
async function heroShot(b,game,name,dir,lang='en'){
  const {wave,seeds,pick}=SCENES[name],boss=name==='boss';let best=null;
  for(const seed of seeds){
    const p=await openScene(b,game,seed,wave,lang);await p.evaluate(SCORE);
    const r=await p.evaluate(boss=>{let s=0,at=0;for(let i=1;i<=1300;i++){__step(1);__watch();if(__deaths)break;const v=__score(boss);if(v>s){s=v;at=i;}}return {s,at};},boss);
    console.log(name,'seed',seed,JSON.stringify(r));await p.close();
    if(r.s&&(!best||r.s>best.s))best={...r,seed};
  }
  if(!best)throw new Error('no good moment found for '+name);
  const p=await openScene(b,game,best.seed,wave,lang);
  const r=await p.evaluate((at,boss)=>{window.drawAdButton=()=>{};__step(at);const c=[__bomb('goo_bomb')];__step(boss?1:4);c.push(__bomb('logic_bomb'));__step(boss?1:4);
    window.__tidy=()=>{textParticles=textParticles.filter((t,i,a)=>!a.slice(0,i).some(o=>Math.abs(o.x-t.x)<GW*.16&&Math.abs(o.y-t.y)<GH*.05)).slice(-6);pickups=[];};__tidy();
    return {c,x:triX/GW};},best.at,boss);
  await p.addStyleTag({content:'#ui,#ui *{visibility:hidden!important}'});await sleep(150);
  await p.screenshot();   // the first screenshot blanks the canvas: throw it away, then draw on
  const files=[];
  for(let i=0;i<6;i++){await p.evaluate(()=>{__step(1);__tidy();});files.push(path.join(dir,`hero-${name}-${i}.png`));await p.screenshot({path:files[i]});}
  console.log('best',name,JSON.stringify(best),JSON.stringify(r));await p.close();
  return files[pick];
}

// page body + css for the composition: full-bleed picture, two-line title (second line in the scene's colour), optional small line
const HERO_CSS=`.hero{position:absolute;left:0;top:0;width:1080px;height:1920px;filter:brightness(1.45) saturate(1.35) contrast(1.05)}
  .shade{position:absolute;inset:0;background:linear-gradient(180deg,#02050b 0,#02050bf0 17%,#02050b00 34%)}
  .ht{position:absolute;left:0;right:0;top:64px;text-align:center;font-family:'VT323';line-height:.86;white-space:nowrap;letter-spacing:.02em}
  .ht div{display:table;margin:0 auto}
  .ht .a{color:#f0f9ff;text-shadow:0 0 30px rgba(159,216,255,.9),0 0 4px #f0f9ff}
  .ht .b{text-shadow:0 0 34px currentColor}
  .ht .c{font-family:'IBM Plex Mono';color:#cfeaff;line-height:1.2;margin-top:18px;letter-spacing:.02em}`;
const COL={run:'#7dffb8',boss:'#ff5c86'};
async function composeHero(b,name,[a,l2,small],imgFile,file,fontCss){
  const p=await b.newPage();await p.setViewport({width:1080,height:1920});
  await p.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${fontCss} html,body{margin:0;background:#02050b;width:1080px;height:1920px;overflow:hidden}${HERO_CSS}</style></head><body>
    <img class="hero" src="data:image/png;base64,${fs.readFileSync(imgFile).toString('base64')}"><div class="shade"></div>
    <div class="ht"><div class="a">${a}</div><div class="b" style="color:${COL[name]}">${l2}</div>${small?`<div class="c">${small}</div>`:''}</div></body></html>`,{waitUntil:'load'});
  await p.evaluate(async()=>{await Promise.all([document.fonts.load('100px VT323','AÜĞİŞ'),document.fonts.load("40px 'IBM Plex Mono'",'Aüğış')]).catch(()=>{});
    for(const e of document.querySelectorAll('.ht div'))for(let f=e.className==='c'?50:230;f>30;f-=2){e.style.fontSize=f+'px';if(e.offsetWidth<=1000)break;}
    await document.fonts.ready;});
  await p.screenshot({path:file});await p.close();
}
module.exports={heroShot,composeHero};
