import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
// The API user and its data directory are trusted. Exports never include this key or raw checkpoints.
function key(dir:string){
 const file=join(dir,'.session-key');
 if(!existsSync(file)){try{writeFileSync(file,randomBytes(32),{mode:0o600,flag:'wx'})}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e}}
 return readFileSync(file);
}
export function sealState(dir:string,body:string,privateMode:boolean){
 if(!privateMode)return body;
 const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(dir),nonce);
 const ciphertext=Buffer.concat([cipher.update(body,'utf8'),cipher.final()]);
 return ['sealed-v1',nonce.toString('base64'),cipher.getAuthTag().toString('base64'),ciphertext.toString('base64')].join('.');
}
export function openState(dir:string,s:string){
 if(!s.startsWith('sealed-v1.'))return JSON.parse(s);
 const [,iv,tag,body]=s.split('.');const cipher=createDecipheriv('aes-256-gcm',key(dir),Buffer.from(iv,'base64'));
 cipher.setAuthTag(Buffer.from(tag,'base64'));return JSON.parse(Buffer.concat([cipher.update(Buffer.from(body,'base64')),cipher.final()]).toString());
}

