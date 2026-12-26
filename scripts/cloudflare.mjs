import './build.mjs';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
// Keep the standard worker dependency-free. Workers may cap native PBKDF2.
const source=readFileSync('dist/server/index.js','utf8');
const native="const bytes=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:600000},key,256);";
if(source.split(native).length!==2)throw Error('Review Cloudflare PBKDF2 compatibility before deploying');
const replacement=`let bytes;
 try { bytes=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:600000},key,256); }
 catch(error){
  if(error.name!=='NotSupportedError')throw error;
  bytes=await pbkdf2Async(sha256,enc.encode(password),enc.encode(salt),{c:600000,dkLen:32});
 }`;
mkdirSync('.cloudflare',{recursive:true});
writeFileSync('.cloudflare/worker.mjs',`import {pbkdf2Async} from '@noble/hashes/pbkdf2.js';
import {sha256} from '@noble/hashes/sha2.js';
`+source.replace(native,replacement));

// Keep the standard R2 build intact. Adapt the Cloudflare deployment to KV.
const worker = readFileSync('.cloudflare/worker.mjs','utf8');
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
