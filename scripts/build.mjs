import {readFileSync,writeFileSync,mkdirSync,rmSync,cpSync,readdirSync} from 'node:fs';
const files={},types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'};
for(const name of readdirSync('web')){let ext=name.slice(name.lastIndexOf('.'));if(types[ext])files['/'+name]={body:readFileSync('web/'+name,'utf8'),type:types[ext]}}
rmSync('dist',{recursive:true,force:true});mkdirSync('dist/server',{recursive:true});mkdirSync('dist/.openai',{recursive:true});writeFileSync('dist/server/index.js','const ASSETS='+JSON.stringify(files)+';\n'+readFileSync('worker/index.js','utf8'));cpSync('.openai/hosting.json','dist/.openai/hosting.json');cpSync('drizzle','dist/drizzle',{recursive:true});
