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
