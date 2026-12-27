// Exercise phone-specific markup and order totals with in-memory business records.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const contacts=[{id:'supplier',type:'Supplier',name:'A&B',phone:'+91 (90000) 12345',email:'sample@example.test',gstin:'TEST-01'},
 {id:'customer',type:'Customer',name:'Client',phone:'123"><img src=x>'}];
const order=(id,type)=>({id,type,date:'2026-12-20',contactName:'A&B',warehouseId:'main',events:[],
 lines:[{id:'line1',name:'Item',sku:'TEST',price:19.99,qty:5,fulfilled:2,returned:1}]});
const data={warehouses:[{id:'main',name:'Main'}],products:[{name:'Item',sku:'TEST',lots:[],stock:20,warehouseStock:{main:20},salePrice:19.99,costPrice:6.5},
 {name:'Archived',sku:'OLD',active:false}],contacts,orders:[order('SO-1','sales'),order('PO-1','purchase')]};
const controls=new Map(),rows=contacts.map(()=>({})),lines=[],listeners={};
const el=k=>{
 if(!controls.has(k))controls.set(k,{});
 return controls.get(k);
};
let modalBody='',stock=true;
const context=vm.createContext({
 data,document:{
  addEventListener(name,fn){(listeners[name]??=[]).push(fn)},
  querySelectorAll:key=>key==='.contact-list tbody tr'?rows:lines,querySelector:el
 },$:el,stat:()=>'',modal:(_,html)=>{modalBody=html},
 esc:t=>String(t??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),
 fmt:String,whAllowed:key=>key!=='stock'||stock,whPage:()=>true
});
const run=s=>vm.runInContext(s,context);
run(readFileSync('web/business.js','utf8'));
const before=JSON.stringify(data);
const markup=run('contactPage()');
assert.match(markup,/href="tel:\+919000012345"/);
assert.doesNotMatch(markup,/<img|href="tel:123"/);
assert.match(markup,/A&amp;B/);
run('contactModal()');
assert.match(modalBody,/type="tel"/);
for(const [query,expected] of [['9000012345',[false,true]],['test-01',[false,true]],['Client',[true,false]],['zzz',[true,true]],['',[false,false]]]){
 for(const fn of listeners.input)fn({target:{id:'contactLookup',value:query}});
 assert.deepEqual(rows.map(c=>c.hidden),expected);
}
for(const kind of ['sales','purchase']){
 const html=run('orderPage("'+kind+'")');
 assert.match(html,/biz-table order-list/);
 assert.match(html,/data-business="order-fulfill"/);
 assert.match(html,kind==='sales'?/>Ship</:/>Receive</);
 stock=false;
 assert.doesNotMatch(run('orderPage("'+kind+'")'),/data-business="order-(fulfill|return)"/);
 stock=true;
 run('orderModal("'+kind+'")');
 assert.match(modalBody,/order-entry/);
 assert.match(modalBody,/inputmode="decimal"/);
 assert.match(modalBody,/inputmode="numeric"/);
 assert.match(modalBody,/id="orderTotal"/);
 assert.doesNotMatch(modalBody,/value="OLD"/);
}
run('orderDetail(data.orders[0])');
assert.match(modalBody,/data-label="Processed">2/);
assert.match(modalBody,/data-label="Returned">1/);
run('fulfillModal(data.orders[0])');
assert.match(modalBody,/data-label="Remaining">3/);
assert.match(modalBody,/max="3"/);
run('fulfillModal(data.orders[0],true)');
assert.match(modalBody,/data-label="Remaining">1/);
assert.match(modalBody,/data-label="Condition"/);
const field=value=>({value,validity:{valid:true}});
function inputRow(sku,qty,price){
 const values={'[data-order-product]':field(sku),'input[name^=qty_]':field(qty),'[data-price]':field(price)};
 return {querySelector:key=>values[key]};
}
lines.push(inputRow('TEST','3','19.99'),inputRow('TEST','2','6.50'),inputRow('','1','0'));
run('refreshOrderTotal()');
assert.equal(el('#orderTotal').textContent,'5 units · ₹72.97');
lines[0].querySelector('[data-price]').validity.valid=false;
for(const fn of listeners.input)fn({target:{dataset:{price:'1'}}});
assert.equal(el('#orderTotal').textContent,'Check quantities and rates');
lines.shift();
run('refreshOrderTotal()');
assert.equal(el('#orderTotal').textContent,'2 units · ₹13.00');
assert.equal(JSON.stringify(data),before);
console.log('Phone order forms, status actions, quantity limits, totals, contact matching and dial links passed.');
