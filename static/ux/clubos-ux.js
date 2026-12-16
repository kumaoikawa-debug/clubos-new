/* ClubOS NEW UX · progressive enhancement for the current three frontends. */
(function(){
 const page=uxPage();
 const platformGroups=[['平台运营',['pdash','clubs','staff']],['商品与供应链',['products','warehouse','supp-po','supp-move','supp-return','an-pending','an-health']],['经营分析',['an-biz']],['交易与履约',['orders','aftersales','commissions']],['财务',['fin-settle','fin-profit','costbom','pksettle']],['营销',['ppoints','pmall','pbenefits']],['Credits中心',['credits-acct','credits-plans','credits-topup','ai-config','api-config']]];
const clubGroups=[['工作空间',['dash','analytics']],['活动经营',['activities','actcats','content-channel','content-recap','content-list','regs-list','regs-refund','execution']],['营地经营',['camp']],['客户与会员',['members-list','members-tiers','members-benefits','points','members-mall']],['装备商城',['mall-overview','mall-products','mall-orders','mall-aftersales','mall-settle']],['信息',['info']],['账户',['settings','settingsHub','staffperms']]];
/* 二级子菜单：入口本身仍在白名单里（analytics / pmall 都是独立视图），子项挂在它下面缩进显示。
   club 端与 platform 端共用同一个 enableNavigation 渲染器，各自登记一份即可。 */
const clubSubmenus={analytics:['order-info']};
const platformSubmenus={pmall:['pmall-items','pmall-reds']};
 const icons={pdash:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',dash:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',clubs:'M3 21V7l9-4 9 4v14 M9 21v-7h6v7 M7 9h1 M16 9h1',members:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M22 21v-2a4 4 0 0 0-3-4 M16 3a4 4 0 0 1 0 8',activities:'m2 20 7-13 4 7 3-5 6 11Z M7 11l2 2 2-2',content:'M12 3v4 M12 17v4 M3 12h4 M17 12h4 M6 6l3 3 M15 15l3 3 M6 18l3-3 M15 9l3-3',regs:'M9 4H5v17h14V4h-4 M9 3h6v4H9z M8 12h8 M8 16h5',execution:'m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2Z M9 3v16 M15 5v16',products:'m3 7 9-4 9 4-9 4Z M3 7v10l9 4 9-4V7 M12 11v10',mall:'M4 7h16l1 14H3Z M8 7V5a4 4 0 0 1 8 0v2',warehouse:'M3 21V9l9-6 9 6v12 M7 21V11h10v10 M7 15h10 M7 18h10',supply:'M3 7h16l-4-4 M21 17H5l4 4',analytics:'M4 20V10 M12 20V4 M20 20v-7 M2 21h20',orders:'M5 3h14v18l-4-2-3 2-3-2-4 2Z M8 8h8 M8 12h8',aftersales:'M3 10a9 9 0 1 1 2 8 M3 3v7h7',commissions:'M3 12h18 M15 6l6 6-6 6',finance:'M4 4h16v16H4z M8 8l4 4 4-4 M12 12v5 M8 14h8',pcredits:'M3 5h18v15H3z M3 9h18 M16 14h2',credits:'M3 5h18v15H3z M3 9h18 M16 14h2',pmall:'M4 7h16l1 14H3Z M8 7V5a4 4 0 0 1 8 0v2','pmall-items':'M4 7h16l1 14H3Z M8 7V5a4 4 0 0 1 8 0v2','pmall-reds':'M9 4H5v17h14V4h-4 M9 3h6v4H9z M8 12h8 M8 16h5',ppoints:'m12 3 9 9-9 9-9-9Z M8 12h8 M12 8v8',points:'m12 3 9 9-9 9-9-9Z M8 12h8 M12 8v8',pbenefits:'M3 7h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4Z M15 7v3 M15 14v5',settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M10 3h4l1 3 3 1 3 2v4l-3 2-1 3-3 3h-4l-1-3-3-1-3-2v-4l3-2 1-3Z',menu:'M4 6h16 M4 12h16 M4 18h16'};
 const navIcon=id=>{const k=icons[id]?id:(id.includes('-')?id.split('-')[0]:null);return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+(k&&icons[k]?icons[k]:icons.pdash)+'"/></svg>'}
 const leafLabel={pdash:'平台概览',dash:'工作台',analytics:page==='platform'?'商城经营 / 补货':'经营驾驶舱'};
 const nav=document.querySelector('.nav'),bar=document.querySelector('.topbar');
 function roleName(){return page==='platform'?'总平台管理':page==='club'?'俱乐部经营':'用户端'}
 function enableNavigation(){
  if(!nav||!bar)return;
  const buttons=[...nav.querySelectorAll('button[data-view]')];const byId=new Map(buttons.map(b=>[b.dataset.view,b]));const groups=page==='platform'?platformGroups:clubGroups;
  /* DEF-04：侧栏按钮上挂着未读角标（.plat-notice-badge），过去用 textContent 取菜单名
     会把角标数字一起吞进 .nav-label，随后 platform-notices.js 又补挂一次角标，
     于是显示「订单履约0 0」。取名称时克隆节点并剔除角标；重建 DOM 后把角标节点挂回，
     避免角标在 notices 脚本未运行的端被 innerHTML 吃掉。 */
  const navLabel=el=>{const clone=el.cloneNode(true);clone.querySelectorAll('.plat-notice-badge,[data-nav-badge]').forEach(n=>n.remove());return clone.textContent.trim()};
  const keepBadge=el=>el.querySelector('.plat-notice-badge');
  const activeBtn=buttons.find(b=>b.classList.contains('active'));const activeLabel=activeBtn?navLabel(activeBtn):'概览';
  nav.innerHTML='';const used=new Set();for(const [name,ids] of groups){const section=document.createElement('div');section.className='nav-group';const head=document.createElement('button');head.type='button';head.className='nav-group__head';head.innerHTML=name+' <span class="nav-caret">▸</span>';section.appendChild(head);const items=document.createElement('div');items.className='nav-group__items';for(const id of ids){const b=byId.get(id);if(!b)continue;used.add(id);const label=navLabel(b),badge=keepBadge(b);b.className=(b.className?b.className+' ':'')+'nav-leaf';b.innerHTML='<span class="nav-glyph" aria-hidden="true">'+navIcon(id)+'</span><span class="nav-label"></span>';b.querySelector('.nav-label').textContent=label;b.setAttribute('aria-label',label);if(badge)b.appendChild(badge);items.appendChild(b);
   /* 二级子项：紧跟父项渲染，父子都是原始 button 节点 → shared.js 的 onclick 与下面的
      aria-current / 关抽屉监听都照常生效；used 登记子项，避免再掉进「其他入口」。 */
   const kids=page==='club'?(clubSubmenus[id]||[]):(platformSubmenus[id]||[]);
   if(kids.length){const sub=document.createElement('div');sub.className='nav-submenu';for(const kid of kids){const cb=byId.get(kid);if(!cb)continue;used.add(kid);const cl=navLabel(cb),cbadge=keepBadge(cb);cb.className=(cb.className?cb.className+' ':'')+'nav-leaf nav-subleaf';cb.innerHTML='<span class="nav-glyph" aria-hidden="true">'+navIcon(kid)+'</span><span class="nav-label"></span>';cb.querySelector('.nav-label').textContent=cl;cb.setAttribute('aria-label',cl);if(cbadge)cb.appendChild(cbadge);sub.appendChild(cb)}if(sub.childElementCount)items.appendChild(sub)}
  }section.appendChild(items);nav.appendChild(section)}
  /* 没登记进 group 白名单的入口过去会被静默丢掉 —— 页面加出来了，侧边栏里却找不到按钮。
     现在统一收到末尾的「其他入口」，漏登记从「页面不存在」变成「页面在但位置怪」。 */
  const rest=buttons.filter(b=>!used.has(b.dataset.view));
  if(rest.length){const more=document.createElement('div');more.className='nav-group';const head=document.createElement('button');head.type='button';head.className='nav-group__head';head.innerHTML='其他入口 <span class="nav-caret">▸</span>';more.appendChild(head);const items=document.createElement('div');items.className='nav-group__items';for(const b of rest){const label=navLabel(b),badge=keepBadge(b);b.className=(b.className?b.className+' ':'')+'nav-leaf';b.innerHTML='<span class="nav-glyph" aria-hidden="true">'+navIcon(b.dataset.view)+'</span><span class="nav-label"></span>';b.querySelector('.nav-label').textContent=label;b.setAttribute('aria-label',label);if(badge)b.appendChild(badge);items.appendChild(b)}more.appendChild(items);nav.appendChild(more)}
  /* 折叠分组：点分组头展开/收起（CSS 默认展开，即使本行没跑也不影响可见性）。 */
  nav.querySelectorAll('.nav-group__head').forEach(h=>h.onclick=()=>h.closest('.nav-group').classList.toggle('is-collapsed'));
  const sidebar=document.querySelector('.sidebar');if(sidebar){const brand=sidebar.querySelector('.brand');if(brand){/* V2 品牌资产（2026-11-26）：总平台侧栏换成官方 CLUBOS 字标；俱乐部端保持原箭头，互不干扰。 */
    /* V2 品牌资产（2026-11-26）：总平台侧栏换成官方 CLUBOS 字标。俱乐部端改为
       展示「本俱乐部」品牌 —— 默认名字、设置 logo 后自动换成 logo，由 club.js 的
       refreshClubBrand() 在 DOMContentLoaded（本注入之后）与设置变更时填充；
       这里只留可更新的骨架与兜底文案，避免共用文件直接依赖俱乐部数据。 */
    brand.innerHTML=page==='platform'?'<img class="brand-logo-img" src="/static/ux/clubos-logo-v2.svg?v=20261126a" alt="ClubOS"><span class="brand-copy"><small>'+roleName()+' · 独立工作空间</small></span>':'<span class="brand-symbol" id="brandClubMark" aria-hidden="true">↗</span><span class="brand-copy"><span id="brandClubName">俱乐部经营</span><small>'+roleName()+' · 独立工作空间</small></span>';
    if(page==='club'){try{window.refreshClubBrand&&window.refreshClubBrand()}catch(e){}}}const foot=document.createElement('div');foot.className='sidebar-foot';foot.innerHTML='<strong>CLUBOS / WORKSPACE</strong>'+ (page==='platform'?'基础设施 · 不参与俱乐部日常经营':'您的活动、客户和会员独立经营');sidebar.appendChild(foot)}
  const workspace=document.createElement('div');workspace.className='workspace-bar';workspace.innerHTML='<div class="workspace-crumb"><button type="button" class="ux-mobile-toggle" aria-label="打开导航" aria-expanded="false">'+navIcon('menu')+'</button><span>'+roleName()+'</span><span aria-hidden="true">/</span><strong id="uxCurrentView">'+activeLabel+'</strong></div><div class="workspace-tools"><label class="workspace-search" title="搜索左侧模块，快捷键 /">⌕ <input id="uxNavSearch" type="search" placeholder="搜索功能入口" aria-label="搜索功能入口"><kbd>/</kbd></label><button type="button" class="btn ghost ux-logout" id="uxLogout" hidden>退出登录</button></div>';
  bar.parentNode.insertBefore(workspace,bar);
  /* 俱乐部端顶栏只剩 AI Credits 徽章（标题/副标题早已隐藏）：把徽章挪进面包屑
     工具区、整条 topbar 撤掉，纵向空间还给工作区（2026-11-01）。
     按 #creditPill 判定 —— 只有俱乐部端有这个元素，平台端顶栏不受影响。 */
  const creditPill=bar.querySelector('#creditPill');
  if(creditPill){workspace.querySelector('.workspace-tools').appendChild(creditPill);creditPill.classList.add('workspace-credit')}
  /* 顶栏整体撤掉（俱乐部端 2026-11-01、平台端 2026-11-02 用户要求）：标题/副标题与
     面包屑信息重复，撤掉后纵向空间全部还给工作区。仅 club/platform 有 .topbar。 */
  bar.style.display='none';
  /* 2026-11-15 P0：手机端抽屉所有菜单「点不动」的根因。
     club-glass.css / platform-glass.css 给 .app 设了 position:relative;z-index:1，
     形成独立层叠上下文；遮罩原先挂在 body 下（z-index:31），31 > 1 会把整个 .app
     连侧栏(.sidebar z-index:32)一起盖住 —— elementFromPoint 命中 scrim 而非菜单。
     把遮罩挂进 .app 内部，与侧栏在同一层叠上下文比较：31 < 32，侧栏在上，
     遮罩仍能盖住主内容、点遮罩关闭也不受影响。 */
  const scrim=document.createElement('div');scrim.className='ux-drawer-scrim';scrim.setAttribute('aria-hidden','true');
  const appHost=document.querySelector('.app');
  if(appHost)appHost.insertBefore(scrim,appHost.firstChild);else document.body.appendChild(scrim);
  const toggle=workspace.querySelector('.ux-mobile-toggle');let drawerSession=null;let _drawerScrollY=0;
  const close=()=>{
    if(!sidebar.classList.contains('ux-open'))return;
    sidebar.classList.remove('ux-open');scrim.classList.remove('ux-open');
    toggle.setAttribute('aria-expanded','false');
    drawerSession?.release();drawerSession=null;
    sidebar.inert=innerWidth<=900;
    document.body.classList.remove('ux-drawer-open');
    document.body.style.top='';
    /* 手机端 P0 续：body 从 position:fixed 恢复后布局要下一帧才稳定，而 html 有
       scroll-behavior:smooth —— 同帧 window.scrollTo 会被平滑动画吞成 0，实测「滚到
       中途打开抽屉、关闭后跳回顶部」。临时关掉平滑，并下一帧补一次，确保回到原位。 */
    const _y=_drawerScrollY,_root=document.documentElement,_sb=_root.style.scrollBehavior;
    _root.style.scrollBehavior='auto';
    window.scrollTo(0,_y);
    requestAnimationFrame(()=>{window.scrollTo(0,_y);_root.style.scrollBehavior=_sb});
  };
  /* 手机端打开抽屉不再自动聚焦搜索框：聚焦会立刻唤起软键盘，遮掉大半个菜单，
     且键盘触发的 resize 会重跑 placeSearch() 搬动已聚焦的 input。uxDialogSession
     支持 initialFocus:false = 明确不抢焦点。 */
  const open=()=>{if(sidebar.classList.contains('ux-open'))return;_drawerScrollY=window.scrollY||document.documentElement.scrollTop||0;sidebar.inert=false;sidebar.classList.add('ux-open');scrim.classList.add('ux-open');toggle.setAttribute('aria-expanded','true');document.body.classList.add('ux-drawer-open');document.body.style.top=(-_drawerScrollY)+'px';drawerSession=uxDialogSession(sidebar,{onEscape:close,initialFocus:innerWidth<=900?false:'#uxNavSearch'})};
  toggle.onclick=()=>sidebar.classList.contains('ux-open')?close():open();scrim.onclick=close;
  /* 抽屉里给一个明确可见的关闭入口：手机端不能只靠「点右侧遮罩」，微信 WebView
     里用户常常不知道那块半透明区域能点（截图里只有一个浏览器级的 X）。 */
  const drawerClose=document.createElement('button');
  drawerClose.type='button';drawerClose.className='ux-drawer-close';
  drawerClose.setAttribute('aria-label','关闭导航菜单');
  drawerClose.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  sidebar.insertBefore(drawerClose,sidebar.firstChild);
  drawerClose.onclick=close;
  const searchBox=workspace.querySelector('.workspace-search'),tools=workspace.querySelector('.workspace-tools');
  const placeSearch=()=>{if(innerWidth<=900){sidebar.insertBefore(searchBox,nav);sidebar.inert=!sidebar.classList.contains('ux-open')}else{close();sidebar.inert=false;tools.prepend(searchBox)}};
  placeSearch();window.addEventListener('resize',placeSearch);
  /* 2026-11-14 修复（手机端导航点击无响应的根因）：placeSearch() 在窄屏把搜索框移进
     sidebar，此时 workspace.querySelector('#uxNavSearch') 返回 null → 下面 addEventListener
     抛 TypeError → enableNavigation 中断，后续「点导航项关抽屉+切视图」「Esc 关抽屉」
     「登出绑定」全部失效 —— 手机上点菜单没反应的根源。改为 document 级查找，
     无论搜索框此刻在 workspace 还是 sidebar 都能命中。 */
  const search=document.querySelector('#uxNavSearch');if(search)search.addEventListener('input',()=>{let found=0;const needle=search.value.trim().toLowerCase();for(const b of buttons){const match=b.textContent.toLowerCase().includes(needle);b.hidden=!match;found+=match?1:0}for(const g of nav.querySelectorAll('.nav-group')){g.hidden=![...g.querySelectorAll('button')].some(b=>!b.hidden)}nav.querySelector('.ux-nav-empty')?.remove();if(!found){const empty=document.createElement('div');empty.className='ux-nav-empty';empty.textContent='没有匹配的功能入口';nav.appendChild(empty)}});
  /* 有弹窗打开时 Esc 归弹窗层处理（shared.js 的 uxDialogSession 会在自己那一层
     stopPropagation）。这里只负责关闭移动端导航抽屉，别抢 Esc。 */
  const overlayOpen=()=>!!document.querySelector('.ux-overlay,.modal.show');
  document.addEventListener('keydown',e=>{const t=e.target;if(e.key==='Escape'){if(!overlayOpen()){close();search.blur()}}if(e.key==='/'&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!['INPUT','TEXTAREA','SELECT'].includes(t.tagName)&&!document.querySelector('.ux-overlay')){e.preventDefault();if(innerWidth<=900){open()}search.focus()}});
  for(const b of buttons){b.addEventListener('click',()=>{if(b.dataset.view==='settingsHub'){if(typeof openSettingsHub==='function')openSettingsHub();return;}const label=b.querySelector('.nav-label')?.textContent||b.textContent;workspace.querySelector('#uxCurrentView').textContent=leafLabel[b.dataset.view]||label;buttons.forEach(x=>x.removeAttribute('aria-current'));b.setAttribute('aria-current','page');history.replaceState(null,'',location.pathname+location.search+'#'+b.dataset.view);close()});}
  const hash=location.hash.slice(1);if(hash&&byId.has(hash)){byId.get(hash).click()}else{const active=buttons.find(b=>b.classList.contains('active'));active?.setAttribute('aria-current','page')}
  const logout=document.getElementById('uxLogout');if(logout&&(document.cookie.includes('clubos_csrf=')||(()=>{try{return !!localStorage.getItem('clubos_token')}catch(e){return false}})())){logout.hidden=false;logout.onclick=async()=>{try{await api('/api/auth/logout',{method:'POST'})}finally{try{localStorage.removeItem('clubos_token')}catch(e){};const _sc=new URLSearchParams(location.search).get('sharecode');location.href='/login'+(_sc?('?sharecode='+encodeURIComponent(_sc)):'')}}}
  // v0.25 attached a floating logout. Replace it with the workspace action.
  document.querySelectorAll('body > button').forEach(b=>{if(b.textContent.trim()==='退出登录')b.remove()});
 }
 function enhanceWeb(){if(page!=='web')return;document.querySelectorAll('.web-nav button').forEach(b=>b.setAttribute('aria-label',b.textContent.trim()));const heading=document.querySelector('#wactivities .web-card h2');if(heading)heading.textContent='下一场冒险，从这里开始。';const webTop=document.querySelector('.web-top');webTop?.setAttribute('role','banner');document.querySelector('.web-nav')?.setAttribute('aria-label','用户主要导航');}
 document.addEventListener('DOMContentLoaded',()=>{enableNavigation();enhanceWeb()});
// Validated, accessible business form. Data is sent by existing authenticated api() only.
/* 原生 <select> 下拉填充（支持 optgroup 分组）：给 uxForm 的 type:'dropdown' 用。
   options 可以是扁平 [{value,label}]，也可以是分组 [{group,options:[...]}] 混排；
   第一项「不指定」这类扁平项直接渲染为 <option>，带 group 的项渲染为 <optgroup>。
   selected 命中不到时浏览器自动选中第一项（对 scopeRef 来说就是回落到「不指定」），
   所以用旧值重绘时若一级范围切换导致旧值已不在新选项里，会自然回落、不卡死。 */
function uxFillSelect(sel,options,selected){
  sel.innerHTML='';
  const addOpt=(o)=>{const opt=document.createElement('option');const v=(o.value===undefined||o.value===null)?'':String(o.value);opt.value=v;opt.textContent=(o.label===undefined||o.label===null)?String(o.value):String(o.label);if(v===String(selected))opt.selected=true;sel.appendChild(opt)};
  for(const o of (options||[])){
    if(o&&o.group&&Array.isArray(o.options)&&o.options.length){
      const og=document.createElement('optgroup');og.label=o.group;
      for(const c of o.options){const opt=document.createElement('option');const v=(c.value===undefined||c.value===null)?'':String(c.value);opt.value=v;opt.textContent=(c.label===undefined||c.label===null)?String(c.value):String(c.label);if(v===String(selected))opt.selected=true;og.appendChild(opt)}
      sel.appendChild(og);
    }else if(o&&!o.group){addOpt(o)}
  }
}
/* 选项签名：扁平与分组统一算；repaintOptions 用它判断要不要重绘。 */
function uxOptionSig(opts){
  return JSON.stringify((opts||[]).map(o=>{
    if(o&&o.group)return ['__g',o.group,(o.options||[]).map(c=>[String(c.value),String(c.label==null?c.value:c.label)])];
    return [String(o.value),String(o.label==null?o.value:o.label)];
  }));
}
window.uxForm=function({title,subtitle='',fields=[],hint='',submitText='确认',wide=false,steps='',danger=false,nested=null}={}){return new Promise(resolve=>{
  let settled=false,closed=false,session=null;
  /* P2-1：由弹层内部触发的算嵌套（详情里点「编辑」），页面按钮触发的算根弹层。 */
  const isNested=(nested===null)?uxOverlayNested():!!nested;
  const teardown=()=>{if(closed)return;closed=true;session&&session.release();el.remove();uxUnregisterOverlay(el)};
  /* hold=true 用于「提交」路径：弹窗不再同帧关闭，而是保留到紧随其后的写请求落定（与 shared.js 的
     showForm/showConfirm 同一套 _holdDialogUntilIdle 语义），用户才看得到"已提交"的反馈。 */
  const finish=(v,hold)=>{if(settled)return;settled=true;if(hold){_holdDialogUntilIdle(el,el.querySelector('.ux-submit'),teardown)}else{teardown()}resolve(v)};
  /* P2-1：单例替换 / 嵌套层被顶掉时走这里；已提交（settled）时只拆 DOM，不重复 resolve。 */
  const forceClose=()=>{if(!settled){settled=true;resolve(null)};teardown()};
  const el=document.createElement('div');el.className='ux-overlay';el.uxClose=forceClose;el.innerHTML='<div class="ux-dialog'+(wide?' wide':'')+'" role="dialog" aria-modal="true" aria-labelledby="uxDialogTitle"><div class="ux-dialog-head"><div>'+(steps?'<div class="ux-wizard-steps"><b>'+esc(steps)+'</b></div>':'<div class="eyebrow">CLUBOS / BUSINESS ACTION</div>')+'<h2 id="uxDialogTitle">'+esc(title)+'</h2>'+(subtitle?'<p>'+esc(subtitle)+'</p>':'')+'</div><button class="x" type="button" aria-label="关闭表单">×</button></div><form novalidate><div class="ux-dialog-body">'+(hint?'<div class="ux-help">'+esc(hint)+'</div>':'')+'<div class="ux-fields-2" id="uxFields"></div><div class="ux-inline-error" role="alert" hidden></div></div><div class="ux-dialog-foot"><button type="button" class="btn ghost ux-cancel">取消</button><button type="submit" class="btn ux-submit'+(danger?' danger':'')+'">'+esc(submitText)+'</button></div></form></div>';
  const grid=el.querySelector('#uxFields');fields.forEach((f,i)=>{const box=document.createElement('div');box.className='ux-field';f._box=box;if(f.full)box.style.gridColumn='1/-1';const id='uxf'+i;const label=document.createElement('label');label.htmlFor=id;label.textContent=f.label||f.name;if(f.required){const em=document.createElement('em');em.textContent=' *';label.appendChild(em)}box.appendChild(label);let inp;
  if(f.type==='select'){
    /* #830：下拉改为直接点选。控件内保留同名 hidden input 承接取值，
       form.elements.namedItem(f.name) 的读法一行都不用改。 */
    inp=document.createElement('div');inp.className='ux-choice-host';
    inp.innerHTML=uxChoiceHtml({id:id,name:f.name,value:f.value,options:f.options||[]});
    const node=inp.querySelector('input,select');
    inp._collect=()=>node?node.value:'';
    f._el=inp;box.appendChild(inp);
  }
  else if(f.type==='dropdown'){
    /* 原生 <select> 下拉：用于选项数量大（几十上百条活动 / 营地）或需要分组（optgroup）的场景，
       不再退化为「圆点 radio」（uxChoiceHtml 在 ≤8 项时铺成 radio，多到 100 条活动时根本放不下）。
       取值节点即 select 自身，form.elements.namedItem(f.name) 直接读到，提交 / 联动无需改动。 */
    const sel=document.createElement('select');
    sel.id=id;sel.name=f.name;sel.className='ux-select-native';
    if(f.required)sel.required=true;
    uxFillSelect(sel,f.options||[],f.value);
    sel._collect=()=>sel.value;
    inp=sel;f._el=inp;box.appendChild(inp);
  }
  else if(f.type==='checkboxes'){
    /* 2026-12-02 UI10-2：多选芯片组（购买会员卡自定义送礼券等多选场景）。
       取值是同名 hidden input（逗号分隔的 value），form.elements.namedItem 照常读到，
       提交 / 校验 / when 显隐联动全部复用现有机制，零特判。 */
    inp=document.createElement('div');inp.className='ux-checks';
    const picked=new Set(String(f.value==null?'':f.value).split(',').map(s=>s.trim()).filter(Boolean));
    const hid=document.createElement('input');hid.type='hidden';hid.name=f.name;hid.value=[...picked].join(',');
    inp.appendChild(hid);
    (f.options||[]).forEach(o=>{
      const b=document.createElement('button');b.type='button';b.className='ux-check';
      const on=picked.has(String(o.value));
      b.classList.toggle('on',on);b.setAttribute('aria-pressed',on?'true':'false');
      b.innerHTML='<span class="ux-check__mark"></span>'+esc(o.label||o.value);
      b.onclick=()=>{const v=String(o.value);
        if(picked.has(v)){picked.delete(v);b.classList.remove('on');b.setAttribute('aria-pressed','false')}
        else{picked.add(v);b.classList.add('on');b.setAttribute('aria-pressed','true')}
        hid.value=[...picked].join(',');
        hid.dispatchEvent(new Event('input',{bubbles:true}));hid.dispatchEvent(new Event('change',{bubbles:true}))};
      inp.appendChild(b);
    });
    f._el=inp;box.appendChild(inp);
  }
  else if(f.type==='textarea'){inp=document.createElement('textarea')}
  /* 2026-11-26：图片路径字段 = 可手填 /static/uploads/... 路径，也可一键本地上传。
     上传走俱乐部已有的 /biz-section/image（落 uploads/{club}/biz，返回公开可用的 url），
     不会把 base64 塞进数据库；uxForm 的取值仍由内部 text input 的 name 承接。 */
  else if(f.type==='imagepath'){
    inp=document.createElement('div');
    inp.style.cssText='display:flex;gap:8px;align-items:center';
    inp.innerHTML='<input type="text" autocomplete="off"><button type="button" class="btn ghost">本地上传</button><input type="file" accept="image/*" style="display:none">';
    const text=inp.querySelector('input[type=text]'),file=inp.querySelector('input[type=file]'),btn=inp.querySelector('button');
    btn.style.cssText='flex:0 0 auto';
    text.id=id;text.name=f.name;
    if(f.value!==undefined&&f.value!==null)text.value=f.value;
    if(f.placeholder)text.placeholder=f.placeholder;
    if(f.required)text.required=true;
    btn.addEventListener('click',()=>file.click());
    file.addEventListener('change',async()=>{
      const picked=file.files&&file.files[0];if(!picked)return;
      const fd=new FormData();fd.append('file',picked);
      btn.disabled=true;btn.textContent='上传中…';
      try{
        const r=await api(`/api/club/${CLUB}/biz-section/image`,{method:'POST',body:fd})||{};
        text.value=String(r.url||r.preview||'');
        toast('图片已上传');
      }catch(err){toast((err&&err.message)||'图片上传失败')}
      btn.disabled=false;btn.textContent='本地上传';file.value='';
    });
    inp._collect=()=>text.value;
    inp._focus=text;
    f._el=inp;box.appendChild(inp);
  }
  else if(f.type==='datetime'){
    /* 日期/时间点选（原生 date+time，可点击选择）＋ 常用时间胶囊 ＋ 实时自然语言预览。
       取值返回「YYYY-MM-DD HH:mm」，与后端团期 start_at 接受的文本格式一致。 */
    inp=document.createElement('div');inp.className='ux-datetime';
    const chips=(Array.isArray(f.timeChips)&&f.timeChips.length)?f.timeChips:['07:00','08:00','09:00','14:00','18:00','19:00'];
    inp.innerHTML='<div class="ux-dt-row"><input type="date" class="ux-dt-date"><input type="time" class="ux-dt-time"></div><div class="ux-dt-chips" role="group" aria-label="常用出发时间"></div><div class="ux-dt-preview" aria-live="polite"></div>';
    const dEl=inp.querySelector('.ux-dt-date'),tEl=inp.querySelector('.ux-dt-time'),pEl=inp.querySelector('.ux-dt-preview'),cBox=inp.querySelector('.ux-dt-chips');
    const fmt=()=>{const d=dEl.value,t=tEl.value;pEl.textContent='';if(!d||!t)return;const dt=new Date(d+'T'+t);if(isNaN(dt.getTime()))return;const wd=['周日','周一','周二','周三','周四','周五','周六'][dt.getDay()];pEl.textContent=dt.getFullYear()+'年'+(dt.getMonth()+1)+'月'+dt.getDate()+'日 '+wd+' '+t};
    for(const tt of chips){const b=document.createElement('button');b.type='button';b.className='ux-chip';b.textContent=tt;b.addEventListener('click',()=>{tEl.value=tt;cBox.querySelectorAll('.ux-chip').forEach(x=>x.classList.toggle('active',x===b));fmt()});cBox.appendChild(b)}
    dEl.addEventListener('input',fmt);tEl.addEventListener('input',fmt);
    const m=/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(f.value||'');
    if(m){dEl.value=m[1];tEl.value=m[2]}else{const n=new Date();dEl.value=n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0')+'-'+String(n.getDate()).padStart(2,'0');tEl.value=f.defaultTime||'08:00'}
    dEl.id=id;dEl.setAttribute('aria-label',(f.label||'日期')+' 日期');tEl.setAttribute('aria-label',(f.label||'时间')+' 时间');if(f.required){dEl.required=true;tEl.required=true}
    fmt();inp._collect=()=>{const d=dEl.value,t=tEl.value;return (d&&t)?(d+' '+t):''};inp._focus=dEl;f._el=inp;box.appendChild(inp);
  }
  else{inp=document.createElement('input');inp.type=f.type||'text';if(f.min!==undefined)inp.min=f.min;if(f.max!==undefined)inp.max=f.max;if(f.step!==undefined)inp.step=f.step}
  if(f.type!=='datetime'&&f.type!=='select'&&f.type!=='dropdown'&&f.type!=='imagepath'&&f.type!=='checkboxes'){
    inp.id=id;inp.name=f.name;if(f.value!==undefined&&f.value!==null)inp.value=f.value;if(f.placeholder)inp.placeholder=f.placeholder;if(f.required)inp.required=true;if(f.maxLength)inp.maxLength=f.maxLength;if(f.readonly)inp.readOnly=true;box.appendChild(inp);
  }
  if(f.help||f.helpFn){const small=document.createElement('small');small.textContent=f.help||'';f._helpEl=small;box.appendChild(small)}grid.appendChild(box)});
  const form=el.querySelector('form'),error=el.querySelector('.ux-inline-error');
  /* ===== P2-2 / P2-4：字段联动（条件显隐、说明随选、二级对象级联）=====
     f.when      → 函数(all) 或 {field:'mode',in:['fixed']}；不满足时整行隐藏且不参与校验
     f.helpFn    → 函数(all)，返回当前选项的一句适用说明（写在字段下方 <small>）
     f.optionsFn → 函数(all)，返回新的 options；选项签名变化时才重绘控件，
                   避免每敲一个字就把用户正在操作的 select 重建一遍
     三种能力共用同一份 readAll() 快照；uxChoiceSet 会补发 input/change，联动天然生效。 */
  function readAll(){const out={};for(const f of fields){
    if(f.type==='datetime'){out[f.name]=f._el?f._el._collect():'';continue}
    const n=form.elements.namedItem(f.name);out[f.name]=n?String(n.value):'';
  }return out}
  function fieldVisible(f,all){
    if(!f.when)return true;
    if(typeof f.when==='function')return !!f.when(all);
    const v=String(all[f.when.field]??'');
    return (f.when.in||[]).map(String).indexOf(v)>=0;
  }
  function repaintOptions(f,all){
    if(!f.optionsFn||!f._el)return;
    const opts=f.optionsFn(all)||[];
    const sig=uxOptionSig(opts);
    if(f._optSig===sig)return;
    f._optSig=sig;
    if(f.type==='dropdown'){uxFillSelect(f._el,opts,f._el.value);return;}
    const host=f._el,old=host.querySelector('input,select');
    const keep=old?String(old.value):'',name=old?old.name:f.name,id=old?old.id:('uxfo_'+f.name);
    host.innerHTML=uxChoiceHtml({id,name,value:keep,options:opts});
    const node=host.querySelector('input,select');
    host._collect=()=>node?node.value:'';
  }
  function syncFields(){
    const all=readAll();
    for(const f of fields){
      if(f.when&&f._box){const vis=fieldVisible(f,all);f._hidden=!vis;f._box.hidden=!vis;f._box.style.display=vis?'':'none'}
      if(f._helpEl&&f.helpFn)f._helpEl.textContent=String(f.helpFn(all)||'');
      if(f.optionsFn)repaintOptions(f,all);
    }
  }
  syncFields();
  const invalid=(node,msg)=>{error.textContent=msg;error.hidden=false;node.setAttribute('aria-invalid','true');
    /* 点选控件的取值节点是 hidden input（不可聚焦），报错时把焦点交给对应圆点行。 */
    if(node&&node.type==='hidden'){const w=node.closest('.ux-choice');const c=w&&w.querySelector('.ux-choice__opt');if(c){c.focus();return}}
    node.focus()};
  form.addEventListener('input',e=>{if(e.target instanceof HTMLElement)e.target.removeAttribute('aria-invalid');error.hidden=true;syncFields()});
  form.addEventListener('change',syncFields);
  /* 单行输入里的 Enter 不再直接提交表单（2026-10-09 用户反馈「这个界面填写价格时老是跳回到详情」）。
     uxForm 用的是真实 <form>，浏览器默认行为是「任一单行 input 里按 Enter 就 submit」→ 校验通过便保存并关闭弹窗
     （团期弹窗随后还会 openActivity() 跳回活动详情）。用户填完一格敲 Enter 本意只是「接着填下一格」，不该被提交打断。
     这里把 Enter 改成「焦点前进到下一个字段」，提交只认显式点击「保存」按钮；textarea 的 Enter 是换行、
     按钮上的 Enter 仍等同点击（保证键盘可达性）。 */
  form.addEventListener('keydown',e=>{
    if(e.key!=='Enter')return;
    const t=e.target;if(!t)return;
    if(t.tagName==='TEXTAREA'||t.tagName==='BUTTON'||t.type==='submit')return;
    e.preventDefault();
    const fs=[...el.querySelectorAll('button:not([disabled]),input:not([type=hidden]):not([disabled]),textarea:not([disabled]),select:not([disabled])')].filter(n=>n.offsetParent!==null);
    const i=fs.indexOf(t);if(i>=0&&i<fs.length-1)fs[i+1].focus();
  });
  form.onsubmit=e=>{e.preventDefault();error.hidden=true;syncFields();const data={};for(const f of fields){
   /* P2-2：被联动隐藏的字段不参与必填 / 数值 / 自定义校验，也不把旧值带进提交数据。 */
   if(f._hidden){data[f.name]='';continue}
   if(f.type==='datetime'){const v=f._el?f._el._collect():'';if(f.required&&!v){invalid((f._el&&f._el._focus)||f._el,'请选择「'+(f.label||f.name)+'」的日期和时间');return}data[f.name]=v;continue}
   const node=form.elements.namedItem(f.name);const raw=node.value.trim();if(f.required&&!raw){invalid(node,'请填写「'+f.label+'」');return}if(f.type==='number'&&raw){const n=Number(raw);if(!Number.isFinite(n)||(f.min!==undefined&&n<Number(f.min))||(f.max!==undefined&&n>Number(f.max))||node.validity.stepMismatch){invalid(node,'「'+f.label+'」不在允许范围内或不符合数量精度');return}data[f.name]=n}else data[f.name]=raw;}
   for(const f of fields){if(f._hidden)continue;if(f.validate){const msg=f.validate(data[f.name],data);if(msg){invalid(form.elements.namedItem(f.name)||(f._el&&f._el._focus),msg);return}}}finish(data,true)};
  el.querySelector('.x').onclick=()=>finish(null);el.querySelector('.ux-cancel').onclick=()=>finish(null);el.onclick=e=>{if(e.target===el)finish(null)};
  document.body.appendChild(el);
  uxRegisterOverlay(el,isNested);
  /* P2-1：Esc / Tab 焦点圈闭 / 背景滚动锁统一交给 uxDialogSession 的引用计数，
     不再各自 addEventListener + 直接写 body.style.overflow（多弹层时会互相解锁）。 */
  session=uxDialogSession(el,{onEscape:()=>finish(null),initialFocus:'input:not([type=hidden]):not([type=file]),select,textarea,.x'});
 })};
 window.uxConfirm=async function({title='确认操作',message,confirmText='确认',danger=false}){const result=await uxForm({title,hint:message,fields:[],submitText:confirmText,danger});return result!==null};
 /* e.message 可能是对象（后端 detail 是数组/对象时），原样塞给 toast 会印出
    [object Object]（用户 2026-10-06 截图实证）。统一交给 toast 归一。 */
 window.uxTask=async function(fn){try{return await fn()}catch(e){toast((e&&e.message)||e||'操作未完成');return null}};
})();
