function barcodeStudio(){
 return `<div id="labelStudio"><style>
 #labelStudio{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,350px),1fr));gap:16px;align-items:start}
 #labelStudio .panel{padding:20px;min-width:0;margin:0}
 #labelStudio h2{margin:0 0 14px;font-size:17px}
 #labelStudio .lr{display:flex;align-items:end;gap:10px;flex-wrap:wrap;margin:12px 0}
 #labelStudio .field{flex:1;min-width:100px}
 #labelStudio :is(input,select,textarea){width:100%;min-width:0}
 #labelStudio textarea{font:12px monospace;white-space:pre}
 #labelStudio [hidden]{display:none!important}
 #labelPreview{background:#f1f3f6;padding:24px 12px;display:grid;place-items:center;border-radius:12px;min-height:170px;margin:14px 0}
 #labelPreview canvas{width:min(100%,360px);box-shadow:0 4px 16px #18243517}
 #labelList{max-height:240px;overflow:auto}
 #labelList button{display:block;width:100%;text-align:left;padding:10px;background:white;color:#253045;border:0;border-bottom:1px solid #eee;overflow-wrap:anywhere}
 #labelList button[aria-current=true]{background:#edf4ff;color:#174b99}
 #labelStudio #lbInventory input[type=checkbox]{width:17px;height:17px;flex:none;accent-color:var(--action-ink)}
 #lbInventory label:not(.field){display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px}
 #lbChoices{max-height:275px;overflow:auto;border:1px solid var(--line);border-radius:10px}
 #lbChoices .lb-row{display:grid;grid-template-columns:minmax(0,1fr) 26% 20%;align-items:center;gap:8px;padding:9px;border-bottom:1px solid var(--line)}
 #lbChoices .lb-row:has(:checked){background:var(--action-soft)}
 #lbChoices span{overflow-wrap:anywhere;font-weight:600}
 #lbChoices small{display:block;color:var(--muted);font-weight:400}
 #lbCount{margin-right:auto;font-size:13px}
 </style><section class="panel"><h2>Label details</h2>
 <label class="field">Create from<select id="lbMode"><option value="one">Single barcode</option><option value="inventory">Bulk · Select from inventory</option><option value="many">Bulk · Excel / CSV / paste</option></select></label>
 <div id="lbOne"><div class="lr"><label class="field">Inventory product<select id="lbProduct"><option value="">Enter details manually</option>${data.products.map((p,i)=>'<option value="'+i+'">'+esc(p.sku+' · '+p.name)+'</option>').join('')}</select></label></div>
 <label class="field">Product name<input id="lbName" placeholder="Product or label title"></label>
 <div class="lr"><label class="field">SKU<input id="lbSku"></label><label class="field">Box Number<input id="lbBox"></label></div>
 <div class="lr"><label class="field">Barcode value<input id="lbCode" placeholder="Defaults to SKU"></label><button class="secondary" id="lbAuto">Generate ID</button></div>
 <div class="lr"><label class="field">Selling price (₹, optional)<input id="lbPrice" type="number" min="0" step=".01"></label></div><div class="lr"><label class="field">MRP (₹, optional)<input id="lbMrp" inputmode="decimal" placeholder="Leave blank to omit"></label><label class="field">Copies<input id="lbCopies" type="number" min="1" value="1"></label></div></div>
 <div id="lbInventory" hidden>
 <div class="lr"><label class="field">Find products<input id="lbSearch" type="search" placeholder="Product, SKU, barcode, tag or category"></label></div>
 <div class="lr"><label class="field">Copies per selected SKU<input id="lbEach" type="number" min="1" max="1000" value="1"></label><button class="secondary" id="lbApply">Apply copies</button></div>
 <div class="lr"><label><input type="checkbox" id="lbAll"> Select all matching</label><button class="inv-link" id="lbClear">Clear selection</button></div>
 <small>Selected products · MRP (₹, optional) · Copies</small><div id="lbChoices"></div>
 <div class="lr"><strong id="lbCount" role="status"></strong><label><input type="checkbox" id="lbShowPrice"> Include selling price</label></div>
 <p class="note">Uses saved barcodes, or SKU if blank. Selections stay when you search. Up to 1,000 labels per batch.</p>
 </div>
 <div id="lbMany" hidden><div class="lr"><button id="lbTemplate" class="secondary">Download template</button><button id="lbUpload" class="secondary">Upload sheet</button></div>
 <label class="field">Paste rows with headers<textarea id="lbRows" rows="7" placeholder="Product name,SKU,Barcode,Box Number,Price,Copies,MRP"></textarea></label><p class="note">One row per label design. Blank Barcode uses SKU. Format codes as text to keep leading zeros.</p></div>
 <h2>Print settings</h2><div class="lr"><label class="field">Printer<select id="lbPrinter"><option value="roll">Thermal · roll</option><option value="sheet">Normal · A4</option></select></label>
 <label class="field">Label size (mm)<select id="lbSize">${['38x25','50x25','50x30','60x40','80x50','100x50','100x150','Custom'].map(s=>'<option '+(s==='50x30'?'selected':'')+' value="'+s+'">'+s.replace('x',' × ')+'</option>').join('')}</select></label></div>
 <div class="lr" hidden id="lbCustom"><label class="field">Width (mm)<input id="lbWidth" type="number" value="50"></label><label class="field">Height (mm)<input id="lbHeight" type="number" value="30"></label></div>
 <button class="primary" id="lbBuild">Generate labels</button></section>
 <section class="panel"><h2>Print preview</h2><div id="lbStatus" role="status"></div><div id="labelPreview">Enter details to preview a label</div>
 <div id="lbActions" hidden><div class="lr"><button id="lbPrint" class="primary">Print all</button><button id="lbPdf" class="secondary">Download PDF</button><button id="lbPng" class="secondary">PNG · selected</button></div><p class="note">Print at 100% scale with matching paper size, no margins or headers. Test one label before printing a batch.</p><div id="labelList"></div></div></section></div>`;
}
function labelSheet(text){
 const [head,...rows]=parseCSV(text), keys=(head||[]).map(norm);
 if(!keys.some(k=>['sku','barcode','barcodevalue'].includes(k)))throw Error('Include SKU or Barcode headers.');
 return rows.map(row=>{
  const read=(...names)=>String(row[keys.findIndex(k=>names.includes(k))]??'').trim();
  return {name:read('name','productname'),sku:read('sku'),code:read('barcode','barcodevalue'),box:read('boxnumber','boxno'),price:read('price'),mrp:read('mrp','mrpinr'),copies:read('copies','qty','quantity')||'1'};
 });
}
function labelPlan(rows,w,h,a4){
 if(!(w>=25&&w<=200&&h>=15&&h<=280))throw Error('Use width 25–200 mm and height 15–280 mm.');
 const cols=a4?Math.floor(202/(w+2)):1,lines=a4?Math.floor(289/(h+2)):1;
 const slots=[];
 rows.forEach((r,i)=>{
  if(r.mrp && !/^\d{1,10}(?:\.\d{1,2})?$/.test(r.mrp))throw Error('Enter a valid MRP with up to two decimal places on row '+(i+1)+'.');
  r.code=r.code||r.sku;
  const n=Number(r.copies);
  if(!/^[ -~]+$/.test(r.code)||!Number.isInteger(n)||n<1||r.price&&(!Number.isFinite(+r.price)||+r.price<0))throw Error('Check barcode, price and copies on row '+(i+1)+'. Use English letters, digits or symbols.');
  if((w-2)/(55+11*r.code.length)<0.19)throw Error('Choose a wider label for '+r.code+' to keep the bars readable.');
  if(slots.length+n>1000)throw Error('Generate up to 1,000 labels per batch.');
  for(let j=0;j<n;j++)slots.push(i);
 });
 if(!slots.length)throw Error('Add at least one label.');
 return {rows,w,h,cols,lines,slots,pw:a4?210:w,ph:a4?297:h,per:cols*lines,margin:a4?5:0};
}
function drawLabel(plan,index){
 const r=plan.rows[index],c=document.createElement('canvas'),g=c.getContext('2d');
 const scale=Math.min(16,2400/Math.max(plan.w,plan.h));
 const W=c.width=Math.round(plan.w*scale),H=c.height=Math.round(plan.h*scale);
 g.fillStyle='white';g.fillRect(0,0,W,H);g.fillStyle='black';g.textAlign='center';g.textBaseline='middle';
 const text=(s,y,size)=>{g.font='600 '+Math.min(H*size,W*.085)+'px Arial';g.fillText(s,W/2,H*y,W*.93)};
 const hasMrp=!!r.mrp;
 text(r.name||r.sku,hasMrp?.064:.105,hasMrp?.098:.12);
 if(hasMrp)text('MRP ₹'+Number(r.mrp).toFixed(2),.272,.1);
 text([r.name&&r.sku,r.box&&'Box '+r.box,r.price&&'₹'+r.price].filter(Boolean).join('   ·   '),hasMrp?.166:.255,hasMrp?.08:.094);
 const svg=barcodeSVG(r.code),units=Number(svg.match(/viewBox="0 0 (\d+)/)[1]);
 const step=Math.floor((W-2*scale)/units),left=Math.floor((W-step*units)/2);
 for(const [,x,width] of svg.matchAll(/<rect x="(\d+)" y="0" width="(\d+)"/g))g.fillRect(left+x*step,Math.round(H*.34),width*step,Math.floor(H*.45));
 text(r.code,.89,.105);return c;
}
// Embed each unique label once, then place copies using physical PDF points.
function labelPDF(p){
 const objects=[null,null,null],pages=[],pt=n=>(n*72/25.4).toFixed(4);
 const images=p.rows.map((_,i)=>{
  const c=drawLabel(p,i),bytes=atob(c.toDataURL('image/jpeg',1).split(',')[1]);
  const width=c.width,height=c.height;c.width=0;
  return objects.push('<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.length+' >>\nstream\n'+bytes+'\nendstream')-1;
 });
 for(let start=0;start<p.slots.length;start+=p.per){
  const ids=p.slots.slice(start,start+p.per);
  const ops=ids.map((id,k)=>'q '+pt(p.w)+' 0 0 '+pt(p.h)+' '+pt(p.margin+k%p.cols*(p.w+2))+' '+pt(p.ph-p.margin-p.h-Math.floor(k/p.cols)*(p.h+2))+' cm /L'+id+' Do Q\n').join('');
  const stream=objects.push('<< /Length '+ops.length+' >>\nstream\n'+ops+'endstream')-1;
  const refs=[...new Set(ids)].map(i=>'/L'+i+' '+images[i]+' 0 R').join(' ');
  pages.push(objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pt(p.pw)+' '+pt(p.ph)+'] /Resources << /XObject << '+refs+' >> >> /Contents '+stream+' 0 R >>')-1);
 }
 objects[1]='<< /Type /Catalog /Pages 2 0 R >>';
 objects[2]='<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map(i=>i+' 0 R').join(' ')+'] >>';
 let pdf='%PDF-1.4\n',xref='xref\n0 '+objects.length+'\n0000000000 65535 f \n';
 for(let i=1;i<objects.length;i++){xref+=String(pdf.length).padStart(10,'0')+' 00000 n \n';pdf+=i+' 0 obj\n'+objects[i]+'\nendobj\n'}
 pdf+=xref+'trailer\n<< /Size '+objects.length+' /Root 1 0 R >>\nstartxref\n'+pdf.length+'\n%%EOF';
 const bytes=new Uint8Array(pdf.length);for(let i=0;i<pdf.length;i++)bytes[i]=pdf.charCodeAt(i);
 return bytes;
}
function inventoryLabels(products,chosen,showPrice=false,mrps=new Map()){
 if(!chosen.size)throw Error('Select at least one product.');
 const seen=new Set();
 return Array.from(chosen,([i,copies])=>{
  const p=products[i],code=String(p.barcode||'').trim()||p.sku;
  if(seen.has(code))throw Error('Duplicate barcode: '+code+'. Check the selected SKUs.');
  seen.add(code);
  return {mrp:mrps.get(i)||"",name:p.name,sku:p.sku,code,box:p.boxNumber||'',price:showPrice&&p.salePrice>0?String(p.salePrice):'',copies};
 });
}
function setupLabels(){
 const el=id=>document.getElementById('lb'+id),v=id=>el(id).value.trim(),root=$('#labelStudio'),preview=$('#labelPreview'),list=$('#labelList');
 let plan;
 function reset(){plan=null;el('Actions').hidden=true;el('Status').textContent='';preview.textContent='Generate labels to preview';el('Many').hidden=v('Mode')!=='many';el('One').hidden=v('Mode')!=='one';el('Inventory').hidden=v('Mode')!=='inventory';el('Custom').hidden=v('Size')!=='Custom'}
 root.oninput=reset;
 const products=data.products,chosen=new Map(),mrps=new Map(),choices=el('Choices');
 let visible=[];
 function countLabels(){
  const total=[...chosen.values()].reduce((n,c)=>n+Number(c),0);
  el('Count').textContent=chosen.size+' selected · '+total+' labels';
  const n=visible.filter(i=>chosen.has(i)).length;
  el('All').checked=n>0&&n===visible.length;
  el('All').indeterminate=n>0&&n<visible.length;
  el('All').disabled=!visible.length;
 }
 function showChoices(){
  const terms=v('Search').toLowerCase().split(/\s+/);
  visible=[];
  choices.innerHTML=products.map((p,i)=>{
   const text=[p.name,p.sku,p.barcode,p.category,p.productTag,p.color,p.boxNumber,p.brand].join(' ').toLowerCase();
   if(!terms.every(t=>text.includes(t)))return '';
   visible.push(i);
   return '<div class="lb-row"><label><input type="checkbox" data-choose="'+i+'" '+(chosen.has(i)?'checked':'')+'><span>'+esc(p.name)+'<small>'+esc([p.sku,p.color,p.barcode||'Use SKU','Stock '+p.stock].filter(Boolean).join(' · '))+'</small></span></label><input inputmode="decimal" placeholder="MRP ₹" aria-label="MRP for '+esc(p.sku)+'" data-mrp="'+i+'" value="'+esc(mrps.get(i)||'')+'" '+(chosen.has(i)?'':'disabled')+'><input type="number" min="1" max="1000" data-copies="'+i+'" aria-label="Copies for '+esc(p.sku)+'" value="'+esc(chosen.get(i)??'1')+'" '+(chosen.has(i)?'':'disabled')+'></div>';
  }).join('')||'<p>No matching products.</p>';
  countLabels();
 }
 el('Mode').onchange=()=>{reset();if(v('Mode')==='inventory')showChoices()};
 el('Search').oninput=showChoices;
 el('All').onchange=()=>{
  for(const i of visible)if(el('All').checked){if(!chosen.has(i))chosen.set(i,'1')}else chosen.delete(i);
  showChoices();reset();
 };
 el('Clear').onclick=()=>{chosen.clear();mrps.clear();showChoices();reset()};
 el('Apply').onclick=()=>{
  if(!chosen.size)return toast('Select products first.');
  if(!el('Each').checkValidity()||!v('Each'))return toast('Choose 1 to 1,000 copies.');
  for(const i of chosen.keys())chosen.set(i,v('Each'));
  showChoices();reset();
 };
 choices.oninput=e=>{
  const {choose,copies,mrp}=e.target.dataset;
  if(mrp!==undefined)mrps.set(+mrp,e.target.value.trim());
  if(choose!==undefined){
   const input=e.target.closest('.lb-row').querySelector('[data-copies]');
   input.disabled=!e.target.checked;
   e.target.closest('.lb-row').querySelector('[data-mrp]').disabled=input.disabled;
   if(e.target.checked)chosen.set(+choose,input.value);else chosen.delete(+choose);
  }else if(copies!==undefined&&chosen.has(+copies))chosen.set(+copies,e.target.value);
  countLabels();
 };

 el('Product').onchange=()=>{
  const p=v('Product')?data.products[+v('Product')]:null;
  for(const [id,value] of Object.entries({Name:p?.name,Sku:p?.sku,Box:p?.boxNumber,Code:p?.barcode,Price:p?.salePrice,Mrp:''}))el(id).value=value??'';
  reset();
 };
 el('Auto').onclick=()=>{el('Code').value=newWarehouseCode('LB',new Set(barcodeEntries().map(b=>b.code)));reset()};
 el('Template').onclick=()=>downloadWorkbook(accountFile('barcode-labels.xlsx'),{Labels:[['Product name','SKU','Barcode','Box Number','Price','Copies','MRP']]});
 el('Upload').onclick=()=>{
  const picker=document.createElement('input');picker.type='file';picker.accept='.csv,.xlsx,.txt';
  picker.onchange=async()=>{try{const raw=await uploadRows(picker.files[0]);if(root.isConnected){el('Rows').value=raw;reset();el('Build').click()}}catch(e){toast(e.message)}};picker.click();
 };
 function select(i){preview.replaceChildren(drawLabel(plan,i));Array.from(list.children).forEach((b,j)=>b.setAttribute('aria-current',String(i===j)))}
 el('Build').onclick=()=>{
  reset();
  try{
   const rows=v('Mode')==='one'?[{name:v('Name'),sku:v('Sku'),code:v('Code'),box:v('Box'),mrp:v('Mrp'),price:v('Price'),copies:v('Copies')}]:v('Mode')==='inventory'?inventoryLabels(products,chosen,el('ShowPrice').checked,mrps):labelSheet(el('Rows').value);
   const [w,h]=v('Size')==='Custom'?[+v('Width'),+v('Height')]:v('Size').split('x').map(Number);
   plan=labelPlan(rows,w,h,v('Printer')==='sheet');
   el('Status').textContent=plan.slots.length+' labels · '+w+' × '+h+' mm · '+Math.ceil(plan.slots.length/plan.per)+' page(s) · '+plan.per+' per page';
   list.replaceChildren();rows.forEach((r,i)=>{let b=document.createElement('button');b.textContent=[r.name,r.code,'× '+r.copies].filter(Boolean).join(' · ');b.onclick=()=>select(i);list.append(b)});
   select(0);el('Actions').hidden=false;
  }catch(e){preview.textContent=e.message}
 };
 el('Png').onclick=()=>preview.querySelector('canvas').toBlob(blob=>download('label.png',blob,'image/png'));
 el('Pdf').onclick=()=>download('barcode-labels.pdf',labelPDF(plan),'application/pdf');
 el('Print').onclick=()=>{
  const p=plan,win=window.open('','_blank');if(!win)return toast('Allow pop-ups to print labels.');
  const doc=win.document;
  doc.write('<!doctype html><title>Barcode labels</title><style>@page{size:'+p.pw+'mm '+p.ph+'mm;margin:0}body{margin:0;background:#eee}section{background:white;box-sizing:border-box;display:grid;grid-template-columns:repeat('+p.cols+','+p.w+'mm);grid-auto-rows:'+p.h+'mm;gap:2mm;padding:'+p.margin+'mm;width:'+p.pw+'mm;break-after:page}section:last-child{break-after:auto}img{width:'+p.w+'mm;height:'+p.h+'mm}@media print{button{display:none}}</style><button>Print labels</button>');doc.close();
  doc.querySelector('button').onclick=()=>win.print();
  const urls=p.rows.map((_,i)=>drawLabel(p,i).toDataURL());let page;
  p.slots.forEach((id,k)=>{if(k%p.per===0){page=doc.createElement('section');doc.body.append(page)}const img=doc.createElement('img');img.src=urls[id];page.append(img)});
  Promise.all(Array.from(doc.images,img=>img.decode())).then(()=>win.print());
 };
}
