import fs from 'node:fs';
import {safeCoverPath} from './safety';
import type {NativeImage} from 'electron';

// Compare downscaled, alpha-composited pixels on the same neutral background.
// A flat placeholder cannot supply useful evidence, even if the bytes agree.
export function coverSimilarity(a:Uint8Array,b:Uint8Array):number{
 if(a.length!==1024||b.length!==1024)return 0;
 let delta=0,edge=0,energy=0;
 const sample=(v:Uint8Array,i:number)=>128+(v[i]-128)*v[i-i%4+3]/255;
 for(let i=0;i<a.length;i++){
   if(i%4===3)continue;
   delta+=Math.abs(sample(a,i)-sample(b,i));
   for(const offset of [4,64]){
     if(i<offset||offset===4&&i%64<4)continue;
     const x=sample(a,i)-sample(a,i-offset),y=sample(b,i)-sample(b,i-offset);
     edge+=Math.abs(x-y);energy+=Math.abs(x)+Math.abs(y);
   }
 }
 if(energy<1440*8)return 0;
 return Math.max(0,1-.5*delta/(768*110)-.5*edge/energy);
}
export function coverComparator(dir:string,decode:(buf:Buffer)=>NativeImage){
 const cache=new Map<string,Buffer>();
 async function pixels(name:string){
  const file=safeCoverPath(dir,name),stat=await fs.promises.lstat(file);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>16*1024*1024)return;
  const key=name+'|'+stat.size+'|'+stat.mtimeMs;
  if(cache.has(key))return cache.get(key);
  const im=decode(await fs.promises.readFile(file));
  if(im.isEmpty())return;
  const thumb=im.resize({width:16,height:16,quality:'good'}).toBitmap();
  if(cache.size>=128)cache.delete(cache.keys().next().value!);
  cache.set(key,thumb);return thumb;
 }
 return async (local:string,other:string)=>{
  try{const a=await pixels(local),b=await pixels(other);return a&&b?coverSimilarity(a,b):0}
  catch{return 0}
 };
}
