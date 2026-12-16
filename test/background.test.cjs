const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const B = require('../src/background.js');
const MilkDrop = require('../src/milkdrop.js');
const settings = require('../src/settings.cjs');
const source = name=>fs.readFileSync(path.join(__dirname,'../src',name+'.js'),'utf8');
const env = vm.createContext({MilkDrop,SongBackground:B,Uint8Array},{codeGeneration:{strings:false,wasm:false}});
vm.runInContext(source('butterchurn/presets')+'\n'+source('song-visuals')+'\nthis.collection=KaraPresets',env);
const names = Object.keys(env.collection);

test('Existing settings default to plasma and selections survive a restart',async t=>{
  assert.equal(settings.normalize({}).background.mode,'plasma');
  assert.equal(B.normalize({mode:'x'}).mode,'plasma');
  const dir=fs.mkdtempSync(path.join(__dirname,'bg-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'settings.json');
  const expected={mode:'preset',preset:names[15]};
  await settings.createStore(file).update(s=>({...s,background:expected}));
  const next=settings.createStore(file);
  await next.load();
  assert.deepEqual(next.get().background,expected);
});
test('Author backgrounds are preserved for the entire timeline',()=>{
  for (const type of ['image','video','visualization','cdg','solid'])
    assert.equal(B.eligible({layers:[{type,start:15000}]}),false);
  assert.ok(B.eligible({layers:[{type:'lyrics'},{type:'sprite'}]}));
});
test('The song token selects a stable preset in both windows',()=>{
  assert.equal(names.length,100);
  const pick=token=>B.choose({mode:'random'},token,names).preset;
  assert.equal(pick('same'),pick('same'));
  assert.ok(new Set(names.map(pick)).size>10);
  assert.equal(B.choose({mode:'none'},'x',names).mode,'none');
  assert.equal(B.choose({mode:'preset',preset:names[3]},'x',names).preset,names[3]);
  assert.equal(B.choose({mode:'preset',preset:'unknown'},'x',names).mode,'plasma');
  for(const name of names)assert.equal(typeof env.collection[name]().init_eqs,'function');
});
test('Audio packet rejects malformed data',()=>{
  assert.equal(B.samples([1]),null);
  assert.equal(B.samples(Array(1024).fill(256)),null);
  assert.equal(B.samples(Array(1024).fill(128)).length,1024);
});
test('Embedded presets use numeric equations only',()=>{
  const parse=text=>env.butterPreset(MilkDrop.parsePreset('[preset00]\nfDecay=0.93\n'+text));
  const result=parse('per_frame_1=rot=bass*2;\nper_pixel_1=zoom=x+1;\nshapecode_0_enabled=1\nshape_0_per_frame1=r=mid;');
  assert.equal(result.frame_eqs({bass:3}).rot,6);
  assert.equal(result.pixel_eqs({x:1}).zoom,2);
  assert.equal(result.shapes[0].frame_eqs({mid:.4}).r,.4);
  assert.equal(parse('warp_1=unsupported'),null);
  assert.equal(parse('per_frame_1=alert(1)'),null);
});
test('WebGL failure is cached and falls back without interrupting the stage',()=>{
  const errors=[];
  env.document={createElement:()=>({getContext:()=>null})};
  const v=env.createSongVisuals(e=>errors.push(e));
  for (let i=0;i<3;i++)assert.equal(v.frame('a','1',env.collection[names[0]],i*33),null);
  assert.equal(errors.length,1);
});
