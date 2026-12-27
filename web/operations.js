'use strict';
function markUpload(d,type,rows){
 const raw=JSON.stringify([type,rows]);
 let a=0,b=7;
 for(let i=0;i<raw.length;i++){a=Math.imul(a^raw.charCodeAt(i),16777619);b=Math.imul(b+raw.charCodeAt(i),31)}
 const key=[a,b,raw.length].join('/');
 d.uploadLog??=[];
 if(d.uploadLog.includes(key)&&!confirm('Duplicate batch detected in this company. Only continue for an intentional repeat. Apply again?'))throw Error('Duplicate cancelled. No changes saved.');
 d.uploadLog=[...d.uploadLog.slice(-199),key];
 d.lastUpload={id:crypto.randomUUID(),type};
}
function opsReports(d,days,now=Date.now()){
 const last=new Map(),first=new Map(),purchases=[],reversed=new Set(d.moves.filter(m=>m.reversalOf).map(m=>m.reversalOf));
 for(const m of d.moves){
  const t=Date.parse(m.date);
  if(!Number.isFinite(t))continue;
  first.set(m.sku,Math.min(first.get(m.sku)??Infinity,t));
  if(m.delta<0&&m.type==='Stock out'&&!reversed.has(m.moveId))last.set(m.sku,Math.max(last.get(m.sku)||0,t));
 }
 for(const o of d.orders){
  if(o.type!=='purchase')continue;
  for(const l of o.lines)purchases.push([o.date,o.contactName,l.sku,l.name,l.price,l.qty,l.fulfilled,o.cancelled?'Cancelled':l.fulfilled===l.qty?'Received':'Open',o.id]);
 }
 const aging=[],valuation=[];
 for(const p of d.products){
  const time=last.get(p.sku)??first.get(p.sku),age=time==null?null:Math.floor((now-time)/86400000);
  if(p.stock>0&&(age==null||age>=days))aging.push([p.sku,p.name,p.stock,last.has(p.sku)?new Date(time).toISOString().slice(0,10):'No dispatch',age??'Unknown',Math.round(p.stock*(p.costPrice||0)*100)/100]);
  valuation.push([p.sku,p.name,p.stock,p.costPrice||0,p.salePrice||0,...[p.costPrice,p.salePrice].map(v=>Math.round(p.stock*(v||0)*100)/100)]);
 }
 return {aging,valuation,purchases:purchases.sort((a,b)=>String(b[0]).localeCompare(String(a[0])))};
}
const opsLabels={warehouse:'Rack & bin',holds:'Damage & returns',packing:'Verify packing',aging:'Dead stock',valuation:'Valuation',purchases:'Supplier history',history:'Audit & backups',install:'Mobile app'};
function whOpsAccess(tab){
 const action=key=>typeof canAction!=='function'||canAction(key);
 if(tab==='history')return cloud.role==='owner';
 if(tab==='install')return true;
 if(tab==='warehouse'||tab==='holds')return action('stock');
 if(tab==='packing')return action('stock')&&action('sales')&&(typeof canPage!=='function'||canPage('packing'));
 if(tab==='purchases')return action('purchase')&&action('reports');
 return (tab==='aging'||tab==='valuation')&&action('reports');
}
function operationsPage(){
 return '<section class="panel" style="padding:18px"><div class="actions" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:20px">'+Object.entries(opsLabels).filter(([k])=>whOpsAccess(k)).map(([k,n])=>'<button class="secondary" data-ops="'+k+'">'+n+'</button>').join('')+'</div><div id="opsBody"></div></section>';
}
function opsTable(headers,rows){
 return '<div class="tablewrap" style="max-height:55vh"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(String(v??''))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+(rows.length?'':'<p>No matching records.</p>');
}
function holdUnits(sku,token,qty,kind,reason){
 whRequire('stock');
 if(!Number.isSafeInteger(qty)||qty<1)throw Error('Enter a positive whole number.');
 businessTransaction(d=>{
  const p=d.products.find(x=>x.sku===sku);
  if(!p)throw Error('Choose a SKU.');
  const loc=stockLocation(p,token);
  moveStock(p,token,'Stock out',qty,reason);
  d.moves.at(-1).type=kind+' hold';
  (d.holds??=[]).push({id:crypto.randomUUID(),sku,warehouse:loc.id,kind,reason,qty,date:new Date().toISOString()});
 });
}
function resolveHold(id,release){
 whRequire('stock');
 businessTransaction(d=>{
  const h=d.holds.find(x=>x.id===id&&!x.resolved),p=h&&d.products.find(x=>x.sku===h.sku);
  if(!p)throw Error('Hold or product unavailable.');
  if(release){moveStock(p,whToken(h.warehouse),'Stock in',h.qty,h.reason);d.moves.at(-1).type='Released hold'}
  else log(p,p.stock,'Write-off',h.qty+' held units · '+h.reason);
  h.resolved=release?'Released':'Written off';h.resolvedAt=new Date().toISOString();
  Object.assign(d.moves.at(-1),{holdId:id,actor:whActor()});
 });
}
function opsWarehouse(body,holds){
 body.innerHTML='<h2>'+opsLabels[holds?'holds':'warehouse']+'</h2><p>'+(holds?'Hold existing stock here or choose Hold for inspection when recording a return. Release adds the units to loose stock.':'Set one rack and bin per product in each warehouse.')+'</p><form id="opsEdit" class="fields"><label class="field">Product<select id="opsSku" required>'+data.products.map(p=>'<option value="'+esc(p.sku)+'">'+esc(p.sku+' · '+p.name)+'</option>').join('')+'</select></label><label class="field">Location<select id="opsLoc"></select></label>'+(holds?'<label class="field">Condition<select id="opsKind"><option>Damaged</option><option>Defective</option><option>Returned</option></select></label><label class="field">Quantity<input id="opsQty" type="number" min="1" required></label><label class="field">Reason<input id="opsReason" required maxlength="150"></label>':'<label class="field">Rack<input id="opsRack" required maxlength="60"></label><label class="field">Bin<input id="opsBin" required maxlength="60"></label>')+'<button class="primary">Save</button></form><br><div id="opsRows"></div>';
 const sku=$('#opsSku'),loc=$('#opsLoc');
 function populate(){
  const p=data.products.find(x=>x.sku===sku.value);
  loc.innerHTML=holds?(p?allLocationOptions(p):''):data.warehouses.map(w=>'<option value="'+esc(w.id)+'">'+esc(w.name)+'</option>').join('');
  if(!holds)locationFields();
 }
 function locationFields(){
  const b=data.bins?.find(x=>x.sku===sku.value&&x.warehouse===loc.value);
  $('#opsRack').value=b?.rack||'';$('#opsBin').value=b?.bin||'';
 }
 sku.onchange=populate;if(!holds)loc.onchange=locationFields;populate();
 $('#opsEdit').onsubmit=e=>{
  e.preventDefault();
  try{
   if(holds)holdUnits(sku.value,loc.value,+$('#opsQty').value,$('#opsKind').value,$('#opsReason').value.trim());
   else businessTransaction(d=>{
    d.bins=(d.bins||[]).filter(b=>b.sku!==sku.value||b.warehouse!==loc.value);
    d.bins.push({sku:sku.value,warehouse:loc.value,rack:$('#opsRack').value.trim(),bin:$('#opsBin').value.trim()});
   });
   opsWarehouse(body,holds);
  }catch(e){toast(e.message)}
 };
 const area=$('#opsRows');
 if(!holds){area.innerHTML=opsTable(['SKU','Warehouse','Rack','Bin'],(data.bins||[]).map(b=>[b.sku,whName(b.warehouse),b.rack,b.bin]));return}
 const list=[...(data.holds||[])].reverse();
 area.innerHTML=opsTable(['Date','SKU','Warehouse','Condition','Qty','Reason','Status'],list.map(h=>[new Date(h.date).toLocaleDateString(),h.sku,whName(h.warehouse),h.kind,h.qty,h.reason,h.resolved||'On hold']));
 area.querySelectorAll('tbody tr').forEach((tr,i)=>{
  if(list[i].resolved)return;
  for(const release of [true,false]){
   const b=document.createElement('button');b.className='secondary';b.textContent=release?'Release':'Write off';
   b.onclick=()=>{if(confirm(b.textContent+' '+list[i].qty+' units of '+list[i].sku+'?'))try{resolveHold(list[i].id,release);opsWarehouse(body,true)}catch(e){toast(e.message)}};
   tr.lastChild.append(b);
  }
 });
}
function opsReport(body,tab){
 const headers={aging:['SKU','Product','Qty','Last stock out','Days observed','Cost ₹'],valuation:['SKU','Product','Qty','Unit cost ₹','Unit price ₹','Cost value ₹','Selling value ₹'],purchases:['Order date','Supplier','SKU','Product','Unit price ₹','Ordered','Received','Status','Order ID']}[tab];
 body.innerHTML='<h2>'+opsLabels[tab]+'</h2><div class="actions" style="display:flex;flex-wrap:wrap;gap:8px;margin:12px 0"><input id="opsFind" placeholder="Search SKU, name or supplier"><select id="opsDays" '+(tab==='aging'?'':'hidden')+'>'+[30,60,90,180].map(n=>'<option value="'+n+'">'+n+' days</option>').join('')+'</select><button class="secondary" id="opsExport">Export Excel</button></div><p id="opsTotal"></p><div id="opsRows"></div>';
 function draw(){
  const term=$('#opsFind').value.trim().toLowerCase(),rows=opsReports(data,+$('#opsDays').value)[tab].filter(row=>row.join(' ').toLowerCase().includes(term));
  const total=i=>money(rows.reduce((v,r)=>v+r[i],0));
  $('#opsTotal').textContent=tab==='valuation'?'Cost '+total(5)+' · Selling value '+total(6)+' · Missing prices count as zero.':tab==='aging'?'No stock out during selected period. Days since last stock out or first recorded movement. Unknown history needs review.':'Latest purchase orders first. Compare rates by SKU.';
  $('#opsRows').innerHTML=opsTable(headers,rows);
  $('#opsExport').onclick=()=>downloadWorkbook(accountFile('stockpilot-'+tab+'.xlsx'),{Report:[headers,...rows]});
 }
 $('#opsFind').oninput=$('#opsDays').onchange=draw;draw();
}
function packScan(order,products,counts,code){
 const hits=products.filter(p=>p.barcode===code||p.sku===code);
 if(!code||hits.length!==1)throw Error('Unknown or ambiguous product barcode.');
 const line=order.lines.find(l=>l.sku===hits[0].sku&&(counts.get(l.id)||0)<l.qty-l.fulfilled);
 if(!line)throw Error('Wrong SKU or excess quantity. Remove this item.');
 counts.set(line.id,(counts.get(line.id)||0)+1);return line;
}
function opsPacking(body){
 if(!whOpsAccess('packing'))return;
 const orders=data.orders.filter(o=>o.type==='sales'&&!o.cancelled&&o.lines.some(l=>l.qty>l.fulfilled));
 body.innerHTML='<h2>Verify packing</h2><p>Scan each product once. Confirm shipment to deduct verified stock.</p>';
 if(!orders.length){body.insertAdjacentHTML('beforeend','<p>No open sales orders.</p>');return}
 body.insertAdjacentHTML('beforeend','<div class="wh-pack"><label class="field">Order<select id="packOrder">'+orders.map((o,i)=>'<option value="'+i+'">'+esc(o.id+' · '+o.contactName)+'</option>').join('')+'</select></label>'+
   whCameraButton('id="packCamera"')+
   '<div id="itemArea" hidden><video id="itemVideo" muted autoplay playsinline></video><button type="button" class="secondary" id="itemStop">Stop camera</button></div>'+
   '<p role="alert" id="packMsg"></p><button type="button" class="secondary" id="packResolved" hidden>Incorrect item removed</button>'+
   '<div class="actions wh-pack-actions"><button type="button" class="secondary" id="packUndo">Undo last scan</button><button type="button" class="secondary" id="packReset">Reset scans</button></div>'+
   '<form class="actions" id="packForm"><input id="packCode" aria-label="Product barcode or SKU" placeholder="Barcode or SKU" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done"><button class="secondary">Verify</button></form>'+
   '<div id="packRows"></div><button id="packShip" class="primary">Review shipment</button></div>');
 const order=()=>orders[+$('#packOrder').value],counts=new Map(),code=$('#packCode'),history=[];
 let error='',index=0;
 function draw(msg){
   const lines=order().lines.filter(l=>l.qty>l.fulfilled);
   const needed=lines.reduce((n,l)=>n+l.qty-l.fulfilled,0);
   $('#packRows').innerHTML=opsTable(['SKU','Required','Verified'],lines.map(l=>[l.sku,l.qty-l.fulfilled,counts.get(l.id)||0]));
   $('#packMsg').textContent=fmt(history.length)+' / '+fmt(needed)+' verified · '+(error||msg);
   $('#packMsg').className=error?'red':'green';$('#packResolved').hidden=!error;
   $('#packUndo').disabled=!history.length||!!error;
   $('#packShip').disabled=!!error||!lines.every(l=>counts.get(l.id)===l.qty-l.fulfilled);
   $('#packCamera').disabled=!!error;
   code.value='';whFocusInput(code);
 }
 function scan(raw){
   if(error)return draw('');
   try{
     const line=packScan(order(),data.products,counts,raw.trim());
     history.push(line.id);draw(line.sku+' verified');whBeep();
   }catch(err){
     stopCamera();whBeep(true);error=err.message+' Valid scans kept. Remove the item and confirm.';draw('');
   }
 }
 $('#packReset').onclick=$('#packOrder').onchange=()=>{
   stopCamera();
   if(history.length&&!confirm('Clear verified scans for this order?')){$('#packOrder').value=String(index);return}
   index=+$('#packOrder').value;history.length=0;counts.clear();error='';draw('Ready');
 };
 $('#packUndo').onclick=()=>{
   if(error||!history.length)return;
   const id=history.pop();counts.set(id,counts.get(id)-1);draw('Last scan removed');
 };
 $('#packCamera').onclick=()=>{if(!error)startCamera(scan)};
 $('#itemStop').onclick=stopCamera;
 $('#packResolved').onclick=()=>{error='';draw('Continue scanning')};
 $('#packForm').onsubmit=e=>{e.preventDefault();scan(code.value)};
 $('#packShip').onclick=()=>{
   if(error||$('#packShip').disabled)return;
   stopCamera();fulfillModal(order(),false,true);
   for(const [id,n] of counts){const input=$('#form').elements.namedItem('q_'+id);input.value=n;input.readOnly=true}
 };
 draw('Ready');
}
async function opsRequest(payload){
 if(payload&&(cloud.pending||cloud.writing||cloud.blocked||!cloud.enabled))throw Error('Wait for cloud sync before reviewing.');
 const res=await fetch('/api/operations'+accountQuery,payload?{method:'POST',headers:cloudHeaders({'Content-Type':'application/json'}),body:JSON.stringify({...payload,revision:cloud.revision})}:{cache:'no-store'});
 const out=await res.json();if(!res.ok)throw Error(out.error);return out;
}
async function opsHistory(body){
 body.textContent='Loading history…';
 try{
 const result=await opsRequest();
 if(!body.isConnected||opsTab!=='history')return;
 body.innerHTML='<h2>Manager approval</h2><p>When enabled, each manager save waits for owner approval. A later company save makes pending requests stale. Ask the manager to resubmit stale requests.</p><button id="opsPolicy" class="secondary">'+(result.enabled?'Disable':'Enable')+' approval</button><div id="opsQueue"></div><h2>Audit log & automatic backups</h2><p>Last 100 saves · 20 restore points per company. Restore replaces all company records with the version before a save. The current version is backed up first.</p><div id="opsLog"></div>';
 const act=async(action,target,msg)=>{
  if(!confirm(msg))return;
  try{await opsRequest({action,target});location.reload()}catch(e){toast(e.message)}
 };
 $('#opsPolicy').onclick=()=>act('policy',!result.enabled,$('#opsPolicy').textContent+' for all manager saves in this company?');
 function entries(el,rows,queue){
  el.innerHTML=opsTable(['Revision','Time (IST)','User','Changes','Action'],rows.map(x=>[x.rev??x.base,new Date(x.stamp).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}),x.actor||'Owner',x.note||'', '']));
  el.querySelectorAll('tbody tr').forEach((tr,i)=>{
   const x=rows[i],cell=tr.lastChild;
   tr.children[3].style.cssText='white-space:normal;min-width:240px;overflow-wrap:anywhere';
   function button(label,action,id,msg){
    const b=document.createElement('button');b.className='secondary';b.textContent=label;b.onclick=()=>act(action,id,msg);cell.append(b);
   }
   if(queue){
    if(x.base===cloud.revision)button('Approve','approve',x.id,'Apply the complete manager save? '+x.note);else cell.textContent='Stale ';
    button('Reject','reject',x.id,'Discard this proposed change?');
   }else if(x.available){
    const undo=x.rev===cloud.revision&&x.note?.startsWith('Bulk');
    button(undo?'Undo upload':'Restore previous',undo?'undo':'restore',x.rev,'Restore ALL '+companyName()+' records to revision '+(x.rev-1)+'? This replaces all later changes, including stock, orders and contacts.');
   }
  });
 }
 entries($('#opsQueue'),result.queue,true);entries($('#opsLog'),result.history,false);
 }catch(e){body.textContent=e.message}
}
let opsTab='warehouse',installEvent;
if(typeof window!=='undefined')window.addEventListener?.('beforeinstallprompt',e=>{installEvent=e});
if(typeof navigator!=='undefined'&&navigator.serviceWorker)navigator.serviceWorker.register('/stock-sw.js').catch(()=>{});
function setupOperations(){
 const tabs=document.querySelectorAll('[data-ops]'),body=$('#opsBody');
 function open(tab){
  stopCamera();
  if(!whOpsAccess(tab))tab=Object.keys(opsLabels).find(whOpsAccess);
  opsTab=tab;
  for(const b of tabs)b.className=b.dataset.ops===tab?'primary':'secondary';
  if(tab==='history')return opsHistory(body);
  if(tab==='packing')return opsPacking(body);
  if(tab==='warehouse'||tab==='holds')return opsWarehouse(body,tab==='holds');
  if(tab==='install'){
   body.innerHTML='<h2>Install StockPilot</h2><p>Android or desktop Chrome · Open the browser menu and choose Install app or Add to Home screen.</p><p>iPhone · Open in Safari, tap Share and choose Add to Home Screen.</p><p>Use an internet connection to access shared inventory.</p>';
   if(installEvent){const b=document.createElement('button');b.className='primary';b.textContent='Install app';b.onclick=async()=>{await installEvent.prompt();installEvent=null;b.remove()};body.append(b)}
   return;
  }
  opsReport(body,tab);
 }
 for(const b of tabs)b.onclick=()=>open(b.dataset.ops);
 open(opsTab);
}
