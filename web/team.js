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
 pane.innerHTML=`<div class="team-line"><h2>Users &amp; Roles</h2><button class="primary" id="addMember">+ Add user</button></div>
 <p>Only the owner manages users and creates companies. Managers can edit all records in assigned companies. Viewers can search products and see quantities, without prices or contacts.</p>
 <div id="teamMessage" role="status"></div><div id="teamEditor"></div><div id="teamList">Loading users…</div>`;
 const list=pane.querySelector('#teamList'),editor=pane.querySelector('#teamEditor'),msg=pane.querySelector('#teamMessage');
 let members=[];
 async function load(){
  const result=await teamRequest();members=result.members;
  list.innerHTML=members.map((m,i)=>`<div class="team-line"><div><strong>${esc(m.name)}</strong> · ${esc(m.role)}<br>${esc(m.email)}<br><small>${m.active?'Active':m.expires<Date.now()?'Expired':'Invite pending'} · ${accounts.filter(a=>m.companies.includes(a.id)).map(a=>esc(a.name)).join(', ')}</small></div><div><button class="secondary" data-edit-member="${i}">Edit access</button> <button class="secondary" data-revoke-member="${i}">Revoke</button></div></div>`).join('')||'<p>No team members yet.</p>';
 }
 function edit(m){
  msg.textContent='';
  editor.innerHTML=`<form class="team-edit"><h3>${m?'Edit access · '+esc(m.name):'Add user'}</h3>
    ${m?'':'<label class="field">Full name<input required name="person" maxlength="80"></label><label class="field">Email<input required type="email" name="email" maxlength="254"></label>'}
    <label class="field">Role<select name="access"><option value="viewer">Viewer · Read only</option><option value="manager" ${m?.role==='manager'?'selected':''}>Manager · Read and edit</option></select></label>
    <strong>Company access</strong><div class="team-choices">${accounts.map(a=>`<label><input type="checkbox" name="company" value="${esc(a.id)}" ${(m?m.companies.includes(a.id):a.id===selectedAccount)?'checked':''}> ${esc(a.name)}</label>`).join('')}</div>
    ${m?'':'<small>Give this person private Site access first. Email is a label only. Share the code privately with the intended user. The first signed-in account to redeem it gets access.</small>'}
    <div><button class="primary">${m?'Save access':'Create invite code'}</button> <button type="button" class="secondary" id="cancelMember">Cancel</button></div></form>`;
  editor.querySelector('#cancelMember').onclick=()=>editor.replaceChildren();
  editor.querySelector('form').onsubmit=async e=>{
    e.preventDefault();const f=new FormData(e.target),btn=e.target.querySelector('.primary');btn.disabled=true;
    try{
     const res=await teamRequest(m?'PUT':'POST',{id:m?.id,name:f.get('person'),email:f.get('email'),role:f.get('access'),companies:f.getAll('company')});
     editor.replaceChildren();
     msg.innerHTML=res.code?`<strong>Invite created · valid for 24 hours</strong><p>Share this one-time code privately. It will only appear now. No email was sent.</p><input readonly aria-label="Invite code" value="${esc(res.code)}">`:'Access updated. Ask the user to refresh.';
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
 content.innerHTML='<section class="panel"><input id="viewerQuery" type="search" placeholder="Search product, SKU or tag" aria-label="Search inventory"><div class="tablewrap"><table><thead><tr><th>Product</th><th>SKU</th><th>Product Tag</th><th>Color</th><th>Qty</th></tr></thead><tbody></tbody></table></div></section>';
 const input=content.querySelector('input');
 input.oninput=()=>{content.querySelector('tbody').innerHTML=data.products.filter(p=>[p.name,p.sku,p.productTag,p.color].join(' ').toLowerCase().includes(input.value.toLowerCase())).map(p=>`<tr><td>${productPhoto(p)} ${esc(p.name)}</td><td>${esc(p.sku)}</td><td>${esc(p.productTag||'—')}</td><td>${esc(p.color||'—')}</td><td>${fmt(p.stock)}</td></tr>`).join('')||'<tr><td colspan="5">No products found</td></tr>'};
 input.oninput();
}
