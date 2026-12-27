'use strict';
async function teamRequest(method='GET',body){
 const r=await fetch('/api/team',{method,headers:cloudHeaders({'Content-Type':'application/json'}),body:body?JSON.stringify(body):undefined});
 const result=await r.json();
 if(!r.ok)throw Error(result.error||'Unable to manage users');
 return result;
}
function joinTeam(lock){
 lock.innerHTML=`<form class="panel team-join"><h2>Join StockPilot</h2><p>Enter the private code from your workspace owner while signed in with your own account.</p><label class="field">One-time invite code<input name="code" required autocomplete="off" maxlength="40"></label><button class="primary">Join workspace</button><p role="status"></p></form>`;
 const form=lock.querySelector('form');
 form.onsubmit=async e=>{
   e.preventDefault();
   try{await teamRequest('POST',{code:form.elements.code.value.trim()});location.reload()}
   catch(err){form.querySelector('[role=status]').textContent=err.message}
 };
}
async function teamSettings(){
 const pane=document.querySelector('#teamPanel');if(!pane)return;
 pane.innerHTML=`<div class="team-line"><h2>Users &amp; Roles</h2><button class="primary" id="addMember">+ Add employee</button></div>
 <p>Admin only · Choose companies and modules for each employee. Viewers see inventory and the fields you allow.</p>
 <div id="teamMessage" role="status"></div><div id="teamEditor"></div><div id="teamList">Loading users…</div>`;
 const list=pane.querySelector('#teamList'),editor=pane.querySelector('#teamEditor'),msg=pane.querySelector('#teamMessage');
 let members=[];
 async function load(){
  const result=await teamRequest();members=result.members;
  list.innerHTML=members.map((m,i)=>`<div class="team-line"><div><strong>${esc(m.name)}</strong> · ${esc(m.role)}${m.role==='manager'?' · '+esc(staffDepartments[staffDepartment(m.permissions)]):''}<br>${esc(m.email)}<br><small>${m.active?'Active':m.expires<Date.now()?'Expired':'Invite pending'} · ${accounts.filter(a=>m.companies.includes(a.id)).map(a=>esc(a.name)).join(', ')}</small></div><div><button class="secondary" data-edit-member="${i}">Edit access</button> <button class="secondary" data-revoke-member="${i}">Revoke</button></div></div>`).join('')||'<p>No team members yet.</p>';
 }
 function edit(m){
  msg.textContent='';
  editor.innerHTML=`<form class="team-edit"><h3>${m?'Edit access · '+esc(m.name):'Add user'}</h3>
    ${m?'':'<label class="field">Full name<input required name="person" maxlength="80"></label><label class="field">Email<input required type="email" name="email" maxlength="254"></label>'}
    <label class="field">Role<select name="access"><option value="viewer">Viewer · Read only</option><option value="manager" ${m?.role==='manager'?'selected':''}>Manager · Select modules</option></select></label>
    <div id="viewerFields"><strong>Additional inventory fields</strong><div class="team-choices">${accessChoices(m)}</div></div>
    ${staffPermissionsForm(m)}
    <strong>Company access</strong><div class="team-choices">${accounts.map(a=>`<label><input type="checkbox" name="company" value="${esc(a.id)}" ${(m?m.companies.includes(a.id):a.id===selectedAccount)?'checked':''}> ${esc(a.name)}</label>`).join('')}</div>
    ${m?'':'<small>Share the private invitation code with this employee. They sign up with the invited email and their own password.</small>'}
    <div><button class="primary">${m?'Save access':'Create invite code'}</button> <button type="button" class="secondary" id="cancelMember">Cancel</button></div></form>`;
  const role=editor.querySelector('[name=access]');
  bindStaffPermissions(editor);
  role.onchange=()=>{
   editor.querySelector('#viewerFields').hidden=role.value!=='viewer';
   editor.querySelector('.staff-scope').hidden=role.value!=='manager';
  };
  role.onchange();
  editor.querySelector('#cancelMember').onclick=()=>editor.replaceChildren();
  editor.querySelector('form').onsubmit=async e=>{
    e.preventDefault();const f=new FormData(e.target),btn=e.target.querySelector('.primary');btn.disabled=true;
    try{
     const res=await teamRequest(m?'PUT':'POST',{id:m?.id,name:f.get('person'),email:f.get('email'),role:f.get('access'),permissions:role.value==='manager'?staffTokens(f):f.getAll('permission'),companies:f.getAll('company')});
     editor.replaceChildren();
     msg.innerHTML=res.code?`<strong>Invite created · valid for 24 hours</strong><p>Share this one-time code privately. It will only appear now. No email was sent.</p><input readonly aria-label="Invite code" value="${esc(res.code)}">`:'Access updated. Employee must log in again.';
     await load();
    }catch(err){msg.textContent=err.message;btn.disabled=false}
  };
 }
 pane.querySelector('#addMember').onclick=()=>edit();
 list.onclick=async e=>{
   const {editMember,revokeMember}=e.target.dataset;
   if(editMember!==undefined)return edit(members[editMember]);
   if(revokeMember===undefined)return;
   const m=members[revokeMember];if(!confirm('Revoke all StockPilot access for '+m.name+'?'))return;
   try{await teamRequest('DELETE',{id:m.id});editor.replaceChildren();msg.textContent='Access revoked.';await load()}catch(err){msg.textContent=err.message}
 };
 try{await load()}catch(err){list.textContent=err.message}
}
function viewerPage(){
 document.documentElement.dataset.page='viewer';
 document.querySelector('#heading').textContent='Inventory · Read only';
 document.querySelector('#subtitle').textContent=companyName();
 const content=document.querySelector('#content');
 content.innerHTML='<section class="panel"><input id="viewerQuery" type="search" placeholder="Search product, SKU or tag" aria-label="Search inventory"><div class="tablewrap"><table><thead><tr><th>Product</th><th>SKU</th><th>Product Tag</th><th>Color</th><th>On hand</th><th>Reserved</th><th>Available</th><th>Incoming</th></tr></thead><tbody></tbody></table></div></section>';
 const fields=Object.keys(employeeFields).filter(k=>cloud.permissions?.includes(k));
 content.querySelector('thead tr').insertAdjacentHTML('beforeend',fields.map(k=>'<th>'+employeeFields[k]+'</th>').join(''));
 const input=content.querySelector('input');
 input.oninput=()=>{content.querySelector('tbody').innerHTML=data.products.filter(p=>[p.name,p.sku,p.productTag,p.color].join(' ').toLowerCase().includes(input.value.toLowerCase())).map(p=>`<tr><td>${productPhoto(p)} ${esc(p.name)}</td><td>${esc(p.sku)}</td><td>${esc(p.productTag||'—')}</td><td>${esc(p.color||'—')}</td><td>${fmt(p.stock)}</td><td>${fmt(committedQty(p))}</td><td><strong>${fmt(availableQty(p))}</strong></td><td>${fmt(incomingQty(p))}</td>${fields.map(k=>'<td>'+esc(String(p[k]??'—'))+'</td>').join('')}</tr>`).join('')||`<tr><td colspan="${8+fields.length}">No products found</td></tr>`};
 input.oninput();
}

const employeeFields={salePrice:'Selling price',costPrice:'Cost price',barcode:'Barcode',category:'Category',boxNumber:'Box number'};
function accessChoices(m){
 return Object.entries(employeeFields).map(([key,label])=>
  `<label><input type="checkbox" name="permission" value="${key}" ${m?.permissions?.includes(key)?'checked':''}> ${label}</label>`).join('');
}
function showLogin(lock,signup=false){
 lock.style.background='var(--bg,#f3f6fa)';
 lock.innerHTML=`<div style="width:min(92vw,410px);max-height:95dvh;overflow:auto">
 <form style="display:grid;gap:16px"><strong style="color:var(--blue)">StockPilot</strong>
 <h2 style="margin:0">${signup?'Create your account':'Log in to inventory'}</h2>
 <label class="field">Email<input required type="email" name="email" autocomplete="username" maxlength="254"></label>
 <label class="field">Password<input required type="password" name="password" autocomplete="${signup?'new':'current'}-password" minlength="${signup?15:1}" maxlength="128"></label>
 ${signup?'<small>Use at least 15 characters.</small><label class="field">Invitation or admin setup code<input required name="code" autocomplete="off" maxlength="256"></label>':''}
 <small role="alert"></small>
 <button class="primary">${signup?'Create account':'Log in'}</button>
 <button class="secondary" type="button">${signup?'Back to login':'Have an invite? Sign up'}</button></form></div>`;
 const form=lock.querySelector('form');
 form.querySelector('.secondary').onclick=()=>showLogin(lock,!signup);
 form.onsubmit=async e=>{
  e.preventDefault();
  const btn=form.querySelector('.primary');btn.disabled=true;
  try{
   const r=await fetch('/api/auth/'+(signup?'signup':'login'),{method:'POST',headers:cloudHeaders({'Content-Type':'application/json'}),body:JSON.stringify(Object.fromEntries(new FormData(form)))});
   if(!r.ok)throw Error((await r.json()).error);
   location.replace('/?account=shared');
  }catch(err){form.querySelector('[role=alert]').textContent=err.message;btn.disabled=false}
 };
}
function sessionControls(){
 const button=document.createElement('button');
 button.className='secondary';button.textContent='Log out';
 document.querySelector('#heading').closest('header').append(button);
 button.onclick=async()=>{
  if(cloud.pending||cloud.writing||cloud.blocked)return toast('Save or back up pending changes before logging out.');
  try{
   const r=await fetch('/api/auth/logout',{method:'POST',headers:cloudHeaders()});
   if(!r.ok)throw Error();
   localStorage.setItem('stockpilot-logout',String(Date.now()));
   location.replace('/');
  }catch{toast('Could not sign out. Please retry.')}
 };
 window.addEventListener('storage',e=>{if(e.key==='stockpilot-logout')location.reload()});
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 const check=async()=>{
  if(document.hidden)return;
  try{
   const r=await fetch('/api/accounts',{cache:'no-store'});
   if([401,403].includes(r.status))location.reload();
  }catch{}
 };
 setInterval(check,60000);
 document.addEventListener('visibilitychange',check);
}
