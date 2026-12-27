'use strict';

// Layout is private to this browser. Filter changes never save the stock workspace.
const invCollator = new Intl.Collator('en-IN', {numeric:true, sensitivity:'base'});
const invAvailable=p=>typeof availableQty==='function'?availableQty(p):p.stock;
const invReserved=p=>typeof committedQty==='function'?committedQty(p):0;
const invIncoming=p=>typeof incomingQty==='function'?incomingQty(p):0;
const invNeedsStock=p=>p.active!==false&&status(p)!=='in';
const invColumns = [
  {id:'name', label:'Product / SKU', sort:'Name', text:true, cell:invProduct},
  {id:'onHand', label:'On hand', value:p=>p.stock, extra:true},
  {id:'reserved', label:'Reserved', value:invReserved, extra:true},
  {id:'incoming', label:'Incoming', value:invIncoming, extra:true},
  {id:'productTag',label:'Product Tag',text:true},
  {id:'bins',label:'Rack / Bin',text:true,value:p=>binLabel(p)},
  {id:'boxNumber',label:'Box Number',text:true,value:p=>boxNumbers(p)},
  {id:'color', label:'Color', text:true},
  {id:'asin', label:'ASIN', text:true},
  {id:'brand', label:'Brand', text:true, extra:true},
  {id:'category', label:'Category', text:true, extra:true},
  {id:'barcode', label:'Barcode', text:true, extra:true},
  {id:'channel', label:'Channel', text:true},
  {id:'stock', label:'Available', value:invAvailable, cell:p=>`<strong class="${invAvailable(p)<=0?'red':''}">${fmt(invAvailable(p))}</strong>`},
  {id:'monthlySales', label:'Monthly sales', cell:p=>`<input class="monthly-input" aria-label="Monthly sales for ${esc(p.sku)}" type="number" min="0" step="1" placeholder="Enter" data-monthly="${esc(p.sku)}" value="${esc(p.monthlySales)}">`},
  {id:'coverage', label:'Stock coverage', value:p=>coverage(p), cell:p=>coverBadge(p)},
  {id:'orders', label:'15d orders'},
  {id:'units', label:'15d units', extra:true},
  {id:'bb', label:'Buy Box', cell:p=>esc(p.bb)+'%'},
  {id:'reorder', label:'Reorder at', value:p=>reorder(p)},
  {id:'salePrice', label:'Selling price', extra:true, cell:p=>money(p.salePrice)},
  {id:'costPrice', label:'Cost price', extra:true, cell:p=>money(p.costPrice)},
  {id:'boxed', label:'Boxed stock', extra:true, value:p=>lotTotal(p)},
  {id:'loose', label:'Loose stock', extra:true, value:p=>unassigned(p)},
  {id:'status', label:'Status', text:true, value:p=>status(p), cell:p=>badge(p)},
  {id:'actions', label:'Actions', cell:p=>`<button class="mini" data-act="adjust" data-sku="${esc(p.sku)}">± Stock</button> <button class="mini" data-act="edit" data-sku="${esc(p.sku)}">Edit</button>`}
];
// Preserve the persisted default sentinel used by older workspaces and dashboard reports.
const invDefaultColumns = invColumns.filter(c=>!c.extra).map(c=>c.id);
const invCompactColumns=['name','stock','onHand','reserved','incoming','reorder','color','productTag','boxNumber','bins'];
function displayedInventoryColumns(){
  const {mode,detailed,columns}=invLayout();
  if(detailed||columns.join()!==invDefaultColumns.join())return columns;
  return mode==='cards'?invColumns.map(c=>c.id):invCompactColumns;
}
const invSortFields = [...invColumns.filter(c=>c.id!=='actions'), {id:'sku', label:'SKU', text:true}];
const invRanges = [
  ['stock','Available','min','max'], ['salePrice','Selling price (₹)','saleMin','saleMax',0.01],
  ['monthlySales','Monthly sales','salesMin','salesMax'], ['orders','15d orders','ordersMin','ordersMax'],
  ['bb','Buy Box (%)','bbMin','bbMax',0.01], ['reorder','Reorder at','reorderMin','reorderMax'],
  ['costPrice','Cost price (₹)','costMin','costMax',0.01], ['units','15d units','unitsMin','unitsMax'],
  ['onHand','On hand','handMin','handMax'], ['reserved','Reserved','reservedMin','reservedMax'], ['incoming','Incoming','incomingMin','incomingMax']
];
const invDefaults = {
  search:'', status:'', brand:'', channel:'', category:'', color:'', sku:'', sort:'', period:'', eligible:'', location:'',
  ...Object.fromEntries(invRanges.flatMap(([, ,lo,hi])=>[[lo,''],[hi,'']]))
};
const invFilters={...invDefaults};
let invExpanded=false;
const inventoryPhone=globalThis.window?.matchMedia?.('(max-width:700px)');
let phoneWideTable=false;
// Rebuild only this panel when the viewport crosses the phone breakpoint.
inventoryPhone?.addEventListener?.('change',()=>{
  const panel=document.querySelector('#content .inv-work');
  if(panel&&['inventory','alerts'].includes(view))panel.outerHTML=inventory();
});

function readInventoryPrefs(storageKey=scopedKey('stockpilot-inventory-layout-v1')){
  let saved;
  try {saved=JSON.parse(localStorage.getItem(storageKey))} catch {}
  const keys=saved?.columns;
  if(Array.isArray(keys)&&keys.length&&!(saved.version>=3)&&!keys.includes('productTag')&&keys.includes('name')&&keys.filter(k=>invColumns.some(c=>c.id===k)).length>2)keys.push('productTag');
  if(Array.isArray(keys)&&keys.includes("name")&&keys.filter(k=>invColumns.some(c=>c.id===k)).length>2&&!(saved.version>=4)&&!keys.includes("boxNumber"))keys.push("boxNumber");
  if(Array.isArray(keys)&&keys.includes("boxNumber")&&!(saved.version>=5)&&!keys.includes("bins"))keys.push("bins");
  // Upgrade the previous default and Show all layouts once, leaving custom choices alone.
  if(Array.isArray(keys)&&!saved.version&&invDefaultColumns.every(id=>id==='color'||keys.includes(id))&&!keys.includes('color'))keys.push('color');
  return {
    ...(saved?.detailed?{detailed:true}:{}),mode:['cards','products','variants'].includes(saved?.mode)?saved.mode:'table',
    columns:Array.isArray(keys)&&(!keys.length||keys.some(k=>invColumns.some(c=>c.id===k)))
      ?[...new Set(keys.filter(k=>invColumns.some(c=>c.id===k)))]:[...invDefaultColumns]
  };
}
const invPrefs=readInventoryPrefs();
function inventoryScope(){
  return JSON.stringify([selectedAccount,cloud.cacheScope||cacheSuffix||'owner',view]);
}
// Alerts must not inherit a variants-only layout from All inventory.
let alertPrefs,alertPrefsKey;
function invLayout(){
  if(view!=='alerts')return invPrefs;
  const key='stockpilot-alert-layout-v1:'+inventoryScope();
  if(alertPrefsKey!==key){
    alertPrefsKey=key;
    alertPrefs=readInventoryPrefs(key);
    if(alertPrefs.mode==='variants')alertPrefs.mode='table';
  }
  return alertPrefs;
}
function saveInventoryPrefs(layout=invPrefs){
  const key=layout===invPrefs?scopedKey('stockpilot-inventory-layout-v1'):alertPrefsKey;
  try {localStorage.setItem(key,JSON.stringify({...layout,version:5}))}
  catch {toast('Layout changed for this session. Browser storage is unavailable.')}
}
function resetInventory(statusFilter='all'){
  inventoryPage=1;itemState='all';
  phoneWideTable=false;
  picking=false; picked.clear(); activeGroup='';
  Object.assign(invFilters,invDefaults);
  if(statusFilter==='eligible')invFilters.eligible='yes';
  else if(statusFilter!=='all')invFilters.status=statusFilter;
  invExpanded=false;
}
// Navigation state is transient. Only explicitly saved filter sets go to local storage.
const inventoryContexts=new Map();
let pendingInventoryScroll=null;
function currentInventoryFilter(){
  return {filters:{...invFilters},itemState,group:activeGroup};
}
function applyInventoryFilter(snapshot){
  resetInventory();
  for(const key of Object.keys(invDefaults)){
    const value=snapshot?.filters?.[key];
    if(typeof value==='string')invFilters[key]=value;
  }
  if(view==='inventory'&&['active','inactive'].includes(snapshot?.itemState))itemState=snapshot.itemState;
  activeGroup=typeof snapshot?.group==='string'?snapshot.group:'';
}
function saveInventoryContext(){
  if(!['inventory','alerts'].includes(view))return;
  const tables=Array.from(document.querySelectorAll('#inv-results .tablewrap'),t=>[t.scrollLeft,t.scrollTop]);
  const snapshot={...currentInventoryFilter(),page:inventoryPage,limit:inventoryLimit,expanded:invExpanded,phoneWideTable,
    scroll:{x:window.scrollX||0,y:window.scrollY||0,tables}};
  inventoryContexts.set(inventoryScope(),snapshot);
  return snapshot;
}
function prepareInventoryContext(filter){
  pendingInventoryScroll=null;
  if(!['inventory','alerts'].includes(view))return;
  const snapshot=filter==null?inventoryContexts.get(inventoryScope()):null;
  if(!snapshot){
    resetInventory(filter??'all');
    // Explicit dashboard drill-downs should include standalone products as well.
    if(filter!=null&&invLayout().mode==='variants')invLayout().mode='table';
    return;
  }
  applyInventoryFilter(snapshot);
  inventoryPage=snapshot.page;
  inventoryLimit=snapshot.limit;
  invExpanded=snapshot.expanded;
  phoneWideTable=snapshot.phoneWideTable;
  pendingInventoryScroll={scope:inventoryScope(),...snapshot.scroll};
}
function restoreInventoryContext(){
  const target=pendingInventoryScroll;
  pendingInventoryScroll=null;
  if(!target||target.scope!==inventoryScope())return false;
  document.querySelectorAll('#inv-results .tablewrap').forEach((table,i)=>{
    if(target.tables[i]){[table.scrollLeft,table.scrollTop]=target.tables[i]}
  });
  window.scrollTo?.(target.x,target.y);
  return true;
}
function openInventoryResult(sku){
  if(!data.products.some(p=>p.sku===sku))return toast('Product no longer available in this company.');
  openStockItem(sku);
}
function savedFilterKey(){return 'stockpilot-filters-v1:'+inventoryScope()}
function readSavedFilters(){
  try{
    const saved=JSON.parse(localStorage.getItem(savedFilterKey()));
    if(Array.isArray(saved))return saved.filter(s=>typeof s?.name==='string'&&s.filters&&typeof s.filters==='object');
  }catch{}
  return [];
}
function writeSavedFilters(list){
  try{localStorage.setItem(savedFilterKey(),JSON.stringify(list))}
  catch{throw Error('Cannot save filters. Check browser storage and try again.')}
}
function saveNamedFilter(rawName){
  const name=rawName.trim(),list=readSavedFilters();
  if(!name||name.length>60)throw Error('Enter a filter name of 1–60 characters.');
  if(invRangeError())throw Error(invRangeError());
  const index=list.findIndex(entry=>entry.name.toLowerCase()===name.toLowerCase());
  if(index!==-1&&!confirm('Replace saved filters for “'+list[index].name+'”?'))return false;
  list[index===-1?list.length:index]={name,...currentInventoryFilter()};
  writeSavedFilters(list);
  return true;
}
function openSavedFilters(){
  const label=view==='alerts'?'Stock alerts':'All inventory';
  modal('Saved filters',`<p class="note">${esc(companyName())} · ${label} · Saved for you on this browser.</p>
    <div id="inv-saved-list"></div>
    <label class="field">Save current filters and sort order<input type="text" name="filterName" maxlength="60" required placeholder="Filter name"></label>`,fd=>{
      if(saveNamedFilter(fd.get('filterName')))toast('Filter saved.');
    },'Save filters');
  const box=$('#inv-saved-list');
  function draw(){
    const entries=readSavedFilters();
    box.innerHTML=entries.map(({name},index)=>`<div>
      <button type="button" class="inv-link" data-apply="${index}">${esc(name)}</button>
      <button type="button" class="secondary" aria-label="Remove ${esc(name)}" data-remove="${index}">Remove</button>
      </div>`).join('')||'<p>No saved filters yet.</p>';
    box.onclick=e=>{
      const b=e.target.closest('button');
      if(!b)return;
      const {apply,remove}=b.dataset;
      if(apply!=null){
        applyInventoryFilter(entries[Number(apply)]);
        $('#dlg').close();
        render();
        $('#inv-results')?.scrollIntoView?.({block:'nearest'});
      }else if(remove!=null&&confirm('Remove saved filters for “'+entries[Number(remove)].name+'”?')){
        try{writeSavedFilters(entries.filter((_,i)=>i!==Number(remove)));draw()}catch(error){toast(error.message)}
      }
    };
  }
  draw();
}
function invValue(p,c){return c.value?c.value(p):p[c.id]}
function invCompare(c,dir){
  return (a,b)=>{
    const x=invValue(a,c),y=invValue(b,c);
    const missingX=x==null||x==='',missingY=y==null||y==='';
    if(missingX||missingY)return Number(missingX)-Number(missingY);
    return (dir==='desc'?-1:1)*(c.text?invCollator.compare(x,y):x-y);
  };
}
function invRangeError(){
  for(const [id,label,lo,hi,step] of invRanges){
    const min=invFilters[lo],max=invFilters[hi];
    for(const v of [min,max]){
      if(v==='')continue;
      const n=Number(v);
      if(!Number.isFinite(n)||n<0||(!step&&!Number.isSafeInteger(n)))return 'Enter a valid non-negative '+label.toLowerCase()+' value.';
      if(id==='bb'&&n>100)return 'Buy Box must be between 0 and 100%.';
    }
    if(min!==''&&max!==''&&Number(min)>Number(max))return label+' minimum cannot exceed the maximum.';
  }
  return '';
}
function inventoryRows(){
  const f=invFilters, needle=f.search.trim().toLowerCase();
  if(invRangeError())return [];
  const variants=invLayout().mode==='variants';
  const ranges=invRanges.filter(([, ,lo,hi])=>f[lo]!==''||f[hi]!=='').map(([id,,lo,hi])=>[invColumns.find(c=>c.id===id),lo,hi]);
  const rows=data.products.filter(p=>{
    if(view==='inventory'&&itemState!=='all'&&(p.active!==false)!==(itemState==='active'))return false;
    if(variants&&!p.variantFamily)return false;
    if(activeGroup&&!groupsOf(p).includes(activeGroup))return false;
    if(view==='alerts'&&!invNeedsStock(p))return false;
    if(f.status&&status(p)!==f.status)return false;
    if(f.eligible&&eligible(p)!==(f.eligible==='yes'))return false;
    if(f.brand&&brandKey(p.brand)!==brandKey(f.brand)||f.channel&&p.channel!==f.channel||f.sku&&p.sku!==f.sku)return false;
    if(f.category&&(p.category||'')!==(f.category===':none'?'':f.category))return false;
    if(f.color&&(p.color||'')!==(f.color===':none'?'':f.color))return false;
    if(f.location&&warehouseStock(p,f.location)<=0)return false;
    if(f.period){
      const months=coverage(p);
      if(f.period==='none'?months!==null:months===null||f.period!==(months<1?'low':months<2?'medium':'high'))return false;
    }
    for(const [column,lo,hi] of ranges){
      const n=invValue(p,column);
      if(n==null||f[lo]!==''&&n<Number(f[lo])||f[hi]!==''&&n>Number(f[hi]))return false;
    }
    return smartMatch(p,needle);
  });
  const [key,order]=f.sort.split(':');
  const field=invSortFields.find(c=>c.id===key);
  return field?rows.sort(invCompare(field,order)):rows;
}
function invProduct(p){
  const details=[p.sku];if(p.active===false)details.push('Inactive');
  if(view==='dashboard')details.push(p.brand,...(p.barcode?[p.barcode]:[]));
  return `<div class="tableProduct" ${view==='inventory'||view==='alerts'?`role="button" tabindex="0" data-open-item="${esc(p.sku)}"`:''}>${productPhoto(p)}<div><strong title="${esc(p.name)}">${esc(p.name)}</strong><small>${details.map(esc).join(' · ')}</small></div></div>`;
}
function invCell(p,c){
  if(c.cell)return c.cell(p);
  const value=invValue(p,c);
  return c.text?esc(value||'—'):fmt(value);
}
function invHeader(c,sortable){
  if(!sortable||c.id==='actions')return '<th scope="col">'+c.label+'</th>';
  const [key,order]=invFilters.sort.split(':');
  const active=key===c.id;
  const direction=active&&order==='asc'?'desc':'asc';
  return `<th scope="col" data-field="${c.id}" ${active?'aria-sort="'+(order==='asc'?'ascending':'descending')+'"':''}><button data-inv-sort="${c.id}:${direction}" title="Sort ${c.label} ${direction==='asc'?'ascending':'descending'}">${c.label}<i class="inv-sort-mark" aria-hidden="true"></i></button></th>`;
}
// The overview snapshot always uses its original full set of columns.
function table(ps,keys=invDefaultColumns.filter(id=>id!=='color'&&id!=='productTag'),sortable=false){
  const cols=keys.map(id=>invColumns.find(c=>c.id===id)).filter(Boolean);
  return `<div class="tablewrap${sortable?' inv-table':''}" tabindex="0" role="region" aria-label="Inventory table"><table><thead><tr>${sortable?'<th class="select-head">'+selectAllIcon(ps)+'</th>':''}${cols.map(c=>invHeader(c,sortable)).join('')}</tr></thead><tbody>${ps.map(p=>`<tr ${sortable?`data-detail-row="${esc(p.sku)}"`:''}>${sortable?`<td>${shortPick(p)}</td>`:''}${cols.map(c=>`<td data-field="${c.id}" data-label="${c.label}">${invCell(p,c)}</td>`).join('')}</tr>`).join('')}</tbody></table>${!ps.length?'<div class="empty">No products to show.</div>':''}</div>`;
}
function invCards(rows,keys){
  const cols=keys.map(id=>invColumns.find(c=>c.id===id)).filter(c=>c&&!["name","actions","stock","color"].includes(c.id));
  return `<div class="inv-cards">${rows.map(p=>`<article class="inv-card">${pickBox(p)}
    ${inactiveMark(p)}<details><summary title="Show product information">
      <span class="short-photo">${hasProductPhoto(p)?'<img referrerpolicy="no-referrer" loading="lazy" alt="" src="'+esc(p.image)+'">':layoutIcon('products')}</span>
      <strong>${esc(p.name)}</strong><small>SKU · ${esc(p.sku)}</small>
      <span class="grid-meta"><span>Color · ${esc(p.color||'—')}</span><b>Qty ${fmt(invAvailable(p))} available</b></span>
    </summary><button class="inv-link inv-card-more" data-open-item="${esc(p.sku)}">Open product</button>
    ${cols.length?`<dl>${cols.map(c=>`<div data-field="${c.id}"><dt>${c.label}</dt><dd>${invCell(p,c)}</dd></div>`).join('')}</dl>`:''}
    ${keys.includes('actions')?`<div class="inv-actions">${invColumns.find(c=>c.id==='actions').cell(p)}</div>`:''}
    </details>
  </article>`).join('')}</div>`;
}

// Product-only cards keep a single caption independent of column preferences.
function productCardWidth(value){
 const n=Number(value);
 return Number.isInteger(n)&&n>=150&&n<=650?n:325;
}
function savedCardWidth(){
 try{return productCardWidth(localStorage.getItem(scopedKey('stockpilot-card-width')))}catch{return 325}
}
function imageSizeTools(){
 const size=savedCardWidth();
 return `<div class="photo-scale">
 <label for="photoScale">Image size</label>
 <button type="button" data-resize="-25" aria-label="Smaller images">−</button>
 <input type="range" id="photoScale" min="150" max="650" step="25" value="${size}">
 <button type="button" data-resize="25" aria-label="Larger images">+</button>
 <output for="photoScale">${size} px</output>
 <button type="button" data-resize="reset">Reset</button></div>`;
}
function resizeProductGrid(input){
 const size=productCardWidth(input.value);
 const bar=input.closest('.photo-scale');
 bar.querySelector('output').textContent=size+' px';
 bar.nextElementSibling.style.setProperty('--photo-width',size+'px');
 try{localStorage.setItem(scopedKey('stockpilot-card-width'),String(size))}catch{}
}
document.addEventListener('input',e=>{
 if(e.target.id==='photoScale')resizeProductGrid(e.target);
 if(e.target.matches?.('.sp-square-export input')){
   const panel=e.target.closest('.sp-square-export'),size=e.target.valueAsNumber;
   panel.querySelector('small').textContent=e.target.validity.valid?size+' × '+size+' px · White background':'Enter a whole number from 1 to 2000 px.';
   panel.querySelector('button').disabled=!e.target.validity.valid;
 }
});
document.addEventListener('click',e=>{
 const b=e.target.closest('.photo-scale [data-resize]');if(!b)return;
 const input=b.parentElement.querySelector('input');
 input.value=b.dataset.resize==='reset'?325:Number(input.value)+Number(b.dataset.resize);
 resizeProductGrid(input);
});
function invProducts(rows){
  return `${imageSizeTools()}<div class="inv-products" style="--photo-width:${savedCardWidth()}px">${rows.map(p=>`<article class="inv-product">${pickBox(p)}${inactiveMark(p)}
    <div class="inv-picture" data-open-item="${esc(p.sku)}">
      ${hasProductPhoto(p)?`<img referrerpolicy="no-referrer" src="${esc(p.image)}" width="2000" height="2000" alt="" loading="lazy" decoding="async">`:''}
      <span class="inv-photo-symbol" role="img" aria-label="No product image"></span>
    </div>
    <button type="button" class="item-strip" data-open-item="${esc(p.sku)}" data-sku="${esc(p.sku)}" title="${esc([p.name,p.sku,'Available '+fmt(invAvailable(p)),p.color||'—'].join(' · '))}">
      <strong>${esc(p.name)}</strong><span>${esc(p.sku)}</span><b>Qty ${fmt(invAvailable(p))}</b><span>${esc(p.color||'—')}</span>
    </button>
  </article>`).join('')}</div>`;
}
document.addEventListener('error',event=>{
  if(event.target.matches?.('.inv-picture img'))event.target.remove();
  else if(event.target.matches?.('img[referrerpolicy="no-referrer"]')){
    const fallback=document.createElement('small');fallback.textContent='Image unavailable';event.target.replaceWith(fallback);
  }
},true);

function invOptions(options,value){
  return options.map(([v,label])=>`<option value="${esc(v)}"${value===v?' selected':''}>${esc(label)}</option>`).join('');
}
function invSelect(key,label,options,empty){
  const value=invFilters[key];
  // Preserve the current selection even if an edit removes its last matching product.
  if(value&&!options.some(([v])=>v===value))options.push([value,value]);
  return `<select aria-label="${label}" data-inv-filter="${key}" id="inv-${key}">${invOptions([['',empty],...options],value)}</select>`;
}
function invChoices(key){
  if(key==='brand')return brandSummary().map(b=>b.name).sort(invCollator.compare).map(v=>[v,v]);
  return [...new Set(data.products.map(p=>p[key]).filter(Boolean))].sort(invCollator.compare).map(v=>[v,v]);
}
function invSortChoices(){
  const first=['name','stock','salePrice','monthlySales','coverage','sku'];
  const fields=[...first.map(id=>invSortFields.find(c=>c.id===id)),...invSortFields.filter(c=>!first.includes(c.id))];
  return fields.flatMap(c=>['asc','desc'].map((dir,i)=>[c.id+':'+dir,
    (c.sort||c.label)+' · '+(c.text?['A–Z','Z–A']:['Low to high','High to low'])[i]]));
}
function invColumnMenu(){
  return `<details class="inv-columns" ${['products','variants'].includes(invLayout().mode)?'hidden':''}>
    <summary class="secondary"><span class="inv-icon inv-columns-icon" aria-hidden="true"></span>Columns</summary>
    <div class="inv-panel" role="group" aria-label="Visible columns">
      <div class="inv-menu-title"><strong>Visible columns</strong><button class="inv-link" data-inv="defaults">Reset to default</button></div>
      <button class="inv-link" data-inv="compact">Use compact layout</button><small>Drag or use arrows to reorder</small><div class="inv-checks">${columnChoices()}</div>
      <div class="inv-menu-bottom"><button class="inv-link" data-inv="show">Show all</button><button class="inv-link" data-inv="hide">Hide all</button><button class="primary" data-inv="done">Done</button></div>
    </div>
  </details>`;
}
function invAdvanced(){
  const categories=invChoices('category');
  if(data.products.some(p=>!p.category))categories.push([':none','Uncategorised']);
  const colors=invChoices('color');
  if(data.products.some(p=>!p.color))colors.push([':none','No color set']);
  const controls=[
    ['channel','Channel',invChoices('channel'),'All channels'],
    ['category','Category',categories,'All categories'],
    ['color','Color',colors,'All colors'],
    ['sku','SKU',invChoices('sku'),'All SKUs'],
    ['period','Stock coverage',[['low','Under 1 month'],['medium','1 to under 2 months'],['high','2 months or more'],['none','No demand / not set']],'Any coverage'],
    ['eligible','Amazon eligibility',[['yes','Eligible offers'],['no','Other offers']],'All offers'],
    ['location','Stocked in',data.warehouses.map(w=>[w.id,w.name]),'Any warehouse']
  ];
  function range([id,label,lo,hi,step=1]){
    const input=(key,place)=>`<input type="number" min="0" ${id==='bb'?'max="100"':''} step="${step}" inputmode="${step===1?'numeric':'decimal'}" data-inv-filter="${key}" placeholder="${place}" aria-label="${label} ${place.toLowerCase()}" value="${esc(invFilters[key])}">`;
    return `<fieldset><legend>${label}</legend><div>${input(lo,'Min')}<span>–</span>${input(hi,'Max')}</div></fieldset>`;
  }
  return `<div class="inv-advanced" id="inv-advanced" ${invExpanded?'':'hidden'}>
    <div class="inv-grid">${controls.map(args=>`<label>${args[1]}${invSelect(...args)}</label>`).join('')}${invRanges.slice(0,3).map(range).join('')}</div>
    <details class="inv-more" ${invRanges.slice(3).some(([, ,a,b])=>invFilters[a]||invFilters[b])?'open':''}><summary>More ranges</summary><div class="inv-grid">${invRanges.slice(3).map(range).join('')}</div></details>
  </div>`;
}
function invCount(rows){
  const units=rows.reduce((sum,p)=>sum+invAvailable(p),0);
  const variants=invLayout().mode==='variants';
  const total=data.products.filter(p=>(view!=='alerts'||invNeedsStock(p))&&(!variants||p.variantFamily)).length;
  if(variants){const n=new Set(rows.map(p=>p.variantFamily)).size;return fmt(rows.length)+(rows.length===1?' variant':' variants')+' · '+fmt(n)+(n===1?' family':' families')+' · '+fmt(units)+(units===1?' unit':' units')+' available'}
  return (rows.length===total?'':fmt(rows.length)+' of ')+fmt(total)+(total===1?' product':' products')+
    ' · '+fmt(units)+(units===1?' unit':' units')+' available';
}
function invActive(){
  return Object.keys(invDefaults).filter(k=>invFilters[k]!==''&&!['search','status','brand','sort'].includes(k));
}
function invChips(){
  const active=invActive();
  return activeGroup||itemState!=='all'||Object.keys(invFilters).some(k=>invFilters[k]!=='')?`<div class="inv-chips">
    ${active.map(key=>{
      const range=invRanges.find(([, ,lo,hi])=>lo===key||hi===key);
      const v=invFilters[key];
      const text=range?range[1]+(range[2]===key?' ≥ ':' ≤ ')+v:
        ({category:v===':none'?'Uncategorised':v,color:v===':none'?'No color set':'Color · '+v,location:'Stocked in '+whName(v),eligible:v==='yes'?'Eligible offers':'Other offers',
          period:({low:'Under 1 month',medium:'1 to under 2 months',high:'2 months or more',none:'No demand / not set'})[v],sku:'SKU '+v})[key]||v;
      return `<button class="inv-chip" data-inv-remove="${key}" aria-label="Remove ${esc(text)}">${esc(text)} <span aria-hidden="true">×</span></button>`;
    }).join('')}
    <button class="inv-link" data-inv="clear">Clear all filters</button></div>`:'';
}
// The inventory list is for finding a product. Its entire row opens the
// product sheet, or selects the SKU when bulk selection is active.
function phoneProductRows(rows){
 return '<div class="inv-phone-list inv-skim">'+rows.map(p=>{
  const sku=esc(p.sku),qty=fmt(invAvailable(p)),state=p.active===false?'inactive':status(p);
  const tone={out:'red',low:'orange',in:'green',inactive:''}[state];
  const label={out:'Out of stock',low:'Low stock',in:'Available',inactive:'Inactive'}[state];
  const description=[p.color,p.variantModel].filter(Boolean).map(esc);
  const name=esc(p.name);
  const title=`${productPhoto(p)}
    <span class="inv-skim-name"><strong>${name}</strong><small>${sku}${description.length?' · '+description.join(' · '):''}</small></span>
    <span class="inv-phone-available ${tone}"><b>${qty}</b>${label}</span>`;
  const control=picking?
    `<label class="inv-phone-row-head">
      <span class="pick-box"><input type="checkbox" data-pick-sku="${sku}" aria-label="Select ${sku}" ${picked.has(p.sku)?'checked':''}></span>
      <span class="inv-phone-product">${title}</span>
    </label>`:
    `<div class="inv-phone-row-head"><button type="button" class="inv-phone-product" data-open-item="${sku}" aria-haspopup="dialog" aria-label="${name} · ${sku}${description.length?' · '+description.join(' · '):''} · ${qty} available${state==='in'?'':' · '+label}">${title}
      <svg class="inv-skim-next" width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 4 6 6-6 6"/></svg>
    </button></div>`;
  return `<article class="inv-phone-row">${control}</article>`;
 }).join('')+'</div>';
}
function phoneInventoryRows(rows,variants=false){
  if(view==='inventory')return phoneProductRows(rows);
  const keys=variants?invCompactColumns:displayedInventoryColumns();
  const adjust=!picking&&(typeof canAction!=='function'||canAction('stock'));
  const edit=!picking&&(typeof canAction!=='function'||canAction('products'));
  const visible=keys.map(id=>invColumns.find(c=>c.id===id))
    .filter(c=>c&&!['name','stock','reserved','incoming','onHand','color','status','actions'].includes(c.id));
  return '<div class="inv-phone-list">'+rows.map(p=>{
    const sku=esc(p.sku),state=status(p);
    const summary=[p.color,p.variantModel].filter(Boolean);
    const extras=visible.map(c=>`<div><dt>${c.label}</dt><dd>${invCell(p,c)}</dd></div>`).join('')||
      `<div><dt>Reorder at</dt><dd>${fmt(reorder(p))}</dd></div>`;
    const title=`${productPhoto(p)}
      <span><strong>${esc(p.name)}</strong><small>${sku}${summary.length?' · '+summary.map(esc).join(' · '):''}</small>
      ${inactiveMark(p)}</span>
      <span class="inv-phone-available"><b class="${state==='out'?'red':state==='low'?'orange':'green'}">${fmt(invAvailable(p))}</b>Available</span>`;
    const head=picking?
      `<label class="inv-phone-row-head">
        <span class="pick-box"><input type="checkbox" data-pick-sku="${sku}" aria-label="Select ${sku}" ${picked.has(p.sku)?'checked':''}></span>
        <span class="inv-phone-product">${title}</span>
      </label>`:
      `<div class="inv-phone-row-head"><button type="button" class="inv-phone-product" data-open-item="${sku}">${title}</button></div>`;
    return `<article class="inv-phone-row">
      ${head}
      <div class="inv-phone-metrics"><span>On hand <b>${fmt(p.stock)}</b></span><span>Reserved <b>${fmt(invReserved(p))}</b></span><span>Incoming <b>${fmt(invIncoming(p))}</b></span></div>
      <div class="inv-phone-tools">
      ${adjust?`<button type="button" class="inv-link" data-act="adjust" data-sku="${sku}" aria-label="Adjust stock for ${sku}">± Stock</button>`:''}
      <details class="inv-phone-extra"><summary>Details${state!=='in'&&p.active!==false?badge(p):''}</summary>
        <dl>${extras}</dl>
        <button type="button" class="inv-link" data-open-item="${sku}">Open product</button>
        ${edit?`<button type="button" class="secondary" data-act="edit" data-sku="${sku}">Edit product</button>`:''}
      </details>
      </div>
    </article>`;
  }).join('')+'</div>';
}
function invResults(rows){
  const error=invRangeError();
  if(error)return `<div class="empty red" role="alert">${esc(error)}</div>`;
  const {mode,columns,detailed}=invLayout();
  if(mode==='variants')return familyView(rows);
  if(mode!=='products'&&!columns.length&&!(inventoryPhone?.matches&&view==='inventory'&&mode==='table'&&!phoneWideTable))return '<div class="empty">All columns are hidden. <button class="inv-link" data-inv="defaults">Restore default columns</button></div>';
  if(!rows.length&&view==='alerts'&&!data.products.some(invNeedsStock))return '<div class="empty">No active products need restocking.</div>';
  if(!rows.length){
    const clear=inventoryPhone?.matches&&(phoneFilterCount()||invFilters.search)?'<button type="button" class="inv-link" data-inv="clear">Clear search and filters</button>':'';
    return '<div class="empty">'+(data.products.length?'No products match your filters. '+clear:'No products yet. Add a product or import a CSV.')+'</div>';
  }
  if(mode==='products')return invProducts(rows);
  if(inventoryPhone?.matches&&mode==='table'){
    if(!phoneWideTable)return phoneInventoryRows(rows);
    return table(rows,displayedInventoryColumns(),true);
  }
  if(!detailed&&columns.join()===invDefaultColumns.join())return mode==='cards'?compactGrid(rows):compactList(rows);
  return mode==='cards'?invCards(rows,columns):table(rows,columns,true);
}
function filteredAlertsSheet(rows=inventoryRows()){
  return [['Company','SKU','Product','Brand','Color','Status','On hand','Reserved','Available','Incoming','Reorder at','Box Number','Rack / Bin'],
    ...rows.filter(invNeedsStock).map(p=>[companyName(),p.sku,p.name,p.brand,p.color||'',status(p)==='out'?'Out of stock':'Low stock',
      p.stock,invReserved(p),invAvailable(p),invIncoming(p),reorder(p),boxNumbers(p),binLabel(p)])];
}
function phoneFilterCount(){
  return Object.keys(invFilters).filter(k=>k!=='search'&&invFilters[k]!=='').length+
    Number(itemState!=='all')+Number(!!activeGroup);
}
function phoneInventoryActions(){
  const toggle=invLayout().mode==='table'?`<button type="button" class="inv-link" data-inv="phone-table" aria-pressed="${phoneWideTable}">${phoneWideTable?'Mobile list':'Full table'}</button>`:'';
  const action=picked.size?fmt(picked.size)+' selected':picking?'Cancel':'Select';
  return `<button type="button" class="inv-link" data-inv="phone-select">${action}</button>${toggle}`;
}
function phoneOptions(open){
  const panel=$('#inv-phone-options'),button=$('[data-inv="phone-tools"]');
  if(!panel||!button)return;
  panel.hidden=!open;
  button.setAttribute('aria-expanded',String(open));
  if(!open)button.focus({preventScroll:true});
  button.closest('.inv-work').scrollIntoView?.({block:'start'});
}
function inventory(){
  if(activeGroup&&!groupNames().includes(activeGroup))activeGroup="";
  const rows=inventoryRows();
  reconcileInventorySelection(rows);
  const statuses=[['out','Out of stock'],['low','Low stock']];
  if(view!=='alerts')statuses.push(['in','In stock']);
  const modes=[['table','List','List'],['cards','Product grid','Grid'],['variants','Product variations','Variations'],['products','Product photos','Photos']]
    .filter(([id])=>view!=='alerts'||id!=='variants');
  const phone=inventoryPhone?.matches;
  const count=`<h2 id="inv-count" aria-live="polite">${invCount(rows)}</h2>`;
  const search=`<label class="inv-search"><span aria-hidden="true"></span><input type="search" data-inv-filter="search" aria-label="Search inventory" enterkeyhint="search" autocapitalize="off" spellcheck="false" placeholder="${phone?'Search':'Name, SKU, tag, barcode, box or bin…'}" value="${esc(invFilters.search)}"></label>`;
  const controls=`<div class="inv-head">
      ${phone?'':count}
      <div class="inv-modes" role="group" aria-label="Stock view">${modes.map(([key,label,text])=>`<button data-inv-mode="${key}" aria-label="${label}" title="${label}" aria-pressed="${invLayout().mode===key}">${layoutIcon(key)}${text}</button>`).join('')}</div>
      ${invColumnMenu()}
      <button type="button" class="secondary" data-inv="saved">Saved filters</button>
      ${view==='inventory'||(typeof canAction==='function'&&!canAction('reports'))?'':'<button class="secondary inv-export" data-inv="export-alerts" title="Export matching alerts across all pages">Export filtered alerts</button>'}
    </div>
    <div class="inv-bar">
      ${phone?'':search}
      <div class="inv-criteria">
      ${invSelect('status','Stock status',statuses,'All statuses')}
      ${invSelect('brand','Brand',invChoices('brand'),'All brands')}
      <button class="secondary inv-filter-btn" data-inv="more" aria-controls="inv-advanced" aria-expanded="${invExpanded}"><span class="inv-icon inv-filter-icon" aria-hidden="true"></span>${phone?'More filters':'Filters'}<span id="inv-n">${invActive().length||''}</span></button>
      ${invSelect('sort','Sort by',invSortChoices(),'Sort by')}
      </div>
    </div>
    ${invAdvanced()}
    <div id="inv-chips">${invChips()}</div>
    <div id="pick-bar">${pickToolbar(rows)}</div>`;
  const mobile=phone?`<div class="inv-phone-bar">${search}
    <button type="button" class="secondary" data-task="lookup" aria-label="Find product by barcode" title="Find product by barcode">
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8V4h4m10 0h4v4m0 8v4h-4M7 20H3v-4M7 8v8m3-8v8m4-8v8m3-8v8"/></svg>
    </button>
    <button type="button" class="secondary" data-inv="phone-tools" aria-label="Filters and tools" aria-controls="inv-phone-options" aria-expanded="false">Filters<span id="inv-phone-n">${phoneFilterCount()||''}</span></button></div>
    <div class="inv-phone-count">${count}<div id="inv-phone-actions">${phoneInventoryActions()}</div></div>
    <div id="inv-phone-options" hidden>${controls}<button type="button" class="primary" data-inv="phone-done">Show ${fmt(rows.length)} results</button></div>`:'';
  return `<section class="panel inv-work${phone?' inv-phone':''}">${phone?mobile:controls}
    <div id="inv-results">${pagedInventory(rows)}</div>
  </section>`;
}
function refreshInventory(keepRow=false){
  const results=$('#inv-results');
  if(!results)return;
  const rows=inventoryRows();
  if(!keepRow)inventoryPage=1;
  reconcileInventorySelection(rows);
  $('#inv-count').textContent=invCount(rows);
  $('#inv-n').textContent=invActive().length||'';
  $('#inv-chips').innerHTML=invChips();
  updatePickBar(rows);
  const oldTable=results.querySelector('.tablewrap');
  const left=oldTable?.scrollLeft||0,top=keepRow?oldTable?.scrollTop||0:0;
  results.innerHTML=pagedInventory(rows);
  const newTable=results.querySelector('.tablewrap');
  if(newTable){newTable.scrollLeft=left;newTable.scrollTop=top}
}
function invCloseColumns(focus=false){
  const menu=$('.inv-columns[open]');
  if(menu){menu.open=false;if(focus)menu.querySelector('summary').focus()}
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')invCloseColumns(true)});
document.addEventListener('focusin',e=>{if(!e.target.closest('.inv-columns'))invCloseColumns()});
document.addEventListener('click',e=>{
  if(!e.target.closest('.inv-columns'))invCloseColumns();
  const button=e.target.closest('.inv-work button');
  if(!button)return;
  const {inv,invMode,invSort,invRemove}=button.dataset;
  if(inv==='phone-tools')return phoneOptions($('#inv-phone-options').hidden);
  if(inv==='phone-done')return phoneOptions(false);
  if(inv==='phone-select'){
    if(!picked.size){picking=!picking;refreshInventory(true)}
    return phoneOptions(picked.size>0);
  }
  if(inv==='phone-table'){
    phoneWideTable=!phoneWideTable;
    refreshInventory(true);
    return;
  }
  if(inv==='saved')return openSavedFilters();
  if(inv==='export-alerts'&&view==='alerts'){
    if(typeof canAction==='function'&&!canAction('reports'))return toast('You do not have export access.');
    const sheet=filteredAlertsSheet();
    if(sheet.length<2)return toast('No matching alerts to export.');
    return downloadWorkbook(accountFile('stockpilot-filtered-alerts.xlsx'),{'Stock alerts':sheet});
  }
  if(inv==='more'){
    invExpanded=!invExpanded;
    $('#inv-advanced').hidden=!invExpanded;
    button.setAttribute('aria-expanded',invExpanded);
    return;
  }
  if(inv==='done'){invCloseColumns(true);return}
  if(inv==='clear'){
    itemState='all';activeGroup='';
    Object.assign(invFilters,invDefaults);
    document.querySelectorAll('[data-inv-filter]').forEach(el=>el.value='');
  }else if(invRemove){
    invFilters[invRemove]='';
    $('[data-inv-filter="'+invRemove+'"]').value='';
  }else if(invSort){
    invFilters.sort=invSort;
    $('#inv-sort').value=invSort;
  }else if(invMode){
    phoneWideTable=false;
    invLayout().mode=invMode;
    $('.inv-checks').innerHTML=columnChoices();
    $('.inv-columns').hidden=['products','variants'].includes(invMode);
    document.querySelectorAll('[data-inv-mode]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.invMode===invMode));
    saveInventoryPrefs(invLayout());
  }else if(['show','hide','defaults','compact'].includes(inv)){
    invLayout().detailed=inv==='show'||inv==='hide';
    invLayout().columns=inv==='show'?invColumns.map(c=>c.id):inv==='hide'?[]:[...invDefaultColumns];
    $('.inv-checks').innerHTML=columnChoices();
    saveInventoryPrefs(invLayout());
  }else return;
  refreshInventory(['show','hide','defaults'].includes(inv));
  if(invSort)$('[data-inv-sort^="'+invSort.split(':')[0]+':"]')?.focus({preventScroll:true});
});
function invOnFilter(e){
  const target=e.target,key=target.dataset.invFilter;
  if(!key||invFilters[key]===target.value)return;
  invFilters[key]=target.value;
  refreshInventory();
  if(inventoryPhone?.matches&&key==='search'){
    const panel=target.closest('.inv-work');
    if(panel?.getBoundingClientRect().top<0)panel.scrollIntoView({block:'start'});
  }
}
document.addEventListener('input',invOnFilter);
// The keyboard's search key can open one exact SKU straight from the list.
// Keep ambiguous matches visible and preserve the user's current selection.
function phoneSearchResult(rows,query){
  const code=query.trim().toLowerCase();
  if(!code||picking)return null;
  if(rows.length===1)return rows[0];
  const matches=rows.filter(p=>[p.sku,p.barcode,...p.lots.flatMap(l=>[l.barcode,l.lotBarcode])].some(v=>String(v||'').toLowerCase()===code));
  return matches.length===1?matches[0]:null;
}
document.addEventListener('keydown',e=>{
  if(e.key!=='Enter'||e.isComposing||!inventoryPhone?.matches||e.target.dataset?.invFilter!=='search')return;
  e.preventDefault();
  invOnFilter(e);
  const p=phoneSearchResult(inventoryRows(),e.target.value);
  e.target.blur();
  if(p)openInventoryResult(p.sku);
});
document.addEventListener('change',e=>{
  if(e.target.dataset.invColumn){
    invLayout().detailed=true;
    invLayout().columns=Array.from(document.querySelectorAll('[data-inv-column]:checked'),el=>el.dataset.invColumn);
    saveInventoryPrefs(invLayout());
    refreshInventory(true);
  }else invOnFilter(e);
});

// Group spelling variants without rewriting product names or the brand stored on a SKU.
function brandName(value){
  return String(value||'').trim().replace(/\s+/gu,' ') || 'Unassigned';
}
function brandKey(value){
  return brandName(value).normalize('NFKC').toLowerCase();
}
function brandSummary(products=data.products){
  const groups=new Map();
  for(const p of products){
    const key=brandKey(p.brand);
    if(!groups.has(key))groups.set(key,{name:brandName(p.brand),skus:0,stock:0,low:0,out:0});
    const item=groups.get(key),state=status(p);
    item.skus++;
    item.stock+=invAvailable(p);
    if(p.active!==false&&(state==='low'||state==='out'))item[state]++;
  }
  return [...groups.values()].sort((a,b)=>b.stock-a.stock||invCollator.compare(a.name,b.name));
}
function brandSheet(){
  return [['Company','Brand','SKUs','Available units','Low stock SKUs','Out of stock SKUs'],
    ...brandSummary(data.products.filter(p=>p.active!==false)).map(b=>[companyName(),b.name,b.skus,b.stock,b.low,b.out])];
}
function suggestionList(){
  return '<datalist id="brandNames">'+invChoices('brand').map(([name])=>'<option value="'+esc(name)+'"></option>').join('')+'</datalist>';
}
function brandDashboard(){
  const rows=brandSummary(data.products.filter(p=>p.active!==false));
  if(!rows.length) return `<section class="panel brand-empty">
    <h2>Start your inventory for ${esc(companyName())}</h2>
    <p>Enter a brand when you add products, or import a file with a Brand column. Your stock totals will appear here.</p>
    <button type="button" class="secondary" data-act="view" data-val="inventory">Open All inventory</button>
  </section>`;
  const max=Math.max(1,rows[0].stock);
  return `<section class="panel by-brand" aria-labelledby="brand-title">
    <div class="panelhead">
      <h2 id="brand-title">Stock by brand</h2>
      <button class="inv-link" type="button" data-brand-download>Export summary</button>
    </div>
    <div class="brand-scroll">
      <table aria-label="Stock by brand">
        <thead><tr><th scope="col">Brand</th><th scope="col">SKUs</th><th scope="col">Available units</th><th scope="col">Low stock</th><th scope="col">Out of stock</th></tr></thead>
        <tbody>${rows.map(b=>`<tr>
          <th scope="row"><button class="brand-link" data-brand-open="${esc(b.name)}" aria-label="View ${esc(b.name)} products">${esc(b.name)}</button></th>
          <td data-label="SKUs">${fmt(b.skus)}</td>
          <td data-label="Available units"><div class="brand-qty"><span aria-hidden="true"><i style="width:${100*b.stock/max}%"></i></span><strong>${fmt(b.stock)}</strong></div></td>
          <td data-label="Low stock">${brandAlertLink(b,'low')}</td>
          <td data-label="Out of stock">${brandAlertLink(b,'out')}</td>
        </tr>`).join('')}</tbody>
      </table>
    </div>
  </section>`;
}
function brandAlertLink(b,kind){
  const label=kind==='low'?'low-stock':'out-of-stock';
  return b[kind]?`<button data-brand-open="${esc(b.name)}" data-stock-kind="${kind}" class="brand-alert ${kind==='low'?'orange':'red'}" aria-label="View ${fmt(b[kind])} ${label} ${esc(b.name)} ${b[kind]===1?'SKU':'SKUs'}">${fmt(b[kind])}</button>`:'<span class="zero-alert">0</span>';
}
function openBrandInventory(name,kind){
  go(kind?'alerts':'inventory',kind||'all');
  invFilters.brand=name;
  if(!kind)itemState='active';
  refreshInventory();
  document.querySelector('#inv-brand')?.focus({preventScroll:true});
  window.scrollTo(0,0);
}
document.addEventListener('click',e=>{
  const row=e.target.closest('[data-brand-open]');
  if(row)openBrandInventory(row.dataset.brandOpen,row.dataset.stockKind);
  if(e.target.closest('[data-brand-download]')){
    downloadWorkbook(accountFile('stockpilot-brands.xlsx'),{'Stock by brand':brandSheet()});
  }
});

const picked=new Set();
let picking=false,activeGroup='',itemState='all';
const groupsOf=p=>Array.isArray(p.inventoryGroups)?p.inventoryGroups.filter(x=>typeof x==='string'&&x):[];
const groupNames=()=>[...new Set(data.products.flatMap(groupsOf))].sort(invCollator.compare);
const pickedProducts=()=>data.products.filter(p=>picked.has(p.sku));
function pickBox(p){
  return picking?`<label class="pick-box"><input type="checkbox" data-pick-sku="${esc(p.sku)}" aria-label="Select ${esc(p.sku)}" ${picked.has(p.sku)?'checked':''}></label>`:'';
}
function inventoryPageRows(rows){
  const page=Math.max(1,Math.min(inventoryPage,Math.ceil(rows.length/inventoryLimit)));
  return rows.slice((page-1)*inventoryLimit,page*inventoryLimit);
}
function reconcileInventorySelection(rows){
  if(!picked.size)return;
  const matching=new Set(rows.map(p=>p.sku));
  // Preserve choices on other pages but never apply a bulk change to filtered-out SKUs.
  for(const sku of picked)if(!matching.has(sku))picked.delete(sku);
}
function toggleInventoryPage(rows=inventoryRows()){
  const page=inventoryPageRows(rows);
  const all=page.every(p=>picked.has(p.sku));
  for(const p of page)all?picked.delete(p.sku):picked.add(p.sku);
  picking=!!picked.size;
}
function selectAllIcon(page){
  const count=page.filter(p=>picked.has(p.sku)).length;
  const label='Select this page · '+fmt(page.length)+' products';
  return `<button class="pick-icon" data-pick-action="all" aria-label="${label}" title="${label}" aria-pressed="${count&&count!==page.length?'mixed':!!count}" ${page.length?'':'disabled'}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M7 12l3 3 7-7"/></svg></button>`;
}
function pickToolbar(rows){
  const page=inventoryPageRows(rows),count=picked.size,shown=page.filter(p=>picked.has(p.sku)).length;
  const groups=groupNames(),disabled=count?'':'disabled';
  return `<div class="pick-tools">
    ${view==='inventory'?'<select aria-label="Product activity" id="item-state">'+invOptions([['all','All items'],['active','Active items'],['inactive','Inactive items']],itemState)+'</select>':''}
    ${groups.length?`<select aria-label="Product group" id="pick-group"><option value="">All groups</option>${invOptions(groups.map(g=>[g,g]),activeGroup)}</select>`:''}
    <button class="secondary" data-pick-action="toggle" aria-pressed="${picking}">${picking?'Done':'Select products'}</button>
    ${!picking?`<div class="inv-tools">
       ${view==='inventory'?'<button type="button" class="secondary" id="quickEdit">Quick edit</button><button type="button" class="secondary" id="physicalCount">Physical count</button>':''}
       <button type="button" class="secondary" id="setSkuAlerts">Set stock alerts</button></div>`:''}
    ${picking?`
    <strong aria-live="polite">${fmt(count)} selected${count>shown?' · '+fmt(count-shown)+' on other pages':''}</strong>
    <button class="inv-link" data-pick-action="page" ${page.length?'':'disabled'}>${shown&&shown===page.length?'Deselect':'Select'} page (${fmt(page.length)})</button>
    ${rows.length>page.length?`<button class="inv-link" data-pick-action="matching" ${count===rows.length?'disabled':''}>Select all ${fmt(rows.length)} matching</button>`:''}
    <button class="inv-link" data-pick-action="clear" ${disabled}>Clear</button>
    <div class="actions"><button class="secondary" data-pick-action="group" ${disabled}>＋ Create / add to group</button>
    ${activeGroup?'<button class="secondary" data-pick-action="remove" '+disabled+'>Remove from group</button>':''}
    <button class="primary" data-pick-action="export" ${disabled}>Export selected (.xlsx)</button>
    <button class="secondary" data-pick-action="activate" ${disabled}>Activate</button>
    <button class="secondary" data-pick-action="deactivate" ${disabled}>Make inactive</button>
    <button class="secondary pick-delete" data-pick-action="delete" ${disabled}>Delete selected</button></div>
    <span class="inv-selection-note">Filtering removes selections outside the results.</span>`:''}
  </div>`;
}
function updatePickBar(rows=inventoryRows()){
  const bar=$('#pick-bar');if(!bar)return;
  bar.innerHTML=pickToolbar(rows);
  if(inventoryPhone?.matches){
    $('#inv-phone-actions').innerHTML=phoneInventoryActions();
    $('#inv-phone-n').textContent=phoneFilterCount()||'';
    $('[data-inv="phone-done"]').textContent='Show '+fmt(rows.length)+' results';
  }
  const page=inventoryPageRows(rows),count=page.filter(p=>picked.has(p.sku)).length;
  for(const b of document.querySelectorAll('#inv-results [data-pick-action="all"]'))b.setAttribute('aria-pressed',count&&count!==page.length?'mixed':String(!!count));
}
function selectedSheet(products){
  return [[...fields.map(f=>f[1]),'Main Image URL','Box Number','Groups','Boxed stock','Loose stock','Status'],
    ...products.map(p=>[...fields.map(f=>p[f[0]]),linkedPhoto(p.image)?p.image:'',boxNumbers(p),groupsOf(p).join(', '),lotTotal(p),unassigned(p),status(p)])];
}
function assignGroup(skus,name,remove=false){
  name=name.trim();
  if(!name||name.length>80)throw Error('Enter a group name of 1–80 characters.');
  const group=groupNames().find(g=>g.toLowerCase()===name.toLowerCase())||name;
  businessTransaction(d=>{
    for(const p of d.products)if(skus.has(p.sku)){
      const names=new Set(groupsOf(p));
      if(remove)names.delete(group);else names.add(group);
      p.inventoryGroups=[...names];
    }
  });
  return group;
}
function deleteReason(p){
  if(data.holds?.some(h=>h.sku===p.sku&&!h.resolved))return 'Stock on hold';
  if(data.orders.some(o=>o.lines.some(l=>l.sku===p.sku)))return 'Linked to an order';
  if(p.lots.some(l=>l.qty>0))return 'Stock in boxes';
  return '';
}
function deletePicked(products){
  const allowed=products.filter(p=>!deleteReason(p));
  if(!allowed.length){toast('All selected items are linked to orders or have boxed stock.');return}
  const skus=new Set(allowed.map(p=>p.sku));
  modal('Delete '+allowed.length+' products?',`<p>These products and their ${fmt(allowed.reduce((n,p)=>n+p.stock,0))} remaining units will be permanently removed. Stock history stays available.</p>
    <div class="tablewrap" style="max-height:280px"><table><thead><tr><th>SKU</th><th>Qty</th><th>Action</th></tr></thead><tbody>${products.map(p=>`<tr><td>${esc(p.sku)}</td><td>${p.stock}</td><td>${deleteReason(p)?'Keep · '+deleteReason(p):'Delete'}</td></tr>`).join('')}</tbody></table></div>`,()=>{
    if(allowed.some(p=>!data.products.includes(p)||deleteReason(p)))throw Error('Inventory changed. Review again.');
    businessTransaction(d=>{
      const batchId='DEL-'+crypto.randomUUID().slice(0,8);
      for(const p of d.products)if(skus.has(p.sku))d.moves.push({date:new Date().toISOString(),sku:p.sku,type:'Product deleted',delta:-p.stock,after:0,note:p.name,batchId});
      d.products=d.products.filter(p=>!skus.has(p.sku));
    });
    picked.clear();if(!groupNames().includes(activeGroup))activeGroup='';
    render();toast(allowed.length+' products deleted.');
  },'Delete '+allowed.length+' permanently');
}
document.addEventListener('change',e=>{
  const el=e.target;
  if(el.id==='item-state'){itemState=el.value;picked.clear();picking=false;refreshInventory();return}
  if(el.id==='pick-group'){activeGroup=el.value;refreshInventory();return}
  const sku=el.dataset.pickSku;
  if(sku!==undefined){picking=true;el.checked?picked.add(sku):picked.delete(sku);updatePickBar()}
});
document.addEventListener('click',e=>{
  const action=e.target.closest('[data-pick-action]')?.dataset.pickAction;
  if(!action)return;
  if(action==='all'||action==='page'){toggleInventoryPage();refreshInventory(true);return}
  if(action==='matching'){selectMatching();refreshInventory(true);return}
  if(action==='toggle'||action==='clear'){
    if(action==='toggle')picking=!picking;
    picked.clear();refreshInventory(true);return;
  }
  const products=pickedProducts(),skus=new Set(products.map(p=>p.sku));
  if(!products.length)return;
  if(action==='export')return downloadWorkbook(accountFile('selected-products.xlsx'),{Inventory:selectedSheet(products)});
  if(action==='delete')return deletePicked(products);
  if(action==='activate'||action==='deactivate'){
    const active=action==='activate';
    if(!confirm((active?'Activate ':'Make inactive · ')+skus.size+' selected products? Stock and history will stay unchanged.'))return;
    setItemActivity(skus,active);
    picked.clear();picking=false;render();toast('Product status updated.');return;
  }
  if(action==='remove'){
    assignGroup(skus,activeGroup,true);picked.clear();
    if(!groupNames().includes(activeGroup))activeGroup='';
    render();return;
  }
  if(action==='group'){
    const names=groupNames();
    modal('Group '+products.length+' products',`<label class="field">Group name<input required maxlength="80" autocomplete="off" name="groupName" list="pick-names" placeholder="Type a new name or choose an existing group"></label><datalist id="pick-names">${invOptions(names.map(g=>[g,g]),'')}</datalist><p class="note">Products can belong to multiple groups. Quantities stay unchanged.</p>`,fd=>{
      const group=assignGroup(skus,fd.get('groupName'));picked.clear();activeGroup=group;
      Object.assign(invFilters,invDefaults);render();toast('Added to '+group);
    },'Save group');
  }
});

function saveVariants(fd){
  const name=fd.get('name').trim(),brand=fd.get('brand').trim();
  if(!name||!brand)throw Error('Enter a product name and brand.');
  const group=brand+' · '+name, image=fd.get('image');
  const columns=Object.fromEntries(variationInputs.map(([key])=>[key,fd.getAll('v_'+key)]));
  const used=new Set([...data.products.map(p=>p.sku),...barcodeEntries().map(b=>b.code)]);
  const combos=new Set(data.products.filter(p=>p.variantFamily===group).map(p=>JSON.stringify([p.color,p.variantModel]).toLowerCase()));
  const batchId='VAR-'+crypto.randomUUID().slice(0,8);
  const additions=columns.sku.map((_,i)=>{
    const v=Object.fromEntries(variationInputs.map(([key])=>[key,columns[key][i].trim()]));
    const fail=msg=>{throw Error('Variation '+(i+1)+': '+msg)};
    if(!v.sku||used.has(v.sku))fail('Enter a unique SKU.');
    if(!v.color&&!v.model)fail('Enter a color or size/model.');
    const combo=JSON.stringify([v.color,v.model]).toLowerCase();
    if(combos.has(combo))fail('This color and size/model already exist.');
    combos.add(combo);
    if(v.barcode&&used.has(v.barcode))fail('Barcode already in use.');
    used.add(v.sku);
    const barcode=v.barcode||newWarehouseCode('PR',used);used.add(barcode);
    const stock=Number(v.stock),salePrice=Number(v.salePrice),costPrice=Number(v.costPrice);
    if(!Number.isSafeInteger(stock)||stock<0||![salePrice,costPrice].every(n=>Number.isFinite(n)&&n>=0))fail('Check quantity and prices.');
    return {sku:v.sku,name:fd.getAll('v_itemName')[i]?.trim()||[name,v.model,v.color].filter(Boolean).join(' · '),brand,productTag:(fd.get('productTag')||'').trim(),category:fd.get('category').trim(),
      stockAlert:parseStockAlert(fd.get('stockAlert')),channel:fd.get('channel'),lead:Number(fd.get('lead')),safety:Number(fd.get('safety')),color:v.color,asin:v.asin,
      variantFamily:group,variantAttribute:v.model?(fd.getAll('v_kind')[i]||fd.get('attribute')||'Model'):'Color',variantModel:v.model,inventoryGroups:[group],barcode,stock,costPrice,salePrice,
      image:validPhotoLink(image)?image:'',lots:[],orders:0,units:0,bb:0,views:null,oosViews:null,monthlySales:null};
  });
  if(!additions.length)throw Error('Add at least one variation.');
  businessTransaction(d=>{
    d.products.push(...additions);
    for(const p of additions)if(p.stock) d.moves.push({date:new Date().toISOString(),sku:p.sku,type:'Opening stock',delta:p.stock,after:p.stock,note:group,batchId,barcode:p.barcode,warehouseId:MAIN});
  });
  return additions.length;
}

function productLayout(a,editing,field){
  const phone=inventoryPhone?.matches;
  const labels={stockAlert:'Stock alert qty',costPrice:'Cost (₹)',salePrice:'Selling (₹)',barcode:'Product barcode',category:'Category',productTag:'Product tag'};
  const block=keys=>keys.split(' ').map(key=>{
    const [k,label,type]=fields.find(f=>f[0]===key);
    const html=field([k,phone&&labels[k]||label,type]);
    if(!phone)return html;
    const mode=type==='number'?(['costPrice','salePrice','bb'].includes(k)?'decimal':'numeric'):'';
    const attrs=mode?'inputmode="'+mode+'" ':['sku','asin','barcode'].includes(k)?'autocapitalize="off" autocorrect="off" spellcheck="false" ':'';
    return html.replace('<input ','<input '+attrs+(k==='barcode'&&!editing?'placeholder="Auto if blank" ':''));
  }).join('');
  const identity=phone?`<div class="pe-grid pe-main">${block('name brand stockAlert')}</div>
    <fieldset id="singleFields">
      <div class="pe-sku">${block('sku')}${editing?'':'<button type="button" class="secondary" data-pe="single" aria-label="Generate SKU">Generate</button>'}</div>
      <div class="pe-grid pe-stock">${block('color stock costPrice salePrice barcode')}</div>
    </fieldset>
    <details class="pe-extra"><summary>Category &amp; product tag</summary><div class="pe-grid">${block('category productTag')}</div></details>`:
    `<div class="pe-grid pe-main">${block('name brand category productTag')}</div>
    <div class="pe-grid">${block('stockAlert')}<small class="note">Alert at or below this quantity. Leave blank for automatic reorder level. Enter 0 for out-of-stock only.</small></div>
    <fieldset id="singleFields">
      <div class="pe-grid">${block('sku color stock costPrice salePrice barcode')}</div>
      ${editing?'':'<div class="entry-tools"><button type="button" class="inv-link" data-pe="single">Generate SKU</button><span class="note">Blank SKU and barcode fields are filled automatically.</span></div>'}
    </fieldset>`;
  return `<div class="product-editor">
    ${editing?'':'<label class="variant-switch"><input type="checkbox" id="variantSwitch" name="useVariants"> Add product with variations</label>'}
    ${identity}
    ${editing?'<label class="field">Product status<select name="itemActivity">'+invOptions([['active','Active'],['inactive','Inactive']],a.active===false?'inactive':'active')+'</select></label>':variantPanel()}
    <details class="pe-extra"><summary>Product image</summary>${productImageField(a)}</details>
    <details class="pe-extra"><summary>Fulfilment & reorder settings</summary><div class="pe-grid">${block('channel lead safety')}</div></details>
    <details id="peMetrics" class="pe-extra"><summary>ASIN, sales & traffic</summary><fieldset class="pe-grid">${block('asin monthlySales orders units bb views oosViews')}</fieldset></details>
    ${suggestionList()}
  </div>`;
}
const variationInputs=['sku','color','model','stock','salePrice','costPrice','barcode','asin'].map(k=>[k]);
function variantPanel(){
  return `<fieldset id="variantPanel" hidden disabled>
    <h3>Variations</h3>
    <div class="pe-options">
      <label class="field">Attribute<select name="attribute" id="peAttribute"><option>Model</option><option>Color</option><option>Size</option></select></label>
      <label class="field">Options<input name="pendingOptions" id="peOptions" placeholder="SD-01 Nano, SD-01 Pro, SD-X5" autocomplete="off"></label>
      <button type="button" class="secondary" data-pe="add">＋ Add options</button>
    </div>
    <p class="note">Separate options with commas or press Enter. Each option creates one row.</p>
    <div id="peChips"></div>
    <div class="panelhead"><h3 id="peCount">Variants (0)</h3><div class="actions">
      <button type="button" class="inv-link" data-pe="generate">Generate SKUs</button>
      <button type="button" class="inv-link" data-pe="copy">Copy first row prices</button>
    </div></div>
    <div class="pe-table"><div class="pe-line pe-head"><span>Item name</span><span>SKU</span><span>Cost (₹)</span><span>Selling (₹)</span><span>Qty</span></div>
      <div id="variantRows"></div>
    </div>
    <p class="note">Open Details to edit color, size/model, barcode or ASIN. Empty barcodes are generated on save.</p>
    <p class="red" id="variantError" role="alert"></p>
  </fieldset>`;
}
function skuProposal(text,used){
  const base=text.toUpperCase().replace(/[^A-Z0-9]+/g,'-').replace(/^-|-$/g,'')||'ITEM';
  let sku=base,n=1;
  while(used.has(sku))sku=base+'-'+(++n);
  used.add(sku);return sku;
}
function peValues(text){
  return [...new Set(text.split(/[,;\n\t]+/).map(v=>v.trim()).filter(Boolean))];
}
function peRow(option,attribute,values){
  const input=(key,label,type='text')=>{
    const permissions=key==='stock'&&typeof canAction==='function'&&!canAction('stock')?'readonly':'';
    const attributes=type==='number'?'min="0" required '+(key==='stock'?'step="1" inputmode="numeric"':'step="0.01" inputmode="decimal"'):['sku','barcode','asin'].includes(key)?'autocapitalize="off" spellcheck="false"':'';
    return `<label><span>${label}</span><input aria-label="${label}" name="v_${key}" type="${type}" value="${esc(values[key]??'')}" ${attributes} ${['itemName','sku'].includes(key)?'required':''} ${permissions}></label>`;
  };
  return `<div class="pe-row" data-option="${esc(option)}" data-attribute="${attribute}">
    <input type="hidden" name="v_kind" value="${attribute}"><div class="pe-line">${input('itemName','Item name')}${input('sku','SKU')}${input('costPrice','Cost (₹)','number')}${input('salePrice','Selling (₹)','number')}${input('stock','Qty','number')}
    <button type="button" class="iconbtn" data-pe="remove" aria-label="Remove ${esc(option)}">×</button></div>
    <details><summary>Details · ${esc(option)}</summary><div class="pe-detail">${input('color','Color')}${input('model','Size / model')}${input('barcode','Barcode')}${input('asin','ASIN')}</div></details>
  </div>`;
}
function peUsed(){return new Set([...data.products.map(p=>p.sku),...barcodeEntries().map(b=>b.code)])}
function peRefresh(){
  const rows=[...$('#variantRows').children];
  $('#peChips').innerHTML=rows.map((r,i)=>`<button type="button" data-pe="remove" data-index="${i}" aria-label="Remove ${esc(r.dataset.option)}">${esc(r.dataset.option)} ×</button>`).join('');
  $('#peCount').textContent='Variants ('+rows.length+')';
  $('#variantError').textContent='';
}
function peAdd(){
  const box=$('#peOptions'),attr=$('#peAttribute').value,rows=$('#variantRows'),used=peUsed();
  const f=$('#form').elements,base=f.namedItem('name').value.trim();
  if(!base){$('#variantError').textContent='Enter a product name first.';f.namedItem('name').focus();return}
  const options=peValues(box.value);
  if(!options.length){box.focus();return}
  const existing=new Set([...rows.children].map(r=>r.dataset.attribute+'|'+r.dataset.option.toLowerCase()));
  for(const input of rows.querySelectorAll('[name=v_sku]'))used.add(input.value);
  for(const option of options){
    const key=attr+'|'+option.toLowerCase();
    if(existing.has(key))continue;
    existing.add(key);
    const color=attr==='Color'?option:f.color.value.trim(),model=attr==='Color'?'':option;
    const itemName=[base,model,color].filter(Boolean).join(' · ');
    const sku=skuProposal([f.sku.value.trim()||base,model,color].filter(Boolean).join('-'),used);
    rows.insertAdjacentHTML('beforeend',peRow(option,attr,{itemName,sku,color,model,
      stock:f.stock.value||0,costPrice:f.costPrice.value||0,salePrice:f.salePrice.value||0}));
  }
  box.value='';peRefresh();box.focus();
}
document.addEventListener('change',e=>{
  if(e.target.id==='peAttribute')$('#peOptions').placeholder=({Model:'SD-01 Nano, SD-01 Pro',Color:'Black, Blue, Red',Size:'S, M, L'})[e.target.value];
  if(e.target.id!=='variantSwitch')return;
  const on=e.target.checked;
  $('#singleFields').hidden=$('#singleFields').disabled=on;
  $('#peMetrics').hidden=$('#peMetrics fieldset').disabled=on;
  $('#variantPanel').hidden=$('#variantPanel').disabled=!on;
  $('#save').textContent=on?'Save variations':'Save product';
});
document.addEventListener('keydown',e=>{
  if(e.target.id==='peOptions'&&e.key==='Enter'){e.preventDefault();peAdd()}
});
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-pe]');if(!b)return;
  const action=b.dataset.pe,form=$('#form').elements,rows=$('#variantRows');
  if(action==='single'){
    if(!form.sku.value||confirm('Replace the current SKU?'))form.sku.value=skuProposal([form.namedItem('name').value,form.color.value].join('-'),peUsed());
    return;
  }
  if(action==='add')return peAdd();
  if(action==='remove'){(b.closest('.pe-row')||rows.children[Number(b.dataset.index)]).remove();peRefresh();return}
  if(!rows.children.length){$('#variantError').textContent='Add options first.';return}
  if(action==='copy'&&confirm('Apply the first row’s cost and selling prices to every variant?')){
    for(const k of ['costPrice','salePrice']){
      const inputs=rows.querySelectorAll('[name=v_'+k+']');
      inputs.forEach(i=>i.value=inputs[0].value);
    }
  }
  if(action==='generate'){
    const used=peUsed(),inputs=[...rows.querySelectorAll('[name=v_sku]')];
    const blanks=inputs.some(i=>!i.value.trim());
    if(!blanks&&!confirm('Regenerate all variant SKUs from item names?'))return;
    if(blanks)inputs.forEach(i=>used.add(i.value.trim()));
    for(const i of inputs)if(!blanks||!i.value.trim())i.value=skuProposal(i.closest('.pe-row').querySelector('[name=v_itemName]').value,used);
  }
});
document.addEventListener('invalid',e=>{
  const section=e.target.closest('.product-editor details');if(section)section.open=true;
},true);

function layoutIcon(key){
  const shape={
    table:'M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13',
    cards:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    variants:'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
    products:'M3 3h18v18H3z M3 17l5-5 4 4 4-6 5 6 M10 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0'
  };
  return `<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" fill="none"><path d="${shape[key]}"/></svg>`;
}
function shortPick(p){
  return `<label class="pick-box"><input type="checkbox" data-pick-sku="${esc(p.sku)}" aria-label="Select ${esc(p.sku)}" ${picked.has(p.sku)?'checked':''}></label>`;
}
function shortName(p){
  return `<button class="short-name" title="${esc(p.name)}" data-open-item="${esc(p.sku)}" data-sku="${esc(p.sku)}">${esc(p.name)}</button>`;
}
function shortStock(p){
  return `<button class="short-stock" title="Adjust physical stock" aria-label="Adjust ${esc(p.sku)} stock, ${fmt(p.stock)} units on hand" data-act="adjust" data-sku="${esc(p.sku)}">${fmt(p.stock)}</button>`;
}
function compactList(rows,variants=false){
  if(inventoryPhone?.matches)return phoneInventoryRows(rows,variants);
  const columns=invCompactColumns.map(id=>invColumns.find(c=>c.id===id));
  const cell=(p,c)=>{
    if(c.id==='name')return `<div class="short-item">${productPhoto(p)}
      <div>${shortName(p)}<small>${esc(p.sku)}${variants&&p.variantModel?' · '+esc(p.variantModel):''}${p.color?'<span class="inv-mobile-color"> · '+esc(p.color)+'</span>':''}</small>${inactiveMark(p)}</div></div>`;
    if(c.id==='onHand')return shortStock(p);
    if(c.id==='stock')return `<strong class="${status(p)==='out'?'red':status(p)==='low'?'orange':'green'}">${fmt(invAvailable(p))}</strong>${status(p)!=='in'?'<small>'+badge(p)+'</small>':''}`;
    return invCell(p,c);
  };
  return `<div class="tablewrap inv-table short-list" tabindex="0" role="region" aria-label="Inventory results">
    <table><thead><tr><th class="select-head">${variants?'':selectAllIcon(rows)}</th>${columns.map(c=>invHeader(c,true)).join('')}</tr></thead>
    <tbody>${rows.map(p=>`<tr data-detail-row="${esc(p.sku)}"><td>${shortPick(p)}</td>${columns.map(c=>`<td data-field="${c.id}" data-label="${c.label}">${cell(p,c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    </div>`;
}
function compactGrid(rows){
  return invCards(rows,invColumns.map(c=>c.id));
}
function familyView(rows){
  const groups=new Map();
  for(const p of rows){
    if(!p.variantFamily)continue;
    if(!groups.has(p.variantFamily))groups.set(p.variantFamily,[]);
    groups.get(p.variantFamily).push(p);
  }
  if(!groups.size)return '<div class="empty">No matching variations. Use Add product with variations to create a family.</div>';
  return [...groups].map(([family,list])=>`<details class="short-family" open><summary>${esc(family)} <span>${list.length} ${list.length===1?'variant':'variants'} · ${fmt(list.reduce((n,p)=>n+invAvailable(p),0))} units available</span></summary>${compactList(list,true)}</details>`).join('');
}

let inventoryPage=1;
const pageSizes=[25,50,100,150];
function pageSize(){
  try{return pageSizes.find(n=>n===Number(localStorage.getItem(scopedKey('stockpilot-page-size'))))||25}catch{return 25}
}
let inventoryLimit=pageSize();
function selectMatching(){
  picking=true;
  for(const p of inventoryRows())picked.add(p.sku);
}
function pagedInventory(rows){
  if(!rows.length)return invResults(rows);
  const pages=Math.ceil(rows.length/inventoryLimit);
  inventoryPage=Math.min(Math.max(1,inventoryPage),pages);
  const start=(inventoryPage-1)*inventoryLimit,end=Math.min(rows.length,start+inventoryLimit);
  const nav=`<div class="inv-pagebar">
    <label>Per page <select data-page-limit>${pageSizes.map(n=>'<option '+(n===inventoryLimit?'selected':'')+'>'+n+'</option>').join('')}</select></label>
    <span aria-live="polite">${fmt(start+1)}–${fmt(end)} of ${fmt(rows.length)}</span>
    <button class="secondary" data-page-step="-1" aria-label="Previous page" ${inventoryPage===1?'disabled':''}>‹</button>
    <label>Page <input type="number" min="1" max="${pages}" value="${inventoryPage}" data-page-jump> of ${fmt(pages)}</label>
    <button class="secondary" data-page-step="1" aria-label="Next page" ${inventoryPage===pages?'disabled':''}>›</button></div>`;
  return (invLayout().mode!=='table'?'<div class="grid-pick">'+selectAllIcon(rows.slice(start,end))+' Select page</div>':'')+(invLayout().mode==='variants'&&pages>1?'<p class="note">Family totals reflect the variants on this page.</p>':'')+invResults(rows.slice(start,end))+nav;
}
function moveInventoryPage(page){
  inventoryPage=Number.isInteger(page)?page:1;
  refreshInventory(true);
  const results=$('#inv-results');
  const wrap=results.querySelector('.tablewrap');
  if(wrap)wrap.scrollTop=0;
  if(results.getBoundingClientRect().top<0)results.scrollIntoView({block:'start'});
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-page-step]');
  if(b)moveInventoryPage(inventoryPage+Number(b.dataset.pageStep));
});
document.addEventListener('change',e=>{
  const el=e.target;
  if(el.hasAttribute('data-page-limit')&&pageSizes.includes(Number(el.value))){
    inventoryLimit=Number(el.value);
    try{localStorage.setItem(scopedKey('stockpilot-page-size'),String(inventoryLimit))}catch{}
    moveInventoryPage(1);
  }else if(el.hasAttribute('data-page-jump'))moveInventoryPage(Number(el.value));
});

function inactiveMark(p){
  return p.active===false?'<span class="inactive-mark">Inactive</span>':'';
}
function setItemActivity(skus,active){
  businessTransaction(d=>{
    for(const p of d.products)if(skus.has(p.sku))p.active=active;
  });
}

function productFactList(fields){
 return '<dl>'+fields.map(([key,value])=>`<dt>${esc(key)}</dt><dd>${esc(value==null||value===''?'—':value)}</dd>`).join('')+'</dl>';
}
function phoneProductFacts(p){
 const number=n=>n==null||n===''?'—':fmt(n);
 const cover=coverage(p);
 const sales=[
  ['Monthly sales',number(p.monthlySales)],['Stock coverage',cover==null?(p.monthlySales===0?'No demand':'Not set'):cover.toFixed(2)+' months'],
  ['Orders · 15 days',number(p.orders)],['Units · 15 days',number(p.units)],
  ['Replenishment',p.lead==null?'—':fmt(p.lead)+(p.lead===1?' day':' days')],['Safety stock',number(p.safety)],
  ['Buy Box',p.bb==null?'—':fmt(p.bb)+'%'],['Total views',number(p.views)],['Out-of-stock views',number(p.oosViews)]
 ];
 const boxes=(p.lots||[]).map(l=>{
  const location=data.warehouses.find(w=>w.id===(l.warehouseId||'main'))?.name;
  return `<div class="sp-box-entry"><strong>${esc(l.box||'Unlabelled box')} · ${fmt(l.qty)} units</strong>
    <small>${esc([location,l.number?'Lot '+l.number:''].filter(Boolean).join(' · '))}</small>
    ${l.barcode?`<small>Box barcode · ${esc(l.barcode)}</small>`:''}
    ${l.lotBarcode?`<small>Lot barcode · ${esc(l.lotBarcode)}</small>`:''}</div>`;
 }).join('');
 return `<section class="sp-facts"><h3>Sales &amp; replenishment</h3>${productFactList(sales)}</section>
  ${boxes?`<section class="sp-facts"><h3>Boxes &amp; lots</h3>${boxes}</section>`:''}`;
}
function itemOverview(p){
 const phone=inventoryPhone?.matches;
 const fields=[['Item name',p.name],['Model',p.variantModel],['SKU',p.sku],['Product Tag',p.productTag],['Box Number',boxNumbers(p)],['Stock alert',fmt(reorder(p))+(p.stockAlert==null?' · Auto':' · Custom')],['Category',p.category],['Color',p.color],['Brand',p.brand],['ASIN',p.asin],['Barcode',p.barcode],['Channel',p.channel],['Selling price',money(p.salePrice)],['Cost price',money(p.costPrice)]];
 const pictures=[['Front',p.image],['Rear',p.rearImage],...(Array.isArray(p.otherImages)?p.otherImages:[]).map((src,i)=>['Other '+(i+1),src])];
 const upload=(slot,title,multi=false)=>`<label class="sp-upload">${title}<input type="file" data-slot="${slot}" accept="image/jpeg,image/png,image/webp" ${multi?'multiple':''}></label>`;
 if(phone){
  fields.splice(2,0,['Variation group',p.variantFamily]);
  fields.splice(6,0,['Rack / bin',binLabel(p)]);
 }
 return `<div class="sp-over"><section class="sp-identity"><h3>${phone?'Product details':'Primary Details'}</h3>${productFactList(fields)}</section>
 ${phone?phoneProductFacts(p):''}
 <section><div class="sp-media"><h3>Product images</h3><div class="sp-images">${pictures.map(([title,url],i)=>`<div><strong>${title}</strong>${(validPhotoLink(url)||(i===0&&linkedPhoto(url)))?`<img referrerpolicy="no-referrer" src="${esc(url)}" alt="${title}"><button class="inv-link" data-remove-photo="${i}">Remove</button>`:upload(i,'↑ Upload '+title)}</div>`).join('')}</div>
 ${upload('extra','↑ Upload or drop other images',true)}<small>15 images total · 5 MB each · PNG, JPG or WebP</small>
 ${hasProductPhoto(p)?`<div class="sp-square-export"><label>Square size <input type="number" aria-label="Main image size in pixels" min="1" max="2000" step="1" required value="2000"> px</label><button type="button" class="secondary" data-item-action="square">Download PNG</button><small role="status">2000 × 2000 px · White background</small></div>`:''}</div>
 <div class="sp-balance"><h3>Available <b>${fmt(invAvailable(p))}</b></h3><div>Reserved <b>${fmt(invReserved(p))}</b></div><div>Incoming <b>${fmt(invIncoming(p))}</b></div><hr><h3>Stock on hand <b>${fmt(p.stock)}</b></h3>${data.warehouses.map(w=>`<div>${esc(w.name)} <b>${fmt(warehouseStock(p,w.id))}</b></div>`).join('')}<hr><div>Boxed <b>${fmt(lotTotal(p))}</b></div><div>Loose <b>${fmt(unassigned(p))}</b></div></div></section></div>`;
}
function itemActivityTable(p,tab){
 const orders=tab==='Transactions';
 const columns=orders?['Date','Order','Type','Contact','Qty','Status']:['Date (IST)','Action','Change','Stock after','Location','Note'];
 const rows=orders?data.orders.flatMap(o=>o.lines.filter(l=>l.sku===p.sku).map(l=>[o.date,o.id,o.type,o.contactName,l.qty,orderStatus(o)])).reverse():
 data.moves.filter(m=>m.sku===p.sku).reverse().map(m=>[new Date(m.date).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}),m.type,(m.delta>0?'+':'')+m.delta,m.after,m.lot,m.note]);
 if(inventoryPhone?.matches&&rows.length){
  return '<div class="sp-activity">'+rows.map(row=>'<section>'+productFactList(columns.map((k,i)=>[k,row[i]]))+'</section>').join('')+'</div>';
 }
 return rows.length?`<div class="tablewrap"><table><thead><tr>${columns.map(c=>'<th>'+c+'</th>').join('')}</tr></thead><tbody>${rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v??'—')+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`:`<p class="empty">${orders?'No purchase or sales orders':'No stock movements'} for this SKU.</p>`;
}
function openStockItem(sku){
 if(cloud.role==='viewer'||!data.products.some(p=>p.sku===sku))return;
 const dialog=document.createElement('dialog');
 dialog.id='itemDetail';dialog.setAttribute('aria-label','Product details');
 dialog.innerHTML=`<div class="sp-layout"><section class="sp-side"><button class="sp-back secondary" data-item-action="close">Close product list</button><div class="sp-find"><select aria-label="Item status"><option value="all">All items</option><option value="active">Active items</option><option value="inactive">Inactive items</option></select><button class="primary" data-item-action="add" aria-label="Add product">＋</button><input type="search" placeholder="Search name, SKU or tag" aria-label="Search items"></div><div class="sp-list"></div></section>
 <section class="sp-main"><div class="sp-head"><button class="secondary sp-back" data-item-action="back">‹ Items</button><div class="sp-product-title"><span class="sp-thumbnail"></span><div><h2></h2><small></small></div></div><div class="sp-buttons"><button class="secondary" data-item-action="edit">Edit</button><button class="primary" data-item-action="adjust">Adjust Stock</button><button class="secondary" data-item-action="close" aria-label="Close product details">✕</button></div></div>
 <div class="sp-tabs">${['Overview','Transactions','History'].map(t=>`<button data-tab="${t}">${t}</button>`).join('')}</div><div class="sp-body"></div></section></div>`;
 document.body.append(dialog);
 const el=s=>dialog.querySelector(s),list=el('.sp-list'),search=el('input'),state=el('select'),body=el('.sp-body');
 let tab='Overview',busy=false;
 const product=()=>data.products.find(p=>p.sku===sku);
 state.value=product().active===false?'inactive':'active';
 function populate(){
   const q=search.value.trim().toLowerCase();
   const rows=data.products.filter(p=>(state.value==='all'||(p.active===false?'inactive':'active')===state.value)&&[p.name,p.sku,p.productTag,p.barcode].join(' ').toLowerCase().includes(q));
   list.innerHTML=rows.map(p=>`<button data-show-sku="${esc(p.sku)}" aria-current="${p.sku===sku}"><span>${esc(p.name)}<small>SKU: ${esc(p.sku)}</small></span><b>${fmt(invAvailable(p))} available</b></button>`).join('')||'<p class="empty">No matching items</p>';
 }
 function paint(){
   const p=product();if(!p)return dialog.close();
   const phone=inventoryPhone?.matches;
   el('.sp-main .sp-back').textContent=phone?'‹ Back':'‹ Items';
   el('.sp-thumbnail').innerHTML=phone?productPhoto(p):'';
   el('.sp-head h2').textContent=p.name;
   el('.sp-head small').textContent=[p.sku,phone?p.color:'',p.active===false?'Inactive':phone?({in:'In stock',low:'Low stock',out:'Out of stock'}[status(p)]):'Active'].filter(Boolean).join(' · ');
   dialog.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)));
   body.innerHTML=tab==='Overview'?itemOverview(p):itemActivityTable(p,tab);body.scrollTop=0;
 }
 function refresh(){
   if(!dialog.open)return;
   if(product())state.value=product().active===false?'inactive':'active';
   if(inventoryPhone?.matches){dialog.classList.remove('show-items');list.replaceChildren()}
   else populate();
   paint();el('[aria-current=true]')?.scrollIntoView({block:'nearest'});
 }
 function changePhotos(fn){
   businessTransaction(d=>{const p=d.products.find(x=>x.sku===sku);fn(p);if([p.image,p.rearImage,...(p.otherImages||[])].filter(Boolean).length>15)throw Error('Maximum 15 images per item.')});
   render();refresh();
 }
 async function upload(files,slot){
   if(!files.length||busy)return;
   const p=product(),count=[p.image,p.rearImage,...(p.otherImages||[])].filter(Boolean).length;
   if(count+files.length>15)return alert('Maximum 15 images per item.');
   busy=true;dialog.setAttribute('aria-busy','true');el('.sp-head small').textContent='Uploading images…';
   try{
     const urls=[];
     for(const file of files){
       if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5242880)throw Error('Choose JPG, PNG or WebP up to 5 MB.');
       const res=await fetch('/api/images'+accountQuery,{method:'POST',headers:cloudHeaders({'Content-Type':file.type}),body:file});
       const result=await res.json();if(!res.ok||!validPhotoLink(result.url))throw Error(result.error||'Upload failed');
       urls.push(result.url);
     }
     changePhotos(item=>{if(slot==='extra')item.otherImages=[...(item.otherImages||[]),...urls];else item[slot==='0'?'image':'rearImage']=urls[0]});
   }catch(e){alert(e.message)}finally{busy=false;dialog.removeAttribute('aria-busy');paint()}
 }
 dialog.onchange=e=>{if(e.target.dataset.slot)upload([...e.target.files],e.target.dataset.slot)};
 dialog.ondragover=e=>e.preventDefault();
 dialog.ondrop=e=>{e.preventDefault();if(e.target.closest('.sp-media'))upload([...e.dataTransfer.files],'extra')};
 dialog.oncancel=e=>{if(busy)e.preventDefault()};
 inventoryPhone?.addEventListener?.('change',refresh);
 dialog.onclose=()=>{inventoryPhone?.removeEventListener?.('change',refresh);dialog.remove()};
 search.oninput=state.onchange=populate;
 dialog.onclick=e=>{
   const b=e.target.closest('button');if(!b||busy)return;
   const {showSku,tab:next,itemAction,removePhoto}=b.dataset;
   if(showSku!==undefined){sku=showSku;dialog.classList.remove('show-items');list.querySelector('[aria-current=true]')?.setAttribute('aria-current','false');b.setAttribute('aria-current','true');paint();return}
   if(next){tab=next;paint();return}
   if(removePhoto!==undefined&&confirm('Remove this image from the product?')){
     const i=Number(removePhoto);changePhotos(p=>{if(i<2)p[i?'rearImage':'image']='';else p.otherImages.splice(i-2,1)});return;
   }
   if(itemAction==='square'){downloadSquarePhoto(product(),b);return}
   if(itemAction==='back'){if(inventoryPhone?.matches)return dialog.close();dialog.classList.add('show-items');search.focus();return}
   if(itemAction==='close')return dialog.close();
   if(['edit','adjust','add'].includes(itemAction)){
     if(itemAction==='adjust')adjust(product());else productModal(itemAction==='edit'?product():undefined);
     $('#dlg').addEventListener('close',refresh,{once:true});
   }
 };
 dialog.showModal();refresh();el(inventoryPhone?.matches?'.sp-main .sp-back':'.sp-buttons [data-item-action=close]').focus({preventScroll:true});
}
document.addEventListener('click',e=>{
 const target=e.target.closest('[data-open-item]');
 if(target){e.preventDefault();openStockItem(target.dataset.openItem);return}
 const row=e.target.closest('[data-detail-row]');
 if(row&&!e.target.closest('button,input,label,select,a,summary')&&!e.target.closest('td')?.querySelector('.pick-box'))openStockItem(row.dataset.detailRow);
});
document.addEventListener('keydown',e=>{
 if(['Enter',' '].includes(e.key)&&e.target.matches?.('.tableProduct[data-open-item]')){e.preventDefault();openStockItem(e.target.dataset.openItem)}
});

function alertTemplate(products){
 return [['SKU','Product name','Stock Alert Qty','Box Number'],...products.map(p=>[p.sku,p.name,p.stockAlert??'Auto',boxNumbers(p)])];
}
function readAlertSheet(text,products){
 const [header,...rows]=parseCSV(text);
 const keys=(header||[]).map(norm);
 const skuCol=keys.indexOf('sku'),limitCol=keys.findIndex(k=>aliases.stockAlert.includes(k));
 if(skuCol<0||limitCol<0)throw Error('Use the SKU and Stock Alert Qty columns.');
 const known=new Set(products.map(p=>p.sku)),changes=new Map();
 for(const row of rows){
   const sku=String(row[skuCol]??'').trim(),raw=String(row[limitCol]??'').trim();
   if(!raw)continue;
   if(!known.has(sku))throw Error('Unknown or missing SKU: '+sku);
   if(changes.has(sku))throw Error('Repeated SKU: '+sku);
   try{changes.set(sku,parseStockAlert(raw))}catch(err){throw Error(sku+' · '+err.message)}
 }
 if(!changes.size)throw Error('No alert quantities found.');
 return changes;
}
function saveAlertLimits(changes){
 businessTransaction(d=>{
   markUpload(d,'Stock alerts',[...changes]);
   const bySku=new Map(d.products.map(p=>[p.sku,p]));
   for(const [sku,limit] of changes){
     if(!bySku.has(sku))throw Error('Product list changed. Reopen stock alerts.');
     bySku.get(sku).stockAlert=parseStockAlert(limit);
   }
 });
}
function openSkuAlerts(){
 const products=data.products;
 if(!products.length)return toast('Add a product first.');
 modal('Set stock alerts',`<div id="skuAlertEditor">
 <p>Active SKUs trigger an alert when available units reach or fall below the limit. Leave the field empty for Auto or enter 0 for out-of-stock only.</p>
 <div class="actions"><button type="button" class="secondary" id="alertDownload">Download Excel template</button>
 <label class="field">Import limits (.xlsx or CSV)<input type="file" id="alertUpload" accept=".xlsx,.csv"></label></div>
 <p class="note">In a file, blank cells keep existing limits. Enter Auto to reset. Only alert limits are updated.</p>
 <input type="search" id="alertQuery" aria-label="Search products" placeholder="Search SKU, product or tag">
 <p id="alertFeedback" role="status"></p>
 <div class="tablewrap"><table><thead><tr><th>Product / SKU</th><th>Available</th><th>Stock Alert Qty</th><th>Preview</th></tr></thead>
 <tbody>${products.map((p,i)=>`<tr><td>${esc(p.name)}<small>${esc(p.sku)}</small></td><td>${fmt(invAvailable(p))}</td><td><input type="text" inputmode="numeric" data-limit="${i}" aria-label="Alert for ${esc(p.sku)}" value="${p.stockAlert??''}" placeholder="Auto · ${fmt(reorder({...p,stockAlert:null}))}"></td><td></td></tr>`).join('')}</tbody></table></div></div>`,()=>{
   if(!preview())throw Error('Correct invalid limits before saving.');
   const changes=new Map();
   inputs.forEach((input,i)=>{const p=products[i],limit=parseStockAlert(input.value);if(limit!==(p.stockAlert??null))changes.set(p.sku,limit)});
   if(changes.size){saveAlertLimits(changes);render();toast(changes.size+' stock alerts updated.')}
 },'Save limits');
 const inputs=[...document.querySelectorAll('#skuAlertEditor [data-limit]')],feedback=$('#alertFeedback'),query=$('#alertQuery'),upload=$('#alertUpload');
 function preview(){
   let changed=0,invalid=0;
   inputs.forEach((input,i)=>{
     const p=products[i],cell=input.closest('tr').cells[3];
     try{
       const stockAlert=parseStockAlert(input.value);
       if(stockAlert!==(p.stockAlert??null))changed++;
       cell.innerHTML=p.active===false?'Inactive':badge({...p,stockAlert});
     }catch{invalid++;cell.textContent='Invalid quantity'}
   });
   feedback.textContent=invalid?invalid+' invalid limits. Use whole numbers only.':changed+' changes across all SKUs';
   return !invalid;
 }
 query.oninput=()=>inputs.forEach((input,i)=>{const p=products[i];input.closest('tr').hidden=![p.name,p.sku,p.productTag].join(' ').toLowerCase().includes(query.value.trim().toLowerCase())});
 query.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()};
 inputs.forEach(el=>el.oninput=preview);
 $('#alertDownload').onclick=()=>downloadWorkbook(accountFile('stockpilot-alerts.xlsx'),{'Stock alerts':alertTemplate(products)});
 upload.onchange=async()=>{
   const file=upload.files[0];if(!file)return;
   const save=$('#save');save.disabled=true;
   try{
     const limits=readAlertSheet(await uploadRows(file),products);
     if(!upload.isConnected)return;
     inputs.forEach((input,i)=>{const sku=products[i].sku;if(limits.has(sku))input.value=limits.get(sku)??''});
     query.value='';query.oninput();preview();
   }catch(err){feedback.textContent=err.message}
   finally{upload.value='';if(upload.isConnected)save.disabled=false}
 };
 $('#dlg').addEventListener('close',()=>{$('#save').disabled=false},{once:true});
 preview();
}
document.addEventListener('click',e=>{if(e.target.closest('#setSkuAlerts'))openSkuAlerts()});

function squarePhotoBounds(width,height,size){
 if(!Number.isInteger(size)||size<1||size>2000||!(width>0&&height>0))throw Error('Invalid image dimensions');
 const scale=size/Math.max(width,height),w=width*scale,h=height*scale;
 return [(size-w)/2,(size-h)/2,w,h];
}
async function downloadSquarePhoto(p,button){
 const panel=button.parentElement,info=panel.querySelector('small'),size=panel.querySelector('input').valueAsNumber;
 button.disabled=true;info.textContent='Preparing PNG…';
 try{
   const image=new Image();
   if(linkedPhoto(p.image))image.crossOrigin='anonymous';
   image.referrerPolicy='no-referrer';image.src=p.image;
   await image.decode();
   const bounds=squarePhotoBounds(image.naturalWidth,image.naturalHeight,size);
   const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
   const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,size,size);
   ctx.imageSmoothingQuality='high';ctx.drawImage(image,...bounds);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
   if(!blob)throw Error('PNG conversion failed');
   download(p.sku.replace(/[^a-z0-9_-]/gi,'_')+'-'+size+'x'+size+'.png',blob,'image/png');
   info.textContent='PNG ready · '+size+' × '+size+' px';
 }catch{info.textContent='Cannot export this image. For restricted external links, upload the original file first.'}
 finally{button.disabled=false}
}

function binLabel(p){
 return (data.bins||[]).filter(b=>b.sku===p.sku).map(b=>[b.rack,b.bin].filter(Boolean).join(' / ')).join(', ');
}

function smartMatch(p,needle){
 if(!needle)return true;
 const fields=[p.name,p.sku,p.asin,p.brand,p.category,p.productTag,p.boxNumber,p.color,p.barcode,p.variantFamily,p.variantModel,...groupsOf(p),
 ...p.lots.flatMap(l=>[l.number,l.box,l.barcode,l.lotBarcode]),
 ...(data.bins||[]).filter(b=>b.sku===p.sku).flatMap(b=>[b.rack,b.bin]),
 ...(data.warehouses||[]).filter(w=>p.warehouseStock?.[w.id]>0||data.bins?.some(b=>b.sku===p.sku&&b.warehouse===w.id)).flatMap(w=>[w.name,w.code])];
 const text=fields.join(' ').toLowerCase();
 return needle.split(/\s+/).every(word=>text.includes(word));
}
function columnChoices(){
 const visible=displayedInventoryColumns();
 const ids=[...new Set([...visible,...invColumns.map(c=>c.id)])];
 return ids.map(id=>{
  const c=invColumns.find(x=>x.id===id);
  return '<div class="col-choice" draggable="true" data-col-id="'+id+'"><span title="Drag to reorder">⠿</span><label><input type="checkbox" data-inv-column="'+id+'" '+(visible.includes(id)?'checked':'')+'>'+c.label+'</label><button type="button" class="inv-link" data-col-step="-1" aria-label="Move '+c.label+' up">↑</button><button type="button" class="inv-link" data-col-step="1" aria-label="Move '+c.label+' down">↓</button></div>';
 }).join('');
}
function commitColumnOrder(){
 invLayout().columns=Array.from(document.querySelectorAll('[data-inv-column]:checked'),el=>el.dataset.invColumn);
 invLayout().detailed=true;saveInventoryPrefs(invLayout());refreshInventory(true);
}
let columnDrag;
document.addEventListener('dragstart',e=>{
 columnDrag=e.target.closest?.('[data-col-id]');
 if(columnDrag)e.dataTransfer.setData('text/plain',columnDrag.dataset.colId);
});
document.addEventListener('dragend',()=>columnDrag=null);
document.addEventListener('dragover',e=>{if(columnDrag&&e.target.closest?.('[data-col-id]'))e.preventDefault()});
document.addEventListener('drop',e=>{
 const dest=e.target.closest?.('[data-col-id]');
 if(!dest||!columnDrag||dest===columnDrag)return;
 e.preventDefault();
 if(columnDrag.compareDocumentPosition(dest)&4)dest.after(columnDrag);else dest.before(columnDrag);
 columnDrag=null;commitColumnOrder();
});
const quickFields=[['name','Product name'],['productTag','Product Tag'],['color','Color'],['category','Category'],['boxNumber','Box Number'],['brand','Brand'],['monthlySales','Monthly sales'],['costPrice','Cost ₹'],['salePrice','Price ₹']];
function applyQuick(rows,fd){
 const changes=[];
 rows.forEach((p,i)=>quickFields.forEach(([k,label],j)=>{
  const key='edit'+i+'_'+j;
  if(!fd.has(key))return;
  const raw=String(fd.get(key)).trim();
  if(raw===String(p[k]??''))return;
  if(k==='name'&&!raw)throw Error('Product name required for '+p.sku);
  let value=raw;
  if(['monthlySales','costPrice','salePrice'].includes(k)){
   if(!raw&&k==='monthlySales')value=null;
   else if(!raw||!Number.isFinite(+raw)||+raw<0||k==='monthlySales'&&!Number.isSafeInteger(+raw))throw Error('Invalid '+label+' for '+p.sku);
   else value=+raw;
  }
  changes.push({sku:p.sku,k,value});
 }));
 if(!changes.length)return;
 businessTransaction(d=>{
  const products=new Map(d.products.map(p=>[p.sku,p]));
  for(const c of changes)products.get(c.sku)[c.k]=c.value;
 });
}
function quickSheet(){
 const start=(inventoryPage-1)*inventoryLimit,rows=inventoryRows().slice(start,start+inventoryLimit);
 if(!rows.length)return toast('No matching products.');
 modal('Quick edit · '+rows.length+' SKUs','<p>Edit this page or paste cells from Excel. Stock changes use Physical Stock.</p><div class="tablewrap" id="quickGrid"><table><thead><tr><th>SKU</th>'+quickFields.map(f=>'<th>'+f[1]+'</th>').join('')+'</tr></thead><tbody>'+rows.map((p,i)=>'<tr><th>'+esc(p.sku)+'</th>'+quickFields.map(([k,label],j)=>'<td><input aria-label="'+esc(p.sku+' '+label)+'" name="edit'+i+'_'+j+'" value="'+esc(String(p[k]??''))+'"></td>').join('')+'</tr>').join('')+'</tbody></table></div>',fd=>{applyQuick(rows,fd);render()},'Save changes');
 $('#quickGrid').onpaste=e=>{
  const raw=e.clipboardData.getData('text/plain');
  if(!/[\t\n]/.test(raw)||!e.target.name)return;
  e.preventDefault();
  const [r,c]=e.target.name.slice(4).split('_').map(Number);
  const cells=raw.replace(/\r/g,'').replace(/\n$/,'').split('\n').map(x=>x.split('\t'));
  if(r+cells.length>rows.length||cells.some(row=>c+row.length>quickFields.length))return toast('Paste exceeds this page. No cells changed.');
  cells.forEach((row,i)=>row.forEach((v,j)=>$('#form').elements.namedItem('edit'+(r+i)+'_'+(c+j)).value=v));
 };
}
document.addEventListener('click',e=>{
 const step=e.target.closest?.('[data-col-step]');
 if(step){
  const row=step.closest('[data-col-id]'),up=step.dataset.colStep==='-1',adj=up?row.previousElementSibling:row.nextElementSibling;
  if(adj){if(up)adj.before(row);else adj.after(row);commitColumnOrder();step.focus()}
 }
 if(e.target.id==='quickEdit')quickSheet();
});
