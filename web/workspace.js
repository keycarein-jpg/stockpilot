'use strict';
// Preferences belong to the signed-in user and selected company, never to the stock record.
function deskKey(name){
 return 'stockpilot:desk:'+JSON.stringify([cloud.cacheScope||cacheSuffix,selectedAccount,name]);
}
function deskRead(name,fallback){
 try{return JSON.parse(localStorage.getItem(deskKey(name)))??fallback}catch{return fallback}
}
function deskSave(name,value){
 try{localStorage.setItem(deskKey(name),JSON.stringify(value));return true}
 catch{toast('Browser storage unavailable. This preference could not be saved.');return false}
}
const pageAllowed=k=>typeof canPage!=='function'||canPage(k);
const actionAllowed=k=>typeof canAction!=='function'||canAction(k);
const deskGroups=[
 ['Inventory',['inventory','alerts','lots','barcodes']],
 ['Stock & warehouse',['scan','warehouses','transfers','movements','operations']],
 ['Orders & contacts',['sales','purchase','contacts']],
 ['Insights & admin',['monitor','expenses','reports','integrations']]
];
const deskSymbols={
 home:'M3 10 12 3l9 7v11h-6v-7H9v7H3z',inventory:'M3 7 12 3l9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',
 scan:'M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5M7 9v6m3-6v6m4-6v6m3-6v6',
 orders:'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',more:'M4 6h16M4 12h16M4 18h16',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
 bell:'M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3zM10 20a2.5 2.5 0 0 0 4 0',
 star:'m12 3 2.7 5.7 6.3.8-4.6 4.4 1.2 6.3-5.6-3-5.6 3 1.2-6.3L3 9.5l6.3-.8z',
 plus:'M12 4v16M4 12h16',minus:'M4 12h16',right:'m9 6 6 6-6 6',settings:'M3 6h18M3 12h18M3 18h18M7 4v4m8 2v4m-6 2v4'
};
function deskIcon(key){
 return `<svg class="desk-ico" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${deskSymbols[key]||deskSymbols.right}"/></svg>`;
}
const deskNames={dashboard:'Overview',inventory:'All inventory',monitor:'AI Assistant',scan:'Bulk stock / scan',contacts:'Contacts',settings:'Settings',integrations:'Cloud & integrations'};
const deskName=k=>deskNames[k]||titles[k]?.[0]||'';
let deskReady=false,deskDialog,noticeQueue=[],orderView=null;
const deskGroupKeys=()=>deskGroups.flatMap(([,keys])=>keys);
function favourites(){
 const keys=deskRead('pinned',[]);
 return Array.isArray(keys)?keys.filter(k=>deskGroupKeys().includes(k)&&pageAllowed(k)):[];
}
function pinButton(k){
 const yes=favourites().includes(k);
 return `<button type="button" class="desk-pin" data-pin="${k}" aria-pressed="${yes}" aria-label="${yes?'Unpin':'Pin'} ${esc(deskName(k))}" title="${yes?'Unpin':'Pin to favourites'}">${deskIcon('star')}</button>`;
}
function paintPins(){
 const pins=favourites();
 $('#deskPins').innerHTML=pins.length?'<span>Favourites</span>'+pins.map(k=>`<div class="desk-row"><button data-jump="${k}" class="${k===view?'selected':''}">${deskIcon('star')}${esc(deskName(k))}</button>${pinButton(k)}</div>`).join(''):'';
 for(const b of document.querySelectorAll('#nav details [data-pin]'))b.outerHTML=pinButton(b.dataset.pin);
}
function deskInit(){
 const nav=$('#nav'),open=deskRead('expanded',['Inventory','Orders & contacts']);
 const pins=document.createElement('section');pins.id='deskPins';nav.append(pins);
 for(const [title,keys] of deskGroups){
  const area=document.createElement('details');
  area.className='desk-group';area.open=Array.isArray(open)&&open.includes(title);
  area.innerHTML=`<summary>${esc(title)}${deskIcon('right')}</summary>`;
  area.dataset.group=title;
  for(const key of keys){
   const node=nav.querySelector('[data-view="'+key+'"]');
   if(!node)continue;
   const row=document.createElement('div');row.className='desk-row';
   row.hidden=!pageAllowed(key);row.append(node);row.insertAdjacentHTML('beforeend',pinButton(key));area.append(row);
  }
  area.hidden=!keys.some(pageAllowed);nav.append(area);
  area.ontoggle=()=>deskSave('expanded',[...nav.querySelectorAll('details[open]')].map(d=>d.dataset.group));
 }
 $('main').insertAdjacentHTML('afterbegin',`<div id="deskBar">
  <button type="button" class="desk-find" data-task="find" aria-label="Search everywhere">${deskIcon('search')}<span>Search products, orders, pages…</span><kbd>Ctrl K</kbd></button>
  <button type="button" id="deskCompany" data-task="company" title="Switch company">${esc(companyName())}</button>
  <button type="button" class="desk-bell" data-task="notices" aria-label="Notifications">${deskIcon('bell')}<b id="noticeCount" hidden></b></button>
 </div>`);
 const exit=$('main header > button');
 if(exit){exit.id='deskExit';$('#deskBar').append(exit)}
 $('#deskBar').insertAdjacentHTML('afterend','<div id="phoneSync" role="status" hidden></div>');
 if(typeof mobileSyncStatus==='function')mobileSyncStatus();
 document.body.insertAdjacentHTML('beforeend','<div id="deskBottom" role="navigation" aria-label="Quick navigation"></div><dialog id="deskDialog" aria-labelledby="deskDialogTitle"></dialog>');
 deskDialog=$('#deskDialog');
 deskDialog.addEventListener('close',()=>{if(!deskDialog.open){if(deskDialog.dataset.panel==='lookup')stopCamera();deskDialog.replaceChildren();delete deskDialog.dataset.panel}});
 document.addEventListener('click',deskClick);
 document.addEventListener('keydown',e=>{
  if(e.target.matches('.alertline[data-open-item]')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.click();return}
  if(!document.querySelector('dialog[open]')&&((e.key.toLowerCase()==='k'&&(e.ctrlKey||e.metaKey))||(e.key==='/'&&!e.target.closest('input,select,textarea,[contenteditable]')))){
   e.preventDefault();openDeskSearch();
  }
 });
 deskReady=true;
 refreshQueue();
 setInterval(()=>{if(!document.hidden){refreshNotices();refreshQueue()}},60000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshNotices()});
}
function paintWorkspace(s){
 document.documentElement.dataset.focused=String(view==='scan'&&warehouseDraft.focused);
 if(view==='scan')paintScanBill();
 if(!deskReady)deskInit();
 const current=$('#nav .selected[data-view]')?.closest('details');
 if(current&&current.dataset.group!==$('#nav').dataset.currentGroup)current.open=true;
 $('#nav').dataset.currentGroup=current?.dataset.group||'';
 $('#appearanceLink').hidden=!pageAllowed('settings');
 $('#scanBtn').hidden=!pageAllowed('scan');
 $('#deskCompany').textContent=companyName();
 paintPins();paintBottom();refreshNotices(s);
 if(['sales','purchase'].includes(view))orderTools();
 document.getElementById('sp-navigation')?.remove();
 if(typeof spDesignSetup==='function')spDesignSetup();
 if(view==='dashboard'&&!document.querySelector('#content .sp-board')){
  const department=cloud.department;
  const labels={warehouse:'Warehouse',purchases:'Purchasing',sales:'Sales',accounts:'Accounts'};
  $('#heading').textContent=labels[department]?labels[department]+' overview':'Business overview';
  $('#subtitle').textContent=labels[department]?'Your tasks and stock across all warehouses.':'Active stock, outstanding orders and warehouse activity.';
  for(const el of document.querySelectorAll('.ov-wrap [data-act="view"]')){
   if(!pageAllowed(el.dataset.val))el.hidden=true;
  }
  for(const el of document.querySelectorAll('.ov-wrap [data-orders-pending]'))el.title='Open outstanding orders for the selected period';
  if(!pageAllowed('sales')&&!pageAllowed('purchase'))$('#ov-period').closest('.ov-heading').hidden=true;
  if(typeof setupOverviewLayout==='function')setupOverviewLayout();
 }
}
function paintBottom(){
 const orders=['sales','purchase'].some(pageAllowed);
 const list=[['dashboard','Home','home'],['inventory','Inventory','inventory'],...(pageAllowed('scan')?[['focus','Scan','scan']]:[]),...(orders?[['order-menu','Orders','orders']]:[]),['menu','More','more']];
 $('#deskBottom').innerHTML=list.map(([k,label,icon])=>`<button data-task="${k}" aria-current="${k===view||(view==='scan'&&k==='focus')||(['sales','purchase'].includes(view)&&k==='order-menu')?'page':'false'}">${deskIcon(icon)}${label}</button>`).join('');
}
function deskPanel(title,body,panel){
 if(deskDialog.dataset.panel==='lookup')stopCamera();
 deskDialog.dataset.panel=panel;
 deskDialog.scrollTop=0;
 deskDialog.innerHTML=`<div class="modalhead"><h2 id="deskDialogTitle">${esc(title)}</h2><button type="button" data-desk-close aria-label="Close" class="iconbtn">×</button></div>${body}`;
 if(!deskDialog.open){stopCamera();deskDialog.showModal()}
}
function deskMenu(orders=false){
 const group=(title,keys,pin=true)=>{
  const show=keys.filter(pageAllowed);
  return show.length?`<section class="desk-menu"><h3>${esc(title)}</h3>${show.map(k=>`<div class="desk-row"><button data-jump="${k}">${esc(deskName(k))}</button>${pin?pinButton(k):''}</div>`).join('')}</section>`:'';
 };
 const mobileTools=`<div class="phone-menu-tools">
  ${pageAllowed('settings')?'<button class="secondary" data-jump="settings">Settings</button>':''}
  <button class="secondary" data-task="phone-install">Add to home</button>
  ${$('#deskExit')?'<button class="secondary" data-task="phone-exit">Log out</button>':''}
 </div>`;
 deskPanel(orders?'Orders':'All pages',orders?group('Open orders & contacts',['sales','purchase','contacts']):mobileTools+group('Favourites',favourites())+deskGroups.map(([title,keys])=>group(title,keys)).join('')+'<div class="desk-only">'+group('Preferences',['settings'],false)+'</div>',orders?'orders':'menu');
}
function orderMatches(o,query){
 return [o.id,o.contactName,o.reference,...o.lines.flatMap(l=>[l.name,l.sku])].join(' ').toLowerCase().includes(query.toLowerCase());
}
function deskSearch(raw){
 const q=raw.trim().toLowerCase();
 const list=[];
 const add=(task,name,sub,ref='')=>list.push({task,name,sub,ref});
 for(const k of Object.keys(titles))if(pageAllowed(k)&&[deskName(k),...titles[k]].join(' ').toLowerCase().includes(q))add('jump',deskName(k),'Page',k);
 if(!q)return list;
 const skus=data.products.filter(p=>smartMatch(p,q)).sort((a,b)=>Number(b.sku.toLowerCase()===q)-Number(a.sku.toLowerCase()===q));
 for(const p of skus.slice(0,20))add('product',p.name,`${p.sku} · ${p.active===false?'Inactive · ':''}${fmt(availableQty(p))} available · ${fmt(p.stock)} on hand`,p.sku);
 for(const o of data.orders.filter(o=>pageAllowed(o.type)&&orderMatches(o,q)).reverse().slice(0,8))add('order',o.id+' · '+o.contactName,orderStatus(o)+' · '+o.date,o.id);
 if(pageAllowed('contacts'))for(const c of data.contacts.filter(c=>[c.name,c.phone,c.email,c.gstin].join(' ').toLowerCase().includes(q)).slice(0,8))add('contact',c.name,c.type+' · '+(c.phone||c.email||''),c.id);
 if(skus.length>20)add('matches','View all '+fmt(skus.length)+' matching products','All inventory',q);
 return list;
}
function openDeskSearch(){
 deskPanel('Search '+companyName(),'<button class="secondary lookup-entry" data-task="lookup">'+deskIcon('scan')+' Check stock with camera</button><input type="search" id="deskQuery" autofocus autocomplete="off" aria-label="Search products, contacts, orders or pages" placeholder="Product, SKU, barcode, order ID or page"><div id="deskResults"></div>','search');
 const field=$('#deskQuery'),box=$('#deskResults');
 function draw(){
  box.innerHTML=deskSearch(field.value).map(x=>`<button class="desk-result" data-search-type="${x.task}" data-ref="${esc(x.ref)}"><strong>${esc(x.name)}</strong><small>${esc(x.sub)}</small></button>`).join('')||'<p class="empty">No matches in this company.</p>';
 }
 field.oninput=draw;draw();field.focus();
 field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();box.querySelector('button')?.click()}else if(e.key==='ArrowDown'){e.preventDefault();box.querySelector('button')?.focus()}};
 box.onkeydown=e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();(e.key==='ArrowDown'?e.target.nextElementSibling:e.target.previousElementSibling||field)?.focus()}};
}
function openDeskResult(type,ref){
 if(type==='jump')return go(ref);
 if(type==='product')return openInventoryResult(ref);
 if(type==='matches'){go('inventory','all');invPrefs.mode='table';invFilters.search=ref;render();return}
 if(type==='order'){
  const order=data.orders.find(o=>o.id===ref);if(!order||!pageAllowed(order.type))return;
  go(order.type);const button=[...document.querySelectorAll('[data-business="order-view"]')].find(b=>b.dataset.id===ref);button?.click();
 }
 if(type==='contact'){
  go('contacts');const row=[...document.querySelectorAll('main tbody tr')][data.contacts.findIndex(c=>c.id===ref)];
  if(row){row.tabIndex=-1;row.classList.add('desk-highlight');row.focus();row.scrollIntoView({block:'center'})}
 }
}


function priorityDashboard(s){
 const department=cloud.department||'general';
 const sal=orderSummary('sales'),po=orderSummary('purchase');
 const holds=(data.holds||[]).filter(h=>!h.resolved);
 const tasks={
  plus:['Stock in','scan','plus'], minus:['Stock out','scan','minus'],focus:['Scan barcode','scan','scan'],
  add:['New product','inventory','inventory'],packing:['Verify packing','packing','orders'],
  returns:['Check returns','scan','inventory'],suggestions:['Plan purchases','monitor','orders'],
  newpo:['New purchase order','purchase','plus'],newso:['New sales order','sales','plus'],
  expenses:['Expenses','expenses','orders'],reports:['Reports','reports','inventory'],valuation:['Stock value','reports','orders'],
  history:['Stock history','movements','orders'], inventory:['Find a product','inventory','inventory'],alerts:['Stock alerts','alerts','bell']
 };
 const priority={
  general:['plus','minus','focus','add'],warehouse:['focus','packing','plus','minus','returns'],
  purchases:['suggestions','newpo','plus','alerts'],sales:['newso','packing','returns','inventory'],
  accounts:['expenses','valuation','reports','history']
 }[department]||[];
 const quick=[...new Set([...priority,'inventory','alerts','reports','history'])].filter(k=>pageAllowed(tasks[k][1])&&(k!=='add'||actionAllowed('products'))).slice(0,4);
 const cards=[
  ['stock','Available',fmt(s.units),fmt(s.all)+' active SKUs',''],
  ['out','Out of stock',fmt(s.out),'Unavailable SKUs','danger'],
  ['low','Low stock',fmt(s.low),'At or below reorder level','warn'],
  ['ship','To ship',fmt(sal.remaining),fmt(sal.pending)+' open sales order'+(sal.pending===1?'':'s'),''],
  ['receive','To receive',fmt(po.remaining),fmt(po.pending)+' open purchase order'+(po.pending===1?'':'s'),''],
  ['holds','On hold',fmt(holds.reduce((n,h)=>n+h.qty,0)),'Awaiting inspection','warn'],
  ['valuation','Stock at cost',money(data.products.reduce((a,p)=>a+p.stock*(p.costPrice||0),0)),'On hand · unpriced at ₹0',''],
  ['expenses','Expenses',money(data.expenses.reduce((a,e)=>a+e.paise,0)/100),'All recorded expenses','']
 ];
 const priorityOrder=({warehouse:['ship','receive','holds','stock'],purchases:['out','low','receive','stock'],sales:['ship','stock','out','low'],accounts:['valuation','expenses','receive','ship','stock']})[department]||['stock','out','low','ship'];
 const availableCards=cards.filter(([key])=>!({ship:'sales',receive:'purchase',holds:'scan',valuation:'reports',expenses:'expenses'}[key])||pageAllowed(({ship:'sales',receive:'purchase',holds:'scan',valuation:'reports',expenses:'expenses'})[key]));
 const keys=[...new Set([...priorityOrder,...cards.map(c=>c[0])])].map(k=>availableCards.find(c=>c[0]===k)).filter(Boolean).slice(0,4);
 const summary=[['On hand',s.onHand,'stock'],['Reserved',s.reserved,pageAllowed('sales')?'ship':'stock'],['Available',s.units,'stock'],['Incoming',s.incoming,pageAllowed('purchase')?'receive':'stock']];
 const work=[['ship','To ship',sal.pending,'sales'],['receive','To receive',po.pending,'purchase'],['holds','Inspect returns & damage',holds.length,'scan'],['alerts','Restock alerts',s.low+s.out,'alerts']].filter(([,,,page])=>pageAllowed(page));
 return `<section class="desk-priority" aria-label="Work overview">
   <div class="desk-stats">${keys.map(([key,label,number,sub,tone])=>`<button class="desk-stat ${tone}" data-task="${key}"><span>${label}${deskIcon('right')}</span><b>${number}</b><small>${sub}</small></button>`).join('')}</div>
   <div class="desk-stockline" aria-label="Active SKU balances">${summary.map(([name,n,key])=>`<button data-task="${key}">${name} <b>${fmt(n)}</b></button>`).join('')}</div>
   <div class="desk-quick">${quick.map((k,i)=>`<button data-task="${k}" class="${i?'secondary':'primary'}">${deskIcon(tasks[k][2])}${tasks[k][0]}</button>`).join('')}${quick.includes('focus')&&department==='general'?'<button class="secondary phone-check" data-task="lookup" aria-label="Check stock with camera">'+deskIcon('search')+'Check stock</button>':''}</div>
   <div class="desk-work"><strong>Pending work</strong>${work.map(([key,name,n])=>`<button class="inv-link" data-task="${key}">${name} <b>${fmt(n)}</b></button>`).join('')}<button class="inv-link" data-task="notices">All notifications</button></div>
 </section>`;
}
function resetOrderView(){orderView=null}
function outstanding(o){return !o.cancelled&&o.lines.some(l=>l.qty>l.fulfilled)}
function orderDateMatches(o,days,now=new Date()){
 if(!days)return true;
 const local=new Date(now.getTime()-now.getTimezoneOffset()*60000);
 const end=local.toISOString().slice(0,10);
 local.setUTCDate(local.getUTCDate()-days+1);
 return o.date>=local.toISOString().slice(0,10)&&o.date<=end;
}
function jumpOrders(type,pending=true,days=0){
 if(!pageAllowed(type))return;
 go(type);
 orderView={pending,days,q:'',valid:!pending};
 orderTools();
}
function orderTools(){
 const table=$('#content .tablewrap table');
 if(!table)return;
 const entries=data.orders.filter(o=>o.type===view).reverse(),rows=[...table.querySelectorAll('tbody tr')];
 const wrap=table.closest('.tablewrap');
 $('#orderTools')?.remove();
 const prefs=orderView??={pending:false,days:0,q:''};
 wrap.insertAdjacentHTML('beforebegin',`<div id="orderTools">
  <input type="search" aria-label="Search orders" placeholder="Order, contact, SKU…" value="${esc(prefs.q)}">
  <select aria-label="Order status"><option value="">All statuses</option><option value="valid">Exclude cancelled</option><option value="open">Open &amp; partial</option></select>
  <select aria-label="Order period"><option value="0">All dates</option><option value="1">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select>
  <span role="status"></span></div>`);
 const root=$('#orderTools'),q=root.querySelector('input'),[state,period]=root.querySelectorAll('select');
 state.value=prefs.pending?'open':prefs.valid?'valid':'';period.value=String(prefs.days);
 const draw=()=>{
  prefs.q=q.value;prefs.pending=state.value==='open';prefs.valid=state.value==='valid';prefs.days=Number(period.value);
  const items=rows.map((row,i)=>({row,o:entries[i]})).filter(x=>x.o);
  if(prefs.pending)items.sort((a,b)=>a.o.date.localeCompare(b.o.date));
  let n=0;
  for(const {row,o} of items){
   row.hidden=!!((prefs.pending&&!outstanding(o))||!orderDateMatches(o,prefs.days)||(prefs.valid&&o.cancelled)||!orderMatches(o,q.value.trim()));
   if(!row.hidden)n++;
   row.parentElement.append(row);
  }
  root.querySelector('span').textContent=n?fmt(n)+(n===1?' order':' orders')+(prefs.pending?' · oldest first':''):'No matching orders';
 };
 q.oninput=state.onchange=period.onchange=draw;draw();
}
function deadPeriod(){
 const n=Number(deskRead('age',90));return [30,60,90,180].includes(n)?n:90;
}
function noticeList(s,now=Date.now()){
 const notes=[];
 const add=(type,title,body,token)=>notes.push({type,title,body,id:JSON.stringify([type,token])});
 const alertKey=st=>data.products.filter(p=>p.active!==false&&status(p)===st).map(p=>[p.sku,availableQty(p)]);
 if(s.out)add('out',fmt(s.out)+' out of stock','Active SKUs with no units available to sell.',alertKey('out'));
 if(s.low)add('low',fmt(s.low)+' low stock','Review available stock against reorder levels.',alertKey('low'));
 const approvals=noticeQueue.filter(q=>q.base===cloud.revision);
 if(approvals.length&&cloud.role==='owner')add('approvals',fmt(approvals.length)+' pending approval'+(approvals.length===1?'':'s'),'Review proposed changes before they affect stock.',approvals.map(q=>q.id));
 if(pageAllowed('operations')&&actionAllowed('reports')){
  const days=deadPeriod();
  const active=new Set(data.products.filter(p=>p.active!==false).map(p=>p.sku));
  const aged=opsReports(data,days,now).aging.filter(row=>active.has(row[0])&&typeof row[4]==='number'&&row[4]>=days);
  if(aged.length)add('aging',fmt(aged.length)+' slow-moving SKUs','No recorded stock out for '+days+' days or more. Review dead stock.',[days,aged.map(r=>r[0])]);
 }
 if(actionAllowed('stock')){
  const held=(data.holds||[]).filter(h=>!h.resolved);
  if(held.length)add('holds',fmt(held.length)+' items on hold','Review returned or damaged stock before release.',held.map(h=>h.id));
 }
 for(const [type,task,label] of [['sales','ship','to ship'],['purchase','receive','to receive']]){
  if(!pageAllowed(type))continue;
  const open=data.orders.filter(o=>o.type===type&&outstanding(o));
  if(open.length)add(task,fmt(open.length)+' orders '+label,fmt(orderSummary(type).remaining)+' units outstanding. Oldest orders first.',open.map(o=>[o.id,o.lines.map(l=>l.fulfilled)]));
 }
 if(cloud.blocked||cloud.pending&&!cloud.writing)add('sync','Unsynced changes',cloud.message||'Review cloud status before leaving.',cloud.revision);
 return notes;
}
// Store a compact read marker, never product names or transaction data.
function noticeMarker(id){
 let n=0;
 for(let i=0;i<id.length;i++)n=(Math.imul(n,31)+id.charCodeAt(i))>>>0;
 return n;
}
function refreshNotices(s=stats()){
 if(!deskReady)return;
 const list=noticeList(s),seen=deskRead('seen',[]),count=list.filter(it=>!seen.includes(noticeMarker(it.id))).length;
 const badge=$('#noticeCount');badge.hidden=!count;badge.textContent=count||'';
 badge.parentElement.setAttribute('aria-label','Notifications · '+count+' unread');
 if(deskDialog.open&&deskDialog.dataset.panel==='notices')showNotices(list);
}
async function refreshQueue(){
 if(cloud.role!=='owner'||!cloud.ready)return;
 try{noticeQueue=(await opsRequest()).queue||[];refreshNotices()}catch{/* A transient error must not clear existing notifications. */}
}
function showNotices(list=noticeList(stats())){
 const seen=deskRead('seen',[]);
 const age=actionAllowed('reports')?`<label>Dead stock after <select id="deskAge">${[30,60,90,180].map(n=>`<option value="${n}" ${n===deadPeriod()?'selected':''}>${n} days</option>`).join('')}</select></label>`:'';
 deskPanel('Notifications',`<div class="desk-notice-controls">${age}<button class="inv-link" data-task="read">Mark all read</button></div>
  ${list.map(x=>`<button class="desk-result" data-task="${x.type}" data-notice="${noticeMarker(x.id)}" data-unread="${!seen.includes(noticeMarker(x.id))}"><strong>${esc(x.title)}</strong><small>${esc(x.body)}</small></button>`).join('')||'<p class="empty">Nothing needs your attention.</p>'}`,'notices');
 if($('#deskAge'))$('#deskAge').onchange=e=>{deskSave('age',Number(e.target.value));refreshNotices()};
}
function deskClick(e){
 const btn=e.target.closest('button');
 if(!btn)return;
 const d=btn.dataset;
 if(d.pin){
  const pins=favourites();
  deskSave('pinned',pins.includes(d.pin)?pins.filter(k=>k!==d.pin):[...pins,d.pin]);paintPins();
  if(deskDialog.open)deskMenu(deskDialog.dataset.panel==='orders');return;
 }
 if(d.ordersPending||d.ordersList)return jumpOrders(d.ordersPending||d.ordersList,!!d.ordersPending,overviewDays);
 if(d.task==='read'){deskSave('seen',noticeList(stats()).map(x=>noticeMarker(x.id)));refreshNotices();return}
 if(d.notice){deskSave('seen',[...new Set([...deskRead('seen',[]),Number(d.notice)])].slice(-100));refreshNotices()}
 if(d.task==='lookup')return openStockLookup();
 if(d.task==='phone-install')return showInstallHelp();
 if(d.deskClose!==undefined||d.searchType||d.task||d.jump)deskDialog.close();
 if(d.searchType)return openDeskResult(d.searchType,d.ref);
 if(d.jump)return go(d.jump);
 if(!d.task)return;
 switch(d.task){
 case 'phone-exit':return $('#deskExit')?.click();
 case 'find':return openDeskSearch();
 case 'company':return openAccounts();
 case 'notices':showNotices();refreshQueue();return;
 case 'menu':return deskMenu();
 case 'order-menu':return deskMenu(true);
 case 'plus':case 'minus':case 'focus':return enterWarehouseMode(({plus:'Stock in',minus:'Stock out'})[d.task]||'');
 case 'add':return productModal();
 case 'newpo':case 'newso':return orderModal(d.task==='newpo'?'purchase':'sales');
 case 'stock':go('inventory','all');itemState='active';invPrefs.mode='table';render();return;
 case 'ship':case 'receive':return jumpOrders(d.task==='ship'?'sales':'purchase');
 case 'out':case 'low':return go('alerts',d.task);
 case 'alerts':return go('alerts','all');
 case 'suggestions':go('monitor');$('#planFilter').value='Purchase suggestions';$('#planFilter').oninput();$('#planFilter').focus();return;
 case 'history':return go('movements');
 case 'sync':return pageAllowed('integrations')?go('integrations'):toast(cloud.message);
 case 'aging':case 'valuation':case 'approvals':case 'holds':case 'packing':case 'returns':
  opsTab=({approvals:'history',returns:'holds'})[d.task]||d.task;
  go('operations');
  if(d.task==='aging'&&$('#opsDays')){$('#opsDays').value=String(deadPeriod());$('#opsDays').onchange()}
  return;
 default:if(Object.hasOwn(titles,d.task))go(d.task);
 }
}
function reviewInventoryFile(details,moves,apply){
 const revision=cloud.revision,initial=data;
 const rows=moves.map(m=>`<tr><td>${esc(m.sku)}</td><td>${fmt(m.after-m.delta)}</td><td class="${m.delta<0?'red':'green'}">${m.delta>0?'+':''}${fmt(m.delta)}</td><td><b>${fmt(m.after)}</b></td></tr>`).join('');
 deskPanel('Review inventory import',`<p>${details.map(esc).join('<br>')}</p>${rows?`<p><b>Replace stock totals.</b> Each filled stock cell sets the new on-hand quantity. Blank stock cells keep the current count.</p><div class="tablewrap"><table><thead><tr><th>SKU</th><th>Before</th><th>Change</th><th>After</th></tr></thead><tbody>${rows}</tbody></table></div>`:'<p>Stock quantities will stay the same.</p>'}<p role="alert" class="red"></p><div class="modalactions"><button class="secondary" data-desk-close>Cancel</button><button class="primary" id="applyInventoryFile">${rows?'Apply stock totals':'Update products'}</button></div>`,'import');
 $('#applyInventoryFile').onclick=()=>{
  try{
   if(initial!==data||revision!==cloud.revision)throw Error('Inventory changed. Close and upload the sheet again to recalculate.');
   apply();deskDialog.close();
  }catch(error){deskDialog.querySelector('[role=alert]').textContent=error.message}
 };
}
