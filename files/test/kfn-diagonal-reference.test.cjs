const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const I=require('../src/import.cjs'),K=require('../src/kj.cjs'),Z=require('../src/zip.cjs');
const T=require('../src/text-effects.js'),F=require('../src/kfn-effects.cjs'),G=require('../src/lyric-guides.js'),B=require('../src/instrumental-breaks.js');
const fixture=(extra='',font='Times New Roman*790',direction='BottomRightToTopLeft*1*1*1*1')=>{
 const ini=`[General]\n[Eff0]\nID=51\nColor=#000000\nLibImage=a.png\n[Eff1]\nID=1\nFont=${font}\nTrajectory=${direction}\nSelTextEffect=ZoomOutAndIn*2*1*1*1\nIsFill=0\nIsFade=1\nOffsetZ=30\nNbAnim=0\nActiveColor=#FF0000FF\nInactiveColor=#FFFFFFFF\n${extra}\nText0=Jed/na fra/za\nText1=Dru/ga li/nia\nText2=Trze/ci wers\nSync0=1000,1030,1060,1090,1300,1330,1360,1390,1700,1750,1800`;
 return I.importKfn(Z.pack(new Map([['Song.ini',Buffer.from(ini)],['tone.mp3',Buffer.from('ID3')],['a.png',Buffer.from('fixture')]])),'synthetic.kfn');
};
const layer=k=>k.scene.layers.find(l=>l.type==='lyrics');
test('packed Studio font and motion survive encode/decode; source background is preserved',()=>{
 const k=K.decode(K.encode(fixture())),l=layer(k);
 assert.equal(l.kfnLayout,'diagonal');assert.deepEqual(l.kfnMotion,{x:32,y:48});
 assert.equal(l.fontSize,42);assert.equal(l.fontStyle,'italic');assert.equal(l.fontWeight,'bold');
 assert.equal(l.textEffects.activeEffect.duration,400);assert.equal(l.textEffects.highlightMode,'block');
 assert.equal(k.scene.background,'#000000');assert.ok(k.scene.layers.some(l=>l.type==='image'));
 assert.ok(k.files.has('source/Song.ini'));
});
test('diagonal velocity is continuous independent of row length or neighbours, and seeking is deterministic',()=>{
 const l=T.style(layer(fixture()),0),row=l.lines[0];
 const a=t=>T.kfnRows(l,t).find(r=>r.row===row);
 assert.equal(a(7500).x-a(8500).x,32);assert.equal(a(7500).y-a(8500).y,48);
 assert.equal(a(10000).x,0);assert.equal(a(10000).y,-16);
 assert.ok(a(5000).opacity===0);assert.ok(a(5300).opacity>0&&a(5300).opacity<1);
 assert.ok(T.kfnRows(l,8500).length>1);
 const before=a(8500);T.kfnRows(l,15000);assert.deepEqual(a(8500),before);
});
test('mirrored directions and speed are bounded, custom and animated presets retain the original renderer',()=>{
 const dirs={BottomRightToTopLeft:[32,48],BottomLeftToTopRight:[-32,48],TopRightToBottomLeft:[-32,-48],TopLeftToBottomRight:[32,-48]};
 for(const [name,[x,y]] of Object.entries(dirs)){
  const l=layer(fixture('', 'Times New Roman*790',`${name}*2*1*1*1`));
  assert.deepEqual(l.kfnMotion,{x:x*2,y:y*2});assert.equal(l.lookAhead,2500);
 }
 for(const extra of ['Preview=1','Fixed=0','LineCount=3','NbAnim=1\nAnim0=150|ChgTrajectory:TargetTrajectory=Still'])assert.notEqual(layer(fixture(extra)).kfnLayout,'diagonal');
 for(const preset of ['BottomRightToTopLeft*1*2*1*1','BottomRightToTopLeft*100*1*1*1','Still'])assert.notEqual(layer(fixture('', 'Times New Roman*790',preset)).kfnLayout,'diagonal');
 assert.equal(layer(fixture('', 'Times New Roman*22')).fontSize,42);
 assert.equal(layer(fixture('', 'Times New Roman*22')).fontWeight,'normal');
 assert.equal(layer(fixture('', 'Times New Roman*534')).fontWeight,'normal');
 assert.equal(layer(fixture('', 'Times New Roman*534')).fontStyle,'italic');
});
test('legacy zoom curve retains its shape, faster multiplier shortens only the duration',()=>{
 const c=F.compile('ZoomOutAndIn*2*1*1*1','activeEffect'),orig=F.compile('ZoomOutAndIn','activeEffect');
 assert.equal(c.duration,orig.duration/2);assert.deepEqual(c.points,orig.points);
 const p={start:10000,end:12000};assert.equal(T.segmentTransform(c,p,9999).scale,1);
 assert.ok(T.segmentTransform(c,p,10300).scale>1);assert.equal(T.segmentTransform(c,p,10400).opacity,0);
});
test('invalid diagonal profile/font style cannot be serialized',()=>{
 for(const edit of [l=>l.kfnMotion.x=Infinity,l=>l.kfnMotion.y=193,l=>l.fontStyle='oblique;evil',l=>delete l.kfnMotion]){const k=fixture();edit(layer(k));assert.throws(()=>K.encode(k),/lyric style/);}
});
test('actual renderer uses italic, avoids full-color clip and produces finite transforms for arbitrary seek order',()=>{
 const l=layer(fixture()),src=fs.readFileSync(require.resolve('../src/renderer.js'),'utf8'),code=src.slice(src.indexOf('function text(layer,t)'),src.indexOf('function videoFrame'));
 let depth=0,clips=0,draws=0,fonts=[];const stack=[];
 const ctx={globalAlpha:1,measureText:s=>({width:s.length*20}),save(){depth++;stack.push(this.globalAlpha)},restore(){depth--;this.globalAlpha=stack.pop()},translate(...a){assert.ok(a.every(Number.isFinite))},rotate(a){assert.ok(Number.isFinite(a))},scale(...a){assert.ok(a.every(Number.isFinite))},strokeText(){},fillText(){draws++;fonts.push(this.font)},beginPath(){},rect(){},clip(){clips++}};
 const box={ctx,canvas:{width:1280,height:720},Timeline:require('../src/timeline.js'),TextEffects:T,Pagination:require('../src/pagination.js'),LyricGuides:G,lyricPreferences:{},song:{manifest:{extensions:{source:{format:'KFN'}}}}};vm.createContext(box);vm.runInContext(code,box);
 for(const t of [9000,10000,10250,10599,15000,10000,11000]){box.text(l,t);assert.equal(depth,0);}
 assert.ok(draws>0);assert.equal(clips,0);assert.ok(fonts.every(f=>f.startsWith('italic bold')));
});
test('optional black presentation hides media only at render time and not for native KJ',()=>{
 const src=fs.readFileSync(require.resolve('../src/renderer.js'),'utf8'),code=src.slice(src.indexOf('function render('),src.indexOf('function fmt('));
 const k=fixture(),bg=k.scene.layers.find(l=>l.type==='image');let draws=0,pauses=0,fills=[];
 const ctx={fillRect(){fills.push(this.fillStyle)},save(){},restore(){},translate(){},rotate(){},scale(){},drawImage(){draws++}};
 // A simple image and video are enough to verify the renderer's presentation gate.
 const scene={...k.scene,layers:[{...bg,mediaEffects:undefined},{id:'v',type:'video'}]};
 const box={ctx,canvas:{width:1280,height:720},song:{scene,manifest:k.manifest},media:new Map([[bg.id,{complete:true,naturalWidth:100,naturalHeight:100}],['v',{pause(){pauses++}}]]),Timeline:require('../src/timeline.js'),lyricPreferences:G.normalize({kfnPresentation:'minimal'}),videoFrame(){draws++}};vm.createContext(box);vm.runInContext(code,box);
 box.render(1000,true,1);assert.equal(draws,0);assert.equal(pauses,1);assert.equal(fills[0],'#000000');
 box.lyricPreferences=G.normalize();box.render(1000,true,1);assert.equal(draws,2);
 box.lyricPreferences=G.normalize({kfnPresentation:'minimal'});box.song.manifest={};box.render(1000,true,1);assert.equal(draws,4);
 assert.equal(G.normalize({kfnPresentation:'invalid'}).kfnPresentation,undefined);
});
test('minimal countdown is a proportional bar, with numbers only in the last three seconds',()=>{
 let rects=[],labels=[],depth=0;const ctx={save(){depth++},restore(){depth--},fillRect(...a){rects.push(a)},fillText(...a){labels.push(a)}};
 B.draw(ctx,1280,720,{kind:'break',progress:.5,remainingSeconds:7},'minimal');assert.equal(rects[0][2],384);assert.equal(rects[1][2],192);assert.equal(labels.length,0);
 B.draw(ctx,1280,720,{kind:'break',progress:.9,remainingSeconds:2},'minimal');assert.equal(labels[0][0],'2');assert.equal(depth,0);
});
test('optional supplied real KFN round trip and deterministic rows',{skip:!process.env.KARAJOY_REFERENCE_KFN},()=>{
 const input=fs.readFileSync(process.env.KARAJOY_REFERENCE_KFN),k=I.importKfn(input,'reference.kfn'),l=layer(K.decode(K.encode(k)));
 assert.equal(l.kfnLayout,'diagonal');assert.equal(l.fontStyle,'italic');assert.equal(l.lines.length,44);
 for(const t of [30800,31800,32800,5000,198000,228000,30800])assert.ok(T.kfnRows(T.style(l,t),t).every(a=>[a.x,a.y,a.opacity].every(Number.isFinite)));
});
test('a color-only authored KFN background suppresses the fallback image',()=>{
 const k=I.importKfn(Z.pack(new Map([['Song.ini',Buffer.from('[Eff0]\nID=51\nColor=#123456\n[Eff1]\nID=1\nText0=Test\nSync0=100')],['tone.mp3',Buffer.from('ID3')],['unused.png',Buffer.from('unreferenced')]])),'color.kfn');
 assert.equal(k.scene.layers[0].type,'solid');assert.equal(k.scene.layers[0].fill,'#123456');assert.ok(!k.scene.layers.some(l=>l.type==='image'));
 assert.equal(require('../src/background.js').eligible(k.scene),false);
});
test('the operator and audience use the same minimal gap overlay during lyric preview',()=>{
 const src=fs.readFileSync(require.resolve('../src/renderer.js'),'utf8'),code=src.slice(src.indexOf('function loop(now)'),src.indexOf('window.kara.onSong'));
 const scene={width:1280,height:720,layers:[]},timeline={intervals:[{start:500,end:15000},{start:30000,end:40000}],outro:true};
 const drawn=[],sent=[],controls={announcement:{hidden:true},'settings-page':{hidden:true}};
 const box={AudioOutput:require('../src/audio-output.js'),audioPreferences:{delayMs:0},IdleBackground:require('../src/idle-background.js'),idleBackground:{show(){}},remoteStageIdle:false,media:new Map(),audience:false,clock:27000,remoteRate:1,remotePlaying:true,remoteDuration:50000,lyricPreferences:G.normalize({kfnPresentation:'minimal'}),breakTimeline:timeline,song:{scene,base:'test',manifest:{extensions:{source:{format:'KFN'}}}},ctx:{},canvas:{width:1280,height:720},mixer:{sync(){}},pitch:{time:()=>27},audio:{paused:false,ended:false,seeking:false,readyState:2,playbackRate:1,duration:50,currentTime:27},lastSent:0,render:()=>true,InstrumentalBreaks:{state:B.state,draw:(_c,_w,_h,s,style)=>drawn.push({s,style})},window:{kara:{clock:d=>sent.push(d)}},$:id=>controls[id]??(controls[id]={}),fmt:String,queueTransport:null,status:e=>assert.fail(e),requestAnimationFrame:()=>{}};
 vm.createContext(box);vm.runInContext(code,box);box.loop(100);assert.equal(drawn[0].style,'minimal');assert.equal(sent[0].lyricPreferences.kfnPresentation,'minimal');
 box.audience=true;box.loop(200);assert.deepEqual(drawn[1],drawn[0]);
 box.lyricPreferences=G.normalize();box.loop(300);assert.equal(drawn.length,2);
 box.lyricPreferences=G.normalize({kfnPresentation:'minimal',breakMin:0});box.loop(400);assert.equal(drawn.length,2);
});
