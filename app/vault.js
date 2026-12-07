'use strict';
const el = id => document.getElementById(id);
const enc = new TextEncoder(), dec = new TextDecoder();
let db, config, activeKey, binding, enrollment, idleTimer, pendingFiles = [], generation = 0;
let pickerDeadline = 0;
const idleLimit = 120000;
const platform = () => !!window.PublicKeyCredential && !!navigator.credentials;
function resetIdle() {
  clearTimeout(idleTimer);
  if(activeKey) idleTimer=setTimeout(lock,idleLimit);
}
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
async function derive(password,salt,exportable=false) {
  const raw = await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt},raw,{name:'AES-GCM',length:256},exportable,['encrypt','decrypt']);
}
async function seal(key,bytes) {
  const iv = saltBytes(12);
  return {iv, data:await crypto.subtle.encrypt({name:'AES-GCM',iv},key,bytes)};
}
function openBox(key,box) { return crypto.subtle.decrypt({name:'AES-GCM',iv:box.iv},key,box.data); }
function lock() {
  pickerDeadline=0;
  generation++;
  activeKey = null;
  clearTimeout(idleTimer); enrollment=null;
  el('receipt').textContent=''; el('progress').hidden=true;
  el('verify').value=''; el('security').open=false;
  el('file').disabled=false;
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
  el('deviceUnlock').hidden=!binding || !platform();
}
async function init() {
  const req=indexedDB.open('pocketfold-v1',1);
  req.onupgradeneeded=()=>{req.result.createObjectStore('settings');req.result.createObjectStore('files');};
  db=await read(req);
  config=await read(db.transaction('settings').objectStore('settings').get('config'));
  binding=await read(db.transaction('settings').objectStore('settings').get('device'));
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
    await showVault(key);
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
async function showVault(key) {
  activeKey=key; resetIdle();
  el('auth').reset(); el('gate').hidden=true; el('inside').hidden=false;
  el('status').textContent=''; renderSecurity();
  await listFiles();
  if(activeKey===key && pendingFiles.length) await importFiles();
}

function readFile(file, report) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onprogress=e=>report(e.loaded);
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}
async function importFiles() {
  const key=activeKey, token=generation, files=pendingFiles.splice(0);
  if(!key || !files.length)return;
  const bar=el('progress'),receipt=el('receipt');
  el('file').disabled=true; bar.hidden=false;
  let saved=0; const failures=[];
  for(const [index,file] of files.entries()) {
    if(token!==generation)return;
    const label=file.name+' ('+(index+1)+'/'+files.length+')';
    try {
      if(file.size>25*1024*1024)throw Error('over 25 MiB');
      bar.max=Math.max(1,file.size);bar.value=0;
      receipt.textContent='Reading '+label;
      const bytes=await readFile(file,loaded=>{if(token===generation)bar.value=loaded;});
      if(token!==generation)return;
      bar.removeAttribute('value');receipt.textContent='Encrypting '+label;
      const row={name:await seal(key,enc.encode(file.name)),body:await seal(key,bytes)};
      if(token!==generation)return;
      receipt.textContent='Saving '+label+' to this device…';
      await write('files',store=>store.add(row,crypto.randomUUID()));
      saved++;
    }catch(e){
      failures.push(file.name+' — '+(e.name==='QuotaExceededError'?'storage full':e.message || 'could not save'));
    }
  }
  if(token!==generation)return;
  bar.hidden=true;el('file').disabled=false;
  receipt.textContent='Saved '+saved+' of '+files.length+' to this device.'+(failures.length?' Failed: '+failures.join(', '):'');
  try {await listFiles();}catch{if(token===generation)el('status').textContent='Refresh to reload the file list.';}
}
// The native Files/Photos sheet can hide the page before delivering its result.
el('file').onclick=()=>{
  if(activeKey){resetIdle();pickerDeadline=Date.now()+idleLimit;}
};
function finishPicker(){
  if(pickerDeadline && Date.now()>=pickerDeadline)lock();
  pickerDeadline=0;
}
el('file').oncancel=finishPicker;
el('file').onchange=async event=>{
  pendingFiles=Array.from(event.target.files);event.target.value='';
  finishPicker();
  if(!pendingFiles.length)return;
  if(activeKey)await importFiles();
  else el('status').textContent='Unlock to finish importing the selected files.';
};
el('lock').onclick=()=>{pendingFiles=[];lock();};
for(const event of ['keydown','pointerdown'])document.addEventListener(event,resetIdle);

function renderSecurity(){
  const supported=platform(),confirming=!!enrollment;
  el('deviceSetup').hidden=!supported;
  el('deviceSetup').textContent=binding?'Disable device unlock':confirming?'Confirm device unlock':'Set up device unlock';
  el('verifyLabel').hidden=!confirming;
  el('deviceHint').textContent=!supported?'This browser does not offer passkeys. Use your vault passphrase.':
    binding?'Device unlock is enabled. Your passphrase still works.':
    confirming?'Enter your vault passphrase and confirm with your device.':
    'Use a compatible passkey. Your device chooses Face ID, fingerprint or screen lock.';
}
async function wrappingKey(id,salt){
  const credential=await navigator.credentials.get({publicKey:{
    challenge:saltBytes(32),allowCredentials:[{type:'public-key',id}],
    userVerification:'required',extensions:{prf:{eval:{first:salt}}}
  }});
  const secret=credential?.getClientExtensionResults().prf?.results?.first;
  if(!secret)throw Error('This passkey provider does not support encrypted vault unlock.');
  return crypto.subtle.importKey('raw',secret,'AES-GCM',false,['encrypt','decrypt']);
}
function deviceError(e){
  return e.name==='NotAllowedError'?'Device verification cancelled or unavailable. Your passphrase still works.':
    e.name==='OperationError'?'Verification failed. Check your vault passphrase.':e.message || 'Device unlock unavailable.';
}
el('deviceSetup').onclick=async()=>{
  const token=generation;
  if(!activeKey)return;
  el('deviceSetup').disabled=true;
  try{
    if(binding){
      await write('settings',s=>s.delete('device'));binding=null;
    }else if(!enrollment){
      const credential=await navigator.credentials.create({publicKey:{
        challenge:saltBytes(32),rp:{name:'PocketFold'},user:{id:saltBytes(32),name:'PocketFold vault',displayName:'PocketFold vault'},
        pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],
        authenticatorSelection:{authenticatorAttachment:'platform',residentKey:'required',userVerification:'required'},
        extensions:{prf:{}}
      }});
      if(token!==generation)return;
      if(!credential?.getClientExtensionResults().prf?.enabled)throw Error('This passkey provider does not support encrypted vault unlock.');
      enrollment={id:credential.rawId,salt:saltBytes(32)};
    }else{
      const attempt=enrollment, password=el('verify').value;
      if(!password)throw Error('Enter your vault passphrase first.');
      const wrapper=await wrappingKey(attempt.id,attempt.salt);
      if(token!==generation)return;
      const key=await derive(password,config.salt,true);
      await openBox(key,config.check);
      const raw=new Uint8Array(await crypto.subtle.exportKey('raw',key));
      let wrapped;
      try{wrapped=await seal(wrapper,raw);}finally{raw.fill(0);}
      if(token!==generation)return;
      const record={...attempt,wrapped};
      await write('settings',s=>s.put(record,'device'));binding=record; enrollment=null;
    }
    el('verify').value='';gate();renderSecurity();
  }catch(e){if(token===generation)el('status').textContent=deviceError(e);}
  finally{el('deviceSetup').disabled=false;}
};
el('deviceUnlock').onclick=async()=>{
  const token=generation;el('deviceUnlock').disabled=true;
  try{
    const wrapper=await wrappingKey(binding.id,binding.salt);
    const raw=new Uint8Array(await openBox(wrapper,binding.wrapped));
    let key;
    try{key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);}finally{raw.fill(0);}
    await openBox(key,config.check);
    if(token===generation)await showVault(key);
  }catch(e){if(token===generation)el('status').textContent=deviceError(e);}
  finally{el('deviceUnlock').disabled=false;}
};
document.addEventListener('visibilitychange',()=>{
  if(pickerDeadline && Date.now()>=pickerDeadline){lock();return;}
  if(document.hidden && !pickerDeadline)lock();
});
window.addEventListener('pagehide',lock);
init().catch(()=>{el('hint').textContent='Local storage is unavailable. Open over HTTPS or localhost with site storage enabled.';});
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{el('status').textContent='Offline installation is unavailable.';});
