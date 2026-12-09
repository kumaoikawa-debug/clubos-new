/* 分享给好友的商品/活动链接必须带 sharecode（网关缺参返回 403「链接不完整」）。
   顾客从分享链接进来，当前 URL 已带 sharecode，沿用即可。 */
function shareUrl(path){
  const sc=new URLSearchParams(location.search).get('sharecode');
  const u=new URL(path,location.origin);if(sc)u.searchParams.set('sharecode',sc);return u.toString();
}
let CLUB=Number(new URLSearchParams(location.search).get('club_id')||1),USER=1,PAYER_NAME='林野',PAYER_PHONE='13800000001';let currentAct=null,currentOcc=null,currentPkg=0,activityVouchers=[],vchSelected='',bookingParticipants=[];let ACT_ALL=[],ACT_CAT='all',ACT_REGION='all',ACT_CITY='all',ACT_CITY_LOCATED='',ACT_Q='',MALL_ALL=[],MALL_CAT='全部',MALL_SORT='rec';
/* ══════════════════════════════════════════════════════════════════════════
   C 端视觉层（配合 static/web/web.css）
   ══════════════════════════════════════════════════════════════════════════ */

/* 图标：内联 SVG，与 index.html 底部导航同一套笔画风格。不用 emoji 当图标 ——
   字形在不同系统上不一样，户外品牌的调性也压不住。 */
const WI={
  pin:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s6.2-5.5 6.2-10.4a6.2 6.2 0 1 0-12.4 0C5.8 15.5 12 21 12 21z"/><circle cx="12" cy="10.4" r="2.3"/></svg>',
  arrow:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13"/><path d="m12.4 6 6 6-6 6"/></svg>',
  back:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5-7 7 7 7"/></svg>',
  bag:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1.2 12H6.2z"/><path d="M8.6 8V6.4a3.4 3.4 0 0 1 6.8 0V8"/></svg>',
  empty:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 17.5 9 8.5l3.4 5.4L15 10l5.5 7.5z"/><circle cx="17.4" cy="6.6" r="1.6"/></svg>',
  ticket:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7.5h16v3a2 2 0 0 0 0 3v3H4v-3a2 2 0 0 0 0-3z"/><path d="M14.2 7.5v9"/></svg>',
  gift:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11.5h16V20H4z"/><path d="M3 8h18v3.5H3z"/><path d="M12 8v12"/><path d="M12 8S10.4 4 8.2 4a2.1 2.1 0 0 0 0 4.2z"/><path d="M12 8s1.6-4 3.8-4a2.1 2.1 0 0 1 0 4.2z"/></svg>',
  diamond:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20 3.5 9.2 6.6 4h10.8l3.1 5.2z"/><path d="M3.5 9.2h17"/><path d="m9.4 4-1.6 5.2L12 20l4.2-10.8L14.6 4"/></svg>',
  receipt:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg>',
  help:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.3 2.4c-.6.3-.9.8-.9 1.4v.4"/><path d="M12 17h.01"/></svg>',
  reward:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 0 1 13.6-5.7"/><path d="M20 12a8 8 0 0 1-13.6 5.7"/><path d="M17.2 3.2v3.4h-3.4"/><path d="M6.8 20.8v-3.4h3.4"/></svg>',
  /* 会员「卡」而不是二维码：这张卡是可出示的身份凭证，但没有可被扫码核销的签名码，
     画一个二维码出来等于伪造一个扫不动的东西。用卡片图标，点开是真实的会员信息。 */
  card:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.8" y="5" width="18.4" height="14" rx="2.6"/><path d="M2.8 9.6h18.4"/><path d="M6.4 14.6h4"/></svg>',
  pax:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.4" r="3.6"/><path d="M4.8 20.2a7.2 7.2 0 0 1 14.4 0"/></svg>'
};

/* 活动日期在库里是两种格式混着的：老数据 `2026-10-24`，生成器产出 `2026年11月2日`。
   筛选、排序、展示都要用，所以统一解析；解析不出来返回 null，让调用方降级成原样显示 ——
   宁可显示原始字符串，也不要猜一个日期出来。 */
function wDate(s){
  const t=String(s||'').trim();if(!t)return null;
  const m=t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)||t.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return m?{y:+m[1],m:+m[2],d:+m[3],key:(+m[1])*100+(+m[2])}:null;
}
function wDay(s){const t=wDate(s);return t?t.m+'月'+t.d+'日':String(s||'');}
function wJump(id){const el=document.getElementById(id);if(el)el.scrollIntoView({behavior:'smooth',block:'center'});}
function wCovCls(x){return 'cov-'+((Number(x&&x.id||0)%6)+1);}

/* ── 状态文案 ────────────────────────────────────────────────────────────────
   后端枚举一律映射成中文；**认不出来的值原样显示**（`||x.status`）。
   猜错枚举比露出 `awaiting_return` 更糟 —— 前者会让顾客看到一句断言错的话。 */
/* pending_payment 是真实的订单态（建单未付款），failed 来自 registrations/gear_orders 的
   payment_status。缺这两个键时 badge 会把英文枚举原样显示给用户。 */
const ORD_ST={paid:'已支付',pending:'待支付',unpaid:'待支付',pending_payment:'待支付',payment_failed:'支付未完成',shipped:'已发货',delivered:'已签收',refunded:'已退款',cancelled:'已取消',canceled:'已取消',closed:'已关闭',completed:'已完成',refunding:'退款中',partial_refunded:'部分退款',processing:'处理中'};
const RF_ST={none:'',rejected:'已驳回',pending:'审核中',approved:'已通过',processing:'处理中',refunded:'已退款'};
const INS_ST={pending:'待投保',processing:'办理中',enrolling:'投保中',done:'已投保',insured:'已投保',completed:'已投保',cancelling:'退保中',cancelled:'已退保',failed:'投保失败',cancel_failed:'退保失败',not_required:'无需保险'};
const AS_TYPE={refund_only:'仅退款',return_refund:'退货退款',exchange:'换货'};
/* 售后状态：键必须覆盖 clubos_domain/after_sales.py 的 ACTIVE_STATUSES + FINAL_STATUSES。
   之前这张表里没有 pending_review，st() 的回退把英文枚举原样显示给了顾客
   （「仅退款 pending_review」）—— 看不懂的枚举比没有状态更糟，顾客会以为出了故障。 */
const AS_ST={requested:'已提交',pending:'待审核',pending_review:'待审核',reviewing:'审核中',
  approved:'已通过',approved_pending_refund:'待退款',refund_processing:'退款中',refund_pending:'待退款',
  awaiting_return:'待寄回',return_in_transit:'退回途中',returned:'已寄回',
  refunded:'已退款',exchanging:'换货中',exchange_pending_shipment:'待换货发出',exchanged:'已换货',
  completed:'已完成',rejected:'已驳回',cancelled:'已取消',canceled:'已取消',closed:'已关闭'};
/* 签到状态：键覆盖 execution_service.checkin 写入的取值 + 未签到的默认值。
   缺键会回退成英文枚举（售后状态踩过同一个坑），顾客看不懂。 */
const CK_ST={not_checked_in:'未签到',checked_in:'已签到',late:'迟到',absent:'未参加',leave:'请假',cancelled:'已取消'};
const st=map=>v=>map[String(v||'')]||(v?String(v):'');
const ordSt=st(ORD_ST),rfSt=st(RF_ST),insSt=st(INS_ST),asType=st(AS_TYPE),asSt=st(AS_ST),ckSt=st(CK_ST);
/* 状态色调：只分四档（成功 / 进行中 / 警示 / 中性），不按业务枚举逐个配色 ——
   枚举会随版本增加，色调档位不会。 */
function stTone(v){
  const k=String(v||'');
  if(['paid','completed','refunded','approved','done','insured','exchanged','issued','returned'].includes(k))return 'ok';
  if(['pending','processing','reviewing','refunding','awaiting_return','exchanging','unpaid','held',
      'requested','pending_review','approved_pending_refund','refund_processing','refund_pending',
      'return_in_transit','exchange_pending_shipment'].includes(k))return 'wait';
  if(['rejected','cancelled','canceled','closed','failed'].includes(k))return 'off';
  if(['partial_refunded','return_refund','refund_only','exchange'].includes(k))return 'warn';
  return 'mute';
}
function badge(text,tone){return text?`<span class="w-bdg w-bdg--${tone||'mute'}">${esc(text)}</span>`:''}

/* ── 骨架屏 ───────────────────────────────────────────────────────────────── */
function wSkBars(n,w){let o='';for(let i=0;i<n;i++)o+=`<div class="w-sk__bar${w?' style="width:'+w+'"':''}"></div>`;return o}
function wSkMini(n){let o='';for(let i=0;i<n;i++)o+=`<div class="w-sk-card" style="aspect-ratio:4/3.1"></div>`;return o}
function wSkRows(n){let o='';for(let i=0;i<n;i++)o+=`<div class="w-sk-row">${wSkBars(2,'62%')}</div>`;return o}

/* ── 首页 ─────────────────────────────────────────────────────────────────── */
async function loadHome(){
  const feat=$('#homeFeatured');
  if(feat&&!feat.children.length)feat.innerHTML=wSkMini(3);
  const acts=await api(`/api/public/clubs/${CLUB}/activities`);
  ACT_ALL=acts;
  const top=acts.slice(0,3);
  const hero=$('#homeHero');
  if(hero){
    /* 进度条与页码只在真有多于一屏时才画：只有一场活动时「01 / 01」+ 一根满格进度条
       是纯噪音，还会暗示「后面还有」（其实没有）。 */
    hero.innerHTML=top.length
      ? '<div class="w-hero__track">'+top.map((x,i)=>heroSlide(x,i)).join('')+'</div>'
        +(top.length>1?'<div class="w-hero__meter"><i></i></div><div class="w-hero__count"></div>':'')
      : '<div class="w-hero__slide is-fallback"><div class="w-hero__media"></div><div class="w-hero__scrim"></div><div class="w-hero__copy"><div class="w-hero__eyebrow">REMOTE OUTDOOR</div><h1>去户外，找到下一场。</h1><div class="w-hero__sub">俱乐部正在筹备新的线路，稍后再来看看。</div></div></div>';
    bindHero(hero);
  }
  /* 「我的」页的背景图沿用主推活动封面，两屏之间保持同一片山。 */
  const bg=$('#meBg');
  if(bg&&top[0]&&top[0].cover)bg.style.backgroundImage=`url('${esc(top[0].cover)}')`;
  if(feat)feat.innerHTML=acts.length?acts.slice(0,8).map(miniCard).join(''):'<div class="w-empty">'+WI.empty+'<div>俱乐部暂时没有已发布活动</div></div>';
  try{
    const g=$('#homeGear');
    if(g&&!g.children.length)g.innerHTML=wSkMini(3);
    const pr=await api(`/api/public/clubs/${CLUB}/mall/products`);
    MALL_ALL=pr;
    if(g)g.innerHTML=pr.length?pr.slice(0,8).map(miniGear).join(''):'<div class="w-empty">'+WI.empty+'<div>商城暂时没有在售装备</div></div>';
  }catch(e){}
}
/* hero 轮播指示：底部那根细线就是「第几场 / 共几场」，不是装饰。滚动停下 60ms 再量，
   否则 iOS 惯性滚动期间每帧都读一次 scrollLeft，指示器会乱跳。 */
function bindHero(hero){
  const track=hero.querySelector('.w-hero__track');if(!track)return;
  const n=track.children.length,bar=hero.querySelector('.w-hero__meter i'),cnt=hero.querySelector('.w-hero__count');
  const sync=()=>{
    const i=Math.max(0,Math.min(n-1,Math.round(track.scrollLeft/Math.max(1,track.clientWidth))));
    if(bar)bar.style.width=((i+1)/n*100)+'%';
    if(cnt)cnt.textContent=String(i+1).padStart(2,'0')+' / '+String(n).padStart(2,'0');
  };
  track.addEventListener('scroll',()=>{clearTimeout(track._wt);track._wt=setTimeout(sync,60)},{passive:true});
  sync();
}
function heroSlide(x,i){
  /* 2026-11-18 用户要求：首页大图不显示日期，只保留地点 / 名额 / 价格。 */
  const cov=x.cover||'',d='';
  /* 需求 1（2026-11-06）：整张 slide 任意位置点击都能进详情（不只点「即刻探索」）。
     根元素挂 onclick；CTA 按钮用 event.stopPropagation 自行触发并阻止冒泡，
     避免「点按钮 → 按钮触发一次 + 冒泡到 slide 又触发一次」重复 openAct。 */
  return `<div class="w-hero__slide${cov?'':' is-fallback'}" role="button" tabindex="0" onclick="openAct(${x.id})" onkeydown="if(event.key==='Enter'||event.key===' ')event.preventDefault(),openAct(${x.id})">
    ${cov?`<div class="w-hero__media" style="background-image:url('${esc(cov)}')"></div>`:'<div class="w-hero__media"></div>'}
    <div class="w-hero__scrim"></div>
    <div class="w-hero__copy">
      <div class="w-hero__eyebrow">${i===0?'FEATURED · 本期主推':'UPCOMING · 招募中'}</div>
      <h1>${esc(x.title)}</h1>
      <div class="w-hero__sub">${esc(x.location||'户外')}${x.capacity?` · 限 ${x.capacity} 人`:''}${d?` · ${wDay(x.event_date)}出发`:''}</div>
      <div class="w-hero__facts">
        <span class="w-hero__fact">${d?wDay(x.event_date):'团期待定'}</span>
        ${x.capacity?`<span class="w-hero__fact">限 ${x.capacity} 人</span>`:''}
        <span class="w-hero__fact">${priceHtml(x.price,{unit:' / 人',pending:x.priceFrom==='pending'})}</span>
      </div>
      <button class="w-hero__cta" type="button" onclick="event.stopPropagation();openAct(${x.id})">即刻探索${WI.arrow}</button>
    </div>
  </div>`;
}
function miniCard(x){
  const cov=x.cover||'',d=wDate(x.event_date);
  return `<button class="w-mini" type="button" onclick="openAct(${x.id})">
    <div class="w-mini__media">
      ${cov?`<img src="${esc(cov)}" alt="" loading="lazy">`:`<div class="w-cov ${wCovCls(x)}"></div>`}
      ${d?`<span class="w-mini__date">${wDay(x.event_date)}</span>`:''}
    </div>
    <div class="w-mini__title">${esc(x.title)}</div>
    <div class="w-mini__meta"><span>${esc(x.location||'户外')}</span><span class="w-mini__price">${priceHtml(x.price,{pending:x.priceFrom==='pending'})}</span></div>
  </button>`;
}
function miniGear(x){
  return `<button class="w-mini w-mini--gear" type="button" onclick="openProductFromPacking(${x.id})">
    <div class="w-mini__media">${(x.coverUrl||x.image_url)?prodImgHtml(x.coverUrl||x.image_url,x.catalogView,'',x.name):WI.bag}</div>
    <div class="w-mini__title">${esc(x.name)}</div>
    <div class="w-mini__meta"><span class="w-mini__price">${priceHtml(x.price,{pending:x.priceFrom==='pending'})}</span></div>
  </button>`;
}

/* ── 活动列表 ───────────────────────────────────────────────────────────────
   2026-10-17 改版（参考图：松赞「在地探索」）：活动页 = 主题卡轮播 + 分类磁贴
   + 地区 chips + 瀑布流。活动表没有「类型」字段，两个筛选维度都从**真实字段**
   推导，不改后端、不让老板多维护一个字段：
     主题 ← 标题关键词。一场可以命中多个主题（「兴福寺徒步 × 森林颂钵疗愈」
           既是徒步也是疗愈），所以主题计数不去重、只按「能描述它」归类。
     地区 ← 地点串里的真实地名（川西高原 / 成都周边 / 其它地区）。
   没有活动的选项直接禁用（本项目惯例：不做点进去空一片的入口）；
   「其它地区」只在真有这类活动时才出现，不给永远点不动的入口。 */
const ACT_THEMES=[
  {k:'hike',  label:'徒步穿越', re:/徒步|登山|穿越|爬山|古道|山径|速降|攀冰|越野/},
  {k:'photo', label:'风光摄影', re:/摄影|金山|日照|风光|观景|星空|云海|日出|日落|雪山|航拍/},
  {k:'heal',  label:'疗愈静心', re:/疗愈|颂钵|冥想|禅修|森林|瑜伽|正念|温泉/},
  {k:'family',label:'亲子研学', re:/亲子|儿童|研学|夏令营|成长营|自然教育/}
];
/* 主题可多选命中：返回该活动命中的全部主题 key（磁贴计数与筛选共用）。 */
function actThemesOf(x){return ACT_THEMES.filter(t=>t.re.test(String(x.title||''))).map(t=>t.k)}
/* 城市筛选（2026-10-23 用户反馈：SaaS 面向全国，前端按城市筛选、定位默认当前城市）。
   城市来源优先级：活动显式 city 字段 > 老数据按 location 文本兜底推导（clubos-cities.js）。
   ACT_CITY='all' 表示全部；定位命中的城市若有活动，进入活动页默认跳到该市（见 renderActivityList 里的 locateCity）。 */
function actCityOf(x){return window.clubosCityOf?window.clubosCityOf(x):(x.city||'')}
function actCityLabel(c){return c==='all'?'全部':(c==='other'?'其它地区':c)}
let ACT_GEO_TRIED=false;
/* 浏览器定位 → 最近城市。进入活动页自动触发一次（force=false）；
   用户点「📍 定位我的城市」可手动重触发（force=true）。 */
function locateCity(force){
  if(!force&&ACT_GEO_TRIED)return;ACT_GEO_TRIED=true;
  if(!navigator.geolocation||!window.clubosNearestCity)return;
  try{navigator.geolocation.getCurrentPosition(pos=>{
    const c=window.clubosNearestCity(pos.coords.latitude,pos.coords.longitude);
    if(c){ACT_CITY_LOCATED=c;const has=ACT_ALL.some(x=>actCityOf(x)===c);if(ACT_CITY==='all'&&has)ACT_CITY=c;renderActivityRegions();renderActivityList();}
  },()=>{},{timeout:6000,maximumAge:600000});}catch(e){}
}
function actThemeLabel(k){const t=ACT_THEMES.find(x=>x.k===k);return t?t.label:'全部'}
/* 瀑布流卡片（首页 / 活动页共用）：双列网格，封面 + 标题 + 「日期 · 价格」一行。
   2026-10-18 用户反馈：图上的日期角标去掉、副标题只留「活动日期+价格」（地点不上卡）。
   没封面走渐变兜底，不造灰假图块（顾客会把灰块当成「图挂了」）。
   定义在 web.js（基础层）：web-biz.js 的首页瀑布流与活动页列表都调它。 */
function feedCard(x){
  const cov=x.cover||'';
  /* 日期：标准日期出「M月D日」；模糊值（如「2026年10月（具体日期待定）」）取括号前一段；
     什么都没有才是「团期待定」。 */
  const dt=wDate(x.event_date);
  const dl=dt?(dt.m+'月'+dt.d+'日'):String(x.event_date||'').split('（')[0].trim();
  return `<button class="w-fd" type="button" onclick="openAct(${Number(x.id)})" aria-label="${esc(x.title)} 详情">
    <div class="w-fd__media${cov?'':' is-fallback'}">${cov?`<img src="${esc(cov)}" alt="" loading="lazy">`:''}</div>
    <div class="w-fd__copy">
      <h3>${esc(x.title)}</h3>
      <div class="w-fd__meta"><span>${dl?esc(dl):'团期待定'}</span><b>${priceHtml(x.price,{unit:'/人',pending:x.priceFrom==='pending'})}</b></div>
    </div>
  </button>`;
}
/* 数据加载兜底：**生效实现在 web-biz.js（后加载覆盖优先）**——那一版还负责主题卡
   轮播。这里留一份等价兜底：web-biz.js 万一没加载完，活动页仍能列出活动
   （只是没有轮播），不会整个列表页空白。 */
async function loadActivities(){
  const car=$('#actFeatured');
  if(car){car.innerHTML='';car.style.display='none'}
  skel('#publicActivities',4);
  try{
    ACT_ALL=await api(`/api/public/clubs/${CLUB}/activities`);
    renderActivityList();
  }catch(e){loaderError('#publicActivities',e,'loadActivities 加载失败')}
}
/* 分类磁贴：一行带图选项（参考图「在地探索」那一行）。
   2026-11-06 起分类由**后台自定义**（clubs 后台「活动分类」维护：增删 / 改名 / 换图 /
   排序 / 停用；活动归属在活动详情勾选，接口下发 categoryIds）。磁贴图优先用后台传的
   分类图；后台没传图时退回「该分类下第一场活动的真实封面」；后端没配置或拉取失败时
   整体退回旧的标题正则自动分类（ACT_THEMES）—— 老体验兜底，不会白屏也不会空一行。
   首帧先用兜底渲染，分类数据异步到货后重渲染一次（loadActivityCats）。
   「全部」是品牌绿实心磁贴，与自定义磁贴一眼区分，也是「清除分类筛选」的固定入口。 */
let ACT_CATS=[],ACT_CATS_LOADED=false;
function actCatsCustom(){return ACT_CATS_LOADED&&ACT_CATS.length>0}
async function loadActivityCats(){
  if(ACT_CATS_LOADED)return;ACT_CATS_LOADED=true;
  try{ACT_CATS=await api(`/api/public/clubs/${CLUB}/activity-categories`)||[]}catch(e){ACT_CATS=[]}
  if(actCatsCustom()){
    /* 兜底帧期间用户可能已点了一个正则主题 key；切到自定义分类后那个 key 不存在了，归位「全部」。 */
    if(ACT_CAT!=='all'&&!ACT_CATS.some(c=>String(c.id)===String(ACT_CAT)))ACT_CAT='all';
    renderActivityList();
  }
}
function actCatLabel(k){
  if(k==='all')return '';
  if(actCatsCustom()){const c=ACT_CATS.find(x=>String(x.id)===String(k));return c?c.name:''}
  return actThemeLabel(k);
}
function renderActivityCats(){
  const box=$('#actCats');if(!box)return;
  const custom=actCatsCustom();
  const tiles=custom
    ?[{k:'all',label:'全部',count:ACT_ALL.length}].concat(ACT_CATS.map(c=>({k:String(c.id),label:c.name,img:c.imageUrl||'',count:c.count||0})))
    :[{k:'all',label:'全部'}].concat(ACT_THEMES);
  box.innerHTML=tiles.map(t=>{
    const isAll=t.k==='all';
    const n=custom?(t.count||0):(isAll?ACT_ALL.length:ACT_ALL.filter(x=>actThemesOf(x).includes(t.k)).length);
    const off=!isAll&&n===0;
    /* 图源：后台分类图 > 该分类第一场有封面活动的封面 > 品牌渐变兜底。 */
    let cov=custom?(t.img||''):'';
    if(!cov&&!isAll){const first=ACT_ALL.find(x=>actThemesOf(x).includes(t.k)&&x.cover);if(first)cov=first.cover}
    return `<button class="w-cat${t.k===ACT_CAT?' on':''}${isAll?' w-cat--all':''}${!isAll&&!cov?' is-fallback':''}${off?' is-off':''}" type="button" data-c="${t.k}"${off?' disabled':''} aria-pressed="${t.k===ACT_CAT}">
      <span class="w-cat__img"${cov?` style="background-image:url('${esc(cov)}')"`:''}></span>
      ${cov?`<img class="w-cat__pic" src="${esc(cov)}" alt="" loading="lazy" onerror="if(this.parentNode){this.closest('.w-cat').classList.add('is-fallback')}this.remove()">`:''}
      <span class="w-cat__scrim"></span>
      <span class="w-cat__label"><b>${esc(t.label)}</b><i>${n} 场</i></span>
    </button>`;
  }).join('');
  loadActivityCats();
}
/* 地区 chips：第二道筛选。计数为 0 的地区禁用；「其它地区」只在真有这类活动时
   才出现（不占位、不点空）。 */
function renderActivityRegions(){
  const box=$('#activityChips');if(!box)return;
  /* 城市 chips：第二道筛选。计数按「活动显式 city + 老数据 location 兜底」归组；
     定位命中城市带 📍 标记；「其它地区」只在真有这类（无城市归属）活动时才出现。 */
  const counts={};
  ACT_ALL.forEach(x=>{const c=actCityOf(x);if(c)counts[c]=(counts[c]||0)+1});
  const cities=Object.keys(counts);
  const other=ACT_ALL.filter(x=>!actCityOf(x)).length;
  cities.sort((a,b)=>{
    if(ACT_CITY_LOCATED){if(a===ACT_CITY_LOCATED)return -1;if(b===ACT_CITY_LOCATED)return 1;}
    return (counts[b]||0)-(counts[a]||0);
  });
  let html='';
  if(!ACT_CITY_LOCATED)html+=`<button class="w-chip w-chip--loc" type="button" data-city="locate">📍 定位我的城市</button>`;
  html+=`<button class="w-chip${ACT_CITY==='all'?' on':''}" type="button" data-city="all">全部<i>${ACT_ALL.length}</i></button>`;
  for(const c of cities){
    const loc=ACT_CITY_LOCATED===c?' <span class="w-chip__loc" title="已定位到当前城市">📍</span>':'';
    html+=`<button class="w-chip${ACT_CITY===c?' on':''}" type="button" data-city="${esc(c)}">${esc(c)}${loc}<i>${counts[c]}</i></button>`;
  }
  if(other>0)html+=`<button class="w-chip${ACT_CITY==='other'?' on':''}" type="button" data-city="other">其它地区<i>${other}</i></button>`;
  box.innerHTML=html;
  /* 城市下拉按钮（2026-11-17）：文案/激活态跟随当前城市，定位副标题跟随定位结果。
     面板开合由 #actCityBtn 的点击事件单独负责，这里只同步展示，不强行收起。 */
  const bar=$('#actCityBarLabel');
  /* 2026-11-18：未筛选时按钮文案精简为「城市」（原「全部城市」太长，与搜索框同排显挤） */
  if(bar)bar.textContent=ACT_CITY==='all'?'城市':actCityLabel(ACT_CITY);
  const barBtn=$('#actCityBtn');
  if(barBtn)barBtn.classList.toggle('is-on',ACT_CITY!=='all');
  const locTip=$('#actCityLocated');
  if(locTip)locTip.textContent=ACT_CITY_LOCATED?('已定位 · '+ACT_CITY_LOCATED):'选择城市查看对应活动';
}
function resetActFilters(){ACT_CAT='all';ACT_CITY='all';ACT_Q='';const s=$('#actSearch');if(s)s.value='';renderActivityList()}
function renderActivityList(){
  const box=$('#publicActivities');if(!box)return;
  /* 进入活动页主动按浏览器定位的城市预筛（仅一次）：命中且该市有活动就默认跳到该市；
     不命中或用户拒绝定位则保持「全部」。 */
  locateCity();
  /* 磁贴 / chips / 列表都必须在这里渲染：从首页进活动页时 ACT_ALL 已经由
     loadHome 填好，wv() 会走「已有数据 → 直接渲染」的快路径、根本不经过
     loadActivities()，挂在 loadActivities 里的东西会被整个跳过。
     （2026-09-29 同一个模式连踩三次：活动 chips、装备 cats/tabs、消费端 toolbar。） */
  renderActivityCats();renderActivityRegions();
  let list=ACT_ALL.slice();
  /* 顶栏放大镜落到这里：按标题 / 地点 / 简介做包含匹配（BUG-CUX-003）。
     活动表没有全文索引，在已加载的 ACT_ALL 上过滤即可，不改后端契约。 */
  const aq=String(ACT_Q||'').trim().toLowerCase();
  if(aq)list=list.filter(x=>[x.title,x.name,x.location,x.summary,x.subtitle,x.description]
    .some(v=>String(v||'').toLowerCase().includes(aq)));
  if(ACT_CAT!=='all'){
    if(actCatsCustom())list=list.filter(x=>(x.categoryIds||[]).includes(Number(ACT_CAT)));
    else list=list.filter(x=>actThemesOf(x).includes(ACT_CAT));
  }
  if(ACT_CITY!=='all')list=list.filter(x=>{if(ACT_CITY==='other')return !actCityOf(x);return actCityOf(x)===ACT_CITY});
  /* 最新上架的排最前（id 倒序 = 上架顺序），与首页瀑布流同一口径。 */
  list.sort((a,b)=>Number(b.id||0)-Number(a.id||0));
  box.innerHTML=list.map(feedCard).join('');
  const cnt=$('#actCount');
  if(cnt){
    const flt=[ACT_CAT!=='all'?actCatLabel(ACT_CAT):'',ACT_CITY!=='all'?actCityLabel(ACT_CITY):'',ACT_Q?('搜索「'+ACT_Q+'」'):''].filter(Boolean);
    const located=ACT_CITY_LOCATED&&ACT_CITY===ACT_CITY_LOCATED?'（已在 '+ACT_CITY_LOCATED+' 附近）':'';
    cnt.textContent=ACT_ALL.length
      ?(flt.length?flt.join(' · ')+' · 共 '+list.length+' 场'+located:'共 '+list.length+' 场可报名'+located)
      :'暂时没有已发布的活动';
  }
  const emp=$('#activityEmpty');
  if(emp)emp.innerHTML=list.length?'':`<div class="w-empty">${WI.empty}<div>没有找到匹配的活动</div><div style="margin-top:6px">${ACT_Q?'换个关键词，或':(ACT_CITY!=='all'?'当前城市暂无活动，':'换个分类或')}清除筛选看看全部。</div><button class="w-retry" type="button" onclick="resetActFilters()">清除筛选</button></div>`;
}

/* ── 装备商城 ─────────────────────────────────────────────────────────────── */
async function loadMall(){
  skel('#publicProducts',4);try{const box=$('#publicProducts');
  if(box&&!box.children.length)box.innerHTML=wSkMini(4);
  MALL_ALL=await api(`/api/public/clubs/${CLUB}/mall/products`);
  renderMall();renderCartBadge();
  /* 分享出去的商品链接带 #pd=<id>：拉完列表后直接进那件商品的详情页。
     只认一次（_pdDeepTried）—— 否则每次切回装备 tab 都会把用户扔进详情。 */
  if(!window._pdDeepTried){
    window._pdDeepTried=true;
    const m=/^#pd=(\d+)$/.exec(location.hash||'');
    if(m)openProduct(Number(m[1]));
  }
}catch(e){loaderError('#publicProducts',e,'loadMall 加载失败')}}
/* 左侧竖栏是分类，右侧 tab 是排序 —— 参考图那种「男士/女士/鞋履 + 软壳夹克/三合一」是两级品类，
   我们库里没有第二层，硬造一层只会让老板在后台多维护一堆没意义的字段。这里把它变成顾客真会用的排序。 */
const MALL_SORTS=[
  {k:'rec',label:'推荐'},
  {k:'low',label:'价格从低到高',cmp:(a,b)=>Number(a.price||0)-Number(b.price||0)},
  {k:'high',label:'价格从高到低',cmp:(a,b)=>Number(b.price||0)-Number(a.price||0)}
];
/* 分类导轨的英文副标：参考图是「中文大字 + 英文小字」两行。
   只给**库里真实存在**的分类配英文；配不到的分类改印在售件数 —— 不硬编一个英文别名凑版式。 */
const MALL_EN={'全部':'ALL','服装':'APPAREL','背包':'PACKS','徒步装备':'TREKKING','露营装备':'CAMPING',
  '鞋履':'FOOTWEAR','配件':'ACCESSORIES','装备':'GEAR','睡袋':'SLEEPING','炊具':'COOKWARE'};
/* ── 品牌 / 人群筛选（2026-10-24 多品牌化）────────────────────────────────
   左侧竖栏留给「品类」（顾客认这个），品牌和人群是横排 chip 放在搜索框上方。
   ★ 只有一个品牌时整行不画：一个选项的筛选器只是噪音。
   ★ 筛选在已加载的 MALL_ALL 上做（和 MALL_CAT 同一套），不再回源拉一次 ——
     商城本来就把整个在售池拉下来了，按品牌回源只是多一次往返。 */
const MALL_GENDERS=[{v:'male',label:'男款'},{v:'female',label:'女款'},{v:'unisex',label:'中性'},{v:'kids',label:'儿童'}];
let MALL_BRAND='',MALL_GENDER='';
function mallBrands(){return Array.from(new Set((MALL_ALL||[]).map(x=>x.brand_name).filter(Boolean)))}
function renderMallFilters(){
  const box=$('#mallFilters');if(!box)return;
  const brands=mallBrands();
  const hasGender=(MALL_ALL||[]).some(x=>x.gender&&x.gender!=='unisex');
  if(brands.length<2&&!hasGender){box.innerHTML='';box.hidden=true;return}
  box.hidden=false;
  const chips=[];
  if(brands.length>=2){
    chips.push('<span class="w-shop__flabel">品牌</span>');
    chips.push(`<button class="${MALL_BRAND===''?'on':''}" type="button" data-b="">全部</button>`);
    brands.forEach(b=>chips.push(`<button class="${MALL_BRAND===b?'on':''}" type="button" data-b="${esc(b)}">${esc(b)}</button>`));
  }
  if(hasGender){
    chips.push('<span class="w-shop__flabel">人群</span>');
    chips.push(`<button class="${MALL_GENDER===''?'on':''}" type="button" data-g="">全部</button>`);
    MALL_GENDERS.forEach(g=>chips.push(`<button class="${MALL_GENDER===g.v?'on':''}" type="button" data-g="${g.v}">${g.label}</button>`));
  }
  box.innerHTML=chips.join('');
}
/* 2026-11-04：左侧分类顺序改由后台「品类管理 → 排序」决定（product_categories.sort，
   后端随商品下发 category_sort）。数字越小越靠前；没配的分类按首次出现顺序排后面。
   「全部商品」永远第一 —— 它不是字典表里的品类。 */
function mallCats(){
  const m={};
  (MALL_ALL||[]).forEach((x,i)=>{
    const c=String(x.category||'').trim();if(!c)return;
    const raw=x.category_sort,s=Number(raw);
    const v=(raw!=null&&Number.isFinite(s))?s:9999;
    if(!m[c]||v<m[c].s)m[c]={s:v,i:i};
  });
  return ['全部'].concat(Object.keys(m).sort((a,b)=>m[a].s-m[b].s||m[a].i-m[b].i));
}
function renderMallCats(){
  const box=$('#mallCats');if(!box)return;
  const cats=mallCats();
  if(!cats.includes(MALL_CAT))MALL_CAT='全部';
  const cnt=c=>c==='全部'?MALL_ALL.length:MALL_ALL.filter(x=>x.category===c).length;
  box.innerHTML=cats.map(c=>{
    const sub=MALL_EN[c]||(cnt(c)+' 件');
    return `<button class="${c===MALL_CAT?'on':''}" type="button" data-c="${esc(c)}"${c===MALL_CAT?' aria-current="true"':''}><span class="w-shop__cat">${esc(c==='全部'?'全部商品':c)}</span><span class="w-shop__en">${esc(sub)}</span></button>`;
  }).join('');
}
function renderMallTabs(){
  const box=$('#mallTabs');if(!box)return;
  box.innerHTML=MALL_SORTS.map(s=>`<button class="${s.k===MALL_SORT?'on':''}" type="button" data-s="${s.k}">${s.label}</button>`).join('');
}
/* ── 主视觉轮播 ───────────────────────────────────────────────────────────
   用户 2026-10-17 要求：这块要能自动轮播，并且每张图都能点进**对应的商品**。
   所以片子不再是纯品牌影像 —— 优先取在售商品的真实图片，一张片子绑定一个商品 id，
   点进商品详情页；只有当在售商品**一张图都没有**时才退回活动封面（纯影像、不可点，
   点进去背后没有商品，只能给顾客一个空承诺），再没有就走品牌渐变兜底。
   最多 5 张：主视觉是入口，不是相册。 */
const MALL_HERO_MAX=5;
const MALL_HERO_MS=4200;     /* 自动轮播间隔 */
const MALL_HERO_HOLD=7000;   /* 用户自己滑动后先停这么久，再接着自动播 */
let MALL_HERO_ACTS=[],_heroActTried=false,_heroTimer=0,_heroHoldTimer=0,_mallHeroSig='';

function heroSlides(){
  const out=[];
  /* 2026-11-04 用户要求：只有后台上架时勾了「设为主推款」的商品才进大图广告位。
     一件都没设就返回空数组 → renderMallHero 整块隐藏，不再拿最新商品/活动封面凑数。 */
  (MALL_ALL||[]).forEach(x=>{
    if(out.length>=MALL_HERO_MAX)return;
    if(!(Number(x.is_featured||0)===1||x.isFeatured===1||x.isFeatured===true))return;
    const u=productImages(x)[0];          /* 第一张就是商品卡上的主图，两处保持同一张 */
    if(!u)return;
    out.push({pid:x.id,url:u,view:x.catalogView,name:x.name||'',price:Number(x.price||0),stock:Number(x.stock||0)});
  });
  return out;
}
/* 活动封面按需拉一次。**不能读 ACT_ALL** —— C 端首页真正的渲染在 web-biz.js，
   web.js 里的 loadHome 是死代码，从首页点进装备页时 ACT_ALL 还是空的（实测过）。
   只有「商品一张图都没有」才需要它，所以平时这个请求根本不发。 */
async function ensureHeroCovers(){
  if(_heroActTried)return;
  _heroActTried=true;
  try{
    const acts=await api(`/api/public/clubs/${CLUB}/activities`);
    MALL_HERO_ACTS=Array.isArray(acts)?acts:[];
    renderMallHero();
  }catch(e){/* 拉失败就维持品牌渐变兜底，不打断商城主体 */}
}

function renderMallHero(){
  const box=$('#mallHero');if(!box)return;
  const slides=heroSlides();
  const sig=slides.map(x=>(x.pid==null?'-':x.pid)+'@'+x.url).join('|')+'#'+MALL_ALL.length;
  /* 搜索每敲一个字都会重跑 renderMall，主视觉不该跟着重建（会把轮播拨回第一张）。 */
  if(sig===_mallHeroSig&&box.children.length)return;
  _mallHeroSig=sig;
  heroStop();
  /* 2026-11-04 用户要求：去掉大图右上角「商品 12 件」角标（信息噪音、还挡图）。 */
  const badge='';
  const tag='<span class="w-shop__htag">本季新品</span>';
  if(!slides.length){
    box.hidden=true;box.innerHTML='';heroStop();return;
  }
  box.hidden=false;
  const dots=slides.map((_,i)=>`<button type="button" class="${i?'':'on'}" data-hd="${i}" aria-label="第 ${i+1} 张" onclick="heroGo(${i})"></button>`).join('');
  box.innerHTML=`<div class="w-shop__hwrap"><div class="w-shop__htrack" id="mallHeroTrack">`
    +slides.map((x,i)=>{
      const cap=x.name
        ? `<span class="w-shop__hcap"><b>${esc(x.name)}</b>${x.price!=null?`<i>${money(x.price)}</i>`:''}</span>`
        : '';
      const img=x.view?prodImgHtml(x.url,x.view,'',x.name):`<img src="${esc(x.url)}" alt="${esc(x.name)}"${i?' loading="lazy"':''} draggable="false">`;
      /* 有商品 id 的片子渲染成 <button>：语义就是「点我进商品」，键盘/读屏都能用；
         没有商品的（活动封面兜底）渲染成 div，去掉可点暗示。 */
      return x.pid!=null
        ? `<button type="button" class="w-shop__hslide" data-hp="${x.pid}" aria-label="${esc(x.name)}，查看商品详情" onclick="openProduct(${x.pid})">${img}${cap}</button>`
        : `<div class="w-shop__hslide" aria-hidden="true">${img}</div>`;
    }).join('')
    +`</div>${badge}${tag}</div>`
    +(slides.length>1?`<div class="w-shop__hdots" id="mallHeroDots">${dots}</div>`:'');
  if(slides.length>1)bindMallHero();
}

function heroSlideCount(){const t=$('#mallHeroTrack');return t?t.children.length:0}
function heroIdx(){
  const t=$('#mallHeroTrack');if(!t||!t.children.length)return 0;
  return Math.max(0,Math.min(t.children.length-1,Math.round(t.scrollLeft/Math.max(1,t.clientWidth))));
}
function heroDots(k){
  document.querySelectorAll('#mallHeroDots button').forEach((d,j)=>d.classList.toggle('on',j===k));
}
/* 跳到第 i 张。用 scroll-snap 容器原生的 scrollTo，不做 transform 位移 ——
   手指滑动和自动轮播走同一套，位置状态只有一个（scrollLeft），不会互相打架。 */
function heroGo(i){
  const t=$('#mallHeroTrack');const n=heroSlideCount();if(!t||!n)return;
  const k=((Number(i)||0)%n+n)%n;
  t.scrollTo({left:Math.round(k*t.clientWidth),behavior:'smooth'});
  heroDots(k);
}
function heroStop(){clearInterval(_heroTimer);_heroTimer=0}
function heroPlay(){
  heroStop();
  const t=$('#mallHeroTrack');
  /* 容器被藏起来（进详情/结算/购物车）或只有一张时不播：空转的定时器只会白烧电。 */
  if(!t||!t.offsetParent||t.children.length<2||document.hidden)return;
  _heroTimer=setInterval(()=>{
    const el=$('#mallHeroTrack');
    if(!el||!el.offsetParent||document.hidden)return;
    heroGo(heroIdx()+1);
  },MALL_HERO_MS);
}
/* 用户自己动了就先停手，等他看完再接着播 —— 和手指抢着滑是最差的体验。 */
function heroHold(){
  heroStop();clearTimeout(_heroHoldTimer);_heroHoldTimer=setTimeout(heroPlay,MALL_HERO_HOLD);
}
function bindMallHero(){
  const t=$('#mallHeroTrack');if(!t)return;
  let wt=0;
  /* 滚动停下 60ms 再量：惯性滚动期间每帧读 scrollLeft 会让指示点乱跳。 */
  const sync=()=>{clearTimeout(wt);wt=setTimeout(()=>heroDots(heroIdx()),60)};
  t.addEventListener('scroll',sync,{passive:true});
  ['pointerdown','touchstart','wheel'].forEach(ev=>t.addEventListener(ev,heroHold,{passive:true}));
  heroDots(heroIdx());
  heroPlay();
}

function renderMall(){
  const box=$('#publicProducts');if(!box)return;
  /* 和 renderActivityList 同一个坑：MALL_ALL 可能已由首页 loadHome 填好，
     wv() 走快路径直接进这里，左侧分类栏 / 排序 tab 就不会渲染。
     分类与 tab 只依赖 MALL_ALL，放在这里等价于「每次重渲染前先校正一次」。 */
  renderMallCats();renderMallTabs();renderMallFilters();renderMallHero();
  /* 收掉 experience-consumer.js 注入的 #uxGearFilter：它自带一个装备搜索框，
     而本页已有自己的搜索框，两个框同时出现是明显的功能重复。
     它给卡片加的 ux-gear-card 类名不受影响。
     ★ 只靠这一行删不干净：loadMall 的包装层是在 renderMall **跑完之后**才注入的，
     所以注入方自己也加了同一判断（见 experience-consumer.js），这里算双保险。 */
  document.getElementById('uxGearFilter')?.remove();
  let list=MALL_ALL.slice();
  if(MALL_CAT!=='全部')list=list.filter(x=>x.category===MALL_CAT);
  if(MALL_BRAND)list=list.filter(x=>x.brand_name===MALL_BRAND);
  if(MALL_GENDER)list=list.filter(x=>x.gender===MALL_GENDER);
  const q=(($('#gearSearch')&&$('#gearSearch').value)||'').trim().toLowerCase();
  if(q)list=list.filter(x=>((x.name||'')+' '+(x.category||'')).toLowerCase().includes(q));
  const s=MALL_SORTS.find(x=>x.k===MALL_SORT);
  if(s&&s.cmp)list=list.sort(s.cmp);
  box.innerHTML=list.length?list.map(productCard).join('')
    :`<div class="w-empty" style="grid-column:1/-1">${WI.empty}<div>${q?'没有匹配的装备':'这个分类暂时没有在售装备'}</div>${q?'<div style="margin-top:6px">换个关键词，或清空搜索。</div>':''}</div>`;
  /* 区块头：标题跟当前分类走（参考图里标题就是当前分类 + 一行英文小字）。 */
  const ttl=$('#mallTitle'),en=$('#mallEn'),sub=$('#mallSub');
  const catTitle=MALL_CAT==='全部'?'全部商品':MALL_CAT;
  if(ttl)ttl.textContent=catTitle;
  if(en)en.textContent=MALL_EN[MALL_CAT]||(MALL_CAT==='全部'?'ALL':'');
  const filt=[MALL_BRAND,MALL_GENDER?MALL_GENDERS.find(g=>g.v===MALL_GENDER)?.label:''].filter(Boolean).join(' · ');
  if(sub)sub.textContent=(filt?`${filt} · `:'')+(q
    ? `「${q}」匹配 ${list.length} 件 · 共 ${MALL_ALL.length} 件商品`
    : (MALL_CAT==='全部'
        ? `${window.__clubName||'俱乐部'} · 共 ${MALL_ALL.length} 件商品`
        : `${MALL_CAT} · 共 ${list.length} 件商品`));
}
/* 商品卡必须带 .web-card 类：experience-consumer.js 是按 `#publicProducts .web-card` 数商品张数的，
   卡片换类名它就会判定「0 件在售」并把整个容器换成空态文案。外观由 .w-product 覆盖。
   版式对齐参考稿：方图 → 名称（两行）→「分类」小字 → 价格；产品图上不放购物标。
   ★ 2026-10-18 起卡片**不再印库存数字**：顾客关心的是「能不能买」，不是仓库里剩几件；
     真的售罄时靠角标「缺货」+ 加购钮消失表达，不需要把数量写在卡上。 */
function productCard(x){
  const displayOnly=x.displayOnly===true,out=displayOnly||Number(x.stock||0)<=0,cat=x.category||'装备',unavailable=displayOnly?'暂不可购买':'暂时缺货';
  /* 无封面时不要留白底空方图：品牌渐变 + 商品首字；不叠购物袋图标，
     产品图上不放任何购物标（加购统一在商品详情页完成）。
     媒体区从 1:1 收到 4:3，名称与价格提前进入首屏；有真实图时完全不受影响。 */
  const cover=x.coverUrl||x.image_url;
  const mediaInner=cover
    ? prodImgHtml(cover,x.catalogView,'',x.name)
    : '<span class="w-product__mono">'+esc(String(x.name||'装')[0]||'装')+'</span>';
  /* 参考图的卡片没有按钮，整张卡就是入口。去掉按钮后必须补 aria-label ——
     读屏用户看不到图，只剩名字和价格能说明这是一件什么商品。
     键盘通路（Enter/空格）由 bindWebEvents 的 keydown 委托补齐（on 属性只绑 click）。 */
  return `<div class="web-card w-product${out?' is-out':''}" role="button" tabindex="0"
    aria-label="${esc(x.name)}，${money(x.price)}${out?'，'+unavailable:''}" onclick="openProduct(${x.id})">
    <div class="w-product__media${cover?'':' is-fallback'}">${mediaInner}${out?'<span class="w-product__flag">'+(displayOnly?'商品展示':'缺货')+'</span>':''}</div>
    <div class="w-product__inner">
      <div class="w-product__name">${esc(x.name)}</div>
      <div class="w-product__meta">${x.brand_name?esc(x.brand_name)+' · ':''}${esc(cat)}${out?' · '+unavailable:''}</div>
      <div class="w-product__price">${money(x.price)}</div>
    </div>
  </div>`;
}
/* 列表页快速加购：列表里没有会员价（会员价跟人走），所以这里只负责「放进购物车」，
   真正的价格在打开购物车时按商品详情接口回源核对 —— 列表价与结算价不会各说各话。 */
function quickAdd(pid){
  const p=(MALL_ALL||[]).find(x=>String(x.id)===String(pid));
  if(!p){toast('这件装备暂时看不了');return}
  if(p.displayOnly){toast('这件商品暂不可购买');return}
  if(Number(p.stock||0)<=0){toast('这件装备暂时缺货');return}
  const vs=(p.variants||[]).filter(v=>v&&v.id!=null&&Number(v.stock||0)>0);
  const v=vs.length>1?vs[0]:null;
  cartAdd(p.id,v?v.id:null,1);
  toast(v?`已加入购物车 · ${v.name}`:'已加入购物车');
}

/* ── 购物车（本地） ─────────────────────────────────────────────────────────
   本地只存「商品 id / 规格 id / 数量」三件事，价格与库存一律在打开购物车、结算时
   按后端实时数据核对 —— 后台改价、下架、售罄都不会被一张旧缓存骗过去。
   没有服务端购物车是刻意的：这个项目没有跨设备登录态，服务端车会变成一份没人清的死数据。 */
const CART_KEY='clubos_cart_v1';
let CART_DETAILS={};
function cartLines(){
  try{const v=JSON.parse(localStorage.getItem(CART_KEY)||'[]');return Array.isArray(v)?v.filter(x=>x&&x.productId):[]}catch(e){return []}
}
function cartSave(list){
  try{localStorage.setItem(CART_KEY,JSON.stringify(list))}catch(e){}
  renderCartBadge();
}
function cartKeyOf(x){return String(x.productId)+'|'+String(x.variantId||'')}
function cartAdd(pid,vid,qty){
  const list=cartLines(),k=String(pid)+'|'+String(vid||'');
  const hit=list.find(x=>cartKeyOf(x)===k);
  if(hit)hit.qty=Math.min(99,Number(hit.qty||1)+Math.max(1,Number(qty||1)));
  else list.push({productId:Number(pid),variantId:vid||null,qty:Math.max(1,Number(qty||1))});
  cartSave(list);
}
function cartRemove(k){cartSave(cartLines().filter(x=>cartKeyOf(x)!==k));paintCart()}
function cartStep(k,d){
  const list=cartLines(),hit=list.find(x=>cartKeyOf(x)===k);
  if(!hit)return;
  hit.qty=Math.min(99,Math.max(1,Number(hit.qty||1)+Number(d||0)));
  cartSave(list);paintCart();
}
function cartClear(){cartSave([]);CART_DETAILS={}}
function cartCount(){return cartLines().reduce((s,x)=>s+Math.max(1,Number(x.qty||1)),0)}
function renderCartBadge(){
  const n=cartCount();
  /* 三颗角标：顶栏购物车钮 + 商品详情页顶栏 + 详情页吸底条。
     后两颗只在详情页渲染后才存在于 DOM，取不到就跳过（原来是 `if(!b)return`，
     结果详情页加购后角标永远是 0 —— 实测踩过）。 */
  ['cartBadge','pdBarBadge','pdFootBadge'].forEach(id=>{
    const b=document.getElementById(id);if(!b)return;
    b.textContent=n>99?'99+':String(n);
    b.hidden=n<=0;
  });
  document.getElementById('cartBadge')?.parentElement?.classList.toggle('has',n>0);
}
/* 购物车里的商品详情：带 user_id 回源才有 memberPrice（列表接口是公共数据，不带会员价）。 */
function cartFindProduct(pid){return (MALL_ALL||[]).find(x=>String(x.id)===String(pid))||null}
function cartDetail(pid){const k=String(pid);if(CART_DETAILS[k]!==undefined)return CART_DETAILS[k];return cartFindProduct(pid)}
function cartVariantOf(p,vid){if(!p||vid==null)return null;return (p.variants||[]).find(v=>String(v.id)===String(vid))||null}
function cartTotals(){
  let gross=0,unit=0,count=0,bad=0;
  cartLines().forEach(l=>{
    const p=cartDetail(l.productId);if(!p){bad++;return}
    const v=cartVariantOf(p,l.variantId),q=Math.max(1,Number(l.qty||1));
    const st=v?Number(v.stock||0):Number(p.stock||0);
    if(st<=0)bad++;
    gross+=productPrice(p,v)*q;unit+=memberPriceOf(p,v)*q;count+=q;
  });
  return {gross,unit,cut:Math.max(0,gross-unit),count,bad};
}
async function openCart(){
  wviewShow('wmall');
  heroStop();
  const shop=document.querySelector('#wmall .w-shop');if(shop)shop.style.display='none';
  const d=$('#productDetail');if(d){d.innerHTML='';d.style.display='none'}
  const k=$('#gearCheckout');if(k){k.innerHTML='';k.style.display='none'}
  window.scrollTo({top:0,behavior:'instant'});
  await renderCart();
}
async function renderCart(){
  const box=$('#cartView');if(!box)return;
  box.style.display='block';
  const lines=cartLines();
  if(!lines.length){
    box.innerHTML=`<div class="w-cart"><div class="w-cart__hd"><button class="w-back" type="button" onclick="showMallList()">${WI.back}继续购物</button></div>
      <div class="w-cart__empty">${WI.bag}<b>购物车是空的</b><span>挑一两件山系装备，结算时会员折扣自动生效。</span><button class="w-act" type="button" onclick="showMallList()">去逛逛</button></div></div>`;
    return;
  }
  box.innerHTML=`<div class="w-cart"><div class="w-cart__hd"><span class="w-cart__title">购物车</span><span class="w-cart__cnt">${cartCount()} 件</span></div><div class="w-sk">${wSkRows(2)}</div></div>`;
  if(!MALL_ALL.length){try{MALL_ALL=await api(`/api/public/clubs/${CLUB}/mall/products`)}catch(e){}}
  await Promise.all(lines.map(async l=>{
    const k=String(l.productId);
    if(CART_DETAILS[k]!==undefined)return;
    try{CART_DETAILS[k]=await api(`/api/public/clubs/${CLUB}/mall/products/${l.productId}?user_id=${USER}`)}catch(e){CART_DETAILS[k]=null}
  }));
  /* 下架商品直接从车里清掉：留着一条点不动、也不能结算的行，顾客只会以为购物车坏了。 */
  const alive=cartLines().filter(l=>cartDetail(l.productId));
  if(alive.length!==cartLines().length)cartSave(alive);
  paintCart();renderCartBadge();
}
function paintCart(){
  const box=$('#cartView');if(!box)return;
  const lines=cartLines();
  if(!lines.length){box.innerHTML=`<div class="w-cart"><div class="w-cart__hd"><button class="w-back" type="button" onclick="showMallList()">${WI.back}继续购物</button></div>
      <div class="w-cart__empty">${WI.bag}<b>购物车是空的</b><span>挑一两件山系装备，结算时会员折扣自动生效。</span><button class="w-act" type="button" onclick="showMallList()">去逛逛</button></div></div>`;return}
  const t=cartTotals();
  const rows=lines.map(l=>{
    const p=cartDetail(l.productId);if(!p)return '';
    const v=cartVariantOf(p,l.variantId),q=Math.max(1,Number(l.qty||1));
    const unit=memberPriceOf(p,v),orig=productPrice(p,v);
    const stock=v?Number(v.stock||0):Number(p.stock||0),dead=stock<=0;
    const img=(p.coverUrl)||(p.images&&p.images[0]&&(p.images[0].url||p.images[0]))||p.image_url||'';
    const k=cartKeyOf(l);
    return `<div class="w-cart__row${dead?' is-out':''}">
      <div class="w-cart__img">${img?prodImgHtml(img,p.catalogView,'',p.name):WI.bag}</div>
      <div class="w-cart__main">
        <div class="w-cart__name">${esc(p.name)}</div>
        <div class="w-cart__spec">${esc(p.category||'装备')}${v?' · '+esc(v.name):''}${dead?' · 暂时缺货':''}</div>
        <div class="w-cart__bottom">
          <div class="w-cart__price">${money(unit)}${unit<orig-0.004?`<s>${money(orig)}</s>`:''}</div>
          <div class="w-pd__qty">
            <button class="w-pd__qbtn" type="button" data-cstep="-1" data-k="${esc(k)}"${q<=1?' disabled':''} aria-label="减少数量">−</button>
            <output>${q}</output>
            <button class="w-pd__qbtn" type="button" data-cstep="1" data-k="${esc(k)}"${(dead||q>=stock)?' disabled':''} aria-label="增加数量">+</button>
          </div>
        </div>
      </div>
      <button class="w-cart__del" type="button" data-cdel="${esc(k)}" aria-label="从购物车移除${esc(p.name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button>
    </div>`;
  }).join('');
  box.innerHTML=`<div class="w-cart">
    <div class="w-cart__hd"><button class="w-back" type="button" onclick="showMallList()">${WI.back}继续购物</button><span class="w-cart__cnt">${t.count} 件</span></div>
    <div class="w-cart__list">${rows}</div>
    <div class="w-cart__tips">平台统一发货 · 会员折扣结算时自动生效 · 支持 7 天无理由（不影响二次销售）</div>
    <div class="w-cart__bar">
      <div class="w-cart__sum"><span>合计（${t.count} 件）</span><b>${money(t.unit)}</b>${t.cut>0?`<em>会员已省 ${money(t.cut)}</em>`:''}</div>
      <button class="w-cart__go" type="button" onclick="cartCheckout()"${t.bad?' disabled':''}>${t.bad?'有商品暂时缺货':'去结算'}</button>
    </div>
  </div>`;
}
document.addEventListener('click',e=>{
  const s=e.target.closest&&e.target.closest('#cartView [data-cstep]');
  if(s){e.preventDefault();cartStep(s.dataset.k,Number(s.dataset.cstep));return}
  const d=e.target.closest&&e.target.closest('#cartView [data-cdel]');
  if(d){e.preventDefault();cartRemove(d.dataset.cdel);}
});

/* ── 装备详情页 ───────────────────────────────────────────────────────────────
   和 openAct 一个套路（列表区留在 DOM 里靠 display 切，返回不用重拉），但多一层状态：
   图集滚到第几张、选了哪个规格、买几件。所以拆成「整块渲染一次 + 局部更新」。 */
let P_CUR=null,P_VID=null,P_QTY=1;

/* 图集只有一张时不画指示点：一排只有一个点是噪音。
   商品没有图就返回空数组，由调用方画占位 —— 不拿占位图冒充商品照。 */
function productImages(x){
  /* 头图（coverUrl）优先作为首图：C 端卡片 / 详情首图都读它；图集里若已有同 url 不重复。 */
  const cov = x.coverUrl || (x.images&&x.images[0]&&(x.images[0].url||x.images[0])) || x.image_url || '';
  if(!cov) return [];
  const rest=(x.images||[]).map(i=>typeof i==='string'?i:(i&&i.url)).filter(Boolean).filter(u=>u!==cov);
  return [cov, ...rest];
}
/* 只有一个规格时不显示规格选择区。迁移给无规格商品建的那个「默认」规格会混在
   variants 里，画一排只有一个按钮的「选择规格」，顾客会以为还有别的没加载出来。 */
function productVariants(x){
  const vs=(x.variants||[]).filter(v=>v&&v.id!=null);
  return vs.length>1?vs:[];
}
function productPrice(x,v){return v&&v.price!=null?Number(v.price):Number(x.price||0)}
function productStock(x,v){return v?Number(v.stock||0):Number(x.stock||0)}
/* 会员价：详情接口带 user_id 回源时会给 memberPrice（各规格也各带一份）。
   没有就按原价 —— 前端不自己乘折扣率，否则页面算的和结算算的不是同一个数，
   又会出现「页面说九折、结账按原价」这种对不上的账。 */
function memberPriceOf(x,v){
  if(v&&v.memberPrice!=null)return Number(v.memberPrice);
  if(x&&x.memberPrice!=null)return Number(x.memberPrice);
  return productPrice(x,v);
}
function curVariant(){
  if(!P_CUR)return null;
  return productVariants(P_CUR).find(v=>String(v.id)===String(P_VID))||null;
}
function showCheckoutPane(){
  const shop=document.querySelector('#wmall .w-shop');if(shop)shop.style.display='none';
  /* 详情页只藏不删：从确认单返回时要能原地回到详情，不用重新拉商品。 */
  const d=$('#productDetail');if(d)d.style.display='none';
  const cv=$('#cartView');if(cv){cv.innerHTML='';cv.style.display='none'}
  const k=$('#gearCheckout');if(k)k.style.display='block';
}
function showProductPane(){
  heroStop();
  const shop=document.querySelector('#wmall .w-shop');if(shop)shop.style.display='none';
  const cv=$('#cartView');if(cv){cv.innerHTML='';cv.style.display='none'}
  const k=$('#gearCheckout');if(k){k.innerHTML='';k.style.display='none'}
  const d=$('#productDetail');if(d)d.style.display='block';
}
function showMallList(){
  P_CUR=null;P_VID=null;P_QTY=1;PD_COLOR=null;
  const d=$('#productDetail');if(d){d.innerHTML='';d.style.display='none'}
  const k=$('#gearCheckout');if(k){k.innerHTML='';k.style.display='none'}
  const cv=$('#cartView');if(cv){cv.innerHTML='';cv.style.display='none'}
  const shop=document.querySelector('#wmall .w-shop');if(shop)shop.style.display='';
  if(MALL_ALL.length)renderMall();else loadMall();
  heroPlay();
}
/* 从活动详情页的出行清单点装备进来时的中转（用户 2026-10-06 要求：先看商品详情再决定买不买）。
   ★ 必须先切到 wmall 视图：#productDetail 是 wmall 的子节点，wmall 整体 display:none 时，
     openProduct 照样会把内容渲染进去，但页面停在活动详情上 —— 看起来就是「点了没反应」
     （与 openAct 当年同一个坑）。切完再等商城列表就位，让详情页的「返回装备列表」有东西可回。 */
async function openProductFromPacking(id){
  const btn=document.querySelector('.w-nav button[data-wv="wmall"]');
  if(btn)btn.click();else wviewShow('wmall');
  if(!MALL_ALL.length){try{await loadMall()}catch(e){/* 列表拉不到也照样尝试进详情，openProduct 会自己回源 */}}
  await openProduct(id);
}
window.openProductFromPacking=openProductFromPacking;
async function openProduct(id){
  const box=$('#productDetail');if(!box)return;
  showProductPane();
  box.innerHTML='<div class="w-pd__sk">'+wSkMini(1)+'</div>';
  let p=MALL_ALL.find(x=>String(x.id)===String(id));
  /* 详情页可能被直接打开或刷新（分享出去的链接），列表缓存里不一定有，
     这时候回源拉一次；拉不到才降级。 */
  /* 缓存里的商品是列表接口给的，没有会员价（会员价跟人走，不能进列表缓存），
     所以只要缺会员价就回源补一次 —— 否则商品页那句「会员折扣自动生效」
     就成了看不见的空头承诺。 */
  if(!p||p.memberPrice==null){
    try{p=await api(`/api/public/clubs/${CLUB}/mall/products/${id}?user_id=${USER}`)}catch(e){if(!p)p=null}
  }
  if(!p){
    box.innerHTML=`<div class="w-pad"><div class="w-empty" style="padding:64px 0">${WI.empty}<div>这件装备暂时看不了</div><div style="margin-top:6px">可能已下架，或者链接失效。</div><button class="w-act" type="button" style="margin-top:14px" onclick="showMallList()">返回装备列表</button></div></div>`;
    return;
  }
  P_CUR=p;
  const vs=productVariants(p);
  /* 默认选中第一个还有货的规格：和团期同理，默认落在售罄规格上，顾客点「立即购买」
     会被后端拒，还看不出为什么。全缺货时留第一个，由按钮的 disabled 说明。 */
  const first=vs.find(v=>Number(v.stock||0)>0)||vs[0]||null;
  P_VID=first?first.id:null;P_QTY=1;
  /* 选中规格自带颜色时，颜色行跟着落到那一色 —— 否则顾客看到的是「颜色一个没选、
     尺码却已经选中了」的半状态，不知道自己是基于哪一色在看价。 */
  PD_COLOR=(first&&first.color)||null;
  box.innerHTML=productDetailHtml();
  window.scrollTo({top:0,behavior:'instant'});
  bindProductGallery();pdBindScroll();
  renderCartBadge();
  const m=$('#pdMask'),sh=$('#pdSheet');
  if(m){m.classList.remove('on');m.hidden=true}
  if(sh){sh.classList.remove('on');sh.hidden=true}
}
/* ── 商品详情页（对标 PEAKTRACE 详情页）────────────────────────────────────
   版式来自参考稿：满宽图集（顶栏透明压在图上）→ 主信息（眉题 / 标题 / 副题 /
   价格行）→ 两条入口行 → 可折叠的「商品详情 / 产品信息 / 规格与库存」→ 商品推荐
   → 温馨提示 → 吸底操作条（购物车 + 加入购物车 + 立即购买）。
   ★ 规格与数量不占页面：点两颗 CTA 才从底部弹出选择层 —— 参考稿就是这么分的，
     「看」和「选」是两个动作，混在一页里信息密度会塌。
   ★ 页面每一行都得有真数据：眉题取分类、副题取货号、产品信息取库存与会员折扣、
     规格表取规格的库存与价格。参考稿那种「身高体重区间」我们库里没有，
     一律不画 —— 不拿假参数填版式。后台配了真实规格后，尺码行与规格表自动出现。 */
function pdClubName(){return document.querySelector('.web-top strong')?.textContent||window.__clubName||'俱乐部'}
/* 商品推荐：同页其它**有图**的在售商品。没有就整块不画 —— 空标题比没有标题更难看。 */
function pdRecCards(cur){
  const list=(MALL_ALL||[]).filter(x=>String(x.id)!==String(cur.id)&&productImages(x).length).slice(0,3);
  if(!list.length)return '';
  return `<section class="w-pd__rec"><div class="w-pd__rechd">商品推荐</div><div class="w-pd__recgrid">`
    +list.map(x=>`<button class="w-pd__reccard" type="button" onclick="openProduct(${x.id})">
        <span class="w-pd__recmedia">${prodImgHtml(productImages(x)[0],x.catalogView,'',x.name)}</span>
        <span class="w-pd__recname">${esc(x.name)}</span>
        <span class="w-pd__recsub">${esc(x.category||'装备')}</span>
        <span class="w-pd__recprice">${money(x.price)}</span>
      </button>`).join('')+`</div></section>`;
}
/* 商品介绍按句拆点：description 是整段话，参考稿「全部性能」是两条短句。
   拆不开（只有一句）就不画这个标题 —— 只有一个要点的列表等于没有列表。 */
function pdBullets(p){
  /* 插图行（![](url)）不是文字要点，别让它出现在「全部性能」列表里 */
  const s=String(p.description||'').split(/[。；;\n]/).map(x=>x.trim()).filter(x=>x.length>=4&&!/^!\[/.test(x));
  return s.length>1?s.slice(0,6):[];
}
/* 商品介绍渲染：整行是 Markdown 图片 `![](url)` 就画成图，其余按段落（换行保留）。
   只接受站内相对地址或 http(s)，避免把描述里的任意串塞进 img src。 */
function pdDescHtml(desc){
  const lines=String(desc||'').split('\n');
  let out='',buf=[];
  const flush=()=>{if(buf.length){out+='<p>'+esc(buf.join('\n'))+'</p>';buf=[];}};
  lines.forEach(line=>{
    const m=line.trim().match(/^!\[\s*\]\(([^)]+)\)$/);
    if(m&&/^(https?:\/\/|\/)/.test(m[1])){flush();out+='<figure class="w-pd__descimg"><img src="'+esc(m[1])+'" alt="" loading="lazy"></figure>';}
    else if(!line.trim()){flush();}
    else buf.push(line);
  });
  flush();
  return out;
}
function productDetailHtml(){
  const p=P_CUR;if(!p)return '';
  const imgs=productImages(p),v=curVariant();
  const price=productPrice(p,v),stock=productStock(p,v),displayOnly=p.displayOnly===true,out=displayOnly||stock<=0;
  /* 会员价要明着写出来：只写「会员折扣自动生效」而不给数字，
     顾客在结算前根本不知道自己到底省了多少，那句承诺等于没说。 */
  const mp=memberPriceOf(p,v),isMem=mp<price-0.004;
  const sku=p.sku?String(p.sku):'',cat=p.category||'装备';
  const en=MALL_EN[cat]||'';
  const vs=productVariants(p);
  /* 只有一个规格时也给出一个「默认规格」行：规格选择层与规格表都要有东西可显示，
     但**不显示尺码选择**（productVariants 已按约定在 ≤1 个规格时返回空）。 */
  const sizes=vs.length?vs:[{id:null,name:'默认规格',price:null,stock:stock}];
  /* 2026-10-24：颜色 / 尺码是两个维度。有颜色时选择层画两级（先色后码），
     规格表多一列颜色；只有颜色没有尺码时，颜色行本身就是选择器，尺码行不画。 */
  const colors=pdColorList();
  const hasSize=vs.some(v=>v.size);
  /* 尺码按钮一次画全（所有颜色都进 DOM），显隐交给 pdPaintSheet 按当前颜色切 ——
     下面第 926 行的 hidden 计算就是按这个前提写的。只画当前色的话，换色后另一色的
     按钮从没渲染过，尺码行会整行消失（2026-10-24 验收实锤：选烈日橙后无可点尺码）。
     没有尺码维度（只有颜色）时不画尺码行；没有真实规格时给一个默认行。 */
  const sizeRow=vs.length?(hasSize?vs:[]):[{id:null,name:'默认规格',price:null,stock:Number(p.stock||0)}];
  const sameCat=(MALL_ALL||[]).filter(x=>x.category===cat).length;
  const bullets=pdBullets(p);
  return `<div class="w-pd">
  <header class="w-pd__bar" id="pdBar">
    <button class="w-pd__barback" type="button" aria-label="返回装备列表" onclick="showMallList()"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5-7 7 7 7"/></svg></button>
    <div class="w-pd__barinfo">
      ${imgs[0]?prodImgHtml(imgs[0],p.catalogView,'',p.name):''}
      <div class="w-pd__barinfo__txt"><b>${esc(p.name)}</b><span>${money(mp)}</span></div>
    </div>
    <button class="w-pd__barbtn" type="button" aria-label="复制商品链接" onclick="pdCopyLink()"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.6 14.4l4.8-4.8"/><path d="M11.2 6.6 12.8 5a3.7 3.7 0 0 1 5.2 5.2l-1.6 1.6"/><path d="M12.8 17.4 11.2 19A3.7 3.7 0 0 1 6 13.8l1.6-1.6"/></svg></button>
    <button class="w-pd__barbtn" type="button" aria-label="购物车" onclick="openCart()"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1.2 12H6.2z"/><path d="M8.6 8V6.4a3.4 3.4 0 0 1 6.8 0V8"/></svg><i class="w-pd__barbadge" id="pdBarBadge" hidden>0</i></button>
  </header>
  <div class="w-pd__gal" id="pdGal">
    ${imgs.length?`<div class="w-pd__track" id="pdTrack">${imgs.map((u,i)=>'<div class="w-pd__slide">'+(i===0&&p.catalogView?prodImgHtml(u,p.catalogView,'',p.name):'<img src="'+esc(u)+'" alt="'+esc(p.name)+'"'+(i?' loading="lazy"':'')+'>')+'</div>').join('')}</div>`
      :'<div class="w-pd__noimg">'+WI.bag+'<span>暂无商品图片</span></div>'}
    ${imgs.length>1?`<div class="w-pd__dots" id="pdDots">${imgs.map((_,i)=>'<i'+(i===0?' class="on"':'')+'></i>').join('')}</div><div class="w-pd__count" id="pdCount">1/${imgs.length}</div>`:''}
  </div>
  <div class="w-pd__main">
    <div class="w-pd__eyebrow">${esc(en?en+' · '+cat:cat)}</div>
    <h1 class="w-pd__title">${esc(p.name)}</h1>
    <div class="w-pd__subtitle">${esc(pdClubName())}${sku?' · 款号 '+esc(sku):''}</div>
    <div class="w-pd__pricerow">
      <b class="w-pd__now">${money(mp)}</b>${isMem?`<s class="w-pd__was">${money(price)}</s><i class="w-pd__mem">会员价</i>`:''}
      ${out?'<span class="w-pd__stock is-out">'+(displayOnly?'暂不可购买':'暂时缺货')+'</span>':''}
      <button class="w-pd__pricerow__share" type="button" aria-label="复制商品链接" onclick="pdCopyLink()"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.6 14.4l4.8-4.8"/><path d="M11.2 6.6 12.8 5a3.7 3.7 0 0 1 5.2 5.2l-1.6 1.6"/><path d="M12.8 17.4 11.2 19A3.7 3.7 0 0 1 6 13.8l1.6-1.6"/></svg></button>
    </div>
    <div class="w-pd__rows">
      <button class="w-pd__row" type="button" onclick="pdJumpCat('${esc(cat)}')">
        <span class="w-pd__rowic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg></span>
        <span class="w-pd__rowtxt">同分类装备 · ${esc(cat)}</span>
        <span class="w-pd__rowend">${sameCat} 件</span>
        <span class="w-pd__rowarrow"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg></span>
      </button>
      ${p.description?`<button class="w-pd__row" type="button" onclick="pdGotoSec('detail')">
        <span class="w-pd__rowic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h7l4 4v12H7z"/><path d="M14 4v4h4"/><path d="M10 12h6M10 16h6"/></svg></span>
        <span class="w-pd__rowtxt">商品介绍与规格</span>
        <span class="w-pd__rowarrow"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg></span>
      </button>`:''}
    </div>
  </div>
  ${p.description?`<section class="w-pd__sec is-open" id="pdSecDetail">
    <button class="w-pd__sechd" type="button" onclick="pdToggleSec(this)" aria-expanded="true">商品详情<i>−</i></button>
    <div class="w-pd__secbody"><div class="w-pd__desc">${pdDescHtml(p.description)}</div></div>
  </section>`:''}
  <section class="w-pd__sec" id="pdSecSpec">
    <button class="w-pd__sechd" type="button" onclick="pdToggleSec(this)" aria-expanded="false">产品信息<i>+</i></button>
    <div class="w-pd__secbody" hidden>
      <table class="w-pd__kv">
        <tr><th>分类</th><td>${esc(cat)}</td></tr>
        ${sku?`<tr><th>货号</th><td>${esc(sku)}</td></tr>`:''}
        ${isMem?`<tr><th>会员折扣</th><td>会员价 ${money(mp)}（原价 ${money(price)}）</td></tr>`:''}
      </table>
      ${bullets.length?`<h4 class="w-pd__subhd">全部性能</h4><ul class="w-pd__bullets">${bullets.map(b=>`<li>${esc(b)}</li>`).join('')}</ul>`:''}
    </div>
  </section>
  <section class="w-pd__sec" id="pdSecSize">
    <button class="w-pd__sechd" type="button" onclick="pdToggleSec(this)" aria-expanded="false">${vs.length?(hasSize?'尺码对照表':'颜色'):'规格与价格'}<i>+</i></button>
    <div class="w-pd__secbody" hidden>
      <table class="w-pd__sizetab">
        <thead><tr>${colors.length&&hasSize?'<th>颜色</th>':''}<th>${vs.length?(hasSize?'尺码':'颜色'):'规格'}</th><th>价格</th></tr></thead>
        <tbody>${sizes.map(s=>{
          const so=!displayOnly&&Number(s.stock||0)<=0;
          const sp=s.price!=null?Number(s.price):price;
          const smp=(s.price!=null&&isMem)?mp:sp;
          return `<tr${so?' class="is-out"':''}>${colors.length&&hasSize?`<td>${s.color?esc(s.color):'<span class="sub">—</span>'}</td>`:''}<td>${esc(s.name)}${so?'<i class="w-pd__soldout">缺货</i>':''}</td><td>${money(smp)}</td></tr>`;
        }).join('')}</tbody>
      </table>
    </div>
  </section>
  ${pdRecCards(p)}
  <footer class="w-pd__foot">
    <button class="w-pd__fcart" type="button" aria-label="购物车" onclick="openCart()"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1.2 12H6.2z"/><path d="M8.6 8V6.4a3.4 3.4 0 0 1 6.8 0V8"/></svg><i class="w-pd__barbadge" id="pdFootBadge" hidden>0</i></button>
    <button class="w-pd__fadd" type="button"${out?' disabled':''} onclick="pdOpenSheet('cart')">加入购物车</button>
    <button class="w-pd__fbuy" type="button"${out?' disabled':''} onclick="pdOpenSheet('buy')">${displayOnly?'暂不可购买':out?'暂时缺货':'立即购买'}</button>
  </footer>
  </div>
  <div class="w-pd__mask" id="pdMask" hidden onclick="pdCloseSheet()"></div>
  <div class="w-pd__sheet" id="pdSheet" hidden>
    <div class="w-pd__sheethd">
      ${imgs[0]?`<span class="w-pd__sheethd__img"><img src="${esc(imgs[0])}" alt=""></span>`:''}
      <div class="w-pd__sheethd__txt"><b>${esc(p.name)}</b><span id="pdSheetPrice">${money(mp)}</span></div>
      <button class="w-pd__sheetclose" type="button" aria-label="关闭" onclick="pdCloseSheet()"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
    </div>
    ${colors.length?`<div class="w-pd__sheetsec">
      <div class="w-pd__sheetlabel" id="pdSheetColorLabel">颜色${PD_COLOR?`<em>已选 ${esc(PD_COLOR)}</em>`:''}</div>
      <div class="w-pd__colors" id="pdSheetColors">${colors.map((c,i)=>`<button class="w-pd__color${String(c.name)===String(PD_COLOR||'')?' on':''}" type="button" data-color="${esc(c.name)}" aria-label="选择颜色 ${esc(c.name)}" onclick="pdPickColorByIdx(${i})"><span class="w-pd__swatch" style="background:${esc(pdColorHex(c.hex,c.name))}"></span><i>${esc(c.name)}</i></button>`).join('')}</div>
    </div>`:''}
    ${sizeRow.length?`<div class="w-pd__sheetsec">
      <div class="w-pd__sheetlabel">${vs.length?(hasSize?'尺码':'颜色'):'规格'}<em>最多购买 <b id="pdSheetMax">5</b> 件</em></div>
      <div class="w-pd__sizes" id="pdSheetSizes">${sizeRow.map(s=>{
        const so=!displayOnly&&Number(s.stock||0)<=0;
        const hidden=PD_COLOR&&s.color&&s.color!==PD_COLOR;
        return `<button class="w-pd__size${so?' is-out':''}" type="button"${so?' disabled':''}${hidden?' hidden':''} data-size="${s.id==null?'':s.id}" data-color="${esc(s.color||'')}" onclick="pdPickSize(${s.id==null?'null':s.id})">${esc(s.name)}</button>`;
      }).join('')}</div>
    </div>`:''}
    <div class="w-pd__sheetsec">
      <div class="w-pd__sheetlabel">数量</div>
      <div class="w-pd__stepper">
        <button class="w-pd__stp" type="button" data-sqty="-1" aria-label="减少数量">−</button>
        <output id="pdSheetQty">1</output>
        <button class="w-pd__stp" type="button" data-sqty="1" aria-label="增加数量">+</button>
      </div>
    </div>
    <button class="w-pd__sheetcta" type="button" id="pdSheetCta" onclick="pdSheetConfirm()">加入购物车</button>
  </div>`;
}
/* ── 规格 / 数量选择层 ───────────────────────────────────────────────────
   页面只负责「看」，选择是明确的一次动作：点加入购物车或立即购买才弹出。
   弹层里改规格要同步刷新三处 —— 价格、数量上限、CTA 文案，所以走局部重绘。
   ★ 2026-10-24 起规格是两级：先颜色、后尺码（服饰电商标准模式）。
     没有颜色的商品只画尺码一行，跟改造前完全一样。 */
/* 颜色名 → 色值：后端没下发 hex 时，按常用中英文颜色名映射，保证黑是黑、白是白，
   不再统一回退成灰块（2026-11-02 修「选了黑色也是白色」）。 */
const PD_COLOR_HEX={'黑色':'#1a1a1a','黑':'#1a1a1a','白色':'#ffffff','白':'#ffffff','红色':'#c0392b','红':'#c0392b','酒红':'#7b1f2b','粉红':'#e88aa6','粉色':'#e88aa6','蓝色':'#2c5fb3','蓝':'#2c5fb3','牛仔蓝':'#3b5a7a','藏青':'#1f2d4d','藏蓝':'#1f2d4d','深蓝':'#14315e','绿色':'#2e7d4f','绿':'#2e7d4f','军绿':'#4b5320','墨绿':'#1f3d2b','灰色':'#9aa3a0','灰':'#9aa3a0','银灰':'#b9c0bd','黄色':'#e0b400','黄':'#e0b400','橙色':'#e8743b','橙':'#e8743b','紫色':'#7b4ea3','紫':'#7b4ea3','棕色':'#7a4a2b','棕':'#7a4a2b','卡其':'#c2b280','米色':'#efe6d2','米':'#efe6d2','驼色':'#c19a6b','驼':'#c19a6b','杏色':'#e6c9a8','杏':'#e6c9a8'};
function pdColorHex(hex,name){
  if(hex&&String(hex).trim())return hex;
  const n=String(name||'').trim();if(PD_COLOR_HEX[n])return PD_COLOR_HEX[n];
  const en=n.toLowerCase();if(PD_COLOR_HEX[en])return PD_COLOR_HEX[en];
  return '#dfe5e0';
}
let PD_MODE='cart',PD_SIZE=null,PD_QTY=1,PD_COLOR=null;
/* 颜色清单优先用后端下发的 colorOptions（带色值）；老商品没有这个字段时从
   variants 里推一份，可能推空 —— 推空就不画颜色行，不画假色块。 */
function pdColorList(){
  const p=P_CUR;if(!p)return [];
  const opts=Array.isArray(p.colorOptions)?p.colorOptions:[];
  if(opts.length)return opts.filter(o=>o&&o.name);
  const seen=[];
  productVariants(p).forEach(v=>{if(v.color&&!seen.some(x=>x.name===v.color))seen.push({name:v.color,hex:v.colorHex||null})});
  return seen;
}
function pdSizeList(){
  const p=P_CUR;if(!p)return [];
  const vs=productVariants(p);            /* 只有一个规格时按约定不显示规格选择 */
  if(!vs.length)return [{id:null,name:'默认规格',price:null,stock:Number(p.stock||0)}];
  /* 只有颜色一个维度（没有任何规格带尺码）时，颜色行本身就是选择器，
     尺码行不画 —— 画一排跟颜色行重复的按钮没有意义。 */
  if(!vs.some(v=>v.size))return [];
  if(!PD_COLOR)return vs;
  const f=vs.filter(v=>v.color===PD_COLOR);
  return f.length?f:vs;
}
function pdCurSize(){
  const p=P_CUR;if(!p)return null;
  const all=productVariants(p);
  /* 没有真实规格（迁移建的「默认」场景）时返回默认行：pdMaxQty 靠它拿库存上限，
     返回 null 会让单规格商品的「最多购买」掉成 1。 */
  if(!all.length)return {id:null,name:'默认规格',price:null,stock:Number(p.stock||0)};
  const byId=all.find(v=>String(v.id)===String(PD_SIZE));
  if(byId)return byId;
  /* 没选中、或选中的那一项被换色换掉了：落到当前颜色第一个有货的。 */
  const inColor=PD_COLOR?all.filter(v=>v.color===PD_COLOR):all;
  return inColor.find(v=>Number(v.stock||0)>0)||inColor[0]||all[0]||null;
}
/* 换颜色：尺码行要跟着换成这一色的组合，已选规格若不属于这一色就落到该色第一个有货的。
   不这么做的话，选完颜色价格还是上一色的，C 端会显示一个不存在的「颜色×尺码」价。
   颜色名可能带引号，所以按索引取，不把名字塞进 onclick 属性。 */
function pdPickColor(name){
  if(PD_COLOR===name)return;
  PD_COLOR=name;PD_QTY=1;
  const l=pdSizeList();
  PD_SIZE=(l.find(x=>String(x.id)===String(PD_SIZE))||l.find(x=>Number(x.stock||0)>0)||l[0]||{}).id??null;
  pdPaintSheet();
}
function pdPickColorByIdx(i){
  const c=pdColorList()[i];
  if(c)pdPickColor(c.name);
}
function pdSheetStock(){const s=pdCurSize();return s?Number(s.stock||0):0}
function pdMaxQty(){return Math.max(1,Math.min(5,pdSheetStock()))}
function pdOpenSheet(mode){
  if(!P_CUR)return;
  /* 防重复 ID 导致的「关不掉 / 跳不过去」：productDetailHtml() 每次重渲染都会重建
     pdMask/pdSheet。旧实现把它们直接移到 .web-shell，详情再次渲染后就会在 #productDetail
     里多出一份隐藏副本，document.getElementById('pdSheet') 会选到那份隐藏副本，使关闭 /
     确认只作用于隐藏副本（可见抽屉关不掉、也跳不过去），且重复打开时还会把已移走的节点删掉。
     统一做法：打开时彻底清除所有旧副本，用上一份（无论来自 #productDetail 还是 shell）
     的内部结构重建「唯一一份」挂到 .web-shell —— 无论首次打开、关掉再开、还是详情重复渲染，
     全局始终只有一份 pdMask/pdSheet，关闭 / 确认永远作用于可见的那份。 */
  const shell=document.querySelector('.web-shell')||document.body;
  const prevSheet=document.getElementById('pdSheet');
  const inner=prevSheet?prevSheet.innerHTML:'';
  $$('#pdMask,#pdSheet').forEach(el=>el.remove());
  PD_MODE=mode==='buy'?'buy':'cart';
  PD_SIZE=P_VID!=null?P_VID:null;
  /* 颜色跟着已选规格走：详情页默认选中第一个有货规格时 PD_COLOR 已经设过，这里再兜一次。 */
  if(!PD_COLOR){
    const v=productVariants(P_CUR).find(x=>String(x.id)===String(PD_SIZE));
    if(v&&v.color)PD_COLOR=v.color;
  }
  PD_QTY=1;
  const mask=document.createElement('div');mask.id='pdMask';mask.className='w-pd__mask';mask.setAttribute('onclick','pdCloseSheet()');mask.hidden=true;
  const sheet=document.createElement('div');sheet.id='pdSheet';sheet.className='w-pd__sheet';sheet.hidden=true;
  sheet.innerHTML=inner||'';
  shell.appendChild(mask);shell.appendChild(sheet);
  /* .web-shell 自己是 position:relative 且没有 transform，挂这儿两边都成立
     （留在 #productDetail 会被祖先 transform 吸住、挂 body 会丢 .web-shell 的 CSS 变量）。 */
  mask.hidden=false;sheet.hidden=false;
  requestAnimationFrame(()=>{mask.classList.add('on');sheet.classList.add('on')});
  pdPaintSheet();
}
function pdCloseSheet(){
  /* 作用于所有匹配节点（而不只是 $ 选中的第一个），彻底关掉抽屉、避免重复 ID 残留导致关不掉。 */
  $$('#pdMask,#pdSheet').forEach(el=>el.classList.remove('on'));
  setTimeout(()=>{$$('#pdMask,#pdSheet').forEach(el=>el.hidden=true)},240);
}
function pdPaintSheet(){
  const p=P_CUR;if(!p)return;
  const v=productVariants(p).length?pdCurSize():null;
  const pr=$('#pdSheetPrice');if(pr)pr.textContent=money(memberPriceOf(p,v));
  const mx=$('#pdSheetMax');if(mx)mx.textContent=pdMaxQty();
  /* 尺码按钮按当前颜色显隐：换色后不该还能点到另一色的尺码 —— 那会拼出一个
     根本不存在的「颜色×尺码」组合。 */
  $$('#pdSheetSizes .w-pd__size').forEach(b=>{
    const mine=!PD_COLOR||!b.dataset.color||b.dataset.color===PD_COLOR;
    b.hidden=!mine;
    b.classList.toggle('on',String(b.dataset.size)===String(PD_SIZE==null?'':PD_SIZE));
  });
  /* 颜色按钮的选中态：只按颜色名比，不按规格 id —— 换色后规格会整批换掉。 */
  $$('#pdSheetColors .w-pd__color').forEach(b=>b.classList.toggle('on',b.dataset.color===String(PD_COLOR||'')));
  const cl=$('#pdSheetColorLabel');
  if(cl)cl.innerHTML='颜色'+(PD_COLOR?'<em>已选 '+esc(PD_COLOR)+'</em>':'');
  const q=$('#pdSheetQty');if(q)q.textContent=PD_QTY;
  const dec=$('#pdSheet [data-sqty="-1"]'),inc=$('#pdSheet [data-sqty="1"]');
  if(dec)dec.disabled=PD_QTY<=1;
  if(inc)inc.disabled=PD_QTY>=pdMaxQty();
  const cta=$('#pdSheetCta');if(cta)cta.textContent=PD_MODE==='buy'?'立即购买':'加入购物车';
}
function pdPickSize(vid){
  const s=pdSizeList().find(x=>String(x.id)===String(vid));
  if(!s||Number(s.stock||0)<=0)return;
  PD_SIZE=vid;PD_QTY=1;
  pdPaintSheet();
}
/* 数量步进器的按钮是 productDetailHtml() 现场生成的，bindWebEvents() 跑的时候
   它们还不存在 —— 直接 addEventListener 会被静默跳过，按钮看着在、点了没反应
   （报名区的人数步进器踩过同一个坑）。所以挂到 document 上做事件委托。 */
document.addEventListener('click',e=>{
  const b=e.target.closest&&e.target.closest('#pdSheet [data-sqty]');
  if(!b)return;
  PD_QTY=Math.min(pdMaxQty(),Math.max(1,PD_QTY+Number(b.dataset.sqty)));
  pdPaintSheet();
});
function pdSheetConfirm(){
  const p=P_CUR;if(!p)return;
  const realVs=productVariants(p);
  const s=realVs.length?pdCurSize():null;
  const stock=s?Number(s.stock||0):Number(p.stock||0);
  if(stock<=0){toast('这个规格暂时缺货');return}
  if(PD_QTY>stock){toast('这个规格买不了这么多了');return}
  if(PD_MODE==='cart'){
    cartAdd(p.id,s?s.id:null,PD_QTY);
    pdCloseSheet();
    toast('已加入购物车');
  }else{
    pdCloseSheet();
    openGearCheckout([{p,v:s,qty:PD_QTY}],false);
  }
}
/* 复制商品链接：详情页要能被单独打开（刷新、分享出去的链接），
   所以链接里带 #pd=<id>，loadMall 拉完列表后会认这个哈希。 */
function pdCopyLink(){
  if(!P_CUR)return;
  const u=shareUrl(location.pathname+'?club_id='+CLUB+'#pd='+P_CUR.id);
  const ok=()=>toast('商品链接已复制，粘贴给好友即可打开');
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(u).then(ok).catch(()=>pdCopyFallback(u,ok));
  else pdCopyFallback(u,ok);
}
function pdCopyFallback(u,ok){
  try{
    const ta=document.createElement('textarea');
    ta.value=u;ta.style.position='fixed';ta.style.opacity='0';
    document.body.appendChild(ta);ta.select();
    document.execCommand('copy');document.body.removeChild(ta);ok();
  }catch(e){toast('复制失败，请手动复制地址栏链接')}
}
/* 可折叠区块：参考稿的「商品详情 / 产品信息 / 尺码对照表」都是点标题展开收起。
   默认只展开「商品详情」—— 一屏能看完的才默认打开，其它的等用户要。 */
function pdToggleSec(btn){
  const sec=btn.closest('.w-pd__sec');if(!sec)return;
  const open=sec.classList.toggle('is-open');
  btn.setAttribute('aria-expanded',open?'true':'false');
  const i=btn.querySelector('i');if(i)i.textContent=open?'−':'+';
  const body=sec.querySelector('.w-pd__secbody');if(body)body.hidden=!open;
}
function pdGotoSec(which){
  const sec=document.getElementById(which==='spec'?'pdSecSpec':'pdSecDetail');
  if(!sec)return;
  if(!sec.classList.contains('is-open'))pdToggleSec(sec.querySelector('.w-pd__sechd'));
  setTimeout(()=>{const y=sec.getBoundingClientRect().top+window.scrollY-72;window.scrollTo({top:y,behavior:'smooth'})},60);
}
function pdJumpCat(cat){
  MALL_CAT=cat;
  /* 从详情页跳某个分类时，把品牌/人群筛选一起清掉：留着旧筛选跳回去，
     看到的可能是「这个分类下没有该品牌」的空列表，顾客会以为商品没了。 */
  MALL_BRAND='';MALL_GENDER='';
  showMallList();
}
/* 顶部条：压在图上时是透明的（图标直接压在照片上，与参考稿同一个做法），
   照片完全滚过之后才变白底、显出缩略商品信息。 */
function pdBindScroll(){
  const bar=$('#pdBar');if(!bar)return;
  const gal=$('#pdGal');
  const upd=()=>{
    if(!gal){bar.classList.toggle('is-solid',window.scrollY>10);return}
    bar.classList.toggle('is-solid',gal.getBoundingClientRect().bottom<=bar.getBoundingClientRect().bottom+4);
  };
  window.addEventListener('scroll',upd,{passive:true});
  window.addEventListener('resize',upd);
  upd();
}
/* 图集用原生 scroll-snap 横滑，监听 scroll 更新指示点 —— 不自己写惯性滚动，
   手机上的手感交给系统。 */
function bindProductGallery(){
  const track=$('#pdTrack');if(!track)return;
  const dots=$('#pdDots'),count=$('#pdCount');
  const upd=()=>{
    const n=track.children.length;if(!n)return;
    const i=Math.round(track.scrollLeft/(track.clientWidth||1));
    if(dots)$$('i',dots).forEach((d,k)=>d.classList.toggle('on',k===i));
    if(count)count.textContent=(i+1)+'/'+n;
  };
  track.addEventListener('scroll',upd,{passive:true});upd();
}

/* ── 确认订单页（装备电商链路的第二跳）──────────────────────────────────────
   「立即购买」与购物车「去结算」都落到这一页：装备是实物，付钱之前必须先看清三件事 ——
   寄到哪（地址簿，没有就当场新增）、买什么（商品与规格复核）、每一项多少钱
   （会员折扣 / 积分 / 福利券逐行列明）。本页只做预估：会员价与积分余额都来自
   真实接口，但「最终以服务端结算为准」这句话必须写在页面上 —— 支付面板与收据里
   的服务端数字才是准的。 */
let CO_ITEMS=[],CO_ADDRS=[],CO_ADDR_ID=null,CO_VOUCHERS=[],CO_POINTS=0,CO_VOUCHER='',CO_POINTS_MAX=0,CO_FROM_CART=false,CO_GEAR_POLICY=null,CO_GEAR_RATE=100;
/* #860：结算页券列表必须与下单 hold 用同一份「订单真实对象」判据。
   装备订单带商品/分类 ID，活动报名带活动 ID；否则指定商品/分类的券会在列表里
   显示可抵、选中后下单却被拒（列表与 hold 口径漂移）。 */
function _vchScopeQS(parts){
  const q=new URLSearchParams();
  Object.keys(parts||{}).forEach(k=>{
    const v=parts[k];
    if(v==null||v==='')return;
    const a=(Array.isArray(v)?v:[v]).map(Number).filter(n=>Number.isFinite(n)&&n>0);
    if(a.length)q.set(k,[...new Set(a)].join(','));
  });
  const s=q.toString();return s?('&'+s):'';
}
function _gearVchScope(){
  const pids=[],cats=[];
  (CO_ITEMS||[]).forEach(it=>{
    const p=it.p||{};
    if(p.id)pids.push(Number(p.id));
    const cid=p.category_id||p.categoryId;
    if(cid)cats.push(Number(cid));
  });
  return _vchScopeQS({productIds:pids,categoryIds:cats});
}
function coAddr(){return (CO_ADDRS||[]).find(a=>String(a.id)===String(CO_ADDR_ID))||(CO_ADDRS||[]).find(a=>Number(a.is_default))||(CO_ADDRS||[])[0]||null}
function coFull(a){return [a.province,a.city,a.district,a.detail].filter(Boolean).join(' ')}
/* 购物车结算：把每一行都核对一遍库存再进确认单 —— 让顾客在确认单上看到「有商品缺货」
   而不是提交后被 409 打回，前者还能改，后者只能重来。 */
async function cartCheckout(){
  const lines=cartLines();
  if(!lines.length){showAlert({title:'购物车是空的',message:'先挑一件装备再结算。'});return}
  const items=[];
  for(const l of lines){
    const p=cartDetail(l.productId);
    if(!p)continue;
    const v=cartVariantOf(p,l.variantId);
    const stock=v?Number(v.stock||0):Number(p.stock||0);
    if(stock<=0){showAlert({title:'有商品暂时缺货',message:`${p.name} 当前没有可售库存，请先移除或换个规格。`});return}
    items.push({p,v,qty:Math.min(Math.max(1,Number(l.qty||1)),stock)});
  }
  if(!items.length){showAlert({title:'购物车是空的',message:'先挑一件装备再结算。'});return}
  await openGearCheckout(items,true);
}
async function openGearCheckout(items,fromCart){
  const box=$('#gearCheckout');if(!box||!items||!items.length)return;
  CO_ITEMS=items;CO_FROM_CART=!!fromCart;
  showCheckoutPane();
  box.innerHTML='<div class="w-pd__sk">'+wSkMini(1)+'</div>';
  CO_ADDR_ID=null;CO_VOUCHER='';CO_POINTS=0;CO_POINTS_MAX=0;CO_ADDRS=[];CO_VOUCHERS=[];CO_GEAR_POLICY=null;CO_GEAR_RATE=100;
  let wallet={gearPoints:0};
  try{wallet=await api(`/api/public/users/${USER}/wallet?club_id=${CLUB}`)}catch(e){}
  /* 2026-12-02：装备积分抵用比例由总平台按本俱乐部设定，前端只读展示、不自己算规则。
     规则读取失败时按「不可用」处理 —— 宁可少抵，也不能让顾客看到能抵而下单选填被砍。 */
  try{CO_GEAR_POLICY=await api(`/api/public/clubs/${CLUB}/gear-points-policy`)}catch(e){CO_GEAR_POLICY={allowed:false,reason:'抵用规则读取失败，暂不可用'}}
  CO_GEAR_RATE=Math.max(1,Number(CO_GEAR_POLICY&&CO_GEAR_POLICY.redeemRate||100));
  coSyncPointsCap(Number(wallet.gearPoints||0));
  try{CO_ADDRS=await api(`/api/public/users/${USER}/addresses`)||[]}catch(e){}
  try{CO_VOUCHERS=await api(`/api/public/clubs/${CLUB}/vouchers?user_id=${USER}&kind=gear`+_gearVchScope())||[]}catch(e){}
  box.innerHTML=gearCheckoutHtml();
  window.scrollTo({top:0,behavior:'instant'});
}
function backToProduct(){
  if(CO_FROM_CART){openCart();return}
  showProductPane();
}
/* 地址卡与地址簿分块渲染：增改地址后只重绘这两块，
   不动商品与价格明细 —— 用户正在填的积分/券不能被一次地址操作抹掉。 */
function coAddrCardHtml(){
  const a=coAddr();
  if(!a)return `<div class="w-co__card"><button class="w-co__noaddr" type="button" onclick="coOpenAddrSheet()">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>添加收货地址</button></div>`;
  return `<div class="w-co__card" id="coAddrCard"><button class="w-co__addr" type="button" onclick="coToggleAbook()">
    <span class="w-co__addric"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s6.2-5.5 6.2-10.4a6.2 6.2 0 1 0-12.4 0C5.8 15.5 12 21 12 21z"/><circle cx="12" cy="10.4" r="2.3"/></svg></span>
    <span class="w-co__addrmain">
      <span class="w-co__addrwho">${esc(a.consignee)} <span>${esc(a.phone)}</span></span>
      <span class="w-co__addrfull">${esc(a.full||coFull(a))}</span>
    </span>
    <span class="w-co__addrarrow"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg></span>
  </button></div>`;
}
function coAbookHtml(){
  const cur=coAddr();
  const list=(CO_ADDRS||[]).map(a=>`<div class="w-co__aopt${String(a.id)===String(cur&&cur.id)?' on':''}">
    <button class="w-co__aopt__dot" type="button" aria-label="选择这个地址" onclick="coPickAddr(${a.id})"></button>
    <div class="w-co__aopt__main" onclick="coPickAddr(${a.id})">
      <div class="w-co__aopt__who">${esc(a.consignee)}<span>${esc(a.phone)}</span></div>
      <div class="w-co__aopt__full">${esc(a.full||coFull(a))}</div>
      <div class="w-co__aopt__ops">
        <button type="button" class="w-co__aedit" onclick="coEditAddr(event,${a.id})">编辑</button>
        ${Number(a.is_default)?'':`<button type="button" onclick="coDefaultAddr(event,${a.id})">设为默认</button>`}
        <button type="button" onclick="coDelAddr(event,${a.id})">删除</button>
      </div>
    </div>
    ${Number(a.is_default)?'<span class="w-co__aopt__tag">默认</span>':''}
  </div>`).join('')||'<div style="padding:8px 0;color:var(--w-muted);font-size:12.5px">还没有保存的地址，先添加一个。</div>';
  return `<div class="w-co__abook" id="coAbook">
    <div class="w-co__abook__hd">收货地址<em>点地址即可切换，提交后按选中地址发货</em></div>
    ${list}
    <button class="w-co__abook__add" type="button" onclick="coOpenAddrSheet()">+ 新增收货地址</button>
    <button class="w-co__form__cancel" type="button" onclick="coToggleAbook(false)" style="margin-top:8px">收起</button>
  </div>`;
}
function coRenderAddr(){
  const card=document.getElementById('coAddrCard');
  if(card){card.outerHTML=coAddrCardHtml();}
  else{
    const no=document.querySelector('#gearCheckout .w-co__noaddr');
    if(no)no.closest('.w-co__card').outerHTML=coAddrCardHtml();
  }
  const book=document.getElementById('coAbook');
  if(book)book.outerHTML=coAbookHtml();
}
function coToggleAbook(force){
  let book=document.getElementById('coAbook');
  if(!book){
    const anchor=document.getElementById('coAddrCard')||document.querySelector('#gearCheckout .w-co__noaddr');
    if(anchor)anchor.closest('.w-co__card').insertAdjacentHTML('afterend',coAbookHtml());
    return;
  }
  book.hidden=(force!==undefined)?!force:!book.hidden;
}
function coPickAddr(id){CO_ADDR_ID=id;coRenderAddr()}
async function coDefaultAddr(e,id){
  e.stopPropagation();
  try{
    await api(`/api/public/users/${USER}/addresses/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({isDefault:true})});
    CO_ADDRS=await api(`/api/public/users/${USER}/addresses`)||[];
    coRenderAddr();toast('已设为默认地址');
  }catch(err){showAlert({title:'设置失败',message:err.message})}
}
async function coDelAddr(e,id){
  e.stopPropagation();
  if(!await uxConfirm({title:'删除这个地址',message:'删除后不可恢复，需要时重新添加。',confirmText:'删除',danger:true}))return;
  try{
    await api(`/api/public/users/${USER}/addresses/${id}`,{method:'DELETE'});
    CO_ADDRS=await api(`/api/public/users/${USER}/addresses`)||[];
    if(String(CO_ADDR_ID)===String(id))CO_ADDR_ID=null;
    coRenderAddr();
  }catch(err){showAlert({title:'删除失败',message:err.message})}
}
/* 地址填写统一走 #addrSheet 抽屉（static/web/address-sheet.js）：
   确认订单页与「我的 › 收货地址」共用同一份表单、同一套校验与同一个保存接口。
   保存成功后只重绘地址卡与地址簿，不动商品 / 积分 / 福利券 —— 顾客填到一半的
   结算信息不能被一次地址操作抹掉（原 BUG-CUX-007 的约束继续成立）。 */
function coOpenAddrSheet(id){
  if(!window.openAddressSheet){toast('地址功能加载失败，请刷新页面重试');return;}
  const cur=id?((CO_ADDRS||[]).find(a=>String(a.id)===String(id))||null):null;
  window.openAddressSheet({userId:USER,addr:cur,onSaved:async function(a){
    try{CO_ADDRS=await api(`/api/public/users/${USER}/addresses`)||[]}catch(e){}
    CO_ADDR_ID=(a&&a.id)||CO_ADDR_ID;
    coRenderAddr();
  }});
}
function coEditAddr(e,id){e.stopPropagation();coOpenAddrSheet(id);}
/* 本单会员价小计（积分抵扣基数）：与服务端 create_gear_intent 的 amount 同口径 ——
   先扣套餐会员折扣，再按总平台比例算装备积分上限。 */
function coMemberBase(){
  return (CO_ITEMS||[]).reduce((s,it)=>s+memberPriceOf(it.p,it.v)*Math.max(1,Number(it.qty||1)),0);
}
/* 把「钱包余额」与「总平台按俱乐部设定的单笔比例上限」收敛成一个可用的积分额度。 */
function coSyncPointsCap(walletCap){
  walletCap=Math.max(0,Number(walletCap||0));
  const pct=CO_GEAR_POLICY&&CO_GEAR_POLICY.allowed?Math.max(0,Number(CO_GEAR_POLICY.redeemPercent||0)):0;
  const ruleCap=Math.floor(coMemberBase()*pct/100*CO_GEAR_RATE+1e-9);
  CO_POINTS_MAX=Math.max(0,Math.min(walletCap,ruleCap));
  CO_POINTS=Math.min(CO_POINTS,CO_POINTS_MAX);
}
function coOnPoints(){
  const inp=$('#coPtsInp');if(!inp)return;
  let n=Math.floor(Number(inp.value||0));
  if(!isFinite(n)||n<0)n=0;
  if(n>CO_POINTS_MAX){n=CO_POINTS_MAX;inp.value=n;toast('最多可用 '+CO_POINTS_MAX+' 装备积分')}
  CO_POINTS=n;coRefreshSum();
}
function coOnVoucher(){const s=$('#coVsel');CO_VOUCHER=s?s.value:'';coRefreshSum()}
/* 预估口径与服务端一致：先会员折扣、再积分（100 分 = ¥1）、后福利券。
   页面上写清是预估，精确数以提交后支付面板与收据为准。 */
function coCalc(){
  if(!CO_ITEMS.length)return null;
  let gross=0,base=0,count=0;
  CO_ITEMS.forEach(it=>{
    const q=Math.max(1,Number(it.qty||1));
    gross+=productPrice(it.p,it.v)*q;
    base+=memberPriceOf(it.p,it.v)*q;
    count+=q;
  });
  const memberCut=Math.max(0,gross-base);
  const isMem=memberCut>0.004;
  const ptsUsed=Math.min(CO_POINTS,CO_POINTS_MAX,Math.floor(base*CO_GEAR_RATE+1e-9));
  const ptsCut=ptsUsed/100;
  const vv=(CO_VOUCHERS||[]).find(x=>x.voucher_code===CO_VOUCHER);
  const vCut=Math.min(Number(vv&&vv.cash_value||0),Math.max(0,base-ptsCut));
  const pay=Math.max(0,base-ptsCut-vCut);
  return {gross,base,unit:base,memberCut,isMem,count,ptsUsed,ptsCut,vv,vCut,pay};
}
function coRefreshSum(){
  const c=coCalc();if(!c)return;
  const set=(id,v)=>{const el=document.getElementById(id);if(el)el.textContent=v};
  set('coPtsRow',c.ptsUsed?'-'+money(c.ptsCut):'-'+money(0));
  set('coVRow',c.vCut?'-'+money(c.vCut):'-'+money(0));
  set('coBarPay',money(c.pay));
}
function coItemHtml(it){
  const p=it.p,img=(p.images&&p.images[0]&&(p.images[0].url||p.images[0]))||p.image_url||'';
  const v=it.v,unit=memberPriceOf(p,v),orig=productPrice(p,v),q=Math.max(1,Number(it.qty||1));
  return `<div class="w-co__prod">
      <div class="w-co__prod__img">${img?`<img src="${esc(img)}" alt="${esc(p.name)}">`:`<div class="w-co__prod__noimg">${WI.bag}</div>`}</div>
      <div class="w-co__prod__main">
        <div class="w-co__prod__name">${esc(p.name)}</div>
        <div class="w-co__prod__spec">${esc(p.category||'装备')}${v?' · '+esc(v.name):''}${p.sku?' · 货号 '+esc(p.sku):''}</div>
      </div>
      <div class="w-co__prod__price">
        <b>${money(unit)}</b>
        ${unit<orig-0.004?`<s>${money(orig)}</s>`:''}
        <span>×${q}</span>
      </div>
    </div>`;
}
/* 装备积分抵用明细：把「为什么最多只能用这些」讲清楚 ——
   余额、总平台按本俱乐部设定的单笔比例、几分抵 ¥1，三件事都来自服务端。 */
function coGearPointsRow(c){
  const pol=CO_GEAR_POLICY||{},allowed=!!pol.allowed,pct=Math.max(0,Number(pol.redeemPercent||0));
  const capCash=CO_POINTS_MAX/CO_GEAR_RATE;
  if(!allowed||pct<=0)
    return `<div class="w-co__row"><span>装备积分抵扣</span><span class="w-co__pts"><em>${esc(pol.reason||'当前规则不支持装备积分抵用')}</em></span></div>`;
  return `<div class="w-co__row"><span>装备积分抵扣</span><span class="w-co__pts"><input id="coPtsInp" type="number" min="0" max="${CO_POINTS_MAX}" value="${CO_POINTS}" inputmode="numeric" oninput="coOnPoints()" aria-label="使用装备积分"><b id="coPtsRow">-${money(c.ptsCut)}</b><em>总平台设定本俱乐部单笔最多抵订单金额的 ${pct}% · 本单最多抵 ${money(capCash)}（${CO_POINTS_MAX} 分）· ${CO_GEAR_RATE} 分抵 ¥1</em></span></div>`;
}
function gearCheckoutHtml(){
  if(!CO_ITEMS.length)return '';
  const c=coCalc();
  const vouOpts=['<option value="">不使用福利券</option>'].concat((CO_VOUCHERS||[]).map(x=>`<option value="${esc(x.voucher_code)}"${String(x.voucher_code)===String(CO_VOUCHER)?' selected':''}>${esc(x.title)} · 抵 ${money(x.cash_value)}</option>`)).join('');
  return `<div class="w-co">
  <button class="w-back" type="button" onclick="backToProduct()">${WI.back}${CO_FROM_CART?'返回购物车':'返回商品'}</button>
  ${coAddrCardHtml()}
  <div class="w-co__card">
    ${CO_ITEMS.map(coItemHtml).join('')}
    <div class="w-co__rows">
      <div class="w-co__row"><span>商品金额（${c.count} 件）</span><b>${money(c.gross)}</b></div>
      ${c.isMem?`<div class="w-co__row w-co__row--cut"><span>会员等级折扣</span><b>-${money(c.memberCut)}</b></div>`:''}
      ${coGearPointsRow(c)}
      ${(CO_VOUCHERS||[]).length?`<div class="w-co__row"><span>福利券</span><span class="w-co__pts"><select class="w-co__sel" id="coVsel" onchange="coOnVoucher()">${vouOpts}</select>${CO_VOUCHER?`<b id="coVRow">-${money(c.vCut)}</b>`:''}</span></div>`:''}
      <div class="w-co__row w-co__row--free"><span>运费</span><b>平台包邮</b></div>
    </div>
  </div>
  <div class="w-co__est">会员折扣、积分与福利券为按当前规则的预估，最终以服务端结算金额为准；精确金额在提交后的支付面板与付款收据里。</div>
  <div class="w-co__bar">
    <div class="w-co__sum"><span>预估实付</span><b id="coBarPay">${money(c.pay)}</b></div>
    <button class="w-co__submit" type="button" onclick="submitGearOrder()">提交订单</button>
  </div>
  </div>`;
}
async function submitGearOrder(){
  const a=coAddr();
  if(!a){toast('请先添加并选择收货地址');return}
  if(!CO_ITEMS.length)return;
  const items=CO_ITEMS.map(it=>{
    const o={productId:it.p.id,quantity:Math.max(1,Number(it.qty||1))};
    if(it.v)o.variantId=it.v.id;
    return o;
  });
  return uxFlow('gear-checkout',async()=>{
    try{
      const d=await api(`/api/public/clubs/${CLUB}/gear-checkout`,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({userId:USER,items,gearPoints:CO_POINTS,voucherCodes:CO_VOUCHER?[CO_VOUCHER]:[],addressId:a.id})});
      const paid=await payCheckout(d);if(!paid)return;
      if(CO_FROM_CART)cartClear();
      await showAlert({title:'下单成功',message:`实际支付 ${money(paid.cashPaid)}
获得 ${paid.gearPointsEarned} 装备积分${paid.platformBenefitSubsidy?`
平台福利补贴 ${money(paid.platformBenefitSubsidy)}`:''}
俱乐部获得 ${money(paid.clubCommission)} 佣金
俱乐部获得 ${paid.clubAIReward} 积分奖励`});
      loadWallet();loadMemberCenter();
      if(typeof loadOrders==='function')loadOrders();
      /* 库存变了，回列表要重新拉一次，否则卡片上还是旧库存。 */
      MALL_ALL=[];showMallList();
    }catch(e){showAlert({title:'下单失败',message:e.message})}
  });
}
window.submitGearOrder=submitGearOrder;
window.openGearCheckout=openGearCheckout;
window.coPickAddr=coPickAddr;
window.coDefaultAddr=coDefaultAddr;
window.coDelAddr=coDelAddr;
window.coOpenAddrSheet=coOpenAddrSheet;
window.coEditAddr=coEditAddr;
window.coToggleAbook=coToggleAbook;
window.coOnPoints=coOnPoints;
window.coOnVoucher=coOnVoucher;
window.backToProduct=backToProduct;
window.openCart=openCart;
window.quickAdd=quickAdd;
/* addCurrentToCart 随「详情页内联加购钮」一起删了：加购统一走吸底条 →
   底部规格抽屉（pdSheetConfirm），页面上不再有点位直接调它。
   ★ 这行 window.xxx=fn 赋值是**顶层立即执行**的：被删函数只要还剩一行这种赋值，
   整个 web.js 就在这一行 ReferenceError 中断，后面所有函数定义与 startWeb()
   全都不跑（表现为「首页看着正常、深链/钱包/事件绑定全废」——
   首页是 web-biz.js 自己拉的，跟 web.js 没关系）。删函数时务必全局搜一遍。 */

/* ── 我的：毛玻璃会员卡上的身份与升级进度 ─────────────────────────────────── */
/* 升级进度是真算出来的：tiers 里带 min_activity_spend / min_activity_count / qualification_mode。
   qualification_mode=ANY 表示「消费额或场次满足其一即可」，所以进度取两条路径里更近的那条；
   ALL 才取更远的那条。没有下一等级就直接满格，不编一个假的百分比。 */
function renderMemberCard(w,d){
  const tiers=(d.tiers||[]).slice().sort((a,b)=>(Number(a.rank)||0)-(Number(b.rank)||0));
  const cur=tiers.find(t=>String(t.name)===String(w.memberLevel))||tiers[0]||null;
  const up=tiers.find(t=>(Number(t.rank)||0)>(Number(cur&&cur.rank)||0))||null;
  const spend=Number(w.lifetimeActivitySpend||0),cnt=Number(w.activityCount||0);
  const nameEl=$('#meName'),tierEl=$('#meTier'),avEl=$('#meAvatar');
  if(nameEl)nameEl.textContent=PAYER_NAME||'户外会员';
  if(avEl)avEl.textContent=String(PAYER_NAME||'远').trim().slice(0,1)||'远';
  if(tierEl){
    const nm=String(w.memberLevel||'普通会员');tierEl.textContent=nm;
    const gold=/金/.test(nm),silver=/银/.test(nm);
    /* 徽章配色必须跟着会员卡底色走：简约版（2026-10-15）会员卡是浅沙色，
       「普通会员」若还沿用旧的 `rgba(255,255,255,.22)` + 白字，在浅卡上等于隐形。
       金 / 银两档本来就是浅底深字，不受影响。 */
    tierEl.style.background=gold?'linear-gradient(96deg,#e8c46a,#d8a63e)':(silver?'linear-gradient(96deg,#e2e7e9,#b6c0c5)':'rgba(18,23,20,.11)');
    tierEl.style.color=gold?'#4a3406':(silver?'#2c3639':'#3c4740');
  }
  const tip=$('#meUpTip'),bar=$('#meUpBar');
  if(tip&&bar){
    if(!up){tip.textContent='已是最高等级';bar.style.width='100%'}
    else{
      const need=Number(up.min_activity_spend||0),needN=Number(up.min_activity_count||0);
      const any=String(up.qualification_mode||'ANY').toUpperCase()!=='ALL';
      const ps=need>0?Math.min(1,spend/need):1,pc=needN>0?Math.min(1,cnt/needN):1;
      const prog=any?Math.max(ps,pc):Math.min(ps,pc);
      const parts=[];
      if(need>0)parts.push('再消费 '+money(Math.max(0,need-spend)));
      if(needN>0)parts.push('再参加 '+Math.max(0,needN-cnt)+' 场');
      tip.textContent=(parts.length?parts.join(any?' 或 ':' 且 ')+'，':'')+'可升至「'+up.name+'」';
      /* 差 ¥2 时 498/500 四舍五入成 100%，条是满的、下面却写着「还差 ¥2」——
         满格会被读成「我已经升到银卡了」。没真正达成就压到 99%，视觉与文案一致。 */
      bar.style.width=(prog>=1?100:Math.min(99,Math.round(prog*100)))+'%';
    }
  }
}
/* 会员卡上的图标入口。每个入口都必须落在**它字面说的那块内容**上 ——
   早前「帮助中心」滚到的是装备订单、「积分商城」和「我的卡券」滚到同一个位置，
   点了之后人会以为页面坏了。锚点目标现在逐个对得上。 */
function renderMeGrids(){
  const items=[[WI.ticket,'我的卡券',"wJump('memberRedemptions')"],[WI.gift,'积分商城',"wJump('memberBenefits')"],
    [WI.diamond,'会员权益',"wJump('memberTierPerks')"],[WI.receipt,'我的订单',"wJump('worders')"],
    [WI.help,'常见问题',"openHelp()"]];
  const g=$('#meGrid');
  if(g&&!g.children.length)g.innerHTML=items.map(([ic,lb,act])=>`<button class="w-me__cell" type="button" onclick="${act}">${ic}<span>${lb}</span></button>`).join('');
  /* 「我的服务」不再做成第二排图标格子：上一版它列的「我的订单 / 会员权益」与上面那排
     图标是同一个落点，同一个卡片里出现两遍（顾客会以为其中一个是坏的）。
     改成带去重的深层链接行：每行落到**上面那排到不了的具体位置**，并写清那是什么。 */
  const svc=[
    [WI.receipt,'活动订单','报名资料、参加人与退款进度',"wJump('activityOrders')"],
    [WI.reward,'装备订单与售后','发货、退换货与平台审核进度',"wJump('gearOrders')"],
    [WI.card,'会员信息','姓名、等级与双轨积分明细',"openMemberCard()"]
  ];
  const s=$('#meService');
  if(s&&!s.children.length)s.innerHTML=svc.map(([ic,lb,desc,act])=>`<button class="w-me__row" type="button" onclick="${act}">
    <span class="w-me__rowic">${ic}</span>
    <span class="w-me__rowmain"><b>${lb}</b><em>${desc}</em></span>
    <span class="w-me__rowgo" aria-hidden="true">›</span></button>`).join('');
}
/* 会员卡：展示账户里真实存在的信息。没有可核销的签名码，所以不出示二维码 ——
   竖一个扫不动的码比不放码更伤信任。线下核对用姓名 + 等级。 */
function openMemberCard(){
  const box=$('#meCardBody');const src=$('#wme');
  const CARD=[
    ['俱乐部',document.querySelector('.web-top strong')?.textContent||window.__clubName||'俱乐部'],
    ['姓名',PAYER_NAME||'户外会员'],
    ['会员等级',$('#meTier')?.textContent||'普通会员'],
    ['活动积分',($('#clubPts')?.textContent||'—')+' 分'],
    ['装备积分',($('#gearPts')?.textContent||'—')+' 分']
  ];
  uxDialog({title:'会员信息',desc:'线下集合与核销时出示本页，工作人员核对姓名与等级。',
    body:`<div class="w-mcard">${CARD.map(([k,v])=>`<div class="w-mcard__row"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>
    <p class="w-mcard__note">会员等级与积分实时取自账户；装备折扣在结算时自动生效。</p>`,
    foot:'<button type="button" class="btn ux-x-close" onclick="this.closest(\'.ux-overlay\').uxClose()">知道了</button>'});
  void box;void src;
}
/* 常见问题：写清楚报名、积分、退款、售后四条规则。都是系统里真实存在的规则，
   不是占位文案 —— 点进去有东西可读，比「建设中」有意义。 */
function openHelp(){
  const rows=[
    ['报名与名额','每位参加人占 1 个名额。付款人和参加人可以不同；身份证、紧急联系人等资料可支付后于「我的订单」补填，活动要求支付前补齐时会在提交时提示。'],
    ['积分抵扣','活动可用本俱乐部活动积分抵扣，装备积分只能用于购买装备。上限由系统按活动规则和你的余额算好，你只需要选择用或不用，不需要自己填数字。'],
    ['退款规则','每个活动有自己的退款政策，详情页会列出出发前不同时段对应的退款比例。提交申请后按政策计算，积分与福利券按规则恢复。'],
    ['装备售后','装备订单的仅退款 / 退货退款 / 换货可在「我的订单 → 装备订单」发起，按页面指引填写退货物流即可。']
  ];
  uxDialog({title:'常见问题',desc:'报名、积分、退款与售后',
    body:`<div class="w-help">${rows.map(([q,a])=>`<div class="w-help__item"><b>${esc(q)}</b><p>${esc(a)}</p></div>`).join('')}</div>`,
    foot:'<button type="button" class="btn ux-x-close" onclick="this.closest(\'.ux-overlay\').uxClose()">知道了</button>'});
}
/* 列表页的筛选/搜索接线。容器的委托只绑一次（这些容器是静态 HTML，不会被 innerHTML 换掉；
   被换掉的是它们的内容），所以不会像逐次渲染那样反复叠加监听。 */
function bindWebEvents(){
  /* 活动页两道筛选：分类磁贴（主题，data-c）与城市 chips（data-city）。
     点击后只重画「选项自身 + 列表」，不重新拉数据（ACT_ALL 已在内存里）。 */
  $('#actCats')?.addEventListener('click',e=>{const b=e.target.closest('[data-c]');if(!b||b.disabled)return;ACT_CAT=b.dataset.c;renderActivityCats();renderActivityList()});
  /* 城市下拉按钮（2026-11-17）：点按钮开合面板；选中具体城市后收起（定位按钮保持面板展开，方便看结果）。 */
  $('#actCityBtn')?.addEventListener('click',()=>{
    const panel=$('#actCityPanel');if(!panel)return;
    const open=panel.hidden;panel.hidden=!open;
    const btn=$('#actCityBtn');if(btn)btn.setAttribute('aria-expanded',open?'true':'false');
    const car=$('#actCityCar');if(car)car.classList.toggle('is-open',open);
  });
  $('#activityChips')?.addEventListener('click',e=>{
    const b=e.target.closest('[data-city]');if(!b||b.disabled)return;
    const c=b.dataset.city;
    if(c==='locate'){locateCity(true);return;}
    ACT_CITY=c;
    const panel=$('#actCityPanel');if(panel)panel.hidden=true;
    const btn=$('#actCityBtn');if(btn)btn.setAttribute('aria-expanded','false');
    const car=$('#actCityCar');if(car)car.classList.remove('is-open');
    renderActivityRegions();renderActivityList();
  });
  /* 顶栏放大镜切到活动页并聚焦这个框（index.html 的 inline onclick 负责聚焦）。
     输入即时过滤，不重拉数据；容器是静态 HTML，监听只绑一次（BUG-CUX-003）。 */
  const actQ=$('#actSearch');
  if(actQ)actQ.addEventListener('input',e=>{ACT_Q=e.target.value||'';renderActivityList()});
  $('#mallCats')?.addEventListener('click',e=>{const b=e.target.closest('[data-c]');if(!b)return;MALL_CAT=b.dataset.c;renderMallCats();renderMall()});
  $('#mallTabs')?.addEventListener('click',e=>{const b=e.target.closest('[data-s]');if(!b)return;MALL_SORT=b.dataset.s;renderMallTabs();renderMall()});
  /* 品牌 / 人群 chip：同一个容器里两种 data-*，按点的那个改对应状态，然后整行重画
     （「全部」要跟着回选中态）。renderMallFilters 只在有 ≥2 个品牌或有人群差异时
     才输出内容，所以这两个监听在单选商场里等于空转，不会误伤。 */
  $('#mallFilters')?.addEventListener('click',e=>{
    const b=e.target.closest('button[data-b],button[data-g]');if(!b)return;
    if(b.dataset.b!==undefined)MALL_BRAND=b.dataset.b;
    if(b.dataset.g!==undefined)MALL_GENDER=b.dataset.g;
    renderMallFilters();renderMall();
  });
  $('#gearSearch')?.addEventListener('input',()=>renderMall());
  /* 商品卡是 `<div onclick tabindex="0">` —— on 属性只绑 click，键盘按 Enter/空格不会触发，
     少了这段读屏和键盘用户就完全点不进详情页。用委托绑在容器上，重渲染也不用重新绑。
     （活动卡是 `<button class="w-fd">`，Enter/空格由浏览器原生处理，不需要这段。） */
  $('#publicProducts')?.addEventListener('keydown',e=>{
    if(e.key!=='Enter'&&e.key!==' ')return;
    const c=e.target.closest('.w-product');if(!c)return;
    e.preventDefault();c.click();
  });
  /* 人数步进器与「移除参加人」。
     这两个节点是 openAct() 里的 bookingHtml() 现场生成的，bindWebEvents() 跑的时候
     它们还不存在 —— 直接 $('#paxStep')?.addEventListener 会被 `?.` 静默吞掉，
     按钮看起来在、点了没反应。所以挂到 document 上做事件委托，用 #bookingCard 限定范围。 */
  document.addEventListener('click',e=>{
    const step=e.target.closest('#bookingCard [data-step]');
    if(step){
      const cur=Number($('#participantCount')?.value||1);
      setParticipantCount(cur+Number(step.dataset.step));
      return;
    }
    const del=e.target.closest('#bookingCard [data-del]');
    if(del)removeParticipant(Number(del.dataset.del));
  });
  /* 首页顶栏在 hero 上是透明的（沉浸）；滚过 hero 之后必须换成实底，
     否则白字会压在正文上糊成一片，且透明底在浅色内容上看不清。 */
  let raf=0;
  addEventListener('scroll',()=>{
    if(raf)return;
    raf=requestAnimationFrame(()=>{
      raf=0;
      document.querySelector('.web-shell')?.classList.toggle('is-scrolled',scrollY>72);
    });
  },{passive:true});
}
/* 底部导航 5 视图：首页 / 活动 / 装备 / 户外能力(建设中) / 我的。
   首页是品牌全屏大图页、活动是列表页 —— 这两个刻意分开：把「品牌印象」和「挑活动的任务」
   塞进同一屏，结果通常是两件事都没做好。
   「我的」= 毛玻璃会员卡 + 全部订单（活动 + 装备）+ 会员福利，所以两个 loader 一起跑。
   b 允许省略：页面里的「全部活动 →」这类入口不必自己去找底部按钮，由这里按 data-wv 反查，
   否则 active 态与 aria-current 会漏更新。 */
/* 只做「切视图 + 高亮对应 tab」这两件事，不碰任何业务状态。
   和 wv 拆开是因为 openAct 也需要它：从首页（hero 的「即刻探索」、本月精选卡）
   点进详情时当前视图还是 whome，而 #publicDetail 属于 #wactivities —— 那个 section
   还是 display:none，详情渲染得再完整也整段看不见，用户看到的就是「点了没反应」。
   openAct 不能直接调 wv：wv 见到 #publicDetail 里已有内容会按「还在详情页」调
   showActivityList() 把列表复位，和紧接着的渲染互相清；而且 wv 还会顺带重绘列表 /
   回源拉数据，这些都不该在打开详情时发生。顺序依赖太脆，所以只共用这一段。 */
function wviewShow(id,tab){
  const view=$('#'+id);if(!view)return false;
  /* #821 切 tab 时关掉挂在 body 上的营地全屏详情层；只切 .wview 会让它一直盖住内容 */
  if(window.campCloseDetail)window.campCloseDetail();
  $$('.wview').forEach(x=>x.style.display='none');view.style.display='block';
  tab=tab||document.querySelector('.web-nav button[data-wv="'+id+'"]');
  $$('.web-nav button').forEach(x=>x.classList.remove('active'));tab?.classList.add('active');
  /* 首页顶栏要浮在 hero 照片上，靠 .is-home 切；其余视图顶栏是白底吸顶。 */
  const shell=document.querySelector('.web-shell');
  shell?.classList.toggle('is-home',id==='whome');
  shell?.classList.toggle('is-mall',id==='wmall');
  shell?.classList.toggle('is-act',id==='wactivities');
  shell?.classList.toggle('is-me',id==='wme');
  /* 2026-11-18：内页顶栏不再重复放搜索框（页面内已有自己的搜索框），
     消息铃铛移到左侧、避开小程序胶囊的「…」；我的页连购物车一起收掉，只留消息。 */
  /* 主视觉轮播只在装备页跑：别的页面看不到它，定时器还在滑只是白烧电。 */
  if(id==='wmall')heroPlay();else heroStop();
  if(id!=='whome')shell?.classList.remove('is-scrolled');
  return true;
}
function wv(id,b){
  if(!wviewShow(id,b))return;
  window.scrollTo({top:0,behavior:'instant'});
  if(id==='whome')loadHome();
  /* 点「活动」tab 的语义是「我要看活动列表」。openAct 把列表区设成了 display:none，
     不复位的话用户点 tab 后看到的还是刚才那张详情页，而 tab 已经高亮在「活动」上 ——
     高亮和内容对不上，会被读成「点了没反应」。 */
  if(id==='wactivities'){
    if($('#publicDetail')&&$('#publicDetail').innerHTML)showActivityList();
    else if($('#activityList'))$('#activityList').style.display='block';
    if(ACT_ALL.length)renderActivityList();else loadActivities();
  }
  /* 和「活动」tab 同一个道理：点「装备」是要看列表。详情页开着时不复位，
     tab 已经高亮在装备上、内容却还是刚才那件商品，会被读成「点了没反应」。 */
  if(id==='wmall'){
    if(($('#productDetail')&&$('#productDetail').innerHTML)||($('#gearCheckout')&&$('#gearCheckout').innerHTML))showMallList();
    else if(MALL_ALL.length)renderMall();else loadMall();
  }
  if(id==='wme'){loadMemberCenter();loadOrders()}
  if(id==='wability')loadWability();
  if(id==='wleaders')loadLeaders();
  if(id==='wcamp')loadCampPage();
}
/* C 端「领队团队专区」：列出资源库全部激活领队（录入即显示，无需逐个排班）。
   数据来自 /api/public/clubs/{CLUB}/leaders，卡片复用活动详情页的 leaderCard，
   点卡同样进领队主页抽屉（openLeaderSheet）。LEADERS_ALL 缓存一份，评分后只改数字不整页重绘。 */
let LEADERS_ALL=[];
function loadLeaders(){
  const el=document.getElementById('wLeadersGrid');
  if(!el)return;
  if(LEADERS_ALL.length){renderLeaderGrid();return;}
  el.innerHTML='<div class="w-sh__loading">正在加载领队团队…</div>';
  api(`/api/public/clubs/${CLUB}/leaders`,{cache:'no-store'}).then(d=>{
    LEADERS_ALL=Array.isArray(d)?d:[];
    renderLeaderGrid();
  }).catch(e=>{
    el.innerHTML=`<div class="w-sh__empty"><b>领队团队暂时打不开</b><span>${esc(e.message||'请稍后重试')}</span></div>`;
  });
}
function renderLeaderGrid(){
  const el=document.getElementById('wLeadersGrid');if(!el)return;
  if(!LEADERS_ALL.length){
    el.innerHTML='<div class="w-sh__empty"><b>暂未收录领队</b><span>俱乐部正在组建带队团队，稍后再来看看。</span></div>';
    return;
  }
  el.innerHTML=`<div class="w-lead__grid">${LEADERS_ALL.map(leaderCard).join('')}</div>`;
}
/* 2026-11-17 撤销「关键数据卡」固定模板：头图 meta 已含地点/日期/价格，
   再摆一组地点/出发/规模四格卡是重复且死板。详情事实仍以头图 meta 与 AI 正文为准。 */
/* 长文折叠：只在外层包一个高度受限容器，AI 正文原样塞进去，不动一个字。
   展开后完整显示；这是 UI 层的收放，不是改写大模型产出。 */
function toggleEditorial(btn){
  const box=document.getElementById('wEditorial');if(!box)return;
  const open=box.classList.toggle('is-open');
  btn.textContent=open?'收起介绍':'展开全文';
  if(!open){const top=box.getBoundingClientRect().top+window.scrollY-16;window.scrollTo({top:top,behavior:'instant'})}
}
async function openAct(id){/* 不先切视图的话，详情会被渲染进一个 display:none 的 section ——
   从首页 hero / 本月精选点进来时，页面看起来毫无反应。 */wviewShow('wactivities');
/* cache:'no-store'（2026-10-10）：活动详情必须每次真回源。后台换一版之后 C 端仍显示旧版，
   最常见的原因就是这一层被浏览器/网关留了旧 JSON。后端也已给 /api/ 统一加 Cache-Control: no-store。 */
let a=await api(`/api/public/activities/${id}?user_id=${Number(USER||1)}`,{cache:'no-store'});currentAct=a;_actRevWatch(a);
/* 默认团期必须是**第一个还有余位**的：早前固定取 occurrences[0]，售罄的第一个团期会被默认选中，
   顾客直接点报名就被后端拒，还看不出为什么。全满时留 null，由 signupNow 给出明确提示。 */
/* 默认选中也要跳过已出发的团期：否则一进详情页按钮就是「立即报名 ¥xxx」，
   顾客点下去才被告知不能报。 */
currentPkg=0;const _pkgs=(a.packages||[]).filter(p=>(p.occurrences||[]).length);
  if(_pkgs.length){const _def=_pkgs.find(p=>p.isDefault)||_pkgs[0];currentPkg=Number(_def.id)||0;}
  currentOcc=(currentPkg?(_pkgs.find(p=>Number(p.id)===currentPkg)||{}).occurrences:(a.occurrences||[])).find(o=>o&&Number(o.remaining||0)>0&&!occExpired(o))||null;
/* 参加人默认带一位：付款人自己（relationToPayer=本人）。
   证件类型默认「身份证」—— 绝大多数参加人是大陆居民；不是的话号码格式校验会
   逼着顾客把类型换成护照/台胞证等（号码按类型校验，选错类型过不去）。 */
bookingParticipants=[{name:PAYER_NAME,phone:PAYER_PHONE,relationToPayer:'本人',idType:'身份证',idNumber:'',emergencyContactName:'',emergencyContactPhone:''}];const listEl=$('#activityList');if(listEl)listEl.style.display='none';if($('#publicActivities'))$('#publicActivities').style.display='';$('#publicDetail').innerHTML=`<button class="w-back" type="button" onclick="backList()">${WI.back}返回活动</button><div class="w-detailhero${a.cover?'':' is-fallback'}">${a.cover?`<img src="${esc(a.cover)}" alt="">`:''}<div class="w-detailhero__cap"><h2>${esc(a.title)}</h2><div class="w-detailhero__meta"><span>${esc(a.location||'户外')}</span></div></div></div><div class="w-editorial-wrap" id="wEditorial"><div class="public-editorial">${renderPromo(a.detail,a.activityMaster,{hideButton:true})}</div><button type="button" class="w-editorial-more" onclick="toggleEditorial(this)">展开全文</button></div>${renderInfoStack(a.activityMaster,{gear:a.gearRecommendations,canBuy:true,skip:infoStackSkip(a.detail,a.activityMaster)})}${leadersHtml(a)}${bookingHtml(a)}${tripGuideHtml(a)}${refundPolicyHtml(a)}${participantPolicyHtml(a)}${noticesHtml(a)}${disclaimerHtml(a)}`;window.scrollTo(0,0);paintPaxSummary();await loadActivityVouchers();await refreshQuote()}
/* 回到活动列表。两个入口共用：详情页的「返回活动」、底部「活动」tab。 */
function showActivityList(){
  const l=$('#activityList');if(l)l.style.display='block';
  if($('#publicActivities'))$('#publicActivities').style.display='';
  const d=$('#publicDetail');if(d)d.innerHTML='';
  /* 必须一起清掉报名态：改人数/勾积分/换团期都会发出在途的 refreshQuote，
     只清 DOM 不清状态的话，请求回来时会往已被销毁的 #quoteBox 里写，抛错且看不见。 */
  currentAct=null;currentOcc=null;currentPkg=0;
  history.replaceState({},'',location.pathname);
}
function backList(){showActivityList()}
/* ★ 版本戳看门（2026-10-10 用户反馈「后台重新生成一版，C 端还是旧版本」）：
   活动详情是实时读库的，后台一换版这里就能拿到新版；**但已经打开着的页面不会自己变** ——
   老板在自己手机上、顾客在报名页上看到的都还是旧的那一屏，于是「后台换了版、C 端没动」
   就成了必然的误会。做法：打开时记住这一版的戳（detailVersionId + updatedAt），页面重新
   可见时悄悄核对一次，变了就在底部浮一条「有新版」的提示条，点一下重新渲染。
   刻意**不自动重渲染**：顾客可能正在填参加人证件，静默刷新会把他填到一半的表单抹掉。 */
let _actRevStamp='';
function _actRevOf(a){return a?(String(a.detailVersionId||0)+'|'+String(a.updatedAt||'')):''}
function _actRevWatch(a){_actRevStamp=_actRevOf(a);_actRevBar(false)}
function _actRevBar(show,onClick){
  let el=document.getElementById('actRevBar');
  if(!show){if(el)el.remove();return}
  if(!el){
    el=document.createElement('div');el.id='actRevBar';
    /* 底部固定条：C 端底有一条 tab bar，bottom 留出它的高度，否则会把「订单」入口盖住。 */
    el.style.cssText='position:fixed;left:12px;right:12px;bottom:78px;z-index:80;display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:14px;background:#1f4b3f;color:#fff;font-size:13px;line-height:1.5;box-shadow:0 10px 26px rgba(0,0,0,.24)';
    document.body.appendChild(el);
  }
  el.innerHTML='<span style="flex:1">这场活动已更新到新的一版</span><button type="button" style="border:0;border-radius:10px;padding:7px 13px;font-weight:800;background:#fff;color:#1f4b3f">刷新看新版</button>';
  el.querySelector('button').onclick=()=>{el.remove();try{onClick()}catch(_e){}};
}
/* 单独抽成一个可复用函数（而不是只写在 visibilitychange 里）：这样「版本变了→提示刷新」
   这一段可以被真机探针直接调用验证，不必靠模拟标签页可见性去间接测。 */
async function _actRevCheck(){
  if(!_actRevStamp||!currentAct||!currentAct.id)return false;
  try{
    const d=await api(`/api/public/activities/${currentAct.id}`,{cache:'no-store'});
    if(_actRevOf(d)!==_actRevStamp){_actRevBar(true,()=>openAct(currentAct.id));return true}
  }catch(_e){/* 静默：这只是个提示，不该反过来打扰顾客 */}
  return false;
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)_actRevCheck()});
/* 带队领队（2026-10-27 重做）：用户要求「领队介绍得更丰富一点」，并参考同行版式 ——
   大头像（在岗小绿点）/ 头衔 / 姓名 + 资质已核验徽标 / 擅长关键词 / 常驻城市 · N 年经验 / ★评分。
   点开一张卡进「领队主页」：简介、TA 带的近期活动、顾客评价，并可直接咨询领队、给领队打分。

   数据纪律（和原来一样，只是更严格）：卡片上每一项都来自俱乐部自己填的资料或真实记录 ——
   评分来自真实评价、带队场次来自排班表、年限来自名册。没填就整项不印，绝不为「看起来更满」
   编一个 9 年经验或 4.98 分：领队资历是顾客拿来做安全判断的，编出来是要出事的。 */
function leaderScoreHtml(x,cls){
  const n=Number(x.ratingCount||0),v=Number(x.ratingAvg||0);
  if(!n)return `<b class="${cls} is-empty"><i>★</i>暂无评分</b>`;
  return `<b class="${cls}"><i>★</i>${v.toFixed(2)}<em>${n}</em></b>`;
}
function leaderAvatarHtml(name,url){
  const initial=esc(String(name||'领').trim().slice(0,1)||'领');
  /* 首字占位垫在图片下面：图挂了（或没设头像）就是一块稳稳的绿色首字，不是空白圆。
     onerror 带 parentNode 守卫 —— 重绘后图片可能已经不在文档里，直接改会抛错。 */
  const img=url?`<img src="${esc(url)}" alt="" loading="lazy" onerror="this.style.display='none';if(this.parentNode)this.parentNode.classList.add('is-ph')">`:'';
  return img+`<span class="w-lc__ph" aria-hidden="true">${initial}</span>`;
}
function leaderFootText(x){
  return [String(x.baseCity||'').trim(),Number(x.yearsExp||0)?`${Number(x.yearsExp)} 年经验`:''].filter(Boolean).join(' · ');
}
function leaderCard(x){
  const lid=Number(x.leaderId||0);
  const cred=String(x.credential||x.role||'').trim();
  /* 擅长关键词全部印出来（2026-10-29 用户反馈「后台领队信息前端没有显示完」）：
     原先这里 .slice(0,4) 只取 4 个、CSS 又用 -webkit-line-clamp:2 截成两行 ——
     两处截断叠起来，后台填的东西有一半根本到不了顾客眼前。现在两处都放开：
     卡片换行交给 CSS，网格会让同行卡片等高，不需要在这里替顾客决定「看几个」。 */
  const specs=(x.specialties||[]).map(String).filter(Boolean);
  const foot=leaderFootText(x);
  const dot=lid?'<i class="w-lc__dot" aria-hidden="true" title="在岗领队"></i>':'';
  const inner=`<span class="w-lc__av">${leaderAvatarHtml(x.name,x.avatarUrl)}${dot}</span>`
    +(cred?`<span class="w-lc__cred">${esc(cred)}</span>`:'')
    +`<span class="w-lc__name">${esc(x.name||'领队')}${x.certVerified?'<em>资质已核验</em>':''}</span>`
    +(specs.length?`<span class="w-lc__spec">${specs.map(s=>esc(s)).join(' · ')}</span>`:'')
    +`<span class="w-lc__foot">${foot?`<span>${esc(foot)}</span>`:'<span></span>'}${leaderScoreHtml(x,'w-lc__score')}</span>`;
  /* 有档案的卡是 <button>（键盘可达、有焦点环）；执行端手打的临时增援没有 leaderId，
     渲染成静态块 —— 点了弹「资料不存在」比不许点更糟。 */
  return lid
    ? `<button type="button" class="w-lc" data-lid="${lid}" onclick="openLeaderSheet(${lid})">${inner}</button>`
    : `<div class="w-lc is-static">${inner}</div>`;
}
/* 2026-11-05 用户截图：多领队时卡片一直往下排，页面被拉得很长；
   单领队时又只剩半张孤零零的小卡，两种情形都不好看。
   这里按数量分版式，且**不动 .w-lead__grid**（领队团队专区仍复用它）：
     · 单人 → .w-lead__solo 横向大卡（大头像在左、信息在右 + 一条「本场带队」眉标）
     · 多人 → .w-lead__rail 横向可滑动轨道，露出下一张卡的边，不再纵向堆叠
   leaderCard 的 DOM 契约（.w-lc / data-lid / onclick=openLeaderSheet）完全保留，
   评分后的局部替换与领队主页抽屉都不受影响。 */
function leadersHtml(a){
  const list=a.leaders||[];
  if(!list.length)return '';
  const head=`<div class="w-block__head"><div><b>带队领队</b></div></div>`;
  if(list.length===1){
    const lid=Number(list[0].leaderId||0);
    /* 2026-11-18：单人版上方已有「本场带队领队」眉标，卡片里也有姓名/头衔，
       再顶一个「带队领队」标题是重复信息，这里不再渲染 head。 */
    return `<section class="w-block w-lead w-lead--solo">`
      +`<div class="w-lead__tag"><i></i>本场带队领队</div>`
      +`<div class="w-lead__solo">${leaderCard(list[0])}</div>`
      +(lid?`<button type="button" class="w-lead__sologo" onclick="openLeaderSheet(${lid})">看 TA 的简介与近期活动 <i>›</i></button>`:'')
      +`</section>`;
  }
  return `<section class="w-block w-lead">`+head
    +`<div class="w-lead__railhint">共 ${list.length} 位领队 · 左右滑动查看 <i>↔</i></div>`
    +`<div class="w-lead__rail">${list.map(leaderCard).join('')}</div></section>`;
}

/* ===== 领队主页（底部抽屉）=====
   z-index 刻意低于 .ux-overlay(1100)：抽屉里再开「咨询 / 评分」弹窗时，
   弹窗必须压在抽屉之上，否则按钮点不动（这个坑在平台端踩过一次）。 */
let _leadCur=null;
function closeLeaderSheet(){
  const el=document.getElementById('wLeaderSheet');
  if(el)el.remove();
  document.documentElement.classList.remove('w-sheet-open');
}
function _leadSheetShell(){
  let el=document.getElementById('wLeaderSheet');
  if(el)return el;
  el=document.createElement('div');el.id='wLeaderSheet';el.className='w-sheet';
  el.innerHTML=`<div class="w-sheet__mask" data-close></div><div class="w-sheet__panel" role="dialog" aria-modal="true" aria-label="领队资料">`
    +`<button type="button" class="w-sheet__x" data-close aria-label="关闭">×</button>`
    +`<div class="w-sheet__body" id="wLeaderBody"><div class="w-sh__loading">正在加载领队资料…</div></div></div>`;
  document.body.appendChild(el);
  document.documentElement.classList.add('w-sheet-open');
  /* 关闭走事件委托、且挂在壳上（壳只建一次）：别用 {once:true} —— 抽屉里点任何东西
     都会把那个一次性监听吃掉，之后错误态里的「关闭」就点不动了。 */
  el.addEventListener('click',e=>{
    const t=e.target.closest('[data-close]');
    if(t&&el.contains(t))closeLeaderSheet();
  });
  return el;
}
async function openLeaderSheet(lid){
  if(!Number(lid))return;
  _leadCur=null;
  const el=_leadSheetShell();
  const body=el.querySelector('#wLeaderBody');
  body.innerHTML='<div class="w-sh__loading">正在加载领队资料…</div>';
  try{
    const d=await api(`/api/public/leaders/${Number(lid)}`,{cache:'no-store'});
    _leadCur=d;renderLeaderSheet(d);
  }catch(e){
    body.innerHTML=`<div class="w-sh__empty"><b>领队资料暂时打不开</b><span>${esc(e.message||'请稍后重试')}</span>`
      +`<button type="button" class="w-sh__btn" data-close>关闭</button></div>`;
  }
}
function leaderStars(n){
  const k=Math.max(0,Math.min(5,Number(n)||0));
  return `<span class="w-rv__stars">${'★'.repeat(k)}<i>${'★'.repeat(5-k)}</i></span>`;
}
function leaderReviewHtml(r){
  return `<div class="w-rv"><div class="w-rv__top"><b>${esc(r.author||'匿名山友')}</b>${leaderStars(r.rating)}`
    +`<em>${esc(String(r.createdAt||'').slice(0,10))}</em></div>`
    +(r.comment?`<p>${esc(r.comment)}</p>`:'')+`</div>`;
}
function leadJump(id){closeLeaderSheet();openAct(Number(id))}
function renderLeaderSheet(d){
  const body=document.getElementById('wLeaderBody');if(!body)return;
  const specs=(d.specialties||[]).map(String).filter(Boolean);
  const acts=d.activities||[];
  const reviews=d.reviews||[];
  const foot=leaderFootText(d);
  const statCells=[
    Number(d.ratingCount||0)?['★ '+Number(d.ratingAvg||0).toFixed(2),'综合评分']:['—','暂无评分'],
    [`${Number(d.ratingCount||0)}`,'条评价'],
    [`${Number(d.leadCount||0)}`,'带队场次']
  ].map(([v,l])=>`<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('');
  const actHtml=acts.length?acts.map(a=>`<button type="button" class="w-sh__act" onclick="leadJump(${Number(a.id)})">`
      +`<span class="w-sh__actimg">${a.cover?`<img src="${esc(a.cover)}" alt="" loading="lazy" onerror="this.style.display='none'">`:''}</span>`
      +`<span class="w-sh__actcopy"><b>${esc(a.title||'活动')}</b>`
      +`<em>${esc([a.location,String(a.nextStart||'').slice(0,10)].filter(Boolean).join(' · '))}</em></span>`
      +`<span class="w-sh__actgo">查看</span></button>`).join('')
    :'<div class="w-sh__none">这位领队近期还没有可报名的团期。</div>';
  const rvHtml=reviews.length?reviews.map(leaderReviewHtml).join('')
    :'<div class="w-sh__none">还没有人评价过 TA。走完这一趟，你可以是第一个。</div>';
  body.innerHTML=`
    <div class="w-sh__hero">
      <span class="w-sh__av">${leaderAvatarHtml(d.name,d.avatarUrl)}<i class="w-lc__dot" aria-hidden="true"></i></span>
      <div class="w-sh__who">
        ${d.credential?`<span class="w-sh__cred">${esc(d.credential)}</span>`:''}
        <h3>${esc(d.name||'领队')}${d.certVerified?'<em>资质已核验</em>':''}</h3>
        <span class="w-sh__meta">${esc(foot||'本俱乐部领队')}</span>
      </div>
    </div>
    <div class="w-sh__stats">${statCells}</div>
    ${d.bio?`<p class="w-sh__bio">${esc(d.bio)}</p>`:''}
    ${specs.length?`<div class="w-sh__tags"><span>擅长</span>${specs.map(t=>`<i>${esc(t)}</i>`).join('')}</div>`:''}
    <div class="w-sh__acts">
      <button type="button" class="w-sh__btn is-primary" onclick="leaderAsk()">咨询领队</button>
      <button type="button" class="w-sh__btn" onclick="leaderRate()">给 TA 评分</button>
    </div>
    <div class="w-sh__sec">TA 带的近期活动</div>
    <div class="w-sh__actlist">${actHtml}</div>
    <div class="w-sh__sec">山友评价${reviews.length?`<em>${reviews.length}</em>`:''}</div>
    <div class="w-sh__reviews">${rvHtml}</div>
    <div class="w-sh__note">咨询由俱乐部真人回复；评分一人一条，再评会覆盖你原来那条。</div>`;
}
/* 咨询领队：问题直接进俱乐部端的「领队咨询箱」（leader_inquiries），
   不做「已自动回复」的花招 —— 没有真人回答的假客服比不回更伤客。 */
async function leaderAsk(){
  const d=_leadCur;if(!d)return;
  const v=await showForm({title:`咨询 ${d.name||'领队'}`,
    desc:'问题会直接送到俱乐部，由领队本人或工作人员回复（一般当天内）。',
    fields:[
      {name:'message',label:'想咨询什么',type:'textarea',required:true,
       placeholder:'例：11 月这条线强度大吗？我没走过高原，能跟得上吗？'},
      {name:'name',label:'怎么称呼你',value:PAYER_NAME||''},
      {name:'phone',label:'手机号',required:true,value:PAYER_PHONE||'',help:'只用于回复你，不会公开。'}],
    submitText:'发给领队',
    validate:vals=>{
      const phone=String(vals.phone||'').replace(/[^0-9+]/g,'');
      if(phone.length<6){showAlert({title:'手机号好像不对',message:'留一个能联系到你的手机号，领队才回得了你。'});return false}
      return true;
    }});
  if(!v)return;
  try{
    const r=await api(`/api/public/leaders/${Number(d.leaderId)}/inquiries`,{method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({message:String(v.message||'').trim(),name:String(v.name||'').trim(),
        phone:String(v.phone||'').trim(),activityId:currentAct?currentAct.id:null})});
    myInquirySave('leader',r.inquiryId,r.accessToken,`咨询 ${d.name||'领队'}`);
    const go=await showConfirm({title:'已经发给领队了',
      message:`${d.name||'领队'}或俱乐部工作人员会在「我的 → 我的咨询」里回复你；收到回复时页面会弹提醒，点开就能继续追问。也会通过 ${String(v.phone||'').trim()} 联系你。`,
      confirmText:'查看对话'});
    if(go)myInquiryOpen('leader',r.inquiryId,r.accessToken);
  }catch(e){showAlert({title:'没发出去',message:e.message})}
}
/* 咨询线路：问题直接进俱乐部端「信息」统一收件箱（route_inquiries），
   与咨询领队走同一个收件箱、同一套待办标记。同样不做假客服。 */
async function routeAsk(){
  if(!currentAct)return;
  const v=await showForm({title:'咨询这条线路',
    desc:'问题会直接送到俱乐部，由工作人员或领队回复（一般当天内）。',
    fields:[
      {name:'message',label:'想咨询什么',type:'textarea',required:true,
       placeholder:'例：这条线几月去最漂亮？装备要自己准备哪些？小孩能去吗？'},
      {name:'name',label:'怎么称呼你',value:PAYER_NAME||''},
      {name:'phone',label:'手机号',required:true,value:PAYER_PHONE||'',help:'只用于回复你，不会公开。'}],
    submitText:'发送咨询',
    validate:vals=>{
      const phone=String(vals.phone||'').replace(/[^0-9+]/g,'');
      if(phone.length<6){showAlert({title:'手机号好像不对',message:'留一个能联系到你的手机号，工作人员才回得了你。'});return false}
      return true;
    }});
  if(!v)return;
  try{
    const r=await api(`/api/public/activities/${Number(currentAct.id)}/inquiries`,{method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({message:String(v.message||'').trim(),name:String(v.name||'').trim(),
        phone:String(v.phone||'').trim()})});
    myInquirySave('route',r.inquiryId,r.accessToken,`咨询《${currentAct.title||'这条线路'}》`);
    const go=await showConfirm({title:'已经发出去了',
      message:`工作人员或领队会在「我的 → 我的咨询」里回复你；收到回复时页面会弹提醒，点开就能继续追问。也会通过 ${String(v.phone||'').trim()} 联系你。`,
      confirmText:'查看对话'});
    if(go)myInquiryOpen('route',r.inquiryId,r.accessToken);
  }catch(e){showAlert({title:'没发出去',message:e.message})}
}
/* 评分去重键：本机随机生成、长期复用。会员登录后换成 u:<userId>，
   这样同一个人换浏览器也不算两个人 —— 后端按 (领队, 键) 唯一，重复提交=改自己那条。 */

/* ═══════════════════════════════════════════════════════════════════════
   我的咨询 · 站内对话（2026-11-05）
   C 端不依赖完整登录改造：建单时后端发一个随机 accessToken，本机存起来，
   凭它拉自己的会话、追问、看领队/后台的回复；四端读同一份时间线。
   抽屉挂到 body（和领队主页抽屉同一套 .w-sheet），z-index 980 < ux-overlay。
   ═══════════════════════════════════════════════════════════════════════ */
const IQ_KEY='clubos_my_inquiries';
function myInquiries(){
  try{const a=JSON.parse(localStorage.getItem(IQ_KEY)||'[]');return Array.isArray(a)?a:[]}catch(e){return []}
}
function myInquirySave(kind,id,token,title){
  const all=myInquiries().filter(x=>!(x.kind===kind&&Number(x.id)===Number(id)));
  all.unshift({kind:String(kind),id:Number(id),token:String(token||''),
               title:String(title||'我的咨询').slice(0,60),ts:Date.now()});
  try{localStorage.setItem(IQ_KEY,JSON.stringify(all.slice(0,50)))}catch(e){}
  try{myInquiryPoll()}catch(_e){}
}
let _iqCur=null,_iqTimer=null;
function myInquiryClose(){
  if(_iqTimer){clearInterval(_iqTimer);_iqTimer=null;}
  _iqCur=null;
  const el=document.getElementById('wInquirySheet');if(el)el.remove();
  document.documentElement.classList.remove('w-sheet-open');
  /* 若「我的咨询」子页还开着，关抽屉后重绘一次：未读红点与最新一条立刻更新。 */
  try{if(window.__meRenderInquiries)window.__meRenderInquiries();}catch(_e){}
  try{myInquiryPoll()}catch(_e){}
}
function myInquiryBubble(m){
  const mine=m.sender==='customer';
  const who=mine?'我':(m.sender==='leader'?'领队':'俱乐部');
  return `<div class="w-iq__msg ${mine?'is-me':'is-them'}">`
    +(mine?'':`<span class="w-iq__who">${esc(who)}</span>`)
    +`<div class="w-iq__bubble">${esc(m.body||'')}</div>`
    +`<span class="w-iq__time">${esc(String(m.createdAt||'').replace('T',' ').slice(0,16))}</span></div>`;
}
function myInquiryPaint(d){
  const list=document.getElementById('wIqList');if(!list)return;
  const msgs=d.messages||[];
  list.innerHTML=msgs.length?msgs.map(myInquiryBubble).join('')
    :'<div class="w-iq__none">还没有消息</div>';
  list.scrollTop=list.scrollHeight;
  const sub=document.getElementById('wIqSub');
  if(sub)sub.textContent=[d.activityTitle||d.leaderName||'我的咨询',
    d.replyCount?`已回复 ${d.replyCount} 条`:'等待回复'].filter(Boolean).join(' · ');
}
async function myInquiryRefresh(silent){
  const q=_iqCur;if(!q)return;
  try{
    const d=await api(`/api/public/inquiries/${q.kind}/${q.id}?token=${encodeURIComponent(q.token)}`,{cache:'no-store'});
    if(!_iqCur||_iqCur.id!==q.id)return;
    myInquiryPaint(d);
  }catch(e){if(!silent)showAlert({title:'对话打不开',message:e.message})}
}
async function myInquiryOpen(kind,id,token){
  if(!id||!token)return;
  myInquiryClose();
  _iqCur={kind:String(kind),id:Number(id),token:String(token)};
  /* 点开就先当已读：角标/提醒立刻消失，不等任何一个网络请求回来。 */
  iqMarkReadLocal(kind,id);
  const el=document.createElement('div');
  el.id='wInquirySheet';el.className='w-sheet w-iq';
  el.innerHTML=`<div class="w-sheet__mask" data-close></div>`
    +`<div class="w-sheet__panel w-iq__panel" role="dialog" aria-modal="true" aria-label="咨询对话">`
    +`<button type="button" class="w-sheet__x" data-close aria-label="关闭">×</button>`
    +`<div class="w-iq__hd"><b>咨询对话</b><span id="wIqSub">正在加载…</span></div>`
    +`<div class="w-iq__list" id="wIqList"><div class="w-iq__none">正在加载对话…</div></div>`
    +`<div class="w-iq__bar"><textarea id="wIqInput" rows="1" maxlength="500" placeholder="继续追问…"></textarea>`
    +`<button type="button" class="w-iq__send" id="wIqSend" onclick="myInquirySend()">发送</button></div>`
    +`<div class="w-iq__tip">领队或俱乐部工作人员会在这里回复你，也可以直接打你留的电话。</div>`
    +`</div>`;
  document.body.appendChild(el);
  document.documentElement.classList.add('w-sheet-open');
  el.addEventListener('click',e=>{const t=e.target.closest('[data-close]');if(t&&el.contains(t))myInquiryClose();});
  const ta=el.querySelector('#wIqInput');
  if(ta)ta.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();myInquirySend();}});
  const _q=_iqCur;
  await myInquiryRefresh();
  /* GET thread 已把后端未读清零：此前排队/在途的轮询结果一律作废，
     否则稍早那次读到「未读=1」的旧响应会把角标短暂点回来。 */
  _iqPollSeq++;
  if(_q)iqMarkReadLocal(_q.kind,_q.id);
  try{myInquiryPoll()}catch(_e){}
  _iqTimer=setInterval(()=>myInquiryRefresh(true),20000);
}
async function myInquirySend(){
  const q=_iqCur;if(!q)return;
  const ta=document.getElementById('wIqInput'),btn=document.getElementById('wIqSend');
  const body=String(ta&&ta.value||'').trim();
  if(body.length<2){showAlert({title:'再写具体一点',message:'追问至少 2 个字。'});return;}
  if(btn)btn.disabled=true;
  try{
    const d=await api(`/api/public/inquiries/${q.kind}/${q.id}/messages?token=${encodeURIComponent(q.token)}`,
      {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:body})});
    if(ta)ta.value='';
    myInquiryPaint({messages:d.messages||[],replyCount:(d.messages||[]).filter(m=>m.sender!=='customer').length});
  }catch(e){showAlert({title:'没发出去',message:e.message})}
  finally{if(btn)btn.disabled=false;}
}
/* IIFE 里的 me.js 要通过 window 调这些函数；inline onclick 也要能找到。 */
window.myInquiries=myInquiries;
window.myInquirySave=myInquirySave;
window.myInquiryOpen=myInquiryOpen;
window.myInquiryClose=myInquiryClose;
window.myInquirySend=myInquirySend;
window.myInquiryRefresh=myInquiryRefresh;

/* ── 全局「有人回复了」提醒（2026-11-05 用户反馈：后台回复后 C 端毫无感知）──────
   旧链路只有点进「我的 → 我的咨询」才查状态，顾客停在首页永远看不到；顶栏「信息」
   铃铛又只统计出行通知，点进去也找不到咨询回复。这里补齐三件事：
   ① 页面加载即轮询（25s，切回前台补一次），用批量端点一次拿全部未读；
   ② 有未读时画一条悬浮提醒条，点一下直接打开那条对话（不用自己找入口）；
   ③ 同步点亮铃铛角标、底部「我的」红点、「我的咨询」入口数字。
   未读以服务端 unread_customer 为准，只有真正打开对话才清除；批量端点不清。 */
const IQ_ALERT_KEY='clubos_iq_alert_dismissed';
let _iqPollTimer=null,_iqPollSeq=0,_iqLastUnread=-1;
window.__iqUnreadCount=0;
window.__iqUnreadMap={};

function iqSignature(list){
  return list.map(x=>`${x.kind}:${x.id}:${x.lastAt||''}`).join('|');
}
function iqDismissed(){
  try{return sessionStorage.getItem(IQ_ALERT_KEY)||''}catch(e){return ''}
}
function iqPaintBadges(unread){
  window.__iqUnreadCount=unread.length;
  const map={}; unread.forEach(x=>{map[String(x.kind)+':'+Number(x.id)]=x});
  window.__iqUnreadMap=map;
  const badge=document.getElementById('meIqBadge');
  if(badge){ badge.hidden=!unread.length; badge.textContent=unread.length>99?'99+':String(unread.length); }
  /* me.js 的 paintNoticeHint 把铃铛与「我的」tab 角标一起合并算 */
  try{if(window.paintNoticeHint)window.paintNoticeHint()}catch(_e){}
  /* 「我的咨询」子页开着时，只在未读数变化才重绘，避免每 25s 抖一下 */
  if(unread.length!==_iqLastUnread){
    _iqLastUnread=unread.length;
    try{if(window.__meCurSub&&window.__meCurSub.k==='inquiries'&&window.__meRenderInquiries)
      window.__meRenderInquiries()}catch(_e){}
  }
}
function iqPaintAlert(unread){
  let box=document.getElementById('wIqAlert');
  const sig=iqSignature(unread);
  const show=unread.length>0 && sig && sig!==iqDismissed()
    && !document.getElementById('wInquirySheet') && !document.getElementById('wNoticeSheet');
  if(!show){ if(box)box.remove(); return; }
  const top=unread.slice().sort((a,b)=>String(b.lastAt||'').localeCompare(String(a.lastAt||'')))[0]||unread[0];
  const who=top.lastSender==='leader'?(top.leaderName?('领队 '+top.leaderName):'领队'):'俱乐部';
  const title=unread.length>1?`有 ${unread.length} 条新回复`:`${who} 回复了你`;
  const sub=String(top.lastBody||'点击查看完整对话').slice(0,46);
  const mine=myInquiries().find(x=>x.kind===top.kind&&Number(x.id)===Number(top.id));
  window.__iqAlertTarget=mine?{kind:mine.kind,id:mine.id,token:mine.token}:null;
  window.__iqAlertSig=sig;
  if(!box){
    box=document.createElement('div'); box.id='wIqAlert'; box.className='w-iq-alert';
    box.innerHTML=`<button type="button" class="w-iq-alert__main" id="wIqAlertMain"></button>`
      +`<button type="button" class="w-iq-alert__x" aria-label="关闭提醒">×</button>`;
    document.body.appendChild(box);
    box.querySelector('#wIqAlertMain').addEventListener('click',()=>{
      const t=window.__iqAlertTarget; box.remove();
      if(t&&window.myInquiryOpen)window.myInquiryOpen(t.kind,t.id,t.token);
    });
    box.querySelector('.w-iq-alert__x').addEventListener('click',()=>{
      try{sessionStorage.setItem(IQ_ALERT_KEY,window.__iqAlertSig||'')}catch(_e){}
      box.remove();
    });
  }
  box.querySelector('#wIqAlertMain').innerHTML=
    `<span class="w-iq-alert__ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.2 5.8h13.6v10.4H9.4L5.2 19z"/><path d="M8.8 9.6h6.4M8.8 12.6h4"/></svg><i></i></span>`
    +`<span class="w-iq-alert__tx"><b>${esc(title)}</b><em>${esc(sub)}</em></span>`
    +`<span class="w-iq-alert__go">查看 ›</span>`;
}
/* 点开对话的瞬间先本地清掉角标：不等网络，顾客立刻看到「已读」。
   随后串行轮询会拿后端真值再校准一次（后端 GET thread 已清 unread_customer）。 */
function iqMarkReadLocal(kind,id){
  const key=String(kind)+':'+Number(id);
  const map=Object.assign({},window.__iqUnreadMap||{});
  if(!map[key])return;
  delete map[key];
  const rest=Object.keys(map).map(k=>map[k]);
  iqPaintBadges(rest);
  iqPaintAlert(rest);
}
/* 串行队列：关抽屉 / 开抽屉 / 切前台会连发几次轮询，严格按发出顺序执行，
   保证「点开对话后那次」最后落地，旧响应不会把已读状态盖回未读。 */
let _iqPollChain=Promise.resolve();
function myInquiryPoll(){
  const seq=++_iqPollSeq;
  _iqPollChain=_iqPollChain.then(()=>_iqPollDo(seq)).catch(()=>{});
  return _iqPollChain;
}
async function _iqPollDo(seq){
  const list=myInquiries();
  if(!list.length){ if(seq===_iqPollSeq){iqPaintBadges([]);iqPaintAlert([]);} return; }
  try{
    const d=await api('/api/public/inquiries/unread',{method:'POST',
      headers:{'Content-Type':'application/json'},cache:'no-store',
      body:JSON.stringify({items:list.map(x=>({kind:x.kind,id:x.id,token:x.token}))})});
    /* 关抽屉 / 开抽屉 / 切前台会连发几次：只认最后一次响应，
       否则「点开对话已清未读」会被稍早那次旧响应重新点亮成未读。 */
    if(seq!==_iqPollSeq)return;
    const unread=(d&&Array.isArray(d.items))?d.items.filter(x=>x.unread):[];
    iqPaintBadges(unread);
    iqPaintAlert(unread);
  }catch(_e){/* 网络抖动不打扰顾客，下一轮再试 */}
}
window.myInquiryPoll=myInquiryPoll;
/* 页面级启动：脚本在 body 末尾，DOM 已就绪；隐藏时跳过，切回前台立刻补一次。 */
(function iqBoot(){
  const kick=()=>{ if(!document.hidden)myInquiryPoll(); };
  kick();
  _iqPollTimer=setInterval(kick,25000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)kick()});
  window.addEventListener('focus',kick);
})();

function leaderRaterKey(){
  let k='';
  try{k=localStorage.getItem('clubos_rater_key')||''}catch(_e){}
  if(!k){
    k='g'+Date.now().toString(36)+Math.random().toString(36).slice(2,10);
    try{localStorage.setItem('clubos_rater_key',k)}catch(_e){}
  }
  return k;
}
async function leaderRate(){
  const d=_leadCur;if(!d)return;
  const ov=uxDialog({title:`给 ${d.name||'领队'} 评分`,
    desc:'评分会显示在领队卡上，帮后面的山友做判断。一人一条，再评会覆盖。',
    body:`<div class="w-rate" id="wRateBox">${[1,2,3,4,5].map(i=>`<button type="button" data-star="${i}" aria-label="${i} 星">★</button>`).join('')}</div>`
      +`<div class="w-rate__hint" id="wRateHint">点星星打分（1-5 星）</div>`
      +`<div class="ux-field" style="margin-top:16px"><label for="wRateWho">怎么称呼你（可选）</label>`
      +`<input id="wRateWho" maxlength="20" value="${esc(PAYER_NAME||'')}" placeholder="显示为「小野」"></div>`
      +`<div class="ux-field"><label for="wRateText">一句话评价（可选）</label>`
      +`<textarea id="wRateText" maxlength="200" placeholder="例：节奏带得很稳，全程照顾到最慢的那位"></textarea></div>`,
    foot:`<button class="btn ghost" type="button" data-cancel>取消</button>`
      +`<button class="btn" type="button" data-submit>提交评分</button>`});
  let star=0;
  const box=ov.querySelector('#wRateBox'),hint=ov.querySelector('#wRateHint');
  const hintText=['','不太满意','一般','还不错','很满意','非常推荐'];
  box.addEventListener('click',e=>{
    const b=e.target.closest('[data-star]');if(!b)return;
    star=Number(b.dataset.star);
    box.querySelectorAll('[data-star]').forEach(x=>x.classList.toggle('is-on',Number(x.dataset.star)<=star));
    hint.textContent=`${star} 星 · ${hintText[star]}`;
  });
  ov.querySelector('[data-cancel]').onclick=()=>ov.uxClose();
  ov.querySelector('[data-submit]').onclick=async()=>{
    if(!star){hint.textContent='先点星星选个分数';hint.classList.add('is-warn');return}
    const btn=ov.querySelector('[data-submit]');
    btn.disabled=true;btn.textContent='提交中…';
    try{
      const r=await api(`/api/public/leaders/${Number(d.leaderId)}/reviews`,{method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({rating:star,comment:String(ov.querySelector('#wRateText').value||'').trim(),
          author:String(ov.querySelector('#wRateWho').value||'').trim(),raterKey:leaderRaterKey(),
          activityId:currentAct?currentAct.id:null})});
      ov.uxClose();
      /* 只更新这一张卡的那几个数字，不整页重绘 —— 重绘会把顾客填到一半的报名表单抹掉。 */
      d.ratingAvg=r.ratingAvg;d.ratingCount=r.ratingCount;
      const fresh=await api(`/api/public/leaders/${Number(d.leaderId)}`,{cache:'no-store'});
      _leadCur=fresh;renderLeaderSheet(fresh);
      if(currentAct&&Array.isArray(currentAct.leaders)){
        const p=currentAct.leaders.find(x=>Number(x.leaderId)===Number(d.leaderId));
        if(p){p.ratingAvg=r.ratingAvg;p.ratingCount=r.ratingCount;
          const card=document.querySelector(`.w-lc[data-lid="${Number(d.leaderId)}"]`);
          if(card){const tmp=document.createElement('div');tmp.innerHTML=leaderCard(p);
            const nc=tmp.firstElementChild;if(nc)card.replaceWith(nc)}}
      }
      /* 领队团队专区（#wLeadersGrid）里同一张卡也要同步分数，否则评分完回到专区看到的是旧数字。 */
      if(LEADERS_ALL.length){
        const q=LEADERS_ALL.find(x=>Number(x.leaderId)===Number(d.leaderId));
        if(q){q.ratingAvg=r.ratingAvg;q.ratingCount=r.ratingCount;renderLeaderGrid();}
      }
      toast(r.updated?'评价已更新':'谢谢你的评价');
    }catch(e){
      btn.disabled=false;btn.textContent='提交评分';
      showAlert({title:'评分没提交成功',message:e.message});
    }
  };
}

/* ===== 活动详情固定版块（2026-10-08）：把政策数据渲染成面向顾客的版块 =====
   这些版块的数据来自接口下发的 pointsPolicy / refundPolicy / participantPolicy，
   此前只在 booking 卡里露出半个（退款简述、积分开关），报名人规则根本没有成块。
   现在按用户要求的 11 版块顺序，把它们各自独立成块；注意事项 / 免责声明用标准文案。 */
function pointsPolicyHtml(a){
  const p=a.pointsPolicy||{};const e=p.effective||{};
  if(!p.enabled&&!e.acceptClubPoints&&!e.earnClubPoints)
    return `<section class="w-block"><div class="w-block__head"><div><b>活动积分规则</b></div></div><div class="w-block__hint">本活动不参与积分体系；报名不产生活动积分，也不可使用积分抵扣。</div></section>`;
  const lines=[];
  lines.push(e.earnClubPoints?'报名并完成后，本次现金实付将按俱乐部规则累计活动积分。':'本活动报名不累计活动积分。');
  if(e.acceptClubPoints)lines.push('报名时可使用活动积分抵扣现金，单笔最多抵扣活动金额的'+Number(p.clubPointsMaxDiscountPercent||100)+'%。');
  else lines.push('本活动不可使用活动积分抵扣现金。');
  /* 2026-12-02：装备积分只用于装备商城，活动详情不再介绍装备积分抵用。 */
  lines.push(e.memberDiscountEnabled===false?'本活动不参与会员等级优惠。':'本活动参与会员等级优惠。');
  lines.push(e.acceptVoucher===false?'本活动不接受优惠券。':'本活动可使用优惠券。');
  return `<section class="w-block"><div class="w-block__head"><div><b>活动积分规则</b></div></div><div class="w-policy">${lines.map(t=>`<p>${esc(t)}</p>`).join('')}</div></section>`;
}
function refundPolicyHtml(a){
  const p=a.refundPolicy||{};
  if(!p.enabled)return `<section class="w-block"><div class="w-block__head"><div><b>活动退款规则</b></div></div><div class="w-block__hint">本活动不支持用户自主申请退款；如遇特殊情况，请联系俱乐部协商处理。</div></section>`;
  const rules=(p.rules||[]).map(r=>`<li>${esc(r.label||('出发前'+Number(r.minHoursBefore||0)+'小时以上'))}：现金退款 ${Number(r.cashRefundPercent||0)}%</li>`).join('');
  const after=(p.afterStartCashRefundPercent!=null&&p.afterStartCashRefundPercent!=='')?`<li>活动开始后：现金退款 ${Number(p.afterStartCashRefundPercent)}%</li>`:'';
  const note=p.note?`<p class="w-block__hint" style="margin-top:8px">${esc(p.note)}</p>`:'';
  return `<section class="w-block"><div class="w-block__head"><div><b>活动退款规则</b><div class="w-block__hint">退款比例按上表对应时段计算；积分与福利券按规则恢复。</div></div></div><ul class="w-policy__list">${rules}${after}</ul>${note}</section>`;
}
function participantPolicyHtml(a){
  const p=a.participantPolicy||{};const max=Number(p.maxParticipantsPerOrder||8);
  const li=[`单笔最多报名 ${max} 人；每位参加人占 1 个名额。`];
  /* 证件必填是产品硬规则（2026-10-09 用户要求），不随俱乐部的「可后补」开关变化：
     允许后补的只是紧急联系人这类资料，证件在付款前就必须交齐。 */
  li.push(p.allowIncompleteAtCheckout===false
    ?'本活动要求支付前完成全部报名资料（姓名、手机号、证件、紧急联系人）。'
    :'证件类型与证件号码为必填，付款前必须填写；紧急联系人等资料可在「我的订单」后补。');
  if(p.insuranceRequired)li.push('本活动需要保险资料，报名后请在订单中心维护投保信息。');
  if(p.allowParticipantReplacement)li.push(`出发前至少 ${Number(p.replacementCutoffHours||0)} 小时，允许自助转让名额给其他人。`);
  return `<section class="w-block"><div class="w-block__head"><div><b>报名人规则</b><div class="w-block__hint">付款人与实际参加人可以不同；多人报名按参加人数占名额与计价。</div></div></div><ul class="w-policy__list">${li.map(t=>`<li>${esc(t)}</li>`).join('')}</ul></section>`;
}
function noticesHtml(a){
  return `<section class="w-block"><div class="w-block__head"><div><b>注意事项</b></div></div><div class="w-policy">
    <p>① 报名前请确认自身身体状况适合本次户外活动；如有心脑血管疾病、高血压、糖尿病、哮喘、癫痫、孕期等不宜剧烈运动的情形，请勿报名，隐瞒健康状况参加所产生的一切后果由参加人自行承担。</p>
    <p>② 活动期间请听从领队安排，不擅自离队、不进入未开放区域；因个人原因脱离队伍或违反安全指引造成的伤害、迷路、延误等，组织方不承担责任。</p>
    <p>③ 如遇恶劣天气、地质灾害、政府管制或人数不足等不可抗力导致活动取消或改期，组织方将提前通知并协商退款或改期，不承担由此产生的额外交通、住宿等间接损失。</p>
    <p>④ 户外环境存在固有风险（滑坠、落石、失温、野生动物等），请依清单准备装备，并自行确认或购买保险；组织方已尽合理提示与保障义务。</p>
    <p>⑤ 请保持通讯畅通，出发前留意订单内的集合时间、地点与联络方式；迟到错过集合视为自动放弃，费用不退。</p>
    <p>⑥ 保护自然环境，不乱扔垃圾、不破坏植被，请配合无痕山林（Leave No Trace）原则。</p>
  </div></section>`;
}
function disclaimerHtml(a){
  return `<section class="w-block"><div class="w-block__head"><div><b>免责声明</b></div></div><div class="w-policy">
    <p>① 户外徒步、登山、露营等活动本身具有固有风险，参加人充分知悉并自愿承担由此可能产生的身体伤害、财产损失等风险。</p>
    <p>② 组织方已按行业标准配备领队与基础保障，但不构成本活动零风险的承诺；因不可抗力、第三方原因或参加人自身原因导致的损害，组织方依法依约承担相应责任，超出部分由参加人自行承担。</p>
    <p>③ 参加人应确保所填报名信息（含紧急联系人）真实有效并对其准确性负责；因信息错误导致的联络失败或救援延误，组织方不承担责任。</p>
    <p>④ 报名参加即视为同意上述注意事项与免责声明全部条款，并授权组织方在活动必要范围内使用活动期间拍摄的影像资料用于活动记录与宣传。</p>
    <p>⑤ 本声明未尽事宜，依据《中华人民共和国民法典》及相关法律法规处理；发生争议协商不成的，提交活动组织方所在地有管辖权的人民法院诉讼解决。</p>
  </div></section>`;
}
/* ══ 出行指引 & 俱乐部通知（2026-10-29 用户反馈「后台通知 C 端没提示 / 执行信息看不到」）══
   数据来自 public_activity 按团期下发的 occurrence.execution = {meeting,emergencyPhone,notices,groups}，
   与订单中心「出行指引」(_public_trip_info) 同源。两条纪律：
   1. 后端只下发 status='sent' 的通知；草稿、领队手机号、内部领队备注根本到不了前端，
      所以这里不需要（也不应该）再做一次过滤 —— 拿不到就是拿不到；
   2. 出行指引按「当前选中团期」渲染，换团期时**局部重绘**，不整页刷新
      （整页重渲染会抹掉顾客填了一半的参加人证件表单）。 */
function noticeBannerHtml(a){
  const items=[];
  ((a&&a.occurrences)||[]).forEach(o=>{
    const label=String(o.label||o.start_at||'').trim();
    ((o.execution&&o.execution.notices)||[]).forEach(n=>{
      items.push({label:label,title:String(n.title||'出行通知'),content:String(n.content||''),sentAt:n.sentAt});
    });
  });
  if(!items.length)return '';
  /* 一条通知标出它属于哪个团期：同一活动多个团期时，顾客才知道哪条跟自己有关。 */
  const lis=items.map(n=>`<div class="w-nbar__item">
      <div class="w-nbar__itop"><b>${esc(n.title)}</b>${n.label?`<span class="w-nbar__occ">${esc(n.label)}</span>`:''}${n.sentAt?`<i>${esc(String(n.sentAt).slice(5,16))}</i>`:''}</div>
      ${n.content?`<p>${esc(n.content)}</p>`:''}
    </div>`).join('');
  return `<div class="w-nbar"><div class="w-nbar__hd"><span class="w-nbar__ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 16V10a8 8 0 0 1 16 0v6l2 2H2z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg></span><b>俱乐部通知</b><span class="w-nbar__cnt">${items.length} 条</span></div><div class="w-nbar__list">${lis}</div></div>`;
}
function tripGuideHtml(a){
  const occs=(a&&a.occurrences)||[];
  /* 跟随当前选中团期（currentOcc），与报名卡选的是同一个；没选中时退回第一个还有余位的。 */
  const o=currentOcc||occs.find(x=>Number(x.remaining||0)>0)||occs[0];
  const ex=(o&&o.execution)||{};
  const mt=ex.meeting||{};
  const groups=ex.groups||[];
  const rows=[];
  if(mt.time)rows.push(`<div class="w-trip__row"><span>集合时间</span><b>${esc(mt.time)}</b></div>`);
  if(mt.location)rows.push(`<div class="w-trip__row"><span>集合地点</span><b>${esc(mt.location)}</b></div>`);
  if(ex.emergencyPhone)rows.push(`<div class="w-trip__row"><span>应急电话</span><b><a href="tel:${esc(String(ex.emergencyPhone).replace(/[^0-9+]/g,''))}">${esc(ex.emergencyPhone)}</a></b></div>`);
  /* 车辆 / 分组：后台「车辆·分组」填了什么就印什么。分组内部备注（execution note）不下发，
     所以这里只有车名、座位数、带队人 —— 都是顾客需要知道自己坐哪台的信息。 */
  const chip=g=>`<span class="w-trip__chip">${esc(g.name||'分组')}${g.capacity?` · ${Number(g.capacity)} 座`:''}${g.leaderName?` · ${esc(g.leaderName)}`:''}</span>`;
  const veh=groups.filter(g=>g.groupType==='vehicle');
  const oth=groups.filter(g=>g.groupType!=='vehicle');
  const grid=groups.length?`<div class="w-trip__groups">`
    +(veh.length?`<div class="w-trip__glabel">车辆</div><div class="w-trip__chips">${veh.map(chip).join('')}</div>`:'')
    +(oth.length?`<div class="w-trip__glabel">分组</div><div class="w-trip__chips">${oth.map(chip).join('')}</div>`:'')
    +`</div>`:'';
  /* 俱乐部没填执行数据时整块不出现 —— 空壳卡片只会让顾客以为页面缺了东西。
     但保留一个 id 占位（display:none），换团期时才能就地替换回来。 */
  if(!rows.length&&!grid)return '<section class="w-block w-trip" id="wTripGuide" style="display:none"></section>';
  const occLabel=o?String(o.label||o.start_at||'').trim():'';
  const hint=(occLabel?esc(occLabel)+' · ':'')+'具体集合与联络以出发前的俱乐部通知为准。';
  return `<section class="w-block w-trip" id="wTripGuide"><div class="w-block__head"><div><b>出行指引</b><div class="w-block__hint">${hint}</div></div></div><div class="w-trip__list">${rows.join('')}</div>${grid}</section>`;
}
function refreshTripGuide(){
  const cur=document.getElementById('wTripGuide');
  if(!cur||!currentAct)return;
  const tmp=document.createElement('div');tmp.innerHTML=tripGuideHtml(currentAct);
  const next=tmp.firstElementChild;
  if(next)cur.replaceWith(next);
}

/* 报名卡底部那行提示文案：初始渲染（bookingHtml）与改人数（setParticipantCount）
   各写了一份，措辞早就对不上了。收拢成一处，改文案只改这里。 */
function paxFootText(pp,maxPax,cur){
  const head=pp?.allowIncompleteAtCheckout===false
    ?'本活动要求支付前完成全部报名资料。'
    :'证件类型与证件号码为必填 · 紧急联系人等可在「我的订单」后补。';
  return `${head}${pp?.insuranceRequired?' · 本活动需要保险资料。':''}${cur>=maxPax?` · 单笔最多 ${maxPax} 人`:''}`;
}
function bookingHtml(a){
  const p=a.pointsPolicy||{}; const e=p.effective||{};
  /* 抵扣不该是顾客的算术题：额度由系统算好（后端 maxRedeemable），顾客只勾一下「用 / 不用」。
     早前这里是两个空的 number 输入框，等于把「我该抵多少」甩给顾客；更糟的是顾客乱填也看不出
     错在哪。数值一律来自同一套封顶规则，前端不自己算百分比 —— 否则会出现「页面说能抵 30、
     结账只抵 0」这种对不上的账。 */
  /* 2026-12-02 用户规则：活动只能用俱乐部自己发行的活动积分抵扣，装备积分不再参与。
     顾客只看到一个开关：勾上 = 用系统算出的上限（最省），取消 = 不用。
     封顶全部来自后端 maxRedeemable，前端不自己算百分比。 */
  /* 2026-11-17 用户要求：报名卡里不再单列积分抵扣面板、也不再放「报名完成后累计积分」提示。
     积分开关只在下方订单摘要卡里出现一次。但 #clubUse/#gearUse/#pointsUseToggle/#pointsUseCap
     是报价与摘要开关共用的状态载体，仍由 pointPanel() 以隐藏形式注入，删掉会让开关失效。 */
  const pointArea=(p.enabled&&e.acceptClubPoints)?pointPanel():'';
  const benefitArea=`<div id="activityBenefitArea" style="margin-top:12px"></div>`;
  const pp=a.participantPolicy||{};
  const maxPax=Number(pp.maxParticipantsPerOrder||8);
  const cur=bookingParticipants.length;
  /* 人数改成 −／＋ 步进器：手机上的 number 输入框那两个 4px 的小箭头几乎点不中，
     而「几人」是报名时唯一必改的数字。 */
  const participantArea=`<div class="w-block"><div class="w-block__head">
      <div><b>参与人数</b></div>
      <div class="w-stepper" id="paxStep" role="group" aria-label="参与人数">
        <button type="button" data-step="-1" aria-label="减少一位参加人"${cur<=1?' disabled':''}>−</button>
        <output aria-live="polite">${cur}</output>
        <button type="button" data-step="1" aria-label="增加一位参加人"${cur>=maxPax?' disabled':''}>+</button>
      </div>
    </div>
    <div id="paxSummary" class="w-pax-summary"></div>
    <div class="w-block__foot">${paxFootText(pp,maxPax,cur)}</div>
    <input type="hidden" id="participantCount" value="${cur}"></div>`;
  return `<div class="booking-card" id="bookingCard"><div class="eyebrow">BOOK THIS TRIP</div><h2 style="margin:6px 0 2px">选择团期</h2><div class="bk-sub">先选套餐，再选出发日期；价格以所选团期为准。</div><div id="pkgArea">${pkgAreaHtml(a)}</div>${occSecHtml(a)}<div class="occ-list" id="occList" role="radiogroup" aria-label="选择团期">${occListHtml(a)}</div><div id="occHint">${currentBookingOccurrences(a).length>2?'<div class="occ-hint">← 左右滑动查看全部团期 →</div>':''}</div>${participantArea}${benefitArea}${pointArea}<button type="button" class="bk-ask-btn" onclick="routeAsk()">💬 有疑问？先咨询这条线路 <span>›</span></button><div class="quote-box" id="quoteBox"><div class="sub" style="color:#b8c8c2">正在计算…</div></div><button class="w-submit" type="button" onclick="signupNow()"${currentOcc?'':' disabled'}><span>${currentOcc?'立即报名':'暂无可报名团期'}</span><b id="payHint">—</b></button></div>`
}
/* 团期卡：横向滑动的竖版卡片。竖排长列表在团期一多时把报名页拉得很长，
   而且「哪天 / 多少钱」要上下扫着比；卡片固定宽、一次并排露出两张左右，
   日期、类型、名额、价格各占一行，左右滑动 + scroll-snap 吸附即可比较。
   满员的团期**不可选**（而不是可选然后被后端拒），并且明确标出「已满」。 */
/* 团期是否已经出发：与后端 occurrence_expired 同一口径（只写了日期没写时刻的按当天 23:59:59 算，
   即当天仍可报名）。前端不判的话，顾客能选中一个已经出发的团期并一路填完资料走到付款，
   付完才被后端拒 —— 那笔钱就算拦下来了，体验也已经坏掉了。 */
function occExpired(o){
  const s=String((o&&o.start_at)||'').trim(); if(!s)return false;
  const t=s.replace('T',' ');
  const m=t.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ ](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  let d;
  if(m)d=new Date(+m[1],+m[2]-1,+m[3],m[4]?+m[4]:23,m[5]?+m[5]:59,m[6]?+m[6]:59);
  else d=new Date(t);
  return !!d&&!isNaN(d.getTime())&&d.getTime()<Date.now();
}
/* 2026-11-27 自定义套餐：先选套餐，再选这个套餐的团期。
   没有套餐的活动（含全部老活动）走原来的 occurrences，函数返回空/全量，体验零变化。 */
function currentBookingOccurrences(a){
  a=a||currentAct;if(!a)return [];
  const pkgs=(a.packages||[]).filter(p=>(p.occurrences||[]).length);
  if(!pkgs.length)return a.occurrences||[];
  const p=pkgs.find(x=>Number(x.id)===Number(currentPkg))||pkgs[0];
  return (p&&p.occurrences)||[];
}
/* 2026-12-02 对标竞品重设计：套餐改整行选择条（左勾选 + 名称/说明 + 右侧起价），
   并在套餐区 / 团期区各加分区标题；两区之间由 .bk-sec--occ 的 22px 上边距拉开
   （用户明确要求加大间距）。 */
function pkgAreaHtml(a){
  a=a||currentAct;
  const pkgs=(a.packages||[]).filter(p=>(p.occurrences||[]).length);
  if(!pkgs.length)return '';
  const rows=pkgs.map(p=>{
    const on=Number(currentPkg)===Number(p.id)||(!currentPkg&&p.isDefault);
    const price=Math.min(...(p.occurrences||[]).map(o=>Number(o.price||0)).filter(v=>v>0));
    const note=String(p.note||'').trim();
    const noteHtml=note?'<em class="w-pkg__note">'+esc(note)+'</em>':'';
    return `<button type="button" class="w-pkg${on?' active':''}" data-pkg="${p.id}" role="radio" aria-checked="${on?'true':'false'}" onclick="selectPackage(${p.id},this)"><span class="w-pkg__check" aria-hidden="true">✓</span><span class="w-pkg__main"><b>${esc(p.name||'套餐')}</b>${noteHtml}</span><span class="w-pkg__price">${isFinite(price)&&price>0?'¥'+price.toLocaleString('zh-CN')+' 起':'价格待定'}</span></button>`;
  }).join('');
  return `<div class="bk-sec"><span class="bk-sec__t">第一步 · 选择套餐</span><span class="bk-sec__n">${pkgs.length} 个可选</span></div><div class="w-pkgs" role="radiogroup" aria-label="选择活动套餐">${rows}</div>`;
}
/* 团期区分区标题：切套餐后团期数量会变，所以单独放一个可刷新的容器。 */
function occSecHtml(a){
  a=a||currentAct;
  const hasPkgs=!!((a.packages||[]).filter(p=>(p.occurrences||[]).length).length);
  const n=currentBookingOccurrences(a).length;
  return `<div class="bk-sec bk-sec--occ" id="occSec"><span class="bk-sec__t">${hasPkgs?'第二步 · 选择团期':'选择团期'}</span><span class="bk-sec__n">${n} 期</span></div>`;
}
function occListHtml(a){
  const list=currentBookingOccurrences(a);
  return list.map((o,i)=>occCard(o,i)).join('')||'<div class="notice warn">这个套餐暂无可报名团期</div>';
}
window.selectPackage=function(id,el){
  currentPkg=Number(id)||0;
  const oc=currentBookingOccurrences().find(x=>Number(x.remaining||0)>0&&!occExpired(x));
  currentOcc=oc||null;
  const pa=document.getElementById('pkgArea'),ol=document.getElementById('occList');
  if(pa)pa.innerHTML=pkgAreaHtml();
  if(ol)ol.innerHTML=occListHtml();
  const occSec=document.getElementById('occSec');
  if(occSec)occSec.outerHTML=occSecHtml();
  const hint=document.getElementById('occHint');
  if(hint)hint.innerHTML=currentBookingOccurrences().length>2?'<div class="occ-hint">← 左右滑动查看全部团期 →</div>':'';
  const btn=document.querySelector('#bookingCard .w-submit');
  if(btn){btn.disabled=!currentOcc;const t=btn.querySelector('span');if(t)t.textContent=currentOcc?'立即报名':'暂无可报名团期';}
  if(el&&el.scrollIntoView)try{el.scrollIntoView({behavior:'smooth',block:'nearest',inline:'center'})}catch(e){}
  refreshQuote();
};
function occCard(o,i){
  const full=Number(o.remaining||0)<=0;
  const gone=occExpired(o);
  const blocked=full||gone;
  const on=currentOcc&&Number(currentOcc.id)===Number(o.id);
  // label 常是「10月24日 · 标准团」的写法：拆成日期 + 团型徽标两段；
  // 拆不开就整段当日期，不硬造结构。
  const raw=String(o.label||o.start_at||'待定');
  const parts=raw.split('·').map(s=>s.trim()).filter(Boolean);
  const day=parts[0]||raw, kind=parts.slice(1).join(' · ');
  const cap=Math.max(1,Number(o.capacity||0)), left=Math.max(0,Number(o.remaining||0));
  const seatText=gone?'已出发':(full?'名额已满':`余 ${left} / ${cap} 位`);
  /* 2026-12-02 对标竞品排期卡：类型标签置顶、日期醒目、余位一行、
     价格与右下角勾选同行；去掉进度条（数字本身已足够判断）。 */
  return `<div class="occ${on?' active':''}${blocked?' is-full':''}" data-occ="${o.id}"${blocked?'':' onclick="selectOcc('+o.id+',this)"'} tabindex="${blocked?'-1':'0'}" role="radio" aria-checked="${on?'true':'false'}" aria-disabled="${blocked?'true':'false'}" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();if(!${blocked})this.click()}">
    ${kind?`<span class="occ__kind">${esc(kind)}</span>`:''}
    <strong class="occ__day">${esc(day)}</strong>
    <span class="occ__seats-t${blocked?' is-off':''}">${esc(seatText)}</span>
    <span class="occ__foot"><span class="occ__price">${priceHtml(o.price,{unit:' / 人'})}</span><span class="occ__check" aria-hidden="true">✓</span></span>
  </div>`;
}
function refundPolicyBrief(p){
  if(!p)return '';
  if(!p.enabled)return '<div class="notice warn" style="margin-top:10px"><strong>退款规则</strong><div class="sub">本活动不支持用户自主退款；如遇特殊情况请联系俱乐部。</div></div>';
  const rules=(p.rules||[]).map(r=>`${r.label||`出发前${r.minHoursBefore}小时`}：现金退 ${Number(r.cashRefundPercent)}%`).join(' · ');
  return `<div class="notice" style="margin-top:10px"><strong>退款规则</strong><div class="sub">${esc(rules||'以订单申请时系统计算为准')}${p.afterStartCashRefundPercent?` · 活动开始后退 ${Number(p.afterStartCashRefundPercent)}%`:' · 活动开始后不退'}</div></div>`
}
function setParticipantCount(v){
  const max=Number(currentAct?.participantPolicy?.maxParticipantsPerOrder||8),n=Math.max(1,Math.min(max,Number(v||1)));
  while(bookingParticipants.length<n)bookingParticipants.push({name:'',phone:'',relationToPayer:'同行人',idType:'身份证',idNumber:'',emergencyContactName:'',emergencyContactPhone:''});
  bookingParticipants=bookingParticipants.slice(0,n);
  if($('#participantCount'))$('#participantCount').value=n;
  /* 步进器的数字与两端的禁用态一并更新：只改隐藏 input 的话，加号到了上限还能点。 */
  const step=$('#paxStep');
  if(step){
    const out=step.querySelector('output');if(out)out.textContent=n;
    const minus=step.querySelector('[data-step="-1"]'),plus=step.querySelector('[data-step="1"]');
    if(minus)minus.disabled=n<=1;
    if(plus)plus.disabled=n>=max;
    const foot=document.querySelector('#bookingCard .w-block__foot');
    if(foot)foot.textContent=paxFootText(currentAct?.participantPolicy||{},max,n);
  }
  paintPaxSummary(); refreshQuote();
}
function removeParticipant(i){
  if(bookingParticipants.length<=1){toast('至少保留 1 位参与人');return}
  bookingParticipants.splice(i,1);
  setParticipantCount(bookingParticipants.length);
}
function participantField(i,key,val){bookingParticipants[i][key]=val;
  /* BUG-CUX-004 收尾：顾客改正字段后立刻撤掉红框 / 内联错误 / aria-invalid。
     否则填对了还挂着「无效」，读屏持续播报，要等下一次点提交才清。 */
  if(typeof paxClearError==='function')paxClearError(i,key);
}
/* 参加人资料：每位参加人一张卡、字段各自带标签。
   早前是 6 个裸 input 挤在一条 .notice 里、只有 placeholder 没有标签 —— 填到第 6 个框
   就记不清这行到底是「证件号码」还是「紧急联系人电话」。
   证件两项（2026-10-09 用户要求）为付款前必填：类型用 shared.js 的 ID_TYPES 选单
   （自由文本写不出「居民身份证 / 台胞证」这种能进保单的值），号码按类型校验格式。
   每个字段带 data-pax/data-key，校验失败时 paxShowError 能定位到具体输入框聚焦。 */
/* 报名人资料改成「点「立即报名」后在弹窗里填写」（2026-11-05 用户需求 #594）：
   详情页只显示人数摘要，不再把每位参加人的姓名/证件表单直接铺开；表单在
   payment-experience.js 的 signupNow → openParticipantDialog 里渲染进弹窗。
   这里只负责把「已选 N 位」的提示画到 #paxSummary（容器在 bookingHtml 里）。 */
function paintPaxSummary(){
  const el=document.getElementById('paxSummary');if(!el)return;
  const n=bookingParticipants.length;
  el.innerHTML='<div class="w-pax-summary__line">已选 <b>'+n+'</b> 位参与人</div>';
}
function renderParticipantForms(){
  const box=$('#paxForms');if(!box)return;
  /* 2026-12-09 UI 重做：去掉「身份信息 / 联系方式 / 紧急联系人」三层嵌套分组标题
     （分组小标题 + 字段标签两层文字叠在一起，又长又乱，"联系方式"组下还只有一个字段）。
     现在每位参与人一张干净卡片，必填/选填直接在字段标签上标注。
     data-key 全部不变，校验与定位逻辑零改动。 */
  box.innerHTML=bookingParticipants.map((p,i)=>`<div class="w-pax">
    <div class="w-pax__hd"><span class="w-pax__idx">${i+1}</span><b>参与人 ${i+1}</b>${i===0?'<span class="w-pax__tag">可与付款人相同</span>':''}
      ${bookingParticipants.length>1?`<button class="w-pax__del" type="button" data-del="${i}" aria-label="移除参与人 ${i+1}">移除</button>`:''}</div>
    <div class="w-pax__grid">
      ${paxField(i,'name','姓名',p.name,{req:1,ph:'与证件一致'})}
      ${paxField(i,'idType','证件类型',p.idType,{req:1,options:1})}
      ${paxField(i,'idNumber','证件号码',p.idNumber,{req:1,ph:idTypePlaceholder(p.idType)})}
      ${paxField(i,'phone','手机号',p.phone,{req:1,type:'tel',ph:'11 位手机号'})}
      ${paxField(i,'emergencyContactName','紧急联系人',p.emergencyContactName,{ph:'姓名或称呼',opt:1})}
      ${paxField(i,'emergencyContactPhone','联系人电话',p.emergencyContactPhone,{ph:'选填',opt:1})}
    </div></div>`).join('');
}
function paxField(i,key,label,val,o){
  o=o||{};
  const mark=o.req?'<i aria-hidden="true">*</i>':'';
  const hint=o.opt?'<em class="w-fld__opt">选填</em>':'';
  const ctl=o.options
    ?`<select data-empty="${val?'0':'1'}" onchange="participantIdType(${i},this.value)">${idTypeOptionsHtml(val)}</select>`
    :`<input type="${o.type||'text'}" value="${esc(val||'')}" placeholder="${o.ph||''}" autocomplete="off" oninput="participantField(${i},'${key}',this.value)">`;
  return `<label class="w-fld" data-pax="${i}" data-key="${key}"><span>${label}${mark}${hint}</span>${ctl}</label>`;
}
/* 证件类型变化：同步证件号码输入框的占位示例（按类型给格式提示），并清掉错误高亮。
   刻意不整卡重渲染 —— 重渲染会丢焦点，顾客正输到一半会被打断。 */
function participantIdType(i,v){
  bookingParticipants[i].idType=v;
  const sel=document.querySelector(`#paxForms [data-pax="${i}"][data-key="idType"] select`);
  if(sel)sel.dataset.empty=v?'0':'1';
  const inp=document.querySelector(`#paxForms [data-pax="${i}"][data-key="idNumber"] input`);
  if(inp){inp.placeholder=idTypePlaceholder(v);inp.classList.remove('is-bad');inp.removeAttribute('aria-invalid')}
  paxClearError(i,'idType');paxClearError(i,'idNumber');
}
/* 报名校验的反馈落在字段里，而不只是 toast：手机上 toast 一闪就没了，
   顾客不知道红的是哪个框。paxShowError 定位字段 → 红框 + 内联文案 + 聚焦。 */
function paxClearError(i,key){
  const fld=document.querySelector(`#paxForms [data-pax="${i}"][data-key="${key}"]`);if(!fld)return;
  fld.querySelector('.fld-err')?.remove();
  const bad=fld.querySelector('.is-bad');if(bad){bad.classList.remove('is-bad');bad.removeAttribute('aria-invalid')}
}
function paxShowError(i,key,msg){
  const fld=document.querySelector(`#paxForms [data-pax="${i}"][data-key="${key}"]`);if(!fld)return;
  const ctl=fld.querySelector('input,select');
  if(ctl){ctl.classList.add('is-bad');ctl.setAttribute('aria-invalid','true');if(ctl.focus)ctl.focus({preventScroll:false})}
  let err=fld.querySelector('.fld-err');
  if(!err){err=document.createElement('span');err.className='fld-err';err.setAttribute('role','alert');fld.append(err)}
  err.textContent=msg;
}
function paxClearAllErrors(){
  document.querySelectorAll('#paxForms .fld-err').forEach(e=>e.remove());
  document.querySelectorAll('#paxForms .is-bad').forEach(e=>{e.classList.remove('is-bad');e.removeAttribute('aria-invalid')});
}
async function loadActivityVouchers(){
  if(!currentAct||!$('#activityBenefitArea'))return;
  /* 已选券码以 vchSelected 为唯一状态源：refreshQuote→paintActivityBenefits 每次都会
     重写 #activityBenefitArea、销毁 #benefitUse 下拉，靠 DOM 存选中值必然丢失
     （2026-12-09 用户反馈「取消后再选就选不上」的根因）。进新活动时清零。 */
  vchSelected='';
  /* 2026-12-02 活动级券开关：关掉券的活动连「有几张可用」都不查，
     免得顾客看到入口却发现不能用；后端同时硬忽略券码。 */
  const pp=currentAct.pointsPolicy||{};
  if(pp.acceptVoucher===false||pp.effective?.acceptVoucher===false){activityVouchers=[];$('#activityBenefitArea').innerHTML='';return}
  try{activityVouchers=await api(`/api/public/clubs/${CLUB}/vouchers?user_id=${USER}&kind=activity`
    +_vchScopeQS({activityId:currentAct&&currentAct.id}))}catch(e){activityVouchers=[]}
  const box=$('#activityBenefitArea');
  if(!activityVouchers.length){box.innerHTML='';return}
  /* 福利券同样不写成本归属：顾客要判断的只是「用哪张更划算」。 */
  box.innerHTML=`<div class="point-pay"><div class="point-pay__hd"><b>福利券</b><span class="point-pay__tag">${activityVouchers.length} 张可用</span></div><select id="benefitUse" onchange="vchSelected=this.value;refreshQuote()"><option value="">本单不使用福利券</option>${activityVouchers.map(v=>{const lab=String(v.mode||'fixed')==='discount'?`${Number(v.discount_percent||0)/10} 折`:`抵 ${money(v.cash_value)}`;return `<option value="${esc(v.voucher_code)}">${esc(v.title)} · ${lab}</option>`}).join('')}</select></div>`;
  const bs=document.getElementById('benefitUse');if(bs&&vchSelected)bs.value=vchSelected
}
/* 当前生效的券码：隐藏下拉还在就读它（旧链路兼容），已被重绘销毁就用状态源 vchSelected。 */
function currentVoucherCode(){const s=document.getElementById('benefitUse');return (s&&s.value)?String(s.value):vchSelected}
function selectOcc(id,el){
  currentOcc=currentAct.occurrences.find(x=>x.id===id);
  if(!currentOcc||occExpired(currentOcc)){toast('该团期已出发，请选择其他团期');return}
  if(Number(currentOcc.remaining||0)<=0){toast('该团期已满，请选择其他团期');return}
  $$('.occ').forEach(x=>{x.classList.remove('active');x.setAttribute('aria-checked','false')});
  el.classList.add('active');el.setAttribute('aria-checked','true');
  refreshTripGuide();
  /* 横向卡片：点到的卡可能只露出一半，选中后把它滚到可视区中央
     （block:'nearest' 保证不带动页面竖向滚动）。 */
  if(el.scrollIntoView)try{el.scrollIntoView({behavior:'smooth',block:'nearest',inline:'center'})}catch(e){}
  refreshQuote()
}
/* 积分状态载体（2026-11-17 用户要求去掉独立可见面板）：四个 id 保留，整块隐藏。
   #clubUse 是报价与 checkout 的提交值，#pointsUseToggle 是订单摘要开关
   togglePointsFromSummary() 翻转的对象，#pointsUseCap 供 syncPointConfirm 写文案。
   #gearUse 仅作为历史 DOM 契约保留，活动链路恒为 0、也不再提交给下单接口。 */
function pointPanel(){
  return `<span id="pointsPanel" hidden aria-hidden="true">
    <input type="checkbox" id="pointsUseToggle" checked onchange="togglePoints(this.checked)">
    <span id="pointsUseCap"></span>
    <input type="hidden" id="clubUse" value="0">
    <input type="hidden" id="gearUse" value="0">
  </span>`;
}
/* 活动积分一个开关：勾选 = 用系统算出的上限，取消 = 归零。
   顾客不需要、也没机会填任何数字；装备积分在活动里恒不生效。 */
function togglePoints(on){
  const c=$('#clubUse'),g=$('#gearUse');if(!c||!g)return;
  c.value=on?String(Number(c.dataset.max||0)):'0';
  g.value='0';
  refreshQuote();
}
/* 把 maxRedeemable 落到界面上，并回答一个「本单能不能收敛」的问题：
   返回 true 表示当前提交值与勾选状态不一致（已就地修正），调用方需要重算一次报价。
   mx = 后端给的积分上限 {club:{points,cash,balance,rate,limiter}, gear:{...}}；
   活动侧只消费 club，gear 由后端恒置 0，前端也强制保持 0。 */
function syncPointConfirm(mx){
  const cb=$('#pointsUseToggle'),capEl=$('#pointsUseCap'),c=$('#clubUse'),g=$('#gearUse');
  if(!cb||!capEl||!c||!g)return false;
  /* 2026-12-02：活动侧只看活动积分；后端 maxRedeemable.gear 已恒为 0，
     这里也不再把它计入「本单可抵」，避免任何装备积分文案残留到报名页。 */
  const cm=(mx&&mx.club)||{};
  const cMax=Number(cm.points||0);
  const cash=Number(cm.cash||0),pts=cMax;
  c.dataset.max=String(cMax);g.dataset.max='0';g.value='0';
  cb.disabled=cash<=0;
  /* 抵不了要说清是谁的原因（2026-11-02 用户反馈）：后台关掉「允许活动积分抵现金」时
     说「本次活动不支持积分抵扣」并收起开关——别让顾客以为是自己的积分出了问题；
     只有活动支持抵扣、而两类余额都不够时才说「当前积分不足」。后端 maxRedeemable
     每类都带 limiter：'off'=规则关闭 / 'empty'=余额为 0 / 'balance'|'policy'=被余额或政策卡住。 */
  const tg=cb.closest('.point-toggle');
  if(cash>0){
    if(tg)tg.style.display='';
    /* 2026-11-05：比例由后端 maxRedeemable.club.rate 下发（会员等级可能不同），
       页面不再暗示「100 分 = ¥1」。 */
    const cr=Number(cm.rate||0)||100;
    capEl.innerHTML=`本单可抵 <b>${money(cash)}</b><i>用 ${pts} 积分</i><i>活动积分 ${cr} 分 = ¥1</i>`;
  }else{
    const clubOff=String(cm.limiter||'')==='off';
    const anyEmpty=String(cm.limiter||'')==='empty';
    if(tg)tg.style.display=clubOff?'none':'';
    capEl.innerHTML=clubOff?'本次活动不支持积分抵扣':(anyEmpty?'当前积分不足':'当前没有可抵扣的积分。');
  }
  const wc=cb.checked?String(cMax):'0';
  let drifted=false;
  if(String(c.value||'0')!==wc){c.value=wc;drifted=true}
  if(String(g.value||'0')!=='0'){g.value='0';drifted=true}
  return drifted;
}
/* 活动团期区三行权益提示（2026-11-05 用户需求）：保障 / 优惠券 / 会员。
   数据全部来自真实接口，不做前端假算：
   - 保障：俱乐部后台可配的保险保额（public_activity.insuranceCoverageWan），未配置不显示；
   - 会员：price-quote 已算好的会员等级折扣（memberDiscount / memberDiscountRate）；
   - 优惠券：拉「我的券包」按 平台券 + 本俱乐部活动券 自动匹配，有可用才显示。 */
function benefitRow(k,v,hot){
  return '<div class="ben-row'+(hot?' ben-row--hot':'')+'"><span class="ben-row__k">'+esc(k)+'</span><span class="ben-row__v">'+esc(v)+'</span></div>';
}
/* P1-5（2026-11-14）：后端 price-quote / checkout / order-center 都会下发
   campaignDiscount / campaignsApplied / campaignGifts，C 端必须把「钱为什么少了、
   本单会得到什么」讲清楚，否则顾客只看到一个变小的数字，最容易产生客诉。 */
function campaignGiftText(list){
  const label={points:'积分',gift_card:'礼品卡额度',coupon:'优惠券'};
  return (Array.isArray(list)?list:[]).map(g=>{
    const f=g&&g.gift||{},n=Number(f.copies||1),v=Number(f.giftValue||0);
    return (g&&g.title||'营销活动')+' · '+(label[f.giftType]||'赠品')
      +(v>0?' '+money(v):'')+(n>1?' ×'+n:'');
  }).join('、');
}
async function loadCouponBenefit(){
  const row=document.getElementById('benCouponRow');
  if(!row)return;
  try{
    const cs=await api('/api/public/coupons/mine?user_id='+USER+'&club_id='+CLUB);
    const list=(Array.isArray(cs)?cs:[]).filter(c=>
      String(c.benefit_type||'')==='activity_coupon' && String(c.status||'')==='issued' && !c.expired &&
      (Number(c.owner_club_id||0)===Number(CLUB) || String(c.owner_type||'')==='PLATFORM'));
    if(!list.length){row.style.display='none';return;}
    const total=list.reduce((s,c)=>s+Number(c.cash_value||0),0);
    row.outerHTML='<div class="ben-row ben-row--hot"><span class="ben-row__k">优惠券</span><span class="ben-row__v">你有 '+list.length+' 张可用券，最高可抵 '+money(total)+'</span></div>';
  }catch(e){row.style.display='none'}
}
function paintActivityBenefits(q){
  const box=document.getElementById('activityBenefitArea');
  if(!box)return;
  const rows=[];
  const pp=(q&&q.pointsPolicy)||{},memOn=pp.memberDiscountEnabled!==false,vchOn=pp.acceptVoucher!==false;
  const wan=Number(currentAct&&currentAct.insuranceCoverageWan||0);
  if(wan>0)rows.push(benefitRow('保障','专业户外运动保险 · 保额 '+wan+' 万',false));
  const mCut=Number(q&&q.memberDiscount||0),mRate=Number(q&&q.memberDiscountRate||0);
  if(mCut>0)rows.push(benefitRow('会员','会员'+(mRate?mRate/10+' 折':'')+' · 立省 '+money(mCut),true));
  const campCut=Number(q&&q.campaignDiscount||0);
  if(campCut>0)rows.push(benefitRow('活动优惠',((q.campaignsApplied||[]).map(a=>a.title).filter(Boolean).join('、')||'营销活动')+' · 立省 '+money(campCut),true));
  const giftTxt=campaignGiftText(q&&q.campaignGifts);
  if(giftTxt)rows.push(benefitRow('本单赠品',giftTxt,true));
  box.innerHTML=rows.join('')+(vchOn?'<div class="ben-row ben-row--hot" id="benCouponRow" style="display:none"></div>':'');
  if(vchOn)loadCouponBenefit();
}
/* 订单摘要 v2：把「会员优惠 / 优惠券 / 积分抵扣」三块整合进同一张摘要卡。
   角标汇总已省总额与项数；每项一行、金额突出；券行整行可点开选券弹层、积分行带开关。
   所有金额仍来自后端 price-quote（q.*），前端不做任何自算；选券/积分仍复用原隐藏域与下拉。 */
const qbIcon={member:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 12H5z"/></svg>',coupon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4zM12 6v12" stroke-dasharray="2 2"/></svg>',points:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.8L6.6 19.6l1-6L3.3 9.4l6-.9z"/></svg>'};
function qbRow(icon,label,pill,sub,amt,extra){return `<div class="qb-deal${extra&&extra.cls?' '+extra.cls:''}"${extra&&extra.attr?extra.attr:''}><span class="qb-deal__ic">${icon}</span><span class="qb-deal__body"><span class="qb-deal__t">${label}${pill?`<em class="qb-pill qb-pill--${extra&&extra.pillTone||'auto'}">${esc(pill)}</em>`:''}</span>${sub?`<span class="qb-deal__sub">${esc(sub)}</span>`:''}</span><span class="qb-deal__right"><b class="qb-deal__amt">${amt>0?'- '+money(amt):'¥0'}</b>${extra&&extra.action?`<span class="qb-deal__act">${extra.action}</span>`:''}</span></div>`}
async function refreshQuote(depth=0){if(!currentAct||!currentOcc||!$('#quoteBox'))return;let cp=Number($('#clubUse')?.value||0),voucher=currentVoucherCode();
/* 成本闸门（2026-10-06）：没有对外售价的活动（priceFrom='pending'，老活动的团期价往往是
   成本表推出来的内部单价）根本不该报价。这里直接短路：不去打必然 409 的请求，也绝不
   让「1 人 × ¥3,806.55」这种成本价出现在订单摘要里。报名按钮同时置灰。 */
if(currentAct.priceFrom==='pending'||Number(currentAct.price||0)<=0){
  const qb=$('#quoteBox');if(qb)qb.innerHTML='<div class="quote-box__hd">订单摘要</div><div class="quote-line"><span>价格待定，请联系俱乐部咨询</span></div>';
  const hint=$('#payHint');if(hint)hint.textContent='价格待定';
  const btn=document.querySelector('#bookBtn,.book-btn,[data-book]');if(btn){btn.disabled=true;btn.setAttribute('aria-disabled','true')}
  return}
try{let q=await api(`/api/public/activities/${currentAct.id}/price-quote?occurrence_id=${currentOcc.id}&packageId=${currentPkg||0}&user_id=${USER}&club_points=${cp}&voucher_codes=${encodeURIComponent(voucher)}&participant_count=${bookingParticipants.length}`);/* 换团期/改人数/刚勾上都会让上限变化，这里把提交值收敛回系统算出的上限，
   否则会出现「界面写着最多抵 ¥30、实际却按 0 抵扣下单」。depth 只是防呆上限，正常一到两次就稳定。 */let drifted=false;if(q.maxRedeemable)drifted=syncPointConfirm(q.maxRedeemable)/* v2 订单摘要：角标 + 三块优惠整合 + 需支付。
   减项只在真的减了钱时才显示金额，零减项明确写 ¥0 让人看清「这一项这次没用上」。 */
const ptCut=Number(q.clubPointDiscount||0);
const mCut=Number(q.memberDiscount||0);
const _pp=q.pointsPolicy||{},memOn=_pp.memberDiscountEnabled!==false,vchOn=_pp.acceptVoucher!==false;
const vApplied=q.benefits?.applied||[];const vCut=vApplied.reduce((s,v)=>s+Number(v.cashValue||0),0);
const campApplied=q.campaignsApplied||[];const campCut=Number(q.campaignDiscount||0)||campApplied.reduce((s,v)=>s+Number(v.amount||0),0);
const saved=mCut+ptCut+vCut+campCut;
let cnt=0;if(mCut>0)cnt++;if(ptCut>0)cnt++;if(vCut>0)cnt++;if(campCut>0)cnt++;
let lines=`<div class="qb-hd"><span>订单摘要</span><span class="qb-save">已省 <b>${money(saved)}</b> · 共 ${cnt} 项</span></div>`;
lines+=`<div class="qb-line"><span>活动费用（${q.participantCount} 人 × ${money(q.unitPrice)}）</span><span>${money(q.original)}</span></div>`;
lines+=qbRow(qbIcon.member,'会员优惠',!memOn?'本场不参与':(mCut>0?`${Number(q.memberDiscountRate||0)?Number(q.memberDiscountRate)/10+' 折':''}自动享`:'未享会员价'),!memOn?'本场活动不参与会员优惠':(mCut>0?'无需操作，下单自动抵扣':'当前无会员折扣'),mCut,{pillTone:'auto'});
const vSel=$('#benefitUse');const vCur=currentVoucherCode();const vOpt=(activityVouchers||[]).find(v=>String(v.voucher_code)===vCur);const vLabel=vSel&&vSel.selectedIndex>0?vSel.options[vSel.selectedIndex].text:(vOpt?(vOpt.title||'优惠券'):(vApplied[0]?.title||''));
lines+=qbRow(qbIcon.coupon,'优惠券',!vchOn?'本场不可用':(vCut>0?'已选 1 张':(activityVouchers&&activityVouchers.length?activityVouchers.length+' 张可用':'暂无可用')),!vchOn?'本场活动不接受优惠券':(vLabel||'点击选择优惠券'),vCut,vchOn?{cls:'qb-deal--tap',pillTone:'coupon',attr:' onclick="openVoucherSheet()"',action:'选择 ›'}:{pillTone:'coupon'});
const ptOn=ptCut>0;lines+=qbRow(qbIcon.points,'积分抵扣',ptOn?'已抵用':(Number(q.maxRedeemable?.club?.cash||0)>0?'可抵扣':'暂不可用'),ptOn?'本单已自动抵用':(Number(q.maxRedeemable?.club?.cash||0)>0?'本单可抵，点右侧开启':'当前无可用积分'),ptCut,{pillTone:'points',action:`<span class="qb-sw${$('#pointsUseToggle')?.checked?' on':''}" id="qbPointSw" onclick="event.stopPropagation();togglePointsFromSummary()"><i></i></span>`});
if(campCut>0)lines+=`<div class="qb-line"><span>活动优惠${campApplied.length?' · '+esc((campApplied.map(a=>a.title).filter(Boolean).join('、'))||'营销活动'):''}</span><span class="is-cut">- ${money(campCut)}</span></div>`;
const giftTxt=campaignGiftText(q.campaignGifts);if(giftTxt)lines+=`<div class="qb-line"><span>本单预计获得</span><span class="is-gift">${esc(giftTxt)}</span></div>`;
lines+=`<div class="qb-line qb-total"><span>需支付</span><span>${money(q.payable)}</span></div>`;/* await 期间详情页可能已被「返回活动」清空（backList 会置空 currentAct/currentOcc），
   容器没了就不能再往里写 —— 否则这里抛错，还会被下面的 catch 再抛一次。 */
const qb=$('#quoteBox');if(!qb)return;qb.innerHTML=lines;
/* 按钮上直接写清要付多少：顾客在点「立即报名」之前唯一真正想知道的就是这个数字，
   把它放在按钮上，省掉一次「点了才知道多少钱」的往返。 */
const hint=$('#payHint');if(hint)hint.textContent=money(q.payable);
paintActivityBenefits(q);
if(drifted&&depth<4)return refreshQuote(depth+1)}catch(e){const qb2=$('#quoteBox');if(qb2)qb2.textContent=e.message}}
/* 券选择弹层：复用已缓存的 activityVouchers（loadActivityVouchers 拉取），选中后写回原
   #benefitUse 下拉并触发报价刷新——选券业务与封顶逻辑完全不变，只换了呈现方式。 */
async function openVoucherSheet(){if(!activityVouchers||!activityVouchers.length){toast('当前没有可用优惠券');return}
  const sel=$('#benefitUse');const cur=sel?sel.value:'';
  const opts=[{value:'',label:'不使用优惠券'}].concat(activityVouchers.map(v=>{const lab=String(v.mode||'fixed')==='discount'?`${Number(v.discount_percent||0)/10} 折`:`抵 ${money(v.cash_value)}`;return {value:String(v.voucher_code),label:`${v.title||'优惠券'} · ${lab}`}}));
  const v=await showForm({title:'选择优惠券',desc:'选择后自动重新计算，可随时更换。',submitText:'确定',fields:[{name:'code',label:'可用优惠券',type:'select',value:cur,options:opts}]});
  if(v==null)return;vchSelected=v.code||'';const sel2=$('#benefitUse');if(sel2)sel2.value=vchSelected;refreshQuote()}
/* 摘要内积分开关：与独立积分面板 #pointsUseToggle 共用同一状态，翻转后走原 togglePoints。 */
function togglePointsFromSummary(){const t=$('#pointsUseToggle');if(!t||t.disabled){toast('当前没有可抵扣的积分');return}t.checked=!t.checked;togglePoints(t.checked)}
/* 价格待定的活动连下单接口也不放行（后端与price-quote 同口径），前端先给一句能行动的话，
   而不是把409 的技术文案甩给顾客。 */
async function signupNow(){if(!currentAct||!currentOcc){showAlert({title:'请选择团期',message:'当前没有可报名的团期，请稍后再试或联系俱乐部。'});return}if(currentAct.priceFrom==='pending'||Number(currentAct.price||0)<=0){showAlert({title:'价格待定',message:'这场活动还没有对外价格，请联系俱乐部咨询报名与报价。'});return}let cp=Number($('#clubUse')?.value||0),voucher=currentVoucherCode();try{let d=await api(`/api/public/activities/${currentAct.id}/checkout`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:PAYER_NAME,phone:PAYER_PHONE,occurrenceId:currentOcc.id,packageId:currentPkg||0,clubPoints:cp,voucherCodes:voucher?[voucher]:[],participants:bookingParticipants})});let paid=await payCheckout(d);if(!paid)return;await showAlert({title:'报名成功',message:`${paid.participantCount||bookingParticipants.length} 人\n实际支付 ${money(paid.cashPaid)}\n本次获得 ${paid.clubPointsEarned} 活动积分${paid.clubBenefitDiscount?`\n俱乐部福利抵扣 ${money(paid.clubBenefitDiscount)}`:''}${paid.platformBenefitSubsidy?`\n平台福利补贴 ${money(paid.platformBenefitSubsidy)}`:''}${Number(d.campaignDiscount||0)>0?`\n活动优惠已减 ${money(d.campaignDiscount)}`:''}${(typeof campaignGiftText==='function'&&campaignGiftText(d.campaignGifts))?`\n🎁 本单获得：${campaignGiftText(d.campaignGifts)}（成交后自动到账）`:''}${(paid.couponGifts&&paid.couponGifts.length)?`\n🎁 消费送券：${paid.couponGifts.map(g=>g.title).join('、')} 已到券包`:''}`});await loadWallet();openAct(currentAct.id)}catch(e){showAlert({title:'操作失败',message:e.message})}}
async function waitForCheckoutPaid(checkoutId,attempts=45){for(let i=0;i<attempts;i++){await new Promise(r=>setTimeout(r,2000));let x=await api(`/api/public/checkouts/${checkoutId}`);if(x.status==='paid'||x.payment_status==='succeeded')return x.result||x;if(x.payment_status==='failed')throw new Error('支付失败，可重新发起支付')}throw new Error('支付状态仍在处理中，请稍后到“我的订单”查看')}
async function payCheckout(checkout){let p=await api(`/api/public/checkouts/${checkout.checkoutId}/pay`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({simulateSuccess:!Boolean(clubosCookie('clubos_csrf')),returnUrl:location.href})});if(p.paymentStatus==='succeeded')return p.result;let a=p.paymentAction||{};if(a.type==='redirect'&&a.url){location.href=a.url;return null}if(a.type==='jsapi'&&a.params){if(window.WeixinJSBridge){await new Promise((resolve,reject)=>WeixinJSBridge.invoke('getBrandWCPayRequest',a.params,r=>String(r.err_msg||'').includes(':ok')?resolve(r):reject(new Error(r.err_msg||'微信支付未完成'))));return await waitForCheckoutPaid(checkout.checkoutId)}showAlert({title:'无法唤起微信支付',message:'当前页面不在微信 JSAPI 环境，请在微信内打开'});return null}if(a.type==='qrcode'&&a.url){await showAlert({title:'请扫码完成支付',message:'微信 Native 支付 code_url：'+a.url,wide:true});return await waitForCheckoutPaid(checkout.checkoutId,15)}return null}
async function signupNow(){if(!currentAct||!currentOcc){showAlert({title:'请选择团期',message:'当前没有可报名的团期，请稍后再试或联系俱乐部。'});return}let cp=Number($('#clubUse')?.value||0),voucher=currentVoucherCode();try{let d=await api(`/api/public/activities/${currentAct.id}/checkout`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:PAYER_NAME,phone:PAYER_PHONE,occurrenceId:currentOcc.id,packageId:currentPkg||0,clubPoints:cp,voucherCodes:voucher?[voucher]:[],participants:bookingParticipants})});let paid=await payCheckout(d);if(!paid)return;await showAlert({title:'报名成功',message:`${paid.participantCount||bookingParticipants.length} 人\n实际支付 ${money(paid.cashPaid)}\n本次获得 ${paid.clubPointsEarned} 活动积分${paid.clubBenefitDiscount?`\n俱乐部福利抵扣 ${money(paid.clubBenefitDiscount)}`:''}${paid.platformBenefitSubsidy?`\n平台福利补贴 ${money(paid.platformBenefitSubsidy)}`:''}${Number(d.campaignDiscount||0)>0?`\n活动优惠已减 ${money(d.campaignDiscount)}`:''}${(typeof campaignGiftText==='function'&&campaignGiftText(d.campaignGifts))?`\n🎁 本单获得：${campaignGiftText(d.campaignGifts)}（成交后自动到账）`:''}${(paid.couponGifts&&paid.couponGifts.length)?`\n🎁 消费送券：${paid.couponGifts.map(g=>g.title).join('、')} 已到券包`:''}`});await loadWallet();openAct(currentAct.id)}catch(e){showAlert({title:'操作失败',message:e.message})}}
async function buy(pid){if(typeof openProductFromPacking==='function')return openProductFromPacking(pid);toast('商品详情暂不可用')}
/* 「户外能力」页。后端没有任何 skill / ability / rating 表，所以这里不编造能力值，
   只用该用户在俱乐部的真实记录：报名过的活动 + 买过的装备。
   项目类型是从活动标题归纳出来的，页面上就按「参加过的项目类型」来写，
   不冒充技能等级或官方认证。没有的那一项直接说没有，不拿相似内容顶替。 */
const WABILITY_KEYS=[['徒步',/徒步|越野|walk|trail/i],['登山',/登山|雪山|雪线|攀登|岩/i],['溯溪',/溯溪|溪|瀑/i],
  ['露营',/露营|营地|帐篷|宿营/i],['滑雪',/滑雪|雪场|单板|双板/i],['皮划艇',/皮划艇|皮艇|舟/i],
  ['桨板',/桨板|SUP|冲浪/i],['骑行',/骑行|自行车|单车/i],['跑步',/跑|马拉松|越野跑/i],['航海',/帆|船/i]];
async function loadWability(){
  /* 「户外能力」这个 tab 现在渲染的是业务介绍（#bizIntro，来自 web-biz.js），
     下面这些 #wabilityRoutes/#wabilitySummary/... 容器已经不在了。
     留个前置守卫：哪天真有人把这个函数挂回调用点，也不会在半路 null.innerHTML 抛错。 */
  if(!$('#wabilityRoutes'))return;
  skel('#wabilityRoutes',4);try{const box=$('#wabilityRoutes');
  if(box&&!box.children.length)box.innerHTML='<div class="w-sk"><div style="height:52px;border-radius:10px;background:#eef2ef"></div>'.repeat(2)+'</div>';
  let d=await api(`/api/public/clubs/${CLUB}/member-center?user_id=${USER}`);
  const h=d.activityHistory||[],g=d.gearOwned||[];
  /* 展示给会员的文案不能漏英文：status 是库里的原始值， refunded / cancelled 都要翻成中文，
     否则「线路履历」里会出现一个客人看不懂的 refunded。 */
  const tier=(x)=>x.refund_status&&x.refund_status!=='none'?'已退款':x.status==='paid'?'已参加':x.status==='refunded'?'已退款':x.status==='cancelled'?'已取消':x.status==='pending'?'待支付':String(x.status||'');
  /* WABILITY_KEYS 是 [名称, 正则] 的平铺对，解构要取第二个才是正则：
     写成 ([re]) 会把中文名当正则拿去 test()，整个函数当场抛错、页面永远停在骨架屏。 */
  const kinds=WABILITY_KEYS.filter(([,re])=>h.some(a=>re.test(String((a.title||'')+(a.location||''))))).map(x=>x[0]);
  $('#wabilitySummary').innerHTML=[['参加过',h.length+' 场活动'],['去过的地点',new Set(h.map(a=>a.location||'')).size+' 个'],
    ['用过的装备',g.length+' 件'],['装备累计',money(g.reduce((s,x)=>s+Number(x.unit_price||0)*Number(x.quantity||1),0))]]
    .map(x=>'<div style="background:#fff;border:1px solid var(--w-line);border-radius:14px;padding:14px 16px"><div style="font-size:11.5px;color:var(--w-muted)">'+(x[0]||'—')+'</div><div style="font-size:21px;font-weight:700;margin-top:5px">'+x[1]+'</div></div>').join('');
  $('#wabilityRoutes').innerHTML=h.length?h.map(a=>'<div style="display:flex;gap:12px;align-items:center;background:#fff;border:1px solid var(--w-line);border-radius:14px;padding:13px 15px;margin-bottom:9px">'
    +(a.cover?'<img src="'+esc(a.cover)+'" alt="" style="width:48px;height:48px;border-radius:10px;object-fit:cover">':'<span style="width:48px;height:48px;border-radius:10px;background:#eef2ef;display:block"></span>')
    +'<div style="min-width:0"><div style="font-size:13px;font-weight:600">'+esc(a.title)+'</div><div style="font-size:11.5px;color:var(--w-muted);margin-top:3px">'+esc(a.event_date||'')+' · '+esc(a.location||'')+' · '+money(a.amount||0)+'</div></div>'
    +'<span style="margin-left:auto;font-size:11px;color:#5c6b62;white-space:nowrap">'+esc(tier(a))+'</span></div>').join(''):'<div class="w-empty">还没有报名记录。报名参加活动后，这里会变成你的线路履历。</div>';
  $('#wabilitySkills').innerHTML='<h3 style="margin:0 0 6px;font-size:15px">参加过的项目类型</h3>'
    +''
    +(kinds.length?kinds.map(k=>'<span style="display:inline-block;margin:0 8px 8px 0;padding:6px 12px;border-radius:99px;background:#eaf3ec;color:#2c5c42;font-size:12px">'+esc(k)+'</span>').join('')
      :'<div class="w-empty" style="padding:26px 12px">暂无。参加活动后，这里会按活动类型归纳。</div>');
  /* 同一件商品会在不同订单里重复出现，26 行明细里其实可能只有 6 件不同的东西。
     先按商品聚合成「买了几次 / 共几件 / 花了多少」，列表才有信息量。 */
  /* 同一件商品会跨订单重复出现，而且 variant_name 在不同订单里可能一个是 '默认'、
     一个是 null —— 按 id+变体分组会把「轻量防风软壳」拆成前后两行，看起来像买了两样东西。
     所以按商品本身聚合，变体名收进一个集合，只有真有多种变体时才在副标题里列出来。 */
  const agg={};
  for(const x of g){const k=x.product_id;const a=agg[k]||(agg[k]={id:x.product_id,name:x.product_name,category:x.category,qty:0,times:0,spend:0,variants:[]});
    a.qty+=Number(x.quantity||1);a.times+=1;a.spend+=Number(x.unit_price||0)*Number(x.quantity||1);
    const vn=String(x.variant_name||'').trim();if(vn&&a.variants.indexOf(vn)<0)a.variants.push(vn);}
  const gl=Object.values(agg);
  const gearSpend=gl.reduce((s,x)=>s+x.spend,0);
  $('#wabilityGear').innerHTML='<h3 style="margin:0 0 6px;font-size:15px">买过的装备</h3>'
    + '<div class="sub" style="margin-bottom:12px">'+gl.length+' 种 / 累计 '+money(gearSpend)+'</div>'
    +(gl.length?gl.map(x=>'<div style="display:flex;gap:10px;align-items:center;padding:11px 0;border-top:1px solid var(--w-line)">'
      +'<div style="min-width:0;flex:1"><div style="font-size:12.5px;font-weight:600">'+esc(x.name||'?')+'</div>'
      +'<div style="font-size:11px;color:var(--w-muted);margin-top:3px">'+esc(x.category||'户外装备')+' · 共 '+x.qty+' 件'
      +(x.times>1?' · 买了 '+x.times+' 次':'')
      +(x.variants.length>1?' · '+esc(x.variants.join(' / ')):'')+'</div></div>'
      +'<div style="font-size:12px;font-weight:600;white-space:nowrap">'+money(x.spend)+'</div></div>').join('')
      :'<div class="w-empty" style="padding:26px 12px">暂无。在装备商城买过东西后，这里会列出你真实用过的装备。</div>');
}catch(e){loaderError('#wabilityRoutes',e,'loadWability 加载失败')}}
async function loadMemberCenter(){
  skel('#memberBenefits',4);try{const mbox=$('#memberBenefits'),rbox=$('#memberRedemptions');
  if(mbox&&!mbox.children.length)mbox.innerHTML=wSkRows(2);
  if(rbox&&!rbox.children.length)rbox.innerHTML=wSkRows(1);
  let d=await api(`/api/public/clubs/${CLUB}/member-center?user_id=${USER}`),w=d.wallet||{};
  if($('#clubPts'))$('#clubPts').textContent=w.clubPoints??0;if($('#gearPts'))$('#gearPts').textContent=w.gearPoints??0;
  /* 等级名不再重复一遍：它已经以徽章形式挂在名字旁边（#meTier）。
     旧文案「普通会员 · 已参加…」在 420px 宽下会被挤成两行、且「¥0」单独落一行。 */
  if($('#memberLevel'))$('#memberLevel').innerHTML=`已参加 ${w.activityCount||0} 场活动 · 累计活动消费 ${money(w.lifetimeActivitySpend||0)}`;
  renderMemberCard(w,d);
  /* 会员权益：装备折扣由俱乐部订阅的套餐决定（平台控制，2026-10-23 起等级不参与）。
     C 端把这一个值讲清楚即可，不再做「升级能降到几折」的推算 —— 那是套餐的事。 */
  if($('#memberTierPerks')){
    const gd=d.gearDiscount||null,on=!!(gd&&gd.rate<1);
    const lines=[];
    lines.push(on
      ? `会员权益：装备商城 <b>${esc(gd.discountZhe)} 折</b> —— 在活动出行清单与装备商城里直接看到会员价。`
      : '装备商城按原价结算。');
    $('#memberTierPerks').innerHTML=lines.join(' ');
  }
  /* #860 券与积分解耦：券就是券，顾客侧不再显示「X 积分可兑换这张券」。
     用积分换券只有「积分商城」一条路，那里的积分价由俱乐部自定义、与券本身无关。 */
  if($('#memberBenefits'))$('#memberBenefits').innerHTML=(d.benefits||[]).map(x=>{
    return `<div class="w-bnf">
      <div class="w-bnf__hd"><b>${esc(x.title)}</b></div>
      ${x.description?`<p class="w-bnf__desc">${esc(x.description)}</p>`:''}
      <div class="w-bnf__ft">
        <div class="w-bnf__cost">${x.cash_value?`<em>权益价值 ${money(x.cash_value)}</em>`:'<em>会员权益</em>'}</div>
        <button class="w-bnf__btn" type="button" onclick="wv('wme');pushMe('pointsmall')">去积分商城</button>
      </div></div>`}).join('')||'<div class="w-empty">'+WI.gift+'<div>暂无会员权益</div></div>';
  if($('#memberRedemptions'))$('#memberRedemptions').innerHTML=(d.redemptions||[]).map(x=>`<div class="w-rdm">
      <div class="w-rdm__hd"><b>${esc(x.title)}</b>${badge(x.status==='issued'?'可使用':x.status==='held'?'结算中':x.status==='used'?'已使用':x.status,stTone(x.status))}</div>
      <div class="w-rdm__meta">${esc(String(x.created_at||'').slice(0,10))}</div>
      ${x.voucher_code?`<div class="w-rdm__code">券码 <code>${esc(x.voucher_code)}</code></div>`:''}
    </div>`).join('')||'<div class="w-empty">'+WI.ticket+'<div>还没有兑换记录</div></div>';
}catch(e){loaderError('#memberBenefits',e,'loadMemberCenter 加载失败')}}
async function redeemBenefit(id){if(!(await showConfirm({title:'兑换会员福利',message:'确认兑换这项会员福利？',confirmText:'确认兑换'})))return;try{let r=await api(`/api/public/clubs/${CLUB}/benefits/${id}/redeem`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:USER})});await showAlert({title:'兑换成功',message:`券码：${r.voucherCode}\n使用 ${r.pointsSpent} ${r.pointsType==='club'?'活动积分':'装备积分'}`});loadMemberCenter()}catch(e){showAlert({title:'兑换失败',message:e.message})}}
async function loadWallet(){try{let d=await api(`/api/public/users/${USER}/wallet?club_id=${CLUB}`);if($('#clubPts'))$('#clubPts').textContent=d.clubPoints;if($('#gearPts'))$('#gearPts').textContent=d.gearPoints}catch(e){}}

function refundStateText(x){
  const p=x.refundProgress||{}; return `${p.label||'无退款申请'}${p.detail?` · ${p.detail}`:''}`
}
/* 订单区：一条订单 = 标题 + 状态徽章 + 三行关键信息 + 参加人明细 + 操作。
   早前每条订单是一段用 border-bottom 拼的裸 div，参加人那行还带一个 👤 emoji 和
   「保险 pending」这种后端枚举 —— 顾客没法从里面读出「我这单现在要做什么」。 */
async function loadOrders(){
  skel('#activityOrders',4);try{const abox=$('#activityOrders'),gbox=$('#gearOrders');
  if(abox&&!abox.children.length)abox.innerHTML=wSkRows(1);
  if(gbox&&!gbox.children.length)gbox.innerHTML=wSkRows(1);
  let d=await api(`/api/public/users/${USER}/order-center?club_id=${CLUB}`);
  /* 出发前提醒的 C 端出口：执行端显示「资料待补 N 人」时，顾客必须一眼看到入口。
     以前只有每条参加人行里的灰色「补资料」，用户反馈等于没有入口 —— 这里升级成页面顶部
     醒目提示 + 待补参加人的主按钮。 */
  const pendingPax=(d.activityOrders||[]).reduce((arr,o)=>arr.concat(
    (o.participants||[]).filter(p=>p.status!=='refunded'&&p.form_status!=='complete')
      .map(p=>({regId:o.id,pid:p.id,name:p.name||'参加人',title:o.activity_title||'活动报名'}))),[]);
  const prepBanner=pendingPax.length?`<div class="w-prep-alert" style="margin-bottom:14px;padding:14px 16px;border:1px solid #e9c88b;background:#fff8e8;border-radius:16px">
    <div style="font-weight:700;color:#7a5215">出发前还有 ${pendingPax.length} 位参加人的资料待补全</div>
    <div style="font-size:12px;color:#8a6d35;margin:4px 0 10px">证件、紧急联系人等信息用于投保和实名出行；请核对下方标黄的参加人。</div>
    <div style="display:flex;flex-wrap:wrap;gap:8px">${pendingPax.slice(0,4).map(p=>`<button class="w-act w-act--primary" type="button" onclick="editParticipant(${p.regId},${p.pid},true)">补全 ${esc(p.name)} 的资料</button>`).join('')}${pendingPax.length>4?`<span class="w-act__note">另有 ${pendingPax.length-4} 位，请在下方订单里补全</span>`:''}</div></div>`:'';
  $('#activityOrders').innerHTML=prepBanner+(d.activityOrders||[]).map(x=>{
    const rq=x.refundQuote;
    let action='';
    if(x.status==='paid' && ['none','rejected'].includes(x.refund_status||'none')){
      action=rq?.eligible?`<button class="w-act w-act--danger" type="button" onclick="requestActivityRefund(${x.id},${rq.cashRefundAmount||0},${rq.cashRefundPercent||0})">申请退款</button>`:`<span class="w-act__note">当前不可退款${rq?.reason?` · ${esc(rq.reason)}`:''}</span>`;
    }
    const ps=(x.participants||[]).map(p=>{
      const refunded=p.status==='refunded';const prq=p.refundQuote;
      const needsInfo=!refunded&&p.form_status!=='complete';
      const refundBtn=(!refunded&&prq?.eligible&&['none','rejected'].includes(p.refund_status||'none'))?`<button class="w-act w-act--sm" type="button" onclick="requestParticipantRefund(${x.id},${p.id},${prq.cashRefundAmount||0},${prq.cashRefundPercent||0},'${esc(p.name)}')">退出退款</button>`:`<div class="w-pax-row__prog">${esc(p.refundProgress?.label||'')}${p.participant_refund_cash?` · 已退 ${money(p.participant_refund_cash)}`:''}</div>`;
      return `<div class="w-pax-row${refunded?' is-off':''}"${needsInfo?' style="background:#fff8e8;border-radius:12px;padding:8px;margin:-8px"':''}>
        <span class="w-pax-row__ic">${WI.pax}</span>
        <div class="w-pax-row__main">
          <div class="w-pax-row__nm"><b>${esc(p.name)}</b>${refunded?badge('已退出','off'):needsInfo?badge('资料待补','wait'):''}</div>
          <div class="w-pax-row__meta">${esc(p.phone||'')}${refunded?'':` · 资料${p.form_status==='complete'?'完整':'待补'} · 保险 ${insSt(p.insurance_status||'pending')} · 签到 ${ckSt(p.checkin_status||p.checkinStatus)}`}</div>
          ${refunded?'':`<div class="w-pax-row__ops">
            <button class="w-act w-act--sm${needsInfo?' w-act--primary':''}" type="button" onclick="editParticipant(${x.id},${p.id},${needsInfo})">${needsInfo?'立即补全':'编辑资料'}</button>
            <button class="w-act w-act--sm" type="button" onclick="replaceParticipant(${x.id},${p.id})">转名额</button>
            ${refundBtn}</div>`}
        </div></div>`}).join('');
    return `<div class="w-ord">
      <div class="w-ord__hd"><b>${esc(x.activity_title)}</b>${badge(ordSt(x.status),stTone(x.status))}</div>
      <div class="w-ord__meta">
        <span>${esc(x.occurrence_label||x.start_at||'团期待定')}</span><span>${x.participantCount||1} 人</span>
      </div>
      <div class="w-ord__amt"><span>实际支付</span><b>${money(x.amount)}</b></div>
      ${ps?`<div class="w-ord__pax">${ps}</div>`:''}
      <div class="w-ord__refund">退款：${esc(refundStateText(x))}${x.request_refund_percent!=null?` · 现金退 ${Number(x.request_refund_percent)}% / ${money(x.requested_refund_cash||0)}`:''}</div>
      ${action?`<div class="w-ord__ops">${action}</div>`:''}
    </div>`
  }).join('')||'<div class="w-empty">'+WI.receipt+'<div>暂无活动订单</div><div style="margin-top:4px">报名成功后订单会出现在这里</div></div>';
  $('#gearOrders').innerHTML=(d.gearOrders||[]).map(x=>{
    const items=(x.items||[]).map(i=>`<div class="w-item"><span>${esc(i.product_name)}</span><b>×${i.quantity}</b></div>`).join('');
    let action='';
    if(x.status==='shipped') action+=`<button class="w-act w-act--primary" type="button" onclick="confirmGearReceipt(${x.id})">确认收货</button>`;
    if(x.status!=='refunded') action+=`<button class="w-act" type="button" onclick='requestGearAfterSales(${JSON.stringify(x).replace(/'/g,"&#39;")})'>申请售后</button>`;
    const cases=(x.afterSalesCases||[]).map(a=>`<div class="w-case">
      <div class="w-case__hd">${badge(asType(a.case_type),'info')}${badge(asSt(a.status),stTone(a.status))}</div>
      ${a.return_tracking_no?`<div class="w-case__meta">退回 PEAKTRACE 物流 ${esc(a.return_tracking_no)}</div>`:''}
      ${a.exchange_tracking_no?`<div class="w-case__meta">PEAKTRACE 换货重发 ${esc(a.exchange_carrier||'')} ${esc(a.exchange_tracking_no)}</div>`:''}
      ${a.external_sync_status==='failed'?`<div class="w-case__meta">售后单同步供应商失败，请稍后联系客服重试</div>`:''}
      ${a.status==='awaiting_return'?`<button class="w-act w-act--sm" type="button" onclick="submitReturn('${a.id}')">填写退货物流</button>`:''}
    </div>`).join('');
    /* 外部（PEAKTRACE 代发）订单：上游物流「已妥投」(fulfillStatus=delivered) 只是待确认，
       订单主状态仍是 shipped —— 这里把状态标签显示为「待确认收货」并提示用户去点确认收货，
       避免与真正的「已签收」(status=delivered) 混淆。 */
    const efFul=(x.externalFulfillment&&x.externalFulfillment.fulfillStatus)||'';
    const gearDeliveredPending=(x.status==='shipped'&&efFul==='delivered');
    const gearStText=gearDeliveredPending?'待确认收货':ordSt(x.status);
    const gearStTone=gearDeliveredPending?'wait':stTone(x.status);
    return `<div class="w-ord">
      <div class="w-ord__hd"><b>装备订单 #${x.id}</b>${badge(gearStText,gearStTone)}</div>
      <div class="w-ord__items">${items||'<div class="w-item"><span>商品</span></div>'}</div>
      ${x.shipping_consignee?`<div class="w-ord__meta"><span>${esc(x.shipping_consignee)} ${esc(x.shipping_phone||'')}</span></div><div class="w-ord__meta"><span>${esc(x.shipping_address||'')}</span></div>`:''}
      <div class="w-ord__amt"><span>实付</span><b>${money(x.total)}</b></div>
      <div class="w-ord__meta"><span>${esc(x.carrier||'待发货')}${x.tracking_no?' '+esc(x.tracking_no):''}</span></div>
      ${gearDeliveredPending?`<div class="w-ord__note w-ord__note--ok">物流已妥投，请确认收货</div>`:''}
      ${x.returnWindowDays!=null&&x.returnWindowDays>0?`<div class="w-ord__note">签收后 ${x.returnWindowLimitDays} 天内可申请退换货，剩余约 ${x.returnWindowDays} 天</div>`:''}
      ${x.returnWindowDays===0?`<div class="w-ord__note">已超过 ${x.returnWindowLimitDays} 天退换货申请期限</div>`:''}
      <div class="w-ord__refund">退款：${esc(refundStateText(x))}</div>
      ${cases}${action?`<div class="w-ord__ops">${action}</div>`:''}
    </div>`
  }).join('')||'<div class="w-empty">'+WI.bag+'<div>暂无装备订单</div><div style="margin-top:4px">在装备商城下单后订单会出现在这里</div></div>';
  /* 待支付单独立成一块：它还没落 registrations / gear_orders，所以不会出现在上面两个列表里。
     以前这块是空的，用户关掉支付面板后这笔钱单就没有任何出口。 */
  const pbox=$('#pendingOrders');
  if(pbox){
    const pends=d.pendingOrders||[];
    pbox.innerHTML=pends.map(x=>`<div class="w-ord">
      <div class="w-ord__hd"><b>${x.orderKind==='gear'?`装备订单 #${esc(x.orderId)}`:esc(x.subject||'活动报名')}</b>${badge('待支付','wait')}</div>
      <div class="w-ord__amt"><span>待支付</span><b>${money(x.cashAmount)}</b></div>
      ${x.paymentStatus==='failed'?`<div class="w-act__note">上一次支付未完成，可继续支付或取消。</div>`:''}
      <div class="w-ord__ops"><button class="w-act" type="button" onclick="resumeCheckout('${esc(x.checkoutId)}','${esc(x.orderKind==='gear'?'gear':'activity')}')">继续支付</button><button class="w-act w-act--danger" type="button" onclick="cancelPendingCheckout('${esc(x.checkoutId)}')">取消订单</button></div>
    </div>`).join('')||'<div class="w-empty">'+WI.receipt+'<div>没有待支付订单</div><div style="margin-top:4px">未完成付款的订单会出现在这里</div></div>';
  }
}catch(e){loaderError('#activityOrders',e,'loadOrders 加载失败')}}
async function editParticipant(regId,pid,needsInfo){
  const d=await api(`/api/public/registrations/${regId}/participants`),p=(d.participants||[]).find(x=>x.id===pid);if(!p)return;
  /* 补资料与报名共用同一份证件清单与同一套号码校验（shared.js ID_TYPES / idNumberError）；
     后端对补资料接口做同样校验 —— 这份资料是投保用的，乱号进了保单出险时才暴露。 */
  const fields=[
    {name:'idType',label:'证件类型',type:'select',required:true,value:p.id_type||'身份证',options:ID_TYPES.map(t=>({value:t.v,label:t.label}))},
    {name:'idNumber',label:'证件号码',required:true,value:p.id_number||''},
    {name:'ec',label:'紧急联系人',value:p.emergency_contact_name||''},
    {name:'ep',label:'紧急联系人电话',value:p.emergency_contact_phone||''},
    {name:'notes',label:'备注 / 特别要求',type:'textarea',value:p.notes||''}
  ];
  // 老订单姓名/手机号为空时允许在这里补上；已有值要改必须走转名额（保险/名单口径不同）。
  if(!p.name)fields.unshift({name:'name',label:'姓名',required:true,value:''});
  if(!p.phone)fields.unshift({name:'phone',label:'手机号',required:true,value:''});
  const v=await showForm({title:needsInfo?'补全报名资料':'编辑报名资料',
    desc:needsInfo?'出发前请核对证件与紧急联系人；证件用于投保，号码会按证件类型校验。':'证件用于投保；如需更换参加人，请用「转名额」。',
    submitText:'保存资料',fields,
    validate:vals=>{const e=idNumberError(vals.idType,vals.idNumber);if(e){toast(e);return false}return true}});
  if(!v)return;
  const body={idType:v.idType,idNumber:v.idNumber,emergencyContactName:v.ec,emergencyContactPhone:v.ep,notes:v.notes||''};
  if(!p.name)body.name=v.name;
  if(!p.phone)body.phone=v.phone;
  try{await api(`/api/public/registrations/${regId}/participants/${pid}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});toast(needsInfo?'资料已补全，出发提醒会同步消除':'报名资料已更新');loadOrders()}catch(e){showAlert({title:'保存失败',message:e.message})}
}
async function replaceParticipant(regId,pid){
  /* 转名额同样要证件：replace 走后端 normalize_for_checkout，证件必选硬闸对新参加人
     一视同仁 —— 与其让顾客填完姓名手机号才被 409 打回，不如表单里一次问齐。 */
  const v=await showForm({title:'更换参加人',desc:'新参加人的保险信息需重新处理；证件号码用于投保，为必填。',submitText:'确认更换',
    fields:[{name:'name',label:'新参加人姓名',required:true},{name:'phone',label:'新参加人手机号',required:true},
      {name:'idType',label:'证件类型',type:'select',required:true,value:'身份证',options:ID_TYPES.map(t=>({value:t.v,label:t.label}))},
      {name:'idNumber',label:'证件号码',required:true}],
    validate:vals=>{const e=idNumberError(vals.idType,vals.idNumber);if(e){toast(e);return false}return true}});
  if(!v)return;
  try{await api(`/api/public/registrations/${regId}/participants/${pid}/replace`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:v.name,phone:v.phone,relationToPayer:'同行人',idType:v.idType,idNumber:v.idNumber,reason:'用户自助转名额'})});toast('参加人已更换；保险信息需重新处理');loadOrders()}catch(e){showAlert({title:'更换失败',message:e.message})}
}
async function requestParticipantRefund(regId,pid,amount,pct,name){
  if(!(await showConfirm({title:'确认退出参加',message:`参加人 ${name} 退出后，预计现金退款 ${money(amount)}（${Number(pct)}%）。该参加人分摊的活动积分/装备积分会在退款成功后返还；订单级福利券只有全部参加人都退出时才恢复。`,confirmText:'确认提交',danger:true})))return;
  const v=await showForm({title:'填写退出原因',submitText:'提交',fields:[{name:'reason',label:'退出原因',type:'textarea',value:'临时有事无法参加',required:true}]});if(!v)return;
  try{let r=await api(`/api/public/registrations/${regId}/participants/${pid}/refund-request`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reason:v.reason})});await showAlert({title:'申请已提交',message:`${name} 预计现金退款 ${money(r.cashAmount)}\n活动积分返还 ${r.pointsToRestore?.club||0}\n装备积分返还 ${r.pointsToRestore?.gear||0}`});loadOrders()}catch(e){showAlert({title:'提交失败',message:e.message})}
}
async function requestActivityRefund(id,amount,pct){
  if(!(await showConfirm({title:'确认申请退款',message:`按当前活动规则，本次预计现金退款 ${money(amount)}（${Number(pct)}%）。退款成功后，本单使用的积分/福利券按规则恢复。`,confirmText:'确认提交',danger:true})))return;
  const v=await showForm({title:'填写退款原因',submitText:'提交',fields:[{name:'reason',label:'退款原因',type:'textarea',value:'临时有事无法参加',required:true}]});if(!v)return;
  try{let r=await api(`/api/public/registrations/${id}/refund-request`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reason:v.reason})});await showAlert({title:'退款申请已提交',message:`预计现金退款 ${money(r.cashAmount)}\n退款比例 ${Number(r.refundPercent||0)}%${Number(r.retainedCashAmount||0)>0?`\n取消费 ${money(r.retainedCashAmount)}`:''}`});loadOrders()}catch(e){showAlert({title:'提交失败',message:e.message})}
}
async function confirmGearReceipt(id){
  if(!(await showConfirm({title:'确认收货',message:'确认已收到该订单的商品？签收后将进入售后保障期。',confirmText:'确认收货'})))return;
  try{await api(`/api/public/orders/${id}/confirm-receipt`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:USER})});toast('已确认收货');loadOrders()}catch(e){showAlert({title:'操作失败',message:e.message})}
}
async function requestGearAfterSales(order){
  const items=order.items||[];
  const v=await showForm({title:'申请装备售后',desc:'售后由 ClubOS 总平台处理。',submitText:'提交售后',fields:[{name:'type',label:'售后类型',type:'select',value:'return_refund',options:[{value:'refund_only',label:'仅退款'},{value:'return_refund',label:'退货退款'},{value:'exchange',label:'换货'}]},{name:'itemId',label:'商品',type:'select',value:String(items[0]?.id||''),options:items.map(i=>({value:String(i.id),label:`${i.product_name} × ${i.quantity}`}))},{name:'qty',label:'售后数量',type:'number',value:items[0]?.quantity||1,min:1,required:true},{name:'reason',label:'售后原因',type:'textarea',value:'尺码或商品问题',required:true}]});if(!v)return;
  const itemId=Number(v.itemId),oi=items.find(i=>Number(i.id)===itemId);if(!oi){showAlert({title:'商品不正确',message:'请选择本订单内的商品。'});return}
  try{await api(`/api/public/orders/${order.id}/after-sales`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:USER,type:v.type,reason:v.reason,items:[{orderItemId:itemId,quantity:Number(v.qty||1)}]})});toast('售后申请已提交，由 ClubOS 总平台处理');loadOrders()}catch(e){showAlert({title:'提交失败',message:e.message})}
}
async function submitReturn(id){const v=await showForm({title:'填写退货物流',submitText:'提交',fields:[{name:'carrier',label:'退货承运商',value:'顺丰'},{name:'no',label:'退货物流单号',required:true}]});if(!v)return;try{await api(`/api/public/after-sales/${id}/return-shipment`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({carrier:v.carrier||'顺丰',trackingNo:v.no})});toast('退货物流已提交');loadOrders()}catch(e){showAlert({title:'提交失败',message:e.message})}}
async function startWeb(){
  if(clubosCookie('clubos_csrf')){
    try{const me=await api('/api/auth/me');if(me.role!=='member')throw new Error('请使用会员账号登录');USER=Number(me.userId);PAYER_NAME=me.name||'';PAYER_PHONE=me.phone||'';}catch(err){showAlert({title:'无法进入',message:err.message});setTimeout(()=>location.href='/login',1800);return}
  }
  try{const club=await api('/api/public/clubs/'+CLUB);if(club?.name){document.querySelector('.web-top strong').textContent=club.name;document.title=club.name+' · 活动与装备';}}catch(e){}
  renderMeGrids();bindWebEvents();
  /* 首屏是品牌页不是列表页：先把 hero 与精选拉起来，活动列表等切到那个 tab 再加载。
     带 ?activity=<id> 进来（后台分享的直达链接）时，才把列表也拉起来，好让「返回活动」有落点。 */
  const wanted=new URLSearchParams(location.search).get('activity');
  await loadHome();await loadWallet();
  if(wanted){await loadActivities();await openAct(Number(wanted))}
  /* 带 #pd=<id> 进来（详情页「复制商品链接」指到的就是它）：先切到装备页再拉列表 ——
     loadMall 里的深链处理器会接着把商品详情打开。没有这一段，分享出去的链接打开后
     停在首页，要等用户手点「装备」tab 才生效（实测就是这样）。 */
  if(/^#pd=\d+$/.test(location.hash||'')){wviewShow('wmall');await loadMall()}
  /* P1-5 路由表：#view=<id> 深链（装修器导航宫格 / 路由表下发的 URL）。
     只接受注册表白名单里的 view id，避免任意 DOM id 被切进来。 */
  const mv=/^#view=([A-Za-z0-9_]+)$/.exec(location.hash||'');
  if(mv && ['whome','wactivities','wcamp','wmall','wability','wme','wleaders'].indexOf(mv[1])>=0){wviewShow(mv[1])}
}
startWeb();
