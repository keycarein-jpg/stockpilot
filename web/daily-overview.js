'use strict';

// Use the same IST calendar as Stock history, independent of the device zone.
// Openings are balances, not receipts. Transfers do not alter company stock.
function spDailySeries(moves,days=7,now=new Date()){
 const day=86400000,offset=19800000;
 const first=Math.floor((now.getTime()+offset)/day)-days+1;
 const rows=Array.from({length:days},(_,i)=>({
  date:new Date((first+i)*day).toISOString().slice(0,10),in:0,out:0
 }));
 for(const m of moves||[]){
  if(!Number.isSafeInteger(m.delta)||!m.delta)continue;
  const row=rows[Math.floor((Date.parse(m.date)+offset)/day)-first];
  if(!row||/^opening stock$|transfer/i.test(m.type))continue;
  if(m.delta>0)row.in+=m.delta;
  else row.out-=m.delta;
 }
 return rows;
}

function spDailyIcon(name){
 const paths={
  onhand:'M2 6.5 12 1l10 5.5v11L12 23 2 17.5z M2 6.5 12 12l10-5.5M12 12v11 M7 4l10 5.5v4',
  available:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M8 12l3 3 5-6',
  in:'M19 5 5 19 M5 6v13h13',out:'M5 19 19 5 M6 5h13v13',
  right:'M3 12h18m-7-7 7 7-7 7',other:'M3 8h17l-4-4 M21 16H4l4 4'
 };
 return '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>';
}

function spDailyLink(page,task,label){
 return pageAllowed(page)?`<button class="spd-link" type="button" data-task="${task}">${label}${spDailyIcon('right')}</button>`:'';
}
function spDailyHeading(label,after=''){
 return `<div class="spd-head"><h2>${label}</h2>${after}</div>`;
}
function spDailySpark(rows,key){
 const values=rows.slice(-7).map(row=>row[key]),max=Math.max(...values,1);
 const points=values.map((n,i)=>[3+13*i,32-27*n/max]);
 const path=points.reduce((line,[x,y],i)=>{
  if(!i)return 'M'+x+' '+y;
  return line+' C'+(x-6.5)+' '+points[i-1][1]+' '+(x-6.5)+' '+y+' '+x+' '+y;
 },'');
 return `<svg class="spd-spark" viewBox="0 0 84 36" role="img" aria-label="Units over seven days, oldest first: ${values.join(', ')}">
 <path d="${path}V36H3Z" fill="currentColor" opacity=".08"/><path d="${path}" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="81" cy="${points.at(-1)[1]}" r="2.6" fill="currentColor"/></svg>`;
}

function spDailyMetrics(s,series){
 const today=series.at(-1);
 const pending=(type,label)=>{
  if(!pageAllowed(type))return 'Units · today (IST)';
  const n=data.orders.filter(o=>o.type===type&&outstanding(o)).length;
  return fmt(n)+' order'+(n===1?'':'s')+' to '+label;
 };
 const cards=[
  ['onhand','On hand',s.onHand,fmt(s.all)+' active SKUs','stock'],
  ['available','Available',s.units,fmt(s.reserved)+' units reserved','stock'],
  ['in','Stock in today',today.in,pending('purchase','receive'),'history'],
  ['out','Stock out today',today.out,pending('sales','ship'),'history']
 ];
 return '<div class="spd-summary"><div class="spd-metrics">'+cards.map(([key,label,count,note,task])=>{
  // Only receipts/issues have real history. Never invent a past reservation trend.
  const graphic=task==='history'?spDailySpark(series,key):'';
  return `<button type="button" class="spd-box spd-metric spd-${key}" data-task="${task}">
   <span class="spd-label"><span class="spd-icon">${spDailyIcon(key)}</span>${label}</span>
   <span class="spd-value"><b>${fmt(count)}</b>${graphic}</span><span class="spd-note">${note}</span></button>`;
 }).join('')+'</div></div>';
}

function spDailyPlot(rows){
 const total=key=>fmt(rows.reduce((sum,r)=>sum+r[key],0));
 const sumIn=total('in'),sumOut=total('out');
 const max=Math.max(...rows.map(r=>Math.max(r.in,r.out)));
 const multiple=Math.pow(10,Math.floor(Math.log10(Math.max(1,max/4))));
 const step=[1,1.25,1.5,2,2.5,3,4,5,6,8,10].map(n=>n*multiple).find(v=>v>=max/4&&Number.isInteger(v));
 const scale=4*step;
 const tick=n=>n>=100000?new Intl.NumberFormat('en-IN',{notation:'compact',maximumFractionDigits:1}).format(n):fmt(n);
 const dates=new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',day:'numeric',month:'short'});
 const label=i=>dates.format(new Date(rows[i].date+'T00:00:00Z'));
 const legend=`<div class="spd-series"><span><i></i>Stock in <b>${sumIn}</b></span><span><i></i>Stock out <b>${sumOut}</b></span><span>Units · IST</span></div>`;
 if(!max)return legend+'<div class="spd-empty">No stock in or out in the last '+rows.length+' days.</div>';
 const ticks=Array.from({length:5},(_,j)=>'<div><span>'+tick((4-j)*step)+'</span></div>').join('');
 const bars=rows.map((row,i)=>{
  const desc=label(i)+' · In '+fmt(row.in)+' · Out '+fmt(row.out);
  const show=i===0||i===rows.length-1||rows.length===7||
   (rows.length===14?i%3===0&&i<12:i%6===0);
  return `<div class="spd-day" aria-label="${desc}" role="img" tabindex="0">
   <i style="height:${100*row.in/scale}%"></i><i style="height:${100*row.out/scale}%"></i>
   ${show?'<span class="spd-date">'+label(i)+'</span>':''}
   <span class="spd-tip" aria-hidden="true">${desc}</span></div>`;
 }).join('');
 return legend+`<div class="spd-graph"><div class="spd-grid" aria-hidden="true">${ticks}</div><div class="spd-bars" data-days="${rows.length}">${bars}</div></div>`;
}
function spDailyMovement(series){
 const days=deskRead('daily-period',7);
 const active=[7,14,30].includes(days)?days:7;
 const menu='<select aria-label="Stock movement period" data-spd-period>'+[7,14,30].map(n=>'<option value="'+n+'" '+(n===active?'selected':'')+'>Last '+n+' days</option>').join('')+'</select>';
 return '<section class="spd-box spd-movement">'+spDailyHeading('Stock movement',menu)+'<div class="spd-plot">'+spDailyPlot(series.slice(-active))+'</div></section>';
}

function spDailyHealth(plan){
 const counts=new Map();
 for(const row of plan)counts.set(row.state,(counts.get(row.state)||0)+1);
 const total=plan.length,healthy=counts.get('Healthy')||0;
 const categories=[['Healthy','Healthy','var(--spd-chart)'],['Due soon','Due soon','#79adf2'],['Low stock','Low stock','#eba43a'],['Out / committed','Out of stock','#ed6171'],['Check sales','Check sales','#8797ad']];
 const slices=[],labels=[];
 let offset=0;
 for(const [key,label,color] of categories){
  const count=counts.get(key)||0;
  if(!count&&key==='Check sales')continue;
  const portion=100*count/(total||1);
  if(count){
   const gap=portion===100?0:Math.min(.5,portion/4);
   slices.push(`<circle cx="90" cy="90" r="76" pathLength="100" stroke="${color}" stroke-dasharray="${portion-gap} 100" stroke-dashoffset="-${offset}" transform="rotate(-90 90 90)"/>`);
   offset+=portion;
  }
  labels.push(`<div><i style="background:${color}"></i>${label}<b>${fmt(count)}</b></div>`);
 }
 const percent=total?fmt(Math.round(healthy*1000/total)/10)+'%':'—';
 return `<section class="spd-box spd-health">${spDailyHeading('Stock health',spDailyLink('alerts','alerts','View alerts'))}
 <div class="spd-note">${fmt(total)} active SKUs</div>
 <div class="spd-health-body"><div class="spd-ring"><svg viewBox="0 0 180 180" fill="none" stroke-width="18" aria-hidden="true">
 <circle cx="90" cy="90" r="76" stroke="var(--sp-border)"/>${slices.join('')}</svg>
 <div><b>${percent}</b>Healthy</div></div><div class="spd-keys">${labels.join('')}</div></div></section>`;
}

function spDailyRestock(plan){
 const alerts=plan.filter(p=>p.state==='Low stock'||p.state==='Out / committed');
 const rows=alerts.sort((a,b)=>a.free-b.free||b.buy-a.buy).slice(0,4);
 const link=alerts.length?spDailyLink('alerts','alerts','View all '+fmt(alerts.length)):'';
 const planning=pageAllowed('monitor');
 const column=planning?'<span title="Suggested buy for 30 days of cover, including open orders">Buy qty</span>':'<span>On hand</span>';
 const table=`<div class="spd-stock-row spd-columns"><span>Product</span><span>Available</span><span>Reorder at</span>${column}<span>Status</span></div>`+
 rows.map(({p,free,threshold,buy,rate})=>{
  const sku=esc(p.sku),name=esc(p.name),qty=fmt(Math.max(0,free));
  const detail=!planning?'On hand '+fmt(p.stock):rate?'Suggested buy '+fmt(buy)+' for 30 days of cover':'Check sales to estimate demand';
  return `<button type="button" class="spd-stock-row ${free<=0?'spd-none':'spd-low'}" data-open-item="${sku}" title="${sku} · ${name}" aria-label="${sku} · ${name} · ${qty} available · Reorder at ${fmt(threshold)} · ${detail}">
   <span class="spd-product"><span class="spd-icon">${spDailyIcon('onhand')}</span><b>${sku}</b><span>${name}</span></span>
   <b>${qty}</b><span>${fmt(threshold)}</span><span title="${detail}">${!planning?fmt(p.stock):rate?fmt(buy):'—'}</span><span class="spd-tag">${free<=0?'Out':'Low'}</span></button>`;
 }).join('');
 return '<section class="spd-box spd-reorder">'+spDailyHeading('Reorder list',link)+(rows.length?table:'<div class="spd-empty">No active SKUs need restocking.</div>')+'</section>';
}
function spDailyRecent(){
 const rows=data.moves.slice(-4).reverse().map(m=>{
  const kind=m.delta>0?'in':m.delta<0?'out':'other';
  const stamp=movementTime(m.date),when=stamp?stamp.slice(11,16)+' IST':'—';
  const date=stamp?stamp.slice(8,10)+'/'+stamp.slice(5,7)+'/'+stamp.slice(0,4):'';
  return `<div class="spd-event spd-${kind}"><span class="spd-icon">${spDailyIcon(kind)}</span>
   <div><b>${esc(m.type)}</b><span>${esc(m.sku)}${m.actor?' · '+esc(m.actor):''}</span></div>
   <div><b>${m.delta>0?'+':''}${fmt(m.delta)}</b><span>${date} · ${when}</span></div></div>`;
 }).join('');
 return '<section class="spd-box spd-activity">'+spDailyHeading('Recent activity',spDailyLink('movements','history','View all'))+(rows||'<div class="spd-empty">No movements recorded yet.</div>')+'</section>';
}

function spDailyPanels(){
 if(!pageAllowed('dashboard'))return [];
 const series=spDailySeries(data.moves,30),plan=stockPlan(data);
 return [
  {id:'metrics',label:'Stock summary',span:12,html:spDailyMetrics(stats(),series)},
  {id:'movement',label:'Stock movement',span:7,html:spDailyMovement(series)},
  {id:'health',label:'Stock health',span:5,html:spDailyHealth(plan)},
  {id:'restock',label:'Reorder list',span:7,html:spDailyRestock(plan)},
  {id:'activity',label:'Recent activity',span:5,html:spDailyRecent()}
 ];
}
function spBindDaily(root){
 const menu=root.querySelector('[data-spd-period]');
 if(!menu)return;
 menu.onchange=()=>{
  const days=Number(menu.value);
  if(![7,14,30].includes(days))return;
  menu.closest('.spd-movement').querySelector('.spd-plot').innerHTML=spDailyPlot(spDailySeries(data.moves,days));
  deskSave('daily-period',days);
 };
}
