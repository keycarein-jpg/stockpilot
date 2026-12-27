import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import vm from 'node:vm';
import worker from '../worker/index.js';

// Use the real routes and D1 schema, with an ephemeral signed-in test identity.
const sql=new DatabaseSync(':memory:');
for(const file of readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())sql.exec(readFileSync('drizzle/'+file,'utf8'));
const DB={prepare(s){
 const st=sql.prepare(s);
 return {bind:(...args)=>({run:()=>({meta:st.run(...args)}),first:()=>st.get(...args),all:()=>({results:st.all(...args)})})};
}};
async function call(user,path,method='GET',body,status=200){
 const r=await worker.fetch(new Request('https://local.test/api/'+path,{method,headers:{'oai-authenticated-user-id':user,'X-StockPilot':'1'},body:JSON.stringify(body)}),
  {DB,STOCK_OWNER:'owner',STOCK_TRUST_PLATFORM:'true'});
 const value=await r.json();
 assert.equal(r.status,status,method+' '+path+' '+JSON.stringify(value));
 return value;
}
const product={sku:'X',name:'Sample',stock:12,lots:[],warehouseStock:{main:12},barcode:'ZZ',costPrice:12};
const order=(type,id,qty)=>({type,id,lines:[{sku:'X',qty,fulfilled:1,price:18}],contactName:'Private partner',notes:'Internal'});
const expense={id:'x',name:'Paper',notes:'Financial details',paise:1000,category:'Other',method:'UPI',date:'2026-01-01'};
const original={products:[product],warehouses:[{id:'main'}],moves:[{sku:'X',delta:12}],expenses:[expense],transfers:[],
 contacts:[{id:'supplier',type:'Supplier',phone:'private',name:'Vendor'},{id:'client',type:'Customer',email:'buyer@example.com',name:'Buyer'}],
 orders:[order('sales','SO1',4),order('purchase','PO1',2),order('sales','SO2',5),{...order('sales','SO3',6),cancelled:true}]};
await call('owner','workspace','PUT',{revision:0,data:original});
const opt={name:'Staff',email:'staff@example.com',companies:['shared'],role:'manager'};
for(const bad of [['module:stock'],['dept:sales','module:bad'],['dept:sales','dept:general'],['dept:general','images']]){
 await call('owner','team','POST',{...opt,permissions:bad},400);
}
await call('owner','team','POST',{...opt,role:'viewer',permissions:['dept:general']},400);
const {code}=await call('owner','team','POST',{...opt,permissions:['dept:warehouse','module:stock']});
await call('staff','team','POST',{code});
const member=(await call('owner','team')).members[0];
const set=(...grants)=>call('owner','team','PUT',{...opt,id:member.id,permissions:['dept:general',...grants.map(k=>'module:'+k)]});
const read=()=>call('staff','workspace');
const put=async(change,status=200)=>{
 const {revision,data}=await read();change(data);
 return call('staff','workspace','PUT',{revision,data},status);
};
const first=await read();
assert.equal(first.actorName,'Staff');
for(const field of ['expenses','contacts','orders'])assert.deepEqual(first.data[field],[]);
assert.deepEqual(first.supplyOrders,[{type:'sales',lines:[{sku:'X',qty:7,fulfilled:0}]},{type:'purchase',lines:[{sku:'X',qty:1,fulfilled:0}]}]);
assert.doesNotMatch(JSON.stringify(first),/Internal|Financial details|Private partner|buyer@example/);
await call('staff','workspace?account=keyzone','GET',undefined,403);
await call('staff','images','POST',{},403);
for(const attempt of [d=>d.expenses.push(expense),d=>d.contacts.push(original.contacts[0]),d=>d.orders.push(original.orders[0]),
 d=>d.products[0].name='Changed',d=>d.products[0].costPrice=0,d=>d.products[0].image='/sample',
 d=>d.appearance={name:'No'},d=>d.products=[],d=>d.moves.shift(),d=>d.warehouses.push({id:'other'}),d=>d.unrecognized=[]]){
 await put(attempt,403);
}
const increase=d=>{
 const item=d.products[0];item.stock++;item.warehouseStock.main++;
 d.moves.push({sku:'X',delta:1,after:item.stock});
};
await put(increase);
assert.equal((await read()).data.products[0].stock,13);
const getOwner=async()=> (await call('owner','workspace')).data;
const updated=await getOwner();
for(const k of ['expenses','orders','contacts'])assert.deepEqual(updated[k],original[k]);
await set('purchase');
const restricted=(await read()).data;
assert.deepEqual(restricted.orders,[original.orders[1]]);
assert.deepEqual(restricted.contacts,[{id:'supplier',type:'Supplier',name:'Vendor'}]);
await put(increase,403);
await put(d=>d.orders[0].lines[0].fulfilled++,403);
await put(d=>d.orders.push({...order('purchase','PO2',3)}),403);
await put(d=>d.orders.push({type:'purchase',id:'SO1',lines:[]}),403);
await put(d=>d.orders.push({type:'purchase',id:'PO2',lines:[{sku:'X',qty:1,fulfilled:0}]}));
assert.equal((await getOwner()).orders.length,5);
await set('expenses','reports');
await put(d=>d.expenses[0].paise=3500);
assert.equal((await getOwner()).expenses[0].paise,3500);
await put(increase,403);
await set('stock','products');
await put(d=>d.products=[],403);
await put(d=>d.products[0].name='Edited');
await call('owner','operations','POST',{action:'policy',target:true});
assert.equal((await put(increase)).queued,true);
const getQueue=async()=> (await call('owner','operations')).queue;
const proposal=(await getQueue())[0];
await call('owner','operations','POST',{action:'approve',revision:proposal.base,target:proposal.id});
assert.equal((await read()).data.products[0].stock,14);
assert.equal((await getOwner()).orders.length,5);
assert.equal((await getOwner()).expenses[0].paise,3500);
assert.equal((await getOwner()).contacts[0].phone,'private');
await call('owner','operations','POST',{action:'approve',revision:proposal.base,target:proposal.id},409);
await put(increase);
const next=(await getQueue()).find(p=>p.id!==proposal.id);
await set('reports');
assert.deepEqual(await getQueue(),[]);
await call('owner','operations','POST',{action:'approve',revision:next.base,target:next.id},409);
await put(increase,403);
await call('owner','team','PUT',{...opt,id:member.id,role:'viewer',permissions:['barcode']});
const viewer=await read();
assert.equal(viewer.data.products[0].barcode,'ZZ');
assert.equal(viewer.data.products[0].costPrice,undefined);
assert.deepEqual(viewer.data.moves,[]);
assert.equal(viewer.data.orders,undefined);
assert.equal(viewer.data.contacts,undefined);
assert.equal(viewer.data.expenses,undefined);
assert.deepEqual(viewer.supplyOrders,[{type:'sales',lines:[{sku:'X',qty:7,fulfilled:0}]},{type:'purchase',lines:[{sku:'X',qty:2,fulfilled:0}]}]);
assert.doesNotMatch(JSON.stringify(viewer),/Internal|Financial details|Private partner|buyer@example|SO1|PO1/);
const context=vm.createContext({cloud:{role:'manager',permissions:first.permissions}});
vm.runInContext(readFileSync('web/permissions.js','utf8'),context);
assert.equal(context.canPage('inventory'),true);
assert.equal(context.canPage('packing'),false);
assert.equal(context.canPage('scan'),true);
assert.equal(context.canPage('settings'),false);
assert.equal(context.canAction('products'),false);
assert.equal(context.staffDepartment(first.permissions),'warehouse');
context.cloud.permissions.push('module:sales');
assert.equal(context.canPage('packing'),true);
context.cloud.permissions=[];
assert.equal(context.canPage('expenses'),true);
assert.equal(context.canAction('images'),false);
context.cloud.role='viewer';
assert.equal(context.canPage('sales'),false);
assert.equal(context.canAction('products'),false);
context.cloud.role='owner';
assert.equal(context.canPage('settings'),true);
console.log('Module access, scoped reads, preserved orders, approval review and navigation passed.');
