function stockPlan(d,horizon=30){
 const pending=new Map();
 const extra=typeof cloud!=='undefined'&&typeof data!=='undefined'&&d===data?cloud.supplyOrders||[]:[];
 for(const order of [...(d.orders||[]),...extra]){
  if(order.cancelled)continue;
  for(const l of order.lines){
   const q=pending.get(l.sku)||{incoming:0,committed:0};
   q[order.type==='purchase'?'incoming':'committed']+=Math.max(0,l.qty-(l.fulfilled||0));
   pending.set(l.sku,q);
  }
 }
 return d.products.filter(p=>p.active!==false).map(p=>{
  const {incoming=0,committed=0}=pending.get(p.sku)||{};
  const rate=Math.max(0,p.monthlySales==null?(p.units||0)/15:p.monthlySales/30);
  const lead=p.lead??7,safety=p.safety??5,threshold=p.stockAlert??Math.ceil(rate*lead+safety);
  const free=p.stock-committed,days=rate?Math.max(0,Math.floor(free/rate)):null;
  const state=free<=0?'Out / committed':free<=threshold?'Low stock':!rate?'Check sales':days<=lead+7?'Due soon':'Healthy';
  const target=Math.max(threshold+1,Math.ceil(rate*(lead+horizon)+safety));
  const buy=rate&&state!=='Healthy'?Math.max(0,target-free-incoming):0;
  return {p,rate,incoming,committed,days,state,buy,threshold,free};
 }).sort((a,b)=>Number(b.free<=0)-Number(a.free<=0)||b.buy-a.buy||(a.days??Infinity)-(b.days??Infinity));
}
function monitorPage(){
 return stockChatPanel()+`<section class="panel" style="padding:20px"><div class="panelhead"><h2>Stock monitor · ${esc(companyName())}</h2><button class="secondary" id="planExport">Export Excel</button></div>
 <p id="planBrief" role="status"></p>
 <div class="actions" style="display:flex;gap:12px;flex-wrap:wrap;margin:16px 0">
 <label class="field">Show<select id="planFilter"><option>All active SKUs</option><option>Purchase suggestions</option><option>Out / committed</option><option>Low stock</option><option>Due soon</option><option>Check sales</option><option>Healthy</option></select></label>
 <label class="field">Target cover<select id="planDays"><option value="30">30 days</option><option value="60">60 days</option><option value="90">90 days</option></select></label>
 <label class="field">Search<input id="planSearch" placeholder="SKU, product, tag or brand"></label></div>
 ${typeof canAction==='function'&&!canAction('purchase')?'':'<div id="poControls"><button type="button" class="secondary" id="planSelectAll">Select suggested items</button><button type="button" class="primary" id="planDraft" disabled>Draft purchase order</button><span class="note">Review supplier, warehouse and quantities before creating the order.</span></div>'}
 <div id="planTable"  class="tablewrap"></div>
 <p class="note">Available is on hand less open sales, floored at zero. Shortfalls still count towards purchasing. Suggested units cover lead time plus target days and safety stock, less available units and open purchases. Check incoming delivery dates before ordering. A dash means no positive sales rate. Check sales includes items with missing or zero demand.</p>
 <details><summary>How monitoring works</summary><p>Rules recalculate after stock changes. Demand uses monthly sales or the last 15 days of units when monthly sales are blank. Forecasts assume a steady rate. Due soon means coverage is within lead time plus seven days. Inactive SKUs are excluded. No orders or stock changes are made automatically.</p></details>
 <button class="secondary" data-act="view" data-val="purchase">Review purchase orders</button></section>`;
}
function setupMonitor(){
 setupStockChat();
 const headers=['SKU','Product','Product Tag','Status','On hand','Reserved','Available','Incoming','Alert at','Cover (days)','Suggested buy','30d demand','60d demand','90d demand'];
 let values=[];
 const draw=()=>{
  const query=$('#planSearch').value.toLowerCase().trim(),filter=$('#planFilter').value;
  const rows=stockPlan(data,+$('#planDays').value);
  const selected=rows.filter(r=>(filter==='All active SKUs'||filter===r.state||(filter==='Purchase suggestions'&&r.buy))&&[r.p.sku,r.p.productTag,r.p.name,r.p.brand].join(' ').toLowerCase().includes(query));
  $('#planBrief').textContent=rows.filter(r=>r.free<=0).length+' unavailable · '+rows.filter(r=>r.state==='Low stock').length+' low · '+rows.filter(r=>r.buy).length+' purchase suggestions · '+selected.length+' shown';
  values=selected.map(r=>[r.p.sku,r.p.name,r.p.productTag||'',r.state,r.p.stock,r.committed,Math.max(0,r.free),r.incoming,r.threshold,r.days??'—',r.rate?r.buy:'—',...[30,60,90].map(n=>r.rate?Math.ceil(n*r.rate):'—')]);
  const draft=$('#planDraft'),all=$('#planSelectAll');
  const choice=(r,i)=>draft?'<td>'+(r.buy>0?'<input type="checkbox" data-plan-row="'+i+'" aria-label="Select '+esc(r.p.sku)+' for purchase">':'')+'</td>':'';
  $('#planTable').innerHTML=values.length?'<table><thead><tr>'+(draft?'<th>Buy</th>':'')+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+values.map((row,n)=>'<tr>'+choice(selected[n],n)+row.map((x,i)=>'<td class="'+(i===10&&x>0?'orange':'')+'">'+(i===0?'<button class="inv-link" data-open-item="'+esc(x)+'">'+esc(x)+'</button>':esc(String(x)))+'</td>').join('')+'</tr>').join('')+'</tbody></table>':'<p>No matching products.</p>';
  if(draft){
   const boxes=[...document.querySelectorAll('[data-plan-row]')];
   const picked=()=>boxes.filter(box=>box.checked).map(box=>selected[Number(box.dataset.planRow)]);
   const update=()=>{
    const count=picked().length;
    draft.disabled=!count;draft.textContent='Draft purchase order'+(count?' ('+fmt(count)+')':'');
    all.disabled=!boxes.length;all.textContent=count&&count===boxes.length?'Clear selection':'Select suggested items';
   };
   $('#planTable').onchange=update;
   all.onclick=()=>{const yes=boxes.some(b=>!b.checked);for(const box of boxes)box.checked=yes;update()};
   draft.onclick=()=>openPlannedOrder(picked(),Number($('#planDays').value));
   update();
  }
  $('#planExport').disabled=!values.length;
 };
 for(const id of ['planFilter','planSearch','planDays'])$('#'+id).oninput=draw;
 $('#planExport').onclick=()=>downloadWorkbook(accountFile('stock-plan-'+$('#planDays').value+'d.xlsx'),{'Stock plan':[headers,...values]});
 draw();
}

function stockChatPanel(){
 return `<section class="panel stock-chat">
 <div class="panelhead"><h2>Ask StockPilot · ${esc(companyName())}</h2><button type="button" class="inv-link" id="chatClear">Clear chat</button></div>
 <div class="note">Internal chat · Active SKUs only · Read-only · English / Hinglish</div>
 <div role="log" aria-live="polite" id="stockLog"></div>
 <div class="stock-prompts">${['Total stock kitna hai?','Low stock','Out of stock','Category wise stock','Reorder list','Aaj ka movement'].map(s=>'<button type="button" class="secondary">'+s+'</button>').join('')}</div>
 <form id="stockAsk"><input aria-label="Ask about stock" placeholder="SKU ka stock, box number ya kitne din chalega?" required maxlength="300" autocomplete="off"><button class="primary">Ask</button></form></section>`;
}
function askStock(d,question,prior='',now=new Date()){
 const clean=s=>String(s??'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const q=clean(question).replace(/स्टॉक|स्टाक/g,'stock').replace(/कितना|कितने|कितनी/g,'kitna').replace(/आज/g,'aaj').replace(/कम/g,'kam').replace(/दिन/g,'din').replace(/है|का|की|के|में|दिखाओ|बताओ/g,' ').trim(),has=re=>re.test(q);
 const reply=(text,sku='')=>({text,sku});
 const help='SKU ya product name ke saath stock, location, price, sales, reorder, coverage ya movement poochhein. Example: “Low stock dikhao”.';
 if(!q||has(/^(hello|hi|hey|help|namaste)$/))return reply(help);
 if(has(/\b(add|update|delete|remove|deduct|change|ghatao|badhao|hatao|karo|kardo|set)\b/))return reply('Chat read-only hai. Stock update ke liye Physical Stock ya Bulk stock / scan use karein.');
 const rows=stockPlan(d),sum=(list,fn)=>list.reduce((s,r)=>s+fn(r),0);
 const contains=s=>s&&(' '+q+' ').includes(' '+s+' ');
 const score=(r,keys)=>Math.max(0,...keys.map(k=>clean(r.p[k])).map(s=>contains(s)?s.length:0));
 function match(keys){
  const values=rows.map(r=>score(r,keys)),best=Math.max(0,...values);
  return best?rows.filter((r,i)=>values[i]===best):[];
 }
 let list=match(['sku','barcode','asin']);
 if(!list.length)list=match(['name','brand','category','productTag']);
 if(!list.length&&/\b[a-z]+[-_]\d/i.test(question))return reply('Exact SKU nahi mila. SKU ya barcode check karein.');
 const global=has(/\b(total|overall|sabhi|all|sab|list|wise|poora|pura)\b/);
 if(!list.length&&!global&&prior&&has(/\b(iska|iski|iske|uska|uski|uske|ye|that|it|its|same)\b|^(price|location|barcode|box number|aur kitne din)$/))list=rows.filter(r=>r.p.sku===prior);
 const single=list.length===1,ctx=single?list[0].p.sku:'';
 const out=has(/\b(out of stock|zero stock|oos|stock khatam|stock nahi|stock zero)\b/);
 const low=has(/\b(low|kam|kum|alert|alerts|minimum)\b/);
 const days=q.match(/(\d+)\s*(?:din|days?)/);
 const movement=has(/\b(movement|movements|history|aaj|today|yesterday|kal|opening|stock in|stock out)\b/)&&!out;
 const order=has(/\b(reorder|purchase|mangwana|mangvau|mangau|order karna|buy)\b/);
 const grouped=has(/\b(category|brand|tag)\s*wise\b/);
 const queryWords=q.split(' ').filter(w=>!/^([0-9]+|stock|stocks|available|kitna|kitni|kitne|hain|hai|h|ka|ke|ki|me|mai|mein|kya|batao|dikhao|dikhana|please|show|list|all|total|overall|quantity|qty|balance|sku|skus|product|products|items|how|much|many|do|we|have|in|on|hand|the|for|of|is|my|current|units|unit|sabhi|sab|pura|poora|low|kam|kum|out|zero|oos|khatam|nahi|alert|alerts|minimum|din|days?|chalega|bachega|bache|se|under|less|than|within|coverage|reorder|purchase|suggestions|mangwana|buy|category|brand|tag|wise|movement|movements|history|aaj|today|kal|yesterday|opening|value|valuation|cost|price|selling|top|highest|lowest|maximum|sabse|jyada|zyada|incoming|committed|reserved|sales|monthly|kaun|konsa|konse|sa|wale|wala|hai)$/i.test(w));
 if(!list.length&&(queryWords.length||/\d/.test(q.replace(/\d+\s*(din|days?)|top \d+/g,'')))){
  const locQuery=q.match(/(?:box|rack|bin) (?:number |no )?([a-z0-9]+)/);
  const partial=locQuery?rows.filter(({p})=>[p.boxNumber,...(p.lots||[]).map(l=>l.box),...(d.bins||[]).filter(b=>b.sku===p.sku).flatMap(b=>[b.rack,b.bin])].some(x=>clean(x)===locQuery[1])):queryWords.length?rows.filter(({p})=>queryWords.every(w=>[p.sku,p.name,p.barcode,p.productTag,p.category,p.brand].some(s=>clean(s).includes(w)))):[];
  if(!partial.length)return reply('Matching active product nahi mila. Exact SKU ya barcode try karein. '+help);
  list=partial;
 }
 if(!list.length)list=rows;
 const sku=list.length===1?list[0].p.sku:ctx;
 const label=sku||((list===rows?'All active products':'Matching products')+' · '+list.length+' SKUs');
 const lines=(arr,fn)=>arr.slice(0,20).map(fn).join('\n')+(arr.length>20?'\n+ '+(arr.length-20)+' more. Use the stock monitor below.':'');
 if(movement){
  const keys=new Set(list.map(r=>r.p.sku));
  const day=has(/\b(aaj|today|yesterday|kal)\b/)?movementTime(new Date(now.getTime()-(has(/\b(kal|yesterday)\b/)?86400000:0)).toISOString()).slice(0,10):'';
  const moves=d.moves.filter(m=>keys.has(m.sku)&&(!day||movementTime(m.date).startsWith(day))&&(!has(/opening/)||m.type==='Opening stock')&&(!has(/stock in/)||m.delta>0)&&(!has(/stock out/)||m.delta<0)).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
  return reply(label+' · '+(day||'All dates')+' IST · '+moves.length+' entries\nIn +'+sum(moves,m=>Math.max(0,m.delta))+' · Out '+sum(moves,m=>Math.max(0,-m.delta))+'\n'+lines(moves,m=>movementTime(m.date)+' · '+m.sku+' · '+m.type+' '+(m.delta>0?'+':'')+m.delta),sku);
 }
 if(grouped){
  const groups=new Map(),k=q.includes('brand')?'brand':q.includes('tag')?'productTag':'category';
  for(const {p} of list){const key=p[k]||'Unassigned';groups.set(key,(groups.get(key)||0)+p.stock)}
  return reply(label+' · On hand\n'+lines([...groups].sort((a,b)=>b[1]-a[1]),([key,n])=>key+' · '+fmt(n)+' units'));
 }
 if(has(/\b(value|valuation)\b/))return reply(label+' · Cost '+money(sum(list,r=>r.p.stock*(r.p.costPrice||0)))+' · Selling value '+money(sum(list,r=>r.p.stock*(r.p.salePrice||0)))+'. Missing prices count as zero.',sku);
 if(sku&&!out&&!low&&!order&&!days){
  const r=list[0],p=r.p;
  const where=[...(d.bins||[]).filter(b=>b.sku===sku).map(b=>[b.rack,b.bin].join(' / ')),...(d.warehouses||[]).filter(w=>p.warehouseStock?.[w.id]>0).map(w=>w.name+' ('+p.warehouseStock[w.id]+')')];
  return reply(p.name+' · '+sku+'\nOn hand '+p.stock+' · Committed '+r.committed+' · Free '+Math.max(0,r.free)+' · Incoming '+r.incoming+'\nAlert at '+r.threshold+' · Cover '+(r.days==null?'unknown':r.days+' days')+' · Monthly sales '+(p.monthlySales??'unknown')+'\nLocation '+(where.join(', ')||'—')+' · Box '+(boxNumbers(p)||'—')+' · Barcode '+(p.barcode||'—')+'\nCost '+money(p.costPrice||0)+' · Selling price '+money(p.salePrice||0),sku);
 }
 if(order||out||low||days||has(/\b(highest|lowest|top|zyada|jyada)\b/)){
  const selected=list.filter(r=>order?r.buy>0:out?r.free<=0:days?r.days!==null&&r.days<=+days[1]:low?r.free>0&&r.free<=r.threshold:true);
  if(!order)selected.sort((a,b)=>(low||q.includes('lowest')?1:-1)*(a.free-b.free));
  const title=order?'Suggested buy · 30 days':out?'Out of stock':days?'Cover ≤ '+days[1]+' days':low?'Low stock':'Stock ranking';
  return reply(title+' · '+selected.length+' SKUs\n'+lines(selected,r=>r.p.sku+' · '+(order?'Buy '+r.buy+' · Incoming '+r.incoming:days?r.days+' days':Math.max(0,r.free)+' available'))+(order&&list.some(r=>!r.rate)?'\nZero or missing demand needs manual review.':''),sku);
 }
 if(!has(/stock|qty|quantity|units|total|available|incoming|reserved|committed|sku/)&&list===rows)return reply(help);
 return reply(label+'\nOn hand '+fmt(sum(list,r=>r.p.stock))+' · Committed '+fmt(sum(list,r=>r.committed))+' · Free '+fmt(sum(list,r=>Math.max(0,r.free)))+' · Incoming '+fmt(sum(list,r=>r.incoming))+'\nLow stock '+list.filter(r=>r.free>0&&r.free<=r.threshold).length+' · Out of stock '+list.filter(r=>r.free<=0).length+(list!==rows?'\n'+lines(list,r=>r.p.sku+' · '+Math.max(0,r.free)+' available'):''));
}
function setupStockChat(){
 const log=$('#stockLog'),form=$('#stockAsk'),input=form.querySelector('input');
 let prior='';
 const bubble=(text,user=false)=>{
  const el=document.createElement('div');el.className=user?'stock-question':'stock-answer';el.textContent=text;log.append(el);log.scrollTop=log.scrollHeight;
 };
 const clear=()=>{log.replaceChildren();prior='';input.value='';bubble('Namaste! SKU, barcode, stock level ya movement ke baare mein poochhein.')};
 const send=text=>{
  if(!text.trim())return;
  bubble(text,true);const result=askStock(data,text,prior);prior=result.sku;bubble(result.text);input.value='';input.focus();
 };
 form.onsubmit=e=>{e.preventDefault();send(input.value)};
 for(const button of document.querySelectorAll('.stock-prompts button'))button.onclick=()=>send(button.textContent);
 $('#chatClear').onclick=clear;clear();
}

// The normal PO form remains the single path to saving and reserving an order.
function openPlannedOrder(chosen,horizon){
 if(typeof canAction==='function'&&!canAction('purchase'))return toast('Purchase access required.');
 if(!chosen.length)return;
 const suggestions=new Map(stockPlan(data,horizon).map(r=>[r.p.sku,r]));
 const rows=chosen.map(r=>suggestions.get(r.p.sku));
 if(rows.some(r=>!r||!Number.isSafeInteger(r.buy)||r.buy<=0))return toast('Plan changed. Refresh the suggestions before ordering.');
 if(!data.contacts.some(c=>['Both','Supplier'].includes(c.type))){
  if(typeof canAction==='function'&&!canAction('contacts'))return toast('Ask an administrator to add a supplier first.');
  toast('Add a supplier, then reopen your purchase suggestions.');go('contacts');return;
 }
 orderModal('purchase');
 const body=$('#orderLines'),form=$('#form');
 if(!body||!$('#dlg').open)return;
 $('#modalTitle').textContent='Review suggested purchase';
 $('#save').textContent='Create purchase order';
 const vendor=form.elements.namedItem('contact');
 vendor.insertAdjacentHTML('afterbegin','<option value="">Choose supplier</option>');vendor.value='';
 form.elements.namedItem('notes').value='Replenishment plan · '+horizon+' days of cover';
 for(let i=1;i<rows.length;i++)body.insertAdjacentHTML('beforeend',orderLineMarkup('purchase'));
 const lines=body.querySelectorAll('tr');
 rows.forEach(({p,buy},i)=>{
  const line=lines[i];
  line.querySelector('[data-order-product]').value=p.sku;
  line.querySelector('input[name^="qty_"]').value=buy;
  line.querySelector('[data-price]').value=p.costPrice||0;
 });
 vendor.focus();
}
