navInit();window.onView=v=>{if(v==='staff')loadPlatformStaff();if(v==='clubs')loadClubs();if(v==='ai-config')loadAiProviders();if(v==='ppoints'){loadPointPolicy();loadGearMallAdmin();}if(v==='pmall'||v==='pmall-items'||v==='pmall-reds')loadGearMallAdmin();if(v==='pbenefits'){try{loadPlatformCoupons()}catch(e){}}if(v==='products'){loadProducts();loadVisibilityRequests()}if(v==='warehouse')loadWarehouse();if(v==='costbom')loadCostBom();if(v==='orders')loadOrders();if(v==='aftersales')loadAfterSales();if(v==='commissions')loadCommissions();if(v==='pksettle')loadPeaktraceSettlement();if(v==='supp-po'||v==='supp-move'||v==='supp-return')loadSupplyChain();if(v==='an-pending'||v==='an-health'||v==='an-biz'){loadAnalytics();loadPendingListing()}if(v==='fin-settle'||v==='fin-profit')loadFinance();if(v==='credits-acct'||v==='credits-plans'||v==='credits-topup')loadCredits()};
/* logo 裂图兜底用事件委托绑一次（俱乐部表整块重渲染，逐个绑 onerror 会漏）。 */
document.addEventListener('error',platLogoFallback,true);
async function dash(){let d=await api('/api/platform/dashboard'),ai=d.aiBilling||{};$('#pMetrics').innerHTML=[['入驻俱乐部',d.clubs],['活跃俱乐部',d.activeClubs],['本月积分收入',money(ai.cashRevenueCny||0)],['装备GMV',money(d.gearGMV)]].map(x=>`<div class="stat-tile"><div class="k">${x[0]}</div><div class="v">${x[1]}</div></div>`).join('');loadPlatformAttention()}
/* 工作台「待处理事项」：俱乐部提交的入驻申请 / 上下架申请、待处理的售后工单、待发货的
   装备订单，在总平台没有统一入口时只能逐个进对应页面翻。这里把它们汇总到工作台一张卡上，
   每项点击直接跳到对应视图 —— 复用已有的只读列表接口，按业务状态聚合，不做任何写操作。 */
function pgo(v){document.querySelector('.nav button[data-view="'+v+'"]')?.click()}
/* OBS-02：空态首次引导。只给「下一步动作」一个就地按钮，不恢复常驻说明文案；
   CTA 复用已存在的创建函数 / pgo() 跳转，保证按钮真能点。状态型空态（无待办/无预警）不加 CTA。 */
function platEmpty(text,ctaLabel,ctaAction){
  const cta=ctaLabel?`<button class="btn secondary sm" onclick="${ctaAction}">${esc(ctaLabel)}</button>`:'';
  return `<div class="empty plat-empty">${esc(text)}${cta}</div>`;
}
async function loadPlatformAttention(){
  const box=$('#platformAttention'); if(!box)return;
  box.innerHTML='<div class="sub">正在汇总待处理事项…</div>';
  try{
    const [clubs,reqs,as,orders]=await Promise.all([
      api('/api/platform/clubs'),
      api('/api/platform/product-visibility-requests'),
      api('/api/platform/after-sales'),
      api('/api/platform/orders')
    ]);
    const pendClubs=(clubs||[]).filter(x=>x.status==='pending').length;
    const pendReq=(reqs||[]).filter(x=>x.status==='pending').length;
    const AS_ACTION=['pending_review','return_in_transit','approved_pending_refund','exchange_pending_shipment'];
    const pendAS=(as||[]).filter(x=>AS_ACTION.includes(String(x.status||''))).length;
    const ship=(orders||[]).filter(x=>x.status==='paid'&&!(x.tracking_no)).length;
    const items=[];
    if(pendClubs)items.push({n:pendClubs,t:'待审俱乐部',go:'clubs',h:'入驻申请待审核'});
    if(pendReq)items.push({n:pendReq,t:'待审上下架',go:'products',h:'俱乐部商品上架申请'});
    if(pendAS)items.push({n:pendAS,t:'待审售后',go:'aftersales',h:'售后工单待处理'});
    if(ship)items.push({n:ship,t:'待发货订单',go:'orders',h:'装备订单待发货'});
    box.innerHTML=items.length
      ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px">`+items.map(i=>`<div style="border:1px solid #d8e3dd;border-radius:14px;padding:14px;cursor:pointer;background:#fff" role="button" tabindex="0" onclick="pgo('${i.go}')"><div style="font-size:26px;font-weight:800;color:#1f7a4d">${i.n}</div><div style="font-weight:600;margin-top:2px">${esc(i.t)}</div><div style="font-size:12px;color:#6b7f76;margin-top:3px">${esc(i.h)}</div><div style="font-size:12px;color:#1f7a4d;margin-top:8px">去处理 ›</div></div>`).join('')+`</div>`
      : platEmpty('暂无待处理事项。');
  }catch(e){box.innerHTML=`<div class="notice warn">待处理事项加载失败：${esc(e.message)}</div>`}
}
async function loadClubs(){try{skel('#clubRows',4);loadApplications();let [a,cr]=await Promise.all([api('/api/platform/clubs'),api('/api/platform/commission-rates').catch(()=>null)]);
  window.__platClubs=(Array.isArray(a)?a:(a&&a.items)||[]);
  const rateMap={};((cr&&cr.clubs)||[]).forEach(x=>rateMap[x.clubId]=x);
  const defPct=Number((cr&&cr.productDefaultRatePercent)||8);$('#clubRows').innerHTML=a.map(x=>`<tr><td><div class="plat-club-cell"><span class="plat-club-logo">${clubLogoHtml(x)}</span><span><strong>${esc(x.name)}</strong>${x.source==='website'?' <span class="tag">官网申请</span>':''}<div class="sub">${esc(x.city||'')} ${esc(x.contact_name||'')} ${esc(x.contact_phone||'')}</div></span></div></td><td>${esc(x.subscription_plan==='trial'?'体验':(x.subscription_plan||x.plan||'—'))}<div class="sub">${esc(enumCn(x.subscription_status,'未开通'))}</div></td><td><span class="tag ${x.status==='pending'||x.status==='disabled'?'orange':''}">${esc(enumCn(x.status))}</span></td><td>${(()=>{const r=rateMap[x.id];if(!r)return '<span class="sub">—</span>';
   const pct=Number(r.ratePercent||0);const own=!!r.hasClubOverride;
   const dis=!r.enabled;
   return `<div class="plat-rate-cell"><strong>${dis?'0':pct}%</strong>${own?'<span class="tag">已单独设定</span>':'<span class="sub">商品上限</span>'}${dis?'<span class="tag orange">已停发</span>':''}${own?`<div class="sub">商品上限 ${Number(r.productRatePercent||defPct)}%</div>`:''}</div>`})()}</td><td><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn ghost sm" onclick="setClubCommissionRate(${x.id})">佣金率</button></div></td><td><div class="plat-credits-cell"><strong>${x.ai_credits}</strong>${Number(x.ai_credit_debt||0)>0?`<div class="sub">欠账 ${x.ai_credit_debt}</div>`:''}<div class="plat-credits-ops"><button class="btn ghost sm" title="扣减 100 积分" onclick="quickCredits(${x.id},-100)">−100</button><button class="btn ghost sm" title="增加 100 积分" onclick="quickCredits(${x.id},100)">+100</button><button class="btn ghost sm" onclick="adjust(${x.id})">调整</button></div></div></td><td><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn ghost sm" onclick="openClubDetail(${x.id})">详情</button><button class="btn secondary" onclick="clubStatus(${x.id},'${x.status==='active'?'disabled':'active'}')">${x.status==='active'?'停用':'启用'}</button><button class="btn ghost" onclick="assignPlan(${x.id})">套餐</button>${x.status==='pending'?`<button class="btn ghost" onclick="clubStatus(${x.id},'rejected')">拒绝</button>`:''}</div></td></tr>`).join('')}catch(e){loaderError('#clubRows',e,'loadClubs 加载失败')}}

/* ── 官网申请明细（2026-10-26）────────────────────────────────────
   官网「申请体验」表单经 server.js 代理写入 clubs 表（source='website'），
   平台手动「新增入驻」是 source='platform'。这里给「官网申请明细」面板
   出数据：状态统计 chips + 待处理排最前的明细表，审核动作复用 clubStatus /
   assignPlan（它们完成后调 loadClubs()，联动刷新明细）。 */
let applyState={status:'all'},applyCache=[],applyStats={};
async function loadApplications(){try{
  const r=await api('/api/platform/club-applications?status='+applyState.status);
  applyCache=Array.isArray(r.items)?r.items:[];applyStats=r.stats||{};
  renderApplications();
}catch(e){loaderError('#applyRows',e,'申请明细加载失败')}}
function applyFilterSet(st){
  applyState.status=st;
  document.querySelectorAll('#applyFilters [data-af]').forEach(b=>b.classList.toggle('is-on',b.getAttribute('data-af')===st));
  loadApplications();
}
function renderApplications(){
  const s=applyStats||{};
  $('#applyStats').innerHTML=[['pending','待处理'],['active','已启用'],['rejected','已拒绝'],['disabled','已停用']]
    .map(x=>`<span class="plat-apply-stat${s[x[0]]?'':' is-zero'}">${x[1]} <b>${s[x[0]]||0}</b></span>`).join('');
  $('#applyRows').innerHTML=(applyCache||[]).map(x=>`<tr>
    <td><div class="plat-club-cell"><span class="plat-club-logo">${clubLogoHtml(x)}</span><span><strong>${esc(x.name)}</strong><div class="sub">${esc(x.city||'')}</div></span></div></td>
    <td>${esc(x.contact_name||'—')}<div class="sub">${esc(x.contact_phone||'')}</div></td>
    <td class="plat-apply-note" title="${esc(x.application_note||'')}">${esc(x.application_note||'—')}</td>
    <td>${x.source==='website'?'<span class="tag">官网申请</span>':'<span class="sub">平台新增</span>'}</td>
    <td><span class="tag ${x.status==='pending'||x.status==='disabled'?'orange':''}">${esc(enumCn(x.status))}</span></td>
    <td class="sub">${esc(String(x.created_at||'').slice(0,16).replace('T',' '))}</td>
    <td><div style="display:flex;gap:6px;flex-wrap:wrap">
      ${x.status==='pending'?`<button class="btn secondary sm" onclick="openApplicationReview(${x.id})">审核</button>`:''}
      ${x.status==='active'?`<button class="btn ghost sm" onclick="assignPlan(${x.id})">套餐</button><button class="btn ghost sm" onclick="clubStatus(${x.id},'disabled')">停用</button>`:''}
      ${x.status==='disabled'?`<button class="btn secondary sm" onclick="clubStatus(${x.id},'active')">启用</button>`:''}
    </div></td></tr>`).join('')||'<tr><td colspan="7" class="empty">暂无申请记录</td></tr>';
}
/* 入驻申请审核详情（2026-11-03）：此前待处理行一键「启用」，运营连申请人的
   联系方式/申请说明都看不到就放行了。现在必须先点「审核」弹出完整资料，
   确认无误再「通过并开通体验」或「拒绝」（拒绝沿用原流程，必填原因）。
   通过时带 assignTrial:true —— 后端自动开通体验套餐（100 积分 · 3 天 ·
   无装备折扣/无装备积分 · 仅基础功能），前端不再单独走套餐分配。 */
function openApplicationReview(id){
  const x=(applyCache||[]).find(v=>v.id===id);if(!x)return;
  const row=(k,v)=>`<div style="display:flex;gap:12px;padding:7px 0;border-bottom:1px dashed #e3ebe6"><span style="width:80px;flex:none;color:#6b7f76;font-size:12px;padding-top:1px">${k}</span><span style="flex:1;min-width:0;word-break:break-all">${v||'—'}</span></div>`;
  const ov=uxDialog({title:'入驻申请审核',desc:`申请编号 #${x.id} · ${x.source==='website'?'官网申请':'平台新增'}`,wide:true,
    body:`<div style="font-size:13px">${row('俱乐部名称',esc(x.name))}${row('联系人',esc(x.contact_name))}${row('手机号',esc(x.contact_phone))}${row('邮箱',esc(x.contact_email))}${row('主营城市',esc(x.city))}${row('申请说明',esc(x.application_note))}${row('申请时间',esc(String(x.created_at||'').slice(0,16).replace('T',' ')))}</div>
      <div class="ux-field" style="margin-top:14px"><label for="rvAcct">后台登录账户名 <em>*</em></label><input id="rvAcct" type="text" value="${esc(x.contact_phone||'')}" placeholder="约定用联系人手机号作账户名" autocomplete="off"><small>默认取联系人手机号，可手动修改；该名称用于老板登录后台，通过后仍可在俱乐部明细里改。</small></div>
      <div class="notice" style="margin-top:12px">通过后自动开通<strong>体验套餐</strong>：100 积分 · 3 天体验期 · 无装备折扣 / 无装备积分抵用 · 仅基础功能。之后可在「套餐」里为它升级正式套餐；账户密码与使用说明将发送到上面填写的邮箱。</div>`,
    foot:`<button class="btn ghost" type="button" data-act="reject">拒绝</button><button class="btn secondary" type="button" data-act="approve">通过并开通体验</button>`});
  ov.querySelector('[data-act="reject"]').onclick=()=>{ov.uxClose();clubStatus(x.id,'rejected')};
  ov.querySelector('[data-act="approve"]').onclick=async ev=>{
    const acct=(ov.querySelector('#rvAcct')?.value||'').trim();
    if(!acct){showAlert({title:'请填写账户名',message:'后台登录账户名不能为空，约定用联系人手机号。'});return}
    const btn=ev.currentTarget;btn.disabled=true;btn.textContent='开通中…';
    try{
      const r=await api(`/api/platform/clubs/${x.id}/status`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'active',assignTrial:true,accountUsername:acct})});
      ov.uxClose();loadClubs();dash();
      if(r&&r.account&&r.account.password){showClubCredentials(x.name,r.account)}else{toast('已通过审核，体验套餐已开通（3 天期 · 100 积分）')}
    }catch(e){btn.disabled=false;btn.textContent='通过并开通体验';showAlert({title:'审核通过失败',message:e.message})}
  };
}

/* 俱乐部明细查看（2026-11-03）：审核通过后在「俱乐部明细」列表点「详情」即可回看
   全部资料与联系方式 —— 解决「审核后看不到联系方式和俱乐部信息」的问题。 */
function openClubDetail(id){
  const x=(window.__platClubs||[]).find(v=>v.id===id);if(!x)return;
  const row=(k,v)=>`<div style="display:flex;gap:12px;padding:7px 0;border-bottom:1px dashed #e3ebe6"><span style="width:84px;flex:none;color:#6b7f76;font-size:12px;padding-top:1px">${k}</span><span style="flex:1;min-width:0;word-break:break-all">${v||'—'}</span></div>`;
  const acctRow=row('登录账户（账户号）',`${esc(x.account_username||'—')} <button type="button" class="btn ghost sm" data-act="account" style="margin-left:6px">修改账户名/密码</button>`);
  const ov=uxDialog({title:'俱乐部明细',desc:`#${x.id} · ${x.source==='website'?'官网申请':'平台新增'}`,wide:true,
    body:`<div style="font-size:13px">${row('俱乐部名称',esc(x.name))}${row('状态',esc(enumCn(x.status)))}${row('套餐',esc((x.subscription_plan==='trial'?'体验':(x.subscription_plan||x.plan||'—')))+' / '+enumCn(x.subscription_status,'未开通'))}${acctRow}${row('公司名称',esc(x.company_name))}${row('法人',esc(x.legal_person))}${row('公司地址',esc(x.company_address))}${row('联系人',esc(x.contact_name))}${row('手机号',esc(x.contact_phone))}${row('邮箱',esc(x.contact_email))}${row('主营城市',esc(x.city))}${row('后台密码','••••••••（忘记密码时点「修改账户名/密码」或下方「重置并发送密码」重新生成）')}${row('申请说明',esc(x.application_note))}${row('申请时间',esc(String(x.created_at||'').slice(0,16).replace('T',' ')))}${row('审核时间',esc(String(x.reviewed_at||'').slice(0,16).replace('T',' ')||'—'))}${row('审核人',esc(x.reviewed_by||'—'))}${x.disabled_reason?row('停用/拒绝原因',esc(x.disabled_reason)):''}</div>`,
    foot:`<button class="btn ghost" type="button" data-act="edit">编辑资料</button><button class="btn ghost" type="button" data-act="reset">重置并发送密码</button><button class="btn" type="button" data-act="close">关闭</button>`});
  ov.querySelector('[data-act="close"]').onclick=()=>ov.uxClose();
  ov.querySelector('[data-act="edit"]').onclick=()=>{ov.uxClose();editClubProfile(x.id);};
  ov.querySelector('[data-act="account"]').onclick=()=>{ov.uxClose();editClubAccount(x.id);};
  ov.querySelector('[data-act="reset"]').onclick=async ev=>{
    const btn=ev.currentTarget;btn.disabled=true;btn.textContent='处理中…';
    try{
      const r=await api(`/api/platform/clubs/${x.id}/reset-password`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
      btn.disabled=false;btn.textContent='重置并发送密码';
      showClubCredentials(x.name,r.account);
    }catch(e){btn.disabled=false;btn.textContent='重置并发送密码';showAlert({title:'重置失败',message:e.message})}
  };
}

/* 平台手动修改俱乐部后台账户名 / 密码（2026-12-16）：账户名约定用联系人手机号，
   平台运营可随时改为指定账户名、并可同时设置新密码；任一字段留空表示不改该项。
   走统一 api() 写操作层；改密后后端返回明文密码供运营转发（系统不存明文）。 */
async function editClubAccount(id){
  const x=(window.__platClubs||[]).find(v=>v.id===id);if(!x)return;
  const v=await showForm({title:'修改俱乐部后台账户',desc:`#${x.id} · ${esc(x.name)}`,submitText:'保存',
    fields:[
      {name:'username',label:'登录账户名（约定用手机号）',value:x.account_username||x.contact_phone||'',required:true,help:'留空不改；系统会检查全局唯一，改后老板须用新账户名登录'},
      {name:'password',label:'新密码（≥14 位；留空不改）',value:'',type:'password',help:'改密码后请把新密码转发给俱乐部；系统不存明文，忘记只能重置'}
    ]});
  if(!v)return;
  const body={};
  if(v.username&&String(v.username).trim())body.username=String(v.username).trim();
  if(v.password&&String(v.password)!=='')body.password=String(v.password);
  if(!body.username&&!body.password){toast('未填写任何修改');return}
  if(body.password&&body.password.length<14){showAlert({title:'密码太短',message:'新密码至少 14 位。'});return}
  try{
    const r=await api(`/api/platform/clubs/${id}/account`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    loadClubs();toast('账户已更新');
    if(r&&r.account&&r.account.password){showClubCredentials(x.name,r.account)}else{openClubDetail(id)}
  }catch(e){showAlert({title:'修改失败',message:e.message})}
}

/* 编辑俱乐部企业资料与基础信息（2026-11-03）：平台运营补录公司名称/法人/地址等。
   密码不在此编辑，忘记密码走 reset-password；保存后刷新列表并重开详情展示最新值。 */
async function editClubProfile(id){
  const x=(window.__platClubs||[]).find(v=>v.id===id);if(!x)return;
  const v=await showForm({title:'编辑俱乐部资料',desc:`#${x.id} · ${esc(x.name)}`,submitText:'保存',fields:[
    {name:'name',label:'俱乐部名称',value:x.name||'',required:true},
    {name:'contact_name',label:'联系人',value:x.contact_name||''},
    {name:'contact_phone',label:'联系电话',value:x.contact_phone||''},
    {name:'contact_email',label:'联系邮箱',value:x.contact_email||''},
    {name:'city',label:'所在城市',value:x.city||''},
    {name:'company_name',label:'公司名称',value:x.company_name||''},
    {name:'legal_person',label:'法人',value:x.legal_person||''},
    {name:'company_address',label:'公司地址',value:x.company_address||''}
  ]});
  if(!v||!v.name)return;
  try{
    const r=await api(`/api/platform/clubs/${x.id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(v)});
    loadClubs();toast('已保存俱乐部资料');
    if(r&&r.updated)openClubDetail(x.id);
  }catch(e){showAlert({title:'保存失败',message:e.message})}
}

/* 凭证展示（2026-11-03）：审核通过 / 重置密码后，把后台链接、账号、初始密码一次性
   展示给平台运营，并提供「复制全部（含发送模板）」按钮 —— 由人工通过邮件/微信发给俱乐部。 */
function showClubCredentials(name,account){
  if(!account)return;
  /* 后台链接必须带上当前 sharecode：托管网关对首次访问强制校验 sharecode，
     裸链（location.origin+'/'）在新浏览器/新设备首次打开会直接 403，老板拿不到登录页。 */
  const sc=new URLSearchParams(location.search).get('sharecode');
  const link=location.origin+'/'+(sc?('?sharecode='+encodeURIComponent(sc)):'');
  const tpl=`【ClubOS 后台账户开通通知】\n俱乐部：${name}\n后台地址：${link}\n登录账号：${account.username}\n初始密码：${account.password}\n（首次登录后请尽快修改密码）`;
  const ov=uxDialog({title:'俱乐部后台账户凭证',desc:'请通过邮件 / 微信发送给俱乐部联系人',wide:true,
    body:`<div style="background:#f1f6ee;border:1px solid #dcebdd;border-radius:12px;padding:16px;font-size:14px;line-height:2">
        <div><b>后台地址：</b><a href="${link}" target="_blank" rel="noopener">${link}</a></div>
        <div><b>登录账号：</b><span style="font-family:ui-monospace,monospace">${esc(account.username)}</span></div>
        <div><b>初始密码：</b><span style="font-family:ui-monospace,monospace">${esc(account.password||'（已存在，本次未变更）')}</span></div>
      </div>
      <div class="notice" style="margin-top:12px">系统不存储明文密码，若忘记只能在此「重置并发送密码」重新生成。请尽快转发给俱乐部并提醒其首次登录后修改密码。</div>`,
    foot:`<button class="btn ghost" type="button" data-act="copy">复制全部（含发送模板）</button><button class="btn" type="button" data-act="ok">我知道了</button>`});
  ov.querySelector('[data-act="ok"]').onclick=()=>ov.uxClose();
  ov.querySelector('[data-act="copy"]').onclick=async()=>{
    try{await navigator.clipboard.writeText(tpl);toast('已复制，可粘贴到邮件 / 微信发送')}
    catch(_){const ta=document.createElement('textarea');ta.value=tpl;document.body.appendChild(ta);ta.select();try{document.execCommand('copy')}catch(__){}ta.remove();toast('已复制，可粘贴到邮件 / 微信发送')}
  };
}

/* 筛选按钮事件委托：面板 HTML 是静态的，但绑 document 最稳（与 platLogoFallback 同思路）。 */
document.addEventListener('click',e=>{
  const b=e.target&&e.target.closest?e.target.closest('#applyFilters [data-af]'):null;
  if(b)applyFilterSet(b.getAttribute('data-af'));
});

/* 俱乐部 logo：平台端用 /api/platform/clubs/{id}/logo.png 代理（后端已把
   clubs.logo_url 的原始路径换算过来）。没设 logo 的俱乐部不能显示裂图，
   画一个「首字母 + 品牌色块」占位，视觉重量和真 logo 一致。
   裂图兜底走事件委托（platLogoFallback），不用内联 onerror 转义字符串 ——
   内联里要塞俱乐部名，容易被引号/中文引号搞挂。 */
function clubLogoHtml(x){
  const initial=String(x.name||'?').trim().slice(0,1)||'?';
  if(!x.logoUrl)return `<span class="plat-club-logo__ph">${esc(initial)}</span>`;
  return `<img class="plat-club-logo__img" src="${esc(x.logoUrl)}" alt="${esc(x.name||'')}" data-ph="${esc(initial)}" loading="lazy">`;
}
/* 商品列表头图缩略：跟俱乐部 logo 同一套兜底逻辑（裂图 → platLogoFallback 换占位）。
   平台列表接口给的是原始列 cover_url；没有就显示「无图」占位块。
   PEAKTRACE 商品的图是合成图，catalog_view 有值时按 shared.js prodImgHtml 裁出
   头图那张（2026-11-04 用户报「头图不对」：列表里全是正面/背面拼贴小图）。 */
function productCoverHtml(x){
  if(!x.cover_url)return `<span class="plat-prod-cover plat-prod-cover--ph">无图</span>`;
  return prodImgHtml(x.cover_url, x.catalog_view, 'plat-prod-cover', x.name||'');
}
/* 事件委托：一次绑定管全页所有头像/头图（表格是整块重渲染的，绑到 document 最稳）。
   商品头图裂图时同样换成「无图」占位块 —— 占位与真图同尺寸，行高不跳。 */
function platLogoFallback(e){
  const img=e.target;
  if(!img||img.tagName!=='IMG')return;
  let phClass=null,phText=null;
  if(img.classList.contains('plat-club-logo__img')){phClass='plat-club-logo__ph';phText=img.getAttribute('data-ph')||'?';}
  else if(img.classList.contains('plat-prod-cover')){phClass='plat-prod-cover plat-prod-cover--ph';phText='无图';}
  else return;
  const ph=document.createElement('span');
  ph.className=phClass;ph.textContent=phText;
  if(img.parentNode)img.parentNode.replaceChild(ph,img);
}

/* 快捷加减 Credits：平台运营最高频的动作就是「给某个俱乐部补/扣一点额度」，
   每次都开表单太慢。±100 一键出账，任意数额仍走 adjust() 表单。
   扣减超过余额时后端会记成欠账（debtCreated），提示里要写清楚。 */
async function quickCredits(id,amount){
  try{
    let r=await api('/api/platform/credits/adjust',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({clubId:id,amount:Number(amount),note:amount>0?'平台快捷补发':'平台快捷扣减'})});
    loadClubs();loadCredits();
    toast(r.debtCreated?`已${amount>0?'增加':'扣减'}，余额不足部分形成欠账 ${r.debtCreated}`:`积分已${amount>0?'增加':'扣减'} ${Math.abs(amount)}`);
  }catch(e){showAlert({title:'调整失败',message:e.message})}
}

async function addClub(){const v=await showForm({title:'新增入驻俱乐部',submitText:'创建',fields:[{name:'name',label:'俱乐部名称',required:true},{name:'contactName',label:'联系人',value:''},{name:'contactPhone',label:'联系电话',value:''},{name:'contactEmail',label:'联系邮箱（接收账户密码与使用说明）',value:''},{name:'city',label:'所在城市',value:''}]});if(!v||!v.name)return;await api('/api/platform/clubs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:v.name,contactName:v.contactName||'',contactPhone:v.contactPhone||'',contactEmail:v.contactEmail||'',city:v.city||'',applicationNote:'平台新增入驻'})});loadClubs();toast('已创建待审核俱乐部')}
async function clubStatus(id,status){let reason='';if(['disabled','rejected'].includes(status)){const v=await showForm({title:status==='disabled'?'停用俱乐部':'拒绝入驻',desc:'操作会通知俱乐部，请填写原因。',submitText:'确认',danger:true,fields:[{name:'reason',label:status==='disabled'?'停用原因':'拒绝原因',type:'textarea',value:'',required:true}]});if(!v)return;reason=v.reason}await api(`/api/platform/clubs/${id}/status`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status,reason})});loadClubs();dash()}
const TASK_CN={detail:'图文详情',wechat:'公众号推文',xhs:'小红书笔记',poster:'活动海报',recap:'活动回顾'};
async function loadCredits(){try{skel('#creditRows',4);let [a,plans,packs,sum,orders,pricing]=await Promise.all([api('/api/platform/credits'),api('/api/platform/ai-credit/plans'),api('/api/platform/ai-credit/topup-packages'),api('/api/platform/ai-credit/summary'),api('/api/platform/ai-credit/orders?limit=100'),api('/api/platform/ai-credit/task-pricing')]);$('#aiBillingMetrics').innerHTML=[['本月积分收入',money(sum.cashRevenueCny)],['服务商成本',money(sum.providerCostCny)],['积分消耗',sum.creditsConsumed],['未偿欠账',sum.outstandingDebt]].map(x=>`<div class="stat-tile"><div class="k">${x[0]}</div><div class="v">${x[1]}</div></div>`).join('');$('#creditRows').innerHTML=a.map(x=>`<tr><td>${esc(x.name)}</td><td>${esc(x.plan_code||'—')}</td><td><strong>${x.balance}</strong></td><td>${x.debt||0}</td><td>${x.monthly_quota}</td><td><button class="btn secondary" onclick="adjust(${x.club_id})">调整</button> <button class="btn ghost" onclick="assignPlan(${x.club_id})">套餐</button></td></tr>`).join('');$('#aiPlanList').innerHTML=plans.map(x=>{const isTrial=x.code==='trial';return `<div class="plat-plan${x.status==='active'?'':' is-off'}">
      <div class="plat-plan__head"><b>${esc(x.name)}</b><span class="tag">${esc(x.code)}</span>${isTrial?'<span class="tag">体验</span>':x.status==='active'?'':'<span class="tag orange">已下架</span>'}</div>
      <div class="plat-plan__credits"><b>${Number(x.monthly_credits||0).toLocaleString()}</b> 积分 / 月</div>
      <div class="plat-plan__meta">${isTrial?'体验期免费':(Number(x.monthly_fee)>0?money(x.monthly_fee):'定制报价')} · 装备折扣 ${(Number(x.gear_discount||1)*10).toFixed(Number(x.gear_discount||1)*10%1?1:0)} 折</div>
      <div class="plat-plan__meta">${Number(x.gear_points_redeem_percent||0)>0?`装备积分抵用 上限 ${Number(x.gear_points_redeem_percent)}%`:'装备积分抵用 无权益'}</div>
      ${String(x.description||'').trim()?`<div class="plat-plan__desc">${esc(x.description)}</div>`:''}
      <div class="plat-plan__ops">${isTrial?'<span class="sub">内置套餐 · 审核通过时自动开通，不可编辑/删除</span>':`<button class="btn ghost sm" onclick="editPlan('${esc(x.code)}')">编辑</button><button class="btn ghost sm" onclick="togglePlan('${esc(x.code)}','${x.status==='active'?'inactive':'active'}')">${x.status==='active'?'下架':'上架'}</button><button class="btn ghost sm plat-plan__del" onclick="deletePlan('${esc(x.code)}')">删除</button>`}</div>
    </div>`}).join('')||platEmpty('还没有套餐','＋ 新增套餐','editPlan()');$('#aiTopupList').innerHTML=packs.map(x=>`<div class="plat-plan plat-plan--pack${x.status==='active'?'':' is-off'}">
      <div class="plat-plan__head"><b>${esc(x.name)}</b>${x.status==='active'?'':'<span class="tag orange">已下架</span>'}</div>
      <div class="plat-plan__credits"><b>${Number(x.credits||0).toLocaleString()}</b> 积分额度</div>
      <div class="plat-plan__meta">${money(x.amount)}</div>
    </div>`).join('')||platEmpty('还没有充值包','＋/编辑充值包','editTopupPackage()');$('#aiBillingOrders').innerHTML=orders.slice(0,30).map(x=>`<div class="list-row"><div class="list-row__main"><div class="list-row__title">${esc(x.club_name)}</div> · ${x.credits} Credits · ${money(x.amount)} <div class="list-row__sub">${x.order_type==='subscription'?`${esc(x.plan_code||'')} · ${esc(x.period_key||'')}`:`充值包 ${esc(x.package_code||'')}`} · ${esc(x.payment_ref||'待付款')}</div>${x.status==='pending'?`<button class="btn secondary" style="margin-top:6px" onclick="confirmAIBill('${x.id}')">确认付款</button>`:''}<div class="list-row__end"><span class="tag ${x.status==='pending'?'orange':''}">${esc(enumCn(x.status))}</span></div></div></div>`).join('')||'<div class="empty">暂无账单</div>';$('#aiTaskPricing').innerHTML=Object.entries(pricing).map(([k,v])=>`<div class="list-row"><div class="list-row__main"><div class="list-row__title">${esc(TASK_CN[k]||k)}</div> · ${v} 积分/次</div></div>`).join('')}catch(e){loaderError('#creditRows',e,'loadCredits 加载失败')}}
async function adjust(id){const v=await showForm({title:'调整积分余额',submitText:'确认调整',fields:[{name:'amount',label:'增加/扣减积分（可输入负数）',type:'number',value:100,required:true},{name:'note',label:'调整原因',value:'平台手工调整'}]});if(!v||!v.amount)return;let r=await api('/api/platform/credits/adjust',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clubId:id,amount:Number(v.amount),note:v.note||'平台手工调整'})});loadCredits();toast(r.debtCreated?`已调整，余额不足部分形成欠账 ${r.debtCreated}`:'积分已调整')}
async function confirmAIBill(id){const v=await showForm({title:'确认账单到账',submitText:'确认入账',fields:[{name:'ref',label:'付款凭证号',value:'PAY-'+Date.now(),required:true}]});if(!v)return;let r=await api(`/api/platform/ai-credit/orders/${id}/confirm-paid`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({paymentRef:v.ref})});toast(`已入账 ${r.grant?.granted||0} 积分${r.grant?.debtRecovered?`，其中 ${r.grant.debtRecovered} 用于偿还欠账`:''}`);loadCredits();dash()}
async function monthlyRoll(){let r=await api('/api/platform/ai-credit/monthly-roll',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});toast(`已生成/确认 ${r.orders.length} 个本月套餐账单`);loadCredits()}
async function editTopupPackage(){const v=await showForm({title:'编辑充值包',submitText:'保存充值包',fields:[{name:'code',label:'充值包 code（已有 code 会更新）',value:'T1000',required:true},{name:'name',label:'充值包名称',value:'1,000 积分'},{name:'amount',label:'售价（元）',type:'number',value:99,min:0},{name:'credits',label:'积分数量',type:'number',value:1000,min:0}]});if(!v||!String(v.code).trim())return;await api('/api/platform/ai-credit/topup-packages',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:String(v.code).trim(),name:v.name||String(v.code).trim(),amount:Number(v.amount||0),credits:Number(v.credits||0),status:'active'})});toast('充值包已保存');loadCredits()}
async function editTaskPricing(){let p=await api('/api/platform/ai-credit/task-pricing');const keys=Object.keys(p);const v=await showForm({title:'任务计费',desc:'设置每类任务每次消耗的积分。',submitText:'保存计费',fields:keys.map(k=>({name:k,label:(TASK_CN[k]||k)+' 每次消耗积分',type:'number',value:Number(p[k]),min:0}))});if(!v)return;const body={};for(const k of keys)body[k]=Number(v[k]||0);await api('/api/platform/ai-credit/task-pricing',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});toast('任务计费已更新');loadCredits()}
async function loadPointPolicy(){try{skel('#platformPointPolicy',2);skel('#gearPolicyTable',4);let d=await api('/api/platform/points-policy');
$('#platformPointPolicy').innerHTML=`<label style="display:flex;align-items:center;gap:10px"><input id="platformGearActivity" type="checkbox" ${d.gearPointsActivityRedeemEnabled?'checked':''}> <strong>允许装备积分用于装备购买抵扣</strong></label><div class="sub" style="margin-top:8px">2026-12-02 起装备积分只用于购买装备，不参与活动与营地产品抵扣。下表比例即「单笔订单最多可抵订单金额的百分之几」。</div><button class="btn secondary" style="margin-top:12px" onclick="savePointPolicy()">保存平台规则</button>`;
const rows=d.clubs||[];
/* 表格列：俱乐部 / 套餐 / 是否可抵 / 生效比例 / 生效状态 / 操作 ——
   「是否可抵」与「生效比例」分开，是为了让「不可抵」和「0%」在视觉上不混淆：
   前者是资格问题（套餐/平台没给），后者是比例问题（可以抵但比例是 0）。 */
$('#gearPolicyTable').innerHTML=rows.map(x=>{
  const planPct=Number(x.planPercent||0), pct=Number(x.redeemPercent||0);
  const capped=planPct>0&&pct>planPct;
  const canSet=planPct>0;
  return `<tr>
  <td><strong>${esc(x.clubName)}</strong>${x.clubStatus!=='active'?` <span class="tag orange">${esc(x.clubStatus)}</span>`:''}</td>
  <td>${esc(x.planName||x.planCode||'—')}<div class="sub">上限 ${planPct}%</div></td>
  <td>${x.allowed?'<span class="tag">可抵</span>':'<span class="tag orange">不可抵</span>'}</td>
  <td>${x.allowed?`<strong>${pct}%</strong>`:'—'}</td>
  <td>${x.hasClubOverride?'<span class="tag">已单独设定</span>':'<span class="sub">套餐默认</span>'}${capped?`<div class="sub">已达套餐上限 ${planPct}%</div>`:''}${x.reason?`<div class="sub">${esc(x.reason)}</div>`:''}</td>
  <td>${canSet?`<button class="btn ghost" onclick="setClubGearPercent(${x.clubId},${pct},${planPct})">设定比例</button>`:'<span class="sub">套餐无此权益</span>'}${x.hasClubOverride?` <button class="btn ghost" onclick="resetClubGearPercent(${x.clubId})">恢复套餐默认</button>`:''}</td>
  </tr>`;
}).join('')||'<tr><td colspan="6"><div class="empty">还没有俱乐部</div></td></tr>';
}catch(e){loaderError('#platformPointPolicy',e,'loadPointPolicy 加载失败');loaderError('#gearPolicyTable',e,'loadPointPolicy 加载失败')}}
async function savePointPolicy(){let enabled=$('#platformGearActivity').checked;await api('/api/platform/points-policy',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({gearPointsActivityRedeemEnabled:enabled})});toast('平台装备购买抵用规则已保存');loadPointPolicy()}
/* 按俱乐部设定装备积分抵用比例。套餐自带比例是权益上限，
   这里只能在这个额度内分配 —— 超过会被自动夹到套餐上限（后端 min 处理）。 */
async function setClubGearPercent(clubId,current,planPercent){
  const cap=Number(planPercent||0);
  if(cap<=0){showAlert({title:'无法设定',message:'该俱乐部的套餐不包含装备积分抵用权益，平台不能凭空发放。请先给它配置具备该权益的套餐。'});return}
  const v=await showForm({title:'设定装备积分抵用比例',desc:`比例口径：单笔最多可抵订单金额的百分之几。该俱乐部套餐上限 ${cap}%（实际生效取两者较小值）。填 0 表示关闭该俱乐部的装备积分抵用。`,submitText:'保存',fields:[{name:'percent',label:'抵扣比例（%）',type:'number',value:Number(current||0),min:0,max:cap,required:true},{name:'note',label:'备注（仅平台内部可见）',value:''}]});
  if(!v||v.percent===undefined||v.percent===null)return;
  const r=await api(`/api/platform/points-policy/clubs/${clubId}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({redeemPercent:Number(v.percent),enabled:Number(v.percent)>0,note:v.note||''})});
  toast(Number(v.percent)>0?`已设定为 ${r.redeemPercent}%`:'已关闭该俱乐部的装备积分抵用');
  loadPointPolicy();
}
async function resetClubGearPercent(clubId){await api(`/api/platform/points-policy/clubs/${clubId}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({clearOverride:true})});toast('已恢复为套餐默认比例');loadPointPolicy()}

/* ── 装备积分兑换比例 + 装备积分商城（2026-12-10，总平台经营管理）─────────────
   比例 gear_points_redeem_rate = 「X 装备积分 = ¥1」，平台全局一份；
   商城兑换是固定积分标价，不受该比例与抵用总开关影响（口径见 ACTIVITY_POINTS_POLICY.md）。 */
async function loadGearMallAdmin(){
  /* 积分商城拆成「积分商城总览 / 兑换商品 / 兑换记录」三个视图（2026-12-10）：
     同一份数据同时写入三处容器，避免子页切过去还是空壳。 */
  const rateBox=$('#gearRateBox'),listBoxes=[...document.querySelectorAll('[data-gear-mall-list]')],redBoxes=[...document.querySelectorAll('[data-gear-mall-reds]')];
  try{
    const [rate,mall,reds]=await Promise.all([
      api('/api/platform/gear-points-rate').catch(()=>({rate:100})),
      api('/api/platform/gear-mall').catch(()=>[]),
      api('/api/platform/gear-mall/redemptions').catch(()=>[])
    ]);
    const r=Math.max(1,Number((rate&&rate.rate)||100));
    if(rateBox)rateBox.innerHTML=`<div class="sub" style="margin-bottom:10px">当前比例：<strong>${r} 装备积分 = ¥1</strong>（100 积分 = ¥1 为默认）。调整后仅影响后续结算的折现口径。</div><button class="btn secondary" onclick="editGearRate(${r})">设置兑换比例</button>`;
    const listHtml=(mall||[]).map(x=>{
    const pk=x.item_type==='goods'?`${Number(x.pickup_self)||0?`自取`:''}${Number(x.pickup_mail)||0?`${(Number(x.pickup_self)||0)?'/':''}邮寄`:''}`:'';
    return `<div class="list-row"><div class="list-row__main"><div class="list-row__title">${x.image_url?`<img src="${esc(x.image_url)}" alt="" style="width:34px;height:34px;border-radius:8px;object-fit:cover;vertical-align:middle;margin-right:8px" onerror="this.remove()">`:''}${esc(x.title)} <span class="tag">${esc(x.typeName||x.item_type)}</span>${x.status!=='active'?' <span class="tag orange">已下架</span>':''}</div><div class="list-row__sub">${x.gear_points_cost} 装备积分${Number(x.extra_price||0)>0?` + ¥${esc(x.extra_price)}`:''} · 库存 ${x.stock==null?'不限':x.stock}${x.per_user_limit?` · 每人限 ${x.per_user_limit} 件`:''}${pk?` · ${pk}`:''}${x.description?` · ${esc(x.description)}`:''}</div></div><div class="list-row__end"><button class="btn ghost" onclick="editGearMallItem(${x.id})">编辑</button><button class="btn ghost" onclick="delGearMallItem(${x.id})">删除</button></div></div>`;
  }).join('')||platEmpty('还没有兑换商品，点「＋ 兑换商品」上架','＋ 兑换商品','addGearMallItem()');
    listBoxes.forEach(b=>{b.innerHTML=listHtml});
    /* 2026-12-10 兑换记录表格化：一行一单，点「详情」看完整信息（实物单含收货地址，便于邮寄）
       2026-12-14 履约闭环：状态细分 待发货/已发货；详情弹窗内直接核销或填物流单号发货 */
    window._gearMallReds=reds||[];
    const redHtml=reds&&reds.length?`<div class="plat-tablewrap"><table class="table"><thead><tr><th>兑换时间</th><th>顾客</th><th>商品</th><th>类型</th><th>积分</th><th>状态</th><th>操作</th></tr></thead><tbody>${reds.map(x=>`<tr><td>${esc(String(x.created_at||'').slice(0,16))}</td><td>${esc(x.user_name||'顾客')}</td><td>${esc(x.item_title)}</td><td><span class="tag">${esc(x.item_type==='goods'?'实物':'服务')}</span></td><td>${x.points_spent}</td><td>${gearRedStatusTag(x)}</td><td><button class="btn ghost sm" onclick="viewGearMallRed(${x.id})">详情</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">暂无兑换记录</div>';
    redBoxes.forEach(b=>{b.innerHTML=redHtml});
  }catch(e){loaderError('#gearMallItemList',e,'loadGearMallAdmin 加载失败');loaderError('[data-gear-mall-reds]',e,'loadGearMallAdmin 加载失败')}
}
async function editGearRate(current){
  const v=await showForm({title:'装备积分兑换比例',desc:'口径：X 装备积分 = ¥1。装备积分是总平台补贴，比例平台全局一份，不随俱乐部或会员等级变化。数字越小，同样积分越值钱；合法范围 1~10000。',submitText:'保存比例',fields:[{name:'rate',label:'X 积分 = ¥1（填写 X）',type:'number',min:1,max:10000,step:1,value:Number(current||100),required:true}]});
  if(!v||v.rate===undefined||v.rate===null)return;
  await api('/api/platform/gear-points-rate',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({rate:Number(v.rate)})});
  toast('装备积分兑换比例已保存');loadGearMallAdmin();
}
/* 2026-12-10 参考截图改版：上架/编辑换共用 mallItemForm（shared.js）——
   类型 radio / 图片 1:1 裁剪上传（走 /api/platform/uploads/image）/ 额外价格 / 排序 /
   总数量 / 每人限购 / 领取方式 / 富文本详情。 */
async function addGearMallItem(){
  const d=await window.mallItemForm({kind:'gear',item:null,uploadUrl:'/api/platform/uploads/image',title:'上架装备积分商品'});
  if(!d)return;
  await api('/api/platform/gear-mall',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)});
  toast('兑换商品已上架');loadGearMallAdmin();
}
async function editGearMallItem(id){
  let mall=[];try{mall=await api('/api/platform/gear-mall')}catch(e){mall=[]}
  const r=(mall||[]).find(x=>Number(x.id)===Number(id));
  if(!r){showAlert({title:'读取失败',message:'请刷新页面后重试'});return}
  const d=await window.mallItemForm({kind:'gear',item:r,uploadUrl:'/api/platform/uploads/image',title:'编辑积分商品 · '+(r.title||'')});
  if(!d)return;
  await api(`/api/platform/gear-mall/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)});
  toast('兑换商品已更新');loadGearMallAdmin();
}
async function delGearMallItem(id){
  if(!window.confirm('删除后 C 端装备积分商城立刻不可见；已产生的兑换记录保留。确认删除？'))return;
  await api(`/api/platform/gear-mall/${id}`,{method:'DELETE'});
  toast('已删除');loadGearMallAdmin();
}
/* 2026-12-14 履约闭环：兑换记录状态标签——邮寄实物未发货=待发货，已填物流=已发货，核销=已核销 */
function gearRedStatusTag(x){
  if(x.status==='verified')return '<span class="tag info">已核销</span>';
  if(x.status==='shipped')return '<span class="tag">已发货</span>';
  if(x.item_type==='goods'&&x.pickup==='mail')return '<span class="tag orange">待发货</span>';
  return '<span class="tag orange">待核销</span>';
}
window.gearRedStatusTag=gearRedStatusTag;
/* 兑换详情弹窗（2026-12-10）：完整信息 + 实物单收货地址高亮，方便照着邮寄
   2026-12-14 履约闭环：详情内直接核销（自取/服务）或填物流单号发货（邮寄实物），
   C 端兑换详情同步可见物流单号 */
function viewGearMallRed(id){
  const x=(window._gearMallReds||[]).find(r=>Number(r.id)===Number(id));
  if(!x){showAlert({title:'读取失败',message:'请刷新页面后重试'});return}
  const ship=(x.ship_address||'')?`<div class="ux-field"><div class="ux-field__t">收货地址（实物邮寄）</div><div style="padding:10px 12px;border:1.5px solid #15624333;border-radius:10px;background:#f4faf6;line-height:1.7"><b>${esc(x.ship_name||'')}</b> · ${esc(x.ship_phone||'')}<br>${esc(x.ship_address||'')}</div></div>`:'';
  const track=(x.status==='shipped')?`<div class="ux-field"><div class="ux-field__t">物流单号</div><div style="font-size:17px;font-weight:800;letter-spacing:.5px">${esc(x.tracking_no||'—')}<span style="font-weight:400;color:#8a988f;font-size:13px"> · 发货于 ${esc(String(x.shipped_at||'').slice(0,16))}</span></div></div>`
    :((x.item_type==='goods'&&x.pickup==='mail'&&x.status==='issued')?'<div class="ux-field"><div class="ux-field__t">物流单号</div><div style="color:#e6a23c;font-weight:600">尚未发货 —— 点下方「去发货」填写物流单号</div></div>':'');
  const canVerify=x.status!=='verified'&&x.status!=='shipped'&&!(x.item_type==='goods'&&x.pickup==='mail');
  const canShip=x.status==='issued'&&x.item_type==='goods'&&x.pickup==='mail';
  let foot='<button class="btn ghost" type="button" data-ok>关闭</button>';
  if(canVerify)foot+='<button class="btn" type="button" onclick="verifyGearMallRed('+x.id+')">核销</button>';
  if(canShip)foot+='<button class="btn" type="button" onclick="shipGearMallRed('+x.id+')">去发货</button>';
  uxDialog({title:'兑换详情 · '+(x.item_title||''),wide:true,body:`
    <div class="ux-field"><div class="ux-field__t">核销码</div><div style="font-size:20px;font-weight:800;letter-spacing:1px">${esc(x.code||'—')}</div></div>
    <div class="ux-field"><div class="ux-field__t">状态</div><div>${x.status==='verified'?`已核销（${esc(String(x.verified_at||'').slice(0,16))} · ${esc(x.verified_by||'')}）`:gearRedStatusTag(x)}</div></div>
    <div class="ux-field"><div class="ux-field__t">顾客</div><div>${esc(x.user_name||'顾客')}${x.user_phone?` · ${esc(x.user_phone)}`:''}（用户 #${x.user_id}）</div></div>
    <div class="ux-field"><div class="ux-field__t">兑换信息</div><div>${esc(x.item_type==='goods'?'实物':'一次服务')} · ${x.points_spent} 装备积分${Number(x.extra_price||0)>0?` · 额外 ¥${esc(x.extra_price)}`:''}${x.pickup==='mail'?' · 邮寄':x.pickup==='self'?' · 上门自取':''} · 兑换于 ${esc(String(x.created_at||'').slice(0,19))}</div></div>
    ${ship}${track}`,foot});
}
/* 行级核销（2026-12-14）：详情弹窗直接核销，不用顾客报码 */
async function verifyGearMallRed(id){
  const x=(window._gearMallReds||[]).find(r=>Number(r.id)===Number(id));
  if(!x)return;
  if(!(await uxConfirm({title:'核销确认',message:`确认已向顾客交付「${x.item_title||''}」？核销后顾客端的核销码将失效。`})))return;
  try{
    const r=await api(`/api/platform/gear-mall/${id}/verify-id`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
    showAlert({title:'核销成功',message:`「${r.redemption.item_title}」已核销（${r.redemption.points_spent} 装备积分）`});
  }catch(e){showAlert({title:'核销失败',message:(e&&e.message)||'请稍后重试'});}
  loadGearMallAdmin();
}
window.verifyGearMallRed=verifyGearMallRed;
/* 实物邮寄发货（2026-12-14）：填物流单号 → status=shipped，C 端详情同步可见 */
async function shipGearMallRed(id){
  const x=(window._gearMallReds||[]).find(r=>Number(r.id)===Number(id));
  if(!x)return;
  const d=await showForm({title:'发货登记 · '+(x.item_title||''),desc:`收货：${x.ship_name||''} ${x.ship_phone||''}（${x.ship_address||''}）`,submitText:'确认发货',fields:[{name:'trackingNo',label:'物流单号',required:true,full:true,placeholder:'如 SF1234567890，填好保存后顾客端立即可见'}]});
  if(!d||!String(d.trackingNo||'').trim())return;
  try{
    await api(`/api/platform/gear-mall/${id}/ship`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({trackingNo:String(d.trackingNo).trim()})});
    showAlert({title:'发货成功',message:'顾客在「兑换详情」里已能看到物流单号。'});
  }catch(e){showAlert({title:'发货失败',message:(e&&e.message)||'请稍后重试'});}
  loadGearMallAdmin();
}
window.shipGearMallRed=shipGearMallRed;
async function verifyGearMallCode(){
  const d=await showForm({title:'核销装备积分商城兑换码',desc:'顾客出示 GM- 开头的核销码，输入即可核销。',submitText:'核销',fields:[{name:'code',label:'核销码',required:true,full:true,placeholder:'如 GM-1A2B3C4D'}]});
  if(!d)return;
  const r=await api('/api/platform/gear-mall/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:d.code})});
  showAlert({title:'核销成功',message:`「${r.redemption.item_title}」已核销（${r.redemption.points_spent} 装备积分）`});
  loadGearMallAdmin();
}


/* ── 商品管理中心（2026-10-24 多品牌化）───────────────────────────────────
   维度进字典表：品牌 / 品类是 product_brands / product_categories，商品存外键；
   颜色 / 尺码下沉到规格层（product_variants）。SKU 由后端按
   「品牌-品类-商品-颜色-尺码」自动生成，前端不手拼 —— 手填在多品牌下必然撞号，
   而撞号在采购入库和库存流水里是查不出的数据事故。 */
const PROD_GENDERS=[{value:'male',label:'男款'},{value:'female',label:'女款'},{value:'unisex',label:'中性'},{value:'kids',label:'儿童'}];
let PROD_DICTS={brands:[],categories:[],loaded:false};
async function loadProductDicts(force){
  if(PROD_DICTS.loaded&&!force)return PROD_DICTS;
  const [bs,cs]=await Promise.all([api('/api/platform/brands'),api('/api/platform/product-categories')]);
  PROD_DICTS={brands:bs||[],categories:cs||[],loaded:true};
  paintProductFilters();
  return PROD_DICTS;
}
/* 品类下拉压平显示（父 / 子）：showForm/uxForm 的 select 只吃扁平 options，
   层级用文字前缀表达，比为了一个下拉去改表单组件小得多。 */
function prodCatLabel(c){const p=(PROD_DICTS.categories||[]).find(x=>Number(x.id)===Number(c.parent_id||c.parentId));return p?p.name+' / '+c.name:c.name}
function prodCatOptions(sel){return (PROD_DICTS.categories||[]).filter(c=>c.status!=='inactive'||Number(c.id)===Number(sel)).map(c=>({value:c.id,label:prodCatLabel(c)}))}
function prodBrandOptions(sel){return (PROD_DICTS.brands||[]).filter(b=>b.status!=='inactive'||Number(b.id)===Number(sel)).map(b=>({value:b.id,label:b.name}))}
function paintProductFilters(){
  const gw=$('#prodFilterGenderWrap'); /* #830 人群筛选改直接点选（占位容器在 index.html） */
  if(gw&&!gw.__wired){gw.__wired=true;
    /* 2026-11-17 用户反馈：人群筛选原样是竖排圆点 radio（uxChoiceHtml ≤8 项默认展开），
       在筛选条里占 5 行、把下面的状态标签挤走。改 max:0 强制走原生 <select>，
       与「全部品牌 / 全部品类」同款一行显示；取值仍是 #prodFilterGender.value，筛选逻辑不用动。 */
    gw.innerHTML=uxChoiceHtml({id:'prodFilterGender',name:'prodFilterGender',value:'',options:[{value:'',label:'全部人群'},{value:'male',label:'男款'},{value:'female',label:'女款'},{value:'unisex',label:'中性'},{value:'kids',label:'儿童'}],onchange:'applyProductFilter()',max:0,cls:'plat-prodfilter__sel'});
  }
  const bs=$('#prodFilterBrand');
  if(bs){const keep=bs.value;bs.innerHTML='<option value="">全部品牌</option>'+prodBrandOptions().map(b=>`<option value="${b.value}">${esc(b.label)}</option>`).join('');if(keep)bs.value=keep}
  const cs=$('#prodFilterCat');
  if(cs){const keep=cs.value;cs.innerHTML='<option value="">全部品类</option>'+prodCatOptions().map(c=>`<option value="${c.value}">${esc(c.label)}</option>`).join('');if(keep)cs.value=keep}
}
/* 筛选走后端 SQL：商品池是全局的，多品牌之后会有几百个 SKU，
   全量拉回来再筛等于每次进商城都把整个商品池拖到浏览器里。 */
async function applyProductFilter(){
  const qs=new URLSearchParams();
  const b=$('#prodFilterBrand')?.value||'',c=$('#prodFilterCat')?.value||'',g=$('#prodFilterGender')?.value||'',kw=($('#prodFilterQ')?.value||'').trim();
  if(b)qs.set('brand_id',b);
  if(c)qs.set('category_id',c);
  if(g)qs.set('gender',g);
  if(kw)qs.set('q',kw);
  if(prodStatusFilter)qs.set('status',prodStatusFilter);
  const q=qs.toString();
  try{
    skel('#productRows',4);
    const a=await api('/api/platform/products'+(q?'?'+q:''));
    $('#productRows').innerHTML=a.map(prodRowHtml).join('')||'<tr><td colspan="10" class="empty">没有符合筛选条件的商品</td></tr>';
    const hit=$('#prodFilterHit');if(hit)hit.textContent=a.length?a.length+' 件商品':'';
  }catch(e){loaderError('#productRows',e,'商品筛选失败')}
}
/* 进销存 V1.1（任务书 6.1）：商品状态 chips —— 「待上架」有了独立入口，
   收货后自动流转过来的商品不再淹没在全量列表里。 */
const PROD_STATUS_CHIPS=[['','全部'],['pending_listing','待上架'],['active','在售'],['draft','草稿'],['pending_inbound','待入库'],['partially_received','部分入库'],['inactive','已下架']];
let prodStatusFilter='';
function prodStatusChips(){
  const el=$('#prodStatusChips');if(!el)return;
  el.innerHTML=PROD_STATUS_CHIPS.map(s=>{const on=prodStatusFilter===s[0];
    return `<button class="btn ${on?'secondary':'ghost'}" style="padding:3px 14px;border-radius:999px;font-size:12px" onclick="setProdStatus('${s[0]}')">${s[1]}</button>`}).join('');
}
function setProdStatus(s){prodStatusFilter=s;prodStatusChips();applyProductFilter()}
function clearProductFilter(){['#prodFilterBrand','#prodFilterCat','#prodFilterQ'].forEach(s=>{const el=$(s);if(el)el.value=''});if(window.uxChoiceSet)uxChoiceSet('#prodFilterGender','');else{const el=$('#prodFilterGender');if(el)el.value=''}prodStatusFilter='';prodStatusChips();applyProductFilter()}
function prodRowHtml(x){
  const brand=x.brand_name?esc(x.brand_name):'<span class="sub">未设品牌</span>';
  const cat=x.category_name?esc(x.category_name)+(x.parent_category_name?`<div class="sub">${esc(x.parent_category_name)}</div>`:''):'<span class="sub">未分类</span>';
  return `<tr><td><div class="plat-prod-cell">${productCoverHtml(x)}<div><strong>${esc(x.name)}</strong><div class="sub">${esc(x.gender?PROD_GENDERS.find(g=>g.value===x.gender)?.label||x.gender:'')} · 规格 ${x.variants_count||0} · 图 ${x.images_count||0} · ${x.description?'有介绍':'无介绍'}</div></div></div></td><td>${brand}<div class="sub">${cat}</div></td><td>${esc(x.sku)}</td><td>${money(x.price)}</td><td>${money(x.average_cost||0)}</td><td>${x.source==='external_api'?'—':x.stock}<div class="sub">${x.source==='external_api'?'仅展示 · 暂不可购买':invStatusTag(x)}</div></td><td>${x.reorder_point||0}</td><td><span class="tag ${x.status==='active'?'':'orange'}">${esc(x.source==='external_api'&&x.status==='active'?'展示中':enumCn(x.status))}</span>${x.procurementEligible===false?`<span class="tag" title="${esc(x.procurementBlockReason||'不进平台采购')}" style="cursor:help">${x.inventory_mode==='external_mirror'?'镜像库存':'外部库存'}</span>`:''}</td><td>${Math.round(x.commission_rate*100)}%</td><td><button class="btn secondary" onclick="toggleProduct(${x.id},'${x.status}')">${x.status==='active'?'下架':'上架'}</button> <button class="btn ghost" onclick="editProduct(${x.id})">编辑</button> <button class="btn ghost" onclick="linkSupplier(${x.id})">供货商</button> <button class="btn ghost" onclick="manageVariants(${x.id})">规格</button> <button class="btn ghost" onclick="manageImages(${x.id})">图片</button></td></tr>`;
}
/* 进销存 V1：库存状态标签（与商品上架状态分离，已上架商品仍可显示「售罄」）。 */
function invStatusTag(x){
  const s=x.inventory_status;
  if(!s)return '';
  const map={out_of_stock:['售罄','orange'],low_stock:['库存偏低','orange'],restocking:['补货中','blue'],in_stock:['有货','green']};
  const m=map[s]||[enumCn(s),''];
  return `<span class="tag ${m[1]}">${m[0]}</span>`;
}
async function syncPeaktraceCatalog(button){
  button.disabled=true;button.textContent='正在同步 PEAKTRACE…';
  try{
    const r=await api('/api/platform/brands/peaktrace/sync',{method:'POST'});
    await loadProductDicts(true);await loadProducts();
    showAlert({title:'PEAKTRACE 商品已同步',message:`新增 ${r.created} 件，更新 ${r.updated} 件，上游已移除 ${r.hidden} 件；已接通 ${r.skuCount||0} 个规格的上游可售库存。上游在售商品直接在 C 端上架并可售，价格 / 图片 / 规格 / 库存全部以 PEAKTRACE 为准${r.autoSync?'':'（当前为手动同步）'}。`});
  }catch(e){showAlert({title:'同步失败',message:e.message})}
  finally{button.disabled=false;button.textContent='同步 PEAKTRACE'}
}
async function loadProducts(){prodStatusChips();try{await loadProductDicts()}catch(e){/* 字典拉不到也要让列表自己报错，别静默 */}applyProductFilter()}
async function addProduct(){return platformAddProduct()}
/* 色值文本 → #RRGGBB；非法返回 ''。
   2026-10-25 用户要求「颜色只手动填写，不要系统色块选择器」：原生 <input type="color">
   弹出的是系统取色盘（几十个固定色格 + 显示颜色…），运营手里有品牌色号时填不准。
   现在颜色 chips 里就是普通文本框，这里负责把 2b2b2b / #2B2B2B / #abc 这几种写法
   统一成 #RRGGBB —— 展示与落库都用同一个口径，C 端色块才不会渲染成透明。 */
function platNormHex(v){
  let s=String(v==null?'':v).trim().replace(/^#+/,'');
  if(/^[0-9a-f]{3}$/i.test(s))s=s.split('').map(c=>c+c).join('');
  if(!/^[0-9a-f]{6}$/i.test(s))return '';
  return '#'+s.toUpperCase();
}
/* 规格表单（showForm）里的色值校验：手填 #RRGGBB，非法就地拦下，别把坏串落库。 */
function platHexOk(v){
  const h=String((v&&v.colorHex)||'').trim();
  if(h&&!platNormHex(h)){toast('色值请填 #RRGGBB，例如 #2B2B2B');return false}
  return true;
}
/* 新商品上架：六维 + 颜色×尺码矩阵，分两步 —— 先填商品信息，再配规格矩阵。
   ★ 真身叫 platformAddProduct 而不是 addProduct：workflows-platform.js 后加载，
     它的 window.addProduct 会覆盖本函数；那个覆盖壳要能无损调到这里，
     两个名字必须分开，否则覆盖壳调 addProduct 就是调它自己（无限递归）。
   ★ 矩阵弹层用 uxDialog 不用 uxForm：uxForm 只认 text/number/select/textarea/datetime，
     没有「可增删的颜色行」这种卡片式 body（memory 雷区 ⑧）。
   ★ 款号留空时系统生成 GEAR-<时间戳>：它是 CSV 导入的归组键，运营认自己的款号。 */
async function platformAddProduct(){
  /* 2026-10-24：改成「单页编辑器」——原来要过三道弹窗（基本信息 → 规格矩阵 →
     图片管理器），每改一个字段都得关掉重来。现在所有信息在一页里上下滑动填完，
     一次保存；实现见 static/platform/product-editor.js。
     ★ 函数名保持 platformAddProduct 不变：workflows-platform.js 后加载，
       会用它覆盖 window.addProduct，覆盖壳里调的就是这个名字。 */
  if(typeof openProductEditor!=='function'){
    await showAlert({title:'页面未就绪',message:'商品编辑器脚本没有加载成功，请刷新页面后重试。'});
    return;
  }
  await loadProductDicts();
  await openProductEditor({});
}
/* 进销存 V1.3（2026-10-31）：「从仓库上架」入口 —— 货品已经在仓储 WMS（采购收货入库），
   这里不让人重录库存，只挑一件「已收货未上架」的货，进编辑器补头图 / 详情图 / 营销信息后上架。
   货品池 = products.status='pending_listing'（收货后由 receive_purchase_order 自动置位，
   与「商城经营 → 待上架」是同一批货，只是那里只翻状态、这里能传图）。
   复用 productCoverHtml / openProductEditor（都在本文件 / product-editor.js 全局可用）。 */
async function openWarehouseListing(){
  const dlg=uxDialog({title:'从仓库上架',wide:true,
    desc:'下面都是采购收货入库、还没上架到 C 端的货品。挑一件进编辑器，补头图 / 详情图 / 营销信息后上架 —— 库存与规格由仓库系统带出，不用重录。',
    body:'<div id="whList" class="plat-whlist"><div class="empty">加载中…</div></div>',
    foot:'<button class="btn ghost" type="button" data-close>关闭</button>'});
  dlg.querySelector('[data-close]').onclick=()=>dlg.uxClose();
  const box=dlg.querySelector('#whList');
  try{
    const list=await api('/api/platform/products?status=pending_listing');
    if(!list||!list.length){
      box.innerHTML='<div class="empty">仓库里没有待上架的货。先去「供应链 → 采购单」收货入库，货品会自动出现在这里。</div>';
      return;
    }
    box.innerHTML=list.map(x=>`<div class="plat-whlist__row" data-id="${x.id}">
        ${productCoverHtml(x)}
        <div class="plat-whlist__main">
          <div class="plat-whlist__name">${esc(x.name)}</div>
          <div class="sub">${esc(x.sku||'')} · 规格 ${x.variants_count||0} · 可售 ${x.stock||0}${x.warehouse?(' · 仓：'+esc(x.warehouse)):''}</div>
        </div>
        <span class="tag orange">待上架</span>
        <button class="btn" type="button" data-pick="${x.id}">去上架</button>
      </div>`).join('');
    const go=id=>{dlg.uxClose();openProductEditor({id,fromWarehouse:true})};
    box.querySelectorAll('[data-pick]').forEach(b=>{b.onclick=()=>go(Number(b.dataset.pick))});
    box.querySelectorAll('.plat-whlist__row').forEach(r=>{
      r.onclick=e=>{if(e.target.closest('[data-pick]'))return;go(Number(r.dataset.id))};
    });
  }catch(e){box.innerHTML='<div class="empty">加载失败：'+esc(e.message)+'</div>'}
}
/* ── 规格矩阵弹层 ─────────────────────────────────────────────────────────
   返回 {colors:[{name,hex}],sizes:[…]}（确定）/ {colors:[],sizes:[]}（跳过矩阵）/ null（取消）。
   颜色是动态行（名称 + 色值 + 删除），尺码是逗号分隔单行 —— 尺码本来就是
   S/M/L 这种短词，做成动态行的交互成本远高于收益。 */
async function prodMatrixDialog(initial){
  initial=initial||{};
  let colors=(initial.colors||[]).map(c=>({name:c.name||'',hex:c.hex||''}));
  /* resolve 提到外层：onClose（× / Esc / 点遮罩）在弹窗创建时就要能调到它。 */
  let _resolve=null;
  const dlg=uxDialog({title:initial.title||'规格矩阵',desc:initial.desc||'按 颜色 × 尺码 一次生成所有 SKU 组合；已存在的组合会跳过，不会重置已调好的库存与条码。',wide:true,
    onClose:()=>_resolve&&_resolve(null),
    body:'<div class="plat-mx">'
      +'<div><div class="plat-mx__label">颜色 <em>可留空；色值手填 #RRGGBB，用于 C 端色块</em></div><div class="plat-mx__chips" id="mxColors"></div>'
      +'<div style="margin-top:8px"><button class="btn ghost plat-mx__add" type="button" id="mxAddColor">＋ 添加颜色</button></div></div>'
      +'<div><div class="plat-mx__label">尺码 <em>逗号分隔，例如 S,M,L,XL 或 38,39,40,41</em></div>'
      +'<input class="plat-mx__sizes" id="mxSizes" placeholder="S, M, L, XL" value="'+esc((initial.sizes||[]).join(', '))+'"></div>'
      +'<div class="plat-mx__preview" id="mxPreview"></div>'
      +'<div class="plat-mx__hint">库存真源在规格层：每个组合都是独立 SKU，期初库存落在第一个组合上。<br>不配任何颜色 / 尺码时，系统只建一个「默认」规格，C 端照常可买。</div>'
      +'</div>',
    foot:'<button class="btn ghost" type="button" data-skip>不配矩阵</button><button class="btn" type="button" data-ok>生成矩阵</button>'});
  /* 色值只用文本框手填（2026-10-25）：不用系统取色盘，左边小方块退化成纯预览。 */
  const chip=i=>{const hex=platNormHex(colors[i].hex);
    return '<span class="plat-mx__chip" data-i="'+i+'"><span class="plat-mx__swatch'+(hex?'':' plat-mx__swatch--empty')+'"'+(hex?' style="background:'+hex+'"':'')+'></span>'
    +'<input class="plat-mx__chipname" type="text" value="'+esc(colors[i].name)+'" placeholder="颜色名" style="width:88px;border:0;background:none;font-size:12.5px;font-weight:700">'
    +'<input class="plat-mx__chiphex" type="text" value="'+esc(hex)+'" placeholder="#RRGGBB" maxlength="7" spellcheck="false" autocomplete="off" aria-label="色值（手填，例如 #2B2B2B）">'
    +'<button type="button" aria-label="删除该颜色">×</button></span>'};
  /* syncPreview 只刷预览文字；paint 才整块重建 chips。
     分开是为了打字时不再重建 DOM —— 原来每敲一个字 paint() 一次，
     输入框被换掉、焦点丢失，颜色名根本打不完整。 */
  const syncPreview=()=>{
    const sizes=parseSizes();
    const n=Math.max(1,colors.length)*Math.max(1,sizes.length);
    dlg.querySelector('#mxPreview').textContent=colors.length&&sizes.length
      ?('将生成 '+colors.length+' 色 × '+sizes.length+' 码 = '+n+' 个 SKU：'+colors.slice(0,3).map(c=>c.name||'未命名').join(' / ')+(colors.length>3?' 等':'')+' × '+sizes.slice(0,6).join(',')+(sizes.length>6?' 等':''))
      :(colors.length||sizes.length)?'将生成 '+n+' 个 SKU':'未配置矩阵：只建一个「默认」规格';
  };
  const paint=()=>{
    dlg.querySelector('#mxColors').innerHTML=colors.map((_,i)=>chip(i)).join('');
    syncPreview();
  };
  const parseSizes=()=>(dlg.querySelector('#mxSizes').value||'').split(/[,，]/).map(s=>s.trim()).filter(Boolean);
  dlg.querySelector('#mxColors').addEventListener('click',e=>{
    const del=e.target.closest('button[aria-label="删除该颜色"]');
    if(del){const i=Number(del.closest('.plat-mx__chip').dataset.i);colors.splice(i,1);paint();return}
  });
  dlg.querySelector('#mxColors').addEventListener('input',e=>{
    const chipEl=e.target.closest('.plat-mx__chip');if(!chipEl)return;
    const i=Number(chipEl.dataset.i);
    if(e.target.classList.contains('plat-mx__chipname')){colors[i].name=e.target.value.trim();syncPreview();return}
    if(e.target.classList.contains('plat-mx__chiphex')){
      colors[i].hex=e.target.value.trim();
      const hex=platNormHex(e.target.value),sw=chipEl.querySelector('.plat-mx__swatch');
      if(sw){sw.style.background=hex||'';sw.classList.toggle('plat-mx__swatch--empty',!hex)}
      if(hex)e.target.classList.remove('is-bad');
    }
  });
  /* 失焦补全写法：2b2b2b → #2B2B2B（打字过程中不改，免得吃掉还没写完的字符）。
     写错了标红留着，不清空 —— 清空等于把用户填的色号悄悄抹掉。 */
  dlg.querySelector('#mxColors').addEventListener('focusout',e=>{
    const el=e.target;if(!el||!el.classList||!el.classList.contains('plat-mx__chiphex'))return;
    const chipEl=el.closest('.plat-mx__chip');if(!chipEl)return;
    const raw=(el.value||'').trim(),hex=platNormHex(raw);
    if(hex){el.value=hex;el.classList.remove('is-bad')}else if(raw)el.classList.add('is-bad');else el.classList.remove('is-bad');
    colors[Number(chipEl.dataset.i)].hex=raw;
    const sw=chipEl.querySelector('.plat-mx__swatch');
    if(sw){sw.style.background=hex||'';sw.classList.toggle('plat-mx__swatch--empty',!hex)}
  });
  dlg.querySelector('#mxAddColor').onclick=()=>{colors.push({name:'',hex:''});paint();dlg.querySelector('#mxColors').lastElementChild?.querySelector('.plat-mx__chipname')?.focus()};
  dlg.querySelector('#mxSizes').addEventListener('input',syncPreview);
  paint();
  return await new Promise(resolve=>{
    _resolve=resolve;
    let done=false;
    const fin=v=>{if(done)return;done=true;resolve(v)};
    dlg.querySelector('[data-skip]').onclick=()=>{fin({colors:[],sizes:[]});dlg.uxClose()};
    dlg.querySelector('[data-ok]').onclick=()=>{
      const sizes=parseSizes();
      const named=colors.filter(c=>c.name);
      if(!named.length&&!sizes.length){fin({colors:[],sizes:[]});dlg.uxClose();return}
      if(colors.length&&!named.length){toast('颜色还没有填名称');return}
      const bad=colors.filter(c=>(c.hex||'').trim()&&!platNormHex(c.hex));
      if(bad.length){toast('色值请填 #RRGGBB，例如 #2B2B2B');return}
      fin({colors:named.map(c=>({name:c.name,hex:platNormHex(c.hex)})),sizes});
      dlg.uxClose();
    };
  });
}
/* 商品描述单独可改：C 端详情页的「商品介绍」读的就是 products.description，
   上架后补文案不需要动价格库存，也不该触发 commerce 重同步以外的噪音。
   六维（品牌 / 品类 / 人群 / 季节 / 系列 / 面料）在这里一起改：品类同时回写
   category 文本列，C 端副标题、Medusa 同步、老统计都还在读它。 */
async function editProduct(id){
  /* 2026-10-24：编辑也走单页编辑器 —— 改个介绍顺手就能换头图、补一张详情图、
     追加两个尺码，不再需要「先保存基本信息 → 再进图片管理器」两次往返。 */
  if(typeof openProductEditor!=='function'){
    await showAlert({title:'页面未就绪',message:'商品编辑器脚本没有加载成功，请刷新页面后重试。'});
    return;
  }
  await loadProductDicts();
  await openProductEditor({id});
}
/* V1.1：上架受「图/详情/售价」三道闸校验（后端 400），失败必须把原因弹给人看。 */
async function toggleProduct(id,status){
  try{await api(`/api/platform/products/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:status==='active'?'inactive':'active'})});loadProducts()}
  catch(e){showAlert({title:status==='active'?'暂不能上架':'操作失败',message:e.message})}
}
/* 俱乐部提交的上下架申请。平台自己有 toggleProduct 直接改，但俱乐部没有这个权限，
   只能走申请；批准即写 products.status，C 端商城的可见性才跟着变。 */
async function loadVisibilityRequests(){try{skel('#visibilityRequestList',3);let list=await api('/api/platform/product-visibility-requests');$('#visibilityRequestList').innerHTML=list.map(x=>`<div class="list-row"><div class="list-row__main"><div class="list-row__title">${esc(x.club_name)} · ${esc(x.product_name)} <span class="tag ${x.action==='on'?'':'orange'}">${x.action==='on'?'申请上架':'申请下架'}</span></div><div class="list-row__sub">当前 ${esc(enumCn(x.product_status))} · ${esc(x.note||'')} · 提交于 ${esc(x.created_at||'')}${x.decided_note?' · 处理意见 '+esc(x.decided_note):''}</div></div><div class="list-row__end">${x.status==='pending'?`<button class="btn secondary" onclick="decideVisibility(${x.id},'approved')">批准</button> <button class="btn ghost" onclick="decideVisibility(${x.id},'rejected')">驳回</button>`:`<span class="tag">${x.status==='approved'?'已批准':'已驳回'}</span>`}</div></div>`).join('')||'<div class="empty">暂无上下架申请</div>'}catch(e){loaderError('#visibilityRequestList',e,'loadVisibilityRequests 加载失败')}}
async function decideVisibility(id,decision){if(!(await showConfirm({title:decision==='approved'?'批准上下架申请':'驳回上下架申请',message:decision==='approved'?'批准后会立即写入商品状态，C 端商城可见性随之变化。':'驳回后俱乐部会看到处理结果，商品状态不变。',confirmText:decision==='approved'?'确认批准':'确认驳回'})))return;try{await api(`/api/platform/product-visibility-requests/${id}/decide`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({decision})});toast(decision==='approved'?'已批准，商品状态已更新':'已驳回');await loadVisibilityRequests()}catch(e){showAlert({title:'处理失败',message:e.message})}}
/* 订单履约列表：筛选走服务端（俱乐部 / 时间 / 用户名 / 手机号），
   SQL 拼装在本函数里，筛选条与物流界面在同目录 order-logistics.js。
   ★ 表格带 data-ux-skip：experience-core 的通用「筛选当前列表」是客户端
     模糊匹配，只能过已经渲染出来的行，跟这里的四维筛选互相打架。 */
function orderLogCell(x){
  if(!x.carrier&&!x.tracking_no)return '<span class="sub">待发货</span>';
  const trace=x.tracking_no?`<button class="btn ghost sm" style="margin-top:4px" onclick="openShipmentTimeline(${x.id})">轨迹</button>`:'';
  return `<div class="plat-ordlog"><b>${esc(x.carrier||'承运商')}</b><span class="sub">${esc(x.tracking_no||'')}</span>${trace}</div>`;
}
/* 外部履约桥（2026-11-06）：PEAKTRACE 代发订单的行内状态 chip。
   ★ 区分「物流已妥投·待确认收货」与「已签收」：上游回传 delivered 只代表物流妥投，
   订单主状态仍是 shipped（待用户确认/自动确认），只有 gear_orders.status='delivered'
   才是真正交易完成。两者不能混为一谈，否则会误导运营认为订单已终结。 */
function externalChip(x){
  const f=x.externalFulfillment; if(!f)return '';
  const confirmed=x.status==='delivered';
  const st=f.fulfillStatus==='delivered'?(confirmed?'已签收':'已妥投·待确认收货')
           :f.fulfillStatus==='shipped'?'已发货':'待供应商发货';
  const cls=f.fulfillStatus==='awaiting_shipment'?'orange':'';
  return `<span class="tag ${cls}">PEAKTRACE 代发 · ${st}</span>`
    +(f.pushStatus==='failed'?`<span class="tag orange">推送失败<div class="sub" style="font-weight:400;max-width:260px;white-space:normal">${esc(f.pushError||'原因未知，请点「同步供应商状态」重试')}</div></span>`:'');
}
/* 手动兜底：推一批待同步订单 + 拉一批供应商发货状态（后端三段式，幂等）。 */
async function syncExternalFulfillment(){
  try{
    const r=await api('/api/platform/external-fulfillment/sync',{method:'POST'});
    const p=(r&&r.push)||{},l=(r&&r.pull)||{};
    toast(`同步完成：推送成功 ${p.pushed||0} / 失败 ${p.failed||0}，状态更新 ${l.updated||0}`);
    loadOrders();
  }catch(e){showAlert({title:'同步失败',message:e.message})}
}
/* ==========================================================================
   PEAKTRACE 销售结账单（2026-11-06 / #640）
   v1 只有「刷新」按钮 + 全量流水表；v2 是按账期出具的财务对账单：
   筛选 / 分组 / 可结算口径 / 批量结算 / CSV 下载 / A4 打印 / 出账留痕。
   所有 inline onclick 用到的函数都显式挂到 window，避免被后续脚本覆盖。
   ========================================================================== */
var pkState={data:null,selected:{},loading:false};
function pkS(v){return v==null?'':String(v)}
function pkY(v){return '¥'+Number(v||0).toFixed(2)}
function pkEl(id){return document.getElementById(id)}
function pkVal(id){var e=pkEl(id);return e?String(e.value||'').trim():''}
function pkChecked(id){var e=pkEl(id);return !!(e&&e.checked)}
function pkCut(v,n){v=pkS(v);return v.length>n?v.slice(0,n)+'…':v}

function pkFilterParams(){
  return {date_from:pkVal('pkDateFrom'),date_to:pkVal('pkDateTo'),
    date_by:pkVal('pkDateBy')||'order',group_by:pkVal('pkGroupBy')||'none',
    brand:pkVal('pkBrand'),club:pkVal('pkClub'),
    settle_status:pkVal('pkSettleStatus')||'all',
    fulfill_status:pkVal('pkFulfillStatus')||'all',
    push_status:pkVal('pkPushStatus')||'all',q:pkVal('pkQ'),
    min_amount:pkVal('pkMinAmount'),max_amount:pkVal('pkMaxAmount'),
    billable:pkChecked('pkBillable')?'1':''};
}
function pkQuery(p){
  var out=[];
  Object.keys(p||{}).forEach(function(k){
    var v=p[k];
    if(v!==''&&v!==null&&v!==undefined)out.push(encodeURIComponent(k)+'='+encodeURIComponent(v));
  });
  return out.join('&');
}
function pkFillSelect(id,items,allLabel,allValue,keep){
  var el=pkEl(id);if(!el)return;
  var old=keep?el.value:'';
  var html='<option value="'+esc(allValue)+'">'+esc(allLabel)+'</option>';
  (items||[]).forEach(function(o){
    var v=(typeof o==='string')?o:pkS(o.value);
    var l=(typeof o==='string')?o:pkS(o.label);
    /* dateBy/groupBy 的枚举首项本来就是默认值，别再重复插一个同 value 的「全部」项，
       否则 select 里出现两个 none / 两个 order，用户看着像筛选坏了。 */
    if(v===allValue)return;
    html+='<option value="'+esc(v)+'">'+esc(l)+'</option>';
  });
  el.innerHTML=html;
  if(keep&&old)el.value=old;
}
function pkSyncOptions(f,keep){
  if(!f)return;
  pkFillSelect('pkDateBy',f.dateBy,'按下单日','order',keep);
  pkFillSelect('pkGroupBy',f.groupBy,'不分组','none',keep);
  pkFillSelect('pkBrand',f.brands,'全部品牌','',keep);
  pkFillSelect('pkClub',f.clubs,'全部俱乐部','',keep);
  pkFillSelect('pkSettleStatus',f.settleStatuses,'全部结算状态','all',keep);
  pkFillSelect('pkFulfillStatus',f.fulfillStatuses,'全部履约状态','all',keep);
  pkFillSelect('pkPushStatus',f.pushStatuses,'全部推送状态','all',keep);
}
function pkDateStr(r,by){
  var v=by==='pushed'?r.pushedAt:(by==='fulfilled'?r.fulfilledAt:r.orderCreated);
  return pkS(v).slice(0,10);
}
function pkStatusTag(x){
  var cls=x.settleStatus==='settled'?'is-done':x.settleStatus==='void'?'is-muted':'is-warn';
  return '<span class="plat-pk-tag '+cls+'">'+esc(x.settleStatusCn||'待结算')+'</span>';
}
function pkPushTag(x){
  var cls=x.pushStatus==='failed'?'is-bad':x.pushStatus==='pushed'?'':'is-muted';
  return '<span class="plat-pk-tag '+cls+'">'+esc(x.pushStatusCn||'-')+'</span>';
}
function pkFulfillTag(x){
  var cls=x.fulfillStatus==='delivered'?'is-done':x.fulfillStatus==='shipped'?'':'is-muted';
  return '<span class="plat-pk-tag '+cls+'">'+esc(x.fulfillStatusCn||'-')+'</span>';
}

async function loadPeaktraceSettlement(){
  if(pkState.loading)return;
  pkState.loading=true;
  try{
    var qs=pkQuery(pkFilterParams());
    var r=await api('/api/platform/external-fulfillment/settlement'+(qs?'?'+qs:''));
    pkState.data=r||{};
    pkState.selected={};
    pkSyncOptions(pkState.data.filters,true);
    pkRender(pkState.data);
  }catch(e){showAlert({title:'加载失败',message:e.message})}
  finally{pkState.loading=false}
}

function pkRender(r){
  var st=r.statement||{},t=r.totals||{},orders=r.orders||[],by=(r.applied&&r.applied.date_by)||'order';
  pkEl('pkStatementHead').innerHTML=
    '<div class="plat-pk-statement__top"><div><div class="plat-pk-statement__no">'+esc(pkS(st.no))+'</div>'+
      '<div class="plat-pk-statement__title">'+esc(pkS(st.title||'PEAKTRACE 销售结账单'))+' · '+esc(pkS(st.currency||'CNY'))+'</div></div>'+
      '<div class="plat-pk-statement__stamp">生成时间 '+esc(pkS(st.generatedAt))+'<br>日期口径 '+esc(pkS(st.dateByCn))+' · 分组 '+esc(pkS(st.groupByCn))+'</div></div>'+
    '<div class="plat-pk-statement__grid">'+
      '<div><b>付款方</b><span>'+esc(pkS(st.payer))+'</span></div>'+
      '<div><b>收款方</b><span>'+esc(pkS(st.payee))+'</span></div>'+
      '<div><b>账期</b><span>'+esc(pkS(st.periodFrom)||'不限')+' ~ '+esc(pkS(st.periodTo)||'不限')+'</span></div>'+
      '<div><b>全局结算比例</b><span>'+Number(st.rate||1).toFixed(2)+'（品牌专属比例优先）</span></div>'+
    '</div>'+
    '<div class="plat-pk-statement__desc">筛选口径：'+esc(pkS(st.filterDesc)||'全部代发订单')+'</div>';

  pkEl('pksettleMetrics').innerHTML=
    '<div class="stat"><div class="stat__v">'+Number(t.count||0)+'</div><div class="stat__k">本账单笔数 · '+Number(t.quantity||0)+' 件</div></div>'+
    '<div class="stat"><div class="stat__v">'+pkY(t.externalSubtotal)+'</div><div class="stat__k">外部零售小计</div></div>'+
    '<div class="stat"><div class="stat__v">'+pkY(t.pendingPayable)+'</div><div class="stat__k">本期可结算（未结）· '+Number(t.billableCount||0)+' 笔</div></div>'+
    '<div class="stat"><div class="stat__v">'+pkY(t.settledPayable)+'</div><div class="stat__k">累计已结算</div></div>';

  pkEl('pkRowCount').textContent='共 '+orders.length+' 行 · 可结算 '+Number(t.billableCount||0)+' 行';
  pkEl('pksettleRows').innerHTML=orders.map(function(x){
    var items=(x.items||[]).map(function(i){
      return '<div class="plat-pk-item">'+esc(pkCut(i.sku||'-',26))+' · '+esc(pkCut(i.name||'',28))+
        '<br><i>'+pkY(i.unitPrice)+' × '+Number(i.quantity||0)+' = '+pkY(i.subtotal)+'</i></div>';
    }).join('')||'<span class="sub">无外部商品明细</span>';
    var anom=(x.anomalies||[]).length?'<div class="plat-pk-anom">⚠ '+esc(x.anomalies.join('；'))+'</div>':'';
    var reason=(!x.billable&&(x.blockedReasons||[]).length)?'<div class="plat-pk-reason">不可结算：'+esc(x.blockedReasons.join('；'))+'</div>':'';
    var ship=x.fulfilledAt?pkS(x.fulfilledAt).slice(0,10):(x.pushedAt?pkS(x.pushedAt).slice(0,10):'-');
    var logistics=(x.carrier?esc(x.carrier)+' ':'')+(x.trackingNo?esc(x.trackingNo):'');
    return '<tr>'+
      '<td><input type="checkbox" data-pk-id="'+Number(x.orderId)+'" onchange="pkSelectOne('+Number(x.orderId)+',this.checked)"></td>'+
      '<td class="plat-pk-cell"><div class="plat-pk-id">#'+Number(x.orderId)+'</div>'+
        '<div class="sub">'+esc(pkCut(x.externalRef||'无渠道单号',30))+'</div>'+
        '<div class="sub">'+esc(pkCut(x.externalOrderId||'未回写上游单号',30))+'</div>'+
        '<div class="sub">账期 '+esc(pkDateStr(x,by)||'-')+'</div></td>'+
      '<td class="plat-pk-cell">'+esc(x.club||'未归属俱乐部')+'<div class="sub">'+esc(x.buyer||'-')+'</div>'+
        '<div class="sub">'+esc(x.brand||'PEAKTRACE')+'</div></td>'+
      '<td>'+items+'</td>'+
      '<td class="plat-pk-num">'+Number(x.quantity||0)+'</td>'+
      '<td class="plat-pk-num">'+pkY(x.externalSubtotal)+'</td>'+
      '<td class="plat-pk-num">'+Number(x.settlementRate||1).toFixed(2)+
        '<div class="sub">'+(x.settlementRateSource==='brand'?'品牌专属':'全局默认')+'</div></td>'+
      '<td class="plat-pk-pay">'+pkY(x.payable)+'</td>'+
      '<td>'+pkStatusTag(x)+(x.settledAt?'<div class="sub">'+esc(pkS(x.settledAt).slice(0,10))+'</div>':'')+
        (x.settleNote?'<div class="sub">'+esc(pkCut(x.settleNote,18))+'</div>':'')+
        (x.billable?'':'<div class="plat-pk-reason">不计入本期</div>')+'</td>'+
      '<td class="plat-pk-cell">'+pkPushTag(x)+' '+pkFulfillTag(x)+
        '<div class="sub">妥投/推送 '+esc(ship)+'</div>'+
        (logistics?'<div class="sub">'+logistics+'</div>':'')+anom+reason+'</td></tr>';
  }).join('')||'<tr><td colspan="10" class="sub" style="text-align:center;padding:22px">当前筛选下没有 PEAKTRACE 代发订单</td></tr>';
  var ca=pkEl('pkCheckAll');if(ca)ca.checked=false;
  pkUpdateSelectionHint();

  var groups=r.groups||[];
  pkEl('pkGroups').innerHTML=groups.length?
    ('<div class="plat-pk-tablewrap__cap">分组小计 · '+esc(pkS(st.groupByCn)||'')+'</div><div class="plat-pk-subgrid">'+
      groups.map(function(g){
        return '<div class="plat-pk-subcard"><b>'+esc(g.key)+'</b>'+
          '<div>'+Number(g.count)+' 笔 · '+Number(g.quantity)+' 件</div>'+
          '<div>零售小计 '+pkY(g.externalSubtotal)+' / 应付 '+pkY(g.payable)+'</div>'+
          '<div>其中可结算 '+pkY(g.billablePayable)+'</div></div>';
      }).join('')+'</div>'):
    '<div class="plat-pk-subgrid"><div class="sub">未启用分组小计。可在筛选面板选「按品牌 / 俱乐部 / 日期 / 结算状态」后点查询。</div></div>';

  pkEl('pkTotals').innerHTML='<div class="plat-pk-total__row"><div class="plat-pk-total__box">'+
    '<div>流水应付合计<strong>'+pkY(t.payable)+'</strong></div>'+
    '<div>本期可结算（未结）<strong>'+pkY(t.pendingPayable)+'</strong></div>'+
    '<div>累计已结算<strong>'+pkY(t.settledPayable)+'</strong></div>'+
    '<div>已冲销<strong>'+pkY(t.voidPayable)+'</strong></div></div>'+
    '<div class="plat-pk-total__words">本期应付大写：'+esc(pkS(st.payableInWords))+'</div></div>';
}

function pkUpdateSelectionHint(){
  var n=Object.keys(pkState.selected).filter(function(k){return pkState.selected[k]}).length;
  var el=pkEl('pkSelectionHint');if(el)el.textContent='已选 '+n+' 笔';
}
function pkSelectOne(id,on){pkState.selected[id]=!!on;pkUpdateSelectionHint()}
function pkToggleAll(on){
  document.querySelectorAll('#pksettleRows input[data-pk-id]').forEach(function(cb){
    cb.checked=!!on;pkState.selected[cb.getAttribute('data-pk-id')]=!!on;
  });
  pkUpdateSelectionHint();
}
function pkApplyFilters(){return loadPeaktraceSettlement()}
function pkResetFilters(){
  ['pkDateFrom','pkDateTo','pkQ','pkMinAmount','pkMaxAmount'].forEach(function(id){var e=pkEl(id);if(e)e.value=''});
  var e=pkEl('pkBillable');if(e)e.checked=false;
  ['pkDateBy','pkGroupBy','pkBrand','pkClub','pkSettleStatus','pkFulfillStatus','pkPushStatus'].forEach(function(id){
    var x=pkEl(id);if(x)x.selectedIndex=0;
  });
  return loadPeaktraceSettlement();
}
function pkISO(d){var m=d.getMonth()+1,day=d.getDate();return d.getFullYear()+'-'+(m<10?'0':'')+m+'-'+(day<10?'0':'')+day}
function pkQuickPeriod(kind){
  var from=pkEl('pkDateFrom'),to=pkEl('pkDateTo');if(!from||!to)return;
  var now=new Date(),a,b;
  if(kind==='all'){a=b=null}
  else if(kind==='month'){a=new Date(now.getFullYear(),now.getMonth(),1);b=new Date(now.getFullYear(),now.getMonth()+1,0)}
  else if(kind==='lastmonth'){a=new Date(now.getFullYear(),now.getMonth()-1,1);b=new Date(now.getFullYear(),now.getMonth(),0)}
  else{b=new Date(now);a=new Date(now.getTime()-29*86400000)}
  from.value=a?pkISO(a):'';to.value=b?pkISO(b):'';
  return loadPeaktraceSettlement();
}

async function pkDownload(){
  var qs=pkQuery(pkFilterParams());
  try{
    var resp=await fetch('/api/platform/external-fulfillment/settlement/export'+(qs?'?'+qs:''),{credentials:'same-origin'});
    if(!resp.ok)throw new Error('HTTP '+resp.status);
    var blob=await resp.blob();
    var no=(pkState.data&&pkState.data.statement&&pkState.data.statement.no)||'bill';
    var a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download='PEAKTRACE销售结账单_'+no+'.csv';
    document.body.appendChild(a);a.click();
    setTimeout(function(){URL.revokeObjectURL(a.href);if(a.parentNode)a.parentNode.removeChild(a)},1500);
    toast('账单 CSV 已下载，出账记录已留痕');
  }catch(e){showAlert({title:'下载失败',message:e.message})}
}

function pkPrintRows(d){
  var by=(d.applied&&d.applied.date_by)||'order';
  return (d.orders||[]).map(function(x,n){
    var items=(x.items||[]).map(function(i){
      return esc(pkS(i.sku))+' '+esc(pkS(i.name))+' '+pkY(i.unitPrice)+'×'+Number(i.quantity||0)+'='+pkY(i.subtotal);
    }).join('；')||'—';
    return '<tr><td class="num">'+(n+1)+'</td>'+
      '<td>#'+Number(x.orderId)+'<br>'+esc(pkS(x.externalRef))+'<br>'+esc(pkS(x.externalOrderId))+'</td>'+
      '<td class="nowrap">'+esc(pkDateStr(x,by)||'-')+'</td>'+
      '<td>'+esc(pkS(x.club))+'<br>'+esc(pkS(x.buyer))+'</td>'+
      '<td class="nowrap">'+esc(pkS(x.brand))+'</td>'+
      '<td>'+items+'</td>'+
      '<td class="num">'+Number(x.quantity||0)+'</td>'+
      '<td class="num">'+pkY(x.externalSubtotal)+'</td>'+
      '<td class="num">'+Number(x.settlementRate||1).toFixed(2)+'</td>'+
      '<td class="num">'+pkY(x.payable)+'</td>'+
      '<td>'+esc(pkS(x.settleStatusCn))+'</td>'+
      '<td>'+esc(pkS(x.fulfillStatusCn))+'<br>'+esc(pkS(x.carrier))+' '+esc(pkS(x.trackingNo))+'</td></tr>';
  }).join('');
}
function pkPrintHtml(d){
  var st=d.statement||{},t=d.totals||{},groups=d.groups||[];
  var gh='';
  if(groups.length){
    gh='<div class="pk-print__groups"><b>分组小计（'+esc(pkS(st.groupByCn))+'）</b><table><thead><tr>'+
      '<th>分组</th><th class="num">笔数</th><th class="num">件数</th><th class="num">零售小计</th>'+
      '<th class="num">应付</th><th class="num">其中可结算</th></tr></thead><tbody>'+
      groups.map(function(g){return '<tr><td>'+esc(g.key)+'</td><td class="num">'+Number(g.count)+'</td>'+
        '<td class="num">'+Number(g.quantity)+'</td><td class="num">'+pkY(g.externalSubtotal)+'</td>'+
        '<td class="num">'+pkY(g.payable)+'</td><td class="num">'+pkY(g.billablePayable)+'</td></tr>'}).join('')+
      '</tbody></table></div>';
  }
  return '<div class="pk-print">'+
    '<div class="pk-print__title">PEAKTRACE 销售结账单</div>'+
    '<div class="pk-print__no">账单号 '+esc(pkS(st.no))+'　·　币种 '+esc(pkS(st.currency))+'　·　生成时间 '+esc(pkS(st.generatedAt))+'</div>'+
    '<div class="pk-print__meta">'+
      '<div><b>付款方：</b>'+esc(pkS(st.payer))+'</div>'+
      '<div><b>收款方：</b>'+esc(pkS(st.payee))+'</div>'+
      '<div><b>账期：</b>'+esc(pkS(st.periodFrom)||'不限')+' ~ '+esc(pkS(st.periodTo)||'不限')+'</div>'+
      '<div><b>日期口径：</b>'+esc(pkS(st.dateByCn))+'</div>'+
      '<div><b>结算比例：</b>'+Number(st.rate||1).toFixed(2)+'（品牌专属优先）</div>'+
    '</div>'+
    '<div class="pk-print__desc">筛选口径：'+esc(pkS(st.filterDesc))+'　｜　口径说明：仅「已推送供应商 + 上游已妥投 + 主订单已发货 + 未退款/未冲销」计入本期可结算。</div>'+
    '<table><colgroup><col style="width:3%"><col style="width:13%"><col style="width:8%"><col style="width:9%">'+
      '<col style="width:8%"><col style="width:20%"><col style="width:4%"><col style="width:7%">'+
      '<col style="width:4%"><col style="width:8%"><col style="width:6%"><col style="width:10%"></colgroup>'+
      '<thead><tr><th class="num">序</th><th>单号 / 渠道单号 / 上游单号</th><th>账期日期</th><th>俱乐部 / 买家</th>'+
      '<th>品牌</th><th>商品明细（SKU·名称·单价×数量=小计）</th><th class="num">件数</th>'+
      '<th class="num">零售小计</th><th class="num">比例</th><th class="num">应付</th><th>结算</th><th>履约 / 物流</th></tr></thead>'+
      '<tbody>'+(pkPrintRows(d)||'<tr><td colspan="12" style="text-align:center">本账期无结算明细</td></tr>')+'</tbody></table>'+
    '<div class="pk-print__sum">本账单 '+Number(t.count||0)+' 笔 / '+Number(t.quantity||0)+' 件　·　外部零售小计 '+pkY(t.externalSubtotal)+
      '　·　流水应付合计 '+pkY(t.payable)+'　·　<b>本期可结算（未结）'+pkY(t.pendingPayable)+'</b>　·　累计已结算 '+pkY(t.settledPayable)+
      '<br>本期应付金额大写：<b>'+esc(pkS(st.payableInWords))+'</b></div>'+gh+
    '<div class="pk-print__sign"><div>制表（ClubOS 财务）：</div><div>复核：</div>'+
      '<div>付款方确认（ClubOS）：</div><div>收款方确认（PEAKTRACE）：</div><div>结算日期：　　年　　月　　日</div></div>'+
    '<div class="pk-print__foot"><span>本账单由 ClubOS 总平台按选定账期与筛选口径自动生成，双方各执一份作为货品结算凭据。</span>'+
      '<span>账单号 '+esc(pkS(st.no))+'</span></div></div>';
}
function pkPrint(){
  var d=pkState.data;
  if(!d){toast('请先加载账单');return}
  var area=pkEl('pkPrintArea');
  if(!area){area=document.createElement('div');area.id='pkPrintArea';document.body.appendChild(area)}
  area.innerHTML=pkPrintHtml(d);
  document.body.classList.add('pk-printing');
  var done=function(){document.body.classList.remove('pk-printing');window.removeEventListener('afterprint',done)};
  window.addEventListener('afterprint',done);
  /* 打印留痕走原生 fetch（fire-and-forget）：api() 会挂全局写忙碌遮罩，
     打印瞬间若遮罩还在，可能被一起渲染进版面或打断打印对话框。 */
  fetch('/api/platform/external-fulfillment/settlement/audit',{method:'POST',credentials:'same-origin',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action:'print',filters:d.applied||{},note:'打印账单 '+(d.statement&&d.statement.no||'')})}).catch(function(){});
  setTimeout(function(){window.print()},80);
}
async function pkIssue(){
  var d=pkState.data;if(!d)return;
  var t=d.totals||{};
  if(!window.confirm('出具账单：将把当前筛选下「可结算且待结算」的 '+Number(t.billableCount||0)+' 笔（'+pkY(t.pendingPayable)+'）标记为已结算，并写入出账记录。确认继续？'))return;
  try{
    var r=await api('/api/platform/external-fulfillment/settlement/audit',{method:'POST',allowRepeat:true,
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action:'issue',filters:d.applied||{},note:'出具账单 '+(d.statement&&d.statement.no||'')})});
    toast('账单已出具，'+(r.issued||0)+' 笔标记为已结算');
    await loadPeaktraceSettlement();
  }catch(e){showAlert({title:'出具失败',message:e.message})}
}
async function pkMark(status){
  var ids=Object.keys(pkState.selected).filter(function(k){return pkState.selected[k]}).map(Number);
  if(!ids.length){toast('请先勾选要标记的订单');return}
  var label={settled:'已结算',void:'已冲销',pending:'撤销结算（回到待结算）'}[status]||status;
  if(!window.confirm('确认把选中的 '+ids.length+' 笔标记为「'+label+'」？'))return;
  try{
    await api('/api/platform/external-fulfillment/settlement/mark',{method:'POST',allowRepeat:true,
      headers:{'Content-Type':'application/json'},body:JSON.stringify({orderIds:ids,status:status})});
    toast('已标记 '+ids.length+' 笔为「'+label+'」');
    await loadPeaktraceSettlement();
  }catch(e){showAlert({title:'标记失败',message:e.message})}
}
async function pkLoadAudit(){
  var box=pkEl('pkAuditList');if(!box)return;
  try{
    var r=await api('/api/platform/external-fulfillment/settlement/audit?limit=30');
    var items=(r&&r.items)||[];
    if(!items.length){box.innerHTML='<div class="sub" style="padding:6px 0">暂无出账记录。下载、打印或出具账单后会自动留痕。</div>';return}
    box.innerHTML='<table class="table"><thead><tr><th>时间</th><th>动作</th><th>账单号</th><th>账期</th><th>笔数</th><th>应付</th><th>备注</th></tr></thead><tbody>'+
      items.map(function(a){
        return '<tr><td>'+esc(pkS(a.createdAt))+'</td><td>'+esc(pkS(a.actionCn))+'</td>'+
          '<td>'+esc(pkS(a.statementNo))+'</td><td>'+esc(pkS(a.periodFrom)||'-')+' ~ '+esc(pkS(a.periodTo)||'-')+'</td>'+
          '<td>'+Number(a.orderCount||0)+'</td><td>'+pkY(a.payable)+'</td><td>'+esc(pkS(a.note))+'</td></tr>';
      }).join('')+'</tbody></table>';
  }catch(e){box.innerHTML='<div class="sub">加载失败：'+esc(e.message)+'</div>'}
}
/* inline onclick 显式导出，避免后续脚本重定义同名全局 */
window.pkApplyFilters=pkApplyFilters;window.pkResetFilters=pkResetFilters;
window.pkQuickPeriod=pkQuickPeriod;window.pkDownload=pkDownload;window.pkPrint=pkPrint;
window.pkIssue=pkIssue;window.pkMark=pkMark;window.pkToggleAll=pkToggleAll;
window.pkSelectOne=pkSelectOne;window.pkLoadAudit=pkLoadAudit;
window.loadPeaktraceSettlement=loadPeaktraceSettlement;
function orderRowHtml(x){
  const pure=x.externalMode==='pure';
  const shipBtn=(x.status==='refunded'||pure)?'':`<button class="btn secondary" onclick="openShipmentDialog(${x.id})">${x.tracking_no?'更新物流':'发货'}</button>`;
  /* 履约链路按后端下发的拣货进展渲染唯一「下一步」：
     未建拣货任务 → 创建拣货；拣货中 → 去仓储 WMS 完成拣货；已拣货未打包 → 完成打包；已打包 → 标签。
     （打包有服务端前置校验：拣货未完成时提交会被 409「请先完成拣货核对」，所以不给未拣货的行放打包按钮。）
     纯外部订单（PEAKTRACE 代发）货不进本地仓：不给拣货/发货按钮，只显示供应商进度 + 同步按钮。 */
  let fulfill;
  if(pure){
    const waitSync=!x.externalFulfillment||x.externalFulfillment.fulfillStatus==='awaiting_shipment';
    fulfill=externalChip(x)+(waitSync?`<button class="btn ghost" onclick="syncExternalFulfillment(${x.id})">同步供应商状态</button>`:'');
  }else{
    if(x.picked)fulfill='<span class="tag">已打包</span>';
    else if(x.pickState==='picked')fulfill=`<button class="btn ghost" onclick="packOrder(${x.id})">完成打包</button>`;
    else if(x.pickState==='pending')fulfill=`<span class="tag orange">拣货中</span><button class="btn ghost" onclick="gotoWarehousePick()">去完成拣货</button>`;
    else fulfill=`<button class="btn ghost ux-pick-action" onclick="createPick(${x.id})">创建拣货</button>`;
    fulfill+=externalChip(x);
  }
  return `<tr data-order-id="${x.id}" data-status="${esc(x.status)}"><td>#${x.id}</td><td>${esc(x.source_club)}</td><td>${esc(x.buyer)}${x.buyer_phone?`<div class="sub">${esc(x.buyer_phone)}</div>`:''}</td>`
    +`<td>${x.shipping_consignee?esc(x.shipping_consignee)+(x.shipping_phone?' '+esc(x.shipping_phone):'')+(x.shipping_address?'<div class="sub">'+esc(x.shipping_address)+'</div>':''):'<span class="sub">历史订单无地址</span>'}</td>`
    +`<td>${money(x.total)}</td><td><span class="tag ${x.status==='paid'?'orange':''}">${esc(enumCn(x.status))}</span></td>`
    +`<td>${orderLogCell(x)}</td><td>${enumCn(x.after_sales_status,'无')}</td>`
    +`<td><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">${x.commerce_sync_status==='shipment_error'?`<button class="btn ghost" onclick="retryOrderCommerce(${x.id})">重试交易同步</button>`:''}${fulfill}${shipBtn}${x.status==='shipped'?`<button class="btn ghost" onclick="markDelivered(${x.id})">标记签收</button>`:''}${x.status!=='refunded'?`<button class="btn ghost" onclick="refundOrder(${x.id})">全额退款</button>`:''}</div></td></tr>`;
}
async function loadOrders(){
  try{
    skel('#orderRows',4);
    if(typeof ensureOrderFilters==='function')await ensureOrderFilters();
    const q=(typeof orderFilterQuery==='function')?orderFilterQuery():'';
    const a=await api('/api/platform/orders'+(q?'?'+q:''));
    $('#orderRows').innerHTML=a.map(orderRowHtml).join('')||'<tr><td colspan="9" class="empty">没有符合筛选条件的订单</td></tr>';
    const hit=$('#ordFilterHit');if(hit)hit.textContent=a.length?a.length+' 笔订单':'';
  }catch(e){loaderError('#orderRows',e,'loadOrders 加载失败')}
}
async function ship(id){
  /* 发货改走物流适配层（建运单 + 首条轨迹 + 回写订单）。
     旧实现只 PATCH 了订单的 carrier/tracking_no，没有运单与轨迹，也没法接外部系统。 */
  if(typeof openShipmentDialog==='function')return openShipmentDialog(id);
  const v=await showForm({title:'填写物流信息',submitText:'确认发货',fields:[{name:'no',label:'物流单号',value:'SF'+Date.now(),required:true},{name:'carrier',label:'承运商',value:'顺丰'}]});
  if(!v)return;
  await api(`/api/platform/orders/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'shipped',carrier:v.carrier||'顺丰',tracking_no:v.no})});
  loadOrders();toast('物流已更新');
}
async function markDelivered(id){if(!(await showConfirm({title:'标记签收',message:'确认买家已签收？签收后进入售后保障期，佣金冻结。',confirmText:'确认签收'})))return;try{await api(`/api/platform/orders/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'delivered'})});toast('已标记签收，佣金冻结');loadOrders()}catch(e){showAlert({title:'操作失败',message:e.message})}}
async function refundOrder(id){if(!(await showConfirm({title:'确认全额退款',message:'确认全额退款？系统会同步冲回 Gear Points、俱乐部佣金和商城奖励积分。',confirmText:'确认退款',danger:true})))return;try{let r=await api(`/api/platform/orders/${id}/refund`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reason:'平台确认全额退款'})});toast(`订单已退款 · 佣金冲回 ${money(r.commissionReversed||0)}`);loadOrders();loadCommissions();dash()}catch(e){showAlert({title:'退款失败',message:e.message})}}
let platformCommissionRange={from:'',to:''};
function platFmtUtc8(ts){ /* DB 存 UTC；时间戳 +8h 后用 UTC 字段读（★别用 setHours(getHours()+8)，GMT+8 浏览器双重偏移） */
  if(!ts)return '';
  const d=new Date(String(ts).replace(' ','T')+'Z');
  if(isNaN(d))return String(ts).slice(0,16);
  const l=new Date(d.getTime()+8*3600e3);
  const p=n=>String(n).padStart(2,'0');
  return `${p(l.getUTCMonth()+1)}-${p(l.getUTCDate())} ${p(l.getUTCHours())}:${p(l.getUTCMinutes())}`;
}
function platLocalDay(off){const d=new Date(Date.now()+(off||0)*86400e3+8*3600e3);const p=n=>String(n).padStart(2,'0');return `${d.getUTCFullYear()}-${p(d.getUTCMonth()+1)}-${p(d.getUTCDate())}`;}
/* 快捷时间段的选中态：只有点了「自选日期」或手动改日期时才清空，
   否则用户看不出当前到底筛了哪一段（原生 date 输入空值时也会显示灰色 YYYY/MM/DD，很容易误读成"已筛选"）。 */
function platSyncRangeBtns(active){
  document.querySelectorAll('#platRangeBtns .plat-range__btn[data-range]').forEach(b=>{
    b.classList.toggle('is-on', b.getAttribute('data-range')===active);
  });
}
function toggleCommissionCustom(){
  const box=$('#platCommCustom'); if(!box)return;
  const open=box.hasAttribute('hidden');
  if(open)box.removeAttribute('hidden'); else box.setAttribute('hidden','');
  const tg=$('#platRangeToggle'); if(tg)tg.classList.toggle('is-on',open);
  if(open)$('#platCommFrom').focus();
}
function setCommissionRange(preset){
  const t=platLocalDay(0);
  if(preset==='today')platformCommissionRange={from:t,to:t};
  else if(preset==='7d')platformCommissionRange={from:platLocalDay(-6),to:t};
  else if(preset==='month')platformCommissionRange={from:t.slice(0,8)+'01',to:t};
  else platformCommissionRange={from:'',to:''};
  $('#platCommFrom').value=platformCommissionRange.from;$('#platCommTo').value=platformCommissionRange.to;
  platSyncRangeBtns(preset);
  const tg=$('#platRangeToggle'); if(tg)tg.classList.remove('is-on');
  loadCommissions();
}
function applyCommissionRange(){
  platformCommissionRange={from:$('#platCommFrom').value||'',to:$('#platCommTo').value||''};
  platSyncRangeBtns('');
  const tg=$('#platRangeToggle'); if(tg)tg.classList.add('is-on');
  loadCommissions();
}
function clearCommissionRange(){
  $('#platCommFrom').value='';$('#platCommTo').value='';
  const box=$('#platCommCustom'); if(box)box.setAttribute('hidden','');
  const tg=$('#platRangeToggle'); if(tg)tg.classList.remove('is-on');
  setCommissionRange('all');
}
/* 佣金状态：pending 在通用枚举里叫「待处理」，放到结算语境下太含糊 ——
   运营要一眼分清「还没到可结算」「冻结中」「现在能打款」「已经打过款」。 */
function platLedgerStatus(st){
  const m={pending:'待结算',frozen:'冻结中',available:'可结算',settled:'已结算'};
  return m[String(st||'').toLowerCase()]||enumCn(st);
}
function platLedgerRow(x){
  const rev=String(x.ledger_type||'')==='refund_reverse';
  const st=String(x.status||'').toLowerCase();
  const stCls=(st==='pending'||st==='frozen')?'orange':(st==='available'?'blue':'');
  const abs=Math.abs(Number(x.amount||0));
  return `<tr>`+
    `<td class="plat-ledger__time">${platFmtUtc8(x.created_at)||'—'}</td>`+
    `<td class="plat-ledger__club">${esc(x.club_name||('俱乐部 '+x.club_id))}</td>`+
    `<td class="plat-ledger__order">#${esc(String(x.order_id==null?'':x.order_id))}</td>`+
    `<td><span class="tag ${rev?'red':''}">${rev?'退款冲回':'销售佣金'}</span></td>`+
    `<td class="plat-ledger__amt ${rev?'is-rev':'is-earn'}">${rev?'−':'+'}${money(abs)}</td>`+
    `<td><span class="tag ${stCls}">${platLedgerStatus(st)}</span></td>`+
    `<td class="plat-ledger__time">${x.available_at?platFmtUtc8(x.available_at):'—'}${x.settlement_id?` · ${esc(x.settlement_id)}`:''}</td>`+
  `</tr>`;
}
let platCommRows=[];
/* 这张表自己管搜索与计数（表格带 data-ux-skip，退出 experience-core 的通用增强）：
   通用增强把筛选条插在表格容器外面，一换日期范围表格重渲染，筛选条就变成
   一条带着旧计数、点了没反应的死控件。 */
function platRenderComm(){
  const box=$('#commissionList'); if(!box)return;
  const input=$('#platCommSearch');
  const q=(input&&input.value||'').trim().toLowerCase();
  const all=platCommRows;
  const list=q?all.filter(x=>[x.club_name,'#'+x.order_id,'销售佣金','退款冲回',platLedgerStatus(x.status),String(x.amount),platFmtUtc8(x.created_at)].join(' ').toLowerCase().includes(q)):all;
  const hit=$('#platCommHit');
  if(hit)hit.textContent=q?`匹配 ${list.length} / ${all.length} 笔`:`共 ${all.length} 笔`;
  if(!list.length){
    const ranged=!!(platformCommissionRange.from||platformCommissionRange.to);
    box.innerHTML=`<div class="plat-ledger__empty"><b>${q?'没有匹配的记录':(ranged?'这个时间段没有佣金流水':'还没有佣金流水')}</b><span>${q?'换个关键词试试，或清空搜索框。':(ranged?'换个时间段试试，或直接看全部记录。':'成交后系统自动入账，不需要手工录入。')}</span>${q?'<button type="button" class="btn ghost sm" onclick="clearCommissionSearch()">清空搜索</button>':(ranged?'<button type="button" class="btn ghost sm" onclick="setCommissionRange(\'all\')">查看全部</button>':'')}</div>`;
    return;
  }
  box.innerHTML=`<table class="table plat-ledger" data-ux-skip="1"><thead><tr><th>时间</th><th>俱乐部</th><th>订单</th><th>类型</th><th class="plat-ledger__thnum">佣金金额</th><th>状态</th><th>可结算 / 结算单</th></tr></thead><tbody>${list.map(platLedgerRow).join('')}</tbody></table>`;
}
function filterCommissionRows(){platRenderComm()}
function clearCommissionSearch(){const el=$('#platCommSearch');if(el){el.value='';platRenderComm();el.focus()}}
async function loadCommissions(){try{skel('#commissionList',4);
  const q=new URLSearchParams();
  if(platformCommissionRange.from)q.set('date_from',platformCommissionRange.from);
  if(platformCommissionRange.to)q.set('date_to',platformCommissionRange.to);
  let [a,sum,sett,policy]=await Promise.all([api('/api/platform/commissions'+(q.toString()?'?'+q.toString():'')),api('/api/platform/commission-summary'),api('/api/platform/commission-settlements'),api('/api/platform/commission-policy')]);
  /* DEF-01：结算记录取 /commission-settlements（数组）。兼容旧版 {items:[]} 契约，避免接口形态变化整块渲染失败。 */
  const sumRows=Array.isArray(sum)?sum:(sum&&Array.isArray(sum.items)?sum.items:[]);
  const settRows=Array.isArray(sett)?sett:(sett&&Array.isArray(sett.items)?sett.items:[]);
  const ranged=platformCommissionRange.from||platformCommissionRange.to;$('#commissionSummary').innerHTML=sumRows.map(x=>`<div class="stat-tile"><div class="k">${esc(x.clubName||('俱乐部 '+x.clubId))}</div><div class="v">${money(x.payableNow)}</div><div class="hint">可打款 · 冻结 ${money(x.frozen)}${x.carryDebt?` · 待冲抵 ${money(x.carryDebt)}`:''}${x.hasAccount?'':' · <b style="color:var(--orange)">未提供结算账户</b>'}</div><div style="margin-top:10px"><button class="btn secondary" onclick="settleClub(${x.clubId})">结算</button></div></div>`).join('')+`<div class="stat-tile"><div class="k">当前售后冻结期</div><div class="v">${policy.afterSalesDays} 天</div><div class="hint">签收后开始计算</div></div>`;const commSum=a.reduce((s,x)=>s+Number(x.amount||0),0);
  const earnSum=a.filter(x=>String(x.ledger_type||'')!=='refund_reverse').reduce((s2,x)=>s2+Number(x.amount||0),0);
  const revSum=a.filter(x=>String(x.ledger_type||'')==='refund_reverse').reduce((s2,x)=>s2+Math.abs(Number(x.amount||0)),0);
  const pendCnt=a.filter(x=>String(x.status||'').toLowerCase()==='pending').length;
  $('#commissionStat').innerHTML=`<span>销售佣金 <b>${money(earnSum)}</b></span>${revSum?`<span>退款冲回 <b class="is-rev">−${money(revSum)}</b></span>`:''}<span>净额 <b>${money(commSum)}</b></span><span class="is-mut">${ranged?`${platformCommissionRange.from||'最早'} 至 ${platformCommissionRange.to||'最新'}`:'全部时间'}${pendCnt?` · ${pendCnt} 笔待结算`:''}</span>`;
  platCommRows=a;platRenderComm();$('#settlementList').innerHTML=settRows.map(x=>`<div class="list-row"><div class="list-row__main"><div class="list-row__title">${esc(x.club_name)}</div> · 实付 ${money(x.net_amount)} <span class="tag ${x.status==='requested'?'orange':''}">${x.status==='requested'?'俱乐部已申请 · 待打款':esc(enumCn(x.status))}</span><div class="list-row__sub">销售佣金 ${money(x.gross_amount)} · 退款冲抵 ${money(x.deduction_amount)} · ${x.entry_count} 笔 · ${x.payment_ref&&!String(x.payment_ref).startsWith('pending:')?`凭证 ${esc(x.payment_ref)}`:'待打款'}${x.payee?` · 打款至 ${esc(x.payee.holder)} ${esc(x.payee.accountTypeCn)}（${esc(x.payee.cardNoMasked)}）`:' · <b style="color:var(--orange)">俱乐部未登记结算账户</b>'}${x.status==='requested'?` · 申请于 ${esc(String(x.created_at||'').slice(0,16).replace('T',' '))}`:''}</div></div><div class="list-row__end">${x.status==='requested'?`<button class="btn secondary sm" onclick="payoutSettlement('${x.id}')">确认打款</button>`:''}</div></div>`).join('')||'<div class="empty">暂无结算</div>'}catch(e){loaderError('#commissionList',e,'loadCommissions 加载失败')}}async function payoutSettlement(sid){
  const r=await showForm({title:'确认佣金打款',submitText:'确认已打款',desc:'请先按结算单申请金额向俱乐部登记的结算账户完成打款，再填写银行/支付凭证号。确认后该结算单转为已打款，预留佣金转为已结算。',fields:[{name:'ref',label:'银行/支付凭证号',required:true}]});
  if(!r||!String(r.ref).trim())return;
  try{await api(`/api/platform/settlements/${sid}/payout`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({paymentRef:String(r.ref).trim()})});toast('打款已确认，结算完成');loadCommissions()}
  catch(e){showAlert({title:'确认失败',message:e.message})}
}async function releaseCommissions(){await api('/api/platform/commissions/release',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});toast('已刷新可结算佣金');loadCommissions()}async function settleClub(clubId){
  let p;
  try{p=await api(`/api/platform/settlements/preview?club_id=${clubId}`)}catch(e){showAlert({title:'加载失败',message:e.message});return}
  /* 2026-10-22 用户反馈：俱乐部结算佣金需要先提供法人卡或对公账户——没账户一律不准结算。 */
  if(!p.account||!p.account.exists){showAlert({title:'俱乐部尚未提供结算账户',message:'结算佣金前，俱乐部必须先在后台「商城 · 结算账户」登记法人卡或对公账户。请通知俱乐部补登后再结算。'});return}
  if(Number(p.netAmount)<=0){showAlert({title:'无正向可结算净额',message:`当前没有正向可结算净额${p.carryDebt?`，待冲抵 ${money(p.carryDebt)}`:''}`});return}
  const acct=p.account;
  const _sv=await showForm({title:'登记佣金结算',submitText:'确认结算',
    desc:`打款账户：${acct.holder} · ${acct.accountTypeCn} · ${acct.bankName}${acct.bankBranch?' · '+acct.bankBranch:''} · 卡号 ${acct.cardNoMasked}。请按此账户打款后填写凭证号。`,
    fields:[{name:'ref',label:'本次应打款 '+money(p.netAmount)+'，银行/支付凭证号',required:true}]});
  if(!_sv)return;let ref=_sv.ref;
  try{await api('/api/platform/settlements',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clubId,paymentRef:ref,note:'平台佣金结算'})});toast('结算已登记');loadCommissions()}
  catch(e){showAlert({title:'结算失败',message:e.message})}
}async function setCommissionPolicy(){let p=await api('/api/platform/commission-policy');const _cv=await showForm({title:'佣金结算规则',submitText:'保存',fields:[{name:'d',label:'签收后冻结多少天再进入可结算',type:'number',value:p.afterSalesDays,min:0,required:true}]});if(!_cv)return;let d=_cv.d;await api('/api/platform/commission-policy',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({afterSalesDays:Number(d)})});toast('佣金规则已更新');loadCommissions()}
dash();

/* 售后工单详情：列表卡片只给「类型 + 订单号 + 金额」，审核动作又要按状态分别摆在前头，
   单看列表根本判断不出「这张单卡在哪一步、卡了多久、退给谁」。
   后端 GET /api/platform/after-sales/{case_id} 早已就绪，只是前端从没调过 ——
   于是每一张卡都只能原地做操作，看不到单据全貌。这里补一个只读详情弹窗。
   字段一律用 `?? '—'` 兜：不同阶段返回的键不完全一致，缺键不该让整块渲染失败。 */
async function openASDetail(id){
  let d;
  try{ d=await api('/api/platform/after-sales/'+id) }
  catch(e){ showAlert({title:'读取售后单失败',message:e.message}); return }
  const line=(k,v)=>`<div class="row" style="display:flex;justify-content:space-between;border-bottom:1px dashed #d8e3dd;padding:8px 0"><span style="color:#6b7f76">${esc(k)}</span><strong>${esc(v==null||v===''?'—':String(v))}</strong></div>`;
  const items=(d.items||[]).map(i=>`<div class="sub">${esc(i.product_name||i.product_id||'商品')} ×${i.quantity}${i.unit_refund_amount?` · 退 ${money(i.unit_refund_amount)}`:''}</div>`).join('')||'<div class="sub">无商品明细</div>';
  const log=(d.log||d.timeline||[]).map(l=>`<div class="sub">${esc(l.at||l.created_at||'')} · ${esc(l.event||l.action||'')}${l.note?` · ${esc(l.note)}`:''}</div>`).join('')||'';
  const body=`<div style="margin-top:6px">${line('售后单号',d.id)}${line('订单号',d.order_id)}${line('状态',enumCn(d.status))}${line('售后类型',({refund_only:'仅退款',return_refund:'退货退款',exchange:'换货'})[d.case_type]||d.case_type)}${line('俱乐部',d.club_name||d.club_id)}${line('买家',d.user_name||d.user_id)}${line('申请退款',money(d.requested_refund_amount))}${line('批准退款',(['approved','refunded','completed'].includes(String(d.status||'')))?money(d.approved_refund_amount??d.refund_amount):'— 待审批')}${line('创建时间',d.created_at)}${items}</div>${log?`<div style="margin-top:14px"><b class="sub">处理记录</b><div style="margin-top:6px">${log}</div></div>`:''}`;
  uxDialog({title:'售后单详情',desc:'由总平台处理的装备售后单据。',body,initialFocus:'[data-ok]',
    foot:`<button class="btn" type="button" data-ok>关闭</button>`});
}
async function loadAfterSales(){
  skel('#afterSalesList',4);try{let a=await api('/api/platform/after-sales');
  const label={refund_only:'仅退款',return_refund:'退货退款',exchange:'换货'};
  const AS_ACT=['pending_review','return_in_transit','approved_pending_refund','exchange_pending_shipment'];
  $('#afterSalesList').innerHTML=a.map(x=>{
    let actions='';
    if(x.status==='pending_review') actions=`<button class="btn secondary" onclick="approveAS('${x.id}')">同意</button> <button class="btn ghost" onclick="rejectAS('${x.id}')">拒绝</button>`;
    if(x.status==='return_in_transit') actions=`<button class="btn secondary" onclick="receiveAS('${x.id}')">确认收货</button>`;
    if(x.status==='approved_pending_refund') actions=`<button class="btn secondary" onclick="refundAS('${x.id}')">执行退款</button>`;
    if(x.status==='exchange_pending_shipment') actions=`<button class="btn secondary" onclick="exchangeShipAS('${x.id}')">换货发货</button>`;
    return `<div class="card" style="margin-bottom:10px"><div class="panel-title"><div><strong>${label[x.case_type]||x.case_type} · 订单 #${x.order_id}</strong><div class="sub">售后单 ${esc(x.id)} · ${esc(x.reason||'')} · 申请退款 ${money(x.requested_refund_amount||0)}</div></div><span class="tag ${AS_ACT.includes(String(x.status))?'orange':''}">${esc(enumCn(x.status))}</span></div><div class="sub">${(x.items||[]).map(i=>`${esc(i.product_name)} ×${i.quantity}`).join('、')}</div>${x.return_tracking_no?`<div class="sub">退货：${esc(x.return_carrier||'')} ${esc(x.return_tracking_no)}</div>`:''}${x.exchange_tracking_no?`<div class="sub">换货发出：${esc(x.exchange_carrier||'')} ${esc(x.exchange_tracking_no)}</div>`:''}<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">${actions}<button class="btn ghost" type="button" data-as-detail onclick="openASDetail('${x.id}')">详情</button></div></div>`
  }).join('')||platEmpty('暂无售后单','查看订单',"pgo('orders')");
}catch(e){loaderError('#afterSalesList',e,'loadAfterSales 加载失败')}}
async function approveAS(id){const v=await showForm({title:'批准售后',desc:'换货场景可留空退款金额。',submitText:'批准',fields:[{name:'amt',label:'批准退款金额（换货可留空）',type:'number',value:'',min:0}]});if(!v)return;let body={};if(v.amt!==undefined&&v.amt!==null&&v.amt!=='')body.refundAmount=Number(v.amt);await api(`/api/platform/after-sales/${id}/approve`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});toast('售后已审核');loadAfterSales()}
async function rejectAS(id){const v=await showForm({title:'拒绝售后',submitText:'确认拒绝',fields:[{name:'note',label:'拒绝原因',type:'textarea',value:'不符合售后条件',required:true}]});if(!v)return;await api(`/api/platform/after-sales/${id}/reject`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({note:v.note})});toast('已拒绝');loadAfterSales()}
async function receiveAS(id){await api(`/api/platform/after-sales/${id}/receive-return`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({restock:true})});toast('退货已收货入库');loadAfterSales()}
async function refundAS(id){await api(`/api/platform/after-sales/${id}/refund`,{method:'POST'});toast('退款已进入支付渠道/已完成');loadAfterSales();loadOrders();loadCommissions()}
async function exchangeShipAS(id){const v=await showForm({title:'填写换货物流',submitText:'确认发出',fields:[{name:'no',label:'换货新物流单号',value:'SF'+Date.now(),required:true},{name:'carrier',label:'承运商',value:'顺丰'}]});if(!v)return;await api(`/api/platform/after-sales/${id}/exchange-ship`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({carrier:v.carrier||'顺丰',trackingNo:v.no})});toast('换货已发出');loadAfterSales()}


async function loadSupplyChain(){
  skel('#inventorySummary',4);try{let [sum,sups,pos,moves]=await Promise.all([api('/api/platform/inventory/summary'),api('/api/platform/suppliers'),api('/api/platform/procurement/purchase-orders'),api('/api/platform/inventory/movements?limit=80')]);
  $('#inventorySummary').innerHTML=[['库存 SKU',sum.skuCount],['现货件数',sum.units],['库存成本',money(sum.inventoryValue)],
    ['在途采购',`${sum.openPurchaseOrders} 单 · ${money(sum.openPurchaseValue)}`+(Number(sum.draftPurchaseOrders)>0?`<div class="sub">另有草稿 ${sum.draftPurchaseOrders} 单 · ${money(sum.draftPurchaseValue)} 待审核下单</div>`:'')]].map(x=>`<div class="stat-tile"><div class="k">${x[0]}</div><div class="v">${x[1]}</div></div>`).join('');
  $('#supplierList').innerHTML=`<div class="sup-grid">`+sups.map(x=>{const ini=(x.name||'?').trim().charAt(0).toUpperCase();const on=x.status==='active';return `<div class="sup-card">
    <div class="sup-card__hd">
      <div class="sup-card__ava">${esc(ini)}</div>
      <div class="sup-card__id">
        <div class="sup-card__name">${esc(x.name)}</div>
        <div class="sup-card__code">${esc(x.code||'—')}</div>
      </div>
      <span class="sup-tag ${on?'sup-tag--ok':'sup-tag--off'}">${esc(enumCn(x.status))}</span>
    </div>
    <div class="sup-card__meta">
      <div class="sup-stat"><div class="sup-stat__k">供货商品</div><div class="sup-stat__v">${x.product_count||0}</div></div>
      <div class="sup-stat"><div class="sup-stat__k">交期</div><div class="sup-stat__v">${x.lead_time_days||0}<i>天</i></div></div>
      <div class="sup-stat"><div class="sup-stat__k">在途</div><div class="sup-stat__v">${x.open_po_count||0}<i>单</i></div></div>
    </div>
    <div class="sup-card__ft">
      <button class="btn ghost" type="button" onclick="linkSupplier(null,${x.id})">关联商品</button>
      <button class="btn ghost sm plat-plan__del" type="button" onclick="deleteSupplier(${x.id})">删除</button>
    </div>
  </div>`}).join('')+`</div>`||'<div class="empty">暂无供应商</div>';
  const st={draft:'草稿',approved:'已审核',ordered:'已下单',partially_received:'部分到货',received:'已完成',cancelled:'已取消',rejected:'已退回/驳回'};
  $('#purchaseOrderList').innerHTML=pos.map(x=>`<div class="list-row"><div class="list-row__main"><div class="list-row__title">${esc(x.id)}</div><div class="list-row__sub">${esc(x.supplier_name||'—')} · ${money(x.total_amount||0)} · 到货 ${x.received_qty||0}/${x.ordered_qty||0}${Number(x.rejected_qty||0)>0?` · <span style="color:#b45309">异常/拒收 ${x.rejected_qty}</span>`:''}${x.status==='rejected'&&x.reject_reason?` · <span style="color:#b45309" title="${esc(x.reject_reason)}">原因：${esc(String(x.reject_reason).slice(0,30))}</span>`:''}</div><div class="po-actions">${x.status==='draft'?`<button class="btn ghost sm" onclick="approvePO('${x.id}')">审核</button> <button class="btn ghost sm" onclick="cancelPO('${x.id}')">取消</button>`:''}${x.status==='approved'?`<button class="btn ghost sm" onclick="orderPO('${x.id}')">确认下单</button>`:''}${x.status==='rejected'?`<button class="btn ghost sm" onclick="resubmitPO('${x.id}')">修改后重新提交</button>`:''}${['ordered','partially_received'].includes(x.status)?`<button class="btn secondary sm" onclick="receivePO('${x.id}')">到货入库</button> <button class="btn ghost sm" onclick="registerPOException('${x.id}')">异常登记</button>`:''}${Number(x.received_qty||0)>0?`<button class="btn ghost sm" onclick="createPurchaseReturn('${x.id}')">采购退货</button>`:''} <button class="btn ghost sm" onclick="downloadPODocument('${x.id}')">下载单据</button></div></div><div class="list-row__end"><span class="tag ${['draft','approved','ordered','partially_received','rejected'].includes(x.status)?'orange':''}">${st[x.status]||esc(enumCn(x.status))}</span></div></div>`).join('')||'<div class="empty">暂无采购单</div>';
  const mt={opening_balance:'期初库存',purchase_inbound:'采购入库',sale_outbound:'销售出库',refund_restock:'退款回库',after_sales_return:'售后退货',manual_in:'盘盈/调增',manual_out:'盘亏/调减'};
  $('#inventoryMovementList').innerHTML=moves.map(x=>`<div style="display:grid;grid-template-columns:1.3fr .8fr .6fr .8fr 1.5fr;gap:10px;padding:10px 0;border-bottom:1px solid var(--line);align-items:center"><div><strong>${esc(x.product_name)}</strong><div class="sub">${esc(x.product_sku)}</div></div><div>${mt[x.movement_type]||esc(x.movement_type)}</div><div><strong>${x.quantity_delta>0?'+':''}${x.quantity_delta}</strong></div><div>${x.stock_before} → ${x.stock_after}</div><div class="sub">${esc(x.note||'')} · ${esc(x.created_at||'')}</div></div>`).join('')||'<div class="empty">暂无库存流水</div>';
  try{const rets=await api('/api/platform/procurement/purchase-returns');const rst={draft:'草稿',approved:'已审核',shipped:'已出库',credited:'已贷项'};$('#purchaseReturnList').innerHTML=rets.length?rets.map(x=>`<div class="list-row"><div class="list-row__main"><div class="list-row__title">退货单 ${esc(x.id)} · ${esc(x.supplier_name)}</div> · ${money(x.total_amount||0)}<div class="list-row__sub">${rst[x.status]||esc(enumCn(x.status))}${x.note?` · ${esc(x.note)}`:''} · ${esc(x.created_at||'')}</div></div><div class="list-row__end"><span class="tag ${x.status==='draft'?'orange':''}">${rst[x.status]||esc(enumCn(x.status))}</span></div></div>`).join(''):platEmpty('暂无采购退货单','去采购单',"pgo('supp-po')")}catch(e){$('#purchaseReturnList').innerHTML=`<div class="notice warn">采购退货加载失败：${esc(e.message)}</div>`}
}catch(e){loaderError('#inventorySummary',e,'loadSupplyChain 加载失败')}}
/* addSupplier 真身在 ux/workflows-platform.js（后加载整体覆盖本处，与 createPO/receivePO 同理）。
   2026-11-02：品牌名称字段 + 品牌↔供应商自动关联也改在真身处；本文件请勿重复定义 addSupplier。 */
async function deleteSupplier(id){
  if(!await showConfirm({title:'删除供应商',message:'删除后该供应商将从列表移除，且无法恢复。若它已关联商品或存在采购单，系统会阻止删除（请先解除关联或作废采购单）。',confirmText:'确认删除',danger:true}))return;
  try{ await api('/api/platform/suppliers/'+id,{method:'DELETE'}); toast('供应商已删除'); loadSupplyChain(); }
  catch(e){ showAlert({title:'无法删除',message:e.message||'删除失败'}); }
}
async function linkSupplier(productId=null,supplierId=null){let ps=await api('/api/platform/products');let ss=await api('/api/platform/suppliers?status=active');if(!ps.length||!ss.length){showAlert({title:'缺少数据',message:'需要先有商品和供应商。'});return}const v=await showForm({title:'建立供货关系',submitText:'保存',fields:[{name:'pid',label:'商品',type:'select',value:String(productId||ps[0].id),options:ps.map(x=>({value:String(x.id),label:x.name}))},{name:'sid',label:'供应商',type:'select',value:String(supplierId||ss[0].id),options:ss.map(x=>({value:String(x.id),label:x.name}))},{name:'price',label:'采购单价',type:'number',value:100,min:0},{name:'moq',label:'最小采购量 MOQ',type:'number',value:1,min:1}]});if(!v)return;const pid=Number(v.pid),sid=Number(v.sid);await api(`/api/platform/products/${pid}/suppliers`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({supplierId:sid,purchasePrice:Number(v.price||0),minOrderQty:Number(v.moq||1),isPrimary:true})});toast('供货关系已保存');loadSupplyChain();if($('#products').classList.contains('active'))loadProducts()}
/* createPO 真身在 platform/inventory-workflow.js（所有 workflows-*.js 之后加载、最终生效）。
   V1.3 收口：此前 workflows-platform.js 里还有一份 createPO 死代码（加载顺序靠前被覆盖），
   注释方向写反导致多次维护踩坑，现已删除。采购候选统一用后端 procurementEligible 标注。 */
async function cancelPO(id){const v=await showForm({title:'取消采购单',desc:'取消后该草稿采购单不可再审核或下单。',submitText:'确认取消',danger:true,fields:[{name:'note',label:'取消原因',type:'textarea',value:'采购计划调整',required:true}]});if(!v)return;await api(`/api/platform/procurement/purchase-orders/${id}/cancel`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({note:v.note})});toast('采购单已取消');loadSupplyChain()}
/* receivePO / poOpenBarcodeCamera 同 createPO：唯一真身在 platform/inventory-workflow.js，
   此处不重复定义（V1.3 收口，原 workflows-platform.js 死代码已删除）。 */
/* V1.1 拒收/异常登记（任务书 4.2③）：到货短少/破损/错发登记后不再计入未到货，
   采购单才能在「永远不会到的量」上正常收完。 */
async function registerPOException(poId){
  let po=await api(`/api/platform/procurement/purchase-orders/${poId}`);
  const rows=(po.items||[]).filter(x=>Number(x.quantity_outstanding||0)>0);
  if(!rows.length){showAlert({title:'无可登记明细',message:'该采购单所有明细均已到货，异常请走采购退货。'});return}
  const opts=rows.map(r=>({value:String(r.id),label:`${r.product_name}（未到货 ${r.quantity_outstanding}）`}));
  const v=await showForm({title:'登记到货异常 / 拒收',submitText:'登记',
    desc:'登记后该数量从「未到货」中扣除，不影响已收货部分。',
    fields:[{name:'item',label:'采购明细',type:'select',options:opts,required:true},
            {name:'type',label:'异常类型',type:'select',options:[{value:'shortage',label:'短少'},{value:'damaged',label:'破损'},{value:'wrong_item',label:'错发'},{value:'rejected',label:'拒收'},{value:'other',label:'其他'}],required:true},
            {name:'qty',label:'异常数量',type:'number',min:1,required:true},
            {name:'note',label:'情况说明',type:'textarea',value:''}]});
  if(!v)return;
  try{await api(`/api/platform/procurement/purchase-orders/${poId}/exceptions`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({purchaseOrderItemId:Number(v.item),exceptionType:v.type,quantity:Number(v.qty),note:v.note||''})});
    toast('异常已登记');loadSupplyChain()}
  catch(e){showAlert({title:'登记失败',message:e.message})}
}
async function manualAdjust(){let ps=await api('/api/platform/products');const v=await showForm({title:'库存调整',submitText:'提交调整',fields:[{name:'pid',label:'商品',type:'select',value:String(ps[0]?.id||''),options:ps.map(x=>({value:String(x.id),label:`${x.name} · 库存${x.stock}`}))},{name:'delta',label:'库存调整数量（盘亏输入负数）',type:'number',value:1,required:true},{name:'reason',label:'调整原因',value:'仓库盘点'}]});if(!v||!v.delta)return;await api('/api/platform/inventory/adjustments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({productId:Number(v.pid),quantityDelta:Number(v.delta||0),reason:v.reason||'仓库盘点'})});toast('库存调整已记入流水');loadSupplyChain();loadProducts()}

async function loadWarehouse(){
 skel('#warehouseSummary',4);try{let [sum,ws,inv,tasks]=await Promise.all([api('/api/platform/warehouse/summary'),api('/api/platform/warehouses'),api('/api/platform/warehouse/inventory'),api('/api/platform/warehouse/tasks')]);
 $('#warehouseSummary').innerHTML=[['实物库存',sum.onHand],['锁定库存',sum.reserved],['可用库存',sum.available],['待拣货',sum.pendingPickTasks]].map(x=>`<div class="stat-tile"><div class="k">${x[0]}</div><div class="v">${x[1]}</div></div>`).join('');
 $('#warehouseList').innerHTML = ws.length ? `<div class="wh-grid">`+ws.map(w=>{
    const locs=(w.locations||[]);
    const onHand=locs.reduce((s,l)=>s+(l.on_hand||0),0);
    const reserved=locs.reduce((s,l)=>s+(l.reserved||0),0);
    const locRows = locs.length ? locs.map(l=>`<div class="wh-loc"><span class="wh-loc__code">${esc(l.code)}</span><span class="wh-loc__name">${esc(l.name||'')}</span><span class="wh-loc__on">实物 ${l.on_hand||0}</span><span class="wh-loc__rs">锁定 ${l.reserved||0}</span></div>`).join('') : '<div class="wh-loc wh-loc--empty">该仓库暂无库位</div>';
    return `<div class="wh-card">
      <div class="wh-card__head">
        <div class="wh-card__id"><strong class="wh-card__name">${esc(w.name)}</strong>${w.is_default?'<span class="tag wh-default">默认仓</span>':''}<span class="wh-card__code">${esc(w.code)}</span></div>
        <button class="btn ghost sm" type="button" onclick="openWarehouseDetail('${esc(w.code)}')">独立查看</button>
      </div>
      <div class="wh-card__sum"><span><b>${locs.length}</b> 库位</span><span><b>${onHand}</b> 实物</span><span><b>${reserved}</b> 锁定</span></div>
      <div class="wh-card__locs">${locRows}</div>
    </div>`;
  }).join('')+`</div>` : '<div class="empty">暂无仓库</div>';
 // 按「货号 × 仓库」聚合：一个货号一行显示总量，颜色/尺码是货号下的可展开明细。
  // 库存明细在账上仍按变体记账（移库/锁定/拣货都按变体），这里只是展示层不再把规格拆成多个商品行。
  const groups={};
  inv.forEach(x=>{const k=(x.product_id||0)+'@'+(x.warehouse_id||0);
    if(!groups[k])groups[k]={name:x.product_name,code:x.product_code||x.product_sku||'',warehouse:x.warehouse_name,rows:[],on:0,rs:0,av:0};
    const g=groups[k];g.rows.push(x);g.on+=Number(x.on_hand||0);g.rs+=Number(x.reserved||0);g.av+=Number(x.available||0);});
  let wbody='',wi=0;
  Object.values(groups).forEach(g=>{const id='wInvG'+(wi++);
    const colors=[...new Set(g.rows.map(r=>String(r.color||'').trim()).filter(Boolean))];
    const sizes=[...new Set(g.rows.map(r=>String(r.size||'').trim()).filter(Boolean))];
    const spec=`${g.rows.length} 个规格 / ${colors.length} 色 / ${sizes.length} 码`;
    wbody+=`<tr class="w-inv__main" onclick="toggleWInvDetail('${id}')" style="cursor:pointer"><td>${esc(g.name)}<div class="sub">${esc(g.code)} · ${esc(spec)}</div></td><td>${esc(g.warehouse)}</td><td>${g.on}</td><td>${g.rs}</td><td><strong>${g.av}</strong></td><td class="w-inv__chev" id="${id}chev">▸</td></tr>`;
    g.rows.forEach(r=>{wbody+=`<tr class="w-inv__sub" data-sub="${id}" style="display:none"><td style="padding-left:30px">${esc(r.variant_name||'')} <span class="w-inv__loc">${esc(r.location_code||'')} · ${esc(r.zone_type||'')}</span></td><td>${esc(r.warehouse_name)}</td><td>${r.on_hand}</td><td>${r.reserved}</td><td>${r.available}</td><td></td></tr>`;});
  });
  $('#warehouseInventory').innerHTML=`<table class="table"><thead><tr><th>商品（货号合计，点行展开规格）</th><th>仓库</th><th>实物</th><th>锁定</th><th>可用</th><th></th></tr></thead><tbody>${wbody}</tbody></table>`;
  if(!Object.keys(groups).length)$('#warehouseInventory').innerHTML='<div class="empty">暂无库存记录</div>';
 $('#warehouseTasks').innerHTML=tasks.map(t=>`<div class="notice" style="margin-bottom:8px"><strong>#${t.order_id} · ${t.task_type==='pick'?'拣货':'打包'}</strong><span class="tag" style="margin-left:8px">${esc(enumCn(t.status))}</span>${t.task_type==='pick'&&t.status==='pending'?` <button class="btn secondary" onclick="markPicked('${t.id}')">完成拣货</button>`:''}</div>`).join('')||'<div class="empty">暂无仓库任务</div>';
}catch(e){loaderError('#warehouseSummary',e,'loadWarehouse 加载失败')}}

async function openWarehouseDetail(code){
  let w=null;
  try{ const ws=await api('/api/platform/warehouses'); w=(ws||[]).find(x=>String(x.code)===String(code)||String(x.id)===String(code)); }catch(e){ w=null; }
  const dlg=uxDialog({title:'仓库详情 · '+code, wide:true,
    desc:'该仓库独立视图：库位明细与库存快照。',
    body:'<div id="whDetail" class="wh-detail"></div>',
    foot:'<button class="btn ghost" type="button" data-close>关闭</button>'});
  dlg.querySelector('[data-close]').onclick=()=>dlg.uxClose();
  const box=dlg.querySelector('#whDetail');
  if(!w){ box.innerHTML='<div class="empty">未找到该仓库数据</div>'; return; }
  const locs=(w.locations||[]);
  const onHand=locs.reduce((s,l)=>s+(l.on_hand||0),0);
  const reserved=locs.reduce((s,l)=>s+(l.reserved||0),0);
  let meta='<div class="wh-detail__meta">'
    +'<div class="wh-detail__meta-row"><span>仓库名</span><b>'+esc(w.name)+'</b></div>'
    +'<div class="wh-detail__meta-row"><span>编码</span><b>'+esc(w.code)+'</b></div>'
    +'<div class="wh-detail__meta-row"><span>类型</span><b>'+(w.is_default?'默认仓':'普通仓')+'</b></div>'
    +'<div class="wh-detail__meta-row"><span>实物合计</span><b>'+onHand+'</b></div>'
    +'<div class="wh-detail__meta-row"><span>锁定合计</span><b>'+reserved+'</b></div>'
    +'<div class="wh-detail__meta-row"><span>可用合计</span><b>'+(onHand-reserved)+'</b></div>'
    +'</div>';
  let rows = locs.length ? locs.map(function(l){
    return '<div class="wh-detail__tr"><span>'+esc(l.code)+'</span><span>'+esc(l.name||'')+'</span><span>'+(l.on_hand||0)+'</span><span>'+(l.reserved||0)+'</span></div>';
  }).join('') : '<div class="wh-detail__empty">该仓库暂无库位</div>';
  box.innerHTML = meta + '<div class="wh-detail__table"><div class="wh-detail__th"><span>库位编码</span><span>名称</span><span>实物</span><span>锁定</span></div>' + rows + '</div>';
}
window.toggleWInvDetail=function(id){const subs=[...document.querySelectorAll('[data-sub="'+id+'"]')];if(!subs.length)return;const open=subs[0].style.display!=='none';subs.forEach(t=>t.style.display=open?'none':'');const chev=document.getElementById(id+'chev');if(chev)chev.textContent=open?'▸':'▾';};
async function markPicked(id){await api(`/api/platform/warehouse/tasks/${id}/picked`,{method:'POST'});toast('拣货完成');loadWarehouse()}
/* 订单行「去完成拣货」：跳到仓储 WMS，让运营在任务列表里点「完成拣货」（有实物核对语义，不代点）。 */
function gotoWarehousePick(){
  const nav=document.querySelector('button[data-view="warehouse"]');
  if(nav)nav.click();else if(typeof window.go==='function')window.go('warehouse');
  if(typeof loadWarehouse==='function')loadWarehouse();
  toast('在下方任务列表点「完成拣货」，然后回订单履约继续打包');
}

/* ===== 商品利润：数据缓存 + 筛选（日期/品类/品牌） =====
   订单真实利润按 createdAt 过滤；商品毛利按品类/品牌过滤（映射来自 /api/platform/products）。
   成本标签跟随启用的 BOM 清单名称（costLabel），避免「清单叫物流成本、这里却写运营成本」。 */
let _finOrders=[],_finProducts=[],_finCatOpts=[],_finBrandOpts=[],_finCostLabel='运营成本';
let _finFilter={from:'',to:'',cat:'',brand:''};
function _finDateOf(x){const d=String(x.createdAt||'');return d.slice(0,10);}
function _finBomName(orders){for(const o of orders){if(o.costSource==='BOM'&&o.costLabel)return o.costLabel;}return null;}
function buildFinanceFilter(){
  const catSel=$('#finCat'),brandSel=$('#finBrand');
  if(catSel)catSel.innerHTML='<option value="">全部品类</option>'+_finCatOpts.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');
  if(brandSel)brandSel.innerHTML='<option value="">全部品牌</option>'+_finBrandOpts.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');
}
function applyFinanceFilter(){
  const f=_finFilter;
  f.from=($('#finDateFrom')?.value)||''; f.to=($('#finDateTo')?.value)||'';
  f.cat=($('#finCat')?.value)||''; f.brand=($('#finBrand')?.value)||'';
  renderOrderProfit(); renderProductProfit();
  const n=$('#finFilterCount'); if(n){const c=filteredOrders().length;n.textContent=`订单 ${c}/${_finOrders.length} · 商品 ${filteredProducts().length}/${_finProducts.length}`;}
}
function clearFinanceFilter(){
  _finFilter={from:'',to:'',cat:'',brand:''};
  ['#finDateFrom','#finDateTo'].forEach(id=>{if($(id))$(id).value='';});
  if($('#finCat'))$('#finCat').value=''; if($('#finBrand'))$('#finBrand').value='';
  applyFinanceFilter();
}
function filteredOrders(){
  const f=_finFilter;
  return _finOrders.filter(x=>{
    const d=_finDateOf(x);
    if(f.from&&d&&d<f.from)return false;
    if(f.to&&d&&d>f.to)return false;
    return true;
  });
}
function filteredProducts(){
  const f=_finFilter;
  if(!f.cat&&!f.brand)return _finProducts;
  return _finProducts.filter(x=>{
    const m=_finProdMeta[x.productId]||{};
    if(f.cat&&(m.category||'')!==f.cat)return false;
    if(f.brand&&(m.brand||'')!==f.brand)return false;
    return true;
  });
}
let _finProdMeta={};
function renderOrderProfit(){
  const box=$('#orderProfitList'); if(!box)return;
  const label=_finCostLabel;
  box.innerHTML=filteredOrders().map(x=>{
    const src=x.costSource||'none';
    const badge=src==='BOM'?'<span class="tag green">BOM自动</span>':src==='manual'?'<span class="tag">手动覆盖</span>':'<span class="tag muted">无成本</span>';
    const other=Number(x.otherCost||0);
    const bomTotal=Number(x.shippingCost||0)+Number(x.packagingCost||0)+other;
    const cLabel=(src==='BOM'&&x.costLabel)?x.costLabel:(src==='manual'?'手动成本':'运营成本');
    const btns=src==='manual'?`<button class="btn ghost" style="margin-top:6px" onclick="setOrderCosts(${x.orderId},${x.shippingCost||0},${x.packagingCost||0})">覆盖成本</button> <button class="btn ghost" style="margin-top:6px" onclick="resetOrderCost(${x.orderId})">恢复BOM</button>`:`<button class="btn ghost" style="margin-top:6px" onclick="setOrderCosts(${x.orderId},${x.shippingCost||0},${x.packagingCost||0})">${src==='BOM'?'覆盖成本':'录入物流成本'}</button>`;
    const date=_finDateOf(x);
    return `<div class="list-row"><div class="list-row__main"><div class="list-row__title">订单 #${x.orderId} ${badge}</div>${date?`<div class="list-row__sub">${date}</div>`:''} · 净销售 ${money(x.netSales)} · <b>${money(x.contributionProfit)}</b> <div class="list-row__sub">COGS ${money(x.cogs)} · 佣金 ${money(x.clubCommission)} · 积分/福利 ${money(Number(x.platformPointSubsidy)+Number(x.platformBenefitSubsidy))} · ${esc(cLabel)} <b>${money(bomTotal)}</b> · 物流 ${money(x.shippingCost)} · 包材 ${money(x.packagingCost)}${other>0?` · 其他 ${money(other)}`:''}</div>${btns}<div class="list-row__end"><span class="tag ${x.contributionProfit<0?'orange':''}">${Number(x.contributionMarginPct||0).toFixed(1)}%</span></div></div></div>`;
  }).join('')||'<div class="empty">当前筛选条件下暂无订单</div>';
}
function renderProductProfit(){
  const box=$('#productProfitList'); if(!box)return;
  const rows=filteredProducts();
  const label=_finCostLabel;
  box.innerHTML=`<table class="table"><thead><tr><th>商品</th><th>品类</th><th>品牌</th><th>净销量</th><th>净销售</th><th>COGS</th><th>毛利</th><th>毛利率</th><th>${esc(label)}</th><th>贡献利润</th><th>贡献毛利率</th></tr></thead><tbody>${rows.map(x=>{
    const m=_finProdMeta[x.productId]||{};
    return `<tr><td>${esc(x.name)}<div class="sub">${esc(x.sku)}</div></td><td>${esc(m.category||'—')}</td><td>${esc(m.brand||'—')}</td><td>${x.netUnits}</td><td>${money(x.netSales)}</td><td>${money(x.cogs)}</td><td><strong>${money(x.grossProfit)}</strong></td><td>${Number(x.grossMarginPct||0).toFixed(1)}%</td><td>${money(x.bomCost||0)}</td><td><strong>${money(x.contributionProfit||0)}</strong></td><td>${Number(x.contributionMarginPct||0).toFixed(1)}%</td></tr>`;
  }).join('')}</tbody></table><div class="sub" style="margin-top:8px">${esc(label)}＝物流+包材+其他运营成本，按订单内商品净销售额占比分摊；COGS 仍为商品成本快照。可用上方筛选按日期/品类/品牌缩小范围。</div>`;
}
async function loadFinance(){try{
  skel('#supplierFinanceList',4);
  let [ss,sum,orders,products,allProducts]=await Promise.all([
    api('/api/platform/finance/supplier-summary'),api('/api/platform/profit/summary'),
    api('/api/platform/profit/orders?limit=200'),api('/api/platform/profit/products'),
    api('/api/platform/products')
  ]);
  _finOrders=orders||[]; _finProducts=products||[];
  // 商品 id → 品类/品牌 映射，供筛选与表格展示
  _finProdMeta={}; _finCatOpts=[]; _finBrandOpts=[];
  (allProducts||[]).forEach(p=>{
    const cat=p.category_name||p.category||'',brand=p.brand_name||'';
    _finProdMeta[p.id]={category:cat,brand:brand};
    if(cat&&!_finCatOpts.includes(cat))_finCatOpts.push(cat);
    if(brand&&!_finBrandOpts.includes(brand))_finBrandOpts.push(brand);
  });
  _finCatOpts.sort();_finBrandOpts.sort();
  const bn=_finBomName(_finOrders); _finCostLabel=bn||'运营成本';
  let payable=ss.reduce((a,x)=>a+Number(x.outstanding||0),0),overdue=ss.reduce((a,x)=>a+Number(x.overdue||0),0);
  $('#financeMetrics').innerHTML=[['供应商应付',money(payable)],['逾期应付',money(overdue)],['贡献利润',money(sum.contributionProfit)],['贡献毛利率',`${Number(sum.contributionMarginPct||0).toFixed(1)}%`]].map(x=>`<div class="stat-tile"><div class="k">${x[0]}</div><div class="v">${x[1]}</div></div>`).join('');
  $('#supplierFinanceList').innerHTML=ss.map(x=>`<div class="list-row"><div class="list-row__main"><div class="list-row__title">${esc(x.supplierName)}</div> · 应付 ${money(x.outstanding)}${x.overdue>0?` <span class="tag orange">逾期 ${money(x.overdue)}</span>`:''}<div class="list-row__sub">已付 ${money(x.paidAmount)} · 已冲贷项 ${money(x.creditsApplied)} · 未用贷项 ${money(x.availableCredit)} · 采购价差 ${money(x.purchasePriceVariance)}</div><button class="btn ghost" style="margin-top:7px" onclick="paySupplier(${x.supplierId},${x.outstanding})">登记付款</button></div></div>`).join('')||'<div class="empty">暂无供应商应付</div>';
  buildFinanceFilter(); applyFinanceFilter();
}catch(e){loaderError('#supplierFinanceList',e,'loadFinance 加载失败')}}
async function paySupplier(supplierId,outstanding){if(Number(outstanding)<=0){showAlert({title:'没有应付余额',message:'当前没有应付余额。'});return}const v=await showForm({title:'登记供应商付款',submitText:'登记付款',fields:[{name:'amt',label:'本次付款金额',type:'number',value:Number(Number(outstanding).toFixed(2)),min:0.01,required:true},{name:'ref',label:'银行/支付凭证号',required:true}]});if(!v)return;await api('/api/platform/finance/supplier-payments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({supplierId,amount:Number(v.amt||0),paymentRef:v.ref,paymentMethod:'bank',note:'平台供应商付款'})});toast('供应商付款已登记');loadFinance()}
async function setOrderCosts(orderId,shipping,packaging){const v=await showForm({title:'设置订单运营成本',submitText:'保存',fields:[{name:'s',label:'物流成本',type:'number',value:Number(shipping||0),min:0},{name:'p',label:'包材成本',type:'number',value:Number(packaging||0),min:0}]});if(!v)return;await api(`/api/platform/orders/${orderId}/operating-costs`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({shippingCost:Number(v.s||0),packagingCost:Number(v.p||0)})});toast('订单运营成本已更新');loadFinance()}
async function resetOrderCost(orderId){const ok=await showConfirm({title:'恢复 BOM 自动核算',message:'将清除本单的手动成本覆盖，改回按启用的成本清单自动核算。'});if(!ok)return;await api('/api/platform/orders/'+orderId+'/cost-reset',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});toast('已恢复 BOM 自动核算');loadFinance()}
async function createPurchaseReturn(poId){let po=await api(`/api/platform/procurement/purchase-orders/${poId}`);const rows=(po.items||[]).filter(x=>x.quantity_received>0);if(!rows.length){showAlert({title:'无可退货商品',message:'该采购单没有已到货数量。'});return}const v=await showForm({title:'新建采购退货',submitText:'提交退货',fields:rows.map(x=>({name:'q_'+x.id,label:`${x.product_name}（已到货 ${x.quantity_received}）本次退回数量`,type:'number',value:0,min:0}))});if(!v)return;const items=rows.map(x=>({purchaseOrderItemId:x.id,quantity:Number(v['q_'+x.id]||0)})).filter(i=>i.quantity>0);if(!items.length)return;let r=await api('/api/platform/procurement/purchase-returns',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({purchaseOrderId:poId,items,note:'平台采购退货'})});await api(`/api/platform/procurement/purchase-returns/${r.id}/approve`,{method:'POST'});await api(`/api/platform/procurement/purchase-returns/${r.id}/ship`,{method:'POST'});await api(`/api/platform/procurement/purchase-returns/${r.id}/credit`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({note:'供应商确认退货贷项'})});toast('采购退货已出库并形成供应商贷项');loadSupplyChain();loadFinance()}


async function loadAnalytics(){
 skel('#analyticsMetrics',4);try{let [d,products,clubs,suppliers,recs]=await Promise.all([
   api('/api/platform/analytics/commerce'),api('/api/platform/analytics/products'),api('/api/platform/analytics/clubs'),api('/api/platform/analytics/suppliers'),api('/api/platform/replenishment/recommendations')
 ]);
 const cover=d.inventoryDaysCover===null?'—':`${Number(d.inventoryDaysCover).toFixed(1)}天`;
 $('#analyticsMetrics').innerHTML=[['近'+d.windowDays+'天 Gear GMV',money(d.grossSales)],['库存金额',money(d.inventoryValue)],['库存覆盖',cover],['缺货风险 SKU',d.stockRiskSkuCount],['慢动销金额',money(d.slowMovingInventoryValue)],['售后率',`${Number(d.afterSalesRatePct||0).toFixed(1)}%`],['近'+d.windowDays+'天贡献利润',money(d.windowContributionProfit)],['每100报名 Gear GMV',d.gearGmvPer100Registrations===null?'—':money(d.gearGmvPer100Registrations)]].map(x=>`<div class="stat-tile"><div class="k">${x[0]}</div><div class="v">${x[1]}</div></div>`).join('');
 const health={stockout:'缺货',at_risk:'高风险',replenish:'建议补货',needs_supplier:'缺供应商',low_stock:'低库存',slow_moving:'慢动销',healthy:'健康'};
 $('#replenishmentList').innerHTML=recs.map(x=>`<div class="list-row"><div class="list-row__main"><div class="panel-title"><div><div class="list-row__title">${esc(x.name)}</div> <div class="list-row__sub">可售 ${x.available} · 在途 ${x.inboundOpenQty} · ${x.daysCover===null?'暂无销量':`覆盖 ${x.daysCover} 天`} · ${esc(x.primarySupplier||'未配置供应商')}</div></div>${x.recommendedReorderQty>0?`<button class="btn secondary" onclick="createReplenishmentPO(${x.productId},${x.recommendedReorderQty})">补 ${x.recommendedReorderQty}</button>`:''}</div><div class="list-row__sub">${esc(x.healthReason)}${x.salesVelocityPerDay?` · 日均 ${Number(x.salesVelocityPerDay).toFixed(2)} 件`:''}</div><div class="list-row__end"><span class="tag ${['stockout','at_risk','needs_supplier'].includes(x.health)?'orange':''}">${health[x.health]||x.health}</span></div></div>`).join('')||platEmpty('当前没有库存预警');
 $('#clubAnalyticsList').innerHTML=clubs.map(x=>`<div class="list-row"><div class="list-row__main"><div class="list-row__title">${esc(x.clubName)}</div> · ${money(x.netSales)}<div class="list-row__sub">${x.orderCount} 单 · 客单 ${money(x.aov)} · 退款率 ${Number(x.refundRatePct||0).toFixed(1)}% · 佣金 ${money(x.commission)}</div></div></div>`).join('')||'<div class="empty">暂无俱乐部商城数据</div>';
 $('#productAnalyticsList').innerHTML=`<table class="table"><thead><tr><th>商品</th><th>${d.windowDays}天销量</th><th>销售额</th><th>毛利率</th><th>可售</th><th>覆盖</th></tr></thead><tbody>${products.map(x=>`<tr><td>${esc(x.name)}<div class="sub">${esc(x.sku)}</div></td><td>${x.soldUnits}</td><td>${money(x.windowSales)}</td><td>${Number(x.windowGrossMarginPct||0).toFixed(1)}%</td><td>${x.available}</td><td>${x.daysCover===null?'—':Number(x.daysCover).toFixed(1)+'天'}</td></tr>`).join('')}</tbody></table>`;
 $('#supplierAnalyticsList').innerHTML=suppliers.map(x=>`<div class="list-row"><div class="list-row__main"><div class="list-row__title">${esc(x.supplierName)}</div><div class="list-row__sub">到货率 ${Number(x.fillRatePct||0).toFixed(1)}% · 平均交期 ${x.averageLeadDays===null?'—':x.averageLeadDays+'天'} · 采购退货率 ${Number(x.returnRatePct||0).toFixed(1)}% · 应付 ${money(x.outstandingPayable)}</div></div></div>`).join('')||'<div class="empty">暂无供应商数据</div>';
}catch(e){loaderError('#analyticsMetrics',e,'loadAnalytics 加载失败')}}

/* ── V1.2 商城经营独立待上架列表（任务书 4）────────────────────────────────
   pending_listing 商品在「商城经营」有自己的独立面板：收货入库自动进来，
   缺什么（图/详情/售价）直接标出来；三道闸在服务端，前端只是把缺项提前说人话。 */
async function loadPendingListing(){
  const el=$('#pendingListingList');if(!el)return;
  try{
    const list=await api('/api/platform/products?status=pending_listing');
    el.innerHTML=list.length?list.map(x=>{
      const miss=[];
      if(!(x.images_count>0)&&!x.image_url)miss.push('商品图');
      if(!String(x.description||'').trim())miss.push('详情介绍');
      if(!(x.price>0))miss.push('零售价');
      return `<div class="list-row"><div class="list-row__main"><div class="list-row__title">${esc(x.name)}${x.brand_name?` <span class="sub">· ${esc(x.brand_name)}</span>`:''}</div>
        <div class="list-row__sub">可售 ${x.stock} · ${money(x.price)} · 规格 ${x.variants_count||0}${miss.length?` · <span style="color:#b45f06">还缺：${miss.join(' / ')}</span>`:' · <span style="color:#2e7d32">已齐备，可直接上架</span>'}</div></div>
        <div class="list-row__end"><button class="btn ghost" onclick="editProduct(${x.id})">去补齐</button>
        <button class="btn sm" onclick="approveListing(${x.id})">直接上架</button></div></div>`;
    }).join(''):'<div class="empty">没有待上架商品。采购收货后，入库前状态的商品会自动进入这里。</div>';
  }catch(e){el.innerHTML='<div class="empty">待上架列表加载失败：'+esc(e.message)+'</div>'}
}
async function approveListing(id){
  try{await api(`/api/platform/products/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'active'})});toast('已上架');loadPendingListing()}
  catch(e){showAlert({title:'暂不能上架',message:e.message})}
}
async function setReplenishmentPolicy(){let p=await api('/api/platform/replenishment/policy');const v=await showForm({title:'补货策略',submitText:'保存策略',fields:[{name:'windowDays',label:'销量计算窗口（7~180天）',type:'number',value:p.salesWindowDays,min:7,max:180,required:true},{name:'targetCoverDays',label:'到货后目标库存覆盖天数（7~120天）',type:'number',value:p.targetCoverDays,min:7,max:120,required:true},{name:'safetyDays',label:'安全库存天数（0~60天）',type:'number',value:p.safetyDays,min:0,max:60,required:true},{name:'slowMovingDays',label:'多少天无销售视为慢动销（30~365天）',type:'number',value:p.slowMovingDays,min:30,max:365,required:true}]});if(!v)return;await api('/api/platform/replenishment/policy',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({salesWindowDays:Number(v.windowDays),targetCoverDays:Number(v.targetCoverDays),safetyDays:Number(v.safetyDays),slowMovingDays:Number(v.slowMovingDays)})});toast('补货策略已更新');loadAnalytics()}
async function createReplenishmentPO(productId,qty){const v=await showForm({title:'创建补货采购单',submitText:'创建采购草稿',fields:[{name:'q',label:'确认补货数量',type:'number',value:Number(qty||0),min:1,required:true}]});if(!v)return;let r=await api(`/api/platform/replenishment/products/${productId}/create-po`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({quantity:Number(v.q||0)})});toast(`已创建采购草稿 ${r.purchaseOrder.id}`);loadAnalytics();if($('#supply').classList.contains('active'))loadSupplyChain()}

/* ── 商品规格与图集管理 ────────────────────────────────────────────────────
   库存真源已经下沉到规格（product_variants.stock），所以后台必须能维护规格，
   否则多规格商品永远补不了货 —— 采购入库是按商品走的，规格库存只能在这里调。
   图集同理：C 端详情页只读 product_images，不再读 products.image_url 单图。 */

/* ── 品牌 / 品类字典管理（2026-10-24 多品牌化）─────────────────────────────
   两个弹窗结构完全同构，只是端点不同，所以合成一个工厂函数。
   ★ 删除品牌会把商品的 brand_id 置空（不删商品）；删品类同理，但有子品类的
     父品类不让删（后端 400）—— 悬空外键比「删不掉」危险得多。 */
/* ── 品牌 Logo 上传（2026-10-26 用户反馈：Logo 是上传的，不是贴图）──────────
   uxForm 没有 file 字段，所以品牌新增/编辑换成 uxDialog 自定义 body：
   Logo 点「上传」立即 POST /api/platform/uploads/image 拿 URL（新品牌还没有
   id，必须先传图后落库），保存时随 {name,logoUrl} 一起提交。 */
function brandFormDialog(cur){
  return new Promise(resolve=>{
    let logoUrl=(cur&&cur.logo_url)||'';
    const body='<div style="display:grid;gap:12px">'
      +'<label style="display:block"><span class="sub">品牌名 *</span>'
      +'<input id="pbName" maxlength="60" style="width:100%;margin-top:4px" value="'+esc(cur?cur.name:'')+'" placeholder="例如 Arc\'teryx"></label>'
      +'<label style="display:block"><span class="sub">英文名</span>'
      +'<input id="pbNameEn" maxlength="60" style="width:100%;margin-top:4px" value="'+esc(cur?cur.name_en:'')+'"></label>'
      +'<div><span class="sub">品牌 Logo</span><div id="pbLogoRow" style="display:flex;gap:10px;align-items:center;margin-top:6px;flex-wrap:wrap"></div></div>'
      +'<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">'
      +'<label style="display:block"><span class="sub">分类</span><input id="pbIndustry" style="width:100%;margin-top:4px" value="'+esc(cur?cur.industry:'')+'"></label>'
      +'<label style="display:block"><span class="sub">国家 / 地区</span><input id="pbCountry" style="width:100%;margin-top:4px" value="'+esc(cur?cur.country:'')+'"></label>'
      +'<label style="display:block"><span class="sub">官网</span><input id="pbSite" style="width:100%;margin-top:4px" value="'+esc(cur?cur.official_website:'')+'"></label>'
      +'<div style="display:block"><span class="sub">合作状态</span>'+uxChoiceHtml({id:'pbCoop',value:(cur&&cur.cooperation_status)||'pending',options:[{value:'pending',label:'待合作'},{value:'cooperating',label:'合作中'},{value:'suspended',label:'已暂停'}]})+'</div>'
      +'</div>'
      +'<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">'
      +'<div style="display:block"><span class="sub">来源</span>'+uxChoiceHtml({id:'pbSource',value:(cur&&cur.source_type)||'platform_self',options:[{value:'platform_self',label:'平台自营'},{value:'external_api',label:'外部品牌'}]})+'</div>'
      +'<div style="display:block"><span class="sub">商城展示</span>'+uxChoiceHtml({id:'pbDisplay',value:(cur&&cur.mall_display_status)||'show',options:[{value:'show',label:'展示'},{value:'hide',label:'隐藏'}]})+'</div>'
      +'</div>'
      +'<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">'
      +'<div style="display:block"><span class="sub">结算模式</span>'+uxChoiceHtml({id:'pbSettleMode',value:(cur&&cur.settlement_mode)||'sales_ratio',options:[{value:'sales_ratio',label:'按销售额比例'},{value:'fixed_price',label:'固定结算价（逐 SKU）'}]})+'</div>'
      +'<label style="display:block"><span class="sub">销售额比例 %（品牌应结 = 销售额 × 比例）</span><input id="pbSettleRatio" type="number" min="0" max="100" step="0.1" style="width:100%;margin-top:4px" value="'+(cur&&cur.settlement_ratio!=null?cur.settlement_ratio:'')+'" placeholder="例如 85"></label>'
      +'</div>'
      +'<div class="sub" id="pbSettleHint">固定结算价模式：结算价在「商品管理 → 规格」里逐个 SKU 设置，未设置的规格按成交价兜底。</div>'
      +'<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">'
      +'<label style="display:block"><span class="sub">联系人</span><input id="pbContact" style="width:100%;margin-top:4px" value="'+esc(cur?cur.contact_name:'')+'"></label>'
      +'<label style="display:block"><span class="sub">联系电话</span><input id="pbPhone" style="width:100%;margin-top:4px" value="'+esc(cur?cur.contact_phone:'')+'"></label>'
      +'</div>'
      +'<label style="display:block"><span class="sub">品牌介绍</span><textarea id="pbIntro" style="width:100%;margin-top:4px;min-height:60px">'+esc(cur?cur.intro:'')+'</textarea></label>'
      +'</div>';
    const dlg=uxDialog({title:cur?'编辑品牌':'新增品牌',desc:'Logo 从本地选择文件上传（png/jpg/webp，≤10MB），不做贴图链接。',
      body,foot:'<button class="btn ghost" type="button" data-act="cancel">取消</button><button class="btn" type="button" data-act="ok">保存</button>'});
    const row=dlg.querySelector('#pbLogoRow');
    const paint=()=>{row.innerHTML=logoUrl
      ?'<img src="'+esc(logoUrl)+'" alt="Logo" style="width:56px;height:56px;object-fit:contain;border:1px solid var(--line);border-radius:8px;background:#fff">'
        +'<button class="btn ghost sm" type="button" data-act="relogo">重新上传</button>'
        +'<button class="btn ghost sm" type="button" data-act="rmlogo" style="color:#a44435">移除</button>'
      :'<button class="btn secondary sm" type="button" data-act="relogo">上传 Logo</button><span class="sub">选本地图片文件，上传后可预览</span>'};
    paint();
    const pick=()=>{const inp=document.createElement('input');inp.type='file';inp.accept='image/*';
      inp.onchange=async()=>{const f=inp.files&&inp.files[0];if(!f)return;
        const fd=new FormData();fd.append('file',f);
        try{const r=await api('/api/platform/uploads/image',{method:'POST',body:fd});logoUrl=r.url;paint();toast('Logo 已上传')}
        catch(e){showAlert({title:'上传失败',message:e.message||'请重试'})}};
      inp.click()};
    row.onclick=e=>{const b=e.target.closest('[data-act]');if(!b)return;
      if(b.dataset.act==='relogo')pick();
      if(b.dataset.act==='rmlogo'){logoUrl='';paint()}};
    dlg.querySelector('[data-act="cancel"]').onclick=()=>{dlg.uxClose();resolve(null)};
    dlg.querySelector('[data-act="ok"]').onclick=()=>{const name=dlg.querySelector('#pbName').value.trim();
      if(!name){toast('请填写品牌名');return}
      dlg.uxClose();resolve({
        name:name,logoUrl:logoUrl,
        nameEn:dlg.querySelector('#pbNameEn').value.trim()||null,
        industry:dlg.querySelector('#pbIndustry').value.trim()||null,
        country:dlg.querySelector('#pbCountry').value.trim()||null,
        officialWebsite:dlg.querySelector('#pbSite').value.trim()||null,
        cooperationStatus:dlg.querySelector('#pbCoop').value,
        sourceType:dlg.querySelector('#pbSource').value,
        mallDisplayStatus:dlg.querySelector('#pbDisplay').value,
        settlementMode:dlg.querySelector('#pbSettleMode').value,
        settlementRatio:(()=>{const r=parseFloat(dlg.querySelector('#pbSettleRatio').value);return isNaN(r)?0:Math.max(0,Math.min(100,r))})(),
        contactName:dlg.querySelector('#pbContact').value.trim()||null,
        contactPhone:dlg.querySelector('#pbPhone').value.trim()||null,
        intro:dlg.querySelector('#pbIntro').value.trim()||null
      })};
  });
}
function prodDictDialog(kind){
  const isBrand=kind==='brand';
  const base=isBrand?'/api/platform/brands':'/api/platform/product-categories';
  const label=isBrand?'品牌':'品类';
  const paint=async dlg=>{
    const list=await api(base);
    const rowHtml=x=>{
      const sub=isBrand?(x.logo_url?'<div class="list-row__sub" style="word-break:break-all">'+esc(x.logo_url)+'</div>':'')
        :(x.parent_id?'<div class="list-row__sub">上级：'+esc((list.find(p=>Number(p.id)===Number(x.parent_id))||{}).name||'—')+' · 排序 '+Number(x.sort||0)+'</div>':'<div class="list-row__sub">一级品类 · 排序 '+Number(x.sort||0)+'</div>');
      return `<div class="list-row" data-id="${x.id}"><div class="list-row__main"><div class="list-row__title">${esc(x.name)}${x.status!=='active'?' <span class="tag orange">已停用</span>':''}</div>${sub}</div>
        <div class="list-row__end"><button class="btn ghost" data-act="edit">编辑</button> <button class="btn ghost" data-act="del" style="color:#a44435">删除</button></div></div>`;
    };
    if(isBrand){
      /* V1.2 品牌来源分区：平台自营 / 外部品牌 两组分开渲染，一眼分清自有与外部 */
      const selfList=list.filter(x=>(x.source_type||'platform_self')==='platform_self');
      const extList=list.filter(x=>x.source_type==='external_api');
      const head=(t,n)=>'<div class="sub" style="margin:10px 0 4px;font-weight:600">'+t+'（'+n+'）</div>';
      dlg.querySelector('.pd-list').innerHTML=list.length
        ?(head('平台自营',selfList.length)+(selfList.map(rowHtml).join('')||'<div class="empty">暂无</div>'))
          +((extList.length?'<div style="border-top:1px solid var(--line);margin-top:12px"></div>':'')
            +(extList.length?head('外部品牌',extList.length)+extList.map(rowHtml).join(''):''))
        :'<div class="empty">还没有'+label+'。新建商品时可以直接在表单里选，或导入 CSV 时自动创建。</div>';
      return;
    }
    dlg.querySelector('.pd-list').innerHTML=list.length?list.map(rowHtml).join(''):'<div class="empty">还没有'+label+'。新建商品时可以直接在表单里选，或导入 CSV 时自动创建。</div>';
  };
  const dlg=uxDialog({title:label+'管理',desc:isBrand?'商品可归属品牌；删除品牌只会把商品的品牌置空，不会删除商品。':'支持两级品类；有下级品类的父品类不能删除。',wide:true,
    body:'<div class="pd-list"></div>',
    foot:'<button class="btn" data-act="add">＋ 新增'+label+'</button>'});
  paint(dlg);
  dlg.querySelector('[data-act="add"]').onclick=async()=>{
    if(isBrand){
      const v=await brandFormDialog(null);if(!v)return;
      try{
        await api(base,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(v)});
        await loadProductDicts(true);await paint(dlg);toast('品牌已创建');
      }catch(e){showAlert({title:'创建失败',message:e.message})}
      return;
    }
    const fields=[{name:'name',label:'品类名',required:true,placeholder:'例如 冲锋衣 / 软壳'},{name:'parentId',label:'上级品类',type:'select',value:'',options:[{value:'',label:'无（一级品类）'},...(await api(base)).filter(x=>!x.parent_id).map(x=>({value:x.id,label:x.name}))]},{name:'sort',label:'排序（数字越小越靠前）',type:'number',value:0,min:0}];
    const v=await uxForm({title:'新增'+label,submitText:'创建',fields});
    if(!v||!v.name)return;
    try{
      const body={name:v.name,parentId:v.parentId?Number(v.parentId):null,sort:Number(v.sort||0)};
      await api(base,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      await loadProductDicts(true);await paint(dlg);toast(label+'已创建');
    }catch(e){showAlert({title:'创建失败',message:e.message})}
  };
  dlg.querySelector('.pd-list').onclick=async e=>{
    const row=e.target.closest('.list-row[data-id]');if(!row)return;
    const id=Number(row.dataset.id),act=e.target.dataset.act;
    if(act==='del'){
      const ok=await showConfirm({title:'删除这个'+label+'？',message:isBrand?'引用该品牌的商品会变成「未设品牌」，商品本身不受影响。':'引用该品类的商品会变成「未分类」，商品本身不受影响。',confirmText:'删除',danger:true});
      if(!ok)return;
      try{await api(base+'/'+id,{method:'DELETE'});await loadProductDicts(true);await paint(dlg);loadProducts();toast(label+'已删除')}
      catch(err){showAlert({title:'删除失败',message:err.message})}
    }
    if(act==='edit'){
      const list=await api(base),cur=list.find(x=>Number(x.id)===id);if(!cur)return;
      if(isBrand){
        const v=await brandFormDialog(cur);if(!v)return;
        try{
          await api(base+'/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(v)});
          await loadProductDicts(true);await paint(dlg);loadProducts();toast('已保存');
        }catch(e){showAlert({title:'保存失败',message:e.message})}
        return;
      }
      const fields=[{name:'name',label:'品类名',value:cur.name,required:true},{name:'parentId',label:'上级品类',type:'select',value:cur.parent_id||'',options:[{value:'',label:'无（一级品类）'},...list.filter(x=>!x.parent_id&&Number(x.id)!==id).map(x=>({value:x.id,label:x.name}))]},{name:'sort',label:'排序（数字越小越靠前）',type:'number',value:Number(cur.sort||0),min:0}];
      const v=await uxForm({title:'编辑'+label,submitText:'保存',fields});
      if(!v||!v.name)return;
      try{
        const body={name:v.name,parentId:v.parentId?Number(v.parentId):null,sort:Number(v.sort||0)};
        await api(base+'/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
        await loadProductDicts(true);await paint(dlg);loadProducts();toast('已保存');
      }catch(e){showAlert({title:'保存失败',message:e.message})}
    }
  };
}
function manageBrands(){prodDictDialog('brand')}
function manageCategories(){prodDictDialog('category')}

/* ── CSV 批量导入 / 导出（P3）─────────────────────────────────────────────
   一行 = 一个 SKU：运营手里的表本来就是「采购明细」式的（一色一码一行），
   让他先 pivot 成商品维度再导入，等于把工具的成本转嫁给人。 */
function exportProducts(){
  const qs=new URLSearchParams();
  const b=$('#prodFilterBrand')?.value||'',c=$('#prodFilterCat')?.value||'';
  if(b)qs.set('brand_id',b);
  if(c)qs.set('category_id',c);
  const q=qs.toString();
  /* 直接走浏览器下载：导出可能几百行，经 api() 再拼 Blob 只是多绕一圈。 */
  const a=document.createElement('a');
  a.href='/api/platform/products/export'+(q?'?'+q:'');
  a.download='products.csv';
  document.body.appendChild(a);a.click();a.remove();
  toast('已开始导出'+(q?'（含当前筛选）':'全部商品'));
}
async function importProducts(){
  const dlg=uxDialog({title:'CSV 批量导入',desc:'一行 = 一个 SKU，按「货号 + 商品名」归组；单行出错只跳过该行，不影响其它行。表里写了库里没有的品牌 / 品类会自动创建。',wide:true,
    body:'<div class="plat-csvimp"><textarea id="csvText" class="plat-csvimp__ta" placeholder="从 Excel 直接复制粘贴到这里（含表头行）&#10;商品名,货号,品牌,品类,人群,季节,系列,面料,零售价,佣金率%,补货点,颜色,色值,尺码,条码,库存,规格价,介绍" spellcheck="false"></textarea>'
      +'<div class="plat-csvimp__hint">列名：'+['商品名','货号','品牌','品类','人群','季节','系列','面料','零售价','佣金率%','补货点','颜色','色值','尺码','条码','库存','规格价','介绍'].join(' / ')+'。人群可填 男款 / 女款 / 中性 / 儿童。</div>'
      +'<div class="plat-csvimp__result" id="csvResult" hidden></div></div>',
    foot:'<button class="btn ghost" type="button" data-ok>取消</button><button class="btn" type="button" id="csvGo">开始导入</button>'});
  dlg.querySelector('#csvGo').onclick=async()=>{
    const text=(dlg.querySelector('#csvText').value||'').trim();
    if(!text){toast('请先粘贴 CSV 内容');return}
    const btn=dlg.querySelector('#csvGo');btn.disabled=true;btn.textContent='导入中…';
    try{
      const r=await api('/api/platform/products/import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({csv:text,createMissing:true})});
      const box=dlg.querySelector('#csvResult');box.hidden=false;
      const errs=(r.errors||[]);
      box.innerHTML='<b>导入完成</b>：新建商品 '+r.createdProducts+' · 更新商品 '+r.updatedProducts+' · 新建规格 '+r.createdVariants
        +((r.newBrands||[]).length?'<br>自动创建品牌：'+r.newBrands.map(esc).join('、'):'')
        +((r.newCategories||[]).length?'<br>自动创建品类：'+r.newCategories.map(esc).join('、'):'')
        +(errs.length?'<br><span style="color:#b4482f">'+r.errorCount+' 行出错（已跳过）：</span><ul style="margin:6px 0 0;padding-left:18px;font-size:12px;line-height:1.7">'+errs.slice(0,12).map(e=>'<li>第 '+e.row+' 行：'+esc(e.msg||'')+'</li>').join('')+(errs.length>12?'<li>… 其余 '+(errs.length-12)+' 行略</li>':'')+'</ul>':'');
      await loadProductDicts(true);loadProducts();
    }catch(e){
      const box=dlg.querySelector('#csvResult');box.hidden=false;
      box.innerHTML='<span style="color:#b4482f">导入失败：'+esc(e.message||'')+'</span>';
    }
    btn.disabled=false;btn.textContent='重新导入';
  };
}
async function manageVariants(pid){
  const list=async()=>await api(`/api/platform/products/${pid}/variants`);
  const paint=async(dlg)=>{
    const vs=await list();
    dlg.querySelector('.pv-list').innerHTML=vs.length?vs.map(v=>`<div class="list-row" data-id="${v.id}">
        <div class="list-row__main"><div class="list-row__title">${v.color_hex?`<span class="plat-mx__swatch" style="background:${esc(v.color_hex)};display:inline-block;vertical-align:-4px;margin-right:6px"></span>`:''}${esc(v.name)}${v.is_default?' <span class="tag">占位</span>':''}</div>
          <div class="list-row__sub">${esc(v.sku||'')}${v.barcode?' · 条码 '+esc(v.barcode):''}<br>${v.price!=null?money(v.price):'跟随商品价'} · 库存 ${v.stock} · 结算价 ${(v.settlement_price||0)>0?money(v.settlement_price):'未设'}${v.status!=='active'?' · 已停用':''}</div></div>
        <div class="list-row__end"><button class="btn ghost" data-act="edit">编辑</button> <button class="btn ghost" data-act="del">删除</button></div>
      </div>`).join(''):'<div class="empty">还没有规格。没有规格的商品在 C 端不显示规格选择。</div>';
  };
  const dlg=uxDialog({title:'商品规格',
    desc:'库存已下沉到规格：这里的数量就是 C 端能买到的真实数量，改完商品汇总会自动重算。颜色 / 尺码 / 条码是 SKU 的两个维度，C 端按它们画选择器。',
    body:'<div class="pv-list"></div>',wide:true,
    foot:'<button class="btn ghost" data-act="matrix">按颜色×尺码批量生成</button><button class="btn" data-act="add">新增规格</button>'});
  await paint(dlg);
  /* 批量矩阵：2 色 × 4 码逐个加要填 8 遍，运营一定会漏。
     期初库存给一个明确落点（第一个组合），均分会让每个 SKU 都只有几件。 */
  dlg.querySelector('[data-act="matrix"]').onclick=async()=>{
    const vs=await list();
    const colors=[],seen=new Set();
    vs.forEach(v=>{if(v.color&&!seen.has(v.color)){seen.add(v.color);colors.push({name:v.color,hex:v.color_hex||''})}});
    const mx=await prodMatrixDialog({title:'批量生成规格',desc:'按 颜色 × 尺码 一次生成所有组合；已存在的组合会跳过，不会重置已调好的库存与条码。',colors,sizes:vs.map(v=>v.size).filter(Boolean)});
    if(mx===null)return;
    if(!mx.colors.length&&!mx.sizes.length){toast('没有配置颜色或尺码');return}
    try{
      const r=await api(`/api/platform/products/${pid}/variants/matrix`,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({colors:mx.colors,sizes:mx.sizes})});
      toast(`已生成 ${r.created} 个规格`+(r.skipped?`，跳过已存在 ${r.skipped} 个`:'')+(r.movedStock?`（占位规格 ${r.movedStock} 件库存已转入）`:''));
      await paint(dlg);loadProducts();
    }catch(e){showAlert({title:'生成失败',message:e.message})}
  };
  dlg.querySelector('[data-act="add"]').onclick=async()=>{
    const v=await showForm({title:'新增规格',submitText:'保存',fields:[
      {name:'name',label:'规格名',help:'颜色 / 尺码都填了可留空，自动拼成「炭灰 / M」'},
      {name:'color',label:'颜色',placeholder:'例如 炭灰'},
      {name:'colorHex',label:'色值',placeholder:'#2B2B2B',help:'手填 #RRGGBB，C 端色块用；不填用默认灰'},
      {name:'size',label:'尺码',placeholder:'例如 M'},
      {name:'barcode',label:'条码',placeholder:'可留空'},
      {name:'price',label:'规格价',type:'number',value:'',min:0,help:'留空则跟随商品价格'},
      {name:'settlementPrice',label:'固定结算价（品牌为固定结算价模式时用）',type:'number',value:0,min:0},
      {name:'stock',label:'该规格库存',type:'number',value:0,min:0,required:true}],validate:platHexOk});
    if(!v)return;
    if(!v.name&&!v.color&&!v.size){showAlert({title:'保存失败',message:'规格名、颜色、尺码至少要填一个'});return}
    try{
      const r=await api(`/api/platform/products/${pid}/variants`,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({name:v.name||'',color:v.color||'',colorHex:platNormHex(v.colorHex),size:v.size||'',barcode:v.barcode||'',
          price:(v.price===''||v.price==null)?null:Number(v.price),settlementPrice:Number(v.settlementPrice||0),stock:Number(v.stock||0)})});
      toast(r.movedStock?`规格已新增（占位规格的 ${r.movedStock} 件库存已转入）`:'规格已新增');
      await paint(dlg);loadProducts();
    }catch(e){showAlert({title:'新增失败',message:e.message})}
  };
  dlg.querySelector('.pv-list').onclick=async e=>{
    const row=e.target.closest('.list-row[data-id]');if(!row)return;
    const id=Number(row.dataset.id),act=e.target.dataset.act;
    if(act==='del'){
      const ok=await showConfirm({title:'删除这个规格？',message:'该规格的库存会从商品汇总里扣掉，已下单的订单不受影响。删到只剩 0 个规格时，系统会补回一个「默认」规格，避免商品在 C 端直接变缺货。',confirmText:'删除',danger:true});
      if(!ok)return;
      try{await api(`/api/platform/products/${pid}/variants/${id}`,{method:'DELETE'});await paint(dlg);loadProducts();toast('规格已删除')}
      catch(err){showAlert({title:'删除失败',message:err.message})}
    }
    if(act==='edit'){
      const cur=(await list()).find(x=>x.id===id);if(!cur)return;
      const v=await showForm({title:'编辑规格',submitText:'保存',fields:[
        {name:'name',label:'规格名',value:cur.name,required:true},
        {name:'color',label:'颜色',value:cur.color||'',placeholder:'例如 炭灰'},
        {name:'colorHex',label:'色值',value:cur.color_hex||'',placeholder:'#2B2B2B',help:'手填 #RRGGBB，C 端色块用'},
        {name:'size',label:'尺码',value:cur.size||'',placeholder:'例如 M'},
        {name:'barcode',label:'条码',value:cur.barcode||'',placeholder:'可留空'},
        {name:'price',label:'规格价',type:'number',value:cur.price==null?'':cur.price,min:0,help:'留空则跟随商品价格'},
        {name:'settlementPrice',label:'固定结算价（品牌为固定结算价模式时用）',type:'number',value:cur.settlement_price||0,min:0},
        {name:'stock',label:'库存',type:'number',value:cur.stock,min:0,required:true}],validate:platHexOk});
      if(!v)return;
      try{await api(`/api/platform/products/${pid}/variants/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({name:v.name,color:v.color||'',colorHex:platNormHex(v.colorHex),size:v.size||'',barcode:v.barcode||'',
          price:(v.price===''||v.price==null)?null:Number(v.price),settlementPrice:Number(v.settlementPrice||0),stock:Number(v.stock||0)})});
        await paint(dlg);loadProducts();toast('已保存')}
      catch(err){showAlert({title:'保存失败',message:err.message})}
    }
  };
}
/* 商品图片：头图 + 详情图集（本地批量上传 + 裁剪）。
   旧逻辑是「配图片地址」文本框（先把图传到别处再粘地址），现已迁到 product-image-manager.js
   的 openProductImageManager —— 直接本地选文件、自动裁到最佳比例、服务端落盘。 */
async function manageImages(pid){ return openProductImageManager(pid); }


/* ===== 成本 BOM（#641 / #649）：统一成本清单，开放式自定义成本项 =====
   原则：这里的成本＝物品成本以外的其他成本（如物流费、包材费），
   不含税费、人工、后台运营成本。清单名称只是这张表的名字，不决定成本归哪一类。
   每个成本项 = 名称 + 归入 + 计价方式 + 数值：
     - 归入：物流 / 包材 / 其他（三类分别计入订单的物流费/包材费/其他运营成本）
     - 按件计价(per_item)：金额 = 数值(元/件) × 该笔订单件数
     - 每单固定(fixed)：金额 = 数值(元/单)，与件数无关
     - 净销售额%(percent_net)：金额 = 该笔订单净销售额 × 数值%
     - 商品成本%(percent_cogs)：金额 = 该笔订单商品成本 × 数值%
   后端计算引擎已支持以上全部组合，本层只负责把这些字段完整提交并回显。 */
let _bomState=null;
const BOM_CATS=[['logistics','物流'],['packaging','包材'],['other','其他']];
const BOM_CALCS=[['per_item','按件计价（元/件 × 件数）'],['fixed','每单固定（元/单）'],['percent_net','净销售额百分比（%）'],['percent_cogs','商品成本百分比（%）']];
function bomCatLabel(cat){const x=BOM_CATS.find(a=>a[0]===cat);return x?x[1]:'其他';}
function bomCalcLabel(ct){const x=BOM_CALCS.find(a=>a[0]===ct);return x?x[1]:'按件计价';}
function bomValueUnit(ct){return ct==='per_item'?'元/件':ct==='fixed'?'元/单':'%';}
async function loadCostBom(){const root=$('#costbomRoot');if(!root)return;root.innerHTML='<div class="sub">加载成本清单…</div>';let bom;try{bom=await api('/api/platform/cost-bom');}catch(e){root.innerHTML='<div class="empty">加载失败</div>';return;}_bomState={id:bom.id,name:bom.name||'',note:bom.note||'',enabled:!!bom.isActive,lines:(bom.lines||[]).map(l=>{const ct=l.calcType||'per_item';const pct=ct==='percent_net'||ct==='percent_cogs';return{label:l.label,cat:l.category||'other',calc:ct,value:pct?Number(l.rateValue||0)*100:Number(l.baseValue||0),enabled:l.enabled};})};renderBom(root);}
function renderBom(root){const s=_bomState;const catOpts=ls=>BOM_CATS.map(([k,n])=>`<option value="${k}" ${ls===k?'selected':''}>${n}</option>`).join('');root.innerHTML=`<div class="card"><div class="panel-title"><div><h2>成本 BOM（统一成本清单）</h2><div class="sub">这里的成本＝物品成本以外的其他成本（如物流费、包材费），不含税费、人工、后台运营成本。保存并启用后自动分摊到每笔订单，商品利润立即计入；单笔订单仍可手动覆盖或恢复 BOM。</div></div><span class="tag ${s.enabled?'green':'muted'}">${s.enabled?'● 自动核算已启用':'○ 未启用'}</span></div><div class="grid g2 section"><div><div class="field"><label>清单名称</label><input id="bomName" class="plat-bom-in" value="${esc(s.name)}" oninput="bomField('name',this.value)" placeholder="如：默认成本清单"><div class="sub" style="margin-top:4px">仅为这张表起名，方便识别；成本归到物流/包材/其他由下面每一项的「归入」决定。</div></div><div class="field"><label>备注</label><input id="bomNote" class="plat-bom-in" value="${esc(s.note)}" oninput="bomField('note',this.value)" placeholder="选填"></div></div><div class="bom-preview" id="bomPreview"><div class="sub">预览：保存并启用后，系统会按清单对每笔订单计算。</div></div></div><div class="card section"><div class="panel-title"><div><h3>成本项</h3><div class="sub">每项填 名称 + 归入 + 计价方式 + 数值。按件＝数值×订单件数；每单固定＝数值；百分比＝净销售额/商品成本 × 数值%。</div></div><button class="btn" onclick="bomAddLine()">＋ 添加成本项</button></div><div class="plat-bom-table"><table class="table"><thead><tr><th>成本名称</th><th>归入</th><th>计价方式</th><th>数值</th><th>启用</th><th></th></tr></thead><tbody id="bomLinesBody"></tbody></table></div><div style="display:flex;gap:8px;margin-top:12px"><button class="btn" onclick="bomSave(true)">保存成本清单并启用</button><button class="btn ghost" onclick="bomSave(false)">仅保存草稿</button></div></div>`;renderBomLines();bomPreview();}
function renderBomLines(){const body=$('#bomLinesBody');if(!body)return;const s=_bomState;if(!s.lines.length){body.innerHTML='<tr><td colspan="6" class="sub">还没有成本项，点「＋ 添加成本项」。</td></tr>';return;}body.innerHTML=s.lines.map((l,i)=>{const catOpts=BOM_CATS.map(([k,n])=>`<option value="${k}" ${l.cat===k?'selected':''}>${n}</option>`).join('');const calcOpts=BOM_CALCS.map(([k,n])=>`<option value="${k}" ${l.calc===k?'selected':''}>${n}</option>`).join('');return `<tr data-i="${i}"><td><input class="plat-bom-in" value="${esc(l.label||'')}" oninput="bomLineField(${i},'label',this.value)" placeholder="如：顺丰陆运"></td><td><select class="plat-bom-in" onchange="bomLineField(${i},'cat',this.value)">${catOpts}</select></td><td><select class="plat-bom-in" onchange="bomLineCalc(${i},this.value)">${calcOpts}</select></td><td><span class="plat-bom-val"><input class="plat-bom-in" type="number" step="0.01" min="0" value="${Number(l.value||0)}" oninput="bomLineField(${i},'value',this.value)"><em class="plat-bom-unit">${bomValueUnit(l.calc)}</em></span></td><td><input type="checkbox" ${l.enabled!==0?'checked':''} onchange="bomLineEnabled(${i},this.checked)"></td><td><button class="btn ghost sm" onclick="bomRemoveLine(${i})">删除</button></td></tr>`;}).join('');}
function bomField(k,v){_bomState[k]=v;}
function bomLineCalc(i,ct){const l=_bomState.lines[i];if(!l)return;l.calc=ct;renderBomLines();}
function bomAddLine(){_bomState.lines.push({label:'',cat:'other',calc:'per_item',value:0,enabled:1});renderBomLines();
  /* 修复「添加后没反应」：新行追加在表格末尾，落在视口外时看起来毫无变化。
     主动滚到新行并聚焦名称输入框，让添加动作有明确反馈。 */
  const body=$('#bomLinesBody');const row=body&&body.querySelector('tr[data-i]:last-of-type');
  if(row){row.scrollIntoView({behavior:'smooth',block:'center'});const inp=row.querySelector('input.plat-bom-in');if(inp)setTimeout(()=>inp.focus(),350);}else{toast('已添加一项成本，请填写名称和单价');}}
function bomRemoveLine(i){_bomState.lines.splice(i,1);renderBomLines();}
function bomLineField(i,k,v){const l=_bomState.lines[i];if(!l)return;if(k==='value')l[k]=Math.max(0,Number(v||0));else l[k]=v;}
function bomLineEnabled(i,checked){_bomState.lines[i].enabled=checked?1:0;}
async function bomSave(enable){const s=_bomState;const lines=s.lines.map(l=>{const pct=l.calc==='percent_net'||l.calc==='percent_cogs';return{label:l.label,category:l.cat||'other',calcType:l.calc||'per_item',baseValue:pct?0:Number(l.value||0),rateValue:pct?Number(l.value||0)/100:0,enabled:l.enabled!==0?1:0};});const valid=lines.filter(l=>l.enabled&&(l.label||'').trim());if(enable&&!valid.length){toast('启用前请至少添加一个有名称的成本项');return;}await api('/api/platform/cost-bom',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:s.name,note:s.note,enabled:!!enable,lines})});toast(enable?'成本清单已保存并启用，商品利润将自动计入':'成本清单已保存（未启用，不参与利润核算）');loadCostBom();}
async function bomPreview(){const box=$('#bomPreview');if(!box)return;try{const d=await api('/api/platform/cost-bom/preview');if(!d||d.orderId==null){box.innerHTML='<div class="sub">暂无订单可用于预览。</div>';return;}const ship=Number(d.shipping||0),pack=Number(d.packaging||0),other=Number(d.otherCost||0);const lines=(d.bomLines||[]).map(b=>`${esc(b.label||'')} · ${bomCatLabel(b.category)} · ${bomCalcLabel(b.calcType)} → ${money(b.amount)}`).join('<br>')||'—';box.innerHTML=`<div class="sub">预览（订单 #${d.orderId} · 来源：${d.costSource==='BOM'?'BOM自动':d.costSource==='manual'?'手动覆盖':'无成本'}）</div><div class="bom-preview__row">成本合计 ${money(ship+pack+other)}</div><div class="sub">物流 ${money(ship)} · 包材 ${money(pack)} · 其他 ${money(other)}</div><div class="bom-preview__lines">${lines}</div>`;}catch(e){box.innerHTML='<div class="sub">预览不可用</div>';}}

/* ── 员工权限分配管理（总平台）────────────────────────────────────── */
let PLAT_STAFF_TREE=null;
function platStaffPermText(key){
  if(!PLAT_STAFF_TREE)return esc(key);
  const hits=[];
  for(const g of PLAT_STAFF_TREE.tree||[])for(const it of g.items||[])if(it.key===key)hits.push(it);
  return hits.length?esc(hits.map(x=>x.label).join(' / ')):esc(key);
}
async function loadPlatformStaff(){
  try{
    const [list,tree]=await Promise.all([api('/api/platform/staff-accounts'),api('/api/platform/staff-perm-tree')]);
    PLAT_STAFF_TREE=tree;
    const rowsEl=$('#platStaffRows');if(!rowsEl)return;
    rowsEl.innerHTML=(Array.isArray(list)?list:[]).map(x=>`<tr><td><strong>${esc(x.displayName)}</strong>${x.isSelf?'<span class="tag">当前登录</span>':''}</td><td>${esc(x.username)}</td><td>${esc(x.departmentCn)}</td><td><span class="tag ${x.status==='active'?'':'orange'}">${x.status==='active'?'启用':'停用'}</span></td><td>${esc(String(x.createdAt||'').slice(0,16))}</td><td>${x.isSelf?'<span class="sub">—</span>':`<button class="btn ghost sm" onclick="platStaffForm(${x.id})">编辑</button> <button class="btn ghost sm" onclick="platStaffStatus(${x.id},'${x.status==='active'?'disabled':'active'}')">${x.status==='active'?'停用':'启用'}</button> <button class="btn ghost sm" onclick="platStaffDel(${x.id})" style="color:var(--orange)">删除</button>`}</td></tr>`).join('')||'<tr><td colspan="6"><div class="empty">还没有员工账户</div></td></tr>';
    const treeEl=$('#platStaffTree');if(!treeEl)return;
    treeEl.innerHTML=(tree.tree||[]).map(g=>`<div class="plat-staff-group"><div class="plat-staff-group__t">${esc(g.group)}</div><div class="plat-staff-items">${g.items.map(it=>`<div class="plat-staff-item"><b>${esc(it.label)}</b><span>${(it.depts||[]).map(d=>esc((tree.departments||[]).find(x=>x.key===d)?.label||d)).join(' · ')}</span></div>`).join('')}</div></div>`).join('');
  }catch(e){loaderError('#platStaffRows',e,'员工列表加载失败')}
}
async function platStaffForm(id){
  let cur=null;
  try{if(id)cur=(await api('/api/platform/staff-accounts')).find(x=>Number(x.id)===Number(id));}
  catch(e){toast(e.message);return}
  const v=await showForm({title:cur?'编辑员工':'添加员工',submitText:cur?'保存':'创建',fields:[
    {name:'username',label:'登录账号',value:cur?cur.username:'',required:true,help:'3-64 位小写字母/数字/._-'},
    {name:'displayName',label:'姓名',value:cur?cur.displayName:'',required:true},
    {name:'department',label:'岗位',type:'select',value:cur?cur.department:'operations',options:[['all','超级管理员'],['operations','运营'],['warehouse','仓储履约'],['procurement','采购'],['finance','财务']]},
    {name:'password',label:cur?'重置密码（留空不改）':'初始密码',type:'password',value:'',help:'至少 14 位'}
  ]});
  if(!v)return;
  const body={username:String(v.username||'').trim().toLowerCase(),displayName:String(v.displayName||'').trim(),department:v.department};
  if(v.password)body.password=v.password;
  try{
    if(cur)await api(`/api/platform/staff-accounts/${cur.id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    else await api('/api/platform/staff-accounts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    toast(cur?'员工已更新':'员工已创建');loadPlatformStaff();
  }catch(e){toast(e.message)}
}
async function platStaffStatus(id,status){
  try{await api(`/api/platform/staff-accounts/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status})});toast(status==='active'?'已启用':'已停用');loadPlatformStaff()}catch(e){toast(e.message)}
}
async function platStaffDel(id){
  if(!confirm('确认删除该员工账户？其登录会话会立即失效。'))return;
  try{await api(`/api/platform/staff-accounts/${id}`,{method:'DELETE'});toast('已删除');loadPlatformStaff()}catch(e){toast(e.message)}
}
