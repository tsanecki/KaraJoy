const fs=require('node:fs/promises');
const path=require('node:path');
const K=require('./kj.cjs');

// The caller passes a validated source filename and a decoded conversion result.
// Never overwrite an existing song, including a symlink at the output path.
async function saveConverted(source,k,enabled,report=()=>{}){
 if(enabled!==true)return {state:'disabled'};
 const target=path.join(path.dirname(source),path.basename(source,path.extname(source))+'.kj');
 report({stage:'save',percent:97});
 let file;
 try{
  const data=K.encode(k);
  try{file=await fs.open(target,'wx');}catch(e){if(e.code==='EEXIST')return {state:'exists',path:target};throw e;}
  await file.writeFile(data);await file.close();file=null;
  return {state:'saved',path:target};
 }catch(e){
  if(file){await file.close().catch(()=>{});await fs.unlink(target).catch(()=>{});}
  // Export failure must not discard the playable in-memory conversion.
  return {state:'error',path:target,message:e.message};
 }
}
module.exports={saveConverted};
