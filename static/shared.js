const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
/* 当前打开的是哪一端。**唯一的权威判据** —— ux/*.js 过去各自写
   `location.pathname.startsWith('/club')`，但后端 `/` 与 `/club` 服务的是同一份
   club/index.html（见 app.py 的 root()），从根路径打开时那些守卫全部判假：
   整个 workflows-club.js 不执行，quickAddOccurrence 等业务动作函数全是 undefined，
   用户点「＋ 添加团期」只得到一个 ReferenceError（页面毫无反应）。
   所以把「根路径 = 俱乐部端」这条事实收在这里，各处一律引用它。 */
function uxPage(){
  const p=location.pathname;
  if(p.startsWith('/platform'))return 'platform';
  if(p.startsWith('/web'))return 'web';
  if(p.startsWith('/leader'))return 'leader';
  if(p.startsWith('/club')||p==='/'||p==='')return 'club';
  return 'other';
}
function clubosCookie(name){return document.cookie.split('; ').find(x=>x.startsWith(name+'='))?.split('=').slice(1).join('=')||''}
/* ===== 图片加载兜底（四端共用，一处覆盖全部 <img>）=====================
   模板里手写 onerror 必然有漏网的：web.js 的瀑布流卡片（feedCard）就是
   「有 cover 就只输出 <img>」——图 404 时整块留白，既不显示占位、也不打
   is-fallback，线上只要有一张图被删/换名，C 端首页与活动页就是一片空白。
   同文件 .w-cat__pic 那处是补过 onerror 的，两套写法并存说明靠人记靠不住。
   error 事件不冒泡、但在捕获阶段能看到 —— 所以在 document 上挂捕获监听器：
   给父容器打 is-fallback（露出模板本来就有的底层占位），再把坏图摘掉。
   已有 onerror 的模板不受影响（它们先执行，这里只兜没人管的那些）。 */
document.addEventListener('error',e=>{
  const el=e.target;
  if(!(el instanceof HTMLImageElement))return;
  if(el.dataset.imgFallback)return;
  el.dataset.imgFallback='1';
  const box=el.parentElement;
  if(box)box.classList.add('is-fallback');
  if(el.parentNode)el.remove();
},true);
/* ===== 写操作防重复提交（在 api() 层统一兜底，覆盖全部调用点，无需改调用方）=====
   - 在途去重：同一写请求（方法+URL+body）在途时复用同一 Promise，不会向服务端发第二次。
   - 成功重放：成功后 WRITE_REPLAY_MS 内再次发起相同请求，直接返回上次结果 → 拦「快速连击」。
   - 失败不缓存：请求失败后允许立即重试（不会把失败结果重放给用户）。
   - 文件上传（FormData）不参与去重：其 body 无法稳定序列化，去重可能把 A 文件的结果串给 B 文件。
   注意：唯一键不含 headers；如需绕过（同一请求确实要连着发两次）可在 opt 上传 allowRepeat:true。 */
const WRITE_METHODS=['POST','PUT','PATCH','DELETE'];
const WRITE_REPLAY_MS=700;
const _writeInflight=new Map();   // key -> Promise
const _writeRecent=new Map();     // key -> {at,value}
function _writeKey(url,opt){
  const m=String(opt.method||'GET').toUpperCase();
  if(!WRITE_METHODS.includes(m)||opt.allowRepeat)return null;
  const b=opt.body;
  if(b instanceof FormData)return null;
  let bs='';
  if(b!=null){if(typeof b==='string')bs=b;else{try{bs=JSON.stringify(b)}catch{return null}}}
  return m+' '+url+' '+bs;
}
/* ===== 写操作按钮可见反馈（busy / disabled）=====
   api() 已能保证"不重复提交"，但用户点了写按钮仍看不出是否已响应。这里把「点击来源」与
   「真正发出的写请求」关联起来：只有当写请求确实发出时，才给该控件加 .is-busy + disabled，
   并记下原 disabled（业务上本就禁用的情况），请求结束（成功或失败）后原样恢复。
   因为只在写请求发出时才附加，纯读操作（打开详情、切 tab）点下去不会闪一下 disabled。
   覆盖全部 onclick 调用点，无需改调用方。 */
let _clickTrigger=null,_clickTriggerAt=0;
document.addEventListener('click',e=>{
  const t=e.target&&e.target.closest?e.target.closest('button,.btn,[onclick]'):null;
  if(!t||t.disabled){_clickTrigger=null;return}
  _clickTrigger=t;_clickTriggerAt=Date.now();
},true);   // 捕获阶段：先于元素自身的 onclick 记录点击来源
function _claimWriteTrigger(){
  const el=_clickTrigger;_clickTrigger=null;
  if(!el)return null;
  if(Date.now()-_clickTriggerAt>8000)return null;   // 旧点击（如填表单填太久）不再认领
  return el;
}
function uxBusyOn(el){
  if(!el||!el.isConnected)return null;
  const st={el,disabled:el.disabled};
  el.classList.add('is-busy');el.setAttribute('aria-busy','true');
  if('disabled' in el)el.disabled=true;
  return st;
}
function uxBusyOff(st){
  if(!st)return;const el=st.el;
  el.classList.remove('is-busy');el.removeAttribute('aria-busy');
  if(!el.isConnected)return;                       // 已从 DOM 移除（如成功关弹窗）则不动
  // 只回滚「由我们禁用」的情况。若按钮本来就 disabled（业务按自己的条件禁用的，比如余额不足时
  // 置灰的下单按钮），它何时恢复由业务代码决定——我们一律不碰，避免把业务刚恢复的按钮又按回禁用。
  if('disabled' in el&&!st.disabled)el.disabled=false;
}
/* ===== 写请求活跃计数：让「提交/确认」类弹窗把反馈保持到请求落定 =====
   提交类弹窗（shared.js 的 showForm/showConfirm、ux/clubos-ux.js 的 uxForm/uxConfirm）过去在
   被点击的同一帧就关掉弹窗，用户看不到任何"已提交"反馈；而且弹窗一关，紧随其后的写请求就再没有
   可以挂 busy 的控件。现在改为：点提交/确认后保留弹窗、把该按钮置 busy 并禁用取消，等写请求
   全部落定（或超时 cap）再撤。 */
let _writesPending=0;const _idleWaiters=[];
function _writeBegin(){_writesPending++}
function _writeEnd(){
  _writesPending=Math.max(0,_writesPending-1);
  if(!_writesPending)_idleWaiters.splice(0).forEach(f=>f());
}
function _whenWritesIdle({grace=150,cap=8000}={}){
  return new Promise(res=>{
    let settled=false;const finish=()=>{if(settled)return;settled=true;res()};
    const capT=setTimeout(finish,cap);const t0=Date.now();
    const check=()=>{
      if(Date.now()-t0<grace){setTimeout(check,Math.max(grace-(Date.now()-t0),20));return}  // 给调用方发起写请求留出时间
      if(!_writesPending){clearTimeout(capT);return finish()}
      _idleWaiters.push(()=>{clearTimeout(capT);finish()});
    };
    setTimeout(check,0);
  });
}
/* 保留弹窗直到写请求全部落定。after 用于「延迟拆除」的弹窗（如 uxForm 需要先恢复 body 滚动、
   归还焦点），默认直接 remove。取消按钮的类名各弹窗实现不统一（data-cancel / .ux-cancel / .x），
   这里一起禁用，避免请求在途时被关掉。 */
function _holdDialogUntilIdle(ov,btn,after){
  uxBusyOn(btn);
  for(const c of ov.querySelectorAll('[data-cancel],.ux-cancel,.x'))c.disabled=true;
  _whenWritesIdle().then(()=>{if(!ov.isConnected)return;(after||(()=>ov.remove()))()});
}
/* ===== 流程级锁：一个业务流程里连着发多条写请求时用 =====
   api() 的去重只保证「单条请求」不重复；报名与装备下单是「建单 → 支付 → 查单 → 收据 → 刷新」
   串起来的多请求流程。用户连点时，即便每条请求都被去重，流程本身仍会整跑两遍：弹出两个收款码、
   两张收据、跳两次页面。uxFlow 兜住这一段，调用方不必再自建 boolean 锁：
     · 同名流程在执行期间再次触发 → 立刻返回 null，不进入 fn；
     · 复用写操作那套按钮反馈（.is-busy + disabled），从流程开始一直保持到流程结束，
       而不是只在其中某一条请求在途时闪一下；
     · 结束时按「只回滚自己禁用的」规则还原，不夺业务代码对按钮的控制权。
   注意：它不计入 _writesPending —— 计数是给「弹窗保持到请求落定」用的，若把整个流程（含最长
   90 秒的收款码轮询）算成未落定，会把上层弹窗拖到 8 秒上限才关。 */
const _flowLocks=new Set();
function uxFlow(name,fn){
  if(_flowLocks.has(name))return Promise.resolve(null);
  _flowLocks.add(name);
  const busy=uxBusyOn(_claimWriteTrigger());
  return (async()=>{try{return await fn()}finally{_flowLocks.delete(name);uxBusyOff(busy)}})();
}
/* 把后端错误体归一成一句人能读的话。
   ★ 为什么必须在这里归一，而不是让每个catch 自己处理：
   FastAPI 的 `detail` **不一定是字符串** ——
     · `HTTPException(409,'xx')` → `'xx'`（正常）；
     · **请求体校验失败 422 → `detail` 是数组** `[{loc,msg,type},…]`；
     · 少数校验器/中间件会回 `detail:{msg:…}` 或 `detail:{error:…}`。
   旧代码直接 `new Error(d.detail)`，遇到数组/对象会被强制 String() →
   顾客看到 `[object Object][object Object]`（用户 2026-10-06 截图实证：
   C 端点「补资料」即撞此坑）。edPlain 虽能兜住不吐 [object Object]，
   但会把 loc/msg/type 三个键的值全拼出来，仍然不是能读的话，
   所以这里显式按形状取msg、并把字段名中文化。 */
function apiErrorText(detail,status){
  const fallback='请求失败'+(status?`（${status}）`:'');
  if(detail==null)return fallback;
  if(typeof detail==='string')return detail.trim()||fallback;
  // 422 校验错误数组：取每条的 msg，并带上中文字段名
  if(Array.isArray(detail)){
    const names={idType:'证件类型',idNumber:'证件号码',emergencyContactName:'紧急联系人',
      emergencyContactPhone:'紧急联系人电话',name:'姓名',phone:'手机号',password:'密码',
      email:'邮箱',amount:'金额',price:'价格',quantity:'数量',voucherCodes:'福利券码',reason:'原因'};
    const parts=detail.map(x=>{
      if(x==null)return'';
      if(typeof x==='string')return x;
      const loc=Array.isArray(x.loc)?x.loc.filter(k=>k!=='body'&&k!=='query'&&k!=='path'):[];
      const field=loc.length?names[String(loc[loc.length-1])]||String(loc[loc.length-1]):'';
      const msg=x.msg||x.message||x.detail||'';
      let text=typeof msg==='string'?msg:'';
      /* FastAPI/pydantic 的 msg 是英文（Field required / Input should be a valid integer…）。
         顾客看英文校验提示等于没提示，按 type + 常见 msg 前缀翻成中文；
         翻不出来就保留原文（总比 [object Object] 强）。 */
      if(text)text=apiMsgCn(text,x.type);
      if(!text)return '';
      return field?`${field}：${text}`:text;
    }).filter(Boolean);
    return parts.length?parts.join('；'):fallback;
  }
  if(typeof detail==='object'){
    const msg=detail.msg||detail.message||detail.error||detail.reason;
    if(typeof msg==='string'&&msg.trim())return apiMsgCn(msg.trim(),'');
  }
  return fallback;
}
/* 校验错误英文 → 中文。命中不了就原样返回，不做猜测式翻译。 */
function apiMsgCn(text,type){
  const t=String(text||'');
  const exact={'Field required':'不能为空','missing':'不能为空',
    'Input should be a valid integer':'请填整数','Input should be a valid number':'请填数字',
    'Input should be a valid string':'请填文本','Input should be a valid list':'格式不正确',
    'Input should be a valid dictionary':'格式不正确','value is not a valid email':'邮箱格式不正确',
    'Input should be a valid boolean':'请填是/否','string too short':'内容太短','string too long':'内容太长'};
  if(exact[t])return exact[t];
  let m=t;
  m=m.replace(/^Field required$/,'不能为空');
  m=m.replace(/^Input should be a valid (\w+).*$/,(s,g)=>exact['Input should be a valid '+g]||'格式不正确');
  m=m.replace(/^Value error,\s*/,'参数错误：');
  // 已被上面规则处理过的（仍是英文原文）保持不变
  return m;
}
async function api(url,opt={}){
  const key=_writeKey(url,opt);
  if(key){
    const inflight=_writeInflight.get(key);
    if(inflight)return inflight;                                   // 在途 → 复用，不再发第二次
    const recent=_writeRecent.get(key);
    if(recent&&Date.now()-recent.at<WRITE_REPLAY_MS)return recent.value;  // 刚成功过 → 拦连击
  }
  const isWrite=WRITE_METHODS.includes(String(opt.method||'GET').toUpperCase());
  const busy=isWrite?uxBusyOn(_claimWriteTrigger()):null;
  const run=(async()=>{
    if(isWrite)_writeBegin();
    try{
      opt.headers=new Headers(opt.headers||{});
      /* 托管网关会剥离 Cookie/Authorization，会话靠无状态 token 穿透：从 localStorage
         读出登录后保存的签名 token，用 X-ClubOS-Token 头携带（小程序同款载体）。 */
      let _tok='';try{_tok=localStorage.getItem('clubos_token')||''}catch(e){}
      if(_tok&&!opt.headers.has('X-ClubOS-Token'))opt.headers.set('X-ClubOS-Token',_tok);
      if(!['GET','HEAD'].includes((opt.method||'GET').toUpperCase())){
        const csrf=clubosCookie('clubos_csrf');if(csrf)opt.headers.set('X-ClubOS-CSRF',decodeURIComponent(csrf));
      }
      const r=await fetch(url,{credentials:'same-origin',...opt});
      let d;try{d=await r.json()}catch{d={}}
      /* 401 回登录页必须保留 sharecode，否则网关对新会话直接 403，老板被挡在登录页外。 */
      if(r.status===401 && location.pathname!='/login'){
        const _sc=new URLSearchParams(location.search).get('sharecode');
        location.href='/login'+(_sc?('?sharecode='+encodeURIComponent(_sc)):'');try{localStorage.removeItem('clubos_token')}catch(e){};throw new Error('请先登录')
      }
      if(!r.ok)throw new Error(apiErrorText(d&&d.detail,r.status));return d
    }finally{if(isWrite)_writeEnd()}
  })();
  if(busy)run.then(()=>uxBusyOff(busy),()=>uxBusyOff(busy));
  if(key){
    _writeInflight.set(key,run);
    run.then(v=>{_writeRecent.set(key,{at:Date.now(),value:v})},()=>{})   // 只缓存成功结果
       .then(()=>{if(_writeInflight.get(key)===run)_writeInflight.delete(key)});
  }
  return run;
}
/* ── 身份证件：类型清单 + 号码校验（四端共用）───────────────────────────────
   C 端报名表单与「我的订单 · 补资料」共用同一份清单、同一套校验；
   后端 clubos_domain/participants.py 有一份等价实现（ID_TYPES / id_number_error），
   两边规则必须一起改，否则会出现「前端放过、后端 409 打回」的体验裂缝。

   为什么类型必须是选单而不是手打：这份资料是拿去投保与实名出行的，
   自由文本会写出「身份証」「身份证/护照」这种没法进保单的值；
   号码错一位，保险公司在出险时才退件，那时已经来不及了。

   校验刻意分两档（宁松勿严，别把真实证件挡在门外）：
   · 身份证 / 居住证 —— 有法定校验位，18 位必须过 MOD 11-2（15 位老证只查格式）；
   · 其余证件 —— 各国/各证种编号规则并不统一，只校验字符集与长度区间。 */
const ID_TYPES=[
  {v:'身份证',label:'居民身份证',re:/^(\d{15}|\d{17}[\dXx])$/,chk:1,ph:'18 位，末位可为 X'},
  {v:'护照',label:'护照',re:/^[A-Za-z0-9]{5,18}$/,ph:'字母或数字，5-18 位'},
  {v:'港澳居民来往内地通行证',label:'港澳居民来往内地通行证（回乡证）',re:/^[A-Za-z0-9]{8,12}$/,ph:'如 H12345678'},
  {v:'台湾居民来往大陆通行证',label:'台湾居民来往大陆通行证（台胞证）',re:/^[A-Za-z0-9]{8,12}$/,ph:'8 位数字或字母+数字'},
  {v:'大陆居民往来港澳通行证',label:'大陆居民往来港澳通行证',re:/^[A-Za-z0-9]{8,12}$/,ph:'如 C12345678'},
  {v:'大陆居民往来台湾通行证',label:'大陆居民往来台湾通行证',re:/^[A-Za-z0-9]{8,12}$/,ph:'如 T12345678'},
  {v:'港澳台居民居住证',label:'港澳/台湾居民居住证',re:/^(\d{15}|\d{17}[\dXx])$/,chk:1,ph:'18 位，末位可为 X'},
  {v:'外国人永久居留身份证',label:'外国人永久居留身份证',re:/^[A-Za-z0-9]{10,18}$/,ph:'如 ABC123456789012'},
  {v:'军官证',label:'军官证',re:/^[\u4e00-\u9fa5A-Za-z0-9\-]{4,20}$/,ph:'证件上的完整编号'},
  {v:'士兵证',label:'士兵证',re:/^[\u4e00-\u9fa5A-Za-z0-9\-]{4,20}$/,ph:'证件上的完整编号'},
  {v:'出生医学证明',label:'出生医学证明（未满 16 周岁）',re:/^[A-Za-z0-9]{10,12}$/,ph:'1 位字母 + 9 位数字'},
  {v:'其他证件',label:'其他证件',re:/^[A-Za-z0-9\-\/]{4,25}$/,ph:'证件上的完整编号'}
];
function idTypeLabel(v){const t=ID_TYPES.find(x=>x.v===v);return t?t.label:(v||'')}
function idTypeOptionsHtml(sel){
  const cur=sel||'';
  return '<option value=""'+(cur?'':' selected')+'>请选择证件类型</option>'
    +ID_TYPES.map(t=>`<option value="${esc(t.v)}"${t.v===cur?' selected':''}>${esc(t.label)}</option>`).join('');
}
function idTypePlaceholder(v){const t=ID_TYPES.find(x=>x.v===v);return t?t.ph:'证件上的完整编号'}
/* 居民身份证校验位：GB 11643-1999（ISO 7064 MOD 11-2）。
   返回空串＝通过；否则返回一句能直接 toast 给顾客看的话。 */
const _ID_W=[7,9,10,5,8,4,2,1,6,3,7,9,10,5,8,4,2],_ID_C='10X98765432';
function idNumberError(type,value){
  const no=String(value||'').trim();
  if(!no)return '请填写证件号码';
  const t=ID_TYPES.find(x=>x.v===type);
  if(!t)return '请选择证件类型';
  if(!t.re.test(no))return `证件号码格式不正确（${t.label}：${t.ph}）`;
  if(t.chk&&no.length===18){
    let sum=0;for(let i=0;i<17;i++)sum+=Number(no[i])*_ID_W[i];
    if(_ID_C[sum%11]!==no[17].toUpperCase())return '身份证号码校验位不正确，请核对后重新填写';
  }
  return '';
}
function money(n){return '¥'+Number(n||0).toLocaleString('zh-CN',{maximumFractionDigits:2})}
/* 活动价显示：成本为 0 / 缺失 / 被标记为待定时，一律显示「价格待定」，绝不把成本底价当售价露出。
   `pending` 由后端在「活动来自成本表」时打上（priceFrom='pending'）；即便没有该标记，
   只要价格不是正数也按待定处理 —— 兜底防住库里残留的成本价。
   unit 是价格单位（如 "/人"），普通商品/订单价请不要走这里（它们永远是真售价）。 */
function pricePending(p,opts){opts=opts||{};return opts.pending||!(Number(p)>0)}
function priceHtml(p,opts){opts=opts||{};
  if(pricePending(p,opts))return '<span class="price-pending">价格待定</span>';
  const unit=opts.unit||'';return money(p)+(unit?`<em>${unit}</em>`:'');}
function dateText(s){return s||'待定'}
function navInit(){$$('.nav button[data-view]').forEach(b=>b.onclick=()=>{$$('.nav button').forEach(x=>x.classList.remove('active'));b.classList.add('active');$$('.view').forEach(v=>v.classList.remove('active'));$('#'+b.dataset.view)?.classList.add('active');if(window.onView)window.onView(b.dataset.view)});$$('.nav-group__head').forEach(h=>h.onclick=()=>h.closest('.nav-group')?.classList.toggle('is-collapsed'));}
/* 页面内 .modal（如 club 端 AI 发活动）也接同一套会话：Esc 关闭、焦点进入并圈闭、
   关闭后归还焦点、锁背景滚动。之前 modal() 只是 classList.toggle，键盘用户打开后
   焦点仍留在页面上、Esc 也关不掉。 */
const _uxModalSessions=new Map();
function modal(id,on=true){
  const el=$('#'+id);if(!el)return;
  const show=on!==false;
  el.classList.toggle('show',show);
  const live=_uxModalSessions.get(id);
  if(!show){if(live){live.release();_uxModalSessions.delete(id)}return}
  if(live)return;
  const head=el.querySelector('h2');
  if(head&&!head.id){head.id='uxm-title-'+id;el.setAttribute('aria-labelledby',head.id)}
  if(!el.hasAttribute('tabindex'))el.tabIndex=-1;
  _uxModalSessions.set(id,uxDialogSession(el,{onEscape:()=>modal(id,false),initialFocus:'textarea,input:not([type=file]),select'}));
}
/* P2-6：club 端 index.html 有 4 处 inline onclick="modal(...)"，此前只靠「顶层 function
   隐式全局」生效。一旦 shared.js 被包进 IIFE 就会整片失效，显式导出并纳入静态护栏。 */
window.modal=modal;
/* toast 是全站最后一道文案出口（uxTask / 各 catch 都往这里塞 e.message）。
   任何非字符串进来都先归一 —— 用户截图实锤过 `[object Object][object Object]`：
   根因是 api() 把 FastAPI 的数组 detail 直接交给 new Error()。这里再兜一次，
   保证「点任何按钮都不会弹出看不懂的东西」。 */
function toast(msg){
  let s=(typeof msg==='string')?msg:(msg==null?'':apiErrorText(msg));
  if(!s.trim())s='操作未完成';
  /* 归一后仍可能过长（数组拼接时），截断避免撑破移动端toast */
  if(s.length>160)s=s.slice(0,160)+'…';
  let el=document.createElement('div');el.textContent=s;el.className='toast';document.body.appendChild(el);setTimeout(()=>el.remove(),2400)}
/* 数据加载失败的统一错误态：把残留骨架换成明确提示 + 重试入口。
   各端很多加载函数此前没有 try/catch，接口一旦报错就永远停在骨架，用户无从判断是网络还是系统问题。 */
function loaderError(sel,e,tip){
  const box=document.querySelector(sel); if(!box)return;
  box.innerHTML='<div class="notice warn">'+(tip||'加载失败')+'：'+esc((e&&e.message)||e||'未知错误')
    +'<div class="sub" style="margin-top:8px"><button class="btn ghost" type="button" onclick="location.reload()">刷新重试</button></div></div>';
}
/* ★ 全站文本渲染的总闸门。真模型给对象/数组时 String() 会得到 "[object Object]"，
   直接印到顾客眼前（2026-10-03 实锤）。所有文案最终都要过这里，所以**在这一层一次性收口**：
   对象/数组先经 edPlain() 归一成纯文本再转义。标量输入的行为完全不变。 */
function esc(v=''){
  if(v!=null&&typeof v==='object')v=edPlain(v);
  return String(v).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}
function mediaMap(master){let m={};for(const x of master?.media||[]){if(typeof x==='string'){if(x)m[x]=m[x]||{ref:x};continue}if(x?.ref)m[x.ref]=x}return m}
function resolvedRefs(refs,map){return (refs||[]).filter(r=>r&&map[r]&&map[r].url)}
/* 链接来源的整段设计图（2026-10-29 用户对照原产品实锤）：秀米等推文链接抓下来的图，
   很多是原页面的「整段设计成品」——标题字效 + 摄影 + 配色在图里融为一体（790 宽竖长图）。
   这种图进 4:3 / 1:1 网格被 object-fit:cover 拦腰裁断，原设计就全毁了。
   判定：来自 /link/ 抓取目录即按原产品的方式呈现——通栏、原始比例、完整显示。 */
function isSectionArt(x){const u=String(x?.url||'');if(!u.includes('/link/'))return false;
  const w=+x?.width||0;return !w||w>=400}
function mediaHtml(ref,map,cls=''){const x=map[ref];if(!x?.url)return `<div class="editorial-media missing ${cls}"><span>${esc(ref||'image')}</span></div>`;return `<figure class="editorial-media${isSectionArt(x)?' nat':''} ${cls}"><img src="${esc(x.url)}" alt="" loading="lazy"></figure>`}
/* ★ PEAKTRACE 合成图头图裁切（2026-11-04 用户报「头图不对」实锤修法）。
   官网商品图是「多视图合成图」（正面/背面/细节拼一张，还印着 FRONT/BACK 字样），
   每件商品带 catalog_view=[srcW,srcH,cropX,cropY,cropW,cropH]，官网用 SVG viewBox
   只露头图那一张；ClubOS 曾把整张合成图直接当头图，列表里就是一小块拼贴。
   此 helper 完全复刻官网裁切：view 合法时出 <svg viewBox="cx cy cw ch"> + 全尺寸
   <image>（preserveAspectRatio="xMidYMid slice" ≈ object-fit:cover），否则退回
   普通 <img>。svg 必须带 w-cropimg 类 —— 各容器的裸 svg 选择器是占位图标的样式
   （44px/26px 描边袋图标），不挂类会被它打回原形（见 web.css）。 */
/* ── #877 商品图「坏链不空白」兜底（2026-11-13 全面测试 P1）────────────────
   线上 14 个装备商品的图片字段外链到受 sharecode 保护的上游站点，抽测全部 403；
   prodImgHtml 又把它渲染成 SVG <image>（没有失败处理），商城 10 张主视觉全空白
   并产生 10 个未处理 error 事件。修法两层：
   ① 已确认不可达的外链域名直接降级到本站内置占位图（连请求都不发，error 归零）；
   ② document 捕获阶段统一兜底任意 <img> / SVG <image> 的加载失败，
      覆盖 web.js 里那些直接 esc(u) 拼 <img>、不经过 prodImgHtml 的调用点。
   占位图是极简深绿山脊，无文字堆砌、无装饰边框，与整站视觉一致。 */
window.WIMG_PLACEHOLDER='/static/web/gear-placeholder.svg?v=20261113a';
window.WIMG_BAD_HOSTS=/peaktrace-h5\.app\.workbuddy\.host/i;
window.wImgSrc=function(src){
  const s=String(src||'').trim();
  if(!s)return '';
  if(/^(data:|blob:|\/|\.{1,2}\/)/i.test(s))return s;
  if(/^https?:/i.test(s)){
    try{
      const u=new URL(s,location.href);
      if(u.host===location.host)return s;
      if(window.WIMG_BAD_HOSTS.test(u.host))return window.WIMG_PLACEHOLDER;
    }catch(e){return window.WIMG_PLACEHOLDER}
  }
  return s;
};
(function(){
  if(window.__wImgFallbackBound)return;window.__wImgFallbackBound=true;
  document.addEventListener('error',function(e){
    const t=e.target;
    if(!t||!/^(IMG|IMAGE)$/i.test(t.tagName||''))return;
    if(t.getAttribute&&t.getAttribute('data-wimg-fb'))return;
    const ph=window.WIMG_PLACEHOLDER;
    try{t.setAttribute('data-wimg-fb','1')}catch(_){}
    if(String(t.tagName).toUpperCase()==='IMAGE'){
      try{
        t.setAttribute('href',ph);
        t.setAttributeNS('http://www.w3.org/1999/xlink','xlink:href',ph);
        if(t.ownerSVGElement)t.ownerSVGElement.setAttribute('preserveAspectRatio','xMidYMid meet');
      }catch(_){}
    }else{
      t.src=ph;if(t.classList)t.classList.add('w-img-fallback');
    }
  },true);
})();
window.prodImgHtml=function(src,view,cls='',alt=''){
  src=window.wImgSrc(src);
  if(!src)return '';
  let v=view;
  if(typeof v==='string'){try{v=JSON.parse(v)}catch(e){v=null}}
  if(Array.isArray(v)&&v.length===6&&v.every(n=>Number.isFinite(n))){
    const sw=v[0],sh=v[1],cx=v[2],cy=v[3],cw=v[4],ch=v[5];
    if(sw>0&&sh>0&&cw>0&&ch>0&&cx>=0&&cy>=0&&cx+cw<=sw+0.5&&cy+ch<=sh+0.5){
      return `<svg class="w-cropimg ${cls}" viewBox="${cx} ${cy} ${cw} ${ch}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(alt)}"><image href="${esc(src)}" width="${sw}" height="${sh}"/></svg>`;
    }
  }
  return `<img class="${cls}" src="${esc(src)}" alt="${esc(alt)}" loading="lazy">`;
};
/* 把任意形状的值归一成**纯文本**，且任何形状都不许产出 "[object Object]"。
   真模型（通义千问等）输出的字段形状不稳定：同一处可能给字符串、字符串数组，
   也可能给对象数组（[{text:'…'},{para:'…'}]）。直接 String() 就会把
   "[object Object]" 印到页面上 —— 与 fees 嵌套对象是同一类洞（2026-10-03）。
   取字段的优先级按模型实测高频键排，取不到就递归把所有字符串值拼出来。 */
const ED_TEXT_KEYS=['text','content','desc','detail','description','value','para','p','item','title','body','summary','copy'];
function edPlain(v){
  if(v==null)return '';
  if(typeof v==='string')return v;
  if(typeof v==='number'||typeof v==='boolean')return String(v);
  if(Array.isArray(v))return v.map(edPlain).filter(Boolean).join('\n');
  if(typeof v==='object'){
    for(const k of ED_TEXT_KEYS){const s=v[k];if(typeof s==='string'&&s.trim())return s}
    return Object.keys(v).map(k=>edPlain(v[k])).filter(Boolean).join('\n');
  }
  return '';
}
/* 文案段落归一：真模型会把 body 写成数组或多句一段（\n 分隔）。过去整段 esc 进一个 <p>，
   编辑排版的多段节奏全部丢失（用户截图实锤「文字平铺没有吸引力」）。
   数组 → 逐段；字符串 → 按 \n 拆；空段丢弃；渲染不出任何段落就不输出。
   走 edPlain 归一：对象数组也能拆成正常段落，而不是 [object Object]。 */
function edParas(v){
  const raw=Array.isArray(v)?v.map(edPlain).join('\n'):edPlain(v);
  // 宣传正文不许以钟点区间开头（「14:20至15:00，…」像排班表）：分钟级安排在「详细行程」折叠区
  // 已完整呈现（2026-10-08 用户反馈）。只剥段落开头，不动句中时间；旧数据也会在这里被兜住。
  const clockRe=/^\d{1,2}[:：]\d{2}\s*[至到~～\-—–]\s*\d{1,2}[:：]\d{2}\s*[,，、：:]?\s*/;
  const arr=String(raw||'').split(/\n+/).map(s=>s.trim().replace(clockRe,'')).filter(Boolean);
  return arr.map(s=>`<p>${esc(s)}</p>`).join('');
}
/* ── 阶段二（2026-10-14）：详情宣传区「模型直出 HTML」的渲染 ──────────────────
   与长图同源：模型产出自包含 HTML，服务端已 sanitize 过（script、on*、javascript: 伪协议全剥），
   这里再剥一层同源白名单 + 走 sandbox iframe（无 allow-scripts → 即便漏网脚本也无法执行）。
   高度由 document 级 capture 监听在 iframe load 后量取。 */
function resolveMediaRefsHtml(html,mm){
  var t=String(html||'');
  /* 模型可能写双花括号 {{media:ref}} 或单花括号 {media:ref}；src 双引号 / 单引号均可。
     两种都要能救回成真实图片地址；ref 不在媒体清单里就整段删掉，不留裂图。
     ★ 2026-10-18 实坑：真模型直出的详情 HTML 用单花括号 + 单引号（src='{media:img_07}'），
     旧正则只认 {{media:ref}} + 双引号 src，于是这些 img 连「删占位符」都匹配不上、
     又因为 src 是单引号逃过末尾的 /src="/ 保留判定 → 整批图片被静默删光，详情页一片空白。 */
  t=t.replace(/\bsrc=(["'])\s*\{\{?\s*media\s*:\s*([A-Za-z0-9_-]+)\s*\}?\}\s*\1/gi,
    function(_,q,ref){var u=mm&&mm[ref]&&mm[ref].url;return u?('src="'+esc(u)+'"'):'';});
  /* 解析失败仍带占位符 / 没有 src 的 img → 整标签删，不留裂图与空白框 */
  t=t.replace(/<img\b[^>]*>/gi,function(tag){
    if(/\{\{?\s*media\s*:/.test(tag))return '';
    return /\bsrc=("|')/i.test(tag)?tag:'';
  });
  /* 不在 img 里的裸占位符（{media:ref} / {{media:ref}}）→ 直接删，不当成 URL */
  t=t.replace(/\{\{?\s*media\s*:\s*([A-Za-z0-9_-]+)\s*\}?\}/g,function(){return '';});
  return t;
}
function hardenPromoHtml(html){
  /* 只允许同源 / 数据 URL，外链与 javascript: 一律剥。★注意「相对路径」必须放行：
     详情里的照片 src 经 resolveMediaRefsHtml 解析后是 `/static/uploads/…`（相对同源），
     旧逻辑只认 http(s):// 与 data:image/，相对路径一路落到 return '' →
     照片 src 被整批剥空，promoHtmlDoc 再把无 src 的 <img> 删掉，页面只剩 <figcaption>
     图注、没有图（2026-10-18 用户截图实证「AI 详情还是只有文字」）。 */
  return String(html||'').replace(/(src|href)\s*=\s*(["'])([^"']*)\2/gi,function(whole,attr,q,val){
    var v=String(val||'').trim();
    if(!v)return '';
    if(/^data:image\//i.test(v))return whole;
    /* 带 scheme（http:/https:/javascript:/mailto:…）或协议相对 //host/…：只放行同源 http(s) */
    if(/^[a-z][a-z0-9+.-]*:/i.test(v)||/^\/\//.test(v)){
      if(/^(https?:)?\/\//i.test(v)){
        try{if(new URL(v,location.href).origin===location.origin)return whole;}catch(e){}
      }
      return '';
    }
    /* 其余全是相对路径（/static/uploads/…、./x、x.png）＝同源资源，保留 */
    return whole;
  });
}
function promoHtmlDoc(html){
  var body=hardenPromoHtml(html);
  /* 图片纯展示（2026-11-18）：往期照片只做场景示意，不配图注/照片解说。
     生成端已禁止 figcaption，这里在前端再兜一道——历史详情 / 漏网稿里残留的
     figcaption 与图注类名节点一并剥掉，图片本身与其它正文照常保留。 */
  body=body.replace(/<figcaption\b[^>]*>[\s\S]*?<\/figcaption\s*>/gi,'');
  body=body.replace(/<(p|div|span|small)\b[^>]*\bclass=["'][^"']*(figcaption|ed-cap-pill|ed-caption|rc-cap|ch-wx-caption)[^"']*["'][^>]*>[\s\S]*?<\/\1\s*>/gi,'');
  /* hardenPromoHtml 会把外链 / javascript: 的 src 剥成空，留下无 src 的 <img> → 当作裂图整标签删 */
  body=body.replace(/<img\b[^>]*>/gi,function(tag){return /\bsrc=["']/i.test(tag)?tag:'';});
  /* 模型声明了 --bg 却常忘给 body 上底色（2026-10-18 深色画册实测）→ 确定性补：
     从它的 <style> 里抽出第一个 --bg，直接注入基础样式，杜绝深色块之间漏白。 */
  var bg='';var m=String(body).match(/--bg\s*:\s*([^;}]+)/i);if(m)bg=m[1].trim();
  /* ★ 2026-10-26 堵「生成详情左右能拖 / 字图错排」的底座（用户截图实证）：
     模型直出的 promoHtml 是任意 CSS。只给 body 加 overflow-x:hidden 挡不住 —— iframe 真正的
     滚动容器是 <html>，body 裁不下时整篇仍能横向拖动；再加上 flex 行（例如 4 个大数字的
     .stat-row）子项默认 min-width:auto、缩不到内容以下，于是撑出右侧被裁断，视觉上就是
     「32008015 挤成一串 + 左边字被切」。这里从源头加三件事：
       ① html 与 body 一起锁死横向溢出（html 才是滚动容器）；
       ② *{min-width:0} 允许 flex/grid 子项收缩，不再被内容顶宽；
       ③ 媒体元素一律不超过容器宽，长英文/URL 允许断行（中文本来就能断）。 */
  return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">'
    +'<meta name="viewport" content="width=device-width,initial-scale=1">'
    +'<style>*{box-sizing:border-box;min-width:0}'
    +'html,body{margin:0;padding:0;background:transparent;width:100%;max-width:100%;overflow-x:hidden}'
    +(bg?'html{background:'+bg.replace(/[<"\']/g,'')+'}':'')
    +'body{width:100%;overflow-x:hidden;font-family:-apple-system,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}'
    +'img,figure,video,iframe,svg,table,pre{max-width:100%!important}'
    +'img{max-width:100%;height:auto;display:block}section{display:block}a{color:inherit}'
    /* 2026-11-05 契约兜底：AI 直出 HTML 里的 figcaption / 图注小字一律横排满宽，
       禁止被 grid 挤成窄列，也禁止胶囊圆角把中文折成竖条。主文档 blocks 模板
       的同类问题已在 shared.css 根治，这里管的是 iframe 内部。 */
    +'figcaption{display:block;width:100%;max-width:100%;white-space:normal;'
    +'overflow-wrap:break-word;line-height:1.7;font-size:12px;text-align:left}'
    +'p,li,blockquote,span{max-width:100%;overflow-wrap:break-word}'
    /* 2026-11-04 用户截图「边界留白太多」：模型常给顶层区块写 48~80px 横向内边距，
       390px 屏上等于左右各砍掉一指宽。窄屏统一收到 18px，深色块/配色等设计不动。 */
    +'@media(max-width:720px){body>section,body>div,body>article,body>header,body>footer{'
    +'padding-left:18px!important;padding-right:18px!important}'
    +'body>h1,body>h2,body>h3{overflow-wrap:break-word}}'
    +'</style></head><body>'
    +body+'</body></html>';
}
function escAttr(s){return String(s||'').replace(/&/g,'&amp;').replace(/"/g,'&quot;');}
function mountPromoHtml(html,mm){
  var doc=promoHtmlDoc(resolveMediaRefsHtml(html,mm));
  /* scrolling="no"：内容高度由 sizePromoIframe 按真实内容量出来写死，iframe 自己不需要滚动。
     关掉它是「详情不能左右移动」最硬的一道保险 —— 即便某块仍略宽，也只能被裁、不能拖动。 */
  return '<div class="ed-promo-html"><iframe sandbox="allow-same-origin" scrolling="no" referrerpolicy="no-referrer" '
    +'style="width:100%;border:0;display:block;background:transparent" '
    +'srcdoc="'+escAttr(doc)+'"></iframe></div>';
}
/* 阶段二：iframe 载入后量取内部高度，避免内容被裁切；图片晚到再补量一次。
   ★ 2026-10-18 加固（club 端宣传区在默认隐藏的 tab 里实测踩坑）：
   iframe 处于 display:none 容器时 scrollHeight=0，量出的高度是垃圾（24px），
   用户切到 tab 后没人再量 → 内容整页被裁。两层修复：
   ① ResizeObserver 盯 iframe 自身宽度：0 → 真实宽度（隐藏→可见 / 布局变化）就重量；
   ② 内部每张未完成的 <img> 挂一次性 load 补量（图片晚到撑高内容）。 */
function sizePromoIframe(ifr){
  try{var d=ifr.contentDocument;if(d&&d.body){ifr.style.height=(d.body.scrollHeight+16)+'px';
    setTimeout(function(){try{ifr.style.height=(d.body.scrollHeight+24)+'px';}catch(_){}},800);}}catch(_){}
}
/* ★ 2026-11-04 用户截图：AI 直出稿在手机里跑出「浅绿椭圆里两三个字一行」和
   「大数字贴着边框」。iframe 是独立文档，主文档的 @media/@container 一概管不到，
   自由 CSS 也没法用类名预判 —— 只能按**实测几何**归一：
     ① 圆角半径是百分比 / ≥60px 且装了成段文字 → 摊成正常圆角卡片，文字横排；
     ② 大号纯数字 → 补一层内边距、字号封顶，不再贴边。
   只在 ≤720px 生效；幂等（改过之后 radii 不再命中）。 */
function normalizePromoMobile(d,w){
  var vw=w.innerWidth||0;
  if(vw<=0||vw>720)return;
  var all=Array.prototype.slice.call(d.querySelectorAll('body *'));
  all.forEach(function(el){
    var cs;try{cs=w.getComputedStyle(el)}catch(_e){return}
    if(!cs||cs.display==='none')return;
    var r;try{r=el.getBoundingClientRect()}catch(_e){return}
    if(!r.width||!r.height)return;
    var txt=(el.textContent||'').trim();
    var br=String(cs.borderRadius||'');
    var isRound=/%/.test(br)||(parseFloat(br)>=60);
    if(isRound&&txt.length>=10&&r.width<vw*0.86&&(r.height>r.width*1.15||r.width<240)){
      var fix={'border-radius':'16px','width':'auto','max-width':'100%','min-width':'0',
               'height':'auto','min-height':'0','aspect-ratio':'auto','padding':'20px 18px',
               'display':'block','white-space':'normal','text-align':'left',
               'overflow-wrap':'break-word','box-sizing':'border-box'};
      Object.keys(fix).forEach(function(k){try{el.style.setProperty(k,fix[k],'important')}catch(_e){}});
      Array.prototype.slice.call(el.querySelectorAll('*')).forEach(function(t){
        if(t.children.length)return;
        var tc;try{tc=w.getComputedStyle(t)}catch(_e){return}
        if(parseFloat(tc.fontSize)<13)try{t.style.fontSize='14px'}catch(_e){}
      });
      return;
    }
    /* 2026-11-05 加固：模型还爱写「浅绿圆角引用块」装一整段中文，以及
       「圆形编号徽章」排在须知前面。这两类在窄 iframe 里就是截图里那种
       装饰卡片墙。判据保守：文字成段(>=40 字) + 有背景色/圆角 + 宽度占满，
       才把它摊成「上下发丝线 + 无底色」；短标签、真卡片一律不碰。 */
    if(txt.length>=40&&r.width>vw*0.6&&cs.backgroundColor&&
       cs.backgroundColor!=='rgba(0, 0, 0, 0)'&&cs.backgroundColor!=='transparent'){
      var rad=parseFloat(cs.borderRadius||'0')||0;
      if(rad>=8||/%/.test(String(cs.borderRadius||''))){
        try{
          el.style.setProperty('background','transparent','important');
          el.style.setProperty('border-radius','0','important');
          el.style.setProperty('border','0','important');
          el.style.setProperty('border-top','1px solid rgba(0,0,0,.09)','important');
          el.style.setProperty('border-bottom','1px solid rgba(0,0,0,.09)','important');
          el.style.setProperty('padding-left','0','important');
          el.style.setProperty('padding-right','0','important');
        }catch(_e){}
        return;
      }
    }
    if(el.children.length===0&&/^[0-9][0-9.,]*$/.test(txt)&&parseFloat(cs.fontSize)>=28){
      if(parseFloat(cs.fontSize)>42)el.style.fontSize='40px';
      var box=el.parentElement;
      if(box){
        var bcs;try{bcs=w.getComputedStyle(box)}catch(_e){return}
        if(parseFloat(bcs.paddingLeft||'0')<8){
          box.style.paddingLeft='14px';box.style.paddingRight='14px';
          box.style.paddingTop=Math.max(10,parseFloat(bcs.paddingTop||'0'))+'px';
          box.style.paddingBottom='12px';
        }
      }
    }
  });
}
/* ★ 2026-10-26 「装不下」的弹性行自己换行 + 统一缩字号（只处理真正溢出的行）。
   模型写 .stat-row{display:flex} + .num{font-size:72px}，4 个数字在 ~316px 的窄容器里必然溢出。
   做法：把该行 flex-wrap 打开、每个子项给 42% 的 basis 让它两两换行；再把「同一行里的大字号
   文字」按最紧的那一格**统一**缩小（避免 3200 缩了、8 还是 72px 的大小不一）。
   幂等：已经 wrap 过的行直接跳过；重复调用只在仍溢出时动作。非 flex / 纵向排列 / 正常排版的
   块一律不碰，避免把好版式改坏。 */
function fitPromoDoc(ifr){
  var d,w;try{d=ifr.contentDocument;w=ifr.contentWindow;}catch(_e){return}
  if(!d||!d.body||!w||!(w.innerWidth>0))return;
  try{normalizePromoMobile(d,w);}catch(_e){}
  var all=Array.prototype.slice.call(d.querySelectorAll('body *'));
  all.forEach(function(el){
    var cs;try{cs=w.getComputedStyle(el)}catch(_e){return}
    if(cs.display!=='flex'&&cs.display!=='inline-flex')return;
    if(String(cs.flexDirection||'').indexOf('column')===0)return;   /* 纵向列不按行处理 */
    if(cs.flexWrap==='wrap'||cs.flexWrap==='wrap-reverse')return;  /* 已归一过 */
    var ch=Array.prototype.slice.call(el.children);
    if(!ch.length)return;
    /* 溢出判定：容器自身超出，或任一子项的内容比子项宽（.stat 被 flex:1 压窄、.num 溢出它） */
    var overflow=el.clientWidth>0&&el.scrollWidth>el.clientWidth+1;
    if(!overflow)for(var k=0;k<ch.length;k++){if(ch[k].clientWidth>0&&ch[k].scrollWidth>ch[k].clientWidth+1){overflow=true;break;}}
    if(!overflow)return;
    el.style.flexWrap='wrap';
    ch.forEach(function(k){k.style.flex='1 1 42%';k.style.minWidth='0';});
    var minRatio=1,maxFs=0,leaves=[];
    ch.forEach(function(k){
      var kw=k.clientWidth;if(!kw)return;
      Array.prototype.slice.call(k.querySelectorAll('*')).forEach(function(t){
        if(t.children.length)return;
        var tx=(t.textContent||'').trim();if(!tx)return;
        var tcs;try{tcs=w.getComputedStyle(t)}catch(_e){return}
        var fs=parseFloat(tcs.fontSize)||0;
        var tw=Math.max(t.scrollWidth,Math.ceil(t.getBoundingClientRect().width||0));
        if(tw>kw+1)minRatio=Math.min(minRatio,kw/tw);
        if(fs>maxFs)maxFs=fs;
        leaves.push({t:t,fs:fs});
      });
    });
    if(minRatio<1){leaves.forEach(function(L){
      /* 只缩这一行里字号最大的那一档（数字），标签小字保持原样；0.96 留 4% 余量防像素级误差 */
      if(L.fs>=maxFs*0.9){try{L.t.style.fontSize=Math.max(13,Math.floor(L.fs*minRatio*0.96))+'px';}catch(_e){}}
    });}
  });
  /* 兜底：任何仍比容器宽的元素，允许长词断行（break-word 不会把 3200 这种数字劈成两行） */
  all.forEach(function(el){
    try{
      if(el.clientWidth>0&&el.scrollWidth>el.clientWidth+1){
        var tx2=(el.textContent||'').trim();
        if(/^[0-9.,%°℃+\-—\s]{1,12}$/.test(tx2))return;  /* 纯数字不拆，拆了就是错排 */
        var cs2=w.getComputedStyle(el);
        if(cs2.whiteSpace==='nowrap')el.style.whiteSpace='normal';
        el.style.overflowWrap='break-word';
      }
    }catch(_e){}
  });
}
/* 归一 + 量高一起做：先让它装得下，再按新高度写 iframe */
function refreshPromoIframe(ifr){
  try{fitPromoDoc(ifr);}catch(_e){}
  sizePromoIframe(ifr);
}
function setupPromoIframe(ifr){
  if(!ifr||ifr.__promoSetup)return;ifr.__promoSetup=true;
  refreshPromoIframe(ifr);
  try{var d=ifr.contentDocument;
    if(d)d.querySelectorAll('img').forEach(function(im){
      if(!im.complete)im.addEventListener('load',function(){refreshPromoIframe(ifr);},{once:true});});}catch(_e){}
  if(typeof ResizeObserver!=='undefined'){
    var lastW=-1;
    try{ifr.__promoRO=new ResizeObserver(function(){
      var w=ifr.getBoundingClientRect().width;
      if(w>0&&Math.abs(w-lastW)>1){lastW=w;refreshPromoIframe(ifr);}
    });ifr.__promoRO.observe(ifr);}catch(_e){}
  }
}
if(typeof document!=='undefined'){
  document.addEventListener('load',function(e){
    var t=e&&e.target;
    if(t&&t.nodeType===1&&t.tagName==='IFRAME'){
      if(t.closest&&t.closest('.ed-promo-html'))setupPromoIframe(t);
    }
  },true);
  /* tab 切换 / 容器展开后 iframe 宽度从 0 变正：load 已发生的旧 iframe 也要补量 */
  document.addEventListener('click',function(e){
    var btn=e&&e.target&&e.target.closest?e.target.closest('button,.tab,[role=tab]'):null;
    if(!btn)return;
    setTimeout(function(){
      document.querySelectorAll('.ed-promo-html iframe').forEach(function(ifr){
        if(ifr.getBoundingClientRect().width>0&&parseInt(ifr.style.height||'0',10)<80)refreshPromoIframe(ifr);
      });
    },60);
  },true);
}
/* ★ 费用复述闸门 · promoHtml 版（2026-11-03 用户截图：AI 直出的宣传区里又开一个
   「费用与服务」章节，与下方「费用说明 PRICE」结构化区重复出现）。facts 块的同类闸门
   （_feeRestatedBy）只管 blocks 回退路径；promoHtml 是模型直出的自由 HTML，要单独剥：
   顶层每个 section/div 逐块判——标题就是费用类，或文本与 fees 清单 gram 重合 ≥0.7，
   且结构化费用区确实有内容 → 整块剥掉；全剥光返回空串，调用方退回 blocks 渲染。 */
function stripFeeRetell(html, master){
  try{
    if(!html||typeof html!=='string'||!master||!master.fees)return html;
    const feeText=String(feeListHtml(master.fees)||'').replace(/<[^>]*>/g,'').trim();
    if(!feeText)return html;
    const gramsOf=s=>{const t=String(s||'').replace(/[^\u4e00-\u9fa5a-zA-Z0-9]+/g,'');const g=new Set();for(let i=0;i<t.length-1;i++)g.add(t.slice(i,i+2));if(t.length===1)g.add(t);return g;};
    const feeG=gramsOf(feeText);
    const cover=text=>{const g=gramsOf(text);if(!g.size||!feeG.size)return 0;let hit=0;feeG.forEach(x=>{if(g.has(x))hit++});return hit/feeG.size;};
    /* 标题判定与 facts 闸门同一口径（不含「服务」——「服务保障」是正当内容）：
       标题里带上「费用」不等于在讲费用，「费用以外的注意事项」必须放行。 */
    const feeTitle=t=>{const raw=String(t||'').replace(/[\s:：,，.。、!！?？\-—/｜|]+/g,'');const core=raw.replace(/费用|包含|不含|自理|自费|报价|价格/g,'');return core.length<=4&&core.length<raw.length;};
    const doc=new DOMParser().parseFromString('<div id="sfw">'+html+'</div>','text/html');
    const wrap=doc.getElementById('sfw');
    if(!wrap)return html;
    let removed=0;
    Array.prototype.slice.call(wrap.children).forEach(function(el){
      const txt=el.textContent||'';
      if(txt.replace(/\s/g,'').length<8)return;               // 纯图 / 分隔块不碰
      const hd=el.querySelector('h1,h2,h3,h4,strong,b');
      if(feeTitle(hd?hd.textContent:'')||cover(txt)>=0.7){el.remove();removed++;}
    });
    if(!removed)return html;
    const out=wrap.innerHTML;
    if(!String(out).replace(/<[^>]*>/g,'').replace(/\s/g,''))return '';   // 全剥光 → 退回 blocks
    return out;
  }catch(_e){return html;}
}
/* ★ 孤立说明闸门 · promoHtml 版（2026-11-26 用户截图实锤）：
   一句短句独占一块、上下夹发丝线的 .pull-quote / blockquote，以及居中单列的
   「2026年12月 · 15至20席 / 费用明细见下方费用说明」提示行，观感上都像没排版的补丁。
   前端直接剥掉；生成侧也已在 ai_engine.py 契约里禁止再产出。两者兼容历史活动数据。 */
function stripLoneNotes(html){
  try{
    if(!html||typeof html!=='string')return html;
    const doc=new DOMParser().parseFromString('<div id="sfw">'+html+'</div>','text/html');
    const wrap=doc.getElementById('sfw');if(!wrap)return html;
    const lone=s=>{
      const v=String(s||'').replace(/\s/g,'');
      return !!v&&v.length<=32&&(v.match(/[。！？!?]/g)||[]).length<=1;
    };
    let changed=false;
    Array.prototype.slice.call(wrap.querySelectorAll('.pull-quote, blockquote')).forEach(function(el){
      if(lone(el.textContent)){el.remove();changed=true;}
    });
    Array.prototype.slice.call(wrap.querySelectorAll('p.muted, p[style*="text-align:center"], p[style*="text-align: center"]')).forEach(function(el){
      const t=String(el.textContent||'');
      if(t.replace(/\s/g,'').length<=80&&/(\d{4}年\s*\d{1,2}月|席位|人数|费用明细|见下方|费用说明)/.test(t)){
        el.remove();changed=true;
      }
    });
    if(changed){
      Array.prototype.slice.call(wrap.children).forEach(function(el){
        if(/^(STYLE|HR)$/.test(el.tagName||''))return;
        if(el.querySelector('img'))return;
        if(!String(el.textContent||'').replace(/\s/g,'')){el.remove();}
      });
    }
    return changed?wrap.innerHTML:html;
  }catch(_e){return html;}
}
function renderPromo(detail,master={},opts={}){
  const mm=mediaMap(master);
  /* 阶段二（2026-10-14）：模型直出 HTML 优先；缺失 / 不达标时回退下方 blocks */
  if(detail&&detail.promoHtml&&typeof detail.promoHtml==='string'&&detail.promoHtml.trim()){
    const _stripped=stripLoneNotes(stripFeeRetell(detail.promoHtml,master));
    if(_stripped&&String(_stripped).replace(/<[^>]*>/g,'').trim())return mountPromoHtml(_stripped,mm);
    /* 费用复述块剥光 → 掉到下方 blocks 渲染（费用一定有结构化区兜底，宣传区空着没关系） */
  }
  let h='<article class="editorial">';
  /* 章节编号（2026-10-14）：杂志感的一半来自「整篇一致的眉标口径」——眉标前面那个
     01/02/03 就是长图里 `01 — VENUE` 的那套编号。只在块自带 eyebrow（模型写的场景眉题）
     时打号，没有眉标的块不参与编号，所以整篇的号是连续且只落在真正的章节上。 */
  let _secNo=0;
  const _kicker=t=>t?`<div class="ed-kicker"><i>${String(++_secNo).padStart(2,'0')}</i><span>${esc(t)}</span></div>`:'';
  /* 重复合并（2026-10-10 用户反馈：服务清单下面又来一个 GOOD TO KNOW 重复讲同样内容）：
     渲染过程中把 facts 块已呈现的文字攒起来，后面的 info 块先做过半覆盖度检查，
     整块内容大部分已被讲过 → 整块不上屏。信息只保留一处，规则对旧数据同样生效。 */
  let _factsSeen='';
  const _cnGrams=s=>{const t=String(s||'').replace(/[^\u4e00-\u9fa5a-zA-Z0-9]+/g,'');const g=new Set();for(let i=0;i<t.length-1;i++)g.add(t.slice(i,i+2));if(t.length===1)g.add(t);return g;};
  const _covered=text=>{const a=_cnGrams(text),b=_cnGrams(_factsSeen);if(!a.size||!b.size)return 0;let hit=0;a.forEach(x=>{if(b.has(x))hit++});return hit/a.size;};
  const _revCover=text=>{const a=_cnGrams(_factsSeen),b=_cnGrams(text);if(!a.size||!b.size)return 0;let hit=0;a.forEach(x=>{if(b.has(x))hit++});return hit/a.size;};
  /* ★ 结构化区块的「重复源」工具（2026-10-11 用户截图：facts 块用一整段话复述了下方
     「费用说明 PRICE」区，同一批费用先说一遍再列一遍）。费用 / 装备清单 / 行程在页面下方
     各有结构化区块，都由 master 渲染；AI 再另开 facts / info 块讲一遍就是读两遍。
     判据只用数据，且**结构化区确实有内容**才允许判重复——没有内容就不能删，
     否则顾客彻底看不到费用。 */
  const _feeHasContent=!!(master&&String(feeListHtml(master.fees)||'').replace(/<[^>]*>/g,'').trim());
  const _feeGrams=(()=>{const parts=[];const push=v=>{if(Array.isArray(v))v.forEach(push);
    else if(v&&typeof v==='object')Object.keys(v).forEach(k=>{parts.push(k);push(v[k])});
    else if(v!=null&&v!=='')parts.push(String(v));};
    push(master&&master.fees);return _cnGrams(parts.join(' '));})();
  /* 标题判定用「去掉关键词后还剩多少实质内容」：标题里带上「费用」二字不等于它在讲费用
     （「费用以外的注意事项」是正当须知），一刀切会删掉唯一的内容。
     空标题一律不判（没标题的块可能正是唯一真须知，误删代价远大于放过）。 */
  const _titleOnlyAbout=(ttl,re)=>{
    const raw=String(ttl||'').replace(/[\s:：,，.。、!！?？\-—/｜|]+/g,'');
    const core=raw.replace(re,'');
    return core.length<=4&&core.length<raw.length;
  };
  const _feeRestatedBy=text=>{           // 这段文字是不是在复述结构化费用清单
    if(!_feeHasContent)return false;
    const g=_cnGrams(text);
    if(!_feeGrams.size||!g.size)return false;
    let hit=0;_feeGrams.forEach(x=>{if(g.has(x))hit++});
    return hit/_feeGrams.size>=0.7;
  };
  // 头图兜底：block 自己没写 ref（或 ref 解析不到 url）时，用媒体清单里第一张真实存在的照片。
  // 头图必须是照片打底，而不是一块纯色——live 模式下模型常常只给 hero 文案、不给 mediaRefs。
  const fallbackPhoto=Object.keys(mm).find(r=>mm[r]&&mm[r].url)||'';
  for(const rawB of detail?.blocks||[]){
    /* 图片纯展示（2026-11-18）：往期照片只做场景示意，不配图注/说明文字。
       渲染层兜底抹掉 caption（浅拷贝，不改原始数据），这样即使历史详情里还留着旧的
       「参与者向上击打悬挂黑球，背景立有某旗帜」这类照片解说，C 端也不会再显示。 */
    const b=(rawB&&typeof rawB==='object')?Object.assign({},rawB,{caption:'',captionText:''}):rawB;
    const refs=b.mediaRefs||[];
    if(b.type==='hero'){
      const heroRef=resolvedRefs(refs,mm)[0]||fallbackPhoto;
      const url=heroRef&&mm[heroRef]?mm[heroRef].url:'';
      /* 压暗渐变统一由 CSS 的 .ed-hero::after 画（2026-10-14）：渐变是设计系统的一部分，
         写在这里会让「同一层压暗」在 hero / bigimage / full 三处各写一遍、值还各不相同。 */
      const bg=url?` style="background-image:url('${esc(url)}')"`:'';
      h+=`<section class="ed-hero${url?' has-photo':''}"${bg}><div class="ed-hero-copy"><div class="ed-kicker">${esc(b.kicker||master.location||'OUTDOOR EXPERIENCE')}</div><h1>${esc(b.headline||master.title||'活动')}</h1><p>${esc(b.subtitle||'')}</p></div></section>`;
    }    else if(b.type==='lead')h+=`<section class="ed-lead">${edParas(b.text||b.body||'')}</section>`;
    /* 2026-11-26：一句话独占一屏的 statement 不再上屏；观点句应由大模型并入相邻叙述段。 */
    else if(b.type==='statement'){}
    /* facts 的 value 必须是标量。真模型可能给对象/数组（2026-10-03：esc(x.value||x)
       遇到对象会把它 String() 成 JSON 印在页面上）。这里只渲染标量，
       对象/数组用 feeValueHtml 展开，绝不把 JSON 文本漏给顾客。 */
    else if(b.type==='facts'){
      /* facts 现在也常被模型用来写「这场活动只做三件事」这类引导语（headline）+
         几条具体说明（items，label 常为空）。引导语以前会被丢掉，整块只剩几行孤立的字；
         label 为空时也不再渲染一个空的 <small>。 */
      /* ★ 2026-10-10 用户截图实锤「活动详情里冒出一张空白乱码表格」：真模型写的 items 形状是
         {label, text}（不是契约里的 {label, value}）。这一支里 `if(v==null)` 把归一结果赋给了
         v 而**不是 shown** —— 于是 4 条 item 全部渲染成 `<small>标签</small><strong></strong>`：
         标签在、值是空的；再叠上 .ed-facts 的「灰底 + 1px 缝隙」网格，就正好画出一张
         一行都没字的表格（线上实测：4 个 strong 全是空文本）。
         两处一起收口：
           ① 取值按 value → text → body → desc 兼容，对象/数组仍走 feeValueHtml 展开，
              绝不再把 JSON 文本或空 <strong> 印给顾客；
           ② 真的取不到内容的条目直接丢弃，全块都空就整块不上屏（宁缺勿空）。 */
      /* ★ 费用复述闸门（2026-10-11 用户截图实锤）：模型另开一个 facts 块，标题写
         「费用包含与不含范围」，用**一整段话**把十几项费用揉着讲一遍——下方「费用说明
         PRICE」区已经用 ✓/✗ 逐项列全，这里既重复又难读。判据：标题≈费用，或文字与
         fees 清单高度重合（≥0.7），且 PRICE 区确实有内容 → 整块不上屏。 */
      const _fTxt=(b.items||[]).map(x=>{
        const isObj=!!x&&typeof x==='object'&&!Array.isArray(x);
        const raw=isObj?(x.value??x.text??x.body??x.desc):x;
        return isObj?String(x.label||'')+' '+edPlain(raw):edPlain(raw);
      }).join(' ');
      const _feeRestate=_feeHasContent&&(_titleOnlyAbout(b.title||b.headline,/费用|包含|不含|自理|自费|报价|价格/g)||_feeRestatedBy(_fTxt));
      if(_feeRestate){/* 整块跳过：费用由下方 PRICE 区完整呈现 */}
      else{
      const fit=(b.items||[]).map(x=>{
        const isObj=!!x&&typeof x==='object'&&!Array.isArray(x);
        const raw=isObj?(x.value??x.text??x.body??x.desc):x;
        // 攒下这条 facts 的纯文本，供后面 info 块做重复覆盖度检查
        try{_factsSeen+=String(b.headline||b.title||'')+' '+edPlain(raw)+' ';}catch(_e){}
        let shown;
        if(raw==null)shown='';
        else if(typeof raw==='object')shown=feeValueHtml(raw,1);
        else shown=esc(String(raw));
        const lab=(isObj&&x.label)?`<small>${esc(x.label)}</small>`:'';
        if(!lab&&!String(shown||'').trim())return '';   // 模型留下的空壳条目：不上屏
        /* 长文案（费用包含那种一句话列出七八项的）走 .is-long：22px 大字号配长句会变成
           一墙大字，短数字（5km / 300m）才该用大字号——同一个组件两种读数场景。 */
        const plainLen=String(shown||'').replace(/<[^>]*>/g,'').trim().length;
        return `<div${plainLen>16?' class="is-long"':''}>${lab}<strong>${shown||''}</strong></div>`;
      }).filter(Boolean).join('');
      // 空块不上屏：宁可不渲染，也不要页面中间出现一块空白
      if(fit)h+=`<section class="ed-facts">${(b.headline||b.title)?`<p class="ed-facts__lead">${esc(b.headline||b.title)}</p>`:''}${fit}</section>`;
      }
    }
    else if(b.type==='narrative'){
      const ok=resolvedRefs(refs,mm);
      const media=ok.length?`<div class="ed-narrative-media">${ok.map(r=>mediaHtml(r,mm)).join('')}</div>`:'';
      /* 文案升级（2026-09-28 用户反馈「图片好看但文字没气势」）：
         body 支持多段（数组或 \n 分隔），pull 是独立金句行——编辑排版的节奏全靠这两样。
         layout 变体（2026-10-08）：image-left / image-right 让图文左右错落，full 让首图整版铺满 +
         文字叠在图上 —— 给模型更多"画报感"的拼法，避免每版都长一个样。 */
      const pull=b.pull?`<p class="ed-pull">${esc(b.pull)}</p>`:'';
      const copy=`<div class="ed-copy">${_kicker(b.eyebrow)}<h2>${esc(b.headline||'')}</h2>${edParas(b.body||b.text||'')}${pull}</div>`;
      const layout=b.layout||'text-top';
      /* 整段设计图不做 split/full 叠字版式（2026-10-29）：设计图自带标题文字，
         再叠一层文案等于双重文字，且 split 侧栏会把它裁小——一律回退通栏堆叠。 */
      const _hasArt=ok.some(r=>isSectionArt(mm[r]));
      if((layout==='image-left'||layout==='image-right')&&ok.length&&!_hasArt){
        h+=`<section class="ed-narrative ed-narrative--split ${layout==='image-right'?'img-right':'img-left'} has-media">${layout==='image-right'?copy+media:media+copy}</section>`;
      }else if(layout==='full'&&ok.length&&!_hasArt){
        const url=mm[ok[0]]?.url||'';
        h+=`<section class="ed-narrative ed-narrative--full${url?' has-photo':''}"${url?` style="background-image:url('${esc(url)}')"`:''}><div class="ed-narrative__fullcopy">${copy}</div>${b.caption?`<p class="ed-cap-pill">${esc(b.caption)}</p>`:''}</section>`;
      }else{
        h+=`<section class="ed-narrative ${ok.length?'has-media':''}${pull?' has-pull':''}">${copy}${media}${b.caption?`<p class="ed-cap-pill">${esc(b.caption)}</p>`:''}</section>`;
      }
    }    else if(b.type==='media'){
      // 解析不到 url 的 ref 直接不排版：宁可少一张图，也不要满屏灰色占位块。
      const ok=resolvedRefs(refs,mm);
      if(ok.length||b.caption){
        if(b.layout==='full'&&ok.length){
          // 整版铺满大图：让一张照片占满整段，公众号式的跨页视觉冲击。
          h+=`<section class="ed-media ed-media--full">${ok.map(r=>{const x=mm[r];const u=x?.url||'';
            if(isSectionArt(x))return `<figure class="editorial-media nat"><img src="${esc(u)}" alt="" loading="lazy"></figure>`;
            return `<figure class="editorial-media full-bleed"${u?` style="background-image:url('${esc(u)}')"`:''}></figure>`}).join('')}${b.caption?`<p class="ed-cap-pill">${esc(b.caption)}</p>`:''}</section>`;
        }else{
          const layout=b.layout==='mosaic'?'mosaic':ok.length===2?'pair':ok.length>=3?'grid':'single';
          h+=`<section class="ed-media ${layout}">${ok.map(r=>mediaHtml(r,mm)).join('')}${b.caption?`<p class="ed-cap-pill">${esc(b.caption)}</p>`:''}</section>`;
        }
      }
    }    /* ---- 2026-10-08 新增画报式组件：让第一段（引言宣传）拥有公众号长图级别的版式自由度 ---- */
    else if(b.type==='bigimage'){
      // 整版铺满大图 + 可选叠字标题/图注：画报式跨页图，给页面一个"呼吸的大瞬间"。
      const ok=resolvedRefs(refs,mm);
      if(ok.length){
        const _x0=mm[ok[0]];
        const url=_x0?.url||'';
        const cap=(b.title||b.text||b.caption)?`<div class="ed-bigimage__cap">${b.title?`<h3>${esc(b.title)}</h3>`:''}${b.text?`<p>${esc(b.text)}</p>`:''}${b.caption?`<span class="ed-caption">${esc(b.caption)}</span>`:''}</div>`:'';
        if(isSectionArt(_x0)){
          /* 整段设计图：自带标题字效，禁止当背景再叠字（2026-10-29）——通栏原图 + 图下说明 */
          h+=`<section class="ed-bigimage ed-bigimage--nat"><figure class="editorial-media nat"><img src="${esc(url)}" alt="" loading="lazy"></figure>${cap}</section>`;
        }else{
        h+=`<section class="ed-bigimage${url?' has-photo':''}"${url?` style="background-image:url('${esc(url)}')"`:''}>${cap}</section>`;
        }
      }
    }
    else if(b.type==='imagetext'){
      // 杂志式图文左右：narrative 的"图在侧边"版本，更适合做体验/产品特写。
      const ok=resolvedRefs(refs,mm);
      const right=(b.layout||'')==='right';
      const media=ok.length?`<div class="ed-imagetext__media${ok.length>1?' two':''}">${ok.map(r=>mediaHtml(r,mm)).join('')}</div>`:'';
      const copy=`<div class="ed-imagetext__copy">${_kicker(b.eyebrow)}<h2>${esc(b.headline||'')}</h2>${edParas(b.body||b.text||'')}</div>`;
      h+=media?`<section class="ed-imagetext ${right?'img-right':'img-left'}">${right?copy+media:media+copy}</section>`:`<section class="ed-narrative">${copy}</section>`;
    }
    else if(b.type==='cards'){
      // 图标 + 标题 + 要点 的卡片网格：把"为什么值得 / 包含什么"做成视觉块，比纯文字段落更有节奏。
      const items=(b.items||[]).filter(x=>x&&(x.title||x.text||x.icon));
      if(items.length)h+=`<section class="ed-cards"><div class="ed-cards__grid">${items.map(x=>`<div class="ed-card"><span class="ed-card__ic">${esc(x.icon||'✦')}</span><div><b>${esc(x.title||'')}</b>${x.text?`<p>${esc(x.text)}</p>`:''}</div></div>`).join('')}</div></section>`;
    }
    else if(b.type==='numbercards'){
      // 大数字统计卡：距离 / 海拔 / 天数 / 人数用大字号突出，比 facts 条更有冲击力。
      // ★ 键名双兼容（2026-10-10）：契约写 items/value，但真模型也常输出 cards/number
      //   （act40 实测）——只认一种的话整块静默渲染为空，「关键数据」凭空消失。
      //   没有数字的卡直接丢弃：只剩 label 的深色空卡正是用户截图骂过的那版丑卡。
      const raw=(Array.isArray(b.items)&&b.items.length)?b.items:(b.cards||[]);
      const items=raw.filter(x=>x&&String(x.value??x.number??'').trim()!=='');
      // 单位去重（2026-10-11 用户截图：模型有时把单位既写进 value 尾部又单独给 unit 字段，
      // 渲染成「3837 m」下面再来一行小「m」。策略：value 尾部已含 unit 时，从 value 剥离、
      // 统一走 <i> 小字，保证任何模型行为下都不出现两个单位。）
      const splitUnit=(x)=>{let v=String(x.value??x.number??'').trim();let u=String(x.unit||'').trim();
        if(u&&v.toLowerCase().endsWith(u.toLowerCase())){v=v.slice(0,-u.length).trim();return[v,u]}
        /* value 尾部带了个「数字+单位」但 unit 为空：短单位一并剥出来，统一走小字。
           2026-10-11 用户截图补：正则加 i 标志，大写 M / KM / CM 也要认得
           （act44 的 4200M / 450KM 原样保留、而 20人 被拆 —— 同一排卡片字号不统一更难看）。 */
        if(!u){const m=v.match(/^([\d.,．]+)\s*(m|km|cm|mm|米|公里|千米|人|位|名|天|日|夜|晚|小时|分钟|分|秒|座|间|个|项|次|kg|g|l|ml|%|°|℃)$/i);if(m)return[m[1],m[2]]}
        return[v,u]};
      /* ★ 数字与单位必须同行（2026-10-11 用户截图实锤：「20人」拆开后「人」被挤到 20 下面
         单独一行，还挨着标签，看着像排错版）。根因是 CSS 里 .ed-numcard strong{display:block}
         —— 大数字独占一行，单位 <i> 只能另起一行。修法：数字与单位包进一个 baseline 对齐的
         flex 容器，数字多大、单位多小都并肩站；标签仍单独一行。 */
      if(items.length)h+=`<section class="ed-numbercards">${items.map(x=>{const[v,u]=splitUnit(x);return `<div class="ed-numcard"><div class="ed-numcard__num"><strong>${esc(v)}</strong>${u?`<i>${esc(u)}</i>`:''}</div>${x.label?`<span>${esc(x.label)}</span>`:''}</div>`}).join('')}</section>`;
    }
    else if(b.type==='highlight'){
      // 高亮提示框：强调一句关键承诺或须知，与 narrative 区隔。
      if(b.title||b.text)h+=`<section class="ed-highlight">${b.title?`<div class="ed-kicker">${esc(b.title)}</div>`:''}${edParas(b.text||'')}</section>`;
    }
    else if(b.type==='columns'){
      // 双栏长文：无图时的多段排版，避免长文字平铺。
      const t=edPlain(b.text||b.body||'');
      if(t.trim())h+=`<section class="ed-columns">${edParas(b.text||b.body||'')}</section>`;
    }
    else if(b.type==='table'){
      /* 表格块（2026-10-29 新增）：团期价格表 / 规格矩阵 / 费用对比 这类「多列结构化数据」，
         用真正的 <table> 而非卡片网格——卡片会把对齐的多列数字拆成无法对照的方块。
         head=列标题数组；rows=二维字符串数组；可选 footnote 一行说明。
         窄屏用横向滚动容器包住，不挤压列宽、不折行错列。 */
      const head=(b.head||[]).filter(x=>x!=null&&String(x).trim()!=='');
      const rows=(b.rows||[]).filter(r=>Array.isArray(r)&&r.length&&r.some(c=>String(c==null?'':c).trim()!==''));
      if(rows.length){
        const th=head.length?`<thead><tr>${head.map(c=>`<th>${esc(String(c))}</th>`).join('')}</tr></thead>`:'';
        const tb=`<tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${esc(String(c==null?'':c))}</td>`).join('')}</tr>`).join('')}</tbody>`;
        h+=`<section class="ed-section ed-table-wrap">`
          +`<div class="ed-section-head">${b.title?`<div class="ed-kicker">TABLE</div><h2>${esc(b.title)}</h2>`:''}</div>`
          +`<div class="ed-table-scroll"><table class="ed-table">${th}${tb}</table></div>`
          +`${b.footnote?`<p class="ed-table-note">${esc(b.footnote)}</p>`:''}</section>`;
      }
    }
    else if(b.type==='gallery'){
      const ok=resolvedRefs(refs,mm);
      if(ok.length)h+=`<section class="ed-gallery count-${Math.min(ok.length,4)}">${ok.map(r=>mediaHtml(r,mm)).join('')}${b.caption?`<p class="ed-cap-pill">${esc(b.caption)}</p>`:''}</section>`;
    }
    else if(b.type==='timeline'){
      /* 模型输出的行程项形状不稳定（字符串 / {time,text} / {day,schedule:[...]}），
         过去只认 {time,text}，其他形状整段渲染成空行（用户截图实锤「行程区只有图片没有字」）。
         统一走 itineraryRows 归一；归一后为空就整段不渲染，宁缺勿空。
         ★ 同页只保留一个行程（2026-10-10 用户截图实锤）：下方结构化「详细行程 ITINERARY」
           永远按 master.itinerary 完整呈现（按天折叠）。timeline 再排一份逐条时刻表，
           就是前后两个行程板块——哪怕文字被模型改写过、infoStackSkip 的覆盖判据兜不住。
           所以 master 有行程时，timeline 只保留「节奏说明」；没有行程时它才升级为唯一时刻表。 */
      const rows=itineraryRows(b.items||b.body||[]);
      const masterHasItin=itineraryRows((master||{}).itinerary||[]).length>0;
      const noteHead=String(b.title||b.headline||'').trim();
      /* b.body 在 timeline 里可能是 items 数组（rows 的来源），只有字符串才能当说明文字 */
      const noteBody=String(typeof b.text==='string'?b.text:(typeof b.body==='string'?b.body:'')).trim();
      if(rows.length&&!masterHasItin){
        h+=`<section class="ed-section ed-timeline"><div class="ed-section-head"><div class="ed-kicker">SCHEDULE</div><h2>${esc(b.title||b.headline||'行程')}</h2></div><div class="timeline-list">${rows.map(x=>`<div class="timeline-item"><time>${esc(x.time)}</time><p>${esc(x.text)}</p>${_metaChips(x.meta)}</div>`).join('')}</div></section>`;
      }else if(noteHead||noteBody){
        h+=`<section class="ed-highlight">${noteHead?`<div class="ed-kicker">${esc(noteHead)}</div>`:''}${edParas(noteBody)}</section>`;
      }
    }
    else if(b.type==='info'){
      /* 「出发前知道」改结构化列表（2026-10-09 用户反馈「一排文字密密麻麻，没有可读性」）：
         旧版把每条须知整句塞进一个胶囊，两条以上的长须知就变成一堵字墙。
         ★ 重复合并（2026-10-10）：info 与前面的 facts 经常被模型写成同一批内容两副面孔
           （服务清单 + 「关于交通与后勤」讲的都是大巴/领队/供氧），前后两堵字墙。
           过半内容已被 facts 讲过的 info 块整块不上屏——信息保留一处就够。
           短块（<30 字）不做检查：字太少覆盖度判据噪声大，宁可照常渲染。 */
      /* ★ 错位内容过滤（2026-10-11 用户截图实锤「出发前知道里列了一堆不相关的行程」）：
         模型把**逐日行程**原样写成 info 块（实测标题都写着「详细行程 ITINERARY」），
         前端按 info 模板渲染 → 顾客在「GOOD TO KNOW」下面读到「成都集合出发 → 午餐 →
         前往大二普 → 返回酒店办理入住」这一整页流水账。info 的语义是「出发前须知」
         （装备与着装建议、注意事项、证件与集合须知、退改规则），**不是行程**；
         而行程 / 费用 / 出行清单在页面下方都有各自的结构化区块（ITINERARY / PRICE /
         PACKING，都从 master 渲染），再排一遍就是文不对题的重复。
         三道过滤：
           ① 标题就写明是行程 → 整块跳过；标题写费用 / 清单，且结构化区确实有内容
              （没有内容就不能删，否则顾客彻底看不到费用）→ 整块跳过；
           ② 逐条与 master.itinerary（并入 timeline）比对：整条就是行程原句，
              或字面高度重合（改写级）→ 判为行程条目；
           ③ 过半条目是行程、或过滤后一条不剩 → 整块不上屏
              ——「出发前知道」这一栏本来就可以整块没有。 */
      const _ttl=String(b.title||b.headline||'');
      const _rows=itineraryRows((master||{}).itinerary||[])
        .concat(((detail&&detail.blocks)||[]).filter(x=>x&&x.type==='timeline')
          .reduce((acc,x)=>acc.concat(itineraryRows(x.items||x.body||[])),[]));
      const _flat=_rows.map(r=>((r.time||'')+(r.text||''))).join('').replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g,'');
      const _grams=_cnGrams(_flat);
      const _isItin=n=>{
        const key=((n.t?n.t+' ':'')+(n.d||'')).replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g,'');
        if(key.length<2)return false;
        if(_flat&&_flat.includes(key))return true;   // 整条就是行程原句（「午餐」「酒店晚宴」也算）
        if(key.length<8)return false;                // 太短：判据噪声大，不判
        const g=_cnGrams(key);if(!g.size)return false;
        let hit=0;g.forEach(x=>{if(_grams.has(x))hit++});
        return hit/g.size>=0.7;                      // 改写级重复（同一趟行程换个说法）
      };
      const _gearDup=!!(master&&(master.checklist||[]).length);
      const _misplaced=(_titleOnlyAbout(_ttl,/itinerary|schedule|详细行程|行程安排|日程表|时刻表|行程表/g)
          ||(_feeHasContent&&_titleOnlyAbout(_ttl,/费用|包含|不含|自理|自费|报价/g))
          ||(_gearDup&&_titleOnlyAbout(_ttl,/装备建议|装备清单|出行清单|携带清单|携带物品|着装建议|行李清单|必备清单|自备物品/g)));
      let notes=infoNotes(b.items);
      if(_misplaced)notes=[];
      else{
        const _marks=notes.map(_isItin);
        if(_marks.length&&_marks.filter(Boolean).length*2>=_marks.length)notes=[];
        else notes=notes.filter((n,i)=>!_marks[i]);
      }
      const noteAll=notes.map(n=>((n.t||'')+' '+(n.d||'')).trim()).join(' ');
      /* 双向判据（阈值用 act40 真实数据标定：改写级重复 0.23 vs 独立信息 0.01-0.02）：
         正向 = info 字面被 facts 讲过的比例（抓逐字级重复）；
         反向 = facts 的内容词被 info 复述的比例（抓「换个说法再讲一遍」的改写级重复）。
         短块（<30 字）不判：字太少判据噪声大，宁可照常渲染。 */
      const dup=noteAll.length>=30&&(_covered(noteAll)>=0.45||(_factsSeen.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g,'').length>=40&&_revCover(noteAll)>=0.18));
      if(dup||!notes.length)/* 重复内容 / 一条都没解析出来：整块跳过，不让顾客读第二遍，也不留一个只有标题的空壳 */;
      else h+=`<section class="ed-section ed-info"><div class="ed-section-head"><div class="ed-kicker">GOOD TO KNOW</div><h2>${esc(b.title||'出发前知道')}</h2></div>`
        +`<div class="info-list">${notes.map((n,i)=>`<div class="info-note"><span class="info-note__i">${i+1}</span><div class="info-note__b">${n.t?`<b>${esc(n.t)}</b>`:''}<p>${esc(n.d)}</p></div></div>`).join('')}</div>`
        +`</section>`;
    }
    /* 2026-11-26：同上，不渲染孤立 quote 块。 */
    else if(b.type==='quote'){}
    else if(b.type==='divider')h+='<div class="ed-divider"></div>';
    // cta 块不再渲染（2026-09-28 用户反馈）：详情页中部出现「立即报名」大块很突兀，
    // 页面底部本就有常驻报名入口。AI 若仍输出 cta 块，直接跳过不画。
    else if(b.type==='cta'){/* skipped */}
  }
  return h+'</article>';
}
/* 商品介绍里可能内嵌 Markdown 图片 `![](url)`：装备卡上的商品图已由 imageUrl 单独渲染，
   这种行要从文字里剥掉，否则会被 escape 成一串图片地址显示出来
   （2026-11-03 用户反馈「详情页商品推荐露出图片地址」）。整行是 Markdown 图才剥，
   行内混排的 `![](...)` 极少见，这里一并清掉更安全。 */
function stripMdImages(s){
  return String(s||'').split('\n')
    .filter(l=>!l.trim().match(/^!\[\s*\]\([^)]*\)$/))
    .join('\n').trim();
}
function gearRow(p,opts,sub){
  // 价格走第二行：窄栏（C 端 560px 容器）下右挂价格会把商品名挤成两三行
  const base=Number(p.price||0),mp=Number(p.memberPrice||0);
  const hasMember=mp>0&&mp<base;
  /* 2026-11-04 用户明确要求：只写「原价:1000元；会员价:800元」，
     不出现 Pro / Enterprise / 套餐 / 省 ¥X —— 顾客不需要知道后台套餐层级。
     能否真正享受会员价由结算层按 club_members 判定；这里只按后端下发的
     memberEligible 给一句入会引导，前端不自己造资格。 */
  // 装备卡价格沿用 2026-11-04 用户口径：只写「原价:1000元；会员价:800元」，
  // 不出现 ¥ 符号 / Pro / 套餐 / 省¥ 等后台字样（顾客无需知道后台套餐层级）。
  // 活动详情的「原价¥200.00 / 会员价¥150.00」由 web.js 的 money() 单独渲染，二者不是同一处。
  const yuan=n=>Number(n||0).toFixed(2).replace(/\.00$/,'');
  const priceHtml='<span class="gear-price">原价:'+esc(yuan(base))+'元</span>'
    +(hasMember?'<span class="gear-price__sep">；</span><span class="gear-price gear-price--member">会员价:'+esc(yuan(mp))+'元</span>':'');
  const memberNote=(hasMember&&p.memberEligible===false)
    ? ' · <span class="gear-price__tip">注册成为本俱乐部会员后可享</span>'
    : '';
  /* 产品图以商城为准（2026-10-23 用户反馈「商城有的产品图处这些都要是以商城为准的
     实际产品图片及介绍」）：有图先上真实商品图；裂图/无图退到品类 emoji 方块，
     由 gearImgFallback 在 onerror 里换（同一张坏图会连发两次 error，函数内有 parentNode 守卫）。 */
  const emo=esc(p.emoji||'🧰');
  const imgHtml=p.imageUrl
    ? '<span class="gear-img"><img src="'+esc(p.imageUrl)+'" alt="" loading="lazy" data-emoji="'+emo+'" onerror="gearImgFallback(this)"></span>'
    : '<span class="gear-img gear-img--none"><span class="gear-emoji">'+emo+'</span></span>';
  /* 介绍同样以商城为准：description 是平台上架时写的真实商品介绍；
     老商品没填介绍时退到引擎写的「契合某品类」理由，不留空行也不编话。
     注意：description 里可能内嵌 Markdown 图片 `![](url)`——装备卡上的商品图已经由
     imageUrl 单独渲染，这种行如果从文字里原样 escape 出去，就会在「商品推荐 / 出行清单」
     里露出一串图片地址（2026-11-03 用户反馈）。先剥掉再显示。 */
  const desc=stripMdImages(String(p.description||'').trim()||String(p.reason||'').trim());
  // 平替徽标放在最前面：顾客第一眼就要知道「这不是清单里那件东西」
  const badge=sub?'<span class="gear-badge">平替</span>':'';
  const inner=badge+imgHtml
    +'<span class="gear-main"><b>'+esc(p.name)+'</b>'
    +'<small class="gear-meta">'+priceHtml+(p.inStock?'':' · 暂时缺货')+memberNote+'</small>'
    +(desc?'<small class="gear-desc">'+esc(desc)+'</small>':'')
    +'</span>'
    +'<span class="gear-go">›</span>';
  /* 点清单里的装备 = **先看这件商品**，不是直接下单（用户 2026-10-06 明确要求）。
     之前 C 端（canBuy 分支）绑的是 buy(id) —— 一碰就弹「确认装备订单」，
     顾客连图片、规格、库存都还没看就被要求付钱；这跟商城列表里那张卡
     写着「查看详情」、点了会进#productDetail 的行为也自相矛盾。
     现在两端统一进商品详情，下单动作交给详情页底部那颗「立即购买」。
     详情页入口按端挑，且优先「会先切视图」的那个：C 端的 #productDetail 挂在 wmall
     视图下，wmall 隐藏时 openProduct 会把内容写进一个看不见的容器 → 点了像没反应
     （与 openAct 当年同一个坑）。所以从活动页进来走 openProductFromPacking。*/
  const detailFn=(typeof window.openProductFromPacking==='function'&&!opts.manage)?'openProductFromPacking'
    :((typeof window.openProduct==='function'&&!opts.manage)?'openProduct'
    :((typeof window.openGearProduct==='function')?'openGearProduct':''));
  if(detailFn){
    return '<button type="button" class="gear-row buyable'+(sub?' gear-row--sub':'')+'" onclick="'+detailFn+'('+Number(p.id||0)+')" title="查看这件装备的详情">'+inner+'</button>';
  }
  /* 连详情页都没有的端（理论上不会发生）：退回只读行，绝不退化成「一点就下单」。 */
  return '<div class="gear-row'+(sub?' gear-row--sub':'')+'" title="查看装备详情">'+inner+'</div>';
}
/* 装备卡产品图裂图兜底：换成与无图商品同一款品类 emoji 方块。
   同一张坏图会连发两次 error，remove 后先判 parentNode（与 web.js 图片兜底同一套路）。 */
window.gearImgFallback=function(el){
  const box=el&&el.parentNode;
  if(!box||!box.classList||!box.classList.contains('gear-img'))return;
  box.classList.add('gear-img--fb');
  box.innerHTML='<span class="gear-emoji">'+esc(el.getAttribute('data-emoji')||'🧰')+'</span>';
};
/* 旧 gearRowDup（同一件装备第二次出现时收成「已在上方列出」的只读行）已在 2026-10-09
   随 renderPacking 重构删除：现在按装备聚合、一件装备全局只出现一次，不再需要补丁行。 */
function renderPacking(master,opts){
  opts=opts||{};
  const g=opts.gear;
  const items=(g&&g.items)||[];
  const GROUPS=[{k:'required',t:'必带装备',en:'REQUIRED'},
                {k:'suggested',t:'建议装备',en:'SUGGESTED'},
                {k:'public',t:'公共装备',en:'PUBLIC'}];
  const byText={};
  items.forEach(it=>{const t=String((it&&it.text)||'').trim();if(t)byText[t]=it;});
  /* 分组口径：后端 gearRecommendations.groups 优先（AI 按活动方案语义分的）；
     老活动 / 老后端没下发时按 item.group 与清单关键词保守兜底。 */
  const grp={required:[],suggested:[],public:[]};
  const gsrc=g&&g.groups;
  if(gsrc&&GROUPS.some(x=>Array.isArray(gsrc[x.k]))){
    GROUPS.forEach(x=>(gsrc[x.k]||[]).forEach(t=>{const v=String(t||'').trim();if(v&&grp[x.k].indexOf(v)<0)grp[x.k].push(v);}));
  }else{
    const PUBLIC_RE=/公共|公用|共用|俱乐部提供|主办方提供|统一配备|营地提供|现场提供|团队装备|集体装备/;
    const SUGGEST_RE=/建议|可选|自愿|按喜好|依个人|个人喜好|推荐携带|自行决定/;
    const guessGroup=t=>PUBLIC_RE.test(t)?'public':(SUGGEST_RE.test(t)?'suggested':'required');
    items.forEach(it=>{
      const t=String((it&&it.text)||'').trim();if(!t)return;
      const k=(it.group==='suggested'||it.group==='public')?it.group:guessGroup(t);
      if(grp[k].indexOf(t)<0)grp[k].push(t);
    });
    (master&&master.checklist||[]).forEach(x=>{
      const t=String(x||'').trim();
      if(t&&!byText[t]&&!GROUPS.some(y=>grp[y.k].indexOf(t)>=0))grp[guessGroup(t)].push(t);
    });
  }
  const allTexts=GROUPS.reduce((a,x)=>a.concat(grp[x.k]),[]);
  const needCount=grp.required.length+grp.suggested.length;
  const okTexts=new Set(items.filter(it=>(it.matches||[]).length||(it.substitutes||[]).length)
    .map(it=>String(it.text||'').trim()));
  const chip=t=>'<div'+(okTexts.has(t)?' class="ok" title="商城有同功能装备"':'')+'>'+esc(t)+'</div>';
  const groupHtml=GROUPS.filter(x=>grp[x.k].length).map(x=>
    '<div class="pack-sec"><div class="pack-sec__head"><b>'+x.t+'</b>'
    +'<span class="pack-sec__hint">'+x.en+' · '+grp[x.k].length+' 项'
    +(x.k==='public'?' · 俱乐部统一提供':'')+'</span></div>'
    +'<div class="info-chips pack-chips">'+grp[x.k].map(chip).join('')+'</div></div>').join('');
  if(!g||!g.available||needCount===0)return groupHtml||'<div class="info-chips pack-chips"><div>出发前由俱乐部通知</div></div>';
  /* 装备优惠推荐（2026-11-26 用户要求）：只用「必带 + 建议」对应的商城装备，
     同一功能只推一款（商城有 10 款帽子也只推 1 款）；公共装备不推、extras 兜底不推。 */
  const o={canBuy:!!opts.canBuy&&typeof window.buy==='function',manage:!!opts.manage};
  const cand=[];
  GROUPS.filter(x=>x.k!=='public').forEach(x=>grp[x.k].forEach((t,ti)=>{
    const it=byText[t]||{};
    const nt=it.tags||[];
    const first=(it.matches||[])[0];
    const func=nt[0]||(first&&first.tags&&first.tags[0])||'other';
    const add=(p,sub)=>{
      if(!p)return;
      const pt=p.tags||[];
      const score=pt.filter(z=>nt.indexOf(z)>=0).length*2+(Number(p.stock)>0?1:0);
      cand.push({p:p,need:t,sub:!!sub,func:func,score:score,pri:x.k==='required'?0:1,order:ti});
    };
    (it.matches||[]).forEach(p=>add(p,false));
    (it.substitutes||[]).forEach(p=>add(p,true));
  }));
  /* 精确匹配优先于平替；同一功能、同一件商品都只出现一次
     （否则登山杖会既当「鞋的平替」又当「杖的正牌」列两遍，仍是同品类多款）。 */
  cand.sort((a,b)=>(a.sub?1:0)-(b.sub?1:0)||a.pri-b.pri||b.score-a.score||a.order-b.order||Number(b.p.id||0)-Number(a.p.id||0));
  const seenFunc={},seenPid={},picked=[];
  cand.forEach(c=>{
    const pid=Number(c.p.id||0)||('n:'+String(c.p.name||''));
    if(seenPid[pid]||seenFunc[c.func])return;
    seenPid[pid]=1;seenFunc[c.func]=1;picked.push(c);
  });
  const gearHtml=picked.length
    ? '<div class="pack-sec pack-sec--own"><div class="pack-sec__head"><b>装备优惠推荐</b>'
      +'<span class="pack-sec__count">'+picked.length+' 件</span>'
      +'<span class="pack-sec__hint">按必带与建议装备匹配 · 同功能只推一款 · 点开看规格与会员价</span></div>'
      +'<div class="pack-goods'+(picked.length===1?' pack-goods--1':'')+'">'
      +picked.map(c=>'<div class="pack-good">'+gearRow(c.p,o,c.sub)
        +'<div class="pack-needs"><span>'+esc(c.need)+'</span></div></div>').join('')
      +'</div></div>'
    : '';
  /* 运营视角补一句商城缺哪些品类（给老板补货看，顾客区不出现「缺货」字眼）。 */
  let missLine='';
  if(o.manage){
    const cats=[];
    items.forEach(it=>{
      const k=it.group||'required';if(k==='public')return;
      if((it.tags||[]).length&&!(it.matches||[]).length&&!(it.substitutes||[]).length){
        const l=(it.tagLabels||[])[0];if(l&&cats.indexOf(l)<0)cats.push(l);
      }
    });
    missLine=cats.length?'<div class="gear-missing">以下品类商城暂无，也未找到相近装备：'+esc(cats.join('、'))+'（可在商城上架补全）</div>':'';
  }
  const cov=g.coverage||{},md=g.memberDiscount||null;
  const head='<div class="gear-head"><span class="eyebrow">出行装备</span><span class="gear-summary">清单 '
    +needCount+' 项 · 商城可配 '+(Number(cov.matched||0)+Number(cov.substituted||0))+' 项'
    +(md?' · <b>会员价</b>':'')+'</span></div>';
  return head+groupHtml+gearHtml+missLine;
}
/* 费用说明的键名中文化。fees 是 AI 生成时落库的自由对象，键名常是 newCustomer /
   member / note 这类英文标识符 —— 直接渲染出来，顾客看到的是「newCustomer 498元/人」。
   与 ENUM_CN 同一套取舍：**表里没有的键原样显示**，宁可见到原始键名，也不要编一个
   不存在的中文名把信息改错。 */
const FEE_CN={
  newCustomer:'新客价',new_customer:'新客价',firstTime:'首次参加',first_time:'首次参加',
  member:'会员价',memberPrice:'会员价',vip:'会员价',
  original:'原价',list:'原价',standard:'标准价',regular:'标准价',
  child:'儿童价',kids:'儿童价',student:'学生价',
  deposit:'定金',balance:'尾款',remaining:'尾款',
  note:'说明',notes:'说明',remark:'说明',description:'说明',
  includes:'包含',included:'包含',excludes:'不包含',excluded:'不包含',
  /* 2026-10-23 用户截图实锤：AI 爱写 notIncluded（不包含），① FEE_CN 里没有这个键 →
     标签裸露成英文；② 极性判据 /include/i 会命中它 → 整行被打成 ✓ 绿 chip，
     「个人消费」被读成「已包含」。键与极性两处都补。 */
  notIncluded:'不包含',notincluded:'不包含',notInclude:'不包含',notinclude:'不包含',
  doesNotInclude:'不包含',doesnotinclude:'不包含',
  extra:'额外费用',extras:'额外费用',optional:'可选费用',
  gear:'装备租赁',rental:'装备租赁',insurance:'保险费',transport:'交通费',
  meal:'餐费',meals:'餐费',accommodation:'住宿费',ticket:'门票费',guide:'领队费',
  /* 真模型（通义千问）爱用的结构化键，2026-10-03 用户截图里裸露成 price/currency/condition/benefit。
     补这一批是因为模型输出形状是「自由对象」，键名集合比人工枚举宽得多 ——
     与 ENUM_CN 同一取舍：表里没有的键原样显示，宁可见到原始键名也不编错中文。 */
  price:'价格',amount:'金额',currency:'币种',unit:'单位',perPerson:'每人',per_person:'每人',
  discount:'优惠',discounts:'优惠',coupon:'优惠券',voucher:'代金券',
  condition:'条件',benefit:'权益',benefits:'权益',gift:'赠品',shoppingGift:'购物赠礼',
  shopping_gift:'购物赠礼',giftCondition:'赠礼条件',giftBenefit:'赠礼权益',
  deadline:'截止时间',validUntil:'有效期至',usage:'使用方式',limit:'限制',
  refundable:'是否可退',refund:'退款规则',depositNote:'定金说明',payment:'付款方式'
};
/* 费用说明里「值本身就是价格/币种」的键：直接并进父行的值，不单独占一行。
   否则会出现「价格 498」下面又一行「币种 积分」这种把读者当数据字段看的排版。 */
const FEE_INLINE_KEYS=new Set(['price','amount','currency','unit','perPerson','per_person']);
/* 费用说明：把 fees 对象渲染成可读的键值行，而不是一整块 JSON 代码。数组走 chips。
   真模型（通义千问等）输出的是**嵌套对象** —— fees.newCustomer = {price, includes:[...]}
   2026-10-03 用户截图实锤：只处理一层时 `JSON.stringify(v)` 把
   {"price":498,"includes":["icebreaker 200 Oasis T恤…"]} 原样印在页面上。
   规则：递归展开成子行，**任何一层都不许再出现 JSON 文本**。 */
function feeValueHtml(v,depth){
  depth=depth||0;
  if(v==null||v==='')return '';
  if(Array.isArray(v)){
    const items=v.map(x=>feeValueHtml(x,depth+1)).filter(Boolean);
    if(!items.length)return '';
    // 纯文本数组走 chips；元素本身是对象则已经渲染成子块，直接顺序铺开
    if(items.every(s=>s.indexOf('<div')!==0))return '<div class="info-chips">'+items.map(s=>'<div>'+s+'</div>').join('')+'</div>';
    return '<div class="fee-nest">'+items.join('')+'</div>';
  }
  if(typeof v==='object'){
    const keys=Object.keys(v).filter(k=>v[k]!=null&&v[k]!=='');
    if(!keys.length)return '';
    // price/currency/unit 这类「值本身就是价格/币种」的键合成一行「498 · 积分」，不逐个字段占行
    const inline=keys.filter(k=>FEE_INLINE_KEYS.has(String(k).replace(/[_\-\s]/g,'').toLowerCase())&&typeof v[k]!=='object');
    const inlineTxt=inline.map(k=>esc(String(v[k]))).filter(Boolean).join(' · ');
    const rest=keys.filter(k=>inline.indexOf(k)<0);
    const parts=[];
    if(inlineTxt)parts.push('<p class="fee-lead">'+inlineTxt+'</p>');
    if(rest.length)parts.push('<div class="fee-nest">'+rest.map(k=>{
      const label=FEE_CN[String(k)]||FEE_CN[String(k).replace(/[_\-\s]/g,'').toLowerCase()]||k;
      const raw=v[k];
      /* ★ 标量必须包一层 <p>：裸文本节点在 flex 容器里是**匿名 flex 项**，
         拿不到 `.fee-row>*:last-child{flex:1 1 auto;min-width:0}`，宽度会按内容参差
         —— 2026-10-03 实测「说明」被压成 22px 换行、同组「条件」294px。 */
      const inner=(raw!=null&&typeof raw!=='object')?('<p>'+esc(String(raw))+'</p>'):feeValueHtml(raw,depth+1);
      if(!inner)return '';
      return '<div class="fee-row'+(depth?' sub':'')+'"><b>'+esc(label)+'</b>'+inner+'</div>';
    }).join('')+'</div>');
    if(!parts.length)return '';
    /* ★ 多块（内联价格 + 子行）必须包成**一个**容器再返回。
       否则父行变成「标签 + 价格 + 子行」三个并列 flex 子项，全挤在同一行
       （2026-10-03 实测：新客价行里 498 与「包含」并排）。 */
    return parts.length===1?parts[0]:'<div class="fee-nest">'+parts.join('')+'</div>';
  }
  return esc(String(v));
}
/* 成本闸门（2026-10-06）：费项标签若命中成本专属词，绝不许渲染到顾客眼前（后端已剔除，
   这里再兜底一道，防住浏览器缓存/其它路径漏进来的老数据）。只拦成本专属词，绝不含泛词
   「费用」「价格」—— 否则会把公开的 `费用包含`、对外 `价格` 一并删掉。
   注：`对外报价` 含「报价」但不在下表，故不会被误删（对外报价是俱乐部想公开的价）。 */
const _COST_FEE_LABELS=['人均费用','人均单价','人均价','合计','总计','小计','单价','总价','总费用',
  '人均成本','成本','毛利','利润','净利','税金','税费','未含税','不含税','含税','税后','税前',
  '策划执行','策划费','管理费率','报价单','预算','结算','返点','提成','成本预估','费用结构',
  '费用条目','前期合计','前期计调','利润率'];
function isCostFeeLabel(label){const s=String(label||'');
  return _COST_FEE_LABELS.some(t=>s.indexOf(t)>=0);}
function feeListHtml(fees){
  fees=fees||{};
  // fees 本身可能是数组或单个对象（模型输出形状不固定），统一成键值对再渲染
  let pairs=[];
  if(Array.isArray(fees)){
    fees.forEach((x,i)=>{if(x!=null&&x!==''&&!isCostFeeLabel(x))pairs.push([String(i),x])});
  }else if(typeof fees==='object'){
    pairs=Object.keys(fees)
      .filter(k=>fees[k]!=null&&fees[k]!==''&&!isCostFeeLabel(k))
      // 值是成本措辞（如纯「¥3,806.55」）也一并丢弃
      .filter(k=>!isCostFeeLabel(fees[k]))
      .map(k=>[k,fees[k]]);
  }else if(fees!==''&&fees!=null){
    pairs=isCostFeeLabel(fees)?[]:[['',fees]];
  }
  /* 成本行被过滤光时返回空串（而不是「费用以活动通知为准」这句占位）——
     占位文案会让调用方以为还有内容，渲染出一个只有「费用说明 PRICE」标题的空壳栏目。
     真要提示顾客，交给调用方按「价格待定」统一处理。 */
  if(!pairs.length)return '';
  return '<div class="fee-list">'+pairs.map(([k,v])=>{
    const label=k?(FEE_CN[String(k)]||FEE_CN[String(k).replace(/[_\-\s]/g,'').toLowerCase()]||k):'';
    /* 「费用包含 / 费用不含」是资料里本来就分栏写给顾客的两组（✅ 含 / ❌ 不含）。
       在这里给整行打一个极性类，chips 的 ✓/✗ 由 CSS 按谱系统一下发 ——
       不往 feeValueHtml 里穿参数，嵌套多深的数组都能吃到同一个标记。
       ★ 必须先判负向：负向键（不含/notIncluded/excluded…）自身含 "includ"，
       正向判据写在前面会把「不包含」误判成 ✓（2026-10-23 用户截图实锤：
       notIncluded 整行绿 chip + ✓）。负向判据也要覆盖英文否定式 not…includ。 */
    const pol=/不含|不包含|未含|自理|自费|exclud|not[\s_-]*includ/i.test(String(k||''))?'is-no'
             :(/包含|含|includ/i.test(String(k||''))?'is-ok':'');
    // 顶层值传 depth=1：这样 feeValueHtml 展开出的子行才会带 `.sub`（缩进 + 76px 标签列）
    let inner=feeValueHtml(v,1);
    if(!inner)return '';
    if(inner.charAt(0)!=='<')inner='<p>'+inner+'</p>';   // 扁平标量也包 <p>，成为合法 flex 项
    /* 极性类（--ok/--no）只是叠加在基础类 fee-row 之上的修饰，必须保留 fee-row 这个基类，
       否则俱乐部端 .fee-row{display:flex} 的「标签 92px 列 + 内容」并排布局会失效（标签和正文堆叠）。 */
    const cls='fee-row'+(pol?' '+pol:'');
    if(!label)return '<div class="'+cls+'">'+inner+'</div>';
    return '<div class="'+cls+'"><b>'+esc(label)+'</b>'+inner+'</div>';
  }).join('')+'</div>';
}
/* 行程数据形状归一：模型（真模型尤其）会输出多种形状 ——
   字符串（"D1：抵达报国寺…"）、{time,text|content|desc}、{day,schedule|items|list:[...]}。
   过去渲染器只认 {time,text}，其他形状整段渲染成空行（2026-09-28 用户截图实锤：
   master.itinerary 明明有完整两天行程，「详细行程」却是空的）。统一归一成 {time,text} 行。 */
function itineraryRows(list){
  const rows=[];
  for(const x of (list||[])){
    if(typeof x==='string'){if(x.trim())rows.push({time:'',text:x.trim()});continue}
    if(!x||typeof x!=='object')continue;
    const day=x.day||x.date||x.title||'';
    const sched=x.schedule||x.items||x.list||x.details||x.arrange;
    if(Array.isArray(sched)){
      if(String(day).trim())rows.push({time:String(day).trim(),text:''});
      for(const s of sched){
        if(typeof s==='string'){if(s.trim())rows.push({time:'',text:s.trim()});continue}
        if(s&&typeof s==='object')rows.push({time:String(s.time||s.period||'').trim(),text:String(s.text||s.content||s.desc||s.detail||s.description||'').trim(),meta:(s.meta||null)});
      }
      continue;
    }
    rows.push({time:String(x.time||x.period||'').trim(),text:String(x.text||x.content||x.desc||x.detail||x.description||'').trim(),meta:(x.meta||null)});
  }
  return rows.filter(r=>r.time||r.text);
}
/* 「出发前知道」条目归一 + 拆小标题。
   AI 给的 items 有纯字符串（「高原反应：提前一周…」）也有 {title,text} 两种形状。
   ★ 只在「前半段确实像小标题」时才拆 —— 分隔符前 2~12 字、不含句读、后面还有正文。
     否则「请携带身份证原件，用于景区实名预约」这类整句会被误切成两半，反而更难读。 */
function infoNotes(list){
  const out=[];
  for(const x of (list||[])){
    if(x==null)continue;
    if(typeof x==='object'){
      const t=String(x.title||x.label||x.k||x.name||'').trim();
      const d=String(x.text||x.desc||x.content||x.detail||x.description||x.v||x.value||'').trim();
      if(!t&&!d)continue;
      out.push(t?{t,d}:{t:'',d:d});
      continue;
    }
    const s=String(x).trim();
    if(!s)continue;
    const m=s.match(/^([^\s：:｜|，。；！？,.!?]{2,12})\s*[：:｜|]\s*([\s\S]+)$/);
    if(m&&m[2].trim().length>=2)out.push({t:m[1].trim(),d:m[2].trim()});
    else out.push({t:'',d:s});
  }
  return out;
}
/* 自备项的品类图标：按关键词猜一个，猜不出就用通用背包。
   目的不是卖萌 —— 是让「这些请自己准备」和上面「商城可以配齐」的商品卡用同一套清单语言
   （图标方块 + 一行说明），而不是一堵虚线框。顺序有讲究：先判「雨衣」这种跨品类词，
   再判「衣/裤」，否则雨衣会落到服装图标上。 */
const PACK_EMOJI=[
  ['🪪',/身份证|证件|护照|户口|学生证|驾照|门票/],
  ['💊',/药|红景天|感冒|创可贴|晕车|葡萄糖|氧气|镇痛/],
  ['🧢',/帽/],
  ['🧴',/防晒|唇膏|护肤|洗漱|毛巾|牙刷|化妆品/],
  ['☂️',/雨衣|雨|伞/],
  ['🥾',/鞋|袜/],
  ['🧥',/衣|裤|外套|冲锋|羽绒|抓绒|帽子|手套|围巾/],
  ['🕶️',/墨镜|太阳镜|眼镜/],
  ['🎒',/包|行李|箱/],
  ['🔦',/手电|头灯|照明|灯/],
  ['🔋',/充电|电源|数据线|插头|电池/],
  ['📷',/相机|拍照|手机|摄影/],
  ['💵',/现金|零钱|支付/],
  ['🍫',/零食|能量|干粮|巧克力|补给|路餐/],
  ['🥤',/水杯|保温杯|水壶|饮用水|热水/],
  ['🧗',/登山杖|护膝|冰爪|雪套/],
];
function packEmoji(t){
  const s=String(t==null?'':t);
  for(const e of PACK_EMOJI){ if(e[1].test(s))return e[0]; }
  return '🎒';
}
/* ★ 逐日行程折叠（2026-10-08 用户要求，用户截图实锤）：多日行程在页面上是一条条平铺，
   3 天就是二三十行，顾客要滑很久才能看到费用与报名；「哪几行属于哪一天」还得靠
   「Day 1 06:30」这种前缀去认。现在按天收成一条：DAY n ／ 时间范围 ／ 当天前几项预告 ／ N 项，
   点开才展开当天明细（与主流 OTA 的行程卡一致）。**单日活动保持原来的平铺**，不套多余一层。 */
const _DAY_CN={'一':'1','二':'2','三':'3','四':'4','五':'5','六':'6','七':'7','八':'8','九':'9','十':'10'};
function dayNumOf(s){
  const t=String(s==null?'':s).trim();
  let m=t.match(/^(?:day|d)\s*([0-9]{1,2})\b/i);
  if(m)return String(Number(m[1]));
  m=t.match(/^第\s*([0-9]{1,2}|[一二三四五六七八九十])\s*[天日]/);
  if(m){const v=m[1];return /^[0-9]+$/.test(v)?String(Number(v)):(_DAY_CN[v]||'');}
  return '';
}
function stripDayPrefix(s){
  return String(s==null?'':s)
    .replace(/^\s*(?:day|d)\s*[0-9]{1,2}\s*[·:：\-–—,，、.．]?\s*/i,'')
    .replace(/^\s*第\s*(?:[0-9]{1,2}|[一二三四五六七八九十])\s*[天日]\s*[·:：\-–—,，、.．]?\s*/,'')
    .trim();
}
/* 归一后的行按天分组。日期前缀既可能在 time（"Day 1 06:30"）也可能在 text（"Day 1：抵达营地"）；
   `{day,schedule:[…]}` 这类嵌套形状经 itineraryRows 会变成一条「Day N / 空正文」的标题行 ——
   所以纯标题行只用来开新分组，不产出数据行。
   ★ 每日元信息（2026-10-29 新增）：Day 包装项可带 `meta`（住宿/餐饮/车辆 等短标签），
   挂到对应分组上，在折叠摘要里以芯片呈现 —— 让「逐日行程」一眼看到当天住哪、吃什么、怎么走，
   而不是只列时刻。纯标题行只开组、不产数据行，meta 仍随组保留。 */
function itineraryGroups(list){
  const out=[],seen={};let cur=null;
  // 先把「Day 包装项」的 meta 按天号记下来（扁平化会丢掉包装层，需提前取）
  const metaByNum={};
  for(const x of (list||[])){
    if(!x||typeof x!=='object')continue;
    const dw=x.day||x.date||x.title||'';
    const num=dayNumOf(String(dw).trim());
    if(num&&x.meta)metaByNum[num]=x.meta;
  }
  for(const r of itineraryRows(list)){
    const rawT=(r.time||'').trim(),rawX=(r.text||'').trim();
    const num=dayNumOf(rawT)||dayNumOf(rawX);
    let time=rawT,text=rawX;
    if(num){time=stripDayPrefix(rawT);if(!time)text=stripDayPrefix(rawX);}
    if(num){
      if(!seen[num]){cur={num:num,rows:[],meta:metaByNum[num]||null};seen[num]=cur;out.push(cur);}
      else cur=seen[num];
      if(!text)continue;
    }else if(!cur){
      cur={num:'',rows:[],meta:null};out.push(cur);
    }
    cur.rows.push({time:time,text:text,meta:r.meta||null});
  }
  return out.filter(g=>g.rows.length);
}
function itinRowHtml(x){return `<div>${x.time?`<b>${esc(x.time)}</b>`:''}<p>${esc(x.text)}</p>${_metaChips(x.meta)}</div>`;}
function itinDigest(rows){
  const t=rows.map(r=>r.text).filter(Boolean).join(' · ');
  return t.length>38?t.slice(0,38)+'…':t;
}
/* 每日元信息 chips：把「住宿/餐饮/车辆」这类短标签渲染成圆胶囊。
   支持两种来源形状：纯字符串数组（['住宿：当地四星','餐饮：含早']）或
   {label,text}/{label,value} 对象数组；空/缺失一律返回空串（不影响旧数据）。 */
function _metaChips(meta){
  const arr=Array.isArray(meta)?meta:[];
  const parts=arr.filter(x=>x!=null&&String(x).trim()!=='').map(x=>{
    if(typeof x==='object'){const l=String(x.label||'').trim();const t=String(x.text||x.value||'').trim();return (l?l+'：':'')+t;}
    return String(x).trim();
  }).filter(Boolean);
  if(!parts.length)return '';
  return `<div class="tl-meta">${parts.map(p=>`<span class="tl-chip">${esc(p)}</span>`).join('')}</div>`;
}
function itineraryBodyHtml(master){
  const groups=itineraryGroups((master||{}).itinerary);
  let all=[];groups.forEach(g=>{all=all.concat(g.rows)});
  if(!all.length)return '<p class="sub">以最终活动通知为准</p>';
  // 只有一天、或资料里压根没有日期前缀 → 保持平铺，不给单日行程套一层折叠
  if(groups.length<2||!groups.some(g=>g.num))return `<div class="detail-list">${all.map(itinRowHtml).join('')}</div>`;
  return '<div class="itin-days">'+groups.map((g,i)=>{
    const times=g.rows.map(r=>r.time).filter(Boolean);
    const range=times.length?(times[0]+(times.length>1&&times[times.length-1]!==times[0]?' – '+times[times.length-1]:'')):'';
    return `<details class="itin-day"${i===0?' open':''}>`
      +`<summary><span class="itin-day__no"><i>DAY</i><b>${esc(g.num||String(i+1))}</b></span>`
      +`<span class="itin-day__main"><b class="itin-day__range">${esc(range||('第 '+(i+1)+' 天'))}</b>`
      +`<small class="itin-day__digest">${esc(itinDigest(g.rows))}</small></span>`
      +`<span class="itin-day__count">${g.rows.length} 项</span>`
      +`${g.meta?`<span class="itin-day__meta">${_metaChips(g.meta)}</span>`:''}</summary>`
      +`<div class="detail-list">${g.rows.map(itinRowHtml).join('')}</div></details>`;
  }).join('')+'</div>';
}
/* detail.blocks 里已经排过行程时，结构化区不再重复渲染同一份 master.itinerary——
   此前「把一天安排得刚刚好」(promo timeline) 与「详细行程 ITINERARY」是同一份数据渲染两遍，
   同一页出现两次行程，是用户看到的"详情重复出现"。 */
function promoHasItinerary(detail){return ((detail||{}).blocks||[]).some(b=>b&&b.type==='timeline'&&itineraryRows(b.items||b.body||[]).length)}
/* 跳过结构化「详细行程」的前提是 timeline 确实覆盖了同一份行程。
   mock 时代两者是同一份数据，跳过没问题；真模型会各写各的——实测出现过
   timeline 放编辑精选、master.itinerary 装着完整逐日行程却被跳过，
   顾客整页看不到完整行程。所以只有 itinerary 文本确实被 timeline 覆盖时才跳过。 */
function infoStackSkip(detail,master){
  const tls=((detail||{}).blocks||[]).filter(b=>b&&b.type==='timeline');
  if(!tls.length)return [];
  const tlText=tls.map(b=>itineraryRows(b.items||b.body||[]).map(r=>(r.time+' '+r.text).trim()).join(' ')).join(' ');
  const itText=itineraryRows((master||{}).itinerary).map(r=>(r.time+' '+r.text).trim()).join(' ');
  return (itText&&tlText&&tlText.includes(itText.slice(0,120)))?['itinerary']:[];
}
/* 详情页很长，给一条页内跳转，避免"不知道下面还有什么"。用 scrollIntoView 而不是 <a href="#…">，
   避免和可能存在的 hash 路由打架。 */
function jumpTo(id){const el=document.getElementById(id);if(!el)return;el.scrollIntoView({behavior:'smooth',block:'start'});
  // 点击立即高亮，不等 observer 追上来（长页面滚动中途 observer 会连跳几档）。
  document.querySelectorAll('.detail-nav__item').forEach(b=>b.classList.toggle('active',b.dataset.dnav===id));}
function detailNavHtml(items){
  if(!items||!items.length)return '';
  // 调用方拿到返回值后立刻 innerHTML；延迟初始化 scrollspy 落在赋值之后。
  setTimeout(initDetailNav,80);
  return '<div class="detail-nav">'+items.map(([id,label])=>`<button type="button" class="detail-nav__item" data-dnav="${id}" onclick="jumpTo('${id}')">${esc(label)}</button>`).join('')+'</div>';
}
/* scrollspy：滚动到哪个区块，导航就高亮到哪一项；激活项自动横向滚进可视区。 */
function initDetailNav(){
  const nav=document.querySelector('.detail-nav');if(!nav)return;
  const btns=[...nav.querySelectorAll('.detail-nav__item')];if(!btns.length)return;
  if(window.__dnavObs)window.__dnavObs.disconnect();
  const setActive=id=>{btns.forEach(b=>{const on=b.dataset.dnav===id;b.classList.toggle('active',on);
    if(on&&nav.scrollWidth>nav.clientWidth){const x=b.offsetLeft-(nav.clientWidth-b.offsetWidth)/2;nav.scrollTo({left:Math.max(0,x),behavior:'smooth'});}});};
  setActive(btns[0].dataset.dnav);
  const secs=btns.map(b=>document.getElementById(b.dataset.dnav)).filter(Boolean);
  const obs=new IntersectionObserver(es=>{
    const vis=es.filter(e=>e.isIntersecting).sort((a,b)=>a.boundingClientRect.top-b.boundingClientRect.top)[0];
    if(vis)setActive(vis.target.id);
  },{rootMargin:'-12% 0px -68% 0px'});
  secs.forEach(s=>obs.observe(s));
  window.__dnavObs=obs;
}
function renderInfoStack(master,opts={}){
  const skip=opts.skip||[],has=k=>skip.indexOf(k)<0;
  let h='<div class="info-stack polished">';
  // 多日行程走按天折叠（itineraryBodyHtml），单日仍是平铺
  if(has('itinerary'))h+=`<details open class="info-sec"><summary>详细行程 <span>ITINERARY</span></summary>${itineraryBodyHtml(master)}</details>`;
  /* 成本闸门（2026-10-06）：费用说明整块按内容决定是否渲染。
     成本行被后端/本地过滤后如果一条都不剩，就不要留一个只有「费用说明 PRICE」标题的空壳 ——
     那既是个空栏目，又在提示顾客「这里原本有价格」。价格待定时由priceHtml 显示「价格待定」。
     ★ 2026-10-08 用户截图实锤「这里的费用说明为空」：内容其实在（fees 有 6 项），
     但这里写的是 `<details${has('itinerary')?'':' open'}>` —— 只要页面同时有「详细行程」，
     费用说明就**默认折叠**；而 .info-stack summary 是 display:flex，浏览器不再画那个三角，
     折叠态看起来就是一个只有标题的空壳。费用是顾客下决心前必看的一项，一律默认展开。 */
  if(has('fees')){
    const feeBody=feeListHtml(master.fees);
    if(feeBody&&feeBody.replace(/<[^>]*>/g,'').trim())h+=`<details open class="info-sec"><summary>费用说明 <span>PRICE</span></summary>${feeBody}</details>`;
  }
  if(has('packing'))h+=`<details open><summary>出行清单 <span>PACKING</span></summary>${renderPacking(master,opts)}</details>`;
  return h+'</div>';
}

/* 枚举值中文化：同一个 status 在整个后台要长一样。此前「报名管理」把 draft / published、
   平台端把 pro / active 这类原始枚举直接摆在页面上，中文界面里突然蹦出英文单词。
   未知值原样返回——宁可显示原始值，也不要编一个不存在的中文名。 */
const ENUM_CN={
  active:'已启用',inactive:'已停用',disabled:'已停用',pending:'待处理',rejected:'已拒绝',
  draft:'草稿',published:'已发布',archived:'已归档',cancelled:'已取消',canceled:'已取消',
  paid:'已付款',unpaid:'待付款',open:'开放中',closed:'已关闭',ready:'就绪',failed:'失败',
  processing:'处理中',completed:'已完成',shipped:'已发货',delivered:'已签收',refunded:'已退款',
  requested:'待处理',approved:'已通过',settled:'已结算',preparing:'准备中',arrived:'已到达',
  in_progress:'进行中',expired:'已过期',
  /* 售后流程的六个态此前没进来，中文界面会直接漏出 pending_review / awaiting_return 这类原始枚举。
     放在 shared 里而不是某一端，是为了让四端显示同一个名字。 */
  pending_review:'待审核',reviewing:'审核中',awaiting_return:'待寄回',returned:'已寄回',
  return_in_transit:'退回途中',approved_pending_refund:'待退款',refund_processing:'退款中',
  exchange_pending_shipment:'待换货发出',exchanging:'换货中',exchanged:'已换货',
  /* 进销存 V1 商品状态机（与库存状态分离）：草稿 / 待入库 / 部分入库 / 待上架 / 已上架 / 已下架 / 停用 */
  pending_inbound:'待入库',partially_received:'部分入库',pending_listing:'待上架',
  discontinued:'已停用',in_stock:'有货',low_stock:'库存偏低',out_of_stock:'售罄',restocking:'补货中',
  /* 退款 / 券 / 售后补充：避免退款中、部分退款、已过期等枚举漏成英文 */
  refunding:'退款中',partial_requested:'部分退款申请中',partial_processing:'部分退款处理中',
  partial:'部分退款',succeeded:'退款完成',issued:'可用',expired:'已过期',redeemed:'已核销',held:'占用中',used:'已使用'
};
function enumCn(v,fallback){
  const k=String(v==null?'':v).trim();
  if(!k)return fallback==null?'—':fallback;
  return ENUM_CN[k]||ENUM_CN[k.toLowerCase()]||fallback||k;
}

// Logout must revoke the session on the server, not just hide the current UI.
document.addEventListener('DOMContentLoaded',()=>{
  if(!clubosCookie('clubos_csrf')||location.pathname==='/login')return;
  /* C 端「我的」已经有列表内的退出入口（index.html 的 .wme-li--out）。
     再浮一个按钮等于同一件事给两个入口，而且它 fixed 在右下角会压住
     「远拓户外 · MEMBER」那行页脚 —— 页面里有这个入口就不再注入。 */
  if(document.querySelector('.wme-li--out'))return;
  const button=document.createElement('button');button.type='button';button.textContent='退出登录';
  /* 定位交给 CSS（.logout-fab）：C 端底部有一条固定 tab bar，按钮浮在右下角会把
     第 4 个 tab「订单」整块盖住、那个入口点不到。有 tab bar 时按钮上移，并给页面留出底部空间。 */
  button.className='btn ghost logout-fab';
  button.onclick=async()=>{try{await api('/api/auth/logout',{method:'POST'})}finally{try{localStorage.removeItem('clubos_token')}catch(e){};const _sc=new URLSearchParams(location.search).get('sharecode');location.href='/login'+(_sc?('?sharecode='+encodeURIComponent(_sc)):'')}};
  document.body.appendChild(button);
  if(document.querySelector('.web-nav'))document.body.classList.add('has-webbar');
});

/* ---- 骨架屏 skeleton（组件层 .skeleton 已定义在 ux/clubos-ux.css）---- */
function skelRows(n=4,h=14){let o='';for(let i=0;i<n;i++)o+=`<div class="skeleton" style="height:${h}px;margin:9px 0"></div>`;return o}
function skel(sel,n=4,h=14){const el=$(sel);if(!el)return;el.innerHTML=skelRows(n,h);clearTimeout(el.__skelT);
  el.__skelT=setTimeout(()=>{const c=[...el.children];
    if(c.length&&c.every(x=>x.classList&&x.classList.contains('skeleton')))
      el.innerHTML='<div class="empty">加载超时，请刷新重试</div>'},10000)}

/* ===== 弹窗可访问性会话：焦点进入 / Tab 圈闭 / Esc 逐层关闭 / 背景滚动锁 =====
   全站有三套 overlay（本文件的 uxDialog、clubos-ux.js 的 uxForm、payment-experience.js 的
   支付 sheet）。改之前只有 uxForm 这一套自带键盘与焦点行为，uxDialog（= showConfirm /
   showAlert / showForm，全站 70+ 个调用点，删除确认、报名确认、提示都走它）与 club 端的
   .modal 什么都没有 —— 实测：打开后焦点仍在 <body>、背景能滚、Tab 直接跑到弹窗背后的页面上、
   Esc 关不掉、也没有 aria-labelledby。这里把同一套能力抽成一个可复用的「会话」，
   三套 overlay 共用一份实现，行为不再分叉。

   实现要点：
     · 弹窗可以叠（uxForm 里再开一个确认框）：用栈，Esc 只关最上层那一层；
     · 背景滚动锁用引用计数，叠了多层时只在最后一层关闭后解锁；
     · 关闭后把焦点还给「打开它的那个元素」，键盘用户不会掉到页面顶部；
     · 聚焦键用捕获阶段并在消费掉 Esc/Tab 时 stopPropagation，避免同时关掉下层的弹窗
       或移动端导航抽屉。 */
const _uxDlgStack=[];let _uxScrollLocks=0,_uxDlgSeq=0;
const _UX_FOCUSABLE='a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
function _uxFocusables(root){return [...root.querySelectorAll(_UX_FOCUSABLE)].filter(el=>el.getClientRects().length>0)}
/* ===== P2-1（2026-11-14）弹层单例 =====
   真浏览器实测：桌面连续点 5 个「＋」会叠出 15 个可见 dialog，要按 3 次 Esc 才清空。
   根因：uxDialog（本文件）与 uxForm（clubos-ux.js）各自 append 一层 .ux-overlay，
   谁也不知道对方存在；换一种券 / 活动类型时没先取消，就层层堆叠，用户觉得「点不动 / 关不掉」。
   规则：
     · 「根弹层」（由页面上的按钮触发）新开前，先关掉所有旧的根弹层；
     · 「嵌套弹层」（由弹层内部元素触发，例如详情里点「编辑」）允许叠一层；
     · 硬上限 3 层，杜绝极端情况下继续堆积。
   每层都必须挂幂等的 .uxClose，关闭时同步注销注册并让自己的 Promise 以「取消」收尾。 */
const _uxOverlays=[];const UX_OVERLAY_MAX=2;
/* 「嵌套」只看本次 click 的同步触发源，且用微任务立刻失效：
   · 点弹层内部的按钮（详情 → 编辑）→ 同一次 click 内开新层，算嵌套；
   · 点页面上的另一个「＋」（含自动化 element.click()）→ 算根层，旧层被关掉；
   · 异步链（await 之后才开弹层）→ 标记已失效，算根层，避免「提交中」的旧表单挂在背景。
   不用 document.activeElement 判定：弹层会把焦点留在自己里面，程序化点页面按钮时会误判成嵌套。 */
let _uxOpenFromOverlay=false;
document.addEventListener('click',e=>{
  const t=e.target;
  _uxOpenFromOverlay=!!(t&&typeof t.closest==='function'
    &&_uxOverlays.some(ov=>ov.isConnected&&ov.contains(t)));
  Promise.resolve().then(()=>{_uxOpenFromOverlay=false});
},true);
function uxOverlayNested(){return _uxOpenFromOverlay}
function uxRegisterOverlay(ov,nested){
  if(nested)ov.dataset.uxNested='1';
  else for(const old of [..._uxOverlays]){
    if(old===ov||!old.isConnected)continue;
    /* 新根层要连旧根层的嵌套子层一起清掉，否则「详情 + 编辑」的子层会孤零零浮在新层上面。 */
    try{old.uxClose?old.uxClose():old.remove()}catch(_){try{old.remove()}catch(__){}}
  }
  _uxOverlays.push(ov);
  while(_uxOverlays.length>UX_OVERLAY_MAX){
    const oldest=_uxOverlays.shift();
    try{oldest.uxClose?oldest.uxClose():oldest.remove()}catch(_){try{oldest.remove()}catch(__){}}
  }
}
function uxUnregisterOverlay(ov){const i=_uxOverlays.indexOf(ov);if(i>=0)_uxOverlays.splice(i,1)}
/* 给真浏览器验收用：返回当前仍挂在页面上的弹层数（V10 / V11）。 */
window.uxOverlayCount=()=>_uxOverlays.filter(o=>o.isConnected).length;
window.uxRegisterOverlay=uxRegisterOverlay;
window.uxUnregisterOverlay=uxUnregisterOverlay;
window.uxOverlayNested=uxOverlayNested;
function uxDialogSession(root,{onEscape=null,initialFocus=null}={}){
  const prior=document.activeElement;
  const session={root};
  const onKey=e=>{
    if(_uxDlgStack[_uxDlgStack.length-1]!==session)return;      /* 只由最上层响应 */
    if(e.key==='Escape'){e.stopPropagation();if(onEscape)onEscape();return}
    if(e.key!=='Tab')return;
    const f=_uxFocusables(root);
    if(!f.length){e.preventDefault();root.focus?.();return}
    const first=f[0],last=f[f.length-1];
    const here=root.contains(document.activeElement)?document.activeElement:null;
    if(e.shiftKey&&(!here||here===first)){e.preventDefault();last.focus()}
    else if(!e.shiftKey&&(!here||here===last)){e.preventDefault();first.focus()}
  };
  session.release=()=>{
    const i=_uxDlgStack.indexOf(session);if(i<0)return;
    _uxDlgStack.splice(i,1);document.removeEventListener('keydown',onKey,true);
    /* 解锁前再看一眼「层里还有没有别的 overlay」：uxForm、渠道预览等各自管理 body 滚动
       （不参与这里的引用计数），只按计数解锁会把它们的锁一起解掉；同时必须把「正在释放的
       这一层自己」排除掉，否则关掉最后一层弹窗后滚动会永久锁住。 */
    if(--_uxScrollLocks<=0){
      _uxScrollLocks=0;
      const others=[...document.querySelectorAll('.ux-overlay,.modal.show')].filter(el=>el!==root);
      if(!others.length)document.body.style.overflow='';
    }
    if(prior&&prior.isConnected&&typeof prior.focus==='function'){try{prior.focus({preventScroll:true})}catch(_){prior.focus()}}
  };
  _uxDlgStack.push(session);
  if(_uxScrollLocks++===0)document.body.style.overflow='hidden';
  document.addEventListener('keydown',onKey,true);
  /* initialFocus:false 表示「明确不要抢焦点」：手机端抽屉自动 focus 搜索框会唤起
     软键盘遮住菜单。其它调用方传 string / undefined，行为完全不变。 */
  if(initialFocus!==false){
    const pick=typeof initialFocus==='string'?root.querySelector(initialFocus):initialFocus;
    const target=pick||_uxFocusables(root)[0]||root;
    try{target.focus({preventScroll:true})}catch(_){target?.focus?.()}
  }
  return session;
}
window.uxDialogSession=uxDialogSession;

/* ===== 原生弹窗替代层：结构化表单 / 确认弹窗 / 信息弹窗（替换 prompt/confirm/alert）===== */
function uxDialog({title='',desc='',body='',foot='',wide=false,onClose=null,initialFocus=null,nested=null}={}){
  /* P2-1：默认按「触发源」判定是否嵌套；nested 可显式覆盖。 */
  const isNested=(nested===null)?uxOverlayNested():!!nested;
  const ov=document.createElement('div');ov.className='ux-overlay';
  const titleId='uxdlg-title-'+(++_uxDlgSeq);
  ov.innerHTML=`<div class="ux-dialog${wide?' wide':''}" role="dialog" aria-modal="true" aria-labelledby="${titleId}" tabindex="-1">
    <div class="ux-dialog-head"><div><h2 id="${titleId}">${esc(title)}</h2>${desc?`<p>${esc(desc)}</p>`:''}</div><button class="ux-x" type="button" aria-label="关闭">×</button></div>
    ${body?`<div class="ux-dialog-body">${body}</div>`:''}${foot?`<div class="ux-dialog-foot">${foot}</div>`:''}</div>`;
  document.body.appendChild(ov);
  uxRegisterOverlay(ov,isNested);
  let closed=false,session=null;
  /* uxClose 幂等：取消/×/点遮罩/写请求落定后的持有回调/单例替换都走它，只会真正释放一次。 */
  const close=()=>{if(closed)return;closed=true;session&&session.release();ov.remove();uxUnregisterOverlay(ov);if(onClose)onClose()};
  ov.uxClose=close;
  ov.querySelector('.ux-x').onclick=close;
  ov.onclick=e=>{if(e.target===ov)close()};
  /* foot 里的 [data-ok]（各端「关闭 / 知道了」按钮）原本没有任何行为，点了没反应 ——
     弹窗只能靠 × / 点遮罩 / Esc 关。这里补上默认关闭；showConfirm 随后会在自己那一层重新覆盖。 */
  const footOk=ov.querySelector('.ux-dialog-foot [data-ok]');
  if(footOk&&!footOk.onclick)footOk.onclick=()=>close();
  session=uxDialogSession(ov,{onEscape:close,initialFocus:initialFocus||ov.querySelector('.ux-dialog')});
  return ov;
}
function showConfirm({title='请确认',message='',confirmText='确认',cancelText='取消',danger=false}={}){
  return new Promise(res=>{
    let done=false;const fin=v=>{if(done)return;done=true;res(v)};
    /* 破坏性确认默认聚焦「取消」，回车/空格不会误触发删除；普通确认才聚焦主按钮。 */
    const ov=uxDialog({title,desc:message,onClose:()=>fin(false),initialFocus:danger?'[data-cancel]':'[data-ok]',foot:`<button class="btn ghost" type="button" data-cancel>${esc(cancelText)}</button><button class="btn ${danger?'danger':''}" type="button" data-ok>${esc(confirmText)}</button>`});
    ov.querySelector('[data-cancel]').onclick=()=>{ov.uxClose();fin(false)};
    ov.querySelector('[data-ok]').onclick=()=>{_holdDialogUntilIdle(ov,ov.querySelector('[data-ok]'),()=>ov.uxClose());fin(true)};
  });
}
function showAlert({title='提示',message='',okText='知道了',wide=false}={}){
  return new Promise(res=>{
    let done=false;const fin=()=>{if(done)return;done=true;res()};
    /* 2026-11-16 闪退修复②：alert 永远是顶层通知，必须 nested。
       alert 多从异步链深处弹出（catch 上传失败 / 校验失败），此时 P2-1 的
       「同步 click 触发源」判定早已失效 → 被判成根层 → 单例替换会把
       还开着的宿主弹窗（如营位编辑弹窗）整个关掉 —— 用户视角＝保存失败
       提示一闪，编辑页闪退，又得重新进来编辑。alert 只该叠在宿主之上。 */
    const ov=uxDialog({title,desc:message,wide,nested:true,onClose:fin,initialFocus:'[data-ok]',foot:`<button class="btn" type="button" data-ok>${esc(okText)}</button>`});
    ov.querySelector('[data-ok]').onclick=()=>{ov.uxClose();fin()};
  });
}
/* ===== #830 后台「下拉选择」统一改为直接点选 =====
   原生 <select> 在后台表单里要先点开菜单、再在长列表里滚动找那一项。
   但后台绝大多数选择只有两三个选项（参与/不参与、启用/停用、帐篷位/房车位），
   为一个 2 选 1 付一次展开 + 一次查找的成本，纯属自找麻烦。
   这里统一成 radio 形态的「直接点选」：圆点 + 文字，全部选项一眼可见，点一下就选中。

   · 选项 ≤ 8 → 铺成可点选的圆点行（默认竖排；row=true 时横排）。
   · 选项 > 8 → 保留原生 select（城市 / 品牌 / 仓库这类长列表摊开反而更难用）。

   取值方式完全不变：控件内保留一个同名 hidden input，
   form.elements.namedItem(name) / #f_name / #uxf_name 都还能读到值；
   需要联动时把 onchange 写在 hidden input 上，点选会补发一次 change 事件。 */
function uxChoiceHtml({id='',name='',value=null,options=[],row=false,onchange='',max=8,cls='',attrs=''}={}){
  const opts=(options||[]).map(o=>({value:String(o.value),label:String(o.label??o.value)}));
  const cur=opts.find(o=>o.value===String(value))?String(value):(opts.length?opts[0].value:'');
  if(opts.length>max){
    return `<select id="${id}" name="${name}" class="ux-choice-native ${esc(cls||'')}"${attrs?` ${attrs}`:''}${onchange?` onchange="${onchange}"`:''}>${opts.map(o=>`<option value="${esc(o.value)}"${o.value===cur?' selected':''}>${esc(o.label)}</option>`).join('')}</select>`;
  }
  return `<div class="ux-choice${row?' ux-choice--row':''}" data-ux-choice>
    <input type="hidden" id="${id}" name="${name}" value="${esc(cur)}"${attrs?` ${attrs}`:''}${onchange?` onchange="${onchange}"`:''}>
    ${opts.map(o=>`<button type="button" class="ux-choice__opt${o.value===cur?' on':''}" data-value="${esc(o.value)}" aria-pressed="${o.value===cur?'true':'false'}"><span class="ux-choice__dot" aria-hidden="true"></span><span class="ux-choice__txt">${esc(o.label)}</span></button>`).join('')}
  </div>`;
}
window.uxChoiceHtml=uxChoiceHtml;

/* 点选用事件委托：后台弹层都是动态拼出来的，逐个绑 onclick 容易漏。
   选中后给 hidden input 补发一次 change —— 这样原来写在 select 上的
   onchange="xxx(this.value)" 只要原样搬到 hidden input 上就继续有效。 */
window.uxChoiceSet=function(target,value){
  const node=(typeof target==='string')?document.querySelector(target):target;
  if(!node)return;
  const wrap=(node.classList&&node.classList.contains('ux-choice'))?node:node.closest('[data-ux-choice]');
  if(!wrap)return;
  const hid=wrap.querySelector('input[type=hidden]');if(!hid)return;
  const v=String(value);
  const changed=hid.value!==v;
  hid.value=v;
  wrap.querySelectorAll('.ux-choice__opt').forEach(x=>{
    const on=x.getAttribute('data-value')===v;
    x.classList.toggle('on',on);x.setAttribute('aria-pressed',on?'true':'false');
  });
  /* 先改值再发事件：回调里若又设置同一字段，值已相等 → 不会递归。
     input + change 都补发：原生 select 用户点选时两个事件都会来，
     监听 input 的「表单变脏」之类逻辑才不会漏判。 */
  if(changed){
    try{hid.dispatchEvent(new Event('input',{bubbles:true}))}catch(_){}
    try{hid.dispatchEvent(new Event('change',{bubbles:true}))}catch(_){}
  }
};
document.addEventListener('click',e=>{
  const btn=(e.target&&e.target.closest)?e.target.closest('.ux-choice__opt'):null;
  if(!btn)return;
  const box=btn.closest('[data-ux-choice]');if(!box)return;
  window.uxChoiceSet(box,btn.getAttribute('data-value'));
});

function showForm({title='',desc='',fields=[],submitText='提交',validate=null,wide=false}={}){
  const body=fields.map(f=>{
    const id='uxf_'+f.name,val=esc(f.value??'');
    let ctrl;
    if(f.type==='textarea')ctrl=`<textarea id="${id}" name="${f.name}" placeholder="${esc(f.placeholder||'')}">${val}</textarea>`;
    else if(f.type==='select')ctrl=uxChoiceHtml({id:id,name:f.name,value:f.value,options:f.options||[]});
    else if(f.type==='imagepath'){
      /* 2026-12-10：图片路径字段（可手填 /static/... 路径，也可本地上传）。
         上传端点由 f.uploadUrl 指定（平台端传 /api/platform/uploads/image）；
         不传则回落俱乐部 /biz-section/image。落库只存 URL，不存 base64。
         取值仍由内部 text input 的 name/id 承接，提交收集逻辑零改动。 */
      ctrl=`<div style="display:flex;gap:8px;align-items:center"><input id="${id}" name="${f.name}" type="text" value="${val}" placeholder="${esc(f.placeholder||'')}" autocomplete="off" ${f.required?'data-req=1':''}><button type="button" class="btn ghost" style="flex:0 0 auto" data-upload>本地上传</button><input type="file" accept="image/*" style="display:none" data-file></div>`;
    }
    else ctrl=`<input id="${id}" name="${f.name}" type="${f.type||'text'}" value="${val}" placeholder="${esc(f.placeholder||'')}" ${f.required?'data-req=1':''} ${f.step!==undefined?`step="${f.step}"`:''} ${f.min!==undefined?`min="${f.min}"`:''}>`;
    /* 点选控件里第一个可聚焦元素是按钮，用 <label for> 包它会被 label 的
       激活行为误触发（点标签文字 = 选了第一项）。所以选择类字段的标题改成 div。 */
    const head=(f.type==='select')
      ?`<div class="ux-field__t">${esc(f.label)}${f.required?' <em>*</em>':''}</div>`
      :`<label for="${id}">${esc(f.label)}${f.required?' <em>*</em>':''}</label>`;
    return `<div class="ux-field">${head}${ctrl}${f.help?`<small>${esc(f.help)}</small>`:''}</div>`;
  }).join('');
  return new Promise(resolve=>{
    let done=false;const fin=v=>{if(done)return;done=true;resolve(v)};
    const ov=uxDialog({title,desc,wide,body,onClose:()=>fin(null),initialFocus:'input:not([type=file]),select,textarea',foot:`<button class="btn ghost" type="button" data-cancel>取消</button><button class="btn" type="button" data-submit>${esc(submitText)}</button>`});
    /* imagepath 本地上传接线（f.uploadUrl 优先，回落俱乐部上传端点） */
    for(const f of fields){
      if(f.type!=='imagepath')continue;
      const text=ov.querySelector('#uxf_'+f.name);if(!text)continue;
      const wrap=text.closest('div');
      const upBtn=wrap&&wrap.querySelector('[data-upload]'),upFile=wrap&&wrap.querySelector('[data-file]');
      if(!upBtn||!upFile)continue;
      upBtn.onclick=()=>upFile.click();
      upFile.onchange=async()=>{
        const picked=upFile.files&&upFile.files[0];if(!picked)return;
        const fd=new FormData();fd.append('file',picked);
        upBtn.disabled=true;upBtn.textContent='上传中…';
        try{
          const up=f.uploadUrl||('/api/club/'+((typeof CLUB!=='undefined'&&CLUB)?CLUB:'')+'/biz-section/image');
          const r=await api(up,{method:'POST',body:fd})||{};
          text.value=String(r.url||r.preview||'');
          toast('图片已上传');
        }catch(err){toast((err&&err.message)||'图片上传失败')}
        upBtn.disabled=false;upBtn.textContent='本地上传';upFile.value='';
      };
    }
    const bodyEl=ov.querySelector('.ux-dialog-body')||ov.querySelector('.ux-dialog');
    ov.querySelector('[data-cancel]').onclick=()=>{ov.uxClose();fin(null)};
    ov.querySelector('[data-submit]').onclick=()=>{
      let ok=true;const vals={};
      for(const f of fields){
        const el=ov.querySelector('#uxf_'+f.name);if(!el){vals[f.name]=undefined;continue}
        let v=el.value;
        if(f.type==='number'){v=el.value===''?undefined:Number(el.value);
          if(f.required&&(v===undefined||isNaN(v))){el.classList.add('ux-invalid');ok=false;continue}
          if(v!==undefined&&!isNaN(v)&&f.min!==undefined&&v<f.min){el.classList.add('ux-invalid');ok=false;continue}}
        if(f.required&&(v===undefined||v==='')){el.classList.add('ux-invalid');ok=false}else el.classList.remove('ux-invalid');
        vals[f.name]=v;
      }
      if(!ok){let e=bodyEl.querySelector('.ux-inline-error');if(!e){e=document.createElement('div');e.className='ux-inline-error';e.textContent='请填写带 * 的必填项';bodyEl.insertBefore(e,bodyEl.firstChild)}return}
      if(validate&&!validate(vals,ov))return;
      _holdDialogUntilIdle(ov,ov.querySelector('[data-submit]'),()=>ov.uxClose());fin(vals);
    };
  });
}

/* ===== 领队头像（俱乐部端后台 + 领队执行端共用，四端都加载本文件）=====
   领队在排班、名册、执行页要认人。没有头像时用姓名首字生成占位圆，
   配色由姓名哈希稳定得出 —— 同一个人在任何页面都是同一个颜色，
   不会出现上一页蓝的下一页绿的情况。 */
const LEADER_AV_PALETTE=['#2f6b48','#3c5d78','#7a5a2e','#6d3a52','#2f5f5a','#5a4a7a'];
function leaderAvatarColor(name){
  const s=String(name||'');let n=0;
  for(let i=0;i<s.length;i++)n=(n*31+s.charCodeAt(i))>>>0;
  return LEADER_AV_PALETTE[n%LEADER_AV_PALETTE.length];
}
function leaderAvatar(name,url,size){
  const nm=String(name||'').trim();
  const cls=['leader-av',size?`leader-av--${size}`:''].filter(Boolean).join(' ');
  // 刻意不加 loading="lazy"：这是几十像素的小图，懒加载省不下什么，
  // 却会让头像在部分滚动位置一直空白 —— 「图不显示」比多请求一张图贵得多。
  if(url)return `<span class="${cls}"><img src="${esc(url)}" alt="${esc(nm)}"></span>`;
  if(!nm)return `<span class="${cls}" style="background:#9db5a6"></span>`;
  return `<span class="${cls}" style="background:${leaderAvatarColor(nm)}" title="${esc(nm)}" aria-hidden="true">${esc(nm.slice(0,1))}</span>`;
}

/* ===== 营地分区图标库（#826：后台让营地老板自己挑，俱乐部端与 C 端共用一套 SVG）=====
   以前 C 端那排分区小图标是前端写死的，老板改不了。现在后台能改名、换图标、
   用 emoji，两端必须画得一模一样 —— 所以 SVG 放共享层，不各写一份。 */
(function(){
  const wrap=d=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d+'</svg>';
  const P={
    all:'<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V21h13V9.5"/><path d="M9.5 21v-6h5v6"/>',
    tent:'<path d="M12 4 3 20h18z"/><path d="M12 9 7.5 20h9z"/>',
    rv:'<path d="M2 16V9h12l4 4h3v3"/><circle cx="7" cy="17.5" r="2"/><circle cx="17" cy="17.5" r="2"/><path d="M9 17.5h6"/>',
    cabin:'<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    day:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    rental:'<path d="M4 8h16l-1.2 12H5.2z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
    store:'<path d="M3 9h18l-1 11H4z"/><path d="M3 9l2-5h14l2 5"/><path d="M9 20v-7h6v7"/>',
    service:'<path d="M4 12a8 8 0 0 1 16 0v5a2 2 0 0 1-2 2h-2v-7h4"/><path d="M4 12v5a2 2 0 0 0 2 2h2v-7H4"/>',
    tree:'<path d="M12 3 6 11h3l-4 6h14l-4-6h3z"/><path d="M12 17v4"/>',
    water:'<path d="M12 3s6 6.5 6 10a6 6 0 0 1-12 0c0-3.5 6-10 6-10z"/>',
    fire:'<path d="M12 3c3 4 5 5.5 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 .5 1.5 1.5 2 2 2 .8 0 1-1 1-2 0-1.5-.5-3 0-5z"/>',
    wifi:'<path d="M2 8.5a16 16 0 0 1 20 0"/><path d="M5 12a11 11 0 0 1 14 0"/><path d="M8.5 15.5a6 6 0 0 1 7 0"/><circle cx="12" cy="19" r="1.2"/>',
    parking:'<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M9 17V7h4a3 3 0 0 1 0 6H9"/>',
    coffee:'<path d="M4 8h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 9h2a2.5 2.5 0 0 1 0 5h-2"/><path d="M4 21h13"/>',
    toilet:'<circle cx="7" cy="5" r="2"/><circle cx="17" cy="5" r="2"/><path d="M5 21v-6H3l2-6h4l2 6H9v6"/><path d="M15 21v-6h4v6"/>',
    shop:'<path d="M4 8h16l-1 12H5z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
    mountain:'<path d="M3 19 10 7l4 6 2-3 5 9z"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon:'<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>',
    bed:'<path d="M3 18V7"/><path d="M3 12h18v6"/><path d="M7 12V9h10v3"/><circle cx="7" cy="8" r="1.6"/>',
    star:'<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    map:'<path d="M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 6.5z"/><path d="M9 4v13M15 6.5v13"/>'
  };
  const LIB={};
  Object.keys(P).forEach(k=>{LIB[k]=wrap(P[k]);});
  window.CAMP_ICON_LIB=LIB;
  window.CAMP_ICON_KEYS=Object.keys(P);
  /* 取图标：优先 emoji（老板自选），其次内置 SVG；都没有就退回「全部」图标。 */
  window.campZoneIcon=function(icon,emoji){
    if(emoji){const t=String(emoji).trim();if(t)return '<span class="zoneico zoneico--emoji">'+esc(t)+'</span>';}
    const k=String(icon||'').trim();
    const svg=(window.CAMP_ICON_LIB||{})[k];
    return '<span class="zoneico">'+(svg||window.CAMP_ICON_LIB.all)+'</span>';
  };
})();

/* ======================= 2026-12-10 积分商城表单改版（参考截图） =======================
 * 两商城（俱乐部活动积分 / 总平台装备积分）共用的上架/编辑表单 + 富文本详情编辑器 +
 * 图片上传（1:1 裁剪，复用 camp-image-crop.js 的取景交互）+ 富文本白名单净化。
 * mallItemForm({kind:'club'|'gear', item|null, coupons, uploadUrl, title})
 *   → resolve(值对象) / resolve(null)=取消
 * mallSanitizeHtml(html) → 白名单净化（C 端渲染前同样调用）
 * ---------------------------------------------------------------------------------- */
window.mallSanitizeHtml=function(raw){
  try{
    var ALLOW={'P':1,'BR':1,'B':1,'STRONG':1,'I':1,'EM':1,'U':1,'S':1,'UL':1,'OL':1,'LI':1,
      'H1':1,'H2':1,'H3':1,'H4':1,'SPAN':1,'DIV':1,'IMG':1,'A':1,'BLOCKQUOTE':1,'TABLE':1,'TR':1,'TD':1,'TH':1};
    var doc=new DOMParser().parseFromString(String(raw||''),'text/html');
    (function walk(node){
      var kids=[].slice.call(node.childNodes);
      for(var i=0;i<kids.length;i++){
        var n=kids[i];
        if(n.nodeType===1){
          if(!ALLOW[n.tagName]){var frag=document.createDocumentFragment();while(n.firstChild)frag.appendChild(n.firstChild);n.parentNode.replaceChild(frag,n);continue}
          [].slice.call(n.attributes).forEach(function(a){
            var name=a.name.toLowerCase();
            if(name==='href'&&n.tagName==='A'&&/^https?:|^#|\//.test(a.value)){n.setAttribute('target','_blank');return}
            if(name==='src'&&n.tagName==='IMG'&&/^(https?:\/\/|\/)/.test(a.value))return;
            if(name==='alt'&&n.tagName==='IMG')return;
            n.removeAttribute(a.name);
          });
          walk(n);
        }else if(n.nodeType===8){n.parentNode.removeChild(n)}
      }
    })(doc.body);
    return doc.body.innerHTML;
  }catch(e){return ''}
};
window.mallItemForm=function mallItemForm(opt){
  opt=opt||{};
  var kind=opt.kind||'club', item=opt.item||null, isEdit=!!item;
  var uploadUrl=opt.uploadUrl||('/api/club/'+((typeof CLUB!=='undefined'&&CLUB)?CLUB:'')+'/biz-section/image');
  var types=kind==='gear'
    ?[{v:'goods',t:'实物'},{v:'service',t:'服务'}]
    :[{v:'coupon',t:'优惠券'},{v:'activity',t:'活动'},{v:'service',t:'服务'},{v:'goods',t:'实物'}];
  var curType=item?(item.item_type||'goods'):'goods';
  var ptsKey=kind==='gear'?'gearPointsCost':'pointsCost';
  var ptsVal=item?Number(item[kind==='gear'?'gear_points_cost':'points_cost']||0):1000;
  function radioRow(name,opts,cur){
    return '<div class="mif-radios" data-name="'+name+'">'+opts.map(function(o){
      return '<label class="mif-radio'+(o.v===cur?' on':'')+'"><input type="radio" name="'+name+'" value="'+o.v+'"'+(o.v===cur?' checked':'')+'><i></i>'+o.t+'</label>';
    }).join('')+'</div>';
  }
  function suffixInput(id,name,type,val,suffix,ph,extra){
    return '<div class="mif-suffix"><input id="'+id+'" name="'+name+'" type="'+type+'" value="'+(val==null?'':esc(String(val)))+'" placeholder="'+esc(ph||'')+'"'+(extra||'')+'><span>'+esc(suffix)+'</span></div>';
  }
  var pickupSelf=item?(item.pickup_self==null?1:item.pickup_self):1;
  var pickupMail=item?(item.pickup_mail==null?1:item.pickup_mail):1;
  var limitOn=isEdit&&item.per_user_limit?1:0;
  var body=''
  +'<div class="mif">'
  /* 商品类型 */
  +'<div class="mif-row"><div class="mif-k">商品类型</div><div class="mif-v">'+radioRow('mifType',types.map(function(o){return{v:o.v,t:o.t}}),curType)+'</div></div>'
  +(kind==='club'?'<div class="mif-row" data-show="mifType=coupon"><div class="mif-k">关联优惠券</div><div class="mif-v"><select id="mifRefId" name="refId">'
    +(opt.coupons&&opt.coupons.length?opt.coupons.map(function(b){return '<option value="'+b.id+'"'+(isEdit&&item.ref_id==b.id?' selected':'')+'>'+esc(b.title)+'</option>'}).join(''):'<option value="">（无可用活动券，先去「优惠券」创建）</option>')
    +'</select></div></div>':'')
  /* 名称/描述 */
  +'<div class="mif-row"><div class="mif-k">商品名称</div><div class="mif-v"><input id="mifTitle" name="title" type="text" value="'+(isEdit?esc(item.title||''):'')+'" placeholder="请输入商品名称"></div></div>'
  +'<div class="mif-row mif-row--top"><div class="mif-k">商品描述</div><div class="mif-v"><textarea id="mifDesc" name="description" rows="3" placeholder="描述内容">'+(isEdit?esc(item.description||''):'')+'</textarea></div></div>'
  /* 图片 */
  +'<div class="mif-row"><div class="mif-k">商品图片</div><div class="mif-v"><div class="mif-upw" id="mifUpw">'
    +(isEdit&&item.image_url?'<img class="mif-upw__img" src="'+esc(item.image_url)+'" onerror="this.remove()">':'')
    +'<div class="mif-upw__box" id="mifUpBox"><span>+</span><em>上传图片</em></div>'
    +'<input id="mifImageUrl" name="imageUrl" type="hidden" value="'+(isEdit?esc(item.image_url||''):'')+'">'
    +'<input type="file" accept="image/*" style="display:none" id="mifUpFile"></div>'
    +'<div class="mif-help">正方形最佳；上传后可裁剪 1:1。三端兑换卡与详情页直接显示。</div></div></div>'
  /* 积分/额外价格/排序/数量 */
  +'<div class="mif-row"><div class="mif-k">所需积分</div><div class="mif-v">'+suffixInput('mifPts',ptsKey,'number',ptsVal,'积分','','min="1" step="1"')+'</div></div>'
  +'<div class="mif-row"><div class="mif-k">额外价格</div><div class="mif-v">'+suffixInput('mifExtra','extraPrice','number',isEdit?item.extra_price||'':'','元','0','min="0" step="0.01"')+'</div></div>'
  +'<div class="mif-row"><div class="mif-k">排序</div><div class="mif-v"><input id="mifSort" name="sort" type="number" value="'+(isEdit?Number(item.sort||0):0)+'" step="1" min="0"></div></div>'
  +'<div class="mif-row"><div class="mif-k">总数量</div><div class="mif-v">'+suffixInput('mifStock','stock','number',isEdit?(item.stock==null?'':item.stock):'20','数量','留空 = 不限','min="0" step="1"')+'</div></div>'
  /* 每人限购 */
  +'<div class="mif-row"><div class="mif-k">每人限购</div><div class="mif-v mif-v--line">'
    +'<label class="mif-switch" id="mifLimitSw"><input type="checkbox" id="mifLimitOn"'+(limitOn?' checked':'')+'><i></i></label>'
    +'<span id="mifLimitWrap" style="display:'+(limitOn?'inline-flex':'none')+';align-items:center;gap:8px">'+suffixInput('mifLimit','perUserLimit','number',limitOn?item.per_user_limit:2,'件','','min="1" step="1" style="width:110px"')+'</span></div></div>'
  /* 领取方式 */
  +'<div class="mif-row" data-show="mifType=goods"><div class="mif-k">领取方式</div><div class="mif-v mif-v--line">'
    +'<label class="mif-check"><input type="checkbox" id="mifPickupSelf"'+(pickupSelf?' checked':'')+'><i></i>上门自取</label>'
    +'<label class="mif-check"><input type="checkbox" id="mifPickupMail"'+(pickupMail?' checked':'')+'><i></i>邮寄</label></div></div>'
  /* 富文本详情 */
  +'<div class="mif-row mif-row--top"><div class="mif-k">商品详情</div><div class="mif-v">'
    +'<div class="mif-rt"><div class="mif-rt__bar">'
    +'<button type="button" data-cmd="bold"><b>B</b></button><button type="button" data-cmd="italic"><i>I</i></button>'
    +'<button type="button" data-cmd="underline"><u>U</u></button><button type="button" data-cmd="strikeThrough"><s>S</s></button>'
    +'<button type="button" data-cmd="removeFormat" title="清除格式">⌫</button>'
    +'<button type="button" data-rtimg title="插入图片">🖼</button>'
    +'<input type="file" accept="image/*" style="display:none" id="mifRtFile"></div>'
    +'<div class="mif-rt__area" id="mifDetail" contenteditable="true">'+(isEdit&&item.detail_html?item.detail_html:esc(isEdit?'':'详情图文介绍，支持加粗、插图等'))+'</div></div></div></div>'
  +(isEdit?'<div class="mif-row"><div class="mif-k">状态</div><div class="mif-v"><select id="mifStatus" name="status"><option value="active"'+(item.status==='active'?' selected':'')+'>上架中</option><option value="inactive"'+(item.status!=='active'?' selected':'')+'>已下架</option></select></div></div>':'')
  +'</div>';
  return new Promise(function(resolve){
    var done=false;function fin(v){if(done)return;done=true;resolve(v)}
    var ov=uxDialog({title:opt.title||(isEdit?'编辑积分商品':'上架积分商品'),body:body,wide:true,
      onClose:function(){fin(null)},
      foot:'<button class="btn ghost" type="button" data-cancel>取消</button><button class="btn" type="button" data-submit>'+(isEdit?'保存':'上架')+'</button>'});
    var q=function(s){return ov.querySelector(s)};
    /* 类型切换：显示/隐藏关联券与领取方式行 */
    function syncType(){
      var t=(ov.querySelector('input[name=mifType]:checked')||{}).value||'goods';
      ov.querySelectorAll('.mif-radio').forEach(function(l){l.classList.toggle('on',l.querySelector('input').value===t)});
      ov.querySelectorAll('[data-show]').forEach(function(row){
        var kv=row.getAttribute('data-show').split('=');
        row.style.display=(kv[0]==='mifType'&&kv[1]===t)?'':'none';
      });
    }
    ov.querySelectorAll('input[name=mifType]').forEach(function(r){r.onchange=syncType});
    syncType();
    /* 限购开关 */
    q('#mifLimitOn').onchange=function(){q('#mifLimitWrap').style.display=this.checked?'inline-flex':'none'};
    /* 图片上传 + 1:1 裁剪 */
    var upBox=q('#mifUpBox'),upFile=q('#mifUpFile'),imgUrl=q('#mifImageUrl');
    function paintUp(){upBox.innerHTML='<span>+</span><em>上传图片</em>';}
    function setUp(url){
      imgUrl.value=url||'';
      upBox.innerHTML=url?'<img class="mif-upw__img" src="'+esc(url)+'">':'';
      if(!url)paintUp();
      var rm=document.createElement('button');rm.type='button';rm.className='mif-upw__rm';rm.textContent='移除';
      rm.onclick=function(e){e.stopPropagation();setUp('')};
      if(url)upBox.parentNode.appendChild(rm);else{var old=upBox.parentNode.querySelector('.mif-upw__rm');if(old)old.remove()}
    }
    if(isEdit&&item.image_url)setUp(item.image_url);
    upBox.onclick=function(){upFile.click()};
    function cropAndUpload(dataUrl,setter){
      var finish=function(blob){
        var fd=new FormData();fd.append('file',blob,'mall.jpg');
        setter('上传中…');
        api(uploadUrl,{method:'POST',body:fd}).then(function(r){setter(String(r.url||r.preview||''));toast('图片已上传')})
          .catch(function(e){toast((e&&e.message)||'图片上传失败');setter(imgUrl.value)});
      };
      if(window.campCropOpen){
        window.campCropOpen({src:dataUrl,ratio:'1:1'}).then(function(res){
          var im=new Image();
          im.onload=function(){
            var cv=document.createElement('canvas');
            if(res&&res.crop){
              var x=res.crop[0]*im.naturalWidth,y=res.crop[1]*im.naturalHeight,w=res.crop[2]*im.naturalWidth,h=res.crop[3]*im.naturalHeight;
              var side=Math.min(w,h);
              cv.width=Math.round(side);cv.height=Math.round(side);
              cv.getContext('2d').drawImage(im,x+(w-side)/2,y+(h-side)/2,side,side,0,0,side,side);
            }else{var s=Math.min(im.naturalWidth,im.naturalHeight);cv.width=s;cv.height=s;
              cv.getContext('2d').drawImage(im,(im.naturalWidth-s)/2,(im.naturalHeight-s)/2,s,s,0,0,s,s)}
            cv.toBlob(function(b){finish(b)},'image/jpeg',.88);
          };
          im.src=dataUrl;
        });
      }else{
        var im2=new Image();
        im2.onload=function(){var s=Math.min(im2.naturalWidth,im2.naturalHeight);var cv=document.createElement('canvas');cv.width=s;cv.height=s;
          cv.getContext('2d').drawImage(im2,(im2.naturalWidth-s)/2,(im2.naturalHeight-s)/2,s,s,0,0,s,s);
          cv.toBlob(function(b){finish(b)},'image/jpeg',.88)};
        im2.src=dataUrl;
      }
    }
    upFile.onchange=function(){
      var f=upFile.files&&upFile.files[0];if(!f)return;
      var rd=new FileReader();
      rd.onload=function(){cropAndUpload(rd.result,function(v){if(v==='上传中…')return;setUp(v)});upFile.value=''};
      rd.readAsDataURL(f);
    };
    /* 富文本 */
    var rt=q('#mifDetail');
    ov.querySelectorAll('[data-cmd]').forEach(function(b){b.onclick=function(e){e.preventDefault();document.execCommand(b.getAttribute('data-cmd'),false,null);rt.focus()}});
    var rtFile=q('#mifRtFile');
    q('[data-rtimg]').onclick=function(){rtFile.click()};
    rtFile.onchange=function(){
      var f=rtFile.files&&rtFile.files[0];if(!f)return;
      var fd=new FormData();fd.append('file',f);
      toast('图片上传中…');
      api(uploadUrl,{method:'POST',body:fd}).then(function(r){
        var url=String(r.url||r.preview||'');if(!url)return;
        document.execCommand('insertImage',false,url);rt.focus();
      }).catch(function(e){toast((e&&e.message)||'图片上传失败')});
      rtFile.value='';
    };
    /* 提交 */
    q('[data-cancel]').onclick=function(){ov.uxClose();fin(null)};
    q('[data-submit]').onclick=function(){
      var vals={};
      vals.itemType=(ov.querySelector('input[name=mifType]:checked')||{}).value||'goods';
      vals.title=(q('#mifTitle').value||'').trim();
      if(!vals.title){toast('请填写商品名称');q('#mifTitle').classList.add('ux-invalid');return}
      vals.description=q('#mifDesc').value.trim()||null;
      vals.imageUrl=imgUrl.value.trim()||null;
      vals[ptsKey]=Number(q('#mifPts').value||0);
      if(!(vals[ptsKey]>0)){toast('所需积分必须大于 0');return}
      vals.extraPrice=Math.max(0,Number(q('#mifExtra').value||0));
      vals.sort=Number(q('#mifSort').value||0);
      var stock=q('#mifStock').value;
      vals.stock=stock===''?null:Number(stock);
      if(q('#mifLimitOn').checked){var lv=Number(q('#mifLimit').value||0);vals.perUserLimit=lv>0?lv:null}
      else vals.perUserLimit=null;
      if(vals.itemType==='goods'){
        vals.pickupSelf=q('#mifPickupSelf').checked?1:0;
        vals.pickupMail=q('#mifPickupMail').checked?1:0;
        if(!vals.pickupSelf&&!vals.pickupMail){toast('请至少勾选一种领取方式');return}
      }else{vals.pickupSelf=1;vals.pickupMail=1}
      vals.detailHtml=window.mallSanitizeHtml(rt.innerHTML)||null;
      if(kind==='club'&&vals.itemType==='coupon'){vals.refId=Number(q('#mifRefId').value||0);if(!vals.refId){toast('优惠券兑换必须关联一张活动券');return}}
      else if(kind==='club')vals.refId=null;
      if(isEdit)vals.status=q('#mifStatus').value;
      fin(vals);ov.uxClose();
    };
  });
};
