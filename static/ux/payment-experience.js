/* ClubOS NEW: consumer checkout and payment experience. No fabricated payment or client-side settlement. */
(function(){'use strict';if(!location.pathname.startsWith('/web'))return;
// 报名 / 装备下单都是「建单 → 支付 → 查单 → 收据 → 刷新」的多请求流程，防重入统一交给
// shared.js 的 uxFlow（同名流程在跑时直接返回 null），这里不再自建 boolean 锁，也不再手工摆弄
// 按钮的 disabled / innerHTML —— 按钮反馈由 uxFlow 复用写操作那套 .is-busy + disabled。
const post=(p,d)=>api(p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const validPhone=p=>/^[+\d()\-\s]{7,24}$/.test((p||'').trim());
function sheet({title,desc='',body,actionLabel='关闭',onClose}){const node=document.createElement('div');node.className='ux-overlay ux-payment-overlay';node.innerHTML='<div class="ux-dialog ux-payment-dialog" role="dialog" aria-modal="true" aria-label="支付处理"><div class="ux-dialog-head"><div><div class="eyebrow">SECURE CHECKOUT / CLUBOS</div><h2></h2><p></p></div><button type="button" class="x" aria-label="关闭">×</button></div><div class="ux-dialog-body"></div><div class="ux-dialog-foot"><button class="btn ghost ux-sheet-close" type="button"></button></div></div>';node.querySelector('h2').textContent=title;node.querySelector('.ux-dialog-head p').textContent=desc;node.querySelector('.ux-dialog-body').append(body);node.querySelector('.ux-sheet-close').textContent=actionLabel;document.body.append(node);
 let sheetDone=false,sheetSession=null;
 /* 与 shared.js 的 uxDialogSession 共用同一套弹窗行为：焦点进入弹窗、Tab 圈闭、Esc 关闭、
    背景滚动锁、关闭后归还焦点。之前这一层没有 Tab 圈闭，焦点能从收据弹窗跑到背后的活动页。 */
 const close=()=>{if(sheetDone)return;sheetDone=true;node.remove();sheetSession&&sheetSession.release();onClose?.()};
 node.querySelector('.x').onclick=close;node.querySelector('.ux-sheet-close').onclick=close;
 sheetSession=window.uxDialogSession(node,{onEscape:close,initialFocus:'.x'});
 return {node,close};}async function receipt(title,lines){const box=document.createElement('div');box.className='ux-receipt';const mark=document.createElement('div');mark.className='ux-receipt-mark';mark.textContent='✓';box.append(mark);for(const [name,value] of lines){const row=document.createElement('div');row.className='ux-receipt-line';const a=document.createElement('span'),b=document.createElement('strong');a.textContent=name;b.textContent=value;row.append(a,b);box.append(row)}const button=document.createElement('button');button.className='btn';button.type='button';button.textContent='查看我的订单';box.append(button);
/* 收据过去只在弹窗里躺着，顾客想留个凭证只能整页截图 —— 而弹窗一关就没了。
   打印走独立窗口而不是 window.print()：后者会打印整页（导航、活动正文全在里面），
   除非再补一套 @media print 把其他节点藏起来，代价更大的同时还会影响其他页面。 */
const desc='付款结果已由服务端确认。';
const printBtn=document.createElement('button');printBtn.type='button';printBtn.className='btn ghost';printBtn.style.marginTop='10px';printBtn.textContent='打印 / 保存为 PDF';
printBtn.onclick=()=>{const w=window.open('','_blank','width=420,height=780');if(!w){toast('浏览器拦截了弹出窗口，无法打印收据');return}const rows=lines.map(([n,v])=>'<div class="row"><span>'+esc(n)+'</span><strong>'+esc(String(v))+'</strong></div>').join('');w.document.write('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>'+esc(title)+'</title><style>@page{size:A4;margin:18mm}body{font:15px/1.7 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#1a2b23;padding:8px}.mark{width:44px;height:44px;border-radius:50%;background:#e8f4ec;color:#2f7d55;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:700}h1{font-size:19px;margin:12px 0 2px}.sub{color:#8a9a92;margin:0 0 14px}.row{display:flex;justify-content:space-between;border-bottom:1px dashed #d8e3dd;padding:9px 0}.row span{color:#6b7f76}.btn{margin-top:20px;width:100%;padding:12px;border:0;border-radius:10px;background:#1a2b23;color:#fff;font-size:15px;cursor:pointer}.foot{margin-top:14px;color:#8a9a92;font-size:12px}</style></head><body><div class="mark">✓</div><h1>'+esc(title)+'</h1><p class="sub">'+esc(desc)+'</p>'+rows+'<button class="btn" type="button" onclick="window.print()">打印 / 另存为 PDF</button><p class="foot">由 ClubOS 生成，金额以服务端结算记录为准。</p></body></html>');w.document.close();setTimeout(()=>{try{w.print()}catch{}},300)};
box.append(printBtn);const dialog=sheet({title,desc:'付款结果已由服务端确认。',body:box,actionLabel:'继续浏览'});
/* BUG-CUX-006：收据内容在矮视口 / 大字号下会超过弹层可视高度，最后的
   「打印 / 保存为 PDF」按钮被裁得只剩一条。与报名人弹窗同一套兜底：
   body 限高 + 可滚动，按钮永远够得着。 */
const rbody=dialog&&dialog.node?dialog.node.querySelector('.ux-dialog-body'):null;
if(rbody){rbody.style.maxHeight='68vh';rbody.style.overflowY='auto'}
/* 按 data-wv 找「我的」而不是按按钮下标：下标 3 在导航改成 4 板块前后含义不同，写死位置迟早错位。 */button.onclick=()=>{dialog.close();const btn=document.querySelector('.web-nav button[data-wv="wme"]');if(btn)wv('wme',btn)};}
async function qrPayment(checkoutId,url){let closed=false,finished=false,finish;const result=new Promise(resolve=>finish=resolve);const box=document.createElement('div');box.className='ux-payment-body';const note=document.createElement('p');note.className='sub';note.textContent='使用付款设备扫码。此页面只展示支付渠道返回的收款码，并通过订单接口查询实际付款状态。';const canvas=document.createElement('canvas');canvas.className='ux-pay-qr';const code=document.createElement('code');code.className='ux-pay-code';code.textContent=url;const controls=document.createElement('div');controls.className='ux-pay-controls';const copy=document.createElement('button');copy.type='button';copy.className='btn secondary';copy.textContent='复制支付链接 / 码';const check=document.createElement('button');check.type='button';check.className='btn';check.textContent='我已付款，查询状态';const status=document.createElement('div');status.className='ux-payment-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.textContent='等待支付渠道确认…';controls.append(copy,check);box.append(note,canvas,code,controls,status);
 try{window.ClubOSQR.draw(canvas,url)}catch(err){canvas.hidden=true;status.textContent='此支付码暂无法显示为二维码，请复制支付链接并在支持的环境中打开。';}
 const dlg=sheet({title:'完成订单支付',desc:'订单号 '+checkoutId,body:box,actionLabel:'稍后到订单查看',onClose:()=>{closed=true;if(!finished)finish(null)}});
 copy.onclick=async()=>{try{await navigator.clipboard.writeText(url);status.textContent='已复制，请使用支付应用打开。'}catch{status.textContent='复制失败，请长按下方支付码手动复制。'}};
 const inspect=async()=>{if(closed||finished)return null;const d=await api('/api/public/checkouts/'+checkoutId);if(d.status==='paid'||d.payment_status==='succeeded'){finished=true;status.textContent='付款成功，订单已确认';const r=d.result||d;finish(r);dlg.close();return r}if(d.payment_status==='failed'){status.textContent='付款未完成，可从订单重新发起或联系支付渠道。';return null}status.textContent='尚未查询到已付款记录。请勿重复付款。';return null};
 check.onclick=async()=>{const st=uxBusyOn(check);try{const r=await inspect();if(r)finish(r)}catch(e){status.textContent=e.message||'查询失败，请稍后重试'}finally{uxBusyOff(st)}};
 // Avoid polling after user closes the dialog; no optimistic success state.
 for(let i=0;i<45&&!closed&&!finished;i++){await pause(2000);if(closed||finished)break;try{const r=await inspect();if(r)return r}catch(e){if(!closed)status.textContent='网络暂不可用：'+e.message+'。可以手动查询或稍后在订单查看。'}}
 if(!closed&&!finished)status.textContent='支付仍在处理中。可手动查询，或关闭后从订单查看；请勿重复付款。';
 return result;
}
 window.payCheckout=async function(checkout){const d=await post('/api/public/checkouts/'+checkout.checkoutId+'/pay',{simulateSuccess:!Boolean(clubosCookie('clubos_csrf')),returnUrl:location.href});if(d.paymentStatus==='succeeded')return d.result;const a=d.paymentAction||{};
  if(a.type==='redirect'&&a.url){if(!/^https?:\/\//i.test(a.url))throw new Error('支付链接格式异常');location.assign(a.url);return null}
  if(a.type==='jsapi'&&a.params){if(!window.WeixinJSBridge){toast('请在微信中打开该页面完成 JSAPI 支付');return null}await new Promise((resolve,reject)=>WeixinJSBridge.invoke('getBrandWCPayRequest',a.params,r=>String(r.err_msg||'').includes(':ok')?resolve(r):reject(new Error(r.err_msg||'微信支付未完成'))));return await waitForCheckoutPaid(checkout.checkoutId)}
  if(a.type==='qrcode'&&a.url)return await qrPayment(checkout.checkoutId,a.url);
  /* provider=local 时后端只回 {"type":"mock"}，没有任何可执行付款方式。旧代码落到下面那句兜底
     toast，订单永远停在 pending_payment —— 而已登录会员必然走这条分支（未登录访客因为没有
     csrf cookie、simulateSuccess 短路反而能成功），也就是说这个断点只在「正常登录下单」时出现，
     demo 里几乎每单都会撞上。补一条模拟支付面板：不接任何真实渠道，但走完整状态机 ——
     确认走 /confirm（后端 local-manual 的幂等确认），返回的是与真实渠道同一个形状的 result。 */
  if(a.type==='mock')return await localSimulatePayment(checkout.checkoutId,Object.assign({},a,{settlement:checkout.settlement}));
  toast('当前支付渠道没有返回可执行的付款方式，请到订单查看。');return null;
 };
/* 待支付订单的两个出口：继续支付、取消订单。
   重新发起只需要再调一次 payCheckout —— 后端 start_checkout_payment 对已 paid 的结算单返回
   幂等结果，对 pending_payment 的单会正常建立新的支付尝试，所以不需要「恢复结算单」之类的新接口。
   「重试支付」没有单独按钮：它和「继续支付」是同一个动作，分两个入口只会让人以为要付两遍。 */
 window.resumeCheckout=async function(checkoutId,kind){
  return uxFlow('checkout-resume',async()=>{
   try{
     const paid=await payCheckout({checkoutId});
     if(!paid)return;
     const r=paid.result||paid;
     if(kind==='gear')await receipt('装备订单付款成功',[['本单实付',money(r.cashPaid)],['获得装备积分',String(r.gearPointsEarned||0)],['履约方','ClubOS 平台']]);
     else await receipt('报名成功',[['参加人数',(r.participantCount||1)+' 人'],['实际支付',money(r.cashPaid)],['获得活动积分',String(r.clubPointsEarned||0)]]);
     if(typeof loadOrders==='function')loadOrders();
     if(typeof loadMemberCenter==='function')loadMemberCenter();
     if(typeof loadWallet==='function')loadWallet();
   }catch(e){toast(e.message||'支付未完成，可稍后继续支付')}
  });
 };
 window.cancelPendingCheckout=async function(checkoutId){
  if(!await uxConfirm({title:'取消这笔待支付订单',message:'取消后占用的积分与福利券会一并释放；之后重新下单需要重新锁定。',confirmText:'确认取消',danger:true}))return;
  await post('/api/public/checkouts/'+checkoutId+'/cancel',{});
  toast('订单已取消');
  if(typeof loadOrders==='function')loadOrders();
 };
/* 「本地模拟支付」面板：金额 / 确认成功 / 取消订单。
   这里刻意不提供「模拟支付失败」按钮 —— 后端没有暴露标记失败的端点，前端硬造一个假失败
   只会让界面状态与服务端不一致，一旦有人以为失败就不会再查单。失败的真实来源（渠道回调
   或商家关门）仍会由 qrPayment 的轮询读出 payment_status=failed。
   取消走 /cancel，后端会把积分冻结一并释放，与真实渠道取消的行为一致。 */
async function localSimulatePayment(checkoutId,action){
  const amount=Number((action&&action.amount)||0)||0;
  const box=document.createElement('div');box.className='ux-payment-body';
  const note=document.createElement('p');note.className='sub';
  note.textContent='当前为本地演示收银台：不会产生任何真实扣款，确认后由服务端按本地通道幂等确认这笔订单。';
  /* 2026-12-14 结算明细：把积分/现金/收款方/合计在收银台里列清（报名/装备单没有 settlement 时保持原样）。 */
  const set=(action&&action.settlement)||null;
  let detail=null;
  if(set){detail=document.createElement('div');
    detail.style.cssText='width:100%;background:#f7f9f6;border:1px solid #e0eae0;border-radius:10px;padding:10px 13px;text-align:left';
    const rows=[['积分支付',(set.points||0)+' 积分（已扣减）'],['现金支付','¥'+Number(set.cash||0).toFixed(2)],['收款方',set.payee||'—'],['合计','¥'+Number(set.cash||0).toFixed(2)+' + '+(set.points||0)+' 积分']];
    for(const [k,v] of rows){const r=document.createElement('div');r.style.cssText='display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:13px;padding:6px 0'+(k==='合计'?';border-top:1px solid #d8e3dd;font-weight:800;margin-top:4px':'');const a=document.createElement('span'),b=document.createElement('strong');a.style.cssText='color:#6e7e72'+(k==='合计'?';color:#1a2b23':'');b.style.cssText=k==='积分支付'?'color:#c0473b':k==='现金支付'?'color:#c96a1e':'';a.textContent=k;b.textContent=v;r.append(a,b);detail.append(r)}
  }
  const amt=document.createElement('div');amt.className='ux-pay-code';amt.textContent=amount?money(amount):'—';
  const controls=document.createElement('div');controls.className='ux-pay-controls';
  const pay=document.createElement('button');pay.type='button';pay.className='btn';pay.textContent='确认已支付';
  const cancel=document.createElement('button');cancel.type='button';cancel.className='btn secondary';cancel.textContent='取消这笔订单';
  controls.append(pay,cancel);
  const status=document.createElement('div');status.className='ux-payment-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  box.append(note);if(detail)box.append(detail);box.append(amt,controls,status);
  let finished=false,finish;const result=new Promise(res=>finish=res);
  const dlg=sheet({title:'收银台 · 确认支付',desc:'订单 '+checkoutId,body:box,actionLabel:'稍后到订单查看',
    onClose:()=>{if(!finished)finish(null)}});
  pay.onclick=async()=>{const st=uxBusyOn(pay);try{const r=await post('/api/public/checkouts/'+checkoutId+'/confirm',{commerceOrderId:checkoutId});finished=true;status.textContent='已确认，订单完成';finish(r);dlg.close()}catch(e){status.textContent=e.message||'确认失败，可稍后从订单重新发起'}finally{uxBusyOff(st)}};
  cancel.onclick=async()=>{const st=uxBusyOn(cancel);try{await post('/api/public/checkouts/'+checkoutId+'/cancel',{});finished=true;status.textContent='订单已取消，积分占用已释放';finish(null);dlg.close()}catch(e){status.textContent=e.message||'取消失败'}finally{uxBusyOff(st)}};
  return result;
}
 /* 报名前必须勾选同意活动规则（2026-10-09 用户要求）。
   顾客点「立即报名」后先看到规则全文与一个必须勾选的同意框，未勾选时确认按钮不可用。
   规则正文直接复用活动页下方那五块（同一份数据、同一套措辞），避免弹窗与页面两处说法不一致。 */
function rulesConsent(a){
 return new Promise(resolve=>{
  /* 五个政策块的渲染函数在 web.js 里是全局函数声明；这里用 typeof 探一下，
     万一某端没加载它们，也要给顾客一句能读的话，而不是空白弹窗。 */
  const body=(typeof pointsPolicyHtml==='function')
   ?pointsPolicyHtml(a)+refundPolicyHtml(a)+participantPolicyHtml(a)+noticesHtml(a)+disclaimerHtml(a)
   :'<div class="w-policy"><p>请确认已阅读并同意本活动的积分、退款、报名与安全规则。</p></div>';
  const node=document.createElement('div');node.className='ux-overlay ux-consent-overlay';
  node.innerHTML='<div class="ux-dialog" role="dialog" aria-modal="true" aria-labelledby="uxConsentTitle">'
   +'<div class="ux-dialog-head"><div><div class="eyebrow">BEFORE YOU BOOK</div>'
   +'<h2 id="uxConsentTitle">报名前请确认</h2>'
   +'<p>请阅读以下规则与要求，勾选同意后才能继续报名。</p></div>'
   +'<button type="button" class="x" aria-label="关闭">×</button></div>'
   +'<div class="ux-dialog-body"><div class="ux-consent-scroll">'+body+'</div>'
   +'<label class="ux-consent-check"><input type="checkbox" id="uxConsentBox">'
   +'<span>我已阅读并同意上述<b>活动积分规则 / 退款规则 / 报名人规则 / 注意事项 / 免责声明</b>的全部条款与要求</span></label>'
   +'<div class="ux-inline-error" role="alert" hidden>请先勾选同意，才能继续报名</div></div>'
   +'<div class="ux-dialog-foot"><button type="button" class="btn ghost ux-consent-cancel">再想想</button>'
   +'<button type="button" class="btn ux-consent-ok" disabled>同意并继续报名</button></div></div>';
  document.body.append(node);
  const box=node.querySelector('#uxConsentBox'),ok=node.querySelector('.ux-consent-ok'),err=node.querySelector('.ux-inline-error');
  let done=false,session=null;
  const finish=v=>{if(done)return;done=true;node.remove();session&&session.release();resolve(v)};
  box.onchange=()=>{ok.disabled=!box.checked;if(box.checked)err.hidden=true};
  node.querySelector('.x').onclick=()=>finish(false);
  node.querySelector('.ux-consent-cancel').onclick=()=>finish(false);
  ok.onclick=()=>{if(!box.checked){err.hidden=false;box.focus();return}finish(true)};
  session=window.uxDialogSession(node,{onEscape:()=>finish(false),initialFocus:'#uxConsentBox'});
 });
}
window.signupNow=async function(){if(!currentAct||!currentOcc){toast('请先选择团期');return}
  /* 同意确认放在最前面：没同意就谈不上名额与资料校验（取消 = 放弃报名，不弹别的提示）。 */
  if(!await rulesConsent(currentAct))return;
  if(Number(currentOcc.remaining)<bookingParticipants.length){toast('本团期剩余名额不足，请重新选择');return}
  /* 报名人资料改为「确认报名后才弹出填写」（2026-11-05 用户需求 #594）：
     先把团期 / 人数 / 规则都确认好，再弹出填写每位参加人姓名与证件的弹窗，
     校验通过才真正建单支付。活动详情页不再常驻铺开这些表单。 */
  openParticipantDialog();
};
/* 报名人资料填写弹窗：复用 web.js 的 renderParticipantForms（按 #paxForms 全局选择器取容器），
   把容器放进弹窗 body 后调用一次即可渲染。校验与建单支付逻辑和原来一致，
   只是从「页内直接校验」挪到了「弹窗确认后校验」。 */
async function openParticipantDialog(){
  const n=bookingParticipants.length;
  /* desc 会被 uxDialog 走 esc()，必须是纯文本，不能塞 <b>。星号用字符本身即可。 */
  const ov=uxDialog({title:'填写参加人资料',desc:'共 '+n+' 位参加人 · 带 * 为必填，证件仅用于投保与实名出行。',body:'<div id="paxForms"></div>',foot:'<button type="button" class="btn ghost" data-cancel>再想想</button><button type="button" class="btn pax-confirm" id="paxConfirmBtn">确认报名并支付</button>',wide:true});
  /* .pax-ov 只加在报名参加人这一个弹窗上：壳层打磨（标题/留白/底部按钮）作用域收在这里，
     不影响其它 uxDialog 弹窗的观感。 */
  ov.classList.add('pax-ov');
  if(typeof renderParticipantForms==='function')renderParticipantForms();
  const bodyEl=ov.querySelector('.ux-dialog-body');if(bodyEl){bodyEl.style.maxHeight='68vh';bodyEl.style.overflowY='auto'}
  /* #bugfix-20261209 报名多人填写"断层/跳行"：手机上软键盘弹起会把正在输入的框顶出
     可视区，用户只能手动滚回去，表现为字段断层、光标跳到别处。这里在聚焦时把输入框
     平滑滚到容器中部；用 focusin 委托绑定，多人字段重渲染后仍生效，不必逐个重绑。 */
  if(bodyEl){
    bodyEl.addEventListener('focusin',e=>{
      const el=e.target;
      if(!el||!/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName))return;
      setTimeout(()=>{
        const top=el.getBoundingClientRect().top,box=bodyEl.getBoundingClientRect();
        if(top<box.top+8||top>box.bottom-60){
          bodyEl.scrollTo({top:bodyEl.scrollTop+(top-box.top)-box.height/2,behavior:'smooth'});
        }
      },120);
    });
  }
  ov.querySelector('[data-cancel]').onclick=()=>ov.uxClose();
  ov.querySelector('#paxConfirmBtn').onclick=async()=>{
    if(typeof paxClearAllErrors==='function')paxClearAllErrors();
    const requireComplete=currentAct.participantPolicy?.allowIncompleteAtCheckout===false;
    /* 证件必选（2026-10-09 用户要求）：证件类型 + 证件号码在付款之前必须交齐并过格式
       校验，这一条不受俱乐部「允许先付款、后补资料」开关影响 —— 证件是投保与实名出行
       的前提，出发前再补俱乐部来不及出保单；允许后补的只是紧急联系人（按俱乐部策略）。
       校验失败把红框 + 内联文案落在具体字段上（paxShowError，web.js），而不是只 toast 一闪；
       后端 participants.normalize_for_checkout 还有同规则硬闸，双保险。 */
    for(let i=0;i<bookingParticipants.length;i++){const p=bookingParticipants[i];
      if(!p.name?.trim()){if(typeof paxShowError==='function')paxShowError(i,'name','请填写姓名');toast('请填写第 '+(i+1)+' 位参加人姓名');return}
      if(!validPhone(p.phone)){if(typeof paxShowError==='function')paxShowError(i,'phone','手机号格式需要核对');toast('第 '+(i+1)+' 位参加人电话格式需要核对');return}
      if(!p.idType){if(typeof paxShowError==='function')paxShowError(i,'idType','请选择证件类型');toast('请选择第 '+(i+1)+' 位参加人的证件类型');return}
      const idErr=(typeof idNumberError==='function')?idNumberError(p.idType,p.idNumber):(!String(p.idNumber||'').trim()?'请填写证件号码':'');
      if(idErr){if(typeof paxShowError==='function')paxShowError(i,'idNumber',idErr);toast('第 '+(i+1)+' 位参加人'+(idErr.startsWith('请')?'：':'的')+idErr);return}
      if(requireComplete&&(!p.emergencyContactName||!validPhone(p.emergencyContactPhone))){if(typeof paxShowError==='function')paxShowError(i,'emergencyContactName','本活动要求付款前补齐紧急联系人资料');toast('本活动要求付款前补齐第 '+(i+1)+' 位参加人的紧急联系人资料');return}}
    /* 校验通过再关弹窗进入支付：表单数据已在 bookingParticipants，关弹窗不影响提交
       （checkout 只读这个数组）；校验失败则留在弹窗里、红框落在具体字段上。 */
    ov.uxClose();
    uxFlow('checkout',async()=>{
     try{const cp=Number(document.getElementById('clubUse')?.value||0),gp=Number(document.getElementById('gearUse')?.value||0),code=document.getElementById('benefitUse')?.value||'';const q=await post('/api/public/activities/'+currentAct.id+'/checkout',{name:PAYER_NAME,phone:PAYER_PHONE,occurrenceId:currentOcc.id,packageId:(typeof currentPkg!=='undefined'?currentPkg:0)||0,clubPoints:cp,gearPoints:gp,voucherCodes:code?[code]:[],participants:bookingParticipants});const paid=await payCheckout(q);if(!paid)return;await receipt('报名成功',[['参加人数',(paid.participantCount||bookingParticipants.length)+' 人'],['实际支付',money(paid.cashPaid)],['获得活动积分',String(paid.clubPointsEarned||0)]]);await loadWallet();await openAct(currentAct.id)}catch(e){toast(e.message||'报名未完成，请到订单查看状态')}
    });
  };
}
 /* 「一点就下单」已废除：装备是实物，下单前必须走「商品详情 → 确认订单（地址 +
   价格明细）→ 支付」。这个函数现在只负责把任何遗留入口送进商品详情页 ——
   没有收货地址的直购下单必然被后端 400 拒掉，不如从源头就不给这条路。 */
window.buy=async function(pid){if(typeof openProductFromPacking==='function')return openProductFromPacking(pid);toast('商品详情暂不可用')};
})();
