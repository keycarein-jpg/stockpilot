'use strict';

// The catalog contains no inventory snapshots. Preferences use deskKey's
// signed-in user and company scope and never become part of a stock save.
const spDesignCatalog=[
 {id:'classic',key:'',name:'Classic',title:'Business overview',info:'Your original dashboard, with its own order and chart settings.'},
 {id:'daily',key:'A',name:'Daily inventory',title:'Inventory overview',color:'#385FE9',info:'Stock levels, movement, reorder quantities and recent activity.',panels:['metrics','movement','health','restock','activity']},
 {id:'dispatch',key:'B',name:'Warehouse',title:'Warehouse overview',color:'#FFCE44',bg:'#F5F5F1',info:'Scan products, check open orders and process stock.',panels:['dispatchTools','dispatchQueue','dispatchLog']},
 {id:'owner',key:'C',name:'Owner overview',title:'Company overview',color:'#12654E',bg:'#F2F6F3',info:'Compare saved inventory and orders across your companies.',panels:['companies']},
 {id:'night',key:'D',name:'Dark mode',title:'Stock overview',color:'#95ABFF',dark:true,info:'High-contrast charts and stock alerts on a dark background.',panels:['metrics','health','movement','activity','restock']},
 {id:'minimal',key:'E',name:'Minimal',title:'Inventory',color:'#242B36',bg:'#FAFAFB',info:'A quiet view of available stock, alerts and recent updates.',panels:['metrics','restock','activity']},
 {id:'custom',key:'F',name:'Custom',title:'My dashboard',color:'#7754D5',info:'Pick the sections you need, then arrange them in your own order.',panels:['metrics','work','movement','health','restock','activity','dispatchTools','dispatchQueue','orders','brands','planner','companies'],optional:['dispatchTools','dispatchQueue','orders','brands','planner','companies']},
 {id:'planning',key:'G',name:'Restock planner',title:'Replenishment',color:'#B45321',bg:'#FBF7F2',info:'Compare demand, incoming units and suggested buying quantities.',panels:['planner','restock','health','metrics']},
 {id:'orders',key:'H',name:'Order desk',title:'Order desk',color:'#0B797F',bg:'#F1F7F7',info:'Track units still to ship or receive and open individual orders.',panels:['orders','dispatchQueue','activity','work']},
 {id:'brands',key:'I',name:'Brand overview',title:'Stock by brand',color:'#883E78',bg:'#FAF6FA',info:'Find available units and shortages by brand.',panels:['brands','health','movement','metrics']}
];
function spAllowedDesigns(){
 if(!pageAllowed('dashboard'))return [];
 return spDesignCatalog.filter(d=>{
  if(d.id==='owner')return cloud.role==='owner';
  if(d.id==='orders')return pageAllowed('sales')||pageAllowed('purchase');
  if(d.id==='dispatch')return pageAllowed('scan');
  if(d.id==='planning')return pageAllowed('monitor');
  return true;
 });
}
function spPrefs(){
 const raw=deskRead('dashboard-design-v1',{});
 const allowed=spAllowedDesigns();
 const active=allowed.find(d=>d.id===raw?.active)?.id||'classic';
 const prefs={active,styles:{}};
 for(const d of allowed){
  if(!d.panels)continue;
  const item=raw?.styles?.[d.id];
  const visible=Array.isArray(item?.visible)?d.panels.filter(id=>item.visible.includes(id)):[];
  prefs.styles[d.id]={
   visible:visible.length?visible:d.panels.filter(id=>!d.optional?.includes(id)),
   order:overviewOrder(d.panels,item?.order),
   color:validAccent(item?.color)?item.color:d.color,
   font:typeof item?.font==='string'&&Object.hasOwn(storeFonts,item.font)?item.font:'inter'
  };
 }
 return prefs;
}
function spSelected(prefs){
 return spAllowedDesigns().find(d=>d.id===prefs.active)||spDesignCatalog[0];
}
function spTheme(el,design,style){
 const dark=!!design.dark;
 const accent=style.color,colors=appearanceColors(accent,dark);
 const vars={'--sp-accent':accent,'--sp-on-accent':buttonText(accent),
  '--sp-ink':dark?'#F2F5FF':'#182339','--sp-muted':dark?'#B5C1D6':'#606D82',
  '--sp-surface':dark?'#172234':'#FFFFFF','--sp-bg':dark?'#0D1524':design.bg||'#F4F7FC',
  '--sp-border':dark?'#324156':'#DFE6EF','--sp-soft':colors['--action-soft'],
  '--sp-link':colors['--action-ink'],'--sp-font':storeFonts[style.font][1]};
 el.dataset.spDesign=design.id;
 for(const [k,v] of Object.entries(vars))el.style.setProperty(k,v);
}
function spPrepareDashboard(){
 const root=document.documentElement;
 delete root.dataset.spDesign;
 if(view!=='dashboard'||cloud.role==='viewer')return;
 const prefs=spPrefs(),design=spSelected(prefs);
 if(!design.panels)return;
 const style=prefs.styles[design.id];
 // Apply to this page only. render() reapplies workspace settings on navigation.
 applyAppearance({...data.appearance,accent:style.color,font:style.font,mode:design.dark?'dark':'light',backdrop:'auto'});
 spTheme(root,design,style);
}
function spInfoBox(title,content,after=''){
 return `<section class="sp-extra"><div class="sp-extra-head"><h2>${title}</h2>${after}</div>${content}</section>`;
}
function spBrandPanel(){
 const brands=brandSummary(data.products.filter(p=>p.active!==false));
 const total=brands.reduce((sum,r)=>sum+r.stock,0);
 const list=brands.map(b=>`<button type="button" data-brand-open="${esc(b.name)}">
  <span>${esc(b.name)}<small>${fmt(b.skus)} SKUs</small></span>
  <span><i style="width:${100*b.stock/(total||1)}%"></i></span>
  <span>${fmt(b.stock)}<small>available</small></span>
  <span>${fmt(b.low)} low<small>${fmt(b.out)} out</small></span>
 </button>`).join('');
 return spInfoBox('Available stock by brand',list?`<div class="sp-brands">${list}</div>`:'<p>No active products yet.</p>',spDailyLink('inventory','inventory','Inventory'));
}
function spOrderPanel(){
 const groups=['sales','purchase'].filter(pageAllowed).map(type=>{
  const q=orderSummary(type),sell=type==='sales';
  return `<button type="button" data-task="${sell?'ship':'receive'}">
   <span>${deskIcon('orders')}${sell?'To ship':'To receive'} ${deskIcon('right')}</span>
   <strong>${fmt(q.remaining)} <small>units</small></strong>
   <small>${fmt(q.pending)} open ${sell?'sales':'purchase'} orders</small>
  </button>`;
 });
 return groups.length?`<div class="sp-order-group">${groups.join('')}</div>`:'';
}
function spWorkPanel(){
 const s=stats();
 const rows=[['out','Out of stock',s.out],['low','Low stock',s.low]];
 if(pageAllowed('sales'))rows.push(['ship','Orders to ship',orderSummary('sales').pending]);
 if(pageAllowed('purchase'))rows.push(['receive','Orders to receive',orderSummary('purchase').pending]);
 if(pageAllowed('scan'))rows.push(['holds','On hold',(data.holds||[]).filter(h=>!h.resolved).length]);
 return '<div class="sp-work">'+rows.map(([key,name,n])=>`<button type="button" data-task="${key}">${name}<b>${fmt(n)}</b>${deskIcon('right')}</button>`).join('')+'</div>';
}
function spPlanningContent(days){
 const rows=stockPlan(data,days).filter(r=>r.buy>0);
 const items=rows.slice(0,10).map(r=>`<button type="button" data-open-item="${esc(r.p.sku)}">
  <span>${esc(r.p.sku)}<small>${esc(r.p.name)}</small></span>
  <span>${fmt(Math.max(0,r.free))}<small>Available</small></span>
  <span>${fmt(r.incoming)}<small>Incoming</small></span>
  <span>${fmt(r.buy)}<small>Buy qty</small></span></button>`).join('');
 return `<div class="sp-plan-top"><strong>${fmt(rows.reduce((n,r)=>n+r.buy,0))}</strong> suggested units across ${fmt(rows.length)} SKUs</div>
 <p>Based on sales, lead time, safety stock and open orders. Items without sales data are excluded.</p>
 ${items?'<div class="sp-plan-lines">'+items+'</div>':''}${rows.length>10?'<small>Showing the first 10 suggestions.</small>':''}`;
}
function spPlanner(){
 const link=pageAllowed('monitor')?'<button type="button" class="inv-link" data-jump="monitor">Open stock monitor →</button>':'';
 const period='<select aria-label="Target cover" data-sp-cover>'+[30,60,90].map(n=>`<option value="${n}">${n} days of cover</option>`).join('')+'</select>';
 return spInfoBox('Purchase suggestions','<div class="sp-plan-body">'+spPlanningContent(30)+'</div>'+link,period);
}
function spPanels(design){
 const ids=design.panels;
 const all=new Map();
 const include=a=>a.forEach(p=>all.set(p.id,p));
 if(ids.includes('metrics'))include(spDailyPanels());
 else if(ids.includes('activity'))include([{id:'activity',label:'Recent activity',span:5,html:spDailyRecent()}]);
 if(ids.some(k=>k.startsWith('dispatch')))include(spDispatchPanels());
 if(ids.includes('companies'))include(spCompanyPanels());
 for(const [id,label,make] of [['work','Pending work',spWorkPanel],['brands','Stock by brand',spBrandPanel],['orders','Open orders',spOrderPanel],['planner','Purchase suggestions',spPlanner]]){
  if(ids.includes(id)&&(id!=='planner'||pageAllowed('monitor'))){
   const html=make();
   if(html)all.set(id,{id,label,span:12,html});
  }
 }
 if(!pageAllowed('scan'))all.delete('dispatchTools');
 return ids.map(id=>all.get(id)).filter(Boolean);
}
function spVisiblePanels(panels,style){
 const natural=panels.map(p=>p.id);
 const selected=natural.filter(k=>style.visible.includes(k));
 return overviewOrder(selected.length?selected:natural.slice(0,1),style.order);
}
function spDashboardBody(prefs,panels){
 const d=spSelected(prefs),style=prefs.styles[d.id];
 const byId=new Map(panels.map(p=>[p.id,p]));
 const visible=spVisiblePanels(panels,style);
 // Pack each adjacent pair in reading order. An unpaired card gets the full row.
 let result='';
 for(let i=0;i<visible.length;){
  const p=byId.get(visible[i++]),next=byId.get(visible[i]);
  const pair=p.span<12&&next&&next.span<12;
  const first=pair?p.span===next.span?6:p.span:12;
  const piece=(row,w)=>`<div data-sp-panel="${row.id}" style="--span:${w}">${row.html}</div>`;
  result+=piece(p,first);
  if(pair){result+=piece(next,12-first);i++}
 }
 return `<div class="sp-board" data-layout="${d.id}"><div class="sp-grid">${result}</div></div>`;
}
function spDashboard(){
 const prefs=spPrefs(),d=spSelected(prefs);
 return d.panels?spDashboardBody(prefs,spPanels(d)):dashboard();
}
function spDesignSetup(){
 if(view==='settings'&&pageAllowed('dashboard')){
  $('#content').insertAdjacentHTML('afterbegin',`<section class="panel sp-design-settings"><div><h2>Dashboard design</h2><p>${spSelected(spPrefs()).name} · Personal layout for this company on this browser</p></div><button type="button" class="secondary" data-sp-choose>Choose design</button></section>`);
 }
 const arrange=$('#ovArrange');
 if(view!=='dashboard')return;
 const root=$('#content .sp-board');
 arrange.hidden=false;
 if(!root)return;
 const prefs=spPrefs(),d=spSelected(prefs);
 $('#heading').textContent=d.title;
 $('#subtitle').textContent=d.id==='owner'?'All companies':companyName()+' · All warehouses';
 const seen=[...root.querySelectorAll('[data-sp-panel]')].map(n=>n.dataset.spPanel);
 arrange.hidden=seen.length<2;
 arrange.onclick=()=>{
  const items=spPanels(d).filter(p=>seen.includes(p.id));
  const style=prefs.styles[d.id];
  editOverviewOrder(items,seen,style.order,value=>{
   style.order=overviewOrder(d.panels,value);
   return deskSave('dashboard-design-v1',prefs);
  });
 };
 spBindDaily(root);spBindDispatch(root);spLoadCompanies(root);
 const cover=root.querySelector('[data-sp-cover]');
 if(cover)cover.onchange=()=>{root.querySelector('.sp-plan-body').innerHTML=spPlanningContent(Number(cover.value))};
 spNav(d);
}
function spNav(design){
 if(!['owner','dispatch'].includes(design.id))return;
 const nav=document.createElement('div');
 nav.id='sp-navigation';
 nav.setAttribute('role','navigation');nav.setAttribute('aria-label','Dashboard navigation');
 const navBtn=(task,label,icon)=>`<button type="button" data-task="${task}" aria-label="${label}" title="${label}">${deskIcon(icon)}<span>${label}</span></button>`;
 const orders=pageAllowed('sales')||pageAllowed('purchase');
 nav.innerHTML=`<button type="button" data-task="company" class="sp-nav-brand" aria-label="Switch company" title="Switch company"><img src="/stock.svg" width="32" height="32" alt=""><span>${esc(getAppearance(data.appearance).name)}</span></button>`+
  navBtn('dashboard','Overview','home')+navBtn('inventory','Inventory','inventory')+
  (orders?navBtn('order-menu','Orders','orders'):'')+
  (pageAllowed('scan')?navBtn('scan','Scan','scan'):'')+
  (pageAllowed('reports')?navBtn('reports','Reports','star'):'')+
  navBtn('menu','More','more')+(pageAllowed('settings')?navBtn('settings','Settings','settings'):'');
 $('#deskBar').prepend(nav);
}
function spPreviewClassic(host){
 const area=document.createElement('div');
 area.innerHTML=dashboard();
 const root=area.querySelector('.ov-wrap');
 applyOverview(root);
 for(const el of area.querySelectorAll('[data-act=view]'))if(!pageAllowed(el.dataset.val))el.hidden=true;
 if(!pageAllowed('sales')&&!pageAllowed('purchase'))area.querySelector('#ov-period').closest('.ov-heading').hidden=true;
 setupOverviewLayout(root,null);
 const pref=getAppearance(data.appearance);
 host.style.setProperty('--store-font',storeFonts[pref.font][1]);
 for(const [key,value] of Object.entries(appearanceColors(pref.accent,pref.mode==='dark')))host.style.setProperty(key,value);
 host.style.background='var(--bg)';
 // A preview must not shadow any live page controls or submit form values.
 for(const el of area.querySelectorAll('[id],[name]')){el.removeAttribute('id');el.removeAttribute('name')}
 host.replaceChildren(area);
}
function spOpenDesigns(){
 if(!pageAllowed('dashboard')||$('#sp-design-picker'))return;
 const prefs=spPrefs(),designs=spAllowedDesigns(),current=prefs.active;
 const picker=document.createElement('dialog');
 picker.id='sp-design-picker';
 picker.setAttribute('aria-labelledby','sp-design-title');
 picker.innerHTML=`<div class="sp-picker-top"><div><h2 id="sp-design-title">Dashboard design</h2><p>${esc(companyName())} · Only for you on this browser</p></div>
  <button type="button" data-choice="close" class="iconbtn" aria-label="Close preview">×</button></div>
  <div class="sp-picker-center">
   <div class="sp-catalog" aria-label="Available designs">${designs.map(d=>`<button type="button" data-design-id="${d.id}" style="--swatch:${d.color||'#24446e'}"><i aria-hidden="true">${d.key||deskIcon('home')}</i><span>${d.name}</span>${d.id===current?'<b aria-label="Current design">✓</b>':''}</button>`).join('')}</div>
   <div class="sp-review">
    <div class="sp-review-top"><strong>Live preview</strong><p></p></div>
    <div class="sp-review-controls">
     <label>Accent <input type="color" aria-label="Dashboard accent"></label>
     <label>Font <select aria-label="Dashboard font">${Object.entries(storeFonts).map(([key,[label]])=>`<option value="${key}">${esc(label)}</option>`).join('')}</select></label>
     <button type="button" data-choice="panels" class="secondary" aria-expanded="false" aria-controls="sp-visibility">Show / hide</button>
     <button type="button" data-choice="preset" class="inv-link">Reset layout</button>
    </div>
    <div id="sp-visibility" hidden></div>
    <div class="sp-viewbox" tabindex="0" aria-label="Preview of selected dashboard"><div class="sp-proof" inert></div></div>
   </div>
  </div>
  <div class="sp-picker-foot"><button type="button" class="inv-link" data-choice="classic">Reset to default</button>
   <span role="status"></span><button type="button" class="secondary" data-choice="close">Cancel</button>
   <button type="button" class="primary" data-choice="apply">Apply design</button></div>`;
 const get=s=>picker.querySelector(s);
 const controls=get('.sp-review-controls'),color=get('[type=color]'),font=get('select'),proof=get('.sp-proof'),fields=get('#sp-visibility');
 const status=get('.sp-picker-foot span'),toggle=get('[data-choice=panels]');
 let panels=[];
 function showFields(open){
  toggle.setAttribute('aria-expanded',String(open));
  fields.hidden=!open;
 }
 function preview(){
  const d=spSelected(prefs);
  status.textContent='';
  if(!d.panels){
   proof.removeAttribute('style');delete proof.dataset.spDesign;
   spPreviewClassic(proof);
  }else{
   const style=prefs.styles[d.id];
   proof.removeAttribute('style');
   spTheme(proof,d,style);
   proof.innerHTML=spDashboardBody(prefs,panels);
   spLoadCompanies(proof);
  }
  get('.sp-viewbox').scrollTop=0;
 }
 function choose(id){
  const d=designs.find(d=>d.id===id);
  if(!d)return;
  prefs.active=d.id;
  for(const btn of picker.querySelectorAll('[data-design-id]'))btn.setAttribute('aria-pressed',String(btn.dataset.designId===d.id));
  get('.sp-review-top p').textContent=d.info;
  controls.hidden=!d.panels;
  showFields(false);fields.replaceChildren();
  if(d.panels){
   const style=prefs.styles[d.id];
   color.value=style.color;font.value=style.font;
   panels=spPanels(d);
   const visible=spVisiblePanels(panels,style);
   toggle.hidden=panels.length<2;
   fields.innerHTML=panels.map(p=>`<label><input type="checkbox" value="${p.id}" ${visible.includes(p.id)?'checked':''}>${esc(p.label)}</label>`).join('');
  }
  preview();
 }
 fields.onchange=e=>{
  const keys=[...fields.querySelectorAll('input:checked')].map(input=>input.value);
  if(!keys.length){e.target.checked=true;status.textContent='Keep at least one section visible.';return}
  prefs.styles[prefs.active].visible=keys;preview();
 };
 color.oninput=()=>{const style=prefs.styles[prefs.active];style.color=color.value;spTheme(proof,spSelected(prefs),style)};
 font.onchange=()=>{const style=prefs.styles[prefs.active];style.font=font.value;spTheme(proof,spSelected(prefs),style)};
 picker.onclick=e=>{
  const btn=e.target.closest('button');
  if(!btn)return;
  if(btn.dataset.designId)return choose(btn.dataset.designId);
  switch(btn.dataset.choice){
   case 'close':return picker.close();
   case 'classic':choose('classic');get('[data-design-id=classic]').scrollIntoView({block:'nearest',inline:'nearest'});return;
   case 'preset':{
    const d=spSelected(prefs);
    prefs.styles[d.id]={order:[...d.panels],visible:d.panels.filter(k=>!d.optional?.includes(k)),color:d.color,font:'inter'};
    choose(d.id);return;
   }
   case 'panels':showFields(fields.hidden);return;
   case 'apply':{
    if(!deskSave('dashboard-design-v1',prefs)){status.textContent='Allow browser storage and try again.';return}
    picker.close();
    if(view==='settings'){
     // Keep any unsaved company appearance or employee form intact.
     $('.sp-design-settings p').textContent=spSelected(prefs).name+' · Personal layout for this company on this browser';
     toast('Dashboard design saved. Open Overview to see it.');
    }else{
     render();window.scrollTo(0,0);toast(spSelected(prefs).name+' applied');
    }
    return;
   }
  }
 };
 picker.onclose=()=>picker.remove();
 document.body.append(picker);
 picker.showModal();
 choose(current);
 const selected=get('[aria-pressed=true]');
 selected?.focus({preventScroll:true});selected?.scrollIntoView({block:'nearest',inline:'nearest'});
}
document.addEventListener('click',e=>{
 if(e.target.closest?.('[data-sp-choose]'))spOpenDesigns();
});
