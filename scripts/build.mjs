import {buildSync} from "esbuild";
import {existsSync,readFileSync,writeFileSync,mkdirSync,rmSync,cpSync,readdirSync} from 'node:fs';
const files={},types={'.png':'image/png','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'};
for(const name of readdirSync('web')){let ext=name.slice(name.lastIndexOf('.'));if(types[ext])files['/'+name]={body:readFileSync('web/'+name,ext==='.png'?'base64':'utf8'),type:types[ext]}}
const codeReader=buildSync({entryPoints:['scripts/barcode-client.js'],bundle:true,minify:true,format:'iife',target:'es2020',write:false}).outputFiles[0].text;
files['/barcode-reader.js']={type:types['.js'],body:'/* ZXing JS (Apache-2.0). See /barcode-license.txt */\n'+codeReader};
const notices=['@zxing/library/LICENSE','ts-custom-error/LICENSE','@zxing/text-encoding/LICENSE.md']
 .filter(file=>existsSync('node_modules/'+file))
 .map(file=>file+'\n'+readFileSync('node_modules/'+file,'utf8')).join('\n\n');
files['/barcode-license.txt']={type:'text/plain; charset=utf-8',body:notices};
rmSync('dist',{recursive:true,force:true});mkdirSync('dist/server',{recursive:true});mkdirSync('dist/.openai',{recursive:true});writeFileSync('dist/server/index.js','const ASSETS='+JSON.stringify(files)+';\n'+readFileSync('worker/index.js','utf8'));cpSync('.openai/hosting.json','dist/.openai/hosting.json');cpSync('drizzle','dist/drizzle',{recursive:true});
