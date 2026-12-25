import initial from './initial.js';
const origin='https://totorosasdvg.github.io';
const maxBytes=1500000;
function res(data,status=200){return Response.json(data,{status,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, PUT, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin'}})}
function secretStatus(env){return typeof env.ADMIN_SECRET!=='string'||!env.ADMIN_SECRET?'missing':env.ADMIN_SECRET.length<12?'too-short':'ready'}
async function auth(req,env){const header=req.headers.get('Authorization')||'',secret=env.ADMIN_SECRET;if(secretStatus(env)!=='ready'||header.length>2048)return false;let provided;try{if(header.startsWith('PortalKey ')){provided=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(header.slice(10)),c=>c.charCodeAt(0)))}else if(header.startsWith('Bearer ')){provided=header.slice(7)}else return false}catch{return false}const a=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(provided)),b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret));let diff=0;const x=new Uint8Array(a),y=new Uint8Array(b);for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0}
function url(s){if(s==='music.html')return true;try{const u=new URL(s);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password}catch{return false}}
function valid(c){return c&&typeof c.id==='string'&&/^[a-zA-Z0-9-]{1,120}$/.test(c.id)&&typeof c.name==='string'&&c.name.trim()&&c.name.length<=120&&typeof c.url==='string'&&c.url.length<=2048&&url(c.url)&&typeof c.category==='string'&&c.category.trim()&&c.category.length<=40&&typeof c.favorite==='boolean'&&['公開','限制存取','未確認'].includes(c.access)&&typeof c.image==='string'&&(c.image===''||c.image.length<=150000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(c.image)||c.image.length<=3000&&c.image.startsWith('https://')&&url(c.image))}
let initialized;
async function init(db){if(!initialized)initialized=db.batch([db.prepare('CREATE TABLE IF NOT EXISTS portal (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, cards TEXT NOT NULL)'),db.prepare('CREATE TABLE IF NOT EXISTS presence (id TEXT PRIMARY KEY, seen INTEGER NOT NULL)'),db.prepare('CREATE INDEX IF NOT EXISTS presence_seen ON presence(seen)'),db.prepare('CREATE TABLE IF NOT EXISTS auth_limits (id TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL)'),db.prepare('CREATE INDEX IF NOT EXISTS auth_limit_expiry ON auth_limits(expires)')]).catch(e=>{initialized=null;throw e});await initialized}
async function checkAdmin(req,env){
 const status=secretStatus(env);
 if(status!=='ready')return {status:503,error:status==='too-short'?'Cloudflare 的站長密鑰不足 12 字元，請重新設定後部署。':'Cloudflare 尚未設定站長密鑰，請先設定後部署。'};
 const db=env.DB;await init(db);
 const ip=req.headers.get('CF-Connecting-IP')||'unknown';
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.ADMIN_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(ip));
 const id=Array.from(new Uint8Array(sig),x=>x.toString(16).padStart(2,'0')).join('');
 const now=Date.now(),expiry=now+300000;
 const row=await db.prepare('INSERT INTO auth_limits(id,attempts,expires) VALUES (?,1,?) ON CONFLICT(id) DO UPDATE SET attempts=CASE WHEN expires<=? THEN 1 ELSE attempts+1 END, expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END WHERE expires<=? OR attempts<8 RETURNING attempts').bind(id,expiry,now,now,now).first();
 if(!row)return {status:429,error:'嘗試次數過多，請等 5 分鐘後再試。'};
 if(await auth(req,env)){await db.prepare('DELETE FROM auth_limits WHERE id=?').bind(id).run();return null}
 if(Math.random()<0.05)await db.prepare('DELETE FROM auth_limits WHERE expires<=?').bind(now).run();
 return {status:403,error:'密碼不符，請確認與 Cloudflare 設定完全相同。'};
}
async function body(req,max){const reader=req.body?.getReader();if(!reader)throw Error('資料格式錯誤');let n=0,chunks=[];while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max){await reader.cancel();throw Error('資料容量過大')}chunks.push(value)}const all=new Uint8Array(n);let i=0;for(const c of chunks){all.set(c,i);i+=c.byteLength}return JSON.parse(new TextDecoder().decode(all))}
export default {async fetch(req,env){
 const path=new URL(req.url).pathname,method=req.method;
 if(req.headers.has('Origin')&&req.headers.get('Origin')!==origin)return res({error:'來源不允許'},403);
 if(method==='OPTIONS')return res({ok:true});
 if(path==='/'&&method==='GET')return res({service:'Rinko Portal',status:'ready',adminStatus:secretStatus(env)});
 try{
 if((path==='/auth'&&method==='POST')||(path==='/cards'&&method==='PUT')){const failure=await checkAdmin(req,env);if(failure)return res({error:failure.error},failure.status);if(path==='/auth')return res({ok:true})}
 await init(env.DB);
 if(path==='/cards'&&method==='GET'){const row=await env.DB.prepare('SELECT revision,cards FROM portal WHERE id=1').first();return res({revision:row?.revision??0,cards:row?JSON.parse(row.cards):initial})}
 if(path==='/cards'&&method==='PUT'){let data;try{data=await body(req,maxBytes+5000)}catch{return res({error:'資料格式錯誤或容量過大'},400)}const {cards,revision}=data||{};if(!Array.isArray(cards)||cards.length>150||!cards.every(valid)||new Set(cards.map(x=>x.id)).size!==cards.length||!Number.isSafeInteger(revision)||revision<0)return res({error:'資料格式錯誤'},400);const normalized=cards.map(({id,name,url,category,image,access,favorite})=>({id,name,url,category,image,access,favorite}));const json=JSON.stringify(normalized);if(new TextEncoder().encode(json).length>maxBytes)return res({error:'縮圖總容量過大'},400);const result=revision===0?await env.DB.prepare('INSERT OR IGNORE INTO portal(id,revision,cards) VALUES(1,1,?)').bind(json).run():await env.DB.prepare('UPDATE portal SET revision=revision+1,cards=? WHERE id=1 AND revision=?').bind(json,revision).run();return result.meta.changes?res({revision:revision+1}):res({error:'資料已由其他裝置更新，請重新整理'},409)}
 if(path==='/presence'&&method==='POST'){let data;try{data=await body(req,256)}catch{return res({error:'資料格式錯誤'},400)}if(typeof data?.id!=='string'||!/^[-a-zA-Z0-9]{16,80}$/.test(data.id))return res({error:'資料格式錯誤'},400);const now=Date.now();await env.DB.batch([env.DB.prepare('DELETE FROM presence WHERE seen < ?').bind(now-120000),env.DB.prepare('INSERT INTO presence(id,seen) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET seen=excluded.seen').bind(data.id,now)]);const row=await env.DB.prepare('SELECT count(*) AS count FROM presence WHERE seen >= ?').bind(now-120000).first();return res({count:row?.count??0})}
 return res({error:'找不到頁面'},404)
 }catch{return res({error:'資料庫暫時無法使用'},503)}
}};
