const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const B=require('../src/background.js'),G=require('../src/lyric-guides.js'),Settings=require('../src/settings.cjs'),Breaks=require('../src/instrumental-breaks.js');
const source=n=>fs.readFileSync(require.resolve('../src/'+n),'utf8');
const lyrics={id:'lyrics',type:'lyrics'},image={id:'image',type:'image'},video={id:'video',type:'video'},solid={id:'solid',type:'solid'},embedded={id:'embedded',type:'visualization'},sprite={id:'sprite',type:'sprite'},title={id:'title',type:'text',text:'Title'};
const scene={width:1280,height:720,background:'#345678',layers:[image,video,solid,embedded,sprite,title,lyrics]};
const song=(background,format='KFN',s=scene)=>({base:'same-song',manifest:{extensions:{source:{format}}},scene:s,background});
const none={source:'none',mode:'none'},file={source:'file',mode:'plasma'};
const plain=x=>JSON.parse(JSON.stringify(x));
function visualHarness(){
 const created=[],drawn=[],chosen=[],errors=[];
 const gl={getExtension:()=>null,isContextLost:()=>false};
 const env={SongBackground:B,Uint8Array,KaraPresets:{Alpha:()=>({name:'Alpha'}),Beta:()=>({name:'Beta'})},
   butterchurn:{default:{createVisualizer:()=>({loadPreset(p){chosen.push(p.name)},render(){}})}},
   document:{createElement(type){
    const o={kind:type,paused:true,readyState:2,play(){this.paused=false;return Promise.resolve()},pause(){this.paused=true},getContext:k=>k==='webgl2'?gl:{drawImage(){}}};created.push(o);return o;
   }}};
 vm.createContext(env);vm.runInContext(source('song-visuals.js'),env);
 const v=env.createSongVisuals(e=>errors.push(e)),ctx={canvas:{width:1280,height:720},save(){},restore(){},drawImage(o){drawn.push(o.kind)}};
 return {v,ctx,drawn,created,chosen,errors};
}
test('background source is separate from visualization mode and preserves legacy defaults',()=>{
 assert.deepEqual(B.normalize(),{mode:'plasma',preset:''});
 assert.deepEqual(B.normalize({source:'file',mode:'random',preset:'Alpha'}),{mode:'random',preset:'Alpha'});
 assert.deepEqual(B.normalize({source:'none',mode:'preset',preset:'Alpha'}),{source:'none',mode:'preset',preset:'Alpha'});
 assert.equal(B.normalize({source:'invalid'}).source,undefined);
 for(const layer of [image,video,solid,embedded]){
  const s={layers:[lyrics,layer]};assert.equal(B.eligible(s,file,'KFN'),false);assert.equal(B.eligible(s,none,'KFN'),true);assert.ok(B.fileLayer(layer));
 }
 assert.equal(B.eligible({layers:[lyrics,sprite,title]},file),true);
 for(const l of [lyrics,sprite,title,{type:'cdg'}])assert.equal(B.fileLayer(l),false);
});
test('the no-file override protects CDG, standalone video and non-lyric native media-only scenes',()=>{
 for(const [s,format] of [[{layers:[lyrics,{type:'cdg'},image]},'KFN'],[{layers:[video,lyrics]},'VIDEO'],[{layers:[video]},undefined]]){
  assert.equal(B.ignoresFile(s,none,format),false);assert.equal(B.eligible(s,none,format),false);
 }
 assert.equal(B.ignoresFile({layers:[lyrics,image]},none,undefined),true);
 assert.equal(B.ignoresFile({layers:[image]},none,'KFN'),true);
});
test('settings migrate the retired minimal option without changing the visualization mode or timer',async t=>{
 const raw={lyrics:{fill:'block',guide:'both',breakMin:15,kfnPresentation:'minimal'},background:{mode:'preset',preset:'Alpha'}};
 const migrated=Settings.normalize(raw);assert.deepEqual(migrated.background,{mode:'preset',preset:'Alpha',source:'none'});
 assert.deepEqual(migrated.lyrics,{fill:'block',guide:'both',breakMin:15});
 assert.equal(G.normalize(raw.lyrics).kfnPresentation,undefined);
 assert.deepEqual(Settings.normalize({lyrics:raw.lyrics,background:{mode:'none',source:'file'}}).background,{mode:'none',preset:''});
 const dir=fs.mkdtempSync(require('node:path').join(__dirname,'bg-source-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const p=require('node:path').join(dir,'settings.json');fs.writeFileSync(p,JSON.stringify(raw));
 const store=Settings.createStore(p);await store.load();assert.deepEqual(store.get().background,migrated.background);
 await store.update(s=>({...s,background:{...s.background,source:'file'}}));const next=Settings.createStore(p);await next.load();
 assert.deepEqual(next.get().background,{mode:'preset',preset:'Alpha'});assert.deepEqual(next.get().lyrics,migrated.lyrics);
});
test('file/visualization switching works without loading a new song, including all four visualization modes',()=>{
 const {v,ctx,drawn,created,chosen,errors}=visualHarness();v.load(song(file));
 v.draw(ctx,1000);assert.equal(drawn.length,0);assert.equal(v.hideLayer(image),false);
 v.configure(none);assert.equal(v.ignoresFileBackground(),true);for(const l of [image,video,solid,embedded])assert.equal(v.hideLayer(l),true);for(const l of [lyrics,sprite,title])assert.equal(v.hideLayer(l),false);
 v.draw(ctx,1100);assert.equal(drawn.length,0);
 v.configure({source:'none',mode:'plasma'});v.draw(ctx,1200);assert.equal(drawn.at(-1),'video');
 const plasma=created.find(x=>x.kind==='video');assert.equal(plasma.paused,false);
 v.configure({source:'none',mode:'preset',preset:'Alpha'});v.draw(ctx,1300);assert.equal(chosen.at(-1),'Alpha');assert.equal(drawn.at(-1),'canvas');assert.equal(plasma.paused,true);
 v.configure({source:'none',mode:'random'});v.draw(ctx,1400);assert.ok(['Alpha','Beta'].includes(chosen.at(-1)));
 v.configure(file);const count=drawn.length;v.draw(ctx,1500);assert.equal(drawn.length,count);assert.equal(v.ignoresFileBackground(),false);assert.equal(v.hideLayer(video),false);
 assert.deepEqual(errors,[]);
});
test('file mode uses the chosen fallback if no authored background exists',()=>{
 const {v,ctx,drawn}=visualHarness();v.load(song(file,'KFN',{layers:[lyrics,sprite]}));v.draw(ctx,0);assert.equal(drawn.at(-1),'video');
 v.load(song({mode:'plasma',source:'none'},'VIDEO',{layers:[video]}));const count=drawn.length;v.draw(ctx,100);assert.equal(drawn.length,count);assert.equal(v.hideLayer(video),false);
});
test('normalized clock packets synchronize no-file choice, preset and samples to the audience',()=>{
 const a=visualHarness(),b=visualHarness();a.v.load(song(file));b.v.load(song(file));
 a.v.configure({source:'none',mode:'random'});a.v.capture({getByteTimeDomainData:x=>x.fill(140)});
 const packet=plain(a.v.packet(false));assert.equal(packet.background.source,'none');assert.equal(packet.samples[0],140);
 // The main process normalizes the packet before passing it on.
 b.v.receive({background:B.normalize(packet.background),samples:B.samples(packet.samples)});
 assert.equal(b.v.hideLayer(image),true);a.v.draw(a.ctx,1000);b.v.draw(b.ctx,1000);assert.deepEqual(a.chosen,b.chosen);assert.deepEqual(plain(b.v.packet(false)),packet);
 a.v.configure({mode:'none'});b.v.receive(plain(a.v.packet(false)));assert.equal(b.v.hideLayer(image),false);
});
test('renderer applies chosen source only to background layers, and pauses hidden videos',()=>{
 const h=visualHarness();let videos=0,pauses=0,images=0,visuals=0,sprites=0,words=0,starts=[];
 const ctx={canvas:h.ctx.canvas,save(){},restore(){},translate(){},rotate(){},scale(){},fillRect(){starts.push(this.fillStyle)},fillText(){},drawImage(){images++}};
 const media=new Map([[image.id,{complete:true,naturalWidth:100,naturalHeight:100}],[video.id,{pause(){pauses++}}],[sprite.id,{width:20,height:20}]]);
 const d=song(file);h.v.load(d);
 const code=source('renderer.js').slice(source('renderer.js').indexOf('function render('),source('renderer.js').indexOf('function fmt('));
 const env={ctx,canvas:h.ctx.canvas,song:d,songVisuals:h.v,media,Timeline:require('../src/timeline.js'),Sprite:{state:()=>({visible:true,opacity:1,scaleX:1,scaleY:1})},MilkDropRender:{draw(){visuals++}},visualAudio:null,videoFrame(){videos++},text(){words++;return true}};
 vm.createContext(env);vm.runInContext(code,env);
 assert.equal(env.render(1000,true,1),true);assert.equal(videos,1);assert.equal(visuals,1);assert.equal(images,2);assert.equal(starts[0],'#345678');
 h.v.configure(none);const before=starts.length;env.render(2000,true,1);assert.equal(starts[before],'#000000');assert.equal(videos,1);assert.equal(visuals,1);assert.equal(images,3);assert.equal(words,2);assert.equal(pauses,1);
 h.v.configure(file);env.render(3000,true,1);assert.equal(videos,2);assert.equal(images,5);assert.equal(words,3);assert.equal(visuals,2);
});
test('original instrumental indicator retains labels and timing independently of backgrounds',()=>{
 const t={intervals:[{start:500,end:15000},{start:30000,end:40000}],outro:true};
 const at=visibleLyrics=>Breaks.state(t,27000,{durationMs:50000,visibleLyrics});assert.equal(at(true),null);
 let labels=[],rects=[];const ctx={save(){},restore(){},fillRect(...a){rects.push(a)},fillText(...a){labels.push(a)}};
 Breaks.draw(ctx,1280,720,at(false));assert.deepEqual(labels.map(a=>a[0]),['Przerwa instrumentalna','Do tekstu: 0:03']);assert.equal(rects.length,3);
});
test('settings UI saves the source and mode together, and rolls both back on failure',async()=>{
 const elements={};const get=id=>elements[id]??(elements[id]={add(){},value:'',disabled:true});
 let fail=false;const requests=[],configs=[];
 const env={audience:false,$:get,Option:function(){},KaraPresets:{Alpha:()=>({})},SongBackground:B,
  window:{kara:{settings:async()=>({background:{mode:'preset',preset:'Alpha'}}),saveBackground:async value=>{requests.push(plain(value));if(fail)throw Error('test');return {background:B.normalize(value)}}}},songVisuals:{configure:v=>configs.push(plain(v))}};
 vm.runInNewContext(source('background-ui.js'),env);await Promise.resolve();
 assert.equal(get('background-source').value,'file');assert.equal(get('background-mode').value,'preset');assert.equal(get('background-source').disabled,false);
 get('background-source').value='none';await get('background-source').onchange();assert.deepEqual(requests[0],{source:'none',mode:'preset',preset:'Alpha'});assert.equal(configs[0].source,'none');
 fail=true;get('background-source').value='file';get('background-mode').value='none';await get('background-source').onchange();assert.equal(get('background-source').value,'none');assert.equal(get('background-mode').value,'preset');assert.match(get('background-message').textContent,/Nie zapisano/);
});
