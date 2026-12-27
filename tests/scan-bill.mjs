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
// Read-only enquiries (including a lot and a box) must not touch a bill in progress.
const draft=run('JSON.stringify([bulk.rows,warehouseDraft])');
assert.equal(run("stockLookup('0001').p.sku"),'SD-A');
assert.equal(run("stockLookup(' SD-B ').p.sku"),'SD-B');
assert.equal(run("stockLookup('LOT1').count"),2);
assert.equal(run("stockLookup('BOX1').label"),'Box 1 · Main Warehouse');
assert.match(run("lookupResultHTML(stockLookup('0001'))"),/A &amp; B/);
assert.match(run("lookupResultHTML(stockLookup('<bad>'))"),/&lt;bad&gt;/);
assert.match(run("b.barcode='0001';stockLookup('0001').error"),/Multiple matches/);
run("b.barcode='0002'");
assert.equal(run('JSON.stringify([bulk.rows,warehouseDraft])'),draft);
assert.ok(run('JSON.stringify(data)===original'));
assert.match(el('#scanBill').innerHTML,/A &amp; B/);
assert.match(el('#scanBill').innerHTML,/Qty 3/);
submit('invalid');
assert.equal(run('scanBill().units'),4);
assert.match(el('#scanResult').innerHTML,/Unknown barcode/);
submit('BOX1');
assert.equal(run('scanBill().items.length'),2);
assert.equal(run('scanBill().items[0].qty'),4);
assert.equal(run('bulk.rows.length'),3,'boxes stay separate for stock');
assert.match(el('#scanBill').innerHTML,/Review bill/);
assert.doesNotMatch(run('billMarkup(scanBill(),true)'),/reviewDraft/);
assert.match(run('reviewLine(bulk.rows.at(-1))'),/Main Warehouse · LOT \/ Box 1/);
assert.match(run('reviewLine(bulk.rows[0])'),/Main Warehouse · Unboxed/);
assert.match(run('reviewLine(bulk.rows[0])'),/A &amp; B/);
run('undoWarehouseScan()');
assert.equal(run('scanBill().units'),4);
assert.ok(run('JSON.stringify(data)===original'),'scanning never posts a movement');
assert.equal(run('stageBulkTransaction().staged.products[0].stock'),7);
assert.equal(run('data.products[0].stock'),10);
// Phone review keeps its quantity controls on the correct box. Filtering
// or invalid inputs cannot submit, and a cancelled final prompt writes nothing.
{
 const draft=run('structuredClone(bulk.rows)');
 run(`queueWarehouseScan('BOX1');
  for(let i=0;i<3;i++){
   const item={...structuredClone(b),sku:'EXTRA-'+i,barcode:'BAR-'+i};
   data.products.push(item);queueWarehouseScan(item.sku);
  }`);
 const lines=run('[...bulk.rows].reverse()').map(row=>{
  const input={value:String(row.qty),get valueAsNumber(){return Number(this.value)},setAttribute(k,v){this[k]=v}};
  const steps=[{dataset:{step:'-1'}},{dataset:{step:'1'}}];
  const fields={input,b:{},span:{textContent:row.sku},'[data-step="-1"]':steps[0]};
  return {input,steps,row,querySelector:k=>fields[k],querySelectorAll:()=>steps};
 });
 const list={querySelectorAll:()=>lines,querySelector:q=>q==='p'?{}:lines.find(x=>x.input['aria-invalid']==='true')};
 const dlg=Object.assign(el('#dialog'),{showModal(){this.open=true},close(){this.open=false;this.onclose()},remove(){}});
 ctx.document.createElement=()=>dlg;ctx.document.body={append(){}};
 ui.set('.review-list',list);
 let confirmations=0;
 ctx.confirm=()=>{confirmations++;return false};
 run('openBillReview()');
 assert.match(dlg.innerHTML,/Review stock out/);
 assert.match(dlg.innerHTML,/Confirm stock out/);
 const post=el('.review-end .primary'),search=el('[type=search]');
 search.value='EXTRA-2';search.oninput();post.onclick();
 assert.equal(lines.filter(l=>!l.hidden).length,1);
 assert.equal(post.hidden,true);
 search.value='';search.oninput();
 assert.equal(post.hidden,false);
 const box=lines.find(line=>line.row.lot==='B1');
 box.steps[1].onclick();
 assert.equal(box.row.qty,2);
 assert.equal(run('bulk.rows[0].qty'),3,'changing a box never changes loose stock');
 assert.match(el('.review-sum').innerHTML,/9 units/);
 box.input.value='1.5';box.input.oninput();post.onclick();
 assert.equal(post.disabled,true);
 box.input.value='3';box.input.oninput();post.onclick();
 assert.ok(el('[role=alert]').textContent.includes('SD-A'));
 assert.equal(confirmations,0,'excess stock and invalid quantities fail before confirmation');
 box.steps[0].onclick();post.onclick();
 assert.equal(confirmations,1);
 assert.equal(dlg.open,true);
 assert.equal(run('data.moves.length'),0);
 el('.review-end .secondary').onclick();
 assert.equal(dlg.open,false);
 assert.equal(run('scanBill().units'),9);
 assert.equal(run('data.products[0].stock'),10);
 ctx.confirm=()=>true;ctx.draft=draft;
 run('bulk.rows=draft;data.products.length=2;clearWarehouseReads()');
}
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
console.log('Scan bill, phone review, corrections, USB Enter, Tab, idle, same SKU, separate boxes, undo, camera hold/re-arm and stop passed.');
