'use strict';

// Pin the account to this page. Other tabs can remember another selection
// without changing where this tab saves pending edits.
const selectedAccount = (() => {
  const requested = new URLSearchParams(location.search).get('account');
  if (requested !== null) return requested;
  try {return localStorage.getItem('stockpilot-last-account') || 'shared'}
  catch {return 'shared'}
})();
const isMainAccount = selectedAccount === 'shared';
const accountQuery = isMainAccount ? '' : '?account='+encodeURIComponent(selectedAccount);
let accounts=[], currentAccount=null, key='stockpilot-v1', cacheSuffix='';
const scopedKey = base => base+cacheSuffix;
const accountBrand = fallback => isMainAccount ? fallback : currentAccount.name;
function companyName() {
  return currentAccount?.name || 'Main account';
}
function companyTitle(store) {
  return isMainAccount || store===companyName() ? store : companyName()+' · '+store;
}
function accountAppearance() {
  if(isMainAccount) return {...appearanceDefaults};
  return {...appearanceDefaults,name:currentAccount.name,
    accent:selectedAccount==='stellar-drive'?'#FFAE00':appearanceDefaults.accent};
}
function accountFile(name) {
  if(isMainAccount) return name;
  const tag=currentAccount.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'');
  return name.replace(/^stockpilot-/,'stockpilot-'+tag+'-');
}
function validPhotoLink(path) {
  return typeof path==='string' && /^\/api\/images\/[a-f0-9-]{36}$/.test(path.split('?')[0])
    && path===path.split('?')[0]+accountQuery;
}
function accountURL(id) {
  const url=new URL(location.href);
  url.searchParams.set('account',id);
  return url.href;
}
function activateAccount(result) {
  if(result.account!==selectedAccount || !Array.isArray(result.accounts)) throw Error('Account mismatch');
  const account=result.accounts.find(a=>a.id===selectedAccount);
  if(!account || !result.cacheScope) throw Error('Account unavailable');
  accounts=result.accounts;
  currentAccount=account;
  cacheSuffix=isMainAccount&&(!result.role||result.role==='owner')?'':':'+result.cacheScope+':'+selectedAccount;
  key=scopedKey('stockpilot-v1');
  try {localStorage.setItem('stockpilot-last-account',selectedAccount)} catch {}
  history.replaceState(null,'',accountURL(selectedAccount));
  const modalLabel=document.querySelector('#modalCompany');
  if(modalLabel) modalLabel.textContent=account.name;
  const label=document.querySelector('#activeAccount');
  if(label) label.textContent=account.name;
  const trigger=document.querySelector('#accountButton');
  if(trigger) {
    trigger.disabled=false;
    trigger.setAttribute('aria-label','Switch company, current company is '+account.name);
    trigger.onclick=openAccounts;
  }
}
function accountInitials(name) {
  if(name==='Keyzone')return 'KZ';
  return name.split(/\s+/).slice(0,2).map(w=>storeInitial(w)).join('');
}
function openAccounts() {
  const dialog=$('#accountsDialog');
  $('#accountList').innerHTML=accounts.map(account=>{
    const selected=account.id===selectedAccount;
    return '<button type="button" class="account-option" data-account="'+esc(account.id)+'" '+
      (selected?'aria-current="true"':'')+'><span class="account-mark" aria-hidden="true">'+
      esc(accountInitials(account.name))+'</span><span class="account-text">'+esc(account.name)+
      (account.id==='shared'?'<small>Original inventory</small>':'')+'</span>'+
      (selected?'<span class="account-current">✓ Current</span>':'')+'</button>';
  }).join('');
  const error=$('#accountError'), form=$('#newAccountForm');
  error.textContent='';
  form.reset();
  form.hidden=true;
  $('#addAccount').hidden=cloud.role!=='owner';
  $('#addAccount').onclick=()=>{
    error.textContent='';
    form.hidden=false;
    $('#addAccount').hidden=true;
    $('#newAccountName').focus();
  };
  $('#accountClose').onclick=()=>dialog.close();
  $('#accountCancel').onclick=()=>{
    form.hidden=true;
    error.textContent='';
    $('#addAccount').hidden=cloud.role!=='owner';
    $('#addAccount').focus();
  };
  $('#accountList').onclick=e=>{
    const button=e.target.closest('[data-account]');
    if(!button) return;
    if(button.dataset.account===selectedAccount) dialog.close();
    else changeAccount(button.dataset.account);
  };
  form.onsubmit=e=>{
    e.preventDefault();
    changeAccount(null,$('#newAccountName').value.trim());
  };
  dialog.oncancel=e=>{if(dialog.getAttribute('aria-busy')==='true')e.preventDefault()};
  dialog.showModal();
}

async function changeAccount(id,name) {
  const dialog=$('#accountsDialog'), error=$('#accountError');
  if(dialog.getAttribute('aria-busy')==='true')return;
  error.textContent='';
  if(!id && !name){error.textContent='Enter a company or brand name.';return}
  if(!cloud.enabled || !cloud.ready){
    error.textContent='Reconnect to the cloud before switching companies.';return;
  }
  if(cloud.readingFile){error.textContent='Please wait for the import to finish.';return}
  const appearance=$('#appearanceForm');
  const draft=appearance && JSON.stringify(appearanceDraft(appearance))!==JSON.stringify(getAppearance(data.appearance));
  if((bulk.rows.length || bulk.selected.size || bulk.reference || bulk.party || bulk.note || draft)
     && !confirm('Switching companies will clear unsaved settings and unfinished stock batches. Continue?')) return;
  dialog.setAttribute('aria-busy','true');
  dialog.querySelectorAll('button,input').forEach(el=>el.disabled=true);
  try {
    if(cloud.inFlight)await cloud.inFlight;
    if(cloud.blocked || cloud.pending || cloud.writing) {
      throw Error('This company has unsynced changes. Open Cloud & integrations to resolve them before switching.');
    }
    if(!id) {
      const response=await fetch('/api/accounts',{method:'POST',headers:cloudHeaders({'Content-Type':'application/json'}),body:JSON.stringify({name})});
      const result=await response.json();
      if(!response.ok)throw Error(result.error||'Could not create company.');
      id=result.account.id;
    }
    stopCamera();
    location.replace(accountURL(id));
  } catch(err) {
    error.textContent=err.message||'Could not switch companies. Try again.';
    dialog.setAttribute('aria-busy','false');
    dialog.querySelectorAll('button,input').forEach(el=>el.disabled=false);
  }
}

function linkedPhoto(value){
 if(typeof value!=='string'||!/^https:\/\//i.test(value)||value.length>4096||/[\x00-\x1f\\]/.test(value))return false;
 try{
   const u=new URL(value),host=u.hostname.replace(/\.$/,'');
   return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&host.includes('.')&&!host.includes(':')&&!/(^|\.)(localhost|local|internal)$/.test(host)&&!/^\d+\.\d+\.\d+\.\d+$/.test(host);
 }catch{return false}
}
function mainPhotoURL(value,sku){
 const raw=String(value||'').trim();
 if(!raw)return '';
 if(!linkedPhoto(raw))throw Error('Use a public HTTPS image address for '+sku+'.');
 return raw;
}
function photoTemplate(products){
 return [['SKU','Main Image URL','Box Number'],...products.map(p=>[p.sku,linkedPhoto(p.image)?p.image:'',boxNumbers(p)])];
}
