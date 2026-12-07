const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const crypto=require('node:crypto').webcrypto;

test('read progress, committed batch count, failing file and PRF verification',async()=>{
  const elements=new Map();
  function element(id){
    if(!elements.has(id)) elements.set(id,{removeAttribute(){}});
    return elements.get(id);
  }
  let assertion;
  const context=vm.createContext({crypto,TextEncoder,TextDecoder,Uint8Array,
    window:{addEventListener(){}}, document:{getElementById:element,addEventListener(){}},
    navigator:{credentials:{async get(options){
      assertion=options.publicKey;
      return {getClientExtensionResults:()=>({prf:{results:{first:new Uint8Array(32)}}})};
    }}}, FileReader:class{
      readAsArrayBuffer(file){this.onprogress({loaded:file.size});this.result=new Uint8Array(file.size);this.onload();}
    }});
  vm.runInContext(fs.readFileSync('app/vault.js','utf8'),context);
  const rows=[];
  context.commit=async(store,fn)=>fn({add:row=>rows.push(row)});
  await vm.runInContext(`(async()=>{
    activeKey=await derive('test passphrase',saltBytes(16));
    write=commit; listFiles=async()=>{};
    pendingFiles=[{name:'sample',size:4},{name:'too large',size:30*1024*1024}];
    await importFiles();
  })()`,context);
  assert.equal(rows.length,1);
  assert.match(element('receipt').textContent,/Saved 1 of 2.*too large/);
  assert.equal(element('progress').hidden,true);
  const key=await context.wrappingKey(new Uint8Array(16),new Uint8Array(32));
  assert.equal(assertion.userVerification,'required');
  assert.equal(key.extractable,false);
  context.navigator.credentials.get=async()=>({getClientExtensionResults:()=>({})});
  await assert.rejects(context.wrappingKey(new Uint8Array(16),new Uint8Array(32)),/does not support/);
});
