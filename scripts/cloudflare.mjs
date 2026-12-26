import './build.mjs';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
// Keep the non-Cloudflare build and its password format independent.
const source = readFileSync('dist/server/index.js','utf8');
const split = source.indexOf('\n');
const assets = JSON.parse(source.slice('const ASSETS='.length,split-1));
function once(source, needle, value) {
 if (source.split(needle).length !== 2) throw Error('Review Cloudflare adaptation: '+needle);
 return source.replace(needle,()=>value);
}
const team = assets['/team.js'];
team.body = readFileSync('scripts/client-password.js','utf8') + once(team.body,
 'JSON.stringify(Object.fromEntries(new FormData(form)))',
 'JSON.stringify(await stockpilotCredentials(form))');
const server = source.slice(split);
const start = server.indexOf('async function verifier(');
const end = server.indexOf('function same(', start);
if(start<0 || end<start) throw Error('Review verifier');
let worker = 'const ASSETS='+JSON.stringify(assets)+';'+server.slice(0,start)
 +readFileSync('scripts/edge-verifier.js','utf8')+server.slice(end);
worker = once(worker,'await verifier(password,salt)','await verifier(password,salt,env)');
worker = once(worker,'await verifier(password,row?.salt||crypto.randomUUID())',
 'await verifier(password,row?.salt||crypto.randomUUID(),env)');
worker = once(worker,'password.length>128',String.raw`!/^v1\.[A-Za-z0-9+/]{43}=$/.test(password)`);
mkdirSync('.cloudflare',{recursive:true});
const adapter = `
function imageBucket(kv) {
 return {
  put(key, bytes, options) {
   return kv.put(key, bytes, {metadata: options.httpMetadata});
  },
  async get(key) {
   const {value, metadata} = await kv.getWithMetadata(key, 'arrayBuffer');
   return value === null ? null : {body:value, httpMetadata:metadata};
  }
 };
}
`;
if (!worker.includes('env.BUCKET.put') || !worker.includes('env.BUCKET.get')) {
 throw Error('Check image storage adapter before deploying');
}
writeFileSync('.cloudflare/worker.mjs',adapter + worker.replaceAll('env.BUCKET.', 'imageBucket(env.IMAGES).'));
