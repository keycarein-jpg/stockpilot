// Run with node tests/warehouse.mjs. No saved accounts or hardware required.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const elements=new Map();
function element(selector){
  if(!elements.has(selector))elements.set(selector,{
    style:{},addEventListener(){},setAttribute(){},querySelectorAll:()=>[],showModal(){},
    insertAdjacentHTML(){},focus(){},select(){},classList:{toggle(){}},value:selector==='#packOrder'?'0':''
  });
  return elements.get(selector);
}
const context=vm.createContext({
  crypto,structuredClone,URLSearchParams,console,setTimeout(){},clearTimeout(){},confirm:()=>true,
  document:{querySelector:element,querySelectorAll:()=>[],addEventListener(){},documentElement:{dataset:{},style:{setProperty(){}}}},
  location:{search:''},localStorage:{getItem(){return null}},window:{}
});
const run=s=>vm.runInContext(s,context);
for(const [,src] of readFileSync('web/index.html','utf8').matchAll(/<script src="([^"]+)"/g)){
  vm.runInContext(readFileSync('web/'+src,'utf8'),context,{filename:src});
  if(src==='cloud.js')run('initializeCloud=()=>{};storeWorkspace=()=>{};cloud.actorName="Tester";cloud.role="owner"');
}
run(`
 const product={...seed[0],name:'Test',sku:'A',stock:10,warehouseStock:{main:10},barcode:'CODE',lots:[{id:'BX',qty:3,warehouseId:'main',number:'L1',box:'B1',barcode:'BOX',lotBarcode:'LOT'}]};
 const order=(kind,id,n)=>({id,type:kind,warehouseId:'main',contactName:'HZ',contactId:'c',cancelled:false,events:[],lines:[{id:'l1',sku:'A',qty:n,fulfilled:0,returned:0}]});
 const initial={products:[product],orders:[order('purchase','PO-1',5),order('sales','SO-1',3)],moves:[],demo:false};
 const fresh=()=>{data=normalizeWorkspace(structuredClone(initial));bulk.rows=[];bulk.type='Stock in';bulk.reference='';warehouseDraft.po='';warehouseDraft.hold=false;clearWarehouseReads()};
 fresh();
 const frame={};
`);
assert.equal(run("acceptCameraRead(frame,'CODE',100)"),true);
assert.equal(run("acceptCameraRead(frame,'CODE',800)"),false);
assert.equal(run("acceptCameraRead(frame,'',900);acceptCameraRead(frame,'CODE',1000)"),false);
assert.equal(run("acceptCameraRead(frame,'',1100);acceptCameraRead(frame,'',1600);acceptCameraRead(frame,'CODE',1800)"),true);
assert.equal(run("acceptCameraRead(frame,'BOX',1850)"),true);
assert.match(run('whModePage()'),/Undo last scan/);
assert.match(run('bulkScanPage()'),/Warehouse mode/);
assert.equal(run("queueWarehouseScan('A');queueWarehouseScan('CODE');bulkTotals().units"),2);
assert.throws(()=>run("queueWarehouseScan('bad')"),/Unknown/);
assert.equal(run("undoWarehouseScan();bulkTotals().units"),1);
assert.equal(run("undoWarehouseScan();bulk.rows.length"),0);
assert.equal(run("bulk.type='Stock out';queueWarehouseScan('BOX');queueWarehouseScan('BOX');queueWarehouseScan('BOX');bulkTotals().units"),3);
assert.throws(()=>run("queueWarehouseScan('BOX')"),/available/);
assert.equal(run("stageBulkTransaction().staged.products[0].stock"),7);
assert.equal(run("data.products[0].stock"),10);
run("data=stageBulkTransaction().staged;const outId=data.moves.at(-1).moveId");
assert.throws(()=>run("reverseMovement(outId,'   ')"),/reason/);
assert.equal(run("reverseMovement(outId,'Wrong box');data.products[0].lots[0].qty"),3);
assert.equal(run("data.moves.length"),2);
assert.equal(run("data.moves.at(-1).reversalOf===outId&&data.moves.at(-1).actor==='Tester'"),true);
assert.throws(()=>run("reverseMovement(outId,'Again')"),/already reversed/);
assert.equal(run("opsReports(data,0).aging[0][3]"),'No dispatch');
assert.equal(run("movementReverseButton({m:data.moves[0]})").includes('Reversed'),true);
run("fresh();bulk.type='Customer return';warehouseDraft.hold=true;queueWarehouseScan('A');data=stageBulkTransaction().staged");
assert.equal(run("data.products[0].stock"),10);
assert.equal(run("data.moves.at(-1).delta"),0);
assert.equal(run("data.holds[0].qty"),1);
assert.equal(run("resolveHold(data.holds[0].id,true);data.products[0].stock"),11);
assert.throws(()=>run("reverseMovement(data.moves[0].moveId,'Double')"),/resolved/);
run("fresh();bulk.type='Customer return';queueWarehouseScan('A');data=stageBulkTransaction().staged");
assert.equal(run('data.products[0].stock'),11);
assert.equal(run('data.holds'),undefined);
run("fresh();warehouseDraft.po='PO-1';bulk.reference='inv1';queueWarehouseScan('CODE');queueWarehouseScan('BOX');data=stageBulkTransaction().staged");
assert.equal(run('data.orders[0].lines[0].fulfilled'),2);
assert.equal(run('data.products[0].stock'),12);
assert.equal(run('data.orders[0].events.length'),1);
assert.throws(()=>run("planReceipt('A,2','main','INV1')"),/already posted/);
assert.throws(()=>run("planReceipt('A,2','main','PO-1')"),/Select PO/);
assert.throws(()=>run("postReceipt({...planReceipt('A,4','main','INV2'),poId:'PO-1'})"),/still due/);
assert.equal(run("postReceipt({...planReceipt('A,3','main','INV2'),poId:'PO-1'});orderStatus(data.orders[0])"),'Received');
assert.equal(run('data.products[0].stock'),15);
assert.equal(run("reverseMovement(data.moves.at(-1).moveId,'Wrong count');orderStatus(data.orders[0])"),'Partial');
assert.equal(run('data.products[0].stock'),12);
assert.equal(run('data.orders[0].lines[0].fulfilled'),2);
run(`fresh();
 const processOrder=(i,n,ret=false,hold=false,ref='')=>businessTransaction(d=>whOrderProcess(d.orders[i],new Map([['loc_l1','wh:main'],['q_l1',String(n)],['condition_l1',hold?'hold':'restock'],['ref',ref]]),ret));
 processOrder(0,2,false,false,'INV3');
`);
assert.throws(()=>run("processOrder(0,1,false,false,'inv3')"),/already posted/);
assert.equal(run('data.products[0].stock'),12);
assert.throws(()=>run("postReceipt({...planReceipt('A,1','main','INV3'),poId:'PO-1'})"),/already posted/);
run('fresh();processOrder(1,3);processOrder(1,1,true,true)');
assert.equal(run('data.products[0].stock'),7);
assert.equal(run('data.orders[1].lines[0].returned'),1);
assert.throws(()=>run("reverseMovement(data.moves[0].moveId,'Cancel')"),/related return/);
run("reverseMovement(data.moves[1].moveId,'Cancel return');reverseMovement(data.moves[0].moveId,'Cancel shipment')");
assert.equal(run('data.products[0].stock'),10);
assert.equal(run('data.orders[1].lines[0].fulfilled'),0);
assert.equal(run('data.holds[0].resolved'),'Reversed');
run("fresh();opsPacking($('#opsBody'));const submitScan=v=>{$('#packCode').value=v;$('#packForm').onsubmit({preventDefault(){}})};submitScan('A');submitScan('bad')");
assert.match(element('#packMsg').textContent,/1 \/ 3 verified.*kept/);
assert.equal(element('#packShip').disabled,true);
run("$('#packResolved').onclick();submitScan('CODE');submitScan('A')");
assert.equal(element('#packShip').disabled,false);
run("submitScan('A')");
assert.equal(element('#packShip').disabled,true);
assert.match(element('#packMsg').textContent,/3 \/ 3 verified.*excess/);
run("$('#packResolved').onclick();$('#packUndo').onclick()");
assert.match(element('#packMsg').textContent,/2 \/ 3 verified/);
run("fresh();adjust(data.products[0]);submit(new Map([['type','Customer return'],['condition','hold'],['lot','wh:main'],['qty','4']]))");
assert.equal(run('data.holds[0].qty'),4);
assert.equal(run('data.products[0].stock'),10);
run("lotAdjust(data.products[0],data.products[0].lots[0]);submit(new Map([['type','Customer return'],['condition','restock'],['qty','2']]))");
assert.equal(run('data.products[0].lots[0].qty'),5);
run("cloud.role='manager';cloud.permissions=['dept:general','module:stock']");
assert.equal(run("whOpsAccess('packing')||whOpsAccess('valuation')||whOpsAccess('history')"),false);
assert.equal(run("whOpsAccess('holds')"),true);
assert.throws(()=>run('processOrder(1,1)'),/unavailable/);
run("cloud.permissions=['dept:general','module:reports']");
assert.equal(run("whOpsAccess('holds')"),false);
assert.equal(run("whOpsAccess('aging')"),true);
assert.throws(()=>run("queueWarehouseScan('A')"),/unavailable/);
console.log('Warehouse camera guard, scan undo, packing recovery, receipts, inspection, stock reversal and role checks passed');
