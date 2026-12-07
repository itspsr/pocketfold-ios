'use strict';
const el = id => document.getElementById(id);
const enc = new TextEncoder(), dec = new TextDecoder();
let db, config, activeKey, generation = 0;
const urls = new Set();
const saltBytes = n => crypto.getRandomValues(new Uint8Array(n));
function read(request) {
  return new Promise((resolve,reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function write(store, action) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction(store,'readwrite');
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
    action(tx.objectStore(store));
  });
}
async function derive(password,salt) {
  const raw = await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function seal(key,bytes) {
  const iv = saltBytes(12);
  return {iv, data:await crypto.subtle.encrypt({name:'AES-GCM',iv},key,bytes)};
}
function openBox(key,box) { return crypto.subtle.decrypt({name:'AES-GCM',iv:box.iv},key,box.data); }
function lock() {
  generation++;
  activeKey = null;
  urls.forEach(url => URL.revokeObjectURL(url)); urls.clear();
  el('items').replaceChildren(); el('auth').reset(); el('file').value='';
  el('inside').hidden=true; el('gate').hidden=false; el('status').textContent='';
}
function gate() {
  el('hint').textContent=config?'Enter your passphrase to unlock this vault.':'Choose at least 12 characters. A forgotten passphrase cannot be recovered.';
  el('enter').textContent=config?'Unlock vault':'Create vault';
  el('repeat').hidden=!!config;
  el('confirmPass').required=!config;
  el('pass').autocomplete=config?'current-password':'new-password';
  el('enter').disabled=false;
}
async function init() {
  const req=indexedDB.open('pocketfold-v1',1);
  req.onupgradeneeded=()=>{req.result.createObjectStore('settings');req.result.createObjectStore('files');};
  db=await read(req);
  config=await read(db.transaction('settings').objectStore('settings').get('config'));
  gate();
}
el('auth').onsubmit=async event=>{
  event.preventDefault();
  const token=generation;
  const password=el('pass').value;
  if(!config && (password.length<12 || password!==el('confirmPass').value)){
    el('status').textContent='Use 12 or more characters and enter the same passphrase twice.'; return;
  }
  el('enter').disabled=true;
  try {
    const salt=config?.salt || saltBytes(16);
    const key=await derive(password,salt);
    if(config) await openBox(key,config.check);
    else {
      const fresh={salt,check:await seal(key,enc.encode('PocketFold v1'))};
      if(token!==generation)return;
      await write('settings',s=>s.add(fresh,'config'));
      config=fresh;
    }
    if(token!==generation)return;
    activeKey=key; el('auth').reset(); el('gate').hidden=true;
    el('inside').hidden=false; el('status').textContent='';
    await listFiles();
  } catch {
    if(token===generation){lock();el('status').textContent='Could not open vault. Check the passphrase, or reload if another tab created it.';}
  } finally {gate();}
};
async function listFiles() {
  const key=activeKey, token=generation;
  const store=db.transaction('files').objectStore('files');
  const ids=await read(store.getAllKeys());
  const fragment=document.createDocumentFragment();
  for(const id of ids){
    const row=await read(db.transaction('files').objectStore('files').get(id));
    if(!row)continue;
    const name=dec.decode(await openBox(key,row.name));
    if(token!==generation)return;
    const li=document.createElement('li'), title=document.createElement('strong');
    title.textContent=name;li.append(title);
    for(const label of ['Export copy','Delete']){
      const button=document.createElement('button');button.textContent=label;li.append(button);
      button.onclick=async()=>{
        try {
          if(token!==generation)return;
          if(label==='Delete'){
            if(!window.confirm('Delete this vault copy?'))return;
            await write('files',s=>s.delete(id));if(token===generation)await listFiles();return;
          }
          const bytes=await openBox(key,row.body);
          if(token!==generation)return;
          const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
          urls.add(url);const a=document.createElement('a');a.href=url;a.download=name;a.click();
          setTimeout(()=>{URL.revokeObjectURL(url);urls.delete(url);},30000);
        }catch{if(token===generation)el('status').textContent='File operation failed.';}
      };
    }
    fragment.append(li);
  }
  if(token===generation){el('items').replaceChildren(fragment);el('status').textContent=ids.length?'':'No files yet.';}
}
el('file').onchange=async event=>{
  const file=event.target.files[0], key=activeKey, token=generation;
  if(!file||!key)return;
  try {
    if(file.size>25*1024*1024)throw Error('size');
    const row={name:await seal(key,enc.encode(file.name)),body:await seal(key,await file.arrayBuffer())};
    if(token!==generation)return;
    await write('files',s=>s.add(row,crypto.randomUUID()));
    if(token===generation)await listFiles();
  }catch(e){if(token===generation)el('status').textContent=e.message==='size'?'Maximum file size is 25 MiB.':'Import failed. Check available device storage.';}
  finally{el('file').value='';}
};
el('lock').onclick=lock;
document.addEventListener('visibilitychange',()=>{if(document.hidden)lock();});
window.addEventListener('pagehide',lock);
init().catch(()=>{el('hint').textContent='Local storage is unavailable. Open over HTTPS or localhost with site storage enabled.';});
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{el('status').textContent='Offline installation is unavailable.';});
