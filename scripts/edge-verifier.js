// Per-user random DB salt and an independent 256-bit Worker secret.
async function verifier(password, salt, env) {
 if (!env.STOCK_PEPPER || env.STOCK_PEPPER.length < 32) throw Error('Missing STOCK_PEPPER');
 const enc = new TextEncoder();
 const key = await crypto.subtle.importKey('raw',enc.encode(env.STOCK_PEPPER),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const bytes = await crypto.subtle.sign('HMAC',key,enc.encode(salt + ':' + password));
 return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}
