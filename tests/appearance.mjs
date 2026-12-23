import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import worker from '../dist/server/index.js';

// Run the real worker on a temporary, in-memory version of the workspace table.
const sqlite=new DatabaseSync(':memory:');
sqlite.exec(readFileSync('drizzle/0000_stockpilot_workspace.sql','utf8'));
const DB={prepare(sql){
  const stmt=sqlite.prepare(sql);
  return {first:()=>stmt.get(),bind:(...args)=>({run:()=>({meta:stmt.run(...args)})})};
}};
const base='https://local.test';
const api=(url,options={})=>worker.fetch(new Request(base+url,{...options,headers:{...options.headers,'oai-authenticated-user-id':'local-test'}}),{DB});
function browser(){
  let pending;
  const doc={documentElement:{dataset:{},style:{setProperty(){}}},addEventListener(){},querySelectorAll:()=>[],querySelector:()=>null};
  const ctx=vm.createContext({
    document:doc, structuredClone,localStorage:{getItem:()=>null,setItem(){}},
    fetch:(...args)=>pending=api(...args),toast:assert.fail
  });
  const run=src=>vm.runInContext(src,ctx);
  const src=file=>readFileSync('web/'+file+'.js','utf8');
  run(src('appearance'));run(src('cloud'));
  run("const key='test';let data={products:[],moves:[]};const migrate=x=>x,normalizeWorkspace=x=>x,fillWarehouseCodes=()=>{},render=()=>applyAppearance(data.appearance);");
  return {doc,run,flush:async()=>{await pending;await new Promise(r=>setImmediate(r))}};
}
const a=browser();
const initial={products:[{sku:'TEST-1',stock:13,warehouseStock:{main:13},lots:[]}],moves:[],warehouses:[{id:'main'}],contacts:[],orders:[],transfers:[]};
const pref={name:'A & B Shop',mode:'dark',accent:'#FFAE00',font:'poppins'};
const seed=await api('/api/workspace',{method:'PUT',headers:{'X-StockPilot':'1'},body:JSON.stringify({revision:0,data:initial})});
assert.equal(seed.status,200);
await a.run('initializeCloud()');
assert.equal(a.doc.title,'StockPilot — Inventory Management');
a.run('storeWorkspace({...data,appearance:'+JSON.stringify(pref)+'})');
await a.flush();
assert.equal(a.run('cloud.revision'),2);
const b=browser();
await b.run('initializeCloud()');
assert.equal(b.doc.title,'A & B Shop — Inventory Management');
assert.equal(b.doc.documentElement.dataset.mode,'dark');
assert.deepEqual(JSON.parse(b.run('JSON.stringify(data)')),{...initial,appearance:pref});
assert.equal(b.run("getAppearance({name:'   ',mode:'invalid',accent:'red',font:'__proto__'}).name"),'StockPilot');
assert.equal(b.run("getAppearance({font:'constructor'}).font"),'system');
assert.equal(b.run("getAppearance({accent:'bad'}).accent"),'#2759D8');
for(const color of ['#FFFFFF','#000000','#FFAE00','#2759D8','#808080','#00FF00','#AA38DA']){
  const [x,y]=b.run("['"+color+"',buttonText('"+color+"')].map(relativeLight)");
  assert.ok((Math.max(x,y)+.05)/(Math.min(x,y)+.05)>=4.5);
}
sqlite.close();
console.log('Appearance cloud round trip, inventory integrity, fallbacks and button contrast passed');
