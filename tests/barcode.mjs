// Run after the normal build. Load the shipped fallback without a camera or network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import worker from '../dist/server/index.js';

const response=await worker.fetch(new Request('https://stockpilot.test/barcode-reader.js'),{});
assert.equal(response.status,200,'Build the worker before running the barcode test');
assert.match(response.headers.get('content-type'),/javascript/);
const app=vm.createContext({TextEncoder,TextDecoder,crypto});
vm.runInContext('globalThis.window=globalThis.self=globalThis',app);
vm.runInContext(await response.text(),app,{filename:'barcode-reader.js'});
assert.equal(typeof app.stockPilotReadCode,'function');
for(const name of ['features','labels']){
  vm.runInContext(readFileSync('web/'+name+'.js','utf8'),app,{filename:name+'.js'});
}

// Use the same RGBA channel order and opacity as getImageData().
function frame(width,height){
  const pixels=new Uint8ClampedArray(width*height*4).fill(255);
  function bar(x,y,w,h){
    assert.ok(w>0&&h>0&&x>=0&&y>=0&&x+w<=width&&y+h<=height);
    for(let row=y;row<y+h;row++){
      for(let i=4*(row*width+x),end=i+4*w;i<end;i+=4){
        pixels[i]=pixels[i+1]=pixels[i+2]=0;
      }
    }
  }
  return {bar,read:()=>app.stockPilotReadCode(pixels,width,height)};
}
function rasterize(svg,scale){
  const [,w,h]=svg.match(/viewBox="0 0 (\d+) (\d+)"/);
  const image=frame(w*scale,h*scale);
  for(const [,x,y,width,height] of svg.matchAll(/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)"\/>/g)){
    image.bar(x*scale,y*scale,width*scale,height*scale);
  }
  return image;
}

// Exercise the print layout's actual bar spacing independently of SVG scaling.
// Text outside the barcode is immaterial to the midline used for decoding.
function labelCanvas(){
  const canvas={getContext:()=>context};
  const context={
    fillText(){},
    fillRect(x,y,w,h){
      if(this.fillStyle==='white')canvas.image=frame(canvas.width,canvas.height);
      else canvas.image.bar(x,y,w,h);
    }
  };
  return canvas;
}
app.document={createElement:tag=>{assert.equal(tag,'canvas');return labelCanvas()}};
const lot={number:'L-001',box:'B-001',qty:5};
const products=[
  {sku:'XC-145',name:'Charger',barcode:'0012345678905',lots:[lot]},
  {sku:'SD-X4/Fusion-01',name:'Dashcam',barcode:'',lots:[]}
];
assert.equal(app.fillWarehouseCodes({products}),true);
assert.match(lot.barcode,/^BX-[A-F0-9]{12}$/);
assert.match(lot.lotBarcode,/^LT-[A-F0-9]{12}$/);
const labels=app.inventoryLabels(products,new Map([[0,1],[1,1]]));
assert.equal(labels[0].code,products[0].barcode);
assert.equal(labels[1].code,products[1].sku);
const cases=[
  ['product with leading zeros',labels[0].code],
  ['box',lot.barcode],['lot',lot.lotBarcode],
  ['SKU fallback',labels[1].code]
];
for(const [kind,code] of cases){
  const svg=app.barcodeSVG(code);
  for(const scale of [2,3]){
    assert.equal(rasterize(svg,scale).read(),code,kind+' at '+scale+' pixels per module');
  }
  for(const a4 of [false,true]){
    const plan=app.labelPlan([{code,sku:code,copies:1}],50,30,a4);
    assert.equal(app.drawLabel(plan,0).image.read(),code,kind+' on '+(a4?'A4':'single label'));
  }
}
assert.equal(frame(640,240).read(),'','A blank frame must not replay the previous value');
assert.throws(()=>app.barcodeSVG(''),/printable ASCII/);
assert.throws(()=>app.labelPlan([{code:lot.barcode,copies:1}],25,15,false),/wider label/);
console.log('Bundled barcode reader passed Code 128 product, box, lot, SKU, print-layout and blank-frame checks.');
