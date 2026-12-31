'use strict';
const $=s=>document.querySelector(s), fmt=n=>Number(n||0).toLocaleString('en-IN'), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const seed=[['SD-X6 Spectra','DEMO-X6','SD-X6','Stellar Drive','FBA',12,42,88,580,80,7,8],['SD-X5 QuadCam Pro','DEMO-X5','SD-X5','Stellar Drive','FBA',0,28,78,460,140,7,8],['SD-01 Nano','DEMO-NANO','SD-01','Stellar Drive','FBM',64,75,92,890,0,3,12],['Alcantara Key Cover – Green','DEMO-ALC','KZ-ALC-GR','KEYZONE','FBA',0,19,71,310,120,6,6],['Royal Leather – Burgundy','DEMO-RL','KZ-RL-BG','KEYZONE','FBM',5,24,82,410,0,4,8],['iSmart Key Box','DEMO-IS','KC-IS','KeyCare','FBM',18,11,58,175,0,5,4],['Nebula Prism – Oud Ruby','DEMO-NP','NB-PR-OR','Nebula','FBA',44,20,69,245,0,5,5],['XC-145 Signature GT','DEMO-XC','SD-XC145','Stellar Drive','FBA',29,38,85,380,0,4,6]].map(([name,asin,sku,brand,channel,stock,orders,bb,views,oosViews,lead,safety])=>({name,asin,sku,brand,channel,stock,orders,bb,views,oosViews,lead,safety,units:orders}));
let data=isMainAccount ? {products:seed,moves:[],demo:true} : {products:[],moves:[],demo:false};
function migrate(d){for(const p of d.products){if(p.monthlySales===undefined)p.monthlySales=d.demo?p.units*2:null;if(typeof p.barcode!=='string')p.barcode='';if(!Array.isArray(p.lots))p.lots=[];}return d;}normalizeWorkspace(migrate(data));fillWarehouseCodes(data);let view='dashboard',query='';
function save(){checkWorkspace(data);storeWorkspace(data)}
function toast(msg){let t=$('#toast');t.textContent=msg;t.style.display='block';clearTimeout(window.ti);window.ti=setTimeout(()=>t.style.display='none',4000)}
function parseStockAlert(value){
 const raw=String(value??'').trim();
 if(!raw||raw.toLowerCase()==='auto')return null;
 if(!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw)))throw Error('Stock Alert Qty must be a whole number (0 or more) or Auto.');
 return Number(raw);
}
// Physical quantities stay untouched when selling or purchasing on credit.
// Open orders reserve or forecast units until their lines are fulfilled.
let supplyCache=null;
function supplySnapshot(){
 const orders=data.orders||[],extra=typeof cloud!=='undefined'&&cloud.supplyOrders;
 if(supplyCache?.orders===orders&&supplyCache.extra===extra)return supplyCache.bySku;
 const bySku=new Map();
 for(const order of [...orders,...(extra||[])]){
  if(order.cancelled||!['purchase','sales'].includes(order.type))continue;
  for(const line of order.lines||[]){
   const entry=bySku.get(line.sku)||{incoming:0,reserved:0};
   entry[order.type==='purchase'?'incoming':'reserved']+=Math.max(0,line.qty-(line.fulfilled||0));
   bySku.set(line.sku,entry);
  }
 }
 supplyCache={orders,extra,bySku};return bySku;
}
function committedQty(p){return supplySnapshot().get(p.sku)?.reserved||0}
function incomingQty(p){return supplySnapshot().get(p.sku)?.incoming||0}
function availableQty(p){return Math.max(0,p.stock-committedQty(p))}
const reorder=p=>p.stockAlert??Math.ceil(Math.max(0,p.monthlySales==null?(p.units||0)/15:p.monthlySales/30)*(p.lead??7)+(p.safety??5));
const status=p=>availableQty(p)===0?'out':availableQty(p)<=reorder(p)?'low':'in',eligible=p=>p.orders>=5&&p.bb>30;
const badge=p=>'<span class="badge '+({out:'red',low:'orange',in:'green'}[status(p)])+'">'+({out:'Out of stock',low:'Low stock',in:'In stock'}[status(p)])+'</span>';
const stats=()=>{
 const ps=data.products.filter(p=>p.active!==false), eligiblePs=ps.filter(eligible),known=eligiblePs.length>0&&eligiblePs.every(p=>p.views!=null&&p.oosViews!=null);
 const sum=f=>ps.reduce((n,p)=>n+f(p),0);
 const views=eligiblePs.reduce((s,p)=>s+(p.views||0),0),oos=eligiblePs.reduce((s,p)=>s+(p.oosViews||0),0);
 return {all:ps.length,out:ps.filter(p=>status(p)==='out').length,low:ps.filter(p=>status(p)==='low').length,units:sum(availableQty),onHand:sum(p=>p.stock),incoming:sum(incomingQty),reserved:sum(committedQty),eligible:eligiblePs.length,rate:known&&views>0?oos/views*100:null,views,oos};
};
const titles={expenses:['Company expenses','Track spending and review payments by category.'],settings:['Appearance','Your changes are visible here before you save them to this workspace.'],dashboard:['Business overview','Stock, orders and activity across all warehouses.'],inventory:['Manage All Inventory','Search and manage every SKU and ASIN.'],alerts:['Stock alerts','Prioritize out-of-stock and low-stock items.'],lots:['Boxes & lots','Assign quantities to physical boxes, lot numbers and barcode labels.'],operations:['Operations','Inventory control, warehouse tasks and reports'],monitor:['AI Assistant','Stock monitoring and purchase planning'],barcodes:['Barcode Generator','Create Code 128 labels without changing inventory or stock.'],scan:['Bulk stock transactions','Scan or select multiple products and process stock movements together.'],movements:['Stock movements','Track every stock adjustment across your products.'],reports:['Reports & backup','Import, export and protect your inventory records.'],contacts:['Customers & suppliers','Manage your business contacts.'],purchase:['Purchase orders','Order stock and record receipts.'],sales:['Sales orders','Ship orders and manage customer returns.'],warehouses:['Warehouses','Track physical stock across locations.'],transfers:['Stock transfers','Transfer stock between warehouses.'],integrations:['Cloud & integrations','Manage cloud synchronization and marketplace imports.']};
function go(v,f){
 if(!Object.hasOwn(titles,v)||(typeof canPage==='function'&&!canPage(v)))return toast('You do not have access to this page.');
 stopCamera();
 if(typeof saveInventoryContext==='function')saveInventoryContext();
 view=v;query='';
 const listing=v==='inventory'||v==='alerts';
 if(listing&&typeof prepareInventoryContext==='function')prepareInventoryContext(f);else resetInventory(f||'all');
 if(typeof resetOrderView==='function')resetOrderView();
 window.scrollTo?.(0,0);
 render();
 if(listing&&typeof restoreInventoryContext==='function')restoreInventoryContext();
}
function render(){
 supplyCache=null;
 applyAppearance(data.appearance);
 if(cloud.role==='viewer')return viewerPage();
 if(typeof canPage==='function'&&!canPage(view))view='dashboard';
 if(typeof spPrepareDashboard==='function')spPrepareDashboard();
 document.documentElement.dataset.page=view;
 $('#sectionName').textContent=view==='expenses'?'FINANCE':view==='settings'?'SETTINGS':'INVENTORY';
 $('#appearanceLink').setAttribute('aria-current',view==='settings'?'page':'false');
 let s=stats();$('#heading').textContent=titles[view][0];$('#subtitle').textContent=titles[view][1];$('#crumb').textContent=view==='settings'?'APPEARANCE':view.toUpperCase();$('#alertCount').textContent=s.out+s.low;document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('selected',b.dataset.view===view));$('#demo').innerHTML=data.demo?'<div class="demo"><span>Sample workspace — all products and metrics are illustrative. Import your own data to start.</span><button data-act="clear-demo">Remove demo data</button></div>':'';$('#content').innerHTML=({dashboard:typeof spDashboard==='function'?spDashboard:dashboard,expenses:expensePage,settings:appearancePage,inventory,alerts:inventory,lots:lotsPage,operations:()=>operationsPage(),monitor:()=>monitorPage(),barcodes:()=>barcodeStudio(),scan:scanPage,movements,reports,contacts:contactPage,purchase:()=>orderPage('purchase'),sales:()=>orderPage('sales'),warehouses:warehousePage,transfers:transferPage,integrations:integrationPage}[view])();if(view==='dashboard')applyOverview();if(view==='operations')setupOperations();if(view==='monitor')setupMonitor();if(view==='barcodes')setupLabels();if(view==='reports'&&cloud.role==='owner')setupWeekly();if(view==='settings'&&cloud.role==='owner'){document.querySelector('#content').insertAdjacentHTML('afterbegin','<section class="panel" id="teamPanel"></section>');teamSettings()}
 if(typeof paintWorkspace==='function'&&document.createElement)paintWorkspace(s);
}
function stat(label,val,sub,cls='',icon='▤'){return '<div class="stat"><div class="top">'+label+'<span class="symbol">'+icon+'</span></div><strong class="'+cls+'">'+val+'</strong><small>'+sub+'</small></div>'}
let overviewDays=0;
function orderSummary(type,days=0,now=new Date()){
  const local=new Date(now.getTime()-now.getTimezoneOffset()*60000);
  local.setUTCDate(local.getUTCDate()-days+1);
  const since=local.toISOString().slice(0,10);
  const today=new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
  const orders=data.orders.filter(o=>o.type===type&&!o.cancelled&&(!days||(o.date>=since&&o.date<=today)));
  const result={count:orders.length,value:0,pending:0,remaining:0,processed:0,returns:0};
  for(const o of orders){
    result.value+=orderValue(o);
    if(o.lines.some(l=>l.fulfilled<l.qty))result.pending++;
    for(const l of o.lines){
      result.remaining+=l.qty-l.fulfilled;
      result.processed+=l.fulfilled;
      result.returns+=l.returned||0;
    }
  }
  return result;
}
function ovLink(to,label){return `<button class="inv-link" data-act="view" data-val="${to}">${label}</button>`}
function ovOrders(){
  return ['sales','purchase'].filter(type=>typeof canPage!=='function'||canPage(type)).map(type=>{
    const sale=type==='sales',o=orderSummary(type,overviewDays);
    return `<section class="panel ov-order" data-type="${type}"><div class="panelhead"><h2>${sale?'Sales orders':'Purchase orders'}</h2><button class="inv-link" data-orders-list="${type}">View orders</button></div>
    <strong class="ov-amount">${money(o.value)}</strong><small>${fmt(o.count)} orders · ${fmt(o.pending)} pending</small>
    <div class="ov-split"><button class="inv-link" data-orders-pending="${type}">${sale?'To ship':'To receive'}<b>${fmt(o.remaining)} units</b></button><span>${sale?'Shipped':'Received'}<b>${fmt(o.processed)} units</b></span>${sale?'<span>Returned<b>'+fmt(o.returns)+' units</b></span>':''}</div></section>`;
  }).join('');
}
document.addEventListener('change',e=>{
  if(e.target.id!=='ov-period'&&!e.target.matches?.('[data-ov-period]'))return;
  overviewDays=Number(e.target.value);
  for(const period of document.querySelectorAll('.ov-wrap :is(#ov-period,[data-ov-period])'))period.value=e.target.value;
  // Keep the selected period, panel positions, sizes and focus intact.
  const updates=document.createElement('template');
  updates.innerHTML=ovOrders();
  for(const next of updates.content.querySelectorAll('.ov-order')){
    const panel=document.querySelector('.ov-wrap .ov-order[data-type="'+next.dataset.type+'"]');
    if(panel)panel.replaceChildren(...next.childNodes);
  }
  for(const button of document.querySelectorAll('.ov-wrap [data-orders-pending]'))button.title='Open outstanding orders for the selected period';
});
const overviewPanels=[
 ['Stock overview','.ov-hero'],['Highest stock','.rank-all'],['Low stock','.rank-low'],
 ['Products','.ov-tile[data-val=inventory]'],['Restock alerts','.ov-tile[data-val=alerts]'],['Contacts','.ov-tile[data-val=contacts]'],['Expenses','.ov-tile[data-val=expenses]'],
 ['Sales orders','.ov-order[data-type=sales]'],['Purchase orders','.ov-order[data-type=purchase]'],
 ['Restock priorities','.ov-pair:not(#ov-orders):has(.ov-scroll)>section:first-child'],['Warehouse stock','.ov-pair:not(#ov-orders):has(.ov-scroll)>section:last-child'],
 ['Brands','.ov-brand-panel'],['Sales & coverage','.chart-row'],['Recent movements','.ov-activity-panel'],['Inventory snapshot','.ov-snapshot-panel']
];
function overviewSizes(){
 try{return JSON.parse(localStorage.getItem(scopedKey('stockpilot-panels')))||{}}catch{return {}}
}
function stockPanelColor(value){
 return /^#[0-9a-f]{6}$/i.test(value)?value:'';
}
function paintStockPanel(panel,raw){
 const color=stockPanelColor(raw);
 panel.classList.toggle('stock-tinted',!!color);
 panel.style.setProperty('--stock-bg',color);
 panel.style.setProperty('--stock-fg',color?buttonText(color):'');
}
function applyOverview(root=$('.ov-wrap')){
 if(!root?.querySelectorAll)return;
 const sizes=overviewSizes();
 overviewPanels.forEach(([,selector],i)=>{
  for(const panel of root.querySelectorAll(selector)){
   if(i===0)paintStockPanel(panel,sizes.stockColor);
   panel.classList.toggle('ov-off',sizes[i]==='hide');
   panel.classList.toggle('ov-wide',sizes[i]==='wide');
   panel.classList.toggle('ov-small',sizes[i]==='small');
  }
 });
}
function customizeOverview(){
 const sizes=overviewSizes();
 const html=overviewPanels.map(([name],i)=>'<label class="field">'+name+'<select name="panel'+i+'">'+[['normal','Default'],['small','Compact'],['wide','Large'],['hide','Hidden']].map(([v,t])=>'<option value="'+v+'" '+(sizes[i]===v?'selected':'')+'>'+t+'</option>').join('')+'</select></label>').join('');
 const picker='<div class="stock-palette"><label for="stockTint">Available stock background</label><input id="stockTint" type="color" aria-label="Available stock background"><button type="button" id="stockDefault" class="inv-link">Default blue</button><div id="stockSample">Available stock</div></div>';
 let tint=stockPanelColor(sizes.stockColor);
 modal('Customize overview',picker+chartChoices(sizes)+'<button type="button" class="inv-link" id="resetPanels">Reset sizes and chart</button><div class="fields" id="panelChoices">'+html+'</div>',fd=>{
  const next={stockColor:tint,chartData:fd.get('chartData'),chartStyle:fd.get('chartStyle'),chartCategory:fd.get('chartCategory')};overviewPanels.forEach((_,i)=>next[i]=fd.get('panel'+i));
  localStorage.setItem(scopedKey('stockpilot-panels'),JSON.stringify(next));render();
 },'Apply layout');
 const choose=color=>{
  tint=stockPanelColor(color);
  $('#stockTint').value=tint||'#162b44';
  paintStockPanel($('#stockSample'),tint);
  $('#stockSample').textContent='Available stock · '+(tint?tint.toUpperCase():'Default blue');
 };
 choose(tint);
 $('#stockTint').oninput=e=>choose(e.target.value);
 $('#stockDefault').onclick=()=>choose('');
 $('#resetPanels').onclick=()=>{choose('');document.querySelectorAll('#plotSettings select').forEach(el=>el.selectedIndex=0);document.querySelectorAll('#panelChoices select').forEach(el=>el.value='normal')};
}
function closingRows(d,date,today=movementTime(new Date().toISOString()).slice(0,10)){
 const last=new Map();
 for(const m of d.moves){
  const stamp=Date.parse(m.date);
  if(!Number.isFinite(stamp)||movementTime(m.date).slice(0,10)>date||!Number.isSafeInteger(m.after))continue;
  if(!last.has(m.sku)||last.get(m.sku).stamp<=stamp)last.set(m.sku,{stamp,after:m.after});
 }
 const products=new Map(d.products.map(p=>[p.sku,p]));
 const skus=new Set(products.keys());
 if(date!==today)for(const key of last.keys())skus.add(key);
 return [...skus].map(sku=>{
  const p=products.get(sku),m=last.get(sku);
  return [sku,p?.name||'Removed SKU',date===today?p.stock:m?.after??'Unknown',m?movementTime(new Date(m.stamp).toISOString()):'—'];
 });
}
function openClosing(){
 const today=movementTime(new Date().toISOString()).slice(0,10);
 modal('Stock as on date','<div class="fields"><label class="field">Date (IST)<input type="date" id="closeDay" required max="'+today+'" value="'+today+'"></label><label class="field">Search SKU or name<input type="search" id="closeFind"></label></div><p class="note">Past dates use the last recorded balance by end of day. Today shows current stock. Unknown balances are excluded from totals. Names are current. Removed SKUs show their last recorded balance.</p><strong id="closeSummary"></strong><div id="closeTable"></div>',()=>{downloadWorkbook(accountFile('stock-'+date+'.xlsx'),{Stock:[headers,...rows]})},'Export Excel');
 const headers=['SKU','Product','Units','Last movement (IST)'];
 let date,rows;
 function draw(){
  date=$('#closeDay').value;
  const term=$('#closeFind').value.trim().toLowerCase();
  rows=date&&date<=today?closingRows(data,date,today).filter(r=>r.slice(0,2).join(' ').toLowerCase().includes(term)):[];
  $('#closeSummary').textContent=fmt(rows.reduce((n,r)=>n+(typeof r[2]==='number'?r[2]:0),0))+' known units · '+rows.filter(r=>r[2]==='Unknown').length+' unknown';
  $('#closeTable').innerHTML=opsTable(headers,rows);
  $('#save').disabled=!rows.length;
 }
 $('#closeDay').oninput=$('#closeFind').oninput=draw;
 $('#dlg').addEventListener('close',()=>$('#save').disabled=false,{once:true});draw();
}
document.addEventListener('click',e=>{
 if(e.target.id==='ovCustomize')customizeOverview();
 if(e.target.id==='stockClosing')openClosing();
});

function overviewChart(ps,prefs={}){
 const health=!['sku','category'].includes(prefs.chartData);
 const style=['pie','bar'].includes(prefs.chartStyle)?prefs.chartStyle:'donut';
 const selected=ps.filter(p=>(String(p.category||'').trim()||'Uncategorised').toLowerCase()===String(prefs.chartCategory||'').toLowerCase());
 const items=selected.length?selected:ps;
 const rows=health?['in','low','out'].map((key,i)=>({key,label:['In stock','Low stock','Out of stock'][i],color:['#50d6ac','#ffbf57','#ff7986'][i],units:items.filter(p=>status(p)===key).length})):
 prefs.chartData==='category'?categoryStockSplit(items):items.map(p=>({label:p.sku,units:availableQty(p)})).sort((a,b)=>b.units-a.units);
 const total=rows.reduce((n,r)=>n+r.units,0),segments=[];
 let end=0;
 const entries=rows.map((r,i)=>{
  const color=r.color||['#52d7ce','#91adff','#ffcb72','#d4a5ff','#ff96ab','#a4e47b'][i]||'hsl('+i*137%360+' 73% 70%)';
  const start=end,percent=total?100*r.units/total:0;
  end+=percent;
  if(percent)segments.push(color+' '+start+'% '+end+'%');
  const clickable=health&&!selected.length,tag=clickable?'button':'div';
  return '<'+tag+(clickable?' type="button" data-ov-status="'+r.key+'"':'')+' class="plot-row" title="'+esc(r.label)+' · '+Number(percent.toFixed(1))+'%"><i style="background:'+color+'"></i><span>'+esc(r.label)+'</span><b>'+fmt(r.units)+(health?'':' units')+'</b>'+(style==='bar'?'<em><u style="background:'+color+';width:'+percent+'%"></u></em>':'')+'</'+tag+'>';
 }).join('');
 const value=health?(total?Math.round(100*rows[0].units/total)+'%':'—'):fmt(total);
 const center=style==='donut'?'<div><strong'+(value.length>5?' style="font-size:.8rem"':'')+'>'+value+'</strong>'+(health?'Healthy':'units')+'</div>':'';
 const plot=style==='bar'?'':'<div class="ov-ring" style="--ring:'+(segments.length?'conic-gradient('+segments.join(',')+')':'#455675')+'">'+center+'</div>';
 return '<div class="ov-health stock-plot">'+plot+'<div class="ov-key" tabindex="0" aria-label="Stock chart">'+(selected.length?'<div class="plot-scope">'+esc(prefs.chartCategory)+'</div>':'')+(entries||'No products')+'</div></div>';
}
function chartChoices(prefs){
 const field=(key,label,options)=>'<label class="field">'+label+'<select name="'+key+'">'+options.map(([v,t])=>'<option value="'+esc(v)+'" '+(prefs[key]===v?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
 return '<div id="plotSettings"><strong>Stock overview chart</strong><div class="fields">'+
 field('chartData','Chart data',[['health','Stock health · SKUs'],['sku','Available stock by SKU'],['category','Stock by category']])+
 field('chartStyle','Chart type',[['donut','Donut'],['pie','Pie'],['bar','Horizontal bars']])+
 field('chartCategory','Chart filter',[['','All categories'],...categoryStockSplit(data.products).map(r=>[r.label,r.label])])+
 '</div></div>';
}
function ovHero(s){
  const ps=data.products.filter(p=>p.active!==false);
  return `<section class="ov-hero">
    <div><div class="ov-label">Available stock · ${fmt(s.all)} active SKUs</div>
    <div class="ov-total">${fmt(s.units)} <span>units</span></div>
    </div>${overviewChart(ps,overviewSizes())}
    ${categoryStockPanel(ps)}
  </section>${stockRanks(ps)}`;
}
document.addEventListener('click',e=>{
  const button=e.target.closest('[data-ov-status]');
  if(button){go('inventory',button.dataset.ovStatus);itemState='active';if(button.dataset.ovStatus==='all')invFilters.sort='stock:desc';render()}
});
function ovLocations(s){
  const physical=data.products.reduce((n,p)=>n+p.stock,0);
  const boxes=data.products.reduce((n,p)=>n+lotTotal(p),0);
  return `<section class="panel"><div class="panelhead"><h2>Warehouse stock</h2>${ovLink('warehouses','View all')}</div>
  <div class="ov-scroll">${data.warehouses.map(w=>{
    const qty=data.products.reduce((n,p)=>n+warehouseStock(p,w.id),0);
    return `<div class="ov-location"><div><span>${esc(w.name)}</span><b>${fmt(qty)} units</b></div><div class="ov-track"><i style="width:${100*qty/(physical||1)}%"></i></div></div>`;
  }).join('')}</div>
  <div class="ov-split"><span>Boxed<b>${fmt(boxes)}</b></span><span>Loose<b>${fmt(physical-boxes)}</b></span><span>Transfers<b>${fmt(data.transfers.length)}</b></span></div></section>`;
}
function ovActivity(){
  return `<section class="panel"><div class="panelhead"><h2>Recent movements</h2>${ovLink('movements','Stock history')}</div>
    ${data.moves.slice(-5).reverse().map(m=>`<div class="ov-move"><div><strong>${esc(m.sku)}</strong><small>${esc(m.type)} · ${esc(new Date(m.date).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}))}</small></div><b class="${m.delta>0?'green':m.delta<0?'red':''}">${m.delta>0?'+':''}${fmt(m.delta)}</b></div>`).join('')||'<p class="empty">No stock movements recorded yet.</p>'}</section>`;
}
function dashboard(){
  const s=stats(),urgent=data.products.filter(p=>p.active!==false&&status(p)!=='in').sort((a,b)=>availableQty(a)-availableQty(b)||reorder(b)-reorder(a)).slice(0,5);
  const contacts=kind=>data.contacts.filter(c=>c.type===kind||c.type==='Both').length;
  const icons={inventory:'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10',alerts:'M12 3L2 21h20z M12 10v4 M12 17v.2',contacts:'M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M2 20a7 6 0 0 1 14 0 M17 5q6 3 0 6 M18 14q4 1 4 6',expenses:'M5 2h14v20l-3-2-4 2-4-2-3 2zM8 6h8M8 10h8M8 14h5'};
  const tile=(to,label,value,detail)=>`<button class="ov-tile" data-act="view" data-val="${to}"><svg class="sp-icon" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="${icons[to]}"/></svg> ${label}<strong>${value}</strong><small>${detail}</small></button>`;
  return `<div class="ov-wrap">
    ${typeof priorityDashboard==='function'?priorityDashboard(s):''}
    <div class="ov-heading"><h2>Stock overview</h2><button class="inv-link" id="ovCustomize">Customize overview</button></div>
    ${ovHero(s)}
    <div class="ov-tiles">
      ${tile('inventory','Products',fmt(s.all),fmt(brandSummary(data.products.filter(p=>p.active!==false)).length)+' brands')}
      ${tile('alerts','Restock alerts',fmt(s.low+s.out),fmt(s.out)+' out of stock')}
      ${tile('contacts','Contacts',fmt(data.contacts.length),contacts('Customer')+' customers · '+contacts('Supplier')+' suppliers')}
      ${tile('expenses','Expense entries',fmt(data.expenses.length),'View spending by category')}
    </div>
    <div class="ov-heading"><h2>Order summary</h2><select id="ov-period" aria-label="Order date range">${[[0,'All time'],[1,'Today'],[7,'Last 7 days'],[30,'Last 30 days']].map(([v,label])=>'<option value="'+v+'" '+(v===overviewDays?'selected':'')+'>'+label+'</option>').join('')}</select></div>
    <p class="note">By order date · Order values exclude cancellations and are shown before returns.</p>
    <div class="ov-pair" id="ov-orders">${ovOrders()}</div>
    <div class="ov-pair">
      <section class="panel"><div class="panelhead"><h2>Restock priorities</h2>${ovLink('alerts','All alerts')}</div>
      ${urgent.map(p=>`<div class="alertline" data-open-item="${esc(p.sku)}" tabindex="0" role="button">${productPhoto(p)}<div><strong>${esc(p.name)}</strong><small>${esc(p.sku)} · ${fmt(availableQty(p))} available · Reorder at ${fmt(reorder(p))}</small></div>${badge(p)}</div>`).join('')||'<p class="empty">No current stock alerts.</p>'}</section>
      ${ovLocations(s)}
    </div>
    <div class="ov-brand-panel">${brandDashboard()}</div>
    ${charts()}
    <div class="ov-activity-panel">${ovActivity()}</div>
    <section class="panel ov-snapshot-panel"><div class="panelhead"><h2>Inventory snapshot</h2>${ovLink('inventory','Manage inventory')}</div>${table(data.products.slice(0,8))}</section>
  </div>`;
}
function movementTime(value){
 const t=Date.parse(value);
 return Number.isFinite(t)?new Date(t+19800000).toISOString().slice(0,19).replace('T',' '):'';
}
function boxNumbers(p){
 return [...new Set([p.boxNumber,...(p.lots||[]).map(l=>l.box)].filter(Boolean))].join(', ');
}
function movementSource(m){
 if(/^opening stock$/i.test(m.type))return 'Opening Stock';
 if(m.type==='Physical count'||String(m.batchId||'').startsWith('PHY-'))return 'Physical Stock';
 if(/return/i.test(m.type))return 'Returns';
 if(/transfer/i.test(m.type))return 'Transfers';
 return 'Other';
}
function movementRows(f={}){
 const q=(f.search||'').trim().toLowerCase();
 const products=new Map(data.products.map(p=>[p.sku,p]));
 return data.moves.map((m,i)=>{
   const p=products.get(m.sku);
   return {m,i,stamp:movementTime(m.date),source:movementSource(m),direction:m.delta>0?'Stock In':m.delta<0?'Stock Out':'No Change',name:p?.name||'',tag:p?.productTag||''};
 }).filter(({m,stamp,source,direction,name,tag})=>{
   const time=stamp.replace(' ','T');
   return (!f.source||source===f.source)&&(!f.direction||direction===f.direction)&&(!f.action||m.type===f.action)
     &&(!f.from||time>=f.from)&&(!f.to||(time&&time<=f.to+':59'))
     &&(!q||[m.sku,name,tag,m.barcode,m.batchId,m.reference,m.note,m.lot,m.party].join(' ').toLowerCase().includes(q));
 }).sort((a,b)=>(f.sort==='oldest'?1:-1)*(a.stamp.localeCompare(b.stamp)||a.i-b.i));
}
const movementHeaders=['Date (IST)','Time (IST)','SKU','Product','Source','Direction','Before','Change','After','Action','Lot / Box','Transaction ID','Product Tag','Barcode','Reference','Party','Note'];
function movementValues({m,stamp,source,direction,name,tag}){
 return [stamp.slice(0,10),stamp.slice(11),m.sku,name,source,direction,m.after-m.delta,m.delta,m.after,m.type,m.lot,m.batchId,tag,m.barcode,m.reference,m.party,m.note];
}
function movementBody(rows){
 const opening=rows.reduce((n,r)=>n+(r.source==='Opening Stock'?r.m.delta:0),0);
 const plus=rows.reduce((n,{m})=>n+Math.max(0,m.delta),0),minus=rows.reduce((n,{m})=>n+Math.max(0,-m.delta),0);
 return `<div class="mv-summary"><strong>${fmt(rows.length)} entries</strong><span>Opening Stock ${fmt(opening)}</span><span class="green">Stock In +${fmt(plus-opening)}</span><span class="red">Stock Out −${fmt(minus)}</span><span>Net change ${fmt(plus-minus)}</span></div>
 ${rows.length?`<div class="tablewrap"><table><thead><tr><th>Correction</th>${movementHeaders.map(h=>'<th>'+h+'</th>').join('')}</tr></thead><tbody>${rows.map(row=>'<tr><td>'+(typeof movementReverseButton==='function'?movementReverseButton(row):'')+'</td>'+movementValues(row).map((v,i)=>i===7?`<td class="${v>0?'green':v<0?'red':''}"><strong>${v>0?'+':''}${fmt(v)}</strong></td>`:'<td>'+esc(v==null||v===''?'—':v)+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`:'<p class="empty">No stock movements found for this selection.</p>'}`;
}
function movements(){
 const actions=[...new Set(data.moves.map(m=>m.type).filter(Boolean))].sort();
 return `<section class="panel" id="movementPanel"><div class="panelhead"><h2>Stock history</h2><button class="secondary" id="stockClosing">Stock as on date</button><button class="secondary" data-act="export-moves">↓ Export filtered CSV</button></div>
 <form id="movementFilters">
 <div class="mv-tabs">${['','Opening Stock','Physical Stock','Returns','Transfers','Other'].map((v,i)=>`<label><input type="radio" name="source" value="${v}" ${i===0?'checked':''}><span>${v||'All movements'}</span></label>`).join('')}</div>
 <div class="mv-controls">
 <label>Search<input type="search" name="search" placeholder="SKU, product, tag or code"></label>
 <label>Direction<select name="direction"><option value="">All directions</option><option>Stock In</option><option>Stock Out</option><option>No Change</option></select></label>
 <label>Action<select name="action"><option value="">All actions</option>${actions.map(v=>'<option>'+esc(v)+'</option>').join('')}</select></label>
 <label>From (IST)<input type="datetime-local" name="from"></label><label>To (IST)<input type="datetime-local" name="to"></label>
 <label>Sort by<select name="sort"><option value="latest">Newest first</option><option value="oldest">Oldest first</option></select></label>
 <button class="secondary" type="reset">Reset</button></div></form>
 <div id="movementResults">${movementBody(movementRows())}</div></section>`;
}
function filterMovements(exportFile=false){
 const f=Object.fromEntries(new FormData($('#movementFilters')));
 if(f.from&&f.to&&f.from>f.to){$('#movementResults').innerHTML='<p class="red">Choose an end time after the start time.</p>';return}
 const rows=movementRows(f);
 if(!exportFile){$('#movementResults').innerHTML=movementBody(rows);return}
 if(!rows.length)return toast('No movements to export.');
 const safe=v=>typeof v==='string'&&/^\s*[=+@-]/.test(v)?"'"+v:v;
 download('stockpilot-movements.csv','\uFEFF'+csv(movementHeaders,rows.map(r=>movementValues(r).map(safe))));
}
document.addEventListener('input',e=>{if(e.target.form?.id==='movementFilters')filterMovements()});
document.addEventListener('reset',e=>{if(e.target.id==='movementFilters')setTimeout(()=>{if($('#movementFilters'))filterMovements()},0)});
document.addEventListener('submit',e=>{if(e.target.id==='movementFilters')e.preventDefault()});
function reports(){return '<div class="reportgrid">'+(cloud.role==='owner'?weeklyPanel():'')+'<section class="panel"><h2>Export inventory</h2><p>Download an Excel workbook with all products, stock, lot and box barcodes, and stock movements.</p><button class="secondary" data-act="export">Export Excel (.xlsx)</button></section><section class="panel"><h2>Workspace backup</h2><p>Save all product records and movement history as JSON. Restore only from a trusted StockPilot backup.</p><button class="secondary" data-act="backup">Download backup</button> <button class="secondary" data-act="restore">Restore</button></section><section class="panel"><h2>Amazon OOS methodology</h2><p>For offers with at least 5 orders in 15 days and Buy Box &gt;30%, enter total historical views and views while out of stock for the same evaluation period. This is an estimate from imported data, not the official Amazon metric.</p></section></div>'}
const fields=[['name','Product name','text'],['sku','SKU','text'],['asin','ASIN','text'],['brand','Brand','text'],['category','Category (optional)','text'],['productTag','Product Tag','text'],['color','Color','text'],['channel','Fulfilment','select'],['stock','On hand','number'],['monthlySales','Monthly sales (units, optional)','number'],['barcode','Product barcode (optional)','text'],['costPrice','Cost price (₹)','number'],['salePrice','Selling price (₹)','number'],['orders','Orders · last 15 days','number'],['units','Units sold · last 15 days','number'],['bb','Buy Box win %','number'],['lead','Replenishment days','number'],['safety','Safety stock units','number'],['stockAlert','Stock Alert Qty','number'],['views','Total historical views (optional)','number'],['oosViews','Out-of-stock views (optional)','number']];
let submit;
function modal(title,html,fn,label='Save'){ stopCamera();$('#modalTitle').textContent=title;$('#modalBody').innerHTML=html;$('#save').textContent=label;submit=fn;$('#dlg').showModal()}
function productModal(p){let a=p||{name:'',sku:'',asin:'',brand:((view==='inventory'||view==='alerts')&&invFilters.brand)||accountBrand('KeyCare'),color:'',channel:'FBA',stock:0,orders:0,units:0,bb:0,lead:7,safety:5,views:null,oosViews:null,monthlySales:null,barcode:'',costPrice:0,salePrice:0,image:'',lots:[]};modal(p?'Edit product':'Add product',simpleProductFields(a,!!p)+(p?'<p class="note">To remove this SKU, <button type="button" class="mini" data-act="delete" data-sku="'+esc(p.sku)+'">delete product</button>.</p>':''),fd=>{if(!p&&fd.get('useVariants')){try{if(fd.get('pendingOptions')?.trim())throw Error('Click Add options before saving.');const count=saveVariants(fd);render();toast(count+' variants saved.');return}catch(err){$('#variantError').textContent=err.message;throw err}}let q={};for(let [k,l,t] of fields){let v=(fd.get(k)??'').trim();q[k]=k==='stockAlert'?parseStockAlert(v):t==='number'?(v===''?null:Number(v)):v}if(!p&&!q.sku&&q.name)q.sku=skuProposal([q.name,q.color].filter(Boolean).join('-'),new Set([...peUsed(),q.barcode]));if(!q.name||!q.sku||!q.brand)throw Error('Product name, SKU and brand are required.');if(!p&&data.products.some(x=>x.sku===q.sku))throw Error('SKU already exists.');if(q.oosViews!==null&&(q.views===null||q.oosViews>q.views))throw Error('Out-of-stock views must not exceed total views.');if(!p&&!q.barcode)q.barcode=newWarehouseCode('PR',new Set(barcodeEntries().map(x=>x.code)));q.image=fd.get('image')||'';if(!hasProductPhoto(q))q.image='';validateBarcode(q.barcode,p?.sku);if(p&&q.stock-p.stock+warehouseStock(p,MAIN)<lotAt(p,MAIN))throw Error('Stock cannot be reduced below Main Warehouse loose stock. Use stock adjustments for other warehouses.');if(p){if(fd.get('itemActivity'))q.active=fd.get('itemActivity')==='active';let old=p.stock;Object.assign(p,q);if(p.stock!==old)log(p,old,'Edit','Quantity updated');}else {q.lots=[];data.products.push(q);}if(!p&&q.stock)log(q,0,'Opening stock','Product added');save();render();toast('Product saved · '+q.sku);},p?'Save changes':'Save product');if(!p){const name=$('#singleFields')?.closest?.('.product-editor')?.querySelector('[name=name]');name?.focus()}}
function log(p,previous,type,note,lot='',barcode=''){data.moves.push({date:new Date().toISOString(),sku:p.sku,type,delta:p.stock-previous,after:p.stock,note,lot,barcode})}
function adjust(p){return whAdjustModal(p)}
function download(name,content,type='text/csv'){let blob=new Blob([content],{type}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=accountFile(name);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
const csvCell=v=>'"'+String(v??'').replace(/"/g,'""')+'"', csv=(heads,rows)=>[heads,...rows].map(r=>r.map(csvCell).join(',')).join('\r\n');
function exportInventory(){downloadWorkbook(accountFile('stockpilot-inventory.xlsx'),{
 'Inventory':[[...fields.map(f=>f[1]),'Main Image URL','Box Number','Allocated stock','Unassigned stock','Stock coverage (months)','Reorder level','Status','Reserved','Available to sell','Incoming'],...data.products.map(p=>[...fields.map(f=>p[f[0]]),linkedPhoto(p.image)?p.image:'',boxNumbers(p),lotTotal(p),unassigned(p),coverage(p)===null?'':Number(coverage(p).toFixed(2)),reorder(p),status(p),committedQty(p),availableQty(p),incomingQty(p)])],
 'Stock by brand':brandSheet(),
 'Lots':[['SKU','ASIN','Product','Lot number','Lot barcode','Box count','Quantity'],...lotGroups().map(({p,number,code,boxes})=>[p.sku,p.asin,p.name,number,code,boxes.length,boxes.reduce((n,l)=>n+l.qty,0)])],
 'Boxes':[['SKU','ASIN','Product','Warehouse','Lot number','Lot barcode','Box number','Box barcode','Quantity'],...data.products.flatMap(p=>p.lots.map(l=>[p.sku,p.asin,p.name,whName(l.warehouseId),l.number,l.lotBarcode,l.box,l.barcode,l.qty]))],
 'Warehouses':[['SKU','Product','Warehouse','Total','Boxed','Loose'],...data.products.flatMap(p=>data.warehouses.map(w=>[p.sku,p.name,w.name,warehouseStock(p,w.id),lotAt(p,w.id),freeAt(p,w.id)]))],
 'Expenses':[['Date','Description','Category','Amount (INR)','Payment method','Notes'],...data.expenses.map(x=>[x.date,x.name,x.category,x.paise/100,x.method,x.notes])],
 'Contacts':[['Name','Type','Phone','Email','GSTIN','Address'],...data.contacts.map(c=>[c.name,c.type,c.phone,c.email,c.gstin,c.address])],
 'Orders':[['Order','Type','Date','Contact','Warehouse','SKU','Ordered','Processed','Returned','Rate','Status'],...data.orders.flatMap(o=>o.lines.map(l=>[o.id,o.type,o.date,o.contactName,whName(o.warehouseId),l.sku,l.qty,l.fulfilled,l.returned,l.price,orderStatus(o)]))],
 'Transfers':[['ID','Date','SKU','From','To','Box','Quantity','Reference'],...data.transfers.map(t=>[t.id,t.date,t.sku,whName(t.from),whName(t.to),t.box,t.qty,t.reference])],
 'Movements':[['Date','Transaction ID','Reference','Vendor / customer','SKU','Action','Lot / Box','Barcode','Quantity change','New stock','Note'],...data.moves.map(m=>[m.date,m.batchId,m.reference,m.party,m.sku,m.type,m.lot,m.barcode,m.delta,m.after,m.note])]
 });toast('Excel workbook downloaded.')}
function parseCSV(text){text=text.replace(/^\uFEFF/,'');let sep=text.split(/\r?\n/)[0].includes('\t')?'\t':',',rows=[],row=[],v='',quoted=false;for(let i=0;i<text.length;i++){let c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){v+='"';i++}else quoted=!quoted}else if(!quoted&&c===sep){row.push(v);v=''}else if(!quoted&&(c==='\n'||c==='\r')){if(c==='\r'&&text[i+1]==='\n')i++;row.push(v);if(row.some(x=>x.trim()))rows.push(row);row=[];v=''}else v+=c}if(quoted)throw Error('Unclosed quote in CSV.');row.push(v);if(row.some(x=>x.trim()))rows.push(row);return rows}
const norm=x=>x.toLowerCase().replace(/[^a-z0-9]/g,'');
function listingLabel(raw){
  const value=String(raw??'').trim();
  const number=value.match(/^(?:group\s*)?(\d+)$/i);
  return number?'Group '+number[1]:value;
}
function assignListing(p,raw){
  const label=listingLabel(raw);
  if(!label)return;
  p.inventoryGroups=[...new Set([...groupsOf(p).filter(g=>g!==p.variantFamily),label])];
  p.variantFamily=label;
  p.listingByGroup=true;
}
const aliases={boxNumber:['boxnumber','boxno','box'],group:['group','groupno','groupnumber'],image:['image','mainimageurl','mainimagelink','mainimage','imageurl','imageaddress','mainimageaddress','productimageurl','productimage'],name:['name','productname','itemname','title','producttitle'],sku:['sku','sellersku','merchantsku'],asin:['asin','asin1','childasin','productid'],brand:['brand'],productTag:['producttag','producttagcode','tagcode','tag','tags'],category:['category','categoryoptional','productcategory','itemtype'],color:['color','colour','colorname','colourname','productcolor','productcolour','coloroptional'],channel:['channel','fulfillmentchannel','fulfilmentchannel'],monthlySales:['monthlysales','monthlyunits','averagemonthlysales'],barcode:['barcode','barcodenumber','ean','upc'],costPrice:['costprice','costpriceinr','purchaseprice'],salePrice:['saleprice','sellingprice','sellingpriceinr'],stock:['stock','onhand','openingstock','quantity','availablequantity','available','afnfulfillablequantity','mfnfulfillablequantity'],orders:['orders','totalorderitems','orders15days'],units:['units','unitsordered','unitssold'],bb:['bb','featuredofferbuyboxpercentage','featuredofferpercentage','buyboxpercentage','bbwinrate'],lead:['lead','leadtime','replenishmentdays'],safety:['safety','safetystock'],stockAlert:['stockalert','stockalertqty','stockalertquantity','alertqty','lowstocklimit'],views:['views','pageviewstotal','pageviews','totalpageviews'],oosViews:['oosviews','outofstockviews']};
function importText(text,review=false,asVariants=false){let [heads,...rows]=parseCSV(text);if(!heads||!rows.length)throw Error('No data rows found.');let h=heads.map(norm),familyData;const map={};
const priorStock=new Set(data.moves.filter(m=>m.delta||movementSource(m)==="Opening Stock").map(m=>m.sku));
const variantBatch=asVariants||h.some(k=>['parentproduct','variantfamily','variationgroup','parentname'].includes(k));
if(variantBatch){
  const batch=prepareVariationSheet(h,rows);
  rows=batch.rows;h=batch.headers;
  familyData=batch.meta;
}
for(let [k,vs] of Object.entries(aliases))map[k]=h.findIndex(x=>vs.includes(x));if(map.sku<0&&map.asin<0)throw Error('File must include SKU or ASIN.');let next=structuredClone(data.demo?data.products.filter(p=>!p.asin.startsWith('DEMO-')||data.orders.some(o=>o.lines.some(l=>l.sku===p.sku))):data.products),newMoves=[],count=0,updated=new Set(),rebranded=new Set();for(let row of rows){let get=k=>map[k]<0?'':String(row[map[k]]??'').trim(),sku=get('sku'),asin=get('asin');if(!sku&&!asin)continue;let match=sku?next.find(x=>x.sku===sku):next.filter(x=>x.asin===asin);if(Array.isArray(match)){if(match.length!==1)throw Error('ASIN '+asin+' does not match exactly one existing SKU. Import SKU-based inventory first.');match=match[0]}if(!match&&map.image>=0&&h.every(k=>[...aliases.image,...aliases.sku,''].includes(k)))throw Error('Unknown SKU for image update: '+sku);
if((map.group>=0||map.boxNumber>=0)&&h.every(k=>[...aliases.sku,...aliases.group,...aliases.boxNumber,''].includes(k))){
  if(!get('group')&&!get('boxNumber'))continue;
  if(!match)throw Error('Unknown SKU for update: '+sku);
  if(updated.has(sku))throw Error('Duplicate SKU: '+sku);
}
if(match){
  updated.add(match.sku);
  if(get('brand')&&brandKey(get('brand'))!==brandKey(match.brand))rebranded.add(match.sku);
}
let p=match||{name:get('name')||sku,sku,asin,brand:accountBrand('Unassigned'),channel:'Other',stock:0,orders:0,units:0,bb:0,lead:7,safety:5,views:null,oosViews:null,monthlySales:null,barcode:'',lots:[]},old=p.stock;if(get('image'))p.image=mainPhotoURL(get('image'),sku);for(let [k,l,t] of fields){let val=get(k);if(val==='')continue;if(k==='stockAlert'){p[k]=parseStockAlert(val);continue}if(t==='number'){let n=Number(val.replace(/[, %]/g,''));if(!Number.isFinite(n)||n<0||(k==='bb'&&n>100)||(!['bb','costPrice','salePrice'].includes(k)&&!Number.isInteger(n)))throw Error('Invalid '+l+' for '+p.sku);p[k]=n}else if(k!=='sku')p[k]=k==='channel'?(/amazon|afn|fba/i.test(val)?'FBA':/merchant|mfn|fbm|default|easy ship/i.test(val)?'FBM':'Other'):val}if(p.oosViews!==null&&(p.views===null||p.oosViews>p.views))throw Error('Invalid historical views for '+p.sku);if(p.stock<lotTotal(p))throw Error('Imported stock is below box allocations for '+p.sku+'. Adjust lots first.');if(variantBatch){
  const meta=familyData.get(sku);
  const oldFamily=p.variantFamily;
  Object.assign(p,meta);delete p.listingByGroup;
  p.inventoryGroups=[...new Set([...groupsOf(p).filter(x=>x!==oldFamily),meta.variantFamily])];
}
if(get('boxNumber'))p.boxNumber=get('boxNumber');
const opening=old===0&&!priorStock.has(p.sku)&&get('stock')!=='';
if(opening)priorStock.add(p.sku);
assignListing(p,get("group"));if(!match)next.push(p);if(opening||old!==p.stock)newMoves.push({date:new Date().toISOString(),sku:p.sku,type:opening?'Opening stock':'Import',lot:p.boxNumber||'',delta:p.stock-old,after:p.stock,note:'CSV update'});count++}if(!count)throw Error('No matching records.');let staged=structuredClone(data);staged.products=next;if(data.demo)staged.moves=staged.moves.filter(m=>next.some(p=>p.sku===m.sku));staged.moves.push(...newMoves);staged.demo=false;
if(variantBatch)validateImportedFamilies(staged.products,familyData);
checkWorkspace(staged);
if(review){
  const details=[
    'Import '+fmt(count)+' row'+(count===1?'':'s')+' into '+companyName()+'?',
    variantBatch?'Variation families · '+new Set([...familyData.values()].map(x=>x.variantFamily)).size:'',
    'Existing SKUs to update · '+fmt(updated.size),
    'Stock changes · '+fmt(newMoves.length),
    rebranded.size?'Brand changes · '+fmt(rebranded.size):'',
    data.demo?'This will replace sample products.':''
  ];
  if(typeof reviewInventoryFile==='function'&&document.createElement){
   return reviewInventoryFile(details.filter(Boolean),newMoves,applyImport);
  }
  if(!confirm(details.filter(Boolean).join('\n')))return;
}
return applyImport();
function applyImport(){markUpload(staged,'Inventory',parseCSV(text));storeWorkspace(staged);data=staged;bulk.rows=[];if(variantBatch||rows.some(row=>String(row[map.group]??'').trim())){invPrefs.mode='variants';saveInventoryPrefs()}go('inventory');toast(count+(variantBatch?' variations imported.':' records imported.'))}}
$('#nav').onclick=e=>{let x=e.target.closest('[data-view]');if(x){if(x.dataset.view==='scan'&&typeof openBulkScanner==='function')openBulkScanner();else go(x.dataset.view)}};$('#close').onclick=$('#cancel').onclick=()=>$('#dlg').close();$('#addBtn').onclick=()=>productModal();$('#form').onsubmit=e=>{e.preventDefault();try{if($('#save').disabled)return;const again=e.submitter?.id==='saveNext';const fd=new FormData(e.target);submit(fd);$('#dlg').close();if(again){productModal();for(const k of ['brand','category','channel'])e.target.elements[k].value=fd.get(k)}}catch(err){toast(err.message)}};
document.addEventListener('click',e=>{let b=e.target.closest('[data-act]');if(!b)return;let p=data.products.find(x=>x.sku===b.dataset.sku);switch(b.dataset.act){case 'view':if(view==='dashboard'&&b.dataset.val==='inventory'){go('inventory','all');itemState='active';render()}else go(b.dataset.val,view==='dashboard'&&b.dataset.val==='alerts'?'all':undefined);break;case 'adjust':if(p)adjust(p);break;case 'edit':if(p)productModal(p);break;case 'delete':if(p&&data.orders.some(o=>o.lines.some(l=>l.sku===p.sku))){toast('Product is used in an order and cannot be removed.');break;}if(p&&p.lots.some(l=>l.qty>0)){toast('Move or issue all box stock before deleting this product.');break;}if(p&&confirm('Delete '+p.sku+'?')){data.products=data.products.filter(x=>x!==p);save();$('#dlg').close();render();toast('Product removed.')}break;case 'clear-demo':if(confirm('Remove sample products only? Your own products will remain.')){let demoSkus=new Set(data.products.filter(p=>p.asin.startsWith('DEMO-')&&!data.orders.some(o=>o.lines.some(l=>l.sku===p.sku))).map(p=>p.sku));data.products=data.products.filter(p=>!demoSkus.has(p.sku));data.moves=data.moves.filter(m=>!demoSkus.has(m.sku));data.demo=false;save();render();toast('Sample products removed.')}break;case 'template':download('stockpilot-template.csv',csv([...fields.map(f=>f[0]==='stockAlert'?'Stock Alert Qty':f[0]),'Main Image URL','Group','Box Number'],[]));break;case 'export':exportInventory();break;case 'export-moves':filterMovements(true);break;case 'backup':download('stockpilot-backup.json',JSON.stringify({...data,stockpilotAccount:selectedAccount},null,2),'application/json');break;case 'restore':$('#backupFile').click();break}});
$('#content').addEventListener('input',e=>{if(e.target.id==='search'){query=e.target.value;let pos=e.target.selectionStart;render();$('#search').focus();$('#search').setSelectionRange(pos,pos)}});
$('#content').addEventListener('change',e=>{
 const input=e.target;
 if(!input.dataset.monthly)return;
 const p=data.products.find(x=>x.sku===input.dataset.monthly);
 if(!p)return;
 const value=input.value===''?null:Number(input.value);
 if(input.validity.badInput||(value!==null&&(!Number.isSafeInteger(value)||value<0))){
  input.value=p.monthlySales??'';
  toast('Enter a non-negative whole number.');
  return;
 }
 if(value===p.monthlySales)return;
 const previous=p.monthlySales;
 try{p.monthlySales=value;save()}
 catch(err){p.monthlySales=previous;input.value=previous??'';toast(err.message);return}
 toast('Monthly sales saved.');
 if(view==='inventory'||view==='alerts'){
  refreshInventory(true);
  const s=stats();
  $('#alertCount').textContent=s.out+s.low;
  if(typeof refreshNotices==='function')refreshNotices();
 }else render();
});
$('#file').onchange=async e=>{let f=e.target.files[0];if(!f)return;try{cloud.readingFile=true;importText(await uploadRows(f),true,variationUpload)}catch(err){toast(err.message)}finally{variationUpload=false;cloud.readingFile=false;e.target.value=''}};
$('#backupFile').onchange=async e=>{try{let f=e.target.files[0];if(!f)return;cloud.readingFile=true;let x=JSON.parse(await f.text());if((x.stockpilotAccount??'shared')!==selectedAccount)throw Error('This backup belongs to another account. Switch to that account to restore it.');delete x.stockpilotAccount;if(!Array.isArray(x.products)||!Array.isArray(x.moves))throw Error('Invalid backup file.');normalizeWorkspace(migrate(x));fillWarehouseCodes(x);checkWorkspace(x);if(x.products.some(p=>fields.some(([k,l,t])=>t==='number'?(p[k]===null?!['views','oosViews','monthlySales'].includes(k):typeof p[k]!=='number'||!Number.isFinite(p[k])||p[k]<0):typeof p[k]!=='string'))||new Set(x.products.map(p=>p.sku)).size!==x.products.length)throw Error('Invalid backup file.');if(confirm('Replace all records in '+(currentAccount?.name||'Main account')+' with this backup?')){storeWorkspace(x);data=x;bulk.rows=[];go('dashboard');toast('Backup restored.')}}catch(err){toast(err.message)}finally{cloud.readingFile=false;e.target.value=''}};

/* Forecasts and warehouse locations */
const lotTotal=p=>(p.lots||[]).reduce((sum,l)=>sum+l.qty,0);
const unassigned=p=>p.stock-lotTotal(p);
const coverage=p=>Number(p.monthlySales)>0?availableQty(p)/p.monthlySales:null;
function coverBadge(p){let c=coverage(p);return '<span class="badge '+(c===null?'gray':c<1?'red':c<2?'orange':'green')+'">'+(c===null?(p.monthlySales===0?'No demand':'Not set'):c.toFixed(2)+' mo')+'</span>'}
function charts(){
 const active=data.products.filter(p=>p.active!==false);let products=active.filter(p=>p.monthlySales!==null).sort((a,b)=>b.monthlySales-a.monthlySales),top=products.slice(0,8),max=Math.max(1,...top.flatMap(p=>[availableQty(p),p.monthlySales]));
 let groups=[['Under 1 month',products.filter(p=>coverage(p)!==null&&coverage(p)<1).length,'#d75766'],['1–2 months',products.filter(p=>coverage(p)>=1&&coverage(p)<2).length,'#e0a348'],['2+ months',products.filter(p=>coverage(p)>=2).length,'#34a779'],['No sales / not set',active.filter(p=>coverage(p)===null).length,'#a5afbe']];
 return '<div class="twocol chart-row"><section class="panel"><div class="panelhead"><div><h2><svg class="sp-icon" aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18 M8 16v-5 M13 16V5 M18 16V8"/></svg>Stock vs monthly sales</h2><p class="note">Top 8 products by monthly demand</p></div></div><div class="legend"><span><i class="dot" style="background:var(--chart-main)"></i>Available units</span><span><i class="dot" style="background:var(--chart-alt)"></i>Monthly sales</span></div>'+(top.length?top.map(p=>'<div class="chart-item"><div class="chart-name" title="'+esc(p.name)+'">'+esc(p.sku)+'</div><div class="chart-bars"><div class="chart-track"><div style="width:'+availableQty(p)/max*100+'%;background:var(--chart-main)"></div><span>'+fmt(availableQty(p))+'</span></div><div class="chart-track"><div style="width:'+p.monthlySales/max*100+'%;background:var(--chart-alt)"></div><span>'+fmt(p.monthlySales)+'</span></div></div></div>').join(''):'<p class="empty">Enter monthly sales to see this chart.</p>')+'</section><section class="panel"><div class="panelhead"><div><h2><svg class="sp-icon" aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3a9 9 0 1 0 11 11H10z M14 2v8h8a9 9 0 0 0-8-8z"/></svg>Inventory coverage</h2><p class="note">Products grouped by months of stock remaining</p></div></div>'+groups.map(([label,n,c])=>'<div class="coverage-row"><div><span>'+label+'</span><strong>'+n+' SKU'+(n!==1?'s':'')+'</strong></div><div class="coverage-track"><div style="width:'+n/Math.max(1,active.length)*100+'%;background:'+c+'"></div></div></div>').join('')+'<p class="note">Coverage = available stock ÷ expected monthly sales. Forecast assumes demand remains constant.</p></section></div>'
}
function lotGroups(products=data.products){return products.flatMap(p=>{let groups=new Map();for(let l of p.lots){if(!groups.has(l.number))groups.set(l.number,{p,number:l.number,code:l.lotBarcode,boxes:[]});groups.get(l.number).boxes.push(l)}return [...groups.values()]})}
function barcodeEntries(products=data.products){return [...products.flatMap(p=>[{code:p.barcode,p,lot:null},...p.lots.map(l=>({code:l.barcode,p,lot:l}))]),...lotGroups(products).map(g=>({code:g.code,p:g.p,lot:null,group:g}))].filter(x=>x.code)}
function boxLabel(p,l){return {p,code:l.barcode,number:l.number,box:l.box,qty:l.qty,kind:'BOX'}}
function lotLabel(g){return {p:g.p,code:g.code,number:g.number,qty:g.boxes.reduce((n,l)=>n+l.qty,0),kind:'LOT'}}
function labelsForAll(){return [...lotGroups().map(lotLabel),...data.products.flatMap(p=>p.lots.map(l=>boxLabel(p,l)))]}
function validateBarcode(code,skipSku,skipLot){if(!code)return;let hit=barcodeEntries().find(x=>x.code===code&&!(x.p.sku===skipSku&&(skipLot?x.lot?.id===skipLot:!x.lot&&!x.group)));if(hit)throw Error('Barcode already used by '+hit.p.sku+(hit.lot?' / '+hit.lot.number:''));}
function validateAll(ps){
 let codes=new Set();
 for(let p of ps){
   if(!Array.isArray(p.lots)||!Number.isInteger(p.stock)||p.stock<0||!p.lots.every(l=>l&&typeof l.id==='string'&&typeof l.number==='string'&&l.number.trim()&&typeof l.box==='string'&&typeof l.barcode==='string'&&Number.isInteger(l.qty)&&l.qty>=0)||new Set(p.lots.map(l=>l.id)).size!==p.lots.length||lotTotal(p)>p.stock)throw Error('Invalid lot quantities for '+p.sku);
   if(p.stockAlert!=null&&(!Number.isSafeInteger(p.stockAlert)||p.stockAlert<0))throw Error('Invalid stock alert for '+p.sku);
   if(p.monthlySales!==null&&(!Number.isInteger(p.monthlySales)||p.monthlySales<0))throw Error('Invalid monthly sales for '+p.sku);
 }
 for(let x of barcodeEntries(ps)){if(codes.has(x.code))throw Error('Duplicate barcode: '+x.code);codes.add(x.code);}
}
function locationOptions(p,selected=''){return allLocationOptions(p,selected)}
function moveStock(p,lotId,type,n,note='',scanCode=''){
 if(typeof canAction==='function'&&!canAction('stock'))throw Error('Stock access required.');
 if(!Number.isSafeInteger(n)||n<0||(type!=='Set quantity'&&n===0))throw Error('Enter a positive whole quantity (zero allowed for set quantity).');
 let {l,id,qty:current}=stockLocation(p,lotId);
 if(!data.warehouses.some(w=>w.id===id)||(lotId&&!l&&!String(lotId).startsWith('wh:')))throw Error('Select a valid stock location.');
 let label=whName(id)+(l?' / '+l.number+' / '+l.box:' / Loose stock');
 if(type==='Allocate existing stock'){if(!l||n>freeAt(p,id))throw Error('Insufficient loose stock in this warehouse.');l.qty+=n;log(p,p.stock,type,n+' units allocated'+(note?' — '+note:''),label,l.barcode);return;}
 let result=type==='Stock in'||type==='Customer return'?current+n:type==='Stock out'?current-n:type==='Set quantity'?n:NaN;
 if(!Number.isSafeInteger(result)||result<0)throw Error('Insufficient units in this location.');
 let old=p.stock,delta=result-current;if(!Number.isSafeInteger(old+delta))throw Error('Invalid stock quantity.');if(l)l.qty=result;p.stock+=delta;p.warehouseStock[id]=(p.warehouseStock[id]||0)+delta;
 log(p,old,type,note,label,scanCode||(l?l.barcode:p.barcode)||'');
 Object.assign(data.moves.at(-1),{moveId:crypto.randomUUID(),warehouseId:id,locationToken:l?l.id:whToken(id),locationBefore:current,locationAfter:result,actor:cloud.actorName||cloud.role||'StockPilot'});
}
function lotsPage(){
 let total=data.products.reduce((s,p)=>s+lotTotal(p),0),count=data.products.reduce((s,p)=>s+p.lots.length,0);
 let list=data.products.flatMap(p=>p.lots.map(l=>({p,l})));
 let filtered=list.filter(({p,l})=>[p.name,p.sku,l.number,l.box,l.barcode,l.lotBarcode,whName(l.warehouseId)].join(' ').toLowerCase().includes(query.toLowerCase()));
 return '<div class="stats">'+stat('Total boxes / lots',fmt(count),'Physical stock locations')+stat('Allocated units',fmt(total),'Assigned to boxes')+stat('Unassigned units',fmt(stats().units-total),'Available for allocation')+stat('Barcodes',fmt(barcodeEntries().length),'Unique labels')+'</div><section class="panel"><div class="panelhead"><h2>Box and lot register</h2><div class="actions"><button class="secondary" data-act="export">Export Excel</button><button class="secondary" data-act="print-all">Print all labels</button><button class="primary" data-act="lot-add">+ Add box / lot</button></div></div><div class="toolbar"><input id="search" value="'+esc(query)+'" placeholder="Search lot, box, barcode or SKU"></div><div class="tablewrap"><table><thead><tr><th>Product / SKU</th><th>Warehouse</th><th>Lot number</th><th>Lot barcode</th><th>Box no.</th><th>Box barcode</th><th>Quantity</th><th>Actions</th></tr></thead><tbody>'+filtered.map(({p,l})=>'<tr><td><strong>'+esc(p.name)+'</strong><small>'+esc(p.sku)+'</small></td><td>'+esc(whName(l.warehouseId))+'</td><td>'+esc(l.number)+'</td><td class="code-num">'+esc(l.lotBarcode)+'</td><td>'+esc(l.box||'—')+'</td><td class="code-num">'+esc(l.barcode||'—')+'</td><td><strong>'+fmt(l.qty)+'</strong></td><td><button class="mini" data-act="print-box" data-sku="'+esc(p.sku)+'" data-lot="'+esc(l.id)+'">Print box</button> <button class="mini" data-act="print-lot" data-sku="'+esc(p.sku)+'" data-lot="'+esc(l.id)+'">Print lot</button> <button class="mini" data-act="lot-edit" data-sku="'+esc(p.sku)+'" data-lot="'+esc(l.id)+'">Edit label</button> <button class="mini" data-act="lot-move" data-sku="'+esc(p.sku)+'" data-lot="'+esc(l.id)+'">± Stock</button> <button class="mini" data-act="lot-release" data-sku="'+esc(p.sku)+'" data-lot="'+esc(l.id)+'">Unpack</button></td></tr>').join('')+'</tbody></table>'+(!filtered.length?'<div class="empty">No boxes match. Add a box and allocate existing stock or receive new stock.</div>':'')+'</div></section><section class="panel"><h2>Unassigned stock</h2><p class="note">These units are already counted in available stock but are not in any box record.</p><div class="tablewrap" style="margin-top:12px"><table><thead><tr><th>Product</th><th>Available</th><th>In boxes</th><th>Unassigned</th><th>Actions</th></tr></thead><tbody>'+data.products.map(p=>'<tr><td>'+esc(p.name)+'<small>'+esc(p.sku)+'</small></td><td>'+fmt(p.stock)+'</td><td>'+fmt(lotTotal(p))+'</td><td>'+fmt(unassigned(p))+'</td><td><button class="mini" data-act="lot-add" data-sku="'+esc(p.sku)+'">Add box</button></td></tr>').join('')+'</tbody></table></div></section>'
}
function lotModal(p,l){
 if(!data.products.length){toast('Add a product first.');return}let selected=p||data.products[0];
 modal(l?'Edit box label':'Add box / lot','<div class="fields"><label class="field wide">Product<select name="sku" '+(l?'disabled':'')+'>'+data.products.map(x=>'<option value="'+esc(x.sku)+'" '+(x.sku===selected.sku?'selected':'')+'>'+esc(x.sku+' — '+x.name)+' ('+unassigned(x)+' unassigned)</option>').join('')+'</select></label><label class="field">Lot number<input name="number" value="'+esc(l?.number||'')+'" placeholder="LOT-2026-001" required></label><label class="field">Box number<input name="box" value="'+esc(l?.box||'')+'" placeholder="Auto if empty"></label><label class="field wide">Box barcode<input name="barcode" value="'+esc(l?.barcode||'Automatically generated on save')+'" readonly></label>'+(l?'':'<label class="field">Warehouse<select name="warehouse">'+warehouseOptions()+'</select></label><label class="field">Stock source<select name="source"><option>Allocate existing stock</option><option>Receive new stock</option></select></label><label class="field">Quantity<input name="qty" type="number" min="0" step="1" value="0" required></label>')+'</div><p class="note">A unique box barcode is generated automatically. Boxes with the same product and lot number share one separate lot barcode. Print both labels from the register.</p>',fd=>{
 let target=l?selected:data.products.find(x=>x.sku===fd.get('sku')),number=fd.get('number').trim(),box=fd.get('box').trim();if(!target||!number)throw Error('Product and lot number are required.');
 if(!box){let i=1;do{box='BOX-'+String(i++).padStart(3,'0')}while(target.lots.some(x=>x!==l&&x.number===number&&x.box===box))}
 let used=new Set(barcodeEntries().map(x=>x.code)),barcode=l?.barcode||newWarehouseCode('BX',used),sameLot=target.lots.find(x=>x!==l&&x.number===number),lotBarcode=sameLot?.lotBarcode||(l?.number===number?l.lotBarcode:'')||newWarehouseCode('LT',used);
 if(target.lots.some(x=>x!==l&&x.number===number&&x.box===box))throw Error('This lot and box combination already exists.');
 if(barcode&&barcodeEntries().some(x=>x.code===barcode&&x.lot!==l))throw Error('Barcode is already in use.');
 if(l){Object.assign(l,{number,box,barcode,lotBarcode});}
 else{let qty=Number(fd.get('qty')),receive=fd.get('source')==='Receive new stock',warehouseId=fd.get('warehouse')||MAIN;if(!data.warehouses.some(w=>w.id===warehouseId)||!Number.isSafeInteger(qty)||qty<0)throw Error('Invalid quantity or warehouse.');if(!receive&&qty>freeAt(target,warehouseId))throw Error('Not enough loose stock in this warehouse.');let old=target.stock,newLot={id:crypto.randomUUID(),number,box,barcode,lotBarcode,qty,warehouseId};target.lots.push(newLot);if(receive){target.stock+=qty;target.warehouseStock[warehouseId]=(target.warehouseStock[warehouseId]||0)+qty;}log(target,old,receive?'Stock in':'Allocate box',qty+' units '+(receive?'received':'allocated'),number+(box?' / '+box:''),barcode)}
 save();render();toast('Box saved. Lot and box labels are ready to print.');});
}
function lotAdjust(p,l){return whAdjustModal(p,l)}
function scanPage(){return warehouseDraft.focused?whModePage():bulkScanPage()}
let activeScan=null;
function findBarcode(code){bulkFindBarcode(code)}
$('#scanBtn').onclick=()=>{if(typeof enterWarehouseMode==='function')enterWarehouseMode();else{go('scan');$('#scanCode').focus()}};
document.addEventListener('submit',e=>{if(e.target.id==='scanLookup'){e.preventDefault();findBarcode(new FormData(e.target).get('code'))}if(e.target.id==='scanMovement'){e.preventDefault();if(!activeScan)return;try{let fd=new FormData(e.target),{p,lot,code}=activeScan;moveStock(p,lot?.id||fd.get('lot'),fd.get('type'),Number(fd.get('qty')),fd.get('note'),code);save();toast('Transaction recorded.');render();$('#scanCode').focus();activeScan=null;}catch(err){toast(err.message)}}});
document.addEventListener('click',e=>{let b=e.target.closest('[data-act]');if(!b)return;let p=data.products.find(x=>x.sku===b.dataset.sku),l=p?.lots.find(x=>x.id===b.dataset.lot);switch(b.dataset.act){case 'lot-add':lotModal(p);break;case 'lot-edit':if(l)lotModal(p,l);break;case 'lot-move':if(l)lotAdjust(p,l);break;case 'lot-release':if(l&&confirm('Unpack '+l.qty+' units into unassigned stock and remove this box record?')){let old=p.stock,qty=l.qty;p.lots=p.lots.filter(x=>x!==l);log(p,old,'Unpack box',qty+' units moved to unassigned',l.number,l.barcode);save();render();toast('Box unpacked. Total stock unchanged.')}break;case 'print-box':if(l)printWarehouseLabels([boxLabel(p,l)]);break;case 'print-lot':if(l){let g=lotGroups().find(g=>g.p===p&&g.number===l.number);if(g)printWarehouseLabels([lotLabel(g)])}break;case 'print-all':printWarehouseLabels(labelsForAll());break;case 'lots-export':download('stockpilot-lots.csv',csv(['sku','asin','lotNumber','boxNumber','barcode','quantity'],data.products.flatMap(x=>x.lots.map(y=>[x.sku,x.asin,y.number,y.box,y.barcode,y.qty]))));break;case 'camera':startCamera();break;case 'camera-stop':stopCamera();break;case 'scan-fill':$('#scanCode').value=b.dataset.code;findBarcode(b.dataset.code);break}});
initializeCloud();

function simpleProductFields(a,p){
  const field=([k,l,t])=>'<label class="field '+(k==='name'?'wide':'')+'">'+l+(t==='select'?'<select name="'+k+'">'+['FBA','FBM','Other'].map(c=>'<option '+(a[k]===c?'selected':'')+'>'+c+'</option>').join('')+'</select>':'<input name="'+k+'" '+(k==='brand'?'list="brandNames" ':'')+'type="'+t+'" value="'+esc(a[k])+'" '+(t==='number'?'min="0" step="'+(['bb','costPrice','salePrice'].includes(k)?'0.01':'1')+'" ':'')+(k==='stockAlert'?'placeholder="Auto" ':'')+(k==='bb'?'max="100" ':'')+(!['sku','asin','views','oosViews','monthlySales','stockAlert','barcode','category','productTag','color'].includes(k)?'required ':'')+(k==='sku'?(p?'readonly':'placeholder="Auto if blank"'):'')+'>')+'</label>';
  return productLayout(a,p,field);
}

function stockRanks(products){
  const high=products.filter(p=>availableQty(p)>0).sort((a,b)=>availableQty(b)-availableQty(a)).slice(0,4);
  const low=products.filter(p=>status(p)==='low').sort((a,b)=>availableQty(a)-availableQty(b)).slice(0,4);
  const chart=(title,rows,filter,empty)=>`<section class="panel rank-${filter}"><div class="panelhead"><h2>${title}</h2><button class="inv-link" data-ov-status="${filter}">View all</button></div>
    ${rows.map(p=>{
      const limit=filter==='low'?reorder(p):availableQty(high[0]);
      return `<div class="ov-location"><div><span>${esc(p.name)} · ${esc(p.sku)}</span><b>${fmt(availableQty(p))}${filter==='low'?' / '+fmt(limit):''}</b></div>
      <div class="ov-track"><i style="width:${100*availableQty(p)/limit}%"></i></div></div>`;
    }).join('')||`<p class="empty">${empty}</p>`}
    <small>${filter==='low'?'Units available / reorder level':'Units available · highest first'}</small></section>`;
  return '<div class="ov-pair">'+chart('Highest stock',high,'all','No positive stock yet.')+chart('Low stock',low,'low','No products below the reorder threshold.')+'</div>';
}

function categoryStockSplit(products){
  const groups=new Map();
  let total=0;
  for(const p of products){
    const label=String(p.category||'').trim()||'Uncategorised';
    const key=label.toLowerCase();
    if(!groups.has(key))groups.set(key,{label,units:0});
    groups.get(key).units+=availableQty(p);
    total+=availableQty(p);
  }
  return [...groups.values()].sort((a,b)=>b.units-a.units||a.label.localeCompare(b.label))
    .map(g=>({...g,percent:total?100*g.units/total:0}));
}
function categoryStockPanel(products){
  const rows=categoryStockSplit(products);
  const palette=['#52d7ce','#91adff','#ffcb72','#d4a5ff','#ff96ab','#a4e47b'];
  const share=n=>n>0&&n<0.1?'&lt;0.1%':n>99.9&&n<100?'&gt;99.9%':Number(n.toFixed(1))+'%';
  return `<div class="ov-categories">
    <h2>Stock by category</h2><p>Share of available units</p>
    ${rows.length?`<div class="ov-distribution" aria-hidden="true">${rows.map((row,i)=>`<i style="width:${row.percent}%;background:${palette[i%palette.length]}"></i>`).join('')}</div>
    <ul aria-label="Category quantities and percentages" ${rows.length>5?'tabindex="0"':''}>${rows.map((row,i)=>`<li><span><i style="background:${palette[i%palette.length]}"></i>${esc(row.label)}</span><span>${fmt(row.units)} ${row.units===1?'unit':'units'}</span><strong>${share(row.percent)}</strong></li>`).join('')}</ul>`:'<p>No products yet.</p>'}
  </div>`;
}

const weekDays=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
function weekRange(now=Date.now()){
 const day=86400000,offset=19800000,end=Math.floor((now+offset)/day)*day-offset;
 const label=t=>new Date(t+offset).toISOString().slice(0,10);
 return {start:end-7*day,end,label:label(end-7*day)+' to '+label(end-day)};
}
function weekSheets(d,range){
 const events=d.moves.filter(m=>Date.parse(m?.date)>=range.start&&Date.parse(m.date)<range.end);
 const tags=new Map(d.products.map(p=>[p.sku,String(p.productTag||'').trim()||'Untagged']));
 const groups=new Map();
 function group(sku){
   const tag=tags.get(sku)||'Untagged';
   if(!groups.has(tag))groups.set(tag,{tag,items:[],events:[],inQty:0,outQty:0,stock:0});
   return groups.get(tag);
 }
 for(const p of d.products){const g=group(p.sku);g.items.push(p);g.stock+=p.stock}
 for(const m of events){
   const g=group(m.sku);g.events.push(m);
   if(m.delta>0)g.inQty+=m.delta;else if(m.delta<0)g.outQty-=m.delta;
 }
 const sorted=[...groups.values()].sort((a,b)=>a.tag.localeCompare(b.tag,'en-IN'));
 return {
 'Product Tag Summary':[['Product Tag','SKUs','Available now','Stock in','Stock out','Net change'],...sorted.map(g=>[g.tag,g.items.length,g.stock,g.inQty,g.outQty,g.inQty-g.outQty])],
 'Current stock':[['Product Tag','SKU','Product','Color','Available now'],...sorted.flatMap(g=>g.items.map(p=>[g.tag,p.sku,p.name,p.color||'',p.stock]))],
 'Weekly movements':[['Product Tag','Date and time (IST)','SKU','Action','Quantity change'],...sorted.flatMap(g=>g.events.map(m=>[g.tag,new Date(Date.parse(m.date)+19800000).toISOString().slice(0,19).replace('T',' '),m.sku,m.type,m.delta]))]};

}
function weeklyPanel(){
 return `<section class="panel weekly-panel"><h2>Weekly inventory report</h2>
 <p>All companies · ${weekRange().label} (IST)</p>
 <p>Stock grouped by company and current Product Tag and stock movements from the last 7 complete days.</p>
 <button type="button" class="secondary" id="downloadWeek">Export all companies (.xlsx)</button>
 <button type="button" id="sampleWeek" class="secondary">Download sample</button>
 <hr><h3>Automatic email · Pending activation</h3><p>Monday at 9 AM IST. You can save a recipient now. Delivery is off until the scheduling account is connected and you enable email.</p>
 <form id="weekForm"><fieldset disabled>
 <label class="field">Send to<input type="email" name="recipient" maxlength="254" placeholder="name@company.com"></label>
 <label class="field">Every Monday at 9 AM IST<select hidden name="weekday">${weekDays.map((d,i)=>`<option value="${i}">${d}</option>`).join('')}</select></label>
 <label class="week-switch"><input type="checkbox" name="enabled" disabled> Email one Excel report for all companies</label>
 <button class="primary" type="submit">Save recipient</button></fieldset>
 <p role="status">Loading schedule…</p></form></section>`;
}
async function weeklyRequest(options={}){
 const res=await fetch('/api/weekly',options);
 const value=await res.json();
 if(!res.ok)throw Error(value.error||'Schedule unavailable');
 return value;
}
async function setupWeekly(){
 const form=document.querySelector('#weekForm');if(!form)return;
 const fields=form.querySelector('fieldset'),msg=form.querySelector('[role=status]'),{recipient,weekday,enabled}=form.elements;
 document.querySelector('#sampleWeek').onclick=()=>exportCompanies(true);
 document.querySelector('#downloadWeek').onclick=async e=>{
   const button=e.currentTarget;button.disabled=true;
   try{await exportCompanies(false)}catch{toast('Could not load all companies. Check cloud sync and retry.')}
   finally{button.disabled=false}
 };
 try{
   const s=await weeklyRequest();
   recipient.value=s.recipient;weekday.value=s.weekday;enabled.checked=!!s.enabled;
   fields.disabled=false;describe();
 }catch{msg.textContent='Connect to StockPilot online to manage email schedules.';return}
 form.oninput=()=>msg.textContent='Unsaved schedule changes';
 form.onsubmit=async e=>{
  e.preventDefault();
  if(enabled.checked&&!recipient.value.trim()){msg.textContent='Enter the recipient email first.';recipient.focus();return}
  const body=JSON.stringify({recipient:recipient.value.trim(),weekday:Number(weekday.value),enabled:enabled.checked});
  fields.disabled=true;msg.textContent='Saving…';
  try{await weeklyRequest({method:'PUT',headers:{'Content-Type':'application/json','X-StockPilot':'1'},body});describe()}
  catch(err){msg.textContent='Could not save. '+err.message}
  finally{fields.disabled=false}
 };
}
async function exportCompanies(sample){
 const range=weekRange(),sheets={'Companies':[['Company','Period (IST)','SKUs','Units now','Movements']]};
 const list=sample?[{name:'Main account'},{name:'Keyzone'},{name:'Stellar Drive'}]:await (async()=>{
   const res=await fetch('/api/accounts');if(!res.ok)throw Error();return (await res.json()).accounts;
 })();
 for(const [i,company] of list.entries()){
   let d;
   if(sample){
     const sku='SAMPLE-0'+(i+1);
     d={products:[{sku,name:['Key cover','Leather cover','Dashcam'][i],productTag:'Bestseller',color:'Black',stock:40+i*10},
       {sku:sku+'-B',name:['Flip key','Suede cover','Car charger'][i],productTag:'New launch',color:'Blue',stock:15+i},
       {sku:sku+'-C',name:['Smart key','Key strap','Holder'][i],productTag:'Bestseller',color:'Grey',stock:5+i}],
       moves:[{sku:sku+'-B',date:new Date(range.start+35000000).toISOString(),type:'Stock in',delta:5},{sku,date:new Date(range.start+36000000).toISOString(),type:'Stock in',delta:12},{sku,date:new Date(range.start+135000000).toISOString(),type:'Stock out',delta:-2}]};
   }else{
     const res=await fetch('/api/workspace?account='+encodeURIComponent(company.id));
     if(!res.ok)throw Error();
     d=(await res.json()).data;
     if(!d||d.demo)d={products:[],moves:[]};
   }
   const parts=weekSheets(d,range);
   sheets.Companies.push([company.name,range.label,d.products.length,d.products.reduce((n,p)=>n+p.stock,0),parts['Weekly movements'].length-1]);
   for(const [key,[header,...rows]] of Object.entries(parts)){
     sheets[key]??=[['Company',...header]];
     for(const row of rows)sheets[key].push([company.name,...row]);
   }
 }
 downloadWorkbook((sample?'SAMPLE-':'')+'All-companies-by-tag-'+range.label+'.xlsx',sheets);
}
