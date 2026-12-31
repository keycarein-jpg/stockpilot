'use strict';

// Only move panels that this user can already see. Unknown IDs are never
// interpreted as markup, selectors or new permissions.
function overviewOrder(ids,saved){
 const allowed=new Set(ids);
 const first=Array.isArray(saved)?saved.filter(id=>allowed.delete(id)):[];
 return [...first,...allowed];
}
function mergeOverviewOrder(saved,visible){
 const prior=Array.isArray(saved)?[...new Set(saved.filter(k=>typeof k==='string'))]:[];
 const moving=new Set(visible);
 let i=0;
 return [...prior.map(id=>moving.has(id)?visible[i++]:id),...visible.slice(i)];
}
function overviewMove(ids,from,to){
 const next=ids.slice();
 if([from,to].every(n=>Number.isInteger(n)&&n>=0&&n<ids.length)){
  next.splice(to,0,...next.splice(from,1));
 }
 return next;
}

function overviewSections(root){
 const sections=[];
 function add(id,label,selector,group=''){
  const node=typeof selector==='string'?root.querySelector(selector):selector;
  if(node)sections.push({id,label,node,group,visible:!node.closest('[hidden],.ov-off')});
 }
 // Department and permissions determine which four summary cards exist.
 for(const card of root.querySelectorAll('.desk-stat')){
  add('stat-'+card.dataset.task,card.querySelector('span').textContent.trim(),card,'desk-stats');
 }
 add('balances','Stock balances','.desk-stockline');
 add('shortcuts','Quick actions','.desk-quick');
 add('work','Pending work','.desk-work');
 add('overview','Stock overview','.ov-hero');
 add('categories','Stock by category','.ov-categories');
 add('highest','Highest stock','.rank-all','ov-pair');
 add('low-list','Low stock products','.rank-low','ov-pair');
 for(const [id,label] of [['inventory','Products'],['alerts','Restock alerts'],['contacts','Contacts'],['expenses','Expense entries']]){
  add('tile-'+id,label,'.ov-tile[data-val="'+id+'"]','ov-tiles');
 }
 add('sales','Sales orders','.ov-order[data-type=sales]','orders');
 add('purchase','Purchase orders','.ov-order[data-type=purchase]','orders');
 add('priorities','Restock priorities','.ov-pair:has(.ov-scroll)>section:first-child','ov-pair');
 add('warehouse','Warehouse stock','.ov-pair:has(.ov-scroll)>section:last-child','ov-pair');
 add('brand','Stock by brand','.ov-brand-panel');
 add('monthly','Stock vs monthly sales','.chart-row>section:first-child','charts');
 add('coverage','Inventory coverage','.chart-row>section:last-child','charts');
 add('recent','Recent movements','.ov-activity-panel');
 add('snapshot','Inventory snapshot','.ov-snapshot-panel');
 return sections;
}

// Move existing DOM nodes, including interactive controls. Group adjacent
// small cards into responsive rows without changing their reading order.
function placeOverviewSections(root,sections,order){
 const byId=new Map(sections.map(s=>[s.id,s]));
 const flow=document.createElement('div');
 flow.className='desk-priority ov-flow';
 const stockHead=root.querySelector('#ovCustomize').closest('.ov-heading');
 const orderHead=root.querySelector('#ov-period').closest('.ov-heading');
 const note=orderHead.nextElementSibling;
 const chartClass=root.querySelector('.chart-row')?.className;
 const hero=byId.get('overview')?.node;
 const combined=order.includes('categories')&&order.indexOf('categories')===order.indexOf('overview')+1;
 let previous='',row,stockTitle=false,ordersTitle=false;
 for(const id of order){
  const {node,group}=byId.get(id);
  if(id==='overview'||id==='categories'){
   if(!stockTitle){flow.append(stockHead);stockTitle=true}
   if(id==='categories'){
    if(combined)continue;
    const box=hero.cloneNode(false);
    box.classList.add('ov-category-card');
    box.append(node);flow.append(box);previous='';continue;
   }
  }
  if(group==='orders'&&previous!==group){
   if(!ordersTitle){
    flow.append(orderHead,note);ordersTitle=true;
   }else{
    // Separated order cards should both show the active date range.
    const head=orderHead.cloneNode(true),period=head.querySelector('select');
    period.removeAttribute('id');period.dataset.ovPeriod='';
    period.value=orderHead.querySelector('select').value;
    flow.append(head,note.cloneNode(true));
   }
  }
  if(group){
   if(previous!==group){
    row=document.createElement('div');
    row.className=group==='charts'?chartClass:group==='orders'?'ov-pair':group;
    if(group==='orders'&&!flow.querySelector('#ov-orders'))row.id='ov-orders';
    flow.append(row);
   }
   row.append(node);
  }else flow.append(node);
  previous=group;
 }
 // Keeping this control reachable allows hidden panels to be restored.
 if(!stockTitle)flow.append(stockHead);
 root.replaceChildren(flow);
}
function setupOverviewLayout(root=document.querySelector('.ov-wrap'),button=document.getElementById('ovArrange')){
 if(!root)return;
 const sections=overviewSections(root);
 const saved=deskRead('overview-order',[]);
 const all=overviewOrder(sections.map(s=>s.id),saved);
 const visible=sections.filter(s=>s.visible);
 const ids=visible.map(s=>s.id);
 const order=overviewOrder(ids,all);
 if(order.some((id,i)=>id!==ids[i]))placeOverviewSections(root,sections,order);
 if(button)button.onclick=()=>editOverviewOrder(visible,order,all);
}

function editOverviewOrder(sections,initial,stored,saveOrder=null){
 const dialog=document.createElement('dialog');
 const labels=new Map(sections.map(section=>[section.id,section.label]));
 const natural=sections.map(section=>section.id);
 let draft=initial.slice(),reset=false,drag=null;
 const glyph=paths=>`<svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true">${paths}</svg>`;
 const grip=glyph('<path stroke-width="3.7" d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01"/>');
 const arrow=glyph('<path d="m6 14 6-6 6 6"/>');
 dialog.id='overviewEditor';
 dialog.setAttribute('aria-labelledby','overviewEditorTitle');
 dialog.setAttribute('aria-describedby','overviewHelp');
 dialog.innerHTML=`<div class="oe-head">
   <div><h2 id="overviewEditorTitle">Arrange dashboard</h2><button class="inv-link" type="button" data-oe="reset">Reset order</button></div>
   <p id="overviewHelp">Drag the dotted handles or use the arrows. The first section appears at the top.</p>
  </div>
  <ol class="oe-list" aria-label="Dashboard sections">${draft.map(id=>{
    const label=esc(labels.get(id));
    return `<li data-section="${id}"><span class="oe-grip" aria-hidden="true">${grip}</span>
     <span class="oe-label">${label}</span>
     <button type="button" data-oe="up" aria-label="Move ${label} up">${arrow}</button>
     <button type="button" data-oe="down" aria-label="Move ${label} down">${arrow}</button></li>`;
  }).join('')}</ol>
  <div class="oe-footer">
   <div class="oe-info" role="status">${esc(companyName())} · This browser only</div>
   <div><button type="button" class="secondary" data-oe="cancel">Cancel</button><button type="button" class="primary" data-oe="save">Save order</button></div>
  </div>`;
 const list=dialog.querySelector('.oe-list'),info=dialog.querySelector('.oe-info');
 const items=new Map([...list.children].map(item=>[item.dataset.section,item]));
 function refresh(id){
  for(const [i,key] of draft.entries()){
   const item=items.get(key);
   item.querySelector('[data-oe=up]').setAttribute('aria-disabled',String(i===0));
   item.querySelector('[data-oe=down]').setAttribute('aria-disabled',String(i===draft.length-1));
   item.classList.toggle('oe-last',key===id);
  }
  if(id)info.textContent=labels.get(id)+' · '+(draft.indexOf(id)+1)+' of '+draft.length;
 }
 function move(item,to){
  const id=item.dataset.section,from=draft.indexOf(id);
  if(to===from||to<0||to>=draft.length)return;
  draft=overviewMove(draft,from,to);
  list.insertBefore(item,items.get(draft[to+1])||null);
 }
 function nudge(button,action){
  const item=button.closest('li'),id=item.dataset.section;
  const index=draft.indexOf(id);
  const to={up:index-1,down:index+1,first:0,last:draft.length-1}[action];
  move(item,to);refresh(id);
  button.focus({preventScroll:true});
  item.scrollIntoView({block:'nearest'});
 }

 // Capture on the list, not the moving row, so reparenting cannot break a
 // touch gesture. Only the grip suppresses normal one-finger scrolling.
 function position(){
  const {item,ghost,y,offset}=drag;
  const bounds=list.getBoundingClientRect();
  const top=Math.max(bounds.top,Math.min(y-offset,bounds.bottom-ghost.offsetHeight));
  ghost.style.top=top+'px';
  const middle=top+ghost.offsetHeight/2;
  // Snap to the nearest slot, including the placeholder. Dropping on the
  // upper half of a row below should still land on that row.
  let to=0,best=Infinity;
  for(let i=0;i<list.children.length;i++){
   const rect=list.children[i].getBoundingClientRect();
   const distance=Math.abs(middle-rect.top-rect.height/2);
   if(distance<best){best=distance;to=i}
  }
  move(item,to);
 }
 function autoScroll(){
  const {y}=drag,bounds=list.getBoundingClientRect();
  const edge=Math.min(52,bounds.height/4);
  const distance=y<bounds.top+edge?y-bounds.top-edge:Math.max(0,y-bounds.bottom+edge);
  if(drag.moved&&distance){
   const before=list.scrollTop;
   list.scrollTop+=Math.sign(distance)*Math.min(14,Math.ceil(Math.abs(distance)/3));
   if(before!==list.scrollTop)position();
  }
  drag.frame=requestAnimationFrame(autoScroll);
 }
 function finish(cancelled){
  if(!drag)return;
  const {item,from,ghost,pointer,frame}=drag;
  drag=null;
  cancelAnimationFrame(frame);
  if(cancelled)move(item,from);
  ghost.remove();item.classList.remove('oe-moving');list.classList.remove('oe-drag');
  if(list.hasPointerCapture(pointer))list.releasePointerCapture(pointer);
  refresh(item.dataset.section);
  item.scrollIntoView({block:'nearest'});
 }
 list.onpointerdown=e=>{
  if(drag||!e.isPrimary||e.button!==0||e.target.closest('button'))return;
  const item=e.target.closest('li');
  if(!item||(e.pointerType!=='mouse'&&!e.target.closest('.oe-grip')))return;
  e.preventDefault();
  list.setPointerCapture(e.pointerId);
  const rect=item.getBoundingClientRect(),ghost=item.cloneNode(true);
  ghost.className='oe-ghost';ghost.inert=true;ghost.setAttribute('aria-hidden','true');
  Object.assign(ghost.style,{width:rect.width+'px',left:rect.left+'px',top:rect.top+'px'});
  dialog.append(ghost);
  drag={item,from:draft.indexOf(item.dataset.section),pointer:e.pointerId,ghost,offset:e.clientY-rect.top,y:e.clientY,startY:e.clientY};
  item.classList.add('oe-moving');list.classList.add('oe-drag');
  drag.frame=requestAnimationFrame(autoScroll);
 };
 list.onpointermove=e=>{
  if(drag?.pointer!==e.pointerId)return;
  if(!drag.moved&&Math.abs(e.clientY-drag.startY)<4)return;
  drag.moved=true;drag.y=e.clientY;position();
 };
 list.onpointerup=e=>{
  if(drag?.pointer!==e.pointerId)return;
  if(drag.moved){drag.y=e.clientY;position()}
  finish(false);
 };
 list.onlostpointercapture=list.onpointercancel=e=>{if(drag?.pointer===e.pointerId)finish(true)};
 dialog.oncancel=e=>{if(drag){e.preventDefault();finish(true)}};
 dialog.onclose=()=>{finish(true);dialog.remove()};
 dialog.onkeydown=e=>{
  if(drag||!e.target.closest('li button'))return;
  const action={ArrowUp:'up',ArrowDown:'down',Home:'first',End:'last'}[e.key];
  if(action){e.preventDefault();nudge(e.target.closest('button'),action)}
 };
 dialog.onclick=e=>{
  const button=e.target.closest('[data-oe]');
  if(!button||drag)return;
  const action=button.dataset.oe;
  if(action==='cancel')return dialog.close();
  if(action==='reset'){
   reset=true;draft=natural.slice();
   list.replaceChildren(...draft.map(id=>items.get(id)));
   list.scrollTop=0;refresh();info.textContent='Default order restored. Save to apply.';return;
  }
  if(action==='save'){
   const value=reset&&draft.every((id,i)=>id===natural[i])?[]:mergeOverviewOrder(reset?natural:stored,draft);
   if(!(saveOrder?saveOrder(value):deskSave('overview-order',value))){
    info.textContent='Cannot save the order. Allow storage in this browser and try again.';return;
   }
   dialog.close();render();toast('Dashboard order saved');return;
  }
  nudge(button,action);
 };
 refresh();document.body.append(dialog);dialog.showModal();
}
