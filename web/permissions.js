'use strict';

// Department chooses the landing view. The owner chooses grants independently.
// A branch without a dept: marker is an older, unrestricted manager account.
const accessModules={
 products:'Edit product details, prices and alerts',
 stock:'Move and count stock, scan and handle returns',
 purchase:'Purchase orders and supplier lookup',
 sales:'Sales orders and customer lookup',
 contacts:'View and edit full contact details',
 warehouses:'Create and edit warehouses',
 expenses:'View and edit expenses',
 reports:'Reports and Excel exports',
 settings:'Company appearance',
 images:'Upload and change product images'
};
const staffDepartments={general:'General',warehouse:'Warehouse',purchases:'Purchasing',sales:'Sales',accounts:'Accounts'};
const staffPresets={
 general:[],warehouse:['stock','purchase','sales','warehouses'],
 purchases:['purchase','contacts','reports','stock'],
 sales:['sales','contacts','stock'],accounts:['expenses','reports']
};
function staffDepartment(tokens=[]){
 return Object.keys(staffDepartments).find(k=>tokens.includes('dept:'+k))||'general';
}
function staffGrant(tokens,key){
 if(!Object.hasOwn(accessModules,key))return false;
 if(key==='images')return tokens.includes('images')&&staffGrant(tokens,'products');
 return !tokens.some(t=>t.startsWith('dept:')||t.startsWith('module:'))||tokens.includes('module:'+key);
}
function canAction(key){
 if(cloud.role==='viewer')return false;
 if(cloud.role==='manager')return staffGrant(cloud.permissions||[],key);
 return cloud.role==='owner'||!cloud.role;
}
function canPage(key){
 if(cloud.role==='viewer')return key==='inventory';
 if(cloud.role!=='manager')return true;
 switch(key){
  case 'dashboard':case 'inventory':case 'alerts':case 'movements':return true;
  case 'barcodes':case 'scan':case 'lots':case 'transfers':return canAction('stock');
  case 'warehouses':return canAction('stock')||canAction('warehouses');
  case 'packing':return canAction('stock')&&canAction('sales');
  case 'operations':return canAction('stock')||canAction('reports');
  case 'monitor':return canAction('reports')||canAction('purchase');
  case 'integrations':case 'reports':return canAction('reports');
  case 'contacts':case 'expenses':case 'purchase':case 'sales':case 'settings':return canAction(key);
  default:return false;
 }
}
function staffPermissionsForm(m){
 const permissions=m?.permissions||[];
 return '<section class="staff-scope" hidden><label class="field">Home dashboard<select name="department">'+
   Object.entries(staffDepartments).map(([k,label])=>'<option value="'+k+'" '+(staffDepartment(permissions)===k?'selected':'')+'>'+label+'</option>').join('')+
   '</select></label><div class="staff-tools"><button class="secondary" type="button" data-preset="use">Use suggested access</button><button type="button" class="inv-link" data-preset="clear">Clear all</button></div>'+
   '<p class="note">All managers see product details, prices, stock and movement history. Use Viewer for limited inventory fields. Dashboard choice alone does not change permissions.</p>'+
   '<div class="staff-checks">'+Object.entries(accessModules).map(([k,label])=>'<label><input type="checkbox" name="module" value="'+k+'" '+(m?.role==='manager'&&staffGrant(permissions,k)?'checked':'')+'> '+label+'</label>').join('')+
   '</div><small role="status" class="staff-hint"></small></section>';
}
function bindStaffPermissions(editor){
 const pane=editor.querySelector('.staff-scope'),department=pane.querySelector('select');
 const boxes=Array.from(pane.querySelectorAll('[name=module]'));
 const box=k=>boxes.find(input=>input.value===k);
 function update(){
  box('images').disabled=!box('products').checked;
  if(box('images').disabled)box('images').checked=false;
  const hints=[];
  if(!boxes.some(b=>b.checked))hints.push('Read-only access to core stock information.');
  if(!box('stock').checked&&(box('sales').checked||box('purchase').checked))hints.push('Enable stock changes for order fulfilment.');
  if(box('stock').checked&&!box('sales').checked)hints.push('Enable sales orders for packing.');
  if(box('stock').checked&&!box('products').checked)hints.push('Only existing SKUs can receive stock.');
  if(box('stock').checked&&(box('sales').checked||box('purchase').checked))hints.push('Order permissions include creating and cancelling orders.');
  if(!box('contacts').checked&&(box('sales').checked||box('purchase').checked))hints.push('Only matching contact names are available for orders.');
  pane.querySelector('.staff-hint').textContent=hints.join(' ');
 }
 pane.onchange=update;
 pane.onclick=e=>{
  const preset=e.target.closest('[data-preset]')?.dataset.preset;
  if(!preset)return;
  const grants=preset==='clear'?[]:staffPresets[department.value];
  for(const b of boxes)b.checked=grants.includes(b.value);
  update();
 };
 update();
}
function staffTokens(form){
 return ['dept:'+form.get('department'),...form.getAll('module').map(k=>k==='images'?k:'module:'+k)];
}
// Apply to dynamically rendered sheets and inline controls. The Worker performs
// the independent, authoritative comparison against the prior server revision.
function installPermissions(){
 if(cloud.role!=='manager')return;
 const root=document.documentElement;
 root.dataset.denied=Object.keys(accessModules).filter(k=>!canAction(k)).join(' ');
 if(!cloud.permissions.some(k=>k.startsWith('dept:')))return;
 root.dataset.scoped='true';
 const guardFields=node=>{
  if(!node?.querySelectorAll)return;
  const lock=selector=>node.querySelectorAll(selector).forEach(field=>{
   field.readOnly=true;
   field.title='Your administrator manages access to this field.';
  });
  if(!canAction('products'))lock('[data-monthly]');
  if(!canAction('stock'))lock('.product-editor input[name=stock],.product-editor input[name^=variantStock]');
  for(const link of node.querySelectorAll('[data-act=view][data-val]')){
   if(!canPage(link.dataset.val))link.setAttribute('data-no-access','');
  }
 };
 guardFields(document);
 if(typeof MutationObserver==='function'){
  new MutationObserver(changes=>{
   const targets=new Set();
   for(const change of changes)if([...change.addedNodes].some(n=>n.nodeType===1))targets.add(change.target);
   for(const node of targets)if(node.isConnected)guardFields(node);
  }).observe(document.body,{childList:true,subtree:true});
 }
 document.addEventListener('click',e=>{
  const target=e.target.closest?.('button');
  if(!target)return;
  if((target.matches('#planDraft,#planSelectAll')&&!canAction('purchase'))||
     (target.matches('[data-inv="export-alerts"],[data-brand-download],#stockClosing')&&!canAction('reports'))){
   e.preventDefault();e.stopImmediatePropagation();return;
  }
  if(target.matches('[data-act=adjust]')&&!canAction('stock')){
   e.preventDefault();e.stopImmediatePropagation();
   if(target.dataset.sku)openStockItem(target.dataset.sku);
  }
 },true);
}
