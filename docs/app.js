'use strict';
const $=id=>document.getElementById(id), api=(window.PORTAL_API||'').replace(/\/$/,'');
let cards=[], revision=0, token='', category='全部', selected=null, upload='', ready=false, saving=false;
const symbols={'閱讀學習':'Aa','音樂娛樂':'♫','旅遊':'✈','生活管理':'⌂','投資研究':'↗'},colors={'閱讀學習':'learn','音樂娛樂':'music','旅遊':'travel','生活管理':'life','投資研究':'invest'};
const el=(t,c,s)=>{const x=document.createElement(t);if(c)x.className=c;if(s!==undefined)x.textContent=s;return x};
function message(s){$('status').textContent=s;$('status').hidden=!s}
function safeUrl(s){if(s==='music.html')return true;try{const u=new URL(s);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password}catch{return false}}
function safeImg(s){return s===''||(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s)&&s.length<=150000)||(/^https:\/\//.test(s)&&safeUrl(s)&&s.length<=3000)}

const autoCache=new Map();
function normalizedUrl(s){s=s.trim();return s==='music.html'||!s||/^https?:\/\//i.test(s)?s:'https://'+s}
function autoTarget(raw,access){
 if(access!=='公開'||raw==='music.html')return null;
 try{const u=new URL(normalizedUrl(raw));const h=u.hostname.toLowerCase();if(u.protocol!=='https:'||u.username||u.password||!h.includes('.')||h.includes(':')||/^[0-9.]+$/.test(h)||/\.(local|internal|localhost|lan|test|invalid|home|onion)$/.test(h))return null;u.search='';u.hash='';return u}catch{return null}
}
function attrs(tag){const a={};for(const m of tag.matchAll(/([^\s=<>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))a[m[1].toLowerCase()]=(m[2]??m[3]??m[4]).replace(/&amp;/gi,'&');return a}
function metadataImages(head,base){
 const candidates=[];
 for(const tag of head.matchAll(/<meta\b[^>]*>|<link\b[^>]*>/gi)){
 const a=attrs(tag[0]),key=(a.property||a.name||'').toLowerCase(),rel=(a.rel||'').toLowerCase();
 const isPhoto=['og:image','og:image:secure_url','twitter:image','twitter:image:src'].includes(key);
 const isIcon=/(^|\s)(icon|apple-touch-icon)(\s|$)/.test(rel);
 const value=isPhoto?a.content:isIcon?a.href:null;
 if(value)try{const u=new URL(value,base);if(autoTarget(u.href,'公開')&&safeImg(u.href))candidates.push({url:u.href,icon:!isPhoto})}catch{}
 }
 return candidates.sort((a,b)=>Number(a.icon)-Number(b.icon));
}
async function autoImages(raw,access){
 const u=autoTarget(raw,access);if(!u)return [];
 if(!autoCache.has(u.href)){
 const task=(async()=>{
 const fallback=[{url:u.origin+'/favicon.ico',icon:true},{url:'https://www.google.com/s2/favicons?sz=128&domain='+encodeURIComponent(u.hostname),icon:true}];
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),3500);
 try{const r=await fetch(u.href,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal});if(!r.ok||!r.headers.get('content-type')?.includes('text/html')||!r.body)return fallback;
 const reader=r.body.getReader(),decoder=new TextDecoder();let html='',bytes=0;try{while(bytes<131072&&!/<\/head\s*>/i.test(html)){const {done,value}=await reader.read();if(done)break;bytes+=value.length;html+=decoder.decode(value,{stream:true})}}finally{reader.cancel().catch(()=>{})}
 return [...metadataImages(html.split(/<\/head\s*>/i)[0],u.href),...fallback];
 }catch{return fallback}finally{clearTimeout(timer)}
 })();autoCache.set(u.href,task);
 if(autoCache.size>160)autoCache.delete(autoCache.keys().next().value);
 }
 return autoCache.get(u.href)
}
function showImages(im,items,current,onDone){
 let index=0;im.referrerPolicy='no-referrer';
 function next(){if(!current())return;im.hidden=true;const item=items[index++];if(!item){im.removeAttribute('src');onDone?.(null);return}im.classList.toggle('auto-icon',item.icon);im.onload=()=>{if(current()){im.hidden=false;onDone?.(item)}};im.onerror=next;im.src=item.url}
 next()
}
function cardImage(c,thumb){
 const im=el('img');im.alt='';im.hidden=true;im.loading='lazy';thumb.append(im);
 const current=()=>true;
 const automatic=()=>autoImages(c.url,c.access).then(items=>{if(thumb.isConnected)showImages(im,items,()=>thumb.isConnected)});
 if(c.image&&safeImg(c.image)){showImages(im,[{url:c.image,icon:false}],current,item=>{if(!item)automatic()})}else automatic();
}
let previewVersion=0,previewTimer;

function render(){
 const cats=[...new Set(cards.map(c=>c.category))]; if(!['全部','收藏',...cats].includes(category))category='全部';
 $('categories').replaceChildren(); $('cats').replaceChildren(...cats.map(c=>{const o=el('option');o.value=c;return o}));
 for(const c of ['全部','收藏',...cats]){const b=el('button',category===c?'active':'',c==='收藏'?'★ 收藏':c);b.onclick=()=>{category=c;render()};$('categories').append(b)}
 const q=$('search').value.toLowerCase().trim(), shown=cards.filter(c=>(category==='全部'||category==='收藏'&&c.favorite||c.category===category)&&[c.name,c.url,c.category].join(' ').toLowerCase().includes(q)).sort((a,b)=>Number(b.favorite)-Number(a.favorite));
 $('count').textContent=shown.length+' 個網站'; $('cards').replaceChildren(); $('add').hidden=!token||!ready; $('backup').hidden=!token||!ready; $('login').textContent=token?'登出站長':'站長登入';
 for(const c of shown){const article=el('article','sitecard'), a=el('a','cardlink'), thumb=el('div','thumb '+(colors[c.category]||'other'));a.href=safeUrl(c.url)?c.url:'#';if(c.url!=='music.html'){a.target='_blank';a.rel='noopener noreferrer'}thumb.append(el('span','thumbsymbol',symbols[c.category]||c.name.slice(0,2)),el('span','thumblabel',c.category));cardImage(c,thumb);const body=el('div','cardbody'),meta=el('div','meta');meta.append(el('span',c.access==='公開'?'pub':'restricted',c.access==='限制存取'?'需權限':c.access),el('span','hostname',c.url==='music.html'?'站內頁面':new URL(c.url).hostname));body.append(el('div','cardname',c.name),meta);a.append(thumb,body);article.append(a);
 if(token&&ready){const actions=el('div','actions');for(const [label,fn] of [[c.favorite?'★ 已收藏':'☆ 收藏',()=>persist(cards.map(x=>x.id===c.id?{...x,favorite:!x.favorite}:x))],['編輯',()=>edit(c)],['刪除',()=>{if(confirm('只刪除入口卡片「'+c.name+'」，不刪除原網站。確定？'))persist(cards.filter(x=>x.id!==c.id))}]]){const b=el('button','',label);b.disabled=saving;b.onclick=fn;actions.append(b)}article.append(actions)}$('cards').append(article)}
 if(!shown.length)$('cards').append(el('p','empty','沒有符合的網站。'));
}
async function call(path,opts={}){if(!api)throw Error('尚未連接獨立資料庫');const headers={'Content-Type':'application/json',...(opts.auth?{Authorization:'PortalKey '+btoa(Array.from(new TextEncoder().encode(opts.key??token),x=>String.fromCharCode(x)).join(''))}:{})};const r=await fetch(api+path,{...opts,headers,cache:'no-store'});let d;try{d=await r.json()}catch{throw Error('資料庫回應異常')}if(!r.ok)throw Error(d.error||'連線失敗');return d}
async function load(){const d=await call('/cards');cards=d.cards;revision=d.revision;ready=true;message('');render()}
async function persist(next){if(saving||!ready||!token)return;saving=true;render();$('save').disabled=true;$('editError').textContent='';try{const d=await call('/cards',{method:'PUT',auth:true,body:JSON.stringify({cards:next,revision})});cards=next;revision=d.revision;$('editor').close();message('已儲存')}catch(e){$('editError').textContent=e.message;message(e.message);if(e.message.includes('重新整理'))await load().catch(()=>{})}finally{saving=false;$('save').disabled=false;render()}}
function edit(c){selected=c||null;upload=c?.image||'';$('editTitle').textContent=c?'編輯網站':'新增網站';$('name').value=c?.name||'';$('url').value=c?.url||'';$('category').value=c?.category||'';$('access').value=c?.access||'未確認';$('image').value=upload.startsWith('https://')?upload:'';$('upload').value='';$('editError').textContent='';$('editor').showModal();preview()}
function preview(){
 const version=++previewVersion,im=$('preview'),status=$('imageStatus'),current=()=>version===previewVersion&&$('editor').open;
 clearTimeout(previewTimer);im.onload=null;im.onerror=null;im.hidden=true;im.removeAttribute('src');
 if(upload){
 status.textContent='使用自訂縮圖';
 if(!safeImg(upload)){status.textContent='請輸入有效的 HTTPS 圖片網址。';return}
 showImages(im,[{url:upload,icon:false}],current,item=>{if(!item)status.textContent='圖片無法顯示，可改用自動取得。'});return;
 }
 const url=$('url').value,access=$('access').value;
 if(!autoTarget(url,access)){status.textContent=access==='公開'?'輸入有效的 HTTPS 網址後自動取得。':'非公開或未確認網站使用分類圖，仍可手動上傳。';return}
 status.textContent='正在尋找網站縮圖…';
 previewTimer=setTimeout(async()=>{const items=await autoImages(url,access);if(!current())return;showImages(im,items,current,item=>{status.textContent=item?(item.icon?'已取得網站圖示':'已取得網站預覽圖'):'找不到縮圖，將使用分類圖。'})},350)
}
$('url').addEventListener('input',()=>{if(!upload)preview()});
$('access').addEventListener('change',()=>{if(!upload)preview()});
$('autoImage').onclick=()=>{upload='';$('image').value='';$('upload').value='';preview()};

$('search').oninput=render;$('add').onclick=()=>edit();$('login').onclick=()=>{if(token){token='';render();message('已登出')}else if(ready){$('secret').value='';$('authError').textContent='';$('auth').showModal()}else message('資料庫尚未連線，無法登入管理')};
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).close());
$('authForm').onsubmit=async e=>{e.preventDefault();const candidate=$('secret').value;const submit=$('authForm').querySelector('button.primary');submit.disabled=true;$('authError').textContent='';try{await call('/auth',{method:'POST',auth:true,key:candidate});token=candidate;$('secret').value='';$('auth').close();message('');render()}catch(e){token='';$('secret').value='';$('authError').textContent=e.message}finally{submit.disabled=false}};
$('image').oninput=()=>{upload=$('image').value.trim();preview()};$('removeImage').onclick=()=>{upload='';$('image').value='';$('upload').value='';preview()};
$('upload').onchange=async()=>{const file=$('upload').files[0];if(!file)return;try{const bitmap=await createImageBitmap(file),cv=document.createElement('canvas'),ratio=Math.min(1,420/Math.max(bitmap.width,bitmap.height));cv.width=Math.max(1,Math.round(bitmap.width*ratio));cv.height=Math.max(1,Math.round(bitmap.height*ratio));const ctx=cv.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,cv.width,cv.height);ctx.drawImage(bitmap,0,0,cv.width,cv.height);bitmap.close();upload=cv.toDataURL('image/jpeg',.72);$('image').value='';preview()}catch{$('editError').textContent='無法讀取圖片'}};
$('editForm').onsubmit=e=>{e.preventDefault();let url=$('url').value.trim();if(!url)return;if(url!=='music.html'&&!/^https?:\/\//i.test(url))url='https://'+url;if(!safeUrl(url)||!safeImg(upload)){$('editError').textContent='請確認網址與縮圖格式';return}const c={id:selected?.id||crypto.randomUUID(),name:$('name').value.trim(),url,category:$('category').value.trim()||'其他',image:upload,access:$('access').value,favorite:selected?.favorite||false};if(!c.name)return;persist(selected?cards.map(x=>x.id===c.id?c:x):[...cards,c])};
$('backup').onclick=()=>{const u=URL.createObjectURL(new Blob([JSON.stringify(cards,null,2)],{type:'application/json'})),a=el('a');a.href=u;a.download='rinko-portal-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)};
async function ping(){if(!ready||document.hidden)return;try{let id=sessionStorage.getItem('rinko-presence');if(!id){id=crypto.randomUUID();sessionStorage.setItem('rinko-presence',id)}const d=await call('/presence',{method:'POST',body:JSON.stringify({id})});$('online').textContent='在線 '+d.count+' 人'}catch{$('online').textContent='在線 — 人'}}
(async()=>{try{await load();ping();setInterval(ping,60000);document.addEventListener('visibilitychange',ping)}catch(e){try{cards=await fetch('initial.json').then(r=>r.json());render()}catch{}message('目前顯示初始入口。'+e.message+'，管理功能暫停。')}})();
