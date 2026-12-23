'use strict';

// Layout is private to this browser. Filter changes never save the stock workspace.
const invCollator = new Intl.Collator('en-IN', {numeric:true, sensitivity:'base'});
const invColumns = [
  {id:'name', label:'Product / SKU', sort:'Name', text:true, cell:invProduct},
  {id:'color', label:'Color', text:true},
  {id:'asin', label:'ASIN', text:true},
  {id:'brand', label:'Brand', text:true, extra:true},
  {id:'category', label:'Category', text:true, extra:true},
  {id:'barcode', label:'Barcode', text:true, extra:true},
  {id:'channel', label:'Channel', text:true},
  {id:'stock', label:'Available', sort:'Stock', cell:p=>`<strong class="${p.stock===0?'red':''}">${fmt(p.stock)}</strong>`},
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
const invDefaultColumns = invColumns.filter(c=>!c.extra).map(c=>c.id);
const invSortFields = [...invColumns.filter(c=>c.id!=='actions'), {id:'sku', label:'SKU', text:true}];
const invRanges = [
  ['stock','Stock','min','max'], ['salePrice','Selling price (₹)','saleMin','saleMax',0.01],
  ['monthlySales','Monthly sales','salesMin','salesMax'], ['orders','15d orders','ordersMin','ordersMax'],
  ['bb','Buy Box (%)','bbMin','bbMax',0.01], ['reorder','Reorder at','reorderMin','reorderMax'],
  ['costPrice','Cost price (₹)','costMin','costMax',0.01], ['units','15d units','unitsMin','unitsMax']
];
const invDefaults = {
  search:'', status:'', brand:'', channel:'', category:'', color:'', sku:'', sort:'', period:'', eligible:'', location:'',
  ...Object.fromEntries(invRanges.flatMap(([, ,lo,hi])=>[[lo,''],[hi,'']]))
};
const invFilters={...invDefaults};
let invExpanded=false;

function readInventoryPrefs(){
  let saved;
  try {saved=JSON.parse(localStorage.getItem(scopedKey('stockpilot-inventory-layout-v1')))} catch {}
  const keys=saved?.columns;
  // Upgrade the previous default and Show all layouts once, leaving custom choices alone.
  if(Array.isArray(keys)&&!saved.version&&invDefaultColumns.every(id=>id==='color'||keys.includes(id))&&!keys.includes('color'))keys.push('color');
  return {
    mode:['cards','products'].includes(saved?.mode)?saved.mode:'table',
    columns:Array.isArray(keys)&&(!keys.length||keys.some(k=>invColumns.some(c=>c.id===k)))
      ?invColumns.map(c=>c.id).filter(k=>keys.includes(k)):[...invDefaultColumns]
  };
}
const invPrefs=readInventoryPrefs();
function saveInventoryPrefs(){
  try {localStorage.setItem(scopedKey('stockpilot-inventory-layout-v1'),JSON.stringify({...invPrefs,version:2}))}
  catch {toast('Layout changed for this session. Browser storage is unavailable.')}
}
function resetInventory(statusFilter='all'){
  picking=false; picked.clear(); activeGroup='';
  Object.assign(invFilters,invDefaults);
  if(statusFilter==='eligible')invFilters.eligible='yes';
  else if(statusFilter!=='all')invFilters.status=statusFilter;
  invExpanded=false;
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
  const ranges=invRanges.filter(([, ,lo,hi])=>f[lo]!==''||f[hi]!=='');
  const rows=data.products.filter(p=>{
    if(activeGroup&&!groupsOf(p).includes(activeGroup))return false;
    if(view==='alerts'&&status(p)==='in')return false;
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
    for(const [id, ,lo,hi] of ranges){
      const n=id==='reorder'?reorder(p):p[id];
      if(n==null||f[lo]!==''&&n<Number(f[lo])||f[hi]!==''&&n>Number(f[hi]))return false;
    }
    return !needle||[p.name,p.sku,p.asin,p.brand,p.category,p.color,p.barcode,...p.lots.flatMap(l=>[l.number,l.box,l.barcode,l.lotBarcode])]
      .some(v=>String(v??'').toLowerCase().includes(needle));
  });
  const [key,order]=f.sort.split(':');
  const field=invSortFields.find(c=>c.id===key);
  return field?rows.sort(invCompare(field,order)):rows;
}
function invProduct(p){
  const details=[p.sku];
  if(view==='dashboard')details.push(p.brand,...(p.barcode?[p.barcode]:[]));
  return `<div class="tableProduct">${productPhoto(p)}<div><strong title="${esc(p.name)}">${esc(p.name)}</strong><small>${details.map(esc).join(' · ')}</small></div></div>`;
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
  return `<th scope="col" ${active?'aria-sort="'+(order==='asc'?'ascending':'descending')+'"':''}><button data-inv-sort="${c.id}:${direction}" title="Sort ${c.label} ${direction==='asc'?'ascending':'descending'}">${c.label}<i class="inv-sort-mark" aria-hidden="true"></i></button></th>`;
}
// The overview snapshot always uses its original full set of columns.
function table(ps,keys=invDefaultColumns.filter(id=>id!=='color'),sortable=false){
  const cols=invColumns.filter(c=>keys.includes(c.id));
  return `<div class="tablewrap${sortable?' inv-table':''}" tabindex="0" role="region" aria-label="Inventory table"><table><thead><tr>${sortable&&picking?'<th>Pick</th>':''}${cols.map(c=>invHeader(c,sortable)).join('')}</tr></thead><tbody>${ps.map(p=>`<tr>${sortable&&picking?`<td>${pickBox(p)}</td>`:''}${cols.map(c=>`<td data-field="${c.id}">${invCell(p,c)}</td>`).join('')}</tr>`).join('')}</tbody></table>${!ps.length?'<div class="empty">No products to show.</div>':''}</div>`;
}
function invCards(rows,keys){
  const cols=invColumns.filter(c=>keys.includes(c.id)&&!['name','actions'].includes(c.id));
  return `<div class="inv-cards">${rows.map(p=>`<article class="inv-card">${pickBox(p)}
    ${keys.includes('name')?invProduct(p):''}
    ${cols.length?`<dl>${cols.map(c=>`<div data-field="${c.id}"><dt>${c.label}</dt><dd>${invCell(p,c)}</dd></div>`).join('')}</dl>`:''}
    ${keys.includes('actions')?`<div class="inv-actions">${invColumns.find(c=>c.id==='actions').cell(p)}</div>`:''}
  </article>`).join('')}</div>`;
}

// This view always shows the same three values, independently of table preferences.
function invProducts(rows){
  return `<div class="inv-products">${rows.map(p=>`<article class="inv-product">${pickBox(p)}
    <div class="inv-picture">
      ${hasProductPhoto(p)?`<img src="${esc(p.image)}" alt="" loading="lazy" decoding="async">`:''}
      <span class="inv-photo-symbol" role="img" aria-label="No product image"></span>
    </div>
    <dl>
      <div class="inv-product-sku"><dt>SKU</dt><dd>${esc(p.sku)}</dd></div>
      <div class="inv-product-color"><dt>Color</dt><dd>${esc(p.color||'—')}</dd></div>
      <div class="inv-product-qty"><dt>Qty</dt><dd class="${p.stock===0?'red':''}">${fmt(p.stock)}</dd></div>
    </dl>
  </article>`).join('')}</div>`;
}
document.addEventListener('error',event=>{
  if(event.target.matches?.('.inv-picture img'))event.target.remove();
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
  return `<details class="inv-columns" ${invPrefs.mode==='products'?'hidden':''}>
    <summary class="secondary"><span class="inv-icon inv-columns-icon" aria-hidden="true"></span>Columns</summary>
    <div class="inv-panel" role="group" aria-label="Visible columns">
      <div class="inv-menu-title"><strong>Visible columns</strong><button class="inv-link" data-inv="defaults">Reset to default</button></div>
      <div class="inv-checks">${invColumns.map(c=>`<label><input type="checkbox" data-inv-column="${c.id}"${invPrefs.columns.includes(c.id)?' checked':''}>${c.label}</label>`).join('')}</div>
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
  const units=rows.reduce((sum,p)=>sum+p.stock,0);
  const total=view==='alerts'?data.products.filter(p=>status(p)!=='in').length:data.products.length;
  return (rows.length===total?'':fmt(rows.length)+' of ')+fmt(total)+(total===1?' product':' products')+
    ' · '+fmt(units)+(units===1?' unit':' units');
}
function invActive(){
  return Object.keys(invDefaults).filter(k=>invFilters[k]!==''&&!['search','status','brand','sort'].includes(k));
}
function invChips(){
  const active=invActive();
  return Object.keys(invFilters).some(k=>invFilters[k]!=='')?`<div class="inv-chips">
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
function invResults(rows){
  const error=invRangeError();
  if(error)return `<div class="empty red" role="alert">${esc(error)}</div>`;
  if(invPrefs.mode!=='products'&&!invPrefs.columns.length)return '<div class="empty">All columns are hidden. <button class="inv-link" data-inv="defaults">Restore default columns</button></div>';
  if(!rows.length)return '<div class="empty">'+(data.products.length?'No products match your filters.':'No products yet. Add a product or import a CSV.')+'</div>';
  if(invPrefs.mode==='products')return invProducts(rows);
  return invPrefs.mode==='cards'?invCards(rows,invPrefs.columns):table(rows,invPrefs.columns,true);
}
function inventory(){
  if(activeGroup&&!groupNames().includes(activeGroup))activeGroup="";
  const liveSkus=new Set(data.products.map(p=>p.sku));
  for(const sku of picked)if(!liveSkus.has(sku))picked.delete(sku);
  const rows=inventoryRows();
  const statuses=[['out','Out of stock'],['low','Low stock']];
  if(view!=='alerts')statuses.push(['in','In stock']);
  const modes=[['table','Horizontal'],['cards','Vertical'],['products','Only Product View']];
  return `<section class="panel inv-work">
    <div class="inv-head">
      <h2 id="inv-count" aria-live="polite">${invCount(rows)}</h2>
      <div class="inv-modes" role="group" aria-label="Stock view">${modes.map(([key,label])=>`<button data-inv-mode="${key}" aria-pressed="${invPrefs.mode===key}"><span class="inv-icon inv-${key}-icon" aria-hidden="true"></span>${label}</button>`).join('')}</div>
      ${invColumnMenu()}
      ${view==='inventory'?'':'<button class="secondary inv-export" data-act="export" title="Export the full workspace, including all products">Export all (.xlsx)</button>'}
    </div>
    <div class="inv-bar">
      <label class="inv-search"><span aria-hidden="true"></span><input type="search" data-inv-filter="search" aria-label="Search inventory" placeholder="Search product, ASIN, SKU, barcode…" value="${esc(invFilters.search)}"></label>
      ${invSelect('status','Stock status',statuses,'All statuses')}
      ${invSelect('brand','Brand',invChoices('brand'),'All brands')}
      <button class="secondary inv-filter-btn" data-inv="more" aria-controls="inv-advanced" aria-expanded="${invExpanded}"><span class="inv-icon inv-filter-icon" aria-hidden="true"></span>Filters<span id="inv-n">${invActive().length||''}</span></button>
      ${invSelect('sort','Sort by',invSortChoices(),'Sort by')}
    </div>
    ${invAdvanced()}
    <div id="inv-chips">${invChips()}</div>
    <div id="pick-bar">${pickToolbar(rows)}</div>
    <div id="inv-results">${invResults(rows)}</div>
  </section>`;
}
function refreshInventory(keepRow=false){
  const results=$('#inv-results');
  if(!results)return;
  const rows=inventoryRows();
  $('#inv-count').textContent=invCount(rows);
  $('#inv-n').textContent=invActive().length||'';
  $('#inv-chips').innerHTML=invChips();
  updatePickBar(rows);
  const oldTable=results.querySelector('.tablewrap');
  const left=oldTable?.scrollLeft||0,top=keepRow?oldTable?.scrollTop||0:0;
  results.innerHTML=invResults(rows);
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
  if(inv==='more'){
    invExpanded=!invExpanded;
    $('#inv-advanced').hidden=!invExpanded;
    button.setAttribute('aria-expanded',invExpanded);
    return;
  }
  if(inv==='done'){invCloseColumns(true);return}
  if(inv==='clear'){
    Object.assign(invFilters,invDefaults);
    document.querySelectorAll('[data-inv-filter]').forEach(el=>el.value='');
  }else if(invRemove){
    invFilters[invRemove]='';
    $('[data-inv-filter="'+invRemove+'"]').value='';
  }else if(invSort){
    invFilters.sort=invSort;
    $('#inv-sort').value=invSort;
  }else if(invMode){
    invPrefs.mode=invMode;
    $('.inv-columns').hidden=invMode==='products';
    document.querySelectorAll('[data-inv-mode]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.invMode===invMode));
    saveInventoryPrefs();
  }else if(['show','hide','defaults'].includes(inv)){
    invPrefs.columns=inv==='show'?invColumns.map(c=>c.id):inv==='hide'?[]:[...invDefaultColumns];
    document.querySelectorAll('[data-inv-column]').forEach(el=>el.checked=invPrefs.columns.includes(el.dataset.invColumn));
    saveInventoryPrefs();
  }else return;
  refreshInventory(['show','hide','defaults'].includes(inv));
  if(invSort)$('[data-inv-sort^="'+invSort.split(':')[0]+':"]')?.focus({preventScroll:true});
});
function invOnFilter(e){
  const target=e.target,key=target.dataset.invFilter;
  if(!key||invFilters[key]===target.value)return;
  invFilters[key]=target.value;
  refreshInventory();
}
document.addEventListener('input',invOnFilter);
document.addEventListener('change',e=>{
  if(e.target.dataset.invColumn){
    invPrefs.columns=Array.from(document.querySelectorAll('[data-inv-column]:checked'),el=>el.dataset.invColumn);
    saveInventoryPrefs();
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
    item.stock+=p.stock;
    if(state==='low'||state==='out')item[state]++;
  }
  return [...groups.values()].sort((a,b)=>b.stock-a.stock||invCollator.compare(a.name,b.name));
}
function brandSheet(){
  return [['Company','Brand','SKUs','Available units','Low stock SKUs','Out of stock SKUs'],
    ...brandSummary().map(b=>[companyName(),b.name,b.skus,b.stock,b.low,b.out])];
}
function suggestionList(){
  return '<datalist id="brandNames">'+invChoices('brand').map(([name])=>'<option value="'+esc(name)+'"></option>').join('')+'</datalist>';
}
function brandDashboard(){
  const rows=brandSummary();
  if(!rows.length) return `<section class="panel brand-empty">
    <h2>Start your inventory for ${esc(companyName())}</h2>
    <p>Enter a brand when you add products, or import a file with a Brand column. Your stock totals will appear here.</p>
    <button type="button" class="secondary" data-act="template">Download CSV template</button>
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
  stopCamera();
  view=kind?'alerts':'inventory';
  query='';
  resetInventory(kind||'all');
  invFilters.brand=name;
  render();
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
let picking=false,activeGroup='';
const groupsOf=p=>Array.isArray(p.inventoryGroups)?p.inventoryGroups.filter(x=>typeof x==='string'&&x):[];
const groupNames=()=>[...new Set(data.products.flatMap(groupsOf))].sort(invCollator.compare);
const pickedProducts=()=>data.products.filter(p=>picked.has(p.sku));
function pickBox(p){
  return picking?`<label class="pick-box"><input type="checkbox" data-pick-sku="${esc(p.sku)}" aria-label="Select ${esc(p.sku)}" ${picked.has(p.sku)?'checked':''}></label>`:'';
}
function pickToolbar(rows){
  const count=pickedProducts().length,shown=rows.filter(p=>picked.has(p.sku)).length;
  const groups=groupNames(),disabled=count?'':'disabled';
  return `<div class="pick-tools">
    <button class="secondary" data-pick-action="toggle" aria-pressed="${picking}">${picking?'Done':'Select products'}</button>
    ${groups.length?`<select aria-label="Product group" id="pick-group"><option value="">All groups</option>${invOptions(groups.map(g=>[g,g]),activeGroup)}</select>`:''}
    ${picking?`<label><input type="checkbox" id="pick-all" ${rows.length&&shown===rows.length?'checked':''} ${rows.length?'':'disabled'}> Select all (${rows.length})</label>
    <strong aria-live="polite">${count} selected${count>shown?' · '+(count-shown)+' hidden by filters':''}</strong>
    <button class="inv-link" data-pick-action="clear" ${disabled}>Clear</button>
    <div class="actions"><button class="secondary" data-pick-action="group" ${disabled}>＋ Create / add to group</button>
    ${activeGroup?'<button class="secondary" data-pick-action="remove" '+disabled+'>Remove from group</button>':''}
    <button class="primary" data-pick-action="export" ${disabled}>Export selected (.xlsx)</button>
    <button class="secondary pick-delete" data-pick-action="delete" ${disabled}>Delete selected</button></div>`:''}
  </div>`;
}
function updatePickBar(rows=inventoryRows()){
  const bar=$('#pick-bar');if(!bar)return;
  bar.innerHTML=pickToolbar(rows);
  const all=$('#pick-all');
  if(all)all.indeterminate=!all.checked&&rows.some(p=>picked.has(p.sku));
}
function selectedSheet(products){
  return [[...fields.map(f=>f[1]),'Groups','Boxed stock','Loose stock','Status'],
    ...products.map(p=>[...fields.map(f=>p[f[0]]),groupsOf(p).join(', '),lotTotal(p),unassigned(p),status(p)])];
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
  if(el.id==='pick-group'){activeGroup=el.value;refreshInventory();return}
  if(el.id==='pick-all'){
    for(const p of inventoryRows())el.checked?picked.add(p.sku):picked.delete(p.sku);
    refreshInventory(true);return;
  }
  const sku=el.dataset.pickSku;
  if(sku!==undefined){el.checked?picked.add(sku):picked.delete(sku);updatePickBar()}
});
document.addEventListener('click',e=>{
  const action=e.target.closest('[data-pick-action]')?.dataset.pickAction;
  if(!action)return;
  if(action==='toggle'||action==='clear'){
    if(action==='toggle')picking=!picking;
    picked.clear();refreshInventory(true);return;
  }
  const products=pickedProducts(),skus=new Set(products.map(p=>p.sku));
  if(!products.length)return;
  if(action==='export')return downloadWorkbook(accountFile('selected-products.xlsx'),{Inventory:selectedSheet(products)});
  if(action==='delete')return deletePicked(products);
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

function variantSwitch(){
  return '<label class="variant-switch"><input type="checkbox" name="useVariants" id="variantSwitch"> Add product with variations</label>';
}
function variantPanel(){
  return `<fieldset id="variantPanel" hidden disabled>
    <div class="panelhead"><h3>Variations</h3><button type="button" class="secondary" data-variant="add">＋ Add variation</button></div>
    <p class="note">Enter one row per combination. Use a unique SKU and a color or size/model. Leave barcodes blank to generate them. All rows share the product image.</p>
    <div id="variantRows"></div><p class="red" role="alert" id="variantError"></p>
  </fieldset>`;
}
const variationInputs=[
  ['sku','SKU','text'],['color','Color','text'],['model','Size / model','text'],['stock','Opening qty','number'],
  ['salePrice','Selling price (₹)','number'],['costPrice','Cost price (₹)','number'],['barcode','Barcode','text'],['asin','ASIN','text']
];
function variationRow(values={}){
  return '<div class="variation-row">'+variationInputs.map(([key,label,type])=>
    `<label class="field">${label}<input name="v_${key}" type="${type}" value="${esc(values[key]??(type==='number'?0:''))}" ${key==='sku'||type==='number'?'required':''} ${type==='number'?'min="0" step="'+(key==='stock'?'1':'0.01')+'"':''}></label>`
  ).join('')+'<button type="button" class="mini" data-variant="remove">Remove</button></div>';
}
document.addEventListener('change',e=>{
  if(e.target.id!=='variantSwitch')return;
  const enabled=e.target.checked,form=e.target.form,panel=$('#variantPanel'),rows=$('#variantRows');
  if(enabled&&!rows.children.length){
    const defaults=Object.fromEntries(variationInputs.map(([key])=>[key,form.elements[key]?.value]));
    rows.innerHTML=variationRow(defaults)+variationRow({costPrice:defaults.costPrice,salePrice:defaults.salePrice});
  }
  for(const [key] of fields){
    if(['name','brand','category','channel','lead','safety'].includes(key))continue;
    const input=form.elements[key];
    input.disabled=enabled;input.closest('label').style.display=enabled?'none':'';
  }
  panel.disabled=panel.hidden=!enabled;
  $('#save').textContent=enabled?'Save variations':'Save';
});
document.addEventListener('click',e=>{
  const button=e.target.closest('[data-variant]');if(!button)return;
  const rows=$('#variantRows');
  if(button.dataset.variant==='remove'){
    if(rows.children.length===1){$('#variantError').textContent='Keep one row or switch off variations.';return}
    button.closest('.variation-row').remove();
  }else{
    const prev=rows.lastElementChild;
    rows.insertAdjacentHTML('beforeend',variationRow({costPrice:prev.querySelector('[name=v_costPrice]').value,salePrice:prev.querySelector('[name=v_salePrice]').value}));
    rows.lastElementChild.querySelector('input').focus();
  }
  $('#variantError').textContent='';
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
    return {sku:v.sku,name:[name,v.model,v.color].filter(Boolean).join(' · '),brand,category:fd.get('category').trim(),
      channel:fd.get('channel'),lead:Number(fd.get('lead')),safety:Number(fd.get('safety')),color:v.color,asin:v.asin,
      variantFamily:group,variantModel:v.model,inventoryGroups:[group],barcode,stock,costPrice,salePrice,
      image:validPhotoLink(image)?image:'',lots:[],orders:0,units:0,bb:0,views:null,oosViews:null,monthlySales:null};
  });
  if(!additions.length)throw Error('Add at least one variation.');
  businessTransaction(d=>{
    d.products.push(...additions);
    for(const p of additions)if(p.stock) d.moves.push({date:new Date().toISOString(),sku:p.sku,type:'Opening stock',delta:p.stock,after:p.stock,note:group,batchId,barcode:p.barcode,warehouseId:MAIN});
  });
  return additions.length;
}
