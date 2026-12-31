// Run with node tests/dispatch-overview.mjs. Uses only in-memory records.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const app=vm.createContext({
 document:{addEventListener(){}},cloud:{role:'owner'},
 stats:()=>({all:1,onHand:70,reserved:30,units:40,low:0,out:0}),
 movementTime:()=> '2026-12-31 11:15:00',whName:()=> 'Main',
 fmt:String,esc:x=>String(x).replaceAll('<','&lt;').replaceAll('>','&gt;')
});
for(const name of ['permissions','workspace','daily-overview','dispatch-overview']){
 const filename='web/'+name+'.js';
 vm.runInContext(readFileSync(filename,'utf8'),app,{filename});
}
const order=(n,type='sales',qty=8,fulfilled=0)=>({
 id:'ID-'+n,date:'2026-12-'+(10+n),type,contactName:'<Party '+n+'>',
 lines:[{name:'Item',qty,fulfilled,sku:'product-'+n}]
});
const date=new Date().toISOString();
app.data={
 contacts:[],products:[{sku:'X',name:'X Camera'}],
 holds:[{qty:5},{qty:21,resolved:'Released'}],
 orders:[order(5),order(4),order(3),order(2),order(1,'sales',10,4),
  order(6,'purchase',80,71),order(7,'sales',12,12),{...order(8),cancelled:true}],
 moves:[{type:'Opening stock',date,delta:20,sku:'X'},
  {type:'Stock in',date,delta:48,sku:'X',actor:'<Stock>'},
  {type:'Stock out',date,delta:-24,sku:'X'}]
};
app.orderSummary=type=>({pending:app.spDispatchOrders(type).length});
const before=JSON.stringify(app.data),html=()=>app.spDispatchPanels().map(p=>p.html).join('');
assert.equal(app.spDispatchOrders('sales').length,5);
assert.match(html(),/48 units in today/);
assert.match(html(),/24 units out today/);
assert.match(html(),/5 units on hold/);
assert.match(html(),/data-task="packing"/);
assert.match(html(),/4\/10/);
assert.match(html(),/ID-1[\s\S]*ID-4/);
assert.doesNotMatch(html(),/ID-5|ID-6|<Stock>|<Party/);
assert.match(app.spDispatchRows('sales','',1),/ID-5/);
assert.match(app.spDispatchRows('purchase','product-6'),/71\/80/);
assert.match(app.spDispatchRows('purchase','product-3'),/No matches/);
assert.equal(JSON.stringify(app.data),before);

// Exercise per-render handlers without a DOM or website.
const tabs=['sales','purchase'].map(spwTab=>({dataset:{spwTab},setAttribute(){}}));
const search={value:''},table={querySelectorAll:()=>[]},all={dataset:{}};
const queue={querySelectorAll:()=>tabs,querySelector:s=>({
 '[data-spw-search]':search,'.spw-table':table,'.spw-all':all
})[s]};
app.spBindDispatch({querySelector:()=>queue});
table.onclick({target:{closest:()=>({dataset:{spwPage:'1'}})}});
assert.match(table.innerHTML,/ID-5/);
tabs[1].onclick();
assert.match(table.innerHTML,/ID-6/);
assert.equal(all.dataset.task,'receive');
search.value='nothing';search.oninput();
assert.match(table.innerHTML,/No matches/);
tabs[0].onclick();
assert.equal(search.value,'');
assert.equal(all.dataset.task,'ship');
assert.match(table.innerHTML,/ID-1/);

app.cloud={role:'manager',permissions:['dept:warehouse','module:stock']};
assert.doesNotMatch(html(),/Order queue|data-task="packing"|data-task="ship"/);
assert.match(html(),/data-task="plus"/);
app.cloud.permissions=['dept:sales','module:sales'];
assert.doesNotMatch(html(),/data-spw-tab="purchase"|data-task="packing"|data-task="plus"|data-task="holds"/);
assert.match(html(),/ID-1/);
assert.equal(app.spDispatchOrders('purchase').length,0);
app.cloud.permissions=['dept:purchases','module:purchase'];
assert.match(html(),/ID-6/);
assert.doesNotMatch(html(),/ID-1/);
app.cloud.role='viewer';
assert.equal(html(),'');
assert.equal(JSON.stringify(app.data),before);
console.log('Warehouse overview passed: stock, queue, filters, permissions, page controls and read-only rendering.');
