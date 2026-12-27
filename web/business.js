'use strict';
const MAIN='main',whToken=id=>'wh:'+id;
const whName=id=>data.warehouses.find(w=>w.id===id)?.name||'Unknown location';
function normalizeWorkspace(d){
 if(d.expenses!=null&&!Array.isArray(d.expenses))throw Error('Invalid expense records.');
 if(!Array.isArray(d.warehouses)||!d.warehouses.length)d.warehouses=[{id:MAIN,name:'Main Warehouse',code:'MAIN',address:''}];
 if(!d.warehouses.some(w=>w.id===MAIN))d.warehouses.unshift({id:MAIN,name:'Main Warehouse',code:'MAIN',address:''});
 for(let k of ['contacts','orders','transfers','expenses'])if(!Array.isArray(d[k]))d[k]=[];
 for(let p of d.products){if(!Array.isArray(p.lots))p.lots=[];if(!p.warehouseStock||typeof p.warehouseStock!=='object')p.warehouseStock={main:p.stock};for(let l of p.lots)if(!l.warehouseId)l.warehouseId=MAIN;
  if(!Number.isFinite(p.costPrice))p.costPrice=0;if(!Number.isFinite(p.salePrice))p.salePrice=0;if(typeof p.image!=='string')p.image='';if(typeof p.productTag!=='string')p.productTag='';if(typeof p.category!=='string')p.category='';
  if(typeof p.color!=='string')p.color='';
  let sum=Object.values(p.warehouseStock).reduce((a,n)=>a+n,0);if(sum!==p.stock){let main=(p.warehouseStock.main||0)+p.stock-sum;if(main<lotAt(p,MAIN))throw Error('Stock change exceeds available Main Warehouse stock for '+p.sku);p.warehouseStock.main=main}
 }
 return d;
}
const lotAt=(p,id)=>(p.lots||[]).filter(l=>(l.warehouseId||MAIN)===id).reduce((a,l)=>a+l.qty,0);
const warehouseStock=(p,id)=>p.warehouseStock?.[id]||0;
const freeAt=(p,id)=>warehouseStock(p,id)-lotAt(p,id);
function stockLocation(p,token){let l=p.lots.find(l=>l.id===token);let id=l?(l.warehouseId||MAIN):String(token||'').startsWith('wh:')?String(token).slice(3):MAIN;return {l,id,qty:l?l.qty:freeAt(p,id)}}
function warehouseOptions(selected=MAIN){return data.warehouses.map(w=>'<option value="'+esc(w.id)+'" '+(selected===w.id?'selected':'')+'>'+esc(w.name)+' ('+esc(w.code)+')</option>').join('')}
function allLocationOptions(p,selected='',wh=null){return data.warehouses.filter(w=>!wh||wh===w.id).map(w=>'<option value="'+esc(whToken(w.id))+'" '+((selected===whToken(w.id)||(!selected&&w.id===MAIN))?'selected':'')+'>'+esc(w.name)+' · loose '+fmt(freeAt(p,w.id))+'</option>'+p.lots.filter(l=>(l.warehouseId||MAIN)===w.id).map(l=>'<option value="'+esc(l.id)+'" '+(selected===l.id?'selected':'')+'>'+esc(w.code+' / '+l.number+' / '+(l.box||'Box'))+' · '+fmt(l.qty)+'</option>').join('')).join('')}
function checkWorkspace(d){normalizeWorkspace(d);for(const h of d.holds||[])if(!h.resolved&&!d.products.some(p=>p.sku===h.sku))throw Error('Resolve held stock before removing '+h.sku);validateExpenses(d.expenses);validateAll(d.products);let ids=new Set(d.warehouses.map(w=>w.id));for(let p of d.products){let total=0;for(let [id,n] of Object.entries(p.warehouseStock)){if(!ids.has(id)||!Number.isSafeInteger(n)||n<lotAt(p,id))throw Error('Invalid warehouse stock for '+p.sku);total+=n}if(total!==p.stock||p.lots.some(l=>!ids.has(l.warehouseId)))throw Error('Warehouse balance error for '+p.sku)}return d}
function businessTransaction(fn){let old=data,staged=structuredClone(old);try{data=staged;fn(staged);checkWorkspace(staged);storeWorkspace(staged);return staged}catch(e){data=old;throw e}}
function money(n){return '₹'+Number(n||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}
function businessHeader(title,body,actions=''){return '<section class="panel"><div class="panelhead"><div><h2>'+title+'</h2><p class="note">'+body+'</p></div><div class="actions">'+actions+'</div></div>'}
const actionBtn=(action,label,primary=false,id='')=>'<button type="button" class="'+(primary?'primary':'secondary')+'" data-business="'+action+'" '+(id?'data-id="'+esc(id)+'"':'')+'>'+label+'</button>';
const smallAction=(action,label,id)=>'<button type="button" class="mini" data-business="'+action+'" data-id="'+esc(id)+'">'+label+'</button>';
function contactPhone(phone){
 const number=String(phone||'').replace(/[().\s-]/g,'');
 return /^\+?\d{5,15}$/.test(number)
  ? '<a href="tel:'+number+'" aria-label="Call '+esc(phone)+'">'+esc(phone)+'</a>'
  : esc(phone||'—');
}
function contactPage(){
 const list=data.contacts;
 const header=businessHeader('Customers & suppliers','Create reusable contacts for purchases and sales.',
   '<button type="button" class="secondary" data-items="scan">▥ Scan items</button><button type="button" class="secondary" data-items="bulk">＋ Bulk add items</button>'+actionBtn('contact-new','+ Add contact',true));
 const search=list.length?'<div class="contact-tools"><input type="search" id="contactLookup" aria-label="Search contacts" placeholder="Name, phone, email or GSTIN"><small role="status" id="contactMatches"></small></div>':'';
 return header+search+'<div class="tablewrap"><table class="biz-table contact-list"><thead><tr><th>Name</th><th>Type</th><th>Phone</th><th>Email</th><th>GSTIN / Tax ID</th><th>Action</th></tr></thead><tbody>'+
  list.map(c=>'<tr><td><strong>'+esc(c.name)+'</strong><small>'+esc(c.address)+'</small></td><td>'+esc(c.type)+'</td>'+
   '<td data-label="Phone">'+contactPhone(c.phone)+'</td><td data-label="Email">'+esc(c.email||'—')+'</td><td data-label="GSTIN">'+esc(c.gstin||'—')+'</td>'+
   '<td>'+smallAction('contact-edit','Edit',c.id)+'</td></tr>').join('')+
  '</tbody></table>'+(!list.length?'<p class="empty">No contacts yet. Add a supplier or customer to start.</p>':'')+'</div></section>';
}
function filterContactList(term){
 const query=term.trim().toLowerCase(),number=/^[+().\s0-9-]+$/.test(query)?query.replace(/\D/g,''):'';
 let count=0;
 document.querySelectorAll('.contact-list tbody tr').forEach((row,i)=>{
  const c=data.contacts[i];
  const matches=c&&(!query||[c.name,c.type,c.phone,c.email,c.gstin,c.address].some(v=>String(v||'').toLowerCase().includes(query))||
   (number&&String(c.phone||'').replace(/\D/g,'').includes(number)));
  row.hidden=!matches;
  if(matches)count++;
 });
 $('#contactMatches').textContent=!query?'':count?fmt(count)+(count===1?' contact':' contacts'):'No matching contacts';
}
function contactModal(c){let a=c||{name:'',type:'Supplier',phone:'',email:'',gstin:'',address:''};modal(c?'Edit contact':'New contact','<div class="fields contact-fields"><label class="field wide">Company / contact name<input name="name" required value="'+esc(a.name)+'"></label><label class="field">Type<select name="type">'+['Supplier','Customer','Both'].map(t=>'<option '+(a.type===t?'selected':'')+'>'+t+'</option>').join('')+'</select></label>'+[['phone','Phone'],['email','Email'],['gstin','GSTIN / tax ID'],['address','Address']].map(([k,l])=>'<label class="field '+(k==='address'?'wide':'')+'">'+l+'<input name="'+k+'" '+(k==='phone'?'type="tel"':k==='email'?'inputmode="email" autocapitalize="none"':'')+' value="'+esc(a[k])+'"></label>').join('')+'</div>',fd=>{let q={id:c?.id||crypto.randomUUID(),name:fd.get('name').trim(),type:fd.get('type'),phone:fd.get('phone').trim(),email:fd.get('email').trim(),gstin:fd.get('gstin').trim(),address:fd.get('address').trim()};if(!q.name)throw Error('Name required');businessTransaction(d=>{if(c)Object.assign(d.contacts.find(x=>x.id===c.id),q);else d.contacts.push(q)});render();toast('Contact saved.')})}
function warehousePage(){return '<div class="warehouse-grid">'+data.warehouses.map(w=>{let units=data.products.reduce((n,p)=>n+warehouseStock(p,w.id),0),boxes=data.products.reduce((n,p)=>n+p.lots.filter(l=>l.warehouseId===w.id).length,0);return '<section class="panel warehouse-card"><div class="panelhead"><div><h2>'+esc(w.name)+'</h2><p>'+esc(w.code)+'</p></div>'+smallAction('wh-edit','Edit',w.id)+'</div><div class="metric">'+fmt(units)+' <small>units</small></div><p class="note">'+fmt(boxes)+' boxes · '+esc(w.address||'Address not set')+'</p></section>'}).join('')+'</div>'+businessHeader('Warehouse stock','Physical inventory grouped by warehouse.',actionBtn('wh-new','+ Warehouse',true)+actionBtn('transfer-new','Transfer stock'))+'<div class="tablewrap"><table><thead><tr><th>Product / SKU</th>'+data.warehouses.map(w=>'<th>'+esc(w.code)+'</th>').join('')+'<th>Total</th></tr></thead><tbody>'+data.products.map(p=>'<tr><td><strong>'+esc(p.name)+'</strong><small>'+esc(p.sku)+'</small></td>'+data.warehouses.map(w=>'<td>'+fmt(warehouseStock(p,w.id))+'<small>'+fmt(freeAt(p,w.id))+' loose</small></td>').join('')+'<td><strong>'+fmt(p.stock)+'</strong></td></tr>').join('')+'</tbody></table></div></section>'}
function warehouseModal(w){modal(w?'Edit warehouse':'New warehouse','<div class="fields"><label class="field wide">Warehouse name<input name="name" value="'+esc(w?.name||'')+'" required></label><label class="field">Warehouse code<input name="code" value="'+esc(w?.code||'')+'" required></label><label class="field wide">Address<input name="address" value="'+esc(w?.address||'')+'"></label></div>',fd=>{let name=fd.get('name').trim(),code=fd.get('code').trim().toUpperCase(),address=fd.get('address').trim();if(!name||!code)throw Error('Enter name and code');if(data.warehouses.some(x=>x.id!==w?.id&&x.code===code))throw Error('Warehouse code already exists.');businessTransaction(d=>{if(w)Object.assign(d.warehouses.find(x=>x.id===w.id),{name,code,address});else d.warehouses.push({id:crypto.randomUUID(),name,code,address})});render();toast('Warehouse saved.')})}
function transferPage(){return businessHeader('Transfer history','Move loose stock or entire labelled boxes without changing total stock.',actionBtn('transfer-new','+ Transfer stock',true))+'<div class="tablewrap"><table><thead><tr><th>Transfer ID / date</th><th>SKU</th><th>From</th><th>To</th><th>Box</th><th>Qty</th><th>Reference</th></tr></thead><tbody>'+[...data.transfers].reverse().map(t=>'<tr><td><strong>'+esc(t.id)+'</strong><small>'+esc(new Date(t.date).toLocaleString('en-IN'))+'</small></td><td>'+esc(t.sku)+'</td><td>'+esc(whName(t.from))+'</td><td>'+esc(whName(t.to))+'</td><td>'+esc(t.box||'Loose')+'</td><td>'+fmt(t.qty)+'</td><td>'+esc(t.reference||'—')+'</td></tr>').join('')+'</tbody></table>'+(!data.transfers.length?'<p class="empty">No transfers yet.</p>':'')+'</div></section>'}
function transferModal(){if(data.warehouses.length<2){toast('Create a second warehouse first.');return}if(!data.products.length){toast('Create a product first.');return}
 modal('Transfer stock','<div class="fields"><label class="field wide">Product<select name="sku" id="transferSku">'+data.products.map(p=>'<option value="'+esc(p.sku)+'">'+esc(p.sku+' — '+p.name)+'</option>').join('')+'</select></label><label class="field wide">Source location<select name="source" id="transferSource">'+allLocationOptions(data.products[0])+'</select></label><label class="field">Destination warehouse<select name="to">'+warehouseOptions(data.warehouses[1].id)+'</select></label><label class="field">Quantity<input name="qty" id="transferQty" type="number" min="1" value="1" required></label><label class="field wide">Reference<input name="ref"></label></div><p class="note">A labelled box transfers in full with its existing barcode. For partial quantities, unpack or transfer loose stock.</p>',fd=>{let sku=fd.get('sku'),token=fd.get('source'),to=fd.get('to'),qty=Number(fd.get('qty')),reference=fd.get('ref').trim();businessTransaction(d=>{let p=d.products.find(p=>p.sku===sku),src=stockLocation(p,token);if(!d.warehouses.some(w=>w.id===to)||src.id===to)throw Error('Select a different destination.');if(src.l)qty=src.l.qty;if(!Number.isSafeInteger(qty)||qty<=0||qty>src.qty)throw Error('Insufficient source stock.');p.warehouseStock[src.id]-=qty;p.warehouseStock[to]=(p.warehouseStock[to]||0)+qty;let box=src.l?src.l.number+' / '+src.l.box:'';if(src.l)src.l.warehouseId=to;let id='TR-'+crypto.randomUUID().slice(0,8).toUpperCase();d.transfers.push({id,date:new Date().toISOString(),sku,from:src.id,to,box,qty,reference});d.moves.push({date:new Date().toISOString(),sku,type:'Warehouse transfer',delta:0,after:p.stock,lot:box,barcode:src.l?.barcode||'',batchId:id,reference,note:qty+' units: '+whName(src.id)+' → '+whName(to)})});go('transfers');toast('Stock transferred.')},'Confirm transfer')
}
const orderStatus=o=>o.cancelled?'Cancelled':o.lines.every(l=>l.fulfilled===l.qty)?(o.type==='purchase'?'Received':'Shipped'):o.lines.some(l=>l.fulfilled>0)?'Partial':'Open';
const orderValue=o=>o.lines.reduce((n,l)=>n+l.qty*l.price,0);
function orderPage(type){let purchase=type==='purchase',list=data.orders.filter(o=>o.type===type);return '<div class="stats">'+stat('Open orders',fmt(list.filter(o=>orderStatus(o)==='Open').length),'Awaiting '+(purchase?'receipt':'shipment'))+stat('Partial orders',fmt(list.filter(o=>orderStatus(o)==='Partial').length),'Pending quantities')+stat('Completed',fmt(list.filter(o=>['Received','Shipped'].includes(orderStatus(o))).length),'Processed orders')+stat('Order value',money(list.filter(o=>!o.cancelled).reduce((n,o)=>n+orderValue(o),0)),'Excluding cancelled')+'</div>'+businessHeader(purchase?'Purchase orders':'Sales orders',purchase?'Use Receive for a linked delivery. Standalone receipts do not update a purchase order.':'Ship deducts stock. Restock returned items or hold them for inspection.',(purchase&&whAllowed('stock')?'<button class="secondary" data-receive>＋ Bulk add / receive stock</button>':'')+actionBtn('order-new-'+type,'+ New '+(purchase?'purchase':'sales')+' order',true))+'<div class="tablewrap"><table class="biz-table order-list"><thead><tr><th>Order</th><th>'+ (purchase?'Supplier':'Customer')+'</th><th>Warehouse</th><th>Items / units</th><th>Value</th><th>Status</th><th>Actions</th></tr></thead><tbody>'+[...list].reverse().map(o=>'<tr><td><strong>'+esc(o.id)+'</strong><small>'+esc(o.date)+(o.reference?' · '+esc(o.reference):'')+'</small></td><td>'+esc(data.contacts.find(c=>c.id===o.contactId)?.name||o.contactName)+'</td><td>'+esc(whName(o.warehouseId))+'</td><td>'+fmt(o.lines.length)+(o.lines.length===1?' line':' lines')+'<small>'+fmt(o.lines.reduce((n,l)=>n+l.fulfilled,0))+' / '+fmt(o.lines.reduce((n,l)=>n+l.qty,0))+' units</small></td><td>'+money(orderValue(o))+'</td><td><span class="badge '+(orderStatus(o)==='Cancelled'?'red':['Received','Shipped'].includes(orderStatus(o))?'green':'orange')+'">'+orderStatus(o)+'</span></td><td>'+smallAction('order-view','View',o.id)+' '+smallAction('order-print','Print',o.id)+' '+(whAllowed('stock')&&!o.cancelled&&o.lines.some(l=>l.fulfilled<l.qty)?smallAction('order-fulfill',purchase?'Receive':'Ship',o.id):'')+' '+(whAllowed('stock')&&!purchase&&o.lines.some(l=>l.fulfilled>(l.returned||0))?smallAction('order-return','Return',o.id):'')+' '+(!o.cancelled&&!o.lines.some(l=>l.fulfilled)?smallAction('order-cancel','Cancel',o.id):'')+'</td></tr>').join('')+'</tbody></table>'+(!list.length?'<p class="empty">No '+type+' orders yet.</p>':'')+'</div></section>'}
let orderLineSeq=0;
function orderLineMarkup(type){
 const id=++orderLineSeq;
 const options=data.products.filter(p=>p.active!==false).map(p=>'<option value="'+esc(p.sku)+'">'+esc(p.sku+' — '+p.name)+'</option>').join('');
 return '<tr><td data-label="Product"><select aria-label="Product '+id+'" name="item_'+id+'" data-order-product="'+id+'" required><option value="">Select SKU</option>'+options+'</select></td>'+
  '<td data-label="Qty"><input aria-label="Quantity for line '+id+'" inputmode="numeric" name="qty_'+id+'" type="number" min="1" step="1" value="1" required></td>'+
  '<td data-label="Rate (₹)"><input aria-label="Rate for line '+id+'" inputmode="decimal" name="price_'+id+'" data-price="'+id+'" type="number" min="0" step="0.01" value="0" required></td>'+
  '<td><button type="button" class="mini" aria-label="Remove line '+id+'" data-business="order-line-remove">Remove</button></td></tr>';
}
// The planner and bulk sale flow populate the form synchronously after opening it.
// Recalculate from those same inputs, without mutating the pending order or stock.
function refreshOrderTotal(){
 const output=$('#orderTotal');
 if(!output)return;
 let units=0,total=0,valid=true;
 for(const row of document.querySelectorAll('#orderLines tr')){
  if(!row.querySelector('[data-order-product]').value)continue;
  const qty=row.querySelector('input[name^=qty_]'),rate=row.querySelector('[data-price]');
  if(!qty.value||!rate.value||!qty.validity.valid||!rate.validity.valid){valid=false;continue}
  units+=Number(qty.value);
  total+=Number(qty.value)*Math.round(Number(rate.value)*100);
 }
 output.textContent=valid?fmt(units)+(units===1?' unit':' units')+' · '+money(total/100):'Check quantities and rates';
}
document.addEventListener('input',e=>{
 if(e.target.id==='contactLookup')filterContactList(e.target.value);
 if(e.target.name?.startsWith('qty_')||e.target.dataset?.price)refreshOrderTotal();
});
function orderModal(type){if(typeof canAction==='function'&&!canAction(type))return toast('Order access required.');let purchase=type==='purchase',contacts=data.contacts.filter(c=>c.type==='Both'||c.type===(purchase?'Supplier':'Customer'));if((purchase||!whAllowed('contacts'))&&!contacts.length){toast('Add a '+(purchase?'supplier':'customer')+' first.');if(whAllowed('contacts'))go('contacts');return}if(!data.products.length){toast('Add products first.');return}orderLineSeq=0;modal('New '+type+' order','<div class="fields"><label class="field">'+(purchase?'Supplier':'Customer')+'<select name="contact" required>'+(purchase?'':(contacts.length?'<option value="">Select customer</option>':'')+(whAllowed('contacts')?'<option value="new">＋ New customer</option>':''))+contacts.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+'</option>').join('')+'</select></label>'+(purchase||!whAllowed('contacts')?'':'<label class="field new-buyer">New customer name<input name="buyer"></label><label class="field new-buyer">Phone (optional)<input name="buyerPhone" type="tel"></label>')+'<label class="field">Warehouse<select name="warehouse">'+warehouseOptions()+'</select></label><label class="field">Order date<input name="date" type="date" value="'+new Date().toISOString().slice(0,10)+'" required></label><label class="field">Reference<input name="reference"></label></div><div class="panelhead order-lines-heading"><h3>Order items</h3><button type="button" class="secondary" data-business="order-line-add" data-type="'+type+'">+ Add line</button></div><div class="tablewrap"><table class="order-line-table biz-table order-entry"><thead><tr><th>Product</th><th>Qty</th><th>Rate (₹)</th><th></th></tr></thead><tbody id="orderLines">'+orderLineMarkup(type)+'</tbody></table></div><div class="order-line-footer"><button type="button" class="secondary" data-business="order-line-add" data-type="'+type+'">+ Add line</button><output id="orderTotal"></output></div><label class="field">Notes<input name="notes"></label><p class="note">Creating the order does not change physical stock. Receive or ship to post inventory.</p>',fd=>{let lines=[];for(let [k,sku] of fd.entries()){if(!k.startsWith('item_'))continue;let id=k.slice(5),p=data.products.find(p=>p.sku===sku),qty=Number(fd.get('qty_'+id)),price=Number(fd.get('price_'+id));if(!p||p.active===false||!Number.isSafeInteger(qty)||qty<=0||!Number.isFinite(price)||price<0)throw Error('Invalid order line.');lines.push({id:crypto.randomUUID(),sku,name:p.name,qty,price,fulfilled:0,returned:0})}if(!lines.length)throw Error('Add at least one product.');let contactId=fd.get('contact'),contact=data.contacts.find(c=>c.id===contactId),id=(purchase?'PO-':'SO-')+crypto.randomUUID().slice(0,8).toUpperCase();const isNew=!purchase&&contactId==='new';
if(isNew){
 whRequire('contacts');
 const name=String(fd.get('buyer')||'').trim();
 if(!name)throw Error('Enter the customer name.');
 contactId=crypto.randomUUID();
 contact={id:contactId,name,type:'Customer',phone:String(fd.get('buyerPhone')||'').trim(),address:'',email:'',gstin:''};
}
if(!contact)throw Error('Choose a customer or supplier.');
businessTransaction(d=>{if(isNew)d.contacts.push(contact);d.orders.push({id,type,contactId,contactName:contact.name,warehouseId:fd.get('warehouse'),date:fd.get('date'),reference:fd.get('reference').trim(),notes:fd.get('notes').trim(),lines,cancelled:false,events:[]})});go(type==='purchase'?'purchase':'sales');toast('Order created: '+id)},'Create order');
 if(typeof queueMicrotask==='function')queueMicrotask(refreshOrderTotal);
}
function orderDetail(o){modal(o.id,'<div class="fields"><div><strong>'+esc(o.contactName)+'</strong><p>'+esc(o.date)+' · '+esc(whName(o.warehouseId))+'</p></div><div><strong>'+money(orderValue(o))+'</strong><p>'+orderStatus(o)+'</p></div></div><div class="tablewrap"><table class="biz-table order-detail"><thead><tr><th>SKU / Product</th><th>Ordered</th><th>Processed</th><th>Returned</th><th>Rate</th></tr></thead><tbody>'+o.lines.map(l=>'<tr><td>'+esc(l.sku)+'<small>'+esc(l.name)+'</small></td><td data-label="Ordered">'+fmt(l.qty)+'</td><td data-label="Processed">'+fmt(l.fulfilled)+'</td><td data-label="Returned">'+fmt(l.returned||0)+'</td><td data-label="Rate">'+money(l.price)+'</td></tr>').join('')+'</tbody></table></div><p>'+esc(o.notes||'')+'</p><h3>Activity</h3>'+o.events.map(e=>'<p class="note">'+esc(new Date(e.date).toLocaleString('en-IN'))+' · '+esc(e.type)+' · '+fmt(e.qty)+' units'+(e.reference?' · '+esc(e.reference):'')+'</p>').join(''),()=>{},'Close')}
function fulfillModal(o,isReturn=false,verified=false){
 const purchase=o.type==='purchase';
 if(!whAllowed('stock')||!whPage(o.type))return toast('Order and stock access required.');
 const list=o.lines.filter(l=>isReturn?l.fulfilled>(l.returned||0):l.qty>l.fulfilled);
 if(o.cancelled||!list.length)return toast('No remaining quantities for this order.');
 const label=isReturn?'Return':purchase?'Receive':'Ship';
 const rows=list.map(l=>{
   const p=data.products.find(p=>p.sku===l.sku),remaining=isReturn?l.fulfilled-(l.returned||0):l.qty-l.fulfilled,id=esc(l.id);
   return '<tr><td>'+esc(l.sku)+'</td><td data-label="Location"><select aria-label="Location for '+esc(l.sku)+'" name="loc_'+id+'">'+(p?allLocationOptions(p,whToken(o.warehouseId),o.warehouseId):'')+'</select></td><td data-label="Remaining">'+fmt(remaining)+'</td><td data-label="Quantity"><input inputmode="numeric" aria-label="Quantity for '+esc(l.sku)+'" type="number" name="q_'+id+'" min="0" max="'+remaining+'" step="1" value="0"></td>'+
     (isReturn?'<td data-label="Condition"><select aria-label="Condition for '+esc(l.sku)+'" name="condition_'+id+'"><option value="restock">Restock</option><option value="hold">Hold for inspection</option></select></td>':'')+'</tr>';
 }).join('');
 modal(label+' '+o.id,'<p>'+esc(o.contactName)+' · '+esc(whName(o.warehouseId))+'</p>'+
   (purchase?'<p class="note">Linked receipt · This updates the PO and adds stock once. Skip items already received.</p>':'')+
   (isReturn?'<p class="note">Hold for inspection keeps returned units off sale until released in Damage &amp; returns.</p>':'')+
   '<div class="tablewrap"><table class="order-line-table biz-table order-process"><thead><tr><th>SKU</th><th>Location</th><th>Remaining</th><th>Quantity</th>'+(isReturn?'<th>Condition</th>':'')+'</tr></thead><tbody>'+rows+'</tbody></table></div><label class="field">Reference<input name="ref" placeholder="Delivery / receipt reference"></label><p class="note">Enter quantities to process. Zero rows are skipped.</p><p class="red" id="whOrderError" role="alert"></p>',fd=>{
    try{
      let result;
      businessTransaction(d=>{
        const target=d.orders.find(x=>x.id===o.id);
        if(!target)throw Error('This order is no longer available.');
        result=whOrderProcess(target,fd,isReturn,verified);
      });
      render();toast(result.held?fmt(result.held)+' units held for inspection.':'Order stock movement recorded.');
    }catch(err){$('#whOrderError').textContent=err.message;throw err}
   },'Confirm '+(purchase?'receipt':isReturn?'return':'shipment'));
}
function printOrder(o){let w=window.open('','_blank');if(!w){toast('Allow popups to print.');return}w.document.write('<!doctype html><html><head><title>'+esc(o.id)+'</title><style>body{font:15px Arial;margin:40px;color:#172a47}table{border-collapse:collapse;width:100%;margin:25px 0}td,th{padding:10px;border-bottom:1px solid #ccd3df;text-align:left}button{padding:10px}@media print{button{display:none}}</style></head><body><button onclick="window.print()">Print</button><p><strong>'+esc(companyTitle(getAppearance(data.appearance).name))+'</strong></p><h1>'+esc(o.type==='purchase'?'Purchase order':'Sales order')+' '+esc(o.id)+'</h1><p>'+esc(o.contactName)+' · '+esc(o.date)+' · '+esc(orderStatus(o))+'</p><p>Warehouse: '+esc(whName(o.warehouseId))+' · Reference: '+esc(o.reference)+'</p><table><thead><tr><th>SKU</th><th>Product</th><th>Quantity</th><th>Rate</th><th>Amount</th></tr></thead><tbody>'+o.lines.map(l=>'<tr><td>'+esc(l.sku)+'</td><td>'+esc(l.name)+'</td><td>'+l.qty+'</td><td>'+money(l.price)+'</td><td>'+money(l.price*l.qty)+'</td></tr>').join('')+'</tbody></table><h2>Total '+money(orderValue(o))+'</h2><p>'+esc(o.notes)+'</p><p>Inventory order document — not a tax invoice.</p></body></html>');w.document.close()}
function integrationPage(){return '<div class="reportgrid">'+businessHeader('Cloud workspace','Company · '+esc(companyName()),actionBtn('cloud-retry','Retry sync'))+'<p>Current status: <strong id="cloudDetail">'+esc(cloud.message)+'</strong></p><p>The main account keeps your original workspace. Additional companies are linked to your sign-in.</p>'+actionBtn('cloud-reload','Reload cloud data')+' '+actionBtn('precloud-backup','Download previous browser copy')+'</section>'+businessHeader('Amazon Seller Central','Use Amazon report exports to update stock and sales fields.')+'<p><span class="badge gray">Not connected</span></p><p>Live Amazon sync requires SP-API seller authorization and credentials. Until connected, import inventory and business-report CSV/TXT files manually.</p><button class="secondary" data-act="view" data-val="inventory">Open All inventory</button></section></div>'}
document.addEventListener('click',e=>{let b=e.target.closest('[data-business]');if(!b)return;let a=b.dataset.business,id=b.dataset.id,o=data.orders.find(o=>o.id===id);
 try{if(a==='contact-new')contactModal();else if(a==='contact-edit')contactModal(data.contacts.find(c=>c.id===id));else if(a==='wh-new')warehouseModal();else if(a==='wh-edit')warehouseModal(data.warehouses.find(w=>w.id===id));else if(a==='transfer-new')transferModal();else if(a==='order-new-purchase')orderModal('purchase');else if(a==='order-new-sales')orderModal('sales');else if(a==='order-line-add'){
  const lines=$('#orderLines');
  lines.insertAdjacentHTML('beforeend',orderLineMarkup(b.dataset.type));
  if(window.matchMedia?.('(max-width:700px)').matches)lines.lastElementChild.querySelector('select').focus();
 }else if(a==='order-line-remove'){b.closest('tr').remove();refreshOrderTotal()}else if(a==='order-view'&&o)orderDetail(o);else if(a==='order-print'&&o)printOrder(o);else if(a==='order-fulfill'&&o)fulfillModal(o);else if(a==='order-return'&&o)fulfillModal(o,true);else if(a==='order-cancel'&&o&&confirm('Cancel '+o.id+'?')){businessTransaction(d=>{let t=d.orders.find(x=>x.id===id);if(t.lines.some(l=>l.fulfilled))throw Error('Processed order cannot be cancelled.');t.cancelled=true});render();toast('Order cancelled.')}else if(a==='cloud-retry')retryCloud();else if(a==='cloud-reload')reloadCloud();else if(a==='precloud-backup'){let backup=localStorage.getItem(scopedKey('stockpilot-precloud-backup'));if(!backup)toast('No earlier browser copy available.');else download('stockpilot-precloud-backup.json',JSON.stringify({...JSON.parse(backup),stockpilotAccount:selectedAccount}),'application/json')}else if(a==='remove-image'){$('#productImage').value='';$('#imagePreview').innerHTML='';$('#imageStatus').textContent='Image removed on save.'}}catch(e){toast(e.message)}
});
document.addEventListener('change',e=>{let t=e.target;if(t.id==='productFile')uploadProductImage(t);if(t.id==='transferSku'){let p=data.products.find(p=>p.sku===t.value);$('#transferSource').innerHTML=allLocationOptions(p);$('#transferQty').value=1}if(t.id==='transferSource'){let p=data.products.find(p=>p.sku===$('#transferSku').value),src=stockLocation(p,t.value);$('#transferQty').value=src.l?src.qty:1;$('#transferQty').readOnly=!!src.l}if(t.dataset.orderProduct){let p=data.products.find(p=>p.sku===t.value);if(p){let isPurchase=$('#modalTitle').textContent.includes('purchase');document.querySelector('[data-price="'+t.dataset.orderProduct+'"]').value=isPurchase?p.costPrice:p.salePrice}refreshOrderTotal()}});
function hasProductPhoto(p){return validPhotoLink(p.image)||linkedPhoto(p.image)}
function productPhoto(p){return hasProductPhoto(p)?'<img referrerpolicy="no-referrer" class="product-photo" src="'+esc(p.image)+'" alt="'+esc(p.name)+'" loading="lazy">':'<div class="producticon">'+esc(p.brand.slice(0,2).toUpperCase())+'</div>'}
function productImageField(p){return '<div class="product-image-field"><div id="imagePreview">'+(hasProductPhoto(p)?'<img referrerpolicy="no-referrer" class="product-photo-preview" src="'+esc(p.image)+'" alt="Product preview">':'')+'</div><div><label class="field">Product image<input id="productFile" type="file" accept="image/jpeg,image/png,image/webp"></label><input type="hidden" name="image" id="productImage" value="'+esc(p.image||'')+'"><p class="note" id="imageStatus">JPG, PNG or WEBP · maximum 5 MB</p>'+actionBtn('remove-image','Remove image')+'</div></div>'}

const expenseCategories=['Rent','Salary','Electricity','Marketing','Shipping','Packaging','Office Expenses','Other'];
const paymentMethods=['Cash','UPI','Bank transfer','Credit card','Debit card','Cheque','Other'];
let expenseMonth='',expenseFilter='';
function validateExpenses(entries){
  const ids=new Set();let sum=0;
  for(const x of entries){
    if(!x||typeof x.id!=='string'||!x.id||ids.has(x.id)||typeof x.name!=='string'||!x.name.trim()||
       typeof x.notes!=='string'||!expenseCategories.includes(x.category)||!paymentMethods.includes(x.method)||
       !Number.isSafeInteger(x.paise)||x.paise<=0||!Number.isSafeInteger(sum+=x.paise)||
       !/^\d{4}-\d\d-\d\d$/.test(x.date)||!Number.isFinite(Date.parse(x.date))||new Date(x.date).toISOString().slice(0,10)!==x.date)
       throw Error('Check expense details, date and amount.');
    ids.add(x.id);
  }
}
function expenseSummary(entries,month='',filter=''){
  const rows=entries.filter(x=>(!month||x.date.startsWith(month))&&(!filter||x.category===filter)).sort((a,b)=>b.date.localeCompare(a.date));
  const categories=expenseCategories.map(name=>({name,total:rows.reduce((n,x)=>n+(x.category===name?x.paise:0),0)})).filter(c=>c.total).sort((a,b)=>b.total-a.total);
  return {rows,categories,total:categories.reduce((n,x)=>n+x.total,0)};
}
function expensePage(){
  const {rows,categories,total}=expenseSummary(data.expenses,expenseMonth,expenseFilter);
  const options=values=>values.map(v=>[v,v]);
  return `<div class="expenses">
    <div class="expense-tools">
      <label>Period<select id="exMonth"><option value="">All dates</option>${invOptions(options([...new Set([...data.expenses.map(x=>x.date.slice(0,7)),expenseMonth].filter(Boolean))].sort().reverse()),expenseMonth)}</select></label>
      <label>Category<select id="exCategory"><option value="">All categories</option>${invOptions(options(expenseCategories),expenseFilter)}</select></label>
      <button class="primary" data-expense="add">＋ Add expense</button>
    </div>
    <div class="expense-summary">
      <div class="expense-total"><span>Total expenses</span><strong>${money(total/100)}</strong>
      <span>${fmt(rows.length)} records · ${categories.length} categories</span>
      <small>${esc(companyName())} · ${expenseMonth||'All dates'} · ${expenseFilter||'All categories'}</small></div>
      <section class="panel"><h2>Spending by category</h2>
      ${categories.map((c,i)=>`<div class="ov-location"><div><span>${c.name}</span><b>${money(c.total/100)}</b></div><div class="ov-track"><i style="width:${c.total/total*100}%;background:${['var(--blue)','#209989','#9271d7','#dc9040'][i%4]}"></i></div></div>`).join('')||'<p class="note">Category totals will appear when you record expenses.</p>'}</section>
    </div>
    <section class="panel"><div class="panelhead"><h2>Expense records</h2>${expenseMonth||expenseFilter?'<button class="inv-link" data-expense="reset">Clear filters</button>':''}</div>
    ${rows.length?`<div class="tablewrap" tabindex="0"><table><thead><tr><th>Date</th><th>Expense</th><th>Category</th><th>Payment method</th><th>Amount</th><th>Actions</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${x.date}</td><td><strong>${esc(x.name)}</strong><small>${esc(x.notes)}</small></td><td>${x.category}</td><td>${x.method}</td><td><b>${money(x.paise/100)}</b></td><td><button class="mini" data-expense="edit" data-id="${esc(x.id)}">Edit</button> <button class="mini red" data-expense="delete" data-id="${esc(x.id)}">Delete</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="empty">No expenses for this selection.</p>'}</section></div>`;
}
function expenseModal(record){
  const now=new Date(),today=new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
  const x=record||{date:today,category:expenseFilter||'Other',method:'UPI',notes:'',name:''};
  modal(record?'Edit expense':'Add expense',`<div class="fields">
    <label class="field wide">Expense name / description<input name="description" required maxlength="160" autofocus value="${esc(x.name)}" placeholder="e.g. December office rent"></label>
    <label class="field">Category<select name="category">${invOptions(expenseCategories.map(v=>[v,v]),x.category)}</select></label>
    <label class="field">Amount (₹)<input type="number" min="0.01" step="0.01" name="amount" required placeholder="0.00" value="${record?(x.paise/100).toFixed(2):''}"></label>
    <label class="field">Date<input name="date" type="date" required value="${x.date}"></label>
    <label class="field">Payment method<select name="method">${invOptions(paymentMethods.map(v=>[v,v]),x.method)}</select></label>
    <label class="field wide">Notes (optional)<textarea name="notes" maxlength="1500" rows="3">${esc(x.notes)}</textarea></label>
    </div><p class="red" id="expenseError" role="alert"></p>`,fd=>{
      try{
        const amount=fd.get('amount').trim();
        if(!/^(?:\d+|\d*\.\d{1,2})$/.test(amount))throw Error('Enter a positive amount with up to two decimals.');
        const entry={id:record?.id||crypto.randomUUID(),name:fd.get('description').trim(),category:fd.get('category'),date:fd.get('date'),method:fd.get('method'),notes:fd.get('notes').trim(),paise:Math.round(Number(amount)*100)};
        businessTransaction(d=>{
          if(!record)d.expenses.push(entry);
          else{
            const index=d.expenses.findIndex(e=>e.id===entry.id);
            if(index<0)throw Error('Record no longer available.');
            d.expenses[index]=entry;
          }
        });
        if(!expenseSummary([entry],expenseMonth,expenseFilter).rows.length)expenseMonth=expenseFilter='';
        render();toast('Expense saved.');
      }catch(err){$('#expenseError').textContent=err.message;throw err}
    },'Save expense');
}
function removeExpense(x){
  if(!confirm('Delete '+x.name+' ('+money(x.paise/100)+') from '+companyName()+'?'))return;
  businessTransaction(d=>{d.expenses=d.expenses.filter(e=>e.id!==x.id)});
  render();toast('Expense deleted.');
}
document.addEventListener('change',e=>{
  if(e.target.id==='exMonth')expenseMonth=e.target.value;
  else if(e.target.id==='exCategory')expenseFilter=e.target.value;
  else return;
  render();
});
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-expense]');if(!b)return;
  const action=b.dataset.expense,x=data.expenses.find(r=>r.id===b.dataset.id);
  if(action==='add')expenseModal();
  if(action==='edit'&&x)expenseModal(x);
  if(action==='delete'&&x)removeExpense(x);
  if(action==='reset'){expenseMonth=expenseFilter='';render()}
});
