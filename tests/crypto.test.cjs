const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const crypto=require('node:crypto').webcrypto;
test('vault encryption round trip, wrong passphrase and modified ciphertext',async()=>{
  const context=vm.createContext({crypto,TextEncoder,TextDecoder,Uint8Array,
    navigator:{},document:{getElementById:()=>({}),addEventListener(){}},window:{addEventListener(){}}});
  vm.runInContext(fs.readFileSync('app/vault.js','utf8'),context);
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const key=await context.derive('correct sample passphrase',salt);
  const bad=await context.derive('incorrect passphrase',salt);
  const plain=new TextEncoder().encode('Example private file');
  const box=await context.seal(key,plain);
  assert.deepEqual(new Uint8Array(await context.openBox(key,box)),plain);
  await assert.rejects(context.openBox(bad,box));
  new Uint8Array(box.data)[0]^=1;
  await assert.rejects(context.openBox(key,box));
});
