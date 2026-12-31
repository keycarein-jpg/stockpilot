'use strict';
const bulk={rows:[],type:'Stock in',reference:'',party:'',note:'',catalogQuery:'',selected:new Set(),serial:0};
const bulkRowKey=(sku,lot)=>JSON.stringify([sku,lot]);
const bulkProduct=sku=>data.products.find(p=>p.sku===sku);
function cleanBulk(){bulk.rows=bulk.rows.filter(r=>bulkProduct(r.sku));for(const row of bulk.rows){let p=bulkProduct(row.sku);if(row.lot&&!p.lots.some(l=>l.id===row.lot)&&!data.warehouses.some(w=>whToken(w.id)===row.lot))row.missingLocation=true;if(row.group&&!p.lots.some(l=>l.number===row.group))row.group=''}}
function queueLine(p,lot='',qty=1,code='',group=''){
 let existing=bulk.rows.find(r=>r.sku===p.sku&&(r.lot||whToken(MAIN))===(lot||whToken(MAIN)));
 if(existing){if(qty>0)existing.qty=Number(existing.qty||0)+qty;if(code)existing.code=code;return existing}
 let row={id:++bulk.serial,sku:p.sku,lot,qty,code,group};bulk.rows.push(row);return row;
}
function addCatalogProducts(products){let added=0;for(let p of products){if(!bulk.rows.some(r=>r.sku===p.sku)){queueLine(p,whToken(warehouseDraft.where),0);added++}}bulk.selected.clear();updateBulk();renderCatalog();toast(added+' products added to batch. Enter quantities.')}
function catalogMatches(){let q=bulk.catalogQuery.trim().toLowerCase();return data.products.filter(p=>[p.name,p.sku,p.asin,p.brand,p.barcode,...p.lots.map(l=>l.barcode+' '+l.lotBarcode)].join(' ').toLowerCase().includes(q))}
function catalogTable(){
 let ps=catalogMatches();return '<div class="catalog-meta"><span>'+fmt(ps.length)+' products · '+fmt(bulk.selected.size)+' selected</span><button type="button" class="mini" data-bulk="select-visible">Select listed</button> <button type="button" class="mini" data-bulk="clear-selection">Clear selection</button></div><div class="tablewrap catalog-scroll"><table><thead><tr><th><span class="sr-only">Select</span></th><th>Product / SKU</th><th>Barcode</th><th>Stock</th><th>Action</th></tr></thead><tbody>'+ps.map((p,i)=>'<tr><td><input type="checkbox" aria-label="Select '+esc(p.sku)+'" data-pick="'+esc(p.sku)+'" '+(bulk.selected.has(p.sku)?'checked':'')+'></td><td><div class="tableProduct">'+productPhoto(p)+'<div><strong>'+esc(p.name)+'</strong><small>'+esc(p.sku)+' · '+esc(p.brand)+'</small></div></div></td><td class="code-num">'+esc(p.barcode||'—')+'</td><td>'+fmt(p.stock)+'</td><td><button class="mini" type="button" data-bulk="add-one" data-sku="'+esc(p.sku)+'">Add</button></td></tr>').join('')+'</tbody></table>'+(!ps.length?'<p class="empty">No matching products. Create products or import CSV first.</p>':'')+'</div>';
}
function renderCatalog(){let el=$('#bulkCatalog');if(el)el.innerHTML=catalogTable()}
function bulkLocation(p,r){return stockLocation(p,r.lot).qty}
function bulkLocationOptions(p,r){if(r.missingLocation)return '<option value="" selected disabled>Choose a location</option>'+locationOptions(p,'removed');
 if(!r.group)return locationOptions(p,r.lot);return p.lots.filter(l=>l.number===r.group).map(l=>'<option value="'+esc(l.id)+'" '+(r.lot===l.id?'selected':'')+'>'+esc(l.number+' / '+(l.box||'Box'))+' · '+l.qty+' units</option>').join('')}
function bulkTable(){
 cleanBulk();if(!bulk.rows.length)return '<div class="bulk-empty"><strong>No items in this batch</strong><p>Scan a barcode, select products below, or add all products to start.</p></div>';
 return '<div class="tablewrap"><table class="bulk-table"><thead><tr><th>Product / SKU</th><th>Stock location</th><th>Available</th><th>Quantity</th><th>After</th><th></th></tr></thead><tbody>'+bulk.rows.map(r=>{let p=bulkProduct(r.sku),have=bulkLocation(p,r),q=Number(r.qty||0),after=whAfter(have,q);return '<tr data-bulk-row="'+r.id+'"><td><strong>'+esc(p.name)+'</strong><small>'+esc(p.sku)+(r.code?' · '+esc(r.code):'')+'</small></td><td><select aria-label="Location for '+esc(p.sku)+'" data-bulk-location="'+r.id+'">'+bulkLocationOptions(p,r)+'</select></td><td>'+fmt(have)+'</td><td><input class="bulk-qty" type="number" min="0" max="999999999" step="1" aria-label="Quantity for '+esc(p.sku)+'" data-bulk-qty="'+r.id+'" value="'+esc(r.qty)+'"></td><td data-after="'+r.id+'" class="'+(after<0?'red':'')+'">'+fmt(after)+'</td><td><button type="button" class="mini" data-bulk="remove-row" data-row="'+r.id+'" aria-label="Remove '+esc(p.sku)+'">Remove</button></td></tr>'}).join('')+'</tbody></table></div>';
}
function bulkTotals(){let active=bulk.rows.filter(r=>Number(r.qty)>0);return {lines:active.length,units:active.reduce((n,r)=>n+Number(r.qty),0),skus:new Set(active.map(r=>r.sku)).size}}
function updateBulkSummary(){
 if(typeof paintScanBill==='function')paintScanBill();
 const t=bulkTotals(),el=$('#bulkTotals'),count=$('#whRunningUnits');
 if(count)count.textContent=fmt(t.units)+(t.units===1?' unit':' units');
 if(el)el.innerHTML='<strong>'+fmt(t.skus)+(t.skus===1?' SKU':' SKUs')+'</strong> · '+fmt(t.lines)+(t.lines===1?' line':' lines')+' · <strong>'+fmt(t.units)+(t.units===1?' unit':' units')+'</strong>';let btn=$('#bulkCommit');if(btn){btn.disabled=!t.lines;btn.textContent=(warehouseDraft.hold?'Hold for inspection':'Confirm '+bulk.type.toLowerCase())+' ('+fmt(t.units)+')'};for(let r of bulk.rows){let el=document.querySelector('[data-after="'+r.id+'"]'),p=bulkProduct(r.sku);if(el&&p){let after=whAfter(bulkLocation(p,r),Number(r.qty||0));el.textContent=fmt(after);el.classList.toggle('red',after<0)}}}
function updateBulk(){let el=$('#bulkRows');if(el)el.innerHTML=warehouseDraft.focused?whDraftRows():bulkTable();updateBulkSummary()}
function bulkRegister(){let codes=barcodeEntries();return '<section class="panel"><details><summary class="register-summary">Barcode register ('+fmt(codes.length)+')</summary><p class="note">Select a product, box or lot barcode to add it to the batch.</p><div class="tablewrap catalog-scroll"><table><thead><tr><th>Barcode</th><th>Product / Location</th><th>Action</th></tr></thead><tbody>'+codes.map(x=>'<tr><td class="code-num">'+esc(x.code)+'</td><td>'+esc(x.p.sku)+'<small>'+esc(x.group?'Lot '+x.group.number:x.lot?x.lot.number+' / '+x.lot.box:'Product')+'</small></td><td><button class="mini" data-act="scan-fill" data-code="'+esc(x.code)+'">Add to batch</button></td></tr>').join('')+'</tbody></table>'+(!codes.length?'<p class="empty">No barcodes assigned.</p>':'')+'</div></details></section>'}
function bulkScanPage(){cleanBulk();return '<div class="bulk-intro"><section class="panel scanner-panel"><div class="panelhead"><h2>Scan products into batch</h2><button class="secondary" data-wh="focus">Warehouse mode</button><button class="secondary" data-receive>+ Bulk add / receive stock</button></div>'+whScanner()+'</section><section class="panel bulk-settings"><h2>Transaction details</h2><div class="bulk-segments" role="group" aria-label="Transaction type">'+['Stock in','Stock out','Customer return'].map(t=>'<button type="button" class="'+(t===bulk.type?'active':'')+'" data-bulk="type" data-type="'+t+'">'+t.toUpperCase()+'</button>').join('')+'</div>'+whSettings()+'<div class="fields"><label class="field">Invoice / delivery reference<input id="bulkRef" value="'+esc(bulk.reference)+'" placeholder="Invoice or reference"></label><label class="field">Vendor / customer<input id="bulkParty" value="'+esc(bulk.party)+'" placeholder="Optional name"></label><label class="field wide">Note<input id="bulkNote" value="'+esc(bulk.note)+'" placeholder="Reason or remarks"></label></div><p class="note">One transaction applies to all quantities in the batch.</p></section></div><section class="panel bulk-batch"><div class="panelhead"><div><h2>Transaction batch</h2><p class="note">Review location and quantity before confirming.</p></div><div class="actions"><button class="secondary" data-bulk="add-all">Add all products</button><button class="secondary" data-bulk="clear-batch">Clear batch</button></div></div><div class="bulk-qty-toolbar"><label class="field">Apply same quantity to all<input id="bulkAllQty" type="number" min="0" step="1" value="1"></label><button class="secondary" data-bulk="apply-qty">Apply</button><span class="note">Zero quantity rows will be skipped.</span></div><div id="bulkRows">'+bulkTable()+'</div><div class="bulk-footer"><div id="bulkTotals">'+fmt(bulkTotals().skus)+' SKUs · '+fmt(bulkTotals().lines)+' lines · '+fmt(bulkTotals().units)+' units</div><button class="primary" id="bulkCommit" data-bulk="commit" '+(!bulkTotals().lines?'disabled':'')+'>Confirm '+bulk.type.toUpperCase()+' ('+bulkTotals().lines+')</button></div></section><section class="panel"><div class="panelhead"><div><h2>Product catalog</h2><p class="note">Select multiple SKUs or add every product to the batch.</p></div><div class="actions"><button class="secondary" data-bulk="master">New SKUs only</button><button class="primary" data-bulk="add-selected">Add selected</button></div></div><div class="toolbar"><input id="catalogSearch" value="'+esc(bulk.catalogQuery)+'" placeholder="Search product, SKU, ASIN, barcode…"></div><div id="bulkCatalog">'+catalogTable()+'</div></section>'+bulkRegister()}
function bulkFindBarcode(raw){
 if(typeof cancelWedge==='function')cancelWedge();
 try{
   const {p,row}=queueWarehouseScan(raw);
   updateBulk();whFeedback('Added · '+p.sku,p,row);whBeep();
   $('#scanCode').value='';whFocusInput();
 }catch(error){
   if(whTouchInput()&&$('#scanCode'))$('#scanCode').value='';
   whFeedback(error.message,null,null,true);whBeep(true);whFocusInput($('#scanCode'),true);
   if(error.boxChoices)whChooseBox(error.boxChoices);
 }
}
function stageBulkTransaction(){
 whRequire('stock');
 const original=data,staged=structuredClone(data),batchId='TX-'+crypto.randomUUID().replace(/-/g,'').slice(0,12).toUpperCase();
 const items=bulk.rows.filter(r=>Number(r.qty)>0),ref=bulk.reference.trim(),po=warehouseDraft.po;
 const seen=new Set(),entries=[];
 let lineCount=0,total=0;
 try{
   data=staged;
   if(bulk.type==='Stock in')receiptCheck(staged,items,warehouseDraft.where,po,ref);
   for(const r of bulk.rows){
     const qty=Number(r.qty);
     if(!Number.isSafeInteger(qty)||qty<0)throw Error('Enter a valid whole quantity for '+r.sku);
     if(!qty)continue;
     const p=bulkProduct(r.sku);
     if(!p)throw Error('Product no longer exists: '+r.sku);
     const key=bulkRowKey(r.sku,r.lot||whToken(MAIN));
     if(seen.has(key))throw Error('Combine repeated rows for '+r.sku+' at the same location.');
     seen.add(key);
     if(r.missingLocation)throw Error('Choose a new location for '+r.sku+'.');
     if(r.group&&!p.lots.some(l=>l.id===r.lot&&l.number===r.group))throw Error('Choose a box in lot '+r.group+' for '+r.sku);
     const note=[ref,bulk.party,bulk.note].filter(Boolean).join(' · ');
     try{
       if(bulk.type==='Customer return')receiveReturn(p,r.lot,qty,warehouseDraft.hold,note,r.code);
       else moveStock(p,r.lot,bulk.type,qty,note,r.code||'');
     }catch(e){throw Error(r.sku+' · '+e.message)}
     const m=staged.moves.at(-1);
     Object.assign(m,{batchId,reference:ref,party:bulk.party});
     entries.push(m);lineCount++;total+=qty;
   }
   if(!lineCount)throw Error('Enter at least one positive quantity.');
   if(bulk.type==='Stock in')recordReceipt(staged,po,ref,entries);
   checkWorkspace(staged);return {staged,batchId,lineCount,total,entries};
 }finally{data=original}
}
function commitBulk(reportError){
 stopCamera();
 try{
   const r=stageBulkTransaction();
   if(bulk.type==='Stock out')confirmStandaloneIssue(data,r.entries,bulk.reference);
   if(bulk.type==='Stock in'&&!warehouseDraft.po)confirmStandalone(data,r.entries,'');
   const mode=warehouseDraft.hold?'Hold returns for inspection':bulk.type;
   const source=warehouseDraft.po?' · '+warehouseDraft.po:bulk.type==='Stock in'?' · standalone receipt':'';
   const places=[...new Set(r.entries.map(m=>whName(m.warehouseId)))].join(', ');
   if(!confirm(mode+source+' · '+companyName()+' · '+places+'\n'+fmt(r.lineCount)+' lines · '+fmt(r.total)+' units. Confirm?'))return;
   storeWorkspace(r.staged);data=r.staged;
   bulk.rows=[];bulk.reference='';bulk.party='';bulk.note='';bulk.selected.clear();
   warehouseDraft.po='';clearWarehouseReads();render();
   whFeedback(mode+' · '+fmt(r.total)+' units · '+r.batchId);
   toast('Recorded '+r.lineCount+' lines · '+r.batchId);whFocusInput();
   return true;
 }catch(e){whFeedback(e.message,null,null,true);if(reportError)reportError(e.message);else toast(e.message)}
}
function bulkCreateProducts(){
 modal('Bulk create products','<p>Copy rows from Excel or paste tab-separated values in this order. The first row may contain the headers.</p><p class="note"><strong>SKU · Product name · ASIN · Brand · Opening stock · Barcode · Category (optional) · Color (optional) · Product Tag Code (optional) · Stock Alert Qty (optional) · Main Image URL (optional) · Group (optional) · Box Number (optional)</strong></p><textarea name="rows" class="bulk-paste" rows="10" placeholder="SKU-001&#9;Product name&#9;B00EXAMPLE&#9;'+esc(accountBrand('KeyCare'))+'&#9;20&#9;0012345"></textarea><p class="note">SKU and product name are required. Empty brand becomes '+esc(accountBrand('Unassigned'))+', empty opening stock becomes zero, and empty barcode is generated automatically. Existing SKUs will not be overwritten.</p><button type="button" class="secondary" data-bulk="master-template">Download template</button>',fd=>{
   let raw=String(fd.get('rows')||'').trim();if(!raw)throw Error('Paste your product rows first.');let rows=parseCSV(raw),seen=new Set(data.products.map(p=>p.sku)),used=new Set(barcodeEntries().map(x=>x.code)),products=[];
   if(norm(rows[0][0])==='sku'&&['productname','name'].includes(norm(rows[0][1]||'')))rows.shift();
   for(let i=0;i<rows.length;i++){let [sku='',name='',asin='',brand='',stock='',barcode='',category='',color='',productTag='',alertRaw='',photo='',group='',boxNumber='']=rows[i].map(x=>x.trim());if(!sku||!name)throw Error('Row '+(i+1)+': SKU and product name are required.');if(seen.has(sku))throw Error('Duplicate SKU: '+sku);let n=stock===''?0:Number(stock);if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid opening stock for '+sku);if(barcode&&used.has(barcode))throw Error('Duplicate barcode: '+barcode);barcode=barcode||newWarehouseCode('PR',used);used.add(barcode);seen.add(sku);products.push({sku,name,boxNumber,asin,image:mainPhotoURL(photo,sku),category,color,productTag,stockAlert:parseStockAlert(alertRaw),brand:brand||accountBrand('Unassigned'),channel:'Other',stock:n,barcode,monthlySales:null,orders:0,units:0,bb:0,lead:7,safety:5,views:null,oosViews:null,lots:[]});assignListing(products.at(-1),group)}
   if(!products.length)throw Error('No product rows found.');let staged=structuredClone(data);staged.products.push(...products);for(let p of products)staged.moves.push({lot:p.boxNumber,date:new Date().toISOString(),sku:p.sku,type:'Opening stock',delta:p.stock,after:p.stock,note:'Bulk product creation'});checkWorkspace(staged);markUpload(staged,'Create',rows);storeWorkspace(staged);data=staged;for(let p of products)queueLine(p,'',0);go('scan');toast(products.length+' products created and added to batch.');
 },'Create all products')
}
document.addEventListener('click',e=>{let b=e.target.closest('[data-bulk]');if(!b)return;let a=b.dataset.bulk;
 if(a==='master')return bulkCreateProducts();
 if(a==='master-template')return download('stockpilot-bulk-products.csv',csv(['SKU','Product name','ASIN','Brand','Opening stock','Barcode','Category','Color','Product Tag Code','Stock Alert Qty','Main Image URL','Group','Box Number'],[]));
 if(a==='type'){if(changeScanType(b.dataset.type)){stopCamera();render();whFocusInput()}return}
 if(['remove-row','add-one','add-all','add-selected','apply-qty'].includes(a))clearWarehouseReads();
 if(a==='add-all')addCatalogProducts(data.products);
 if(a==='add-selected')addCatalogProducts(data.products.filter(p=>bulk.selected.has(p.sku)));
 if(a==='add-one'){let p=bulkProduct(b.dataset.sku);if(p){queueLine(p,whToken(warehouseDraft.where),1);updateBulk();toast(p.sku+' added to batch.')} }
 if(a==='select-visible'){catalogMatches().forEach(p=>bulk.selected.add(p.sku));renderCatalog()}
 if(a==='clear-selection'){bulk.selected.clear();renderCatalog()}
 if(a==='remove-row'){bulk.rows=bulk.rows.filter(r=>r.id!==Number(b.dataset.row));updateBulk()}
 if(a==='clear-batch'&&(!bulk.rows.length||confirm('Clear all pending items?'))){bulk.rows=[];clearWarehouseReads();updateBulk()}
 if(a==='apply-qty'){let n=Number($('#bulkAllQty').value);if(!Number.isSafeInteger(n)||n<0){toast('Enter a non-negative whole quantity.');return}bulk.rows.forEach(r=>r.qty=n);updateBulk()}
 if(a==='commit')commitBulk()
});
document.addEventListener('input',e=>{let t=e.target;if(t.id==='catalogSearch'){bulk.catalogQuery=t.value;renderCatalog()}if(t.id==='bulkRef')bulk.reference=t.value;if(t.id==='bulkParty')bulk.party=t.value;if(t.id==='bulkNote')bulk.note=t.value;if(t.dataset?.bulkQty){clearWarehouseReads();let r=bulk.rows.find(x=>x.id===Number(t.dataset.bulkQty));if(r){r.qty=t.value;updateBulkSummary()}}});
document.addEventListener('change',e=>{let t=e.target;if(t.dataset?.pick){if(t.checked)bulk.selected.add(t.dataset.pick);else bulk.selected.delete(t.dataset.pick);renderCatalog()}if(t.dataset?.bulkLocation){clearWarehouseReads();let r=bulk.rows.find(x=>x.id===Number(t.dataset.bulkLocation));if(r){r.lot=t.value;delete r.missingLocation;r.code='';let p=bulkProduct(r.sku),l=p.lots.find(l=>l.id===r.lot);r.code=l?.barcode||p.barcode;updateBulk()}}});

// A standalone receipt can create an empty SKU. A zero on an existing
// product never sets a balance or edits its catalogue fields.
function planReceipt(text,warehouse,reference){
  if(!data.warehouses.some(w=>w.id===warehouse))throw Error('Select a warehouse.');
  const rows=parseCSV(text), head=(rows[0]||[]).map(norm);
  let columns=rows.every(r=>r.length===2)?[0,-1,1]:[0,1,2,3,4,5,6,7,8,9,10,11,12];
  if(head.includes('sku')&&head.some(x=>['qty','quantity','stock','openingstock','receivedqty','qtyreceived'].includes(x))){
    rows.shift();
    columns=[['sku'],['productname','name','product'],['qty','quantity','stock','openingstock','receivedqty','qtyreceived'],['brand'],['color','colour'],['barcode'],['category'],['asin'],aliases.productTag,aliases.stockAlert,aliases.image,aliases.group,aliases.boxNumber].map(keys=>head.findIndex(x=>keys.includes(x)));
  }
  if(!rows.length)throw Error('Paste product rows or select a CSV file.');
  const known=new Map(data.products.map(p=>[p.sku,p])), seen=new Set(), used=new Set(barcodeEntries().map(x=>x.code));
  const ref=reference.trim();
  assertDeliveryReference(data,ref);
  const items=rows.map((row,i)=>{
    const [sku,name,amount,brand,color,code,category,asin,productTag,alertRaw,photo,group,boxInput]=columns.map(j=>(row[j]||'').trim());
    if(!sku||seen.has(sku))throw Error('Row '+(i+1)+': missing or repeated SKU '+sku);
    seen.add(sku);
    const p=known.get(sku),qty=Number(amount),before=p?.stock??0;
    if(!p&&!name)throw Error('Enter a product name for '+sku);
    if(!/^\d+$/.test(amount)||!Number.isSafeInteger(before+qty))throw Error('Enter zero or a positive whole quantity for '+sku);
    if(p&&code&&code!==p.barcode)throw Error('Barcode mismatch for '+sku);
    if(p&&qty===0)return {sku,name:p.name,qty,before,product:null,skipped:true,stockAlert:p.stockAlert,productTag:p.productTag};
    const imageInput=mainPhotoURL(photo,sku);
    const alertInput=alertRaw||'',stockAlert=alertInput?parseStockAlert(alertInput):p?.stockAlert??null;
    let product=null;
    if(!p){
      if(code&&used.has(code))throw Error('Duplicate barcode for '+sku);
      const barcode=code||newWarehouseCode('PR',used);used.add(barcode);
      product={sku,name,image:imageInput,brand:brand||accountBrand('Unassigned'),color,category,asin,productTag,stockAlert,barcode,channel:'Other',stock:0,warehouseStock:{main:0},monthlySales:null,orders:0,units:0,bb:0,lead:7,safety:5,views:null,oosViews:null,lots:[]};
    }
    return {sku,name:p?.name||name,qty,before,product,boxInput,groupInput:listingLabel(group),imageInput,stockAlert,alertInput,productTag:productTag||p?.productTag||'',tagInput:productTag||''};
  });
  return {items,warehouse,ref,account:selectedAccount};
}
function checkReceiptQuantities(items,order){
  for(const {sku,qty} of items){
    if(!Number.isSafeInteger(qty)||qty<0)throw Error('Enter zero or a positive whole quantity for '+sku);
    if(order&&qty===0)throw Error('Enter a positive whole quantity for '+sku+' on an order.');
  }
}
function postReceipt(plan,supplier=null){
  const {items,warehouse,ref,account,poId=''}=plan;
  if(account!==selectedAccount)throw Error('Company changed. Review again.');
  checkReceiptQuantities(items,poId);
  receiptCheck(data,items,warehouse,poId,ref,supplier);
  const received=items.filter(i=>i.qty>0);
  if(!received.length&&!items.some(i=>i.product))return null;
  if(!poId&&received.length)confirmStandalone(data,received,warehouse);
  const batchId=received.length?'IN-'+crypto.randomUUID().slice(0,8).toUpperCase():null;
  businessTransaction(d=>{
    const known=new Map(d.products.map(p=>[p.sku,p]));
    // Adding or removing zero rows must not bypass duplicate receipt checks.
    if(received.length)markUpload(d,'Receipt '+warehouse+' '+poId+' '+ref,received.map(i=>[i.sku,i.qty]).sort());
    else markUpload(d,'Create',items.filter(i=>i.product).map(i=>[i.sku,0]).sort());
    const movements=[];
    const priorStock=new Set(d.moves.filter(m=>m.delta||movementSource(m)==='Opening Stock').map(m=>m.sku));
    for(const line of items){
      if(line.qty===0&&!line.product)continue;
      if(line.product||line.boxInput||line.groupInput||line.alertInput||line.tagInput)whRequire('products');
      if(line.imageInput)whRequire('images');
      let p=known.get(line.sku);
      if(line.product){if(p)throw Error('Product already exists. Review again.');p=structuredClone(line.product);d.products.push(p)}
      if(!p||p.stock!==line.before)throw Error('Stock changed. Review again.');
      if(line.boxInput)p.boxNumber=line.boxInput;
      assignListing(p,line.groupInput);
      if(line.imageInput)p.image=line.imageInput;
      if(line.alertInput)p.stockAlert=line.stockAlert;
      if(line.tagInput)p.productTag=line.tagInput;
      if(line.qty===0)continue;
      moveStock(p,whToken(warehouse),'Stock in',line.qty,(supplier?supplier.name+' · ':'')+(line.product?'New product':'Bulk receipt')+(ref?' · '+ref:''));
      const move=d.moves.at(-1);
      if(!line.before&&!priorStock.has(p.sku))move.type='Opening stock';
      if(p.boxNumber)move.lot=[move.lot,p.boxNumber].filter(Boolean).join(' / ');
      Object.assign(move,{batchId,receiptRef:ref,before:line.before,contactId:supplier?.id||null});
      movements.push(move);
    }
    if(movements.length)recordReceipt(d,poId,ref,movements);
  });
  return batchId;
}
function receiveProducts(mode=''){
  stopCamera();
  const contacts=mode?data.contacts:[];
  if(mode&&!contacts.length){toast('Add a customer or supplier first.');return}
  const options=contacts.flatMap(c=>['Supplier','Customer'].filter(role=>(c.type===role||c.type==='Both')&&whAllowed(role==='Customer'?'sales':'stock')).map(role=>({c,role})));
  const selection=()=>options[$('#itemPartner')?.value];
  const selling=()=>selection()?.role==='Customer';
  function prepare(raw,dest,ref){
    if(mode&&!selection())throw Error('Choose a customer or supplier.');
    const plan=planReceipt(raw,dest,selling()?'':ref);
    checkReceiptQuantities(plan.items,selling()||$('#receiptPO')?.value);
    if(!selling()){
      plan.poId=$('#receiptPO')?.value||'';
      receiptCheck(data,plan.items,dest,plan.poId,plan.ref,selection()?.c);
      if(!whAllowed('products')&&plan.items.some(i=>i.product||i.boxInput||i.groupInput||i.alertInput||i.tagInput))throw Error('Use only existing SKUs and quantities. Product editing is restricted.');
      if(!whAllowed('images')&&plan.items.some(i=>i.imageInput))throw Error('Image editing is restricted.');
    }
    if(selling()&&plan.items.some(i=>data.products.some(p=>p.sku===i.sku&&p.active===false)))throw Error('Activate inactive products before creating a sales order.');
    if(selling()&&plan.items.some(i=>i.product))throw Error('Use existing SKUs for a sales order.');
    return plan;
  }
  modal(mode?'Scan or bulk add items':'Bulk add / receive stock',`
    ${mode?'<label class="field">Supplier / customer<select id="itemPartner" required>'+(options.length>1?'<option value="">Choose contact and action</option>':'')+options.map(({c,role},i)=>'<option value="'+i+'">'+esc(c.name)+' · '+(role==='Customer'?'Sales order':'Receive stock')+' · '+esc(c.phone||c.email||'')+'</option>').join('')+'</select></label>':''}
    <div id="receiptSource">${poSelect('receiptPO')}</div>
    <div class="item-scanner">
      ${whCameraButton('id="itemCamera"')}
      <div class="actions wh-item-manual"><input id="itemCode" aria-label="Scan barcode or SKU" placeholder="Barcode or SKU" autocomplete="off" autocapitalize="off" spellcheck="false"><button type="button" class="secondary" id="itemAdd">Add scan</button></div>
      <div id="itemArea" hidden><video id="itemVideo" muted autoplay playsinline></video><button type="button" class="secondary" id="itemStop">Stop camera</button></div>
      <div id="itemResult" role="status"></div>
    </div>
    <p>Positive quantities add stock. On a standalone receipt, Qty 0 creates a new SKU with zero stock or skips an existing SKU.</p>
    <details class="wh-details"><summary>Spreadsheet fields and opening stock</summary><p>Paste Excel rows or upload CSV. First stock uploads appear under Opening Stock. Later receipts add stock. Box Number is a reference. Use Boxes & lots to allocate units. Use the same Group number for related SKUs (1 or Group 1). Blank keeps the existing listing. New products need a name. Product Tag Code is optional. A new code replaces the existing tag on receipt. Leave blank to keep it. Customer orders use existing SKUs and deduct stock when shipped. Use a direct, public HTTPS link for Main Image URL. Leave blank to keep the current image. Stock Alert Qty is optional. Blank keeps the current limit. Auto resets it. For existing items, you can paste just SKU and Qty.</p></details>
    <div class="fields"><label class="field">Warehouse<select name="dest">${warehouseOptions()}</select></label>
    <label class="field">Reference (optional)<input name="receipt" placeholder="Supplier / invoice number"></label></div>
    <p><button type="button" class="secondary" id="receiptTemplate">Download CSV template</button></p>
    <label class="field">Upload Excel, CSV or TSV<input id="receiptFile" type="file" accept=".xlsx,.csv,.tsv,.txt"></label>
    <label class="field">SKU · Product name · Qty · Brand · Color · Barcode · Category · ASIN · Product Tag Code · Stock Alert Qty · Main Image URL · Group · Box Number
    <textarea class="bulk-paste" name="receiptRows" rows="5" placeholder="SKU-01,Black cover,15&#10;SKU-02,,20"></textarea></label>
    <div id="receiptReview" aria-live="polite"></div>`,fd=>{
      try{
        const plan=prepare(fd.get('receiptRows'),form.elements.dest.value,fd.get('receipt'));
        if(!reviewed||JSON.stringify(plan.items.map(i=>[i.sku,i.before,!!i.product,i.qty,i.productTag,i.stockAlert,i.imageInput,i.groupInput,i.boxInput]))!==reviewed)throw Error('Review the updated quantities first.');
        if(selling()){
          const buyer=selection().c;
          $('#dlg').addEventListener('close',()=>fillSale(plan,buyer,fd.get('receipt')),{once:true});
          return;
        }
        const id=postReceipt(plan,selection()?.c);
        if(id){go('movements');toast('Stock received · '+id)}
        else{go('inventory');toast('New products created with zero stock.')}
      }catch(e){reviewed=null;save.disabled=true;review.innerHTML='<p class="red">'+esc(e.message)+'</p>';throw e}
    },'Confirm receipt');
  const form=$('#form'),review=$('#receiptReview'),save=$('#save'),file=$('#receiptFile');
  let reviewed=null;
  function preview(){
    save.disabled=true;reviewed=null;
    save.textContent=selling()?'Review sales order':'Confirm receipt';
    try{
      const {items,warehouse,poId}=prepare(form.elements.receiptRows.value,form.elements.dest.value,form.elements.receipt.value);
      const skipped=items.filter(i=>i.skipped).length;
      if(skipped===items.length){
        review.textContent='All SKUs already exist and have Qty 0 in this sheet. No changes to confirm.';
        return;
      }
      if(items.every(i=>i.qty===0))save.textContent='Create products';
      reviewed=JSON.stringify(items.map(i=>[i.sku,i.before,!!i.product,i.qty,i.productTag,i.stockAlert,i.imageInput,i.groupInput,i.boxInput]));
      review.innerHTML=selling()?'<h3>Sales order · '+items.length+' SKUs</h3><p>Review prices next. Stock changes on shipment.</p><div class="tablewrap"><table><tr><th>Product</th><th>Qty</th></tr>'+items.map(i=>'<tr><td>'+esc(i.sku+' · '+i.name)+'</td><td>'+i.qty+'</td></tr>').join('')+'</table></div>':'<h3>'+items.filter(i=>i.product).length+' new · '+items.filter(i=>!i.product&&!i.skipped).length+' existing'+(skipped?' · '+skipped+' skipped':'')+' · +'+fmt(items.reduce((n,i)=>n+i.qty,0))+' units</h3><p class="note">'+(poId?'Linked to '+esc(poId):'Standalone receipt')+' · '+esc(whName(warehouse))+' · Totals across all warehouses</p><div class="tablewrap" style="max-height:240px"><table><thead><tr><th>Image</th><th>SKU / Product</th><th>Product Tag Code</th><th>Group</th><th>Box Number</th><th>Stock Alert Qty</th><th>Before</th><th>In</th><th>After</th></tr></thead><tbody>'+items.map(i=>'<tr><td>'+(i.imageInput?'<img referrerpolicy="no-referrer" class="product-photo" loading="lazy" src="'+esc(i.imageInput)+'" alt="Main image">':'—')+'</td><td>'+esc(i.sku)+(i.skipped?' · Skipped':i.product?(i.qty?' · New':' · New, zero stock'):'')+'<small>'+esc(i.name)+'</small></td><td>'+esc(i.productTag||'—')+'</td><td>' +esc(i.groupInput||'—')+'</td><td>'+esc(i.boxInput||'—')+'</td><td>'+(i.stockAlert??'Auto')+'</td><td>'+i.before+'</td><td>'+(i.qty?'<span class="green">+'+i.qty+'</span>':'0')+'</td><td><strong>'+(i.before+i.qty)+'</strong></td></tr>').join('')+'</tbody></table></div>';
      save.disabled=false;
    }catch(e){review.innerHTML='<p class="red">'+esc(e.message)+'</p>'}
  }
  save.disabled=true;
  attachItemScanner(form,preview,selling,mode);
  function bindReceiptSource(){
    const source=$('#receiptSource');
    source.innerHTML=selling()?'':poSelect('receiptPO','',selection()?.c?.id);
    const po=$('#receiptPO'),dest=form.elements.dest;
    dest.disabled=false;
    if(po)po.onchange=()=>{
      const order=data.orders.find(o=>o.id===po.value);
      if(order)dest.value=order.warehouseId;
      dest.disabled=!!order;
      preview();
    };
  }
  bindReceiptSource();
  if(mode)$('#itemPartner').onchange=()=>{save.textContent=selling()?'Review sales order':'Confirm receipt';bindReceiptSource();preview()};
  if(selling())save.textContent='Review sales order';
  $('#dlg').addEventListener('close',()=>{stopCamera();save.disabled=false},{once:true});
  for(const n of ['receiptRows','dest','receipt'])form.elements[n].oninput=preview;
  file.onchange=async()=>{const f=file.files[0];if(!f)return;if(form.elements.receiptRows.value.trim()&&!confirm('Replace current rows with the selected file?')){file.value='';return}save.disabled=true;try{const text=await uploadRows(f);if(file.isConnected&&file.files[0]===f){form.elements.receiptRows.value=text;preview()}}catch(err){review.textContent=err.message}};
  $('#receiptTemplate').onclick=downloadReceiptTemplate;
}
document.addEventListener('click',e=>{if(e.target.closest('[data-receive]'))receiveProducts()});

function fillSale(plan,buyer,reference){
  orderModal('sales');
  const f=$('#form').elements;
  f.contact.value=buyer.id;
  f.warehouse.value=plan.warehouse;
  f.reference.value=reference;
  plan.items.forEach(({sku,qty},index)=>{
    if(index)$('#orderLines').insertAdjacentHTML('beforeend',orderLineMarkup('sales'));
    const id=index+1;
    f['item_'+id].value=sku;
    f['qty_'+id].value=qty;
    f['price_'+id].value=data.products.find(p=>p.sku===sku).salePrice||0;
  });
}

function addScanRow(raw,code,sale=false,newName=''){
  const hit=barcodeEntries().find(x=>x.code===code);
  const p=hit?.p||data.products.find(x=>x.sku===code);
  const items=raw.trim()?planReceipt(raw,MAIN,'').items:[];
  const prior=items.find(i=>i.sku===(p?.sku||code)||i.product?.barcode===code);
  if(prior)prior.qty++;
  else if(p)items.push({sku:p.sku,name:p.name,qty:1});
  else if(sale)throw Error('Unknown barcode. Select an existing product for sales.');
  else if(!newName)return null;
  else items.push({sku:code,name:newName,qty:1,product:{barcode:code}});
  return csv(['SKU','Product name','Qty','Brand','Color','Barcode','Category','ASIN','Product Tag Code','Stock Alert Qty','Main Image URL','Group','Box Number'],
    items.map(({sku,name,qty,product:q,tagInput,alertInput,imageInput,groupInput,boxInput})=>[sku,name,qty,q?.brand,q?.color,q?.barcode,q?.category,q?.asin,tagInput,alertInput,imageInput,groupInput,boxInput]));
}
function attachItemScanner(form,preview,selling,mode){
  const input=$('#itemCode'),rows=form.elements.receiptRows,result=$('#itemResult');
  const report=text=>{result.textContent=text};
  function add(code,name=''){
    code=code.trim();
    if(!code)return report('Scan a barcode or enter a SKU.');
    if(mode&&!$('#itemPartner').value)return report('Select a supplier or customer first.');
    try{
      const next=addScanRow(rows.value,code,selling(),name);
      if(next===null){
        stopCamera();
        if(!whAllowed('products'))throw Error('Unknown SKU. Ask a product editor to add it first.');
        input.value=code;
        result.innerHTML='<label class="field">New product · scanned code will be its SKU and barcode<input id="newScanName" placeholder="Product name"></label><button type="button" class="secondary">Add new item</button>';
        const field=$('#newScanName');
        const confirmNew=()=>{if(field.value.trim())add(code,field.value.trim());else field.focus()};
        result.querySelector('button').onclick=confirmNew;
        field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();confirmNew()}};
        whFocusInput(field);return;
      }
      rows.value=next;preview();report('Added 1 unit · '+code);input.value='';whFocusInput(input);
    }catch(e){report(e.message);whFocusInput(input,true)}
  }
  input.oninput=()=>report('');
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();add(input.value)}};
  $('#itemAdd').onclick=()=>add(input.value);
  $('#itemCamera').onclick=()=>startCamera(add,report);
  $('#itemStop').onclick=stopCamera;
  if(mode==='scan')whFocusInput(input);
  if(mode==='bulk')whFocusInput(rows);
}
document.addEventListener('click',e=>{
  const button=e.target.closest('[data-items]');
  if(button)receiveProducts(button.dataset.items);
});

function downloadReceiptTemplate(){
  download('stock-receipt.csv',csv(['SKU','Product name','Qty','Brand','Color','Barcode','Category','ASIN','Product Tag Code','Stock Alert Qty','Main Image URL','Group','Box Number'],[]));
}
function openBulkHub(){
  const count=pickedProducts().length;
  $('#hubCount').textContent=fmt(data.products.length)+' products · '+fmt(count)+' selected. Full workspace includes expenses, contacts, orders and stock history.';
  $('#bulkHub [data-hub="selected"]').disabled=!count;
  $('#bulkHub').showModal();
}
function bulkHubAction(action){
  if(action==='image-template')return downloadWorkbook(accountFile('stockpilot-main-images.xlsx'),{'Product images':photoTemplate(data.products)});
  if(action==='group-template')return downloadWorkbook(accountFile('group-template.xlsx'),{Groups:[['SKU','Group','Box Number'],...data.products.map(p=>[p.sku,'',p.boxNumber||''])]});
  if(action==='variant-template')return downloadWorkbook(accountFile('variation-template.xlsx'),{Variations:[variationHeaders]});
  if(action==='receipt-template')return downloadReceiptTemplate();
  if(action==='products'||action==='selected'){
    const rows=action==='products'?data.products:pickedProducts();
    if(!rows.length&&action==='selected')return;
    return downloadWorkbook(accountFile(action+'-products.xlsx'),{Inventory:selectedSheet(rows)});
  }
  $('#bulkHub').close();
  if(action==='receive')receiveProducts();
  if(action==='images')chooseImageSheet();
  if(action==='new')bulkCreateProducts();
  if(action==='import'||action==='variants'){variationUpload=action==='variants';$('#file').click()}
  if(action==='scan')$('#scanBtn').click();
}
document.addEventListener('click',e=>{
  if(e.target.closest('#bulkHubBtn'))return openBulkHub();
  const button=e.target.closest('#bulkHub [data-hub]');
  if(button)bulkHubAction(button.dataset.hub);
});

let variationUpload=false;
const variationHeaders=['Parent product','Brand','SKU','Color','Model','Size','Stock','Cost price','Selling price','Barcode','ASIN','Category','Item name','Product Tag Code','Stock Alert Qty','Main Image URL','Group','Box Number'];
function prepareVariationSheet(headers,source){
  const idx=(...keys)=>headers.findIndex(k=>keys.includes(k));
  const parent=idx('parentproduct','parentname','variantfamily','variationgroup','parentproductname','parent','productname');
  const skuCol=idx(...aliases.sku);
  if((parent<0&&idx(...aliases.group)<0)||skuCol<0)throw Error('Use the variation template with Parent product and SKU columns.');
  const existing=new Map(data.products.map(p=>[p.sku,p])),meta=new Map(),rows=[];
  const used=new Set([...existing.keys(),...barcodeEntries().map(b=>b.code)]);
  const read=(row,...keys)=>String(row[idx(...keys)]??'').trim();
  const keys=Object.keys(aliases);
  for(const [i,row] of source.entries()){
    const sku=(row[skuCol]||'').trim(),base=(row[parent]||'').trim(),p=existing.get(sku);
    const fail=msg=>{throw Error('Row '+(i+2)+': '+msg)};
    const group=listingLabel(read(row,...aliases.group));
    if(!sku||(!base&&!group))fail('Parent product and SKU are required.');
    if(meta.has(sku))fail('Duplicate SKU '+sku);
    const brand=read(row,'brand')||p?.brand||accountBrand('Unassigned');
    const color=read(row,...aliases.color),model=read(row,'model','sizemodel','variantmodel'),size=read(row,'size');
    if(!group&&!color&&!model&&!size)fail('Enter Color, Model or Size for '+sku);
    const variantModel=[model,size].filter(Boolean).join(' / ');
    const variantFamily=group||brand+' · '+base;
    const custom=read(row,'itemname','variantname','title');
    const barcode=read(row,...aliases.barcode)||p?.barcode||newWarehouseCode('PR',used);
    used.add(barcode);
    const values={brand,sku,barcode,color,name:custom||(group&&p?.name)||[base||sku,variantModel,color].filter(Boolean).join(' · '),stock:read(row,...aliases.stock,'qty','openingstock')};
    meta.set(sku,{variantFamily,variantModel:variantModel||(group&&p?.variantModel)||"",color:color||(group&&p?.color)||"",variantAttribute:model?'Model':size?'Size':'Color'});
    rows.push(keys.map(k=>values[k]??read(row,...aliases[k])));
  }
  return {headers:keys.map(norm),rows,meta};
}
function validateImportedFamilies(products,meta){
  const combos=new Map(),codes=new Map(),skus=new Set(products.map(p=>p.sku));
  for(const item of barcodeEntries(products)){
    if(meta.has(item.p.sku)&&item.code!==item.p.sku&&skus.has(item.code))throw Error('Barcode matches another SKU: '+item.code);
    codes.set(item.code,item.p.sku);
  }
  for(const p of products){
    if(meta.has(p.sku)&&codes.has(p.sku)&&codes.get(p.sku)!==p.sku)throw Error('SKU matches another barcode: '+p.sku);
    if(!p.variantFamily||p.listingByGroup)continue;
    const key=JSON.stringify([p.variantFamily,p.variantModel||'',p.color||'']).toLowerCase();
    const other=combos.get(key);
    if(other&&(meta.has(p.sku)||meta.has(other)))throw Error('Same variation on '+p.sku+' and '+other+'. Check color, model and size.');
    combos.set(key,p.sku);
  }
}

function physicalRows(warehouse){
 return data.products.flatMap(p=>[whToken(warehouse),...p.lots.filter(l=>(l.warehouseId||MAIN)===warehouse).map(l=>l.id)].map(token=>{
   const {qty,l}=stockLocation(p,token);
   return {sku:p.sku,name:p.name,boxNumber:l?l.box:p.boxNumber,tag:p.productTag,code:l?.barcode||p.barcode,token,warehouse,before:qty,place:l?[l.number,l.box].filter(Boolean).join(' / '):'Loose stock'};
 }));
}
function physicalPlan(rows,values,mode){
 if(!['count','add'].includes(mode))throw Error('Choose a valid entry type.');
 const plan=[];
 for(const [i,row] of rows.entries()){
   const raw=String(values[i]??'').trim();if(!raw)continue;
   const n=Number(raw),after=mode==='add'?row.before+n:n;
   if(!/^\d+$/.test(raw)||!Number.isSafeInteger(after)||(mode==='add'&&!n))throw Error('Check quantity for '+row.sku);
   plan.push({...row,after,delta:after-row.before});
 }
 if(!plan.length)throw Error('Enter at least one quantity.');
 return plan;
}
function postPhysical(plan,mode,note){
 const batchId='PHY-'+crypto.randomUUID().slice(0,8);
 businessTransaction(d=>{
   markUpload(d,'Physical '+mode,plan.map(r=>[r.sku,r.token,mode==='add'?r.delta:r.after]).sort());
   const products=new Map(d.products.map(p=>[p.sku,p]));
   for(const row of plan){
     const p=products.get(row.sku),location=p&&stockLocation(p,row.token);
     if(!p||location.id!==row.warehouse||location.qty!==row.before||(!location.l&&row.token!==whToken(row.warehouse)))throw Error('Stock changed. Reopen Physical Stock and review '+row.sku);
     moveStock(p,row.token,'Set quantity',row.after,note);
     Object.assign(d.moves.at(-1),{batchId,before:row.before,type:mode==='add'?'Stock in':'Physical count',note:'Physical stock: '+row.before+' → '+row.after+(note?' · '+note:'')});
   }
 });
}
function physicalTemplate(rows){
 return [['SKU','Product','Location','System Qty','Physical Qty','Company ID','Warehouse ID','Location ID','Box Number'],
 ...rows.map(r=>[r.sku,r.name,r.place,r.before,'',selectedAccount,r.warehouse,r.token,r.boxNumber||""])];
}
function readPhysicalCounts(text,rows){
 const [header,...lines]=parseCSV(text),keys=(header||[]).map(norm);
 const col=(...labels)=>keys.findIndex(k=>labels.includes(k));
 const skuCol=col('sku'),qtyCol=col('physicalqty','physicalstock','physicalcount','count','actualcount','actualqty');
 if(skuCol<0||qtyCol<0)throw Error('Include SKU and Physical Qty headers.');
 const matches=new Map(),out=rows.map(()=>'');
 rows.forEach((r,i)=>{if(!matches.has(r.sku))matches.set(r.sku,[]);matches.get(r.sku).push(i)});
 for(const [index,line] of lines.entries()){
   const get=i=>String(line[i]??'').trim(),qty=get(qtyCol);
   if(!qty)continue;
   const sku=get(skuCol),token=get(col('locationid')),place=get(col('location')),before=get(col('systemqty'));
   const fail=message=>{throw Error('Row '+(index+2)+' · '+sku+': '+message)};
   const box=get(col('boxnumber','boxno'));
   const ids=(matches.get(sku)||[]).filter(i=>(!box||rows[i].boxNumber===box)&&(!token||rows[i].token===token)&&(!place||rows[i].place===place));
   if(ids.length!==1)fail('Unknown SKU or ambiguous location. Use the warehouse template.');
   const i=ids[0],r=rows[i];
   if((col('companyid')>=0&&get(col('companyid'))!==selectedAccount)||(col('warehouseid')>=0&&get(col('warehouseid'))!==r.warehouse))fail('Wrong company or warehouse.');
   if(before!==''&&Number(before)!==r.before)fail('Stock changed. Download a fresh template.');
   if(out[i]!=='')fail('Duplicate SKU and location.');
   if(!/^\d+$/.test(qty)||!Number.isSafeInteger(Number(qty)))fail('Enter a whole number of units, 0 or more.');
   out[i]=qty;
 }
 physicalPlan(rows,out,'count');
 return out;
}
function openPhysical(){
 if(!data.products.length)return toast('Add a product first.');
 let rows=[],lastWarehouse=MAIN,lastMode='count';
 const entryMode=()=>lastMode==='bulk'?'count':lastMode;
 modal('Physical Stock · '+companyName(),`
 <div id="physicalSheet">
 <div class="fields"><label class="field">Warehouse<select id="phyWarehouse">${warehouseOptions()}</select></label>
 <label class="field">Entry type<select id="phyMode"><option value="count">Actual count</option><option value="bulk">Bulk Physical Update</option><option value="add">Add received units</option></select></label></div>
 <div id="phyBatch" hidden>
 <div class="actions"><button class="secondary" id="phyTemplate" type="button">Download Excel template</button>
 <label class="field">Upload Excel or CSV<input type="file" id="phyFile" accept=".xlsx,.csv,.tsv,.txt"></label></div>
 <p class="note">Fill Physical Qty for the selected warehouse. Keep location IDs unchanged. Imported counts replace the quantities on Save.</p>
 <details><summary>Paste rows from Excel</summary><textarea class="bulk-paste" id="phyPaste" rows="3" placeholder="SKU&#9;Physical Qty&#10;SKU-01&#9;25"></textarea><button class="secondary" type="button" id="phyApply">Preview counts</button></details>
 <div id="phyStatus" role="status"></div></div>
 <p class="note" id="phyHelp"></p>
 <label class="field">Find products<input id="phySearch" type="search" placeholder="SKU, product, tag or barcode"></label>
 <div class="tablewrap"><table><thead><tr><th>Product / SKU</th><th>Location</th><th>System</th><th id="phyLabel">Count</th><th>Change</th><th>After</th></tr></thead><tbody></tbody></table></div>
 <p id="phyTotal" role="status"></p>
 <label class="field">Note (optional)<input id="phyNote" placeholder="Stock check or delivery reference"></label></div>`,()=>{
   if(lastMode==='bulk'&&$('#phyPaste').value.trim())throw Error('Preview the pasted rows first.');
   const plan=physicalPlan(rows,values(),entryMode());
   const up=plan.reduce((s,r)=>s+Math.max(0,r.delta),0),down=plan.reduce((s,r)=>s+Math.max(0,-r.delta),0);
   if(!confirm(whName(lastWarehouse)+' · '+plan.length+' entries, including any hidden by search. Add '+up+' units and subtract '+down+' units?'))throw Error('No stock changed.');
   postPhysical(plan,entryMode(),$('#phyNote').value.trim());render();toast('Physical stock saved in Stock history.');
 },'Save stock');
 const body=$('#physicalSheet tbody'),search=$('#phySearch'),wh=$('#phyWarehouse'),mode=$('#phyMode');
 const values=()=>Array.from(body.querySelectorAll('input'),el=>el.value);
 function draw(){
   $('#phyBatch').hidden=lastMode!=='bulk';
   $('#phyPaste').value='';$('#phyStatus').textContent='';
   rows=physicalRows(lastWarehouse);search.value='';
   $('#phyLabel').textContent=lastMode==='add'?'Add':'Count';
   $('#phyHelp').textContent=(lastMode==='add'?'Enter only newly received units.':'Enter actual units at each location. Zero clears that location.')+' Count loose stock separately from boxes. Blank rows stay unchanged.';
   body.innerHTML=rows.map(r=>`<tr><td>${esc(r.name)}<small>${esc(r.sku)}</small></td><td>${esc(r.place)}</td><td>${fmt(r.before)}</td><td><input type="text" inputmode="numeric" autocomplete="off" aria-label="${esc(r.sku+' '+r.place)}"></td><td>—</td><td>—</td></tr>`).join('');
   $('#phyTotal').textContent='No entries yet';
 }
 function changeScope(){
   if(values().some(Boolean)&&!confirm('Discard unsaved entries and switch?')){wh.value=lastWarehouse;mode.value=lastMode;return}
   lastWarehouse=wh.value;lastMode=mode.value;draw();
 }
 wh.onchange=mode.onchange=changeScope;
 search.oninput=()=>{const q=search.value.toLowerCase().trim();rows.forEach((r,i)=>{body.rows[i].hidden=![r.sku,r.name,r.tag,r.code,r.place].join(' ').toLowerCase().includes(q)})};
 search.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();body.querySelector('tr:not([hidden]) input')?.focus()}};
 function previewRow(tr){
   const r=rows[tr.sectionRowIndex],raw=tr.querySelector("input").value.trim();
   try{
     const result=raw?physicalPlan([r],[raw],entryMode())[0]:null;
     tr.cells[4].textContent=result?(result.delta>0?'+':'')+result.delta:'—';
     tr.cells[5].textContent=result?fmt(result.after):'—';
   }catch{tr.cells[4].textContent='Invalid';tr.cells[5].textContent='—'}
 }
 function totals(){
   const v=values();try{
     const plan=physicalPlan(rows,v,entryMode());
     $('#phyTotal').textContent=plan.length+' entries · Net change: '+fmt(plan.reduce((n,r)=>n+r.delta,0))+' units (including filtered rows)';
   }catch(err){$('#phyTotal').textContent=err.message}
 };
 body.oninput=e=>{previewRow(e.target.closest('tr'));totals()};
 const file=$('#phyFile'),message=$('#phyStatus'),apply=$('#phyApply'),save=$('#save');
 function loadCounts(text){
   const imported=readPhysicalCounts(text,rows);
   if(values().some(Boolean)&&!confirm('Replace the current unsaved entries with this sheet?'))return;
   search.value='';search.oninput();
   imported.forEach((value,i)=>{const tr=body.rows[i];tr.querySelector('input').value=value;previewRow(tr)});
   totals();
   message.textContent=imported.filter(Boolean).length+' counts ready. Check Change and After, then Save stock.';
   $('#phyPaste').value='';
 }
 apply.onclick=()=>{try{loadCounts($('#phyPaste').value)}catch(e){message.textContent=e.message}};
 $('#phyTemplate').onclick=()=>downloadWorkbook(accountFile('physical-stock.xlsx'),{'Physical stock':physicalTemplate(rows)});
 file.onchange=async()=>{
   const f=file.files[0];if(!f)return;
   const controls=[file,apply,wh,mode,save];
   controls.forEach(el=>el.disabled=true);message.textContent='Reading file…';
   try{const raw=await uploadRows(f);if(file.isConnected&&$('#dlg').open)loadCounts(raw)}
   catch(e){message.textContent=e.message}
   finally{file.value='';if(file.isConnected)controls.forEach(el=>el.disabled=false)}
 };
 $('#dlg').addEventListener('close',()=>{save.disabled=false},{once:true});
 draw();
}
document.addEventListener('click',e=>{if(e.target.closest('#physicalCount'))openPhysical()});

function importMainImages(raw){
 const [header,...rows]=parseCSV(raw),keys=(header||[]).map(norm);
 const skuCol=keys.indexOf('sku'),urlCol=keys.findIndex(k=>aliases.image.includes(k));
 if(skuCol<0||urlCol<0)throw Error('Use the SKU and Main Image URL columns.');
 const known=new Map(data.products.map(p=>[p.sku,p])),updates=new Map();
 for(const row of rows){
   const sku=(row[skuCol]||'').trim(),url=mainPhotoURL(row[urlCol],sku);
   if(!url)continue;
   if(!known.has(sku))throw Error('Unknown SKU: '+sku);
   if(updates.has(sku))throw Error('Repeated SKU: '+sku);
   updates.set(sku,url);
 }
 for(const [sku,url] of updates)if(known.get(sku).image===url)updates.delete(sku);
 if(!updates.size)return toast('No new image links to apply.');
 if(!confirm('Update main images for '+updates.size+' SKUs in '+companyName()+'? Stock and prices will stay unchanged.'))return;
 businessTransaction(d=>{markUpload(d,'Images',[...updates]);for(const p of d.products)if(updates.has(p.sku))p.image=updates.get(p.sku)});
 go('inventory');toast(updates.size+' main images updated.');
}
function chooseImageSheet(){
 const picker=document.createElement('input');
 picker.type='file';picker.accept='.xlsx,.csv,.txt';
 picker.onchange=async()=>{
   const file=picker.files[0];if(!file)return;
   try{cloud.readingFile=true;importMainImages(await uploadRows(file))}
   catch(err){toast(err.message)}finally{cloud.readingFile=false}
 };
 picker.click();
}
