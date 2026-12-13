/* ============================================================
   打工人摸鱼模拟器 · Office Survivor  (v7 · 闯关闯到底版)
   开放办公室一排工位 + 老板巡逻 + 11 种反应 + 5 关渐进难度
   每日种子 / 段位星级 / 本机排行榜 / 无依赖可直投 GitHub Pages
   ============================================================ */
'use strict';

const $ = (id) => document.getElementById(id);
const clamp = (v,a,b) => Math.max(a,Math.min(b,v));

/* ---------- seeded RNG (每日挑战：全班同一序列) ---------- */
let _seed=12345;
function seedRng(s){_seed=(s>>>0)||1;}
function rnd(){ // xorshift32
  _seed^=_seed<<13;_seed^=_seed>>>17;_seed^=_seed<<5;
  return (_seed>>>0)/4294967296;
}
const chance=(p)=>rnd()<p;
const pick=(a)=>a[Math.floor(rnd()*a.length)];
function dailySeed(){const d=new Date();return d.getFullYear()*10000+(d.getMonth()+1)*100+d.getDate();}
let gameMode='daily'; // 'daily' | 'random'

const MIN_START=9*60, MIN_END=18*60;
const SPEED=6;                        // 全程约 90 秒
const PLAYER_IDX=2;
const PLAYER_X=(PLAYER_IDX+0.5)/6*100;

let S=null, narrTimer=null, toastTimer=null, fishTimer=null;
const heldKeys=new Set();

/* ============================================================ LEVELS ============================================================ */
const LEVELS=[
  // 节奏重排：前段更短、间隔更小（不再干等），后段窗口放宽、间隔拉长 → 曲线更平，不会「前慢后陡」
  {name:'摸鱼热身',   sub:'刚开工，老板还在喝咖啡',        gap:3600, dur:1.15, types:['switch','stash','duck','phone','freeze'],              speed:11, desc:'快速上手，别干等'},
  {name:'老板巡查',   sub:'他开始在不远处踱步了',          gap:3300, dur:1.08, types:['switch','stash','duck','phone','freeze','mash','excuse'],speed:13, desc:'新增「狂敲键盘」「找借口」'},
  {name:'午后高危',   sub:'午睡别过头，随时会回头',        gap:3050, dur:1.00, types:['switch','stash','duck','phone','freeze','mash','excuse','hold','scan'], speed:14.5,desc:'新增「咖啡淡定」「躲视线扫视」'},
  {name:'连环突袭',   sub:'一次不够，老板会连着来',        gap:2850, dur:0.94, types:['switch','stash','duck','phone','freeze','mash','excuse','hold','scan','chain'], speed:16, desc:'新增「连环反应」——两连击！'},
  {name:'下班前突击', sub:'最后 2 小时，老板开始收网',     gap:2700, dur:0.88, types:['switch','stash','duck','phone','freeze','mash','excuse','hold','scan','chain','catch'],speed:17.5,desc:'新增「接文件」——手速终极考验'},
];
// 关卡时长：前短后长（12/15/18/21/24 秒），更快进入高潮；总时长仍 90 秒
const LEVEL_MINS=[72,90,108,126,144];
const LEVEL_BOUNDS=(()=>{let s=0;return LEVEL_MINS.map(m=>(s+=m)+MIN_START);})();
function levelOf(t){for(let i=0;i<LEVEL_BOUNDS.length;i++)if(t<LEVEL_BOUNDS[i])return i;return LEVELS.length-1;}

/* ============================================================ REACTIONS (11) ============================================================ */
const RX={
  freeze:{emoji:'👀',title:'老板突然回头！',sub:'千万别动 —— 键盘、鼠标都不能碰',key:'放开手 · 手离鼠标',foot:'忍住！按键、点击、晃鼠标都会露馅',dur:1.7},
  switch:{emoji:'📱',title:'他在看你的屏幕！',sub:'立刻切回 Excel 装忙',key:'空格 / 点按钮',foot:'越快越像一直在认真工作',dur:2.1},
  mash:  {emoji:'⌨️',title:'老板站你背后！',sub:'左右交替狂敲键盘',key:'← → 交替',foot:'连按同一个键无效',dur:2.8},
  stash: {emoji:'🙈',title:'快把摸鱼的东西藏掉！',sub:'点对正在摸的那个',key:'点对应物品',foot:'点错＝当场被抓',dur:2.0},
  excuse:{emoji:'🗣️',title:'老板：你在干嘛？',sub:'挑一句最像在工作的',key:'1 2 3 选择',foot:'选错借口会掉信任',dur:2.7},
  duck:  {emoji:'🏃',title:'老板从侧面逼近！',sub:'往他来的反方向躲',key:'← / →',foot:'看他哪边来，就按反方向',dur:1.9},
  phone: {emoji:'📞',title:'假装接电话！',sub:'抢先点到冒出的电话',key:'点 📞',foot:'慢半拍就露馅了',dur:2.0},
  hold:  {emoji:'☕',title:'端起咖啡装淡定',sub:'按住，在绿区松手',key:'按住 → 绿区松开',foot:'太早太晚都不行，要精准',dur:2.3},
  scan:  {emoji:'👁️',title:'老板在扫视工位！',sub:'点没有红光的工位躲进去',key:'点安全工位',foot:'被红眼睛盯上的别点',dur:1.8},
  chain: {emoji:'⚡',title:'连环反应！两步都要快',sub:'先切屏，再狂敲键盘',key:'空格 → ←→',foot:'两步连做，慢一步就完蛋',dur:3.4},
  catch: {emoji:'📄',title:'接住老板扔来的文件！',sub:'文件乱跳，点中 3 次',key:'连点 3 次',foot:'手速终极考验',dur:2.6},
};

/* ============================================================ FISH / BANTS / GRADE ============================================================ */
const FISH=[
  {name:'刷 手机',emoji:'📱',screen:'📱',item:'📱'},
  {name:'偷看小说',emoji:'📖',screen:'📖',item:'📖'},
  {name:'偷吃零食',emoji:'🍪',screen:'🍪',item:'🍪'},
  {name:'聊 微信',emoji:'💬',screen:'💬',item:'📱'},
  {name:'喝 咖啡',emoji:'☕',screen:'☕',item:'☕'},
  {name:'发呆放空',emoji:'😑',screen:'🌙',item:'📱'},
];
const FISH_NAMES={'📱':'手机','📖':'小说','🍪':'零食','☕':'咖啡','📄':'文件'};
const BANTS=[
  '隔壁同事已经偷偷看了你三次。','走廊传来一阵脚步声，越来越近……',
  'Tony 端着咖啡，正朝这边踱过来。','你听见打印机响了，心里一紧。',
  '工位隔板后面，有人咳嗽了一声。','HR 群发：17:00 提交日报。你还没写。',
  '老板在会议室门口站住了，若有所思。','屏幕右下角弹出：老板已读不回。',
  '今天第 '+Math.floor(rnd()*8)+' 次提醒自己：别摸了。',
];
const GRADE={
  perfect:{ico:'⚡',label:'PERFECT!',cls:'grade-perfect',susp:-14,happy:+3,trust:+4,work:+8,combo:2,score:100},
  great:  {ico:'✅',label:'GREAT!',  cls:'grade-great',  susp:-9, happy:+1,trust:+2,work:+5,combo:1,score:70},
  good:   {ico:'🆗',label:'GOOD',    cls:'grade-good',   susp:-4, happy:0, trust:+1,work:+3,combo:1,score:40},
  miss:   {ico:'💥',label:'被抓包!', cls:'grade-miss',   susp:+24,happy:-12,trust:-13,work:0,combo:0,score:0},
};

/* ============================================================ GOALS / RANKS / ENDINGS ============================================================ */
const GOALS=[
  {k:'work',label:'KPI 进度',target:70,cmp:'>=',icon:'📊'},
  {k:'trust',label:'老板信任',target:60,cmp:'>=',icon:'🤝'},
  {k:'happy',label:'快乐值',target:30,cmp:'>=',icon:'😊'},
  {k:'susp',label:'危险度',target:55,cmp:'<=',icon:'👀'},
];
const goalMet=(g,v)=>g.cmp==='>='?v>=g.target:v<=g.target;
const goalStatus=()=>GOALS.map(g=>({...g,val:Math.round(S[g.k]),met:goalMet(g,S[g.k])}));
const RANKS=[
  {min:13,g:'S',label:'传说·摸鱼之神'},
  {min:10,g:'A',label:'优秀·老手'},
  {min:6, g:'B',label:'及格·实习生'},
  {min:0, g:'C',label:'危险·临时工'},
];
function rankOf(stars){return RANKS.find(r=>stars>=r.min)||RANKS[RANKS.length-1];}
const ENDINGS={
  confirm:{ico:'🎉',t:'转正成功！',line:'HR 发来邮件：恭喜你，正式成为全职员工。这一天的眼疾手快没有白费。'},
  legend: {ico:'👑',t:'传奇转正',line:'反应快到像开了挂，危险度全清零。没人知道你是怎么做到的，包括老板。'},
  master: {ico:'🏆',t:'摸鱼大师',line:'你用最少的工作换来了最多的快乐。可惜考核没过，转正名单里没有你。'},
  star:   {ico:'💼',t:'优秀但没转正',line:'表现漂亮，可惜差临门一脚。老板很喜欢你，但转正要全面达标。'},
  fox:    {ico:'🦊',t:'老狐狸',line:'你几乎没被抓到，但 KPI 惨淡——老板说你「很会藏」。'},
  ox:     {ico:'🐂',t:'天选牛马',line:'KPI 拉满了，代价是快乐见底。转正？考核说要全面达标。'},
  slacker:{ico:'🐟',t:'摆烂之王',line:'摸了一整天鱼，快乐拉满，工作挂零。明天继续当实习生吧。'},
  fired:  {ico:'📦',t:'实习提前结束',line:'被抓太多次，HR 让你明天不用来了。'},
  breakdown:{ico:'😭',t:'精神崩溃',line:'快乐归零。你决定辞职去云南开咖啡店。'},
  normal: {ico:'🥲',t:'普通打工人',line:'平平无奇的一天——考核没过，明天接着当实习生。'},
};

/* ============================================================ STORAGE ============================================================ */
const BOARD_KEY='office-survivor-board-v7';
const ACH_KEY='office-survivor-ach-v7';
function loadBoard(mode){try{const d=JSON.parse(localStorage.getItem(BOARD_KEY)||'{}');return d[mode]||[];}catch(e){return [];}}
function pushBoard(entry){
  try{
    const d=JSON.parse(localStorage.getItem(BOARD_KEY)||'{}');
    d[gameMode]=d[gameMode]||[];
    d[gameMode].push(entry);
    d[gameMode].sort((a,b)=>b.score-a.score);
    d[gameMode]=d[gameMode].slice(0,5);
    localStorage.setItem(BOARD_KEY,JSON.stringify(d));
  }catch(e){}
  return loadBoard(gameMode);
}
function loadAch(){try{return JSON.parse(localStorage.getItem(ACH_KEY)||'[]');}catch(e){return [];}}
function unlockAch(list){
  const got=loadAch(),fresh=list.filter(a=>!got.includes(a));
  if(fresh.length){try{localStorage.setItem(ACH_KEY,JSON.stringify([...got,...fresh]));}catch(e){}}
  return fresh;
}

/* ============================================================ HELPERS ============================================================ */
function fmtTime(m){const h=Math.floor(m/60),mm=Math.floor(m%60);return `${String(h).padStart(2,'0')}:${String(mm).padStart(2,'0')}`;}
function phaseOf(m){return m<600?'刚打卡':m<720?'上午摸鱼期':m<780?'午休黄金期':m<840?'午后犯困':m<960?'老板巡查期':m<1020?'下午茶':'下班倒计时';}
function toast(msg){const t=$('toast');t.textContent=msg;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),2000);}
function show(id){document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));$(id).classList.add('active');}
function floatVal(k,d){const el=$('f-'+k);if(!el||!d)return;el.textContent=(d>0?'+':'')+d;el.className='float '+(d>0?'up':'down');clearTimeout(el._t);el._t=setTimeout(()=>el.className='float',1000);}
let audioCtx=null,soundOn=true;
function initAudio(){try{const AC=globalThis.AudioContext||globalThis.webkitAudioContext;if(AC)audioCtx=new AC();}catch(e){}}
function tone(freq,dur,type,vol){if(!soundOn||!audioCtx)return;try{const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type=type||'square';o.frequency.value=freq||440;g.gain.value=vol||.04;o.connect(g);g.connect(audioCtx.destination);o.start();g.gain.exponentialRampToValueAtTime(.0001,audioCtx.currentTime+(dur||.08));o.stop(audioCtx.currentTime+(dur||.08));}catch(e){}}
function narrate(text){clearInterval(narrTimer);const el=$('situation-banner');el.textContent=text;el.classList.add('show');narrTimer=setTimeout(()=>el.classList.remove('show'),2300);}

/* ============================================================ SCENE ============================================================ */
const COLLEAGUES=['🧑‍💻','👩‍💻','🧑‍💻','👩‍💻','🧔‍♂️','👨‍💻'];
function buildCubicles(){
  const row=$('cubicles');row.innerHTML='';
  for(let i=0;i<6;i++){
    const me=i===PLAYER_IDX,sleeping=!me&&(i===1||i===4);
    const el=document.createElement('div');
    el.className='cubicle'+(me?' me':'')+(sleeping?' sleeping':'');el.dataset.i=i;
    const screen=me?'📱':(sleeping?'🌙':(i===0||i===3?'💻':'📄'));
    el.innerHTML=(me?'<div class="me-tag">你</div>':'')+(sleeping?'<div class="zzz">zZ</div>':'')+
      '<div class="part"></div><div class="monitor"><div class="screen'+((screen==='💻'||screen==='📄')?' work':'')+'">'+screen+'</div></div>'+
      '<div class="desk"></div><div class="keyboard"></div><div class="worker">'+COLLEAGUES[i]+'</div><div class="chair"></div>';
    row.appendChild(el);
  }
}
function setMyFish(f){
  const me=$('cubicles').children[PLAYER_IDX];
  me.querySelector('.screen').textContent=f.screen;
  $('fish-name').textContent=f.name;$('fish-emoji').textContent=f.emoji;S.fish=f;
}
function setAllPretend(on){
  [...$('cubicles').children].forEach((c,i)=>{
    if(i===PLAYER_IDX)return;
    c.classList.toggle('workbusy',on);
    if(on)c.classList.remove('sleeping');else if(i===1||i===4)c.classList.add('sleeping');
    const sc=c.querySelector('.screen');
    if(on){sc.textContent='💻';sc.classList.add('work');}
    else{sc.textContent=(i===1||i===4)?'🌙':(i===0||i===3?'💻':'📄');sc.classList.toggle('work',i===0||i===3);}
  });
}
function fitStage(){const stage=$('stage'),office=$('office');if(!stage||!office)return;const avail=stage.clientWidth;if(!avail)return;const s=Math.min(1,avail/920);office.style.zoom=s;stage.style.height=(430*s)+'px';}

/* ============================================================ RENDER ============================================================ */
function render(){
  if(!S)return;
  $('clock').textContent=fmtTime(S.time);$('wall-clock').textContent=fmtTime(S.time);$('phase').textContent=phaseOf(S.time);
  $('v-score').textContent=S.score;$('v-combo').textContent=S.combo;
  for(const k of ['work','trust','happy']){$('v-'+k).textContent=Math.round(S[k]);$('b-'+k).style.width=clamp(S[k],0,100)+'%';}
  const ds=document.querySelector('.danger-stat'),susp=$('v-susp');
  const lvl=S.susp<30?['safe','安全']:S.susp<55?['warn','被盯上']:S.susp<80?['hot','很危险']:['crit','马上爆炸'];
  susp.textContent=lvl[1];susp.className=lvl[0];$('b-susp').style.width=clamp(S.susp,0,100)+'%';
  if(ds){ds.classList.remove('safe','warn','hot','crit');ds.classList.add(lvl[0]);}
  $('office').classList.toggle('rage',S.susp>=70);
  const gs=goalStatus(),met=gs.filter(g=>g.met).length;
  $('goal-summary').textContent=met+' / 4 项达标'+(met===4?' · 可转正 ✓':'');
  gs.forEach(g=>{const chip=$('gc-'+g.k);if(!chip)return;chip.classList.toggle('ok',g.met);chip.classList.toggle('fail',!g.met);const b=chip.querySelector('b');if(b)b.textContent=Math.round(g.val)+'/'+g.target;});
  $('timeline-fill').style.width=clamp((S.time-MIN_START)/(MIN_END-MIN_START),0,1)*100+'%';
  const sky=$('sky');sky.className='sky '+(S.time<600?'day-morning':S.time<720?'day-noon':S.time<960?'day-afternoon':S.time<1020?'day-evening':'day-night');
  $('sun').style.bottom=Math.round(((S.time-MIN_START)/(MIN_END-MIN_START))*70)+'%';
  const L=LEVELS[S.level];
  $('level-badge').textContent='第 '+(S.level+1)+' 关';
  $('level-name').textContent=L.name;
  $('level-stars').textContent='⭐ '+S.stars.reduce((a,b)=>a+b,0)+' / 15';
  const dots=$('level-dots');
  if(dots.children.length!==LEVELS.length){dots.innerHTML='';for(let i=0;i<LEVELS.length;i++){const d=document.createElement('div');d.className='ldot';dots.appendChild(d);}}
  [...dots.children].forEach((d,i)=>{d.className='ldot'+(i<S.level?' done':i===S.level?' cur':'');});
}

/* ============================================================ BOSS PATROL ============================================================ */
function setBossPose(){
  const b=$('boss');b.style.left=S.boss.x+'%';
  b.classList.toggle('walking',S.boss.mode==='patrol'&&!S.rx);
  b.classList.toggle('watching',S.boss.mode==='watch'&&!!S.rx);
  const fig=$('boss-figure');if(fig)fig.style.transform=S.boss.dir<0?'scaleX(-1)':'none';
}
function tickBoss(dt){
  const b=S.boss;
  if(b.mode==='patrol'){
    b.x+=b.dir*dt*LEVELS[S.level].speed;
    if(b.x>=92){b.x=92;b.dir=-1;}
    if(b.x<=8){b.x=8;b.dir=1;}
  }
  setBossPose();
}

/* ============================================================ LEVEL PROGRESSION ============================================================ */
function starsFor(st){if(st.miss===0&&st.success>=3)return 3;if(st.miss<=1)return 2;if(st.miss<=2)return 1;return 0;}
function checkLevel(){
  const lv=levelOf(S.time);
  if(lv<=S.level)return;
  S.stars[S.level]=starsFor(S.levelStats);
  S.level=lv;S.levelStats={success:0,miss:0,perfect:0};
  showLevelIntro(lv);
  tone(880,.18,'sine',.06);setTimeout(()=>tone(1180,.25,'sine',.06),180);
  render();
}
function showLevelIntro(i){
  const L=LEVELS[i],el=$('level-intro');
  $('li-num').textContent='LEVEL '+(i+1);
  $('li-name').textContent=L.name;
  $('li-desc').textContent=L.desc+' · '+L.sub;
  el.classList.remove('hidden');
  el.style.animation='none';void el.offsetWidth;el.style.animation='';
  clearTimeout(showLevelIntro._t);
  showLevelIntro._t=setTimeout(()=>el.classList.add('hidden'),1600);
}

/* ============================================================ REACTION ENGINE ============================================================ */
function pickReaction(){
  const types=LEVELS[S.level].types.slice();
  const bag=types.concat(['switch','switch','freeze']);
  return pick(bag);
}
function startReaction(forceType){
  if(S.over||S.rx||S.paused)return;
  const type=forceType||pickReaction(),cfg=RX[type];
  const dur=cfg.dur*LEVELS[S.level].dur*(S.susp<30?1.05:S.susp<55?1:S.susp<80?.92:.84);
  const now=performance.now();
  S.rx={type,start:now,dur,done:false,holding:false,fill:0,pressed:false,mashSide:null,
        extra:{},chainStep:0,chainGot:0,catchPos:0,catchHit:0,
        mouseBase:null,mouseGrace:now+350,mouseGraceDone:false}; // freeze: 宽限期后鼠标位移即被抓
  S.boss.mode='watch';S.boss.dir=chance(.5)?1:-1;
  S.boss.x=PLAYER_X+(S.boss.dir>0?-9:9);
  setAllPretend(true);
  $('rx-emoji').textContent=cfg.emoji;
  $('rx-title').textContent=cfg.title;
  $('rx-sub').textContent=cfg.sub;
  $('rx-foot').textContent=cfg.foot;
  $('vignette').classList.add('on');$('alarm').classList.remove('hidden');
  $('combo-badge').classList.add('hidden');
  const card=$('rx-card');card.classList.remove('rx-hit','perfect-hit');
  card.querySelector('.chain-tag')?.remove();
  if(type==='chain'){
    const tag=document.createElement('div');tag.className='chain-tag';tag.textContent='2 连击';card.appendChild(tag);
  }
  $('rx-body').innerHTML='';
  buildReactionBody(type,$('rx-body'));
  $('reaction-layer').classList.remove('hidden');
  tone(150,.3,'sawtooth',.09);setBossPose();
}

function buildReactionBody(type,body){
  if(type==='switch'){
    body.innerHTML='<button class="rx-main" id="rx-act">⚡ 立刻切回 Excel<small>空格 / 点这里</small></button>';
    $('rx-act').onclick=()=>doAction('space');
  }else if(type==='chain'){
    S.rx.chainStep=1;S.rx.mashSide=null;S.rx.chainGot=0;
    body.innerHTML='<div class="chain-pips"><span class="chain-pip on" id="cp1">1</span><span class="chain-pip" id="cp2">2</span></div>'+
      '<button class="rx-main" id="rx-act">⚡ 第①步：切回 Excel<small>空格 / 点这里</small></button>';
    $('rx-act').onclick=()=>doAction('space');
  }else if(type==='mash'){
    S.rx.need=Math.ceil(6+S.susp/100*3);S.rx.got=0;S.rx.mashSide=null;
    body.innerHTML='<div class="rx-hintline">← → 交替敲 · 连按同一个键无效</div>'+
      '<div class="mash-alt"><button class="mash-key" id="mk-L">←</button><button class="mash-key" id="mk-R">→</button></div>'+
      '<div class="mash-progress"><i id="mk-bar"></i></div><div class="mash-num" id="mk-num">0 / '+S.rx.need+'</div>';
    $('mk-L').onclick=()=>doAction('L');$('mk-R').onclick=()=>doAction('R');
  }else if(type==='stash'){
    const cur=S.fish.item,decoys=['📱','📖','🍪','☕'].filter(x=>x!==cur).sort(()=>rnd()-.5);
    const n=Math.min(3,2+Math.floor(S.level/2));
    const opts=[cur];for(let i=0;i<n&&i<decoys.length;i++)opts.push(decoys[i]);
    const order=opts.sort(()=>rnd()-.5);
    S.rx.extra.answer=cur;
    body.innerHTML='<div class="rx-hintline">正在摸：<b>'+S.fish.name+'</b> — 点它塞进抽屉</div>'+
      '<div class="react-grid">'+order.map(x=>'<div class="react-item" data-x="'+x+'"><span class="ri-ico">'+x+'</span><span class="ri-nm">'+(FISH_NAMES[x]||'物件')+'</span></div>').join('')+'</div>';
    body.querySelectorAll('.react-item').forEach(el=>el.onclick=()=>doAction('item',el.dataset.x,el));
  }else if(type==='excuse'){
    const good=Math.floor(rnd()*3);
    const lines=['「刚在核对上周的数据。」','「我在查工作邮件。」','「这个表格马上就发您。」'];
    const bad=['「啊？我在……发呆。」','「刷了会儿短视频。」','「这个零食可好吃了。」'];
    const opts=[];let bi=0;
    for(let i=0;i<3;i++)opts.push(i===good?{t:lines[good],ok:true}:{t:bad[bi++],ok:false});
    S.rx.excuseGood=good;
    body.innerHTML='<div class="react-lines">'+opts.map((o,i)=>'<button class="react-line" data-i="'+i+'">'+(i+1)+'. '+o.t+'</button>').join('')+'</div>';
    body.querySelectorAll('.react-line').forEach(el=>el.onclick=()=>doAction('excuse',parseInt(el.dataset.i)));
  }else if(type==='duck'){
    const from=S.boss.dir>0?'左':'右';S.rx.duckAns=S.boss.dir>0?'R':'L';
    body.innerHTML='<div class="rx-hintline">老板从<b>'+from+'</b>边来 — 往反方向躲</div>'+
      '<div class="mash-alt"><button class="mash-key" id="dk-L">← 往左躲</button><button class="mash-key" id="dk-R">往右躲 →</button></div>';
    $('dk-L').onclick=()=>doAction('duck','L');$('dk-R').onclick=()=>doAction('duck','R');
  }else if(type==='phone'){
    S.rx.phoneCell=Math.floor(rnd()*6);
    body.innerHTML='<div class="rx-hintline">电话在下面某格冒出来 — 抢先点到它</div>'+
      '<div class="react-grid">'+[0,1,2,3,4,5].map(i=>'<div class="react-item" data-i="'+i+'"><span class="ri-ico">'+(i===S.rx.phoneCell?'📞':'·')+'</span></div>').join('')+'</div>';
    body.querySelectorAll('.react-item').forEach(el=>el.onclick=()=>doAction('phone',parseInt(el.dataset.i)));
  }else if(type==='hold'){
    const zl=70+S.level,zw=22-S.level*2;
    S.rx.holdZone={zl,zw,zc:zl+zw/2};
    body.innerHTML='<div class="hold-wrap"><div class="hold-track"><div class="hold-zone" style="left:'+zl+'%;width:'+zw+'%"></div><div class="hold-fill" id="hf"></div></div>'+
      '<button class="hold-btn" id="hb">按住，绿区松手 ☕</button></div>';
    const hb=$('hb');
    hb.onpointerdown=e=>{e.preventDefault();startHold();};
    hb.onpointerup=e=>{e.preventDefault();endHold();};
    hb.onpointerleave=()=>{if(S.rx&&S.rx.holding)endHold();};
  }else if(type==='scan'){
    const watched=Math.floor(rnd()*6);S.rx.scanWatched=watched;
    body.innerHTML='<div class="rx-hintline">红眼睛盯住了一格 — 点<b>没有红光</b>的工位</div>'+
      '<div class="scan-row">'+[0,1,2,3,4,5].map(i=>'<div class="scan-cell'+(i===watched?' watched':'')+'" data-i="'+i+'">'+(i===watched?'👁️':'🧑‍💻')+'</div>').join('')+'</div>';
    body.querySelectorAll('.scan-cell').forEach(el=>el.onclick=()=>doAction('scan',parseInt(el.dataset.i),el));
  }else if(type==='catch'){
    S.rx.catchPos=Math.floor(rnd()*6);S.rx.catchHit=0;S.rx.catchNeed=3;
    body.innerHTML='<div class="rx-hintline">文件在<b>乱跳</b> — 连点它 3 次</div>'+
      '<div class="react-grid" id="catch-grid">'+[0,1,2,3,4,5].map(i=>'<div class="react-item" data-i="'+i+'"><span class="ri-ico">'+(i===S.rx.catchPos?'📄':'·')+'</span></div>').join('')+'</div>';
    body.querySelectorAll('.react-item').forEach(el=>el.onclick=()=>doAction('catch',parseInt(el.dataset.i)));
    clearInterval(S.rx.catchTimer);
    S.rx.catchTimer=setInterval(()=>{
      if(!S||!S.rx||S.rx.type!=='catch'||S.rx.done)return;
      const grid=$('catch-grid');if(!grid)return;
      const cells=grid.querySelectorAll('.react-item');if(!cells[S.rx.catchPos])return;
      cells[S.rx.catchPos].querySelector('.ri-ico').textContent='·';
      S.rx.catchPos=Math.floor(rnd()*6);
      cells[S.rx.catchPos].querySelector('.ri-ico').textContent='📄';
    },420);
  }else if(type==='freeze'){
    body.innerHTML='<div class="freeze-wrap"><div class="freeze-eye">👀</div><div class="freeze-word">别 动</div><div class="freeze-mouse">🖱️ 手离开鼠标 · 键盘也别碰</div><div class="freezing" id="fz">正在僵住……</div></div>';
  }
}

function startHold(){if(!S.rx||S.rx.type!=='hold'||S.rx.done)return;S.rx.holding=true;const hb=$('hb');if(hb)hb.classList.add('holding');tone(440,.05,'sine',.03);}
function endHold(){
  if(!S.rx||S.rx.type!=='hold'||S.rx.done||!S.rx.holding)return;
  S.rx.holding=false;const f=S.rx.fill,z=S.rx.holdZone||{zl:70,zw:22,zc:80};
  if(f>=z.zl&&f<=z.zl+z.zw){const acc=1-Math.abs(f-z.zc)/(z.zw/2);finishReaction(acc>.7?'perfect':acc>.4?'great':'good','你在绿区稳稳松手，淡定地抿了一口咖啡。');}
  else finishReaction('miss',f<z.zl?'松太早，咖啡差点洒了。':'松太晚，手抖了一下，咖啡洒了。');
}

function doAction(action,val,el){
  if(!S||!S.rx||S.rx.done||S.paused||S.over)return;
  const rx=S.rx,t=rx.type;
  if(t==='freeze'){rx.pressed=true;finishReaction('miss','你动了一下 —— 老板正好看见。');return;}
  if(t==='chain'){
    if(rx.chainStep===1&&action==='space'){
      rx.chainStep=2;rx.mashSide=null;rx.chainGot=0;rx.need=4;
      const p1=$('cp1'),p2=$('cp2');if(p1)p1.classList.remove('on');if(p2)p2.classList.add('on');
      $('rx-title').textContent='第②步：狂敲键盘！';$('rx-emoji').textContent='⌨️';
      $('rx-body').innerHTML='<div class="rx-hintline">← → 交替敲 4 下</div>'+
        '<div class="mash-alt"><button class="mash-key" id="mk-L">←</button><button class="mash-key" id="mk-R">→</button></div>'+
        '<div class="mash-progress"><i id="mk-bar"></i></div><div class="mash-num" id="mk-num">0 / 4</div>';
      $('mk-L').onclick=()=>doAction('L');$('mk-R').onclick=()=>doAction('R');
      tone(720,.08,'sine',.05);return;
    }
    if(rx.chainStep===2&&(action==='L'||action==='R')){
      if(action===rx.mashSide){const k=$('mk-'+action);if(k){k.classList.add('wrong');setTimeout(()=>k.classList.remove('wrong'),180);}return;}
      rx.mashSide=action;rx.chainGot++;
      const k=$('mk-'+action);if(k){k.classList.add('hit');setTimeout(()=>k.classList.remove('hit'),110);}
      const bar=$('mk-bar');if(bar)bar.style.width=clamp(rx.chainGot/rx.need,0,1)*100+'%';
      const n=$('mk-num');if(n)n.textContent=rx.chainGot+' / '+rx.need;
      if(rx.chainGot>=rx.need){$('rx-card').classList.add('rx-hit');finishReaction(gradeFromElapsed(),'两连击全部完成，行云流水。');}
      return;
    }
  }
  if(t==='switch'&&action==='space'){$('rx-card').classList.add('rx-hit');finishReaction(gradeFromElapsed(),'你瞬间 Alt+Tab 切回报表，假装一直在加班。');}
  else if(t==='mash'){
    if(action!=='L'&&action!=='R')return;
    if(action===rx.mashSide){const k=$('mk-'+action);if(k){k.classList.add('wrong');setTimeout(()=>k.classList.remove('wrong'),180);}tone(130,.07,'sawtooth',.05);return;}
    rx.mashSide=action;rx.got++;tone(560+rx.got*40,.05,'square',.04);
    const k=$('mk-'+action);if(k){k.classList.add('hit');setTimeout(()=>k.classList.remove('hit'),110);}
    const n=$('mk-num');if(n)n.textContent=rx.got+' / '+rx.need;
    const bar=$('mk-bar');if(bar)bar.style.width=clamp(rx.got/rx.need,0,1)*100+'%';
    if(rx.got>=rx.need){$('rx-card').classList.add('rx-hit');finishReaction(gradeFromElapsed(),'键盘被你敲得冒烟，老板满意地点点头。');}
  }else if(t==='stash'&&action==='item'){
    if(val===rx.extra.answer){if(el)el.classList.add('hid');$('rx-card').classList.add('rx-hit');finishReaction(gradeFromElapsed(),'你手快一步，把'+FISH_NAMES[val]+'塞进了抽屉。');}
    else finishReaction('miss','藏错了！老板一眼看见你桌上的'+FISH_NAMES[rx.extra.answer]+'。');
  }else if(t==='excuse'&&action==='excuse'){
    if(val===rx.excuseGood){$('rx-card').classList.add('rx-hit');finishReaction(gradeFromElapsed(),'老板露出满意的表情：那就好。');}
    else finishReaction('miss','这借口太假了。老板眯起眼睛：你确定？');
  }else if(t==='duck'&&action==='duck'){
    if(val===rx.duckAns){$('cubicles').children[PLAYER_IDX].classList.add('duck');$('rx-card').classList.add('rx-hit');finishReaction(gradeFromElapsed(),'你顺着隔板一缩，完美躲开他的视线。');}
    else finishReaction('miss','躲反了！你一头撞进老板的视线里。');
  }else if(t==='phone'&&action==='phone'){
    if(val===rx.phoneCell){$('cubicles').children[PLAYER_IDX].classList.add('phone');$('rx-card').classList.add('rx-hit');finishReaction(gradeFromElapsed(),'你迅速举起电话：「喂？对，我在路上。」');}
    else finishReaction('miss','点错了，你举着空气讲电话，更可疑了。');
  }else if(t==='scan'&&action==='scan'){
    if(val!==rx.scanWatched){if(el)el.classList.add('safe-hit');$('rx-card').classList.add('rx-hit');finishReaction(gradeFromElapsed(),'你溜进没被盯上的工位，假装是那儿的人。');}
    else finishReaction('miss','你一头栽进老板的视线里 —— 他正直勾勾看着你。');
  }else if(t==='catch'&&action==='catch'){
    if(val===rx.catchPos){
      rx.catchHit++;
      const grid=$('catch-grid');const cell=grid?.querySelectorAll('.react-item')[val];
      if(cell){cell.style.background='#d9f2e4';setTimeout(()=>cell.style.background='',180);}
      tone(700+rx.catchHit*120,.05,'sine',.04);
      if(rx.catchHit>=rx.catchNeed){$('rx-card').classList.add('rx-hit');finishReaction(gradeFromElapsed(),'三份文件稳稳接住，老板点头：手脚麻利。');}
    }else finishReaction('miss','接空了！文件飘到地上，老板皱起眉头。');
  }
}
function gradeFromElapsed(){const r=(performance.now()-S.rx.start)/1000/S.rx.dur;return r<=.30?'perfect':r<=.62?'great':'good';}
function tickReaction(now){
  const rx=S.rx;if(!rx)return;
  const elapsed=(now-rx.start)/1000,left=rx.dur-elapsed;
  const fill=$('rx-fill');if(fill)fill.style.width=clamp(left/rx.dur,0,1)*100+'%';
  const cnt=$('rx-count');if(cnt)cnt.textContent=Math.max(0,left).toFixed(1);
  if(rx.type==='hold'){
    rx.fill=clamp(elapsed/rx.dur*100,0,100);
    const hf=$('hf');if(hf)hf.style.width=rx.fill+'%';
    const z=rx.holdZone||{zl:70,zw:22};
    if(rx.fill>=z.zl+z.zw)finishReaction('miss','你一直按着不放，咖啡全洒了。');
  }
  if(left<=0&&!rx.done){
    if(rx.type==='freeze')finishReaction('perfect','老板看了一眼，见你一动不动，放心地走了。');
    else finishReaction('miss','时间到 —— 老板已经站到你面前了。');
  }
}

function finishReaction(key,msg){
  if(!S.rx||S.rx.done)return;
  S.rx.done=true;
  if(S.rx.catchTimer)clearInterval(S.rx.catchTimer);
  const g=GRADE[key],rx=S.rx;
  $('reaction-layer').classList.add('hidden');$('rx-card').classList.remove('rx-hit');
  $('alarm').classList.add('hidden');$('vignette').classList.remove('on');
  setAllPretend(false);
  const me=$('cubicles').children[PLAYER_IDX];
  me.classList.remove('duck','phone','sweat');if(key!=='miss')me.classList.add('workbusy');
  S.rx=null;S.boss.mode='patrol';S.boss.x=PLAYER_X+(S.boss.dir>0?-14:14);
  const before={work:S.work,trust:S.trust,happy:S.happy,susp:S.susp};
  S.susp=clamp(S.susp+g.susp,0,100);S.happy=clamp(S.happy+g.happy,0,100);
  S.trust=clamp(S.trust+g.trust,0,100);S.work=clamp(S.work+g.work,0,100);S.score+=g.score;
  if(key!=='miss'){
    S.combo+=g.combo;S.dodges++;S.maxCombo=Math.max(S.maxCombo,S.combo);
    S.levelStats.success++;if(key==='perfect')S.levelStats.perfect++;
    const t=(performance.now()-rx.start)/1000;S.fastest=S.fastest==null?t:Math.min(S.fastest,t);
  }else{S.combo=0;S.levelStats.miss++;S.misses++;}
  for(const k in before)floatVal(k,Math.round(S[k]-before[k]));
  showGrade(key);narrate(msg);
  if(key!=='miss'){
    tone(g.cls==='grade-perfect'?1180:900,.14,'sine',.07);
    if(g.cls==='grade-perfect'){const c=$('rx-card');c.classList.add('perfect-hit');$('office').classList.add('goldflash');setTimeout(()=>$('office').classList.remove('goldflash'),420);}
  }else{
    tone(110,.4,'sawtooth',.09);
    $('office').classList.add('shake');setTimeout(()=>$('office').classList.remove('shake'),450);
    $('face-crash').classList.remove('hidden');clearTimeout(finishReaction._fc);
    finishReaction._fc=setTimeout(()=>$('face-crash').classList.add('hidden'),500);
  }
  S.nextRxAt=performance.now()+LEVELS[S.level].gap-Math.round(S.susp/100*800);
  render();checkFail();
}
function showGrade(key){
  const g=GRADE[key],layer=$('grade-layer');
  const combo=(key!=='miss'&&S.combo>=2)?'<span class="grade-combo">🔥 COMBO ×'+S.combo+'</span>':'';
  layer.innerHTML='<div class="grade-burst '+g.cls+'"><span class="grade-ico">'+g.ico+'</span><span class="grade-label">'+g.label+'</span>'+combo+'</div>';
  layer.classList.remove('hidden');clearTimeout(layer._t);layer._t=setTimeout(()=>layer.classList.add('hidden'),720);
  const cb=$('combo-badge');if(S.combo>=2){cb.textContent='🔥 ×'+S.combo;cb.classList.remove('hidden');}else cb.classList.add('hidden');
}

/* ============================================================ INPUT (edge triggered) ============================================================ */
function isFresh(code){if(heldKeys.has(code))return false;heldKeys.add(code);return true;}
document.addEventListener('keyup',e=>{heldKeys.delete(e.code);if(S&&S.rx&&S.rx.type==='hold'&&S.rx.holding&&e.code==='Space')endHold();});
globalThis.addEventListener?.('blur',()=>{heldKeys.clear();if(S&&S.rx&&S.rx.type==='hold'&&S.rx.holding)endHold();});
document.addEventListener('keydown',e=>{
  if(!S)return;
  if(['Space','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();
  if(!isFresh(e.code))return;
  if(!S.rx||S.rx.done||S.paused||S.over)return;
  const t=S.rx.type;
  if(t==='freeze'){doAction('press');return;}
  if((t==='switch'||t==='chain')&&e.code==='Space')doAction('space');
  else if(t==='mash'){if(e.code==='ArrowLeft')doAction('L');else if(e.code==='ArrowRight')doAction('R');}
  else if(t==='duck'){if(e.code==='ArrowLeft')doAction('duck','L');else if(e.code==='ArrowRight')doAction('duck','R');}
  else if(t==='excuse'&&/^[1-3]$/.test(e.key))doAction('excuse',parseInt(e.key)-1);
  else if(t==='hold'&&e.code==='Space')startHold();
});
document.addEventListener('pointerdown',e=>{
  if(!S||!S.rx||S.rx.done||S.paused||S.over)return;
  if(S.rx.type==='freeze'&&!e.target.closest('#screen-start, #screen-guide, #screen-end'))doAction('press');
});
/* freeze 加码：鼠标也不能动。给 350ms 宽限让玩家停稳，之后位移 >16px 即判「动了」 */
let mouseX=null,mouseY=null;
document.addEventListener('pointermove',e=>{
  mouseX=e.clientX;mouseY=e.clientY;
  if(!S||!S.rx||S.rx.done||S.paused||S.over||S.rx.type!=='freeze')return;
  const r=S.rx,now=performance.now();
  if(!r.mouseGraceDone){
    if(now<r.mouseGrace)return;                 // 宽限期内随意移动，不抓
    r.mouseBase={x:mouseX,y:mouseY};            // 宽限结束，锁定此刻位置为基准
    r.mouseGraceDone=true;
    return;
  }
  if(r.mouseBase&&Math.hypot(mouseX-r.mouseBase.x,mouseY-r.mouseBase.y)>16)doAction('press');
});

/* ============================================================ DIAGNOSIS / ENDING ============================================================ */
function renderDiagnosis(force){
  const gs=goalStatus(),met=gs.filter(g=>g.met).length,pass=met===4&&!force;
  const box=$('diagnosis');if(!box)return;
  box.classList.toggle('diag-pass',pass);
  const head='<div class="diag-head"><span class="diag-title">'+(pass?'🎉 转正考核 · 全部通过':'📋 转正考核 · 复盘')+'</span><span class="diag-score">'+met+' / 4 达标</span></div>';
  const rows='<div class="diag-list">'+gs.map(g=>'<div class="diag-row '+(g.met?'ok':'no')+'"><span class="diag-mark">'+(g.met?'✓':'✗')+'</span><span class="diag-label">'+g.icon+' '+g.label+'（需 '+g.cmp+' '+g.target+'）</span><span class="diag-val">'+g.val+(g.met?'':' · 差 '+Math.abs(g.target-g.val))+'</span></div>').join('')+'</div>';
  const ADVICE={work:'成功反应会加 KPI（PERFECT +8 / GREAT +5），少被抓、多正确应对。',trust:'别被抓包、别选错借口；稳住反应能持续涨信任。',happy:'被抓一次 −12 快乐；连击与 PERFECT 会回血。',susp:'红灯一亮就快反应；freeze 关键盘和鼠标都要定住别动。'};
  const fail=gs.filter(g=>!g.met).map(g=>({...g,gap:g.cmp==='>='?g.target-g.val:g.val-g.target})).sort((a,b)=>b.gap-a.gap);
  const tip=pass?'<b>满分操作。</b>四项全达标还准时下班——这就是转正的标准答案。':(fail.length?'<b>下次重点补：</b>'+ADVICE[fail[0].k]+(fail[1]?' 其次：'+ADVICE[fail[1].k]:''):'<b>差一点。</b>四项只差临门一脚，再稳一次就转正了。');
  box.innerHTML=head+rows+'<div class="diag-tip">'+tip+'</div>';
}
function decideEnding(){
  if(S.happy<=0)return 'breakdown';if(S.susp>=100)return 'fired';
  const passed=GOALS.every(g=>goalMet(g,S[g.k]));
  if(passed)return S.susp<=5&&S.work>=95&&S.dodges>=8?'legend':'confirm';
  if(S.happy>=80&&S.work<40)return 'master';
  if(S.dodges>=8&&S.work<50)return 'fox';
  if(S.work>=70&&S.trust>=60)return 'star';
  if(S.work>=70&&S.happy<30)return 'ox';
  if(S.happy<30)return 'slacker';
  return 'normal';
}
function endGame(force){
  S.over=true;S.paused=true;
  if(S.rx&&S.rx.catchTimer)clearInterval(S.rx.catchTimer);
  S.rx=null;
  S.stars[S.level]=starsFor(S.levelStats);
  $('reaction-layer').classList.add('hidden');$('grade-layer').classList.add('hidden');
  $('alarm').classList.add('hidden');$('vignette').classList.remove('on');$('level-intro').classList.add('hidden');
  $('face-crash').classList.add('hidden');$('office').classList.remove('shake','goldflash','rage');setAllPretend(false);
  const key=force||decideEnding(),e=ENDINGS[key]||ENDINGS.normal;
  $('end-badge').textContent=e.ico;$('end-title').textContent=e.t;$('end-line').textContent=e.line;
  const stars=S.stars.reduce((a,b)=>a+b,0),rank=rankOf(stars);
  const rb=$('rank-badge');rb.textContent=rank.g;rb.className='rank-badge rank-'+rank.g;
  $('rank-label').textContent=rank.label;
  $('rank-stars').textContent='⭐ '+stars+' / 15';
  const nextMin=RANKS.find(r=>r.min>stars);
  $('rank-next').textContent=nextMin?'再拿 '+(nextMin.min-stars)+' 颗星冲 '+(RANKS[RANKS.indexOf(nextMin)-1]?.g||'S')+' 段':'太强了，没有更高的段位了';
  $('star-track').innerHTML=LEVELS.map((L,i)=>'<div class="stcell"><span class="st-lv">'+'★'.repeat(i+1)+'</span><span class="st-stars">'+'⭐'.repeat(S.stars[i])+'<span style="color:#ddd">'+'⭐'.repeat(3-S.stars[i])+'</span></span></div>').join('');
  renderDiagnosis(force);
  const rows=[
    ['反应得分',String(S.score)],['成功反应',S.dodges+' 次'],['最高连击','×'+S.maxCombo],
    ['最快反应',S.fastest!=null?(S.fastest*1000).toFixed(0)+' ms':'—'],['到达关卡',(S.level+1)+' / 5'],
    ['KPI',Math.round(S.work)+'% / 70'],['老板信任',Math.round(S.trust)+' / 60'],
    ['快乐',Math.round(S.happy)+' / 30'],['危险度',Math.round(S.susp)+' / 55'],
  ];
  $('report-rows').innerHTML=rows.map(([a,b])=>'<div><span>'+a+'</span><b>'+b+'</b></div>').join('');
  const ach=[];
  if(S.dodges>=5)ach.push('👻 办公室幽灵');
  if(S.maxCombo>=4)ach.push('🔥 反应堆 · ×'+S.maxCombo);
  if(S.fastest!=null&&S.fastest<=.35)ach.push('⚡ 闪电手 · '+(S.fastest*1000).toFixed(0)+'ms');
  if(S.misses===0)ach.push('🕵️ 零失误');
  if(stars>=13)ach.push('👑 传说段位');
  if(S.level===4)ach.push('🚨 闯到最后一关');
  if(key==='confirm'||key==='legend')ach.push('🎓 转正达标');
  const fresh=unlockAch(ach);
  if(fresh.length)ach.push('🆕 新成就 ×'+fresh.length);
  $('achievements').innerHTML=ach.map(a=>'<span class="ach">'+a+'</span>').join('');
  const entry={score:S.score,grade:rank.g,stars,ending:e.t,date:new Date().toLocaleDateString('zh-CN')};
  const board=pushBoard(entry);
  const myIdx=board.indexOf(entry);
  $('end-board').innerHTML='<div class="board-head">🏆 本机排行榜 · '+(gameMode==='daily'?'每日挑战':'自由练习')+'<span>你的排名：#'+(myIdx<0?'-':myIdx+1)+'</span></div>'+
    board.map((b,i)=>'<div class="brow'+(b===entry?' top':'')+'"><span class="br-rank">'+(i+1)+'</span><span class="br-grade">'+b.grade+'</span><span>'+b.ending+'</span><span class="br-score">'+b.score+'</span><span class="br-date">'+b.date+'</span></div>').join('');
  S.lastResult={ending:e.t,score:S.score,grade:rank.g,stars,work:Math.round(S.work),trust:Math.round(S.trust),happy:Math.round(S.happy),susp:Math.round(S.susp),dodges:S.dodges,passed:GOALS.every(g=>goalMet(g,S[g.k])),mode:gameMode,seed:S.seed};
  tone(key==='fired'||key==='breakdown'?140:660,.4,'sine',.06);
  show('screen-end');
}
function checkFail(){if(S.over)return;if(S.happy<=0){endGame('breakdown');return;}if(S.susp>=100)endGame('fired');}

/* ============================================================ MAIN LOOP ============================================================ */
let lastTs=0;
function loop(ts){
  const dt=Math.min(.05,(ts-lastTs)/1000||0);lastTs=ts;
  if(S&&!S.over&&!S.paused){
    S.time+=dt*SPEED;if(S.time>MIN_END)S.time=MIN_END;
    tickBoss(dt);checkLevel();
    if(S.rx)tickReaction(ts);else if(ts>=S.nextRxAt)startReaction();
    if(ts>=S.nextBant){narrate(pick(BANTS));S.nextBant=ts+5200+Math.random()*4000;}
    render();
    if(S.time>=MIN_END)endGame();
  }
  (globalThis.requestAnimationFrame||((cb)=>setTimeout(()=>cb(performance.now()),16)))(loop);
}

/* ============================================================ INIT / UI ============================================================ */
function newGame(){
  const seed=gameMode==='daily'?dailySeed():Math.floor(Math.random()*99999999);
  seedRng(seed);
  S={work:10,trust:40,happy:60,susp:0,time:MIN_START,score:0,combo:0,maxCombo:0,fastest:null,dodges:0,misses:0,
     over:false,paused:false,rx:null,fish:null,level:0,stars:[0,0,0,0,0],levelStats:{success:0,miss:0,perfect:0},
     nextRxAt:performance.now()+2600,nextBant:performance.now()+1500,seed,
     boss:{x:30,dir:1,mode:'patrol'},lastResult:null};
  heldKeys.clear();
  buildCubicles();setMyFish(FISH[0]);setAllPretend(false);
  $('reaction-layer').classList.add('hidden');$('grade-layer').classList.add('hidden');$('alarm').classList.add('hidden');
  $('vignette').classList.remove('on');$('combo-badge').classList.add('hidden');$('face-crash').classList.add('hidden');
  $('level-intro').classList.add('hidden');$('office').classList.remove('shake','goldflash','rage');
  $('situation-banner').classList.remove('show');$('btn-pause').textContent='⏸';
  $('status-hint').textContent='老板在巡逻 — 盯紧他的位置';
  clearInterval(fishTimer);fishTimer=setInterval(()=>{if(S&&!S.over&&!S.rx&&!S.paused)setMyFish(pick(FISH));},6200);
  render();show('screen-game');fitStage();
  showLevelIntro(0);
  narrate('09:00 打卡上班。5 关开始，老板 Tony 已经上路了。');
}
function buildGuide(){
  const g=$('guide-grid');if(!g)return;
  const keys={freeze:'别动·离鼠标',switch:'空格',mash:'← →',stash:'点物件',excuse:'1 2 3',duck:'← / →',phone:'点 📞',hold:'按住松开',scan:'点安全格',chain:'空格→←→',catch:'连点3次'};
  const cn={freeze:'定 · 别动',switch:'切屏装忙',mash:'狂敲键盘',stash:'藏摸鱼物',excuse:'找借口',duck:'躲视线',phone:'装接电话',hold:'咖啡淡定',scan:'躲开视线',chain:'连环两击',catch:'接住文件'};
  const color=['#c9b6f5','#9cc9f5','#ffb37a','#8fd9b6','#ffd166','#ff9a9a','#7fb3ef','#c9a86a','#ff8a8a','#b39ae8','#7fd39f'];
  g.innerHTML=Object.keys(RX).map((k,i)=>{
    const c=RX[k],lv=LEVELS.findIndex(L=>L.types.includes(k))+1;
    return '<div class="guide-item" style="--gc:'+color[i%color.length]+'"><div class="gi-top"><span class="gi-emoji">'+c.emoji+'</span><b>'+cn[k]+'</b><span class="gi-key">第'+lv+'关 · '+keys[k]+'</span></div><p>'+c.sub+'。'+c.foot+'。</p></div>';
  }).join('');
}
function renderBoard(){
  const board=loadBoard(gameMode),list=$('board-list');
  $('board-mode').textContent=gameMode==='daily'?'每日挑战':'自由练习';
  $('seed-tag').textContent=gameMode==='daily'?'今日种子 #'+dailySeed():'每局随机种子';
  if(!board.length){list.innerHTML='<div class="board-empty">还没有战绩 —— 第一个上榜吧</div>';return;}
  list.innerHTML=board.map((b,i)=>'<div class="brow'+(i===0?' top':'')+'"><span class="br-rank">'+(i+1)+'</span><span class="br-grade">'+b.grade+'</span><span>'+b.ending+'</span><span class="br-score">'+b.score+' 分 · '+b.stars+'⭐</span><span class="br-date">'+b.date+'</span></div>').join('');
}

$('btn-start').onclick=()=>{initAudio();newGame();};
$('btn-guide').onclick=()=>show('screen-guide');
document.querySelectorAll('[data-goto]').forEach(b=>b.onclick=()=>show(b.dataset.goto));
document.querySelectorAll('.mode-btn').forEach(b=>b.onclick=()=>{
  gameMode=b.dataset.mode;
  document.querySelectorAll('.mode-btn').forEach(x=>x.classList.toggle('active',x===b));
  renderBoard();toast(gameMode==='daily'?'每日挑战：全班同一序列':'自由练习：每局随机');
});
$('btn-again').onclick=newGame;
$('btn-sound').onclick=()=>{soundOn=!soundOn;$('btn-sound').textContent=soundOn?'🔊':'🔇';toast(soundOn?'音效已开启':'音效已关闭');};
$('btn-pause').onclick=()=>{if(!S||S.over||S.rx)return;S.paused=!S.paused;$('btn-pause').textContent=S.paused?'▶':'⏸';toast(S.paused?'已暂停':'继续上班');};
$('btn-share').onclick=()=>{
  const r=S.lastResult;if(!r)return;
  const head=gameMode==='daily'?('📅 每日挑战 #'+r.seed):'🎲 自由练习';
  const txt=head+'｜我在《打工人摸鱼模拟器》拿到 '+r.grade+' 段（'+r.stars+'⭐）「'+r.ending+'」'+(r.passed?'【转正成功🎉】':'')+'｜'+r.score+' 分 · 成功反应 '+r.dodges+' 次。你能闯过 5 关吗？';
  (navigator.clipboard?.writeText(txt)||Promise.reject()).then(()=>toast('战绩已复制，发给同学比一比')).catch(()=>toast('复制失败，手动截图吧'));
};
globalThis.addEventListener?.('resize',fitStage);

buildGuide();buildCubicles();renderBoard();fitStage();show('screen-start');
lastTs=performance.now();
(globalThis.requestAnimationFrame||((cb)=>setTimeout(()=>cb(performance.now()),16)))(loop);
