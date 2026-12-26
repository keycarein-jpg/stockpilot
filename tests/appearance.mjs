import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import worker from '../dist/server/index.js';

// Run the real worker on a temporary, in-memory version of the workspace table.
const sqlite=new DatabaseSync(':memory:');
for (const file of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort()) sqlite.exec(readFileSync('drizzle/'+file,'utf8'));
const DB={prepare(sql){
  const stmt=sqlite.prepare(sql);
  return {bind:(...args)=>({first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>({meta:stmt.run(...args)})})};
}};
const base='https://local.test';
const api=(url,options={})=>worker.fetch(new Request(base+url,{...options,headers:{...options.headers,'oai-authenticated-user-id':'local-test'}}),{DB,STOCK_TRUST_PLATFORM:'true',STOCK_OWNER:'local-test'});
function browser(account="shared",cache=new Map()){
  let pending;
  const doc={documentElement:{dataset:{},style:{setProperty(){}}},addEventListener(){},querySelectorAll:()=>[],querySelector:()=>null};
  const ctx=vm.createContext({
    document:doc, structuredClone,URL,URLSearchParams,location:new URL(base+'/?account='+account),history:{replaceState(){}},
    localStorage:{getItem:k=>cache.get(k)||null,setItem:(k,v)=>cache.set(k,v)},
    fetch:(...args)=>pending=api(...args),toast:assert.fail
  });
  const run=src=>vm.runInContext(src,ctx);
  const src=file=>readFileSync('web/'+file+'.js','utf8');
  run(src('accounts'));run(src('appearance'));run(src('cloud'));
  run("const invPrefs={},readInventoryPrefs=()=>({});let data={products:[],moves:[]};const migrate=x=>x,normalizeWorkspace=x=>x,fillWarehouseCodes=()=>{},render=()=>applyAppearance(data.appearance);");
  return {doc,run,flush:async()=>{await pending;await new Promise(r=>setImmediate(r))}};
}
const a=browser();
const initial={products:[{sku:'TEST-1',stock:13,warehouseStock:{main:13},lots:[]}],moves:[],warehouses:[{id:'main'}],contacts:[],orders:[],transfers:[]};
const pref={logo:'/api/images/12345678-1234-4234-8234-123456789abc',backdrop:'gradient',startTint:'#FFEEDD',endTint:'#DAFAFF',angle:'90',toolSize:'large',toolGap:'10',toolText:'16',name:'A & B Shop',mode:'dark',accent:'#FFAE00',font:'poppins'};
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
assert.deepEqual(JSON.parse(b.run("JSON.stringify(getAppearance(data.appearance))")),pref);
assert.equal(b.run("layoutSettings({angle:123,toolText:99,backdrop:1}).angle"),undefined);
assert.equal(b.run("getAppearance({name:'   ',mode:'invalid',accent:'red',font:'__proto__'}).name"),'StockPilot');
assert.equal(b.run("getAppearance({font:'constructor'}).font"),'system');
assert.equal(b.run("getAppearance({accent:'bad'}).accent"),'#2759D8');
for(const color of ['#FFFFFF','#000000','#FFAE00','#2759D8','#808080','#00FF00','#AA38DA']){
  const [x,y]=b.run("['"+color+"',buttonText('"+color+"')].map(relativeLight)");
  assert.ok((Math.max(x,y)+.05)/(Math.min(x,y)+.05)>=4.5);
}
// Two tabs share browser storage but never their active brand or pending writes.
const cache=new Map();
const main=browser('shared',cache),k=browser('keyzone',cache),s=browser('stellar-drive',cache);
await main.run('initializeCloud()');
await k.run('initializeCloud()');
await s.run('initializeCloud()');
assert.equal(k.doc.title,'Keyzone — Inventory Management');
assert.equal(s.doc.title,'Stellar Drive — Inventory Management');
assert.equal(k.run('data.products.length'),0);
assert.equal(s.run('data.products.length'),0);
assert.equal(k.run('accountBrand("KeyCare")'),'Keyzone');
assert.equal(s.run('accountBrand("KeyCare")'),'Stellar Drive');
assert.notEqual(k.run('key'),s.run('key'));
assert.equal(main.run('key'),'stockpilot-v1');
assert.equal(k.run('accountFile("stockpilot-backup.json")'),'stockpilot-keyzone-backup.json');
assert.equal(s.run('accountFile("stockpilot-backup.json")'),'stockpilot-stellar-drive-backup.json');
const store=(ctx,n)=>ctx.run('data={...'+JSON.stringify(initial)+',appearance:data.appearance,contacts:[{name:"Contact '+n+'"}]};storeWorkspace(data);');
store(k,1);
store(k,2);
store(s,3);
await Promise.all([s.run('cloud.inFlight'),k.run('cloud.inFlight')]);
assert.equal(k.run('cloud.revision'),2);
assert.equal(s.run('cloud.revision'),1);
for(const [account,expected] of [['shared',undefined],['keyzone','Contact 2'],['stellar-drive','Contact 3']]){
  const tab=browser(account,cache);
  await tab.run('initializeCloud()');
  assert.equal(tab.run('data.contacts[0]?.name'),expected);
  assert.equal(JSON.parse(cache.get(tab.run('key'))).contacts[0]?.name,expected);
}
sqlite.close();
console.log('Appearance cloud round trip, inventory integrity, fallbacks and button contrast passed');
