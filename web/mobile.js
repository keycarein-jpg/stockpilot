'use strict';

// A stock enquiry is independent of the stock movement draft. It never
// queues a scan, saves a product or changes the selected warehouse.
function stockLookup(raw){
 const code=String(raw||'').trim();
 if(!code)return {error:'Enter a barcode or SKU.'};
 const matches=barcodeEntries().filter(x=>x.code===code);
 const skuMatch=data.products.find(p=>p.sku===code);
 if(matches.length>1||matches.length&&skuMatch&&matches[0].p!==skuMatch){
  return {error:'Multiple matches. Search by product name or check the label.'};
 }
 const {p=skuMatch,lot,group}=matches[0]||{};
 if(!p)return {error:'No match for '+code+' in this company. Check the label or switch company.'};
 const locations=lot?[lot]:group?.boxes;
 const label=lot?(/^box\b/i.test(lot.box)?lot.box:'Box '+lot.box)+' · '+whName(lot.warehouseId||MAIN):group?'Lot '+group.number:'';
 const count=locations?.reduce((sum,l)=>sum+l.qty,0);
 return {p,label,count};
}
function lookupResultHTML({p,label,count,error}){
 if(error)return '<p class="lookup-error">'+esc(error)+'</p>';
 const numbers=[['Available',availableQty(p)],['On hand',p.stock],['Reserved',committedQty(p)],['Incoming',incomingQty(p)]];
 return `<div class="lookup-product">${productPhoto(p)}<div><b>${esc(p.name)}</b><small>${esc([p.sku,p.color,p.active===false?'Inactive':''].filter(Boolean).join(' · '))}</small></div></div>
  ${label?`<p class="lookup-place">${esc(label)} · <strong>${fmt(count)} in location</strong></p>`:''}
  <div class="lookup-counts" aria-label="Company totals">${numbers.map(([title,n])=>`<span>${title}<strong>${fmt(n)}</strong></span>`).join('')}</div>
  <button type="button" class="secondary" data-search-type="product" data-ref="${esc(p.sku)}">View product ${deskIcon('right')}</button>`;
}
function openStockLookup(){
 if(!pageAllowed('inventory')||cloud.role==='viewer')return;
 document.activeElement?.blur?.();
 deskPanel('Check stock',`<p class="lookup-info">${esc(companyName())} · Scans here only check quantities.</p>
  <div class="lookup-scan">
   <div id="lookupCamera" hidden><video autoplay muted playsinline></video><button type="button" class="secondary" id="lookupStop">Stop camera</button></div>
   <button type="button" class="primary" id="lookupStart">${deskIcon('scan')} Use camera</button>
  </div>
  <p class="lookup-error" role="status" id="lookupMessage"></p>
  <form id="lookupForm"><input name="barcode" type="search" required maxlength="256" placeholder="Barcode or SKU" aria-label="Barcode or SKU to look up" enterkeyhint="search" autocapitalize="off" autocomplete="off" spellcheck="false"><button class="secondary" type="submit">Check</button></form>
  <div id="lookupResult" role="status" aria-live="polite"></div>`,'lookup');
 const form=$('#lookupForm'),box=$('#lookupResult'),field=form.elements.barcode,notice=$('#lookupMessage');
 const read=raw=>{
  notice.textContent='';
  box.innerHTML=lookupResultHTML(stockLookup(raw));
  field.value='';
 };
 form.onsubmit=e=>{e.preventDefault();read(field.value);if(whTouchInput())field.blur()};
 const camera=()=>{
  notice.textContent='';field.blur();
  startCamera(read,message=>{notice.textContent=message},$('#lookupCamera'));
 };
 $('#lookupStart').onclick=camera;
 $('#lookupStop').onclick=()=>{stopCamera();notice.textContent=''};
 camera();
}

function showInstallHelp(){
 const standalone=window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone;
 deskPanel('StockPilot on your phone',standalone?'<p>StockPilot is already open as an app.</p>':`<div class="phone-install">
  ${installEvent?'<button class="primary" id="phoneInstall">Install StockPilot</button>':''}
  <strong>Android</strong><p>In Chrome, open the three-dot menu and choose Add to Home screen or Install app.</p>
  <strong>iPhone</strong><p>In Safari, tap Share, choose Add to Home Screen, then tap Add.</p>
  <small>Use your existing account. Connect to the internet for live stock.</small>
 </div>`,'install');
 const btn=$('#phoneInstall');
 if(btn)btn.onclick=async()=>{
  try{if(installEvent)await installEvent.prompt()}catch{toast('Use the browser menu to add StockPilot.')}
  finally{installEvent=null;btn.remove()}
 };
}

// Keep an unsynced or offline status visible on phones, where the sidebar is hidden.
function mobileSyncStatus(){
 const el=document.querySelector('#phoneSync');
 if(!el)return;
 const offline=typeof navigator!=='undefined'&&navigator.onLine===false;
 const retry=cloud.blocked||cloud.pending&&!cloud.writing||!cloud.enabled;
 el.hidden=!(offline||retry);
 el.textContent=offline?'Offline · reconnect before saving':cloud.message||'Check cloud sync';
 if(!offline&&cloud.enabled&&!cloud.blocked&&cloud.pending&&!cloud.writing){
  el.textContent='Changes not synced';
  const button=document.createElement('button');
  button.type='button';button.className='secondary';button.textContent='Retry';
  button.onclick=()=>{if(!cloud.blocked&&cloud.pending&&!cloud.writing)flushCloud()};
  el.append(button);
 }
}
window.addEventListener?.('online',mobileSyncStatus);
window.addEventListener?.('offline',mobileSyncStatus);
