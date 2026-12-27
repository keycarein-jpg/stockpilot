'use strict';

// The focused and full scanner share one draft. Nothing posts until final review.
const warehouseDraft={focused:false,reads:[],sound:false,where:'main',po:'',hold:false};
const whAllowed=action=>typeof canAction!=='function'||canAction(action);
const whPage=page=>typeof canPage!=='function'||canPage(page);
function whRequire(...actions){
 if(!actions.every(whAllowed))throw Error('This action is unavailable for your role.');
}
function whActor(){return cloud.actorName||cloud.role||'StockPilot'}
// Hardware scanners benefit from a focused field. Touch devices should not
// open their keyboards merely because a camera decoded a label.
function whTouchInput(){
 return !!window.matchMedia?.('(pointer: coarse), (max-width: 700px)')?.matches;
}
function whFocusInput(field=$('#scanCode'),select=false){
 if(!field||whTouchInput()||typeof stream!=='undefined'&&stream)return;
 if(select)field.select?.();
 else field.focus?.({preventScroll:true});
}
function whCameraButton(attrs){
 return '<button type="button" class="primary wh-camera-start" '+attrs+'>'+
   '<svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h3.2l1.6-2.5h6.4L16.8 6H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z"/><circle cx="12" cy="12.75" r="4"/></svg>Use camera</button>';
}
document.addEventListener('click',e=>{
 const button=e.target.closest?.('[data-act="camera"],#packCamera,#itemCamera');
 if(!button||!whTouchInput())return;
 const field=document.activeElement;
 if(field?.matches?.('input,textarea'))field.blur();
 const area=button.closest('.wh-mode,.scanner-panel,.wh-pack,.item-scanner');
 if(area?.getBoundingClientRect().top>70)area.scrollIntoView({block:'start'});
},true);
function enterWarehouseMode(type=''){
 if(!whPage('scan')||!whAllowed('stock'))return toast('Stock scanning is unavailable for your role.');
 if(type&&type!==bulk.type&&!changeScanType(type))return;
 warehouseDraft.focused=true;
 go('scan');whFocusInput();
}
function openBulkScanner(){
 if(!whPage('scan')||!whAllowed('stock'))return toast('Stock scanning is unavailable for your role.');
 warehouseDraft.focused=false;go('scan');whFocusInput();
}
function changeScanType(type){
 if(!['Stock in','Stock out','Customer return'].includes(type))return false;
 if(type===bulk.type)return true;
 if(bulk.rows.length&&!confirm('Keep these items and switch the whole batch to '+type+'?'))return false;
 bulk.type=type;
 Object.assign(warehouseDraft,{po:'',hold:false});
 bulk.reference='';bulk.party='';bulk.note='';
 return true;
}
function clearWarehouseReads(){
 warehouseDraft.reads=[];
 const result=$('#scanResult');if(result)result.innerHTML='';
 const undo=$('#whUndo');if(undo)undo.disabled=true;
}
function whAfter(before,qty){
 return before+(bulk.type==='Stock out'?-qty:bulk.type==='Customer return'&&warehouseDraft.hold?0:qty);
}
function whFeedback(message,p=null,row=null,error=false){
 const b=$('#scanResult');if(!b)return;
 const before=row?bulkLocation(p,row):0;
 b.innerHTML='<div class="wh-feedback '+(error?'wh-error':'wh-ok')+'">'+(p?productPhoto(p):'')+
   '<div><b>'+esc(message)+'</b>'+(p?'<span>'+esc(p.name)+' · '+esc(p.color||p.brand)+'</span>':'')+
   (row?'<span>'+fmt(row.qty)+' in batch · At location '+fmt(before)+' → '+fmt(whAfter(before,Number(row.qty)))+'</span>':'')+'</div></div>';
 const undo=$('#whUndo');if(undo)undo.disabled=!warehouseDraft.reads.length;
}
let whAudio;
function whBeep(error=false){
 if(!warehouseDraft.sound)return;
 try{
   whAudio??=new AudioContext();whAudio.resume().catch(()=>{});
   const oscillator=whAudio.createOscillator(),gain=whAudio.createGain();
   oscillator.frequency.value=error?230:920;
   const end=whAudio.currentTime+(error ? .2 : .09);
   gain.gain.value=.07;gain.gain.exponentialRampToValueAtTime(.0001,end);
   oscillator.connect(gain);gain.connect(whAudio.destination);oscillator.start();oscillator.stop(end);
 }catch{/* Visual status remains available when the browser blocks sound. */}
}
// Require the same label to leave the frame before counting it again.
function acceptCameraRead(state,code,now){
 if(!code){
   state.emptySince??=now;
   if(now-state.emptySince>=450)state.last='';
   return false;
 }
 state.emptySince=null;
 if(state.last===code)return false;
 state.last=code;return true;
}
function undoWarehouseScan(){
 const item=warehouseDraft.reads.pop();
 if(!item)return;
 const row=bulk.rows.find(r=>r.id===item.id);
 if(!row||row.qty!==item.qty||row.lot!==item.lot){clearWarehouseReads();return whFeedback('The row changed. Adjust its quantity directly.',null,null,true)}
 const p=bulkProduct(row.sku);
 if(item.created)bulk.rows=bulk.rows.filter(r=>r!==row);
 else Object.assign(row,item.before);
 updateBulk();whFeedback('Removed one scan · '+p.sku,p,item.created?null:row);whFocusInput();
}
function queueWarehouseScan(raw){
 whRequire('stock');
 const code=String(raw||'').trim();
 if(!code)throw Error('Enter a SKU or scan a barcode.');
 const matches=barcodeEntries().filter(x=>x.code===code),hit=matches[0],sku=data.products.find(x=>x.sku===code);
 const p=hit?.p||sku;
 if(!p)throw Error('Unknown barcode or SKU · '+code);
 if(matches.length>1||sku&&hit&&hit.p!==sku)throw Error('This code matches multiple products. Check barcode assignments.');
 const group=hit?.group?.number||'',warehouse=warehouseDraft.where;
 let lot=hit?.lot?.id||whToken(warehouse);
 if(hit?.lot&&(hit.lot.warehouseId||MAIN)!==warehouse)throw Error('Box belongs to '+whName(hit.lot.warehouseId||MAIN)+'. Change warehouse first.');
 if(group){
   const boxes=hit.group.boxes.filter(l=>(l.warehouseId||MAIN)===warehouse);
   if(!boxes.length)throw Error('This lot has no boxes in '+whName(warehouse)+'.');
   const existing=bulk.rows.find(r=>r.sku===p.sku&&r.group===group&&boxes.some(l=>l.id===r.lot));
   if(!existing&&boxes.length>1){
     const e=Error('Choose a box from lot '+group+' to add one unit.');
     e.boxChoices=boxes;throw e;
   }
   lot=existing?.lot||boxes[0].id;
 }
 const previous=bulk.rows.find(r=>r.sku===p.sku&&(r.lot||whToken(MAIN))===lot);
 const before=previous&&{qty:previous.qty,code:previous.code};
 if(previous&&!Number.isSafeInteger(Number(previous.qty)))throw Error('Fix the quantity for '+p.sku+' first.');
 const have=stockLocation(p,lot).qty;
 if(bulk.type==='Stock out'&&Number(previous?.qty||0)+1>have){
   const alt=p.lots.find(l=>l.qty>0&&l.id!==lot&&(l.warehouseId||MAIN)===warehouse);
   throw Error(p.sku+' · '+fmt(have)+' available at this location.'+(alt?' Scan box '+alt.box+' or check another location.':' Check the location and quantity.'));
 }
 if(warehouseDraft.po&&bulk.type==='Stock in'){
   const po=findPurchase(data,warehouseDraft.po);
   const remaining=po.lines.filter(l=>l.sku===p.sku).reduce((n,l)=>n+l.qty-l.fulfilled,0);
   if(remaining<=bulk.rows.filter(r=>r.sku===p.sku).reduce((n,r)=>n+Number(r.qty),0))throw Error(p.sku+' · No more units due on '+po.id+'.');
 }
 const row=queueLine(p,lot,1,hit?.code||'',group);
 warehouseDraft.reads.push({id:row.id,qty:row.qty,lot:row.lot,created:!previous,before});
 return {p,row};
}
function whChooseBox(choices){
 stopCamera();
 const controls=document.createElement('div');controls.className='actions wh-box-choices';
 for(const box of choices){
   const button=document.createElement('button');button.type='button';button.className='secondary';
   button.textContent=box.box+' · '+fmt(box.qty)+' units';
   button.onclick=()=>bulkFindBarcode(box.barcode);controls.append(button);
 }
 $('#scanResult').append(controls);
}
function whScanControls(){
 return '<div class="wh-scan-actions"><button class="secondary" type="button" data-wh="undo" id="whUndo" '+(warehouseDraft.reads.length?'':'disabled')+'>Undo last scan</button><label><input id="whSound" type="checkbox" '+(warehouseDraft.sound?'checked':'')+'> Sound</label></div>';
}
function poSelect(name,id='',supplier=''){
 if(!whPage('purchase')||!whAllowed('purchase'))return '<p class="note">Standalone receipt · Use Purchase orders for linked deliveries.</p>';
 const orders=data.orders.filter(o=>o.type==='purchase'&&!o.cancelled&&o.lines.some(l=>l.qty>l.fulfilled)&&(!supplier||o.contactId===supplier));
 return '<label class="field">Receipt type<select id="'+name+'" name="'+name+'"><option value="">Standalone receipt · no PO</option>'+
   orders.map(o=>'<option value="'+esc(o.id)+'" '+(o.id===id?'selected':'')+'>'+esc(o.id+' · '+o.contactName+' · '+whName(o.warehouseId)+' · '+fmt(o.lines.reduce((n,l)=>n+l.qty-l.fulfilled,0))+' due')+'</option>').join('')+'</select></label>';
}
function whReceiptOptions(){
 if(bulk.type==='Customer return')return '<label class="field">Return condition<select id="whReturn"><option value="restock">Restock · ready to sell</option><option value="hold" '+(warehouseDraft.hold?'selected':'')+'>Hold for inspection</option></select></label>';
 if(bulk.type==='Stock in')return poSelect('whPO',warehouseDraft.po);
 return '';
}
function whScanLocation(){
 return '<label class="field">Warehouse for new scans<select id="whWarehouse" '+(warehouseDraft.po?'disabled':'')+'>'+warehouseOptions(warehouseDraft.where)+'</select></label>';
}
function whSettings(){
 const order=data.orders.find(o=>o.id===warehouseDraft.po);
 return '<div class="wh-options">'+whReceiptOptions()+whScanLocation()+'</div>'+
   (order?'<p class="note">Only open items on '+esc(order.id)+' can be received. The order updates once when you confirm.</p>':'')+
   (warehouseDraft.hold?'<p class="note">These units stay off sale until released in Damage &amp; returns.</p>':'');
}
function whScanner(){
 return `<div class="wh-console">
   ${whCameraButton('data-act="camera"')}
   <div id="cameraArea" hidden><video id="scanVideo" autoplay playsinline muted></video><button type="button" class="secondary" data-act="camera-stop">Stop camera</button></div>
   <div id="scanResult" role="status" aria-atomic="true"></div>
   ${whScanControls()}
   <form id="scanLookup">
     <input id="scanCode" name="code" aria-label="Barcode or SKU" placeholder="Barcode or SKU" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" required>
     <button class="secondary" type="submit">Add to bill</button>
   </form>
   <div id="scanBill"></div>
 </div>`;
}
function whModePage(){
 cleanBulk();
 const t=bulkTotals(),isStockIn=bulk.type==='Stock in',hold=bulk.type==='Customer return'&&warehouseDraft.hold;
 const mode=isStockIn?warehouseDraft.po||'No PO':bulk.type==='Stock out'?'Dispatch':hold?'Hold for inspection':'Restock';
 return `<section class="wh-mode">
   <div class="wh-heading wh-title"><div><h2>Warehouse mode</h2><p>${esc(companyName())}</p></div>
    <strong id="whRunningUnits">${fmt(t.units)} ${t.units===1?'unit':'units'}</strong>
   </div>
   <div class="wh-tabs" role="group" aria-label="Movement">${['Stock in','Stock out','Customer return'].map(t=>'<button data-bulk="type" data-type="'+t+'" aria-pressed="'+(bulk.type===t)+'">'+t+'</button>').join('')}</div>
   <div class="wh-grid">
   <div class="panel wh-scan">
    <details class="wh-setup" ${whTouchInput()?'':'open'}>
     <summary><span>${esc(whName(warehouseDraft.where))}</span><strong>${esc(mode)}</strong></summary>
     ${whSettings()}
    </details>
    ${whScanner()}
    <details class="wh-details" ${bulk.reference||bulk.note||bulk.party?'open':''}><summary>Delivery reference and notes</summary>
    <label class="field">${isStockIn?'Invoice or delivery reference':'Order reference'}<input id="bulkRef" value="${esc(bulk.reference)}"></label>
    ${warehouseDraft.po?'':'<label class="field">Supplier or customer<input id="bulkParty" value="'+esc(bulk.party)+'"></label>'}
    <label class="field">Notes<input id="bulkNote" value="${esc(bulk.note)}"></label></details>
    <div class="actions wh-tools">${whPage('operations')&&whPage('sales')&&whAllowed('sales')?'<button class="secondary" data-wh="pack">Verify packing</button>':''}<button class="secondary" data-wh="bulk">Full batch editor</button></div>
   </div>
   <div class="panel wh-batch"><div class="wh-heading"><h2>Current batch</h2><button class="secondary" data-bulk="clear-batch">Clear batch</button></div>
    <div id="bulkRows">${whDraftRows()}</div>
    <div class="wh-post"><div id="bulkTotals">${fmt(t.skus)} ${t.skus===1?'SKU':'SKUs'} · ${fmt(t.units)} ${t.units===1?'unit':'units'}</div><button id="bulkCommit" class="primary" data-bulk="commit" ${t.lines?'':'disabled'}>${hold?'Hold for inspection':'Confirm '+bulk.type.toLowerCase()}</button></div>
   </div>
   </div>
 </section>`;
}
function whDraftRows(){
 if(!bulk.rows.length)return '<p class="wh-empty">No items scanned yet. Stock changes only after confirmation.</p>';
 return [...bulk.rows].reverse().map(r=>{
   const p=bulkProduct(r.sku),have=bulkLocation(p,r),after=whAfter(have,Number(r.qty||0)),key=esc(r.sku);
   return `<div class="wh-line" data-bulk-row="${r.id}">
   <div class="wh-item">${productPhoto(p)}<div><strong>${key}</strong><span>${esc(p.name)}</span></div><button class="mini" data-bulk="remove-row" data-row="${r.id}" aria-label="Remove ${key}">Remove</button></div>
   <select aria-label="Location for ${key}" data-bulk-location="${r.id}">${bulkLocationOptions(p,r)}</select>
   <div class="wh-math"><label>Qty <input class="bulk-qty" type="number" min="0" step="1" aria-label="Quantity for ${key}" data-bulk-qty="${r.id}" value="${esc(r.qty)}"></label><span>At location ${fmt(have)} → <b data-after="${r.id}" class="${after<0?'red':''}">${fmt(after)}</b></span></div></div>`;
 }).join('');
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-wh]');if(!b)return;
 switch(b.dataset.wh){
 case 'focus':enterWarehouseMode();break;
 case 'bulk':openBulkScanner();break;
 case 'undo':undoWarehouseScan();break;
 case 'pack':if(whPage('operations')&&whAllowed('sales')&&whAllowed('stock')){opsTab='packing';go('operations')}break;
 case 'reverse':reverseMovementModal(b.dataset.move);break;
 }
});
document.addEventListener('change',e=>{
 const el=e.target;
 if(el.id==='whSound'){warehouseDraft.sound=el.checked;if(el.checked)whBeep();return}
 if(!['whPO','whReturn','whWarehouse'].includes(el.id))return;
 if(el.id==='whReturn')warehouseDraft.hold=el.value==='hold';
 else if(el.id==='whWarehouse')warehouseDraft.where=el.value;
 else{
   const po=data.orders.find(o=>o.id===el.value);
   if(bulk.rows.length&&!confirm('Keep these items and change the receipt type? Review their locations before confirming.')){el.value=warehouseDraft.po;return}
   warehouseDraft.po=el.value;
   if(po){warehouseDraft.where=po.warehouseId;bulk.party=po.contactName}
   else bulk.party='';
 }
 stopCamera();render();whFocusInput();
});

// PO fulfillment and stock are written together on the same staged workspace.
function findPurchase(d,id){
 whRequire('purchase','stock');
 const po=d.orders.find(o=>o.type==='purchase'&&o.id===id);
 if(!po||po.cancelled)throw Error('This purchase order is no longer available.');
 return po;
}
function assertDeliveryReference(d,ref){
 const key=String(ref||'').trim().toLowerCase();if(!key)return;
 const order=d.orders.find(o=>o.type==='purchase'&&o.id.toLowerCase()===key);
 if(order)throw Error('Select '+order.id+' as the purchase order. Use the delivery note or invoice as reference.');
 const reversed=whReversed(d.moves);
 if(d.moves.some(m=>!reversed.has(m.moveId)&&(m.receiptRef||
   (m.type==='Stock in'&&String(m.batchId||'').startsWith('PO-')?m.reference:'')||'').trim().toLowerCase()===key)){
   throw Error('Receipt reference already posted. Check Stock movements before receiving again.');
 }
}
function receiptCheck(d,items,where,poId,ref,supplier=null){
 whRequire('stock');assertDeliveryReference(d,ref);
 if(!poId)return;
 const po=findPurchase(d,poId);
 if(po.warehouseId!==where)throw Error('Receive '+po.id+' in '+whName(po.warehouseId)+'.');
 if(supplier&&supplier.id!==po.contactId)throw Error('Choose the supplier on '+po.id+'.');
 const due=new Map();
 for(const line of po.lines)due.set(line.sku,(due.get(line.sku)||0)+line.qty-line.fulfilled);
 for(const item of items){
   const n=due.get(item.sku)||0;
   if(item.product||item.qty>n)throw Error(item.sku+' · '+fmt(n)+' still due on '+po.id+'. Check the quantity.');
   due.set(item.sku,n-item.qty);
 }
}
function confirmStandalone(d,items,where){
 const keys=new Set(items.map(item=>item.sku));
 const matching=[...d.orders,...(cloud.supplyOrders||[])].filter(o=>o.type==='purchase'&&!o.cancelled&&(!where||!o.warehouseId||o.warehouseId===where)&&
   o.lines.some(l=>l.fulfilled<l.qty&&keys.has(l.sku)));
 if(!matching.length)return;
 const names=whPage('purchase')?matching.slice(0,3).map(o=>o.id).join(', '):'an open purchase order';
 if(!confirm('Items also due on '+names+'. A standalone receipt adds stock without closing those orders. Continue only if this is a separate delivery.'))throw Error('Select the matching purchase order to receive against it.');
}
function confirmStandaloneIssue(d,items,ref){
 const keys=new Set(items.map(item=>item.sku)),key=String(ref||'').trim().toLowerCase();
 if(key&&d.orders.some(o=>o.type==='sales'&&o.id.toLowerCase()===key))throw Error('Use Ship on the sales order to update stock and the order together.');
 const reserved=[...d.orders,...(cloud.supplyOrders||[])].some(o=>o.type==='sales'&&!o.cancelled&&o.lines.some(l=>l.fulfilled<l.qty&&keys.has(l.sku)));
 if(reserved&&!confirm('These products also have sales orders waiting to ship. A standalone stock out leaves those orders open. Continue only for a separate dispatch.'))throw Error('Use Ship or Verify packing for a sales order.');
}
function recordReceipt(d,poId,ref,entries){
 const po=poId?findPurchase(d,poId):null;
 let sum=0;
 for(const m of entries){
   m.receiptRef=ref||'';
   if(!po)continue;
   if(m.warehouseId!==po.warehouseId)throw Error('Every line must use '+whName(po.warehouseId)+'.');
   let remaining=m.delta;const lines=[];
   for(const l of po.lines){
     if(l.sku!==m.sku||l.qty<=l.fulfilled)continue;
     const qty=Math.min(remaining,l.qty-l.fulfilled);
     l.fulfilled+=qty;remaining-=qty;lines.push({id:l.id,qty});sum+=qty;
     if(!remaining)break;
   }
   if(remaining)throw Error(m.sku+' exceeds the balance due on '+po.id+'.');
   Object.assign(m,{orderId:poId,orderLines:lines,contactId:po.contactId,party:po.contactName,reference:ref,note:[poId,m.note].filter(Boolean).join(' · ')});
 }
 if(po&&sum)po.events.push({date:new Date().toISOString(),type:'Stock in',qty:sum,reference:ref,batchId:entries[0].batchId});
}
function receiveReturn(p,loc,qty,hold,note='',barcode=''){
 whRequire('stock');
 if(!hold)return moveStock(p,loc,'Customer return',qty,note,barcode);
 if(!Number.isSafeInteger(qty)||qty<=0)throw Error('Enter a positive whole number for the return.');
 const {id,l}=stockLocation(p,loc);
 if(!data.warehouses.some(w=>w.id===id)||(!l&&loc&&loc!==whToken(id)))throw Error('Choose a valid return location.');
 const holdId=crypto.randomUUID(),date=new Date().toISOString();
 (data.holds??=[]).push({id:holdId,sku:p.sku,warehouse:id,kind:'Returned',reason:note||'Awaiting inspection',qty,date});
 log(p,p.stock,'Return for inspection',fmt(qty)+' on hold · '+(note||'Awaiting inspection'),whName(id)+' / Inspection',barcode||p.barcode);
 Object.assign(data.moves.at(-1),{moveId:crypto.randomUUID(),actor:whActor(),warehouseId:id,locationToken:whToken(id),heldQty:qty,holdId});
}
function whOrderProcess(order,fd,isReturn=false,verified=false){
 const purchase=order.type==='purchase',type=isReturn?'Customer return':purchase?'Stock in':'Stock out';
 whRequire('stock',purchase?'purchase':'sales');
 if(order.cancelled||purchase&&isReturn)throw Error('This order is unavailable.');
 const reference=String(fd.get('ref')||'').trim();
 if(purchase)assertDeliveryReference(data,reference);
 let sum=0,held=0;
 for(const line of order.lines){
   const qty=Number(fd.get('q_'+line.id)||0),max=isReturn?line.fulfilled-(line.returned||0):line.qty-line.fulfilled;
   if(!Number.isSafeInteger(qty)||qty<0||qty>max||verified&&qty!==max)throw Error('Check remaining quantity for '+line.sku+'.');
   if(!qty)continue;
   const p=data.products.find(x=>x.sku===line.sku),loc=fd.get('loc_'+line.id);
   if(!p||!loc||stockLocation(p,loc).id!==order.warehouseId)throw Error('Choose a valid location for '+line.sku+'.');
   const hold=isReturn&&fd.get('condition_'+line.id)==='hold',note=[order.id,reference].filter(Boolean).join(' · ');
   if(isReturn)receiveReturn(p,loc,qty,hold,note);
   else moveStock(p,loc,type,qty,note);
   const m=data.moves.at(-1);
   Object.assign(m,{batchId:order.id,orderId:order.id,orderLines:[{id:line.id,qty}],reference,party:order.contactName,packingVerified:verified});
   if(purchase)m.receiptRef=reference;
   if(isReturn)line.returned=(line.returned||0)+qty;else line.fulfilled+=qty;
   if(hold)held+=qty;
   sum+=qty;
 }
 if(!sum)throw Error('Enter at least one quantity.');
 order.events.push({date:new Date().toISOString(),type:held?type+' · '+held+' held for inspection':type,qty:sum,reference});
 return {sum,held};
}

// Every reversal is a new transaction. Original movements remain unchanged.
const whReversibleTypes=new Set(['Stock in','Stock out','Set quantity','Physical count','Customer return','Return for inspection','Opening stock']);
const whReversalSets=new WeakMap();
function whReversed(moves){
 const cached=whReversalSets.get(moves);
 if(cached?.size===moves.length)return cached.ids;
 const ids=new Set(moves.filter(m=>m.reversalOf).map(m=>m.reversalOf));
 whReversalSets.set(moves,{ids,size:moves.length});return ids;
}
function whCanReverse(m){
 return m?.moveId&&m.locationToken&&(m.delta||m.heldQty)&&whReversibleTypes.has(m.type)&&whAllowed('stock')&&
    (!m.orderId||whAllowed(m.orderId.startsWith('PO-')?'purchase':'sales'));
}
function movementReverseButton({m}){
 if(m.reversalOf)return '<span class="wh-muted">Correction</span>';
 if(!whCanReverse(m))return '<span class="wh-muted" title="No reversible stock movement at a verified location">—</span>';
 if(whReversed(data.moves).has(m.moveId))return '<span class="wh-muted">Reversed</span>';
 return '<button class="mini" data-wh="reverse" data-move="'+esc(m.moveId)+'">Reverse</button>';
}
function whReversalPlan(d,id){
 whRequire('stock');
 const i=d.moves.findIndex(m=>m.moveId===id),m=d.moves[i];
 if(!whCanReverse(m)||whReversed(d.moves).has(id))throw Error('Movement is unavailable or already reversed.');
 const p=d.products.find(x=>x.sku===m.sku);
 if(!p)throw Error('Product no longer available.');
 const loc=stockLocation(p,m.locationToken);
 if(loc.id!==m.warehouseId||(!loc.l&&m.locationToken!==whToken(loc.id))||!d.warehouses.some(w=>w.id===loc.id))throw Error('The original location has changed. Check the warehouse or box.');
 if(!Number.isSafeInteger(m.delta)||!Number.isSafeInteger(loc.qty-m.delta)||loc.qty<m.delta||!Number.isSafeInteger(p.stock-m.delta))throw Error('There is insufficient stock to reverse this entry.');
 if(!m.heldQty&&d.moves.slice(i+1).some(n=>n.sku===m.sku&&(['Physical count','Set quantity','Import','Edit'].includes(n.type))&&(!n.locationToken||n.locationToken===m.locationToken))){
   throw Error('A newer count changed this location. Review the current stock before correcting it.');
 }
 const hold=m.heldQty&&d.holds?.find(h=>h.id===m.holdId&&h.sku===p.sku&&h.qty===m.heldQty&&!h.resolved);
 if(m.heldQty&&!hold)throw Error('Inspection already resolved. Check Damage & returns.');
 const order=m.orderId&&d.orders.find(o=>o.id===m.orderId),changes=[];
 if(m.orderId){
   if(!order||order.cancelled||!m.orderLines?.length)throw Error('The linked order is unavailable.');
   whRequire(order.type==='purchase'?'purchase':'sales');
   const isReturn=!!m.heldQty||m.type==='Customer return';
   if(m.orderLines.reduce((s,line)=>s+line.qty,0)!==(m.heldQty||Math.abs(m.delta)))throw Error('Order quantity mismatch.');
   for(const part of m.orderLines){
     const line=order.lines.find(l=>l.id===part.id&&l.sku===p.sku);
     if(!line||!(part.qty>0)||!Number.isSafeInteger(part.qty)||(isReturn?(line.returned||0):line.fulfilled-(line.returned||0))<part.qty)throw Error('The order has changed. Reverse any related return first.');
     changes.push({line,field:isReturn?'returned':'fulfilled',qty:part.qty});
   }
 }
 return {m,p,loc,order,changes,hold};
}
function reverseMovement(id,reason){
 reason=String(reason||'').trim();
 if(!reason||reason.length>240)throw Error('Enter a correction reason (up to 240 characters).');
 businessTransaction(d=>{
   const {m,p,order,changes,hold}=whReversalPlan(d,id);
   const note='Reversed '+m.type+' · '+(m.batchId||m.moveId)+' · '+whActor()+' · '+reason;
   if(hold){
     hold.resolved='Reversed';hold.resolvedAt=new Date().toISOString();
     log(p,p.stock,'Reversal',note,m.lot,m.barcode);
     Object.assign(d.moves.at(-1),{moveId:crypto.randomUUID(),locationToken:m.locationToken,warehouseId:m.warehouseId,holdId:hold.id});
   }else moveStock(p,m.locationToken,m.delta<0?'Stock in':'Stock out',Math.abs(m.delta),note,m.barcode);
   const correction=d.moves.at(-1);
   Object.assign(correction,{type:'Reversal',batchId:'REV-'+crypto.randomUUID().slice(0,8).toUpperCase(),reversalOf:id,reason,actor:whActor(),reference:m.batchId||id,party:m.party||''});
   if(order){
     for(const {line,field,qty} of changes)line[field]-=qty;
     correction.orderId=order.id;
     order.events.push({date:correction.date,type:'Reversal · '+m.type,qty:m.heldQty||Math.abs(m.delta),reference:correction.batchId});
   }
 });
}
function reverseMovementModal(id){
 try{
   const {m,p,loc,order,hold}=whReversalPlan(data,id);
   const original=esc(m.batchId||m.moveId);
   const change=hold?fmt(hold.qty)+' units removed from inspection. Available stock stays unchanged.':
     'Available at this location · '+fmt(loc.qty)+' → '+fmt(loc.qty-m.delta);
   modal('Reverse stock movement','<p><strong>'+esc(p.sku+' · '+p.name)+'</strong></p><p>'+esc(m.type)+' · '+esc(m.lot)+' · '+original+'</p><p>'+change+'</p>'+
     (order?'<p>Also update the processed quantity on '+esc(order.id)+'.</p>':'')+
     '<label class="field">Reason for reversal<textarea name="reason" maxlength="240" required></textarea></label><p class="note">The original entry stays in Stock movements. This adds a separate correction.</p><p id="whReverseError" role="alert" class="red"></p>',fd=>{
      try{reverseMovement(id,fd.get('reason'));if($('#movementFilters'))filterMovements();else render();toast('Reversal recorded for '+p.sku+'.')}
      catch(e){$('#whReverseError').textContent=e.message;throw e}
     },'Confirm reversal');
 }catch(e){toast(e.message)}
}

function whAdjustModal(p,box=null){
 whRequire('stock');
 const types=box?['Stock out','Customer return','Stock in','Allocate existing stock','Set quantity']:['Stock in','Stock out','Customer return','Set quantity'];
 const initial=box?box.id:whToken(MAIN);
 const summary=box?esc(p.name)+' · '+fmt(box.qty)+' units in this box':'On hand · '+fmt(p.stock)+' units · '+fmt(unassigned(p))+' loose';
 modal(box?'Box stock — '+box.number+(box.box?' / '+box.box:''):'Adjust stock — '+p.sku,
   `<p>${summary}</p><div class="fields" style="margin-top:14px">
   ${box?'':'<label class="field wide">Stock location<select name="lot">'+locationOptions(p)+'</select></label>'}
   <label class="field">Movement<select name="type">${types.map(t=>'<option>'+t+'</option>').join('')}</select></label>
   <label class="field">Quantity<input type="number" name="qty" min="0" step="1" required ${box?'value="1"':''}></label>
   <label class="field wide" id="whAdjustReturn" hidden>Return condition<select name="condition"><option value="restock">Restock · ready to sell</option><option value="hold">Hold for inspection</option></select></label>
   <label class="field wide">Note<input name="note" placeholder="Order or return reference"></label></div>
   <p class="note" id="whAdjustPreview" role="status"></p><p id="whAdjustError" class="red" role="alert"></p>`,fd=>{
   try{
     const qty=Number(fd.get('qty')),type=fd.get('type'),loc=box?.id||fd.get('lot'),hold=type==='Customer return'&&fd.get('condition')==='hold',note=String(fd.get('note')||'').trim();
     if(type==='Stock out')confirmStandaloneIssue(data,[{sku:p.sku}],note);
     if(type==='Stock in'){
       assertDeliveryReference(data,note);
       confirmStandalone(data,[{sku:p.sku}],stockLocation(p,loc).id);
     }
     businessTransaction(d=>{
       const product=d.products.find(x=>x.sku===p.sku);
       if(!product||product.stock!==p.stock||stockLocation(product,loc).qty!==stockLocation(p,loc).qty)throw Error('Stock changed. Review this item again.');
       if(type==='Customer return')receiveReturn(product,loc,qty,hold,note);
       else moveStock(product,loc,type,qty,note);
     });
     render();toast(hold?'Return held for inspection.':'Stock updated.');
   }catch(err){$('#whAdjustError').textContent=err.message;throw err}
 },box?'Update box':'Update stock');
 const form=$('#form').elements;
 if(!form)return;
 const refresh=()=>{
   const type=form.type.value,hold=type==='Customer return'&&form.condition.value==='hold';
   const n=Number(form.qty.value),before=stockLocation(p,box?.id||form.lot?.value||initial).qty;
   const after=type==='Set quantity'?n:before+(hold?0:type==='Stock out'?-n:n);
   $('#whAdjustReturn').hidden=type!=='Customer return';
   form.qty.min=type==='Set quantity'?'0':'1';
   $('#whAdjustPreview').textContent=hold?'Held for inspection · saleable stock unchanged.':
    (form.qty.value!==''?'At this location · '+fmt(before)+' → '+fmt(after)+' units. ':'')+
    (type==='Stock in'?'Standalone receipt. Use Receive on the purchase order for a linked delivery.':'');
 };
 for(const name of ['type','lot','qty','condition'])if(form[name])form[name].oninput=refresh;
 refresh();
}
