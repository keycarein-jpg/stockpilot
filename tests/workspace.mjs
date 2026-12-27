// Run with node tests/workspace.mjs. No saved accounts or hardware required.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const elements=new Map(),cache=new Map();
function element(selector){
  if(!elements.has(selector))elements.set(selector,{
    style:{},addEventListener(){},setAttribute(){},querySelectorAll:()=>[],dataset:{},showModal(){this.open=true},close(){this.open=false},
    insertAdjacentHTML(){},focus(){},select(){},classList:{toggle(){}},value:''
  });
  return elements.get(selector);
}
const context=vm.createContext({
  crypto,structuredClone,URLSearchParams,console,setTimeout(){},clearTimeout(){},confirm:()=>true,
  document:{querySelector:element,querySelectorAll:()=>[],addEventListener(){},documentElement:{dataset:{},style:{setProperty(){}}}},
  location:{search:''},localStorage:{getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v)},window:{}
});
const run=s=>vm.runInContext(s,context);
for(const [,src] of readFileSync('web/index.html','utf8').matchAll(/<script src="([^"]+)"/g)){
  vm.runInContext(readFileSync('web/'+src,'utf8'),context,{filename:src});
  if(src==='cloud.js')run('initializeCloud=()=>{};storeWorkspace=()=>{};cloud.actorName="Tester";cloud.role="owner"');
}
const snapshot=expr=>JSON.parse(run('JSON.stringify('+expr+')'));

run(`
 const testProduct=(sku,stock,monthlySales=30,extra={})=>({...seed[0],sku,name:'Sample '+sku,asin:'ASIN-'+sku,
   stock,monthlySales,stockAlert:null,lead:3,safety:2,brand:'Auto',warehouseStock:{main:stock},
   barcode:'CODE-'+sku,category:'Devices',lots:[],costPrice:40,...extra});
 const testOrder=(id,type,sku,qty,fulfilled=0,extra={})=>({id,type,warehouseId:'main',contactId:'c',
   contactName:'Sample supplier',date:'2026-05-10',cancelled:false,events:[],
   lines:[{id:'l1',sku,qty,fulfilled,returned:0,price:2,name:'Sample '+sku}],...extra});
 data=normalizeWorkspace({demo:false,
   products:[testProduct('SD-X6',10),testProduct('SD-X5',3,15,{lead:6,safety:0}),testProduct('C30',50),
    testProduct('OFF',0,30,{active:false}),testProduct('NOSALES',20,0)],
   orders:[testOrder('SO-1','sales','SD-X6',10,2),testOrder('SO-2','sales','SD-X5',6),
    testOrder('PO-1','purchase','SD-X6',8,2),testOrder('SO-CANCEL','sales','SD-X6',100,0,{cancelled:true}),
    testOrder('SO-DONE','sales','C30',8,8,{date:'2026-03-01'})],
   moves:[{date:'2026-01-01T00:00:00Z',sku:'SD-X6',type:'Opening stock',delta:10,after:10}],
   contacts:[{id:'c',name:'Supplier One',phone:'9745',type:'Supplier'}],
   holds:[{id:'h1',qty:2,sku:'SD-X6'},{id:'h2',qty:5,resolved:'Released'}]});
 supplyCache=null;cloud.cacheScope='tester';cloud.permissions=[];cloud.revision=5;
 const testNow=new Date('2026-05-10T12:00:00');
 const plan=(sku,days=30)=>stockPlan(data,days).find(r=>r.p.sku===sku);
 const stockTotals=()=>{const s=stats();return [s.all,s.onHand,s.units,s.reserved,s.incoming,s.low,s.out]};
`);

// Never subtract a shortfall on one SKU from available units on another SKU.
const totals=[4,83,72,14,6,1,1];
assert.deepEqual(snapshot('stockTotals()'),totals);
assert.equal(run('status(data.products[0])'),'low');
assert.equal(run('coverage(data.products[0])'),2/30);
assert.deepEqual(snapshot('stockPlan(data).map(r=>r.p.sku).sort()'),['C30','NOSALES','SD-X5','SD-X6']);
assert.deepEqual(snapshot('[plan("SD-X6").threshold,plan("SD-X6").free,plan("SD-X6").incoming,plan("SD-X6").days]'),[5,2,6,2]);
assert.equal(run('plan("SD-X6").buy'),27);
assert.equal(run('plan("SD-X6",60).buy'),57);
assert.equal(run('plan("SD-X5").buy'),21);
assert.equal(run('plan("SD-X5").free'),-3);
assert.equal(run('plan("SD-X5").state'),'Out / committed');
assert.equal(run('plan("NOSALES").state'),'Check sales');
assert.equal(run('plan("NOSALES").buy'),0);
assert.match(run('askStock(data,"Total stock kitna hai?").text'),/On hand 83.*Committed 14.*Free 72.*Incoming 6/);
assert.match(run('askStock(data,"Low stock").text'),/SD-X6/);
assert.doesNotMatch(run('askStock(data,"Out of stock").text'),/OFF/);

// Anonymous supply totals for hidden modules must give identical answers.
const fullPlan=snapshot('stockPlan(data)');
run(`
 const originalOrders=data.orders;
 data.orders=originalOrders.filter(o=>o.type==='purchase');
 cloud.supplyOrders=[{type:'sales',lines:[{sku:'SD-X6',qty:8,fulfilled:0},{sku:'SD-X5',qty:6,fulfilled:0}]}];
`);
assert.deepEqual(snapshot('stockTotals()'),totals);
assert.deepEqual(snapshot('stockPlan(data)'),fullPlan);
run('cloud.supplyOrders=[];data.orders=originalOrders');

// An inventory layout for grouped variants must never hide standalone stock alerts.
run('view="inventory";invPrefs.mode="variants";view="alerts";prepareInventoryContext("all")');
assert.deepEqual(snapshot('inventoryRows().map(p=>p.sku).sort()'),['SD-X5','SD-X6']);
run('prepareInventoryContext("low")');
assert.deepEqual(snapshot('inventoryRows().map(p=>p.sku)'),['SD-X6']);
run('view="dashboard"');
const overview=run('dashboard()');
assert.match(overview,/class="desk-priority"/);
assert.match(overview,/Available stock · 4 active SKUs/);
assert.match(overview,/data-orders-pending="sales"/);
assert.match(overview,/data-orders-pending="purchase"/);
for(const task of ['plus','minus','focus','add'])assert.ok(overview.includes('data-task="'+task+'"'));
assert.equal(run('orderSummary("sales").pending'),2);
assert.equal(run('orderSummary("sales").remaining'),14);
assert.equal(run('orderSummary("sales").count'),3);
assert.equal(run('orderSummary("sales",1,testNow).count'),2);
assert.equal(run('orderDateMatches({date:"2026-05-04"},7,testNow)'),true);
assert.equal(run('orderDateMatches({date:"2026-05-03"},7,testNow)'),false);
assert.equal(run('orderDateMatches({date:"2026-05-11"},7,testNow)'),false);
assert.equal(run('deskSearch("code-sd-x6")[0].sub'),'SD-X6 · 2 available · 10 on hand');
assert.equal(run('deskSearch("SO-1").some(r=>r.task==="order"&&r.ref==="SO-1")'),true);
assert.equal(run('deskSearch("9745").some(r=>r.task==="contact"&&r.ref==="c")'),true);

// Exercise the status and SKU filters on actual order objects. Rows start newest first.
const table=element('#content .tablewrap table'),bar=element('#orderTools');
const rows=snapshot('data.orders.filter(o=>o.type==="sales").reverse().map(o=>o.id)').map(id=>({id,parentElement:{append(){}}}));
const visible=()=>rows.filter(row=>!row.hidden).map(row=>row.id).sort();
table.querySelectorAll=()=>rows;
table.closest=()=>element('order:wrap');
bar.querySelector=k=>element('order:'+k);
bar.querySelectorAll=()=>[element('order:status'),element('order:period')];
bar.remove=()=>{};
run('view="sales";orderView={pending:true,days:0,q:""};orderTools()');
assert.deepEqual(visible(),['SO-1','SO-2']);
element('order:status').value='valid';
element('order:status').onchange();
assert.deepEqual(visible(),['SO-1','SO-2','SO-DONE']);
element('order:input').value='sd-x6';
element('order:input').oninput();
assert.deepEqual(visible(),['SO-1']);
element('order:status').value='';
element('order:status').onchange();
assert.deepEqual(visible(),['SO-1','SO-CANCEL']);
run('view="dashboard";resetOrderView()');

// Notifications and favourites are scoped to the signed-in person and their access.
run(`
 noticeQueue=[{id:'q1',base:cloud.revision}];
 const testNotices=()=>noticeList(stats(),testNow.getTime());
 const noticeTypes=()=>testNotices().map(n=>n.type).sort();
 const lowMarker=()=>noticeMarker(testNotices().find(n=>n.type==='low').id);
`);
assert.deepEqual(snapshot('noticeTypes()'),['aging','approvals','holds','low','out','receive','ship']);
assert.equal(run('cloud.revision++;noticeTypes().includes("approvals")'),false);
run('cloud.revision--');
const marker=run('lowMarker()');
assert.notEqual(run('data.products[0].stock=9;lowMarker()'),marker);
assert.equal(run('data.products[0].stock=10;lowMarker()'),marker);
assert.equal(run('deskSave("age",180);noticeTypes().includes("aging")'),false);
assert.equal(run('deskSave("age",17);deadPeriod()'),90);
run('deskSave("pinned",["scan","inventory","sales","unknown"])');
assert.deepEqual(snapshot('favourites()'),['scan','inventory','sales']);
assert.equal(run('cloud.cacheScope="other";favourites().length'),0);
run('cloud.cacheScope="tester";cloud.role="manager";cloud.department="warehouse";cloud.permissions=["dept:warehouse","module:stock"]');
assert.deepEqual(snapshot('favourites()'),['scan','inventory']);
assert.deepEqual(snapshot('noticeTypes()'),['holds','low','out']);
assert.equal(run('deskSearch("SO-1").some(r=>r.task==="order")'),false);
assert.equal(run('deskSearch("9745").some(r=>r.task==="contact")'),false);
assert.match(run('priorityDashboard(stats())'),/data-task="focus"/);
assert.doesNotMatch(run('priorityDashboard(stats())'),/data-task="(packing|expenses|newso|newpo|add)"/);
run('cloud.department="accounts";cloud.permissions=["dept:accounts","module:reports"]');
assert.doesNotMatch(run('monitorPage()'),/id="plan(Draft|SelectAll)"/);
run('openPlannedOrder([plan("SD-X6")],30)');
assert.equal(element('#toast').textContent,'Purchase access required.');

// Draft suggestions prefill a review form, without saving any order or stock.
run('cloud.role="owner";cloud.department="general";cloud.permissions=[]');
element('#stockAsk').querySelector=()=>element('chat:input');
element('#stockLog').replaceChildren=()=>{};
element('#stockLog').append=()=>{};
context.document.createElement=()=>({});
context.document.querySelectorAll=k=>k==='[data-plan-row]'?
  [...element('#planTable').innerHTML.matchAll(/data-plan-row="(\d+)"/g)].map(m=>({dataset:{planRow:m[1]}})):[];
element('#planDays').value='30';
element('#planFilter').value='Purchase suggestions';
run('setupMonitor()');
assert.match(element('#planBrief').textContent,/2 purchase suggestions · 2 shown/);
assert.equal(element('#planDraft').disabled,true);
element('#planSelectAll').onclick();
assert.equal(element('#planDraft').disabled,false);
assert.match(element('#planDraft').textContent,/\(2\)/);
element('#planSearch').value='SD-X6';
element('#planSearch').oninput();
assert.match(element('#planBrief').textContent,/1 shown/);
assert.equal(element('#planDraft').disabled,true);
element('#planSelectAll').onclick();
assert.match(element('#planDraft').textContent,/\(1\)/);
element('#planSelectAll').onclick();
assert.equal(element('#planDraft').disabled,true);
element('#form').elements={namedItem:k=>element('form:'+k)};
element('#orderLines').querySelectorAll=()=>[0,1].map(i=>({querySelector:k=>element('line'+i+':'+k)}));
const before=snapshot('data');
run('openPlannedOrder([plan("SD-X6"),plan("SD-X5")],30)');
assert.equal(element('#modalTitle').textContent,'Review suggested purchase');
assert.equal(element('#save').textContent,'Create purchase order');
assert.equal(element('form:contact').value,'');
for(const [i,sku,qty] of [[0,'SD-X6',27],[1,'SD-X5',21]]){
  assert.equal(element('line'+i+':[data-order-product]').value,sku);
  assert.equal(element('line'+i+':input[name^="qty_"]').value,qty);
}
assert.deepEqual(snapshot('data'),before);
run('$("#dlg").close();openPlannedOrder([plan("NOSALES")],30)');
assert.match(element('#toast').textContent,/Plan changed/);
assert.equal(element('#dlg').open,false);

// Preview must safely escape sheet text and block a stale confirmation.
element('#deskDialog').querySelector=k=>element('dialog:'+k);
run(`
 deskDialog=$('#deskDialog');
 let applied=0;
 const preview=()=>reviewInventoryFile(['Use <sample>'],[{sku:'A',after:10,delta:-30}],()=>applied++);
 preview();
`);
assert.match(element('#deskDialog').innerHTML,/Use &lt;sample&gt;.*Replace stock totals.*>40<.*>-30<.*>10</);
assert.deepEqual(snapshot('data'),before);
assert.equal(run('cloud.revision++;$("#applyInventoryFile").onclick();applied'),0);
assert.match(element('dialog:[role=alert]').textContent,/Inventory changed/);
assert.equal(run('preview();$("#applyInventoryFile").onclick();applied'),1);
console.log('Dashboard, alerts, permissions, stock planner and import preview tests passed.');
