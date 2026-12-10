/* ===========================================================================
 * ClubOS 营地经营 · 俱乐部后台（2026-11-11 v3）
 * 借鉴酒店 PMS 的成熟交互（不引入任何第三方代码）：
 *   Dashboard KPI → tape chart 房态带（营位为行 / 日期为列 / 状态图例 / 今日高亮）
 *   → 弹层表单（不再把长表单塞在列表下面）→ 搜索筛选与空态 → 批量封锁/改价。
 * 样式见 camp-admin.css（ca- 前缀），不修改任何共用 CSS。
 *
 * v3 变更：
 *   - 移除「活动票」栏目（营地活动直接复用原活动模块；后端表与接口保留兼容）
 *   - 新增「营地订单」「会员权益」栏目
 *   - 营位 / 租赁装备 / 小站商品表单补齐 C 端高标准详情页所需的图文字段
 *   - 三类商品统一复用原活动会员体系（等级折扣 / 积分 / 券 / 消费送积分）
 *
 * 后端契约：
 *   GET/PATCH /api/club/{CLUB}/module-switches
 *   GET/PATCH /api/club/{CLUB}/camp-benefits        v3 会员权益开关
 *   GET       /api/club/{CLUB}/camp-orders          v3 统一营地订单
 *   GET/POST/PATCH/DELETE /api/club/{CLUB}/camps[/{id}]
 *   GET/POST/PATCH/DELETE /api/club/{CLUB}/pitches[/{id}]        ?camp_id= 必传真实营地 id
 *   GET/POST /api/club/{CLUB}/pitch-status                       封锁 / 解锁 / 临时改价
 *   GET /api/public/clubs/{CLUB}/camp-availability                ?camp_id&start&end
 *   GET/POST/PATCH/DELETE /api/club/{CLUB}/rental-items|store-products
 *
 * ★ v2 修复：旧版所有后台列表一律传 camp_id=0，而后端是 `WHERE camp_id=?`，
 *   导致关联了真实营地的营位/租赁/小站在后台「建完就消失」。统一按 CA_CAMP_ID 查询。
 * ===========================================================================*/

let MODSW=null;                 // 经营业态开关缓存
let CAMP_PROFILES=[];           // 营地档案
let CAMP_PITCHES=[];            // 当前营地营位
let CAMP_TAB='overview';        // 当前子页
let CAMP_RENTAL=[],CAMP_STORE=[],CAMP_ORDERS=[],CAMP_BENEFITS=null;
let CA_CAMP_ID=0;               // 工作台当前营地（列表与房态共用）
let CA_START='',CA_END='';      // tape chart 日期窗口
let CA_AVAIL=null,CA_BOOKINGS=[];
let CA_SEL=new Set(),CA_MULTI=false,CA_SEARCH='',CA_OV=null,CA_ROWS_FN=null;
/* UI15：房态日历默认展开每个营位的实体单元子行；CA_EXPAND_INIT 保证「首次展开、之后尊重老板手动收起」。 */
let CA_EXPAND=new Set(),CA_EXPAND_INIT=false;

/* ── 小工具 ─────────────────────────────────────────────────────────────── */
function _localDate(d){const z=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate());}
function _addDay(s,n){const d=new Date(s+'T00:00:00');d.setDate(d.getDate()+n);return _localDate(d);}
function _today(){return _localDate(new Date());}
function _j(s,d){try{return JSON.parse(s)}catch(e){return d||[];}}
/* JSON 列的安全解析口：jdump(None) 落库是字符串 'null'，JSON.parse('null') 得到 null
   （不是异常，catch 抓不到），再 .filter 就整页炸掉。统一走这里。 */
function _jarr(s){try{const v=JSON.parse(s);return Array.isArray(v)?v:[];}catch(e){return [];}}
function _money(n){return (Math.round((Number(n)||0)*100)/100).toFixed(2);}
function _campName(id){const c=(CAMP_PROFILES||[]).find(x=>String(x.id)===String(id));return c?c.name:'未关联营地';}
function _typeName(t){return {tent:'帐篷位',rv:'房车位',cabin:'木屋/舱房',day:'日间营位'}[t]||t||'营位';}
function _icon(p){return '<svg viewBox="0 0 24 24" aria-hidden="true">'+p+'</svg>';}
const CA_ICON={
  pitch:_icon('<path d="M12 4 3 20h18z"/><path d="M12 9 7.5 20h9z"/>'),
  check:_icon('<path d="M4 12h16"/><path d="M8 6v12M16 6v12"/><circle cx="12" cy="12" r="9"/>'),
  rate:_icon('<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>'),
  clock:_icon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>')
};
function _campOpts(sel){return (CAMP_PROFILES||[]).map(c=>`<option value="${c.id}" ${String(c.id)===String(sel)?'selected':''}>${esc(c.name||'')}</option>`).join('');}

/* ===================== 俱乐部设置 → 经营业态开关 ===================== */
async function loadModSw(){
  let s;
  try{ s=await api(`/api/club/${CLUB}/module-switches`,{cache:'no-store'}) }
  catch(e){ return; }
  MODSW=Object.assign({home:true,activity:true,camp:false,bizIntro:true},s||{});
  renderModSw();
}
function renderModSw(){
  const box=$('#modswForm'); if(!box)return;
  const c=MODSW||{home:true,activity:true,camp:false,bizIntro:true};
  const sw=(k,t,s)=>`<label class="ca-sw ${c[k]?'on':''}" data-sw="${k}">
    <input type="checkbox" data-ms="${k}" ${c[k]?'checked':''} onchange="modSwToggle('${k}',this.checked)">
    <span class="ca-sw__main"><span class="ca-sw__t">${t}</span><span class="ca-sw__s">${s}</span></span>
    <span class="ca-sw__track"></span></label>`;
  box.innerHTML=`<div class="ca">
    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:13px;padding:10px 12px;border:1px dashed #cddbd2;border-radius:10px;background:#fafcfb">
      <span style="font-size:11.5px;color:#6b7d72;font-weight:700">固定入口（不可自定义）</span>
      <span style="font-size:12px;font-weight:800;color:#355b48;background:#eef6f0;border-radius:999px;padding:3px 11px">装备</span>
      <span style="font-size:12px;font-weight:800;color:#355b48;background:#eef6f0;border-radius:999px;padding:3px 11px">我的</span>
      <span style="font-size:11px;color:#93a198">始终显示，无开关</span>
    </div>
    <div class="ca-sw-grid">
      ${sw('home','首页','关闭后 C 端不显示「首页」底部 tab')}
      ${sw('activity','活动经营','显示 C 端底部「活动」tab，可单独关闭')}
      ${sw('camp','营地经营','显示 C 端底部「营地」tab，可单独关闭，可与活动同时开')}
      ${sw('bizIntro','业务介绍','显示 C 端「户外能力」tab（还需在业务介绍里开启内容）')}
    </div>
    <div class="ca-sw__mut">装备、我的固定保留，没有开关；首页 / 活动经营 / 营地经营 / 业务介绍各自对应一个底部 tab，由这里独立控制显隐。活动与营地可同时开启，会分别显示「活动」和「营地」两个 tab，不再做页内分段。切换后刷新即生效。</div>
    <div style="margin-top:14px;display:flex;gap:10px;align-items:center">
      <button class="ca-btn" type="button" onclick="saveModSw()">保存开关</button>
      <span style="font-size:11.5px;color:#8a9a90" id="modswTip"></span>
    </div></div>`;
}
window.modSwToggle=function(key,on){
  if(!MODSW)MODSW={home:true,activity:true,camp:false,bizIntro:true};
  MODSW[key]=!!on;
  /* 2026-11-27：取消业态互斥。一个俱乐部可同时做活动与营地，开关各自独立，互不关闭。 */
  document.querySelectorAll('#modswForm .ca-sw').forEach(l=>l.classList.toggle('on',!!MODSW[l.getAttribute('data-sw')]));
};
function refreshModSwChecks(){
  document.querySelectorAll('#modswForm input[data-ms]').forEach(i=>{i.checked=!!MODSW[i.getAttribute('data-ms')];
    const l=i.closest('.ca-sw');if(l)l.classList.toggle('on',i.checked);});
}
window.saveModSw=async function(){
  if(!MODSW)return;
  const tip=$('#modswTip');if(tip)tip.textContent='';
  try{
    const r=await api(`/api/club/${CLUB}/module-switches`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(MODSW)});
    MODSW=Object.assign({home:true,activity:true,camp:false,bizIntro:true},r||{});
    renderModSw();if(tip)tip.textContent='已保存 ✓';
    toast('经营业态开关已保存，C 端刷新即生效');
  }catch(e){showAlert({title:'保存失败',message:e.message||'请重试'})}
};

/* ===================== 主入口 ===================== */
async function _loadCamps(){
  try{ CAMP_PROFILES=await api(`/api/club/${CLUB}/camps`,{cache:'no-store'})||[]; }
  catch(e){ CAMP_PROFILES=[]; }
  if(!CAMP_PROFILES.some(c=>String(c.id)===String(CA_CAMP_ID)))CA_CAMP_ID=CAMP_PROFILES[0]?CAMP_PROFILES[0].id:0;
}
async function loadCamp(){
  const root=$('#campRoot');if(!root)return;
  root.innerHTML='<div class="ca"><div class="ca-state" style="padding:40px;text-align:center;color:#8a9a90">加载中…</div></div>';
  try{ MODSW=Object.assign({home:true,activity:true,camp:false,bizIntro:true},await api(`/api/club/${CLUB}/module-switches`,{cache:'no-store'})||{}); }
  catch(e){}
  await _loadCamps();
  if(!MODSW||!MODSW.camp){
    root.innerHTML=`<div class="ca"><div class="ca-card" style="border-left:3px solid #b67816">
      <div class="ca-card__t">营地经营 · 未开启</div>
      <div class="ca-card__s">本板块需在「俱乐部设置 → 经营业态开关」中开启「营地」后才能编辑。开启后可管理：营地档案、营位与按日期的房态（过夜跨日锁）、装备租赁、营地小站，以及统一营地订单与会员权益配置。</div>
      <div style="margin-top:14px"><button class="ca-btn" type="button" onclick="go('settings')">前往开启营地开关 →</button></div>
    </div></div>`;
    return;
  }
  if(!CA_START){CA_START=_today();CA_END=_addDay(CA_START,13);}
  const tabs=[
    ['overview','工作台 · 房态'],['pitches','营位管理'],['profiles','营地档案'],
    ['rental','装备租赁'],['store','营地小站'],
    ['orders','营地订单'],['benefits','会员权益']
  ];
  root.innerHTML=`<div class="ca">
    <div class="ca-bar">
      <div><div class="ca-bar__t">营地经营</div>
        <div class="ca-bar__s">营位是固定资源，按日期管理房态；过夜营位像酒店一样跨日锁定（如 11/10 → 11/11 一晚），日间营当天结束。</div></div>
      <div class="ca-bar__acts">
        <span style="font-size:11.5px;color:#8a9a90">当前营地</span>
        ${CAMP_PROFILES.length
          ? uxChoiceHtml({id:'caCampSel',name:'caCampSel',value:CA_CAMP_ID,
              options:(CAMP_PROFILES||[]).map(c=>({value:c.id,label:c.name||''})),row:true,
              onchange:'caSetCamp(this.value)',cls:'ca-select'})
          : '<span style="font-size:11.5px;color:#aab4ad">请先创建营地</span>'}
        <button class="ca-btn ghost" type="button" onclick="caReload()">↻ 刷新</button>
      </div>
    </div>
    <div class="ca-tabs" id="campTabs">${tabs.map(([k,t])=>`<button type="button" class="ca-tab ${CAMP_TAB===k?'active':''}" data-t="${k}" onclick="campTab('${k}')">${t}</button>`).join('')}</div>
    <div class="ca-pane" id="campPane"></div>
  </div>`;
  await campTab(CAMP_TAB);
}
window.campTab=async function(t){
  CAMP_TAB=t;
  document.querySelectorAll('#campTabs .ca-tab').forEach(b=>b.classList.toggle('active',b.getAttribute('data-t')===t));
  CA_SEARCH='';CA_ROWS_FN=null;
  const fn={overview:loadOverview,pitches:loadCampPitches,profiles:loadCampProfiles,
            rental:loadCampRental,store:loadCampStore,
            orders:loadCampOrders,benefits:loadCampBenefits}[t];
  if(fn){try{await fn();}catch(e){
    console.error('campTab '+t,e);
    const box=document.querySelector('#campPane');
    if(box)box.innerHTML='<div class="ca-empty">加载失败：'+esc(e.message||'')+'</div>';
  }}
};
window.caSetCamp=async function(v){CA_CAMP_ID=Number(v)||0;CA_SEL.clear();CA_EXPAND.clear();CA_EXPAND_INIT=false;await campTab(CAMP_TAB);};
window.caReload=async function(){await _loadCamps();await campTab(CAMP_TAB);toast('已刷新');};
/* 工作台「待跟进营地订单」一键到达：先把 tab 指向订单，再切视图，
   避免 loadCamp() 先渲染默认「房态」页、用户还要再找第二层。 */
window.campOpenOrders=function(){CAMP_TAB='orders';window.go('camp');};

/* ===================== 工作台：KPI + tape chart ===================== */
async function _refreshChartData(){
  if(!CA_CAMP_ID){CAMP_PITCHES=[];CA_AVAIL={pitches:[]};CA_BOOKINGS=[];return;}
  const q=`camp_id=${CA_CAMP_ID}`;
  const [p,a,b]=await Promise.all([
    api(`/api/club/${CLUB}/pitches?${q}`,{cache:'no-store'}).catch(()=>[]),
    api(`/api/public/clubs/${CLUB}/camp-availability?${q}&start=${encodeURIComponent(CA_START)}&end=${encodeURIComponent(CA_END)}`,{cache:'no-store'}).catch(()=>({pitches:[]})),
    api(`/api/club/${CLUB}/camp-bookings?${q}`,{cache:'no-store'}).catch(()=>[])
  ]);
  CAMP_PITCHES=p||[];CA_AVAIL=a||{pitches:[]};CA_BOOKINGS=b||[];
  if(!CA_EXPAND_INIT){CA_EXPAND=new Set((CA_AVAIL.pitches||[]).map(x=>Number(x.pitchId)));CA_EXPAND_INIT=true;}
}
/* ═══ UI15 单元级日历数据层 ═══
   与后端 _camp_units_left / club_pitch_units 完全同口径：
   · 有效预订 = paid / checked_in，或 pending 且落在 30 分钟支付窗口内；
   · 日间营只看 check_in 当天，过夜营看 [check_in, check_out)；
   · 已分配单元按 assigned_units_json 落位；老数据未分配且 qty=1 时保守归到首个单元
     （与后端 units 接口一致）；qty>1 的未分配老单进「未分配单元」行，绝不凭空摊到某个实体单元上。
   数据源就是已加载的 CA_AVAIL + CA_BOOKINGS，不额外发 N 个请求。 */
function _caLive(b){
  const st=String(b.status||'');
  if(st==='paid'||st==='checked_in')return true;
  if(st!=='pending')return false;
  const t=String(b.created_at||b.createdAt||'');
  if(!t)return true;
  const ms=Date.parse(t.replace(' ','T')+(/(Z|[+-]\d\d:?\d\d)$/.test(t)?'':'Z'));
  return !isNaN(ms)&&(Date.now()-ms)<=30*60*1000;
}
function _caHit(b,d){
  const ci=String(b.check_in||b.checkIn||''),co=String(b.check_out||b.checkOut||ci);
  if(Number(b.is_day_use||b.isDayUse))return ci===d;
  return !!ci&&ci<=d&&d<co;
}
function _caUnitCodes(p){
  const a=(p.unitCodes||[]).map(x=>String(x||'').trim()).filter(Boolean);
  return a.length?a:[String(p.code||'U')+'-01'];
}
function _caUnitsMap(){
  const out={};
  (CA_AVAIL.pitches||[]).forEach(p=>{
    const pid=Number(p.pitchId),codes=_caUnitCodes(p),days=(p.days||[]).map(d=>d.day);
    const units={};codes.forEach(c=>units[c]={});units.__unassigned={};
    (CA_BOOKINGS||[]).forEach(b=>{
      if(Number(b.pitch_id||b.pitchId)!==pid||!_caLive(b))return;
      const hit=days.filter(d=>_caHit(b,d));
      if(!hit.length)return;
      let au=_jarr(b.assigned_units_json||b.assignedUnitsJson).map(x=>String(x||'').trim()).filter(c=>codes.includes(c));
      if(!au.length&&Math.max(1,Number(b.qty||1))===1)au=[codes[0]];
      if(!au.length)au=['__unassigned'];
      hit.forEach(d=>au.forEach(c=>{(units[c][d]=units[c][d]||[]).push(b);}));
    });
    out[pid]={codes,units,days};
  });
  return out;
}
function _kpiHtml(){
  const today=_today(),active=CAMP_PITCHES.filter(p=>p.status==='active').length;
  const live=b=>['paid','checked_in','pending'].includes(b.status)&&
    (b.is_day_use?b.check_in===today:(b.check_in<=today&&today<b.check_out));
  const arrivals=CA_BOOKINGS.filter(live).length;
  const pending=CA_BOOKINGS.filter(b=>b.status==='pending').length;
  const cells=(CA_AVAIL.pitches||[]).flatMap(p=>(p.days||[]).slice(0,7));
  const booked=cells.filter(d=>d.status==='booked').length;
  const rate=cells.length?Math.round(booked/cells.length*100):0;
  const kpi=(cls,label,val,unit,hint,ico)=>`<div class="ca-kpi ${cls}"><div>
      <div class="ca-kpi__l">${label}</div><div class="ca-kpi__v">${val}${unit?`<small>${unit}</small>`:''}</div>
      <div class="ca-kpi__h">${hint}</div></div><div class="ca-kpi__i">${ico}</div></div>`;
  return `<div class="ca-kpis">
    ${kpi('','在营营位',active,'个','当前营地启用的固定营位',CA_ICON.pitch)}
    ${kpi('cool','今日在营',arrivals,'单','已支付 / 待支付 / 已入住',CA_ICON.check)}
    ${kpi('plain','未来 7 日占用率',rate,'%',`${booked} / ${cells.length} 个营位日`,CA_ICON.rate)}
    ${kpi('warm','待支付',pending,'单','30 分钟后自动释放房态',CA_ICON.clock)}
  </div>`;
}
/* UI15：一个实体单元一行，格子里的「已订」直接带出预订人；点格子打开订单详情。 */
function _caUnitRow(p,code,u,days,today){
  const dayMap=u.units[code]||{},busyDays=Object.keys(dayMap).length;
  const label=code==='__unassigned'?'未分配单元（历史单）':code;
  const cells=days.map(d=>{
    const list=dayMap[d]||[],md=(p.days||[]).find(x=>x.day===d)||{};
    const st=list.length?'bk':md.status==='blocked'?'bl':'av';
    const who=list.length?(list.length===1?String(list[0].guest_name||list[0].guestName||('订单 #'+(list[0].camp_order_id||list[0].id))):list.length+' 笔预订'):'';
    const txt=list.length?'已订':st==='bl'?'封锁':'空闲';
    return `<td><button type="button" class="ca-cell is-unit ${st} ${d===today?'today-col':''} ${st==='bk'&&list.length===1?'ca-drag':''}"
      data-ca-pid="${Number(p.pitchId)}" data-ca-code="${encodeURIComponent(code)}" data-ca-day="${d}"
      title="${esc(label)} · ${d} · ${list.length?esc(who)+' · 点击查看订单详情'+(list.length===1?'，按住拖到同类型营位任意空闲档期可改派（租期平移）':''):' · 按住拖到同类型营位任意空闲档期可改派（租期平移）'}"
      onclick="caUnitCell(${Number(p.pitchId)},'${encodeURIComponent(code)}','${d}')">${txt}<span class="who">${esc(who)}</span></button></td>`;
  }).join('');
  const sub=code==='__unassigned'?'旧单未指定编号 · 点格子看详情':(busyDays?'已订 '+busyDays+' 天':'当前窗口空闲');
  return `<tr class="ca-unitrow"><td class="ca-rowh ca-rowh--u"><span class="ca-rowh__code">${esc(label)}</span><small>${sub}</small></td>${cells}</tr>`;
}
function _chartHtml(){
  const pitches=CA_AVAIL.pitches||[];
  if(!pitches.length)return `<div class="ca-empty"><b>还没有可展示的房态</b>请先在「营位管理」里为当前营地新增营位。</div>`;
  const days=(pitches[0].days||[]).map(d=>d.day);
  const wk=['日','一','二','三','四','五','六'];
  const today=_today();
  const head=days.map(d=>{
    const dt=new Date(d+'T00:00:00');
    return `<th class="${d===today?'today':''}">${d.slice(5).replace('-','/')}<small>周${wk[dt.getDay()]}</small></th>`;
  }).join('');
  const umap=_caUnitsMap();
  const rows=pitches.map(p=>{
    const cells=(p.days||[]).map(dd=>{
      const st=dd.status==='booked'?'bk':dd.status==='blocked'?'bl':'av';
      const label=st==='bk'?'已订':st==='bl'?'封锁':'可订';
      const key=p.pitchId+'|'+dd.day;
      return `<td><button type="button" class="ca-cell ${st} ${dd.day===today?'today-col':''} ${CA_SEL.has(key)?'sel':''}"
        data-key="${key}" title="${esc(p.name)} · ${dd.day} · ${label} · ¥${dd.price}"
        onclick="caCell(${p.pitchId},'${dd.day}','${dd.status}')">¥${dd.price}<span>${label}</span></button></td>`;
    }).join('');
    const pid=Number(p.pitchId),u=umap[pid]||{codes:[],units:{}};
    const extra=Object.keys(u.units.__unassigned||{}).length?['__unassigned']:[];
    const unitRows=CA_EXPAND.has(pid)?[...u.codes,...extra].map(code=>_caUnitRow(p,code,u,days,today)).join(''):'';
    return `<tr class="ca-pitchrow"><td class="ca-rowh">${esc(p.name||'营位')}<small>${esc(p.code||'')} · ${_typeName(p.pitchType)}${Number(p.unitQty||1)>1?(' · '+p.unitQty+' 个'):''}</small>
      <span class="ca-rowh__acts"><button type="button" class="ca-mini" onclick="caTogglePitch(${pid})">${CA_EXPAND.has(pid)?'▴ 收起单元':'▾ 展开单元'}</button>
      <button type="button" class="ca-mini" onclick="caOpenUnits(${p.pitchId},'${days[0]||''}','${days[days.length-1]||''}')">单元占用 / 改派</button></span></td>${cells}</tr>${unitRows}`;
  }).join('');
  return `<div class="ca-legend">
      <span><i class="av"></i>可订</span><span><i class="bk"></i>已订（预订自动占用）</span>
      <span><i class="bl"></i>已封锁 / 维护</span><span><i class="tdy"></i>今日列</span>
      <span><i class="ut"></i>单元子行（点已订格子看订单）</span>
      <span style="margin-left:auto;color:#8a9a90">点营位行格子可封锁 / 解锁 / 临时改价；「已订」格子可拖到同类型营位的任意「空闲」档期改派，租期自动平移（鼠标 / 触摸）</span>
    </div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px">
      <button class="ca-btn ghost sm" type="button" onclick="caShiftDays(-7)">← 前一周</button>
      <input class="ca-input" type="date" id="caStart" value="${CA_START}" onchange="caSetDates()">
      <span style="color:#8a9a90;font-size:12px">至</span>
      <input class="ca-input" type="date" id="caEnd" value="${CA_END}" onchange="caSetDates()">
      <button class="ca-btn ghost sm" type="button" onclick="caShiftDays(7)">后一周 →</button>
      <button class="ca-btn ghost sm" type="button" onclick="caToday()">回到今天</button>
      <button class="ca-btn sm" type="button" onclick="caToggleAllUnits()">${CA_EXPAND.size?'▴ 收起全部单元':'▾ 展开全部单元'}</button>
      <label style="display:flex;align-items:center;gap:6px;font-size:11.5px;color:#4a5b51;cursor:pointer;margin-left:6px">
        <input type="checkbox" id="caMulti" ${CA_MULTI?'checked':''} onchange="caToggleMulti(this.checked)"> 批量选择</label>
    </div>
    <div class="ca-chart-wrap"><table class="ca-chart"><thead><tr><th class="ca-rowh" style="position:sticky;left:0;z-index:4;text-align:left">营位 / 日期</th>${head}</tr></thead>
      <tbody>${rows}</tbody></table></div>
    ${CA_SEL.size?`<div class="ca-batchbar"><span>已选 ${CA_SEL.size} 个营位日</span><span class="sp"></span>
      <button class="ca-btn sm" type="button" onclick="caBatch('blocked')">批量封锁</button>
      <button class="ca-btn ghost sm" type="button" onclick="caBatch('clear')">批量解锁</button>
      <button class="ca-btn ghost sm" type="button" onclick="caClearSel()">清除选择</button></div>`:''}`;
}
async function loadOverview(){
  const pane=$('#campPane');if(!pane)return;
  pane.innerHTML='<div class="ca-card"><div class="ca-card__s">正在读取房态…</div></div>';
  if(!CAMP_PROFILES.length){
    pane.innerHTML=`<div class="ca-empty"><b>先建一个营地</b>营地是整个工作台的入口：建好后才能维护营位、看房态带、接预订。
      <div style="margin-top:14px"><button class="ca-btn" type="button" onclick="campTab('profiles')">去创建营地 →</button></div></div>`;
    return;
  }
  await _refreshChartData();
  const recent=CA_BOOKINGS.slice(0,5).map(b=>`<div style="display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid #f0f4f1;font-size:12px">
    <span><b>#${b.id}</b> ${esc(b.guest_name||'未填姓名')} · ${esc(b.check_in||'')}${b.check_out&&b.check_out!==b.check_in?' → '+esc(b.check_out):''}</span>
    <span><span class="ca-tag ${b.status==='pending'?'amber':b.status==='cancelled'?'grey':''}">${({pending:'待支付',paid:'已支付',checked_in:'已入住',cancelled:'已取消',completed:'已完成'}[b.status]||b.status)}</span> ¥${_money(b.total)}</span></div>`).join('');
  pane.innerHTML=`${_kpiHtml()}
    <div class="ca-card"><div class="ca-card__head"><div><div class="ca-card__t">房态日历 · tape chart</div>
      <div class="ca-card__s">营位为行、日期为列，每个实体单元默认展开为一行：格子里的「已订」会显示预订人，点它直接打开对应订单详情；按住「已订」格子拖到同类型营位的任意「空闲」档期，松手即整单改派到那个单元、租期按位移平移（天数不变，鼠标 / 触摸均可）。手工封锁产生「封锁」，两者都会阻止 C 端下单；营位行价格是当日结算价（含周末价与临时改价）。</div></div></div>
      <div id="caChartBox">${_chartHtml()}</div></div>
    <div class="ca-card"><div class="ca-card__head"><div><div class="ca-card__t">最近预订</div>
      <div class="ca-card__s">当前营地最近 5 条营位预订</div></div>
      <button class="ca-btn ghost sm" type="button" onclick="caReload()">刷新</button></div>
      ${recent||'<div class="ca-card__s" style="padding:16px 0">还没有预订记录。C 端开启营地业态后，用户下单会实时反映到上面的房态带。</div>'}
    </div>`;
}
/* 兼容旧函数名：房态刷新 */
async function loadAvailability(){await loadOverview();}
window.loadAvailability=loadAvailability;

window.caShiftDays=async function(n){CA_START=_addDay(CA_START,n);CA_END=_addDay(CA_END,n);await loadOverview();};
window.caToday=async function(){CA_START=_today();CA_END=_addDay(CA_START,13);await loadOverview();};
window.caSetDates=async function(){
  const s=$('#caStart')?.value,e=$('#caEnd')?.value;
  if(!s||!e||e<s){toast('日期范围不合法');return;}
  CA_START=s;CA_END=e;await loadOverview();
};
window.caToggleMulti=function(on){CA_MULTI=!!on;if(!on)CA_SEL.clear();
  const box=$('#caChartBox');if(box)box.innerHTML=_chartHtml();};
window.caClearSel=function(){CA_SEL.clear();const box=$('#caChartBox');if(box)box.innerHTML=_chartHtml();};
window.caCell=function(pitchId,day,status){
  const key=pitchId+'|'+day;
  if(CA_MULTI){
    if(CA_SEL.has(key))CA_SEL.delete(key);else CA_SEL.add(key);
    const box=$('#caChartBox');if(box)box.innerHTML=_chartHtml();
    return;
  }
  openPitchDay(pitchId,day,status);
};
window.caBatch=async function(act){
  if(!CA_SEL.size){toast('请先选择格子');return;}
  const ok=await showConfirm({title:act==='blocked'?'批量封锁':'批量解锁',
    message:`将对 ${CA_SEL.size} 个「营位 × 日期」执行${act==='blocked'?'封锁':'解锁'}，C 端立即生效。`,danger:act==='blocked'});
  if(!ok)return;
  const items=[...CA_SEL].map(k=>{const [pid,d]=k.split('|');return {pitchId:Number(pid),day:d};});
  let done=0;
  for(let i=0;i<items.length;i+=6){
    await Promise.all(items.slice(i,i+6).map(it=>api(`/api/club/${CLUB}/pitch-status`,{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({campId:CA_CAMP_ID,pitchId:it.pitchId,day:it.day,
        status:act==='blocked'?'blocked':'clear'})}).then(()=>done++).catch(()=>{})));
  }
  CA_SEL.clear();toast(`已更新 ${done} 个格子`);await loadOverview();
};

/* 单格操作弹层（保留原全局名 openPitchDay） */
window.openPitchDay=async function(pitchId,day,status){
  if(status==='booked'){ return _openPitchBooking(pitchId,day); }
  const ov=uxDialog({title:'房态操作',desc:`营位 #${pitchId} · ${day}（当前：${status==='booked'?'已订':status==='blocked'?'已封锁':'可订'}）`,
    body:`<div class="ca"><div class="ca-form">
      <div class="ca-field"><span>操作</span>${uxChoiceHtml({id:'f_act',name:'f_act',value:'blocked',options:[
        {value:'blocked',label:'封锁此日（维护 / 满员）'},
        {value:'available',label:'解锁（恢复可订）'},
        {value:'price',label:'仅临时改价'}]})}</div>
      <label class="ca-field"><span>临时价（元，留空恢复默认）</span><input id="f_price" type="number" min="0" step="0.01" placeholder="覆盖当日价"></label>
      <div class="ca-form__hint">已订格子来自真实预订，不能直接改成可订；如需释放请取消对应订单。临时改价只影响这一天，周末价 / 节假日价规则仍由营位配置决定。</div>
    </div></div>`,
    foot:`<button class="btn ghost" type="button" data-cancel>取消</button><button class="btn" type="button" data-ok>确定</button>`});
  ov.querySelector('[data-cancel]').onclick=()=>ov.uxClose();
  ov.querySelector('[data-ok]').onclick=async()=>{
    const act=ov.querySelector('#f_act').value,price=ov.querySelector('#f_price').value;
    try{
      if(act==='price'){
        if(price===''){toast('请填写临时价，或选择解锁');return;}
        await api(`/api/club/${CLUB}/pitch-status`,{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({campId:CA_CAMP_ID,pitchId,day,status:'available',priceOverride:Number(price)})});
      }else{
        await api(`/api/club/${CLUB}/pitch-status`,{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({campId:CA_CAMP_ID,pitchId,day,status:act==='blocked'?'blocked':'clear'})});
      }
      toast('房态已更新');ov.uxClose();await loadOverview();
    }catch(e){showAlert({title:'操作失败',message:e.message||'请重试'})}
  };
};
/* #800：已订格子点击 → 查看预订详情并可直接走两步履约
   #808 修复「查无此日预订」：不再依赖单独日期边界接口（服务端 check_in<=date<check_out 过滤与房态带口径不一致会漏单），
   改为在已加载的 CA_BOOKINGS（当前营地全量预订）里客户端匹配。 */
function _findPitchBooking(pitchId,day){
  const pid=Number(pitchId),dead=['cancelled','expired'];
  return (CA_BOOKINGS||[]).find(x=>Number(x.pitch_id||x.pitchId)===pid
    && !dead.includes(String(x.status||''))
    && String(x.check_in||'')<=String(day) && String(day)<String(x.check_out||''))||null;
}
async function _openPitchBooking(pitchId,day){
  let b=_findPitchBooking(pitchId,day);
  if(!b){ await _refreshChartData().catch(()=>{}); b=_findPitchBooking(pitchId,day); }
  if(!b){ const ov=uxDialog({title:'房态预订',desc:`营位 #${pitchId} · ${day}`,
      body:`<div class="ca-empty"><b>查无此日预订</b>可能已被取消或数据未同步。</div>`,
      foot:`<button class="btn" type="button" data-ok>知道了</button>`});
    ov.querySelector('[data-ok]').onclick=()=>ov.uxClose(); return; }
  const oid=Number(b.camp_order_id||b.orderId||0);
  if(oid) return caOpenOrderDetail(oid);
  // 无关联订单的历史数据兜底：保留轻量信息窗
  const ov=uxDialog({title:'房态预订详情',desc:`营位 #${pitchId} · ${day}`,
    body:`<div class="ca"><div class="ca-form">
      <div class="ca-bk"><div class="ca-bk__row"><span>预订人</span><b>${esc(b.guest_name||'—')}</b></div>
        <div class="ca-bk__row"><span>联系电话</span><b>${esc(b.guest_phone||'—')}</b></div>
        <div class="ca-bk__row"><span>订单号</span><b>${esc(b.order_no||'—')}</b></div>
        <div class="ca-bk__row"><span>状态</span><b>${esc(CA_ORDER_ST[b.order_status||b.status]||b.order_status||b.status||'')}</b></div>
        <div class="ca-bk__row"><span>合计</span><b>¥${_money(b.total||0)}${Number(b.deposit_amount||b.deposit||0)?'（押金 ¥'+_money(b.deposit_amount||b.deposit||0)+'）':''}</b></div>
        <div class="ca-bk__row"><span>入住 → 离营</span><b>${esc(b.check_in||'')} → ${esc(b.check_out||'')}</b></div></div>
    </div></div>`,
    foot:`<button class="btn ghost" type="button" data-cancel>关闭</button>`});
  ov.querySelector('[data-cancel]').onclick=()=>ov.uxClose();
};

/* UI15：单元子行的展开/收起与「格子 → 订单详情」入口 */
function _caRenderChart(){const box=document.getElementById('caChartBox');if(box)box.innerHTML=_chartHtml();}
window.caTogglePitch=function(pid){
  pid=Number(pid);
  if(CA_EXPAND.has(pid))CA_EXPAND.delete(pid);else CA_EXPAND.add(pid);
  _caRenderChart();
};
window.caToggleAllUnits=function(){
  if(CA_EXPAND.size)CA_EXPAND.clear();
  else (CA_AVAIL.pitches||[]).forEach(p=>CA_EXPAND.add(Number(p.pitchId)));
  _caRenderChart();
};
window.caUnitCell=function(pid,codeEnc,day){
  const code=decodeURIComponent(codeEnc);
  const u=(_caUnitsMap()[Number(pid)]||{units:{}});
  const list=((u.units||{})[code]||{})[day]||[];
  if(!list.length){toast(`${code} · ${day} 无预订；封锁 / 改价请点上方营位行`);return;}
  if(list.length===1)return _caOpenUnitBooking(list[0],code,day);
  const ov=uxDialog({title:'单元当日订单',desc:`${esc(code)} · ${day} · 共 ${list.length} 笔预订`,
    body:`<div class="ca-unit-picks">`+list.map(b=>`<button type="button" class="ca-btn ghost sm"
      onclick="this.closest('.ux-overlay').uxClose();caUnitOpenBooking(${Number(b.id)})">#${Number(b.id)} · ${esc(b.guest_name||'未填姓名')} · ${esc(String(b.check_in||''))}${b.check_out&&b.check_out!==b.check_in?' → '+esc(b.check_out):''} · ¥${_money(b.total||0)}</button>`).join('')+`</div>`,
    foot:`<button class="btn ghost" type="button" data-cancel>关闭</button>`});
  ov.querySelector('[data-cancel]').onclick=()=>ov.uxClose();
};
window.caUnitOpenBooking=function(bid){
  const b=(CA_BOOKINGS||[]).find(x=>Number(x.id)===Number(bid));
  if(!b){toast('订单数据已刷新，请点刷新后重试');return;}
  return _caOpenUnitBooking(b,'','');
};
/* 有 camp_order_id 的走统一订单详情（含费用/履约/核销），老数据走轻量详情。 */
function _caOpenUnitBooking(b,code,day){
  const oid=Number(b.camp_order_id||b.orderId||0);
  if(oid)return caOpenOrderDetail(oid);
  const au=_jarr(b.assigned_units_json||b.assignedUnitsJson).map(String);
  const units=(code&&code!=='__unassigned'?[code]:au).join('、')||'系统未指定';
  const st=String(b.status||'');
  const row=(k,v)=>`<div class="ca-bk__row"><span>${k}</span><b>${v}</b></div>`;
  const ov=uxDialog({title:'单元预订详情',desc:`${esc(units)} · ${esc(day||String(b.check_in||''))}`,
    body:`<div class="ca"><div class="ca-form"><div class="ca-bk">
      ${row('预订编号','#'+Number(b.id||0))}${row('实体单元',esc(units))}
      ${row('预订人',esc(b.guest_name||'—'))}${row('联系电话',esc(b.guest_phone||'—'))}
      ${row('入住 → 离营',esc(b.check_in||'')+(b.check_out&&b.check_out!==b.check_in?' → '+esc(b.check_out):''))}
      ${row('人数 / 晚数',Number(b.qty||1)+' 人 / '+Number(b.nights||1)+' 晚')}
      ${row('状态',esc(CA_ORDER_ST[st]||st||'—'))}
      ${row('合计','¥'+_money(b.total||0)+(Number(b.deposit||0)?'（押金 ¥'+_money(b.deposit)+'）':''))}
    </div></div></div>`,
    foot:`<button class="btn ghost" type="button" data-cancel>关闭</button>`});
  ov.querySelector('[data-cancel]').onclick=()=>ov.uxClose();
};

/* ═══ 改派拖拽：把单元行「已订」格子直接拖到同营位「空闲」格子改换单元 ═══
   鼠标与触摸统一走 Pointer Events：按下后位移超过阈值才算拖拽，不足阈值原样放行点击
   （保留「点已订格子看订单」的原行为）。松手 = 确认弹窗 + PATCH /camp-bookings/{id}/assign
   （与「单元占用 / 改派」弹窗同一个端点，改派保持租期不变、整单换单元）。
   触摸端只给单预订的已订格子关 touch-action，横向滚动仍可从其它任意格子发起。 */
const CA_DRAG_TH=7;
let caDrag=null,caDragSwallow=false;
document.addEventListener('click',e=>{
  if(!caDragSwallow)return;
  caDragSwallow=false;e.preventDefault();e.stopPropagation();
},true);
function _caDragBookingOf(cell){
  const pid=Number(cell.dataset.caPid),code=decodeURIComponent(cell.dataset.caCode||''),day=cell.dataset.caDay||'';
  const u=(_caUnitsMap()[pid]||{units:{}});
  const list=((u.units||{})[code]||{})[day]||[];
  return list.length===1?{b:list[0],pid,code,day}:null;
}
/* 跨预订日改派（2026-12-03）：目标＝同类型营位（同 club/camp 由当前营地数据保证）
   的任意日期空闲单元格。拖起日 → 目标日的位移即整单租期平移量（天数不变），
   目标单元在新租期每一天都必须空闲，否则不高亮（后端也会全段校验拒绝）。 */
function _caPTypeOf(pid){
  const p=(CA_AVAIL.pitches||[]).find(x=>Number(x.pitchId)===Number(pid));
  return String((p&&(p.pitchType||p.pitch_type))||'');
}
function _caPitchName(pid){
  const p=(CA_AVAIL.pitches||[]).find(x=>Number(x.pitchId)===Number(pid));
  return p?(p.name||p.code||('营位 '+pid)):('营位 '+pid);
}
function _caDayShift(d,n){
  const t=new Date(String(d)+'T00:00:00');t.setDate(t.getDate()+Number(n));
  return t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0');
}
function _caDragShift(info,toDay){
  const ci=String(info.b.check_in||''),co=String(info.b.check_out||ci);
  const dayUse=Number(info.b.is_day_use||info.b.isDayUse||0)===1;
  const nights=dayUse?0:Math.max(0,Math.round((new Date(co+'T00:00:00')-new Date(ci+'T00:00:00'))/86400000));
  /* 位移 = 目标日 − 拖起的源格日（不是目标日 − check_in），再把整段租期按该位移平移。 */
  const delta=Math.round((new Date(String(toDay)+'T00:00:00')-new Date(String(info.day)+'T00:00:00'))/86400000);
  const inDate=_caDayShift(ci,delta);
  return {nights,dayUse,inDate,outDate:dayUse?inDate:_caDayShift(inDate,nights)};
}
function _caDragTargets(info){
  const {b,pid,code,day}=info;
  const ptype=_caPTypeOf(pid);
  if(!ptype)return [];
  const umap=_caUnitsMap();
  const out=[];
  document.querySelectorAll('.ca-cell.is-unit.av').forEach(el=>{
    const tp=Number(el.dataset.caPid),tc=decodeURIComponent(el.dataset.caCode||''),td=el.dataset.caDay||'';
    if(!td||_caPTypeOf(tp)!==ptype)return;                       /* 同类型营位 */
    if(tp===pid&&tc===code&&td===day)return;                     /* 源格本身 */
    const sh=_caDragShift(info,td);
    const m=umap[tp]||{units:{},days:[]},days=m.days||[],uu=m.units||{};
    for(let i=0;i<=(sh.dayUse?0:sh.nights-1);i++){
      const d=_caDayShift(sh.inDate,i);
      if(days.indexOf(d)<0)return;                               /* 超出已加载窗口，无法校验 */
      if(((uu[tc]||{})[d]||[]).length)return;                    /* 新租期内目标单元有占用 */
    }
    out.push(el);
  });
  return out;
}
function caDragCleanup(d){
  d=d||caDrag;if(!d)return;
  if(d.cell)d.cell.classList.remove('is-dragging');
  if(d.ghost)d.ghost.remove();
  (d.targets||[]).forEach(t=>t.classList.remove('ca-drop-ok','ca-drop-hover'));
  if(d.hover)d.hover.classList.remove('ca-drop-hover');
}
document.addEventListener('pointerdown',e=>{
  if(e.button!==undefined&&e.button!==0)return;
  const cell=e.target&&e.target.closest?e.target.closest('.ca-cell.is-unit.ca-drag'):null;
  if(!cell||cell.disabled)return;
  const info=_caDragBookingOf(cell);
  if(!info)return;
  caDrag={cell,info,x0:e.clientX,y0:e.clientY,active:false,ghost:null,targets:[],hover:null};
},{passive:true});
document.addEventListener('pointermove',e=>{
  if(!caDrag)return;
  if(!caDrag.active){
    if(Math.hypot(e.clientX-caDrag.x0,e.clientY-caDrag.y0)<CA_DRAG_TH)return;
    caDrag.active=true;caDragSwallow=false;
    const g=document.createElement('div');g.className='ca-drag-ghost';
    g.textContent='改派 · 拖到同类型营位的空闲档期松手';
    document.body.appendChild(g);caDrag.ghost=g;
    caDrag.cell.classList.add('is-dragging');
    caDrag.targets=_caDragTargets(caDrag.info);
    caDrag.targets.forEach(t=>t.classList.add('ca-drop-ok'));
  }
  const g=caDrag.ghost;
  g.style.left=(e.clientX+14)+'px';g.style.top=(e.clientY+16)+'px';
  const el=document.elementFromPoint(e.clientX,e.clientY);
  const t=el&&el.closest?el.closest('.ca-cell.ca-drop-ok'):null;
  if(caDrag.hover&&caDrag.hover!==t)caDrag.hover.classList.remove('ca-drop-hover');
  if(t)t.classList.add('ca-drop-hover');
  caDrag.hover=t;
},{passive:true});
document.addEventListener('pointerup',async e=>{
  if(!caDrag)return;
  const d=caDrag;caDrag=null;
  if(!d.active)return;                        /* 没动够阈值 → 原样走点击 */
  caDragSwallow=true;                         /* 吞掉拖拽后的多余 click，防误关弹层 */
  const t=d.hover;
  caDragCleanup(d);
  if(!t){toast('松手处不是同类型营位的空闲档期，改派未生效');return;}
  const toCode=decodeURIComponent(t.dataset.caCode||'');
  const toPid=Number(t.dataset.caPid);
  const {b,pid,code}=d.info;
  const qty=Math.max(1,Number(b.qty||1));
  if(qty>1){
    toast('该预订占 '+qty+' 个单元，请在弹窗里一次改齐');
    caOpenUnits(pid,String(b.check_in||''),String(b.check_out||b.check_in||''));
    return;
  }
  const sh=_caDragShift(d.info,t.dataset.caDay);
  const stay=String(b.check_in||'')+(b.check_out&&b.check_out!==b.check_in?' → '+String(b.check_out):'');
  const stayTo=sh.inDate+(sh.outDate!==sh.inDate?' → '+sh.outDate:'');
  const samePlace=toPid===pid&&toCode===code;
  const dest=(samePlace?'原单元 '+code:_caPitchName(toPid)+' · '+toCode);
  const ok=await showConfirm({title:'确认改派',message:`把 ${stay} ${b.guest_name?('「'+b.guest_name+'」的'):''}预订 #${Number(b.id)} 从 ${_caPitchName(pid)} · ${code} 改派到 ${dest}？整单换单元、租期平移到 ${stayTo}（天数不变）；若新档期有占用会被拒绝。`});
  if(!ok)return;
  try{
    await api(`/api/club/${CLUB}/camp-bookings/${Number(b.id)}/assign`,
      {method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        units:[toCode],pitchId:toPid,checkIn:sh.inDate,checkOut:sh.outDate})});
    toast('已改派到 '+dest+'（'+stayTo+'）');
    if(typeof loadOverview==='function')await loadOverview();
  }catch(err){showAlert({title:'改派失败',message:err.message||''});}
},{passive:true});
document.addEventListener('pointercancel',()=>{if(caDrag){caDragCleanup(caDrag);caDrag=null;}},{passive:true});

/* ===================== 通用：卡片列表 + 搜索 + 空态 + 弹层表单 ===================== */
function _listCard({title,desc,newFn,newLabel,rowsFn,emptyTitle,emptySub}){
  CA_ROWS_FN=rowsFn;
  return `<div class="ca-card">
    <div class="ca-card__head"><div><div class="ca-card__t">${title}</div><div class="ca-card__s">${desc}</div></div>
      <div class="ca-tools"><div class="ca-search"><input class="ca-input" type="search" placeholder="搜索名称 / 编码" oninput="caSearch(this.value)"></div>
        ${newFn?`<button class="ca-btn" type="button" onclick="${newFn}">＋ ${newLabel||'新建'}</button>`:''}</div></div>
    <div class="ca-list" id="caList">${rowsFn()||`<div class="ca-empty"><b>${emptyTitle||'还没有内容'}</b>${emptySub||''}</div>`}</div>
  </div>`;
}
window.caSearch=function(v){CA_SEARCH=String(v||'').trim().toLowerCase();const b=$('#caList');if(b&&CA_ROWS_FN)b.innerHTML=CA_ROWS_FN()||'<div class="ca-empty"><b>没有匹配项</b>换个关键词试试</div>';};
function _match(txt){return !CA_SEARCH||String(txt||'').toLowerCase().includes(CA_SEARCH);}
function _item(name,tags,meta,editFn,delFn){
  return `<div class="ca-item"><div class="ca-item__top"><div class="ca-item__n">${esc(name)}</div></div>
    <div class="ca-item__tags">${tags}</div><div class="ca-item__meta">${meta}</div>
    <div class="ca-item__foot"><button class="ca-btn ghost sm" type="button" onclick="${editFn}">编辑</button>
      <button class="ca-btn ghost sm" type="button" onclick="${delFn}">删除</button></div></div>`;
}
function _openForm(title,desc,fields,saveFn,okLabel){
  const html=fields.map(f=>{
    const val=f.value==null?'':String(f.value);
    if(f.type==='html'){return '<div class="ca-field full">'+f.html+'</div>';}
    let ctrl;
    if(f.type==='textarea')ctrl=`<textarea id="f_${f.name}" rows="${f.rows||3}" placeholder="${esc(f.placeholder||'')}">${esc(val)}</textarea>`;
    else if(f.type==='select')ctrl=uxChoiceHtml({id:'f_'+f.name,name:f.name,value:val,options:f.options||[],onchange:f.onchange||''});
    else ctrl=`<input id="f_${f.name}" type="${f.type||'text'}" value="${esc(val)}" placeholder="${esc(f.placeholder||'')}" ${f.min!=null?`min="${f.min}"`:''} ${f.step!=null?`step="${f.step}"`:''}>`;
    /* #830：选择类字段改直接点选。点选控件里第一个可聚焦元素是按钮，
       用 <label> 包会被 label 的激活行为误触发（点标题文字 = 直接选了第一项），
       所以这类字段的标题容器改成 div。 */
    const tag=(f.type==='select')?'div':'label';
    return `<${tag} class="ca-field ${f.full?'full':''}"><span>${esc(f.label)}</span>${ctrl}</${tag}>`;
  }).join('');
  const ov=uxDialog({title,desc,wide:true,
    body:`<div class="ca"><div class="ca-form">${html}</div></div>`,
    foot:`<button class="btn ghost" type="button" data-cancel>取消</button><button class="btn" type="button" id="campFormOk" data-ok>${okLabel||'保存'}</button>`,
    onClose:()=>{CA_OV=null;}});
  CA_OV=ov;
  ov.querySelector('[data-cancel]').onclick=()=>ov.uxClose();
  ov.querySelector('[data-ok]').onclick=()=>saveFn(ov);
  return ov;
}
function _fv(ov,n){const e=ov.querySelector('#f_'+n);return e?String(e.value).trim():'';}
function _fn(ov,n){const v=_fv(ov,n);return v===''?null:Number(v);}
function _lines(ov,n){return _fv(ov,n).split('\n').map(t=>t.trim()).filter(Boolean).slice(0,20);}
function _campField(label='所属营地'){return {name:'campId',label,type:'select',value:CA_CAMP_ID,options:CAMP_PROFILES.map(c=>({value:c.id,label:c.name}))};}
/* v4.1 #810 产品级权益开关：三类商品共用一套（参与优惠活动=福利券可用 / 会员等级折扣 / 积分抵扣），默认全开 */
function _fl(v){return (Number(v)===0)?'0':'1';}
function _benefitFields(x){
  return [
    {name:'promoEnabled',label:'参与优惠活动（用户福利券可用）',type:'select',value:_fl(x.promo_enabled),
      options:[{value:'1',label:'参与'},{value:'0',label:'不参与'}]},
    {name:'memberEnabled',label:'享会员等级折扣',type:'select',value:_fl(x.member_discount_enabled),
      options:[{value:'1',label:'享受'},{value:'0',label:'不享受'}]},
    {name:'pointsEnabled',label:'可用积分抵扣',type:'select',value:_fl(x.points_enabled),
      options:[{value:'1',label:'可用'},{value:'0',label:'不可用'}]}
  ];
}
function _benefitBuild(ov){
  return {promoEnabled:_fv(ov,'promoEnabled')==='0'?0:1,
    memberDiscountEnabled:_fv(ov,'memberEnabled')==='0'?0:1,
    pointsEnabled:_fv(ov,'pointsEnabled')==='0'?0:1};
}
/* v3：C 端高标准详情页所需字段，三类商品共用一套录入口径（后台列表返回 snake_case + json 字符串） */
function _detailFields(x){
  const arr=v=>Array.isArray(v)?v:_j(v,[]);
  return [
    {name:'coverUrl',label:'封面图 URL（留空显示营地山景兜底）',value:x.cover_url||'',full:true},
    {name:'gallery',label:'图集 URL（每行一张，详情页可左右滑）',type:'textarea',rows:2,
     value:arr(x.gallery_json).join('\n'),full:true},
    {name:'subtitle',label:'副标题 / 一句话卖点',value:x.subtitle||''},
    {name:'originalPrice',label:'划线原价（元，0=不显示）',type:'number',min:0,step:0.01,value:x.original_price||0},
    {name:'unitLabel',label:'计价单位文案',value:x.unit_label||'',placeholder:'/晚 · /天 · /件'},
    {name:'specs',label:'规格参数（每行 标签=值）',type:'textarea',rows:3,
     value:arr(x.specs_json).map(v=>(v&&typeof v==='object')?((v.label||'')+'='+(v.value||'')):String(v)).join('\n'),full:true},
    {name:'facilities',label:'设施与服务（每行一项）',type:'textarea',rows:2,
     value:arr(x.facilities_json).map(v=>(v&&typeof v==='object')?(v.name||v.title||''):String(v)).join('\n'),full:true},
    {name:'policies',label:'预订须知（每行 标题|说明）',type:'textarea',rows:3,
     value:arr(x.policies_json).map(v=>(v&&typeof v==='object')?((v.title||'')+'|'+(v.text||'')):String(v)).join('\n'),full:true},
    {name:'description',label:'简介 / 列表副文案',type:'textarea',rows:2,value:x.description||'',full:true},
    {name:'detailText',label:'商品图文详情（可分段，每行一段）',type:'textarea',rows:4,value:x.detail_text||'',full:true}
  ];
}
function _detailPayload(ov){
  const specs=_lines(ov,'specs').map(t=>{const i=t.indexOf('=');return i>0?{label:t.slice(0,i).trim(),value:t.slice(i+1).trim()}:{label:'规格',value:t};});
  const pol=_lines(ov,'policies').map(t=>{const i=t.indexOf('|');return i>0?{title:t.slice(0,i).trim(),text:t.slice(i+1).trim()}:{title:t,text:''};});
  return {coverUrl:_fv(ov,'coverUrl'),gallery:_lines(ov,'gallery'),specs:specs,
    facilities:_lines(ov,'facilities'),policies:pol,subtitle:_fv(ov,'subtitle'),
    description:_fv(ov,'description'),detailText:_fv(ov,'detailText'),
    originalPrice:Number(_fv(ov,'originalPrice')||0),unitLabel:_fv(ov,'unitLabel')};
}

/* ===================== 营地 v4.2 #813：素材工作台（本地上传 ≤5 + 手动裁剪 / 自动适配 + AI 图文详情）
   四类对象（营地档案 / 营位 / 装备租赁 / 小站商品）完全共用；新建态不再是一句锁定提示，
   而是可见可操作的完整表单：先选图裁剪、写说明，保存所有后照片自动上传。
   =============================================================================== */
let CAMP_MWB_QUEUE=[];                       // 新建态待上传：[{qid,file,url,params}]
let CAMP_MWB_SEQ=1;
let CAMP_MWB_DRAFT={detailHtml:'',dirty:false};  // 重绘时保留编辑框内容，保存成功后清空
let CAMP_MWB_STRUCTURED=false;                // true=当前详情是 AI 结构化版式（用户一动编辑框就回落 manual）
let CAMP_MWB_LAST_MEDIA=[];                   // 当前对象已上传照片，供编辑框插图
let CAMP_MWB_AI_ACCESS=null;                  // dashboard.aiAccess 缓存，null=未取
let CAMP_MWB_MODE='ai';                       // 图文详情模式：ai=上传资料自动排版 / manual=纯手动编辑框
function _campMediaSectionHtml(kind,id){
  CAMP_MWB_DRAFT={detailHtml:'',dirty:false}; CAMP_MWB_QUEUE=[]; CAMP_MWB_LAST_MEDIA=[];
  CAMP_MWB_STRUCTURED=false;
  return `<div class="ca-mwb" id="caMwb" data-kind="${kind}" data-id="${id}"></div>`;
}
function _caRtEsc(v){return String(v==null?'':v).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));}
function _mwbCaptureDraft(){
  const c=document.getElementById('caRtCanvas');
  if(c){CAMP_MWB_DRAFT.detailHtml=c.innerHTML;CAMP_MWB_DRAFT.dirty=true;}
}
function _mwbRestoreDraft(html){
  const c=document.getElementById('caRtCanvas');
  if(c){c.innerHTML=(CAMP_MWB_DRAFT.dirty?CAMP_MWB_DRAFT.detailHtml:html)||'';caRtCount();}
}
function _campDetailPath(kind){
  const map={profile:'/camps',pitch:'/pitches',rental:'/rental-items',store:'/store-products'};
  const base=map[kind]||'';
  return base+(kind==='profile'?'':('?camp_id='+encodeURIComponent(CA_CAMP_ID||0)));
}
function _campSectionsToHtml(d){
  if(!d||typeof d!=='object')return '';
  if(d.detailHtml)return String(d.detailHtml);
  let h=d.subtitle?`<h2>${_caRtEsc(d.subtitle)}</h2>`:'';
  if(d.description)h+=`<p>${_caRtEsc(d.description)}</p>`;
  (d.sections||[]).forEach(s=>{
    if(s&&s.headline)h+=`<h3>${_caRtEsc(s.headline)}</h3>`;
    if(s&&s.body)h+=`<p>${_caRtEsc(s.body)}</p>`;
  });
  (d.media||[]).slice(0,3).forEach(m=>{if(m&&m.url)h+=`<img src="${_caRtEsc(m.url)}" alt="营地实景">`;});
  return h;
}
async function _campFetchDetailHtml(kind,id){
  if(!id)return '';
  try{
    const list=await api(`/api/club/${CLUB}${_campDetailPath(kind)}`,{cache:'no-store'});
    const arr=Array.isArray(list)?list:((list&&list.items)||[]);
    const obj=arr.find(x=>x&&String(x.id)===String(id))||{};
    return _campSectionsToHtml(obj.aiDetail||{});
  }catch(e){return '';}
}
function _mwbQueueHtml(){
  if(!CAMP_MWB_QUEUE.length)return '';
  return CAMP_MWB_QUEUE.map(q=>`<div class="ca-mwb__qitem"><img src="${esc(q.url)}" alt="">
    <button type="button" title="移除" onclick="caMwbRemoveQueued(${q.qid})">×</button></div>`).join('');
}
function _mwbFormData(kind,id,ratio,file,params){
  const fd=new FormData();
  fd.append('target_kind',kind); fd.append('target_id',id);
  fd.append('ratio',(params&&params.ratio)||ratio||'4:3');
  if(params&&params.autoFit)fd.append('auto_fit','1');
  else{
    fd.append('crop',JSON.stringify((params&&params.crop)||[]));
    fd.append('focal_x',String(params&&params.focalX!=null?params.focalX:.5));
    fd.append('focal_y',String(params&&params.focalY!=null?params.focalY:.5));
  }
  fd.append('file',file);
  return fd;
}
async function _mwbPost(kind,id,item){
  const r=await fetch(`/api/club/${CLUB}/camp-media`,{method:'POST',body:_mwbFormData(kind,id,item.ratio,item.file,item.params)});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(j.detail||'上传失败');
  return j;
}
/* 新建态队列刷入：全部成功返回 true；有失败把失败项及其后未尝试项放回队列并返回 false。
   返回 false 时调用方必须保持编辑弹窗打开 —— 否则「可点保存重试」无从点起（2026-11-16）。 */
async function _campFlushQueue(kind,id){
  if(!id||!CAMP_MWB_QUEUE.length)return true;
  const q=CAMP_MWB_QUEUE.slice(); CAMP_MWB_QUEUE=[];
  let done=0,err='';
  for(const it of q){
    try{await _mwbPost(kind,id,it);done++;}
    catch(e){err=e.message||'上传失败';break;}
  }
  /* 2026-11-16 丢图修复：失败那张及其后未尝试的全部项原样放回队列，blob 不 revoke ——
     否则图片只在内存里存在过一次，用户重试保存也无图可传，只能重新选图。 */
  CAMP_MWB_QUEUE=q.slice(done);
  q.slice(0,done).forEach(it=>{try{URL.revokeObjectURL(it.url);}catch(e){}});
  await _campRenderMwb(kind,id);
  if(done)toast(`已自动上传 ${done} 张照片`);
  if(err)showAlert({title:'部分照片上传失败',message:err+'（失败照片已保留，可点保存重试）'});
  return !err;
}
window.caMwbRemoveQueued=function(qid){
  const it=CAMP_MWB_QUEUE.find(x=>x.qid===qid);
  if(it){try{URL.revokeObjectURL(it.url);}catch(e){}}
  CAMP_MWB_QUEUE=CAMP_MWB_QUEUE.filter(x=>x.qid!==qid);
  const q=document.getElementById('caMwbQueue');if(q)q.innerHTML=_mwbQueueHtml();
};
async function _campRenderMwb(kind,id){
  const box=document.getElementById('caMwb'); if(!box)return;
  _mwbCaptureDraft();
  if(CAMP_MWB_AI_ACCESS===null){
    try{const dash=await api(`/api/club/${CLUB}/dashboard`,{cache:'no-store'});CAMP_MWB_AI_ACCESS=dash&&dash.aiAccess!==false;}
    catch(e){CAMP_MWB_AI_ACCESS=true;}
  }
  box.setAttribute('data-kind',kind); box.setAttribute('data-id',id||0);
  const pending=!id;
  let res={max:5,ratios:['4:3','1:1','16:9'],items:[]};
  if(!pending){
    try{ res=await api(`/api/club/${CLUB}/camp-media-list?target_kind=${encodeURIComponent(kind)}&target_id=${id}`,{cache:'no-store'})||res; }catch(e){}
  }
  const arr=res.items||[];
  CAMP_MWB_LAST_MEDIA=arr;
  const savedHtml=await _campFetchDetailHtml(kind,id);
  const mediaOpts=arr.map(a=>`<option value="${esc(a.publicUrl||a.preview||'')}">${esc(String(a.url||'').split('/').pop()||('图片 '+a.id))}</option>`).join('');
  const items=arr.map((a,idx)=>`<div class="ca-mwb__img ${a.isCover?'on':''}">
      <img src="${esc(a.preview)}" alt="">
      <div class="ca-mwb__crop"><button type="button" class="ca-btn ghost xs" onclick="caMwbCrop(${a.id})">裁剪</button></div>
      <div class="ca-mwb__ov">${a.isCover?'<span class="ca-tag">封面</span>':`<button type="button" class="ca-btn ghost xs" onclick="caMwbCover(${a.id})">设封面</button>`}
      <button type="button" class="ca-btn ghost xs" onclick="caMwbDel(${a.id})">删除</button></div>
      <div class="ca-mwb__ord"><button type="button" class="ca-btn ghost xs" title="前移" ${idx===0?'disabled':''} onclick="caMwbMove(${a.id},'left')">←</button>
      <button type="button" class="ca-btn ghost xs" title="后移" ${idx===arr.length-1?'disabled':''} onclick="caMwbMove(${a.id},'right')">→</button></div></div>`).join('');
  const full=(arr.length+CAMP_MWB_QUEUE.length)>=res.max;
  box.setAttribute('data-max',res.max||5);
  /* #831：上传区改成「虚线大框 + ＋ 上传图片 + 建议尺寸」的网格卡（对齐平台商品编辑器）；
     比例与版式模板改直接点选（#830），不再用原生下拉。 */
  const ratioChips=uxChoiceHtml({id:'caMwbRatio',name:'caMwbRatio',value:'4:3',
    options:[{value:'4:3',label:'4:3'},{value:'1:1',label:'1:1'},{value:'16:9',label:'16:9'}],row:true});
  box.innerHTML=`${pending?`<div class="ca-mwb__pending">新建对象也能直接选照片、手动裁剪并填写详情说明：点底部「保存所有」后，照片会自动上传、可用 AI 一键生成图文详情，无需二次打开。</div>`:''}
    <div class="ca-mwb__bar">
      <label class="ca-mwb__drop${full?' is-full':''}" title="点击选择本地图片，可一次多选">
        ${full?'<span class="ca-mwb__dropplus" aria-hidden="true">✓</span><span class="ca-mwb__droptitle">已达上限</span>'
              :'<input type="file" id="caMwbFile" accept="image/*" multiple><span class="ca-mwb__dropplus" aria-hidden="true">＋</span><span class="ca-mwb__droptitle">上传图片</span>'}
      </label>
      <div class="ca-mwb__barinfo">
        <div class="ca-mwb__ratiowrap"><span class="ca-mwb__ratiolabel">裁剪比例</span>${ratioChips}</div>
        <div class="ca-mwb__acts">
          <button type="button" class="ca-btn sm" onclick="caMwbUpload()" ${full?'disabled':''}>上传并手动裁剪</button>
          <button type="button" class="ca-btn ghost sm" onclick="caMwbUploadAuto()" ${full?'disabled':''}>快速上传（自动适配）</button>
          <span class="ca-mwb__cnt">${arr.length+CAMP_MWB_QUEUE.length}/${res.max}</span>
        </div>
        <span class="ca-mwb__tip">ⓘ 建议尺寸：4:3 横幅（封面用 1:1），最多 ${res.max} 张，可一次多选；上传后可逐张手动裁剪，或一键自动适配避开大片天空。首张默认封面，← → 可调顺序。</span>
      </div>
    </div>
    <div class="ca-mwb__tools">${pending?'':`<button type="button" class="ca-btn ghost sm" onclick="caMwbAutoAll()">一键自动适配全部照片</button>`}
      <span class="ca-mwb__tip">焦点会同步到 C 端头图 / 卡片 / 详情页，避免天空占满画面</span></div>
    <div class="ca-mwb__queue" id="caMwbQueue">${_mwbQueueHtml()}</div>
    <div class="ca-mwb__grid">${items||'<div class="ca-mwb__empty">还没有照片。上传后可逐张点「裁剪」调整取景，或用「一键自动适配」交给系统识别主体。</div>'}</div>
    <div class="ca-rt">
      <div class="ca-rt__head"><div>
        <div class="ca-rt__title">图文详情</div>
        <div class="ca-rt__sub">${CAMP_MWB_AI_ACCESS?'AI 订阅：上传资料自动排版，也可手动编辑':''} · 编辑内容随底部「保存所有」一起提交，无需单独保存</div></div></div>
      ${CAMP_MWB_AI_ACCESS?`<div class="ca-rt__tabs">
        <button type="button" class="ca-rt__tab ${CAMP_MWB_MODE==='ai'?'on':''}" onclick="caRtMode('ai')">✦ AI 智能排版</button>
        <button type="button" class="ca-rt__tab ${CAMP_MWB_MODE==='manual'?'on':''}" onclick="caRtMode('manual')">✎ 手动编辑</button>
      </div>
      <div class="ca-rt__aimode" id="caRtAiMode" style="display:${CAMP_MWB_MODE==='ai'?'block':'none'}">
        <div class="ca-rt__aihint">上传资料后点「一键 AI 排版」——照片用上方「营地照片」区已上传的（被引用的会自动作为素材），再补充文字要点或 Word/PDF 资料文件，AI 自动排版成图文介绍。生成结果写入下方编辑框，可继续修改。</div>
        <div class="ca-rt__aiform">
          <label class="ca-rt__ailbl">文字要点 / 介绍素材</label>
          <textarea id="caRtBrief" class="ca-rt__brief" rows="4" placeholder="例：湖畔营地，可划皮划艇、漫步芦苇花谷；含床型、可住人数、配套设施、到达方式与退改规则…"></textarea>
          <label class="ca-rt__ailbl">补充资料文件（可选 · Word / PDF / TXT / 图片 · 合计 ≤20MB）</label>
          <input type="file" id="caRtDocs" class="ca-rt__docs" multiple accept=".doc,.docx,.pdf,.txt,.md,.png,.jpg,.jpeg,.webp,.gif">
          <div class="ca-rt__air">
            <span class="ca-rt__airef">已上传照片 ${arr.length} 张将作为素材自动引用 · 版式
              <select class="ca-rt__sel" id="caRtTpl"><option value="classic">经典图文</option><option value="story">营地叙事长图</option><option value="guide">场地导览长图</option><option value="magazine">杂志大图</option><option value="spec">参数优先</option></select></span>
            <button type="button" class="ca-rt__ai" id="caRtAiBtn" onclick="caRtAiGenerate()">✦ 一键 AI 排版</button>
          </div>
          <div class="ca-rt__aiprogress" id="caRtAiProgress" style="display:none" role="status" aria-live="polite"></div>
        </div>
      </div>`:''}
      <div class="ca-rt__notice${CAMP_MWB_AI_ACCESS?' is-ai':''}">${CAMP_MWB_AI_ACCESS
        ? '两种方式共用同一个图文详情编辑框：AI 排版生成后仍可手动修改；切换模式不会丢失已编辑内容。'
        : '当前是普通订阅：只有一个图文编辑框——直接上传一张长图，或在框内自行排版文字与图片，不消耗 Credits。'}</div>
      <div class="ca-rt__toolbar">
        <div class="ca-rt__row">
          <button type="button" class="ca-rt__btn" title="撤销" onclick="caRtCmd('undo')">↶</button>
          <button type="button" class="ca-rt__btn" title="重做" onclick="caRtCmd('redo')">↷</button>
          <select class="ca-rt__sel" title="段落" onchange="caRtBlock(this.value)"><option value="">段落</option><option value="h2">标题 1</option><option value="h3">标题 2</option><option value="h4">标题 3</option><option value="blockquote">引用</option></select>
          <select class="ca-rt__sel" title="字号" onchange="caRtFont(this.value)"><option value="">字号</option><option value="2">14</option><option value="3">16</option><option value="4">18</option><option value="5">24</option><option value="6">32</option><option value="7">40</option></select>
          <span class="ca-rt__sep"></span>
          <button type="button" class="ca-rt__btn is-b" title="加粗" onclick="caRtCmd('bold')">B</button>
          <button type="button" class="ca-rt__btn is-i" title="斜体" onclick="caRtCmd('italic')">I</button>
          <button type="button" class="ca-rt__btn is-u" title="下划线" onclick="caRtCmd('underline')">U</button>
          <button type="button" class="ca-rt__btn is-s" title="删除线" onclick="caRtCmd('strikeThrough')">S</button>
          <label class="ca-rt__color" title="字体颜色">A<input type="color" value="#17694A" oninput="caRtColor(this.value)"></label>
        </div>
        <div class="ca-rt__row">
          <button type="button" class="ca-rt__btn" title="左对齐" onclick="caRtCmd('justifyLeft')">左</button>
          <button type="button" class="ca-rt__btn" title="居中" onclick="caRtCmd('justifyCenter')">中</button>
          <button type="button" class="ca-rt__btn" title="右对齐" onclick="caRtCmd('justifyRight')">右</button>
          <button type="button" class="ca-rt__btn" title="两端对齐" onclick="caRtCmd('justifyFull')">两端</button>
          <span class="ca-rt__sep"></span>
          <button type="button" class="ca-rt__btn" title="无序列表" onclick="caRtCmd('insertUnorderedList')">• 列表</button>
          <button type="button" class="ca-rt__btn" title="有序列表" onclick="caRtCmd('insertOrderedList')">1. 列表</button>
          <button type="button" class="ca-rt__btn" title="减少缩进" onclick="caRtCmd('outdent')">←</button>
          <button type="button" class="ca-rt__btn" title="增加缩进" onclick="caRtCmd('indent')">→</button>
          <span class="ca-rt__sep"></span>
          <select class="ca-rt__sel" id="caRtMediaPick" title="从已上传照片中选择，选中即插入"${mediaOpts?'':' disabled'} onchange="caRtInsertPicked()">${mediaOpts||'<option value="">暂无已上传照片</option>'}</select>
          <input type="file" id="caRtFile" accept="image/png,image/jpeg,image/webp,image/gif" style="display:none" onchange="caRtUploadImage(this)">
          <button type="button" class="ca-rt__btn" title="上传本地新图片插入详情" onclick="caRtInsertImage()">▣ 上传图片</button>
          <button type="button" class="ca-rt__btn" onclick="caRtInsertVideo()">▷ 视频</button>
          <select class="ca-rt__sel" title="自定义标题" onchange="caRtBlock(this.value)"><option value="">自定义标题</option><option value="h2">正文主标题</option><option value="h3">重点提示</option><option value="blockquote">引用说明</option></select>
        </div>
      </div>
      <div class="ca-rt__canvas" id="caRtCanvas" contenteditable="true" role="textbox" aria-multiline="true" oninput="caRtEdited()"></div>
      <div class="ca-rt__foot"><span id="caRtStatus">已输入 0 字 · 0 张图片 · 0 个视频</span><span>支持粘贴文字；图片可上传本地新图，或从已上传照片下拉选择，保存后顾客端可见</span></div>
    </div>`;
  _mwbRestoreDraft(savedHtml);
}
async function _mwbStage(kind,id,ratio,file,params,url){
  if(id){
    try{ await _mwbPost(kind,id,{ratio,file,params}); return 'ok'; }
    catch(e){ showAlert({title:'上传失败',message:e.message||'请重试'}); return 'err'; }
  }
  CAMP_MWB_QUEUE.push({qid:CAMP_MWB_SEQ++,file,url,ratio,params});
  return 'queued';
}
async function _mwbPick(autoMode){
  const box=document.getElementById('caMwb'); if(!box)return;
  const kind=box.getAttribute('data-kind'), id=Number(box.getAttribute('data-id'))||0;
  const f=document.getElementById('caMwbFile'); if(!f||!f.files||!f.files.length){toast('请先选择本地图片（可多选）');return;}
  const ratio=document.getElementById('caMwbRatio')?document.getElementById('caMwbRatio').value:'4:3';
  const max=Number(box.getAttribute('data-max'))||5;
  let cur=CAMP_MWB_QUEUE.length;
  if(id){ try{const l=await api(`/api/club/${CLUB}/camp-media-list?target_kind=${encodeURIComponent(kind)}&target_id=${id}`,{cache:'no-store'});cur+=(l.items||[]).length;}catch(e){} }
  const room=Math.max(0,max-cur), files=[...f.files];
  if(!room){toast('已达照片上限，请先删除再上传');return;}
  const will=files.slice(0,room), drop=files.length-will.length;
  if(!autoMode&&typeof window.campCropOpen!=='function'){toast('裁剪组件未加载，请刷新页面后重试');return;}
  let done=0,queued=0;
  for(const file of will){
    const blobUrl=URL.createObjectURL(file);
    let params={ratio,autoFit:true};
    if(!autoMode){
      params=await window.campCropOpen({src:blobUrl,ratio,title:'裁剪照片 · '+file.name});
      if(!params){try{URL.revokeObjectURL(blobUrl);}catch(e){}continue;}
    }
    const st=await _mwbStage(kind,id,ratio,file,params,blobUrl);
    if(st==='ok')done++; else if(st==='queued')queued++; else break;
  }
  f.value='';
  await _campRenderMwb(kind,id);
  if(done)toast(done>1?`已上传 ${done} 张`:'已上传');
  if(queued)toast(`已选 ${queued} 张照片，保存所有后自动上传`);
  if(drop)toast(`${drop} 张超出上限未上传（每对象最多 ${max} 张）`);
}
window.caMwbUpload=function(){return _mwbPick(false);};
window.caMwbUploadAuto=function(){return _mwbPick(true);};
window.caMwbCrop=async function(assetId){
  const box=document.getElementById('caMwb'); if(!box)return;
  const kind=box.getAttribute('data-kind'), id=Number(box.getAttribute('data-id'))||0;
  if(!id||typeof window.campCropOpen!=='function'){toast('请先保存所有');return;}
  let a=null;
  try{const l=await api(`/api/club/${CLUB}/camp-media-list?target_kind=${encodeURIComponent(kind)}&target_id=${id}`,{cache:'no-store'});a=(l.items||[]).find(x=>String(x.id)===String(assetId));}catch(e){}
  if(!a){toast('素材不存在');return;}
  const params=await window.campCropOpen({src:a.srcPreview,ratio:a.ratio||'4:3',title:'重新裁剪照片'});
  if(!params)return;
  try{
    const r=await fetch(`/api/club/${CLUB}/camp-media/${assetId}/crop`,{method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({ratio:params.ratio,crop:params.crop,focalX:params.focalX,focalY:params.focalY})});
    const j=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(j.detail||'裁剪失败');
    await _campRenderMwb(kind,id); toast('裁剪已保存，C 端将按新取景与焦点显示');
  }catch(e){showAlert({title:'裁剪失败',message:e.message||'请重试'});}
};
window.caMwbAutoAll=async function(){
  const box=document.getElementById('caMwb'); if(!box)return;
  const kind=box.getAttribute('data-kind'), id=Number(box.getAttribute('data-id'))||0;
  if(!id){toast('请先保存所有');return;}
  let arr=[];
  try{const l=await api(`/api/club/${CLUB}/camp-media-list?target_kind=${encodeURIComponent(kind)}&target_id=${id}`,{cache:'no-store'});arr=l.items||[];}catch(e){}
  if(!arr.length){toast('还没有照片');return;}
  let done=0;
  for(const a of arr){
    try{
      const r=await fetch(`/api/club/${CLUB}/camp-media/${a.id}/crop`,{method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ratio:a.ratio||'4:3',autoFit:true})});
      if(r.ok)done++;
    }catch(e){}
  }
  await _campRenderMwb(kind,id);
  toast(`已自动适配 ${done} 张照片`);
};
window.caMwbMove=async function(assetId,dir){
  const box=document.getElementById('caMwb'); const kind=box.getAttribute('data-kind'), id=Number(box.getAttribute('data-id'));
  try{
    await api(`/api/club/${CLUB}/camp-media/${assetId}/move`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({dir})});
    await _campRenderMwb(kind,id); toast('顺序已调整');
  }catch(e){showAlert({title:'调整失败',message:e.message||''});}
};
window.caMwbDel=async function(assetId){
  try{ await api(`/api/club/${CLUB}/camp-media/${assetId}`,{method:'DELETE'}); const box=document.getElementById('caMwb'); await _campRenderMwb(box.getAttribute('data-kind'),Number(box.getAttribute('data-id'))); toast('已删除'); }
  catch(e){showAlert({title:'删除失败',message:e.message||''});}
};
window.caMwbCover=async function(assetId){
  const box=document.getElementById('caMwb'); const kind=box.getAttribute('data-kind'), id=Number(box.getAttribute('data-id'));
  try{ await api(`/api/club/${CLUB}/camp-media/${assetId}/cover`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({targetKind:kind,targetId:id})}); await _campRenderMwb(kind,id); toast('已设为封面'); }
  catch(e){showAlert({title:'操作失败',message:e.message||''});}
};
function caRtCmd(cmd,val){
  const c=document.getElementById('caRtCanvas');if(!c)return;
  c.focus();document.execCommand(cmd,false,val||null);caRtCount();
}
function caRtBlock(v){if(v)caRtCmd('formatBlock',v);}
function caRtFont(v){if(v)caRtCmd('fontSize',v);}
function caRtColor(v){caRtCmd('foreColor',v);}
let CAMP_RT_LAST_RANGE=null;
function _caRtRememberRange(){
  const c=document.getElementById('caRtCanvas'),sel=window.getSelection();
  if(c&&sel&&sel.rangeCount&&c.contains(sel.anchorNode))CAMP_RT_LAST_RANGE=sel.getRangeAt(0);
}
function caRtInsertFigure(u){
  const c=document.getElementById('caRtCanvas');if(!c)return;
  if(!u){toast('请先选择图片');return;}
  c.focus();
  const sel=window.getSelection();
  if(CAMP_RT_LAST_RANGE&&c.contains(CAMP_RT_LAST_RANGE.commonAncestorContainer)){
    sel.removeAllRanges();sel.addRange(CAMP_RT_LAST_RANGE);
  }else{
    const r=document.createRange();r.selectNodeContents(c);r.collapse(false);
    sel.removeAllRanges();sel.addRange(r);
  }
  document.execCommand('insertHTML',false,'<figure class="ca-rt-fig" contenteditable="false"><img src="'+_caRtEsc(u)+'" alt="营地实景"><figcaption>营地实景</figcaption></figure><p><br></p>');
  caRtCount();_mwbCaptureDraft();
}
function caRtInsertPicked(){
  const pick=document.getElementById('caRtMediaPick'),u=pick&&pick.value;
  if(!u)return;
  caRtInsertFigure(u);
  if(pick)pick.selectedIndex=0;
}
function caRtInsertImage(){
  /* 先记住光标位置再开文件选择器：对话框关闭后编辑框会失焦，insertHTML 需要还原选区。 */
  _caRtRememberRange();
  const f=document.getElementById('caRtFile');
  if(!f){toast('请刷新页面后重试');return;}
  f.click();
}
async function caRtUploadImage(input){
  const file=input&&input.files&&input.files[0];
  if(input)input.value='';
  if(!file)return;
  if(file.size>10*1024*1024){toast('图片过大（上限 10MB）');return;}
  _caRtRememberRange();
  toast('正在上传图片…');
  try{
    const fd=new FormData();fd.append('file',file);
    const r=await fetch(`/api/club/${CLUB}/camp-rt-media`,{method:'POST',body:fd});
    const j=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(j.detail||'上传失败');
    caRtInsertFigure(j.publicUrl||j.preview||j.url);
    toast('图片已插入');
  }catch(e){showAlert({title:'上传失败',message:e.message||'请重试'});}
}
function caRtInsertVideo(){
  /* 段落内插 div 会被浏览器降级成 span，必须插块级 p 才能保住视频占位样式。 */
  caRtCmd('insertHTML','<p class="ca-rt-video" contenteditable="false">视频占位 · 16:9（仅接受站内白名单视频源）</p><p><br></p>');
}
function caRtCount(){
  const c=document.getElementById('caRtCanvas'),s=document.getElementById('caRtStatus');if(!c||!s)return;
  const text=(c.innerText||c.textContent||'').replace(/\s+/g,'');
  const imgs=c.querySelectorAll('img').length,vids=c.querySelectorAll('.ca-rt-video').length;
  s.textContent='已输入 '+text.length+' 字 · '+imgs+' 张图片 · '+vids+' 个视频';
}
/* 用户手动编辑编辑框 = 放弃 AI 结构化版式，回落 manual 富文本（改动原样保留、可保存）。 */
window.caRtEdited=function(){caRtCount();CAMP_MWB_STRUCTURED=false;};
function _caRtDetail(){
  const c=document.getElementById('caRtCanvas');if(!c)return null;
  const html=c.innerHTML.trim(),plain=(c.innerText||c.textContent||'').replace(/\s+/g,' ').trim();
  const imgs=[...c.querySelectorAll('img')].map(i=>i.getAttribute('src')).filter(Boolean);
  return {manualDetail:true,detailHtml:html,description:plain.slice(0,60),
    sections:plain?[{headline:'',body:plain,layout:'text',mediaRefs:imgs.map((_,i)=>i)}]:[],
    media:imgs.map(u=>({url:u,caption:'图文详情配图'}))};
}
/* 2026-12-10：AI 结构化版式直投——保留 templateId / sections[].layout / mediaRefs / media，
   让 C 端能按杂志版式渲染。区别于 _caRtDetail() 的 manual 富文本（会被拍平成单一 text 段）。 */
window.caRtApplyStructured=async function(result,kind,id){
  if(!result||!kind||!id)return false;
  const detail=Object.assign({},result);
  detail.manualDetail=false;
  /* 后端非 manual 分支会写 subtitle/description/detail_text/specs/facilities/policies，
     并把整个 detail（含 templateId / sections / media）存进 ai_detail_json。 */
  try{
    await api(`/api/club/${CLUB}/camp-ai/apply`,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({targetKind:kind,targetId:id,detail})});
    return true;
  }catch(e){return false;}
};
window.caRtSave=async function(silent){
  _mwbCaptureDraft();
  const box=document.getElementById('caMwb');if(!box)return false;
  const kind=box.getAttribute('data-kind'),id=Number(box.getAttribute('data-id'))||0;
  if(!id){if(!silent)toast('请先保存所有，详情会自动写入');return false;}
  const detail=_caRtDetail();
  if(!detail||!detail.detailHtml){if(!silent)toast('请先填写图文详情');return false;}
  try{
    await api(`/api/club/${CLUB}/camp-ai/apply`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({targetKind:kind,targetId:id,detail})});
    CAMP_MWB_DRAFT.dirty=false;
    if(!silent)toast('图文详情已保存，顾客端同步更新');
    return true;
  }catch(e){if(!silent)showAlert({title:'保存失败',message:e.message||'请重试'});return false;}
};
/* 双模式切换：只切 UI，不碰编辑框内容（共用同一份草稿，切换不丢内容）。 */
window.caRtMode=function(m){
  CAMP_MWB_MODE=(m==='manual'?'manual':'ai');
  document.querySelectorAll('.ca-rt__tab').forEach(function(t){t.classList.toggle('on',t.getAttribute('onclick').indexOf("'"+CAMP_MWB_MODE+"'")>=0);});
  const ai=document.getElementById('caRtAiMode');if(ai)ai.style.display=(CAMP_MWB_MODE==='ai'?'block':'none');
};
/* 2026-12-10：AI 排版反馈层。live 模型带资料/照片要 10~40 秒，
   过去只把按钮置灰、最后弹个 2.4 秒的 toast，用户全程看不到任何变化 —— 实际体感就是「点按钮没反应」。
   这里给出常驻状态条：阶段文案 + 计时 + 失败原因常驻，成功也留 8 秒再收。 */
function _caRtAiProgress(msg,tone){
  const el=document.getElementById('caRtAiProgress');if(!el)return;
  if(!msg){el.style.display='none';el.textContent='';el.className='ca-rt__aiprogress';return;}
  el.style.display='block';el.textContent=msg;
  el.className='ca-rt__aiprogress'+(tone?' is-'+tone:'');
}
window.caRtAiGenerate=async function(){
  if(!CAMP_MWB_AI_ACCESS){showAlert({title:'暂不可用',message:'当前是普通订阅，升级到带 AI 的套餐后可使用 AI 智能排版。'});return;}
  const box=document.getElementById('caMwb');if(!box)return;
  const kind=box.getAttribute('data-kind'),id=Number(box.getAttribute('data-id'));
  if(!id){showAlert({title:'请先保存所有',message:'新对象要先点底部「保存所有」，拿到编号后才能上传资料并生成 AI 图文详情。'});return;}
  const c=document.getElementById('caRtCanvas');
  /* 素材来源：AI 模式专属「文字要点」框优先；没填则回落编辑框现有文字（兼容旧习惯）。 */
  const brief=document.getElementById('caRtBrief');
  const briefText=(brief&&(brief.value||'').trim())||'';
  const prompt=briefText||((c&&(c.innerText||c.textContent)||'').trim())||'写一段营地介绍：湖景、床型、容纳人数、设施、到达方式与退改规则。';
  const tpl=document.getElementById('caRtTpl');const template=(tpl&&tpl.value)||'classic';
  const docs=document.getElementById('caRtDocs');
  const docCount=docs&&docs.files?docs.files.length:0;
  const btn=document.getElementById('caRtAiBtn');
  if(btn){btn.disabled=true;btn.dataset.origLabel=btn.dataset.origLabel||btn.textContent;btn.textContent='⏳ 正在生成…';}
  const started=Date.now();
  const tick=setInterval(()=>{
    const sec=Math.floor((Date.now()-started)/1000);
    _caRtAiProgress('正在解析资料并交给 AI 排版，已用时 '+sec+' 秒；带照片或 Word/PDF 时通常需要 10~40 秒，请勿关闭弹窗。','run');
  },1000);
  _caRtAiProgress('已提交：'+(docCount?`${docCount} 个资料文件 + `: '')+'相册照片，正在读取资料…','run');
  try{
    const fd=new FormData();fd.append('target_kind',kind);fd.append('target_id',id);
    fd.append('prompt',prompt);fd.append('template',template);
    /* 资料文件（Word/PDF/图片等）一并提交给后端解析；照片仍走已上传相册（后端按 target 自动取）。 */
    if(docs&&docs.files&&docs.files.length){for(const f of docs.files)fd.append('files',f);}
    _caRtAiProgress('资料已上传，AI 正在排版（这一步最耗时，请稍候）…','run');
    const r=await fetch(`/api/club/${CLUB}/camp-ai/generate`,{method:'POST',body:fd});
    const j=await r.json().catch(()=>({}));
    if(!r.ok){
      const msg=j.detail||'生成失败';
      _caRtAiProgress('生成失败：'+msg,'err');
      showAlert({title:'AI 排版失败',message:msg});
      return;
    }
    const job=j.jobId;let st=null;
    for(let i=0;i<80;i++){
      await new Promise(r=>setTimeout(r,1500));
      const s=await api(`/api/club/${CLUB}/camp-ai/jobs/${job}`,{cache:'no-store'});
      if(s.status==='done'||s.status==='failed'){st=s;break;}
    }
    if(!st||st.status!=='done'){
      const msg=(st&&st.error)?('生成失败：'+st.error):'AI 还在排版，本次等待已超时；可点「一键 AI 排版」重试。';
      _caRtAiProgress(msg,'err');
      showAlert({title:'AI 排版未完成',message:msg});
      return;
    }
    /* 2026-12-10：AI 结果保留结构化版式（templateId / layout / mediaRefs），
       不再经 _campSectionsToHtml 拍平成纯文字+图片——那正是 C 端「太丑」的根因。
       编辑器只放可读的预览，正式提交走结构化 apply；用户手动改动编辑框才回落到 manual 富文本。 */
    const result=st.result||{};
    if(c)c.innerHTML=_campSectionsToHtml(result);
    caRtCount();
    const applied=await window.caRtApplyStructured(result,kind,id);
    if(!applied){_caRtAiProgress('排版已生成，但回填失败，请重试。','err');toast('版式回填失败，请重试');return;}
    CAMP_MWB_STRUCTURED=true;  // 用户一旦编辑编辑框，caRtEdited() 会把它翻回 false
    CAMP_MWB_DRAFT.dirty=false;CAMP_MWB_DRAFT.detailHtml=c?c.innerHTML:'';
    _caRtAiProgress(`✓ 排版完成（用时 ${Math.floor((Date.now()-started)/1000)} 秒）：${(result.sections||[]).length} 个章节、${(result.media||[]).length} 张图片。下方编辑框可直接修改，改完点底部「保存所有」。`,'ok');
    toast('AI 图文详情已生成，杂志版式已应用（可继续手动修改）');
    setTimeout(()=>_caRtAiProgress(''),8000);
  }catch(e){
    const msg=e&&e.message||'';
    _caRtAiProgress('生成失败：'+msg,'err');
    showAlert({title:'AI 排版失败',message:msg||'请重试，或检查网络与资料文件格式。'});
  }
  finally{
    if(btn){btn.disabled=false;btn.textContent=btn.dataset.origLabel||'✦ 一键 AI 排版';}
    clearInterval(tick);
  }
};
/* 保存成功后刷新当前所在列表（营地档案 / 营位 / 租赁 / 小站 / 订单 / 权益）。 */
function _campReloadList(){
  const map={overview:loadOverview,pitches:loadCampPitches,profiles:loadCampProfiles,
             rental:loadCampRental,store:loadCampStore,orders:loadCampOrders,benefits:loadCampBenefits};
  const fn=map[CAMP_TAB];return fn?fn():null;
}
async function _campSaveBasic({kind,idRef,ov,apiPath,build,after}){
  ov=ov||CA_OV; if(!ov)return;
  const name=_fv(ov,'name'); if(!name){toast('请填写名称');return;}
  const btn=ov.querySelector('[data-ok]')||document.getElementById('campFormOk');
  if(btn){btn.dataset.origLabel=btn.textContent;btn.disabled=true;btn.textContent='保存中…';}
  let created=false;
  try{
    const body=build(ov);
    if(idRef.v){ await api(apiPath(idRef.v),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}); }
    else{ const r=await api(apiPath(0),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
          idRef.v=(r&&r.id)?r.id:idRef.v; created=true; }
    // #813：新建态选好的照片在拿到真实 id 后自动上传，用户无需二次操作
    if(CAMP_MWB_QUEUE.length){
      const allOk=await _campFlushQueue(kind,idRef.v);
      /* 2026-11-16：照片上传有失败时留在编辑弹窗内 —— 失败照片仍显示在队列区，
         用户点掉提示即可点「保存所有」重试。此前失败也自动关弹窗，
         提示却说「可点保存重试」，弹窗一关就成了空话，只能从头再来。 */
      if(allOk===false){
        if(btn){btn.disabled=false;btn.textContent=btn.dataset.origLabel||'保存';}
        return;
      }
    }
    if(after) await after(idRef.v);
    /* 富文本详情：新建态先写详情、点保存所有拿到 id 后自动落盘，无需二次打开弹窗。
       2026-12-10：AI 结构化版式已由 caRtApplyStructured 单独落库，这里跳过，
       避免把编辑器里的可读预览当成 manual 富文本回写、覆盖掉 templateId/layout/mediaRefs。 */
    if(!CAMP_MWB_STRUCTURED&&(CAMP_MWB_DRAFT.dirty||CAMP_MWB_DRAFT.detailHtml)){
      await window.caRtSave(true);
    }
    /* #821：保存成功后自动关闭对话框并刷新列表。
       过去只弹一句 toast 就停住 —— 用户还得自己点「×」把弹窗关掉，
       关完才发现列表还是旧的（新建的营位根本没出现），整个流程断在半路。
       现在保存 = 落定 + 关闭 + 列表刷新，一步走完。 */
    ov.uxClose();
    toast(created?'已创建':'已保存');
    await _campReloadList();
  }catch(e){showAlert({title:'保存失败',message:e.message||'请重试'});}
  finally{ if(btn){btn.disabled=false;btn.textContent=btn.dataset.origLabel||'保存';} }
}

/* ===================== 营地档案 ===================== */
async function loadCampProfiles(){
  const box=$('#campPane');if(!box)return;
  await _loadCamps();
  /* #826：C 端那排分区小图标以前是前端写死的，老板改不了。给一个独立入口。 */
  box.innerHTML=`<div class="ca-card ca-card--zones">
      <div class="ca-card__head"><div>
        <div class="ca-card__t">C 端分区与图标</div>
        <div class="ca-card__s">营地主页顶部那排小图标（全部营位 / 帐篷区 / 装备租赁…）可以自己改名、换图标、用 emoji、隐藏与排序 —— 营地长什么样，首页就长什么样。</div></div>
        <div class="ca-tools"><button class="ca-btn" type="button" onclick="openCampZones()">配置分区图标 →</button></div></div>
    </div>`+_listCard({title:'营地档案',desc:'一个俱乐部可建多个营地（如山顶营、湖边营），顶部下拉切换工作台营地；每个营地独立维护营位与房态。',
    newFn:'editCamp(0)',newLabel:'新建营地',
    rowsFn:()=>CAMP_PROFILES.filter(c=>_match(c.name)||_match(c.address)).map(c=>_item(c.name,
      [c.status==='active'?'<span class="ca-tag">启用中</span>':'<span class="ca-tag grey">已停用</span>',
       (c.facilities||[]).length?`<span class="ca-tag grey">${(c.facilities||[]).length} 项设施</span>`:'',
       (c.gallery||[]).length?'<span class="ca-tag grey">有头图</span>':''].join(''),
      `地址：<b>${esc(c.address||'未填写')}</b><br>电话：${esc(c.contactPhone||'未填写')} · 简介：${esc((c.introText||'').slice(0,40)||'无')}`,
      `editCamp(${c.id})`,`deleteCamp(${c.id})`)).join(''),
    emptyTitle:'还没有营地',emptySub:'点右上角「新建营地」开始，建好后回到工作台就能看到房态带。'});
}
window.editCamp=function(id){
  const c=(id&&CAMP_PROFILES.find(x=>x.id===id))||{name:'',contactPhone:'',address:'',geoLat:'',geoLng:'',status:'active'};
  const idRef={v:id||0};
  /* #833 地图选点：不再手填经纬度 → 打开地图点选/搜索定位，自动回填坐标与地址。
     腾讯地图 GL JS（合规白名单）。坐标只读展示 + 「打开地图选点」按钮。 */
  const geoHtml='<div class="ca-field full"><div class="ca-geo">'
    +'<div class="ca-geo__row"><span class="ca-geo__val" id="caGeoVal">'+((c.geoLat!=null&&c.geoLng!=null)?('已选：'+Number(c.geoLat).toFixed(6)+', '+Number(c.geoLng).toFixed(6)):'未选坐标')+'</span>'
    +'<button type="button" class="ca-btn sm" onclick="caPickGeo()">📍 打开地图选点</button></div>'
    +'<input type="hidden" name="geoLat" id="f_geoLat" value="'+(c.geoLat==null?'':c.geoLat)+'">'
    +'<input type="hidden" name="geoLng" id="f_geoLng" value="'+(c.geoLng==null?'':c.geoLng)+'">'
    +'</div></div>';
  _openForm(id?'编辑营地':'新建营地','营地头图与图文详情：上方选照片、手动裁剪或一键自动适配；下方一个图文编辑框直接排版文字与图片，普通订阅也能改。',[
    {name:'name',label:'营地名称 *',value:c.name,placeholder:'例如：云顶星空营地'},
    {name:'contactPhone',label:'联系电话',value:c.contactPhone,placeholder:'138 0000 0000'},
    {name:'address',label:'地址',value:c.address,placeholder:'成都市××区××路（地图选点后可自动回填）',full:true},
    {name:'__geo',label:'',type:'html',html:geoHtml},
    {name:'status',label:'状态',type:'select',value:c.status||'active',options:[{value:'active',label:'启用'},{value:'inactive',label:'停用'}]},
    {name:'__mwb',label:'',type:'html',html:_campMediaSectionHtml('profile',id||0)}
  ],ov=>_campSaveBasic({kind:'profile',idRef,ov,
    apiPath:cur=>cur?`/api/club/${CLUB}/camps/${cur}`:`/api/club/${CLUB}/camps`,
    build:ov=>({name:_fv(ov,'name'),contactPhone:_fv(ov,'contactPhone'),address:_fv(ov,'address'),
      geoLat:_fn(ov,'geoLat'),geoLng:_fn(ov,'geoLng'),status:_fv(ov,'status')||'active'}),
    after:cur=>_campRenderMwb('profile',cur)
  }),'保存所有');
  _campRenderMwb('profile',id||0);
};

/* ══ #833 地图选点（腾讯地图 GL JS，合规白名单）══
   key 走 clubos_map_key.json（营地老板自己在设置里填，前端不内置任何 key）；
   未配置 key 时提示申请路径并保留手动输入兜底。 */
window.caPickGeo=async function(){
  let key='';
  try{const st=await api(`/api/club/${CLUB}/settings`);key=(st&&(st.mapKey||st.map_key))||'';}catch(e){}
  if(!key){
    showAlert({title:'先配置腾讯地图 Key',
      message:'地图选点需要腾讯位置服务 Key（免费申请）：1) 打开 lbs.qq.com 控制台 → 应用管理 → 创建应用 → 添加 Key（WebServiceAPI 勾选）；2) 复制 Key；3) 在「设置」里保存。配置好后这里就能地图点选定位。'});
    return;
  }
  const startLat=document.getElementById('f_geoLat'),startLng=document.getElementById('f_geoLng');
  const initLat=startLat&&startLat.value?Number(startLat.value):30.659462;
  const initLng=startLng&&startLng.value?Number(startLng.value):104.063341;
  const ov=uxDialog({title:'地图选点 · 营地位置',wide:true,
    desc:'点击地图放置标记，或搜索地点后点选；底部实时显示坐标，确认后回填。',
    body:'<div style="display:flex;gap:8px;margin-bottom:8px"><input id="caGeoQ" class="ca-input" style="flex:1" placeholder="搜索地点，如 蓥华山" onkeydown="if(event.key===\'Enter\')caGeoSearch()"><button type="button" class="ca-btn sm" onclick="caGeoSearch()">搜索</button></div>'
      +'<div id="caGeoMap" style="width:100%;height:420px;border-radius:12px;overflow:hidden"></div>'
      +'<div id="caGeoCur" style="margin-top:8px;font-size:13px;font-weight:600;color:#2f6b48">当前标记：'+initLat.toFixed(6)+', '+initLng.toFixed(6)+'</div>',
    foot:'<button class="btn ghost" type="button" data-cancel>取消</button><button class="btn" type="button" id="caGeoOk">确认选点</button>'});
  ov.querySelector('[data-cancel]').onclick=()=>ov.uxClose();
  let marker=null,curLat=initLat,curLng=initLng;
  const upd=()=>{const el=document.getElementById('caGeoCur');if(el)el.textContent='当前标记：'+curLat.toFixed(6)+', '+curLng.toFixed(6);};
  const setPt=(lat,lng)=>{
    curLat=lat;curLng=lng;upd();
    const T=window.TMap;
    if(!T||!window._caGeoMap)return;
    const pos=new T.LatLng(lat,lng);
    if(marker)marker.updateGeometry(pos);
    else marker=new T.MultiMarker({map:window._caGeoMap,styles:{default:new T.MarkerStyle({width:24,height:36})},geometries:[{id:'p',styleId:'default',position:pos}]});
    window._caGeoMap.setCenter(pos);
  };
  ov.querySelector('#caGeoOk').onclick=()=>{
    const la=document.getElementById('f_geoLat'),lg=document.getElementById('f_geoLng'),vv=document.getElementById('caGeoVal');
    if(la)la.value=curLat.toFixed(6); if(lg)lg.value=curLng.toFixed(6);
    if(vv)vv.textContent='已选：'+curLat.toFixed(6)+', '+curLng.toFixed(6);
    ov.uxClose();toast('已选点：'+curLat.toFixed(4)+', '+curLng.toFixed(4));
  };
  /* 加载 SDK（key 显式传入 —— 老板自己的 key，属合规「非默认场景」） */
  if(!window.TMap){
    const s=document.createElement('script');
    s.src='https://map.qq.com/api/gljs?v=1.exp&key='+encodeURIComponent(key);
    s.onload=init; s.onerror=()=>showAlert({title:'地图加载失败',message:'请检查网络或 Key 配置（Key 需启用 WebServiceAPI / JavascriptAPI GL）'});
    document.head.appendChild(s);
  } else init();
  function init(){
    const T=window.TMap;if(!T)return;
    const map=new T.Map(document.getElementById('caGeoMap'),{zoom:14,center:new T.LatLng(initLat,initLng)});
    window._caGeoMap=map;
    map.on('click',e=>setPt(e.lat.getLat(),e.lat.getLng()));
    setPt(initLat,initLng);
  }
  window.caGeoSearch=()=>{
    const q=(document.getElementById('caGeoQ')||{}).value||'';
    if(!q)return;
    const T=window.TMap;if(!T)return;
    /* 用轻量 WebService 搜索：JSONP 不便，直接用 geocoder 的 suggest 不可用无 SDK 服务。
       简化：调 lbs.qq.com WebServiceAPI（老板自己的 key，浏览器端 Referer 白名单由其控制） */
    fetch('https://apis.map.qq.com/ws/place/v1/suggestion?key='+encodeURIComponent(key)+'&keyword='+encodeURIComponent(q))
      .then(r=>r.json()).then(j=>{
        const list=(j&&j.data)||[];
        if(!list.length){toast('没有找到该地点');return;}
        const first=list[0];
        if(first.location)setPt(first.location.lat,first.location.lng);
        const addr=first.address||first.title||'';
        if(addr){const ai=document.getElementById('f_address');if(ai&&!ai.value)ai.value=addr;}
      }).catch(()=>toast('搜索失败，请检查 Key（需勾选 WebServiceAPI）'));
  };
};
window.saveCamp=function(){};
window.deleteCamp=async function(id){
  const ok=await showConfirm({title:'删除营地',message:'确定删除这个营地？其下的营位、房态覆盖与历史预订会一并清除，且不可恢复。',danger:true});
  if(!ok)return;
  try{await api(`/api/club/${CLUB}/camps/${id}`,{method:'DELETE'});toast('已删除');await _loadCamps();await campTab('profiles');}
  catch(e){showAlert({title:'删除失败',message:e.message||'请重试'})}
};

/* ===================== C 端分区与图标（#826）=====================
   以前 C 端营地主页顶部那排分区入口是前端写死的：全部营位 / 帐篷区 / 房车区 /
   木屋区 / 日间营 / 装备租赁 / 营地小站 / 联系客服。营地老板改不了 ——
   他的营地明明是「湖边露营 + 篝火区 + 淋浴区」，前端还是给他帐篷和房车。
   现在这些都变成后台可配置项：改名、换内置图标、用 emoji、隐藏、排序。 */
let CAMP_ZONES=[];
let CA_ZONE_OV=null;          // 分区配置弹层（不与表单弹层 CA_OV 混用）
let CA_ZONE_PICK='';      // 当前展开选择器的分区（'icon3' / 'target2' / ''）
const CA_ZONE_TARGET_CN={all:'全部营位',tent:'帐篷位',rv:'房车位',cabin:'木屋/舱房',day:'日间营位',
                          rental:'装备租赁',store:'营地小站',service:'联系客服'};
async function loadCampZones(){
  try{ const r=await api(`/api/club/${CLUB}/camp-zones`,{cache:'no-store'})||{}; CAMP_ZONES=r.zones||[]; }
  catch(e){ CAMP_ZONES=[]; }
}
window.openCampZones=async function(){
  await loadCampZones();
  CA_ZONE_PICK='';
  const ov=uxDialog({title:'C 端分区与图标',wide:true,
    desc:'改的是营地主页顶部那排小图标：可以改名、换图标、用 emoji、隐藏不需要的分区、调整顺序。保存后 C 端刷新即生效。',
    body:'<div class="ca"><div id="caZonesBox" class="ca-zones"></div>'
      +'<div class="ca-zones__foot"><button class="btn ghost" type="button" onclick="caZoneAdd()">＋ 新增分区</button>'
      +'<span class="ca-zones__tip">新增分区要选它对应的内容，顾客点一下就跳过去。</span></div></div>',
    foot:'<button class="btn ghost" type="button" data-cancel>取消</button><button class="btn" type="button" data-ok>保存</button>'});
  /* uxDialog 给 [data-ok] 预置了 onclick=close，必须用 .onclick= 覆盖。 */
  ov.querySelector('[data-cancel]').onclick=()=>ov.uxClose();
  ov.querySelector('[data-ok]').onclick=()=>saveCampZones(ov);
  CA_ZONE_OV=ov;
  renderCampZones(ov);
};
function caZoneIconHtml(z){
  if(window.campZoneIcon)return campZoneIcon(z.icon,z.emoji);
  return '<span class="cp-zoneico">'+(window.CAMP_ICON_LIB||{}).all+'</span>';
}
function renderCampZones(ov){
  const box=ov.querySelector('#caZonesBox'); if(!box)return;
  if(!CAMP_ZONES.length){box.innerHTML='<div class="ca-empty">还没有分区，先点下方「＋ 新增分区」。</div>';return;}
  box.innerHTML=CAMP_ZONES.map((z,i)=>{
    const ico=caZoneIconHtml(z);
    const picker=(CA_ZONE_PICK==='icon'+i)?caZoneIconPicker(i):'';
    const tpicker=(CA_ZONE_PICK==='target'+i)?caZoneTargetPicker(i):'';
    return `<div class="ca-zone">
      <div class="ca-zone__hd">
        <button type="button" class="ca-zone__ico${CA_ZONE_PICK==='icon'+i?' on':''}" title="更换图标" onclick="caZoneToggle('icon',${i})">${ico}</button>
        <div class="ca-zone__main">
          <input class="ca-zone__name" value="${esc(z.name||'')}" maxlength="20" placeholder="分区名称" oninput="caZoneName(${i},this.value)">
          <button type="button" class="ca-zone__target${CA_ZONE_PICK==='target'+i?' on':''}" onclick="caZoneToggle('target',${i})">${esc(CA_ZONE_TARGET_CN[z.target]||'未指定去向')}</button>
        </div>
        <label class="ca-zone__vis"><input type="checkbox" ${z.visible!==false?'checked':''} onchange="caZoneVis(${i},this.checked)"><span>显示</span></label>
        <div class="ca-zone__ops">
          <button type="button" class="ca-mini" title="上移" onclick="caZoneMove(${i},-1)"${i===0?' disabled':''}>↑</button>
          <button type="button" class="ca-mini" title="下移" onclick="caZoneMove(${i},1)"${i===CAMP_ZONES.length-1?' disabled':''}>↓</button>
          <button type="button" class="ca-mini del" title="删除该分区" onclick="caZoneDel(${i})">删</button>
        </div>
      </div>
      ${picker}${tpicker}
    </div>`;
  }).join('');
}
function caZoneIconPicker(i){
  const z=CAMP_ZONES[i]; if(!z)return '';
  const keys=window.CAMP_ICON_KEYS||[];
  const lib=window.CAMP_ICON_LIB||{};
  return `<div class="ca-zone__pick">
    <div class="ca-zone__pickt">点一个图标就选中</div>
    <div class="ca-zone__icons">${keys.map(k=>`<button type="button" class="ca-zone__icon${String(z.icon)===k&&!z.emoji?' on':''}" title="${k}" onclick="caZoneSetIcon(${i},'${k}')">${lib[k]||''}</button>`).join('')}</div>
    <div class="ca-zone__emoji"><span>或者用 emoji</span><input value="${esc(z.emoji||'')}" maxlength="4" placeholder="🔥 🚿 ☕ 🅿" oninput="caZoneSetEmoji(${i},this.value)"></div>
    ${z.emoji?'<button class="btn ghost sm" type="button" onclick="caZoneSetEmoji('+i+',\'\')">清除 emoji，改回内置图标</button>':''}
  </div>`;
}
function caZoneTargetPicker(i){
  const z=CAMP_ZONES[i]; if(!z)return '';
  return `<div class="ca-zone__pick">
    <div class="ca-zone__pickt">顾客点这个分区之后去哪</div>
    <div class="ca-zone__targets">${Object.keys(CA_ZONE_TARGET_CN).map(k=>`<button type="button" class="ca-zone__tgt${String(z.target)===k?' on':''}" onclick="caZoneSetTarget(${i},'${k}')">${CA_ZONE_TARGET_CN[k]}</button>`).join('')}</div>
  </div>`;
}
window.caZoneToggle=function(kind,i){
  const key=kind+i;
  CA_ZONE_PICK=(CA_ZONE_PICK===key)?'':key;
  if(CA_ZONE_OV)renderCampZones(CA_ZONE_OV);
};
window.caZoneName=function(i,v){ if(CAMP_ZONES[i])CAMP_ZONES[i].name=v; };
window.caZoneVis=function(i,on){ if(CAMP_ZONES[i])CAMP_ZONES[i].visible=!!on; };
window.caZoneSetIcon=function(i,k){
  if(!CAMP_ZONES[i])return;
  CAMP_ZONES[i].icon=k; CAMP_ZONES[i].emoji='';
  CA_ZONE_PICK='icon'+i;
  renderCampZones(CA_ZONE_OV);
};
window.caZoneSetEmoji=function(i,v){
  if(!CAMP_ZONES[i])return;
  CAMP_ZONES[i].emoji=String(v||'').trim().slice(0,4);
  renderCampZones(CA_ZONE_OV);
};
window.caZoneSetTarget=function(i,t){
  if(!CAMP_ZONES[i])return;
  CAMP_ZONES[i].target=t;
  CA_ZONE_PICK='target'+i;
  renderCampZones(CA_ZONE_OV);
};
window.caZoneMove=function(i,dir){
  const j=i+dir;
  if(i<0||j<0||i>=CAMP_ZONES.length||j>=CAMP_ZONES.length)return;
  const tmp=CAMP_ZONES[i];CAMP_ZONES[i]=CAMP_ZONES[j];CAMP_ZONES[j]=tmp;
  renderCampZones(CA_ZONE_OV);
};
window.caZoneDel=function(i){
  if(!CAMP_ZONES[i])return;
  const nm=CAMP_ZONES[i].name||'该分区';
  CAMP_ZONES.splice(i,1);
  CA_ZONE_PICK='';
  renderCampZones(CA_ZONE_OV);
  toast('已移除「'+nm+'」，点保存生效');
};
window.caZoneAdd=function(){
  const n=CAMP_ZONES.length+1;
  CAMP_ZONES.push({key:'z'+Date.now().toString(36),name:'新分区'+n,target:'rental',icon:'rental',emoji:'',visible:true});
  CA_ZONE_PICK='';
  renderCampZones(CA_ZONE_OV);
};
async function saveCampZones(ov){
  const btn=ov.querySelector('[data-ok]');
  if(btn){btn.disabled=true;btn.textContent='保存中…';}
  try{
    const zones=CAMP_ZONES.map((z,i)=>({
      key:String(z.key||('z'+i)),name:String(z.name||'').trim().slice(0,20)||('分区'+(i+1)),
      target:String(z.target||'all'),
      icon:z.emoji?'':String(z.icon||'').slice(0,24),
      emoji:String(z.emoji||'').slice(0,8),
      visible:z.visible!==false,order:i}));
    await api(`/api/club/${CLUB}/camp-zones`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({zones})});
    ov.uxClose(); CA_ZONE_OV=null;
    toast('分区配置已保存，C 端刷新即生效');
  }catch(e){showAlert({title:'保存失败',message:e.message||'请重试'});}
  finally{ if(btn){btn.disabled=false;btn.textContent='保存';} }
}

/* ===================== 营位管理 ===================== */
async function loadCampPitches(){
  const box=$('#campPane');if(!box)return;
  if(!CA_CAMP_ID){box.innerHTML='<div class="ca-empty"><b>请先创建营地</b>营位必须归属某个营地。<div style="margin-top:12px"><button class="ca-btn" type="button" onclick="campTab(\'profiles\')">去创建营地 →</button></div></div>';return;}
  try{CAMP_PITCHES=await api(`/api/club/${CLUB}/pitches?camp_id=${CA_CAMP_ID}`,{cache:'no-store'})||[];}
  catch(e){box.innerHTML=`<div class="ca-empty">读取失败：${esc(e.message||'')}</div>`;return;}
  box.innerHTML=_listCard({title:`营位管理 · ${esc(_campName(CA_CAMP_ID))}`,
    desc:'营位是固定资源，按日期管房态。日间营当天结束；过夜营位像酒店一样跨日锁定。切换顶部「当前营地」查看其它营地。',
    newFn:'editPitch(0)',newLabel:'新增营位',
    rowsFn:()=>CAMP_PITCHES.filter(p=>_match(p.name)||_match(p.code)).map(p=>_item(p.name,
      [`<span class="ca-tag">${_typeName(p.pitch_type)}</span>`,p.is_overnight?'<span class="ca-tag grey">过夜 · 跨日锁</span>':'<span class="ca-tag grey">日间当天</span>',
       Number(p.unit_qty||1)>1?`<span class="ca-tag">${Number(p.unit_qty)} 个单元</span>`:'',
       p.status==='active'?'':'<span class="ca-tag red">已停用</span>'].join(''),
      `编码 <b>${esc(p.code||'-')}</b> · 适用 ${p.capacity||1} 人${Number(p.unit_qty||1)>1?(' · '+esc(_jarr(p.unit_codes_json).slice(0,3).join('、'))+(Number(p.unit_qty)>3?' …':'')):''}<br>平日 ¥${_money(p.base_price)} / 天${p.weekend_price!=null?' · 周末 ¥'+_money(p.weekend_price):''}${p.holiday_price!=null?' · 节假日 ¥'+_money(p.holiday_price):''}`,
      `editPitch(${p.id})`,`deletePitch(${p.id})`)).join(''),
    emptyTitle:'这个营地还没有营位',emptySub:'点「新增营位」建第一个营位，之后去「工作台 · 房态」就能看到 tape chart。'});
}
window.editPitch=function(id){
  const p=(id&&CAMP_PITCHES.find(x=>x.id===id))||{camp_id:CA_CAMP_ID,code:'',name:'',pitch_type:'tent',is_overnight:1,capacity:1,base_price:0,weekend_price:null,holiday_price:null,status:'active',unit_qty:1,unit_codes:[]};
  const idRef={v:id||0};
  /* #832 单元化：unit_qty 个同型实体单元（A001-A010），编号可自定义；>1 时 C 端按剩余数判定满员 */
  const unitHtml='<div class="ca-field full"><div class="ca-unitctl"><span class="ca-unitctl__t">同型数量（如湖畔营地有 10 个一样的营位 → 填 10）</span>'
    +'<div class="cp-stepper"><button type="button" onclick="caUnitQty(-1)">−</button><b id="caUnitQtyN">'+(p.unit_qty||1)+'</b><button type="button" onclick="caUnitQty(1)">＋</button></div>'
    +'<div class="ca-unitctl__hint" id="caUnitHint"></div>'
    +'<textarea id="caUnitCodes" rows="2" placeholder="每行一个编号（留空自动生成 code-01..NN），如：A001 / A002 / …">'+esc((p.unit_codes||[]).join('\n'))+'</textarea>'
    +'</div></div>';
  _openForm(id?'编辑营位':'新增营位','照片支持手动裁剪与自动适配最佳显示范围（最多 5 张）；下方一个图文编辑框直接排版文字与图片，AI 订阅可一键生成后继续改。',[
    _campField(),{name:'code',label:'营位编码',value:p.code,placeholder:'如 A01'},
    {name:'name',label:'营位名称 *',value:p.name,placeholder:'如 湖景帐篷位 A01'},
    {name:'pitchType',label:'营位类型',type:'select',value:p.pitch_type||'tent',onchange:"pfTypeChange(this.value)",
      options:[{value:'tent',label:'帐篷位'},{value:'rv',label:'房车位'},{value:'cabin',label:'木屋/舱房'},{value:'day',label:'日间营位'}]},
    {name:'isOvernight',label:'住宿语义',type:'select',value:String(p.is_overnight?1:0),
      options:[{value:'1',label:'过夜（跨日锁）'},{value:'0',label:'日间（当天结束）'}]},
    {name:'capacity',label:'适用人数',type:'number',min:1,value:p.capacity||1},
    {name:'__unit',label:'',type:'html',html:unitHtml},
    {name:'basePrice',label:'平日价（元/天）',type:'number',min:0,step:0.01,value:p.base_price||0},
    {name:'weekendPrice',label:'周末价（留空=同平日）',type:'number',min:0,step:0.01,value:p.weekend_price==null?'':p.weekend_price},
    {name:'holidayPrice',label:'节假日价（留空=同平日）',type:'number',min:0,step:0.01,value:p.holiday_price==null?'':p.holiday_price},
    {name:'status',label:'状态',type:'select',value:p.status||'active',options:[{value:'active',label:'启用'},{value:'inactive',label:'停用'}]},
    {name:'__ben',label:'',type:'html',html:'<div class="ca-field full" style="font-weight:600;margin-top:4px">会员权益（产品级）</div>'},
    ..._benefitFields(p),
    {name:'__mwb',label:'',type:'html',html:_campMediaSectionHtml('pitch',id||0)}
  ],ov=>_campSaveBasic({kind:'pitch',idRef,ov,
    apiPath:cur=>cur?`/api/club/${CLUB}/pitches/${cur}`:`/api/club/${CLUB}/pitches`,
    build:ov=>({campId:Number(_fv(ov,'campId'))||CA_CAMP_ID,code:_fv(ov,'code'),name:_fv(ov,'name'),
      pitchType:_fv(ov,'pitchType')||'tent',isOvernight:Number(_fv(ov,'isOvernight')||0),
      capacity:Math.max(1,Number(_fv(ov,'capacity')||1)),basePrice:Number(_fv(ov,'basePrice')||0),
      weekendPrice:_fn(ov,'weekendPrice'),holidayPrice:_fn(ov,'holidayPrice'),status:_fv(ov,'status')||'active',
      unitQty:Number((document.getElementById('caUnitQtyN')||{}).textContent||1),
      unitCodes:String((document.getElementById('caUnitCodes')||{}).value||'').split(/\n+/).map(s=>s.trim()).filter(Boolean),
      ..._benefitBuild(ov)}),
    after:cur=>_campRenderMwb('pitch',cur)
  }),'保存所有');
  _campRenderMwb('pitch',id||0);
  caUnitHint();
};
window.caUnitQty=function(delta){
  const el=document.getElementById('caUnitQtyN');if(!el)return;
  el.textContent=Math.max(1,Math.min(99,(Number(el.textContent)||1)+delta));
  caUnitHint();
};
function caUnitHint(){
  const n=document.getElementById('caUnitQtyN'),h=document.getElementById('caUnitHint');
  if(!n||!h)return;
  const qty=Math.max(1,Number(n.textContent)||1);
  const codes=String((document.getElementById('caUnitCodes')||{}).value||'').split(/\n+/).map(s=>s.trim()).filter(Boolean);
  h.textContent=qty===1?'1 个 = 一号一位（与旧版一致）'
    :(codes.length>=qty?('已自定义 '+codes.length+' 个编号，取前 '+qty+' 个')
    :('将生成 '+qty+' 个单元：自定义 '+codes.length+' 个 + 自动补「'+((document.getElementById('f_code')||{}).value||'code')+'-NN」'));
}

/* ═══ #832 单元情况弹层：老板打开某营位 → N 个单元各自的预订占用 + 人工改派 ═══ */
let CA_UNITS=null;   /* /pitches/{id}/units 返回 */
window.caOpenUnits=async function(pitchId,d0,d1){
  try{CA_UNITS=await api(`/api/club/${CLUB}/pitches/${pitchId}/units?check_in=${encodeURIComponent(d0||'')}&check_out=${encodeURIComponent(d1||d0||'')}`,{cache:'no-store'});}
  catch(e){showAlert({title:'读取单元占用失败',message:e.message||''});return;}
  const ov=uxDialog({title:'单元预订情况',desc:'每个实体单元（A001…）在所选日期的占用。点「改派」可人工指定单元编号；不指定则由系统自动分配。',wide:true,
    body:'<div id="caUnitsBody">加载中…</div>',
    foot:'<button class="btn ghost" type="button" data-cancel>关闭</button>'});
  ov.querySelector('[data-cancel]').onclick=()=>ov.uxClose();
  window._CA_UNITS_OV=ov; window._CA_UNITS_PITCH=pitchId;
  caRenderUnits();
};
function caRenderUnits(){
  const ov=window._CA_UNITS_OV,body=ov&&ov.querySelector('#caUnitsBody');
  if(!ov||!body||!CA_UNITS)return;
  const uq=Number(CA_UNITS.unitQty||0);
  if(!uq){body.innerHTML='<div class="ca-empty">该营位未配置单元数量。</div>';return;}
  body.innerHTML='<div class="ca-units">'
    + CA_UNITS.units.map(u=>{
        const busy=u.busyDays||[];
        const who=busy.length?busy.map(b=>`<span class="ca-unit__bk">${esc(u.code)} · ${esc(b.guest||'客人')}（${b.status==='pending'?'待支付':b.status==='paid'?'已付':'在住'}）</span>`).join('')
          :`<span class="ca-unit__ok">${esc(u.code)} · 空闲</span>`;
        return `<div class="ca-unit">${who}<button type="button" class="ca-mini" onclick="caReassign('${esc(u.code)}')">改派</button></div>`;
      }).join('')
    + '</div>'
    + '<div class="ca-units__tip">改派须知：目标编号需在区间内空闲；保存后立即生效并同步房态。系统自动分配的预订也可以在这里人工调整。</div>';
}
window.caReassign=function(code){
  const cur=CA_UNITS&&CA_UNITS.units?CA_UNITS.units:[];
  /* #866：列表每一行都传了自己被点的单元号。旧实现忽略参数、永远改派「第一个忙碌单元」，
     点第 7 行也会去改第 1 行的预订 —— 老板会以为改派没生效。 */
  const unit=code?cur.find(u=>u.code===code):null;
  const busyOne=(unit&&unit.busyDays&&unit.busyDays.length)?unit:cur.find(u=>u.busyDays&&u.busyDays.length);
  if(!busyOne||!busyOne.busyDays.length){toast('该单元当前没有可改派的预订');return;}
  const bid=busyOne.busyDays[0].bookingId;
  /* 同一张预订可能占多个单元。后端按 qty 校验数量，所以 existing 必须是
     「这张预订占用的全部编号」，而不是「所有忙碌单元的编号」。 */
  const owned=cur.filter(u=>(u.busyDays||[]).some(b=>String(b.bookingId)===String(bid))).map(u=>u.code);
  const existing=owned.join(',');
  uxForm({title:'人工改派',subtitle:'把预订 '+(bid?('#'+bid):'')+' 占用的单元改为新编号（逗号分隔，数量需与原来一致；留空 = 恢复系统自动分配）。',
    fields:[{name:'units',label:'新编号（逗号分隔）',value:existing,full:true}],submitText:'确认改派'})
  .then(async d=>{
    if(!d)return;
    const units=String(d.units||'').split(/[，,\s]+/).map(s=>s.trim()).filter(Boolean);
    if(units.length&&owned.length&&units.length!==owned.length){
      showAlert({title:'改派失败',message:'这张预订占用 '+owned.length+' 个单元，请填 '+owned.length+' 个新编号（当前 '+units.length+' 个）；留空则恢复自动分配。'});
      return;
    }
    try{
      /* #866 根因：fetch 的 body 是字符串时默认 Content-Type=text/plain，
         FastAPI 的 `payload:dict=Body(...)` 收到纯文本 → 422
         "Input should be a valid dictionary" → shared.js 翻成「格式不正确」。
         本文件其它写请求都带这个 header，唯独改派漏了。 */
      await api(`/api/club/${CLUB}/camp-bookings/${bid}/assign`,
        {method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({units})});
      toast(units.length?'已改派':'已恢复系统自动分配');
      const d0=(CA_START||''),d1=(CA_END||'');
      CA_UNITS=await api(`/api/club/${CLUB}/pitches/${window._CA_UNITS_PITCH}/units?check_in=${encodeURIComponent(d0)}&check_out=${encodeURIComponent(d1)}`,{cache:'no-store'});
      caRenderUnits();
      if(typeof loadOverview==='function')loadOverview();
    }catch(e){showAlert({title:'改派失败',message:e.message||''});}
  });
};
window.pfTypeChange=function(v){uxChoiceSet('#f_isOvernight',(v==='day')?'0':'1');};
window.savePitch=function(){};
window.deletePitch=async function(id){
  const ok=await showConfirm({title:'删除营位',message:'确定删除这个营位？该营位的历史预订与房态覆盖会一并清除。',danger:true});
  if(!ok)return;
  try{await api(`/api/club/${CLUB}/pitches/${id}`,{method:'DELETE'});toast('已删除');await campTab('pitches');}
  catch(e){showAlert({title:'删除失败',message:e.message||'请重试'})}
};

/* ===================== 装备租赁（club 域，与平台商城隔离） ===================== */
/* #822 租金自定义：老板可以自己定「计费项目 + 价格 + 时间单位」——
   按小时租、按半天租、按天租、按次租……一个装备可以配多种计费方式，
   顾客在 C 端自己挑。原来只有一个「日租金」输入框，想按小时租就只能把价格
   塞进「日租金」里 —— 客人看着是「¥120/天」，实际算的是「¥120/小时」。 */
const CA_RENTAL_UNITS=[{u:'hour',t:'小时'},{u:'halfday',t:'半天'},{u:'day',t:'天'},
                       {u:'night',t:'晚'},{u:'times',t:'次'},{u:'item',t:'件'}];
let CA_RENTAL_PLANS=[];
function _rentalPlanRows(){
  if(!CA_RENTAL_PLANS.length)return '<div class="ca-plans__empty">还没有自定义计费项 —— 留空时按上面的「日租金」按天计费。</div>';
  /* 2026-12-02 UI11-2：名称框此前被 .ca-field input{width:100%} 挤成小方块看不清，
     补一行表头说明「计费项名称 / 价格」，placeholder 也写得更明确。 */
  return CA_RENTAL_PLANS.map((p,i)=>`<div class="ca-plan" data-i="${i}">
    ${i===0?'<div class="ca-plan__legend"><span>计费项名称（顾客在 C 端看到的计费方式名）</span><span>价格（元）</span></div>':''}
    <div class="ca-plan__row">
      <input class="ca-plan__name" value="${esc(p.name||'')}" maxlength="20" placeholder="如「按小时」「全天票」" oninput="caPlanSet(${i},'name',this.value)">
      <span class="ca-plan__yen">¥</span>
      <input class="ca-plan__price" type="number" min="0" step="0.01" value="${Number(p.price||0)}" oninput="caPlanSet(${i},'price',this.value)">
      <button type="button" class="ca-mini del" title="删除该计费项" onclick="caPlanDel(${i})">删</button>
    </div>
    <div class="ca-plan__units">${CA_RENTAL_UNITS.map(x=>`<button type="button" class="ca-plan__u${String(p.unit)===x.u?' on':''}" onclick="caPlanSetUnit(${i},'${x.u}')">${x.t}</button>`).join('')}</div>
  </div>`).join('');
}
function _renderRentalPlans(){
  const box=document.getElementById('caRentalPlans'); if(!box)return;
  box.innerHTML=_rentalPlanRows();
}
window.caPlanSet=function(i,k,v){
  if(!CA_RENTAL_PLANS[i])return;
  CA_RENTAL_PLANS[i][k]=(k==='price')?(Number(v)||0):String(v||'');
};
window.caPlanSetUnit=function(i,u){
  if(!CA_RENTAL_PLANS[i])return;
  CA_RENTAL_PLANS[i].unit=u;
  _renderRentalPlans();
};
window.caPlanDel=function(i){ CA_RENTAL_PLANS.splice(i,1); _renderRentalPlans(); };
window.caPlanAdd=function(){ CA_RENTAL_PLANS.push({name:'',price:0,unit:'hour'}); _renderRentalPlans(); };
function _readRentalPlans(){
  /* 2026-12-02 UI11-2：名称为空或纯数字（此前名称框被挤扁、用户随手填的）时，
     统一回落成「按 + 时间单位」（按小时 / 按天 / 按次…），三端显示一致。 */
  const _pn=(n,u)=>{const s=String(n||'').trim();
    if(s && !/^\d+$/.test(s))return s.slice(0,20);
    const t=(CA_RENTAL_UNITS.find(x=>x.u===u)||{t:'天'}).t;return '按'+t;};
  return CA_RENTAL_PLANS
    .filter(p=>p&&(String(p.name||'').trim()||Number(p.price||0)>0))
    .map(p=>({name:_pn(p.name,p.unit),
              price:Math.max(0,Number(p.price||0)),
              unit:CA_RENTAL_UNITS.some(x=>x.u===p.unit)?p.unit:'hour'}));
}
async function loadCampRental(){
  const box=$('#campPane');if(!box)return;
  if(!CA_CAMP_ID){box.innerHTML='<div class="ca-empty"><b>请先创建营地</b>租赁装备需归属具体营地。</div>';return;}
  try{CAMP_RENTAL=await api(`/api/club/${CLUB}/rental-items?camp_id=${CA_CAMP_ID}`,{cache:'no-store'})||[];}
  catch(e){box.innerHTML=`<div class="ca-empty">读取失败：${esc(e.message||'')}</div>`;return;}
  box.innerHTML=_listCard({title:`装备租赁 · ${esc(_campName(CA_CAMP_ID))}`,
    desc:'营地自营装备出租给到营客人：押金离营退还，计费方式（按小时 / 按天 / 按次…）由你自己定义。',
    newFn:'editRental(0)',newLabel:'新增装备',
    rowsFn:()=>CAMP_RENTAL.filter(r=>_match(r.name)).map(r=>{
      const plans=_jarr(r.pricing_json).filter(p=>p&&typeof p==='object');
      const planTxt=plans.length
        ? plans.map(p=>`${esc(p.name||'租金')} ¥${_money(p.price)} / ${esc((CA_RENTAL_UNITS.find(x=>x.u===p.unit)||{t:'天'}).t)}`).join('　')
        : `日租 <b>¥${_money(r.daily_price)}</b> / 天`;
      return _item(r.name,
      [`<span class="ca-tag">${esc(_campName(r.camp_id))}</span>`,r.status==='active'?'':'<span class="ca-tag grey">已停用</span>'].join(''),
      `${planTxt}<br>押金 ¥${_money(r.deposit)} · 可租 ${r.available_qty||0} 件<br>${esc((r.description||'').slice(0,48)||'暂无描述')}`,
      `editRental(${r.id})`,`deleteRental(${r.id})`);
    }).join(''),
    emptyTitle:'还没有租赁装备',emptySub:'帐篷、天幕、防潮垫等出租的装备都放这里。'});
}
window.editRental=function(id){
  const r=(id&&CAMP_RENTAL.find(x=>x.id===id))||{camp_id:CA_CAMP_ID,name:'',daily_price:0,deposit:0,available_qty:0,status:'active'};
  const idRef={v:id||0};
  CA_RENTAL_PLANS=_jarr(r.pricing_json).filter(p=>p&&typeof p==='object')
    .map(p=>({name:String(p.name||''),price:Number(p.price||0),unit:String(p.unit||'day')}));
  _openForm(id?'编辑租赁装备':'新增租赁装备','押金离营时退还；租金可以自定义：按小时 / 按半天 / 按天 / 按次…，一个装备可配多种计费方式，顾客在 C 端自己挑。照片支持手动裁剪与自动适配（最多 5 张）。',[
    _campField(),{name:'name',label:'装备名称 *',value:r.name},
    {name:'dailyPrice',label:'日租金（元/天 · 未配置计费项时按它算）',type:'number',min:0,step:0.01,value:r.daily_price||0},
    {name:'__plans',label:'',type:'html',html:'<div class="ca-field full" style="font-weight:600;margin-top:4px">自定义计费项（项目 · 价格 · 时间单位）</div>'
      +'<div class="ca-plans" id="caRentalPlans"></div>'
      +'<div class="ca-plans__bar"><button class="ca-btn ghost sm" type="button" onclick="caPlanAdd()">＋ 添加计费项</button>'
      +'<span class="ca-plans__tip">可按小时 / 半天 / 天 / 晚 / 次 / 件；留空则按上面的日租金按天计费。</span></div>'},
    {name:'deposit',label:'押金（元）',type:'number',min:0,step:0.01,value:r.deposit||0},
    {name:'availableQty',label:'可租数量',type:'number',min:0,value:r.available_qty||0},
    {name:'status',label:'状态',type:'select',value:r.status||'active',options:[{value:'active',label:'启用'},{value:'inactive',label:'停用'}]},
    {name:'__ben',label:'',type:'html',html:'<div class="ca-field full" style="font-weight:600;margin-top:4px">会员权益（产品级）</div>'},
    ..._benefitFields(r),
    {name:'__mwb',label:'',type:'html',html:_campMediaSectionHtml('rental',id||0)}
  ],ov=>_campSaveBasic({kind:'rental',idRef,ov,
    apiPath:cur=>cur?`/api/club/${CLUB}/rental-items/${cur}`:`/api/club/${CLUB}/rental-items`,
    build:ov=>({campId:Number(_fv(ov,'campId'))||CA_CAMP_ID,name:_fv(ov,'name'),
      dailyPrice:Number(_fv(ov,'dailyPrice')||0),deposit:Number(_fv(ov,'deposit')||0),
      pricing:_readRentalPlans(),
      availableQty:Math.max(0,Number(_fv(ov,'availableQty')||0)),status:_fv(ov,'status')||'active',
      ..._benefitBuild(ov)}),
    after:cur=>_campRenderMwb('rental',cur)
  }),'保存所有');
  _renderRentalPlans();
  _campRenderMwb('rental',id||0);
};
window.saveRental=function(){};
window.deleteRental=async function(id){
  const ok=await showConfirm({title:'删除租赁装备',message:'确定删除该租赁装备？',danger:true});if(!ok)return;
  try{await api(`/api/club/${CLUB}/rental-items/${id}`,{method:'DELETE'});toast('已删除');await campTab('rental');}
  catch(e){showAlert({title:'删除失败',message:e.message||'请重试'})}
};

/* ===================== 营地小站（club 自营零售） ===================== */
async function loadCampStore(){
  const box=$('#campPane');if(!box)return;
  if(!CA_CAMP_ID){box.innerHTML='<div class="ca-empty"><b>请先创建营地</b>小站商品需归属具体营地。</div>';return;}
  try{CAMP_STORE=await api(`/api/club/${CLUB}/store-products?camp_id=${CA_CAMP_ID}`,{cache:'no-store'})||[];}
  catch(e){box.innerHTML=`<div class="ca-empty">读取失败：${esc(e.message||'')}</div>`;return;}
  box.innerHTML=_listCard({title:`营地小站 · ${esc(_campName(CA_CAMP_ID))}`,
    desc:'营地自营零售（饮料、食材、配件等），属于 club 域，与平台商城的装备售卖隔离。',
    newFn:'editStore(0)',newLabel:'新增商品',
    rowsFn:()=>CAMP_STORE.filter(s=>_match(s.name)||_match(s.category)).map(s=>_item(s.name,
      [`<span class="ca-tag">${esc(_campName(s.camp_id))}</span>`,`<span class="ca-tag grey">${esc(s.category||'未分类')}</span>`,
       s.status==='active'?'':'<span class="ca-tag red">已停用</span>'].join(''),
      `售价 <b>¥${_money(s.price)}</b> · 库存 ${s.stock||0} 件`,
      `editStore(${s.id})`,`deleteStore(${s.id})`)).join(''),
    emptyTitle:'还没有小站商品',emptySub:'饮料、烧烤食材、一次性用品等现场零售商品放这里。'});
}
window.editStore=function(id){
  const s=(id&&CAMP_STORE.find(x=>x.id===id))||{camp_id:CA_CAMP_ID,name:'',price:0,stock:0,category:'',status:'active'};
  const idRef={v:id||0};
  _openForm(id?'编辑小站商品':'新增小站商品','小站商品按件售卖，不计入房态；照片支持手动裁剪与自动适配（最多 5 张），下方一个文本框 + AI 即可生成完整图文详情，与营位产品一致。',[
    _campField(),{name:'name',label:'商品名称 *',value:s.name},
    {name:'price',label:'售价（元）',type:'number',min:0,step:0.01,value:s.price||0},
    {name:'stock',label:'库存（件）',type:'number',min:0,value:s.stock||0},
    {name:'category',label:'分类',value:s.category,placeholder:'饮料 / 食材 / 配件'},
    {name:'status',label:'状态',type:'select',value:s.status||'active',options:[{value:'active',label:'启用'},{value:'inactive',label:'停用'}]},
    {name:'__ben',label:'',type:'html',html:'<div class="ca-field full" style="font-weight:600;margin-top:4px">会员权益（产品级）</div>'},
    ..._benefitFields(s),
    {name:'__mwb',label:'',type:'html',html:_campMediaSectionHtml('store',id||0)}
  ],ov=>_campSaveBasic({kind:'store',idRef,ov,
    apiPath:cur=>cur?`/api/club/${CLUB}/store-products/${cur}`:`/api/club/${CLUB}/store-products`,
    build:ov=>({campId:Number(_fv(ov,'campId'))||CA_CAMP_ID,name:_fv(ov,'name'),
      price:Number(_fv(ov,'price')||0),stock:Math.max(0,Number(_fv(ov,'stock')||0)),
      category:_fv(ov,'category'),status:_fv(ov,'status')||'active',
      ..._benefitBuild(ov)}),
    after:cur=>_campRenderMwb('store',cur)
  }),'保存所有');
  _campRenderMwb('store',id||0);
};
window.saveStore=function(){};
window.deleteStore=async function(id){
  const ok=await showConfirm({title:'删除商品',message:'确定删除该小站商品？',danger:true});if(!ok)return;
  try{await api(`/api/club/${CLUB}/store-products/${id}`,{method:'DELETE'});toast('已删除');await campTab('store');}
  catch(e){showAlert({title:'删除失败',message:e.message||'请重试'})}
};

/* ===================== 营地订单（v3 统一订单；#800 增加分类筛选 + 两步履约） ===================== */
const CA_ORDER_ST={pending:'待支付',pending_payment:'待支付',paid:'已支付',checked_in:'已入住',completed:'已完成',cancelled:'已取消',expired:'已超时'};
const CA_ORDER_CAT=[['all','全部'],['stay','营位'],['rental','租赁'],['store','其它销售']];
let CA_ORDER_CAT_CUR='all';
function _orderCats(o){
  const ks=new Set((o.items||[]).map(i=>i.kind));
  const out=[];if(ks.has('stay'))out.push('营位');if(ks.has('rental'))out.push('租赁');if(ks.has('store'))out.push('其它销售');
  return out;
}
function _orderMatch(o){
  if(CA_ORDER_CAT_CUR!=='all'){const map={stay:'营位',rental:'租赁',store:'其它销售'};if(!_orderCats(o).includes(map[CA_ORDER_CAT_CUR]))return false;}
  if(CA_SEARCH){const s=CA_SEARCH,t=String(o.orderNo||'').toLowerCase()+' '+String(o.guestName||'').toLowerCase()+' '+String(o.guestPhone||'').toLowerCase();if(!t.includes(s))return false;}
  return true;
}
function _orderActions(o){
  const st=o.status||'';
  const det=`<button class="ca-btn ghost sm" type="button" onclick="caOpenOrderDetail(${o.id})">详情</button>`;
  if(st==='paid')return det+`<button class="ca-btn primary sm" type="button" onclick="caCampCheckin(${o.id})">确认入住 · 登记押金</button>`;
  if(st==='checked_in')return det+`<button class="ca-btn primary sm" type="button" onclick="caCampCheckout(${o.id})">办理退房 · 退押金结算</button>`+
    (Number(o.depositHeld||o.deposit_held||0)?`<span class="ca-item__dep">押金 ¥${_money(o.depositHeld||o.deposit_held)} 已登记</span>`:'');
  if(st==='completed')return det+`<span class="ca-item__dep">押金已退 ¥${_money(o.depositRefunded||o.deposit_refunded||0)}${Number(o.depositForfeit||o.deposit_forfeit||0)?'（扣减 ¥'+_money(o.depositForfeit||o.deposit_forfeit)+'）':''}</span>`;
  return det;
}
function caOrderRows(){
  /* 2026-12-08 列表化改版：卡片栅格 → 表格形式（一行一单、新单在前），
     订单多时可纵向扫读 + 搜索/筛选定位；窄屏横向滚动不换行折断。 */
  const list=CAMP_ORDERS.filter(_orderMatch).slice().sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||''))||Number(b.id||0)-Number(a.id||0));
  const rows=list.map(o=>{
    const st=o.status||'',items=(o.items||[]).map(x=>`${esc(x.title||'')} ×${x.qty}`).join('、');
    const cats=_orderCats(o).map(c=>`<span class="ca-tag soft">${c}</span>`).join('')||'<span class="sub">—</span>';
    const moneyLine=`商品 ¥${_money(o.goodsAmount)}${Number(o.memberDiscount)?' − 会员 ¥'+_money(o.memberDiscount):''}${Number(o.clubPointDiscount)?' − 积分 ¥'+_money(o.clubPointDiscount):''}${Number(o.voucherDiscount)?' − 券 ¥'+_money(o.voucherDiscount):''}${Number(o.depositAmount)?' + 押金 ¥'+_money(o.depositAmount):''} · 送 ${Number(o.pointsEarned||0)} 积分`;
    return `<tr title="双击行查看订单详情" ondblclick="if(event.target.closest('button'))return;caOpenOrderDetail(${o.id})">
      <td><b>${esc(o.orderNo||'')}</b></td>
      <td><span class="ca-tag ${st==='paid'?'':st==='pending_payment'?'amber':(st==='checked_in'||st==='completed')?'green':'grey'}">${esc(CA_ORDER_ST[st]||st)}</span></td>
      <td>${cats}</td>
      <td class="sub">${esc(o.createdAt||'')}</td>
      <td>${esc(o.guestName||'—')}${o.guestPhone?`<div class="sub">${esc(o.guestPhone)}</div>`:''}</td>
      <td style="white-space:normal;min-width:170px">${items||'—'}</td>
      <td><b style="color:#1d7a4f">¥${_money(o.total)}</b><div class="sub" style="white-space:normal;max-width:260px">${moneyLine}</div></td>
      <td style="white-space:nowrap"><div style="display:flex;align-items:center;flex-wrap:wrap;gap:9px">${_orderActions(o)}</div></td>
    </tr>`;
  }).join('');
  if(!rows)return '<div class="ca-empty"><b>没有匹配的营地订单</b>调整筛选条件，或 C 端下单后会显示在这里。</div>';
  return `<div style="overflow-x:auto"><table class="table" data-ux-skip="1"><thead><tr><th>订单号</th><th>状态</th><th>分类</th><th>下单时间</th><th>联系人</th><th>预订明细</th><th>金额</th><th>操作</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
async function loadCampOrders(){
  const box=$('#campPane');if(!box)return;
  try{const d=await api(`/api/club/${CLUB}/camp-orders`,{cache:'no-store'})||{};CAMP_ORDERS=d.orders||[];}
  catch(e){box.innerHTML=`<div class="ca-empty">读取失败：${esc(e.message||'')}</div>`;return;}
  const chips=CA_ORDER_CAT.map(([k,t])=>`<button class="ca-chip ${CA_ORDER_CAT_CUR===k?'on':''}" type="button" onclick="caSetOrderCat('${k}')">${t}</button>`).join('');
  box.innerHTML=`<div class="ca-card"><div class="ca-card__head"><div>
      <div class="ca-card__t">营地订单 · 共 ${CAMP_ORDERS.length} 笔</div>
      <div class="ca-card__s">营位 / 租赁装备 / 小站商品统一进一张订单，金额与会员权益由系统重算。待支付订单 30 分钟未付款会自动释放房态与库存。已支付订单可确认入住（登记押金），已入住可办理退房（退押金并结算）。</div></div></div>
    <div class="ca-toolbar" style="display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px">
      <div class="ca-search"><input class="ca-input" type="search" placeholder="搜索订单号 / 联系人" oninput="caSearch(this.value)"></div>
      <div class="ca-chips" style="padding:0">${chips}</div>
      <button class="ca-btn primary sm" type="button" onclick="caRedeemScan()">📷 扫码核销</button>
      <button class="ca-btn ghost sm" type="button" onclick="caReload()">↻ 刷新</button></div>
    <div id="caList" style="margin-top:0">${caOrderRows()}</div></div>`;
  CA_ROWS_FN=caOrderRows;
}
window.caSetOrderCat=function(k){CA_ORDER_CAT_CUR=k;const b=$('#caList');if(b&&CA_ROWS_FN)b.innerHTML=CA_ROWS_FN();
  document.querySelectorAll('.ca-chips .ca-chip').forEach(c=>c.classList.toggle('on',c.textContent===({all:'全部',stay:'营位',rental:'租赁',store:'其它销售'})[k]));};
/* #808：酒店化订单详情抽屉 + 入住（押金可调）/ 退房（损坏扣减）对话式履约 */
async function _campOrderFetch(id){
  try{const d=await api(`/api/club/${CLUB}/camp-orders/${id}`,{cache:'no-store'});return (d&&d.order)||null;}
  catch(e){showAlert({title:'读取订单失败',message:e.message||'请重试'});return null;}
}
async function _campAfterFulfil(){
  try{await campTab(CAMP_TAB);}catch(e){}
}
window.caOpenOrderDetail=async function(id){
  const o=await _campOrderFetch(id);if(!o)return;
  const st=o.status||'';
  const sec=(t,inner)=>`<div style="margin-top:14px"><div style="font-size:12px;color:#8a9a90;margin-bottom:6px">${t}</div>${inner}</div>`;
  const row=(k,v)=>`<div class="ca-bk__row"><span>${k}</span><b>${v}</b></div>`;
  const KIND_CN={stay:'营位',pitch:'营位',rental:'租赁',store:'小站'};
  const itemsHtml=(o.items||[]).map(it=>`<div class="ca-bk__row"><span>${esc((KIND_CN[it.kind]||it.kind)+' · '+(it.title||''))}
      <small style="display:block;color:#8a9a90">${esc(it.spec||'')}${it.checkIn?` ${esc(it.checkIn)} → ${esc(it.checkOut||it.checkIn)}${it.isDayUse?'（日间）':''}`:''}</small></span>
      <b>¥${_money(it.subtotal)}</b></div>`).join('');
  const payHtml=row('商品合计',`¥${_money(o.goodsAmount)}`)
    +(Number(o.memberDiscount)?row('会员优惠',`− ¥${_money(o.memberDiscount)}`):'')
    +(Number(o.clubPointDiscount)?row('积分抵扣',`− ¥${_money(o.clubPointDiscount)}`):'')
    +(Number(o.gearPointDiscount)?row('装备积分',`− ¥${_money(o.gearPointDiscount)}`):'')
    +(Number(o.voucherDiscount)?row('优惠券',`− ¥${_money(o.voucherDiscount)}`):'')
    +row('实付合计',`<b style="color:#1d7a4f">¥${_money(o.total)}</b>`)
    +(Number(o.pointsEarned)?row('送积分',`${Number(o.pointsEarned)} 分`):'');
  let depHtml;
  if(st==='paid')depHtml=row('押金（入住时登记，可现场调整）',`¥${_money(o.depositAmount)}`);
  else if(st==='checked_in')depHtml=row('押金已登记',`¥${_money(o.depositHeld)}`);
  else if(st==='completed')depHtml=row('押金结算',`扣减 ¥${_money(o.depositForfeit)} · 退还 ¥${_money(o.depositRefunded)}`);
  else depHtml=row('押金',`¥${_money(o.depositAmount)}`);
  const logHtml=row('下单',esc(o.createdAt||'—'))
    +(o.paidAt?row('支付',esc(o.paidAt)):'')
    +(o.redeemCode?row('核销码',(o.redeemedAt?`已核销 ${esc(o.redeemedAt)}${o.redeemedBy?`（${esc(o.redeemedBy)}）`:''}`:`<b style="letter-spacing:2px">${esc(o.redeemCode)}</b> · 未核销`)):'')
    +(o.checkedInAt?row('入住',esc(o.checkedInAt)):'')
    +(o.checkedOutAt?row('退房',esc(o.checkedOutAt)):'')
    +(o.checkinNote?row('入住备注',esc(o.checkinNote)):'')
    +(o.checkoutNote?row('退房备注',esc(o.checkoutNote)):'');
  const canRedeem=o.redeemCode&&!o.redeemedAt&&(st==='paid'||st==='checked_in');
  const redeemBtn=canRedeem?`<button class="ca-btn ghost sm" type="button" onclick="this.closest('.ux-overlay').uxClose();caCampRedeemById(${o.id},'${esc(o.redeemCode)}')">立即核销</button>`:'';
  const act= st==='paid'
    ? `<button class="ca-btn primary sm" type="button" onclick="this.closest('.ux-overlay').uxClose();caCampCheckin(${o.id})">确认入住 · 登记押金</button>${redeemBtn}`
    : st==='checked_in'
    ? `<button class="ca-btn primary sm" type="button" onclick="this.closest('.ux-overlay').uxClose();caCampCheckout(${o.id})">办理退房 · 退押金结算</button>${redeemBtn}`:'';
  const ov=uxDialog({title:'营地订单详情',desc:`${esc(o.orderNo||'')} · ${esc(CA_ORDER_ST[st]||st)}`,
    body:`<div class="ca">
      ${sec('顾客信息',row('姓名',esc(o.guestName||'—'))+row('电话',esc(o.guestPhone||'—'))+row('订单号',esc(o.orderNo||'—')))}
      ${sec('预订明细',(o.items||[]).length?itemsHtml:'<div class="ca-card__s">无明细</div>')}
      ${sec('费用',payHtml)}
      ${sec('押金',depHtml)}
      ${sec('履约记录',logHtml)}
    </div>`,
    foot:`<button class="btn ghost" type="button" data-cancel>关闭</button>${act}`});
  ov.querySelector('[data-cancel]').onclick=()=>ov.uxClose();
};
/* #812 扫码核销：优先 BarcodeDetector 相机扫码，不支持时手输核销码兜底（手机后台可用） */
window.caRedeemScan=function(){
  let stream=null,raf=0,stopped=false;
  const ov=uxDialog({title:'扫码核销',desc:'对准顾客「我的订单」里的核销码，或手动输入',
    body:`<div class="ca">
      <video id="caRedeemVideo" autoplay playsinline muted style="width:100%;aspect-ratio:4/3;object-fit:cover;background:#000;border-radius:10px"></video>
      <div class="ca-form__hint" id="caRedeemHint">正在启动相机…</div>
      <label class="ca-field"><span>手动输入核销码</span>
        <input id="caRedeemCode" placeholder="8 位核销码" autocapitalize="characters" style="text-transform:uppercase;letter-spacing:2px"></label>
    </div>`,
    foot:`<button class="btn ghost" type="button" data-cancel>取消</button><button class="btn" type="button" data-ok>核销</button>`});
  const cleanup=()=>{stopped=true;cancelAnimationFrame(raf);if(stream)stream.getTracks().forEach(t=>t.stop());};
  ov.querySelector('[data-cancel]').onclick=()=>{cleanup();ov.uxClose();};
  const doRedeem=async code=>{
    code=String(code||'').trim().toUpperCase();
    if(!code){ov.querySelector('#caRedeemHint').textContent='请先扫描或输入核销码';return;}
    cleanup();
    try{
      const r=await api(`/api/club/${CLUB}/camp-orders/redeem`,{method:'POST',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});
      ov.uxClose();toast(`核销成功 · ${r.order.orderNo} · ${r.order.guestName||''}`);
      await _campAfterFulfil();
    }catch(e){showAlert({title:'核销失败',message:e.message||'请重试'});}
  };
  ov.querySelector('[data-ok]').onclick=()=>doRedeem(ov.querySelector('#caRedeemCode').value);
  (async()=>{
    try{
      if(!('BarcodeDetector' in window))throw new Error('当前浏览器不支持相机扫码，请手动输入核销码');
      if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)throw new Error('相机不可用（需 HTTPS 或 localhost），请手动输入核销码');
      const det=new window.BarcodeDetector();
      stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});
      const v=ov.querySelector('#caRedeemVideo');
      if(!v||!v.isConnected){cleanup();return;}
      v.srcObject=stream;
      const h=ov.querySelector('#caRedeemHint');if(h)h.textContent='将核销码对准取景框，识别后自动核销';
      const tick=async()=>{
        if(stopped||!ov.isConnected)return;
        try{
          const found=await det.detect(v);
          if(found&&found.length&&found[0].rawValue){ov.querySelector('#caRedeemCode').value=found[0].rawValue;await doRedeem(found[0].rawValue);return;}
        }catch(e){}
        raf=requestAnimationFrame(tick);
      };
      raf=requestAnimationFrame(tick);
    }catch(e){
      const h=ov.querySelector('#caRedeemHint');if(h)h.textContent=e.message||'相机不可用，请手动输入核销码';
    }
  })();
};
window.caCampRedeemById=async function(id,code){
  try{
    const r=await api(`/api/club/${CLUB}/camp-orders/${id}/redeem`,{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});
    toast(`已核销 · ${r.order.orderNo}`);await _campAfterFulfil();
  }catch(e){showAlert({title:'核销失败',message:e.message||'请重试'});}
};
window.caCampCheckin=async function(id){
  const o=await _campOrderFetch(id);if(!o)return;
  if(o.status!=='paid'){showAlert({title:'无法入住',message:'仅「已支付」订单可办理入住'});return;}
  const ov=uxDialog({title:'确认入住 · 登记押金',desc:`${esc(o.orderNo||'')} · ${esc(o.guestName||'')}`,
    body:`<div class="ca"><div class="ca-form">
      <div class="ca-bk"><div class="ca-bk__row"><span>订单押金</span><b>¥${_money(o.depositAmount)}</b></div></div>
      <label class="ca-field"><span>实收押金（元，可按现场情况调整）</span>
        <input id="f_dep" type="number" min="0" step="0.01" value="${Number(o.depositAmount||0)}" placeholder="0 表示无押金"></label>
      <label class="ca-field"><span>备注（可选）</span><input id="f_note" type="text" placeholder="房号 / 特殊事项"></label>
      <div class="ca-form__hint">押金登记后，退房时以该金额为基数退还；如有营位损坏，可在退房时扣减。</div>
    </div></div>`,
    foot:`<button class="btn ghost" type="button" data-cancel>取消</button><button class="btn" type="button" data-ok>确认入住</button>`});
  ov.querySelector('[data-cancel]').onclick=()=>ov.uxClose();
  ov.querySelector('[data-ok]').onclick=async()=>{
    const dep=Math.max(0,Number(ov.querySelector('#f_dep').value||0));
    const note=String(ov.querySelector('#f_note').value||'').trim();
    try{
      const r=await api(`/api/club/${CLUB}/camp-orders/${id}/checkin`,{method:'PATCH',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({depositHeld:dep,note})});
      ov.uxClose();toast(`已确认入住 · 押金 ¥${_money(r.depositHeld||0)} 已登记`);
      await _campAfterFulfil();
    }catch(e){showAlert({title:'操作失败',message:e.message||'请重试'})}
  };
};
window.caDepPreview=function(dep,v){
  const f=Math.max(0,Math.min(dep,Number(v||0)));
  const el=$('#f_refv');if(el)el.textContent='¥'+_money(dep-f);
};
window.caCampCheckout=async function(id){
  const o=await _campOrderFetch(id);if(!o)return;
  if(o.status!=='checked_in'){showAlert({title:'无法退房',message:'仅「已入住」订单可办理退房'});return;}
  const dep=Number(o.depositHeld||o.depositAmount||0);
  const ov=uxDialog({title:'办理退房 · 退押金结算',desc:`${esc(o.orderNo||'')} · ${esc(o.guestName||'')}`,
    body:`<div class="ca"><div class="ca-form">
      <div class="ca-bk"><div class="ca-bk__row"><span>实收押金</span><b>¥${_money(dep)}</b></div></div>
      <label class="ca-field" style="margin-top:8px"><span>损坏 / 违规扣减（元，无损坏填 0）</span>
        <input id="f_forf" type="number" min="0" max="${dep}" step="0.01" value="0" oninput="caDepPreview(${dep},this.value)"></label>
      <div class="ca-bk" style="margin-top:8px">
        <div class="ca-bk__row"><span>预计退还押金</span><b id="f_refv">¥${_money(dep)}</b></div>
        <div class="ca-bk__row"><span>订单实付（不随押金变化）</span><b>¥${_money(o.total)}</b></div>
      </div>
      <label class="ca-field" style="margin-top:8px"><span>退房备注（可选，如损坏说明）</span><input id="f_note" type="text" placeholder="损坏情况 / 处理说明"></label>
      <div class="ca-form__hint">例：预交押金 ¥400，损坏扣减 ¥200，则退还顾客 ¥200。订单金额不参与押金抵扣。</div>
    </div></div>`,
    foot:`<button class="btn ghost" type="button" data-cancel>取消</button><button class="btn" type="button" data-ok>办理退房</button>`});
  ov.querySelector('[data-cancel]').onclick=()=>ov.uxClose();
  ov.querySelector('[data-ok]').onclick=async()=>{
    const forf=Math.max(0,Math.min(dep,Number(ov.querySelector('#f_forf').value||0)));
    const note=String(ov.querySelector('#f_note').value||'').trim();
    const okc=await showConfirm({title:'办理退房',message:`押金 ¥${_money(dep)}：扣减 ¥${_money(forf)}，退还 ¥${_money(dep-forf)}。确定完成退房？`,danger:forf>0});
    if(!okc)return;
    try{
      const r=await api(`/api/club/${CLUB}/camp-orders/${id}/checkout`,{method:'PATCH',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({depositForfeit:forf,note})});
      ov.uxClose();toast(`已退房 · 扣减 ¥${_money(r.depositForfeit||0)} · 退还 ¥${_money(r.depositRefunded||0)}`);
      await _campAfterFulfil();
    }catch(e){showAlert({title:'操作失败',message:e.message||'请重试'})}
  };
};
window.caOrderSearch=v=>caSearch(v);

/* ===================== 营地会员权益（v3，复用原活动会员体系） ===================== */
const CA_BENEFIT_ITEMS=[
  ['memberDiscountEnabled','会员等级折扣','营位 / 租赁 / 商品按会员等级的活动折扣立减'],
  ['pointsEnabled','积分抵用','允许使用活动积分按「X 分 = ¥1」抵扣营地商品'],
  ['voucherEnabled','优惠券','营地商品可使用活动券池中的可用券'],
  ['earnPointsEnabled','消费送积分','营地订单支付成功后按活动口径发放积分']
];
async function loadCampBenefits(){
  const box=$('#campPane');if(!box)return;
  try{CAMP_BENEFITS=await api(`/api/club/${CLUB}/camp-benefits`,{cache:'no-store'})||{};}
  catch(e){box.innerHTML=`<div class="ca-empty">读取失败：${esc(e.message||'')}</div>`;return;}
  const sw=CA_BENEFIT_ITEMS.map(([k,t,d])=>`<label class="ca-sw ${CAMP_BENEFITS[k]?'on':''}" data-cb="${k}">
      <input type="checkbox" data-cb="${k}" ${CAMP_BENEFITS[k]?'checked':''} onchange="caBenefitToggle('${k}',this.checked)">
      <span class="ca-sw__main"><span class="ca-sw__t">${t}</span><span class="ca-sw__s">${d}</span></span>
      <span class="ca-sw__track"></span></label>`).join('');
  box.innerHTML=`<div class="ca-card"><div class="ca-card__head"><div>
      <div class="ca-card__t">营地会员权益</div>
      <div class="ca-card__s">营地里的「房间 / 营位、租用装备、小站商品」全部适用原活动会员体系：会员等级折扣、积分抵用、优惠券与消费送积分共用同一套规则与账本，无需重复配置。</div></div></div>
    <div class="ca-sw-grid" id="caBenefitGrid">${sw}</div>
    <label class="ca-field" style="max-width:320px;margin-top:16px"><span>活动积分最多可抵扣订单比例（%）</span>
      <input id="caBenefitPercent" type="number" min="0" max="100" step="1" value="${Number(CAMP_BENEFITS.clubPointsMaxDiscountPercent||100)}"></label>
    <div class="ca-form__hint" style="margin-top:8px">设为 100 表示不额外限制；押金始终不参与折扣与积分抵扣。关闭某项后，C 端确认订单页会实时隐藏对应权益。</div>
    <div style="margin-top:16px;display:flex;gap:10px;align-items:center">
      <button class="ca-btn" type="button" onclick="saveCampBenefits()">保存会员权益</button>
      <span id="caBenefitTip" style="font-size:11.5px;color:#8a9a90"></span></div></div>`;
}
window.caBenefitToggle=function(k,on){
  if(!CAMP_BENEFITS)CAMP_BENEFITS={};
  CAMP_BENEFITS[k]=!!on;
  document.querySelectorAll('#caBenefitGrid .ca-sw').forEach(l=>{
    const key=l.getAttribute('data-cb');l.classList.toggle('on',!!CAMP_BENEFITS[key]);
    const i=l.querySelector('input');if(i&&key!==k)i.checked=!!CAMP_BENEFITS[key];
  });
};
window.saveCampBenefits=async function(){
  if(!CAMP_BENEFITS)return;
  const tip=$('#caBenefitTip');if(tip)tip.textContent='';
  const body={};
  CA_BENEFIT_ITEMS.forEach(([k])=>body[k]=!!CAMP_BENEFITS[k]);
  body.clubPointsMaxDiscountPercent=Math.max(0,Math.min(100,Number(($('#caBenefitPercent')||{}).value||100)));
  try{
    CAMP_BENEFITS=await api(`/api/club/${CLUB}/camp-benefits`,{method:'PATCH',
      headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    if(tip)tip.textContent='已保存 ✓';toast('营地会员权益已保存，C 端报价即时生效');
    await loadCampBenefits();
  }catch(e){showAlert({title:'保存失败',message:e.message||'请重试'})}
};
