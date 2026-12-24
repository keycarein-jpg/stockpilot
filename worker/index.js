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
async function saveWorkspace(request,db,user,account) {
  const text = await request.text();
  if (new TextEncoder().encode(text).length>LIMIT) {
    return json({error:'Workspace record limit reached. Export a backup before continuing.'},413);
  }
  let body;
  try {body=JSON.parse(text)} catch {return json({error:'Invalid record format'},400)}
  const {revision,data,account:id='shared'}=body||{};
  if (id!==account || !Number.isSafeInteger(revision) || revision<0 || !validWorkspace(data)) {
    return json({error:'Invalid workspace or records'},400);
  }
  const key=workspaceId(user,id),payload=JSON.stringify(data),now=new Date().toISOString();
  const result = revision===0
    ? await db.prepare('INSERT OR IGNORE INTO inventory_workspace (id,revision,payload,updated_at,updated_by) VALUES (?,1,?,?,?)').bind(key,payload,now,user).run()
    : await db.prepare('UPDATE inventory_workspace SET revision=revision+1,payload=?,updated_at=?,updated_by=? WHERE id=? AND revision=?').bind(payload,now,user,key,revision).run();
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
   const list=await db.prepare('SELECT id,name,email,role,companies,expires,identity IS NOT NULL AS active FROM stockpilot_members ORDER BY name').bind().all();
   return json({members:list.results.map(m=>({...m,companies:JSON.parse(m.companies)}))});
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
 const companies=JSON.stringify([...new Set(v.companies)]);
 if(method==='PUT'){
   const result=await db.prepare('UPDATE stockpilot_members SET role=?,companies=? WHERE id=?').bind(v.role,companies,v.id).run();
   return result.meta.changes?json({ok:true}):json({error:'User not found'},404);
 }
 const name=String(v.name||'').trim(),email=String(v.email||'').toLowerCase().trim();
 if(!name||name.length>80||email.length>254||!/^\S+@\S+\.\S+$/.test(email))return json({error:'Enter a name and email.'},400);
 const code=crypto.randomUUID();
 const result=await db.prepare('INSERT OR IGNORE INTO stockpilot_members(id,name,email,role,companies,invitation,expires) VALUES (?,?,?,?,?,?,?)').bind(crypto.randomUUID(),name,email,v.role,companies,await inviteHash(code),Date.now()+86400000).run();
 return result.meta.changes?json({code}):json({error:'Email already listed. Edit or remove the existing user.'},409);
}
export default {async fetch(request,env){
 const url=new URL(request.url),path=url.pathname;
 if(!path.startsWith('/api/')){let file=path==='/'?'/index.html':path,asset=ASSETS[file];if(!asset)return new Response('Not found',{status:404});return new Response(asset.body,{headers:{'Content-Type':asset.type,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'}})}
 const actor=request.headers.get('oai-authenticated-user-id');if(!actor)return json({error:'Sign in to access the inventory workspace.'},401);
 if(!['GET','HEAD'].includes(request.method)){let origin=request.headers.get('Origin');if(origin&&origin!==url.origin)return json({error:'Invalid origin'},403);if(request.headers.get('X-StockPilot')!=='1')return json({error:'Invalid request'},403)}

 try{
   const user=env.STOCK_OWNER||(await env.DB.prepare('SELECT identity FROM stockpilot_owner WHERE slot=1').bind().first())?.identity;
   if(!user)return json({error:'Owner configuration required'},403);
   if(path==='/api/team')return await teamApi(request,env.DB,actor,user);
   const member=actor===user?null:await env.DB.prepare('SELECT role,companies FROM stockpilot_members WHERE identity=?').bind(actor).first();
   if(actor!==user&&!member)return json({join:true,error:'Invitation required'},403);
   const role=member?.role||'owner';
   const allowed=member?JSON.parse(member.companies):null;
   const visible=async()=> (await accountList(env.DB,user)).filter(a=>!allowed||allowed.includes(a.id));
   if(member&&(path==='/api/weekly'||(path==='/api/accounts'&&request.method!=='GET')||(role==='viewer'&&request.method!=='GET')))return json({error:'Access denied'},403);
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
     if(data&&role==='viewer')data={demo:false,moves:[],products:data.products.map(({sku,name,brand,color,stock,image,productTag})=>({sku,name,brand:brand||'',color,stock,image,productTag}))};
     return json({account:id,accounts,role,cacheScope:encodeURIComponent(actor),revision:row?.revision||0,
       data,updatedAt:row?.updated_at||null});
   }
   if (!defaults.some(a=>a.id===id) && !await env.DB.prepare(
     'SELECT id FROM inventory_accounts WHERE owner_id=? AND id=?'
   ).bind(user,id).first()) return json({error:'Account not found'},404);
   if (path==='/api/workspace' && request.method==='PUT') return await saveWorkspace(request,env.DB,user,id);
   const prefix=id==='shared'?'products/':'products/'+key+'/';
   const suffix=id==='shared'?'':'?account='+encodeURIComponent(id);
 if(path==='/api/images'&&request.method==='POST'){let type=request.headers.get('Content-Type')?.split(';')[0];if(!['image/jpeg','image/png','image/webp'].includes(type))return json({error:'Upload JPG, PNG or WEBP only.'},400);let bytes=await request.arrayBuffer();if(bytes.byteLength>IMAGE_LIMIT||bytes.byteLength<10)return json({error:'Image must be under 5 MB.'},400);let b=new Uint8Array(bytes),valid=type==='image/png'?b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71:type==='image/jpeg'?b[0]===255&&b[1]===216:b[0]===82&&b[1]===73&&b[2]===70&&b[3]===70&&b[8]===87&&b[9]===69&&b[10]===66&&b[11]===80;if(!valid)return json({error:'Invalid image file.'},400);let id=crypto.randomUUID();await env.BUCKET.put(prefix+id,bytes,{httpMetadata:{contentType:type}});return json({url:'/api/images/'+id+suffix})}
 if(path.startsWith('/api/images/')&&request.method==='GET'){let id=path.split('/').at(-1);if(!/^[a-f0-9-]{36}$/.test(id))return json({error:'Invalid image'},400);let obj=await env.BUCKET.get(prefix+id);if(!obj)return json({error:'Image not found'},404);return new Response(obj.body,{headers:{'Content-Type':obj.httpMetadata?.contentType||'application/octet-stream','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})}
 return json({error:'Not found'},404);
 }catch(e){return json({error:'Cloud request failed. Please retry.'},500)}
}};
