// Cloudflare-only credential format v1. Never store the derived credential.
async function stockpilotCredentials(form) {
 const fields = Object.fromEntries(new FormData(form));
 if (form.elements.password.minLength === 15 && fields.password.trim().length < 15)
   throw Error('Choose a password of at least 15 characters.');
 const enc = new TextEncoder();
 const email = fields.email.trim().toLowerCase();
 const key = await crypto.subtle.importKey('raw', enc.encode(fields.password), 'PBKDF2', false, ['deriveBits']);
 const salt = enc.encode('stockpilot:keycarein:v1:' + email);
 const bytes = await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},key,256);
 fields.password = 'v1.' + btoa(String.fromCharCode(...new Uint8Array(bytes)));
 return fields;
}
