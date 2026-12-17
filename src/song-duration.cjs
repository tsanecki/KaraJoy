const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{spawn}=require('node:child_process');
async function probe(file){
 const bundled=path.join(process.resourcesPath||process.env.KARAJOY_RESOURCES_PATH||'', 'ffmpeg','ffprobe.exe');
 const binary=process.env.KARAJOY_FFPROBE||(process.platform==='win32'?bundled:'ffprobe');
 return new Promise(resolve=>{let output='';const child=spawn(binary,['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',file],{windowsHide:true,timeout:15000});child.stdout.on('data',b=>{if(output.length<10000)output+=b;});child.on('error',()=>resolve(null));child.on('close',code=>{const n=Number(output.trim());resolve(code===0&&Number.isFinite(n)&&n>0?n*1000:null);});});
}
async function duration(entry){
 if(entry.format==='KAR')return require('./kar.cjs').parse(await fs.readFile(entry.path)).duration;
 if(!['KJ','KFN'].includes(entry.format))return probe(entry.audio||entry.path);
 const bytes=await fs.readFile(entry.path);let audio,name;
 if(entry.format==='KJ'){const k=require('./kj.cjs').decode(bytes),a=k.manifest.assets.find(a=>a.id===k.manifest.audio[0]?.asset);if(a){audio=k.files.get(a.path);name=a.path;}}
 else {const {entries}=require('./import.cjs').readKfnContainer(bytes);const a=entries.find(a=>/\.(mp3|ogg|wav|flac|m4a|opus)$/i.test(a.name));if(a){audio=a.data;name=a.name;}}
 if(!audio)return null;
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'kj-duration-'));try{const file=path.join(dir,'audio'+path.extname(name));await fs.writeFile(file,audio);return await probe(file);}finally{await fs.rm(dir,{recursive:true,force:true});}
}
module.exports={duration};
