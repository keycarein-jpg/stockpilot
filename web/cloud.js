'use strict';
const cloud={revision:0,ready:false,writing:false,pending:null,blocked:false,enabled:true,message:'Connecting…',inFlight:null,readingFile:false,cached:true};
function cloudStatus(message){
  cloud.message=message;
  if(typeof mobileSyncStatus==='function')mobileSyncStatus();
  const e=document.querySelector('#cloudStatus');
  if(e)e.textContent=message;
  const detail=document.querySelector('#cloudDetail');
  if(detail)detail.textContent=message;
}
function cloudHeaders(extra={}){return {'X-StockPilot':'1',...extra}}
function storeWorkspace(next){
  if(cloud.role==='viewer')throw Error('Read-only access');
  if(!cloud.ready)throw Error('Please wait while your account loads.');
  const encoded=JSON.stringify(next);
  try{
    if(!cloud.localSession)localStorage.setItem(key,encoded);
    cloud.cached=!cloud.localSession;
  }catch{
    // Shared browser quota may be full even though this company can still save online.
    cloud.cached=false;
  }
  cloud.pending=structuredClone(next);
  if(cloud.blocked)cloudStatus(cloud.cached?'Conflict • local copy saved':'Conflict • download a backup');
  else if(!cloud.enabled)cloudStatus(cloud.cached?'Offline • local only':'Unsaved • download a backup');
  else flushCloud();
}
function flushCloud(){
  if(cloud.inFlight)return cloud.inFlight;
  if(cloud.blocked||!cloud.pending||!cloud.enabled)return;
  cloud.inFlight=writePending().finally(()=>{cloud.inFlight=null});
  return cloud.inFlight;
}
async function writePending(){
  cloud.writing=true;
  try {
    while(cloud.pending&&!cloud.blocked){
      const snapshot=cloud.pending;
      cloud.pending=null;
      cloudStatus('Saving to cloud…');
      try {
        const r=await fetch('/api/workspace'+accountQuery,{
          method:'PUT',headers:cloudHeaders({'Content-Type':'application/json'}),
          body:JSON.stringify({account:selectedAccount,revision:cloud.revision,data:snapshot})
        });
        const j=await r.json();
        if(r.status===401||r.status===403){
          cloud.pending=null;
          cloud.blocked=true;
          if(j.permission)alert(j.error+' Reloading the latest saved records.');
          cloud.writing=false;
          location.reload();return;
        }
        if(r.status===409){
          cloud.blocked=true;
          cloud.pending??=snapshot;
          cloudStatus('Conflict • backup & reload');
          toast('Cloud conflict. Download a local backup before reloading cloud data.');
          return;
        }
        if(!r.ok)throw Error(j.error||'Cloud save failed');
        if(j.queued){cloud.blocked=true;cloud.writing=false;
          if(cloud.pending){cloudStatus('First change pending approval · later edits unsynced');alert('First change submitted. Download a backup of subsequent unsaved edits before reloading.');return}
          alert('Submitted for owner approval. Stock has not changed. Wait for review before submitting another change.');location.reload();return}
        cloud.revision=j.revision;
        cloudStatus(cloud.cached?'Cloud saved':'Cloud saved • no local copy');
      }catch(e){
        cloud.pending??=snapshot;
        cloudStatus('Cloud sync failed • retry');
        toast((cloud.cached?'Saved in this browser only. ':'Unsaved changes. Download a backup. ')+e.message);
        return;
      }
    }
  }finally{cloud.writing=false;if(typeof mobileSyncStatus==='function')mobileSyncStatus()}
}
function cachedWorkspace(){
  try {
    const record=JSON.parse(localStorage.getItem(key));
    if(Array.isArray(record?.products)&&Array.isArray(record.moves))return record;
  }catch{}
  return null;
}
function loadRecords(record){
  const next=normalizeWorkspace(migrate(record));
  fillWarehouseCodes(next);
  return next;
}
async function initializeCloud(){
  const lock=document.querySelector('#cloudLock');
  if(lock)lock.hidden=false;
  let response;
  try{
    response=await fetch('/api/workspace'+accountQuery,{cache:'no-store'});
    if(response.status===401&&lock)return showLogin(lock);
    if(response.status===403&&lock){
      const info=await response.json();
      if(info.first){location.replace(accountURL(info.first));return}
      if(info.join){joinTeam(lock);return}
    }
    if(!response.ok)throw Error('Cloud inaccessible');
    const result=await response.json();
    cloud.permissions=result.permissions||[];
    cloud.supplyOrders=result.supplyOrders||[];
    cloud.actorName=result.actorName||result.role;
    cloud.department=typeof staffDepartment==='function'?staffDepartment(cloud.permissions):'general';
    cloud.localSession=result.localSession;
    if(cloud.localSession)sessionControls();
    cloud.role=result.role||'owner';
    document.documentElement.dataset.role=cloud.role;
    activateAccount(result);
    cloud.cacheScope=result.cacheScope;
    if(typeof installPermissions==='function')installPermissions();
    cloud.revision=result.revision;
    const cached=!cloud.localSession&&cloud.role==='owner'?cachedWorkspace():null;
    if(result.data){
      const loaded=loadRecords(result.data);
      try{
        if(cached&&JSON.stringify(cached)!==JSON.stringify(loaded)){
          localStorage.setItem(scopedKey('stockpilot-precloud-backup'),JSON.stringify(cached));
        }
        if(!cloud.localSession)localStorage.setItem(key,JSON.stringify(loaded));
      }catch{cloud.cached=false;toast('Browser storage is full. Changes will save to the cloud only.')}
      data=loaded;
    }else if(cached){
      data=loadRecords(cached);
    }else if(!isMainAccount||cloud.role!=='owner'){
      data=loadRecords({demo:false,products:[],moves:[],...(cloud.role==='manager'&&cloud.permissions.some(k=>k.startsWith('dept:'))?{}:{appearance:accountAppearance()})});
    }
    Object.assign(invPrefs,readInventoryPrefs());
    if(typeof pageSize==="function")inventoryLimit=pageSize();
    cloud.ready=true;
    if(cloud.role==='owner')fetch('/api/monitor',{method:'POST',headers:cloudHeaders()}).then(r=>{if(!r.ok)throw Error()}).catch(()=>toast('Background stock report needs a refresh.'));
    cloudStatus('Cloud connected');
    render();
    if(!result.data && cached && (!data.demo||data.products.some(p=>!p.asin?.startsWith('DEMO-')))){
      cloud.pending=structuredClone(data);
      await flushCloud();
    }
  }catch(err){
    cloud.enabled=false;
    {
      console.error('Could not load account',err);
      if(lock)lock.innerHTML='<div class="account-load-error"><p>'+
        (response?.status===404?'This account is unavailable.':'Unable to load your account. Please reconnect and retry.')+
        '</p><a href="?account=shared">Open main account</a> <button class="secondary" type="button">Retry</button></div>';
      if(lock)lock.querySelector('button').onclick=()=>location.reload();
      return;
    }
  }
  if(lock)lock.hidden=true;
  for(const el of document.querySelectorAll('aside,main'))el.inert=false;
}
async function retryCloud(){
  if(cloud.blocked){toast('Download your backup before reloading cloud data.');return}
  if(!cloud.enabled){location.reload();return}
  if(!cloud.pending&&!cloud.writing)cloud.pending=structuredClone(data);
  await flushCloud();
}
if(typeof window!=='undefined')window.addEventListener?.('beforeunload',event=>{
  if(cloud.writing||cloud.pending){
    event.preventDefault();
    event.returnValue=true;
  }
});
function reloadCloud(){
  if(!confirm('Reload the latest cloud records? Download your local backup first if you have unsynced changes.'))return;
  cloud.pending=null;
  location.reload();
}
async function uploadProductImage(input){let f=input.files?.[0];if(!f)return;let status=document.querySelector('#imageStatus'),saveBtn=document.querySelector('#save');if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>5*1024*1024){toast('Choose JPG, PNG or WEBP under 5 MB.');return}saveBtn.disabled=true;status.textContent='Uploading…';try{let r=await fetch('/api/images'+accountQuery,{method:'POST',headers:cloudHeaders({'Content-Type':f.type}),body:f}),j=await r.json();if(!r.ok)throw Error(j.error||'Upload failed');if(document.querySelector('#productFile')!==input)return;document.querySelector('#productImage').value=j.url;document.querySelector('#imagePreview').innerHTML='<img class="product-photo-preview" src="'+esc(j.url)+'" alt="Product preview">';status.textContent='Image ready. Save product to attach.'}catch(e){status.textContent='Upload failed';toast(e.message)}finally{saveBtn.disabled=false}}
