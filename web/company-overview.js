'use strict';

// Comparison is read-only. In particular, never activate another workspace
// or use the selected company's supply cache for another company's SKUs.
function spCompanyPanels(){
 if(cloud.role!=='owner')return [];
 return [{id:'companies',label:'Company overview',span:12,html:
  '<div class="sp-companies"><div class="sp-co-head"><span role="status">Loading companies…</span><button type="button" disabled>Refresh comparison</button></div><div class="sp-co-body"></div></div>'}];
}

function spCompanySummary(company,record,now){
 const summary={company,onHand:0,available:0,reserved:0,active:0,low:0,out:0,ship:0,receive:0,holds:0};
 if(record?.demo)return {...summary,excluded:'Sample inventory'};
 const reserved=new Map();
 for(const order of record?.orders||[]){
  if(!outstanding(order))continue;
  if(order.type==='purchase'){summary.receive++;continue}
  if(order.type!=='sales')continue;
  summary.ship++;
  for(const line of order.lines){
   const remaining=Math.max(0,line.qty-(line.fulfilled||0));
   reserved.set(line.sku,(reserved.get(line.sku)||0)+remaining);
  }
 }
 for(const p of record?.products||[]){
  if(p.active===false)continue;
  const held=reserved.get(p.sku)||0,free=Math.max(0,p.stock-held);
  summary.active++;
  summary.onHand+=p.stock;
  summary.reserved+=held;
  summary.available+=free;
  if(!free)summary.out++;
  else if(free<=reorder(p))summary.low++;
 }
 summary.holds=(record?.holds||[]).filter(h=>!h.resolved).length;
 summary.days=spDailySeries(record?.moves||[],7,now);
 return summary;
}

function spCompanyChart(days,limit){
 const x=i=>71+i*72,baseline=151;
 const rules=[0,1,2,3,4].map(j=>{
  const y=baseline-34*j;
  return `<path d="M0 ${y}H546" stroke="currentColor" opacity=".25" stroke-dasharray="${j?'3 4':'none'}"/>`;
 }).join('');
 const labels=days.map((d,i)=>{
  const label=i===days.length-1?'Today':new Date(d.date+'T00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'UTC'});
  return `<text x="${x(i)-14}" y="175" font-size="13" fill="currentColor" text-anchor="middle">${esc(label)}</text>`;
 }).join('');
 const bars=days.map((d,i)=>[d.in,d.out].map((n,j)=>{
  const height=n?Math.max(1,136*n/limit):0;
  return `<rect x="${x(i)+(j?-12:-34)}" y="${baseline-height}" width="18" height="${height}" rx="3" class="sp-co-${j?'out':'in'}"><title>${esc(d.date)} · Stock ${j?'out':'in'} · ${fmt(n)}</title></rect>`;
 }).join('')).join('');
 const summary=days.map(d=>esc(d.date)+', '+fmt(d.in)+' in, '+fmt(d.out)+' out').join('. ');
 return `<div class="sp-co-chart"><div>${[4,3,2,1,0].map(j=>'<span>'+fmt(j*limit/4)+'</span>').join('')}</div>
  <svg viewBox="0 0 546 184" role="img" aria-label="Daily movement in units, IST. ${summary}">${rules+bars+labels}</svg></div>`;
}

function spCompanyComparison(rows){
 const valid=rows.filter(r=>!r.excluded);
 const sum=key=>valid.reduce((n,r)=>n+r[key],0);
 const total=sum('onHand');
 const stocked=valid.filter(r=>r.onHand>0);
 const colors=['#b9f5ce','#e6c992','#abdbfa','#d5bbfa','#ffb89e','#65d4bf'];
 const shares=stocked.map((r,i)=>({color:colors[i%colors.length],name:esc(r.company.name),pct:100*r.onHand/total}));
 const shareBar=shares.length?`<div class="sp-co-bar">${shares.map(s=>`<i style="width:${s.pct}%;background:${s.color}"></i>`).join('')}</div>
  <div class="sp-co-shares">${shares.map(s=>`<span><i style="background:${s.color}"></i>${s.name} <b>${s.pct.toFixed(1)}%</b></span>`).join('')}</div>`:'<div>No active stock on hand</div>';
 const metric=(title,value)=>`<div><span>${title}</span><strong>${fmt(value)}</strong></div>`;
 const hero=valid.length?`<section class="sp-co-total">
  ${metric('Total on hand',total)}${metric('Available',sum('available'))}${metric('Reserved',sum('reserved'))}
  <div class="sp-co-share"><div><b>Share of stock</b><span>${fmt(sum('active'))} active SKUs</span></div>${shareBar}</div></section>`:'';
 const max=valid.reduce((n,r)=>Math.max(n,...r.days.flatMap(d=>[d.in,d.out])),0);
 const step=10**Math.max(0,Math.floor(Math.log10(Math.max(1,max/4))));
 const limit=4*step*Math.max(1,Math.ceil(max/(4*step)));
 const cards=[],notes=[];
 for(const r of rows){
  const name=esc(r.company.name);
  if(r.excluded){
   notes.push(`<span><b>${name}</b> · ${r.excluded}</span>`);
   continue;
  }
  cards.push(`<section class="sp-co-card">
   <div class="sp-co-top"><div class="sp-co-mark">${esc(accountInitials(r.company.name))}</div>
    <div class="sp-co-name"><h3>${name}</h3>${r.active?fmt(r.active)+' active SKUs':'No active inventory'}</div>
    <div class="sp-co-alerts"><span>${fmt(r.low)} low stock</span><span>${fmt(r.out)} out of stock</span></div></div>
   <div class="sp-co-balances">${metric('On hand',r.onHand)}${metric('Available',r.available)}${metric('Reserved',r.reserved)}</div>
   <div class="sp-co-caption"><strong>Stock movement</strong><span>Last 7 days</span><div><i class="sp-co-in"></i>Stock in <i class="sp-co-out"></i>Stock out</div></div>
   ${spCompanyChart(r.days,limit)}
   <div class="sp-co-tasks"><span><b>${fmt(r.ship)}</b> to ship</span><span><b>${fmt(r.receive)}</b> to receive</span><span><b>${fmt(r.holds)}</b> on hold</span></div>
  </section>`);
 }
 return hero+`<div class="sp-co-grid">${cards.join('')}</div>`+(notes.length?`<div class="sp-co-notes">${notes.join('')}</div>`:'');
}

// A live design preview may repaint while a request is still underway. Share
// only the in-flight work for this owner, never cached company responses.
const spCompanyReads=new Map();
async function spReadCompany(company,scope,now){
 if(cloud.role!=='owner'||!scope||scope!==cloud.cacheScope||!accounts.includes(company))throw Error();
 const key=JSON.stringify([scope,company.id]);
 if(spCompanyReads.has(key))return spCompanyReads.get(key);
 const request=(async()=>{
  const options={method:'GET',cache:'no-store'};
  if(typeof AbortSignal!=='undefined'&&AbortSignal.timeout)options.signal=AbortSignal.timeout(20000);
  const response=await fetch('/api/workspace?account='+encodeURIComponent(company.id),options);
  if(!response.ok)throw Error();
  const result=await response.json();
  if(result.role!=='owner'||result.cacheScope!==scope||result.account!==company.id||
     !result.accounts?.some(a=>a.id===company.id)||result.data!==null&&!Array.isArray(result.data?.products))throw Error();
  return spCompanySummary(company,result.data,now);
 })();
 spCompanyReads.set(key,request);
 try{return await request}finally{spCompanyReads.delete(key)}
}

async function spLoadCompanies(root){
 const panel=root.querySelector('.sp-companies');
 if(!panel||!panel.isConnected||panel.closest('[hidden]'))return;
 if(cloud.role!=='owner'||!cloud.cacheScope){panel.remove();return}
 const scope=cloud.cacheScope,now=new Date(),body=panel.querySelector('.sp-co-body');
 const status=panel.querySelector('[role=status]'),button=panel.querySelector('button');
 const refresh=()=>spLoadCompanies(root);
 button.onclick=refresh;
 button.disabled=true;
 status.textContent='Loading companies…';
 const current=()=>panel.isConnected&&button.onclick===refresh&&cloud.role==='owner'&&scope===cloud.cacheScope;
 const list=accounts.slice().sort((a,b)=>Number(a.id==='shared')-Number(b.id==='shared'));
 const rows=[];
 let next=0;
 // Limit concurrent downloads. Keep only per-company aggregates in memory.
 async function read(){
  while(next<list.length&&current()){
   const index=next++,company=list[index];
   try{
    rows[index]=await spReadCompany(company,scope,now);
   }catch{
    rows[index]={company,excluded:'Could not load. Excluded from totals.',failed:true};
   }
  }
 }
 await Promise.all([read(),read(),read()]);
 if(!current())return;
 const missing=rows.filter(r=>r.failed).length;
 const count=rows.filter(r=>!r.excluded).length;
 const time=now.toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'});
 status.textContent=(missing?'Partial results · ':'')+(rows.length?`Saved stock · ${count} ${count===1?'company':'companies'} · ${time} IST`:'No companies available');
 body.innerHTML=spCompanyComparison(rows);
 button.disabled=false;
}
