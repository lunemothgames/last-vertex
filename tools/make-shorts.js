// Renders short vertical clips (1080x1920, 30 fps, game sound) for TikTok / YouTube Shorts / Instagram Reels
// into store/video/shorts/<name>-<lang>.mp4. Each clip opens with a hook line, shows one thing, ends on a short store card.
// Usage:  npm run build  →  node tools/make-shorts.js [name|all] [tr|en|all]      (default: all tr)
// Honest play: the player save matches the tier it plays (T4, best wave 38; the clips play waves 29-33, where this save
// really holds), health is NOT held up, and the script prints deaths / lowest health / enemies at the perimeter per clip.
// Cuts that skip time are hard cuts, never sped up. Same virtual clock as make-promo-video.js.
const fs=require('fs'),os=require('os'),path=require('path'),{spawn,execFileSync}=require('child_process');
const puppeteer=require('puppeteer-core');
const FFMPEG=require('ffmpeg-static');
const root=path.join(__dirname,'..'),outDir=path.join(root,'store','video','shorts');
const BROWSER=process.env.CHROME_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const GAME='file:///'+path.join(root,'index.html').replace(/\\/g,'/');
const FPS=30;

const TEXT={
  tr:{
    boss:['BOSS GELDİ.','KAÇ SANİYE DAYANIR?'],bossWin:'BOSS GİTTİ ✓',
    grow:['İLK OYUN...','...BİRAZ GELİŞTİRİNCE'],growSub:'HER OYUNDA DAHA GÜÇLÜ',
    gacha:['10\'LU DÖVME ÇEKİLİŞİ','DESTANSI ÇIKACAK MI?'],gachaEnd:['DESTANSI: ŞOK DALGASI!','31 DÖVMEDEN BİRİ'],
    bomb:['KALABALIK MI?','TEK DOKUNUŞ.'],bombEnd:'BOMBALAR · YILDIRIM · DONDURMA',
    survive:['BU ÜÇGEN KAÇ DALGA DAYANIR?','TAHMİNİNİ YAZ'],wave:'{0}. DALGA',surviveEnd:['{0}. DALGADA DÜŞTÜ.','SEN DAHA İLERİ GİDEBİLİR MİSİN?'],
    end:['LAST VERTEX','GOOGLE PLAY\'DE ÜCRETSİZ'],
  },
  en:{
    boss:['THE BOSS IS HERE.','HOW LONG WILL IT LAST?'],bossWin:'BOSS DOWN ✓',
    grow:['FIRST RUN...','...A FEW UPGRADES LATER'],growSub:'STRONGER EVERY RUN',
    gacha:['10x TATTOO PULL','WILL A MYTHIC DROP?'],gachaEnd:['MYTHIC: SHOCKWAVE!','ONE OF 31 TATTOOS'],
    bomb:['TOO MANY ENEMIES?','ONE TAP.'],bombEnd:'BOMBS · LIGHTNING · FREEZE',
    survive:['HOW MANY WAVES CAN IT SURVIVE?','GUESS IN THE COMMENTS'],wave:'WAVE {0}',surviveEnd:['FELL AT WAVE {0}.','CAN YOU GO FURTHER?'],
    end:['LAST VERTEX','FREE ON GOOGLE PLAY'],
  },
};

const DONE=Object.fromEntries(['play','shop','buy','again','help','freeink','tattoo','summon','equip','bomb','bombequip','quests','tier','theme','themepick','weekly'].map(k=>[k,1]));
const HINTS=Object.fromEntries(['menu','start','breach','drops','hud','shop','tattoo','quests','tier','target','active'].map(k=>[k,1]));
// a mid-game player whose real frontier is Tier 4 wave ~35-38 (measured 2026-12-06: full health through wave 33, hurt from late wave 34)
const SAVE={coins:4.2e7,gems:340,tier:4,tierBest:{1:78,2:62,3:51,4:38},tatSlots:4,themesOwned:['ice'],
  perm:{damage:520,fireRate:70,maxHp:480,regen:380,defense:180,thorns:90,critChance:90,critMult:60,multishot:70,bounce:40,range:35,
    pierce:20,coinMult:150,lootChance:60,bounty:40,gameSpeed:8,offline:10},
  tatCol:{attack_power:{lv:5,copies:2},twin:{lv:3,copies:1},nova:{lv:4,copies:0},arc:{lv:2,copies:3},crit_mult:{lv:4,copies:1},overdrive:{lv:3,copies:0},
    max_hp:{lv:5,copies:0},regen:{lv:3,copies:2},coin_mult:{lv:4,copies:1},frost:{lv:2,copies:0},aegis:{lv:1,copies:0},thorns:{lv:3,copies:0},
    logic_bomb:{lv:3,copies:1},goo_bomb:{lv:2,copies:0}},
  equipped:['twin','arc','overdrive','logic_bomb'],
  fxAsked:1,settings:{fx:'high',target:0},coach:DONE,hints:HINTS,qNextDaily:Date.now()+3e6,qNextWeekly:Date.now()+8e7};

const VIRTUAL_CLOCK=`(()=>{
  const t0=Date.now();let vt=t0;const raf=[];
  window.Capacitor={isNativePlatform:()=>true,Plugins:{}};
  window.__rec=false;window.__rf=0;const vtimers=[];let vid=0;
  window.AudioContext=window.webkitAudioContext=function(){
    const real=new OfflineAudioContext(2,44100*40,44100);window.__off=real;
    return new Proxy(real,{get(t,k){if(k==='currentTime')return window.__rf/${FPS};if(k==='state')return'running';if(k==='resume')return()=>Promise.resolve();
      const v=t[k];return typeof v==='function'?v.bind(t):v;}});
  };
  const rst=window.setTimeout.bind(window),rct=window.clearTimeout.bind(window);
  window.setTimeout=(fn,ms,...a)=>{if(fn===window.scheduleNote||fn===window.playPad){vtimers.push({id:++vid,at:window.__rf*1000/${FPS}+(ms||0),fn:()=>fn(...a)});return -vid;}return rst(fn,ms,...a);};
  window.clearTimeout=id=>{if(id<0){const i=vtimers.findIndex(x=>x.id===-id);if(i>=0)vtimers.splice(i,1);return;}rct(id);};
  Date.now=()=>vt;performance.now=()=>vt-t0;
  window.requestAnimationFrame=cb=>{raf.push(cb);return raf.length;};window.cancelAnimationFrame=()=>{};
  window.__step=(n=1)=>{for(let i=0;i<n;i++){vt+=1000/${FPS};raf.splice(0).forEach(cb=>{try{cb(vt-t0);}catch(e){console.error(e);}});
    if(window.__rec){window.__rf++;const now=window.__rf*1000/${FPS};for(const x of vtimers.filter(x=>x.at<=now)){vtimers.splice(vtimers.indexOf(x),1);try{x.fn();}catch(e){console.error(e);}}}}};
})();`;

// in-page helpers (strings: they run in the page)
const PAGE_HELPERS=`
  window.__realDeath=triggerDeath;window.__deaths=0;window.__minH=1;window.__maxNear=0;
  window.triggerDeath=()=>{__deaths++;hp=stats().maxHp;};          // safety only: it is counted and must stay 0
  window.__watch=()=>{if(state!==ST.PLAY)return;__minH=Math.min(__minH,hp/stats().maxHp);
    __maxNear=Math.max(__maxNear,enemies.filter(e=>e.hp>0&&e.y>GH*(LINE_FRAC-.05)).length);};
  // the densest spot of the field (for a bomb throw): the enemy with the most others close by
  window.__crowd=(rr)=>{const R=GW*rr;let best=null,bn=-1;
    for(const e of enemies){if(e.hp<=0||e.y<GH*.18||e.y>GH*(LINE_FRAC-.04))continue;
      const n=enemies.filter(o=>o.hp>0&&Math.hypot(o.x-e.x,o.y-e.y)<R).length;if(n>bn){bn=n;best=e;}}
    return best?{x:best.x,y:best.y,n:bn}:null;};
  window.__bomb=(id)=>{const c=__crowd(.16);if(!c||(actCD[id]||0)>0)return 0;useActive(id);throwBomb(c.x,c.y);return c.n;};
  window.__onField=()=>enemies.filter(e=>e.hp>0&&e.y>GH*.12&&e.y<GH*(LINE_FRAC-.02)).length;
`;

async function render(b,name,lang){
  const p=await b.newPage();p.on('pageerror',e=>console.log('page error:',e.message));
  await p.setViewport({width:360,height:640,deviceScaleFactor:3,isMobile:true});
  await p.evaluateOnNewDocument(VIRTUAL_CLOCK);
  const cdp=await p.createCDPSession();await cdp.send('Animation.enable');
  const S={...SAVE,settings:{...SAVE.settings,lang,langV2:1}};
  if(name==='bomb'){S.tatSlots=5;S.equipped=['twin','arc','nova','logic_bomb','goo_bomb'];}
  await p.goto(GAME);await p.evaluate(s=>{saveLocked=true;localStorage.setItem('tt3',JSON.stringify(s));},S);
  await p.reload();await p.evaluate(()=>{__step(60);toast=()=>{};});
  await new Promise(r=>setTimeout(r,300));await p.evaluate(()=>{for(const id of ['splash','boot']){const e=document.getElementById(id);if(e)e.dispatchEvent(new Event('pointerdown'));}});
  await new Promise(r=>setTimeout(r,900));
  await p.evaluate(()=>{const real=snd;window.snd=t=>{if(window.__rec)real(t);};window.__rec=true;});
  await p.evaluate(()=>{let r=777;Math.random=()=>{r=(r*16807)%2147483647;return r/2147483647;};});
  await p.evaluate(PAGE_HELPERS);
  // caption: a big hook line (+ optional small line) in the safe zone below the app's top bar and above the side buttons
  await p.evaluate(()=>{
    const d=document.createElement('div');d.id='pcap';
    d.style.cssText="position:fixed;left:0;right:0;z-index:100;display:none;text-align:center;padding:10px 10px 8px;"+
      "font-family:'VT323',monospace;line-height:1;letter-spacing:.05em;color:#f0f9ff;background:rgba(2,5,11,.82);"+
      "text-shadow:0 0 12px rgba(159,216,255,.9);border-top:1px solid #4a7aa0;border-bottom:1px solid #4a7aa0;pointer-events:none";
    d.innerHTML='<div id="pcapA"></div><div id="pcapB" style="margin-top:6px;color:#ffd166;text-shadow:0 0 10px rgba(255,209,102,.7)"></div>';
    document.body.appendChild(d);
  });
  const cap=(a,b2='',top='15%')=>p.evaluate((a,b2,top)=>{const d=document.getElementById('pcap');
    if(!a&&!b2){d.style.display='none';return;}
    const A=document.getElementById('pcapA'),B=document.getElementById('pcapB');
    A.textContent=a||'';B.textContent=b2||'';A.style.display=a?'block':'none';B.style.display=b2?'block':'none';
    d.style.top=top;d.style.display='block';
    for(let fs=46;fs>22;fs-=2){A.style.fontSize=fs+'px';A.style.whiteSpace='nowrap';if(A.scrollWidth<=344)break;}
    for(let fs=30;fs>16;fs-=2){B.style.fontSize=fs+'px';B.style.whiteSpace='nowrap';if(B.scrollWidth<=344)break;}},a,b2,top);

  const file=path.join(outDir,`${name}-${lang}.mp4`),silent=path.join(os.tmpdir(),`lv-short-${name}-${lang}-silent.mp4`),wav=path.join(os.tmpdir(),`lv-short-${name}-${lang}.wav`);
  const ff=spawn(FFMPEG,['-y','-loglevel','error','-f','image2pipe','-framerate',String(FPS),'-c:v','mjpeg','-i','-',
    '-c:v','libx264','-pix_fmt','yuv420p','-preset','medium','-crf','18','-movflags','+faststart',silent],{stdio:['pipe','inherit','inherit']});
  const done=new Promise((res,rej)=>ff.on('close',c=>c?rej(new Error('ffmpeg exit '+c)):res()));
  let n=0,tSpan=Date.now();
  async function frame(each){
    await p.evaluate(()=>{__step(1);__watch();});
    if(each)await p.evaluate(each);
    const buf=await p.screenshot({type:'jpeg',quality:90,optimizeForSpeed:true});
    if(!ff.stdin.write(buf))await new Promise(r=>ff.stdin.once('drain',r));
    if(++n%15===0){const ms=(Date.now()-tSpan)/15;tSpan=Date.now();await cdp.send('Animation.setPlaybackRate',{playbackRate:Math.min(1,(1000/FPS)/ms)});}
  }
  const frames=async(k,at={})=>{for(let i=0;i<k;i++)await frame(at[i]);};
  // skip time (not recorded) until cond holds or max frames passed; the health watch keeps running
  const until=(cond,max)=>p.evaluate((cond,max)=>{const f=new Function('return ('+cond+')');__rec=false;let i=0;for(;i<max&&!f();i++){__step(1);__watch();}__rec=true;return i;},cond,max);
  const T=TEXT[lang];
  const endCard=async()=>{await p.evaluate(()=>{state=ST.MENU;enemies=[];renderMenu();});await cap(T.end[0],T.end[1],'31%');await frames(45);};
  const info={};

  if(name==='boss'){
    const BW=+(process.env.BOSS_WAVE||29);
    await p.evaluate(w=>{startRun(false);waveNum=w;waveTimer=.01;},BW);
    await until('enemies.some(e=>e.boss&&e.y>GH*.16)',1800);
    await p.evaluate(()=>{textParticles=[];});
    await cap(T.boss[0],T.boss[1],'58%');
    await frames(75,{20:()=>useActive('overdrive')});
    await cap(null);
    await frames(45,{5:()=>{const bo=enemies.find(e=>e.boss);if(bo){useActive('logic_bomb');throwBomb(bo.x,bo.y);}}});
    // hard cut to the end of the fight if it runs long
    info.skipped=await until('!enemies.some(e=>e.boss&&e.hp>0)||enemies.some(e=>e.boss&&e.hp<e.maxHp*.15)',5400);
    let k=0;while(k<300&&await p.evaluate(()=>enemies.some(e=>e.boss&&e.hp>0))){await frame();k++;}
    info.bossAlive=await p.evaluate(()=>enemies.some(e=>e.boss&&e.hp>0));
    await cap(T.bossWin,'','58%');await frames(40);
    await endCard();
  }
  else if(name==='survive'){
    // one real run from wave 31 to its real end: hard cuts between the moments, health never touched
    await p.evaluate(()=>{startRun(false);waveNum=31;waveTimer=.01;});
    await until('__onField()>=10',900);
    await p.evaluate(()=>{textParticles=[];});
    await cap(T.survive[0],T.survive[1]);
    await frames(85,{25:()=>useActive('overdrive')});
    const W=async()=>{const w=await p.evaluate(()=>waveNum);await cap(T.wave.replace('{0}',w),'','15%');};
    await until('waveNum>=33&&__onField()>=10',4000);
    await W();await frames(50);
    await until('hp<stats().maxHp*.55',9000);
    await W();await frames(50,{10:()=>__bomb('logic_bomb')});
    info.deathsBefore=await p.evaluate(()=>__deaths);
    await p.evaluate(()=>{window.triggerDeath=__realDeath;});
    await until('hp<stats().maxHp*.22',9000);
    await W();
    let k=0;while(k<400&&await p.evaluate(()=>state===ST.PLAY)){await frame();k++;}
    info.fellAt=await p.evaluate(()=>runWave);info.died=await p.evaluate(()=>state!==ST.PLAY);
    await cap(null);await frames(30);
    await cap(T.surviveEnd[0].replace('{0}',info.fellAt),T.surviveEnd[1],'40%');await frames(60);
    await endCard();
  }
  else if(name==='grow'){
    // part 1: a brand-new player (no upgrades, no tattoos, Tier 1 wave 1)
    await p.evaluate(()=>{window.__strong=JSON.parse(JSON.stringify(save));save.perm={};save.equipped=[];save.tier=1;save.coins=0;save.gems=0;startRun(false);});
    await until('__onField()>=2',600);
    await cap(T.grow[0]);
    await frames(80);
    // part 2: the same game with this save's real upgrades, Tier 4
    await p.evaluate(()=>{state=ST.MENU;Object.assign(save,__strong);startRun(false);waveNum=31;waveTimer=.01;});
    await until('__onField()>=12',1500);
    await p.evaluate(()=>{textParticles=[];});
    await cap(T.grow[1]);
    await frames(150,{15:()=>useActive('overdrive'),70:()=>__bomb('logic_bomb')});
    await cap(T.growSub,'','15%');await frames(45);
    await endCard();
  }
  else if(name==='gacha'){
    const PULL=[['frost',{lv:2}],['luck',{lv:2}],['ricochet',{isNew:1,lv:1}],['regen',{lv:3}],['crit_mult',{leveled:1,lv:5}],
      ['max_hp',{lv:5}],['shockwave',{isNew:1,lv:1}],['attack_power',{leveled:1,lv:6}],['thorns',{lv:3}],['coin_mult',{lv:4}]];
    await p.evaluate(()=>{state=ST.MENU;openTattoos();});
    await cap(T.gacha[0],T.gacha[1],'62%');
    await frames(40);await cap(null);
    await p.evaluate(g=>showGachaResults(g.map(([id,r])=>({t:TT[id],isNew:false,leveled:false,...r}))),PULL);
    await frames(150);
    await cap(T.gachaEnd[0],T.gachaEnd[1],'62%');await frames(50);
    await p.evaluate(()=>{$('gachaOverlay').classList.remove('show');closeTattoos();});
    await endCard();
  }
  else if(name==='bomb'){
    await p.evaluate(()=>{startRun(false);waveNum=31;waveTimer=.01;});
    info.wait=await until('__onField()>=12&&(__crowd(.16)||{n:0}).n>=6',1500);
    await p.evaluate(()=>{textParticles=[];});
    await cap(T.bomb[0]);
    await frames(35);
    await cap(T.bomb[0],T.bomb[1]);
    const hits={};
    await frames(140,{5:async()=>{},10:()=>{window.__b1=__bomb('logic_bomb');},45:()=>{window.__b2=__bomb('goo_bomb');}});
    info.bombs=await p.evaluate(()=>[window.__b1,window.__b2]);
    await cap(T.bombEnd,'','15%');await frames(45);
    await endCard();
  }
  Object.assign(info,await p.evaluate(()=>({deaths:__deaths,minHealth:+__minH.toFixed(2),maxAtPerimeter:__maxNear})));

  console.log(name,lang,JSON.stringify(info));
  ff.stdin.end();await done;
  const secs=n/FPS;
  const b64=await p.evaluate(async fps=>{
    const buf=await __off.startRendering(),len=Math.min(buf.length,Math.ceil((__rf/fps+.5)*44100)),L=buf.getChannelData(0),R=buf.getChannelData(1);
    const out=new Uint8Array(44+len*4),dv=new DataView(out.buffer),w=(o,s)=>[...s].forEach((c,i)=>dv.setUint8(o+i,c.charCodeAt(0)));
    w(0,'RIFF');dv.setUint32(4,36+len*4,true);w(8,'WAVEfmt ');dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,2,true);dv.setUint32(24,44100,true);dv.setUint32(28,44100*4,true);dv.setUint16(32,4,true);dv.setUint16(34,16,true);w(36,'data');dv.setUint32(40,len*4,true);
    for(let i=0;i<len;i++){dv.setInt16(44+i*4,Math.max(-1,Math.min(1,L[i]))*32767,true);dv.setInt16(46+i*4,Math.max(-1,Math.min(1,R[i]))*32767,true);}
    let s='';for(let i=0;i<out.length;i+=32768)s+=String.fromCharCode.apply(null,out.subarray(i,i+32768));return btoa(s);
  },FPS);
  fs.writeFileSync(wav,Buffer.from(b64,'base64'));
  execFileSync(FFMPEG,['-y','-loglevel','error','-i',silent,'-i',wav,'-map','0:v','-map','1:a','-c:v','copy','-af',`loudnorm=I=-14:TP=-1.5:LRA=11,afade=t=out:st=${(secs-.6).toFixed(2)}:d=0.6`,'-c:a','aac','-b:a','160k','-shortest','-movflags','+faststart',file]);
  fs.rmSync(silent,{force:true});fs.rmSync(wav,{force:true});
  await p.close();
  console.log(`wrote ${path.relative(root,file).replace(/\\/g,'/')} (${secs.toFixed(1)} s) ${JSON.stringify(info)}`);
}

const NAMES=['survive','boss','grow','gacha','bomb'];
(async()=>{
  const a=process.argv[2]||'all',l=process.argv[3]||'tr';
  const names=a==='all'?NAMES:a.split(','),langs=l==='all'?Object.keys(TEXT):l.split(',');
  fs.mkdirSync(outDir,{recursive:true});
  const env={...process.env};delete env.__COMPAT_LAYER;
  const b=await puppeteer.launch({executablePath:BROWSER,headless:true,env});
  for(const lang of langs)for(const name of names)await render(b,name,lang);
  await b.close();
})();
