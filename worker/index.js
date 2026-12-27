const cookieName='__Host-stockpilot', rights=['salePrice','costPrice','barcode','category','boxNumber','images'];
const tokenOf=req=>(req.headers.get('Cookie')||'').split(/;\s*/).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
const sessionReply=(token,seconds)=>{
 const r=json({ok:true});
 r.headers.set('Set-Cookie',cookieName+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+seconds);
 return r;
};
async function sessionActor(req,db){
 const token=tokenOf(req);
 if(!token)return null;
 return (await db.prepare('SELECT s.identity FROM sp_session s JOIN sp_login l ON l.identity=s.identity WHERE s.token=? AND s.expires>?').bind(await inviteHash(token),Date.now()).first())?.identity;
}
async function verifier(password,salt){
 const enc=new TextEncoder();
 const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
 const bytes=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:600000},key,256);
 return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}
function same(a,b){
 if(a.length!==b.length)return false;
 let diff=0;
 for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
 return diff===0;
}
async function authApi(req,env,path,owner){
 const db=env.DB,now=Date.now();
 if(req.method!=='POST')return json({error:'POST required'},405);
 if(path==='/api/auth/logout'){
  await db.prepare('DELETE FROM sp_session WHERE token=?').bind(await inviteHash(tokenOf(req)||'')).run();
  return sessionReply('',0);
 }
 if(!['/api/auth/login','/api/auth/signup'].includes(path))return json({error:'Unknown action'},404);
 const body=await req.json().catch(()=>null);
 const email=typeof body?.email==='string'?body.email.trim().toLowerCase():'';
 const password=body?.password,code=typeof body?.code==='string'?body.code.trim():'';
 if(!/^\S+@\S+\.\S+$/.test(email)||email.length>254||typeof password!=='string'||password.length>128||code.length>256)return json({error:'Check email and password.'},400);
 await db.prepare('DELETE FROM sp_attempt WHERE until_ms<=?').bind(now).run();
 for(const [scope,max] of [['ip:'+ (req.headers.get('CF-Connecting-IP')||'shared'),100],['email:'+email,10]]){
  const hit=await db.prepare('INSERT INTO sp_attempt VALUES(?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits').bind(await inviteHash(scope),now+900000).first();
  if(hit.hits>max)return json({error:'Too many attempts. Try again in 15 minutes.'},429);
 }
 let actor;
 if(path.endsWith('/signup')){
  if(password.trim().length<15)return json({error:'Choose a password of at least 15 characters.'},400);
  const admin=env.STOCK_SETUP_CODE?.length>=32 && same(await inviteHash(code),await inviteHash(env.STOCK_SETUP_CODE)) && email===env.STOCK_ADMIN_EMAIL?.trim().toLowerCase();
  const hash=await inviteHash(code);
  const invalid=()=>json({error:'Check your invitation, email or existing account.'},403);
  if(!admin&&!(await db.prepare('SELECT id FROM stockpilot_members WHERE invitation=? AND email=? AND identity IS NULL AND expires>?').bind(hash,email,now).first()))return invalid();
  actor=admin?owner:'employee:'+crypto.randomUUID();
  const salt=crypto.randomUUID(),values=[actor,email,salt,await verifier(password,salt)];
  const added=admin?await db.prepare('INSERT OR IGNORE INTO sp_login VALUES(?,?,?,?,NULL)').bind(...values).run():
   await db.prepare('INSERT OR IGNORE INTO sp_login SELECT ?,?,?,?,id FROM stockpilot_members WHERE invitation=? AND email=? AND identity IS NULL AND expires>?').bind(...values,hash,email,Date.now()).run();
  if(!added.meta.changes)return invalid();
 }else{
  const row=await db.prepare('SELECT * FROM sp_login WHERE email=?').bind(email).first();
  const value=await verifier(password,row?.salt||crypto.randomUUID());
  if(!row||!same(value,row.verifier))return json({error:'Incorrect email or password.'},401);
  actor=row.identity;
 }
 const token=crypto.randomUUID()+crypto.randomUUID();
 await db.prepare('DELETE FROM sp_session WHERE expires<=?').bind(now).run();
 await db.prepare('INSERT INTO sp_session VALUES(?,?,?)').bind(await inviteHash(token),actor,now+28800000).run();
 await db.prepare('DELETE FROM sp_attempt WHERE bucket=?').bind(await inviteHash('email:'+email)).run();
 return sessionReply(token,28800);
}
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
const LIMIT=1600000,IMAGE_LIMIT=5*1024*1024;
function validWorkspace(x){
 if(!x||!Array.isArray(x.products)||!Array.isArray(x.moves)||!Array.isArray(x.warehouses)||!Array.isArray(x.contacts)||!Array.isArray(x.orders)||!Array.isArray(x.transfers))return false;
 if(x.expenses!==undefined){
   if(!Array.isArray(x.expenses))return false;
   const ids=new Set();let sum=0;
   for(const e of x.expenses){
     if(!e||typeof e.id!=='string'||!e.id||ids.has(e.id)||typeof e.name!=='string'||!e.name.trim()||
        typeof e.notes!=='string'||!Number.isSafeInteger(e.paise)||e.paise<=0||!Number.isSafeInteger(sum+=e.paise)||
        !['Rent','Salary','Electricity','Marketing','Shipping','Packaging','Office Expenses','Other'].includes(e.category)||
        !['Cash','UPI','Bank transfer','Credit card','Debit card','Cheque','Other'].includes(e.method)||
        typeof e.date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(e.date)||!Number.isFinite(Date.parse(e.date))||
        new Date(e.date).toISOString().slice(0,10)!==e.date)return false;
     ids.add(e.id);
   }
 }
 let skus=new Set(),wh=new Set(x.warehouses.map(w=>w.id));if(!wh.has('main'))return false;
 for(let p of x.products){if(!p||typeof p.sku!=='string'||!p.sku||skus.has(p.sku)||!Number.isSafeInteger(p.stock)||p.stock<0||!Array.isArray(p.lots)||!p.warehouseStock)return false;skus.add(p.sku);let entries=Object.entries(p.warehouseStock);if(entries.some(([id,n])=>!wh.has(id)||!Number.isSafeInteger(n)||n<0)||entries.reduce((a,[,n])=>a+n,0)!==p.stock)return false;for(let id of wh){let lots=p.lots.filter(l=>l.warehouseId===id);if(lots.some(l=>!Number.isSafeInteger(l.qty)||l.qty<0)||lots.reduce((a,l)=>a+l.qty,0)>(p.warehouseStock[id]||0))return false}if(p.lots.some(l=>!wh.has(l.warehouseId)))return false}
 return true;
}

const defaults = [
  {id:'shared', name:'Main account'},
  {id:'keyzone', name:'Keyzone'},
  {id:'stellar-drive', name:'Stellar Drive'}
];

async function accountList(db, user) {
  const rows = await db.prepare(
    'SELECT id,name FROM inventory_accounts WHERE owner_id=? ORDER BY name_key'
  ).bind(user).all();
  return [...defaults, ...rows.results];
}

async function createAccount(request, db, user) {
  const input = await request.json().catch(() => null);
  const name = typeof input?.name === 'string'
    ? input.name.normalize('NFKC').trim().replace(/\s+/gu,' ') : '';
  if (!name || name.length > 60 || /[\p{Cc}\p{Cf}]/u.test(name) || !/[\p{L}\p{N}]/u.test(name)) {
    return json({error:'Enter a company or brand name of 1 to 60 characters.'},400);
  }
  const nameKey = name.toLowerCase();
  const duplicate = () => json({error:'A company with this name already exists.'},409);
  if (defaults.some(a => a.name.toLowerCase()===nameKey)) return duplicate();
  const id = crypto.randomUUID();
  const result = await db.prepare(
    'INSERT OR IGNORE INTO inventory_accounts (owner_id,id,name,name_key) VALUES (?,?,?,?)'
  ).bind(user,id,name,nameKey).run();
  return result.meta.changes ? json({account:{id,name}},201) : duplicate();
}

// The original row and file paths are retained for older clients and backups.
// Brand workspaces use the authenticated Site identity, never a supplied owner.
function workspaceId(user,id) {
  return id==='shared' ? 'shared' : 'brand:'+encodeURIComponent(user)+':'+id;
}
function opsSummary(before,after){
 const old=new Map((before?.products||[]).map(p=>[p.sku,p])),changes=[];
 for(const p of after.products){
  const prev=old.get(p.sku);old.delete(p.sku);
  if(!prev)changes.push(p.sku+' new ('+p.stock+')');
  else if(prev.stock!==p.stock)changes.push(p.sku+' '+prev.stock+' → '+p.stock);
  else if(JSON.stringify(prev)!==JSON.stringify(p))changes.push(p.sku+' edited');
 }
 for(const k of old.keys())changes.push(k+' removed');
 for(const k of ['orders','contacts','warehouses','expenses','transfers','appearance','holds','bins']){
  if(JSON.stringify(before?.[k])!==JSON.stringify(after[k]))changes.push(k);
 }
 return changes.slice(0,12).join(', ')+(changes.length>12?' + '+(changes.length-12)+' more':'')||'Workspace saved';
}
// Existing managers keep their original broad access. A department marker
// distinguishes a manager with zero selected modules from a legacy manager.
const modules=['products','stock','purchase','sales','contacts','warehouses','expenses','settings','reports'];
const departments=['general','warehouse','purchases','sales','accounts'];
function managerScope(member){
 if(member?.role!=='manager')return null;
 const tokens=JSON.parse(member.permissions);
 if(!tokens.some(k=>k.startsWith('dept:')||k.startsWith('module:')))return null;
 return new Set([...modules.filter(k=>tokens.includes('module:'+k)),...tokens.filter(k=>k==='images')]);
}
function orderProjection(data,scope){
 // Order quantities remain useful for availability. Never return a hidden
 // order's identifiers, prices, counterparties or notes through this summary.
 const totals={sales:new Map(),purchase:new Map()},orders=[];
 for(const order of data.orders||[]){
  if(scope.has(order.type)&&['purchase','sales'].includes(order.type)){orders.push(order);continue}
  if(order.cancelled||!Object.hasOwn(totals,order.type))continue;
  const group=totals[order.type];
  for(const line of order.lines){
   const remaining=Math.max(0,line.qty-(line.fulfilled||0));
   if(remaining)group.set(line.sku,(group.get(line.sku)||0)+remaining);
  }
 }
 const supplyOrders=Object.entries(totals).filter(([,map])=>map.size)
   .map(([type,map])=>({type,lines:Array.from(map,([sku,qty])=>({sku,qty,fulfilled:0}))}));
 return {orders,supplyOrders};
}
function managerProjection(data,scope){
 const {orders,supplyOrders}=orderProjection(data,scope);
 const contacts=scope.has('contacts')?data.contacts:data.contacts
   .filter(c=>(scope.has('purchase')&&['Supplier','Both'].includes(c.type))||
              (scope.has('sales')&&['Customer','Both'].includes(c.type)))
   .map(({id,name,type})=>({id,name,type}));
 return {data:{...data,orders,contacts,expenses:scope.has('expenses')?data.expenses||[]:[]},supplyOrders};
}
// Compare typed, structured values, so client key order doesn't affect access
// checks. The posted snapshot is never trusted as a description of an action.
function sameRecord(a,b){
 if(a===b)return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 const keys=Object.keys(a);
 return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&sameRecord(a[k],b[k]));
}
function managerSave(prev,next,scope){
 const before=prev||{products:[],moves:[],orders:[],contacts:[],transfers:[],expenses:[],warehouses:[{id:'main',name:'Main Warehouse',code:'MAIN',address:''}],demo:false};
 const projected=managerProjection(before,scope).data;
 const fail=label=>({error:'Access required for '+label+'. No changes saved.'});
 const stock=scope.has('stock'),products=scope.has('products');
 if(!modules.some(k=>k!=='reports'&&scope.has(k)))return fail('editing company records');
 // Start from server data. A partial client cannot clear hidden records or
 // introduce an unrecognised collection through a workspace import.
 const output={...before};
 const fields={warehouses:'warehouses',expenses:'expenses',contacts:'contacts',appearance:'settings',
   bins:'stock',holds:'stock',transfers:'stock',moves:'stock',lastUpload:'batch',uploadLog:'batch'};
 const known=new Set(['products','orders','demo',...Object.keys(fields)]);
 for(const k of Object.keys(next))if(!known.has(k)&&!sameRecord(next[k],before[k]))return fail('admin settings');
 if(!!next.demo!==!!before.demo)return fail('sample data');
 for(const [key,grant] of Object.entries(fields)){
  const old=projected[key],value=next[key];
  if(sameRecord(old,value)||((value===undefined||old===undefined)&&Array.isArray(value??old)&&!(value??old).length))continue;
  if(grant==='batch'?!(stock||products):!scope.has(grant))return fail(grant);
  if(key==='moves'&&(value.length<old.length||old.some((item,i)=>!sameRecord(item,value[i]))))return fail('editing past movements');
  if(value===undefined)delete output[key];else output[key]=value;
 }
 const items=new Map(next.products.map(p=>[p.sku,p]));
 if(!products&&!sameRecord(before.products.map(p=>p.sku),next.products.map(p=>p.sku)))return fail('product changes');
 const catalog=p=>{
  const {lots,warehouseStock,stock,image,rearImage,otherImages,...fields}=p;
  return {monthlySales:before.demo?p.units*2:null,barcode:'',costPrice:0,salePrice:0,productTag:'',category:'',color:'',...fields};
 };
 const balances=p=>[p.stock,p.warehouseStock,p.lots];
 const photos=p=>[p?.image||'',p?.rearImage||'',p?.otherImages||[]];
 const oldItems=new Map(before.products.map(p=>[p.sku,p]));
 for(const p of next.products){
  const prior=oldItems.get(p.sku);
  if(!products&&(!prior||!sameRecord(catalog(prior),catalog(p))))return fail('product changes');
  if(!stock&&(prior?!sameRecord(balances(prior),balances(p)):p.stock||p.lots.length))return fail('stock changes');
  if(!(products&&scope.has('images'))&&!sameRecord(photos(prior),photos(p)))return fail('product images');
 }
 for(const p of before.products)if(!items.has(p.sku)){
  if(!products||!stock)return fail('product deletion');
  if(before.orders.some(o=>o.lines.some(l=>l.sku===p.sku))||before.holds?.some(h=>h.sku===p.sku&&!h.resolved))return fail('deleting products linked to orders or holds');
 }
 output.products=next.products;
 const byId=new Map(before.orders.map(o=>[o.id,o]));
 const changes=new Map();
 for(const order of next.orders){
  if(!order||typeof order.id!=='string'||!order.id||changes.has(order.id)||!['purchase','sales'].includes(order.type)||
     !scope.has(order.type)||!Array.isArray(order.lines))return fail('orders');
  const old=byId.get(order.id);
  if(old&&old.type!==order.type)return fail('order type changes');
  if(!sameRecord(old,order)&&(!order.lines.length||order.lines.some(l=>!l||!items.has(l.sku)||!Number.isSafeInteger(l.qty)||l.qty<=0||
     !Number.isSafeInteger(l.fulfilled)||l.fulfilled<0||l.fulfilled>l.qty||
     (l.returned!==undefined&&(!Number.isSafeInteger(l.returned)||l.returned<0||l.returned>l.fulfilled)))))return fail('invalid order lines');
  if(!stock){
   if(old){
    // Without stock rights an employee may cancel an open order but
    // cannot reassign, edit or remove previously processed lines.
    if(!sameRecord(old,order)&&!(order.cancelled===true&&!old.cancelled&&!old.lines.some(l=>l.fulfilled)&&
      sameRecord({...old,cancelled:true},order)))return fail('stock fulfilment');
   }else if(order.lines.some(l=>l.fulfilled||l.returned)||order.events?.length)return fail('stock fulfilment');
  }
  changes.set(order.id,order);
 }
 if(projected.orders.some(o=>!changes.has(o.id)))return fail('order deletion');
 output.orders=before.orders.map(o=>changes.get(o.id)||o);
 for(const order of next.orders)if(!byId.has(order.id))output.orders.push(order);
 return {data:output};
}

async function operationsApi(req,db,user,id){
 const key=workspaceId(user,id);
 const policy=await db.prepare('SELECT enabled FROM ops_policy WHERE workspace=?').bind(key).first();
 if(req.method==='GET'){
  const history=(await db.prepare('SELECT rev,stamp,actor,note,previous IS NOT NULL AS available FROM ops_history WHERE workspace=? ORDER BY rev DESC LIMIT 100').bind(key).all()).results;
  const queue=(await db.prepare('SELECT id,base,stamp,actor,note FROM ops_queue WHERE workspace=? ORDER BY stamp DESC').bind(key).all()).results;
  return json({history,queue,enabled:!!policy?.enabled});
 }
 if(req.method!=='POST')return json({error:'Invalid method'},405);
 const {action,target,revision}=await req.json();
 if(action==='policy'){
  await db.prepare('INSERT OR REPLACE INTO ops_policy VALUES(?,?)').bind(key,target===true?1:0).run();
  return json({ok:true});
 }
 if(action==='reject'){
  await db.prepare('DELETE FROM ops_queue WHERE workspace=? AND id=?').bind(key,target).run();
  return json({ok:true});
 }
 let payload,verb,approval;
 if(action==='approve'){
  const row=await db.prepare('SELECT * FROM ops_queue WHERE workspace=? AND id=? AND base=?').bind(key,target,revision).first();
  if(!row)return json({error:'Request expired. Refresh the page.'},409);
  const member=await db.prepare('SELECT id,name,role,companies,permissions FROM stockpilot_members WHERE identity=?').bind(row.identity).first();
  if(member?.role!=='manager'||!JSON.parse(member.companies).includes(id))return json({error:'Manager access changed.'},403);
  payload=row.payload;verb='Approved '+row.actor;approval={actor:row.identity,member,target};
 }else if(action==='restore'||action==='undo'){
  const row=await db.prepare('SELECT previous,note FROM ops_history WHERE workspace=? AND rev=?').bind(key,target).first();
  if(!row?.previous||(action==='undo'&&(target!==revision||!row.note.startsWith('Bulk'))))return json({error:'Backup unavailable or a later edit exists.'},409);
  payload=row.previous;verb='Restored revision '+(target-1);
 }else return json({error:'Unknown operation'},400);
 return saveWorkspace({text:async()=>JSON.stringify({account:id,revision,data:JSON.parse(payload)})},db,user,id,user,null,verb,approval);
}

async function saveWorkspace(request,db,user,account,actor,member,operation,approval) {
  const text = await request.text();
  if (new TextEncoder().encode(text).length>LIMIT) {
    return json({error:'Workspace record limit reached. Export a backup before continuing.'},413);
  }
  let body;
  try {body=JSON.parse(text)} catch {return json({error:'Invalid record format'},400)}
  const {revision,account:id='shared'}=body||{};
  let data=body?.data;
  if (id!==account || !Number.isSafeInteger(revision) || revision<0 || !validWorkspace(data)) {
    return json({error:'Invalid workspace or records'},400);
  }
  const key=workspaceId(user,id),now=new Date().toISOString();
  const previous=await db.prepare('SELECT payload,revision FROM inventory_workspace WHERE id=?').bind(key).first();
  if((previous?.revision||0)!==revision)return json({error:'Workspace changed. Reload first.',conflict:true},409);
  const prev=previous?JSON.parse(previous.payload):null;
  const writer=member||approval?.member;
  const scope=managerScope(writer);
  if(scope){
    const requested=approval?managerProjection(data,scope).data:data;
    const checked=managerSave(prev,requested,scope);
    if(checked.error)return json({error:checked.error,permission:true},403);
    data=checked.data;
    if(!validWorkspace(data))return json({error:'Invalid records'},400);
  }
  const payload=JSON.stringify(data);
  if(new TextEncoder().encode(payload).length>LIMIT)return json({error:'Workspace record limit reached.'},413);
  // Recheck membership and approval at commit time. A concurrent administrator
  // edit or rejection must invalidate even a request already in flight.
  const guardArgs=writer?[approval?.actor||actor,writer.id,writer.companies,writer.permissions]:[];
  let guard=writer?" AND EXISTS (SELECT 1 FROM stockpilot_members WHERE identity=? AND id=? AND role='manager' AND companies=? AND permissions=?)":'';
  if(approval){
    guard+=' AND EXISTS (SELECT 1 FROM ops_queue WHERE workspace=? AND id=? AND base=?)';
    guardArgs.push(key,approval.target,revision);
  }else if(member){
    guard+=' AND NOT EXISTS (SELECT 1 FROM ops_policy WHERE workspace=? AND enabled=1)';
    guardArgs.push(key);
  }
  const editor=member?member.name+' ('+member.id.slice(0,8)+')':'Owner';
  const bulk=data.lastUpload?.id&&data.lastUpload.id!==prev?.lastUpload?.id;
  const note=(operation||(bulk?'Bulk upload':'Save'))+' · '+opsSummary(prev,data);
  const protect=member&&(await db.prepare('SELECT enabled FROM ops_policy WHERE workspace=?').bind(key).first())?.enabled;
  if(protect){
   const queued=await db.prepare('INSERT INTO ops_queue SELECT ?,?,?,?,?,?,?,? WHERE coalesce((SELECT revision FROM inventory_workspace WHERE id=?),0)=? AND EXISTS (SELECT 1 FROM stockpilot_members WHERE identity=? AND id=? AND role=\'manager\' AND companies=? AND permissions=?)').bind(crypto.randomUUID(),key,revision,editor,actor,now,note,payload,key,revision,actor,member.id,member.companies,member.permissions).run();
   if(!queued.meta.changes)return json({error:'Request outdated',conflict:true},409);
   return json({queued:true,revision});
  }
  const result = revision===0
    ? await db.prepare('INSERT OR IGNORE INTO inventory_workspace (id,revision,payload,updated_at,updated_by,editor,action_note) SELECT ?,1,?,?,?,?,? WHERE 1'+guard).bind(key,payload,now,user,editor,note,...guardArgs).run()
    : await db.prepare('UPDATE inventory_workspace SET revision=revision+1,payload=?,updated_at=?,updated_by=?,editor=?,action_note=? WHERE id=? AND revision=?'+guard).bind(payload,now,user,editor,note,key,revision,...guardArgs).run();
  if(!result.meta.changes) return json({error:'Another browser updated stock. Download your local backup before reloading cloud data.',conflict:true},409);
  return json({revision:revision+1,updatedAt:now});
}
async function inviteHash(code){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code));
 return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
async function teamApi(request,db,actor,owner){
 const method=request.method;
 if(method==='GET'){
   if(actor!==owner)return json({error:'Owner access required'},403);
   const list=await db.prepare('SELECT id,name,email,role,companies,permissions,expires,identity IS NOT NULL AS active FROM stockpilot_members ORDER BY name').bind().all();
   return json({members:list.results.map(m=>({...m,permissions:JSON.parse(m.permissions),companies:JSON.parse(m.companies)}))});
 }
 const v=await request.json().catch(()=>null);
 if(!v)return json({error:'Invalid details'},400);
 if(actor!==owner){
   if(method!=='POST'||typeof v.code!=='string'||v.code.length!==36)return json({error:'Invite code required'},403);
   const result=await db.prepare('UPDATE stockpilot_members SET identity=?,invitation=NULL WHERE invitation=? AND identity IS NULL AND expires>? AND NOT EXISTS(SELECT 1 FROM stockpilot_members WHERE identity=?)').bind(actor,await inviteHash(v.code),Date.now(),actor).run();
   return result.meta.changes?json({ok:true}):json({error:'Invalid or expired code, or account already linked.'},403);
 }
 if(method==='DELETE'){
   if(!v.id)return json({error:'Select a user'},400);
   await db.prepare('DELETE FROM stockpilot_members WHERE id=?').bind(v.id).run();
   return json({ok:true});
 }
 if(!['POST','PUT'].includes(method))return json({error:'Method not allowed'},405);
 const available=await accountList(db,owner);
 if(!['manager','viewer'].includes(v.role)||!Array.isArray(v.companies)||!v.companies.length||!v.companies.every(id=>available.some(a=>a.id===id)))return json({error:'Choose a role and at least one company.'},400);
 const selected=v.permissions??(v.role==='manager'?['images']:[]);
 const departmentKeys=departments.map(k=>'dept:'+k),moduleKeys=modules.map(k=>'module:'+k);
 const allowed=v.role==='viewer'?rights.filter(k=>k!=='images'):['images',...departmentKeys,...moduleKeys];
 if(!Array.isArray(selected)||!selected.every(k=>allowed.includes(k)))return json({error:'Invalid permissions'},400);
 if(selected.some(k=>k!=='images'&&v.role==='manager')&&selected.filter(k=>departmentKeys.includes(k)).length!==1)return json({error:'Select one department'},400);
 if(selected.includes('images')&&selected.some(k=>departmentKeys.includes(k))&&!selected.includes('module:products'))return json({error:'Enable product editing for image uploads.'},400);
 const permissions=JSON.stringify([...new Set(selected)]);
 const companies=JSON.stringify([...new Set(v.companies)]);
 if(method==='PUT'){
   const result=await db.prepare('UPDATE stockpilot_members SET role=?,companies=?,permissions=? WHERE id=?').bind(v.role,companies,permissions,v.id).run();
   return result.meta.changes?json({ok:true}):json({error:'User not found'},404);
 }
 const name=String(v.name||'').trim(),email=String(v.email||'').toLowerCase().trim();
 if(!name||name.length>80||email.length>254||!/^\S+@\S+\.\S+$/.test(email))return json({error:'Enter a name and email.'},400);
 const code=crypto.randomUUID();
 const result=await db.prepare('INSERT OR IGNORE INTO stockpilot_members(id,name,email,role,companies,permissions,invitation,expires) VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),name,email,v.role,companies,permissions,await inviteHash(code),Date.now()+86400000).run();
 return result.meta.changes?json({code}):json({error:'Email already listed. Edit or remove the existing user.'},409);
}
export default {async fetch(request,env){
 const url=new URL(request.url),path=url.pathname;
 if(!path.startsWith('/api/')){let file=path==='/'?'/index.html':path,asset=ASSETS[file];if(!asset)return new Response('Not found',{status:404});return new Response(asset.type==='image/png'?Uint8Array.from(atob(asset.body),c=>c.charCodeAt(0)):asset.body,{headers:{'Content-Type':asset.type,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'}})}
 if(!['GET','HEAD'].includes(request.method)){let origin=request.headers.get('Origin');if(origin&&origin!==url.origin)return json({error:'Invalid origin'},403);if(request.headers.get('X-StockPilot')!=='1')return json({error:'Invalid request'},403)}

 try{
   const user=env.STOCK_OWNER||(await env.DB.prepare('SELECT identity FROM stockpilot_owner WHERE slot=1').bind().first())?.identity;
   if(path.startsWith('/api/auth/'))return user?await authApi(request,env,path,user):json({error:'Administrator setup required.'},503);
   const actor=tokenOf(request)?await sessionActor(request,env.DB):(env.STOCK_TRUST_PLATFORM==='true'&&request.headers.get('oai-authenticated-user-id'));
   if(!actor)return json({error:'Sign in required'},401);
   if(!user)return json({error:'Owner configuration required'},403);
   if(path==='/api/team'&&actor!==user&&tokenOf(request))return json({error:'Admin only'},403);
   if(path==='/api/team')return await teamApi(request,env.DB,actor,user);
   const member=actor===user?null:await env.DB.prepare('SELECT role,companies,permissions,name,id FROM stockpilot_members WHERE identity=?').bind(actor).first();
   if(actor!==user&&!member)return json({join:true,error:'Invitation required'},403);
   const permissions=member?JSON.parse(member.permissions):rights;
   const scope=managerScope(member);
   if(member&&path==='/api/images'&&request.method==='POST'&&(!permissions.includes('images')||(scope&&!scope.has('products'))))return json({error:'Image upload is disabled'},403);
   const role=member?.role||'owner';
   const allowed=member?JSON.parse(member.companies):null;
   const visible=async()=> (await accountList(env.DB,user)).filter(a=>!allowed||allowed.includes(a.id));
   if(member&&(path==='/api/weekly'||(path==='/api/accounts'&&request.method!=='GET')||(role==='viewer'&&request.method!=='GET')))return json({error:'Access denied'},403);
   if(path==='/api/monitor'&&request.method==='POST'){
     if(member)return json({error:'Owner only'},403);
     await env.DB.prepare('INSERT OR REPLACE INTO monitor_rows SELECT s.* FROM monitor_source s WHERE NOT EXISTS(SELECT 1 FROM monitor_rows r WHERE r.workspace=s.workspace AND r.revision=s.revision AND r.sku=s.sku)').bind().run();
     return json({ready:true});
   }
   if (path==='/api/accounts') {
     if (request.method==='POST') return await createAccount(request,env.DB,user);
     if (request.method==='GET') return json({accounts:await visible()});
     return json({error:'Method not allowed'},405);
   }
   const id = url.searchParams.get('account') ?? 'shared';
   if (url.searchParams.getAll('account').length>1) return json({error:'Choose one account.'},400);
   if(allowed&&!allowed.includes(id))return json({error:'Company access denied',first:allowed[0]},403);
   const key=workspaceId(user,id);
   if(path==='/api/weekly'){
     const reportOwner='brand:'+encodeURIComponent(user)+':';
     if(request.method==='GET')return json(await env.DB.prepare('SELECT recipient,weekday,enabled FROM weekly_schedule WHERE workspace=?').bind(reportOwner).first()||{recipient:actor===user?(env.REPORT_RECIPIENT||''):'',weekday:1,enabled:0});
     if(request.method!=='PUT')return json({error:'Method not allowed'},405);
     const v=await request.json().catch(()=>null);
     if(!v||typeof v.enabled!=='boolean'||!Number.isInteger(v.weekday)||v.weekday!==1||
       typeof v.recipient!=='string'||v.recipient.length>254||
       ((v.enabled||v.recipient)&&!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(v.recipient)))return json({error:'Enter one valid email address.'},400);
     await env.DB.prepare('INSERT INTO weekly_schedule VALUES(?,?,?,?,?,?) ON CONFLICT(workspace) DO UPDATE SET owner=excluded.owner,recipient=excluded.recipient,weekday=excluded.weekday,enabled=excluded.enabled,changed=excluded.changed').bind(reportOwner,user,v.recipient,v.weekday,Number(v.enabled),new Date().toISOString()).run();
     return json({saved:true});
   }
   if (path==='/api/workspace' && request.method==='GET') {
     const accounts=await visible();
     if (!accounts.some(a=>a.id===id)) return json({error:'Account not found'},404);
     const row=await env.DB.prepare('SELECT revision,payload,updated_at FROM inventory_workspace WHERE id=?').bind(key).first();
     let data=row?JSON.parse(row.payload):null;
     let supplyOrders=[];
     if(data&&role==='viewer'){
       const listed=new Set(data.products.map(p=>p.sku));
       supplyOrders=orderProjection(data,new Set()).supplyOrders
          .map(o=>({...o,lines:o.lines.filter(l=>listed.has(l.sku))})).filter(o=>o.lines.length);
       data={demo:false,moves:[],products:data.products.map(({sku,name,brand,color,stock,image,productTag,...extra})=>({sku,name,brand:brand||'',color,stock,image,productTag,...Object.fromEntries(rights.filter(k=>k!=='images'&&permissions.includes(k)).map(k=>[k,extra[k]]))}))};
     }
     if(data&&scope)({data,supplyOrders}=managerProjection(data,scope));
     return json({account:id,accounts,role,permissions,supplyOrders,actorName:member?.name||'Owner',localSession:!!tokenOf(request),cacheScope:encodeURIComponent(actor),revision:row?.revision||0,
       data,updatedAt:row?.updated_at||null});
   }
   if (!defaults.some(a=>a.id===id) && !await env.DB.prepare(
     'SELECT id FROM inventory_accounts WHERE owner_id=? AND id=?'
   ).bind(user,id).first()) return json({error:'Account not found'},404);
   if(path==='/api/operations')return member?json({error:'Owner only'},403):await operationsApi(request,env.DB,user,id);
   if (path==='/api/workspace' && request.method==='PUT') return await saveWorkspace(request,env.DB,user,id,actor,member);
   const prefix=id==='shared'?'products/':'products/'+key+'/';
   const suffix=id==='shared'?'':'?account='+encodeURIComponent(id);
 if(path==='/api/images'&&request.method==='POST'){let type=request.headers.get('Content-Type')?.split(';')[0];if(!['image/jpeg','image/png','image/webp'].includes(type))return json({error:'Upload JPG, PNG or WEBP only.'},400);let bytes=await request.arrayBuffer();if(bytes.byteLength>IMAGE_LIMIT||bytes.byteLength<10)return json({error:'Image must be under 5 MB.'},400);let b=new Uint8Array(bytes),valid=type==='image/png'?b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71:type==='image/jpeg'?b[0]===255&&b[1]===216:b[0]===82&&b[1]===73&&b[2]===70&&b[3]===70&&b[8]===87&&b[9]===69&&b[10]===66&&b[11]===80;if(!valid)return json({error:'Invalid image file.'},400);let id=crypto.randomUUID();await env.BUCKET.put(prefix+id,bytes,{httpMetadata:{contentType:type}});return json({url:'/api/images/'+id+suffix})}
 if(path.startsWith('/api/images/')&&request.method==='GET'){let id=path.split('/').at(-1);if(!/^[a-f0-9-]{36}$/.test(id))return json({error:'Invalid image'},400);let obj=await env.BUCKET.get(prefix+id);if(!obj)return json({error:'Image not found'},404);return new Response(obj.body,{headers:{'Content-Type':obj.httpMetadata?.contentType||'application/octet-stream','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})}
 return json({error:'Not found'},404);
 }catch(e){return json({error:'Cloud request failed. Please retry.'},500)}
}};
