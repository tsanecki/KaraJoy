const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const AudioOutput=require('./audio-output.js');
const LyricGuides=require('./lyric-guides.js');const Queue=require('./queue.js');const LibraryView=require('./library-view.js');
function normalize(raw={}){
 const directories=[...new Set((Array.isArray(raw?.directories)?raw.directories:[]).filter(p=>typeof p==='string'&&path.isAbsolute(p)&&!p.includes('\0')).map(p=>path.normalize(p)))].slice(0,128);
 return {version:1,directories,...(raw?.youtube?{youtube:require('./youtube-tools.cjs').preferences(raw.youtube)}:{}),...(raw?.background==null?{}:{background:require('./background.js').normalize(raw.background)}),lyrics:LyricGuides.normalize(raw?.lyrics),queue:Queue.preferences(raw?.queue),library:LibraryView.preferences(raw?.library),audio:AudioOutput.normalize(raw?.audio)};
}
function createStore(file){
 let value=normalize(),queue=Promise.resolve();
 return {get:()=>structuredClone(value),async load(){try{value=normalize(JSON.parse(await fs.readFile(file,'utf8')));return null}catch(e){return e.code==='ENOENT'?null:'Nie mozna odczytac ustawien: '+e.message}},update(fn){const job=queue.then(async()=>{const next=normalize(fn(structuredClone(value)));await fs.mkdir(path.dirname(file),{recursive:true});const tmp=file+'.'+randomUUID()+'.tmp';try{await fs.writeFile(tmp,JSON.stringify(next,null,2)+'\n',{mode:0o600});await fs.rename(tmp,file)}finally{await fs.rm(tmp,{force:true}).catch(()=>{})}value=next;return structuredClone(value)});queue=job.catch(()=>{});return job;}};
}
module.exports={normalize,createStore};
