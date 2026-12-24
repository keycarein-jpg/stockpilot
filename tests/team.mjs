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
const call=async(user,path,method='GET',body,status=200)=>{
 const r=await worker.fetch(new Request(base+path,{method,headers:{'oai-authenticated-user-id':user,'X-StockPilot':'1'},body:JSON.stringify(body)}),{DB});
 const result=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(result));return result;
};
const data={products:[{sku:'Item',stock:3,costPrice:22,lots:[],warehouseStock:{main:3}}],moves:[],warehouses:[{id:'main'}],contacts:[],orders:[],transfers:[]};
sqlite.prepare("INSERT INTO inventory_workspace VALUES ('shared',1,?,'now','owner')").run(JSON.stringify(data));
sqlite.exec('INSERT INTO stockpilot_owner SELECT 1,min(updated_by) FROM inventory_workspace HAVING count(DISTINCT updated_by)=1');
const t='/api/team',w='/api/workspace',user='staff';
const opt={name:'Test',email:'staff@example.com',role:'viewer',companies:['shared']};
await call(user,w,'GET',undefined,403);
const {code}=await call('owner',t,'POST',opt);
await call(user,t,'POST',{code});
await call('other',t,'POST',{code},403);
const {members:[{id}]}=await call('owner',t);
const result=await call(user,w);
assert.equal(result.data.products[0].stock,3);
assert.equal(result.data.products[0].costPrice,undefined);
assert.equal(result.accounts.length,1);
await call(user,w,'PUT',{revision:1,data},403);
await call(user,'/api/images','POST',{},403);
await call(user,t,'PUT',{...opt,id,role:'manager'},403);
await call('owner',t,'PUT',{...opt,id,role:'manager'});
await call(user,w,'PUT',{revision:1,data});
await call(user,w+'?account=keyzone','GET',undefined,403);
await call(user,'/api/weekly','GET',undefined,403);
await call(user,'/api/accounts','POST',{name:'X'},403);
await call('owner',t,'DELETE',{id});
await call(user,w,'GET',undefined,403);
console.log('Team roles, one-use invite, company limits, edit, revoke passed');
