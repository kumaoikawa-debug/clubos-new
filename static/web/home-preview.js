/* ClubOS C 端首页五款模板预览（A/B/E/F/G）
   入口：/web?homePreview=A|B|E|F|G（可叠加 club_id / sharecode）
   纪律：不替换正式首页；不新增后端；活动数据用 /api/public/clubs/{id}/activities，
   组队用 /api/public/clubs/{id}/group-buys/teams；详情/报名复用现有 openAct()。
   图片：按交接包 assets/README.md 使用 Figma 原图，不用 UI 截图充当素材。 */
(function(){
  const q=new URLSearchParams(location.search);
  const wanted=String(q.get('homePreview')||'').trim().toUpperCase();
  const VARIANTS={A:'山系生活方式',B:'潮酷运动',E:'户外杂志',F:'同伴组队',G:'极简报名'};
  /* PREVIEW=开发预览态（?homePreview=X）。否则进入「正式首页模板态」：
     读俱乐部 homeTemplate，是五款之一就把模板渲染进 #whome（隐藏默认首页内容，
     保留真实顶栏/底栏与业务导航）；immersive 或读取失败一律不动正式首页。 */
  const PREVIEW=!!VARIANTS[wanted];
  let active=PREVIEW?wanted:'A';

  const IMG={
    mountain:'/static/web/home-preview/assets/mountain.png',
    ferrata:'/static/web/home-preview/assets/ferrata.png',
    hikers:'/static/web/home-preview/assets/hikers.png'
  };
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=n=>'¥'+Number(n||0).toLocaleString('zh-CN',{maximumFractionDigits:2});
  const $=s=>document.querySelector(s);
  const cityLabel=()=>esc(String((state.club&&state.club.city)||'').trim()||'成都')+'  ▾';

  /* ── 状态 ─────────────────────────────────────────────────────────────── */
  const state={ready:false,error:'',acts:[],cats:[],teams:[],club:null};
  const g={query:'',type:'全部类型',difficulty:'不限',price:'不限',distance:'不限',date:null};

  /* ── 工具 ─────────────────────────────────────────────────────────────── */
  const clubId=Number(window.CLUB||1);
  function parseDate(s){
    const t=String(s||'').trim();if(!t)return null;
    const m=t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)||t.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
    if(!m)return null;const y=+m[1],mo=+m[2],d=+m[3];if(!y||!mo||!d)return null;
    return {y,mo,d,iso:`${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`,
      label:`${mo}月${d}日`,wd:['日','一','二','三','四','五','六'][new Date(y,mo-1,d).getDay()]};
  }
  function catName(a){
    const ids=Array.isArray(a.categoryIds)?a.categoryIds:[];
    const names=ids.map(id=>(state.cats.find(x=>Number(x.id)===Number(id))||{}).name).filter(Boolean);
    return names.length?names[0]:'';
  }
  function cityOf(a){return String(a.city||a.location||'').trim();}
  function priceOf(a){
    if(String(a.priceFrom||'')==='pending'||!(Number(a.price)>0))return '价格待定';
    return money(a.price)+' 起';
  }
  function metaOf(a,sep=' · '){
    const d=parseDate(a.event_date),city=cityOf(a),cat=catName(a);
    const bits=[];if(d)bits.push(d.label);if(cat)bits.push(cat);if(city)bits.push(city);
    return bits.join(sep);
  }
  function pickActs(n,offset=0){return state.acts.slice(offset,offset+n);}
  function photo(src,extra='',alt=''){
    return `<span class="photo${extra?' '+extra:''}${src?'':' is-empty'}"><span class="photo-fallback">原图待导入</span>${src?`<img src="${esc(src)}" alt="${esc(alt)}" loading="eager">`:''}</span>`;
  }
  /* ── Hero 活动轮播（2026-12-14）：大图直接吃后台真实活动——
     每帧=一个活动（封面+标题+meta），4s 淡切，点击进该活动详情；
     无活动时回退原设计稿文案（不造假数据）。 ── */
  function heroSlideList(n=4){
    const fb=[IMG.mountain,IMG.ferrata,IMG.hikers];
    return state.acts.slice(0,n).map((a,i)=>({
      id:a.id,cover:a.cover||fb[i%fb.length],
      title:String(a.title||''),meta:metaOf(a)||priceOf(a)
    }));
  }
  function heroSlideHtml(s,i,kind){
    const tag=kind==='B'?`<span class="hero-tag">CHALLENGE 0${i+1}</span>`:(kind==='A'?'<span class="hero-tag">本周精选</span>':'');
    const cta=kind==='E'?'':action(kind==='B'?'立即探索  ›':'去看看  ›','detail',s.id,'hero-cta');
    const inner=`${photo(s.cover,'hero-photo')}${tag}<div class="hero-shade"></div><div class="hero-copy"><h2>${esc(s.title)}</h2><p>${esc(s.meta)}</p></div>${cta}`;
    return kind==='E'
      ?`<button type="button" class="hero-slide${i===0?' active':''}" data-action="detail" data-value="${esc(s.id)}">${inner}</button>`
      :`<div class="hero-slide${i===0?' active':''}">${inner}</div>`;
  }
  function heroCarousel(kind,slidesHtml,count){
    return `<section class="hero hero-${kind.toLowerCase()} hero-carousel">${slidesHtml}${count>1?`<span class="hero-dots">${Array.from({length:count},(_,i)=>`<i${i===0?' class="on"':''}></i>`).join('')}</span>`:''}</section>`;
  }
  function heroFallbackHtml(kind){
    if(kind==='A')return `${photo(IMG.mountain,'hero-photo')}<div class="hero-shade"></div><span class="hero-tag">本周精选</span><div class="hero-copy"><h2>向山而行</h2><p>川西轻徒步 · 小团出发</p></div>${action('去看看  ›','all','','hero-cta')}`;
    if(kind==='B')return `${photo(IMG.ferrata,'hero-photo')}<div class="hero-shade"></div><span class="hero-tag">CHALLENGE 01</span><div class="hero-copy"><h2>突破<span>你的边界</span></h2><p>飞拉达 · 岩壁挑战</p></div>${action('立即探索  ›','all','','hero-cta')}`;
    return `${photo(IMG.hikers,'hero-photo')}<div class="hero-shade"></div><div class="hero-copy"><h2>去远一点的地方。</h2><p>12月 · 山野周末企划</p></div>`;
  }
  function initHeroCarousels(scope){
    (scope||document).querySelectorAll('.hero-carousel').forEach(box=>{
      const slides=box.querySelectorAll('.hero-slide');
      if(slides.length<2)return;
      const dots=box.querySelectorAll('.hero-dots i');
      let cur=0;
      const t=setInterval(()=>{
        if(!box.isConnected){clearInterval(t);return;}
        if(document.hidden)return;
        slides[cur].classList.remove('active');
        if(dots[cur])dots[cur].classList.remove('on');
        cur=(cur+1)%slides.length;
        slides[cur].classList.add('active');
        if(dots[cur])dots[cur].classList.add('on');
      },4000);
    });
  }
  function action(label,act,value='',cls=''){return `<button type="button" class="${cls}" data-action="${act}" data-value="${esc(value)}">${esc(label)}</button>`;}
  function pill(label,act='category',value=label,cls=''){return action(label,act,value,`pill ${cls}`);}
  /* 2026-12-15：模板分类标签直接吃后台活动分类（state.cats 由公开端点加载）。
     无分类回退设计稿文案；超过 4 个加 cat-scroll 走横向滑动（≤4 保持均分原样）。 */
  function templateCats(fallback){const names=(state.cats||[]).map(x=>String((x&&x.name)||'').trim()).filter(Boolean);return names.length?names:fallback;}
  function categoryTilesHtml(){
    const names=templateCats(['徒步','登山','露营','攀岩']),more=names.length>4?' cat-scroll':'';
    return `<div class="category-tiles${more}">${names.map((x,i)=>`<button type="button" data-action="category" data-value="${esc(x)}"><span>${String(i+1).padStart(2,'0')}</span><b class="${[...x].length<=4?'name--fit':''}">${esc(x)}</b></button>`).join('')}</div>`;
  }
  function categoryPillsHtml(){
    const names=templateCats(['徒步','攀岩','飞拉达','越野']),more=names.length>4?' cat-scroll':'';
    return `<div class="pills${more}">${names.map((x,i)=>pill(x,'category',x,i===2?'selected':'')).join('')}</div>`;
  }
  function nav(labels=['首页','活动','发现','我的']){
    const map=['whome','wactivities','wcamp','wme'];
    return `<nav class="bottom-nav" aria-label="预览导航">${labels.map((l,i)=>`<button type="button" data-nav="${map[i]||'wactivities'}" ${i===0?'aria-current="page"':''}><span class="nav-symbol" aria-hidden="true">${['⌂','▤','◎','○'][i]}</span><span>${esc(l)}</span></button>`).join('')}<span class="home-indicator" aria-hidden="true"></span></nav>`;
  }
  function heading(title,label='',act='all'){return `<div class="section-head"><h2>${esc(title)}</h2>${label?action(label,act,'','text-link'):''}</div>`;}
  function activityCard(a,{meta='',price='',booking=false,image=null}={}){
    return `<article class="activity-card ${booking?'booking-card':''}">${photo(image||a.cover||IMG.mountain)}<div class="activity-info"><h3>${esc(a.title)}</h3><p>${esc(meta)}</p><strong>${esc(price||priceOf(a))}</strong></div>${action(booking?'查看活动':'›','detail',a.id,booking?'booking-button':'card-arrow')}</article>`;
  }
  function shell(v,content,labels){
    if(!PREVIEW)return `<div class="phone variant-${v} ht-live-body"><div class="screen-content">${content}</div></div>`;
    return `<section class="phone variant-${v}" data-variant="${v}" aria-label="${v}款首页预览"><div class="screen-content">${content}</div>${nav(labels)}</section>`;
  }

  /* ── 五款模板 ─────────────────────────────────────────────────────────── */
  function A(){
    const acts=pickActs(2);
    const slides=heroSlideList(4);
    const hero=slides.length
      ?heroCarousel('A',slides.map((s,i)=>heroSlideHtml(s,i,'A')).join(''),slides.length)
      :`<section class="hero hero-a">${heroFallbackHtml('A')}</section>`;
    const cards=acts.length?acts.map(a=>activityCard(a,{meta:metaOf(a)})).join(''):'<div class="hp-empty">暂无可展示活动</div>';
    return shell('A',`<header class="a-header">${action(cityLabel(),'all','','city')}<h1>今天，去山里。</h1><p>把周末交给自然</p></header>${hero}<section class="a-categories">${heading('探索户外','全部  ›')}${categoryTilesHtml()}</section><section class="a-list">${heading('周末出发','更多  ›')}<div class="activity-list">${cards}</div></section>`);
  }
  function B(){
    const acts=pickActs(2);
    const slides=heroSlideList(4);
    const hero=slides.length
      ?heroCarousel('B',slides.map((s,i)=>heroSlideHtml(s,i,'B')).join(''),slides.length)
      :`<section class="hero hero-b">${heroFallbackHtml('B')}</section>`;
    const cards=acts.length?acts.map(a=>activityCard(a,{meta:metaOf(a)})).join(''):'<div class="hp-empty">暂无可展示活动</div>';
    return shell('B',`<header class="b-header"><div class="split"><h1 class="latin">GO OUTSIDE.</h1>${action(cityLabel(),'all','','city')}</div><p>不止于日常</p></header>${hero}<section class="b-categories">${heading('你的下一场挑战')}${categoryPillsHtml()}</section><section class="b-list">${heading('热门活动','查看全部  ›')}<div class="activity-list">${cards}</div></section>`,['首页','活动','发现','我的']);
  }
  function E(){
    const acts=pickActs(2),hero=state.acts[0];
    const imgs=[IMG.mountain,IMG.ferrata];
    const cards=acts.length?acts.map((a,i)=>`<button type="button" class="editorial-card" data-action="detail" data-value="${a.id}">${photo(a.cover||imgs[i%imgs.length])}<h3>${esc(a.title)}</h3><p>${esc(metaOf(a,' / '))}</p><strong>${esc(priceOf(a))}</strong></button>`).join(''):'<div class="hp-empty">暂无可展示活动</div>';
    const slides=heroSlideList(4);
    /* 轮播态：WILD WEEKEND 杂志字固定压在轮播帧之上（CSS pointer-events:none）；
       无活动回退设计稿文案（杂志字在 button 内）。 */
    const heroHtml=slides.length
      ?heroCarousel('E',`<div class="magazine-title latin">WILD<span>WEEKEND</span></div>`+slides.map((s,i)=>heroSlideHtml(s,i,'E')).join(''),slides.length)
      :`<button type="button" class="hero hero-e" data-action="${hero?'detail':'all'}" data-value="${hero?hero.id:''}">${heroFallbackHtml('E')}<div class="magazine-title latin">WILD<span>WEEKEND</span></div></button>`;
    return shell('E',`<header class="e-header"><div class="split"><h1 class="latin">FIELD NOTES</h1><b class="edition latin">VOL. 01</b></div><p>山野之间 / 户外生活志</p></header>${heroHtml}<div class="editorial-label">本期精选 / 01—02</div><div class="editorial-grid">${cards}</div>`);
  }
  function F(){
    const teams=state.teams.slice(0,2),imgs=[IMG.mountain,IMG.ferrata];
    const cards=teams.length?teams.map((t,i)=>{
      const meta=[t.requiredPeople?`${t.requiredPeople} 人成团`:'',t.remaining?`剩余 ${t.remaining} 位`:''].filter(Boolean).join(' · ');
      return `<article class="team-card"><div class="team-top">${photo(imgs[i%imgs.length])}<div><h3>${esc(t.campaignTitle||'组队')}</h3><p>${esc(meta)}</p><strong>${t.price?esc(money(t.price)+' / 人'):'价格待定'}</strong></div></div><div class="team-bottom"><div class="avatar-stack" aria-hidden="true"><i></i><i></i><i></i></div><span>已有 ${Number(t.memberCount||0)} 人加入</span>${action('加入队伍','detail',t.activityId,'join-button')}</div></article>`;
    }).join(''):'<div class="hp-empty">暂无正在组队的队伍</div>';
    /* 右侧图换真实活动封面轮播（点击进对应活动详情）；无活动回退设计稿图 */
    const fActs=state.acts.slice(0,4),fImgs=[IMG.mountain,IMG.ferrata,IMG.hikers];
    const fMedia=fActs.length
      ?`<div class="team-hero-media">${fActs.map((a,i)=>`<button type="button" class="hero-slide${i===0?' active':''}" data-action="detail" data-value="${esc(a.id)}">${photo(a.cover||fImgs[i%fImgs.length])}</button>`).join('')}</div>`
      :photo(IMG.hikers);
    return shell('F',`<header class="f-header"><div class="split"><h1>一起去野</h1>${pill('＋ 发起','all','','create-button')}</div><p>找到同频的户外伙伴</p></header><section class="team-hero"><div class="team-hero-copy"><h2>周末，<br>约个山友。</h2><p>户外不必一个人</p>${pill('找搭子  ›','all','','team-cta')}</div>${fMedia}</section><div class="pills f-filters">${['推荐','附近','新手友好','女生同行'].map((x,i)=>pill(x,'team-filter',x,i===0?'selected':'')).join('')}</div><section class="f-list">${heading('正在组队','全部 ›')}${cards}</section>`,['首页','组队','消息','我的']);
  }
  function G(){
    return shell('G',`<header class="g-header split"><h1>活动</h1>${action(cityLabel(),'all','','city')}</header><label class="search"><span aria-hidden="true">⌕</span><input type="search" id="g-search" placeholder="搜索活动或目的地" value="${esc(g.query)}" aria-label="搜索活动或目的地"></label><section class="date-section"><h2>选择出发日期</h2><div class="date-row">${gDateRow()}</div></section><div class="g-filters">${gFilters()}</div><section class="g-list" id="g-results">${gResults()}</section>`,['活动','订单','收藏','我的']);
  }
  function gDates(){
    const out=[];const base=new Date();base.setHours(0,0,0,0);
    for(let i=0;i<7;i++){const d=new Date(base.getTime()+i*86400000);out.push({iso:`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`,mo:d.getMonth()+1,d:d.getDate(),wd:['日','一','二','三','四','五','六'][d.getDay()]});}
    return out;
  }
  function gDateRow(){
    const dates=gDates();if(g.date==null)g.date=dates[0].iso;
    return dates.map(d=>`<button type="button" class="date-cell ${d.iso===g.date?'selected':''}" data-action="date" data-value="${esc(d.iso)}" aria-pressed="${d.iso===g.date}"><span>${esc(d.wd)}</span><b>${d.d}</b></button>`).join('');
  }
  function gFilterOptions(){
    const cats=state.cats.map(x=>x.name).filter(Boolean).slice(0,5);
    return {
      type:['全部类型'].concat(cats.length?cats:['徒步','飞拉达','登山','露营','攀岩']),
      difficulty:['不限','入门','中等','进阶'],
      price:['不限','200元以下','200元及以上'],
      distance:['不限','10km以内','10km以上']
    };
  }
  function gFilters(){
    const opts=gFilterOptions(),labels=['类型','难度','价格','距离'];
    return Object.entries(opts).map(([k,v],i)=>`<label class="select-pill ${i===0?'primary':''}"><select data-filter="${k}" aria-label="${labels[i]}">${v.map(x=>`<option value="${esc(x)}" ${x===g[k]?'selected':''}>${esc(x==='不限'?['','难度 ▾','价格 ▾','距离 ▾'][i]:x)}</option>`).join('')}</select></label>`).join('');
  }
  function difficultyOf(a){
    const m=a.activityMaster||{};return String(m.difficulty||m.difficultyText||'').trim();
  }
  function distanceOf(a){
    const m=a.activityMaster||{};const n=Number(m.distanceKm||m.distance_km||NaN);
    return Number.isFinite(n)?n:null;
  }
  function gMatching(){
    const dates=gDates(),sel=dates.find(x=>x.iso===g.date)||dates[0];
    return state.acts.filter(a=>{
      const d=parseDate(a.event_date);
      if(!d||d.iso!==sel.iso)return false;
      if(g.query){
        const needle=g.query.trim().replace(/\s|·/g,'');
        const hay=String(a.title||'')+String(a.location||'')+String(a.city||'');
        if(!hay.replace(/\s|·/g,'').includes(needle))return false;
      }
      if(g.type!=='全部类型'&&catName(a)!==g.type)return false;
      if(g.difficulty!=='不限'&&difficultyOf(a)!==g.difficulty)return false;
      if(g.price!=='不限'){
        const p=Number(a.price||0);
        if(!(p>0)||(g.price==='200元以下'?p>=200:p<200))return false;
      }
      if(g.distance!=='不限'){
        const km=distanceOf(a);
        if(km==null||(g.distance==='10km以内'?km>10:km<=10))return false;
      }
      return true;
    });
  }
  function gResults(){
    const items=gMatching(),dates=gDates(),sel=dates.find(x=>x.iso===g.date)||dates[0];
    return `<div class="section-head"><h2>${sel.mo||''}${sel.d?`月${sel.d}日`:''} · 周${sel.wd||''}</h2><span class="count">实际 ${items.length} 场活动</span></div><div class="activity-list">${items.length?items.map((a,i)=>activityCard(a,{meta:[parseDate(a.event_date)?.label,metaOf(a)].filter(Boolean).join(' · '),booking:true,booking:true})).join(''):`<div class="hp-empty">暂无符合条件的活动<br><small>换个日期或调整筛选看看</small></div>`}</div>`;
  }

  /* ── 渲染 ─────────────────────────────────────────────────────────────── */
  const views={A,B,E,F,G};
  function markPhotos(){
    document.querySelectorAll('#homePreviewRoot .photo img, #homeTplLive .photo img').forEach(im=>{
      const mark=()=>{if(!im.parentElement)return;/* 重绘后旧图回调：父节点已不在文档，跳过 */
        im.parentElement.classList.toggle('loaded',im.complete&&im.naturalWidth>0);};
      im.addEventListener('load',mark);im.addEventListener('error',mark);mark();
    });
  }
  function render(){
    const root=$('#homePreviewRoot');if(!root)return;
    root.innerHTML=state.ready?`<div class="hp-stage">${views[active]()}</div>`:`<div class="hp-stage"><div class="phone variant-${active}"><div class="screen-content"><div class="hp-empty">${state.error?esc(state.error):'正在读取俱乐部活动…'}</div></div></div></div>`;
    markPhotos();
    initHeroCarousels(root);
    document.querySelectorAll('#homePreviewBar button[data-variant]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.variant===active)));
  }
  function setVariant(v){
    if(!views[v])return;active=v;
    const u=new URL(location.href);u.searchParams.set('homePreview',v);history.replaceState(null,'',u);
    render();window.scrollTo({top:0,behavior:'instant'});
  }

  /* ── 预览外壳 ─────────────────────────────────────────────────────────── */
  function ensureDom(){
    if(!$('#homePreviewRoot')){
      const host=$('#whome')||document.querySelector('.web-content');
      const root=document.createElement('div');root.id='homePreviewRoot';root.className='ht-root';host.prepend(root);
    }
    if(!$('#homePreviewBar')){
      const bar=document.createElement('div');bar.id='homePreviewBar';
      bar.innerHTML=`<b>首页预览</b>${Object.entries(VARIANTS).map(([k,v])=>`<button type="button" data-variant="${k}" aria-pressed="false">${k} · ${esc(v)}</button>`).join('')}<button type="button" class="hp-exit" data-action="exit">退出预览</button>`;
      document.body.appendChild(bar);
    }
    document.body.classList.add('hp-home');
    const obs=new MutationObserver(()=>{
      const home=$('#whome');
      document.body.classList.toggle('hp-home',!!home&&home.style.display!=='none');
    });
    document.querySelectorAll('.wview').forEach(x=>obs.observe(x,{attributes:true,attributeFilter:['style']}));
  }

  /* ── 事件 ─────────────────────────────────────────────────────────────── */
  document.addEventListener('click',e=>{
    const barBtn=e.target.closest('#homePreviewBar [data-variant]');
    if(barBtn){setVariant(barBtn.dataset.variant);return;}
    const exit=e.target.closest('#homePreviewBar [data-action="exit"]');
    if(exit){
      const u=new URL(location.href);u.searchParams.delete('homePreview');
      location.href=u.toString();return;
    }
    const navBtn=e.target.closest('#homePreviewRoot [data-nav]');
    if(navBtn){
      const id=navBtn.dataset.nav;
      if(window.wv)window.wv(id);
      document.body.classList.toggle('hp-home',id==='whome');
      return;
    }
    const btn=e.target.closest('#homePreviewRoot [data-action], #homeTplLive [data-action]');
    if(!btn)return;
    const {action:act,value}=btn.dataset;
    if(act==='detail'&&value&&window.openAct){window.openAct(Number(value));return;}
    if(act==='all'||act==='category'||act==='team-filter'){
      if(window.wv)window.wv('wactivities');
      document.body.classList.toggle('hp-home',false);
      return;
    }
  });
  document.addEventListener('input',e=>{
    if(e.target.id!=='g-search')return;
    g.query=e.target.value;
    const box=document.querySelector('#g-results');if(box)box.innerHTML=gResults();
  });
  document.addEventListener('change',e=>{
    if(!e.target.dataset.filter)return;
    g[e.target.dataset.filter]=e.target.value;
    const box=document.querySelector('#g-results');if(box)box.innerHTML=gResults();
  });

  /* ── 数据 ─────────────────────────────────────────────────────────────── */
  async function loadData(){
    const base=`/api/public/clubs/${clubId}`;
    const [acts,cats]=await Promise.all([
      window.api(`${base}/activities`,{cache:'no-store'}),
      window.api(`${base}/activity-categories`,{cache:'no-store'}).catch(()=>[])
    ]);
    let teams=[];
    try{teams=await window.api(`${base}/group-buys/teams?status=OPEN&limit=8`,{cache:'no-store'});}catch(e){teams=[];}
    state.acts=Array.isArray(acts)?acts:[];
    state.cats=Array.isArray(cats)?cats:[];
    state.teams=Array.isArray(teams)?teams:[];
    state.ready=true;
  }
  function mountLive(){
    const home=$('#whome');if(!home)return;
    let host=$('#homeTplLive');
    if(!host){host=document.createElement('div');host.id='homeTplLive';host.className='ht-root';home.prepend(host);}
    host.innerHTML=state.ready?views[active]():`<div class="phone variant-${active} ht-live-body"><div class="screen-content"><div class="hp-empty">${state.error?esc(state.error):'正在读取俱乐部活动…'}</div></div></div>`;
    markPhotos();
    initHeroCarousels(host);
    document.body.classList.add('ht-live');
  }
  async function load(){
    if(PREVIEW){ensureDom();render();try{await loadData();}catch(e){state.error=e.message||'活动数据加载失败';}render();return;}
    /* 正式首页模板态：先读俱乐部配置；immersive（默认）或读不到 → 什么都不做，正式首页保持原样 */
    try{
      const club=await window.api(`/api/public/clubs/${clubId}`,{cache:'no-store'});
      state.club=club&&typeof club==='object'?club:{};
      const raw=String(state.club.homeTemplate||state.club.home_template||'immersive').trim().toUpperCase();
      if(!VARIANTS[raw])return;
      active=raw;
      try{await loadData();}catch(e){state.error=e.message||'活动数据加载失败';}
      mountLive();
    }catch(e){/* 配置读取失败：保持默认首页 */}
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',load);else load();
})();
