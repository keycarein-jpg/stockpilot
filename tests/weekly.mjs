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
const put=(url,v)=>api(url,{method:'PUT',headers:{'X-StockPilot':'1'},body:JSON.stringify(v)});
const d={products:[{name:'Key',productTag:'New',sku:'K',stock:2,warehouseStock:{main:2},lots:[]}],moves:[{sku:'K',date:new Date().toISOString(),type:'Receipt',delta:2}],warehouses:[{id:'main'}],contacts:[],orders:[],transfers:[]};
const cfg={enabled:true,weekday:1,recipient:'test@example.com'};
assert.equal((await put('/api/workspace',{revision:0,data:d})).status,200);
assert.equal((await put('/api/weekly',{...cfg,recipient:'invalid'})).status,400);
assert.equal((await put('/api/weekly',cfg)).status,200);
const rows=()=>sqlite.prepare('SELECT * FROM weekly_rows').all();
assert.equal(rows().length,2);
assert.equal(rows().find(r=>r.kind==='stock').product_tag,'New');
assert.equal((await put('/api/workspace',{revision:1,data:d})).status,200);
assert.equal(rows()[0].revision,2);
assert.equal((await put('/api/workspace?account=keyzone',{account:'keyzone',revision:0,data:d})).status,200);
assert.equal(rows().length,4);assert.ok(rows().some(r=>r.company==='Keyzone'));
assert.equal((await (await api('/api/weekly?account=keyzone')).json()).enabled,1);
assert.equal((await put('/api/weekly',{...cfg,enabled:false})).status,200);
assert.equal(rows().length,0);
const source=readFileSync('web/app.js','utf8');
const {weekRange,weekSheets}=vm.runInNewContext(source.slice(source.indexOf('function weekRange('),source.indexOf('function weeklyPanel('))+';({weekRange,weekSheets})');
const range=weekRange(Date.parse('2026-12-28T03:30Z'));
assert.equal(range.label,'2026-12-21 to 2026-12-27');
d.moves=[range.start-1,range.start,range.end-1,range.end].map(t=>({date:new Date(t).toISOString()}));
assert.equal(weekSheets(d,range)['Weekly movements'].length,3);
console.log('Weekly schedule, refresh, pause, company isolation and IST dates passed');
let sample;
const buildSample=vm.runInNewContext(source.slice(source.indexOf('async function exportCompanies('))+';exportCompanies',{weekRange,weekSheets,downloadWorkbook:(name,sheets)=>sample=sheets});
await buildSample(true);
assert.equal(sample.Companies.length,4);
assert.equal(sample['Weekly movements'].length,10);

assert.equal(sample['Product Tag Summary'].length,7);
assert.deepEqual(Array.from(sample['Product Tag Summary'][1]),['Main account','Bestseller',2,45,12,2,10]);
delete d.products[0].productTag;
assert.equal(weekSheets(d,range)['Current stock'][1][0],'Untagged');
