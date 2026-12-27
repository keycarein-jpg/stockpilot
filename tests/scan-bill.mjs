// Exercise the full browser script order with a fake scanner, clock and rear camera.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const ui=new Map(),timers=new Set(),events={},errors=[];
const el=id=>{
 if(!ui.has(id))ui.set(id,{id:id.slice(1),value:'',style:{},classList:{toggle(){}},dataset:{},isConnected:true,
  addEventListener(){},setAttribute(){},focus(){},select(){},getClientRects:()=>[{}],
  querySelector:el,querySelectorAll:()=>[],closest:()=>null,insertAdjacentHTML(){}});
 return ui.get(id);
};
ui.set('dialog[open]',null);
const ctx=vm.createContext({crypto,structuredClone,URLSearchParams,console,confirm:()=>true,window:{},
 setTimeout(fn){timers.add(fn);return fn},clearTimeout(fn){timers.delete(fn)},
 location:{search:''},localStorage:{getItem:()=>null},
 document:{querySelector:el,querySelectorAll:()=>[],documentElement:{dataset:{},style:{setProperty(){}}},
  addEventListener(type,fn){(events[type]??=[]).push(fn)}}
});
const run=s=>vm.runInContext(s,ctx);
for(const [,src] of readFileSync('web/index.html','utf8').matchAll(/<script src="([^"]+)"/g)){
 vm.runInContext(readFileSync('web/'+src,'utf8'),ctx,{filename:src});
 if(src==='cloud.js')run('initializeCloud=()=>{};cloud.role="owner"');
}
run(`view='scan';bulk.type='Stock out';
 const a={...seed[0],sku:'SD-A',name:'A & B',salePrice:9.99,costPrice:5.55,stock:10,warehouseStock:{main:10},barcode:'0001',lots:[{id:'B1',qty:2,warehouseId:'main',number:'LOT',box:'Box 1',barcode:'BOX1',lotBarcode:'LOT1'}]};
 const b={...structuredClone(a),name:'Second',sku:'SD-B',salePrice:25,barcode:'0002',lots:[]};
 data=normalizeWorkspace({products:[a,b],moves:[],orders:[],demo:false});
 const original=JSON.stringify(data);`);
const field=el('#scanCode');
function submit(code,key='Enter'){
 field.value=code;
 for(const event of events.keydown)event({target:field,key,preventDefault(){}});
}
function burst(sku){
 field.value='';
 for(const ch of sku){
  field.value+=ch;
  for(const event of events.input)event({target:field,data:ch,inputType:'insertText'});
 }
}
async function tick(){for(const timer of [...timers]){timers.delete(timer);await timer()}}
burst('0001');submit('0001');await tick();
assert.equal(run('scanBill().units'),1,'Enter cancels the idle callback');
submit('SD-A','Tab');submit('0002');burst('0001');await tick();
assert.equal(run("scanBill().items.map(x=>x.sku+' '+x.qty).join(',')"),'SD-A 3,SD-B 1');
assert.equal(run('scanBill().paise'),5497);
assert.match(el('#scanBill').innerHTML,/A &amp; B/);
assert.match(el('#scanBill').innerHTML,/Qty 3/);
submit('invalid');
assert.equal(run('scanBill().units'),4);
assert.match(el('#scanResult').innerHTML,/Unknown barcode/);
submit('BOX1');
assert.equal(run('scanBill().items.length'),2);
assert.equal(run('scanBill().items[0].qty'),4);
assert.equal(run('bulk.rows.length'),3,'boxes stay separate for stock');
run('undoWarehouseScan()');
assert.equal(run('scanBill().units'),4);
assert.ok(run('JSON.stringify(data)===original'),'scanning never posts a movement');
assert.equal(run('stageBulkTransaction().staged.products[0].stock'),7);
assert.equal(run('data.products[0].stock'),10);
assert.equal(run("bulk.type='Stock in';scanBill().items.find(l=>l.sku==='SD-A').rate"),555);
assert.equal(run("bulk.type='Customer return';scanBill().items.find(l=>l.sku==='SD-A').rate"),999);
assert.match(run('a.salePrice=0;b.salePrice=0;billMarkup(scanBill())'),/Rate missing/);
run('bulk.rows=[];clearWarehouseReads()');
let stopped=0,payload='0001',now=0;
const video=Object.assign(el('video'),{readyState:4,videoWidth:1080,videoHeight:1920,clientWidth:300,clientHeight:150,play:async()=>{}});
const track={stop(){stopped++}};
ctx.document.createElement=()=>({getContext:()=>({drawImage(){},getImageData:()=>({data:[]})})});
ctx.document.querySelectorAll=s=>s.includes('cameraArea')?[el('#cameraArea')]:[];
ctx.navigator={mediaDevices:{getUserMedia:async()=>({active:true,getTracks:()=>[track],getVideoTracks:()=>[track]})}};
ctx.stockPilotReadCode=()=>payload;ctx.clock=()=>now;ctx.report=e=>errors.push(e);
run('Date.now=clock');
await run('startCamera(null,report)');
assert.equal(run('scanBill().units'),1);
now=1000;await tick();assert.equal(run('scanBill().units'),1,'stationary label counted only once');
payload='';now=1100;await tick();now=1700;await tick();
payload='0001';now=1800;await tick();assert.equal(run('scanBill().items[0].qty'),2);
payload='0002';now=2000;await tick();assert.equal(run('scanBill().items.length'),2);
run('stopCamera()');await tick();
assert.equal(stopped,1);assert.equal(video.srcObject,null);
assert.equal(timers.size,0);
let resolve;
ctx.window.BarcodeDetector=class{detect(){return new Promise(ok=>{resolve=ok})}};
await run('startCamera(null,report)');run('stopCamera()');
resolve([{rawValue:'0002'}]);await tick();
assert.equal(run('scanBill().units'),3,'a late frame cannot change the bill');
assert.deepEqual(errors,[]);
console.log('Scan bill, USB Enter, Tab, idle, same SKU, separate boxes, undo, camera hold/re-arm and stop passed.');
