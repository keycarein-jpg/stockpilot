// Exercise real dashboard helpers with isolated, synthetic workspace records.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=file=>readFileSync('web/'+file+'.js','utf8');
const data={products:[],moves:[],orders:[]},cloud={role:'owner'},cache={};
const context=vm.createContext({cloud,data,deskRead:(key,def)=>cache[key]??def,deskSave:(key,n)=>cache[key]=n,
 document:{addEventListener(){}},pageAllowed:p=>context.canPage(p)});
const execute=s=>vm.runInContext(s,context);
const base=source('app');
execute(base.slice(0,base.indexOf('const seed=')));
execute(base.slice(base.indexOf('let supplyCache='),base.indexOf('const titles=')));
execute(base.slice(base.indexOf('function movementTime('),base.indexOf('function boxNumbers(')));
execute(source('permissions'));
const work=source('workspace');
execute(work.slice(work.indexOf('function outstanding('),work.indexOf('function orderDateMatches(')));
execute(source('monitor').split('function monitorPage(')[0]);
execute(source('daily-overview'));
const now=new Date('2026-12-31T07:00:00Z');
const moves=[
 {date:'2026-12-30T18:29:59Z',type:'Stock in',delta:3},
 {date:'2026-12-30T18:30:00Z',type:'Stock in',delta:4},
 {date:'2026-12-31T06:33:00Z',type:'Stock out',delta:-6},
 {date:'2026-12-31T06:35:00Z',type:'Customer return',delta:1},
 {date:'2026-12-31T06:35:00Z',type:'Warehouse transfer',delta:0},
 {date:'2026-12-31T06:35:00Z',type:'Opening stock',delta:30},
 {date:'2026-12-31T18:30:00Z',type:'Stock in',delta:17},
 {date:'Invalid',type:'Stock in',delta:19}
];
const rows=context.spDailySeries(moves,7,now);
assert.equal(rows.length,7);
assert.equal(rows[0].date,'2026-12-25');
assert.equal(rows[5].in,3);
assert.equal(rows[6].in,5);
assert.equal(rows[6].out,6);
assert.equal(context.spDailySeries(moves,1,now)[0].out,6);
assert.match(context.spDailyPlot(rows),/31 Dec · In 5 · Out 6/);
assert.match(context.spDailyPlot(context.spDailySeries([],14)),/No stock in or out/);
const panels=()=>Object.fromEntries(context.spDailyPanels().map(p=>[p.id,p.html]));
assert.match(panels().activity,/No movements/);
assert.match(panels().health,/0 active SKUs/);
assert.doesNotMatch(panels().health,/NaN/);

data.products=[{sku:'X"<',name:'A < B',stock:4,stockAlert:2,monthlySales:30},
 {sku:'Y',name:'Good',stock:300,monthlySales:30},{sku:'Z',name:'Inactive',stock:999,active:false},
 {sku:'U',name:'No demand',stock:60}];
cloud.supplyOrders=[{type:'sales',lines:[{sku:'X"<',qty:6,fulfilled:1}]}];
data.orders=[{type:'purchase',lines:[{sku:'X"<',qty:5,fulfilled:2}]}];
data.moves=[{sku:'<sku>',type:'Stock out',actor:'<name>',date:now.toISOString(),delta:-2}];
const before=structuredClone(data);
execute('supplyCache=null');
const panel=panels();
assert.deepEqual(Object.keys(panel),['metrics','movement','health','restock','activity']);
assert.match(panel.metrics,/3 active SKUs/);
assert.match(panel.metrics,/1 order to receive/);
assert.match(panel.metrics,/5 units reserved/);
assert.match(panel.health,/33.3%/);
assert.match(panel.health,/Check sales/);
assert.match(panel.restock,/X&quot;&lt;/);
assert.match(panel.restock,/A &lt; B/);
assert.match(panel.restock,/Suggested buy 40/);
assert.doesNotMatch(panel.restock,/Inactive/);
assert.doesNotMatch(panel.activity,/<name>|<sku>/);
assert.match(panel.activity,/12:30 IST/);
assert.deepEqual(before,data);
const plot={},menu={value:'14',closest:()=>({querySelector:()=>plot})};
context.spBindDaily({querySelector:()=>menu});
menu.onchange();
assert.equal(cache['daily-period'],14);
assert.match(panels().movement,/value="14" selected/);
menu.value='1';
menu.onchange();
assert.equal(cache['daily-period'],14);
cloud.role='manager';cloud.permissions=['dept:general'];
assert.doesNotMatch(panels().metrics,/order to receive/);
assert.doesNotMatch(panels().restock,/Buy qty|Suggested buy/);
cloud.role='viewer';
assert.equal(context.spDailyPanels().length,0);
console.log('Daily dashboard series, empty states, active stock, order visibility and period controls passed.');
