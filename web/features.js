'use strict';
// Standard Code 128-B, including checksum and quiet zones.
const CODE128 = ('212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112').split(' ');
function barcodeSVG(code){
 const values=Array.from(code,c=>c.charCodeAt(0)-32);
 if(!values.length||values.some(v=>v<0||v>94))throw Error('Barcode must contain printable ASCII characters.');
 const checksum=(104+values.reduce((s,v,i)=>s+v*(i+1),0))%103;
 let x=10, bars='';
 for(const v of [104,...values,checksum,106]){let pattern=CODE128[v];for(let i=0;i<pattern.length;i++){let w=Number(pattern[i]);if(i%2===0)bars+='<rect x="'+x+'" y="0" width="'+w+'" height="60"/>';x+=w}}
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+(x+10)+' 60" preserveAspectRatio="none" role="img" aria-label="Code 128 barcode" shape-rendering="crispEdges">'+bars+'</svg>';
}
function newWarehouseCode(prefix,used){let code;do{code=prefix+'-'+crypto.randomUUID().replace(/-/g,'').slice(0,12).toUpperCase()}while(used.has(code));used.add(code);return code}
function fillWarehouseCodes(d){
 const used=new Set(d.products.flatMap(p=>[p.barcode,...p.lots.flatMap(l=>[l.barcode,l.lotBarcode])]).filter(Boolean));
 let changed=false;
 for(const p of d.products){
   const groups=new Map();
   for(const l of p.lots)if(l.lotBarcode&&!groups.has(l.number))groups.set(l.number,l.lotBarcode);
   for(const l of p.lots){
     if(!l.barcode){l.barcode=newWarehouseCode('BX',used);changed=true}
     if(!groups.has(l.number))groups.set(l.number,newWarehouseCode('LT',used));
     if(l.lotBarcode!==groups.get(l.number)){l.lotBarcode=groups.get(l.number);changed=true}
   }
 }
 return changed;
}
function printWarehouseLabels(labels){
 if(!labels.length){toast('No labels to print.');return}
 let html;try{html=labels.map(({p,code,number,box,qty,kind})=>'<article><div class="kind">'+esc(kind)+' LABEL</div><strong>'+esc(p.sku)+'</strong><div class="name">'+esc(p.name)+'</div><div class="info">Lot: '+esc(number)+(box?' &nbsp; Box: '+esc(box):'')+' &nbsp; Qty: '+fmt(qty)+'</div>'+barcodeSVG(code)+'<div class="code">'+esc(code)+'</div></article>').join('')}catch(err){toast(err.message);return}
 const w=window.open('','_blank');if(!w){toast('Allow pop-ups to open the print preview.');return}
 w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>'+esc(getAppearance(data.appearance).name)+' labels</title><style>*{box-sizing:border-box}body{font:14px Arial,sans-serif;margin:0;background:#f3f5f8;color:#111}.tools{padding:16px;display:flex;align-items:center;gap:12px;flex-wrap:wrap;background:white;border-bottom:1px solid #ddd}button,select{font:inherit;padding:9px 14px}button{background:#254fc6;color:white;border:none;border-radius:6px;cursor:pointer}main{display:flex;flex-wrap:wrap;gap:16px;padding:20px}article{width:80mm;height:50mm;background:#fff;border:1px solid #bbb;padding:2.4mm 3mm;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;overflow:hidden;break-inside:avoid}.kind{font-size:9px;font-weight:bold;letter-spacing:1px}strong{font-size:16px;line-height:1.2;overflow-wrap:anywhere}.name{font-size:11px;line-height:1.15;max-height:25px;overflow:hidden}.info{font-size:10px;margin:3px 0;overflow-wrap:anywhere}svg{width:100%;height:15mm;min-height:10mm;fill:#000}.code{font:11px monospace;margin:2px 0}body.small article{width:50mm;height:30mm;padding:1mm 2mm}body.small .kind{font-size:7px}body.small strong{font-size:11px}body.small .name{font-size:8px;max-height:9px}body.small .info{font-size:8px;margin:1px}body.small svg{height:9mm;min-height:7mm}body.small .code{font-size:8px;margin:1px}@media print{body{background:white}.tools{display:none}main{display:block;padding:0}article{border:0;margin:0;break-after:page}article:last-child{break-after:auto}}</style><style id="page">@page{size:80mm 50mm;margin:0}</style></head><body><div class="tools"><b>'+labels.length+' label(s)</b><label>Label size <select id="size"><option value="80">80 × 50 mm</option><option value="50">50 × 30 mm</option></select></label><button id="print">Print labels</button><span>Use actual size / 100% scale and matching paper size.</span></div><main>'+html+'</main></body></html>');w.document.close();
 w.document.getElementById('print').onclick=()=>w.print();w.document.getElementById('size').onchange=e=>{let small=e.target.value==='50';w.document.body.classList.toggle('small',small);w.document.getElementById('page').textContent=small?'@page{size:50mm 30mm;margin:0}':'@page{size:80mm 50mm;margin:0}'};
}
// Excel .xlsx (Office Open XML, zipped with uncompressed entries).
const xmlEsc=v=>String(v??'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
function xlsxZip(files){
 const enc=new TextEncoder(),crc=b=>{let n=-1;for(const v of b){n^=v;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xEDB88320:0)}return(n^-1)>>>0};
 const bytes=[],central=[];let offset=0,centralSize=0;
 const hdr=(n,fields)=>{let a=new Uint8Array(n),d=new DataView(a.buffer);for(let [o,v,s] of fields)s===2?d.setUint16(o,v,true):d.setUint32(o,v,true);return a};
 for(const [name,content] of Object.entries(files)){let n=enc.encode(name),b=enc.encode(content),c=crc(b),local=hdr(30,[[0,0x04034b50],[4,20,2],[14,c],[18,b.length],[22,b.length],[26,n.length,2]]),dir=hdr(46,[[0,0x02014b50],[4,20,2],[6,20,2],[16,c],[20,b.length],[24,b.length],[28,n.length,2],[42,offset]]);bytes.push(local,n,b);central.push(dir,n);offset+=local.length+n.length+b.length;centralSize+=dir.length+n.length}
 let end=hdr(22,[[0,0x06054b50],[8,central.length/2,2],[10,central.length/2,2],[12,centralSize],[16,offset]]);return new Blob([...bytes,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
}
function workbook(sheets){
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships',pack='http://schemas.openxmlformats.org/package/2006/relationships';
 const entries=Object.entries(sheets),files={};
 files['[Content_Types].xml']='<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+entries.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>';
 files['_rels/.rels']='<Relationships xmlns="'+pack+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>';
 files['xl/workbook.xml']='<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+entries.map(([name],i)=>'<sheet name="'+xmlEsc(name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>';
 files['xl/_rels/workbook.xml.rels']='<Relationships xmlns="'+pack+'">'+entries.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'</Relationships>';
 for(const [i,[,rows]] of entries.entries()){const col=j=>{let s='';for(j++;j>0;j=Math.floor((j-1)/26))s=String.fromCharCode(65+(j-1)%26)+s;return s};files['xl/worksheets/sheet'+(i+1)+'.xml']='<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+rows[0].map((v,j)=>'<col min="'+(j+1)+'" max="'+(j+1)+'" width="'+Math.min(34,Math.max(14,String(v).length+4))+'" customWidth="1"/>').join('')+'</cols><sheetData>'+rows.map((row,r)=>'<row r="'+(r+1)+'">'+row.map((v,j)=>{let a=col(j)+(r+1);return typeof v==='number'&&Number.isFinite(v)?'<c r="'+a+'"><v>'+v+'</v></c>':'<c r="'+a+'" t="inlineStr"><is><t xml:space="preserve">'+xmlEsc(v)+'</t></is></c>'}).join('')+'</row>').join('')+'</sheetData><autoFilter ref="A1:'+col(rows[0].length-1)+Math.max(1,rows.length)+'"/></worksheet>'}
 return xlsxZip(files)
}
function downloadWorkbook(name,sheets){const a=document.createElement('a'),url=URL.createObjectURL(workbook(sheets));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}

// Read values from the first worksheet. No macro or formula evaluation.
async function excelPartReader(file){
  if(file.size>20*1024*1024)throw Error('Excel file exceeds 20 MB. Split the file or use CSV.');
  const buffer=await file.arrayBuffer(),view=new DataView(buffer),text=new TextDecoder();
  const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
  let end=buffer.byteLength-22;
  while(end>=0&&end>buffer.byteLength-65600&&u32(end)!==0x06054b50)end--;
  if(end<0||u32(end)!==0x06054b50)throw Error('Use an unencrypted .xlsx workbook or CSV.');
  let pos=u32(end+16);
  const entries=new Map();
  for(let n=0;n<u16(end+10);n++){
    if(u32(pos)!==0x02014b50)throw Error('Invalid Excel directory.');
    const len=u16(pos+28),path=text.decode(new Uint8Array(buffer,pos+46,len));
    entries.set(path,{method:u16(pos+10),size:u32(pos+20),offset:u32(pos+42)});
    pos+=46+len+u16(pos+30)+u16(pos+32);
  }
  let budget=24*1024*1024;
  return async path=>{
    const part=entries.get(path);if(!part)return '';
    const {method,size,offset}=part;
    const start=offset+30+u16(offset+26)+u16(offset+28);
    if(![0,8].includes(method))throw Error('Unsupported workbook compression. Use CSV.');
    let stream=new Blob([new Uint8Array(buffer,start,size)]).stream();
    if(method===8)stream=stream.pipeThrough(new DecompressionStream('deflate-raw'));
    const reader=stream.getReader(),chunks=[];
    while(true){
      const {done,value}=await reader.read();if(done)break;
      budget-=value.byteLength;
      if(budget<0){await reader.cancel();throw Error('Workbook too large. Split the file or use CSV.')}
      chunks.push(value);
    }
    return new Blob(chunks).text();
  };
}
async function uploadRows(file){
  if(!/\.xlsx$/i.test(file.name))return file.text();
  const read=await excelPartReader(file);
  function xml(raw){
    if(!raw||/<!DOCTYPE/i.test(raw))throw Error('Invalid workbook. Export the first sheet as CSV.');
    const doc=new DOMParser().parseFromString(raw,'application/xml');
    if(doc.querySelector('parsererror'))throw Error('Invalid Excel sheet.');
    return doc;
  }
  const sheet=xml(await read('xl/workbook.xml')).querySelector('sheet');
  const id=sheet?.getAttribute('r:id');
  const link=[...xml(await read('xl/_rels/workbook.xml.rels')).querySelectorAll('Relationship')].find(el=>el.getAttribute('Id')===id);
  const target=link?.getAttribute('Target')||'';
  const path=target.startsWith('/')?target.slice(1):'xl/'+target;
  if(!path.startsWith('xl/worksheets/'))throw Error('Place inventory on the first worksheet.');
  const rich=el=>[...el.querySelectorAll('t')].map(t=>t.textContent).join('');
  const strings=await read('xl/sharedStrings.xml');
  const shared=strings?[...xml(strings).querySelectorAll('si')].map(rich):[];
  const rows=[];
  for(const row of xml(await read(path)).querySelectorAll('sheetData row')){
    const values=[];
    for(const cell of row.querySelectorAll('c')){
      const col=cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
      const index=col?[...col].reduce((n,ch)=>26*n+ch.charCodeAt(0)-64,0)-1:values.length;
      const type=cell.getAttribute('t'),v=cell.querySelector('v')?.textContent;
      if(index>255&&v===undefined)continue;
      if(index>255||type==='e'||(cell.querySelector('f')&&v===undefined))throw Error('Check columns and formula results on the first sheet.');
      values[index]=type==='inlineStr'?rich(cell):type==='s'?shared[Number(v)]:v||'';
    }
    if(values.some(v=>v?.trim()))rows.push(Array.from(values,v=>v||''));
  }
  if(rows.length<2)throw Error('Add headers and at least one item on the first worksheet.');
  return csv(rows[0],rows.slice(1));
}
