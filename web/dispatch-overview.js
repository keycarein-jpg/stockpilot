'use strict';

// Dashboard shortcuts delegate to the existing stock lookup and review flows.
// A dashboard render never selects a warehouse or starts a scanner.
function spDispatchTools(){
 const stock=pageAllowed('scan')&&actionAllowed('stock');
 const metrics=stats();
 const today=stock&&spDailySeries(data.moves,1)[0];
 const paths={
  plus:'M12 2v13m-5-5 5 5 5-5 M3 14v5q0 2 2 2h14q2 0 2-2v-5',
  minus:'M12 15V2m-5 5 5-5 5 5 M3 14v5q0 2 2 2h14q2 0 2-2v-5',
  holds:'M8 3 2 9l6 6M2 9h13a6 6 0 0 1 0 12h-3'
 };
 const actions=[];
 if(stock){
  actions.push(['plus','Stock in',fmt(today.in)+' units in today'],['minus','Stock out',fmt(today.out)+' units out today']);
  if(pageAllowed('operations')){
   const held=(data.holds||[]).filter(h=>!h.resolved).reduce((sum,h)=>sum+h.qty,0);
   actions.push(['holds','Damage & returns',fmt(held)+' units on hold']);
  }
 }
 const balances=[
  ['On hand',metrics.onHand,'stock'],['Reserved',metrics.reserved,pageAllowed('sales')?'ship':'stock'],
  ['Available',metrics.units,'stock'],['Low stock',metrics.low,'low'],['Out of stock',metrics.out,'out']
 ];
 return `<section class="spw spw-tools" aria-label="Warehouse shortcuts">
  <div class="spw-banner">
   <div class="spw-lookup">
    <div aria-hidden="true" class="spw-barcode"><i></i></div>
    <div><h2>Scan a product</h2><p>Check stock by SKU, box or lot.</p>
    <button class="spw-scan" type="button" data-task="lookup">${deskIcon('scan')}Open scanner</button></div>
   </div>
   ${actions.length?`<div class="spw-actions">${actions.map(([task,title,detail])=>
    `<button type="button" data-task="${task}"><span><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.8"><path d="${paths[task]}"/></svg>${deskIcon('right')}</span>
    <strong>${title}</strong><small>${detail}</small></button>`).join('')}</div>`:''}
  </div>
  <div class="spw-balances" aria-label="Active SKU balances across all warehouses">${balances.map(([name,n,task],i)=>
   `<button type="button" data-task="${task}"><span>${name}</span><strong>${fmt(n)}</strong> <small>${i>2?'SKUs':'units'}</small></button>`).join('')}</div>
 </section>`;
}

function spDispatchOrders(type,query=''){
 if(!['sales','purchase'].includes(type)||!pageAllowed(type)||!actionAllowed(type))return [];
 return data.orders.filter(o=>o.type===type&&outstanding(o)&&(!query||orderMatches(o,query)))
  .sort((a,b)=>String(a.date).localeCompare(String(b.date)));
}

function spDispatchRows(type,query='',page=0){
 const sales=type==='sales',orders=spDispatchOrders(type,query),size=4;
 const start=Math.max(0,Math.min(page*size,Math.floor((orders.length-1)/size)*size));
 if(!orders.length)return '<div class="spw-empty" role="status">'+(query?'No matches. Try another order, contact or SKU.':sales?'No orders waiting for dispatch.':'No outstanding purchase orders.')+'</div>';
 // Processed units come from fulfilments. Scans in progress are not shipments.
 const rows=orders.slice(start,start+size).map(o=>{
  const total=o.lines.reduce((sum,l)=>sum+l.qty,0),done=o.lines.reduce((sum,l)=>sum+l.fulfilled,0);
  const name=data.contacts.find(c=>c.id===o.contactId)?.name||o.contactName;
  return `<button type="button" class="spw-line" data-business="order-view" data-id="${esc(o.id)}">
   <span><b>${esc(o.id)}</b><small>${esc(o.date)}</small></span>
   <span>${esc(name)}<small>${esc(whName(o.warehouseId))}</small></span>
   <span>${fmt(total-done)}<small> left</small></span>
   <span class="spw-progress"><i><i style="width:${100*done/total}%"></i></i>${fmt(done)}/${fmt(total)}</span>
   <span><b class="spw-status ${done?'spw-partial':''}">${done?'Partial':'Open'}</b></span>${deskIcon('right')}
  </button>`;
 }).join('');
 return `<div class="spw-line spw-columns"><span>Order</span><span>${sales?'Customer':'Supplier'}</span><span>Pending</span><span>${sales?'Shipped':'Received'}</span><span>Status</span></div>
  ${rows}<div class="spw-pages"><small role="status">${fmt(start+1)}–${fmt(Math.min(start+size,orders.length))} of ${fmt(orders.length)} orders</small>
   <button type="button" aria-label="Previous orders" data-spw-page="-1" ${!start?'disabled':''}>${deskIcon('right')}</button>
   <button type="button" aria-label="Next orders" data-spw-page="1" ${start+size>=orders.length?'disabled':''}>${deskIcon('right')}</button></div>`;
}

function spDispatchQueue(types){
 const canPack=types.includes('sales')&&actionAllowed('stock')&&pageAllowed('packing')&&pageAllowed('operations');
 return `<section class="spw spw-queue">
  <div class="spw-heading"><h2>Order queue</h2>
   ${canPack?'<button type="button" class="spw-pack" data-task="packing">'+deskIcon('scan')+'Verify packing</button>':''}
  </div>
  <div class="spw-toolbar">
   ${types.map((type,i)=>`<button type="button" data-spw-tab="${type}" aria-pressed="${!i}">${type==='sales'?'To dispatch':'To receive'} <b>${fmt(orderSummary(type).pending)}</b></button>`).join('')}
   <input type="search" data-spw-search aria-label="Filter pending orders" placeholder="Order, contact or SKU">
  </div>
  <div class="spw-table">${spDispatchRows(types[0])}</div>
  <button class="spw-all" type="button" data-task="${types[0]==='sales'?'ship':'receive'}">View pending orders ${deskIcon('right')}</button>
 </section>`;
}

function spBindDispatch(root){
 const q=root.querySelector('.spw-queue');
 if(!q)return;
 const tabs=q.querySelectorAll('[data-spw-tab]'),search=q.querySelector('[data-spw-search]'),table=q.querySelector('.spw-table');
 let type=tabs[0].dataset.spwTab,page=0;
 function draw(){
  table.innerHTML=spDispatchRows(type,search.value.trim(),page);
 }
 for(const tab of tabs)tab.onclick=()=>{
  type=tab.dataset.spwTab;
  for(const t of tabs)t.setAttribute('aria-pressed',String(t===tab));
  q.querySelector('.spw-all').dataset.task=type==='sales'?'ship':'receive';
  page=0;search.value='';draw();
 };
 search.oninput=()=>{page=0;draw()};
 table.onclick=e=>{
  const b=e.target.closest('[data-spw-page]');
  if(!b||b.disabled)return;
  page+=Number(b.dataset.spwPage);draw();
  const buttons=[...table.querySelectorAll('[data-spw-page]:enabled')];
  (buttons.find(n=>n.dataset.spwPage===b.dataset.spwPage)||buttons[0])?.focus({preventScroll:true});
 };
}

function spDispatchLog(){
 const moves=data.moves.slice(-4).reverse();
 const products=new Map(data.products.map(p=>[p.sku,p]));
 return `<section class="spw spw-log"><div class="spw-heading"><h2>Recent activity</h2><button type="button" data-task="history">View all ${deskIcon('right')}</button></div>
  ${moves.map(m=>{
   const stamp=movementTime(m.date),name=String(products.get(m.sku)?.name||'');
   const meta=[m.type,m.actor,stamp&&stamp.slice(8,10)+'/'+stamp.slice(5,7)+' '+stamp.slice(11,16)+' IST'].filter(Boolean);
   return `<div class="spw-event ${m.delta>0?'spw-in':m.delta<0?'spw-out':'spw-neutral'}">
    <span>${deskIcon(m.delta?'right':'inventory')}</span><div><b>${esc(m.sku)}</b>${name.startsWith(m.sku)?esc(name.slice(m.sku.length)):name?' · '+esc(name):''}<small>${meta.map(esc).join(' · ')}</small></div>
    <strong>${m.delta>0?'+':''}${fmt(m.delta)}</strong></div>`;
  }).join('')||'<div class="spw-empty">No stock movements recorded yet.</div>'}
 </section>`;
}

function spDispatchPanels(){
 if(!pageAllowed('dashboard')||!pageAllowed('inventory'))return [];
 const types=['sales','purchase'].filter(t=>pageAllowed(t)&&actionAllowed(t));
 const panels=[{id:'dispatchTools',label:'Warehouse shortcuts',span:12,html:spDispatchTools()}];
 if(types.length)panels.push({id:'dispatchQueue',label:'Order queue',span:8,html:spDispatchQueue(types)});
 if(pageAllowed('movements'))panels.push({id:'dispatchLog',label:'Warehouse activity',span:types.length?4:12,html:spDispatchLog()});
 return panels;
}
