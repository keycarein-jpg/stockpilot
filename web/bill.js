'use strict';

// One line per SKU on the draft bill. The editable batch retains the exact
// warehouse/box splits required for validation, posting and audit history.
function scanBill(){
 const lines=new Map(),purchase=bulk.type==='Stock in';
 const last=warehouseDraft.reads.at(-1)?.id;
 let units=0,paise=0,unpriced=false;
 for(const row of bulk.rows){
  const qty=Number(row.qty);
  if(!Number.isSafeInteger(qty)||qty<=0)continue;
  const p=bulkProduct(row.sku);
  if(!p)continue;
  const rate=Math.round(Number(purchase?p.costPrice:p.salePrice)*100);
  const line=lines.get(p.sku)||{sku:p.sku,name:p.name,qty:0,rate:rate>0?rate:0,id:row.id};
  line.qty+=qty;units+=qty;
  if(!line.rate)unpriced=true;
  paise+=line.rate*qty;
  if(row.id===last)line.id=last;
  lines.set(p.sku,line);
 }
 const items=[...lines.values()].reverse().sort((a,b)=>Number(b.id===last)-Number(a.id===last));
 return {items,units,paise,unpriced,purchase};
}
function billMarkup(b,print=false){
 const rateName=b.purchase?'cost':'sale price';
 if(!b.items.length)return '<strong>Current bill</strong><p>Scan a product to add it. Scan it again for +1.</p>';
 const total=!b.paise&&b.unpriced?'Rate missing':(b.unpriced?'Priced items · ':'')+money(b.paise/100);
 const rows=b.items.map(l=>`<div class="bill-line">
  <div><strong>${esc(l.name)}</strong><small>${esc(l.sku)} · ${fmt(l.qty)} × ${l.rate?money(l.rate/100):'No '+rateName}</small></div>
  <div><b>Qty ${fmt(l.qty)}</b><small>${l.rate?money(l.qty*l.rate/100):'—'}</small></div>
  ${print?'':`<button type="button" class="secondary" data-more-unit="${l.id}" aria-label="Add one more ${esc(l.sku)}">+1</button>`}
 </div>`).join('');
 return `<div class="bill-title"><div><strong>${print?'Draft bill':'Current bill'}</strong><small>${esc(bulk.type)} · ${fmt(b.items.length)} ${b.items.length===1?'SKU':'SKUs'} · ${fmt(b.units)} ${b.units===1?'unit':'units'}</small></div>
 <strong>${total}</strong></div><div class="bill-lines">${rows}</div>
 <div class="bill-foot"><small>${b.unpriced?'Missing rates excluded. ':''}${print?'Draft only · Stock has not been posted.':'Review quantities before confirming.'}</small>
 ${print?'':'<button type="button" class="secondary" id="printDraft">Print draft</button>'}</div>`;
}
function paintScanBill(){
 const el=$('#scanBill');
 if(el)el.innerHTML=billMarkup(scanBill());
}
function printScanBill(){
 const b=scanBill();
 if(!b.units)return;
 stopCamera();
 const sheet=document.createElement('section');
 sheet.id='billPrint';
 const details=[bulk.party,bulk.reference,new Date().toLocaleString('en-IN')].filter(Boolean).map(esc).join(' · ');
 sheet.innerHTML='<h2>'+esc(companyName())+'</h2><p>'+details+'</p>'+billMarkup(b,true);
 document.body.append(sheet);
 try{window.print()}finally{sheet.remove()}
}
document.addEventListener('click',e=>{
 const button=e.target.closest?.('[data-more-unit],#printDraft');
 if(!button||view!=='scan')return;
 if(button.id==='printDraft')return printScanBill();
 const row=bulk.rows.find(r=>r.id===Number(button.dataset.moreUnit));
 if(!row)return;
 const p=bulkProduct(row.sku),box=p?.lots.find(l=>l.id===row.lot);
 if(row.missingLocation||!p||(!box&&(row.lot||whToken(MAIN))!==whToken(warehouseDraft.where))){
  return whFeedback('Check the selected warehouse and location before adding another unit.',null,null,true);
 }
 if(box&&!box.barcode)return whFeedback('Adjust this box quantity in the batch.',null,null,true);
 findBarcode(box?.barcode||row.sku);
});

// USB and Bluetooth readers typically type a code followed by Enter or Tab.
// For readers without a suffix, accept an exact fast burst after a short idle.
// Never capture input intended for notes, prices, quantities or an open dialog.
let wedgeTimer,wedgeTime=0,wedgeLength=0,wedgeFast=false;
function cancelWedge(){
 clearTimeout(wedgeTimer);wedgeLength=0;wedgeFast=false;
}
function scanFieldActive(field){
 return field&&field.isConnected&&view==='scan'&&!document.hidden&&!document.querySelector('dialog[open]')&&field===$('#scanCode');
}
function scheduleWedge(field,now,pasted=false){
 clearTimeout(wedgeTimer);
 const value=field.value;
 if(!value)return cancelWedge();
 wedgeFast=value.length===1||pasted||(wedgeFast&&wedgeLength+1===value.length&&now-wedgeTime<=70);
 wedgeTime=now;wedgeLength=value.length;
 const code=value.trim();
 if(!wedgeFast||(!pasted&&code.length<4))return;
 wedgeTimer=setTimeout(()=>{
  if(!scanFieldActive(field)||field.value!==value)return;
  cancelWedge();
  if(data.products.some(p=>p.sku===code)||barcodeEntries().some(x=>x.code===code))findBarcode(code);
 },220);
}
document.addEventListener('paste',e=>{
 if(e.target.id==='scanCode'&&scanFieldActive(e.target)){
  const field=e.target;
  setTimeout(()=>{if(field.value&&scanFieldActive(field))scheduleWedge(field,Date.now(),true)},0);
 }
});
document.addEventListener('input',e=>{
 if(e.target.id!=='scanCode')return;
 if(e.isComposing||e.inputType?.startsWith('delete'))return cancelWedge();
 scheduleWedge(e.target,Date.now(),e.inputType==='insertFromPaste'||e.data?.length>=4);
});
document.addEventListener('keydown',e=>{
 if(e.defaultPrevented||e.ctrlKey||e.altKey||e.metaKey||e.isComposing||view!=='scan')return;
 const field=$('#scanCode');
 if(!scanFieldActive(field))return;
 if(e.target===field){
  if((e.key==='Enter'||e.key==='Tab')&&!e.shiftKey){
   if(!field.value.trim()){if(e.key==='Enter')e.preventDefault();return}
   e.preventDefault();cancelWedge();findBarcode(field.value);
  }
  return;
 }
 if(e.key.length!==1||e.key===' '||e.target.closest?.('input,select,textarea,[contenteditable]')||!field.getClientRects().length)return;
 e.preventDefault();
 field.focus({preventScroll:true});field.value=e.key;scheduleWedge(field,Date.now());
});
document.addEventListener('submit',e=>{if(e.target.id==='scanLookup')cancelWedge()});
document.addEventListener('focusout',e=>{if(e.target.id==='scanCode')cancelWedge()});
